/* ---------- 換歌的規則：起點、結束點、接歌方式、播放事件（js/amp.js 掛上播放器時載入） ----------
   引擎（js/app.js）只留 this._mix 這個掛點，下面這些事都集中在這裡，別的功能用登記的方式接上，不要各自再包一層引擎：
   · 起點／結束點：音檔開頭約有 9 秒、結尾約有 3 秒空白。有量過的（data/song-edge.js）從有聲處前 0.15 秒起播、到有聲處結束；
     沒量過的用 data/hi-vocals.js 的留白秒數，往前多留 2.5 秒（有的歌比留白早兩秒就有聲音，直接用會切掉前奏），結尾照原本。
     試聽、原聲帶照舊。自己拖進頭尾空白處就照拖的播，不跳走。
   · 接歌方式（⋯ 選單、打字、語音）：cut 緊接、fade 淡入淡出（預設，3 秒）、beat 對拍。
     對拍：兩首都是固定速度、速度差 4% 內（含一半與兩倍）才做；下一首先無聲開播、微調速度對到同一個拍點，差 25 毫秒內才用 8 拍交叉，
     接完 8 秒慢慢回到原速；沒對齊就改成一般的淡入淡出。拍點＝留白秒＋每拍秒數×n。
   · iPhone／iPad：音量不能調、背景只能沿用同一個 audio，一律緊接：在結尾有聲處的 timeupdate 裡同步換歌，ended 保底；
     鎖定畫面時 timeupdate 變疏，可能晚一點點才換。
   登記用的函式與事件寫在各函式上方。 */
const KEY = 'sekai-amp-mix', PRE = .15, SAFE = 2.5, LEAD = 5, TOL = .025, BEATS = 8, EASE = 8000;
export const MODES = { cut: '緊接', fade: '淡入淡出', beat: '對拍' };
let A = null, H = {}, mode = 'fade', fo = 0, edge = null, fil = null, bpm = null, bt = 0, cur = null, P = null, T = 0, spd = 1, keep = false, gains = [], holds = [], needs = [], ends = [], busy = false;
const evs = {}, last = { how: '', err: 0 };
const V = () => window.SC_DATA_V || {};
const ios = () => { try { return !!(A._one && A._one()); } catch (e) { return false; } };
const isCur = a => !!a && !!cur && cur.a === a && A._audio === a;
const run = (l, ...x) => { for (const f of l) { try { if (f(...x)) return true; } catch (e) {} } return false; };
const reg = (l, f) => { l.push(f); return () => { const i = l.indexOf(f); if (i >= 0) l.splice(i, 1); }; };

/* ---- 事件：on('song', o => …) 回一個取消函式。o 都有 { song, abn, a, pos, dur }；清單見 HOOKS ---- */
export function on(k, f) { return reg(evs[k] || (evs[k] = []), f); }
function emit(k, o) { for (const f of (evs[k] || []).slice()) { try { f(o); } catch (e) {} } }
const info = more => Object.assign({ song: cur && cur.song, abn: cur ? cur.abn : '', a: cur && cur.a, pos: cur ? cur.pos : 0, dur: cur ? cur.dur : 0 }, more);
/* 現在這首：{ song, abn, a, pos, dur }，沒有就 null */
export const now = () => (cur && A._audio === cur.a ? info() : null);

