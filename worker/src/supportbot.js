import { getThread, addPost, setThreadFlag, addEvent } from './db.js';
import { supportMailOk } from './mail.js';
/* 每日客服排程（Claude Code 的排程工作）讀客服留言、處理完回覆用的端點。不看 cookie，只認一把金鑰：
   - 請求帶 x-support-token: <SUPPORT_BOT_TOKEN>（Cloudflare secret 或後台「金鑰」都能設；沒設＝整個關閉）。
   - GET  /api/bot/support?days=3   最近 N 天（1～30）有動靜的客服留言串（含每一則回覆）＋問卷留言。
     不回 email；作者只給暱稱（沒暱稱就寫「會員」）。
   - POST /api/bot/support/reply { id, body, solve }   以「客服機器人」身分回覆（掛在第一位管理員名下，
     內文前面標【客服機器人】），通知留言的人；solve=true 順便標成已解決。
   只碰 kind='support' 的串，不能拿來在公開討論區發文。 */
const DAY = 86400;
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

function tokenOk(req, env) {
  const want = String(env.SUPPORT_BOT_TOKEN || ''), got = String(req.headers.get('x-support-token') || '');
  if (want.length < 24 || got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ got.charCodeAt(i);   // 定時比較，不給時間差線索
  return d === 0;
}
const who = r => (r.name && String(r.name).trim()) || '會員';

export async function handleSupportBot(req, env, url) {
  if (!env.SUPPORT_BOT_TOKEN) return json({ error: 'disabled' }, 404);
  if (!tokenOk(req, env)) return json({ error: 'unauthorized' }, 401);
  if (!env.DB) return json({ error: 'no_db' }, 503);
  const p = url.pathname;

  if (p === '/api/bot/support' && req.method === 'GET') {
    const days = Math.min(30, Math.max(1, parseInt(url.searchParams.get('days'), 10) || 3));
    const since = Math.floor(Date.now() / 1000) - days * DAY;
    const ts = (await env.DB.prepare(`SELECT t.id, t.title, t.body, t.created_at, t.updated_at, t.solved, t.locked, u.name, u.is_admin
      FROM threads t JOIN users u ON u.id = t.user_id WHERE t.deleted = 0 AND t.kind = 'support' AND t.updated_at >= ?
      ORDER BY t.updated_at DESC LIMIT 50`).bind(since).all()).results || [];
    const threads = [];
    for (const t of ts) {
      const ps = (await env.DB.prepare(`SELECT p.id, p.body, p.created_at, p.via_ai, u.name, u.is_admin FROM posts p JOIN users u ON u.id = p.user_id
        WHERE p.thread_id = ? AND p.deleted = 0 ORDER BY p.created_at LIMIT 100`).bind(t.id).all()).results || [];
      const last = ps[ps.length - 1];
      threads.push({ id: t.id, title: t.title, body: t.body, author: who(t), created_at: t.created_at, updated_at: t.updated_at,
        solved: !!t.solved, locked: !!t.locked,
        waiting: !t.solved && (!last || !last.is_admin),       // 最後一則不是管理員（或還沒人回）＝等我們回
        posts: ps.map(x => ({ id: x.id, by: who(x), admin: !!x.is_admin, body: x.body, at: x.created_at })) });
    }
    let survey = [];
    try {
      survey = ((await env.DB.prepare('SELECT note, created_at FROM survey_resp WHERE note IS NOT NULL AND created_at >= ? ORDER BY id DESC LIMIT 50')
        .bind(since * 1000).all()).results || []).map(r => ({ note: r.note, at: Math.floor(r.created_at / 1000) }));
    } catch (e) {}   // 還沒有人填過問卷時沒有這張表
    return json({ days, threads, survey });
  }

  if (p === '/api/bot/support/reply' && req.method === 'POST') {
    let b = null; try { b = await req.json(); } catch (e) { return json({ error: 'bad_json' }, 400); }
    const id = String((b && b.id) || '').slice(0, 64), body = String((b && b.body) || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 2000);
    if (!id || body.length < 2) return json({ error: 'bad_req' }, 400);
    const t = await getThread(env.DB, id);
    if (!t || t.kind !== 'support') return json({ error: 'not_found' }, 404);
    if (t.locked) return json({ error: 'locked' }, 409);
    const admin = await env.DB.prepare('SELECT id FROM users WHERE is_admin = 1 ORDER BY created_at LIMIT 1').first();
    if (!admin) return json({ error: 'no_admin' }, 503);
    const pid = await addPost(env.DB, admin.id, id, '【客服機器人】' + body, false, null);
    if (b && b.solve && !t.solved) await setThreadFlag(env.DB, id, 'solved', true);
    try {
      /* 留言的人開了 Email 而且勾了「客服回覆」才寄信（見 mail.js 的 supportMailOk），否則純站內 */
      await addEvent(env.DB, { watch_id: 'qa:' + id, user_id: t.user_id, no_mail: (await supportMailOk(env.DB, t.user_id)) ? 0 : 1,
        title: '你的客服留言有新回覆：' + String(t.title).slice(0, 40), body: '客服機器人：' + body.slice(0, 200) });
    } catch (e) {}
    return json({ ok: true, id: pid, solved: !!(b && b.solve) || !!t.solved });
  }
  return json({ error: 'not_found' }, 404);
}
