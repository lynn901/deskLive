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
            if let symbol = NSImage(systemSymbolName: "leaf.fill", accessibilityDescription: "DeskLive") {
                symbol.isTemplate = true
                button.image = symbol
            } else {
                button.title = "DeskLive"
            }
            button.toolTip = "DeskLive · 绿野绘卷（左键打开控制面板，右键快捷菜单）"
            button.target = self
            button.action = #selector(handleStatusButtonAction(_:))
            button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        }
        statusItem = item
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
        let webView = makePopoverWebView()
        popoverWebView = webView

        let viewController = MenuBarPopoverViewController(
            webView: webView,
            preferredSize: Self.defaultPopoverSize
        )
        popover.contentViewController = viewController
        popover.contentSize = Self.defaultPopoverSize
        popover.behavior = .transient
        popover.animates = true
        popover.delegate = self

        // Preload lightweight menubar surface so the first click opens immediately with zero flash.
        let url = DeskLiveBridgeContract.entryURL(for: .menubar)
        webView.load(URLRequest(url: url))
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

        if let webView = popoverWebView, webView.url == nil {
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
