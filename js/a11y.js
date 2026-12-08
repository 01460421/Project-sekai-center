/* ---------- 無障礙：殼層的鍵盤與報讀（js/gx.js 開站後載這支，主程式不加字） ----------
   · 換頁後焦點移到新頁的標題（頁首 #pgH1，tabindex=-1），並在 aria-live 區簡短念出頁名
     以前用側欄／底部導覽換頁，焦點留在導覽按鈕上，要再按幾十次 Tab 才到內容
   · 側欄主選單改成一個 Tab 停點（roving tabindex）：↑↓ 在入口間移動、→ 到群組的收合鈕、← 回群組、Home／End 到頭尾
   · 各頁的區塊標題（彩條旁的粗體標題、活動名稱、「現在該做什麼」）標成第 2 層標題，報讀軟體可以用標題跳段
   樣式在 css/polish.css（「無障礙」那一段）；「跳到主要內容」的按下處理在 js/app.js（開站就要能用） */

let APP = null, live = null, raf = 0;
const H2 = '#main :is(.u-ffc0,.se-title,.ph-k,.next-h,.gs-title):not([role])';

function announce(t) {
  if (!live || !t) return;
  live.textContent = '';
  setTimeout(() => { live.textContent = t; }, 60);   // 先清空再填，同一頁名也會再念一次
}
/* 換頁後：等新頁畫好（兩個 rAF），焦點還在導覽或 body 上才移到 h1；彈窗開著、正在輸入就不動 */
function settle() {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const h = document.getElementById('pgH1'); if (!h) return;
    const a = document.activeElement;
    if (document.querySelector('[aria-modal="true"]')) return;
    if (a && a !== document.body && a.closest && a.closest('#main') && a.matches('input,textarea,select,[contenteditable="true"]')) return;
    try { h.focus({ preventScroll: true }); } catch (e) {}
    announce((h.textContent || '').trim());
  }));
}
function hookGo() {
  const go = APP.go;
  if (typeof go !== 'function' || go._a11y) return;
  const w = function (p, o) {
    const before = this.state && this.state.page;
    const r = go.call(this, p, o);
    if (!(o && o.silent) && this.state && this.state.page !== before) settle();
    return r;
  };
  w._a11y = 1; APP.go = w;
}

/* 側欄：一個 Tab 停點，方向鍵移動 */
const navList = side => [...side.querySelectorAll('button')].filter(b => !b.closest('.side-top') && !b.classList.contains('nav-gf') && (b.dataset.p || b.closest('.nav-pins')) && b.offsetParent);
function rove() {
  const side = document.querySelector('.side-nav'); if (!side) return;
  const list = navList(side); if (!list.length) return;
  const all = [...side.querySelectorAll('button')].filter(b => !b.closest('.side-top'));
  const a = document.activeElement;
  const cur = all.includes(a) ? a : (list.find(b => b.getAttribute('aria-current') === 'page' || b.getAttribute('aria-current') === 'true') || list[0]);
  all.forEach(b => { const v = b === cur ? '0' : '-1'; if (b.getAttribute('tabindex') !== v) b.setAttribute('tabindex', v); });
}
function onKey(e) {
  const side = e.currentTarget, t = e.target;
  if (!t || t.tagName !== 'BUTTON' || t.closest('.side-top') || e.altKey || e.ctrlKey || e.metaKey) return;
  const list = navList(side);
  const row = t.closest('.nav-gh');
  let to = null;
  if (e.key === 'ArrowRight' && row && !t.classList.contains('nav-gf')) to = row.querySelector('.nav-gf');
  else if (e.key === 'ArrowLeft' && row && t.classList.contains('nav-gf')) to = row.querySelector('button:not(.nav-gf)');
  else {
    const base = t.classList.contains('nav-gf') && row ? row.querySelector('button:not(.nav-gf)') : t;
    const i = list.indexOf(base); if (i < 0 && !['Home', 'End'].includes(e.key)) return;
    if (e.key === 'ArrowDown') to = list[(i + 1) % list.length];
    else if (e.key === 'ArrowUp') to = list[(i - 1 + list.length) % list.length];
    else if (e.key === 'Home') to = list[0];
    else if (e.key === 'End') to = list[list.length - 1];
  }
  if (!to) return;
  e.preventDefault();
  [...side.querySelectorAll('button')].forEach(b => { if (!b.closest('.side-top')) b.setAttribute('tabindex', b === to ? '0' : '-1'); });
  to.focus();
}
function bindSide() {
  const side = document.querySelector('.side-nav');
  if (!side || side._a11y) return;
  side._a11y = 1;
  side.addEventListener('keydown', onKey);
  side.addEventListener('focusin', e => { if (e.target && e.target.tagName === 'BUTTON' && !e.target.closest('.side-top')) rove(); });
}

function tick() {
  raf = 0;
  bindSide(); rove();
  // 報讀時藏起來的區塊（例如歌曲頁的難度圖例）裡被後來插進去的按鈕（術語小問號）：鍵盤也不要停在看不到名字的地方
  document.querySelectorAll('#main [aria-hidden="true"] :is(a[href],button,input,[tabindex]:not([tabindex="-1"]))').forEach(el => el.setAttribute('tabindex', '-1'));
  document.querySelectorAll(H2).forEach(el => { if (!el.querySelector('button,a,input,select')) { el.setAttribute('role', 'heading'); el.setAttribute('aria-level', '2'); } });
}

export function mount(app) {
  if (APP || !app) return; APP = app;
  live = document.createElement('div');
  live.id = 'a11yLive'; live.className = 'a11y-sr';
  live.setAttribute('aria-live', 'polite'); live.setAttribute('aria-atomic', 'true');
  document.body.appendChild(live);
  hookGo();
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true });
  tick();
}
