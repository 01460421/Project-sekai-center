// 全模擬譜面預覽「遊玩模式」Flick 判定時機的回歸測試（不需要瀏覽器、不需要伺服器）：
//   node tests/csplay-flick.mjs
// 直接載入真正的 js/csplay.js，用假的 DOM 與假的引擎物件 E 跑 createGame(E).enter()，
// 再把 pointerdown／pointermove／pointerup 餵給它掛在遊玩層上的監聽器、用 game.tick() 推進時間，最後看 game.stats().log。
// 規則（站主說的遊戲機制）：Flick＝先按下、再撥，照「手指開始動的那一刻」判；按下與放開的時間都不看。
//   1. 踩在拍上按下、晚 120ms 才撥 → 不是 Perfect（不能照按下的時間判）
//   2. 早 100ms 按下、踩在拍上撥 → Perfect（不能照按下的時間判成 Good／Bad）
//   3. 按著一直不撥 → 判定窗結束後 Miss（窗還沒結束前不判；放開也不算撥）
//   4. 判定窗打開時手指已經在動 → 不會在開窗那一刻判成 Miss
//   6. A-B 練習（設定的 A-B 循環開著、設了 A／B）：從 A 點前的預備時間開始、只算 A～B 的音符、過 B 點出結算（不循環）、重來回到 A 點前
//   7. 鍵盤：暫停選單裡焦點在按鈕上時空白鍵不攔（照瀏覽器按下那顆鈕），焦點不在按鈕上才是繼續；結算的「看自動演奏」離開遊玩時保留外殼（E.done 的 keep）
//   5. 長押終點：在終點的判定窗內提早放開只會是 Perfect 或 Great（早 60ms＝Perfect、早 120ms＝Great），按到終點＝Perfect，比窗還早放開＝Miss
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/* ---------- 假 DOM：只做 csplay.js 的 enter() 會碰到的那幾樣 ---------- */
function el() {
  const ls = {}, kids = {};
  const e = {
    style: { setProperty() {} }, dataset: {}, hidden: false, className: '', innerHTML: '', textContent: '',
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, removeAttribute() {}, appendChild(c) { return c; }, remove() {}, focus() {},
    setPointerCapture() {}, releasePointerCapture() {}, closest: () => null,
    querySelector(s) { return kids[s] || (kids[s] = Object.assign(el(), { hidden: s === '.csg-menu' })); }, querySelectorAll: () => [],   // 暫停選單在真的 DOM 裡一開始是 hidden（開著就不收觸點）
    addEventListener(t, f) { (ls[t] || (ls[t] = [])).push(f); },
    removeEventListener(t, f) { ls[t] = (ls[t] || []).filter(g => g !== f); },
    fire(t, ev) { for (const f of ls[t] || []) f(ev); },
    getContext: () => new Proxy({}, { get: () => () => ({ width: 0 }) }),
  };
  return e;
}
const g = globalThis, def = (k, v) => Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
def('document', Object.assign(el(), { createElement: el, hidden: false, hasFocus: () => true, body: el() }));
def('window', Object.assign(el(), { innerWidth: 1200, innerHeight: 600 }));
def('navigator', { maxTouchPoints: 0 });
def('innerWidth', 1200); def('innerHeight', 600);
def('matchMedia', () => ({ matches: false }));

/* 沒有 "type":"module" 的 package.json：用 data: URL 當 ES module 載入（csplay.js 自己沒有 import） */
const SRC = readFileSync(fileURLToPath(new URL('../js/csplay.js', import.meta.url)), 'utf8');
const { createGame, winsOf } = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));

