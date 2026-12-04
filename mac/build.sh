#!/bin/bash
# 編譯 SEKAI 中心 Mac App：arm64＋x86_64 universal、ad-hoc 簽章、打包成 DMG（拖進「應用程式」那種）。
# 要在 macOS 上跑（需要 Xcode 或 Command Line Tools）；GitHub Actions 的 .github/workflows/mac-build.yml 也是跑這支。
# 產物：mac/build/SEKAI-Center-mac.dmg（網站上給人下載的是 download/SEKAI-Center-mac.dmg，見 mac/README.md）
set -euo pipefail
cd "$(dirname "$0")"
VER=$(tr -d '[:space:]' < VERSION)
BUILD=${BUILD_NUMBER:-1}
NAME="SEKAI 中心"
APP="build/$NAME.app"
rm -rf build
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/AppIcon.iconset build/dmg

SDK=$(xcrun --sdk macosx --show-sdk-path)
for arch in arm64 x86_64; do
  xcrun swiftc -O -whole-module-optimization -target "$arch-apple-macos12.0" -sdk "$SDK" \
    -framework Cocoa -framework WebKit Sources/*.swift -o "build/SEKAICenter-$arch"
done
lipo -create build/SEKAICenter-arm64 build/SEKAICenter-x86_64 -output "$APP/Contents/MacOS/SEKAICenter"

sed -e "s/__VER__/$VER/" -e "s/__BUILD__/$BUILD/" Info.plist > "$APP/Contents/Info.plist"
plutil -lint "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"

# 圖示：AppIcon-1024.png（Mac 規格：824px 圓角方塊＋陰影，放在 1024 畫布中央）縮成各尺寸
for s in 16 32 128 256 512; do
  sips -z $s $s AppIcon-1024.png --out "build/AppIcon.iconset/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  sips -z $d $d AppIcon-1024.png --out "build/AppIcon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns build/AppIcon.iconset -o "$APP/Contents/Resources/AppIcon.icns"

# ad-hoc 簽章（沒有付費 Apple 開發者帳號的簽法）：Apple 晶片的 Mac 一定要有簽章才跑得動；
# 第一次打開會被 Gatekeeper 擋，要到「系統設定 → 隱私權與安全性」按「強制打開」（下載頁有圖解）
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"
lipo -info "$APP/Contents/MacOS/SEKAICenter"

cp -R "$APP" build/dmg/
ln -s /Applications build/dmg/Applications
hdiutil create -volname "$NAME" -srcfolder build/dmg -ov -format UDZO -imagekey zlib-level=9 build/SEKAI-Center-mac.dmg
ls -la build/SEKAI-Center-mac.dmg
shasum -a 256 build/SEKAI-Center-mac.dmg
