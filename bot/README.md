# SEKAI 資源中心 伺服器機器人

Discord 伺服器機器人，**100 個娛樂與互動功能**：占卜算命、性格測驗、社交配對、小遊戲、趣味工具、經濟系統、模擬轉蛋、問答與音樂、等級社群、伺服器管理，以及接上 Claude 的 **AI 對話**（有記憶、認識你、會替你查資料與執行指令）。不只世界計畫，是給任何社群用的大眾向娛樂機器人；世界計畫的曲庫、卡片、卡池資料直接讀 repo 根目錄的 `data/`，跟網站同一份。

```
/塔羅 牌陣:三張牌陣 問題:這份工作該不該接
/mbti 測驗          /易經 問題:搬家好嗎          /解夢 夢境:夢到掉牙
/21點 押注:50       /踩地雷                       /wordle
/轉蛋 模式:十連      /搶答                         /抽獎 獎品:一杯手搖 分鐘:10
/聊天 內容:今天活動打到哪了？順便幫我簽到          @機器人 幫我抽一張塔羅（容器版）
```

指令、子指令、參數名稱在 Discord 上都是**中文**（`core/i18n.js` 的對照表；英文介面的使用者會看到英文 id，例如 `/tarot`）。文件與程式裡一律用英文 id 稱呼指令。

## 設計重點

- **決定性占卜引擎**：塔羅、易經、星座、御神籤、盧恩……都以「使用者 + 台灣日期 + 主題 + 問題」當亂數種子。同一個人同一天問同一件事，答案不會變；換一天、換問題才會不同。像真的占卜，不是按一下就重抽。配對、評分、八號球也一樣是固定結果。
- **選用的 AI 層（Claude API）**：設了 `ANTHROPIC_API_KEY` 之後有兩件事：
  - **人性化的對話與互動**（`/chat`，容器版另外會回應 @機器人 或回覆它的訊息）：Claude 以這個伺服器的機器人夥伴身分回話。系統提示裡有**人設**（管理員用 `/settings ai` 選風格：活潑／溫暖／傲嬌／毒舌／正經，可改名字、加一段自訂人設）、**正在說話的這位使用者的資料**（稱呼、等級、餘額、連續簽到、推し、MBTI、戰績……所以它會說「你今天還沒簽到喔」）、以及 **100 個指令的清單**（會順手推薦）。每人每伺服器一份**對話記憶**（最近 10 個來回，6 小時沒聊就當新話題，可按「忘掉這段對話」）。模型可以用 `run_command` 工具**以使用者的身分執行指令**：查歌曲等級、活動與卡池、餘額與圖鑑、今日運勢，或替他簽到、打工、轉蛋、設提醒——工具的輸出（含卡片）會一起顯示，模型再用自己的話講重點。只准跑白名單裡的指令（不能轉帳、押注、改設定），會改資料的只在使用者明確要求時執行。
  - **占卜／測驗的個人化解讀**：塔羅、易經、解夢、MBTI 的結果多一段解讀（結果本身仍由決定性引擎產生）。
  - 預設 `claude-sonnet-5-5`（對話型工作量，跟 Sonnet 5 同價但更聰明；`AI_MODEL` 可換成 `claude-opus-5-5` 等），`effort: low`，並啟用伺服器端 fallback（`fallbacks: "default"`：安全分類器拒答時依類別換備援模型續答）；整串都拒答才回一句「這個話題不方便聊」。系統提示的穩定部分標了 `cache_control` 可快取。每人每日對話 40 次、解讀 10 次（可調）。**沒設金鑰時整層關閉，其他功能完全不受影響**；`/chat` 會說明怎麼開啟。
- **核心與平台分離**：功能模組只認得 `Ctx`（`reply / update / showModal / u() / g() / rng / sessions`），不 import discord.js；`src/index.js` 是唯一的 Discord 介接層。測試直接呼叫核心，不需要 token、不需要裝 discord.js；之後要接 QQ 或網頁只要再寫一個介接層。
- **一個 JSON 檔的持久化**：`state/state.json`，延遲寫入、原子換檔。玩家紀錄以伺服器為單位（每個伺服器各自一套經濟與等級）。介面上百個伺服器都還撐得住，要再大再換 SQLite，功能模組不用改。進行中的遊戲（`bot.sessions`）在容器版放記憶體，在 Workers 版則跟著寫進 Durable Object storage，兩邊功能模組寫法相同。
- **接上網站的資料**：曲庫、卡片（含 `cards-extra.js` 的技能敘述、滿等三圍、招募台詞）、卡池與活動日曆直接讀 repo 的 `data/`，網站每天更新就跟著重新部署；即時榜線與前百走**跟網站排名頁同一套來源**（HiSekai 直連 → 網站 Worker 代理 → 網站的 Haruki 備援），榜線走勢讀網站每小時的榜線快照（`data/history/`），歷史最終榜線讀 good果汁表（`data/borders-db.js`）。`/event border`、`/event top`、`/event history`、`/card`，AI 對話問「現在 T100 多少」「這張卡技能是什麼」時也會用同一組工具查。
- **固定頻道**：管理員用 `/settings channel` 指定機器人只在哪些頻道回應。其他頻道用指令會收到一句悄悄話提示，AFK 代答、自動反應、@機器人 回話也只在那些頻道；經驗值照算，管理員的設定指令不受限。
- **測試覆蓋每一個功能**：煙霧測試把 100 個指令（含每個子指令）都跑一遍，回應裡每個按鈕、每個選單都按過一次（本人和別人各按一次），並檢查 Discord 的硬限制（embed 長度、每列五個按鈕、custom_id 100 字…）。另有 30 幾個純邏輯與流程測試（21 點牌值、四子棋勝負、轉蛋機率、Wordle 評分、簽到轉帳、投票、結婚、搶答、提醒排程…）。

