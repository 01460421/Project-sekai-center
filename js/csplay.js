/* ---------- 全模擬譜面預覽的「遊玩模式」（關掉 AUTO 按播放才載：js/chartsim.js 的 startGame） ----------
   用手指（有觸控螢幕時用 Touch Events，否則 Pointer Events；多點、每個觸點各自追蹤）、鍵盤（12 軌一排鍵，可在設定改）或滑鼠實際打。
   ・觸點 → 軌道：預設「跟畫面軌道一致」— 遊玩時判定線上的軌道已拉到接近全寬（js/chartsim.js 的 layout），手指按在畫面上哪一軌就是哪一軌，
     最外側兩軌一路延伸到螢幕邊（手機扣左右 8px 防返回手勢的保留區，平板不扣）；也可選「全螢幕寬度」（整個螢幕寬平均分 12 軌）。判定線上方「觸控區高度」以上的觸點不收。
   ・時間：判定一律用輸入事件自己的 event.timeStamp（跟 performance.now 同一個時鐘；在未來或差超過 1 秒就改用現在）換成譜面時間，在 pointerdown 裡當下就判；
     pointermove 用 getCoalescedEvents() 取得每個中間點與時間（Flick、Trace 用）。畫面效果下一格才畫。
   ・判定窗（實際時間，倍速時照比例換成譜面時間）參考官方以 60fps 幀數換算：點擊 Perfect ±2.5 幀（41.7ms）、Great ±5（83.3）、Good ±6.5（108.3）、Bad ±7.5（125）；
     Flick ±3.5／6.5／7.5／8.5 幀（58.3／108.3／125／141.7ms，官方較寬的數值查不到原表，近似）；Trace 只看手指在不在範圍內。
     另有寬鬆（×1.25）／標準／嚴格（×0.8）三檔，以及「前後不對稱」（早按 ×1.15、晚按 ×0.85）。
   ・選音符（防誤吃）：時間窗內「手指底下」（在音符軌道範圍內）的音符優先，其中先選最早該打的、同時的選最近的；手指底下沒有音符時才用軌道邊界寬容（左右各 0.75 軌，可調），
     而且寬容不會去搶另一隻手指正按在上面的音符，手指底下的音符再 0.06 秒就進窗時也不靠寬容吃旁邊的。同一批一起按下的手指先各自收自己底下的，剩下的才用寬容（和弦每指一顆）。
     太早按但沒放開、音符 40ms 內進窗、手指還在那顆的軌道範圍內才算（只在寬容內不算）。一隻手指同時只吃一顆；
     兩指幾乎同時按在同一顆寬音符上時，第二指改吃同一時間、1.5 軌內的另一顆（和弦），不會空按。長押終點只給按著那條長押的手指；Trace、中繼點不吃按鍵。
     Flick（像遊戲一樣鬆）：先按下（放上手指）、再撥；按下後移動超過門檻（0.25 軌寬與 16px 取小、至少 8px；或快速撥動 ≥ 6px）就算，可以在滑出判定帶以後才撥；
     一般 Flick 任何方向都算，左右斜 Flick 方向在 ±70° 內、而且要往箭頭那一側（直直往上仍算，往反側撥不算）；按下後一直到該音符的判定窗結束都能撥，
     時間一律以「撥出去（手指開始動）的那一刻」判（不早於判定窗最早的邊緣），放開的時間不看；按著不撥到窗結束就是 Miss；別的手指按著不撥時，真的在那顆上的另一指可以撥。
     沒先按在那顆上的手指（按著長押滑到終點 Flick 的、滑過來的）要撥得夠快（≥ 0.15px/ms）才算，慢慢漂過去不算；長押終點的 Flick 先扣掉長押本身的橫移，
     跟著斜的長押滑不會被當成撥，長押還在橫移時撥得早最差算 Great。手指停住（80ms 沒動）以後不必放開就能再撥下一顆。
     鍵盤沒有撥的動作：按下就算、照按下時間判；長押終點的 Flick 用按著的鍵在窗內放開，或在終點那一軌另按一鍵。
     剛用這一下打了點擊的手指，手抖不會順便撥到同一時間旁邊的 Flick。
     長押：按住期間的中繼點（含看不到的半拍判定）只看有沒有手指在（Perfect／Miss，不看時機）；按著的手指要跟著長押走，
     離開長押當下位置左右 1.5 軌（再加軌道邊界寬容）就當成放開，滑回來可以再接上（鍵盤的鍵不會動，不看位置）；中途放開 ≤ 100ms（可調）不算斷；
     終點要在它的時間放開：在終點的判定窗內提早放開只會是 Perfect 或 Great（放開的時間先讓一個 Perfect 窗再分級，不會因為早放一點就斷 combo），
     比判定窗還早放開＝照中途放開處理（馬上按回去可以接上，沒接上終點就是 Miss），按到終點以後才放一律 Perfect；放開的時間不列入延遲統計。
     Good 以下斷 combo。準確率：Perfect 100%、Great 75%、Good 50%、Bad 25%、Miss 0。
   ・防誤觸：遊玩時把畫布搬進蓋滿畫面的遊玩層（掛在 <body> 下），網站其他介面全部隱藏；全螢幕、鎖橫向、Wake Lock（可用時）；
     擋掉捲動、縮放、雙擊、長按選字與右鍵選單（暫停選單、結算卡自己可以捲）。暫停鈕點一下就暫停。
   ・暫停：分頁切到背景（倒數中、音源還在解碼時也算）或視窗失去焦點超過 0.15 秒就自動暫停；暫停選單可直接調音符速度與延遲校正，
     繼續、重來時會再要求一次全螢幕（使用者自己退出全螢幕以後）。
   ・A-B 練習：設定面板的「A-B 循環」開著而且設了 A、B 點時只打這一段：從 A 點前的預備時間開始，A 點以前、B 點以後的音符不判也不列入統計與理論分，
     過了 B 點就照平常出結算（不會一直循環），重來回到 A 點。
   ・鍵盤：按著 Ctrl／⌘ 的組合鍵不攔（瀏覽器快捷鍵照常）；按到的字不在軌道鍵裡時改看實體鍵位（Shift、別的輸入法也能打）。
   ・從中間開始：理論分、評級、分數條只算開始點以後的音符；開始點落在技能區間內的那一段當成已發動。
   用法：import { createGame } from '/js/csplay.js'; st.game = createGame(E); st.game.enter()（E 由 chartsim.js 提供） */
/* 判定窗（秒）。「遊戲標準」照音符種類分開、早晚不對稱，數值是社群整理的 60fps 幀數（[早, 晚]，查不到原表的部分為近似）：
     2026/12 對照社群實測（@sin_9210 2025/01、topusuke 2025/12、gamerch、hatena）與 Sonolus 開源重製引擎（Next-SEKAI buckets.py、NonSpicyBurrito windows.ts）修正，非官方數值：
     一般點擊／長押起點 Perfect 2.5／2.5 幀、Great 5／5、Good 6.5／6.5、Bad 7.5／7.5（≈ ±41.7／83.3／108.3／125ms）
     關鍵點擊／關鍵長押起點 Perfect 3.3／3.3 幀、Great 4.5／4.5、Good 6.5、Bad 7.5
     Flick：Perfect 2.5／2.5、Great 6.5／7.5、Good 7.5／9、Bad 9／10；關鍵 Flick 的 Perfect 3.5／3.5，其餘同 Flick
     長押終點（含關鍵、終點 Flick）Perfect 3.5／4、Great 6.5／8、Good 7.5／8.5、Bad 8.5／9（終點 Flick 照終點的窗，方向照 Flick）；
     Trace 只看手指在不在（實質上 Perfect 或 Miss），範圍取 Good 3.5～8 幀（近似，未查證）
   「寬鬆」±60／100／130／160ms、「更寬鬆」±75／120／150／180ms（Flick、Trace、長押終點再寬 20%），「自訂」照寬鬆等比例縮放到指定的 Perfect 窗。 */
const FR = a => a.map(([e, l]) => [e / 60, l / 60]);
/* 網頁補償：觸控、畫面、聲音在瀏覽器裡各多幾毫秒，點擊、Flick 的 Perfect 至少 ±PF 幀（3 幀＝±50ms）、Great 窗放寬 LOOSE 幀（長押終點本來就有提早放開的寬容，不動；2026/12 依玩家回饋「判定鬆一點」） */
const LOOSE = 1, PF = 3, FRL = a => FR(a.map(([e, l], i) => i === 0 ? [Math.max(e, PF), Math.max(l, PF)] : i === 1 ? [e + LOOSE, l + LOOSE] : [Math.max(e, a[1][0] + LOOSE), Math.max(l, a[1][1] + LOOSE)]));
export const GAMEW = { tap: FRL([[2.5, 2.5], [5, 5], [6.5, 6.5], [7.5, 7.5]]), crit: FRL([[3.3, 3.3], [4.5, 4.5], [6.5, 6.5], [7.5, 7.5]]),
  flick: FRL([[2.5, 2.5], [6.5, 7.5], [7.5, 9], [9, 10]]), critFlick: FRL([[3.5, 3.5], [6.5, 7.5], [7.5, 9], [9, 10]]), end: FR([[3.5, 4], [6.5, 8], [7.5, 8.5], [8.5, 9]]), trace: FR([[3.5, 4], [6.5, 8], [7.5, 8], [8.5, 9]]) };
export const TIERS = { easy: [.06, .1, .13, .16], easier: [.075, .12, .15, .18] };
/* 某種音符、某一側（早／晚）的四個窗 */
export function winsOf(S, kind, early) {
  const asym = S.judgeAsym ? (early ? 1.15 : .85) : 1;
  if (S.judgeLv === 'game' || !S.judgeLv) return (GAMEW[kind] || GAMEW.tap).map(w => w[early ? 0 : 1] * asym);
  const base = S.judgeLv === 'custom' ? TIERS.easy.map(w => w * (S.judgePerf || 60) / 60) : (TIERS[S.judgeLv] || TIERS.easy);
  return base.map(w => w * asym * (kind === 'flick' || kind === 'critFlick' || kind === 'trace' || kind === 'end' ? 1.2 : 1));
}
/* 判定帶（像遊戲一樣寬）：上緣是設定的「觸控區高度」（判定線往上、軌道高度的百分比，預設 50%），下緣一路到畫面底邊，只留底邊 BOT px（或手勢條安全區，取大）給系統的主畫面手勢。
   左右保留區：平板（短邊 ≥ 600px）沒有側邊返回手勢，不留；手機留 EDGE px。 */
const BOT = 10, EDGE = 8, PRE = .04, AIM = .06, CLAIM = .12;   // PRE：太早按下、手指沒放開，音符在這段時間內進窗就算打到（像遊戲）；AIM：手指底下的音符再 0.06 秒就進窗時，不靠寬容去吃旁邊的；CLAIM：別的手指剛按下 0.12 秒內、還沒吃東西，它底下的音符不讓寬容搶
/* 長押終點的 Flick（扣掉長押自己的橫移後）要「最近 FLW 秒內、相對長押至少 FLV px/ms」才算撥：跟著長押滑的手指常常落後或慢慢漂（實測 0.1～0.7px/ms），
   以前只要 0.15px/ms、而且從錨點起算，開窗那一刻（早 140ms）就被當成撥了，判成 Great 下限、音效也提早響；真的撥出去的那一下是 1.5～4px/ms */
const FLV = .8, FLW = .06;
const SKIP = {};   // press() 第一輪（只收手指底下的音符）沒收到：等第二輪
/* 不顯示 FAST／SLOW、不算進早晚統計與自動校準的音符種類（像遊戲）：Trace（含關鍵）、Trace Flick（含關鍵；判定照 Flick）、長押中繼點、長押每半拍的隱藏判定。
   鍵是 items 的 k，traceFlick 另外對 tr 旗標（Trace Flick 的 k 是 flick）。要增減只改這裡 */
const NOFL = { trace: 1, traceFlick: 1, tick: 1, hid: 1 }, nofl = it => !!NOFL[it.tr ? 'traceFlick' : it.k];
const GW = ['perfect', 'great', 'good', 'bad'], HIST = .45, LAG = .08;   // LAG：主執行緒忙時觸控事件可能晚到，Miss 晚 0.08 秒才定案（判定仍照事件自己的時間）
const WHY = { band: '帶外', edge: '邊緣', none: '無音符', early: '太早', late: '太晚', noflick: '沒撥', dir: '方向錯' };   // 「顯示漏判原因」的標記
const GRADES = ['perfect', 'great', 'good', 'bad', 'miss'];
const GNAME = { perfect: 'PERFECT', great: 'GREAT', good: 'GOOD', bad: 'BAD', miss: 'MISS' };
const GCOL = { perfect: '#ffe46b', great: '#ff8fd8', good: '#6fe0ff', bad: '#8fa3ff', miss: '#b5b9c8' };
const WEIGHT = { perfect: 1, great: .75, good: .5, bad: .25, miss: 0 };   // 只給結算的「準確率」用（站上自訂的指標，遊戲裡沒有）；分數用下面的 JCOEF
const svg = d => '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">' + d + '</svg>';
const IC_PAUSE = svg('<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>');

/* ===================== 分數、技能、血量 =====================
   對齊站上計算器（計算中心、控分速查、AI 助手的 estimate_score；js/core.js 的 calcScore）用的 music_metas：
     分數 ＝ floor( 綜合力 × 4 × Σ[ 音符權重 × combo 加成 × 等級係數 × 判定係數 × (1 ＋ 當下技能%) ] ÷ Σ音符權重 )
   全 Perfect 時就是 music_metas 的 (base_score ＋ Σ skill_score_solo[i] × 技能%[i]) × 綜合力 × 4。
   ・音符權重：一般 1／關鍵 2、Flick 1／關鍵 Flick 3、長押頭尾 1／關鍵 2、中繼點與 Trace 0.1／關鍵 0.2、長押每半拍的隱藏判定 0.1
   ・combo 加成：combo 數 1–99 ×1.00，每 100 加 0.01，1000 以上 ×1.10　・等級係數：1 ＋ (等級 − 5) × 0.005
   這幾條是拿官方譜面反推 music_metas（5 首／難度的 base_score 誤差 < 0.03%、六段 skill_score 誤差 < 0.06%）對出來的，不是官方公開的數值。
   ・判定係數：Perfect 1.0／Great 0.7／Good 0.5／Bad 0／Miss 0（社群實測：gamerch プロセカ wiki「スコア計算式」、appmedia「スコアの上げ方」都是 100／70／50／0；
     以前寫 Great 0.9、Bad 0.25 沒有出處，已改）。Perfect、Great 接 combo，Good 以下斷 combo。　・技能：譜面的技能標記（沒有就平均分六段，近似），每段 5 秒；
     第 6 段固定是隊長，1–5 段照設定「隊長優先依序」或「隨機」。判定強化：發動中 Great／Good 算 Perfect。回復：發動時回血。
   ・血量 1000（近似）：Miss −40（中繼、Trace −10）、Bad −20；歸零就失敗（可開不死模式）。 */