/* ---- 資料：第一次有歌才載 ---- */
const imp = f => import('/data/' + f + '?v=' + (V()[f] || 't' + Math.floor(Date.now() / 36e5)));
const got = {}, one = (f, g) => got[f] || (got[f] = imp(f).then(m => { g(m); late(); }).catch(() => { got[f] = null; }));
/* 量過的表還沒有、或這首不在裡面時才載留白表；速度表只有對拍要 */
const vals = () => (fil ? 0 : one('hi-vocals.js', m => { const o = {}; m.HI_VOCALS.forEach(r => { r[5].forEach(v => { o[v[0]] = [r[4] || 0, r[0]]; }); }); fil = fil || o; }));
const data = () => Promise.all([edge || !V()['song-edge.js'] ? 0 : one('song-edge.js', m => { edge = edge || m.EDGE || {}; }), mode === 'beat' && !ios() ? vals() : 0, mode === 'beat' && !ios() && !bpm ? one('song-bpm.js', m => { bpm = bpm || m.SONG_BPM || {}; }) : 0]);
/* 資料晚到：第一首還在開頭的空白裡、沒有自己拖過，就跳到有聲音的地方；預載好的下一首也重算 */
function late() {
  if (!A) return;
  if (A._nextA) A._reSt(A._nextA);
  const a = A._audio; if (!a || !a.duration || a._fo) return;
  const st = A._stOf(a), was = a._st;
  if (st !== was && !(cur && cur.sk) && (A.state.plFull || a._full)) { a._st = st; if (a.currentTime < st && was < st) { try { a.currentTime = st; } catch (e) {} } }
}
/* 測試與產生資料的人用：直接給 { 音源名: [開頭有聲秒, 結尾有聲秒, 響度] } */
export function setData(o) { if (o.edge) edge = o.edge; if (o.fil) fil = o.fil; if (o.bpm) bpm = o.bpm; late(); }
/* 這個音源量到的 [開頭, 結尾, 響度]；沒有量過回 null（響度給音量拉平用）。ready() 等資料載好 */
export const edgeOf = abn => { const e = edge && Object.prototype.hasOwnProperty.call(edge, abn) ? edge[abn] : null; return e && e[0] >= 0 && e[1] > e[0] + 5 ? e : null; };
export const ready = () => data();

/* ---- 引擎的掛點（this._mix）：app.js 直接呼叫，其他檔不要改這幾個 ---- */
const M = {
  start(a) { const d = a.duration || 0, e = edgeOf(a._abn), f = fil && fil[a._abn]; if (a._full || !d) return 0; if (!e && !fil && (edge || !V()['song-edge.js'])) vals(); if (e) return d > e[0] + 5 ? Math.max(0, e[0] - PRE) : 0; return f && f[0] && d > f[0] + 20 ? Math.max(0, f[0] - SAFE) : 0; },
  end(a, d) { const e = edgeOf(a._abn); return !e || a._full || a._tail || e[1] >= d ? d : e[1]; },
  gain(a) { let g = 1; for (const f of gains) { try { const x = +f(a._abn, a); if (x >= 0 && x <= 1) g *= x; } catch (e) {} } return g; },
  hold(a, ended) { return run(holds, a, !!ended) || (!ended && plan(a)); },
  need() { if (busy || !A._queue || !A._queue.length) return; busy = true; const q = A._queue; try { run(needs, { left: q.length - 1 - (A._qIdx || 0), song: q[A._qIdx] }); } finally { busy = false; } },
  listEnd() { emit('listend', info()); return run(ends, info()); },
  wire
};
/* 這首換成目前曲：送出上一首的 leave、這首的 song */
function wire(a) {
  const c = A._cur, me = c && (A._queue || a._abn === c.abnV || a._abn === c.abnS || a._abn === c.abn) ? c : null;
  if (cur) leave();
  if (P) { if (P.n === a) { clearInterval(P.iv); P = null; } else drop(); }   // 對拍準備中自己按了下一首：當一般換歌
  a._tail = 0; cur = { a, abn: a._abn, song: me, pos: 0, dur: a.duration || 0, sk: 0, end: 0, tok: a._tok };
  if (!keep) spd = 1; if (!a._mx) speed(a, spd);
  if (!edgeOf(a._abn) || mode === 'beat') data(); emit('song', info());
  if (a.__mix) return; a.__mix = 1;
  const ev = (k, f) => a.addEventListener(k, () => { if (isCur(a)) f(); });
  ev('timeupdate', () => {
    const t = a.currentTime || 0, dt = t - cur.pos; cur.pos = t; cur.dur = a.duration || 0;
    emit('tick', info({ dt: dt > 0 && dt < 2 * Math.max(1, a.playbackRate) && !a.seeking ? dt : 0 })); soon(a);
  });
  ev('playing', () => { if (cur.live !== a._tok) { cur.live = a._tok; emit('live', info()); } else emit('play', info()); });
  ev('pause', () => { clearTimeout(T); if (!a.ended && !a._fo) emit('pause', info()); });
  ev('ended', () => { cur.end = 1; });
  const tail = () => { const e = edgeOf(a._abn); a._tail = e && a.currentTime > e[1] - .05 ? 1 : 0; };
  ev('seeking', tail);   // 自己拖進結尾空白：照播到底
  ev('seeked', () => { const t = a.currentTime || 0; tail(); if (Math.abs(t - a._st) > .3) cur.sk = 1; a._nb = 0; const from = cur.pos; cur.pos = t; if (Math.abs(t - from) > .3) emit('seek', info({ from })); });
  a.addEventListener('emptied', () => { if (cur && cur.a === a && A._audio !== a) leave(); });
}
let verF = 0;
/* 換演唱版本時走重新載入（暫停中、還沒出聲）：f 裡換掉的那次 leave 原因是 version，不是跳過 */
export function asVersion(f) { verF = 1; try { return f(); } finally { verF = 0; } }
function leave(ver) {
  const c = cur, a = c.a, e = edgeOf(c.abn), end = A.state.plFull || a._full ? (e ? Math.min(e[1], c.dur) : c.dur) : Math.min((a._st || 0) + A._AC.clip, c.dur);
  const why = c.end || (c.dur && c.pos >= end - 4) ? 'end' : a.error && a.error.code !== 1 ? 'error' : 'skip';
  if (why === 'end') last.how = bt ? 'beat' : getMode() === 'beat' ? 'fade' : getMode();
  emit('leave', info({ why: ver || (verF ? 'version' : why) })); cur = null;
}
/* timeupdate 約 0.25 秒一次，不夠準：快到換歌點（引擎記在 _due）時補一個計時器。iPhone 在背景只能靠 timeupdate 本身 */
function soon(a) {
  clearTimeout(T); const l = (a._due - a.currentTime) / (a.playbackRate || 1);
  if (!a._fo && !a.paused && l > 0 && l < .6 && !(ios() && document.hidden)) T = setTimeout(() => { if (isCur(a) && !a.paused && !a._fo && a.ontimeupdate) { a.ontimeupdate(); if (!a._fo && isCur(a)) soon(a); } }, l * 1000 + 4);
}

