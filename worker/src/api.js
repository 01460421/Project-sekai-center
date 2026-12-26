/* 登入後的使用者 API（/api/*）。

   這裡只處理「使用者自己的東西」：身分、站上設定、偵測訂閱、觸發紀錄。
   管理員功能另外一支，權限判斷才不會混在同一個檔案裡互相干擾。

   跨來源：主站在 project-sekai-center.com、Worker 在 games.project-sekai-center.com，
   而 session 是 cookie，所以每個回應都得帶「具體」的 Allow-Origin —— 帶 credentials 時
   瀏覽器會直接拒絕 `*`。統一由 json() 補齊，不要逐路由重抄一遍。 */

import { allowOrigin, corsHeaders, preflight } from './cors.js';
import { issueSession } from './auth.js';
import { keepIds } from './hi-who.js';
import { chatClaude, validateChat } from './admin.js';
import { chatGemini, hasGemini, geminiModel, runLanes, lanesReport } from './gemini.js';
import { summarize, priceOf } from './pricing.js';
import { handleChats } from './chats.js';
import { WATCH_KINDS } from './watch.js';
import {
  getUser, unlinkDiscord, applyIpCount, logApplyIp, passwordOfUser, qqOfUser, unlinkQQ, bumpSessionVer,
  saveApplication, issueNonce, bumpVerifyTry, bindGameUid,
  getCredits, spendCredit, createOrder, listOrders, cancelOrder,
  getPrefs, setPrefs,
  listWatches, createWatch, updateWatch, deleteWatch,
  listEvents,
  logAdmin,
  logTool,
  aiUsedToday,
  createTask,
  unreadCount,
  markRead,
  aiUsedTodaySite,
  listThreads, listMyThreads, listAdmins, getThread, listPosts, createThread, addPost, lastPostedAt, setThreadFlag, deletePost, getPost, threadParticipants,
  addEvent, aiUsageRows, aiOpsToday, createOp, touchOp, twDayStart,
  addPushSub, deletePushSub, countPushSubs, getPrefsAt, setPrefsNewer } from './db.js';
import { pushEnabled, ensurePushSchema, pushEndpointOk } from './push.js';
import { mailTransport, supportMailOk } from './mail.js';
import { handleMailApi } from './mailprefs.js';
import { handlePubApi } from './pub.js';
import { cleanDesignBody, buildDesignMessages, parseDesign } from './mysekai.js';
import { sanitizeNote, fetchProfile, makeNonce, wordHasNonce, approveOnExists } from './review.js';

const KINDS = ['border', 'player', 'team', 'schedule'];
const MAX_WATCHES = 20;            // 每人上限,免得有人開一百個把掃描迴圈拖垮
const MAX_BODY = 32 * 1024;        // 一般請求
const MAX_PREFS = 256 * 1024;      // 設定整包上限,避免有人拿 D1 當雲端硬碟
const MAX_PARAMS = 8 * 1024;
/* 提問所的主題種類（前端籤與版型同步）：提問／討論／車隊招募／榜線回報 */
const QA_KINDS = { question: '提問', discussion: '討論', recruit: '車隊招募', border: '榜線回報', support: '客服留言' };       // 單一 watch 的 params
const MAX_PREF_KEYS = 200;
const APPLY_COOLDOWN = 60;         // 兩次送出之間至少隔這麼久（秒）
const APPLY_MAX = 10;              // 每個帳號累計送出上限
const APPLY_IP_MAX = 8;            // 同一個 IP 一天最多送出幾次申請（帳號自動核准後的最後一道門）
const NONCE_TTL = 15 * 60;         // 驗證碼有效期
const VERIFY_TRIES = 5;            // 每張驗證碼可比對幾次（每次都要打外部 API）
const VERIFY_TOTAL = 40;           // 累計比對上限,換新碼不會歸零

/* AI 點數方案（beta）。定價的基準是實測成本:站上每次助手呼叫平均
   in 約 20,700 / out 約 1,400 tokens,以 Opus 5 的 $5/$25 per MTok 計約 US$0.1385,
   換算約 NT$4.4。**低於這個單價就是每賣一點虧一點** —— 有 prompt 快取時實際會低一些,
   但快取只在同一段對話連續提問時才命中,不能當成常態。
   方案要改就設環境變數 AI_PLANS（JSON 陣列,欄位同下）,不必改程式碼。
   價格與點數一律以伺服器端的這份為準,前端送什麼都不信。 */
const AI_PLANS_DEFAULT = [
  { id: 'trial', name: '體驗包', points: 50, price: 300, currency: 'TWD' },
  { id: 'std', name: '標準包', points: 200, price: 1000, currency: 'TWD' },
  { id: 'bulk', name: '大包', points: 600, price: 2700, currency: 'TWD' },
];
function aiPlans(env) {
  if (env.AI_PLANS) {
    try {
      const v = JSON.parse(env.AI_PLANS);
      if (Array.isArray(v) && v.length) {
        return v.filter(x => x && x.id && +x.points > 0 && +x.price >= 0)
          .map(x => ({ id: String(x.id), name: String(x.name || x.id),
            points: Math.floor(+x.points), price: Math.floor(+x.price),
            currency: String(x.currency || 'TWD') }));
      }
    } catch (e) { /* 設壞了就退回預設,不要讓整個端點掛掉 */ }
  }
  return AI_PLANS_DEFAULT;
}

/* 全站唯一的回應出口：JSON ＋ CORS ＋ no-store（帶 session 的東西不能被中間層快取）。 */
function json(obj, status, req, env) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...corsHeaders(req, env),
    },
  });
}

/* ---------- 小工具 ---------- */

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

/* ---------- 操作額度 ----------
   額度單位是「操作」:一次提問、一次截圖辨識、一次請助手答提問所,各算一次。
   一次操作裡跑幾輪 /api/chat 都不再另計 —— 開了就做到完,不會做到一半被擋。
   每人每日 AI_OPS_USER 次(預設 20),台灣時間 00:00 重置;管理員不限。
   AI_OPS_AUTO 有設才生效:自動核准、尚未人工覆核的帳號用它。 */
const opsCapOf = (env, user) => user.is_admin ? Infinity
  : (String(user.reviewed_by || '') === 'system:auto' && env.AI_OPS_AUTO) ? (+env.AI_OPS_AUTO || 20)
  : (+env.AI_OPS_USER || 20);
