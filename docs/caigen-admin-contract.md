# 菜根機器人 × 網站「機器人管理」API 合約

給菜根機器人（Python）作者。讀完這份就能實作，不需要看網站的原始碼。

- 適用版本：網站 Worker 已上線 `own:1`／`as=` 支援（`worker/src/car.js`）；網站變數 `CAIBOT_OWNER` 預設 `"0"`。
- 用語：**網站**＝站台的 Cloudflare Worker（代理與「機器人管理」頁）；**擁有者**＝網站認定的機器人擁有者（站台管理員，可再用名單釘住）；**伺服器管理員**＝菜根自己判定為某個 `gid` 的 `admin` 的人；`gid`＝Discord 伺服器 id 或 QQ 車隊 `qqg_…`。
- 「必須」是驗收條件；「建議」可以不做，但請在回覆中說明。

## 1. 概要：網站會呼叫什麼、為什麼

網站新增「機器人管理」頁（`/me/account/botadm`）。菜根的部分分兩種人：

| 誰 | 想做的事 | 網站呼叫的菜根 API | 新／舊 |
|---|---|---|---|
| 擁有者 | 看菜根所在的**所有**伺服器、封鎖名單、可復原的資料 | `GET /api/owner/guilds` | 新 |
| 擁有者 | 看某個伺服器的概況（給確認畫面用） | `GET /api/owner/guild?gid=` | 新 |
| 擁有者 | 讀／改菜根的線上狀態（online／idle／dnd + 活動文字） | `GET`／`POST /api/owner/presence` | 新 |
| 擁有者 | 讓機器人離開、清除資料、復原、封鎖、解除封鎖 | `POST /api/owner/guild` | 新 |
| 擁有者 | 以「管理員」身分打開**任何一個**伺服器的車隊頁，讀寫全部設定與功能 | 既有的各伺服器端點（`/api/state`、`/api/setting`、`/api/tags`…）加上 `as=<gid>` | 舊端點＋新參數 |
| 擁有者 | 在自己的車隊清單裡看到正在代管的伺服器 | `GET /api/car/me?as=<gid>` | 舊端點＋新參數 |
| 伺服器管理員 | 讓機器人離開自己的伺服器、清除自己伺服器的資料 | `POST /api/guild` | 新 |
| 伺服器管理員 | 改設定 | 不變：連到既有車隊頁的設定分頁（`/api/state` + `/api/setting`） | 舊 |

每個設定鍵都已經能用既有的 `/api/state`（讀）與 `/api/setting`（寫）處理，所以**不新增設定 API**；擁有者透過 `as=<gid>` 沿用它們。

網站在呼叫前自己會做：登入檢查、Origin 檢查、擁有者判定、限流（寫入 60 次／10 分鐘、破壞性動作 10 次／小時，每人）、**先寫稽核紀錄再送出**（寫不進去就不送）、`confirm` 確認文字的初步比對。這些都只是第一層；菜根必須自己再判一次（第 2、4 節）。

## 2. 驗證與擁有者辨識

### 2.1 簽章（與現在完全相同，沒有改格式）

| 標頭 | 內容 |
|---|---|
| `X-Caibot-Ts` | Unix 時間（**秒**），十進位 |
| `X-Caibot-Nonce` | 32 個小寫 hex |
| `X-Caibot-Ident` | 身分 JSON 的 UTF-8 位元組做 base64url（**無** `=` padding） |
| `X-Caibot-Ip` | 使用者 IP；網站內部呼叫時可能是空字串 |
| `X-Caibot-Sig` | 64 個小寫 hex |
| `Content-Type` | 只在有 body 時才有 |
| `Accept` | `application/json` |

```
signed_string = "v1\n{METHOD}\n{PATH_AND_QUERY}\n{TS}\n{NONCE}\n{IDENT}\n{IP}\n{BODY_SHA256}"
sig           = lowercase_hex( HMAC-SHA256( CAIBOT_BRIDGE_SECRET.strip(), signed_string ) )
```

