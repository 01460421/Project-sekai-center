/* 車隊頁代理（/car/api，car.js proxy）接受 QQ 個人連結（X-Car-Link）的回歸測試。用法：node worker/test/carlinkproxy.mjs
   重點：
   - 合法 token → 轉給機器人，ident = linkIdent（{v:1,uid:0,name,dc:null,dn:null,qq:[{g,m,n}]}），不帶 own；
   - as= 一律拿掉（就算站長 Cookie 一起送、CAIBOT_OWNER=1 也一樣：有標頭就只認 token）；
   - 過期／壞掉／空字串 → 401 link_expired／link_bad／link_missing，附繁中 message，不轉給機器人，也不退回 Cookie 身分；
   - 沒有標頭 → 跟以前一樣：沒登入 need_login 401；登入者 ident 逐位元組不變；
   - OPTIONS 允許 X-Car-Link；跨站、非本站 Origin 的寫入照樣擋；/owner* 照樣擋；
   - /car/gname：機器人說是那個群的 admin 才寫得進去（set_by = qq:<m>），member → 403；
   - 每人每分鐘上限（LINK_PROXY_RATE）；
   - 名片／小豬／小遊戲（pig.html）那組新的 part／action：白名單、形狀檢查、as 拿掉、pgw／pgc／pgu 三個桶（第 11 段）。
   D1 用 node:sqlite 模擬；菜根機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { handleCar } from '../src/car.js';
import { LINK_PROXY_RATE, PIG_PARTS, PIG_ACTS, PIG_RATES, pigKind, pigQueryOk, pigPostQueryOk, checkPig } from '../src/carlink.js';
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

/* ---------- 11. 名片／小豬／小遊戲（pig.html）：/car/api/neko 上新增的 part／action ----------
   白名單、query／body 形狀、as 拿掉、三個限流桶；三種身分（QQ 連結、Discord 連結、登入 Cookie）都要過同一套。
   名字全部是編的。好／壞例子另外寫成一份 JSON 給機器人測試吃：PIG_CASES_OUT=<路徑> node worker/test/carlinkproxy.mjs */
{
  sq.prepare('INSERT INTO users (id, name, discord_id, discord_name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)').run('u-aoi', 'Aoi', '900000000000000002', 'aoi', 0, 'approved', T, T);
  sq.prepare('INSERT INTO users (id, name, discord_id, discord_name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)').run('u-aoi2', 'Aoi 2', '900000000000000003', 'aoi2', 0, 'approved', T, T);
  sq.prepare('INSERT INTO users (id, name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?)').run('u-bare', 'Aoi 3', 0, 'approved', T, T);
  const DG = '123456789012345678', QG0 = 'Demo-g_1', QG = 'qqg_' + QG0;
  const WHO = [
    { n: 'QQ 連結', gid: QG, o: { link: mint({ v: 1, g: QG0, m: 'MAoi', c: 1, e: T + 1800, n: 'Aoi' }) }, other: 'qqg_Other1' },
    { n: 'Discord 連結', gid: DG, o: { link: mint({ v: 1, k: 'dc', g: DG, m: '223456789012345678', c: 1, e: T + 1800, n: 'Aoi' }) }, other: '999999999999999999' },
    { n: '登入', gid: DG, o: { user: 'u-aoi' }, other: null },
  ];
  const wipe = () => sq.exec('DELETE FROM login_fail');
  const kinds = () => Object.fromEntries(sq.prepare('SELECT kind, COUNT(*) n FROM login_fail GROUP BY kind').all().map(r => [r.kind, Number(r.n)]));
  const G = '<gid>';   // 例子裡的 gid 佔位，送之前換成各身分自己的車隊
  const RID = 'r1d-Aoi_0001', ROUND = 'RoundAoi_0123456789ab';
  /* 好例子：q＝query（不含 gid）、b＝送的 body、sent＝Worker 整理後應該送給機器人的 body（省略＝跟 b 一樣） */
  const GOOD = [
    ...PIG_PARTS.map(p => ({ name: 'part=' + p, kind: 'read', q: 'part=' + p })),
    { name: 'part=card&img=1', kind: 'pic', q: 'part=card&img=1' },
    { name: 'part=farm_top&page=1', kind: 'read', q: 'part=farm_top&page=1' },
    { name: 'part=farm_top&page=50', kind: 'read', q: 'part=farm_top&page=50' },
    { name: '%70art=card（鍵名編碼過，機器人解開也是 part）', kind: 'read', q: '%70art=card' },
    { name: 'me 換底色', kind: 'write', b: { action: 'me', gid: G, card_bg: 'taro' } },
    { name: 'me 恢復預設底色', kind: 'write', b: { action: 'me', gid: G, card_bg: '' } },
    { name: 'me 底色＋原本的鍵都留著', kind: 'write', b: { action: 'me', gid: G, color: '#f29fb2', avatar: '', remind: { lead: 10, how: 'ping' }, card_bg: 'cream' } },
    { name: 'me 帶別人的 uid／member／target_gid → 刪掉', kind: 'write', b: { action: 'me', gid: G, card_bg: 'taro', uid: '42', member: 'Aoi 2' }, sent: { action: 'me', gid: G, card_bg: 'taro' } },
    { name: 'farm_act', kind: 'write', b: { gid: G, action: 'farm_act', act: 'feed', rid: RID } },
    { name: 'farm_act 多餘的鍵與 uid → 刪掉', kind: 'write', b: { gid: G, action: 'farm_act', act: 'open', rid: RID, uid: '42', member: 'Aoi 2', feed: 999, amount: 5, __proto__x: 1 }, sent: { gid: G, action: 'farm_act', act: 'open', rid: RID } },
    { name: 'farm_name', kind: 'write', b: { gid: G, action: 'farm_name', name: '雪球' } },
    { name: 'farm_name 去頭尾空白', kind: 'write', b: { gid: G, action: 'farm_name', name: '  年糕 2 ' }, sent: { gid: G, action: 'farm_name', name: '年糕 2' } },
    { name: 'game_start', kind: 'write', b: { gid: G, action: 'game_start', game: 'catch', rid: RID } },
    { name: 'game_draw', kind: 'write', b: { gid: G, action: 'game_draw', game: 'fortune', rid: RID } },
    { name: 'game_end', kind: 'write', b: { gid: G, action: 'game_end', round: ROUND, score: 27 } },
    { name: 'game_end 0 分、多餘的 feed／tier → 刪掉', kind: 'write', b: { gid: G, action: 'game_end', round: ROUND, score: 0, feed: 99, tier: 2, best: 9999 }, sent: { gid: G, action: 'game_end', round: ROUND, score: 0 } },
    { name: 'farm_cfg 三個開關', kind: 'write', b: { gid: G, action: 'farm_cfg', farm: true, game: false, card: true } },
    { name: 'farm_cfg 只帶一個、board／notify → 刪掉', kind: 'write', b: { gid: G, action: 'farm_cfg', game: false, board: true, notify: false }, sent: { gid: G, action: 'farm_cfg', game: false } },
  ];
  /* 壞例子：bot＝機器人自己收到這個 body 也必須拒絕（Worker 擋的是形狀；規則在機器人） */
  const BAD = [
    { name: 'query 帶 uid', q: 'part=card&uid=42' }, { name: 'query 帶 member', q: 'part=farm&member=Aoi' },
    { name: 'query 帶 target_gid', q: 'part=farm&target_gid=999999999999', link403: 1 }, { name: 'query 帶 as', q: 'part=card&as=' + G },
    { name: 'query 帶沒登記的鍵', q: 'part=hours&limit=9999' }, { name: 'part 帶兩次', q: 'part=card&part=farm' },
    { name: 'part 帶兩次（一個是設定頁的）', q: 'part=all&part=card' }, { name: '%70art 編碼過的鍵名＋多餘的鍵', q: '%70art=card&uid=42' }, { name: '%70art 與 part 都帶', q: '%70art=card&part=farm' },
    { name: 'part 大小寫不同', q: 'part=Card' }, { name: 'part 值後面多空白', q: 'part=card%20' },
    { name: 'img 不是 1', q: 'part=card&img=2' }, { name: 'img=true', q: 'part=card&img=true' }, { name: 'img 用在別的 part', q: 'part=farm&img=1' }, { name: 'img 帶兩次', q: 'part=card&img=1&img=1' },
    { name: 'page=0', q: 'part=farm_top&page=0' }, { name: 'page=51', q: 'part=farm_top&page=51' }, { name: 'page=01', q: 'part=farm_top&page=01' },
    { name: 'page=-1', q: 'part=farm_top&page=-1' }, { name: 'page 用在別的 part', q: 'part=hours&page=2' },
    { name: 'me 底色有大寫', b: { action: 'me', gid: G, card_bg: 'Taro' }, bot: true }, { name: 'me 底色有符號', b: { action: 'me', gid: G, card_bg: 'ta-ro' }, bot: true },
    { name: 'me 底色是色碼', b: { action: 'me', gid: G, card_bg: '#fbe6dc' }, bot: true }, { name: 'me 底色太長', b: { action: 'me', gid: G, card_bg: 'abcdefghijklm' }, bot: true },
    { name: 'me 底色不是字串', b: { action: 'me', gid: G, card_bg: 3 }, bot: true }, { name: 'me 底色是 null', b: { action: 'me', gid: G, card_bg: null }, bot: true },
    { name: 'farm_act rid 太短', b: { gid: G, action: 'farm_act', act: 'feed', rid: 'abc1234' }, bot: true }, { name: 'farm_act rid 太長', b: { gid: G, action: 'farm_act', act: 'feed', rid: 'a'.repeat(25) }, bot: true },
    { name: 'farm_act rid 有空白', b: { gid: G, action: 'farm_act', act: 'feed', rid: 'abcd 12345' }, bot: true }, { name: 'farm_act 沒有 rid', b: { gid: G, action: 'farm_act', act: 'feed' }, bot: true },
    { name: 'farm_act act 有大寫', b: { gid: G, action: 'farm_act', act: 'Feed', rid: RID }, bot: true }, { name: 'farm_act act 是數字', b: { gid: G, action: 'farm_act', act: 1, rid: RID }, bot: true },
    { name: 'farm_act act 太長', b: { gid: G, action: 'farm_act', act: 'a'.repeat(25), rid: RID }, bot: true }, { name: 'farm_act act 有符號', b: { gid: G, action: 'farm_act', act: 'feed;drop', rid: RID }, bot: true },
    { name: 'farm_name 有換行', b: { gid: G, action: 'farm_name', name: '雪\n球' }, bot: true }, { name: 'farm_name 有零寬字元', b: { gid: G, action: 'farm_name', name: '雪\u200b球' }, bot: true },
    { name: 'farm_name 有方向控制字元', b: { gid: G, action: 'farm_name', name: '雪\u202e球' }, bot: true }, { name: 'farm_name 結尾換行', b: { gid: G, action: 'farm_name', name: '雪球\n' }, bot: true },
    { name: 'farm_name 有 <', b: { gid: G, action: 'farm_name', name: '<b>雪球' }, bot: true }, { name: 'farm_name 有 @', b: { gid: G, action: 'farm_name', name: '@everyone' }, bot: true },
    { name: 'farm_name 有反引號', b: { gid: G, action: 'farm_name', name: '`雪球`' }, bot: true }, { name: 'farm_name 只有空白', b: { gid: G, action: 'farm_name', name: '   ' }, bot: true },
    { name: 'farm_name 空字串', b: { gid: G, action: 'farm_name', name: '' }, bot: true }, { name: 'farm_name 25 字', b: { gid: G, action: 'farm_name', name: '豬'.repeat(25) }, bot: true },
    { name: 'farm_name 不是字串', b: { gid: G, action: 'farm_name', name: ['雪球'] }, bot: true }, { name: 'farm_name 沒有 name', b: { gid: G, action: 'farm_name' }, bot: true },
    { name: 'game_start game 有大寫', b: { gid: G, action: 'game_start', game: 'Catch', rid: RID }, bot: true }, { name: 'game_start rid 太短', b: { gid: G, action: 'game_start', game: 'catch', rid: 'x' }, bot: true },
    { name: 'game_draw 沒有 game', b: { gid: G, action: 'game_draw', rid: RID }, bot: true }, { name: 'game_draw rid 不是字串', b: { gid: G, action: 'game_draw', game: 'fortune', rid: 12345678 }, bot: true },
    { name: 'game_end score 是小數', b: { gid: G, action: 'game_end', round: ROUND, score: 27.5 }, bot: true }, { name: 'game_end score 是負數', b: { gid: G, action: 'game_end', round: ROUND, score: -1 }, bot: true },
    { name: 'game_end score 是字串', b: { gid: G, action: 'game_end', round: ROUND, score: '27' }, bot: true }, { name: 'game_end score 超過上限', b: { gid: G, action: 'game_end', round: ROUND, score: 100001 }, bot: false },
    { name: 'game_end score 是布林', b: { gid: G, action: 'game_end', round: ROUND, score: true }, bot: true }, { name: 'game_end 沒有 score', b: { gid: G, action: 'game_end', round: ROUND }, bot: true },
    { name: 'game_end round 太短', b: { gid: G, action: 'game_end', round: 'abc', score: 1 }, bot: true }, { name: 'game_end round 有符號', b: { gid: G, action: 'game_end', round: 'Round/../0123456789', score: 1 }, bot: true },
    { name: 'farm_cfg 帶字串 "true"', b: { gid: G, action: 'farm_cfg', farm: 'true' }, bot: true }, { name: 'farm_cfg 帶 1', b: { gid: G, action: 'farm_cfg', game: 1 }, bot: true },
    { name: 'farm_cfg 一個對一個錯', b: { gid: G, action: 'farm_cfg', farm: true, card: 'off' }, bot: true }, { name: 'farm_cfg 什麼都沒帶', b: { gid: G, action: 'farm_cfg' }, bot: true },
    { name: 'farm_cfg 只帶不能在網頁改的', b: { gid: G, action: 'farm_cfg', board: true }, bot: true },
    { name: '沒登記的 farm_x', b: { gid: G, action: 'farm_x', x: 1 }, bot: true }, { name: '沒登記的 farm_grant', b: { gid: G, action: 'farm_grant', n: 999 }, bot: true },
    { name: '沒登記的 game_reset', b: { gid: G, action: 'game_reset' }, bot: true }, { name: '沒登記的 card_all', b: { gid: G, action: 'card_all' }, bot: true },
    { name: 'action 大小寫不同', b: { gid: G, action: 'FARM_ACT', act: 'feed', rid: RID }, bot: true }, { name: 'action 前後有空白', b: { gid: G, action: ' farm_act ', act: 'feed', rid: RID }, bot: true },
    { name: 'action 夾零寬字元', b: { gid: G, action: 'farm\u200b_act', act: 'feed', rid: RID }, bot: true },
  ];
  const fill = (v, gid) => JSON.parse(JSON.stringify(v).split(G).join(gid));
  const path = (c, gid) => '/car/api/neko?gid=' + gid + (c.q ? '&' + c.q.split(G).join(gid) : '');
  const run = (c, w, extra) => { wipe(); return send(c.b ? 'POST' : 'GET', path(c, w.gid), { ...w.o, ...(c.b ? { body: fill(c.b, w.gid) } : {}), ...(extra || {}) }); };

  // 純函式：每個例子的分類與檢查結果
  for (const c of GOOD) {
    const b = c.b ? fill(c.b, DG) : null, q = '?gid=' + DG + (c.q ? '&' + c.q : '');
    const k = pigKind(c.b ? 'POST' : 'GET', q, b);
    const pass = c.b ? checkPig(b) === null && JSON.stringify(b) === JSON.stringify(fill(c.sent || c.b, DG)) && pigPostQueryOk(q, DG) : pigQueryOk(q);
    ok(k === c.kind && pass, '好例子（純函式）：' + c.name, [k, b]);
  }
  for (const c of BAD) {
    const b = c.b ? fill(c.b, DG) : null, q = '?gid=' + DG + (c.q ? '&' + c.q.split(G).join(DG) : '');
    const k = pigKind(c.b ? 'POST' : 'GET', q, b);
    const why = c.b ? (k === 'bad' ? '網頁不能送這個動作' : checkPig(b)) : (pigQueryOk(q) ? null : 'bad_query');
    ok(k !== null && typeof why === 'string' && why.length > 0 && why.length <= 40, '壞例子（純函式）：' + c.name, [k, why]);
  }

  // 三種身分：好的照送（多餘的鍵已刪）、壞的不打到機器人
  for (const w of WHO) {
    let good = 0, bad = 0; const miss = [];
    for (const c of GOOD) {
      const r = await run(c, w), s = r.seen[0];
      const want = c.b ? JSON.stringify(fill(c.sent || c.b, w.gid)) : '';
      const hit = r.status === 200 && r.seen.length === 1 && s.path === '/api/neko?gid=' + w.gid + (c.q ? '&' + c.q : '') && s.method === (c.b ? 'POST' : 'GET') && s.body === want && !('own' in s.ident);
      if (hit) good++; else miss.push([c.name, r.status, r.j, s && s.body]);
    }
    ok(good === GOOD.length, w.n + '：' + GOOD.length + ' 個好例子都轉給機器人，body 只剩該動作的鍵', miss.slice(0, 3));
    const miss2 = [];
    for (const c of BAD) {
      const r = await run(c, w);
      const l403 = c.link403 && w.o.link;   // 連結帶 target_gid：原本的範圍檢查先擋（403），登入身分由這組的檢查擋（400）
      const hit = r.status === (l403 ? 403 : 400) && r.seen.length === 0 && r.j && r.j.error === (l403 ? 'no_access' : c.b ? 'bad_pig' : 'bad_query') && typeof r.j.message === 'string' && r.j.message.length > 0;
      if (hit) bad++; else miss2.push([c.name, r.status, r.j, r.seen.length]);
    }
    ok(bad === BAD.length, w.n + '：' + BAD.length + ' 個壞例子都被擋下（400；連結帶 target_gid 是 403），而且沒有打到機器人（呼叫 0 次）', miss2.slice(0, 3));
    const un = await run({ b: { gid: G, action: 'farm_x' } }, w);
    ok(un.status === 400 && un.j.error === 'bad_pig' && un.j.message === '網頁不能送這個動作' && un.seen.length === 0, w.n + '：沒登記的 farm_x → bad_pig「網頁不能送這個動作」', un.j);
    const idn = (await run(GOOD[0], w)).seen[0].ident;
    ok(w.o.user ? idn.uid === 'u-aoi' && idn.dc === '900000000000000002' : idn.uid === 0 && (idn.dcg === DG || idn.qq[0].g === QG0), w.n + '：身分照舊（對象由機器人從身分認）', idn);
  }

  // 連結帶別群的 gid → 403；繞路徑、繞鍵名都不行
  for (const w of WHO.filter(x => x.other)) {
    wipe();
    const a = await send('GET', '/car/api/neko?gid=' + w.other + '&part=card', w.o);
    const b = await send('POST', '/car/api/neko?gid=' + w.gid, { ...w.o, body: { gid: w.other, action: 'farm_act', act: 'feed', rid: RID } });
    const c = await send('POST', '/car/api/neko?gid=' + w.other, { ...w.o, body: { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID } });
    const d = await send('GET', '/car/api/neko?gid=' + w.gid + '&gid=' + w.other + '&part=card', w.o);
    const e = await send('GET', '/car/api/neko?part=card', w.o);
    ok([a, b, c, d, e].every(r => r.status === 403 && r.j.error === 'no_access' && r.seen.length === 0), w.n + '：別群的 gid（query、body、重複、沒帶）→ 403', [a, b, c, d, e].map(r => [r.status, r.j && r.j.error]));
    ok(!kinds().pgw && !kinds().pgc, w.n + '：被擋的請求不佔寫入／出圖的額度', kinds());
  }
  for (const w of WHO) {
    const tries = [
      ['/NEKO', 'GET', '/car/api/NEKO?gid=' + w.gid + '&part=card'], ['/%6eeko', 'GET', '/car/api/%6eeko?gid=' + w.gid + '&part=card'], ['/neko/', 'GET', '/car/api/neko/?gid=' + w.gid + '&part=card'],
      ['/neko/x', 'GET', '/car/api/neko/x?gid=' + w.gid + '&part=farm'], ['//neko', 'GET', '/car/api//neko?gid=' + w.gid + '&part=farm'],
      ['%70art=card&uid', 'GET', '/car/api/neko?gid=' + w.gid + '&%70art=card&uid=42'], ['PART=card', 'GET', '/car/api/neko?gid=' + w.gid + '&PART=card&uid=42'],
      ['重複的 gid', 'GET', '/car/api/neko?gid=' + w.gid + '&gid=' + w.gid + '&part=card'], ['重複的 part', 'GET', '/car/api/neko?gid=' + w.gid + '&part=card&part=card'],
      ['%67id', 'GET', '/car/api/neko?%67id=' + w.gid + '&part=card&gid=' + w.gid], ['HEAD 帶多餘的鍵', 'HEAD', '/car/api/neko?gid=' + w.gid + '&part=card&uid=42'],
      ['POST /NEKO', 'POST', '/car/api/NEKO?gid=' + w.gid, { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID, uid: '42' }],
      ['POST query 帶 uid', 'POST', '/car/api/neko?gid=' + w.gid + '&uid=42', { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID }],
      ['POST query 帶 target_gid', 'POST', '/car/api/neko?gid=' + w.gid + '&target_gid=' + w.gid, { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID }],
      ['POST query 帶兩個 gid', 'POST', '/car/api/neko?gid=' + w.gid + '&gid=' + w.gid, { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID }],
      ['POST body 沒有 gid', 'POST', '/car/api/neko?gid=' + w.gid, { action: 'farm_act', act: 'feed', rid: RID }],
      ['POST body gid 格式不對', 'POST', '/car/api/neko?gid=' + w.gid, { gid: 'demo', action: 'farm_act', act: 'feed', rid: RID }],
    ];
    const miss = [];
    for (const [n, m, p, b] of tries) { wipe(); const r = await send(m, p, { ...w.o, body: b }); if (!(r.status >= 400 && r.status < 500 && r.seen.length === 0)) miss.push([n, r.status, r.j, r.seen.map(x => x.path)]); }
    ok(!miss.length, w.n + '：路徑大小寫、編碼、重複的鍵都繞不過（' + tries.length + ' 種）', miss);
    // body 用 JS 讀不懂、Python 讀得懂的寫法（NaN）或 \u 跳脫，也不能溜過去
    const raws = [
      '{"gid":"' + w.gid + '","action":"farm_act","act":"feed","rid":"' + RID + '","uid":"42","n":NaN}', '{"gid":"' + w.gid + '","action":"game_end","round":"' + ROUND + '","score":Infinity}',
      '{"gid":"' + w.gid + '","action":"\\u0066arm_act","act":"feed","rid":"' + RID + '","n":NaN}', '{"gid":"' + w.gid + '","action":"\\u0066arm_x"}', '{"gid":"' + w.gid + '","action":"me","card_bg":"taro","n":-Infinity}',
    ];
    const miss3 = [];
    for (const raw of raws) {
      wipe(); seen = [];
      const h = { 'CF-Connecting-IP': '203.0.113.9', Origin: SITE, 'Content-Type': 'application/json' };
      if (w.o.link) h['X-Car-Link'] = w.o.link; else h.Cookie = await cookie(w.o.user);
      const req = new Request(W + '/car/api/neko?gid=' + w.gid, { method: 'POST', headers: h, body: raw });
      const r = await handleCar(req, env, new URL(req.url)), j = await r.json();
      // 連結：讀不懂的 body 原本就被範圍檢查擋掉（403）；登入身分原本會原樣送給機器人，現在 400
      if (!(seen.length === 0 && ((r.status === 400 && j.error === 'bad_pig') || (!!w.o.link && r.status === 403 && j.error === 'no_access')))) miss3.push([raw.slice(0, 60), r.status, j, seen.length]);
    }
    ok(!miss3.length, w.n + '：NaN／Infinity／\\u 跳脫寫法的 body 也擋下', miss3);
  }

  // as=：這組請求一律當成沒帶（站長不能代別人看名片、餵豬、改底色）
  {
    wipe(); sq.exec('DELETE FROM bot_audit');
    const own = { user: 'u-own' }, P = '/car/api/neko?gid=' + DG, fa = { gid: DG, action: 'farm_act', act: 'feed', rid: RID };
    const g = await send('GET', P + '&part=card&as=' + DG, own);
    ok(g.status === 400 && g.j.error === 'bad_query' && g.seen.length === 0, '站長 GET part=card 帶 as → 400，不打機器人', g.j);
    const g2 = await send('GET', P + '&part=card', own);
    ok(g2.status === 200 && !('own' in g2.seen[0].ident), '站長 GET part=card 不帶 as：用自己的身分、沒有 own', g2.seen[0] && g2.seen[0].ident);
    const p = await send('POST', P + '&as=' + DG, { ...own, body: fa });
    ok(p.status === 200 && p.seen.length === 1 && p.seen[0].path === '/api/neko?gid=' + DG && !('own' in p.seen[0].ident) && p.seen[0].ident.uid === 'u-own', '站長 POST farm_act 帶 as：as 拿掉、機器人收到的身分沒有 own', [p.status, p.j, p.seen[0] && p.seen[0].path, p.seen[0] && p.seen[0].ident]);
    const p2 = await send('POST', P + '&as=bad!!', { ...own, body: fa });
    ok(p2.status === 200 && p2.seen[0].path === '/api/neko?gid=' + DG && !('own' in p2.seen[0].ident), '站長 POST farm_act 帶壞掉的 as：也只是拿掉（不是 bad_as）', [p2.status, p2.j]);
    const p3 = await send('POST', P + '&as=999999999999999999', { ...own, body: { action: 'me', gid: DG, card_bg: 'taro' } });
    ok(p3.status === 200 && p3.seen[0].path === '/api/neko?gid=' + DG && !('own' in p3.seen[0].ident) && p3.seen[0].body === JSON.stringify({ action: 'me', gid: DG, card_bg: 'taro' }), '站長 POST me＋card_bg 帶別的伺服器的 as：as 拿掉、沒有 own', [p3.status, p3.j]);
    const p4 = await send('POST', P + '&as=' + DG, { ...own, body: { gid: DG, action: 'farm_x' } });
    ok(p4.status === 400 && p4.j.error === 'bad_pig' && p4.seen.length === 0, '站長 POST 沒登記的動作帶 as → 400', p4.j);
    ok(Number(sq.prepare('SELECT COUNT(*) n FROM bot_audit').get().n) === 0, '這組請求不算代管：沒有寫代管稽核', sq.prepare('SELECT key FROM bot_audit').all());
    const keep = await send('POST', P + '&as=' + DG, { ...own, body: { action: 'me', gid: DG, color: '#f29fb2' } });
    ok(keep.status === 200 && keep.seen[0].path === '/api/neko?gid=' + DG + '&as=' + DG && keep.seen[0].ident.own === 1 && Number(sq.prepare('SELECT COUNT(*) n FROM bot_audit').get().n) === 1, '對照：不是這組的 me（沒有 card_bg）帶 as 照舊是代管（own:1、有稽核）', [keep.status, keep.seen[0] && keep.seen[0].path]);
    const keepG = await send('GET', P + '&part=all&as=' + DG, own);
    ok(keepG.status === 200 && keepG.seen[0].path === '/api/neko?gid=' + DG + '&part=all&as=' + DG && keepG.seen[0].ident.own === 1, '對照：設定頁的 GET part=all 帶 as 照舊', keepG.seen[0] && keepG.seen[0].path);
    const badAs = await send('POST', P + '&as=bad!!', { ...own, body: { action: 'me', gid: DG, color: '#f29fb2' } });
    ok(badAs.status === 400 && badAs.j.error === 'bad_as', '對照：不是這組的請求帶壞掉的 as 照舊 bad_as', badAs.j);
    const bigAs = await send('POST', P + '&as=bad!!', { ...own, body: { action: 'farm_act', gid: DG, pad: 'x'.repeat(300 * 1024) } });
    ok(bigAs.status === 400 && bigAs.j.error === 'bad_as' && bigAs.seen.length === 0, '對照：太大的 body 帶壞掉的 as 照舊 bad_as（不先讀）', [bigAs.status, bigAs.j]);
    const bigOk = await send('POST', P, { ...own, body: { action: 'farm_act', gid: DG, pad: 'x'.repeat(300 * 1024) } });
    ok(bigOk.status === 413 && bigOk.seen.length === 0, '太大的 body → 413', [bigOk.status, bigOk.j]);
    for (const w of WHO.filter(x => x.o.link)) {
      wipe();
      const r = await send('POST', '/car/api/neko?gid=' + w.gid + '&as=' + w.gid, { ...w.o, user: 'u-own', body: { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID } });
      ok(r.status === 200 && r.seen[0].path === '/api/neko?gid=' + w.gid && !('own' in r.seen[0].ident) && r.seen[0].ident.uid === 0, w.n + '＋站長 Cookie＋as：只認連結、沒有 own', [r.status, r.j]);
    }
    wipe();
    const bare = await send('GET', P + '&part=card', { user: 'u-bare' });
    ok(bare.status === 403 && bare.j.error === 'need_identity' && bare.seen.length === 0, '登入但沒綁 Discord／QQ → need_identity（照舊）', bare.j);
    const anon = await send('GET', P + '&part=card');
    ok(anon.status === 401 && anon.j.error === 'need_login', '沒登入也沒連結 → need_login（照舊）', anon.j);
    const cross = await send('POST', P, { user: 'u-aoi', origin: 'https://evil.example', body: fa });
    ok(cross.status === 403 && cross.j.error === 'bad_origin' && cross.seen.length === 0, '別站送來的寫入 → bad_origin（照舊）', cross.j);
  }

  // 限流：pgw 20／分、pgc 6／10 分、pgu 120／分（只有登入身分）
  ok(PIG_RATES.write.kind === 'pgw' && PIG_RATES.write.max === 20 && PIG_RATES.write.win === 60 && PIG_RATES.pic.kind === 'pgc' && PIG_RATES.pic.max === 6 && PIG_RATES.pic.win === 600 && PIG_RATES.user.kind === 'pgu' && PIG_RATES.user.max === 120 && PIG_RATES.user.win === 60, '三個桶的上限照規格', PIG_RATES);
  for (const w of WHO) {
    wipe();
    const wr = { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID }, P = '/car/api/neko?gid=' + w.gid;
    let n = 0;
    for (let i = 0; i < 20; i++) if ((await send('POST', P, { ...w.o, body: wr })).status === 200) n++;
    const over = await send('POST', P, { ...w.o, body: wr });
    ok(n === 20 && over.status === 429 && over.j.error === 'too_many' && over.j.message === '操作太頻繁，請等一下再試' && over.seen.length === 0, w.n + '：pgw 第 21 次寫入 → 429，不打機器人', [n, over.status, over.j]);
    const rd = await send('GET', P + '&part=farm', w.o), st = await send('POST', P, { ...w.o, body: { gid: w.gid, action: 'me', color: '#f29fb2' } });
    ok(rd.status === 200 && st.status === 200 && st.seen.length === 1, w.n + '：寫入滿了之後，讀取與設定頁原本的寫入不受影響', [rd.status, st.status]);
    for (let i = 0; i < 5; i++) await send('POST', P, { ...w.o, body: { gid: w.gid, action: 'farm_act', act: 'feed', rid: 'short' } });
    ok(kinds().pgw === 20, w.n + '：形狀不對的寫入不佔 pgw 額度', kinds());
    const k1 = kinds();
    ok(w.o.user ? (k1.pgu === 27 && !k1.clkp) : (!k1.pgu && k1.clkp === 28), w.n + (w.o.user ? '：登入身分這組請求記在 pgu（設定頁的請求不記）' : '：連結照舊記 clkp，不記 pgu'), k1);
    wipe(); n = 0;
    for (let i = 0; i < 6; i++) if ((await send('GET', P + '&part=card&img=1', w.o)).status === 200) n++;
    const overP = await send('GET', P + '&part=card&img=1', w.o), headP = await send('HEAD', P + '&part=card&img=1', w.o), plain = await send('GET', P + '&part=card', w.o);
    ok(n === 6 && overP.status === 429 && overP.j.error === 'too_many' && overP.seen.length === 0 && headP.status === (w.o.link ? 403 : 429) && headP.seen.length === 0 && plain.status === 200, w.n + '：pgc 第 7 張圖 → 429（HEAD 也不能繞：' + (w.o.link ? '連結本來就 403' : '一樣 429') + '），名片資料照常', [n, overP.status, headP.status, plain.status]);
    ok(kinds().pgc === 6 && !kinds().pgw, w.n + '：出圖只記 pgc', kinds());
  }
  {
    wipe();
    const P = '/car/api/neko?gid=' + DG, u = { user: 'u-aoi' };
    let n = 0;
    for (let i = 0; i < 120; i++) if ((await send('GET', P + '&part=farm', u)).status === 200) n++;
    const over = await send('GET', P + '&part=farm', u), overBad = await send('POST', P, { ...u, body: { gid: DG, action: 'farm_x' } });
    ok(n === 120 && over.status === 429 && over.j.error === 'too_many' && over.seen.length === 0 && overBad.status === 429, '登入：pgu 第 121 次這組的請求 → 429（原本登入身分完全沒有上限）', [n, over.status, overBad.status]);
    const other = await send('GET', P + '&part=farm', { user: 'u-aoi2' });
    ok(other.status === 200, '登入：另一個帳號不受影響', other.j);
    const set = await send('GET', P + '&part=all', u), st = await send('GET', '/car/api/state?gid=' + DG + '&car=1', u), me = await send('POST', P, { ...u, body: { gid: DG, action: 'me', color: '#f29fb2' } });
    ok(set.status === 200 && st.status === 200 && me.status === 200, '登入：pgu 滿了之後設定頁與車隊頁原本的請求照常（這些路徑沒有加上限）', [set.status, st.status, me.status]);
    ok(JSON.stringify(kinds()) === JSON.stringify({ pgu: 121 }), '登入：只有這組請求寫 login_fail（120 次自己的＋另一個帳號 1 次）', kinds());
    // D1 的限流表壞掉：不擋，照常轉送
    wipe();
    const brokenDB = { prepare: sql => { if (/login_fail/.test(sql)) throw new Error('D1 down'); return DB.prepare(sql); }, batch: async () => { throw new Error('D1 down'); } };
    const env2 = { ...env, DB: brokenDB };
    const call = async (method, p, o, body) => {
      const h = { 'CF-Connecting-IP': '203.0.113.9', Origin: SITE };
      if (o.link) h['X-Car-Link'] = o.link; else h.Cookie = await cookie(o.user);
      if (body) h['Content-Type'] = 'application/json';
      const req = new Request(W + p, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
      seen = [];
      const r = await handleCar(req, env2, new URL(req.url));
      return { status: r.status, n: seen.length };
    };
    const errs = console.error; console.error = () => {};
    const res = [];
    for (const w of WHO) {
      res.push(await call('GET', '/car/api/neko?gid=' + w.gid + '&part=card&img=1', w.o));
      res.push(await call('POST', '/car/api/neko?gid=' + w.gid, w.o, { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID }));
    }
    console.error = errs;
    ok(res.length === 6 && res.every(r => r.status === 200 && r.n === 1), 'D1 的限流表壞掉：三種身分的出圖與寫入都不擋', res);
  }

  // 設定頁不受影響：現有的 part／action 送出去的位元組跟送進來的一樣（沒有被重新序列化、沒有被刪鍵、不記新的桶）
  for (const w of WHO) {
    wipe();
    const miss = [];
    for (const part of ['', 'all', 'style', 'mine', 'attend', 'cards', 'games', 'farmer']) {
      const q = '/neko?gid=' + w.gid + (part ? '&part=' + part : '') + '&skin=a%20b&x=1';
      const r = await send('GET', '/car/api' + q, w.o);
      if (!(r.status === 200 && r.seen.length === 1 && r.seen[0].path === '/api' + q)) miss.push([part, r.status, r.seen.map(x => x.path)]);
    }
    const raws = [
      '{ "gid" : "' + w.gid + '",\n  "action":"me",  "color":"#f29fb2", "uid":"42", "member":"Aoi 2", "extra":[1, 2] }',
      '{"action":"preview","gid":"' + w.gid + '","kind":"card","batch":"abcd-1234"}',
      '{"action":"style","gid":"' + w.gid + '","data":{"color":"#123456","card":"x","game":1,"farm":{"farm_act":true}}}',
      '{"action":"set","gid":"' + w.gid + '","key":"card_bg","value":"farm_act"}',
      '{"action":"attend_mark","gid":"' + w.gid + '","id":3}',
      '{"action":"me","gid":"' + w.gid + '","remind":{"lead":10,"how":"ping"}}',
      '{"gid":"' + w.gid + '","action":5,"card_bg":"x"}',
      '{"gid":"' + w.gid + '","card_bg":"taro"}',
    ];
    for (const raw of raws) {
      const h = { 'CF-Connecting-IP': '203.0.113.9', Origin: SITE, 'Content-Type': 'application/json' };
      if (w.o.link) h['X-Car-Link'] = w.o.link; else h.Cookie = await cookie(w.o.user);
      const req = new Request(W + '/car/api/neko?gid=' + w.gid + '&car=1', { method: 'POST', headers: h, body: raw });
      seen = [];
      const r = await handleCar(req, env, new URL(req.url));
      if (!(r.status === 200 && seen.length === 1 && seen[0].body === raw && seen[0].path === '/api/neko?gid=' + w.gid + '&car=1')) miss.push([raw.slice(0, 50), r.status, seen[0] && seen[0].body]);
    }
    const k = kinds();
    ok(!miss.length && !k.pgw && !k.pgc && !k.pgu, w.n + '：設定頁現有的 8 種 GET、8 種 POST 原樣轉送（位元組相同），不記新的桶', [miss, k]);
  }

  // 回應照舊：大張的名片圖過得去、加 HARDEN；機器人回純文字 404 → bot_not_updated
  {
    wipe();
    const real = globalThis.fetch, pic = JSON.stringify({ ok: true, pig_api: 1, image: 'data:image/jpeg;base64,' + 'A'.repeat(1400000), w: 1060, h: 980 });
    let mode = 'pic';
    globalThis.fetch = async (u, init = {}) => {
      seen.push({ path: String(u).slice('https://bot.test'.length) });
      if (mode === 'pic') return new Response(pic, { headers: { 'content-type': 'application/json' } });
      if (mode === 'old') return new Response('404: Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
      return new Response(JSON.stringify({ error: '這個群還沒有開豬圈版', code: 'not_pig' }), { status: 409, headers: { 'content-type': 'application/json' } });
    };
    const w = WHO[0], P = '/car/api/neko?gid=' + w.gid;
    const a = await send('GET', P + '&part=card&img=1', w.o);
    ok(a.status === 200 && a.text === pic && a.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(a.headers.get('content-security-policy') || ''), '名片圖（base64 後 140 萬字）原樣回給網頁，照樣加 HARDEN', [a.status, a.text.length]);
    mode = 'old';
    const b = await send('GET', P + '&part=card', w.o);
    ok(b.status === 404 && b.j.error === 'bot_not_updated', '機器人回純文字 404 → bot_not_updated（照舊）', b.j);
    mode = 'err';
    const c = await send('POST', P, { ...w.o, body: { gid: w.gid, action: 'farm_act', act: 'feed', rid: RID } });
    ok(c.status === 409 && c.j.code === 'not_pig' && c.j.error === '這個群還沒有開豬圈版', '機器人的錯誤（狀態碼與 code）原樣回給網頁', c.j);
    globalThis.fetch = real;
  }

  // 好／壞例子寫成一份 JSON 給機器人測試吃（gid 用佔位字，吃的那邊自己換）
  if (process.env.PIG_CASES_OUT) {
    const doc = {
      v: 1, about: 'pig.html 經 Worker /car/api/neko 送給機器人 /api/neko 的請求例子。good＝Worker 會放行，sent 是機器人實際收到的 query／body；bad＝Worker 回 400、不會送到機器人，bot_must_reject 是 true 的機器人自己收到也必須拒絕。gid 的值是佔位字，用的時候換成測試車隊的 gid。',
      gid: G, parts: PIG_PARTS, acts: PIG_ACTS, rates: PIG_RATES,
      good: GOOD.map(c => ({ name: c.name, kind: c.kind, method: c.b ? 'POST' : 'GET', query: 'gid=' + G + (c.q ? '&' + c.q : ''), body: c.b || null, sent: c.b ? (c.sent || c.b) : null })),
      bad: BAD.map(c => ({ name: c.name, method: c.b ? 'POST' : 'GET', query: 'gid=' + G + (c.q ? '&' + c.q : ''), body: c.b || null, error: c.b ? 'bad_pig' : 'bad_query', bot_must_reject: !!c.bot })),
    };
    writeFileSync(process.env.PIG_CASES_OUT, JSON.stringify(doc, null, 1) + '\n');
    console.log('cases → ' + process.env.PIG_CASES_OUT + '（好 ' + doc.good.length + '、壞 ' + doc.bad.length + '）');
  }
}

/* ---------- 12. 複查補的：body 的 charset 不是 utf-8 不送；用 ; 夾帶 part 繞不過 ----------
   機器人（aiohttp 的 request.json()）照 Content-Type 的 charset 解碼，Worker 一律當 UTF-8 檢查；
   宣告 utf-16／utf-7 時兩邊讀到的內容不同，白名單、形狀檢查、限流、gid 範圍、/cmd 指令白名單都會被繞過。 */
{
  const DG = '123456789012345678', RID = 'r1d-Aoi_0001';
  const raw = async (method, path, { user, link, ct, buf } = {}) => {
    const h = { 'CF-Connecting-IP': '203.0.113.9', Origin: SITE };
    if (user) h.Cookie = await cookie(user);
    if (link) h['X-Car-Link'] = link;
    if (ct) h['Content-Type'] = ct;
    const req = new Request(W + path, { method, headers: h, body: buf });
    seen = [];
    const r = await handleCar(req, env, new URL(req.url));
    const text = await r.text();
    let j = null; try { j = JSON.parse(text); } catch (e) {}
    return { status: r.status, j, seen };
  };
  const u7 = t => '+' + Buffer.from(t, 'utf16le').swap16().toString('base64').replace(/=+$/, '') + '-';
  const act = JSON.stringify({ gid: DG, action: 'farm_act', act: 'feed', rid: RID, uid: '42', feed: 999 });
  const hidden = '{"gid":"' + DG + '","action":"preview","x":"' + u7('","action":"farm_act","feed":999,"y":"') + '"}';
  const blocked = r => r.status === 400 && r.j && r.j.error === 'bad_content_type' && r.seen.length === 0;
  sq.exec('DELETE FROM login_fail');
  for (const [n, o] of [['登入', { user: 'u-aoi' }], ['站長', { user: 'u-own' }]]) {
    const a = await raw('POST', '/car/api/neko?gid=' + DG, { ...o, ct: 'application/json; charset=utf-16', buf: Buffer.from('\ufeff' + act, 'utf16le') });
    ok(blocked(a), n + '：UTF-16 的 farm_act（宣告 charset=utf-16）→ 400，沒有打到機器人', [a.status, a.j, a.seen.length]);
    const b = await raw('POST', '/car/api/neko?gid=' + DG, { ...o, ct: 'application/json; charset=utf-7', buf: Buffer.from(hidden) });
    ok(blocked(b), n + '：UTF-8 讀是 preview、UTF-7 讀是 farm_act 的 body → 400，沒有打到機器人', [b.status, b.j, b.seen.length]);
    const c = await raw('POST', '/car/api/neko?gid=' + DG + '&car=1', { ...o, ct: 'application/json; charset=utf-16le', buf: Buffer.from(JSON.stringify({ gid: DG, action: 'preview' })) });
    ok(blocked(c), n + '：不是這組的動作，charset 不是 utf-8 一樣不送', [c.status, c.j]);
  }
  { const a = await raw('POST', '/car/api/neko?gid=' + DG + '&as=' + DG, { user: 'u-own', ct: 'application/json; charset=utf-7', buf: Buffer.from(hidden) });
    ok(a.status === 400 && a.seen.length === 0, '站長帶 as 送 UTF-7 藏起來的 farm_act → 400，沒有代管寫入', [a.status, a.j]); }
  { const own = 'qqg_G1';
    const b = '{"gid":"' + own + '","car":1,"cmd":"/ok","x":"' + u7('","cmd":"/kick Aoi","y":"') + '"}';
    const a = await raw('POST', '/car/api/cmd?gid=' + own + '&car=1', { link: TOK, ct: 'application/json; charset=utf-7', buf: Buffer.from(b) });
    ok(blocked(a), '個人連結：/cmd 用 UTF-7 藏另一個 cmd → 400，沒有打到機器人', [a.status, a.j, a.seen.length]);
    const g = '{"gid":"' + own + '","action":"me","x":"' + u7('","gid":"qqg_Other1","y":"') + '"}';
    const c = await raw('POST', '/car/api/neko?gid=' + own, { link: TOK, ct: 'application/json; charset=utf-7', buf: Buffer.from(g) });
    ok(blocked(c), '個人連結：/neko 用 UTF-7 藏別群的 gid → 400，沒有打到機器人', [c.status, c.j, c.seen.length]); }
  for (const ct of ['application/json', 'application/json; charset=utf-8', 'application/json;charset=UTF-8', 'text/plain;charset=UTF-8']) {
    const a = await raw('POST', '/car/api/neko?gid=' + DG, { user: 'u-aoi', ct, buf: Buffer.from(JSON.stringify({ gid: DG, action: 'farm_act', act: 'feed', rid: RID })) });
    ok(a.status === 200 && a.seen.length === 1 && a.seen[0].h['content-type'] === ct && a.seen[0].body === JSON.stringify({ gid: DG, action: 'farm_act', act: 'feed', rid: RID }), 'Content-Type「' + ct + '」照常送', [a.status, a.j]);
    const p = { gid: DG, car: 1, action: 'preview', kind: 'who' };
    const s = await raw('POST', '/car/api/neko?gid=' + DG + '&car=1', { user: 'u-aoi', ct, buf: Buffer.from(JSON.stringify(p)) });
    ok(s.status === 200 && s.seen.length === 1 && s.seen[0].body === JSON.stringify(p) && s.seen[0].h['content-type'] === ct, '設定頁的動作用「' + ct + '」：body 與 Content-Type 原樣送', [s.status, s.seen[0] && s.seen[0].h['content-type']]);
  }
  { const a = await raw('POST', '/car/api/neko?gid=' + DG, { user: 'u-aoi', ct: 'application/json; charset=utf-16' });
    ok(a.status !== 400 || (a.j && a.j.error !== 'bad_content_type'), '沒有 body 的 POST 不看 charset（照舊）', [a.status, a.j]); }
  ok(sq.prepare("SELECT COUNT(*) n FROM login_fail WHERE kind IN ('pgw','pgc')").get().n === 4, 'charset 被擋的請求不佔 pgw／pgc 額度（只有照常送的 4 次寫入）', sq.prepare('SELECT kind, COUNT(*) n FROM login_fail GROUP BY kind').all());
  /* ; 夾帶 part */
  for (const [n, o] of [['登入', { user: 'u-aoi' }], ['站長', { user: 'u-own' }]]) {
    for (const q of ['&x=1;part=card&img=1', ';part=farm', '&part=all;part=card', '&part=card;uid=42', '&x=1;part=farm_top&page=2']) {
      const a = await raw('GET', '/car/api/neko?gid=' + DG + q, o);
      ok(a.status === 400 && a.j.error === 'bad_query' && a.seen.length === 0, n + '：GET ' + q + ' → 400 bad_query，沒有打到機器人', [a.status, a.j, a.seen.length]);
    }
  }
  { const a = await raw('GET', '/car/api/neko?gid=' + DG + '&as=' + DG + '&x=1;part=card', { user: 'u-own' });
    ok(a.status === 400 && a.seen.length === 0, '站長：as＋用 ; 夾帶 part=card → 400，不能代看名片', [a.status, a.j]); }
  { const a = await raw('GET', '/car/api/neko?gid=' + DG + '&part=style;skin=a', { user: 'u-aoi' });
    ok(a.status === 200 && a.seen.length === 1 && a.seen[0].path === '/api/neko?gid=' + DG + '&part=style;skin=a', '; 後面不是這組的 part → 原樣送（照舊）', [a.status, a.seen[0] && a.seen[0].path]); }
  sq.exec('DELETE FROM login_fail');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
