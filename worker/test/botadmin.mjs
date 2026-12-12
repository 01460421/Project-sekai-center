/* 機器人管理 /api/botadmin/*（設計 1.5、2.1、2.2、4、5；單元 W3）回歸測試。用法：node worker/test/botadmin.mjs
   D1 用 node:sqlite 模擬；SEKAI 機器人與菜根機器人都是假的 fetch（不連任何真實網路）：
   - 假 SEKAI 機器人用 botadm-core 的 verifyAdmin 驗每一個簽章（設計 2.1 的演算法），另外自己擋重放，
     照 2.1 的 op 形狀回應；可切換模式模擬舊版、逾時、stale、怪代碼。
   - 假菜根照 docs/caigen-admin-contract.md 第 4 節回應，ident 從 X-Caibot-Ident 解出來檢查 own。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleBotAdmin } from '../src/botadmin.js';
import { signToken } from '../src/auth.js';
import { _resetBotAudit, verifyAdmin, signAdmin } from '../src/botadm-core.js';
import { writeSnap, snapKey } from '../src/botadm-snap.js';
import { stateSet } from '../src/telemetry.js';

let fail = 0, pass = 0;
const ok = (c, name, x) => { if (c) pass++; else fail++; console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 600))); };

/* ---------- 假 D1 ---------- */
const sq = new DatabaseSync(':memory:');
sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
sq.exec('DROP TABLE IF EXISTS bot_audit');   // botadm-core 延遲建表
_resetBotAudit();
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let deny = null;   // 符合的 SQL 丟錯（模擬 D1 失敗）
const chk = sql => { if (deny && deny.test(sql)) throw new Error('secret-leak-xyz denied'); };
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
  first: async () => { chk(sql); return sq.prepare(sql).get(...norm(args)) ?? null; },
  all: async () => { chk(sql); return { results: sq.prepare(sql).all(...norm(args)) }; },
  run: async () => { chk(sql); const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => { chk(sql); return sq.prepare(sql).run(...norm(args)); } });
