/* WL3 綜合力計算器（js/wl3pow.js）的純函式與 data/wl3-power.js 的資料檢查。
   用法：node tests/wl3pow.mjs   任何一項失敗就 exit 1。 */
import { WL3P as D } from '../data/wl3-power.js';
import { wpPower, wpRelevant, wpUniform, wpMinUniform, wpPlan, wpTeamInfo, wpCard, WP_UNITS, wpSupport, wpMain, wpShuffleUnit, wpUnitOf, WP_SUP_N } from '../js/wl3pow.js';

let fail = 0;
const ok = (cond, name) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };
const zero = (extra = {}) => Object.assign({ area: {}, gate: {}, doll: {}, rank: Object.fromEntries(Array.from({ length: 26 }, (_, i) => [i + 1, 0])), mr: [5, 5, 5, 5, 5], cap: 336000, dollCap: null, areaMax: 20, gateMax: 70, tree: true }, extra);
const baseOf = id => { const c = wpCard(D, id), mr = D.mr[String(c.rar)][5]; return [0, 1, 2].map(k => c.b[k] + mr[k] + ({ 4: 1500, 9: 1200 }[c.rar]) / 3); };

/* ---- 資料 ---- */
ok(D.events.length >= 6 && D.events.every(e => e[4] === 336000), 'WL3 各期都有 336,000 的總合力上限');
ok(D.events.every(e => e[9].length && e[9].every(t => t.length === 5 && new Set(t.map(id => D.cards[id][0])).size === 5 && new Set(t.map(id => D.cards[id][1])).size === 5)), '每期的滿配候選隊都是五個不同角色、五種顏色');
ok(D.lim.gate === 40 && D.lim.area === 20 && D.lim.tree === false && D.gate.length === 40, 'WL3 當時的上限：大門 Lv40、區域道具 Lv20、沒有想いの大樹（日服 7.0 改版才有）');
ok(D.area.every(it => it[5].every((v, i) => i === 0 || v >= it[5][i - 1])), '區域道具每級加成不會往下掉');
const tree = D.area.find(it => it[3] === 'tree');
ok(tree && tree[5][19] === 10 && tree[7][19] === 10, '想いの大樹 Lv20：全角色 10%＋2 種以上團體 10%');
ok(D.rank[D.rank.length - 1] === 5 && D.rank.length === 50, '角色等級 Lv50 封頂 5%');

/* ---- 綜合力 ---- */
const ev = D.events.find(e => e[0] === 202), team = ev[9][0];
const R0 = wpPower(D, team, zero());
const sumBase = team.reduce((s, id) => s + Math.round(baseOf(id).reduce((a, b) => a + b, 0)), 0);
ok(R0.total === sumBase, '全部 0：總綜合力＝五張基礎（滿級＋特訓＋前後篇＋專精 5＋畫布）＝' + sumBase);

const ichika = team.find(id => D.cards[id][0] === 1), cid1 = D.area.find(it => it[3] === 'char' && it[4] === 1)[0];
const R1 = wpPower(D, team, zero({ area: { [cid1]: 20 } }));
const exp1 = baseOf(ichika).reduce((s, v) => s + Math.floor(0.40 * v + 1e-9), 0);
ok(R1.total - R0.total === exp1, '一歌的角色道具 Lv20：只加一歌，每維 floor(40%)＝+' + exp1);

const Rt = wpPower(D, team, zero({ area: { [tree[0]]: 20 } }));
const expT = team.reduce((s, id) => s + baseOf(id).reduce((a, v) => a + Math.floor(0.20 * v + 1e-9), 0), 0);
ok(wpTeamInfo(team.map(id => wpCard(D, id))).mixed && Rt.total - R0.total === expT, '混團吃兩份想いの大樹（20%）＝+' + expT);
ok(wpPower(D, team, zero({ area: { [tree[0]]: 20 }, tree: false })).total === R0.total, '台服上限（沒有大樹）時大樹不算');

