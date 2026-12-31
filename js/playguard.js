/* ---------- 播放守門員：js/amp.js 掛上播放器時載入（在 js/offline.js 之後，包裝才會在最外層） ----------
   目標：音樂不會莫名其妙停住、卡住、跳歌，手機（iPhone Safari、Android Chrome）背景與鎖定畫面也一樣。
   每個引擎各裝一份（本站播放器、AI 小窗的聊天音樂可能在同一頁；以前只顧第一個，另一個載不到下一首就永遠沒聲音）。
   引擎（js/app.js）本身不改，這裡跟 prefetch.js／offline.js 一樣「包一層、呼叫原本的」：
   · 卡住看門狗：在播（不是暫停、不是淡出中、引擎沒在 _recover）但 currentTime 一直不動 ——
       緩衝見底（readyState < 3）8 秒、或資料夠卻不走（解碼卡住；只在前景判斷，背景多半是來電之類的系統中斷）15 秒，
       就在同一個 audio 上重載、從剛才的秒數接著播（iPhone 背景只能沿用同一個元素，換 src 不換元素），電腦／Android 從 0 音量淡入。
       從頭到尾一點資料都沒收到（來源掛住）的，3.5 秒就先換鏡像一次，不用等 8 秒。
       第 1、3 次重載原網址，第 2、4 次換下一個鏡像（_cands，跟 _altSrc 同一份）；同一首第 5 次就停下來、出一張說明卡（js/errmsg.js）。
       順利播了 30 秒就把次數減 1；全站 5 分鐘內重載超過 10 次也直接停（不要在壞網路上一直重載）。短暫緩衝（8 秒內）完全不動，畫面也不閃。
       計時只算「醒著的時間」：每拍最多算 1.5 秒（背景 10 秒），頁面被凍結、計時器被延後時不會誤判；回到前景時用實際時間補判一次。
   · 斷網：offline 時記下正在播的歌與秒數；播到一半出錯而且離線，先扣著不交給引擎（引擎與 offline.js 會換來源、跳下一首），
       扣 30 秒還沒恢復才放行。online（或 navigator.connection 換網路）時：還卡著就從記下的秒數重載接著播。
       之間使用者按過暫停、或系統暫停（拔耳機、藍牙斷線、來電；devicechange 也算）就不自動接。
   · 中斷：系統暫停一律不自動繼續（拔耳機與來電分不出來，寧可不出聲）；鎖定畫面按播放照常。例外只有：
       iPhone 背景換下一首被 Safari 擋（從沒出聲過）→ 回到前景時再試一次；離開頁面進 bfcache／被凍結前在播 → 回來時接著播（30 分鐘內、沒按過暫停）。
       電腦的 WebAudio（js/viz.js）context 被系統暫停時由 viz.js 自己叫醒，這裡不重複。
   · 換歌：自然播完的前進（ended、淡出、試聽到點、錯誤跳歌）每首只算一次 —— 剛換上的新歌還沒播完就又被要求「自然前進」，當成重複事件丟掉；
       按鈕、鎖定畫面、耳機的下一首／上一首不受影響。交叉淡入接上的預載元素是舊的（歌或版本對不上）就改播正確的那首；預載時就壞了的直接進 _recover。
       _altSrc（換鏡像）保留播到的秒數，不再從頭播。
   · Media Session：播放／暫停／停止／上下首／拖曳都重新註冊（記下是不是使用者按的）；metadata 之前就拖曳的記成 _resume；
       iPhone 不註冊快轉／倒轉 10 秒（設了鎖定畫面只顯示 ±10 秒、看不到上一首／下一首）；換歌、載到長度、拖曳、播放暫停時立即更新 setPositionState。
       淡出途中往回拖（鎖定畫面、歌詞）把音量拉回來，不會拖完還繼續淡出停掉。
   · 統計：卡住、重載、放棄、重複前進、背景被擋重試都送匿名統計碼（teleErr，管理頁「流量與錯誤」看得到），同一則一分鐘一次。
   · 安全閥：localStorage 'sekai-pg' = '0' 時整個不裝。 */

import { notice } from '/js/errmsg.min.js?v=b4612f56ce';

const TICK = 1000, DEAD = 3500, STALL = 8000, FROZEN = 15000, MAX_TRY = 4, WAIT = 8000, HOLD = 30000, CALM = 30000, BF_MAX = 30 * 60000, DBL = 2500;
const all = [];   // 已裝的引擎
let last = null;   // 最後在播的那個：鎖定畫面的按鍵交給它

