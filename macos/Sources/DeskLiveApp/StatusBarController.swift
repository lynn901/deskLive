import AppKit
import Foundation
import WebKit
import DeskLiveCore

/// Hosts the lightweight `surface=menubar` WKWebView inside an `NSPopover` with native translucency.
@MainActor
private final class MenuBarPopoverViewController: NSViewController {
    let webView: WKWebView
    private let preferredSize: NSSize

    init(webView: WKWebView, preferredSize: NSSize) {
        self.webView = webView
        self.preferredSize = preferredSize
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func loadView() {
        let container = NSVisualEffectView(frame: NSRect(origin: .zero, size: preferredSize))
        container.material = .popover
        container.blendingMode = .behindWindow
        container.state = .active
        container.autoresizingMask = [.width, .height]

        webView.frame = container.bounds
        webView.autoresizingMask = [.width, .height]
        container.addSubview(webView)

        self.view = container
        self.preferredContentSize = preferredSize
    }
}

/// Manages the permanent macOS menu bar item:
/// - Left-click toggles a native `NSPopover` embedding the lightweight `desklive://app/?surface=menubar` control widget.
/// - Right-click (or Ctrl-click) opens a minimal fallback menu (Refresh Location, Quit DeskLive).
@MainActor
final class StatusBarController: NSObject, NSPopoverDelegate, NSMenuDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    static let defaultPopoverSize = NSSize(width: 360, height: 560)

    var onWebMessage: ((WebToHostMessage, WKWebView) -> Void)?
    var onPopoverWillShow: ((WKWebView) -> Void)?
    var onRefreshLocation: (() -> Void)?
    var onQuit: (() -> Void)?

    private let schemeHandler: LocalAssetSchemeHandler
    private var statusItem: NSStatusItem?
    private let popover = NSPopover()
    private var popoverWebView: WKWebView?
    private var isPopoverWebViewLoaded = false
    private let fallbackMenu = NSMenu()
    private var globalClickMonitor: Any?
    private var resignActiveObserver: NSObjectProtocol?

    /// Window number of the popover window when visible, so obstacle detection excludes DeskLive UI.
    var ownWindowNumbers: Set<UInt32> {
        guard let windowNumber = popover.contentViewController?.view.window?.windowNumber,
              windowNumber > 0 else {
            return []
        }
        return [UInt32(windowNumber)]
    }

    init(schemeHandler: LocalAssetSchemeHandler? = nil) {
        self.schemeHandler = schemeHandler ?? LocalAssetSchemeHandler()
        super.init()
    }