const DB = { prepare: sql => mk(sql), batch: async sts => { sq.exec('BEGIN'); try { const o = sts.map(s => s._exec()); sq.exec('COMMIT'); return o; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
const audits = () => (sq.prepare("SELECT 1 FROM sqlite_master WHERE name='bot_audit'").get() ? sq.prepare('SELECT * FROM bot_audit ORDER BY at, rowid').all() : []);
const lastAudit = () => audits().slice(-1)[0];
const clearRate = () => sq.exec("DELETE FROM login_fail WHERE kind IN ('baw','bad')");

/* ---------- 使用者 ---------- */
const T = Math.floor(Date.now() / 1000);
const addUser = (id, { name = id, admin = 0, status = 'approved', dc = null } = {}) =>
  sq.prepare('INSERT INTO users (id, name, discord_id, discord_name, is_admin, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, name, dc, dc ? 'dn' : null, admin, status, T, T);
const DC_OWN = '900000000000000001', DC_ADM = '900000000000000002', DC_STR = '900000000000000003';
addUser('u-own', { name: '站長', admin: 1, dc: DC_OWN });
addUser('u-adm', { name: '群管', dc: DC_ADM });                    // G1 的 full、G2 的 manage
addUser('u-str', { name: '路人', dc: DC_STR });                    // 不是任何伺服器的管理員
addUser('u-nodc', { name: '沒綁' });
addUser('u-qq', { name: 'QQ人' });
addUser('u-pend', { name: '待審管理員', admin: 1, status: 'pending', dc: '900000000000000004' });
addUser('u-old', { name: '舊快照', dc: '900000000000000005' });
addUser('u-mis', { name: '換綁', dc: '900000000000000006' });
addUser('u-bare', { name: '光桿站長', admin: 1 });
sq.prepare('INSERT INTO user_qq (group_openid, member_openid, user_id, name, created_at) VALUES (?,?,?,?,?)').run('G1', 'M1', 'u-qq', '小明', T);
const cookie = async id => 'sekai_session=' + await signToken('h-secret', { u: id, v: 0, e: T + 3600 });

const G1 = '222222222222222222', G2 = '333333333333333333', G3 = '444444444444444444';
await writeSnap(DB, 'u-adm', DC_ADM, [G1, G2, '555555555555555555']);
await writeSnap(DB, 'u-str', DC_STR, [G3]);
await stateSet(DB, snapKey('u-old'), JSON.stringify({ dc: '900000000000000005', at: T - 31 * 86400, g: [G1] }));
await writeSnap(DB, 'u-mis', '900000000000000099', [G1]);   // 快照屬於前一個 Discord 帳號

/* ---------- 假 SEKAI 機器人 ---------- */
const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const SB = 'https://sekai-bot.test';
const sbot = {
  mode: '', calls: [], nonces: new Set(), onReq: null, staleLeft: 0,
  guilds: { [G1]: { name: '測試伺服器', admins: { [DC_ADM]: 'full' } }, [G2]: { name: 'Second', admins: { [DC_ADM]: 'manage' } } },
  settings: { [G1]: { xp: true, currency: '金幣' }, [G2]: { xp: false } },
  presence: { status: 'online', activity: { type: '', text: '' } },
  ops: [],
};
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const E = (code, status, extra) => J({ error: code, message: '機器人說：' + code, ...(extra || {}) }, status);
async function sekaiHandle(url, init) {
  const path = new URL(url).pathname;
  const body = typeof init.body === 'string' ? init.body : new TextDecoder().decode(init.body);
  const auth = new Headers(init.headers).get('authorization');
  const v = await verifyAdmin(SECRET, auth, path, body, Date.now());
  const rec = { path, op: path.slice('/admin/'.length), auth, body, b: JSON.parse(body), verified: v.ok, url: String(url) };
  sbot.calls.push(rec);
  if (sbot.onReq) sbot.onReq(rec);
  const m = sbot.mode;
  if (m === 'hang') throw new DOMException('The operation timed out.', 'TimeoutError');
  if (m === 'refuse') throw new TypeError('fetch failed');
  if (m === 'plain') return new Response('pjsk-bot ok', { status: 200, headers: { 'content-type': 'text/plain' } });
  if (m === 'plain404') return new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
  if (m === 'unknown_op') return E('unknown_op', 400);
  if (m === 'weird') return J({ error: 'teapot_mode', message: '<script>x</script>' }, 418);
  if (m === 'internal') return J({ error: 'internal' }, 500);
  if (m === 'redirect') return new Response(null, { status: 302, headers: { location: 'https://evil.test/' } });
  if (m === 'admin_off') return E('admin_not_configured', 503);
  if (!v.ok) return J({ error: 'bad_signature', why: v.why }, 401);
  if (sbot.nonces.has(v.nonce)) return J({ error: 'bad_signature', why: 'replay' }, 401);
  sbot.nonces.add(v.nonce);
  if (m === 'stale' || (m === 'stale1' && sbot.staleLeft-- > 0)) return J({ error: 'bad_signature', why: 'stale' }, 401);
  const b = rec.b, a = b.actor || {};
  const own = a.own === 1;
  const role = gid => (own ? (sbot.guilds[gid] ? 'owner' : null) : ((sbot.guilds[gid] || {}).admins || {})[a.dc] || null);
  switch (rec.op) {
    case 'guilds':
      if (own) return J({ guilds: Object.entries(sbot.guilds).map(([gid, g]) => ({ gid, name: g.name, icon: null, members: 10, players: 3, has_data: true, in_guild: true, blocked: false })), blocked: [], trash: [], capped: false });
      return J({ guilds: (b.candidates || []).filter(g => sbot.guilds[g]).map(gid => ({ gid, name: sbot.guilds[gid].name, icon: 'abcdef0123456789', members: 999, secret_field: 'x' })) });
    case 'check': { const r = role(b.gid); return r ? J({ role: r }) : E('not_guild_admin', 403); }
    case 'guild': {
      const r = role(b.gid); if (!r) return own ? E('guild_unknown', 404) : E('not_guild_admin', 403);
      return J({ guild: { gid: b.gid, name: sbot.guilds[b.gid].name, icon: null, members: 10, in_guild: true, blocked: false }, role: r, settings: sbot.settings[b.gid], meta: [{ key: 'xp', type: 'bool', section: 'general', label: '經驗值' }], sections: [{ id: 'general', label: '等級與貨幣' }], channels: [], data: { players: 3 }, can: { leave: r !== 'manage', clear: r !== 'manage', restore: false, block: r === 'owner' }, trash: null, build: 'worker' });
    }
    case 'setting': {
      const r = role(b.gid); if (!r) return E('not_guild_admin', 403);
      if (b.key === 'bogus') return E('bad_key', 400);
      if (b.key === 'currency' && typeof b.value === 'string' && b.value.length > 8) return E('bad_value', 400, { key: 'currency' });
      const before = sbot.settings[b.gid][b.key]; sbot.settings[b.gid][b.key] = b.value;
      return J({ ok: true, key: b.key, value: b.value, before });
    }
    case 'presence': {
      if (!own) return E('not_owner', 403);
      if (b.reset) sbot.presence = { status: 'online', activity: { type: '', text: '' } };
      else if (b.set) sbot.presence = b.set;
      return J({ ...sbot.presence, default: { status: 'online', activity: { type: '', text: '' } }, applied: true, gateway: { enabled: true, connected: true }, guild_count: 2 });
    }
    case 'action': {
      const r = role(b.gid); if (!r) return E('not_guild_admin', 403);
      const g = sbot.guilds[b.gid];
      if (b.confirm !== g.name && b.confirm !== b.gid.slice(-6)) return E('bad_confirm', 400);
      if (r === 'manage') return E('need_full_admin', 403);
      if ((b.action === 'block' || b.action === 'unblock') && r !== 'owner') return E('not_owner', 403);
      sbot.ops.push(b);
      return J({ ok: true, msg: '完成：' + b.action, ...(b.action === 'clear' ? { undo_until: T + 7 * 86400 } : {}) });
    }
  }
  return E('unknown_op', 400);
}

/* ---------- 假菜根 ---------- */
const CB = 'https://bot.test';
const cbot = { mode: '', calls: [], onReq: null, guildRes: null, actionRes: null };
const QQG = 'qqg_group1', DCG = '123456789012345678';
async function caigenHandle(url, init) {
  const u = new URL(url);
  const h = {}; new Headers(init.headers).forEach((v, k) => { h[k] = v; });
  const body = init.body ? new TextDecoder().decode(init.body instanceof Uint8Array ? init.body : new Uint8Array(init.body)) : '';
  const ident = h['x-caibot-ident'] ? JSON.parse(Buffer.from(h['x-caibot-ident'], 'base64url').toString('utf8')) : null;
  const rec = { path: u.pathname, search: u.search, method: init.method, ident, body, b: body ? JSON.parse(body) : null, h };
  cbot.calls.push(rec);
  if (cbot.onReq) cbot.onReq(rec);
  if (cbot.mode === 'plain404') return new Response('404: Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
  if (cbot.mode === 'hang') throw new DOMException('timeout', 'TimeoutError');
  const p = u.pathname;
  if (p === '/api/car/me') {
    if (ident.uid === 'u-adm' || ident.uid === 'u-qq') return J({ guilds: [{ gid: QQG, name: '車隊A', role: 'admin' }, { gid: DCG, name: 'DC 群', role: 'member' }] });
    return J({ guilds: [] });
  }
  if (p.startsWith('/api/owner/') && ident.own !== 1) return J({ error: '此功能僅限機器人擁有者', need: 'owner' }, 403);
  if (p === '/api/owner/guilds') return J({ guilds: [{ gid: QQG, name: '車隊A', kind: 'qq', members: 40, blocked: false, owner_name: 'x', joined_at: T, cars: [], last_active: T }, { gid: DCG, name: 'DC 群', kind: 'dc', members: 9, blocked: true }], total: 2, blocked: [{ gid: DCG, name: 'DC 群', reason: 'spam', by: 'u-own', at: T }], trash: [] });
  if (p === '/api/owner/guild' && init.method === 'GET') {
    const gid = u.searchParams.get('gid');
    if (gid !== QQG && gid !== DCG) return J({ error: '找不到伺服器' }, 404);
    return J({ guild: { gid, name: gid === QQG ? '車隊A' : 'DC 群', kind: gid === QQG ? 'qq' : 'dc', members: 40 }, data: { members: 40, schedule_days: 12 }, can: { leave: false, clear: true, restore: true, block: true } });
  }
  if (p === '/api/owner/presence') return J({ status: 'idle', activity: { type: 'playing', text: 'x' }, default: { status: 'online', activity: { type: '', text: '' } }, applied: true, guild_count: 57 });
  if ((p === '/api/owner/guild' || p === '/api/guild') && init.method === 'POST') {
    if (cbot.actionRes) return cbot.actionRes(rec);
    return J({ ok: true, pending: true, msg: '已排入處理' });
  }
  return new Response('404: Not Found', { status: 404, headers: { 'content-type': 'text/plain' } });
}

let netOther = [];
globalThis.fetch = async (u, init = {}) => {
  const s = String(u instanceof Request ? u.url : u);
  if (s.startsWith(SB + '/')) return sekaiHandle(s, init);
  if (s.startsWith(CB + '/')) return caigenHandle(s, init);
  netOther.push(s);
  throw new Error('unexpected network call: ' + s);
};

/* ---------- 請求 ---------- */
const SITE = 'https://project-sekai-center.com';
const W = 'https://games.test';
const ENV = {
  DB, SESSION_SECRET: 'h-secret', SITE_BASE: SITE, BOT_ADMIN_SECRET: SECRET, BOT_API_BASE: SB,
  CAIBOT_BRIDGE_SECRET: 'bridge-secret', CAIBOT_API_BASE: CB, CAIBOT_OWNER: '1',
};
async function send(path, { method = 'GET', user, body, origin = SITE, headers = {}, ct = 'application/json', env = ENV, raw } = {}) {
  const h = { 'CF-Connecting-IP': '203.0.113.9', ...headers };
  if (origin) h.Origin = origin;
  if (user) h.Cookie = await cookie(user);
  if (body !== undefined && ct) h['Content-Type'] = ct;
  const req = new Request(W + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  sbot.calls = []; cbot.calls = [];
  const r = raw ? await raw(req) : await handleBotAdmin(req, env, new URL(req.url));
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, j, text, h: r.headers, s: sbot.calls.slice(), c: cbot.calls.slice() };
}
const post = (path, user, body, o = {}) => send(path, { method: 'POST', user, body, ...o });

/* ===== 0. 簽章本身：設計 2.1 的向量 ===== */
{
  const s = await signAdmin(SECRET, 'guild', '{"actor":{"uid":"u1","name":"A","dc":"111111111111111111","own":0},"gid":"222222222222222222"}', { ts: 1700000000000, nonce: '00112233445566778899aabbccddeeff' });
  ok(s.sig === 'eca00322607b8219733effc14eb418ad21a7e957a477464dd7c792a58880465c', '設計 2.1 的簽章向量（站台用的同一支 signAdmin）');
}

/* ===== 1. 閘門順序 ===== */
{
  let r = await send('/api/botadmin/me', { method: 'OPTIONS', origin: SITE, headers: { 'Access-Control-Request-Method': 'POST' } });
  ok(r.status === 204 && r.h.get('access-control-allow-origin') === SITE, 'OPTIONS → 204 預檢（不需登入）', r.status);
  r = await send('/api/botadmin/me', { headers: { 'Sec-Fetch-Site': 'cross-site' }, origin: null });
  ok(r.status === 403 && r.j.error === 'bad_origin', 'GET Sec-Fetch-Site: cross-site（未登入）→ 403 bad_origin，先於 need_login', r.j);
  r = await send('/api/botadmin/me', { user: 'u-own', origin: 'https://evil.test' });
  ok(r.status === 403 && r.j.error === 'bad_origin', 'GET 外站 Origin（已登入）→ 403 bad_origin', r.j);
  r = await send('/api/botadmin/sekai/presence', { method: 'POST', body: { reset: true }, origin: null });
  ok(r.status === 403 && r.j.error === 'bad_origin', 'POST 沒有 Origin（未登入）→ 403 bad_origin，先於 need_login', r.j);
  r = await send('/api/botadmin/sekai/presence', { method: 'POST', user: 'u-own', body: { reset: true }, origin: 'https://evil.test' });
  ok(r.status === 403 && r.j.error === 'bad_origin' && r.s.length === 0, 'POST 外站 Origin → 403 bad_origin，機器人沒收到', r.j);
  r = await send('/api/botadmin/sekai/presence', { method: 'POST', body: 'reset=true', ct: 'application/x-www-form-urlencoded' });
  ok(r.status === 400 && r.j.error === 'bad_request', 'POST 非 JSON Content-Type（未登入）→ 400 bad_request，先於 need_login', r.j);
  r = await send('/api/botadmin/sekai/presence', { method: 'POST', user: 'u-own', body: '{"reset":true}', ct: 'text/plain' });
  ok(r.status === 400 && r.j.error === 'bad_request' && r.s.length === 0, 'POST text/plain（已登入）→ 400，沒送出', r.j);
  r = await send('/api/botadmin/me');
  ok(r.status === 401 && r.j.error === 'need_login', '未登入 GET → 401 need_login', r.j);
  r = await send('/api/botadmin/sekai/presence', { method: 'POST', body: { reset: true } });
  ok(r.status === 401 && r.j.error === 'need_login', '未登入 POST（Origin 與 JSON 都對）→ 401 need_login', r.j);
  // 登入之後才限流，限流在路由之前（壞 body 也是 429，不是 400）
  clearRate();
  for (let i = 0; i < 60; i++) sq.prepare("INSERT INTO login_fail (kind,k,at) VALUES ('baw','u-adm',?)").run(T);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { nope: 1 });
  ok(r.status === 429 && r.j.error === 'too_many' && r.s.length === 0, '寫入超過 60 次／10 分 → 429 too_many（先於路由的形狀檢查），沒送出', r.j);
  r = await send('/api/botadmin/me', { user: 'u-adm' });
  ok(r.status === 200, 'GET 不受寫入限流影響', r.status);
  clearRate();
  r = await send('/api/botadmin/me', { user: 'u-own' });
  ok(r.h.get('cache-control') === 'no-store' && r.h.get('access-control-allow-origin') === SITE && r.h.get('access-control-allow-credentials') === 'true', '回應帶 corsHeaders 與 cache-control: no-store');
  r = await send('/api/botadmin/me', { method: 'PUT', user: 'u-own', body: {} });
  ok(r.status === 405, 'PUT → 405', r.status);
  r = await send('/api/botadmin/nope/guilds', { user: 'u-own' });
  ok(r.status === 400 && r.j.error === 'bad_bot', '未知機器人 → 400 bad_bot', r.j);
  r = await send('/api/botadmin/sekai/guild/12ab', { user: 'u-own' });
  ok(r.status === 400 && r.j.error === 'bad_gid' && r.s.length === 0, 'sekai 不合法 gid → 400 bad_gid', r.j);
  r = await send('/api/botadmin/sekai/guild/' + QQG, { user: 'u-own' });
  ok(r.status === 400 && r.j.error === 'bad_gid', 'sekai 不收 qqg_ gid', r.j);
  r = await send('/api/botadmin/sekai/whatever', { user: 'u-own' });
  ok(r.status === 404 && r.j.error === 'not_found', '未知路徑 → 404 not_found', r.j);
}

/* ===== 2. /me ===== */
{
  let r = await send('/api/botadmin/me', { user: 'u-own' });
  ok(r.status === 200 && r.j.owner === true && r.j.discord === true && r.j.bots.sekai.configured === true && r.j.bots.sekai.need === ''
    && r.j.bots.caigen.configured === true && r.j.bots.caigen.owner_api === true && r.s.length === 0 && r.c.length === 0, '擁有者 /me：owner、兩個機器人都可用、不呼叫機器人', r.j);
  r = await send('/api/botadmin/me', { user: 'u-adm' });
  ok(r.j.owner === false && r.j.bots.sekai.need === '' && r.j.bots.caigen.owner_api === false && r.j.bots.caigen.need === '', '群管 /me：need 空', r.j);
  r = await send('/api/botadmin/me', { user: 'u-nodc' });
  ok(r.j.bots.sekai.need === 'discord' && r.j.bots.caigen.need === 'identity' && r.j.discord === false && r.j.qq === false, '沒綁 Discord／QQ：need discord／identity', r.j);
  r = await send('/api/botadmin/me', { user: 'u-qq' });
  ok(r.j.qq === true && r.j.bots.caigen.need === '' && r.j.bots.sekai.need === 'discord', '只有 QQ：caigen 可用、sekai 要綁 Discord', r.j);
  for (const u of ['u-old', 'u-mis']) {
    r = await send('/api/botadmin/me', { user: u });
    ok(r.j.bots.sekai.need === 'refresh', `/me（${u}）→ need refresh`, r.j);
  }
  r = await send('/api/botadmin/me', { user: 'u-pend' });
  ok(r.j.owner === false && r.j.bots.sekai.need === 'refresh', '待審的站台管理員不是擁有者；沒快照 → refresh', r.j);
  r = await send('/api/botadmin/me', { user: 'u-own', env: { ...ENV, BOT_OWNER_UIDS: 'someone' } });
  ok(r.j.owner === false, 'BOT_OWNER_UIDS 釘住別人 → 不是擁有者', r.j);
  r = await send('/api/botadmin/me', { user: 'u-own', env: { ...ENV, CAIBOT_OWNER: '0' } });
  ok(r.j.owner === true && r.j.bots.caigen.owner_api === false, 'CAIBOT_OWNER "0" → owner_api false', r.j);
  r = await send('/api/botadmin/me', { user: 'u-own', env: { ...ENV, BOT_ADMIN_SECRET: 'short', CAIBOT_BRIDGE_SECRET: '' } });
  ok(r.j.bots.sekai.configured === false && r.j.bots.caigen.configured === false, '密鑰太短／沒設 → configured false', r.j);
}

/* ===== 3. sekai 清單：need_discord、need refresh、候選 ===== */
{
  let r = await send('/api/botadmin/sekai/guilds', { user: 'u-nodc' });
  ok(r.status === 403 && r.j.error === 'need_discord' && r.s.length === 0, '沒綁 Discord → 403 need_discord', r.j);
  for (const [u, why] of [['u-pend', '沒有快照'], ['u-mis', '快照的 dc 跟現在綁的不同'], ['u-old', '超過 30 天']]) {
    r = await send('/api/botadmin/sekai/guilds', { user: u });
    ok(r.status === 200 && r.j.need === 'refresh' && Array.isArray(r.j.guilds) && !r.j.guilds.length && r.s.length === 0, `${why} → need:'refresh'，不問機器人`, r.j);
  }
  r = await send('/api/botadmin/sekai/guilds', { user: 'u-adm' });
  const c = r.s[0];
  ok(r.status === 200 && r.s.length === 1 && c.verified && c.op === 'guilds' && JSON.stringify(c.b.candidates) === JSON.stringify([G1, G2, '555555555555555555']),
    '群管：candidates 來自快照，簽章經假機器人 verifyAdmin 驗過', c && c.b);
  ok(r.j.guilds.length === 2 && r.j.guilds.every(g => Object.keys(g).sort().join() === 'gid,icon,name') && !r.j.need, '非擁有者清單只剩 gid／name／icon', r.j);
  ok(c.url === SB + '/admin/guilds' && /^SekaiAdmin ts=\d+,nonce=[0-9a-f]{32},sig=[0-9a-f]{64}$/.test(c.auth), '走 BOT_API_BASE + /admin/<op>，Authorization 格式正確', c.auth);
  ok(JSON.stringify(c.b.actor) === JSON.stringify({ uid: 'u-adm', name: '群管', dc: DC_ADM, own: 0 }) && c.body.startsWith('{"actor":{"uid"'), 'actor 由 users 列組成、鍵順序 uid,name,dc,own、放在 body 第一個', c.b.actor);
  r = await send('/api/botadmin/sekai/guilds', { user: 'u-own' });
  ok(r.status === 200 && r.s[0].b.actor.own === 1 && !('candidates' in r.s[0].b) && r.j.guilds.length === 2 && 'blocked' in r.j, '擁有者：own:1、不帶 candidates、完整清單照轉', r.j);
  r = await send('/api/botadmin/sekai/guilds', { user: 'u-str' });
  ok(r.status === 200 && r.j.guilds.length === 0, '路人：交集是空的', r.j);
}

/* ===== 4. actor 不受瀏覽器影響 ===== */
{
  const r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting?actor=x&own=1', 'u-adm',
    { key: 'xp', value: false, actor: { uid: 'u-own', name: '站長', dc: DC_OWN, own: 1 }, own: 1, uid: 'u-own' },
    { headers: { 'X-Actor': 'u-own', 'X-Caibot-Ident': 'zzz' } });
  const b = r.s[0] && r.s[0].b;
  ok(r.status === 200 && b && JSON.stringify(b.actor) === JSON.stringify({ uid: 'u-adm', name: '群管', dc: DC_ADM, own: 0 })
    && Object.keys(b).join() === 'actor,gid,key,value', 'body／query／標頭裡的 actor、own、uid 都影響不到送出的 actor，也不會被轉過去', b);
  const r2 = await send('/api/botadmin/sekai/guild/' + G1 + '?gid=' + G2, { user: 'u-adm' });
  ok(r2.s[0].b.gid === G1, 'query 裡的 gid 不會蓋掉路徑的 gid', r2.s[0].b);
}

/* ===== 5. 伺服器詳情、設定與稽核 ===== */
{
  let r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm' });
  ok(r.status === 200 && r.j.role === 'full' && r.j.settings && r.j.meta && r.s[0].op === 'guild', 'GET guild：機器人回應照轉', r.j);
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-str' });
  ok(r.status === 403 && r.j.error === 'not_guild_admin' && /機器人說/.test(r.j.message), '白名單代碼 not_guild_admin 帶狀態與機器人的 message 照轉', r.j);
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-nodc' });
  ok(r.status === 403 && r.j.error === 'need_discord' && r.s.length === 0, '沒綁 Discord 開伺服器 → need_discord，不問機器人', r.j);
  r = await send('/api/botadmin/sekai/guild/' + G3, { user: 'u-own' });
  ok(r.status === 404 && r.j.error === 'guild_unknown', '擁有者開不認識的 gid → guild_unknown 照轉', r.j);

  clearRate();
  let seenStarted = null;
  sbot.onReq = rec => { if (rec.op === 'setting') seenStarted = lastAudit(); };
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'currency', value: '鑽石' });
  sbot.onReq = null;
  const a = lastAudit();
  ok(seenStarted && seenStarted.status === 'started' && seenStarted.action === 'setting' && seenStarted.key === 'currency' && seenStarted.gid === G1,
    '設定：機器人收到請求時稽核列已經是 started（先寫再做）', seenStarted);
  ok(r.status === 200 && r.j.ok && r.j.before === '金幣' && r.j.value === '鑽石' && r.j.audit_id === a.id, '設定回 {ok,key,value,before,audit_id}', r.j);
  ok(a.status === 'ok' && a.before_json === '"金幣"' && a.after_json === '"鑽石"' && a.as_role === 'admin' && a.user_id === 'u-adm' && a.dc_id === DC_ADM && a.ip === '203.0.113.9' && a.bot === 'sekai',
    '稽核列結束為 ok，before／after／身分／ip 都記到', a);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'currency', value: '123456789' });
  ok(r.status === 400 && r.j.error === 'bad_value' && r.j.key === 'currency' && lastAudit().status === 'fail' && lastAudit().error === 'bad_value', 'bad_value（+key）照轉；稽核 fail', [r.j, lastAudit()]);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { value: 1 });
  ok(r.status === 400 && r.j.error === 'bad_request' && r.s.length === 0, '沒有 key → 400，不送', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', '[1,2]');
  ok(r.status === 400 && r.s.length === 0, 'body 不是物件 → 400', r.j);
  r = await send('/api/botadmin/sekai/guild/' + G1 + '/setting', { user: 'u-adm' });
  ok(r.status === 405 && r.s.length === 0, 'GET setting → 405（GET 沒有副作用）', r.status);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/setting', 'u-adm', { key: 'x', value: 1 });
  ok(r.status === 404 && r.c.length === 0, '菜根沒有 setting 路由（設定走車隊頁）', r.status);

  // 稽核寫不進去 → 500 audit_failed、機器人什麼都沒收到
  const n0 = audits().length;
  deny = /INSERT INTO bot_audit/;
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: true });
  deny = null;
  ok(r.status === 500 && r.j.error === 'audit_failed' && r.s.length === 0 && audits().length === n0 && !/secret-leak/.test(r.text), '稽核寫入失敗 → 500 audit_failed，什麼都不送，不回顯例外', r.j);
  _resetBotAudit();
  deny = /CREATE TABLE IF NOT EXISTS bot_audit/;
  sq.exec('DROP TABLE IF EXISTS bot_audit_x');
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: true });
  deny = null; _resetBotAudit();
  ok(r.status === 500 && r.j.error === 'audit_failed' && r.s.length === 0, '稽核表建不起來 → audit_failed，不送', r.j);
}

