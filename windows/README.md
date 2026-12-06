# SEKAI 中心 Windows App

WinForms 視窗加 WebView2（Microsoft Edge 同一套引擎），打開就是 https://project-sekai-center.com/ 。
App 本身沒有網站內容，網站更新時不用重新發版。程式碼在 `Sources/`（三個檔），用 C#／.NET 8 寫。

## Windows 專屬功能
- **快捷鍵：**
  - Ctrl+1～Ctrl+5 切換今天、活動、圖鑑、工具、我的。
  - Ctrl+K 站內搜尋，Ctrl+Shift+S 待機畫面，Ctrl+R 或 F5 重新整理，F11 全螢幕。
  - Ctrl+加號／Ctrl+減號／Ctrl+0 縮放（Ctrl+滾輪也行，都會記住），Alt+← Alt+→ 上一頁、下一頁。
- **關掉視窗音樂照樣播：** 視窗只是收到通知區域（工作列右下角）；點圖示叫回來，右鍵 →「結束」才是真的結束。
- **通知區域圖示的右鍵選單：** 待機畫面、各空間、打開、結束。
- **站外連結：** 交給預設瀏覽器開。`games.project-sekai-center.com` 等子網域算本站（Discord／Google 登入），在登入頁裡點的也留在 App 裡。
- **下載：** 分享圖卡等存到「下載」資料夾，下載完在檔案總管標出來。
- **網址：** 安裝程式會登錄 `sekaicenter://`，`sekaicenter://db/songs` 這種網址直接在 App 裡開到對應的頁；App 已經開著就交給開著的那個。
- **只開一個：** 再打開一次只會叫回原本的視窗。
- **記住視窗：** 位置、大小、是否最大化與縮放比例（外接螢幕拔掉時會改開在主螢幕中央）。
- **選單語言：** 照系統語言顯示繁中、日文或英文。
- **網站辨識：** 網站看得出自己在 App 裡（html 有 `in-win-app` class、User-Agent 有 `SEKAICenterWin/版本`），下載頁會改顯示「你已經在用 App」。
- **離線播放清單不會被清掉：** 資料（登入、設定、下載的歌）在 `%LOCALAPPDATA%\SEKAICenter\WebView2`，App 專用、不跟瀏覽器共用。
  - 清瀏覽器的資料、Windows 的「儲存空間感知」都不會動到；更新、重新安裝也不會。
  - 網站把 Windows App 當成持久儲存，不顯示「可能被清掉」的提醒。唯一的例外是 Chromium 引擎本身在磁碟幾乎全滿時的保護機制。
  - 解除安裝時會問要不要一起刪，預設保留。
- **最低版本：** Windows 10／11 x64（ARM64 的 Windows 11 用模擬執行）。需要 WebView2 執行階段：Windows 11 與大部分 Windows 10 已經有，沒有的話安裝程式會裝。

## 檔案
- `Sources/Program.cs`：啟動、只開一個、命令列網址。
- `Sources/MainForm.cs`：視窗、WebView2、快捷鍵、通知區域、下載、站外連結。
- `Sources/Support.cs`：介面語言、網址規則、資料夾、設定檔（`%LOCALAPPDATA%\SEKAICenter\settings.json`）。
- `SekaiCenter.csproj`、`app.manifest`：專案設定。版本號從 `VERSION` 讀。
- `AppIcon.ico`：從網站圖示（`icons/icon.svg`）畫的，`python3 windows/make-icon.py` 重產（要 Pillow）。
- `installer/SekaiCenter.iss`：Inno Setup 安裝程式腳本。
- `../download/SEKAI-Center-windows-setup.exe`：網站上給人下載的那一份（第一版上架前還沒有，下載頁顯示「即將推出」）。

## 編譯
在 Windows 上（需要 .NET 8 SDK 與 Inno Setup 6）：

