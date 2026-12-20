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
        var isLoaded: Bool = false
    }

    private var managedScreens: [ManagedScreen] = []
    private let schemeHandler: LocalAssetSchemeHandler
    private var screenObserver: NSObjectProtocol?

    var onWebMessage: ((WebToHostMessage, WKWebView, String?) -> Void)?
    var onScreensChanged: (() -> Void)?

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

    /// Sends screen-specific obstacles to the matching screen's wallpaper WebView.
    func sendObstacles(_ payload: DesktopObstaclesPayload, forScreenKey screenKey: String) {
        let message = HostToWebMessage.desktopObstacles(payload)
        guard let script = try? message.javascriptDispatchSnippet() else { return }

        if let target = managedScreens.first(where: { $0.screenKey == screenKey }) {
            target.webView.evaluateJavaScript(script, completionHandler: nil)
        } else if let first = managedScreens.first {
            first.webView.evaluateJavaScript(script, completionHandler: nil)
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
        applyWallpaperWindowAttributes()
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

        return ManagedScreen(screenKey: key, window: window, webView: webView, isLoaded: false)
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
