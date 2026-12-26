/* ---------- 稀有度圖示：全站共用的一支 ----------
   遊戲裡的稀有度圖：一般是金色星星、★3／★4 特訓後是彩虹星星、生日卡是蝴蝶結（img/gx/rar_*.webp，72×70）。
   · window.SekaiRar.html(r, o)：HTML 字串（js/core.js、推角、帳號分析、plan.html…）
   · window.SekaiRar.el(r, o)：React 元素（js/nameic.js 補進模板用的欄位）
   · window.SekaiRar.mix(文字, o)：把「角色 · ★4 · 說明」裡的稀有度換成圖，其餘文字照舊；沒有稀有度回 null
   · window.SekaiRar.load()＋draw()：畫在 canvas 上（分享圖）
   r：1～4＝幾星、9＝生日卡，也認 'rarity_4'、'★4'、'生日'。
   o.all：幾星就放幾顆（卡片縮圖的角標，照遊戲）；不給就是一顆星＋數字，窄的標籤與篩選鈕不會被撐寬。
   o.t：特訓後（只有 ★3／★4 有彩虹星）；旁邊有卡圖時用 shown(卡圖網址) 判斷，星星跟畫面上那張圖的狀態一致。o.w：生日卡的圖後面再寫「生日」兩字（篩選鈕要看得出是什麼）；給字串就寫那個字串（canvas 用的譯文）。
   掛在 window、不用 export：index.html 與 plan.html 用一般的 <script> 載，其他模組用 import '/js/rar.js?v=…' 載，同一個檔兩邊都能用。
   外層用自訂標籤 <rar-s>：站上很多「.xxx span」「.xxx i」的樣式（變成一行一個、縮小、省略號），用 span 會被套到。 */