/* ===== 6. 傳輸：stale 重試、舊版、怪代碼、逾時、設定不齊 ===== */
{
  clearRate();
  sbot.mode = 'stale1'; sbot.staleLeft = 1;
  let r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm' });
  ok(r.status === 200 && r.s.length === 2 && r.s[0].auth !== r.s[1].auth && r.s.every(x => x.verified), "why:'stale' → 重簽（新 nonce）重送一次後成功", r.s.map(x => x.auth));
  sbot.mode = 'stale';
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm' });
  ok(r.status === 502 && r.j.error === 'bot_auth_failed' && r.s.length === 2, '連續 stale → 只重試一次，502 bot_auth_failed（不轉 401，免得前端以為沒登入）', [r.status, r.j, r.s.length]);
  const wrong = { ...ENV, BOT_ADMIN_SECRET: 'another-secret-0123456789abcdef0123456789' };
  sbot.mode = '';
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm', env: wrong });
  ok(r.status === 502 && r.j.error === 'bot_auth_failed' && r.s.length === 1 && r.s[0].verified === false, "密鑰不一致（why:'sig'）→ 不重試，bot_auth_failed", [r.j, r.s.length]);
  for (const [m, st, code, label] of [
    ['plain', 404, 'bot_not_updated', '舊版機器人回純文字 200'],
    ['plain404', 404, 'bot_not_updated', '純文字 404'],
    ['unknown_op', 404, 'bot_not_updated', 'unknown_op'],
    ['weird', 502, 'bot_bad_response', '白名單外的代碼'],
    ['redirect', 502, 'bot_bad_response', '3xx 轉址'],
    ['refuse', 502, 'bot_unreachable', '連線失敗'],
    ['admin_off', 503, 'admin_not_configured', '機器人沒設密鑰'],
    ['internal', 500, 'internal', '機器人 500 internal'],
  ]) {
    sbot.mode = m;
    r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm' });
    ok(r.status === st && r.j.error === code && !/script|pjsk-bot ok|evil/.test(r.text), `${label} → ${st} ${code}（不回顯上游內容）`, [r.status, r.j]);
  }
  // 逾時：稽核 unknown + 504
  sbot.mode = 'hang';
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: false });
  ok(r.status === 504 && r.j.error === 'bot_timeout' && lastAudit().status === 'unknown' && lastAudit().error === 'bot_timeout', '逾時 → 504 bot_timeout，稽核 unknown', [r.j, lastAudit()]);
  sbot.mode = 'refuse';
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: false });
  ok(r.status === 502 && lastAudit().status === 'fail', '連不上 → 稽核 fail', lastAudit());
  sbot.mode = 'internal';
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: false });
  ok(r.status === 500 && lastAudit().status === 'unknown', '機器人 500 → 稽核 unknown（可能做了一半）', lastAudit());
  sbot.mode = '';
  // 設定不齊
  for (const [label, env] of [
    ['沒有 BOT_ADMIN_SECRET', { ...ENV, BOT_ADMIN_SECRET: undefined }],
    ['密鑰少於 32 字', { ...ENV, BOT_ADMIN_SECRET: 'x'.repeat(31) }],
    ['沒有 BOT_API_BASE 也沒有 binding', { ...ENV, BOT_API_BASE: '' }],
  ]) {
    const n0 = audits().length;
    const a1 = await send('/api/botadmin/sekai/guilds', { user: 'u-own', env });
    const a2 = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-own', { key: 'xp', value: true }, { env });
    const a3 = await send('/api/botadmin/sekai/presence', { user: 'u-own', env });
    ok([a1, a2, a3].every(x => x.status === 503 && x.j.error === 'bot_not_configured' && x.s.length === 0) && audits().length === n0, `${label} → 503 bot_not_configured，不寫稽核、不送`, [a1.j, a2.j, a3.j]);
  }
  // service binding 優先
  const bound = [];
  const envB = { ...ENV, BOT_API_BASE: '', SEKAI_BOT: { fetch: async (u, init) => { bound.push(String(u)); return sekaiHandle(u, init); } } };
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm', env: envB });
  ok(r.status === 200 && bound[0] === 'https://bot/admin/guild' && r.s[0].verified, 'SEKAI_BOT binding 存在時走 env.SEKAI_BOT.fetch(https://bot/admin/<op>)', bound);
  bound.length = 0;
  r = await send('/api/botadmin/sekai/guild/' + G1, { user: 'u-adm', env: { ...envB, BOT_API_BASE: SB } });
  ok(bound.length === 1, 'binding 與 BOT_API_BASE 都有時用 binding', bound);
}

