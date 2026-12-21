/* 車隊個人連結（/car/link，carlink.js）回歸測試。用法：node worker/test/carlink.mjs
   重點：
   - 合法 token → 轉到機器人正確的路徑／query，ident 簽章正確（bridgeVerify），ident = {v:1,uid:0,name,dc:null,dn:null,qq:[{g,m,n}]}；
   - signup body 裡的 uid 被拿掉；body 不是物件、太大 → 擋；
   - 壞簽章／過期／超過 7 天／g 格式不對／c 不對／v 不對 → 401（link_bad／link_expired／link_missing）；
   - 只有列出的路由（含 /cmd），其他 404；跨站擋；POST 要本站 Origin；OPTIONS 允許 X-Car-Link；
   - 每人每分鐘 60 次；/car/me 補上 QQ 群名。
   另外照 Python 機器人的做法獨立鑄一個 token（HMAC-SHA256 over "carlink.v1."+p），寫出測試向量給機器人端對照。
   D1 用 node:sqlite 模擬；菜根機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { dirname } from 'node:path';
import { handleCarLink, verifyLink, linkSig, LINK_RATE, checkProxyBody } from '../src/carlink.js';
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

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
