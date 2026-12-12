/* 錯誤週報（/tele/weekly，teleweekly.js）與瀏覽器類別（telemetry.js 的 uaClass、ua 欄）的回歸測試。
   D1 用 node:sqlite 模擬。用法：node worker/test/teleweekly.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { handleTelemetry, ensureTeleSchema, _resetTeleSchema, _resetRate, uaClass, dayKey } from '../src/telemetry.js';
import { normMsg, sigId, aggregate, weeklyReport, handleTeleWeekly } from '../src/teleweekly.js';

let fail = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra === undefined ? '' : extra).slice(0, 400))); if (!cond) fail++; };

/* ---------- 假 D1 ---------- */
const HERE = dirname(fileURLToPath(import.meta.url));
const SQL_DIR = join(HERE, '..', 'sql');
const mkDB = (sq) => {
  const norm = a => a.map(v => (v === undefined ? null : v));
  const mkStmt = (sql, args = []) => ({
    bind: (...a) => mkStmt(sql, a),
    first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
    all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
    run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
    _exec: () => sq.prepare(sql).run(...norm(args)),
  });
  return { prepare: sql => mkStmt(sql), batch: async sts => { sq.exec('BEGIN'); try { const r = sts.map(s => s._exec()); sq.exec('COMMIT'); return r; } catch (e) { sq.exec('ROLLBACK'); throw e; } } };
};
const SITE = 'https://project-sekai-center.com';
const W = 'https://games.test';
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
  iphoneLine: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/13.20.0',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.6723.58 Mobile Safari/537.36',
  androidWv: 'Mozilla/5.0 (Linux; Android 13; SM-S911B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macApp: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 SEKAICenterMac/1.2',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  fb: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/440.0]',
};

/* 1. 瀏覽器類別 */
const UC = {
  iphone: 'ios17-safari', iphoneChrome: 'ios16-chrome', iphoneLine: 'ios17-line', android: 'android-chrome130', androidWv: 'android-webview',
  samsung: 'android-samsung25', winChrome: 'win-chrome131', winEdge: 'win-edge131', macSafari: 'mac-safari18', macApp: 'mac-app', firefox: 'linux-firefox133', fb: 'ios17-meta',
};
for (const k of Object.keys(UC)) ok(uaClass(UA[k]) === UC[k], 'uaClass ' + k + ' → ' + UC[k], uaClass(UA[k]));
ok(uaClass('') === '' && uaClass('curl/8.0') === 'other-other' && uaClass('x'.repeat(500)).length <= 24, 'uaClass：空字串、不認得的、長度上限');

/* 2. 舊表（沒有 ua 欄）會自己補欄；重跑不會出錯 */
{
  const old = new DatabaseSync(':memory:');
  old.exec(`CREATE TABLE tele_raw (t INTEGER NOT NULL, day TEXT NOT NULL, k TEXT NOT NULL, page TEXT NOT NULL DEFAULT '',
    dev TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '', srv TEXT NOT NULL DEFAULT '',
    vh TEXT NOT NULL DEFAULT '', msg TEXT NOT NULL DEFAULT '', ver TEXT NOT NULL DEFAULT '')`);
  old.exec("INSERT INTO tele_raw (t, day, k, msg) VALUES (1, '2026-01-01', 'err', 'old row')");
  _resetTeleSchema();
  await ensureTeleSchema(mkDB(old));
  const cols = old.prepare('PRAGMA table_info(tele_raw)').all().map(c => c.name);
  ok(cols.includes('ua') && old.prepare('SELECT ua FROM tele_raw').get().ua === '', '舊表補上 ua 欄，舊列是空字串', cols);
  _resetTeleSchema();
  let threw = null; try { await ensureTeleSchema(mkDB(old)); } catch (e) { threw = e; }
  ok(!threw, '已經有 ua 欄再跑一次不會出錯', threw && threw.message);
}

/* ---------- 正式的假 D1（所有 sql/ 遷移檔都套過） ---------- */
const sq = new DatabaseSync(':memory:');
sq.exec(readFileSync(join(SQL_DIR, 'schema.sql'), 'utf8'));
const stmts = f => readFileSync(join(SQL_DIR, f), 'utf8').replace(/--[^\n]*/g, '').split(/;\s*(?:\n|$)/).map(x => x.trim()).filter(Boolean);
for (const f of readdirSync(SQL_DIR).filter(f => /^\d{3}_.*\.sql$/.test(f)).sort()) {
  for (const st of stmts(f)) { try { sq.exec(st); } catch (e) { if (!/duplicate column|already exists/.test(e.message)) throw e; } }
}
const DB = mkDB(sq);
const env = { DB, SESSION_SECRET: 't-secret', SITE_BASE: SITE };
_resetTeleSchema();

