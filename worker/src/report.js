import { allowOrigin, corsHeaders, preflight } from './cors.js';
/* 站內「回報問題」（前端 js/report.js）：使用者一句描述＋選填截圖＋選填聯絡方式＋勾選後自動附上的診斷資訊。
   - POST /report   { d: 描述（必填，最多 1000 字）, contact: 選填（最多 200 字）, page: 頁面 id,
                      info: { 白名單裡的鍵… }（序列化後最多 32 KB）, img: 'data:image/webp|jpeg|png;base64,…'（解碼後最多 300 KB） }
     只收本站 Origin（本機開發的 localhost 也放行，同 /survey）；不看 cookie、不存帳號；IP 只存雜湊（加了 SESSION_SECRET 當鹽）。
     限流：同一個 IP 雜湊每小時 10 筆；全站每小時 300 筆（換 IP 洗版的保險）。回 { ok, id }，id 是 6 碼短編號。
   - 管理用（權限同 /admin/*：登入且 is_admin）：
       GET  /report/list?status=new|done|all&limit=&before=   列表（不含圖片與完整資訊）
       GET  /report/<id>                                       單筆完整內容（含圖片 data URL）
       POST /report/<id>/done  { done: true|false }            標記已處理／改回未處理
   D1 表 reports 第一次用到時才建（CREATE TABLE IF NOT EXISTS，同 lyrics_asr、survey_resp）。
   圖片直接以 base64 存在 D1（目前沒有 R2 binding；300 KB 的圖 base64 後約 400 KB，在 D1 單列 2 MB 上限內）。 */

export const MAX_DESC = 1000, MAX_CONTACT = 200, MAX_INFO = 32 * 1024, MAX_IMG = 300 * 1024, MAX_BODY = 480 * 1024;
export const PER_HOUR = 10, ALL_PER_HOUR = 300;
/* 自動資訊只收這些鍵（前端也只送這些；這裡再擋一次，免得改壞前端就多收了東西） */
const INFO_KEYS = ['page', 'path', 'q', 'srv', 'lang', 'theme', 'skin', 'ver', 'dev', 'ua', 'scr', 'vp', 'dpr', 'standalone', 'touch', 'net', 'tz', 'errs', 'audio', 'player', 'pf', 'pid', 'at'];
const ID_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 去掉 I／O／0／1，使用者口頭念編號比較不會搞錯
const ID_RE = /^[A-Z2-9]{6}$/;

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, ip TEXT, page TEXT, descr TEXT NOT NULL, contact TEXT,
      dev TEXT, info TEXT, img TEXT, img_bytes INTEGER, status TEXT NOT NULL DEFAULT 'new', done_at INTEGER, done_by TEXT)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS reports_ip_at ON reports(ip, created_at)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS reports_at ON reports(created_at)').run())
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetReport() { _schema = null; }

async function ipHash(req, env) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('report:' + String(env.SESSION_SECRET || '') + ':' + ip));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
function newId() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map(x => ID_CH[x % ID_CH.length]).join('');
}
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);

/* 只留白名單的鍵；序列化後超過上限回 null（整份拒收，前端會先自己裁到上限內） */
export function cleanInfo(info) {
  if (!info || typeof info !== 'object' || Array.isArray(info)) return {};
  const out = {};
  for (const k of INFO_KEYS) if (info[k] !== undefined) out[k] = info[k];
  return out;
}

/* data URL → { mime, bytes, b64 }；格式不對、檔頭不像圖片、太大都回錯誤代碼 */
export function checkImage(img) {
  if (img == null || img === '') return { none: true };
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(img));
  if (!m) return { error: 'bad_image' };
  const b64 = m[2], bytes = Math.floor(b64.length * 3 / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > MAX_IMG) return { error: 'image_too_big' };
  let head;
  try { head = atob(b64.slice(0, 24)); } catch (e) { return { error: 'bad_image' }; }
  const c = i => head.charCodeAt(i);
  const ok = m[1] === 'webp' ? head.slice(0, 4) === 'RIFF' && head.slice(8, 12) === 'WEBP'
    : m[1] === 'jpeg' ? c(0) === 0xff && c(1) === 0xd8
      : c(0) === 0x89 && head.slice(1, 4) === 'PNG';
  if (!ok) return { error: 'bad_image' };
  return { mime: 'image/' + m[1], bytes, data: String(img) };
}

/* D1 一時出錯以前是直接丟例外：Worker 回的錯誤頁沒有 CORS 標頭，瀏覽器當成連線失敗，
   前端就跟使用者說「網路不通」。接住改回帶 CORS 的 JSON 500，前端才分得出是伺服器的問題 */
