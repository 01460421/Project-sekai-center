/* 機器人（上游）出狀況時 Worker 回給頁面的錯誤碼要分得清，而且不回顯上游的內容。用法：node worker/test/boterrors.mjs
   三條轉送路都測：個人連結（/car/link，carlink.js）、車隊代理（/car/api，car.js）、設定頁助手（/nekoai，nekoai.js）。
   - 機器人拒絕簽章（JSON 401）→ 502 bot_auth_failed（不是 401：頁面會把 401 當成連結失效／沒登入）；
   - 機器人程式例外（500，error 是 "XxxError: ..."）→ 500 bot_error；缺屬性／缺模組（只上傳一部分檔案）→ bot_files_mismatch；例外原文不回給頁面；
   - 機器人自己寫給人看的中文句子（500／503）→ 原樣轉；
   - 連不上 → 502 bot_unreachable；逾時 → 504 bot_timeout；
   - /nekoai 密鑰沒設 → 503 car_not_configured（不是 500，也不是 401）；
   - 個人連結每分鐘上限：同時送出也擋得住；D1 壞掉時放行（檔頭寫明的設計）；
   - 未捕捉例外的 500：本站來源一律回具體來源的 CORS（帶 cookie 的頁面才讀得到），別站維持萬用字元；
   - 公開的 /ops/status 不帶 D1 的原始錯誤訊息。
   D1 用 node:sqlite 模擬；機器人用假 fetch（不連任何真實網路）。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import worker from '../src/index.js';
import { handleCar } from '../src/car.js';
import { handleCarLink, LINK_RATE } from '../src/carlink.js';
import { handleNekoAi } from '../src/nekoai.js';
import { signToken } from '../src/auth.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };

/* ---------- 假 D1（每句等 1 毫秒：真的 D1 每句都是一次來回，同時送出的請求才會互相穿插） ---------- */
const sq = new DatabaseSync(':memory:');
sq.exec(readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
let dbDown = false, writes = 0;
const tick = async () => { await new Promise(r => setTimeout(r, 1)); if (dbDown) throw new Error('D1_ERROR: boom secret-detail'); };
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a),
  first: async () => { await tick(); return sq.prepare(sql).get(...norm(args)) ?? null; },
  all: async () => { await tick(); return { results: sq.prepare(sql).all(...norm(args)) }; },
  run: async () => { await tick(); if (!/^SELECT/i.test(sql)) writes++; const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => { if (!/^SELECT/i.test(sql)) writes++; return sq.prepare(sql).run(...norm(args)); } });
const DB = { prepare: sql => mk(sql), batch: async sts => { await tick(); return sts.map(s => s._exec()); } };