## 兩種執行方式

同一份核心與 100 個功能，兩個介接層：

| | ☁️ Cloudflare Workers 版（`src/worker.js`） | 🐳 容器版（`src/index.js`） |
|---|---|---|
| 原理 | Discord **HTTP 互動**：Discord 把互動 POST 到 Worker，不用常駐程序 | Discord **Gateway**：長連線，跟一般機器人一樣 |
| 主機 | 無。跟本站的 `worker/` 一樣用 wrangler 部署，狀態放 Durable Object | 任何能跑容器的地方：Fly.io、Railway、Render、VPS、家裡的 NAS |
| 成員列表狀態 | ✅ 顯示上線（內建「在線保持器」：Durable Object 維持一條 Gateway 連線，只為了綠點與狀態文字；`PRESENCE=0` 關閉、`PRESENCE_TEXT` 改文字） | ✅ 顯示上線 |
| 費用 | Workers 免費額度就夠一般社群用（付費方案 US$5／月更寬裕） | 看主機，最小 256 MB 記憶體即可 |
| 功能 | 100 個指令全部可用；但**沒有 Gateway 就收不到聊天訊息**：`/afk` 的自動回覆、`/autoreact`、`/welcome`、@機器人 就回話這四個被動功能不會動作（`/chat` 可以），`/team` 拿不到語音頻道名單；聊天經驗值改由使用指令累積 | 100 個全部 |
| 自動部署 | `.github/workflows/bot-deploy.yml` 的 `workers` job | 同一支的 `image` job 會把映像推到 GHCR |

### ☁️ 部署到 Cloudflare Workers（全自動，只要一個 token）

repo 已經有 `CLOUDFLARE_API_TOKEN`／`CLOUDFLARE_ACCOUNT_ID`（`worker/` 就是用它們部署的），所以你只需要：

1. **建 Discord 應用程式**：<https://discord.com/developers/applications> → New Application → Bot 分頁 → **Reset Token**，複製 token。
   （同一頁往下，Privileged Gateway Intents 開 **Server Members Intent**，`/someone`、`/team` 列成員才有資料。）
2. **把 token 放進 GitHub**：repo → Settings → Secrets and variables → Actions → New repository secret → 名稱 `DISCORD_TOKEN`。
   想要 AI 對話與解讀就再加 `ANTHROPIC_API_KEY`。
3. **合併這個 PR 到 main**（或 Actions 頁手動跑 `bot-deploy`）。工作流程會自己：部署 Worker → 向 Discord 取 Application ID 與 Public Key → 寫進 Worker 機密 → 把 **Interactions Endpoint URL** 設回 Discord → 註冊 100 個斜線指令。
4. **邀請機器人**：OAuth2 → URL Generator，scopes 勾 `bot` 與 `applications.commands`，權限勾 `Send Messages`、`Embed Links`、`Add Reactions`、`Read Message History` → 開產生的連結選伺服器。

之後每次 main 上動到 `bot/`（或曲庫資料每日更新）都會自動重新部署。檢查：`https://pjsk-bot.<你的子網域>.workers.dev/health` 會回功能數、玩家數與統計（網址在 Actions 的 deploy 步驟會印出來）。

**不想把 token 放進 GitHub？** 合併後 Worker 已部署，開 `https://pjsk-bot.<你的子網域>.workers.dev/setup`，貼上 Bot token 按一下：Worker 會向 Discord 驗明正身、把設定存進自己的儲存空間、設好 Interactions Endpoint、註冊 100 個指令，並給你邀請連結。這條路完全不需要 Cloudflare 金鑰，換 token 時重貼一次即可（只接受同一個應用程式的 token）。命令列版：`curl -X POST https://…/bootstrap -H 'content-type: application/json' -d '{"token":"<Bot token>"}'`。

**建議先設 `BOOTSTRAP_SECRET`。** 還沒綁定的 Worker 會接受第一個送來的有效 Bot token，剛部署、還沒設定的那段時間，知道網址的人可以搶先綁上自己的應用程式。先 `wrangler secret put BOOTSTRAP_SECRET`（自訂一串長亂數）之後，`/bootstrap` 一律要帶這把密鑰：網頁版改開 `https://…/setup#<密鑰>`（密鑰放在 `#` 後面，只留在瀏覽器，不會送進伺服器的存取紀錄），命令列版加上 `-H 'authorization: Bearer <密鑰>'`。沒帶或帶錯會回 401，Worker 不會去問 Discord、也不會綁定。沒設這個變數時行為與以前相同。