/* ---- 登記 ----
   onHold(f(a, ended))   回 true＝現在不要接下一首（段落循環）。ended 為 true 時已經播到檔尾，自己要倒回去並 play()
   onNeed(f({left,song})) 每次要準備下一首之前叫：佇列快沒了可以在這裡同步 append() 補歌（iPhone 背景也來得及）
   onListEnd(f(o))       清單播完（不循環）要停下來之前叫：回 true＝已經接手，不要停
   onGain(f(abn, a))     回 0～1，乘在這首的音量上（音量拉平）；數值變了叫 regain(秒) 重套。iPhone 沒作用 */
export const onHold = f => reg(holds, f), onNeed = f => reg(needs, f), onListEnd = f => reg(ends, f), onGain = f => reg(gains, f);
export function regain(sec) { const a = A._audio; if (a && a._fi && !a._fo && !ios()) A._fadeTo(a, A._AC.vol, sec || .5); }
/* 把歌接到佇列尾端，不換歌（onNeed 裡用不用再叫 _preloadNext） */
export function append(xs) {
  const h = {}; (A._queue || []).forEach(s => { h[s.id] = 1; }); xs = (xs || []).filter(s => s && !h[s.id] && (h[s.id] = 1) && A.songAbn(s)); if (!xs.length || !A._queue) return 0;
  A._queue = A._queue.concat(xs); A._queueOrig = (A._queueOrig || []).concat(xs); A._bumpQ(); if (!busy) A._preloadNext(); return xs.length;
}

/* ---- 速度（變速不變調走 audio 本身）。換歌預設回到 1；k 為 true＝保留到下一首 ---- */
function speed(a, v) { try { a.preservesPitch = a.webkitPreservesPitch = a.mozPreservesPitch = true; a.defaultPlaybackRate = v; if (a.playbackRate !== v) a.playbackRate = v; } catch (e) {} }
export function setSpeed(v, k) { v = +v; if (!(v >= .25 && v <= 2)) return false; if (k !== undefined) keep = !!k; spd = v; drop(); if (A._audio) speed(A._audio, v); emit('speed', info({ speed: v })); return true; }
export const getSpeed = () => spd;