const SECRET = 'test-secret', SITE = 'https://project-sekai-center.com', W = 'https://games.test';
const T = Math.floor(Date.now() / 1000);
const mint = payload => { const p = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url'); return p + '.' + createHmac('sha256', SECRET).update('carlink.v1.' + p).digest('base64url'); };
const DCG = '900000000000000001';
let seq = 0;
const qq = () => mint({ v: 1, g: 'G1', m: 'M' + (++seq), c: 1, e: T + 3600, n: '測試甲' });   // 每次一個新成員：不會被每分鐘上限影響
const dc = () => mint({ v: 1, g: DCG, m: '9000000000000' + String(10000 + (++seq)), c: 1, e: T + 3600, n: '測試乙', k: 'dc' });
const env = { DB, SESSION_SECRET: 'h-secret', CAIBOT_BRIDGE_SECRET: SECRET, CAIBOT_API_BASE: 'https://bot.test', SITE_BASE: SITE, ANTHROPIC_API_KEY: 'x' };

/* ---------- 假機器人 ---------- */
const J = (o, s) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8' } });
const EXC = "AttributeError: module 'neko_hub' has no attribute 'PIG'";
const BOT = {
  ok: () => J({ ok: true }, 200),
  skew: () => J({ error: 'timestamp_skew' }, 401),
  badsig: () => J({ error: 'bad_signature' }, 401),
  odd401: () => J({ error: '<b>不是代碼</b> secret-detail' }, 401),
  attr: () => J({ error: EXC }, 500),
  imp: () => J({ error: "ModuleNotFoundError: No module named 'neko_rules'" }, 500),
  key: () => J({ error: "KeyError: 'secret-detail'" }, 500),
  zh500: () => J({ error: '這次沒有成功，重新整理頁面再試一次' }, 500),
  zh503: () => J({ error: '主機忙不過來，等一下再試一次' }, 503),
  html401: () => new Response('<html>login secret-detail</html>', { status: 401, headers: { 'content-type': 'text/html' } }),
  down: () => { throw new TypeError('fetch failed secret-detail'); },
  slow: () => { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; },
};
let mode = 'ok', botHits = 0;
globalThis.fetch = async u => {
  if (!String(u).startsWith('https://bot.test/')) throw new Error('unexpected ' + u);
  botHits++;
  return BOT[mode]();
};
const ce = console.error; let logs = [];
console.error = (...a) => { logs.push(a.join(' ')); };

const H = (tok, extra) => Object.assign({ Origin: SITE, 'X-Car-Link': tok, 'cf-connecting-ip': '203.0.113.9' }, extra);
const ROUTES = {
  'link ': () => { const u = new URL(W + '/car/link/state?gid=qqg_G1&car=1'); return handleCarLink(new Request(u, { headers: H(qq()) }), env, u); },
  'proxy': () => { const u = new URL(W + '/car/api/neko?gid=' + DCG); return handleCar(new Request(u, { headers: H(dc()) }), env, u); },
  'neko ': () => { const u = new URL(W + '/nekoai?gid=' + DCG); return handleNekoAi(new Request(u, { headers: H(dc()) }), env, u, async () => null); },
};
const call = async (route, m) => { mode = m; const r = await ROUTES[route](); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) {} return { status: r.status, text, j: j || {} }; };

for (const route of Object.keys(ROUTES)) {
  let r;
  /* 機器人拒絕簽章 */
  r = await call(route, 'skew');
  ok(r.status === 502 && r.j.error === 'bot_auth_failed', route + ' 機器人 401 timestamp_skew → 502 bot_auth_failed', r);
  ok(/管理員/.test(r.j.message || ''), route + ' 　附繁中 message（頁面會直接顯示）', r);
  r = await call(route, 'badsig');
  ok(r.status === 502 && r.j.error === 'bot_auth_failed', route + ' 機器人 401 bad_signature → 502 bot_auth_failed', r);
  r = await call(route, 'odd401');
  ok(r.status === 502 && r.j.error === 'bot_auth_failed' && !/secret-detail|<b>/.test(r.text), route + ' 機器人 401 帶怪內容 → 502，不回顯', r);
  /* 機器人程式例外 */
  r = await call(route, 'attr');
  ok(r.status === 500 && r.j.error === 'bot_files_mismatch', route + ' 機器人 500 AttributeError → bot_files_mismatch', r);
  ok(/重新上傳/.test(r.j.message || '') && !/neko_hub|PIG|AttributeError/.test(r.text), route + ' 　有 message，例外原文不回給頁面', r);
  r = await call(route, 'imp');
  ok(r.status === 500 && r.j.error === 'bot_files_mismatch' && !/neko_rules/.test(r.text), route + ' 機器人 500 ModuleNotFoundError → bot_files_mismatch', r);
  r = await call(route, 'key');
  ok(r.status === 500 && r.j.error === 'bot_error' && !!r.j.message && !/secret-detail|KeyError/.test(r.text), route + ' 機器人 500 其他例外 → bot_error，不回顯', r);
  /* 機器人自己寫給人看的句子不能被蓋掉 */
  r = await call(route, 'zh500');
  ok(r.status === 500 && /這次沒有成功，重新整理頁面再試一次/.test(r.text), route + ' 機器人 500 中文句子 → 原樣轉', r);
  r = await call(route, 'zh503');
  ok(r.status === 503 && /主機忙不過來，等一下再試一次/.test(r.text), route + ' 機器人 503 中文句子 → 原樣轉', r);
  /* 連不上／逾時／通道的錯誤頁，各自不同 */
  r = await call(route, 'down');
  ok(r.status === 502 && r.j.error === 'bot_unreachable' && !/secret-detail/.test(r.text), route + ' 連不上 → 502 bot_unreachable', r);
  r = await call(route, 'slow');
  ok(r.status === 504 && r.j.error === 'bot_timeout', route + ' 逾時 → 504 bot_timeout', r);
  r = await call(route, 'html401');
  ok(r.status === 502 && r.j.error !== 'bot_auth_failed' && !/secret-detail/.test(r.text), route + ' 非 JSON 的 401（通道的頁面）→ 502，不當成簽章問題、不回顯', r);
  r = await call(route, 'ok');
  // 助手那條的假機器人沒有回角色，走到 403 no_access 就代表機器人的正常回應有被讀進去
  ok(route === 'neko ' ? r.status === 403 && r.j.error === 'no_access' : r.status === 200 && r.j.ok === true, route + ' 機器人的正常回應照舊', r);
}
/* 助手那條：error 欄一定是代碼，不是截斷的句子 */
{ const r = await call('neko ', 'zh503');
  ok(r.j.error === 'bot_error' && r.j.message === '主機忙不過來，等一下再試一次', '/nekoai 機器人的句子放 message，error 是固定代碼', r); }
