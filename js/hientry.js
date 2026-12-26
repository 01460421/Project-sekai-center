/* 本站 → PRO SEK"AI"（hi.html，網址 /prosekai；以下簡稱 hi）的進場與返回，以及播放器的交接。只有看得到入口的人（目前是管理員，見 js/app.js 的 hiOn）才載，一般訪客不會下載這支。
   - 進場：支援跨頁 View Transitions 的瀏覽器，按下的那個入口跟 hi.html 的輸入框同名（hi-box），會放大延伸成輸入框；
     不支援的淡出約 0.2 秒，換頁照常進行，不等動畫。減少動態時直接切換。
   - 返回：hi 的「回資源中心」是退回上一筆歷史（js/hi.js），原頁多半還在瀏覽器的返回快取，捲動位置原封不動；
     被收掉而重新載入時由 js/app.js 的 _snapRestore 捲回原位。app.html 開頭看到 hi-from 會先宣告轉場，返回才接得上。
   @view-transition 只在進出 hi 時才放進頁面：一直掛著的話，本站其他整頁換頁（切換伺服器）也會變成淡入淡出。 */
const CSS = '@view-transition{navigation:auto}'
  + '::view-transition-group(hi-box){animation-duration:.36s;animation-timing-function:cubic-bezier(.2,.8,.2,1);box-sizing:border-box;border:1px solid var(--line-strong);border-radius:20px;background:var(--navy-0);overflow:hidden;overflow:clip}'   // 外框由這層畫，跟 hi.html 那邊一樣
  + '::view-transition-old(hi-box),::view-transition-new(hi-box){height:100%;width:100%;object-fit:none;object-position:-1px -1px;animation-duration:.2s}'
  + '::view-transition-old(root),::view-transition-new(root){animation-duration:.3s}'
  + 'html.hi-out body{opacity:0;transition:opacity .2s ease-out}';
const HOT = ['/js/hi.js?v=c87e3838c2', '/js/himd.js?v=3224eaa99a', '/js/hichar.js?v=e6ca4041f8', '/css/hichar.css?v=fe9b536dca'];
let named = null, on = false;

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function leave(el) {
  try { sessionStorage.setItem('hi-from', '1'); localStorage.setItem('hi-ok', '1'); } catch (e) {}   // hi-ok：看得到入口就是能用，hi.html 不必等確認身分才畫輸入框，第一次進場也接得上
  if (still()) return;
  let s = document.getElementById('hi-vt'); if (!s) { s = document.createElement('style'); s.id = 'hi-vt'; document.head.appendChild(s); }
  s.textContent = CSS;
  if (!('onpagereveal' in window)) { document.documentElement.classList.add('hi-out'); setTimeout(back, 8000); }   // 換頁被取消（按了停止）也不會一直是空白
  else if (el) { named = el; el.style.viewTransitionName = 'hi-box'; }
}
/* 從返回快取回來：反向轉場播完再把名字與樣式拿掉 */
function back() {
  document.documentElement.classList.remove('hi-out');
  setTimeout(() => {
    if (named) { named.style.viewTransitionName = ''; named = null; }
    const s = document.getElementById('hi-vt'); if (s) s.remove();
    try { sessionStorage.removeItem('hi-from'); } catch (e) {}
  }, 700);
}
/* ⌘K 搜尋選到 hi 時用（沒有按鈕可以放大） */
export function open(url) { leave(null); location.href = url; }
export function mount(url, app) {
  if (on) return; on = true;
  import('/js/himusicback.js?v=cd5404c058').then(m => m.mount(app)).catch(() => {});   // 在聊天頁播的完整版，回來接著播
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[data-hi]');
    if (a && !e.defaultPrevented && !e.button && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) leave(a);
  });
  addEventListener('pageshow', e => { if (e.persisted) back(); });
  [url].concat(HOT).forEach(u => { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = u; document.head.appendChild(l); });   // 先抓好 hi 的頁面與程式，進場時不會等
}