const JCOEF = { perfect: 1, great: .7, good: .5, bad: 0, miss: 0 };
const SKDUR = 5, HP0 = 1000, PZ = 40;   // PZ：暫停鈕的最小尺寸（CSS px），跟 templates/chartsim.html 的 --pz 下限一致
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
  for (const n of D.notes) out.push({ t: n.t, n, u: n.u, w: n.w, k: n.k, c: n.c, tr: !!n.tr, dir: n.dir || null, sl: n.slr || null, end: !!n.end, start: !!n.sl });
  for (const h of D.hid) out.push({ t: h.t, k: 'hid', c: h.sl.c, sl: h.sl });
  out.sort((a, b) => a.t - b.t);
  return out;
}
/* 計分器：每判一顆加一次；也用來算「這隊全 Perfect」的理論分（評級用） */
function scorer(D, team, plan, level, sumW) {
  const lf = 1 + (Math.max(5, parseFloat(level) || 5) - 5) * .005, /* 等級可能是「29+」這種字串（日服新制官方等級） */ k = team.power * 4 / (sumW || 1);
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
/* from／to：從中間開始、A-B 練習時只加這一段的音符（每顆的分值不變：Σ音符權重仍是整首），評級與分數條才是跟「打得到的那一段」比 */
function theory(D, team, plan, level, from = -Infinity, to = Infinity) {
  const items = buildItems(D), sumW = items.reduce((a, it) => a + noteW(it), 0);
  const p2 = plan.map(p => Object.assign({}, p, { pts: 0 })), sc = scorer(D, team, p2, level, sumW);
  for (const it of items) if (it.t >= from - 1e-6 && it.t <= to + 1e-6) sc.add(it, 'perfect');
  return { score: sc.score, sumW, curve: sc.curve, plan: p2 };
}
const RANKS = [[.9, 'S'], [.75, 'A'], [.6, 'B'], [.45, 'C'], [0, 'D']];   // 評級門檻：遊戲裡每首歌的 S／A／B／C 分數線沒有公開的算式，這裡照「同隊全 Perfect 理論分」的比例近似
/* 給 tests/csplay-score.mjs 用的計分引擎（純函式，不碰 DOM） */
export const SCORE = { JCOEF, noteW, comboRate, buildItems, skillPlan, scorer, theory, rankOf: (s, t) => rankOf(s, t) };
const RCOL = { S: '#ffe46b', A: '#ff8fd8', B: '#6fe0ff', C: '#8fa3ff', D: '#b5b9c8' };
const rankOf = (score, theo) => { const r = theo > 0 ? score / theo : 0; return RANKS.find(x => r >= x[0])[1]; };
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (m, i) => a[i]);   // 整句一個字串（js/i18n.js 整句翻）
const fmtN = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');   // 千分位（不用 toLocaleString：每格都要畫分數）

/* ===================== 結算畫面（遊玩與自動演奏共用；畫在畫面上的覆蓋層，也能存成圖片） ===================== */
const DISC = '本模擬器為粉絲製作的練習工具，與 SEGA／Colorful Palette 無關；數值與判定為近似。';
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
/* 範圍照資料取（至少 ±200ms、每 50ms 一級）：「更寬鬆＋前後不對稱」的 Bad 窗到 248ms，固定 ±200 會把那些丟掉；21 格（奇數）中間那格是 0 附近，畫成白色不算早晚 */
function histSvg(dts) {
  let R0 = 200; for (const d of dts) if (Math.abs(d) >= R0) R0 = Math.ceil((Math.abs(d) + 1) / 50) * 50;
  const B = 21, bins = new Array(B).fill(0); for (const d of dts) bins[Math.floor((d + R0) / R0 / 2 * B)]++;
  const mx = Math.max(1, ...bins), Wd = 260, Ht = 70;
  let g = '<svg class="csr-hist" viewBox="0 0 ' + Wd + ' ' + (Ht + 12) + '" role="img" aria-label="' + AL_HIST + '">';
  bins.forEach((v, i) => { const h = v / mx * Ht, x = i * Wd / B; g += '<rect x="' + (x + 1).toFixed(1) + '" y="' + (Ht - h).toFixed(1) + '" width="' + (Wd / B - 2).toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + (i < 10 ? '#7fd0ff' : i > 10 ? '#ff9a7f' : '#fff') + '"/>'; });
  return g + '<line x1="' + Wd / 2 + '" x2="' + Wd / 2 + '" y1="0" y2="' + Ht + '" stroke="#fff" stroke-width="1"/><text x="2" y="' + (Ht + 11) + '" fill="#9fb0d0" font-size="10">FAST −' + R0 + 'ms</text><text x="' + (Wd - 2) + '" y="' + (Ht + 11) + '" fill="#9fb0d0" font-size="10" text-anchor="end">+' + R0 + 'ms LATE</text></svg>';
}
const judged = n => GRADES.reduce((a, g) => a + n[g], 0);   // LIVE FAILED 時沒打到的音符不列入各級數字：另外標「已判／總數」，看得出打到哪裡
export function showResult(E, R, act) {
  const box = document.createElement('div'); box.className = 'csr';
  const n = R.stats, badge = R.failed ? '<span class="csr-b fail">LIVE FAILED</span>' : n.miss + n.bad + n.good === 0 ? (n.great === 0 ? '<span class="csr-b ap">ALL PERFECT</span>' : '<span class="csr-b fc">FULL COMBO</span>') : '';
  const log = R.plan.map(p => '<li class="' + (p.fired ? '' : 'off') + '"><b>' + (p.i + 1) + '</b> ' + (p.ci === 0 ? '隊長' : F('第 {0} 張', p.ci + 1)) + ' · ' + SKN[p.type] + ' +' + p.v + '%' + (p.type === 'heal' && p.h ? ' · ' + F('回復 {0}', p.h) : '') + ' · <span>' + (p.fired ? '+' + fmtN(p.pts) : '未發動') + '</span></li>').join('');
  box.innerHTML = '<div class="csr-card"><div class="csr-cols"><div class="csr-l">' +
    '<div class="csr-head"><div><div class="csr-ttl" translate="no">' + esc(R.title) + '</div><div class="csr-sub">' + esc(R.diff) + (R.auto ? ' · 自動演奏' : '') + '</div></div><div class="csr-rank r' + R.rank + '">' + R.rank + '</div></div>' +
    '<div class="csr-score"><small>SCORE</small><b>' + fmtN(R.score) + '</b>' + badge + '</div>' +
    '<div class="csr-grid"><div class="csr-tbl">' + GRADES.map(g => '<span style="color:' + GCOL[g] + '">' + GNAME[g] + '</span><b>' + n[g] + '</b>').join('') + (R.failed ? '<span>已判／總數</span><b>' + judged(n) + ' / ' + n.total + '</b>' : '') +
      '<span>MAX COMBO</span><b>' + n.max + '</b><span>準確率</span><b>' + R.acc.toFixed(2) + '%</b><span>FAST / LATE</span><b>' + n.early + ' / ' + n.late + '</b>' + (R.cal && R.cal.n ? '<span>平均偏差</span><b>' + (R.cal.mean >= 0 ? '+' : '') + R.cal.mean.toFixed(1) + ' ms</b><span>標準差</span><b>' + R.cal.sd.toFixed(1) + ' ms</b>' : '') + '</div>' +
      '<div>' + histSvg(R.dts) + '<div class="csr-team">隊伍綜合力 <b>' + fmtN(R.power) + '</b>' + (R.power ? '' : '（沒填，分數為 0）') + '<br>技能 ' + R.team.cards.map((c, i) => (i ? '' : '隊長 ') + c.v + '%' + (c.t !== 'score' ? '（' + SKN[c.t] + '）' : '')).join('、') + '<br>理論分（全 Perfect）' + fmtN(R.theo) + '</div></div></div></div><div class="csr-r">' +
    '<div class="csr-sec">分數累積曲線</div>' + curveSvg(R) +
    '<div class="csr-sec">技能發動紀錄</div><ol class="csr-log">' + log + '</ol>' +
    (R.cal && R.cal.sug != null && R.cal.sug !== R.cal.cur ? '<div class="csr-cal">' + F('建議延遲校正 {0} ms（目前 {1}，本局按鍵的中位數偏{2} {3} ms）', (R.cal.sug > 0 ? '+' : '') + R.cal.sug, R.cal.cur, R.cal.bias > 0 ? '晚' : '早', Math.abs(R.cal.bias).toFixed(1)) + (R.cal.audio ? '' : '<small>' + '沒有音源時延遲校正不影響判定（只影響有音樂時的對齊）' + '</small>') + ' <button type="button" data-r="cal" data-v="' + R.cal.sug + '">' + '套用' + '</button></div>' : '') +
    '<p class="csr-note">評級：官方各等級的分數線本站拿不到，改用「這隊全 Perfect 理論分」的比例（S 90%、A 75%、B 60%、C 45%，近似）。</p><p class="csr-note">' + DISC + '</p></div></div>' +
    '<div class="csr-btns"><button type="button" class="p" data-r="retry">' + (R.auto ? '再看一次' : '重來') + '</button>' + (R.auto ? '' : '<button type="button" data-r="replay">看自動演奏</button>') + '<button type="button" data-r="img">存成圖片</button>' + (act.dg ? act.dg.buttons() : '') + '<button type="button" data-r="exit">離開</button></div></div>';
  box.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-r]'); if (!b) return; const a = b.dataset.r; if (a === 'img') saveImg(E, R); else if (a === 'cal') { if (act.applyOffset) act.applyOffset(+b.dataset.v); b.disabled = true; b.textContent = '已套用'; } else { box.remove(); if (act[a]) act[a](); } });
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
  x.font = F(900, 150); x.fillStyle = RCOL[R.rank]; x.textAlign = 'right'; x.fillText(R.rank, 1140, 170); x.textAlign = 'left';
  x.font = F(700, 22); x.fillStyle = '#9fb0d0'; x.fillText('SCORE', 60, 220); x.font = F(900, 84); x.fillStyle = '#fff'; x.fillText(fmtN(R.score), 60, 300);
  const badge = R.failed ? 'LIVE FAILED  ' + judged(n) + ' / ' + n.total : n.miss + n.bad + n.good === 0 ? (n.great === 0 ? 'ALL PERFECT' : 'FULL COMBO') : ''; if (badge) { x.font = F(900, 30); x.fillStyle = '#ffe46b'; x.fillText(badge, 60, 345); }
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

/* ===================== 判定字與 combo（自繪：每級漸層＋深色描邊＋柔和外光，預先畫成離屏點陣快取，每格只貼圖） ===================== */
const JCOL = { perfect: ['#fffbe0', '#ffd84a', '#ff9a1f', 'rgba(255,196,60,.8)'], great: ['#ffe6f6', '#ff92d9', '#cf4ead', 'rgba(255,120,210,.7)'],
  good: ['#e2fbff', '#76e2ff', '#2b9ed6', 'rgba(90,210,255,.65)'], bad: ['#e8ebff', '#93a5ff', '#5862d2', 'rgba(140,150,255,.55)'], miss: ['#f3f4f8', '#b9bdcc', '#6d7186', 'rgba(0,0,0,0)'],
  FAST: ['#e6f6ff', '#7fd0ff', '#3c97d8', 'rgba(110,190,255,.5)'], SLOW: ['#fff0e8', '#ffa07f', '#e0603c', 'rgba(255,140,100,.5)'] };
const CCOL = { n: ['#ffffff', '#eef4ff', '#b9c8e6', 'rgba(127,240,255,.35)'], fc: ['#effcff', '#94e8ff', '#3db4e6', 'rgba(110,215,255,.6)'], ap: ['#ffc6ee', '#ffffff', '#bff2ff', 'rgba(255,120,215,.6)'] };   // AP 中：粉紅→白→淡青、粉紅外光（照遊戲畫面）
const JFONT = px => '900 ' + px + 'px "CsHud",Archivo,"Noto Sans TC",system-ui,sans-serif', CFONT = JFONT;   // CsHud＝M PLUS 1 Black 子集（js/chartsim.js 的 loadHudFont），接近遊戲內的粗黑字
function sprite(txt, px, col, font) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = font(px);
  const w = Math.ceil(x.measureText(txt).width + px * .9), h = Math.ceil(px * 1.7); c.width = w; c.height = h;
  x.font = font(px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.shadowColor = col[3]; x.shadowBlur = px * .4; x.lineWidth = px * .17; x.strokeStyle = 'rgba(8,12,28,.9)'; x.strokeText(txt, w / 2, h / 2);
  x.shadowBlur = 0; const g = x.createLinearGradient(0, h * .22, 0, h * .78); g.addColorStop(0, col[0]); g.addColorStop(.5, col[1]); g.addColorStop(1, col[2]);
  x.fillStyle = g; x.fillText(txt, w / 2, h / 2);
  return { cv: c, w, h, adv: x.measureText(txt).width };
}
const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

