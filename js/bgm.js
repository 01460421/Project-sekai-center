/* ---------- 全站背景音樂（使用者自己打開才載這個檔與音檔；預設關） ----------
   設定在 localStorage：sekai-bgm＝'1' 開、sekai-bgm-v＝音量 0～1；播到第幾秒記在 sessionStorage，換到獨立頁面時接著播。
   · 其他聲音優先：播放器、練歌房、譜面模擬、劇情語音、PRO SEK“AI” 小窗的音樂一出聲就停，全部停了 1.5 秒後自己接回來。
     例外：播放器的睡眠定時器（含「這首播完就停」）停下來時會設 window.__bgmHold，這時不接回來；
     別的聲音再出聲，或使用者在設定重新打開背景音樂，才恢復原本的規則。
     做法是包一層 play()（影音元素）與 AudioBufferSource.start()（20 秒以上的才算音樂，按鍵音效不算）。
   · 切到別的分頁、鎖定畫面就停，回來接著播；瀏覽器擋自動播放時，等使用者第一次點畫面。
   · 歌單：MODE（sekai-bgm-m）＝ theme 全部隨機（預設）／某一首的代號。不管哪種外觀都輪 L 裡全部的歌，一輪之內不重複；
     換外觀（<html> 的 skin-*）時先接 T 裡適合那個風格的一首。加歌只要改 L 與 T，音檔放 audio/bgm/。
     每首約 1 分鐘，頭尾已經淡入淡出；一首播完接下一首，不連續播同一首。
   · iPhone／iPad 的網頁不能調音量，所以音檔本身就混得比較小聲（約 -22 LUFS），音量滑桿只在能調的裝置顯示。 */
