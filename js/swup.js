/* ---------- 有新版本：提示「點一下重新整理」（js/gx.js 開站後載） ----------
   sw.js 開頭記著主程式的戳記（tools/stamp-assets.py 每次建置都會改寫），所以只要主程式、樣式或模板換了，sw.js 就跟著變：
   瀏覽器檢查 sw.js 時發現不同 → 裝新的 → 新的 skipWaiting＋clients.claim 接手 → 這一頁收到 controllerchange。
   這時畫面上跑的還是舊程式（新的模板、資料格式可能對不上），所以在底部浮出一條「有新版本，點一下重新整理」：
   · 第一次裝 SW（以前沒有 controller）也會 controllerchange，那次不算新版本，不提示
   · 開著很久的分頁：每小時、以及從背景切回來（離上次檢查超過 15 分鐘）時主動問一次 sw.js 有沒有更新
   · 按「重新整理」就 location.reload()；按 × 這次不再提示（下次開站自然是新版）
   · 自動化瀏覽器（navigator.webdriver）不檢查，測試不會被打斷 */
const ls = k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
let APP = null, shown = false;
const tr = s => { try { return APP && APP._introTr ? APP._introTr(s) : s; } catch (e) { return s; } };
const CSS = `
.swup{position:fixed;left:50%;bottom:calc(var(--ov-bottom,0px) + 16px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:95;display:flex;align-items:center;gap:4px;
  max-width:calc(100vw - 24px);padding:4px 4px 4px 6px;border-radius:999px;background:var(--ink);color:var(--card);box-shadow:var(--sh-lg,0 12px 30px -10px rgba(0,0,0,.45));
  font-size:13.5px;font-weight:700;animation:swupIn .35s cubic-bezier(.34,1.4,.5,1)}
.swup button{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border:0;border-radius:999px;background:none;color:inherit;font:inherit;cursor:pointer}
.swup .go:hover,.swup .go:focus-visible{background:color-mix(in oklab,var(--card) 16%,transparent)}
.swup .go svg{width:18px;height:18px;flex:none}
.swup .x{width:40px;padding:0;justify-content:center;opacity:.75}.swup .x:hover{opacity:1}
.swup .x svg{width:14px;height:14px}
@keyframes swupIn{from{opacity:0;transform:translate(-50%,12px)}}
@media (prefers-reduced-motion:reduce){.swup{animation:none}}
@media print{.swup{display:none}}
`;
function show() {
  if (shown || ls('sekai-swup-x')) return;
  shown = true;
  if (!document.getElementById('swup-css')) { const st = document.createElement('style'); st.id = 'swup-css'; st.textContent = CSS; document.head.appendChild(st); }
  const el = document.createElement('div');
  el.className = 'swup'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.innerHTML = '<button type="button" class="go"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/></svg><span></span></button>'
    + '<button type="button" class="x"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  el.querySelector('.go span').textContent = tr('有新版本，點一下重新整理');
  el.querySelector('.x').setAttribute('aria-label', tr('先不要'));
  el.querySelector('.go').addEventListener('click', () => { try { location.reload(); } catch (e) {} });
  el.querySelector('.x').addEventListener('click', () => { try { sessionStorage.setItem('sekai-swup-x', '1'); } catch (e) {} el.remove(); });
  document.body.appendChild(el);
}
export function mount(app) {
  APP = app || null;
  const sw = navigator.serviceWorker;
  if (!sw || navigator.webdriver) return;
  let had = !!sw.controller;
  sw.addEventListener('controllerchange', () => { if (had) show(); had = true; });
  let last = Date.now();
  const check = () => { last = Date.now(); sw.getRegistration().then(r => r && r.update()).catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 15 * 60e3) check(); });
  setInterval(() => { if (!document.hidden) check(); }, 60 * 60e3);
}
/* 測試用：直接叫出提示條（tests/sw.mjs 檢查文字與按鈕） */
export const _show = show;
