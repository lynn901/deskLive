import Foundation

/// Coordinate-system agnostic rectangle in points or pixels.
public struct ScreenRect: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let width: Double
    public let height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }

    public var minX: Double { x }
    public var maxX: Double { x + width }
    public var minY: Double { y }
    public var maxY: Double { y + height }
    public var isValid: Bool {
        x.isFinite && y.isFinite && width.isFinite && height.isFinite && width > 0 && height > 0
    }
}

/// Normalized viewport rect in `[0, 1]`, origin at top-left, y downward.
public struct NormalizedRect: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let width: Double
    public let height: Double

    public init(x: Double, y: Double, width: Double, height: Double) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

public struct DesktopDirectoryItem: Equatable, Sendable {
    public let name: String
    public let isDirectory: Bool

    public init(name: String, isDirectory: Bool) {
        self.name = name
        self.isDirectory = isDirectory
    }
}

public enum ObstacleGeometry {
    /// Converts an NSScreen frame in Cocoa coordinates (origin at bottom-left of primary screen, y upward)
    /// into Quartz global display coordinates (origin at top-left of primary screen, y downward).
    public static func cocoaScreenToQuartzRect(
        _ screenFrame: ScreenRect,
        primaryScreenHeight: Double
    ) -> ScreenRect {
        let quartzY = primaryScreenHeight - (screenFrame.y + screenFrame.height)
        return ScreenRect(
            x: screenFrame.x,
            y: quartzY,
            width: screenFrame.width,
            height: screenFrame.height
        )
    }

    /// Normalizes a Quartz global rectangle (top-left origin, y downward) into `[0, 1]` relative to a screen's Quartz rect.
    public static func normalizeQuartzRect(
        _ rect: ScreenRect,
        in screenQuartzFrame: ScreenRect,
        minimumNormalizedExtent: Double = 0.002
    ) -> NormalizedRect? {
        guard rect.isValid, screenQuartzFrame.isValid else { return nil }

        let interMinX = max(rect.minX, screenQuartzFrame.minX)
        let interMinY = max(rect.minY, screenQuartzFrame.minY)
        let interMaxX = min(rect.maxX, screenQuartzFrame.maxX)
        let interMaxY = min(rect.maxY, screenQuartzFrame.maxY)

        let interW = interMaxX - interMinX
        let interH = interMaxY - interMinY
        guard interW > 0, interH > 0 else { return nil }

        let nx = clamp((interMinX - screenQuartzFrame.minX) / screenQuartzFrame.width, 0, 1)
        let ny = clamp((interMinY - screenQuartzFrame.minY) / screenQuartzFrame.height, 0, 1)
        let nw = clamp(interW / screenQuartzFrame.width, 0, 1 - nx)
        let nh = clamp(interH / screenQuartzFrame.height, 0, 1 - ny)

        guard nw >= minimumNormalizedExtent, nh >= minimumNormalizedExtent else { return nil }
        return NormalizedRect(
            x: roundTo4(nx),
            y: roundTo4(ny),
            width: roundTo4(nw),
            height: roundTo4(nh)
        )
    }

    /// Normalizes a Cocoa global rectangle (bottom-left origin, y upward) into `[0, 1]` with top-left origin, y downward.
    public static func normalizeCocoaRect(
        _ rect: ScreenRect,
        in screenCocoaFrame: ScreenRect,
        minimumNormalizedExtent: Double = 0.002
    ) -> NormalizedRect? {
        guard rect.isValid, screenCocoaFrame.isValid else { return nil }

        let interMinX = max(rect.minX, screenCocoaFrame.minX)
        let interMinY = max(rect.minY, screenCocoaFrame.minY)
        let interMaxX = min(rect.maxX, screenCocoaFrame.maxX)
        let interMaxY = min(rect.maxY, screenCocoaFrame.maxY)

        let interW = interMaxX - interMinX
        let interH = interMaxY - interMinY
        guard interW > 0, interH > 0 else { return nil }

        let nx = clamp((interMinX - screenCocoaFrame.minX) / screenCocoaFrame.width, 0, 1)
        let topFromScreenBottom = interMaxY - screenCocoaFrame.minY
        let ny = clamp((screenCocoaFrame.height - topFromScreenBottom) / screenCocoaFrame.height, 0, 1)
        let nw = clamp(interW / screenCocoaFrame.width, 0, 1 - nx)
        let nh = clamp(interH / screenCocoaFrame.height, 0, 1 - ny)

        guard nw >= minimumNormalizedExtent, nh >= minimumNormalizedExtent else { return nil }
        return NormalizedRect(
            x: roundTo4(nx),
            y: roundTo4(ny),
            width: roundTo4(nw),
            height: roundTo4(nh)
        )
    }

