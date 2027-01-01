/* ---------- 浮動層協調（js/gx.js 的 boot() 開站後才載這支；主程式沒有預算） ----------
   手機畫面常常同時冒出一堆東西：歡迎引導、語言提示、首頁問卷、新功能卡、小幫手泡泡，底下還擠著導覽列、播放列、客服鈕、
   桌寵、推角鬧鐘卡、toast。這支做兩件事，都不改 js/app.js：

   一、彈窗排隊（「要使用者處理的」視窗或提示）
     · 同時間只顯示一個；前一個關掉（或使用者完成）隔 0.7 秒才出下一個。
     · 優先順序：歡迎引導（100）> 語言提示（90）> 首頁問卷入口（80）> 其他提示（角色選擇 40、小幫手泡泡 35、這週新功能 31、新功能 30、新功能小提示 25、App 推薦 20）。
     · 情境提示（ctx，js/tips.js 的新功能小提示）是使用者剛打開某個元件才出的：排在頁面卡片前面，正在顯示的卡片先收起來、之後放回來。
     · 同一次造訪（sessionStorage，一個分頁一次）自動跳出的最多 2 個，其他延到下次：
       語言提示、小幫手泡泡原本跳過就記「看過了」，延後的會把那個記號拿掉，下次開站才會再出。
     · 使用者自己點開的（設定頁的「重看引導」等）不排隊、不算數；開著的時候自動提示先等。
     · 開場動畫、待機畫面、全螢幕播放器、詳情視窗等開著時，自動提示先等它們關掉。
     接法：
       · 引導（state.guide）、語言提示（state.langHint）、小幫手泡泡（state.hpTip）：包住主程式的 setState，
         計時器自動打開的那一下先攔下來排隊，輪到了再替它打開；關掉（值變回空）就換下一個。
       · 首頁上的卡片（.sv-entry 問卷、.spot 角色選擇／新功能／App 推薦、.tw-week 這週新功能）：在 DOM 上加 data-ov-hold 先藏起來，輪到才露出；
         「這週新功能」在的時候，舊的單張新功能卡不排隊（js/tips.js 也會把它藏起來），免得首頁同時兩張新功能卡；
         卡片從 DOM 消失（按了、關了、換頁）就算處理完。快速開關關掉的問卷入口不算。
     給之後的「新功能小提示」用：
       import(new URL('/js/overlay.js', location.origin).href)   // 版本戳記由 tools/stamp-assets.py 補；或用 APP._overlay、window.sekaiOverlay
       const h = overlay.request({
         id: 'tip-xxx',            // 必填，同一個 id 同時只會排一次；也是「這次造訪出過了沒」的記號
         priority: 20,             // 越大越先；其他提示建議 10–40
         show() { ... },           // 輪到時呼叫：把提示畫出來
         hide() { ... },           // 選填：被更優先的蓋掉時呼叫（passive 才會被蓋掉）
         defer() { ... },          // 選填：這次造訪額度用完、延到下次時呼叫（例如把「看過了」的記號拿掉）
         valid() { return true },  // 選填：輪到時再問一次還要不要出（例如已經換頁了就回 false）
         passive: false,           // 選填：true＝頁面裡的卡片這類可以被更優先的提示暫時收起、之後再放回來
         ctx: false,               // 選填：true＝情境提示（使用者剛打開的元件旁邊的小提示）：排在頁面卡片前面
         inside: '.amp-full',      // 選填：提示畫在這個全螢幕層裡面（播放器、手機「更多」）：它開著不算擋住這個提示
       });
       // 使用者關掉或完成時一定要呼叫，下一個才會出來：
       h.done();                   // 或 overlay.done('tip-xxx')；還沒輪到就不要了用 h.cancel()

   二、底部浮動元件自動錯開
     · 量出實際存在、看得到的底部固定元件，依序往上疊、不互相覆蓋：
         手機導覽列 .dock-bar、迷你播放列 .amp-mini（不動，當地基）→ 客服鈕 .hp-fab → 小幫手泡泡 .hp-tip → 排行榜重新載入鈕 →
         回頂鈕 → 語言提示 .lang-hint → toast → 推角鬧鐘卡 .os-alert → 唱片 .amp-mini.disc → 桌寵 .pet
       後面的跟前面的重疊才往上抬，抬多少放在根元素的 CSS 變數（--ov-fab、--ov-top…），樣式用 margin 套上去：
       不碰 translate（iOS 收鍵盤的 vv-fix／vv-gap 補位、客服鈕往下捲收起都用 translate），也不碰各元件自己算的 bottom／top。
     · 貼左邊的排行榜重新載入鈕、語言提示：寬螢幕先往右讓開左側欄（--ov-rlx、--ov-lhx，用 margin-left），手機再往上疊到播放列上面。
     · 唱片和桌寵可以拖、會吸附邊緣：使用者拖到哪就停哪，只有真的蓋到別的元件才抬開；按下去的那一刻把抬高量收回位置裡，不會跳。
     · 快速開關關掉的元件（display:none）、鍵盤打開時收起來的導覽列與播放列都量不到，自然不算；鍵盤開著時不重算。
     · 另外提供 --ov-bottom（底部導覽列／播放列佔掉的高度，含間距；沒有就是 0）與 --ov-right（右下角客服鈕佔掉的寬度），
       之後新的浮動元件可以直接用：bottom:calc(var(--ov-bottom,0px) + 12px)。 */

