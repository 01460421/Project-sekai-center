/* ---------- 音效：環繞音效與 10 段 EQ（打開面板、或已經開著效果時才載） ----------
   用的人：js/amp.js（站上播放器，全部曲庫）與 js/himusic.js（PRO SEK“AI” 的音樂），共用同一份設定（localStorage 的 sekai-sfx）。
     bind(引擎, { tr, toast })   引擎要有 _audio 與 _wire（名稱與意思同 js/app.js）；開啟效果時才會動它的元素
     openPanel(按鈕, 放在哪)      開關面板

   為什麼不直接把引擎的 <audio> 接進 Web Audio：
   · 引擎每首新建一個 audio（iPhone 沿用同一個會被 Safari 誤判播完、一直跳歌），接進 Web Audio 就拆不回來；
     沒開 CORS 的音源接上去會無聲；手機切到背景時 AudioContext 會停，聲音就斷了。
   · 所以引擎的元素完全不接，照原本的方式播、當時鐘（下一首、進度、鎖定畫面、守門員都認它）；另外用兩個固定的「分身」audio
     放同一首、對齊同一秒，只有分身接進 Web Audio。分身確定有聲音了，才把原本那個調到 0（iPhone 音量唯讀，改用靜音）交叉過去。
   · 任何一步不行（載不到、沒有 CORS、AudioContext 停了、卡住、手機切到背景），把原本那個調回來就是原音，不必重新 play()，不會沒有聲音。
   · Safari 的分身不用 audio 元素：它接進 Web Audio 後，每改一次播放速度（對時要用）或緩衝不足就斷一下。改成整首抓下來解碼、
     用 AudioBufferSource 播（bufEl，介面跟 audio 元素一樣），整條在音訊執行緒，不會斷。變速播放、很長的音檔仍用 audio 元素。
   · 兩個分身：交叉淡入時前後兩首各用一個。引擎的淡入淡出、睡眠定時器改的是元素的 volume，這裡攔下來同時套到分身的音量。

   訊號圖 buildGraph(ctx, 設定) 是純函式，OfflineAudioContext 也能跑（tests/soundfx.mjs 用它量數字）：
     輸入 → 前級 → 10 段峰值濾波 ─┬─（環繞關）──────────────────────────────┬→ 壓縮 → 柔性削峰 → 輸出
                                   └─ 120 Hz 分頻 ─ 低：單聲道、留在中央 ─────┤
                                                    └ 高：一圈 12 個固定的 HRTF 聲源＋程式產生的短殘響 ┘
   旋轉：HRTF 聲源的座標一動，瀏覽器換濾波器時波形就會斷（實測每秒 6～18 次細小的喀聲），所以 12 個聲源固定在一圈上不動，
   只調左右聲道分給每個聲源的音量。音量由 sin／cos 振盪器經 WaveShaper 在音訊執行緒連續算出，等速、沒有接縫，不需要計時器。 */

export const KEY = 'sekai-sfx', BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const Q = 1.41, XO = 120, MAXG = 12;
export const PRESETS = {
  flat: ['平坦', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], bass: ['低音增強', [5, 5, 4, 2, 0, 0, 0, 0, 0, 0]], vocal: ['人聲清晰', [-3, -2, -1, 0, 2, 3, 3, 2, 0, -1]],
  treble: ['高音明亮', [0, 0, 0, 0, 0, 0, 1, 3, 5, 6]], live: ['現場感', [3, 2, 0, -1, 0, 1, 2, 3, 3, 2]], night: ['夜間', [-6, -5, -3, -1, 0, 1, 1, 0, -2, -4]]
};
const num = (v, a, b, d) => { v = v == null || v === '' ? NaN : +v; return isFinite(v) ? Math.max(a, Math.min(b, v)) : d; };
/* s 環繞、t 一圈秒數、w 寬度、fix 停在固定位置、a 固定的角度（由上往下看，0 正面、90 右、180 後、270 左）；e EQ、p 預設集、g 目前十段、c 自訂的十段、pre 前級 */
export function norm(x) {
  x = x && typeof x === 'object' ? x : {};
  const ten = l => BANDS.map((_, i) => num(Array.isArray(l) ? l[i] : 0, -MAXG, MAXG, 0)), p = PRESETS[x.p] || x.p === 'my' ? x.p : 'flat';
  return { s: x.s ? 1 : 0, t: num(x.t, 8, 40, 16), w: num(x.w, 0, 100, 60), fix: x.fix ? 1 : 0, a: num(x.a, 0, 359, 0), e: x.e ? 1 : 0, p, g: p === 'my' ? ten(x.g) : PRESETS[p][1].slice(), c: Array.isArray(x.c) ? ten(x.c) : null, pre: num(x.pre, -MAXG, MAXG, 0) };
}
const lin = db => Math.pow(10, db / 20), RAD = Math.PI / 180;

/* 十段合起來在 f 的增益（dB）；跟 BiquadFilterNode 的 peaking 同一條公式 */
export function eqAt(g, f, sr) {
  let db = 0;
  g.forEach((x, i) => {
    if (!x) return;
    const w0 = 2 * Math.PI * Math.min(BANDS[i], sr / 2) / sr, A = Math.pow(10, x / 40), al = Math.sin(w0) / (2 * Q), w = 2 * Math.PI * f / sr, c1 = Math.cos(w), c2 = Math.cos(2 * w), s1 = Math.sin(w), s2 = Math.sin(2 * w), k = -2 * Math.cos(w0);
    const mag = (b0, b2) => Math.pow(b0 + k * c1 + b2 * c2, 2) + Math.pow(k * s1 + b2 * s2, 2);
    db += 10 * Math.log10(mag(1 + al * A, 1 - al * A) / mag(1 + al / A, 1 - al / A));
  });
  return db;
}
/* 自動餘裕：推高哪一段就先把整體往下讓八成，剩下的交給限幅（全讓的話一開低音增強整首會變小聲很多） */
export function headroom(g, sr) {
  let m = 0; for (let f = 25; f < Math.min(18000, sr / 2); f *= 1.12) m = Math.max(m, eqAt(g, f, sr));
  return -.8 * m;
}
/* 寬度 0～100 → 左右聲源各離中線幾度、殘響量、響度補償（下面的數字用 tests/soundfx.mjs 校正，讓開關前後一樣大聲） */
export const spread = w => 14 + w * .56;
const wetOf = w => .14 + w * .0031, SUR = 1.08;
/* 分給固定聲源的音量：d＝聲音方向與聲源的夾角，用 cos(d) 的五次式。最高諧波 5 < 12／2，轉到任何角度十二個音量的和與平方和都不變，音量才不會起伏 */
const N = 12, PW = [1, .966, .866, .707, .5, .259], share = x => { x = Math.max(-1, Math.min(1, x)); const f = Math.acos(x); let v = PW[0] / 2; for (let n = 1; n < 6; n++) v += PW[n] * Math.cos(n * f); return v / 6; };

/* 程式產生的短殘響：8 個早期反射＋0.35 秒衰減的雜訊，左右不相關（聲音才會散開）。亂數固定種子，每次都一樣 */
function impulse(ctx) {
  const sr = ctx.sampleRate, n = Math.floor(sr * .4), b = ctx.createBuffer(2, n, sr); let s = 20260917;
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let lp = 0, e = 0;
    for (let i = Math.floor(sr * .012); i < n; i++) { const t = i / sr; lp += ((rnd() * 2 - 1) - lp) * (.55 - t * .9); d[i] = lp * .1 * Math.exp(-t * 14) * Math.min(1, (t - .012) / .02); }
    for (let k = 0; k < 8; k++) d[Math.floor(sr * (.007 + .0052 * k + rnd() * .004))] += (rnd() < .5 ? -1 : 1) * .5 * Math.pow(.78, k);
    for (let i = 0; i < n; i++) e += d[i] * d[i];
    e = Math.sqrt(e); for (let i = 0; i < n; i++) d[i] /= e;
  }
  return b;
}

