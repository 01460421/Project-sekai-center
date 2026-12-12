# 帳號系統與 AI 助手：設定進度

## 目前狀態（2026/08/22）

已完成並上線：

- [x] **D1 資料庫** `pjsk-users`（8 張表，schema 已套用）
- [x] **SESSION_SECRET**
- [x] **ADMIN_EMAIL** — yiqiz1332@gmail.com（登入即為管理員，免審核）
- [x] **Google OAuth** — 已驗證可登入，資料庫確認 `omega / approved / is_admin=1`
- [x] **Anthropic API key** — 已設定（模型 `claude-opus-5`）
- [x] Worker 已部署，網域 `games.project-sekai-center.com`
- [x] 前端：登入、雲端同步、Discord 綁定入口、偵測訂閱管理、通知紀錄、
      站內助手、管理後台（審核＋統計）

尚未設定（功能會顯示為未啟用，不影響其他部分）：

- [ ] **Email 通知（Gmail API 或 Resend）** — 沒有它，訂閱條件會照常判定並記錄、站內與推播照常，但不會寄 Email（設定見下方「Email 通知（Gmail）」）
- [ ] **Discord OAuth** — 綁定按鈕會回報未設定；車隊房間偵測本來就還沒有資料源

---

## Email 通知（Gmail）

沒設定時：通知只出現在站內「通知」頁（加上瀏覽器推播），「我的帳號」會寫明不寄 Email。
設定好之後，使用者可以在「我的帳號 → 偵測訂閱 → Email 通知」設定信箱（Google 登入的信箱免驗證，
其他人要點驗證信）、選類別，每封信都有一鍵退訂。後台「系統健康」會顯示寄信方式、今日寄出、最近錯誤，
並有「寄測試信給我」。

寄信順序：**Gmail API（四項都設了）→ Resend（有 `RESEND_API_KEY`）→ 不寄**。

### 1. 準備一個寄信用的 Gmail 帳號

建議另外開一個專用帳號（例如 `sekai.center.notify@gmail.com`），不要用自己的私人信箱：
寄件地址會公開給所有收信人，而且被檢舉成垃圾信時影響的是這個帳號。
注意：

- 一般 Gmail 帳號**一天約 500 封**（滾動 24 小時）。程式預設每天最多寄 450 封（驗證信、測試信也算），
  另外每人每天最多 30 封通知信；超過的當天不補寄。Google Workspace 帳號上限較高，可用 `MAIL_DAILY_CAP` 調高（例如 1800）。
- 從個人 Gmail 寄大量通知**可能被收件端歸到垃圾信**。請使用者把寄件地址加入聯絡人可以改善；
  量大或要穩定投遞，改用有自己網域（SPF／DKIM）的寄信服務（例如 Resend，見最下面）。

### 2. Google Cloud：建立 OAuth 用戶端、啟用 Gmail API

1. 用**寄信那個 Gmail 帳號**登入 <https://console.cloud.google.com/>，建立一個專案（例如 `sekai-mail`）。
2. 「API 和服務 → 程式庫」搜尋 **Gmail API** → 啟用。
3. 「API 和服務 → OAuth 同意畫面」：User Type 選「外部」，填應用程式名稱與支援信箱；
   範圍（Scopes）加入 `https://www.googleapis.com/auth/gmail.send`（只能寄信，讀不到信箱內容）；
   測試使用者加入寄信帳號自己。
4. **把發布狀態改成「正式版（In production）」**。停在「測試中」的話，refresh token **7 天就會失效**，
   之後每封信都會回 `invalid_grant`。只有自己在用、不必送 Google 審核：授權時會出現「Google 尚未驗證這個應用程式」，
   按「進階 → 前往（不安全）」繼續即可。
5. 「API 和服務 → 憑證 → 建立憑證 → OAuth 用戶端 ID」：
   應用程式類型選 **網頁應用程式**，「已授權的重新導向 URI」加入 `https://developers.google.com/oauthplayground`。
   記下 **用戶端 ID** 與 **用戶端密鑰**。

### 3. 用 OAuth Playground 取得 refresh token

1. 開 <https://developers.google.com/oauthplayground>，右上角齒輪 → 勾 **Use your own OAuth credentials**，
   貼上剛才的用戶端 ID／密鑰。
