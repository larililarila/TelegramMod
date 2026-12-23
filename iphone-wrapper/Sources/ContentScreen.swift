import SwiftUI
import WebKit

/// Экран-обёртка: поле адреса сервера + WebView с клиентом TelegramMod.
struct ContentScreen: View {
    @AppStorage("serverURL") private var serverURL = ""
    @State private var draft = ""
    @State private var showSetup = true

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if showSetup || serverURL.isEmpty {
                setupView
            } else {
                WebView(url: URL(string: serverURL)!)
                    .ignoresSafeArea(edges: .bottom)
                    .overlay(alignment: .topTrailing) {
                        Button {
                            draft = serverURL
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
        }
    }

    private var setupView: some View {
        VStack(spacing: 16) {
            Text("TelegramMod")
                .font(.largeTitle.bold())
                .foregroundColor(.white)

            Text("Адрес сервера клиента\n(запусти client/server.js на ПК)")
                .font(.subheadline)
                .multilineTextAlignment(.center)
                .foregroundColor(.gray)

            TextField("http://192.168.1.10:8090", text: $draft)
                .keyboardType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(14)
                .background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 14))
                .foregroundColor(.white)

            Button {
                var s = draft.trimmingCharacters(in: .whitespaces)
                if !s.isEmpty && !s.hasPrefix("http") { s = "http://" + s }
                guard !s.isEmpty, URL(string: s) != nil else { return }
                serverURL = s
                showSetup = false
            } label: {
                Text("Подключиться")
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(14)
                    .background(
                        LinearGradient(colors: [.blue, .purple], startPoint: .leading, endPoint: .trailing),
                        in: RoundedRectangle(cornerRadius: 14)
                    )
                    .foregroundColor(.white)
            }
            .disabled(draft.isEmpty)
        }
        .padding(24)
    }
}

struct WebView: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}
