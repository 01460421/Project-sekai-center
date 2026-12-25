/* 組隊綜合力與倍率（js/teampow.js）的純函式與 data/team-power(-jp).js 的資料檢查。
   1. 資料形狀：兩服都有角色等級、大門、區域道具、專精、前後篇、畫布、等級上限與技能表。
   2. 綜合力跟 WL3 計算器（js/wl3pow.js 的 wpPower）逐隊對帳：同一張卡、同一組加成，兩邊算出來要一模一樣。
   3. 技能實效值與推隊倍率：幾個固定的例子（團分、混團、吸技、角色等級型）。
   4. VS 卡的大門與團體道具、未滿 5 張不翻倍：固定答案。
   用法：node tests/teampower.mjs   任何一項失敗就 exit 1。 */
import { tpPower, tpRelevant, tpSkills, tpMult, tpTeamInfo, tpMaxLv } from '../js/teampow.js';
import { wpPower } from '../js/wl3pow.js';
let fail = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { fail++; console.log('FAIL ' + m + (x !== undefined ? '：' + JSON.stringify(x).slice(0, 300) : '')); } };
const dec = s => { if (!s) return []; const i = s.indexOf(':'), o = [+s.slice(0, i)]; s.slice(i + 1).split(',').filter(Boolean).forEach(p => { const [d, k] = p.split('x'); for (let j = 0; j < (+k || 1); j++) o.push(o[o.length - 1] + +d); }); return o; };

async function load(sfx) {
  const [T, I, X, C] = await Promise.all(['team-power', 'cards-index', 'cards-extra', 'card-params'].map(f => import('../data/' + f + sfx + '.js')));
  const by = new Map(I.CARDS.map(r => [r[0], r]));
  const card = id => { const r = by.get(id), x = X.CARD_EXTRA[id] || [], p = C.CARD_PARAMS[id] || []; if (!r) return null;
    return { id, ch: r[1], rar: r[2], attr: I.ATTRS[r[3]], sup: r[5] >= 0 ? I.UNITS[r[5]] : '', par: p.map(dec), tr: [x[5] || 0, x[6] || 0, x[7] || 0], sk: x[0], sk2: x[10] || 0 }; };
  return { P: T.TP, card, I };
}

for (const sfx of ['', '-jp']) {
  const { P } = await load(sfx);
  const tag = sfx ? '日服' : '台服';
  ok(P.rank.length >= 50 && P.rank[49] === 5, tag + '：角色等級 Lv50＝5%', P.rank.slice(45));
  ok(P.rankMax >= 100, tag + '：角色等級上限至少 100', P.rankMax);
  ok(P.gates.length === 5 && P.gates.every(g => g[3].length >= 40), tag + '：五扇大門、各至少 Lv40', P.gates.map(g => g[3].length));
  ok(P.area.length >= 50 && P.area.every(a => a[5].length >= 15), tag + '：區域道具至少 50 個、各至少 Lv15', P.area.length);
  ok(['1', '2', '3', '4', '9'].every(k => P.mr[k] && P.mr[k].length === 6 && P.ep[k] && P.canvas[k] && P.lv[k]), tag + '：每個稀有度都有專精、前後篇、畫布、等級上限');
  ok(Object.keys(P.sk).length >= 20 && P.sk['15'] && P.sk['15'][1] && P.sk['23'] && P.sk['23'][2] && P.sk['24'] && P.sk['24'][4], tag + '：技能表有團分、吸技、混團');
}

