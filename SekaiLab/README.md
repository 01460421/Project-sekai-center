# SekaiLab

Project SEKAI 客戶端資源與資料架構研究，以及多人私人伺服器開發。

- 不包含任何遊戲資源、master data 或譜面；只包含分析工具、索引（檔名清單）與研究報告。
- 重建資料：
  - master data 6.8.1：`git -C sekai-master-db-diff archive 421d413b84892a9419dc0e8b7171f07c08a8f577 | tar -x -C assets/masterdata_681`
  - master data 2.8.0：commit `4def0fc8e516d117815c53c407006b528824f36f` → `assets/masterdata_280`
  - 譜面：`tools/extract_charts.py <zip_url> <index_csv> assets/charts_<ver>`（從你持有的資源包讀取）
- 環境：`python3 -m venv .venv && .venv/bin/pip install UnityPy remotezip requests`

文件：PROGRESS.md、FINDINGS.md、RESEARCH.md、ARCHITECTURE.md、UNKNOWN.md、TODO.md。

## 私人伺服器（v0.1）
```
.venv/bin/pip install UnityPy remotezip requests fastapi "uvicorn[standard]" httpx websockets pytest numpy
SEKAI_MASTER=assets/masterdata_681 SEKAI_DB=sekai.db SEKAI_ADMIN_TOKEN=<secret> \
  .venv/bin/uvicorn --app-dir server sekai_server.main:app --port 8000
.venv/bin/python client/sekai_client.py --server http://127.0.0.1:8000 --admin-token <secret> --players 5
.venv/bin/python -m pytest -q tests
```
- `server/sekai_server/calc/` 移植自 xfl03/sekai-calculator，依 LGPL-2.1 授權（見該目錄 LICENSE、DEVIATIONS.md）。
- 協定：`docs/PROTOCOL.md`

### 網頁客戶端
伺服器啟動後用瀏覽器開 `http://<伺服器位址>:8000/`（會轉到 `/app/`）。朋友連同一個網址即可：建立帳號、看卡片與編隊綜合力、加好友、開房／配對、房內聊天、準備、開始、送出成績、看排名與戰績。「管理」頁輸入 `SEKAI_ADMIN_TOKEN` 可發卡、設角色等級。
目前打歌環節是手動輸入判定；下一步接上本站的譜面模擬器（js/csplay.js）。
