/* 管理員後台 API（/admin/*）。

   Claude 代理的安全模型：管理員被授權的只有「用自然語言查資料、產報表」，是唯讀的。
   所以這裡刻意不給 Claude 任何工具，也不讓它的輸出決定接下來要跑什麼 —— 沒有 eval、
   沒有 new Function、沒有「把回傳值當 SQL 執行」。流程固定是：本檔先用寫死的唯讀
   SELECT 把資料查成一份快照，連同管理員的問題一起送出去，Claude 只負責把快照翻成人話。
   這樣就算問題裡被塞了奇怪的指令，最壞結果也只是「回答得很怪」，動不到任何資料。

   個資最小化：送進 Claude 的快照只有聚合數字與活動榜線，沒有 email、Google sub、
   Discord id，也沒有玩家 uid —— 這些欄位對「回答統計問題」毫無幫助，帶出去只是風險。 */

import { aiFetch } from './relay.js';
import { allowOrigin, corsHeaders, preflight } from './cors.js';
import { handleDashboard } from './dashboard.js';
import { sendMail, renderTest, mailTransport, mailStatus, ensureMailSchema, cleanEmail, unsubUrl, maskEmail } from './mail.js';
import { listUsers, reviewUser, setAdmin, getUser, logAdmin, listAdminLog,
  logTool,
  listToolLog,
  createTask,
  listTasks,
  pendingOrders, confirmOrder, aiUsageRows, aiUsageByUser, aiUsageDaily, aiOpsByUser, twDayStart } from './db.js';
import { summarize, costUsd, priceOf } from './pricing.js';
import { hiStats } from './hi.js';
import { handleAnnAdmin } from './ann.js';
import { chatGemini, hasGemini, geminiModel, listGeminiModels, runLanes, lanesReport } from './gemini.js';
import { teleReport } from './telemetry.js';
import { checkPipeline, pipelineStatus } from './pipeline.js';
import { listSecrets, setSecret } from './secrets.js';
import { ttsTest } from './ttstest.js';
import { liveAdmin, liveDiag } from './live.js';
import { setLive } from './liveset.js';
import { aiLogReport } from './lyrics.js';
import { asrJobReport, setAsrJobPaused } from './asrjob.js';
import { surveyReport } from './survey.js';
import { ytInstReport, runYtInst } from './ytinst.js';

/* 模型 id 與參數依 claude-api skill 查證，不是憑記憶寫的。
   Opus 5 預設就跑 adaptive thinking，不必（也不能）再給 budget_tokens；
   effort 用 medium 是後台同步請求的折衷：這種「把數字講成人話」的活不需要 xhigh，
   但管理員在等回應，延遲比多想幾秒更值錢。 */
/* 模型可由 env 覆蓋,不必改程式碼就能換。
   sonnet-5 是 $2/$10 per MTok,opus-5 是 $5/$10 → $5/$25,
   以實測的 in 20,772 / out 1,386 換算,每次從 $0.139 降到 $0.055（省六成）。 */
const MODEL = 'claude-sonnet-5';
const MAX_TOKENS = 8000;
const EFFORT = 'medium';
/* 安全拒答時由伺服器端接手改用別的模型；這個 beta 只配得上 fallbacks: "default" 純量寫法 */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const HISEKAI = 'https://api.hisekai.org/tw';
const UA = 'project-sekai-center/1.0 (+https://project-sekai-center.vercel.app) admin-console';

/* 後台回應一律 no-store：這裡面是使用者名單與稽核紀錄，不該被任何中間層留下來 */
/* 後台跟主站不同來源（主站 project-sekai-center.com，這裡是 games 子網域），
   而 session 在 cookie，所以每個回應都得帶具名的 Allow-Origin 與 Allow-Credentials。
   少了它，瀏覽器連讀都讀不到，POST 的 preflight 更是直接失敗 —— 整個後台會叫不動。
   規則跟 api.js 完全一樣，所以直接共用那份實作，不要另寫一套走鐘。 */
/* 以前 req/env 存在模組層級的變數裡。同一個 isolate 會同時處理多個請求，
   A 在 await（D1、Claude）期間 B 進來就把變數蓋掉，A 的回應會帶著 B 的 Origin
   算出來的 CORS 標頭 —— 瀏覽器比對不符就整個讀不到。改成每個請求各自綁一份。 */
const mkJson = (req, env) => (o, status) => new Response(JSON.stringify(o), {
  status: status || 200,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...corsHeaders(req, env),
  },
});

const n = v => Number(v || 0);
const rows = (db, sql, ...a) => (a.length ? db.prepare(sql).bind(...a) : db.prepare(sql))
  .all().then(r => r.results || []);
const firstRow = async (db, sql, ...a) => (await rows(db, sql, ...a))[0] || {};

/* ---------- 站台統計（唯讀，語句寫死） ---------- */

/* 三張表各用一句條件式聚合湊齊，比逐項 COUNT 少打好幾次 D1。
   SUM(布林) 在空表會回 NULL，所以出口統一過 n()。 */
async function siteStats(db, env) {
  const t = Math.floor(Date.now() / 1000);
  const d7 = t - 7 * 86400;
  const [aiToday, ai7, ai30] = await Promise.all([
    aiUsageRows(db, { since: t - 86400 }), aiUsageRows(db, { since: d7 }), aiUsageRows(db, { since: t - 30 * 86400 }),
  ]);

  const [u, e, a, w] = await Promise.all([
    firstRow(db, `SELECT COUNT(*) AS total,
        SUM(status='pending')  AS pending,
        SUM(status='approved') AS approved,
        SUM(status='rejected') AS rejected,
        SUM(is_admin=1)        AS admins,
        SUM(created_at >= ?)   AS new_7d,
        SUM(discord_id IS NOT NULL) AS discord_linked
      FROM users`, d7),
    firstRow(db, `SELECT COUNT(*) AS total,
        SUM(created_at >= ?)         AS last_7d,
        SUM(mailed_at IS NULL AND no_mail = 0) AS unmailed,
        SUM(mail_error IS NOT NULL AND mail_error NOT LIKE 'skip:%') AS mail_failed
      FROM events`, d7),
    firstRow(db, `SELECT COUNT(*) AS total, SUM(created_at >= ?) AS last_7d,
        SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out
      FROM admin_log`, d7),
    rows(db, `SELECT kind, COUNT(*) AS total, SUM(enabled=1) AS enabled
      FROM watches GROUP BY kind ORDER BY total DESC`),
  ]);

  const byKind = w.map(r => ({ kind: r.kind, total: n(r.total), enabled: n(r.enabled) }));
  return {
    generated_at: new Date(t * 1000).toISOString(),
    users: {
      total: n(u.total), pending: n(u.pending), approved: n(u.approved),
      rejected: n(u.rejected), admins: n(u.admins), new_7d: n(u.new_7d),
      discord_linked: n(u.discord_linked),
    },
    watches: {
      total: byKind.reduce((s, k) => s + k.total, 0),
      enabled: byKind.reduce((s, k) => s + k.enabled, 0),
      by_kind: byKind,
    },
    events: {
      total: n(e.total), last_7d: n(e.last_7d),
      unmailed: n(e.unmailed), mail_failed: n(e.mail_failed),
    },
    admin_asks: {
      total: n(a.total), last_7d: n(a.last_7d),
      tokens_in: n(a.tokens_in), tokens_out: n(a.tokens_out),
    },
    ai: {
      total: n(a.total), last_7d: n(a.last_7d),
      today: summarize(aiToday, env), d7: summarize(ai7, env), d30: summarize(ai30, env),
    },
  };
}