/* ---------- 假引擎：畫布 1200×600，12 軌各 100px（第 u 軌的左緣＝x 100u），判定線 y=500；譜面時間（秒）＝事件 timeStamp（ms）÷1000 ---------- */
const NT = 2, X = 600, Y = 480;   // Flick 在 2.000 秒、第 5～7 軌；手指按在正中間
function mk(dir, slide, ab) {
  const layer = el();
  const S = { rate: 1, countdown: false, touchMap: 'lane', touchW: 100, touchH: 50, laneTol: .75, holdGap: 100, noDie: true, mirror: false,
    playSnd: false, fx: false, vib: false, missWhy: false, loop: false, preroll: 1, offset: 0, speed: 10, judgeLv: 'game', judgeAsym: false, keys: '' };
  const D = { notes: [{ t: NT, u: 5, w: 2, k: 'flick', c: false, dir: dir || null }, { t: 30, u: 0, w: 2, k: 'tap', c: false }],   // 後面那顆只是讓這一局不會結算
    hid: [], slides: [], skills: [], measures: [{ t: 0 }], last: 30, T: { s2t: t => t } };
  if (slide) { const sl = { active: true, c: false, t0: NT, t1: NT + 1 }; D.slides.push(sl);   // 直的長押：2.000～3.000 秒、第 5～7 軌（取代 Flick）
    D.notes.splice(0, 1, { t: NT, u: 5, w: 2, k: 'slide', c: false, sl, slr: sl }, { t: NT + 1, u: 5, w: 2, k: slide === 2 ? 'flick' : 'slide', c: false, dir: null, slr: sl, end: true }); }   // slide＝2：終點是 Flick
  const E = { st: { playing: false, now: 0, level: 30, title: '' }, cv: el(), stage: el(), S, D,
    G: { cx: 600, lu: 100, judgeY: 500, topY: 100 }, W: () => 1200, H: () => 600, dpr: () => 1,
    rect: () => ({ left: 0, top: 0, width: 1200, height: 600 }), refreshRect() {}, dirtySize() {},
    shell: () => layer, prewarm() {}, unlock() {}, beep() {}, sound() {}, hitFx() {}, done() {},
    startTime: () => 0, endTime: () => 30, seekTo(t) { E.st.now = t; }, rawPlay() { E.st.playing = true; }, rawPause() { E.st.playing = false; },
    evTime: e => e.timeStamp, timeAt: ms => ms / 1000, lanesAt: (sl, tk) => { const d = E.lanesDx ? E.lanesDx(tk) : 0; return [5 + d, 7 + d]; } /* lanesDx：讓長押橫移（第 8 組） */, audioMode: () => 'none', setOffset() {}, setSpeed() {}, loopAB: () => ab || null, tx: s => s, txn: s => s };
  const game = createGame(E); game.enter();
  if (!E.st.playing) throw new Error('假引擎沒有開始播放');
  const ev = (type, t, x, y) => ({ type, pointerId: 1, pointerType: 'touch', button: 0, clientX: x, clientY: y, width: 1, timeStamp: t * 1000, target: layer });
  const o = {
    game, S, E,
    down: (t, x = X, y = Y) => layer.fire('pointerdown', ev('pointerdown', t, x, y)),
    move: (t, x, y) => layer.fire('pointermove', ev('pointermove', t, x, y)),
    up: (t, x, y) => layer.fire('pointerup', ev('pointerup', t, x, y)),
    tick: t => { E.st.now = t; game.tick(t); },
    /* 從 t0 開始以 v px/ms 往上撥 dur 秒（每 8ms 一個事件，像 120Hz 觸控），每個事件後也跑一格 tick；回傳最後的位置 */
    swipe(t0, dur, v = .625, x = X, y = Y, dx = 0) {
      let t = t0; for (let i = 1; i * .008 <= dur + 1e-9; i++) { t = t0 + i * .008; o.move(t, x + dx * i * 8 * v, y - i * 8 * v); o.tick(t); }
      return [x + dx * Math.round(dur / .008) * 8 * v, y - Math.round(dur / .008) * 8 * v, t];
    },
    flick: () => game.stats().log.find(r => r[1] === 'flick') || null,   // [t, k, u, 判定, 偏差 ms, 手指]
    end: () => game.stats().log.find(r => (r[1] === 'slide' || r[1] === 'flick') && r[0] === NT + 1) || null,   // 長押終點那一筆（含終點 Flick）
    run(a, b) { for (let t = a; t < b - 1e-9; t += .016) o.tick(t); },
  };
  return o;
}

