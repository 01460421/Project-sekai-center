/* ---------- 音樂波紋（音訊視覺化）：js/amp.js 開站後載入，全螢幕播放器打開時才真的動 ----------
   · 電腦、Android：引擎（js/app.js）建的 audio 先帶 crossOrigin 再設網址（兩個音檔站都有開 CORS），打開全螢幕時接上 WebAudio 的
     AnalyserNode（聲音照常輸出），從頻譜抓低頻能量、整體音量與節拍（低頻突增）。
   · iPhone／iPad：不碰 crossOrigin、不接 WebAudio —— media element 接進 AudioContext 後，畫面到背景時 context 會被暫停，背景播放就斷了。
     改用歌曲 BPM（data/song-bpm.js）配播放位置算節拍相位，至少跟歌的速度、播放位置同步。接不上、讀不到資料的也退回這個模式。
   · 極光：每幀把 --pulse（節拍脈衝 0–1）、--energy（音量 0–1）寫在 .amp-aur 上，CSS 用它縮放、調亮度（取代原本依 BPM 的固定呼吸）。
   · 波紋（canvas，顏色取自封面）：封面外圍一圈頻譜細條、每拍從封面邊緣擴散一道淡淡的波紋、底部一條流動的波形線；電腦寬螢幕波紋擴散得更遠。
   · 全螢幕關閉、分頁在背景、暫停時停掉 rAF；手機降解析度、限 30fps、波紋數量較少；減少動態效果時只留很輕微的亮度變化、不畫波紋。
   · 「⋯」選單的「音樂波紋」開關存在這台瀏覽器（預設開），關掉只收起 canvas，極光照樣跟著節奏。 */

const KEY = 'sekai-amp-viz';
const CORS_HOST = /^https:\/\/storage\.(?:sekai\.best|pjsk\.moe)\//;   // 這兩站帶 Origin 會回 access-control-allow-origin（其他網址照舊不帶 crossOrigin）
const CSS = `
.amp-full.vz .amp-aur b{animation:none!important;will-change:transform,opacity;opacity:calc(var(--pulse,0)*.45 + var(--energy,0)*.12);transform:scale(calc(1 + var(--pulse,0)*.05))}
.amp-full.vz.playing .amp-aur b{opacity:calc(.16 + var(--pulse,0)*.45 + var(--energy,0)*.14)}
.amp-full.vz .amp-aur i{scale:calc(1 + var(--energy,0)*.06 + var(--pulse,0)*.035);opacity:calc(.72 + var(--energy,0)*.22)}
.amp-full.vz .amp-aur i:nth-child(odd){translate:0 calc(var(--pulse,0)*-1.1%)}
.amp-full.vz .amp-aur i:nth-child(even){translate:calc(var(--pulse,0)*.9%) 0}
.vz-cv{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity .6s}
.vz-cv.on{opacity:1}
@media (prefers-reduced-motion:reduce){.amp-full.vz .amp-aur b,.amp-full.vz.playing .amp-aur b{transform:none;opacity:calc(.22 + var(--energy,0)*.16)}
  .amp-full.vz .amp-aur i{scale:none;translate:none;opacity:.85}.vz-cv{display:none}}
`;

