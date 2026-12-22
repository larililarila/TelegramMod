import SwiftUI

/// Пузырь сообщения: материал «жидкое стекло» или обычная заливка.
struct GlassBubble: ViewModifier {
    let enabled: Bool
    let opacity: Double
    let outgoing: Bool

    private var tint: Color {
        outgoing
            ? Color(red: 0.17, green: 0.32, blue: 0.47)
            : Color(red: 0.09, green: 0.15, blue: 0.20)
    }

    @ViewBuilder
    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        if enabled {
            content
                .background(.ultraThinMaterial)
                .background(tint.opacity(opacity))
                .clipShape(shape)
                .overlay(shape.stroke(.white.opacity(0.15), lineWidth: 1))
                .shadow(color: .black.opacity(0.25), radius: 8, y: 4)
        } else {
            content
                .background(tint)
                .clipShape(shape)
        }
    }
}