function make(A, H) {
let iv = 0, hold = null, bf = null, bgBlk = null, userAct = 0;
let userPauseAt = 0, extPauseAt = 0, devAt = 0, inputAt = 0, lastAdv = { at: 0, tok: 0 }, recent = [];
let W = { a: null, tok: 0, t: -1, acc: 0, wall: 0, prog: 0 };
const st = { stall: 0, reload: 0, mirror: 0, giveup: 0, net: 0, dbl: 0, bg: 0, bf: 0, fix: 0, held: 0 };

const now = () => Date.now();
const online = () => { try { return navigator.onLine !== false; } catch (e) { return true; } };
const ios = () => { try { return !!(A._one && A._one()); } catch (e) { return false; } };
const os = () => { try { return (A._os && A._os()) || 'pc'; } catch (e) { return 'pc'; } };
const tr = s => { try { return H.tr ? H.tr(s) : (A._introTr ? A._introTr(s) : s); } catch (e) { return s; } };
const tele = m => { try { A.teleErr && A.teleErr(m); } catch (e) {} };   // 統計用代碼，不翻譯
const host = a => { const u = (a && (a.src || a.currentSrc)) || ''; return /pjsk\.moe/.test(u) ? 'mr' : /sekai\.best/.test(u) ? 'sb' : 'ot'; };
const cur = a => !!a && a === A._audio;
const playing = () => !!(A.state && A.state.playAbn);
const posOf = a => { const ct = a.currentTime || 0, lt = a._lastT || 0; return ct > 0 && Math.abs(ct - lt) < 5 ? ct : lt; };
const msPos = a => { try { if (cur(a)) A._msPos(a); } catch (e) {} };
const user = () => userAct > 0 || now() - inputAt < 1000;   // 使用者剛點過、按過鍵（舊版播放列的下一首也算）
const setPlay = a => { try { if (cur(a) && !playing()) A.setState({ playAbn: a._abn }); A._msSoon(); } catch (e) {} };

function start() {
  hook();
  if (A._audio) watch(A._audio);   // 重新整理後接回的那首（_snapRestore）在這支載入前就接好了
  iv = setInterval(tick, TICK);
  addEventListener('offline', () => { const a = A._audio; if (a && playing() && !a.paused) holdNet(a); });
  addEventListener('online', () => setTimeout(netBack, 800));
  try { const c = navigator.connection; c && c.addEventListener && c.addEventListener('change', () => { if (online()) setTimeout(netBack, 300); }); } catch (e) {}
  try { const md = navigator.mediaDevices; md && md.addEventListener && md.addEventListener('devicechange', () => { devAt = now(); }); } catch (e) {}
  document.addEventListener('visibilitychange', onVis);
  ['pointerdown', 'keydown'].forEach(k => addEventListener(k, e => { if (e.isTrusted) inputAt = now(); }, { capture: true, passive: true }));
  addEventListener('pagehide', e => { if (e.persisted) bf = snap(); });
  document.addEventListener('freeze', () => { bf = snap(); });
  addEventListener('pageshow', e => { if (e.persisted) setTimeout(back, 300); });
  document.addEventListener('resume', () => setTimeout(back, 300));
}
/* ---- 引擎包裝 ---- */
function hook() {
  const wire = A._wire.bind(A);
  A._wire = function (a, ...x) { const r = wire(a, ...x); watch(a); return r; };

  const pd = A._playAbnDirect.bind(A);
  A._playAbnDirect = function (...x) {
    const r = pd(...x), a = A._audio;
    bgBlk = a && document.hidden ? { a, tok: a._tok, at: now() } : null;   // 背景換歌：Safari 可能擋下新建的 audio，回到前景再試
    return r;
  };

  /* 使用者的播放／暫停／上下首（迷你播放器、全螢幕、空白鍵、待機畫面都走 _plCtl） */
  const pc = A._plCtl.bind(A);
  A._plCtl = function (act, ...x) {
    if (act !== 'next' && act !== 'prev') {
      if (act === 'pause' || (act !== 'play' && playing())) userPauseAt = now();
      else if (!playing() && revive()) return;
    }
    userAct++;
    try { return pc(act, ...x); } finally { userAct--; }
  };

  /* 換鏡像保留播到的秒數（引擎的 _altSrc 會從頭播） */
  const as = A._altSrc.bind(A);
  A._altSrc = function (a, ...x) {
    const pos = a && cur(a) ? Math.max(a._resume || 0, a._lastT || 0) : 0;
    const r = as(a, ...x);
    if (r) { st.mirror++; if (pos > 1) a._resume = pos; }
    return r;
  };

  /* 離線時播到一半出錯：先扣著（短暫斷網），恢復連線就從原位接；扣太久才交給引擎／offline.js（換來源、跳到有下載的歌） */
  const rc = A._recover.bind(A);
  A._recover = function (a, why, ...x) {
    if (a && cur(a) && !a._rec && !online() && (a._lastT || 0) > 1) {
      holdNet(a); st.held++;
      const h = hold; clearTimeout(h.to);
      h.to = setTimeout(() => { if (hold === h && !online() && cur(a) && a._tok === h.tok) rc(a, why, ...x); }, HOLD);
      return;
    }
    return rc(a, why, ...x);
  };

  /* 交叉淡入：預載的元素對不上（舊的歌／版本）就改播正確的；預載時就出錯的（沒有人接它的 error）交給 _recover */
  const xf = A._crossfade.bind(A);
  A._crossfade = function (c0, ...x) {
    const r = xf(c0, ...x), n = A._audio;
    if (n && n !== c0) {
      let want = ''; try { want = A._cur ? A.songAbn(A._cur) : ''; } catch (e) {}
      if (want && n._abn && n._abn !== want) { st.fix++; tele('audio-xf-stale ' + os()); A._playSong(A._cur); }
      else if (n.error && n.error.code !== 1) { tele('audio-xf-err ' + os() + ' e' + n.error.code); A._recover(n, 'xf'); }
      if (A._audio) lastAdv = { at: now(), tok: A._audio._tok };   // 交叉淡入也是一次自然前進
    }
    return r;
  };

  /* 重複前進：剛換上的新歌（2.5 秒內、沒播完、沒在淡出、沒出錯）又被要求「自然前進」＝上一首殘留的事件，丟掉。使用者按的不擋 */
  const oe = A._onEnded.bind(A);
  A._onEnded = function (...x) {
    const a = A._audio, t = now();
    if (!user() && a && a._tok === lastAdv.tok && t - lastAdv.at < DBL && !a.ended && !a._fo && !a.error && !a._rec) {
      st.dbl++; tele('audio-dbl ' + os()); return;
    }
    const tok = a && a._tok, r = oe(...x), b = A._audio;
    if (b && b._tok !== tok) lastAdv = { at: t, tok: b._tok };
    return r;
  };

  const stop = A._playerStop.bind(A);
  A._playerStop = function (...x) { userPauseAt = now(); hold = null; return stop(...x); };
}

/* 已經放棄（看門狗停下、或引擎 _audioFail 收掉 audio）之後按播放：從原位重載，而不是對著壞掉的元素 play() 沒反應 */
function revive() {
  const a = A._audio;
  if (a && (a._pgGave || (a.error && a.error.code !== 1))) { a._pgTry = 0; a._pgGave = 0; reload(a, a.src, posOf(a), 'user'); setPlay(a); return true; }
  if (!a && A._cur && A._queue && A._queue.length && A.state.playerOn) { A._playSong(A._cur); return true; }
  return false;
}

/* ---- 每個當前 audio 的事件 ---- */
function watch(a) {
  if (!a || a.__pg) return; a.__pg = 1;
  a.addEventListener('pause', () => {
    if (!cur(a)) return;
    if (a._switching && a._pgBusy && now() - a._pgOwn > 1500) { a._switching = false; a._pgBusy = 0; if (playing()) { try { A.setState({ playAbn: '' }); } catch (e) {} } }   // 重載後還沒出聲就被系統暫停：狀態跟著停
    else if (a._pgOwn > now() - 1500 || a._switching || a._fo || a.ended) return;   // 自己換網址、淡出、播完
    if (now() - userPauseAt < 1500 || (document.visibilityState === 'hidden' && bf)) return;
    if (!online() && a.error) return;   // 離線時音檔出錯後的暫停（offline.js、引擎）不算；離線中好好在播卻被停（拔耳機）照樣算
    extPauseAt = now();   // 系統暫停（拔耳機、藍牙斷線、來電、其他 App 搶走聲音）：之後不自動接
  });
  a.addEventListener('error', () => { if (cur(a) && a._pgBusy && a.error && a.error.code !== 1) { a._pgBusy = 0; a._switching = false; } });   // 重載失敗：交給引擎的 _recover
  a.addEventListener('playing', () => { if (!cur(a)) return; last = A; a._pgBusy = 0; a._pgGave = 0; if (bgBlk && bgBlk.a === a) bgBlk = null; });
  a.addEventListener('seeked', () => {
    if (!cur(a)) return;
    msPos(a);
    if (a._fo && !ios() && isFinite(a.duration)) {   // 淡出途中往回拖：把音量拉回來、取消淡出後的停止
      const c = A._AC, end = A._endOf ? A._endOf(a) : A.state.plFull || a._full ? a.duration : Math.min(a._st + c.clip, a.duration);   // 聊天頁的引擎（js/himusic.js）沒有 _endOf
      if (a.currentTime < end - c.fout - 0.5) { a._fo = false; A._fadeTo(a, c.vol, .25); }
    }
  });
  ['durationchange', 'ratechange', 'play', 'pause'].forEach(k => a.addEventListener(k, () => msPos(a)));
  a.addEventListener('loadstart', () => {   // 換歌：舊的長度與位置先清掉，載到長度再補（鎖定畫面不會顯示上一首的進度）
    if (!cur(a) || a._pgBusy) return;
    try { navigator.mediaSession && navigator.mediaSession.setPositionState && navigator.mediaSession.setPositionState(); } catch (e) {}
  });
}

/* ---- 看門狗 ---- */
function tick() {
  const a = A._audio, t = now(), dt = Math.min(t - (W.wall || t), document.hidden ? 10000 : 1500);
  W.wall = t;
  if (!a || !playing() || a.paused || a.ended || a._fo || a._rec || !(a.currentSrc || a.src)) { W.a = null; return; }
  if (hold && hold.a === a) return;   // 斷網扣著：等 online 再接
  if (a._pgBusy) {   // 重載後等它出聲；等太久算這次失敗、直接進下一步（換鏡像／放棄）
    if (t - a._pgBusy < (t - (a._dl || 0) < 3000 ? 25000 : WAIT)) return;
    a._pgBusy = 0;
    if (online()) stall(a, 'retry'); else holdNet(a);
    return;
  }
  const ct = a.currentTime || 0;
  if (W.a !== a || W.tok !== a._tok || Math.abs(ct - W.t) > 0.05) {
    if (W.a === a && W.tok === a._tok && ct > W.t) { a._pgOk = (a._pgOk || 0) + (ct - W.t); if (a._pgOk > CALM / 1000 && a._pgTry) { a._pgTry--; a._pgOk = 0; } }
    W = { a, tok: a._tok, t: ct, acc: 0, wall: t, prog: t };
    return;
  }
  W.acc += dt;
  const starving = a.readyState < 3;
  const dl = t - (a._dl || 0) < 3000;   // 這 3 秒內還有收到資料
  if (!a.readyState && !a._live && !dl && a._pgQ !== a._tok && W.acc >= DEAD && online()) {   // 完全沒回應：直接換鏡像（一首只快換一次）
    a._pgQ = a._tok; const u = alt(a); if (u) { st.mirror++; tele('audio-stall ' + os() + ' dead ' + host(a)); W.a = null; reload(a, u, posOf(a), 'dead'); return; }
  }
  if (starving && dl && W.acc < 25000) return;   // 網路慢但有在進資料：重載會把載到的丟掉，再等
  if (starving ? W.acc < STALL : (W.acc < FROZEN || document.hidden)) return;
  if (!online()) { holdNet(a); return; }
  stall(a, starving ? 'buf' : 'frz');
}
function stall(a, kind) {
  W.a = null;
  if (a._pgTok !== a._tok) { a._pgTok = a._tok; a._pgTry = 0; }
  const n = a._pgTry = (a._pgTry || 0) + 1, t = now();
  recent = recent.filter(x => t - x < 300000).concat(t);
  st.stall++;
  tele('audio-stall ' + os() + ' ' + kind + ' n' + n + ' ' + host(a) + (document.hidden ? ' bg' : ''));
  if (n > MAX_TRY || recent.length > 10) return giveUp(a, kind);
  let url = a.src;
  if (n % 2 === 0) { const u = alt(a); if (u) { url = u; st.mirror++; } }
  reload(a, url, posOf(a), kind);
}
/* 換鏡像：先挑「另一個站、同一個服（日服／台服目錄）」的候選，再來是另一個站，最後才是同站的另一個目錄（多半 404） */
function alt(a) {
  const c = a._cands; if (!c || !c.length) return '';
  const hs = u => (/^https?:\/\/([^/]+)/.exec(u || '') || [])[1] || '', rg = u => /-(tc|tw)-assets\//.test(u || '') ? 'tc' : 'jp';
  const h0 = hs(a.src), r0 = rg(a.src);
  let i = c.findIndex(u => hs(u) !== h0 && rg(u) === r0);
  if (i < 0) i = c.findIndex(u => hs(u) !== h0);
  if (i < 0) i = 0;
  return c.splice(i, 1)[0];
}
/* 同一個元素重載、從 pos 接著播（iPhone 背景只能這樣）；音量從 0 開始，引擎 onplaying 會淡入 */
function reload(a, url, pos, why) {
  if (!a || !url) return;
  st.reload++;
  const tok = a._tok;
  a._pgOwn = now(); a._pgBusy = now();
  a._switching = true; a._live = false; a._rec = false; a._retry = false; a._fo = false; a._fi = false;
  a._resume = Math.max(0, pos || 0);
  if (!ios()) { try { a.volume = 0; } catch (e) {} }
  try { a.src = url; a.load(); } catch (e) {}
  let p; try { p = a.play(); } catch (e) {}
  if (p && p.catch) p.catch(err => {
    if (!cur(a) || a._tok !== tok) return;
    if (err && err.name === 'NotAllowedError') { a._pgBusy = 0; a._switching = false; bgBlk = { a, tok, at: now() }; try { A.setState({ playAbn: '' }); A._msSoon(); } catch (e) {} }
  });
  tele('audio-reload ' + os() + ' ' + why + ' ' + host(a));
}
function giveUp(a, kind) {
  st.giveup++;
  tele('audio-giveup ' + os() + ' ' + kind + ' ' + host(a));
  const pos = posOf(a), tok = a._tok;
  a._pgOwn = now(); a._pgGave = 1; a._pgBusy = 0; a._switching = false;
  try { a.pause(); } catch (e) {}
  try { A.setState({ playAbn: '' }); A._msSoon(); } catch (e) {}
  if (a._pgNote === tok) return;   // 同一首只出一次說明卡
  a._pgNote = tok;
  try {
    notice({ kind: 'network', title: tr('播放一直卡住，已先暫停'), hint: tr('網路太慢或不穩，音檔一直載不下來。網路穩定後按「再試一次」，會從剛才的位置接著播。'), retry: true, report: true },
      { onRetry: () => { if (!cur(a)) return; recent = []; a._pgTry = 0; a._pgGave = 0; reload(a, a.src, pos, 'retry'); setPlay(a); } });
  } catch (e) {}
}

/* ---- 斷網／恢復連線 ---- */
function holdNet(a) {
  if (hold && hold.a === a && hold.tok === a._tok) return;
  if (hold) clearTimeout(hold.to);
  hold = { a, tok: a._tok, song: A._cur, pos: posOf(a), at: now(), to: 0 };
}
function netBack() {
  const h = hold;
  if (!h || !online()) return;
  hold = null; clearTimeout(h.to);
  if (userPauseAt > h.at || extPauseAt > h.at || devAt > h.at) return;   // 斷線期間按過暫停、拔了耳機：不自動出聲
  const a = A._audio;
  if (a && a !== h.a && playing()) return;   // 已經換到別首（offline.js 跳到有下載的歌）在播
  if (a && a === h.a && a._tok === h.tok) {
    if (playing() && !a.paused && !a.error && a.readyState >= 3 && W.a === a && now() - W.prog < 2500) return;   // 一直都在播（整首早就緩衝好了）
    st.net++; tele('audio-net ' + os() + ' ' + host(a));
    a._pgTry = 0; reload(a, a.src, Math.max(h.pos, posOf(a)), 'net'); setPlay(a);
    return;
  }
  if (!playing() && h.song && (!a || A._cur === h.song)) {   // 引擎已經收掉那個元素：重建同一首、接回秒數
    st.net++; tele('audio-net ' + os() + ' new');
    A._playSong(h.song);
    const b = A._audio; if (b) b._resume = h.pos;
  }
}

/* ---- 回到前景、bfcache、凍結 ---- */
function onVis() {
  if (document.hidden) return;
  W.wall = now();
  const a = A._audio, b = bgBlk; bgBlk = null;
  if (b && cur(b.a) && b.a._tok === b.tok && b.a.paused && !b.a._live && userPauseAt < b.at && extPauseAt < b.at && devAt < b.at) {
    st.bg++; tele('audio-bgblock ' + os());
    const p = b.a.play(); if (p && p.then) p.then(() => setPlay(b.a), () => {});
    return;
  }
  /* 背景時計時器被停：回來時用實際時間判斷，卡超過門檻就立刻處理 */
  if (a && playing() && !a.paused && !a._rec && !a._pgBusy && a.readyState < 3 && W.a === a && W.tok === a._tok && now() - W.prog > STALL && Math.abs((a.currentTime || 0) - W.t) < 0.05) {
    if (online()) stall(a, 'bg'); else holdNet(a);
  }
}
function snap() { const a = A && A._audio; return a && playing() && !a.paused ? { a, tok: a._tok, at: now() } : null; }
function back() {
  const b = bf; bf = null; W.a = null;
  if (!b || now() - b.at > BF_MAX || userPauseAt > b.at) return;
  const a = A._audio;
  if (!cur(b.a) || a._tok !== b.tok) return;
  if (!a.paused) { setPlay(a); return; }
  st.bf++;
  const p = a.play(); if (p && p.then) p.then(() => setPlay(a), () => { try { A.setState({ playAbn: '' }); A._msSoon(); } catch (e) {} });
}

return { A, start, playing, revive, msPos, ios, stats: () => Object.assign({ hold: !!hold, userPauseAt, extPauseAt }, st), dbg: () => ({ A, W, hold }) };
}