- UTF-8、以 `\n` 連接、沒有結尾換行；`METHOD` 大寫；`IDENT`、`IP` 是標頭的原字串（不是解碼後）。
- `PATH_AND_QUERY`：收到的原始路徑加 query（例如 `/api/state?gid=123&car=1&as=123`），**不可**重新編碼或重排（aiohttp 用 `request.raw_path`）。`as` 是 query 的一部分，因此也在簽章範圍內。
- `BODY_SHA256`：原始 body 位元組的 sha256 hex；沒有 body 時是 `sha256("")` = `e3b0c442…b855`。
- `|now − ts| > 60` 秒 → 拒絕；nonce 在 120 秒內重複 → 拒絕；比較用常數時間（`hmac.compare_digest`）。
- 驗證失敗：401 `{"ok":false,"error":"bad_signature","why":…}`（現行行為）。

### 2.2 身分 JSON 與 `own`

```
{"v":1,"uid":<站上使用者 id>,"name":…,"dc":<Discord id|null>,"dn":<Discord 名稱|null>,"qq":[{"g","m","n"}…]}
擁有者呼叫時：                                                          … ,"own":1}   ← 永遠是最後一個鍵
```

- `own` 只會在網站確認呼叫者是擁有者、且網站變數 `CAIBOT_OWNER="1"` 時出現；其他情況 ident 跟現在**逐位元組相同**。
- 不認得的 ident 鍵**必須忽略**（不可因多一個鍵就拒絕或 401）。
- `own` 有效的唯一形式是整數 `1`。`true`、`"1"`、`1.0` 一律視為沒有。
- 擁有者的 `dc` 可能是 `null`、`qq` 可能是 `[]`（擁有者不一定綁定任何帳號，網站對擁有者不要求身分）。

### 2.3 擁有者判定（菜根端，必須）

```
is_owner = 簽章有效 AND ident.own 是整數 1 AND ident.uid ∈ CAIBOT_OWNER_UIDS
```

| 規則 | 說明 |
|---|---|
| `CAIBOT_OWNER_UIDS` 必設 | 菜根環境變數，逗號或空白分隔的**站上使用者 id**（ident 的 `uid`，網站擁有者會提供）。未設或空白 → 沒有任何人是擁有者（fail closed）。 |
| 永遠不在沒有有效簽章時相信 `own` | `own` 只能來自已驗證簽章的 `X-Caibot-Ident`；query、body、其他標頭裡的 `own` 一律忽略。 |
| `own:1` 但 uid 不在名單 | 403 `{"error":"此功能僅限機器人擁有者","need":"owner"}`，不降級成一般請求處理。 |
| 擁有者判定每次請求都重算 | 不要快取「這個 uid 是擁有者」。 |

### 2.4 授權總表

| 請求 | 需要 | 不符合時 |
|---|---|---|
| `/api/owner/*` | `is_owner` | 403 `need:'owner'` |
| 各伺服器端點，沒有 `as` | 跟現在一樣由 `dc`／`qq` 推導角色；**`own:1` 本身不提升任何權限** | 現行 403 |
| 各伺服器端點，有 `as=<gid>` | `is_owner`，且這次請求要動的伺服器就是 `as` | 403 `need:'owner'`（非擁有者）或 403 `{"error":"as 與 gid 不一致"}` |
| `GET /api/car/me?as=<gid>` | `is_owner` 才附加該伺服器；否則忽略 `as` | 回一般清單 |
| `POST /api/guild` | 呼叫者是 `gid` 的 `admin`（現行規則）；**不接受 `own`／`as` 提升** | 403 `{"error":"此功能僅限管理員","role":…,"need":"admin"}` |

### 2.5 驗證虛擬碼（Python 風格）

