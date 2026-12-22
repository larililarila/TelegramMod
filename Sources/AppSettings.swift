import SwiftUI

/// Настройки приложения: Ghost Mode + Жидкое стекло.
/// Все значения сохраняются в UserDefaults.
final class AppSettings: ObservableObject {
    @Published var hideOnline: Bool { didSet { persist(hideOnline, "hideOnline") } }
    @Published var hideReadReceipts: Bool { didSet { persist(hideReadReceipts, "hideReadReceipts") } }
    @Published var keepDeletedMessages: Bool { didSet { persist(keepDeletedMessages, "keepDeletedMessages") } }
    @Published var liquidGlass: Bool { didSet { persist(liquidGlass, "liquidGlass") } }
    @Published var glassOpacity: Double { didSet { persist(glassOpacity, "glassOpacity") } }

    init() {
        let defaults = UserDefaults.standard
        hideOnline = defaults.bool(forKey: "hideOnline")
        hideReadReceipts = defaults.bool(forKey: "hideReadReceipts")
        keepDeletedMessages = defaults.bool(forKey: "keepDeletedMessages")
        liquidGlass = defaults.object(forKey: "liquidGlass") as? Bool ?? true
        glassOpacity = defaults.object(forKey: "glassOpacity") as? Double ?? 0.55
    }

    private func persist(_ value: Any, _ key: String) {
        UserDefaults.standard.set(value, forKey: key)
    }
}
