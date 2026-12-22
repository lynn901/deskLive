import AppKit
import CoreGraphics
import Foundation
import WebKit
import DeskLiveCore

/// Weak proxy to prevent retain cycles between `WKUserContentController` and host controllers.
final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var delegate: WKScriptMessageHandler?

    init(delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

/// Borderless non-interactive NSWindow permanently pinned to the macOS desktop wallpaper layer.
final class DesktopWallpaperWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

/// Manages multi-screen desktop wallpaper windows and bidirectional JS <-> Swift bridge messaging
/// for the `wallpaper` surface (`desklive://app/?surface=wallpaper`).
@MainActor
final class DesktopWindowController: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    struct ManagedScreen {
        let screenKey: String
        let window: DesktopWallpaperWindow
        let webView: WKWebView
        var viewportSlice: DesktopViewportSlicePayload
        var quartzFrame: ScreenRect
        var quartzVisibleFrame: ScreenRect
        var isLoaded: Bool = false
        var isOccluded: Bool = false
        var lastDispatchedPaused: Bool = false
        var pendingObstacles: DesktopObstaclesPayload?
    }

    private var managedScreens: [ManagedScreen] = []
    private let schemeHandler: LocalAssetSchemeHandler
    private var screenObserver: NSObjectProtocol?
    private var workspaceObservers: [NSObjectProtocol] = []
    private var distributedObservers: [NSObjectProtocol] = []
    private var occlusionTimer: Timer?
    private var isRenderPaused = false
    private var occlusionPauseEnabled = true
    private var lastReportedAllPaused = false

    var onWebMessage: ((WebToHostMessage, WKWebView, String?) -> Void)?
    var onScreensChanged: (() -> Void)?
    var onRenderPauseChanged: ((Bool) -> Void)?

    var primaryViewportSlice: DesktopViewportSlicePayload? {
        managedScreens.first(where: { $0.viewportSlice.isPrimary })?.viewportSlice
            ?? managedScreens.first?.viewportSlice
    }

    func viewportSlice(forScreenKey screenKey: String) -> DesktopViewportSlicePayload? {
        managedScreens.first(where: { $0.screenKey == screenKey })?.viewportSlice
    }

    /// Window numbers belonging to DeskLive wallpaper windows, used by `DesktopObstacleDetector` to avoid self-detection.
    var ownWindowNumbers: Set<UInt32> {
        var ids = Set<UInt32>()
        for entry in managedScreens {
            let num = entry.window.windowNumber
            if num > 0 {
                ids.insert(UInt32(num))
            }
        }
        return ids
    }

    init(schemeHandler: LocalAssetSchemeHandler? = nil) {
        self.schemeHandler = schemeHandler ?? LocalAssetSchemeHandler()
        super.init()
        setupScreenChangeObserver()
        setupPowerAndLockObservers()
    }

    deinit {
        occlusionTimer?.invalidate()
        if let observer = screenObserver {
            NotificationCenter.default.removeObserver(observer)
        }
        let wsCenter = NSWorkspace.shared.notificationCenter
        for observer in workspaceObservers {
            wsCenter.removeObserver(observer)
        }
        let distCenter = DistributedNotificationCenter.default()
        for observer in distributedObservers {
            distCenter.removeObserver(observer)
        }
    }

    private func setupPowerAndLockObservers() {
        let wsCenter = NSWorkspace.shared.notificationCenter
        let pauseNames: [Notification.Name] = [
            NSWorkspace.screensDidSleepNotification,
            NSWorkspace.willSleepNotification,
            NSWorkspace.sessionDidResignActiveNotification
        ]
        let resumeNames: [Notification.Name] = [
            NSWorkspace.screensDidWakeNotification,
            NSWorkspace.didWakeNotification,
            NSWorkspace.sessionDidBecomeActiveNotification
        ]
        for name in pauseNames {
            workspaceObservers.append(
                wsCenter.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    Task { @MainActor in self?.setRenderPaused(true) }
                }
            )
        }
        for name in resumeNames {
            workspaceObservers.append(
                wsCenter.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    Task { @MainActor in self?.setRenderPaused(false) }
                }
            )
        }
        for name in [
            NSWorkspace.didActivateApplicationNotification,
            NSWorkspace.didDeactivateApplicationNotification,
            NSWorkspace.didHideApplicationNotification,
            NSWorkspace.didUnhideApplicationNotification,
            NSWorkspace.activeSpaceDidChangeNotification
        ] {
            workspaceObservers.append(
                wsCenter.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                    Task { @MainActor in self?.evaluateScreenOcclusion() }
                }
            )
        }

        let distCenter = DistributedNotificationCenter.default()
        distributedObservers.append(
            distCenter.addObserver(
                forName: Notification.Name("com.apple.screenIsLocked"),
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor in self?.setRenderPaused(true) }
            }
        )
        distributedObservers.append(
            distCenter.addObserver(
                forName: Notification.Name("com.apple.screenIsUnlocked"),
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor in self?.setRenderPaused(false) }
            }
        )
    }

    func setOcclusionPauseEnabled(_ enabled: Bool) {
        if occlusionPauseEnabled == enabled {
            if enabled && occlusionTimer == nil {
                startOcclusionTimer()
                evaluateScreenOcclusion()
            }
            return
        }
        occlusionPauseEnabled = enabled
        if enabled {
            startOcclusionTimer()
            evaluateScreenOcclusion()
        } else {
            occlusionTimer?.invalidate()
            occlusionTimer = nil
            for idx in managedScreens.indices {
                managedScreens[idx].isOccluded = false
            }
            syncAllScreenPauseStates()
        }
    }

    private func startOcclusionTimer() {
        occlusionTimer?.invalidate()
        let timer = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.evaluateScreenOcclusion() }
        }
        timer.tolerance = 0.4
        occlusionTimer = timer
    }

    /// Checks per-screen whether foreground normal application windows (single maximized/full-screen
    /// or split-screen/tiled multi-window layouts) jointly cover >=90% of that display's visible
    /// desktop area. Only occluded screens pause (0% CPU/GPU); visible screens keep rendering smoothly.
    private func evaluateScreenOcclusion() {
        guard occlusionPauseEnabled, !isRenderPaused, !managedScreens.isEmpty else { return }
        let ownPID = ProcessInfo.processInfo.processIdentifier
        let ownIDs = ownWindowNumbers
        let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
        guard let windowList = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else {
            return
        }

        let ignoredSystemOwners: Set<String> = [
            "Window Server",
            "WindowManager",
            "窗口管理器",
            "Dock",
            "程序坞",
            "Control Center",
            "控制中心",
            "Notification Center",
            "NotificationCenter",
            "通知中心",
            "Spotlight",
            "聚焦",
            "Wallpaper",
            "墙纸"
        ]

        var opaqueAppRects: [ScreenRect] = []
        for info in windowList {
            let layer = (info[kCGWindowLayer as String] as? Int) ?? 0
            if layer != 0 { continue }
            if let alpha = info[kCGWindowAlpha as String] as? Double, alpha < 0.90 { continue }
            if let pid = info[kCGWindowOwnerPID as String] as? Int32, pid == ownPID { continue }
            if let num = info[kCGWindowNumber as String] as? UInt32, ownIDs.contains(num) { continue }
            if let owner = info[kCGWindowOwnerName as String] as? String,
               ignoredSystemOwners.contains(owner) {
                continue
            }
            guard let boundsDict = info[kCGWindowBounds as String] as? [String: Any],
                  let x = boundsDict["X"] as? Double,
                  let y = boundsDict["Y"] as? Double,
                  let w = boundsDict["Width"] as? Double,
                  let h = boundsDict["Height"] as? Double,
                  w >= 260, h >= 220 else {
                continue
            }
            opaqueAppRects.append(ScreenRect(x: x, y: y, width: w, height: h))
        }

        for idx in managedScreens.indices {
            let visibleRect = managedScreens[idx].quartzVisibleFrame
            managedScreens[idx].isOccluded = ObstacleGeometry.isScreenOccluded(
                screenVisibleRect: visibleRect,
                windowRects: opaqueAppRects,
                threshold: 0.90
            )
        }
        syncAllScreenPauseStates()
    }

    private func syncAllScreenPauseStates() {
        for idx in managedScreens.indices {
            guard managedScreens[idx].isLoaded else { continue }
            let shouldPause = isRenderPaused || (occlusionPauseEnabled && managedScreens[idx].isOccluded)
            if managedScreens[idx].lastDispatchedPaused != shouldPause {
                managedScreens[idx].lastDispatchedPaused = shouldPause
                let js = "window.__DESKLIVE_SET_PAUSED__ && window.__DESKLIVE_SET_PAUSED__(\(shouldPause ? "true" : "false"));"
                managedScreens[idx].webView.evaluateJavaScript(js, completionHandler: nil)

                // Flush any obstacle update queued while this display was paused
                if !shouldPause, let queued = managedScreens[idx].pendingObstacles {
                    managedScreens[idx].pendingObstacles = nil
                    if let script = try? HostToWebMessage.desktopObstacles(queued).javascriptDispatchSnippet() {
                        managedScreens[idx].webView.evaluateJavaScript(script, completionHandler: nil)
                    }
                }
            }
        }

        let allPaused = isRenderPaused || (!managedScreens.isEmpty && managedScreens.allSatisfy {
            $0.isLoaded && $0.lastDispatchedPaused
        })
        if lastReportedAllPaused != allPaused {
            lastReportedAllPaused = allPaused
            onRenderPauseChanged?(allPaused)
        }
    }

    func setRenderPaused(_ paused: Bool) {
        guard isRenderPaused != paused else { return }
        isRenderPaused = paused
        syncAllScreenPauseStates()
        if !paused && occlusionPauseEnabled {
            evaluateScreenOcclusion()
        }
    }

    func start() {
        rebuildWindowsForCurrentScreens()
        if occlusionPauseEnabled {
            startOcclusionTimer()
            evaluateScreenOcclusion()
        }
    }

    func shutdown() {
        occlusionTimer?.invalidate()
        occlusionTimer = nil
        for entry in managedScreens {
            entry.webView.configuration.userContentController.removeScriptMessageHandler(
                forName: DeskLiveBridgeContract.scriptMessageHandlerName
            )
            entry.window.orderOut(nil)
            entry.window.close()
        }
        managedScreens.removeAll()
    }

    func reloadAllWebViews() {
        let url = DeskLiveBridgeContract.entryURL(for: .wallpaper)
        for entry in managedScreens {
            entry.webView.load(URLRequest(url: url))
        }
    }

    /// Sends a Host -> Web message to a single target WebView.
    func send(_ message: HostToWebMessage, to webView: WKWebView) {
        guard let script = try? message.javascriptDispatchSnippet() else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    /// Sends a Host -> Web message to all active wallpaper WebViews.
    func broadcast(_ message: HostToWebMessage) {
        guard let script = try? message.javascriptDispatchSnippet() else { return }
        for entry in managedScreens {
            entry.webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    /// Broadcasts authoritative ecosystem state from the primary display to all follower wallpaper WebViews.
    func broadcastToFollowers(_ message: HostToWebMessage, excluding sourceWebView: WKWebView? = nil) {
        guard let script = try? message.javascriptDispatchSnippet() else { return }
        for entry in managedScreens {
            if entry.viewportSlice.isPrimary { continue }
            if entry.lastDispatchedPaused || !entry.isLoaded { continue }
            if let sourceWebView, entry.webView === sourceWebView { continue }
            entry.webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    /// Sends screen-specific obstacles to the matching screen's wallpaper WebView.
    /// If that screen is currently paused/occluded, queues the payload until it becomes visible again.
    func sendObstacles(_ payload: DesktopObstaclesPayload, forScreenKey screenKey: String) {
        if let idx = managedScreens.firstIndex(where: { $0.screenKey == screenKey }) {
            if managedScreens[idx].lastDispatchedPaused {
                managedScreens[idx].pendingObstacles = payload
                return
            }
            guard let script = try? HostToWebMessage.desktopObstacles(payload).javascriptDispatchSnippet() else { return }
            managedScreens[idx].webView.evaluateJavaScript(script, completionHandler: nil)
        } else if let idx = managedScreens.indices.first {
            if managedScreens[idx].lastDispatchedPaused {
                managedScreens[idx].pendingObstacles = payload
                return
            }
            guard let script = try? HostToWebMessage.desktopObstacles(payload).javascriptDispatchSnippet() else { return }
            managedScreens[idx].webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    // MARK: - Multi-Screen Wallpaper Window Management

    private func setupScreenChangeObserver() {
        screenObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didChangeScreenParametersNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.rebuildWindowsForCurrentScreens()
                self?.onScreensChanged?()
            }
        }
    }

    private func rebuildWindowsForCurrentScreens() {
        let screens = NSScreen.screens
        guard let primary = screens.first else { return }
        let primaryHeight = Double(primary.frame.height)

        let screenDescriptors: [(screenKey: String, isPrimary: Bool, quartzFrame: ScreenRect)] =
            screens.enumerated().map { idx, screen in
                let cocoa = ScreenRect(
                    x: Double(screen.frame.origin.x),
                    y: Double(screen.frame.origin.y),
                    width: Double(screen.frame.size.width),
                    height: Double(screen.frame.size.height)
                )
                let quartz = ObstacleGeometry.cocoaScreenToQuartzRect(cocoa, primaryScreenHeight: primaryHeight)
                return (Self.screenIdentifier(for: screen), idx == 0, quartz)
            }
        let span = ObstacleGeometry.computeUnifiedDesktopSpan(screens: screenDescriptors)

        var existingByKey: [String: ManagedScreen] = [:]
        for entry in managedScreens {
            existingByKey[entry.screenKey] = entry
        }

        var nextScreens: [ManagedScreen] = []
        var activeKeys = Set<String>()

        for (idx, screen) in screens.enumerated() {
            let key = Self.screenIdentifier(for: screen)
            activeKeys.insert(key)
            let quartzFrame = screenDescriptors[idx].quartzFrame
            let cocoaVisible = ScreenRect(
                x: Double(screen.visibleFrame.origin.x),
                y: Double(screen.visibleFrame.origin.y),
                width: Double(screen.visibleFrame.size.width),
                height: Double(screen.visibleFrame.size.height)
            )
            let quartzVisibleFrame = ObstacleGeometry.cocoaScreenToQuartzRect(
                cocoaVisible,
                primaryScreenHeight: primaryHeight
            )
            let slice = span.slices[key] ?? DesktopViewportSlicePayload(
                screenKey: key,
                isPrimary: idx == 0,
                screenCount: screens.count,
                fullWidth: max(1, Double(screen.frame.width)),
                fullHeight: max(1, Double(screen.frame.height)),
                offsetX: 0,
                offsetY: 0,
                width: max(1, Double(screen.frame.width)),
                height: max(1, Double(screen.frame.height))
            )

            if var existing = existingByKey[key] {
                existing.window.setFrame(screen.frame, display: true)
                existing.viewportSlice = slice
                existing.quartzFrame = quartzFrame
                existing.quartzVisibleFrame = quartzVisibleFrame
                nextScreens.append(existing)
                if existing.isLoaded {
                    send(.desktopViewport(slice), to: existing.webView)
                }
            } else {
                let created = createManagedScreen(
                    for: screen,
                    key: key,
                    slice: slice,
                    quartzFrame: quartzFrame,
                    quartzVisibleFrame: quartzVisibleFrame
                )
                nextScreens.append(created)
            }
        }

        // Clean up windows for disconnected screens
        for entry in managedScreens where !activeKeys.contains(entry.screenKey) {
            entry.webView.configuration.userContentController.removeScriptMessageHandler(
                forName: DeskLiveBridgeContract.scriptMessageHandlerName
            )
            entry.window.orderOut(nil)
            entry.window.close()
        }

        managedScreens = nextScreens
        applyWallpaperWindowAttributes()
    }

    private func createManagedScreen(
        for screen: NSScreen,
        key: String,
        slice: DesktopViewportSlicePayload,
        quartzFrame: ScreenRect,
        quartzVisibleFrame: ScreenRect
    ) -> ManagedScreen {
        // Use zero origin when passing `screen:`; AppKit offsets contentRect by screen.frame.origin automatically.
        let window = DesktopWallpaperWindow(
            contentRect: NSRect(origin: .zero, size: screen.frame.size),
            styleMask: [.borderless],
            backing: .buffered,
            defer: false,
            screen: screen
        )
        window.setFrame(screen.frame, display: false)

        window.isReleasedWhenClosed = false
        window.isOpaque = false
        window.hasShadow = false
        window.backgroundColor = .clear
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = false
        window.ignoresMouseEvents = true
        window.acceptsMouseMovedEvents = false

        let config = makeWebViewConfiguration()
        let webView = WKWebView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        window.contentView = webView

        let url = DeskLiveBridgeContract.entryURL(for: .wallpaper)
        webView.load(URLRequest(url: url))

        return ManagedScreen(
            screenKey: key,
            window: window,
            webView: webView,
            viewportSlice: slice,
            quartzFrame: quartzFrame,
            quartzVisibleFrame: quartzVisibleFrame,
            isLoaded: false
        )
    }

    private func makeWebViewConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(schemeHandler, forURLScheme: DeskLiveBridgeContract.urlScheme)

        let userContentController = WKUserContentController()
        let hostFlagScript = WKUserScript(
            source: DeskLiveBridgeContract.documentStartInjectionScript(for: .wallpaper),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        userContentController.addUserScript(hostFlagScript)
        userContentController.add(
            WeakScriptMessageHandler(delegate: self),
            name: DeskLiveBridgeContract.scriptMessageHandlerName
        )

        config.userContentController = userContentController
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        return config
    }

    private func applyWallpaperWindowAttributes() {
        let wallpaperLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) - 1)

        for entry in managedScreens {
            let window = entry.window
            window.ignoresMouseEvents = true
            window.level = wallpaperLevel
            window.collectionBehavior = [
                .canJoinAllSpaces,
                .stationary,
                .ignoresCycle,
                .fullScreenAuxiliary
            ]
            window.orderBack(nil)
            window.orderFront(nil)
        }
    }

    static func screenIdentifier(for screen: NSScreen) -> String {
        if let num = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber {
            return "display-\(num.uint32Value)"
        }
        return "display-\(Int(screen.frame.origin.x))x\(Int(screen.frame.origin.y))"
    }

    private func screenKey(for webView: WKWebView) -> String? {
        managedScreens.first(where: { $0.webView === webView })?.screenKey
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == DeskLiveBridgeContract.scriptMessageHandlerName else { return }
        guard let parsed = WebToHostMessage.parse(body: message.body) else { return }
        guard let sourceWebView = message.webView else { return }
        onWebMessage?(parsed, sourceWebView, screenKey(for: sourceWebView))
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        var matchedKey: String?
        if let idx = managedScreens.firstIndex(where: { $0.webView === webView }) {
            managedScreens[idx].isLoaded = true
            matchedKey = managedScreens[idx].screenKey
        }
        onWebMessage?(.ready(ReadyRequest(surface: .wallpaper)), webView, matchedKey)
        if occlusionPauseEnabled {
            evaluateScreenOcclusion()
        } else {
            syncAllScreenPauseStates()
        }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }
        if url.scheme == DeskLiveBridgeContract.urlScheme || url.scheme == "about" {
            decisionHandler(.allow)
            return
        }
        if navigationAction.navigationType == .linkActivated {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }
}
