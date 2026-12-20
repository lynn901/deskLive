import Foundation

public enum DeskLiveWeatherCategory: String, Codable, Sendable, CaseIterable {
    case sunny
    case cloudy
    case rain
    case snow
    case fog
}

public enum DeskLiveSeason: String, Codable, Sendable, CaseIterable {
    case spring
    case summer
    case autumn
    case winter
}

public enum DeskLiveTerrainPreset: String, Codable, Sendable, CaseIterable {
    case valley
    case highland
    case plains
}

public enum DeskLiveEnvKeys {
    public static let location = "DESKLIVE_LOCATION"
    public static let region = "DESKLIVE_REGION"
    public static let lat = "DESKLIVE_LAT"
    public static let lon = "DESKLIVE_LON"
    public static let elevationM = "DESKLIVE_ELEVATION_M"
    public static let timezone = "DESKLIVE_TIMEZONE"
    public static let weather = "DESKLIVE_WEATHER"
    public static let weatherCode = "DESKLIVE_WEATHER_CODE"
    public static let tempC = "DESKLIVE_TEMP_C"
    public static let cloudPct = "DESKLIVE_CLOUD_PCT"
    public static let precipMm = "DESKLIVE_PRECIP_MM"
    public static let windKmh = "DESKLIVE_WIND_KMH"
    public static let windDirDeg = "DESKLIVE_WIND_DIR_DEG"
    public static let isDay = "DESKLIVE_IS_DAY"
    public static let season = "DESKLIVE_SEASON"
    public static let moonPhase = "DESKLIVE_MOON_PHASE"
    public static let terrainPreset = "DESKLIVE_TERRAIN_PRESET"

    /// Canonical ordered list of all 17 contract environment variables.
    public static let allKeys: [String] = [
        location,
        region,
        lat,
        lon,
        elevationM,
        timezone,
        weather,
        weatherCode,
        tempC,
        cloudPct,
        precipMm,
        windKmh,
        windDirDeg,
        isDay,
        season,
        moonPhase,
        terrainPreset
    ]
}

public enum EnvironmentEngine {
    private static let synodicMonthDays: Double = 29.530588853
    // Reference astronomical New Moon: 2000-01-06 18:14:00 UTC
    private static let newMoonEpochSeconds: TimeInterval = 947_182_440.0
    private static let posixLocale = Locale(identifier: "en_US_POSIX")

    /// Maps WMO weather code + precipitation/cloud measurements into the 5 DeskLive weather categories,
    /// matching the web engine's `mapWmoWeatherToForest` rules.
    public static func mapWmoWeatherCategory(_ weather: WeatherSnapshot) -> DeskLiveWeatherCategory {
        let code = weather.weatherCode
        let cloud = clamp(weather.cloudCoverPct, 0, 100)
        let rainMm = max(0, weather.rainMm)
        let snowCm = max(0, weather.snowfallCm)
        let precipMm = max(0, weather.precipitationMm)
        let tempC = weather.temperatureC

        let isFogCode = code == 45 || code == 48
        let isSnowCode = [71, 73, 75, 77, 85, 86].contains(code)
        let isDrizzleCode = [51, 53, 55, 56, 57].contains(code)
        let isRainCode = [61, 63, 65, 66, 67, 80, 81, 82].contains(code)
        let isStormCode = [95, 96, 99].contains(code)

        if isSnowCode || snowCm > 0.05 || (tempC <= 0.3 && precipMm > 0.15 && !isRainCode) {
            return .snow
        }
        if isStormCode || isRainCode || isDrizzleCode || rainMm > 0.05 || precipMm > 0.15 {
            return .rain
        }
        if isFogCode {
            return .fog
        }
        if code == 3 || code == 2 || cloud >= 52 {
            return .cloudy
        }
        return .sunny
    }

    /// Computes meteorological/solar season taking Northern vs Southern Hemisphere into account.
    public static func computeSeason(
        date: Date,
        latitude: Double,
        utcOffsetSeconds: Int
    ) -> DeskLiveSeason {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: utcOffsetSeconds) ?? TimeZone(secondsFromGMT: 0)!
        let month = calendar.component(.month, from: date)

