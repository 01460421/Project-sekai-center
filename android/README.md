# SEKAI 資源中心 Android App

這是一個 Trusted Web Activity（TWA）外殼，用 Google 的 androidbrowserhelper 製作：打開 App 就是全螢幕的 https://project-sekai-center.com/ 。
App 本身沒有網站內容，網站更新時不用重新發版。

## 功能
- **全螢幕：** 沒有網址列。網站的 `/.well-known/assetlinks.json` 要對得上簽章指紋，才會全螢幕。
- **長按圖示捷徑：** 待機畫面、譜面模擬、活動、圖鑑、工具、我的（桌面通常只顯示前 4 個；部分舊版 Android 一個 App 最多 5 個捷徑，最後的「我的」可能被省略）。
- **譜面模擬器（遊玩）：** 全螢幕、鎖橫向、螢幕常亮都是網頁自己做的（Fullscreen API、Screen Orientation、Screen Wake Lock），
  Chrome 開的 App 直接支援，平常頁面保留狀態列（`DISPLAY_MODE=default`），進遊玩才藏狀態列與導覽列。
  - **更新率：** 有 Chrome 時畫面是 Chrome 畫的，更新率由 Chrome 與系統決定（120 Hz 螢幕在動畫時通常跑滿），App 外殼無法指定也不會限制。
  - **音訊延遲：** 由 Chrome／WebView 的 WebAudio 決定，TWA 外殼沒有可調的設定。
  - **返回：** 返回鍵／手勢交給網站的上一頁（關彈窗、退出全螢幕）。`enableOnBackInvokedCallback=false`，之後調高 targetSdk 也不會變成預測返回而失效。
- **沒有 Chrome 時的 WebView 畫面（`WebViewActivity`）：** 函式庫的 WebView 畫面加強版：不透明主題（不再每格合成後面的桌面）、
  網頁全螢幕時連導覽列一起藏（邊緣滑才暫時出現）、螢幕常亮（WebView 不支援 Wake Lock）、
  要求同解析度裡最高的更新率（部分手機對非白名單 App 預設 60 Hz；離開全螢幕就交還系統），狀態列／導覽列跟著系統深淺色；
  轉向、分割畫面、摺疊機展開都不重建 WebView（遊玩中轉向不會整頁重載）。WebView 不支援鎖橫向，請自己把手機轉橫。
- **通知：** 網站的通知交給 App 顯示（`DelegationService`）。Android 13 以上會跳系統的通知權限對話框。
- **本站連結直接用 App 開：** 已設定 `autoVerify` 的 intent-filter。
- **沒有 Chrome 的手機：** 改用 WebView 開（`FALLBACK_STRATEGY=webview`）。
- **離線播放清單：** 下載的歌放在網站的 Cache Storage，Service Worker 離線時拿出來播。
  - Chrome 開（一般情況）：資料跟手機上的 Chrome 共用同一份。Chrome 給不給「不要清掉」（`navigator.storage.persist()`）是自己判斷的：
    允許本站通知（App 的通知權限會交給 Chrome，算數）、加到主畫面、常來，就會給；沒給的話只有手機空間快滿時才可能被清，不會因為幾天沒開就清。
  - 改用 WebView 開：WebView 本來就支援 Service Worker 與 Cache Storage，資料放在 App 自己的資料夾，清除 App 資料或解除安裝才會消失。
    WebView 不實作 `persist()`（一律回 false），網站會顯示「只有手機空間快滿時才可能被清掉」。
  - 這兩條路都不用改 App 外殼。
- **最低版本：** Android 7.0（minSdk 24，androidbrowserhelper 2.8 的下限）。
- **targetSdk 34：** 不上 Google Play，不受 Play 的 targetSdk 期限限制。調到 35 以上會強制 edge-to-edge（舊版 WebView 的標題列被狀態列蓋住），
  36 以上還會預設預測返回；要調之前先在沒有 Chrome 的手機上測 WebView 畫面。

