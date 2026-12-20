import Foundation

public struct EnvFileMetadata: Codable, Equatable, Sendable {
    public let locationName: String
    public let regionLabel: String?
    public let latitude: Double
    public let longitude: Double
    public let elevationM: Double?
    public let timezone: String?
    public let source: LocationSource
    public let generatedAt: String

    public init(
        locationName: String,
        regionLabel: String? = nil,
        latitude: Double,
        longitude: Double,
        elevationM: Double? = nil,
        timezone: String? = nil,
        source: LocationSource,
        generatedAt: String
    ) {
        self.locationName = locationName
        self.regionLabel = regionLabel
        self.latitude = latitude
        self.longitude = longitude
        self.elevationM = elevationM
        self.timezone = timezone
        self.source = source
        self.generatedAt = generatedAt
    }
}

public struct EnvFileJSONDocument: Codable, Equatable, Sendable {
    public let version: String
    public let metadata: EnvFileMetadata
    public let envVars: [String: String]

    public init(version: String = "1.0.0", metadata: EnvFileMetadata, envVars: [String: String]) {
        self.version = version
        self.metadata = metadata
        self.envVars = envVars
    }
}

public enum EnvFileSerializer {
    public static func defaultConfigDirectoryURL(homeDirectory: URL = FileManager.default.homeDirectoryForCurrentUser) -> URL {
        homeDirectory
            .appendingPathComponent(".config", isDirectory: true)
            .appendingPathComponent("desklive", isDirectory: true)
    }

    /// Validates that an environment variable key strictly matches POSIX identifier rules (`^[A-Z][A-Z0-9_]*$`).
    public static func isValidEnvKey(_ key: String) -> Bool {
        guard let first = key.unicodeScalars.first else { return false }
        guard first >= "A" && first <= "Z" else { return false }
        for scalar in key.unicodeScalars {
            let isUpper = scalar >= "A" && scalar <= "Z"
            let isDigit = scalar >= "0" && scalar <= "9"
            let isUnderscore = scalar == "_"
            if !(isUpper || isDigit || isUnderscore) {
                return false
            }
        }
        return true
    }

    /// Escapes any arbitrary string safely for POSIX sh / bash / zsh using single quotes.
    /// Single-quoted strings prevent `$()`, backticks, `;`, `|`, `&`, `>`, `<`, `*`, `\`, `"`, and variable expansion.
    /// Control characters `\0`, `\r`, `\n` are stripped/flattened so exports always remain single-line.
    public static func shellQuotePOSIX(_ value: String) -> String {
        let sanitized = value
            .replacingOccurrences(of: "\0", with: "")
            .replacingOccurrences(of: "\r", with: " ")
            .replacingOccurrences(of: "\n", with: " ")
        let escaped = sanitized.replacingOccurrences(of: "'", with: "'\\''")
        return "'\(escaped)'"
    }

    /// Formats a POSIX shell script (`env.sh`) with safe `export KEY='VALUE'` lines.
    public static func formatEnvShellScript(
        envVars: [String: String],
        generatedAt: Date = Date()
    ) -> String {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime]

        var lines: [String] = [
            "# DeskLive real-world environment variables",
            "# Generated at: \(iso.string(from: generatedAt))",
            "# Usage: source ~/.config/desklive/env.sh",
            ""
        ]

        // Emit canonical keys first in stable order, followed by any extra valid keys sorted alphabetically.
        var emitted = Set<String>()
        for key in DeskLiveEnvKeys.allKeys {
            if let value = envVars[key], isValidEnvKey(key) {
                lines.append("export \(key)=\(shellQuotePOSIX(value))")
                emitted.insert(key)
            }
        }
        for key in envVars.keys.sorted() where !emitted.contains(key) {
            guard isValidEnvKey(key), let value = envVars[key] else { continue }
            lines.append("export \(key)=\(shellQuotePOSIX(value))")
        }

        lines.append("")
        return lines.joined(separator: "\n")
    }

    /// Formats a pretty-printed UTF-8 JSON document (`env.json`).
    public static func formatEnvJSON(
        envVars: [String: String],
        metadata: EnvFileMetadata
    ) throws -> Data {
        let filteredVars = envVars.filter { isValidEnvKey($0.key) }
        let doc = EnvFileJSONDocument(metadata: metadata, envVars: filteredVars)
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        var data = try encoder.encode(doc)
        data.append(contentsOf: [0x0A]) // trailing newline
        return data
    }

    /// Atomically writes `env.sh` and `env.json` into `directoryURL` (creating intermediate directories if needed).
    @discardableResult
    public static func writeEnvFiles(
        envVars: [String: String],
        metadata: EnvFileMetadata,
        directoryURL: URL,
        generatedAt: Date = Date(),
        fileManager: FileManager = .default
    ) throws -> (shURL: URL, jsonURL: URL) {
        try fileManager.createDirectory(at: directoryURL, withIntermediateDirectories: true)

        let shURL = directoryURL.appendingPathComponent("env.sh")
        let jsonURL = directoryURL.appendingPathComponent("env.json")

        let shContent = formatEnvShellScript(envVars: envVars, generatedAt: generatedAt)
        guard let shData = shContent.data(using: .utf8) else {
            throw NSError(domain: "DeskLiveEnvSerializer", code: 1, userInfo: [NSLocalizedDescriptionKey: "Unable to encode env.sh as UTF-8"])
        }
        let jsonData = try formatEnvJSON(envVars: envVars, metadata: metadata)

        try shData.write(to: shURL, options: [.atomic])
        try jsonData.write(to: jsonURL, options: [.atomic])

        return (shURL, jsonURL)
    }
}
