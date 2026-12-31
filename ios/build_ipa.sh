#!/bin/bash
# Сборка неподписанного IPA на Mac с Xcode (проект генерируется XcodeGen
# из project.yml в корне репозитория, как в GitHub Actions workflow).
set -euo pipefail

cd "$(dirname "$0")/.."

if ! command -v xcodegen >/dev/null 2>&1; then
    echo "❌ XcodeGen не найден: brew install xcodegen"
    exit 1
fi
xcodegen generate

rm -rf Payload build
xcodebuild archive \
    -project TelegramMod.xcodeproj \
    -scheme TelegramMod \
    -configuration Release \
    -destination "generic/platform=iOS" \
    -derivedDataPath build/DerivedData \
    -archivePath build/TelegramMod.xcarchive \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO

APP=$(find build/TelegramMod.xcarchive/Products/Applications -maxdepth 1 -name "*.app" | head -1)
echo "App: $APP"
mkdir -p Payload
cp -R "$APP" Payload/
zip -r TelegramMod-unsigned.ipa Payload >/dev/null
rm -rf Payload

echo "✅ Готово: TelegramMod-unsigned.ipa (неподписанный, нужен Sideloadly/AltStore)"