let A = null, H = {}, f = null, cv = null, g = null, aur = null, art = null, rafId = 0, wd = 0, lastT = 0, lastDraw = 0, lastP = -1, lastE = -1;
let actx = null, an = null, fbuf = null, bandIx = null, bandSr = 0, lowA = 1, lowB = 4;
const wiredEls = new Set(), srcOf = new WeakMap(), noCors = new Set();   // 接過 WebAudio 的元素（同一個元素只能 createMediaElementSource 一次）；CORS 載不到的網址
let curEl = null, mode = 'bpm', songKey = '', bpm = 0, pal = null, palRaw = '', grad = null, ring = null, ringKey = '';
const LOW = (() => { try { return matchMedia('(pointer:coarse)').matches || innerWidth < 820; } catch (e) { return false; } })();
const N = LOW ? 72 : 108, B = N / 2, MAXR = LOW ? 4 : 7;   // 環上細條數（左右鏡像，所以頻帶數是一半）；同時存在的波紋上限
const raw = new Float32Array(B), sp = new Float32Array(B), bm = new Float32Array(B).fill(-60);   // bm：每個頻帶近 1.5 秒的平均（dB）
const st = { pulse: 0, kick: 0, energy: 0, avg: 0, fa: 0, h: [], vol: 0, lastBeat: -9, lastRip: -9, lastN: null, beats: 0, silent: 0, dead: false, idleT: 0 };
let ripples = [];
const tr = x => { try { return H.tr ? H.tr(x) : x; } catch (e) { return x; } };
// 手機（iPhone／iPad／Android）一律不接 WebAudio：接了之後背景或鎖定畫面時 AudioContext 可能被暫停，背景播放會斷；手機改用 BPM 節拍
const ios = () => { try { return !!(A._one && A._one()) || /Android|Mobi/i.test(navigator.userAgent); } catch (e) { return true; } };   // 判斷不了就當手機（最保守：不接 WebAudio）
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const ease = (cur, tgt, dt, up, down) => cur + (tgt - cur) * (1 - Math.exp(-dt / (tgt > cur ? up : down)));   // 攻擊／釋放分開的一階平滑（秒）
const playingEl = () => { const a = A && A._audio; return !!(a && !a.paused && A.state && A.state.playAbn) ? a : null; };

export function enabled() { try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; } }
export function toggle() {
  const on = !enabled();
  try { on ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, '0'); } catch (e) {}
  if (f) { canvas(on); kick(); }
  try { H.toast && H.toast(tr(on ? '音樂波紋已開啟' : '音樂波紋已關閉')); } catch (e) {}
  return on;
}
/* 測試與除錯用：目前的模式與數值 */
export function stats() { return { mode: mode === 'fft' && st.dead ? 'bpm' : mode, bpm, beats: st.beats, pulse: +st.pulse.toFixed(3), energy: +st.energy.toFixed(3), wired: wiredEls.size, ctx: actx ? actx.state : '', open: !!f, raf: !!rafId }; }

export function init(app, h) {
  if (A) return; A = app; H = h || {};
  if (!document.getElementById('viz-css')) { const s = document.createElement('style'); s.id = 'viz-css'; s.textContent = CSS; document.head.appendChild(s); }
  corsWrap();
  // 接過 WebAudio 的元素只能經由 AudioContext 出聲：context 被系統暫停就試著叫醒（全螢幕關掉之後也要）
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); kick(); } });
}

/* ---- 讓引擎建的 audio 帶 crossOrigin（電腦、Android）----
   包住 _newAudio：呼叫期間把 window.Audio 換成「建立 → 先設 crossOrigin → 再設 src」的版本（順序反了讀到的全是 0）。
   amp.js 的 bgReuse 也包了 _newAudio（iPhone 背景沿用同一個元素），兩層都只在那一次呼叫裡換 Audio、finally 換回；iPhone 這層直接放行。
   每個元素的 src 也包一層：之後 _recover／_altSrc 換網址時照樣先決定 crossOrigin。某網址帶 CORS 載不到（error code 4）就記下來，
   引擎原地重試時不帶 crossOrigin（那首退回 BPM 模式），備援照常運作；已經接上 WebAudio 的元素不能拿掉（拿掉會變成沒聲音）。 */