    deinit {
        if let monitor = globalClickMonitor {
            NSEvent.removeMonitor(monitor)
        }
        if let observer = resignActiveObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func setup() {
        setupFallbackMenu()
        setupPopover()
        setupStatusItem()
    }

    func shutdown() {
        stopDismissMonitors()
        if popover.isShown {
            popover.performClose(nil)
        }
        if let webView = popoverWebView {
            webView.configuration.userContentController.removeScriptMessageHandler(
                forName: DeskLiveBridgeContract.scriptMessageHandlerName
            )
            webView.navigationDelegate = nil
        }
        popoverWebView = nil
        if let item = statusItem {
            NSStatusBar.system.removeStatusItem(item)
            statusItem = nil
        }
    }

    /// Sends a Host -> Web message to the menu bar popover WebView.
    func send(_ message: HostToWebMessage) {
        guard let webView = popoverWebView else { return }
        guard let script = try? message.javascriptDispatchSnippet() else { return }
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    func closePopover() {
        if popover.isShown {
            popover.performClose(nil)
        }
    }

    // MARK: - Setup

    private func setupStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = item.button {
            let icon = Self.makeMenuBarTemplateIcon()
            icon.accessibilityDescription = "DeskLive"
            button.image = icon
            button.imagePosition = .imageOnly
            button.toolTip = "DeskLive · 绿野绘卷（左键打开控制面板，右键快捷菜单）"
            button.target = self
            button.action = #selector(handleStatusButtonAction(_:))
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        }
        statusItem = item
    }

    /// Draws a crisp 18x18 pt storybook valley template icon (rolling hill + rounded lone tree + tiny bird/leaf)
    /// that automatically adapts to macOS light and dark menu bars.
    static func makeMenuBarTemplateIcon() -> NSImage {
        let size = NSSize(width: 18, height: 18)
        let image = NSImage(size: size, flipped: false) { _ in
            NSColor.black.setFill()
            NSColor.black.setStroke()

            // Rolling foreground & distant hill arcs
            let farHill = NSBezierPath()
            farHill.move(to: NSPoint(x: 1.5, y: 4.1))
            farHill.curve(to: NSPoint(x: 16.5, y: 4.6),
                          controlPoint1: NSPoint(x: 6.2, y: 7.4),
                          controlPoint2: NSPoint(x: 12.2, y: 6.6))
            farHill.lineWidth = 1.25
            farHill.lineCapStyle = .round
            farHill.stroke()

            let nearHill = NSBezierPath()
            nearHill.move(to: NSPoint(x: 1.8, y: 2.8))
            nearHill.curve(to: NSPoint(x: 16.2, y: 2.8),
                           controlPoint1: NSPoint(x: 5.8, y: 4.8),
                           controlPoint2: NSPoint(x: 12.0, y: 1.8))
            nearHill.lineWidth = 1.35
            nearHill.lineCapStyle = .round
            nearHill.stroke()

            // Rounded storybook lone tree canopy (left-center)
            let canopy = NSBezierPath()
            canopy.appendOval(in: NSRect(x: 3.1, y: 8.6, width: 5.6, height: 5.1))
            canopy.appendOval(in: NSRect(x: 5.9, y: 7.8, width: 4.2, height: 4.2))
            canopy.appendOval(in: NSRect(x: 4.8, y: 10.6, width: 4.3, height: 3.8))
            canopy.fill()

            // Tree trunk curving gently into the hill
            let trunk = NSBezierPath()
            trunk.move(to: NSPoint(x: 6.5, y: 8.6))
            trunk.curve(to: NSPoint(x: 6.2, y: 4.5),
                        controlPoint1: NSPoint(x: 6.4, y: 7.2),
                        controlPoint2: NSPoint(x: 6.3, y: 5.8))
            trunk.lineWidth = 1.55
            trunk.lineCapStyle = .round
            trunk.stroke()

            // Small companion cypress spire (right)
            let cypress = NSBezierPath()
            cypress.move(to: NSPoint(x: 13.0, y: 11.4))
            cypress.curve(to: NSPoint(x: 11.4, y: 5.6),
                          controlPoint1: NSPoint(x: 11.9, y: 9.4),
                          controlPoint2: NSPoint(x: 11.3, y: 7.2))
            cypress.line(to: NSPoint(x: 14.6, y: 5.6))
            cypress.curve(to: NSPoint(x: 13.0, y: 11.4),
                          controlPoint1: NSPoint(x: 14.7, y: 7.2),
                          controlPoint2: NSPoint(x: 14.1, y: 9.4))
            cypress.close()
            cypress.fill()

            // Tiny drifting bird / leaf accent in upper-right sky
            let bird = NSBezierPath()
            bird.move(to: NSPoint(x: 11.5, y: 14.3))
            bird.curve(to: NSPoint(x: 13.3, y: 14.4),
                       controlPoint1: NSPoint(x: 12.1, y: 15.1),
                       controlPoint2: NSPoint(x: 12.8, y: 14.9))
            bird.curve(to: NSPoint(x: 15.2, y: 14.8),
                       controlPoint1: NSPoint(x: 13.9, y: 15.2),
                       controlPoint2: NSPoint(x: 14.6, y: 15.1))
            bird.lineWidth = 1.15
            bird.lineCapStyle = .round
            bird.stroke()

            return true
        }
        image.isTemplate = true
        return image
    }

    private func setupFallbackMenu() {
        fallbackMenu.delegate = self
        fallbackMenu.removeAllItems()

        let refreshItem = NSMenuItem(
            title: "刷新定位",
            action: #selector(handleRefreshLocation),
            keyEquivalent: "r"
        )
        refreshItem.target = self

        let quitItem = NSMenuItem(
            title: "退出 DeskLive",
            action: #selector(handleQuit),
            keyEquivalent: "q"
        )
        quitItem.target = self

        fallbackMenu.addItem(refreshItem)
        fallbackMenu.addItem(.separator())
        fallbackMenu.addItem(quitItem)
    }

    private func setupPopover() {
        popover.contentSize = Self.defaultPopoverSize
        popover.behavior = .transient
        popover.animates = true
        popover.delegate = self
    }

    private func ensurePopoverWebView() -> WKWebView {
        if let existing = popoverWebView {
            return existing
        }
        let webView = makePopoverWebView()
        popoverWebView = webView
        popover.contentViewController = MenuBarPopoverViewController(
            webView: webView,
            preferredSize: Self.defaultPopoverSize
        )
        webView.load(URLRequest(url: DeskLiveBridgeContract.entryURL(for: .menubar)))
        return webView
    }

    private func makePopoverWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(schemeHandler, forURLScheme: DeskLiveBridgeContract.urlScheme)

        let userContentController = WKUserContentController()
        let hostFlagScript = WKUserScript(
            source: DeskLiveBridgeContract.documentStartInjectionScript(for: .menubar),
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

        let webView = WKWebView(
            frame: NSRect(origin: .zero, size: Self.defaultPopoverSize),
            configuration: config
        )
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        return webView
    }

    // MARK: - Status Item Click Handling

    @objc private func handleStatusButtonAction(_ sender: NSStatusBarButton) {
        let event = NSApp.currentEvent
        let isRightClick = event?.type == .rightMouseUp
            || (event?.type == .leftMouseUp && (event?.modifierFlags.contains(.control) ?? false))

        if isRightClick {
            closePopover()
            showFallbackMenu(from: sender)
        } else {
            togglePopover(from: sender)
        }
    }

    private func togglePopover(from button: NSStatusBarButton) {
        if popover.isShown {
            popover.performClose(nil)
            return
        }

        let webView = ensurePopoverWebView()
        if webView.url == nil {
            webView.load(URLRequest(url: DeskLiveBridgeContract.entryURL(for: .menubar)))
        }

        NSApp.activate(ignoringOtherApps: true)
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        popover.contentViewController?.view.window?.makeKey()
        startDismissMonitors()
    }

    private func showFallbackMenu(from button: NSStatusBarButton) {
        guard let item = statusItem else { return }
        item.menu = fallbackMenu
        button.performClick(nil)
    }

    // MARK: - Popover Dismiss Monitors

    private func startDismissMonitors() {
        stopDismissMonitors()

        // Global monitor only fires for clicks delivered outside DeskLive (desktop / other apps),
        // ensuring reliable auto-dismiss for LSUIElement/.accessory apps.
        globalClickMonitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.leftMouseDown, .rightMouseDown]
        ) { [weak self] _ in
            Task { @MainActor in
                self?.closePopover()
            }
        }

