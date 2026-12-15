/* 內嵌工具頁（豆森工作室 mystudio.html、存石規劃 plan.html、名片拼圖 namecard.html；帳號分析 2026/12 搬進主站，見 js/pg-profile.js）跟著主站的深淺色與顯示版本走。
   app 用同源 iframe 內嵌這四頁（?embed=1）：直接讀外層 <html> 算好的色票（顯示版本、配色風格、團體主題色、深淺色都已經套進去），
   抄到自己的 <html> 上（css/toolkit.css 只用這些名字），外層的 class 一變就再抄一次。
   以前只聽 postMessage({sekaiTheme})：帳號分析的 iframe 不在 app 的同步清單裡，外層切深色它還是淺色；文青版、セカイ版也完全不會跟。
   讀不到外層（被別的網站內嵌）時退回原本的作法：postMessage 與 storage 事件。
   在 <head> 裡同步載入（繪製前就套好，不會先閃一下米白）；獨立開（沒有 embed）時什麼都不做，深淺色由各頁自己的小 script 決定。 */
(function () {
  var R = document.documentElement;
  if (!R.classList.contains('embed') || window.parent === window) return;
  function pref(t) { return t === 'dark' || (t !== 'light' && !!window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  var P = null, W = window.parent;
  try { P = W.document.documentElement; W.getComputedStyle(P); } catch (e) { P = null; }
  if (!P) {
    var ap = function (t) { R.classList.toggle('dark', pref(t)); };
    try { ap(localStorage.getItem('sekai-theme') || localStorage.getItem('sekai-app-theme') || 'auto'); } catch (e) {}
    addEventListener('message', function (e) { var d = e && e.data; if (d && typeof d.sekaiTheme === 'string') ap(d.sekaiTheme); });
    addEventListener('storage', function (e) { if (e.key === 'sekai-theme') ap(e.newValue || 'auto'); });
    return;
  }
  // 顯示版本會覆寫的舊名字（css/skins.css、app.html 的 :root.skin-*）＋團體主題色／配色風格會換的強調色
  var VARS = ['--bg', '--bg-soft', '--card', '--card-2', '--ink', '--text', '--text-2', '--text-3', '--border', '--border-2',
    '--accent', '--accent-deep', '--accent-fill', '--cta', '--rainbow', '--ok', '--warn', '--bad',
    '--sh-xs', '--sh-sm', '--sh-md', '--sh-lg', '--font-num'];
  var fonts = {};
  function set(k, v) { if (v) R.style.setProperty(k, v); else R.style.removeProperty(k); }
  function sync() {
    var cs = W.getComputedStyle(P), pc = P.classList;
    var dark = String(cs.colorScheme || '').trim() === 'dark' || pc.contains('theme-dark') || (!pc.contains('theme-light') && P.hasAttribute('data-auto-theme') && pref('auto'));
    R.classList.toggle('dark', dark);
    VARS.forEach(function (k) { set(k, cs.getPropertyValue(k).trim()); });
    // 字型：內文跟外層 body，標題用版本的標題字（セカイ版 --sk-head、文青版的襯線）
    var lit = pc.contains('skin-literary'), body = W.document.body;
    set('--tk-sans', body ? W.getComputedStyle(body).fontFamily : '');
    set('--tk-head', cs.getPropertyValue('--sk-head').trim() || (lit ? cs.getPropertyValue('--lit-serif').trim() : ''));
    // 圓角：卡片跟外層包住 iframe 的那張卡；控制項跟版本（セカイ版 --sk-r-ctl；文青版直角）
    var skR = cs.getPropertyValue('--sk-r').trim(), skC = cs.getPropertyValue('--sk-r-ctl').trim(), fr = '';
    try { var fe = window.frameElement; if (fe) { var n = parseFloat(W.getComputedStyle(fe).borderTopLeftRadius); if (n >= 0) fr = n + 'px'; } } catch (e) {}
    set('--tk-r', skR || fr);
    set('--tk-r-ctl', skC || (lit ? fr : ''));
    set('--tk-r-in', skR || (lit ? fr : ''));
    // 版本的字型是外層選了才載的 Google Fonts，這頁也要載同一份才畫得出來
    try {
      W.document.querySelectorAll('link[id^="sc-fonts-"]').forEach(function (l) {
        if (fonts[l.href]) return; fonts[l.href] = 1;
        var x = document.createElement('link'); x.rel = 'stylesheet'; x.href = l.href; document.head.appendChild(x);
      });
    } catch (e) {}
  }
  var t1 = 0, t2 = 0;
  // 換版本時 css/skins.css 可能還在下載：class 先變、色票晚一點才到，所以稍後再抄兩次
  function later() { sync(); clearTimeout(t1); clearTimeout(t2); t1 = setTimeout(sync, 350); t2 = setTimeout(sync, 1500); }
  try { sync(); } catch (e) {}
  var mo = null;
  try { mo = new MutationObserver(later); mo.observe(P, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] }); } catch (e) {}
  // 換頁時 app 會拆掉 iframe：觀察的是外層的節點，要自己停掉，不然外層每換一次 class 都還會叫到這個已經關掉的頁面
  addEventListener('pagehide', function () { if (mo) mo.disconnect(); clearTimeout(t1); clearTimeout(t2); });
  try { if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', later); } catch (e) {}
  addEventListener('message', function (e) { var d = e && e.data; if (d && (typeof d.sekaiTheme === 'string' || d.sekaiSkin !== undefined)) later(); });
  addEventListener('load', later);
})();