/* ================= 訊號圖 ================= */
export function buildGraph(ctx, cfg) {
  const sr = ctx.sampleRate, gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const chain = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n[n.length - 1]; };
  const input = gain(1); input.channelCount = 2; input.channelCountMode = 'explicit';
  const pre = gain(1), bq = (type, f, q, g) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (g != null) b.gain.value = g; return b; };
  const eq = BANDS.map(f => bq('peaking', Math.min(f, sr * .49), Q, 0)), eqOut = chain(input, pre, ...eq);
  const flat = gain(0), sur = gain(0), mix = gain(1); eqOut.connect(flat); flat.connect(mix);

  /* 分頻：兩級 Butterworth（lowpass／highpass 的 Q 單位是 dB），高低加回去是平的 */
  const BW = -3.0103, sIn = gain(1), mono = gain(1), late = ctx.createDelay(.05); mono.channelCount = 1; mono.channelCountMode = 'explicit';
  late.delayTime.value = 300 / sr;  // HRTF 本身會晚約 7 毫秒（FFT 半個區塊＋頭部的時間差），低音跟著晚，分頻點才不會互相抵消
  chain(sIn, bq('lowpass', XO, BW), bq('lowpass', XO, BW), mono, late, sur);
  /* 一圈平均下來，HRTF 讓 150～400 Hz 多約 8 dB、高頻少約 5 dB：先修平，音色才跟原音接近（tests/soundfx.mjs 量；44.1 kHz 的 HRTF 高頻再少一點） */
  const hi = chain(sIn, bq('highpass', XO, BW), bq('highpass', XO, BW), gain(sr < 46000 ? .6 : .567), bq('peaking', 215, 1.07, -3.6), bq('peaking', 10000, .35, 4.3), bq('highshelf', 840, 0, 5.4)), sp = ctx.createChannelSplitter(2), dir = gain(1); hi.connect(sp); dir.connect(sur);
  /* part[聲道][聲源]：左右聲道分給每個固定聲源的音量 */
  const part = [[], []], TH0 = 2 * Math.PI / N;
  for (let k = 0; k < N; k++) {
    const p = ctx.createPanner(), th = k * TH0; p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0; p.coneInnerAngle = p.coneOuterAngle = 360;
    if (p.positionX) { p.positionX.value = Math.sin(th); p.positionY.value = 0; p.positionZ.value = -Math.cos(th); } else p.setPosition(Math.sin(th), 0, -Math.cos(th));   // 舊 Safari 只有 setPosition
    const bus = gain(1 - .05 * Math.cos(th) + .03 * Math.cos(th) * Math.cos(th));   // 後面本來會小聲約 1 dB，補回來
    bus.channelCount = 1; bus.channelCountMode = 'explicit'; chain(bus, p, dir);
    part.forEach((l, i) => { const g = gain(0); sp.connect(g, i); g.connect(bus); l.push(g); });
  }
  const cv = ctx.createConvolver(), wet = gain(0); cv.normalize = false; cv.buffer = impulse(ctx); chain(hi, bq('highpass', 260, BW), cv, wet, sur);

  /* 限幅：門檻 -1 dB，只碰瞬間的峰值；再低的話，本來就很大聲的歌一開環繞會被持續壓小約 2 dB。壓縮器先收（規格規定它會自動補增益，算出來扣掉），最後用柔性削峰保證不超過 0 dBFS */
  const TH = -1, REL = .1, cp = ctx.createDynamicsCompressor(); cp.threshold.value = TH; cp.knee.value = 0; cp.ratio.value = 20; cp.attack.value = .002; cp.release.value = REL;
  const clip = ctx.createWaveShaper(), cu = new Float32Array(4097); for (let i = 0; i < 4097; i++) { const x = i / 2048 - 1, a = Math.abs(x); cu[i] = a <= .9 ? x : Math.sign(x) * (.9 + .09 * Math.tanh((a - .9) / .09)); } clip.curve = cu;
  const fx = gain(1), raw = gain(0), output = gain(1);
  chain(mix, cp, gain(lin((TH - TH / 20) * .6)), clip, fx, output); chain(input, raw, output);

  /* 旋轉：角度 φ 由 sin／cos 兩個同相的振盪器給；左右聲道的方向是 φ∓寬度，跟聲源 k 的夾角的 cos 是兩個振盪器的線性組合，再由 WaveShaper 換成音量 */
  const osc = [], rot = [], run = []; let ph = { p: 0, t: ctx.currentTime, f0: 1 / cfg.t, f1: 1 / cfg.t }, TF = .15, conn = false, cur = null, fixA = cfg.a;
  [[0, 1], [1, 0]].forEach(([re, im]) => { const o = ctx.createOscillator(); o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, re]), new Float32Array([0, im]), { disableNormalization: true })); o.frequency.value = 1 / cfg.t; o.start(); osc.push(o); });
  const sh = new Float32Array(2049); for (let i = 0; i < 2049; i++) sh[i] = share(i / 1024 - 1);
  part.forEach(l => {
    const S = gain(1), C = gain(1), g = [gain(0), gain(0), gain(0), gain(0)]; [[0, S], [1, S], [1, C], [0, C]].forEach(([o, to], j) => { osc[o].connect(g[j]); g[j].connect(to); }); rot.push(g);   // S＝sin(φ＋α)、C＝cos(φ＋α)
    l.forEach((v, k) => { const a = gain(Math.sin(k * TH0)), b = gain(Math.cos(k * TH0)), w = ctx.createWaveShaper(), on = gain(0); w.curve = sh; S.connect(a); C.connect(b); a.connect(w); b.connect(w); w.connect(on); on.connect(v.gain); run.push(on); });
  });
  const phase = t => { const d = Math.max(0, t - ph.t); return ph.p + ph.f1 * d + (ph.f0 - ph.f1) * TF * (1 - Math.exp(-d / TF)); };   // 轉了幾圈
  const angle = t => { t = t == null ? ctx.currentTime : t; const a = cur && cur.fix ? fixA : phase(t) * 360; return ((a % 360) + 360) % 360; };
  /* 一律只疊加 setTargetAtTime、不取消舊的：每次都從當下的值接下去，不會跳。tau 0＝直接設（建立時） */
  function apply(c, tau) {
    const t = ctx.currentTime, to = (p, v, k) => { if (tau) p.setTargetAtTime(v, t, k || tau); else p.value = v; };
    const g = c.e ? c.g : BANDS.map(() => 0);
    eq.forEach((b, i) => to(b.gain, g[i])); to(pre.gain, c.e ? lin(c.pre + headroom(g, sr)) : 1);
    if (c.s && !conn) { eqOut.connect(sIn); sur.connect(mix); conn = true; }
    to(flat.gain, c.s ? 0 : 1); to(sur.gain, c.s ? SUR : 0); to(wet.gain, wetOf(c.w) / SUR);
    if (Math.abs(1 / c.t - ph.f1) > 1e-9) { const f = ph.f1 + (ph.f0 - ph.f1) * Math.exp(-Math.max(0, t - ph.t) / TF); ph = { p: phase(t), t, f0: f, f1: 1 / c.t }; osc.forEach(o => { o.frequency.setTargetAtTime(1 / c.t, t, TF); }); }
    fixA = c.a;
    const T = tau ? Math.max(tau, .09) : 0; run.forEach(g => to(g.gain, c.fix ? 0 : 1, T));
    part.forEach((l, i) => {
      const a = (i ? 1 : -1) * spread(c.w) * RAD; [Math.cos(a), Math.sin(a), Math.cos(a), -Math.sin(a)].forEach((v, j) => to(rot[i][j].gain, v, T));
      l.forEach((v, k) => to(v.gain, c.fix ? share(Math.cos(c.a * RAD + a - k * TH0)) : 0, T));
    });
    cur = c;
  }
  apply(cfg, 0);
  return {
    input, output, apply, angle,
    trim() { if (conn && cur && !cur.s) { try { eqOut.disconnect(sIn); sur.disconnect(mix); } catch (e) {} conn = false; } },   // 環繞關掉、聲音淡完之後拆線，HRTF 與殘響就不用算
    compare(on) { const t = ctx.currentTime; fx.gain.setTargetAtTime(on ? 0 : 1, t, .025); raw.gain.setTargetAtTime(on ? 1 : 0, t, .025); }   // 原音比較
  };
}

