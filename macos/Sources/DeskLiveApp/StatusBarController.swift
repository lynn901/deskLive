import AppKit
import Foundation
import DeskLiveCore

/// Permanent macOS menu bar controller exposing wallpaper/interactive switching,
/// desktop obstacle avoidance toggles, environment variable sync, clipboard export,
/// permission settings shortcuts, and app quit.
@MainActor
final class StatusBarController: NSObject, NSMenuDelegate {
    struct State {
        var mode: DesktopWindowMode = .wallpaper
        var avoidanceEnabled: Bool = true
        var debugOverlay: Bool = false
        var hasAccessibilityPermission: Bool = false
        var obstacleCount: Int = 0
        var writeEnvFiles: Bool = true
        var syncLaunchctl: Bool = false
        var locationSummary: String = "定位中..."
        var envDirectoryPath: String = EnvFileSerializer.defaultConfigDirectoryURL().path
    }

    var onToggleMode: (() -> Void)?
    var onToggleAvoidance: (() -> Void)?
    var onToggleDebugOverlay: (() -> Void)?
    var onRescanDesktop: (() -> Void)?
    var onRefreshLocationEnv: (() -> Void)?
    var onToggleWriteEnvFiles: (() -> Void)?
    var onToggleSyncLaunchctl: (() -> Void)?
    var onClearLaunchctlEnv: (() -> Void)?
    var onCopyShellExports: (() -> Void)?
    var onOpenEnvDirectory: (() -> Void)?
    var onOpenAccessibilitySettings: (() -> Void)?
    var onOpenLocationSettings: (() -> Void)?
    var onReloadScene: (() -> Void)?
    var onQuit: (() -> Void)?

    private var statusItem: NSStatusItem?
    private let menu = NSMenu()
    private var state = State()