const root = document.documentElement;
let A = null, raw = null;

/* ================= 一、彈窗排隊 ================= */
const SK = 'sekai-ov', MAX = 1, GAP = 700;
/* 一次造訪最多一個主動提示（以前兩個：引導關掉馬上又跳問卷）。例外：英日瀏覽器先問語言，選完接著開引導，算同一個「第一次來」的流程。
   語言提示排在引導前面：英文瀏覽器的人以前先看到四步全中文的引導，關掉才問要不要切英文 */
const PR = { lang: 110, guide: 100, ann: 95, survey: 80, roles: 40, hptip: 35, last: 33, week: 31, spot: 30, app: 20 };
const BLOCK = '#boot,#sc-intro,.sb[role=dialog],.oshi[role=dialog],.sv[role=dialog],.amp-full,.hp-panel,.more-sheet,.cmdk,.modal';
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };
const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} return null; };
/* 第幾次造訪（js/rate.js 記的 vis；這個分頁還沒被它算進去就 +1）。第一次來只出引導與語言提示，問卷卡、新功能提示延到下次 */
let FIRST = null;
function firstVisit() {
  if (FIRST != null) return FIRST;
  let v = 0; try { v = +(JSON.parse(ls('sekai-rate') || '{}').vis) || 0; } catch (e) {}
  FIRST = v + (ss('sekai-rate-s') ? 0 : 1) <= 1 && !ls('sekai-guide-hide') && !ls('sekai-hp-tip') && !ls('sekai-survey-later');
  return FIRST;
}
const FIRST_OK = ['guide', 'lang'];
function sess() { try { const o = JSON.parse(ss(SK) || 'null'); if (o && Array.isArray(o.ids)) return Object.assign({ n: 0, def: [] }, o); } catch (e) {} return { n: 0, ids: [], def: [] }; }
const sessSave = o => ss(SK, JSON.stringify(o));

let active = null, gapUntil = 0, pumpT = 0;
const queue = new Map();        // id → item（還沒輪到）
const ext = new Set();          // 使用者自己打開的（不排隊、不算數）：開著時自動提示先等
const pend = {};                // 開站時「應該快要出現」的高優先提示：{ id: { p, until } }，在 until（performance.now）之前低優先的先等

const quotaFull = id => { const s = sess(); return (s.n >= MAX || (firstVisit() && !FIRST_OK.includes(id))) && !s.ids.includes(id); };
// 擋住這個提示的全螢幕層：提示自己就畫在裡面的（inside，例如播放器曲庫裡的小提示）不算
const blockedFor = (it, bl) => bl.some(el => !(it.inside && el.matches(it.inside)));
// 誰先：情境提示（ctx）排在頁面卡片（passive）前面（使用者剛打開那個元件，卡片晚點再出也不要緊）；其他照優先順序
const before = (x, it) => !it || (x.ctx && it.passive) || (!(it.ctx && x.passive) && x.priority > it.priority);
function pendHigher(p) {
  const now = performance.now(); let wait = 0;
  for (const k of Object.keys(pend)) {
    const x = pend[k];
    if (now >= x.until) { delete pend[k]; if (k === 'lang') ls('sekai-ov-lh', '1'); continue; }   // 時間過了還沒來：這次不會來了
    if (x.p > p) wait = Math.max(wait, x.until - now);
  }
  return wait;
}
function later(ms) { clearTimeout(pumpT); pumpT = setTimeout(pump, Math.max(16, ms)); }