/* ================= 設定 ================= */
let cfg = null; const load = () => { let x = null; try { x = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {} return norm(x); };
export const get = () => cfg || (cfg = load());
const active = () => !!(get().s || get().e);
let saveT = 0;
function save() { clearTimeout(saveT); saveT = 0; try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
/* 改設定的唯一入口。要在使用者的點擊裡呼叫（iPhone 要在點擊當下啟動 AudioContext） */
export function set(p) {
  const was = active(); cfg = norm(Object.assign({}, get(), p)); clearTimeout(saveT); saveT = setTimeout(save, 200);
  if (G) { G.apply(cfg, .045); clearTimeout(trimT); trimT = setTimeout(() => G.trim(), 900); }
  /* 先把正在播的歌綁上分身再 gesture()：iPhone 只放行「點擊當下」play() 過的元素 */
  if (active()) { start(false); if (!was) { failed.clear(); binds.forEach(b => claim(b.E._audio)); } gesture(); } else if (was) stop();
  paint();
}
try { addEventListener('storage', e => { if (e.key !== KEY || !cfg) return; cfg = load(); if (G) G.apply(cfg, .045); if (active()) { if (ctx) binds.forEach(b => claim(b.E._audio)); } else stop(); paint(); }); addEventListener('pagehide', () => { if (saveT) save(); }); } catch (e) {}   // 測試在 node 裡只用訊號圖

/* ================= 播放：分身 ================= */
const binds = [], twins = [], rigs = new Map(), seen = new WeakSet(), failed = new Map();
let ctx = null, G = null, an = null, zbuf = null, tapN = null, trimT = 0, tickT = 0, idleT = 0, offT = 0, why = '', told = false, H = {};
const now = () => performance.now(), UA = typeof navigator === 'undefined' ? '' : navigator.userAgent;
const IOS = /iP(hone|ad|od)/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1), MOB = IOS || /Android|Mobi/i.test(UA);   // 手機切到背景時 AudioContext 會停
const SAF = IOS || (/Safari\//.test(UA) && !/Chrom|Android|Edg/.test(UA));
const VOL = typeof HTMLMediaElement === 'undefined' ? null : Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
let volOK = null; const canVol = () => { if (volOK == null) { try { const a = document.createElement('audio'); a.volume = .4; volOK = Math.abs(a.volume - .4) < .01; } catch (e) { volOK = false; } } return volOK; };   // iPhone 的音量唯讀
const tr = s => { try { return H.tr ? H.tr(s) : s; } catch (e) { return s; } };
const current = el => binds.some(b => b.E._audio === el), away = () => MOB && document.hidden;
const urlOf = el => el.currentSrc || el.src || '';

export function bind(E, h) {
  H = h || H; if (binds.some(b => b.E === E)) return; binds.push({ E, h });
  const w = E._wire.bind(E); E._wire = function (a, ...x) { const r = w(a, ...x); watch(a); return r; };
  E.__sfx = { tap };   // js/viz.js 的波紋從這裡讀頻譜（原本的元素這時音量是 0）
  if (E._audio) { watch(E._audio); claim(E._audio); }
}
export const stats = () => ({ cfg: get(), ctx: ctx ? ctx.state : '', graph: !!G, why, angle: G ? G.angle() : null, rigs: [...rigs.values()].map(r => ({ wet: r.wet, k: r.k, v: r.v, real: VOL.get.call(r.el), muted: r.el.muted, at: r.el.currentTime, tw: r.tw.a.currentTime, drift: r.tw.a.currentTime - r.el.currentTime, tries: r.tries, src: r.tw.a.src, cur: current(r.el) })) });
export const _dbg = () => ({ ctx, G, twins, rigs, tap });
function tap() {
  if (!ctx || ctx.state !== 'running' || ![...rigs.values()].some(r => r.wet && current(r.el))) return null;
  if (!tapN) { tapN = ctx.createAnalyser(); tapN.fftSize = 2048; tapN.smoothingTimeConstant = .3; G.input.connect(tapN); }
  return tapN;
}

/* 整首解碼好的分身。只做這個檔案用得到的 audio 介面；跳位置時新舊兩段交叉 30 毫秒，沒有喀聲 */
function bufEl(out) {
  const L = {}, B = { buf: true, paused: true, ended: false, seeking: false, error: null, readyState: 0, duration: NaN };
  let data = null, src = null, g = null, at = 0, t0 = 0, k = 1, url = '', seq = 0, ab = null;
  const fire = n => { const q = seq; setTimeout(() => { if (q === seq) (L[n] || []).forEach(f => f()); }, 0); };
  const pos = () => src ? Math.min(data.duration, at + Math.max(0, ctx.currentTime - t0) * k) : at;
  const cut = () => { if (!src) return; const t = ctx.currentTime, o = src, h = g; at = pos(); src = g = null; o.onended = () => { try { h.disconnect(); } catch (e) {} }; h.gain.cancelScheduledValues(t); h.gain.setTargetAtTime(0, t, .01); try { o.stop(t + .08); } catch (e) {} };
  const run = () => {
    cut(); if (!data) return; if (at >= data.duration) { B.ended = B.paused = true; return; }
    const o = ctx.createBufferSource(), h = ctx.createGain(), t = ctx.currentTime + .005; o.buffer = data; o.playbackRate.value = k; h.gain.setValueAtTime(0, t); h.gain.linearRampToValueAtTime(1, t + .03); o.connect(h); h.connect(out);
    o.onended = () => { if (src !== o) return; at = data.duration; src = g = null; B.ended = B.paused = true; }; src = o; g = h; t0 = t; o.start(t, at);
  };
  const clear = () => { seq++; if (ab) { try { ab.abort(); } catch (e) {} ab = null; } cut(); data = null; at = 0; B.paused = true; B.ended = false; B.error = null; B.readyState = 0; B.duration = NaN; };
  B.addEventListener = (n, f) => { (L[n] = L[n] || []).push(f); };
  B.removeAttribute = () => { url = ''; };
  B.load = () => {
    clear(); if (!url) return; const q = seq; try { ab = new AbortController(); } catch (e) {}
    fetch(url, { mode: /^blob:/.test(url) ? 'same-origin' : 'cors', credentials: 'omit', signal: ab ? ab.signal : undefined }).then(x => { if (!x.ok) throw 0; return x.arrayBuffer(); })
      .then(b => q === seq ? new Promise((y, n) => { const p = ctx.decodeAudioData(b, y, n); if (p && p.catch) p.catch(n); }) : null)   // 舊 Safari 只有回呼
      .then(d => { if (q !== seq || !d) return; ab = null; data = d; B.duration = d.duration; B.readyState = 4; fire('loadedmetadata'); }, () => { if (q === seq) { ab = null; B.error = { code: 4 }; fire('error'); } });
  };
  B.play = () => { if (B.paused) { B.paused = false; B.ended = false; run(); fire('playing'); } return Promise.resolve(); };
  B.pause = () => { cut(); B.paused = true; };
  Object.defineProperties(B, {
    src: { get: () => url, set: v => { clear(); url = v; } },
    currentTime: { get: pos, set: v => { const on = !B.paused; if (on) cut(); at = Math.max(0, +v || 0); B.ended = false; if (on) run(); } },
    playbackRate: { get: () => k, set: v => { if (src) { at = pos(); t0 = Math.max(t0, ctx.currentTime); } k = v; if (src) src.playbackRate.value = v; } }
  });
  return B;
}
/* 這首用哪一種分身：變速時要保持音高，只有 audio 元素做得到；超過 12 分鐘的解碼後太佔記憶體 */
const pick = (tw, el) => SAF && Math.abs(el.playbackRate - 1) < .001 && !(el.duration > 720) ? tw.b : tw.m;

/* 啟動：建 AudioContext 與兩個分身。gest＝在使用者的點擊裡（iPhone 只在這時放行） */
function start(gest) {
  clearTimeout(offT); offT = 0; clearTimeout(idleT);
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) { why = '這個瀏覽器不支援音效處理，播放的是原音'; return false; }
    try { try { ctx = new C({ latencyHint: 'playback' }); } catch (e) { ctx = new C(); } G = buildGraph(ctx, get()); } catch (e) { try { ctx && ctx.close(); } catch (er) {} ctx = G = null; why = '這個瀏覽器不支援音效處理，播放的是原音'; return false; }
    an = ctx.createAnalyser(); an.fftSize = 256; zbuf = new Uint8Array(256); G.input.connect(an); G.output.connect(ctx.destination);
    for (let i = 0; i < 2; i++) {
      const a = new Audio(), g = ctx.createGain(), tw = { a, m: a, b: null, g, rig: null, own: 0, ul: !IOS }; a.__sbOwn = true; a.crossOrigin = 'anonymous'; a.preload = 'auto'; g.gain.value = 0; ctx.createMediaElementSource(a).connect(g); g.connect(G.input); twins.push(tw);
      if (SAF) { tw.b = bufEl(g); tw.b.addEventListener('error', () => { if (tw.rig && tw.a === tw.b) next(tw.rig); }); ['playing', 'loadedmetadata'].forEach(k => tw.b.addEventListener(k, () => { if (tw.rig && tw.a === tw.b) step(tw.rig); })); }
      a.addEventListener('error', () => { if (tw.rig && tw.a === a && a.error && a.error.code !== 1) next(tw.rig); });
      ['playing', 'seeked', 'canplay', 'loadedmetadata'].forEach(k => a.addEventListener(k, () => { if (tw.rig && tw.a === a) step(tw.rig); }));
      /* 不是自己停的：耳機拔掉、來電之類的系統暫停。原本那個也跟著停，不要突然從喇叭出聲 */
      a.addEventListener('pause', () => { const r = tw.rig; if (r && tw.a === a && r.wet && !a.ended && now() - tw.own > 800 && !r.el.paused && !r.el.ended && ctx.state === 'running' && !document.hidden) r.el.pause(); });
    }
    ctx.onstatechange = () => { if (ctx.state !== 'running') { rigs.forEach(r => { if (!r.el.paused) dryNow(r); }); } else rigs.forEach(r => step(r)); paint(); };
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(k => addEventListener(k, gesture, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', vis); addEventListener('pagehide', leave); addEventListener('pageshow', back); addEventListener('online', () => { failed.clear(); again(); });
  }
  if (gest) gesture(); else wake();
  idle(); return true;
}
const wake = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !away()) { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } };
function gesture() {
  if (!ctx || !active()) return;
  if (ctx.state !== 'running' && (playing() || !warm)) wake();
  warm = true;
  if (IOS) twins.forEach(tw => {   // 每個分身都要在點擊裡放過一次，之後換歌才放得出來
    if (tw.ul || tw.busy) return; tw.busy = true; if (tw.rig && tw.a === tw.m) { if (!tw.rig.sAt) align(tw.rig); const p = tw.a.play(); if (p) p.then(() => { tw.ul = true; tw.busy = false; if (tw.rig) step(tw.rig); }, () => { tw.busy = false; }); return; }
    tw.own = now(); tw.m.src = silence(); const p = tw.m.play(), off = ok => { tw.ul = ok; tw.busy = false; if (!tw.rig || tw.a !== tw.m) { tw.own = now(); tw.m.pause(); } }; if (p && p.then) p.then(() => off(true), () => off(false));
  });
}
let hush = '', warm = false;
/* 0.1 秒的無聲檔。用 blob: 不用 data:，PRO SEK“AI” 聊天頁的 CSP（media-src）只放行前者 */
function silence() { if (hush) return hush; const n = 800, d = new DataView(new ArrayBuffer(44 + n)); [0x46464952, 36 + n, 0x45564157, 0x20746d66, 16, 0x10001, 8000, 8000, 0x80001, 0x61746164, n].forEach((v, i) => d.setUint32(i * 4, v, true)); for (let i = 0; i < n; i++) d.setUint8(44 + i, 128); return (hush = URL.createObjectURL(new Blob([d], { type: 'audio/wav' }))); }
const playing = () => { for (const r of rigs.values()) if (!r.el.paused && !r.el.ended) return true; return false; };
/* 沒在播 1.5 秒（等殘響收完）就讓 AudioContext 停下來，不耗電；旋轉也停在原地，再播時接著轉 */
function idle() { clearTimeout(idleT); idleT = setTimeout(() => { idleT = 0; if (ctx && ctx.state === 'running' && !playing()) ctx.suspend().catch(() => {}); }, 1500); }

