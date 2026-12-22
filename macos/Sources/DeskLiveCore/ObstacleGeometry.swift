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

public struct DSStoreIconPosition: Equatable, Sendable {
    public let x: Double
    public let y: Double

    public init(x: Double, y: Double) {
        self.x = x
        self.y = y
    }
}

public struct FinderDesktopViewSettings: Equatable, Sendable {
    public let iconSize: Double
    public let gridSpacing: Double
    public let textSize: Double
    public let labelOnBottom: Bool

    public init(
        iconSize: Double = 64,
        gridSpacing: Double = 54,
        textSize: Double = 12,
        labelOnBottom: Bool = true
    ) {
        self.iconSize = iconSize
        self.gridSpacing = gridSpacing
        self.textSize = textSize
        self.labelOnBottom = labelOnBottom
    }
}

public struct FinderDesktopItem: Equatable, Sendable {
    public let name: String
    public let itemClass: String
    public let x: Double
    public let y: Double

    public init(name: String, itemClass: String, x: Double, y: Double) {
        self.name = name
        self.itemClass = itemClass
        self.x = x
        self.y = y
    }
}

public enum ObstacleGeometry {
    /// Computes a unified Quartz bounding canvas across all connected displays and each screen's slice offset.
    public static func computeUnifiedDesktopSpan(
        screens: [(screenKey: String, isPrimary: Bool, quartzFrame: ScreenRect)]
    ) -> (fullRect: ScreenRect, slices: [String: DesktopViewportSlicePayload]) {
        guard let first = screens.first else {
            let empty = ScreenRect(x: 0, y: 0, width: 1920, height: 1080)
            return (empty, [:])
        }

        var minX = first.quartzFrame.minX
        var minY = first.quartzFrame.minY
        var maxX = first.quartzFrame.maxX
        var maxY = first.quartzFrame.maxY

        for screen in screens.dropFirst() {
            minX = min(minX, screen.quartzFrame.minX)
            minY = min(minY, screen.quartzFrame.minY)
            maxX = max(maxX, screen.quartzFrame.maxX)
            maxY = max(maxY, screen.quartzFrame.maxY)
        }

        let fullW = max(1, maxX - minX)
        let fullH = max(1, maxY - minY)
        let fullRect = ScreenRect(x: minX, y: minY, width: fullW, height: fullH)
        let count = screens.count

        let allScreens: [DesktopScreenSliceInfo] = screens.map { screen in
            DesktopScreenSliceInfo(
                screenKey: screen.screenKey,
                isPrimary: screen.isPrimary,
                offsetX: screen.quartzFrame.minX - minX,
                offsetY: screen.quartzFrame.minY - minY,
                width: max(1, screen.quartzFrame.width),
                height: max(1, screen.quartzFrame.height)
            )
        }

        var slices: [String: DesktopViewportSlicePayload] = [:]
        for screen in screens {
            slices[screen.screenKey] = DesktopViewportSlicePayload(
                screenKey: screen.screenKey,
                isPrimary: screen.isPrimary,
                screenCount: count,
                fullWidth: fullW,
                fullHeight: fullH,
                offsetX: screen.quartzFrame.minX - minX,
                offsetY: screen.quartzFrame.minY - minY,
                width: max(1, screen.quartzFrame.width),
                height: max(1, screen.quartzFrame.height),
                allScreens: allScreens
            )
        }

        return (fullRect, slices)
    }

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

    /// Classifies a Finder AppleEvents item class string into `.folder` or `.file`.
    public static func classifyFinderItemKind(itemClass: String) -> DesktopObstacleKind {
        let lower = itemClass.lowercased()
        if lower.contains("folder") || lower.contains("disk") || lower.contains("container") {
            return .folder
        }
        return .file
    }

    /// Parses JXA batch output from Finder desktop items into `FinderDesktopItem` entries.
    /// Expected JSON format: `[{ "name": String, "cls": String, "pos": { "x": Double, "y": Double } }]`.
    public static func parseFinderDesktopItemsJSON(_ data: Data) -> [FinderDesktopItem] {
        struct RawPos: Decodable {
            let x: Double
            let y: Double
        }
        struct RawItem: Decodable {
            let name: String
            let cls: String
            let pos: RawPos
        }

        guard let decoded = try? JSONDecoder().decode([RawItem].self, from: data) else {
            return []
        }

        return decoded.compactMap { item in
            guard !item.name.isEmpty,
                  item.pos.x.isFinite,
                  item.pos.y.isFinite,
                  abs(item.pos.x) <= 20_000,
                  abs(item.pos.y) <= 20_000 else {
                return nil
            }
            return FinderDesktopItem(
                name: item.name,
                itemClass: item.cls,
                x: item.pos.x,
                y: item.pos.y
            )
        }
    }