手動做也行（在 `bot/`，第一次會開瀏覽器登入 Cloudflare）：
```bash
npm install
npm run deploy:workers                                         # 印出 Worker 網址
DISCORD_TOKEN=… WORKER_URL=https://pjsk-bot.xxx.workers.dev node scripts/setup-discord.mjs   # 機密＋Endpoint＋註冊指令一次做完
```
自訂網域：把 `wrangler.toml` 的 `[[routes]]` 打開，並在 repo Variables 設 `WORKER_URL`。

本機驗證（不需要任何帳號，會啟動真的 workerd 執行環境，模擬 Discord 簽過名的互動打進來）：`node scripts/probe-workers.mjs`。

Workers 版的內部設計：單例 Durable Object 收所有互動、狀態放它的 SQLite storage（每個玩家、每個伺服器各一個鍵，只寫回這次碰到的鍵），所有互動排隊處理所以經濟系統沒有競態；進行中的遊戲／測驗與指令冷卻也一起落地（Durable Object 閒置 10 秒就會休眠、記憶體清空，所以不能只放記憶體），玩家在兩次按鈕之間停多久都沒關係；功能跑超過 2.2 秒（例如 AI 解讀）會先回「延遲」再用 REST 補上結果；每分鐘的 Cron 打 `/tick` 處理提醒、倒數、抽獎。

### 網站「機器人管理」（Workers 版）

網站的 `/me/account/botadm` 頁面可以直接管理這個機器人，不必進 Discord 打指令：

- **站台管理員**（網站上已核准的 `is_admin` 帳號）：看機器人所在的所有伺服器（含已離開但還留有資料的）、改任何伺服器的設定、改機器人的在線狀態與狀態文字、讓機器人離開、清除資料（7 天內可復原）、封鎖／解除封鎖伺服器。
- **伺服器管理員**（在 Discord 是伺服器擁有者，或有「管理伺服器」權限）：只看得到自己管理、而且機器人在裡面的伺服器，可以改設定；擁有者或有「管理員」權限的人還可以讓機器人離開、清除自己伺服器的資料（看下面的 `ADMIN_GUILD_DESTRUCTIVE`）。封鎖只有站台管理員能做。

網站送來的是 `POST /admin/<op>`，用共用密鑰做 HMAC 簽章（含時間戳與一次性亂數，擋重放），機器人驗完簽章後**自己再向 Discord 確認一次權限**，不採信網站的判斷。設定與操作紀錄（誰、什麼時候、改了什麼）存在網站那邊。

| 設定 | 位置 | 說明 |
|---|---|---|
| `BOT_ADMIN_SECRET` | 機密（`wrangler secret put BOT_ADMIN_SECRET`），**兩個 Worker 要設同一串** | 至少 32 字的隨機字串（例如 `openssl rand -hex 32`）。沒設或太短時 `/admin/*` 一律回 503，網頁管理等於關閉 |
| `ADMIN_GUILD_DESTRUCTIVE` | `wrangler.toml` 的 `[vars]` | 伺服器管理員（擁有者或「管理員」權限）可以做的事：`leave+clear`（預設，可離開、可清除／復原）、`leave`（只能離開）、`none`（都不行）。打錯字當成 `none` |
| `BOT_OWNER_UIDS` | `wrangler.toml` 的 `[vars]` | 選用。網站帳號 id（逗號分隔）。有設時只有這些帳號算站台管理員；任何站台管理員都能把別人升成管理員，所以設定好之後建議填上 |

- 封鎖的伺服器：互動一律只回一句「本機器人已停止為這個伺服器提供服務。」、不跑任何功能，背景每 10 分鐘最多試一次離開；每 30 分鐘的伺服器盤點（翻頁列出所有伺服器，也是 `/botstats` 的伺服器數）也會把機器人請出去。
- 清除的資料放在 Durable Object 的 `t:` 鍵（回收區），7 天後由 cron 丟掉；回收區不會在 Worker 啟動時讀進記憶體。
- 網站設定的在線狀態存在 Worker 自己的儲存空間，重新部署或休眠醒來都會沿用，優先於 `PRESENCE_TEXT`／`PRESENCE_TYPE`。
- **緊急開關**：`wrangler secret delete BOT_ADMIN_SECRET`，網頁管理立刻停用（`/admin/*` 回 503），機器人本身照常運作。
- 容器版沒有對外的 HTTP 介面，不能從網站管理；它會照封鎖名單與存下來的狀態行事（需要共用同一份資料時）。

### 🐳 部署成容器（完整功能）

映像由 GitHub Actions 自動建好：`ghcr.io/01460421/sekai-center-bot:latest`（建置上下文是 repo 根目錄，因為要帶上 `data/` 的五個資料檔）。

```bash
# 任何有 Docker 的機器
docker run -d --name sekai-bot --restart unless-stopped \
  -e DISCORD_TOKEN=… -e APP_ID=… \
  -v sekai-bot-data:/data ghcr.io/01460421/sekai-center-bot:latest
# 自己建：在 repo 根目錄
docker build -f bot/Dockerfile -t sekai-center-bot .
```