let fails = 0;
const ok = (name, cond, info) => { if (cond) console.log('ok   ' + name + (info ? ' — ' + info : '')); else { fails++; console.log('FAIL ' + name + (info ? ' — ' + info : '')); } };
const show = r => r ? r[3] + (r[4] == null ? '' : ' ' + (r[4] > 0 ? '+' : '') + r[4] + 'ms') : '還沒判';
const WL = winsOf({ judgeLv: 'game' }, 'flick', false), WE = winsOf({ judgeLv: 'game' }, 'flick', true);   // [Perfect, Great, Good, Bad]（秒）

/* 0. 對照組：踩在拍上按下、馬上撥 → Perfect（假 DOM／假引擎接得起來，後面的斷言才有意義） */
{
  const s = mk(); s.down(NT); s.tick(NT); const [x, y, t] = s.swipe(NT, .064); s.up(t + .008, x, y);
  const r = s.flick(); ok('對照：踩在拍上按下並撥 → Perfect', !!r && r[3] === 'perfect' && Math.abs(r[4]) <= 20, show(r));
}

/* 1. 踩在拍上按下、停 120ms 才撥：照「開始動」的時間判 → 晚 120ms，不是 Perfect */
{
  const s = mk(); s.down(NT); s.tick(NT);
  for (let t = NT + .016; t < NT + .12; t += .016) s.tick(t);   // 手指停著：沒有事件，只有畫面在跑
  ok('1a 按著還沒撥時不先判', s.flick() === null, show(s.flick()));
  const [x, y, t] = s.swipe(NT + .12, .064); s.up(t + .008, x, y);
  const r = s.flick();
  ok('1b 踩在拍上按下、晚 120ms 才撥 → 不是 Perfect', !!r && r[3] !== 'perfect', show(r));
  ok('1c 偏差照撥的時間（約 +120ms），不是照按下的時間（0ms）', !!r && r[4] != null && r[4] >= 100 && r[4] <= 140, show(r));
  ok('1d 晚 120ms 還在 Great 窗（' + Math.round(WL[1] * 1000) + 'ms）內 → Great', !!r && r[3] === 'great', show(r));
}

/* 2. 早 100ms 按下（放上手指）、踩在拍上才撥 → Perfect */
{
  const s = mk(); s.down(NT - .1); s.tick(NT - .1);
  for (let t = NT - .084; t < NT; t += .016) s.tick(t);
  ok('2a 早按、還沒撥時不先判', s.flick() === null, show(s.flick()));
  const [x, y, t] = s.swipe(NT, .064); s.up(t + .008, x, y);
  const r = s.flick();
  ok('2b 早 100ms 按下、踩在拍上撥 → Perfect', !!r && r[3] === 'perfect', show(r));
  ok('2c 偏差照撥的時間（約 0ms），不是照按下的時間（-100ms）', !!r && r[4] != null && Math.abs(r[4]) <= 20, show(r));
}
/* 2'. 早到判定窗外才按下（早 180ms，Bad 窗是 150ms）但手指沒放開、踩在拍上撥 → 一樣 Perfect */
{
  const s = mk(); s.down(NT - .18); s.tick(NT - .18);
  for (let t = NT - .164; t < NT; t += .016) s.tick(t);
  const [x, y, t] = s.swipe(NT, .064); s.up(t + .008, x, y);
  const r = s.flick(); ok('2d 進窗前就按著（早 180ms）、踩在拍上撥 → Perfect', !!r && r[3] === 'perfect', show(r));
}

