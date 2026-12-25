/* 榜線預測的次序（js/app.js 的 bmCap、borderAnalysis）：後面名次的預測與區間不得高於前一名，第 50 名與 T100 的交界也一樣。
   用法：node tests/border-order.mjs   任何一項失敗就 exit 1。 */
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
let fail = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : '：' + JSON.stringify(x))); if (!c) fail++; };
/* 從原始碼取出方法本體（結尾是兩格縮排的 }） */
const grab = name => { const m = new RegExp('\\n  ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n').exec(src); if (!m) throw new Error('找不到 ' + name); return m[0]; };
const App = new Function('BorderModel', 'return class { BM_RANK_LINES = [1, 2, 3, 10, 20, 30, 40, 50];' + grab('bmCap') + grab('borderAnalysis') + '}')({ dbPrior: () => null });
const W = 1e4;
/* 逐條線的 [現分, 預測, 下緣, 上緣]（萬）；第 1、2 名是台服第 190 期進度 49% 的實際情形 */
const IN = { R1: [18300, 29800, 21000, 39000], R2: [16600, 30700, 20800, 40300], R3: [15000, 26000, 21500, 33000], R10: [9000, 15000, 12000, 19000],
  R50: [4000, 6000, 5000, 8000], T100: [3500, 6600, 5200, 8800], T200: [3000, 5500, 4500, 6900], T300: [2900, 2950, 2920, 9000] };
const run = model => {
  const a = new App();
  Object.assign(a, { SRV: 'tw', _bmParams: {}, state: { borders: 1, live: 1, pdata: { myScore: 2000 * W, mySpeed: 0 } },
    eventClock: () => ({ id: 190, st: 0, en: 2, now: 1, leftH: 90, frac: 0.49 }), bordersOf: () => Object.keys(IN).filter(k => k[0] === 'T').map(k => ({ rank: +k.slice(1), score: IN[k][0] * W })),
    ranksOf: () => Object.keys(IN).filter(k => k[0] === 'R').map(k => ({ rank: +k.slice(1), score: IN[k][0] * W })), bdbRef: () => null, snapList: () => [], bmSeriesTier: () => [], bmSeriesRank: () => [],
    snapSpeed: (id, rk) => ({ speed: rk === 200 ? 9e6 : 1e4, hours: 5 }),   // 沒有模型時走實測時速：T200 故意量得很快
    bmPredict: q => { const v = IN[q.spec]; return model(q.spec) ? { final: v[1] * W, lo: v[2] * W, hi: v[3] * W, method: 'm' } : null; } });
  const B = a.borderAnalysis(); return B.rankRows.concat(B.rows);
};
[['全部用模型', () => true], ['一半退回實測', s => !/R3|T200/.test(s)], ['全部退回實測／線性', () => false]].forEach(([n, model]) => {
  const L = run(model);
  ok(L.length === 8, n + '：8 條線都有', L.length);
  const bad = []; let lo = Infinity, hi = Infinity;
  L.forEach((r, i) => {
    if (i && r.proj > L[i - 1].proj) bad.push(['proj', r.rank]);
    if (r.lo != null) { if (r.lo > lo) bad.push(['lo', r.rank]); lo = r.lo; if (r.lo > r.proj) bad.push(['lo>proj', r.rank]); }
    if (r.hi != null) { if (r.hi > hi) bad.push(['hi', r.rank]); hi = r.hi; if (r.hi < r.proj) bad.push(['hi<proj', r.rank]); }
    if (r.proj < r.score) bad.push(['低於現分', r.rank]);
  });
  ok(!bad.length, n + '：後面名次的預測與區間不高於前面', bad);
});
process.exit(fail ? 1 : 0);
