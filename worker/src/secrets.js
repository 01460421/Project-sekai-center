/* 後台設定的金鑰（GEMINI_API_KEY、YOUTUBE_API_KEY、GOOGLE_TTS_KEY 等）：管理員在網站後台貼上，不必進 Cloudflare。
   - 存 D1 的 app_secrets，值用 AES-GCM 加密（金鑰由 SESSION_SECRET 推出），資料庫被拿走也讀不到原文。
   - Cloudflare 上用 wrangler secret 設的同名金鑰永遠優先；後台存的只在 Cloudflare 沒設時補上。
   - 每個 Worker 執行個體最多每 60 秒讀一次 D1，改完一分鐘內全站生效。
   - 後台只看得到「有沒有設、來源、末四碼、更新時間」，原文不會再回傳給任何人。 */
/* BOT_ADMIN_SECRET／BOT_API_BASE／CAIBOT_OWNER：機器人管理台（botadmin.js）的設定，上線後由站長在後台填，不必進 Cloudflare。
   密鑰一樣加密存 D1；Cloudflare 有設同名值時一律以 Cloudflare 為準（緊急關閉時刪掉後台這筆或改 Cloudflare 都可以）。 */
export const SECRET_NAMES = ['GEMINI_API_KEY', 'YOUTUBE_API_KEY', 'GOOGLE_TTS_KEY', 'SUPPORT_BOT_TOKEN', 'ERROR_WEEKLY_TOKEN', 'GMAIL_CLIENT_ID', 'GMAIL_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN', 'GMAIL_SENDER', 'BOT_ADMIN_SECRET', 'BOT_API_BASE', 'CAIBOT_OWNER', 'CF_ANALYTICS_TOKEN', 'CF_ZONE_ID', 'VERCEL_API_TOKEN'];   // SUPPORT_BOT_TOKEN：每日客服排程讀留言用（supportbot.js）；ERROR_WEEKLY_TOKEN：錯誤週報 workflow 用（teleweekly.js）
const TTL = 60_000;
let _cache = { at: 0, vals: {} }, _schema = null;
const _inj = new WeakMap();   // env → 這個 env 上哪些金鑰是後台補進去的（區分 Cloudflare 原本就有的）
const injected = env => { let x = _inj.get(env); if (!x) _inj.set(env, x = new Set()); return x; };

function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS app_secrets (
      name TEXT PRIMARY KEY, iv TEXT NOT NULL, ct TEXT NOT NULL, last4 TEXT, updated_at INTEGER NOT NULL, updated_by TEXT)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetSecrets() { _cache = { at: 0, vals: {} }; _schema = null; }

const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function aesKey(env) {
  if (!env.SESSION_SECRET) throw new Error('no_session_secret');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('app-secrets:v1:' + env.SESSION_SECRET));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function enc(env, name, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) }, await aesKey(env), new TextEncoder().encode(value));
  return { iv: b64(iv), ct: b64(ct) };
}
async function dec(env, name, row) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(row.iv), additionalData: new TextEncoder().encode(name) }, await aesKey(env), unb64(row.ct));
  return new TextDecoder().decode(pt);
}

/* 每個請求開頭呼叫：Cloudflare 沒設的金鑰，用後台存的補進 env（之後的程式照常讀 env.GEMINI_API_KEY） */
export async function injectSecrets(env, force) {
  if (!env || !env.DB || !env.SESSION_SECRET) return env;
  const inj = injected(env);
  const need = SECRET_NAMES.filter(n => !env[n] || inj.has(n));
  if (!need.length) return env;
  if (force || Date.now() - _cache.at > TTL) {
    try {
      await schema(env.DB);
      const rs = await env.DB.prepare('SELECT name, iv, ct FROM app_secrets').all();
      const vals = {};
      for (const r of (rs.results || [])) { try { vals[r.name] = await dec(env, r.name, r); } catch (e) {} }
      _cache = { at: Date.now(), vals };
    } catch (e) { _cache.at = Date.now(); }   // D1 暫時讀不到：一分鐘後再試，不影響這個請求
  }
  for (const n of need) {
    if (_cache.vals[n]) { env[n] = _cache.vals[n]; inj.add(n); }
    else if (inj.has(n)) { delete env[n]; inj.delete(n); }   // 後台刪掉了
  }
  return env;
}

/* GET /admin/secrets：每個金鑰的狀態（不回原文） */
export async function listSecrets(env) {
  await schema(env.DB);
  const rs = await env.DB.prepare('SELECT name, last4, updated_at, updated_by FROM app_secrets').all();
  const byName = Object.fromEntries((rs.results || []).map(r => [r.name, r]));
  return SECRET_NAMES.map(name => {
    const r = byName[name], fromCf = !!env[name] && !injected(env).has(name);
    return { name, set: fromCf || !!r, source: fromCf ? 'cloudflare' : r ? 'admin' : null,
      last4: r ? r.last4 : null, updated_at: r ? r.updated_at : null, overridden: fromCf && !!r };
  });
}

/* POST /admin/secrets {name, value}：value 空字串 = 刪除 */
export async function setSecret(env, name, value, userId) {
  if (!SECRET_NAMES.includes(name)) return { error: 'bad_name' };
  if (!env.SESSION_SECRET) return { error: 'no_session_secret' };
  await schema(env.DB);
  const v = String(value || '').trim();
  if (!v) {
    await env.DB.prepare('DELETE FROM app_secrets WHERE name = ?').bind(name).run();
  } else {
    if (v.length < 10 || v.length > 400 || /\s/.test(v)) return { error: 'bad_value' };
    const e = await enc(env, name, v);
    await env.DB.prepare('INSERT OR REPLACE INTO app_secrets (name, iv, ct, last4, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(name, e.iv, e.ct, v.slice(-4), Date.now(), String(userId || '')).run();
  }
  await injectSecrets(env, true);
  return { ok: true };
}