2. 左邊 Step 1 最下面的輸入框填 `https://www.googleapis.com/auth/gmail.send` → Authorize APIs，
   用**寄信那個 Gmail 帳號**登入並同意。
3. Step 2 按 **Exchange authorization code for tokens**，複製 **Refresh token**（`1//` 開頭）。
4. 做完可以回齒輪把自己的憑證取消勾選；refresh token 只要不撤銷、不改密碼就會一直有效。

### 4. 存進 Worker（機密不要寫進 wrangler.toml）

```bash
cd worker
npx wrangler secret put GMAIL_CLIENT_ID        # xxxx.apps.googleusercontent.com
npx wrangler secret put GMAIL_CLIENT_SECRET    # GOCSPX-…
npx wrangler secret put GMAIL_REFRESH_TOKEN    # 1//…
npx wrangler secret put GMAIL_SENDER           # 寄信的 Gmail 地址，例如 sekai.center.notify@gmail.com
```

不想開終端機也可以：網站後台 →「金鑰」區塊貼上同名的四項（加密存 D1，Cloudflare 上用 wrangler 設的優先）。
`GMAIL_SENDER` 不是機密，也可以改寫在 `wrangler.toml` 的 `[vars]`。寄件人顯示名稱固定是「SEKAI 資源中心」。

選用：`MAIL_DAILY_CAP`（`[vars]`，每日上限，預設 Gmail 450／Resend 95）。

每週摘要信（`src/weekly.js`）：使用者在「我的帳號 → 提醒設定」另外勾了「每週摘要」才寄（預設不勾），台灣時間週一 10:00 起寄、每人每週一封，週一寄不完就週二、週三接著寄。
每天最多 `MAIL_WEEKLY_CAP` 封（`[vars]`，預設 100），而且全站當天已寄的數量要比 `MAIL_DAILY_CAP` 少 60 封以上才寄，留給偵測通知與驗證信。
客服回覆的 Email 也一樣要本人另外勾「客服回覆」才寄（`mail_prefs.opt_in`）。

不需要跑 migration：`mail_prefs` 表由 Worker 第一次用到時自己建立。

### 5. 確認

1. 後台 →「系統健康」→「通知與寄信」：寄信方式應顯示 **Gmail API**。
2. 先到「我的帳號」把自己的通知信箱設好（Google 登入的直接按「用這個信箱」），
   再回後台按 **寄測試信給我**。
3. 失敗時「最近錯誤」會寫原因：
   - `invalid_grant`：refresh token 失效（同意畫面還在測試中、改了密碼、在 Google 帳號的「第三方存取」移除了）→ 重做第 3 步。
   - `invalid_client`：用戶端 ID／密鑰貼錯。
   - `insufficientPermissions`：授權時沒有勾 `gmail.send` 範圍。
   - `dailyLimitExceeded`／`rateLimitExceeded`：今天的額度用完，程式會自動退避、隔天再寄。

設定錯誤或額度用完時，程式會暫停寄信一段時間（最多 60 分鐘，設定錯誤 30 分鐘），通知照樣留在站內。

### 退路：Resend（有自己網域時）

Gmail 四項沒設齊才會用 Resend。<https://resend.com> 註冊 → Domains 加入 `project-sekai-center.com`
並完成 DNS 驗證 → `npx wrangler secret put RESEND_API_KEY`。寄件者由 `wrangler.toml` 的 `MAIL_FROM` 指定。

---

## 之後：Discord OAuth（選用）

車隊房間偵測目前沒有資料源，所以這一項可以晚點再做。步驟：
<https://discord.com/developers/applications> 建 application →
OAuth2 → Redirects 加入 `https://games.project-sekai-center.com/auth/discord/callback` →
```bash
npx wrangler secret put GEMINI_API_KEY   # 選用：AI 雙路並行的第二家
npx wrangler secret put DISCORD_CLIENT_ID
npx wrangler secret put DISCORD_CLIENT_SECRET
```

---

## 瀏覽器推播（Web Push，選用）

沒設定時「我的帳號」會顯示「站方尚未設定推播金鑰」，其他功能不受影響。

