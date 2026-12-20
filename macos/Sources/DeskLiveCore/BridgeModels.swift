import Foundation

public enum DeskLiveBridgeContract {
    public static let urlScheme = "desklive"
    public static let entryURLString = "desklive://app/"
    public static let scriptMessageHandlerName = "deskLive"
    public static let hostVersion = "1.0.0"
    public static let hostPlatform = "macos"

    public static var documentStartInjectionScript: String {
        """
        window.__DESKLIVE_MACOS__ = { platform: '\(hostPlatform)', version: '\(hostVersion)' };
        """
    }
}

// MARK: - Host -> Web Payloads

public enum DesktopObstacleKind: String, Codable, Sendable, CaseIterable {
    case file
    case folder
    case widget
    case dock
    case menubar
    case window
}

public struct DesktopObstacle: Codable, Equatable, Sendable {
    public let id: String
    public let kind: DesktopObstacleKind
    public let label: String?
    public let x: Double
    public let y: Double
    public let width: Double
    public let height: Double

    public init(
        id: String,
        kind: DesktopObstacleKind,
        label: String? = nil,
        x: Double,
        y: Double,
        width: Double,
        height: Double
    ) {
        self.id = id
        self.kind = kind
        self.label = label
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

public struct DesktopObstaclesPayload: Codable, Equatable, Sendable {
    public let screenWidth: Double
    public let screenHeight: Double
    public let updatedAt: Int64
    public let hasAccessibilityPermission: Bool
    public let obstacles: [DesktopObstacle]

    public init(
        screenWidth: Double,
        screenHeight: Double,
        updatedAt: Int64,
        hasAccessibilityPermission: Bool,
        obstacles: [DesktopObstacle]
    ) {
        self.screenWidth = screenWidth
        self.screenHeight = screenHeight
        self.updatedAt = updatedAt
        self.hasAccessibilityPermission = hasAccessibilityPermission
        self.obstacles = obstacles
    }
}

public enum LocationSource: String, Codable, Sendable {
    case gps
    case ip
    case manual
}

public struct WeatherSnapshot: Codable, Equatable, Sendable {
    public let weatherCode: Int
    public let temperatureC: Double
    public let cloudCoverPct: Double
    public let precipitationMm: Double
    public let rainMm: Double
    public let snowfallCm: Double
    public let windSpeedKmh: Double
    public let windDirectionFromDeg: Double
    public let isDay: Bool?

    public init(
        weatherCode: Int,
        temperatureC: Double,
        cloudCoverPct: Double,
        precipitationMm: Double,
        rainMm: Double,
        snowfallCm: Double,
        windSpeedKmh: Double,
        windDirectionFromDeg: Double,
        isDay: Bool? = nil
    ) {
        self.weatherCode = weatherCode
        self.temperatureC = temperatureC
        self.cloudCoverPct = cloudCoverPct
        self.precipitationMm = precipitationMm
        self.rainMm = rainMm
        self.snowfallCm = snowfallCm
        self.windSpeedKmh = windSpeedKmh
        self.windDirectionFromDeg = windDirectionFromDeg
        self.isDay = isDay
    }
}

public struct EnvSyncStatus: Codable, Equatable, Sendable {
    public let writeEnvFiles: Bool
    public let syncLaunchctl: Bool
    public let envFilePath: String
    public let lastSyncedAt: Int64?
    public let error: String?

    public init(
        writeEnvFiles: Bool,
        syncLaunchctl: Bool,
        envFilePath: String,
        lastSyncedAt: Int64? = nil,
        error: String? = nil
    ) {
        self.writeEnvFiles = writeEnvFiles
        self.syncLaunchctl = syncLaunchctl
        self.envFilePath = envFilePath
        self.lastSyncedAt = lastSyncedAt
        self.error = error
    }
}

public struct DesktopEnvPayload: Codable, Equatable, Sendable {
    public let locationName: String
    public let regionLabel: String?
    public let latitude: Double
    public let longitude: Double
    public let elevationM: Double?
    public let utcOffsetSeconds: Int
    public let timezone: String?
    public let source: LocationSource
    public let weather: WeatherSnapshot
    public let envVars: [String: String]
    public let syncStatus: EnvSyncStatus

    public init(
        locationName: String,
        regionLabel: String? = nil,
        latitude: Double,
        longitude: Double,
        elevationM: Double? = nil,
        utcOffsetSeconds: Int,
        timezone: String? = nil,
        source: LocationSource,
        weather: WeatherSnapshot,
        envVars: [String: String],
        syncStatus: EnvSyncStatus
    ) {
        self.locationName = locationName
        self.regionLabel = regionLabel
        self.latitude = latitude
        self.longitude = longitude
        self.elevationM = elevationM
        self.utcOffsetSeconds = utcOffsetSeconds
        self.timezone = timezone
        self.source = source
        self.weather = weather
        self.envVars = envVars
        self.syncStatus = syncStatus
    }
}

public enum DesktopWindowMode: String, Codable, Sendable {
    case wallpaper
    case interactive
}

public struct DesktopModePayload: Codable, Equatable, Sendable {
    public let mode: DesktopWindowMode
    public let avoidanceEnabled: Bool
    public let debugOverlay: Bool

    public init(
        mode: DesktopWindowMode,
        avoidanceEnabled: Bool,
        debugOverlay: Bool
    ) {
        self.mode = mode
        self.avoidanceEnabled = avoidanceEnabled
        self.debugOverlay = debugOverlay
    }
}

public enum HostToWebMessage: Equatable, Sendable {
    case desktopObstacles(DesktopObstaclesPayload)
    case desktopEnv(DesktopEnvPayload)
    case desktopMode(DesktopModePayload)

    private struct Envelope<Payload: Encodable>: Encodable {
        let type: String
        let payload: Payload
    }

    public func encodedJSONString() throws -> String {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let data: Data
        switch self {
        case .desktopObstacles(let payload):
            data = try encoder.encode(Envelope(type: "desktop-obstacles", payload: payload))
        case .desktopEnv(let payload):
            data = try encoder.encode(Envelope(type: "desktop-env", payload: payload))
        case .desktopMode(let payload):
            data = try encoder.encode(Envelope(type: "desktop-mode", payload: payload))
        }
        guard let json = String(data: data, encoding: .utf8) else {
            throw NSError(domain: "DeskLiveBridge", code: 1, userInfo: [NSLocalizedDescriptionKey: "Failed to encode UTF-8 JSON"])
        }
        return json
    }

    /// Produces a safe JS snippet that invokes `window.__DESKLIVE_RECEIVE__(msg)` if registered.
    public func javascriptDispatchSnippet() throws -> String {
        let rawJSON = try encodedJSONString()
        // Escape U+2028 / U+2029 so embedded JSON is always valid JS across all WebKit versions.
        let safeJSON = rawJSON
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
        return "(function(){if(typeof window.__DESKLIVE_RECEIVE__==='function'){window.__DESKLIVE_RECEIVE__(\(safeJSON));}})();"
    }
}

// MARK: - Web -> Host Messages

public enum PermissionSettingsKind: String, Codable, Sendable {
    case accessibility
    case location
}

public struct SelectLocationRequest: Codable, Equatable, Sendable {
    public let name: String
    public let regionLabel: String?
    public let latitude: Double
    public let longitude: Double

    public init(name: String, regionLabel: String? = nil, latitude: Double, longitude: Double) {
        self.name = name
        self.regionLabel = regionLabel
        self.latitude = latitude
        self.longitude = longitude
    }
}

public struct UpdateEnvSyncRequest: Codable, Equatable, Sendable {
    public let writeEnvFiles: Bool?
    public let syncLaunchctl: Bool?
    public let applyTerrainPreset: Bool?

    public init(
        writeEnvFiles: Bool? = nil,
        syncLaunchctl: Bool? = nil,
        applyTerrainPreset: Bool? = nil
    ) {
        self.writeEnvFiles = writeEnvFiles
        self.syncLaunchctl = syncLaunchctl
        self.applyTerrainPreset = applyTerrainPreset
    }
}

public struct UpdateAvoidanceRequest: Codable, Equatable, Sendable {
    public let enabled: Bool?
    public let debugOverlay: Bool?

    public init(enabled: Bool? = nil, debugOverlay: Bool? = nil) {
        self.enabled = enabled
        self.debugOverlay = debugOverlay
    }
}

public enum WebToHostMessage: Equatable, Sendable {
    case ready
    case requestRefreshLocation
    case selectLocation(SelectLocationRequest)
    case updateEnvSync(UpdateEnvSyncRequest)
    case updateAvoidance(UpdateAvoidanceRequest)
    case setMode(DesktopWindowMode)
    case openPermissionSettings(PermissionSettingsKind)

    public static func parse(body: Any) -> WebToHostMessage? {
        if let jsonString = body as? String,
           let data = jsonString.data(using: .utf8),
           let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            return parse(dictionary: obj)
        }
        if let dict = body as? [String: Any] {
            return parse(dictionary: dict)
        }
        return nil
    }

    public static func parse(dictionary: [String: Any]) -> WebToHostMessage? {
        guard let type = dictionary["type"] as? String else {
            return nil
        }
        let payload = dictionary["payload"] as? [String: Any]

        switch type {
        case "ready":
            return .ready

        case "request-refresh-location":
            return .requestRefreshLocation

        case "select-location":
            guard let payload,
                  let name = payload["name"] as? String,
                  let latitude = doubleValue(payload["latitude"]),
                  let longitude = doubleValue(payload["longitude"]),
                  latitude.isFinite, longitude.isFinite else {
                return nil
            }
            let regionLabel = payload["regionLabel"] as? String
            return .selectLocation(SelectLocationRequest(
                name: name,
                regionLabel: regionLabel,
                latitude: latitude,
                longitude: longitude
            ))

        case "update-env-sync":
            let writeEnvFiles = boolValue(payload?["writeEnvFiles"])
            let syncLaunchctl = boolValue(payload?["syncLaunchctl"])
            let applyTerrainPreset = boolValue(payload?["applyTerrainPreset"])
            return .updateEnvSync(UpdateEnvSyncRequest(
                writeEnvFiles: writeEnvFiles,
                syncLaunchctl: syncLaunchctl,
                applyTerrainPreset: applyTerrainPreset
            ))

        case "update-avoidance":
            let enabled = boolValue(payload?["enabled"])
            let debugOverlay = boolValue(payload?["debugOverlay"])
            return .updateAvoidance(UpdateAvoidanceRequest(
                enabled: enabled,
                debugOverlay: debugOverlay
            ))

        case "set-mode":
            guard let modeRaw = payload?["mode"] as? String,
                  let mode = DesktopWindowMode(rawValue: modeRaw) else {
                return nil
            }
            return .setMode(mode)

        case "open-permission-settings":
            guard let kindRaw = payload?["kind"] as? String,
                  let kind = PermissionSettingsKind(rawValue: kindRaw) else {
                return nil
            }
            return .openPermissionSettings(kind)

        default:
            return nil
        }
    }

    private static func doubleValue(_ value: Any?) -> Double? {
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let n = value as? NSNumber { return n.doubleValue }
        if let s = value as? String { return Double(s) }
        return nil
    }

    private static func boolValue(_ value: Any?) -> Bool? {
        if let b = value as? Bool { return b }
        if let n = value as? NSNumber {
            // Avoid accidentally converting arbitrary strings/numbers if not boolean
            if CFGetTypeID(n) == CFBooleanGetTypeID() {
                return n.boolValue
            }
        }
        return nil
    }
}
