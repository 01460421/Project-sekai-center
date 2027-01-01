/* ---------- 同一首的演唱版本即時對切（打開播放器、按版本或下指令才載；掛點在 js/ampext.js 的 groupVersion） ----------
   所有換版本的入口（播放器、設定、指令）都走引擎的 _reVer → A._ver → 這裡的 go()：
   · 播放中：新版本另開一個 audio，從同一秒聽不到地播，對齊到 20 毫秒內再用 120 毫秒交叉換過去；
     6 秒內載不出來就留在原本的版本，正在播的完全不動。連按只算最後一次。
   · 暫停中：停在同一秒，換成新版本等著。
   · iPhone／iPad：不能調音量，改成先靜音對齊再換；瀏覽器不讓第二個 audio 出聲時，從同一秒重播。畫面關著不換。
   「更多」：列出這首的全部版本（data/karaoke-index.js），選了只換這一首（佇列那格記 _va），之後的歌照原本的偏好。 */
const LOAD = 6000, ALIGN = 4000, HANG = 2500, TYPES = 'ovsa';
let H = null, A = null, seq = 0, P = null, last = Promise.resolve(true), why = '', VOC = null, vocP = null;
const tr = (s, ...v) => { let t = H.tr(s); v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
const ios = () => { try { return !!A._one(); } catch (e) { return false; } };
const FAIL = '這個版本載不到，先維持原本的';

export function voc() {
  return vocP || (vocP = import('/data/karaoke-index.js?v=' + ((window.SC_DATA_V || {})['karaoke-index.js'] || 't' + Math.floor(Date.now() / 36e5))).then(m => (VOC = m.VOC || {})).catch(() => { vocP = null; return null; }));
}
/* 這首可以對切的版本：[{ abn, type, name, who, ids }]。伴奏、演唱會、愚人節的長度與起點不同，不列 */
export function list(s) {
  if (!s) return []; const h = {}, l = ((VOC && VOC[s.id]) || []).filter(v => v && v[0] && TYPES.indexOf(v[1]) >= 0 && !h[v[0]] && (h[v[0]] = 1));
  return l.map(v => ({ abn: v[0], type: v[1], ids: v[3] || [], name: v[1] === 'a' ? 'Another Vocal' : tr(v[1] === 's' ? 'SEKAI 版' : '虛擬歌手版'), who: (v[3] || []).map(c => A.charName(c)).filter(Boolean).join('、') }));
}
const of = (s, abn) => list(s).filter(v => v.abn === abn)[0] || null;
/* 目前真的在播的版本叫什麼 */
export function name() {
  const s = A._cur, a = A._audio, abn = a && a._abn; if (!s || !abn) return ''; const v = of(s, abn); if (v) return v.type === 'a' && v.who ? v.name + '（' + v.who + '）' : v.name;
  return s._rv ? '' : abn === s.abnV ? tr('虛擬歌手版') : abn === s.abnS ? tr('SEKAI 版') : '';
}

/* 只替這一首指定版本；跟平常的偏好一樣就不用記 */
function pin(abn) {
  const s = A._cur; if (!s) return; const x = Object.assign({}, s), q = A._queue, o = A._queueOrig; delete x._va; if (A.songAbn(x) !== abn) x._va = abn;
  if (q && q[A._qIdx] === s) q[A._qIdx] = x; if (o) { const i = o.findIndex(y => y.id === s.id); if (i >= 0) o[i] = x; } A._cur = x;
}
function drop() { const p = P; if (!p) return; P = null; clearInterval(p.iv); try { p.n.muted = true; } catch (e) {} A._disposeAudio(p.n); p.end(false); }
/* 從同一秒重播（還沒出聲、或 iPhone 不讓第二個 audio 出聲時） */
function jump(abn, at) {
  const s = A._cur; H.mix.asVersion(() => A._playAbnDirect(abn, s.title, s.jkt || '')); const a = A._audio;
  if (a && at > .5) { if (a.readyState > 0) { try { a.currentTime = at; } catch (e) {} } else a._resume = at; }
}
const cue = at => H.mix.asVersion(() => A._cue(A._cur, at));
/* 換到 abn。o.own＝只換這一首；o.fail＝沒換成時叫。回 Promise：真的換過去才是 true */
export function go(abn, o) {
  o = o || {}; seq++; why = ''; drop(); const a = A._audio, s = A._cur, done = v => { A._verTo = ''; mark(); return (last = Promise.resolve(v)); };
  if (!a || !s || !abn) return done(false);
  if (a._abn === abn) { if (o.own) pin(abn); A._preloadNext(); return done(true); }
  const no = m => { why = m; if (o.fail) o.fail(); try { const p = A._pref; if (p === 'virtual' || p === 'sekai') localStorage.setItem('sekai-vpref', p); } catch (e) {} H.toast(tr(m), 3000); A._preloadNext(); return done(false); };
  if (!A.state.playAbn || a.paused) { const t = a._resume || a.currentTime || 0; if (o.own) pin(abn); cue(t); return done(true); }
  if (!a._live || a.error) { const t = a._resume || (a._st && a.currentTime <= a._st + .1 ? 0 : a.currentTime) || 0; if (o.own) pin(abn); jump(abn, t); return done(true); }
  if (ios() && document.hidden) return no('畫面關著的時候不能換版本');
  A._verTo = abn; mark(); A._oneEl = null;   // iPhone 剛從背景回來：不要沿用正在播的那個 audio
  const my = seq, old = A._prevA && A._prevA._abn === abn && !A._prevA.error && A._prevA.readyState > 1 ? A._prevA : null; if (old) A._prevA = null;   // 剛換掉的那個版本還留著：來回比較不用重載
  const n = old ? A._reuse(old) : A._newAudio(abn), t0 = Date.now(); let err = 0, okAt = 0, tail = 0, hung = 0, off = .1, still = 0, seen = [];
  if (old) { try { n.currentTime = a.currentTime + .1; } catch (e) {} } else n._resume = a.currentTime + .1;
  if (ios()) n.muted = true;
  return (last = new Promise(res => {
    const p = P = { n, iv: 0, end: res }, live = () => P === p && my === seq;
    const stop = () => { P = null; clearInterval(p.iv); }, kill = () => { stop(); try { n.muted = true; } catch (e) {} A._disposeAudio(n); };
    const bad = () => { if (!live()) return; kill(); no(FAIL); res(false); };
    const start = () => { const q = n.play(); if (q && q.catch) q.catch(e => { if (live() && e && e.name === 'NotAllowedError') { const t = a.currentTime; kill(); if (o.own) pin(abn); jump(abn, t); done(true); res(true); } }); };
    const other = () => { const u = n._cands && n._cands.shift(); if (!u) return bad(); n._resume = a.currentTime + .1; n.src = u; n.load(); start(); };
    n.onerror = () => { if (live() && n.error && n.error.code !== 1) other(); };
    start();
    p.iv = setInterval(() => {
      if (!live()) return; const t = Date.now();
      if (A._audio !== a || a._fo) { kill(); done(false); return res(false); }   // 換歌了：偏好留著，下一首照新的
      if (a.paused) { const at = a.currentTime; kill(); if (o.own) pin(abn); cue(at); done(true); return res(true); }
      if (n.readyState < 3 || n.seeking) { if (t - t0 > LOAD && !okAt) bad(); else if (okAt && t - okAt > ALIGN + LOAD) bad(); else if (!hung && !n.readyState && !n._dl && t - t0 > HANG) { hung = 1; other(); } return; }
      if (!okAt) okAt = t;
      const end = A._endOf(n) - 1.5;
      if (a.currentTime > end) { if (!tail) { tail = 1; n.currentTime = Math.max(0, end); start(); return; } }   // 新版本比較短：停在它的結尾前，不要對出範圍
      else {
        /* 對齊：跳秒本身要花時間，量到差多少就照著多跳或少跳一點，約半秒試一次；不改速度（一改速度位置就跟著跳十幾毫秒，永遠對不準） */
        if (!still) { still = t; seen = []; n.playbackRate = H.mix.getSpeed(); if (!ios() && n.volume < .001) n.volume = .001; }   // 0.001 聽不到；設 0 的話打開音量的瞬間位置會跳
        if (t - still < 150) return; seen.push(n.currentTime - a.currentTime); if (seen.length < 3) return;
        const e = seen.slice().sort((x, y) => x - y)[1]; err = Math.abs(e);
        if (err > (t - okAt > ALIGN ? .1 : t - okAt > ALIGN / 2 ? .035 : .02)) { if (t - okAt > ALIGN + 2000) return bad(); off = Math.max(-.5, Math.min(1, off - e)); still = 0; n.currentTime = Math.max(0, a.currentTime + off); return; }
      }
      stop(); if (o.own) pin(abn);
      if (!H.mix.swap(n, 120)) { A._disposeAudio(n); done(false); return res(false); }
      n.dispatchEvent(new Event('playing'));   // 已經在播的 audio 不會再發這個事件：讓音效與波紋接到新的
      dbg.err = err; dbg.ms = t - t0; dbg.al = t - okAt; done(true); res(true);
    }, 100);
  }));
}
export const dbg = { err: 0, ms: 0, al: 0 };   // al＝載好之後花多久對齊：超過 ALIGN 的一半、整段，容許的差會放寬（上面的 .035、.1）

/* ---- 畫面：版本切換後面的「更多」 ---- */
export function mark() {
  const f = H.full(), g = f && f.querySelector('.amp-ver'), s = H.curSong(); if (!g || !s) return; const at = A._verTo || H.abnOf(s);
  g.querySelectorAll('[data-ver]').forEach(b => b.setAttribute('aria-pressed', String(at === (b.dataset.ver === 'sekai' ? s.abnS : s.abnV))));
  let m = g.querySelector('.amp-vm'); const l = list(s), more = !s._rv && l.length > ((s.abnV ? 1 : 0) + (s.abnS ? 1 : 0));
  if (!m && more) { m = document.createElement('button'); m.type = 'button'; m.className = 'amp-vm'; m.textContent = tr('更多'); m.setAttribute('aria-label', tr('更多演唱版本')); m.setAttribute('aria-haspopup', 'menu'); m.addEventListener('click', e => { e.stopPropagation(); open(m); }); g.appendChild(m); }
  if (m) { m.style.display = more ? '' : 'none'; m.setAttribute('aria-pressed', String(at !== s.abnV && at !== s.abnS)); }
  const w = g.parentNode; w.classList.remove('two'); if (w.scrollWidth > w.clientWidth + 1) w.classList.add('two');
}
export function open(anchor) {
  const s = H.curSong(), at = A._verTo || H.abnOf(s);
  H.pop(anchor, { title: tr('演唱版本'), note: tr('只換這一首，之後照原本的選擇'), items: list(s).map(v => ({ v: v.abn, label: v.name, note: v.who, on: v.abn === at })), pick: v => { const c = H.curSong(); if (c && c.id === s.id) go(v, { own: 1 }); } });
}

/* ---- 指令 ver：不給＝說有哪些；virtual／sekai／another＝改偏好；音源名、角色 id 或角色名＝只換這一首 ---- */
export async function cmd(v, T) {
  if (v && typeof v === 'object') v = v.abn || v.who || v.vocal || v.value; const s = A._cur; if (!s) return T.fail(T.tr('現在沒有在播的歌'), 'none');
  await voc(); const l = list(s);
  if (v === undefined || v === null || v === '') return T.say(l.length ? T.tr('這首有 {0} 個版本：{1}', l.length, l.map(x => x.name + (x.who ? '（' + x.who + '）' : '')).join(' / ')) : T.tr('這首沒有別的版本'), { list: l.map(x => ({ abn: x.abn, name: x.name, who: x.who })) });
  v = String(v); if (v === 'another') v = 'anvo'; let r, want = '';
  if (/^(virtual|sekai|anvo)$/.test(v)) {
    if (v === 'anvo' && !await A._avLoad()) return T.fail(T.tr('Another Vocal 清單載入失敗'));
    A.renderVals().onVocalPref({ currentTarget: { dataset: { v } } }); await new Promise(f => setTimeout(f, 30)); r = await last; want = v;
  } else {
    const k = v.toLowerCase(), x = l.filter(y => y.abn === v)[0] || l.filter(y => y.type === 'a' && (y.ids.indexOf(+v) >= 0 || y.ids.some(c => String(A.charName(c)).toLowerCase().indexOf(k) >= 0))).sort((a, b) => a.ids.length - b.ids.length)[0];
    if (!x) return T.fail(T.tr('這首沒有這個版本'), 'bad'); r = await go(x.abn, { own: 1 });
  }
  if (!r) return T.fail(T.tr(why || FAIL));
  const abn = A._audio && A._audio._abn, y = of(s, abn), k = y ? { a: 'anvo', s: 'sekai' }[y.type] || 'virtual' : abn === s.abnV ? 'virtual' : abn === s.abnS ? 'sekai' : want, got = !want || k === want;
  return T.say(got ? T.tr('已換成{0}', name()) : T.tr('這首沒有這個版本，下一首開始'));
}
export function init(h) {
  if (H) return; H = h; A = h.A; const st = document.createElement('style'); st.textContent = '.amp-prog{grid-template-columns:minmax(0,1fr)}@media (max-width:480px){.amp-prog .tm{gap:4px}.amp-prog .tm>span{min-width:32px}.amp-ver button{padding:5px 7px;font-size:12px}}.amp-prog .tm.two{flex-wrap:wrap}.tm.two .amp-ver{order:3;margin:2px auto 6px}'; document.head.appendChild(st);   // 多了「更多」，英文的手機寬度才放得下；日文更長，版本切換自己一列（two）
  H.mix.on('song', () => setTimeout(mark, 0)); voc().then(mark);
}