(function () {
  if (window.SekaiRar) return;
  var DIR = '/img/gx/rar_', W = 72, H = 70;
  var src = function (r, t) { return DIR + (r === 9 ? 'bday' : t && (r === 3 || r === 4) ? 'star_t' : 'star') + '.webp'; };
  var num = function (r) {
    if (typeof r === 'number') return r === 9 || (r >= 1 && r <= 4) ? r : 0;
    var s = String(r == null ? '' : r), m = /^(?:★|rarity_)?([1-4])$/.exec(s);
    return m ? +m[1] : /^(?:9|生日卡?|rarity_birthday)$/.test(s) ? 9 : 0;
  };
  /* 那張卡圖是不是特訓後的卡面（檔名就寫在網址裡） */
  var shown = function (u) { return /after_training/.test(u || ''); };
  var label = function (r) { return r === 9 ? '生日卡' : '★' + r; };

  /* 圖載不到（離線、被擋）：換成內嵌的向量圖，顆數與形狀都還在。error 不會冒泡，用捕獲接 */
  var svg = function (d, f, s) { return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 23'%3E%3Cpath d='" + d + "' fill='%23" + f + "' stroke='%23" + s + "' stroke-width='1.8' stroke-linejoin='round'/%3E%3C/svg%3E"; };
  var STAR = 'M12 1.8l3.1 6.4 7 1-5.1 4.9 1.2 7L12 17.8l-6.2 3.3 1.2-7L1.9 9.2l7-1z';
  var FB = { star: svg(STAR, 'ffd23f', 'b8860b'), star_t: svg(STAR, 'e3b7f5', '8a6cc0'), bday: svg('M12 9L2 3v11l6-1-3 8 7-7 7 7-3-8 6 1V3z', 'd3b3f0', '7a5fb0') };
  var fallback = function (im) { var m = /\/gx\/rar_(\w+)\.webp/.exec(im.getAttribute('src') || ''); if (m && FB[m[1]]) im.src = FB[m[1]]; return !!m; };
  document.addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'IMG') fallback(t); }, true);

  var parts = function (r, o) { return { n: r !== 9 && o && o.all ? r : 1, s: src(r, o && o.t), tx: r === 9 ? (o && o.w ? (typeof o.w === 'string' ? o.w : '生日') : '') : o && o.all ? '' : String(r) }; };
  function html(v, o) {
    var r = num(v); if (!r) return '';
    var p = parts(r, o), L = label(r), im = '<img class="rar-i" src="' + p.s + '" alt="" width="16" height="16" decoding="async">';
    return '<rar-s' + (p.tx ? '' : ' class="a"') + ' role="img" aria-label="' + L + '" title="' + L + '">' + new Array(p.n + 1).join(im) + p.tx + '</rar-s>';
  }
  function el(v, o, key) {
    var r = num(v), h = window.React && window.React.createElement; if (!r || !h) return null;
    var p = parts(r, o), L = label(r), a = ['rar-s', { key: key, 'class': p.tx ? undefined : 'a', role: 'img', 'aria-label': L, title: L }];
    for (var i = 0; i < p.n; i++) a.push(h('img', { key: i, className: 'rar-i', src: p.s, alt: '', width: 16, height: 16, decoding: 'async' }));
    if (p.tx) a.push(p.tx);
    return h.apply(null, a);
  }
  /* 只認自成一段的稀有度（開頭，或前後是「·」「・」）：句子裡的「★4 機率」「生日池」不動 */
  var RE = /^([\s\S]*?(?:[·・]\s*)|\s*)(★[1-4]|生日卡?)(?=$|\s*[·・])([\s\S]*)$/;
  function mix(s, o) {
    var m = typeof s === 'string' && /[★生]/.test(s) ? RE.exec(s) : null, e = m && el(m[2], o, 'r');
    return e ? window.React.createElement(window.React.Fragment, null, m[1], e, m[3]) : null;
  }

  /* canvas：先 load() 再 draw()。載不到就用上面的向量圖，兩者都不行才寫字 */
  var IM = {}, job = null;
  function load() {
    return job || (job = Promise.all(['star', 'star_t', 'bday'].map(function (k) {
      return new Promise(function (ok) {
        var im = new Image(), tm = 0, bad = function () { clearTimeout(tm); if (im._fb) return ok(); im._fb = 1; im.src = FB[k]; };
        im.onload = function () { clearTimeout(tm); IM[k] = im; ok(); }; im.onerror = bad;
        tm = setTimeout(bad, 8000); im.src = DIR + k + '.webp';
      });
    })));
  }
  /* 在 (x, 垂直中心 cy) 畫高 h 的稀有度，回傳寬度。o.al＝'left'（預設）／'center'／'right'；o.max＝最寬，放不下就縮小；
     o.dry 只量寬度；不是 o.all 時數字用 ctx 目前的 font 與 fillStyle，寫在星星後面 */
  function draw(g, v, x, cy, h, o) {
    var r = num(v); if (!r) return 0;
    o = o || {};
    var p = parts(r, o), im = IM[r === 9 ? 'bday' : o.t && r > 2 ? 'star_t' : 'star'], w, st, tw, all;
    var fit = function () { w = h * W / H; st = w * .86; tw = p.tx ? g.measureText(p.tx).width + h * .12 : 0; all = w + st * (p.n - 1) + tw; };
    fit(); if (o.max && all > o.max) { h *= Math.max(.4, (o.max - tw) / (all - tw)); fit(); }
    if (o.dry) return all;
    var x0 = o.al === 'center' ? x - all / 2 : o.al === 'right' ? x - all : x;
    g.save(); g.textAlign = 'left'; g.textBaseline = 'middle';
    if (im) for (var i = 0; i < p.n; i++) g.drawImage(im, x0 + i * st, cy - h / 2, w, h);
    else g.fillText(r === 9 ? '生' : '★', x0, cy);
    if (!im && p.n > 1) g.fillText(String(r), x0 + st, cy);
    if (p.tx) g.fillText(p.tx, x0 + w + h * .12, cy + h * .04);
    g.restore();
    return all;
  }
  window.SekaiRar = { num: num, shown: shown, src: src, html: html, el: el, mix: mix, load: load, draw: draw };
})();
