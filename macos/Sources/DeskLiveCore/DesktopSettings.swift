import Foundation

public enum DesktopSettingsLimits {
    public static let cameraPitchDeg: ClosedRange<Double> = 35.0...85.0
    public static let cameraYawDeg: ClosedRange<Double> = 0.0...360.0
    public static let cameraZoom: ClosedRange<Double> = 0.65...1.65
    public static let worldAreaScale: ClosedRange<Double> = 1.0...4.0
    public static let audioVolume: ClosedRange<Double> = 0.0...1.0
}

public struct DesktopSettingsPayload: Codable, Equatable, Sendable {
    public var cameraPitchDeg: Double
    public var cameraYawDeg: Double
    public var cameraZoom: Double
    public var terrainPreset: DeskLiveTerrainPreset
    public var autoTerrainPreset: Bool
    public var worldAreaScale: Double
    public var avoidanceEnabled: Bool
    public var debugOverlay: Bool
    public var audioEnabled: Bool
    public var audioVolume: Double

    public static let `default` = DesktopSettingsPayload(
        cameraPitchDeg: 62.0,
        cameraYawDeg: 0.0,
        cameraZoom: 1.0,
        terrainPreset: .valley,
        autoTerrainPreset: true,
        worldAreaScale: 1.0,
        avoidanceEnabled: true,
        debugOverlay: false,
        audioEnabled: false,
        audioVolume: 0.72
    )

    public init(
        cameraPitchDeg: Double = 62.0,
        cameraYawDeg: Double = 0.0,
        cameraZoom: Double = 1.0,
        terrainPreset: DeskLiveTerrainPreset = .valley,
        autoTerrainPreset: Bool = true,
        worldAreaScale: Double = 1.0,
        avoidanceEnabled: Bool = true,
        debugOverlay: Bool = false,
        audioEnabled: Bool = false,
        audioVolume: Double = 0.72
    ) {
        self.cameraPitchDeg = Self.clamp(cameraPitchDeg, to: DesktopSettingsLimits.cameraPitchDeg, fallback: 62.0)
        self.cameraYawDeg = Self.clamp(cameraYawDeg, to: DesktopSettingsLimits.cameraYawDeg, fallback: 0.0)
        self.cameraZoom = Self.clamp(cameraZoom, to: DesktopSettingsLimits.cameraZoom, fallback: 1.0)
        self.terrainPreset = terrainPreset
        self.autoTerrainPreset = autoTerrainPreset
        self.worldAreaScale = Self.clamp(worldAreaScale, to: DesktopSettingsLimits.worldAreaScale, fallback: 1.0)
        self.avoidanceEnabled = avoidanceEnabled
        self.debugOverlay = debugOverlay
        self.audioEnabled = audioEnabled
        self.audioVolume = Self.clamp(audioVolume, to: DesktopSettingsLimits.audioVolume, fallback: 0.72)
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let defaults = Self.default

        let pitch = (try? container.decodeIfPresent(Double.self, forKey: .cameraPitchDeg)) ?? defaults.cameraPitchDeg
        let yaw = (try? container.decodeIfPresent(Double.self, forKey: .cameraYawDeg)) ?? defaults.cameraYawDeg
        let zoom = (try? container.decodeIfPresent(Double.self, forKey: .cameraZoom)) ?? defaults.cameraZoom
        let terrain = (try? container.decodeIfPresent(DeskLiveTerrainPreset.self, forKey: .terrainPreset)) ?? defaults.terrainPreset
        let autoTerrain = (try? container.decodeIfPresent(Bool.self, forKey: .autoTerrainPreset)) ?? defaults.autoTerrainPreset
        let areaScale = (try? container.decodeIfPresent(Double.self, forKey: .worldAreaScale)) ?? defaults.worldAreaScale
        let avoidance = (try? container.decodeIfPresent(Bool.self, forKey: .avoidanceEnabled)) ?? defaults.avoidanceEnabled
        let debug = (try? container.decodeIfPresent(Bool.self, forKey: .debugOverlay)) ?? defaults.debugOverlay
        let audio = (try? container.decodeIfPresent(Bool.self, forKey: .audioEnabled)) ?? defaults.audioEnabled
        let volume = (try? container.decodeIfPresent(Double.self, forKey: .audioVolume)) ?? defaults.audioVolume

        self.init(
            cameraPitchDeg: pitch,
            cameraYawDeg: yaw,
            cameraZoom: zoom,
            terrainPreset: terrain,
            autoTerrainPreset: autoTerrain,
            worldAreaScale: areaScale,
            avoidanceEnabled: avoidance,
            debugOverlay: debug,
            audioEnabled: audio,
            audioVolume: volume
        )
    }

    public func clamped() -> DesktopSettingsPayload {
        DesktopSettingsPayload(
            cameraPitchDeg: cameraPitchDeg,
            cameraYawDeg: cameraYawDeg,
            cameraZoom: cameraZoom,
            terrainPreset: terrainPreset,
            autoTerrainPreset: autoTerrainPreset,
            worldAreaScale: worldAreaScale,
            avoidanceEnabled: avoidanceEnabled,
            debugOverlay: debugOverlay,
            audioEnabled: audioEnabled,
            audioVolume: audioVolume
        )
    }

