# Как проверить на iPhone БЕЗ Mac

Честно: собрать настоящий `.ipa` можно только компилятором iOS (Xcode) — он существует
только на macOS. На Windows это физически невозможно, поэтому вот три реальных пути.

## Путь 1 — прямо сейчас: веб-демо на iPhone (0 минут)

Я создал `web/index.html` — демо мода с теми же функциями (Ghost Mode, Жидкое стекло).

1. Запусти на ПК простой сервер (нужен Node.js):
   ```bash
   cd TelegramMod/web
   npx serve -l 8080
   # или: python -m http.server 8080
   ```
2. iPhone и ПК в одной Wi-Fi сети. Открой на iPhone Safari:
   `http://<IP-ПК>:8080` (IP ПК: `ipconfig` → IPv4)
3. Safari → «Поделиться» → **«На экран Домой»** — приложение откроется на весь экран.
4. В ⚙️ проверь: Ghost Mode (3 переключателя) и Жидкое стекло (ползунки размытия и прозрачности).

## Путь 2 — установить готовый открытый мод IPA через Windows

Уже есть открытые Telegram-моды на iOS с Ghost Mode и подобными функциями,
которые публикуют готовые `.ipa` в своих GitHub Releases:

- AyuGram for iOS (mapix3/AyuGram-iOS)
- Ghostgram (ichmagmaus111/ghostgram)
- VoidGram (neosay-dev/VoidGram)

Установка с Windows без Mac:

1. Скачай `.ipa` из раздела **Releases** на GitHub.
2. Установи **Sideloadly** (Windows) с https://sideloadly.io и iTunes из Microsoft Store.
3. Подключи iPhone по USB, перетащи `.ipa` в Sideloadly,
   введи свой Apple ID (бесплатный подписывает на 7 дней) → Start.
4. iPhone: Настройки → Основные → VPN и управление устройством → доверься профилю.

Это проверенный способ ставить `.ipa` без Mac.

## Путь 3 — собрать свой IPA в облаке GitHub Actions

В репозитории уже лежит `.github/workflows/build-ipa.yml` — он собирает `.ipa`
на бесплатном macOS-раннере GitHub:

1. Залей проект на GitHub (публичный репозиторий).
2. Вкладка **Actions** → **Build IPA (cloud Mac)** → **Run workflow**.
3. Когда сборка закончится, скачай `TelegramMod-unsigned-ipa` из артефактов.
4. Неподписанный `.ipa` подпиши в Sideloadly (Путь 2, шаги 2–4).

> Замечание: полноценный мод Telegram должен быть собран поверх официального
> Telegram-iOS/TDLib (сложная сборка через Bazel). Воркфлоу заточен под обычный
> Xcode-проект. Для реального Telegram-мода проще начать с готового открытого
> мода (Путь 2) или форка Ghostgram/AyuGram-iOS.