/* 3. /t 收錯誤時記下瀏覽器類別（前端不用多送任何欄位） */
const post = (body, ua) => {
  const req = new Request(W + '/t', { method: 'POST', headers: { 'User-Agent': ua, 'CF-Connecting-IP': '1.2.3.4', Origin: SITE, 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
  return handleTelemetry(req, env, new URL(req.url));
};
await post({ e: [{ k: 'err', m: 'TypeError: boom', p: 'songs', d: 'm' }, { k: 'pv', p: 'songs', d: 'm' }] }, UA.iphone);
const rws = sq.prepare('SELECT k, ua FROM tele_raw ORDER BY rowid').all();
ok(rws.length === 2 && rws.every(r => r.ua === 'ios17-safari'), '/t 寫入的列帶 ua 類別', rws);
await post({ e: [{ k: 'err', m: 'x', ua: 'evil-injected' }] }, UA.winChrome);
ok(sq.prepare("SELECT ua FROM tele_raw WHERE msg='x'").get().ua === 'win-chrome131', '前端送的 ua 欄位被忽略，一律用 User-Agent 推');
sq.exec('DELETE FROM tele_raw');
_resetRate();

/* 4. 訊息正規化 */
const N = [
  ["Uncaught TypeError: Cannot read properties of undefined (reading 'map') @ app.min.js:1:23456", "TypeError: Cannot read properties of undefined (reading 'map') @ app.min.js:N:N"],
  ['api /api/event/live?id=123&x=4：HTTP 500', 'api /api/event/live：HTTP 500'],
  ['api /api/event/live?id=9：HTTP 404', 'api /api/event/live：HTTP 404'],
  ['audio-spur ios n3 123/456 mr', 'audio-spur ios nN N/N mr'],
  ['Failed to fetch dynamically imported module: https://project-sekai-center.com/js/karaoke.js?v=bdc3bea5bb', 'Failed to fetch dynamically imported module: https://project-sekai-center.com/js/karaoke.js'],
  ['load /assets/chunk-3f9a2b1c.js failed', 'load /assets/chunk-*.js failed'],
  ['id 550e8400-e29b-41d4-a716-446655440000 missing', 'id * missing'],
  ['hash c091bc95d9 mismatch', 'hash * mismatch'],
  ['layout-overflow songs +12px w390', 'layout-overflow songs +Npx wN'],
  ['  多個   空白\t ', '多個 空白'],
  ['api /event/live/top100?ev=182：HTTP 502', 'api /event/live/top100：HTTP 502'],
  ['ver 1.2.3 bad', 'ver N bad'],
];
for (const [a, b] of N) ok(normMsg(a) === b, '正規化：' + a.slice(0, 50), normMsg(a));
ok(normMsg('Uncaught (in promise) Error: x') === normMsg('Error: x'), '瀏覽器加的 Uncaught (in promise) 前綴不分組');
ok(normMsg('api /x：HTTP 404') !== normMsg('api /x：HTTP 500'), 'HTTP 狀態碼保留，404 跟 500 分開');
ok(sigId('err', 'a') === sigId('err', 'a') && sigId('err', 'a') !== sigId('dat', 'a'), '分組 id 固定、不同種類不同 id');

/* 5. 彙總（純函式） */
{
  const cur = [
    { t: 100, day: 'd1', k: 'err', page: 'songs', dev: 'm', ua: 'ios17-safari', msg: 'audio-spur ios n3 1/2 mr', ver: 'v1', vh: 'a' },
    { t: 200, day: 'd1', k: 'err', page: 'songs', dev: 'm', ua: 'ios17-safari', msg: 'audio-spur ios n4 5/9 mr', ver: 'v1', vh: 'a' },
    { t: 300, day: 'd2', k: 'err', page: 'event', dev: 'd', ua: 'win-chrome131', msg: 'audio-spur ios n4 5/9 mr', ver: 'v2', vh: 'a' },
    { t: 400, day: 'd2', k: 'err', page: 'songs', dev: 'm', ua: 'ios16-chrome', msg: 'audio-spur ios n7 2/8 mr', ver: 'v2', vh: 'b' },
    { t: 250, day: 'd1', k: 'dat', page: 'rank', dev: 'm', ua: 'android-chrome130', msg: 'api /x?id=1：HTTP 500', ver: 'v1', vh: 'c' },
  ];
  const prev = [{ k: 'dat', msg: 'api /x?id=7：HTTP 500', n: 10, first: 50 }, { k: 'err', msg: 'gone error 12', n: 4, first: 60 }];
  const a = aggregate(cur, prev, 10);
  const g0 = a.groups[0];
  ok(a.groups.length === 2 && a.sigs === 2 && g0.sig === 'audio-spur ios nN N/N mr' && g0.n === 4, '同一個問題的不同數字併成一組', a.groups.map(g => [g.sig, g.n]));
  ok(g0.users === 3, '受影響人次＝不同日＋訪客雜湊（同人隔天算新的一人次）', g0.users);
  ok(g0.dev.m === 3 && g0.dev.d === 1 && g0.ua[0].v === 'ios17-safari' && g0.ua[0].n === 2 && g0.ua.length === 3, '裝置與瀏覽器分布', [g0.dev, g0.ua]);
  ok(g0.pages[0].v === 'songs' && g0.pages[0].n === 3 && g0.vers.length === 2, '頁面與版本分布', [g0.pages, g0.vers]);
  ok(g0.first === 100 && g0.last === 400 && g0.firstSeen === 100, '期間內首次／最後出現', g0);
  ok(g0.samples.length === 3 && new Set(g0.samples).size === 3, '範例 3 則、不重複', g0.samples);
  ok(g0.change === 'new' && g0.prev === 0 && g0.delta === 4, '上一期沒有 → new', g0);
  const g1 = a.groups[1];
  ok(g1.kind === 'dat' && g1.prev === 10 && g1.delta === -9 && g1.change === 'down' && g1.firstSeen === 50, '跟上一期比：10 → 1 是 down，首次出現取上一期的', g1);
  ok(a.goneN === 1 && a.gone[0].sig === 'gone error N' && a.gone[0].prev === 4, '上一期有、這期沒有的列為消失', a.gone);
  ok(aggregate(cur, prev, 1).groups.length === 1, 'top 限制組數');
  const up = aggregate(Array.from({ length: 9 }, (_, i) => ({ t: i, day: 'd', k: 'err', msg: 'e', vh: 'x' + i })), [{ k: 'err', msg: 'e', n: 3, first: 1 }], 5).groups[0];
  ok(up.change === 'up' && up.delta === 6, '3 → 9 是 up', up);
  const flat = aggregate(Array.from({ length: 4 }, (_, i) => ({ t: i, day: 'd', k: 'err', msg: 'e', vh: 'x' })), [{ k: 'err', msg: 'e', n: 3, first: 1 }], 5).groups[0];
  ok(flat.change === 'flat', '3 → 4 是 flat', flat);
}

/* 6. weeklyReport：從 D1 讀，這期與上一期分開，頁面次數算錯誤率 */
const NOW = Date.now(), now = Math.floor(NOW / 1000);
const ins = sq.prepare('INSERT INTO tele_raw (t, day, k, page, dev, ua, msg, ver, vh) VALUES (?,?,?,?,?,?,?,?,?)');
const put = (agoH, k, msg, o = {}) => { const t = now - Math.round(agoH * 3600); ins.run(t, dayKey(t * 1000), k, o.page || 'songs', o.dev || 'm', o.ua || 'ios17-safari', msg, o.ver || 'v1', o.vh || 'h1'); };
for (let i = 0; i < 6; i++) put(1 + i * 10, 'err', `TypeError: x is undefined @ app.min.js:1:${100 + i}`, { vh: 'h' + (i % 3) });
for (let i = 0; i < 2; i++) put(5 + i, 'dat', `api /event/live?id=${i}：HTTP 500`, { page: 'rank', dev: 'd', ua: 'win-chrome131' });
for (let i = 0; i < 3; i++) put(24 * 8 + i, 'dat', `api /event/live?id=${i}：HTTP 500`);       // 上一期
put(24 * 9, 'err', 'old only 1');                                                            // 上一期才有
put(24 * 20, 'err', 'too old 1');                                                            // 兩期都不算
for (let i = 0; i < 100; i++) put(i, 'pv', '', { vh: 'p' + (i % 10) });
for (let i = 0; i < 50; i++) put(24 * 7 + 1 + i, 'pv', '');
const before = sq.prepare('SELECT COUNT(*) AS n FROM tele_raw').get().n;
const rep = await weeklyReport(DB, { days: 7, top: 10, now: NOW });
ok(rep.ok && rep.days === 7 && rep.to === now && rep.from === now - 7 * 86400 && !rep.truncated, '期間與旗標', rep);
ok(rep.totals.n === 8 && rep.totals.js === 6 && rep.totals.dat === 2 && rep.totals.prev === 4 && rep.totals.sigs === 2, '總數：這期 8、上期 4、2 組', rep.totals);
ok(rep.totals.pv === 100 && rep.totals.pvPrev === 50 && rep.totals.rate === 80 && rep.totals.ratePrev === 80, '每千次頁面錯誤數', rep.totals);
ok(rep.groups[0].sig === 'TypeError: x is undefined @ app.min.js:N:N' && rep.groups[0].n === 6 && rep.groups[0].change === 'new', '第一名是 6 次的 TypeError', rep.groups[0]);
const dg = rep.groups[1];
ok(dg.kind === 'dat' && dg.n === 2 && dg.prev === 3 && dg.delta === -1 && dg.dev.d === 2 && dg.ua[0].v === 'win-chrome131', '資料失敗那組：跟上期比 -1、桌機 Chrome', dg);
ok(rep.goneN === 1 && rep.gone[0].sig === 'old only N', '上期才有的列在 gone', rep.gone);
ok(sq.prepare('SELECT COUNT(*) AS n FROM tele_raw').get().n === before, '週報只讀，不動資料');
const r14 = await weeklyReport(DB, { days: 999, top: 999, now: NOW });
ok(r14.days === 30 && r14.top === 50, 'days 上限 30、top 上限 50');

/* 7. 端點與權限 */
const call = (o = {}) => {
  const h = {};
  if (o.origin !== undefined) h.Origin = o.origin;
  if (o.token !== undefined) h['x-weekly-token'] = o.token;
  const req = new Request(W + '/tele/weekly' + (o.qs || '?days=7'), { method: o.method || 'GET', headers: h });
  return handleTeleWeekly(req, o.env || env, new URL(req.url), async () => o.user || null);
};
let r = await call({ origin: SITE });
ok(r.status === 403 && (await r.json()).error === 'not_signed_in', '沒登入、沒金鑰 → 403 not_signed_in');
r = await call({ user: { id: 'u', is_admin: 0 } });
ok(r.status === 403 && (await r.json()).error === 'not_admin', '一般會員 → 403 not_admin');
r = await call({ user: { id: 'a', is_admin: 1 }, origin: SITE });
let j = await r.json();
ok(r.status === 200 && j.ok && j.groups.length === 2, '管理員 → 200 有資料', j);
ok(r.headers.get('access-control-allow-origin') === SITE && r.headers.get('access-control-allow-credentials') === 'true' && r.headers.get('cache-control') === 'no-store', '帶 cookie 用的 CORS 標頭、不快取');
const TOKEN = 'k'.repeat(32);
r = await call({ token: 'whatever-token-value-123456789' });
ok(r.status === 401 && (await r.json()).error === 'token_disabled', 'Worker 沒設金鑰 → 401 token_disabled');
const envT = { ...env, ERROR_WEEKLY_TOKEN: TOKEN };
r = await call({ env: envT, token: TOKEN, qs: '?days=7&top=1' });
j = await r.json();
ok(r.status === 200 && j.groups.length === 1 && j.top === 1, '機器金鑰正確 → 200（不必登入）', j);
r = await call({ env: envT, token: 'k'.repeat(31) + 'x' });
ok(r.status === 401 && (await r.json()).error === 'unauthorized', '金鑰不對 → 401');
r = await call({ env: envT, token: 'k'.repeat(10), user: { id: 'a', is_admin: 1 } });
ok(r.status === 401, '帶了錯的金鑰就算有管理員 cookie 也拒絕（不混用）');
r = await call({ env: { ...env, ERROR_WEEKLY_TOKEN: 'short' }, token: 'short' });
ok(r.status === 401, 'Worker 設的金鑰太短（< 24 字）一律不認');
r = await call({ method: 'POST', user: { id: 'a', is_admin: 1 } });
ok(r.status === 405, 'POST → 405');
r = await call({ method: 'OPTIONS', origin: SITE });
ok(r.status === 204 && r.headers.get('access-control-allow-origin') === SITE, 'OPTIONS preflight');
r = await call({ env: { SITE_BASE: SITE }, user: { id: 'a', is_admin: 1 } });
ok(r.status === 503, '沒綁 D1 → 503');

{ /* 頁面 id、版本戳叫 constructor：計數不能讀到繼承來的函式 */
  const g = aggregate([{ t: 1, day: 'd', k: 'err', msg: 'e', vh: 'a', page: 'constructor', ver: 'toString', dev: 'm', ua: 'x' }], [], 5).groups[0];
  ok(g.pages[0].v === 'constructor' && g.pages[0].n === 1 && g.vers[0].v === 'toString' && g.vers[0].n === 1, '頁面／版本叫 constructor、toString 也數得對', g);
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
