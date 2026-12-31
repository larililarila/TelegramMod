"""Нарезает все размеры иконки из мастера icon-1024.png в корне репозитория.

Мастер (новая иконка: стеклянный призрак + бумажный самолётик на тёмном фоне)
рисуется скриптом make_icon.ps1 (PowerShell/.NET, без зависимостей).
Этот скрипт — альтернатива для macOS/Linux: берёт готовый мастер и только
раскладывает производные размеры + собирает desktop/icon.ico.

    python3 make_icon.py
"""
import os

from PIL import Image

BASE = os.path.dirname(os.path.abspath(__file__))
MASTER = os.path.join(BASE, "icon-1024.png")


def save(img, size, *parts):
    out = os.path.join(BASE, *parts)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    img.resize((size, size), Image.LANCZOS).save(out)
    print(" ", os.path.join(*parts), f"({size})")


def main():
    img = Image.open(MASTER).convert("RGB")

    save(img, 512, "icon-512.png")
    save(img, 192, "icon-192.png")
    save(img, 180, "apple-touch-icon.png")
    save(img, 64, "favicon.png")

    save(img, 512, "client", "public", "icon-512.png")
    save(img, 192, "client", "public", "icon-192.png")
    save(img, 180, "client", "public", "apple-touch-icon.png")
    save(img, 64, "client", "public", "favicon.png")

    save(img, 512, "direct", "icon-512.png")
    save(img, 192, "direct", "icon-192.png")
    save(img, 180, "direct", "apple-touch-icon.png")
    save(img, 64, "direct", "favicon.png")

    webapp = ("iphone-wrapper", "Sources", "WebApp")
    save(img, 512, *webapp, "icon-512.png")
    save(img, 192, *webapp, "icon-192.png")
    save(img, 180, *webapp, "apple-touch-icon.png")
    save(img, 64, *webapp, "favicon.png")

    # iOS: обёртка с WebView и нативное SwiftUI-приложение
    save(img, 1024, "iphone-wrapper", "Sources", "Assets.xcassets",
         "AppIcon.appiconset", "Icon-1024.png")
    save(img, 1024, "Sources", "Assets.xcassets",
         "AppIcon.appiconset", "Icon-1024.png")

    ico_path = os.path.join(BASE, "desktop", "icon.ico")
    img.resize((256, 256), Image.LANCZOS).save(
        ico_path, format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("  desktop/icon.ico")
    print("icons done")


if __name__ == "__main__":
    main()
