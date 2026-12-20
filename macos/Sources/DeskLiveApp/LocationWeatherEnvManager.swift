import AppKit
import CoreLocation
import Foundation
import DeskLiveCore

/// Resolves location (fast CoreLocation -> IP geolocation fallback -> deferred smooth GPS upgrade -> manual city),
/// fetches Open-Meteo weather & elevation, generates all 17 `DESKLIVE_*` environment variables,
/// writes `~/.config/desklive/env.sh` & `env.json`, and optionally syncs/clears macOS GUI session variables via `launchctl`.
@MainActor
final class LocationWeatherEnvManager: NSObject, CLLocationManagerDelegate {
    struct ResolvedLocation: Sendable {
        let name: String
        let regionLabel: String?
        let latitude: Double
        let longitude: Double
        let source: LocationSource
    }

    private enum DefaultsKeys {
        static let writeEnvFiles = "desklive.env.writeFiles"
        static let syncLaunchctl = "desklive.env.syncLaunchctl"
    }

    /// Decisive timeouts so first launch resolves weather and writes `~/.config/desklive/env.sh` within 2–4 seconds.
    private static let gpsAuthorizedTimeoutSeconds: TimeInterval = 3.0
    private static let gpsNotDeterminedTimeoutSeconds: TimeInterval = 1.5
    private static let nominatimTimeoutSeconds: TimeInterval = 1.5

    private let locationManager = CLLocationManager()
    private let geocoder = CLGeocoder()
    private let urlSession: URLSession
    private let envDirectoryURL: URL
    private let defaults: UserDefaults

    private var locationContinuation: CheckedContinuation<CLLocation?, Never>?
    private var locationTimeoutTask: Task<Void, Never>?
    private var refreshTimer: Timer?
    private var activeRefreshTask: Task<Void, Never>?
    private var isRefreshing: Bool = false
    private var refreshGeneration: UInt64 = 0
    private var manualLocation: ResolvedLocation?
    private var awaitingDeferredGPSUpgrade: Bool = false

    private(set) var writeEnvFiles: Bool
    private(set) var syncLaunchctl: Bool
    private(set) var latestPayload: DesktopEnvPayload?

    var envFilePath: String {
        envDirectoryURL.appendingPathComponent("env.sh").path
    }

    var envDirectoryPath: String {
        envDirectoryURL.path
    }

    var onEnvUpdated: ((DesktopEnvPayload) -> Void)?

    init(
        envDirectoryURL: URL = EnvFileSerializer.defaultConfigDirectoryURL(),
        defaults: UserDefaults = .standard
    ) {
        self.envDirectoryURL = envDirectoryURL
        self.defaults = defaults

        if defaults.object(forKey: DefaultsKeys.writeEnvFiles) != nil {
            self.writeEnvFiles = defaults.bool(forKey: DefaultsKeys.writeEnvFiles)
        } else {
            self.writeEnvFiles = true
        }
        self.syncLaunchctl = defaults.bool(forKey: DefaultsKeys.syncLaunchctl)

        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 6
        config.timeoutIntervalForResource = 10
        self.urlSession = URLSession(configuration: config)

        super.init()
        locationManager.delegate = self
        locationManager.desiredAccuracy = kCLLocationAccuracyKilometer
    }

    deinit {
        refreshTimer?.invalidate()
        activeRefreshTask?.cancel()
        locationTimeoutTask?.cancel()
    }

