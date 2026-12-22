#!/bin/bash
# iPA build script for TelegramMod
# Runs on macOS with Xcode

set -e

echo "🔨 Building TelegramMod IPA..."

# Change to the project directory
cd "$(dirname "$0")"

# Get the project file
PROJECT="TelegramMod.xcodeproj"
IOS_DIR="ios"

if [ ! -f "$PROJECT" ]; then
    echo "❌ Project file $PROJECT not found!"
    exit 1
fi

# Build configuration
echo "📦 Building project..."

# Use xcodebuild to archive
xcodebuild archive \
    -project "$PROJECT" \
    -scheme "TelegramMod" \
    -configuration Release \
    -derivedDataPath "DerivedData" \
    SYMROOT="build"

if [ $? -ne 0 ]; then
    echo "❌ Build failed!"
    exit 1
fi

# Export IPA
echo "📱 Exporting IPA..."

xcodebuild -exportArchive \
    -derivedDataPath "DerivedData" \
    -exportOptionsPlist "ExportOptions.plist" \
    -exportPath "TelegramMod.ipa"

echo "✅ IPA built successfully: TelegramMod.ipa"