export function init(app, h) {
  if (!app || app.__pgOn || typeof app._newAudio !== 'function' || typeof app._wire !== 'function') return;
  try { if (localStorage.getItem('sekai-pg') === '0') return; } catch (e) {}
  app.__pgOn = 1;
  const g = make(app, h || {}); all.push(g);
  g.start(); ms();
}
/* 測試與除錯用（不給參數就是第一個裝上的） */
const of = app => all.find(g => g.A === app) || (app ? null : all[0]);
export function stats(app) { const g = of(app); return g ? g.stats() : {}; }
export const _dbg = app => { const g = of(app); return g ? g.dbg() : { A: null }; };

/* ---- Media Session：重新註冊，交給正在播（或最後在播）的引擎；iPhone 鎖定畫面顯示上一首／下一首 ---- */
function ms() {
  const m = navigator.mediaSession; if (!m) return;
  const set = (k, fn) => { try { m.setActionHandler(k, fn); } catch (e) {} };
  const act = () => all.find(g => g.playing()) || (last && all.find(g => g.A === last)) || all[0];
  set('play', () => { const g = act(); if (!g.playing()) g.A._plCtl(g.A._skip ? 'play' : 'toggle'); else if (g.A._audio && g.A._audio.paused && !g.revive()) g.A._audio.play().catch(() => {}); });
  set('pause', () => { const g = act(); if (g.playing()) g.A._plCtl(g.A._skip ? 'pause' : 'toggle'); });
  set('stop', () => { act().A._playerStop(); });
  set('nexttrack', () => { act().A._plCtl('next'); });
  set('previoustrack', () => { const g = act(); g.A._plCtl('prev'); g.msPos(g.A._audio); });
  set('seekto', d => {
    const g = act(), a = g.A._audio, t = d && +d.seekTime; if (!a || !isFinite(t)) return;
    if (!(a.duration > 0) || a.readyState < 1) { a._resume = Math.max(0, t); return; }   // 還沒載到長度：記著，onloadedmetadata 會跳過去
    const x = Math.max(0, Math.min(a.duration - 0.5, t));
    try { if (d.fastSeek && a.fastSeek) a.fastSeek(x); else a.currentTime = x; } catch (e) {}
    g.msPos(a);
  });
  if (all[0].ios()) { set('seekbackward', null); set('seekforward', null); }
}
