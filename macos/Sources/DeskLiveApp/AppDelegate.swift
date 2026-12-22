import AppKit
import Foundation
import WebKit
import DeskLiveCore

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private let schemeHandler = LocalAssetSchemeHandler()
    private lazy var windowController = DesktopWindowController(schemeHandler: schemeHandler)
    private lazy var statusBarController = StatusBarController(schemeHandler: schemeHandler)
    private let obstacleDetector = DesktopObstacleDetector(pollIntervalSeconds: 5.0)
    private let envManager = LocationWeatherEnvManager()

    private var settings: DesktopSettingsPayload = DesktopSettingsStore.load()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        wireCallbacks()
        statusBarController.setup()
        windowController.start()
        windowController.setOcclusionPauseEnabled(settings.powerProfile != .balanced)
        obstacleDetector.start()
        envManager.start()
    }

    func applicationWillTerminate(_ notification: Notification) {
        obstacleDetector.stop()
        envManager.stop()
        statusBarController.shutdown()
        windowController.shutdown()
    }

    // MARK: - Wiring

    private func wireCallbacks() {
        // 1. DesktopObstacleDetector -> wallpaper WebViews + menu bar popover WebView
        obstacleDetector.ownWindowNumbersProvider = { [weak self] in
            guard let self else { return [] }
            return self.windowController.ownWindowNumbers.union(self.statusBarController.ownWindowNumbers)
        }

        obstacleDetector.onObstaclesUpdated = { [weak self] screenKey, payload in
            guard let self else { return }
            self.windowController.sendObstacles(payload, forScreenKey: screenKey)
            if self.obstacleDetector.primaryScreenKey == nil || screenKey == self.obstacleDetector.primaryScreenKey {
                self.statusBarController.send(.desktopObstacles(payload))
            }
        }

        // 2. LocationWeatherEnvManager -> all surfaces (wallpaper + menubar popover)
        envManager.onEnvUpdated = { [weak self] payload in
            guard let self else { return }
            if self.settings.autoTerrainPreset,
               let rawTerrain = payload.envVars[DeskLiveEnvKeys.terrainPreset],
               let recommended = DeskLiveTerrainPreset(rawValue: rawTerrain),
               self.settings.terrainPreset != recommended {
                self.settings.terrainPreset = recommended
                DesktopSettingsStore.save(self.settings)
                self.broadcastToAllSurfaces(.desktopSettings(self.settings))
            }
            self.broadcastToAllSurfaces(.desktopEnv(payload))
        }

        // 3. DesktopWindowController Web -> Host messages
        windowController.onWebMessage = { [weak self] message, webView, screenKey in
            self?.handleWebMessage(message, from: webView, fallbackSurface: .wallpaper, screenKey: screenKey)
        }

        windowController.onScreensChanged = { [weak self] in
            guard let self else { return }
            if let primarySlice = self.windowController.primaryViewportSlice {
                self.statusBarController.send(.desktopViewport(primarySlice))
            }
            self.obstacleDetector.scanNow(forceEmit: true, forceRefreshFinder: true)
        }

        windowController.onRenderPauseChanged = { [weak self] paused in
            self?.obstacleDetector.setPaused(paused)
        }

        // 4. StatusBarController (NSPopover WebView + minimal right-click fallback menu)
        statusBarController.onWebMessage = { [weak self] message, webView in
            self?.handleWebMessage(message, from: webView, fallbackSurface: .menubar, screenKey: nil)
        }

        statusBarController.onPopoverWillShow = { [weak self] webView in
            self?.pushInitialState(to: webView, surface: .menubar, screenKey: nil)
        }

        statusBarController.onRefreshLocation = { [weak self] in
            self?.envManager.refresh(clearManualOverride: false)
        }

        statusBarController.onQuit = {
            NSApp.terminate(nil)
        }
    }

    // MARK: - Broadcasting & Initial Sync

    private func broadcastToAllSurfaces(_ message: HostToWebMessage) {
        windowController.broadcast(message)
        statusBarController.send(message)
    }

    private func send(_ message: HostToWebMessage, to webView: WKWebView) {
        windowController.send(message, to: webView)
    }

    private func pushInitialState(
        to webView: WKWebView,
        surface: DeskLiveSurface,
        screenKey: String?
    ) {
        // 0. Push viewport slice so multi-display wallpaper WebViews stitch seamlessly into one shared ecosystem
        if surface == .wallpaper, let screenKey, let slice = windowController.viewportSlice(forScreenKey: screenKey) {
            send(.desktopViewport(slice), to: webView)
        } else if let primarySlice = windowController.primaryViewportSlice {
            send(.desktopViewport(primarySlice), to: webView)
        }

        // 1. Always push current clamped settings
        send(.desktopSettings(settings), to: webView)

        // 2. Push latest desktop obstacles for the matching screen (or primary screen for menubar)
        let obstaclePayload: DesktopObstaclesPayload?
        if surface == .wallpaper, let screenKey, let matched = obstacleDetector.lastPayloadsByScreenKey[screenKey] {
            obstaclePayload = matched
        } else {
            obstaclePayload = obstacleDetector.primaryScreenPayload
        }

        if let obstaclePayload {
            send(.desktopObstacles(obstaclePayload), to: webView)
        } else {
            obstacleDetector.scanNow(forceEmit: true)
        }

        // 3. Push latest location/weather/env payload, or trigger refresh only if not already in flight
        if let envPayload = envManager.latestPayload {
            send(.desktopEnv(envPayload), to: webView)
        } else {
            envManager.refreshIfNeeded()
        }
    }

    // MARK: - Unified Web -> Host Router (Bridge Contract v2)

    private func handleWebMessage(
        _ message: WebToHostMessage,
        from webView: WKWebView,
        fallbackSurface: DeskLiveSurface,
        screenKey: String?
    ) {
        switch message {
        case .ready(let request):
            let surface = request.surface ?? fallbackSurface
            pushInitialState(to: webView, surface: surface, screenKey: screenKey)

        case .updateSettings(let patch):
            let wasAvoidanceEnabled = settings.avoidanceEnabled
            var nextSettings = settings.merging(patch)

            if nextSettings.autoTerrainPreset,
               patch.autoTerrainPreset == true,
               let rawTerrain = envManager.latestPayload?.envVars[DeskLiveEnvKeys.terrainPreset],
               let recommended = DeskLiveTerrainPreset(rawValue: rawTerrain) {
                nextSettings.terrainPreset = recommended
            }

            settings = nextSettings.clamped()
            DesktopSettingsStore.save(settings)
            windowController.setOcclusionPauseEnabled(settings.powerProfile != .balanced)
            broadcastToAllSurfaces(.desktopSettings(settings))

            if !wasAvoidanceEnabled && settings.avoidanceEnabled {
                obstacleDetector.scanNow(forceEmit: true)
            }

        case .requestRefreshLocation:
            envManager.refresh(clearManualOverride: false)

        case .selectLocation(let request):
            envManager.selectManualLocation(request)

        case .resetAutoLocation:
            envManager.resetAutoLocation()

        case .updateEnvSync(let request):
            envManager.updateSyncSettings(
                writeEnvFiles: request.writeEnvFiles,
                syncLaunchctl: request.syncLaunchctl
            )

        case .openPermissionSettings(let kind):
            switch kind {
            case .accessibility:
                DesktopObstacleDetector.openAccessibilitySettings(promptSystemDialog: true)
            case .location:
                LocationWeatherEnvManager.openLocationSettings()
            }

        case .openEnvFolder:
            let dirURL = URL(fileURLWithPath: envManager.envDirectoryPath, isDirectory: true)
            try? FileManager.default.createDirectory(at: dirURL, withIntermediateDirectories: true)
            NSWorkspace.shared.open(dirURL)

        case .quitApp:
            NSApp.terminate(nil)

        case .ecosystemSync(let snapshot):
            windowController.broadcastToFollowers(.ecosystemSync(snapshot), excluding: webView)
        }
    }
}
