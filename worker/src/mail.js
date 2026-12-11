/**
 * Email 通知：Gmail API（優先）或 Resend，都沒設就只在站內通知。
 *
 * 為什麼是 Gmail API：
 *   Workers 沒有 SMTP 客戶端，只能走 HTTP API。站方沒有自己的寄信網域服務時，
 *   最省事的就是拿一個 Gmail 帳號，用 OAuth refresh token 換 access token，
 *   再呼叫 users.messages.send 寄出一封自己組好的 RFC 2822 郵件（base64url）。
 *   需要的機密：GMAIL_CLIENT_ID、GMAIL_CLIENT_SECRET、GMAIL_REFRESH_TOKEN，
 *   以及 GMAIL_SENDER（寄件的 Gmail 地址）。設定步驟見 worker/SETUP.md 的「Email 通知（Gmail）」。
 *   一般 Gmail 帳號一天約 500 封（滾動 24 小時），所以這裡預設每天最多寄 450 封，
 *   留一點給驗證信與測試信。
 *
 * Resend 是舊的寄信路徑（RESEND_API_KEY、MAIL_FROM），Gmail 沒設好才會用到。
 *
 * 為什麼寄信要排隊，不在偵測當下直接寄：
 *   偵測跑在 cron 裡，一輪可能同時觸發好幾個 watch。事件先寫進 events 表，再由
 *   flushMail 慢慢寄，掃描才不會被寄信拖到逾時；寄失敗的理由也留在 mail_error
 *   欄位裡查得到，而不是消失在 log。
 *
 * 誰會收到信：只有在「我的帳號」開了 Email 通知、而且信箱已驗證的人（mail_prefs）。
 *   Google 登入拿到的信箱視為已驗證；其他人要點驗證信裡的連結。開啟之前的事件、
 *   以及超過 24 小時還沒寄的事件一律不補寄（標成 skip:…），免得一開就收到一大疊舊通知。
 *
 * 不重寄：寄之前先把事件「認領」下來（mailed_at 填上、mail_error='sending'，只有還沒認領的列會成功），
 *   寄成功才清掉 mail_error。Worker 在寄到一半被砍掉時，那一筆會停在 sending ——
 *   寧可少寄一封，也不要同一個通知寄兩次。
 *
 * mail_error 的慣例：NULL＝寄出（或舊資料）、'sending'＝寄送中、'skip:…'＝刻意不寄（不算失敗）、
 *   其他字串＝寄送失敗的原因。
 */

const RESEND_API = 'https://api.resend.com/emails';
const GMAIL_SEND = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
/* 寄信 API 的逾時。原本沒有：對方掛著不回應時 flushMail 卡到 Worker 被砍，那一筆停在 sending 永遠不寄，
   cron 後面的步驟也不跑。逾時走既有的連線失敗路徑（transient：放回佇列＋退避）。 */
const SEND_MS = 20000;

/* 一輪最多寄幾封。cron 每分鐘一次，Gmail 每封要打一次 API，
   一次寄太多既容易讓 Worker 逼近子請求上限，也會在尖峰時一口氣燒掉當日額度。 */
const BATCH = 10;
/* 每日上限（台灣時間分日）。Gmail 一般帳號約 500 封／滾動 24 小時，Resend 免費 100 封／日。
   MAIL_DAILY_CAP 可以覆寫（例如 Google Workspace 帳號可以拉高到 1800）。 */
const CAP = { gmail: 450, resend: 95 };
/* 每人每天最多幾封通知信：一個人開了一堆訂閱，不該把全站共用的額度吃光。 */
const USER_CAP = 30;
/* 超過這麼久還沒寄的事件就不補寄了（通知講的是「現在」，隔天才收到沒有意義）。 */
const STALE_S = 24 * 3600;
const SENDER_NAME = 'SEKAI 資源中心';

const DEFAULT_FROM = 'SEKAI 資源中心 <noreply@project-sekai-center.com>';
const DEFAULT_SITE = 'https://project-sekai-center.com';
const DEFAULT_WORKER = 'https://games.project-sekai-center.com';

export const siteBase = (env) => String((env && env.SITE_BASE) || DEFAULT_SITE).replace(/\/+$/, '');
export const workerBase = (env) => String((env && env.OAUTH_BASE) || DEFAULT_WORKER).replace(/\/+$/, '');

const nowS = () => Math.floor(Date.now() / 1000);
const enc = new TextEncoder();

export const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* 標題會直接進 Subject 標頭，換行與控制字元一律清掉（標頭注入的老問題）。 */
export const clean = (s) => String(s == null ? '' : s)
  .replace(/[\u0000-\u001f\u007f]+/g, ' ')
  .replace(/\s{2,}/g, ' ')
  .trim();

