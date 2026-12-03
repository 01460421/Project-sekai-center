# SEKAI 資源中心 Android App

這是一個 Trusted Web Activity（TWA）外殼，用 Google 的 androidbrowserhelper 製作：打開 App 就是全螢幕的 https://project-sekai-center.com/ 。
App 本身沒有網站內容，網站更新時不用重新發版。

## 功能
- **全螢幕：** 沒有網址列。網站的 `/.well-known/assetlinks.json` 要對得上簽章指紋，才會全螢幕。
- **長按圖示捷徑：** 活動、圖鑑、工具、我的。
- **通知：** 網站的通知交給 App 顯示（`DelegationService`）。Android 13 以上會跳系統的通知權限對話框。
- **本站連結直接用 App 開：** 已設定 `autoVerify` 的 intent-filter。
- **沒有 Chrome 的手機：** 改用 WebView 開（`FALLBACK_STRATEGY=webview`）。
- **最低版本：** Android 7.0（minSdk 24，androidbrowserhelper 2.8 的下限）。

## 檔案
- `app/src/main/AndroidManifest.xml`：網址、顏色、啟動畫面、捷徑、通知等設定。
- `app/src/main/res/`：圖示、捷徑、啟動畫面由 `python3 tools/build-android.py` 從網站圖示產生，不要手改。
  字串（values*/strings.xml）、顏色（values/colors.xml）是手寫的。
- `../download/sekai-center.apk`：網站上給人下載的那一份。
- `../download/assetlinks.json`：`vercel.json` 把 `/.well-known/assetlinks.json` 導到這裡。

## 編譯
需要 JDK 17 以上與 Android SDK（platform 36、build-tools 35）。

```sh
export ANDROID_HOME=/path/to/android-sdk
export SEKAI_KEYSTORE=/安全的地方/sekai-center-release.jks
export SEKAI_KEYSTORE_PASS='金鑰密碼'
# 選填：SEKAI_KEY_ALIAS（預設 sekai）、SEKAI_KEY_PASS（預設同 SEKAI_KEYSTORE_PASS）
python3 tools/build-android.py
cd android && ./gradlew assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../download/sekai-center.apk
```

## 簽章金鑰
**簽章金鑰絕對不能放進這個 repo。**
- 金鑰由網站管理者另外保管。弄丟了就不能再發「可以直接覆蓋安裝」的新版，所有人都得先解除安裝舊版。
- 換金鑰的話，`download/assetlinks.json` 的指紋也要一起換，不然 App 會出現網址列。
- 查指紋：`keytool -list -v -keystore sekai-center-release.jks`，看 `SHA256:` 那一行。

## 發新版
1. 把 `app/build.gradle.kts` 的 `versionCode` 加 1，`versionName` 改成新版號。
2. 照上面的步驟編譯，複製到 `download/sekai-center.apk`。
3. 更新 `js/app.js` 的 `ANDROID_APK`（版本、大小 KB、APK 的 SHA-256：`sha256sum download/sekai-center.apk`），
   主站「我的 → 說明與社群 → Android App」就會顯示新版資訊。