function pump() { pump0(); syncHold(); }
function pump0() {
  if (active) return;
  const now = Date.now();
  if (now < gapUntil) return later(gapUntil - now);
  if (ext.size > 0) return later(600);
  const bl = [...document.querySelectorAll(BLOCK)];
  for (;;) {
    let it = null, wait = false;
    for (const x of queue.values()) {
      if (blockedFor(x, bl) || (x.ready && !safe(x.ready, true))) { wait = true; continue; }
      if (before(x, it)) it = x;
    }
    if (!it) { if (wait) later(600); break; }
    if (it.valid && !safe(it.valid, true)) { queue.delete(it.id); continue; }
    const w = pendHigher(it.priority);
    if (w) { later(w + 30); break; }
    const s = sess(), chain = it.id === 'guide' && s.ids.length === 1 && s.ids[0] === 'lang';   // 語言提示之後的引導：同一個流程，不另算
    if (!s.ids.includes(it.id) && !chain && !it.free) {
      if (s.n >= MAX || (firstVisit() && !FIRST_OK.includes(it.id))) {   // 這次造訪的額度用完：延到下次
        queue.delete(it.id);
        if (!s.def.includes(it.id)) { s.def.push(it.id); sessSave(s); }
        safe(it.defer);
        continue;
      }
      s.n++; s.ids.push(it.id); sessSave(s); it.counted = true;
    }
    queue.delete(it.id);
    active = it;
    safe(it.show);
    break;
  }
}
function safe(fn, dflt) { try { return fn ? fn() : dflt; } catch (e) { return dflt; } }

/* 排隊。回傳 { done, cancel }。已經在顯示或已經在排的同一個 id 不會重複排 */
export function request(o) {
  if (!o || !o.id) return { done() {}, cancel() {} };
  const it = Object.assign({ priority: 10, passive: false }, o, { counted: false });
  const h = { done: () => done(it.id), cancel: () => cancel(it.id) };
  if ((active && active.id === it.id) || queue.has(it.id)) return h;
  if (!it.free && sess().def.includes(it.id)) { safe(it.defer); return h; }   // 這次造訪已經延到下次了
  queue.set(it.id, it);
  // 正在顯示的是頁面卡片（passive），新來的是更優先的提示、或使用者剛打開的元件旁的情境提示（ctx）：卡片先收起來回去排隊（這次不算數）
  if (active && active.passive && !it.passive && (it.priority > active.priority || it.ctx)) {
    const a = active; active = null;
    safe(a.hide);
    if (a.counted) { const s = sess(); s.n = Math.max(0, s.n - 1); s.ids = s.ids.filter(x => x !== a.id); sessSave(s); a.counted = false; }
    queue.set(a.id, a);
    gapUntil = 0;
  }
  pump();
  return h;
}
/* 使用者關掉或完成：換下一個 */
export function done(id) {
  if (active && active.id === id) { active = null; gapUntil = Date.now() + GAP; later(GAP); }
  else queue.delete(id);
  syncHold();
}
export function cancel(id) { queue.delete(id); if (active && active.id === id) done(id); }
/* 除錯／測試用：目前的狀態 */
export function state() { const s = sess(); return { active: active && active.id, queue: [...queue.keys()], ext: [...ext], shown: s.ids.slice(), n: s.n, deferred: s.def.slice(), pending: Object.keys(pend) }; }

