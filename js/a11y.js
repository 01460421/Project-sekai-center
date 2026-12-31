/* ---------- 無障礙：殼層的鍵盤與報讀（js/gx.js 開站後載這支，主程式不加字） ----------
   · 換頁後焦點移到新頁的標題（頁首 #pgH1，tabindex=-1），並在 aria-live 區簡短念出頁名
     以前用側欄／底部導覽換頁，焦點留在導覽按鈕上，要再按幾十次 Tab 才到內容
   · 側欄主選單改成一個 Tab 停點（roving tabindex）：↑↓ 在入口間移動、→ 到群組的收合鈕、← 回群組、Home／End 到頭尾
   · 各頁的區塊標題（彩條旁的粗體標題、活動名稱、「現在該做什麼」）標成第 2 層標題，報讀軟體可以用標題跳段
   · 彈窗（所有 role=dialog，不管是 js/app.js 還是各模組畫的）統一：Esc 關、aria-modal 的 Tab 鎖在裡面、
     打開時焦點移進去、關掉後焦點回到打開它的那顆按鈕（列表重畫過就照 id／data-* 找回同一筆）
   · 重新載入後的「復原」：匯入備份、清除本站資料這類會重新載入的操作，js/app.js 先把舊值留在 sessionStorage（_undoKeep），這裡接手跳提示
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
/* 列表頁搜尋、篩選後筆數變了（.db-cnt）：停 0.7 秒再念一次，沒變就不念 */
let cntT = 0, cnt0 = '';
const cntNow = () => { const e = document.querySelector('#main .db-cnt'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
function onFil(e) {
  const t = e.target;
  if (!t.matches || !t.matches('#main :is(input[type="search"],select)')) return;
  if (!cntT) cnt0 = cntNow(); else clearTimeout(cntT);
  cntT = setTimeout(() => { cntT = 0; const c = cntNow(); if (c && c !== cnt0) announce(c); }, 700);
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

/* ---- 彈窗 ---- */
const DLG = '[role="dialog"],[role="alertdialog"]';
const FOC = 'button:not([disabled]),a[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const CLOSE = /^(關閉|关闭|close|閉じる|×|✕|✖)/i;
const opened = new Map(), gone = new WeakMap();
let lastAct = null;
const vis = el => el && el.isConnected && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const modal = d => d.getAttribute('aria-modal') === 'true';
const shown = () => [...document.querySelectorAll(DLG)].filter(vis);
const top = () => { const l = shown(); return l.filter(modal).pop() || l.pop() || null; };
const focusables = d => [...d.querySelectorAll(FOC)].filter(x => x.getClientRects().length && !x.closest('[aria-hidden="true"],[inert]'));
// 打開彈窗的那顆按鈕被重畫掉時，照它的 id／data-* 找回同一筆
function selOf(el) {
  if (!el || el === document.body) return '';
  if (el.id) return '#' + CSS.escape(el.id);
  const a = ['data-id', 'data-kind', 'data-gid', 'data-k', 'data-v', 'data-p', 'data-n', 'aria-label'].filter(k => el.hasAttribute(k)).map(k => '[' + k + '="' + CSS.escape(el.getAttribute(k)) + '"]').join('');
  return a ? el.tagName.toLowerCase() + a : '';
}
function scanDlg() {
  // 沒標 role 的舊彈窗（.modal，例如鍵盤快捷鍵說明）補上 dialog 語意，名稱用裡面第一個標題
  document.querySelectorAll('.modal:not([role])').forEach(m => {
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    const h = m.querySelector('.u-ffc0,h2,h3,b,strong'); if (h && !m.hasAttribute('aria-label')) m.setAttribute('aria-label', h.textContent.trim().slice(0, 40));
  });
  const now = shown();
  now.forEach(d => {
    if (opened.has(d)) return;
    const a = document.activeElement, r = a && a !== document.body && !d.contains(a) ? a : (lastAct && lastAct.isConnected && !d.contains(lastAct) ? lastAct : null);
    opened.set(d, { r, s: selOf(r), p: r && r.closest && r.closest(DLG) });
    // 各彈窗自己會放焦點的（js/app.js 的圖鑑詳情、搜尋框）先讓它放；兩個畫面後焦點還在外面才移進去
    if (d.classList.contains('tw-tip')) return;   // 自己跳出來的新功能提示（js/tips.js）：不是使用者打開的，不搶焦點，免得打字打到一半被打斷；內容用 aria-live 報讀
    setTimeout(() => {
      const a2 = document.activeElement;
      if (!vis(d) || d.contains(a2)) return;
      if (!modal(d) && a2 && a2 !== document.body && a2 !== r) return;   // 不鎖的小面板：使用者已經在外面做別的事就不搶
      const t = d.querySelector('[autofocus]') || focusables(d)[0];
      if (!d.hasAttribute('tabindex')) d.setAttribute('tabindex', '-1');
      try { (modal(d) || !t ? d : t).focus({ preventScroll: true }); } catch (e) {}
    }, 60);
  });
  opened.forEach((o, d) => {
    if (now.includes(d)) return;
    opened.delete(d); gone.set(d, o);
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected && !d.contains(a)) return;   // 焦點已經被別人放好了
    if (shown().some(x => x.contains(a))) return;
    let r = o.r && o.r.isConnected && vis(o.r) ? o.r : null;
    if (!r && o.s) { try { r = [...document.querySelectorAll(o.s)].find(vis); } catch (e) {} }
    // 觸發鈕在已經收起來的面板裡：回到那個面板的開關鈕（頁首快速開關），或回到那個彈窗當初的觸發鈕（手機「更多」）
    for (let x = o.r && o.r.parentElement, i = 0; !r && x && i < 5; x = x.parentElement, i++) r = [...x.querySelectorAll(':scope > [aria-expanded],:scope > [aria-haspopup]')].find(vis) || null;
    const q = !r && o.p && gone.get(o.p);
    if (q) { r = q.r && q.r.isConnected && vis(q.r) ? q.r : null; if (!r && q.s) { try { r = [...document.querySelectorAll(q.s)].find(vis); } catch (e) {} } }
    if (r && r.closest && !r.matches(FOC + ',[role="button"],[tabindex]')) r = r.closest(FOC + ',[role="button"],[tabindex]') || r.querySelector(FOC);
    if (r) try { r.focus({ preventScroll: true }); } catch (e) {}
  });
}
function onDlgKey(e) {
  if (e.key === 'Tab') {
    const d = top(); if (!d || !(modal(d) || d.contains(document.activeElement))) return;   // 不鎖的小面板：焦點在裡面時才在裡面循環
    const f = focusables(d); if (!f.length) { e.preventDefault(); return; }
    const i = f.indexOf(document.activeElement);
    if (i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    else if (e.shiftKey && i === 0) { e.preventDefault(); f[f.length - 1].focus(); }
    return;
  }
  if (e.key !== 'Escape') return;
  const d = top(); if (!d) return;
  // 先讓原本的處理（js/app.js 的 _closeAll、各模組自己的 Esc）跑；過一下還開著才替使用者按它的關閉鈕
  setTimeout(() => {
    if (!vis(d) || top() !== d || d.matches('[data-state="closing"],.closing,.out')) return;   // 已經在收（關閉動畫）就不要再按一次
    const b = d.querySelector('.modal-x,.db-pick-x,[data-close]') || [...d.querySelectorAll('button')].find(x => CLOSE.test((x.getAttribute('aria-label') || x.getAttribute('title') || x.textContent || '').trim()));
    if (b) b.click();
  }, 320);
}
function undoAfterReload() {
  let u = null; try { u = JSON.parse(sessionStorage.getItem('sekai-undo') || 'null'); sessionStorage.removeItem('sekai-undo'); } catch (e) {}
  if (!u || !u.o || !(Date.now() - u.t < 120000) || !APP._toastUndo) return;
  setTimeout(() => APP._toastUndo(u.m, () => {
    try { Object.keys(u.o).forEach(k => { if (u.o[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, u.o[k]); }); } catch (e) {}
    location.reload();
  }, 12000), 1500);
}

// 語言提示橫條的高度給 css/polish.css 讓位用（--lh-h）
let lhEl = null, lhRo = null;
function lhSize() {
  const el = document.querySelector('.lang-hint'), r = document.documentElement;
  if (el !== lhEl) { lhSize.dirty = true; if (lhRo) lhRo.disconnect(); lhRo = null; lhEl = el; if (el && window.ResizeObserver) { lhRo = new ResizeObserver(() => { lhSize.dirty = true; lhSize(); }); lhRo.observe(el); } }
  if (el && el === lhEl && lhRo && !lhSize.dirty) return;   // 有 ResizeObserver 盯著：大小沒變就不再量（以前每次掃描都強迫排版）
  lhSize.dirty = false;
  const v = el ? Math.ceil(el.getBoundingClientRect().height) + 'px' : '';
  if (r.style.getPropertyValue('--lh-h') !== v) { if (v) r.style.setProperty('--lh-h', v); else r.style.removeProperty('--lh-h'); }
}

function tick() {
  raf = 0;
  if (document.documentElement.classList.contains('cs-gaming')) return;   // 譜面模擬器全螢幕／遊玩中（html.cs-gaming）網站介面都藏起來了：先不掃，離開時 DOM 變動會再叫一次
  lhSize();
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
  document.addEventListener('focusin', e => { if (!(e.target.closest && e.target.closest(DLG))) lastAct = e.target; }, true);
  document.addEventListener('pointerdown', e => { const t = e.target.closest && e.target.closest(FOC + ',[role="button"]'); if (t && !t.closest(DLG)) lastAct = t; }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Tab') onDlgKey(e); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') onDlgKey(e); });
  document.addEventListener('input', onFil, true); document.addEventListener('change', onFil, true);
  undoAfterReload();
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(tick); }).observe(document.body, { childList: true, subtree: true });
  let dq = 0;   // 彈窗另外看 hidden 屬性（有些模組的彈窗是一直在、切 hidden）；只做查彈窗這件便宜的事
  new MutationObserver(() => { if (!dq) dq = requestAnimationFrame(() => { dq = 0; scanDlg(); }); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  tick();
}
