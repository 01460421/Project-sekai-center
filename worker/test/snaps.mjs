/* GameTracker 的榜線快照（每 5 分鐘一筆）與 /snaps 端點的回歸測試。
   Durable Object 的 SQL 用 node:sqlite 模擬，HiSekai／Haruki 用假 fetch。
   用法：node worker/test/snaps.mjs   任何一項失敗就 exit 1。 */
import { DatabaseSync } from 'node:sqlite';
import { GameTracker } from '../src/index.js';

let fail = 0;
const ok = (cond, name) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };

/* ---- 假 Durable Object storage ---- */
const db = new DatabaseSync(':memory:');
const sql = {
  exec(q, ...args) {
    if (!args.length && /;\s*\S/.test(q.trim().replace(/;\s*$/, ''))) { db.exec(q); return []; }   // 建表那種多句
    const st = db.prepare(q);
    if (/^\s*(SELECT|WITH)\b/i.test(q)) return st.all(...args);
    st.run(...args);
    return [];
  },
};
const storage = { sql, getAlarm: async () => null, setAlarm: async () => {}, deleteAlarm: async () => {} };
const tr = new GameTracker({ storage }, {});

/* ---- 假上游 ---- */
let borderUp = true, calls = 0;
const BORDER = {
  name: '測試活動', start_at: '2026-10-20T06:00:00Z', aggregate_at: '2026-10-28T12:00:00Z',
  player_border_rankings: [{ rank: 100, score: 9000000 }, { rank: 1000, score: 3000000 }, { rank: 500, score: null }],
  world_link_border_rankings: [{ chapter: 1, character: 21, start_at: 'a', aggregate_at: 'b', player_border_rankings: [{ rank: 100, score: 500000 }] }],
};
globalThis.fetch = async (u) => {
  calls++;
  if (borderUp && String(u).includes('/event/live/border')) return new Response(JSON.stringify(BORDER), { status: 200 });
  return new Response('down', { status: 503 });
};
const top = n => ({ player_top_100_rankings: Array.from({ length: n }, (_, i) => ({ rank: i + 1, score: 20000000 - i * 1000, userId: 'u' + (i + 1) })) });
const ev = { id: 200, name: '測試活動' };
const T0 = Date.UTC(2026, 9, 25, 0, 0, 0);
const get = async (path) => (await tr.fetch(new Request('https://do' + path))).json();

/* 1. 第一筆：段位、前百（照名次排序、帶 ID）、WL 章節 */
await tr.snapshot(ev, top(100), T0);
let d = await get('/snaps?ev=200');
ok(d.snaps.length === 1, '第一筆寫入');
ok(JSON.stringify(d.snaps[0][1]) === JSON.stringify([[100, 9000000], [1000, 3000000], [500, null]]), '段位 [名次, 分數]，沒分數的留 null');
ok(d.snaps[0][2].length === 100 && d.snaps[0][2][0][0] === 20000000 && d.snaps[0][2][0][1] === 'u1', '前百帶分數與玩家 ID');
ok(d.snaps[0][3].length === 1 && d.snaps[0][3][0][0] === 1 && d.snaps[0][3][0][4][0][1] === 500000, 'WL 章節的段位');
ok(d.meta && d.meta.name === '測試活動' && d.meta.aggregateAt === '2026-10-28T12:00:00Z', 'snapMeta 記活動名稱與結算時間');

/* 2. 5 分鐘內再呼叫：不抓也不寫 */
const before = calls;
await tr.snapshot(ev, top(100), T0 + 60_000);
d = await get('/snaps?ev=200');
ok(d.snaps.length === 1 && calls === before, '5 分鐘內不重複取樣');

/* 3. 段位端點與 Haruki 都掛掉：用前百第 100 名當 T100 */
borderUp = false;
await tr.snapshot(ev, top(100), T0 + 5 * 60_000);
d = await get('/snaps?ev=200');
ok(d.snaps.length === 2 && JSON.stringify(d.snaps[1][1]) === JSON.stringify([[100, 20000000 - 99 * 1000]]), '段位抓不到時用第 100 名當 T100');
ok(d.snaps[1][3].length === 0, '沒有 WL 資料時是空陣列');

/* 4. lite=1 不帶玩家 ID；since 只回之後的 */
d = await get('/snaps?ev=200&lite=1');
ok(typeof d.snaps[0][2][0] === 'number', 'lite=1 的前百只有分數');
d = await get('/snaps?ev=200&since=' + Math.floor(T0 / 1000));
ok(d.snaps.length === 1 && d.snaps[0][0] === Math.floor(T0 / 1000) + 300, 'since 之後的才回');

