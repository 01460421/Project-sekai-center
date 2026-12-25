/* ---------- 介面細節（js/gx.js 開站後載這支，主程式沒有預算） ----------
   第三輪 UI 審查挑出來、跟哪一頁的邏輯都無關的小毛病，集中在這裡，只加屬性、樣式與小提示，不動 React 管的狀態：
   · 計算中心的數字欄（綜合力、活動加成、技能倍率、S6 倍率、剩餘 Life）：加 min／max／step／inputmode，
     超出範圍或清空時在欄位下方講清楚（以前技能倍率打 9 會被悄悄夾成 2.88，打 99999999 也照算）
   · 設定頁的分類跳轉列：捲到哪一段，那一顆就標成選中（aria-current）
   · 不存在的網址（/tool/nonexistent）：以前直接落到首頁、什麼都沒說；現在跳一張「找不到這個頁面」小卡，附全站搜尋與回上一頁
   · 管理後台：不是管理員（含未登入）直接帶回「我的帳號」，分頁籤也就不會多出「管理後台」
   · 頁首左上的小圖示：素材圖載不到時換成站徽，載入前先墊站徽，不留一個空洞 */

let APP = null;
const root = document.documentElement;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const fill = (t, ...a) => tr(t).replace(/\{(\d)\}/g, (_, i) => a[i]);
const page = () => (APP && APP.state && APP.state.page) || '';
const LOGO = '/icons/icon.svg';

const CSS = `
.fg-note{display:block;margin-top:4px;font-size:12px;font-weight:700;line-height:1.5;color:var(--warn,#9a6400)}
.ux-404{position:fixed;left:50%;top:calc(var(--head-h,58px) + 10px);transform:translateX(-50%);z-index:70;width:min(440px,calc(100vw - 32px));box-sizing:border-box;
  padding:16px 18px;border:1px solid var(--border,#dee0e3);border-radius:var(--r-lg,16px);background:var(--card,#fff);color:var(--text,inherit);box-shadow:var(--sh-lg,0 12px 32px rgba(0,0,0,.18))}
.ux-404 b{display:block;font-size:16px;font-weight:800;color:var(--ink,inherit)}
.ux-404 p{margin:4px 0 0;font-size:13px;line-height:1.6;color:var(--text-2,inherit);overflow-wrap:anywhere}
.ux-404 code{font-family:var(--font-mono,monospace);font-size:12px}
.ux-404 div{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.ux-404 button{min-height:44px;padding:0 16px;border:1px solid var(--border,#dee0e3);border-radius:var(--r-pill);background:var(--card-2,transparent);color:var(--text,inherit);font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.ux-404 button.p{background:var(--cta,#076d76);border-color:transparent;color:#fff}
img[data-logo-mat]:not([data-ok]){background:url(${LOGO}) center/contain no-repeat}
@media print{.ux-404,.fg-note{display:none!important}}
`;

/* ---------- 計算中心的數字欄 ---------- */
// [最小, 最大, 間隔, 鍵盤]：綜合力目前頂標隊伍約 35～40 萬（留到 50 萬）；活動加成含 WL、角色加成也不會破千；
// 實效值以 % 填（203＝203%），上限 288%；每場間隔 0～600 秒。超出範圍主程式會夾回（js/app.js 的 onField，範圍要跟這裡一致），這裡講清楚夾成多少
const RULES = { power: [0, 500000, 1, 'numeric'], bonus: [0, 1000, 1, 'numeric'], skill: [0, 288, 1, 'decimal'], s6: [0, 288, 1, 'decimal'], life: [0, 1000, 1, 'numeric'], interval: [0, 600, 1, 'numeric'] };
function noteFor(inp) {
  const k = inp.dataset.k, r = RULES[k], raw = inp.value;
  if (raw === '') return k === 'power' ? tr('請填隊伍綜合力') : tr('空白會以 0 計算');
  const v = +raw;
  if (!isFinite(v)) return '';
  if (k === 'power' && v >= 0 && v < 10000) return tr('數值偏低，請確認位數');
  if (v > r[1] || v < r[0]) return fill('需介於 {0}～{1}，已以 {2} 計算', r[0].toLocaleString(), r[1].toLocaleString(), (v > r[1] ? r[1] : r[0]).toLocaleString());
  return '';
}
function showNote(inp) {
  const msg = noteFor(inp);
  let el = inp.nextElementSibling; if (!(el && el.classList.contains('fg-note'))) el = null;
  if (!msg) { if (el) el.remove(); inp.removeAttribute('aria-invalid'); return; }
  if (!el) { el = document.createElement('small'); el.className = 'fg-note'; el.setAttribute('role', 'status'); el.id = 'fg-' + inp.dataset.k; inp.insertAdjacentElement('afterend', el); }
  if (el.textContent !== msg) el.textContent = msg;
  inp.setAttribute('aria-describedby', el.id);
  inp.setAttribute('aria-invalid', /介於|上限|小於|超過|between|limit|exceed|less|範囲|以上/i.test(msg) ? 'true' : 'false');
}
function guardInputs() {
  if (page() !== 'calc') return;
  document.querySelectorAll('.sc-page input[type="number"][data-k]').forEach(inp => {
    const r = RULES[inp.dataset.k]; if (!r) return;
    if (inp.getAttribute('max') !== String(r[1])) { inp.min = r[0]; inp.max = r[1]; inp.step = r[2]; inp.inputMode = r[3]; }
    if (!inp._fg) { inp._fg = 1; inp.addEventListener('input', () => showNote(inp)); }
  });
}