(function () {
  if (window.__bgm || window.top !== window) return;
  var KEY = 'sekai-bgm', VK = 'sekai-bgm-v', TK = 'sekai-bgm-t', MK = 'sekai-bgm-m', SK = 'sekai-bgm-s', BK = 'sekai-bgm-b', DIR = '/audio/bgm/';
  /* [代號, 曲名]；檔名是 s<代號>.mp3 */
  var L = [['01', '晨光序曲'], ['02', '星穹之海'], ['03', '月下書簡'], ['04', '鏡中宮廷'], ['05', '雪落維也納'], ['06', '雨夜巴黎'], ['07', '琥珀色午後'], ['08', '千年庭園'], ['09', '雲深不知處'], ['10', '翡翠遠征'], ['11', '沙海王朝'], ['12', '深海聖堂'], ['13', '霓虹彼岸'], ['14', '時間齒輪'], ['15', '逆光飛行'], ['16', '世界盡頭'], ['17', '永夜花園'], ['18', '失重星系'], ['19', '透明的記憶'], ['20', '萬象歸一']];
  /* 外觀版本 → 換過去時先接哪些；'' 是原版。沒列到的版本用原版的 */
  var T = { '': ['01', '02', '20'], literary: ['03', '05', '06', '17'], stage: ['04', '16', '20'], notebook: ['07', '15'], idol: ['02', '15', '18'], street: ['13', '14'], park: ['10', '11', '08'], void: ['09', '12', '19'], track: ['14', '18', '13'] };
  var get = function (k, s) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } };
  var put = function (k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} };
  var el = null, on = get(KEY) === '1', ready = false, fadeT = 0, backT = 0, wait = false, media = [], bufs = [], fail = false, cur = '', bad = 0;
  var vol = function () { var v = parseFloat(get(VK)); return v >= 0 && v <= 1 ? v : .5; };
  var canVol = (function () { var c = null; return function () { if (c === null) { try { var a = document.createElement('audio'); a.volume = .4; c = Math.abs(a.volume - .4) < .01; } catch (e) { c = false; } } return c; }; })();
  var tell = function () { try { window.dispatchEvent(new CustomEvent('sekai-bgm')); } catch (e) {} };

  /* ---- 有沒有別的聲音 ---- */
  function busy() {
    media = media.filter(function (m) { return !m.paused && !m.ended; });
    bufs = bufs.filter(function (b) { return b.on; });
    var x = false; try { x = !!(window.__bgmBusy && window.__bgmBusy()); } catch (e) {}
    return x || !!window.__bgmHold || media.length > 0 || bufs.length > 0;   // __bgmHold：睡眠定時器剛把播放器停下來（js/musicx.js），不要接回來
  }
  function other(m) {
    if (m === el || m.muted) return;   // 靜音的背景影片不算；播到一半才靜音的（音效的分身機制）仍然算
    window.__bgmHold = 0;   // 別的聲音又出聲＝使用者又開始聽了，之後停下來照常接回來
    if (media.indexOf(m) >= 0) return;
    media.push(m); quiet();
    if (!m.__bgmL) { m.__bgmL = 1; ['pause', 'ended', 'emptied', 'error'].forEach(function (k) { m.addEventListener(k, back); }); }
  }
  function patch(w) {
    if (w.__bgmP) return; w.__bgmP = 1;
    var P = w.HTMLMediaElement.prototype, play = P.play;
    P.play = function () { try { other(this); } catch (e) {} return play.apply(this, arguments); };
    w.document.addEventListener('play', function (e) { if (e.target && e.target.play) other(e.target); }, true);
    var B = w.AudioBufferSourceNode && w.AudioBufferSourceNode.prototype; if (!B) return;
    var start = B.start, stop = B.stop;
    B.start = function () {
      if (this.buffer && this.buffer.duration > 20 && !this.context.startRendering) { var s = this.__bgmB = { on: true }; window.__bgmHold = 0; bufs.push(s); this.addEventListener('ended', function () { s.on = false; back(); }); quiet(); }
      return start.apply(this, arguments);
    };
    B.stop = function (t) { var s = this.__bgmB; if (s && !(t > this.context.currentTime + 2)) { s.on = false; back(); } return stop.apply(this, arguments); };
  }

  /* ---- 選歌 ---- */
  function row(id) { for (var i = 0; i < L.length; i++) if (L[i][0] === id) return L[i]; return null; }
  function mode() { var m = get(MK); return row(m) ? m : 'theme'; }
  function skin() { var m = /(?:^|\s)skin-(?!sekai)(\w+)/.exec(document.documentElement.className); return m && T[m[1]] ? m[1] : ''; }
  /* bag＝這一輪還沒播的；空了才重新裝滿。記在 sessionStorage，換到獨立頁面時接著同一輪 */
  var bag = (get(BK, true) || '').split(',').filter(row), look = '';
  function rnd(a) { return a[Math.floor(Math.random() * a.length)]; }
  function pick(first) {
    var m = mode(); if (m !== 'theme') return m;
    if (!bag.length) bag = L.map(function (x) { return x[0]; });
    var a = (first ? T[skin()] : bag).filter(function (x) { return x !== cur; }), f = first ? a.filter(function (x) { return bag.indexOf(x) >= 0; }) : a;
    return rnd(f.length ? f : a.length ? a : bag);
  }
  function load(id) { var r = row(id); cur = id; bag = bag.filter(function (x) { return x !== id; }); put(BK, bag.join(), true); put(SK, id, true); el.src = DIR + 's' + id + '.mp3?v=1'; tell(); }
  function next(first) { if (!el) return; var was = !el.paused || el.ended; load(pick(first === true)); if (was || (on && !document.hidden)) go(); }
  function turn() {   // 換外觀，或在設定改選項。<html> 的 class 常常變，外觀真的不同才換歌
    var s = skin(), m = mode(), chg = s !== look; look = s; if (!el) return;
    if (m === 'theme' ? !chg || T[s].indexOf(cur) >= 0 : m === cur) return;
    var f = function () { next(true); }; if (el.paused) { load(pick(true)); if (on) go(); } else if (canVol()) fade(0, f); else f();
  }

  /* ---- 播放 ---- */
  function session(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} }   // ambient：不打斷使用者正在聽的其他 App，也聽靜音鍵的
  function make() {
    if (el) return; el = new Audio(); el.__sbOwn = true; el.preload = 'auto';
    var t = parseFloat(get(TK, true)), k = get(SK, true); look = skin(); if (!row(k) || (mode() !== 'theme' && mode() !== k)) { k = pick(true); t = 0; } load(k); if (t > 1) el.addEventListener('loadedmetadata', function () { if (t < el.duration - 5) el.currentTime = t; }, { once: true });
    el.addEventListener('ended', function () { next(); }); el.addEventListener('playing', function () { bad = 0; });
    el.addEventListener('error', function () { if (++bad < 3 && mode() === 'theme') return next(); fail = true; tell(); });
  }
  function fade(to, done) {
    clearInterval(fadeT); if (!canVol()) { if (done) done(); return; }
    var from = el.volume, n = 0; fadeT = setInterval(function () { n++; el.volume = Math.max(0, Math.min(1, from + (to - from) * n / 12)); if (n >= 12) { clearInterval(fadeT); if (done) done(); } }, 40);
  }
  function go() {
    clearTimeout(backT); if (!on || document.hidden || busy()) return;
    make(); if (!el.paused) { fade(vol()); return; }
    session('ambient'); if (canVol()) el.volume = 0;
    var p = el.play(); if (p && p.then) p.then(function () { wait = false; if (!on || document.hidden || busy()) quiet(true); else fade(vol()); tell(); }, function (e) { if (e && e.name === 'NotAllowedError') { wait = true; tell(); } });
  }
  function quiet(now) {   // 停下來，不改使用者的設定
    clearTimeout(backT); session('auto'); if (!el || el.paused) return;
    if (now || !canVol()) { clearInterval(fadeT); el.pause(); } else fade(0, function () { el.pause(); });
  }
  function back() { clearTimeout(backT); if (on) backT = setTimeout(go, 1500); }
  function tap() { if (on && wait) go(); }
  function scan() { if (!on) return; var f = document.querySelectorAll('iframe'); for (var i = 0; i < f.length; i++) { try { if (f[i].contentWindow.HTMLMediaElement) patch(f[i].contentWindow); } catch (e) {} } if (el && !el.paused && busy()) quiet(); }   // 同網域的小窗；別的網域讀不到，略過
  function init() {
    if (ready) return; ready = true; patch(window); setInterval(scan, 1500);
    ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (k) { addEventListener(k, tap, { capture: true, passive: true }); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) quiet(true); else back(); });
    addEventListener('pagehide', function () { if (el && el.currentTime > 1) put(TK, String(el.currentTime), true); if (el) el.pause(); });
    addEventListener('pageshow', function (e) { if (e.persisted) back(); });
    if (window.MutationObserver) new MutationObserver(turn).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    addEventListener('storage', function (e) { if (e.key === MK) { turn(); tell(); } if (e.key === KEY) { on = e.newValue === '1'; if (on) back(); else quiet(); tell(); } else if (e.key === VK && el && !el.paused && canVol()) el.volume = vol(); });
  }
  window.__bgm = {
    set: function (v) { on = !!v; put(KEY, on ? '1' : '0'); if (on) { window.__bgmHold = 0; if (fail) { fail = false; bad = 0; el = null; } init(); go(); } else quiet(); tell(); },   // 要在使用者的點擊裡呼叫
    mode: function (m) { if (m === 'theme') { try { localStorage.removeItem(MK); } catch (e) {} } else put(MK, m); turn(); tell(); },
    next: function () { next(); }, list: L,
    volume: function (v) { v = Math.max(0, Math.min(1, +v || 0)); put(VK, String(v)); if (el && !el.paused && canVol()) { clearInterval(fadeT); el.volume = v; } },
    state: function () { return { on: on, playing: !!el && !el.paused, wait: wait, fail: fail, busy: busy(), vol: vol(), canVol: canVol(), el: el, mode: mode(), id: cur, title: (row(cur) || [])[1] || '', many: mode() === 'theme' }; }
  };
  if (on) { init(); go(); }
})();