    /// Computes a Quartz global bounding rectangle for a live Finder desktop item using
    /// its center `desktopPosition` and the user's current `FinderDesktopViewSettings`.
    public static func rectForFinderDesktopItem(
        _ item: FinderDesktopItem,
        viewSettings: FinderDesktopViewSettings
    ) -> ScreenRect {
        let iconSize = clamp(viewSettings.iconSize.isFinite ? viewSettings.iconSize : 64, 24, 128)
        let textSize = clamp(viewSettings.textSize.isFinite ? viewSettings.textSize : 12, 9, 24)
        let gridSpacing = clamp(viewSettings.gridSpacing.isFinite ? viewSettings.gridSpacing : 54, 1, 140)

        var estLineWidth: Double = 0
        for scalar in item.name.unicodeScalars {
            estLineWidth += scalar.isASCII ? textSize * 0.62 : textSize * 1.02
        }

        let maxColWidth = clamp(iconSize + gridSpacing * 1.75, 92, 148)

        if viewSettings.labelOnBottom {
            let labelWidth: Double
            let labelHeight: Double
            if estLineWidth > maxColWidth - 12 {
                labelWidth = maxColWidth
                labelHeight = max(34, textSize * 2.75)
            } else {
                labelWidth = clamp(max(iconSize + 28, estLineWidth + 16), 76, maxColWidth)
                labelHeight = max(22, textSize * 1.55)
            }
            let rectWidth = labelWidth
            let rectHeight = iconSize + 10 + labelHeight
            let rectX = item.x - rectWidth * 0.5
            let rectY = item.y - iconSize * 0.5 - 6
            return ScreenRect(x: rectX, y: rectY, width: rectWidth, height: rectHeight)
        } else {
            let rectWidth = iconSize + clamp(estLineWidth + 16, 64, 140)
            let rectHeight = max(iconSize + 12, textSize * 2.2)
            let rectX = item.x - iconSize * 0.5 - 4
            let rectY = item.y - rectHeight * 0.5
            return ScreenRect(x: rectX, y: rectY, width: rectWidth, height: rectHeight)
        }
    }

    /// Parses Finder `Ilocblob` icon center coordinates from a macOS `.DS_Store` (`Bud1`) file.
    /// Returns a map of filename -> center `(x, y)` in desktop points/pixels.
    public static func parseDSStoreIconLocations(data: Data) -> [String: DSStoreIconPosition] {
        guard data.count >= 32 else { return [:] }
        let bytes = [UInt8](data)
        let expectedHeader: [UInt8] = [0x00, 0x00, 0x00, 0x01, 0x42, 0x75, 0x64, 0x31] // \0\0\0\1Bud1
        for i in 0..<expectedHeader.count {
            if bytes[i] != expectedHeader[i] {
                return [:]
            }
        }

        let marker: [UInt8] = Array("Ilocblob".utf8)
        let markerLen = marker.count
        var result: [String: DSStoreIconPosition] = [:]

        func readUInt32BE(_ offset: Int) -> UInt32? {
            guard offset >= 0, offset + 4 <= bytes.count else { return nil }
            return (UInt32(bytes[offset]) << 24)
                | (UInt32(bytes[offset + 1]) << 16)
                | (UInt32(bytes[offset + 2]) << 8)
                | UInt32(bytes[offset + 3])
        }

        var idx = 0
        while idx + markerLen + 12 <= bytes.count {
            var matched = true
            for j in 0..<markerLen {
                if bytes[idx + j] != marker[j] {
                    matched = false
                    break
                }
            }
            if !matched {
                idx += 1
                continue
            }

            let blobLenOffset = idx + markerLen
            guard let blobLen = readUInt32BE(blobLenOffset),
                  blobLen == 16,
                  let rawX = readUInt32BE(blobLenOffset + 4),
                  let rawY = readUInt32BE(blobLenOffset + 8) else {
                idx += markerLen
                continue
            }

            let x = Double(rawX)
            let y = Double(rawY)
            guard x.isFinite, y.isFinite, x >= 0, y >= 0, x <= 20_000, y <= 20_000 else {
                idx += markerLen + 12
                continue
            }

            // Preceding filename is encoded as 4-byte big-endian UTF-16 code unit count + UTF-16BE bytes.
            var decodedName: String?
            let maxNameUnits = min(255, idx / 2)
            var unitCount = 1
            while unitCount <= maxNameUnits {
                let nameStart = idx - unitCount * 2
                let lenOffset = nameStart - 4
                guard lenOffset >= 0 else { break }
                if let prefixUnits = readUInt32BE(lenOffset), Int(prefixUnits) == unitCount {
                    let slice = bytes[nameStart..<idx]
                    if let name = String(bytes: slice, encoding: .utf16BigEndian),
                       !name.isEmpty,
                       !name.contains("\0") {
                        decodedName = name
                        break
                    }
                }
                unitCount += 1
            }

            if let decodedName {
                result[decodedName] = DSStoreIconPosition(x: x, y: y)
            }
            idx += markerLen + 20
        }

        return result
    }

