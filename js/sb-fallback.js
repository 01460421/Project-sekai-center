/* 素材庫備援：storage.sekai.best 掛掉時，圖片與資料自動改從鏡像 asset3.pjsekai.moe 抓（同一套路徑）。
   2026-12 sekai.best 整站連線被切斷，全站卡面、角色、活動圖一起破圖；鏡像路徑跟 sekai-jp-assets 一樣，只是網域不同。
   ・sekai.best 正常時什麼都不做；某張圖載不到才換那一張去鏡像重抓；鏡像也沒有就把那張藏起來（不顯示破圖圖示）
   ・確認 sekai.best 真的連不上（探測請求失敗，或同一頁連續 3 張失敗）→ 之後新出現的圖直接改走鏡像，
     不再先撞一次 sekai.best；記在 sessionStorage 10 分鐘
   ・fetch() 抓 sekai.best 的 JSON／劇本也一樣：失敗就改抓鏡像（鏡像有開 CORS）
   ・台服素材（sekai-tc-assets）也對到鏡像的同一個路徑：歌曲封面、卡面兩服是同一張圖；台服獨有的圖鏡像沒有就藏起來
   ・角色 Q 版小頭像鏡像沒有：改用本站 img/gx/sd_<角色>.webp */
(function () {
  var HOST = 'https://storage.sekai.best/';
  var FROMS = [HOST + 'sekai-jp-assets/', HOST + 'sekai-tc-assets/'];
  var TO = 'https://asset3.pjsekai.moe/';
  // 第二層鏡像（Moesekai 的素材站）：第一個鏡像沒有的新素材（例如剛上的服裝縮圖）它常常已經有；台服素材對台服目錄
  var TO2 = ['https://storage.pjsk.moe/sekai-jp-assets/', 'https://storage.pjsk.moe/sekai-tw-assets/'];
  var SEL = 'img[src^="' + HOST + '"],source[src^="' + HOST + '"],audio[src^="' + HOST + '"]';
  var KEY = 'sb-down-at', TTL = 10 * 60 * 1000;
  var fails = 0, probing = false, probeAt = 0;

  function down() {
    try { return Date.now() - Number(sessionStorage.getItem(KEY) || 0) < TTL; } catch (e) { return fails >= 3; }
  }
  function markDown() {
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) {}
  }
  // 角色 Q 版小頭像（character_sd_l/chr_sp_1～26）兩個鏡像都沒有，但站上 img/gx/ 存了同一批圖：直接換成本站的，
  // 不再藏起來（以前收集室、卡片圖鑑的角色篩選鈕在 sekai.best 連不上時，頭像位置會空一大塊）
  var SD = /\/character\/character_sd_l\/chr_sp_(\d+)\.webp(?:[?#].*)?$/;
  function alt(u) {
    if (typeof u !== 'string') return '';
    var sd = SD.exec(u);
    if (sd && +sd[1] >= 1 && +sd[1] <= 26 && (u.indexOf(FROMS[0]) === 0 || u.indexOf(FROMS[1]) === 0)) return '/img/gx/sd_' + sd[1] + '.webp';
    for (var i = 0; i < FROMS.length; i++) if (u.indexOf(FROMS[i]) === 0) return TO + u.slice(FROMS[i].length);
    return '';
  }
  // 第一個鏡像也失敗時的下一個候選：照原網址是日服還是台服素材，換到第二層鏡像同一個路徑
  function alt2(orig) {
    if (typeof orig !== 'string') return '';
    for (var i = 0; i < FROMS.length; i++) if (orig.indexOf(FROMS[i]) === 0) return TO2[i] + orig.slice(FROMS[i].length);
    return '';
  }

  // 探測：no-cors 抓一個小檔；連線被切斷／被擋會 reject，404 之類的回應不算（那只是那張圖不存在）
  function probe() {
    if (probing || down() || !window.fetch) return;
    probing = true;
    // 探測自己也要有逾時：連上了卻不回資料時以前永遠不結束，probing 一直是 true，之後就再也不探測了（10 秒沒回應算掛了）
    var c = typeof AbortController === 'function' ? new AbortController() : null;
    var t = setTimeout(function () { try { c && c.abort(); } catch (e) {} }, 10000);
    _fetch(FROMS[0] + 'thumbnail/material/material1.webp', c ? { mode: 'no-cors', cache: 'no-store', signal: c.signal } : { mode: 'no-cors', cache: 'no-store' })
      .then(function () { clearTimeout(t); probing = false; }, function () { clearTimeout(t); probing = false; markDown(); rewriteAll(); });
  }

  // 音檔（歌曲、原聲帶）第一個鏡像沒有，只有第二層鏡像有：音檔直接換到第二層
  function isMedia(el, u) { return (el && /^(AUDIO|VIDEO)$/.test(el.tagName || '')) || /\.(mp3|m4a|ogg|wav)(?:[?#]|$)/.test(u || ''); }
  function swap(el) {
    if (!el || el.__sbOwn) return false;   // 站內播放器自己管音檔的備援（js/app.js _recover），這裡不插手
    var src = el.getAttribute('src') || '';
    var a = isMedia(el, src) ? alt2(src) : alt(src);
    // 只要網址還是 sekai.best 就換（畫面重繪、輪播把網址設回去也照換）；換過去的鏡像網址不會再進來，不會打轉
    if (!a) return false;
    el.setAttribute('data-sb-fb', src);
    el.classList && el.classList.remove('sb-miss');
    el.setAttribute('src', a);
    if ((el.tagName === 'AUDIO' || el.tagName === 'VIDEO') && el.load) { try { el.load(); } catch (e) {} }
    return true;
  }
  function rewriteAll() {
    var els = document.querySelectorAll(SEL);
    for (var i = 0; i < els.length; i++) swap(els[i]);
  }

  // 載入失敗（error 不會冒泡，要在捕獲階段接）
  // 鏡像也沒有的圖（例如 Q 版小頭像 character_sd_l）：藏起來，不要顯示破圖圖示
  try {
    var st = document.createElement('style');
    st.textContent = 'img.sb-miss{visibility:hidden}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) {}

  // 全站統一的「圖片載不到」佔位圖（同一張 SVG：淡灰底＋斷掉的圖片圖示；js/app.js 的 MAT_PH 是同一張）：
  // 三個來源都沒有的圖、js/app.js onImgErr 收尾、推角頁等各處都呼叫 window.__imgPh(img)。
  // 太小的圖示（寬 < 28px，例如屬性、團徽小圖示）放佔位圖反而像雜訊：照舊藏起來（保留位置）
  var PH = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%238b93ac' fill-opacity='.16'/%3E%3Cg transform='translate(20 20)' fill='none' stroke='%238b93ac' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Ccircle cx='9' cy='10' r='1.8'/%3E%3Cpath d='M21 16l-5-5-9 9M3 3l18 18'/%3E%3C/g%3E%3C/svg%3E";
  function ph(t) {
    if (!t || t.tagName !== 'IMG') return;
    var w = t.clientWidth || t.width || 0;
    if (w && w < 28) { t.classList.add('sb-miss'); return; }
    t.classList.remove('sb-miss'); t.classList.add('img-ph');
    t.removeAttribute('srcset'); t.style.opacity = ''; t.style.visibility = '';
    if (t.getAttribute('src') !== PH) t.setAttribute('src', PH);
  }
  window.__PH = PH; window.__imgPh = ph;
  try { st.textContent += 'img.img-ph{object-fit:contain!important;object-position:center!important;filter:none!important}'; } catch (e) {}
  /* 日服桶與兩層鏡像都沒有：換另一個伺服器的桶從頭再試一次（台服獨佔曲封面只在台服桶，例：798～801 華立聯動曲），兩邊都沒有才放佔位圖 */
  function other(t) {
    if (!t || t.tagName !== 'IMG' || t.getAttribute('data-sb-x')) return false;
    var o = t.getAttribute('data-sb-fb') || '';
    var n = o.indexOf(FROMS[0]) === 0 ? FROMS[1] + o.slice(FROMS[0].length) : o.indexOf(FROMS[1]) === 0 ? FROMS[0] + o.slice(FROMS[1].length) : '';
    if (!n) return false;
    t.setAttribute('data-sb-x', '1'); t.removeAttribute('data-sb-fb'); t.classList.remove('sb-miss');
    t.setAttribute('src', down() ? (alt(n) || n) : n);
    if (down()) t.setAttribute('data-sb-fb', n);
    return true;
  }
  function miss(t) { if (other(t)) return; ph(t); }
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || !t.tagName || !/^(IMG|SOURCE|AUDIO|VIDEO)$/.test(t.tagName) || t.__sbOwn) return;
    var s0 = t.getAttribute('src') || '';
    if (t.tagName === 'IMG' && s0.indexOf(TO) === 0 && t.getAttribute('data-sb-fb')) {
      var a2 = alt2(t.getAttribute('data-sb-fb'));
      if (a2) { t.setAttribute('src', a2); return; }
      miss(t);
      return;
    }
    if (t.tagName === 'IMG' && t.getAttribute('data-sb-fb') && (s0.indexOf(TO2[0]) === 0 || s0.indexOf(TO2[1]) === 0)) {
      miss(t);   // 兩層鏡像都沒有：換統一佔位圖
      return;
    }
    if (!alt(s0)) return;
    fails++;
    if (fails >= 3) markDown(); else probe();
    swap(t);
  }, true);

  // 已經確認掛了：新加進畫面、或 src 被換成 sekai.best 的元素，直接改走鏡像
  if (window.MutationObserver) {
    new MutationObserver(function (list) {
      if (!down()) return;
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'attributes') { swap(m.target); continue; }
        for (var j = 0; j < m.addedNodes.length; j++) {
          var n = m.addedNodes[j];
          if (n.nodeType !== 1) continue;
          if (/^(IMG|SOURCE|AUDIO)$/.test(n.tagName)) swap(n);
          if (n.querySelectorAll) {
            var sub = n.querySelectorAll(SEL);
            for (var k = 0; k < sub.length; k++) swap(sub[k]);
          }
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }

  // fetch：sekai.best 失敗（連不上或非 2xx）就改抓鏡像；已確認掛了就直接抓鏡像
  var _fetch = window.fetch ? window.fetch.bind(window) : null;
  if (_fetch) {
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      var a = alt(u);
      // 3D 模型（live_pv/model/…/model.fbx）只有 sekai.best 有，兩個鏡像都沒有：一律抓原站，不轉（3D 試衣間）
      if (!a || /\/live_pv\/model\/.+\.fbx(?:[?#]|$)/.test(u) || (init && init.method && String(init.method).toUpperCase() !== 'GET')) return _fetch(input, init);
      var b = alt2(u), media = isMedia(null, u);
      var mirror = function (orig) {   // 鏡像一 → 鏡像二；都不行就回原本的結果／錯誤
        // 音檔只有第二層鏡像有（同 swap()）：跳過第一個鏡像，不然 sekai.best 掛掉時每抓一首歌都先白打一次一定失敗的請求
        if (media && b) return _fetch(b, init).then(function (r2) { return r2.ok ? r2 : (orig || r2); }, function (e2) { if (orig) return orig; throw e2; });
        return _fetch(a, init).then(function (r1) {
          if (r1.ok) return r1;
          return b ? _fetch(b, init).then(function (r2) { return r2.ok ? r2 : (orig || r1); }, function () { return orig || r1; }) : (orig || r1);
        }, function (e1) {
          if (!b) throw e1;
          return _fetch(b, init).then(function (r2) { if (r2.ok || orig) return r2.ok ? r2 : orig; throw e1; });
        });
      };
      if (down()) return mirror(null);
      return _fetch(input, init).then(function (r) {
        if (r.ok || r.type === 'opaque') return r;
        return mirror(r).catch(function () { return r; });
      }, function (err) {
        // 呼叫端自己中止的請求（換頁、換歌）不是 sekai.best 掛了：以前照樣記成「掛了」，之後 10 分鐘全站都改走鏡像。
        // 逾時（TimeoutError）照舊算掛了；其他中止改成探測一次再決定（30 秒內最多探一次）。訊號已中止時抓鏡像也只會立刻失敗，直接丟回原本的錯誤
        if (init && init.signal && init.signal.aborted) {
          if (err && err.name === 'TimeoutError') markDown();
          else if (Date.now() - probeAt > 30000) { probeAt = Date.now(); probe(); }
          throw err;
        }
        markDown();
        return mirror(null).catch(function () { throw err; });
      });
    };
  }

  // new Audio(網址) 這種不在畫面上的元素收不到上面的 error：包一層，掛了就直接給鏡像網址
  var _Audio = window.Audio;
  if (_Audio) {
    var A = function (src) {
      var el = arguments.length ? new _Audio(down() && alt2(src) ? alt2(src) : src) : new _Audio();
      el.addEventListener('error', function () { if (!el.__sbOwn && el.error && el.error.code !== 1 && alt2(el.getAttribute('src') || '')) { fails++; probe(); swap(el); } });
      return el;
    };
    A.prototype = _Audio.prototype;
    window.Audio = A;
  }
  /* 本站自存的完整版音源（audio/music/long/<名>/<名>.mp3）：兩個素材站都沒有音檔的歌，由站長補上。
     路徑跟素材站的 music/long 一樣；播放器、練歌房、星圖、聲紋、選歌頁都先查這裡，有就直接用本站的檔。 */
  var LOCAL_AUDIO = {
    vs_0241_01: 1, se_0241_01: 1,   // アサガオの散る頃に：バーチャル・シンガー ver.／セカイ ver.
    vs_0290_01: 1, se_0290_01: 1    // どんな結末がお望みだい？：バーチャル・シンガー ver.／セカイ ver.
  };
  function localAudio(abn) {
    return abn && LOCAL_AUDIO.hasOwnProperty(abn) ? location.origin + '/audio/music/long/' + abn + '/' + abn + '.mp3' : '';
  }
  // 給站內播放器用：sekai.best 是否已判定掛了、標記掛了、音檔在鏡像的網址、本站自存的音檔網址
  window.sbFallback = { down: down, markDown: markDown, media: alt2, localAudio: localAudio };
})();
