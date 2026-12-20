import AppKit
import Foundation
import DeskLiveCore

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private let windowController = DesktopWindowController()
    private let obstacleDetector = DesktopObstacleDetector(pollIntervalSeconds: 2.0)
    private let envManager = LocationWeatherEnvManager()
    private let statusBarController = StatusBarController()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        wireCallbacks()
        statusBarController.setup()
        syncMenuBarInitialState()

        windowController.start()
        obstacleDetector.start()
        envManager.start()
    }

    func applicationWillTerminate(_ notification: Notification) {
        obstacleDetector.stop()
        envManager.stop()
        windowController.shutdown()
    }

    private func wireCallbacks() {
        // 1. DesktopObstacleDetector -> DesktopWindowController + StatusBarController
        obstacleDetector.ownWindowNumbersProvider = { [weak self] in
            self?.windowController.ownWindowNumbers ?? []
        }

        obstacleDetector.onObstaclesUpdated = { [weak self] screenKey, payload in
            guard let self else { return }
            self.windowController.sendObstacles(payload, forScreenKey: screenKey)
            self.statusBarController.updateState { state in
                state.hasAccessibilityPermission = payload.hasAccessibilityPermission
                state.obstacleCount = payload.obstacles.count
            }
        }

        // 2. LocationWeatherEnvManager -> DesktopWindowController + StatusBarController
        envManager.onEnvUpdated = { [weak self] payload in
            guard let self else { return }
            self.windowController.broadcast(.desktopEnv(payload))
            let temp = Int(payload.weather.temperatureC.rounded())
            let weatherCat = payload.envVars[DeskLiveEnvKeys.weather] ?? ""
            self.statusBarController.updateState { state in
                state.locationSummary = "\(payload.locationName) · \(temp)°C (\(weatherCat))"
                state.writeEnvFiles = payload.syncStatus.writeEnvFiles
                state.syncLaunchctl = payload.syncStatus.syncLaunchctl
            }
        }

        // 3. DesktopWindowController Web -> Host messages
        windowController.onWebMessage = { [weak self] message in
            self?.handleWebMessage(message)
        }

        windowController.onModeChanged = { [weak self] payload in
            self?.statusBarController.updateState { state in
                state.mode = payload.mode
                state.avoidanceEnabled = payload.avoidanceEnabled
                state.debugOverlay = payload.debugOverlay
            }
        }

        windowController.onScreensChanged = { [weak self] in
            self?.obstacleDetector.scanNow(forceEmit: true)
        }

        // 4. StatusBarController actions
        statusBarController.onToggleMode = { [weak self] in
            self?.windowController.toggleMode()
        }

        statusBarController.onToggleAvoidance = { [weak self] in
            guard let self else { return }
            let next = !self.windowController.avoidanceEnabled
            self.windowController.updateAvoidance(enabled: next)
            if next {
                self.obstacleDetector.scanNow(forceEmit: true)
            }
        }

        statusBarController.onToggleDebugOverlay = { [weak self] in
            guard let self else { return }
            self.windowController.updateAvoidance(debugOverlay: !self.windowController.debugOverlay)
        }

        statusBarController.onRescanDesktop = { [weak self] in
            self?.obstacleDetector.scanNow(forceEmit: true)
        }

        statusBarController.onRefreshLocationEnv = { [weak self] in
            self?.envManager.refresh(clearManualOverride: true)
        }

        statusBarController.onToggleWriteEnvFiles = { [weak self] in
            guard let self else { return }
            self.envManager.updateSyncSettings(writeEnvFiles: !self.envManager.writeEnvFiles)
            self.statusBarController.updateState { $0.writeEnvFiles = self.envManager.writeEnvFiles }
        }

        statusBarController.onToggleSyncLaunchctl = { [weak self] in
            guard let self else { return }
            self.envManager.updateSyncSettings(syncLaunchctl: !self.envManager.syncLaunchctl)
            self.statusBarController.updateState { $0.syncLaunchctl = self.envManager.syncLaunchctl }
        }

        statusBarController.onClearLaunchctlEnv = { [weak self] in
            guard let self else { return }
            self.envManager.clearLaunchctlEnvironment()
            self.statusBarController.updateState { $0.syncLaunchctl = false }
        }

        statusBarController.onCopyShellExports = { [weak self] in
            guard let self else { return }
            let script = self.envManager.formattedShellExportsForClipboard()
            NSPasteboard.general.clearContents()
            NSPasteboard.general.setString(script, forType: .string)
        }

        statusBarController.onOpenEnvDirectory = { [weak self] in
            guard let self else { return }
            let dirURL = URL(fileURLWithPath: self.envManager.envDirectoryPath, isDirectory: true)
            try? FileManager.default.createDirectory(at: dirURL, withIntermediateDirectories: true)
            NSWorkspace.shared.open(dirURL)
        }

        statusBarController.onOpenAccessibilitySettings = {
            DesktopObstacleDetector.openAccessibilitySettings(promptSystemDialog: true)
        }

        statusBarController.onOpenLocationSettings = {
            LocationWeatherEnvManager.openLocationSettings()
        }

        statusBarController.onReloadScene = { [weak self] in
            self?.windowController.reloadAllWebViews()
        }

        statusBarController.onQuit = {
            NSApp.terminate(nil)
        }
    }

    private func syncMenuBarInitialState() {
        statusBarController.updateState { state in
            state.mode = windowController.mode
            state.avoidanceEnabled = windowController.avoidanceEnabled
            state.debugOverlay = windowController.debugOverlay
            state.hasAccessibilityPermission = obstacleDetector.hasAccessibilityPermission
            state.writeEnvFiles = envManager.writeEnvFiles
            state.syncLaunchctl = envManager.syncLaunchctl
            state.envDirectoryPath = envManager.envDirectoryPath
        }
    }

    private func handleWebMessage(_ message: WebToHostMessage) {
        switch message {
        case .ready:
            windowController.pushModeToAllWebViews()
            if obstacleDetector.lastPayloadsByScreenKey.isEmpty {
                obstacleDetector.scanNow(forceEmit: true)
            } else {
                for (screenKey, payload) in obstacleDetector.lastPayloadsByScreenKey {
                    windowController.sendObstacles(payload, forScreenKey: screenKey)
                }
            }
            if let envPayload = envManager.latestPayload {
                windowController.broadcast(.desktopEnv(envPayload))
            } else {
                envManager.refresh(clearManualOverride: false)
            }

        case .requestRefreshLocation:
            envManager.refresh(clearManualOverride: true)

        case .selectLocation(let request):
            envManager.selectManualLocation(request)

        case .updateEnvSync(let request):
            envManager.updateSyncSettings(
                writeEnvFiles: request.writeEnvFiles,
                syncLaunchctl: request.syncLaunchctl,
                applyTerrainPreset: request.applyTerrainPreset
            )
            statusBarController.updateState { state in
                state.writeEnvFiles = envManager.writeEnvFiles
                state.syncLaunchctl = envManager.syncLaunchctl
            }

        case .updateAvoidance(let request):
            windowController.updateAvoidance(
                enabled: request.enabled,
                debugOverlay: request.debugOverlay
            )
            if request.enabled == true {
                obstacleDetector.scanNow(forceEmit: true)
            }

        case .setMode(let mode):
            windowController.setMode(mode)

        case .openPermissionSettings(let kind):
            switch kind {
            case .accessibility:
                DesktopObstacleDetector.openAccessibilitySettings(promptSystemDialog: true)
            case .location:
                LocationWeatherEnvManager.openLocationSettings()
            }
        }
    }
}