/* 2. 跟 WL3 計算器對帳：WL3 資料的卡是「滿級、特訓、前後篇」，沒有專精與畫布（各自另外加） */
{
  const W = (await import('../data/wl3-power.js')).WL3P;
  const { P, card } = await load('-jp');
  const units = ['light_sound', 'idol', 'street', 'theme_park', 'school_refusal'];
  const teams = W.events.flatMap(e => e[9].slice(0, 2)).slice(0, 12);
  const cfgs = [
    { area: 20, gate: 40, doll: 2, rank: 50, mr: 5 },
    { area: 15, gate: 20, doll: 0.5, rank: 37, mr: 0 },
    { area: 7, gate: 3, doll: 0, rank: 12, mr: 3 },
  ];
  let checked = 0;
  for (const team of teams) for (const c of cfgs) {
    const cards = team.map(card);
    if (cards.some(x => !x || !x.par[0].length)) continue;
    const area = {}; P.area.forEach(it => { area[it[0]] = it[3] === 'tree' ? 0 : Math.min(c.area, it[5].length); });   // WL3 當時沒有想いの大樹
    const wArea = {}; W.area.forEach(it => { wArea[it[0]] = Math.min(c.area, it[5].length); });
    const gate = Object.fromEntries(units.map(u => [u, c.gate]));
    const doll = {}, rank = {}; cards.forEach(x => { doll[x.ch] = c.doll; rank[x.ch] = c.rank; });
    const members = cards.map(x => ({ c: x, lv: 0, trained: true, ep: true, canvas: true, mr: c.mr }));
    const a = tpPower(P, members, { area, gate, doll, rank });
    const b = wpPower(W, team, { area: wArea, gate, doll, rank, mr: [c.mr, c.mr, c.mr, c.mr, c.mr], areaMax: 20, gateMax: 40, tree: false });
    ok(a.total === b.total, `WL3 對帳：隊伍 ${team.join(',')}（區域道具 Lv${c.area}、門 ${c.gate}、娃 ${c.doll}%、角色等級 ${c.rank}、專精 ${c.mr}）`, { teampow: a.total, wl3pow: b.total, per: a.per.map(p => p.total), wp: b.per.map(p => p.total) });
    checked++;
  }
  ok(checked >= 20, 'WL3 對帳至少 20 組', checked);
}

/* 3. 技能與倍率 */
{
  const { P, card, I } = await load('');
  const mk = (id, o) => Object.assign({ c: card(id), lv: 0, trained: true, ep: true, canvas: true, mr: 5, sl: 4 }, o || {});
  // 團分卡（技能 15～19）：除自己外每位同團 +e，全員同團再 +e
  const enh = I.CARDS.filter(r => r[2] === 4 && r[1] <= 4 && card(r[0]) && P.sk[String(card(r[0]).sk)] && P.sk[String(card(r[0]).sk)][1]).slice(0, 1).map(r => r[0]);
  const ln = I.CARDS.filter(r => r[2] === 4 && r[1] <= 4 && !enh.includes(r[0])).map(r => r[0]);
  if (enh.length) {
    const others = [...new Set(ln.map(id => card(id).ch).filter(ch => ch !== card(enh[0]).ch))].slice(0, 3).map(ch => ln.find(id => card(id).ch === ch));
    const vs = I.CARDS.find(r => r[2] === 4 && r[1] > 20 && r[5] === 0);   // 支援 Leo/need 的 VS 卡
    const team = [enh[0], ...others, vs[0]].map(id => mk(id));
    const sk = P.sk[String(card(enh[0]).sk)], e = sk[1][0];
    const S = tpSkills(P, team, {});
    ok(S[0].v === sk[0][3] + e * 5, '團分：全隊 Leo/need（含支援 VS）＝基本＋5e', { v: S[0].v, basic: sk[0][3], e });
    const mixed = team.slice(0, 4).concat([mk(I.CARDS.find(r => r[2] === 4 && r[1] === 9)[0])]);
    const S2 = tpSkills(P, mixed, {});
    ok(S2[0].v === sk[0][3] + e * 3, '團分：四位同團＋一位外團＝基本＋3e', { v: S2[0].v });
  }
  const M = tpMult([{ v: 150 }, { v: 100 }, { v: 100 }, { v: 100 }, { v: 100 }], 0);
  ok(M.eff === 230 && M.mult === 3.3, '推隊倍率：隊長 150、隊員 4×100 → 實效值 230%、×3.30', M);
  const M2 = tpMult([null, { v: 100 }, null, null, null], 0);
  ok(M2.eff === 20 && M2.mult === 1.2, '推隊倍率：隊長空著只算隊員 ÷ 5', M2);
  ok(tpMaxLv(P, 4, false) === 50 && tpMaxLv(P, 4, true) === 60 && tpMaxLv(P, 9, true) === 60 && tpMaxLv(P, 1, true) === 20, '等級上限：★4 50／特訓 60、生日 60、★1 20');
  ok(tpTeamInfo([{ ch: 21, attr: 'cool', sup: 'idol' }, { ch: 5, attr: 'cool' }]).common === 'idol', '團體判定：支援 MMJ 的 VS 卡跟 MMJ 算同團');
}

