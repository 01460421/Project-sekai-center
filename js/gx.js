/* ---------- 遊戲元素（六團版）＋防複製（js/app.js 開站後才載這支，主程式沒有預算） ----------
   一、遊戲元素：選了「團體主題色」（<html class="unit-xx">）或六個セカイ版之一就用那一團；沒選的隨機挑一團、每 5 分鐘換一團（文青版不加）。
       素材都是遊戲原圖、存在本站（img/gx、img/unit）：
       · 最底層鋪該團的官方場景背景（很淡，往下漸隱）
       · 頁面右上角團徽浮水印、主要按鈕前面一個白色團徽、選中的分頁籤用團徽取代序號
       · 頁首標題前（只有寬螢幕，手機頁首太擠）、側欄底部各站一位團員的 Q 版（每次開站隨機），空白／載入中的提示上面也有一位
       只用 CSS 偽元素，不動 React 管的節點。
   二、防複製（擋不住截圖與開發者工具，只是提高門檻、留出處）：
       · 選取超過 60 字複製時，結尾自動附「出自 SEKAI 資源中心＋網址」
       · 一般頁面的圖片不能右鍵另存、拖曳、iOS 長按存圖；卡面下載、製作工具這類本來就要存圖的頁面不擋，產生出來的圖（blob:／data:）也不擋 */

const SKIN_UNIT = { notebook: 'ln', idol: 'mmj', street: 'vbs', park: 'wxs', void: 'n25', track: 'vs' };
const MEMBERS = { ln: [1, 2, 3, 4], mmj: [5, 6, 7, 8], vbs: [9, 10, 11, 12], wxs: [13, 14, 15, 16], n25: [17, 18, 19, 20], vs: [21, 22, 23, 24, 25, 26] };
const SAVE_OK = /^(art|songcard|chart|namecard|stickers|mystudio|b30|cos3d|comics|live2d|assets|costumes|profile)$/;
const root = document.documentElement;

const CSS = `
:root.gx body::after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:var(--gx-bg) center top/cover no-repeat;opacity:.1;
  -webkit-mask-image:linear-gradient(180deg,#000 0,rgba(0,0,0,.55) 45%,transparent 85%);mask-image:linear-gradient(180deg,#000 0,rgba(0,0,0,.55) 45%,transparent 85%)}
:root.gx.theme-dark body::after{opacity:.14}
@media (prefers-color-scheme:dark){:root.gx:not(.theme-light) body::after{opacity:.14}}
:root.gx .sc-page{position:relative}
:root.gx .sc-page::before{content:"";position:absolute;top:-6px;right:0;width:clamp(96px,16vw,168px);aspect-ratio:1;background:var(--gx-logo) center/contain no-repeat;opacity:.07;pointer-events:none}
:root.gx :is(.set-btn-p,.mk-btn.p)::before{content:"";display:inline-block;width:1.05em;height:1.05em;margin-right:.42em;vertical-align:-.16em;flex:none;background:currentColor;
  -webkit-mask:var(--gx-logo) center/contain no-repeat;mask:var(--gx-logo) center/contain no-repeat}
:root.gx .subtab:is([aria-selected="true"],[aria-current="page"]) .ix{font-size:0;display:inline-block;width:14px;height:14px;vertical-align:-2px;background:var(--gx-logo) center/contain no-repeat}
:root.gx .side-nav::after{content:"";display:block;flex:none;height:104px;margin-top:auto;padding-top:12px;background:var(--gx-sd) center bottom/auto 96px no-repeat;
  animation:gxBob 3.6s ease-in-out infinite;pointer-events:none}
:root.gx .side-nav button[aria-current="page"]{position:relative}
:root.gx .side-nav button[aria-current="page"]::after{content:"";width:16px;height:16px;margin-left:auto;flex:none;background:var(--gx-logo) center/contain no-repeat}
@media (min-width:901px){:root.gx .app-head::before{content:"";width:38px;height:38px;flex:none;margin-right:-2px;background:var(--gx-sd) center bottom/contain no-repeat}}
:root.gx .empty::before{content:"";display:block;width:76px;height:61px;margin:0 auto 10px;background:var(--gx-sd2) center/contain no-repeat}
:root.vv-gap:not(.vv-fix) :is(.dock,#appToTop,#appReloadFab,.hp-fab,.hp-tip){translate:0 var(--vv-gap,0px)}
/* 快速開關：寬螢幕在頁首右上（按鈕＋小面板），手機在「更多」裡 */
.hd-sw{position:relative;flex:none}
.hsw-b{width:38px;height:38px;display:grid;place-items:center;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--text-2);cursor:pointer;box-shadow:var(--sh-xs)}
.hsw-b svg{width:17px;height:17px}.hsw-b:hover,.hd-sw.open .hsw-b{color:var(--accent-deep,var(--accent));border-color:var(--border-2,var(--border))}
.hsw-p{display:none;position:absolute;right:0;top:calc(100% + 8px);z-index:60;width:230px}
.hd-sw.open .hsw-p{display:block;animation:hswIn .16s ease-out}
.hsw-p .nsw{margin:0;box-shadow:var(--sh-md,0 12px 30px -10px rgba(0,0,0,.3))}
@keyframes hswIn{from{opacity:0;transform:translateY(-4px)}}
@media (max-width:820px){.hd-sw{display:none}}
.nsw{margin:2px 0 12px;padding:8px 10px 4px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card)}
.nsw-h{font-size:11px;font-weight:800;color:var(--text-3);letter-spacing:.04em;margin:0 0 2px}
.nsw-r{display:flex;align-items:center;gap:10px;min-height:36px;font-size:13px;font-weight:700;color:var(--text);cursor:pointer}
.nsw-r span{flex:1}
.nsw-r input{position:absolute;opacity:0;width:1px;height:1px}
.nsw-r i{position:relative;width:38px;height:22px;flex:none;border-radius:999px;background:var(--border-2,#c7cbd6);transition:background .2s}
.nsw-r i::after{content:"";position:absolute;left:2px;top:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s cubic-bezier(.34,1.4,.44,1)}
.nsw-r input:checked+i{background:var(--accent-solid,var(--accent))}
.nsw-r input:checked+i::after{transform:translateX(16px)}
.nsw-r input:focus-visible+i{outline:2px solid var(--accent);outline-offset:2px}
:root.sw-no-sv :is(.sv-side,.hd-sv,.sv-entry){display:none!important}
:root.sw-no-hp :is(.hp-fab,.hp-tip){display:none!important}
@keyframes gxBob{50%{transform:translateY(-4px)}}
@media (prefers-reduced-motion:reduce){:root.gx .side-nav::after{animation:none}}
@media print{:root.gx body::after,:root.gx .sc-page::before,:root.gx .side-nav::after{display:none}}
:root.gx-nosave img:not([src^="blob:"]):not([src^="data:"]){-webkit-touch-callout:none;-webkit-user-drag:none}
`;