/* ===== 7. 擁有者限定：presence、block ===== */
{
  clearRate();
  for (const u of ['u-adm', 'u-pend']) {
    let r = await send('/api/botadmin/sekai/presence', { user: u });
    ok(r.status === 403 && r.j.error === 'not_owner' && r.s.length === 0, `GET presence（${u}）→ not_owner`, r.j);
    r = await post('/api/botadmin/sekai/presence', u, { reset: true });
    ok(r.status === 403 && r.j.error === 'not_owner' && r.s.length === 0, `POST presence（${u}）→ not_owner`, r.j);
    r = await send('/api/botadmin/caigen/presence', { user: u });
    ok(r.status === 403 && r.j.error === 'not_owner' && r.c.length === 0, `GET caigen presence（${u}）→ not_owner`, r.j);
    r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', u, { action: 'block', confirm: '測試伺服器', reason: 'x' });
    ok(r.status === 403 && r.j.error === 'not_owner' && r.s.length === 0, `block（${u}）→ not_owner`, r.j);
  }
  let r = await send('/api/botadmin/sekai/presence', { user: 'u-own' });
  ok(r.status === 200 && r.j.status === 'online' && r.j.gateway && r.s[0].b.actor.own === 1 && Object.keys(r.s[0].b).join() === 'actor', 'GET presence：op presence {actor}', r.s[0] && r.s[0].b);
  r = await post('/api/botadmin/sekai/presence', 'u-own', { status: 'dnd', activity: { type: 'watching', text: ' 班表\u0007 ' } });
  const a = lastAudit();
  ok(r.status === 200 && r.j.status === 'dnd' && r.j.audit_id === a.id && r.s.length === 2 && r.s[1].b.set && r.s[1].b.set.activity.text === '班表',
    'POST presence：先讀舊值、再 {set}；控制字元去掉', r.s.map(x => x.b));
  ok(a.action === 'presence' && a.gid === null && a.status === 'ok' && JSON.parse(a.before_json).status === 'online' && JSON.parse(a.after_json).status === 'dnd' && a.as_role === 'owner', 'presence 稽核：gid NULL、before／after', a);
  r = await post('/api/botadmin/sekai/presence', 'u-own', { reset: true });
  ok(r.status === 200 && r.s[1].b.reset === true && r.j.status === 'online', '{reset:true}', r.s.map(x => x.b));
  for (const bad of [{ status: 'invisible' }, { status: 'online', activity: { type: 'streaming' } }, { status: 'online', activity: { type: 'custom', text: 'x'.repeat(129) } }, { status: 'online', activity: 'x' }, {}]) {
    r = await post('/api/botadmin/sekai/presence', 'u-own', bad);
    ok(r.status === 400 && r.j.error === 'bad_request' && r.s.length === 0, 'presence 不合法輸入 → 400：' + JSON.stringify(bad).slice(0, 60), r.j);
  }
}

