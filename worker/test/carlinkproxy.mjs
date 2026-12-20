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
  const w = await send('POST', '/car/api/signup?gid=qqg_abcdef&car=1', { link: TOK, body: { gid: 'qqg_abcdef', car: 1, hours: '20-22' } });
  ok(w.status === 200 && w.seen.length === 1 && w.seen[0].method === 'POST' && w.seen[0].h['x-caibot-ident'] === LINK_IDENT && JSON.parse(w.seen[0].body).hours === '20-22', '合法 token：寫入也照轉（body 原樣）', [w.status, w.seen[0] && w.seen[0].body]);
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

/* ---------- 8. 每人每分鐘上限 ---------- */
{
  const tok = mint({ v: 1, g: 'GR', m: 'MR', c: 1, e: T + 3600, n: 'r' });
  let last = null, okN = 0;
  for (let i = 0; i < LINK_PROXY_RATE.max + 1; i++) { last = await send('GET', '/car/api/state', { link: tok }); if (last.status === 200) okN++; }
  ok(okN === LINK_PROXY_RATE.max && last.status === 429 && last.j && last.j.error === 'too_many' && last.seen.length === 0, `每人每分鐘 ${LINK_PROXY_RATE.max} 次，超過 → 429`, [okN, last.status]);
  const other = await send('GET', '/car/api/state', { link: TOK });
  ok(other.status === 200, '別人不受影響');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
