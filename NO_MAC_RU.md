# Как проверить на iPhone БЕЗ Mac

`.ipa` компилируется только iOS SDK (Xcode на macOS), поэтому сборка идёт
в облаке на GitHub Actions. Репозиторий: https://github.com/larililarila/TelegramMod

## 1. Облачная сборка IPA (уже настроена)

Два workflow, оба запускаются **вручную** (Actions → workflow → Run workflow)
или по пушу тега — пуш в `main` сборку не запускает:

- **Build TelegramMod App IPA** — обёртка с WebView (та, что спрашивает
  «Адрес сервера клиента»). Триггер тега: `app-v*`.
  Артефакт: `HaoMessenger-ipa` (внутри `HaoMessenger-adhoc.ipa`).
- **Build IPA (cloud Mac)** — нативное SwiftUI-демо из `Sources/`.
  Триггер тега: `v*`. Артефакт: `TelegramMod-unsigned-ipa`.

## 2. Подпись и установка с Windows

Неподписанный `.ipa` не установится на обычный iPhone. Подписать своим Apple ID:

1. Установи **iTunes** (Microsoft Store) и **Sideloadly** (https://sideloadly.io).
2. Подключи iPhone по USB, перетащи `.ipa` в Sideloadly.
3. Введи свой Apple ID (бесплатный аккаунт подписывает на 7 дней) → Start.
4. iPhone: Настройки → Основные → VPN и управление устройством →
   доверься профилю разработчика.

## 3. Запуск на iPhone: сервер на ПК НЕ нужен

Новая сборка IPA сразу открывает встроенную прямую версию клиента
(файлы лежат в `iphone-wrapper/Sources/WebApp/` внутри приложения):
просто запусти приложение, один раз введи `TELEGRAM_API_ID/HASH` и номер
телефона — дальше код из Telegram, как в обычном клиенте. ПК можно выключить.

Старый вариант со сервером остался опцией: кнопка ⚙️ в приложении →
адрес ПК (`http://<IP-ПК>:8090/?token=<секрет>`), а на ПК запущен
`client/server.js` с `HOST=0.0.0.0` и `TGMOD_TOKEN` в `.env`.

## 4. Веб-демо прямо сейчас (без сборки)

```bash
cd web
npx serve -l 8080     # или: python -m http.server 8080
```

iPhone в той же Wi-Fi сети: Safari → `http://<IP-ПК>:8080` → «Поделиться» →
«На экран Домой». Это статическое демо интерфейса: Ghost Mode и жидкое
стекло работают локально в браузере, к Telegram оно не подключается.