| 平台 | 設定檔 | 做法 |
|---|---|---|
| **Fly.io** | `bot/fly.toml` | 在 repo 根目錄：`fly launch --no-deploy --copy-config --config bot/fly.toml`（改 app 名）→ `fly volumes create bot_data --size 1 --region nrt --config bot/fly.toml` → `fly secrets set DISCORD_TOKEN=… APP_ID=… --config bot/fly.toml` → `fly deploy . --config bot/fly.toml` |
| **Railway** | `bot/railway.json` | New Project → Deploy from GitHub → 服務設定 Root Directory 留根目錄、Config-as-code 填 `bot/railway.json`；Variables 加 `DISCORD_TOKEN`、`APP_ID`；Volumes 掛到 `/data` |
| **Render** | `render.yaml`（repo 根目錄） | New → Blueprint → 選 repo；Environment 填 `DISCORD_TOKEN`、`APP_ID` |
| **VPS／NAS** | `bot/Dockerfile` | 上面的 `docker run`；或不用 Docker：`git clone` → `cd bot && npm ci --omit=dev` → pm2／systemd（見下方） |

註冊斜線指令一次即可（任一台有 `.env` 的機器）：`npm run register`，或 `node scripts/setup-discord.mjs --skip-secrets`（不用手抄 Application ID）。

容器版與 Workers 版**不要同時接同一個 Discord 應用程式**：設了 Interactions Endpoint URL 之後 Discord 會把互動送去 Worker，Gateway 那邊就收不到斜線指令。要換回容器版，把 Discord 後台的 Interactions Endpoint URL 清空即可。

## 本機開發

需要 Node.js 22 以上。

1. **建立 Discord 應用程式**：<https://discord.com/developers/applications> → New Application → Bot 分頁 → Reset Token 取得 token。
   在 Bot 分頁的 Privileged Gateway Intents 開啟 **Server Members Intent** 與 **Message Content Intent**（歡迎訊息、聊天經驗值、AFK、自動反應需要）。
2. **邀請機器人**：OAuth2 → URL Generator，scopes 勾 `bot` 與 `applications.commands`，權限至少 `Send Messages`、`Embed Links`、`Add Reactions`、`Read Message History`、`Use External Emojis`。
3. **設定**：
   ```bash
   cd bot
   cp .env.example .env      # 填 DISCORD_TOKEN、APP_ID（General Information 的 Application ID）
   npm install
   ```
4. **註冊斜線指令**：
   ```bash
   GUILD_ID=你的伺服器ID npm run register   # 開發：只註冊到一個伺服器，立即生效
   npm run register                          # 正式：全域註冊，最多一小時生效
   ```
5. **啟動**：
   ```bash
   npm start
   ```

### 常駐執行

pm2：
```bash
npm i -g pm2
pm2 start src/index.js --name sekai-bot --cwd /path/to/bot
pm2 save && pm2 startup
```

systemd（`/etc/systemd/system/sekai-bot.service`）：
```ini
[Unit]
Description=SEKAI 資源中心 機器人
After=network-online.target

[Service]
WorkingDirectory=/path/to/Project-sekai-center/bot
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

狀態檔預設在 `bot/state/state.json`（已 gitignore），備份這個檔就是備份全部玩家資料。關機訊號（SIGINT／SIGTERM）會先把未寫入的變更存檔。

### 環境變數

| 變數 | 必要 | 說明 |
|---|---|---|
| `DISCORD_TOKEN` | 是 | Bot token |
| `APP_ID` | 註冊指令時 | Application ID |
| `DISCORD_PUBLIC_KEY` | Workers 版 | 驗證 Discord 請求簽章 |
| `REGISTER_SECRET` | Workers 版（選用） | `POST /register` 的密鑰 |
| `BOOTSTRAP_SECRET` | Workers 版（選用，建議設） | 設了之後 `POST /bootstrap` 要帶 `Authorization: Bearer <密鑰>`，網頁版開 `/setup#<密鑰>`；沒設時，還沒綁定的 Worker 誰先送有效 token 就綁誰 |
| `BOT_ADMIN_SECRET` | Workers 版（選用） | 網站「機器人管理」的簽章密鑰，至少 32 字，網站 Worker 要設同一串；沒設＝網頁管理關閉 |
| `ADMIN_GUILD_DESTRUCTIVE` | Workers 版（選用） | `leave+clear`（預設）／`leave`／`none`：伺服器管理員能不能從網站讓機器人離開、清除資料 |
| `BOT_OWNER_UIDS` | Workers 版（選用） | 只讓這些網站帳號 id 當站台管理員（逗號分隔）；沒設＝所有已核准的網站管理員 |
| `GUILD_ID` | 否 | 設了就只註冊到這個伺服器（開發用） |
| `STATE_FILE` | 否 | 容器版狀態檔路徑，預設 `bot/state/state.json`（Docker 映像預設 `/data/state.json`） |
| `ANTHROPIC_API_KEY` | 否 | 啟用 AI：`/chat` 對話、@機器人 回話（容器版）、占卜／測驗解讀 |
| `AI_MODEL` | 否 | 預設 `claude-sonnet-5-5`；`claude-opus-5-5` 也可以（兩者都會自動加伺服器端 fallback） |
| `AI_DAILY_PER_USER` | 否 | 每人每日 AI 解讀次數上限，預設 10 |
| `AI_CHAT_DAILY_PER_USER` | 否 | 每人每日 AI 對話次數上限，預設 40 |
| `AI_DAILY_TOTAL` | 否 | 整個機器人每天的 AI 次數總上限（解讀＋對話合計），預設 1500，`0` 不限；出錯或忙線不扣額度 |
| `DEFER_MS` | 否 | 功能超過這麼多毫秒還沒回應就先告訴 Discord「稍等」，預設 2200（兩版皆是） |
| `COMMAND_LANG` | 否 | 預設 `zh`：註冊中文指令名（英文 id 為英文介面的顯示名）；`en` 則照英文 id 註冊 |