const pick = a => a[Math.floor(Math.random() * a.length)];
const UNITS = Object.keys(MEMBERS), ROTATE_MS = 5 * 60 * 1000;
let cur = '', sds = {}, auto = pick(UNITS);
function unitNow() {
  const c = root.classList;
  if (c.contains('sw-no-gx')) return '';
  for (const u of UNITS) if (c.contains('unit-' + u)) return u;
  for (const k of Object.keys(SKIN_UNIT)) if (c.contains('skin-' + k)) return SKIN_UNIT[k];
  return c.contains('skin-literary') || c.contains('sw-no-gx') ? '' : auto;   // 沒選團體：用輪播中的那一團（快速開關關掉就不加）
}
// 沒選團體時定時換一團（跟上一團不同）；分頁在背景時不換，回來才換
function rotate() {
  if (document.hidden) return;
  auto = pick(UNITS.filter(u => u !== auto));
  sds = {};   // 換團順便換一組團員
  apply();
}
function apply() {
  const u = unitNow();
  if (u === cur) return;
  cur = u;
  if (!u) { root.classList.remove('gx'); return; }
  if (!sds[u]) { const m = MEMBERS[u].slice(), a = pick(m); m.splice(m.indexOf(a), 1); sds[u] = [a, pick(m)]; }
  const st = root.style;
  st.setProperty('--gx-logo', 'url(/img/unit/' + u + '.webp)');
  st.setProperty('--gx-bg', 'url(/img/gx/bg_' + u + '.webp)');
  st.setProperty('--gx-sd', 'url(/img/gx/sd_' + sds[u][0] + '.webp)');
  st.setProperty('--gx-sd2', 'url(/img/gx/sd_' + sds[u][1] + '.webp)');
  root.classList.add('gx');
}

const page = () => {
  try {
    const q = new URLSearchParams(location.search).get('page');
    return q || location.pathname.split('/').filter(Boolean).pop() || 'home';
  } catch (e) { return 'home'; }
};
const saveOk = () => SAVE_OK.test(page().replace(/\.html$/, ''));
function guardSave() { root.classList.toggle('gx-nosave', !saveOk()); }

/* iOS 收鍵盤之後，有時「版面視窗」沒長回來（比看得到的畫面矮一截），底部固定的導覽列、浮動鈕就會浮在畫面中間，
   位置剛好是剛才鍵盤的上緣。js/app.js 的 _vvGuard 只處理畫面被平移（offsetTop）那一種，這種「變矮」它會直接放掉。
   這裡量「看得到的底」比「版面的底」低多少，差多少就把底部元件往下補多少（用 translate，不在外層加 transform）；
   長回來就拿掉。打字中、使用者自己放大時不動。 */