```python
import base64, hashlib, hmac, json, os, re, time

OWNER_UIDS = {s for s in re.split(r'[\s,]+', os.environ.get('CAIBOT_OWNER_UIDS', '')) if s}
SEEN = {}  # nonce -> 到期時間（秒）；120 秒後清掉

def b64url_decode(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))

def verify(request, body: bytes):
    h = request.headers
    ts, nonce = h.get('X-Caibot-Ts', ''), h.get('X-Caibot-Nonce', '')
    ident_s, ip = h.get('X-Caibot-Ident', ''), h.get('X-Caibot-Ip', '')
    sig = h.get('X-Caibot-Sig', '').lower()
    if not (ts.isdigit() and re.fullmatch(r'[0-9a-f]{32}', nonce) and re.fullmatch(r'[0-9a-f]{64}', sig)):
        return deny('format')
    now = int(time.time())
    if abs(now - int(ts)) > 60:
        return deny('stale')
    signed = '\n'.join(['v1', request.method.upper(), request.raw_path, ts, nonce,
                        ident_s, ip, hashlib.sha256(body).hexdigest()])
    want = hmac.new(SECRET.strip().encode(), signed.encode('utf-8'), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, want):
        return deny('sig')
    if SEEN.get(nonce, 0) > now:
        return deny('replay')
    SEEN[nonce] = now + 120
    ident = json.loads(b64url_decode(ident_s).decode('utf-8')) if ident_s else {}
    own = ident.get('own')                      # 其他不認得的鍵：忽略
    claims_owner = type(own) is int and own == 1  # True / "1" 都不算
    is_owner = claims_owner and str(ident.get('uid', '')) in OWNER_UIDS
    return Caller(ident=ident, claims_owner=claims_owner, is_owner=is_owner)

def role_for(caller, gid, request, body_json):
    """各伺服器端點用；as 規則見第 4.1 節"""
    as_gid = request.query.get('as')
    if as_gid is not None:
        if not caller.is_owner:
            if caller.claims_owner:
                raise Forbidden({'error': '此功能僅限機器人擁有者', 'need': 'owner'})
            as_gid = None                        # 非擁有者帶 as：忽略，照一般請求
        elif gid != as_gid or (isinstance(body_json, dict) and 'gid' in body_json and str(body_json['gid']) != as_gid):
            raise Forbidden({'error': 'as 與 gid 不一致'})
        else:
            return 'admin'                      # 只對 as 這一個伺服器
    return existing_role(caller.ident, gid)     # 現行規則（Discord 權限 / QQ）
```

## 3. 共通約定

| 項目 | 規則 |
|---|---|
| 路徑 | 都在 `/api` 下；簽章同 2.1 |
| id | 所有 id（`gid`、使用者、頻道）在 JSON 裡一律是**字串**（新端點不要回 19 位數字） |
| 回應 | 一律 JSON，`Content-Type: application/json`（錯誤也是）。非 JSON 的回應網站會當成「機器人未更新」或「回應格式不正確」 |
| 錯誤 | `{"error":"<給操作者看的繁中句子>", …額外欄位}` |
| 慢工作 | 200 `{"ok":true,"pending":true,"msg":…}`（同合約 C1）；網站記為成功 |
| 時間 | 秒級 Unix 時間（整數）；沒有則 `null` |
| 逾時 | 網站最多等 20 秒；超過算「結果不確定」。超過 10 秒的工作請回 `pending` |
| body 上限 | 256 KiB（網站端） |
| 未知路徑 | **維持純文字 404**（見第 6 節，增量上線靠它） |
| 紀錄 | 擁有者的寫入請寫進該伺服器既有的 `/log`，`who` 建議標成「<name>（機器人擁有者）」 |
| 網頁在線（C3） | `as` 模式的擁有者**建議不要**出現在該伺服器的 `/online` 網頁名單 |

## 4. 端點

### 4.1 `as=<gid>`：擁有者代管單一伺服器

網站只在 ident 含 `own:1` 時才會轉送 `as`（非擁有者帶的 `as` 網站會先拿掉）。網站已保證：`as` 只出現一次、符合 gid 格式、query 的 `gid` 與 body 頂層的 `gid` 都等於 `as`；每次 `as` 寫入都已寫進網站稽核。

