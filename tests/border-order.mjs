/* 榜線預測的次序（js/app.js 的 bmCap、borderAnalysis）：後面名次的預測與區間不得高於前一名，第 50 名與 T100 的交界也一樣。
   走勢圖接到預測終線（mkChart 的 span／fc）與近 3 小時平均時速（bdSpeed）也在這裡驗。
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

/* 走勢圖：開跑 0h、結算 100h，畫布 640×170（左右各留 8）→ 第 t 小時在 8 + 624 × t / 100 */
const H = 3600000;
const Chart = new Function('return class {' + grab('mkChart') + grab('bdSpeed') + '}')();
const ch = () => Object.assign(new Chart(), { n: String, short: String, anaRng: (a, b) => a + '~' + b });
const snaps = [[1 * H, 100], [30 * H, 3000], [49 * H, 4900]], span = [0, 100 * H, 50 * H];
const nums = d => d.match(/-?[\d.]+/g).map(Number);
{
  const a = ch(), c = a.mkChart(snaps, { key: 'k', span, fc: { score: 5000, at: 50 * H, proj: 11000, lo: 9000, hi: 14000 } });
  const [x0, y0, x1, y1] = nums(c.fcLine), L = nums(c.line), f = nums(c.fan);
  ok(c.fcOn && c.fanOn && c.nowOn && c.nowP === '50.0%' && nums(c.nowX)[0] === 320, '進行中：現在在橫軸 50%', [c.nowP, c.nowX]);
  ok(x0 === 320 && x1 === 632 && y1 < y0, '虛線從現在（320）連到結算（632）', c.fcLine);
  ok(L[0] === 14.2 && L[L.length - 2] === x0 && L[L.length - 1] === y0, '實線從第 1 小時起、尾端與虛線起點相同', c.line);
  ok(f[0] === x0 && f[2] === 632 && f[4] === 632 && f[3] < y1 && y1 < f[5] && f[3] >= 10, '扇形上緣、預測、下緣由高到低，沒有超出圖框', f);
  ok(c.n === 3 && c.fcV === '11000' && c.fcRng === '9000~14000', '筆數只算快照；終線與區間文字', [c.n, c.fcV, c.fcRng]);
  ok(a._charts.k.pts.length === 5 && a._charts.k.pts[4].t === 100 * H, '拖曳可讀到結算時的預測', a._charts.k.pts.length);
}
{
  const c = ch().mkChart(snaps, { span, fc: { score: 5000, at: 50 * H, proj: 11000, lo: null, hi: null } });
  ok(c.fcOn && !c.fanOn && !c.fan && !c.fcRng, '沒有區間（實測／線性外推）：只有虛線');
  const d = ch().mkChart(snaps, { span, fc: { score: 4800, at: 50 * H, proj: 4850, lo: 4700, hi: 5200 } }), q = nums(d.fcLine), f = nums(d.fan);
  ok(q[3] === q[1] && f[5] === q[1], '現分比最後快照低：虛線與下緣不往下掉', [q, f]);
  const st = ch().mkChart(snaps, { span, fc: { score: 6000, at: 40 * H, proj: 11000 } });
  ok(nums(st.fcLine)[0] === 313.8, '來源暫停更新：虛線從最後一筆快照（49 小時）起', st.fcLine);
}
[['沒有預測', undefined, 50], ['預測不是數字', { score: 5000, proj: NaN }, 50], ['已結算', { score: 5000, proj: 11000, lo: 9000, hi: 14000 }, 100]].forEach(([n, fc, now]) => {
  const c = ch().mkChart(snaps, { span: [0, 100 * H, now * H], fc });
  ok(!c.fcOn && !c.fanOn && !c.fcLine && !c.fan && c.nowOn === (now < 100) && nums(c.line)[4] === 313.8, n + '：不畫虛線與扇形，橫軸仍到結算', c);
});
{ const c = ch().mkChart(snaps.concat([[101 * H, 9000], [150 * H, 9100]]), { span: [0, 100 * H, 150 * H] }), L = nums(c.line);
  ok(c.n === 4 && L[L.length - 2] === 632 && c.last === '9100', '結算後還在記的快照：橫軸停在結算，分數用最後一筆', [c.n, L]); }
ok(nums(ch().mkChart(snaps, {}).line)[4] === 632 && ch().mkChart(snaps, {}).nowOn === false, '沒給 span 的圖照舊畫滿');

