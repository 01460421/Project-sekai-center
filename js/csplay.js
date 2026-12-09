/* ---------- 全模擬譜面預覽的「遊玩模式」（關掉 AUTO 按播放才載：js/chartsim.js 的 startGame） ----------
   用手指（Pointer Events，多點、每個 pointerId 各自追蹤）、鍵盤（12 軌一排鍵，可在設定改）或滑鼠實際打。
   ・觸點 → 軌道：用判定線上的軌道寬度換算（設定的「觸控軌道寬度」可微調），判定線上方「觸控區高度」以上的觸點不收；左右邊緣 14px 不收（避開系統的邊緣返回手勢）。
   ・判定：Perfect／Great／Good／Bad（±50／100／150／200 ms，實際時間；倍速時照比例換成譜面時間），時間沿用延遲校正後的畫面時鐘。
     點擊與長押起點：按下時吃「最早、還在時間窗內、軌道對得上」的一顆，一個觸點同時只吃一顆，所以同軌多指不會互搶。
     Flick：按下（或按住長押）後移動超過門檻、方向相符才算；鍵盤按下就算。Trace：到時間時有手指在那一軌就算 Perfect。
     長押：按住期間的中繼點（含看不到的半拍判定）有人按著就 Perfect；放開手指的時間判終點，按到終點以後一律 Perfect；中途放開再按回去可以接上。
     Good 以下斷 combo。準確率：Perfect 100%、Great 75%、Good 50%、Bad 25%、Miss 0。
   ・防誤觸：遊玩時把畫布搬進蓋滿畫面的遊玩層（掛在 <body> 下），網站其他介面全部隱藏；全螢幕、鎖橫向、Wake Lock（可用時）；
     擋掉捲動、縮放、雙擊、長按選字與右鍵選單。暫停鈕要長按 0.5 秒或兩指同時點。
   用法：import { createGame } from '/js/csplay.js'; st.game = createGame(E); st.game.enter()（E 由 chartsim.js 提供） */
const WIN = [[.05, 'perfect'], [.1, 'great'], [.15, 'good'], [.2, 'bad']];
const BAD = .2, EDGE = 14, FLICK_PX = 26;
const GRADES = ['perfect', 'great', 'good', 'bad', 'miss'];
const GNAME = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', bad: 'BAD', miss: 'MISS' };
const GCOL = { perfect: '#ffe46b', great: '#ff8fd8', good: '#6fe0ff', bad: '#8fa3ff', miss: '#b5b9c8' };
const WEIGHT = { perfect: 1, great: .75, good: .5, bad: .25, miss: 0 };
const svg = d => '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">' + d + '</svg>';
const IC_PAUSE = svg('<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>');

/* ===================== 分數、技能、血量 =====================
   對齊站上計算器（計算中心、控分速查、AI 助手的 estimate_score；js/core.js 的 calcScore）用的 music_metas：
     分數 ＝ floor( 綜合力 × 4 × Σ[ 音符權重 × combo 加成 × 等級係數 × 判定係數 × (1 ＋ 當下技能%) ] ÷ Σ音符權重 )
   全 Perfect 時就是 music_metas 的 (base_score ＋ Σ skill_score_solo[i] × 技能%[i]) × 綜合力 × 4。
   ・音符權重：一般 1／關鍵 2、Flick 1／關鍵 Flick 3、長押頭尾 1／關鍵 2、中繼點與 Trace 0.1／關鍵 0.2、長押每半拍的隱藏判定 0.1
   ・combo 加成：combo 數 1–99 ×1.00，每 100 加 0.01，1000 以上 ×1.10　・等級係數：1 ＋ (等級 − 5) × 0.005
   這幾條是拿官方譜面反推 music_metas（5 首／難度的 base_score 誤差 < 0.03%、六段 skill_score 誤差 < 0.06%）對出來的，不是官方公開的數值。
   ・判定係數：Perfect 1.0／Great 0.9／Good 0.5／Bad 0.25（近似）　・技能：譜面的技能標記（沒有就平均分六段，近似），每段 5 秒；
     第 6 段固定是隊長，1–5 段照設定「隊長優先依序」或「隨機」。判定強化：發動中 Great／Good 算 Perfect。回復：發動時回血。
   ・血量 1000（近似）：Miss −40（中繼、Trace −10）、Bad −20；歸零就失敗（可開不死模式）。 */