| 規則 | 說明 |
|---|---|
| 範圍 | 在**既有的各伺服器端點**上，擁有者被視為 `as` 這一個 `gid` 的 `admin`（`role:'admin'`），不需要是 Discord 成員或 QQ 群成員 |
| 只限一個伺服器 | 任何會動到其他伺服器的參數（例如 `target_gid`、`/bridge` 的 `channel {target_gid}`、`join {code}` 牽涉的對方）**不得**套用擁有者權限：對方伺服器照呼叫者原本的身分判斷。網站**不檢查** `target_gid` |
| 菜根仍要自己確認 | `gid` 存在、機器人在（或仍有資料）；不存在 → 404 `{"error":"找不到伺服器"}` |
| 沒有 `own` | 行為完全不變 |
| `/api/owner/*` | 不使用 `as` |

`GET /api/car/me?as=<gid>`（擁有者）：回傳照舊（呼叫者自己的車隊），另外在 `guilds` 末尾附加：

```json
{"gid":"<as>","name":"…","role":"admin","cars":[{"no":1,"name":"…"}],"peek":true}
```

已在清單裡的就把那一筆改成 `role:'admin', peek:true`，不要重複。`as` 指向菜根不認識的伺服器 → 不附加（清單照舊）。

### 4.2 `GET /api/owner/guilds?q=&offset=&limit=`（擁有者）

| 參數 | 說明 |
|---|---|
| `q` | 選填；名稱或 gid 子字串，不分大小寫 |
| `offset`, `limit` | 選填；預設 `0`、`100`；`limit` 上限由菜根決定（建議 200），但 `total` 必須是篩選後的總數 |

```json
{
  "guilds": [{"gid":"…","name":"…","kind":"dc","icon":"https://…","members":123,
              "owner_name":"…","joined_at":1700000000,"cars":[{"no":1,"name":"…"}],
              "blocked":false,"last_active":1700000000}],
  "total": 1,
  "blocked": [{"gid":"…","name":"…","reason":"…","by":"…","at":1700000000}],
  "trash":   [{"gid":"…","name":"…","at":1700000000,"by":"…","until":1700604800}]
}
```

`kind` 為 `'dc'` 或 `'qq'`；`icon` 可省略。`blocked`、`trash` 是全部（不分頁）。

### 4.3 `GET /api/owner/guild?gid=`（擁有者）

```json
{
  "guild": {"gid":"…","name":"…","kind":"qq","icon":"…","members":40},
  "data":  {"members":40,"schedule_days":12,"seidan":2,"tags":8,"log":350},
  "can":   {"leave":false,"clear":true,"restore":false,"block":true}
}
```

- `data`：各類資料筆數，網站顯示在確認畫面（「將清除 40 位成員、12 天班表…」）。
- `can.leave:false`：QQ 群無法用 API 退出時。`can.restore`：只有該 gid 有 7 天內的備份時為 `true`。
- 菜根已離開但仍有資料的伺服器也要能查到；完全不認識 → 404 `{"error":"找不到伺服器"}`。

### 4.4 `GET`／`POST /api/owner/presence`（擁有者，機器人全域）

`POST` body（二選一）：

```json
{"status":"online","activity":{"type":"watching","text":"班表"}}
{"reset":true}
```

| 欄位 | 允許值 |
|---|---|
| `status` | `online` \| `idle` \| `dnd`（不提供 `invisible`） |
| `activity.type` | `''`（無）\| `playing` \| `listening` \| `watching` \| `competing` \| `custom` |
| `activity.text` | ≤ 128 字，去掉控制字元；`type:''` 時忽略 |
| `reset:true` | 回到菜根自己的預設值 |

`GET` 與 `POST` 回同一形狀：

```json
{"status":"online","activity":{"type":"watching","text":"班表"},
 "default":{"status":"online","activity":{"type":"playing","text":"…"}},
 "applied":true,"guild_count":57,"latency":0.084,"version":"…"}
```

- 必須持久化，斷線重連後自動重新套用。`applied:false`＝已儲存但目前沒連上 Discord。`latency`（秒）、`version` 可省略。
- 不合法 → 400 `{"error":"…"}`。

### 4.5 `POST /api/owner/guild`（擁有者，破壞性動作）

```json
{"action":"leave","gid":"123456789012345678","confirm":"345678","reason":"…","force":false,"op_id":"<uuid>"}
```