/* 全部關掉：先交叉回原音，再把元素還原、停掉 AudioContext */
function stop() {
  why = ''; if (!ctx) return; rigs.forEach(r => setWet(r, false)); clearTimeout(offT);
  offT = setTimeout(() => { offT = 0; [...rigs.values()].forEach(drop); G.trim(); clearTimeout(tickT); tickT = 0; ctx.suspend().catch(() => {}); }, 450);
}

/* ---- 跟著引擎的元素 ---- */
function watch(el) {
  if (!el || seen.has(el)) return; seen.add(el);
  const on = (k, f) => el.addEventListener(k, () => { if (active()) f(rigs.get(el)); });
  on('play', () => { const u = urlOf(el), f = failed.get(u); if (f && f.s === LATER && now() - f.t > 3000) failed.delete(u); claim(el); }); on('playing', r => { if (r) r.stall = 0; claim(el); });
  on('pause', r => { if (r) { hold(r.tw); idle(); } }); on('ended', r => { if (r) { hold(r.tw); idle(); } });
  on('waiting', r => { if (r && !el.seeking) { r.stall = now(); r.stAt = el.currentTime; hold(r.tw); } });
  on('seeking', r => { if (r) { align(r); r.badAt = 0; } }); on('seeked', r => { if (r) { align(r); step(r); } });
  on('ratechange', r => { if (!r) return; if (pick(r.tw, el) !== r.tw.a) { drop(r); claim(el); } else rate(r, 0); }); on('volumechange', r => { if (r) level(r); });
  el.addEventListener('emptied', () => { const r = rigs.get(el); if (r) drop(r); });   // 換網址、被引擎丟掉：還原成原本的樣子
}
function claim(el) {
  if (!el || !active() || el.paused || el.ended || !current(el) || away()) return;
  const url = urlOf(el); const bad = failed.get(url); if (!url) return; if (bad) { if (now() - bad.t < 6e4) { say(bad.s); return; } failed.delete(url); }
  if (!start(false)) { paint(); return; }
  let r = rigs.get(el);
  if (r && r.url !== url) { drop(r); r = null; }
  if (!r) {
    let tw = twins.find(t => !t.rig) || twins.find(t => !current(t.rig.el)) || twins[0]; if (tw.rig) drop(tw.rig); tw.a = pick(tw, el);
    r = { el, tw, url, v: VOL.get.call(el), k: 1, wet: false, tries: 0, lead: tw.a.buf ? 0 : .05, dz: 0, fix: 0, at: now(), sAt: 0, badAt: 0, zero: 0, list: sources(url), ramp: 0 }; tw.rig = r; rigs.set(el, r); why = '';
    if (canVol()) Object.defineProperty(el, 'volume', { configurable: true, get: () => r.v, set: v => { VOL.set.call(el, v * r.k); r.v = +v; level(r); } });
    /* 量過網速、確定很慢時：分身是同一首再載一份，等原本那份緩衝夠了才載，不要害正在播的一直斷（這段時間播原音） */
    if (lag(el)) r.wait = 1; else next(r);
  }
  step(r); kick();
}
/* 分身的來源：同一個網址；不能跨網域讀就換鏡像的同一個檔，最後加個參數避開瀏覽器裡沒帶 CORS 的舊快取 */
function sources(u) {
  const m = /^https:\/\/storage\.(sekai\.best|pjsk\.moe)\/sekai-(jp|tc|tw)-assets\/(.+)$/.exec(u), l = [u];
  if (m) l.push(m[1] === 'pjsk.moe' ? 'https://storage.sekai.best/sekai-' + (m[2] === 'jp' ? 'jp' : 'tc') + '-assets/' + m[3] : 'https://storage.pjsk.moe/sekai-' + (m[2] === 'jp' ? 'jp' : 'tw') + '-assets/' + m[3]);
  if (/^https?:/.test(u)) l.push(u + (u.indexOf('?') < 0 ? '?' : '&') + 'sfx=1');
  return l;
}
const lag = el => { const b = binds.find(x => x.E._audio === el), E = b && b.E; return !!(E && E._ahead && E._rate > 0 && E._rate < 3 && !E._ahead()); };
const NOFX = '這首的音源不支援音效處理，播放的是原音', LATER = '音效暫時載不到，播放的是原音';
function next(r) {
  const u = r.list.shift(), a = r.tw.a; if (!u) return fail(r);
  if (r.wet) setWet(r, false); r.at = now(); r.tries = 0; r.sAt = 0; r.tw.own = now(); a.src = u; a.load();
}
/* 載不到：網址還連得上＝來源不給處理；連不上、離線、逾時＝暫時的。兩種都只記一分鐘，之後會再試，不必重新整理頁面 */
function fail(r, sure) {
  const f = { t: now(), s: sure ? NOFX : LATER }, done = s => { f.s = s; if (current(r.el) && failed.get(r.url) === f) say(s); }; failed.set(r.url, f); if (failed.size > 200) failed.delete(failed.keys().next().value);
  setWet(r, false); setTimeout(() => { if (rigs.get(r.el) === r) drop(r); }, 250); setTimeout(again, 61000);
  if (sure || r.slow || navigator.onLine === false || !/^https?:/.test(r.url)) return done(f.s);
  let c = null; try { c = new AbortController(); } catch (e) {} const t = setTimeout(() => { if (c) c.abort(); }, 4000);
  fetch(r.url, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: c ? c.signal : undefined }).then(() => done(NOFX), () => done(LATER)).then(() => clearTimeout(t));
}
const again = () => { if (active() && ctx) binds.forEach(b => claim(b.E._audio)); };
function say(s) { why = s; paint(); if (!told) { told = true; try { H.toast && H.toast(tr(s)); } catch (e) {} } }

