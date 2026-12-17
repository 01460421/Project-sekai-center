// 累積流量（Vercel 來源）：worker/src/vercel.js 從帳單明細加總本專案每天的請求數（假的 fetch，不連網）
import { DatabaseSync } from 'node:sqlite';
import { vercelSync, chargeRows, requestsOf } from '../src/vercel.js';
import { stateGet } from '../src/telemetry.js';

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
const P = 'prj_5pZdHsh8W4tYR4tkydWl8nufhHCt', SVC = 'CDN Requests';
const row = (svc, q, pid = P) => ({ ServiceName: svc, ConsumedQuantity: q, Tags: pid ? { ProjectId: pid } : undefined });

ok(chargeRows('{"ServiceName":"a","ConsumedQuantity":3}\n{"ServiceName":"x"}\n').length === 2, 'JSONL 一行一筆');
ok(chargeRows(JSON.stringify([row(SVC, 1)])).length === 1 && chargeRows(JSON.stringify({ data: [row(SVC, 1), row('x', 1)] })).length === 2, 'JSON 陣列與 { data }');
ok(requestsOf([row(SVC, 100), row(SVC, 50, 'prj_other'), row('Fast Data Transfer', 9), row(SVC, 7, null)]) === 107, '只算本專案的請求數');
ok((await vercelSync({ DB }, async () => { throw new Error('不該連網'); })).skipped, '沒設 VERCEL_API_TOKEN 就略過');

const NOW = Date.parse('2026-12-17T08:00:00Z'), calls = [];
const fake = async (u, o) => {
  calls.push(u); const from = new URL(u).searchParams.get('from').slice(0, 10);
  if (o.headers.Authorization !== 'Bearer tok') return new Response('', { status: 401 });
  if (from < '2026-12-01') return new Response('', { status: 200 });
  return new Response([row(SVC, 1000), row(SVC, 5, 'prj_other')].map(x => JSON.stringify(x)).join('\n'), { status: 200 });
};
const env = { DB, VERCEL_API_TOKEN: 'tok' };
let r = await vercelSync(env, fake, 20, NOW);
ok(r.days === 20 && r.behind && calls[0].includes('from=2025-12-18T00:00:00.000Z&to=2025-12-19'), '第一次從一年前開始補、一輪 20 天', calls[0]);
for (let i = 0; i < 30 && r.behind; i++) r = await vercelSync(env, fake, 20, NOW);
const st = JSON.parse((await stateGet(DB, 'vc:sync')).val);
ok(!r.behind && st.next === '2026-12-16' && st.total === 15000 && st.since === '2026-12-01', '補到前天、起算日是第一天有流量', st);
const before = calls.length; r = await vercelSync(env, fake, 20, NOW);
ok(calls.length === before && r.days === 0, '補完之後同一天不再重查');
r = await vercelSync(env, fake, 20, NOW + 86400e3);
ok(r.days === 1 && JSON.parse((await stateGet(DB, 'vc:sync')).val).total === 16000, '隔天只補新的一天');
let threw = ''; try { await vercelSync({ DB, VERCEL_API_TOKEN: 'bad' }, fake, 20, NOW + 2 * 86400e3); } catch (e) { threw = e.message; }
ok(/vercel_auth_401/.test(threw), '權杖錯誤丟出來，不推進度');
r = await vercelSync(env, async () => new Response('', { status: 429 }), 20, NOW + 3 * 86400e3);
ok(r.days === 0 && JSON.parse((await stateGet(DB, 'vc:sync')).val).next === '2026-12-17', '被限流：這輪停，下次從同一天接著補');
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
