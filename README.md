# Hao Messenger

Клиент в стиле Telegram для iPhone/ПК с фишками:

- **🫧 Жидкое стекло** — пузыри сообщений с эффектом стекла; включается/выключается в настройках.
- **👻 Призрачный режим (Ghost Mode)**:
  - скрыть онлайн-статус («не в сети», даже когда читаешь);
  - не отправлять галочки прочтения;
  - показывать удалённые собеседником сообщения.
- **🌐 Веб-клиент с реальным подключением к серверам Telegram** (MTProto через GramJS), тёмный интерфейс в стиле Swiftgram: чаты, контакты, звонки, настройки, темы чатов.

## Запуск веб-клиента (подключение к Telegram)

```bash
cd client
npm install
cp .env.example .env   # вписать TELEGRAM_API_ID / TELEGRAM_API_HASH с my.telegram.org
node server.js         # http://localhost:8090
```

Вход: номер телефона → код из Telegram/SMS → (пароль 2FA, если включён).
Работает и на ПК, и в Safari на iPhone (в одной сети: `http://<IP-ПК>:8090`).

## Десктоп-приложение для Windows (установщик)

```bash
cd desktop
npm install
npm run dist   # → dist\TelegramMod Setup 1.0.0.exe
```

Установщик кладёт приложение в систему, создаёт ярлыки на рабочем столе и в меню
«Пуск». Приложение само запускает сервер клиента и открывает окно.
⚠️ В установщик попадает `client/.env` с твоими ключами API — не выкладывай
установщик в публичный доступ.

## iPhone-приложение (IPA-обёртка)

`iphone-wrapper/` — нативное приложение (WKWebView), которое открывает клиент
с сервера. Собирается в облаке: GitHub Actions → **Build TelegramMod App IPA**
→ артефакт `TelegramModApp-unsigned-ipa`. Подпись и установка — через Sideloadly
(см. `NO_MAC_RU.md`).

## Структура

```
TelegramMod/
├─ Sources/              Swift/SwiftUI исходники приложения
├─ project.yml           описание проекта для XcodeGen
├─ web/index.html        веб-демо (PWA) для проверки на iPhone без сборки
├─ .github/workflows/    сборка .ipa в облаке (GitHub Actions, macOS)
└─ NO_MAC_RU.md          как проверить на iPhone без Mac
```

## Сборка IPA (без Mac)

`.ipa` компилируется только iOS SDK (Xcode на macOS), поэтому сборка идёт
в облаке на GitHub Actions:

1. Запушить репозиторий на GitHub.
2. Actions → **Build IPA (cloud Mac)** → **Run workflow**.
3. Скачать артефакт `TelegramMod-unsigned-ipa`.
4. Подписать и установить с Windows через Sideloadly (Apple ID) — см. `NO_MAC_RU.md`.

## Веб-демо (проверка прямо сейчас)

```bash
cd web
npx serve -l 8080     # или: python -m http.server 8080
```

Открыть на iPhone `http://<IP-ПК>:8080` в Safari → «На экран Домой».

## Лицензия

Проект демонстрационный. Настоящий мод Telegram должен быть собран
поверх Telegram-iOS/TDLib (GPL).
