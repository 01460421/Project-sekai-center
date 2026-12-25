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
:root.gx .subtab:is([aria-selected="true"],[aria-current="page"]) .ix{font-size:0;display:inline-block;width:14px;height:14px;vertical-align:-2px;background:var(--gx-logo) center/contain no-repeat}
:root.gx .side-nav::after{content:"";display:block;flex:none;height:104px;margin-top:auto;padding-top:12px;background:var(--gx-sd) center bottom/auto 96px no-repeat;
  animation:gxBob 3.6s ease-in-out infinite;pointer-events:none}
:root.gx .side-nav :is(button,a:where([data-p]))[aria-current="page"]{position:relative}
:root.gx .side-nav :is(button,a:where([data-p]))[aria-current="page"]::after{content:"";width:16px;height:16px;margin-left:auto;flex:none;background:var(--gx-logo) center/contain no-repeat}
@media (min-width:901px){:root.gx .app-head::before{content:"";width:38px;height:38px;flex:none;margin-right:-2px;background:var(--gx-sd) center bottom/contain no-repeat}}
:root.gx .empty:not(.loading)::before{content:"";display:block;width:76px;height:61px;margin:0 auto 10px;background:var(--gx-sd2) center/contain no-repeat}
:root.vv-gap:not(.vv-fix) :is(.dock,#appToTop,#appReloadFab,.hp-fab,.hp-tip){translate:0 var(--vv-gap,0px)}
/* 快速開關：寬螢幕在頁首右上（按鈕＋小面板），手機在「更多」裡 */
.hd-sw{position:relative;flex:none}
.hsw-b{width:38px;height:38px;display:grid;place-items:center;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card);color:var(--text-2);cursor:pointer;box-shadow:var(--sh-xs)}
.hsw-b svg{width:17px;height:17px}.hsw-b:hover,.hd-sw.open .hsw-b{color:var(--accent-deep,var(--accent));border-color:var(--border-2,var(--border))}
.hsw-p{display:none;position:absolute;right:0;top:calc(100% + 8px);z-index:60;width:230px;max-height:calc(100dvh - 90px);overflow-y:auto;overscroll-behavior:contain;border-radius:var(--r-md)}
.nsw-h2{margin-top:10px;padding-top:10px;border-top:1px solid var(--border)}
.hd-sw.open .hsw-p{display:block;animation:hswIn .16s ease-out}
.hsw-p .nsw{margin:0;box-shadow:var(--sh-md,0 12px 30px -10px rgba(0,0,0,.3))}
@keyframes hswIn{from{opacity:0;transform:translateY(-4px)}}
@media (max-width:820px){.hd-sw{display:none}}
.nsw{margin:2px 0 12px;padding:14px 16px 8px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card)}
.nsw-h{font-size:11px;font-weight:800;color:var(--text-3);letter-spacing:.04em;margin:0 0 2px}
.nsw-r{display:flex;align-items:center;gap:10px;min-height:36px;font-size:13px;font-weight:700;color:var(--text);cursor:pointer}
.nsw-r span{flex:1;min-width:0}.nsw-r small{display:block;font-size:12px;font-weight:500;color:var(--text-3);line-height:1.4;margin-top:1px}.nsw-r{padding:4px 0}
.nsw-r input{position:absolute;opacity:0;width:1px;height:1px}
.nsw-r i{position:relative;width:46px;height:28px;flex:none;border-radius:999px;background:var(--border-2,#c7cbd6);transition:background .2s}
.nsw-r i::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s cubic-bezier(.34,1.4,.44,1)}
.nsw-r input:checked+i{background:var(--accent-solid,var(--accent))}
.nsw-r input:checked+i::after{transform:translateX(18px)}
.nsw-r input:focus-visible+i{outline:2px solid var(--accent);outline-offset:2px}
:root.sw-no-sv :is(.sv-side,.hd-sv,.sv-entry){display:none!important}
:root.sw-no-hp :is(.hp-fab,.hp-tip){display:none!important}
.ms-hp{display:none}
@media (max-width:600px){.hp-fab:not(:has(.hp-badge)),.hp-tip{display:none!important}
  .ms-hp{position:relative;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 12px 0 10px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap}
  .ms-hp svg{width:17px;height:17px;flex:none;color:var(--accent-deep,var(--accent))}
  .ms-hp i{position:absolute;top:4px;left:22px;min-width:16px;height:16px;padding:0 4px;border-radius:var(--r-pill);background:#ef4458;color:#fff;font-size:10px;font-weight:800;line-height:16px;font-style:normal;text-align:center}}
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
  if (document.documentElement.classList.contains('cs-gaming')) return;   // 譜面模擬器全螢幕／遊玩中不換
  if (document.hidden) return;
  auto = pick(UNITS.filter(u => u !== auto));
  sds = {};   // 換團順便換一組團員
  apply();
}
function apply() {
  const u0 = unitNow(), o = u0 && oshiThemeOn() ? oshiId() : 0, u = o ? oshiUnit(o) : u0;   // 有推角：團徽／背景改用推角所屬團（見下方「推角主題」；「我的推角」可一鍵關掉）
  const key = u + (o ? ':' + o + ':' + (oshiDark() ? 'd' : 'l') : '');
  if (key === cur) return;
  cur = key;
  oshiPaint(o);
  if (!u) { root.classList.remove('gx'); return; }
  if (!sds[u]) { const m = MEMBERS[u].slice(), a = pick(m); m.splice(m.indexOf(a), 1); sds[u] = [a, pick(m)]; }
  const sd = o ? [o, o] : sds[u];   // 推角：側欄與空白狀態的 Q 版都固定是推角
  const st = root.style;
  st.setProperty('--gx-logo', 'url(/img/unit/' + u + '.webp)');
  st.setProperty('--gx-bg', 'url(/img/gx/bg_' + u + '.webp)');
  st.setProperty('--gx-sd', 'url(/img/gx/sd_' + sd[0] + '.webp)');
  st.setProperty('--gx-sd2', 'url(/img/gx/sd_' + sd[1] + '.webp)');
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

/* ---- 快速開關（頁首右上、手機「更多」）：播放器、術語小問號、問卷入口、線上客服鈕、團體遊戲元素（預設全開）、Live2D 桌寵（預設關）；存在這台瀏覽器 ---- */
const SWK = 'sekai-sw';
const SW = [['amp', '播放器'], ['gl', '術語小問號'], ['sv', '問卷入口'], ['hp', '小幫手按鈕'], ['gx', '團體遊戲元素'], ['pet', 'Live2D 桌寵'], ['fz', '字級放大'], ['hc', '高對比'], ['rm', '減少動態']];
// 無障礙三項（預設關）：開了在 <html> 掛 a-fz／a-hc／a-rm（不是 sw-no-*），開站時 app.html 開頭就先掛好，畫面不會先小後大；樣式在 css/tokens.css
const SW_A = { fz: 1, hc: 1, rm: 1 };
// 每個開關做什麼（滑過／長按看得到；「術語小問號」「團體遊戲元素」這種名字新手看不懂）
const SW_D = { amp: '右下角的音樂播放列', gl: '在玩家術語（S6、控分、周回…）旁加一個「?」，點了看解釋', sv: '頁首與首頁的二選一問卷入口', hp: '右下角的小幫手（快速回答、AI 助手、留言）', gx: '依你選的團體在背景、標題旁放團徽與 Q 版角色', pet: '在畫面角落放一隻會動的 Live2D 角色', fz: '頁面內容的字與圖放大約 15%', hc: '說明文字改深、框線加粗、連結加底線', rm: '關掉動畫與轉場（不管系統設定）' };
const SW_OFF = { pet: 1, fz: 1, hc: 1, rm: 1 };   // 預設關的開關：存 1 代表開（其他的是預設開、存 0 代表關）
let APP = null, AMP = null;
const swGet = () => { try { return JSON.parse(localStorage.getItem(SWK) || '{}') || {}; } catch (e) { return {}; } };
const swOn = k => SW_OFF[k] ? swGet()[k] === 1 : swGet()[k] !== 0;
const swTr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
function swApply() { SW.forEach(([k]) => SW_A[k] ? root.classList.toggle('a-' + k, swOn(k)) : root.classList.toggle('sw-no-' + k, !swOn(k))); }
function swSet(k, on) {
  const s = swGet(); if (SW_OFF[k]) { if (on) s[k] = 1; else delete s[k]; } else if (on) delete s[k]; else s[k] = 0;
  try { localStorage.setItem(SWK, JSON.stringify(s)); } catch (e) {}
  swApply(); swFill(true);
  if (k === 'amp' && AMP) AMP.setEnabled(on);
  if (k === 'pet') petSync();
}
// 「回報問題」入口（表單在 js/report.js，點了由它接手；data-report 用 document 層級的 click 委派）
const RP_BTN = () => '<button type="button" class="nsw-oshi" data-report="sw"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg><span>' + swTr('回報問題') + '</span></button>';
// 「給網站評分」入口（表單在 js/rate.js，data-rate 一樣用 document 層級的 click 委派）
const RT_BTN = () => '<button type="button" class="nsw-oshi" data-rate="sw"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.7-4.2 3.9 1.1 5.7L12 16.3l-5.1 2.8 1.1-5.7-4.2-3.9 5.7-.7z"/></svg><span>' + swTr('給網站評分') + '</span></button>';
const SW_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/></svg>';
function swList() {
  return '<div class="nsw" role="group" aria-label="' + swTr('快速開關') + '"><div class="nsw-h">' + swTr('快速開關') + '</div>'
    + SW.map(([k, n]) => (k === 'fz' ? '<div class="nsw-h nsw-h2">' + swTr('無障礙') + '</div>' : '') + '<label class="nsw-r"><span>' + swTr(n) + '<small>' + swTr(SW_D[k]) + '</small></span><input type="checkbox" role="switch" data-k="' + k + '"' + (swOn(k) ? ' checked' : '') + '><i></i></label>').join('') + RP_BTN() + RT_BTN() + oshiBtn() + '</div>';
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
  new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; if (document.querySelector('.nav-sw:not([data-on])')) swFill(); hpEntry(); }); }).observe(document.body, { childList: true, subtree: true });
}
/* ---- 手機的線上客服入口：浮動客服鈕在手機上收起來（上面 CSS 的 600px 段；有未讀回覆時照樣浮出來），
   改在「更多」最上面左邊放一顆「線上客服」，點了先關「更多」再替使用者按客服鈕（客服鈕一直在 DOM 裡，只是藏起來） ---- */