const lat = () => Math.min(.3, +ctx.outputLatency || 0);   // Web Audio 多出來的延遲：分身先走這麼多，聽到的位置才對得上歌詞
function align(r) { const a = r.tw.a, t = r.el.currentTime + (r.el.paused ? 0 : lat() + r.lead); r.sAt = now(); r.at0 = 0; r.dz = 0; r.fix = 0; try { a.currentTime = isFinite(a.duration) ? Math.min(t, a.duration) : t; } catch (e) {} }
function rate(r, d) { const k = r.el.playbackRate * (1 - Math.max(-.008, Math.min(.008, d / 4))); try { r.tw.a.preservesPitch = r.el.preservesPitch; if (Math.abs(r.tw.a.playbackRate - k) > 1e-4) r.tw.a.playbackRate = k; } catch (e) {} }
function hold(tw) { if (!tw.a.paused) { tw.own = now(); tw.a.pause(); } }
/* _gl：iPhone 不能改音量，音量拉平（js/amplevel.js）的倍率在這裡乘 */
function level(r) { r.tw.g.gain.setTargetAtTime(r.wet ? (canVol() ? (r.el.muted ? 0 : r.v) : r.el._gl || 1) : 0, ctx.currentTime, .035); }
function dry(r, k) { r.k = k; if (canVol()) VOL.set.call(r.el, Math.max(0, Math.min(1, r.v * k))); else r.el.muted = k < .5; }
const vizHold = (r, on) => binds.forEach(b => { try { if (b.E.__vizHold) b.E.__vizHold(r.el, on); } catch (e) {} });
/* 原音 ↔ 分身交叉，約 0.14 秒 */
function setWet(r, on) {
  if (r.wet === on) return; r.wet = on; r.badAt = 0; level(r); clearInterval(r.ramp); if (!on) vizHold(r, false);
  const from = r.k, to = on ? 0 : 1, t0 = now(); if (document.hidden) { dry(r, to); if (on) vizHold(r, true); paint(); return; }
  r.ramp = setInterval(() => { const x = Math.min(1, (now() - t0) / 140); dry(r, from + (to - from) * x); if (x === 1) { clearInterval(r.ramp); if (on) vizHold(r, true); } }, 16); paint();
}
function dryNow(r) { if (!r.wet && r.k === 1) return; clearInterval(r.ramp); r.wet = false; r.badAt = 0; vizHold(r, false); dry(r, 1); level(r); paint(); }
function drop(r) {
  clearInterval(r.ramp); clearTimeout(r.re); r.k = 1; r.wet = false; vizHold(r, false); rigs.delete(r.el);
  if (canVol()) { try { delete r.el.volume; VOL.set.call(r.el, Math.max(0, Math.min(1, r.v))); } catch (e) {} } else r.el.muted = false;
  const tw = r.tw, a = tw.a; tw.rig = null; tw.g.gain.setTargetAtTime(0, ctx.currentTime, .015);
  tw.own = now(); setTimeout(() => { if (tw.rig && tw.a === a) return; tw.own = now(); a.pause(); a.removeAttribute('src'); a.load(); }, 90); idle();
}
/* 對齊、出聲、退回：所有事件與每 0.25 秒都走這裡 */
function step(r) {
  const el = r.el, a = r.tw.a, t = now(); if (rigs.get(el) !== r) return;
  if (r.wait) { if (lag(el)) return; r.wait = 0; next(r); }
  if (r.stall && (el.currentTime > r.stAt + .05 || (el.readyState >= 3 && t - r.stall > 300))) r.stall = 0;   // 有的瀏覽器緩衝完沒補 playing：原本的元素有在走就繼續，不然會一直無聲
  if (el.paused || el.ended || (r.stall && !(a.buf && t - r.stall < 1200))) { hold(r.tw); return; }   // 整首都在手上的，原本的元素短暫緩衝時照播
  if (ctx.state !== 'running') { wake(); if (r.wet) { if (!r.badAt) r.badAt = t; else if (t - r.badAt > 500) dryNow(r); } return; }   // 剛按播放、正在叫醒：等半秒，叫不醒就用原音
  if (a.readyState < 1) { if (r.wet) setWet(r, false); if (t - r.at > (a.buf ? 45000 : 15000)) { r.slow = true; next(r); } return; }
  if (r.stall && !a.paused) return;
  if (a.paused && !a.ended) { r.tw.own = t; if (!r.sAt) align(r); const p = a.play(); if (p && p.catch) p.catch(e => { if (e && e.name === 'NotAllowedError' && rigs.get(el) === r) { r.tw.ul = false; dryNow(r); } }); }
  const d = a.currentTime - el.currentTime - lat(), run = !a.paused && !a.seeking && !el.seeking && a.readyState >= 3 && (a.buf || el.readyState >= 2);
  if (run && !r.at0) r.at0 = t;
  if (!run) { if (r.wet) { if (!r.badAt) r.badAt = t; else if (t - r.badAt > 600) setWet(r, false); } else if (t - r.at > 15000 && a.readyState < 3) { r.slow = true; next(r); } return; }
  r.badAt = 0;
  if (r.wet) {
    /* 對時看平滑後的差，差很多才動、動了就固定幅度修到夠近為止：每次改速度都可能聽得出來，不能跟著時間讀數的抖動一直改 */
    r.dz += (d - r.dz) * .15;
    if (a.buf ? Math.abs(d) > 1 || (Math.abs(r.dz) > .25 && t - r.sAt > 1500) : Math.abs(d) > .3) { if (!a.buf) { setWet(r, false); r.tries = 0; } align(r); return; }
    const f = Math.abs(r.dz) > .06 ? Math.sign(r.dz) : r.fix && r.dz * r.fix > .015 ? r.fix : 0; if (f !== r.fix) { r.fix = f; rate(r, f * .02); }
  }
  else if (t - r.at0 > 130) {   // 剛跳過去的頭一下時間還不準，等它走穩再量
    if (Math.abs(d) > .04 && r.tries < 5) { r.tries++; r.lead = Math.max(-.2, Math.min(.5, r.lead - d)); align(r); }
    else if (Math.abs(d) > .5) { r.tries = 0; r.lead = .05; align(r); } else { r.at = t; rate(r, 0); setWet(r, true); }
  } else { clearTimeout(r.re); r.re = setTimeout(() => step(r), 140); }
  /* 一直是全 0：多半是讀不到資料，退回原音（歌曲開頭的空白最多約 9 秒，不會誤判） */
  if (r.wet && !a.buf && r.v > .05 && current(el)) { an.getByteTimeDomainData(zbuf); if (zbuf.every(x => x === 128)) { if (!r.zero) r.zero = t; else if (t - r.zero > 15000) fail(r, true); } else r.zero = 0; }
}
function kick() {
  if (tickT) return; tickT = setTimeout(function f() { tickT = 0; if (!active()) return; rigs.forEach(r => step(r)); if (playing()) tickT = setTimeout(f, 250); }, 60);
}