**最簡單：GitHub Actions 一鍵設定。** repo 的 Actions 頁 → `worker-push-setup` → Run workflow
（這個 workflow 檔第一次合進 main 時也會自動跑一次）。它會在 runner 裡產一組 VAPID 金鑰、直接 `wrangler secret put` 進 Worker（金鑰不印在 log、不進 git）、
套用 `sql/015_push.sql`，最後確認 `/api/watch-kinds` 回 `push:true`。用的是跟 `worker-deploy`
同一組 `CLOUDFLARE_API_TOKEN`／`CLOUDFLARE_ACCOUNT_ID`（token 沒有 D1 權限也行：資料表那步會跳過，
Worker 第一次用到推播時會自己建，見 `src/push.js` 的 `ensurePushSchema`）。
已經設過會自動跳過，不會換掉金鑰；真的要換才勾 `rotate`（現有裝置的訂閱會全部失效）。

手動做法（任何有 Node 的機器）：

1. 產一組 VAPID 金鑰：
   ```bash
   npx web-push generate-vapid-keys
   ```
2. 放進 Worker：
   ```bash
   npx wrangler secret put VAPID_PUBLIC     # Public Key（base64url，87 字元）
   npx wrangler secret put VAPID_PRIVATE    # Private Key（base64url，43 字元）
   npx wrangler secret put VAPID_SUBJECT    # 選用，mailto:你的信箱；預設 mailto:noreply@project-sekai-center.com
   ```
3. 套用資料表：
   ```bash
   npx wrangler d1 execute pjsk-users --remote --file=sql/015_push.sql
   ```
   （`events` 已經有 `pushed_at` 欄的話最後一句會報 duplicate column，忽略即可。）
4. `npx wrangler deploy`。

運作方式：cron 每分鐘把還沒推過的事件依使用者合併，對每台登記的裝置送一個「不帶內容」的推播；
網站的 service worker 收到後自己去 `/api/events` 拿最新通知來顯示。推播服務回 404／410 的訂閱會自動刪掉。

## 行事曆訂閱源

`GET /cal/sekai.ics` 從台服 master 產活動與卡池的 iCalendar（近 60 天到未來），邊緣快取一小時；
網站活動日曆的「訂閱」按鈕指到 `webcal://games.project-sekai-center.com/cal/sekai.ics`。不需要設定。

## Haruki 串接（排名備援、OAuth 匯入）

程式在 `src/haruki.js`，路由是 `/haruki/*`。不設任何東西也能部署，只是備援可能被對方擋下、匯入按鈕不會出現。

1. **排名備援**：HiSekai 掛掉時，前端、逐局追蹤器（`/status` 的 `src` 會變成 `haruki`）與榜線快照改讀 Haruki。
   先問 Haruki Event Tracker 的公開 web API（`HARUKI_TRACKER_BASE`，不需要 token，有時速；玩家 ID 為每期匿名 ID），
   沒這一期的資料才改問 Haruki 公開 API。
   排名路徑要 token，向 Team-Haruki 申請後：
   ```
   npx wrangler secret put HARUKI_API_TOKEN
   ```
2. **OAuth 匯入**（我的帳號 → Haruki 工具箱匯入）：向 Team-Haruki 申請 **confidential** client（對方
   `docs/oauth2-integration.zh-CN.md` §10），提供：clientId `project-sekai-center`、name `SEKAI 資源中心`、
   clientType `confidential`、redirectUris `["https://project-sekai-center.com/app.html"]`、
   scopes `["offline_access", "bindings:read", "game-data:read"]`。對方回傳的 clientSecret 只給一次：
   存成 Worker secret `HARUKI_OAUTH_CLIENT_SECRET`；client id 改 `wrangler.toml` 的 `HARUKI_OAUTH_CLIENT_ID` 後推上 main
   （自動部署）。前端讀 `/haruki/config`，快取五分鐘。
   工具箱不對其他網站開 CORS，所以前端換 token、撤銷、讀資料都走 `/haruki/oauth/*` 由 Worker 原樣轉送
   （只放行固定路徑、只給本站網域、client_id 必須相符，不記錄也不保存）；只有授權頁是整頁跳轉到 Haruki。