function vvShort() {
  const vv = window.visualViewport; if (!vv) return;
  let t = 0;
  const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !!a.isContentEditable); };
  const check = () => {
    t = 0;
    // 直接量症狀：導覽列實際的底（扣掉目前補的位移）＋它該離底部的距離，比看得到的底高出多少
    const d = document.querySelector('.dock'), cur = parseFloat(root.style.getPropertyValue('--vv-gap')) || 0;
    let gap;
    if (d && d.getClientRects().length) {   // fixed 元素的 offsetParent 永遠是 null，不能拿來判斷有沒有顯示
      const r = d.getBoundingClientRect(), b = parseFloat(getComputedStyle(d).bottom) || 0;
      gap = Math.round(vv.offsetTop + vv.height - (r.bottom - (root.classList.contains('vv-gap') ? cur : 0) + b));
    } else gap = Math.round(vv.offsetTop + vv.height - window.innerHeight);
    const on = vv.scale <= 1.02 && !typing() && vv.offsetTop < 2 && gap >= 6;
    if (on) {
      root.style.setProperty('--vv-gap', gap + 'px');
      if (!root.classList.contains('vv-gap')) { root.classList.add('vv-gap'); try { window.scrollBy(0, 1); window.scrollBy(0, -1); } catch (e) {} }   // 順手捲一下，多半能讓 iOS 自己把版面撐回來
    } else if (root.classList.contains('vv-gap')) { root.classList.remove('vv-gap'); root.style.removeProperty('--vv-gap'); }
  };
  const soon = ms => { clearTimeout(t); t = setTimeout(check, ms || 160); };
  vv.addEventListener('resize', () => soon());
  vv.addEventListener('scroll', () => soon());
  addEventListener('resize', () => soon());
  addEventListener('scroll', () => soon(300), { passive: true });
  addEventListener('orientationchange', () => soon(500));
  document.addEventListener('focusout', () => { soon(350); setTimeout(check, 900); });
  addEventListener('pageshow', () => soon());
  check();
}