/* 同團隊：四位 Leo/need＋支援 Leo/need 的 VS 卡 → 大樹只吃一份、團體道具翻倍 */
const pick = ch => Object.keys(D.cards).find(id => D.cards[id][0] === ch && D.cards[id][2] === 4);
const lnVs = Object.keys(D.cards).find(id => D.cards[id][0] === 21 && D.cards[id][3] === 'light_sound');
const lnTeam = [pick(1), pick(2), pick(3), pick(4), lnVs].map(Number);
const L0 = wpPower(D, lnTeam, zero());
ok(L0.T.sameUnit && L0.T.common === 'light_sound', '四位 Leo/need＋Leo/need 支援的 VS 卡算全隊同團');
const Lt = wpPower(D, lnTeam, zero({ area: { [tree[0]]: 20 } }));
ok(Lt.total - L0.total === lnTeam.reduce((s, id) => s + baseOf(id).reduce((a, v) => a + Math.floor(0.10 * v + 1e-9), 0), 0), '同團隊的想いの大樹只吃全角色那一份（10%）');
const lnItem = D.area.find(it => it[3] === 'unit' && it[4] === 'light_sound');
const Lu = wpPower(D, lnTeam, zero({ area: { [lnItem[0]]: 20 } }));
ok(Lu.total - L0.total === lnTeam.reduce((s, id) => s + baseOf(id).reduce((a, v) => a + Math.floor(0.20 * v + 1e-9), 0), 0), '全隊同團：團體道具 Lv20 翻倍成 20%，VS 卡也吃');

/* 大門：人類吃本團，VS 卡吃最高那扇；超過 WL3 當時的 Lv40 照 Lv40 算 */
const miku = team.find(id => D.cards[id][0] === 21);
const Rg = wpPower(D, team, zero({ gate: { street: 40 } }));
const mikuRow = Rg.per.find(p => p.card.id === miku);
ok(mikuRow.gatePct === 4 && Rg.per.filter(p => p.card.ch <= 20).every(p => p.gatePct === 0), 'Vivid BAD SQUAD 大門 Lv40：隊上沒有 VBS 人類，只有 VS 卡吃到 4%');
ok(wpPower(D, team, zero({ gate: { street: 70 }, gateMax: D.lim.gate })).total === Rg.total, '大門設 Lv70（現在的日服）也只算到 WL3 當時的 Lv40');

/* 玩偶：終章上限 6% */
const fin = D.events.find(e => e[6]);
const Rd = wpPower(D, team, zero({ doll: { 21: 8 }, dollCap: fin[5] }));
ok(Rd.per.find(p => p.card.ch === 21).dollPct === 6, '終章玩偶上限 6%：設 8% 只算 6%');

/* 最低統一等級、升級順序：照 WL3 當時的上限（大門 40、沒有大樹），角色等級 50、專精 5 */
const cfg = zero({ rank: {}, gate: Object.fromEntries(WP_UNITS.map(u => [u, 0])), gateMax: D.lim.gate, areaMax: D.lim.area, tree: D.lim.tree });
const ids = wpRelevant(D, team, cfg);
ok(!ids.includes(tree[0]) && ids.includes(cid1), '這隊用得到的道具含章節角色的角色道具，不含 WL3 當時還沒有的想いの大樹');
const L = wpMinUniform(D, team, cfg, ids);
ok(L === 18 && wpPower(D, team, wpUniform(cfg, ids, L)).total >= 336000 && wpPower(D, team, wpUniform(cfg, ids, L - 1)).total < 336000, '沒有大門、沒有玩偶：區域道具最低統一 Lv' + L + '（應為 Lv18）');
const cfgMax = Object.assign({}, cfg, { gate: Object.fromEntries(WP_UNITS.map(u => [u, 40])), doll: Object.fromEntries(team.map(id => [D.cards[id][0], 2])) });
const L2 = wpMinUniform(D, team, cfgMax, ids);
ok(L2 === 16, '大門全 Lv40＋每人兩套玩偶：區域道具最低統一 Lv' + L2 + '（應為 Lv16）');
const start = wpUniform(cfg, ids, 10), P = wpPlan(D, team, start, ids);
ok(P.reached && P.final >= 336000 && P.steps.every(st => st.k !== 'a' + tree[0]), '從全部 Lv10 補到上限：不會叫你升想いの大樹，最後達標');
ok(new Set(P.steps.map(s => s.k)).size === P.steps.length, '升級順序每一項只出現一次（同項合併）');