3. **Haruki 專區的組卡推薦**：引擎在瀏覽器裡跑（jsDelivr 上的 haruki-sekai-deck-recommend-cpp），
   Worker 只轉送 Haruki master 登錄處（`HARUKI_REGISTRY_BASE`，預設 sekai-api-cdn.haruki.seiunx.com）的
   `/haruki/metas/{jp|tw}/music_metas.json`（快取 6 小時）與 `/haruki/master/{jp|tw}/current`（快取 5 分鐘），不需要任何金鑰。
4. 檢查：
   ```
   curl https://games.project-sekai-center.com/haruki/config
   curl https://games.project-sekai-center.com/haruki/event/live/border | head -c 300
   curl https://games.project-sekai-center.com/haruki/master/tw/current
   ```

## 2026-10 遷移：Haruki 授權橋接給菜根機器人（讓機器人也能讀取）

玩家在「我的帳號 → Haruki 工具箱匯入」連結 Haruki 後，可再按「允許機器人讀取」：瀏覽器把 Haruki 的 refresh／access token
交給 Worker，Worker 先用同一個 token 問 Haruki `user/bindings` 確認這個帳號真的綁著（已驗證的）台服 uid，
再用 AES-GCM 加密存進 `haruki_grants`；菜根機器人用橋接簽章讀 `/api/bot/haruki/{suite|mysekai}/{uid}`，
Worker 代為換 token、讀 game-data 原樣轉回。任何回應都不含 token。

1. 遷移（可重跑）：
   ```
   npx wrangler d1 execute pjsk-users --remote --file=sql/018_haruki_grants.sql
   ```
   本機 wrangler 沒登入的話，到 GitHub Actions 手動跑 `d1-migrate`（Run workflow，`file` 預設就是 `worker/sql/018_haruki_grants.sql`；
   用的是跟 worker-deploy 同一組 `CLOUDFLARE_API_TOKEN`／`CLOUDFLARE_ACCOUNT_ID`，token 要有 D1 編輯權限）。
2. 機密 `HARUKI_GRANT_KEY`（任意長字串，建議 `openssl rand -hex 32`；換掉它＝所有已存的授權都解不開，玩家要重新允許）：
   ```
   npx wrangler secret put HARUKI_GRANT_KEY
   ```
   另外要已經有 `HARUKI_OAUTH_CLIENT_SECRET`（換 token 用）與 `CAIBOT_BRIDGE_SECRET`（驗機器人簽章）。三者缺一，
   瀏覽器端回 503 `not_configured`（前端整塊不顯示），機器人端也回 503。
3. 端點：

| 路徑 | 說明 |
|---|---|
| `POST /haruki/grant` | 瀏覽器（`Authorization: Bearer <玩家的 Haruki access>`，CORS 只給本站）。body `{uid, refresh_token, access_token?, expires_in?, scope?}`。Haruki 綁定對不上 → 403 `uid_not_bound`；成功 → `{ok:true, uid, since}`（since＝第一次允許的時間，秒） |
| `GET /haruki/grant/{uid}` | 同上驗證 → `{granted, uid, since, last_used_at}` |
| `DELETE /haruki/grant/{uid}` | 同上驗證 → 設 `revoked_at`，回 `{ok:true, uid}` |
| `GET /api/bot/haruki/grant/{uid}` | 機器人（X-Caibot-* 簽章，pathq 含 query，ident 空、ip `bot`，與 `/car/qqbind` 同一套）→ `{granted:true, uid, since, last_used_at, types:["suite","mysekai"]}`；沒授權 404 `no_grant`、已撤銷 404 `revoked` |
| `GET /api/bot/haruki/{suite\|mysekai}/{uid}` | 同上簽章 → Haruki `game-data/tw/{type}/{uid}` 的回應原樣轉回（狀態碼照對方；200 時 `cache-control: private, max-age=60`，Worker 端也以 uid＋type 快取 60 秒）。access 過期自動用 refresh 換（client_secret_basic）並寫回；refresh 回 `invalid_grant` → 設 `revoked_at`、回 404 `revoked`；換 token 其他失敗 → 502 `refresh_failed`、`fail_n`+1。簽章錯 401 `bad_signature`、nonce 重放 401 `replay` |

測試：`node worker/test/haruki_grant.mjs`（Node 22.5+，D1 用 node:sqlite 模擬、Haruki 用假 fetch）。