const SRC = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
function wantCors(a, url) { return CORS_HOST.test(url || '') && (srcOf.has(a) || !noCors.has(url)); }
function hookSrc(a) {
  if (!SRC || !SRC.set) return;
  try {
    Object.defineProperty(a, 'src', { configurable: true, enumerable: true, get() { return SRC.get.call(this); }, set(v) {
      if (wantCors(this, String(v))) { if (this.crossOrigin !== 'anonymous') this.crossOrigin = 'anonymous'; }
      else if (this.hasAttribute('crossorigin')) this.removeAttribute('crossorigin');
      SRC.set.call(this, v);
    } });
  } catch (e) {}
  a.addEventListener('loadedmetadata', () => { if (f) check(); });   // 全螢幕開著：一載到就接上，不用等下一輪檢查
  a.addEventListener('error', () => { const e = a.error; if (e && e.code === 4 && a.crossOrigin && !srcOf.has(a)) { try { noCors.add(SRC.get.call(a)); } catch (er) {} } });
}
function corsWrap() {
  if (!A || A.__vizCors || typeof A._newAudio !== 'function') return;
  A.__vizCors = 1;
  const mk = A._newAudio.bind(A);
  A._newAudio = function (abn) {
    if (ios() || A._oneEl) return mk(abn);
    const Real = window.Audio;
    window.Audio = function (url) { const a = new Real(); hookSrc(a); if (url != null) a.src = url; return a; };   // 只在這一次呼叫裡換掉
    try { return mk(abn); } finally { window.Audio = Real; }
  };
}

/* ---- WebAudio：使用者打開全螢幕（手勢內）才建立／叫醒 context；元素接上之後就一直接著 ---- */
function ensureCtx() {
  if (!A || ios()) return;
  try {
    if (!actx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      actx = new C();
      an = actx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .3; an.minDecibels = -100; an.maxDecibels = -20;
      an.connect(actx.destination);
      fbuf = new Float32Array(an.frequencyBinCount);
      actx.onstatechange = () => { if (actx.state === 'running') { check(); kick(); } else wake(); };
    }
    if (actx.state !== 'running') actx.resume().then(() => { check(); kick(); }, () => {});
  } catch (e) { actx = null; an = null; }
}
function wake() {   // 有接 WebAudio 的元素正在播、context 卻停了（系統暫停）：叫醒，不然沒聲音
  if (!actx || actx.state === 'running' || actx.state === 'closed') return;
  for (const el of wiredEls) if (!el.paused) { actx.resume().catch(() => {}); return; }
}
function attach(el) {
  if (!el || !actx || !an || actx.state !== 'running' || ios()) return false;
  let w = srcOf.get(el);
  if (!w) {
    if (el.crossOrigin !== 'anonymous' || !CORS_HOST.test(SRC ? SRC.get.call(el) : el.src)) return false;   // 沒帶 CORS 的接上去會讀到 0 而且沒聲音
    if (el.readyState < 1 || el.error) return false;   // 等 metadata 載到（CORS 確定過了）才接：還沒載到就失敗的，引擎重試時才能拿掉 crossOrigin
    try { w = { s: actx.createMediaElementSource(el), on: false }; } catch (e) { return false; }
    srcOf.set(el, w);
    el.addEventListener('play', () => { if (!w.on) { try { w.s.connect(an); w.on = true; wiredEls.add(el); } catch (e) {} } wake(); });   // 保險：接過的元素再出聲一定要接著
    el.addEventListener('emptied', () => { if (el !== A._audio && el !== A._nextA) unplug(el); });   // 引擎丟掉這個元素（清空網址）
  }
  if (!w.on) { try { w.s.connect(an); w.on = true; } catch (e) { return false; } }
  wiredEls.add(el);
  return true;
}
function unplug(el) { const w = srcOf.get(el); if (w && w.on) { try { w.s.disconnect(); } catch (e) {} w.on = false; } wiredEls.delete(el); }
function prune() { for (const el of [...wiredEls]) if (el !== A._audio && el !== A._nextA && (el.paused || !el.currentSrc)) unplug(el); }

