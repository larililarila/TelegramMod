# Hao Messenger (TelegramMod)

Клиент в стиле Telegram с фишками «Жидкое стекло» и «Призрачный режим»
(Ghost Mode: скрыть онлайн, не отправлять галочки прочтения, показывать
удалённые собеседником сообщения).

В репозитории четыре части одного проекта:

- **`client/`** — настоящий клиент: сервер на Node.js (`server.js`, MTProto
  через GramJS) + веб-интерфейс (`public/`). Именно он подключается к
  Telegram. Сервер запускается на ПК, интерфейс открывается в браузере,
  в десктоп-приложении и в iPhone-обёртке.
- **`desktop/`** — Windows-приложение (Electron): само запускает
  `client/server.js` и открывает его в окне. Собирается установщик `.exe`.
- **`iphone-wrapper/`** — iPhone-приложение. Внутри IPA встроена прямая
  версия клиента (`Sources/WebApp/`, тот же код, что в `direct/`): приложение
  само подключается к Telegram, сервер на ПК не нужен. Старый вариант
  «адрес сервера на ПК» остался доступен через кнопку ⚙️.
- **`direct/`** — та же прямая версия одним статическим сайтом: GramJS
  работает прямо в браузере и ходит в Telegram сам. Никакого Node-сервера.
- **`Sources/` + `web/`** — демо без подключения к Telegram: нативное
  SwiftUI-приложение и статическая веб-страница для проверки интерфейса.

Иконка приложения — призрак с самолётиком (`icon-1024.png` в корне).
Перегенерация всех размеров: `make_icon.ps1` (Windows/PowerShell) или
`python make_icon.py` (нарезает размеры из готового мастера).

## Быстрый старт (веб-клиент на ПК)

Нужен Node.js 18+.

```bash
cd client
npm install
cp .env.example .env   # Windows: Copy-Item .env.example .env
# впиши TELEGRAM_API_ID и TELEGRAM_API_HASH с https://my.telegram.org
npm start              # http://localhost:8090
```

Вход: номер телефона → код из Telegram/SMS → пароль 2FA, если включён.
По умолчанию сервер слушает только `127.0.0.1` — кроме этого ПК его никто не увидит.

## На iPhone (IPA) — без сервера на ПК

Новая сборка IPA сразу открывает встроенную прямую версию: запусти
приложение, один раз введи `TELEGRAM_API_ID/HASH` (my.telegram.org) и номер
телефона, дальше — код из Telegram/SMS. Ключи и сессия хранятся только
в хранилище самого приложения на телефоне. ПК и локальный сервер не нужны.

Старый вариант (сервер `client/server.js` на ПК) тоже жив: в приложении
нажми ⚙️ → укажи адрес ПК, в `.env` сервера должны быть `HOST=0.0.0.0`
и `TGMOD_TOKEN=<секрет>`, адрес в телефоне: `http://<IP-ПК>:8090/?token=<секрет>`.
IP ПК — `ipconfig`, телефон и ПК в одной Wi-Fi сети.

GramJS собран в локальный бандл `app-bundle.js` (webpack, лежит в `direct/`
и внутри IPA в `WebApp/`) — CDN больше не нужен, интернет требуется только
для соединения с Telegram. Запись голосовых
на телефоне может требовать secure context в обычном Safari; во встроенном
WebView приложения доступ к микрофону нужно разрешить в настройках iOS.

Ту же прямую версию можно открыть вообще без IPA: опубликуй папку `direct/`
как статический сайт (например, GitHub Pages) и открой её в Safari.

## Десктоп-приложение для Windows

```bash
cd desktop
npm install
npm run dist   # → dist\Hao Messenger Setup 1.1.0.exe
```

Ключи API в установщик **не** попадают. После установки положи файл `.env`
с `TELEGRAM_API_ID/HASH` в `%APPDATA%\Hao Messenger\.env` — оттуда их
прочитает сервер при запуске. Данные (сессия, кэш) лежат там же, в папке `data`.

## iPhone-приложение (IPA) без Mac

Сборка — в облаке, GitHub Actions (раннер macOS):

- **Build TelegramMod App IPA** (`build-app-ipa.yml`) — обёртка с WebView.
  Запуск вручную или по тегу `app-v*`. Артефакт: `HaoMessenger-ipa`.
- **Build IPA (cloud Mac)** (`build-ipa.yml`) — нативное SwiftUI-демо из
  `Sources/`. Запуск вручную или по тегу `v*`. Артефакт: `TelegramMod-unsigned-ipa`.

IPA неподписанные: ставятся через Sideloadly/AltStore под своим Apple ID
(см. `NO_MAC_RU.md`).

## Структура

```
TelegramMod/
├─ client/                 сервер (server.js) + веб-интерфейс (public/)
├─ desktop/                Electron-обёртка для Windows + установщик
├─ direct/                 прямая версия без Node-сервера (GramJS в браузере)
├─ iphone-wrapper/         iOS-приложение: встроенная direct-версия в WebApp/
│                          + локальный 127.0.0.1-сервер для её файлов
├─ Sources/                SwiftUI-демо (без Telegram) + иконка AppIcon
├─ web/                    статическое веб-демо интерфейса
├─ icon-1024.png           мастер новой иконки (+ производные размеры в client/public)
├─ make_icon.ps1 / .py     генераторы иконки
├─ project.yml             XcodeGen-проект SwiftUI-демо
└─ .github/workflows/      облачная сборка IPA
```

## Честные ограничения

- Веб-клиент (`client/`) и десктоп-приложение крутят сервер на ПК сами/вручную.
  iPhone-приложение и `direct/` сервер на ПК не требуют: GramJS собран
  в локальный `app-bundle.js` (webpack из `direct/app.js`), CDN не нужен.
- Один аккаунт, одна сессия: `client/data/session.txt` — это доступ к твоему
  Telegram. Не публикуй папку `data/` и файл `.env`.
- Бесплатные `api_id/api_hash` с my.telegram.org имеют лимиты Telegram.
- В прямой версии (`direct/`, внутри IPA) вшиты `api_id/api_hash` приложения
  Hao Messenger по просьбе автора — любой может вытащить их из бандла/IPA.
  Если квотой начнут злоупотреблять, пересоздай приложение на
  my.telegram.org и замени ключи в `direct/app.js` (`EMBEDDED_API_*`).
- Ghost Mode может нарушать условия использования Telegram — на твой риск.
- Нативное SwiftUI-приложение в `Sources/` и `web/` — демо интерфейса:
  сообщений в настоящий Telegram оно не отправляет.

## Лицензия

Демонстрационный проект (GPL-3.0). Настоящий мод поверх Telegram-iOS должен
собираться на базе TDLib/Telegram-iOS (GPL) — здесь этого нет.