/* ---- 快速開關（頁首右上、手機「更多」）：播放器、術語小問號、問卷入口、線上客服鈕、團體遊戲元素（預設全開；存在這台瀏覽器） ---- */
const SWK = 'sekai-sw';
const SW = [['amp', '播放器'], ['gl', '術語小問號'], ['sv', '問卷入口'], ['hp', '線上客服按鈕'], ['gx', '團體遊戲元素']];
let APP = null, AMP = null;
const swGet = () => { try { return JSON.parse(localStorage.getItem(SWK) || '{}') || {}; } catch (e) { return {}; } };
const swOn = k => swGet()[k] !== 0;
const swTr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
function swApply() { SW.forEach(([k]) => root.classList.toggle('sw-no-' + k, !swOn(k))); }
function swSet(k, on) {
  const s = swGet(); if (on) delete s[k]; else s[k] = 0;
  try { localStorage.setItem(SWK, JSON.stringify(s)); } catch (e) {}
  swApply(); swFill(true);
  if (k === 'amp' && AMP) AMP.setEnabled(on);
}
const SW_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>';
function swList() {
  return '<div class="nsw" role="group" aria-label="' + swTr('快速開關') + '"><div class="nsw-h">' + swTr('快速開關') + '</div>'
    + SW.map(([k, n]) => '<label class="nsw-r"><span>' + swTr(n) + '</span><input type="checkbox" role="switch" data-k="' + k + '"' + (swOn(k) ? ' checked' : '') + '><i></i></label>').join('') + '</div>';
}
// 頁首（寬螢幕）是一顆按鈕＋點開的小面板；手機「更多」裡直接列出
function swFill(all) {
  document.querySelectorAll(all ? '.nav-sw' : '.nav-sw:not([data-on])').forEach(box => {
    const hd = box.classList.contains('hd-sw'), was = hd && box.classList.contains('open');
    box.setAttribute('data-on', '1');
    box.innerHTML = hd ? '<button type="button" class="hsw-b" aria-haspopup="true" aria-expanded="' + was + '" title="' + swTr('快速開關') + '" aria-label="' + swTr('快速開關') + '">' + SW_IC + '</button><div class="hsw-p">' + swList() + '</div>' : swList();
  });
}
function swOpen(box, on) {
  document.querySelectorAll('.hd-sw.open').forEach(b => { if (b !== box || !on) { b.classList.remove('open'); const x = b.querySelector('.hsw-b'); if (x) x.setAttribute('aria-expanded', 'false'); } });
  if (box && on) { box.classList.add('open'); const x = box.querySelector('.hsw-b'); if (x) x.setAttribute('aria-expanded', 'true'); }
}
function swInit() {
  swApply(); swFill();
  document.addEventListener('change', e => { const t = e.target; if (t && t.matches && t.matches('.nav-sw input[data-k]')) swSet(t.dataset.k, t.checked); });
  document.addEventListener('click', e => {
    const t = e.target, b = t && t.closest && t.closest('.hsw-b');
    if (b) { const box = b.closest('.hd-sw'); swOpen(box, !box.classList.contains('open')); return; }
    if (!(t && t.closest && t.closest('.hsw-p'))) swOpen(null, false);   // 點面板外面就收起來
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.hd-sw.open')) { swOpen(null, false); const b = document.querySelector('.hsw-b'); if (b) b.focus(); } });
  // 側欄與「更多」是模板畫的，打開／換頁會換新的空容器：看到沒填的就補
  let q = 0;
  new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; if (document.querySelector('.nav-sw:not([data-on])')) swFill(); }); }).observe(document.body, { childList: true, subtree: true });
}
/* js/app.js 開站後呼叫：交給播放器（js/amp.js）掛上主程式 */
export function boot(app) {
  if (APP) return; APP = app; swFill(true);
  import(new URL('/js/amp.js?v=6417ed65bf', location.origin).href).then(m => { AMP = m; m.mount(app); if (!swOn('amp')) m.setEnabled(false); }).catch(() => {});
  import(new URL('/js/gloss.js?v=9efe2332ef', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 術語後面的小問號（點了跳教學）
  import(new URL('/js/hires.js?v=18734da081', location.origin).href).then(m => m.mount()).catch(() => {});   // 放大顯示的歌曲封面換高畫質原圖
  // 劇情閱讀器標題列的「廣播劇」按鈕（模板上的 data-drama）：第一次按才載 js/drama.js
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-drama]'); if (!b) return;
    e.preventDefault();
    import(new URL('/js/drama.js?v=5cbb59bfae', location.origin).href).then(m => m.open(APP)).catch(() => { try { APP._toast(swTr('廣播劇載入失敗，請檢查網路後再試一次。')); } catch (er) {} });
  });
  if (window.__atest) setTimeout(() => import(new URL('/js/audiotest.js?v=2a7cd17bfa', location.origin).href).then(m => m.run(app)).catch(() => {}), 1500);   // 播放診斷（iPad 播不出聲時用）
}

function init() {
  if (window.__gxInit) return; window.__gxInit = 1;
  const st = document.createElement('style'); st.id = 'gx-css'; st.textContent = CSS; document.head.appendChild(st);
  swInit(); apply(); guardSave();
  new MutationObserver(() => { apply(); guardSave(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
  addEventListener('popstate', guardSave);
  vvShort();
  setInterval(guardSave, 2000);
  setInterval(rotate, ROTATE_MS);   // 站內換頁走 pushState，沒有事件可聽；兩秒對一次就夠

  // 長段複製附出處；輸入框、短字串（ID、曲名）不動
  document.addEventListener('copy', e => {
    const t = e.target;
    if (t && t.closest && t.closest('input,textarea,[contenteditable="true"]')) return;
    const sel = String(document.getSelection() || '');
    if (sel.replace(/\s/g, '').length < 60 || !e.clipboardData) return;
    const lang = root.lang || '';
    const tag = /^en/.test(lang) ? '— From SEKAI Center ' : /^ja/.test(lang) ? '— 出典：SEKAI 資源中心 ' : '—— 出自 SEKAI 資源中心 ';
    e.clipboardData.setData('text/plain', sel + '\n\n' + tag + location.origin + location.pathname);
    e.preventDefault();
  });
  // 一般頁面的圖片不給右鍵另存、拖曳
  const block = e => {
    const t = e.target;
    if (!t || !/^(IMG|CANVAS|VIDEO|PICTURE)$/.test(t.tagName) || saveOk()) return;
    const src = t.currentSrc || t.src || '';
    if (/^(blob|data):/.test(src) || (t.closest && t.closest('[data-save]'))) return;
    e.preventDefault();
  };
  document.addEventListener('contextmenu', block);
  document.addEventListener('dragstart', block);
  try {
    console.log('%cSEKAI 資源中心', 'font:800 20px system-ui;color:#0eb3c5');
    console.log('%c本站整理的資料、文字與工具受著作權保護，請勿整批擷取或轉載；引用請註明出處與連結。遊戲素材著作權屬 SEGA／Colorful Palette。', 'font:13px system-ui;color:#888');
  } catch (e) {}
}
init();