/* ---- 開關全螢幕（amp.js 呼叫）---- */
export function open(fEl) {
  if (!A || !fEl || !fEl.isConnected) return;
  if (f && f !== fEl) close();
  f = fEl; aur = f.querySelector('.amp-aur'); art = f.querySelector('.amp-art');
  f.classList.add('vz');
  canvas(enabled());
  ensureCtx();
  f.addEventListener('pointerdown', ensureCtx, { passive: true });   // 打開時沒有手勢（context 叫不醒）：之後點一下播放器任何地方再試
  clearInterval(wd); wd = setInterval(() => { check(); kick(); }, 400);   // 暫停後再播、換歌：重新接線、重開 rAF
  songKey = ''; lastP = lastE = -1; check(); kick();
}
export function close() {
  cancelAnimationFrame(rafId); rafId = 0; clearInterval(wd); wd = 0;
  if (f) f.removeEventListener('pointerdown', ensureCtx);   // .vz 留著：收合動畫那 0.28 秒極光不要跳回 CSS 呼吸
  f = cv = g = aur = art = null; ripples = []; ring = null; grad = null;
}
function canvas(on) {
  if (!f) return;
  if (on && !cv) {
    cv = document.createElement('canvas'); cv.className = 'vz-cv'; cv.setAttribute('aria-hidden', 'true');
    const sh = f.querySelector('.amp-shade'); sh ? sh.after(cv) : f.prepend(cv);
    g = cv.getContext('2d'); ring = null; grad = null;
    requestAnimationFrame(() => cv && cv.classList.add('on'));
  } else if (!on && cv) { cv.remove(); cv = g = null; ripples = []; }
}

/* ---- 換歌、接線、讀封面顏色 ---- */
function check() {
  if (!f || !A) return;
  const a = A._audio;
  if (a !== curEl) { curEl = a; st.dead = false; st.silent = 0; st.avg = 0; st.fa = 0; st.h = []; st.lastN = null; }
  if (!ios() && actx && actx.state === 'running') { if (a) attach(a); if (A._nextA) attach(A._nextA); prune(); }
  mode = a && srcOf.has(a) && srcOf.get(a).on && actx && actx.state === 'running' ? 'fft' : 'bpm';
  let s = null; try { s = H.curSong && H.curSong(); } catch (e) {}
  const key = s ? String(s.id) : '';
  if (key !== songKey) {
    songKey = key; bpm = 0;
    if (s && H.loadBpm) H.loadBpm().then(m => { if (songKey === key) { const b = m && m[s.id] && +m[s.id][0]; bpm = b > 30 && b < 400 ? b : 0; } }).catch(() => {});
  }
  const cs = f.style, rw = ['--a1', '--a2', '--a3', '--a4'].map(k => cs.getPropertyValue(k).trim()).join(',');
  if (rw !== palRaw) { palRaw = rw; pal = rw.split(',').map(x => lift(x)); grad = null; }
}
function hexRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function lift(h) {   // 封面色太暗的往白色拉一點，畫在深色極光上才看得到
  const c = hexRgb(h) || [150, 160, 255], l = (.299 * c[0] + .587 * c[1] + .114 * c[2]) / 255, t = .64;
  const m = l < t ? (t - l) / (1 - l) : 0;
  return c.map(v => Math.round(v + (255 - v) * m));
}
const rgba = (c, al) => `rgba(${c[0]},${c[1]},${c[2]},${al})`;