const JCOEF = { perfect: 1, great: .9, good: .5, bad: .25, miss: 0 };
const SKDUR = 5, HP0 = 1000;
const noteW = it => { const c = it.c; if (it.k === 'hid') return .1; if (it.k === 'tick' || it.k === 'trace') return c ? .2 : .1; if (it.k === 'flick') return c ? 3 : 1; return c ? 2 : 1; };
const comboRate = n => 1 + Math.min(10, Math.floor(n / 100)) * .01;
const SKN = { score: '加分', judge: '判定強化', heal: '回復' };
export function teamOf(S) {
  const t = S.team || {}, cards = (t.cards || []).slice(0, 5); while (cards.length < 5) cards.push({ t: 'score', v: 100, h: 0, p: 0 });
  const sumP = cards.reduce((a, c) => a + (+c.p || 0), 0);
  return { power: sumP > 0 ? sumP : Math.max(0, +t.power || 0), cards, order: t.order === 'rand' ? 'rand' : 'seq', perCard: sumP > 0 };
}
function skillPlan(D, team, rnd) {
  let ts = D.skills.slice(0, 6).map(k => k.t);
  if (!ts.length) { const a = D.notes.length ? D.notes[0].t : 0, b = D.last; ts = [0, 1, 2, 3, 4, 5].map(i => a + (b - a) * (i + .5) / 6 - SKDUR / 2); }   // 譜面沒有技能標記：平均分六段（近似）
  const ord = [0, 1, 2, 3, 4];
  if (team.order === 'rand') for (let i = 4; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
  return ts.map((t, i) => { const ci = i === 5 ? 0 : ord[i % 5], c = team.cards[ci]; return { i, t0: t, t1: t + SKDUR, ci, type: c.t, v: +c.v || 0, h: +c.h || 0, fired: false, pts: 0 }; });
}
function buildItems(D) {
  const out = [];
  for (const n of D.notes) out.push({ t: n.t, n, u: n.u, w: n.w, k: n.k, c: n.c, dir: n.dir || null, sl: n.slr || null, end: !!n.end, start: !!n.sl });
  for (const h of D.hid) out.push({ t: h.t, k: 'hid', c: h.sl.c, sl: h.sl });
  out.sort((a, b) => a.t - b.t);
  return out;
}
/* 計分器：每判一顆加一次；也用來算「這隊全 Perfect」的理論分（評級用） */
function scorer(D, team, plan, level, sumW) {
  const lf = 1 + (Math.max(5, level || 5) - 5) * .005, k = team.power * 4 / (sumW || 1);
  const o = { raw: 0, combo: 0, curve: [], plan, lf,
    skillAt: t => { for (const p of plan) if (t >= p.t0 && t < p.t1) return p; return null; },
    add(it, g) {
      const sk = o.skillAt(it.t);
      if (g === 'perfect' || g === 'great') o.combo++; else o.combo = 0;
      const v = k * noteW(it) * comboRate(o.combo) * lf * JCOEF[g] * (1 + (sk ? sk.v : 0) / 100);
      o.raw += v; if (sk) sk.pts += v; o.curve.push([it.t, o.raw]); return v;
    },
    get score() { return Math.floor(o.raw); },
  };
  return o;
}
function theory(D, team, plan, level) {
  const items = buildItems(D), sumW = items.reduce((a, it) => a + noteW(it), 0);
  const p2 = plan.map(p => Object.assign({}, p, { pts: 0 })), sc = scorer(D, team, p2, level, sumW);
  for (const it of items) sc.add(it, 'perfect');
  return { score: sc.score, sumW, curve: sc.curve, plan: p2 };
}
const RANKS = [[.9, 'S'], [.75, 'A'], [.6, 'B'], [.45, 'C'], [0, 'D']];
const rankOf = (score, theo) => { const r = theo > 0 ? score / theo : 0; return RANKS.find(x => r >= x[0])[1]; };
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (m, i) => a[i]);   // 整句一個字串（js/i18n.js 整句翻）
const fmtN = n => Math.round(n).toLocaleString('en-US');

