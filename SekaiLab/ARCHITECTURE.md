# ARCHITECTURE（草案，依目前證據）

## 官方架構（推論）
```
Client (Unity IL2CPP)
 ├─ Game API server  ── 帳號、玩家資料、master data(dataVersion)、結算
 ├─ Asset server     ── AssetBundle（混淆標頭）
 └─ Photon Realtime  ── 多人房間/配對/即時同步（multiLiveLobbies.photonLobbyName）
```
## 私服的三個子系統
1. **Game API**：自行開發（FastAPI + SQLite/PostgreSQL）。master data 由 6.8.1 快照匯入。
2. **Asset**：本機提供已持有的資源包，不需改動。
3. **Multiplayer**：客戶端預期 Photon 協定 → 可選方案
   a. 自架 Photon 相容伺服器（需研究協定與授權）
   b. 自訂 WebSocket 房間伺服器 + 自行控制的測試客戶端（先驗證同步邏輯）
## 待確認
- 客戶端如何指定 API / Photon 位址（需 APK：global-metadata 與字串）
- GridlessSekai 採本機攔截而非網路伺服器；若要多人，必須改走網路伺服器

## 目前實作（v0.1）
```
client/sekai_client.py ──HTTP──▶ FastAPI (server/sekai_server/main.py)
        └──────────WS───────▶ /ws/rooms/{id}  ── RoomManager (rooms.py, in-memory)
                                   │                  │
                         calc/ (power, skill)    MasterData (read-only JSON snapshot)
                                   │
                               SQLite (db.py)
```
- 權威伺服器：成績由伺服器依 master totalNoteCount 驗證；玩家養成狀態只由管理 API 修改（經濟系統未實作）。
- 尚不支援官方客戶端連線（需 Photon / API 協定研究）。