| `action` | 效果 | 必要欄位 | 復原 |
|---|---|---|---|
| `leave` | 機器人離開；資料保留 | – | 無（重新邀請） |
| `clear` | **先備份**再刪除該伺服器的所有資料；備份保留 7 天 | – | `restore` |
| `restore` | 把 7 天內的備份放回 | 已有新資料時需 `force:true`（目前資料會被覆蓋） | – |
| `block` | 加入封鎖名單，然後離開；被重新邀請時自動再離開、不服務 | `reason`（1–200 字） | `unblock` |
| `unblock` | 從封鎖名單移除（不會自動回來，需要重新邀請） | – | – |

成功：`{"ok":true,"msg":"…","undo_until":1700604800}`（`undo_until` 只在 `clear` 時）或 `{"ok":true,"pending":true,"msg":"…"}`。重複同一個 `op_id` → 回第一次的結果（可加 `"already":true`）；`leave` 一個已離開的伺服器 → `{"ok":true,"already":true,"msg":…}`。

### 4.6 `POST /api/guild`（伺服器管理員，自己的伺服器）

```json
{"action":"clear","gid":"123456789012345678","confirm":"我的車隊","op_id":"<uuid>"}
```

- 只接受 `leave`、`clear`；**永遠不接受** `block`／`unblock`／`restore`（→ 400 `{"error":"unknown action"}`）。
- 只能對呼叫者是 `admin` 的 `gid`，用現行角色規則判定；`own`／`as` 在這裡不提升權限。
- 回應、確認規則、`op_id` 冪等同 4.5；同時寫進該伺服器既有的 `/log`。
- `op_id` 網站可能會帶，也可能不帶；請容忍兩者。

### 4.7 錯誤碼（新端點）

| 狀態 | body | 情況 |
|---|---|---|
| 401 | `{"ok":false,"error":"bad_signature","why":…}` | 簽章（現行） |
| 403 | `{"error":"此功能僅限機器人擁有者","need":"owner"}` | 非擁有者打 `/api/owner/*`，或 `own:1` 但 uid 不在名單 |
| 403 | `{"error":"此功能僅限管理員","role":…,"need":"admin"}` | `/api/guild` 非管理員（現行格式） |
| 403 | `{"error":"as 與 gid 不一致"}` | 4.1 |
| 400 | `{"error":"確認文字不符"}` | 第 5 節 |
| 400 | `{"error":"…","unsupported":true}` | 這個伺服器不支援這個動作（例如 QQ 群 `leave`） |
| 400 | `{"error":"unknown action"}` / `{"error":"…"}` | 參數錯誤、`block` 缺 `reason` |
| 404 | `{"error":"找不到伺服器"}`（JSON） | gid 不存在 |
| 404 | `{"error":"沒有可復原的資料"}`（JSON） | `restore` 沒有 7 天內的備份 |
| 409 | `{"error":"…","already":true}` | 已封鎖再封鎖等 |
| 409 | `{"error":"…","has_data":true}` | `restore` 時已有新資料且沒有 `force` |

注意：**有路由但找不到資源的 404 一定要回 JSON**；純文字 404 會被網站當成「機器人未更新」。

## 5. 冪等、確認文字、限制

| 項目 | 規則 |
|---|---|
| `op_id` | 網站稽核紀錄的 id（UUID 字串，36 字）。同一個 `op_id` 再來一次必須不重做、回第一次的結果。建議記住最近至少 50 筆、至少 10 分鐘 |
| 確認文字 `confirm` | 接受下列任一：(a) 伺服器名稱，兩邊都做 Unicode NFC 正規化並去頭尾空白後**完全相等**；(b) `gid` 的**最後 6 個字元**。不符 → 400 `{"error":"確認文字不符"}`。這是防手誤，不是安全機制；網站已先比對過一次，菜根仍必須再比對 |
| 網站畫面要求哪一種 | 名稱 ≤ 32 字且只含字母、數字、中日韓文字、空白時要求名稱，否則要求末 6 碼（菜根兩種都要接受） |
| `reason` | ≤ 200 字；`block` 必填 |
| `activity.text` | ≤ 128 字 |
| 備份 | `clear` 的備份保留 7 天，之後可自動刪除；`trash[].until` = 備份到期時間 |
| 限流 | 網站已限流；菜根可自行再加，超過回 429 `{"error":"…"}` |

