/* ---------- 全站背景音樂（使用者自己打開才載這個檔與音檔；預設關） ----------
   設定在 localStorage：sekai-bgm＝'1' 開、sekai-bgm-v＝音量 0～1；播到第幾秒記在 sessionStorage，換到獨立頁面時接著播。
   · 其他聲音優先：播放器、練歌房、譜面模擬、劇情語音、PRO SEK“AI” 小窗的音樂一出聲就停，全部停了 1.5 秒後自己接回來。
     做法是包一層 play()（影音元素）與 AudioBufferSource.start()（20 秒以上的才算音樂，按鍵音效不算）。
   · 切到別的分頁、鎖定畫面就停，回來接著播；瀏覽器擋自動播放時，等使用者第一次點畫面。
   · 音檔只有 45 秒，頭尾已經淡入淡出，播完從頭接（loop）。
   · iPhone／iPad 的網頁不能調音量，所以音檔本身就混得比較小聲（約 -22 LUFS），音量滑桿只在能調的裝置顯示。 */
(function () {
  if (window.__bgm || window.top !== window) return;
  var KEY = 'sekai-bgm', VK = 'sekai-bgm-v', TK = 'sekai-bgm-t', SRC = '/audio/bgm/radiant-variations-2-45s.mp3?v=1';
  var get = function (k, s) { try { return (s ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } };
  var put = function (k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} };
  var el = null, on = get(KEY) === '1', ready = false, fadeT = 0, backT = 0, wait = false, media = [], bufs = [], fail = false;
  var vol = function () { var v = parseFloat(get(VK)); return v >= 0 && v <= 1 ? v : .5; };
  var canVol = (function () { var c = null; return function () { if (c === null) { try { var a = document.createElement('audio'); a.volume = .4; c = Math.abs(a.volume - .4) < .01; } catch (e) { c = false; } } return c; }; })();
  var tell = function () { try { window.dispatchEvent(new CustomEvent('sekai-bgm')); } catch (e) {} };

  /* ---- 有沒有別的聲音 ---- */
  function busy() {
    media = media.filter(function (m) { return !m.paused && !m.ended; });
    bufs = bufs.filter(function (b) { return b.on; });
    var x = false; try { x = !!(window.__bgmBusy && window.__bgmBusy()); } catch (e) {}
    return x || media.length > 0 || bufs.length > 0;
  }
  function other(m) {
    if (m === el || m.muted || media.indexOf(m) >= 0) return;   // 靜音的背景影片不算；播到一半才靜音的（音效的分身機制）仍然算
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
      if (this.buffer && this.buffer.duration > 20 && !this.context.startRendering) { var s = this.__bgmB = { on: true }; bufs.push(s); this.addEventListener('ended', function () { s.on = false; back(); }); quiet(); }
      return start.apply(this, arguments);
    };
    B.stop = function (t) { var s = this.__bgmB; if (s && !(t > this.context.currentTime + 2)) { s.on = false; back(); } return stop.apply(this, arguments); };
  }

  /* ---- 播放 ---- */
  function session(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} }   // ambient：不打斷使用者正在聽的其他 App，也聽靜音鍵的
  function make() {
    if (el) return; el = new Audio(); el.__sbOwn = true; el.loop = true; el.preload = 'auto'; el.src = SRC;
    var t = parseFloat(get(TK, true)); if (t > 1) el.addEventListener('loadedmetadata', function () { if (t < el.duration - 5) el.currentTime = t; }, { once: true });
    el.addEventListener('error', function () { fail = true; tell(); });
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
    addEventListener('storage', function (e) { if (e.key === KEY) { on = e.newValue === '1'; if (on) back(); else quiet(); tell(); } else if (e.key === VK && el && !el.paused && canVol()) el.volume = vol(); });
  }
  window.__bgm = {
    set: function (v) { on = !!v; put(KEY, on ? '1' : '0'); if (on) { if (fail) { fail = false; el = null; } init(); go(); } else quiet(); tell(); },   // 要在使用者的點擊裡呼叫
    volume: function (v) { v = Math.max(0, Math.min(1, +v || 0)); put(VK, String(v)); if (el && !el.paused && canVol()) { clearInterval(fadeT); el.volume = v; } },
    state: function () { return { on: on, playing: !!el && !el.paused, wait: wait, fail: fail, busy: busy(), vol: vol(), canVol: canVol(), el: el }; }
  };
  if (on) { init(); go(); }
})();
