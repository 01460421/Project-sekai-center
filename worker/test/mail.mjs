/* Email 通知（mail.js、mailprefs.js）的回歸測試。D1 用 node:sqlite 模擬，Google／Gmail／Resend 用假 fetch。
   用法：node worker/test/mail.mjs   任何一項失敗就 exit 1。
   重點：寄信方式的優先順序、RFC 2822／base64url、中文標題的 encoded-word、token 快取、驗證與退訂的簽章、
   不重寄（認領）、開啟前的舊事件不補寄、額度與退避、HTML 跳脫。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {
  mailTransport, sendMail, buildMime, encodeWord, b64url, cleanEmail, flushMail, renderEvent, mailStatus,
  signMailToken, verifyMailToken, gmailAccessToken, _resetMailSchema, ensureMailSchema, catOf,
} from '../src/mail.js';
import { handleMailPublic } from '../src/mailprefs.js';
import { handleApi } from '../src/api.js';
import { health } from '../src/dashboard.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };

/* ---------- 假 D1 ---------- */
const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
let sq;
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const fresh = () => { sq = new DatabaseSync(':memory:'); sq.exec(SCHEMA); _resetMailSchema(); };
const now = () => Math.floor(Date.now() / 1000);

/* ---------- 假 fetch ---------- */
let calls = [], script = {};
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, init = {}) => {
  const url = String(u);
  calls.push({ url, init });
  const h = script[url.startsWith('https://oauth2') ? 'token' : url.includes('gmail') ? 'gmail' : url.includes('resend') ? 'resend' : 'other'];
  if (!h) throw new Error('unexpected fetch ' + url);
  const r = h(url, init);
  return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body || {}), { status: r.status || 200, headers: r.headers || {} });
};
const tokenOk = () => ({ body: { access_token: 'ya29.tok-' + calls.filter(c => c.url.startsWith('https://oauth2')).length, expires_in: 3599 } });
const decodeRaw = init => Buffer.from(JSON.parse(init.body).raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

const GM = { GMAIL_CLIENT_ID: 'cid.apps.googleusercontent.com', GMAIL_CLIENT_SECRET: 'GOCSPX-secret', GMAIL_REFRESH_TOKEN: '1//refresh', GMAIL_SENDER: 'sekai.notify@gmail.com' };
const baseEnv = () => ({ DB, SESSION_SECRET: 'unit-secret', SITE_BASE: 'https://project-sekai-center.com', OAUTH_BASE: 'https://games.test' });

/* ===== 1. 寄信方式的優先順序 ===== */
ok(mailTransport({}) === '', '什麼都沒設：沒有寄信方式');
ok(mailTransport({ RESEND_API_KEY: 're_x' }) === 'resend', '只有 Resend：用 Resend');
ok(mailTransport({ ...GM, RESEND_API_KEY: 're_x' }) === 'gmail', 'Gmail 與 Resend 都有：Gmail 優先');
ok(mailTransport({ ...GM, GMAIL_REFRESH_TOKEN: '', RESEND_API_KEY: 're_x' }) === 'resend', 'Gmail 少一項：退回 Resend');
ok(mailTransport({ ...GM, GMAIL_SENDER: 'not-an-email' }) === '', '寄件地址不合格：不算設定好');
{
  const r = await sendMail({}, { to: 'a@example.com', subject: 's', text: 't', html: 'h' });
  ok(!r.ok && r.code === 'not_configured', '沒設定：sendMail 回 not_configured，不丟例外', r);
}

/* ===== 2. 信箱格式 ===== */
ok(cleanEmail(' Foo.Bar+x@Example.COM ') === 'foo.bar+x@example.com', '正規化：去空白、轉小寫');
for (const bad of ['', 'a', 'a@b', 'a@@b.com', 'a b@c.com', 'a@b.c', '.a@b.com', 'a..b@c.com', 'a@b.com\r\nBcc: x@y.com', '"q"@b.com', 'a@-b.com', 'x'.repeat(65) + '@b.com', 'a@[1.2.3.4]'])
  ok(cleanEmail(bad) === '', '拒絕不合格地址：' + JSON.stringify(bad));

/* ===== 3. MIME 與編碼 ===== */
ok(encodeWord('Hello') === 'Hello', '純 ASCII 標題不編碼');
{
  const s = '[SEKAI 資源中心] T1000 榜線突破 3,000,000！第 184 期「流星のように」活動通知';
  const w = encodeWord(s);
  const words = w.split('\r\n ');
  ok(words.length > 1 && words.every(x => /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/.test(x) && x.length <= 75), '中文標題：每段都是 ≤75 字元的 encoded-word', words);
  const back = words.map(x => Buffer.from(x.slice(10, -2), 'base64')).reduce((a, b) => Buffer.concat([a, b]));
  ok(back.toString('utf8') === s, 'encoded-word 解回原文（沒有把 UTF-8 字元切半）');
  ok(words.every(x => Buffer.from(x.slice(10, -2), 'base64').toString('utf8').indexOf('�') < 0), '每一段單獨解碼都是完整字元');
}
ok(b64url('測試?>~') === Buffer.from('測試?>~').toString('base64url'), 'base64url 與 Node 的實作一致（UTF-8、無 padding）');
{
  const raw = buildMime({ from: 'sekai.notify@gmail.com', fromName: 'SEKAI 資源中心', to: 'a@example.com', subject: '通知\r\nBcc: evil@x.com',
    text: '純文字 第一行', html: '<p>HTML</p>', headers: { 'List-Unsubscribe': '<https://games.test/mail/unsub?t=abc>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click', 'Bad Header': 'x' },
    boundary: 'B1', messageId: 'mid', date: new Date(Date.UTC(2026, 11, 8, 3, 4, 5)) });
  const [head, ...rest] = raw.split('\r\n\r\n');
  ok(!/[^\r]\n/.test(raw), '行尾一律 CRLF');
  ok(/^From: =\?UTF-8\?B\?[^?]+\?= <sekai\.notify@gmail\.com>$/m.test(head), 'From 帶編碼後的顯示名稱「SEKAI 資源中心」', head);
  const fromName = Buffer.from(/^From: =\?UTF-8\?B\?([^?]+)\?=/m.exec(head)[1], 'base64').toString('utf8');
  ok(fromName === 'SEKAI 資源中心', '顯示名稱解回來是「SEKAI 資源中心」');
  ok(/^To: a@example\.com$/m.test(head) && /^Date: Tue, 08 Dec 2026 03:04:05 \+0000$/m.test(head) && /^Message-ID: <mid@gmail\.com>$/m.test(head), 'To／Date／Message-ID', head);
  ok(!/^Bcc:/mi.test(head) && /^Subject: =\?UTF-8\?B\?/m.test(head), '標題裡的換行被清掉、沒有注入 Bcc 標頭', head);
  ok(/^List-Unsubscribe: <https:\/\/games\.test\/mail\/unsub\?t=abc>$/m.test(head) && /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m.test(head), 'List-Unsubscribe 與 One-Click 標頭');
  ok(!/Bad Header/.test(head), '不合格的標頭名稱被略過');
  ok(/^Content-Type: multipart\/alternative; boundary="sekai_B1"$/m.test(head) && /^MIME-Version: 1\.0$/m.test(head), 'multipart/alternative');
  const body = rest.join('\r\n\r\n');
  ok(body.indexOf('Content-Type: text/plain; charset=UTF-8') < body.indexOf('Content-Type: text/html; charset=UTF-8') && body.trimEnd().endsWith('--sekai_B1--'), '先純文字後 HTML、結尾 boundary');
  const parts = body.split('--sekai_B1').slice(1, 3).map(p => Buffer.from(p.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString('utf8'));
  ok(parts[0] === '純文字 第一行' && parts[1] === '<p>HTML</p>', '兩個 part 的 base64 解回原文', parts);
  ok(raw.split('\r\n').every(l => l.length <= 998), '每行不超過 998 字元');
}

/* ===== 4. Gmail：token 換發、快取、送出 ===== */
fresh();
{
  calls = [];
  script = { token: tokenOk, gmail: () => ({ body: { id: 'gm-1' } }) };
  const env = { ...baseEnv(), ...GM, RESEND_API_KEY: 're_should_not_be_used' };
  const r = await sendMail(env, { to: 'fan@example.com', subject: '測試', text: '內文', html: '<b>內文</b>' });
  ok(r.ok && r.transport === 'gmail' && r.id === 'gm-1', 'Gmail 寄出成功', r);
  const tk = calls.find(c => c.url.startsWith('https://oauth2.googleapis.com/token'));
  const form = new URLSearchParams(tk.init.body);
  ok(tk && tk.init.method === 'POST' && form.get('grant_type') === 'refresh_token' && form.get('refresh_token') === '1//refresh' && form.get('client_id') === GM.GMAIL_CLIENT_ID,
    '用 refresh token 向 oauth2.googleapis.com/token 換 access token');
  const send = calls.find(c => c.url === 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send');
  ok(send && send.init.headers.authorization === 'Bearer ya29.tok-1', '送信帶 Bearer access token');
  ok(/^[A-Za-z0-9_-]+$/.test(JSON.parse(send.init.body).raw), 'raw 是 base64url（沒有 + / =）');
  const mime = decodeRaw(send.init);
  ok(/^To: fan@example\.com$/m.test(mime) && /^From: .+<sekai\.notify@gmail\.com>$/m.test(mime), 'raw 解回來是完整的郵件', mime.slice(0, 300));
  ok(!calls.some(c => c.url.includes('resend')), 'Gmail 設好時不會碰 Resend');

  calls = [];
  await sendMail(env, { to: 'fan@example.com', subject: 'b', text: 'b', html: 'b' });
  ok(calls.filter(c => c.url.startsWith('https://oauth2')).length === 0, '第二封沿用記憶體裡的 access token');

  // 換一個 isolate（清掉記憶體）：從 D1 讀回加密存放的 token
  _resetMailSchema(); calls = [];
  await sendMail(env, { to: 'fan@example.com', subject: 'c', text: 'c', html: 'c' });
  ok(calls.filter(c => c.url.startsWith('https://oauth2')).length === 0, '新 isolate：從 D1 讀回快取的 token，不再換發');
  const stored = sq.prepare("SELECT val FROM ops_state WHERE key = 'mail:gtok'").get();
  ok(stored && !stored.val.includes('ya29.'), 'D1 裡的 token 是加密的（看不到原文）');

  // 401：換一張新的再試一次
  _resetMailSchema(); calls = [];
  let n = 0;
  script.gmail = () => (++n === 1 ? { status: 401, body: { error: { code: 401, message: 'Invalid Credentials', status: 'UNAUTHENTICATED' } } } : { body: { id: 'gm-2' } });
  const r2 = await sendMail(env, { to: 'fan@example.com', subject: 'd', text: 'd', html: 'd' });
  ok(r2.ok && calls.filter(c => c.url.startsWith('https://oauth2')).length === 1, '401：強制換發一次 token 後重送成功', r2);

  // 429／5xx：暫時性；400：這封本身有問題；invalid_grant：設定錯誤
  script.gmail = () => ({ status: 429, body: { error: { code: 429, message: 'User-rate limit exceeded', errors: [{ reason: 'rateLimitExceeded' }] } }, headers: { 'retry-after': '120' } });
  const r3 = await sendMail(env, { to: 'fan@example.com', subject: 'e', text: 'e', html: 'e' });
  ok(!r3.ok && r3.transient && r3.quota && r3.retryAfter === 120, '429：暫時性、算額度、帶 retry-after', r3);
  script.gmail = () => ({ status: 403, body: { error: { code: 403, message: 'Daily limit', errors: [{ reason: 'dailyLimitExceeded' }] } } });
  const r3b = await sendMail(env, { to: 'fan@example.com', subject: 'e', text: 'e', html: 'e' });
  ok(!r3b.ok && r3b.transient && !r3b.config, '403 dailyLimitExceeded：當作額度（晚點再寄）', r3b);
  script.gmail = () => ({ status: 503, body: 'backend error' });
  ok((await sendMail(env, { to: 'fan@example.com', subject: 'e', text: 'e', html: 'e' })).transient, '503：暫時性');
  script.gmail = () => ({ status: 400, body: { error: { code: 400, message: 'Invalid To header', errors: [{ reason: 'invalidArgument' }] } } });
  const r4 = await sendMail(env, { to: 'fan@example.com', subject: 'e', text: 'e', html: 'e' });
  ok(!r4.ok && !r4.transient && !r4.config, '400：永久性錯誤（只影響這一封）', r4);
  _resetMailSchema();
  sq.prepare("DELETE FROM ops_state WHERE key = 'mail:gtok'").run();
  script.token = () => ({ status: 400, body: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } });
  const r5 = await sendMail(env, { to: 'fan@example.com', subject: 'e', text: 'e', html: 'e' });
  ok(!r5.ok && r5.config && !r5.transient && /invalid_grant/.test(r5.message), 'refresh token 失效：設定錯誤', r5);
  const st = await mailStatus(env);
  ok(st.transport === 'gmail' && /invalid_grant/.test(st.last_err) && st.sent_today === 4 && st.backoff_until > now(), 'mailStatus：方式、最近錯誤、今日寄出 4 封、退避中', st);
  ok(st.sender === 's***@gmail.com' && !JSON.stringify(st).includes('GOCSPX') && !JSON.stringify(st).includes('1//refresh'), '狀態只回遮罩過的寄件地址，不回金鑰');
}

/* ===== 5. Resend 退路 ===== */
fresh();
{
  calls = [];
  script = { resend: () => ({ body: { id: 're-1' } }) };
  const env = { ...baseEnv(), RESEND_API_KEY: 're_test' };
  const r = await sendMail(env, { to: 'fan@example.com', subject: 's', text: 't', html: 'h', idempotencyKey: 'ev-1', headers: { 'List-Unsubscribe': '<x>' } });
  ok(r.ok && r.transport === 'resend' && calls[0].init.headers['Idempotency-Key'] === 'ev-1', 'Resend：成功、帶冪等鍵', r);
  ok(JSON.parse(calls[0].init.body).headers['List-Unsubscribe'] === '<x>', 'Resend：自訂標頭照傳');
}

/* ===== 6. 簽章 token ===== */
{
  const env = baseEnv();
  const u = await signMailToken(env, { p: 'u', u: 'user-1' });
  ok((await verifyMailToken(env, u, 'u')).u === 'user-1', '退訂 token：驗證通過');
  ok(await verifyMailToken(env, u, 'v') === null, '用途不同（退訂 token 拿去驗證信箱）：拒絕');
  ok(await verifyMailToken({ ...env, SESSION_SECRET: 'other' }, u, 'u') === null, '金鑰不同：拒絕');
  const [p, s] = u.split('.');
  const forged = Buffer.from(JSON.stringify({ p: 'u', u: 'user-2' })).toString('base64url') + '.' + s;
  ok(await verifyMailToken(env, forged, 'u') === null, '改了內容：簽章對不上');
  ok(await verifyMailToken(env, p + '.' + s.slice(0, -1) + (s.endsWith('A') ? 'B' : 'A'), 'u') === null, '改了簽章：拒絕');
  const exp = await signMailToken(env, { p: 'v', u: 'user-1', m: 'a@example.com', e: now() - 1 });
  ok(await verifyMailToken(env, exp, 'v') === null, '驗證 token 過期：拒絕');
  ok(await verifyMailToken({ DB }, u, 'u') === null, '沒有 SESSION_SECRET：一律拒絕');
}

/* ===== 7. HTML 跳脫與頁尾 ===== */
{
  const m = renderEvent({ title: '<script>alert(1)</script>', body: 'a & b <img src=x onerror=1>\n第二行', created_at: 1765000000, watch_id: 'w1', w_kind: 'border', w_name: '"><b>' },
    { name: '<i>夜</i>' }, baseEnv(), { unsub: 'https://games.test/mail/unsub?t=a"b' });
  ok(!/<script>|<img src=x|<i>夜|"><b>/.test(m.html), 'HTML 裡的使用者／事件文字全部跳脫', m.html.slice(0, 200));
  ok(m.html.includes('&lt;script&gt;') && m.html.includes('a &amp; b'), '跳脫後的文字還在');
  ok(m.html.includes('https://games.test/mail/unsub?t=a&quot;b') && m.text.includes('https://games.test/mail/unsub?t=a"b'), 'HTML 與純文字都有一鍵退訂連結');
  ok(m.text.includes('為什麼會收到這封信') && m.html.includes('開啟了 Email 通知'), '頁尾說明為什麼收到這封信');
  ok(m.subject.startsWith('[SEKAI 資源中心] ') && !/[\r\n]/.test(m.subject), '中文標題、沒有換行');
  ok(m.html.includes('color-scheme') && m.html.includes('prefers-color-scheme: dark'), '支援深色模式');
  ok([...m.html.matchAll(/style="([^"]*)"/g)].every(x => !/font-family:[^;]*$/.test(x[1]) || /sans-serif$/.test(x[1]) || /sans-serif;/.test(x[1])), 'inline style 沒有被字型名稱裡的引號截斷');
  ok(catOf({ watch_id: 'task:1' }) === 'task' && catOf({ watch_id: 'pipeline' }) === 'ops' && catOf({ watch_id: 'w', w_kind: 'schedule' }) === 'schedule' && catOf({ watch_id: 'gone' }) === 'other', '通知分類');
}

/* ===== 8. 佇列：只寄給開啟且驗證過的人、不補寄舊事件、不重寄、分類、額度 ===== */
fresh();
{
  const env = { ...baseEnv(), ...GM };
  await ensureMailSchema(DB);
  const t = now();
  const addUser = (id, o = {}) => sq.prepare("INSERT INTO users (id, google_sub, email, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'approved', ?, ?)").run(id, o.g || null, o.email || '', o.name || id, t, t);
  const addEv = (id, uid, ago, o = {}) => sq.prepare('INSERT INTO events (id, watch_id, user_id, title, body, created_at, no_mail) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, o.w || 'w-' + uid, uid, o.title || '榜線通知', 'body', t - ago, o.no_mail ? 1 : 0);
  const prefs = (uid, o) => sq.prepare('INSERT INTO mail_prefs (user_id, email, verified_at, enabled, off, since, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(uid, o.email, o.verified ? t - 999 : null, o.enabled ? 1 : 0, o.off || '', t - (o.sinceAgo || 600), t);
  addUser('on', { name: '開著的人' }); prefs('on', { email: 'on@example.com', verified: true, enabled: true, off: 'schedule' });
  addUser('offu'); prefs('offu', { email: 'off@example.com', verified: true, enabled: false });
  addUser('unv'); prefs('unv', { email: 'unv@example.com', verified: false, enabled: true });
  addUser('none', { g: 'g-1', email: 'none@gmail.com' });   // Google 帳號但沒開 Email：預設不寄
  sq.prepare("INSERT INTO watches (id, user_id, kind, name, params, enabled, cooldown_s, created_at) VALUES ('w-on', 'on', 'border', 'T1000 破 300 萬', '{}', 1, 60, ?)").run(t);
  sq.prepare("INSERT INTO watches (id, user_id, kind, name, params, enabled, cooldown_s, created_at) VALUES ('w-sched', 'on', 'schedule', '活動開始', '{}', 1, 60, ?)").run(t);
  addEv('e-new', 'on', 30);
  addEv('e-sched', 'on', 20, { w: 'w-sched' });
  addEv('e-before', 'on', 3600);          // 開啟（since＝600 秒前）之前的事件
  addEv('e-old', 'on', 2 * 86400);        // 超過 24 小時
  addEv('e-offu', 'offu', 30);
  addEv('e-unv', 'unv', 30);
  addEv('e-none', 'none', 30);
  addEv('e-nomail', 'on', 30, { no_mail: true });

  calls = [];
  script = { token: tokenOk, gmail: () => ({ body: { id: 'gm' } }) };
  const r = await flushMail(env);
  const row = id => sq.prepare('SELECT mailed_at, mail_error FROM events WHERE id = ?').get(id);
  ok(r.sent === 1 && r.failed === 0, '只寄出 1 封', r);
  ok(row('e-new').mailed_at && row('e-new').mail_error === null, '開著且驗證過：寄出、mail_error 清空');
  ok(row('e-sched').mail_error === 'skip:cat', '使用者關掉的類別：不寄（skip:cat）');
  ok(row('e-before').mail_error === 'skip:off', '開啟之前的事件：不補寄');
  ok(row('e-old').mail_error === 'skip:stale', '超過 24 小時的事件：不補寄');
  ok(['e-offu', 'e-unv', 'e-none'].every(id => row(id).mail_error === 'skip:off'), '沒開、沒驗證、只有 Google 信箱但沒開：都不寄');
  ok(row('e-nomail').mailed_at === null, '站內專用（no_mail）的事件不碰');
  const sends = calls.filter(c => c.url.includes('gmail.googleapis.com'));
  const mime = decodeRaw(sends[0].init);
  ok(sends.length === 1 && /^To: on@example\.com$/m.test(mime), '寄到已驗證的地址');
  const lu = /^List-Unsubscribe: <(https:\/\/games\.test\/mail\/unsub\?t=[^>]+)>$/m.exec(mime);
  ok(lu && /^List-Unsubscribe-Post: List-Unsubscribe=One-Click$/m.test(mime), '每封通知都有 List-Unsubscribe＋One-Click');
  const html = Buffer.from(mime.split('Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8');
  ok(html.includes('T1000 破 300 萬') && html.includes('不再收到 Email 通知'), '信裡寫出是哪一條訂閱、附退訂連結');

  // 再跑一次：不會重寄
  calls = [];
  const r2 = await flushMail(env);
  ok(r2.sent === 0 && !calls.some(c => c.url.includes('gmail.googleapis.com')), '第二輪：同一個事件不會再寄');

  // 已被另一輪認領（sending）的事件不會被寄第二次
  addEv('e-claimed', 'on', 10);
  sq.prepare("UPDATE events SET mailed_at = ?, mail_error = 'sending' WHERE id = 'e-claimed'").run(t);
  calls = [];
  await flushMail(env);
  ok(!calls.some(c => c.url.includes('gmail.googleapis.com')) && row('e-claimed').mail_error === 'sending', '寄送中（被別輪認領）的事件不會再寄');

  // 暫時性錯誤：放回佇列、退避，下一輪不寄
  addEv('e-429', 'on', 5);
  script.gmail = () => ({ status: 429, body: { error: { code: 429, errors: [{ reason: 'rateLimitExceeded' }] } } });
  const r3 = await flushMail(env);
  ok(r3.stopped && row('e-429').mailed_at === null && row('e-429').mail_error === null, '429：事件放回佇列', { r3, row: row('e-429') });
  script.gmail = () => ({ body: { id: 'gm' } });
  calls = [];
  const r4 = await flushMail(env);
  ok(r4.stopped === 'backoff' && !calls.length, '退避期間整輪跳過（不打 API）', r4);
  // 退避結束後寄出
  const s = JSON.parse(sq.prepare("SELECT val FROM ops_state WHERE key = 'mail:state'").get().val);
  ok(s.until > t && s.fails === 1, '退避時間與連續失敗次數有記下來', s);
  sq.prepare("UPDATE ops_state SET val = ? WHERE key = 'mail:state'").run(JSON.stringify({ ...s, until: 0 }));
  const r5 = await flushMail(env);
  ok(r5.sent === 1 && row('e-429').mail_error === null && row('e-429').mailed_at, '退避結束：放回佇列的事件寄出', r5);

  // 每日額度
  addEv('e-cap', 'on', 5);
  const r6 = await flushMail({ ...env, MAIL_DAILY_CAP: '1' });
  ok(r6.stopped === 'daily_cap' && row('e-cap').mailed_at === null, '今日額度用完：不寄、事件留著', r6);

  // 永久錯誤：記下理由、不重寄、不算 skip
  script.gmail = () => ({ status: 400, body: { error: { code: 400, message: 'Invalid To header', errors: [{ reason: 'invalidArgument' }] } } });
  const r7 = await flushMail(env);
  ok(r7.failed === 1 && /Invalid To header/.test(row('e-cap').mail_error), '永久錯誤：理由寫進 mail_error', r7);

  // 後台健康：skip 不算失敗；mail 狀態帶上
  const h = await health(DB, env);
  ok(h.events.mail_failed === 2 && h.capabilities.mail === true && h.capabilities.gmail === true, '健康檢查：skip:* 不算寄送失敗（剩 sending 1＋永久錯誤 1）', h.events);
  ok(h.mail && h.mail.transport === 'gmail' && h.mail.sent_today >= 2 && h.mail.users_on === 1, '健康檢查帶寄信狀態', h.mail);

  // 沒設定時：flushMail 什麼都不做
  ok((await flushMail(baseEnv())).stopped === 'not_configured', '沒設寄信方式：flushMail 直接收工');
}

/* ===== 9. /api/mail：設定信箱、驗證、退訂 ===== */
fresh();
{
  const env = { ...baseEnv(), ...GM };
  const t = now();
  sq.prepare("INSERT INTO users (id, google_sub, email, name, status, created_at, updated_at) VALUES ('g', 'sub-g', 'gfan@gmail.com', '谷歌', 'approved', ?, ?)").run(t, t);
  sq.prepare("INSERT INTO users (id, google_sub, email, name, status, created_at, updated_at) VALUES ('d', NULL, '', '<b>小D</b>', 'pending', ?, ?)").run(t, t);
  const U = id => sq.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const api = async (user, path, body) => {
    const init = body === undefined ? {} : { method: 'POST', headers: { Origin: 'https://games.test', 'content-type': 'application/json' }, body: JSON.stringify(body) };
    const req = new Request('https://games.test' + path, init);
    const res = await handleApi(req, env, new URL(req.url), user);
    return { status: res.status, j: await res.json() };
  };
  calls = [];
  script = { token: tokenOk, gmail: () => ({ body: { id: 'gm' } }) };

  let r = await api(U('g'), '/api/mail');
  ok(r.status === 200 && r.j.mail.ready && !r.j.mail.enabled && r.j.mail.google_email === 'gfan@gmail.com', 'Google 帳號：預設關閉、提供 Google 信箱', r.j);
  ok(!r.j.mail.cats.some(c => c.k === 'ops'), '一般使用者看不到「資料管線警報」類別');
  r = await api(U('g'), '/api/mail/address', { email: 'GFan@Gmail.com ' });
  ok(r.j.ok && r.j.verified && r.j.mail.enabled && r.j.mail.email === 'gfan@gmail.com' && !calls.length, 'Google 信箱：免驗證直接開啟、不寄驗證信', r.j);

  r = await api(U('d'), '/api/mail');
  ok(r.j.mail.google_email === '' && !r.j.mail.enabled, 'Discord 帳號：沒有信箱、預設關閉');
  r = await api(U('d'), '/api/mail/settings', { enabled: true });
  ok(r.status === 400 && r.j.error === 'need_verify', '沒驗證過不能開啟');
  r = await api(U('d'), '/api/mail/address', { email: 'bad@@x' });
  ok(r.status === 400 && r.j.error === 'bad_email', '格式不對：400');
  r = await api(U('d'), '/api/mail/address', { email: 'dfan@example.com' });
  ok(r.j.ok && r.j.sent && r.j.mail.pending === 'dfan@example.com' && !r.j.mail.enabled, '寄出驗證信、地址先放在待驗證', r.j);
  const vm = decodeRaw(calls.find(c => c.url.includes('gmail.googleapis.com')).init);
  const vhtml = Buffer.from(vm.split('Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8');
  ok(!vhtml.includes('<b>小D</b>') && vhtml.includes('&lt;b&gt;小D'), '驗證信裡的名字有跳脫');
  const link = /https:\/\/games\.test\/mail\/verify\?t=[A-Za-z0-9_.-]+/.exec(vhtml)[0];
  r = await api(U('d'), '/api/mail/address', { email: 'dfan@example.com' });
  ok(r.status === 429 && r.j.error === 'too_soon', '60 秒內再寄：429');

  // 點連結：GET 只顯示確認頁（掃描器不會替人確認），POST 才生效
  let req = new Request(link);
  let res = await handleMailPublic(req, env, new URL(req.url));
  let txt = await res.text();
  ok(res.status === 200 && txt.includes('<form method="post"') && txt.includes('dfan@example.com') && res.headers.get('referrer-policy') === 'no-referrer', 'GET 驗證連結：確認頁、不帶 Referer');
  ok(!sq.prepare("SELECT verified_at FROM mail_prefs WHERE user_id = 'd'").get().verified_at, 'GET 不會直接驗證');
  const tok = new URL(link).searchParams.get('t');
  req = new Request('https://games.test/mail/verify', { method: 'POST', body: new URLSearchParams({ t: tok }) });
  res = await handleMailPublic(req, env, new URL(req.url));
  ok(res.status === 200 && (await res.text()).includes('信箱已確認'), 'POST 確認：信箱已確認');
  r = await api(U('d'), '/api/mail');
  ok(r.j.mail.enabled && r.j.mail.email === 'dfan@example.com' && !r.j.mail.pending, '驗證後自動開啟', r.j.mail);

  // 換成別的地址後，舊的驗證連結失效
  sq.prepare("UPDATE mail_prefs SET pending = 'other@example.com' WHERE user_id = 'd'").run();
  req = new Request('https://games.test/mail/verify', { method: 'POST', body: new URLSearchParams({ t: tok }) });
  res = await handleMailPublic(req, env, new URL(req.url));
  ok(res.status === 400, '待驗證地址換了：舊連結失效');
  ok(sq.prepare("SELECT email FROM mail_prefs WHERE user_id = 'd'").get().email === 'dfan@example.com', '舊連結沒有改到地址');

  // 分類設定：不認得的類別丟掉
  r = await api(U('d'), '/api/mail/settings', { off: ['schedule', 'evil', 'task'] });
  ok(r.j.ok && r.j.mail.off.join() === 'schedule,task', '分類：只收認得的', r.j);

  // 一鍵退訂：RFC 8058（token 在網址、body 是 List-Unsubscribe=One-Click）
  const ut = await signMailToken(env, { p: 'u', u: 'd' });
  req = new Request('https://games.test/mail/unsub?t=' + ut);
  res = await handleMailPublic(req, env, new URL(req.url));
  ok(res.status === 200 && (await res.text()).includes('<form method="post"'), 'GET 退訂連結：確認頁（不直接退訂）');
  ok(sq.prepare("SELECT enabled FROM mail_prefs WHERE user_id = 'd'").get().enabled === 1, 'GET 不會直接退訂');
  req = new Request('https://games.test/mail/unsub?t=' + ut, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
  res = await handleMailPublic(req, env, new URL(req.url));
  ok(res.status === 200 && sq.prepare("SELECT enabled, unsub_at FROM mail_prefs WHERE user_id = 'd'").get().enabled === 0, 'One-Click POST：關閉 Email 通知（不必登入）');
  req = new Request('https://games.test/mail/unsub?t=garbage.sig', { method: 'POST', body: new URLSearchParams({ t: 'garbage.sig' }) });
  res = await handleMailPublic(req, env, new URL(req.url));
  ok(res.status === 400, '假 token：400');

  // 重新開啟：since 更新（退訂期間的事件不補寄）
  r = await api(U('d'), '/api/mail/settings', { enabled: true });
  ok(r.j.mail.enabled && sq.prepare("SELECT since FROM mail_prefs WHERE user_id = 'd'").get().since >= t, '重新開啟：since 重設');

  // 地址只回本人：別人的 /api/mail 看不到
  r = await api(U('g'), '/api/mail');
  ok(!JSON.stringify(r.j).includes('dfan@example.com'), '別人的地址不會出現在自己的設定裡');

  // 移除
  r = await api(U('d'), '/api/mail/remove', {});
  ok(r.j.ok && !r.j.mail.email && !r.j.mail.enabled, '移除信箱');

  // 沒設寄信服務：不能設定地址，但讀取照常
  const env0 = baseEnv();
  const req0 = new Request('https://games.test/api/mail/address', { method: 'POST', headers: { Origin: 'https://games.test' }, body: JSON.stringify({ email: 'x@example.com' }) });
  const res0 = await handleApi(req0, env0, new URL(req0.url), U('d'));
  ok(res0.status === 503, '沒設寄信服務：設定地址回 503');
  const reqk = new Request('https://games.test/api/watch-kinds');
  const capsOff = (await (await handleApi(reqk, env0, new URL(reqk.url), null)).json()).capabilities;
  const capsOn = (await (await handleApi(reqk, env, new URL(reqk.url), null)).json()).capabilities;
  ok(capsOff.mail === false && capsOn.mail === true, '/api/watch-kinds 的 capabilities.mail 跟著 Gmail 設定');

  // 驗證信的次數上限
  sq.prepare("UPDATE mail_prefs SET sends = ? WHERE user_id = 'd'").run([1, 2, 3, 4, 5].map(i => t - 3600 * i).join(','));
  r = await api(U('d'), '/api/mail/address', { email: 'n@example.com' });
  ok(r.status === 429 && r.j.error === 'too_many', '24 小時內第 6 封驗證信：429');
}

globalThis.fetch = realFetch;
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
