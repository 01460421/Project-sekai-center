/* Web Push：只送「叮一下」（不帶內容），瀏覽器的 service worker 收到後自己去 /api/events
   拿最新通知來顯示。好處：不必做 RFC 8291 的內容加密，金鑰只有 VAPID 一組；
   代價：離線時顯示的是通用文案。金鑰用 `npx web-push generate-vapid-keys` 產，
   VAPID_PUBLIC（base64url 的 65 bytes 未壓縮公鑰）、VAPID_PRIVATE（base64url 的 32 bytes d）
   都用 wrangler secret put 放進去。 */
import { pendingPushEvents, markPushed, pushSubsByUsers, dropPushSub, bumpPushFail } from './db.js';

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uBytes = s => { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const enc = new TextEncoder();

export const pushEnabled = env => !!(env && env.VAPID_PUBLIC && env.VAPID_PRIVATE);

/* sql/015_push.sql 的內容由 Worker 自己套用：Worker 本來就有 D1 綁定，部署用的 API token 不一定有 D1 權限
   （worker-push-setup 遇到 7403 就會跳過交給這裡）。一個 isolate 只跑一次；CREATE … IF NOT EXISTS 可重跑，
   events.pushed_at 先查 PRAGMA 再加，不會撞 duplicate column。失敗就清掉快取讓下一次再試。 */
let _schema = null;
export function ensurePushSchema(db) {
  if (!_schema) {
    _schema = (async () => {
      await db.batch([
        db.prepare('CREATE TABLE IF NOT EXISTS push_subs (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT, auth TEXT, ua TEXT, created_at INTEGER NOT NULL, fail_n INTEGER NOT NULL DEFAULT 0)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_push_user ON push_subs(user_id)'),
      ]);
      const cols = (await db.prepare('PRAGMA table_info(events)').all()).results || [];
      if (!cols.some(c => c && c.name === 'pushed_at')) await db.prepare('ALTER TABLE events ADD COLUMN pushed_at INTEGER').run();
    })().catch(e => { _schema = null; throw e; });
  }
  return _schema;
}

let _key = null, _keyFor = '';
async function signingKey(env) {
  if (_key && _keyFor === env.VAPID_PUBLIC) return _key;
  const pub = b64uBytes(env.VAPID_PUBLIC);          // 0x04 || x(32) || y(32)
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC 不是未壓縮的 P-256 公鑰');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: env.VAPID_PRIVATE, ext: true };
  _key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  _keyFor = env.VAPID_PUBLIC;
  return _key;
}

/* RFC 8292：Authorization: vapid t=<JWT>, k=<公鑰>。JWT 的 aud 是推播服務的 origin，12 小時內有效。 */
export async function vapidAuth(env, endpoint, nowS) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64u(enc.encode(JSON.stringify({ aud, exp: (nowS || Math.floor(Date.now() / 1000)) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:noreply@project-sekai-center.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signingKey(env), enc.encode(header + '.' + payload));
  return 'vapid t=' + header + '.' + payload + '.' + b64u(sig) + ', k=' + env.VAPID_PUBLIC;
}

/* 端點只收已知推播服務的主機。原本任何 https 網址都收：登入的人可以登記任意主機，
   cron 就會每分鐘替他對那個位址發 POST（SSRF），而且一個不回應的端點會卡住整條 cron。
   jmt17.google.com 是 Chrome 2024 起部分使用者拿到的 FCM 端點主機。登記（api.js）與送出前都用這支檢查。 */
const PUSH_HOSTS = /^(?:fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.notify\.windows\.com|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.push\.apple\.com)$/;
export function pushEndpointOk(endpoint) {
  let u; try { u = new URL(String(endpoint || '')); } catch (e) { return false; }
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.test(u.hostname);
}

/* 推播服務正常在一兩秒內回應；超過就放棄，算一次失敗 */
const SEND_MS = 8000;
/* 空訊息推播：推播服務回 201 表示收下；404／410 表示訂閱已失效（使用者關了通知或換了瀏覽器）。
   不在白名單的端點不發請求、回 0（算失敗）；redirect 不跟，免得被轉去白名單以外的位址。 */
export async function sendTickle(env, sub) {
  if (!pushEndpointOk(sub && sub.endpoint)) return 0;
  const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(SEND_MS),
    headers: { Authorization: await vapidAuth(env, sub.endpoint), TTL: '86400', Urgency: 'normal', 'Content-Length': '0' } });
  /* 只看狀態碼。沒讀的回應內容會佔著連線，並行六個剛好是上限，不放掉下一組就得等 */
  if (r.body) r.body.cancel().catch(() => {});
  return r.status;
}

/* 給 cron：把還沒推過的事件依使用者合併，一人一輪只叮一次（同一分鐘多筆事件不會連響）。
   沒有訂閱的人也標成已推，否則每分鐘都會再撈到。 */
export async function flushPush(env) {
  await ensurePushSchema(env.DB);
  const rows = await pendingPushEvents(env.DB, 50);
  if (!rows.length) return { events: 0, sent: 0 };
  const byUser = {}; rows.forEach(e => { byUser[e.user_id] = 1; });
  const subs = await pushSubsByUsers(env.DB, Object.keys(byUser));
  /* 金鑰壞掉是站方的設定問題：先在這裡丟錯（事件留著下一輪再試），
     不要讓每個訂閱都記一次失敗——原本五分鐘內全站訂閱的 fail_n 都會到 5，之後再也不推。 */
  if (subs.length) await signingKey(env);
  let sent = 0, gone = 0, failed = 0;
  const one = async (s) => {
    let st = 0; try { st = await sendTickle(env, s); } catch (e) { st = 0; }   // 逾時、連線失敗都算失敗
    if (st >= 200 && st < 300) {
      sent++;
      /* fail_n 到 5 就不再推，所以要算「連續」失敗：成功就歸零，否則偶發的逾時累積起來會把正常的訂閱永久停掉 */
      if (s.fail_n > 0) await env.DB.prepare('UPDATE push_subs SET fail_n=0 WHERE id=?').bind(s.id).run();
    }
    else if (st === 404 || st === 410) { gone++; await dropPushSub(env.DB, s.id); }
    else { failed++; await bumpPushFail(env.DB, s.id); }
  };
  /* 原本一個一個等、又沒有逾時：一個不回應的端點就卡住後面所有訂閱與 cron 的後續步驟。
     六個一組並行（Workers 同時連線上限），一組最多等 SEND_MS。單筆的 D1 寫入失敗不影響同組其他人。 */
  for (let i = 0; i < subs.length; i += 6) {
    await Promise.all(subs.slice(i, i + 6).map(s => one(s).catch(() => {})));
  }
  await markPushed(env.DB, rows.map(e => e.id));
  return { events: rows.length, sent, gone, failed };
}
