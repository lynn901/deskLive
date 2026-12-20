import Foundation

public enum ResolvedAsset: Equatable, Sendable {
    case file(url: URL, mimeType: String)
    case notFound
}

public enum LocalAssetResolver {
    public static func mimeType(forPathExtension ext: String) -> String {
        switch ext.lowercased() {
        case "html", "htm":
            return "text/html; charset=utf-8"
        case "js", "mjs", "cjs":
            return "application/javascript; charset=utf-8"
        case "css":
            return "text/css; charset=utf-8"
        case "json", "map":
            return "application/json; charset=utf-8"
        case "svg":
            return "image/svg+xml"
        case "png":
            return "image/png"
        case "jpg", "jpeg":
            return "image/jpeg"
        case "webp":
            return "image/webp"
        case "gif":
            return "image/gif"
        case "ico":
            return "image/x-icon"
        case "woff":
            return "font/woff"
        case "woff2":
            return "font/woff2"
        case "ttf":
            return "font/ttf"
        case "otf":
            return "font/otf"
        case "wasm":
            return "application/wasm"
        case "mp3":
            return "audio/mpeg"
        case "wav":
            return "audio/wav"
        case "ogg":
            return "audio/ogg"
        case "txt", "glsl", "vert", "frag":
            return "text/plain; charset=utf-8"
        default:
            return "application/octet-stream"
        }
    }

    /// Resolves a URL path from `desklive://app/<path>` safely inside `webRoot`,
    /// blocking path traversal and providing SPA fallback to `index.html`.
    public static func resolveAsset(
        urlPath: String,
        in webRoot: URL,
        fileManager: FileManager = .default
    ) -> ResolvedAsset {
        let rootURL = webRoot.standardizedFileURL.resolvingSymlinksInPath()
        let rootPath = rootURL.path

        // Strip leading slashes and percent-decode safely
        let decodedPath = urlPath.removingPercentEncoding ?? urlPath
        let trimmed = decodedPath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))

        let relativePath = trimmed.isEmpty ? "index.html" : trimmed
        let candidateURL = rootURL.appendingPathComponent(relativePath).standardizedFileURL.resolvingSymlinksInPath()
        let candidatePath = candidateURL.path

        // Strict path containment check (prevent `../../etc/passwd`)
        guard candidatePath == rootPath || candidatePath.hasPrefix(rootPath + "/") else {
            return .notFound
        }

        var isDir: ObjCBool = false
        if fileManager.fileExists(atPath: candidatePath, isDirectory: &isDir) {
            if !isDir.boolValue {
                return .file(url: candidateURL, mimeType: mimeType(forPathExtension: candidateURL.pathExtension))
            }
            // Directory request -> check directory/index.html
            let nestedIndex = candidateURL.appendingPathComponent("index.html")
            if fileManager.fileExists(atPath: nestedIndex.path, isDirectory: &isDir), !isDir.boolValue {
                return .file(url: nestedIndex, mimeType: "text/html; charset=utf-8")
            }
        }

        // SPA fallback: if the requested path has no file extension (client-side route), serve root index.html
        let ext = URL(fileURLWithPath: relativePath).pathExtension
        if ext.isEmpty {
            let rootIndex = rootURL.appendingPathComponent("index.html")
            if fileManager.fileExists(atPath: rootIndex.path, isDirectory: &isDir), !isDir.boolValue {
                return .file(url: rootIndex, mimeType: "text/html; charset=utf-8")
            }
        }

        return .notFound
    }
}