/* 只取標題，body 可能長且沒有分析價值；user_id 一律不帶出去 */
/* 舊的申請審核通知要整段排除。這些標題會原封不動進入後台助手的唯讀快照,
   而申請是外人送進來的 —— 一旦讓申請者的文字流進 title,他就能對「管理員正在
   使用的那個 AI」下指令。title 本身已經改成程式碼樣板產生（不含任何外來字串），
   這裡是第二道:就算樣板哪天被改壞,也不會變成注入通道。 */
const recentEventTitles = db =>
  rows(db, "SELECT title, created_at FROM events WHERE watch_id NOT LIKE 'apply:%' AND watch_id NOT LIKE 'qa:%' ORDER BY created_at DESC LIMIT 30")
    .then(r => r.map(x => [x.created_at, String(x.title || '').slice(0, 120)]));

/* ---------- 當期榜線（HiSekai） ---------- */

async function fetchJson(path) {
  const r = await fetch(HISEKAI + path, {
    headers: { 'user-agent': UA },
    // 後台是同步請求，來源站慢就放棄不帶這段資料，不要讓管理員一直等
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  /* 回 200 但內容是 null 或陣列時，liveDigest 讀 d.id 會在 allSettled 之外丟錯，
     整個 /admin/ask 變 500。在這裡就當成失敗，讓它走「快照少一段」那條路。 */
  let d = null;
  // 上游回 200 但內容是 HTML（維護頁、被 CDN 擋下）時 r.json() 丟的是看不懂的 SyntaxError，統一成同一句
  try { d = await r.json(); } catch (e) { d = null; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('回應格式非預期');
  return d;
}

/* 前百原始 JSON 有 270KB，整份塞給 Claude 只會吃掉 context 又幫不上忙，
   這裡壓成「頭部名次＋分段榜線」。順帶一提：玩家 uid 是 19 位數，JSON.parse 會失精，
   所以這份摘要完全不碰 profile.id —— 反正個資最小化本來也不該帶它。 */
/* 欄位不是陣列（上游改版、回了物件）就當空的，並濾掉 null 元素，免得 .map 裡讀屬性時炸掉 */
const arr = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
async function liveDigest() {
  const out = {};
  const [top, border] = await Promise.allSettled([
    fetchJson('/event/live/top100'),
    fetchJson('/event/live/border'),
  ]);

  if (top.status === 'fulfilled') {
    const d = top.value;
    out.event = {
      id: d.id, name: d.name,
      start_at: d.start_at, aggregate_at: d.aggregate_at, closed_at: d.closed_at,
      ranking_announce_at: d.ranking_announce_at,   // 榜線公布時間（結算後約 10 分鐘），HiSekai 2026-09 新增
    };
    const rk = arr(d.player_top_100_rankings);
    out.top100 = {
      note: '[rank, name, score]',
      top20: rk.slice(0, 20).map(r => [r.rank, r.name, r.score]),
      marks: rk.filter(r => r.rank === 30 || r.rank === 50 || r.rank === 100)
        .map(r => [r.rank, r.name, r.score]),
    };
  } else {
    out.top100_error = String(top.reason).slice(0, 120);
  }

  if (border.status === 'fulfilled') {
    const d = border.value;
    if (!out.event) {
      out.event = {
        id: d.id, name: d.name,
        start_at: d.start_at, aggregate_at: d.aggregate_at, closed_at: d.closed_at,
        ranking_announce_at: d.ranking_announce_at,
      };
    }
    out.border = {
      note: '[rank, score]',
      rankings: arr(d.player_border_rankings).map(r => [r.rank, r.score]),
    };
    out.world_link = arr(d.world_link_border_rankings).map(w => ({
      chapter: w.chapter, character: w.character,
      start_at: w.start_at, aggregate_at: w.aggregate_at,
      ranking_announce_at: w.ranking_announce_at || w.closed_at,   // 章節物件 2026-09 改名，舊名當後備
      borders: arr(w.player_border_rankings || w.player_borders).map(r => [r.rank, r.score]),
    }));
  } else {
    out.border_error = String(border.reason).slice(0, 120);
  }
  return out;
}

/* ---------- Claude 代理 ---------- */

const SYSTEM = `你是「Project SEKAI 台服資源站」後台的資料分析助手，對象是站台管理員。

你能看到的只有訊息裡那份唯讀資料快照。你沒有任何工具，查不到別的資料，
也無法執行任何操作 —— 需要改設定、停權使用者、寄信時，請直接告訴管理員
該去後台哪個功能自己動手，不要假裝你做了。

規則：
- 只根據快照回答。引用數字時用快照裡的實際值，快照沒有的就明說「這份快照沒有」，
  絕對不要臆測或編造數字。
- 快照裡沒有任何使用者的 email、Google 帳號或 Discord 身分，也沒有玩家 uid。
  不要假裝知道某筆資料是誰，也不要要求管理員提供這些資訊。
- 用繁體中文回答，結論先講，需要時再用條列或表格展開。要產報表就直接給排版好的內容。
- 分數與名次是遊戲當期榜線，時間欄位都是 UTC（ISO 8601），換算成台北時間要加 8 小時。`;

/* withFallback=false 是退路：萬一這個帳號沒開通 server-side fallback beta，
   400 之後拿掉參數重打一次，總比整個問答功能死掉好。只退一次，不會無限遞迴。 */
async function askClaude(env, snapshot, prompt, withFallback = true) {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': env.ANTHROPIC_API_KEY,
    'anthropic-version': '2023-06-01',
  };
  const body = {
    model: env.AI_MODEL || MODEL,
    max_tokens: MAX_TOKENS,
    system: SYSTEM,
    output_config: { effort: EFFORT },
    messages: [{
      role: 'user',
      content: '【唯讀資料快照】\n' + JSON.stringify(snapshot) +
               '\n\n【管理員的問題】\n' + prompt,
    }],
  };
  if (withFallback) {
    body.fallbacks = 'default';
    headers['anthropic-beta'] = FALLBACK_BETA;
  }

  const r = await aiFetch(env)('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const raw = await r.text();
  let d = null;
  try { d = JSON.parse(raw); } catch (e) { /* 非 JSON 的錯誤頁，下面用 raw 當訊息 */ }

  if (!r.ok) {
    const msg = (d && d.error && d.error.message) || raw.slice(0, 200);
    if (withFallback && r.status === 400 && /fallback|beta/i.test(msg)) {
      return askClaude(env, snapshot, prompt, false);
    }
    throw new Error('Claude API ' + r.status + '：' + msg);
  }

  const usage = (d && d.usage) || {};
  const base = {
    model: d && d.model, refused: false,
    tokens_in: n(usage.input_tokens), tokens_out: n(usage.output_tokens),
  };
  // 拒答是 HTTP 200 + stop_reason='refusal'，content 可能是空的，要先擋再讀
  if (d && d.stop_reason === 'refusal') {
    const why = (d.stop_details && d.stop_details.category) || '未分類';
    return { ...base, refused: true, reply: `（安全政策拒絕回答，類別：${why}。換個問法或縮小範圍再試。）` };
  }
  // 只取 text 區塊：thinking 與 fallback 標記區塊不是給人看的內容
  const reply = ((d && d.content) || [])
    .filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
  return { ...base, reply: reply || '（模型沒有回傳內容。）' };
}


/* ---------- 工具呼叫（多輪） ----------

   /admin/ask 是單輪問答：把資料快照塞進 prompt 讓 Claude 回答。
   但管理員要的是「幫我設好 uid、算出接下來兩期的最佳隊伍、我還要跑多久」這種
   跨功能、多步驟的任務 —— 那需要模型自己決定要查什麼、查幾次。

   作法是把工具執行放在**瀏覽器**：站上的計算引擎、卡片資料、榜線快照、教學大全
   本來就都在前端，Worker 沒有那些東西。所以 Worker 只做兩件事：
   代理 Claude API（保護金鑰）與稽核（誰呼叫了什麼工具）。

   安全邊界不變：工具清單由前端寫死，Worker 不執行任何模型產生的程式碼，
   也不把 tools 的內容當指令看待。 */

/* 工具數上限。這個守衛的用意是「別讓前端送一包超大的東西過來」,
   但真正該擋的是位元組數而不是工具支數 —— 40 支肥定義可能比 80 支瘦定義還大。
   所以這裡放寬支數,另外加一道實際的大小上限。
   （踩過:助手擴充到 64 支工具時撞到原本的 40,整個助手回「工具數量過多」全掛。） */
const MAX_TOOLS = 100;
const MAX_TOOLS_BYTES = 160 * 1024;
const MAX_MSGS = 60;

/* 呼叫設定檔。前端只能指名代號,實際的模型與參數一律在這裡決定 ——
   讓前端直接送 model 等於把「要花多少錢」交給任何能打這支 API 的人。

   vision:截圖辨識卡庫用的。那個任務跟助手完全不同 ——
   助手要查表、要交叉比對、要規劃多步驟,所以值得 Opus 加 adaptive thinking;
   截圖辨識只是「看 46 格,每格讀右下菱形的數字、左下的 SLv、外框在哪」,
   是純知覺工作,思考幫不上忙,而且卡片身分現在由指紋決定、不靠模型判讀,
   模型認錯角色也救得回來。輸出又長(46 筆結構化資料),而輸出速度正是
   延遲的主因 —— Opus 是最慢的一階。所以換成 Sonnet、關掉思考、effort 降到 low。 */
const PROFILES = {
  vision: { model: 'claude-sonnet-5', thinking: null, effort: 'low' },
};

export async function chatClaude(env, { messages, tools, system, profile }) {
  const prof = (profile && PROFILES[profile]) || null;
  const headers = {
    'content-type': 'application/json',
    'x-api-key': env.ANTHROPIC_API_KEY,
    'anthropic-version': '2023-06-01',
  };
  /* Prompt caching：工具定義（約 7,700 tokens）與 system 每次請求都要重送,
     那是整個請求裡最大也最穩定的一塊。快取的比對是「前綴相符」,渲染順序是
     tools → system → messages,所以把斷點下在 tools 的最後一個與 system 上,
     後面變動的 messages 不會讓前綴失效。
     TTL 用 1h 而不是預設的 5 分鐘,是查了實際資料才決定的:admin_log 的 121 次呼叫裡,
     104 次(86%)發生在前一次的 5 分鐘內 —— 那些本來就命中;9 次落在 5 分到 1 小時之間,
     那 9 次是 1h TTL 真正救回來的。1h 的寫入是 2x(5m 是 1.25x),用多付的寫入換回
     那 9 次的重寫,淨省約 14%。若之後使用模式變成多為單次提問,這個設定要重新評估。
     cache read 的計費約為 input 的十分之一 —— 以目前的工具量,一輪對話
     大約從 $0.15 降到 $0.02。最小可快取前綴約 1024 tokens,我們遠超過。 */
  const sys = system || SYSTEM;
  const body = {
    model: (prof && prof.model) || env.AI_MODEL || MODEL,
    max_tokens: MAX_TOKENS,
    system: [{ type: 'text', text: sys, cache_control: { type: 'ephemeral', ttl: '1h' } }],
    messages,
    /* Opus 4.8 省略 thinking 就是「完全不思考」（Opus 5 才是預設 adaptive）。
       這個助手被要求要查證、要交叉比對、要給專業判定,沒有思考會明顯變笨,
       所以明確開 adaptive。effort 用 medium：這裡多數任務是查表與換算,
       不需要 high 的深度,但要有足夠的規劃能力把多個工具串起來。 */
    thinking: { type: 'adaptive' },
    output_config: { effort: 'medium' },
  };
  if (prof) {
    // 有指定設定檔就整組覆寫。thinking 為 null 表示這個任務不需要思考,要把欄位拿掉
    if (prof.thinking === null) delete body.thinking; else body.thinking = prof.thinking;
    body.output_config = { effort: prof.effort };
  }
  if (tools && tools.length) {
    // 只在最後一個工具下斷點:斷點會快取「到此為止的所有內容」,
    // 每個工具都下反而會用掉 4 個斷點上限又沒有多的好處。
    body.tools = tools.map((t, i) =>
      i === tools.length - 1
        ? Object.assign({}, t, { cache_control: { type: 'ephemeral', ttl: '1h' } })
        : t);
  }

  const r = await aiFetch(env)('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  const raw = await r.text();
  let d = null; try { d = JSON.parse(raw); } catch (e) {}
  if (!r.ok) {
    /* 403 有兩種完全不同的成因,而且都長一樣:billing_error(餘額用完)與
       permission_error(金鑰沒有該模型的權限／組織限制)。只印 message 的話
       兩者都是「Request not allowed」,站方根本不知道該去儲值還是去改權限。
       這裡把 error.type 一起帶出來,並翻成能直接行動的中文。 */
    const et = (d && d.error && d.error.type) || '';
    const msg = (d && d.error && d.error.message) || raw.slice(0, 300);
    const hint = r.status === 403
      ? (et === 'billing_error'
          ? '（帳戶餘額不足或未設定付款方式，請到 console.anthropic.com 的 Billing 儲值）'
          : et === 'permission_error'
            ? '（這把 API 金鑰沒有存取該模型的權限，請確認金鑰的 workspace 與模型權限）'
            : '（403 通常是餘額用完或金鑰權限不足，請檢查 console.anthropic.com 的 Billing 與 API keys）')
      : r.status === 429 ? '（超過速率上限或當期額度，稍後再試）'
      : r.status === 401 ? '（API 金鑰無效或已被撤銷）' : '';
    throw new Error('Claude API ' + r.status + (et ? ' ' + et : '') + '：' + msg + hint);
  }
  const usage = (d && d.usage) || {};
  return {
    content: (d && d.content) || [],
    stop_reason: d && d.stop_reason,
    model: d && d.model,
    tokens_in: n(usage.input_tokens), tokens_out: n(usage.output_tokens),
    // 快取沒生效的話這兩個會一直是 0 —— 那通常代表前綴被某個變動的東西弄髒了
    cache_write: n(usage.cache_creation_input_tokens),
    cache_read: n(usage.cache_read_input_tokens),
  };
}

/* Gemini 版的管理員問答。回傳形狀刻意跟 askClaude 一模一樣,
   這樣 /admin/ask 的兩路可以用同一支 runLanes 分派、下游也不用分辨是誰答的。 */
async function askGemini(env, snapshot, prompt) {
  const r = await chatGemini(env, {
    messages: [{ role: 'user',
      content: '【唯讀資料快照】\n' + JSON.stringify(snapshot) + '\n\n【管理員的問題】\n' + prompt }],
    tools: [], system: SYSTEM, profile: null,
  });
  const reply = ((r && r.content) || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
  return { model: r.model, refused: false, tokens_in: r.tokens_in, tokens_out: r.tokens_out,
           reply: reply || '（模型沒有回傳內容。）' };
}

/* 前端送來的東西一律當成不可信輸入檢查過再轉發 */
export function validateChat(body) {
  // api.js 也會呼叫這支：body 是 null、字串或陣列時讀 body.messages 會直接丟 TypeError 變成 500
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: '缺少 messages' };
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages || !messages.length) return { error: '缺少 messages' };
  if (messages.length > MAX_MSGS) return { error: '對話過長，請開新對話' };
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) return { error: 'role 只能是 user/assistant' };
    if (typeof m.content !== 'string' && !Array.isArray(m.content)) return { error: 'content 格式錯誤' };
  }
  const tools = Array.isArray(body.tools) ? body.tools : [];
  if (tools.length > MAX_TOOLS) return { error: '工具數量過多（上限 ' + MAX_TOOLS + '）' };
  const tb = JSON.stringify(tools).length;
  if (tb > MAX_TOOLS_BYTES) {
    return { error: '工具定義過大（' + Math.round(tb / 1024) + ' KB，上限 '
      + Math.round(MAX_TOOLS_BYTES / 1024) + ' KB）' };
  }
  for (const t of tools) {
    if (!t || typeof t.name !== 'string' || !t.input_schema) return { error: '工具定義格式錯誤' };
  }
  /* profile 只收白名單裡的代號。不接受前端送模型名稱 —— 那等於把選模型
     (也就是花多少錢)的權力交出去。認不得的代號就當沒指定,退回預設。 */
  const profile = (typeof body.profile === 'string' && PROFILES[body.profile]) ? body.profile : null;
  /* 供應商同樣只收白名單代號。dual=true 就是雙路並行(Claude + Gemini 同時跑),
     provider 則是單指定一路。都不給就走預設的 claude。
     跟 profile 一樣的理由:不接受前端送模型名稱。 */
  const KNOWN = ['claude', 'gemini'];
  let providers;
  if (body.dual === true) providers = KNOWN.slice();
  else {
    const one = typeof body.provider === 'string' && KNOWN.indexOf(body.provider) >= 0 ? body.provider : 'claude';
    providers = [one];
  }
  return { messages, tools, profile, providers,
    system: typeof body.system === 'string' ? body.system.slice(0, 8000) : null };
}

/* ---------- 路由 ---------- */

export async function handleAdmin(req, env, url, user) {
  const p = url.pathname;
  if (p !== '/admin' && !p.startsWith('/admin/')) return null;

  // json() 要拿得到 req/env 才能組 CORS 標頭（每個請求自己一份，見 mkJson）
  const json = mkJson(req, env);
  // preflight 不帶 cookie，若照一般流程會被下面的 403 擋掉而讓整個 POST 失敗
  if (req.method === 'OPTIONS') return preflight(req, env);

  /* 未登入與非管理員都回 403：對外不去區分「這條路存在但你不夠格」和「你還沒登入」，
     真正的差別放在 body 讓前端決定要跳登入還是顯示無權限。 */
  if (!user) return json({ error: 'not_signed_in', message: '請先登入' }, 403);
  if (!user.is_admin) return json({ error: 'not_admin', message: '沒有管理員權限' }, 403);
  /* 跟 /api 同一條規則：會改狀態的請求要求 Origin 是本站／Worker 自己／本機開發,擋同網站子網域的 CSRF */
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const o = req.headers.get('Origin');
    if (!o || (o !== url.origin && !allowOrigin(req, env))) return json({ error: 'bad_origin' }, 403);
  }

  /* 儀表板自成一個模組(只讀、查詢多),在這裡先分流出去,
     免得 handleAdmin 被一堆統計 SQL 撐爆。 */
  if (p === '/admin/dash' || p.startsWith('/admin/dash/')) {
    const r = await handleDashboard(req, env, url, user);
    if (r) return r;
  }

  const db = env.DB;
  /* body 是合法 JSON 但不是物件（null、數字、陣列）時，下面每一條 body.xxx 都會丟 TypeError
     變成 500；一律收斂成空物件，讓各端點自己回「缺少 id」這種看得懂的 400。 */
  let body = req.method === 'POST' ? await req.json().catch(() => null) : null;
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};

  try {
    /* 站內公告（依伺服器、語言顯示），見 ann.js */
    { const r = await handleAnnAdmin(req, env, url, user, body, json); if (r) return r; }
    if (p === '/admin/users' && req.method === 'GET') {
      const status = url.searchParams.get('status') || '';
      if (status && !['pending', 'approved', 'rejected'].includes(status)) {
        return json({ error: 'bad_request', message: 'status 只能是 pending/approved/rejected' }, 400);
      }
      return json({ users: await listUsers(db, status || null) });
    }

    /* 停權（rejected）與恢復（approved）。沒有「待審核」可以設：pending 會被自動升為 approved。 */
    if (p === '/admin/users/review' && req.method === 'POST') {
      const id = String(body.id || '');
      const status = String(body.status || '');
      if (!id) return json({ error: 'bad_request', message: '缺少 id' }, 400);
      if (!['approved', 'rejected'].includes(status)) {
        return json({ error: 'bad_request', message: 'status 只能是 approved/rejected' }, 400);
      }
      if (!(await getUser(db, id))) return json({ error: 'not_found', message: '查無此使用者' }, 404);
      await reviewUser(db, id, status, user.id);
      return json({ ok: true, user: await getUser(db, id) });
    }

    /* AI 點數訂單（beta）。站上不接金流,所以「收到錢了沒」只有人知道 ——
       這支端點就是把那個判斷寫進系統的地方。入帳本身是冪等的（db.js 的 confirmOrder）,
       重複按或兩個管理員同時按都只會入帳一次。 */
    if (p === '/admin/credits/orders' && req.method === 'GET') {
      const rows = await pendingOrders(db, 100);
      return json({ orders: (rows || []).map(o => ({
        id: o.id, ref: o.ref, plan: o.plan, points: o.points, price: o.price, currency: o.currency,
        user_id: o.user_id, user_name: o.user_name || '', user_email: o.user_email || '',
        created_at: o.created_at,
      })) });
    }
    if (p === '/admin/credits/confirm' && req.method === 'POST') {
      const id = String(body.id || '');
      if (!id) return json({ error: 'bad_request', message: '缺少 id' }, 400);
      const o = await confirmOrder(db, id, user.id);
      /* 回 null 代表狀態不是 pending —— 可能已經入過帳,也可能被使用者取消了。
         這不是錯誤,但要講清楚,免得管理員以為沒生效而重按。 */
      if (!o) return json({ error: 'not_pending', message: '這張訂單不是待付款狀態（可能已入帳或已取消），未做任何變更。' }, 409);
      return json({ ok: true, order: { id: o.id, ref: o.ref, points: o.points, status: o.status } });
    }

    if (p === '/admin/users/admin' && req.method === 'POST') {
      const id = String(body.id || '');
      const on = !!body.on;
      if (!id) return json({ error: 'bad_request', message: '缺少 id' }, 400);
      // 不准把自己降級：站上可能只剩你一個管理員，降完就沒人能管理了
      if (id === user.id && !on) {
        return json({ error: 'bad_request', message: '不能取消自己的管理員權限' }, 400);
      }
      if (!(await getUser(db, id))) return json({ error: 'not_found', message: '查無此使用者' }, 404);
      await setAdmin(db, id, on);
      return json({ ok: true, user: await getUser(db, id) });
    }

    /* 全站 AI 用量與費用。每人一列(30 天內),每日一列(14 天),四個時間窗的總計。 */
    if (p === '/admin/usage' && req.method === 'GET') {
      const t = Math.floor(Date.now() / 1000);
      const [today, d7, d30, allR, byUser, daily] = await Promise.all([
        aiUsageRows(db, { since: t - 86400 }), aiUsageRows(db, { since: t - 7 * 86400 }),
        aiUsageRows(db, { since: t - 30 * 86400 }), aiUsageRows(db, { since: 0 }),
        aiUsageByUser(db, t - 30 * 86400), aiUsageDaily(db, t - 14 * 86400),
      ]);
      const [ops30, opsToday] = await Promise.all([aiOpsByUser(db, t - 30 * 86400), aiOpsByUser(db, twDayStart())]);
      const opsMap = (rows, k, into) => (rows || []).forEach(r => { (into[r.user_id] = into[r.user_id] || {})[k] = +r.ops || 0; });
      const opsBy = {}; opsMap(ops30, 'd30', opsBy); opsMap(opsToday, 'today', opsBy);
      const users = {};
      for (const r of byUser || []) {
        const u = users[r.user_id] || (users[r.user_id] = { user_id: r.user_id, name: r.name || '', email: r.email || '',
          is_admin: !!r.is_admin, calls: 0, tokens_in: 0, tokens_out: 0, cache_read: 0, cache_write: 0, cost_usd: 0, last_at: 0 });
        u.calls += +r.calls || 0; u.tokens_in += +r.tokens_in || 0; u.tokens_out += +r.tokens_out || 0;
        u.cache_read += +r.cache_read || 0; u.cache_write += +r.cache_write || 0;
        u.cost_usd += costUsd(r, env); u.last_at = Math.max(u.last_at, +r.last_at || 0);
      }
      Object.values(users).forEach(u => { const o = opsBy[u.user_id] || {}; u.ops_today = o.today || 0; u.ops_30d = o.d30 || 0; });
      const days = {};
      for (const r of daily || []) {
        const d = days[r.d] || (days[r.d] = { d: r.d, calls: 0, cost_usd: 0 });
        d.calls += +r.calls || 0; d.cost_usd += costUsd(r, env);
      }
      const r4 = x => Math.round(x * 10000) / 10000;
      return json({
        model: String(env.AI_MODEL || ''), price: priceOf(env.AI_MODEL, env),
        caps: { unit: 'ops', ops_user: +env.AI_OPS_USER || 20, ops_auto: env.AI_OPS_AUTO ? (+env.AI_OPS_AUTO || 20) : null, site: +env.AI_CAP_SITE || 6000, admin: null },
        totals: { today: summarize(today, env), d7: summarize(d7, env), d30: summarize(d30, env), all: summarize(allR, env) },
        users: Object.values(users).map(u => Object.assign(u, { cost_usd: r4(u.cost_usd) })).sort((a, b) => b.cost_usd - a.cost_usd).slice(0, 50),
        daily: Object.values(days).map(d => Object.assign(d, { cost_usd: r4(d.cost_usd) })),
        hi: await hiStats(env).catch(e => { console.error('hi stats', e && e.name); return null; }),   // 聊天頁的花費另外算（訪客、登入者、管理員）；讀不到不影響其他數字
      });
    }
    if (p === '/admin/stats' && req.method === 'GET') {
      return json({ stats: await siteStats(db, env) });
    }
    /* 匿名使用統計與前端錯誤（telemetry.js 收的）：只有聚合數字，沒有 IP、沒有帳號 */
    if (p === '/admin/tele' && req.method === 'GET') {
      return json(await teleReport(db, url.searchParams.get('days'), url.searchParams.get('ver')));
    }
    /* 資料管線：看最近一次檢查，或立刻重查一次（POST） */
    if (p === '/admin/pipeline' && req.method === 'GET') {
      return json(await pipelineStatus(env));
    }
    if (p === '/admin/pipeline' && req.method === 'POST') {
      return json(await checkPipeline(env));
    }

    if (p === '/admin/log' && req.method === 'GET') {
      /* 負數會原樣傳到 SQL 的 LIMIT，而 SQLite 的 LIMIT -1 是「不限筆數」—— 整張稽核表一次倒出來；
         小數則會讓 D1 綁定失敗變 500。這裡夾成 1～100 的整數，非數字用預設 30。 */
      const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get('limit'))) || 30));
      return json({ log: await listAdminLog(db, limit) });
    }

    if (p === '/admin/ask' && req.method === 'POST') {
      if (!env.ANTHROPIC_API_KEY) {
        return json({ error: 'no_api_key', message: '尚未設定 ANTHROPIC_API_KEY' }, 503);
      }
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return json({ error: 'bad_request', message: '缺少 prompt' }, 400);
      if (prompt.length > 2000) {
        return json({ error: 'bad_request', message: '問題太長（上限 2000 字）' }, 400);
      }

      // 三份資料互不相干，並行抓；榜線那邊失敗也只是快照少一段，不影響回答其他問題
      const [stats, titles, live] = await Promise.all([
        siteStats(db, env), recentEventTitles(db), liveDigest(),
      ]);
      const snapshot = {
        site: 'Project SEKAI 台服資源站',
        note: '這是唯讀快照，不含任何使用者的 email／Google／Discord 識別資訊',
        stats,
        recent_event_titles: titles,
        live,
      };

      /* 這條也走雙路。管理員在問「站上的數字是什麼意思」,兩家各讀同一份快照
         再對照,比單一模型的說法可信 —— 資料本身是唯讀的,問兩次沒有副作用。 */
      const want = body && body.dual === true ? ['claude', 'gemini'] : ['claude'];
      const { lanes, good, primary } = await runLanes(env, { providers: want },
        { claude: (e2) => askClaude(e2, snapshot, prompt), gemini: (e2) => askGemini(e2, snapshot, prompt) });
      if (!good.length) {
        const msg = lanes.length ? lanes.map(l => l.provider + '：' + l.error).join('　/　') : '尚未設定 AI 金鑰';
        // 失敗也要留稽核：這樣「他問了什麼但沒問成」在紀錄裡看得出來
        await logAdmin(db, user.id, prompt, '[失敗] ' + msg, 0, 0);
        return json({ error: 'claude_failed', message: msg }, lanes.length ? 502 : 503);
      }
      const out = primary;
      for (const l of good) {
        await logAdmin(db, user.id, prompt, l.reply.reply, l.reply.tokens_in, l.reply.tokens_out,
                       { model: l.reply.model, kind: 'admin' });
      }
      return json({
        reply: out.reply,
        refused: out.refused,
        model: out.model,
        tokens: { in: out.tokens_in, out: out.tokens_out },
        results: lanes.map(l => l.ok
          ? { provider: l.provider, ok: true, model: l.reply.model, reply: l.reply.reply, refused: l.reply.refused }
          : { provider: l.provider, ok: false, error: l.error }),
        snapshot,   // 一併回傳讓管理員看得到「回答依據的就是這些數字」
      });
    }

    if (p === '/admin/chat' && req.method === 'POST') {
      // 至少一家有金鑰就能跑,跟 /api/chat 同一個判斷
      if (!env.ANTHROPIC_API_KEY && !hasGemini(env)) return json({ error: 'no_key', message: '尚未設定 AI 金鑰' }, 503);
      const v = validateChat(body);
      if (v.error) return json({ error: 'bad_request', message: v.error }, 400);
      /* 管理員這條也走雙路,分派用的是 /api/chat 同一支 runLanes。 */
      const { lanes, good, primary } = await runLanes(env, v, { claude: chatClaude, gemini: chatGemini });
      if (!lanes.length) return json({ error: 'no_key', message: '尚未設定 AI 金鑰' }, 503);
      if (!good.length) {
        const msg = lanes.map(l => l.provider + '：' + l.error).join('　/　');
        await logAdmin(db, user.id, '[chat]', '[失敗] ' + msg, 0, 0);
        return json({ error: 'claude_failed', message: msg }, 502);
      }
      const out = primary;
      // 稽核：記下這一輪模型決定呼叫了哪些工具與參數
      const calls = out.content.filter(c => c.type === 'tool_use');
      for (const c of calls) await logTool(db, user.id, c.name, c.input, true, 'requested');
      // 每一路各記一列,計價與用量統計是用 model 分群的,不必另外改
      for (const l of good) {
        const rp = l.reply;
        const t2 = (rp.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
        const cl = (rp.content || []).filter(c => c.type === 'tool_use');
        await logAdmin(db, user.id, JSON.stringify(v.messages.slice(-1)).slice(0, 2000),
                       t2 || ('[tool_use] ' + cl.map(c => c.name).join(',')), rp.tokens_in, rp.tokens_out,
                       { model: rp.model, cache_read: rp.cache_read, cache_write: rp.cache_write, kind: 'chat' });
      }
      return json({
        content: out.content, stop_reason: out.stop_reason, model: out.model,
        results: lanesReport(lanes),
        tokens: { in: out.tokens_in, out: out.tokens_out },
      });
    }

    /* Anthropic 連線診斷。403 forbidden / Request not allowed 是已知會發生在
       Cloudflare Workers 打 Anthropic 的情形（多個 SDK issue 與 Cloudflare
       社群回報同樣症狀），而它跟餘額無關 —— 所以要先確認到底是誰擋的：
       回應帶不帶 cf-ray 就能區分是 Anthropic 應用層拒絕、還是前面的 WAF。
       同時比對有無 User-Agent，因為 Workers 的預設 UA 是常見的被擋原因。 */
    if (p === '/admin/diag/anthropic' && req.method === 'GET') {
      if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_key' }, 503);
      const base = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY,
                     'anthropic-version': '2023-06-01' };
      const body = JSON.stringify({ model: env.AI_MODEL || MODEL, max_tokens: 16,
                                    messages: [{ role: 'user', content: 'hi' }] });
      /* 第一輪已證實最小請求會成功,所以問題出在實際對話多出來的部分。
         這裡逐步加回去做二分法:system → 少量工具 → 大量工具 → cache_control,
         哪一步開始 403 就是那一項的問題。 */
      const bigTool = (i) => ({
        name: 'diag_tool_' + i,
        description: '診斷用的假工具，長度刻意接近真實工具定義。'.repeat(6),
        input_schema: { type: 'object', properties: {
          a: { type: 'string', description: '參數說明'.repeat(10) },
          b: { type: 'number', description: '參數說明'.repeat(10) } } },
      });
      const mkBody = (opt) => {
        const b = { model: env.AI_MODEL || MODEL, max_tokens: 16, messages: [{ role: 'user', content: 'hi' }] };
        if (opt.sys === 'plain') b.system = SYSTEM;
        if (opt.sys === 'cached') b.system = [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }];
        if (opt.tools) {
          b.tools = Array.from({ length: opt.tools }, (_, i) => bigTool(i));
          if (opt.toolCache) b.tools[b.tools.length - 1].cache_control = { type: 'ephemeral' };
        }
        return JSON.stringify(b);
      };
      /* 六步全過之後,剩下的變因只有 messages 本身。真實對話帶著工具結果,
         實測 in 是 20,772 tokens(約 80KB),而上面的測試只有 10KB —— 差了八倍。
         這裡直接測不同大小的 payload,看臨界點在哪。 */
      if (url.searchParams.get('size')) {
        const sizes = [10, 40, 80, 160, 320];   // KB
        const outS = [];
        for (const kb of sizes) {
          const filler = '這是模擬工具回傳結果的內容。'.repeat(Math.ceil(kb * 1024 / 42));
          const bd = JSON.stringify({ model: env.AI_MODEL || MODEL, max_tokens: 16,
            messages: [{ role: 'user', content: '請只回一個字：好。以下是資料：' + filler }] });
          try {
            const r = await aiFetch(env)('https://api.anthropic.com/v1/messages',
              { method: 'POST', headers: base, body: bd, signal: AbortSignal.timeout(60000) });
            const raw = await r.text();
            let pj = null; try { pj = JSON.parse(raw); } catch (e) {}
            outS.push({ approx_kb: kb, bytes: bd.length, status: r.status,
              error_type: pj && pj.error && pj.error.type,
              error_message: (pj && pj.error && pj.error.message || '').slice(0, 120) });
          } catch (e) { outS.push({ approx_kb: kb, bytes: bd.length, threw: (e && e.message) || String(e) }); }
        }
        return json({ model: env.AI_MODEL || MODEL, sizes: outS });
      }

      const cases = [
        ['最小請求', {}],
        ['＋system（純字串）', { sys: 'plain' }],
        ['＋system（cache_control）', { sys: 'cached' }],
        ['＋system＋1 工具', { sys: 'plain', tools: 1 }],
        ['＋system＋27 工具', { sys: 'plain', tools: 27 }],
        ['＋全部＋cache_control', { sys: 'cached', tools: 27, toolCache: true }],
      ];
      const hdr = { ...base };
      const out2 = [];
      for (const [label, opt] of cases) {
        const bd = mkBody(opt);
        try {
          const r = await aiFetch(env)('https://api.anthropic.com/v1/messages',
            { method: 'POST', headers: hdr, body: bd, signal: AbortSignal.timeout(30000) });
          const raw = await r.text();
          let pj = null; try { pj = JSON.parse(raw); } catch (e) {}
          out2.push({ case: label, bytes: bd.length, status: r.status,
            error_type: pj && pj.error && pj.error.type,
            error_message: pj && pj.error && pj.error.message });
        } catch (e) { out2.push({ case: label, bytes: bd.length, threw: (e && e.message) || String(e) }); }
      }
      if (url.searchParams.get('step')) {
        const k0 = String(env.ANTHROPIC_API_KEY);
        return json({ model: env.AI_MODEL || MODEL, key_shape: k0.slice(0, 8) + '…' + k0.slice(-4), steps: out2 });
      }

      const trials = [
        { name: '預設（無 UA）', headers: base },
        { name: '帶 User-Agent', headers: { ...base, 'user-agent': 'pjsk-center/1.0' } },
        { name: '帶 UA + accept', headers: { ...base, 'user-agent': 'pjsk-center/1.0', accept: 'application/json' } },
      ];
      const out = [];
      for (const t of trials) {
        try {
          const r = await aiFetch(env)('https://api.anthropic.com/v1/messages',
            { method: 'POST', headers: t.headers, body, signal: AbortSignal.timeout(30000) });
          const raw = await r.text();
          let parsed = null; try { parsed = JSON.parse(raw); } catch (e) {}
          out.push({
            trial: t.name, status: r.status, ok: r.ok,
            error_type: parsed && parsed.error && parsed.error.type,
            error_message: parsed && parsed.error && parsed.error.message,
            // cf-ray 代表回應經過 Cloudflare;server 欄位也看得出是誰回的
            cf_ray: r.headers.get('cf-ray'), server: r.headers.get('server'),
            body_head: raw.slice(0, 160),
          });
        } catch (e) { out.push({ trial: t.name, threw: (e && e.message) || String(e) }); }
      }
      // 金鑰只回前後幾碼,足以確認「有沒有設對」但不外洩
      const k = String(env.ANTHROPIC_API_KEY);
      return json({ model: env.AI_MODEL || MODEL, key_shape: k.slice(0, 8) + '…' + k.slice(-4) + '（長度 ' + k.length + '）',
                    trials: out });
    }

    /* Gemini 連線診斷。接上去第一次最常見的錯是模型 id 不對(Google 的命名
       換得比 Anthropic 勤),所以這支主要就是把「這把金鑰實際看得到哪些模型」
       列出來,再拿設定中的那個做一次最小呼叫。 */
    if (p === '/admin/diag/gemini' && req.method === 'GET') {
      if (!hasGemini(env)) return json({ error: 'no_key', message: '尚未設定 GEMINI_API_KEY' }, 503);
      let models = null, listErr = null;
      try { models = await listGeminiModels(env); } catch (e) { listErr = (e && e.message) || String(e); }
      let call = null;
      try {
        const r = await chatGemini(env, { messages: [{ role: 'user', content: 'ping' }], tools: [], system: null, profile: null });
        call = { ok: true, model: r.model, stop_reason: r.stop_reason, tokens_in: r.tokens_in, tokens_out: r.tokens_out,
                 text: (r.content || []).filter(c => c.type === 'text').map(c => c.text).join('').slice(0, 120) };
      } catch (e) { call = { ok: false, error: (e && e.message) || String(e) }; }
      const model = geminiModel(env);   // chatGemini 跑過之後才是實際挑到的那個
      const gk = String(env.GEMINI_API_KEY);
      return json({
        model, configured_by: env.AI_GEMINI_MODEL ? 'AI_GEMINI_MODEL' : '自動挑選（這把金鑰可用的最新型號）',
        key_shape: gk.slice(0, 6) + '…' + gk.slice(-4) + '（長度 ' + gk.length + '）',
        model_available: models ? models.indexOf(model) >= 0 : null,
        models, models_error: listErr, call,
      });
    }

    /* 首頁問卷統計（見 survey.js） */
    if (p === '/admin/survey' && req.method === 'GET') return json(await surveyReport(env, Math.max(1, Math.min(365, +url.searchParams.get('days') || 90))));

    /* 練歌房 AI 歌詞預先辨識排程（見 asrjob.js）：進度、暫停／繼續 */
    if (p === '/admin/asr-job' && req.method === 'GET') return json(await asrJobReport(env));
    if (p === '/admin/asr-job' && req.method === 'POST') { await setAsrJobPaused(env, !!body.paused); return json(await asrJobReport(env)); }

    /* 練歌房完整版伴奏搜尋（YouTube Data API，見 ytinst.js）：進度、手動多跑幾首 */
    if (p === '/admin/yt-inst' && req.method === 'GET') return json(await ytInstReport(env));
    if (p === '/admin/yt-inst/run' && req.method === 'POST') {
      try { const r = await runYtInst(env, Math.max(1, Math.min(20, +body.n || 10))); return json(Object.assign({ ok: true }, r, await ytInstReport(env))); }
      catch (e) { return json({ error: 'yt', message: String((e && e.message) || e).slice(0, 160) }, 502); }
    }

    /* 練歌房 AI 歌詞紀錄（辨識／對齊，每次叫 AI 一筆） */
    if (p === '/admin/lyrics-log' && req.method === 'GET') {
      return json(await aiLogReport(env, +url.searchParams.get('limit') || 50));
    }

    /* 測試 Google 語音金鑰：唸一句固定的話（見 ttstest.js） */
    if (p === '/admin/diag/tts' && req.method === 'POST') return json(await ttsTest(env));

    /* 即時對話（見 live.js）：開關與數值、測試連線 */
    if (p === '/admin/diag/live' && req.method === 'POST') return json(await liveDiag(env));
    if (p === '/admin/live' && req.method === 'GET') return json(await liveAdmin(env));
    if (p === '/admin/live' && req.method === 'POST') {
      const no = await setLive(env, body); if (no) return json({ error: 'bad_value', message: no }, 400);
      const now = await liveAdmin(env);
      await logAdmin(db, user.id, `即時對話：${now.on ? '開' : '關'}，每人每天 ${now.day_min} 分、單次 ${now.one_min} 分、每月 ${now.month_usd} 美元`, '', 0, 0, { kind: 'live' }).catch(() => {});
      return json(now);
    }

    /* 後台設定的 AI 金鑰（見 secrets.js）：只回狀態與末四碼，原文不回傳 */
    if (p === '/admin/secrets' && req.method === 'GET') {
      return json({ secrets: await listSecrets(env) });
    }
    if (p === '/admin/secrets' && req.method === 'POST') {
      const r = await setSecret(env, String(body.name || ''), body.value, user.id);
      if (r.error) return json({ error: r.error, message: r.error === 'bad_value' ? '金鑰格式不對（10～400 字、不能有空白）' : r.error === 'no_session_secret' ? 'Worker 沒有 SESSION_SECRET，無法加密保存' : '不支援這個名稱' }, 400);
      await logAdmin(db, user.id, (body.value ? '設定 ' : '刪除 ') + body.name, '', 0, 0, { kind: 'secret' }).catch(() => {});
      return json({ ok: true, secrets: await listSecrets(env) });
    }

    /* 寄信狀態與「寄測試信給我」。收件人是管理員自己：先用「我的帳號」設定並驗證過的通知信箱，
       沒有就用 Google 登入的信箱。測試信也算進每日額度。 */
    if (p === '/admin/mail' && req.method === 'GET') return json({ mail: await mailStatus(env) });
    if (p === '/admin/mail/test' && req.method === 'POST') {
      const tr = mailTransport(env);
      if (!tr) return json({ error: 'mail_off', message: '還沒設定寄信服務（GMAIL_* 或 RESEND_API_KEY）' }, 400);
      await ensureMailSchema(db);
      const mp = await db.prepare('SELECT email, verified_at FROM mail_prefs WHERE user_id = ?').bind(user.id).first();
      const to = (mp && mp.verified_at && cleanEmail(mp.email)) || (user.google_sub ? cleanEmail(user.email) : '');
      if (!to) return json({ error: 'no_address', message: '你的帳號沒有已驗證的信箱：先到「我的帳號」設定通知信箱。' }, 400);
      let unsub = '';
      try { unsub = await unsubUrl(env, user.id); } catch (e) { unsub = ''; }
      const m = renderTest(env, tr, unsub);
      const r = await sendMail(env, { to, subject: m.subject, html: m.html, text: m.text,
        headers: unsub ? { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : undefined });
      await logAdmin(db, user.id, '寄測試信', r.ok ? 'ok' : String(r.message || r.code).slice(0, 200), 0, 0, { kind: 'mail' }).catch(() => {});
      if (!r.ok) return json({ error: 'send_failed', message: String(r.message || r.code || '寄送失敗').slice(0, 300), mail: await mailStatus(env) }, 502);
      return json({ ok: true, to: maskEmail(to), transport: tr, mail: await mailStatus(env) });
    }

    if (p === '/admin/tasks' && req.method === 'GET') {
      return json({ tasks: await listTasks(db, null, 50) });
    }
    if (p === '/admin/tasks' && req.method === 'POST') {
      // action 必須是 index.js runDueTasks 實作過的白名單,否則會建檔成功、
      // 到期才失敗,管理員得翻資料表才知道打錯字
      const TASK_ACTIONS = ['notify'];
      if (TASK_ACTIONS.indexOf(String(body.action || '')) < 0) {
        return json({ error: 'bad_request', message: 'action 只能是：' + TASK_ACTIONS.join('、') }, 400);
      }
      const t = await createTask(db, user.id, {
        title: body.title, action: String(body.action || ''),
        params: body.params || {}, run_at: +body.run_at || 0, repeat_s: +body.repeat_s || 0,
      });
      await logTool(db, user.id, 'schedule_task', body, true, t.id);
      return json({ task: t });
    }
    if (p === '/admin/toollog' && req.method === 'GET') {
      return json({ log: await listToolLog(db, 50) });
    }

    return json({ error: 'not_found', message: '沒有這個後台端點' }, 404);
  } catch (e) {
    return json({ error: 'server_error', message: (e && e.message) || String(e) }, 500);
  }
}