export function createGame(E) {
  const st = E.st, cv = E.cv;
  let team = null, plan = [], theo = null, sc = null, hp = HP0, failed = false, dts = [], offs = [], jlog = [], skBanner = null, resEl = null;
  const lat = { down: [], proc: [], paint: [] }, pendPaint = [];   // 量測：事件→處理、處理耗時、事件→畫面
  let layer = null, uiEl = null, items = [], idx = 0, stats = null, t0 = 0, tS = 0, tB = Infinity, lastT = 0, finished = false, menu = null, res = null, lock = null, off = [];
  const ptrs = new Map();
  let jfx = null, tipUntil = 0, waitEl = null, dg = null;   // dg：診斷記錄（js/csdiag.js，設定打開才載；只讀不改判定）
  const dots = [];   // 「顯示觸控點」：按下的位置與換算到的軌道
  const HUDC = { k: '' }, cfx = { t: 0, ring: 0, breakT: 0, breakN: 0, st: 'n' };
  let rmq = null; try { rmq = matchMedia('(prefers-reduced-motion: reduce)'); } catch (e) {}
  const rm = () => !!(rmq && rmq.matches);   // MediaQueryList 建一次，每格只讀 .matches
  function hudCache(jpx, cpx) {   // 字級改變（換尺寸、設定）才重畫一次
    const k = jpx + '|' + cpx + '|' + !!(E.hudFont && E.hudFont()); if (HUDC.k === k) return HUDC; HUDC.k = k;   // 字型載好後重畫一次
    HUDC.j = {}; for (const g of GRADES) HUDC.j[g] = sprite(GNAME[g], jpx, JCOL[g], JFONT);
    HUDC.fs = { FAST: sprite('FAST', Math.round(jpx * .36), JCOL.FAST, JFONT), SLOW: sprite('SLOW', Math.round(jpx * .36), JCOL.SLOW, JFONT) };
    HUDC.d = {}; for (const st0 in CCOL) { HUDC.d[st0] = []; for (let i = 0; i < 10; i++) HUDC.d[st0].push(sprite(String(i), cpx, CCOL[st0], CFONT)); HUDC['lab' + st0] = sprite('COMBO', Math.round(cpx * .22), CCOL[st0], JFONT); }
    return HUDC;
  }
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
  /* from～to：要判的範圍（A-B 練習時＝A～B；平常 to 是無限大）。範圍外的音符一開始就標成已判：不畫、不判、不列入統計 */
  function build(from, to = Infinity) {
    const D = E.D; t0 = from; tB = to;
    for (const sl of D.slides) { sl._hd = null; sl._end = null; sl._rel = null; }
    items = buildItems(D);
    for (const it of items) { it.done = it.t < from - 1e-6 || it.t > to + 1e-6; it.m = modeOf(it); if (it.n) it.n.j = it.done; if (it.end && it.sl && it.n) it.sl._end = it; }
    idx = 0; lastT = Math.min(to, items.length ? items[items.length - 1].t : 0); finished = false;
    stats = { perfect: 0, great: 0, good: 0, bad: 0, miss: 0, combo: 0, max: 0, total: items.filter(i => !i.done).length, early: 0, late: 0 };
    team = teamOf(S()); plan = skillPlan(D, team, Math.random);
    for (const p of plan) if (p.t0 < from - 1e-6 && p.t1 > from) p.fired = true;   // 開始點落在技能區間內：加成本來就會算進去，紀錄也標成已發動（不補橫幅、不補回復），兩邊才一致
    const th = theory(D, team, plan, st.level, from, to); theo = th; sc = scorer(D, team, plan, st.level, th.sumW);
    hp = HP0; failed = false; dts = []; offs = []; jlog = []; skBanner = null; lat.down.length = lat.proc.length = lat.paint.length = 0; pendPaint.length = 0;
    jfx = null; ptrs.clear(); gone = []; dpq = []; dots.length = 0;
    if (dg) dg.run(from, to);
  }
  const laneRange = (it, t) => {
    if (it.sl && (it.m === 'tick' || it.m === 'release')) { const p = E.lanesAt(it.sl, E.D.T.s2t(t)); return p; }
    return [it.u, it.u + it.w];
  };
  /* 判定窗（秒，實際時間）：種類 × 寬鬆度 × 前後不對稱 */
  const winOf = (kind, early) => winsOf(S(), kind, early);
  const kindOf = it => it.end && it.k !== 'trace' ? 'end' : it.k === 'flick' ? (it.c ? 'critFlick' : 'flick') : it.k === 'trace' ? 'trace' : it.c ? 'crit' : 'tap';   // 長押終點（含終點 Flick）照終點的窗
  const maxEarly = kind => (winOf(kind, true)[kind === 'end' || kind === 'flick' || kind === 'critFlick' ? 3 : 2] + .0002) * rate(),   // 點擊、長押頭、Trace 提早只收到 Good 窗：再早就是「還沒到的音符」，不吃也不判（像遊戲）；Flick 照撥出時間判，按下只是先記著，所以仍收到 Bad 窗；長押終點的提早放開也照 Bad 窗
        maxLate = kind => (winOf(kind, false)[3] + .0002) * rate();
  const MAXW = () => Math.max(maxEarly('critFlick'), maxEarly('flick'), maxEarly('crit'), maxEarly('tap'));
  const gradeOf = (kind, dtChart) => { const real = dtChart / rate(), W = winOf(kind, real < 0), a = Math.abs(real); for (let i = 0; i < 4; i++) if (a <= W[i] + .0002) return GW[i]; /* 邊界含 0.2ms 容差（時間換算的捨入） */ return 'miss'; };
  /* 寬容（軌）：設定的邊界寬容，加上「觸控軌道寬度」超過 100% 的部分（每 100% 左右各多 0.5 軌）。
     以前觸控軌道寬度是把整組軌道以中心放大，150% 時最外側兩軌被推到螢幕外、按邊緣的音符一律偏向中間 1～1.5 軌而漏判；
     現在手指對應的軌道永遠跟畫面一致，這個設定只加寬（或縮窄）每顆音符的判定範圍 */
  const tol = () => Math.max(0, S().laneTol + (S().touchW - 100) / 200);
  const dist = (u, r) => u == null ? 99 : Math.max(0, r[0] - u, u - r[1]);
  const inRange = (u, r, extra) => dist(u, r) <= tol() + (extra || 0);
  /* 手指最近 0.45 秒的軌跡（含 coalesced 的中間點）：Trace 看「這段時間有沒有在範圍內」 */
  /* Trace 放寬：範圍再多 0.5 軌；剛放開的手指（0.5 秒內）走過的點也算，快速點一下、或剛好在 Trace 那一刻放開都不會掉 */
  let gone = [], dpq = [];
  /* 重複觸控：另一隻手指（0.05 秒內同時按下）已經按在同一顆上（吃了或正等著撥）：回傳那顆 */
  function dupOf(p, t) {
    const R = rate();
    for (const q of [...ptrs.values(), ...gone]) {
      if (q === p || q.t0 == null || Math.abs(q.t0 - p.t0) > .05 * R) continue;
      const X = q.flk || q.ate; if (!X) continue;
      if (Math.abs(X.t - t) / R > winOf(kindOf(X), X.t > t)[1]) continue;
      if (dist(p.u, [X.u, X.u + X.w]) <= 0) return X;
    }
    return null;
  }
  const wasIn = (r, ta, tb) => {
    for (const p of ptrs.values()) { if (inRange(p.u, r, .5) && ta <= tb) return p; for (const h of p.hist) if (h[0] >= ta && h[0] <= tb && inRange(h[1], r, .5)) return p; }
    for (const g of gone) { if (g.t1 < ta) continue; if (g.t1 >= ta && inRange(g.u, r, .5)) return g; for (const h of g.hist) if (h[0] >= ta && h[0] <= tb && inRange(h[1], r, .5)) return g; }
    return null;
  };
  const anyIn = (r, extra) => { for (const p of ptrs.values()) if (inRange(p.u, r, extra)) return p; return null; };   // 像遊戲：長押範圍內有手指就算按著（撥過 Flick 的手指也算，撥完不放直接接長押很常見）

  function judge(it, dt, force, by, cap) {
    if (it.done) return;
    it.done = true; if (it.n) it.n.j = true;
    let g = it.g = force || gradeOf(kindOf(it), dt);
    if (cap && g === 'perfect') g = it.g = 'great';   // cap：斜 Flick 方向不對
    const tm = !force && !nofl(it);   // 有早晚可言的判定（見 NOFL）
    if (tm && g !== 'miss' && it.m !== 'release') { const ms = dt / rate() * 1000;   /* 長押終點的放開比按下不準，不拿來算延遲分佈與自動校準 */ dts.push(Math.round(ms)); offs.push(ms); }
    const sk = sc.skillAt(it.t);
    if (sk && sk.type === 'judge' && (g === 'great' || g === 'good')) g = 'perfect';   // 判定強化：Great／Good 算 Perfect
    stats[g]++; sc.add(it, g); jlog.push([+it.t.toFixed(3), it.k, it.u != null ? it.u : -1, g, force ? null : +(dt / rate() * 1000).toFixed(1), by ? by.id : null]);   // 最後一欄：哪隻手指（測試對誤吃用）
    if (dg) dg.judge(it, g, force ? null : dt / rate() * 1000, by);
    if (g === 'miss') hp -= it.k === 'hid' || it.k === 'tick' || it.k === 'trace' ? 10 : 40; else if (g === 'bad') hp -= 20;
    if (hp <= 0) { hp = 0; if (!S().noDie && !failed) { failed = true; setTimeout(finish, 0); } }
    const prevC = stats.combo;
    if (g === 'perfect' || g === 'great') { stats.combo++; if (stats.combo > stats.max) stats.max = stats.combo; } else stats.combo = 0;
    { const tn = performance.now(); if (stats.combo > prevC) { cfx.t = tn; if (stats.combo % 50 === 0) cfx.ring = tn; } else if (prevC >= 2 && !stats.combo) { cfx.breakT = tn; cfx.breakN = prevC; cfx.breakSt = cfx.st; } }
    if (S().vib && g !== 'miss' && it.k !== 'hid' && it.k !== 'tick' && navigator.vibrate) { try { navigator.vibrate(it.k === 'flick' ? 15 : 8); } catch (e) {} }   // 打擊時震動（Android 等支援的裝置）
    if (g !== 'perfect' && g !== 'miss' && tm) { if (dt < 0) stats.early++; else stats.late++; }
    if (g !== 'miss') {
      const r = it.k === 'hid' ? laneRange(it, it.t) : [it.u, it.u + it.w];
      /* 判定成立的當下就出聲（節點已預建）；Miss 不出聲。音色照音符種類：一般、關鍵、Flick（關鍵 Flick 疊關鍵音）、長押頭／尾、中繼點、軌跡 */
      if (S().playSnd && it.k !== 'hid') E.sound(it.k === 'flick' ? (it.c ? 'critFlick' : 'flick') : it.k === 'tick' ? (it.c ? 'tickC' : 'tick') : it.k === 'trace' ? (it.c ? 'traceC' : 'trace') : it.c ? 'crit' : g === 'great' ? 'great' : g === 'good' || g === 'bad' ? 'good' : it.end ? 'end' : 'tap', 1);   // 遊戲音效：一般音符照判定換 Perfect／Great／Good 聲
      if (S().fx && it.k !== 'hid') E.hitFx({ u: r[0], w: r[1] - r[0], k: it.end && it.k === 'slide' ? 'end' : it.k, c: it.c, dir: it.dir, g });
    }
    if (it.k !== 'hid' || g === 'miss') { const tn = performance.now(); jfx = { g, t: tn, light: !!(jfx && jfx.g === 'perfect' && g === 'perfect' && tn - jfx.t < 450), early: tm && g !== 'perfect' && g !== 'miss' ? (dt < 0 ? 'FAST' : 'SLOW') : '' }; }
  }

  /* ---------- 觸點 → 軌道（不在事件裡量版面：用 layout 時存下的畫布位置） ---------- */
  function laneU(clientX) {
    const r = E.rect(), G = E.G; if (!G || !r.width) return null;
    const x = clientX - r.left;
    let u;
    if (S().touchMap === 'lane') { u = (x * E.W() / r.width - G.cx) / G.lu + 6; u = u < 0 ? 0 : u > 12 ? 12 : u; }   // 跟畫面軌道一致：最外側兩軌延伸到螢幕邊
    else { const ed = edge(); u = (x - ed) / (r.width - ed * 2) * 12; }   // 全螢幕寬度：扣掉左右保留區後平均分 12 軌
    if (S().mirror) u = 12 - u;
    return u;
  }
  /* 觸點 → { u, cx, cy }；不收時回 { no: 原因 }（帶外／邊緣），原因給「顯示漏判原因」用 */
  function where(clientX, clientY) {
    const r = E.rect(), G = E.G; if (!G || !r.width) return null;
    const x = clientX - r.left, y = clientY - r.top, ed = edge();
    const cx = x * E.W() / r.width, cy = y * E.H() / r.height;
    if (x < ed || x > r.width - ed || r.height - y < Math.max(BOT, (G.sa ? G.sa.b : 0) / E.dpr())) return { no: WHY.edge, cx, cy };   // 左右保留區、底邊（含手勢條安全區）：從邊緣滑入會叫出系統手勢
    if (cy < zoneTop() || y < 0 || y > r.height) return { no: WHY.band, cx, cy };   // 判定帶上緣以上不收；按下後滑出帶子的 Flick、長押照樣追
    const u = laneU(clientX);
    if (u == null) return { no: WHY.band, cx, cy };
    return { u: u < -.5 ? -.5 : u > 12.5 ? 12.5 : u, cx, cy };
  }
  const zoneTop = () => { const G = E.G; return G.judgeY - (G.judgeY - G.topY) * S().touchH / 100; };
  const edge = () => Math.min(innerWidth, innerHeight) >= 600 ? 0 : EDGE;
  const laneCss = () => { const r = E.rect(), G = E.G; return S().touchMap === 'lane' ? G.lu / E.dpr() : (r.width - edge() * 2) / 12; };
  /* 按下：吃一顆（點擊、長押起點；Flick 先記著等滑動）。
     候選＝時間窗內、還沒判、手指在音符範圍左右各「軌道邊界寬容」內（寬音符整條都算）；先挑最早的，同時的挑最近的；
     最早那顆已經晚到 Great 窗外、後面還有一顆正在 Great 窗內的，改挑後面那顆（不會被上一顆剩下的 Bad 窗搶走）。
     太早按（還沒進窗）但手指沒放開、音符在 PRE 秒內進窗：進窗那一刻算打到（p.pre，見 tick） */
  /* 另一隻手指正按在這顆上（剛按下、還沒吃東西、在音符軌道範圍內，或早按等它進窗）：寬容不去搶 */
  const inside = (p, r) => dist(p.u, r) <= (p.rad ? Math.min(p.rad, .15) : 0);
  function claimed(it, p, t) {
    const r = [it.u, it.u + it.w];
    for (const q of ptrs.values()) if (q !== p && !q.key && (q.pre === it || (!q.ate && !q.hold && t - q.t0 < CLAIM * rate() && inside(q, r)))) return true;
    return false;
  }
  function press(p, t, strict) {
    let best = null, bd = 0, bs = 0, bi = false, bt = 0, bg = false, bgr = false, ba = 0, bdp = 0, alt = null, ad = 0, pre = null, why = WHY.none, aim = false;
    const R = rate(), reach = tol() + (p.rad || 0), armed = it => { for (const q of ptrs.values()) if (q !== p && q.flk === it) return true; return false; };
    /* 手指正踩在判定窗內的 Trace 上（觸點中心在範圍內）：這一下是去碰 Trace 的。旁邊軌道、只靠寬容或觸點半徑碰到的音符，不在 Perfect 窗內就不吃、也不記著等它進窗
       （以前 Trace 後面 0.1 秒緊接隔壁一顆點擊時，碰 Trace 的手指會提早把那顆吃成 Good，真的去打它的手指反而沒東西打） */
    const dup = p.key ? null : dupOf(p, t); let dpend = null; p.dup = dup;
    let trc = false;
    if (!p.key) for (let i = idx; i < items.length; i++) { const it = items[i]; if (it.t > t + MAXW()) break; if (it.m === 'trace' && !it.end && t - it.t >= -winOf('trace', true)[2] * R && t - it.t <= winOf('trace', false)[2] * R && dist(p.u, [it.u, it.u + it.w]) === 0) { trc = true; break; } }
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > t + MAXW() + AIM * R) break;
      if (it.done || (it.m !== 'press' && !(it.m === 'flick' && (!it.end || p.key))) || armed(it)) continue;   // 長押終點的 Flick 只有鍵盤能用按的（鍵盤沒有撥的動作）
      const kind = kindOf(it), dt = t - it.t, r = [it.u, it.u + it.w], d = dist(p.u, r), inn = inside(p, r);
      if (dup && dt / R < -winOf(kind, true)[1]) { if (!dpend && it.m === 'press' && inn && dt >= -maxEarly(kind)) dpend = it; continue; }
      if (trc && d > 0 && Math.abs(dt) / R > winOf(kind, dt < 0)[1]) continue;
      if (dt > maxLate(kind)) { if (d <= reach) why = WHY.late; continue; }
      if (dt < -maxEarly(kind)) {   // 太早按：不吃也不算 Miss；手指底下的才記著等它進窗
        if (inn && dt >= -maxEarly(kind) - AIM * R) { aim = true; why = WHY.early; if (!pre && dt >= -maxEarly(kind) - PRE * R) pre = it; }
        else if (d <= reach && why === WHY.none) why = WHY.early;
        continue;
      }
      if (d <= reach) {   // 觸點大小（pointer 的 width）也算進命中範圍
        if (!inn && (strict || claimed(it, p, t))) continue;
        const dep = inn ? Math.min(p.u - it.u, it.u + it.w - p.u) : -d, dc = Math.abs(p.u - (it.u + it.w / 2)), stale = dt / R > winOf(kind, false)[it.m === 'flick' ? 0 : 1] ? 1 : 0,   /* stale：已經晚過 Great 窗（Flick 是 Perfect 窗：真的要撥的早就按下去了）的讓給窗內的下一顆 */
           tap = it.m === 'press' ? 0 : 1, W = winOf(kind, dt < 0), a = Math.abs(dt) / R, good = a <= W[0], great = a <= W[1];   // good：在 Perfect 窗內
        let take = !best;
        if (best && !!it.tr !== !!best.tr && Math.abs(it.t - best.t) < .05 * R) take = !it.tr;
        else if (best) {
          /* 手指底下的優先；只有寬容內那顆在 Perfect 窗內、底下那顆比它差了 60ms 以上（明顯是在打另一顆）時才讓寬容的 */
          const better = inn !== bi ? inn : inn && (d === 0) !== (bt === 0) ? d === 0 : null;   // 都算底下（觸點半徑內）時，真的蓋在音符上的優先（同上）
          /* 手指正好壓在兩顆的交界（各離邊界半軌內）：位置分不出要打哪顆，照時間 — 離現在近的那顆（以前交界上的手指會吃後面那顆成 Good，前面那顆反而 Miss） */
          if (dep < .5 && dep > -.5 && bdp < .5 && bdp > -.5 && (dep > 0) !== (bdp > 0) && Math.abs(a - ba) > .001) take = a < ba;
          else if (better != null) take = better ? !(bg && a > ba + .06) : good && ba > a + .06;
          else if (stale !== bs && (stale ? bgr : great)) take = stale < bs;
          else if (Math.abs(it.t - best.t) > .001) take = false;   // 同一級裡先到的優先（照時間順序掃，先遇到的就是較早的）
          else if (inn) take = dc < bd;
          else take = d < bt - .01 || (Math.abs(d - bt) <= .01 && (tap < (best.m === 'press' ? 0 : 1) || dc < bd));   // 寬容：離得近的優先，一樣近時點擊優先於 Flick
        }
        if (take) { best = it; bd = dc; bs = stale; bi = inn; bt = d; bg = good; bgr = great; ba = a; bdp = dep; }
      } else if (d <= reach + 1 && !best && !strict) {
        /* 和弦：同一時間的別顆已經被另一指吃掉（兩指按在同一顆寬音符上），這一指改吃旁邊這顆 */
        const chord = items.some(o => o !== it && o.done && Math.abs(o.t - it.t) < .002 && o.m === it.m);
        if (chord && !claimed(it, p, t) && (!alt || d < ad)) { alt = it; ad = d; }
      }
    }
    if (best && !bi && !bgr && aim) best = null;   // 手指底下馬上有音符要來、寬容內這顆也不在 Great 窗內：不靠寬容吃旁邊那顆
    if (strict && !best) return SKIP;
    best = best || (aim ? null : alt);
    if (!best && dpend && !strict) { dpq.push({ p, it: dpend, dt: t - dpend.t }); return null; }
    if (!best) {
      if (pre) { p.pre = pre; if (dg) dg.press(p, 'pre', pre, t); return null; }
      farTap(p, t);
      if (S().missWhy || dg) {
        if (why === WHY.none) for (let i = idx - 1; i >= 0 && items[i].t >= t - .4 * R; i--) { const it = items[i]; if (it.g === 'miss' && it.m === 'press' && dist(p.u, [it.u, it.u + it.w]) <= reach) { why = WHY.late; break; } }
        if (S().missWhy) mark(p.cx, p.cy, why);
        if (dg) dg.press(p, why, null, t);
      }
      return null;
    }
    if (dg) dg.press(p, best.m === 'flick' && !p.key ? 'arm' : 'hit', best, t);
    if (best.m === 'flick') { p.ate = best; if (p.key) judge(best, t - best.t, null, p); else arm(p, best, t, p.x, p.y); return best; }
    hit(p, best, t - best.t);
    return best;
  }
  function arm(p, it, t, x, y) { p.bd = 0; p.flk = it; p.flkT = t; p.ax = x; p.ay = y; p.at = t; p.burst = false; p.slow = null; }
  function hit(p, it, dt) {
    judge(it, dt, null, p); p.ate = it;
    if (it.start && it.sl) { it.sl._hd = p.id; it.sl._rel = null; p.hold = it.sl; }
  }
  /* 漏判原因標記：最多 8 個，0.9 秒淡出 */
  const marks = [];
  function mark(cx, cy, txt) { if (cx == null) return; marks.push({ x: cx, y: cy, txt, t: performance.now() }); if (marks.length > 8) marks.shift(); }
  /* 自動校準用：沒吃到音符的按鍵，找同一軌 ±300ms 內最近的點擊類音符（還沒判的、或已經判 Miss 的）記下偏差，
     延遲差很多（整個窗外）時也算得出建議值 */
  function farTap(p, t) {
    const R = rate(), w = .3 * R; let i = idx, best = null, bd = 1e9;
    while (i > 0 && items[i - 1].t >= t - w) i--;
    for (; i < items.length; i++) {
      const it = items[i]; if (it.t > t + w) break;
      if ((it.done && it.g !== 'miss') || it.end || (it.m !== 'press' && it.m !== 'flick') || nofl(it)) continue;
      if (dist(p.u, [it.u, it.u + it.w]) > tol() + (p.rad || 0)) continue;
      const d = Math.abs(t - it.t); if (d < bd) { bd = d; best = it; }
    }
    if (best) offs.push((t - best.t) / R * 1000);
  }
  /* Flick：輕輕一撥就算 — 位移 ≥ 門檻（0.25 軌寬與 16px 取小，至少 8px），或快速撥動（≥ 6px 且 ≥ 0.3px/ms）；
     一般 Flick（箭頭朝上）任何方向都算（像遊戲），左上／右上的斜 Flick 方向在箭頭 ±90° 內算對；方向不對的（先按在這顆上的手指）照樣算撥到，只是 Perfect 降成 Great（見 moved，社群實測與 Sonolus 重製引擎的做法，非官方）。
     sp（沒先按在這顆上的手指，見 moved）：位移那一條也要 ≥ 0.15px/ms — 慢慢漂過去、放開時手指滾一下不算撥 */
  function flickOk(dx, dy, dir, ms, sp) {
    const d = Math.hypot(dx, dy), thr = Math.max(8, Math.min(16, laneCss() * .25)), v = ms > 0 ? d / ms : 0, vm = sp === true ? .15 : sp || 0;   // sp：true＝0.15px/ms；數字＝自訂最低速度（長押終點 Flick 用 FLV）
    if (!((d >= thr && v >= vm) || (d >= 6 && v >= Math.max(.3, vm)))) return false;
    if (dir !== 'left' && dir !== 'right') return true;
    const sx = S().mirror ? -dx : dx, h = dir === 'left' ? -sx : sx;   // h：往箭頭那一側的水平分量
    return (h - dy) * Math.SQRT1_2 / d >= 0;   // 跟箭頭方向的夾角 ≤ 90°
  }
  /* 找這隻手指現在可以撥的 Flick：時間窗內、手指（或這次滑動起點）在範圍內、沒被別的手指按著；
     長押終點的 Flick 只給按著那條長押的手指（沒人按著時才給範圍內的）；剛打了點擊的手指不撥同一時間的 Flick（手抖不算） */
  function flickFor(p, t) {
    let best = null, bi = false;
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > t + MAXW()) break;
      if (it.done || it.m !== 'flick' || t - it.t > maxLate(kindOf(it)) || t - it.t < -maxEarly(kindOf(it))) continue;
      /* 一般 Flick 只給「在它的判定窗開始之後才按下」的手指（像遊戲：觸控的起點要在窗內）。以前點完點擊的手指放開時順手一滑，
         會把 0.1～0.2 秒後的 Flick 吃成早 150ms 的 Bad，真的去撥的手指沒東西撥。長押終點的 Flick 給按著那條長押的手指，不受這條限制 */
      if (!(it.end && it.sl) && !it.tr && !p.key && p.flk !== it && ((p.t0 < it.t - maxEarly(kindOf(it)) && (p.ate || Math.abs(t - it.t) > winOf('flick', t < it.t)[0] * rate())) || (p.ate && p.ate !== it && p.ate.m === 'press'))) continue;   // 用過的觸控（打過點擊的）不再撥別顆一般 Flick
      if (p.ate && p.ate !== it && p.ate.m === 'flick' && it.t <= p.ate.t + .004) continue;
      if (p.dup && !p.ate && it !== p.dup && !it.tr && !(it.end && it.sl) && (t - it.t) / rate() < -winOf(kindOf(it), true)[0]) continue;   // 連撥只往後接：同一時間的另一顆 Flick 留給別的手指（和弦每指一顆）
      const r = [it.u, it.u + it.w], inn = inside(p, r) || dist(p.au, r) <= 0, near = inRange(p.u, r) || inRange(p.au, r);   // p.au：這次滑動起點的軌道（鍵盤沒有）
      /* 剛打了別顆的手指（0.3 秒內）：只撥真的在它底下的 Flick，不靠寬容去撥隔壁軌那顆（以前打完點擊的手指順手把 0.12 秒後隔壁的 Flick 吃成 Bad，真的去撥的手指沒東西撥） */
      const own = it.end && it.sl && (it.sl._hd === p.id || (p.ate && p.ate.sl === it.sl));   // 自己按著的長押的終點
      if (!own && p.ate && p.ate !== it && !inn && it.t - p.ate.t < .3 * rate()) continue;
      let armed = false; for (const q of ptrs.values()) if (q !== p && q.flk === it) armed = true; if (armed && !inn) continue;   // 別指按著還沒撥：只在寬容內的不搶（和弦每指一顆）；真的在這顆上的可以撥（按著不動的那指不會害它 Miss）
      const mine = it.end && it.sl ? it.sl._hd === p.id || (inRange(p.u, E.lanesAt(it.sl, E.D.T.s2t(t))) && !(p.ate && p.ate.m === 'press' && p.ate.sl !== it.sl)) : near && (inn || !claimed(it, p, t));   // 長押終點：按著的、或現在在長押範圍內的手指都能撥（長押交叉時手指會換邊）
      if (mine && (!best || (inn && !bi) || (inn === bi && it.t < best.t - .001))) { best = it; bi = inn; }
    }
    return best;
  }
  /* Flick 的判定時間＝這一下「開始動」的那一刻，不是位移累積到門檻的那一刻：
     位移要累積 8～16px 才認得出是 Flick，慢一點的手指要 20～40ms，照認出來的時間判會一律偏晚。
     往回找這次撥動裡最早還在快速移動（≥ 0.5px/ms、最多回推 50ms）的取樣點；不早於這次滑動的錨點，也不早於按下。
     兩個取樣點隔超過 34ms（兩格）＝中間手指停著（停著不會有事件，手機瀏覽器還會把頭幾 px 的移動吞掉）：不把整段都當成在動
     （不然按下後停不到 0.1 秒再撥的會照按下時間判），改用這一跳的距離以 1.5px/ms 估起動時刻，最多回推 10ms
     （撥得快的第一格就跳 40px 以上，照距離回推會把踩在拍上的判成早 0.1 秒）。
     fx(t)：跟著長押滑的手指扣掉長押本身的橫移（moved 給），只看「相對於長押」的那一下。 */
  function flickAt(p, t, x, y, fx) {
    const R = rate(); let ts = t, ct = t, cx = x - fx(t), cy = y;   // 目前這個取樣點還沒進 p.hist（moved 之後才 push），所以從它往回接
    for (let i = p.hist.length - 1; i >= 0; i--) {
      const g = p.hist[i]; if (g[0] < p.at) break;
      const dtm = (ct - g[0]) / R * 1000, gx = g[2] - fx(g[0]);
      if (dtm > 0) {
        const d = Math.hypot(cx - gx, cy - g[3]);
        if (dtm > 34) { if (d >= 3) ts = Math.max(g[0], ct - Math.min(10, d / 1.5) / 1000 * R); break; }
        /* 只回推到「真的在撥」的取樣點（≥ 0.5px/ms，最多 50ms）：長押上跟著橫移、點完後手指微微漂移都比這慢，
           以前門檻 0.15px/ms、回推 0.12 秒，會把撥的起點推到太早（長押終點 Flick 一律 -100ms 的 Great、點完同指撥判成 Bad） */
        if (d / dtm < .5 || t - g[0] > .05 * R) break;
        ts = g[0];
      }
      ct = g[0]; cx = gx; cy = g[3];
    }
    return Math.max(ts, p.at);
  }
  /* 每個取樣點（含 coalesced 中間點與放開那一點）都檢查一次。
     錨點＝這次滑動開始的位置：手指停下來（<0.08px/ms 超過 80ms，或 80ms 以上沒有事件＝停著沒動）才換新錨點，所以一次滑動只會觸發一個 Flick；
     停過以後同一隻手指不必放開就能再撥下一顆。
     先按在 Flick 上的手指（p.flk）：位移到門檻就算。沒先按的（按著長押滑到終點 Flick 的、早按沒被記住的、滑過來的）：
     要有速度（flickOk 的 sp），而且長押終點的 Flick 先扣掉長押自己的橫移 — 不然跟著斜的長押滑，一進窗就被當成撥了（判成 Bad／Miss，真的撥的那一下反而沒用）。 */
  function okWin(fl, fx, x, y, t) { const R = rate(), ws = fl.t - maxEarly(kindOf(fl)), X = x - fx(t); for (let i = okWin.h.length - 1; i >= 0; i--) { const h = okWin.h[i]; if (h[0] < ws || h[0] < t - .07 * R) break; if (flickOk(X - h[2] + fx(h[0]), y - h[3], fl.dir, (t - h[0]) / R * 1000, 1)) return true; } return false; }
  function moved(p, x, y, t, last) {
    const R = rate(), pv = p.hist.length ? p.hist[p.hist.length - 1] : null; let jp = 0;
    if (pv && !last) {
      const dtm = (t - pv[0]) / R * 1000, sp = dtm > 0 ? Math.hypot(x - pv[2], y - pv[3]) / dtm : 0;
      if (dtm >= 80) { p.ax = pv[2]; p.ay = pv[3]; p.au = pv[1]; p.at = pv[0]; p.burst = p.flicked = p.chain = false; p.slow = null; jp = 1; }   // 錨點放在停著的那一點：停完後的第一個事件可能已經帶著整段位移
      else if (sp < .08) { if (p.slow == null) p.slow = t; if (t - p.slow >= .08 * R) { p.ax = x; p.ay = y; p.at = t; p.au = p.u; p.burst = p.chain = false; } } else p.slow = null;
    }
    const ms = (t - p.at) / R * 1000;
    const ab = () => 0; let fx = ab, un = 0, fl = p.flk, sv = 0;
    /* 也看最近 70ms（沒先按的 100ms）內的這一下（從這段時間裡任一個取樣點算起）：先慢慢滑了一段再撥的，從起點算的方向會歪掉 */
    /* f：扣掉的橫移（長押終點的 Flick 是長押的位置；ab：不扣，看手指本身） */
    const ok0 = (dir, f) => {
      const X = x - f(t), lb = (sv ? FLW : un ? .1 : .07) * R;
      if ((!sv || t - p.at <= lb) && flickOk(X - p.ax + f(p.at), y - p.ay, dir, ms, sv || un)) return true;
      for (let i = p.hist.length - 1; i >= 0; i--) { const h = p.hist[i]; if (h[0] < t - lb || h[0] <= p.at) break; if (flickOk(X - h[2] + f(h[0]), y - h[3], dir, (t - h[0]) / R * 1000, sv || un)) return true; }
      return false;
    };
    /* 長押終點（sv）：相對長押、跟手指本身都要夠快才算撥 — 手指停著讓長押從底下滑過（相對速度＝長押的橫移）、或手指跟著長押滑（本身速度＝長押的橫移）都不算；
       斜 Flick 的方向相對長押或手指本身對了都算（長押往右滑時往右撥，相對長押可能是往左） */
    const ok = dir => !sv ? ok0(dir, fx) : ok0(null, fx) && ok0(null, ab) && (!dir || ok0(dir, fx) || ok0(dir, ab));
    if (fl && fl.done) { p.flk = null; return; }
    if (!fl && (!p.burst || p.chain) && (fl = flickFor(p, t))) {   // p.chain：剛撥完一顆、同一下還在滑：可以接著撥後面一串（樓梯 Flick）
      un = !(jp && (fl.end || pv[0] > p.t0));   /* 停著以後的第一個事件就跳過門檻＝一格內動了這麼多，本身就夠快（錨點時間是停下來那時，算不出速度）：不然撥一下只來一個事件就放開的會漏判。
         按下後還沒動過的（瀏覽器會把頭幾 px 的移動吞掉，慢慢漂也是一跳）照樣要速度，長押終點的 Flick 除外 */
      if (fl.end && fl.sl) { const sl = fl.sl, k = laneCss() * (S().mirror ? -1 : 1); fx = a => { const r = E.lanesAt(sl, E.D.T.s2t(a)); return (r[0] + r[1]) / 2 * k; }; if (un) sv = FLV; }
    }
    if (fl) {
      /* 一律照「撥出去的那一刻」判（像遊戲：按下只是把手指放上去，動了才判）。回推的起動時刻不早於判定窗的最早邊緣（進窗前就在動：算最早的 Bad，不是 Miss）；
         長押還在橫移時的終點 Flick 不早於 Great 窗 — 跟著滑的手指「什麼時候開始動」本來就不準，不因此斷 combo */
      const wrong = !ok(fl.dir) && (p.flk || (sv && (last || t >= fl.t))) && (fl.dir === 'left' || fl.dir === 'right') && ok();   /* 先按在斜 Flick 上、撥了但方向不對：照樣算撥到，Perfect 降成 Great（不斷 combo）。
         長押終點的斜 Flick（sv）到了終點時間（或放開那一下）還在反方向撥也一樣；終點前的反方向動作（預備動作、跟著長押、別的手指掃過去）不算，等真的那一下 */
      if (wrong && !last && (Math.hypot(x - p.ax, y - p.ay) < 16 || (t - p.t0) / R < .016)) return;   // 斜 Flick：剛按下的頭幾 px 抖動不決定方向，等後面的取樣
      if (wrong || ok(fl.dir)) {
        const W = winOf(kindOf(fl), true);
        let dj = Math.max(flickAt(p, t, x, y, fx), fl.t - W[Math.abs(fx(t) - fx(t - .1 * R)) >= 8 ? 1 : 3] * R) - fl.t;
        if (fl.end && fl.sl && dj < 0) dj = relDt(dj);   // 長押終點的 Flick 跟提早放開一樣給提早寬限（實測：遊戲能 AP 的玩家常比終點早 50～110ms 撥）
        if (fl.tr) dj = Math.max(dj, -winOf('flick', true)[0] * R);
        if (!last && fl.end && fl.sl && !(okWin.h = p.hist, okWin(fl, fx, x, y, t))) { if (!fl._df) fl._df = { dj, wrong, p }; return; }
        if (fl._df && Math.abs(fl._df.dj) < Math.abs(dj)) dj = fl._df.dj;   // Trace Flick：沿著 Trace 滑過來的手指不提早判
        judge(fl, dj, null, p, wrong); p.flk = null; p.burst = p.flicked = p.chain = true; p.ate = fl; for (const q of [...ptrs.values()]) if (q !== p && q.flk === fl) { q.flk = null; if (q.ate === fl) q.ate = null; if (!q.key) press(q, q.t0); } return;
      }
      if (!un) return;
    }
    /* 滑入接續：按著滑進別軌時，那一軌判定窗內的長押起點可以直接吃（像遊戲的滑動接續）；一般點擊不靠滑入觸發，正在按長押的手指也不吃 */
    if (!last && !p.hold && !p.key) {
      for (let i = idx; i < items.length; i++) {
        const it = items[i]; if (it.t > t + MAXW()) break;
        if (it.done || !it.start || !it.sl || it.m !== 'press') continue;
        const dt = t - it.t, kind = kindOf(it); if (dt < -maxEarly(kind) || dt > maxLate(kind) || Math.abs(dt) / R > winOf(kind, dt < 0)[0] || claimed(it, p, t)) continue;   // 滑入只在 Perfect 窗內、而且沒有別的手指剛按在上面
        const rr = [it.u, it.u + it.w], pv = p.hist[p.hist.length - 1]; if (!inRange(p.u, rr) || (pv && inRange(pv[1], rr))) continue;   // 要是「這一步才滑進來」
        judge(it, dt, null, p); it.sl._hd = p.id; it.sl._rel = null; p.hold = it.sl; break;
      }
    }
  }
  /* 長押終點提早放開的分級：放開的時間先讓一個 Perfect 窗再照終點的判定窗分 — Bad 窗與 Perfect 窗的差不比 Great 窗大（各檔寬鬆度都是），
     所以窗內提早放開只會是 Perfect 或 Great，不會因為手指早離開幾十毫秒就 Good／Bad 斷 combo（放開本來就比按下不準）。
     「寬鬆」「自訂」那兩檔的差剛好等於 Great 窗，浮點誤差可能讓最邊緣那一點掉到 Good，所以再夾在 Great 窗內 */
  const relDt = dt => { const W = winOf('end', true), R = rate(); return Math.min(Math.max(dt + W[0] * R, -W[1] * R), 0); };
  function release(p, t) {
    const sl = p.hold;
    if (sl && sl._hd === p.id) {
      const it = sl._end;
      if (it && !it.done && t > -1e8) {
        const dt = t - it.t, k = kindOf(it);
        if (it.m === 'release') {
          if (dt >= -maxEarly(k)) judge(it, relDt(dt), null, p);   // 終點的判定窗內放開：Perfect 或 Great（見 relDt）；晚放不扣
          else sl._rel = t;   // 太早放開：先記著，馬上按回去可以接上
        } else if (p.key && it.m === 'flick' && dt >= -maxEarly(k) && dt <= maxLate(k)) judge(it, dt, null, p);
        else if (it.m === 'flick' && it._df && dt <= maxLate(k)) { const d2 = dt < 0 ? relDt(dt) : dt; judge(it, Math.abs(d2) < Math.abs(it._df.dj) ? d2 : it._df.dj, null, p, it._df.wrong); }   // 鍵盤：按著長押的鍵在終點 Flick 的窗內放開＝撥（鍵盤沒有 moved）
      }
      sl._hd = null; if (sl._rel == null) sl._rel = t;
    }
    for (const s of E.D.slides) if (s._hd === p.id) { s._hd = null; s._rel = t; }
  }

  /* ---------- 每一格：Miss、Trace、中繼點、長押接手 ---------- */
  function tick(now) {
    if (!stats || !st.playing) return;
    const D = E.D, R = rate(), gap = S().holdGap / 1000 * R;
    for (const sl of D.slides) {
      if (!sl.active || (sl._end ? sl._end.done && sl.t1 < now : now > sl.t1 + .05)) continue;   // 沒有判定終點的長押（頭尾都藏起來）也要能接手：中間的隱藏判定點照樣要判
      if (now < sl.t0 - .02 || now > sl.t1 + .05) continue;
      const r = E.lanesAt(sl, D.T.s2t(now)), h = sl._hd != null && ptrs.get(sl._hd);
      /* 按著的手指不見了，或離開長押現在的位置（左右 1.5 軌＋邊界寬容以外）：當成放開（中繼點只看手指在不在）；滑回來可以再接手。鍵盤的鍵不會動，不看位置 */
      if (sl._hd != null && (!h || (!h.key && !inRange(h.u, r, 1.5)))) { sl._hd = null; if (sl._rel == null) sl._rel = now; }
      if (sl._hd == null && now >= sl.t0) {   // 長押接手：範圍內（含寬容）、沒在按別條長押、不是剛打了別顆點擊的手指
        /* 撥過 Flick 的手指照樣能接（遊戲只看手指在不在範圍內）；剛打了別顆點擊的手指 0.12 秒內不搶，除非打的那顆就在這條沒有起點的長押開頭（撥完直接接） */
        const lead = p => !sl.head && p.ate && Math.abs(p.ate.t - sl.t0) < .02 * R;
        for (const p of ptrs.values()) if (inRange(p.u, r, .7) && !(p.hold && p.hold !== sl && p.hold._hd === p.id && now <= p.hold.t1 + .05) && !(p.ate && p.ate.sl !== sl && !lead(p) && now - p.ate.t < CLAIM * R)) { sl._hd = p.id; sl._rel = null; p.hold = sl; break; }
      }
    }
    for (const p of ptrs.values()) if (p.pre) {   // 太早按、手指還沒放開：音符一進窗就算打到（窗的最邊緣）
      const it = p.pre, kind = kindOf(it);
      if (it.done) p.pre = null;
      else if (now >= it.t - maxEarly(kind)) {   // 進窗時手指還在那顆的軌道範圍內才算（只在寬容內不算，免得吃到旁邊的）
        p.pre = null; const tE = it.t - winOf(kind, true)[2] * R;
        if (dg) dg.press(p, inside(p, [it.u, it.u + it.w]) ? 'prehit' : WHY.early, it, now);
        if (!inside(p, [it.u, it.u + it.w])) { if (S().missWhy) mark(p.cx, p.cy, WHY.early); }
        else if (it.m === 'flick' && !p.key) { p.ate = it; arm(p, it, tE, p.x, p.y); }   // 早按的 Flick：先記著，等進窗後真的撥出去，照撥的時間判（不再以窗口最早邊緣判成 Bad）
        else it._pre = { p, dt: tE - it.t };
      }
    }
    dpq = dpq.filter(q => {
      if (q.it.done) return false;
      if (now < q.it.t + winOf(kindOf(q.it), false)[0] * R) return true;
      judge(q.it, q.dt, null, q.p); q.p.ate = q.it;
      if (q.it.start && q.it.sl && ptrs.get(q.p.id) === q.p) { q.it.sl._hd = q.p.id; q.it.sl._rel = null; q.p.hold = q.it.sl; }
      return false;
    });
    const held = sl => sl && (sl._hd != null || (sl._rel != null && now - sl._rel <= gap));
    for (let i = idx; i < items.length; i++) {
      const it = items[i]; if (it.t > now + .05) break;
      if (it._pre && !it.done && now >= it.t + winOf(kindOf(it), false)[0] * R) hit(it._pre.p, it, it._pre.dt);
      if (it.done) continue;
      if (it.m === 'tick') { if (now >= it.t) judge(it, 0, held(it.sl) || anyIn(laneRange(it, it.t), .7) ? 'perfect' : 'miss'); }
      else if (it.m === 'trace') {
        const w = winOf('trace', true)[2] * R;
        if (now >= it.t && wasIn([it.u, it.u + it.w], it.t - w, now)) judge(it, 0, 'perfect');   // Trace：範圍內有手指就 Perfect，不看按下時間
        else if (now > it.t + winOf('trace', false)[2] * R) judge(it, 0, 'miss');
      }
      else if (it.m === 'release') {
        if (now >= it.t && it.sl && it.sl._hd != null) judge(it, 0, 'perfect');   // 按到終點還按著：Perfect（放開的寬限只給中繼點，終點照放開的時間）
        else if (now > it.t + maxLate('end')) { const r = it.sl && it.sl._rel, d = r != null ? r - it.t : -9; judge(it, relDt(d), d < -maxEarly('end') ? 'miss' : null); }   // 手指在終點窗內滑開、斷訊（tick 記下的放開時間）：跟放開一樣分級；比窗還早就沒按著＝Miss
      }
      else if (it.m === 'flick') {   // 按下後一直到判定窗結束都能撥，照撥的時間判
        let am = null; for (const q of ptrs.values()) if (q.flk === it) am = q;
        const dl = it.t + maxLate(kindOf(it)) + LAG * R;
        if (now > dl && it._df) judge(it, it._df.dj, null, it._df.p, it._df.wrong);
        else if (now > dl) { if (am) { am.flk = null; if (dg) dg.press(am, am.bd ? WHY.dir : WHY.noflick, it, now); if (S().missWhy) mark(am.cx, am.cy, am.bd ? WHY.dir : WHY.noflick); } judge(it, 0, 'miss'); }   // 按著沒撥：過了最晚的窗就是 Miss（以前按下後還多給 0.35 秒，而且照按下時間判）
      }
      else if (now > it.t + maxLate(kindOf(it)) + LAG * R) judge(it, 0, 'miss');   // 過了最後的窗才算 Miss（再等 LAG：事件晚到但時間戳在窗內的照樣算）
    }
    while (idx < items.length && items[idx].done) idx++;
    for (const p of plan) if (!p.fired && now >= p.t0 && p.t0 >= t0 - 1e-6) { p.fired = true; skBanner = p; if (p.type === 'heal' && p.h) hp = Math.min(HP0 * 2, hp + p.h); }
    if (!finished && idx >= items.length && now > lastT + .8) finish();
  }

  /* ---------- 畫面：觸控回饋、判定字、combo、準確率 ---------- */
  const acc = () => { const n = GRADES.reduce((a, g) => a + stats[g], 0); return n ? GRADES.reduce((a, g) => a + stats[g] * WEIGHT[g], 0) / n * 100 : 100; };
  function draw(c, pn) {
    const G = E.G, dpr = E.dpr(); if (!G || !stats) return;
    /* 倒數完音源還在解碼（js/chartsim.js 的 play：st.waWait）：畫面停住時在遊玩層顯示「準備音源中…」，不然慢網路像當掉 */
    const wt = !!(waitEl && !st.playing && !cd && st.waWait && !menuShown()); if (waitEl && waitEl.hidden === wt) waitEl.hidden = !wt;
    const now0 = performance.now(); while (pendPaint.length) { lat.paint.push(now0 - pendPaint.shift()); if (lat.paint.length > 400) lat.paint.shift(); }
    if (dg) dg.frame(pn);
    const top = zoneTop(), lu = G.lu, full = S().touchMap !== 'lane', W0 = E.W(), ex = edge() * E.W() / (E.rect().width || 1);
    if (S().touchFb || pn < tipUntil) {
      c.save(); c.setLineDash([6 * dpr, 6 * dpr]); c.strokeStyle = 'rgba(255,255,255,' + (pn < tipUntil ? .5 : .16) + ')'; c.lineWidth = dpr;
      c.beginPath(); if (full) { c.moveTo(ex, top); c.lineTo(W0 - ex, top); } else { c.moveTo(G.cx - lu * 6, top); c.lineTo(G.cx + lu * 6, top); } c.stroke(); c.restore();
    }
    if (S().touchGrid) {   // 顯示觸控區：淡淡的判定帶與分隔線（觸點實際換算成哪一軌）
      const bot = E.H() - Math.max(BOT * dpr, G.sa ? G.sa.b : 0);
      c.save(); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(ex, top, W0 - ex * 2, bot - top);
      c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = dpr; c.beginPath();
      for (let i = 0; i <= 12; i++) { const x = full ? ex + (W0 - ex * 2) * i / 12 : G.cx + (i - 6) * lu; c.moveTo(x, top); c.lineTo(x, bot); }
      c.moveTo(ex, bot); c.lineTo(W0 - ex, bot); c.stroke(); c.restore();
    }
    if (S().touchFb && ptrs.size) {
      const tw = full ? (W0 - ex * 2) / 12 : lu, x0 = full ? ex : G.cx - 6 * tw, gk = G.judgeY + '|' + top;
      if (HUDC.gk !== gk) { HUDC.gk = gk; HUDC.gg = c.createLinearGradient(0, G.judgeY, 0, top); HUDC.gg.addColorStop(0, 'rgba(127,240,255,.28)'); HUDC.gg.addColorStop(1, 'rgba(127,240,255,0)'); }
      for (const p of ptrs.values()) {
      if (p.u == null) continue;
      const L = Math.floor(Math.min(11.999, Math.max(0, p.u))), vu = S().mirror ? 11 - L : L;   // 手指換算到的那一軌發亮（觸控的軌道位置＝手指底下；長押時跟著手指走）
      c.fillStyle = HUDC.gg; c.fillRect(x0 + vu * tw, top, tw, G.judgeY - top + 4 * dpr);
      if (!p.key) { c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 2 * dpr; c.beginPath(); c.arc(p.cx, p.cy, 20 * dpr, 0, Math.PI * 2); c.stroke(); }
      }
    }
    if (dots.length) {   // 顯示觸控點：按下的位置（十字）、換算到的那一軌（黃色帶）與軌道編號／u；不收的寫原因。0.8 秒淡出
      const tw = full ? (W0 - ex * 2) / 12 : lu, x0 = full ? ex : G.cx - 6 * tw, bot = E.H() - Math.max(BOT * dpr, G.sa ? G.sa.b : 0), r = 14 * dpr;
      c.save(); c.font = '700 ' + Math.round(12 * dpr) + 'px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.lineWidth = 2 * dpr;
      for (let i = dots.length - 1; i >= 0; i--) {
        const d = dots[i], a = 1 - (pn - d.t) / 800; if (a <= 0) { dots.splice(i, 1); continue; }
        c.globalAlpha = a;
        if (d.u != null) { const L = Math.floor(Math.min(11.999, Math.max(0, d.u))), vu = S().mirror ? 11 - L : L; c.fillStyle = 'rgba(255,214,90,.2)'; c.fillRect(x0 + vu * tw, top, tw, bot - top); }
        c.strokeStyle = d.u != null ? '#ffd65a' : '#ff6b8a'; c.beginPath(); c.moveTo(d.x - r, d.y); c.lineTo(d.x + r, d.y); c.moveTo(d.x, d.y - r); c.lineTo(d.x, d.y + r); c.stroke();
        c.fillStyle = 'rgba(0,0,0,.6)'; const tw2 = d.w || (d.w = c.measureText(d.txt).width + 8 * dpr); c.fillRect(d.x - tw2 / 2, d.y - r - 19 * dpr, tw2, 17 * dpr); c.fillStyle = '#fff'; c.fillText(d.txt, d.x, d.y - r - 4 * dpr);
      }
      c.restore();
    }
    if (marks.length) {   // 漏判原因：手指位置的小圈＋原因
      c.save(); c.font = '700 ' + Math.round(12 * dpr) + 'px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom'; c.lineWidth = 2 * dpr;
      for (let i = marks.length - 1; i >= 0; i--) {
        const m = marks[i], a = 1 - (pn - m.t) / 900; if (a <= 0) { marks.splice(i, 1); continue; }
        c.globalAlpha = a; c.strokeStyle = '#ff6b8a'; c.beginPath(); c.arc(m.x, m.y, 14 * dpr, 0, Math.PI * 2); c.stroke();
        c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(m.x - 22 * dpr, m.y - 34 * dpr, 44 * dpr, 17 * dpr); c.fillStyle = '#fff'; c.fillText(m.txt, m.x, m.y - 19 * dpr);
      }
      c.restore();
    }
    const W = E.W();
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    /* 判定字：出現時 120ms 放大回彈（ease-out-back），之後淡出上飄；連續 Perfect 只輕輕脈動；減少動態時不動 */
    const jpx = Math.max(12, Math.round(Math.min(W, E.H()) * .058 * S().jdgSize / 100)), cpx = Math.max(14, Math.round((G.game ? G.comboSz : Math.min(W, E.H()) * .085) * S().comboSize / 100)), H = hudCache(jpx, cpx), still = rm();
    if (jfx && S().jdgShow) {
      const age = pn - jfx.t;
      if (age < 620) {
        const sp = H.j[jfx.g], k = still ? 1 : age < 120 ? (jfx.light ? .93 + .07 * easeOutBack(age / 120) : .55 + .45 * easeOutBack(age / 120)) : 1;
        const a = age < 360 ? 1 : 1 - (age - 360) / 260, rise = still ? 0 : Math.max(0, age - 220) / 400 * jpx * .45;
        const y = (G.game ? G.jdgY + (G.judgeY - G.topY) * .3 : G.judgeY) - (G.judgeY - G.topY) * S().jdgY / 100 - rise;   // 遊戲配置：預設（30%）在畫面高 61.7%
        c.globalAlpha = Math.max(0, a); c.drawImage(sp.cv, G.cx - sp.w * k / 2, y - sp.h * k / 2, sp.w * k, sp.h * k);
        if (jfx.early) { const f = H.fs[jfx.early]; c.drawImage(f.cv, G.cx - f.w / 2, y + sp.h * .38, f.w, f.h); }
        c.globalAlpha = 1;
      }
    }
    /* Combo：等寬粗體＋描邊＋外光；+1 小脈動、每 50 一次光圈；AP 中粉紅到淡青的漸層、FC 中淡藍；斷掉時舊數字淡出 */
    const sumBad = stats.good + stats.bad + stats.miss, cst = sumBad === 0 ? (stats.great === 0 ? 'ap' : 'fc') : 'n'; cfx.st = cst;
    const comboAt = (n, stK, alpha, scale, dy) => {
      const ds = String(n).split('').map(ch => H.d[stK][+ch]), tw = ds.reduce((a, d) => a + d.adv * .96, 0), lab = H['lab' + stK];   // 每個數字照自己的字寬排（字型不是等寬）
      const room = G.game ? G.comboX : G.cx + G.lu * 6 + cpx * .5 + tw / 2;   // 遊戲配置：combo 中心照遊戲（軌道右側、畫面約 41% 高）
      const x = S().comboPos === 'center' ? G.cx : Math.min(room, W - (G.sa ? G.sa.r : 0) - 8 * dpr - tw / 2), y = (G.game ? G.comboY : G.topY + (G.judgeY - G.topY) * .42) + dy;
      const img = E.comboSet && E.comboSet('n');   // 站上放了官方 combo 圖：AP 中一套、其他一套
      if (img) { E.drawComboSet(c, img, n, x, y, cpx, alpha, scale); return { x, y }; }
      if (E.drawComboText) { E.drawComboText(c, n, x, y, cpx, stK, alpha, scale); return { x, y }; }   // 自繪 combo 跟自動演奏同一套（照遊戲畫面）
      c.globalAlpha = alpha;
      c.drawImage(lab.cv, x - lab.w / 2, y - cpx * (G.game ? .61 : .78) - lab.h / 2, lab.w, lab.h);
      let px = x - tw / 2; ds.forEach(d => { const cx0 = px + d.adv * .48; px += d.adv * .96; c.drawImage(d.cv, cx0 - d.w * scale / 2, y - d.h * scale / 2, d.w * scale, d.h * scale); });
      c.globalAlpha = 1; return { x, y };
    };
    if (S().combo) {
      if (stats.combo >= 2) {
        const sc0 = still ? 1 : 1 + .1 * Math.max(0, 1 - (pn - cfx.t) / 110), pos = comboAt(stats.combo, cst, 1, sc0, 0);
        const ra = pn - cfx.ring;
        if (cfx.ring && ra < 480 && stats.combo >= 50) {
          const e = ra / 480, r = cpx * (.7 + (still ? .6 : 1.6 * (1 - Math.pow(1 - e, 3))));
          c.save(); c.globalAlpha = (1 - e) * .9; c.strokeStyle = CCOL[cst][1]; c.lineWidth = Math.max(2, cpx * .08 * (1 - e)); c.shadowColor = CCOL[cst][3]; c.shadowBlur = cpx * .3;
          c.beginPath(); c.arc(pos.x, pos.y, r, 0, Math.PI * 2); c.stroke(); c.restore();
        }
      } else if (cfx.breakN >= 2 && pn - cfx.breakT < 380) { const e = (pn - cfx.breakT) / 380; comboAt(cfx.breakN, cfx.breakSt || 'n', 1 - e, 1, still ? 0 : e * cpx * .3); }
    }
    if (cd) {
      const e = (pn - cd.t0) / 1000, n = 3 - Math.floor(e), f = e - Math.floor(e), sz = Math.round(Math.min(W, E.H()) * .22 * (1.15 - f * .15));
      if (n >= 1) { c.globalAlpha = 1 - f * .6; c.font = '900 ' + sz + 'px Archivo,system-ui,sans-serif'; c.lineWidth = sz * .06; c.strokeStyle = 'rgba(0,0,0,.6)';
        const y = G.topY + (G.judgeY - G.topY) * .55; c.strokeText(String(n), G.cx, y); c.fillStyle = '#fff'; c.fillText(String(n), G.cx, y); c.globalAlpha = 1; }
    }
    /* 上方 HUD：位置與大小量自遊戲畫面（k＝畫面高 414 時的 1px，窄螢幕改照寬 16:9 算），圖形自己畫。
       字級下限：手機上 k 不到 1（直向只有 0.5），照比例縮的字只剩 3～8px：有資訊的（分數、準確率、LIFE 數字）至少 10 CSS px，
       分數最多放大到不會撞到準確率；窄到分數縮到 10 CSS px 以下（或縮到下限還是會撞：k 約 0.45 以下）時準確率改排到分數的下一行，技能列跟著往下讓；
       每打一顆就變的字（分數、加分、準確率、LIFE 數字、技能倒數）用 E.txn（一個字一張快取圖），固定的標籤才用 E.tx，不然每個數值都新建一張快取畫布。純標籤（RANK、SCORE、LIFE、刻度字母）小於 5px 就不畫，這一下加的分在窄畫面放不下也不畫。
       左上：評級框、SCORE 條（C／B／A／S 刻度在理論分 45／60／75／90%）、8 位數分數、這一下加的分、準確率；右上：LIFE 條與數字（暫停鈕在最右，CSS 同比例） */
    const sa = G.sa || {}, now = st.now, k = Math.min(E.H(), W * .5625) / 414, L = sa.l || 0, T = sa.t || 0, R = W - (sa.r || 0), bg = 'rgba(128,134,178,.55)';
    const P = (x, y, w, h, col, r) => { E.rr(c, L + x * k, T + y * k, w * k, h * k, (r || h / 2) * k); c.fillStyle = col; c.fill(); }, fnt = (w, px, f, min) => c.font = w + ' ' + Math.round(Math.max(px * k, min || 0)) + 'px ' + (f || 'Archivo,system-ui,sans-serif'), big = px => px * k >= 5 * dpr, MONO = '"JetBrains Mono",ui-monospace,monospace', af = Math.max(9 * k, 10 * dpr);
    const sf = theo && theo.score ? Math.min(1, sc.score / theo.score) : 0, rk = RANKS.find(x => sf >= x[0])[1];
    const qd = k * 414, sh = Math.max(0, Math.max(PZ * dpr, qd * .075) + qd * .041 + 4 * dpr - 44 * k), Rr = R - sh;   // 見下面右上 LIFE 的說明
    if (HUDC.sv !== sc.score) { HUDC.dv = sc.score - (HUDC.sv || 0); HUDC.dt = pn; HUDC.sv = sc.score; HUDC.st = String(Math.round(sc.score)).padStart(8, '0'); }
    P(16, 0, 40, 54, bg, 3); P(56, 15, 215, 20, bg); P(62, 7, 45, 12, bg); P(63, 21, 203, 9, 'rgba(0,0,0,.5)');
    if (HUDC.sk !== L + '|' + k) { HUDC.sk = L + '|' + k; HUDC.sg = c.createLinearGradient(L + 63 * k, 0, L + 266 * k, 0); HUDC.sg.addColorStop(0, '#6fe0ff'); HUDC.sg.addColorStop(1, '#ffd84a'); }
    if (sf > 0) P(63, 21, Math.max(9, 203 * sf), 9, HUDC.sg);
    c.textAlign = 'center'; fnt(900, 40); c.fillStyle = RCOL[rk]; E.tx(c, rk, L + 36 * k, T + 37 * k); if (big(6)) { fnt(800, 6); c.fillStyle = 'rgba(255,255,255,.7)'; E.tx(c, 'RANK', L + 36 * k, T + 49 * k); }
    fnt(800, 7); RANKS.slice(0, 4).forEach(([f, r]) => { const x = L + (63 + 203 * f) * k; c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(x - .75 * k, T + 10 * k, 1.5 * k, 20 * k); c.beginPath(); c.arc(x, T + 7 * k, 5.5 * k, 0, 7); c.fillStyle = sf >= f ? RCOL[r] : '#3a4262'; c.fill(); if (big(7)) { c.fillStyle = sf >= f ? '#141a33' : '#fff'; E.tx(c, r, x, T + 9.5 * k); } });
    c.textAlign = 'left'; fnt(800, 8); c.fillStyle = '#fff'; if (big(8)) { E.tx(c, 'SCORE', L + 66 * k, T + 16.5 * k); E.tx(c, 'LIFE', R - sh - 153 * k, T + 16.5 * k); }
    const fit = (205 * k - 4.4 * af) / 4.8, dy = fit < Math.max(20 * k, 10 * dpr) ? af * 1.2 : 0;   // fit：8 位數分數（寬 4.8 字級）跟「100.00%」（4.2 × af）排同一行時分數最大的字級；dy：排不下，準確率往下一行
    fnt(800, 20, MONO, Math.min(14 * dpr, dy ? 205 * k / 4.8 : fit)); E.txn(c, HUDC.st, L + 66 * k, T + 50 * k);
    if (HUDC.dv > 0 && pn - HUDC.dt < 700 && k >= .9 * dpr) { fnt(800, 11); E.txn(c, '+' + Math.round(HUDC.dv), L + 175 * k, T + 51 * k); }
    c.textAlign = 'right'; fnt(700, 9, MONO, 10 * dpr); c.fillStyle = 'rgba(255,255,255,.7)'; E.txn(c, acc().toFixed(2) + '%', L + 271 * k, T + 50 * k + dy);
    /* 右上：用 R 換算（P 的 x 以左邊為準，所以減掉 L）。暫停鈕有 PZ 的最小尺寸（CSS --pz），HUD 照比例縮小時按鈕比 44k 寬：整塊 LIFE 往左讓出差額 */
    const f = Math.min(1, hp / HP0), hc = f > .3 ? '#5be38b' : '#ff5a7a', Lx = Rr - L;
    P(Lx / k - 177, 15, 133, 21, bg); P(Lx / k - 157, 7, 32, 12, bg); P(Lx / k - 157, 22, 101, 6.5, 'rgba(0,0,0,.5)');
    if (f > 0) P(Lx / k - 157, 22, Math.max(6.5, 101 * f), 6.5, hc); if (hp > HP0) P(Lx / k - 157, 22, 101 * Math.min(1, (hp - HP0) / HP0), 6.5, '#9ff6ff');
    { const x = Rr - 164.5 * k, y = T + 25.5 * k, r = 5.5 * k; c.beginPath(); c.moveTo(x, y + r); c.bezierCurveTo(x - 1.7 * r, y - .2 * r, x - .8 * r, y - 1.4 * r, x, y - .5 * r); c.bezierCurveTo(x + .8 * r, y - 1.4 * r, x + 1.7 * r, y - .2 * r, x, y + r); c.fillStyle = hc; c.fill(); }
    c.fillStyle = '#fff'; fnt(800, 13, 0, 10 * dpr); E.txn(c, Math.max(0, Math.round(hp)) + (S().noDie ? ' · 不死' : ''), Rr - 57 * k, T + 19 * k);
    const cur = sc.skillAt(now);
    if (cur && cur.fired && S().skillFx) {
      const left = Math.max(0, cur.t1 - now), x0 = L + 16 * k, y0 = T + 54 * k + 18 * dpr + dy;
      c.textAlign = 'left'; c.font = '800 ' + Math.round(13 * dpr) + 'px system-ui,sans-serif'; c.fillStyle = '#7ff0ff';
      E.tx(c, 'SKILL ' + (cur.i + 1) + ' · ' + (cur.ci === 0 ? 'LEADER' : 'CARD ' + (cur.ci + 1)) + ' +' + cur.v + '%' + (cur.type === 'judge' ? ' · 判定強化' : cur.type === 'heal' ? ' · 回復' : ''), x0, y0);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(x0, y0 + 6 * dpr, 150 * dpr, 4 * dpr); c.fillStyle = '#7ff0ff'; c.fillRect(x0, y0 + 6 * dpr, 150 * dpr * left / SKDUR, 4 * dpr);
      c.font = '600 ' + Math.round(10 * dpr) + 'px "JetBrains Mono",monospace'; E.txn(c, left.toFixed(1) + 's', x0 + 156 * dpr, y0 + 11 * dpr);
      c.textAlign = 'center';
    }
  }

  /* ---------- 遊玩層輸入：不在事件裡量版面（只在按下時重量一次畫布位置），判定當下就算 ----------
     有觸控螢幕（TouchEvent 存在、maxTouchPoints > 0）時手指一律走 Touch Events：iPad／iPhone 的 WebKit 多指（最多 11 指）時最可靠，
     Pointer Events 在多指、系統手勢時可能整批 pointercancel；這時 pointerType 為 touch 的 pointer 事件一律不管（不會重複算）。滑鼠、觸控筆照走 Pointer Events。
     touchstart／touchmove 非 passive 並 preventDefault，Safari 才不會開始捲動、縮放或手勢而取消觸點；取消（touchcancel／pointercancel）當成放開：
     已經判過的那一下照算，長押照一般放開的寬限時間 */
  const pd = e => { if (e.cancelable) e.preventDefault(); };
  const uiSel = '.csg-pause,.csg-menu,.csr', inUi = e => !!(e.target && e.target.closest && e.target.closest(uiSel));
  const push = (p, t, x, y, u) => { p.hist.push([t, u, x, y]); while (p.hist.length && p.hist[0][0] < t - HIST * rate()) p.hist.shift(); };
  const useTouch = typeof TouchEvent !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  const isT = e => useTouch && e.pointerType === 'touch';
  function down(id, x, y, ets, wd, batch) {
    if (menuShown() || ptrs.has(id)) return;
    const w = where(x, y); if (dg) dg.map(id, w, x, y, ets, wd);
    if (S().touchDots && w) { dots.push({ x: w.cx, y: w.cy, u: w.no ? null : w.u, txt: w.no || 'L' + (Math.floor(Math.min(11.999, Math.max(0, w.u))) + 1) + ' ' + w.u.toFixed(2), t: performance.now() }); if (dots.length > 20) dots.shift(); }
    if (!w) return;
    if (w.no) { if (S().missWhy && st.playing) mark(w.cx, w.cy, w.no); return; }
    const t = E.timeAt(ets);
    const p = { rad: wd > 1 ? Math.min(.5, wd / 2 / laneCss()) : 0, id, x, y, x0: x, y0: y, ax: x, ay: y, at: t, t0: t, u: w.u, au: w.u, cx: w.cx, cy: w.cy, flk: null, flkT: 0, hold: null, pre: null, ate: null, hist: [], slow: null, burst: false, flicked: false };
    push(p, t, x, y, w.u);
    ptrs.set(id, p);
    if (!st.playing) return;   // 倒數中按著的手指照樣追蹤（開始後長押、Trace 認得到），只是不判
    if (batch) batch.push(p); else pressAll([p], ets);
  }
  /* 同一批按下的手指：先各自收手指底下的音符，沒收到的再用寬容（和弦每指一顆，不會被旁邊的手指搶走） */
  function pressAll(ps, ets) {
    const h0 = performance.now(), rest = [];
    if (ps.length > 1) { const nc = p => { let n = 0; for (let i = idx; i < items.length; i++) { const it = items[i]; if (it.t > p.t0 + MAXW()) break; if (it.done || (it.m !== 'press' && it.m !== 'flick') || it.end) continue; const k = kindOf(it), dt = p.t0 - it.t; if (dt > maxLate(k) || dt < -maxEarly(k)) continue; if (dist(p.u, [it.u, it.u + it.w]) <= tol() + (p.rad || 0)) n++; } return n; }; for (const p of ps) p.nc = nc(p); ps = ps.slice().sort((a, b) => a.nc - b.nc); }
    for (const p of ps) if (press(p, p.t0, ps.length > 1) === SKIP) rest.push(p);
    for (const p of rest) press(p, p.t0);
    const h1 = performance.now(); lat.down.push(h0 - ets); lat.proc.push(h1 - h0); pendPaint.push(ets);
    if (lat.down.length > 400) { lat.down.shift(); lat.proc.shift(); }
  }
  function mv(p, x, y, ets, r) {
    const t = E.timeAt(ets), u = laneU(x);
    p.x = x; p.y = y; p.u = u; p.cx = (x - r.left) * E.W() / r.width; p.cy = (y - r.top) * E.H() / r.height;
    if (st.playing) moved(p, x, y, t);
    push(p, t, x, y, u);
  }
  function up(id, x, y, ets, real) {
    const p = ptrs.get(id); if (!p) return;
    const t = E.timeAt(ets);
    if (st.playing && real && (x !== p.x || y !== p.y || p.flk)) { const u2 = laneU(x); if (u2 != null) p.u = u2; moved(p, x, y, t, true); }   // 放開那一刻才滑出去的 Flick：用「錨點→放開點」補判
    ptrs.delete(id);
    if (st.playing) { gone = gone.filter(g => g.t1 > t - .5 * rate()); gone.push({ u: p.u, hist: p.hist.slice(), t1: t, t0: p.t0, ate: p.ate, flk: p.flk }); }
    release(p, st.playing ? t : -1e9);
  }
  /* 新按下的觸點 id 已經在追蹤：上一下的放開漏掉了（Android 的觸點 id 會從 0 重用、滑鼠一律是 1）。舊的當成放開，不然 down() 會把這一下整個忽略 */
  const stale = (id, ets) => { const q = ptrs.get(id); if (q) up(id, q.x, q.y, ets, false); };
  function onDown(e) {
    if (dg) dg.input(e);
    if (isT(e) || inUi(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (E.refreshRect) E.refreshRect();   // 每次按下重量一次畫布位置（量一次很便宜），全螢幕過場、工具列收合後也不會整片偏掉
    try { layer.setPointerCapture(e.pointerId); } catch (er) {}
    stale(e.pointerId, E.evTime(e));
    down(e.pointerId, e.clientX, e.clientY, E.evTime(e), e.width);
  }
  function onMove(e) {
    if (dg) dg.input(e, isT(e));
    const p = isT(e) ? null : ptrs.get(e.pointerId); if (!p) return;
    const r = E.rect(), list = e.getCoalescedEvents ? e.getCoalescedEvents() : null, evs = list && list.length ? list : [e];
    for (const c of evs) mv(p, c.clientX, c.clientY, E.evTime(c), r);
  }
  function onUp(e) { if (dg) dg.input(e); if (!isT(e)) up(e.pointerId, e.clientX, e.clientY, E.evTime(e), e.type === 'pointerup'); }
  const tid = tc => 't' + tc.identifier;
  /* 漏掉 touchend 的觸點（系統手勢、切出 App）：不在 e.touches 裡的一律當放開，不會留下按著不放的鬼手指（會一直被當成按住長押、Trace）。
     touchstart 一定對（all）；touchmove／touchend 每次都來，只在觸點比螢幕上的手指多時才對（平常不配置東西） */
  function sync(e, ets, all) {
    if (!all && ptrs.size <= e.touches.length) return;
    const live = {}; for (let i = 0; i < e.touches.length; i++) live[tid(e.touches[i])] = 1;
    for (const p of [...ptrs.values()]) if (('' + p.id)[0] === 't' && !live[p.id]) up(p.id, p.x, p.y, ets, false);
  }
  function tStart(e) {
    if (dg) dg.input(e);
    if (inUi(e)) return;
    pd(e); if (!useTouch) return;
    const ets = E.evTime(e); if (E.refreshRect) E.refreshRect();
    sync(e, ets, 1);
    const batch = [], t = E.timeAt(ets);
    for (let i = 0; i < e.changedTouches.length; i++) {
      const tc = e.changedTouches[i]; if (tc.target && tc.target.closest && tc.target.closest(uiSel)) continue;
      /* 觸控筆：pointerType 是 pen，同一下已經先走過 pointerdown（上面的 isT 只濾手指），又會再來一個 touchstart — 同位置、同時間已有一個非觸控的觸點就不重複收 */
      let dup = 0; for (const q of ptrs.values()) if (typeof q.id === 'number' && Math.abs(q.x0 - tc.clientX) <= 2 && Math.abs(q.y0 - tc.clientY) <= 2 && Math.abs(q.t0 - t) < .05) dup = 1;
      if (dup) continue;
      stale(tid(tc), ets);
      down(tid(tc), tc.clientX, tc.clientY, ets, (tc.radiusX || 0) * 2, batch);
    }
    if (batch.length) pressAll(batch, ets);
  }
  function tMove(e) {
    if (dg) dg.input(e);
    if (!inUi(e)) pd(e);   // 從暫停選單、結算卡開始的觸點不擋：矮螢幕上那兩張卡要能捲（按鈕在最下面）
    if (!useTouch || !ptrs.size) return;
    const ets = E.evTime(e), r = E.rect(); sync(e, ets);
    for (let i = 0; i < e.changedTouches.length; i++) { const tc = e.changedTouches[i], p = ptrs.get(tid(tc)); if (p) mv(p, tc.clientX, tc.clientY, ets, r); }
  }
  function tEnd(e) {
    if (dg) dg.input(e);
    if (!inUi(e)) pd(e);
    if (!useTouch) return;
    const ets = E.evTime(e);
    for (let i = 0; i < e.changedTouches.length; i++) { const tc = e.changedTouches[i]; up(tid(tc), tc.clientX, tc.clientY, ets, e.type === 'touchend'); }
    sync(e, ets);
  }
  /* 鍵盤：12 軌一排鍵 */
  const keyDown = new Set(), KC = { BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
  function onKey(e) {
    if (!layer) return;
    /* 暫停選單、結算卡上焦點在按鈕時，空白鍵照瀏覽器原本的行為按下那顆鈕（不然「離開」按空白鍵會變成繼續）；焦點不在按鈕上才當成暫停／繼續 */
    if (e.key !== 'Escape' && menuShown() && e.target && e.target.closest && e.target.closest('.csg-menu button,.csr button')) return;
    if (e.key === 'Escape' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopImmediatePropagation(); if (e.type === 'keydown' && !e.repeat) { if (finished) return; if (menuShown()) resume(); else pause(); } return; }
    if (e.type === 'keydown' && (e.metaKey || (e.ctrlKey && !e.altKey))) return;   // Ctrl／⌘ 組合鍵（重新整理等）不攔也不當成打擊；AltGr（Ctrl＋Alt，歐洲鍵盤打 [ ] 要用）照收。keyup 一律處理，不然鍵會卡住
    const keys = S().keys || '', k = String(e.key).toLowerCase(); let i = k.length === 1 ? keys.indexOf(k) : -1;
    if (i < 0 && e.code) { const m = /^Key([A-Z])$/.exec(e.code), ch = m ? m[1].toLowerCase() : KC[e.code]; if (ch) i = keys.indexOf(ch); }   // 按著 Shift（[ 變 {）、別的輸入法：打出來的字不在軌道鍵裡，改看實體鍵位
    if (i < 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const id = 'k' + i;
    if (e.type === 'keydown') {
      if (e.repeat || !st.playing || menuShown()) return;
      const q = ptrs.get(id); if (q) { ptrs.delete(id); release(q, E.timeAt(E.evTime(e))); }   // keyup 被系統吃掉（⌘ 組合鍵）：那個鍵還算按著，先放開再按，不然這一軌再也按不了
      keyDown.add(id);
      const u = S().mirror ? 12 - (i + .5) : i + .5, G = E.G;
      const t = E.timeAt(E.evTime(e)), p = { id, key: true, x: 0, y: 0, ax: 0, ay: 0, at: t, u, cx: G.cx + (i + .5 - 6) * G.lu, cy: G.judgeY, flk: null, flkT: 0, t0: t, ate: null, hold: null, hist: [[t, u, 0, 0]], slow: null, burst: false, flicked: false };
      ptrs.set(id, p); press(p, t); pendPaint.push(E.evTime(e));
    } else { keyDown.delete(id); const p = ptrs.get(id); if (p) { ptrs.delete(id); release(p, st.playing ? E.timeAt(E.evTime(e)) : -1e9); } }
  }
  /* 暫停鈕：點一下就暫停（2026/12 依玩家要求從長按改成短觸） */
  function pauseBtn(b) {
    const down = new Map(); let timer = 0;
    const clear = () => { clearTimeout(timer); timer = 0; b.style.setProperty('--p', '0'); b.classList.remove('hold'); };
    on(b, 'pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); down.set(e.pointerId, performance.now());
      try { b.setPointerCapture(e.pointerId); } catch (er) {}
      clear(); down.clear(); pause();
    });
    const up = e => { down.delete(e.pointerId); if (!down.size) clear(); };
    on(b, 'pointerup', up); on(b, 'pointercancel', up);
    on(b, 'click', e => e.preventDefault());
  }
  const menuShown = () => !!((menu && !menu.hidden) || resEl);
  function card(html) { const d = document.createElement('div'); d.className = 'csg-card'; d.innerHTML = html; return d; }
  function enter() {
    layer = E.shell('game');   // 全螢幕外殼（js/chartsim.js）：搬進蓋滿畫面的遊玩層、隱藏網站介面、Fullscreen API 或仿全螢幕、鎖橫向
    layer.setAttribute('role', 'application'); layer.setAttribute('aria-label', '遊玩中（點右上角暫停鈕暫停）');
    const ui = document.createElement('div'); ui.className = 'csg-ui';
    ui.innerHTML = '<button type="button" class="csg-pause" aria-label="暫停">' + IC_PAUSE + '</button>' +
      '<div class="csg-menu" hidden></div><div class="csg-wait" role="status" hidden>準備音源中…</div>';
    layer.appendChild(ui); uiEl = ui; waitEl = ui.querySelector('.csg-wait');
    menu = ui.querySelector('.csg-menu');
    /* 暫停選單直接調速度、延遲校正（不必離開遊玩、丟掉這一局去開設定面板）；樣式在 templates/chartsim.html 的 .csg-adj／.csg-bias。
       速度只影響畫面上音符落下的時間（引擎每格現算），判定照譜面時間，所以暫停中改了、繼續後不會對不上 */
    const adj = (a, t) => '<div class="csg-adj" data-a="' + a + '"><span>' + t + '</span><button type="button" data-d="-1" aria-label="' + t + ' −">−</button><b></b><button type="button" data-d="1" aria-label="' + t + ' +">+</button></div>';
    const m = card('<b class="csg-t">暫停</b>' + adj('speed', '音符速度') + adj('offset', '延遲校正') + '<small class="csg-bias"></small><button type="button" class="p" data-g="resume">繼續</button><button type="button" data-g="retry">重來</button><button type="button" data-g="exit">離開</button>');
    menu.appendChild(m);
    on(layer, 'click', e => {
      const x = e.target.closest && e.target.closest('[data-dg]'); if (x && dg) { dg.click(x); return; }
      const d = e.target.closest && e.target.closest('[data-d]');
      if (d) { const s = +d.dataset.d; if (d.parentNode.dataset.a === 'speed') E.setSpeed(S().speed + s * .5); else E.setOffset(S().offset + s * 5); upAdj(); return; }
      const b = e.target.closest && e.target.closest('[data-g]'); if (!b) return; const a = b.dataset.g; if (a === 'resume') resume(); else if (a === 'retry') retry(); else if (a === 'exit') exit(); });
    pauseBtn(layer.querySelector('.csg-pause'));
    const ps = { passive: true }, np = { passive: false };   // pointer 事件 passive（touch-action:none 已擋掉捲動與縮放）；touch 事件非 passive 才能 preventDefault
    on(layer, 'pointerdown', onDown, ps); on(layer, 'pointermove', onMove, ps); on(layer, 'pointerup', onUp, ps); on(layer, 'pointercancel', onUp, ps); on(layer, 'lostpointercapture', onUp, ps);
    on(layer, 'touchstart', tStart, np); on(layer, 'touchmove', tMove, np); on(layer, 'touchend', tEnd, np); on(layer, 'touchcancel', tEnd, np);
    on(layer, 'contextmenu', pd); on(layer, 'dblclick', pd); on(layer, 'selectstart', pd); on(layer, 'dragstart', pd);
    on(document, 'gesturestart', pd); on(document, 'gesturechange', pd);
    on(window, 'keydown', onKey, true); on(window, 'keyup', onKey, true);
    on(window, 'resize', () => E.dirtySize());
    on(document, 'visibilitychange', () => { if (document.hidden) pause(); else if (lock === false) wake(); });   // 倒數中、音源解碼中切到背景也要暫停：不然音樂在背景開始，回來時中間的音符一次全 Miss
    on(window, 'blur', () => { for (const p of [...ptrs.values()]) { ptrs.delete(p.id); release(p, -1e9); } keyDown.clear();
      /* 視窗失去焦點但還看得到（Alt-Tab 到另一個螢幕、點到瀏覽器介面）：鍵盤已經進不來，譜面不能繼續跑。等 0.15 秒再確認，進全螢幕時一閃而過的 blur 不算 */
      setTimeout(() => { if (!document.hasFocus()) pause(); }, 150); });
    wake(); E.prewarm();   // 打擊音先解碼、節點先建好，第一下就不會慢
    E.dirtySize();
    /* A-B 練習（設定的「A-B 循環」開著、A／B 都設了）：只判 A～B，譜面從 A 點前的預備時間開始跑；過了 B 點照平常結算（tick 的 lastT），不循環 */
    const ab = E.loopAB(), s0 = E.startTime(), pre = Math.max(1, S().preroll) * rate();
    const from = ab ? ab[0] : (st.now <= s0 + .05 || st.now >= E.endTime() - .5) ? s0 : Math.max(s0, st.now - pre);
    tS = ab ? Math.max(s0, from - pre) : from;
    build(from, ab ? ab[1] : Infinity); E.seekTo(tS); tipUntil = performance.now() + 3500;
    countdown(() => E.rawPlay());
    if (S().diag) import(new URL('/js/csdiag.min.js?v=4404028cc9', location.origin).href).then(m => {   // 診斷記錄：倒數的 3 秒裡載好；暫停選單加上下載／複製鈕
      if (!layer || dg) return; dg = m.createDiag(E, { WHY }); dg.run(t0, tB);
      menu.querySelector('[data-g="exit"]').insertAdjacentHTML('beforebegin', dg.buttons());
    }).catch(() => {});
  }
  function wake() {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return;
    navigator.wakeLock.request('screen').then(l => { if (!layer) { l.release().catch(() => {}); return; } lock = l; l.addEventListener('release', () => { if (layer) lock = false; }); }).catch(() => {});
  }
  /* 倒數 3 秒（3、2、1 大字＋提示音）：開始、重來、繼續都先倒數；倒數時譜面停住、音樂不播。設定可關 */
  let cd = null;
  function countdown(then) {
    stopCd();
    if (!S().countdown) { then(); return; }
    const t0c = performance.now(); cd = { t0: t0c, timers: [] };
    for (let i = 0; i < 3; i++) cd.timers.push(setTimeout(() => E.beep(false), i * 1000));
    cd.timers.push(setTimeout(() => { cd = null; E.beep(true); then(); }, 3000));
  }
  function stopCd() { if (cd) { cd.timers.forEach(clearTimeout); cd = null; } }
  function pause() { if (!layer || finished) return; stopCd(); E.rawPause(); showMenu(); }   // rawPause 一律叫：音源還在解碼（還沒 playing）時也要取消「解碼完自動開始」，不然會在選單底下開播
  function upAdj() {
    const f = (a, v) => { const el = menu.querySelector('[data-a=' + a + '] b'); if (el) el.textContent = v; }, o = S().offset, c = calib();
    f('speed', (+S().speed).toFixed(1)); f('offset', (o > 0 ? '+' : '') + o + ' ms');
    menu.querySelector('small').textContent = 'FAST ' + stats.early + ' / LATE ' + stats.late + (c.pg ? ' · ' + (c.bias >= .5 ? '+' : '') + Math.round(c.bias) + ' ms' : '');   // 目前偏早還是偏晚（中位數；正＝按得晚 → 延遲校正往 + 調）
  }
  function showMenu() { if (!layer || finished) return; menu.hidden = false; upAdj(); for (const p of [...ptrs.values()]) { ptrs.delete(p.id); release(p, -1e9); } keyDown.clear(); const b = menu.querySelector('[data-g="resume"]'); try { b.focus({ preventScroll: true }); } catch (e) {} }
  function resume() {
    if (!layer) return; menu.hidden = true; if (finished) return retry();
    E.shell('game');   // 使用者自己退出全螢幕（Esc／返回）後繼續：在這個點擊手勢裡再要求一次全螢幕與鎖橫向（js/chartsim.js 的 shellEnter）
    E.unlock();   // 在按「繼續」的手勢裡先解鎖音訊（iPhone／iPad），倒數完才 play() 也不會被擋
    if (S().resumeBack) {   // 繼續：倒回 1 小節前讓玩家準備（已判過的音符不會再判）
      const M = E.D.measures; let i = 0; while (i + 1 < M.length && M[i + 1].t <= st.now) i++;
      const len = (M[i + 1] ? M[i + 1].t : M[i].t + 2) - M[i].t; E.seekTo(Math.max(tS, st.now - len));
    }
    countdown(() => E.rawPlay());
  }
  function retry() { if (!layer) return; E.shell('game'); E.unlock(); menu.hidden = true; if (resEl) { resEl.remove(); resEl = null; } E.rawPause(); build(t0, tB); E.seekTo(tS); tipUntil = performance.now() + 2000; countdown(() => E.rawPlay()); }
  function finish() {
    if (finished || !layer) return;
    finished = true; E.rawPause(); menu.hidden = true;
    for (const it of items) if (!it.done && failed) { it.done = true; }
    const first = items.find(i => i.t >= t0 - 1e-6);
    const cal = calib();
    resEl = showResult(E, { auto: false, title: st.title || '', diff: diffLabel(E), score: sc.score, theo: theo.score, rank: rankOf(sc.score, theo.score), stats, acc: acc(), curve: sc.curve, theoCurve: theo.curve, plan,
      dts, power: team.power, team, t0: first ? first.t : t0, t1: Math.min(tB, E.D.last), failed, cal }, { dg, retry, exit, replay: () => { exit(false, true); E.replay(); }, applyOffset: v => E.setOffset(v) });
  }
  /* 自動校準：本局所有按鍵的偏差（Perfect～Bad，加上窗外 ±300ms 內沒吃到的按鍵；正＝按得晚）取中位數 → 建議延遲校正 ＝ 目前值 ＋ 中位數。
     倍速不是 1 時不給建議：延遲校正是扣在譜面時間上的，量到的實際毫秒要乘倍速才對，而且在那個倍速對的值回到 1 倍又不對 */
  function calib() {
    const a = dts, n = a.length, mean = n ? a.reduce((x, y) => x + y, 0) / n : 0, sd = n > 1 ? Math.sqrt(a.reduce((x, y) => x + (y - mean) * (y - mean), 0) / (n - 1)) : 0;
    const o = offs.slice().sort((x, y) => x - y), m2 = o.length ? (o[(o.length - 1) >> 1] + o[o.length >> 1]) / 2 : 0, cur = S().offset;
    return { n, mean, sd, pg: o.length, bias: m2, cur, sug: rate() === 1 && o.length >= 8 && Math.abs(m2) >= 3 ? Math.max(-400, Math.min(800, Math.round(cur + m2))) : null, audio: E.audioMode() };
  }
  function exit(silent, keep) {   // keep：外殼留著（結算的「看自動演奏」直接換成觀看，不退出全螢幕）
    if (!layer) return; stopCd();
    if (st.playing) E.rawPause();
    off.forEach(f => f()); off = [];
    if (lock) lock.release().catch(() => {}); lock = null;
    if (resEl) { resEl.remove(); resEl = null; }
    uiEl.remove(); layer.removeAttribute('role'); layer.removeAttribute('aria-label'); layer = null; dg = null; menu = uiEl = waitEl = null;
    for (const n of E.D ? E.D.notes : []) n.j = false;
    for (const sl of E.D ? E.D.slides : []) sl._hd = null;
    ptrs.clear(); gone = []; keyDown.clear();
    E.done(silent, keep);
  }
  const q = (a, f) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return +b[Math.min(b.length - 1, Math.floor(b.length * f))].toFixed(2); };
  const latSum = () => ({ n: lat.down.length, downMed: q(lat.down, .5), downP95: q(lat.down, .95), procMed: q(lat.proc, .5), procMax: q(lat.proc, 1), paintMed: q(lat.paint, .5), paintP95: q(lat.paint, .95) });
  return {
    enter, tick, draw, exit, pause, resume, retry,
    onEnginePause() { if (!layer) return; if (finished) return; showMenu(); },
    held: sl => sl._hd != null, laneU, diag: () => dg,   // diag：診斷記錄（測試與除錯用）
    stats: () => stats && Object.assign({}, stats, { countdown: !!cd, acc: acc(), cal: calib(), lat: latSum(), dts: dts.slice(), log: jlog.slice(), score: sc.score, theo: theo.score, hp, failed, plan: plan.map(p => ({ t0: p.t0, ci: p.ci, v: p.v, type: p.type, fired: p.fired })), finished, menu: !!(menu && !menu.hidden), touches: ptrs.size, items: items.length, left: items.filter(i => !i.done).length }),
  };
}
