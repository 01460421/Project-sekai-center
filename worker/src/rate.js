import { allowOrigin, corsHeaders, preflight } from './cors.js';
/* 全站滿意度評分（前端 js/rate.js；後台「滿意度」分頁 js/admrate.js）。
   - POST /rate  { stars: 1～5（必填）, likes: [區塊代號…], improves: [區塊代號…], comment: 選填（最多 500 字）,
                   cid: 這台瀏覽器的匿名亂數（選填，16～64 個英數 _-）, page, lang, ver: 程式版本, plat: phone|tablet|desktop|pwa|twa }
     只收本站 Origin（本機開發的 localhost 也放行，同 /report、/survey）；不看 cookie、不存帳號。
     星數、區塊代號、留言長度不合格整份回 400；頁面、語言、版本、平台這些附帶資訊不合格就當沒帶（存 null），不擋評分。
     「一個人」用 cid 認（沒有 cid 就用 IP）：cid 與 IP 都只存加了 SESSION_SECRET 當鹽的雜湊，無法還原。
     同一個人 30 天內再評一次：舊的那筆標成 replaced（統計不算），以新的為準；超過 30 天就是新的一筆。
     限流：同一個 IP 雜湊 24 小時內 3 次（含覆蓋舊評分的）；全站每小時 600 次（換 IP 洗版的保險）。
   - GET /rate/stats?limit=&before=&weeks=   管理用（權限同 /report/list：登入且 is_admin）
       近 30／90 天與全部：平均、1～5 星分布、份數；最近 N 週（預設 12）每週的份數與平均；
       近 90 天「最喜歡」「最想改進」各區塊被勾的次數、平台分布；留言（新的在前，before＝上一頁最後一筆的 id）。
   D1 表 site_rating 第一次用到時才建（CREATE TABLE IF NOT EXISTS，同 reports、survey_resp），不用手動跑 migration；
   也不列在 dashboard.js 的 MIGRATIONS（那裡只列 worker/sql/ 底下的檔），後台「系統健康」不會把它當成缺 migration。 */

export const AREAS = ['event', 'gacha', 'music', 'karaoke', 'db', 'calc', 'story', 'ui', 'speed', 'other'];
export const PLATS = ['phone', 'tablet', 'desktop', 'pwa', 'twa'];
export const MAX_COMMENT = 500, MAX_BODY = 8 * 1024, PER_DAY = 3, ALL_PER_HOUR = 600, REPLACE_DAYS = 30;
const DAY = 86400e3, WEEK = 7 * DAY, TZ = 8 * 3600e3;   // 週的切法：台灣時間週一 00:00

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS site_rating (
      id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL, uid TEXT NOT NULL, ip TEXT NOT NULL,
      stars INTEGER NOT NULL, likes TEXT, improves TEXT, comment TEXT, page TEXT, lang TEXT, ver TEXT, plat TEXT,
      replaced INTEGER NOT NULL DEFAULT 0)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS site_rating_ip_at ON site_rating(ip, created_at)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS site_rating_uid_at ON site_rating(uid, created_at)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS site_rating_at ON site_rating(replaced, created_at)').run())
      /* st：使用者勾了「附上目前頁面狀態」才有（網址、設定、畫面尺寸，JSON）。後來加的欄，舊表補上 */
      .then(() => db.prepare('ALTER TABLE site_rating ADD COLUMN st TEXT').run().catch(e => { if (!/duplicate column/i.test(String(e && e.message))) throw e; }))
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetRate() { _schema = null; }

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
const ipOf = req => req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);