const HP_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M12 4c-4.7 0-8.5 3.1-8.5 7 0 2.1 1.1 3.9 2.8 5.2L5.6 20l4.1-2.1c.7.1 1.5.2 2.3.2 4.7 0 8.5-3.1 8.5-7s-3.8-7-8.5-7z"/></svg>';
function hpEntry() {
  const sh = document.querySelector('.more-sheet:not([data-hp])'), slot = sh && sh.querySelector('.u-f1');
  if (!slot) return;
  sh.setAttribute('data-hp', '1');
  const b = document.createElement('button'), n = document.querySelector('.hp-fab .hp-badge');
  b.type = 'button'; b.className = 'ms-hp';
  b.innerHTML = HP_IC + '<span>' + swTr('小幫手') + '</span>' + (n ? '<i>' + n.textContent + '</i>' : '');
  b.addEventListener('click', () => {
    const x = sh.querySelector('.modal-x'); if (x) x.click();
    setTimeout(() => { const f = document.querySelector('.hp-fab'); if (f) f.click(); }, 0);
  });
  slot.appendChild(b);
}
/* ---- Live2D 桌寵（js/pet.js）：快速開關「Live2D 桌寵」打開才載（預設關，Live2D 元件＋模型約 2 MB）；切換時即時掛上／拿掉 ---- */
let PET = null, petP = null;
function petSync() {
  if (!APP) return;
  const on = swOn('pet');
  if (PET) { if (on) PET.mount(APP, { onClose: () => swSet('pet', false) }); else PET.unmount(); return; }
  if (on && !petP) petP = import(new URL('/js/pet.js?v=a403eb3597', location.origin).href).then(m => { PET = m; petSync(); }).catch(() => { petP = null; });
}
/* ---------- 推角主題＋推角專屬頁入口（推角存在 localStorage['sekai-oshi']＝角色 id；頁面本體在 js/oshi.js，點了才載） ----------
   · 有選推角、而且快速開關的「團體遊戲元素」開著：側欄與空白狀態的 Q 版固定是推角，團徽／背景用推角所屬團，
     主色 --accent 系列換成推角代表色。代表色常常很淺（鈴、連、實乃理…），照淺色／深色主題各自調深淺：
     文字用的 --accent-deep 對底色至少 4.5:1、白字按鈕（--cta）至少 4.5:1、深色主題的 --accent 對卡片底至少 4.5:1。
     關掉遊戲元素（或文青版）就整套一起拿掉，回到原本的團體主題色；「我的推角」總覽的「推角主題色」關掉（localStorage['sekai-oshi-theme']＝'0'）也一樣。
   · 入口：任何帶 data-oshi 的元素（模板裡的按鈕、快速開關面板最下面的「推角專屬頁」）點了就載 js/oshi.js；
     data-oshi-id＝角色 id 時直接把那位設成推角。模板不用寫 React onClick，這裡用 document 層級的 click 委派接。
   · 開站時若有還沒響的計時器／鬧鐘／活動提醒，就先把 js/oshi.js 載進來排程（語音提醒只在網頁開著時有效）。 */