export async function handleReport(req, env, url, getUser) {
  const h = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, corsHeaders(req, env));
  try { return await route(req, env, url, getUser, h); }
  catch (e) {
    console.error('report', e && e.message);
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: h });
  }
}
async function route(req, env, url, getUser, h) {
  const p = url.pathname;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
  if (req.method === 'OPTIONS') return preflight(req, env);
  if (!env.DB) return json({ error: 'no_db' }, 503);

  /* ---------- 使用者送出 ---------- */
  if (p === '/report') {
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    if (!allowOrigin(req, env)) return json({ error: 'origin' }, 403);
    let body = null;
    try {
      const t = await req.text();
      if (t.length > MAX_BODY) return json({ error: 'too_big', message: '內容太大（圖片請小於 300 KB）' }, 413);
      body = JSON.parse(t);
    } catch (e) { return json({ error: 'bad_json' }, 400); }
    if (!body || typeof body !== 'object') return json({ error: 'bad_json' }, 400);
    const d = clean(body.d, MAX_DESC + 1);
    if (!d) return json({ error: 'empty', message: '請描述一下遇到的問題' }, 400);
    if (d.length > MAX_DESC) return json({ error: 'desc_too_long', message: '描述最多 ' + MAX_DESC + ' 字' }, 400);
    const info = cleanInfo(body.info), infoS = JSON.stringify(info);
    if (infoS.length > MAX_INFO) return json({ error: 'info_too_big', message: '自動附上的資訊太大' }, 413);
    const im = checkImage(body.img);
    if (im.error) return json({ error: im.error, message: im.error === 'image_too_big' ? '圖片請小於 300 KB' : '圖片格式不支援' }, im.error === 'image_too_big' ? 413 : 400);
    const page = clean(body.page || info.page, 60);
    const contact = clean(body.contact, MAX_CONTACT);
    const dev = clean(info.dev, 80);

    await schema(env.DB);
    const now = Date.now(), ip = await ipHash(req, env), since = now - 3600e3;
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE ip = ? AND created_at >= ?').bind(ip, since).first();
    if (mine && mine.n >= PER_HOUR) return json({ error: 'too_many', message: '這一小時回報太多次了，請稍後再試' }, 429);
    const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM reports WHERE created_at >= ?').bind(since).first();
    if (all && all.n >= ALL_PER_HOUR) return json({ error: 'busy', message: '回報量太大，請稍後再試' }, 429);

    for (let i = 0; i < 4; i++) {   // 6 碼有 10 億種，撞號幾乎不會發生；真的撞到就換一個再試
      const id = newId();
      try {
        await env.DB.prepare('INSERT INTO reports (id, created_at, ip, page, descr, contact, dev, info, img, img_bytes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, now, ip, page || null, d, contact || null, dev || null, infoS, im.none ? null : im.data, im.none ? null : im.bytes, 'new').run();
        return json({ ok: true, id });
      } catch (e) {
        if (!/UNIQUE|constraint/i.test(String((e && e.message) || e))) throw e;
      }
    }
    return json({ error: 'server_error' }, 500);
  }

  /* ---------- 管理用：權限同 /admin/*（admin.js） ---------- */
  if (!p.startsWith('/report/')) return json({ error: 'not_found' }, 404);
  const user = await getUser();
  if (!user) return json({ error: 'not_signed_in', message: '請先登入' }, 403);
  if (!user.is_admin) return json({ error: 'not_admin', message: '沒有管理員權限' }, 403);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const o = req.headers.get('Origin');
    if (!o || (o !== url.origin && !allowOrigin(req, env))) return json({ error: 'bad_origin' }, 403);
  }
  await schema(env.DB);

  if (p === '/report/list' && req.method === 'GET') {
    const st = url.searchParams.get('status') || 'new';
    const limit = Math.max(1, Math.min(200, Math.floor(+url.searchParams.get('limit')) || 50));   // 帶小數的 LIMIT 會讓 SQLite 報錯
    const before = +url.searchParams.get('before') || 0;
    const where = [], args = [];
    if (st === 'new' || st === 'done') { where.push('status = ?'); args.push(st); }
    if (before) { where.push('created_at < ?'); args.push(before); }
    const sql = 'SELECT id, created_at, page, substr(descr, 1, 80) AS descr, length(descr) AS dlen, dev, contact IS NOT NULL AS has_contact, img_bytes, status, done_at FROM reports'
      + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC LIMIT ?';
    const rows = (await env.DB.prepare(sql).bind(...args, limit).all()).results || [];
    const cnt = await env.DB.prepare("SELECT SUM(status = 'new') AS n_new, SUM(status = 'done') AS n_done FROM reports").first() || {};
    return json({
      items: rows.map(r => ({ id: r.id, at: r.created_at, page: r.page || '', descr: r.descr || '', more: (r.dlen || 0) > 80, dev: r.dev || '',
        contact: !!r.has_contact, img: r.img_bytes || 0, status: r.status, done_at: r.done_at || null })),
      counts: { new: Number(cnt.n_new || 0), done: Number(cnt.n_done || 0) },
      more: rows.length === limit,
    });
  }

  const m = /^\/report\/([A-Za-z0-9]{6})(\/done)?$/.exec(p);
  const id = m ? m[1].toUpperCase() : '';
  if (!m || !ID_RE.test(id)) return json({ error: 'not_found', message: '沒有這個回報' }, 404);

  if (!m[2] && req.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, created_at, page, descr, contact, dev, info, img, img_bytes, status, done_at, done_by FROM reports WHERE id = ?').bind(id).first();
    if (!r) return json({ error: 'not_found', message: '沒有這個回報' }, 404);
    let info = {}; try { info = JSON.parse(r.info || '{}') || {}; } catch (e) {}
    return json({ id: r.id, at: r.created_at, page: r.page || '', descr: r.descr, contact: r.contact || '', dev: r.dev || '', info,
      img: r.img || null, img_bytes: r.img_bytes || 0, status: r.status, done_at: r.done_at || null, done_by: r.done_by || null });
  }
  if (m[2] && req.method === 'POST') {
    let body = {}; try { body = await req.json(); } catch (e) {}
    const done = !(body && body.done === false);
    const r = await env.DB.prepare('UPDATE reports SET status = ?, done_at = ?, done_by = ? WHERE id = ?')
      .bind(done ? 'done' : 'new', done ? Date.now() : null, done ? String(user.id || '') : null, id).run();
    const changed = r && r.meta ? r.meta.changes : undefined;
    if (changed === 0) return json({ error: 'not_found', message: '沒有這個回報' }, 404);
    return json({ ok: true, id, status: done ? 'done' : 'new' });
  }
  return json({ error: 'method' }, 405);
}
