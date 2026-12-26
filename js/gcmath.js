/* 抽卡天井與把握度的算式（純函式、不壓縮；js/pg-gachasim.js 與 plan.html 共用，tests/gcmath.mjs 直接 import）。
   規則出處（台服、日服 master 相同）：
   · 一般池單抽 300 水晶、300 貼紙天井，粉券（交換券）1 張抵 10 貼紙、最多 10 張；生日池 100 貼紙、最多 5 張（gachaCeilExchangeSummaries 的 substituteLimit）。
   · 招募券抽的給貼紙，通行證的每日免費單抽不給。
   · 只收付費水晶的池（高級禮物招募這類）：10 連 3,000 顆、限 1 次、必出 ★4（over_rarity_4_once），沒有天井也不能用券。 */
export const GC_PULL = 300;
export const GC_GOALS = {
  '0.004': { p: 0.004, ceil: 300, sub: 10 },
  '0.03': { p: 0.03, ceil: 300, sub: 10 },
  '0.06': { p: 0.06, ceil: 300, sub: 10 },
  '0.03b': { p: 0.03, ceil: 100, sub: 5 },
  '0.002': { p: 0.002, ceil: 300, sub: 10 },
  '0.03p': { p: 0.03, ceil: 0, sub: 0, paid: true, max: 10, lot: 10, sure: 10 }
};
const nat = v => Math.max(0, Math.floor(+v || 0));
/* 抽 n 抽至少中 1 張的機率（sure：抽到第幾抽必出） */
export function gcProb(g, n) { return g.sure && n >= g.sure ? 1 : 1 - Math.pow(1 - g.p, n); }
/* 要有 q 的把握至少中 1 張，最少抽幾抽（不看天井） */
export function gcPulls(p, q) { return Math.ceil(Math.log(1 - q) / Math.log(1 - p) - 1e-9); }
/* 距天井還要幾張貼紙：扣掉已抽、可用的粉券 */
export function gcNeed(g, pulled, pink) { const use = Math.min(nat(pink), g.sub); return { use, need: Math.max(0, g.ceil - nat(pulled) - use * 10) }; }
/* 持有的資源可以抽幾抽 */
export function gcAfford(g, r) {
  if (g.paid) return Math.min(g.max, Math.floor(nat(r.crystal) / (GC_PULL * g.lot)) * g.lot);
  return Math.floor(nat(r.crystal) / GC_PULL) + nat(r.ticket) + nat(r.free);
}
/* 50%／75%／90%／天井 各要幾抽、幾顆水晶、還差幾顆。
   r：crystal 水晶（付費池填付費水晶）、pulled 已抽、pink 粉券、ticket 招募券、free 通行證免費抽。
   kind：n＝照機率算的抽數、ceil＝先碰到天井（寫「直接到天井」）、over＝超過這池的抽數上限 */
export function gcTiers(g, r) {
  const need = g.ceil ? gcNeed(g, r.pulled, r.pink).need : 0, tk = g.paid ? 0 : nat(r.ticket), fr = g.paid ? 0 : nat(r.free), have = nat(r.crystal);
  const row = (q, kind, n, pay) => { const cost = pay * GC_PULL; return { q, kind, n, cost, lack: Math.max(0, cost - have) }; };
  const ceilRow = q => row(q, 'ceil', need, Math.max(0, need - tk));
  const out = [0.5, 0.75, 0.9].map(q => {
    let n = gcPulls(g.p, q);
    if (g.sure) n = Math.min(n, g.sure);
    if (g.lot) n = Math.ceil(n / g.lot) * g.lot;
    if (g.max && n > g.max) return row(q, 'over', g.max, g.max);
    if (g.ceil && Math.max(0, n - fr) > need) return ceilRow(q);   // 免費抽不給貼紙：給貼紙的那幾抽超過天井缺口才算先到天井
    return row(q, 'n', n, Math.max(0, n - tk - fr));
  });
  if (g.ceil) out.push(ceilRow(1));
  return out;
}
/* 四格的文字：碰到天井的那檔只寫「直接到天井」，抽數與水晶看最後一格 */
export function gcCells(g, tiers) {
  const num = v => v.toLocaleString();
  return tiers.map(t => {
    const last = t.q === 1, dir = t.kind === 'ceil' && !last, done = last && !t.n;
    return { q: last ? '天井' : t.q * 100 + '%', big: dir ? '直接到天井' : done ? '已達天井' : t.kind === 'over' ? '最多 ' + t.n + ' 抽' : num(t.n) + ' 抽', fs: dir || done ? '16px' : '22px',
      cost: dir || done ? '' : num(t.cost) + (g.paid ? ' 付費水晶' : ' 水晶'), st: dir ? '' : t.lack ? '還差 ' + num(t.lack) + ' 顆' : '✓ 夠', c: t.lack ? 'var(--text-2)' : 'var(--ok)' };
  });
}
/* 四格下方與曲線下方的說明（整句一個字串，英日詞典才對得上） */
export function gcNote(g, use, need) { return g.paid ? '付費 10 連只能用付費水晶、限 1 次，必出 1 張 ★4；沒有天井，不能用券。' : (g.ceil === 100 ? '生日池天井 100 抽、最多用 5 張券；' : '') + '用 ' + use + ' 張券（抵 ' + use * 10 + ' 貼紙）後尚需 ' + need + ' 抽。'; }
export function gcCurve(g) { return g.paid ? '曲線：第 1～9 抽照 3% 算，第 10 抽必出。' : '曲線：抽數（0 → 天井 ' + g.ceil + '）對「至少中 1 張目標卡」的機率 P(N) = 1 − (1 − p)^N，拖曳滑桿看數值。指定 PU 就算抽滿 300 仍約三成摃龜，靠的是天井。'; }
/* 填「已抽」後想抽還剩幾抽：p0、d0＝改之前的想抽與已抽。增加的已抽從想抽扣掉；改小時最多回到 p0 */
export function pickLeft(p0, d0, done) { return Math.max(0, p0 - Math.max(0, done - d0)); }
/* 存石規劃的天井進度：已抽（水晶已經花掉）＋想抽＋粉券×10；left＝照計畫抽完還差幾抽，needPulls＝扣掉已抽與粉券後天井還要抽幾抽 */
export function ceilPlan(ceil, done, pulls, pink) {
  const exch = done + pulls + pink * 10;
  return { exch, reach: ceil > 0 && exch >= ceil, left: Math.max(0, ceil - exch), needPulls: ceil ? Math.max(0, ceil - done - pink * 10) : 0 };
}
/* 一個天井最多用幾張粉券：生日池（100 貼紙）5 張、其他 10 張 */
export function ceilSub(ceil) { return ceil === 100 ? 5 : ceil ? 10 : 0; }
/* 「天井」快速鍵：先用還沒分配的粉券（不超過上限），剩下的才抽 */
export function ceilFill(ceil, done, pinkFree) { const rest = Math.max(0, ceil - done), pink = Math.max(0, Math.min(pinkFree, ceilSub(ceil), Math.floor(rest / 10))); return { pink, pulls: rest - pink * 10 }; }