## 6. 菜根還沒更新時網站的行為（可以分批上線）

網站把**純文字 404**（非 JSON）轉成 404 `{"error":"bot_not_updated"}`，畫面顯示「機器人尚未更新，這部分功能暫時無法使用」，其他功能照常。因此每個端點可以獨立上線。

| 菜根狀態 | 網站 `CAIBOT_OWNER` | 結果 |
|---|---|---|
| 完全沒更新 | `"0"` | 伺服器管理員：設定照常（連到車隊頁）；離開／清除顯示「尚未更新」。擁有者功能顯示「尚未啟用」，ident 完全不變 |
| 只做了 `/api/guild` | `"0"` | 伺服器管理員的離開／清除可用 |
| 做了 `/api/owner/*`、`as`、`CAIBOT_OWNER_UIDS` | `"0"` | 還不會被呼叫；可以先用第 8 節的向量自測 |
| 同上，並通過第 7 節驗收 | `"1"` | 擁有者功能全開；缺哪個端點，只有那一塊顯示「尚未更新」 |

緊急關閉：網站把 `CAIBOT_OWNER` 設回 `"0"`（之後不再送 `own`、`as`），或菜根清空 `CAIBOT_OWNER_UIDS`。

## 7. 驗收清單（網站擁有者在設定 `CAIBOT_OWNER=1` 前逐項確認）

| # | 項目 | 菜根作者回覆 |
|---|---|---|
| 1 | QQ 群的 `admin` 判定規則（誰算管理員） | |
| 2 | QQ 群能否用 API 讓機器人退出（決定 `can.leave`；不能時 `block` 只封鎖不退出） | |
| 3 | `CAIBOT_OWNER_UIDS` 已設定，值為網站擁有者提供的站上使用者 id；未設時沒有任何擁有者 | |
| 4 | **目前線上版本**收到多一個 ident 鍵（`own`）與 query `as` 時不會 401／500（用第 8 節向量驗證，在 `CAIBOT_OWNER=1` 之前就要成立） | |
| 5 | 第 8 節兩個向量都能被菜根的驗證程式通過 | |
| 6 | `own:1` 但 uid 不在名單 → 403 `need:'owner'`；簽章無效時 `own` 不被採信 | |
| 7 | 沒有 `own` 打 `/api/owner/*` → 403；`own:1` 但沒有 `as` 打各伺服器端點 → 權限與一般使用者相同 | |
| 8 | `as` 只提升該一個 `gid`；`target_gid` 等跨伺服器參數不套用擁有者權限 | |
| 9 | 未知路徑仍回純文字 404；已知路由的 404 回 JSON | |
| 10 | `op_id` 冪等；確認文字規則（名稱 NFC＋trim，或 gid 末 6 碼） | |
| 11 | `clear` 先備份並保留 7 天，`restore` 可用；`block` 後被重新邀請會自動離開 | |
| 12 | 狀態（presence）持久化並在重連後套用 | |

## 8. 測試向量

密鑰 `test-secret`（簽章前 `.strip()`）。由 `worker/test/sign_vector.mjs` 產生；網站的實際簽章程式與 `node:crypto` 獨立實作交叉驗證過。

**新向量：`worker_to_bot_owner_own1`**（ident 最後多 `"own":1`）