```powershell
dotnet publish windows/SekaiCenter.csproj -c Release -o windows/build/publish -p:DebugType=none
Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile windows/build/MicrosoftEdgeWebview2Setup.exe
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /DAppVer=$((Get-Content windows/VERSION -Raw).Trim()) windows/installer/SekaiCenter.iss
# 產出 windows/build/SEKAI-Center-windows-setup.exe
```

不在 Windows 上也行：改到 `windows/` 的 PR 會自動跑 `.github/workflows/win-build.yml`，在 GitHub 的 Windows 機器上編譯。
它會確認 App 打得開（網頁引擎起得來、5 秒沒有當掉），把安裝程式裝起來、檢查捷徑與 `sekaicenter://`、再解除安裝一次，
然後把產物放在該次執行的 Artifacts（`sekai-center-windows`）：
- `SEKAI-Center-windows-setup.exe`：安裝程式。
- `SEKAI-Center-windows-portable.zip`：免安裝版（解壓縮就能跑；不會登錄 `sekaicenter://`、沒有開始功能表捷徑）。
- `SEKAI-Center-windows.txt`：版本、大小（KB）、SHA-256。

Linux／Mac 上可以用 `dotnet build windows/SekaiCenter.csproj` 檢查有沒有編譯錯誤（`EnableWindowsTargeting`），但跑不起來。

## 大小
.NET 8 執行環境整包帶著（使用者不用另外裝 .NET），所以安裝程式比 Mac 版大很多，大約 45～60 MB；裝好約 150 MB。
WinForms 不支援 .NET 的裁剪（trim），這是目前的下限。

## 安裝程式做的事
- 裝在 `%LOCALAPPDATA%\Programs\SEKAICenter`：**不用系統管理員權限**、不跳 UAC，只裝給目前的使用者。
- 開始功能表捷徑；桌面捷徑可選（預設勾）。
- 登錄 `sekaicenter://`（`HKCU\Software\Classes\sekaicenter`）。
- 這台電腦沒有 WebView2 執行階段才跑微軟的 Evergreen 引導程式裝起來（安裝程式裡帶著引導程式，執行階段本身由它從微軟下載）。
- 正在執行的 App（含收在通知區域的）會先關掉再更新。
- 解除安裝：「設定 → 應用程式」找 SEKAI 中心。會問要不要連登入狀態、設定與離線下載（`%LOCALAPPDATA%\SEKAICenter`）一起刪，預設保留。

## 簽章與 SmartScreen
- 目前**沒有程式碼簽章**。使用者下載後第一次打開安裝程式，Windows 會跳「Windows 已保護您的電腦」（SmartScreen）。
- 要按「其他資訊」→「仍要執行」，之後就不會再問。下載頁有圖解。
- 瀏覽器（Edge、Chrome）下載時也可能說「不常下載」：在下載清單按「保留」。
- 之後如果要簽章：
  - 買程式碼簽章憑證（OV／EV），或用 Azure Trusted Signing。
  - 在 win-build 用 `signtool sign /fd sha256 /tr <時間戳記伺服器> /td sha256` 簽 `SEKAICenter.exe` 與安裝程式
    （Inno Setup 可用 `SignTool=` 設定自動簽解除安裝程式）。
  - 憑證與密碼放 GitHub Secrets，**不要放進 repo**。

## 發新版
1. 改 `VERSION`。
2. 讓 win-build 跑完，下載 Artifact 裡的 `SEKAI-Center-windows-setup.exe`，放到 `download/SEKAI-Center-windows-setup.exe`。
3. 更新 `templates/windows.html` 開頭的 `WIN_APP` 那段（`data-ready`、版本、大小、SHA-256，數字照 Artifact 裡的 `SEKAI-Center-windows.txt`）：
   - `data-ready="1"`（第一次上架時把 0 改成 1，下載按鈕才會出現，不然顯示「即將推出」）。
   - `wdl-v`（兩處）：版本，例如 `v1.0.0`；`wdl-mb`：安裝程式大小（MB，txt 裡的 KB ÷ 1024，取一位小數）。
   - SHA-256：`sha256sum download/SEKAI-Center-windows-setup.exe`。