/* 3. 按著一直不撥 → 判定窗結束後 Miss；窗還開著時不判；放開（沒移動）不算撥 */
{
  const s = mk(); s.down(NT); s.tick(NT);
  let t = NT; for (; t < NT + WL[3] - .01; t += .016) s.tick(t);
  ok('3a 按著沒撥：窗還開著時不判', s.flick() === null, show(s.flick()));
  for (; t < NT + .5; t += .016) s.tick(t);
  const r = s.flick(); ok('3b 按著一直不撥 → Miss', !!r && r[3] === 'miss', show(r));
  s.up(NT + .52, X, Y); const st = s.game.stats();
  ok('3c 之後放開不會改判（只判一次）', st.miss === 1 && st.perfect + st.great + st.good + st.bad === 0 && st.log.filter(q => q[1] === 'flick').length === 1, JSON.stringify([st.perfect, st.great, st.good, st.bad, st.miss]));
}
/* 3'. 按下、窗內原地放開（沒撥）→ 也是 Miss：放開的時間不看 */
{
  const s = mk(); s.down(NT); s.tick(NT); s.up(NT + .05, X, Y);
  ok('3d 原地放開當下不判', s.flick() === null, show(s.flick()));
  for (let t = NT + .06; t < NT + .5; t += .016) s.tick(t);
  const r = s.flick(); ok('3e 按下後原地放開（沒撥）→ Miss', !!r && r[3] === 'miss', show(r));
}

/* 4. 判定窗打開時手指已經在動（早 400ms 就放上去、一路往上滑過開窗那一刻）→ 開窗時不判 Miss */
{
  const s = mk(), open = NT - WE[3]; s.down(NT - .4, X, 570); s.tick(NT - .4);
  const [x, y, t] = s.swipe(NT - .4, .4 - WE[3] + .04, .3, X, 570);   // 0.3px/ms 連續滑到開窗後 40ms
  const r = s.flick();
  ok('4a 開窗時手指已在動 → 開窗那一刻不判 Miss', !r || r[3] !== 'miss', show(r) + '（開窗 ' + open.toFixed(3) + 's，滑到 ' + t.toFixed(3) + 's）');
  ok('4b 沒有因此多一個 Miss', s.game.stats().miss === 0, 'miss=' + s.game.stats().miss);
  s.up(t + .008, x, y);
}
/* 4'. 同上，但手指在開窗後停住、踩在拍上再撥：那一撥要算得到（開窗時的移動沒有把它判掉成 Miss） */
{
  const s = mk(); s.down(NT - .4, X, 570); s.tick(NT - .4);
  const [x, y] = s.swipe(NT - .4, .4 - WE[3] - .03, .1, X, 570);   // 慢慢漂（0.1px/ms）到開窗前 30ms 停住
  for (let t = NT - WE[3] - .02; t < NT; t += .016) s.tick(t);
  const mid = s.flick();
  ok('4c 開窗前慢慢漂、開窗時停住 → 開窗後不判 Miss', !mid || mid[3] !== 'miss', show(mid));
  if (!mid) { const [x2, y2, t2] = s.swipe(NT, .064, .625, x, y); s.up(t2 + .008, x2, y2); }
  const r = s.flick(); ok('4d 最後結果不是 Miss', !!r && r[3] !== 'miss', show(r));
}