/* ---- 主程式 state 管的三個：引導、語言提示、小幫手泡泡 ---- */
const SKEYS = [
  { k: 'guide', id: 'guide', on: v => !!v },
  { k: 'langHint', id: 'lang', on: v => !!v },
  { k: 'hpTip', id: 'hptip', on: v => v === true },
];
const last = {};
const userEv = () => { const e = window.event; return !!(e && e.isTrusted && /^(click|pointerup|pointerdown|mouseup|touchend|keydown|keyup|submit|change|input)$/.test(e.type)); };
function setRaw(patch) { raw.call(A, patch); watch(); }
// 打開那一刻之外的記號：延後的提示把「看過了」拿掉，下次開站才會再出
const unseen = {
  lang: () => { ls('sekai-lang-hint', null); ls('sekai-ov-lh', null); },
  hptip: () => setTimeout(() => ls('sekai-hp-tip', null), 0),   // 主程式是 setState 之後才寫記號
};
const seen = { lang: () => { ls('sekai-lang-hint', '1'); ls('sekai-ov-lh', '1'); }, hptip: () => ls('sekai-hp-tip', '1'), guide: () => ss('sekai-ov-g', '1') };
function stateItem(id, k, val) {
  delete pend[id];
  let tipT = 0;
  return {
    id, priority: PR[id],
    show() {
      if (seen[id]) seen[id]();
      setRaw({ [k]: val });
      if (id === 'hptip') {   // 輪到才出的泡泡：主程式原本的自動收起可能已經跑完了，這裡自己收（6 秒或一捲動）
        const off = () => { removeEventListener('scroll', off); clearTimeout(tipT); if (A.state.hpTip) setRaw({ hpTip: false }); };
        setTimeout(() => addEventListener('scroll', off, { passive: true }), 400); tipT = setTimeout(off, 6000);
      }
    },
    defer() { if (unseen[id]) unseen[id](); },
    // 小幫手泡泡指著客服鈕：客服鈕沒顯示（手機收進「更多」、快速開關關掉）就不出，也不佔這次造訪的額度
    valid: id === 'hptip' ? () => { const f = document.querySelector('.hp-fab'); return !f || f.getClientRects().length > 0; } : null,
  };
}
function filter(u) {
  let out = u;
  for (const { k, id, on } of SKEYS) {
    if (!(k in u) || !on(u[k]) || on(A.state[k])) continue;   // 只管「從關到開」的那一下
    if (userEv()) { ext.add(id); if (seen[id]) seen[id](); continue; }   // 使用者自己點開的：直接開、不算數
    if (out === u) out = Object.assign({}, u);
    const val = out[k]; delete out[k];
    if (unseen[id]) unseen[id]();   // 先當作沒看過；真的輪到時 show() 再記
    request(stateItem(id, k, val));
  }
  return out;
}
function watch() {
  for (const { k, id, on } of SKEYS) {
    const v = on(A.state[k]);
    if (v === last[k]) continue;
    last[k] = v;
    if (v) { if (id === 'guide') ss('sekai-ov-g', '1'); if (id === 'lang') ls('sekai-ov-lh', '1'); delete pend[id]; continue; }
    if (ext.delete(id)) { later(GAP); continue; }
    if (active && active.id === id) done(id);
  }
}
function hookState() {
  raw = A.setState;
  A.setState = function (u, cb) {
    if (u && typeof u === 'object' && !Array.isArray(u)) { try { u = filter(u); } catch (e) {} }
    const r = raw.call(this, u, cb);
    try { watch(); } catch (e) {}
    return r;
  };
  // 這支載進來之前就已經開著的：最優先的那個當作「正在顯示」，其他收起來排隊
  const open = SKEYS.filter(x => x.on(A.state[x.k])).sort((a, b) => PR[b.id] - PR[a.id]);
  open.forEach((x, i) => {
    last[x.k] = true;
    if (i === 0) { const s = sess(); if (!s.ids.includes(x.id)) { s.n++; s.ids.push(x.id); sessSave(s); } active = Object.assign(stateItem(x.id, x.k, A.state[x.k]), { counted: true }); if (seen[x.id]) seen[x.id](); }
    else { const val = A.state[x.k]; raw.call(A, { [x.k]: x.k === 'langHint' ? '' : x.k === 'guide' ? null : false }); last[x.k] = false; if (unseen[x.id]) unseen[x.id](); request(stateItem(x.id, x.k, val)); }
  });
  SKEYS.forEach(x => { if (!(x.k in last)) last[x.k] = x.on(A.state[x.k]); });
}
// 開站時「快要出現」的：引導在開站約 0.9 秒、語言提示約 2.6 秒才跳，在那之前低優先的先等，免得問卷卡先出來又被收掉
function predict() {
  const now = performance.now();
  const nav = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
  if (/^(en|ja)/.test(nav) && !ls('sekai-lang') && ls('sekai-lang-hint') && !ls('sekai-ov-lh') && !A.state.langHint && now < 6500) pend.lang = { p: PR.lang, until: 6500 };
}

