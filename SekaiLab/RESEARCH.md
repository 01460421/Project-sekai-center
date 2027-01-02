# RESEARCH：公開專案（2026-12-16，以 git clone 實際讀取原始檔）

| 專案 | commit | 授權 | 內容 | 可重用性 |
|---|---|---|---|---|
| UnknownSekai/GridlessSekai6 | 4182e76 | **AGPL-3.0** | 35 檔：文件 + mods/CUSTOM_CHARTS/builder（Python 自訂譜面打包器）+ base bundle 範本。**無客戶端/伺服器原始碼** | builder 可參考（AGPL：衍生需開源） |
| UnknownSekai/GridlessSekai-Retro | 3b4c826 | **AGPL-3.0** | 5 檔，純文件 | 無程式碼 |
| Sekai-World/sekai-master-db-diff | 7cd6d22（HEAD=7.2.0）、421d413b（=6.8.1） | 無 LICENSE 檔（未確認） | 419 個 master data JSON 表 | 作為資料來源 |
| Sekai-World/sekai-master-api | f929e70 | Apache-2.0 | Go/Gin/PostgreSQL 的 master data **唯讀查詢 API**（給粉絲網站），非遊戲伺服器 | PostgreSQL master-data store 設計可參考 |
| Sekai-World/sekai-assets-updater | 8554f90 | MIT | 從官方資源伺服器下載+解包的管線 | 解包邏輯可參考；下載部分依賴官方，不使用 |

## GridlessSekai6 架構（由文件推得）
- 自帶重新打包的 APK，套件名 `com.utsk.gridlesssekai6`（Retro：`com.sbuga.gridlesssekair`，log tag `OfflineSekaiR`），iOS 另有 IPA → **以修改後的官方客戶端為基礎**，非從零重寫。
- 資源 zip 不解壓，直接放 `/sdcard/Android/data/<pkg>/files/`，啟動時由 app 自行「下載」(解出) 約 23GB。
- 玩家資料在本機：透過「個人簡介留言」輸入 `/give coins …`、`/d 1 1,2,3,4,5` 等指令修改道具與編隊（COMMANDS.md）→ 客戶端內有本機 API 模擬層，指令會被它攔截。
- Master data 指向 sekai-master-db-diff commit `421d413b`（appVersion 6.8.1，dataVersion 6.8.0.61，2026-09-28）。
- builder/encode.py `_encrypt_ab()`：加上 `10 00 00 00`，前 128 bytes 每 8 bytes 前 5 bytes XOR 0xFF —— 與本研究推導的 tools/sekai_decode.py 完全互逆（獨立佐證）。
- v1.1.4 未實作：MySEKAI、Virtual Lives；Issue #66 LAN/VPN 多人仍開啟 → **無多人後端**。

## 結論
- 沒有可直接重用的遊戲伺服器程式碼；兩個 GridlessSekai 皆為二進位發行，且依賴修改過的官方客戶端。
- 可重用：master data（6.8.1 快照）、資源包、SUS 譜面；sekai-master-api 的 PostgreSQL 匯入設計（Apache-2.0）。