const OSHI_K = 'sekai-oshi', OSHI_ALARM_K = 'sekai-oshi-alarm';
const OSHI_COL = { 1:'#33aaee',2:'#ffdd44',3:'#ee6666',4:'#bbdd22',5:'#ffccaa',6:'#99ccff',7:'#ffaacc',8:'#99eedd',9:'#ff6699',10:'#00bbdd',11:'#ff7722',12:'#0077dd',13:'#ffbb00',14:'#ff66bb',15:'#33dd99',16:'#bb88ee',17:'#bb6688',18:'#8888cc',19:'#ccaa88',20:'#ddaacc',21:'#33ccbb',22:'#ffcc11',23:'#ffee11',24:'#ffbbcc',25:'#dd4444',26:'#3366cc' };   // 同 js/app.js 的 CHARA_COLOR（這支比主程式早跑，先自帶一份）
const OSHI_VARS = ['--accent', '--accent-deep', '--accent-text', '--accent-fill', '--accent-solid', '--cta', '--grad-cta', '--accent-tint', '--rainbow', '--sig'];
function oshiId() { try { const v = +localStorage.getItem(OSHI_K); return v >= 1 && v <= 26 ? Math.floor(v) : 0; } catch (e) { return 0; } }
function oshiThemeOn() { try { return localStorage.getItem('sekai-oshi-theme') !== '0'; } catch (e) { return true; } }
const oshiUnit = id => id <= 4 ? 'ln' : id <= 8 ? 'mmj' : id <= 12 ? 'vbs' : id <= 16 ? 'wxs' : id <= 20 ? 'n25' : 'vs';
const oshiMq = (() => { try { return matchMedia('(prefers-color-scheme: dark)'); } catch (e) { return null; } })();
function oshiDark() {
  const c = root.classList, t = root.getAttribute('data-theme');
  if (c.contains('theme-dark') || c.contains('dark') || t === 'dark') return true;
  if (c.contains('theme-light') || t === 'light') return false;
  return !!(oshiMq && oshiMq.matches);
}
// 顏色小工具：WCAG 相對亮度與對比，往黑或往白一點一點混，直到對比夠
const ocRgb = h => { const x = parseInt(String(h).replace('#', ''), 16); return [x >> 16 & 255, x >> 8 & 255, x & 255]; };
const ocHex = a => '#' + a.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const ocLum = a => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const ocCon = (a, b) => { const x = ocLum(a), y = ocLum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const ocMix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function ocFit(hex, ref, want, toWhite) {
  const c = ocRgb(hex), r = ocRgb(ref), to = toWhite ? [255, 255, 255] : [0, 0, 0];
  for (let t = 0; t <= 1.0001; t += 0.02) { const m = ocMix(c, to, t); if (ocCon(m, r) >= want) return ocHex(m); }
  return ocHex(to);
}
// 主程式每次更新都會把 inline 的 --accent 拿掉（js/app.js 的 applyProps），所以寫成一段樣式表（!important 蓋過團體主題色與各版本的配色）
let oshiCss = null;
function oshiPaint(id) {
  if (!oshiCss) { oshiCss = document.createElement('style'); oshiCss.id = 'gx-oshi-theme'; document.head.appendChild(oshiCss); }
  if (!id) { if (oshiCss.textContent) oshiCss.textContent = ''; return; }
  const c = OSHI_COL[id] || '#33ccbb', dark = oshiDark(), v = {};
  if (dark) {   // 深色：卡片底 #172034（--card-2，比 --card 亮一點，算最差的情況）
    v['--accent'] = ocFit(c, '#172034', 4.5, true);
    v['--accent-deep'] = v['--accent-text'] = ocFit(c, '#172034', 6.5, true);
    v['--accent-fill'] = v['--accent-solid'] = v['--accent'];   // 深色主題的實心色用原色配深字（同 tokens.css）
    v['--cta'] = v['--grad-cta'] = ocFit(c, '#ffffff', 4.6, false);
    v['--accent-tint'] = ocHex(ocMix(ocRgb(c), ocRgb('#0e1629'), 0.78));
  } else {      // 淺色：頁面底 #f2f3f7
    v['--accent'] = ocFit(c, '#ffffff', 3.1, false);   // 3.1：轉成 #hex 四捨五入後仍 ≥ 3:1（非文字 UI，WCAG AA）
    v['--accent-deep'] = v['--accent-text'] = ocFit(c, '#f2f3f7', 4.8, false);
    v['--accent-fill'] = v['--accent-solid'] = v['--cta'] = v['--grad-cta'] = ocFit(c, '#ffffff', 4.6, false);
    v['--accent-tint'] = ocHex(ocMix(ocRgb(c), [255, 255, 255], 0.84));
  }
  v['--sig'] = v['--accent'];
  v['--rainbow'] = 'linear-gradient(90deg,' + [c, v['--accent'], v['--accent-deep'], v['--accent'], c].join(',') + ')';
  oshiCss.textContent = ':root{' + OSHI_VARS.map(k => k + ':' + v[k] + '!important').join(';') + '}';
}
const OSHI_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.2s-7.2-4.3-7.2-9.6A4.1 4.1 0 0 1 12 8.1a4.1 4.1 0 0 1 7.2 2.5c0 5.3-7.2 9.6-7.2 9.6z"/></svg>';
function oshiBtn() {
  const o = oshiId();
  return '<button type="button" class="nsw-oshi" data-oshi="1">' + (o ? '<img src="/img/gx/sd_' + o + '.webp" alt="" width="26" height="26">' : OSHI_IC) + '<span>' + swTr('我的推角') + '</span></button>';
}
function oshiOpen(id) {
  if (!APP) return;
  import(new URL('/js/oshi.js?v=50af750037', location.origin).href).then(m => m.open(APP, id)).catch(() => {});
}
/* 首頁可註冊區塊：延遲載入的模組呼叫 window.scHomeReg(id, 名稱)，把自己的區塊 id 接在 app.HOME_BLOCKS 後面 ——
   「自訂首頁」的版面清單就會列出它（可排序、可隱藏），renderVals 也會算出 homeOrd[id]／homeShow[id]；
   區塊本身由那個模組自己畫進首頁的直欄容器（用 CSS order 排位置），不改 app.html 的首頁排版。同一個 id 只會加一次。 */
window.scHomeReg = (id, name) => {
  if (!APP || !Array.isArray(APP.HOME_BLOCKS) || APP.HOME_BLOCKS.some(b => b[0] === id)) return;
  APP.HOME_BLOCKS = APP.HOME_BLOCKS.concat([[id, name]]);
  try { APP.setState({ homeRegV: Date.now() }); } catch (e) {}
};
// 首頁的「推角」小卡（js/oshi-home.js，區塊 id＝oshi）：有推角才載；開站閒下來或剛選了推角時
let oshiHomeOn = false;
function oshiHome() {
  if (oshiHomeOn || !APP || !oshiId()) return;
  oshiHomeOn = true;
  import(new URL('/js/oshi-home.js?v=834d88d93a', location.origin).href).then(m => m.mount(APP)).catch(() => { oshiHomeOn = false; });
}
// 有排定的提醒才在開站時載 js/oshi.js（大多數人沒有，不多抓）
function oshiBoot() {
  let s = null; try { s = JSON.parse(localStorage.getItem(OSHI_ALARM_K) || 'null'); } catch (e) {}
  if (s && ((s.tm && s.tm.end) || (s.al && s.al.on) || (s.ev && s.ev.on)))
    import(new URL('/js/oshi.js?v=50af750037', location.origin).href).then(m => m.resume(APP)).catch(() => {});
}
function oshiInit() {
  const css = document.createElement('style'); css.id = 'gx-oshi-css';
  css.textContent = '.nsw-oshi{display:flex;align-items:center;gap:8px;width:calc(100% + 20px);margin:4px -10px 0;padding:8px 10px;min-height:40px;border:0;border-top:1px solid var(--border);border-radius:0 0 var(--r-md) var(--r-md);background:transparent;color:var(--accent-deep,var(--accent));font:inherit;font-size:13px;font-weight:800;text-align:left;cursor:pointer}'
    + '.nsw-oshi:hover{background:color-mix(in oklab,var(--accent) 9%,transparent)}.nsw-oshi svg{width:18px;height:18px;flex:none}.nsw-oshi img{width:26px;height:26px;flex:none;object-fit:contain;margin:-4px 0}.nsw-oshi span{flex:1}'
    + '.nsw-oshi:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}';
  document.head.appendChild(css);
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest && e.target.closest('[data-oshi]');
    if (!t) return;
    e.preventDefault();
    swOpen(null, false);
    try { if (APP && APP.state && APP.state.sheet) APP.setState({ sheet: false }); } catch (x) {}   // 手機「更多」裡點的：先收起來
    oshiOpen(+t.getAttribute('data-oshi-id') || 0);
  });
  // 推角換了（本頁或別的分頁）：重算主題、更新快速開關面板上的 Q 版
  const re = () => { cur = null; apply(); swFill(true); };
  addEventListener('sekai-oshi', re);
  addEventListener('storage', e => { if (e.key === OSHI_K || e.key === 'sekai-oshi-theme') re(); });
  addEventListener('sekai-oshi', oshiHome);
  if (oshiMq) { try { oshiMq.addEventListener('change', () => apply()); } catch (e) { try { oshiMq.addListener(() => apply()); } catch (x) {} } }
}