/* ---- 首頁的卡片：問卷入口、角色選擇、新功能、App 推薦 ---- */
const CARDS = [
  // 精簡模式（html.cmp，手機預設）：站內公告橫幅（js/siteann.js）與「你上次看到這裡」（js/guide.js）也排進同一列隊，畫面上同時只有一個提示。
  // free：不算這次造訪的額度、也不延到下次 —— 只是排隊等前一個關掉
  { id: 'ann', sel: '.sc-page > .sa-bar', free: true, off: () => !root.classList.contains('cmp') },
  // （同一輪掃到的卡片照這個表的順序排隊，所以優先的放前面）
  { id: 'last', sel: '.sc-page .gd-last', free: true, off: () => !root.classList.contains('cmp') },
  { id: 'survey', sel: '.sc-page .sv-entry', off: () => root.classList.contains('sw-no-sv') },
  { id: 'roles', sel: '.sc-page .spot', has: '.roles' },
  { id: 'week', sel: '.sc-page > .tw-week' },   // 「這週新功能」（js/tips.js 畫的）：在的時候取代舊的單張新功能卡
  { id: 'spot', sel: '.sc-page .spot:not(.tw-week)', has: '.new', off: () => !!document.querySelector('.sc-page > .tw-week') },
  { id: 'app', sel: '.sc-page .spot', has: 'img[src*="icon-192"]' },
];
const cardEls = {};
function findCard(c) {
  if (c.off && c.off()) return null;
  for (const el of document.querySelectorAll(c.sel)) if (!c.has || el.querySelector(c.has)) return el;
  return null;
}
function hold(el, on) { if (!el) return; if (on) { if (!el.hasAttribute('data-ov-hold')) el.setAttribute('data-ov-hold', ''); } else if (el.hasAttribute('data-ov-hold')) el.removeAttribute('data-ov-hold'); }
function syncHold() {
  for (const c of CARDS) {
    const el = cardEls[c.id]; if (!el) continue;
    const mine = active && active.id === c.id, p = PR[c.id];
    // 有別的提示正在顯示、排在前面（含開站時快要跳出來的引導／語言提示）、或這次額度用完：先藏起來，免得出來又被收掉
    const ahead = [...queue.values()].some(x => x.id !== c.id && (x.priority > p || x.ctx)) || pendHigher(p) > 0;
    hold(el, !mine && (!!active || ahead || (!c.free && (sess().def.includes(c.id) || quotaFull(c.id)))));
  }
}
function scanCards() {
  for (const c of CARDS) {
    const el = findCard(c), was = cardEls[c.id];
    if (el === was) continue;
    if (was) hold(was, false);
    cardEls[c.id] = el;
    if (!el) { if (active && active.id === c.id) done(c.id); else queue.delete(c.id); continue; }
    if (active && active.id === c.id) continue;   // 換了一個新節點，但還是同一張卡
    request({ id: c.id, priority: PR[c.id], passive: true, free: !!c.free, show: () => hold(cardEls[c.id], false), hide: () => hold(cardEls[c.id], true), valid: () => !!cardEls[c.id] && document.contains(cardEls[c.id]) });
  }
  syncHold();
}

/* ================= 二、底部浮動元件自動錯開 ================= */
// [代號, 選擇器, 種類, 跟著誰]：fix＝地基不動；user＝使用者可以拖的（拖到哪停哪，只在重疊時抬開）；
// left＝貼左邊的（排行榜重新載入鈕、語言提示）：寬螢幕先往右讓開側欄，再跟大家一起往上疊。順序就是堆疊順序
const FL = [
  ['dock', '.dock-bar', 'fix'],
  ['mini', '.amp-mini:not(.disc)', 'fix'],
  ['fab', '.hp-fab'],
  ['tip', '.hp-tip', '', 'fab'],
  ['vo', '.vo-pin'],
  ['rl', '#appReloadFab', 'left'],
  ['top', '#appToTop'],
  ['lh', '.lang-hint', 'left'],
  ['toast', '[data-ov="toast"]'],
  ['alert', '.os-alert'],
  ['disc', '.amp-mini.disc', 'user'],
  ['pet', '.pet', 'user'],
];
const SP = 8, TOPMIN = 64;
const S = {};               // 目前套上的抬高量（px）
let held = null;            // 正在被按住／拖曳的元素：不動它
const CSS = `
[data-ov-hold]{display:none!important}
.hp-fab{margin-bottom:var(--ov-fab,0px)}
.hp-tip{margin-bottom:calc(var(--ov-fab,0px) + var(--ov-tip,0px))}
@media (min-width:901px){.hp-panel{margin-bottom:var(--ov-fab,0px)}}
#appReloadFab{margin-bottom:var(--ov-rl,0px);margin-left:var(--ov-rlx,0px)}
#appToTop{margin-bottom:var(--ov-top,0px)}
.lang-hint{margin-bottom:var(--ov-lh,0px);margin-left:var(--ov-lhx,0px)}
[data-ov="toast"]{margin-bottom:var(--ov-toast,0px)}
.os-alert{margin-bottom:var(--ov-alert,0px)}
.amp-mini.disc{margin-top:calc(var(--ov-disc,0px) * -1)}
.pet{margin-bottom:var(--ov-pet,0px)}
`;
// toast 沒有 class：找固定在畫面上的 role=status（排除語言提示、小幫手泡泡、各模組內部的）
/* 看過、確定不是 toast 的元素記在 notToast，下一格直接跳過：頁面上不是 fixed 的 role=status（各區塊的讀取狀態）永遠不會被標記，
   以前 DOM 每動一下（開站時每一格）就全部重問一次 getComputedStyle，逼瀏覽器同步重算樣式（2026/12 量到開站頭 9 秒約 0.1～0.2 秒）。
   新插入的元素不在集合裡，照常檢查一次；事後才變成 fixed 的由每秒那次輪詢與 <html> class 變動時整批重看（toastRecheck）。 */
