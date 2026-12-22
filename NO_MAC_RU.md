# Как проверить на iPhone БЕЗ Mac

`.ipa` компилируется только iOS SDK (Xcode на macOS), поэтому сборка идёт
в облаке на GitHub Actions. Репозиторий: https://github.com/larililarila/TelegramMod

## 1. Облачная сборка IPA (уже настроена)

Workflow `.github/workflows/build-ipa.yml`:
1. GitHub → репозиторий → вкладка **Actions**.
2. **Build IPA (cloud Mac)** → **Run workflow** (или просто пуш в `main`).
3. После успешной сборки скачай артефакт **TelegramMod-unsigned-ipa**
   (или возьми IPA из GitHub Release, если он опубликован).

## 2. Подпись и установка с Windows

Неподписанный `.ipa` не установится на обычный iPhone. Подписать своим Apple ID:

1. Установи **iTunes** (Microsoft Store) и **Sideloadly** (https://sideloadly.io).
2. Подключи iPhone по USB, перетащи `TelegramMod-unsigned.ipa` в Sideloadly.
3. Введи свой Apple ID (бесплатный аккаунт подписывает на 7 дней) → Start.
4. iPhone: Настройки → Основные → VPN и управление устройством →
   доверься профилю разработчика.

## 3. Веб-демо прямо сейчас (без сборки)

```bash
cd web
npx serve -l 8080     # или: python -m http.server 8080
```

iPhone в той же Wi-Fi сети: Safari → `http://<IP-ПК>:8080` → «Поделиться» →
«На экран Домой». Все функции мода (Ghost Mode, Жидкое стекло) доступны в ⚙️.
