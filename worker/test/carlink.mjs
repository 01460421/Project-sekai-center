/* 車隊個人連結（/car/link，carlink.js）回歸測試。用法：node worker/test/carlink.mjs
   重點：
   - 合法 token → 轉到機器人正確的路徑／query，ident 簽章正確（bridgeVerify），ident = {v:1,uid:0,name,dc:null,dn:null,qq:[{g,m,n}]}；
   - signup body 裡的 uid 被拿掉；body 不是物件、太大 → 擋；
   - 壞簽章／過期／超過 7 天／g 格式不對／c 不對／v 不對 → 401（link_bad／link_expired／link_missing）；
   - 只有列出的路由（含 /cmd），其他 404；跨站擋；POST 要本站 Origin；OPTIONS 允許 X-Car-Link；
   - 每人每分鐘 60 次；/car/me 補上 QQ 群名。
   - /borrow（借用群）：只轉 info／apply／cancel／list／revoke，各動作只留自己的欄位，apply 欄位照合約，壞的 400 bad_borrow 不轉。
   另外照 Python 機器人的做法獨立鑄一個 token（HMAC-SHA256 over "carlink.v1."+p），寫出測試向量給機器人端對照。
   D1 用 node:sqlite 模擬；菜根機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { dirname } from 'node:path';
import {
  handleCarLink, verifyLink, linkSig, LINK_RATE, checkProxyBody, checkBorrow,
  PIG_PARTS, PIG_ACTS, pigKind, pigBody, pigQueryOk, pigPostQueryOk, checkPig, rateOk, rateKeyOk,
} from '../src/carlink.js';
import { bridgeVerify } from '../src/bridge.js';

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

/* ---------- 照 Python 機器人的做法鑄 token（不用 carlink.js 的任何函式） ----------
   Python 對照：
     p = base64.urlsafe_b64encode(json.dumps(payload, ensure_ascii=False, separators=(',',':')).encode()).rstrip(b'=').decode()
     s = base64.urlsafe_b64encode(hmac.new(secret.strip().encode(), ('carlink.v1.'+p).encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
   （p 怎麼序列化都可以，Worker 驗的是 p 這串字本身；這裡用緊湊 JSON 跟 Python 那行一致。） */
const mint = (secret, payload) => {
  const p = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const s = createHmac('sha256', String(secret).trim()).update('carlink.v1.' + p).digest('base64url');
  return p + '.' + s;
};

/* 測試向量（給 Python 端交叉驗證） */
{
  const payload = { v: 1, g: 'G1', m: 'M1', c: 1, e: 4102444800, n: '测试' };
  const token = mint('test-secret', payload);
  const out = '/tmp/claude-0/-home-user-Project-sekai-center/dc51e252-205f-5794-bb44-6c12ba810046/scratchpad/carlink_vector.json';
  try { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify({ secret: 'test-secret', payload, token }, null, 2) + '\n'); } catch (e) {}
  console.log('vector secret=test-secret token=' + token);
  const [p] = token.split('.');
  ok(token.split('.')[1] === await linkSig('test-secret', p) && token.split('.')[1] === await linkSig(' test-secret\n', p), 'linkSig 與獨立鑄造的結果相同（密鑰去頭尾空白）');
  // 4102444800 = 2100 年，超過 7 天，正常 verify 會擋；用「現在」= 到期前一天驗格式
  const v = await verifyLink('test-secret', token, 4102444800 - 86400);
  ok(v.ok && v.g === 'G1' && v.m === 'M1' && v.c === 1 && v.n === '测试', '測試向量可驗過（UTF-8 顯示名）', v);
}