### 套件

| 套件 | 用途 | 誰需要 |
|---|---|---|
| `discord.js` ^14 | Gateway 介接層 | 容器版 |
| `@anthropic-ai/sdk` | AI 解讀（動態載入，沒設金鑰不會碰） | 兩版皆選用 |
| `wrangler` ^4（dev） | Workers 打包／部署／本機 workerd | Workers 版 |

核心、100 個功能、註冊腳本與測試不依賴任何套件，`npm test` 不需要 `npm install`。`package-lock.json` 已提交，`npm ci` 可重現。

## 測試

```bash
cd bot
npm test                      # node --test；不需要 token 也不需要 npm install
npm run check                 # 全部檔案 node --check
npm run build:workers         # wrangler 打包檢查（不上傳）
node scripts/probe-workers.mjs  # 真的 workerd 上跑 Workers 版，模擬簽過名的 Discord 互動
npm run features              # 印出 100 個功能的 Markdown 表格（README 下方那份）
```

測試分四支：`registry`（恰好 100 且不超過 Discord 的 100 個全域指令上限、指令 JSON 合法）、`smoke`（每個指令與每個按鈕／選單）、`logic`（純邏輯與流程；AI 對話用假的 Claude client 測：延遲→補結果、記憶、系統提示內容、工具呼叫與白名單、額度、拒答、@機器人）、`worker`（Workers 版端對端：真的產 Ed25519 金鑰簽請求，走完驗簽 → Durable Object → 互動回應 → 持久化 → cron → 延遲回應 → 模擬 DO 休眠後重建、進行中的遊戲照樣接著玩）。

CI（`.github/workflows/ci.yml` 的 `bot` job）每次 PR 都會跑檢查與測試；`bot-deploy.yml` 在 main 上部署。

## 目錄結構

```
bot/
  src/index.js          容器版介接層（discord.js v14 Gateway）
  src/worker.js         Cloudflare Workers 版介接層（HTTP 互動 + Durable Object 儲存 + Cron）
  wrangler.toml         Workers 設定；Dockerfile / fly.toml / railway.json 容器版設定（render.yaml 在 repo 根目錄）
  src/core/
    discord-http.js     HTTP 互動共用：Ed25519 驗簽、REST、互動 payload → 核心輸入（Node 與 Workers 通用）
    store-file.js       FileStore：容器版的 JSON 檔持久化
    bot.js              核心：指令／按鈕／選單／表單分派、冷卻、權限、被動事件、排程 tick
    ctx.js              功能看到的世界（reply/update/showModal/u()/g()/rng/ai）
    registry.js         功能註冊表：驗證、彙整成 Discord 指令 JSON、分類
    store.js            MemoryStore（記憶體層；FileStore 與 Workers 的 DOStore 都繼承它）
    ui.js               embed／按鈕／選單／modal 的原生 JSON 建構、custom_id 編解碼
    opts.js             斜線指令參數簡寫
    oracle.js           占卜引擎：日期種子、星座、生肖、靈數、問卷流程
    sessions.js         進行中的遊戲（記憶體、TTL）、冷卻、計時器
    helpers.js          發錢、任務、成就、等級換算
    sekai.js            世界計畫資料存取（讀 ../../data/*.js：曲庫、卡片、卡片詳情與技能、卡池）
    live.js             網站的即時與歷史資料：榜線／前百（HiSekai → 網站代理 → Haruki 備援）、榜線快照走勢、歷史最終榜線
    ai.js               選用的 AI 層（@anthropic-ai/sdk，動態載入）：narrate() 解讀、chat() 對話（含 tool loop、每日額度、拒答處理）
    i18n.js             指令的中文名對照：註冊時換成中文、收到互動換回英文 id、訊息裡的 /指令 提示換中文
    rng.js              可種子化的亂數
  src/content/          塔羅 78、易經 64、盧恩 24、星座／生肖文案、MBTI／五大／九型／心理測驗題庫、
                        解夢字典、籤詩、宜忌、幸運餅乾、Wordle／猜單字詞庫、真心話大冒險、話題、題庫…
  src/features/         100 個功能，11 個分類檔，每檔 default export 一個功能陣列（11-ai.js 是 /chat：人設、記憶、run_command 工具、@機器人 回話）
  scripts/register.js   註冊斜線指令（純 fetch，不需要 discord.js）
  scripts/setup-discord.mjs  只憑 token 把 Discord 接好：取 App ID／Public Key、寫 Worker 機密、設 Endpoint、註冊指令
  scripts/list-features.js
  scripts/probe-workers.mjs  本機 workerd 上跑 Workers 版並模擬 Discord 互動
  test/                 harness（假介接層）、registry／smoke／logic／worker 測試
```

## 新增功能

一個功能就是一個物件，放進 `src/features/` 任一檔案的陣列裡：

