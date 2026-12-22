import Foundation

struct Message: Identifiable, Equatable {
    let id = UUID()
    let text: String
    let isOutgoing: Bool
    let date: Date
    var isDeleted: Bool = false
}

extension Message {
    static var demo: [Message] {
        [
            Message(text: "Привет! Это демо TelegramMod 👋", isOutgoing: false,
                    date: Date().addingTimeInterval(-120)),
            Message(text: "Ghost Mode и Жидкое стекло включаются в ⚙️", isOutgoing: false,
                    date: Date().addingTimeInterval(-90)),
            Message(text: "Проверяю на iPhone", isOutgoing: true,
                    date: Date().addingTimeInterval(-60)),
            Message(text: "Это сообщение собеседник удалил", isOutgoing: false,
                    date: Date().addingTimeInterval(-30), isDeleted: true)
        ]
    }
}