let notToast = new WeakSet();
function toastRecheck() { notToast = new WeakSet(); }
function markToast() {
  for (const el of document.querySelectorAll('[role="status"]:not([data-ov])')) {
    if (notToast.has(el)) continue;
    if (el.matches('.lang-hint,.hp-tip') || el.closest('.pet,.amp-full,.oshi,.sv,.hp-panel,.modal') || getComputedStyle(el).position !== 'fixed') { notToast.add(el); continue; }
    el.setAttribute('data-ov', 'toast');
  }
}
/* fade＝true：淡出中（opacity 0、visibility hidden）也照樣量，而且扣掉 transform 的位移（淡入淡出時的滑動）。用在
   地基（沒播歌的音符鈕：往下捲收起時 opacity 0＋往下滑 16px）與回頂鈕（隱藏時 opacity 0＋往下 14px 縮小）。
   以前地基一淡出就不算、回頂鈕要等完全浮出才算抬高量：往上捲音符鈕淡入、或回頂鈕剛浮出的那 0.1～0.3 秒兩顆疊在一起，
   tests/ux-check 偶發抓到。現在兩顆的位置在淡入之前就排好，淡入淡出時不會再跳。 */
function vis(el, fade) {
  if (!el || !el.getClientRects().length) return null;
  let r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  if (fade && cs.transform && cs.transform !== 'none') {
    try { const m = new DOMMatrixReadOnly(cs.transform); r = { left: r.left - m.m41, right: r.right - m.m41, top: r.top - m.m42, bottom: r.bottom - m.m42, width: r.width, height: r.height }; } catch (e) {}
  }
  if (r.width < 2 || r.height < 2 || r.top >= innerHeight || r.bottom <= 0) return null;
  if (!fade && (cs.visibility === 'hidden' || +cs.opacity < 0.1)) return null;
  return r;
}
const box = (r, dy) => ({ left: r.left, right: r.right, top: r.top + dy, bottom: r.bottom + dy });
const hit = (a, b) => a.left < b.right + 2 && a.right > b.left - 2 && a.top < b.bottom + SP - 0.5 && a.bottom > b.top - SP + 0.5;
function setVar(k, v) {
  v = Math.max(0, Math.round(v));
  if ((S[k] || 0) === v) return;
  S[k] = v;
  if (v) root.style.setProperty('--ov-' + k, v + 'px'); else root.style.removeProperty('--ov-' + k);
}
function resolve() {
  if (document.hidden || document.body.classList.contains('kb-open')) return;   // 鍵盤開著：導覽列和播放列收起來了，畫面高度也一直在變，先不動
  markToast();
  const placed = [], vh = innerHeight, old = Object.assign({}, S), next = {};   // 先全部量完再一次寫回，不邊寫邊量
  let resB = 0, resR = 0, side = 0;
  const sn = document.querySelector('.side-nav'), sr = sn && vis(sn);   // 寬螢幕的左側欄（佔滿整個高度、貼左邊）
  if (sr && sr.height > vh * 0.6 && sr.left < 40 && sr.right < innerWidth * 0.5) side = sr.right;
  for (const [k, sel, kind, follow] of FL) {
    const el = document.querySelector(sel);
    if (!el) { if (kind !== 'fix') next[k] = 0; if (kind === 'left') next[k + 'x'] = 0; continue; }
    const r = vis(el, kind === 'fix' || k === 'top');
    if (!r) continue;                                  // 還在但看不到（淡出中、往下捲收起）：維持原樣，免得一出現就跳
    if (kind === 'fix') {
      placed.push(box(r, 0));
      resB = Math.max(resB, vh - r.top + SP);
      continue;
    }
    if (k === 'fab') resR = Math.max(resR, innerWidth - r.left + SP);
    const topPet = k === 'pet' && /^t/.test(el.dataset.c || '');   // 桌寵在上面兩個角：margin-bottom 套不上，也不在底部堆疊裡
    if (el === held || topPet || el.classList.contains('drag')) { if (topPet) next[k] = 0; placed.push(box(r, 0)); continue; }
    const fo0 = follow ? (old[follow] || 0) : 0, fo = follow ? (next[follow] != null ? next[follow] : fo0) : 0;
    let base = box(r, (old[k] || 0) + fo0);            // 拿掉目前的抬高量，回到元件自己的位置
    if (kind === 'left') {                             // 往右讓開側欄：先還原目前的右移量，再看要移多少
      const x0 = r.left - (old[k + 'x'] || 0), dx = side ? Math.max(0, Math.ceil(side + SP - x0)) : 0, w = r.right - r.left;
      next[k + 'x'] = dx; base = { left: x0 + dx, right: x0 + dx + w, top: base.top, bottom: base.bottom };
    }
    let s = fo;                                        // 跟著別人走的（小幫手泡泡跟客服鈕）：至少抬一樣多
    for (let i = 0; i < 16; i++) {
      const m = box(base, -s), h = placed.find(p => hit(m, p));
      if (!h) break;
      s = Math.max(s + 1, Math.ceil(base.bottom - h.top + SP));
    }
    s = Math.max(fo, Math.min(s, base.top - TOPMIN)); // 最多抬到頁首下面
    next[k] = s - fo;
    if (k !== 'top' || vis(el)) placed.push(box(base, -s));   // 回頂鈕隱藏時先算好位置，但不擋後面的元件
  }
  next.bottom = resB; next.right = resR;
  for (const k of Object.keys(next)) setVar(k, next[k]);
}
let rq = 0, idleT = 0;
function soon() { if (!rq) rq = requestAnimationFrame(() => { rq = 0; tick(); }); }
function tick() { if (document.documentElement.classList.contains('cs-gaming')) return; try { scanCards(); } catch (e) {} try { resolve(); } catch (e) {} try { guideFocus(); svLater(); } catch (e) {} }

