// 多裝置版面健檢：主要頁面 × 手機／平板／桌機，抓「看得到但測不出 JS 錯誤」的版面問題。
// 以前漏掉、這支要擋下來的：
//   1. iPad 直放（834px）迷你播放列 .amp-mini 疊在底部導覽列 .dock 上（兩邊斷點 820／900 不一致）
//   2. 手機版全站 button::after{position:absolute;inset:-6px} 放大熱區，把練歌房「Beta」小標（也是 ::after）撐成整顆按鈕外圍的大黃圈
//   3. 術語小問號 .gl-q（15px 圓）在 flex／grid 裡被「.set-h span{flex:1;min-width:160px}」這類規則撐成橫向橢圓
// 檢查項目（a～d 失敗就擋 CI；e 只印警告）：
//   a. 固定定位（fixed／sticky）且看得到的元素彼此不重疊（先確認迷你播放列已經出現）
//   b. 互動元素（button、a、[role=button]）的 ::before／::after 有底色、框線、陰影或文字時，盒子不能比元素本身大太多
//   c. 圓形小元件（ROUND）寬高比要接近 1；另外自動找「border-radius:50% 又小於 48px、看得到」的元件一併檢查
//   d. 沒有橫向捲動（同 tests/layout.mjs）
//   e. 觸控目標：手機上可點的元素（含 ::after／::before 熱區）至少 32×32，只當警告
// 本機：python3 -m http.server 8822 之後 BASE=http://127.0.0.1:8822 node tests/ux-check.mjs
//   ONLY=正規式 只跑部分頁面；DEVICES=iphone-se,ipad-portrait 只跑部分裝置；QUICK=1 精簡版（PR 用）；
//   UX_OUT=資料夾 失敗截圖放哪（預設 /tmp/ux-check）；WARN=1 把觸控目標警告逐筆印出來
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }

const BASE = (process.env.BASE || 'http://127.0.0.1:8765').replace(/\/$/, '');
const OUT = process.env.UX_OUT || '/tmp/ux-check';
const QUICK = !!process.env.QUICK;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;

// ---------- 頁面（?page= 的鍵名同 js/app.js 的 PAGES） ----------
const PAGES = [
  ['home', '首頁'], ['event', '活動總覽'], ['rank', '排名'], ['borderdb', '榜線資料庫'], ['songs', '歌曲'],
  ['karaoke', '練歌房'], ['cards', '卡片'], ['chars', '角色'], ['story', '劇情'], ['hubTool', '工具中心'], ['hubMe', '我的'],
  ['settings', '設定'], ['teampower', '組隊綜合力與倍率（五格卡、分段鈕、加成設定的下拉）'], ['sharezone', '分享專區（分類鈕、縮圖卡片）'], ['wallpaper', '桌布專區（設計縮圖、尺寸鈕、位置拉桿、下載鈕）'], ['recap', '活動回顧（.set-h 標題列的說明文字裡有術語問號）'],
  ['whatsnew', '功能介紹（黏著的分類籤、手機收合條）'], ['updates', '更新紀錄（黏著的月份標題）'],
];
// 精簡版（PR）：每種版面各留代表頁，含練歌房（Beta 小標）、活動回顧（術語問號在 flex 標題列裡）、排名（捲動後浮出的按鈕）
const QUICK_PAGES = ['home', 'event', 'rank', 'songs', 'karaoke', 'cards', 'hubMe', 'recap', 'whatsnew'];