/* ===================== 結算畫面（遊玩與自動演奏共用；畫在畫面上的覆蓋層，也能存成圖片） ===================== */
const AL_CURVE = '分數累積曲線（虛線＝這隊全 Perfect 的理論分；色帶＝技能發動）', AL_HIST = '判定時間分佈：左邊偏早（Fast）、右邊偏晚（Late）';
function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function curveSvg(R) {
  const Wd = 560, Ht = 150, t0 = R.t0, t1 = Math.max(R.t0 + 1, R.t1), max = Math.max(1, R.theo, R.score);
  const X = t => ((t - t0) / (t1 - t0) * (Wd - 8) + 4).toFixed(1), Y = v => (Ht - 6 - v / max * (Ht - 14)).toFixed(1);
  const pts = (cv) => { const step = Math.max(1, Math.floor(cv.length / 400)); let d = 'M' + X(t0) + ' ' + Y(0); for (let i = 0; i < cv.length; i += step) d += 'L' + X(cv[i][0]) + ' ' + Y(cv[i][1]); if (cv.length) d += 'L' + X(cv[cv.length - 1][0]) + ' ' + Y(cv[cv.length - 1][1]); return d; };
  let g = '<svg class="csr-curve" viewBox="0 0 ' + Wd + ' ' + Ht + '" role="img" aria-label="' + AL_CURVE + '">';
  for (const p of R.plan) g += '<rect x="' + X(p.t0) + '" y="0" width="' + Math.max(1, X(p.t1) - X(p.t0)).toFixed(1) + '" height="' + Ht + '" fill="' + (p.fired ? 'rgba(127,240,255,.16)' : 'rgba(255,255,255,.05)') + '"/>';
  g += '<path d="' + pts(R.theoCurve) + '" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-dasharray="4 4"/>';
  g += '<path d="' + pts(R.curve) + '" fill="none" stroke="#ffe46b" stroke-width="2.4" stroke-linejoin="round"/>';
  return g + '</svg>';
}
function histSvg(dts) {
  const B = 20, bins = new Array(B).fill(0); for (const d of dts) { const i = Math.floor((d + 200) / 400 * B); if (i >= 0 && i < B) bins[i]++; }
  const mx = Math.max(1, ...bins), Wd = 260, Ht = 70;
  let g = '<svg class="csr-hist" viewBox="0 0 ' + Wd + ' ' + (Ht + 12) + '" role="img" aria-label="' + AL_HIST + '">';
  bins.forEach((v, i) => { const h = v / mx * Ht, x = i * Wd / B; g += '<rect x="' + (x + 1).toFixed(1) + '" y="' + (Ht - h).toFixed(1) + '" width="' + (Wd / B - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + (i < B / 2 ? '#7fd0ff' : '#ff9a7f') + '"/>'; });
  return g + '<line x1="' + Wd / 2 + '" x2="' + Wd / 2 + '" y1="0" y2="' + Ht + '" stroke="#fff" stroke-width="1"/><text x="2" y="' + (Ht + 11) + '" fill="#9fb0d0" font-size="10">FAST −200ms</text><text x="' + (Wd - 2) + '" y="' + (Ht + 11) + '" fill="#9fb0d0" font-size="10" text-anchor="end">+200ms LATE</text></svg>';
}
export function showResult(E, R, act) {
  const box = document.createElement('div'); box.className = 'csr';
  const n = R.stats, badge = R.failed ? '<span class="csr-b fail">LIVE FAILED</span>' : n.miss + n.bad + n.good === 0 ? (n.great === 0 ? '<span class="csr-b ap">ALL PERFECT</span>' : '<span class="csr-b fc">FULL COMBO</span>') : '';
  const log = R.plan.map(p => '<li class="' + (p.fired ? '' : 'off') + '"><b>' + (p.i + 1) + '</b> ' + (p.ci === 0 ? '隊長' : F('第 {0} 張', p.ci + 1)) + ' · ' + SKN[p.type] + ' +' + p.v + '%' + (p.type === 'heal' && p.h ? ' · ' + F('回復 {0}', p.h) : '') + ' · <span>' + (p.fired ? '+' + fmtN(p.pts) : '未發動') + '</span></li>').join('');
  box.innerHTML = '<div class="csr-card"><div class="csr-cols"><div class="csr-l">' +
    '<div class="csr-head"><div><div class="csr-ttl" translate="no">' + esc(R.title) + '</div><div class="csr-sub">' + esc(R.diff) + (R.auto ? ' · 自動演奏' : '') + '</div></div><div class="csr-rank r' + R.rank + '">' + R.rank + '</div></div>' +
    '<div class="csr-score"><small>SCORE</small><b>' + fmtN(R.score) + '</b>' + badge + '</div>' +
    '<div class="csr-grid"><div class="csr-tbl">' + GRADES.map(g => '<span style="color:' + GCOL[g] + '">' + GNAME[g] + '</span><b>' + n[g] + '</b>').join('') +
      '<span>MAX COMBO</span><b>' + n.max + '</b><span>準確率</span><b>' + R.acc.toFixed(2) + '%</b><span>FAST / LATE</span><b>' + n.early + ' / ' + n.late + '</b></div>' +
      '<div>' + histSvg(R.dts) + '<div class="csr-team">隊伍綜合力 <b>' + fmtN(R.power) + '</b>' + (R.power ? '' : '（沒填，分數為 0）') + '<br>技能 ' + R.team.cards.map((c, i) => (i ? '' : '隊長 ') + c.v + '%' + (c.t !== 'score' ? '（' + SKN[c.t] + '）' : '')).join('、') + '<br>理論分（全 Perfect）' + fmtN(R.theo) + '</div></div></div></div><div class="csr-r">' +
    '<div class="csr-sec">分數累積曲線</div>' + curveSvg(R) +
    '<div class="csr-sec">技能發動紀錄</div><ol class="csr-log">' + log + '</ol>' +
    '<p class="csr-note">評級：官方各等級的分數線本站拿不到，改用「這隊全 Perfect 理論分」的比例（S 90%、A 75%、B 60%、C 45%，近似）。</p></div></div>' +
    '<div class="csr-btns"><button type="button" class="p" data-r="retry">重來</button><button type="button" data-r="replay">看重播</button><button type="button" data-r="img">存成圖片</button><button type="button" data-r="exit">離開</button></div></div>';
  box.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-r]'); if (!b) return; const a = b.dataset.r; if (a === 'img') saveImg(E, R); else { box.remove(); if (act[a]) act[a](); } });
  E.stage.appendChild(box); try { box.querySelector('[data-r="retry"]').focus({ preventScroll: true }); } catch (e) {}
  return box;
}
/* 存成圖片：自己在 canvas 上排一張 1200×675 的結算卡 */
function saveImg(E, R) {
  const c = document.createElement('canvas'); c.width = 1200; c.height = 675; const x = c.getContext('2d'), n = R.stats;
  const g = x.createLinearGradient(0, 0, 1200, 675); g.addColorStop(0, '#0b1230'); g.addColorStop(1, '#3a1f5c'); x.fillStyle = g; x.fillRect(0, 0, 1200, 675);
  x.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 0; i < 12; i++) x.fillRect(60 + i * 90, 0, 1, 675);
  const F = (w, s) => w + ' ' + s + 'px Archivo,"Noto Sans TC",system-ui,sans-serif';
  x.fillStyle = '#fff'; x.font = F(800, 40); x.fillText(R.title.slice(0, 40), 60, 90); x.font = F(700, 22); x.fillStyle = '#9fb0d0'; x.fillText(R.diff + (R.auto ? ' · AUTO' : ''), 60, 126);
  x.font = F(900, 150); x.fillStyle = { S: '#ffe46b', A: '#ff8fd8', B: '#6fe0ff', C: '#8fa3ff', D: '#b5b9c8' }[R.rank]; x.textAlign = 'right'; x.fillText(R.rank, 1140, 170); x.textAlign = 'left';
  x.font = F(700, 22); x.fillStyle = '#9fb0d0'; x.fillText('SCORE', 60, 220); x.font = F(900, 84); x.fillStyle = '#fff'; x.fillText(fmtN(R.score), 60, 300);
  const badge = R.failed ? 'LIVE FAILED' : n.miss + n.bad + n.good === 0 ? (n.great === 0 ? 'ALL PERFECT' : 'FULL COMBO') : ''; if (badge) { x.font = F(900, 30); x.fillStyle = '#ffe46b'; x.fillText(badge, 60, 345); }
  x.font = F(800, 26); GRADES.forEach((gr, i) => { x.fillStyle = GCOL[gr]; x.fillText(GNAME[gr], 60 + (i % 3) * 230, 410 + Math.floor(i / 3) * 44); x.fillStyle = '#fff'; x.fillText(String(n[gr]), 210 + (i % 3) * 230, 410 + Math.floor(i / 3) * 44); });
  x.fillStyle = '#fff'; x.fillText('MAX COMBO ' + n.max + '   ACC ' + R.acc.toFixed(2) + '%   FAST ' + n.early + ' / LATE ' + n.late, 60, 500);
  const cx0 = 60, cy0 = 530, cw = 1080, ch = 110, max = Math.max(1, R.theo, R.score), t0 = R.t0, t1 = Math.max(t0 + 1, R.t1);
  x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(cx0, cy0, cw, ch);
  for (const p of R.plan) if (p.fired) { x.fillStyle = 'rgba(127,240,255,.18)'; x.fillRect(cx0 + (p.t0 - t0) / (t1 - t0) * cw, cy0, SKDUR / (t1 - t0) * cw, ch); }
  x.strokeStyle = '#ffe46b'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx0, cy0 + ch); for (const [t, v] of R.curve) x.lineTo(cx0 + (t - t0) / (t1 - t0) * cw, cy0 + ch - v / max * ch); x.stroke();
  x.font = F(600, 18); x.fillStyle = '#9fb0d0'; x.fillText('Power ' + fmtN(R.power) + ' · SEKAI Center · Chart Simulator', 60, 665);
  c.toBlob(b => {
    if (!b) return; const name = 'chartsim-result-' + Date.now() + '.png';
    const file = typeof File !== 'undefined' ? new File([b], name, { type: 'image/png' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: R.title }).catch(() => {}); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }, 'image/png');
}
/* 自動演奏播完：全 Perfect 的結算（技能照設定的隊伍） */
export function autoResult(E, act) {
  const D = E.D, team = teamOf(E.S), plan = skillPlan(D, team, Math.random), th = theory(D, team, plan, E.st.level);
  for (const p of th.plan) p.fired = true;
  const items = buildItems(D), total = items.length;
  const stats = { perfect: total, great: 0, good: 0, bad: 0, miss: 0, max: total, early: 0, late: 0, combo: total, total };
  return showResult(E, { auto: true, title: E.st.title || '', diff: diffLabel(E), score: th.score, theo: th.score, rank: rankOf(th.score, th.score), stats, acc: 100, curve: th.curve, theoCurve: th.curve, plan: th.plan,
    dts: [], power: team.power, team, t0: items.length ? items[0].t : 0, t1: D.last, failed: false }, act);
}
const diffLabel = E => (E.st.diff ? E.st.diff.toUpperCase() : 'CUSTOM') + (E.st.level ? ' ' + E.st.level : '');