```js
const hello = {
  name: 'hello', description: '打招呼', category: 'fun',
  options: [str('name', '對誰', { maxLen: 20 })],          // Discord API 原生 option（見 core/opts.js）
  cooldown: 5,                                              // 秒（選用）；admin: true 需要「管理伺服器」；guildOnly: false 允許私訊
  async run(ctx) {
    await ctx.reply({ content: `嗨 ${ctx.opt('name') || ctx.user.name}`, components: [row(button({ id: cid('hello', 'again', ctx.user.id), label: '再一次' }))] });
  },
  buttons: { async again(ctx) { if (!ctx.isOwner(ctx.data[0])) return ctx.reply({ content: '不是你的按鈕', ephemeral: true }); await ctx.update({ content: '嗨嗨' }); } },
  // selects: { action(ctx) }、modals: { action(ctx) }、autocomplete(ctx, focused)、
  // events: { messageCreate(bot, m), memberJoin(bot, m) }、tick(bot, now)
};
```

`custom_id` 一律用 `cid(功能名, 動作, ...資料)` 產生，核心會依功能名與動作分派到 `buttons/selects/modals` 裡的同名處理器，`ctx.data` 是後面的資料段。多步驟狀態放 `ctx.bot.sessions`（記憶體、30 分鐘 TTL），玩家的持久資料放 `ctx.u()`（本伺服器的紀錄）或 `ctx.g()`（伺服器設定與共用狀態）。

寫完跑 `npm test`：煙霧測試會自動把新功能跑一遍並按過每個按鈕。

新功能要在 `src/core/i18n.js` 的對照表加上中文名（指令、子指令、參數），`logic` 測試會擋沒對照的功能。

**名額**：Discord 每個應用程式最多 **100 個全域斜線指令**（超過就整批註冊失敗，`registry` 測試會先擋下）。現在剛好 100 個，要加新指令得先把某個既有指令併掉——把相關功能做成同一個指令的子指令或選項不佔名額（例如歐洲人排行是 `/leaderboard by:luck`，不另開 `/luckrank`）。

## 100 個功能

Discord 上看到的是中文指令名（英文介面的使用者看到英文 id）；程式、custom_id、AI 工具與本文件一律用英文 id 稱呼。

### 🔮 占卜算命（12）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 1 | `/塔羅`（`tarot`） | 塔羅占卜：單張、三張、二選一、戀愛、五張十字牌陣 | 按鈕 |
| 2 | `/星座運勢`（`horoscope`） | 星座今日運勢（愛情／事業／財運／健康，含幸運色與數字） | 選單 |
| 3 | `/生肖運勢`（`zodiac`） | 生肖今日運勢與本命年、相合相沖 | — |
| 4 | `/易經`（`iching`） | 易經卜卦：三枚銅錢起六爻，看本卦與變卦 | — |
| 5 | `/御神籤`（`omikuji`） | 抽御神籤：大吉到大凶，附願望、戀愛、學業、工作等籤文 | 按鈕 |
| 6 | `/生命靈數`（`numerology`） | 生命靈數：由生日算出主命數、生日數、流年數 | — |
| 7 | `/盧恩`（`runes`） | 盧恩符文占卜：抽一枚或三枚古弗薩克符文 | — |
| 8 | `/今日宜忌`（`almanac`） | 今日宜忌：像老黃曆一樣，但是給現代人看的 | — |
| 9 | `/解夢`（`dream`） | 解夢：輸入夢境關鍵字或描述，找出象徵意義 | — |
| 10 | `/生日解析`（`birthchart`） | 生日全解析：星座、生肖、生命靈數、誕生花與誕生石一次看 | — |
| 11 | `/幸運餅乾`（`fortunecookie`） | 掰開今天的幸運餅乾：一句籤語加六個幸運數字 | — |
| 12 | `/占星骰`（`astrodice`） | 占星骰：擲出行星、星座、宮位三顆骰子，快速回答一個問題 | — |

### 🧠 性格測驗（10）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 13 | `/mbti`（`mbti`） | MBTI 十六型人格測驗（16 題），或查詢某型與配對 | 按鈕 |
| 14 | `/五大人格`（`bigfive`） | 五大人格測驗（15 題）：開放、盡責、外向、親和、神經質 | 按鈕 |
| 15 | `/戀愛類型`（`lovestyle`） | 戀愛類型測驗（8 題）：烈焰、大地、深海、微風還是全能型？ | 按鈕 |
| 16 | `/靈魂動物`（`animal`） | 靈魂動物測驗（8 題）：找出最像你的動物 | 按鈕 |
| 17 | `/色彩心理`（`color`） | 色彩心理測驗：憑直覺選一個顏色，看看現在的你 | 選單 |
| 18 | `/左右腦`（`brain`） | 左右腦測驗（10 題）：你是邏輯派還是直覺派？ | 按鈕 |
| 19 | `/九型人格`（`enneagram`） | 九型人格測驗（18 題） | 按鈕 |
| 20 | `/心理測驗`（`psytest`） | 心理測驗：一題定生死的情境小測驗，每次隨機一題 | 按鈕 |
| 21 | `/壓力指數`（`stress`） | 壓力指數測驗（10 題），看看最近的你有多緊繃 | 按鈕 |
| 22 | `/血型`（`bloodtype`） | 血型性格與血型配對 | — |