/* 5. 前百也沒有：什麼都不寫 */
await tr.snapshot(ev, { player_top_100_rankings: [] }, T0 + 10 * 60_000);
d = await get('/snaps?ev=200');
ok(d.snaps.length === 2, '段位與前百都沒有就不寫');

/* 6. 超過 45 天的舊快照會被清掉；別期的不會混進來 */
borderUp = true;
await tr.snapshot({ id: 201, name: '下一期' }, top(10), T0 + 46 * 86400_000);
ok((await get('/snaps?ev=200')).snaps.length === 0, '45 天前的快照被清掉');
d = await get('/snaps?ev=201');
ok(d.snaps.length === 1 && d.snaps[0][2].length === 10, '各期分開存');

/* 7. CORS 與快取標頭（網站跨網域讀） */
const r = await tr.fetch(new Request('https://do/snaps?ev=201&lite=1'));
ok(r.headers.get('access-control-allow-origin') != null && /max-age=60/.test(r.headers.get('cache-control') || ''), 'CORS 與 60 秒快取');

/* 8. 換期瞬間的過期資料（2026-10-31 台服 #184：開跑第 1 秒 API 已是新期數，前百卻是上一期的 1.5 億） */
// 8a. 寫入時：比新快照第 1 名還高的舊快照被刪掉
await tr.snapshot({ id: 300, name: '換期' }, top(100), T0 + 50 * 86400_000);           // 第 1 名 2000 萬（上一期的）
const fresh = { player_top_100_rankings: Array.from({ length: 100 }, (_, i) => ({ rank: i + 1, score: 300000 - i * 1000, userId: 'u' + (i + 1) })) };
await tr.snapshot({ id: 300, name: '換期' }, fresh, T0 + 50 * 86400_000 + 5 * 60_000);
d = await get('/snaps?ev=300');
ok(d.snaps.length === 1 && d.snaps[0][2][0][0] === 300000, '換期瞬間的過期快照（第 1 名比之後高）寫入下一筆時被刪掉');
// 8b. 讀取時：還沒刪到的過期快照也不回
sql.exec('INSERT INTO snaps (ev, ts, rows, tops, wl) VALUES (?, ?, ?, ?, ?)', 301, 1000, '[[100,9000000]]', '[[152501206,"x"]]', null);
sql.exec('INSERT INTO snaps (ev, ts, rows, tops, wl) VALUES (?, ?, ?, ?, ?)', 301, 1300, '[[100,27500]]', '[[348750,"y"]]', null);
d = await get('/snaps?ev=301');
ok(d.snaps.length === 1 && d.snaps[0][2][0][0] === 348750, '/snaps 不回第 1 名比之後還高的舊快照');
// 8c. /games 不回負的局（舊版拿過期分數當基準記下的 -1310 萬）
sql.exec('INSERT INTO users (ev, uidx, uid, name) VALUES (?, ?, ?, ?)', 301, 0, '7151722833545239298', 'a');
sql.exec('INSERT INTO games (ev, uidx, t, delta, rank) VALUES (?, ?, ?, ?, ?)', 301, 0, 15, -13100363, 1);
sql.exec('INSERT INTO games (ev, uidx, t, delta, rank) VALUES (?, ?, ?, ?, ?)', 301, 0, 30, 26550, 1);
d = await get('/games?ev=301&uid=7151722833545239298');
ok(d.games.length === 1 && d.games[0][2] === 26550, '/games 不回負的局');

// 8d. 追蹤器：開跑沒多久第 1 名就上億 → 整輪略過；之後分數變少不算一局
const tr2 = new GameTracker({ storage }, {});
let live = null;
globalThis.fetch = async (u) => (String(u).includes('/event/live/top100') && live
  ? new Response(JSON.stringify(live), { status: 200 }) : new Response('down', { status: 503 }));
const mk = (id, scores) => ({ id, name: '新期', start_at: new Date(Date.now() - 1000).toISOString(), aggregate_at: new Date(Date.now() + 86400_000).toISOString(),
  player_top_100_rankings: scores.map((v, i) => ({ rank: i + 1, score: v, name: 'p' + i, last_player_info: { profile: { id: String(7000000000000000000n + BigInt(i)) } } })) });
live = mk(400, [152501206, 141401206]);
await tr2.alarm();
ok(tr2.get('stale') && tr2.get('stale').top1 === 152501206 && (tr2.get('event') || {}).id !== 400, '開跑第 1 秒第 1 名 1.5 億：當過期資料略過，不換期、不當基準');
live = mk(400, [26550, 21150]); await tr2.alarm();
live = mk(400, [52000, 21150]); await tr2.alarm();
live = mk(400, [51000, 40000]); await tr2.alarm();     // 第 1 位變少（不該發生）→ 不算一局
const g4 = [...sql.exec('SELECT uidx, delta FROM games WHERE ev = 400 ORDER BY t, uidx')].map(r => r.delta);
ok(JSON.stringify(g4) === JSON.stringify([25450, 18850]), '基準從新期開始；分數變少不算一局（只記 +25450、+18850）');