/* ---------- 設定頁：分類跳轉列標出目前所在的區段 ---------- */
let tocRaf = 0;
function tocSync() {
  tocRaf = 0;
  if (page() !== 'settings') return;
  const bar = document.querySelector('.set-toc'); if (!bar) return;
  const btns = [...bar.querySelectorAll('button[data-id]')]; if (!btns.length) return;
  const line = bar.getBoundingClientRect().bottom + 24;
  let cur = btns[0];
  for (const b of btns) { const s = document.getElementById(b.dataset.id); if (s && s.getBoundingClientRect().top <= line) cur = b; }
  // 捲到底：最後一段可能太短、頂不到上緣，也算到了
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = btns[btns.length - 1];
  btns.forEach(b => { if (b === cur) { if (b.getAttribute('aria-current') !== 'true') b.setAttribute('aria-current', 'true'); } else if (b.hasAttribute('aria-current')) b.removeAttribute('aria-current'); });
}
const tocKick = () => { if (!tocRaf) tocRaf = requestAnimationFrame(tocSync); };

/* ---------- 不存在的網址 ---------- */
function notFound() {
  let p = '';
  try { const nav = performance.getEntriesByType('navigation')[0]; p = new URL(nav ? nav.name : location.href).pathname; } catch (e) { return; }
  p = p.replace(/\/+$/, '');
  if (!p || /\.[a-z0-9]+$/i.test(p) || typeof APP.pageOfPath !== 'function') return;   // 首頁、app.html?page=…、獨立頁
  const seg = p.split('/').filter(Boolean), got = APP.pageOfPath(p);
  if (got && (seg.length < 3 || (seg.length === 3 && got === seg[2]))) return;   // 認得的網址（空間首頁、家族、家族裡的頁、舊的 /songs）
  if (/^x_/.test(seg[seg.length - 1] || '')) return;   // 特別專案自己換頁
  const box = document.createElement('div');
  box.className = 'ux-404'; box.setAttribute('role', 'alert');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const back = document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1;
  box.innerHTML = '<b>' + esc(tr('找不到這個頁面')) + '</b><p>' + esc(tr('網址可能打錯了，或這一頁已經改名。')) + ' <code>' + esc(p) + '</code></p><p>' + esc(fill('已先帶你到「{0}」。', (APP.PAGES[page()] || [tr('首頁')])[0])) + '</p>'
    + '<div><button type="button" class="p" data-a="s">' + esc(tr('搜尋功能')) + '</button>' + (back ? '<button type="button" data-a="b">' + esc(tr('回上一頁')) + '</button>' : '') + '<button type="button" data-a="x">' + esc(tr('知道了')) + '</button></div>';
  box.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('button'); if (!a) return;
    box.remove();
    if (a.dataset.a === 's') { try { APP.openCmd(); } catch (er) {} }
    else if (a.dataset.a === 'b') history.back();
  });
  document.body.appendChild(box);
  setTimeout(() => { const f = box.querySelector('button'); if (f) try { f.focus({ preventScroll: true }); } catch (e) {} }, 50);
  addEventListener('keydown', function onEsc(e) { if (e.key === 'Escape') { box.remove(); removeEventListener('keydown', onEsc); } });
}

/* ---------- 管理後台：非管理員帶回我的帳號 ---------- */
function adminGuard() {
  if (page() !== 'admin') return;
  const s = APP.state;
  if (s.me === undefined || (s.me === null && s.meErr)) return;   // 還沒問過後端，或後端連不上（不確定是不是管理員）：先不動
  if (s.me && s.me.is_admin) return;
  try { APP.go('account'); APP._toast(tr('管理後台只有管理員能進入')); } catch (e) {}
}

/* ---------- 頁首小圖示 ---------- */
function logoFix(im) {
  if (!im || !im.matches || !im.matches('img[data-logo-mat]')) return;
  if (im.complete && im.naturalWidth) { im.setAttribute('data-ok', ''); return; }
  if (im.complete && !im.naturalWidth && im.getAttribute('src') && im.getAttribute('src') !== LOGO) im.src = LOGO;
}

let raf = 0;
function tick() {
  raf = 0;
  try { guardInputs(); } catch (e) {}
  try { adminGuard(); } catch (e) {}
  try { tocKick(); } catch (e) {}
}
export function mount(app) {
  if (APP) return; APP = app;
  const st = document.createElement('style'); st.id = 'ux-css'; st.textContent = CSS; document.head.appendChild(st);
  // 載入成功／失敗都不冒泡：在 document 的捕獲階段接
  document.addEventListener('load', e => { const t = e.target; if (t && t.matches && t.matches('img[data-logo-mat]')) t.setAttribute('data-ok', ''); }, true);
  document.addEventListener('error', e => { const t = e.target; if (t && t.matches && t.matches('img[data-logo-mat]') && t.getAttribute('src') !== LOGO) t.src = LOGO; }, true);
  document.querySelectorAll('img[data-logo-mat]').forEach(logoFix);
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', tocKick, { passive: true });
  addEventListener('resize', tocKick);
  tick();
  try { notFound(); } catch (e) {}
}