/* ---- 後排（支援隊）與終章主隊：規則跟 app.js 的 wlSupCalc／wlsFinaleMain 一樣 ---- */
const T = D.sup['4'];
ok(T[0] === 12 && T[1] === 7 && T[2][5] === 2.5 && T[3][3] === 2.5, '★4 後排加成表：本章角色 12、其他 7、MR5 +2.5、SLv4 +2.5');
let allOk = true;
for (const e of D.events.filter(e => !e[6])) for (const [, c] of e[7]) {
  const S = wpSupport(D, e, c, { mr: 5, sl: 4 });
  if (S.use.length !== WP_SUP_N || S.total !== 465) allOk = false;
  if (S.use.some(r => e[10].includes(r.id))) allOk = false;                                  // 當期活動卡不能放後排
  if (S.use.some(r => wpUnitOf(r.ch) !== wpUnitOf(c) && r.ch <= 20)) allOk = false;          // 人類卡只收本章同團
}
ok(allOk, '每一期每一章的理論後排都是 25 張、+465%（2 張限定卡 37＋23 張本章角色 ★4 各 17），不含當期活動卡、不收別團');
const e202 = D.events.find(e => e[0] === 202), ch1 = e202[7][0][1];
const S0 = wpSupport(D, e202, ch1, { mr: 0, sl: 1 });
ok(S0.use.every(r => r.mr === 0 && r.sl === 1) && S0.total < 465, '專精 0、技能 Lv1 時後排加成變少（' + S0.total + '%）');
ok(S0.use.slice(0, 2).every(r => r.lim), '前幾屆 WL 限定卡（本章角色 +20）排在最前面');
const late = Object.entries(D.cards).filter(([, c]) => c[9] > e202[3] && wpUnitOf(c[0]) === wpUnitOf(ch1)).map(([id]) => +id);
ok(late.length > 0 && !wpSupport(D, e202, ch1).use.some(r => late.includes(r.id)), '第 202 期結算後才推出的卡（' + late.length + ' 張同團卡）不算進後排');
const mine = Object.fromEntries(wpSupport(D, e202, ch1).use.slice(0, 3).map(r => [r.id, [2, 3]]));
const So = wpSupport(D, e202, ch1, { own: mine });
ok(So.use.length === 3 && So.short === 22 && So.use.every(r => r.mr === 2 && r.sl === 3), '我的卡：只用持有的卡、各自的專精與技能等級，不夠 25 張就空著');
const okVs = Object.entries(D.cards).find(([id, c]) => c[0] > 20 && c[3] === wpUnitOf(ch1) && c[9] <= e202[3] && !e202[10].includes(+id));
const noVs = Object.entries(D.cards).find(([id, c]) => c[0] > 20 && c[3] && c[3] !== wpUnitOf(ch1) && c[9] <= e202[3] && !e202[10].includes(+id));
ok(okVs && noVs && wpSupport(D, e202, ch1, { own: { [okVs[0]]: [5, 4] } }).use.length === 1 && wpSupport(D, e202, ch1, { own: { [noVs[0]]: [5, 4] } }).use.length === 0,
  '支援本章團的 VS 卡可以放後排，支援別團的不行');
const finEv = D.events.find(e => e[6]), ft = finEv[9][0];
const R12 = finEv[12];
ok(finEv[9].length > 1 && finEv[9].every(t => wpMain(D, finEv, t, [5, 5, 5, 5, 5], 0, true).main === 520), '終章每一組候選隊都是五個團體的滿配加成 520%');
ok(R12 && R12.limMax == null && Object.keys(R12.ec).length === 26 && Object.values(R12.ec).every(v => v === 25) && R12.lead === 20 && R12.title === 50,
  '終章規則照 master：26 張 WL3 限定卡各 25%、沒有張數上限（eventCardBonusLimits 只有 WL2 終章的 4 張）、隊長 20、主稱號 50');
ok(R12.shuffle['3'] === 10 && R12.shuffle['4'] === 30 && R12.shuffle['5'] === 50 && !Object.keys(D.events.find(e => e[0] === 202)[12].shuffle).length,
  'WL3 終章新增混團加成：3／4／5 團 +10／30／50%（章節活動沒有）');