/* ---- 每幀 ---- */
function kick() {
  if (!f || rafId || document.hidden) return;
  if (!playingEl() && st.pulse < .01 && st.energy < .02 && !ripples.length) { paint(); return; }
  lastT = performance.now(); rafId = requestAnimationFrame(frame);
}
function frame(now) {
  rafId = 0;
  if (!f || document.hidden) return;
  const rm = reduced();
  if ((LOW || rm) && now - lastDraw < (rm ? 110 : 30)) { rafId = requestAnimationFrame(frame); return; }   // 手機約 30fps；減少動態效果約 9fps
  lastDraw = now;
  const dt = clamp((now - lastT) / 1000, 0, .12); lastT = now;
  if (A._audio !== curEl) check();
  const a = playingEl();
  analyse(a, dt, now / 1000, rm);
  paint();
  if (cv && g && !rm) draw(now);
  if (a || st.pulse > .01 || st.energy > .02 || ripples.length) rafId = requestAnimationFrame(frame);
}
function paint() {   // 只在變化夠大時才寫 CSS 變數，省得每幀重算樣式
  if (!aur) return;
  if (Math.abs(st.pulse - lastP) > .004) { lastP = st.pulse; aur.style.setProperty('--pulse', st.pulse.toFixed(3)); }
  if (Math.abs(st.energy - lastE) > .004) { lastE = st.energy; aur.style.setProperty('--energy', st.energy.toFixed(3)); }
}