/* 5. 長押終點的放開：窗內提早放開先讓一個 Perfect 窗再分級 → 只會是 Perfect 或 Great（不會 Good／Bad 斷 combo）；按到終點還按著 → Perfect；比窗還早放開、沒按回去 → Miss */
{
  const ET = NT + 1, rel = early => { const s = mk(null, 1); s.down(NT); s.tick(NT); s.run(NT + .016, ET - early); s.up(ET - early, X, Y); s.run(ET - early + .001, ET + .4); return s; };
  let s = rel(.06), r = s.end(); ok('5a 長押終點早 60ms 放開 → Perfect', !!r && r[3] === 'perfect', show(r));
  s = rel(.12); r = s.end(); ok('5b 長押終點早 120ms 放開 → Great（不是 Good／Bad）', !!r && r[3] === 'great', show(r));
  ok('5c 早 120ms 放開不斷 combo', s.game.stats().combo === 2, 'combo=' + s.game.stats().combo);
  s = rel(.14); r = s.end(); ok('5d 窗內最早（早 140ms）放開也還是 Great', !!r && r[3] === 'great', show(r));
  s = rel(.2); r = s.end(); ok('5e 比判定窗還早（早 200ms）放開、沒按回去 → Miss', !!r && r[3] === 'miss', show(r));
  /* 「寬鬆」那一檔 Bad 窗（192ms）減 Perfect 窗（72ms）剛好等於 Great 窗（120ms）：貼著窗邊放開也不能掉到 Good */
  s = mk(null, 1); s.S.judgeLv = 'easy'; s.down(NT); s.tick(NT); s.run(NT + .016, ET - .19); s.up(ET - .19, X, Y); s.run(ET - .189, ET + .4); r = s.end();
  ok('5h 寬鬆檔窗內最早（早 190ms）放開也還是 Great', !!r && r[3] === 'great', show(r));
  s = mk(null, 1); s.down(NT); s.tick(NT); s.run(NT + .016, ET + .05); r = s.end();
  ok('5f 按到終點還按著 → Perfect', !!r && r[3] === 'perfect', show(r));
  s.up(ET + .06, X, Y); ok('5g 之後才放開不會改判', s.game.stats().perfect === 2 && s.game.stats().log.length === 2, JSON.stringify(s.game.stats().log.map(q => q[3])));
}

/* 8. 長押終點的 Flick、長押最後 0.3 秒往右橫移（0.8px/ms）：照真的撥出去的那一刻判，跟著長押滑／讓長押從底下滑過都不是撥
   （iPad 實測：跟著橫移的長押、手指慢慢落後或漂移 0.1～0.7px/ms，以前開窗那一刻（早 140ms）就被當成撥，判在 Great 下限、音效也提早響） */
{
  const ET = NT + 1, M0 = ET - .3, V = 8;   // V：每秒橫移幾軌（100px／軌 → 0.8px/ms）
  const dx = t => Math.max(0, t - M0) * V;
  const hold = (follow, flickAt) => {
    const s = mk(null, 2); s.E.lanesDx = dx; s.down(NT); s.tick(NT); s.run(NT + .016, M0);
    let x = X, t = M0;
    for (; t < (flickAt == null ? ET + .3 : flickAt) - 1e-9; t += .008) { x = X + dx(t) * 100 * follow; s.move(t, x, Y); s.tick(t); }   // follow：手指跟上長押橫移的比例（0＝停著、1＝完全跟上、0.5＝落後一半）
    return { s, x, t };
  };
  /* 8a：手指只跟上一半（0.4px/ms，iPad 實測常見的落後）、到終點才往上撥 */
  let { s, x, t } = hold(.5, ET);
  ok('8a 手指落後長押橫移：終點前不判', s.end() === null, show(s.end()));
  let [x2, y2, t2] = s.swipe(t, .048, 1.5, x, Y); s.up(t2 + .008, x2, y2); s.run(t2 + .016, ET + .3);
  let r = s.end(); ok('8b 終點才撥 → 照撥的時間判（約 0ms）Perfect', !!r && r[3] === 'perfect' && r[4] != null && Math.abs(r[4]) <= 20, show(r));
  /* 8c：手指跟著長押往右滑，到終點才往上撥 */
  ({ s, x, t } = hold(1, ET));
  ok('8c 手指跟著長押橫移：終點前不判', s.end() === null, show(s.end()));
  [x2, y2, t2] = s.swipe(t, .048, 1.5, x, Y); s.up(t2 + .008, x2, y2); s.run(t2 + .016, ET + .3);
  r = s.end(); ok('8d 跟著滑、終點才撥 → 約 0ms Perfect', !!r && r[3] === 'perfect' && r[4] != null && Math.abs(r[4]) <= 20, show(r));
  /* 8e：跟著長押滑過終點一直沒撥 → 不提早判成撥到（窗結束後 Miss） */
  ({ s } = hold(.5, null));
  r = s.end(); ok('8e 落後長押滑、一直不撥 → 不會被當成撥（Miss）', !!r && r[3] === 'miss', show(r));
  /* 8f：提早寬限照舊：早 80ms 撥 → Perfect */
  ({ s, x, t } = hold(.5, ET - .08));
  [x2, y2, t2] = s.swipe(t, .048, 1.5, x, Y); s.up(t2 + .008, x2, y2); s.run(t2 + .016, ET + .3);
  r = s.end(); ok('8f 終點前 80ms 撥（提早寬限）→ Perfect', !!r && r[3] === 'perfect', show(r));
}