### 💞 社交互動（11）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 23 | `/配對`（`ship`） | 配對指數：算兩個人的契合度（結果固定不會變） | — |
| 24 | `/星座配對`（`zodiacmatch`） | 星座配對：兩個星座的愛情與友情相容度 | — |
| 25 | `/姓名配對`（`namematch`） | 姓名配對：輸入兩個名字算緣分 | — |
| 26 | `/結婚`（`marry`） | 結婚系統：求婚、接受、離婚、看結婚狀態 | 按鈕 |
| 27 | `/個人檔案`（`profile`） | 個人檔案：等級、水晶、稱號、推し、測驗結果、成就 | — |
| 28 | `/互動`（`interact`） | 互動動作：抱抱、摸頭、戳戳、擊掌、加油、敲頭、餵食、揮手 | — |
| 29 | `/聲望`（`rep`） | 給某人一點聲望（每人每天對同一個人一次） | — |
| 30 | `/生日`（`birthday`） | 登記生日、看今日壽星與即將到來的生日 | — |
| 31 | `/離開`（`afk`） | 設定 AFK 狀態；有人 @ 你時機器人會代為說明，你一發言就自動解除 | 被動事件 |
| 32 | `/匿名留言`（`confess`） | 匿名留言／告白：機器人代為發到這個頻道，不會記錄是誰 | — |
| 33 | `/稱號`（`title`） | 選擇顯示在個人檔案的稱號（從商店購買或成就取得） | 選單 |

### 🎮 小遊戲（12）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 34 | `/猜數字`（`guess`） | 猜數字：機器人想一個數字，你來猜（會提示大小） | — |
| 35 | `/剪刀石頭布`（`rps`） | 剪刀石頭布：跟機器人或指定的人對戰 | 按鈕 |
| 36 | `/井字遊戲`（`tictactoe`） | 井字遊戲：跟機器人或指定的人下 | 按鈕 |
| 37 | `/四子棋`（`connect4`） | 四子棋：跟機器人或指定的人對戰 | 按鈕 |
| 38 | `/21點`（`blackjack`） | 21 點：要牌、停牌、加倍，可以押水晶 | 按鈕 |
| 39 | `/拉霸`（`slots`） | 拉霸機：押注轉一把 | 按鈕 |
| 40 | `/比大小`（`hilo`） | 比大小：連續猜對彩池越滾越大，隨時可以收手 | 按鈕 |
| 41 | `/踩地雷`（`minesweeper`） | 踩地雷：5×5、4 顆雷，第一步保證安全 | 按鈕 |
| 42 | `/翻牌記憶`（`memory`） | 翻牌記憶：4×4 找出 8 組配對，越少步越多獎勵 | 按鈕 |
| 43 | `/猜單字`（`hangman`） | 猜單字（音樂與世界計畫主題的英文字） | 按鈕、表單 |
| 44 | `/wordle`（`wordle`） | Wordle：六次機會猜出五字母英文單字 | 按鈕、表單 |
| 45 | `/反應速度`（`reaction`） | 反應速度測試：按鈕變綠的瞬間按下去，比誰快 | 按鈕 |

### 🎉 趣味（12）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 46 | `/八號球`（`eightball`） | 神奇八號球：問一個是非題 | — |
| 47 | `/幫我選`（`choose`） | 幫我選：用逗號、頓號或空白分開選項 | — |
| 48 | `/擲骰`（`dice`） | 擲骰子：支援 2d6+3 這種寫法 | — |
| 49 | `/硬幣`（`coin`） | 擲硬幣（可一次擲多枚） | — |
| 50 | `/投票`（`poll`） | 發起投票（最多 5 個選項，用 \| 分開） | 按鈕 |
| 51 | `/你寧願`（`wyr`） | 你寧願：二選一，大家一起投 | 按鈕 |
| 52 | `/真心話大冒險`（`truthdare`） | 真心話大冒險 | 按鈕 |
| 53 | `/評分`（`rate`） | 幫任何東西打分數（0～10，結果固定） | — |
| 54 | `/話題`（`topic`） | 沒話聊？抽一個聊天話題 | 按鈕 |
| 55 | `/隨機點名`（`someone`） | 隨機點一個伺服器成員 | — |
| 56 | `/文字接龍`（`wordchain`） | 文字接龍：下一個詞的第一個字要接上一個詞的最後一個字 | — |
| 57 | `/故事接龍`（`story`） | 故事接龍：大家一人一句寫故事 | — |

### 💎 經濟（10）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 58 | `/簽到`（`daily`） | 每日簽到領水晶，連續簽到獎勵更多 | — |
| 59 | `/餘額`（`balance`） | 查看水晶餘額 | — |
| 60 | `/轉帳`（`pay`） | 轉水晶給別人 | — |
| 61 | `/打工`（`work`） | 打工賺水晶（每小時一次） | — |
| 62 | `/商店`（`shop`） | 商店：稱號、道具、禮物 | 選單 |
| 63 | `/背包`（`inventory`） | 背包：查看、使用道具，或把禮物送人 | 表單 |
| 64 | `/富豪榜`（`richlist`） | 本伺服器富豪榜（錢包＋銀行） | — |
| 65 | `/押注`（`bet`） | 押注猜硬幣：猜對翻倍 | — |
| 66 | `/樂透`（`lottery`） | 樂透：買彩券進彩池，開獎抽一位幸運兒 | — |
| 67 | `/銀行`（`bank`） | 銀行：存款每天簽到時領 1% 利息（上限 500） | — |