/* ---------- 假菜根機器人 ---------- */
const SITE = 'https://project-sekai-center.com';
const W = 'https://games.test';
const SECRET = 'test-secret';
const env = { DB, CAIBOT_BRIDGE_SECRET: SECRET + '\n', CAIBOT_API_BASE: 'https://bot.test/', SITE_BASE: SITE };
let seen = [];
globalThis.fetch = async (u, init = {}) => {
  const s = String(u instanceof Request ? u.url : u);
  if (!s.startsWith('https://bot.test/')) throw new Error('unexpected network call: ' + s);
  const path = s.slice('https://bot.test'.length);
  const headers = new Headers(init.headers);
  const raw = init.body ? new Uint8Array(init.body) : null;
  const rec = { path, method: init.method, headers, raw, body: raw ? new TextDecoder().decode(raw) : '',
    ident: headers.get('x-caibot-ident') ? JSON.parse(Buffer.from(headers.get('x-caibot-ident'), 'base64url').toString('utf8')) : null };
  seen.push(rec);
  const p = path.split('?')[0];
  if (p === '/api/car/me') return new Response(JSON.stringify({ guilds: [{ gid: 'qqg_abcdef', role: 'member' }] }), { headers: { 'content-type': 'application/json' } });
  if (p === '/api/signup' && mode === 'plain404') return new Response('404: Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
  if (p === '/api/signup' && mode === 'hang') throw new DOMException('timeout', 'TimeoutError');
  if (p === '/api/signup' && mode === 'deny') return new Response(JSON.stringify({ error: 'closed', message: '報班已截止' }), { status: 403, headers: { 'content-type': 'application/json' } });
  return new Response(JSON.stringify({ ok: true, path }), { headers: { 'content-type': 'application/json' } });
};
let mode = '';

const NOW = Math.floor(Date.now() / 1000);
const good = (o = {}) => mint(SECRET, { v: 1, g: 'G_grp-1', m: 'M_mem-1', c: 3, e: NOW + 3600, n: '小明', ...o });

async function send(method, path, { token, body, origin = SITE, headers = {}, raw } = {}) {
  const h = { 'CF-Connecting-IP': '203.0.113.9', ...headers };
  if (origin) h.Origin = origin;
  if (token !== undefined) h['X-Car-Link'] = token;
  if (body !== undefined) h['Content-Type'] = 'application/json';
  const req = new Request(W + path, { method, headers: h, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
  seen = [];
  const r = await handleCarLink(req, env, new URL(req.url));
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, j, text, seen, r };
}
async function sigOk(rec) {
  const req = { method: rec.method, headers: rec.headers };
  const v = await bridgeVerify(SECRET, req, rec.path, rec.raw);
  return v.ok;
}

/* 合法的 signup body（各測試共用） */
const SB = { gid: 'qqg_abcdef', car: 1, date: '2026-12-21', hours: ['20:00'], action: 'add', role: 'pusher' };

/* ---------- 1. 合法 token 的各條路由 ---------- */
{
  const tk = good();
  const a = await send('GET', '/car/link/car/me', { token: tk });
  ok(a.status === 200 && a.seen.length === 1 && a.seen[0].path === '/api/car/me' && a.seen[0].method === 'GET', 'GET /car/link/car/me → /api/car/me', [a.status, a.seen[0] && a.seen[0].path]);
  ok(await sigOk(a.seen[0]), 'car/me：簽章 bridgeVerify 驗得過');
  ok(JSON.stringify(a.seen[0].ident) === JSON.stringify({ v: 1, uid: 0, name: '小明', dc: null, dn: null, qq: [{ g: 'G_grp-1', m: 'M_mem-1', n: '小明' }] }), 'ident 格式與鍵順序照合約', a.seen[0].ident);
  ok(a.seen[0].headers.get('x-caibot-ip') === '203.0.113.9', 'ident 的 IP 是 CF-Connecting-IP');
  ok(a.r.headers.get('access-control-allow-origin') === SITE && a.r.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(a.r.headers.get('content-security-policy') || ''), 'CORS 允許本站、加 HARDEN');
  ok(a.j && a.j.guilds && a.j.guilds[0].gid === 'qqg_abcdef' && 'name' in a.j.guilds[0], '/car/me 補上 QQ 群名（自動編號）', a.j);
  ok(!a.seen[0].headers.get('x-car-link') && !a.seen[0].headers.get('cookie'), '客戶端的 X-Car-Link 不轉給機器人');

  const b = await send('GET', '/car/link/state?gid=qqg_abcdef&car=3', { token: tk });
  ok(b.status === 200 && b.seen[0].path === '/api/state?gid=qqg_abcdef&car=3' && await sigOk(b.seen[0]), 'GET /car/link/state：query 原樣轉、簽章對', b.seen[0] && b.seen[0].path);
  const b2 = await send('GET', '/car/link/state?car=2&gid=qqg_%61b', { token: tk });
  ok(b2.status === 200 && b2.seen[0].path === '/api/state?car=2&gid=qqg_%61b', 'state：順序與 %XX 一字不差', b2.seen[0] && b2.seen[0].path);
  const b3 = await send('GET', '/car/link/state', { token: tk });
  ok(b3.status === 200 && b3.seen[0].path === '/api/state', 'state：沒 query 也轉（交給機器人判斷）');
  for (const q of ['?gid=a&uid=qq_x', '?gid=a&gid=b', '?as=x', '?gid=a&car=1&car=2', '?%67id=a&gid=b']) {
    const c = await send('GET', '/car/link/state' + q, { token: tk });
    ok(c.status === 400 && c.j.error === 'bad_query' && c.seen.length === 0, 'state：不允許的 query ' + q + ' → 400', [c.status, c.j]);
  }

  for (const [pth, rest] of [['/car/link/me', '/api/me'], ['/car/link/members', '/api/members']]) {
    const e = await send('GET', pth + '?gid=qqg_abcdef&car=1', { token: tk });
    ok(e.status === 200 && e.seen[0].path === rest + '?gid=qqg_abcdef&car=1' && await sigOk(e.seen[0]), 'GET ' + pth + ' → ' + rest + '（唯讀、簽章對）', e.seen[0] && e.seen[0].path);
    const e2 = await send('GET', pth + '?gid=a&q=x', { token: tk });
    ok(e2.status === 400 && e2.seen.length === 0, pth + '：不允許的 query → 400');
    const e3 = await send('POST', pth, { token: tk, body: {} });
    ok(e3.status === 404 && e3.seen.length === 0, 'POST ' + pth + ' → 404（只能讀）');
  }

  const body = { gid: 'qqg_abcdef', car: 3, date: '2026-12-21', hours: ['20:00', '21:00'], action: 'add', role: 'pusher', uid: 'qq_SOMEONE_ELSE' };
  const d = await send('POST', '/car/link/signup', { token: tk, body });
  const fwd = d.seen[0] && JSON.parse(d.seen[0].body);
  ok(d.status === 200 && d.seen[0].path === '/api/signup' && d.seen[0].method === 'POST', 'POST /car/link/signup → /api/signup', [d.status, d.j]);
  ok(fwd && !('uid' in fwd) && fwd.gid === 'qqg_abcdef' && fwd.hours.length === 2 && fwd.action === 'add' && fwd.role === 'pusher', 'signup：uid 被拿掉，其他欄位不動', fwd);
  ok(await sigOk(d.seen[0]) && d.seen[0].headers.get('content-type') === 'application/json', 'signup：簽章（含 body 雜湊）驗得過、Content-Type JSON');
  ok(d.seen[0].ident.qq[0].m === 'M_mem-1' && d.seen[0].ident.uid === 0, 'signup：身分只看 token');

  const cb = { gid: 'qqg_abcdef', car: 2, cmd: '/h 20-24 2026-12-21', uid: 'qq_SOMEONE_ELSE' };
  const c = await send('POST', '/car/link/cmd', { token: tk, body: cb });
  const cf = c.seen[0] && JSON.parse(c.seen[0].body);
  ok(c.status === 200 && c.seen[0].path === '/api/cmd' && c.seen[0].method === 'POST', 'POST /car/link/cmd → /api/cmd', [c.status, c.j]);
  ok(cf && !('uid' in cf) && cf.gid === 'qqg_abcdef' && cf.car === 2 && cf.cmd === '/h 20-24 2026-12-21', 'cmd：uid 被拿掉，指令原樣轉', cf);
  ok(await sigOk(c.seen[0]) && c.seen[0].ident.qq[0].m === 'M_mem-1', 'cmd：簽章驗得過、身分只看 token');
  const c2 = await send('GET', '/car/link/cmd', { token: tk });
  ok(c2.status === 404 && c2.seen.length === 0, 'GET /car/link/cmd → 404');
  const c3 = await send('POST', '/car/link/cmd', { token: tk, origin: 'https://evil.example', body: { cmd: '/开班' } });
  ok(c3.status === 403 && c3.seen.length === 0, 'cmd 別站 Origin → 403');
  const c4 = await send('POST', '/car/link/cmd', { token: tk, raw: '[1]', headers: { 'Content-Type': 'application/json' } });
  ok(c4.status === 400 && c4.j.error === 'bad_json' && c4.seen.length === 0, 'cmd body 陣列 → 400');
  const c5 = await send('POST', '/car/link/cmd', { token: tk, body: { cmd: 'x'.repeat(17 * 1024) } });
  ok(c5.status === 413 && c5.seen.length === 0, 'cmd body 超過 16 KB → 413');
  const c6 = await send('POST', '/car/link/cmd', { token: 'abc', body: { cmd: '/h 20-24' } });
  ok(c6.status === 401 && c6.seen.length === 0, 'cmd 壞 token → 401');
}

/* ---------- 2. token 驗證 ---------- */
{
  const T = [
    ['沒帶', undefined, 'link_missing'],
    ['空字串', '', 'link_missing'],
    ['亂碼', 'abc', 'link_bad'],
    ['簽章錯', good().slice(0, -2) + (good().slice(-2) === 'AA' ? 'AB' : 'AA'), 'link_bad'],
    ['別的密鑰', mint('other', { v: 1, g: 'G', m: 'M', c: 1, e: NOW + 60, n: '' }), 'link_bad'],
    ['過期', good({ e: NOW - 1 }), 'link_expired'],
    ['剛好到期', good({ e: NOW }), 'link_expired'],
    ['超過 7 天', good({ e: NOW + 7 * 86400 + 120 }), 'link_bad'],
    ['沒有 e', mint(SECRET, { v: 1, g: 'G', m: 'M', c: 1, n: '' }), 'link_bad'],
    ['e 是字串', good({ e: String(NOW + 60) }), 'link_bad'],
    ['v=2', good({ v: 2 }), 'link_bad'],
    ['g 有斜線', good({ g: 'G/1' }), 'link_bad'],
    ['g 太長', good({ g: 'G'.repeat(101) }), 'link_bad'],
    ['m 空', good({ m: '' }), 'link_bad'],
    ['g 是數字', good({ g: 123 }), 'link_bad'],
    ['c=0', good({ c: 0 }), 'link_bad'],
    ['c=11', good({ c: 11 }), 'link_bad'],
    ['c=1.5', good({ c: 1.5 }), 'link_bad'],
    ['c 是字串', good({ c: '1' }), 'link_bad'],
    ['payload 是陣列', (() => { const p = Buffer.from('[1]').toString('base64url'); return p + '.' + createHmac('sha256', SECRET).update('carlink.v1.' + p).digest('base64url'); })(), 'link_bad'],
    ['payload 不是 JSON', (() => { const p = Buffer.from('{oops').toString('base64url'); return p + '.' + createHmac('sha256', SECRET).update('carlink.v1.' + p).digest('base64url'); })(), 'link_bad'],
    ['有 padding', good() + '=', 'link_bad'],
  ];
  for (const [label, tk, err] of T) {
    const r = await send('GET', '/car/link/car/me', { token: tk });
    ok(r.status === 401 && r.j && r.j.error === err && typeof r.j.message === 'string' && r.j.message.length > 0 && r.seen.length === 0, 'token ' + label + ' → 401 ' + err, [r.status, r.j]);
  }
  const ws = await send('GET', '/car/link/car/me', { token: '  ' + good() + '  ' });
  ok(ws.status === 200, 'token 前後空白容忍');
  const sixDays = await send('GET', '/car/link/car/me', { token: good({ e: NOW + 6 * 86400 }) });
  ok(sixDays.status === 200, '6 天後到期的 token 可用');
  const noName = await send('GET', '/car/link/car/me', { token: good({ n: undefined }) });
  ok(noName.status === 200 && noName.seen[0].ident.name === '' && noName.seen[0].ident.qq[0].n === '', '沒有 n → 空字串');
}

/* ---------- 3. 路由、方法、Origin、OPTIONS ---------- */
{
  const tk = good();
  for (const [m, p] of [['GET', '/car/link'], ['GET', '/car/link/'], ['GET', '/car/link/signup'], ['POST', '/car/link/state'], ['POST', '/car/link/car/me'],
    ['GET', '/car/link/owner/guilds'], ['GET', '/car/link/car/me/'], ['GET', '/car/link/CAR/ME'], ['DELETE', '/car/link/signup'], ['PUT', '/car/link/signup'], ['GET', '/car/link/../api/car/me']]) {
    const r = await send(m, p, { token: tk, body: m === 'GET' || m === 'DELETE' ? undefined : {} });
    ok(r.status === 404 && r.j && r.j.error === 'not_found' && r.seen.length === 0, '不允許的路由 ' + m + ' ' + p + ' → 404', [r.status, r.j]);
  }
  const x1 = await send('GET', '/car/link/car/me', { token: tk, origin: 'https://evil.example' });
  ok(x1.status === 403 && x1.j.error === 'bad_origin' && x1.seen.length === 0, 'GET 跨站 Origin → 403');
  const x2 = await send('GET', '/car/link/car/me', { token: tk, origin: null, headers: { 'Sec-Fetch-Site': 'cross-site' } });
  ok(x2.status === 403 && x2.seen.length === 0, 'GET Sec-Fetch-Site cross-site → 403');
  const x3 = await send('GET', '/car/link/car/me', { token: tk, origin: null, headers: { 'Sec-Fetch-Site': 'same-site' } });
  ok(x3.status === 200, 'GET same-site 放行');
  const x4 = await send('POST', '/car/link/signup', { token: tk, origin: null, body: { a: 1 } });
  ok(x4.status === 403 && x4.seen.length === 0, 'POST 沒有 Origin → 403');
  const x5 = await send('POST', '/car/link/signup', { token: tk, origin: 'https://evil.example', body: { a: 1 } });
  ok(x5.status === 403 && x5.seen.length === 0, 'POST 別站 Origin → 403');
  const x6 = await send('POST', '/car/link/signup', { token: tk, origin: 'https://www.project-sekai-center.com', body: SB });
  ok(x6.status === 200, 'POST www 子網域 Origin 放行');

  const o = await send('OPTIONS', '/car/link/signup', { headers: { 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-car-link' } });
  const ah = (o.r.headers.get('access-control-allow-headers') || '').toLowerCase();
  ok(o.status === 204 && /x-car-link/.test(ah) && /content-type/.test(ah) && /POST/.test(o.r.headers.get('access-control-allow-methods') || '') && o.r.headers.get('access-control-allow-origin') === SITE, 'OPTIONS 允許 X-Car-Link、Content-Type、POST、本站', [o.status, ah]);
  const o2 = await send('OPTIONS', '/car/link/signup', { origin: 'https://evil.example' });
  ok(!o2.r.headers.get('access-control-allow-origin'), 'OPTIONS 別站：不給 Allow-Origin');
}

/* ---------- 4. body ---------- */
{
  const tk = good();
  for (const [label, raw] of [['陣列', '[1]'], ['字串', '"x"'], ['null', 'null'], ['壞 JSON', '{oops'], ['空', '']]) {
    const r = await send('POST', '/car/link/signup', { token: tk, raw, headers: { 'Content-Type': 'application/json' } });
    ok(r.status === 400 && r.j.error === 'bad_json' && r.seen.length === 0, 'signup body ' + label + ' → 400', [r.status, r.j]);
  }
  const big = await send('POST', '/car/link/signup', { token: tk, body: { pad: 'x'.repeat(17 * 1024) } });
  ok(big.status === 413 && big.seen.length === 0, 'signup body 超過 16 KB → 413');
}

/* ---------- 4b. signup／cmd body 形狀檢查（Worker 先擋，不轉給機器人） ---------- */
{
  // 每次換一個人，免得撞到每分鐘 60 次的限流
  let nShape = 0;
  const T = () => good({ m: 'M_shape' + (++nShape) });
  const sOk = async (label, patch) => {
    const r = await send('POST', '/car/link/signup', { token: T(), body: { ...SB, ...patch } });
    ok(r.status === 200 && r.seen.length === 1, 'signup 合法：' + label, [r.status, r.j]);
    return r;
  };
  await sOk('hours 整數 0 與 23', { hours: [0, 23] });
  await sOk('hours "24:00"（跨日列）', { hours: ['24:00'] });
  await sOk('hours 剛好 24 個', { hours: Array.from({ length: 24 }, (_, i) => i) });
  await sOk('action cancel', { action: 'cancel' });
  await sOk('role 省略', { role: undefined });
  await sOk('role s6', { role: 's6' });
  await sOk('car 10（token 的上限）', { car: 10 });
  await sOk('閏年 2028-02-29', { date: '2028-02-29' });
  const rm = await sOk('action remove', { action: 'remove' });
  ok(rm.seen[0] && JSON.parse(rm.seen[0].body).action === 'cancel', 'signup：remove 轉給機器人時改成 cancel', rm.seen[0] && rm.seen[0].body);
  const badS = [
    ['沒有 gid', { gid: undefined }], ['gid 是數字', { gid: 123 }], ['gid 有空白', { gid: 'qqg abc' }], ['gid 太長', { gid: 'g'.repeat(101) }],
    ['car 是字串', { car: '1' }], ['car 0', { car: 0 }], ['car 11', { car: 11 }], ['car 1.5', { car: 1.5 }], ['沒有 car', { car: undefined }],
    ['date 斜線', { date: '2026/12/21' }], ['date 不存在的日子', { date: '2026-02-30' }], ['date 13 月', { date: '2026-13-01' }], ['date 數字', { date: 20261221 }], ['date 多字', { date: '2026-12-21x' }],
    ['hours 不是陣列', { hours: '20:00' }], ['hours 空', { hours: [] }], ['hours 25 個', { hours: Array.from({ length: 25 }, (_, i) => i % 24) }],
    ['hours 24（整數）', { hours: [24] }], ['hours -1', { hours: [-1] }], ['hours 1.5', { hours: [1.5] }], ['hours "25:00"', { hours: ['25:00'] }],
    ['hours "24:30"', { hours: ['24:30'] }], ['hours "20"', { hours: ['20'] }], ['hours "20:00\n"', { hours: ['20:00\n'] }], ['hours 物件', { hours: [{ h: 1 }] }],
    ['hours 重複', { hours: ['20:00', '20:00'] }], ['hours null', { hours: [null] }],
    ['action 錯', { action: 'delete' }], ['沒有 action', { action: undefined }], ['role 錯', { role: 'admin' }], ['role 數字', { role: 1 }],
  ];
  for (const [label, patch] of badS) {
    const r = await send('POST', '/car/link/signup', { token: T(), body: { ...SB, ...patch } });
    ok(r.status === 400 && r.j && r.j.error === 'bad_signup' && /[\u4e00-\u9fff]/.test(r.j.message || '') && r.seen.length === 0, 'signup 擋：' + label + ' → 400 bad_signup', [r.status, r.j]);
  }

  const CB = { gid: 'qqg_abcdef', car: 1 };
  const cGood = ['/h 20-24 2026-12-21', '／外援 20-21 2026-12-21', 'h 20-24', '/H 20-24', '/锁班 20-22 2026-12-21', '/恢复锁班', '/登记 小明 3.5/2.7',
    '/砍跑 20-22 2026-12-21', '/我的班表 文字', '/r 20-22,23-24 2026-12-21 2', '/代报 小明 3.5 20-22 2026-12-21 s6', '/x', '  /缺 2026-12-21', '/h 20-24　2026-12-21', '/' + 'h ' + 'x'.repeat(197)];
  for (const cmd of cGood) {
    const r = await send('POST', '/car/link/cmd', { token: T(), body: { ...CB, cmd } });
    ok(r.status === 200 && r.seen.length === 1 && JSON.parse(r.seen[0].body).cmd === cmd, 'cmd 合法、原樣轉：' + JSON.stringify(cmd).slice(0, 40), [r.status, r.j]);
  }
  const cBad = [
    ['換行', '/h 20-24\n/开班'], ['CR', '/h 20-24\r'], ['tab', '/h\t20-24'], ['NUL', '/h 20\u0000'], ['DEL', '/h 20\u007f'], ['C1', '/h 20\u0085'],
    ['零寬空白', '/h\u200b 20-24'], ['BOM', '\ufeff/h 20-24'], ['方向控制', '/h 20-24\u202e'], ['行分隔', '/h 20-24\u2028/开班'],
    ['201 字', '/h ' + 'x'.repeat(198)], ['空字串', ''], ['只有空白', '   '], ['只有斜線', '/'],
    ['不在白名單', '/踢人 小明'], ['白名單字首＋其他字', '/hx 20-24'], ['黏在一起', '/h20-24'], ['s6 不是指令', '/s6 20-24'], ['雙斜線', '//h 20-24'],
  ];
  for (const [label, cmd] of cBad) {
    const r = await send('POST', '/car/link/cmd', { token: T(), body: { ...CB, cmd } });
    ok(r.status === 400 && r.j && r.j.error === 'bad_cmd' && /[\u4e00-\u9fff]/.test(r.j.message || '') && r.seen.length === 0, 'cmd 擋：' + label + ' → 400 bad_cmd', [r.status, r.j]);
  }
  for (const [label, patch] of [['cmd 是數字', { cmd: 5 }], ['沒有 cmd', { cmd: undefined }], ['cmd 陣列', { cmd: ['/h'] }], ['沒有 gid', { gid: undefined }], ['car 字串', { car: '2' }], ['car 0', { car: 0 }]]) {
    const r = await send('POST', '/car/link/cmd', { token: T(), body: { ...CB, cmd: '/h 20-24', ...patch } });
    ok(r.status === 400 && r.j && r.j.error === 'bad_cmd' && r.seen.length === 0, 'cmd 擋：' + label + ' → 400', [r.status, r.j]);
  }
  // 檢查在驗 token 之後：壞 token 的壞指令仍是 401，不洩漏白名單
  const nt = await send('POST', '/car/link/cmd', { token: 'abc', body: { ...CB, cmd: '/踢人' } });
  ok(nt.status === 401, 'cmd 壞 token＋壞指令 → 401（先驗身分）');
}

/* ---------- 4c. 借用群 /car/link/borrow ---------- */
{
  let nB = 0;
  const T = () => good({ m: 'M_borrow' + (++nB) });
  const AP = { gid: 'qqg_HUB', action: 'apply', event_id: 123, team: '星空車隊', type: 'run', platform: 'qq', group_no: '123456789', cars: 2, people: 30, features: ['signup', 'schedule'], note: '晚上場為主', agree: true };
  const post = body => send('POST', '/car/link/borrow', { token: T(), body });
  const fwdOf = r => r.seen[0] && JSON.parse(r.seen[0].body);

  const i = await post({ gid: 'qqg_HUB', action: 'info', uid: 'qq_OTHER', car: 1, extra: 'x' });
  const fi = fwdOf(i);
  ok(i.status === 200 && i.seen.length === 1 && i.seen[0].path === '/api/borrow' && i.seen[0].method === 'POST', 'POST /car/link/borrow → /api/borrow', [i.status, i.j]);
  ok(fi && JSON.stringify(fi) === JSON.stringify({ gid: 'qqg_HUB', action: 'info', car: 1 }), 'borrow info：uid 與多餘欄位拿掉，只留 gid／action（／car）', fi);
  ok(await sigOk(i.seen[0]) && i.seen[0].ident.qq[0].m.indexOf('M_borrow') === 0 && i.seen[0].ident.uid === 0, 'borrow：簽章驗得過、身分只看 token');
  const i2 = await post({ gid: 'qqg_HUB', action: 'info' });
  ok(i2.status === 200 && JSON.stringify(fwdOf(i2)) === JSON.stringify({ gid: 'qqg_HUB', action: 'info' }), 'borrow info：不帶 car 也可以', fwdOf(i2));

  const a = await post({ ...AP, team: '  星空車隊  ', status: 'approved', queue: 0, bind_code: 'XXXX' });
  const fa = fwdOf(a);
  ok(a.status === 200 && fa && fa.team === '星空車隊' && fa.cars === 2 && fa.people === 30 && fa.agree === true && fa.features.join() === 'signup,schedule' && fa.note === '晚上場為主', 'borrow apply 合法：原樣轉（字串去頭尾空白）', fa);
  ok(fa && !('status' in fa) && !('queue' in fa) && !('bind_code' in fa), 'borrow apply：客戶端不能自己帶 status／queue／bind_code', fa);
  const okCases = [
    ['event_id 字串', { event_id: 'ev_123' }], ['Discord 伺服器 ID', { platform: 'discord', group_no: '987654321098765432' }], ['Discord 文字', { platform: 'discord', group_no: 'sekai-team' }],
    ['沒有 features', { features: undefined }], ['features 全選', { features: ['signup', 'schedule', 'call', 'room', 'sheet'] }], ['沒有 note', { note: undefined }],
    ['note 剛好 200 字', { note: '字'.repeat(200) }], ['team 剛好 30 字', { team: '隊'.repeat(30) }], ['cars 9、people 200', { cars: 9, people: 200 }], ['cars 1、people 1', { cars: 1, people: 1 }],
    ['類型 private', { type: 'private' }], ['類型 support', { type: 'support' }], ['群號 5 位', { group_no: '12345' }], ['群號 12 位', { group_no: '123456789012' }],
  ];
  for (const [label, patch] of okCases) {
    const r = await post({ ...AP, ...patch });
    ok(r.status === 200 && r.seen.length === 1, 'borrow apply 合法：' + label, [r.status, r.j]);
  }
  const nf = await post({ ...AP, features: undefined, note: undefined });
  ok(nf.status === 200 && Array.isArray(fwdOf(nf).features) && fwdOf(nf).features.length === 0 && fwdOf(nf).note === '', 'borrow apply：沒帶 features／note → 補成 [] 與空字串', fwdOf(nf));

  const badCases = [
    ['沒有 gid', { gid: undefined }], ['gid 有空白', { gid: 'qqg HUB' }], ['car 0', { car: 0 }], ['car 字串', { car: '1' }],
    ['action 錯', { action: 'approve' }], ['action 數字', { action: 1 }], ['沒有 action', { action: undefined }],
    ['沒有 event_id', { event_id: undefined }], ['event_id 有斜線', { event_id: 'a/b' }], ['event_id 負數', { event_id: -1 }], ['event_id 小數', { event_id: 1.5 }], ['event_id 物件', { event_id: { $gt: 0 } }],
    ['team 空', { team: '' }], ['team 只有空白', { team: '   ' }], ['team 31 字', { team: '隊'.repeat(31) }], ['team 換行', { team: '星空\n車隊' }], ['team 零寬', { team: '星\u200b空' }], ['team 數字', { team: 123 }],
    ['type 錯', { type: 'rent' }], ['沒有 type', { type: undefined }], ['platform 錯', { platform: 'line' }],
    ['QQ 群號 4 位', { group_no: '1234' }], ['QQ 群號 13 位', { group_no: '1234567890123' }], ['QQ 群號有字母', { group_no: '12345a' }], ['QQ 群號是數字型別', { group_no: 123456789 }], ['QQ 群號中間空白', { group_no: '123 456' }],
    ['Discord ID 空', { platform: 'discord', group_no: '' }], ['Discord ID 41 字', { platform: 'discord', group_no: 'x'.repeat(41) }], ['Discord ID tab', { platform: 'discord', group_no: 'a\tb' }],
    ['cars 0', { cars: 0 }], ['cars 10', { cars: 10 }], ['cars 字串', { cars: '2' }], ['cars 小數', { cars: 1.5 }],
    ['people 0', { people: 0 }], ['people 201', { people: 201 }], ['people 字串', { people: '30' }],
    ['features 字串', { features: 'signup' }], ['features 不認得', { features: ['ban'] }], ['features 重複', { features: ['call', 'call'] }], ['features 太多', { features: ['signup', 'schedule', 'call', 'room', 'sheet', 'signup'] }], ['features 有數字', { features: [1] }],
    ['note 201 字', { note: '字'.repeat(201) }], ['note 換行', { note: '第一行\n第二行' }], ['note 方向控制', { note: 'abc\u202e' }], ['note 數字', { note: 5 }],
    ['沒有 agree', { agree: undefined }], ['agree 字串 true', { agree: 'true' }], ['agree 1', { agree: 1 }], ['agree false', { agree: false }],
  ];
  for (const [label, patch] of badCases) {
    const r = await post({ ...AP, ...patch });
    ok(r.status === 400 && r.j && r.j.error === 'bad_borrow' && /[\u4e00-\u9fff]/.test(r.j.message || '') && r.j.message.length <= 40 && r.seen.length === 0, 'borrow apply 擋：' + label + ' → 400 bad_borrow', [r.status, r.j]);
  }

  const c = await post({ gid: 'qqg_HUB', action: 'cancel', id: 'B7', team: 'x' });
  ok(c.status === 200 && JSON.stringify(fwdOf(c)) === JSON.stringify({ gid: 'qqg_HUB', action: 'cancel', id: 'B7' }), 'borrow cancel：只留 id', fwdOf(c));
  const c2 = await post({ gid: 'qqg_HUB', action: 'cancel', id: 17 });
  ok(c2.status === 200, 'borrow cancel：id 可以是整數');
  for (const [label, body] of [['沒有 id', { action: 'cancel' }], ['id 空字串', { action: 'cancel', id: '' }], ['id 有空白', { action: 'cancel', id: 'B 7' }], ['id 陣列', { action: 'cancel', id: ['B7'] }]]) {
    const r = await post({ gid: 'qqg_HUB', ...body });
    ok(r.status === 400 && r.j.error === 'bad_borrow' && r.seen.length === 0, 'borrow cancel 擋：' + label, [r.status, r.j]);
  }
  const l = await post({ gid: 'qqg_HUB', action: 'list', event_id: 123, id: 'zz' });
  ok(l.status === 200 && JSON.stringify(fwdOf(l)) === JSON.stringify({ gid: 'qqg_HUB', action: 'list', event_id: 123 }), 'borrow list：只留 event_id', fwdOf(l));
  const l2 = await post({ gid: 'qqg_HUB', action: 'list' });
  ok(l2.status === 200, 'borrow list：event_id 可省略');
  const l3 = await post({ gid: 'qqg_HUB', action: 'list', event_id: 'a b' });
  ok(l3.status === 400 && l3.seen.length === 0, 'borrow list：event_id 格式錯 → 400');
  const v = await post({ gid: 'qqg_HUB', action: 'revoke', id: 'B7', reason: '  重複申請  ' });
  ok(v.status === 200 && JSON.stringify(fwdOf(v)) === JSON.stringify({ gid: 'qqg_HUB', action: 'revoke', id: 'B7', reason: '重複申請' }), 'borrow revoke：id＋reason（去頭尾空白）', fwdOf(v));
  for (const [label, patch] of [['沒有原因', { reason: undefined }], ['原因空白', { reason: '  ' }], ['原因 101 字', { reason: 'x'.repeat(101) }], ['原因換行', { reason: 'a\nb' }], ['沒有 id', { id: undefined }]]) {
    const r = await post({ gid: 'qqg_HUB', action: 'revoke', id: 'B7', reason: '重複', ...patch });
    ok(r.status === 400 && r.j.error === 'bad_borrow' && r.seen.length === 0, 'borrow revoke 擋：' + label, [r.status, r.j]);
  }
  const g = await send('GET', '/car/link/borrow', { token: T() });
  ok(g.status === 404 && g.seen.length === 0, 'GET /car/link/borrow → 404（只收 POST）');
  const xo = await send('POST', '/car/link/borrow', { token: T(), origin: 'https://evil.example', body: { gid: 'qqg_HUB', action: 'info' } });
  ok(xo.status === 403 && xo.seen.length === 0, 'borrow 別站 Origin → 403');
  const nt = await send('POST', '/car/link/borrow', { token: 'abc', body: { gid: 'qqg_HUB', action: 'nope' } });
  ok(nt.status === 401 && nt.seen.length === 0, 'borrow 壞 token＋壞 body → 401（先驗身分）');
  const arr = await send('POST', '/car/link/borrow', { token: T(), raw: '[1]', headers: { 'Content-Type': 'application/json' } });
  ok(arr.status === 400 && arr.j.error === 'bad_json' && arr.seen.length === 0, 'borrow body 陣列 → 400 bad_json');
  const big = await send('POST', '/car/link/borrow', { token: T(), body: { gid: 'qqg_HUB', action: 'info', pad: 'x'.repeat(17 * 1024) } });
  ok(big.status === 413 && big.seen.length === 0, 'borrow body 超過 16 KB → 413');
  // checkBorrow 單獨呼叫：就地整理
  const bb = { gid: 'g', action: 'info', hack: 1 };
  ok(checkBorrow(bb) === null && !('hack' in bb), 'checkBorrow：info 丟掉多餘鍵');
  ok(checkProxyBody('/borrow', { action: 'x' }) === null, 'checkProxyBody 不處理 /borrow（借用不走 /car/api 代理）');
}

/* ---------- 5. 上游錯誤 ---------- */
{
  const tk = good({ m: 'M_err' });
  mode = 'deny';
  const a = await send('POST', '/car/link/signup', { token: tk, body: SB });
  ok(a.status === 403 && a.j.error === 'closed', '機器人的規則錯誤原樣回（403 JSON）', a.j);
  mode = 'plain404';
  const b = await send('POST', '/car/link/signup', { token: tk, body: SB });
  ok(b.status === 404 && b.j.error === 'bot_not_updated', '機器人純文字 404 → bot_not_updated', b.j);
  mode = 'hang';
  const c = await send('POST', '/car/link/signup', { token: tk, body: SB });
  ok(c.status === 504 && c.j.error === 'bot_timeout', '逾時 → 504 bot_timeout', c.j);
  mode = '';
  const nc = await handleCarLink(new Request(W + '/car/link/car/me', { headers: { 'X-Car-Link': tk, Origin: SITE } }), { DB }, new URL(W + '/car/link/car/me'));
  ok(nc.status === 503, '沒設定密鑰 → 503 car_not_configured');
}

/* ---------- 6. 限流（每人每分鐘 60 次） ---------- */
{
  const tk = good({ m: 'M_rate' });
  let last = null, okN = 0;
  for (let i = 0; i < LINK_RATE.max + 1; i++) { last = await send('GET', '/car/link/car/me', { token: tk }); if (last.status === 200) okN++; }
  ok(okN === LINK_RATE.max && last.status === 429 && last.j.error === 'too_many' && last.seen.length === 0, '第 61 次 → 429 too_many', [okN, last.status]);
  const other = await send('GET', '/car/link/car/me', { token: good({ m: 'M_rate2' }) });
  ok(other.status === 200, '別人不受影響');
  const sameP = await send('GET', '/car/link/car/me', { token: good({ m: 'M_rate', c: 5 }) });
  ok(sameP.status === 429, '同一個人換一條 token 也算同一份額度');
}

/* ---------- checkProxyBody：完整車隊頁經 /car/api/* 帶個人連結的寫入，跟 /car/link/* 同一套規則 ---------- */
{
  const G = { gid: 'qqg_abcdef', car: 1 };
  ok(checkProxyBody('/state', { anything: '\n' }) === null, 'checkProxyBody：/cmd、/signup 以外不管');
  ok(checkProxyBody('/cmd', { ...G, cmd: '/缺 2026-12-21' }) === null, 'checkProxyBody：合格的 /cmd 放行');
  ok(/換行|控制/.test(checkProxyBody('/cmd', { ...G, cmd: '/h 20-22\n/开班' }) || ''), 'checkProxyBody：/cmd 有換行 → 擋');
  ok(/不能送/.test(checkProxyBody('/cmd', { ...G, cmd: '/踢人' }) || ''), 'checkProxyBody：/cmd 不在白名單 → 擋');
  const b = { ...G, car: 40, date: '2026-12-21', hours: ['20:00'], action: 'remove', role: 's6', uid: 'qq_x', multi: '三開' };
  ok(checkProxyBody('/signup', b) === null && b.action === 'cancel' && b.car === 40, 'checkProxyBody：/signup 合格（車號到 99、uid、multi）並把 remove 改 cancel');
  ok(checkProxyBody('/signup', { ...G, car: 100, date: '2026-12-21', hours: ['20:00'], action: 'add' }) !== null, 'checkProxyBody：車號 100 → 擋');
  ok(checkProxyBody('/signup', { ...G, date: '2026-12-21', hours: ['20:00'], action: 'add', multi: '五開' }) !== null, 'checkProxyBody：multi 不對 → 擋');
  ok(checkProxyBody('/signup', { ...G, date: '2026-12-21', hours: ['20:00'], action: 'add', uid: { $ne: 1 } }) !== null, 'checkProxyBody：uid 不是字串／整數 → 擋');
  ok(checkProxyBody('/signup', { ...G, hours: '20-22' }) !== null, 'checkProxyBody：hours 字串、沒日期 → 擋');
  ok(checkProxyBody('/signup', [1]) !== null, 'checkProxyBody：body 是陣列 → 擋');
}

/* ---------- Discord 設定頁連結（k:'dc'）不能走 /car/link/* ---------- */
{
  const now = Math.floor(Date.now() / 1000), t = mint(SECRET, { v: 1, k: 'dc', g: '123456789012345678', m: '223456789012345678', c: 1, e: now + 600, n: 'a' });
  const v = await verifyLink(SECRET, t); ok(v.ok && v.k === 'dc', 'k:dc 的 token 驗得過，k 有帶出來', v);
  const q = await verifyLink(SECRET, mint(SECRET, { v: 1, g: 'G1', m: 'M1', c: 1, e: now + 600, n: 'a' })); ok(q.ok && q.k === '', 'QQ token 的 k 是空字串', q);
  for (const [m, path, body] of [['GET', '/car/link/state?gid=123456789012345678'], ['GET', '/car/link/car/me'], ['POST', '/car/link/signup', { gid: '123456789012345678' }], ['POST', '/car/link/cmd', { gid: '123456789012345678', car: 1, cmd: '/班表' }]]) {
    seen = []; const r = await send(m, path, { token: t, body }); ok(r.status === 403 && seen.length === 0, '設定頁連結打 ' + path.split('?')[0] + ' → 403，不轉', r.status);
  }
}

/* ---------- 名片／小豬／小遊戲（pig.html）：pigKind／pigQueryOk／checkPig／pigBody／rateKeyOk（純函式） ----------
   經代理的整段流程在 carlinkproxy.mjs 第 11 段；這裡只看函式本身，以及 /car/link/* 沒有多出任何路由。名字都是編的。 */
{
  const G = '123456789012345678', Q = '?gid=' + G, RID = 'r1d-Aoi_0001';
  ok(JSON.stringify(PIG_PARTS) === JSON.stringify(['card', 'farm', 'farm_top', 'game', 'hours', 'ics']) && JSON.stringify(PIG_ACTS) === JSON.stringify(['farm_act', 'farm_name', 'game_start', 'game_end', 'game_draw', 'farm_cfg']), 'PIG_PARTS／PIG_ACTS 照規格');
  // pigKind：GET
  ok(PIG_PARTS.every(p => pigKind('GET', Q + '&part=' + p, null) === 'read'), 'pigKind：六個 part 都是 read');
  ok(pigKind('GET', Q + '&part=card&img=1', null) === 'pic' && pigKind('GET', Q + '&img=1&part=card', null) === 'pic' && pigKind('HEAD', Q + '&part=card&img=1', null) === 'pic', 'pigKind：part=card＋img → pic（順序無關、HEAD 視同 GET）');
  ok(pigKind('GET', Q + '&part=farm&img=1', null) === 'read', 'pigKind：別的 part 帶 img 還是 read（之後被 pigQueryOk 擋）');
  ok(pigKind('GET', Q + '&%70art=card', null) === 'read' && pigKind('GET', Q + '&p%61rt=farm_top', null) === 'read' && pigKind('GET', Q + '&part=%63ard', null) === 'read', 'pigKind：鍵名、值編碼過也認得出來');
  ok(pigKind('GET', Q + '&PART=card', null) === 'read' && pigKind('GET', Q + '&part=CARD', null) === 'read' && pigKind('GET', Q + '&part=card%20', null) === 'read' && pigKind('GET', Q + '&part=all&part=farm', null) === 'read', 'pigKind：大小寫、多空白、重複的 part 也歸這組（由 pigQueryOk 擋掉）');
  for (const q of ['', Q, Q + '&part=all', Q + '&part=style', Q + '&part=mine', Q + '&part=attend', Q + '&part=cards', Q + '&part=farmer', Q + '&part=', Q + '&apart=card', Q + '&skin=card', Q + '&part=car']) ok(pigKind('GET', q, null) === null, 'pigKind：設定頁原本的 GET 不歸這組 ' + (q || '（空的）'));
  ok(pigKind('POST', Q + '&part=card', { gid: G, action: 'me', color: '#fff' }) === null && pigKind('PUT', Q, { gid: G, action: 'farm_act' }) === null && pigKind('DELETE', Q + '&part=card', null) === null, 'pigKind：POST 不看 query 的 part；PUT／DELETE 不歸這組');
  // pigKind：POST
  ok(PIG_ACTS.every(a => pigKind('POST', Q, { gid: G, action: a }) === 'write'), 'pigKind：六個 action 都是 write');
  ok(pigKind('POST', Q, { gid: G, action: 'me', card_bg: 'taro' }) === 'write' && pigKind('POST', Q, { gid: G, action: 'me', card_bg: null }) === 'write' && pigKind('POST', Q, { gid: G, action: 'me', color: '#fff' }) === null, 'pigKind：me 只有帶 card_bg 這個鍵才歸這組');
  for (const a of ['farm_x', 'farm_', 'game_reset', 'card_all', 'card_bg', 'FARM_ACT', 'Farm_Name', ' farm_act', 'farm_act\n', 'farm\u200b_act', 'GAME_x']) ok(pigKind('POST', Q, { gid: G, action: a }) === 'bad', 'pigKind：沒登記或寫法不同的 ' + JSON.stringify(a) + ' → bad');
  ok(pigKind('POST', Q, { gid: G, action: 'ME', card_bg: 'taro' }) === 'bad', 'pigKind：ME＋card_bg → bad');
  for (const b of [null, undefined, 'farm_act', [{ action: 'farm_act' }], {}, { action: 5 }, { action: ['farm_act'] }, { action: null }, { action: 'style', data: { farm: 1 } }, { action: 'set', key: 'farm_act' }, { action: 'preview', kind: 'card' }, { action: 'attend_mark' }, { action: 'look' }, { action: 'farmer' }, { action: 'gamecfg' }, { action: 'cards' }, { card_bg: 'taro' }]) ok(pigKind('POST', Q, b) === null, 'pigKind：設定頁原本的 POST 不歸這組 ' + JSON.stringify(b));
  // pigQueryOk
  for (const q of ['&part=card', '&part=card&img=1', '&part=farm', '&part=farm_top', '&part=farm_top&page=1', '&part=farm_top&page=9', '&part=farm_top&page=50', '&part=game', '&part=hours', '&part=ics']) ok(pigQueryOk(Q + q) === true, 'pigQueryOk：合格 ' + q);
  ok(pigQueryOk('?part=ics&gid=qqg_Demo-g_1') === true, 'pigQueryOk：順序無關、QQ 群的 gid');
  for (const q of ['?part=card', '?gid=&part=card', '?gid=demo&part=card', '?gid=qqg_&part=card', '?gid=' + G, Q + '&part=', Q + '&part=all', Q + '&part=Card', Q + '&part=card%20', Q + '&part=card&part=card', Q + '&gid=' + G + '&part=card', Q + '&part=card&as=' + G, Q + '&part=card&uid=42', Q + '&part=card&member=Aoi', Q + '&part=card&target_gid=' + G, Q + '&part=card&car=1', Q + '&part=card&', Q + '&&part=card', Q + '&part=card&img=0', Q + '&part=card&img=01', Q + '&part=card&img', Q + '&part=farm&img=1', Q + '&part=card&img=1&img=1', Q + '&part=farm_top&page=0', Q + '&part=farm_top&page=51', Q + '&part=farm_top&page=100', Q + '&part=farm_top&page=1.5', Q + '&part=farm_top&page=', Q + '&part=farm_top&page=%31%30%30', Q + '&part=farm&page=1', Q + '&PART=card', Q + '&part=card&IMG=1', Q + '&part=card&__proto__=1', Q + '&part=card&constructor=1']) ok(pigQueryOk(q) === false, 'pigQueryOk：擋 ' + q);
  ok(pigPostQueryOk(Q, G) && pigPostQueryOk('', G) && pigPostQueryOk(Q + '&as=' + G, G) && !pigPostQueryOk(Q + '&gid=' + G, G) && !pigPostQueryOk('?gid=999999999999', G) && !pigPostQueryOk(Q + '&uid=42', G) && !pigPostQueryOk(Q + '&target_gid=' + G, G) && !pigPostQueryOk(Q + '&car=1', G), 'pigPostQueryOk：POST 的 query 只准一個 gid（要跟 body 的一樣）');
  // checkPig：就地整理
  {
    const b = { gid: G, action: 'farm_act', act: 'feed', rid: RID, uid: '42', member: 'Aoi 2', target_gid: '999999999999', amount: 99 };
    ok(checkPig(b) === null && JSON.stringify(b) === JSON.stringify({ gid: G, action: 'farm_act', act: 'feed', rid: RID }), 'checkPig：farm_act 只留 gid／action／act／rid，uid／member／target_gid 刪掉', b);
    const m = { action: 'me', gid: G, color: '#f29fb2', avatar: '', remind: { lead: 10, how: 'ping' }, card_bg: '', uid: '42', member: 'Aoi 2', target_gid: G };
    ok(checkPig(m) === null && JSON.stringify(m) === JSON.stringify({ action: 'me', gid: G, color: '#f29fb2', avatar: '', remind: { lead: 10, how: 'ping' }, card_bg: '' }), 'checkPig：me＋card_bg 保留原本的鍵，只刪 uid／member／target_gid', m);
    const n = { gid: G, action: 'farm_name', name: '\u3000 雪球 ', x: 1 };
    ok(checkPig(n) === null && n.name === '雪球' && !('x' in n), 'checkPig：farm_name 去頭尾空白（含全形空白）', n);
    ok(checkPig({ gid: G, action: 'farm_name', name: '豬'.repeat(24) }) === null && checkPig({ gid: G, action: 'farm_name', name: '🐷'.repeat(24) }) === null && checkPig({ gid: G, action: 'farm_name', name: '豬'.repeat(25) }) !== null, 'checkPig：farm_name 上限 24 個字（不是 24 個 UTF-16 單位）');
    const c = { gid: G, action: 'farm_cfg', card: false, board: true, notify: true, by: 'Aoi 2' };
    ok(checkPig(c) === null && JSON.stringify(c) === JSON.stringify({ gid: G, action: 'farm_cfg', card: false }), 'checkPig：farm_cfg 只留三個開關', c);
    const e = JSON.parse('{"gid":"' + G + '","action":"game_end","round":"RoundAoi_0123456789ab","score":100000,"__proto__":{"score":1},"constructor":1}');
    ok(checkPig(e) === null && Object.keys(e).join() === 'gid,action,round,score', 'checkPig：game_end 上限 100000，__proto__／constructor 這種鍵也刪掉', Object.keys(e));
  }
  for (const [n, b] of [
    ['陣列', [1]], ['null', null], ['字串', 'farm_act'], ['沒有 gid', { action: 'farm_act', act: 'feed', rid: RID }], ['gid 是數字', { gid: 123456789012345678, action: 'farm_act', act: 'feed', rid: RID }], ['gid 格式不對', { gid: 'demo', action: 'farm_act', act: 'feed', rid: RID }],
    ['沒登記的動作', { gid: G, action: 'farm_x' }], ['me 沒有 card_bg', { gid: G, action: 'me', color: '#fff' }], ['原本的動作', { gid: G, action: 'style' }],
    ['rid 7 字', { gid: G, action: 'farm_act', act: 'feed', rid: 'abcdefg' }], ['rid 25 字', { gid: G, action: 'farm_act', act: 'feed', rid: 'a'.repeat(25) }], ['rid 有句點', { gid: G, action: 'farm_act', act: 'feed', rid: 'abcd.1234' }], ['rid 結尾換行', { gid: G, action: 'farm_act', act: 'feed', rid: 'abcd12345\n' }],
    ['act 數字開頭', { gid: G, action: 'farm_act', act: '1feed', rid: RID }], ['act 空的', { gid: G, action: 'farm_act', act: '', rid: RID }], ['act 是物件', { gid: G, action: 'farm_act', act: { $ne: 1 }, rid: RID }],
    ['name 換行', { gid: G, action: 'farm_name', name: 'a\nb' }], ['name 定位字元', { gid: G, action: 'farm_name', name: 'a\tb' }], ['name 零寬', { gid: G, action: 'farm_name', name: 'a\u200db' }], ['name BOM', { gid: G, action: 'farm_name', name: '\ufeff雪球' }],
    ['name <', { gid: G, action: 'farm_name', name: 'a<b' }], ['name >', { gid: G, action: 'farm_name', name: 'a>b' }], ['name @', { gid: G, action: 'farm_name', name: 'a@b' }], ['name `', { gid: G, action: 'farm_name', name: 'a`b' }],
    ['name 空白', { gid: G, action: 'farm_name', name: ' \u3000 ' }], ['name 數字', { gid: G, action: 'farm_name', name: 5 }], ['name 超長', { gid: G, action: 'farm_name', name: ' '.repeat(300) + 'a' }],
    ['game 大寫', { gid: G, action: 'game_draw', game: 'Fortune', rid: RID }], ['game 沒帶', { gid: G, action: 'game_start', rid: RID }], ['game_start rid 沒帶', { gid: G, action: 'game_start', game: 'catch' }],
    ['round 7 字', { gid: G, action: 'game_end', round: 'abcdefg', score: 1 }], ['round 65 字', { gid: G, action: 'game_end', round: 'a'.repeat(65), score: 1 }], ['round 數字', { gid: G, action: 'game_end', round: 12345678, score: 1 }],
    ['score 小數', { gid: G, action: 'game_end', round: 'abcdefgh', score: 1.5 }], ['score 負', { gid: G, action: 'game_end', round: 'abcdefgh', score: -1 }], ['score 字串', { gid: G, action: 'game_end', round: 'abcdefgh', score: '5' }], ['score 100001', { gid: G, action: 'game_end', round: 'abcdefgh', score: 100001 }],
    ['score null', { gid: G, action: 'game_end', round: 'abcdefgh', score: null }], ['score 陣列', { gid: G, action: 'game_end', round: 'abcdefgh', score: [5] }], ['score 1e21', { gid: G, action: 'game_end', round: 'abcdefgh', score: 1e21 }],
    ['cfg 字串 "true"', { gid: G, action: 'farm_cfg', farm: 'true' }], ['cfg 0', { gid: G, action: 'farm_cfg', card: 0 }], ['cfg null', { gid: G, action: 'farm_cfg', game: null }], ['cfg 空的', { gid: G, action: 'farm_cfg' }], ['cfg 只有 board', { gid: G, action: 'farm_cfg', board: true }],
    ['card_bg 大寫', { gid: G, action: 'me', card_bg: 'Taro' }], ['card_bg 符號', { gid: G, action: 'me', card_bg: 'ta_ro' }], ['card_bg 數字字元', { gid: G, action: 'me', card_bg: 'taro2' }], ['card_bg 13 字', { gid: G, action: 'me', card_bg: 'a'.repeat(13) }], ['card_bg 結尾換行', { gid: G, action: 'me', card_bg: 'taro\n' }], ['card_bg 陣列', { gid: G, action: 'me', card_bg: ['taro'] }],
  ]) { const why = checkPig(b); ok(typeof why === 'string' && why.length > 0 && why.length <= 40, 'checkPig：擋 ' + n, why); }
  // pigBody：讀 body 再分類；JS 讀不懂但 Python 讀得懂的寫法不能溜過去
  {
    const buf = s => new TextEncoder().encode(s).buffer;
    const a = pigBody('POST', Q, buf('{"gid":"' + G + '","action":"farm_act","act":"feed","rid":"' + RID + '"}'));
    ok(a.kind === 'write' && a.b.act === 'feed', 'pigBody：一般的 body → write＋讀好的物件', a);
    ok(pigBody('POST', Q, buf('{"gid":"' + G + '","action":"\\u0066arm_act"}')).kind === 'write' && pigBody('POST', Q, buf('{"action":"me","action":"farm_x"}')).kind === 'bad', 'pigBody：\\u 跳脫、重複的鍵（後面的算數，跟 Python 一樣）');
    ok(pigBody('POST', Q, buf('{"gid":"' + G + '","action":"farm_act","n":NaN}')).kind === 'bad' && pigBody('POST', Q, buf('{"action":"\\u0066arm_act","n":Infinity}')).kind === 'bad' && pigBody('POST', Q, buf('{"action":"me","card_bg":"x","n":NaN}')).kind === 'bad', 'pigBody：NaN／Infinity 的 body 只要像這組就 bad');
    ok(pigBody('POST', Q, buf('{"gid":"' + G + '","action":"me"')).kind === null && pigBody('POST', Q, buf('')).kind === null && pigBody('POST', Q, null).kind === null && pigBody('POST', Q, buf('[1,2]')).kind === null && pigBody('POST', Q, new Uint8Array([0xff, 0xfe, 0x7b]).buffer).kind === null, 'pigBody：其他讀不懂的 body 不歸這組（照舊原樣送，由機器人回錯）');
    ok(pigBody('GET', Q + '&part=card&img=1', null).kind === 'pic' && pigBody('GET', Q + '&part=all', null).kind === null && pigBody('DELETE', Q, buf('{"action":"farm_act"}')).kind === null, 'pigBody：GET 看 query；其他方法不歸這組');
  }
  // rateKeyOk：直接給鍵；rateOk（連結）還是原本那個鍵
  {
    sq.exec('DELETE FROM login_fail');
    const R = { kind: 'pgt', max: 3, win: 60 };
    const r = []; for (let i = 0; i < 4; i++) r.push(await rateKeyOk(env, 'u:u-aoi', R));
    ok(r.join() === 'true,true,true,false' && await rateKeyOk(env, 'u:u-aoi2', R) === true, 'rateKeyOk：同一個鍵到上限就擋，別的鍵不受影響', r);
    const row = sq.prepare("SELECT k FROM login_fail WHERE kind='pgt' LIMIT 1").get();
    ok(/^[0-9a-f]{32}$/.test(row.k) && row.k.indexOf('aoi') < 0, 'rateKeyOk：存的是雜湊，不是帳號 id', row);
    sq.exec('DELETE FROM login_fail');
    await rateOk(env, { g: 'G_grp-1', m: 'M_mem-1' }, R); await rateKeyOk(env, 'G_grp-1\nM_mem-1', R);
    const ks = sq.prepare("SELECT DISTINCT k FROM login_fail WHERE kind='pgt'").all();
    ok(ks.length === 1, 'rateOk（連結）與 rateKeyOk("g\\nm") 是同一個鍵：既有的 clk／clkp 計數不會因為改寫而歸零', ks);
    ok(await rateKeyOk({}, 'u:x', R) === true, 'rateKeyOk：沒有 D1 不擋');
    const errs = console.error; console.error = () => {};
    const down = await rateKeyOk({ DB: { prepare: () => { throw new Error('D1 down'); } } }, 'u:x', R);
    console.error = errs;
    ok(down === true, 'rateKeyOk：D1 壞掉不擋');
    sq.exec('DELETE FROM login_fail');
  }
  // /car/link/* 沒有多出任何路由，原本的檢查也沒有被這組的字影響
  {
    for (const [m, path, body] of [['GET', '/car/link/neko?gid=qqg_G_grp-1&part=card'], ['POST', '/car/link/neko', { gid: 'qqg_G_grp-1', action: 'farm_act', act: 'feed', rid: RID }], ['GET', '/car/link/farm'], ['GET', '/car/link/card'], ['POST', '/car/link/farm_act', { gid: 'qqg_G_grp-1' }], ['GET', '/car/link/pig']]) {
      seen = []; const r = await send(m, path, { token: good(), body });
      ok(r.status === 404 && r.j && r.j.error === 'not_found' && seen.length === 0, '/car/link 沒有這條路：' + m + ' ' + path.split('?')[0], [r.status, r.j]);
    }
    seen = []; const st = await send('GET', '/car/link/state?gid=qqg_G_grp-1&part=card', { token: good() });
    ok(st.status === 400 && st.j.error === 'bad_query' && seen.length === 0, '/car/link/state 帶 part → 照舊 bad_query', st.j);
    seen = []; const cmd = await send('POST', '/car/link/cmd', { token: good(), body: { gid: 'qqg_G_grp-1', car: 1, cmd: 'farm_act feed' } });
    ok(cmd.status === 400 && cmd.j.error === 'bad_cmd' && seen.length === 0, '/car/link/cmd 送 farm_act → 照舊 bad_cmd（不在指令白名單）', cmd.j);
    seen = []; const bo = await send('POST', '/car/link/borrow', { token: good(), body: { gid: 'qqg_G_grp-1', action: 'farm_act' } });
    ok(bo.status === 400 && bo.j.error === 'bad_borrow' && seen.length === 0, '/car/link/borrow 送 farm_act → 照舊 bad_borrow', bo.j);
    const dct = mint(SECRET, { v: 1, k: 'dc', g: '123456789012345678', m: '223456789012345678', c: 1, e: NOW + 600, n: 'Aoi' });
    seen = []; const dc = await send('GET', '/car/link/state?gid=123456789012345678', { token: dct });
    ok(dc.status === 403 && seen.length === 0, 'Discord 連結走 /car/link/* 仍然 403', dc.status);
  }
}

/* ---------- 複查補的：; 分隔的 query、body 的 charset ---------- */
{
  const { pigKind: pk, pigQueryOk: pq, bodyCharsetOk: cs } = await import('../src/carlink.js');
  const Q = '?gid=123456789012345678';
  ok(pk('GET', Q + '&x=1;part=card', null) === 'read' && pk('GET', Q + ';part=farm', null) === 'read' && pk('GET', Q + '&part=all;part=card;img=1', null) === 'pic', 'pigKind：用 ; 夾帶的 part 也認得出來');
  ok(!pq(Q + '&x=1;part=card') && !pq(Q + ';part=farm') && !pq(Q + '&part=all;part=card') && !pq(Q + '&part=card;uid=5') && !pq(Q + '&part=card;img=1'), 'pigQueryOk：帶 ; 的一律不放行');
  ok(pk('GET', Q + '&x=1;part=all', null) === null && pk('GET', Q + '&part=style;skin=a', null) === null && pk('GET', Q + '&x=a%3Bpart=card', null) === null, 'pigKind：; 後面不是這組的 part、或 ; 是編碼過的值 → 照舊（null）');
  ok([null, undefined, '', 'application/json', 'text/plain', 'application/json; charset=utf-8', 'application/json;charset=UTF-8', 'text/plain;charset=UTF-8', 'application/json; charset="utf-8"', 'application/json; charset=utf8', 'application/x-www-form-urlencoded;charset=UTF-8'].every(cs), 'bodyCharsetOk：沒寫 charset 或 utf-8 → 可以');
  const badCt = ['application/json; charset=utf-16', 'application/json;charset=utf-7', 'application/json; charset=utf-16le', 'application/json; CHARSET=UTF-32', 'application/json; charset=cp037', 'application/json; charset=utf-8-sig', 'application/json; charset=utf-8; charset=utf-7', 'application/json; charset=utf-7; charset=utf-8',
    'application/json; charset*=us-ascii\'\'utf-7', 'application/json; charset="utf-7"', 'application/json; charset=', 'application/json; charset', 'application/json; x=1; charset=utf-8', 'application/json, text/plain; charset=utf-8', 'application/json; charset=utf-8, text/plain; charset=utf-7', 'application/json; charset = utf-8x'];
  ok(badCt.every(c => cs(c) === false), 'bodyCharsetOk：其他 charset、重複或寫法奇怪的一律不行', badCt.filter(c => cs(c) !== false));
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
