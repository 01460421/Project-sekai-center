/* ---------- 看得到、而且顯示得比縮圖大的歌曲封面，自動換成高畫質原圖 ----------
   站上的封面大多用 thumbnail/music_jacket（256px），清單裡的小圖剛好；但詳情、練歌房、待機畫面、猜封面這類放大顯示的地方會糊。
   這支（js/gx.js 開站後才載）看每張封面在畫面上實際需要幾個像素（顯示寬 × 螢幕密度）：超過 256 的就換成
   music/jacket/<名稱>/<名稱>.webp（740px，約 100 KB）。先在背景載好才換，換不成功（404）就記下來不再試；小圖示不動，省流量。
   <img> 跟用 background-image 畫的封面都處理。React 之後改了網址（換歌）會再被看到、再換一次。 */
const THUMB = /^(.*)\/thumbnail\/music_jacket\/(jacket_s_\d+)\.(?:webp|png)(\?.*)?$/;
const NEED = 256 * 1.15;   // 需要的實際像素超過縮圖 15% 才換
const ok = new Map(), bad = new Set();   // 原圖網址 → 已載好；載不到的
let t = 0, mo = null;

const hiOf = src => { const m = THUMB.exec(src || ''); return m ? m[1] + '/music/jacket/' + m[2] + '/' + m[2] + '.webp' : ''; };
function load(hi) {
  if (ok.has(hi)) return ok.get(hi);
  const p = new Promise((res, rej) => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = () => res(hi); im.onerror = () => { bad.add(hi); ok.delete(hi); rej(); }; im.src = hi; });
  ok.set(hi, p); p.catch(() => {});
  return p;
}
const big = el => {
  const r = el.getBoundingClientRect();
  if (!r.width || r.bottom < -200 || r.top > innerHeight + 400) return false;   // 看不到的先不換
  return Math.max(r.width, r.height) * (devicePixelRatio || 1) > NEED;
};
function scan() {
  t = 0;
  if (document.documentElement.classList.contains('cs-gaming')) return;   // 譜面模擬器全螢幕／遊玩中（html.cs-gaming）網站介面都藏起來了：先不掃，離開時 DOM 變動會再叫一次
  document.querySelectorAll('img[src*="/thumbnail/music_jacket/"]').forEach(im => {
    const src = im.getAttribute('src'), hi = hiOf(src);
    if (!hi || bad.has(hi)) return;
    /* 有 IntersectionObserver：交給它通知「進到畫面附近」，不再每張都量位置（選歌視窗 700 多張封面，逐張量會強迫排版好幾秒） */
    if (io) { if (seen.get(im) !== src) { seen.set(im, src); io.unobserve(im); io.observe(im); } return; }
    if (!big(im)) return;
    swap(im, src, hi);
  });
  document.querySelectorAll('[style*="/thumbnail/music_jacket/"]').forEach(el => {
    const bg = el.style.backgroundImage || '', m = /url\(["']?([^"')]+)["']?\)/.exec(bg); if (!m) return;
    const hi = hiOf(m[1]); if (!hi || bad.has(hi) || !big(el)) return;
    load(hi).then(() => { if (el.style.backgroundImage === bg) el.style.backgroundImage = bg.replace(m[1], hi); }, () => {});
  });
  if (mo) mo.takeRecords();
}
const soon = () => { if (!t) t = setTimeout(scan, 250); };
function swap(im, src, hi) { load(hi).then(() => { if (im.getAttribute('src') === src) { im.srcset = ''; im.src = hi; } }, () => {}); }
const seen = new WeakMap();
const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(es => es.forEach(e => {
  if (!e.isIntersecting) return;
  const im = e.target, src = im.getAttribute('src'), hi = hiOf(src), r = e.boundingClientRect;
  if (!hi || bad.has(hi) || !r.width || Math.max(r.width, r.height) * (devicePixelRatio || 1) <= NEED) return;
  swap(im, src, hi);
}), { rootMargin: '400px 0px' }) : null;

export function mount() {
  if (mo) return;
  mo = new MutationObserver(soon);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'style', 'class'] });
  addEventListener('resize', soon);
  addEventListener('scroll', soon, { passive: true });
  soon();
}