const nextReset = () => twDayStart() + 86400;
/* 開一次操作。免費次數用完才扣點,一次操作扣 1 點;站台總量只在這裡看,進行中的操作不會被它打斷。 */
async function startOp(env, user, kind) {
  const unlimited = !!user.is_admin;
  const cap = opsCapOf(env, user);
  const siteCap = +env.AI_CAP_SITE || 6000;
  const [used, siteUsed] = await Promise.all([aiOpsToday(env.DB, user.id), aiUsedTodaySite(env.DB)]);
  if (!unlimited && siteUsed >= siteCap) {
    return { error: 'site_quota', status: 429,
      body: { error: 'site_quota', message: '站台今日的 AI 總用量已達上限，請明天再試。', reset_at: nextReset() } };
  }
  /* 免費額度的判斷交給 createOp 的條件式 INSERT（回 null＝今天滿了）。原本拿上面讀到的 used 來比,
     同時送出的請求全都會過關；used 現在只用來回報數字。 */
  const ttl = +env.AI_OP_TTL || 1800;
  let paid = false, usedNow = used;
  let o = await createOp(env.DB, user.id, kind, ttl, false, unlimited ? null : cap);
  if (!o) {
    usedNow = Math.max(used, cap);
    paid = await spendCredit(env.DB, user.id);
    if (!paid) {
      const c = await getCredits(env.DB, user.id);
      return { error: 'quota', status: 429, body: { error: 'quota',
        message: '今天的 ' + cap + ' 次操作已用完，台灣時間 00:00 重置'
          + (String(env.CREDITS_BETA || '') === '1'
              ? '；點數餘額 ' + ((c && c.balance) || 0) + ' 點，可到「我的帳號」購買，一次操作扣 1 點。' : '。'),
        balance: (c && c.balance) || 0, ops_used: usedNow, ops_cap: cap, reset_at: nextReset() } };
    }
    o = await createOp(env.DB, user.id, kind, ttl, true);
  }
  return { op: o, quota: { ops_used: usedNow + 1, ops_cap: unlimited ? null : cap, unlimited, paid,
                           reset_at: nextReset(), site_used: siteUsed, site_cap: siteCap } };
}

/* 讀 body。前端送什麼都不能信,先擋大小再解析;
   回 { value } / { tooBig } / { bad },讓呼叫端決定要回哪種錯誤碼。 */
async function readJson(req, max) {
  const cap = max || MAX_BODY;
  const declared = Number(req.headers.get('Content-Length') || 0);
  if (declared > cap) return { tooBig: true };
  const buf = await req.arrayBuffer();
  if (buf.byteLength > cap) return { tooBig: true };
  if (!buf.byteLength) return { value: {} };
  try {
    const v = JSON.parse(new TextDecoder().decode(buf));
    return { value: v };
  } catch (e) {
    return { bad: true };
  }
}

/* 申請者自己看得到的審核狀態。只回一個粗略字串,不回細節。 */
function reviewState(j) {
  if (!j) return '';
  try {
    const v = JSON.parse(j).verdict;
    if (v === 'auto_approved') return 'passed';
    if (v === 'hard_fail') return 'failed';
    if (v === 'unknown') return 'retry';
    return 'manual';
  } catch (e) { return ''; }
}

/* 回給前端的使用者資料。google_sub 是內部識別鍵,不外流。 */
function shapeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email || '',
    name: u.name || '',
    picture: u.picture || '',
    status: u.status || 'pending',
    is_admin: !!u.is_admin,
    apply_note: u.apply_note || '',
    apply_uid: u.apply_uid || '',
    apply_level: u.apply_level == null ? null : +u.apply_level,
    /* 驗證碼要給本人看（他得貼進遊戲內自我介紹）。過期的就不送了,
       免得前端顯示一組已經沒用的碼讓人白忙。 */
    verify_nonce: (u.verify_nonce && u.verify_expire > Math.floor(Date.now() / 1000)) ? u.verify_nonce : '',
    verify_expire: u.verify_expire || null,
    uid_verified: !!(u.game_uid && u.apply_uid && u.game_uid === u.apply_uid),
    /* 只給粗略狀態。AI 的個別標記不外送 —— 讓申請者知道是哪一條標記絆住他,
       等於教他怎麼改寫才能通過。 */
    review_state: reviewState(u.review_json),
    discord: u.discord_id ? { id: u.discord_id, name: u.discord_name || '' } : null,
    created_at: u.created_at,
  };
}

/* 解綁身分後工作階段版本 +1（其他裝置全部登出 —— 例如被人綁上 QQ 後用那個 QQ 重設密碼登入的盜用者）,
   這個瀏覽器換發新 cookie,本人不會被一起踢掉。 */
async function withNewSession(env, fresh, make) {
  const r = await make(fresh);
  if (fresh) r.headers.append('Set-Cookie', await issueSession(env, fresh));
  return r;
}

/* 車隊頁要的登入方式與身分（合約第 5 節）。016 遷移沒跑時兩張表不存在,
   db.js 那兩支查詢會吞掉錯誤回 null／[],這裡就當作沒設密碼、沒綁 QQ。
   QQ 只回群 id 與名字,member_openid 不外送（前端用不到）。 */
async function loginMethods(env, user) {
  const [pw, qq] = await Promise.all([passwordOfUser(env.DB, user.id), qqOfUser(env.DB, user.id)]);
  return {
    username: pw ? pw.username : null,
    hasPassword: !!pw,
    google: !!user.google_sub,
    qq: qq.map(r => ({ g: r.group_openid, n: r.name || '' })),
  };
}

/* params 在 D1 裡是字串,前端要的是物件;last_state 純屬內部比對用,不外送。 */
function shapeWatch(w) {
  let params = {};
  try { params = JSON.parse(w.params); } catch (e) { /* 舊資料壞了就當空物件 */ }
  return {
    id: w.id,
    kind: w.kind,
    name: w.name || '',
    params,
    enabled: !!w.enabled,
    cooldown_s: w.cooldown_s,
    last_fired: w.last_fired || null,
    created_at: w.created_at,
  };
}

const shapeEvent = e => ({
  id: e.id,
  watch_id: e.watch_id,
  title: e.title || '',
  body: e.body || '',
  created_at: e.created_at,
  mailed_at: e.mailed_at || null,
  mail_error: e.mail_error || null,
  read_at: e.read_at || null,
});

const clampCooldown = v => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n <= 0) return 3600;
  return Math.min(86400, Math.max(60, n));
};

/* ---------- 主路由 ---------- */