    /// Graceful fallback when Accessibility permission is not granted:
    /// prefers exact Finder `.DS_Store` (`Iloc`) icon coordinates sized by `FinderDesktopViewSettings`,
    /// then places any remaining visible `~/Desktop` entries into Finder's default top-right grid
    /// while skipping cells that overlap placed `.DS_Store` icons.
    public static func estimateDesktopIconObstacles(
        items: [DesktopDirectoryItem],
        screenWidth: Double,
        screenHeight: Double,
        menuBarHeight: Double = 28,
        dockBottomInset: Double = 72,
        dockRightInset: Double = 0,
        maxEstimatedItems: Int = 48,
        dsStorePositions: [String: DSStoreIconPosition] = [:],
        viewSettings: FinderDesktopViewSettings = .init()
    ) -> [DesktopObstacle] {
        guard screenWidth > 200, screenHeight > 200 else { return [] }

        let visibleItems = items
            .filter { !$0.name.hasPrefix(".") && !$0.name.isEmpty }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
            .prefix(maxEstimatedItems)

        guard !visibleItems.isEmpty else { return [] }

        let iconSize = clamp(viewSettings.iconSize.isFinite ? viewSettings.iconSize : 64, 24, 128)
        let gridSpacing = clamp(viewSettings.gridSpacing.isFinite ? viewSettings.gridSpacing : 54, 1, 140)
        let textSize = clamp(viewSettings.textSize.isFinite ? viewSettings.textSize : 12, 9, 24)
        let labelHeight = viewSettings.labelOnBottom ? max(28, textSize * 2.4) : 0
        let cellWidth = max(iconSize + 28, iconSize + gridSpacing * 0.85) + (viewSettings.labelOnBottom ? 0 : 96)
        let cellHeight = iconSize + labelHeight + 12

        let topMargin = max(menuBarHeight, 24) + 18
        let bottomMargin = max(dockBottomInset, 16) + 16
        let rightMargin = max(dockRightInset, 0) + 22
        let colGap: Double = 14
        let rowGap: Double = 12

        let usableHeight = max(cellHeight, screenHeight - topMargin - bottomMargin)
        let rowsPerColumn = max(1, Int(floor((usableHeight + rowGap) / (cellHeight + rowGap))))
        let screenRect = ScreenRect(x: 0, y: 0, width: screenWidth, height: screenHeight)

        func rectsOverlap(_ a: ScreenRect, _ b: ScreenRect) -> Bool {
            a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
        }

        var obstacles: [DesktopObstacle] = []
        var placedQuartzRects: [ScreenRect] = []
        var remainingItems: [DesktopDirectoryItem] = []

        // 1. Place items with exact `.DS_Store` coordinates first
        for (idx, item) in visibleItems.enumerated() {
            guard let pos = dsStorePositions[item.name] else {
                remainingItems.append(item)
                continue
            }

            let centerY = pos.y < (menuBarHeight + iconSize * 0.35) ? (pos.y + menuBarHeight) : pos.y
            let rawX = pos.x - cellWidth * 0.5
            let rawY = centerY - iconSize * 0.55
            let clampedX = clamp(rawX, 0, max(0, screenWidth - cellWidth))
            let clampedY = clamp(rawY, 0, max(0, screenHeight - cellHeight))

            let quartzRect = ScreenRect(x: clampedX, y: clampedY, width: cellWidth, height: cellHeight)
            if let norm = normalizeQuartzRect(quartzRect, in: screenRect) {
                placedQuartzRects.append(quartzRect)
                obstacles.append(DesktopObstacle(
                    id: "dsstore-desktop-\(idx)",
                    kind: item.isDirectory ? .folder : .file,
                    label: item.name,
                    x: norm.x,
                    y: norm.y,
                    width: norm.width,
                    height: norm.height
                ))
            }
        }

        // 2. Place remaining items on Finder's default top-right column-major grid, skipping occupied slots
        var slotIdx = 0
        for (idx, item) in remainingItems.enumerated() {
            var placed = false
            while slotIdx < maxEstimatedItems * 4 {
                let col = slotIdx / rowsPerColumn
                let row = slotIdx % rowsPerColumn
                slotIdx += 1

                let x = screenWidth - rightMargin - cellWidth - Double(col) * (cellWidth + colGap)
                let y = topMargin + Double(row) * (cellHeight + rowGap)
                if x < 16 {
                    placed = true
                    break
                }

                let candidateRect = ScreenRect(x: x, y: y, width: cellWidth, height: cellHeight)
                if placedQuartzRects.contains(where: { rectsOverlap($0, candidateRect) }) {
                    continue
                }

                if let norm = normalizeQuartzRect(candidateRect, in: screenRect) {
                    placedQuartzRects.append(candidateRect)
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
                placed = true
                break
            }
            if !placed {
                break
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
            "windowmanager",
            "dock",
            "finder",
            "control center",
            "wallpaper",
            "wallpaperimageextension",
            "wallpapervideoextension",
            "loginwindow",
            "spotlight",
            "desklive",
            "访达",
            "程序坞",
            "墙纸",
            "控制中心",
            "聚焦",
            "窗口管理器"
        ]
        if ignoredOwners.contains(where: { ownerLower == $0 || ownerLower.hasPrefix($0) }) {
            return false
        }

        let widgetOwnerHints = [
            "notificationcenter",
            "notification center",
            "通知中心",
            "小组件",
            "avocado",
            "widget",
            "chrono",
            "chronod",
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

    /// Computes the union coverage ratio [0, 1] of `windowRects` over `screenRect` using a fast
    /// stratified cell grid. Handles single maximized/full-screen windows as well as split-screen
    /// or tiled multi-window layouts covering the desktop together.
    public static func computeScreenOcclusionRatio(
        screenRect: ScreenRect,
        windowRects: [ScreenRect],
        gridCols: Int = 24,
        gridRows: Int = 16
    ) -> Double {
        guard screenRect.isValid, !windowRects.isEmpty else { return 0.0 }
        let cols = max(4, gridCols)
        let rows = max(4, gridRows)

        // Clip window rects to this screen and fast-path single-window full coverage
        var clipped: [ScreenRect] = []
        clipped.reserveCapacity(windowRects.count)
        let screenArea = screenRect.width * screenRect.height
        for r in windowRects {
            guard r.isValid else { continue }
            let x0 = max(screenRect.minX, r.minX)
            let y0 = max(screenRect.minY, r.minY)
            let x1 = min(screenRect.maxX, r.maxX)
            let y1 = min(screenRect.maxY, r.maxY)
            if x1 > x0 && y1 > y0 {
                let cw = x1 - x0
                let ch = y1 - y0
                if (cw * ch) / screenArea >= 0.995 {
                    return 1.0
                }
                clipped.append(ScreenRect(x: x0, y: y0, width: cw, height: ch))
            }
        }
        guard !clipped.isEmpty else { return 0.0 }

        let cellW = screenRect.width / Double(cols)
        let cellH = screenRect.height / Double(rows)
        var covered = 0
        let total = cols * rows

        for row in 0..<rows {
            let cy = screenRect.minY + (Double(row) + 0.5) * cellH
            for col in 0..<cols {
                let cx = screenRect.minX + (Double(col) + 0.5) * cellW
                for r in clipped {
                    if cx >= r.minX && cx <= r.maxX && cy >= r.minY && cy <= r.maxY {
                        covered += 1
                        break
                    }
                }
            }
        }
        return Double(covered) / Double(total)
    }

    /// Returns true when opaque foreground application windows jointly cover at least `threshold`
    /// (default 90%) of a display's visible desktop work area.
    public static func isScreenOccluded(
        screenVisibleRect: ScreenRect,
        windowRects: [ScreenRect],
        threshold: Double = 0.90
    ) -> Bool {
        computeScreenOcclusionRatio(screenRect: screenVisibleRect, windowRects: windowRects) >= threshold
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