```json
{
  "name": "worker_to_bot_owner_own1",
  "method": "POST",
  "path_and_query": "/api/owner/guild",
  "ts": "1758240004",
  "nonce": "5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a",
  "identity_json": "{\"v\":1,\"uid\":\"0b6f1c2e-5a7d-4e8f-9a10-112233445566\",\"name\":\"菜根測試員\",\"dc\":\"123456789012345678\",\"dn\":\"caigen_tester\",\"qq\":[{\"g\":\"C0FFEE00GROUPOPENID\",\"m\":\"ABCDEF0123MEMBEROPENID\",\"n\":\"测试成员\"}],\"own\":1}",
  "ident": "eyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV0sIm93biI6MX0",
  "ip": "203.0.113.7",
  "body_utf8": "{\"action\":\"leave\",\"gid\":\"123456789012345678\",\"confirm\":\"345678\",\"op_id\":\"op-0001\"}",
  "body_sha256": "cfaef4b256c0e2565f35299431e7941854e800e721f083d4a6698624ab8561ea",
  "signed_string": "v1\nPOST\n/api/owner/guild\n1758240004\n5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a\neyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV0sIm93biI6MX0\n203.0.113.7\ncfaef4b256c0e2565f35299431e7941854e800e721f083d4a6698624ab8561ea",
  "sig": "902904f6671078ddb43901e40816ddb9f741e0146b8f1ca9480b30441db84cfd",
  "headers": {
    "X-Caibot-Ts": "1758240004",
    "X-Caibot-Nonce": "5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a5a",
    "X-Caibot-Ident": "eyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV0sIm93biI6MX0",
    "X-Caibot-Ip": "203.0.113.7",
    "X-Caibot-Sig": "902904f6671078ddb43901e40816ddb9f741e0146b8f1ca9480b30441db84cfd"
  }
}
```

**既有向量（對照用，不變）：`worker_to_bot_get_no_query`**（同一個身分、沒有 `own`；比較兩個 `ident` 可看出 `own` 只接在最後）

```json
{
  "name": "worker_to_bot_get_no_query",
  "method": "GET",
  "path_and_query": "/api/car/me",
  "ts": "1758240002",
  "nonce": "0123456789abcdef0123456789abcdef",
  "identity_json": "{\"v\":1,\"uid\":\"0b6f1c2e-5a7d-4e8f-9a10-112233445566\",\"name\":\"菜根測試員\",\"dc\":\"123456789012345678\",\"dn\":\"caigen_tester\",\"qq\":[{\"g\":\"C0FFEE00GROUPOPENID\",\"m\":\"ABCDEF0123MEMBEROPENID\",\"n\":\"测试成员\"}]}",
  "ident": "eyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV19",
  "ip": "198.51.100.23",
  "body_utf8": "",
  "body_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "signed_string": "v1\nGET\n/api/car/me\n1758240002\n0123456789abcdef0123456789abcdef\neyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV19\n198.51.100.23\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "sig": "153ec139e3e96ddd96533c7f9f9bba9be9559688fdd1f5076e172f73ad83feaf",
  "headers": {
    "X-Caibot-Ts": "1758240002",
    "X-Caibot-Nonce": "0123456789abcdef0123456789abcdef",
    "X-Caibot-Ident": "eyJ2IjoxLCJ1aWQiOiIwYjZmMWMyZS01YTdkLTRlOGYtOWExMC0xMTIyMzM0NDU1NjYiLCJuYW1lIjoi6I-c5qC55ris6Kmm5ZOhIiwiZGMiOiIxMjM0NTY3ODkwMTIzNDU2NzgiLCJkbiI6ImNhaWdlbl90ZXN0ZXIiLCJxcSI6W3siZyI6IkMwRkZFRTAwR1JPVVBPUEVOSUQiLCJtIjoiQUJDREVGMDEyM01FTUJFUk9QRU5JRCIsIm4iOiLmtYvor5XmiJDlkZgifV19",
    "X-Caibot-Ip": "198.51.100.23",
    "X-Caibot-Sig": "153ec139e3e96ddd96533c7f9f9bba9be9559688fdd1f5076e172f73ad83feaf"
  }
}
```

單元測試建議：用上面的 `headers`、`path_and_query`、`body_utf8` 呼叫你的 `verify()`，把「現在時間」固定為 `ts`；預期 `own1` 向量 → `claims_owner=True`，uid `0b6f1c2e-…` 在 `CAIBOT_OWNER_UIDS` 時 `is_owner=True`、不在時 `False`；對照向量 → `claims_owner=False`。任一位元組改動（例如 `path_and_query` 後加 `x`）→ 驗證失敗。完整向量檔（5 組）可用 `node worker/test/sign_vector.mjs out.json` 重新產生。