/* ---- 接歌方式 ---- */
export const getMode = () => (ios() ? 'cut' : mode);
export function setMode(v) { if (!Object.prototype.hasOwnProperty.call(MODES, v)) return false; mode = v; try { localStorage.setItem(KEY, v); } catch (e) {} if (v === 'beat') data(); else drop(); emit('mode', info({ mode: v })); return true; }
/* 上一次接歌實際用的方式與拍差（秒）：{ how, err } */
export const lastMix = () => Object.assign({}, last);

/* ---- 兩個 audio 對齊（對拍、版本對切共用） ----
   want()＝n 現在應該在的秒數；rate＝目標速度。每 0.1 秒微調速度，差太多就重跳；step() 回目前的差（秒） */
export function aligner(n, want, rate) {
  let at = 0, off = 0, quiet = 0, errs = [], e = 9, got = 9; const r = rate || 1, mid = () => errs.slice().sort((a, b) => a - b)[errs.length >> 1];
  speed(n, r); if (!ios() && n.volume < .001) { try { n.volume = .001; } catch (er) {} }   // 音量 0 時瀏覽器會省略變速處理，打開音量的瞬間位置會跳 60 毫秒；0.001 聽不到
  return {
    /* 瀏覽器一改速度，播放位置會跟著跳一點；所以推一下、回到目標速度、等它穩了再量，不要一直改 */
    step() {
      const t = Date.now(); e = n.currentTime - want(); if (n.seeking || n.readyState < 3) return 9;
      if (Math.abs(e) > .3) { errs = []; got = 9; if (t - at > 600) { if (at) off = Math.max(-.5, Math.min(.5, off - e)); at = t; quiet = t + 350; speed(n, r); try { n.currentTime = Math.max(0, want() + off); } catch (er) {} } return e; }   // 跳秒本身要花時間：下次多跳一點
      if (t < quiet) { if (quiet - t <= 350) speed(n, r); return e; }
      speed(n, r); errs.push(e); if (errs.length > 5) errs.shift(); if (errs.length > 2) got = Math.abs(mid());   // got＝最近一次量到的差。微調時會清掉重量，但差只會變小，所以在容許範圍內就已經算對齊
      if (errs.length > 2 && Math.abs(mid()) > .008) { const m = mid(), d = Math.max(200, Math.ceil(Math.abs(m) / .08 * 10) * 100); speed(n, r * (1 - m / d * 1000 / r)); quiet = t + d + 350; errs = []; }
      return e;
    },
    ok: tol => got < (tol || TOL), err: () => got, done() { speed(n, r); }
  };
}
/* 換成另一個已經在播的 audio（同一首的別的版本）：n 用 A._newAudio(abn) 建、對齊後再給。ms＝交叉毫秒。不動佇列 */
export function swap(n, ms) {
  const o = A._audio; if (!o || !n || o === n) return false; const s = (ms || 120) / 1000;
  drop(); A._dropOut(); n._mx = 1; n._st = A._stOf(n); n._fi = true; n._live = true; n._liveAt = Date.now(); n._lastT = n.currentTime; o._fo = true;
  const k = spd, kp = keep; keep = true; A._audio = n; A._outA = o; leave('version'); A._wire(n); keep = kp; spd = k; speed(n, k); n._mx = 0; cur.pos = n.currentTime; cur.sk = 1;
  if (ios()) { n.muted = false; A._dropOut(); } else { A._fadeTo(o, 0, s, () => { if (A._outA === o) A._dropOut(); }); A._fadeTo(n, A._AC.vol, s); }
  A.setState({ playAbn: n._abn, plPos: n.currentTime, plDur: n.duration || 0 }); A._msSoon(); A._preloadNext(); return true;
}