const M = wpMain(D, finEv, ft, [5, 5, 5, 5, 5], 0, true);
const sumK = k => Math.round(M.slots.reduce((a, x) => a + x[k], 0) * 10) / 10;
ok(M && M.limUsed === 5 && sumK('featB') === 125 && sumK('charB') === 25 && sumK('rarB') === 125 && M.attrB === 125 && M.unitN === 5 && M.unitB === 50 && M.leaderB === 20 && M.titleB === 50 && M.main === 520,
  '終章主隊滿配：限定卡五張都算 125＋角色 25＋稀有度專精 125＋五色 125＋五團 50＋隊長 20＋稱號 50＝520%（實得 ' + (M && M.main) + '）');
ok(wpMain(D, finEv, ft, [0, 0, 0, 0, 0], 0, false).main === 125 + 25 + 50 + 125 + 50 + 20, '終章主隊：專精 0、沒有稱號時＝限定 125＋角色 25＋稀有度 50＋五色 125＋五團 50＋隊長 20');
/* 換掉一張限定卡：同一位角色、不是限定卡的 ★4 → 少 25%；隊長換成非限定卡 → 少隊長 20 */
const notLim = Object.keys(D.cards).find(id => D.cards[id][0] === wpCard(D, ft[1]).ch && D.cards[id][1] === wpCard(D, ft[1]).attr && D.cards[id][2] === 4 && !R12.ec[id]);
const ft2 = ft.slice(); ft2[1] = +notLim;
const M2 = wpMain(D, finEv, ft2, [5, 5, 5, 5, 5], 0, true), M3 = wpMain(D, finEv, ft2, [5, 5, 5, 5, 5], 1, true);
ok(M2.main === 495 && M2.limUsed === 4 && M3.leaderB === 0 && M3.main === 475, '終章：換掉一張限定卡少 25%（495）；隊長不是限定卡再少 20%（475）；實得 ' + M2.main + '／' + M3.main);
/* 混團：同團隊只有 1 團 → 沒有混團加成；VS 卡算 VIRTUAL SINGER 一團（跟 prsk.cc 一樣） */
const ln = [1, 2, 3, 4].map(ch => +Object.keys(D.cards).find(id => D.cards[id][0] === ch && D.cards[id][2] === 4));
const ln1 = wpMain(D, finEv, ln, [5, 5, 5, 5], 0, true);
ok(ln1.unitN === 1 && ln1.unitB === 0, '終章：四位 Leo/need 同團 → 混團加成 0');
ok(wpShuffleUnit(wpCard(D, lnVs)) === 'piapro' && wpMain(D, finEv, ln.concat([+lnVs]), [5, 5, 5, 5, 5], 0, true).unitN === 2, 'VS 卡（就算支援 Leo/need）算 VIRTUAL SINGER：一歌團＋VS＝2 團');
/* 章節：本章角色 25%、本期活動卡 30%、五色 125 → 頂配主隊 525% */
const c202 = D.events.find(e => e[0] === 202), Mc = wpMain(D, c202, c202[9][0], [5, 5, 5, 5, 5], 0, true);
ok(Mc.main === 525 && Mc.slots.every(x => x.featB === 30 && x.charB === 25) && Mc.unitB === 0 && Mc.leaderB === 0 && Mc.titleB === 0,
  '章節主隊（第 202 期）：每張 活動卡 30＋本章角色 25＋稀有度專精 25，加五色 125＝525%（實得 ' + Mc.main + '）');
const outCh = +Object.keys(D.cards).find(id => D.cards[id][0] === 2 && D.cards[id][2] === 4 && !c202[12].ec[id]);
const Mo = wpMain(D, c202, [outCh].concat(c202[9][0].slice(1)), [5, 5, 5, 5, 5], 0, true);
ok(Mo.slots[0].featB === 0 && Mo.slots[0].charB === 0 && Mo.slots[0].rarB === 25, '章節：不是本章角色、也不是活動卡的 ★4 只剩稀有度專精 25%');
const vsCh = c202[12].cb['21'];
ok(vsCh && Object.keys(vsCh).length === 6, '章節的 VS 角色（初音未來）六種團體的卡都吃 25%');
const Sf = wpSupport(D, finEv, wpCard(D, ft[0]).ch, { mr: 5, sl: 4 });
ok(Sf.finale && Sf.use.length === WP_SUP_N && Sf.total === 465, '終章後排不限團體，照隊長角色算：+465%');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
