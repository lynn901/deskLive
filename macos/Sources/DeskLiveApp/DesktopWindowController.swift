import AppKit
import CoreGraphics
import Foundation
import WebKit
import DeskLiveCore

/// Weak proxy to prevent retain cycles between `WKUserContentController` and `DesktopWindowController`.
private final class WeakScriptMessageHandler: NSObject, WKScriptMessageHandler {
    weak var delegate: WKScriptMessageHandler?

    init(delegate: WKScriptMessageHandler) {
        self.delegate = delegate
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        delegate?.userContentController(userContentController, didReceive: message)
    }
}

/// Custom borderless NSWindow that acts as a non-interactive desktop wallpaper by default
/// and promotes cleanly to an interactive key window when the user enters interactive mode.
final class DesktopWallpaperWindow: NSWindow {
    var allowsKeyFocus: Bool = false
    var onEscapeKeyPressed: (() -> Void)?

    override var canBecomeKey: Bool {
        allowsKeyFocus
    }

    override var canBecomeMain: Bool {
        allowsKeyFocus
    }

    override func cancelOperation(_ sender: Any?) {
        onEscapeKeyPressed?()
    }

    override func keyDown(with event: NSEvent) {
        // Escape key (keyCode 53) exits interactive mode back to wallpaper layer
        if event.keyCode == 53, allowsKeyFocus {
            onEscapeKeyPressed?()
            return
        }
        super.keyDown(with: event)
    }
}

