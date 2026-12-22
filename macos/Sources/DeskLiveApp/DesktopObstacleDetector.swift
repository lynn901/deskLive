import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import DeskLiveCore

/// Scans macOS desktop files, folders (via AXUIElement with ~/Desktop fallback),
/// desktop widgets (via CGWindowListCopyWindowInfo), and MenuBar/Dock safe areas,
/// emitting normalized `DesktopObstaclesPayload` updates on change.
@MainActor
final class DesktopObstacleDetector {
    var ownWindowNumbersProvider: (() -> Set<UInt32>)?
    var onObstaclesUpdated: ((String, DesktopObstaclesPayload) -> Void)?

    private(set) var lastPayloadsByScreenKey: [String: DesktopObstaclesPayload] = [:]
    private(set) var primaryScreenKey: String?
    private(set) var hasAccessibilityPermission: Bool = AXIsProcessTrusted()

    var primaryScreenPayload: DesktopObstaclesPayload? {
        if let primaryScreenKey, let payload = lastPayloadsByScreenKey[primaryScreenKey] {
            return payload
        }
        return lastPayloadsByScreenKey.values.first
    }

    private var pollTimer: Timer?
    private var desktopDirSource: DispatchSourceFileSystemObject?
    private var desktopDirFD: Int32 = -1
    private var dsStoreSource: DispatchSourceFileSystemObject?
    private var dsStoreFD: Int32 = -1
    private var dsStoreReopenWorkItem: DispatchWorkItem?
    private var debounceWorkItem: DispatchWorkItem?
    private var dragFollowUpWorkItem: DispatchWorkItem?
    private var mouseEventMonitor: Any?
    private var didDragSinceMouseDown = false
    private let scanQueue = DispatchQueue(label: "com.desklive.obstacle-scan", qos: .utility)
    private var isScanning = false
    private var pendingRescan = false
    private var pendingForceEmit = false
    private var pendingForceRefreshFinder = false
    private var isPaused = false
    private let pollIntervalSeconds: TimeInterval

    private nonisolated static let finderBackoffLock = NSLock()
    private nonisolated(unsafe) static var finderBackoffUntil: Date = .distantPast
    private nonisolated(unsafe) static var cachedFinderItems: [RawQuartzItem] = []
    private nonisolated(unsafe) static var cachedFinderUpdatedAt: Date = .distantPast
    private nonisolated static let finderCacheTTLSeconds: TimeInterval = 5.0

    init(pollIntervalSeconds: TimeInterval = 5.0) {
        self.pollIntervalSeconds = pollIntervalSeconds
    }

    deinit {
        pollTimer?.invalidate()
        desktopDirSource?.cancel()
        dsStoreSource?.cancel()
        dsStoreReopenWorkItem?.cancel()
        debounceWorkItem?.cancel()
        dragFollowUpWorkItem?.cancel()
        if let monitor = mouseEventMonitor {
            NSEvent.removeMonitor(monitor)
        }
    }

    func start() {
        stop()
        isPaused = false
        startDesktopDirectoryWatcher()
        startDSStoreWatcher()
        startGlobalDragMonitor()
        startPollTimer()
        scanNow(forceEmit: true, forceRefreshFinder: true)
    }

    func stop() {
        pollTimer?.invalidate()
        pollTimer = nil
        debounceWorkItem?.cancel()
        debounceWorkItem = nil
        dragFollowUpWorkItem?.cancel()
        dragFollowUpWorkItem = nil
        dsStoreReopenWorkItem?.cancel()
        dsStoreReopenWorkItem = nil
        if let monitor = mouseEventMonitor {
            NSEvent.removeMonitor(monitor)
            mouseEventMonitor = nil
        }
        didDragSinceMouseDown = false
        desktopDirSource?.cancel()
        desktopDirSource = nil
        desktopDirFD = -1
        dsStoreSource?.cancel()
        dsStoreSource = nil
        dsStoreFD = -1
    }

    func setPaused(_ paused: Bool) {
        guard isPaused != paused else { return }
        isPaused = paused
        if paused {
            pollTimer?.invalidate()
            pollTimer = nil
            debounceWorkItem?.cancel()
            debounceWorkItem = nil
            dragFollowUpWorkItem?.cancel()
            dragFollowUpWorkItem = nil
        } else {
            startPollTimer()
            scanNow(forceEmit: false, forceRefreshFinder: true)
        }
    }