// 按住唱片：先把抬高量收進它自己的 top（不然拖的時候會差一截）；桌寵開始拖之後改用 top 定位，margin-bottom 自然失效
function pressBind() {
  document.addEventListener('pointerdown', e => {
    const t = e.target && e.target.closest && e.target.closest('.amp-mini.disc,.pet');
    if (!t) return;
    held = t;
    if (t.classList.contains('disc') && S.disc) {   // 唱片的 top 有 .4s 過場：先關掉，不然會先跳回原位再滑上來
      const y = t.getBoundingClientRect().top; t.style.transition = 'none'; t.style.top = Math.round(y) + 'px'; setVar('disc', 0); void t.offsetWidth; t.style.transition = '';
    }
  }, true);
  const up = () => { if (!held) return; setTimeout(() => { held = null; soon(); setTimeout(soon, 480); }, 60); };   // 放開後等吸附動畫跑完再量一次
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  addEventListener('pointermove', () => { if (held && held.classList.contains('pet') && held.classList.contains('drag') && S.pet) setVar('pet', 0); }, { passive: true, capture: true });
}

/* ================= 三、第一次進站的功能引導 =================
   以前主程式開站 0.9 秒就自己把引導蓋上來（首頁還沒畫好、英文瀏覽器的語言提示排在後面）。現在由這裡排隊：
   首頁主視覺畫好、開站動畫收掉之後才開；英日瀏覽器先問語言（PR.lang 較高），選完再開，引導就是選好的語言。
   「略過」「開始使用」都等於不再顯示（以前另有一個「不再於此瀏覽器顯示」勾選框，兩個關閉方式意思重疊）。
   步驟的文案也放這裡（蓋掉主程式的 GUIDE）：觸控裝置不教 ⌘K，側欄／底部欄照 NAV_SECTIONS 現場產生，不會再寫錯入口數。
   三步：① 玩哪一服（台服／日服）＋我是新手／我在衝榜 ② 顯示版本 ③ 搜尋、空間與自訂首頁（以前分成三步，每步只有兩三行字、下面空一大片）。
   第一步選了另一服：按「下一步」時才切（會重新載入），主程式記下 sekai-guide-at，載入後這裡從第 2 步接著開。 */
