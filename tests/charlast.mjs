/* 活動分布「角色」檢視（js/charlast.js）：距上次限定幾天、累計幾次。
   1. 固定算例：未來卡、WL 開關、第三輪 WL（標成期間限定）、伺服器當地換日、同一天兩張算一次、沒出過的排最後。
   2. 兩服現有資料：26 位、天數不為負、排序由大到小、含 WL 的次數不會變少。
   用法：node tests/charlast.mjs   任何一項失敗就 exit 1。 */
import { clCalc, clWlIds, clDate } from '../js/charlast.js';
let fail = 0, n = 0;
const eq = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { fail++; console.log('FAIL ' + m + '：得到 ' + JSON.stringify(a) + '，應為 ' + JSON.stringify(b)); } };
const at = iso => Date.parse(iso) / 1000, U = '+08:00', J = '+09:00';

{
  // [id, 角色, 稀有度, 屬性, 取得類別, 支援團, 卡池可得, 卡名]
  const C = [[1, 7, 4, 0, 2, -1, 1, '舊限定'], [2, 7, 4, 0, 5, -1, 1, '第一輪WL'], [3, 7, 4, 0, 2, -1, 1, '第三輪WL'], [4, 7, 4, 0, 2, -1, 1, '還沒上線'],
    [5, 7, 4, 0, 6, -1, 1, '聯動'], [6, 7, 9, 0, 1, -1, 1, '生日'], [7, 7, 4, 0, 3, -1, 1, '彩FES'], [8, 7, 4, 0, 4, -1, 1, 'BLOOMFES'], [9, 7, 4, 0, 0, -1, 1, '常駐'],
    [10, 21, 4, 0, 2, 0, 1, '同日甲'], [11, 21, 4, 0, 2, 1, 1, '同日乙']];
  const X = {}; [['2025-05-31T12:00' + U], ['2025-08-01T12:00' + U], ['2025-10-01T12:00' + U], ['2027-01-01T12:00' + U], ['2025-12-01T12:00' + U], ['2025-12-02T12:00' + U],
    ['2025-06-10T12:00' + U], ['2025-11-20T12:00' + U], ['2025-12-20T12:00' + U], ['2025-12-24T23:30' + U], ['2025-12-24T23:30' + U]].forEach((t, i) => { X[i + 1] = [0, at(t[0])]; });
  const wlIds = clWlIds([{ type: 'world_bloom', cards: [[2], [3]] }, { type: 'marathon', cards: [[1], [10]] }]);
  const run = (o) => clCalc(C, X, Object.assign({ kind: 'lim', wl: false, wlIds, now: at('2025-12-25T09:00' + U), tz: 8 }, o));
  const of = (rows, c) => { const r = rows.find(x => x.c === c); return [r.days, r.n, r.id]; };
  eq(run().length, 26, '26 位角色');
  eq(of(run(), 7), [208, 1, 1], '限定：不含 WL、聯動、生日、Fes、常駐與未來卡');
  eq(of(run({ wl: true }), 7), [85, 3, 3], '含 WL：兩種標法都算');
  eq(of(run({ kind: 'fes' }), 7), [35, 2, 8], 'Fes：彩FES＋BLOOMFES');
  eq(of(run(), 21), [1, 1, 11], '同一天兩張算一次；前一天 23:30 上線，隔天早上是 1 天');
  eq(of(run({ tz: 9 }), 21), [0, 1, 11], '日服時區：23:30（台灣）已是隔天，所以是 0 天');
  eq([run()[0].c, run()[1].c, run()[2].days], [7, 21, null], '天數多的在前、沒出過的排最後');
  eq(clDate(at('2025-12-25T00:30' + J), 9), '2025/12/25', '日期用伺服器當地日期');
  eq(of(run({ now: at('2027-01-01T11:59' + U) }), 7)[2], 1, '上線前一分鐘還不算');
  eq(of(run({ now: at('2027-01-01T12:00' + U) }), 7), [0, 2, 4], '上線當下算 0 天');
}
for (const sfx of ['', '-jp']) {
  const [I, X, E] = await Promise.all(['cards-index', 'cards-extra', 'event-info'].map(f => import('../data/' + f + sfx + '.js')));
  const wlIds = clWlIds(E.EVENT_INFO.ev.map(r => ({ type: r[2], cards: r[13] || [] }))), tag = sfx ? '日服' : '台服';
  const now = Date.now() / 1000, go = o => clCalc(I.CARDS, X.CARD_EXTRA, Object.assign({ kind: 'lim', wl: false, wlIds, now, tz: sfx ? 9 : 8 }, o));
  const a = go(), b = go({ wl: true }), f = go({ kind: 'fes' });
  eq(wlIds.size >= 52, true, tag + '：認得出 WL 卡');
  for (const [m, rows] of [['限定', a], ['含 WL', b], ['Fes', f]]) {
    eq(rows.every(r => r.days >= 0 && r.n > 0 && r.at <= now), true, tag + m + '：每位都有卡、沒有未來卡');
    eq(rows.every((r, i) => !i || rows[i - 1].days >= r.days), true, tag + m + '：由久到近');
  }
  eq(a.every(r => { const w = b.find(x => x.c === r.c); return w.n >= r.n && w.days <= r.days; }), true, tag + '：含 WL 的次數不會變少、天數不會變多');
  if (process.argv.includes('--list')) for (const [m, rows] of [['限定', a], ['含 WL', b], ['Fes', f]]) console.log(tag + m + '\n' + rows.map(r => [r.days, r.c, r.n, r.id, clDate(r.at, sfx ? 9 : 8), r.card].join('\t')).join('\n'));
}
console.log((fail ? 'FAIL ' : 'ok   ') + 'charlast：' + (n - fail) + '／' + n);
process.exit(fail ? 1 : 0);
