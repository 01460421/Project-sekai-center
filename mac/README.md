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
