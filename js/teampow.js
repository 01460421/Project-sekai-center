/* ---------- 組隊綜合力與倍率：純函式（不碰畫面、不碰 App） ----------
   js/pg-teampower.js（page=teampower）進頁才載這支；tests/teampower.mjs 直接 import 來驗算。
   綜合力跟 js/core.js 的 PowerEngine.teamPower（進階計算）、js/wl3pow.js 的 wpPower 同一套，只是每格的等級、特訓、前後篇、
   畫布、專精都可以自己選，大門分五扇、玩偶分角色、區域道具逐項設等級：
     基礎三維 ＝ 該等級三維 ＋ 特訓 ＋ 前後篇 ＋ 專精 ＋ 畫布（★4 1500、生日 1200…，平均攤進三維）
     ＋ 角色等級：每維 floor(基礎 × 等級%)            （Lv50 起固定 5%）
     ＋ 區域道具：各道具的 % 先逐維加總，再逐維 floor
        角色道具＝該角色；團體道具＝卡的團體（五張同團改用翻倍的 allMatch；VS 卡分別用虛擬歌手與支援團體算，取較高的一邊）；
        屬性道具＝卡的屬性（五張同色翻倍）；未滿 5 張一律不翻倍；
        想いの大樹（日服）＝全角色一份，「2 種以上團體」的隊伍再一份
     ＋ MySekai：floor(基礎合計 × (大門% ＋ 玩偶%))     大門看卡的團體；有支援團體的 VS 卡看支援團體，沒有支援團體的取最高的一扇（台服 wordings 的 MSG_MYSEKAI_GATE_DETAIL_ATTENTION）
   技能實效值跟 tools/build-skill-table.py 的 team_values（理論技能倍率表）、js/core.js 的 SkillEngine 同一套：
     基本 ＋ 角色等級型（Bloom Fes）＋ 團分（除自己外每位同團 +e，全員同團再 +e）＋ 混團（異團種類數）＋ 吸技（取隊友最高技能 × 比率，無條件捨去，不超過上限；遊戲裡是隨機一位隊友）
   推隊倍率照計算中心：(隊長 ＋ 100 ＋ 其餘四人合計 ÷ 5) ÷ 100。 */

export const TP_UNITS = ['light_sound', 'idol', 'street', 'theme_park', 'school_refusal', 'piapro'];
export const tpBand = ch => (ch <= 4 ? 'light_sound' : ch <= 8 ? 'idol' : ch <= 12 ? 'street' : ch <= 16 ? 'theme_park' : ch <= 20 ? 'school_refusal' : 'piapro');
/* 卡在隊伍裡可以算哪些團：人類角色只有本團，VS 卡是 piapro 加上支援團 */
export const tpUnits = c => (c.ch <= 20 ? [tpBand(c.ch)] : ['piapro'].concat(c.sup ? [c.sup] : []));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const pctAt = (arr, lv) => (lv > 0 && arr && arr.length ? arr[Math.min(lv, arr.length) - 1] : 0);
const EPS = 1e-7;   // 2 位小數的 % 乘回去會出現 489.99999… 這種，floor 前補一點（4.9% × 10000 應該是 490）

/* 隊伍判定：全隊共同團體（VS 可算支援團；優先非 piapro 的實體團）、全隊同色、有沒有 2 種以上團體；all＝五張都算得上的團體。
   同團、同色的翻倍要滿 5 張。每張卡實際算哪一團由 tpEff 決定 */
export function tpTeamInfo(cards) {
  const poss = cards.map(tpUnits);
  let common = null;
  if (cards.length) {
    for (const u of poss[0]) { if (u !== 'piapro' && poss.every(s => s.includes(u))) { common = u; break; } }
    if (!common && poss.every(s => s.includes('piapro'))) common = 'piapro';
  }
  const full = cards.length === 5;
  const sameAttr = full && cards.every(c => c.attr === cards[0].attr);
  const all = full ? poss[0].filter(u => poss.every(s => s.includes(u))) : [];
  return { common, full, sameUnit: full && !!common, sameAttr, mixed: !common, all };
}
/* 這張卡的團體道具算哪一團：人類角色只有本團；VS 卡把虛擬歌手與支援團體各算一次，取 % 較高的（一樣高時取支援團體）。lvOf(it)＝道具等級 */
export function tpEff(area, card, T, lvOf) {
  const us = tpUnits(card); if (us.length < 2) return us[0];
  const sum = u => area.reduce((s, it) => s + (it[3] === 'unit' || it[3] === 'vs' ? tpItemPct(it, card, u, T, lvOf(it)) : 0), 0);
  return sum(us[0]) > sum(us[1]) + EPS ? us[0] : us[1];
}
/* 這張卡會吃到的區域道具 %（未乘基礎）；it 是 data/team-power.js 的 area 一列 */
export function tpItemPct(it, card, eff, T, lv) {
  if (!lv) return 0;
  const [, , , kind, target, b, a, m] = it;
  if (kind === 'char') return target === card.ch ? pctAt(b, lv) : 0;
  if (kind === 'unit' || kind === 'vs') return target === eff ? pctAt(T.all.includes(eff) ? a : b, lv) : 0;
  if (kind === 'attr') return target === card.attr ? pctAt(T.sameAttr ? a : b, lv) : 0;
  if (kind === 'tree') return pctAt(b, lv) + (T.mixed && m.length ? pctAt(m, lv) : 0);
  return 0;
}
const rarKey = r => String(r);
/* 等級上限：[未特訓, 特訓後]（不能特訓的第二個是 0） */
export function tpMaxLv(P, rar, trained) { const L = P.lv[rarKey(rar)] || [60, 0]; return trained && L[1] ? L[1] : L[0]; }
export const tpCanTrain = (P, rar) => !!((P.lv[rarKey(rar)] || [])[1]);

