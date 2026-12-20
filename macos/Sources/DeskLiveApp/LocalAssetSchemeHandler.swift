import Foundation
import WebKit
import DeskLiveCore

/// Serves built web assets over `desklive://app/` from `.app/Contents/Resources/web/`
/// with development fallback to the repository's `dist/` directory.
public final class LocalAssetSchemeHandler: NSObject, WKURLSchemeHandler {
    private let webRootURL: URL?
    private let fileManager: FileManager
    private var stoppedTaskIDs = Set<ObjectIdentifier>()

    public init(
        webRootURL: URL? = nil,
        fileManager: FileManager = .default
    ) {
        self.fileManager = fileManager
        self.webRootURL = webRootURL ?? LocalAssetSchemeHandler.discoverWebRoot(fileManager: fileManager)
        super.init()
    }

    public static func discoverWebRoot(fileManager: FileManager = .default) -> URL? {
        var candidates: [URL] = []

        // 1. Packaged .app bundle: Contents/Resources/web
        if let resourceURL = Bundle.main.resourceURL {
            candidates.append(resourceURL.appendingPathComponent("web", isDirectory: true))
        }

        // 2. Explicit environment override for debugging
        if let overridePath = ProcessInfo.processInfo.environment["DESKLIVE_WEB_DIR"], !overridePath.isEmpty {
            candidates.append(URL(fileURLWithPath: overridePath, isDirectory: true))
        }

        // 3. Development fallback: walk up from current working directory and executable directory looking for `dist/index.html`
        let searchRoots: [URL] = [
            URL(fileURLWithPath: fileManager.currentDirectoryPath, isDirectory: true),
            Bundle.main.bundleURL,
            URL(fileURLWithPath: CommandLine.arguments.first ?? "").deletingLastPathComponent()
        ]
        for start in searchRoots {
            var cursor = start.standardizedFileURL
            for _ in 0..<8 {
                candidates.append(cursor.appendingPathComponent("dist", isDirectory: true))
                let parent = cursor.deletingLastPathComponent()
                if parent.path == cursor.path { break }
                cursor = parent
            }
        }

        for dir in candidates {
            let indexURL = dir.appendingPathComponent("index.html")
            var isDir: ObjCBool = false
            if fileManager.fileExists(atPath: indexURL.path, isDirectory: &isDir), !isDir.boolValue {
                return dir.standardizedFileURL
            }
        }

        return nil
    }

    public func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let taskID = ObjectIdentifier(urlSchemeTask)
        stoppedTaskIDs.remove(taskID)

        guard let requestURL = urlSchemeTask.request.url else {
            finishWithStatus(400, body: Data("Bad Request".utf8), mimeType: "text/plain; charset=utf-8", url: URL(string: DeskLiveBridgeContract.entryURLString)!, task: urlSchemeTask)
            return
        }

        guard let webRoot = webRootURL else {
            let html = Self.missingWebBundleFallbackHTML()
            finishWithStatus(200, body: Data(html.utf8), mimeType: "text/html; charset=utf-8", url: requestURL, task: urlSchemeTask)
            return
        }

        let resolved = LocalAssetResolver.resolveAsset(
            urlPath: requestURL.path,
            in: webRoot,
            fileManager: fileManager
        )

        switch resolved {
        case .file(let fileURL, let mimeType):
            do {
                let data = try Data(contentsOf: fileURL)
                finishWithStatus(200, body: data, mimeType: mimeType, url: requestURL, task: urlSchemeTask)
            } catch {
                if !stoppedTaskIDs.contains(taskID) {
                    urlSchemeTask.didFailWithError(error)
                }
            }

        case .notFound:
            finishWithStatus(404, body: Data("Not Found: \(requestURL.path)".utf8), mimeType: "text/plain; charset=utf-8", url: requestURL, task: urlSchemeTask)
        }
    }

    public func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        stoppedTaskIDs.insert(ObjectIdentifier(urlSchemeTask))
    }

    private func finishWithStatus(
        _ statusCode: Int,
        body: Data,
        mimeType: String,
        url: URL,
        task: WKURLSchemeTask
    ) {
        let taskID = ObjectIdentifier(task)
        guard !stoppedTaskIDs.contains(taskID) else { return }

        let headers: [String: String] = [
            "Content-Type": mimeType,
            "Content-Length": String(body.count),
            "Cache-Control": "no-cache",
            "Access-Control-Allow-Origin": "*"
        ]

        guard let response = HTTPURLResponse(
            url: url,
            statusCode: statusCode,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) else {
            task.didFailWithError(NSError(domain: "LocalAssetSchemeHandler", code: statusCode))
            return
        }

        task.didReceive(response)
        if !stoppedTaskIDs.contains(taskID) {
            task.didReceive(body)
        }
        if !stoppedTaskIDs.contains(taskID) {
            task.didFinish()
        }
        stoppedTaskIDs.remove(taskID)
    }

    private static func missingWebBundleFallbackHTML() -> String {
        """
        <!doctype html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8" />
          <title>DeskLive</title>
          <style>
            html, body {
              margin: 0; padding: 0; width: 100%; height: 100%;
              background: linear-gradient(155deg, #1b2822 0%, #2a3d33 55%, #19241e 100%);
              color: #f3f0e2; font-family: -apple-system, BlinkMacSystemFont, sans-serif;
              display: flex; align-items: center; justify-content: center;
            }
            .card {
              max-width: 520px; padding: 28px 32px; border-radius: 18px;
              background: rgba(20, 30, 25, 0.72); border: 1px solid rgba(198, 220, 110, 0.3);
              box-shadow: 0 20px 60px rgba(0,0,0,0.35);
            }
            h1 { margin: 0 0 12px; font-size: 20px; color: #c6dc6e; }
            p { margin: 8px 0; line-height: 1.6; font-size: 14px; color: #dde5d5; }
            code { background: rgba(255,255,255,0.09); padding: 2px 6px; border-radius: 6px; font-size: 13px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>DeskLive 原生宿主已启动</h1>
            <p>未找到前端构建产物（<code>Contents/Resources/web/index.html</code> 或仓库 <code>dist/index.html</code>）。</p>
            <p>请在仓库根目录运行 <code>npm run build</code> 或执行 <code>./macos/scripts/build-app.sh</code> 打包完整应用。</p>
          </div>
        </body>
        </html>
        """
    }
}
