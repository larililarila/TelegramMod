import SwiftUI

struct SettingsSheet: View {
    @EnvironmentObject var settings: AppSettings
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("👻 Призрачный режим") {
                    Toggle("Скрыть онлайн-статус", isOn: $settings.hideOnline)
                    Toggle("Не отправлять галочки прочтения", isOn: $settings.hideReadReceipts)
                    Toggle("Показывать удалённые сообщения", isOn: $settings.keepDeletedMessages)
                }

                Section("🫧 Жидкое стекло") {
                    Toggle("Эффект стекла", isOn: $settings.liquidGlass)
                    if settings.liquidGlass {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text("Прозрачность")
                                Spacer()
                                Text("\(Int(settings.glassOpacity * 100))%")
                                    .foregroundColor(.secondary)
                            }
                            Slider(value: $settings.glassOpacity, in: 0.2...0.95)
                        }
                    }
                }

                Section {
                    Text("Демо-приложение. Ghost Mode в настоящем клиенте Telegram может нарушать условия использования сервиса.")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            .navigationTitle("Настройки")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Готово") { dismiss() }
                }
            }
        }
    }
}