// ---------- 裝置（自己寫死，不吃 Playwright 版本裡的 devices 表：iPhone SE 在那邊是 320px 的初代） ----------
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
const DEVICES = [
  { id: 'iphone-se', name: 'iPhone SE', viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_IOS },
  { id: 'iphone-14', name: 'iPhone 14', viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: UA_IOS },
  { id: 'ipad-portrait', name: 'iPad Pro 11 直放', viewport: { width: 834, height: 1194 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_IPAD },
  { id: 'ipad-landscape', name: 'iPad Pro 11 橫放', viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: UA_IPAD },
  { id: 'pixel-7', name: 'Pixel 7', viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: UA_AND },
  { id: 'desktop', name: '桌機 1440', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
];
const QUICK_DEVICES = ['iphone-se', 'ipad-portrait', 'pixel-7', 'desktop'];

// ---------- 允許清單 ----------
// a. 固定元素重疊：[選擇器 A, 選擇器 B, 理由]（順序不拘；el.matches 比對，元素本身或它的祖先符合都算）
const OVERLAP_ALLOW = [
  ['.skip-link', '*', '「跳到主要內容」平常在畫面外（top:-60px），鍵盤 focus 才滑進來，本來就會蓋在頁首上'],
  ['.side-nav', '.side-top', '桌機側欄：side-top 是側欄自己的頂端區塊（兩個都是 sticky，一起捲）'],
];
// a. 已知待修（真的問題，不是誤報）：照樣印出來但不擋 CI，修好後請把那一行刪掉，之後再犯就會擋。
//    [選擇器 A, 選擇器 B, 頁面正規式, 說明]
const OVERLAP_KNOWN = [
];
// b. 互動元素的偽元素：[選擇器（元素）, 偽元素, 理由]
const PSEUDO_ALLOW = [
  // 例：['.subtab', '::before', '選到的分頁籤底色 inset:-1px'] —— 只多 2px，本來就不會被抓，這裡留作格式示範
];
// c. 要是正圓的小元件
const ROUND = ['.gl-q', '.hp-fab', '.amp-mini.disc .am-art'];
// c. 自動偵測到的「50% 圓角」裡，本來就不是圓的（例如膠囊形）：[選擇器, 理由]
const ROUND_ALLOW = [];
// e. 觸控目標太小時不警告的：[選擇器, 理由]
const TOUCH_ALLOW = [
  ['.skip-link', '畫面外，鍵盤用'],
];

// 門檻
const OVERLAP_PX = 3;          // 交疊的寬與高都超過這個才算（陰影、1px 框線不算）
const PSEUDO_GROW_PX = 8;      // 偽元素比元素寬或高多出這麼多就算撐太大（inset:-6px 的 Beta 圈在 1px 框線的按鈕上是 +10px）
const PSEUDO_RATIO = 1.5;      // 或寬／高超過元素的 1.5 倍（且至少多 4px）
const ROUND_TOL = 0.12;        // 圓形寬高比容許 ±12%（且差超過 2px 才算）
const TOUCH_MIN = 32;

const SEL = (s, m) => m.filter(x => !s || s.includes(x.id || x[0]));
let devs = SEL(QUICK ? QUICK_DEVICES : null, DEVICES);
if (process.env.DEVICES) { const want = process.env.DEVICES.split(','); devs = DEVICES.filter(d => want.includes(d.id)); }
let pages = SEL(QUICK ? QUICK_PAGES : null, PAGES);
if (ONLY) pages = pages.filter(([p]) => ONLY.test(p));

fs.mkdirSync(OUT, { recursive: true });

// ---------- 在頁面裡跑的檢查 ----------
function inPage(cfg) {
  const W = document.documentElement.clientWidth, H = window.innerHeight;
  const R = b => [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  const desc = el => {
    if (!el || el === document.body) return 'body';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
    if (cls.length) s += '.' + cls.join('.');
    const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 18);
    return s + (t ? ' 「' + t + '」' : '');
  };
  const alpha = c => { if (!c || c === 'transparent') return 0; const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };
  const borderVisible = cs => ['Top', 'Right', 'Bottom', 'Left'].some(k => parseFloat(cs['border' + k + 'Width']) > 0 && cs['border' + k + 'Style'] !== 'none' && alpha(cs['border' + k + 'Color']) > 0.05);
  const painted = cs => alpha(cs.backgroundColor) > 0.05 || (cs.backgroundImage && cs.backgroundImage !== 'none') || borderVisible(cs) || (cs.boxShadow && cs.boxShadow !== 'none');
  const shown = el => {
    for (let q = el; q && q.nodeType === 1; q = q.parentElement) { const cs = getComputedStyle(q); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || parseFloat(cs.opacity) < 0.05) return false; }
    return true;
  };
  const matchUp = (el, sel) => { if (sel === '*') return true; try { return !!el.closest(sel); } catch (e) { return false; } };
  const out = { fails: [], warns: [], known: [], info: {} };
  const mark = [];   // 截圖時要框起來的元素
  const boxMark = [];   // 截圖時要框起來的區域（固定元素用實際畫出來的盒子，.dock 這種透明滿版外框才不會整條被框）

  // ---- a. 固定元素重疊 ----
  document.querySelectorAll('[data-ux-mark]').forEach(x => x.remove());
  // sticky 只在真的「黏住」時才算固定元素；還在原位（例如設定頁的分類列剛好排在畫面底部、被底部導覽蓋過去）就是一般內容，捲上來就露出
  const stuck = el => { const cs = getComputedStyle(el), b = el.getBoundingClientRect(); return (cs.top !== 'auto' && Math.abs(b.top - parseFloat(cs.top)) <= 1.5) || (cs.bottom !== 'auto' && Math.abs(H - b.bottom - parseFloat(cs.bottom)) <= 1.5); };
  const fixed = [...document.querySelectorAll('body *')].filter(el => { const p = getComputedStyle(el).position; return p === 'fixed' || (p === 'sticky' && stuck(el)); });
  const fixedSet = new Set(fixed);
  // 只看最外層：fixed 裡面的 fixed／sticky 是同一個元件的一部分，一起動
  const tops = fixed.filter(el => { for (let q = el.parentElement; q; q = q.parentElement) if (fixedSet.has(q)) return false; return shown(el); });
  // 真正畫得出東西的盒子：自己透明（例如 .dock 是滿版但 pointer-events:none 的透明外框）就往下找畫得出來的子孫
  const paintRects = (el, depth) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return [];
    const b = el.getBoundingClientRect();
    if (b.width < 2 || b.height < 2) { if (cs.overflow !== 'visible') return []; }
    const txt = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (painted(cs) || txt || /^(IMG|SVG|VIDEO|CANVAS|INPUT|SELECT|TEXTAREA|IFRAME)$/i.test(el.tagName)) return b.width >= 2 && b.height >= 2 ? [b] : [];
    if (depth > 5) return [];
    return [...el.children].flatMap(c => paintRects(c, depth + 1));
  };
  const clip = b => { const l = Math.max(0, b.left), t = Math.max(0, b.top), r = Math.min(W, b.right), bt = Math.min(H, b.bottom); return r - l >= 2 && bt - t >= 2 ? { left: l, top: t, right: r, bottom: bt, width: r - l, height: bt - t } : null; };
  const boxes = tops.map(el => {
    const rs = paintRects(el, 0).map(clip).filter(Boolean);
    if (!rs.length) return null;
    const u = rs.reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) }));
    u.width = u.right - u.left; u.height = u.bottom - u.top;
    return { el, rs, u };
  }).filter(Boolean);
  out.info.fixed = boxes.map(x => desc(x.el) + ' ' + R(x.u).join(','));
  out.info.mini = !!boxes.find(x => x.el.classList.contains('amp-mini'));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const A = boxes[i], B = boxes[j];
    let hit = null;
    for (const a of A.rs) for (const b of B.rs) {
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > cfg.OVERLAP_PX && h > cfg.OVERLAP_PX && (!hit || w * h > hit.w * hit.h)) hit = { a, b, w, h };
    }
    if (!hit) continue;
    const pair = ([x, y]) => (matchUp(A.el, x) && matchUp(B.el, y)) || (matchUp(A.el, y) && matchUp(B.el, x));
    if (cfg.OVERLAP_ALLOW.find(pair)) continue;
    const known = cfg.OVERLAP_KNOWN.find(k => pair(k) && new RegExp(k[2]).test(cfg.page));
    // 誰在上面：交疊區中心點實際點得到的是誰
    const cx = (Math.max(hit.a.left, hit.b.left) + Math.min(hit.a.right, hit.b.right)) / 2, cy = (Math.max(hit.a.top, hit.b.top) + Math.min(hit.a.bottom, hit.b.bottom)) / 2;
    const topEl = document.elementFromPoint(cx, cy);
    const onTop = topEl ? (A.el.contains(topEl) ? 'A' : B.el.contains(topEl) ? 'B' : '其他') : '?';
    const msg = `${desc(A.el)} [${R(hit.a)}] 與 ${desc(B.el)} [${R(hit.b)}] 交疊 ${Math.round(hit.w)}×${Math.round(hit.h)}px（上層是 ${onTop}）`;
    if (known) { out.known.push({ kind: 'a 固定元素重疊（已知待修）', msg, why: known[3] }); continue; }
    out.fails.push({ kind: 'a 固定元素重疊', msg });
    boxMark.push(hit.a, hit.b);
  }

  // ---- b. 互動元素的 ::before／::after 撐太大 ----
  const inter = [...document.querySelectorAll('button,a[href],[role=button]')].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.bottom > -200 && b.top < H * 4 && shown(el); });
  const pseudoBox = (el, pe) => {
    const cs = getComputedStyle(el, pe);
    if (!cs.content || cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') return null;
    const w = parseFloat(cs.width), h = parseFloat(cs.height);
    if (!isFinite(w) || !isFinite(h)) return null;   // 一般行內（不定位、inline）量不到寬高，本來就排在元素裡面
    const extra = k => cs.boxSizing === 'border-box' ? 0 : parseFloat(cs['padding' + k]) + parseFloat(cs['border' + k + 'Width']);
    const txt = cs.content.replace(/^["']|["']$/g, '').replace(/\\[0-9a-fA-F]{1,6}\s?/g, 'x').trim();
    const vis = painted(cs) || (txt && txt !== 'none' && alpha(cs.color) > 0.05);
    return { w: w + extra('Left') + extra('Right'), h: h + extra('Top') + extra('Bottom'), vis, pos: cs.position, cs };
  };
  const seenPseudo = new Set();
  for (const el of inter) {
    for (const pe of ['::before', '::after']) {
      const p = pseudoBox(el, pe); if (!p || !p.vis) continue;
      const ew = el.offsetWidth || el.getBoundingClientRect().width, eh = el.offsetHeight || el.getBoundingClientRect().height;
      const dw = p.w - ew, dh = p.h - eh;
      const big = dw >= cfg.PSEUDO_GROW_PX || dh >= cfg.PSEUDO_GROW_PX || (p.w > ew * cfg.PSEUDO_RATIO && dw >= 4) || (p.h > eh * cfg.PSEUDO_RATIO && dh >= 4);
      if (!big) continue;
      if (cfg.PSEUDO_ALLOW.find(([s, x]) => x === pe && matchUp(el, s))) continue;
      const key = desc(el).replace(/ 「.*/, '') + pe; if (seenPseudo.has(key)) continue; seenPseudo.add(key);
      out.fails.push({ kind: 'b 偽元素撐太大', msg: `${desc(el)}${pe} 是 ${Math.round(p.w)}×${Math.round(p.h)}，元素本身 ${Math.round(ew)}×${Math.round(eh)}（position:${p.pos}；看得到：背景 ${p.cs.backgroundColor} / 內容 ${p.cs.content.slice(0, 20)}）@ [${R(el.getBoundingClientRect())}]` });
      mark.push(el);
    }
  }

  // ---- c. 圓形小元件 ----
  const roundEls = new Map();
  for (const s of cfg.ROUND) for (const el of document.querySelectorAll(s)) roundEls.set(el, s);
  for (const el of document.querySelectorAll('body *')) {
    if (roundEls.has(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.borderTopLeftRadius !== '50%' || cs.borderBottomRightRadius !== '50%') continue;
    const b = el.getBoundingClientRect();
    if (b.width < 6 || b.height < 6 || b.width > 48 || b.height > 48) continue;
    if (!painted(cs) && el.tagName !== 'IMG') continue;
    roundEls.set(el, '（自動：50% 圓角 ≤48px）');
  }
  const seenRound = new Set();
  for (const [el, s] of roundEls) {
    const b = el.getBoundingClientRect();
    if (b.width < 1 || b.height < 1 || !shown(el)) continue;
    const r = b.width / b.height;
    if (Math.abs(r - 1) <= cfg.ROUND_TOL || Math.abs(b.width - b.height) <= 2) continue;
    if (cfg.ROUND_ALLOW.find(([x]) => matchUp(el, x))) continue;
    const key = desc(el).replace(/ 「.*/, '') + Math.round(b.width) + 'x' + Math.round(b.height); if (seenRound.has(key)) continue; seenRound.add(key);
    let lay = null; for (let q = el.parentElement, k = 0; q && k < 3 && !lay; q = q.parentElement, k++) if (/flex|grid/.test(getComputedStyle(q).display)) lay = q;
    out.fails.push({ kind: 'c 圓形變橢圓', msg: `${desc(el)} ${s} 量到 ${Math.round(b.width)}×${Math.round(b.height)}（寬高比 ${r.toFixed(2)}）@ [${R(b)}]；父層 ${desc(el.parentElement).replace(/ 「.*/, '')}` + (lay ? `，在 ${desc(lay).replace(/ 「.*/, '')}（display:${getComputedStyle(lay).display}）裡` : '') });
    mark.push(el);
  }

  // ---- d. 橫向捲動 ----
  const over = document.documentElement.scrollWidth - W;
  if (over > 1) {
    const clipped = el => { for (let q = el.parentElement; q && q !== document.documentElement; q = q.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(q).overflowX)) return true; return false; };
    let who = null;
    for (const el of document.body.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && b.right > W + 1 && getComputedStyle(el).position !== 'fixed' && !clipped(el)) { who = el; break; } }
    out.fails.push({ kind: 'd 橫向捲動', msg: `整頁多出 ${over}px` + (who ? `（${desc(who)} 右緣 ${Math.round(who.getBoundingClientRect().right)}）` : '') });
    if (who) mark.push(who);
  }

  // ---- e. 觸控目標（手機才看，只警告） ----
  if (cfg.mobile) {
    const inline = el => { if (el.tagName !== 'A') return false; const cs = getComputedStyle(el); if (cs.display !== 'inline') return false; const p = el.parentElement; return !!p && (p.textContent || '').trim().length > (el.textContent || '').trim().length + 8; };   // 句子裡的文字連結不算（WCAG 2.5.8 的例外）
    for (const el of inter) {
      const b = el.getBoundingClientRect();
      if (b.bottom < 0 || b.top > H * 4 || b.right < 0 || b.left > W) continue;
      if (inline(el) || cfg.TOUCH_ALLOW.find(([s]) => matchUp(el, s))) continue;
      let w = b.width, h = b.height;
      // 熱區可能放在 ::after 或 ::before（開關的 ::after 是圓鈕，熱區在 ::before）
      for (const ps of ['::after', '::before']) { const p = pseudoBox(el, ps); if (p && /absolute|fixed/.test(p.pos)) { w = Math.max(w, p.w); h = Math.max(h, p.h); } }
      if (w < cfg.TOUCH_MIN - 0.5 || h < cfg.TOUCH_MIN - 0.5) out.warns.push({ key: desc(el).replace(/ 「.*/, ''), msg: `${desc(el)} 點擊範圍 ${Math.round(w)}×${Math.round(h)} @ [${R(b)}]` });
    }
  }

  // 截圖前把出問題的元素框起來
  for (const b of boxMark) { const d = document.createElement('div'); d.setAttribute('data-ux-mark', ''); d.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px;outline:3px solid #ff00aa;outline-offset:-1px`; document.body.appendChild(d); }
  for (const el of new Set(mark)) { try { el.style.setProperty('outline', '3px solid #ff00aa', 'important'); el.style.setProperty('outline-offset', '-1px', 'important'); } catch (e) {} }
  return out;
}

// ---------- 主流程 ----------
const launch = { headless: true, args: ['--no-sandbox'] };
if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
const t0 = Date.now();
let fails = 0, warnN = 0, knownN = 0, runs = 0, shots = 0;
const warnAgg = new Map();
const cfgBase = { OVERLAP_ALLOW, OVERLAP_KNOWN: OVERLAP_KNOWN.map(k => [k[0], k[1], k[2].source, k[3]]), PSEUDO_ALLOW, ROUND, ROUND_ALLOW, TOUCH_ALLOW, OVERLAP_PX, PSEUDO_GROW_PX, PSEUDO_RATIO, ROUND_TOL, TOUCH_MIN };

for (const d of devs) {
  const { id, name, ...opt } = d;
  const ctx = await browser.newContext({ ...opt, locale: 'zh-TW', timezoneId: 'Asia/Taipei', reducedMotion: 'reduce', serviceWorkers: 'block' });
  // 新訪客會跳的提示收掉（教學導覽、語言提示、客服氣泡、開場動畫），留下固定在畫面上的正式 UI
  await ctx.addInitScript(() => { try { for (const [k, v] of [['sekai-guide-hide', '1'], ['sekai-lang-hint', '1'], ['sekai-hp-tip', '1'], ['sekai-intro', 'off'], ['sekai-car-guide-hide', '1']]) localStorage.setItem(k, v); } catch (e) {} });
  // 外站的音檔、影片不用抓（版面用不到，CI 也比較快）
  await ctx.route(/\.(mp3|m4a|ogg|wav|flac|mp4|webm)(\?|$)/i, r => r.abort());
  const queue = pages.slice();
  const worker = async () => {
    while (queue.length) {
      const [pg, label] = queue.shift();
      const page = await ctx.newPage();
      const tag = `${name}（${opt.viewport.width}×${opt.viewport.height}）${label} ?page=${pg}`;
      let res = null, err = '';
      try {
        await page.goto(`${BASE}/app.html?page=${pg}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForFunction(() => document.querySelector('.sc-page, main') && document.body.innerText.length > 200, null, { timeout: 30000 }).catch(() => {});
        // 迷你播放列：開站後 js/amp.js 自己掛上（沒歌時顯示「沒有播放中的歌曲」）；沒出現就用全站事件開一次播放器再收起來
        // 有底部導覽（≤900px）時，沒播歌的播放器入口是導覽裡的「音樂」，浮動的音符鈕不出現（不壓內容）：看到「音樂」就算有入口
        let mini = await page.waitForSelector('.amp-mini, .dock-bar [data-p="music"]', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
        // 精簡模式（html.cmp，手機預設開）：沒播歌時「音樂」從底部導覽收進「更多」面板（.ms-music），導覽列上看得到「更多」就算有入口
        const viaMore = () => page.evaluate(() => document.documentElement.classList.contains('cmp') && (() => { const b = document.querySelector('.dock-bar [data-p="more"]'); return !!b && b.offsetWidth > 0; })());
        const viaDock = mini ? await page.evaluate(() => { const b = document.querySelector('.dock-bar [data-p="music"]'); return !!b && b.offsetWidth > 0; }) : await viaMore();
        if (!mini && viaDock) mini = true;
        if (!mini) {
          await page.evaluate(() => window.dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: 'lib' } })));
          await page.waitForTimeout(600);
          await page.evaluate(() => { const c = document.querySelector('.amp-full .amp-close'); if (c) c.click(); });
          mini = await page.waitForSelector('.amp-mini', { state: 'visible', timeout: 3000 }).then(() => true, () => false);
        }
        await page.waitForTimeout(1500);   // 術語問號（js/gloss.js）是畫完之後才掃
        const cfg = { ...cfgBase, page: pg, mobile: opt.isMobile };
        const shoot = async suffix => { const f = path.join(OUT, `${id}-${pg}${suffix}.png`); try { await page.screenshot({ path: f }); shots++; return f; } catch (e) { return ''; } };
        res = await page.evaluate(inPage, cfg);
        if (res.fails.length) res.shot = await shoot('');
        // 捲到中間再看一次固定元素（sticky 的表頭、篩選列，還有捲動後才浮出的按鈕）
        const h = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
        if (h > 600) {
          await page.evaluate(y => window.scrollTo(0, y), Math.max(600, Math.round(h / 2)));
          await page.waitForTimeout(700);
          const r2 = await page.evaluate(inPage, { ...cfg, mobile: false });
          const fresh = r2.fails.filter(f => f.kind.startsWith('a') && !res.fails.find(x => x.msg === f.msg));
          for (const f of fresh) res.fails.push({ ...f, msg: f.msg + '（捲到一半時）' });
          for (const k of r2.known) if (!res.known.find(x => x.msg === k.msg)) res.known.push({ ...k, msg: k.msg + '（捲到一半時）' });
          if (fresh.length) res.shot2 = await shoot('-scrolled');
          // 再往上捲一小段、只等 250ms 就量：往下捲收起的音符鈕／客服鈕這時正在淡入，回頂鈕還浮著。
          // 以前回頂鈕要等完全浮出才排位置、音符鈕淡出時又不算地基，這一刻兩顆會疊在一起（偶發，看機器快慢）
          await page.evaluate(() => window.scrollBy(0, -320));
          await page.waitForTimeout(250);
          const r3 = await page.evaluate(inPage, { ...cfg, mobile: false });
          const fresh3 = r3.fails.filter(f => f.kind.startsWith('a') && !res.fails.find(x => x.msg === f.msg));
          for (const f of fresh3) res.fails.push({ ...f, msg: f.msg + '（往回捲的瞬間）' });
          if (fresh3.length) res.shot3 = await shoot('-scrollup');
        }
        if (!res.info.mini && !viaDock && !(await page.evaluate(() => document.documentElement.classList.contains('sw-no-amp')))) res.warns.push({ key: '迷你播放列', msg: '找不到迷你播放列 .amp-mini，重疊檢查沒涵蓋到它' });
      } catch (e) { err = e.message.split('\n')[0].slice(0, 160); }
      runs++;
      if (err) { fails++; console.log(`FAIL ${tag} — 載入失敗：${err}`); }
      else {
        for (const f of res.fails) console.log(`FAIL ${tag}\n     ${f.kind}：${f.msg}`);
        for (const k of res.known) { knownN++; console.log(`known ${tag}\n     ${k.kind}：${k.msg}\n     → ${k.why}`); }
        for (const w of res.warns) { warnN++; const k = w.key; const a = warnAgg.get(k) || { n: 0, ex: w.msg, where: new Set() }; a.n++; a.where.add(id + ':' + pg); warnAgg.set(k, a); if (process.env.WARN) console.log(`warn ${tag} — ${w.msg}`); }
        fails += res.fails.length;
        for (const f of [res.shot, res.shot2, res.shot3]) if (f) console.log(`     截圖：${f}`);
      }
      await page.close();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  await ctx.close();
}
await browser.close();

if (warnAgg.size) {
  console.log(`\nwarn 觸控目標小於 ${TOUCH_MIN}×${TOUCH_MIN}（不擋 CI；WARN=1 逐筆列出）：`);
  for (const [k, a] of [...warnAgg].sort((x, y) => y[1].n - x[1].n).slice(0, 25)) console.log(`  ${String(a.n).padStart(4)} 次  ${k}  例：${a.ex.replace(/^\S+ /, '')}  （${[...a.where].slice(0, 3).join('、')}${a.where.size > 3 ? '…' : ''}）`);
}
const sec = ((Date.now() - t0) / 1000).toFixed(0);
console.log(`\n${fails ? 'FAIL' : 'ok  '} 多裝置版面健檢：${pages.length} 頁 × ${devs.length} 種裝置 = ${runs} 次，${fails} 個問題、${knownN} 筆已知待修、${warnN} 筆觸控警告，${sec} 秒` + (shots ? `；截圖在 ${OUT}` : ''));
process.exit(fails ? 1 : 0);