/* ===== 8. sekai 危險動作 ===== */
{
  clearRate();
  let r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-adm', { action: 'leave', confirm: '' });
  ok(r.status === 400 && r.j.error === 'bad_confirm' && r.s.length === 0, '沒有確認文字 → bad_confirm，不送', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-adm', { action: 'nuke', confirm: 'x' });
  ok(r.status === 400 && r.j.error === 'bad_request', '未知 action → 400', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-own', { action: 'block', confirm: '測試伺服器' });
  ok(r.status === 400 && r.s.length === 0, 'block 沒有原因 → 400', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-adm', { action: 'clear', confirm: '錯的名字' });
  ok(r.status === 400 && r.j.error === 'bad_confirm' && lastAudit().status === 'fail', '確認文字錯（機器人比對）→ bad_confirm，稽核 fail', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-adm', { action: 'clear', confirm: G1.slice(-6), reason: '整理', force: false });
  const a = lastAudit(), op = r.s[0].b;
  ok(r.status === 200 && r.j.ok && r.j.undo_until && r.j.audit_id === a.id && op.op_id === a.id && op.confirm === G1.slice(-6) && op.reason === '整理' && !('force' in op),
    'clear：op_id＝稽核 id，回 {ok,msg,undo_until,audit_id}', [r.j, op]);
  ok(a.action === 'clear' && a.reason === '整理' && a.status === 'ok', 'clear 稽核：action／reason／ok', a);
  r = await post('/api/botadmin/sekai/guild/' + G2 + '/action', 'u-adm', { action: 'leave', confirm: 'Second' });
  ok(r.status === 403 && r.j.error === 'need_full_admin', 'manage 等級 → need_full_admin 照轉', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-own', { action: 'block', confirm: '測試伺服器', reason: '洗版' });
  ok(r.status === 200 && r.s[0].b.actor.own === 1 && lastAudit().as_role === 'owner' && lastAudit().reason === '洗版', '擁有者 block：own:1、稽核 as_role owner', r.j);
  // 危險動作的限流：10 次／小時（另外也算寫入）
  clearRate();
  for (let i = 0; i < 10; i++) sq.prepare("INSERT INTO login_fail (kind,k,at) VALUES ('bad','u-adm',?)").run(T);
  const n0 = audits().length;
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/action', 'u-adm', { action: 'leave', confirm: '測試伺服器' });
  ok(r.status === 429 && r.j.error === 'too_many' && r.s.length === 0 && audits().length === n0, '危險動作超過 10 次／小時 → 429，不寫稽核、不送', r.j);
  r = await post('/api/botadmin/sekai/guild/' + G1 + '/setting', 'u-adm', { key: 'xp', value: true });
  ok(r.status === 200, '危險動作額度用完時設定仍可寫', r.status);
  const cnt = sq.prepare("SELECT kind, COUNT(*) n FROM login_fail WHERE k='u-adm' GROUP BY kind").all();
  ok(cnt.find(x => x.kind === 'baw').n === 2, '被擋的危險動作也算一次寫入（閘門先記寫入）', cnt);
  clearRate();
}

/* ===== 9. 菜根 ===== */
{
  clearRate();
  // 擁有者：/owner/*，帶 own
  let r = await send('/api/botadmin/caigen/guilds', { user: 'u-own' });
  ok(r.status === 200 && r.c[0].path === '/api/owner/guilds' && r.c[0].ident.own === 1 && r.c[0].search === '?limit=200' && r.c[0].h['x-caibot-ip'] === '203.0.113.9',
    '擁有者清單 → GET /api/owner/guilds?limit=200，ident own:1，帶 clientIp', r.c[0] && [r.c[0].search, r.c[0].ident]);
  ok(r.j.owner_api === true && r.j.guilds.length === 2 && r.j.guilds[0].kind === 'qq' && r.j.guilds[0].role === 'owner' && r.j.guilds[1].blocked === true && r.j.blocked.length === 1 && r.j.total === 2,
    '擁有者清單形狀 {guilds:[{gid,name,kind,members,blocked,role}],blocked,trash,owner_api}', r.j);
  r = await send('/api/botadmin/caigen/guild/' + QQG, { user: 'u-own' });
  ok(r.status === 200 && r.c[0].path === '/api/owner/guild' && r.c[0].search === '?gid=' + QQG && r.c[0].ident.own === 1 && r.j.role === 'owner' && r.j.can.restore === true && r.j.can.leave === false
    && r.j.data.schedule_days === 12 && r.j.car_url === '/event/car?g=' + QQG + '&carTab=settings&carAs=' + QQG, '擁有者詳情 → GET /api/owner/guild?gid=，can／data／car_url（carAs）', r.j);
  r = await send('/api/botadmin/caigen/guild/qqg_unknown1', { user: 'u-own' });
  ok(r.status === 404 && r.j.error === '找不到伺服器' && r.j.code === 'guild_unknown', '菜根 JSON 404 → 狀態與 error 句子照轉（code guild_unknown）', r.j);
  r = await send('/api/botadmin/caigen/presence', { user: 'u-own' });
  ok(r.status === 200 && r.c[0].path === '/api/owner/presence' && r.c[0].ident.own === 1 && r.j.guild_count === 57, '擁有者 presence → /api/owner/presence', r.j);
  r = await post('/api/botadmin/caigen/presence', 'u-own', { status: 'idle', activity: { type: '', text: 'ignored' } });
  ok(r.status === 200 && r.c[1].method === 'POST' && JSON.stringify(r.c[1].b) === JSON.stringify({ status: 'idle', activity: { type: '', text: '' } }) && lastAudit().bot === 'caigen' && lastAudit().status === 'ok',
    'caigen presence POST：type 空時 text 清掉、稽核 caigen ok', r.c.map(x => x.b));
  r = await send('/api/botadmin/caigen/presence', { user: 'u-own', env: { ...ENV, CAIBOT_OWNER: '0' } });
  ok(r.status === 503 && r.j.error === 'bot_not_configured' && r.c.length === 0, 'CAIBOT_OWNER "0" → 擁有者 presence 503 bot_not_configured', r.j);

  // 一般管理員：/api/car/me，不帶 own
  r = await send('/api/botadmin/caigen/guilds', { user: 'u-adm' });
  ok(r.status === 200 && r.c[0].path === '/api/car/me' && !('own' in r.c[0].ident) && r.j.owner_api === false && r.j.guilds.length === 1 && r.j.guilds[0].gid === QQG && r.j.guilds[0].kind === 'qq' && r.j.guilds[0].role === 'admin',
    '群管清單：/api/car/me 裡 role admin 的那些，沒有 own', r.j);
  r = await send('/api/botadmin/caigen/guilds', { user: 'u-own', env: { ...ENV, CAIBOT_OWNER: '0' } });
  ok(r.status === 200 && r.c[0].path === '/api/car/me' && !('own' in r.c[0].ident), 'CAIBOT_OWNER "0" 的站長走一般管理員路徑、不帶 own', r.c[0] && r.c[0].ident);
  r = await send('/api/botadmin/caigen/guild/' + QQG, { user: 'u-adm' });
  ok(r.status === 200 && r.j.role === 'admin' && JSON.stringify(r.j.can) === JSON.stringify({ leave: true, clear: true, restore: false, block: false }) && r.j.car_url === '/event/car?g=' + QQG + '&carTab=settings',
    '群管詳情：由 /api/car/me 組成，can 只有 leave／clear', r.j);
  r = await send('/api/botadmin/caigen/guild/' + DCG, { user: 'u-adm' });
  ok(r.status === 403 && r.j.error === 'not_guild_admin', '只是成員的伺服器 → not_guild_admin', r.j);
  r = await send('/api/botadmin/caigen/guilds', { user: 'u-nodc' });
  ok(r.status === 403 && r.j.error === 'need_identity' && r.c.length === 0, '沒有 Discord／QQ → need_identity', r.j);
  r = await send('/api/botadmin/caigen/guilds', { user: 'u-adm', env: { ...ENV, CAIBOT_BRIDGE_SECRET: '' } });
  ok(r.status === 503 && r.j.error === 'bot_not_configured', '菜根沒設 → bot_not_configured', r.j);

  // 動作：Worker 先比對確認文字
  clearRate();
  const n0 = audits().length;
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-adm', { action: 'clear', confirm: '不對' });
  ok(r.status === 400 && r.j.error === 'bad_confirm' && r.c.length === 1 && r.c[0].method === 'GET' && audits().length === n0, '確認文字不符 → Worker 直接 400 bad_confirm，沒有 POST、沒寫稽核', r.c.map(x => x.path));
  let started = null;
  cbot.onReq = rec => { if (rec.method === 'POST') started = lastAudit(); };
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-adm', { action: 'clear', confirm: ' 車隊A ', reason: 'ignored for admin' });
  cbot.onReq = null;
  let pc = r.c.find(x => x.method === 'POST'), a = lastAudit();
  ok(r.status === 200 && r.j.pending === true && r.j.audit_id === a.id && a.status === 'ok' && started && started.status === 'started' && a.guild_name === '車隊A' && a.as_role === 'admin',
    '群管 clear：名稱（去空白）通過，稽核先 started，菜根 {ok,pending} 記為 ok', [r.j, a]);
  ok(pc.path === '/api/guild' && pc.search === '' && !('own' in pc.ident) && Object.keys(pc.b).join() === 'action,gid,confirm,op_id' && pc.b.gid === QQG && pc.b.op_id === a.id,
    '群管動作 → POST /api/guild，gid 只在 body、沒有 query、帶 op_id、沒有 own', pc);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-adm', { action: 'restore', confirm: '車隊A' });
  ok(r.status === 403 && r.j.error === 'not_owner' && r.c.length === 0, '群管 restore／block → not_owner（菜根的管理員層級只有 leave／clear）', r.j);

  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'block', confirm: QQG.slice(-6), reason: '違規', force: false });
  pc = r.c.find(x => x.method === 'POST'); a = lastAudit();
  ok(r.status === 200 && pc.path === '/api/owner/guild' && pc.search === '' && pc.ident.own === 1 && pc.b.gid === QQG && pc.b.reason === '違規' && pc.b.op_id === a.id && /^[0-9a-f-]{36}$/.test(pc.b.op_id) && a.as_role === 'owner',
    '擁有者 block → POST /api/owner/guild（own，gid 只在 body，op_id＝稽核 id）', pc && pc.b);
  ok(r.c[0].method === 'GET' && r.c[0].path === '/api/owner/guild', '擁有者動作前先用 /api/owner/guild 取名稱比對確認文字', r.c[0].path);

  // 409／404 照轉
  cbot.actionRes = rec => J({ error: '目前已有新資料', has_data: true }, 409);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'restore', confirm: '車隊A' });
  ok(r.status === 409 && r.j.error === '目前已有新資料' && r.j.has_data === true && r.j.code === 'has_data' && lastAudit().status === 'fail', '409 has_data：狀態、error 句子與旗標照轉', r.j);
  cbot.actionRes = rec => J({ error: '已經封鎖了', already: true }, 409);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'block', confirm: '車隊A', reason: 'x' });
  ok(r.status === 409 && r.j.already === true && r.j.error === '已經封鎖了', '409 already 照轉', r.j);
  cbot.actionRes = rec => J({ error: '沒有可復原的資料' }, 404);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'restore', confirm: '車隊A', force: true });
  ok(r.status === 404 && r.j.error === '沒有可復原的資料' && r.j.code === 'no_backup' && r.c[1].b.force === true, 'restore 沒有備份：JSON 404 照轉（code no_backup）；force 有送', r.j);
  cbot.actionRes = rec => J({ error: 'QQ 群無法用 API 退出', unsupported: true }, 400);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'leave', confirm: '車隊A' });
  ok(r.status === 400 && r.j.unsupported === true && r.j.error === 'QQ 群無法用 API 退出', '400 unsupported 照轉', r.j);
  cbot.actionRes = rec => J({ ok: false, error: 'bad_signature', why: 'sig' }, 401);
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-own', { action: 'leave', confirm: '車隊A' });
  ok(r.status === 502 && r.j.error === 'bot_auth_failed', '菜根 401 簽章錯 → 502 bot_auth_failed（不轉 401）', r.j);
  cbot.actionRes = null;
  // 菜根沒更新
  cbot.mode = 'plain404';
  r = await post('/api/botadmin/caigen/guild/' + QQG + '/action', 'u-adm', { action: 'leave', confirm: '車隊A' });
  ok(r.status === 404 && r.j.error === 'bot_not_updated', '菜根沒更新（純文字 404）→ bot_not_updated', r.j);
  cbot.mode = 'hang';
  r = await send('/api/botadmin/caigen/guilds', { user: 'u-own' });
  ok(r.status === 504 && r.j.error === 'bot_timeout', '菜根逾時 → 504', r.j);
  cbot.mode = '';
  clearRate();
}