/* 開站減負：主程式第一次 render 就會叫 boot()，以前十幾個模組在首頁剛畫出來、活動資料剛回來的那一兩秒一起下載、執行、掃 DOM，
   跟首頁搶主執行緒（慢手機上開機畫面因此晚收掉）。不影響第一眼畫面的（震動、術語小問號、高畫質封面、全站搜尋、
   YouTube 小連結、回報問題）改成「瀏覽器閒下來，或使用者第一次按下／打字」才載，先到先算；每個都只載一次。
   會改到第一次畫面內容的（浮動層、錯誤訊息、播放器、新功能卡片、分頁籤、歌曲搜尋、收集室邊框）照舊立刻載。 */
const LATER = [];
let laterOn = false;
function laterRun() {
  if (laterOn) return; laterOn = true;
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) removeEventListener(ev, laterRun, true);
  for (const f of LATER.splice(0)) { try { f(); } catch (e) {} }
}
function later(f) {
  if (laterOn) { try { f(); } catch (e) {} return; }
  LATER.push(f);
  if (LATER.length > 1) return;
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, laterRun, { capture: true, passive: true });
  if (window.requestIdleCallback) requestIdleCallback(laterRun, { timeout: 4000 }); else setTimeout(laterRun, 2500);
}

/* 換頁加速：頁面模板（templates/<頁>.html）以前要點下去才抓，換頁時多等一趟網路（冷開站約 0.3 秒）。
   開站閒下來後，把畫面上看得到的入口（[data-p]）對應的模板先抓好、直接放進 dc 執行環境的模板表
   （window.__dcTpl，跟 js/app.js 的 loadTpl 存同一個地方），之後點進那一頁不必等網路、也少一次重畫；
   手指按下或滑鼠移到入口上時也先抓那一頁。模板網址（含 ?v= 戳記）從殼層模板原文的
   <sc-if value="{{ isXxx }}"><sc-tpl src=…> 對出來，這裡不寫死；對不到的頁照舊進頁才抓。
   省流量模式與 2G 不做閒置預抓（按下時的那一頁照抓），每次開站閒置預抓最多 6 個。 */