/* 例外原文有進 log（管理員查得到） */
{ logs = []; await call('link ', 'attr'); ok(logs.some(x => x.indexOf('AttributeError') >= 0), '例外原文有寫進 log', logs); }

/* ---------- Worker 自己判的 401 不變 ---------- */
{ mode = 'ok';
  const u = new URL(W + '/car/link/state?gid=qqg_G1&car=1');
  const r = await handleCarLink(new Request(u, { headers: H('x.y') }), env, u);
  ok(r.status === 401 && (await r.json()).error === 'link_bad', '壞掉的連結照舊 401 link_bad'); }

/* ---------- /nekoai：密鑰沒設 ---------- */
{ mode = 'ok';
  const e2 = Object.assign({}, env, { CAIBOT_BRIDGE_SECRET: '' });
  const u = new URL(W + '/nekoai?gid=' + DCG);
  const r = await handleNekoAi(new Request(u, { headers: H(dc()) }), e2, u, async () => null);
  const j = await r.json();
  ok(r.status === 503 && j.error === 'car_not_configured', '/nekoai 密鑰沒設 → 503 car_not_configured', { s: r.status, j }); }

/* ---------- 個人連結每分鐘上限 ---------- */
{ mode = 'ok';
  const one = tok => { const u = new URL(W + '/car/link/state?gid=qqg_G1&car=1'); return handleCarLink(new Request(u, { headers: { Origin: SITE, 'X-Car-Link': tok } }), env, u).then(r => r.status); };
  const count = (a, s) => a.filter(x => x === s).length;
  const N = LINK_RATE.max + 90;
  let tok = qq(); botHits = 0; writes = 0;
  let a = await Promise.all(Array.from({ length: N }, () => one(tok)));
  ok(count(a, 200) === LINK_RATE.max && count(a, 429) === N - LINK_RATE.max, '同時送 ' + N + ' 次：只過 ' + LINK_RATE.max + ' 次，其餘 429', { ok: count(a, 200), limited: count(a, 429) });
  ok(botHits === LINK_RATE.max, '　到機器人的也只有 ' + LINK_RATE.max + ' 次', botHits);
  ok(writes >= N && writes <= N + LINK_RATE.max, '　D1 每個請求一句（數與寫併成一句），清舊資料只偶爾跑', writes);
  tok = qq(); a = [];
  for (let i = 0; i < LINK_RATE.max + 5; i++) a.push(await one(tok));
  ok(count(a, 200) === LINK_RATE.max && a.slice(LINK_RATE.max).every(s => s === 429), '一個接一個送：第 ' + (LINK_RATE.max + 1) + ' 次起 429', a.slice(-6));
  ok((await one(qq())) === 200, '別的成員不受影響');
  /* 視窗外的舊紀錄不算 */
  tok = qq(); await one(tok);
  sq.prepare("UPDATE login_fail SET at = at - 61 WHERE kind = 'clk' AND k = (SELECT k FROM login_fail WHERE kind = 'clk' ORDER BY rowid DESC LIMIT 1)").run();
  a = []; for (let i = 0; i < LINK_RATE.max; i++) a.push(await one(tok));
  ok(a.every(s => s === 200), '一分鐘前的不算在內', count(a, 429));
  tok = qq(); dbDown = true; botHits = 0; a = [];
  for (let i = 0; i < LINK_RATE.max + 5; i++) a.push(await one(tok));
  dbDown = false;
  ok(a.every(s => s === 200) && botHits === LINK_RATE.max + 5, 'D1 壞掉時放行（不把人擋在外面）', count(a, 429)); }

