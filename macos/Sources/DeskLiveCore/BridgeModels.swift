import Foundation

public enum DeskLiveSurface: String, Codable, Equatable, Sendable, CaseIterable {
    case wallpaper
    case menubar
}

public enum DeskLiveBridgeContract {
    public static let urlScheme = "desklive"
    public static let entryURLString = "desklive://app/"
    public static let wallpaperURLString = "desklive://app/?surface=wallpaper"
    public static let menubarURLString = "desklive://app/?surface=menubar"
    public static let scriptMessageHandlerName = "deskLive"
    public static let hostVersion = "2.0.0"
    public static let hostPlatform = "macos"

    public static func entryURL(for surface: DeskLiveSurface) -> URL {
        switch surface {
        case .wallpaper:
            return URL(string: wallpaperURLString)!
        case .menubar:
            return URL(string: menubarURLString)!
        }
    }

    public static func documentStartInjectionScript(for surface: DeskLiveSurface) -> String {
        """
        window.__DESKLIVE_MACOS__ = { platform: '\(hostPlatform)', version: '\(hostVersion)', surface: '\(surface.rawValue)' };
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
    /// Obstacles across all connected displays normalized to the unified desktop span `[0..1]`.
    public let globalObstacles: [DesktopObstacle]?
    /// Per-display normalized obstacles keyed by `screenKey`, used for parallel multi-viewpoint avoidance.
    public let obstaclesByScreen: [String: [DesktopObstacle]]?

    public init(
        screenWidth: Double,
        screenHeight: Double,
        updatedAt: Int64,
        hasAccessibilityPermission: Bool,
        obstacles: [DesktopObstacle],
        globalObstacles: [DesktopObstacle]? = nil,
        obstaclesByScreen: [String: [DesktopObstacle]]? = nil
    ) {
        self.screenWidth = screenWidth
        self.screenHeight = screenHeight
        self.updatedAt = updatedAt
        self.hasAccessibilityPermission = hasAccessibilityPermission
        self.obstacles = obstacles
        self.globalObstacles = globalObstacles
        self.obstaclesByScreen = obstaclesByScreen
    }
}

public struct DesktopScreenSliceInfo: Codable, Equatable, Sendable {
    public let screenKey: String
    public let isPrimary: Bool
    public let offsetX: Double
    public let offsetY: Double
    public let width: Double
    public let height: Double

    public init(
        screenKey: String,
        isPrimary: Bool,
        offsetX: Double,
        offsetY: Double,
        width: Double,
        height: Double
    ) {
        self.screenKey = screenKey
        self.isPrimary = isPrimary
        self.offsetX = offsetX
        self.offsetY = offsetY
        self.width = width
        self.height = height
    }
}

public struct DesktopViewportSlicePayload: Codable, Equatable, Sendable {
    public let screenKey: String
    public let isPrimary: Bool
    public let screenCount: Int
    public let fullWidth: Double
    public let fullHeight: Double
    public let offsetX: Double
    public let offsetY: Double
    public let width: Double
    public let height: Double
    public let allScreens: [DesktopScreenSliceInfo]?

    public init(
        screenKey: String,
        isPrimary: Bool,
        screenCount: Int,
        fullWidth: Double,
        fullHeight: Double,
        offsetX: Double,
        offsetY: Double,
        width: Double,
        height: Double,
        allScreens: [DesktopScreenSliceInfo]? = nil
    ) {
        self.screenKey = screenKey
        self.isPrimary = isPrimary
        self.screenCount = screenCount
        self.fullWidth = fullWidth
        self.fullHeight = fullHeight
        self.offsetX = offsetX
        self.offsetY = offsetY
        self.width = width
        self.height = height
        self.allScreens = allScreens
    }
}

public struct SyncedAnimalPose: Codable, Equatable, Sendable {
    public let x: Double
    public let y: Double?
    public let z: Double
    public let yaw: Double
    public let activity: String
    public let gaitPhase: Double
    public let targetX: Double?
    public let targetY: Double?
    public let targetZ: Double?
    public let perchId: String?

    public init(
        x: Double,
        y: Double? = nil,
        z: Double,
        yaw: Double,
        activity: String,
        gaitPhase: Double,
        targetX: Double? = nil,
        targetY: Double? = nil,
        targetZ: Double? = nil,
        perchId: String? = nil
    ) {
        self.x = x
        self.y = y
        self.z = z
        self.yaw = yaw
        self.activity = activity
        self.gaitPhase = gaitPhase
        self.targetX = targetX
        self.targetY = targetY
        self.targetZ = targetZ
        self.perchId = perchId
    }
}

public struct EcosystemSyncSnapshot: Codable, Equatable, Sendable {
    public let elapsed: Double
    public let worldDay: Double
    public let windPhase: Double
    public let snowDepth: Double
    public let pondWaterDelta: Double
    public let pondOverflow: Double
    public let fox: SyncedAnimalPose
    public let deer: SyncedAnimalPose
    public let rabbits: [SyncedAnimalPose]
    public let sparrows: [SyncedAnimalPose]
    public let owls: [SyncedAnimalPose]
    public let hedgehogs: [SyncedAnimalPose]

    public init(
        elapsed: Double,
        worldDay: Double,
        windPhase: Double,
        snowDepth: Double,
        pondWaterDelta: Double,
        pondOverflow: Double,
        fox: SyncedAnimalPose,
        deer: SyncedAnimalPose,
        rabbits: [SyncedAnimalPose],
        sparrows: [SyncedAnimalPose],
        owls: [SyncedAnimalPose],
        hedgehogs: [SyncedAnimalPose]
    ) {
        self.elapsed = elapsed
        self.worldDay = worldDay
        self.windPhase = windPhase
        self.snowDepth = snowDepth
        self.pondWaterDelta = pondWaterDelta
        self.pondOverflow = pondOverflow
        self.fox = fox
        self.deer = deer
        self.rabbits = rabbits
        self.sparrows = sparrows
        self.owls = owls
        self.hedgehogs = hedgehogs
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

public enum HostToWebMessage: Equatable, Sendable {
    case desktopObstacles(DesktopObstaclesPayload)
    case desktopEnv(DesktopEnvPayload)
    case desktopSettings(DesktopSettingsPayload)
    case desktopViewport(DesktopViewportSlicePayload)
    case ecosystemSync(EcosystemSyncSnapshot)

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
        case .desktopSettings(let payload):
            data = try encoder.encode(Envelope(type: "desktop-settings", payload: payload.clamped()))
        case .desktopViewport(let payload):
            data = try encoder.encode(Envelope(type: "desktop-viewport", payload: payload))
        case .ecosystemSync(let payload):
            data = try encoder.encode(Envelope(type: "ecosystem-sync", payload: payload))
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

public struct ReadyRequest: Codable, Equatable, Sendable {
    public let surface: DeskLiveSurface?

    public init(surface: DeskLiveSurface? = nil) {
        self.surface = surface
    }
}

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

    public init(
        writeEnvFiles: Bool? = nil,
        syncLaunchctl: Bool? = nil
    ) {
        self.writeEnvFiles = writeEnvFiles
        self.syncLaunchctl = syncLaunchctl
    }
}

public enum WebToHostMessage: Equatable, Sendable {
    case ready(ReadyRequest)
    case updateSettings(DesktopSettingsPatch)
    case requestRefreshLocation
    case selectLocation(SelectLocationRequest)
    case resetAutoLocation
    case updateEnvSync(UpdateEnvSyncRequest)
    case openPermissionSettings(PermissionSettingsKind)
    case openEnvFolder
    case quitApp
    case ecosystemSync(EcosystemSyncSnapshot)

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
            let surface = (payload?["surface"] as? String).flatMap(DeskLiveSurface.init(rawValue:))
            return .ready(ReadyRequest(surface: surface))

        case "update-settings":
            guard let payload else { return nil }
            let patch = DesktopSettingsPatch.parse(dictionary: payload)
            return .updateSettings(patch)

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

        case "reset-auto-location":
            return .resetAutoLocation

        case "update-env-sync":
            let writeEnvFiles = boolValue(payload?["writeEnvFiles"])
            let syncLaunchctl = boolValue(payload?["syncLaunchctl"])
            return .updateEnvSync(UpdateEnvSyncRequest(
                writeEnvFiles: writeEnvFiles,
                syncLaunchctl: syncLaunchctl
            ))

        case "open-permission-settings":
            guard let kindRaw = payload?["kind"] as? String,
                  let kind = PermissionSettingsKind(rawValue: kindRaw) else {
                return nil
            }
            return .openPermissionSettings(kind)

        case "open-env-folder":
            return .openEnvFolder

        case "quit-app":
            return .quitApp

        case "ecosystem-sync":
            guard let payload,
                  JSONSerialization.isValidJSONObject(payload),
                  let data = try? JSONSerialization.data(withJSONObject: payload),
                  let snapshot = try? JSONDecoder().decode(EcosystemSyncSnapshot.self, from: data) else {
                return nil
            }
            return .ecosystemSync(snapshot)

        default:
            return nil
        }
    }

    private static func doubleValue(_ value: Any?) -> Double? {
        if let d = value as? Double { return d }
        if let i = value as? Int { return Double(i) }
        if let n = value as? NSNumber {
            if CFGetTypeID(n) == CFBooleanGetTypeID() {
                return nil
            }
            return n.doubleValue
        }
        if let s = value as? String { return Double(s) }
        return nil
    }

    private static func boolValue(_ value: Any?) -> Bool? {
        if let b = value as? Bool { return b }
        if let n = value as? NSNumber {
            if CFGetTypeID(n) == CFBooleanGetTypeID() {
                return n.boolValue
            }
        }
        return nil
    }
}
