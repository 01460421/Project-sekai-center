/* 帳號免審核的回歸測試：每條建立帳號的路徑都直接 approved、舊的 pending 自動升級、rejected 不被復活、
   存玩家 ID 不排審核也不打 AI、AI 額度不變。D1 用 node:sqlite 模擬。跑法：node worker/test/autopass.mjs */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { bridgeHeaders } from '../src/bridge.js';
import { signToken } from '../src/auth.js';
import { caps } from '../src/hi.js';
import { sanitizeNote, wordHasNonce, runApplyReview } from '../src/review.js';
import { createDiscordUser, claimSignup } from '../src/db.js';
import worker from '../src/index.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); } };

const sq = new DatabaseSync(':memory:'); sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const W = 'https://games.test', SITE = 'https://project-sekai-center.com', SECRET = 'test-secret';
const env = { DB, SESSION_SECRET: 'h-secret', CAIBOT_BRIDGE_SECRET: SECRET, CAIBOT_API_BASE: 'https://bot.test', ANTHROPIC_API_KEY: 'k', AI_OPS_USER: '20',
  DISCORD_CLIENT_ID: 'c', DISCORD_CLIENT_SECRET: 's', GOOGLE_CLIENT_ID: 'gc', GOOGLE_CLIENT_SECRET: 'gs', OAUTH_BASE: W, SITE_BASE: SITE, COOKIE_DOMAIN: '.project-sekai-center.com', ADMIN_EMAIL: 'boss@x' };

let discordMe = null, googleProf = null, profile = null;
const seen = [];
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async u => {
  const s = String(u instanceof Request ? u.url : u); seen.push(s);
  if (s.startsWith('https://discord.com/api/oauth2/token')) return J({ access_token: 'AT' });
  if (s.startsWith('https://discord.com/api/users/@me/guilds')) return J([]);
  if (s.startsWith('https://discord.com/api/users/@me')) return J(discordMe);
  if (s.startsWith('https://oauth2.googleapis.com/token')) return J({ id_token: 'x.' + Buffer.from(JSON.stringify(googleProf)).toString('base64url') + '.y' });
  if (s.startsWith('https://api.hisekai.org/tw/user/')) { if (!profile) throw new TypeError('fetch failed'); return J(profile.body, profile.status); }
  throw new TypeError('fetch failed');
};
const aiCalls = () => seen.filter(s => !/discord\.com|googleapis\.com\/token|hisekai\.org/.test(s) && /anthropic|generativelanguage|relay|messages/i.test(s));

