// 天井期望（50%／75%／90%／天井）與存石規劃「已抽」的算例。用法：node tests/gcmath.mjs
import { GC_GOALS as G, gcPulls, gcProb, gcNeed, gcAfford, gcTiers, gcCells, ceilPlan, ceilFill, ceilSub, pickLeft } from '../js/gcmath.js';
let fail = 0, n = 0;
const eq = (m, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL ' + m + '：得到 ' + JSON.stringify(a) + '，應為 ' + JSON.stringify(b)); } };
const R = o => Object.assign({ crystal: 0, pulled: 0, pink: 0, ticket: 0, free: 0 }, o);
const T = (k, o) => gcTiers(G[k], R(o)).map(x => [x.kind, x.n, x.cost, x.lack]);

eq('★4 3%', [0.5, 0.75, 0.9].map(q => gcPulls(0.03, q)), [23, 46, 76]);
eq('PU 0.4%', [0.5, 0.75, 0.9].map(q => gcPulls(0.004, q)), [173, 346, 575]);
for (const p of [0.002, 0.004, 0.03, 0.06]) for (const q of [0.5, 0.75, 0.9]) { const k = gcPulls(p, q); eq('抽數是最小的一個 ' + p + '/' + q, [gcProb({ p }, k) >= q, gcProb({ p }, k - 1) < q], [true, true]); }

eq('任一 ★4，持有 10,000 顆', T('0.03', { crystal: 10000 }), [['n', 23, 6900, 0], ['n', 46, 13800, 3800], ['n', 76, 22800, 12800], ['ceil', 300, 90000, 80000]]);
eq('指定 PU：75%、90% 超過天井', T('0.004', { crystal: 30000 }), [['n', 173, 51900, 21900], ['ceil', 300, 90000, 60000], ['ceil', 300, 90000, 60000], ['ceil', 300, 90000, 60000]]);
eq('粉券 10 張抵 100 貼紙（填 12 張也只算 10）', T('0.004', { pink: 12 })[3], ['ceil', 200, 60000, 60000]);
eq('已抽 150＋粉券 10：50% 也先到天井', T('0.004', { pulled: 150, pink: 10 })[0], ['ceil', 50, 15000, 15000]);
eq('生日池 100 抽、粉券最多 5 張', T('0.03b', { pink: 10 }), [['n', 23, 6900, 6900], ['n', 46, 13800, 13800], ['ceil', 50, 15000, 15000], ['ceil', 50, 15000, 15000]]);
eq('生日池不用券', T('0.03b', {}).map(x => x[1]), [23, 46, 76, 100]);
eq('招募券 20 張：少花 20 抽的水晶，也算天井', T('0.03', { ticket: 20 }), [['n', 23, 900, 900], ['n', 46, 7800, 7800], ['n', 76, 16800, 16800], ['ceil', 300, 84000, 84000]]);
eq('通行證免費抽 20 抽：算機率、不算天井貼紙', T('0.03', { free: 20 }), [['n', 23, 900, 900], ['n', 46, 7800, 7800], ['n', 76, 16800, 16800], ['ceil', 300, 90000, 90000]]);
eq('免費抽不給貼紙：173 抽扣掉 30 抽後沒超過缺口 150', T('0.004', { pulled: 150, free: 30 })[0], ['n', 173, 42900, 42900]);
eq('已達天井', T('0.004', { pulled: 320 })[3], ['ceil', 0, 0, 0]);
eq('付費 10 連池：必出、限 10 抽、沒有天井，不吃券與免費抽', T('0.03p', { crystal: 1000, ticket: 50, free: 50, pink: 10 }), [['n', 10, 3000, 2000], ['n', 10, 3000, 2000], ['n', 10, 3000, 2000]]);
eq('付費池沒有必出、上限 30 抽（福袋型）', gcTiers({ p: 0.03, ceil: 0, sub: 0, paid: true, max: 30, lot: 10 }, R()).map(x => [x.kind, x.n]), [['n', 30], ['over', 30], ['over', 30]]);
eq('四格文字：PU，持有 60,000', gcCells(G['0.004'], gcTiers(G['0.004'], R({ crystal: 60000 }))).map(x => [x.q, x.big, x.cost, x.st]), [['50%', '173 抽', '51,900 水晶', '✓ 夠'], ['75%', '直接到天井', '', ''], ['90%', '直接到天井', '', ''], ['天井', '300 抽', '90,000 水晶', '還差 30,000 顆']]);
eq('可抽次數', [gcAfford(G['0.03'], R({ crystal: 3100, ticket: 4, free: 2 })), gcAfford(G['0.03p'], R({ crystal: 9000, ticket: 4 })), gcAfford(G['0.03p'], R({ crystal: 2900 }))], [16, 10, 0]);
eq('付費池第 10 抽必出', [gcProb(G['0.03p'], 10), gcProb(G['0.03p'], 9) < 1], [1, true]);
eq('空值與負數當 0', gcNeed(G['0.004'], '', -3), { use: 0, need: 300 });

eq('存石：已抽 120，按天井只要再抽 180', ceilFill(300, 120, 0), { pink: 0, pulls: 180 });
eq('存石：已抽 120＋粉券 5 張', ceilFill(300, 120, 5), { pink: 5, pulls: 130 });
eq('存石：已抽 95 的生日池，粉券只補整十', ceilFill(100, 95, 5), { pink: 0, pulls: 5 });
eq('存石：已抽超過天井', ceilFill(300, 310, 5), { pink: 0, pulls: 0 });
eq('存石：沒有已抽時跟以前一樣', [ceilFill(300, 0, 8), ceilPlan(300, 0, 220, 8)], [{ pink: 8, pulls: 220 }, { exch: 300, reach: true, left: 0, needPulls: 220 }]);
eq('存石：進度＝已抽＋想抽＋粉券×10', ceilPlan(300, 120, 50, 3), { exch: 200, reach: false, left: 100, needPulls: 150 });
eq('存石：沒有天井的池', ceilPlan(0, 0, 10, 0), { exch: 10, reach: false, left: 0, needPulls: 0 });
eq('粉券上限：一般池 10 張、生日池 5 張、沒有天井 0 張', [ceilSub(300), ceilSub(100), ceilSub(0)], [10, 5, 0]);
eq('存石：粉券 30 張，一般池仍要抽 200 抽', ceilFill(300, 0, 30), { pink: 10, pulls: 200 });
eq('存石：粉券 10 張，生日池仍要抽 50 抽', ceilFill(100, 0, 10), { pink: 5, pulls: 50 });
eq('存石：想抽 300，已抽 0→120→300→120', [pickLeft(300, 0, 120), pickLeft(300, 0, 300), pickLeft(300, 0, 120)], [180, 0, 180]);
eq('存石：已抽改小，想抽不會變多', pickLeft(50, 120, 100), 50);
console.log(fail ? fail + ' 項失敗' : 'ok   天井與把握度算例 ' + n + ' 項');
process.exit(fail ? 1 : 0);
