import Foundation
import XCTest
@testable import DeskLiveCore

final class DeskLiveCoreTests: XCTestCase {

    // MARK: - Coordinate Normalization & Screen Transforms

    func testNormalizeQuartzRectAndClipping() {
        let screen = ScreenRect(x: 0, y: 0, width: 1600, height: 1000)

        // Normal rect inside primary screen
        let icon = ScreenRect(x: 1440, y: 100, width: 80, height: 100)
        let norm = ObstacleGeometry.normalizeQuartzRect(icon, in: screen)
        XCTAssertNotNil(norm)
        XCTAssertEqual(norm!.x, 0.9, accuracy: 0.0001)
        XCTAssertEqual(norm!.y, 0.1, accuracy: 0.0001)
        XCTAssertEqual(norm!.width, 0.05, accuracy: 0.0001)
        XCTAssertEqual(norm!.height, 0.1, accuracy: 0.0001)

        // Partially off-screen rect clips cleanly to [0, 1]
        let partial = ScreenRect(x: -50, y: 950, width: 150, height: 100)
        let normPartial = ObstacleGeometry.normalizeQuartzRect(partial, in: screen)
        XCTAssertNotNil(normPartial)
        XCTAssertEqual(normPartial!.x, 0.0, accuracy: 0.0001)
        XCTAssertEqual(normPartial!.y, 0.95, accuracy: 0.0001)
        XCTAssertEqual(normPartial!.width, 0.0625, accuracy: 0.0001)
        XCTAssertEqual(normPartial!.height, 0.05, accuracy: 0.0001)

        // Completely outside screen returns nil
        let outside = ScreenRect(x: 1800, y: 100, width: 80, height: 80)
        XCTAssertNil(ObstacleGeometry.normalizeQuartzRect(outside, in: screen))

        // Invalid NaN / zero area returns nil
        let invalid = ScreenRect(x: .nan, y: 10, width: 50, height: 50)
        XCTAssertNil(ObstacleGeometry.normalizeQuartzRect(invalid, in: screen))
    }

    func testNormalizeCocoaRectConvertsBottomOriginToTopOrigin() {
        let screen = ScreenRect(x: 0, y: 0, width: 1000, height: 800)

        // MenuBar in Cocoa sits at top: y=772, height=28 -> normalized y=0.0, height=0.035
        let menuBar = ScreenRect(x: 0, y: 772, width: 1000, height: 28)
        let normTop = ObstacleGeometry.normalizeCocoaRect(menuBar, in: screen)
        XCTAssertNotNil(normTop)
        XCTAssertEqual(normTop!.x, 0.0, accuracy: 0.0001)
        XCTAssertEqual(normTop!.y, 0.0, accuracy: 0.0001)
        XCTAssertEqual(normTop!.width, 1.0, accuracy: 0.0001)
        XCTAssertEqual(normTop!.height, 0.035, accuracy: 0.0001)

        // Dock in Cocoa sits at bottom: y=0, height=80 -> normalized y=0.9, height=0.1
        let dock = ScreenRect(x: 0, y: 0, width: 1000, height: 80)
        let normBottom = ObstacleGeometry.normalizeCocoaRect(dock, in: screen)
        XCTAssertNotNil(normBottom)
        XCTAssertEqual(normBottom!.y, 0.9, accuracy: 0.0001)
        XCTAssertEqual(normBottom!.height, 0.1, accuracy: 0.0001)
    }

    func testCocoaScreenToQuartzRectSecondaryDisplay() {
        // Primary display: 1920x1080 at (0,0)
        // Secondary display above primary in Cocoa: (0, 1080, 1920, 1080) -> Quartz y = 1080 - (1080 + 1080) = -1080
        let upperCocoa = ScreenRect(x: 0, y: 1080, width: 1920, height: 1080)
        let upperQuartz = ObstacleGeometry.cocoaScreenToQuartzRect(upperCocoa, primaryScreenHeight: 1080)
        XCTAssertEqual(upperQuartz.x, 0)
        XCTAssertEqual(upperQuartz.y, -1080)
        XCTAssertEqual(upperQuartz.width, 1920)
        XCTAssertEqual(upperQuartz.height, 1080)
    }

    func testExtractSystemChromeObstacles() {
        let frame = ScreenRect(x: 0, y: 0, width: 1728, height: 1117)
        // Top menubar 37pt, bottom dock 70pt
        let visible = ScreenRect(x: 0, y: 70, width: 1728, height: 1117 - 37 - 70)
        let chrome = ObstacleGeometry.extractSystemChromeObstacles(screenFrame: frame, visibleFrame: visible)

        XCTAssertEqual(chrome.count, 2)
        let menubar = chrome.first { $0.kind == .menubar }
        let dock = chrome.first { $0.kind == .dock }
        XCTAssertNotNil(menubar)
        XCTAssertNotNil(dock)
        XCTAssertEqual(menubar!.y, 0.0, accuracy: 0.0001)
        XCTAssertEqual(menubar!.height, 37.0 / 1117.0, accuracy: 0.001)
        XCTAssertEqual(dock!.y + dock!.height, 1.0, accuracy: 0.001)
        XCTAssertEqual(dock!.height, 70.0 / 1117.0, accuracy: 0.001)
    }

    // MARK: - Fallback Icon Estimation, Filtering & Merging

    func testEstimateDesktopIconObstaclesSkipsHiddenAndOrdersTopRight() {
        let items: [DesktopDirectoryItem] = [
            DesktopDirectoryItem(name: ".DS_Store", isDirectory: false),
            DesktopDirectoryItem(name: ".localized", isDirectory: false),
            DesktopDirectoryItem(name: "Projects", isDirectory: true),
            DesktopDirectoryItem(name: "Notes.md", isDirectory: false)
        ]

        let estimated = ObstacleGeometry.estimateDesktopIconObstacles(
            items: items,
            screenWidth: 1600,
            screenHeight: 1000,
            menuBarHeight: 30,
            dockBottomInset: 70
        )

        XCTAssertEqual(estimated.count, 2)
        // Alphabetical order: Notes.md (row 0), Projects (row 1)
        XCTAssertEqual(estimated[0].kind, .file)
        XCTAssertEqual(estimated[0].label, "Notes.md")
        XCTAssertEqual(estimated[1].kind, .folder)
        XCTAssertEqual(estimated[1].label, "Projects")

        // Both sit on the right side of the screen, second below first
        XCTAssertGreaterThan(estimated[0].x, 0.85)
        XCTAssertEqual(estimated[0].x, estimated[1].x, accuracy: 0.0001)
        XCTAssertLessThan(estimated[0].y, estimated[1].y)
    }