/* 一張卡的基礎三維。c = { id, ch, attr, rar, sup, par: [[表演各級], [技巧各級], [體力各級]], tr: [特訓加成×3] }
   m = { lv, trained, ep, canvas, mr }（lv 0＝目前特訓狀態的滿級） */
export function tpBase(P, c, m) {
  const trained = !!m.trained && tpCanTrain(P, c.rar);
  const top = tpMaxLv(P, c.rar, trained), lv = clamp(Math.round(+m.lv || top), 1, top);
  const b = [0, 1, 2].map(k => { const a = (c.par || [])[k] || []; return a.length ? a[Math.min(lv, a.length) - 1] || 0 : 0; });
  const add = v => { if (v) for (let k = 0; k < 3; k++) b[k] += v[k] || 0; };
  if (trained) add(c.tr);
  const epT = P.ep[rarKey(c.rar)];
  const hasEp = !!m.ep && !!epT && !(P._noEp || (P._noEp = new Set(P.noEp || []))).has(c.id);
  if (hasEp) { add(epT[0]); add(epT[1]); }
  const mrT = P.mr[rarKey(c.rar)] || [[0, 0, 0]];
  add(mrT[clamp(Math.round(+m.mr || 0), 0, mrT.length - 1)]);
  const cv = m.canvas !== false ? (P.canvas[rarKey(c.rar)] || null) : null;
  add(cv);
  return { b, lv, top, trained, hasEp, canvas: cv ? cv[0] + cv[1] + cv[2] : 0 };
}

/* 整隊綜合力。members = [{ c, lv, trained, ep, canvas, mr } 或 null（空格）]
   cfg = { area: {道具 id: 等級}, gate: {團體: 等級}, doll: {角色: %}, rank: {角色: 等級} }（沒設的道具／大門算 0、角色等級算 1）
   回 { total, per: [每格 {base, rankPct, rankB, areaPct, areaB, gatePct, dollPct, myB, total, …} 或 null], T, sum: {base, rankB, areaB, gateB, dollB, myB} } */
export function tpPower(P, members, cfg) {
  const slots = members.map((m, i) => (m && m.c ? { m, i } : null)).filter(Boolean);
  const cards = slots.map(x => x.m.c), T = tpTeamInfo(cards);
  const gateMax = {}; (P.gates || []).forEach(g => { gateMax[g[1]] = g[3]; });
  const gate = u => { const t = gateMax[u]; return t ? pctAt(t, clamp(Math.round(+((cfg.gate || {})[u]) || 0), 0, t.length)) : 0; };
  const gateTop = Math.max(0, ...Object.keys(gateMax).map(gate));
  const dollCap = P.dollMax || 10;
  const lvOf = it => clamp(Math.round(+((cfg.area || {})[it[0]]) || 0), 0, it[5].length);
  const per = members.map(() => null);
  slots.forEach(({ m, i }) => {
    const c = m.c, eff = tpEff(P.area, c, T, lvOf), B = tpBase(P, c, m), base = B.b;
    const bsum = base[0] + base[1] + base[2];
    const rk = pctAt(P.rank, clamp(Math.round(+((cfg.rank || {})[c.ch]) || 1), 1, P.rankMax || 999));
    const rankB = base.reduce((s, v) => s + Math.floor(rk * 0.01 * v + EPS), 0);
    const acc = [0, 0, 0]; let areaPct = 0;
    const items = [];
    P.area.forEach(it => {
      const p = tpItemPct(it, c, eff, T, lvOf(it));
      if (p) { areaPct += p; items.push([it[0], p]); for (let k = 0; k < 3; k++) acc[k] += p * 0.01 * base[k]; }
    });
    const areaB = acc.reduce((s, v) => s + Math.floor(v + EPS), 0);
    const gp = c.ch <= 20 ? gate(tpBand(c.ch)) : c.sup && c.sup !== 'piapro' ? gate(c.sup) : gateTop;
    const dp = clamp(Math.round((+((cfg.doll || {})[c.ch]) || 0) * 10) / 10, 0, dollCap);
    const myB = Math.floor(bsum * (gp + dp) / 100 + EPS);
    // 大門與玩偶合起來 floor 一次（遊戲是兩者相加後才乘）；分開顯示時按比例拆，拆出來的兩數加起來還是 myB
    const gateB = gp + dp ? Math.round(myB * gp / (gp + dp)) : 0;
    per[i] = { card: c, base: bsum, lv: B.lv, top: B.top, trained: B.trained, hasEp: B.hasEp, canvas: B.canvas, eff,
      rankPct: rk, rankB, areaPct: Math.round(areaPct * 100) / 100, areaB, items, gatePct: gp, dollPct: dp, myB, gateB, dollB: myB - gateB,
      total: bsum + rankB + areaB + myB };
  });
  const live = per.filter(Boolean), s = k => live.reduce((t, p) => t + p[k], 0);
  return { total: s('total'), per, T, sum: { base: s('base'), rankB: s('rankB'), areaB: s('areaB'), gateB: s('gateB'), dollB: s('dollB'), myB: s('myB'), canvas: s('canvas') } };
}