/* ---------- 未捕捉例外的 500 與 /ops/status ---------- */
{ const boom = () => { throw new Error('D1_ERROR: boom secret-detail'); };
  const st = { bind: () => st, first: async () => boom(), all: async () => boom(), run: async () => boom() };
  const env2 = { DB: { prepare: () => st, batch: async () => boom() }, SESSION_SECRET: 'h-secret', SITE_BASE: SITE,
    TRACKER: { idFromName: () => 1, get: () => ({ fetch: async () => boom() }) } };
  const cookie = 'sekai_session=' + await signToken('h-secret', { u: 'u1', v: 0, e: T + 3600 });
  const hit = (m, p, origin) => worker.fetch(new Request(W + p, { method: m, headers: Object.assign({ Cookie: cookie, 'content-type': 'application/json' }, origin ? { Origin: origin } : {}), body: m === 'POST' ? '{}' : undefined }), env2, { waitUntil() {} });
  for (const [m, p] of [['GET', '/lyrics/fix/mine'], ['GET', '/lyrics/fix/review'], ['POST', '/lyrics/fix'], ['GET', '/tele/weekly'], ['GET', '/api/me']]) {
    const r = await hit(m, p, SITE), t = await r.text();
    ok(r.status === 500 && r.headers.get('access-control-allow-origin') === SITE && r.headers.get('access-control-allow-credentials') === 'true',
      m + ' ' + p + ' D1 出錯的 500：本站帶 cookie 讀得到', { s: r.status, acao: r.headers.get('access-control-allow-origin') });
    ok(!/secret-detail|D1_ERROR/.test(t), '　不帶例外訊息', t);
  }
  { const r = await hit('GET', '/lyrics/fix/mine', 'https://evil.example');
    ok(r.status === 500 && r.headers.get('access-control-allow-origin') === '*' && !r.headers.get('access-control-allow-credentials'), '別站來源的 500 維持萬用字元、不給 credentials', r.headers.get('access-control-allow-origin')); }
  { const r = await hit('GET', '/lyrics/fix/mine', null);
    ok(r.status === 500 && r.headers.get('access-control-allow-origin') === '*', '沒帶 Origin 的 500 維持萬用字元'); }
  { const r = await hit('GET', '/ops/status', SITE), t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) {}
    ok(r.status === 200 && !/secret-detail|D1_ERROR|boom/.test(t), '/ops/status 不帶 D1／追蹤器的原始錯誤訊息', t.slice(0, 200));
    ok(j.pipeline && typeof j.pipeline.error === 'string' && Array.isArray(j.pipeline.items) && j.tracker && typeof j.tracker.error === 'string', '　pipeline.error／items 與 tracker.error 欄位還在（狀態頁靠它們）', j);
    ok(/[\u4e00-\u9fff]/.test(j.pipeline.error) && /[\u4e00-\u9fff]/.test(j.tracker.error), '　是固定的中文（頁面會原樣顯示）', j); }
}

console.error = ce;
console.log(fail ? '\n' + fail + ' 項失敗' : '\n全部通過');
process.exit(fail ? 1 : 0);