    func testFilterAndMergeObstaclesRemovesBackdropsAndDuplicates() {
        let raw: [DesktopObstacle] = [
            // Full-screen wallpaper noise -> must be dropped
            DesktopObstacle(id: "bg", kind: .window, label: "Wallpaper", x: 0, y: 0, width: 1.0, height: 1.0),
            // Duplicate AXIcon & nested AXImage -> must merge into 1, preferring labeled item
            DesktopObstacle(id: "icon-1", kind: .file, label: nil, x: 0.85, y: 0.10, width: 0.06, height: 0.09),
            DesktopObstacle(id: "icon-1-dup", kind: .file, label: "Report.pdf", x: 0.851, y: 0.101, width: 0.059, height: 0.089),
            // NaN obstacle -> must be dropped
            DesktopObstacle(id: "bad", kind: .widget, label: "Broken", x: .nan, y: 0.2, width: 0.1, height: 0.1),
            // MenuBar (wide but thin) -> must be preserved
            DesktopObstacle(id: "mb", kind: .menubar, label: "Menu Bar", x: 0, y: 0, width: 1.0, height: 0.03)
        ]

        let merged = ObstacleGeometry.filterAndMergeObstacles(raw)
        XCTAssertEqual(merged.count, 2)
        XCTAssertEqual(merged[0].kind, .menubar)
        XCTAssertEqual(merged[1].kind, .file)
        XCTAssertEqual(merged[1].label, "Report.pdf")
    }

    func testObstaclesSignificantlyChanged() {
        let a = [DesktopObstacle(id: "1", kind: .widget, label: "Clock", x: 0.1, y: 0.1, width: 0.2, height: 0.2)]
        let jittered = [DesktopObstacle(id: "1", kind: .widget, label: "Clock", x: 0.101, y: 0.101, width: 0.2, height: 0.2)]
        let moved = [DesktopObstacle(id: "1", kind: .widget, label: "Clock", x: 0.25, y: 0.1, width: 0.2, height: 0.2)]

        XCTAssertFalse(ObstacleGeometry.obstaclesSignificantlyChanged(previous: a, current: jittered, epsilon: 0.003))
        XCTAssertTrue(ObstacleGeometry.obstaclesSignificantlyChanged(previous: a, current: moved, epsilon: 0.003))
    }

    func testIsDesktopWidgetWindowFiltersSelfAndWallpaper() {
        let screen = ScreenRect(x: 0, y: 0, width: 1728, height: 1117)
        let widgetBounds = ScreenRect(x: 40, y: 60, width: 320, height: 170)

        // Genuine macOS NotificationCenter desktop widget -> true
        XCTAssertTrue(ObstacleGeometry.isDesktopWidgetWindow(
            ownerName: "NotificationCenter",
            windowName: "Weather Widget",
            ownerPID: 555,
            currentPID: 999,
            windowNumber: 1234,
            ownWindowNumbers: [8888],
            layer: -2147483623,
            alpha: 1.0,
            bounds: widgetBounds,
            screenQuartzFrame: screen
        ))

        // Own app window (same PID) -> false
        XCTAssertFalse(ObstacleGeometry.isDesktopWidgetWindow(
            ownerName: "DeskLiveApp",
            windowName: "",
            ownerPID: 999,
            currentPID: 999,
            windowNumber: 8888,
            ownWindowNumbers: [8888],
            layer: -2147483624,
            alpha: 1.0,
            bounds: widgetBounds,
            screenQuartzFrame: screen
        ))

        // Fullscreen Wallpaper -> false
        XCTAssertFalse(ObstacleGeometry.isDesktopWidgetWindow(
            ownerName: "WallpaperImageExtension",
            windowName: "Wallpaper",
            ownerPID: 321,
            currentPID: 999,
            windowNumber: 4321,
            ownWindowNumbers: [8888],
            layer: -2147483625,
            alpha: 1.0,
            bounds: screen,
            screenQuartzFrame: screen
        ))
    }

    // MARK: - WMO Weather Mapping, Seasons, Lunar Phase & Terrain

    func testWmoWeatherCategoryMapping() {
        let sunny = WeatherSnapshot(weatherCode: 0, temperatureC: 24, cloudCoverPct: 10, precipitationMm: 0, rainMm: 0, snowfallCm: 0, windSpeedKmh: 6, windDirectionFromDeg: 180, isDay: true)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(sunny), .sunny)