/* 近 3 小時平均：每 30 分鐘一筆、每小時 3.2 萬 */
{
  const mk = l => Object.assign(new Chart(), { snapList: () => l }), row = (h, v) => [h * H, [[1000, v]]];
  const L = Array.from({ length: 21 }, (_, i) => row(i / 2, 32000 * i / 2 + (i < 14 ? 0 : 1e5)));   // 第 7 小時跳 10 萬
  ok(mk(L).bdSpeed(1, 1000, 100 * H, 10 * H) === 32000, '第 7～10 小時：3.2 萬/h', mk(L).bdSpeed(1, 1000, 100 * H, 10 * H));
  ok(mk(L).bdSpeed(1, 5000, 100 * H, 10 * H) === null, '沒有這一段：不顯示');
  ok(mk(L).bdSpeed(1, 1000, 10 * H, 10 * H) === null, '已結算：不顯示');
  ok(mk(L).bdSpeed(1, 1000, 100 * H, 12.1 * H) === null, '最後一筆是 2 小時前：不顯示');
  ok(mk(L.slice(-3)).bdSpeed(1, 1000, 100 * H, 10 * H) === null, '跨距只有 1 小時：不顯示');
  ok(mk([row(0, 0), row(10, 32e4)]).bdSpeed(1, 1000, 100 * H, 10 * H) === null, '中間缺 10 小時：不顯示');
  ok(mk(L.concat([[10.1 * H, [[100, 9]]]])).bdSpeed(1, 1000, 100 * H, 10.1 * H) === 32000, '最新一筆只有 T100：T1000 用自己的最後一筆');
  ok(mk([]).bdSpeed(1, 1000, 100 * H, 10 * H) === null, '沒有快照：不顯示');
  const R = Object.assign(mk(L.slice(-1)), { _snapRec: { id: 1, v: L.slice(0, -1) }, state: {} });
  ok(R.bdSpeed(1, 1000, 100 * H, 10 * H) === 32000 && Object.assign(R, { _snapRec: { id: 2, v: L } }).bdSpeed(1, 1000, 100 * H, 10 * H) === null, '沒有整期時序：用近 4.5 小時的公用快照；別期的不用');
}

/* 近 4.5 小時公用快照的重抓：分頁在背景放幾小時後回來要再抓一次，平常不重複抓 */
{
  const Rec = new Function('return class {' + grab('bdSpeed') + src.match(/\n  async loadSnapRecent\(\) \{[\s\S]*?\n  \}\n/)[0] + '}')();
  const now = Date.now(), M = 60000, sec = t => Math.round(t / 1000);
  const srv = Array.from({ length: 54 }, (_, i) => [sec(now - (54 - i) * 5 * M), 32000 * i / 12 + 1e6]);   // 伺服器：每 5 分鐘一筆、每小時 3.2 萬
  const pub = ago => srv.map(x => [x[0] * 1000 - ago, [[1000, x[1] - 32000 * ago / H]]]);
  const go = async (rec, o = {}) => {
    const a = Object.assign(new Rec(), { SRV: 'tw', GAMES_API: '', n: 0, _snapRec: rec, state: { mobile: true, page: 'rank', rankTab: 'border', live: 1, borders: 1, hist: o.hist }, setState() {},
      eventOf: () => ({ id: 190 }), eventClock: () => ({ id: 190, en: now + 50 * H, now, leftH: 50 }), bordersOf: () => [{ rank: 1000 }], snapList: () => (o.pub || []).concat([[now, [[1000, 1e6 + 144000]]]]),
      fetchT: async () => { a.n++; if (o.down) throw new Error('down'); return { ok: true, json: async () => ({ snaps: srv.map(x => [x[0], [[1000, x[1]]]]) }) }; },
      mergeSnaps: (h, s) => ({ tiers: [1000], samples: s.map(x => [x[0], x[1][0][1]]) }), histT100: h => h.samples, fixMono: l => l });
    await a.loadSnapRecent(); a.spd = a.bdSpeed(190, 1000, now + 50 * H, now); return a;
  };
  const R = (ago, at) => ({ id: 190, at: now - (at === undefined ? ago : at), v: pub(ago) });
  let a = await go(R(5 * H)); ok(a.n === 1 && Math.abs(a.spd - 32000) < 200, '背景 5 小時後回來：重抓一次，時速回來', [a.n, a.spd]);
  const old = R(5 * H); a = await go(old, { down: true }); ok(a.n === 1 && a._snapRec.v === old.v, '重抓失敗：保留舊的', a.n);
  a = await go(R(5 * H, M)); ok(a.n === 0, '距上次抓取 1 分鐘：不抓', a.n);
  a = await go(R(10 * M)); ok(a.n === 0, '最後一筆 15 分鐘前：不抓', a.n);
  a = await go(R(H)); ok(a.n === 0 && a.spd > 0, '最後一筆 1 小時前、時速還算得出來：不抓', [a.n, a.spd]);
  a = await go(null, { hist: { eventId: 190, samples: srv }, pub: pub(0) }); ok(a.n === 0, '整期時序在手上且夠新：不抓', a.n);
  a = await go(null, { hist: { eventId: 190, samples: srv.map(x => [x[0] - 5 * 3600, x[1] - 160000]) }, pub: pub(5 * H) }); ok(a.n === 1 && a.spd > 0, '整期時序停在 5 小時前：抓近 4.5 小時補上', [a.n, a.spd]);
}
process.exit(fail ? 1 : 0);
