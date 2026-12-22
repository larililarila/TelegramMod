import SwiftUI

struct ChatView: View {
    @StateObject private var settings = AppSettings()
    @State private var messages: [Message] = Message.demo
    @State private var input = ""
    @State private var showSettings = false

    var body: some View {
        ZStack {
            background
            VStack(spacing: 0) {
                header
                messageList
                composer
            }
        }
        .sheet(isPresented: $showSettings) {
            SettingsSheet()
                .environmentObject(settings)
        }
    }

    // MARK: - Фон

    private var background: some View {
        LinearGradient(
            colors: [
                Color(red: 0.05, green: 0.09, blue: 0.13),
                Color(red: 0.10, green: 0.16, blue: 0.23)
            ],
            startPoint: .top,
            endPoint: .bottom
        )
        .overlay(
            RadialGradient(
                colors: [Color.cyan.opacity(0.20), .clear],
                center: .topLeading, startRadius: 20, endRadius: 320
            )
        )
        .overlay(
            RadialGradient(
                colors: [Color.purple.opacity(0.18), .clear],
                center: .bottomTrailing, startRadius: 20, endRadius: 340
            )
        )
        .ignoresSafeArea()
    }

    // MARK: - Шапка

    private var header: some View {
        HStack(spacing: 12) {
            Circle()
                .fill(LinearGradient(colors: [.cyan, .purple],
                                     startPoint: .topLeading, endPoint: .bottomTrailing))
                .frame(width: 40, height: 40)
                .overlay(Text("T").font(.headline).foregroundColor(.white))

            VStack(alignment: .leading, spacing: 2) {
                Text("TelegramMod").font(.headline)
                Text(settings.hideOnline ? "не в сети" : "в сети")
                    .font(.caption)
                    .foregroundColor(.secondary)
            }

            Spacer()

            if settings.hideOnline || settings.hideReadReceipts {
                Text("👻")
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Capsule().stroke(Color.accentColor.opacity(0.5)))
            }

            Button { showSettings = true } label: {
                Image(systemName: "gearshape.fill")
                    .font(.title3)
            }
        }
        .padding(.horizontal)
        .padding(.vertical, 10)
        .background(.ultraThinMaterial)
    }

    // MARK: - Список сообщений

    private var visibleMessages: [Message] {
        settings.keepDeletedMessages ? messages : messages.filter { !$0.isDeleted }
    }

    private var messageList: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 8) {
                    ForEach(visibleMessages) { message in
                        MessageBubble(
                            message: message,
                            glass: settings.liquidGlass,
                            glassOpacity: settings.glassOpacity,
                            showReceipts: !settings.hideReadReceipts
                        )
                        .id(message.id)
                    }
                }
                .padding(12)
            }
            .onChange(of: messages.count) { _ in
                if let last = visibleMessages.last {
                    withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                }
            }
        }
    }

    // MARK: - Поле ввода

    private var composer: some View {
        HStack(spacing: 8) {
            TextField("Сообщение...", text: $input)
                .textFieldStyle(.plain)
                .padding(10)
                .background(RoundedRectangle(cornerRadius: 18).fill(.ultraThinMaterial))
                .onSubmit(send)

            Button(action: send) {
                Image(systemName: "paperplane.fill")
                    .padding(10)
                    .background(Circle().fill(Color.accentColor))
                    .foregroundColor(.white)
            }
            .disabled(input.trimmingCharacters(in: .whitespaces).isEmpty)
        }
        .padding(8)
        .background(.ultraThinMaterial)
    }

    private func send() {
        let text = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        input = ""
        messages.append(Message(text: text, isOutgoing: true, date: Date()))

        let ghostOn = settings.hideOnline || settings.hideReadReceipts
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
            messages.append(Message(
                text: "Ghost Mode: \(ghostOn ? "включён 👻" : "выключен")",
                isOutgoing: false, date: Date()
            ))
        }

        if Bool.random() {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) {
                let m = Message(text: "Это сообщение будет удалено...", isOutgoing: false, date: Date())
                messages.append(m)
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                    if let idx = messages.firstIndex(where: { $0.id == m.id }) {
                        messages[idx].isDeleted = true
                    }
                }
            }
        }
    }
}

// MARK: - Пузырь

struct MessageBubble: View {
    let message: Message
    let glass: Bool
    let glassOpacity: Double
    let showReceipts: Bool

    var body: some View {
        HStack {
            if message.isOutgoing { Spacer(minLength: 40) }

            VStack(alignment: message.isOutgoing ? .trailing : .leading, spacing: 3) {
                Text(message.isDeleted ? "Сообщение удалено" : message.text)
                    .italic(message.isDeleted)
                    .padding(10)
                    .modifier(GlassBubble(
                        enabled: glass,
                        opacity: glassOpacity,
                        outgoing: message.isOutgoing
                    ))

                HStack(spacing: 4) {
                    Text(message.date, style: .time)
                    if message.isOutgoing {
                        Image(systemName: showReceipts ? "checkmark.circle" : "checkmark")
                    }
                }
                .font(.caption2)
                .foregroundColor(.secondary)
            }

            if !message.isOutgoing { Spacer(minLength: 40) }
        }
    }
}