/* 6. A-B 練習：A=1.5、B=2.5（Flick 在 2.0，後面 30 秒那顆在範圍外） */
{
  const s = mk(null, 0, [1.5, 2.5]), a = s.game.stats();
  ok('6a 從 A 點前的預備時間（1 秒）開始', Math.abs(s.E.st.now - .5) < 1e-9, 'now=' + s.E.st.now);
  ok('6b 只算 A～B 的音符（範圍外的不列入總數）', a.total === 1 && a.left === 1, 'total=' + a.total + ' left=' + a.left);
  s.run(.5, 3.2); let b = s.game.stats();
  ok('6c 過了 B 點還沒到結算前不循環、不重置', !b.finished && b.miss === 1, 'finished=' + b.finished + ' miss=' + b.miss);
  s.run(3.2, 3.4); b = s.game.stats();
  ok('6d 過 B 點後出結算（不會一直循環）', b.finished && b.miss === 1 && b.left === 0 && b.log.length === 1, 'finished=' + b.finished + ' log=' + b.log.length);
  s.game.retry(); b = s.game.stats();
  ok('6e 重來回到 A 點前、統計歸零', !b.finished && Math.abs(s.E.st.now - .5) < 1e-9 && b.miss === 0 && b.total === 1, 'now=' + s.E.st.now + ' miss=' + b.miss);
}

/* 7. 鍵盤空白鍵與「看自動演奏」的外殼 */
{
  def('window', Object.assign(el(), { innerWidth: 1200, innerHeight: 600 }));   // 前面幾局沒有離開，鍵盤監聽還掛在舊的 window 上：換一個乾淨的，只留這一局的
  const s = mk(), key = (k, onBtn) => { const e = { type: 'keydown', key: k, repeat: false, target: { closest: q => onBtn && /button/.test(q) ? {} : null }, preventDefault() { e.pd = true; }, stopImmediatePropagation() {} }; window.fire('keydown', e); return e; };
  s.game.pause(); ok('7a 暫停後選單打開', s.game.stats().menu === true);
  let e = key(' ', true); ok('7b 焦點在選單按鈕上按空白鍵：不攔（不 preventDefault、不繼續）', !e.pd && s.game.stats().menu === true, 'pd=' + !!e.pd + ' menu=' + s.game.stats().menu);
  e = key(' ', false); ok('7c 焦點不在按鈕上按空白鍵 → 繼續', e.pd && s.game.stats().menu === false, 'menu=' + s.game.stats().menu);
  e = key('Escape', true); ok('7d Esc 照樣暫停（就算焦點在按鈕上）', e.pd && s.game.stats().menu === true);
  let args = null; s.E.done = (...a) => { args = a; }; s.game.exit(false, true);
  ok('7e 結算按「看自動演奏」：exit(false, true) 把保留外殼的旗標交給 E.done', !!args && args[0] === false && args[1] === true, JSON.stringify(args));
  const t = mk(); args = null; t.E.done = (...a) => { args = a; }; t.game.exit(true);
  ok('7f 離開頁面（exit(true)）不保留外殼', !!args && !args[1], JSON.stringify(args));
}

console.log(fails ? '\n' + fails + ' 項失敗' : '\n全部通過');
process.exit(fails ? 1 : 0);