/* 自己加 8 小時而不是用 Intl 的 timeZone：台灣沒有日光節約，offset 是死的。 */
function fmtTaipei(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  return new Date((n + 8 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ');
}
const twDay = (t) => new Date(((t == null ? nowS() : t) + 8 * 3600) * 1000).toISOString().slice(0, 10);
const twDayStart = (t) => Math.floor(((t == null ? nowS() : t) + 8 * 3600) / 86400) * 86400 - 8 * 3600;

/* ---------- 信箱格式 ---------- */

/* 只收一般常見的地址：local@domain.tld，不收引號、註解、IP 位址、國際化網域的原文
   （真的要用請填 punycode）。回傳正規化後的地址（整串轉小寫：實務上沒有信箱分大小寫，
   比對 Google 信箱與「同一個地址」才不會因為大小寫不同而重寄驗證信），不合格回 ''。 */
export function cleanEmail(s) {
  const v = String(s == null ? '' : s).trim();
  if (!v || v.length > 254 || /[\s\u0000-\u001f\u007f<>()\[\]\\,;:"]/.test(v)) return '';
  const at = v.lastIndexOf('@');
  if (at < 1 || at !== v.indexOf('@')) return '';
  const local = v.slice(0, at), domain = v.slice(at + 1).toLowerCase();
  if (local.length > 64 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return '';
  if (local[0] === '.' || local[local.length - 1] === '.' || local.indexOf('..') >= 0) return '';
  const labels = domain.split('.');
  if (labels.length < 2 || labels.some(l => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return '';
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(labels[labels.length - 1])) return '';
  return (local + '@' + domain).toLowerCase();
}

/* 後台顯示用：a***@gmail.com */
export const maskEmail = (e) => {
  const v = String(e || ''), at = v.indexOf('@');
  return at < 1 ? '' : v[0] + '***' + v.slice(at);
};

/* ---------- 編碼小工具 ---------- */

const bytesToB64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
export const b64url = (str) => bytesToB64(enc.encode(str)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64Lines = (str) => (bytesToB64(enc.encode(str)).match(/.{1,76}/g) || ['']).join('\r\n');

/* RFC 2047：非 ASCII 的標頭值編成 =?UTF-8?B?…?=。每個 encoded-word 最長 75 字元，
   所以原文每段最多 45 bytes（base64 後 60 字元），而且不能把一個 UTF-8 字元切成兩半；
   多段之間用「CRLF＋空白」折行，收信端解碼時會把相鄰的 encoded-word 接回去。 */
export function encodeWord(s) {
  const v = clean(s);
  if (/^[\x20-\x7e]*$/.test(v) && v.indexOf('=?') < 0) return v;
  const words = [];
  let cur = [], curLen = 0;
  for (const ch of v) {
    const b = enc.encode(ch);
    if (curLen + b.length > 45) { words.push(cur); cur = []; curLen = 0; }
    cur.push(b); curLen += b.length;
  }
  if (cur.length) words.push(cur);
  return words.map(parts => {
    const u8 = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of parts) { u8.set(p, o); o += p.length; }
    return '=?UTF-8?B?' + bytesToB64(u8) + '?=';
  }).join('\r\n ');
}

const rfc2822Date = (d) => {
  const D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = v => String(v).padStart(2, '0');
  return `${D[d.getUTCDay()]}, ${p(d.getUTCDate())} ${M[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} +0000`;
};

/* 組一封 multipart/alternative（純文字＋HTML）郵件，行尾一律 CRLF。
   兩個 part 都用 base64 傳送：中文內容用 quoted-printable 反而更長，也不必擔心 998 字元的行長上限。 */
export function buildMime(o) {
  const to = cleanEmail(o.to);
  if (!to) throw new Error('bad_recipient');
  const from = cleanEmail(o.from);
  if (!from) throw new Error('bad_sender');
  const boundary = 'sekai_' + (o.boundary || crypto.randomUUID().replace(/-/g, ''));
  const domain = from.slice(from.indexOf('@') + 1);
  const head = [
    `From: ${encodeWord(o.fromName || SENDER_NAME)} <${from}>`,
    `To: ${to}`,
    `Subject: ${encodeWord(o.subject || '（無標題）')}`,
    `Date: ${rfc2822Date(o.date || new Date())}`,
    `Message-ID: <${o.messageId || crypto.randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
  ];
  for (const [k, val] of Object.entries(o.headers || {})) {
    if (!/^[A-Za-z][A-Za-z0-9-]{0,60}$/.test(k)) continue;
    head.push(`${k}: ${clean(val)}`);
  }
  head.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
  const part = (type, body) => [
    `--${boundary}`,
    `Content-Type: ${type}; charset=UTF-8`,
    'Content-Transfer-Encoding: base64',
    '',
    b64Lines(String(body || '')),
  ].join('\r\n');
  return head.join('\r\n') + '\r\n\r\n' +
    part('text/plain', o.text) + '\r\n' + part('text/html', o.html) + '\r\n' + `--${boundary}--\r\n`;
}

/* ---------- 寄信方式 ---------- */

export const gmailReady = (env) => !!(env && env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN && cleanEmail(env.GMAIL_SENDER));
/* 優先順序：Gmail → Resend → 沒有（只在站內通知） */
export const mailTransport = (env) => gmailReady(env) ? 'gmail' : (env && env.RESEND_API_KEY) ? 'resend' : '';
export const dailyCap = (env, tr) => {
  const v = Math.floor(Number(env && env.MAIL_DAILY_CAP));
  return v > 0 ? v : (CAP[tr || mailTransport(env)] || 0);
};

/* ---------- 狀態（ops_state 表，跟資料管線檢查共用；這裡自己確保表存在） ---------- */

let _schema = null;
export function ensureMailSchema(db) {
  if (!_schema) {
    _schema = db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS ops_state (key TEXT PRIMARY KEY, val TEXT NOT NULL, t INTEGER NOT NULL)'),
      /* 每個人的 Email 通知設定。email 是「已驗證、會寄到」的地址；pending 是等驗證的新地址。
         off：不想收信的類別（逗號分隔）；since：開啟的時間，之前的事件不補寄；
         sends：最近寄出驗證信的時間（逗號分隔），用來限流。 */
      db.prepare(`CREATE TABLE IF NOT EXISTS mail_prefs (
        user_id TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '', verified_at INTEGER,
        pending TEXT NOT NULL DEFAULT '', pending_at INTEGER,
        enabled INTEGER NOT NULL DEFAULT 0, off TEXT NOT NULL DEFAULT '', since INTEGER,
        sends TEXT NOT NULL DEFAULT '', unsub_at INTEGER, updated_at INTEGER NOT NULL,
        opt_in TEXT NOT NULL DEFAULT '', weekly_at INTEGER)`),
    ]).then(async () => {
      /* 後來加的兩欄（舊表補上；已經有了會報 duplicate column，忽略）：
         opt_in：要本人勾選才寄的類別（客服回覆、每週摘要，逗號分隔）；weekly_at：上一次寄出每週摘要的時間 */
      for (const sql of ["ALTER TABLE mail_prefs ADD COLUMN opt_in TEXT NOT NULL DEFAULT ''", 'ALTER TABLE mail_prefs ADD COLUMN weekly_at INTEGER']) {
        try { await db.prepare(sql).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
      }
    }).catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetMailSchema() { _schema = null; _tok = null; }

async function stGet(db, key) {
  const r = await db.prepare('SELECT val FROM ops_state WHERE key = ?').bind(key).first();
  return r ? r.val : null;
}
async function stSet(db, key, val) {
  await db.prepare('INSERT INTO ops_state (key, val, t) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET val = excluded.val, t = excluded.t')
    .bind(key, String(val), nowS()).run();
}
async function loadState(db) {
  try { return JSON.parse(await stGet(db, 'mail:state') || '{}') || {}; } catch (e) { return {}; }
}
const saveState = (db, s) => stSet(db, 'mail:state', JSON.stringify(s));
/* 寄信服務在退避中（額度、5xx、金鑰失效）就回到期時間；每週摘要（weekly.js）也看這個，不另外撞牆 */
export async function mailBackoffUntil(db) { const st = await loadState(db); return st.until && st.until > nowS() ? st.until : 0; }
export { stGet as mailStateGet, stSet as mailStateSet, twDay, twDayStart };

export async function sentToday(db) {
  return Number(await stGet(db, 'mail:n:' + twDay())) || 0;
}
async function bumpSent(db) {
  await db.prepare(`INSERT INTO ops_state (key, val, t) VALUES (?, '1', ?)
    ON CONFLICT(key) DO UPDATE SET val = CAST(CAST(val AS INTEGER) + 1 AS TEXT), t = excluded.t`).bind('mail:n:' + twDay(), nowS()).run();
}

/* 每次真的呼叫寄信 API 之後記一筆：成功清掉連續失敗數；暫時性錯誤就退避（1、2、4…最多 60 分鐘），
   設定錯誤（金鑰失效、寄件網域沒驗證）直接停 30 分鐘 —— 再試幾次也一樣。 */
async function noteResult(db, tr, r) {
  const st = await loadState(db), t = nowS();
  st.transport = tr;
  if (r.ok) { st.fails = 0; st.until = 0; st.last_ok_at = t; }
  else {
    st.last_err = String(r.message || r.code || '').slice(0, 300);
    st.last_err_at = t;
    if (r.transient || r.config) {
      st.fails = (st.fails || 0) + 1;
      const wait = r.config ? 1800 : Math.max(Number(r.retryAfter) || 0, Math.min(3600, 60 * 2 ** Math.min(6, st.fails - 1)));
      st.until = t + wait;
    }
  }
  await saveState(db, st);
}

/* ---------- Gmail ---------- */

/* access token 一小時有效。先看記憶體（同一個 isolate），再看 D1（加密存放，跨 isolate 共用），
   都沒有或快過期才向 Google 換一張新的。 */
let _tok = null;
async function tokKey(env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('gmail-tok:v1:' + env.GMAIL_CLIENT_SECRET + ':' + env.GMAIL_REFRESH_TOKEN));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function tokFingerprint(env) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(env.GMAIL_CLIENT_ID + ':' + env.GMAIL_REFRESH_TOKEN));
  return bytesToB64(new Uint8Array(h)).slice(0, 12);
}

export async function gmailAccessToken(env, force) {
  const fp = await tokFingerprint(env), t = nowS();
  if (!force && _tok && _tok.fp === fp && _tok.exp - 60 > t) return { ok: true, token: _tok.token };
  const db = env.DB;
  if (!force && db) {
    try {
      await ensureMailSchema(db);
      const row = JSON.parse(await stGet(db, 'mail:gtok') || 'null');
      if (row && row.fp === fp && row.exp - 60 > t) {
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(atob(row.iv), c => c.charCodeAt(0)) }, await tokKey(env),
          Uint8Array.from(atob(row.ct), c => c.charCodeAt(0)));
        _tok = { fp, exp: row.exp, token: new TextDecoder().decode(pt) };
        return { ok: true, token: _tok.token };
      }
    } catch (e) { /* 讀不到或解不開就重新換一張 */ }
  }
  let res, data = null;
  try {
    res = await fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET,
        refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token',
      }).toString(),
      signal: AbortSignal.timeout(SEND_MS),
    });
    try { data = await res.json(); } catch (e) { data = null; }
  } catch (e) {
    return { ok: false, code: 'network_error', message: `Google token 連線失敗: ${(e && e.message) || e}`, transient: true };
  }
  if (!res.ok || !data || !data.access_token) {
    const code = (data && data.error) || `http_${res.status}`;
    /* invalid_grant：refresh token 失效（被撤銷、改了密碼，或 OAuth 同意畫面還在「測試」狀態 7 天就過期）。
       invalid_client：client id／secret 錯。這兩種都要站主重新設定，不是等一下就會好。 */
    /* 2xx 但內容讀不出來（讀到一半逾時、不是 JSON）不是設定錯誤，別因此停寄 30 分鐘 */
    const transient = res.status === 429 || res.status >= 500 || res.ok;
    return { ok: false, status: res.status, code, transient, config: !transient,
      message: `Google token ${res.status} ${code}: ${String((data && data.error_description) || '').slice(0, 200)}`.trim() };
  }
  const exp = t + Math.max(60, Number(data.expires_in) || 3600);
  _tok = { fp, exp, token: data.access_token };
  if (db) {
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokKey(env), enc.encode(data.access_token));
      await stSet(db, 'mail:gtok', JSON.stringify({ fp, exp, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) }));
    } catch (e) { /* 只是快取，存不進去也照寄 */ }
  }
  return { ok: true, token: data.access_token };
}

async function sendViaGmail(env, o, to) {
  let raw;
  try {
    raw = b64url(buildMime({ from: env.GMAIL_SENDER, fromName: SENDER_NAME, to, subject: o.subject, text: o.text, html: o.html, headers: o.headers }));
  } catch (e) {
    return { ok: false, status: 0, code: String(e.message || e), message: '郵件內容組不起來：' + (e.message || e), transient: false };
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    const tk = await gmailAccessToken(env, attempt > 0);
    if (!tk.ok) return tk;
    let res, data = null, txt = '';
    try {
      res = await fetch(GMAIL_SEND, {
        method: 'POST',
        headers: { authorization: `Bearer ${tk.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ raw }),
        signal: AbortSignal.timeout(SEND_MS),
      });
      txt = await res.text();
      try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
    } catch (e) {
      return { ok: false, status: 0, code: 'network_error', message: `Gmail 連線失敗: ${(e && e.message) || e}`, transient: true };
    }
    if (res.ok) return { ok: true, status: res.status, id: (data && data.id) || '' };
    /* 401：token 剛好過期或被撤銷，換一張再試一次 */
    if (res.status === 401 && attempt === 0) { _tok = null; continue; }
    const err = (data && data.error) || {};
    const reason = (Array.isArray(err.errors) && err.errors[0] && err.errors[0].reason) || err.status || `http_${res.status}`;
    /* 403 的 dailyLimitExceeded／userRateLimitExceeded／rateLimitExceeded 是額度，晚點再寄；
       其他 403（insufficientPermissions：refresh token 沒有 gmail.send 範圍）是設定問題。 */
    const quota = res.status === 429 || /RateLimit|LimitExceeded|quota/i.test(reason);
    const transient = quota || res.status >= 500;
    return {
      ok: false, status: res.status, code: reason, quota,
      transient, config: !transient && (res.status === 401 || res.status === 403),
      message: `Gmail ${res.status} ${reason}: ${String(err.message || txt || '').slice(0, 200)}`,
      retryAfter: Number(res.headers.get('retry-after')) || 0,
    };
  }
  return { ok: false, status: 401, code: 'unauthorized', message: 'Gmail 401：換了新的 token 仍被拒絕', transient: false, config: true };
}

/* ---------- Resend ---------- */

async function sendViaResend(env, o, to) {
  const payload = {
    from: (env && env.MAIL_FROM) || DEFAULT_FROM,
    to: [to],
    subject: clean(o.subject).slice(0, 200) || '（無標題）',
    html: o.html,
    text: o.text,
  };
  if (o.headers) payload.headers = o.headers;
  const headers = { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' };
  /* 用事件 id 當冪等鍵：萬一寄成功了但後面標記失敗，下一輪重送時 Resend 會直接回上次的結果。 */
  if (o.idempotencyKey) headers['Idempotency-Key'] = String(o.idempotencyKey).slice(0, 256);

  let res, raw;
  try {
    res = await fetch(RESEND_API, { method: 'POST', headers, body: JSON.stringify(payload), signal: AbortSignal.timeout(SEND_MS) });
    raw = await res.text();
  } catch (e) {
    return { ok: false, status: 0, code: 'network_error', message: `連線失敗: ${(e && e.message) || e}`, transient: true };
  }
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (e) { /* 非 JSON 就用原始字串 */ }
  if (res.ok) return { ok: true, status: res.status, id: (data && data.id) || '' };
  const code = (data && (data.name || data.code)) || `http_${res.status}`;
  const detail = (data && data.message) || (raw || '').slice(0, 300) || res.statusText;
  const transient = res.status === 429 || res.status >= 500;
  return {
    ok: false, status: res.status, code,
    message: `Resend ${res.status} ${code}: ${detail}`,
    transient, config: res.status === 401 || res.status === 403,
    quota: res.status === 429 && /quota/.test(code),
    retryAfter: Number(res.headers.get('retry-after') || res.headers.get('ratelimit-reset')) || 0,
  };
}

/**
 * 寄一封信。不丟例外，一律回結果物件：
 *   { ok:true, id, transport }
 *   { ok:false, status, code, message, transient, config, quota, retryAfter, transport }
 * transient＝這次不算數、晚點再寄（429／5xx／連線失敗）；config＝站方設定有問題（金鑰失效…）；
 * 兩者皆否＝這一封本身寄不出去（地址無效…）。
 */
export async function sendMail(env, opts) {
  const o = opts || {};
  const to = cleanEmail(Array.isArray(o.to) ? o.to[0] : o.to);
  if (!to) return { ok: false, status: 0, code: 'no_recipient', message: '沒有收件人或地址格式不對', transient: false };
  const tr = mailTransport(env);
  if (!tr) return { ok: false, status: 0, code: 'not_configured', message: '站方沒有設定寄信服務（Gmail 或 Resend）', transient: false, config: true };
  const r = tr === 'gmail' ? await sendViaGmail(env, o, to) : await sendViaResend(env, o, to);
  r.transport = tr;
  if (env && env.DB && !o.noCount) {
    try {
      await ensureMailSchema(env.DB);
      if (r.ok) await bumpSent(env.DB);
      await noteResult(env.DB, tr, r);
    } catch (e) { /* 記錄失敗不影響寄信結果 */ }
  }
  return r;
}

/* ---------- 退訂與驗證連結的簽章 ----------
   用 SESSION_SECRET 推出另一把專用金鑰（不跟登入 session 共用），內容是 base64url(JSON).HMAC。
   p：用途（u＝退訂、v＝驗證信箱），u：使用者 id，m：信箱，e：過期時間（秒；退訂連結不過期）。 */
const mailSecret = (env) => (env && env.SESSION_SECRET) ? 'mail-link:v1:' + env.SESSION_SECRET : '';
async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesToB64(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function signMailToken(env, obj) {
  const sec = mailSecret(env);
  if (!sec) throw new Error('no_session_secret');
  const p = b64url(JSON.stringify(obj));
  return p + '.' + await hmac(sec, p);
}
export async function verifyMailToken(env, tok, purpose) {
  const sec = mailSecret(env);
  const s = String(tok || '');
  if (!sec || s.length > 2000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(s)) return null;
  const [p, sig] = s.split('.');
  const want = await hmac(sec, p);
  if (want.length !== sig.length) return null;
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (d) return null;
  let obj;
  try {
    const b = p.replace(/-/g, '+').replace(/_/g, '/');
    obj = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b + '='.repeat((4 - b.length % 4) % 4)), c => c.charCodeAt(0))));
  } catch (e) { return null; }
  if (!obj || obj.p !== purpose || typeof obj.u !== 'string') return null;
  if (obj.e && obj.e < nowS()) return null;
  return obj;
}
export async function unsubUrl(env, userId) {
  return `${workerBase(env)}/mail/unsub?t=${await signMailToken(env, { p: 'u', u: userId })}`;
}

