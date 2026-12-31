import Foundation
import Network

/// Встроенный локальный сервер: раздаёт файлы прямой веб-версии клиента
/// (папка WebApp в бандле приложения) на 127.0.0.1. Нужен только для того,
/// чтобы WKWebView мог загрузить модули с одного origin и хранить сессию
/// в localStorage. Из локальной сети он недоступен (слушает loopback),
/// наружу ничего не публикует, Telegram подключается сам из браузера.
final class LocalWebServer: ObservableObject {
    @Published private(set) var port: UInt16?

    private var listener: NWListener?
    private let queue = DispatchQueue(label: "tgmod.localwebserver")
    private var started = false
    private var reported = false

    /// Предпочитаемый порт: от него зависит origin в WebView, а значит и то,
    /// не потеряется ли localStorage с сессией между запусками.
    private let preferredPort: UInt16 = 8091

    func startIfNeeded() {
        guard !started else { return }
        started = true
        start(on: NWEndpoint.Port(rawValue: preferredPort))
    }

    private func start(on port: NWEndpoint.Port?) {
        let params = NWParameters.tcp
        params.allowLocalEndpointReuse = true
        params.requiredInterfaceType = .loopback

        let newListener: NWListener
        do {
            newListener = try NWListener(using: params, on: port ?? NWEndpoint.Port.any)
        } catch {
            if port != nil {
                start(on: nil)
            } else {
                report(nil)
            }
            return
        }
        listener = newListener
        newListener.stateUpdateHandler = { [weak self] state in
            guard let self else { return }
            switch state {
            case .ready:
                self.report(newListener.port?.rawValue)
            case .failed:
                // порт занят — пробуем любой свободный (origin сменится, сессия
                // в localStorage потеряется, но приложение всё равно заработает)
                if port != nil {
                    self.listener = nil
                    self.start(on: nil)
                } else {
                    self.report(nil)
                }
            default:
                break
            }
        }
        newListener.newConnectionHandler = { [weak self] connection in
            self?.handle(connection)
        }
        newListener.start(queue: queue)
    }

    private func report(_ value: UInt16?) {
        queue.async {
            guard !self.reported else { return }
            self.reported = true
            DispatchQueue.main.async {
                self.port = value
            }
        }
    }

    // MARK: - Обработка одного HTTP-запроса

    private func handle(_ connection: NWConnection) {
        connection.start(queue: queue)
        connection.receive(minimumIncompleteLength: 1, maximumLength: 8192) { [weak self] data, _, _, _ in
            guard let self, let data, !data.isEmpty else {
                connection.cancel()
                return
            }
            let request = String(decoding: data, as: UTF8.self)
            let response = self.response(for: request)
            connection.send(content: response, completion: .contentProcessed { _ in
                connection.cancel()
            })
        }
    }

    private func response(for request: String) -> Data {
        let line = request.components(separatedBy: "\r\n").first ?? ""
        let parts = line.split(separator: " ")
        var path = parts.count > 1 ? String(parts[1]) : "/"
        if let q = path.firstIndex(of: "?") {
            path = String(path[..<q])
        }
        if path == "/" { path = "/index.html" }
        path = path.removingPercentEncoding ?? path

        // защита от ../ и абсолютных путей: только файлы из WebApp по имени
        let name = (path as NSString).lastPathComponent
        guard !name.isEmpty,
              let fileURL = bundleFile(named: name),
              let body = try? Data(contentsOf: fileURL) else {
            return httpResponse(status: "404 Not Found", contentType: "text/plain", body: Data("not found".utf8))
        }
        return httpResponse(status: "200 OK", contentType: mimeType(for: name), body: body)
    }

    private func bundleFile(named name: String) -> URL? {
        let ext = (name as NSString).pathExtension
        let base = (name as NSString).deletingPathExtension
        if let url = Bundle.main.url(forResource: base, withExtension: ext, subdirectory: "WebApp") {
            return url
        }
        if let url = Bundle.main.url(forResource: base, withExtension: ext) {
            return url
        }
        // Запасной вариант: ищем файл с таким именем в любом месте бандла —
        // Xcode может положить ресурсы с сохранением или без папки WebApp.
        let keys: [URLResourceKey] = [.isRegularFileKey]
        if let enumerator = FileManager.default.enumerator(at: Bundle.main.bundleURL, includingPropertiesForKeys: keys) {
            for case let url as URL in enumerator where url.lastPathComponent == name {
                return url
            }
        }
        return nil
    }

    private func mimeType(for name: String) -> String {
        switch (name as NSString).pathExtension.lowercased() {
        case "html", "htm": return "text/html; charset=utf-8"
        case "css": return "text/css; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "json": return "application/json"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "svg": return "image/svg+xml"
        case "ico": return "image/x-icon"
        default: return "application/octet-stream"
        }
    }

    private func httpResponse(status: String, contentType: String, body: Data) -> Data {
        var head = "HTTP/1.1 \(status)\r\n"
        head += "Content-Type: \(contentType)\r\n"
        head += "Content-Length: \(body.count)\r\n"
        head += "Cache-Control: no-cache\r\n"
        head += "Connection: close\r\n\r\n"
        var data = Data(head.utf8)
        data.append(body)
        return data
    }
}
