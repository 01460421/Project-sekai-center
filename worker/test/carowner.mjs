/* 車隊代理的「機器人擁有者」改動（機器人管理 W2，設計 1.4／2.3）回歸測試。用法：node worker/test/carowner.mjs
   重點：
   - CAIBOT_OWNER 不是 "1" 時，送給菜根的 ident 跟改動前逐位元組相同（站台管理員也一樣）；
   - 一般代理請求（就算是站台管理員發的）不帶 own；/car/api/owner*（不分大小寫）在簽章前就 403，碰不到機器人；
   - as=<gid>：非擁有者默默拿掉；擁有者要 gid 一致（query 與 body），否則 400 bad_as；ident 的 own:1 是最後一個鍵；
     擁有者沒綁 Discord／QQ 也能用；寫入先寫稽核再送，稽核寫不進去就完全不送；
   - carCall（給 botadmin.js 用）的回傳格式與錯誤對應。
   D1 用 node:sqlite 模擬；菜根機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleCar, carCall, carOwnerOn, crossSite } from '../src/car.js';
import { signToken } from '../src/auth.js';
import { b64urlJson, bridgeVerify } from '../src/bridge.js';
import { _resetBotAudit } from '../src/botadm-core.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };

/* ---------- 假 D1 ---------- */
const sq = new DatabaseSync(':memory:');
sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
sq.exec('DROP TABLE IF EXISTS bot_audit');   // 測 botadm-core 的延遲建表
_resetBotAudit();
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let deny = null;   // 符合的 SQL 丟錯（模擬 D1 寫入失敗）
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
  first: async () => { if (deny && deny.test(sql)) throw new Error('denied'); return sq.prepare(sql).get(...norm(args)) ?? null; },
  all: async () => { if (deny && deny.test(sql)) throw new Error('denied'); return { results: sq.prepare(sql).all(...norm(args)) }; },
  run: async () => { if (deny && deny.test(sql)) throw new Error('denied'); const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)) });