/* 4. VS 卡：大門看支援團體（遊戲 wordings 的 MSG_MYSEKAI_GATE_DETAIL_ATTENTION）、團體道具取較高的一邊、未滿 5 張不翻倍（各門、各道具不同級的固定答案） */
{
  const { P, card, I } = await load('');
  const mk = id => ({ c: card(id), lv: 0, trained: true, ep: true, canvas: true, mr: 5, sl: 4 });
  const area = {}; P.area.forEach(it => { area[it[0]] = it[3] === 'unit' && it[4] === 'light_sound' ? 15 : it[3] === 'vs' ? 1 : 0; });
  const cfg = { area, gate: { light_sound: 10, idol: 40 }, doll: {}, rank: {} };
  const rin = tpPower(P, [mk(1203)], Object.assign({}, cfg, { area: {} })).per[0];   // 鏡音鈴，支援 Leo/need
  ok(rin.card.sup === 'light_sound' && rin.base === 39102 && rin.gatePct === 1 && rin.myB === 391, '有支援團體的 VS 卡只吃該團大門：Leo/need Lv10 → 1%、+391', [rin.base, rin.gatePct, rin.myB]);
  const none = I.CARDS.find(r => r[1] > 20 && r[2] === 4 && r[5] < 0) || I.CARDS.find(r => r[1] > 20 && !card(r[0]).sup) || I.CARDS.find(r => r[1] > 20 && card(r[0]).sup === 'piapro');
  ok(none && tpPower(P, [mk(none[0])], cfg).per[0].gatePct === 4, '沒有支援團體的 VS 卡取最高的一扇：4%', none && none[0]);
  const mix = tpPower(P, [mk(1203), mk(1003), mk(949)], cfg).per[0];
  ok(mix.eff === 'light_sound' && mix.areaPct === 15, '混團的 VS 卡：Leo/need 道具 15% 高於音箱 1%，取 15%', [mix.eff, mix.areaPct]);
  const vsA = {}; P.area.forEach(it => { vsA[it[0]] = it[3] === 'vs' ? 15 : 0; });
  ok(tpPower(P, [mk(1203), mk(1003)], Object.assign({}, cfg, { area: vsA })).per[0].eff === 'piapro', '音箱較高時改算虛擬歌手');
  const rel = new Set(tpRelevant(P, [mk(1203), mk(1003)]));
  ok(P.area.filter(it => it[3] === 'vs' || it[4] === 'light_sound').every(it => rel.has(it[0])), '用得到的道具：虛擬歌手與支援團體都列');
  const T1 = tpTeamInfo([card(1203)]);
  ok(!T1.sameUnit && !T1.sameAttr && T1.common, '未滿 5 張不套用同團、同色翻倍', T1);
  const full = tpTeamInfo([1, 2, 3, 4].map(ch => ({ ch, attr: 'cool' })).concat([{ ch: 21, attr: 'cool', sup: 'light_sound' }]));
  ok(full.sameUnit && full.sameAttr && full.all.join() === 'light_sound', '滿 5 張同團同色：翻倍', full);
}

console.log((fail ? 'FAIL' : 'ok  ') + ` 組隊綜合力：${n - fail}/${n} 項通過`);
process.exit(fail ? 1 : 0);
