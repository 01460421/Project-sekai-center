/* ---------- 播放器的練習：段落循環（A 到 B）與變速不變調（「⋯」→ 練習、長按一句歌詞、下指令才載） ----------
   · 循環：登記在換歌模組的 onHold，每次 timeupdate 都會問到；快到 B 時再補一個計時器，準到幾毫秒就跳回 A。
     循環中不會接下一首、不會淡出；B 就在檔尾也會倒回去。鎖定畫面時計時器變疏，靠 timeupdate，可能晚約 0.25 秒。
   · 「這首播完就停」開著時不擋：照樣播到底停下來。
   · 同一首換版本時循環留著；換歌就清掉。速度換歌回到 1，除非打開「下一首也用這個速度」。
   · 對齊拍子：只給固定速度的歌。拍點＝開頭留白秒＋每拍秒數×n；幾拍一小節沒有資料，所以不說是小節。
   · 速度走 audio 本身（js/ampmix.js 的 setSpeed），不接別的處理，手機切到背景也一樣。 */
const KEY = 'sekai-amp-prac', SPEEDS = [.5, .75, .9, 1, 1.1, 1.25, 1.5], MIN = 1;
let H = null, A = null, S = null, G = null, gk = '', shownOn = false, T0 = 0, root = null, drag = false, ui = {}, pf = { g: 0, k: 0 };
const tr = (s, ...v) => { let t = H.tr(s); v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
const now = () => H.mix.now(), keyOf = o => (o ? (o.song ? 's' + o.song.id : o.abn) : ''), ios = () => { try { return !!A._one(); } catch (e) { return false; } };
const active = () => { const o = now(); return !!(S && S.b != null && S.a != null && o && S.id === keyOf(o)); };
const mine = () => { const o = now(), id = keyOf(o); if (!o) return null; if (!S || S.id !== id) S = { id, a: null, b: null }; return S; };
export const time = t => { t = Math.max(0, Math.round(t * 10) / 10); const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
const mmss = t => H.fmt(Math.round(t)), spd = v => String(Math.round(v * 100) / 100);

/* ---- 循環 ---- */
function back(a, ended) { clearTimeout(T0); try { a.currentTime = S.a; } catch (e) {} if (ended || a.ended) { const p = a.play(); if (p && p.catch) p.catch(() => {}); } }
function hold(a, ended) {
  if (!active() || A._stopEnd) return false;
  if (ended || a.currentTime >= S.b - .012) { back(a, ended); return true; }
  clearTimeout(T0); const l = (S.b - a.currentTime) / (a.playbackRate || 1);
  if (l < .6 && !a.paused) T0 = setTimeout(() => { if (A._audio === a && !a.paused) hold(a, false); }, Math.max(1, l * 1000 - 8));
  return true;
}
/* 設定改了：正在淡出就拉回來；人在段落外面就回到開頭 */
function fix(go) {
  const a = A._audio; if (!a || !active()) return; if (a._fo) { a._fo = false; A._fadeTo(a, A._AC.vol, .25); }
  if (a.currentTime >= S.b || (go && a.currentTime < S.a - .3)) back(a); else hold(a, false);
}
const lim = () => { const o = now(); return o ? [A._stOf(o.a) || 0, (A._endOf(o.a) || o.dur || 0)] : [0, 0]; };
/* 整段換掉。snap＝要不要照拍子對齊 */
function setAB(a, b, snap) {
  const o = now(), s = mine(); if (!s || !o.dur) return false; const q = t => (snap && pf.g && G ? G.f + Math.round((t - G.f) / G.b) * G.b : t);
  a = a == null ? null : Math.max(0, Math.min(q(a), o.dur - MIN)); b = b == null ? null : Math.min(q(b), o.dur);
  if (a != null && b != null && b - a < MIN) { b = a + MIN; if (snap && pf.g && G) b = a + Math.ceil(MIN / G.b) * G.b; if (b > o.dur) { b = o.dur; a = b - MIN; } }
  s.a = a; s.b = b; return true;
}
function setA() { const s = mine(), o = now(); if (!s) return false; const t = o.a.currentTime; setAB(t, s.b != null && s.b > t + MIN ? s.b : null, 1); fix(); draw(); return true; }
function setB() { const s = mine(), o = now(); if (!s) return false; const t = o.a.currentTime; setAB(s.a != null && s.a < t ? s.a : Math.min(lim()[0], t), t, 1); fix(1); draw(); return true; }
export function clear() { S = null; clearTimeout(T0); draw(); }
/* 循環第 i 句（不給＝正在唱的那句）：到下一句開始為止，太短就連下一句 */
export function line(i) {
  const l = H.lyr(), L = l && l.lines, o = now(); if (!L || !L.length || !o) return false; const t = o.a.currentTime + .15;
  if (i == null) { i = -1; L.forEach((x, k) => { if (x.text && (x.t <= t || i < 0)) i = k; }); } if (!L[i] || !isFinite(L[i].t)) return false;
  let j = i + 1; while (j < L.length && L[j].t < L[i].t + MIN) j++;
  setAB(L[i].t - .1, j < L.length ? L[j].t - .05 : lim()[1], 0); fix(1); draw(); return true;
}
/* 長按歌詞。手指已經放開（這支剛載好）就不算 */
export function press(e, el) {
  if (performance.now() - e.timeStamp > 80 && !el.matches(':active')) return;
  const off = () => { clearTimeout(t); ['pointerup', 'pointercancel'].forEach(k => document.removeEventListener(k, off, true)); document.removeEventListener('pointermove', mv, true); }, mv = m => { if (Math.abs(m.clientX - e.clientX) + Math.abs(m.clientY - e.clientY) > 12) off(); };
  const t = setTimeout(() => {
    off(); if (!el.isConnected || !line(+el.dataset.i)) return; H.toast(tr('循環這一句')); try { navigator.vibrate && navigator.vibrate(12); } catch (er) {}
    const eat = c => { if (c.target.closest && c.target.closest('.amp-ln')) { c.stopPropagation(); c.preventDefault(); } }; document.addEventListener('click', eat, true); document.addEventListener('pointerup', () => setTimeout(() => document.removeEventListener('click', eat, true), 60), { capture: true, once: true });   // 放開時的點擊不要再跳一次
  }, Math.max(0, 550 - (performance.now() - e.timeStamp)));
  ['pointerup', 'pointercancel'].forEach(k => document.addEventListener(k, off, true)); document.addEventListener('pointermove', mv, true);
}

/* ---- 對齊拍子 ---- */
let filP = null; const fil = () => filP || (filP = import('/data/hi-vocals.js?v=' + ((window.SC_DATA_V || {})['hi-vocals.js'] || 't' + Math.floor(Date.now() / 36e5))).then(m => { const o = {}; m.HI_VOCALS.forEach(r => { o[r[0]] = r[4] || 0; }); return o; }).catch(() => { filP = null; return null; }));
async function grid() {
  const o = now(), k = keyOf(o); if (gk === k && k) return G; gk = k; G = null; if (!o || !o.song) return null;
  const [f, m] = await Promise.all([fil(), H.loadBpm()]); if (gk !== k) return G; const b = m && m[o.song.id], z = f && f[o.song.id];
  if (!f || !m || !Object.keys(m).length) gk = '';   // 沒載到：下次再試
  return (G = z && b && b[0] && b[0] === b[1] && b[0] === b[2] && !b[4] ? { f: z, b: 60 / b[0] } : null);
}
async function snapBtn() {
  pf.g = pf.g ? 0 : 1; if (pf.g) { const k = keyOf(now()), g = await grid(); if (k !== keyOf(now())) return; if (!g) { pf.g = 0; H.toast(tr('這首沒有固定的速度，不能對齊')); } else if (S) { setAB(S.a, S.b, 1); fix(); } }
  save(); draw();
}

/* ---- 速度 ---- */
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(pf)); } catch (e) {} };
function speed(v) { return H.mix.setSpeed(v, !!pf.k); }
const pitchOK = () => { const p = window.HTMLMediaElement && HTMLMediaElement.prototype; return !!p && ('preservesPitch' in p || 'webkitPreservesPitch' in p || 'mozPreservesPitch' in p); };

