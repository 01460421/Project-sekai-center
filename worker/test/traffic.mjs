// 累積流量：worker/src/traffic.js 從 Cloudflare GraphQL Analytics 加總網域每日總請求數（假的 fetch，不連網）
import { DatabaseSync } from 'node:sqlite';
import { cfSync } from '../src/traffic.js';
import { handleTelemetry, stateGet, _resetTotal } from '../src/telemetry.js';

let fail = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) { fail++; if (x !== undefined) console.log('     ', JSON.stringify(x)); } };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const DAY = 86400e3, ymd = ms => new Date(ms).toISOString().slice(0, 10);

ok((await cfSync({ DB }, async () => { throw new Error('不該連網'); })).skipped, '沒設 CF_ANALYTICS_TOKEN 就略過');

const NOW = Date.parse('2026-12-17T08:00:00Z');
const OLDEST = '2026-09-18';   // 假裝免費方案只查得到這天以後
const calls = [];
const fake = async (u, o) => {
  calls.push(u);
  if (o.headers.Authorization !== 'Bearer tok') return new Response('', { status: 403 });
  if (u.includes('/zones?name=')) return Response.json({ result: [{ id: 'zone123' }] });
  const v = JSON.parse(o.body).variables;
  if (v.z !== 'zone123') return Response.json({ errors: [{ message: 'bad zone' }] });
  if (v.a < OLDEST) return Response.json({ errors: [{ message: 'cannot request data older than 90 days' }] });
  const rows = [];
  for (let d = Date.parse(v.a + 'T00:00:00Z'); d <= Date.parse(v.b + 'T00:00:00Z'); d += DAY) if (ymd(d) >= '2026-11-01') rows.push({ dimensions: { date: ymd(d) }, sum: { requests: 1000, pageViews: 100 } });
  return Response.json({ data: { viewer: { zones: [{ httpRequests1dGroups: rows }] } } });
};
const env = { DB, CF_ANALYTICS_TOKEN: 'tok' };
let r = await cfSync(env, fake, NOW), n = 0;
ok(r.behind && JSON.parse(calls[1] ? '{}' : '{}') && calls[0].includes('/zones?name=project-sekai-center.com'), '第一次先查 zone id，從一年前開始');
while (r.behind && n++ < 40) r = await cfSync(env, fake, NOW);
const st = JSON.parse((await stateGet(DB, 'cf:sync')).val);
// 11/01～12/16（昨天）共 46 天
ok(!r.behind && st.next === '2026-12-17' && st.total === 46 * 1000 && st.pv === 46 * 100 && st.since === '2026-11-01', '太早的區間跳過，補到昨天、總請求與頁面瀏覽、起算日', st);
ok((await stateGet(DB, 'cf:zone')).val === 'zone123' && calls.filter(u => u.includes('/zones?')).length === 1, 'zone id 只查一次就記住');
const before = calls.length; r = await cfSync(env, fake, NOW);
ok(calls.length === before && r.days === 0, '同一天補完不再查');
r = await cfSync(env, fake, NOW + DAY);
ok(r.days === 1 && JSON.parse((await stateGet(DB, 'cf:sync')).val).total === 47000, '隔天只補新的一天');
let threw = ''; try { await cfSync({ DB, CF_ANALYTICS_TOKEN: 'bad' }, fake, NOW + 2 * DAY); } catch (e) { threw = e.message; }
ok(/cf_auth_403/.test(threw), '權杖錯誤丟出來，不推進度');
r = await cfSync(env, async () => new Response('', { status: 503 }), NOW + 3 * DAY);
ok(r.days === 0 && r.behind && JSON.parse((await stateGet(DB, 'cf:sync')).val).next === '2026-12-18', '暫時錯誤：這輪停，下次同一段再試');

_resetTotal();
const q = new Request('https://games.test/t/total');
const tj = await (await handleTelemetry(q, { DB, SESSION_SECRET: 's', TRAFFIC_BASE: '0' }, new URL(q.url))).json();
ok(tj.traffic && tj.traffic.requests === 47000 && tj.traffic.since === '2026-11-01', '/t/total 帶累積流量（只有 Cloudflare）', tj);
// 另一個來源記得比較久 → 用它；比較短 → 還是用 Cloudflare
const { stateSet } = await import('../src/telemetry.js');
await stateSet(DB, 'vc:sync', JSON.stringify({ next: '2026-12-16', total: 99999, since: '2026-01-05' }));
_resetTotal();
let t2 = await (await handleTelemetry(new Request('https://games.test/t/total'), { DB, SESSION_SECRET: 's', TRAFFIC_BASE: '0' }, new URL('https://games.test/t/total'))).json();
ok(t2.traffic.requests === 99999, '兩個都有：用數字比較大的那個', t2);
await stateSet(DB, 'vc:sync', JSON.stringify({ next: '2026-12-16', total: 100, since: '2025-12-20' }));
_resetTotal();
t2 = await (await handleTelemetry(new Request('https://games.test/t/total'), { DB, SESSION_SECRET: 's', TRAFFIC_BASE: '0' }, new URL('https://games.test/t/total'))).json();
ok(t2.traffic.requests === 47000, '另一個比較少：還是用 Cloudflare', t2);

// 不設權杖的估算：起始值＋之後的頁面瀏覽 × 每次瀏覽的請求數；比權杖來源大時用它
_resetTotal();
sq.exec("CREATE TABLE IF NOT EXISTS tele_raw (t INTEGER, day TEXT, k TEXT, page TEXT DEFAULT '', dev TEXT, ref TEXT, lang TEXT, srv TEXT, vh TEXT, msg TEXT, ver TEXT, ua TEXT, val REAL)");
sq.exec("INSERT INTO tele_raw (t, day, k, page) VALUES (1, '2026-12-16', 'pv', 'a'), (2, '2026-12-17', 'pv', 'b'), (3, '2026-12-18', 'pv', 'c')");
const t3 = await (await handleTelemetry(new Request('https://games.test/t/total'), { DB, SESSION_SECRET: 's', TRAFFIC_BASE: '1000000' }, new URL('https://games.test/t/total'))).json();
ok(t3.traffic.requests === 1000000 + 2 * 26 && t3.traffic.since === '2025-12-18', '估算：起始值＋起算日之後的瀏覽 × 26，數字最大的那個', t3);
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