/* 區塊代號清單：不是陣列、有不認得的代號都算錯（回 null）；重複的只留一個 */
export function cleanAreas(a) {
  if (a == null) return [];
  if (!Array.isArray(a) || a.length > AREAS.length * 2) return null;
  const out = [];
  for (const k of a) {
    if (typeof k !== 'string' || !AREAS.includes(k)) return null;
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

/* 「附上目前頁面狀態」：只收白名單欄位，用來重現問題，不含個資。
   path：網址路徑；q：網址參數（名稱像 token／code／key／email／玩家 id… 的整個丟掉，值截 80 字、最多 12 個）；
   srv、lang、theme、skin、ver：網站設定；vw／vh：視窗、sw／sh：螢幕、dpr：像素比、pwa：是否從主畫面開啟。
   格式不對的欄位當沒帶，整包不合格就回 null（不擋評分）。 */
const SENS = /token|code|key|secret|pass|auth|session|sig|state|email|mail|uid|pid|player/i;
export function cleanState(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const st = {}, s = (v, n, re) => (typeof v === 'string' && v.length <= n && (!re || re.test(v)) ? v : null);
  const i = (v, hi) => (Number.isFinite(+v) && +v > 0 && +v <= hi ? Math.round(+v * 100) / 100 : null);
  const path = s(o.path, 120, /^\/[A-Za-z0-9._~\/-]*$/); if (path) st.path = path;
  if (o.q && typeof o.q === 'object' && !Array.isArray(o.q)) {
    const q = {};
    for (const k of Object.keys(o.q).slice(0, 12)) if (/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(k) && !SENS.test(k) && typeof o.q[k] === 'string') q[k] = clean(o.q[k], 80);
    if (Object.keys(q).length) st.q = q;
  }
  for (const k of ['srv', 'theme', 'skin']) { const v = s(o[k], 16, /^[a-z0-9-]+$/); if (v) st[k] = v; }
  { const v = s(o.lang, 12, /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/); if (v) st.lang = v; }
  { const v = s(o.ver, 24, /^[A-Za-z0-9._-]+$/); if (v) st.ver = v; }
  for (const k of ['vw', 'vh', 'sw', 'sh']) { const v = i(o[k], 20000); if (v) st[k] = Math.round(v); }
  { const v = i(o.dpr, 10); if (v) st.dpr = v; }
  if (o.pwa === true) st.pwa = true;
  return Object.keys(st).length ? st : null;
}

/* 驗證整份評分：回 { error, message } 或 { row } */
export function checkRating(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'bad_json' };
  const stars = b.stars;
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { error: 'bad_stars', message: '請選 1 到 5 顆星' };
  const likes = cleanAreas(b.likes), improves = cleanAreas(b.improves);
  if (!likes || !improves) return { error: 'bad_area', message: '選項不正確' };
  if (b.comment != null && typeof b.comment !== 'string') return { error: 'bad_comment' };
  const comment = clean(b.comment, MAX_COMMENT + 1);
  if (comment.length > MAX_COMMENT) return { error: 'comment_too_long', message: '留言最多 ' + MAX_COMMENT + ' 字' };
  const pick = (v, re) => (typeof v === 'string' && re.test(v) ? v : null);
  return { row: {
    stars, likes: likes.join(','), improves: improves.join(','), comment: comment || null,
    page: pick(b.page, /^[A-Za-z0-9_-]{1,40}$/),
    lang: pick(b.lang, /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/),
    ver: pick(b.ver, /^[A-Za-z0-9._-]{1,24}$/),
    plat: PLATS.includes(b.plat) ? b.plat : null,
    cid: pick(b.cid, /^[A-Za-z0-9_-]{16,64}$/),
    st: cleanState(b.st),
  } };
}

const weekStart = t => { const x = t + TZ, d = new Date(x).getUTCDay(), back = (d + 6) % 7; return x - (x % DAY) - back * DAY - TZ; };   // 台灣時間這週一 00:00
const r2 = v => (v == null || !isFinite(v) ? null : Math.round(v * 100) / 100);

/* 後台統計（純讀；now 可以注入給測試） */
export async function rateStats(db, o = {}) {
  await schema(db);
  const now = o.now || Date.now();
  // 取整：帶小數的 weeks 會讓每週的起點錯位，帶小數的 LIMIT 會讓 SQLite 報錯
  const weeks = Math.max(1, Math.min(52, Math.floor(+o.weeks) || 12));
  const limit = Math.max(1, Math.min(50, Math.floor(+o.limit) || 20));
  const before = Math.max(0, Math.floor(+o.before || 0));
  const win = async days => {
    const r = await db.prepare(`SELECT COUNT(*) AS n, AVG(stars) AS avg, SUM(stars = 1) AS s1, SUM(stars = 2) AS s2, SUM(stars = 3) AS s3, SUM(stars = 4) AS s4, SUM(stars = 5) AS s5
      FROM site_rating WHERE replaced = 0 AND created_at >= ?`).bind(days ? now - days * DAY : 0).first() || {};
    return { n: Number(r.n || 0), avg: r2(r.avg), dist: [r.s1, r.s2, r.s3, r.s4, r.s5].map(x => Number(x || 0)) };
  };
  const [d30, d90, all] = [await win(30), await win(90), await win(0)];
  // 每週：最近 weeks 週（含這週），沒有人評的週也列出來（n=0、avg=null），畫圖才不會跳格
  const w0 = weekStart(now) - (weeks - 1) * WEEK;
  const wr = (await db.prepare('SELECT created_at, stars FROM site_rating WHERE replaced = 0 AND created_at >= ?').bind(w0).all()).results || [];
  const trend = Array.from({ length: weeks }, (_, i) => ({ start: w0 + i * WEEK, n: 0, sum: 0 }));
  for (const r of wr) { const i = Math.floor((r.created_at - w0) / WEEK); if (i >= 0 && i < weeks) { trend[i].n++; trend[i].sum += r.stars; } }
  // 近 90 天：區塊被勾的次數、平台
  const ar = (await db.prepare('SELECT likes, improves, plat FROM site_rating WHERE replaced = 0 AND created_at >= ?').bind(now - 90 * DAY).all()).results || [];
  const likes = {}, improves = {}, plat = {};
  AREAS.forEach(k => { likes[k] = 0; improves[k] = 0; });
  for (const r of ar) {
    String(r.likes || '').split(',').forEach(k => { if (k in likes) likes[k]++; });
    String(r.improves || '').split(',').forEach(k => { if (k in improves) improves[k]++; });
    const p = r.plat || 'unknown'; plat[p] = (plat[p] || 0) + 1;
  }
  // 留言：新的在前，id 當游標
  const cr = (await db.prepare('SELECT id, created_at, stars, comment, likes, improves, page, plat, lang, st FROM site_rating WHERE replaced = 0 AND comment IS NOT NULL'
    + (before ? ' AND id < ?' : '') + ' ORDER BY id DESC LIMIT ?').bind(...(before ? [before, limit + 1] : [limit + 1])).all()).results || [];
  const cn = await db.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE replaced = 0 AND comment IS NOT NULL').first() || {};
  const split = s => (s ? String(s).split(',').filter(Boolean) : []);
  return {
    generated_at: now, d30, d90, all,
    weekly: trend.map(t => ({ start: t.start, n: t.n, avg: t.n ? r2(t.sum / t.n) : null })),
    likes, improves, plat, areas: AREAS,
    comments: cr.slice(0, limit).map(r => ({ id: r.id, at: r.created_at, stars: r.stars, comment: r.comment, likes: split(r.likes), improves: split(r.improves),
      page: r.page || '', plat: r.plat || '', lang: r.lang || '', st: (() => { try { return r.st ? JSON.parse(r.st) : null; } catch (e) { return null; } })() })),
    comments_total: Number(cn.n || 0),
    more: cr.length > limit,
  };
}

/* D1 一時出錯以前是直接丟例外：回的錯誤頁沒有 CORS 標頭，前端只看得到「連線失敗」。接住改回帶 CORS 的 JSON 500 */
export async function handleRate(req, env, url, getUser) {
  const h = Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, corsHeaders(req, env));
  try { return await route(req, env, url, getUser, h); }
  catch (e) {
    console.error('rate', e && e.message);
    return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: h });
  }
}
async function route(req, env, url, getUser, h) {
  const p = url.pathname;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
  if (req.method === 'OPTIONS') return preflight(req, env);
  if (!env.DB) return json({ error: 'no_db' }, 503);

  /* ---------- 使用者送出 ---------- */
  if (p === '/rate') {
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    if (!allowOrigin(req, env)) return json({ error: 'origin' }, 403);
    let body = null;
    try {
      const t = await req.text();
      if (t.length > MAX_BODY) return json({ error: 'too_big' }, 413);
      body = JSON.parse(t);
    } catch (e) { return json({ error: 'bad_json' }, 400); }
    const c = checkRating(body);
    if (c.error) return json({ error: c.error, message: c.message || '' }, 400);
    const row = c.row;
    await schema(env.DB);
    const now = Date.now(), salt = String(env.SESSION_SECRET || '');
    const ip = await sha('rate-ip:' + salt + ':' + ipOf(req));
    const uid = row.cid ? await sha('rate-u:' + salt + ':' + row.cid) : 'ip-' + ip;
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE ip = ? AND created_at >= ?').bind(ip, now - DAY).first();
    if (mine && mine.n >= PER_DAY) return json({ error: 'too_many', message: '今天已經評過好幾次了，明天再來' }, 429);
    const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE created_at >= ?').bind(now - 3600e3).first();
    if (all && all.n >= ALL_PER_HOUR) return json({ error: 'busy', message: '評分量太大，請稍後再試' }, 429);
    /* 兩句放同一個 batch（D1 的 batch 是一筆交易）：以前分開跑，舊的標成 replaced 之後新的那筆寫入失敗，
       這個人的評分就整個從統計裡消失 */
    const [old] = await env.DB.batch([
      env.DB.prepare('UPDATE site_rating SET replaced = 1 WHERE uid = ? AND replaced = 0 AND created_at >= ?').bind(uid, now - REPLACE_DAYS * DAY),
      env.DB.prepare('INSERT INTO site_rating (created_at, uid, ip, stars, likes, improves, comment, page, lang, ver, plat, st) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(now, uid, ip, row.stars, row.likes || null, row.improves || null, row.comment, row.page, row.lang, row.ver, row.plat, row.st ? JSON.stringify(row.st) : null),
    ]);
    const replaced = !!(old && old.meta && old.meta.changes);
    return json({ ok: true, replaced });
  }

  /* ---------- 管理用：權限同 /report/list（report.js） ---------- */
  if (p !== '/rate/stats') return json({ error: 'not_found' }, 404);
  const user = await getUser();
  if (!user) return json({ error: 'not_signed_in', message: '請先登入' }, 403);
  if (!user.is_admin) return json({ error: 'not_admin', message: '沒有管理員權限' }, 403);
  if (req.method !== 'GET') return json({ error: 'method' }, 405);
  const q = url.searchParams;
  return json(await rateStats(env.DB, { limit: q.get('limit'), before: q.get('before'), weeks: q.get('weeks') }));
}