/* ---- 背景、鎖定畫面、返回快取 ---- */
function leave() { rigs.forEach(r => { dryNow(r); hold(r.tw); }); }
function back() { if (!active() || document.hidden) return; wake(); binds.forEach(b => { const el = b.E._audio; if (el) { const r = rigs.get(el); if (r) { r.tries = 0; r.sAt = 0; r.at = now(); } claim(el); } }); }
function vis() { if (!MOB) { if (!document.hidden) back1(); return; } if (document.hidden) { leave(); try { ctx.suspend().catch(() => {}); } catch (e) {} } else back(); }
const back1 = () => { wake(); if (active()) { rigs.forEach(r => step(r)); kick(); } };

/* ================= 面板 ================= */
const CSS = `
.sfx{--fb:var(--card,var(--bg,#fff));--fs:var(--card-2,var(--soft,#f0f1f5));--fl:var(--border,var(--line,#d9dce5));--ft:var(--text,#1c2233);--fm:var(--text-2,var(--text-muted,#5a6278));--fa:var(--accent-solid,var(--ac,var(--accent,#4455dd)));
position:fixed;z-index:2147482000;right:24px;bottom:24px;width:408px;max-width:calc(100vw - 24px);max-height:min(760px,calc(100vh - 48px));overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;box-sizing:border-box;padding:8px 16px 16px;border:1px solid var(--fl);border-radius:16px;background:var(--fb);color:var(--ft);font-size:14px;line-height:1.5;text-align:left;box-shadow:0 12px 40px -12px rgba(0,0,0,.4)}
.sfx.dk{--fb:#23232a;--fs:#34343e;--fl:rgba(255,255,255,.16);--ft:#fff;--fm:rgba(255,255,255,.72);--fa:#8fb4ff;color-scheme:dark}
.sfx *{box-sizing:border-box}.sfx-bk{touch-action:none;position:fixed;inset:0;z-index:2147481999;background:rgba(0,0,0,.35)}
.sfx button{font:inherit;color:inherit;border:0;background:none;cursor:pointer;margin:0;-webkit-tap-highlight-color:transparent}
.sfx button:focus-visible,.sfx [tabindex]:focus-visible,.sfx input:focus-visible{outline:2px solid var(--fa);outline-offset:2px}
.sfx-h{display:flex;align-items:center;gap:8px;min-height:44px}.sfx-h h2{flex:1;margin:0;font-size:17px;font-weight:700;color:var(--ft);outline:0}
.sfx .sfx-h h2:focus-visible{outline:0!important}
.sfx-h .cmp{height:36px;padding:0 12px;border:1px solid var(--fl);border-radius:10px;font-size:13px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}.sfx-h .cmp[aria-pressed="true"]{background:var(--fa);border-color:var(--fa);color:var(--fb)}.sfx .cmp:disabled{opacity:.45;cursor:default}
.sfx-h .x{display:grid;place-items:center;width:44px;height:44px;margin-right:-12px;border-radius:12px}.sfx-h .x::after{inset:0}.sfx-h .x svg{width:20px;height:20px}
.sfx-tip{margin:0 0 4px;font-size:13px;color:var(--fm)}
.sfx-s{border-top:1px solid var(--fl);padding:4px 0 12px;margin-top:8px}
.sfx-r{display:flex;align-items:center;gap:8px;min-height:44px}.sfx-r h3{flex:1;margin:0;font-size:15px;font-weight:700;color:var(--ft)}
.sfx-r .rs{height:36px;padding:0 8px;font-size:13px;color:var(--fm);border-radius:8px}
.sfx .sw{position:relative;flex:none;width:48px;height:44px}.sfx .sw::before{content:"";position:absolute;left:0;right:0;top:8px;height:28px;border-radius:14px;background:var(--fs);border:1px solid var(--fl);transition:background .15s}
.sfx .sw::after{content:"";position:absolute;left:4px;top:12px;width:20px;height:20px;border-radius:50%;background:var(--fm);transition:transform .15s,background .15s}
.sfx .sw[aria-checked="true"]::before{background:var(--fa);border-color:var(--fa)}.sfx .sw[aria-checked="true"]::after{transform:translateX(20px);background:var(--fb)}
.sfx-su{display:flex;gap:16px;align-items:center}.sfx-su .c{flex:1;min-width:0}
.sfx-ring{flex:none;width:136px;height:136px;border-radius:50%;touch-action:none;cursor:pointer;user-select:none;-webkit-user-select:none}.sfx-ring svg{display:block;width:100%;height:100%;overflow:visible}
.sfx-ring text{font-size:10px;fill:var(--fm);text-anchor:middle;dominant-baseline:central}
.sfx-seg{display:flex;padding:2px;margin-bottom:4px;border-radius:10px;background:var(--fs)}.sfx-seg button{flex:1;height:36px;border-radius:8px;font-size:13px;color:var(--fm)}.sfx-seg button[aria-pressed="true"]{background:var(--fb);color:var(--ft);font-weight:700}
.sfx label.l{display:block}.sfx label.l span{display:flex;justify-content:space-between;font-size:13px;color:var(--fm)}.sfx label.l b{font-weight:600;color:var(--ft);font-variant-numeric:tabular-nums}
.sfx input[type=range]{display:block;width:100%;height:28px;margin:0;background:none;accent-color:var(--fa);cursor:pointer}.sfx .off{opacity:.4}
.sfx-ps{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}.sfx-ps button{height:36px;padding:0 12px;border:1px solid var(--fl);border-radius:10px;font-size:13px}.sfx-ps button[aria-pressed="true"]{background:var(--fa);border-color:var(--fa);color:var(--fb);font-weight:700}
.sfx-eq{display:flex;margin:0 -4px 8px}.sfx-b{flex:1 1 0;min-width:0;padding:0 1px;text-align:center;touch-action:none;cursor:ns-resize;user-select:none;-webkit-user-select:none;border-radius:8px;font-variant-numeric:tabular-nums}
.sfx-b i{display:block;font-style:normal;font-size:11px;line-height:18px;color:var(--ft)}.sfx-b em{display:block;font-style:normal;font-size:11px;line-height:18px;color:var(--fm)}
.sfx-b .t{position:relative;display:block;height:136px;margin:6px 0}.sfx-b .t::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:4px;margin-left:-2px;border-radius:2px;background:var(--fl)}.sfx-b .t::after{content:"";position:absolute;left:-1px;right:-1px;top:50%;border-top:1px solid var(--fl)}
.sfx-b u{position:absolute;left:50%;width:4px;margin-left:-2px;background:var(--fa);z-index:1}.sfx-b s{position:absolute;left:50%;width:20px;height:20px;margin:-10px;border-radius:50%;background:var(--fa);border:3px solid var(--fb);box-shadow:0 0 0 1px var(--fa);z-index:2}
.sfx-n{margin:4px 0 0;font-size:13px;color:var(--fm)}.sfx-n:empty{display:none}
@media (min-width:601px){.sfx:not(.dk){bottom:96px;max-height:min(760px,calc(100vh - 112px))}}
@media (max-width:600px){.sfx{left:0;right:0;bottom:0;width:auto;max-width:none;max-height:88vh;max-height:88dvh;border-width:1px 0 0;border-radius:16px 16px 0 0;padding-bottom:calc(16px + env(safe-area-inset-bottom,0px))}}
@media (prefers-reduced-motion:reduce){.sfx *,.sfx *::before,.sfx *::after{transition:none!important}}`;
let pan = null, ui = null, raf = 0, rT = 0, anchor = null, cmp = false;
const hz = f => f >= 1000 ? f / 1000 + 'k' : String(f), sg = v => (v > 0 ? '+' : v < 0 ? '−' : '') + (Math.round(Math.abs(v) * 10) / 10);
const f1 = (s, v) => tr(s).replace('{0}', v);
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt) e.textContent = txt; if (t === 'button') e.type = 'button'; return e; };
export const isOpen = () => !!pan;
export function closePanel(focus) {
  if (!pan) return; pan.remove(); if (ui.bk) ui.bk.remove(); pan = ui = null; cancelAnimationFrame(raf); clearTimeout(rT); if (cmp) setCmp(false);
  removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', outside, true); if (anchor) { anchor.setAttribute('aria-expanded', 'false'); if (focus !== false) { try { anchor.focus({ preventScroll: true }); } catch (e) {} } } anchor = null; if (saveT) save();
}
/* 手機的遮罩不在這裡收：pointerdown 就拿掉的話，同一下的 click 會點到底下的東西（全螢幕播放器會跟著關掉） */
const outside = e => { if (pan && e.target !== ui.bk && !pan.contains(e.target) && !(anchor && anchor.contains(e.target))) closePanel(false); };
function setCmp(on) { cmp = on; if (G) G.compare(on); if (ui) ui.cmp.setAttribute('aria-pressed', String(on)); }
/* 鍵盤：在 window 的捕獲階段先接，不讓全螢幕播放器把方向鍵當快轉、把 Esc 當收合（方向鍵調 range 是瀏覽器內建，不受影響） */
function key(e) {
  if (!pan) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return; }
  if (!pan.contains(e.target)) return; e.stopPropagation();
  if (e.key === 'Tab') {
    const l = [...pan.querySelectorAll('button:not(:disabled),input,[tabindex="0"]')].filter(x => x.getClientRects().length), a = document.activeElement;
    if (e.shiftKey && (a === l[0] || a === ui.h)) { e.preventDefault(); l[l.length - 1].focus(); } else if (!e.shiftKey && a === l[l.length - 1]) { e.preventDefault(); l[0].focus(); } return;
  }
  if (e.target === ui.cmp && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) { setCmp(true); addEventListener('keyup', () => setCmp(false), { once: true, capture: true }); } return; }
  const b = e.target.__b, d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 3, PageDown: -3 }[e.key];
  if (b != null) { const v = e.key === 'Home' ? -MAXG : e.key === 'End' ? MAXG : e.key === '0' ? 0 : d ? get().g[b] + d : null; if (v != null) { e.preventDefault(); band(b, v); } }
  else if (e.target === ui.ring && (d || e.key === 'Home')) { e.preventDefault(); set({ s: 1, fix: 1, a: e.key === 'Home' ? 0 : ((Math.round(here() / 15) * 15 + d * 15) % 360 + 360) % 360 }); }
}
function band(i, v) { const g = get().g.slice(); g[i] = Math.max(-MAXG, Math.min(MAXG, Math.round(v * 2) / 2)); set({ e: 1, p: 'my', g, c: g }); }
const here = () => get().fix ? get().a : G ? G.angle() : 0;