## 檔案
- `app/src/main/AndroidManifest.xml`：網址、顏色、啟動畫面、捷徑、通知等設定。
- `app/src/main/res/`：圖示、捷徑、啟動畫面由 `python3 tools/build-android.py` 從網站圖示產生，不要手改。
  字串（values*/strings.xml）、顏色（values/colors.xml）是手寫的。
- `../download/sekai-center.apk`：網站上給人下載的那一份。
- `../download/assetlinks.json`：`vercel.json` 把 `/.well-known/assetlinks.json` 導到這裡。

## 編譯
需要 JDK 17 以上與 Android SDK（platform 36、build-tools 35）。Android Gradle Plugin 8.13、Gradle 8.14（wrapper）。

```sh
export ANDROID_HOME=/path/to/android-sdk
export SEKAI_KEYSTORE=/安全的地方/sekai-center-release.jks
export SEKAI_KEYSTORE_PASS='金鑰密碼'
# 選填：SEKAI_KEY_ALIAS（預設 sekai）、SEKAI_KEY_PASS（預設同 SEKAI_KEYSTORE_PASS）
python3 tools/build-android.py
cd android && ./gradlew assembleRelease
cp app/build/outputs/apk/release/app-release.apk ../download/sekai-center.apk
```

## 用 GitHub Actions 編（不用在自己電腦裝 Android SDK）
改到 `android/` 的 PR 會自動跑 `.github/workflows/android-build.yml`（也可以在 Actions 頁手動按 Run workflow）。
產物放在該次執行的 Artifacts（`sekai-center-android`）：APK，加上一個寫著 versionName、大小（KB）、SHA-256 的文字檔。

- **有設定金鑰的 secrets：** 編正式簽章的 release APK（`sekai-center.apk`），
  並用 `apksigner verify --print-certs` 確認簽章憑證的 SHA-256 跟 `download/assetlinks.json` 的指紋一樣；不一樣就讓這次失敗。
- **沒有（fork 來的 PR、還沒設定）：** 只編 debug APK（`sekai-center-debug-unsigned.apk`，debug 金鑰，不能拿去發版），
  log 會寫一行警告，CI 照樣是綠的。
- 金鑰只解到 `$RUNNER_TEMP`（不在 repo 的工作目錄），最後一步不管成功失敗都會刪掉；secrets 不會印進 log。

### 要建立的 secrets（Settings → Secrets and variables → Actions → New repository secret）
由網站管理者自己建，**金鑰與密碼不要貼到聊天、issue、PR 或任何地方**：

| 名稱 | 內容 |
|---|---|
| `ANDROID_KEYSTORE_B64` | .jks 檔的 base64（見下面） |
| `ANDROID_KEYSTORE_PASS` | 金鑰庫密碼 |
| `ANDROID_KEY_ALIAS`（選填） | 金鑰別名，沒設就是 `sekai` |
| `ANDROID_KEY_PASS`（選填） | 金鑰密碼，沒設就跟金鑰庫密碼一樣 |

在自己電腦上把 .jks 轉成 base64，直接貼進 GitHub 的 secret 欄位，不要存成檔案到處放：

```sh
base64 -w0 sekai-center-release.jks          # Linux
base64 -i sekai-center-release.jks | tr -d '\n'   # macOS
```

## 簽章金鑰
**簽章金鑰絕對不能放進這個 repo。**
- 金鑰由網站管理者另外保管。弄丟了就不能再發「可以直接覆蓋安裝」的新版，所有人都得先解除安裝舊版。
- 換金鑰的話，`download/assetlinks.json` 的指紋也要一起換，不然 App 會出現網址列。
- 查指紋：`keytool -list -v -keystore sekai-center-release.jks`，看 `SHA256:` 那一行。

## 發新版
1. 把 `app/build.gradle.kts` 的 `versionCode` 加 1，`versionName` 改成新版號。
2. 照上面的步驟編譯（或下載 android-build 的 Artifact 裡正式簽章的 `sekai-center.apk`），複製到 `download/sekai-center.apk`。
3. 更新 `js/app.js` 的 `ANDROID_APK`（版本、大小 KB、APK 的 SHA-256：`sha256sum download/sekai-center.apk`），
   主站「我的 → 說明與社群 → Android App」就會顯示新版資訊。
