/* 網站 → 機器人 /admin/<op> 的簽章驗證。刻意不 import 任何東西（只用 WebCrypto），Workers 與 Node 都能直接跑，
   也方便網站那邊（worker/）照同一份演算法實作、用同一組測試向量對照。

   Authorization: SekaiAdmin ts=<unix ms>,nonce=<32 hex>,sig=<64 hex>
   sig = HMAC-SHA256-hex(BOT_ADMIN_SECRET, "sekai-admin-v1\nPOST\n/admin/<op>\n<ts>\n<nonce>\n<sha256hex(原始 body)>")

   簽章放在 Authorization 裡：worker.js 的 forward() 本來就會轉這個標頭，不必多開通道。
   ts＋nonce 擋重放：時間差超過 60 秒不收；120 秒內看過的 nonce 不收；DO 開機前簽的也不收
   （nonce 只記在記憶體，DO 重啟後就忘了，開機前的請求一律當作過期，網站會重簽再送一次）。 */

export const ADMIN_SCHEME = 'SekaiAdmin';
export const ADMIN_PREFIX = 'sekai-admin-v1';
export const ADMIN_MAX_BODY = 64 * 1024;
export const ADMIN_SKEW_MS = 60000;
export const ADMIN_NONCE_TTL_MS = 120000;
export const ADMIN_MIN_SECRET = 32;

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(data) {
  return hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));
}
export async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
export const adminSigningString = (path, ts, nonce, bodyHash) => `${ADMIN_PREFIX}\nPOST\n${path}\n${ts}\n${nonce}\n${bodyHash}`;

/* 簽一個請求（網站端的參考實作；測試與本機工具用）→ Authorization 標頭值 */
export async function signAdminRequest(secret, path, body, { ts = Date.now(), nonce } = {}) {
  if (!nonce) { const b = new Uint8Array(16); crypto.getRandomValues(b); nonce = hex(b); }
  const sig = await hmacHex(secret, adminSigningString(path, ts, nonce, await sha256Hex(body)));
  return `${ADMIN_SCHEME} ts=${ts},nonce=${nonce},sig=${sig}`;
}

/* 標頭 → { ts, nonce, sig }；格式不對回 null */
export function parseAdminAuth(header) {
  const m = /^SekaiAdmin\s+(.+)$/.exec(String(header || '').trim());
  if (!m) return null;
  const f = {};
  for (const part of m[1].split(',')) { const i = part.indexOf('='); if (i > 0) f[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  if (!/^\d{1,16}$/.test(f.ts || '') || !/^[0-9a-f]{32}$/.test(f.nonce || '') || !/^[0-9a-f]{64}$/.test(f.sig || '')) return null;
  return { ts: Number(f.ts), tsRaw: f.ts, nonce: f.nonce, sig: f.sig };
}

/* 比對不提早跳出：逐字比到第一個不同就回傳，回應時間會洩漏猜對了幾個字 */
function safeEqHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const fail = (status, error, why) => ({ ok: false, status, error, ...(why ? { why } : {}) });

/* 一個 DO 一個驗證器（nonce 記錄在裡面）。bootMs＝DO 開機時間。
   verify({ path, authorization, body }) → { ok:true } 或 { ok:false, status, error, why? }；body 是原始字串，JSON.parse 之前驗 */
export function createAdminVerifier({ secret, bootMs = Date.now(), now = () => Date.now() } = {}) {
  const seen = new Map();   // nonce → 收到的時間（Map 依插入順序，最舊的在前面）
  const prune = t => { for (const [n, at] of seen) { if (t - at <= ADMIN_NONCE_TTL_MS) break; seen.delete(n); } };
  return {
    get configured() { return typeof secret === 'string' && secret.length >= ADMIN_MIN_SECRET; },
    async verify({ path, authorization, body }) {
      if (typeof secret !== 'string' || secret.length < ADMIN_MIN_SECRET) return fail(503, 'admin_not_configured');
      const raw = typeof body === 'string' ? body : '';
      if (raw.length > ADMIN_MAX_BODY || enc.encode(raw).length > ADMIN_MAX_BODY) return fail(413, 'too_large');
      const a = parseAdminAuth(authorization);
      if (!a) return fail(401, 'bad_signature', 'format');
      const t = now();
      prune(t);
      if (Math.abs(t - a.ts) > ADMIN_SKEW_MS) return fail(401, 'bad_signature', 'skew');
      if (a.ts <= bootMs) return fail(401, 'bad_signature', 'stale');
      if (seen.has(a.nonce)) return fail(401, 'bad_signature', 'replay');
      const expect = await hmacHex(secret, adminSigningString(String(path), a.tsRaw, a.nonce, await sha256Hex(raw)));
      if (!safeEqHex(expect, a.sig)) return fail(401, 'bad_signature', 'sig');
      seen.set(a.nonce, t);   // 簽章對了才記：亂送的請求不能把別人的 nonce 先占掉
      return { ok: true };
    },
  };
}
