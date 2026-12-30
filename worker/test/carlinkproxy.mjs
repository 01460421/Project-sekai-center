/* 車隊頁代理（/car/api，car.js proxy）接受 QQ 個人連結（X-Car-Link）的回歸測試。用法：node worker/test/carlinkproxy.mjs
   重點：
   - 合法 token → 轉給機器人，ident = linkIdent（{v:1,uid:0,name,dc:null,dn:null,qq:[{g,m,n}]}），不帶 own；
   - as= 一律拿掉（就算站長 Cookie 一起送、CAIBOT_OWNER=1 也一樣：有標頭就只認 token）；
   - 過期／壞掉／空字串 → 401 link_expired／link_bad／link_missing，附繁中 message，不轉給機器人，也不退回 Cookie 身分；
   - 沒有標頭 → 跟以前一樣：沒登入 need_login 401；登入者 ident 逐位元組不變；
   - OPTIONS 允許 X-Car-Link；跨站、非本站 Origin 的寫入照樣擋；/owner* 照樣擋；
   - /car/gname：機器人說是那個群的 admin 才寫得進去（set_by = qq:<m>），member → 403；
   - 每人每分鐘上限（LINK_PROXY_RATE）。
   D1 用 node:sqlite 模擬；菜根機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { handleCar } from '../src/car.js';
import { LINK_PROXY_RATE } from '../src/carlink.js';
import { signToken } from '../src/auth.js';
import { b64urlJson, bridgeVerify } from '../src/bridge.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };

/* ---------- 假 D1 ---------- */
const sq = new DatabaseSync(':memory:');
sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)) });
const DB = { prepare: sql => mk(sql), batch: async sts => { sq.exec('BEGIN'); try { const o = sts.map(s => s._exec()); sq.exec('COMMIT'); return o; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };

const T = Math.floor(Date.now() / 1000);
sq.prepare('INSERT INTO users (id, name, discord_id, discord_name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
  .run('u-own', '站長', '900000000000000001', 'boss', 1, 'approved', T, T);
const cookie = async id => 'sekai_session=' + await signToken('h-secret', { u: id, v: 0, e: T + 3600 });

/* ---------- token（照 Python 機器人的做法獨立鑄） ---------- */
const SECRET = 'test-secret';
const mint = (payload, secret = SECRET) => {
  const p = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return p + '.' + createHmac('sha256', secret).update('carlink.v1.' + p).digest('base64url');
};
const TOK = mint({ v: 1, g: 'G1', m: 'M1', c: 1, e: T + 3600, n: '小明' });
const TOK_ADMIN = mint({ v: 1, g: 'GA', m: 'MA', c: 1, e: T + 3600, n: '管理' });
const TOK_OLD = mint({ v: 1, g: 'G1', m: 'M1', c: 1, e: T - 5, n: '小明' });
const TOK_FORGED = mint({ v: 1, g: 'G1', m: 'M1', c: 1, e: T + 3600, n: '小明' }, 'wrong-secret');

/* ---------- 假菜根機器人 ---------- */
const SITE = 'https://project-sekai-center.com';
const W = 'https://games.test';
const env = { DB, SESSION_SECRET: 'h-secret', CAIBOT_BRIDGE_SECRET: SECRET, CAIBOT_API_BASE: 'https://bot.test', SITE_BASE: SITE, CAIBOT_OWNER: '1' };
let seen = [];
globalThis.fetch = async (u, init = {}) => {
  const s = String(u instanceof Request ? u.url : u);
  if (!s.startsWith('https://bot.test/')) throw new Error('unexpected network call: ' + s);
  const path = s.slice('https://bot.test'.length);
  const h = {}; new Headers(init.headers).forEach((v, k) => { h[k] = v; });
  const raw = init.body ? new Uint8Array(init.body) : null;
  const ident = h['x-caibot-ident'] ? JSON.parse(Buffer.from(h['x-caibot-ident'], 'base64url').toString('utf8')) : null;
  seen.push({ path, h, method: init.method, raw, body: raw ? new TextDecoder().decode(raw) : '', ident });
  const p = path.split('?')[0];
  if (p === '/api/car/me') {
    const admin = ident && ident.qq && ident.qq[0] && ident.qq[0].g === 'GA';
    return new Response(JSON.stringify({ guilds: [{ gid: 'qqg_abcdef', role: admin ? 'admin' : 'member' }] }), { headers: { 'content-type': 'application/json' } });
  }
  return new Response(JSON.stringify({ ok: true, path }), { headers: { 'content-type': 'application/json' } });
};

async function send(method, path, { link, user, body, origin = SITE, headers = {} } = {}) {
  const h = { 'CF-Connecting-IP': '203.0.113.9', ...headers };
  if (origin) h.Origin = origin;
  if (link !== undefined) h['X-Car-Link'] = link;
  if (user) h.Cookie = await cookie(user);
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const req = new Request(W + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  seen = [];
  const r = await handleCar(req, env, new URL(req.url));
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, j, text, seen, headers: r.headers };
}

const LINK_IDENT = b64urlJson({ v: 1, uid: 0, name: '小明', dc: null, dn: null, qq: [{ g: 'G1', m: 'M1', n: '小明' }] });

/* ---------- 1. 合法 token → 轉送，ident 是 QQ 身分 ---------- */
{
  const r = await send('GET', '/car/api/state?gid=qqg_abcdef&car=1', { link: TOK });
  ok(r.status === 200 && r.seen.length === 1 && r.seen[0].path === '/api/state?gid=qqg_abcdef&car=1', '合法 token：GET 原樣轉給機器人', [r.status, r.seen.map(x => x.path)]);
  ok(r.seen[0] && r.seen[0].h['x-caibot-ident'] === LINK_IDENT, 'ident ＝ linkIdent（uid 0、只有那一個 QQ 身分、沒有 own）', r.seen[0] && r.seen[0].ident);
  const v = r.seen[0] && await bridgeVerify(SECRET, new Request('https://bot.test' + r.seen[0].path, { method: 'GET', headers: r.seen[0].h }), r.seen[0].path, null);
  ok(!!v && v.ok === true, '轉出去的請求簽章驗得過', v);
  ok(r.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(r.headers.get('content-security-policy') || ''), '回應照樣加 HARDEN');
  const sb = { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00', '21:00'], action: 'add', role: 'pusher', multi: '雙開' };
  const w = await send('POST', '/car/api/signup?gid=qqg_abcdef&car=1', { link: TOK, body: sb });
  ok(w.status === 200 && w.seen.length === 1 && w.seen[0].method === 'POST' && w.seen[0].h['x-caibot-ident'] === LINK_IDENT && w.seen[0].body === JSON.stringify(sb), '合法 token：合格的寫入照轉（body 內容不變）', [w.status, w.seen[0] && w.seen[0].body]);
}

/* ---------- 2. as= 拿掉，就算一起送站長 Cookie、CAIBOT_OWNER=1 ---------- */
{
  const r = await send('GET', '/car/api/state?gid=qqg_abcdef&as=qqg_abcdef&car=1', { link: TOK, user: 'u-own' });
  ok(r.status === 200 && r.seen[0] && r.seen[0].path === '/api/state?gid=qqg_abcdef&car=1', '個人連結：as 被拿掉', r.seen[0] && r.seen[0].path);
  ok(r.seen[0] && r.seen[0].h['x-caibot-ident'] === LINK_IDENT && !('own' in r.seen[0].ident), '有 X-Car-Link 就只認 token：不用站長 Cookie、不加 own', r.seen[0] && r.seen[0].ident);
  const r2 = await send('GET', '/car/api/state?as=bad!!', { link: TOK });
  ok(r2.status === 200 && r2.seen[0] && r2.seen[0].path === '/api/state', '個人連結：壞掉的 as 也只是拿掉（不是 bad_as）', [r2.status, r2.j]);
  const r3 = await send('GET', '/car/api/owner/servers', { link: TOK });
  ok(r3.status === 403 && r3.j && r3.j.error === 'not_owner' && r3.seen.length === 0, '個人連結：/owner* 照樣擋', r3.j);
}

/* ---------- 3. 過期／壞掉 → 401，不轉、不退回 Cookie ---------- */
{
  const a = await send('GET', '/car/api/car/me', { link: TOK_OLD });
  ok(a.status === 401 && a.j && a.j.error === 'link_expired' && /過期/.test(a.j.message) && a.seen.length === 0, '過期 token → 401 link_expired（繁中說明）', a.j);
  const b = await send('GET', '/car/api/car/me', { link: TOK_FORGED, user: 'u-own' });
  ok(b.status === 401 && b.j && b.j.error === 'link_bad' && b.seen.length === 0, '簽章不對 → 401 link_bad，就算有登入 Cookie 也不退回', b.j);
  const c = await send('GET', '/car/api/car/me', { link: 'garbage' });
  ok(c.status === 401 && c.j && c.j.error === 'link_bad' && !!c.j.message, '格式不對 → link_bad', c.j);
  const d = await send('GET', '/car/api/car/me', { link: '' });
  ok(d.status === 401 && d.j && d.j.error === 'link_missing' && d.seen.length === 0, '空標頭 → link_missing', d.j);
}

/* ---------- 4. 沒有標頭：跟以前一樣 ---------- */
{
  const a = await send('GET', '/car/api/car/me');
  ok(a.status === 401 && a.j && a.j.error === 'need_login' && a.text === JSON.stringify({ error: 'need_login' }) && a.seen.length === 0, '沒標頭、沒登入 → 401 need_login（內容不變）', a.text);
  const b = await send('GET', '/car/api/state?gid=123456789012345678', { user: 'u-own' });
  ok(b.status === 200 && b.seen[0] && b.seen[0].h['x-caibot-ident'] === b64urlJson({ v: 1, uid: 'u-own', name: '站長', dc: '900000000000000001', dn: 'boss', qq: [] }), '沒標頭、登入者：ident 逐位元組不變', b.seen[0] && b.seen[0].ident);
}

/* ---------- 5. OPTIONS 允許 X-Car-Link ---------- */
{
  const req = new Request(W + '/car/api/state', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-car-link' } });
  const r = await handleCar(req, env, new URL(req.url));
  const ah = (r.headers.get('access-control-allow-headers') || '').toLowerCase();
  ok(r.status === 204 && ah.split(/\s*,\s*/).indexOf('x-car-link') >= 0 && ah.indexOf('content-type') >= 0, 'OPTIONS：allow-headers 有 Content-Type 與 X-Car-Link', ah);
  ok(r.headers.get('access-control-allow-origin') === SITE && r.headers.get('access-control-allow-credentials') === 'true', 'OPTIONS：本站 Origin 照舊放行');
}

/* ---------- 6. 跨站與 Origin 檢查照舊 ---------- */
{
  const a = await send('POST', '/car/api/signup', { link: TOK, body: { x: 1 }, origin: 'https://evil.test' });
  ok(a.status === 403 && a.j && a.j.error === 'bad_origin' && a.seen.length === 0, '個人連結：別站 Origin 的寫入照樣 403', a.j);
  const b = await send('GET', '/car/api/state', { link: TOK, origin: null, headers: { 'Sec-Fetch-Site': 'cross-site' } });
  ok(b.status === 403 && b.seen.length === 0, '個人連結：cross-site GET 照樣 403', b.j);
}

/* ---------- 7. /car/gname ---------- */
{
  const a = await send('POST', '/car/api/car/gname', { link: TOK, body: { gid: 'qqg_abcdef', name: '偷改' } });
  ok(a.status === 403 && a.j && a.j.error === 'not_admin', '個人連結：機器人說是 member → 不能改群名', a.j);
  const b = await send('POST', '/car/api/car/gname', { link: TOK_ADMIN, body: { gid: 'qqg_abcdef', name: '一車' } });
  ok(b.status === 200 && b.j && b.j.ok && b.j.name === '一車', '個人連結：機器人說是 admin → 可以改群名', b.j);
  ok(b.seen[0] && b.seen[0].path === '/api/car/me' && b.seen[0].ident.uid === 0 && b.seen[0].ident.qq[0].g === 'GA', '管理員身分問機器人時用的是 token 的 QQ 身分', b.seen[0] && b.seen[0].ident);
  const row = sq.prepare('SELECT name, set_by FROM car_group_names WHERE gid = ?').get('qqg_abcdef');
  ok(row && row.name === '一車' && row.set_by === 'qq:MA', '寫入紀錄 set_by = qq:<member_openid>', row);
}

/* ---------- 7b. 個人連結經 /car/api/cmd、/car/api/signup 也要過同一套檢查（不能繞過 /car/link/*） ---------- */
{
  const bad = [
    ['/cmd', { gid: 'qqg_abcdef', car: 1, cmd: '/h 20-24\n/开班\u202e 2车' }, 'bad_cmd', '換行＋方向控制字元'],
    ['/cmd', { gid: 'qqg_abcdef', car: 1, cmd: '/踢人 小明' }, 'bad_cmd', '不在白名單的指令'],
    ['/cmd', { gid: 'qqg_abcdef', car: 1, cmd: '/缺 ' + 'x'.repeat(220) }, 'bad_cmd', '超過 200 字'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, hours: '20-22' }, 'bad_signup', 'hours 不是陣列、沒有日期'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00\n/开班'], action: 'add' }, 'bad_signup', 'hours 裡有換行'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: [25], action: 'add' }, 'bad_signup', 'hours 超出 0–23'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00'], action: 'nuke' }, 'bad_signup', 'action 不對'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00'], action: 'add', role: 'owner' }, 'bad_signup', 'role 不對'],
    ['/signup', { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00'], action: 'add', uid: 'a\u0000b' }, 'bad_signup', 'uid 有控制字元'],
  ];
  for (const [rest, body, code, name] of bad) {
    const r = await send('POST', '/car/api' + rest + '?gid=qqg_abcdef&car=1', { link: TOK, body });
    ok(r.status === 400 && r.j && r.j.error === code && /[\u4e00-\u9fff]/.test(r.j.message || '') && r.seen.length === 0, '個人連結經代理：' + name + ' → 400 ' + code + '，不轉給機器人', [r.status, r.j, r.seen.length]);
  }
  const nj = await send('POST', '/car/api/cmd', { link: TOK, body: undefined, headers: { 'Content-Type': 'application/json' } });
  ok(nj.status === 400 || nj.status === 200, '沒有 body 的 POST 不會讓 Worker 出錯', nj.status);
  const good = await send('POST', '/car/api/cmd?gid=qqg_abcdef&car=1', { link: TOK, body: { gid: 'qqg_abcdef', car: 1, cmd: '/缺 2026-12-21' } });
  ok(good.status === 200 && good.seen.length === 1 && JSON.parse(good.seen[0].body).cmd === '/缺 2026-12-21', '個人連結經代理：合格的 /cmd 照轉', good.j);
  const rm = await send('POST', '/car/api/signup?gid=qqg_abcdef&car=12', { link: TOK, body: { gid: 'qqg_abcdef', car: 12, date: '2026-12-21', hours: ['20:00'], action: 'remove', uid: 'qq_abc' } });
  ok(rm.status === 200 && rm.seen.length === 1 && JSON.parse(rm.seen[0].body).action === 'cancel' && JSON.parse(rm.seen[0].body).car === 12, '個人連結經代理：remove → cancel、車號可到 99、可帶 uid', rm.seen[0] && rm.seen[0].body);
  // 沒有 X-Car-Link（站內登入）：跟以前一樣原樣轉
  const ck = await send('POST', '/car/api/signup?gid=qqg_abcdef&car=1', { user: 'u-own', body: { gid: 'qqg_abcdef', car: 1, hours: '20-22' } });
  ok(ck.status === 200 && ck.seen.length === 1 && JSON.parse(ck.seen[0].body).hours === '20-22', '站內登入（沒有個人連結）：body 原樣轉，行為不變', [ck.status, ck.seen[0] && ck.seen[0].body]);
}

/* ---------- 7c. 報班網頁（sch.html）的 Google 試算表卡片：POST /car/api/sheet 帶 X-Car-Link 原樣轉給機器人 /api/sheet ----------
   跟完整車隊頁同一條路；body（action、sheet_id、auto、mode、id、date 與 gid、car）一個位元組都不改，誰能做由機器人判斷 */
{
  const bodies = [
    { action: 'info', gid: 'qqg_abcdef', car: 1 },
    { action: 'config', sheet_id: '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789', auto: true, gid: 'qqg_abcdef', car: 1 },
    { action: 'sync', mode: 'bot', gid: 'qqg_abcdef', car: 2 },
    { action: 'push', date: '2026-12-21', gid: 'qqg_abcdef', car: 1 },
    { action: 'undo', id: 'abc12345', gid: 'qqg_abcdef', car: 1 },
  ];
  for (const b of bodies) {
    const r = await send('POST', '/car/api/sheet?gid=qqg_abcdef&car=' + b.car, { link: TOK, body: b });
    const s0 = r.seen[0];
    ok(r.status === 200 && r.seen.length === 1 && s0.method === 'POST' && s0.path === '/api/sheet?gid=qqg_abcdef&car=' + b.car && s0.body === JSON.stringify(b)
      && s0.h['x-caibot-ident'] === LINK_IDENT, '個人連結：/car/api/sheet ' + b.action + ' 原樣轉給機器人（ident 是 QQ 身分）', [r.status, s0 && s0.path, s0 && s0.body]);
  }
  const x = await send('POST', '/car/api/sheet?gid=qqg_abcdef&car=1', { link: TOK, body: { action: 'info' }, origin: 'https://evil.test' });
  ok(x.status === 403 && x.seen.length === 0, '個人連結：別站 Origin 打 /car/api/sheet 照樣 403', x.j);
  const ex = await send('POST', '/car/api/sheet?gid=qqg_abcdef&car=1', { link: TOK_OLD, body: { action: 'info' } });
  ok(ex.status === 401 && ex.j && ex.j.error === 'link_expired' && ex.seen.length === 0, '過期 token 打 /car/api/sheet → 401，不轉', ex.j);
}

/* ---------- 8. 每人每分鐘上限 ---------- */
{
  const tok = mint({ v: 1, g: 'GR', m: 'MR', c: 1, e: T + 3600, n: 'r' });
  let last = null, okN = 0;
  for (let i = 0; i < LINK_PROXY_RATE.max + 1; i++) { last = await send('GET', '/car/api/state', { link: tok }); if (last.status === 200) okN++; }
  ok(okN === LINK_PROXY_RATE.max && last.status === 429 && last.j && last.j.error === 'too_many' && last.seen.length === 0, `每人每分鐘 ${LINK_PROXY_RATE.max} 次，超過 → 429`, [okN, last.status]);
  const other = await send('GET', '/car/api/state', { link: TOK });
  ok(other.status === 200, '別人不受影響');
}

/* ---------- 9. Discord 小幫手設定頁連結（k:'dc'）：只能 /neko、只能那一個伺服器 ---------- */
{
  const G = '123456789012345678', U = '223456789012345678', pay = { v: 1, k: 'dc', g: G, m: U, c: 1, e: T + 1800, n: '小海' }, tok = mint(pay);
  const Q = '/car/api/neko?gid=' + G + '&car=1';
  const g = await send('GET', Q + '&part=all', { link: tok });
  ok(g.status === 200 && g.seen.length === 1 && g.seen[0].path === '/api/neko?gid=' + G + '&car=1&part=all', 'GET /neko 轉給機器人', g.j);
  const id = g.seen[0] && g.seen[0].ident;
  ok(id && id.dc === U && id.dcg === G && id.uid === 0 && Array.isArray(id.qq) && !id.qq.length && !('own' in id), 'ident：dc＝本人、dcg＝伺服器、沒有 QQ 與 own', id);
  const p = await send('POST', Q, { link: tok, body: { gid: G, car: 1, action: 'set', key: 'room_anim', value: false } });
  ok(p.status === 200 && p.seen.length === 1 && JSON.parse(p.seen[0].body).key === 'room_anim', 'POST /neko 轉給機器人', p.j);
  { const x = await send('POST', Q, { link: tok, body: { gid: G, car: 1, action: 'owner', value: 'pig' } }), b = x.seen[0] && JSON.parse(x.seen[0].body); ok(x.status === 200 && b.action === 'owner' && b.value === 'pig' && x.seen[0].ident.dc === U && !('own' in x.seen[0].ident), '換由誰負責：照一般動作轉給機器人，身分是本人，能不能換由機器人決定', x.j); }
  const big = await send('POST', Q, { link: tok, body: { gid: G, action: 'chunk', up: 'u1', i: 0, n: 1, data: 'A'.repeat(180000) } });
  ok(big.status === 200, '一段圖片（18 萬字）送得過去', big.j);
  const own = await send('GET', Q + '&as=' + G, { link: tok, user: 'u-own' });
  ok(own.seen.length === 0 || !('own' in own.seen[0].ident), '帶 as 與站長 Cookie 也不會變成擁有者', own.j);
  const O = '999999999999999999';
  const bad = [
    ['別的伺服器（query）', 'GET', '/car/api/neko?gid=' + O], ['沒帶 gid', 'GET', '/car/api/neko'], ['gid 帶兩次', 'GET', Q + '&gid=' + O], ['%67id 變體', 'GET', Q + '&%67id=' + O], ['target_gid', 'GET', Q + '&target_gid=' + O],
    ['別的伺服器（body）', 'POST', Q, { gid: O, action: 'set' }], ['body 沒 gid', 'POST', Q, { action: 'set' }], ['body target_gid', 'POST', Q, { gid: G, target_gid: O }], ['body 是陣列', 'POST', Q, []],
    ['/car/me', 'GET', '/car/api/car/me'], ['/state', 'GET', '/car/api/state?gid=' + G], ['/signup', 'POST', '/car/api/signup', { gid: G }], ['/cmd', 'POST', '/car/api/cmd', { gid: G }], ['/neko/x', 'GET', '/car/api/neko/x?gid=' + G], ['DELETE', 'DELETE', Q], ['/car/gname', 'POST', '/car/api/car/gname', { gid: G, name: 'x' }],
  ];
  for (const [n, m, path, b] of bad) { const r = await send(m, path, { link: tok, body: b }); ok(r.status >= 400 && r.seen.length === 0, '擋下：' + n, [r.status, r.j, r.seen.length]); }
  for (const [n, x] of [['g 不是數字', { g: 'G1' }], ['m 不是數字', { m: 'M1' }], ['k 是別的值', { k: 'tg' }]]) { const r = await send('GET', Q, { link: mint({ ...pay, ...x }) }); ok(r.status === 401 && r.j.error === 'link_bad' && !r.seen.length, 'token ' + n + ' → link_bad', r.j); }
  const old = await send('GET', Q, { link: mint({ ...pay, e: T - 1 }) });
  ok(old.status === 401 && old.j.error === 'link_expired', '過期 → link_expired', old.j);
}

/* ---------- 10. QQ 群連結開設定頁：只能 /neko、只能發出連結的那個群 ---------- */
{
  const g0 = 'AB-c_1', G = 'qqg_' + g0, tok = mint({ v: 1, g: g0, m: 'MQ', c: 1, e: T + 1800, n: '小海' }), Q = '/car/api/neko?gid=' + G + '&car=1', O = 'qqg_OTHER';
  const g = await send('GET', Q + '&part=all', { link: tok }), id = g.seen[0] && g.seen[0].ident;
  ok(g.status === 200 && g.seen.length === 1 && g.seen[0].path === '/api/neko?gid=' + G + '&car=1&part=all', 'QQ：GET /neko 轉給機器人', g.j);
  ok(id && id.dc === null && !('dcg' in id) && !('own' in id) && JSON.stringify(id.qq) === JSON.stringify([{ g: g0, m: 'MQ', n: '小海' }]), 'QQ：身分只有那一個群的那一個人，角色由機器人判斷', id);
  const p = await send('POST', Q, { link: tok, body: { gid: G, car: 1, action: 'look', do: 'save', step: 1, answers: {} } }); ok(p.status === 200 && p.seen.length === 1, 'QQ：POST /neko 轉給機器人', p.j);
  const bad = [
    ['別的群（query）', 'GET', '/car/api/neko?gid=' + O], ['Discord 伺服器', 'GET', '/car/api/neko?gid=123456789012345678'], ['沒有前綴', 'GET', '/car/api/neko?gid=' + g0], ['沒帶 gid', 'GET', '/car/api/neko'], ['gid 帶兩次', 'GET', Q + '&gid=' + O], ['%67id 變體', 'GET', Q + '&%67id=' + O], ['target_gid', 'GET', Q + '&target_gid=' + O],
    ['別的群（body）', 'POST', Q, { gid: O, action: 'set' }], ['body 沒 gid', 'POST', Q, { action: 'set' }], ['body target_gid', 'POST', Q, { gid: G, target_gid: O }],
    ['/neko/ai', 'GET', '/car/api/neko/ai?gid=' + G], ['//neko', 'GET', '/car/api//neko?gid=' + O], ['/NEKO', 'GET', '/car/api/NEKO?gid=' + O], ['/%6eko', 'GET', '/car/api/%6eko?gid=' + O], ['/neko;x', 'GET', '/car/api/neko;x?gid=' + O], ['DELETE', 'DELETE', Q],
  ];
  for (const [n, m, path, b] of bad) { const r = await send(m, path, { link: tok, body: b }); ok(r.status >= 400 && r.seen.length === 0, 'QQ 擋下：' + n, [r.status, r.j, r.seen.length]); }
  const st = await send('GET', '/car/api/state?gid=' + G, { link: tok }); ok(st.status === 200 && st.seen.length === 1, 'QQ：車隊頁原本的路徑照舊', st.j);
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