/* ---- 畫面：進度條下面。打開練習＝整塊；收起來但還在循環或變速＝一條提示 ---- */
export const shown = () => shownOn && !under();
export const when = () => !!now() && (shownOn || active() || H.mix.getSpeed() !== 1);
/* 手機打開歌詞、佇列、清單時，練習只剩一條提示；這時按下去＝收起那一頁、回到整塊練習 */
const under = () => innerWidth < 900 && !!H.panel();
export function toggle() { if (under()) { shownOn = true; H.setPanel(''); } else shownOn = !shownOn; if (shownOn && pf.g) grid().then(draw); draw(); if (shownOn && ui.sa) { try { ui.sa.focus({ preventScroll: true }); } catch (e) {} } }
const el = (t, c, s) => { const d = document.createElement(t); if (c) d.className = c; if (s) d.textContent = s; if (t === 'button') d.type = 'button'; return d; };
const btn = (s, f, k) => { const b = el('button', '', s); b.addEventListener('click', e => { e.stopPropagation(); f(b); }); if (k) ui[k] = b; return b; };
function build() {
  root = el('div', 'amp-lp'); ui = {};
  const full = ui.full = el('div', 'lpf'), tk = ui.tk = el('div', 'lpt'); tk.append(el('i', 'rl'), ui.fill = el('i', 'fl'), ui.ph = el('i', 'ph'));
  ['a', 'b'].forEach(k => {
    const h = ui[k] = el('div', 'hd ' + k); h.tabIndex = 0; h.setAttribute('role', 'slider'); h.setAttribute('aria-label', tr(k === 'a' ? '循環開始' : '循環結束')); h.appendChild(el('b', '', k.toUpperCase())); tk.appendChild(h);
    h.addEventListener('keydown', e => { const d = { ArrowRight: .1, ArrowUp: .1, ArrowLeft: -.1, ArrowDown: -.1, PageUp: 5, PageDown: -5 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); move(k, at(k) + d * (e.shiftKey ? 10 : 1)); done(); });
    h.addEventListener('pointerdown', e => {
      if (e.button) return; e.preventDefault(); h.focus({ preventScroll: true }); try { h.setPointerCapture(e.pointerId); } catch (er) {}
      const r = tk.getBoundingClientRect(), o = now(); if (!o || !o.dur) return; drag = true; const off = e.clientX - (r.left + at(k) / o.dur * r.width), mv = m => move(k, (m.clientX - off - r.left) / r.width * o.dur);
      const up = () => { h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up); drag = false; done(); }; h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
  });
  const r1 = el('div', 'lpr'); r1.append(btn('', setA, 'sa'), btn('', setB, 'sb'), btn(tr('這一句'), () => { if (!line()) H.toast(tr('這首沒有歌詞可以對')); }, 'ln'), btn(tr('清除'), clear, 'cl')); ui.ln.title = tr('循環正在唱的這一句；也可以長按歌詞');
  const r2 = el('div', 'lpr sp'); r2.setAttribute('role', 'group'); r2.setAttribute('aria-label', tr('速度')); ui.sp = SPEEDS.map(v => { const b = btn(spd(v), () => { speed(v); draw(); }); b.setAttribute('aria-label', tr('速度 {0} 倍', spd(v))); r2.appendChild(b); return b; });
  const r3 = el('div', 'lpr'); r3.append(btn(tr('對齊拍子'), snapBtn, 'sn'), btn(tr('下一首也用這個速度'), () => { pf.k = pf.k ? 0 : 1; save(); speed(H.mix.getSpeed()); draw(); }, 'kp'), btn(tr('收起'), toggle, 'x'));
  const nt = [ios() ? tr('鎖定畫面時循環點會有一點誤差') : '', pitchOK() ? '' : tr('這台裝置變速時音高會跟著變')].filter(Boolean).join('。');
  full.append(tk, r1, r2, r3); if (nt) full.appendChild(el('p', '', nt));
  const chip = ui.chip = el('div', 'lpr lpc'); chip.append(btn('', toggle, 'ct'), btn('', () => { S = null; clearTimeout(T0); H.mix.setSpeed(1, false); draw(); }, 'cx')); ui.cx.innerHTML = H.IC.x || '×'; ui.cx.setAttribute('aria-label', tr('取消循環，回到原速'));
  root.append(full, chip);
}
const at = k => { const l = lim(), s = S && S.id === keyOf(now()) ? S : null; return s && s[k] != null ? s[k] : l[k === 'a' ? 0 : 1]; };
function move(k, t) { const s = mine(), o = now(); if (!s || !o.dur) return; if (k === 'a') { t = Math.max(0, Math.min(t, at('b') - MIN)); s.a = t; } else { t = Math.min(o.dur, Math.max(t, at('a') + MIN)); s.b = t; if (s.a == null) s.a = lim()[0]; } upd(); }
function done() { if (S) { setAB(S.a, S.b, 1); fix(1); } draw(); }
const pos = () => { const o = now(); if (o && o.dur && ui.ph) ui.ph.style.left = Math.min(100, o.a.currentTime / o.dur * 100) + '%'; };
function upd() {
  if (!root) return; const o = now(), s = S && o && S.id === keyOf(o) ? S : null, on = active(), v = H.mix.getSpeed(), d = (o && o.dur) || 1, f = H.full();
  ui.full.hidden = !shownOn; ui.chip.hidden = shownOn; if (f) { f.classList.toggle('lpon', shownOn && !!o); f.classList.toggle('lpch', !shownOn && when()); f.classList.toggle('lpact', on || v !== 1); }
  ['a', 'b'].forEach(k => { const h = ui[k], t = at(k); h.style.left = t / d * 100 + '%'; h.classList.toggle('off', !s || s[k] == null); h.setAttribute('aria-valuemin', '0'); h.setAttribute('aria-valuemax', String(Math.round(d))); h.setAttribute('aria-valuenow', String(Math.round(t * 10) / 10)); h.setAttribute('aria-valuetext', time(t)); });
  ui.fill.style.left = at('a') / d * 100 + '%'; ui.fill.style.width = Math.max(0, at('b') - at('a')) / d * 100 + '%'; ui.fill.classList.toggle('on', on); pos();
  ui.sa.textContent = s && s.a != null ? 'A ' + time(s.a) : tr('設 A'); ui.sb.textContent = s && s.b != null ? 'B ' + time(s.b) : tr('設 B'); ui.sa.setAttribute('aria-pressed', String(!!s && s.a != null)); ui.sb.setAttribute('aria-pressed', String(!!s && s.b != null));
  ui.sa.setAttribute('aria-label', tr('把現在的位置設成循環開始')); ui.sb.setAttribute('aria-label', tr('把現在的位置設成循環結束')); ui.cl.disabled = !s || (s.a == null && s.b == null);
  ui.sp.forEach((b, i) => b.setAttribute('aria-pressed', String(Math.abs(SPEEDS[i] - v) < .001))); ui.sn.setAttribute('aria-pressed', String(!!pf.g)); ui.kp.setAttribute('aria-pressed', String(!!pf.k));
  ui.ct.textContent = [on ? tr('循環 {0}～{1}', mmss(s.a), mmss(s.b)) : '', v !== 1 ? tr('速度 {0} 倍', spd(v)) : ''].filter(Boolean).join(' · ');
}
/* 狀態變了：已經在畫面上就原地更新（焦點不會跑掉），要出現或消失才重畫那個位置 */
function draw() { if (drag) return; const on = !!(root && root.isConnected), w = when(); if (on && w) upd(); else if (H.full() && (on || w)) { if (!w) H.full().classList.remove('lpon', 'lpch'); H.repaint('now'); } }
export function paint(box) { if (!root) build(); box.appendChild(root); upd(); }

/* ---- 指令 ---- */
const none = T => T.fail(T.tr('現在沒有在播的歌'), 'none');
const word = T => T.say(active() ? T.tr('循環 {0}～{1}', mmss(S.a), mmss(S.b)) : T.tr('沒有段落循環'));
/* loop：'line'、'off'、'60-90'（秒）、'a'、'b'；不給＝說現在的狀態 */
export function cmd(v, T) {
  if (v && typeof v === 'object') v = v.a != null && v.b != null ? v.a + '-' + v.b : v.value; if (!now()) return none(T); v = v == null ? '' : String(v).toLowerCase();
  if (!v) return word(T); if (v === 'off') { clear(); return T.say(T.tr('已取消段落循環')); }
  const d = now().dur; if (!d) return T.fail(T.tr('歌還在載入，等一下再試'), 'wait');
  if (v === 'line') return line() ? word(T) : T.fail(T.tr('這首沒有歌詞可以對，先打開播放器的歌詞'), 'none');
  if (v === 'a') { setA(); return active() ? word(T) : T.say(T.tr('從 {0} 開始，再設結束的位置就會循環', mmss(S.a))); } if (v === 'b') { setB(); return word(T); }
  if (v.indexOf(':') > 0) v = v.split('-').map(x => { const k = /^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/.exec(x); return k ? String(+k[1] * 60 + +k[2]) : x; }).join('-');   // 「分:秒」也收：狀態回報的 loop 就是這個格式（0:20-0:24），照樣填回來要能用
  const m = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(v); if (!m || +m[2] - +m[1] < MIN) return T.fail(T.tr('循環要給開始與結束，至少 1 秒'), 'bad'); if (+m[1] > d - MIN) return T.fail(T.tr('這首只有 {0}', mmss(d)), 'bad');
  setAB(+m[1], +m[2], 0); fix(1); draw(); return word(T);
}
/* speed：0.5～2；'+' 快一級、'-' 慢一級；不給＝說現在的速度 */
export function speedCmd(v, T) {
  if (v && typeof v === 'object') v = v.value; if (!now()) return none(T); const c = H.mix.getSpeed(), txt = () => T.say(T.tr('速度 {0} 倍', spd(H.mix.getSpeed())));
  if (v == null || v === '') return txt(); if (v === '+') v = SPEEDS.filter(x => x > c + .001)[0] || c; else if (v === '-') v = SPEEDS.filter(x => x < c - .001).pop() || c;
  if (!(+v >= .5 && +v <= 2)) return T.fail(T.tr('速度要在 0.5 到 2 倍之間'), 'bad'); speed(+v); draw(); return txt();
}
export function status(o) { if (active() && !A._stopEnd) o.loop = mmss(S.a) + '-' + mmss(S.b); }   // 「這首播完就停」開著時循環不擋（見 hold），狀態也不要說還在循環

const CSS = `.amp-lp{margin-top:8px;font-size:13px}.amp-lp [hidden]{display:none!important}.amp-lp p{margin:6px 0 0;font-size:12px;line-height:1.5;color:rgba(255,255,255,.8);text-align:center}
.lpf{display:grid;gap:4px}@media (max-width:899px){.amp-full.lpon.panel .amp-lp .lpf{display:none}.amp-full.lpon.lpact.panel .amp-lp .lpc{display:flex!important}.amp-full.lpon.panel:not(.lpact) .amp-lp{display:none}}@media (max-width:359px){.amp-lp .lpr{flex-wrap:wrap}.amp-lp .lpr.sp button{flex:1 1 22%}}.lpr{display:flex;gap:4px}.lpr button{flex:1 1 auto;min-width:0;min-height:44px;padding:4px 8px;border:0;border-radius:12px;background:rgba(255,255,255,.12);color:#fff;font:inherit;font-weight:700;line-height:1.25;cursor:pointer;font-variant-numeric:tabular-nums}
.lpf .lpr:nth-of-type(4) button:last-child{flex:none;min-width:44px}.lpr button:hover{background:rgba(255,255,255,.2)}.lpr button[aria-pressed="true"]{background:#fff;color:#111}.lpr button:disabled{opacity:.45;cursor:default}.lpr.sp{gap:2px}.lpr.sp button{flex:1 1 0;min-width:44px;padding:4px 0}
.lpc button:last-child{flex:none;width:44px;padding:0;display:grid;place-items:center}.lpc button:last-child svg{width:18px;height:18px}
.lpt{position:relative;height:44px;margin:0 44px}.lpt i{position:absolute;top:20px;height:4px;border-radius:2px}.lpt .rl{left:0;right:0;background:rgba(255,255,255,.26)}.lpt .fl{background:rgba(255,255,255,.5)}.lpt .fl.on{background:#fff}.lpt .ph{top:12px;width:2px;height:20px;margin-left:-1px;background:#fff}
.lpt .hd{position:absolute;top:0;width:44px;height:44px;display:flex;align-items:center;cursor:ew-resize;touch-action:none;-webkit-user-select:none;user-select:none}.lpt .hd.a{margin-left:-44px;justify-content:flex-end}.lpt .hd b{width:26px;height:26px;display:grid;place-items:center;background:#fff;color:#111;font-size:13px;font-weight:800;border-radius:13px 13px 0 13px}.lpt .hd.b b{border-radius:13px 13px 13px 0}.lpt .hd.off b{background:rgba(255,255,255,.4)}
.lpt .hd:focus{outline:none}.lpt .hd:focus-visible b{outline:2px solid #fff;outline-offset:3px}
.amp-full.lpon .amp-art{width:min(100%,calc(100vh - 620px),440px)}.amp-full.lpon .amp-now{gap:8px}.amp-full.lpon .amp-vhint,.amp-full.lpch .amp-vhint{display:none}.amp-full.lpch .amp-art{width:min(100%,calc(46vh - 92px),440px)}@media (max-height:720px){.amp-full.lpon:not(.panel) .amp-art{display:none}}
@media (pointer:coarse){.amp-ln{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}}`;
export function init(h) {
  if (H) return; H = h; A = h.A; const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); pf = { g: o && o.g ? 1 : 0, k: o && o.k ? 1 : 0 }; } catch (e) {}
  H.mix.onHold(hold); H.mix.on('song', o => { if (S && S.id !== keyOf(o)) { S = null; clearTimeout(T0); } if (shownOn && pf.g) grid().then(draw); setTimeout(draw, 0); });
  H.mix.on('speed', () => draw()); H.mix.on('live', () => { if (shownOn) draw(); }); H.mix.on('tick', () => { if (shownOn && root && root.isConnected && !drag) pos(); });
}