/* 這隊用得到的區域道具 id（VS 卡的虛擬歌手與支援團體兩種道具都列） */
export function tpRelevant(P, members) {
  const cards = members.filter(m => m && m.c).map(m => m.c), T = tpTeamInfo(cards);
  return P.area.filter(it => cards.some(c => tpUnits(c).some(u => tpItemPct(it, c, u, T, 1) > 0))).map(it => it[0]);
}

/* ---------- 技能 ---------- */
/* 一張卡現在用的技能 id：Bloom Fes 卡特訓後換成另一個技能 */
export const tpSkillId = (c, trained) => (trained && c.sk2 ? c.sk2 : c.sk);
/* 每格的技能實效值（%）。members 同 tpPower；rank = {角色: 等級}。回 [每格 {v, base, parts} 或 null] */
export function tpSkills(P, members, rank) {
  const slots = members.map((m, i) => (m && m.c ? { m, i } : null)).filter(Boolean);
  const units = slots.map(x => tpUnits(x.m.c));
  const full = slots.length === 5;
  const base = slots.map(({ m }, j) => {
    const c = m.c, trained = !!m.trained && tpCanTrain(P, c.rar);
    const sk = P.sk[String(tpSkillId(c, trained))];
    const sl = clamp(Math.round(+m.sl || 4), 1, 4) - 1;
    if (!sk) return { v: 0, parts: { basic: 0 } };
    const [basic, enh, , cr, uc] = sk, parts = { basic: basic[sl] };
    let v = basic[sl];
    if (cr) { const r = Math.round(+((rank || {})[c.ch]) || 1); let x = 0; cr.forEach(([k, vs]) => { if (k <= r) x = Math.max(x, vs[sl]); }); if (x) { parts.cr = x; v += x; } }
    if (enh) {
      const [e, cond] = enh;
      const others = units.filter((u, k) => k !== j && u.includes(cond)).length;
      const all = full && units.every(u => u.includes(cond));
      const x = e * others + (all ? e : 0);
      parts.enh = x; parts.enhUnit = cond; v += x;
    }
    if (uc) {
      const own = c.ch <= 20 ? tpBand(c.ch) : 'piapro';
      const distinct = new Set(units.flat().filter(u => u !== own)).size;
      let x = 0; uc.forEach(([n, vs]) => { if (n <= distinct) x = Math.max(x, vs[sl]); });
      parts.uc = x; parts.ucN = distinct; v += x;
    }
    return { v, parts, sk, sl };
  });
  const out = members.map(() => null);
  slots.forEach(({ i }, j) => {
    const r = base[j], ab = r.sk && r.sk[2];
    let v = r.v;
    if (ab) {
      const rate = ab[0][r.sl], cap = ab[1][r.sl];
      const best = Math.max(0, ...base.filter((x, k) => k !== j).map(x => x.v));
      const x = Math.min(cap, Math.floor(best * rate / 100));
      r.parts.ab = x; r.parts.abCap = cap; v += x;
    }
    out[i] = { v, base: r.v, parts: r.parts };
  });
  return out;
}
/* 實效值與推隊倍率：隊長（第一格）全額，其他四格合計 ÷ 5。lead＝隊長在 vals 的第幾個 */
export function tpMult(vals, lead = 0) {
  const v = vals.map(x => (x ? x.v : 0));
  const L = v[lead] || 0, rest = v.reduce((s, x, i) => (i === lead ? s : s + x), 0);
  const eff = L + rest / 5;
  return { lead: L, rest, eff: Math.round(eff * 100) / 100, mult: Math.round((eff + 100) / 100 * 10000) / 10000 };
}