export function openPanel(btn, host) {
  if (pan) { closePanel(); return; }
  if (!document.getElementById('sfx-css')) { const s = el('style'); s.id = 'sfx-css'; s.textContent = CSS; document.head.appendChild(s); }
  anchor = btn || null; const phone = innerWidth <= 600, at = host || document.body; pan = el('div', 'sfx' + (host ? ' dk' : '')); ui = {};
  pan.setAttribute('role', 'dialog'); pan.setAttribute('aria-label', tr('音效')); if (phone) { pan.setAttribute('aria-modal', 'true'); ui.bk = el('div', 'sfx-bk'); at.appendChild(ui.bk); ui.bk.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); closePanel(); }); }
  const sw = (name, k) => { const b = el('button', 'sw'); b.setAttribute('role', 'switch'); b.setAttribute('aria-label', tr(name)); b.onclick = () => set({ [k]: get()[k] ? 0 : 1 }); return b; };
  const sec = (name, k, rs, fn) => { const s = el('section', 'sfx-s'), r = el('div', 'sfx-r'), b = el('button', 'rs', tr('重設')); b.setAttribute('aria-label', tr(rs)); b.onclick = fn; ui['sw' + k] = sw(name, k); r.append(el('h3', '', tr(name)), b, ui['sw' + k]); s.append(r); return s; };
  const range = (name, k, a, b, st, on) => { const l = el('label', 'l'), sp = el('span'), v = el('b'), i = el('input'); i.type = 'range'; i.min = a; i.max = b; i.step = st; i.oninput = () => set(Object.assign({ [k]: +i.value }, on)); sp.append(el('em', '', tr(name)), v); sp.firstChild.style.fontStyle = 'normal'; l.append(sp, i); ui[k] = i; ui[k + 'v'] = v; ui[k + 'l'] = l; return l; };

  const h = el('div', 'sfx-h'), x = el('button', 'x'); ui.h = el('h2', '', tr('音效')); ui.h.tabIndex = -1; x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; x.setAttribute('aria-label', tr('關閉')); x.onclick = () => closePanel();
  ui.cmp = el('button', 'cmp', tr('按住聽原音')); ui.cmp.setAttribute('aria-pressed', 'false'); ui.cmp.addEventListener('contextmenu', e => e.preventDefault());
  ui.cmp.addEventListener('pointerdown', e => { if (e.button) return; try { ui.cmp.setPointerCapture(e.pointerId); } catch (er) {} setCmp(true); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(k => ui.cmp.addEventListener(k, () => { if (cmp) setCmp(false); }));
  h.append(ui.h, ui.cmp, x); pan.append(h, el('p', 'sfx-tip', tr('戴耳機效果最明顯')));

  /* 環繞 */
  const s1 = sec('環繞音效', 's', '重設環繞音效', () => set({ t: 16, w: 60, fix: 0, a: 0 })), su = el('div', 'sfx-su'), c = el('div', 'c'), seg = el('div', 'sfx-seg');
  ui.ring = el('div', 'sfx-ring'); ui.ring.tabIndex = 0;
  ui.ring.innerHTML = `<svg viewBox="0 0 136 136" aria-hidden="true"><circle cx="68" cy="68" r="44" fill="none" stroke="var(--fl)" stroke-width="2"/><g fill="var(--fs)" stroke="var(--fm)" stroke-width="1.5" stroke-linejoin="round"><path d="M64 56l4-7 4 7"/><ellipse cx="55" cy="68" rx="3" ry="5"/><ellipse cx="81" cy="68" rx="3" ry="5"/><circle cx="68" cy="68" r="13"/></g><text x="68" y="8">${tr('前方')}</text><text x="140" y="68" style="text-anchor:end">${tr('右邊')}</text><text x="68" y="129">${tr('後方')}</text><text x="0" y="68" style="text-anchor:start">${tr('左邊')}</text><g data-g><circle data-l r="5" fill="var(--fa)" opacity=".5"/><circle data-r r="5" fill="var(--fa)" opacity=".5"/><circle cx="68" cy="24" r="8" fill="var(--fa)" stroke="var(--fb)" stroke-width="2"/></g></svg>`;
  ui.dot = ui.ring.querySelector('[data-g]'); ui.dl = ui.ring.querySelector('[data-l]'); ui.dr = ui.ring.querySelector('[data-r]');
  const aim = e => { const b = ui.ring.getBoundingClientRect(), a = Math.atan2(e.clientX - b.left - b.width / 2, b.top + b.height / 2 - e.clientY) / RAD; set({ s: 1, fix: 1, a: Math.round((a + 360) % 360) % 360 }); };
  ui.ring.addEventListener('pointerdown', e => { if (e.button) return; try { ui.ring.setPointerCapture(e.pointerId); } catch (er) {} ui.ring.__d = 1; aim(e); }); ui.ring.addEventListener('pointermove', e => { if (ui && ui.ring.__d) aim(e); }); ['pointerup', 'pointercancel'].forEach(k => ui.ring.addEventListener(k, () => { if (ui) ui.ring.__d = 0; }));
  ui.go = el('button', '', tr('順時針旋轉')); ui.st = el('button', '', tr('固定方向')); ui.go.onclick = () => set({ s: 1, fix: 0 }); ui.st.onclick = () => set({ s: 1, fix: 1, a: Math.round(here()) % 360 }); seg.append(ui.go, ui.st);
  c.append(seg, range('旋轉一圈', 't', 8, 40, 1, { s: 1, fix: 0 }), range('寬度', 'w', 0, 100, 5, { s: 1 })); su.append(ui.ring, c); s1.append(su); pan.append(s1);

  /* EQ */
  const s2 = sec('等化器', 'e', '重設等化器', () => set({ p: 'flat', pre: 0 })), ps = el('div', 'sfx-ps'), eq = el('div', 'sfx-eq'); ui.ps = {};
  Object.keys(PRESETS).concat('my').forEach(k => { const b = ui.ps[k] = el('button', '', tr(k === 'my' ? '自訂' : PRESETS[k][0])); b.onclick = () => set(k === 'my' ? { e: 1, p: 'my', g: get().c || get().g, c: get().c || get().g } : { e: 1, p: k }); ps.append(b); });
  ui.b = BANDS.map((f, i) => {
    const b = el('div', 'sfx-b'), v = el('i'), t = el('span', 't'), u = el('u'), k = el('s'); b.__b = i; b.tabIndex = 0; b.setAttribute('role', 'slider'); b.setAttribute('aria-orientation', 'vertical'); b.setAttribute('aria-valuemin', -MAXG); b.setAttribute('aria-valuemax', MAXG); b.setAttribute('aria-label', hz(f) + ' Hz');
    t.append(u, k); b.append(v, t, el('em', '', hz(f)));
    const mv = e => { const r = t.getBoundingClientRect(), x = (r.top + r.height / 2 - e.clientY) / (r.height / 2) * MAXG; band(i, Math.abs(x) < .6 ? 0 : x); };
    b.addEventListener('pointerdown', e => { if (e.button) return; try { b.setPointerCapture(e.pointerId); } catch (er) {} b.__d = 1; if (t.contains(e.target) || e.target === t) mv(e); }); b.addEventListener('pointermove', e => { if (b.__d) mv(e); }); ['pointerup', 'pointercancel'].forEach(n => b.addEventListener(n, () => { b.__d = 0; })); b.addEventListener('dblclick', () => band(i, 0));
    eq.append(b); return { b, v, u, k };
  });
  s2.append(ps, eq, range('前級增益', 'pre', -MAXG, MAXG, 1, { e: 1 })); pan.append(s2);
  ui.n = el('p', 'sfx-n'); ui.n.setAttribute('role', 'status'); pan.append(ui.n); if (MOB) pan.append(el('p', 'sfx-n', tr('手機鎖定畫面或切到背景時，會改放原音')));

  /* 在全螢幕播放器裡：不要觸發它的點擊與下滑收合 */
  ['click', 'touchstart', 'touchmove', 'touchend'].forEach(k => [pan, ui.bk].forEach(x => x && x.addEventListener(k, e => e.stopPropagation(), { passive: true })));
  at.appendChild(pan); if (anchor) anchor.setAttribute('aria-expanded', 'true'); addEventListener('keydown', key, true); setTimeout(() => { if (pan) document.addEventListener('pointerdown', outside, true); }, 0);
  try { ui.h.focus({ preventScroll: true }); } catch (e) {} paint();
}
function put(e, k, v) { if (e.getAttribute(k) !== v) e.setAttribute(k, v); }
function paint() {
  if (!ui || !ui.n) return; const c = get();
  put(ui.sws, 'aria-checked', String(!!c.s)); put(ui.swe, 'aria-checked', String(!!c.e)); ui.cmp.disabled = !active(); put(ui.go, 'aria-pressed', String(!c.fix)); put(ui.st, 'aria-pressed', String(!!c.fix));
  ui.t.value = c.t; ui.tv.textContent = f1('{0} 秒', c.t); put(ui.t, 'aria-valuetext', ui.tv.textContent); ui.tl.classList.toggle('off', !!c.fix); ui.w.value = c.w; ui.wv.textContent = c.w + '%'; ui.pre.value = c.pre; ui.prev.textContent = sg(c.pre) + ' dB'; put(ui.pre, 'aria-valuetext', sg(c.pre) + ' dB');
  Object.keys(ui.ps).forEach(k => put(ui.ps[k], 'aria-pressed', String(c.p === k)));
  ui.b.forEach((b, i) => { const v = c.g[i], y = 50 - v / MAXG * 50; b.v.textContent = sg(v); b.k.style.top = y + '%'; b.u.style.top = Math.min(y, 50) + '%'; b.u.style.height = Math.abs(y - 50) + '%'; put(b.b, 'aria-valuenow', String(v)); put(b.b, 'aria-valuetext', sg(v) + ' dB'); });
  const o = spread(c.w) * RAD; [[ui.dl, -o], [ui.dr, o]].forEach(([d, a]) => { d.setAttribute('cx', 68 + 44 * Math.sin(a)); d.setAttribute('cy', 68 - 44 * Math.cos(a)); });
  const n = active() && why ? tr(why) : ''; if (ui.n.textContent !== n) ui.n.textContent = n; spin();
}
/* 方向示意：面板開著、正在轉才更新；減少動態時每秒一次 */
function spin() {
  cancelAnimationFrame(raf); clearTimeout(rT); if (!ui) return; const c = get(), a = here(), k = Math.round(a / 45) % 8;
  ui.dot.setAttribute('transform', 'rotate(' + a.toFixed(1) + ' 68 68)'); ui.dot.setAttribute('opacity', c.s ? 1 : .45);
  if (c.fix) { put(ui.ring, 'role', 'slider'); put(ui.ring, 'aria-label', tr('聲音方向')); put(ui.ring, 'aria-valuemin', '0'); put(ui.ring, 'aria-valuemax', '359'); put(ui.ring, 'aria-valuenow', String(Math.round(a))); put(ui.ring, 'aria-valuetext', tr(['正前方', '右前方', '右方', '右後方', '正後方', '左後方', '左方', '左前方'][k])); return; }
  put(ui.ring, 'role', 'img'); put(ui.ring, 'aria-label', tr('聲音方向：從上往下看，順時針旋轉。按方向鍵改成固定位置'));['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-valuetext'].forEach(x => ui.ring.removeAttribute(x));
  if (!c.s || !ctx || ctx.state !== 'running' || !playing()) { rT = setTimeout(spin, 500); return; }
  let slow = false; try { slow = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {} if (slow) rT = setTimeout(spin, 1000); else raf = requestAnimationFrame(spin);
}