const U = id => sq.prepare('SELECT * FROM users WHERE id = ?').get(id);
const nowS = () => Math.floor(Date.now() / 1000);
const n = (sql, ...a) => sq.prepare(sql).get(...a).n;
const ck = async id => 'sekai_session=' + await signToken('h-secret', { u: id, v: 0, e: nowS() + 3600 });
const add = (id, status, o = {}) => sq.prepare('INSERT INTO users (id, google_sub, email, name, status, is_admin, reviewed_by, apply_uid, apply_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
  .run(id, 'g-' + id, id + '@x', id, status, o.admin || 0, o.by || null, o.uid || null, o.note || null, nowS(), nowS());
let ipN = 1;
async function send(method, path, { cookie, body, ip = '9.9.9.' + (ipN++), e = env } = {}) {
  const h = { Origin: SITE, 'CF-Connecting-IP': ip };
  if (cookie) h.Cookie = cookie;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const r = await worker.fetch(new Request(W + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' }), e);
  let j = null; try { j = await r.clone().json(); } catch (x) {}
  return { r, j, status: r.status };
}
const cookiesOf = r => r.headers.getSetCookie();
const sessionOf = r => { for (const c of cookiesOf(r)) { const m = c.match(/sekai_session=([^;]+)/); if (m) return 'sekai_session=' + m[1]; } return null; };
let lastCb = null;
async function oauth(prov, ip) {
  const a = await worker.fetch(new Request(W + '/auth/' + prov + '?r=/app.html', { redirect: 'manual' }), env);
  const state = new URL(a.headers.get('location')).searchParams.get('state');
  const jar = cookiesOf(a).find(c => c.startsWith('oauth_n=')).split(';')[0];
  return sessionOf(await worker.fetch(new Request(W + '/auth/' + prov + '/callback?code=OK&state=' + encodeURIComponent(state), { headers: { Cookie: jar, ...(ip ? { 'CF-Connecting-IP': ip } : {}) } }), env).then(r => (lastCb = r)));
}
async function bot(body) {
  const raw = JSON.stringify(body), h = await bridgeHeaders(SECRET, { method: 'POST', pathq: '/car/qqbind', ident: '', ip: 'bot', body: new TextEncoder().encode(raw) });
  return (await worker.fetch(new Request(W + '/car/qqbind', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: raw }), env)).json();
}

console.log('新帳號：每條路徑建立後就能用');
const fresh = {};
{
  googleProf = { sub: 'g1', email: 'new@x', name: 'G', email_verified: true };
  fresh.google = await oauth('google');
  discordMe = { id: '777', username: 'D' };
  fresh.discord = await oauth('discord');
  const s = await send('POST', '/auth/qq/start', { body: { purpose: 'register', username: 'alice01', password: 'alicepass1' } });
  const a = await bot({ code: s.j.code, g: 'G1', m: 'M1', name: 'Q' });
  await bot({ code: (a.text.match(/\/网页 (\d{6})/) || [])[1], g: 'G1', m: 'M1', name: 'Q' });
  fresh.qq = sessionOf((await send('GET', '/auth/qq/poll?k=' + s.j.k)).r);
  fresh.password = sessionOf((await send('POST', '/auth/password/login', { body: { username: 'alice01', password: 'alicepass1' } })).r);
  for (const [k, cookie] of Object.entries(fresh)) {
    const me = cookie ? (await send('GET', '/api/me', { cookie })).j.user : null, u = me && U(me.id);
    ok(me && me.status === 'approved' && u.status === 'approved' && u.reviewed_by === 'system:auto' && u.reviewed_at > 0 && !u.apply_uid, k + '：approved、reviewed_by=system:auto、沒填玩家 ID', u);
    ok((await send('GET', '/api/watches', { cookie })).status === 200, k + '：登入就能用訂閱');
  }
  ok(n("SELECT COUNT(*) AS n FROM users WHERE is_admin=1") === 0, '新帳號不會變成管理員');
  googleProf = { sub: 'g-boss', email: 'boss@x', name: 'B', email_verified: true };
  await oauth('google');
  const b = sq.prepare("SELECT * FROM users WHERE google_sub='g-boss'").get();
  ok(b.is_admin === 1 && b.status === 'approved', 'ADMIN_EMAIL 照舊是管理員');
}

console.log('既有的 pending：載入 session 就升級，rejected 不動');
{
  add('old', 'pending'); add('rej', 'rejected', { by: 'boss' }); add('man', 'approved', { by: 'boss' });
  const me = (await send('GET', '/api/me', { cookie: await ck('old') })).j.user;
  ok(me.status === 'approved' && U('old').status === 'approved' && U('old').reviewed_by === 'system:auto', '第一次請求就是 approved', me);
  const r = (await send('GET', '/api/me', { cookie: await ck('rej') })).j.user;
  ok(r.status === 'rejected' && U('rej').status === 'rejected' && U('rej').reviewed_by === 'boss', 'rejected 保持拒絕', U('rej'));
  const w = await send('GET', '/api/watches', { cookie: await ck('rej') });
  ok(w.status === 403 && w.j.status === 'rejected', 'rejected 不能用功能', w.j);
  await send('GET', '/api/me', { cookie: await ck('man') });
  ok(U('man').reviewed_by === 'boss', '人工核准過的不改 reviewed_by');
  googleProf = { sub: 'g-rej', email: 'rej@x', name: 'rej', email_verified: true };
  const c = await oauth('google');
  ok(U('rej').status === 'rejected' && (await send('GET', '/api/watches', { cookie: c })).status === 403, 'rejected 重新登入還是拒絕');
}

console.log('管理員停權與恢復');
{
  add('adm', 'approved', { admin: 1 }); add('t1', 'approved', { by: 'system:auto' });
  const cookie = await ck('adm'), rv = (id, status) => send('POST', '/admin/users/review', { cookie, body: { id, status } });
  ok((await rv('t1', 'rejected')).status === 200 && U('t1').status === 'rejected', '停權');
  ok((await send('GET', '/api/watches', { cookie: await ck('t1') })).status === 403 && U('t1').status === 'rejected', '停權後開站不會被升回來');
  ok((await rv('t1', 'approved')).status === 200 && U('t1').status === 'approved' && U('t1').reviewed_by === 'adm', '恢復');
  ok((await rv('t1', 'pending')).status === 400 && U('t1').status === 'approved', '不能再設成 pending');
  ok((await send('POST', '/admin/tasks', { cookie, body: { title: 'x', action: 'review_apply' } })).status === 400, '不能再排 review_apply');
}

console.log('存玩家 ID：不排審核、不通知、不打 AI，查不到也不卡');
{
  const UID = '7000000000000000001', cookie = fresh.google, id = (await send('GET', '/api/me', { cookie })).j.user.id;
  const next = () => sq.prepare('UPDATE users SET last_apply_at=NULL WHERE id=?').run(id);
  const ev0 = n('SELECT COUNT(*) AS n FROM events');
  profile = { status: 404, body: {} };
  let r = await send('POST', '/api/apply', { cookie, body: { uid: UID, note: '你好' } });
  ok(r.status === 200 && r.j.status === 'approved' && r.j.check.exists === 'no' && U(id).apply_uid === UID && U(id).status === 'approved', '查無帳號：存好、帳號照用', r.j);
  next(); profile = null;
  r = await send('POST', '/api/apply', { cookie, body: { uid: UID } });
  ok(r.status === 200 && r.j.check.exists === 'unknown' && U(id).status === 'approved', '對方站台掛了：存好、帳號照用', r.j);
  r = await send('POST', '/api/apply', { cookie, body: { uid: UID } });
  ok(r.status === 429, '冷卻還在');
  next();
  ok((await send('POST', '/api/apply', { cookie, body: { uid: '123' } })).status === 400, '格式不對照擋');
  profile = { status: 200, body: { user: { rank: 200 }, userProfile: { word: '' }, totalPower: { totalPower: 1 } } };
  r = await send('POST', '/api/apply', { cookie, body: { uid: UID } });
  ok(r.j.check.exists === 'yes' && (await send('GET', '/api/me', { cookie })).j.user.apply_uid === UID, '查得到');
  const v = await send('POST', '/api/apply/verify-start', { cookie, body: {} });
  profile = { status: 200, body: { user: { rank: 200 }, userProfile: { word: '<#9cf>' + v.j.nonce } } };
  const c = await send('POST', '/api/apply/verify-check', { cookie, body: {} });
  ok(c.j.matched === true && U(id).game_uid === UID, '驗證碼綁定照舊', c.j);
  ok((await send('POST', '/api/apply', { cookie: await ck('rej'), body: { uid: UID } })).status === 403 && !U('rej').apply_uid && U('rej').status === 'rejected', 'rejected 不能靠存 ID 復活');
  ok(n("SELECT COUNT(*) AS n FROM tasks WHERE action='review_apply'") === 0, '沒有排 review_apply');
  ok(n('SELECT COUNT(*) AS n FROM events') === ev0, '沒有通知管理員');
  ok(aiCalls().length === 0, '沒有打 AI', aiCalls());
}

console.log('建立帳號的 IP 上限：同一個網路一天 8 個，重新登入不受影響');
{
  const users = () => n('SELECT COUNT(*) AS n FROM users'), slots = ip => n("SELECT COUNT(*) AS n FROM login_fail WHERE kind='signup' AND k=?", ip);
  const g = (i, ip) => { googleProf = { sub: 'lim' + i, email: 'lim' + i + '@x', name: 'L' + i, email_verified: true }; return oauth('google', ip); };
  const dc = (i, ip) => { discordMe = { id: 'limd' + i, username: 'LD' + i }; return oauth('discord', ip); };
  const IP = '7.7.7.7'; let all = true; const u0 = users();
  for (let i = 0; i < 4; i++) { all = !!(await g(i, IP)) && all; all = !!(await dc(i, IP)) && all; }
  ok(all && users() === u0 + 8, '前 8 個都建得起來（Google、Discord 合計）');
  for (const [k, f] of [['Google', g], ['Discord', dc]]) {
    const c = await f('x', IP), body = await lastCb.text();
    ok(!c && users() === u0 + 8 && /auth_error=signup_limit/.test(body), k + ' 第 9 個：不建帳號、不發 session、有說明');
  }
  all = true; for (let i = 0; i < 4; i++) { all = !!(await g(i, IP)) && !!(await dc(i, IP)) && all; }
  ok(all && slots(IP) === 8, '同網路已有帳號的人照常登入，也不佔名額', slots(IP));
  googleProf = { sub: 'g-boss2', email: 'boss@x', name: 'B2', email_verified: true };
  ok(!!(await oauth('google', IP)), 'ADMIN_EMAIL 不受上限');
  const st = await send('POST', '/auth/qq/start', { ip: IP, body: { purpose: 'register', username: 'limqq01', password: 'alicepass1' } });
  ok(st.status === 429, 'QQ 註冊一開始就擋', st.j);
  ok((await send('POST', '/auth/qq/start', { ip: IP, body: { purpose: 'reset', username: 'alice01' } })).status === 200, '重設密碼不受影響');
  ok(!!(await g('y', '7.7.7.8')), '別的網路可以');
  const v6 = i => '2001:db8:1:2::' + i; for (let i = 0; i < 8; i++) await g('v' + i, v6(i + 1));
  ok(!(await g('v9', v6(99))) && !!(await g('v9', '2001:db8:1:3::1')), 'IPv6 以 /64 計');
  sq.prepare("UPDATE login_fail SET at = at - 86401 WHERE kind='signup' AND k=?").run(IP);
  ok(!!(await g('x', IP)), '過 24 小時就恢復');
  const u1 = users(), r = await Promise.all(Array.from({ length: 12 }, (_, i) => createDiscordUser(DB, { id: 'par' + i, username: 'p' }, '6.6.6.6')));
  ok(users() === u1 + 8 && r.filter(x => x.limited).length === 4, '同時建 12 個也只成 8 個');
  sq.prepare("DELETE FROM login_fail WHERE kind='signup'").run();
  await createDiscordUser(DB, { id: 'par0', username: 'p' }, '6.6.6.6');
  ok(slots('6.6.6.6') === 0, '同一個身分兩個分頁同時完成：沒建成的還回名額');
  // QQ：從發碼到確認之間名額用完，也不能建成
  const s = await send('POST', '/auth/qq/start', { ip: '5.5.5.5', body: { purpose: 'register', username: 'limqq02', password: 'alicepass1' } });
  for (let i = 0; i < 8; i++) await claimSignup(DB, '5.5.5.5');
  const a = await bot({ code: s.j.code, g: 'G1', m: 'M9', name: 'Q9' }), u2 = users();
  await bot({ code: (a.text.match(/\/网页 (\d{6})/) || [])[1], g: 'G1', m: 'M9', name: 'Q9' });
  const pl = (await send('GET', '/auth/qq/poll?k=' + s.j.k)).j;
  ok(users() === u2 && pl.status === 'fail' && pl.reason === 'signup_limit' && !!pl.message, 'QQ 最後一步也看上限', pl);
}

console.log('提問所：開放給所有登入者後，間隔與長度還在');
{
  add('qa1', 'approved', { by: 'system:auto' });
  const cookie = await ck('qa1'), post = i => send('POST', '/api/qa', { cookie, body: { kind: 'question', title: '標題' + i, body: '內文' + i } });
  const r = await Promise.all([0, 1, 2, 3, 4].map(post));
  ok(r.filter(x => x.status === 200).length === 1 && r.filter(x => x.status === 429).length === 4 && n("SELECT COUNT(*) AS n FROM threads WHERE user_id='qa1'") === 1, '同時送 5 篇只成一篇', r.map(x => x.status));
  const id = sq.prepare("SELECT id FROM threads WHERE user_id='qa1'").get().id;
  ok((await send('POST', '/api/qa/' + id + '/reply', { cookie, body: { body: '回覆' } })).status === 429, '回覆跟發文共用間隔');
  sq.prepare("UPDATE threads SET created_at = created_at - 61 WHERE id=?").run(id);
  const rp = await Promise.all([0, 1, 2].map(i => send('POST', '/api/qa/' + id + '/reply', { cookie, body: { body: '回覆' + i } })));
  ok(rp.filter(x => x.status === 200).length === 1 && sq.prepare('SELECT reply_count AS c FROM threads WHERE id=?').get(id).c === 1, '同時送 3 則回覆只成一則，計數正確', rp.map(x => x.status));
  sq.prepare("UPDATE posts SET created_at = created_at - 61").run();
  await send('POST', '/api/qa', { cookie, body: { kind: 'question', title: 'x'.repeat(500), body: '看\u200b不\u{E0041}見' + 'y'.repeat(9000) } });
  const t = sq.prepare("SELECT title, body FROM threads WHERE user_id='qa1' AND id<>?").get(id);
  ok(t && t.title.length <= 80 && t.body.length <= 4000 && t.body.startsWith('看不見'), '長度與不可見字元清理', t && [t.title.length, t.body.length]);
  ok((await send('POST', '/api/qa', { cookie: await ck('rej'), body: { kind: 'question', title: '標題', body: '內文' } })).status === 403, '停權不能發文');
  ok((await send('POST', '/api/qa', { body: { kind: 'question', title: '標題', body: '內文' } })).status === 401, '沒登入不能發文');
}

console.log('已排隊的 review_apply 與排程');
{
  add('q1', 'approved', { by: 'boss', uid: '7000000000000000009', note: '想算倍率' }); add('q2', 'pending', { note: '想算倍率' }); add('q3', 'pending'); add('q4', 'rejected', { by: 'boss', note: 'x' });
  ok(/略過/.test(await runApplyReview(env, 'q1')) && U('q1').reviewed_by === 'boss' && /略過/.test(await runApplyReview(env, 'q4')) && U('q4').status === 'rejected', 'runApplyReview：approved、rejected 都略過');
  for (const id of ['q1', 'q2', 'q4']) sq.prepare("INSERT INTO tasks (id, user_id, title, action, params, run_at, repeat_s, status, created_at, updated_at) VALUES (?,?,'申請自動審核','review_apply',?,0,0,'pending',?,?)").run('t-' + id, id, JSON.stringify({ user_id: id }), nowS(), nowS());
  const ev0 = n('SELECT COUNT(*) AS n FROM events WHERE watch_id LIKE ?', 'apply:%'), ps = [], err = console.error; seen.length = 0;
  console.error = () => {};   // 假環境沒有外部服務，其他排程工作的失敗訊息不看
  try { await worker.scheduled({}, env, { waitUntil: p => ps.push(p) }); await Promise.all(ps); } finally { console.error = err; }
  const T = sq.prepare("SELECT status, attempts, last_error FROM tasks WHERE action='review_apply'").all();
  ok(T.length === 3 && T.every(t => t.status === 'done' && !t.last_error), '三筆都正常結束', T);
  ok(U('q2').status === 'approved' && U('q3').status === 'approved' && U('q3').reviewed_by === 'system:auto' && n("SELECT COUNT(*) AS n FROM users WHERE status='pending'") === 0, 'cron 把沒再登入的 pending 也升級');
  ok(U('q4').status === 'rejected' && U('rej').status === 'rejected' && U('q1').reviewed_by === 'boss', 'cron 不動 rejected 與人工核准');
  ok(aiCalls().length === 0 && n("SELECT COUNT(*) AS n FROM admin_log WHERE kind='review'") === 0, '沒有打 AI、沒有審核費用', aiCalls());
  ok(n('SELECT COUNT(*) AS n FROM events WHERE watch_id LIKE ?', 'apply:%') === ev0, '沒有審核通知');
}

console.log('AI 額度不變');
{
  const auto = await ck('q3'), man = await ck('man'), cap = async (cookie, e) => (await send('GET', '/api/usage', { cookie, e })).j;
  const A = { ...env, AI_OPS_AUTO: '2', AI_CAP_SITE: '50' };
  const a = await cap(auto, A), m = await cap(man, A), d = await cap(auto, env);
  ok(a.cap === 2 && a.probation === true && m.cap === 20 && m.probation === false, '有設 AI_OPS_AUTO：新帳號 2 次、人工核准過的 20 次', [a.cap, m.cap]);
  ok(d.cap === 20 && d.probation === false && d.site.cap === 6000 && a.site.cap === 50, '沒設：一般額度；站台總量照設定', d);
  const ops = []; for (let i = 0; i < 3; i++) ops.push((await send('POST', '/api/ai/op', { cookie: auto, body: {}, e: A })).status);
  ok(ops.join() === '200,200,429', '第 3 次就擋', ops);
  const c = caps({});
  ok(c.guest === 0.1 && c.guestDay === 3 && c.user === 3 && c.qq === 1, 'PRO SEK“AI” 預設額度沒變', c);
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const want = { AI_OPS_USER: '20', AI_CAP_SITE: '1500', HI_GUEST_USD: '0.1', HI_GUEST_DAY_SITE: '3', HI_MONTH_USER: '3', HI_QQ_USD: '1', HI_MONTH_SITE: '100' };
  ok(Object.entries(want).every(([k, v]) => toml.includes(`\n${k} = "${v}"\n`)), 'wrangler.toml 的額度設定沒被放寬');
}

console.log('文字清洗與驗證碼');
ok(sanitizeNote('a\u200b\u200b\u200b\u200bb').suspicious && sanitizeNote('想算倍率').text === '想算倍率' && wordHasNonce('hi <#fac>PSC-AB CD2345', 'PSC-ABCD2345') && !wordHasNonce('x', 'PSC-ABCD2345'), 'sanitizeNote／wordHasNonce 照舊');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