        resignActiveObserver = NotificationCenter.default.addObserver(
            forName: NSApplication.didResignActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.closePopover()
            }
        }
    }

    private func stopDismissMonitors() {
        if let monitor = globalClickMonitor {
            NSEvent.removeMonitor(monitor)
            globalClickMonitor = nil
        }
        if let observer = resignActiveObserver {
            NotificationCenter.default.removeObserver(observer)
            resignActiveObserver = nil
        }
    }

    // MARK: - NSPopoverDelegate

    func popoverWillShow(_ notification: Notification) {
        if let webView = popoverWebView, isPopoverWebViewLoaded {
            onPopoverWillShow?(webView)
        }
    }

    func popoverDidClose(_ notification: Notification) {
        stopDismissMonitors()
    }

    // MARK: - NSMenuDelegate

    func menuDidClose(_ menu: NSMenu) {
        if menu === fallbackMenu {
            statusItem?.menu = nil
        }
    }

    // MARK: - WKScriptMessageHandler

    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard message.name == DeskLiveBridgeContract.scriptMessageHandlerName else { return }
        guard let parsed = WebToHostMessage.parse(body: message.body) else { return }
        guard let sourceWebView = message.webView ?? popoverWebView else { return }
        onWebMessage?(parsed, sourceWebView)
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === popoverWebView {
            isPopoverWebViewLoaded = true
        }
        onWebMessage?(.ready(ReadyRequest(surface: .menubar)), webView)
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

    // MARK: - Fallback Menu Actions

    @objc private func handleRefreshLocation() {
        onRefreshLocation?()
    }

    @objc private func handleQuit() {
        onQuit?()
    }
}
