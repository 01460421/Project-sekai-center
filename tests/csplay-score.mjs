// 全模擬譜面預覽「遊玩模式」計分引擎的回歸測試（不需要瀏覽器）：
//   node tests/csplay-score.mjs
// 直接載入 js/csplay.js 匯出的 SCORE（純函式），檢查：
//   1. 全 Perfect＝music_metas 的封閉式：floor(綜合力 × 4 × (base_score ＋ Σ skill_score[i] × 技能%[i] ÷ 100))，
//      base_score ＝ Σ 權重 × combo 加成 × 等級係數 ÷ Σ權重、skill_score[i] ＝ 同式只加技能窗內的音符
//   2. 判定係數（社群實測 gamerch／appmedia）：Perfect 1、Great 0.7、Good 0.5、Bad 0、Miss 0
//   3. combo 加成：1–99 ×1.00、每 100 加 0.01、1000 以上 ×1.10；Good 以下斷 combo
//   4. 幾種判定混合的分數照逐顆手算
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const g = globalThis, def = (k, v) => Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
const stub = () => new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : stub(), apply: () => stub() });
if (typeof document === 'undefined') def('document', stub());
if (typeof window === 'undefined') def('window', stub());
const SRC = readFileSync(fileURLToPath(new URL('../js/csplay.js', import.meta.url)), 'utf8');
const { SCORE } = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));
const { JCOEF, noteW, comboRate, buildItems, scorer, theory } = SCORE;

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

/* 假譜面：1200 顆（一般、關鍵、Flick、關鍵 Flick、Trace 輪流），每 0.1 秒一顆；外加 50 顆長押隱藏判定 */
const KINDS = [['tap', false], ['tap', true], ['flick', false], ['flick', true], ['trace', false], ['slide', false], ['slide', true]];
const notes = [];
for (let i = 0; i < 1200; i++) { const [k, c] = KINDS[i % KINDS.length]; notes.push({ t: 1 + i * .1, u: i % 12, w: 2, k, c }); }
const hid = []; for (let i = 0; i < 50; i++) hid.push({ t: 1.05 + i * 2, sl: { c: i % 2 === 1 } });
const skT = [10, 30, 50, 70, 90, 110];
const D = { notes, hid, skills: skT.map(t => ({ t })), last: notes[notes.length - 1].t };
const power = 250000, level = 32, skillV = [120, 100, 80, 60, 40, 150];
const team = { power, order: 'seq', cards: [0, 1, 2, 3, 4].map(i => ({ t: 'score', v: i === 0 ? skillV[5] : skillV[i - 1], h: 0, p: 0 })) };
// 計畫：第 1–5 段依序 1–5 號卡（ord[i]），第 6 段隊長（0 號）；這裡直接組好每段的 %
const plan = skT.map((t, i) => ({ i, t0: t, t1: t + 5, ci: 0, type: 'score', v: skillV[i], h: 0, fired: false, pts: 0 }));

/* ---------- 1. 全 Perfect＝封閉式 ---------- */
const items = buildItems(D), sumW = items.reduce((a, it) => a + noteW(it), 0), lf = 1 + (level - 5) * .005;
let base = 0; const sks = [0, 0, 0, 0, 0, 0];
items.forEach((it, n) => {
  const c = n + 1, x = noteW(it) * (1 + Math.min(10, Math.floor(c / 100)) * .01) * lf / sumW;
  base += x; for (let i = 0; i < 6; i++) if (it.t >= plan[i].t0 && it.t < plan[i].t1) sks[i] += x;
});
const closed = Math.floor(power * 4 * (base + sks.reduce((a, s, i) => a + s * skillV[i] / 100, 0)));
const th = theory(D, team, plan, level);
ok(th.score === closed, '全 Perfect：引擎 ' + th.score + ' ＝ music_metas 封閉式 ' + closed);
const noSk = theory(D, team, plan.map(p => Object.assign({}, p, { v: 0 })), level);
ok(noSk.score === Math.floor(power * 4 * base), '沒有技能時＝綜合力 × 4 × base_score（' + noSk.score + '）');

/* ---------- 2. 判定係數與 combo 加成 ---------- */
ok(JCOEF.perfect === 1 && JCOEF.great === .7 && JCOEF.good === .5 && JCOEF.bad === 0 && JCOEF.miss === 0, '判定係數 1／0.7／0.5／0／0');
ok(comboRate(1) === 1 && comboRate(99) === 1 && comboRate(100) === 1.01 && comboRate(250) === 1.02 && comboRate(999) === 1.09 && comboRate(1000) === 1.1 && comboRate(5000) === 1.1, 'combo 加成 1–99 ×1.00、每 100 ＋0.01、1000 起 ×1.10');
ok(noteW({ k: 'tap' }) === 1 && noteW({ k: 'tap', c: true }) === 2 && noteW({ k: 'flick' }) === 1 && noteW({ k: 'flick', c: true }) === 3 && noteW({ k: 'tick' }) === .1 && noteW({ k: 'tick', c: true }) === .2 && noteW({ k: 'hid' }) === .1, '音符權重 1／2、Flick 1／3、中繼 0.1／0.2、隱藏判定 0.1');

/* ---------- 3. 判定混合：照逐顆手算 ---------- */
function hand(gr) {
  let raw = 0, combo = 0; const k = power * 4 / sumW;
  items.forEach((it, n) => {
    const g0 = gr(n); if (g0 === 'perfect' || g0 === 'great') combo++; else combo = 0;
    const sk = plan.find(p => it.t >= p.t0 && it.t < p.t1);
    raw += k * noteW(it) * (1 + Math.min(10, Math.floor(combo / 100)) * .01) * lf * JCOEF[g0] * (1 + (sk ? sk.v : 0) / 100);
  });
  return Math.floor(raw);
}
const mixes = {
  '全 Great': () => 'great',
  '每 10 顆一顆 Great': n => n % 10 === 9 ? 'great' : 'perfect',
  '第 500 顆 Miss（斷 combo）': n => n === 499 ? 'miss' : 'perfect',
  'Good／Bad 混合': n => n % 37 === 0 ? 'good' : n % 53 === 0 ? 'bad' : 'perfect',
};
for (const name in mixes) {
  const sc = scorer(D, team, plan.map(p => Object.assign({}, p, { pts: 0 })), level, sumW);
  items.forEach((it, n) => sc.add(it, mixes[name](n)));
  ok(sc.score === hand(mixes[name]), name + '：' + sc.score);
}
/* 全 Great 沒斷 combo：正好是全 Perfect 的 0.7 倍（同樣的 combo 加成與技能） */
{ const sc = scorer(D, team, plan.map(p => Object.assign({}, p, { pts: 0 })), level, sumW); items.forEach(it => sc.add(it, 'great'));
  ok(Math.abs(sc.raw - th.score * .7) < 1, '全 Great ≈ 全 Perfect × 0.7'); }
/* 一顆 Bad：那顆 0 分、而且斷 combo（後面的 combo 加成重新算） */
{ const a = scorer(D, team, plan.map(p => Object.assign({}, p, { pts: 0 })), level, sumW), b = scorer(D, team, plan.map(p => Object.assign({}, p, { pts: 0 })), level, sumW);
  let vBad = null; items.forEach((it, n) => { a.add(it, 'perfect'); const v = b.add(it, n === 150 ? 'bad' : 'perfect'); if (n === 150) vBad = v; });
  ok(vBad === 0 && b.combo === items.length - 151 && b.score < a.score, 'Bad 0 分並斷 combo'); }

console.log(fails ? '有 ' + fails + ' 項失敗' : '全部通過');
process.exit(fails ? 1 : 0);
