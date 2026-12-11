import { allowOrigin } from './cors.js';
/* 首頁的二選一問卷（js/survey.js）：匿名收答案，給後台看統計。
   - POST /survey  { v: 版本, a: { 題目代號: 0|1 }, note: 選填文字（最多 300 字）, dev: 'm'|'d' }
     只收本站 Origin；題目代號只收英數小寫（2～16 字）、最多 40 題、答案只能 0 或 1。
     同一個來源（IP 雜湊）每天最多 3 份，免得洗票；不存 IP 原文。
   - 後台 /admin/survey（admin.js）：每題兩個選項各幾票、最近的留言。 */

const MAX_Q = 40, MAX_NOTE = 300, PER_DAY = 3;
const QID = /^[a-z][a-z0-9]{1,15}$/;

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS survey_resp (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ver INTEGER, answers TEXT NOT NULL, note TEXT, dev TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetSurvey() { _schema = null; }

const dayStart = now => { const t = now + 8 * 3600e3; return t - (t % 86400e3) - 8 * 3600e3; };   // 台灣時間今天 00:00
async function ipHash(req) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('survey:' + ip));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* 清理答案：不合格的題目整題丟掉，不整份拒收 */
export function cleanAnswers(a) {
  const out = {};
  if (!a || typeof a !== 'object' || Array.isArray(a)) return out;
  for (const k of Object.keys(a).slice(0, MAX_Q)) {
    const v = a[k];
    if (QID.test(k) && (v === 0 || v === 1)) out[k] = v;
  }
  return out;
}

export async function handleSurvey(req, env) {
  const origin = allowOrigin(req, env);
  const h = { 'content-type': 'application/json; charset=utf-8', vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'POST, OPTIONS'; h['access-control-allow-headers'] = 'content-type'; }
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!origin) return json({ error: 'origin' }, 403);
  if (!env.DB) return json({ error: 'no_db' }, 503);
  let body = null;
  try { const t = await req.text(); if (t.length > 8000) return json({ error: 'too_big' }, 413); body = JSON.parse(t); } catch (e) { return json({ error: 'bad_json' }, 400); }
  const answers = cleanAnswers(body && body.a);
  if (!Object.keys(answers).length) return json({ error: 'empty' }, 400);
  const note = String((body && typeof body.note === 'string' && body.note) || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, MAX_NOTE);
  const dev = body && body.dev === 'm' ? 'm' : body && body.dev === 'd' ? 'd' : '';
  const ver = Math.max(0, Math.min(999, Math.floor(+(body && body.v)) || 0));
  try {
    await schema(env.DB);
    const now = Date.now(), ip = await ipHash(req);
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM survey_resp WHERE ip = ? AND created_at >= ?').bind(ip, dayStart(now)).first();
    if (n && n.n >= PER_DAY) return json({ error: 'too_many' }, 429);
    await env.DB.prepare('INSERT INTO survey_resp (ver, answers, note, dev, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(ver, JSON.stringify(answers), note || null, dev, ip, now).run();
    return json({ ok: true });
  } catch (e) {
    /* D1 出錯以前直接丟例外，回的錯誤頁沒有 CORS 標頭，前端分不出是伺服器壞了還是斷線 */
    console.error('survey', e && e.message);
    return json({ error: 'server_error' }, 500);
  }
}

/* 後台統計：每題 [代號, 選 0 的票數, 選 1 的票數]、總份數、手機／電腦、最近 30 則留言 */
export async function surveyReport(env, days = 90) {
  await schema(env.DB);
  const since = Date.now() - days * 86400e3;
  const rows = (await env.DB.prepare('SELECT answers, note, dev, created_at FROM survey_resp WHERE created_at >= ? ORDER BY id DESC LIMIT 5000').bind(since).all()).results || [];
  /* q 不能帶原型：題目代號 'constructor' 合格，用 {} 會拿到 Object 這個函式當票數陣列，
     票記到全域的 Object 上、這一題也從統計裡消失 */
  const q = Object.create(null), dev = { m: 0, d: 0 };
  const notes = [];
  for (const r of rows) {
    let a = {}; try { a = JSON.parse(r.answers) || {}; } catch (e) {}
    for (const k of Object.keys(a)) { q[k] = q[k] || [0, 0]; q[k][a[k] ? 1 : 0]++; }
    if (r.dev === 'm' || r.dev === 'd') dev[r.dev]++;
    if (r.note && notes.length < 30) notes.push({ note: r.note, at: r.created_at });
  }
  return { n: rows.length, days, dev, q: Object.keys(q).map(k => [k, q[k][0], q[k][1]]), notes };
}
