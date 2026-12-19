# PROGRESS

## Phase 1 環境（雲端容器，非使用者 Mac）
Ubuntu 24.04 x86_64、~60GB；Python 3.13 / Git / OpenJDK 21 / Node 22；UnityPy 1.25.4 + remotezip 於 .venv。
缺：brew/adb/jadx/Ghidra/7z/AssetRipper；BlueStacks 無法在此檢測。

## Phase 2 資源分析（完成第一輪）
- `tools/remote_zip_index.py` → assets/index/*.csv（不下載整包，讀 zip 中央目錄）
- `tools/remote_fetch.py`（Range + 重試 + CRC）、`tools/sekai_decode.py`
- `tools/analyze_bundles.py` 每分類抽 3 個 → reports/bundles_{681,280}.{json,csv,md}（281/281 成功）
- `tools/inspect_score.py` 譜面檢查
## Phase 3 版本差異（完成第一輪）
- `tools/version_diff.py` → reports/diff_280_681_base.*；CRC 層級全部不同（重新打包），需語意比對。
## Phase 6 公開專案研究 → RESEARCH.md
## 指令重現
```
.venv/bin/python -I tools/remote_zip_index.py <zip_url> assets/index/<name>.csv
.venv/bin/python -I tools/analyze_bundles.py <zip_url> <index.csv> reports/<prefix> 3
.venv/bin/python -I tools/version_diff.py <old.csv> <new.csv> reports/<prefix>
```

## Phase 7 伺服器雛形
- server/sekai_server：FastAPI + SQLite + WebSocket；calc/（LGPL-2.1 移植）；docs/PROTOCOL.md
- tests：test_calc.py、test_server.py、test_live_server.py（真實 uvicorn）→ 13 passed
- client/sekai_client.py：真實網路測試客戶端；5 人房間端到端成功
### 執行
```
SEKAI_MASTER=assets/masterdata_681 SEKAI_DB=sekai.db SEKAI_ADMIN_TOKEN=<secret> \
  .venv/bin/uvicorn --app-dir server sekai_server.main:app --host 0.0.0.0 --port 8000
.venv/bin/python client/sekai_client.py --server http://127.0.0.1:8000 --admin-token <secret> --players 5
.venv/bin/python -m pytest -q tests
```