/* ===== 10. 紀錄：擁有者／群管／路人 ===== */
{
  sq.exec('DELETE FROM bot_audit');
  sq.exec("DELETE FROM login_fail");
  const ins = (id, at, bot, gid, action, reason, user = 'u-own', ip = '198.51.100.1') =>
    sq.prepare("INSERT INTO bot_audit (id,at,user_id,user_name,as_role,bot,gid,action,reason,ip,status) VALUES (?,?,?,?,?,?,?,?,?,?,'ok')").run(id, at, user, user, 'owner', bot, gid, action, reason, ip);
  const uid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  ins(uid(1), T - 50, 'sekai', G1, 'setting', null);
  ins(uid(2), T - 40, 'sekai', G1, 'block', '內部理由');
  ins(uid(3), T - 30, 'sekai', G2, 'setting', null);
  ins(uid(4), T - 20, 'sekai', null, 'presence', null);
  ins(uid(5), T - 10, 'caigen', QQG, 'clear', '整理');
  ins(uid(6), T - 10, 'sekai', G1, 'clear', null);

  let r = await send('/api/botadmin/log', { user: 'u-own' });
  ok(r.status === 200 && r.j.log.length === 6 && r.j.log[0].ip === '198.51.100.1' && r.j.more === false && r.s.length === 0, '擁有者：全部紀錄（含 ip），不問機器人', r.j);
  r = await send('/api/botadmin/log?bot=sekai&limit=2', { user: 'u-own' });
  ok(r.j.log.length === 2 && r.j.more === true && r.j.log.every(x => x.bot === 'sekai'), '擁有者：bot 篩選、limit、more', r.j);
  const r2 = await send('/api/botadmin/log?bot=sekai&limit=2&before=' + r.j.log[1].id, { user: 'u-own' });
  ok(r2.j.log.length === 2 && r2.j.log[0].id === uid(3) && r2.j.log[1].id === uid(2), 'before=<上一頁最後一筆 id> 翻頁', r2.j.log.map(x => x.id));
  const r3 = await send('/api/botadmin/log?bot=sekai&limit=2&before=' + (T - 30), { user: 'u-own' });
  ok(r3.status === 200 && r3.j.log.map(x => x.id).join() === [uid(2), uid(1)].join(), '前端現在送的 before=<at 秒> 也接受（at 早於它的列）', r3.j.log.map(x => x.id));
  const r4 = await send('/api/botadmin/log?before=abc', { user: 'u-own' });
  ok(r4.status === 400, 'before 格式不對 → 400', r4.j);

  r = await send('/api/botadmin/log?bot=sekai&gid=' + G1, { user: 'u-adm' });
  ok(r.status === 200 && r.s.length === 1 && r.s[0].op === 'check' && r.s[0].b.gid === G1 && r.s[0].verified, '群管看紀錄：每次都先問機器人 op check', r.s[0] && r.s[0].b);
  ok(r.j.log.length === 3 && r.j.log.every(x => x.gid === G1 && !('ip' in x) && !('user_id' in x)) && r.j.log.find(x => x.action === 'block').reason === null,
    '群管：嚴格 gid、沒有 ip／站上 id、block 理由清空、presence 列不出現', r.j.log);
  r = await send('/api/botadmin/log?bot=sekai', { user: 'u-adm' });
  ok(r.status === 400 && r.s.length === 0, '群管沒給 gid → 400', r.j);
  r = await send('/api/botadmin/log', { user: 'u-adm' });
  ok(r.status === 400, '群管沒給 bot、gid → 400', r.j);
  r = await send('/api/botadmin/log?bot=sekai&gid=' + G1, { user: 'u-str' });
  ok(r.status === 403 && r.j.error === 'not_guild_admin' && !r.j.log, '路人 → 403 not_guild_admin，不給紀錄', r.j);
  r = await send('/api/botadmin/log?bot=sekai&gid=' + G1, { user: 'u-nodc' });
  ok(r.status === 403 && r.j.error === 'need_discord', '沒綁 Discord → need_discord', r.j);
  r = await send('/api/botadmin/log?bot=caigen&gid=' + QQG, { user: 'u-adm' });
  ok(r.status === 200 && r.c[0].path === '/api/car/me' && r.j.log.length === 1 && r.j.log[0].reason === '整理', '菜根群管：/api/car/me 確認 admin 後給該群紀錄', r.j);
  r = await send('/api/botadmin/log?bot=caigen&gid=' + DCG, { user: 'u-adm' });
  ok(r.status === 403 && r.j.error === 'not_guild_admin', '菜根只是成員 → 403', r.j);
  r = await send('/api/botadmin/log?bot=sekai&gid=' + G1, { user: 'u-adm', method: 'POST', body: {} });
  ok(r.status === 405, 'POST log → 405', r.status);
}

/* ===== 11. 例外不外洩、index.js 分派 ===== */
{
  deny = /FROM users/;
  let r = await send('/api/botadmin/me', { user: 'u-own' });
  deny = null;
  ok(r.status === 500 && r.j.error === 'internal' && !/secret-leak|denied/.test(r.text), '內部例外 → 500 internal，不回顯例外訊息', r.text);
  const worker = (await import('../src/index.js')).default;
  r = await send('/api/botadmin/me', { user: 'u-adm', raw: req => worker.fetch(req, ENV, { waitUntil() {}, passThroughOnException() {} }) });
  ok(r.status === 200 && r.j && r.j.bots && r.j.owner === false, 'index.js：/api/botadmin/* 分派到 handleBotAdmin（在 /api/* 之前）', [r.status, r.text.slice(0, 200)]);
}

ok(netOther.length === 0, '沒有任何意外的對外連線', netOther);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