/* ---- 對拍 ---- */
const grid = abn => { const f = fil && fil[abn], b = f && bpm && bpm[f[1]]; return f && f[0] && b && b[0] && b[0] === b[1] && b[0] === b[2] && !b[4] ? { f: f[0], b: b[0] } : null; };
/* 兩首能不能對拍：能就回 { f, b, g, b2, r }（r＝下一首要用的速度） */
export function match(x, y) { if (!x || !y) return null; for (const m of [1, .5, 2]) { const r = x.b / (y.b * m); if (r >= .96 && r <= 1.04) return { f: x.f, b: 60 / x.b, g: y.f, b2: 60 / (y.b * m), r }; } return null; }
function plan(a) {
  if (P) return P.a === a && a.currentTime < P.t0 + .4;
  const n = A._nextA; if (mode !== 'beat' || ios() || a._nb || a._fo || a.paused || spd !== 1 || !A.state.plFull || A._stopEnd || !n || n.readyState < 3 || n.error || !a.duration) return false;
  const m = match(grid(a._abn), grid(n._abn)); if (!m) return false;
  const end = A._endOf(a), k = Math.floor((end - BEATS * m.b - m.f) / m.b), t0 = m.f + (k - ((k % 4) + 4) % 4) * m.b, bar = 4 * m.b2, g0 = m.g + Math.round((A._stOf(n) + PRE - m.g) / bar) * bar, ct = a.currentTime;
  if (ct < t0 - LEAD - .05 || ct > t0 - 1.5 || g0 < LEAD * m.r + .1) return false;
  const want = () => g0 + (a.currentTime - t0) * m.r, L = aligner(n, want, m.r); P = { a, n, t0, m, L, iv: 0 };
  try { n.currentTime = Math.max(0, want()); } catch (e) {} n._mx = 1; speed(n, m.r);
  const p = n.play(); if (p && p.catch) p.catch(() => { if (P && P.n === n) { a._nb = 1; drop(); } });
  P.iv = setInterval(beat, 100); return true;
}
function beat() {
  const p = P; if (!p) return; const { a, n, t0, m, L } = p, t = a.currentTime;
  if (A._audio !== a || A._nextA !== n || a.paused || a._fo || t < t0 - LEAD - 1 || A._stopEnd || run(holds, a, false)) return drop();   // 準備到一半才設段落循環：放掉，不接下一首
  L.step(); if (t < t0 - .05) return;
  if (!L.ok()) { last.err = L.err(); a._nb = 1; return drop(); }
  last.err = L.err(); L.done(); clearInterval(p.iv); P = null; bt = 1; fo = BEATS * m.b; a._fo = true;
  try { A._crossfade(a); } finally { fo = bt = 0; }
  if (A._audio !== n) { n._mx = 0; rest(n); return; }   // 電台要先串場：這次不對拍
  n._mx = 0; const at = Date.now() + BEATS * m.b * 1000;
  const iv = setInterval(() => { const x = (Date.now() - at) / EASE; if (A._audio !== n || spd !== 1) return clearInterval(iv); if (x < 0) return; speed(n, m.r + (1 - m.r) * Math.min(1, x)); if (x >= 1) clearInterval(iv); }, 250);
}
function rest(n) { speed(n, 1); if (n !== A._audio) { try { n.pause(); } catch (e) {} if (n === A._nextA) A._reSt(n); } }
function drop() { const p = P; if (!p) return; P = null; clearInterval(p.iv); p.n._mx = 0; if (p.n !== A._audio) rest(p.n); }

export function init(app, h) {
  if (A || !app || typeof app._stOf !== 'function') return; A = app; H = h || {};
  try { const v = localStorage.getItem(KEY); if (Object.prototype.hasOwnProperty.call(MODES, v)) mode = v; } catch (e) {}
  /* 淡出秒數跟著接歌方式；試聽照舊 3 秒。電台、守門員讀的也是這個值 */
  const f0 = A._AC.fout; Object.defineProperty(A._AC, 'fout', { configurable: true, get: () => fo || ((mode === 'cut' || (A._audio && A._audio._tail)) && A.state.plFull ? PRE : f0) });
  A._mix = M; if (A._audio) wire(A._audio);
}