    func start() {
        refreshTimer?.invalidate()
        refreshTimer = Timer.scheduledTimer(withTimeInterval: 20 * 60, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.refresh(clearManualOverride: false)
            }
        }
        refresh(clearManualOverride: false)
    }

    func stop() {
        refreshTimer?.invalidate()
        refreshTimer = nil
        refreshGeneration &+= 1
        activeRefreshTask?.cancel()
        activeRefreshTask = nil
        finishLocationRequest(with: nil)
        isRefreshing = false
        awaitingDeferredGPSUpgrade = false
    }

    /// Triggers an initial refresh only when no payload exists yet and no refresh is already in flight.
    func refreshIfNeeded() {
        guard latestPayload == nil, !isRefreshing else { return }
        refresh(clearManualOverride: false)
    }

    func refresh(clearManualOverride: Bool) {
        if clearManualOverride {
            manualLocation = nil
        }
        refreshGeneration &+= 1
        let generation = refreshGeneration
        activeRefreshTask?.cancel()
        finishLocationRequest(with: nil)
        isRefreshing = true
        activeRefreshTask = Task { @MainActor [weak self] in
            defer {
                if let self, self.refreshGeneration == generation {
                    self.isRefreshing = false
                    self.activeRefreshTask = nil
                }
            }
            await self?.performFullRefresh(generation: generation)
        }
    }

    func selectManualLocation(_ request: SelectLocationRequest) {
        awaitingDeferredGPSUpgrade = false
        manualLocation = ResolvedLocation(
            name: request.name,
            regionLabel: request.regionLabel,
            latitude: request.latitude,
            longitude: request.longitude,
            source: .manual
        )
        refresh(clearManualOverride: false)
    }

    func resetAutoLocation() {
        manualLocation = nil
        refresh(clearManualOverride: true)
    }

    func updateSyncSettings(
        writeEnvFiles: Bool? = nil,
        syncLaunchctl: Bool? = nil
    ) {
        let wasSyncingLaunchctl = self.syncLaunchctl

        if let writeEnvFiles {
            self.writeEnvFiles = writeEnvFiles
            defaults.set(writeEnvFiles, forKey: DefaultsKeys.writeEnvFiles)
        }
        if let syncLaunchctl {
            self.syncLaunchctl = syncLaunchctl
            defaults.set(syncLaunchctl, forKey: DefaultsKeys.syncLaunchctl)
        }

        let turnedOffLaunchctl = wasSyncingLaunchctl && !self.syncLaunchctl

        Task { @MainActor [weak self] in
            guard let self else { return }
            if turnedOffLaunchctl {
                _ = await Self.unsetLaunchctlVariables(keys: DeskLiveEnvKeys.allKeys)
            }
            if let existing = self.latestPayload {
                let updated = await self.applySyncAndRebuildPayload(existing)
                self.latestPayload = updated
                self.onEnvUpdated?(updated)
            }
        }
    }

    static func openLocationSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices") {
            NSWorkspace.shared.open(url)
        }
    }

    // MARK: - Refresh Pipeline

    private func performFullRefresh(generation: UInt64) async {
        do {
            if let manual = manualLocation {
                awaitingDeferredGPSUpgrade = false
                try await fetchWeatherAndPublish(for: manual, generation: generation)
                return
            }

            // 1. Try fast CoreLocation first (capped to 1.5s when notDetermined, 3.0s when authorized)
            if let clLocation = await requestCoreLocationWithFastTimeout() {
                guard !Task.isCancelled, refreshGeneration == generation else { return }
                awaitingDeferredGPSUpgrade = false
                try await resolveGPSLocationAndPublish(clLocation, generation: generation)
                return
            }

            guard !Task.isCancelled, refreshGeneration == generation else { return }

            // 2. Immediate IP geolocation fallback so env.sh & weather appear within 2–4s;
            //    keep listening for a deferred GPS upgrade if user grants permission later.
            awaitingDeferredGPSUpgrade = true
            let ipGeo = try await fetchRawIPGeolocation()
            guard !Task.isCancelled, refreshGeneration == generation else { return }

            // Fetch Open-Meteo and optional Chinese reverse-geocoding in parallel so Nominatim never blocks env.sh.
            async let forecastTask = fetchOpenMeteo(latitude: ipGeo.latitude, longitude: ipGeo.longitude)
            async let localizedPlaceTask = reverseGeocodeNominatim(
                latitude: ipGeo.latitude,
                longitude: ipGeo.longitude,
                timeoutSeconds: Self.nominatimTimeoutSeconds
            )

            let forecast = try await forecastTask
            let localizedPlace = await localizedPlaceTask
            guard !Task.isCancelled, refreshGeneration == generation else { return }

            let location = ResolvedLocation(
                name: localizedPlace?.name
                    ?? ipGeo.city
                    ?? ipGeo.region
                    ?? formatCoordinateName(lat: ipGeo.latitude, lon: ipGeo.longitude),
                regionLabel: localizedPlace?.region ?? ipGeo.country,
                latitude: ipGeo.latitude,
                longitude: ipGeo.longitude,
                source: .ip
            )

            await publish(location: location, forecast: forecast, generation: generation)
        } catch {
            guard !Task.isCancelled, refreshGeneration == generation else { return }
            publishErrorPreservingExistingPayload(error)
        }
    }

    private func triggerDeferredGPSUpgrade(with clLocation: CLLocation) {
        guard manualLocation == nil else { return }
        guard latestPayload?.source != .gps else { return }

        awaitingDeferredGPSUpgrade = false
        refreshGeneration &+= 1
        let generation = refreshGeneration
        activeRefreshTask?.cancel()
        isRefreshing = true
        activeRefreshTask = Task { @MainActor [weak self] in
            defer {
                if let self, self.refreshGeneration == generation {
                    self.isRefreshing = false
                    self.activeRefreshTask = nil
                }
            }
            do {
                try await self?.resolveGPSLocationAndPublish(clLocation, generation: generation)
            } catch {
                guard let self, !Task.isCancelled, self.refreshGeneration == generation else { return }
                self.publishErrorPreservingExistingPayload(error)
            }
        }
    }

    private func resolveGPSLocationAndPublish(_ clLocation: CLLocation, generation: UInt64) async throws {
        let lat = clLocation.coordinate.latitude
        let lon = clLocation.coordinate.longitude

        async let forecastTask = fetchOpenMeteo(latitude: lat, longitude: lon)
        async let placeTask = reverseGeocode(location: clLocation)

        let forecast = try await forecastTask
        let place = await placeTask
        guard !Task.isCancelled, refreshGeneration == generation else { return }

        let location = ResolvedLocation(
            name: place?.name ?? formatCoordinateName(lat: lat, lon: lon),
            regionLabel: place?.region,
            latitude: lat,
            longitude: lon,
            source: .gps
        )
        await publish(location: location, forecast: forecast, generation: generation)
    }

    private func fetchWeatherAndPublish(for location: ResolvedLocation, generation: UInt64) async throws {
        let forecast = try await fetchOpenMeteo(latitude: location.latitude, longitude: location.longitude)
        guard !Task.isCancelled, refreshGeneration == generation else { return }
        await publish(location: location, forecast: forecast, generation: generation)
    }

    private func publish(location: ResolvedLocation, forecast: ForecastResult, generation: UInt64) async {
        let observedAt = Date()
        let envVars = EnvironmentEngine.buildEnvVariables(
            locationName: location.name,
            regionLabel: location.regionLabel,
            latitude: location.latitude,
            longitude: location.longitude,
            elevationM: forecast.elevationM,
            utcOffsetSeconds: forecast.utcOffsetSeconds,
            timezone: forecast.timezone,
            weather: forecast.weather,
            observedAt: observedAt
        )

        let basePayload = DesktopEnvPayload(
            locationName: location.name,
            regionLabel: location.regionLabel,
            latitude: location.latitude,
            longitude: location.longitude,
            elevationM: forecast.elevationM,
            utcOffsetSeconds: forecast.utcOffsetSeconds,
            timezone: forecast.timezone,
            source: location.source,
            weather: forecast.weather,
            envVars: envVars,
            syncStatus: EnvSyncStatus(
                writeEnvFiles: writeEnvFiles,
                syncLaunchctl: syncLaunchctl,
                envFilePath: envFilePath,
                lastSyncedAt: nil,
                error: nil
            )
        )

        let syncedPayload = await applySyncAndRebuildPayload(basePayload)
        guard !Task.isCancelled, refreshGeneration == generation else { return }
        latestPayload = syncedPayload
        onEnvUpdated?(syncedPayload)
    }

    private func publishErrorPreservingExistingPayload(_ error: Error) {
        if let existing = latestPayload {
            let updated = DesktopEnvPayload(
                locationName: existing.locationName,
                regionLabel: existing.regionLabel,
                latitude: existing.latitude,
                longitude: existing.longitude,
                elevationM: existing.elevationM,
                utcOffsetSeconds: existing.utcOffsetSeconds,
                timezone: existing.timezone,
                source: existing.source,
                weather: existing.weather,
                envVars: existing.envVars,
                syncStatus: EnvSyncStatus(
                    writeEnvFiles: writeEnvFiles,
                    syncLaunchctl: syncLaunchctl,
                    envFilePath: envFilePath,
                    lastSyncedAt: existing.syncStatus.lastSyncedAt,
                    error: error.localizedDescription
                )
            )
            latestPayload = updated
            onEnvUpdated?(updated)
        }
    }

    private func applySyncAndRebuildPayload(_ payload: DesktopEnvPayload) async -> DesktopEnvPayload {
        var syncErrors: [String] = []
        var didSyncAnything = false
        let now = Date()

        if writeEnvFiles {
            let iso = ISO8601DateFormatter()
            iso.formatOptions = [.withInternetDateTime]
            let metadata = EnvFileMetadata(
                locationName: payload.locationName,
                regionLabel: payload.regionLabel,
                latitude: payload.latitude,
                longitude: payload.longitude,
                elevationM: payload.elevationM,
                timezone: payload.timezone,
                source: payload.source,
                generatedAt: iso.string(from: now)
            )
            do {
                _ = try EnvFileSerializer.writeEnvFiles(
                    envVars: payload.envVars,
                    metadata: metadata,
                    directoryURL: envDirectoryURL,
                    generatedAt: now
                )
                didSyncAnything = true
            } catch {
                syncErrors.append("写入 env 文件失败: \(error.localizedDescription)")
            }
        }

        if syncLaunchctl {
            if let err = await Self.setLaunchctlVariables(payload.envVars) {
                syncErrors.append(err)
            } else {
                didSyncAnything = true
            }
        }

        let lastSyncedAt: Int64?
        if didSyncAnything && syncErrors.isEmpty {
            lastSyncedAt = Int64(now.timeIntervalSince1970 * 1000)
        } else {
            lastSyncedAt = payload.syncStatus.lastSyncedAt
        }

        let status = EnvSyncStatus(
            writeEnvFiles: writeEnvFiles,
            syncLaunchctl: syncLaunchctl,
            envFilePath: envFilePath,
            lastSyncedAt: lastSyncedAt,
            error: syncErrors.isEmpty ? nil : syncErrors.joined(separator: "; ")
        )

        return DesktopEnvPayload(
            locationName: payload.locationName,
            regionLabel: payload.regionLabel,
            latitude: payload.latitude,
            longitude: payload.longitude,
            elevationM: payload.elevationM,
            utcOffsetSeconds: payload.utcOffsetSeconds,
            timezone: payload.timezone,
            source: payload.source,
            weather: payload.weather,
            envVars: payload.envVars,
            syncStatus: status
        )
    }

    // MARK: - CoreLocation + IP Geolocation

    private func requestCoreLocationWithFastTimeout() async -> CLLocation? {
        let status = locationManager.authorizationStatus
        if status == .denied || status == .restricted {
            return nil
        }

        let timeoutSeconds: TimeInterval
        if status == .notDetermined {
            locationManager.requestWhenInUseAuthorization()
            timeoutSeconds = Self.gpsNotDeterminedTimeoutSeconds
        } else {
            timeoutSeconds = Self.gpsAuthorizedTimeoutSeconds
        }

        if let cached = locationManager.location,
           abs(cached.timestamp.timeIntervalSinceNow) < 5 * 60 {
            return cached
        }

        return await withCheckedContinuation { continuation in
            locationContinuation?.resume(returning: nil)
            locationContinuation = continuation
            locationManager.requestLocation()

            locationTimeoutTask?.cancel()
            locationTimeoutTask = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(timeoutSeconds * 1_000_000_000))
                self?.finishLocationRequest(with: nil)
            }
        }
    }

    private func finishLocationRequest(with location: CLLocation?) {
        locationTimeoutTask?.cancel()
        locationTimeoutTask = nil
        if let cont = locationContinuation {
            locationContinuation = nil
            cont.resume(returning: location)
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        Task { @MainActor [weak self] in
            guard let self else { return }
            if self.locationContinuation != nil {
                self.finishLocationRequest(with: latest)
            } else if self.manualLocation == nil && (self.awaitingDeferredGPSUpgrade || self.latestPayload?.source != .gps) {
                self.triggerDeferredGPSUpgrade(with: latest)
            }
        }
    }

    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            self?.finishLocationRequest(with: nil)
        }
    }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        Task { @MainActor [weak self] in
            guard let self else { return }
            if status == .denied || status == .restricted {
                self.finishLocationRequest(with: nil)
            } else if status == .authorizedAlways {
                if self.locationContinuation != nil {
                    self.locationManager.requestLocation()
                } else if self.manualLocation == nil && (self.awaitingDeferredGPSUpgrade || self.latestPayload?.source != .gps) {
                    self.locationManager.requestLocation()
                }
            }
        }
    }

    private func reverseGeocode(location: CLLocation) async -> (name: String, region: String?)? {
        if let placemarks = try? await geocoder.reverseGeocodeLocation(location),
           let pm = placemarks.first {
            let rawName = pm.locality ?? pm.subAdministrativeArea ?? pm.administrativeArea ?? pm.name
            if let rawName, !rawName.isEmpty {
                let clean = rawName.hasSuffix("市") && rawName.count >= 3 ? String(rawName.dropLast()) : rawName
                let region = pm.country
                return (clean, region != clean ? region : nil)
            }
        }
        return await reverseGeocodeNominatim(
            latitude: location.coordinate.latitude,
            longitude: location.coordinate.longitude,
            timeoutSeconds: Self.nominatimTimeoutSeconds
        )
    }

    private struct NominatimResponse: Decodable {
        struct Address: Decodable {
            let city: String?
            let town: String?
            let municipality: String?
            let county: String?
            let state: String?
            let country: String?
        }
        let address: Address?
        let name: String?
    }

    private func reverseGeocodeNominatim(
        latitude: Double,
        longitude: Double,
        timeoutSeconds: TimeInterval
    ) async -> (name: String, region: String?)? {
        let latStr = String(format: "%.4f", locale: Locale(identifier: "en_US_POSIX"), latitude)
        let lonStr = String(format: "%.4f", locale: Locale(identifier: "en_US_POSIX"), longitude)
        guard let url = URL(string: "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=\(latStr)&lon=\(lonStr)&zoom=10&accept-language=zh-CN") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = timeoutSeconds
        req.setValue("DeskLive-macOS/2.0", forHTTPHeaderField: "User-Agent")

        guard let (data, response) = try? await urlSession.data(for: req),
              let http = response as? HTTPURLResponse,
              (200..<300).contains(http.statusCode),
              let decoded = try? JSONDecoder().decode(NominatimResponse.self, from: data) else {
            return nil
        }

        let addr = decoded.address
        let raw = addr?.city ?? addr?.municipality ?? addr?.town ?? addr?.county ?? addr?.state ?? decoded.name
        guard let rawName = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !rawName.isEmpty else {
            return nil
        }
        let clean = rawName.hasSuffix("市") && rawName.count >= 3 ? String(rawName.dropLast()) : rawName
        let country = addr?.country?.trimmingCharacters(in: .whitespacesAndNewlines)
        return (clean, country != clean ? country : nil)
    }

    private struct RawIPGeolocation: Sendable {
        let city: String?
        let region: String?
        let country: String?
        let latitude: Double
        let longitude: Double
    }

    private struct GeoJSResponse: Decodable {
        let city: String?
        let region: String?
        let country: String?
        let latitude: String?
        let longitude: String?
    }

    private struct IPWhoisResponse: Decodable {
        let success: Bool?
        let city: String?
        let region: String?
        let country: String?
        let latitude: Double?
        let longitude: Double?
    }

    private func fetchRawIPGeolocation() async throws -> RawIPGeolocation {
        // Primary: GeoJS
        if let url = URL(string: "https://get.geojs.io/v1/ip/geo.json") {
            var req = URLRequest(url: url)
            req.timeoutInterval = 4.0
            if let (data, response) = try? await urlSession.data(for: req),
               let http = response as? HTTPURLResponse,
               (200..<300).contains(http.statusCode),
               let decoded = try? JSONDecoder().decode(GeoJSResponse.self, from: data),
               let latStr = decoded.latitude, let lonStr = decoded.longitude,
               let lat = Double(latStr), let lon = Double(lonStr),
               lat.isFinite, lon.isFinite {
                return RawIPGeolocation(
                    city: decoded.city?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    region: decoded.region?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    country: decoded.country?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
                    latitude: lat,
                    longitude: lon
                )
            }
        }

        // Secondary fallback: ipwho.is
        guard let fallbackURL = URL(string: "https://ipwho.is/") else {
            throw URLError(.badURL)
        }
        var fallbackReq = URLRequest(url: fallbackURL)
        fallbackReq.timeoutInterval = 4.0
        let (data, response) = try await urlSession.data(for: fallbackReq)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        let decoded = try JSONDecoder().decode(IPWhoisResponse.self, from: data)
        guard decoded.success != false,
              let lat = decoded.latitude, let lon = decoded.longitude,
              lat.isFinite, lon.isFinite else {
            throw NSError(domain: "DeskLiveLocation", code: 2, userInfo: [NSLocalizedDescriptionKey: "IP 定位返回坐标无效"])
        }
        return RawIPGeolocation(
            city: decoded.city?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            region: decoded.region?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            country: decoded.country?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty,
            latitude: lat,
            longitude: lon
        )
    }

    // MARK: - Open-Meteo Forecast

    private struct OpenMeteoResponse: Decodable {
        struct Current: Decodable {
            let temperature_2m: Double?
            let is_day: Int?
            let precipitation: Double?
            let rain: Double?
            let snowfall: Double?
            let weather_code: Int?
            let cloud_cover: Double?
            let wind_speed_10m: Double?
            let wind_direction_10m: Double?
        }
        let elevation: Double?
        let utc_offset_seconds: Int?
        let timezone: String?
        let current: Current?
    }

    private struct ForecastResult: Sendable {
        let elevationM: Double?
        let utcOffsetSeconds: Int
        let timezone: String?
        let weather: WeatherSnapshot
    }

    private func fetchOpenMeteo(latitude: Double, longitude: Double) async throws -> ForecastResult {
        let posix = Locale(identifier: "en_US_POSIX")
        let latStr = String(format: "%.4f", locale: posix, latitude)
        let lonStr = String(format: "%.4f", locale: posix, longitude)

        var components = URLComponents(string: "https://api.open-meteo.com/v1/forecast")!
        components.queryItems = [
            URLQueryItem(name: "latitude", value: latStr),
            URLQueryItem(name: "longitude", value: lonStr),
            URLQueryItem(
                name: "current",
                value: "temperature_2m,is_day,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m"
            ),
            URLQueryItem(name: "timezone", value: "auto"),
            URLQueryItem(name: "wind_speed_unit", value: "kmh")
        ]

        guard let url = components.url else { throw URLError(.badURL) }
        var req = URLRequest(url: url)
        req.timeoutInterval = 5.0
        let (data, response) = try await urlSession.data(for: req)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        let decoded = try JSONDecoder().decode(OpenMeteoResponse.self, from: data)
        guard let cur = decoded.current else {
            throw NSError(domain: "DeskLiveWeather", code: 3, userInfo: [NSLocalizedDescriptionKey: "Open-Meteo 返回数据不完整"])
        }

        let weather = WeatherSnapshot(
            weatherCode: cur.weather_code ?? 0,
            temperatureC: cur.temperature_2m ?? 18.0,
            cloudCoverPct: cur.cloud_cover ?? 15.0,
            precipitationMm: cur.precipitation ?? 0.0,
            rainMm: cur.rain ?? 0.0,
            snowfallCm: cur.snowfall ?? 0.0,
            windSpeedKmh: cur.wind_speed_10m ?? 8.0,
            windDirectionFromDeg: cur.wind_direction_10m ?? 255.0,
            isDay: cur.is_day.map { $0 == 1 }
        )

        return ForecastResult(
            elevationM: decoded.elevation,
            utcOffsetSeconds: decoded.utc_offset_seconds ?? TimeZone.current.secondsFromGMT(),
            timezone: decoded.timezone,
            weather: weather
        )
    }

    // MARK: - launchctl Integration (Direct Process Arguments, Zero Shell Invocation)

    private nonisolated static func setLaunchctlVariables(_ envVars: [String: String]) async -> String? {
        await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .utility).async {
                var errors: [String] = []
                for key in DeskLiveEnvKeys.allKeys {
                    guard EnvFileSerializer.isValidEnvKey(key), let rawVal = envVars[key] else { continue }
                    let safeVal = rawVal
                        .replacingOccurrences(of: "\0", with: "")
                        .replacingOccurrences(of: "\r", with: " ")
                        .replacingOccurrences(of: "\n", with: " ")
                    let status = runLaunchctl(arguments: ["setenv", key, safeVal])
                    if status != 0 {
                        errors.append("launchctl setenv \(key) exit=\(status)")
                    }
                }
                continuation.resume(returning: errors.isEmpty ? nil : errors.first)
            }
        }
    }

    private nonisolated static func unsetLaunchctlVariables(keys: [String]) async -> String? {
        await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .utility).async {
                var errors: [String] = []
                for key in keys where EnvFileSerializer.isValidEnvKey(key) {
                    let status = runLaunchctl(arguments: ["unsetenv", key])
                    if status != 0 {
                        errors.append("launchctl unsetenv \(key) exit=\(status)")
                    }
                }
                continuation.resume(returning: errors.isEmpty ? nil : errors.first)
            }
        }
    }

    private nonisolated static func runLaunchctl(arguments: [String]) -> Int32 {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        process.arguments = arguments
        process.standardOutput = Pipe()
        process.standardError = Pipe()
        do {
            try process.run()
            process.waitUntilExit()
            return process.terminationStatus
        } catch {
            return -1
        }
    }

    private func formatCoordinateName(lat: Double, lon: Double) -> String {
        let ns = lat >= 0 ? "N" : "S"
        let ew = lon >= 0 ? "E" : "W"
        let posix = Locale(identifier: "en_US_POSIX")
        return String(format: "%.1f°%@ %.1f°%@", locale: posix, abs(lat), ns, abs(lon), ew)
    }
}

private extension String {
    var nilIfEmpty: String? {
        isEmpty ? nil : self
    }
}