export function createGame(E) {
  const st = E.st, cv = E.cv;
  let team = null, plan = [], theo = null, sc = null, hp = HP0, failed = false, dts = [], skBanner = null, resEl = null;
  let layer = null, uiEl = null, items = [], idx = 0, stats = null, t0 = 0, lastT = 0, finished = false, menu = null, res = null, lock = null, off = [];
  const ptrs = new Map();
  let jfx = null, tipUntil = 0;
  const S = () => E.S;
  const rate = () => S().rate || 1;
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); off.push(() => el.removeEventListener(ev, fn, opt)); };

  /* ---------- 判定項目 ---------- */
  function modeOf(it) {
    if (it.k === 'hid' || it.k === 'tick') return 'tick';
    if (it.end) return it.k === 'flick' ? 'flick' : it.k === 'trace' ? 'trace' : 'release';
    if (it.k === 'trace') return 'trace';
    if (it.k === 'flick') return 'flick';
    return 'press';
  }
  function build(from) {
    const D = E.D; t0 = from;
    for (const sl of D.slides) { sl._hd = null; sl._end = null; }
    items = buildItems(D);
    for (const it of items) { it.done = it.t < from - 1e-6; it.m = modeOf(it); if (it.n) it.n.j = it.done; if (it.end && it.sl && it.n) it.sl._end = it; }
    idx = 0; lastT = items.length ? items[items.length - 1].t : 0; finished = false;
    stats = { perfect: 0, great: 0, good: 0, bad: 0, miss: 0, combo: 0, max: 0, total: items.filter(i => !i.done).length, early: 0, late: 0 };
    team = teamOf(S()); plan = skillPlan(D, team, Math.random);
    const th = theory(D, team, plan, st.level); theo = th; sc = scorer(D, team, plan, st.level, th.sumW);
    hp = HP0; failed = false; dts = []; skBanner = null;
    jfx = null; ptrs.clear();
  }
  const laneRange = (it, t) => {
    if (it.sl && (it.m === 'tick' || it.m === 'release')) { const p = E.lanesAt(it.sl, E.D.T.s2t(t)); return p; }
    return [it.u, it.u + it.w];
  };
  const tol = () => .45;
  const inRange = (u, r) => u != null && u >= r[0] - tol() && u <= r[1] + tol();
  const anyIn = r => { for (const p of ptrs.values()) if (inRange(p.u, r)) return p; return null; };

  function judge(it, dt, force) {
    if (it.done) return;
    it.done = true; if (it.n) it.n.j = true;
    const a = Math.abs(dt / rate());
    let g = force || 'miss';
    if (!force) for (const [w, n] of WIN) if (a <= w) { g = n; break; }
    if (!force && g !== 'perfect' && g !== 'miss') dts.push(Math.round(dt / rate() * 1000));
    const sk = sc.skillAt(it.t);
    if (sk && sk.type === 'judge' && (g === 'great' || g === 'good')) g = 'perfect';   // 判定強化：Great／Good 算 Perfect
    stats[g]++; sc.add(it, g);
    if (g === 'miss') hp -= it.k === 'hid' || it.k === 'tick' || it.k === 'trace' ? 10 : 40; else if (g === 'bad') hp -= 20;
    if (hp <= 0) { hp = 0; if (!S().noDie && !failed) { failed = true; setTimeout(finish, 0); } }
    if (g === 'perfect' || g === 'great') { stats.combo++; if (stats.combo > stats.max) stats.max = stats.combo; } else stats.combo = 0;
    if (g !== 'perfect' && g !== 'miss' && !force) { if (dt < 0) stats.early++; else stats.late++; }
    if (g !== 'miss') {
      const r = it.k === 'hid' ? laneRange(it, it.t) : [it.u, it.u + it.w];
      if (S().fx && it.k !== 'hid') E.hitFx({ u: r[0], w: r[1] - r[0], k: it.end && it.k === 'slide' ? 'end' : it.k, c: it.c, dir: it.dir });
      if (S().playSnd && it.k !== 'hid') E.sound(it.k === 'flick' ? 'flick' : it.k === 'tick' ? 'tick' : it.c ? 'crit' : 'tap', it.k === 'trace' ? .55 : 1);
    }
    if (it.k !== 'hid' || g === 'miss') jfx = { g, t: performance.now(), early: !force && g !== 'perfect' && g !== 'miss' ? (dt < 0 ? 'FAST' : 'SLOW') : '' };
  }

  /* ---------- 觸點 → 軌道 ---------- */
  function where(clientX, clientY) {
    const r = cv.getBoundingClientRect(), G = E.G; if (!G || !r.width) return null;
    const x = clientX - r.left, y = clientY - r.top;
    if (x < EDGE || x > r.width - EDGE) return null;
    const kx = E.W() / r.width, ky = E.H() / r.height, cx = x * kx, cy = y * ky;
    const zoneTop = G.judgeY - (G.judgeY - G.topY) * S().touchH / 100;
    if (cy < zoneTop) return null;
    let u = (cx - G.cx) / (G.lu * S().touchW / 100) + 6;
    if (S().mirror) u = 12 - u;
    if (u < -.6 || u > 12.6) return null;
    return { u, cx, cy };
  }
  /* 按下：吃一顆（點擊、長押起點、Flick 先記著等滑動） */
  function press(p, t) {
    let best = null;
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > t + BAD * rate()) break;
      if (it.done || (it.m !== 'press' && !(it.m === 'flick' && !it.end))) continue;
      if (Math.abs(t - it.t) > BAD * rate() || !inRange(p.u, [it.u, it.u + it.w])) continue;
      if ([...ptrs.values()].some(q => q !== p && q.flk === it)) continue;
      best = it; break;
    }
    if (!best) return;
    if (best.m === 'flick') { if (p.key) judge(best, t - best.t); else { p.flk = best; p.ax = p.x; p.ay = p.y; } return; }
    judge(best, t - best.t);
    if (best.start && best.sl) { best.sl._hd = p.id; p.hold = best.sl; }
  }
  function flickDir(dx, dy, dir) {
    const d = Math.hypot(dx, dy); if (d < FLICK_PX) return false;
    const sx = S().mirror ? -dx : dx;
    if (dir === 'left') return sx < -FLICK_PX * .5;
    if (dir === 'right') return sx > FLICK_PX * .5;
    return true;   // 上滑音符：任何方向都算（跟遊戲一樣）
  }
  function moved(p, t) {
    const dx = p.x - p.ax, dy = p.y - p.ay;
    if (p.flk) {
      const it = p.flk;
      if (it.done) { p.flk = null; return; }
      if (flickDir(dx, dy, it.dir)) { judge(it, t - it.t); p.flk = null; p.ax = p.x; p.ay = p.y; }
      return;
    }
    if (Math.hypot(dx, dy) < FLICK_PX) return;
    /* 按住後滑動：長押終點的 Flick，或手指一直放著遇到的 Flick */
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > t + BAD * rate()) break;
      if (it.done || it.m !== 'flick' || Math.abs(t - it.t) > BAD * rate()) continue;
      const mine = it.end ? (it.sl && it.sl._hd === p.id) || inRange(p.u, [it.u, it.u + it.w]) : inRange(p.u, [it.u, it.u + it.w]);
      if (mine && flickDir(dx, dy, it.dir)) { judge(it, t - it.t); p.ax = p.x; p.ay = p.y; return; }
    }
    if (Math.hypot(dx, dy) > FLICK_PX * 3) { p.ax = p.x; p.ay = p.y; }
  }
  function release(p, t) {
    const sl = p.hold;
    if (sl) {
      const it = sl._end;
      if (it && !it.done && it.m === 'release' && t - it.t >= -BAD * rate()) judge(it, Math.min(0, t - it.t) || 0);
      if (sl._hd === p.id) sl._hd = null;
    }
    for (const s of E.D.slides) if (s._hd === p.id) s._hd = null;
  }

  /* ---------- 每一格：Miss、Trace、中繼點、長押接手 ---------- */
  function tick(now) {
    if (!stats || !st.playing) return;
    const D = E.D, R = rate();
    for (const sl of D.slides) {
      if (!sl.active || !sl._end || sl._end.done && sl.t1 < now) continue;
      if (now < sl.t0 - .02 || now > sl.t1 + .05) continue;
      if (sl._hd != null && !ptrs.has(sl._hd)) sl._hd = null;
      if (sl._hd == null && now >= sl.t0) { const p = anyIn(E.lanesAt(sl, D.T.s2t(now))); if (p) { sl._hd = p.id; p.hold = sl; } }
    }
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > now + .05) break;
      if (it.done) continue;
      if (it.m === 'tick') { if (now >= it.t) judge(it, 0, it.sl && (it.sl._hd != null || anyIn(laneRange(it, it.t))) ? 'perfect' : 'miss'); }
      else if (it.m === 'trace') { if (now >= it.t && anyIn([it.u, it.u + it.w])) judge(it, 0, 'perfect'); else if (now > it.t + .1 * R) judge(it, 0, 'miss'); }
      else if (it.m === 'release') { if (now >= it.t && it.sl && it.sl._hd != null) judge(it, 0, 'perfect'); else if (now > it.t + BAD * R) judge(it, 0, 'miss'); }
      else if (now > it.t + BAD * R) judge(it, 0, 'miss');
    }
    while (idx < items.length && items[idx].done) idx++;
    for (const p of plan) if (!p.fired && now >= p.t0 && p.t0 >= t0 - 1e-6) { p.fired = true; skBanner = p; if (p.type === 'heal' && p.h) hp = Math.min(HP0 * 2, hp + p.h); }
    if (!finished && idx >= items.length && now > lastT + .8) finish();
  }

  /* ---------- 畫面：觸控回饋、判定字、combo、準確率 ---------- */
  const acc = () => { const n = GRADES.reduce((a, g) => a + stats[g], 0); return n ? GRADES.reduce((a, g) => a + stats[g] * WEIGHT[g], 0) / n * 100 : 100; };
  function draw(c, pn) {
    const G = E.G, dpr = E.dpr(); if (!G || !stats) return;
    const top = G.judgeY - (G.judgeY - G.topY) * S().touchH / 100, lu = G.lu * S().touchW / 100;
    if (S().touchFb || pn < tipUntil) {
      c.save(); c.setLineDash([6 * dpr, 6 * dpr]); c.strokeStyle = 'rgba(255,255,255,' + (pn < tipUntil ? .5 : .16) + ')'; c.lineWidth = dpr;
      c.beginPath(); c.moveTo(G.cx - lu * 6, top); c.lineTo(G.cx + lu * 6, top); c.stroke(); c.restore();
    }
    if (S().touchFb) for (const p of ptrs.values()) {
      if (p.u == null) continue;
      const L = Math.floor(Math.min(11.999, Math.max(0, p.u))), vu = S().mirror ? 11 - L : L;
      const g = c.createLinearGradient(0, G.judgeY, 0, top); g.addColorStop(0, 'rgba(127,240,255,.28)'); g.addColorStop(1, 'rgba(127,240,255,0)');
      c.fillStyle = g; c.fillRect(G.cx + (vu - 6) * lu, top, lu, G.judgeY - top + 4 * dpr);
      if (!p.key) { c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2 * dpr; c.beginPath(); c.arc(p.cx, p.cy, 20 * dpr, 0, Math.PI * 2); c.stroke(); }
    }
    const W = E.W();
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    if (jfx) {
      const age = (pn - jfx.t) / 520;
      if (age < 1) {
        const k = age < .12 ? 1 + (1 - age / .12) * .25 : 1, sz = Math.round(Math.min(W, E.H()) * .062 * k), y = G.judgeY - (G.judgeY - G.topY) * .3;
        c.globalAlpha = Math.min(1, (1 - age) * 1.6); c.font = '900 ' + sz + 'px Archivo,"Noto Sans TC",system-ui,sans-serif';
        c.lineWidth = Math.max(2, sz * .12); c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(GNAME[jfx.g], G.cx, y); c.fillStyle = GCOL[jfx.g]; c.fillText(GNAME[jfx.g], G.cx, y);
        if (jfx.early) { c.font = '800 ' + Math.round(sz * .34) + 'px Archivo,system-ui,sans-serif'; c.fillStyle = jfx.early === 'FAST' ? '#7fd0ff' : '#ff9a7f'; c.fillText(jfx.early, G.cx, y + sz * .5); }
        c.globalAlpha = 1;
      }
    }
    if (stats.combo >= 2 && S().combo) {
      const sz = Math.round(Math.min(W, E.H()) * .085), y = G.topY + (G.judgeY - G.topY) * .42;
      c.font = '800 ' + sz + 'px Archivo,system-ui,sans-serif'; c.fillStyle = 'rgba(255,255,255,.55)'; c.fillText(String(stats.combo), G.cx, y);
      c.font = '700 ' + Math.round(sz * .26) + 'px Archivo,system-ui,sans-serif'; c.fillStyle = 'rgba(127,240,255,.7)'; c.fillText('COMBO', G.cx, y + sz * .38);
    }
    /* 上方：分數、準確率、血量；左上：技能發動與剩餘時間 */
    const sa = G.sa || { t: 0, l: 0 }, ty = 22 * dpr + sa.t, now = st.now;
    c.font = '800 ' + Math.round(16 * dpr) + 'px "JetBrains Mono",ui-monospace,monospace'; c.fillStyle = '#fff';
    c.fillText(fmtN(sc.score).padStart(9, ' '), W / 2, ty);
    c.font = '700 ' + Math.round(11 * dpr) + 'px "JetBrains Mono",ui-monospace,monospace'; c.fillStyle = 'rgba(255,255,255,.75)';
    c.fillText(acc().toFixed(2) + '%', W / 2, ty + 15 * dpr);
    const bw = Math.min(W * .3, 220 * dpr), bx = W / 2 - bw / 2, by = ty + 22 * dpr, f = Math.min(1, hp / HP0);
    c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(bx, by, bw, 6 * dpr); c.fillStyle = f > .3 ? '#5be38b' : '#ff5a7a'; c.fillRect(bx, by, bw * f, 6 * dpr);
    if (hp > HP0) { c.fillStyle = '#9ff6ff'; c.fillRect(bx, by, bw * Math.min(1, (hp - HP0) / HP0), 6 * dpr); }
    c.font = '600 ' + Math.round(9.5 * dpr) + 'px system-ui,sans-serif'; c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('HP ' + Math.max(0, Math.round(hp)) + (S().noDie ? ' · 不死' : ''), W / 2, by + 17 * dpr);
    const cur = sc.skillAt(now);
    if (cur && cur.fired) {
      const left = Math.max(0, cur.t1 - now), x0 = 10 * dpr + (sa.l || 0), y0 = 58 * dpr + sa.t;
      c.textAlign = 'left'; c.font = '800 ' + Math.round(13 * dpr) + 'px system-ui,sans-serif'; c.fillStyle = '#7ff0ff';
      c.fillText('SKILL ' + (cur.i + 1) + ' · ' + (cur.ci === 0 ? 'LEADER' : 'CARD ' + (cur.ci + 1)) + ' +' + cur.v + '%' + (cur.type === 'judge' ? ' · 判定強化' : cur.type === 'heal' ? ' · 回復' : ''), x0, y0);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(x0, y0 + 6 * dpr, 150 * dpr, 4 * dpr); c.fillStyle = '#7ff0ff'; c.fillRect(x0, y0 + 6 * dpr, 150 * dpr * left / SKDUR, 4 * dpr);
      c.font = '600 ' + Math.round(10 * dpr) + 'px "JetBrains Mono",monospace'; c.fillText(left.toFixed(1) + 's', x0 + 156 * dpr, y0 + 11 * dpr);
      c.textAlign = 'center';
    }
  }

  /* ---------- 遊玩層 ---------- */
  const pd = e => { if (e.cancelable) e.preventDefault(); };
  const inUi = e => !!(e.target && e.target.closest && e.target.closest('.csg-pause,.csg-menu,.csr'));
  function onDown(e) {
    if (inUi(e)) return;
    pd(e);
    if (!st.playing || menuShown()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const w = where(e.clientX, e.clientY); if (!w) return;
    try { layer.setPointerCapture(e.pointerId); } catch (er) {}
    const p = { id: e.pointerId, x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, u: w.u, cx: w.cx, cy: w.cy, flk: null, hold: null };
    ptrs.set(e.pointerId, p); press(p, E.timeAt(e.timeStamp));
  }
  function onMove(e) {
    const p = ptrs.get(e.pointerId); if (!p) return; pd(e);
    p.x = e.clientX; p.y = e.clientY;
    const r = cv.getBoundingClientRect(), G = E.G, kx = E.W() / r.width;
    p.cx = (e.clientX - r.left) * kx; p.cy = (e.clientY - r.top) * (E.H() / r.height);
    let u = (p.cx - G.cx) / (G.lu * S().touchW / 100) + 6; if (S().mirror) u = 12 - u; p.u = u;
    if (st.playing) moved(p, E.timeAt(e.timeStamp));
  }
  function onUp(e) {
    const p = ptrs.get(e.pointerId); if (!p) return; pd(e);
    ptrs.delete(e.pointerId);
    if (st.playing && e.type === 'pointerup') release(p, E.timeAt(e.timeStamp)); else release(p, -1e9);
  }
  /* 鍵盤：12 軌一排鍵 */
  const keyDown = new Set();
  function onKey(e) {
    if (!layer) return;
    if (e.key === 'Escape' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopImmediatePropagation(); if (e.type === 'keydown' && !e.repeat) { if (finished) return; if (menuShown()) resume(); else pause(); } return; }
    const i = (S().keys || '').indexOf(String(e.key).toLowerCase()); if (i < 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const id = 'k' + i;
    if (e.type === 'keydown') {
      if (e.repeat || keyDown.has(id) || !st.playing || menuShown()) return; keyDown.add(id);
      const u = S().mirror ? 12 - (i + .5) : i + .5, G = E.G;
      const p = { id, key: true, x: 0, y: 0, ax: 0, ay: 0, u, cx: G.cx + (i + .5 - 6) * G.lu * S().touchW / 100, cy: G.judgeY, flk: null, hold: null };
      ptrs.set(id, p); press(p, E.timeAt(e.timeStamp));
    } else { keyDown.delete(id); const p = ptrs.get(id); if (p) { ptrs.delete(id); release(p, st.playing ? E.timeAt(e.timeStamp) : -1e9); } }
  }
  /* 暫停鈕：長按 0.5 秒，或兩指同時點 */
  function pauseBtn(b) {
    const down = new Map(); let timer = 0;
    const clear = () => { clearTimeout(timer); timer = 0; b.style.setProperty('--p', '0'); b.classList.remove('hold'); };
    on(b, 'pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); down.set(e.pointerId, performance.now());
      try { b.setPointerCapture(e.pointerId); } catch (er) {}
      if (down.size >= 2) { clear(); down.clear(); pause(); return; }
      b.classList.add('hold'); clearTimeout(timer); timer = setTimeout(() => { down.clear(); clear(); pause(); }, 500);
    });
    const up = e => { down.delete(e.pointerId); if (!down.size) clear(); };
    on(b, 'pointerup', up); on(b, 'pointercancel', up);
    on(b, 'click', e => e.preventDefault());
  }
  const menuShown = () => !!((menu && !menu.hidden) || resEl);
  function card(html) { const d = document.createElement('div'); d.className = 'csg-card'; d.innerHTML = html; return d; }
  function enter() {
    layer = E.shell('game');   // 全螢幕外殼（js/chartsim.js）：搬進蓋滿畫面的遊玩層、隱藏網站介面、Fullscreen API 或仿全螢幕、鎖橫向
    layer.setAttribute('role', 'application'); layer.setAttribute('aria-label', '遊玩中（長按右上角暫停鈕 0.5 秒或兩指同時點來暫停）');
    const ui = document.createElement('div'); ui.className = 'csg-ui';
    ui.innerHTML = '<button type="button" class="csg-pause" aria-label="暫停（長按 0.5 秒或兩指同時點）">' + IC_PAUSE + '</button><div class="csg-tip">長按暫停</div>' +
      '<div class="csg-menu" hidden></div>';
    layer.appendChild(ui); uiEl = ui;
    menu = ui.querySelector('.csg-menu');
    const m = card('<b class="csg-t">暫停</b><button type="button" class="p" data-g="resume">繼續</button><button type="button" data-g="retry">重來</button><button type="button" data-g="exit">離開</button>');
    menu.appendChild(m);
    on(layer, 'click', e => { const b = e.target.closest && e.target.closest('[data-g]'); if (!b) return; const a = b.dataset.g; if (a === 'resume') resume(); else if (a === 'retry') retry(); else if (a === 'exit') exit(); });
    pauseBtn(layer.querySelector('.csg-pause'));
    on(layer, 'pointerdown', onDown); on(layer, 'pointermove', onMove); on(layer, 'pointerup', onUp); on(layer, 'pointercancel', onUp); on(layer, 'lostpointercapture', onUp);
    const tp = e => { if (!inUi(e)) pd(e); };
    on(layer, 'touchstart', tp, { passive: false }); on(layer, 'touchmove', pd, { passive: false }); on(layer, 'touchend', tp, { passive: false });
    on(layer, 'contextmenu', pd); on(layer, 'dblclick', pd); on(layer, 'selectstart', pd); on(layer, 'dragstart', pd);
    on(document, 'gesturestart', pd); on(document, 'gesturechange', pd);
    on(window, 'keydown', onKey, true); on(window, 'keyup', onKey, true);
    on(window, 'resize', () => E.dirtySize());
    on(document, 'visibilitychange', () => { if (document.hidden) { if (st.playing) pause(); } else if (lock === false) wake(); });
    on(window, 'blur', () => { for (const p of [...ptrs.values()]) { ptrs.delete(p.id); release(p, -1e9); } keyDown.clear(); });
    wake();
    E.dirtySize();
    const from = (st.now <= E.startTime() + .05 || st.now >= E.endTime() - .5) ? E.startTime() : Math.max(E.startTime(), st.now - Math.max(1, S().preroll) * rate());
    build(from); E.seekTo(from); tipUntil = performance.now() + 3500;
    E.rawPlay();
  }
  function wake() {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    navigator.wakeLock.request('screen').then(l => { if (!layer) { l.release().catch(() => {}); return; } lock = l; l.addEventListener('release', () => { if (layer) lock = false; }); }).catch(() => {});
  }
  function pause() { if (!layer || finished) return; if (st.playing) E.rawPause(); showMenu(); }
  function showMenu() { if (!layer || finished) return; menu.hidden = false; for (const p of [...ptrs.values()]) { ptrs.delete(p.id); release(p, -1e9); } keyDown.clear(); const b = menu.querySelector('[data-g="resume"]'); try { b.focus({ preventScroll: true }); } catch (e) {} }
  function resume() { if (!layer) return; menu.hidden = true; if (finished) return retry(); E.rawPlay(); }
  function retry() { if (!layer) return; menu.hidden = true; if (resEl) { resEl.remove(); resEl = null; } E.rawPause(); build(t0); E.seekTo(t0); tipUntil = performance.now() + 2000; E.rawPlay(); }
  function finish() {
    if (finished || !layer) return;
    finished = true; E.rawPause(); menu.hidden = true;
    for (const it of items) if (!it.done && failed) { it.done = true; }
    const first = items.find(i => i.t >= t0 - 1e-6);
    resEl = showResult(E, { auto: false, title: st.title || '', diff: diffLabel(E), score: sc.score, theo: theo.score, rank: rankOf(sc.score, theo.score), stats, acc: acc(), curve: sc.curve, theoCurve: theo.curve, plan,
      dts, power: team.power, team, t0: first ? first.t : t0, t1: E.D.last, failed }, { retry, exit, replay: () => { exit(); E.replay(); } });
  }
  function exit(silent) {
    if (!layer) return;
    if (st.playing) E.rawPause();
    off.forEach(f => f()); off = [];
    if (lock) lock.release().catch(() => {}); lock = null;
    if (resEl) { resEl.remove(); resEl = null; }
    uiEl.remove(); layer.removeAttribute('role'); layer.removeAttribute('aria-label'); layer = null; menu = uiEl = null;
    for (const n of E.D ? E.D.notes : []) n.j = false;
    for (const sl of E.D ? E.D.slides : []) sl._hd = null;
    ptrs.clear(); keyDown.clear();
    E.done(silent);
  }
  return {
    enter, tick, draw, exit, pause, resume, retry,
    onEnginePause() { if (!layer) return; if (finished) return; showMenu(); },
    held: sl => sl._hd != null,
    stats: () => stats && Object.assign({}, stats, { acc: acc(), score: sc.score, theo: theo.score, hp, failed, plan: plan.map(p => ({ t0: p.t0, ci: p.ci, v: p.v, type: p.type, fired: p.fired })), finished, menu: !!(menu && !menu.hidden), touches: ptrs.size, items: items.length, left: items.filter(i => !i.done).length }),
  };
}