## 公開 AI 端點的每日上限（練歌房歌詞、劇情翻譯）

這幾支端點不必登入就能用，每次沒命中快取都要叫一次 AI（要錢），所以各有一組每日上限。
沒設定時用下表的預設值；以台灣時間 00:00 為一天的分界，叫了 AI 但失敗的也算一次（AI 服務直接回 HTTP 錯誤、沒有計費的那種不算）。

| 端點 | 全站每天 | 每個來源 IP 每天 |
|---|---|---|
| `/lyrics/tr` 歌詞翻譯 | `LYRICS_CAP_DAY`＝300 | `LYRICS_CAP_IP`＝30 |
| `/lyrics/asr` 歌詞辨識 | `LYRICS_ASR_CAP_DAY`＝150 | `LYRICS_ASR_CAP_IP`＝15 |
| `/lyrics/align` 歌詞對齊 | `LYRICS_ALIGN_CAP_DAY`＝200 | `LYRICS_ALIGN_CAP_IP`＝20 |
| `/lyrics/parts` 對唱分部 | `LYRICS_PARTS_CAP_DAY`＝300 | `LYRICS_PARTS_CAP_IP`＝30 |
| `/story/tr` 劇情翻譯 | `STORY_CAP_DAY`＝300 | `STORY_CAP_IP`＝30 |

`/lyrics/fix`（改字後重新對齊）預設不限，要限才設 `LYRICS_FIX_CAP_DAY`／`LYRICS_FIX_CAP_IP`。

要改就把變數寫進 `wrangler.toml` 的 `[vars]` 後重新部署（或在 Cloudflare 後台的 Variables 設），例如：

```toml
[vars]
LYRICS_ASR_CAP_DAY = "300"   # 調高
STORY_CAP_IP = "0"           # 0／off／none：這一項不限
```

- 設成正整數就用那個數字；設成 `0`、`off` 或 `none` 是關掉這一項上限；空字串或看不懂的值退回預設（見 `src/lyrics.js` 的 `capOf`／`CAP_DEF`、`src/story.js` 的 `STORY_CAP_DEF`）。
- 例外：`LYRICS_PARTS_CAP_DAY`／`LYRICS_PARTS_CAP_IP` 不走 `capOf`，只能改數字，設 `0` 會退回預設而不是關掉。
- 關掉上限等於任何人都能無限次讓站方付 AI 費用，除非另有防護，否則不建議。

## 每次改完 Worker 都要

```bash
cd ~/pjsk-center/worker && npx wrangler deploy
```

部署後有 1～2 分鐘傳播，立刻 curl 可能還是舊行為，不要急著當成 bug。

## 常用檢查

```bash
npx wrangler secret list
npx wrangler d1 execute pjsk-users --remote --command "SELECT name,status,is_admin FROM users"
npx wrangler tail
```

## 全新的 D1（本機測試／重建環境）

`sql/schema.sql` 是 002～017 全部跑完之後的完整結構快照，空資料庫只跑這一支：
```
npx wrangler d1 execute pjsk-users --local --persist-to <目錄> --file=sql/schema.sql
```
不要接著跑 002～017（ADD COLUMN 會報 duplicate column，無害但沒必要）。線上已經在用的 D1 照下面各節補跑缺的編號遷移；
對它跑 schema.sql 是 no-op。之後新增遷移時，同樣的變動也要補進 schema.sql。

## 2026-09-19 遷移：申請 IP 紀錄

```
npx wrangler d1 execute pjsk-users --remote --file=sql/014_apply_ip.sql
```
沒跑也不會壞：查詢失敗時視為 0 次、不擋申請；跑了才有「同一個 IP 一天最多 8 次申請」的保護。

## 2026-09 遷移：私車排班頁（Discord 直接登入、帳密、QQ 綁定、代理到菜根機器人）

```
npx wrangler d1 execute pjsk-users --remote --file=sql/016_car_accounts.sql
npx wrangler d1 execute pjsk-users --remote --file=sql/017_session_ver.sql
```
016 新增 user_passwords、user_qq、qq_codes、login_fail、bridge_nonce 五張表；
017 在 users 加 `session_ver`（改密碼／重設密碼／解綁身分時 +1，舊的 session cookie 全部失效）。017 只能跑一次，重跑會報 duplicate column（無害）。
**要先跑兩支遷移再部署**：016 沒跑的話 /api/me 仍正常（新欄位當作沒設），但帳密登入、QQ 綁定、代理會回 500；
017 沒跑的話登入照常，但改密碼／重設密碼會回 500（刻意不默默略過 —— 那等於盜用者的 cookie 撤不掉）。