    private let headerItem = NSMenuItem(title: "DeskLive · 绿野绘卷", action: nil, keyEquivalent: "")
    private let envSummaryItem = NSMenuItem(title: "位置与天气：获取中...", action: nil, keyEquivalent: "")
    private let modeItem = NSMenuItem(title: "切换到交互模式", action: #selector(handleToggleMode), keyEquivalent: "i")
    private let avoidanceItem = NSMenuItem(title: "启用桌面自动避让", action: #selector(handleToggleAvoidance), keyEquivalent: "a")
    private let debugOverlayItem = NSMenuItem(title: "显示避让调试框", action: #selector(handleToggleDebugOverlay), keyEquivalent: "d")
    private let rescanItem = NSMenuItem(title: "立即扫描桌面布局", action: #selector(handleRescanDesktop), keyEquivalent: "")
    private let refreshLocationItem = NSMenuItem(title: "立即刷新位置、天气与环境变量", action: #selector(handleRefreshLocationEnv), keyEquivalent: "r")
    private let writeEnvFilesItem = NSMenuItem(title: "写入 ~/.config/desklive/env.sh & env.json", action: #selector(handleToggleWriteEnvFiles), keyEquivalent: "")
    private let syncLaunchctlItem = NSMenuItem(title: "同步到 launchctl 用户会话环境变量", action: #selector(handleToggleSyncLaunchctl), keyEquivalent: "")
    private let clearLaunchctlItem = NSMenuItem(title: "清除 launchctl 中的 DESKLIVE_* 变量", action: #selector(handleClearLaunchctlEnv), keyEquivalent: "")
    private let copyExportsItem = NSMenuItem(title: "复制 export 环境变量命令", action: #selector(handleCopyShellExports), keyEquivalent: "c")
    private let openEnvDirItem = NSMenuItem(title: "在 Finder 中打开环境变量目录", action: #selector(handleOpenEnvDirectory), keyEquivalent: "")
    private let accessibilitySettingsItem = NSMenuItem(title: "打开系统「辅助功能」权限设置", action: #selector(handleOpenAccessibilitySettings), keyEquivalent: "")
    private let locationSettingsItem = NSMenuItem(title: "打开系统「定位服务」权限设置", action: #selector(handleOpenLocationSettings), keyEquivalent: "")
    private let reloadSceneItem = NSMenuItem(title: "重新加载 3D 场景", action: #selector(handleReloadScene), keyEquivalent: "")
    private let quitItem = NSMenuItem(title: "退出 DeskLive", action: #selector(handleQuit), keyEquivalent: "q")

    func setup() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = item.button {
            if let symbol = NSImage(systemSymbolName: "leaf.fill", accessibilityDescription: "DeskLive") {
                symbol.isTemplate = true
                button.image = symbol
            } else {
                button.title = "DeskLive"
            }
            button.toolTip = "DeskLive · 3D 生态动态壁纸"
        }

        menu.delegate = self
        configureMenuItems()
        item.menu = menu
        statusItem = item
        applyStateToMenu()
    }

    func updateState(_ mutate: (inout State) -> Void) {
        mutate(&state)
        applyStateToMenu()
    }

    private func configureMenuItems() {
        menu.removeAllItems()

        headerItem.isEnabled = false
        envSummaryItem.isEnabled = false

        let actionItems: [NSMenuItem] = [
            modeItem,
            avoidanceItem,
            debugOverlayItem,
            rescanItem,
            refreshLocationItem,
            writeEnvFilesItem,
            syncLaunchctlItem,
            clearLaunchctlItem,
            copyExportsItem,
            openEnvDirItem,
            accessibilitySettingsItem,
            locationSettingsItem,
            reloadSceneItem,
            quitItem
        ]
        for item in actionItems {
            item.target = self
        }

        menu.addItem(headerItem)
        menu.addItem(envSummaryItem)
        menu.addItem(.separator())

        menu.addItem(modeItem)
        menu.addItem(.separator())

        menu.addItem(avoidanceItem)
        menu.addItem(debugOverlayItem)
        menu.addItem(rescanItem)
        menu.addItem(.separator())

        menu.addItem(refreshLocationItem)
        menu.addItem(writeEnvFilesItem)
        menu.addItem(syncLaunchctlItem)
        menu.addItem(clearLaunchctlItem)
        menu.addItem(copyExportsItem)
        menu.addItem(openEnvDirItem)
        menu.addItem(.separator())

        menu.addItem(accessibilitySettingsItem)
        menu.addItem(locationSettingsItem)
        menu.addItem(reloadSceneItem)
        menu.addItem(.separator())

        menu.addItem(quitItem)
    }

    private func applyStateToMenu() {
        let modeText = state.mode == .wallpaper ? "壁纸层（点击穿透）" : "交互层（可操作，按 Esc 返回）"
        headerItem.title = "DeskLive · \(modeText)"
        envSummaryItem.title = "实境：\(state.locationSummary)"

        modeItem.title = state.mode == .wallpaper ? "进入交互模式（操控 3D 场景）" : "返回桌面壁纸模式"
        modeItem.state = state.mode == .interactive ? .on : .off

        avoidanceItem.title = "启用桌面自动避让（已识别 \(state.obstacleCount) 项）"
        avoidanceItem.state = state.avoidanceEnabled ? .on : .off

        debugOverlayItem.state = state.debugOverlay ? .on : .off
        writeEnvFilesItem.state = state.writeEnvFiles ? .on : .off
        syncLaunchctlItem.state = state.syncLaunchctl ? .on : .off

        let axBadge = state.hasAccessibilityPermission ? "已授权" : "未授权，当前为估算模式"
        accessibilitySettingsItem.title = "打开「辅助功能」权限设置（\(axBadge)）"
    }

    // MARK: - NSMenuDelegate

    func menuWillOpen(_ menu: NSMenu) {
        applyStateToMenu()
    }

    // MARK: - Actions

    @objc private func handleToggleMode() {
        onToggleMode?()
    }

    @objc private func handleToggleAvoidance() {
        onToggleAvoidance?()
    }

    @objc private func handleToggleDebugOverlay() {
        onToggleDebugOverlay?()
    }

    @objc private func handleRescanDesktop() {
        onRescanDesktop?()
    }

    @objc private func handleRefreshLocationEnv() {
        onRefreshLocationEnv?()
    }

    @objc private func handleToggleWriteEnvFiles() {
        onToggleWriteEnvFiles?()
    }

    @objc private func handleToggleSyncLaunchctl() {
        onToggleSyncLaunchctl?()
    }

    @objc private func handleClearLaunchctlEnv() {
        onClearLaunchctlEnv?()
    }

    @objc private func handleCopyShellExports() {
        onCopyShellExports?()
    }

    @objc private func handleOpenEnvDirectory() {
        onOpenEnvDirectory?()
    }

    @objc private func handleOpenAccessibilitySettings() {
        onOpenAccessibilitySettings?()
    }

    @objc private func handleOpenLocationSettings() {
        onOpenLocationSettings?()
    }

    @objc private func handleReloadScene() {
        onReloadScene?()
    }

    @objc private func handleQuit() {
        onQuit?()
    }
}
