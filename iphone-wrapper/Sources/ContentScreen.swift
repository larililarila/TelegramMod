import SwiftUI
import WebKit

/// Нормализует адрес сервера: добавляет http:// без схемы, отбрасывает мусор.
/// Возвращает nil, если адрес не похож на http/https URL с хостом.
func normalizedServerURL(_ raw: String) -> URL? {
    var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !s.isEmpty else { return nil }
    if !s.hasPrefix("http://") && !s.hasPrefix("https://") {
        s = "http://" + s
    }
    guard let url = URL(string: s),
          let scheme = url.scheme, scheme == "http" || scheme == "https",
          let host = url.host, !host.isEmpty else {
        return nil
    }
    return url
}

/// Главный экран обёртки. Режимы:
/// - по умолчанию: встроенная прямая версия (WebApp из бандла через локальный
///   127.0.0.1-сервер) — подключается к Telegram сама, сервер на ПК не нужен;
/// - если пользователь сам указал адрес ПК-сервера (client/server.js):
///   открывается удалённая версия, как раньше.
struct ContentScreen: View {
    @AppStorage("serverURL") private var serverURL = ""
    @AppStorage("useRemoteServer") private var useRemoteServer = false
    @State private var draft = ""
    @State private var showSetup = false
    @State private var badAddress = false
    @StateObject private var webServer = LocalWebServer()

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if showSetup {
                setupView
            } else if useRemoteServer, let url = normalizedServerURL(serverURL) {
                webView(with: url)
            } else if let port = webServer.port,
                      let url = URL(string: "http://127.0.0.1:\(port)/") {
                webView(with: url)
            } else {
                startingView
            }
        }
        .onAppear { webServer.startIfNeeded() }
    }

    private func webView(with url: URL) -> some View {
        WebView(url: url)
            .ignoresSafeArea(edges: .bottom)
            .overlay(alignment: .topTrailing) {
                Button {
                    draft = serverURL
                    badAddress = false
                    showSetup = true
                } label: {
                    Image(systemName: "gearshape.fill")
                        .font(.title3)
                        .padding(10)
                        .background(.ultraThinMaterial, in: Circle())
                }
                .padding(.top, 8)
                .padding(.trailing, 16)
            }
    }

    private var startingView: some View {
        VStack(spacing: 14) {
            ProgressView()
                .tint(.white)
            Text("Запуск встроенного клиента…")
                .foregroundColor(.gray)
                .font(.subheadline)
        }
    }

    private var setupView: some View {
        VStack(spacing: 16) {
            Text("Hao Messenger")
                .font(.largeTitle.bold())
                .foregroundColor(.white)

            Text("Прямая версия уже встроена в приложение и подключается\nк Telegram сама — сервер на ПК не нужен.")
                .font(.subheadline)
                .multilineTextAlignment(.center)
                .foregroundColor(.gray)

            Button {
                useRemoteServer = false
                showSetup = false
            } label: {
                Text("Без сервера — напрямую в Telegram")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(14)
                    .background(
                        LinearGradient(colors: [.blue, .purple], startPoint: .leading, endPoint: .trailing),
                        in: RoundedRectangle(cornerRadius: 14)
                    )
                    .foregroundColor(.white)
            }

            Text("Или вариант со старым сервером на ПК:")
                .font(.caption)
                .foregroundColor(.gray)

            TextField("http://192.168.1.10:8090", text: $draft)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(14)
                .background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 14))
                .foregroundColor(.white)

            if badAddress {
                Text("Не получается адрес. Нужен вид: http://192.168.1.10:8090")
                    .font(.caption)
                    .foregroundColor(.red)
                    .multilineTextAlignment(.center)
            }

            Button {
                guard let url = normalizedServerURL(draft) else {
                    badAddress = true
                    return
                }
                badAddress = false
                serverURL = url.absoluteString
                useRemoteServer = true
                showSetup = false
            } label: {
                Text("Подключиться к серверу на ПК")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(14)
                    .background(Color(white: 0.18), in: RoundedRectangle(cornerRadius: 14))
                    .foregroundColor(.white)
            }
            .disabled(draft.isEmpty)
        }
        .padding(24)
    }
}

struct WebView: UIViewRepresentable {
    let url: URL

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.load(URLRequest(url: url))
        context.coordinator.loadedURL = url
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {
        // Перезагружаем только при смене адреса (раньше update был пустым,
        // и новый адрес не подхватывался без перезапуска приложения).
        if context.coordinator.loadedURL != url {
            context.coordinator.loadedURL = url
            uiView.load(URLRequest(url: url))
        }
    }

    final class Coordinator {
        var loadedURL: URL?
    }
}