### 🎰 轉蛋收藏（7）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 68 | `/轉蛋`（`gacha`） | 模擬轉蛋：單抽、十連、百連（4★ 3%、3★ 8.5%，十連保底 3★） | 按鈕 |
| 69 | `/圖鑑`（`collection`） | 我的圖鑑：擁有的卡片統計，可依角色查看 | — |
| 70 | `/抽卡統計`（`gachastats`） | 抽卡統計：4★ 率、期望值、天井進度（距上次 4★、300 抽交換）、最愛角色 | — |
| 71 | `/卡片`（`card`） | 卡片查詢：稀有度、屬性、滿等綜合力、技能敘述、招募台詞（支援自動完成） | 自動完成 |
| 72 | `/交換`（`trade`） | 把你的重複卡送給別人（對方要按接受） | 按鈕 |
| 73 | `/願望單`（`wishlist`） | 願望單與推し：設定最想抽到的角色，抽到 4★ 時會特別提示 | 自動完成 |
| 74 | `/卡池情報`（`gachalist`） | 台服卡池情報：進行中與兩週內的卡池 | — |

### 🎵 問答與音樂（10）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 75 | `/問答`（`quiz`） | 綜合問答：世界計畫題或常識題，答對得水晶 | 按鈕 |
| 76 | `/猜歌`（`songquiz`） | 猜歌：從 BPM、長度、難度等提示猜出是哪一首 | 按鈕 |
| 77 | `/猜角色`（`charaquiz`） | 猜角色：從生日、團體、暱稱猜出是誰 | 按鈕 |
| 78 | `/搶答`（`speedquiz`） | 搶答：全頻道一起搶，最先答對的人得分 | 按鈕 |
| 79 | `/問答排行`（`quizrank`） | 問答排行榜（本伺服器） | — |
| 80 | `/歌曲`（`song`） | 歌曲查詢：難度、物量、BPM、長度 | 自動完成 |
| 81 | `/隨機選曲`（`randomsong`） | 隨機選一首歌（可指定難度與等級範圍） | 按鈕 |
| 82 | `/歌單`（`setlist`） | 隨機歌單：協力前抽 N 首歌 | — |
| 83 | `/歌曲對決`（`songbattle`） | 歌曲對決：兩首歌，大家投票選出比較喜歡的 | 按鈕 |
| 84 | `/活動`（`event`） | 活動：台服日曆、即時榜線與前百（同網站排名頁）、歷史榜線，以及日服現況 | — |

### 🏆 等級與社群（10）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 85 | `/等級`（`rank`） | 我的等級與經驗（聊天就會累積） | 被動事件 |
| 86 | `/排行榜`（`leaderboard`） | 排行榜（本伺服器）：等級、發言、聲望、遊戲勝場、本週發言、歐洲人（4★ 率） | — |
| 87 | `/成就`（`achievements`） | 成就一覽：已解鎖與未解鎖 | — |
| 88 | `/每日任務`（`quest`） | 每日任務：完成後領取獎勵 | 按鈕 |
| 89 | `/簽到紀錄`（`streak`） | 連續簽到與活躍統計 | — |
| 90 | `/抽獎`（`raffle`） | 抽獎：大家按按鈕參加，發起人或時間到自動開獎 | 按鈕、排程 |
| 91 | `/分組`（`team`） | 隨機分組：把名單（或你所在語音頻道的人）分成 N 組 | — |
| 92 | `/提醒`（`remind`） | 設定提醒：幾分鐘後在這個頻道 @ 你 | 排程 |
| 93 | `/倒數`（`countdown`） | 倒數計時：顯示動態倒數，時間到會通知 | 排程 |
| 94 | `/計數器`（`counter`） | 共用計數器：例如記今天打了幾場協力，大家都能按 +1 | 按鈕 |

### ⚙️ 伺服器（5）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 95 | `/歡迎訊息`（`welcome`） | 設定新成員歡迎訊息（{user} 會換成 @ 對方，{server} 換成伺服器名） | 被動事件 |
| 96 | `/自動反應`（`autoreact`） | 關鍵字自動反應：訊息包含某個詞時機器人加上表情 | 被動事件 |
| 97 | `/說明`（`help`） | 指令清單：依分類查看全部功能 | 選單 |
| 98 | `/設定`（`settings`） | 伺服器設定：經驗值開關、貨幣名稱、問答獎勵、AI 對話的個性、固定頻道 | — |
| 99 | `/機器人統計`（`botstats`） | 機器人統計：上線時間、用量、最熱門的指令 | — |

### 🤖 AI 對話（1）

| # | 指令 | 說明 | 互動 |
|---|---|---|---|
| 100 | `/聊天`（`chat`） | 跟機器人聊天：記得你說過的、認識你，還能幫你查歌、看活動、簽到、抽塔羅 | 按鈕、表單、被動事件 |

## 資料來源與致謝

- 曲庫、卡片、卡池資料：本 repo `data/`（由網站的 GitHub Actions 每日更新）
- 角色 SD 頭像與卡片縮圖：storage.sekai.best
- 塔羅、易經、盧恩、星座等文案為本專案原創整理，僅供娛樂