/* ---- 分析：真的頻譜（fft）或 BPM 合成（bpm）---- */
function buildBands(sr) {
  const hz = sr / an.fftSize, nb = an.frequencyBinCount, f0 = 45, f1 = Math.min(14000, sr / 2 - hz);
  bandIx = new Uint16Array(B * 2); bandSr = sr;
  for (let k = 0; k < B; k++) {   // 對數間隔：低頻每帶窄、高頻每帶寬
    const a = f0 * Math.pow(f1 / f0, k / B), b = f0 * Math.pow(f1 / f0, (k + 1) / B);
    const i0 = clamp(Math.floor(a / hz), 1, nb - 2), i1 = clamp(Math.max(i0 + 1, Math.ceil(b / hz)), i0 + 1, nb - 1);
    bandIx[k * 2] = i0; bandIx[k * 2 + 1] = i1;
  }
  lowA = Math.max(1, Math.floor(40 / hz)); lowB = Math.max(lowA + 1, Math.ceil(140 / hz));   // kick／bass：40–140 Hz
}
function beat(strength, t) {
  st.beats++; st.lastBeat = t;
  st.kick = Math.max(st.kick, strength);
  if (cv && !reduced() && strength >= .5 && t - st.lastRip > .3) { st.lastRip = t; ripples.push({ t: lastT, s: strength }); if (ripples.length > MAXR) ripples.shift(); }
}
function analyse(a, dt, t, rm) {
  let m = a ? mode : '';
  if (m === 'fft' && !fftRead(a, dt, t)) m = 'bpm';
  if (m === 'bpm') synth(a, dt, t);
  if (!a) { for (let k = 0; k < B; k++) raw[k] = 0; st.kick = 0; }
  // 節拍包絡：攻擊約 25ms、衰減約 0.3 秒
  st.kick *= Math.exp(-dt / .16);
  st.pulse = rm ? 0 : ease(st.pulse, st.kick, dt, .025, .12);
  for (let k = 0; k < B; k++) sp[k] = ease(sp[k], raw[k], dt, .04, .2);
  const e = a && m ? st.vol : 0;
  st.energy = rm ? ease(st.energy, e * .8, dt, 1.2, 1.6) : ease(st.energy, e, dt, .08, .5);
}
function fftRead(a, dt, t) {
  if (!an || !fbuf) return false;
  an.getFloatFrequencyData(fbuf);
  if (!bandIx || bandSr !== actx.sampleRate) buildBands(actx.sampleRate);
  let sum = 0, ab = 0;
  for (let k = 0; k < B; k++) {
    let s = 0; const i0 = bandIx[k * 2], i1 = bandIx[k * 2 + 1];
    for (let i = i0; i < i1; i++) s += fbuf[i];
    const db = s / (i1 - i0) + (k / B) * 14;   // 高頻能量本來就小，補一點斜率，環的上下才都會動
    /* 絕對音量（三成）＋比這個頻帶自己最近的平均高多少（七成）：持續的長音不會把整圈撐滿，起伏才看得出來 */
    const d = isFinite(db) ? db : -140; bm[k] += (Math.max(d, -100) - bm[k]) * (1 - Math.exp(-dt / 1.5));
    const av = clamp((d + 80) / 50, 0, 1), v = Math.pow(clamp(.3 * av + .7 * clamp((d - bm[k] + 4) / 14, 0, 1), 0, 1), 1.4);
    raw[k] = v; sum += v; ab += av;
  }
  st.vol = clamp((ab / B - .25) * 1.6, 0, 1);   // 整體音量（絕對值）給極光亮度
  // 讀到的全是 0：前奏、間奏的安靜段照實（不動）；連續 12 秒以上（歌曲開頭常有 8～9 秒空白；再久多半是讀不到資料）先改用 BPM 合成，有聲音就切回來
  if (sum < .001) { st.silent += dt; st.dead = st.silent > 12; if (st.dead) return false; } else { st.silent = 0; st.dead = false; }
  let p = 0; for (let i = lowA; i <= lowB; i++) p += Math.pow(10, fbuf[i] / 10);
  const lo = Math.sqrt(p / (lowB - lowA + 1));   // 低頻振幅（線性）
  /* 節拍（onset）：低頻振幅在約 33ms 內的上升量，超過近 1 秒平均上升量的 3 倍（另加平均振幅的 8% 當底線），
     當下振幅也高於近 1 秒平均，而且離上一拍夠遠（有 BPM 時至少半拍，沒有就 0.28 秒） */
  if (!st.avg) st.avg = lo;
  const hs = st.h; hs.push(t, lo); while (hs.length > 2 && t - hs[2] >= .033) hs.splice(0, 2);
  const fl = Math.max(0, lo - hs[1]), k = 1 - Math.exp(-dt / 1);
  st.avg += (lo - st.avg) * k;
  const gap = bpm ? clamp(30 / bpm, .22, .6) : .28;
  if (fl > st.fa * 3 + st.avg * .08 && lo > st.avg && lo > 1e-3 && t - st.lastBeat > gap) beat(clamp(.45 + (lo / st.avg - 1) * .8, .45, 1), t);
  st.fa += (fl - st.fa) * k;
  return true;
}
function synth(a, dt, t) {   // BPM 模式：節拍相位 = 播放秒數 × BPM / 60，每拍一次脈衝（每小節第一拍強一點）
  if (!a) return;
  if (bpm) {
    const beats = (a.currentTime || 0) * bpm / 60, n = Math.floor(beats);
    if (n !== st.lastN) { if (st.lastN != null && n === st.lastN + 1) beat(n % 4 === 0 ? 1 : .68, t); st.lastN = n; }   // 拖進度條跳很多拍不算
  } else if (t - st.idleT > 2.4) { st.idleT = t; beat(.5, t); }   // 沒有 BPM 資料（原聲帶等）：慢慢呼吸
  const p = st.pulse;
  for (let k = 0; k < B; k++) {
    const u = k / B, w = .5 + .5 * Math.sin(t * 1.7 + k * .9) * Math.sin(t * .6 + k * .31);
    raw[k] = clamp((.5 * Math.pow(1 - u, 1.2) + .1) * (.5 + .55 * p * (1 - u * .7)) * (.7 + .3 * w), 0, 1);
  }
  st.vol = .42 + p * .18;
}