        let cloudy = WeatherSnapshot(weatherCode: 3, temperatureC: 19, cloudCoverPct: 88, precipitationMm: 0, rainMm: 0, snowfallCm: 0, windSpeedKmh: 12, windDirectionFromDeg: 90, isDay: true)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(cloudy), .cloudy)

        let fog = WeatherSnapshot(weatherCode: 45, temperatureC: 11, cloudCoverPct: 40, precipitationMm: 0, rainMm: 0, snowfallCm: 0, windSpeedKmh: 4, windDirectionFromDeg: 45, isDay: true)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(fog), .fog)

        let rain = WeatherSnapshot(weatherCode: 63, temperatureC: 14, cloudCoverPct: 92, precipitationMm: 3.5, rainMm: 3.5, snowfallCm: 0, windSpeedKmh: 18, windDirectionFromDeg: 220, isDay: true)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(rain), .rain)

        let storm = WeatherSnapshot(weatherCode: 95, temperatureC: 22, cloudCoverPct: 95, precipitationMm: 12.0, rainMm: 12.0, snowfallCm: 0, windSpeedKmh: 38, windDirectionFromDeg: 270, isDay: false)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(storm), .rain)

        let snow = WeatherSnapshot(weatherCode: 73, temperatureC: -3, cloudCoverPct: 85, precipitationMm: 1.2, rainMm: 0, snowfallCm: 1.5, windSpeedKmh: 15, windDirectionFromDeg: 0, isDay: true)
        XCTAssertEqual(EnvironmentEngine.mapWmoWeatherCategory(snow), .snow)
    }

    func testSeasonNorthernAndSouthernHemisphere() {
        let iso = ISO8601DateFormatter()
        let julyDate = iso.date(from: "2026-07-15T12:00:00Z")!
        let janDate = iso.date(from: "2026-01-15T12:00:00Z")!

        // Beijing (Northern Hemisphere): July = summer, Jan = winter
        XCTAssertEqual(EnvironmentEngine.computeSeason(date: julyDate, latitude: 39.9, utcOffsetSeconds: 28800), .summer)
        XCTAssertEqual(EnvironmentEngine.computeSeason(date: janDate, latitude: 39.9, utcOffsetSeconds: 28800), .winter)

        // Sydney (Southern Hemisphere): July = winter, Jan = summer
        XCTAssertEqual(EnvironmentEngine.computeSeason(date: julyDate, latitude: -33.86, utcOffsetSeconds: 36000), .winter)
        XCTAssertEqual(EnvironmentEngine.computeSeason(date: janDate, latitude: -33.86, utcOffsetSeconds: 36000), .summer)
    }

    func testTerrainPresetRecommendation() {
        XCTAssertEqual(EnvironmentEngine.recommendTerrainPreset(latitude: 29.65, elevationM: 3650), .highland) // Lhasa
        XCTAssertEqual(EnvironmentEngine.recommendTerrainPreset(latitude: 31.23, elevationM: 12), .plains)     // Shanghai
        XCTAssertEqual(EnvironmentEngine.recommendTerrainPreset(latitude: 30.65, elevationM: 500), .valley)    // Chengdu
        XCTAssertEqual(EnvironmentEngine.recommendTerrainPreset(latitude: 64.14, elevationM: nil), .highland)  // Reykjavik fallback
    }

    func testBuildEnvVariablesContainsAll17ContractKeys() {
        let weather = WeatherSnapshot(
            weatherCode: 61,
            temperatureC: 16.4,
            cloudCoverPct: 75,
            precipitationMm: 1.25,
            rainMm: 1.25,
            snowfallCm: 0,
            windSpeedKmh: 14.3,
            windDirectionFromDeg: 215,
            isDay: true
        )
        let vars = EnvironmentEngine.buildEnvVariables(
            locationName: "杭州",
            regionLabel: "中国",
            latitude: 30.2741,
            longitude: 120.1551,
            elevationM: 19.0,
            utcOffsetSeconds: 28800,
            timezone: "Asia/Shanghai",
            weather: weather,
            observedAt: ISO8601DateFormatter().date(from: "2026-04-12T04:00:00Z")!
        )

        XCTAssertEqual(DeskLiveEnvKeys.allKeys.count, 17)
        for key in DeskLiveEnvKeys.allKeys {
            XCTAssertNotNil(vars[key], "Missing required key: \(key)")
        }

        XCTAssertEqual(vars["DESKLIVE_LOCATION"], "杭州")
        XCTAssertEqual(vars["DESKLIVE_REGION"], "中国")
        XCTAssertEqual(vars["DESKLIVE_LAT"], "30.2741")
        XCTAssertEqual(vars["DESKLIVE_LON"], "120.1551")
        XCTAssertEqual(vars["DESKLIVE_ELEVATION_M"], "19.0")
        XCTAssertEqual(vars["DESKLIVE_TIMEZONE"], "Asia/Shanghai")
        XCTAssertEqual(vars["DESKLIVE_WEATHER"], "rain")
        XCTAssertEqual(vars["DESKLIVE_WEATHER_CODE"], "61")
        XCTAssertEqual(vars["DESKLIVE_TEMP_C"], "16.4")
        XCTAssertEqual(vars["DESKLIVE_CLOUD_PCT"], "75")
        XCTAssertEqual(vars["DESKLIVE_PRECIP_MM"], "1.25")
        XCTAssertEqual(vars["DESKLIVE_WIND_KMH"], "14.3")
        XCTAssertEqual(vars["DESKLIVE_WIND_DIR_DEG"], "215")
        XCTAssertEqual(vars["DESKLIVE_IS_DAY"], "1")
        XCTAssertEqual(vars["DESKLIVE_SEASON"], "spring")
        XCTAssertEqual(vars["DESKLIVE_TERRAIN_PRESET"], "plains")

        if let moonStr = vars["DESKLIVE_MOON_PHASE"], let moon = Double(moonStr) {
            XCTAssertGreaterThanOrEqual(moon, 0.0)
            XCTAssertLessThanOrEqual(moon, 1.0)
        } else {
            XCTFail("DESKLIVE_MOON_PHASE should be parseable Double")
        }
    }

    // MARK: - Shell Escaping & Env File Serialization

    func testShellQuotePOSIXPreventsCommandInjection() {
        let hostile = "O'Brien $(rm -rf /) `whoami`; echo \"hi\"\nline2\0"
        let quoted = EnvFileSerializer.shellQuotePOSIX(hostile)

        // Must be single-quoted, with internal single quote safely escaped as '\''
        XCTAssertTrue(quoted.hasPrefix("'"))
        XCTAssertTrue(quoted.hasSuffix("'"))
        XCTAssertTrue(quoted.contains("'\\''"))
        XCTAssertFalse(quoted.contains("\n"))
        XCTAssertFalse(quoted.contains("\0"))
        XCTAssertEqual(quoted, "'O'\\''Brien $(rm -rf /) `whoami`; echo \"hi\" line2'")
    }

    func testWriteEnvFilesProducesValidShellAndJSON() throws {
        let tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("desklive-test-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: tempDir) }

        let envVars: [String: String] = [
            "DESKLIVE_LOCATION": "San Francisco's Bay $(id)",
            "DESKLIVE_WEATHER": "fog",
            "DESKLIVE_TEMP_C": "13.5",
            "bad-key;rm": "should-be-ignored"
        ]
        let metadata = EnvFileMetadata(
            locationName: "San Francisco",
            regionLabel: "United States",
            latitude: 37.7749,
            longitude: -122.4194,
            elevationM: 16,
            timezone: "America/Los_Angeles",
            source: .gps,
            generatedAt: "2026-04-12T04:00:00Z"
        )

        let (shURL, jsonURL) = try EnvFileSerializer.writeEnvFiles(
            envVars: envVars,
            metadata: metadata,
            directoryURL: tempDir
        )

        let shText = try String(contentsOf: shURL, encoding: .utf8)
        XCTAssertTrue(shText.contains("export DESKLIVE_LOCATION='San Francisco'\\''s Bay $(id)'"))
        XCTAssertTrue(shText.contains("export DESKLIVE_WEATHER='fog'"))
        XCTAssertFalse(shText.contains("bad-key"))

        let jsonData = try Data(contentsOf: jsonURL)
        let decoded = try JSONDecoder().decode(EnvFileJSONDocument.self, from: jsonData)
        XCTAssertEqual(decoded.metadata.locationName, "San Francisco")
        XCTAssertEqual(decoded.envVars["DESKLIVE_WEATHER"], "fog")
        XCTAssertNil(decoded.envVars["bad-key;rm"])
    }

    // MARK: - DesktopSettings Clamping, JSON & UserDefaults Store

    func testDesktopSettingsDefaultsAndClamping() {
        let defaults = DesktopSettingsPayload.default
        XCTAssertEqual(defaults.cameraPitchDeg, 62.0, accuracy: 0.0001)
        XCTAssertEqual(defaults.cameraYawDeg, 0.0, accuracy: 0.0001)
        XCTAssertEqual(defaults.cameraZoom, 1.0, accuracy: 0.0001)
        XCTAssertEqual(defaults.terrainPreset, .valley)
        XCTAssertTrue(defaults.autoTerrainPreset)
        XCTAssertEqual(defaults.worldAreaScale, 1.0, accuracy: 0.0001)
        XCTAssertTrue(defaults.avoidanceEnabled)
        XCTAssertFalse(defaults.debugOverlay)
        XCTAssertFalse(defaults.audioEnabled)
        XCTAssertEqual(defaults.audioVolume, 0.72, accuracy: 0.0001)

        // Clamp below lower bounds
        let low = DesktopSettingsPayload(
            cameraPitchDeg: 5,
            cameraYawDeg: -45,
            cameraZoom: 0.1,
            terrainPreset: .highland,
            autoTerrainPreset: false,
            worldAreaScale: 0.2,
            avoidanceEnabled: false,
            debugOverlay: true,
            audioEnabled: true,
            audioVolume: -0.5
        )
        XCTAssertEqual(low.cameraPitchDeg, 15.0, accuracy: 0.0001)
        XCTAssertEqual(low.cameraYawDeg, 0.0, accuracy: 0.0001)
        XCTAssertEqual(low.cameraZoom, 0.65, accuracy: 0.0001)
        XCTAssertEqual(low.worldAreaScale, 1.0, accuracy: 0.0001)
        XCTAssertEqual(low.audioVolume, 0.0, accuracy: 0.0001)

        // Clamp above upper bounds
        let high = DesktopSettingsPayload(
            cameraPitchDeg: 120,
            cameraYawDeg: 720,
            cameraZoom: 6.5,
            terrainPreset: .plains,
            autoTerrainPreset: true,
            worldAreaScale: 9.0,
            avoidanceEnabled: true,
            debugOverlay: false,
            audioEnabled: true,
            audioVolume: 2.5
        )
        XCTAssertEqual(high.cameraPitchDeg, 85.0, accuracy: 0.0001)
        XCTAssertEqual(high.cameraYawDeg, 360.0, accuracy: 0.0001)
        XCTAssertEqual(high.cameraZoom, 4.0, accuracy: 0.0001)
        XCTAssertEqual(high.worldAreaScale, 4.0, accuracy: 0.0001)
        XCTAssertEqual(high.audioVolume, 1.0, accuracy: 0.0001)

        // Non-finite values fall back safely to defaults
        let nonFinite = DesktopSettingsPayload(
            cameraPitchDeg: .nan,
            cameraYawDeg: .infinity,
            cameraZoom: -.infinity,
            viewpointX: .nan,
            viewpointZ: .infinity,
            worldAreaScale: .nan,
            audioVolume: .infinity
        )
        XCTAssertEqual(nonFinite.cameraPitchDeg, 62.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.cameraYawDeg, 0.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.cameraZoom, 1.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.cameraViewMode, .parallel)
        XCTAssertEqual(nonFinite.viewpointX, 0.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.viewpointZ, 0.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.worldAreaScale, 1.0, accuracy: 0.0001)

        // Viewpoint offsets clamp cleanly to [-140, 140]
        let clampedVP = DesktopSettingsPayload(cameraViewMode: .single, viewpointX: -220, viewpointZ: 220)
        XCTAssertEqual(clampedVP.cameraViewMode, .single)
        XCTAssertEqual(clampedVP.viewpointX, -140.0, accuracy: 0.0001)
        XCTAssertEqual(clampedVP.viewpointZ, 140.0, accuracy: 0.0001)
        XCTAssertEqual(nonFinite.audioVolume, 0.72, accuracy: 0.0001)
    }

    func testDesktopSettingsPatchMergeAndJSONRoundTrip() throws {
        let base = DesktopSettingsPayload.default
        let patch = DesktopSettingsPatch(
            cameraPitchDeg: 78.5,
            cameraYawDeg: 135,
            cameraZoom: 1.4,
            terrainPreset: .highland,
            autoTerrainPreset: false,
            worldAreaScale: 2.5,
            powerProfile: .eco,
            avoidanceEnabled: true,
            debugOverlay: true,
            audioEnabled: true,
            audioVolume: 0.55
        )
        let merged = base.merging(patch)
        XCTAssertEqual(merged.powerProfile, .eco)
        let data = try JSONEncoder().encode(merged)
        let decoded = try JSONDecoder().decode(DesktopSettingsPayload.self, from: data)
        XCTAssertEqual(decoded, merged)

        // Parsing patch dictionary supports all power profiles and ignores unknown values
        let parsedUltra = DesktopSettingsPatch.parse(dictionary: ["powerProfile": "ultraEco"])
        XCTAssertEqual(parsedUltra.powerProfile, .ultraEco)
        let parsedInvalid = DesktopSettingsPatch.parse(dictionary: ["powerProfile": "turbo"])
        XCTAssertNil(parsedInvalid.powerProfile)

        // Decoding partial + out-of-range JSON fills missing fields with defaults and clamps out-of-range fields
        let partialJSON = #"{"cameraPitchDeg": 12, "worldAreaScale": 8.0, "audioEnabled": true}"#
        let partialDecoded = try JSONDecoder().decode(DesktopSettingsPayload.self, from: Data(partialJSON.utf8))
        XCTAssertEqual(partialDecoded.cameraPitchDeg, 15.0, accuracy: 0.0001)
        XCTAssertEqual(partialDecoded.worldAreaScale, 4.0, accuracy: 0.0001)
        XCTAssertEqual(partialDecoded.powerProfile, .balanced)
        XCTAssertTrue(partialDecoded.audioEnabled)
        XCTAssertEqual(partialDecoded.cameraYawDeg, 0.0, accuracy: 0.0001)
        XCTAssertEqual(partialDecoded.terrainPreset, .valley)
        XCTAssertEqual(partialDecoded.audioVolume, 0.72, accuracy: 0.0001)
    }

    func testDesktopSettingsStoreUserDefaultsPersistence() {
        let suiteName = "com.desklive.tests.settings.\(UUID().uuidString)"
        guard let defaults = UserDefaults(suiteName: suiteName) else {
            XCTFail("Failed to create isolated UserDefaults suite")
            return
        }
        defer { defaults.removePersistentDomain(forName: suiteName) }

        // Fresh store returns default settings
        XCTAssertEqual(DesktopSettingsStore.load(from: defaults), .default)

        // Save out-of-range settings and verify clamped persistence
        let custom = DesktopSettingsPayload(
            cameraPitchDeg: 99,
            cameraYawDeg: 210,
            cameraZoom: 1.25,
            terrainPreset: .plains,
            autoTerrainPreset: false,
            worldAreaScale: 3.0,
            avoidanceEnabled: false,
            debugOverlay: true,
            audioEnabled: true,
            audioVolume: 0.4
        )
        DesktopSettingsStore.save(custom, to: defaults)

        let loaded = DesktopSettingsStore.load(from: defaults)
        XCTAssertEqual(loaded.cameraPitchDeg, 85.0, accuracy: 0.0001)
        XCTAssertEqual(loaded.cameraYawDeg, 210.0, accuracy: 0.0001)
        XCTAssertEqual(loaded.cameraZoom, 1.25, accuracy: 0.0001)
        XCTAssertEqual(loaded.terrainPreset, .plains)
        XCTAssertFalse(loaded.autoTerrainPreset)
        XCTAssertEqual(loaded.worldAreaScale, 3.0, accuracy: 0.0001)
        XCTAssertFalse(loaded.avoidanceEnabled)
        XCTAssertTrue(loaded.debugOverlay)
        XCTAssertTrue(loaded.audioEnabled)
        XCTAssertEqual(loaded.audioVolume, 0.4, accuracy: 0.0001)
    }

    // MARK: - Bridge Contract v2 & Local Asset Resolver

    func testBridgeContractV2SurfaceURLsAndInjectionScripts() {
        XCTAssertEqual(DeskLiveBridgeContract.hostVersion, "2.0.0")
        XCTAssertEqual(DeskLiveBridgeContract.entryURL(for: .wallpaper).absoluteString, "desklive://app/?surface=wallpaper")
        XCTAssertEqual(DeskLiveBridgeContract.entryURL(for: .menubar).absoluteString, "desklive://app/?surface=menubar")

        let wallpaperScript = DeskLiveBridgeContract.documentStartInjectionScript(for: .wallpaper)
        XCTAssertTrue(wallpaperScript.contains("platform: 'macos'"))
        XCTAssertTrue(wallpaperScript.contains("version: '2.0.0'"))
        XCTAssertTrue(wallpaperScript.contains("surface: 'wallpaper'"))

        let menubarScript = DeskLiveBridgeContract.documentStartInjectionScript(for: .menubar)
        XCTAssertTrue(menubarScript.contains("platform: 'macos'"))
        XCTAssertTrue(menubarScript.contains("version: '2.0.0'"))
        XCTAssertTrue(menubarScript.contains("surface: 'menubar'"))
    }

    func testWebToHostMessageParsingAll9TypesV2() {
        // 1. ready (without surface & with surface)
        XCTAssertEqual(WebToHostMessage.parse(body: ["type": "ready"]), .ready(ReadyRequest(surface: nil)))
        XCTAssertEqual(
            WebToHostMessage.parse(body: ["type": "ready", "payload": ["surface": "wallpaper"]]),
            .ready(ReadyRequest(surface: .wallpaper))
        )
        XCTAssertEqual(
            WebToHostMessage.parse(body: ["type": "ready", "payload": ["surface": "menubar"]]),
            .ready(ReadyRequest(surface: .menubar))
        )

        // 2. update-settings (including partial update + JSON string input)
        XCTAssertEqual(
            WebToHostMessage.parse(body: [
                "type": "update-settings",
                "payload": [
                    "cameraPitchDeg": 70,
                    "cameraYawDeg": 90.5,
                    "cameraZoom": 1.2,
                    "terrainPreset": "highland",
                    "autoTerrainPreset": false,
                    "worldAreaScale": 2.0,
                    "avoidanceEnabled": true,
                    "debugOverlay": true,
                    "audioEnabled": true,
                    "audioVolume": 0.6
                ]
            ]),
            .updateSettings(DesktopSettingsPatch(
                cameraPitchDeg: 70,
                cameraYawDeg: 90.5,
                cameraZoom: 1.2,
                terrainPreset: .highland,
                autoTerrainPreset: false,
                worldAreaScale: 2.0,
                avoidanceEnabled: true,
                debugOverlay: true,
                audioEnabled: true,
                audioVolume: 0.6
            ))
        )
        XCTAssertEqual(
            WebToHostMessage.parse(body: #"{"type":"update-settings","payload":{"cameraPitchDeg":55,"audioEnabled":true}}"#),
            .updateSettings(DesktopSettingsPatch(cameraPitchDeg: 55, audioEnabled: true))
        )

        // 3. request-refresh-location
        XCTAssertEqual(WebToHostMessage.parse(body: ["type": "request-refresh-location"]), .requestRefreshLocation)

        // 4. select-location
        XCTAssertEqual(
            WebToHostMessage.parse(body: [
                "type": "select-location",
                "payload": ["name": "东京", "regionLabel": "日本", "latitude": 35.6762, "longitude": 139.6503]
            ]),
            .selectLocation(SelectLocationRequest(name: "东京", regionLabel: "日本", latitude: 35.6762, longitude: 139.6503))
        )

        // 5. reset-auto-location
        XCTAssertEqual(WebToHostMessage.parse(body: ["type": "reset-auto-location"]), .resetAutoLocation)

        // 6. update-env-sync
        XCTAssertEqual(
            WebToHostMessage.parse(body: [
                "type": "update-env-sync",
                "payload": ["writeEnvFiles": true, "syncLaunchctl": false]
            ]),
            .updateEnvSync(UpdateEnvSyncRequest(writeEnvFiles: true, syncLaunchctl: false))
        )

        // 7. open-permission-settings
        XCTAssertEqual(
            WebToHostMessage.parse(body: ["type": "open-permission-settings", "payload": ["kind": "accessibility"]]),
            .openPermissionSettings(.accessibility)
        )
        XCTAssertEqual(
            WebToHostMessage.parse(body: ["type": "open-permission-settings", "payload": ["kind": "location"]]),
            .openPermissionSettings(.location)
        )

        // 8. open-env-folder
        XCTAssertEqual(WebToHostMessage.parse(body: ["type": "open-env-folder"]), .openEnvFolder)

        // 9. quit-app
        XCTAssertEqual(WebToHostMessage.parse(body: ["type": "quit-app"]), .quitApp)

        // Removed v1 messages are ignored safely
        XCTAssertNil(WebToHostMessage.parse(body: ["type": "set-mode", "payload": ["mode": "interactive"]]))
        XCTAssertNil(WebToHostMessage.parse(body: ["type": "update-avoidance", "payload": ["enabled": true]]))
    }

    func testHostToWebJavascriptDispatchSnippetSettingsV2() throws {
        let settings = DesktopSettingsPayload(
            cameraPitchDeg: 68,
            cameraYawDeg: 45,
            cameraZoom: 1.15,
            terrainPreset: .valley,
            autoTerrainPreset: true,
            worldAreaScale: 2.0,
            avoidanceEnabled: true,
            debugOverlay: false,
            audioEnabled: true,
            audioVolume: 0.8
        )
        let msg = HostToWebMessage.desktopSettings(settings)
        let js = try msg.javascriptDispatchSnippet()
        XCTAssertTrue(js.contains("window.__DESKLIVE_RECEIVE__"))
        XCTAssertTrue(js.contains("\"type\":\"desktop-settings\""))
        XCTAssertTrue(js.contains("\"cameraPitchDeg\":68"))
        XCTAssertTrue(js.contains("\"cameraYawDeg\":45"))
        XCTAssertTrue(js.contains("\"cameraZoom\":1.15"))
        XCTAssertTrue(js.contains("\"terrainPreset\":\"valley\""))
        XCTAssertTrue(js.contains("\"autoTerrainPreset\":true"))
        XCTAssertTrue(js.contains("\"worldAreaScale\":2"))
        XCTAssertTrue(js.contains("\"avoidanceEnabled\":true"))
        XCTAssertTrue(js.contains("\"debugOverlay\":false"))
        XCTAssertTrue(js.contains("\"audioEnabled\":true"))
        XCTAssertTrue(js.contains("\"audioVolume\":0.8"))
    }

    func testLocalAssetResolverSpaFallbackAndTraversalGuard() throws {
        let root = FileManager.default.temporaryDirectory
            .appendingPathComponent("desklive-web-\(UUID().uuidString)", isDirectory: true)
        let assetsDir = root.appendingPathComponent("assets", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: root) }

        try FileManager.default.createDirectory(at: assetsDir, withIntermediateDirectories: true)
        let indexFile = root.appendingPathComponent("index.html")
        let jsFile = assetsDir.appendingPathComponent("app.js")
        try "<html></html>".write(to: indexFile, atomically: true, encoding: .utf8)
        try "console.log(1);".write(to: jsFile, atomically: true, encoding: .utf8)

        // Root path -> index.html
        if case .file(let url, let mime) = LocalAssetResolver.resolveAsset(urlPath: "/", in: root) {
            XCTAssertEqual(url.lastPathComponent, "index.html")
            XCTAssertEqual(mime, "text/html; charset=utf-8")
        } else {
            XCTFail("Expected index.html for root path")
        }

        // Static JS asset
        if case .file(let url, let mime) = LocalAssetResolver.resolveAsset(urlPath: "/assets/app.js", in: root) {
            XCTAssertEqual(url.lastPathComponent, "app.js")
            XCTAssertEqual(mime, "application/javascript; charset=utf-8")
        } else {
            XCTFail("Expected app.js")
        }

        // SPA client route -> fallback to index.html
        if case .file(let url, let mime) = LocalAssetResolver.resolveAsset(urlPath: "/valley/settings", in: root) {
            XCTAssertEqual(url.lastPathComponent, "index.html")
            XCTAssertEqual(mime, "text/html; charset=utf-8")
        } else {
            XCTFail("Expected SPA fallback to index.html")
        }

        // Missing static file with extension -> notFound
        XCTAssertEqual(LocalAssetResolver.resolveAsset(urlPath: "/assets/missing.png", in: root), .notFound)

        // Path traversal attempt -> notFound
        XCTAssertEqual(LocalAssetResolver.resolveAsset(urlPath: "/../../etc/passwd", in: root), .notFound)
    }

    // MARK: - DS_Store Icon Coordinates & Localized Widget Detection

    func testParseDSStoreIconLocationsHandlesUnicodeAndRejectsInvalidData() {
        func appendUInt32BE(_ value: UInt32, to bytes: inout [UInt8]) {
            bytes.append(UInt8((value >> 24) & 0xFF))
            bytes.append(UInt8((value >> 16) & 0xFF))
            bytes.append(UInt8((value >> 8) & 0xFF))
            bytes.append(UInt8(value & 0xFF))
        }

        func appendIlocRecord(name: String, x: UInt32, y: UInt32, to bytes: inout [UInt8]) {
            let utf16Units = Array(name.utf16)
            appendUInt32BE(UInt32(utf16Units.count), to: &bytes)
            for unit in utf16Units {
                bytes.append(UInt8((unit >> 8) & 0xFF))
                bytes.append(UInt8(unit & 0xFF))
            }
            bytes.append(contentsOf: Array("Ilocblob".utf8))
            appendUInt32BE(16, to: &bytes)
            appendUInt32BE(x, to: &bytes)
            appendUInt32BE(y, to: &bytes)
            appendUInt32BE(0, to: &bytes)
            appendUInt32BE(0, to: &bytes)
        }

        var raw: [UInt8] = [0x00, 0x00, 0x00, 0x01, 0x42, 0x75, 0x64, 0x31, 0x00, 0x00]
        appendIlocRecord(name: "飞牛同步", x: 78, y: 64, to: &raw)
        appendIlocRecord(name: "notes.md", x: 622, y: 218, to: &raw)
        appendIlocRecord(name: "too_far.bin", x: 99_999, y: 200, to: &raw)

        let parsed = ObstacleGeometry.parseDSStoreIconLocations(data: Data(raw))
        XCTAssertEqual(parsed.count, 2)
        XCTAssertEqual(parsed["飞牛同步"]?.x, 78)
        XCTAssertEqual(parsed["飞牛同步"]?.y, 64)
        XCTAssertEqual(parsed["notes.md"]?.x, 622)
        XCTAssertEqual(parsed["notes.md"]?.y, 218)
        XCTAssertNil(parsed["too_far.bin"])

        // Invalid header or truncated data returns empty dictionary
        XCTAssertTrue(ObstacleGeometry.parseDSStoreIconLocations(data: Data("not-a-ds-store".utf8)).isEmpty)
        XCTAssertTrue(ObstacleGeometry.parseDSStoreIconLocations(data: Data([0x00, 0x01, 0x02])).isEmpty)
    }

    func testEstimateDesktopIconObstaclesUsesDSStoreAndViewSettings() {
        let items: [DesktopDirectoryItem] = [
            DesktopDirectoryItem(name: "LeftPinned.txt", isDirectory: false),
            DesktopDirectoryItem(name: "GridFallback", isDirectory: true)
        ]
        let dsPositions: [String: DSStoreIconPosition] = [
            "LeftPinned.txt": DSStoreIconPosition(x: 80, y: 80)
        ]
        let settings = FinderDesktopViewSettings(
            iconSize: 48,
            gridSpacing: 54,
            textSize: 16,
            labelOnBottom: true
        )

        let obstacles = ObstacleGeometry.estimateDesktopIconObstacles(
            items: items,
            screenWidth: 1920,
            screenHeight: 1080,
            menuBarHeight: 30,
            dockBottomInset: 90,
            dsStorePositions: dsPositions,
            viewSettings: settings
        )

        XCTAssertEqual(obstacles.count, 2)
        let leftItem = obstacles.first { $0.label == "LeftPinned.txt" }
        let gridItem = obstacles.first { $0.label == "GridFallback" }
        XCTAssertNotNil(leftItem)
        XCTAssertNotNil(gridItem)
        XCTAssertTrue(leftItem!.id.hasPrefix("dsstore-desktop-"))
        XCTAssertLessThan(leftItem!.x, 0.15, "DS_Store icon pinned near top-left should remain on the left side")
        XCTAssertGreaterThan(gridItem!.x, 0.85, "Unpositioned item should fall back to top-right grid")
    }

    func testIsDesktopWidgetWindowSupportsLocalizedChineseOwners() {
        let screen = ScreenRect(x: 0, y: 0, width: 1920, height: 1080)
        let widgetBounds = ScreenRect(x: 32, y: 48, width: 320, height: 180)

        XCTAssertTrue(ObstacleGeometry.isDesktopWidgetWindow(
            ownerName: "通知中心",
            windowName: "",
            ownerPID: 806,
            currentPID: 999,
            windowNumber: 201,
            ownWindowNumbers: [],
            layer: -2147483623,
            alpha: 1.0,
            bounds: widgetBounds,
            screenQuartzFrame: screen
        ))

        for ignored in ["访达", "程序坞", "墙纸", "控制中心", "WindowManager"] {
            XCTAssertFalse(
                ObstacleGeometry.isDesktopWidgetWindow(
                    ownerName: ignored,
                    windowName: "",
                    ownerPID: 400,
                    currentPID: 999,
                    windowNumber: 202,
                    ownWindowNumbers: [],
                    layer: -2147483622,
                    alpha: 1.0,
                    bounds: widgetBounds,
                    screenQuartzFrame: screen
                ),
                "\(ignored) should never be classified as a desktop widget"
            )
        }
    }

    func testParseFinderDesktopItemsJSONAndMultiScreenNormalization() {
        let json = """
        [
          { "name": "Data2", "cls": "disk", "pos": { "x": 1841, "y": 346 } },
          { "name": "飞牛同步", "cls": "folder", "pos": { "x": 1691, "y": 58 } },
          { "name": "tqclient.sh", "cls": "documentFile", "pos": { "x": 3611, "y": 1018 } },
          { "name": "bad", "cls": "documentFile", "pos": { "x": 99999, "y": 10 } }
        ]
        """
        let items = ObstacleGeometry.parseFinderDesktopItemsJSON(Data(json.utf8))
        XCTAssertEqual(items.count, 3)
        XCTAssertEqual(ObstacleGeometry.classifyFinderItemKind(itemClass: items[0].itemClass), .folder)
        XCTAssertEqual(ObstacleGeometry.classifyFinderItemKind(itemClass: items[1].itemClass), .folder)
        XCTAssertEqual(ObstacleGeometry.classifyFinderItemKind(itemClass: items[2].itemClass), .file)

        let settings = FinderDesktopViewSettings(iconSize: 44, gridSpacing: 54, textSize: 16, labelOnBottom: true)
        let primaryQuartz = ScreenRect(x: 0, y: 0, width: 1920, height: 1080)
        // Secondary display: Cocoa (1920, -240, 1920, 1080) -> Quartz (1920, 240, 1920, 1080)
        let secondaryQuartz = ObstacleGeometry.cocoaScreenToQuartzRect(
            ScreenRect(x: 1920, y: -240, width: 1920, height: 1080),
            primaryScreenHeight: 1080
        )
        XCTAssertEqual(secondaryQuartz.y, 240)

        // Primary item: Data2 at (1841, 346)
        let data2Rect = ObstacleGeometry.rectForFinderDesktopItem(items[0], viewSettings: settings)
        let data2Primary = ObstacleGeometry.normalizeQuartzRect(data2Rect, in: primaryQuartz)
        XCTAssertNotNil(data2Primary)
        XCTAssertGreaterThan(data2Primary!.x, 0.90)
        XCTAssertGreaterThan(data2Primary!.y, 0.25)
        XCTAssertLessThan(data2Primary!.y, 0.35)
        XCTAssertNil(ObstacleGeometry.normalizeQuartzRect(data2Rect, in: secondaryQuartz))

        // Secondary item: tqclient.sh at (3611, 1018)
        let tqRect = ObstacleGeometry.rectForFinderDesktopItem(items[2], viewSettings: settings)
        XCTAssertNil(ObstacleGeometry.normalizeQuartzRect(tqRect, in: primaryQuartz))
        let tqSecondary = ObstacleGeometry.normalizeQuartzRect(tqRect, in: secondaryQuartz)
        XCTAssertNotNil(tqSecondary)
        // Local x on secondary: (3611 - 1920) / 1920 ≈ 0.881
        XCTAssertGreaterThan(tqSecondary!.x, 0.82)
        XCTAssertLessThan(tqSecondary!.x, 0.92)
        // Local y on secondary: (1018 - 240) / 1080 ≈ 0.720
        XCTAssertGreaterThan(tqSecondary!.y, 0.65)
        XCTAssertLessThan(tqSecondary!.y, 0.75)

        // Long CJK name wraps to 2 lines
        let longItem = FinderDesktopItem(
            name: "终端应用算力底座_产品设计说明书_V1.1_补充应用监控与运维.md",
            itemClass: "documentFile",
            x: 1000,
            y: 500
        )
        let longRect = ObstacleGeometry.rectForFinderDesktopItem(longItem, viewSettings: settings)
        XCTAssertGreaterThan(longRect.height, data2Rect.height)
    }

    func testComputeUnifiedDesktopSpanAndEcosystemSyncCoding() throws {
        // Staggered dual display: primary (0,0,1920,1080) + secondary (1920,240,1920,1080)
        let primary = (screenKey: "display-1", isPrimary: true, quartzFrame: ScreenRect(x: 0, y: 0, width: 1920, height: 1080))
        let secondary = (screenKey: "display-2", isPrimary: false, quartzFrame: ScreenRect(x: 1920, y: 240, width: 1920, height: 1080))

        let span = ObstacleGeometry.computeUnifiedDesktopSpan(screens: [primary, secondary])
        XCTAssertEqual(span.fullRect.x, 0)
        XCTAssertEqual(span.fullRect.y, 0)
        XCTAssertEqual(span.fullRect.width, 3840)
        XCTAssertEqual(span.fullRect.height, 1320)

        let pSlice = try XCTUnwrap(span.slices["display-1"])
        XCTAssertTrue(pSlice.isPrimary)
        XCTAssertEqual(pSlice.screenCount, 2)
        XCTAssertEqual(pSlice.offsetX, 0)
        XCTAssertEqual(pSlice.offsetY, 0)
        XCTAssertEqual(pSlice.fullWidth, 3840)
        XCTAssertEqual(pSlice.fullHeight, 1320)

        let sSlice = try XCTUnwrap(span.slices["display-2"])
        XCTAssertFalse(sSlice.isPrimary)
        XCTAssertEqual(sSlice.screenCount, 2)
        XCTAssertEqual(sSlice.offsetX, 1920)
        XCTAssertEqual(sSlice.offsetY, 240)
        XCTAssertEqual(sSlice.width, 1920)
        XCTAssertEqual(sSlice.height, 1080)
        XCTAssertEqual(pSlice.allScreens?.count, 2)
        XCTAssertEqual(sSlice.allScreens?.count, 2)
        XCTAssertEqual(pSlice.allScreens?[1].offsetX, 1920)
        XCTAssertEqual(pSlice.allScreens?[1].offsetY, 240)

        // Encode HostToWebMessage.desktopViewport
        let vpJSON = try HostToWebMessage.desktopViewport(sSlice).encodedJSONString()
        XCTAssertTrue(vpJSON.contains("\"type\":\"desktop-viewport\""))
        XCTAssertTrue(vpJSON.contains("\"screenKey\":\"display-2\""))

        // Encode & parse ecosystemSync round-trip (Host <-> Web)
        let pose = SyncedAnimalPose(x: 1.5, y: 6.2, z: -3.4, yaw: 0.75, activity: "walk", gaitPhase: 2.1, targetX: 4.0, targetY: 6.2, targetZ: -1.0, perchId: "p-1")
        let snapshot = EcosystemSyncSnapshot(
            elapsed: 12.5,
            worldDay: 354.0,
            windPhase: 8.2,
            snowDepth: 0.15,
            pondWaterDelta: 0.02,
            pondOverflow: 0.0,
            fox: pose,
            deer: pose,
            rabbits: [pose],
            sparrows: [pose],
            owls: [pose],
            hedgehogs: [pose]
        )

        let ecoHostJSON = try HostToWebMessage.ecosystemSync(snapshot).encodedJSONString()
        XCTAssertTrue(ecoHostJSON.contains("\"type\":\"ecosystem-sync\""))
        let parsed = WebToHostMessage.parse(body: ecoHostJSON)
        XCTAssertEqual(parsed, .ecosystemSync(snapshot))
    }

    func testScreenOcclusionUnionRatioHandlesMaximizedSplitScreenAndDualDisplay() {
        // Primary display visible desktop area (Quartz top-left origin, excluding 25px menu bar & 65px dock)
        let primaryVisible = ScreenRect(x: 0, y: 25, width: 1920, height: 990)
        // Secondary display to the right
        let secondaryVisible = ScreenRect(x: 1920, y: 265, width: 1600, height: 975)

        // 1. Empty windows -> 0.0 coverage, not occluded
        XCTAssertEqual(
            ObstacleGeometry.computeScreenOcclusionRatio(screenRect: primaryVisible, windowRects: []),
            0.0,
            accuracy: 1e-6
        )
        XCTAssertFalse(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: [])
        )

        // 2. Single maximized window covering primary visibleFrame -> occluded on primary, visible on secondary
        let maximizedPrimary = ScreenRect(x: 0, y: 25, width: 1920, height: 990)
        XCTAssertGreaterThanOrEqual(
            ObstacleGeometry.computeScreenOcclusionRatio(screenRect: primaryVisible, windowRects: [maximizedPrimary]),
            0.99
        )
        XCTAssertTrue(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: [maximizedPrimary])
        )
        XCTAssertEqual(
            ObstacleGeometry.computeScreenOcclusionRatio(screenRect: secondaryVisible, windowRects: [maximizedPrimary]),
            0.0,
            accuracy: 1e-6
        )
        XCTAssertFalse(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: secondaryVisible, windowRects: [maximizedPrimary])
        )

        // 3. Split-screen two windows (left 50% + right 50% with tiny 4px gap) jointly occlude primary
        let leftHalf = ScreenRect(x: 0, y: 25, width: 958, height: 990)
        let rightHalf = ScreenRect(x: 962, y: 25, width: 958, height: 990)
        XCTAssertFalse(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: [leftHalf])
        )
        XCTAssertTrue(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: [leftHalf, rightHalf])
        )

        // 4. Partial coverage (60% width window) -> not occluded
        let partialWindow = ScreenRect(x: 100, y: 25, width: 1152, height: 990)
        let partialRatio = ObstacleGeometry.computeScreenOcclusionRatio(screenRect: primaryVisible, windowRects: [partialWindow])
        XCTAssertGreaterThan(partialRatio, 0.50)
        XCTAssertLessThan(partialRatio, 0.70)
        XCTAssertFalse(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: [partialWindow])
        )

        // 5. Dual-display independent occlusion: secondary occluded while primary stays visible
        let secondaryBrowser = ScreenRect(x: 1920, y: 265, width: 1600, height: 975)
        let primarySmallTerminal = ScreenRect(x: 80, y: 120, width: 700, height: 480)
        let allWindows = [secondaryBrowser, primarySmallTerminal]
        XCTAssertFalse(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: primaryVisible, windowRects: allWindows)
        )
        XCTAssertTrue(
            ObstacleGeometry.isScreenOccluded(screenVisibleRect: secondaryVisible, windowRects: allWindows)
        )
    }
}
