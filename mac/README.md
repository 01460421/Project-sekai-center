# SEKAI 中心 Mac App

AppKit 原生視窗加 WKWebView（Safari 同一套引擎），打開就是 https://project-sekai-center.com/ 。
App 本身沒有網站內容，網站更新時不用重新發版。整個程式只有 `Sources/App.swift` 一個檔，編好的 DMG 不到 300 KB。

## Mac 專屬功能
- **選單列與快捷鍵：**
  - ⌘1～⌘5 切換今天、活動、圖鑑、工具、我的。
  - ⌘K 站內搜尋，⇧⌘S 待機畫面，⌘R 重新整理。
  - ⌘＋／⌘－／⌘0 縮放（會記住），⌘[ ⌘] 上一頁、下一頁，⌥⌘O 用瀏覽器開這頁，⇧⌘C 拷貝網址。
- **關掉視窗音樂照樣播：** 視窗只是藏起來，點 Dock 圖示叫回來；⌘Q 才是結束。
- **Dock 圖示右鍵選單：** 待機畫面、各空間。
- **站外連結：** 交給預設瀏覽器開。
  - `games.project-sekai-center.com` 等子網域算本站（Discord／Google 登入要從那裡開始）；已經在登入頁時點的連結也留在 App 裡，登入完才轉得回來。
  - 1.0.0 會把登入按鈕交給瀏覽器開，App 裡登不進去；1.0.1 修好。
- **離線播放清單：** 播放清單的「下載這個清單」在 App 裡也能用，沒網路照樣播。
  - macOS 的 WKWebView 本來就能用 Service Worker，**不需要** App-Bound Domains：WebKit 原始碼裡 `ENABLE_APP_BOUND_DOMAINS` 只在 iOS 開，
    Service Worker 的權限檢查在 macOS 一律通過。所以 Info.plist 不加 `WKAppBoundDomains`（在 macOS 不會生效，萬一生效反而會擋掉登入頁）。
  - 資料存在 App 自己的網站資料（`~/Library/WebKit/com.projectsekaicenter.mac`），跟 Safari 分開。
    WebKit 在一般 App 裡不給 `persist()`，但網站把 Mac App 當成持久儲存、不顯示「可能被清掉」的提醒：
    App 裡只有本站一個網站，不會被別的網站擠掉；Safari 那種「7 天沒互動就清」只看有沒有點過本站，用 App 就一定有。
    容量上限：較新的 macOS（Safari 17 那一代以後）是磁碟的 15%（WebKit 給一般 App 的預設）；更舊的 macOS 規則不同，可能比較小。
- **下載：** 分享圖卡等存到「下載」資料夾，並在 Finder 標出來。
- **觸控板：** 雙指左右滑是上一頁、下一頁。
- **網址：** `sekaicenter://db/songs` 這種網址會直接在 App 裡開到對應的頁。
- **選單語言：** 照系統語言顯示繁中、日文或英文。
- **網站辨識：** 網站看得出自己在 App 裡（html 有 `in-mac-app` class），下載頁會改顯示「你已經在用 App」。
- **最低版本：** macOS 12 Monterey；Apple 晶片與 Intel 都能跑（universal）。

## 檔案
- `Sources/App.swift`：整個 App。
- `Info.plist`：套件資訊。版本號由 `build.sh` 從 `VERSION` 填進去。
- `AppIcon-1024.png`：Mac 規格的圖示（824px 圓角方塊加陰影），`build.sh` 會縮成 .icns。
- `build.sh`：編譯、簽章、打包 DMG。
- `../download/SEKAI-Center-mac.dmg`：網站上給人下載的那一份。

## 編譯
在 Mac 上（需要 Xcode 或 Command Line Tools）：

```sh
bash mac/build.sh        # 產出 mac/build/SEKAI-Center-mac.dmg
```

不在 Mac 上也行：改到 `mac/` 的 PR 會自動跑 `.github/workflows/mac-build.yml`，在 GitHub 的 macOS 機器上編譯。
它會順便確認 App 打得開，然後把 DMG 放在該次執行的 Artifacts（`sekai-center-mac`）。

## 簽章與 Gatekeeper
- 目前用 **ad-hoc 簽章**，沒有付費的 Apple Developer ID，所以沒有經過 Apple 公證（notarize）。
- 使用者第一次打開時，macOS 會說「無法驗證開發者」。
- 要到「系統設定 → 隱私權與安全性」按「強制打開」，之後就不會再問。下載頁有圖解。
- 之後如果有 Apple Developer 帳號（每年 99 美元）：
  - 在 `build.sh` 把 `--sign -` 換成 Developer ID 憑證。
  - 再加上 `xcrun notarytool submit` 和 `xcrun stapler staple`，就不會再跳警告。
  - 憑證與密碼放 GitHub Secrets，**不要放進 repo**。

## 發新版
1. 改 `VERSION`。
2. 讓 mac-build 跑完，下載 Artifact 裡的 DMG，放到 `download/SEKAI-Center-mac.dmg`。
3. 更新 `js/app.js` 的 `MAC_APP`：
   - 版本。
   - 大小（KB）。
   - SHA-256：`sha256sum download/SEKAI-Center-mac.dmg`。