/* ---- 畫：波紋、環形頻譜、底部波形 ---- */
function rrect(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
/* 沿圓角方形外框取 n 個等距點（含往外的法線）：從上邊中點往左繞一圈。回傳 [x, y, nx, ny, u]×n，u＝離上邊中點多遠（0 上、1 下，左右鏡像） */
function contour(cx, cy, e, R, n) {
  const h = Math.max(0, e - R), L = 2 * h, q = Math.PI * R / 2, P = 4 * L + 4 * q, out = new Float32Array(n * 5);
  const seg = [h, q, L, q, L, q, L, q, h];
  for (let i = 0; i < n; i++) {
    let d = i / n * P, j = 0; while (j < 8 && d > seg[j]) { d -= seg[j]; j++; }
    let x, y, nx, ny, th;
    switch (j) {
      case 0: x = -d; y = -e; nx = 0; ny = -1; break;
      case 1: th = 1.5 * Math.PI - d / R; nx = Math.cos(th); ny = Math.sin(th); x = -h + R * nx; y = -h + R * ny; break;
      case 2: x = -e; y = -h + d; nx = -1; ny = 0; break;
      case 3: th = Math.PI - d / R; nx = Math.cos(th); ny = Math.sin(th); x = -h + R * nx; y = h + R * ny; break;
      case 4: x = -h + d; y = e; nx = 0; ny = 1; break;
      case 5: th = .5 * Math.PI - d / R; nx = Math.cos(th); ny = Math.sin(th); x = h + R * nx; y = h + R * ny; break;
      case 6: x = e; y = h - d; nx = 1; ny = 0; break;
      case 7: th = -d / R; nx = Math.cos(th); ny = Math.sin(th); x = h + R * nx; y = -h + R * ny; break;
      default: x = h - d; y = -e; nx = 0; ny = -1;
    }
    const o = i * 5, dd = i / n * P;
    out[o] = cx + x; out[o + 1] = cy + y; out[o + 2] = nx; out[o + 3] = ny; out[o + 4] = dd <= P / 2 ? dd / (P / 2) : (P - dd) / (P / 2);
  }
  return out;
}
function draw(now) {
  const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
  const dpr = Math.min(devicePixelRatio || 1, LOW ? 1.25 : 2), W = Math.round(w * dpr), Hh = Math.round(h * dpr);
  if (cv.width !== W || cv.height !== Hh) { cv.width = W; cv.height = Hh; grad = null; }
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const c = pal && pal.length >= 4 ? pal : [[150, 160, 255], [255, 160, 220], [140, 220, 255], [200, 170, 255]];
  const cr = cv.getBoundingClientRect(), ow = art && art.offsetWidth;
  const ar = ow ? art.getBoundingClientRect() : null;
  if (ar && ar.width > 40) {
    const s = ar.width, sc = s / ow, x = ar.left - cr.left, y = ar.top - cr.top, r0 = 14 * sc, cx = x + s / 2, cy = y + s / 2;
    // 波紋：每拍從封面邊緣往外擴散、漸大漸淡（電腦寬螢幕擴散得更遠，鋪到背景）
    const far = w >= 900 ? Math.min(s * .95, 420) : Math.min(s * .45, (w - s) / 2 + 60);
    ripples = ripples.filter(rp => now - rp.t < 1800);
    for (const rp of ripples) {
      const k = clamp((now - rp.t) / 1800, 0, 1), e = 1 - Math.pow(1 - k, 3), d = 6 + e * far, al = rp.s * .4 * Math.pow(1 - k, 1.6);
      g.beginPath(); rrect(x - d, y - d, s + 2 * d, s + 2 * d, r0 + d);
      if (!LOW) { g.lineWidth = 9 * (1 - k) + 2; g.strokeStyle = rgba(c[0], al * .16); g.stroke(); }   // 外暈（手機省掉）
      g.lineWidth = 2 * (1 - k) + .7; g.strokeStyle = rgba(c[0], al); g.stroke();
    }
    // 環形頻譜：封面外圍一圈細條（低頻在上、高頻在下，左右鏡像）；下緣靠近歌名、兩側靠近螢幕邊，條子短一點
    const gp = 6, R = r0 + gp, key = [cx, cy, s, R].map(v => Math.round(v * 2)).join(',');
    if (key !== ringKey || !ring) { ringKey = key; ring = contour(cx, cy, s / 2 + gp, R, N); grad = null; }
    const maxL = Math.min(s * (LOW ? .085 : .075), 34), sideCap = clamp((w - s) / 2 - gp - 3, 2, maxL), topCap = clamp(y - 58, 2, maxL), botCap = Math.min(maxL * .35, 8);
    if (!grad) {   // 顏色沿著環漸變（上：封面主色 → 兩側 → 下）；舊瀏覽器沒有圓錐漸層就上下漸變
      const stops = g.createConicGradient ? [[0, 0], [.25, 1], [.5, 2], [.75, 1], [1, 0]] : [[0, 0], [1, 2]];
      grad = g.createConicGradient ? g.createConicGradient(-Math.PI / 2, cx, cy) : g.createLinearGradient(cx, y, cx, y + s);
      stops.forEach(([o, i]) => grad.addColorStop(o, rgba(c[i], 1)));
    }
    g.beginPath(); rrect(x - gp, y - gp, s + 2 * gp, s + 2 * gp, R);
    g.lineWidth = 1; g.strokeStyle = rgba(c[0], .1 + st.pulse * .22); g.stroke();   // 細細的底框，節拍時亮一下
    g.beginPath();
    for (let i = 0; i < N; i++) {
      const o = i * 5, nx = ring[o + 2], ny = ring[o + 3], u = ring[o + 4];
      const v = sp[Math.min(B - 1, Math.floor(u * B))];
      const cap = nx * nx * sideCap + ny * ny * (ny < 0 ? topCap : botCap), len = 1.2 + v * cap;
      const px = ring[o] + nx * 3, py = ring[o + 1] + ny * 3;
      g.moveTo(px, py); g.lineTo(px + nx * len, py + ny * len);
    }
    g.lineCap = 'round'; g.lineWidth = LOW ? 2 : 2.2; g.strokeStyle = grad; g.globalAlpha = .55 + st.energy * .35; g.stroke(); g.globalAlpha = 1;
  }
  // 底部流動的波形線：幾個正弦疊起來，振幅跟低／中／高頻與節拍走；兩端收細
  const y0 = h - (LOW ? 10 : 28), amp = (LOW ? 7 : 18) * (.3 + st.energy * .9 + st.pulse * .5), t = now / 1000;
  let lo = 0, mi = 0, hi = 0; for (let k = 0; k < B; k++) { const u = k / B; if (u < .2) lo += sp[k]; else if (u < .55) mi += sp[k]; else hi += sp[k]; }
  lo /= B * .2; mi /= B * .35; hi /= B * .45;
  const wk = w + '|' + palRaw;
  if (!g._wg || g._wk !== wk) { g._wk = wk; const lg = g.createLinearGradient(0, 0, w, 0); lg.addColorStop(0, rgba(c[1], 0)); lg.addColorStop(.3, rgba(c[1], 1)); lg.addColorStop(.7, rgba(c[2], 1)); lg.addColorStop(1, rgba(c[2], 0)); g._wg = lg; }
  const step = LOW ? 12 : 8;
  for (let L = 0; L < 2; L++) {
    g.beginPath();
    for (let x = 0; x <= w + step; x += step) {
      const X = Math.min(1, x / w), env = Math.sin(Math.PI * X);
      const yy = y0 - amp * env * (lo * .6 * Math.sin(X * 5.2 + t * 1.3 + L * 1.7) + mi * .35 * Math.sin(X * 11.5 - t * 2.1 + L) + hi * .2 * Math.sin(X * 23 + t * 3.4 + L * 2.3) + .15 * Math.sin(X * 3 - t * .7));
      x ? g.lineTo(x, yy) : g.moveTo(x, yy);
    }
    g.lineWidth = L ? 1 : 1.6; g.strokeStyle = g._wg; g.globalAlpha = L ? .26 : .5; g.stroke();
  }
  g.globalAlpha = 1;
}