設定：
- `wrangler.toml` 的 `[vars]` 已加 `CAIBOT_API_BASE = "https://bot.project-sekai-center.com"`
- 機密 `CAIBOT_BRIDGE_SECRET`（64 字元 hex，機器人端設同一個值）；沒設時 `/car/api/*` 回 503、`/car/qqbind` 回 503
- 本機測前端要從 localhost 打 POST 時，在 `.dev.vars` 設 `CAR_ALLOW_LOCALHOST=1`（線上不要設）

新路由：
| 路徑 | 說明 |
|---|---|
| `GET /auth/discord` | 沒 session → 用 Discord 登入／建帳號；有 session → 綁定（被別的帳號綁走時拒絕，回跳網址帶 `auth_error=discord_taken`） |
| `POST /auth/password/login` `set` `reset` | 帳密（PBKDF2-SHA256 210000 次）。限流：同一 IP（IPv6 以 /64 計）15 分鐘 20 次失敗；同一「帳號名＋IP」8 次；同一帳號名總計 50 次後只放行該帳號成功登入過的 IP（不全面鎖死，被擋的新裝置可走 QQ 重設） |
| `POST /auth/qq/start`、`GET /auth/qq/poll?k=` | QQ 綁定碼（register／link／reset）。輪詢狀態：`pending`（QQ 已送碼、等確認時多帶 `stage:"confirm"`、`qq:{n}`）／`done`／`fail`（碼已作廢，帶 `reason`、`message`，要重新取碼）／`expired` |
| `POST /car/qqbind` | 機器人回呼（驗 HMAC 簽章）。**兩步確認**：QQ 第一次送碼只回警告＋一組綁在該 QQ 身分上的 6 位確認碼，同一個 QQ 再送確認碼才執行；碼一經送出就不會放回重用，另一個 QQ 照抄同一個碼整張作廢 |
| `* /car/api/<rest>` | 代理到 `CAIBOT_API_BASE/api/<rest>`，加簽章與身分；GET 也擋跨站（Sec-Fetch-Site／Origin）；機器人回應非 JSON 時改回我們的 JSON（404 → `bot_not_updated`），一律加 nosniff＋CSP |
| `POST /api/qq/unlink` `{g}` | 解除某個群的 QQ 身分（其他裝置登出，本瀏覽器換發 cookie） |

OAuth（Google／Discord）發起時種 `oauth_n` cookie（只在 Worker 網域、Path=/auth/、10 分鐘），回呼時要跟 state 裡的 nonce 對上，擋登入 CSRF。
`/api/*` 與 `/admin/*` 的非 GET 請求要求 Origin 是本站／Worker 自己／localhost，擋同網站子網域（bot.*）的 CSRF。

簽章測試向量：`node worker/test/sign_vector.mjs <輸出.json>`（同時交叉驗證 node:crypto 與純 JS PBKDF2 備援）。
安全回歸測試（審查的重現步驟）：`node worker/test/security.mjs`（Node 22.5+，D1 用 node:sqlite 模擬）；
也可以打本機 `wrangler dev --local`：`node worker/test/security.mjs --http http://localhost:8801 <本機 D1 sqlite 檔>`
（dev 要帶 `--var CAIBOT_BRIDGE_SECRET:test-secret --var CAIBOT_API_BASE:http://127.0.0.1:8802`）。

## 2026-12 遷移：機器人管理（我的帳號 → 機器人管理，`/api/botadmin/*`）

站台擁有者可以看兩個機器人（SEKAI 伺服器機器人 `sekai`＝本 repo 的 `bot/`、菜根機器人 `caigen`）所在的全部伺服器、
改機器人狀態、離開／清除／封鎖伺服器；伺服器管理員只能管自己的伺服器（由機器人依 Discord 權限判斷，站台不自己認定）。