        let northernSeason: DeskLiveSeason
        switch month {
        case 3, 4, 5:
            northernSeason = .spring
        case 6, 7, 8:
            northernSeason = .summer
        case 9, 10, 11:
            northernSeason = .autumn
        default:
            northernSeason = .winter
        }

        guard latitude < 0 else {
            return northernSeason
        }

        switch northernSeason {
        case .spring: return .autumn
        case .summer: return .winter
        case .autumn: return .spring
        case .winter: return .summer
        }
    }

    /// Computes astronomical synodic lunar phase in `[0.0, 1.0)`:
    /// `0.00` = New Moon, `0.25` = First Quarter, `0.50` = Full Moon, `0.75` = Last Quarter.
    public static func computeLunarPhase(date: Date) -> Double {
        let daysSinceRef = (date.timeIntervalSince1970 - newMoonEpochSeconds) / 86_400.0
        let cycles = daysSinceRef / synodicMonthDays
        let frac = cycles.truncatingRemainder(dividingBy: 1.0)
        let normalized = frac < 0 ? frac + 1.0 : frac
        return clamp(normalized, 0.0, 0.9999)
    }

    /// Computes solar altitude in degrees using simplified NOAA solar position equations.
    public static func computeSolarAltitudeDegrees(
        date: Date,
        latitude: Double,
        longitude: Double
    ) -> Double {
        let safeLat = clamp(latitude, -89.5, 89.5)
        let safeLon = clamp(longitude, -180.0, 180.0)

        var utcCal = Calendar(identifier: .gregorian)
        utcCal.timeZone = TimeZone(secondsFromGMT: 0)!
        let comps = utcCal.dateComponents([.year, .hour, .minute, .second], from: date)
        let year = comps.year ?? 2025
        let yearStart = utcCal.date(from: DateComponents(year: year, month: 1, day: 1)) ?? date
        let utcDoy = date.timeIntervalSince(yearStart) / 86_400.0
        let gamma = (2.0 * Double.pi * utcDoy) / 365.0

        let eqTimeMin = 229.18 * (
            0.000075
            + 0.001868 * cos(gamma)
            - 0.032077 * sin(gamma)
            - 0.014615 * cos(2 * gamma)
            - 0.040849 * sin(2 * gamma)
        )

        let declRad =
            0.006918
            - 0.399912 * cos(gamma)
            + 0.070257 * sin(gamma)
            - 0.006758 * cos(2 * gamma)
            + 0.000907 * sin(2 * gamma)
            - 0.002697 * cos(3 * gamma)
            + 0.00148 * sin(3 * gamma)

        let utcMinutes = Double(comps.hour ?? 0) * 60.0
            + Double(comps.minute ?? 0)
            + Double(comps.second ?? 0) / 60.0
        let rawTrueSolar = (utcMinutes + eqTimeMin + 4.0 * safeLon).truncatingRemainder(dividingBy: 1440.0)
        let trueSolarMinutes = rawTrueSolar < 0 ? rawTrueSolar + 1440.0 : rawTrueSolar
        let hourAngleRad = ((trueSolarMinutes / 4.0) - 180.0) * Double.pi / 180.0
        let latRad = safeLat * Double.pi / 180.0

        let sinAlt = sin(latRad) * sin(declRad) + cos(latRad) * cos(declRad) * cos(hourAngleRad)
        return asin(clamp(sinAlt, -1.0, 1.0)) * 180.0 / Double.pi
    }

    public static func computeIsDay(
        date: Date,
        latitude: Double,
        longitude: Double,
        apiIsDay: Bool?
    ) -> Bool {
        if let apiIsDay {
            return apiIsDay
        }
        return computeSolarAltitudeDegrees(date: date, latitude: latitude, longitude: longitude) > -1.5
    }

    /// Recommends a 3D terrain preset from geographic elevation and latitude.
    public static func recommendTerrainPreset(
        latitude: Double,
        longitude _: Double = 0,
        elevationM: Double?
    ) -> DeskLiveTerrainPreset {
        if let elev = elevationM, elev.isFinite {
            if elev >= 650.0 {
                return .highland
            }
            if elev <= 80.0 && abs(latitude) < 58.0 {
                return .plains
            }
            return .valley
        }
        if abs(latitude) >= 60.0 {
            return .highland
        }
        return .valley
    }

    /// Builds the full dictionary of 17 standard `DESKLIVE_*` environment variables.
    public static func buildEnvVariables(
        locationName: String,
        regionLabel: String?,
        latitude: Double,
        longitude: Double,
        elevationM: Double?,
        utcOffsetSeconds: Int,
        timezone: String?,
        weather: WeatherSnapshot,
        observedAt: Date = Date()
    ) -> [String: String] {
        let category = mapWmoWeatherCategory(weather)
        let season = computeSeason(date: observedAt, latitude: latitude, utcOffsetSeconds: utcOffsetSeconds)
        let moonPhase = computeLunarPhase(date: observedAt)
        let isDay = computeIsDay(
            date: observedAt,
            latitude: latitude,
            longitude: longitude,
            apiIsDay: weather.isDay
        )
        let terrain = recommendTerrainPreset(
            latitude: latitude,
            longitude: longitude,
            elevationM: elevationM
        )

        let cleanTimezone: String
        if let tz = timezone?.trimmingCharacters(in: .whitespacesAndNewlines), !tz.isEmpty {
            cleanTimezone = tz
        } else {
            cleanTimezone = formatUtcOffset(utcOffsetSeconds)
        }

        let elevationString: String
        if let elev = elevationM, elev.isFinite {
            elevationString = formatNumber(elev, decimals: 1)
        } else {
            elevationString = ""
        }

        let normalizedWindDir = ((weather.windDirectionFromDeg.truncatingRemainder(dividingBy: 360.0)) + 360.0)
            .truncatingRemainder(dividingBy: 360.0)

        return [
            DeskLiveEnvKeys.location: sanitizeEnvValue(locationName),
            DeskLiveEnvKeys.region: sanitizeEnvValue(regionLabel ?? ""),
            DeskLiveEnvKeys.lat: formatNumber(latitude, decimals: 4),
            DeskLiveEnvKeys.lon: formatNumber(longitude, decimals: 4),
            DeskLiveEnvKeys.elevationM: elevationString,
            DeskLiveEnvKeys.timezone: sanitizeEnvValue(cleanTimezone),
            DeskLiveEnvKeys.weather: category.rawValue,
            DeskLiveEnvKeys.weatherCode: String(weather.weatherCode),
            DeskLiveEnvKeys.tempC: formatNumber(weather.temperatureC, decimals: 1),
            DeskLiveEnvKeys.cloudPct: formatNumber(clamp(weather.cloudCoverPct, 0, 100), decimals: 0),
            DeskLiveEnvKeys.precipMm: formatNumber(max(0, weather.precipitationMm), decimals: 2),
            DeskLiveEnvKeys.windKmh: formatNumber(max(0, weather.windSpeedKmh), decimals: 1),
            DeskLiveEnvKeys.windDirDeg: formatNumber(normalizedWindDir, decimals: 0),
            DeskLiveEnvKeys.isDay: isDay ? "1" : "0",
            DeskLiveEnvKeys.season: season.rawValue,
            DeskLiveEnvKeys.moonPhase: formatNumber(moonPhase, decimals: 2),
            DeskLiveEnvKeys.terrainPreset: terrain.rawValue
        ]
    }

    public static func formatUtcOffset(_ seconds: Int) -> String {
        let sign = seconds >= 0 ? "+" : "-"
        let absSec = abs(seconds)
        let hours = absSec / 3600
        let mins = (absSec % 3600) / 60
        return String(format: "UTC%@%02d:%02d", locale: posixLocale, sign, hours, mins)
    }

    private static func formatNumber(_ value: Double, decimals: Int) -> String {
        let safe = value.isFinite ? value : 0.0
        return String(format: "%.\(decimals)f", locale: posixLocale, safe)
    }

    private static func sanitizeEnvValue(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\0", with: "")
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func clamp(_ val: Double, _ minVal: Double, _ maxVal: Double) -> Double {
        max(minVal, min(maxVal, val))
    }
}