let TPL = null;
const tplGot = new Set();
function tplSrc(p) {
  if (!TPL) {
    TPL = {};
    try {
      const name = typeof window.__dcRootName === 'function' ? window.__dcRootName() : 'Root';
      const src = typeof window.__dcTemplateSource === 'function' ? String(window.__dcTemplateSource(name) || '') : '';
      const re = /<sc-if value="\{\{\s*is([A-Za-z0-9]+)\s*\}\}"[^>]*>\s*<sc-tpl src="([^"]+)"/g;
      let m; while ((m = re.exec(src))) TPL[m[1].toLowerCase().replace(/(?:pg|page)$/, '')] = m[2];
    } catch (e) {}
  }
  const k = String(p || '').toLowerCase();
  return TPL[k] || (/^hub/.test(k) ? TPL.hub : '') || '';
}
/* now：手指已經按下去、接著就是 click 換頁 —— 直接交給主程式的 loadTpl（window.__dcTplLoad），
   換頁那次 render 要模板時拿到的是同一個請求，不會再抓一次；其他（閒置、滑鼠移過、鍵盤移到）安靜地抓、不重畫 */
function tplWarm(p, now) {
  const src = tplSrc(p), reg = window.__dcTpl || (window.__dcTpl = {});
  if (!src || tplGot.has(src) || reg[src] != null) return false;
  tplGot.add(src);
  if (now && typeof window.__dcTplLoad === 'function') { try { window.__dcTplLoad(src); } catch (e) {} return true; }
  fetch(src).then(r => (r.ok ? r.text() : null)).then(t => { if (t != null && reg[src] == null) reg[src] = t; }).catch(() => {});
  return true;
}
function tplBoot() {
  const intent = e => { const t = e.target && e.target.closest && e.target.closest('[data-p]'); if (t) tplWarm(t.getAttribute('data-p'), e.type === 'pointerdown'); };
  addEventListener('pointerdown', intent, { capture: true, passive: true });
  addEventListener('mouseover', intent, { passive: true });
  addEventListener('focusin', intent);
  const c = navigator.connection;
  if (c && (c.saveData || /2g/.test(c.effectiveType || ''))) return;
  const go = () => {
    let n = 0;
    for (const el of document.querySelectorAll('[data-p]')) {
      if (n >= 6) break;
      if (!el.getClientRects().length) continue;   // 收起來、看不到的入口不抓
      if (tplWarm(el.getAttribute('data-p'))) n++;
    }
  };
  const idle = window.requestIdleCallback || (f => setTimeout(f, 1500));
  setTimeout(() => idle(go, { timeout: 8000 }), 3000);
  setTimeout(() => idle(modalWarm, { timeout: 10000 }), 4500);
}
/* 彈窗的模板（templates/m-*.html：歌曲／圖鑑／卡池詳情、⌘K、小幫手面板、手機「更多」…）：2026/12 從殼層 app.html 搬出來，
   首屏少了約 23 KB（gzip）。點開時才抓會先閃一下「載入中」，所以開站閒下來後全部先抓好（合計約 25 KB，省流量模式不抓） */
