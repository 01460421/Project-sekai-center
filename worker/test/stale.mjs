/* 排名代理「最後一份好資料」（stale.js）的回歸測試。用法：node worker/test/stale.mjs   任何一項失敗就 exit 1。 */
import { goodBody, withStale, staleSave, staleLoad, STALE_TTL } from '../src/stale.js';

let fail = 0;
const ok = (cond, name, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + JSON.stringify(extra === undefined ? '' : extra).slice(0, 300))); if (!cond) fail++; };

/* 假的邊緣快取：照 Cache API 的 put／match */
const mkCache = () => { const m = new Map(); return {
  put: async (req, res) => { m.set(req.url, { body: await res.text(), headers: res.headers }); },
  match: async req => { const e = m.get(req.url); return e ? new Response(e.body, { headers: e.headers }) : undefined; },
  size: () => m.size,
}; };

/* 1. 什麼算好資料 */
ok(goodBody('{"id":180,"player_top_100_rankings":[]}'), '排名物件算好資料');
ok(goodBody('[{"id":1}]'), '陣列算好資料');
ok(!goodBody('<html>502 Bad Gateway</html>'), 'HTML 錯誤頁不算');
ok(!goodBody(''), '空回應不算');
ok(!goodBody('{"error":"rate limited"}'), '{error} 不算');
ok(goodBody('{"error":null,"id":180,"rankings":[]}'), '有 error 欄位但也有排名的照算');

/* 2. _stale_at 接在最前面，不碰大數字 */
const big = '{"id":180,"player_top_100_rankings":[{"rank":1,"userId":1234567890123456789}]}';
const st = withStale(big, 1700000000000);
ok(st.startsWith('{"_stale_at":1700000000000,"id":180'), '物件最前面加 _stale_at', st.slice(0, 60));
ok(st.includes('1234567890123456789'), '19 位數 userId 原字串保留（沒過 Number）');
ok(withStale('{}', 5) === '{"_stale_at":5}', '空物件不多逗號', withStale('{}', 5));
ok(withStale('  {"a":1}', 5) === '  {"_stale_at":5,"a":1}', '前面有空白也行');
ok(withStale('[1,2]', 5) === '[1,2]', '陣列原樣');

/* 3. 存、讀 */
const cache = mkCache();
const url = new URL('https://games.example/proxy/hisekai/event/live/top100');
ok(await staleSave(cache, url, big, 1700000000000) === true && cache.size() === 1, '好資料存起來');
ok(await staleSave(cache, url, '<html>oops</html>') === false, '壞資料不存、不蓋掉舊的');
const got = await staleLoad(cache, url);
ok(got && got.at === 1700000000000 && got.text.startsWith('{"_stale_at":1700000000000,'), '讀回來帶存下的時間', got);
ok(await staleLoad(cache, new URL('https://games.example/proxy/hisekai/event/live/border')) === null, '沒存過的路徑回 null');
ok(await staleLoad(null, url) === null && await staleSave(null, url, big) === false, '沒有快取（本機）時安靜略過');
ok(STALE_TTL === 172800, '最多留 2 天');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