export async function handleApi(req, env, url, user) {
  const p = url.pathname;
  if (!p.startsWith('/api/') && p !== '/api') return null;   // 不是我的路,交還給呼叫端
  if (req.method === 'OPTIONS') return preflight(req, env);

  const out = (o, s) => json(o, s, req, env);
  const m = req.method;

  /* 會改狀態的請求一律要求 Origin 是本站（含 www）、Worker 自己,或本機開發（跟 CORS 放行的範圍一致）。
     SameSite=Lax 擋不住同網站（same-site）的子網域 —— cookie 的 Domain 是整個 .project-sekai-center.com,
     bot.* 之類的子網域送出的表單 POST 也會帶 cookie,而 readJson 不看 Content-Type,
     text/plain 的表單就能打進來。沒有 Origin（非瀏覽器）也拒絕。 */
  if (m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS') {
    const o = req.headers.get('Origin');
    if (!o || (o !== url.origin && !allowOrigin(req, env))) return out({ error: 'bad_origin' }, 403);
  }

  try {
    /* /api/me 一律 200：未登入回 { user: null },前端不必為了「還沒登入」去 catch 401 */
    /* ---------- 提問所／討論串 ----------
       讀不需要登入(公開看得到才有人回答);寫要「已核准」的帳號,跟站上其他功能一致。
       文字一律過 sanitizeNote(去不可見字元、正規化),長度上限與站內通知同一組數字。 */
    if (p === '/api/qa' || p.startsWith('/api/qa/')) {
      const QA_COOLDOWN = 60, TITLE_MAX = 80, BODY_MAX = 4000;
      const seg = p.split('/').filter(Boolean);          // ['api','qa', id?, action?, pid?]
      const id = str(seg[2] || '', 64), action = str(seg[3] || '', 16), pid = str(seg[4] || '', 64);
      /* 客服留言（support）是使用者與 omega 之間的私訊：只有作者與管理員看得到、回得了；
         登入就能留言（審核中的人最需要問審核的事），被拒絕的帳號不行。 */
      const needWrite = (support) => {
        if (!user) return out({ error: 'not_signed_in', message: '請先登入' }, 401);
        if (support ? user.status === 'rejected' : user.status !== 'approved') return out({ error: 'pending_approval', status: user.status, message: '帳號尚未核准' }, 403);
        return null;
      };
      const shape = t => t && ({
        id: t.id, kind: t.kind, title: t.title, body: t.body, preview: t.preview, author: t.author, author_admin: !!t.author_admin,
        mine: !!(user && t.user_id === user.id), created_at: t.created_at, updated_at: t.updated_at,
        reply_count: t.reply_count, last_reply_at: t.last_reply_at, solved: !!t.solved, locked: !!t.locked });

      if (!id) {
        if (m === 'GET') {
          const kind = QA_KINDS[url.searchParams.get('kind')] ? url.searchParams.get('kind') : 'question';
          const before = parseInt(url.searchParams.get('before'), 10);
          const bf = Number.isFinite(before) ? before : null;
          if (kind === 'support') {
            if (!user) return out({ threads: [], can_post: false });
            const rows = user.is_admin ? await listThreads(env.DB, kind, 30, bf) : await listMyThreads(env.DB, user.id, kind, 30, bf);
            return out({ threads: rows.map(shape), can_post: user.status !== 'rejected', is_admin: !!user.is_admin });
          }
          const rows = await listThreads(env.DB, kind, 30, bf);
          return out({ threads: rows.map(shape), can_post: !!(user && user.status === 'approved') });
        }
        if (m === 'POST') {
          const b = await readJson(req); if (b.bad) return out({ error: 'bad_json' }, 400);
          if (b.tooBig) return out({ error: 'payload_too_large' }, 413);   // 原本會落到「標題至少 2 個字」,訊息對不上
          const v = b.value || {};
          const kind = QA_KINDS[v.kind] ? v.kind : 'question';
          const deny = needWrite(kind === 'support'); if (deny) return deny;
          const title = sanitizeNote(str(v.title, TITLE_MAX)).text.trim();
          const body = sanitizeNote(str(v.body, BODY_MAX)).text.trim();
          if (title.length < 2) return out({ error: 'bad_title', message: '標題至少 2 個字' }, 400);
          if (body.length < 2) return out({ error: 'bad_body', message: '內容至少 2 個字' }, 400);
          const last = await lastPostedAt(env.DB, user.id);
          if (Date.now() / 1000 - last < QA_COOLDOWN) return out({ error: 'cooldown', message: '發文間隔至少 ' + QA_COOLDOWN + ' 秒' }, 429);
          const tid = await createThread(env.DB, user.id, kind, title, body);
          if (kind === 'support') {          // 新的客服留言：通知每位管理員（站內通知，不寄信）
            try {
              for (const a of await listAdmins(env.DB)) {
                if (a.id === user.id) continue;
                await addEvent(env.DB, { watch_id: 'qa:' + tid, user_id: a.id, no_mail: 1,
                  title: '新的客服留言：' + title.slice(0, 40), body: (user.name || '有人') + '：' + body.slice(0, 200) });
              }
            } catch (e) {}
          }
          return out({ ok: true, id: tid });
        }
        return out({ error: 'method_not_allowed' }, 405);
      }

      const t = await getThread(env.DB, id);
      if (!t) return out({ error: 'not_found' }, 404);
      const isAdmin = !!(user && user.is_admin), isOwner = !!(user && user.id === t.user_id);
      const support = t.kind === 'support';
      if (support && !isAdmin && !isOwner) return out({ error: 'not_found' }, 404);   // 私訊：別人連存在與否都不該知道

      if (!action) {
        if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
        const posts = await listPosts(env.DB, id);
        /* 被回的那則：從同一串裡找作者與前 80 字當摘要，畫面顯示「回覆 某人：…」 */
        const byId = {}; posts.forEach(x => { byId[x.id] = x; });
        const quote = x => { const q = x.reply_to && byId[x.reply_to]; return q ? { id: q.id, author: q.author, excerpt: q.deleted ? '（已刪除）' : String(q.body || '').slice(0, 80) } : null; };
        return out({ thread: shape(t), can_post: support ? ((isOwner || isAdmin) && user.status !== 'rejected' && !t.locked) : (!!(user && user.status === 'approved') && !t.locked), is_admin: isAdmin,
          posts: posts.map(x => ({ id: x.id, body: x.deleted ? '' : x.body, deleted: !!x.deleted, author: x.author,
            author_admin: !!x.author_admin, via_ai: !!x.via_ai, reply_to: quote(x), mine: !!(user && x.user_id === user.id), created_at: x.created_at })) });
      }
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);

      if (action === 'reply') {
        const deny = needWrite(support); if (deny) return deny;
        if (t.locked) return out({ error: 'locked', message: '這個主題已鎖定' }, 403);
        const b = await readJson(req); if (b.bad) return out({ error: 'bad_json' }, 400);
        if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
        const body = sanitizeNote(str((b.value || {}).body, BODY_MAX)).text.trim();
        if (body.length < 1) return out({ error: 'bad_body', message: '內容不能是空的' }, 400);
        /* via_ai:這則是「請站內助手回答」貼上來的。助手回答本身已經在 /api/chat 那邊
           扣過使用者的 AI 額度,這裡只是把結果存成回覆並標記來源。 */
        const viaAi = !!(b.value || {}).via_ai;
        // reply_to 只認同一串裡的回覆；亂給就當沒給，不報錯（那不是使用者能修的事）
        let replyTo = str((b.value || {}).reply_to, 64) || null;
        if (replyTo) { const q = await getPost(env.DB, replyTo); if (!q || q.thread_id !== id) replyTo = null; }
        const last = await lastPostedAt(env.DB, user.id);
        if (Date.now() / 1000 - last < QA_COOLDOWN) return out({ error: 'cooldown', message: '發文間隔至少 ' + QA_COOLDOWN + ' 秒' }, 429);
        const pidNew = await addPost(env.DB, user.id, id, body, viaAi, replyTo);
        /* 通知所有參與過的人（作者＋每一位回過的人），不只作者 —— 互相討論靠的就是
           「有人回我了」這個訊號。純站內(no_mail)，watch_id 用 qa: 前綴讓助手快照能整段排除。
           被指名回覆的人標題不一樣，讓他知道是回他。 */
        try {
          const who = new Set([t.user_id].concat(await threadParticipants(env.DB, id)));
          if (support && !isAdmin) (await listAdmins(env.DB)).forEach(a => who.add(a.id));   // 使用者追問：每位管理員都要知道
          who.delete(user.id);
          const target = replyTo ? (await getPost(env.DB, replyTo)) : null;
          const kindZh = QA_KINDS[t.kind] || '討論';
          /* 客服回覆寄 Email：只有「管理員回覆客服留言、收件人是留言的人」這一種，
             而且那個人要開了 Email、信箱驗證過、另外勾了「客服回覆」（見 mail.js 的 supportMailOk）。其他一律純站內。 */
          const mailOwner = support && isAdmin && t.user_id !== user.id && await supportMailOk(env.DB, t.user_id);
          for (const uid of who) {
            const direct = target && target.user_id === uid;
            await addEvent(env.DB, { watch_id: 'qa:' + id, user_id: uid, no_mail: (mailOwner && uid === t.user_id) ? 0 : 1,
              title: (direct ? (user.name || '有人') + ' 回覆了你' : (uid === t.user_id ? '你的' + kindZh + '有新回覆' : '你參與的' + kindZh + '有新回覆'))
                + '：' + t.title.slice(0, 40),
              body: (viaAi ? '（' + (user.name || '有人') + ' 請站內助手回答）' : (user.name || '有人') + '：') + body.slice(0, 200) });
          }
        } catch (e) {}
        return out({ ok: true, id: pidNew });
      }
      if (action === 'solve') {                       // 作者或管理員都能標／取消「已解決」
        if (!isOwner && !isAdmin) return out({ error: 'forbidden' }, 403);
        await setThreadFlag(env.DB, id, 'solved', !t.solved);
        return out({ ok: true, solved: !t.solved });
      }
      if (action === 'lock') {
        if (!isAdmin) return out({ error: 'forbidden' }, 403);
        await setThreadFlag(env.DB, id, 'locked', !t.locked);
        return out({ ok: true, locked: !t.locked });
      }
      if (action === 'delete') {
        if (!isOwner && !isAdmin) return out({ error: 'forbidden' }, 403);
        await setThreadFlag(env.DB, id, 'deleted', 1);
        return out({ ok: true });
      }
      if (action === 'post' && pid) {                 // /api/qa/:id/post/:pid → 刪除單則回覆
        const po = await getPost(env.DB, pid);
        if (!po || po.thread_id !== id) return out({ error: 'not_found' }, 404);
        if (!isAdmin && !(user && user.id === po.user_id)) return out({ error: 'forbidden' }, 403);
        await deletePost(env.DB, pid);
        return out({ ok: true });
      }
      return out({ error: 'not_found' }, 404);
    }

    if (p === '/api/me') {
      if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
      const u2 = shapeUser(user);
      if (u2) Object.assign(u2, await loginMethods(env, user));
      /* 點數餘額只在 beta 開著時才查。這支端點每次載入頁面都會打,
         沒開的時候不該為了一個不會顯示的數字多打一次 D1。 */
      if (u2 && String(env.CREDITS_BETA || '') === '1') {
        const c = await getCredits(env.DB, user.id);
        u2.credits = (c && c.balance) || 0;
        u2.credits_beta = true;
      }
      return out({ user: u2 });
    }

    /* 偵測規格。前端靠它動態產生表單 —— 規格寫在後端,新增偵測種類時
       前端不必跟著改。不需要核准就能看,讓人先知道能訂什麼再決定要不要申請。 */
    if (p === '/api/watch-kinds') {
      if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
      /* 一併回報站方的能力狀態：沒設定寄信服務（Gmail 或 Resend）就寄不出信,訂閱會建立成功但
         沒有人收得到通知。與其讓使用者等一封永遠不來的信,不如在介面上講明。 */
      return out({ kinds: WATCH_KINDS, capabilities: {
        mail: !!mailTransport(env),
        ai: !!env.ANTHROPIC_API_KEY,
        discord: !!env.DISCORD_CLIENT_ID,
        push: pushEnabled(env),
        push_key: pushEnabled(env) ? env.VAPID_PUBLIC : '',
      } });
    }

    // 以下都要登入
    if (!user) return out({ error: 'unauthorized' }, 401);

    /* ---------- Discord／QQ 解綁 ----------
       放在核准檢查之前：只靠 Discord／QQ 進來用車隊頁的帳號多半還是 pending,也要能管理自己的身分。 */
    if (p === '/api/discord/unlink') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      /* 只靠 Discord 登入的帳號（沒有 Google、沒設密碼）解綁之後就再也登不進去了 */
      const lm = await loginMethods(env, user);
      if (!lm.google && !lm.hasPassword) {
        return out({ error: 'last_login_method', message: '這是你唯一的登入方式，請先設定帳號密碼再解除 Discord 綁定。' }, 400);
      }
      await keepIds(env, user.id);   // 解綁再用同一個身分登入會是新帳號：先記下來，AI 額度才不會重來
      await unlinkDiscord(env.DB, user.id);
      return await withNewSession(env, await bumpSessionVer(env.DB, user.id),
        async fresh => out({ ok: true, user: Object.assign(shapeUser(fresh), await loginMethods(env, fresh)) }));
    }

    /* ---------- Email 通知設定（任何登入的帳號都能設；見 mailprefs.js） ---------- */
    if (p === '/api/mail' || p.startsWith('/api/mail/')) return await handleMailApi(req, env, url, user, out, readJson);

    /* ---------- QQ 解綁（依群 id；同一個群的身分一起解除） ---------- */
    if (p === '/api/qq/unlink') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      const b = await readJson(req); if (b.bad || b.tooBig) return out({ error: 'bad_json' }, 400);
      const g = str((b.value || {}).g, 128);
      if (!g) return out({ error: 'bad_group' }, 400);
      await keepIds(env, user.id);
      await unlinkQQ(env.DB, user.id, g);
      return await withNewSession(env, await bumpSessionVer(env.DB, user.id),
        async () => out({ ok: true, qq: (await qqOfUser(env.DB, user.id)).map(r => ({ g: r.group_openid, n: r.name || '' })) }));
    }


    /* 對話存檔自成一個模組。放在登入檢查之後、核准檢查之前,
       由 chats.js 自己決定要不要求核准。 */
    if (p === '/api/chats' || p.startsWith('/api/chats/')) {
      const r = await handleChats(req, env, url, user);
      if (r) return r;
    }

    /* 送出申請。三個欄位:玩家等級、玩家 id、想說的一句話(選填)。
       這支端點會觸發一次外部抓取,而稍後的背景審核還會再打一次 AI ——
       所以冷卻與次數上限不是防呆,是防帳單:沒有它,任何一個登入中的
       pending 帳號寫個迴圈就能一直燒站方的錢。 */
    if (p === '/api/apply') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      if (user.status === 'rejected') return out({ error: 'rejected' }, 403);
      if (user.status === 'approved') return out({ ok: true, status: 'approved' });
      const b = await readJson(req);
      if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
      if (b.bad) return out({ error: 'bad_json' }, 400);
      const v = isObj(b.value) ? b.value : {};

      const uid = String(v.uid == null ? '' : v.uid).replace(/\D/g, '');
      if (!/^\d{15,20}$/.test(uid)) {
        return out({ error: 'bad_uid', message: '玩家 id 應為 15～20 位數字，可在遊戲內個人檔案查到' }, 400);
      }
      /* 等級改為選填:核准只看 id 查不查得到帳號,等級只是寫進通知給管理員參考。 */
      const lvRaw = v.level == null || v.level === '' ? null : Math.floor(Number(v.level));
      if (lvRaw != null && !(lvRaw >= 1 && lvRaw <= 999)) {
        return out({ error: 'bad_level', message: '玩家等級應為 1～999 的整數（也可以留空）' }, 400);
      }
      const lv = lvRaw;
      const note = sanitizeNote(v.note);

      /* 同一個 IP 一天的申請上限：帳號有帳號即通過之後，這是唯一擋機器人的門 */
      const ip = req.headers.get('cf-connecting-ip') || '';
      if (ip && await applyIpCount(env.DB, ip, Math.floor(Date.now() / 1000) - 86400) >= APPLY_IP_MAX) {
        return out({ error: 'too_frequent', message: '這個網路今天送出的申請太多了，請明天再試或聯絡管理員。' }, 429);
      }
      /* 驗證通過才扣冷卻與次數 —— 打錯字不該消耗使用者的重試機會。 */
      const saved = await saveApplication(env.DB, user.id,
        { uid, level: lv, note: note.text, dropped: note.dropped }, APPLY_COOLDOWN, APPLY_MAX);
      if (saved && ip) await logApplyIp(env.DB, ip);
      if (!saved) {
        return out({ error: 'too_frequent',
          message: '送出太頻繁，或已達送出次數上限（' + APPLY_MAX + ' 次）。請稍候再試，或聯絡管理員。' }, 429);
      }

      /* 硬性檢查同步做:實測這支外部 API 約 0.2 秒,使用者當場就知道 id 是不是打錯了,
         可以立刻改。真正花時間的 AI 判斷才丟到背景。外部 API 出問題時回 unknown,
         照樣收下申請 —— 別人的服務壞掉不該變成使用者眼中的失敗。 */
      const pf = await fetchProfile(uid);
      const check = {
        exists: pf.exists,
        reason: pf.reason || '',
        api_level: pf.rank == null ? null : pf.rank,
        level_match: (pf.exists === 'yes' && pf.rank != null && lv != null)
          ? (lv <= pf.rank || Math.abs(lv - pf.rank) <= 5) : null,
        note_cleaned: note.suspicious,
      };

      /* 站台規則:id 查得到帳號就當場核准,不必等背景審核。AUTO_APPROVE="0" 才退回舊流程。 */
      const allowAuto = String(env.AUTO_APPROVE == null ? '1' : env.AUTO_APPROVE) !== '0';
      if (allowAuto && pf.exists === 'yes') {
        const fresh = await getUser(env.DB, user.id);
        if (fresh && await approveOnExists(env, fresh, pf)) {
          return out({ ok: true, status: 'approved', check });
        }
      }

      /* 查不到、或外部 API 暫時無法確認:排背景審核(unknown 會再抓一次),並通知管理員 */
      await createTask(env.DB, user.id, {
        title: '申請自動審核', action: 'review_apply',
        params: { user_id: user.id }, run_at: 0, repeat_s: 0,
      });

      return out({ ok: true, status: 'pending', check });
    }

    /* 所有權驗證。前面的檢查全都只證明「這個遊戲帳號存在」,而站上的 T100 榜單
       就公開展示著高分玩家的 id —— 抄一個填進來,所有檢查都會過。
       唯一能證明帳號是他的,是他能改動那個帳號的內容:我們發一組碼,
       他寫進遊戲內自我介紹,我們從公開 API 讀回來比對。 */
    if (p === '/api/apply/verify-start' || p === '/api/apply/verify-check') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      if (user.status === 'rejected') return out({ error: 'rejected' }, 403);
      const u = await getUser(env.DB, user.id);
      const uid = String((u && u.apply_uid) || '');
      if (!/^\d{15,20}$/.test(uid)) {
        return out({ error: 'no_application', message: '請先送出申請（填寫玩家 id）再進行驗證' }, 400);
      }

      if (p === '/api/apply/verify-start') {
        const nonce = makeNonce();
        const okN = await issueNonce(env.DB, user.id, nonce, NONCE_TTL);
        if (!okN) {
          return out({ error: 'too_frequent',
            message: '剛剛才發過驗證碼，請先使用目前這一組（或稍等一分鐘再取得新的）' }, 429);
        }
        return out({ ok: true, nonce, expire_in: NONCE_TTL });
      }

      // verify-check
      if (!u.verify_nonce || !(u.verify_expire > Math.floor(Date.now() / 1000))) {
        return out({ error: 'nonce_expired', message: '驗證碼已過期，請重新取得一組' }, 400);
      }
      if (!(await bumpVerifyTry(env.DB, user.id, VERIFY_TRIES, VERIFY_TOTAL))) {
        return out({ error: 'too_many_tries',
          message: '比對次數已達上限（每組驗證碼 ' + VERIFY_TRIES + ' 次，累計 ' + VERIFY_TOTAL
            + ' 次）。請換一組驗證碼再試；若已達累計上限，請聯絡管理員。' }, 429);
      }
      const pf = await fetchProfile(uid);
      if (pf.exists === 'unknown') {
        return out({ error: 'upstream', message: '暫時無法讀取遊戲資料（' + pf.reason + '），請稍後再試' }, 503);
      }
      if (pf.exists !== 'yes') {
        return out({ error: 'not_found', message: pf.reason || '查無此遊戲帳號' }, 404);
      }
      if (!wordHasNonce(pf.word || '', u.verify_nonce)) {
        return out({ ok: false, matched: false,
          message: '還沒在你的遊戲內自我介紹看到驗證碼。改好之後請稍等幾分鐘讓資料同步，再按一次。' });
      }
      const bound = await bindGameUid(env.DB, user.id, uid);
      if (!bound.ok) {
        return out({ error: 'uid_taken',
          message: bound.taken
            ? '這個遊戲帳號已經被另一個網站帳號綁定了。若那不是你，請聯絡管理員處理。'
            : '綁定失敗，請稍後再試。' }, 409);
      }
      // 驗證狀態變了，重新跑一次審核讓判定與通知反映最新結果
      await createTask(env.DB, user.id, {
        title: '申請自動審核（驗證後）', action: 'review_apply',
        params: { user_id: user.id }, run_at: 0, repeat_s: 0,
      });
      return out({ ok: true, matched: true, message: '驗證成功，已確認這個遊戲帳號屬於你。' });
    }

    /* 除了上面兩支,其餘功能都要管理員核准過。回 403 ＋ 固定錯誤碼,
       前端看到就切「等待審核」畫面,不用再猜是哪種失敗。 */
    if (user.status !== 'approved') return out({ error: 'pending_approval', status: user.status }, 403);

    /* ---------- AI 點數（beta） ---------- */
    /* 這裡刻意不接金流。beta 階段只產生訂單與對帳碼,實際收款在站外完成,
       管理員確認收到款項後才在後台入帳 —— 站上從頭到尾不碰任何付款資訊。 */
    /* 我的 AI 用量。個人額度以台灣時間的日曆日計算、午夜歸零(跟 /api/chat 擋額度用的同一把尺),
       費用照官方定價估,含快取讀寫;管理員回 unlimited,前端就不畫進度條。 */
    if (p === '/api/usage') {
      if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
      const unlimited = !!user.is_admin;
      const onProbation = !unlimited && String(user.reviewed_by || '') === 'system:auto';
      const cap = unlimited ? null : opsCapOf(env, user);
      const siteCap = +env.AI_CAP_SITE || 6000;
      const t = Math.floor(Date.now() / 1000);
      const [used, siteUsed, dRows, mRows, aRows, c, reqToday] = await Promise.all([
        aiOpsToday(env.DB, user.id), aiUsedTodaySite(env.DB),
        aiUsageRows(env.DB, { userId: user.id, since: t - 86400 }),
        aiUsageRows(env.DB, { userId: user.id, since: t - 30 * 86400 }),
        aiUsageRows(env.DB, { userId: user.id, since: 0 }),
        getCredits(env.DB, user.id),
        aiUsedToday(env.DB, user.id),
      ]);
      const balance = (c && c.balance) || 0;
      const creditsOn = String(env.CREDITS_BETA || '') === '1';
      const status = unlimited ? 'unlimited'
        : siteUsed >= siteCap ? 'site_full'
        : used >= cap ? (creditsOn && balance > 0 ? 'paid' : 'exhausted')
        : used >= cap * 0.8 ? 'near' : 'ok';
      return out({
        unit: 'ops', unlimited, cap, used_today: used, requests_today: reqToday, reset_at: nextReset(),
        probation: onProbation, status,
        site: { used: siteUsed, cap: siteCap },
        credits: { enabled: creditsOn, balance },
        today: summarize(dRows, env), month: summarize(mRows, env), all: summarize(aRows, env),
        model: String(env.AI_MODEL || ''), price: priceOf(env.AI_MODEL, env),
      });
    }

    if (p === '/api/credits') {
      if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
      const [c, orders] = await Promise.all([
        getCredits(env.DB, user.id), listOrders(env.DB, user.id, 20),
      ]);
      return out({
        beta: true,
        enabled: String(env.CREDITS_BETA || '') === '1',
        balance: (c && c.balance) || 0,
        lifetime: (c && c.lifetime) || 0,
        spent: (c && c.spent) || 0,
        plans: aiPlans(env),
        pay_instructions: String(env.PAY_INSTRUCTIONS || ''),
        orders: (orders || []).map(o => ({
          id: o.id, plan: o.plan, points: o.points, price: o.price, currency: o.currency,
          ref: o.ref, status: o.status, created_at: o.created_at, confirmed_at: o.confirmed_at || null,
        })),
      });
    }

    if (p === '/api/credits/order') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      if (String(env.CREDITS_BETA || '') !== '1') {
        return out({ error: 'disabled', message: '點數方案尚未開放。' }, 403);
      }
      const b = await readJson(req);
      if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
      if (b.bad) return out({ error: 'bad_json' }, 400);
      const v = isObj(b.value) ? b.value : {};
      const plan = aiPlans(env).find(x => x.id === String(v.plan || ''));
      if (!plan) return out({ error: 'bad_plan', message: '沒有這個方案' }, 400);
      /* 同時只能有一張未付款的訂單。不然對帳碼會滿天飛,管理員收到一筆款
         根本不知道要對到哪一張,而使用者也會搞不清楚自己該匯多少。 */
      const openErr = async () => {
        const open1 = ((await listOrders(env.DB, user.id, 20)) || []).find(o => o.status === 'pending');
        return open1 ? out({ error: 'order_open',
          message: '你還有一張未完成的訂單（對帳碼 ' + open1.ref + '）。請先完成或取消它。',
          order: { id: open1.id, ref: open1.ref, points: open1.points, price: open1.price } }, 409) : null;
      };
      const dup = await openErr(); if (dup) return dup;
      /* createOrder 回 null＝同一瞬間另一個請求先開了單（連點）；條件在 INSERT 裡,這裡只負責回同一種錯誤 */
      const o = await createOrder(env.DB, user.id, plan);
      if (!o) return (await openErr()) || out({ error: 'order_open', message: '你還有一張未完成的訂單。請先完成或取消它。' }, 409);
      return out({ ok: true,
        order: { id: o.id, plan: o.plan, points: o.points, price: o.price,
                 currency: o.currency, ref: o.ref, status: o.status, created_at: o.created_at },
        pay_instructions: String(env.PAY_INSTRUCTIONS || ''),
        note: '請依照付款說明完成付款，並在備註填上對帳碼。管理員確認收到後會為你入帳。' });
    }

    if (p === '/api/credits/cancel') {
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      const b = await readJson(req);
      if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
      if (b.bad) return out({ error: 'bad_json' }, 400);
      const id = str((isObj(b.value) ? b.value : {}).id, 64);
      if (!id) return out({ error: 'bad_params', message: '缺少訂單 id' }, 400);
      const okC = await cancelOrder(env.DB, user.id, id);
      if (!okC) return out({ error: 'not_cancellable', message: '這張訂單無法取消（可能已入帳或已取消）' }, 409);
      return out({ ok: true });
    }

    /* ---------- 站上設定同步 ---------- */
    if (p === '/api/prefs') {
      if (m === 'GET') return out({ prefs: await getPrefs(env.DB, user.id) });
      if (m === 'POST') {
        const b = await readJson(req, MAX_PREFS);
        if (b.tooBig) return out({ error: 'payload_too_large', limit: MAX_PREFS }, 413);
        if (b.bad) return out({ error: 'bad_json' }, 400);
        if (!isObj(b.value)) return out({ error: 'bad_prefs' }, 400);
        const keys = Object.keys(b.value);
        if (keys.length > MAX_PREF_KEYS) return out({ error: 'too_many_keys', limit: MAX_PREF_KEYS }, 413);
        const n = await setPrefs(env.DB, user.id, b.value);
        return out({ ok: true, keys: n });
      }
      return out({ error: 'method_not_allowed' }, 405);
    }

    /* 公開個人頁（持卡、B30、推角）：本人按「公開」才建立，見 pub.js */
    if (p === '/api/pub' || p === '/api/pub/off') return await handlePubApi(req, env, url, user, out, readJson);

    /* 跨裝置自動同步：GET 回 { prefs, at }（每個鍵的最後更新時間，秒）；
       POST { set: { 鍵: 值 }, at: { 鍵: 裝置上最後改動的秒數 } } 只寫比雲端新的鍵，回 { wrote, prefs, at } */
    if (p === '/api/prefs/sync') {
      if (m === 'GET') return out(await getPrefsAt(env.DB, user.id));
      if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
      const b = await readJson(req, MAX_PREFS);
      if (b.tooBig) return out({ error: 'payload_too_large', limit: MAX_PREFS }, 413);
      if (b.bad) return out({ error: 'bad_json' }, 400);
      const v = b.value || {};
      if (!isObj(v.set) || (v.at != null && !isObj(v.at))) return out({ error: 'bad_prefs' }, 400);
      if (Object.keys(v.set).length > MAX_PREF_KEYS) return out({ error: 'too_many_keys', limit: MAX_PREF_KEYS }, 413);
      if (Object.keys(v.set).some(k => k.length > 64)) return out({ error: 'bad_key' }, 400);
      const wrote = await setPrefsNewer(env.DB, user.id, v.set, v.at || {});
      return out(Object.assign({ ok: true, wrote }, await getPrefsAt(env.DB, user.id)));
    }

    /* ---------- 偵測訂閱 ---------- */
    if (p === '/api/watches') {
      if (m === 'GET') {
        const rows = await listWatches(env.DB, user.id);
        return out({ watches: rows.map(shapeWatch), max: MAX_WATCHES });
      }

      if (m === 'POST') {
        const b = await readJson(req);
        if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
        if (b.bad) return out({ error: 'bad_json' }, 400);
        const w = b.value;
        if (!isObj(w)) return out({ error: 'bad_json' }, 400);   // 本文是 null 這種合法 JSON 時 w.kind 會丟例外變 500
        if (KINDS.indexOf(w.kind) < 0) return out({ error: 'bad_kind', allowed: KINDS }, 400);
        if (!isObj(w.params)) return out({ error: 'bad_params' }, 400);
        if (JSON.stringify(w.params).length > MAX_PARAMS) return out({ error: 'params_too_large' }, 413);
        // 掃描迴圈要跑遍所有啟用中的 watch,人均無上限就會被少數人拖垮。
        // 上限寫在 createWatch 的 INSERT 條件裡（回 null＝已滿）：先數再開擋不住同時送出的請求
        const row = await createWatch(env.DB, user.id, {
          kind: w.kind,
          name: str(w.name, 80),
          params: w.params,
          enabled: w.enabled !== false,
          cooldown_s: clampCooldown(w.cooldown_s),
        }, MAX_WATCHES);
        if (!row) return out({ error: 'watch_limit', limit: MAX_WATCHES }, 409);
        return out({ ok: true, watch: shapeWatch(row) }, 201);
      }

      if (m === 'PATCH') {
        const b = await readJson(req);
        if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
        if (b.bad) return out({ error: 'bad_json' }, 400);
        const body = b.value;
        if (!isObj(body)) return out({ error: 'bad_json' }, 400);
        const id = str(url.searchParams.get('id') || body.id, 64);
        if (!id) return out({ error: 'missing_id' }, 400);
        // 只挑認得的欄位進 patch;kind 建立後不給改,params 的意義是綁在 kind 上的
        const patch = {};
        if (body.name != null) patch.name = str(body.name, 80);
        if (body.params != null) {
          if (!isObj(body.params)) return out({ error: 'bad_params' }, 400);
          if (JSON.stringify(body.params).length > MAX_PARAMS) return out({ error: 'params_too_large' }, 413);
          patch.params = body.params;
        }
        if (body.enabled != null) patch.enabled = !!body.enabled;
        if (body.cooldown_s != null) patch.cooldown_s = clampCooldown(body.cooldown_s);
        const row = await updateWatch(env.DB, user.id, id, patch);   // db 層已含 user_id 條件,不會改到別人的
        if (!row) return out({ error: 'not_found' }, 404);
        return out({ ok: true, watch: shapeWatch(row) });
      }

      if (m === 'DELETE') {
        let id = str(url.searchParams.get('id'), 64);
        if (!id) {
          const b = await readJson(req);          // 有些前端習慣把 id 放 body
          if (b.value && b.value.id) id = str(b.value.id, 64);
        }
        if (!id) return out({ error: 'missing_id' }, 400);
        const r = await deleteWatch(env.DB, user.id, id);
        const changed = r && r.meta ? r.meta.changes : 1;
        if (!changed) return out({ error: 'not_found' }, 404);
        return out({ ok: true });
      }

      return out({ error: 'method_not_allowed' }, 405);
    }

    /* ---------- 觸發紀錄 ---------- */
    /* 開始一次操作(提問／截圖辨識／提問所請助手答)。之後每一輪 /api/chat 都帶這個 op。 */
    if (p === '/api/ai/op' && req.method === 'POST') {
      if (!env.ANTHROPIC_API_KEY && !hasGemini(env)) return json({ error: 'no_key', message: '站方尚未設定 AI 金鑰' }, 503, req, env);
      const b = await readJson(req);
      const kind = str((isObj(b.value) ? b.value : {}).kind, 16) || 'chat';
      const r = await startOp(env, user, kind);
      if (r.error) return json(r.body, r.status, req, env);
      return json({ ok: true, op: r.op.id, expires_at: r.op.expires_at, quota: r.quota }, 200, req, env);
    }

    /* 站內助手。開放給「已核准」的一般使用者 —— 核准本身就是管理員的許可。
       工具在瀏覽器執行,Worker 只代理 Claude API 並記帳。
       額度看 startOp:一次操作開了,裡面的每一輪都做完,不再逐輪擋。 */
    /* 豆森 AI 顧問：描述風格 → 依場地格數與家具目錄排出擺設（純 JSON）。
       跟 /api/chat 同一套權限與額度：已核准的使用者、一次算一次操作（kind=design）、記進 usage；
       模型偏好 Gemini（長目錄便宜），沒設金鑰才退 Claude。純函式在 mysekai.js，前端在 mystudio.html。 */
    if (p === '/api/mysekai/design' && req.method === 'POST') {
      if (!env.ANTHROPIC_API_KEY && !hasGemini(env)) return json({ error: 'no_key', message: '站方尚未設定 AI 金鑰' }, 503, req, env);
      const rb = await readJson(req, 512 * 1024);
      if (rb.tooBig) return out({ error: 'payload_too_large', message: '家具目錄過大' }, 413);
      if (rb.bad) return out({ error: 'bad_json', message: 'JSON 格式錯誤' }, 400);
      const d = cleanDesignBody(rb.value);
      if (d.error) return out({ error: d.error, message: d.message }, 400);
      const st = await startOp(env, user, 'design');
      if (st.error) return json(st.body, st.status, req, env);
      const v = buildDesignMessages(d);
      v.providers = hasGemini(env) ? ['gemini'] : ['claude'];
      const { lanes, good, primary } = await runLanes(env, v, { claude: chatClaude, gemini: chatGemini });
      if (!good.length) {
        const msg = lanes.map(l => l.provider + '：' + l.error).join('　/　');
        await logAdmin(env.DB, user.id, '[design] ' + d.prompt.slice(0, 200), '[失敗] ' + msg, 0, 0, { kind: 'design', op_id: st.op.id });
        return json({ error: 'claude_failed', message: msg || '模型沒有回應' }, 502, req, env);
      }
      const text = (primary.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
      await logAdmin(env.DB, user.id, '[design] ' + d.prompt.slice(0, 200), text.slice(0, 4000), primary.tokens_in, primary.tokens_out,
                     { model: primary.model, cache_read: primary.cache_read, cache_write: primary.cache_write, kind: 'design', op_id: st.op.id });
      const parsed = parseDesign(text, d.cat, d.site);
      if (parsed.error) return json({ error: parsed.error, message: parsed.message, raw: text.slice(0, 1200) }, 502, req, env);
      return json(Object.assign(parsed, { model: primary.model, quota: Object.assign({}, st.quota, { op: st.op.id }) }), 200, req, env);
    }

    if (p === '/api/chat' && req.method === 'POST') {
      // 只要有一家的金鑰就能跑。加了 Gemini 卻沒設 ANTHROPIC_API_KEY 不該把整個助手 503 掉
      if (!env.ANTHROPIC_API_KEY && !hasGemini(env)) return json({ error: 'no_key', message: '站方尚未設定 AI 金鑰' }, 503, req, env);
      /* 4 MB:對話本來就會帶著工具結果,而截圖辨識還會夾一張 base64 圖片。
         base64 比原始檔大三分之一,所以 4 MB 大約容得下 3 MB 的 JPEG ——
         那已經是一張很密的卡庫截圖(60 格以上)縮到 1800px 之後的量級。 */
      const rb = await readJson(req, 4 * 1024 * 1024);
      if (rb.tooBig) return out({ error: 'payload_too_large', message: '對話內容過大，請按「清除」開新對話' }, 413);
      if (rb.bad) return out({ error: 'bad_json', message: 'JSON 格式錯誤' }, 400);
      const body = isObj(rb.value) ? rb.value : {};
      const v = validateChat(body);
      if (v.error) return out({ error: 'bad_request', message: v.error }, 400);
      /* 沒帶 op 的請求(舊版頁面、或忘了先開)就當場開一次操作,額度照算。
         帶了 op 就只記一輪:逾時要重開,輪數用完(防呆上限 60)也要重開。 */
      const unlimited = !!user.is_admin;
      let opId = str(body.op, 64), quota = null, paidCall = false;
      if (!opId) {
        const st = await startOp(env, user, str(body.kind, 16) || 'chat');
        if (st.error) return json(st.body, st.status, req, env);
        opId = st.op.id; quota = st.quota; paidCall = !!st.quota.paid;
      }
      const tk = await touchOp(env.DB, opId, user.id, +env.AI_OP_MAX_ROUNDS || 60);
      if (!tk.ok) {
        if (tk.reason === 'exhausted') return json({ error: 'op_exhausted', message: '這次操作已經跑了太多輪，請重新開始一次。' }, 429, req, env);
        return json({ error: 'op_invalid', message: '這次操作已逾時，請重新送出。' }, 400, req, env);
      }
      if (!quota) {
        quota = { ops_used: await aiOpsToday(env.DB, user.id), ops_cap: unlimited ? null : opsCapOf(env, user),
                  unlimited, paid: false, reset_at: nextReset() };
      }
      /* 雙路並行。分派收在 gemini.js 的 runLanes,/admin/chat 用的是同一支 ——
         失敗處理一旦兩邊走鐘,debug 起來會非常痛苦。 */
      const { lanes, good, primary } = await runLanes(env, v, { claude: chatClaude, gemini: chatGemini });
      if (!lanes.length) return json({ error: 'no_key', message: '站方尚未設定 AI 金鑰' }, 503, req, env);
      if (!good.length) {
        // 全掛才算失敗。錯誤代碼沿用 claude_failed,前端的訊息路徑不用改
        const msg = lanes.map(l => l.provider + '：' + l.error).join('　/　');
        await logAdmin(env.DB, user.id, '[chat]', '[失敗] ' + msg, 0, 0, { kind: 'chat', op_id: opId });
        return json({ error: 'claude_failed', message: msg }, 502, req, env);
      }

      // 每一路各記一列,pricing.js / /admin/usage 用 model 分群,不必改
      for (const l of good) {
        const rp = l.reply;
        const calls = (rp.content || []).filter(c => c.type === 'tool_use');
        if (l.reply === primary) for (const c of calls) await logTool(env.DB, user.id, c.name, c.input, true, 'requested');
        const text = (rp.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
        await logAdmin(env.DB, user.id, JSON.stringify(v.messages.slice(-1)).slice(0, 2000),
                       text || ('[tool_use] ' + calls.map(c => c.name).join(',')), rp.tokens_in, rp.tokens_out,
                       { model: rp.model, cache_read: rp.cache_read, cache_write: rp.cache_write, kind: 'chat', op_id: opId });
      }
      return json({
        // 最上層維持單路的形狀,舊呼叫端(wlsScanOne 等)完全不用改
        content: primary.content, stop_reason: primary.stop_reason, model: primary.model,
        results: lanesReport(lanes),
        quota: Object.assign({}, quota, { op: opId, rounds: tk.rounds, paid: paidCall || !!quota.paid }),
        cache: { read: primary.cache_read || 0, write: primary.cache_write || 0 },
      }, 200, req, env);
    }

    /* 站內通知的已讀標記。id 不給就是「全部標為已讀」。 */
    if (p === '/api/events/read' && m === 'POST') {
      const b = await readJson(req);
      if (b.bad) return out({ error: 'bad_json' }, 400);
      const id = str((b.value || {}).id, 64);
      await markRead(env.DB, user.id, id || null);
      return out({ ok: true, unread: await unreadCount(env.DB, user.id) });
    }

    /* ---------- Web Push 訂閱：一個帳號可登記多台裝置；金鑰沒設就回 503 讓前端講明 ---------- */
    if (p === '/api/push') {
      if (!user) return out({ error: 'not_signed_in', message: '請先登入' }, 401);
      const on = pushEnabled(env);
      if (on) await ensurePushSchema(env.DB);   // 表不在就先建（見 push.js）
      if (m === 'GET') return out({ enabled: on, key: on ? env.VAPID_PUBLIC : '', subs: on ? await countPushSubs(env.DB, user.id) : 0 });
      if (m === 'POST') {
        if (!on) return out({ error: 'push_disabled', message: '站方尚未設定推播金鑰' }, 503);
        const b = await readJson(req, 4096);
        if (b.bad || !isObj(b.value)) return out({ error: 'bad_json' }, 400);
        const ep = String(b.value.endpoint || ''), keys = isObj(b.value.keys) ? b.value.keys : {};
        /* 長度之外還要是推播服務的主機（push.js 的白名單）：以前任何 https 位址都收，
           送出時才被擋下，等於存一筆注定失敗五次的訂閱，前端卻以為訂好了。 */
        if (!/^https:\/\/\S{10,1900}$/.test(ep) || !pushEndpointOk(ep)) return out({ error: 'bad_endpoint', message: '訂閱端點格式不對' }, 400);
        const okP = await addPushSub(env.DB, user.id, { endpoint: ep, p256dh: String(keys.p256dh || '').slice(0, 200), auth: String(keys.auth || '').slice(0, 100), ua: req.headers.get('User-Agent') || '' });
        // 端點已登記在別的帳號、金鑰又對不上：不接手（見 db.js addPushSub）,也不能回 ok 讓前端以為訂好了
        if (!okP) return out({ error: 'endpoint_taken', message: '這個訂閱端點已登記在另一個帳號，請在瀏覽器重新開啟通知後再試。' }, 409);
        return out({ ok: true, subs: await countPushSubs(env.DB, user.id) });
      }
      if (m === 'DELETE') {
        const b = await readJson(req, 4096);
        const ep = b.value && b.value.endpoint;
        if (ep) await deletePushSub(env.DB, user.id, String(ep).slice(0, 2000));
        return out({ ok: true, subs: on ? await countPushSubs(env.DB, user.id) : 0 });
      }
      return out({ error: 'method_not_allowed' }, 405);
    }

    if (p === '/api/events') {
      if (m !== 'GET') return out({ error: 'method_not_allowed' }, 405);
      const n = parseInt(url.searchParams.get('limit'), 10);
      const limit = Math.min(100, Math.max(1, Number.isFinite(n) ? n : 30));
      const rows = await listEvents(env.DB, user.id, limit);
      // 一併回未讀數,前端才不用為了那個紅點再打一次
      return out({ events: rows.map(shapeEvent), unread: await unreadCount(env.DB, user.id) });
    }

    return out({ error: 'not_found' }, 404);
  } catch (e) {
      console.error('api error', e && e.stack || e);
    // 例外訊息只留一小段：夠查問題,又不至於把 SQL 或內部路徑整包吐出去
    return out({ error: 'server_error', detail: String((e && e.message) || e).slice(0, 200) }, 500);
  }
}
