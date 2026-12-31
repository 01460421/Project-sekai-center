/* ---------- 播放器的對外介面 window.__player ----------
   __player.cmd(名稱, 參數) → Promise<{ ok, text, code?, now? }>。給站內 AI（js/aplay.js）、聊天頁與其他頁面用；第一次呼叫才載這支。
   播放器還沒掛上（js/gx.js 開站後才載）也能叫：這裡自己載、自己掛。
   · ok 只有真的做到才是 true；瀏覽器擋住出聲是 code:'blocked'，iPhone／iPad 調音量是 code:'ios_volume'。
   · text 是給人看的一句話（已照網站語言翻）；now 是做完之後的狀態（next 接下來 5 首）。歌名只是資料，呼叫的人要當純文字用。
   · 要在使用者按下的當下就 play()，iPhone／iPad 才放得出聲音：播放器與曲庫都在手上時，走到 play() 之前中間不可以有 await。
   · 別的檔要加指令：add(名稱, (參數, 工具) => 結果)，工具裡有 app、amp、tr、say、fail、now。 */
let A = null, P = null, prep = null;
const wait = ms => new Promise(r => setTimeout(r, ms));
const tr = (s, ...v) => { let t = s; try { t = A._introTr(s); } catch (e) {} v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
const songs = () => (A.state && A.state.songs) || [];
const playing = () => !!A.state.playAbn;
const cur = () => { const q = A._queue; return (q && q[A._qIdx]) || A._cur || null; };
const ios = () => { try { return !!A._one(); } catch (e) { return false; } };
const say = (text, more) => Object.assign({ ok: true, text, now: now() }, more);
const fail = (text, code) => ({ ok: false, code: code || 'no', text, now: now() });
const none = () => fail(tr('現在沒有在播的歌'), 'none');
const REP = { all: '清單循環', one: '單曲循環', off: '播完就停' };
const VER = { virtual: '虛擬歌手版', sekai: 'SEKAI 版', anvo: 'Another Vocal' };

function now() {
  const s = cur(), a = A._audio, q = A._queue || [], i = A._qIdx || 0, l = P && P.lastOf && !s ? P.lastOf() : null;
  const nx = []; for (let k = 1; k < q.length && nx.length < 5; k++) { let j = i + k; if (j >= q.length) { if (A.state.plRepeat === 'off') break; j -= q.length; } nx.push(Object.assign({ id: q[j].id, title: q[j].title }, q[j]._h && { h: 1 })); }
  const o = {
    id: s ? s.id : 0, title: s ? s.title : '', playing: playing(), pos: a ? Math.round(a.currentTime || 0) : 0, dur: a && isFinite(a.duration) ? Math.round(a.duration || 0) : 0,
    next: nx, left: Math.max(0, q.length - 1 - i), total: q.length, repeat: A.state.plRepeat || 'all', shuffle: !!A.state.plShuffle,
    vocal: A._pref || A.state.vocalPref || 'virtual', volume: ios() || !P ? null : P.getVol(), full: !!A.state.plFull
  };
  o.version = VER[o.vocal] || '';
  if (A._extNow) A._extNow(o);   // js/ampext.js 登記的功能把自己的狀態加進來
  if (l) o.last = { title: l.song.title, pos: Math.round(l.pos) };
  /* _h：這首是從聆聽紀錄挑出來的。hid 現在這首、hidn 接下來有；js/aplay.js 交給 AI 前會拿掉歌名 */
  if ((s || (l && l.song) || {})._h) o.hid = true; if (nx.some(x => x.h)) o.hidn = true;
  return o;
}
/* 等到真的出聲才說好了 */
async function sound(text) {
  const t0 = Date.now();
  while (Date.now() - t0 < 6000) {
    await wait(120);
    const a = A._audio;
    if (!playing()) { if (a && a.paused && !a._live && !a.error) return fail(tr('準備好了，瀏覽器要你按一下播放才會出聲'), 'blocked'); return a && a.error ? fail(tr('這首的音檔載不到，等一下再試')) : say(text); }
    if (a && a._live && !a.paused) return say(text);
  }
  return say(text + ' ' + tr('（還在載入，網路可能比較慢）'));
}
const title = () => { const s = cur(); return s ? s.title : ''; };
/* 有指定版本的歌：複製一份、把音源釘在那一版（角色電台也是這樣做），不動使用者平常選的版本 */
function pick(id, vocal, abn) {
  const s = songs().find(x => x.id === +id); if (!s) return null;
  const v = abn || (vocal === 'virtual' ? s.abnV : vocal === 'sekai' ? s.abnS : '') || '';
  return v ? Object.assign({}, s, { abn: v, abnV: v, abnS: v, _rv: 1 }) : A.songAbn(s) ? s : null;
}
const list = a => (Array.isArray(a) ? a : a == null ? [] : [a]);

const C = {
  now: () => { const n = now(); return Object.assign(say(n.title ? tr(n.playing ? '正在播《{0}》' : '暫停在《{0}》', n.title) : tr('現在沒有在播的歌')), { now: n }); },
  play(x) {
    const ids = list(x && typeof x === 'object' && !Array.isArray(x) ? x.ids : x).slice(0, 300), o = x && typeof x === 'object' ? x : {}, mode = /^(next|end)$/.test(o.mode) ? o.mode : 'now';
    if (!ids.length) return C.resume();
    const l = ids.map((id, i) => pick(id, o.vocal, list(o.abns)[i])).filter(Boolean); if (!l.length) return fail(tr('找不到可以播的歌'));
    const idle = !A._queue || !A._queue.length, c = cur(); l._only = l.length > 1;
    if (mode !== 'now' && !idle && l.length === 1 && c && c.id === l[0].id) return say(tr('正在播放這首'));
    if (idle) { if (A.state.plShuffle && l.length > 1) A.setState({ plShuffle: false }); A._queueFrom(l, l[0]); }
    else {
      if (mode === 'now' && c && c.id === l[0].id) { A._queue[A._qIdx] = l[0]; A._playSong(l[0]); }   // 就是現在這首：從頭（指定的版本）播
      A._qPut(l, mode);
    }
    if (mode === 'now' || idle) return sound(l.length > 1 ? tr('開始播放 {0} 首，第一首《{1}》', l.length, l[0].title) : tr('播放《{0}》', l[0].title));
    return say(l.length > 1 ? tr(mode === 'next' ? '接下來播這 {0} 首' : '已把 {0} 首加到最後', l.length) : tr(mode === 'next' ? '下一首播《{0}》' : '《{0}》已加到最後', l[0].title));
  },
  pause() { if (!cur()) return none(); A._plCtl('pause'); return say(tr('已暫停')); },
  resume() {
    if (playing()) return say(tr('正在播《{0}》', title()));
    if (!cur()) { if (!P.resumeLast()) return none(); } else A._plCtl('play');
    return sound(tr('播放《{0}》', title()));
  },
  stop() { if (!cur()) return none(); A.renderVals().onQueueClear(); return say(tr('已停止並清空佇列')); },
  next() { return step('next'); },
  prev() { return step('prev'); },
  volume(v) {
    if (v && typeof v === 'object') v = v.value; if (v === '' || v == null || !isFinite(+v) || +v < 0 || +v > 100) return fail(tr('音量要在 0 到 100 之間'), 'bad');
    if (!P.setVol(+v)) return fail(tr('iPhone／iPad 的網頁不能調音量，請按機身的音量鍵'), 'ios_volume');
    return say(tr('音量 {0}', P.getVol()));
  },
  async sleep(v) {
    if (v && typeof v === 'object') v = v.song ? 'song' : v.min != null ? v.min : v.value;
    if (v !== 'song' && !(isFinite(+v) && +v >= 0 && +v <= 600)) return fail(tr('睡眠定時是 1～600 分鐘'), 'bad');
    if (+v !== 0 && !cur()) return none();
    const m = await P.sleepMod(); if (!m) return fail(tr('睡眠定時器載不到，請重新整理'));
    m.setSleep(v === 'song' ? v : +v); return say(v === 'song' ? tr('這首播完就停') : +v ? tr('{0} 分鐘後停止播放', +v) : tr('已取消睡眠定時器'));
  },
  repeat(v) { if (v && typeof v === 'object') v = v.mode || v.value; if (!REP[v]) return fail(tr('重複播放只有 off、one、all'), 'bad'); A.setState({ plRepeat: v }, () => A._preloadNext()); return wait(30).then(() => say(tr(REP[v]))); },
  shuffle(v) { if (v && typeof v === 'object') v = v.on; v = v !== false && v !== 'off' && v !== 0; if (v !== !!A.state.plShuffle) A.renderVals().onPlayerShuffle(); return wait(30).then(() => say(tr(v ? '隨機播放：開' : '隨機播放：關'))); },
  /* 有給版本（virtual／sekai／another）＝換演唱版本；沒給＝這首換一個備用音源，從原本的秒數接著播 */
  async source(v) {
    if (v && typeof v === 'object') v = v.vocal || v.value; if (v === 'another') v = 'anvo';
    const s = cur();
    if (!v) { const a = A._audio; if (!a || !s) return none(); return A._altSrc(a) ? sound(tr('已換一個音源')) : fail(tr('這首沒有別的音源可以換')); }
    if (!VER[v]) return fail(tr('沒有這個版本'), 'bad');
    { const r = await ext('ver', v); if (r && r.code !== 'swap') return r; }   // js/ampver.js：同一秒直接換、音樂不斷；換不了才照下面重播
    const on = playing(); A.renderVals().onVocalPref({ currentTarget: { dataset: { v } } });
    for (let i = 0; i < 50 && (A._pref || A.state.vocalPref) !== v; i++) await wait(100);
    if ((A._pref || A.state.vocalPref) !== v) return fail(tr('Another Vocal 清單載入失敗'));
    const has = !s || (v === 'sekai' ? s.abnS : v === 'virtual' ? s.abnV : A._avMap && A._avMap[s.id]), t = has ? tr('已改成{0}', tr(VER[v])) : tr('已改成{0}，這首沒有這個版本，下一首開始', tr(VER[v]));
    return on ? sound(t) : say(t);
  },
  async sfx(o) {
    o = o && typeof o === 'object' ? o : {}; const m = await P.fxMod(), p = {};
    if (o.surround != null) p.s = o.surround ? 1 : 0;
    if (o.preset != null) { if (!Object.prototype.hasOwnProperty.call(m.PRESETS, o.preset)) return fail(tr('沒有這個音效'), 'bad'); p.p = o.preset; p.e = o.preset === 'flat' ? 0 : 1; }
    if (p.s == null && !p.p) return fail(tr('要指定環繞或等化器'), 'bad');
    m.set(p); const c = m.get(); return say(tr('環繞音效：{0}，等化器：{1}', tr(c.s ? '開' : '關'), c.e ? tr(m.PRESETS[c.p] ? m.PRESETS[c.p][0] : '自訂') : tr('關')));
  },
  list(o) {
    o = o || {}; const ids = []; list(o.ids).forEach(id => { if (ids.indexOf(+id) < 0 && songs().some(s => s.id === +id)) ids.push(+id); }); if (!ids.length) return fail(tr('找不到可以加的歌'));
    const p = P.newPl(String(o.name || '').slice(0, 30)); if (!p) return fail(tr('播放清單最多 10 個，先刪掉一個再試'), 'full');
    P.addToPl(p.id, ids.slice(0, 300)); P.refresh(); return say(tr('已建立播放清單「{0}」，共 {1} 首', p.name, Math.min(300, ids.length)), { list: p.id });
  },
  /* 種類：m:心情、u:團體、c:角色、o:推角、t:速度（slow mid fast max）、s:歌曲 id（從那首延伸；song＝現在這首） */
  async radio(v) {
    if (v === 'song' || v === 's') { const s = cur(); if (!s || !s.id) return none(); v = 's:' + s.id; }
    const m = await P.radioMod(); if (!v || v === 'off') { if (!m.state()) return fail(tr('電台沒有開著'), 'none'); m.stop(); return say(tr('已停止電台')); }
    if (!await m.start(String(v))) return fail(tr('沒有這個電台，或歌太少')); const s = m.state(); return sound(tr('正在收聽 {0}', s ? s.name : ''));
  },
  undo() { const s = A._qLast; if (!s) return fail(tr('沒有可以復原的')); A._qBack(s); return s.on ? sound(tr('已復原')) : say(tr('已復原')); }
};
function step(k) {
  const q = A._queue; if (!q || !q.length) return none(); const a = A._audio, i = A._qIdx;
  A._plCtl(k); if (A._qIdx === i && A._audio === a && k === 'next') return fail(tr('已經是最後一首了'), 'end');
  return sound(tr('播放《{0}》', title()));
}
/* js/ampext.js 登記的指令；沒有登記回 undefined */
const kit = () => ({ app: A, amp: P, tr, say, fail, now, sound });
const ext = (name, args) => P.extMod().then(x => x.run(name, args, kit()), () => undefined);
export function add(name, fn) { C[name] = x => fn(x, kit()); }

async function load() {
  P = await import(new URL('/js/amp.js?v=d6d862e7e4', location.origin).href); P.mount(A);
  if (!songs().length && A.loadSongs) { try { await A.loadSongs(); } catch (e) {} for (let i = 0; i < 60 && !songs().length; i++) await wait(100); }
}
export function cmd(app, name, args) {
  A = app; const f = Object.prototype.hasOwnProperty.call(C, name) ? C[name] : null;
  const go = () => { if (!f) return ext(name, args).then(r => r || fail(tr('播放器沒有「{0}」這個功能', name), 'unknown')).catch(() => fail(tr('播放器出了點問題，請再試一次'))); try { return Promise.resolve(f(args)).catch(() => fail(tr('播放器出了點問題，請再試一次'))); } catch (e) { return fail(tr('播放器出了點問題，請再試一次')); } };
  if (P && songs().length) return Promise.resolve(go());   // 都在手上：同步做，保住使用者點擊的授權
  prep = prep || load().finally(() => { prep = null; });
  return prep.then(go, () => ({ ok: false, code: 'load', text: tr('播放器載不到，請重新整理') }));
}