    public func merging(_ patch: DesktopSettingsPatch) -> DesktopSettingsPayload {
        DesktopSettingsPayload(
            cameraPitchDeg: patch.cameraPitchDeg ?? cameraPitchDeg,
            cameraYawDeg: patch.cameraYawDeg ?? cameraYawDeg,
            cameraZoom: patch.cameraZoom ?? cameraZoom,
            terrainPreset: patch.terrainPreset ?? terrainPreset,
            autoTerrainPreset: patch.autoTerrainPreset ?? autoTerrainPreset,
            worldAreaScale: patch.worldAreaScale ?? worldAreaScale,
            avoidanceEnabled: patch.avoidanceEnabled ?? avoidanceEnabled,
            debugOverlay: patch.debugOverlay ?? debugOverlay,
            audioEnabled: patch.audioEnabled ?? audioEnabled,
            audioVolume: patch.audioVolume ?? audioVolume
        )
    }

    private static func clamp(_ value: Double, to range: ClosedRange<Double>, fallback: Double) -> Double {
        guard value.isFinite else { return fallback }
        return min(max(value, range.lowerBound), range.upperBound)
    }
}

public struct DesktopSettingsPatch: Codable, Equatable, Sendable {
    public var cameraPitchDeg: Double?
    public var cameraYawDeg: Double?
    public var cameraZoom: Double?
    public var terrainPreset: DeskLiveTerrainPreset?
    public var autoTerrainPreset: Bool?
    public var worldAreaScale: Double?
    public var avoidanceEnabled: Bool?
    public var debugOverlay: Bool?
    public var audioEnabled: Bool?
    public var audioVolume: Double?

    public init(
        cameraPitchDeg: Double? = nil,
        cameraYawDeg: Double? = nil,
        cameraZoom: Double? = nil,
        terrainPreset: DeskLiveTerrainPreset? = nil,
        autoTerrainPreset: Bool? = nil,
        worldAreaScale: Double? = nil,
        avoidanceEnabled: Bool? = nil,
        debugOverlay: Bool? = nil,
        audioEnabled: Bool? = nil,
        audioVolume: Double? = nil
    ) {
        self.cameraPitchDeg = cameraPitchDeg
        self.cameraYawDeg = cameraYawDeg
        self.cameraZoom = cameraZoom
        self.terrainPreset = terrainPreset
        self.autoTerrainPreset = autoTerrainPreset
        self.worldAreaScale = worldAreaScale
        self.avoidanceEnabled = avoidanceEnabled
        self.debugOverlay = debugOverlay
        self.audioEnabled = audioEnabled
        self.audioVolume = audioVolume
    }

    public var isEmpty: Bool {
        cameraPitchDeg == nil &&
        cameraYawDeg == nil &&
        cameraZoom == nil &&
        terrainPreset == nil &&
        autoTerrainPreset == nil &&
        worldAreaScale == nil &&
        avoidanceEnabled == nil &&
        debugOverlay == nil &&
        audioEnabled == nil &&
        audioVolume == nil
    }

    public static func parse(dictionary: [String: Any]) -> DesktopSettingsPatch {
        let terrainPreset: DeskLiveTerrainPreset?
        if let raw = dictionary["terrainPreset"] as? String {
            terrainPreset = DeskLiveTerrainPreset(rawValue: raw)
        } else {
            terrainPreset = nil
        }

        return DesktopSettingsPatch(
            cameraPitchDeg: finiteDoubleValue(dictionary["cameraPitchDeg"]),
            cameraYawDeg: finiteDoubleValue(dictionary["cameraYawDeg"]),
            cameraZoom: finiteDoubleValue(dictionary["cameraZoom"]),
            terrainPreset: terrainPreset,
            autoTerrainPreset: strictBoolValue(dictionary["autoTerrainPreset"]),
            worldAreaScale: finiteDoubleValue(dictionary["worldAreaScale"]),
            avoidanceEnabled: strictBoolValue(dictionary["avoidanceEnabled"]),
            debugOverlay: strictBoolValue(dictionary["debugOverlay"]),
            audioEnabled: strictBoolValue(dictionary["audioEnabled"]),
            audioVolume: finiteDoubleValue(dictionary["audioVolume"])
        )
    }

    private static func finiteDoubleValue(_ value: Any?) -> Double? {
        let parsed: Double?
        if let d = value as? Double {
            parsed = d
        } else if let i = value as? Int {
            parsed = Double(i)
        } else if let n = value as? NSNumber {
            // Avoid accidentally converting booleans into 0.0/1.0
            if CFGetTypeID(n) == CFBooleanGetTypeID() {
                return nil
            }
            parsed = n.doubleValue
        } else if let s = value as? String {
            parsed = Double(s)
        } else {
            parsed = nil
        }
        guard let parsed, parsed.isFinite else { return nil }
        return parsed
    }

    private static func strictBoolValue(_ value: Any?) -> Bool? {
        if let b = value as? Bool { return b }
        if let n = value as? NSNumber, CFGetTypeID(n) == CFBooleanGetTypeID() {
            return n.boolValue
        }
        return nil
    }
}

public enum DesktopSettingsStore {
    public static let storageKey = "desklive.settings.v2"

    public static func load(from defaults: UserDefaults = .standard) -> DesktopSettingsPayload {
        guard let data = defaults.data(forKey: storageKey) else {
            return .default
        }
        guard let decoded = try? JSONDecoder().decode(DesktopSettingsPayload.self, from: data) else {
            return .default
        }
        return decoded.clamped()
    }

    public static func save(_ settings: DesktopSettingsPayload, to defaults: UserDefaults = .standard) {
        let clamped = settings.clamped()
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        if let data = try? encoder.encode(clamped) {
            defaults.set(data, forKey: storageKey)
        }
    }
}
