/* 站內公告：後台寫一則短訊息，網站頁首下方顯示一條橫幅。可以只給某個伺服器（台服／日服）、某些介面語言看。

   - GET /ann                公開、只讀：目前生效中的公告（enabled、在起訖時間內），邊緣快取 60 秒，
                             前端（js/siteann.js）再依自己的伺服器與語言篩選。
   - GET /admin/ann          管理員：全部公告（含停用、過期、未開始）
   - POST /admin/ann         管理員：新增或修改 { id?, text, link, level, srv:[tw|jp], langs:[zh-TW|en|ja], start, end, enabled }
                             srv／langs 空陣列＝全部；start／end 是毫秒時間戳，0／空＝不限。
   - POST /admin/ann/del     管理員：{ id } 刪除
   文字只存純文字（最多 200 字），前端用 textContent 顯示；連結只收 https:// 或本站相對路徑。
   D1 表第一次用到時才建（同 site_rating）。 */

export const SRVS = ['tw', 'jp'];
export const LANGS = ['zh-TW', 'en', 'ja'];
const LEVELS = ['info', 'warn'];
const MAX_TEXT = 200, MAX_ACTIVE = 20;

let _schema = null;
export function annSchema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS site_ann (
      id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', level TEXT NOT NULL DEFAULT 'info',
      srv TEXT NOT NULL DEFAULT '', langs TEXT NOT NULL DEFAULT '', start_at INTEGER NOT NULL DEFAULT 0, end_at INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, by_user TEXT NOT NULL DEFAULT '')`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetAnn() { _schema = null; }

const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, n);
const list = (a, allow) => (Array.isArray(a) ? [...new Set(a.map(String).filter(x => allow.includes(x)))] : []).join(',');
const ms = v => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x > 0 ? x : 0; };

/* 連結：https 網址或本站的相對路徑（/xxx、app.html?…）；其他（javascript:、data:…）一律丟掉 */
export function cleanLink(v) {
  const s = clean(v, 300);
  if (!s) return '';
  if (/^https:\/\/[^\s"'<>]+$/i.test(s)) return s;
  // 「/\\evil.com」瀏覽器會當成「//evil.com」（跳到站外），跟 // 一起擋
  if (/^\/(?![\/\\])[^\s"'<>]*$/.test(s) || /^[a-z0-9-]+\.html(?:[?#][^\s"'<>]*)?$/i.test(s)) return s;
  return '';
}

export function cleanAnn(b) {
  if (!b || typeof b !== 'object') return { error: 'bad_json' };
  const text = clean(b.text, MAX_TEXT);
  if (text.length < 2) return { error: 'bad_text', message: '公告內容至少 2 個字' };
  const start = ms(b.start), end = ms(b.end);
  if (start && end && end <= start) return { error: 'bad_range', message: '結束時間要在開始時間之後' };
  return { row: { text, link: cleanLink(b.link), level: LEVELS.includes(b.level) ? b.level : 'info', srv: list(b.srv, SRVS), langs: list(b.langs, LANGS),
    start_at: start, end_at: end, enabled: b.enabled === false ? 0 : 1 } };
}
const shape = r => ({ id: r.id, text: r.text, link: r.link, level: r.level, srv: r.srv ? r.srv.split(',') : [], langs: r.langs ? r.langs.split(',') : [],
  start: r.start_at || 0, end: r.end_at || 0, enabled: !!r.enabled, updated_at: r.updated_at });

/* 給前端：某個伺服器＋語言看得到哪幾則（前端也用同一套規則，這裡給測試與 AI 快照用） */
export function annFor(rows, srv, lang, t) {
  const now = t || Date.now();
  return (rows || []).filter(a => a.enabled !== false && (!a.start || a.start <= now) && (!a.end || a.end > now)
    && (!a.srv.length || a.srv.includes(srv)) && (!a.langs.length || a.langs.includes(lang)));
}

export async function handleAnnPublic(req, env) {
  const h = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'GET' } });
  if (req.method !== 'GET') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: h });
  if (!env.DB) return new Response(JSON.stringify({ ann: [] }), { headers: h });
  let rows;
  try {
    await annSchema(env.DB);
    const now = Date.now();
    rows = (await env.DB.prepare(`SELECT * FROM site_ann WHERE enabled = 1 AND (start_at = 0 OR start_at <= ?) AND (end_at = 0 OR end_at > ?)
      ORDER BY id DESC LIMIT ?`).bind(now, now, MAX_ACTIVE).all()).results || [];
  } catch (e) {
    /* D1 出錯以前直接丟例外（錯誤頁沒有 CORS 標頭）；改回 503，而且不能快取，免得錯誤被邊緣留 60 秒 */
    console.error('ann', e && e.message);
    return new Response(JSON.stringify({ error: 'db' }), { status: 503, headers: { ...h, 'cache-control': 'no-store' } });
  }
  return new Response(JSON.stringify({ ann: rows.map(shape).map(({ updated_at, enabled, ...x }) => x) }), { headers: h });
}

/* 管理員（admin.js 已經檢查過身分與 Origin）。回 null＝不是這裡的路。 */
export async function handleAnnAdmin(req, env, url, user, body, json) {
  const p = url.pathname, db = env.DB;
  if (p !== '/admin/ann' && p !== '/admin/ann/del') return null;
  await annSchema(db);
  if (p === '/admin/ann' && req.method === 'GET') {
    const rows = (await db.prepare('SELECT * FROM site_ann ORDER BY id DESC LIMIT 100').all()).results || [];
    return json({ ann: rows.map(shape), srvs: SRVS, langs: LANGS });
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (p === '/admin/ann/del') {
    const id = Math.floor(Number(body && body.id));
    if (!(id > 0)) return json({ error: 'bad_id' }, 400);
    await db.prepare('DELETE FROM site_ann WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  const c = cleanAnn(body);
  if (c.error) return json(c, 400);
  const r = c.row, t = Date.now(), id = Math.floor(Number(body.id));
  if (id > 0) {
    const res = await db.prepare(`UPDATE site_ann SET text = ?, link = ?, level = ?, srv = ?, langs = ?, start_at = ?, end_at = ?, enabled = ?, updated_at = ?, by_user = ? WHERE id = ?`)
      .bind(r.text, r.link, r.level, r.srv, r.langs, r.start_at, r.end_at, r.enabled, t, user.id, id).run();
    if (res && res.meta && res.meta.changes === 0) return json({ error: 'not_found' }, 404);
    return json({ ok: true, id });
  }
  const res = await db.prepare(`INSERT INTO site_ann (text, link, level, srv, langs, start_at, end_at, enabled, created_at, updated_at, by_user) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(r.text, r.link, r.level, r.srv, r.langs, r.start_at, r.end_at, r.enabled, t, t, user.id).run();
  return json({ ok: true, id: (res && res.meta && res.meta.last_row_id) || null });
}