const DB = { prepare: sql => mk(sql), batch: async sts => { sq.exec('BEGIN'); try { const o = sts.map(s => s._exec()); sq.exec('COMMIT'); return o; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const audits = () => (sq.prepare("SELECT 1 FROM sqlite_master WHERE name='bot_audit'").get() ? sq.prepare('SELECT * FROM bot_audit ORDER BY rowid').all() : []);

/* ---------- 使用者 ---------- */
const T = Math.floor(Date.now() / 1000);
const addUser = (id, { name = id, admin = 0, status = 'approved', dc = null, dn = null } = {}) =>
  sq.prepare('INSERT INTO users (id, name, discord_id, discord_name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, name, dc, dn, admin, status, T, T);
addUser('u-own', { name: '站長', admin: 1, dc: '900000000000000001', dn: 'boss' });   // 擁有者（已核准的站台管理員）
addUser('u-mem', { name: '一般人', dc: '900000000000000002', dn: 'mem' });            // 一般成員
addUser('u-pend', { name: '待審管理員', admin: 1, status: 'pending', dc: '900000000000000003', dn: 'p' });
addUser('u-bare', { name: '光桿站長', admin: 1 });                                     // 擁有者，沒綁 Discord／QQ
addUser('u-qq', { name: 'QQ人' });
sq.prepare('INSERT INTO user_qq (group_openid, member_openid, user_id, name, created_at) VALUES (?,?,?,?,?)').run('G1', 'M1', 'u-qq', '小明', T);
const cookie = async id => 'sekai_session=' + await signToken('h-secret', { u: id, v: 0, e: T + 3600 });

/* ---------- 假菜根機器人 ---------- */
const SITE = 'https://project-sekai-center.com';
const W = 'https://games.test';
const baseEnv = { DB, SESSION_SECRET: 'h-secret', CAIBOT_BRIDGE_SECRET: 'test-secret', CAIBOT_API_BASE: 'https://bot.test', SITE_BASE: SITE };
let seen = [];
let onBot = null;   // 收到請求當下執行（用來確認稽核列已經先寫了）
globalThis.fetch = async (u, init = {}) => {
  const s = String(u instanceof Request ? u.url : u);
  if (!s.startsWith('https://bot.test/')) throw new Error('unexpected network call: ' + s);
  const path = s.slice('https://bot.test'.length);
  const h = {}; new Headers(init.headers).forEach((v, k) => { h[k] = v; });
  const body = init.body ? new Uint8Array(init.body instanceof ArrayBuffer ? init.body : init.body.buffer ? init.body : new TextEncoder().encode(init.body)) : null;
  const rec = { path, h, method: init.method, body: body ? new TextDecoder().decode(body) : '', ident: h['x-caibot-ident'] ? JSON.parse(Buffer.from(h['x-caibot-ident'], 'base64url').toString('utf8')) : null, raw: body };
  seen.push(rec);
  if (onBot) onBot(rec);
  const p = path.split('?')[0];
  if (p === '/api/hang') throw new DOMException('timeout', 'TimeoutError');
  if (p === '/api/refused') throw new TypeError('fetch failed');
  if (p === '/api/plain404') return new Response('404: Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
  if (p === '/api/gw502') return new Response('<html>bad gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
  if (p === '/api/deny') return new Response(JSON.stringify({ error: '此功能僅限管理員' }), { status: 403, headers: { 'content-type': 'application/json' } });
  if (p === '/api/badjson') return new Response('{oops', { status: 200, headers: { 'content-type': 'application/json' } });
  if (p === '/api/car/me') return new Response(JSON.stringify({ guilds: [{ gid: 'qqg_abcdef', role: 'admin' }, { gid: '123456789012345678', name: 'DC', role: 'member' }] }), { headers: { 'content-type': 'application/json' } });
  return new Response(JSON.stringify({ ok: true, path }), { headers: { 'content-type': 'application/json' } });
};

async function send(env, method, path, { user, body, origin = SITE, headers = {}, ct = 'application/json' } = {}) {
  const h = { 'CF-Connecting-IP': '203.0.113.9', ...headers };
  if (origin) h.Origin = origin;
  if (user) h.Cookie = await cookie(user);
  if (body !== undefined && ct) h['Content-Type'] = ct;
  const req = new Request(W + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  seen = [];
  const r = await handleCar(req, env, new URL(req.url));
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, j, text, seen };
}

/* 改動前的 ident（照 identityOf 的合約鍵順序獨立組出來） */
const legacy = (id, name, dc, dn, qq = []) => b64urlJson({ v: 1, uid: id, name, dc, dn, qq });
const OWN_LEGACY = legacy('u-own', '站長', '900000000000000001', 'boss');
const GID = '123456789012345678';

/* ---------- 1. CAIBOT_OWNER 不是 "1"：ident 逐位元組不變 ---------- */
for (const [label, flag] of [['沒設', undefined], ['"0"', '0'], ['數字 1', 1], ['"true"', 'true'], ['" 1"', ' 1']]) {
  const env = { ...baseEnv }; if (flag !== undefined) env.CAIBOT_OWNER = flag;
  const a = await send(env, 'GET', '/car/api/car/me', { user: 'u-own' });
  const b = await send(env, 'POST', '/car/api/signup?gid=' + GID + '&as=' + GID, { user: 'u-own', body: { gid: GID, note: 'x' } });
  const c = await send(env, 'GET', '/car/api/state?as=' + GID, { user: 'u-own' });
  ok(a.seen[0].h['x-caibot-ident'] === OWN_LEGACY && b.seen[0].h['x-caibot-ident'] === OWN_LEGACY && c.seen[0].h['x-caibot-ident'] === OWN_LEGACY,
    `CAIBOT_OWNER ${label}：站台管理員的 ident 跟改動前逐位元組相同（帶 as 也一樣）`, [a.seen[0].ident, b.seen[0].ident]);
  ok(b.seen[0].path === '/api/signup?gid=' + GID && c.seen[0].path === '/api/state', `CAIBOT_OWNER ${label}：as 被拿掉，其他 query 照舊`, [b.seen[0].path, c.seen[0].path]);
  ok(carOwnerOn(env, { id: 'u-own', is_admin: 1, status: 'approved' }) === false, `CAIBOT_OWNER ${label}：carOwnerOn 為 false`);
}
ok(audits().length === 0, 'CAIBOT_OWNER 沒開：as 寫入不會留稽核（根本不是 as 模式）');

const ON = { ...baseEnv, CAIBOT_OWNER: '1' };
ok(carOwnerOn(ON, { id: 'u-own', is_admin: 1, status: 'approved' }) === true, 'CAIBOT_OWNER "1"＋已核准管理員 → carOwnerOn');
ok(carOwnerOn({ ...ON, BOT_OWNER_UIDS: 'someone-else' }, { id: 'u-own', is_admin: 1, status: 'approved' }) === false, 'BOT_OWNER_UIDS 名單外 → 不是');

/* ---------- 2. 一般代理請求不帶 own ---------- */
{
  const r1 = await send(ON, 'GET', '/car/api/car/me', { user: 'u-own' });
  const r2 = await send(ON, 'POST', '/car/api/signup?gid=' + GID, { user: 'u-own', body: { gid: GID } });
  ok(r1.status === 200 && r1.seen[0].h['x-caibot-ident'] === OWN_LEGACY && r2.seen[0].h['x-caibot-ident'] === OWN_LEGACY,
    'CAIBOT_OWNER "1" 但沒帶 as：站台管理員的一般請求沒有 own，ident 不變', r1.seen[0].ident);
  const q = '/car/api/state?x=a+b&y=%E4%B8%AD&gid=' + GID + '&&z';
  const r3 = await send(ON, 'GET', q, { user: 'u-mem' });
  ok(r3.seen[0].path === '/api' + q.slice('/car/api'.length), '沒有 as 的 query 原封不動轉出（不重新編碼）', r3.seen[0].path);
}

/* ---------- 3. /owner* 一律擋在簽章之前 ---------- */
for (const p of ['/car/api/owner/guilds', '/car/api/OWNER/guild', '/car/api/Owner', '/car/api/owner', '/car/api/ownerx?as=' + GID]) {
  for (const u of ['u-own', 'u-mem', null]) {
    const r = await send(ON, 'POST', p, { user: u, body: { gid: GID } });
    ok(r.status === 403 && r.j && r.j.error === 'not_owner' && r.seen.length === 0, `${p}（${u || '未登入'}）→ 403 not_owner，機器人沒收到`, [r.status, r.j]);
  }
}
{
  const r = await send(ON, 'GET', '/car/api/owner/guilds', { user: 'u-own' });
  ok(r.status === 403 && r.seen.length === 0, 'GET /car/api/owner/guilds 也擋');
  const r2 = await send(ON, 'GET', '/car/api/car/owner', { user: 'u-mem' });
  ok(r2.status === 200 && r2.seen.length === 1, '只擋開頭是 /owner 的路徑（/car/owner 不受影響）');
}

/* ---------- 4. as：非擁有者默默拿掉 ---------- */
for (const u of ['u-mem', 'u-pend', 'u-qq']) {
  const r = await send(ON, 'POST', '/car/api/signup?as=' + GID + '&gid=999999999999&a%73=' + GID, { user: u, body: { gid: '999999999999' } });
  ok(r.status === 200 && r.seen[0].path === '/api/signup?gid=999999999999' && !('own' in r.seen[0].ident),
    `非擁有者（${u}）：as（含 %73 編碼的 as）被拿掉、不檢查 gid、沒有 own`, [r.status, r.seen[0] && r.seen[0].path]);
}
ok(audits().length === 0, '非擁有者帶 as：不寫稽核');
{
  const r = await send({ ...ON, BOT_OWNER_UIDS: 'u-other' }, 'GET', '/car/api/state?as=' + GID, { user: 'u-own' });
  ok(r.seen[0].path === '/api/state' && r.seen[0].h['x-caibot-ident'] === OWN_LEGACY, 'BOT_OWNER_UIDS 名單外的管理員：as 拿掉、ident 不變');
}

/* ---------- 5. as：擁有者的檢查 ---------- */
for (const [label, path, body] of [
  ['query gid 不一致', '/car/api/signup?as=' + GID + '&gid=111111111111111111', { gid: GID }],
  ['body gid 不一致', '/car/api/signup?as=' + GID, { gid: '111111111111111111' }],
  ['body gid 是數字但值不同', '/car/api/signup?as=' + GID, '{"gid":1}'],
  ['as 不是合法 gid', '/car/api/signup?as=abc', { gid: 'abc' }],
  ['as 是空的', '/car/api/signup?as=', {}],
  ['兩個 as', '/car/api/signup?as=' + GID + '&as=' + GID, {}],
  ['body 不是 JSON', '/car/api/signup?as=' + GID, 'gid=' + GID],
  ['body target_gid 指向別隊', '/car/api/signup?as=' + GID, { action: 'channel', gid: GID, target_gid: '111111111111111111' }],
]) {
  const r = await send(ON, 'POST', path, { user: 'u-own', body });
  ok(r.status === 400 && r.j && r.j.error === 'bad_as' && r.seen.length === 0, `擁有者 as：${label} → 400 bad_as，沒送出`, [r.status, r.j]);
}
ok(audits().length === 0, 'bad_as 不留稽核列');
{
  const r = await send(ON, 'GET', '/car/api/state?gid=' + GID + '&as=' + GID, { user: 'u-own' });
  const id = r.seen[0] && r.seen[0].ident;
  ok(r.status === 200 && r.seen[0].path === '/api/state?gid=' + GID + '&as=' + GID, '擁有者 as（GET）：as 照樣轉給機器人（合約第 2 點）', r.seen[0] && r.seen[0].path);
  ok(id && id.own === 1 && Object.keys(id).join(',') === 'v,uid,name,dc,dn,qq,own', 'ident 加 own:1，而且是最後一個鍵', id);
  ok(r.seen[0].h['x-caibot-ident'] === b64urlJson({ ...JSON.parse(Buffer.from(OWN_LEGACY, 'base64url').toString()), own: 1 }), 'own ident＝原本的 ident 後面接 ,"own":1');
  const v = await bridgeVerify('test-secret', { method: 'GET', headers: new Headers(r.seen[0].h) }, r.seen[0].path, null);
  ok(v.ok === true, 'as 模式的簽章照樣驗得過（簽的是含 as 的 path）', v);
  ok(audits().length === 0, '擁有者 as 的 GET 不寫稽核');
  const g2 = await send(ON, 'GET', '/car/api/car/me?as=qqg_abcdef', { user: 'u-own' });
  ok(g2.status === 200 && g2.seen[0].ident.own === 1, 'as 也接受 QQ 群 id（qqg_…）');
}

/* ---------- 6. 擁有者沒綁 Discord／QQ ---------- */
{
  const r0 = await send(ON, 'GET', '/car/api/car/me', { user: 'u-bare' });
  ok(r0.status === 403 && r0.j.error === 'need_identity' && r0.seen.length === 0, '沒綁身分的擁有者、沒帶 as → need_identity（照舊）');
  const r1 = await send(ON, 'GET', '/car/api/car/me?as=' + GID, { user: 'u-bare' });
  ok(r1.status === 200 && r1.seen[0].ident.own === 1 && r1.seen[0].ident.dc === null && r1.seen[0].ident.qq.length === 0, '沒綁身分的擁有者帶 as → 可以（ident dc null、qq []、own 1）', r1.j);
  const r2 = await send(ON, 'POST', '/car/api/car/gname?as=qqg_abcdef', { user: 'u-bare', body: { gid: 'qqg_abcdef', name: 'x' } });
  ok(r2.status === 403 && r2.j.error === 'need_identity' && r2.seen.length === 0, '群名路由（Worker 自己寫入）不吃 as：照舊要身分');
  const r3 = await send({ ...baseEnv }, 'GET', '/car/api/car/me?as=' + GID, { user: 'u-bare' });
  ok(r3.status === 403 && r3.j.error === 'need_identity', 'CAIBOT_OWNER 沒開：沒綁身分的管理員帶 as 也是 need_identity');
}

/* ---------- 7. as 寫入：先寫稽核再送 ---------- */
{
  let rowAtSend = null;
  onBot = () => { rowAtSend = audits().slice(-1)[0] || null; };
  const body = { gid: GID, note: '推手 早點到' };
  const r = await send(ON, 'POST', '/car/api/signup?as=' + GID, { user: 'u-own', body });
  onBot = null;
  const rows = audits();
  const row = rows[rows.length - 1];
  ok(r.status === 200 && r.seen.length === 1 && r.seen[0].ident.own === 1, 'as 寫入送出了、帶 own');
  ok(rowAtSend && rowAtSend.status === 'started', '機器人收到請求的當下，稽核列已經是 started（先寫再做）', rowAtSend);
  ok(row && row.status === 'ok' && row.bot === 'caigen' && row.as_role === 'owner' && row.action === 'car' && row.gid === GID
    && row.key === 'POST /signup' && row.user_id === 'u-own' && row.dc_id === '900000000000000001' && row.ip === '203.0.113.9',
    '稽核列內容：caigen／owner／car／gid／方法＋路徑／使用者／IP，結束後 ok', row);
  ok(row && JSON.parse(row.after_json) === JSON.stringify(body), 'after_json 是送出的 body 原文', row && row.after_json);

  const big = { gid: GID, note: 'x'.repeat(5000) };
  await send(ON, 'PUT', '/car/api/big?as=' + GID, { user: 'u-own', body: big });
  ok(audits().slice(-1)[0].after_json.length <= 2000, 'body 很長時 after_json 截在 2000 字內');

  const r2 = await send(ON, 'POST', '/car/api/deny?as=' + GID, { user: 'u-own', body: { gid: GID } });
  ok(r2.status === 403 && audits().slice(-1)[0].status === 'fail' && audits().slice(-1)[0].error === 'http 403', '機器人回 403 JSON → 稽核 fail、照轉 403', audits().slice(-1)[0]);
  const r3 = await send(ON, 'DELETE', '/car/api/hang?as=' + GID, { user: 'u-own' });
  ok(r3.status === 504 && r3.j.error === 'bot_timeout' && audits().slice(-1)[0].status === 'unknown', '逾時 → 504 bot_timeout、稽核 unknown（不知道機器人有沒有做）');
  ok(audits().slice(-1)[0].key === 'DELETE /hang' && audits().slice(-1)[0].after_json === null, '沒有 body 的寫入：after_json 空');
  const r4 = await send(ON, 'POST', '/car/api/refused?as=' + GID, { user: 'u-own', body: {} });
  ok(r4.status === 502 && r4.j.error === 'bot_unreachable' && audits().slice(-1)[0].status === 'fail', '連不上 → 502、稽核 fail');
  const r5 = await send(ON, 'POST', '/car/api/plain404?as=' + GID, { user: 'u-own', body: {} });
  ok(r5.status === 404 && r5.j.error === 'bot_not_updated' && audits().slice(-1)[0].status === 'fail', '純文字 404 → bot_not_updated、稽核 fail');
  const r6 = await send(ON, 'POST', '/car/api/gw502?as=' + GID, { user: 'u-own', body: {} });
  ok(r6.status === 502 && r6.j.error === 'bot_gateway_error' && audits().slice(-1)[0].status === 'unknown' && !r6.text.includes('bad gateway'), '通道錯誤頁 → bot_gateway_error、稽核 unknown、不回顯上游內容');

  // 稽核寫不進去 → 500 audit_failed，機器人完全沒收到
  const before = audits().length;
  deny = /INSERT INTO bot_audit/;
  const r7 = await send(ON, 'POST', '/car/api/signup?as=' + GID, { user: 'u-own', body: { gid: GID } });
  deny = null;
  ok(r7.status === 500 && r7.j.error === 'audit_failed' && r7.seen.length === 0 && audits().length === before, '稽核寫入失敗 → 500 audit_failed，什麼都沒送', [r7.status, r7.j, r7.seen.length]);
  // 表建不起來也一樣
  sq.exec('DROP TABLE bot_audit'); _resetBotAudit();
  deny = /CREATE TABLE IF NOT EXISTS bot_audit/;
  const r8 = await send(ON, 'PATCH', '/car/api/signup?as=' + GID, { user: 'u-own', body: { gid: GID } });
  deny = null; _resetBotAudit();
  ok(r8.status === 500 && r8.j.error === 'audit_failed' && r8.seen.length === 0, '稽核表建不起來 → 500 audit_failed，什麼都沒送');
  // 一般請求（沒有 as）不碰稽核表：表壞掉也照常運作
  deny = /bot_audit/;
  const r9 = await send(ON, 'POST', '/car/api/signup?gid=' + GID, { user: 'u-own', body: { gid: GID } });
  deny = null;
  ok(r9.status === 200 && r9.seen.length === 1, '沒有 as 的寫入不碰稽核表');
}

/* ---------- 8. 既有檢查沒有被放寬 ---------- */
{
  const r1 = await send(ON, 'POST', '/car/api/signup?as=' + GID, { user: 'u-own', body: { gid: GID }, origin: 'https://evil.example' });
  ok(r1.status === 403 && r1.j.error === 'bad_origin' && r1.seen.length === 0, 'as 模式寫入：外站 Origin 照樣 403');
  const r2 = await send(ON, 'GET', '/car/api/state?as=' + GID, { user: 'u-own', origin: null, headers: { 'Sec-Fetch-Site': 'cross-site' } });
  ok(r2.status === 403 && r2.seen.length === 0, 'as 模式讀取：cross-site 照樣 403');
  const r3 = await send(ON, 'GET', '/car/api/state?as=' + GID, {});
  ok(r3.status === 401 && r3.j.error === 'need_login', '沒登入帶 as → 401');
  const r4 = await send(ON, 'POST', '/car/api/car/me', { user: 'u-own', body: 'x', ct: 'text/plain', headers: { 'X-Caibot-Ident': 'forged', 'X-Caibot-Sig': 'f'.repeat(64) } });
  ok(r4.seen[0].h['x-caibot-ident'] === OWN_LEGACY && r4.seen[0].h['x-caibot-sig'] !== 'f'.repeat(64), '客戶端偽造的 X-Caibot-* 不會被轉');
  const req = new Request(W + '/car/api/x', { headers: { 'Sec-Fetch-Site': 'cross-site' } });
  ok(crossSite(req, ON, new URL(req.url)) === true, 'crossSite 匯出可用');
}

/* ---------- 9. carCall ---------- */
const OWNER_ROW = sq.prepare("SELECT * FROM users WHERE id='u-own'").get();
const MEM_ROW = sq.prepare("SELECT * FROM users WHERE id='u-mem'").get();
const BARE_ROW = sq.prepare("SELECT * FROM users WHERE id='u-bare'").get();
{
  seen = [];
  const r = await carCall(ON, { method: 'GET', rest: '/owner/guilds', query: { q: '中 文', limit: 50, skip: null }, user: OWNER_ROW, ip: '198.51.100.1', own: true });
  ok(r.status === 200 && r.from === 'bot' && r.json && r.json.ok === true && typeof r.text === 'string', 'carCall own：回 {status, json, text, from:"bot"}', r);
  ok(seen[0].path === '/api/owner/guilds?q=%E4%B8%AD+%E6%96%87&limit=50' && seen[0].ident.own === 1 && Object.keys(seen[0].ident).pop() === 'own', 'carCall own：query 物件編碼、ident 最後一鍵 own:1', seen[0]);
  ok(seen[0].h['x-caibot-ip'] === '198.51.100.1', 'carCall：ip 照呼叫端給的值簽進去');
  const v = await bridgeVerify('test-secret', { method: 'GET', headers: new Headers(seen[0].h) }, seen[0].path, null);
  ok(v.ok, 'carCall：簽章驗得過', v);

  seen = [];
  const r2 = await carCall(ON, OWNER_ROW, '/owner/guild', { method: 'POST', body: { action: 'leave', gid: GID }, own: true, ip: '1.2.3.4' });
  ok(r2.status === 200 && seen[0].method === 'POST' && seen[0].h['content-type'] === 'application/json' && seen[0].body === JSON.stringify({ action: 'leave', gid: GID }), 'carCall(env, user, rest, opts) 寫法；物件 body 轉 JSON、Content-Type application/json', seen[0]);
  const v2 = await bridgeVerify('test-secret', { method: 'POST', headers: new Headers(seen[0].h) }, seen[0].path, seen[0].raw);
  ok(v2.ok, 'carCall POST：簽章（含 body 雜湊）驗得過', v2);

  seen = [];
  const r3 = await carCall(baseEnv, { rest: '/owner/guilds', user: OWNER_ROW, own: true });
  ok(r3.status === 503 && r3.json.error === 'bot_not_configured' && r3.from === 'worker' && seen.length === 0, 'carCall own 但 CAIBOT_OWNER 沒開 → 503 bot_not_configured，不送', r3);
  const r4 = await carCall(ON, { rest: '/owner/guilds', user: MEM_ROW, own: true });
  ok(r4.status === 403 && r4.json.error === 'not_owner' && seen.length === 0, 'carCall own 但不是擁有者 → 403 not_owner，不送');
  const r5 = await carCall(ON, { rest: '/owner/guilds', user: OWNER_ROW });
  const r5b = await carCall(ON, { rest: '/OWNER/x', user: OWNER_ROW });
  ok(r5.status === 403 && r5b.status === 403 && seen.length === 0, 'carCall 沒要 own 卻打 /owner* → 403 not_owner');
  const r6 = await carCall(ON, { rest: '/car/me', user: MEM_ROW, query: 'as=' + GID });
  ok(r6.status === 200 && seen[0].path === '/api/car/me' && !('own' in seen[0].ident) && seen[0].h['x-caibot-ident'] === legacy('u-mem', '一般人', '900000000000000002', 'mem'), 'carCall 一般呼叫：as 被拿掉、ident 跟代理的一樣（無 own）', seen[0]);
  ok(r6.json.guilds[0].name && r6.json.guilds[0].qq === true, 'carCall GET /car/me：跟代理一樣補上 QQ 群名', r6.json);
  seen = [];
  const r7 = await carCall(ON, { rest: '/car/me', user: BARE_ROW });
  ok(r7.status === 403 && r7.json.error === 'need_identity' && seen.length === 0, 'carCall 一般呼叫、沒綁身分 → need_identity');
  const r7b = await carCall(ON, { rest: '/owner/guilds', user: BARE_ROW, own: true });
  ok(r7b.status === 200 && seen[0].ident.own === 1, 'carCall own：擁有者沒綁身分也可以');
  const r8 = await carCall(ON, { rest: '/owner/guild', query: '?as=' + GID + '&gid=1', user: OWNER_ROW, own: true });
  ok(r8.status === 400 && r8.json.error === 'bad_as', 'carCall own：as 與 gid 不一致 → bad_as');
  const r8b = await carCall(ON, { method: 'POST', rest: '/x', query: 'as=' + GID, body: { gid: '1' }, user: OWNER_ROW, own: true });
  ok(r8b.status === 400 && r8b.json.error === 'bad_as', 'carCall own：body gid 與 as 不一致 → bad_as');

  const m = async (rest, method = 'GET') => carCall(ON, { method, rest, user: MEM_ROW });
  const t = await m('/hang');
  ok(t.status === 504 && t.json.error === 'bot_timeout' && t.from === 'worker', 'carCall 逾時 → 504 bot_timeout（from worker）', t);
  const u = await m('/refused');
  ok(u.status === 502 && u.json.error === 'bot_unreachable', 'carCall 連不上 → 502 bot_unreachable');
  const n4 = await m('/plain404');
  ok(n4.status === 404 && n4.json.error === 'bot_not_updated' && n4.from === 'worker', 'carCall 純文字 404 → 404 bot_not_updated');
  const g = await m('/gw502');
  ok(g.status === 502 && g.json.error === 'bot_gateway_error' && g.json.upstream === 502, 'carCall 通道錯誤頁 → 502 bot_gateway_error（upstream 502）');
  const bj = await m('/badjson');
  ok(bj.status === 502 && bj.json.error === 'bot_bad_response', 'carCall JSON 壞掉 → 502 bot_bad_response');
  const dn = await m('/deny', 'POST');
  ok(dn.status === 403 && dn.from === 'bot' && dn.json.error === '此功能僅限管理員', 'carCall 機器人的 JSON 錯誤原樣回（from bot）');
  const bp = await carCall(ON, { rest: '/../x', user: MEM_ROW });
  const bm = await carCall(ON, { rest: '/x', method: 'TRACE', user: MEM_ROW });
  const nl = await carCall(ON, { rest: '/x', user: null });
  const nc = await carCall({ ...ON, CAIBOT_BRIDGE_SECRET: '' }, { rest: '/x', user: MEM_ROW });
  const tl = await carCall(ON, { method: 'POST', rest: '/x', user: MEM_ROW, body: 'x'.repeat(256 * 1024 + 1) });
  ok(bp.json.error === 'bad_path' && bm.json.error === 'method_not_allowed' && nl.json.error === 'need_login' && nc.json.error === 'car_not_configured' && tl.json.error === 'too_large',
    'carCall 本地錯誤：bad_path／method_not_allowed／need_login／car_not_configured／too_large', [bp.json, bm.json, nl.json, nc.json, tl.json]);
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