1. 遷移（可重跑）：
   ```
   npx wrangler d1 execute pjsk-users --remote --file=sql/021_bot_audit.sql
   ```
   新增 `bot_audit`（稽核紀錄：誰、以什麼身分、對哪個機器人／伺服器、改了什麼、前後值、理由、IP〔IPv6 只存 /64〕、結果）。
   **沒跑也不會壞**：Worker 第一次用到時會自己 `CREATE TABLE IF NOT EXISTS`（`src/botadm-core.js` 的 `ensureBotAudit`），
   後台「系統健康」也不會把它當成缺 migration（`MIGRATIONS` 標 `auto`）。每一個寫入動作都先寫一列 `started` 才去呼叫機器人，
   之後改成 `ok`／`fail`／`unknown`（逾時、不知道機器人做了沒）；這一列寫不進去就整個操作不做（回 500 `audit_failed`）。
   超過 400 天的列由 Worker 寫入時順手清掉。刻意不用 `admin_log`：那張的每一列都會被 AI 每日額度與費用報表算進去。
2. 設定（站台 Worker）：

| 名稱 | 種類 | 說明 |
|---|---|---|
| `BOT_ADMIN_SECRET` | 機密，至少 32 字元，建議 `openssl rand -hex 32`。**上線後在網站後台「金鑰」區貼上即可**（AES-GCM 加密存 D1），或 `npx wrangler secret put BOT_ADMIN_SECRET`（Cloudflare 的值優先） | 簽 `/admin/<op>` 請求；機器人 Worker（`pjsk-bot`）要設同一個值（GitHub repo secret `BOT_ADMIN_SECRET`，`bot-deploy` 會自動寫進機器人 Worker）。沒設＝`sekai` 回 503 `bot_not_configured` |
| `BOT_API_BASE` | var（留空字串）或後台「金鑰」區 | 機器人 Worker 的網址（例如 `https://pjsk-bot.<帳號>.workers.dev`），沒有 service binding 時用 |
| `SEKAI_BOT` | service binding（`[[services]] binding="SEKAI_BOT" service="pjsk-bot"`，預設註解掉） | 兩個 Worker 在同一個 Cloudflare 帳號時優先用它，不走公開網路 |
| `BOT_OWNER_UIDS` | var，選填 | 站上使用者 id，逗號或空白分隔。沒設＝所有「已核准」的站台管理員（`is_admin=1`）都算機器人擁有者；任何管理員都能把別人設成管理員，所以設定好之後建議把名單釘住 |
| `CAIBOT_OWNER` | var（預設空字串＝關）或後台「金鑰」區 | 菜根機器人更新、`CAIBOT_OWNER_UIDS` 也設好之後才改成 `"1"`；在那之前送給菜根的身分與現在逐位元組相同 |

   機器人 Worker 那邊的設定（`BOT_ADMIN_SECRET`、`ADMIN_GUILD_DESTRUCTIVE`、`BOT_OWNER_UIDS`）見 `bot/README.md`。
   緊急關閉：刪掉機器人 Worker 的 `BOT_ADMIN_SECRET`（`/admin/*` 回 503），並把 `CAIBOT_OWNER` 清空或設回 `"0"`（後台或 Cloudflare 都可以）。
3. 簽章（站台 → 機器人 Worker，`POST /admin/<op>`；格式只在 `botadm-core.js` 的 `adminSignString()` 組）：
   ```
   Authorization: SekaiAdmin ts=<unix 毫秒>,nonce=<32 hex>,sig=<64 hex>
   sig = HMAC-SHA256-hex(BOT_ADMIN_SECRET, "sekai-admin-v1\nPOST\n/admin/<op>\n<ts>\n<nonce>\n<sha256hex(原始 body)>")
   ```
   操作者（actor）在被簽的 body 裡。時間差上限 60 秒。測試向量見 `worker/test/botadm_core.mjs`（機器人端測試用同一組）。
4. 限流（沿用 `login_fail` 表，kind 不會被登入成功清掉）：`baw` 每人 10 分鐘 60 次寫入；`bad` 每人每小時 10 次危險動作 → 429 `too_many`。

測試：`node worker/test/botadm_core.mjs`（擁有者判斷、簽章向量、限流、稽核表自動建立／先寫再做／只轉一次／列表範圍／清舊列）。