    /// Extracts MenuBar and Dock obstacles from `NSScreen.frame` and `NSScreen.visibleFrame` (both in Cocoa coordinates).
    public static func extractSystemChromeObstacles(
        screenFrame: ScreenRect,
        visibleFrame: ScreenRect
    ) -> [DesktopObstacle] {
        guard screenFrame.isValid, visibleFrame.isValid else { return [] }
        var result: [DesktopObstacle] = []

        // Top inset -> macOS Menu Bar
        let topInset = max(0, screenFrame.maxY - visibleFrame.maxY)
        if topInset >= 4 {
            let menuRect = ScreenRect(
                x: screenFrame.minX,
                y: screenFrame.maxY - topInset,
                width: screenFrame.width,
                height: topInset
            )
            if let norm = normalizeCocoaRect(menuRect, in: screenFrame) {
                result.append(DesktopObstacle(
                    id: "system-menubar",
                    kind: .menubar,
                    label: "Menu Bar",
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }

        // Bottom inset -> Dock at bottom
        let bottomInset = max(0, visibleFrame.minY - screenFrame.minY)
        if bottomInset >= 8 {
            let dockRect = ScreenRect(
                x: screenFrame.minX,
                y: screenFrame.minY,
                width: screenFrame.width,
                height: bottomInset
            )
            if let norm = normalizeCocoaRect(dockRect, in: screenFrame) {
                result.append(DesktopObstacle(
                    id: "system-dock-bottom",
                    kind: .dock,
                    label: "Dock",
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }

        // Left inset -> Dock on left
        let leftInset = max(0, visibleFrame.minX - screenFrame.minX)
        if leftInset >= 8 {
            let dockRect = ScreenRect(
                x: screenFrame.minX,
                y: screenFrame.minY,
                width: leftInset,
                height: screenFrame.height
            )
            if let norm = normalizeCocoaRect(dockRect, in: screenFrame) {
                result.append(DesktopObstacle(
                    id: "system-dock-left",
                    kind: .dock,
                    label: "Dock",
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }

        // Right inset -> Dock on right
        let rightInset = max(0, screenFrame.maxX - visibleFrame.maxX)
        if rightInset >= 8 {
            let dockRect = ScreenRect(
                x: screenFrame.maxX - rightInset,
                y: screenFrame.minY,
                width: rightInset,
                height: screenFrame.height
            )
            if let norm = normalizeCocoaRect(dockRect, in: screenFrame) {
                result.append(DesktopObstacle(
                    id: "system-dock-right",
                    kind: .dock,
                    label: "Dock",
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }

        return result
    }

    /// Graceful fallback when Accessibility permission is not granted:
    /// estimates Finder's default top-right column-major icon grid from visible `~/Desktop` entries.
    public static func estimateDesktopIconObstacles(
        items: [DesktopDirectoryItem],
        screenWidth: Double,
        screenHeight: Double,
        menuBarHeight: Double = 28,
        dockBottomInset: Double = 72,
        dockRightInset: Double = 0,
        maxEstimatedItems: Int = 48
    ) -> [DesktopObstacle] {
        guard screenWidth > 200, screenHeight > 200 else { return [] }

        let visibleItems = items
            .filter { !$0.name.hasPrefix(".") && !$0.name.isEmpty }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
            .prefix(maxEstimatedItems)

        guard !visibleItems.isEmpty else { return [] }

        let cellWidth: Double = 96
        let cellHeight: Double = 104
        let topMargin = max(menuBarHeight, 24) + 18
        let bottomMargin = max(dockBottomInset, 16) + 16
        let rightMargin = max(dockRightInset, 0) + 22
        let colGap: Double = 14
        let rowGap: Double = 12

        let usableHeight = max(cellHeight, screenHeight - topMargin - bottomMargin)
        let rowsPerColumn = max(1, Int(floor((usableHeight + rowGap) / (cellHeight + rowGap))))
        let screenRect = ScreenRect(x: 0, y: 0, width: screenWidth, height: screenHeight)

        var obstacles: [DesktopObstacle] = []
        for (idx, item) in visibleItems.enumerated() {
            let col = idx / rowsPerColumn
            let row = idx % rowsPerColumn

            let x = screenWidth - rightMargin - cellWidth - Double(col) * (cellWidth + colGap)
            let y = topMargin + Double(row) * (cellHeight + rowGap)

            if x < 16 {
                break
            }

            let quartzRect = ScreenRect(x: x, y: y, width: cellWidth, height: cellHeight)
            if let norm = normalizeQuartzRect(quartzRect, in: screenRect) {
                obstacles.append(DesktopObstacle(
                    id: "estimated-desktop-\(idx)",
                    kind: item.isDirectory ? .folder : .file,
                    label: item.name,
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }
        return obstacles
    }

    /// Cleans, filters invalid/full-screen noise, deduplicates near-identical rects, and sorts deterministically.
    public static func filterAndMergeObstacles(
        _ raw: [DesktopObstacle],
        maxCount: Int = 128
    ) -> [DesktopObstacle] {
        var cleaned: [DesktopObstacle] = []
        cleaned.reserveCapacity(raw.count)

        for obs in raw {
            guard obs.x.isFinite, obs.y.isFinite, obs.width.isFinite, obs.height.isFinite else {
                continue
            }
            let x = clamp(obs.x, 0, 1)
            let y = clamp(obs.y, 0, 1)
            let w = clamp(obs.width, 0, 1 - x)
            let h = clamp(obs.height, 0, 1 - y)

            // Reject tiny noise
            guard w >= 0.002, h >= 0.002 else { continue }

            // Reject full-screen backdrops (wallpaper canvas, Finder desktop root, etc.)
            if obs.kind != .menubar && obs.kind != .dock && w > 0.90 && h > 0.90 {
                continue
            }

            let candidate = DesktopObstacle(
                id: obs.id,
                kind: obs.kind,
                label: obs.label,
                x: roundTo4(x),
                y: roundTo4(y),
                width: roundTo4(w),
                height: roundTo4(h)
            )

            // Deduplicate overlapping obstacles of the same kind (e.g. AXIcon + nested AXImage)
            if let dupIndex = cleaned.firstIndex(where: { existing in
                existing.kind == candidate.kind && intersectionOverUnion(existing, candidate) >= 0.80
            }) {
                let existing = cleaned[dupIndex]
                // Prefer the obstacle that has a non-empty label or slightly larger bounding box
                let preferCandidate =
                    (existing.label == nil && candidate.label != nil) ||
                    (existing.label == candidate.label && (candidate.width * candidate.height) > (existing.width * existing.height))
                if preferCandidate {
                    cleaned[dupIndex] = candidate
                }
            } else {
                cleaned.append(candidate)
            }
        }

        cleaned.sort { lhs, rhs in
            let lp = kindSortPriority(lhs.kind)
            let rp = kindSortPriority(rhs.kind)
            if lp != rp { return lp < rp }
            if abs(lhs.x - rhs.x) > 0.0005 { return lhs.x < rhs.x }
            if abs(lhs.y - rhs.y) > 0.0005 { return lhs.y < rhs.y }
            return lhs.id < rhs.id
        }

        if cleaned.count > maxCount {
            return Array(cleaned.prefix(maxCount))
        }
        return cleaned
    }

    /// Computes Intersection-over-Union in `[0, 1]` for two normalized obstacles.
    public static func intersectionOverUnion(_ a: DesktopObstacle, _ b: DesktopObstacle) -> Double {
        let interMinX = max(a.x, b.x)
        let interMinY = max(a.y, b.y)
        let interMaxX = min(a.x + a.width, b.x + b.width)
        let interMaxY = min(a.y + a.height, b.y + b.height)
        let interW = max(0, interMaxX - interMinX)
        let interH = max(0, interMaxY - interMinY)
        let interArea = interW * interH
        if interArea <= 0 { return 0 }
        let unionArea = (a.width * a.height) + (b.width * b.height) - interArea
        guard unionArea > 0 else { return 0 }
        return interArea / unionArea
    }

    /// Determines whether obstacle lists differ meaningfully beyond floating-point jitter.
    public static func obstaclesSignificantlyChanged(
        previous: [DesktopObstacle],
        current: [DesktopObstacle],
        epsilon: Double = 0.003
    ) -> Bool {
        if previous.count != current.count { return true }
        for (a, b) in zip(previous, current) {
            if a.kind != b.kind { return true }
            if a.label != b.label { return true }
            if abs(a.x - b.x) > epsilon { return true }
            if abs(a.y - b.y) > epsilon { return true }
            if abs(a.width - b.width) > epsilon { return true }
            if abs(a.height - b.height) > epsilon { return true }
        }
        return false
    }

    /// Evaluates whether a CGWindow description belongs to a macOS desktop widget rather than system wallpaper or DeskLive itself.
    public static func isDesktopWidgetWindow(
        ownerName: String,
        windowName: String,
        ownerPID: Int32,
        currentPID: Int32,
        windowNumber: UInt32,
        ownWindowNumbers: Set<UInt32>,
        layer: Int,
        alpha: Double,
        bounds: ScreenRect,
        screenQuartzFrame: ScreenRect
    ) -> Bool {
        if ownerPID == currentPID || ownWindowNumbers.contains(windowNumber) {
            return false
        }
        guard alpha > 0.05, bounds.isValid, screenQuartzFrame.isValid else {
            return false
        }
        guard bounds.width >= 40, bounds.height >= 40 else {
            return false
        }
        // Reject full-screen wallpaper/backdrop layers
        if bounds.width >= screenQuartzFrame.width * 0.90 && bounds.height >= screenQuartzFrame.height * 0.90 {
            return false
        }

        let ownerLower = ownerName.lowercased()
        let titleLower = windowName.lowercased()

        let ignoredOwners = [
            "window server",
            "dock",
            "finder",
            "control center",
            "wallpaper",
            "wallpaperimageextension",
            "wallpapervideoextension",
            "loginwindow",
            "spotlight",
            "desklive"
        ]
        if ignoredOwners.contains(where: { ownerLower == $0 || ownerLower.hasPrefix($0) }) {
            return false
        }

        let widgetOwnerHints = [
            "notificationcenter",
            "notification center",
            "widget",
            "chrono",
            "widgetkit",
            "widgetrenderer"
        ]
        let isWidgetOwner = widgetOwnerHints.contains { ownerLower.contains($0) }
        let isWidgetTitle = titleLower.contains("widget") || titleLower.contains("小组件")

        // Desktop widgets on macOS typically sit between desktop layer and normal window layer (layer <= 0 or low negative desktop layer).
        if isWidgetOwner {
            // Exclude notification banners floating above normal windows (layer > 0) unless explicitly desktop widget
            return layer <= 0 || isWidgetTitle
        }
        if isWidgetTitle && layer <= 0 {
            return true
        }
        return false
    }

    private static func kindSortPriority(_ kind: DesktopObstacleKind) -> Int {
        switch kind {
        case .menubar: return 0
        case .dock: return 1
        case .widget: return 2
        case .folder: return 3
        case .file: return 4
        case .window: return 5
        }
    }

    private static func clamp(_ val: Double, _ minVal: Double, _ maxVal: Double) -> Double {
        max(minVal, min(maxVal, val))
    }

    private static func roundTo4(_ val: Double) -> Double {
        (val * 10_000).rounded() / 10_000
    }
}