const coarse = () => { try { return matchMedia('(pointer:coarse)').matches; } catch (e) { return false; } };
function guideSteps() {
  const m = !!(A.state && A.state.mobile);
  return [
    { t: '歡迎來到 SEKAI 資源中心', b: '你玩哪一服？台服與日服的活動、卡池和榜線都不一樣；日服的進度大約領先台服一年（日服現在的活動，台服大概一年後才開）。之後可以在頁首的「台服／日服」切換。', k: '', pick: 'srv' },
    { t: '挑一個喜歡的顯示版本', b: '整個網站的外觀，之後可在設定更換。', k: '', pick: 'skin' },
    { t: '搜尋什麼都從這裡開始', k: coarse() ? '' : '⌘ K',
      b: m ? '點右上角放大鏡，功能、歌曲、角色都能搜。底部欄切換分類，「更多」裡有全部功能。'
        : (coarse() ? '點首頁上方的搜尋列' : '點首頁上方的搜尋列，或按 ⌘K（Windows 用 Ctrl K）') + '，功能、歌曲、角色都能搜。側欄切換分類，搜尋列旁的齒輪可以自訂首頁。' },
  ];
}
let lastIn = 0;   // 最後一次使用者操作（performance.now）：引導只在使用者停手時才出來
['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(t => addEventListener(t, () => { lastIn = performance.now(); }, { passive: true, capture: true }));
let gTouch = 0;
function guideBoot() {
  ['keydown', 'pointerdown'].forEach(ev => addEventListener(ev, () => { gTouch = Date.now(); }, { capture: true, passive: true }));
  try { Object.defineProperty(A, 'GUIDE', { configurable: true, get: guideSteps }); } catch (e) {}
  const at = ls('sekai-guide-at'); ls('sekai-guide-at', null);   // 引導或語言提示裡換了伺服器、重新載入：從這一步接著
  if (at == null && (ls('sekai-guide-hide') || ss('sekai-guide-seen') || ss('sekai-ov-g'))) return;
  const pg = A.state && A.state.page; if (at == null && pg && pg !== 'home') return;   // 深連結進其他頁不打擾
  ss('sekai-guide-seen', '1');
  request(Object.assign(stateItem('guide', 'guide', { step: Math.max(0, Math.min(2, +at || 0)) }), {
    valid: () => at != null || !A.state.page || A.state.page === 'home',
    // 首頁主視覺畫好、開站動畫收掉才開，不再一進站就蓋住空白畫面
    // 使用者已經在用（Tab、點擊、打字）就不搶焦點：焦點還在某個元素上、或 6 秒內有操作，都先等；換到別頁就不開了
    ready: () => performance.now() > 1400 && performance.now() - lastIn > 2500 && !document.querySelector('#boot:not(.out)') && !!document.querySelector('.sc-page') && Date.now() - gTouch > 6000 && (!document.activeElement || document.activeElement === document.body || document.activeElement.id === 'main'),
  }));
}
/* 引導是對話框：打開時焦點移進去（下一步鈕），Tab 只在框裡循環（js/app.js 的 Tab 圈住 #guideDlg）、關掉後焦點回原處
   （原本沒有焦點就回到 #main，下一個 Tab 從主要內容開始） */
let gEl = null, gBack = null;
function guideFocus() {
  const d = document.getElementById('guideDlg');
  if (d === gEl) return;
  if (d && !gEl) { gBack = document.activeElement; if (!gBack || gBack === document.body) gBack = document.getElementById('main'); const b = d.querySelector('[data-guide-next]') || d; setTimeout(() => { try { b.focus({ preventScroll: true }); } catch (e) {} }, 60); }
  if (!d && gEl && gBack && document.contains(gBack)) { try { gBack.focus({ preventScroll: true }); } catch (e) {} }
  gEl = d;
}
/* 問卷入口：首頁問卷卡＋「更多」裡一處就夠。頁首與側欄的入口只在按過「之後再說」（卡片收起來）後才出現，免得一個畫面三處都在催 */
function svLater() { root.classList.toggle('sv-later', !!ls('sekai-survey-later') && !ls('sekai-survey-done')); }

export function mount(app) {
  if (A || !app || typeof app.setState !== 'function') return api;
  A = app;
  const st = document.createElement('style'); st.id = 'ov-css'; st.textContent = CSS; document.head.appendChild(st);
  predict();
  hookState();
  guideBoot();
  try { app._overlay = api; window.sekaiOverlay = api; } catch (e) {}
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(() => { toastRecheck(); soon(); }).observe(root, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', soon);
  addEventListener('orientationchange', () => setTimeout(soon, 400));
  addEventListener('scroll', () => { soon(); clearTimeout(idleT); idleT = setTimeout(soon, 380); }, { passive: true });   // 回頂鈕捲動時淡入淡出
  document.addEventListener('transitionend', soon, true);
  document.addEventListener('focusout', () => setTimeout(soon, 400));   // 收鍵盤
  if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { clearTimeout(idleT); idleT = setTimeout(soon, 200); });
  setInterval(() => { if (!document.hidden) { toastRecheck(); tick(); } }, 1000);   // 桌寵每 1.5 秒自己挪位置、播放列收合：慢慢對齊就好
  pressBind();
  tick();
  pump();
  return api;
}
const api = { request, done, cancel, state, mount };