function modalWarm() {
  try {
    const name = typeof window.__dcRootName === 'function' ? window.__dcRootName() : 'Root';
    const src = typeof window.__dcTemplateSource === 'function' ? String(window.__dcTemplateSource(name) || '') : '';
    const reg = window.__dcTpl || (window.__dcTpl = {}), re = /<sc-tpl src="(templates\/m-[\w-]+\.html\?v=[0-9a-f]+)"/g;
    let m; while ((m = re.exec(src))) {
      const u = m[1];
      if (tplGot.has(u) || reg[u] != null) continue;
      tplGot.add(u);
      fetch(u).then(r => (r.ok ? r.text() : null)).then(t => { if (t != null && reg[u] == null) reg[u] = t; }).catch(() => {});
    }
  } catch (e) {}
}

/* js/app.js 開站後呼叫：交給播放器（js/amp.js）掛上主程式 */
export function boot(app) {
  if (APP) return; APP = app;
  if (window.name === 'sekai-offrec') return;   // 「下載整個圖鑑」在畫面外開的 iframe（js/offdex.js）：只要頁面自己抓資料，不掛播放器、桌寵、問卷這些
  swFill(true); oshiBoot(); later(oshiHome);
  try { tplBoot(); } catch (e) {}
  import(new URL('/js/overlay.js?v=6fd13034ae', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 浮動層協調：彈窗排隊（一次一個、一次造訪最多兩個）＋底部浮動元件自動錯開
  // 錯誤訊息（講清楚原因＋重試／回報）與離線提示：包住主程式的 _toast，主程式本身不加字
  const em = import(new URL('/js/errmsg.js?v=b1623a0061', location.origin).href).then(m => { m.mount(app); return m; });
  em.catch(() => {});
  later(() => import(new URL('/js/haptics.js?v=0de3cb50b2', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 震動回饋：語意化（選取／開關／成功／錯誤…）、節流、設定頁「震動回饋」；app._haptic 改由它接手
  import(new URL('/js/amp.js?v=95a490b8d8', location.origin).href).then(m => { AMP = m; m.mount(app); if (!swOn('amp')) m.setEnabled(false); }).catch(() => {});
  later(() => import(new URL('/js/gloss.js?v=a198f35c1a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 術語後面的小問號（點了跳出一句話解釋，不換頁）
  import(new URL('/js/guide.js?v=1068cfb914', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 新手導引：卡池「該抽哪個」、角色詳情的推薦卡與劇情入口、首頁「你上次看到這裡」
  import(new URL('/js/amp.js?v=95a490b8d8', location.origin).href).then(m => { AMP = m; m.mount(app); if (!swOn('amp')) m.setEnabled(false); }).catch(() => {});
  import(new URL('/js/guide.js?v=1068cfb914', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 新手導引：卡池「該抽哪個」、角色詳情的推薦卡與劇情入口、首頁「你上次看到這裡」
  import(new URL('/js/amp.js?v=95a490b8d8', location.origin).href).then(m => { AMP = m; m.mount(app); if (!swOn('amp')) m.setEnabled(false); }).catch(() => {});
  later(() => import(new URL('/js/gloss.js?v=a198f35c1a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 術語後面的小問號（點了跳教學）
  import(new URL('/js/uxfix.js?v=a5010cae7f', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 介面細節：計算中心數字欄範圍提示、設定頁分類跳轉標出目前區段、不存在網址的提示、後台限管理員、頁首小圖示載不到時換站徽
  later(() => import(new URL('/js/hires.js?v=e3338d3937', location.origin).href).then(m => m.mount()).catch(() => {}));   // 放大顯示的歌曲封面換高畫質原圖
  import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 歌曲搜尋也比對中文譯名、英文名、暱稱與羅馬拼音
  later(() => import(new URL('/js/gsearch.js?v=82b87b6c0a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 全站搜尋（頁首搜尋／⌘K）：分組、譯名、羅馬拼音、繁簡互通、最近搜尋
  later(() => import(new URL('/js/gsearch.js?v=82b87b6c0a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 全站搜尋（頁首搜尋／⌘K）：分組、譯名、羅馬拼音、繁簡互通、最近搜尋
  later(() => import(new URL('/js/gsearch.js?v=82b87b6c0a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 全站搜尋（頁首搜尋／⌘K）：分組、譯名、羅馬拼音、繁簡互通、最近搜尋
  later(() => import(new URL('/js/gsearch.js?v=82b87b6c0a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 全站搜尋（頁首搜尋／⌘K）：分組、譯名、羅馬拼音、繁簡互通、最近搜尋
  import(new URL('/js/colframe.js?v=9ca26dbe44', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 收集室邊框分頁：依活動分組＋預覽圖
  import(new URL('/js/mine.min.js?v=011bbd9d88', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 收藏延伸：卡池 PU 持有對照與結束提醒、卡片比較與綜合力、服裝來源、收集率圓環圖與 JSON 匯出入、角色串連、抽卡紀錄
  import(new URL('/js/mine.min.js?v=011bbd9d88', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 收藏延伸：卡池 PU 持有對照與結束提醒、卡片比較與綜合力、服裝來源、收集率圓環圖與 JSON 匯出入、角色串連、抽卡紀錄
  import(new URL('/js/cdgrow.min.js?v=7c2b0b3d15', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 卡片詳情的培育試算、同一期與同角色的卡
  /* 日服現況（日服模式的首頁）的「新曲」封面：點了開那首歌的詳情。模板上是 onSongDetail（設 songId），
     但那一頁沒載曲庫、詳情視窗會是空的 —— 這裡先接手：載好曲庫再開；曲庫裡真的沒有這首就到歌曲清單用曲名搜 */
  document.addEventListener('click', e => {
    const el = e.target && e.target.closest && e.target.closest('.jn-song[data-id]'); if (!el || !APP || e.target.closest('a')) return;   // 封面上的 YouTube 小連結照常開
    e.stopPropagation(); e.preventDefault();
    const id = +el.dataset.id, t = el.getAttribute('data-t') || '', has = () => (APP.state.songs || []).some(x => x.id === id);
    const open = () => { if (has()) { try { APP.loadSongBpm(); APP.loadSongMeta(); } catch (er) {} APP.setState({ songId: id }); } else { APP.go('songs'); APP.setState({ sq: t, sp: 1 }); } };
    if (has()) return open();
    Promise.resolve(APP.loadSongs()).catch(() => {}).then(() => { let n = 0; const w = () => (has() || ++n > 40 || !APP.state.songLoad) ? open() : setTimeout(w, 150); w(); });
  }, true);
  later(() => import(new URL('/js/ytlink.js?v=3431cd2af4', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 全站歌曲旁的 YouTube 小連結、歌曲詳情的 YouTube 按鈕
  // 離線使用面板（設定頁「離線使用」、離線提示上的「哪些頁可以用」都帶 data-offdex）：按了才載 js/offdex.js
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-offdex]'); if (!b) return;
    e.preventDefault();
    import(new URL('/js/offdex.js?v=f72e95f190', location.origin).href).then(m => m.open(APP)).catch(() => { try { APP._toast(swTr('目前離線，這個功能還沒存到這台裝置')); } catch (er) {} });
  });
  // 劇情閱讀器標題列的「廣播劇」按鈕（模板上的 data-drama）：第一次按才載 js/drama.js
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-drama]'); if (!b) return;
    e.preventDefault();
    import(new URL('/js/drama.js?v=75152216b0', location.origin).href).then(m => m.open(APP)).catch(e => em.then(m => m.show(e, { what: '廣播劇', module: true }))
      .catch(() => { try { APP._toast(swTr('廣播劇載入失敗，請檢查網路後再試一次。')); } catch (er) {} }));
  });
  petSync();
  later(() => import(new URL('/js/report.js?v=28cae2528a', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 站內「回報問題」：表單、診斷資訊收集、後台「使用者回報」分頁
  later(() => import(new URL('/js/siteann.js?v=265f330c21', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 站內公告橫幅（依伺服器、語言）＋後台「站內公告」分頁
  import(new URL('/js/tips.js?v=9e0cd85b9a', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 新功能小提示（播放器曲庫、劇情閱讀器、練歌房、快速開關旁的小氣泡）＋首頁「這週新功能」卡片
  import(new URL('/js/rate.js?v=611802748f', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 全站滿意度評分：常來的人才自動問一次（js/overlay.js 排隊、低優先）、快速開關「給網站評分」、後台「滿意度」分頁
  import(new URL('/js/a11y.js?v=cb49eb4cba', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 無障礙：換頁後焦點移到頁名 h1＋aria-live 念頁名、側欄方向鍵移動（一個 Tab 停點）、區塊標題標成第 2 層標題
  import(new URL('/js/tabbar.js?v=189532b8ae', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 分頁籤不再橫滑：全部列出（手機格子＋「目前：○○ 切換」收合條）、圖示、分組（.subtabs、後台分頁、data-tabbar）
  import(new URL('/js/tips.js?v=9e0cd85b9a', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 新功能小提示（播放器曲庫、劇情閱讀器、練歌房、快速開關旁的小氣泡）＋首頁「這週新功能」卡片
  import(new URL('/js/tabbar.js?v=189532b8ae', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 分頁籤不再橫滑：全部列出（手機格子＋「目前：○○ 切換」收合條）、圖示、分組（.subtabs、後台分頁、data-tabbar）
  import(new URL('/js/tips.js?v=9e0cd85b9a', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 新功能小提示（播放器曲庫、劇情閱讀器、練歌房、快速開關旁的小氣泡）＋首頁「這週新功能」卡片
  import(new URL('/js/rate.js?v=611802748f', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 全站滿意度評分：常來的人才自動問一次（js/overlay.js 排隊、低優先）、快速開關「給網站評分」、後台「滿意度」分頁
  import(new URL('/js/a11y.js?v=cb49eb4cba', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 無障礙：換頁後焦點移到頁名 h1＋aria-live 念頁名、側欄方向鍵移動（一個 Tab 停點）、區塊標題標成第 2 層標題
  import(new URL('/js/mobdb.js?v=4b8bd868b6', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 手機精簡（圖鑑與內容）：篩選底部面板與條件計數、長說明收合、詳情彈窗分頁籤（樣式在 css/polish.css）
  import(new URL('/js/mobdb.js?v=4b8bd868b6', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 手機精簡（圖鑑與內容）：篩選底部面板與條件計數、長說明收合、詳情彈窗分頁籤（樣式在 css/polish.css）
  later(() => import(new URL('/js/listnav.js?v=863e09c6dc', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 長列表（歌曲、卡片、榜線資料庫）的索引跳轉與「回到列表頂端」
  import(new URL('/js/tabbar.js?v=189532b8ae', location.origin).href).then(m => m.mount(app)).catch(() => {});   // 分頁籤不再橫滑：全部列出（手機格子＋「目前：○○ 切換」收合條）、圖示、分組（.subtabs、後台分頁、data-tabbar）

  later(() => import(new URL('/js/hcfg.js?v=8b218e6d3f', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 自訂首頁：按住把手拖曳排序區塊
  later(() => import(new URL('/js/swup.js?v=19082681d2', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // 有新版本（sw.js 換了）：底部浮出「點一下重新整理」
  later(() => import(new URL('/js/vitals.js?v=876250177e', location.origin).href).then(m => m.mount(app)).catch(() => {}));   // Web Vitals（LCP／CLS／INP）匿名回報到 /t，後台與說明頁看中位數與 p75

  /* 衝榜與活動工具（時速監控、目標線、控分精準 P、持卡組隊、車隊試算與班表匯出…）：進到這幾頁才載 js/race.min.js */
  const raceTry = () => { if (!/^(rank|analysis|event|calc|car)$/.test((app.state && app.state.page) || '')) return false; import(new URL('/js/race.min.js?v=ff760784a2', location.origin).href).then(m => m.mount(app)).catch(() => {}); return true; };
  if (!raceTry()) { const iv = setInterval(() => { if (raceTry()) clearInterval(iv); }, 1500); }
  if (window.__atest) setTimeout(() => import(new URL('/js/audiotest.js?v=b8b497825d', location.origin).href).then(m => m.run(app)).catch(() => {}), 1500);   // 播放診斷（iPad 播不出聲時用）
}

function init() {
  if (window.__gxInit) return; window.__gxInit = 1;
  const st = document.createElement('style'); st.id = 'gx-css'; st.textContent = CSS; document.head.appendChild(st);
  swInit(); oshiInit(); apply(); guardSave();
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