/* ---------- 信件版型 ---------- */

/* 字型名稱用單引號：這串會放進 style="…" 屬性裡，雙引號會把屬性提早截斷（之後的 font-size、color 全部失效）。 */
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif";

/* 共用外框。深色模式的兩層保險：
   1. 每個容器都同時寫死 background-color 與 color。Gmail 那類會自行反轉配色的客戶端是整組一起翻，
      只寫其中一個才會出現「淺底淺字」。
   2. 另外附一段 prefers-color-scheme 的 @media（Apple Mail／iOS Mail 吃這套）。整段被丟掉時，
      inline style 本身就已經是可讀的配色。
   o：{ title, greet, meta, paras:[字串], button:{href,label}, footer:[HTML 片段（已跳脫）] } */
export function layout(o) {
  const para = (o.paras || []).filter(Boolean)
    .map(p => `<p style="margin:0 0 12px;">${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(o.title)}</title>
<style>
@media (prefers-color-scheme: dark) {
  .pg { background-color:#16130f !important; }
  .cd { background-color:#201c17 !important; border-color:#35302a !important; }
  .ink { color:#e8e2d6 !important; }
  .mut { color:#a09789 !important; }
  .rule { background-color:#35302a !important; }
  .btn { background-color:#d8cdb6 !important; color:#24201a !important; }
}
</style>
</head>
<body class="pg" style="margin:0;padding:0;background-color:#f2eee4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="pg" style="background-color:#f2eee4;">
<tr><td align="center" style="padding:24px 12px;">

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="cd" style="max-width:560px;background-color:#fffdf7;border:1px solid #e2d9c7;border-radius:4px;">
  <tr><td class="mut" style="padding:20px 24px 12px;font-family:${FONT};font-size:11px;letter-spacing:.16em;color:#8a8071;">PROJECT SEKAI 資源中心</td></tr>
  <tr><td style="padding:0 24px;"><div class="rule" style="height:1px;line-height:1px;font-size:0;background-color:#e8dfcd;">&nbsp;</div></td></tr>
  ${o.greet ? `<tr><td class="mut" style="padding:18px 24px 0;font-family:${FONT};font-size:14px;line-height:1.6;color:#857a68;">${esc(o.greet)}</td></tr>` : ''}
  <tr><td class="ink" style="padding:${o.greet ? '8px' : '20px'} 24px 0;font-family:${FONT};font-size:19px;line-height:1.5;font-weight:700;color:#2b2721;">${esc(o.title)}</td></tr>
  ${o.meta ? `<tr><td class="mut" style="padding:6px 24px 0;font-family:${FONT};font-size:12px;line-height:1.6;color:#857a68;">${esc(o.meta)}</td></tr>` : ''}
  ${para ? `<tr><td class="ink" style="padding:16px 24px 0;font-family:${FONT};font-size:15px;line-height:1.8;color:#3a342b;">${para}</td></tr>` : ''}
  ${o.button ? `<tr><td style="padding:20px 24px 24px;">
    <a class="btn" href="${esc(o.button.href)}" style="display:inline-block;padding:11px 20px;background-color:#433c30;color:#fdfaf2;text-decoration:none;border-radius:3px;font-family:${FONT};font-size:14px;line-height:1;">${esc(o.button.label)}</a>
  </td></tr>` : '<tr><td style="padding:0 0 20px;"></td></tr>'}
</table>

<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
  <tr><td class="mut" style="padding:16px 8px 0;font-family:${FONT};font-size:12px;line-height:1.8;color:#8a8071;">
    ${(o.footer || []).join('<br>')}
  </td></tr>
</table>

</td></tr>
</table>
</body>
</html>`;
}
export const flink = (href, label) => `<a class="mut" href="${esc(href)}" style="color:#8a8071;text-decoration:underline;">${esc(label)}</a>`;

/* 通知分類（使用者可以逐類關掉 Email）。team 目前沒有資料來源，但留著讓設定跟訂閱種類一致。 */
export const MAIL_CATS = {
  border: '榜線', player: '玩家動態', team: '車隊房間', schedule: '活動與卡池排程',
  task: '排程提醒', ops: '資料管線警報', support: '客服回覆', weekly: '每週摘要',
};
/* 要本人另外勾選才寄的類別（預設不寄）：客服回覆會把回覆內容寄出去、每週摘要是固定寄的信，
   都不該因為「開了 Email 通知」就自動開始寄。勾選存在 mail_prefs.opt_in。 */
export const MAIL_OPTIN = { support: '客服回覆', weekly: '每週摘要' };
export const optInList = (m) => String((m && m.opt_in) || '').split(',').filter(k => MAIL_OPTIN[k]);
/* 客服留言的作者有沒有同意「有人回覆時寄 Email」：開了 Email、信箱驗證過、勾了客服回覆 */
export async function supportMailOk(db, userId) {
  try {
    await ensureMailSchema(db);
    const m = await db.prepare('SELECT enabled, email, verified_at, opt_in FROM mail_prefs WHERE user_id = ?').bind(userId).first();
    return !!(m && m.enabled && m.email && m.verified_at && optInList(m).includes('support'));
  } catch (e) { return false; }
}
export function catOf(ev) {
  const w = String((ev && ev.watch_id) || '');
  if (w.startsWith('task:')) return 'task';
  if (w.startsWith('qa:')) return 'support';
  if (w === 'pipeline') return 'ops';
  const k = ev && ev.w_kind;
  return MAIL_CATS[k] ? k : 'other';
}

/**
 * 把一筆 event 算成信件內容。env 只是為了拿網址；opts.unsub 是一鍵退訂的網址（有就放進頁尾）。
 */
export function renderEvent(ev, user, env, opts) {
  const base = siteBase(env);
  const home = `${base}/app.html?page=notices`;
  const manage = `${base}/app.html?page=account#ac-mail`;
  const unsub = opts && opts.unsub;

  const title = clean(ev && ev.title) || '偵測通知';
  const who = clean((user && user.name) || (ev && ev.user_name) || '');
  const when = fmtTaipei(ev && ev.created_at);
  const body = String((ev && ev.body) || '').trim();
  const cat = MAIL_CATS[catOf(ev)];
  const wname = clean(ev && ev.w_name);
  const why = wname ? `你訂閱了「${wname}」${cat ? `（${cat}）` : ''}，並在 SEKAI 資源中心開啟了 Email 通知。`
    : `你在 SEKAI 資源中心開啟了 Email 通知${cat ? `（${cat}）` : ''}。`;

  const subject = `[SEKAI 資源中心] ${title}`.slice(0, 120);

  const text = [
    who ? `${who} 你好，` : '',
    '',
    title,
    when ? `觸發時間 ${when}（台灣時間）` : '',
    '',
    body,
    '',
    `打開資源中心看通知：${home}`,
    '',
    '--',
    `為什麼會收到這封信：${why}`,
    `調整提醒設定：${manage}`,
    unsub ? `不想再收到 Email 通知（一鍵取消，不必登入）：${unsub}` : '',
  ].join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';

  const html = layout({
    title, greet: who ? `${who} 你好，` : '', meta: when ? `觸發時間 ${when}（台灣時間）` : '',
    paras: body ? body.split(/\n{2,}/) : [],
    button: { href: home, label: '打開資源中心' },
    footer: [
      esc(why),
      flink(manage, '調整提醒設定') + (unsub ? '　·　' + flink(unsub, '不再收到 Email 通知') : ''),
    ],
  });
  return { subject, html, text };
}

/* 驗證信 */
export function renderVerify(env, link, email, name) {
  const who = clean(name);
  const subject = '[SEKAI 資源中心] 請確認你的通知信箱';
  const text = [
    who ? `${who} 你好，` : '',
    '',
    `有人（應該是你）在 SEKAI 資源中心把 ${email} 設為接收通知的信箱。`,
    '點下面的連結確認，24 小時內有效：',
    link,
    '',
    '如果不是你本人操作，不必理會這封信，這個信箱不會收到任何通知。',
  ].join('\n').trim() + '\n';
  const html = layout({
    title: '請確認你的通知信箱', greet: who ? `${who} 你好，` : '',
    paras: [`有人（應該是你）在 SEKAI 資源中心把 ${email} 設為接收通知的信箱。按下面的按鈕確認，24 小時內有效。`,
      '如果不是你本人操作，不必理會這封信，這個信箱不會收到任何通知。'],
    button: { href: link, label: '確認這個信箱' },
    footer: [esc('這封信是因為有人在 SEKAI 資源中心輸入了這個信箱。沒有確認就不會再寄。')],
  });
  return { subject, html, text };
}

/* 測試信（後台「寄測試信給我」） */
export function renderTest(env, tr, unsub) {
  const when = fmtTaipei(nowS());
  const manage = `${siteBase(env)}/app.html?page=account#ac-mail`;
  const subject = '[SEKAI 資源中心] 測試信';
  const text = `這是一封測試信，寄送方式：${tr === 'gmail' ? 'Gmail API' : 'Resend'}，時間 ${when}（台灣時間）。\n收得到就代表寄信設定正常。\n\n調整提醒設定：${manage}\n` + (unsub ? `不再收到 Email 通知：${unsub}\n` : '');
  const html = layout({
    title: '測試信', meta: `${when}（台灣時間）`,
    paras: [`寄送方式：${tr === 'gmail' ? 'Gmail API' : 'Resend'}。收得到就代表寄信設定正常。`],
    button: { href: manage, label: '打開通知設定' },
    footer: [esc('這封信是管理員在後台按「寄測試信給我」寄出的。'), unsub ? flink(unsub, '不再收到 Email 通知') : ''].filter(Boolean),
  });
  return { subject, html, text };
}

/* ---------- 佇列 ---------- */

const markSkip = (db, sql, ...a) => db.prepare(sql).bind(...a).run();

/**
 * 把 events 表裡還沒寄出的通知寄掉。給 cron 呼叫。
 * 回 { sent, failed, skipped, stopped }；stopped 是提早收工的原因（沒有就是 null）。
 */
export async function flushMail(env) {
  const db = env.DB;
  const tr = mailTransport(env);
  if (!tr) return { sent: 0, failed: 0, skipped: 0, stopped: 'not_configured' };
  await ensureMailSchema(db);
  const t = nowS();
  const st = await loadState(db);
  if (st.until && st.until > t) return { sent: 0, failed: 0, skipped: 0, stopped: 'backoff' };
  const left = dailyCap(env, tr) - await sentToday(db);
  if (left <= 0) return { sent: 0, failed: 0, skipped: 0, stopped: 'daily_cap' };

  /* 先整批標掉不該寄的：太舊的、以及收件人沒開 Email／沒有驗證過的信箱／開啟之前的事件。
     兩條 UPDATE 都只碰 mailed_at IS NULL 的列（有 idx_events_pending 索引）。 */
  let skipped = 0;
  const r1 = await markSkip(db, `UPDATE events SET mailed_at = ?, mail_error = 'skip:stale'
    WHERE mailed_at IS NULL AND no_mail = 0 AND created_at < ?`, t, t - STALE_S);
  const r2 = await markSkip(db, `UPDATE events SET mailed_at = ?, mail_error = 'skip:off'
    WHERE mailed_at IS NULL AND no_mail = 0 AND NOT EXISTS (
      SELECT 1 FROM mail_prefs m WHERE m.user_id = events.user_id AND m.enabled = 1 AND m.email <> ''
        AND m.verified_at IS NOT NULL AND events.created_at >= COALESCE(m.since, 0))`, t);
  skipped += ((r1 && r1.meta && r1.meta.changes) || 0) + ((r2 && r2.meta && r2.meta.changes) || 0);

  const rows = (await db.prepare(`SELECT e.id, e.watch_id, e.user_id, e.title, e.body, e.created_at,
      m.email AS m_email, m.off AS m_off, m.opt_in AS m_opt, u.name AS user_name, w.kind AS w_kind, w.name AS w_name
    FROM events e JOIN mail_prefs m ON m.user_id = e.user_id JOIN users u ON u.id = e.user_id
    LEFT JOIN watches w ON w.id = e.watch_id
    WHERE e.mailed_at IS NULL AND e.no_mail = 0 ORDER BY e.created_at LIMIT ?`).bind(Math.min(BATCH, left)).all()).results || [];

  /* 每人今天已經寄了幾封（只算真的寄出的：mail_error IS NULL） */
  const users = [...new Set(rows.map(r => r.user_id))];
  const perUser = {};
  if (users.length) {
    const q = await db.prepare(`SELECT user_id, COUNT(*) AS n FROM events WHERE mailed_at >= ? AND mail_error IS NULL
      AND user_id IN (${users.map(() => '?').join(',')}) GROUP BY user_id`).bind(twDayStart(t), ...users).all();
    for (const r of (q.results || [])) perUser[r.user_id] = Number(r.n) || 0;
  }

  let sent = 0, failed = 0, stopped = null;
  for (const ev of rows) {
    const off = String(ev.m_off || '').split(',');
    const cat = catOf(ev);
    if (MAIL_OPTIN[cat] && !optInList({ opt_in: ev.m_opt }).includes(cat)) {
      await markSkip(db, "UPDATE events SET mailed_at = ?, mail_error = 'skip:optin' WHERE id = ? AND mailed_at IS NULL", t, ev.id);
      skipped++; continue;
    }
    if (off.includes(cat)) {
      await markSkip(db, "UPDATE events SET mailed_at = ?, mail_error = 'skip:cat' WHERE id = ? AND mailed_at IS NULL", t, ev.id);
      skipped++; continue;
    }
    if ((perUser[ev.user_id] || 0) >= USER_CAP) {
      await markSkip(db, "UPDATE events SET mailed_at = ?, mail_error = 'skip:user_cap' WHERE id = ? AND mailed_at IS NULL", t, ev.id);
      skipped++; continue;
    }
    /* 認領：只有還沒被認領的列會更新成功。兩輪 cron 重疊時，同一筆只會有一輪寄出。 */
    const claim = await db.prepare("UPDATE events SET mailed_at = ?, mail_error = 'sending' WHERE id = ? AND mailed_at IS NULL").bind(t, ev.id).run();
    if (claim && claim.meta && claim.meta.changes === 0) continue;

    let unsub = '';
    try { unsub = await unsubUrl(env, ev.user_id); } catch (e) { unsub = ''; }
    const mail = renderEvent(ev, { name: ev.user_name }, env, { unsub });
    const headers = unsub ? { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
    /* 逐封 await，不用 Promise.all：才有辦法在額度用完的那一封當下就收手。 */
    const r = await sendMail(env, { to: ev.m_email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: ev.id, headers });

    if (r.ok) {
      await db.prepare('UPDATE events SET mail_error = NULL WHERE id = ?').bind(ev.id).run();
      perUser[ev.user_id] = (perUser[ev.user_id] || 0) + 1;
      sent++;
      continue;
    }
    if (r.transient || r.config) {
      /* 額度、5xx、金鑰失效：這一筆放回佇列，整輪收手（sendMail 已經記好退避時間）。 */
      await db.prepare('UPDATE events SET mailed_at = NULL, mail_error = NULL WHERE id = ?').bind(ev.id).run();
      stopped = r.code || 'error';
      break;
    }
    /* 這一封本身寄不出去（地址被拒…）：理由寫進 mail_error，不再重寄，免得卡住後面的通知。 */
    await db.prepare('UPDATE events SET mail_error = ? WHERE id = ?').bind(String(r.message || r.code).slice(0, 500), ev.id).run();
    failed++;
  }
  return { sent, failed, skipped, stopped };
}

/* ---------- 後台狀態 ---------- */

export async function mailStatus(env) {
  const tr = mailTransport(env);
  const out = {
    transport: tr || 'none',
    gmail: gmailReady(env), resend: !!(env && env.RESEND_API_KEY),
    /* 只有 Gmail 的一部分設定時，明講缺哪幾個（名稱，不是值） */
    gmail_missing: ['GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER']
      .filter(k => !(env && (k === 'GMAIL_SENDER' ? cleanEmail(env[k]) : env[k]))),
    sender: tr === 'gmail' ? maskEmail(cleanEmail(env.GMAIL_SENDER)) : tr === 'resend' ? String(env.MAIL_FROM || DEFAULT_FROM).replace(/^.*<|>.*$/g, '') : '',
    daily_cap: tr ? dailyCap(env, tr) : 0,
    sent_today: 0, last_ok_at: null, last_err: '', last_err_at: null, backoff_until: null, users_on: 0,
  };
  if (out.gmail_missing.length === 4) out.gmail_missing = [];
  if (!env || !env.DB) return out;
  /* 唯讀：給後台儀表板用，不建表（表還沒建就回預設值） */
  try {
    const st = await loadState(env.DB);
    out.sent_today = await sentToday(env.DB);
    out.last_ok_at = st.last_ok_at || null;
    out.last_err = st.last_err || '';
    out.last_err_at = st.last_err_at || null;
    out.backoff_until = st.until && st.until > nowS() ? st.until : null;
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM mail_prefs WHERE enabled = 1 AND email <> '' AND verified_at IS NOT NULL").first();
    out.users_on = Number(r && r.n) || 0;
  } catch (e) { /* 表還沒建好就回預設值 */ }
  return out;
}