/// Manages multi-screen wallpaper/interactive windows and bidirectional JS <-> Swift bridge messaging.
@MainActor
final class DesktopWindowController: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    struct ManagedScreen {
        let screenKey: String
        let window: DesktopWallpaperWindow
        let webView: WKWebView
        var isLoaded: Bool = false
    }

    private(set) var mode: DesktopWindowMode = .wallpaper
    private(set) var avoidanceEnabled: Bool = true
    private(set) var debugOverlay: Bool = false

    private var managedScreens: [ManagedScreen] = []
    private let schemeHandler: LocalAssetSchemeHandler
    private var screenObserver: NSObjectProtocol?

    var onWebMessage: ((WebToHostMessage) -> Void)?
    var onModeChanged: ((DesktopModePayload) -> Void)?
    var onScreensChanged: (() -> Void)?

    /// Window numbers belonging to DeskLive itself, used by `DesktopObstacleDetector` to avoid self-detection.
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

    var currentModePayload: DesktopModePayload {
        DesktopModePayload(
            mode: mode,
            avoidanceEnabled: avoidanceEnabled,
            debugOverlay: debugOverlay
        )
    }

    override init() {
        self.schemeHandler = LocalAssetSchemeHandler()
        super.init()
        setupScreenChangeObserver()
    }

    deinit {
        if let observer = screenObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func start() {
        rebuildWindowsForCurrentScreens()
    }

    func shutdown() {
        for entry in managedScreens {
            entry.webView.configuration.userContentController.removeScriptMessageHandler(
                forName: DeskLiveBridgeContract.scriptMessageHandlerName
            )
            entry.window.orderOut(nil)
            entry.window.close()
        }
        managedScreens.removeAll()
    }

    func setMode(_ newMode: DesktopWindowMode) {
        let changed = (mode != newMode)
        mode = newMode
        applyWindowLayerAndFocus()
        pushModeToAllWebViews()
        if changed {
            onModeChanged?(currentModePayload)
        }
    }

    func toggleMode() {
        setMode(mode == .wallpaper ? .interactive : .wallpaper)
    }

    func updateAvoidance(enabled: Bool? = nil, debugOverlay: Bool? = nil) {
        if let enabled {
            self.avoidanceEnabled = enabled
        }
        if let debugOverlay {
            self.debugOverlay = debugOverlay
        }
        pushModeToAllWebViews()
        onModeChanged?(currentModePayload)
    }

    func reloadAllWebViews() {
        guard let url = URL(string: DeskLiveBridgeContract.entryURLString) else { return }
        for entry in managedScreens {
            entry.webView.load(URLRequest(url: url))
        }
    }

    /// Sends a Host -> Web message to all active WebViews.
    func broadcast(_ message: HostToWebMessage) {
        guard let script = try? message.javascriptDispatchSnippet() else { return }
        for entry in managedScreens {
            entry.webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    /// Sends screen-specific obstacles to the matching screen's WebView (or primary if matched by key).
    func sendObstacles(_ payload: DesktopObstaclesPayload, forScreenKey screenKey: String) {
        let message = HostToWebMessage.desktopObstacles(payload)
        guard let script = try? message.javascriptDispatchSnippet() else { return }

        if let target = managedScreens.first(where: { $0.screenKey == screenKey }) {
            target.webView.evaluateJavaScript(script, completionHandler: nil)
        } else if let first = managedScreens.first {
            first.webView.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    func pushModeToAllWebViews() {
        broadcast(.desktopMode(currentModePayload))
    }

    // MARK: - Multi-Screen Window Management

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
        guard !screens.isEmpty else { return }

        var existingByKey: [String: ManagedScreen] = [:]
        for entry in managedScreens {
            existingByKey[entry.screenKey] = entry
        }

        var nextScreens: [ManagedScreen] = []
        var activeKeys = Set<String>()

        for screen in screens {
            let key = Self.screenIdentifier(for: screen)
            activeKeys.insert(key)

            if let existing = existingByKey[key] {
                existing.window.setFrame(screen.frame, display: true)
                nextScreens.append(existing)
            } else {
                let created = createManagedScreen(for: screen, key: key)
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
        applyWindowLayerAndFocus()
    }

    private func createManagedScreen(for screen: NSScreen, key: String) -> ManagedScreen {
        let window = DesktopWallpaperWindow(
            contentRect: screen.frame,
            styleMask: [.borderless],
            backing: .buffered,
            defer: false,
            screen: screen
        )

        window.isReleasedWhenClosed = false
        window.isOpaque = false
        window.hasShadow = false
        window.backgroundColor = .clear
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.isMovableByWindowBackground = false
        window.acceptsMouseMovedEvents = true
        window.onEscapeKeyPressed = { [weak self] in
            Task { @MainActor in
                self?.setMode(.wallpaper)
            }
        }

        let config = makeWebViewConfiguration()
        let webView = WKWebView(frame: NSRect(origin: .zero, size: screen.frame.size), configuration: config)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        window.contentView = webView

        if let url = URL(string: DeskLiveBridgeContract.entryURLString) {
            webView.load(URLRequest(url: url))
        }

        return ManagedScreen(screenKey: key, window: window, webView: webView, isLoaded: false)
    }

    private func makeWebViewConfiguration() -> WKWebViewConfiguration {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(schemeHandler, forURLScheme: DeskLiveBridgeContract.urlScheme)

        let userContentController = WKUserContentController()
        let hostFlagScript = WKUserScript(
            source: DeskLiveBridgeContract.documentStartInjectionScript,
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

    private func applyWindowLayerAndFocus() {
        let wallpaperLevel = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopIconWindow)) - 1)
        let interactiveScreenKey = Self.preferredInteractiveScreenKey()

        for entry in managedScreens {
            let window = entry.window
            let isInteractiveTarget = (mode == .interactive && entry.screenKey == interactiveScreenKey)

            if isInteractiveTarget {
                window.allowsKeyFocus = true
                window.ignoresMouseEvents = false
                window.level = .floating
                window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
                window.orderFrontRegardless()
                window.makeKeyAndOrderFront(nil)
                NSApp.activate(ignoringOtherApps: true)
            } else {
                window.allowsKeyFocus = false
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
    }

    static func screenIdentifier(for screen: NSScreen) -> String {
        if let num = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber {
            return "display-\(num.uint32Value)"
        }
        return "display-\(Int(screen.frame.origin.x))x\(Int(screen.frame.origin.y))"
    }

    private static func preferredInteractiveScreenKey() -> String {
        let mouseLocation = NSEvent.mouseLocation
        if let screenUnderCursor = NSScreen.screens.first(where: { NSMouseInRect(mouseLocation, $0.frame, false) }) {
            return screenIdentifier(for: screenUnderCursor)
        }
        if let main = NSScreen.main ?? NSScreen.screens.first {
            return screenIdentifier(for: main)
        }
        return ""
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == DeskLiveBridgeContract.scriptMessageHandlerName else { return }
        guard let parsed = WebToHostMessage.parse(body: message.body) else { return }
        onWebMessage?(parsed)
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let idx = managedScreens.firstIndex(where: { $0.webView === webView }) {
            managedScreens[idx].isLoaded = true
        }
        pushModeToAllWebViews()
        onWebMessage?(.ready)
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
        // Keep desklive:// and about: inside the WebView; open external clicked links in default browser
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