    private func startPollTimer() {
        pollTimer?.invalidate()
        let timer = Timer.scheduledTimer(withTimeInterval: pollIntervalSeconds, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.scanNow(forceEmit: false, forceRefreshFinder: false)
            }
        }
        // Allow macOS timer coalescing so the CPU stays in deeper idle states
        timer.tolerance = min(1.5, pollIntervalSeconds * 0.25)
        pollTimer = timer
    }

    /// Triggers an immediate scan of all screens.
    func scanNow(forceEmit: Bool = false, forceRefreshFinder: Bool = false) {
        if isPaused && !forceEmit {
            return
        }
        if isScanning {
            pendingRescan = true
            pendingForceEmit = pendingForceEmit || forceEmit
            pendingForceRefreshFinder = pendingForceRefreshFinder || forceRefreshFinder
            return
        }
        isScanning = true

        let screensSnapshot = captureScreenSnapshots()
        primaryScreenKey = screensSnapshot.first(where: { $0.isPrimary })?.screenKey ?? screensSnapshot.first?.screenKey
        let ownWindows = ownWindowNumbersProvider?() ?? []
        let currentPID = ProcessInfo.processInfo.processIdentifier
        let desktopURL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Desktop", isDirectory: true)

        scanQueue.async { [weak self] in
            let results = Self.performScan(
                screens: screensSnapshot,
                ownWindowNumbers: ownWindows,
                currentPID: currentPID,
                desktopURL: desktopURL,
                forceRefreshFinder: forceRefreshFinder
            )
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.isScanning = false
                self.handleScanResults(results, forceEmit: forceEmit)
                if self.pendingRescan {
                    let nextForce = self.pendingForceEmit
                    let nextFinder = self.pendingForceRefreshFinder
                    self.pendingRescan = false
                    self.pendingForceEmit = false
                    self.pendingForceRefreshFinder = false
                    self.scanNow(forceEmit: nextForce, forceRefreshFinder: nextFinder)
                }
            }
        }
    }

    /// Opens macOS System Settings -> Privacy & Security -> Accessibility (optionally prompting the system permission dialog).
    static func openAccessibilitySettings(promptSystemDialog: Bool = true) {
        if promptSystemDialog {
            let promptKey = kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
            let options = [promptKey: true] as CFDictionary
            _ = AXIsProcessTrustedWithOptions(options)
        }
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
    }

    // MARK: - Directory Watcher

    private func startDesktopDirectoryWatcher() {
        let desktopPath = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Desktop", isDirectory: true)
            .path

        let fd = open(desktopPath, O_EVTONLY)
        guard fd >= 0 else { return }
        desktopDirFD = fd

        let source = DispatchSource.makeFileSystemObjectSource(
            fileDescriptor: fd,
            eventMask: [.write, .delete, .rename, .extend, .attrib],
            queue: .main
        )
        source.setEventHandler { [weak self] in
            self?.scheduleDebouncedScan()
        }
        source.setCancelHandler { [fd] in
            close(fd)
        }
        source.resume()
        desktopDirSource = source
    }

    private func startDSStoreWatcher() {
        dsStoreSource?.cancel()
        dsStoreSource = nil
        dsStoreFD = -1

        let dsStorePath = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Desktop/.DS_Store")
            .path

        let fd = open(dsStorePath, O_EVTONLY)
        guard fd >= 0 else { return }
        dsStoreFD = fd

        let source = DispatchSource.makeFileSystemObjectSource(
            fileDescriptor: fd,
            eventMask: [.write, .delete, .rename, .extend, .attrib],
            queue: .main
        )
        source.setEventHandler { [weak self, weak source] in
            guard let self else { return }
            let flags = source?.data ?? []
            self.scheduleDebouncedScan()
            // Finder atomically replaces .DS_Store (unlink + rename) on icon moves;
            // re-attach the watcher to the new inode so subsequent drags never go blind.
            if flags.contains(.delete) || flags.contains(.rename) {
                self.scheduleDSStoreReopen()
            }
        }
        source.setCancelHandler { [fd] in
            close(fd)
        }
        source.resume()
        dsStoreSource = source
    }

    private func scheduleDSStoreReopen() {
        dsStoreReopenWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                guard let self, !self.isPaused else { return }
                self.startDSStoreWatcher()
            }
        }
        dsStoreReopenWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: item)
    }

    /// Zero-idle-CPU global mouse drag monitor: immediately refreshes desktop icon positions
    /// whenever the user finishes dragging an icon in Finder (including rapid consecutive moves).
    private func startGlobalDragMonitor() {
        if let existing = mouseEventMonitor {
            NSEvent.removeMonitor(existing)
            mouseEventMonitor = nil
        }
        mouseEventMonitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.leftMouseDown, .leftMouseDragged, .leftMouseUp]
        ) { [weak self] event in
            Task { @MainActor in
                guard let self, !self.isPaused else { return }
                switch event.type {
                case .leftMouseDown:
                    self.didDragSinceMouseDown = false
                case .leftMouseDragged:
                    self.didDragSinceMouseDown = true
                case .leftMouseUp:
                    let dragged = self.didDragSinceMouseDown
                    self.didDragSinceMouseDown = false
                    guard dragged else { return }
                    let frontBundle = NSWorkspace.shared.frontmostApplication?.bundleIdentifier
                    if frontBundle == "com.apple.finder" {
                        self.schedulePostDragRescans()
                    }
                default:
                    break
                }
            }
        }
    }

    private func schedulePostDragRescans() {
        debounceWorkItem?.cancel()
        let quick = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                self?.scanNow(forceEmit: false, forceRefreshFinder: true)
            }
        }
        debounceWorkItem = quick
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.12, execute: quick)

        // Follow-up scan catches Finder snap-to-grid settle animation after rapid consecutive drags
        dragFollowUpWorkItem?.cancel()
        let settle = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                self?.scanNow(forceEmit: false, forceRefreshFinder: true)
            }
        }
        dragFollowUpWorkItem = settle
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.70, execute: settle)
    }

    private func scheduleDebouncedScan() {
        if isPaused { return }
        debounceWorkItem?.cancel()
        let item = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                self?.scanNow(forceEmit: false, forceRefreshFinder: true)
            }
        }
        debounceWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.20, execute: item)
    }

    // MARK: - Snapshot & Diff Dispatch

    private struct ScreenSnapshot: Sendable {
        let screenKey: String
        let cocoaFrame: ScreenRect
        let cocoaVisibleFrame: ScreenRect
        let quartzFrame: ScreenRect
        let isPrimary: Bool
    }

    private func captureScreenSnapshots() -> [ScreenSnapshot] {
        let screens = NSScreen.screens
        guard let primary = screens.first else { return [] }
        let primaryHeight = Double(primary.frame.height)

        return screens.enumerated().map { idx, screen in
            let frame = ScreenRect(
                x: Double(screen.frame.origin.x),
                y: Double(screen.frame.origin.y),
                width: Double(screen.frame.size.width),
                height: Double(screen.frame.size.height)
            )
            let visible = ScreenRect(
                x: Double(screen.visibleFrame.origin.x),
                y: Double(screen.visibleFrame.origin.y),
                width: Double(screen.visibleFrame.size.width),
                height: Double(screen.visibleFrame.size.height)
            )
            let quartz = ObstacleGeometry.cocoaScreenToQuartzRect(frame, primaryScreenHeight: primaryHeight)
            return ScreenSnapshot(
                screenKey: DesktopWindowController.screenIdentifier(for: screen),
                cocoaFrame: frame,
                cocoaVisibleFrame: visible,
                quartzFrame: quartz,
                isPrimary: idx == 0
            )
        }
    }

    private func handleScanResults(
        _ results: [(screenKey: String, payload: DesktopObstaclesPayload)],
        forceEmit: Bool
    ) {
        if let first = results.first {
            hasAccessibilityPermission = first.payload.hasAccessibilityPermission
        }
        for (screenKey, payload) in results {
            let previous = lastPayloadsByScreenKey[screenKey]
            let shouldEmit: Bool
            if forceEmit || previous == nil {
                shouldEmit = true
            } else if let prev = previous {
                shouldEmit =
                    prev.hasAccessibilityPermission != payload.hasAccessibilityPermission ||
                    abs(prev.screenWidth - payload.screenWidth) > 1 ||
                    abs(prev.screenHeight - payload.screenHeight) > 1 ||
                    ObstacleGeometry.obstaclesSignificantlyChanged(
                        previous: prev.obstacles,
                        current: payload.obstacles
                    ) ||
                    ObstacleGeometry.obstaclesSignificantlyChanged(
                        previous: prev.globalObstacles ?? [],
                        current: payload.globalObstacles ?? []
                    ) ||
                    Self.obstaclesMapChanged(
                        previous: prev.obstaclesByScreen ?? [:],
                        current: payload.obstaclesByScreen ?? [:]
                    )
            } else {
                shouldEmit = true
            }

            if shouldEmit {
                lastPayloadsByScreenKey[screenKey] = payload
                onObstaclesUpdated?(screenKey, payload)
            }
        }
    }

    // MARK: - Background Detection Implementation

    private struct RawQuartzItem {
        let kind: DesktopObstacleKind
        let label: String?
        let quartzRect: ScreenRect
    }

    private nonisolated static func performScan(
        screens: [ScreenSnapshot],
        ownWindowNumbers: Set<UInt32>,
        currentPID: Int32,
        desktopURL: URL,
        forceRefreshFinder: Bool
    ) -> [(screenKey: String, payload: DesktopObstaclesPayload)] {
        guard !screens.isEmpty else { return [] }

        let hasAX = AXIsProcessTrusted()
        let updatedAt = Int64(Date().timeIntervalSince1970 * 1000)
        let finderViewSettings = readFinderDesktopViewSettings()

        // Tier 1: Finder AXUIElement scan (only when Accessibility permission is granted and non-empty)
        let finderAXResult: (items: [RawQuartzItem], foundContainer: Bool)
        if hasAX {
            finderAXResult = scanFinderDesktopIconsAX(desktopURL: desktopURL)
        } else {
            finderAXResult = ([], false)
        }

        let useAXItems = hasAX && finderAXResult.foundContainer && !finderAXResult.items.isEmpty

        // Tier 2: Live Finder AppleEvents/JXA batch desktopPosition (cached with 12s TTL unless desktop files changed)
        let liveFinderItems: [RawQuartzItem]
        if useAXItems {
            liveFinderItems = []
        } else {
            liveFinderItems = scanFinderDesktopItemsViaAppleEvents(
                viewSettings: finderViewSettings,
                forceRefresh: forceRefreshFinder
            )
        }

        let useLiveFinderItems = !useAXItems && !liveFinderItems.isEmpty

        // Tier 3: Primary-screen fallback using .DS_Store + ~/Desktop grid estimation
        let shouldUseDirectoryFallback = !useAXItems && !useLiveFinderItems
        let fallbackDirectoryItems: [DesktopDirectoryItem]
        let dsStorePositions: [String: DSStoreIconPosition]
        if shouldUseDirectoryFallback {
            fallbackDirectoryItems = readDesktopDirectoryItems(at: desktopURL)
            dsStorePositions = readDSStoreIconPositions(at: desktopURL)
        } else {
            fallbackDirectoryItems = []
            dsStorePositions = [:]
        }

        var widgetItems = scanDesktopWidgets(
            ownWindowNumbers: ownWindowNumbers,
            currentPID: currentPID,
            screens: screens
        )
        if hasAX {
            let axWidgets = scanNotificationCenterWidgetsAX(screens: screens)
            widgetItems.append(contentsOf: axWidgets)
        }

        // Compute unified span across all connected displays so every screen shares one global avoidance map
        let spanResult = ObstacleGeometry.computeUnifiedDesktopSpan(
            screens: screens.map { ($0.screenKey, $0.isPrimary, $0.quartzFrame) }
        )
        let fullRect = spanResult.fullRect

        var globalRawObstacles: [DesktopObstacle] = []
        if useAXItems {
            for (idx, item) in finderAXResult.items.enumerated() {
                if let norm = ObstacleGeometry.normalizeQuartzRect(item.quartzRect, in: fullRect) {
                    globalRawObstacles.append(DesktopObstacle(
                        id: "desktop-ax-\(idx)",
                        kind: item.kind,
                        label: item.label,
                        x: norm.x,
                        y: norm.y,
                        width: norm.width,
                        height: norm.height
                    ))
                }
            }
        } else if useLiveFinderItems {
            for (idx, item) in liveFinderItems.enumerated() {
                if let norm = ObstacleGeometry.normalizeQuartzRect(item.quartzRect, in: fullRect) {
                    globalRawObstacles.append(DesktopObstacle(
                        id: "desktop-finder-\(idx)",
                        kind: item.kind,
                        label: item.label,
                        x: norm.x,
                        y: norm.y,
                        width: norm.width,
                        height: norm.height
                    ))
                }
            }
        } else if let primaryScreen = screens.first(where: { $0.isPrimary }) ?? screens.first {
            let topInset = max(0, primaryScreen.cocoaFrame.maxY - primaryScreen.cocoaVisibleFrame.maxY)
            let bottomInset = max(0, primaryScreen.cocoaVisibleFrame.minY - primaryScreen.cocoaFrame.minY)
            let rightInset = max(0, primaryScreen.cocoaFrame.maxX - primaryScreen.cocoaVisibleFrame.maxX)
            let estimated = ObstacleGeometry.estimateDesktopIconObstacles(
                items: fallbackDirectoryItems,
                screenWidth: primaryScreen.cocoaFrame.width,
                screenHeight: primaryScreen.cocoaFrame.height,
                menuBarHeight: topInset,
                dockBottomInset: bottomInset,
                dockRightInset: rightInset,
                dsStorePositions: dsStorePositions,
                viewSettings: finderViewSettings
            )
            for item in estimated {
                let itemQuartz = ScreenRect(
                    x: primaryScreen.quartzFrame.minX + item.x * primaryScreen.quartzFrame.width,
                    y: primaryScreen.quartzFrame.minY + item.y * primaryScreen.quartzFrame.height,
                    width: item.width * primaryScreen.quartzFrame.width,
                    height: item.height * primaryScreen.quartzFrame.height
                )
                if let norm = ObstacleGeometry.normalizeQuartzRect(itemQuartz, in: fullRect) {
                    globalRawObstacles.append(DesktopObstacle(
                        id: item.id,
                        kind: item.kind,
                        label: item.label,
                        x: norm.x,
                        y: norm.y,
                        width: norm.width,
                        height: norm.height
                    ))
                }
            }
        }
        for (idx, widget) in widgetItems.enumerated() {
            if let norm = ObstacleGeometry.normalizeQuartzRect(widget.quartzRect, in: fullRect) {
                globalRawObstacles.append(DesktopObstacle(
                    id: "widget-\(idx)",
                    kind: .widget,
                    label: widget.label,
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }
        let mergedGlobal = ObstacleGeometry.filterAndMergeObstacles(globalRawObstacles)

        // Per-screen normalized obstacles so parallel multi-viewpoint cameras perform accurate per-screen avoidance
        var perScreenMerged: [String: [DesktopObstacle]] = [:]
        let perScreenEntries: [(screen: ScreenSnapshot, obstacles: [DesktopObstacle])] = screens.map { screen in
            var rawObstacles: [DesktopObstacle] = []

            // 1. MenuBar & Dock safe areas
            let chromeObstacles = ObstacleGeometry.extractSystemChromeObstacles(
                screenFrame: screen.cocoaFrame,
                visibleFrame: screen.cocoaVisibleFrame
            )
            rawObstacles.append(contentsOf: chromeObstacles)

            // 2. Desktop files, folders & mounted volumes
            if useAXItems {
                for (idx, item) in finderAXResult.items.enumerated() {
                    if let norm = ObstacleGeometry.normalizeQuartzRect(item.quartzRect, in: screen.quartzFrame) {
                        rawObstacles.append(DesktopObstacle(
                            id: "desktop-ax-\(idx)",
                            kind: item.kind,
                            label: item.label,
                            x: norm.x,
                            y: norm.y,
                            width: norm.width,
                            height: norm.height
                        ))
                    }
                }
            } else if useLiveFinderItems {
                for (idx, item) in liveFinderItems.enumerated() {
                    if let norm = ObstacleGeometry.normalizeQuartzRect(item.quartzRect, in: screen.quartzFrame) {
                        rawObstacles.append(DesktopObstacle(
                            id: "desktop-finder-\(idx)",
                            kind: item.kind,
                            label: item.label,
                            x: norm.x,
                            y: norm.y,
                            width: norm.width,
                            height: norm.height
                        ))
                    }
                }
            } else if screen.isPrimary {
                // Graceful fallback grid estimation on primary display when neither AX nor Finder AppleEvents succeeded
                let topInset = max(0, screen.cocoaFrame.maxY - screen.cocoaVisibleFrame.maxY)
                let bottomInset = max(0, screen.cocoaVisibleFrame.minY - screen.cocoaFrame.minY)
                let rightInset = max(0, screen.cocoaFrame.maxX - screen.cocoaVisibleFrame.maxX)
                let estimated = ObstacleGeometry.estimateDesktopIconObstacles(
                    items: fallbackDirectoryItems,
                    screenWidth: screen.cocoaFrame.width,
                    screenHeight: screen.cocoaFrame.height,
                    menuBarHeight: topInset,
                    dockBottomInset: bottomInset,
                    dockRightInset: rightInset,
                    dsStorePositions: dsStorePositions,
                    viewSettings: finderViewSettings
                )
                rawObstacles.append(contentsOf: estimated)
            }

            // 3. Desktop widgets intersecting this screen
            for (idx, widget) in widgetItems.enumerated() {
                if let norm = ObstacleGeometry.normalizeQuartzRect(widget.quartzRect, in: screen.quartzFrame) {
                    rawObstacles.append(DesktopObstacle(
                        id: "widget-\(idx)",
                        kind: .widget,
                        label: widget.label,
                        x: norm.x,
                        y: norm.y,
                        width: norm.width,
                        height: norm.height
                    ))
                }
            }

            let merged = ObstacleGeometry.filterAndMergeObstacles(rawObstacles)
            perScreenMerged[screen.screenKey] = merged
            return (screen, merged)
        }

        return perScreenEntries.map { entry in
            let screen = entry.screen
            let payload = DesktopObstaclesPayload(
                screenWidth: screen.cocoaFrame.width,
                screenHeight: screen.cocoaFrame.height,
                updatedAt: updatedAt,
                hasAccessibilityPermission: hasAX,
                obstacles: entry.obstacles,
                globalObstacles: mergedGlobal,
                obstaclesByScreen: perScreenMerged
            )
            return (screen.screenKey, payload)
        }
    }

    private nonisolated static func obstaclesMapChanged(
        previous: [String: [DesktopObstacle]],
        current: [String: [DesktopObstacle]]
    ) -> Bool {
        if previous.count != current.count { return true }
        for (key, curList) in current {
            guard let prevList = previous[key] else { return true }
            if ObstacleGeometry.obstaclesSignificantlyChanged(previous: prevList, current: curList) {
                return true
            }
        }
        return false
    }

    // MARK: - Finder Accessibility Icon Scanner

    private nonisolated static func scanFinderDesktopIconsAX(desktopURL: URL) -> (items: [RawQuartzItem], foundContainer: Bool) {
        guard let finderApp = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else {
            return ([], false)
        }

        let appElement = AXUIElementCreateApplication(finderApp.processIdentifier)
        var desktopContainers: [AXUIElement] = []

        // Check Finder windows & direct children for Desktop scroll area / group
        for rootAttr in [kAXWindowsAttribute as String, kAXChildrenAttribute as String] {
            for child in axElementArrayAttribute(appElement, attribute: rootAttr) {
                let role = axStringAttribute(child, attribute: kAXRoleAttribute as String) ?? ""
                let subrole = axStringAttribute(child, attribute: kAXSubroleAttribute as String) ?? ""
                let desc = (axStringAttribute(child, attribute: kAXDescriptionAttribute as String) ?? "").lowercased()

                if role == "AXDesktop"
                    || subrole == "AXDesktopWindow"
                    || (role == kAXScrollAreaRole as String && (desc.contains("desktop") || desc.contains("桌面")))
                    || (role == kAXWindowRole as String && (desc.contains("desktop") || desc.contains("桌面"))) {
                    desktopContainers.append(child)
                }
            }
        }

        // Fallback: if Finder hides the desktop scroll area as a borderless AXScrollArea containing AXIcon items
        if desktopContainers.isEmpty {
            for child in axElementArrayAttribute(appElement, attribute: kAXChildrenAttribute as String) {
                let role = axStringAttribute(child, attribute: kAXRoleAttribute as String) ?? ""
                if role == kAXScrollAreaRole as String {
                    let subChildren = axElementArrayAttribute(child, attribute: kAXChildrenAttribute as String)
                    let hasIconChild = subChildren.contains {
                        let r = axStringAttribute($0, attribute: kAXRoleAttribute as String) ?? ""
                        return r == "AXIcon" || r == kAXGroupRole as String
                    }
                    if hasIconChild || subChildren.isEmpty {
                        desktopContainers.append(child)
                    }
                }
            }
        }

        guard !desktopContainers.isEmpty else {
            return ([], false)
        }

        var collected: [RawQuartzItem] = []
        var visitedNodes = 0
        let maxNodes = 600

        for container in desktopContainers {
            collectDesktopIconItems(
                from: container,
                depth: 0,
                maxDepth: 5,
                visitedNodes: &visitedNodes,
                maxNodes: maxNodes,
                desktopURL: desktopURL,
                out: &collected
            )
        }

        return (collected, true)
    }

    private nonisolated static func collectDesktopIconItems(
        from element: AXUIElement,
        depth: Int,
        maxDepth: Int,
        visitedNodes: inout Int,
        maxNodes: Int,
        desktopURL: URL,
        out: inout [RawQuartzItem]
    ) {
        guard depth <= maxDepth, visitedNodes < maxNodes else { return }
        visitedNodes += 1

        let role = axStringAttribute(element, attribute: kAXRoleAttribute as String) ?? ""
        let children = axElementArrayAttribute(element, attribute: kAXChildrenAttribute as String)

        // Desktop icons in Finder appear as AXIcon, AXGroup (inside AXScrollArea/AXGroup), or AXImage with title
        let isCandidateIconRole =
            role == "AXIcon"
            || (role == kAXGroupRole as String && depth >= 1 && children.isEmpty)
            || (role == kAXGroupRole as String && depth >= 1 && children.count <= 4)
            || (role == kAXImageRole as String && depth >= 1)

        if isCandidateIconRole, let rect = axFrame(of: element) {
            // Typical macOS desktop icon bounds are between ~24pt and ~320pt
            if rect.width >= 20, rect.height >= 20, rect.width <= 360, rect.height <= 360 {
                let title = axStringAttribute(element, attribute: kAXTitleAttribute as String)
                    ?? axStringAttribute(element, attribute: kAXDescriptionAttribute as String)
                    ?? axStringAttribute(element, attribute: kAXValueAttribute as String)
                let cleanTitle = title?.trimmingCharacters(in: .whitespacesAndNewlines)
                let kind = classifyDesktopItemKind(element: element, title: cleanTitle, desktopURL: desktopURL)

                out.append(RawQuartzItem(
                    kind: kind,
                    label: (cleanTitle?.isEmpty == false) ? cleanTitle : nil,
                    quartzRect: rect
                ))

                // Don't descend into individual AXIcon sub-elements (image/text children) to avoid duplicates
                if role == "AXIcon" {
                    return
                }
            }
        }

        // Recurse into containers (AXDesktop, AXWindow, AXScrollArea, AXGroup)
        let shouldRecurse =
            depth == 0
            || role == "AXDesktop"
            || role == kAXWindowRole as String
            || role == kAXScrollAreaRole as String
            || role == kAXGroupRole as String
            || role == "AXList"

        if shouldRecurse {
            for child in children {
                if visitedNodes >= maxNodes { break }
                collectDesktopIconItems(
                    from: child,
                    depth: depth + 1,
                    maxDepth: maxDepth,
                    visitedNodes: &visitedNodes,
                    maxNodes: maxNodes,
                    desktopURL: desktopURL,
                    out: &out
                )
            }
        }
    }

    private nonisolated static func classifyDesktopItemKind(
        element: AXUIElement,
        title: String?,
        desktopURL: URL
    ) -> DesktopObstacleKind {
        // 1. Try kAXURLAttribute
        var urlRef: CFTypeRef?
        if AXUIElementCopyAttributeValue(element, kAXURLAttribute as CFString, &urlRef) == .success {
            if let url = urlRef as? URL {
                var isDir: ObjCBool = false
                if FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir) {
                    return isDir.boolValue ? .folder : .file
                }
            }
        }

        // 2. Check ~/Desktop/<title>
        if let title, !title.isEmpty {
            let candidate = desktopURL.appendingPathComponent(title)
            var isDir: ObjCBool = false
            if FileManager.default.fileExists(atPath: candidate.path, isDirectory: &isDir) {
                return isDir.boolValue ? .folder : .file
            }
        }

        // 3. Check subrole / role description hints
        let roleDesc = (axStringAttribute(element, attribute: kAXRoleDescriptionAttribute as String) ?? "").lowercased()
        if roleDesc.contains("folder") || roleDesc.contains("文件夹") || roleDesc.contains("disk") || roleDesc.contains("volume") {
            return .folder
        }
        return .file
    }

    private nonisolated static func axStringAttribute(_ element: AXUIElement, attribute: String) -> String? {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success else {
            return nil
        }
        return value as? String
    }

    private nonisolated static func axElementArrayAttribute(_ element: AXUIElement, attribute: String) -> [AXUIElement] {
        var value: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, attribute as CFString, &value) == .success,
              let array = value as? [AXUIElement] else {
            return []
        }
        return array
    }

    private nonisolated static func axFrame(of element: AXUIElement) -> ScreenRect? {
        var posRef: CFTypeRef?
        var sizeRef: CFTypeRef?
        guard AXUIElementCopyAttributeValue(element, kAXPositionAttribute as CFString, &posRef) == .success,
              AXUIElementCopyAttributeValue(element, kAXSizeAttribute as CFString, &sizeRef) == .success,
              let posVal = posRef,
              let sizeVal = sizeRef,
              CFGetTypeID(posVal) == AXValueGetTypeID(),
              CFGetTypeID(sizeVal) == AXValueGetTypeID() else {
            return nil
        }

        var point = CGPoint.zero
        var size = CGSize.zero
        let okPos = AXValueGetValue(posVal as! AXValue, .cgPoint, &point)
        let okSize = AXValueGetValue(sizeVal as! AXValue, .cgSize, &size)
        guard okPos, okSize, size.width > 0, size.height > 0 else { return nil }

        return ScreenRect(
            x: Double(point.x),
            y: Double(point.y),
            width: Double(size.width),
            height: Double(size.height)
        )
    }

    // MARK: - Finder Live AppleEvents / JXA Icon Scanner

    private nonisolated static func scanFinderDesktopItemsViaAppleEvents(
        viewSettings: FinderDesktopViewSettings,
        forceRefresh: Bool
    ) -> [RawQuartzItem] {
        // Respect cooldown backoff and reuse recent Finder icon cache between file-system events
        finderBackoffLock.lock()
        let now = Date()
        let isCoolingDown = now < finderBackoffUntil
        let cached = cachedFinderItems
        let cacheFresh = !forceRefresh && !cached.isEmpty && now.timeIntervalSince(cachedFinderUpdatedAt) < finderCacheTTLSeconds
        finderBackoffLock.unlock()

        if cacheFresh {
            return cached
        }
        if isCoolingDown {
            return cached
        }

        let jxaScript = """
        const f = Application("Finder");
        const items = f.desktop.items;
        const names = items.name();
        const classes = items.class();
        const positions = items.desktopPosition();
        JSON.stringify(names.map((n, i) => ({ name: n, cls: String(classes[i] || ""), pos: positions[i] })));
        """

        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/osascript")
        process.arguments = ["-l", "JavaScript", "-e", jxaScript]

        let stdoutPipe = Pipe()
        let stderrPipe = Pipe()
        process.standardOutput = stdoutPipe
        process.standardError = stderrPipe

        let finishedSemaphore = DispatchSemaphore(value: 0)
        process.terminationHandler = { _ in
            finishedSemaphore.signal()
        }

        do {
            try process.run()
        } catch {
            recordFinderBackoff(seconds: 10)
            return cached
        }

        // Wait up to 2.5s so automation denial or hung Finder never blocks the scan queue
        let waitResult = finishedSemaphore.wait(timeout: .now() + 2.5)
        if waitResult == .timedOut {
            if process.isRunning {
                process.terminate()
            }
            // Brief backoff for transient drag busyness instead of a 30s lockout
            recordFinderBackoff(seconds: 1.5)
            return cached
        }

        guard process.terminationStatus == 0 else {
            let errText = String(data: stderrPipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
            let isAuthDenied = errText.contains("-1743") || errText.localizedCaseInsensitiveContains("not authorized") || errText.localizedCaseInsensitiveContains("not permitted")
            recordFinderBackoff(seconds: isAuthDenied ? 30.0 : 1.2)
            return cached
        }

        let data = stdoutPipe.fileHandleForReading.readDataToEndOfFile()
        let trimmed = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let parsed = ObstacleGeometry.parseFinderDesktopItemsJSON(data)
        if parsed.isEmpty && trimmed != "[]" {
            return cached
        }

        let items = parsed.map { item in
            let rect = ObstacleGeometry.rectForFinderDesktopItem(item, viewSettings: viewSettings)
            let kind = ObstacleGeometry.classifyFinderItemKind(itemClass: item.itemClass)
            return RawQuartzItem(kind: kind, label: item.name, quartzRect: rect)
        }
        finderBackoffLock.lock()
        cachedFinderItems = items
        cachedFinderUpdatedAt = Date()
        finderBackoffLock.unlock()
        return items
    }

    private nonisolated static func recordFinderBackoff(seconds: TimeInterval) {
        finderBackoffLock.lock()
        finderBackoffUntil = Date().addingTimeInterval(seconds)
        finderBackoffLock.unlock()
    }

    // MARK: - ~/Desktop Fallback Directory Reader

    private nonisolated static func readDesktopDirectoryItems(at desktopURL: URL) -> [DesktopDirectoryItem] {
        guard let urls = try? FileManager.default.contentsOfDirectory(
            at: desktopURL,
            includingPropertiesForKeys: [.isDirectoryKey, .isHiddenKey],
            options: [.skipsHiddenFiles]
        ) else {
            return []
        }

        return urls.compactMap { url in
            let values = try? url.resourceValues(forKeys: [.isDirectoryKey, .isHiddenKey])
            if values?.isHidden == true { return nil }
            let name = url.lastPathComponent
            guard !name.hasPrefix(".") else { return nil }
            return DesktopDirectoryItem(
                name: name,
                isDirectory: values?.isDirectory ?? false
            )
        }
    }

    private nonisolated static func readDSStoreIconPositions(at desktopURL: URL) -> [String: DSStoreIconPosition] {
        let dsStoreURL = desktopURL.appendingPathComponent(".DS_Store")
        guard let data = try? Data(contentsOf: dsStoreURL, options: [.mappedIfSafe]) else {
            return [:]
        }
        return ObstacleGeometry.parseDSStoreIconLocations(data: data)
    }

    private nonisolated static func readFinderDesktopViewSettings() -> FinderDesktopViewSettings {
        guard let defaults = UserDefaults(suiteName: "com.apple.finder"),
              let desktopSettings = defaults.dictionary(forKey: "DesktopViewSettings"),
              let iconSettings = desktopSettings["IconViewSettings"] as? [String: Any] else {
            return FinderDesktopViewSettings()
        }

        let iconSize = (iconSettings["iconSize"] as? NSNumber)?.doubleValue ?? 64
        let gridSpacing = (iconSettings["gridSpacing"] as? NSNumber)?.doubleValue ?? 54
        let textSize = (iconSettings["textSize"] as? NSNumber)?.doubleValue ?? 12
        let labelOnBottom = (iconSettings["labelOnBottom"] as? NSNumber)?.boolValue ?? true
        return FinderDesktopViewSettings(
            iconSize: iconSize,
            gridSpacing: gridSpacing,
            textSize: textSize,
            labelOnBottom: labelOnBottom
        )
    }

    private nonisolated static func scanNotificationCenterWidgetsAX(screens: [ScreenSnapshot]) -> [RawQuartzItem] {
        guard let ncApp = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.notificationcenterui").first else {
            return []
        }

        let appElement = AXUIElementCreateApplication(ncApp.processIdentifier)
        var collected: [RawQuartzItem] = []
        var visited = 0
        let maxNodes = 240

        func walk(_ element: AXUIElement, depth: Int) {
            guard depth <= 4, visited < maxNodes else { return }
            visited += 1

            let role = axStringAttribute(element, attribute: kAXRoleAttribute as String) ?? ""
            if role == kAXGroupRole as String || role == kAXWindowRole as String,
               let rect = axFrame(of: element) {
                let isWidgetSize = rect.width >= 80 && rect.height >= 80 && rect.width <= 900 && rect.height <= 900
                let matchesScreen = screens.first { s in
                    let cx = rect.x + rect.width * 0.5
                    let cy = rect.y + rect.height * 0.5
                    return cx >= s.quartzFrame.minX && cx <= s.quartzFrame.maxX
                        && cy >= s.quartzFrame.minY && cy <= s.quartzFrame.maxY
                }
                let isFullscreen = matchesScreen.map {
                    rect.width >= $0.quartzFrame.width * 0.90 && rect.height >= $0.quartzFrame.height * 0.90
                } ?? false

                if isWidgetSize && !isFullscreen {
                    let title = axStringAttribute(element, attribute: kAXTitleAttribute as String)
                        ?? axStringAttribute(element, attribute: kAXDescriptionAttribute as String)
                    let cleanTitle = title?.trimmingCharacters(in: .whitespacesAndNewlines)
                    collected.append(RawQuartzItem(
                        kind: .widget,
                        label: (cleanTitle?.isEmpty == false) ? cleanTitle : "Widget",
                        quartzRect: rect
                    ))
                    if role == kAXGroupRole as String {
                        return
                    }
                }
            }

            for child in axElementArrayAttribute(element, attribute: kAXChildrenAttribute as String) {
                if visited >= maxNodes { break }
                walk(child, depth: depth + 1)
            }
        }

        for rootAttr in [kAXWindowsAttribute as String, kAXChildrenAttribute as String] {
            for child in axElementArrayAttribute(appElement, attribute: rootAttr) {
                walk(child, depth: 0)
            }
        }
        return collected
    }

    // MARK: - Desktop Widget Detection (CGWindowListCopyWindowInfo)

    private nonisolated static func scanDesktopWidgets(
        ownWindowNumbers: Set<UInt32>,
        currentPID: Int32,
        screens: [ScreenSnapshot]
    ) -> [RawQuartzItem] {
        guard let rawList = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] else {
            return []
        }

        var widgets: [RawQuartzItem] = []

        for info in rawList {
            let ownerPID = (info[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value ?? 0
            let windowNumber = (info[kCGWindowNumber as String] as? NSNumber)?.uint32Value ?? 0
            let ownerName = (info[kCGWindowOwnerName as String] as? String) ?? ""
            let windowName = (info[kCGWindowName as String] as? String) ?? ""
            let layer = (info[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0
            let alpha = (info[kCGWindowAlpha as String] as? NSNumber)?.doubleValue ?? 1.0

            guard let boundsDict = info[kCGWindowBounds as String] as? NSDictionary else { continue }
            var cgRect = CGRect.zero
            guard CGRectMakeWithDictionaryRepresentation(boundsDict, &cgRect) else { continue }
            let rect = ScreenRect(
                x: Double(cgRect.origin.x),
                y: Double(cgRect.origin.y),
                width: Double(cgRect.size.width),
                height: Double(cgRect.size.height)
            )

            // Match against the screen containing the widget's center
            let centerX = rect.x + rect.width * 0.5
            let centerY = rect.y + rect.height * 0.5
            let matchingScreen = screens.first { s in
                centerX >= s.quartzFrame.minX && centerX <= s.quartzFrame.maxX
                && centerY >= s.quartzFrame.minY && centerY <= s.quartzFrame.maxY
            } ?? screens.first

            guard let screenQuartz = matchingScreen?.quartzFrame else { continue }

            let isWidget = ObstacleGeometry.isDesktopWidgetWindow(
                ownerName: ownerName,
                windowName: windowName,
                ownerPID: ownerPID,
                currentPID: currentPID,
                windowNumber: windowNumber,
                ownWindowNumbers: ownWindowNumbers,
                layer: layer,
                alpha: alpha,
                bounds: rect,
                screenQuartzFrame: screenQuartz
            )

            if isWidget {
                let label = !windowName.isEmpty ? windowName : (!ownerName.isEmpty ? ownerName : "Widget")
                widgets.append(RawQuartzItem(kind: .widget, label: label, quartzRect: rect))
            }
        }

        return widgets
    }
}