/* 9. 逐局追蹤的防呆：換來源重設基準、uid 一律字串、沒分數的列不當基準、本輪拋錯不往外丟 */
// 9a. HiSekai 掛掉改吃 Haruki 備援（這裡用 Moesekai 那一路）：基準重來，較舊的備援資料不會讓同一局被記兩次
const sqlOf = ev => [...sql.exec('SELECT delta FROM games WHERE ev = ? ORDER BY t, uidx', ev)].map(r => r.delta);
const START = Date.now() - 3600_000;
const EVM = [{ id: 500, name: '換來源', eventType: 'marathon', startAt: START, aggregateAt: START + 86400_000, closedAt: START + 90000_000 }];
let hs = null, exm = null;
globalThis.fetch = async (u) => {
  u = String(u);
  if (u.includes('api.hisekai.org')) return hs ? new Response(JSON.stringify(hs), { status: 200 }) : new Response('down', { status: 503 });
  if (u.endsWith('/events.json')) return new Response(JSON.stringify(EVM), { status: 200 });
  if (u.includes('/tw/latest') && exm) return new Response(JSON.stringify(exm), { status: 200 });
  return new Response('down', { status: 503 });
};
const hsOf = scores => ({ id: 500, name: '換來源', start_at: new Date(START).toISOString(), aggregate_at: new Date(START + 86400_000).toISOString(),
  player_top_100_rankings: scores.map((v, i) => ({ rank: i + 1, score: v, name: 'p' + i, last_player_info: { profile: { id: String(7100000000000000000n + BigInt(i)) } } })) });
const exmOf = scores => ({ event_id: 500, rankings: scores.map((v, i) => ({ rank: i + 1, score: v, name: 'p' + i, userId: String(7100000000000000000n + BigInt(i)) })) });
const tr3 = new GameTracker({ storage }, {});
hs = hsOf([100000, 90000]); await tr3.alarm();                 // 基準
hs = hsOf([130000, 90000]); await tr3.alarm();                 // +30000
hs = null; exm = exmOf([100000, 90000]); await tr3.alarm();    // 備援的資料比較舊：換來源，只重設基準
ok(tr3.get('src') === 'haruki' && tr3.get('srcKey') === 'haruki:exmeaning', '備援來源記到是哪一家');
hs = hsOf([130000, 90000]); exm = null; await tr3.alarm();     // 切回來：同一局不能再記一次
ok(JSON.stringify(sqlOf(500)) === JSON.stringify([30000]), '來源來回切換不會把同一局記兩次');
hs = hsOf([130000, 120000]); await tr3.alarm();
ok(JSON.stringify(sqlOf(500)) === JSON.stringify([30000, 30000]), '來源穩定後照常記局');
// 9b. 不到 16 位的 ID（JSON 裡是數字）：users 不會每輪多一列；沒分數的列不當基準
const short = scores => { const d = hsOf(scores); d.id = 501; d.player_top_100_rankings.forEach((r, i) => { r.last_player_info.profile.id = 123456789012345 + i; }); return d; };
hs = short([1000, null]); await tr3.alarm();
hs = short([1500, 800]); await tr3.alarm();
hs = short([1500, 900]); await tr3.alarm();
ok([...sql.exec('SELECT COUNT(*) AS n FROM users WHERE ev = 501')][0].n === 2, '數字 uid 不會每輪重複建 users');
ok(JSON.stringify(sqlOf(501)) === JSON.stringify([500, 100]), '分數是 null 的那一輪不當基準（不會把整個分數記成一局）');
// 9c. 上游形狀不對：alarm 不往外拋（拋了會改走指數退避），錯誤記在 lastError
hs = { ...hsOf([1]), id: 501, player_top_100_rankings: { nope: 1 } };
let threw = false; try { await tr3.alarm(); } catch (e) { threw = true; }
ok(!threw && tr3.get('lastError') && Date.now() - tr3.get('lastError').at < 5000, '本輪出錯不往外拋，記在 lastError');
hs = [1, 2, 3]; threw = false; try { await tr3.alarm(); } catch (e) { threw = true; }
ok(!threw && tr3.get('fails') >= 1, 'HiSekai 回的不是物件：當成失敗（換備援），不當成資料');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
