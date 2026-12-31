/* ---------- 新功能小提示＋首頁「這週新功能」卡片（js/gx.js 的 boot() 開站後才載這支；主程式沒有預算） ----------
   最近加了很多功能，入口卻藏在播放器、劇情閱讀器、快速開關裡，使用者找不到。這支做兩件事，都不改 js/app.js 與模板：

   一、情境小提示：使用者第一次打開相關的元件時，在那個按鈕旁邊冒一個小氣泡（一句說明、「知道了」、可選「試試看」）。
     · 觸發：目標元素從「看不到」變成「看得到」的那一下（打開播放器曲庫、打開快速開關、進練歌房…）才排隊，不會一直跳。
       同一個元件裡有好幾則（快速開關：桌寵、推角、回報）時一次只排第一則，下次打開再出下一則。
     · 全部交給 js/overlay.js 排隊（priority 25、ctx 情境提示）：一次只出一個、同次造訪最多兩個，不跟歡迎引導、問卷、首頁卡片同時出；
       畫在全螢幕播放器、手機「更多」裡的帶 inside，那一層開著不算擋住。輪到時目標已經不見了就不出。
     · 每則只出一次：按「知道了」／「試試看」，或在畫面上停超過 2.5 秒，就記在 localStorage['sekai-tips-seen']；
       已經用過那個功能的（點過、桌寵已經開了、已經選了推角）不提示。
     · 位置跟著目標（每一幀量一次：捲動、縮放、側欄開合都跟得上），寬度與上下左右都夾在畫面裡（手機不超出）；
       目標不見了（關掉面板、換頁、捲出畫面、被收起來、被別的視窗蓋住）就自動收掉，還沒看夠 2.5 秒的下次再出；
       使用者自己按了那個功能也收掉。
     · 減少動態效果（prefers-reduced-motion）時不淡入、不脈動。
   二、首頁「這週新功能」卡片：列出 14 天內上線、使用者還沒點過的功能（最多 4 個），每個有圖示、一句話，按了直接帶到功能。
     · 畫在首頁 .sc-page 最上面那幾張卡片（問卷、角色選擇…）的後面，樣式沿用 .spot；
       走 js/overlay.js 的首頁卡片排隊（CARDS 的 week，priority 31）。它在的時候舊的單張新功能卡（js/discover.js 的 FeatureSpotlight）先藏起來，
       看完、關掉之後舊卡照常出。
     · 「點過」：卡片上按了、小提示按「試試看」，或在站上自己用過（點過電台、廣播劇、唱歌評分、推角頁、回報、YouTube 小圖示，
       開過桌寵、用英文／羅馬拼音搜過歌，播歌時開著全螢幕播放器超過 12 秒）都算，記在 localStorage['sekai-tips-used']。
     · ✕：這幾項都不想看。記下當時列出的全部功能（localStorage['sekai-tips-wkx']），之後有新的功能才再出現。全部看過就不顯示。
   三、開關：快速開關（頁首右上／手機「更多」）多一列「新功能提示」：關掉＝小提示與首頁卡片全部不出（localStorage['sekai-tips-off']='1'）；
     旁邊的「重設」把看過、點過的紀錄清掉，全部重新提示一次。

   依賴的選擇器（別的檔改了這些，這裡要跟著改）：
     js/amp.js     .amp-full（.closing 是關閉動畫）、.amp-side > .amp-list > .amp-h:first-child（曲庫最上面的「SEKAI 電台」標題）、
                   .amp-rd[data-act="rdgo"]（電台磚，.oshi＝推角電台）、.amp-full.playing .amp-more（播放中的「⋯」選單鈕）；export openFull()
     templates/db-page.html  [data-drama]（劇情閱讀器標題列的「廣播劇」按鈕）
     js/karaoke.js .kr-ktvb（練歌房「唱歌評分」按鈕；disabled／aria-disabled 時「試試看」不出）
     js/gx.js      .nav-sw（快速開關容器）裡的 .nsw、.nsw-r、input[data-k="pet"]、.nsw-oshi[data-oshi]、[data-report]；
                   change 事件委派 .nav-sw input[data-k] → 切換開關；click 委派 [data-oshi]／[data-drama]
     js/report.js  click 委派 [data-report]
     templates/songs.html    input[data-k="sq"]（歌曲搜尋框）、[data-yt-song] > a（js/ytlink.js 放的 YouTube 小圖示）
     app.html      .sc-page（首頁卡片的容器）、.spot／.new／.set-btn／.modal-x 的樣式、.more-sheet（手機「更多」） */

const OV_URL = '/js/overlay.min.js?v=07985b46a3', AMP_URL = '/js/amp.js?v=b0958765a4';
const K_SEEN = 'sekai-tips-seen', K_USED = 'sekai-tips-used', K_OFF = 'sekai-tips-off', K_WKX = 'sekai-tips-wkx';
const PRIO = 25, DAYS = 14, WK_MAX = 4, SEEN_MS = 2500;
const root = document.documentElement;
let A = null, OV = null, ovReady = false, cur = null, wk = null, tickQ = 0, vizT = 0;
const armed = {};

const jget = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') || {}; } catch (e) { return {}; } };
const jset = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const on = () => { try { return localStorage.getItem(K_OFF) !== '1'; } catch (e) { return true; } };
const seen = id => !!jget(K_SEEN)[id];
const markSeen = id => { const o = jget(K_SEEN); if (!o[id]) { o[id] = 1; jset(K_SEEN, o); } };
const swGet = () => jget('sekai-sw');
const petOn = () => swGet().pet === 1;
const oshiSet = () => { try { return +localStorage.getItem('sekai-oshi') >= 1; } catch (e) { return false; } };
// 用過了沒：自己記的＋站上本來就有的狀態（桌寵開著、選了推角）
const used = id => !!jget(K_USED)[id] || (id === 'pet' && petOn()) || (id === 'oshi' && oshiSet());
function markUsed(id) { const o = jget(K_USED); if (o[id]) return; o[id] = 1; jset(K_USED, o); soon(); }
const q = s => document.querySelector(s);
const ovBottom = () => parseFloat(root.style.getPropertyValue('--ov-bottom')) || 0;   // 底部導覽列／播放列佔掉的高度（js/overlay.js 寫在根元素上）
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const tr = x => { try { return A && A._introTr ? A._introTr(x) : x; } catch (e) { return x; } };
const toast = m => { try { A._toast(tr(m)); } catch (e) {} };
const amp = () => import(new URL(AMP_URL, location.origin).href);
const openPlayer = p => amp().then(m => m.openFull(p)).catch(() => {});

const SV = (p, x) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (x || '') + '>' + p + '</svg>';
const IC = {
  radio: SV('<rect x="3" y="9" width="18" height="11.5" rx="2.2"/><path d="M7.5 9l9-5"/><circle cx="15.6" cy="14.75" r="2.6"/><path d="M6.5 13h3.5M6.5 16.5h3.5"/>'),
  oshi: SV('<path d="M12 20.2s-7.2-4.3-7.2-9.6A4.1 4.1 0 0 1 12 8.1a4.1 4.1 0 0 1 7.2 2.5c0 5.3-7.2 9.6-7.2 9.6z"/>'),
  pet: SV('<rect x="4" y="5" width="16" height="14" rx="5"/><circle cx="9.5" cy="11" r=".9" fill="currentColor"/><circle cx="14.5" cy="11" r=".9" fill="currentColor"/><path d="M9.5 14.6c1.4 1.1 3.6 1.1 5 0M7 5l-1.5-2.2M17 5l1.5-2.2"/>'),
  drama: SV('<path d="M4 5h16v11H9.5L5 19.8V16H4z"/><path d="M10.5 8.4v4.6l3.9-2.3z" fill="currentColor"/>'),
  ktv: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>'),
  search: SV('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 12.6l2.5-5.2 2.5 5.2M8.9 10.8h3.2"/>'),
  yt: SV('<rect x="3" y="6" width="18" height="12" rx="3.5"/><path d="M10.5 9.6v4.8l4.2-2.4z" fill="currentColor"/>'),
  viz: SV('<path d="M3 12h2M7 8.5v7M11 5v14M15 8v8M19 10.5v3M21.5 12h-.5"/>'),
  report: SV('<path d="M5 21V4h11l-1.5 4L16 12H5"/>'),
  go: SV('<path d="M9 6l6 6-6 6"/>', ' class="tw-chev"'),
};

/* ---- 功能清單（日期照 data/syslog.js 的上線日；首頁卡片照這個順序挑還沒點過的前 4 個） ---- */
const FEAT = [
  { id: 'radio', d: '2026/12/06', c: '#14a3b8', t: 'SEKAI 電台', s: '依團體、心情或角色無限接歌，換歌時有角色 DJ 串場。', go: () => openPlayer('radio') },
  { id: 'oshi', d: '2026/12/06', c: '#e8457c', t: '推角專屬頁', s: '卡面、歌曲、劇情與語音一頁看完，還有推角語音鬧鐘。', attr: 'data-oshi="1"' },   // js/gx.js 的 [data-oshi] 委派接手
  { id: 'drama', d: '2026/12/06', c: '#7b6cff', t: '劇情廣播劇', s: '劇情一鍵自動播放，有語音、BGM、音效與字幕。', go: () => A.go('story') },
  { id: 'ktv', d: '2026/12/06', c: '#e8902a', t: '唱歌評分', s: '在練歌房跟著唱、依音準給分，對唱歌可以只唱自己的分部。', go: () => A.go('karaoke') },
  { id: 'pet', d: '2026/12/06', c: '#3aa76d', t: 'Live2D 桌寵', s: '推角待在畫面角落，點他會說話、做動作。', go: () => petEnable() },
  { id: 'search', d: '2026/12/06', c: '#3b82f6', t: '譯名與羅馬拼音搜歌', s: '沒有日文輸入法也搜得到，例如 lost、goukoku。', go: () => songSearch() },
  { id: 'yt', d: '2026/12/06', c: '#e5384f', t: '歌曲 YouTube 連結', s: '歌曲旁的小圖示直接開 3DMV、2DMV 與原版 MV。', go: () => A.go('songs') },
  { id: 'viz', d: '2026/12/06', c: '#a855f7', t: '播放器律動波紋', s: '極光跟著鼓點起伏，封面外圍有頻譜與波紋。', go: () => openPlayer('') },
  { id: 'report', d: '2026/12/06', c: '#64748b', t: '站內回報問題', s: '遇到問題直接回報，可以附截圖。', attr: 'data-report="tips"' },   // js/report.js 的 [data-report] 委派接手
];
const FEAT_BY = Object.fromEntries(FEAT.map(f => [f.id, f]));
const fresh = f => Date.now() - new Date(f.d.replace(/\//g, '-') + 'T00:00:00+08:00').getTime() < DAYS * 864e5;

/* ---- 小提示：find() 找目標元素；inside＝畫在哪個全螢幕層裡；try＝「試試看」（沒有就不出這顆） ---- */
const NSW = s => [...document.querySelectorAll('.nav-sw ' + s)];
const TIPS = [
  { id: 'radio', inside: '.amp-full', find: () => q('.amp-full:not(.closing) .amp-lt [data-v=radio]'),
    s: '選團體、心情或角色就無限接歌，換歌時還有角色 DJ 串場。', try: el => { el.click(); const b = q('.amp-full .amp-rd.oshi[data-act="rdgo"]') || q('.amp-full .amp-rd[data-act="rdgo"]'); if (b) b.click(); } },
  { id: 'viz', inside: '.amp-full', shut: () => q('.amp-full .amp-menu,.amp-full .amp-slpm,.amp-full .sfx'), find: () => !q('.amp-full .amp-menu,.amp-full .amp-slpm,.amp-full .sfx') && q('.amp-full.playing:not(.closing) .amp-more'),   // 按開「⋯」就收掉，不蓋住選單。指著「⋯」（封面會跟著節拍縮放，指著它氣泡會跟著抖）
    s: '極光跟著鼓點起伏，封面外圍有頻譜與波紋。不喜歡可以在右上「⋯」選單關掉。' },
  { id: 'drama', find: () => q('[data-drama]'), s: '按這裡，這一話就自動演出：有語音、BGM、音效與字幕。', try: el => el.click() },
  { id: 'ktv', find: () => q('.kr-ktvb'), s: '選好歌按這裡跟著唱，麥克風即時比對音高給分數；對唱歌還能只唱自己的分部。',
    try: el => el.click(), canTry: el => !el.disabled && el.getAttribute('aria-disabled') !== 'true' },
  { id: 'pet', inside: '.more-sheet', find: () => NSW('input[data-k="pet"]').map(i => i.closest('.nsw-r')).find(vis),
    s: '打開之後，推角會待在畫面角落跟你說話。', try: () => petEnable() },
  { id: 'oshi', inside: '.more-sheet', find: () => NSW('.nsw-oshi[data-oshi]').find(vis), s: '卡面、歌曲、劇情、生日倒數與語音一頁看完，還能設推角語音鬧鐘。', try: el => el.click() },
  { id: 'report', inside: '.more-sheet', find: () => NSW('[data-report]').find(vis), s: '遇到問題可以直接在這裡回報，能附截圖。' },
  { id: 'search', find: () => q('.sc-page input[data-k="sq"]'), s: '沒有日文輸入法也搜得到：打中文譯名、英文或羅馬拼音，例如 lost、goukoku。', try: () => songSearch(true) },
  { id: 'yt', find: () => firstVis('.sc-page [data-yt-song] > a'), s: '歌曲旁的小圖示直接開 YouTube 上的 MV，另開分頁。' },
];

/* ---- 功能動作 ---- */
// Live2D 桌寵：交給 js/gx.js 的快速開關（change 委派 .nav-sw input[data-k]），用一個看不到的暫時開關觸發
function petEnable() {
  if (petOn()) return;
  const box = document.createElement('div');
  box.className = 'nav-sw'; box.setAttribute('data-on', '1'); box.hidden = true;
  box.innerHTML = '<input type="checkbox" data-k="pet" checked>';
  document.body.appendChild(box);
  box.firstChild.dispatchEvent(new Event('change', { bubbles: true }));
  box.remove();
  markUsed('pet');
}
// 歌曲搜尋：到歌曲頁、填一個羅馬拼音的例子
function songSearch(here) {
  if (!here && A.state.page !== 'songs') A.go('songs');
  setTimeout(() => { try { A.setState({ sq: 'lost', sp: 1 }); } catch (e) {} const i = q('.sc-page input[data-k="sq"]'); if (i) i.focus({ preventScroll: true }); }, here ? 0 : 350);
  markUsed('search');
}

/* ---- 看得到嗎：有框、在畫面裡、沒被捲動容器切掉 ---- */
function vis(el) {
  if (!el || !el.isConnected || !el.getClientRects().length) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 4 || r.height < 4) return false;
  let t = r.top, b = r.bottom, l = r.left, rr = r.right;
  for (let p = el.parentElement, n = 0; p && p !== document.body && n < 30; p = p.parentElement, n++) {
    const cs = getComputedStyle(p);
    if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
    const pr = p.getBoundingClientRect();
    t = Math.max(t, pr.top); b = Math.min(b, pr.bottom); l = Math.max(l, pr.left); rr = Math.min(rr, pr.right);
  }
  // 底部導覽列／播放列（js/overlay.js 算的 --ov-bottom）蓋住的那一截不算；在全螢幕播放器、手機「更多」、快速開關面板裡的不用扣
  const bot = el.closest('.amp-full,.more-sheet,.hsw-p') ? 0 : ovBottom();
  t = Math.max(t, 0); b = Math.min(b, innerHeight - bot); l = Math.max(l, 0); rr = Math.min(rr, innerWidth);
  if (b - t < r.height * 0.85 - 1 || rr - l < Math.min(r.width, 14)) return false;   // 大半截要露出來才算（指著被切掉一半的按鈕不好看）
  if (getComputedStyle(el).visibility === 'hidden') return false;
  // 被別的東西蓋住（詳情視窗、選單、背景遮罩…）也算看不到：看露出來那塊的中心點最上面是誰（略過這支自己的氣泡）
  const top = (document.elementsFromPoint((l + rr) / 2, (t + b) / 2) || []).find(h => !h.closest('.tw-tip'));
  return !top || el === top || el.contains(top) || top.contains(el);
}
// 清單裡第一個看得到的（照畫面由上往下，捲過頭的就停）
function firstVis(sel) {
  for (const x of document.querySelectorAll(sel)) {
    const r = x.getBoundingClientRect();
    if (r.bottom < 0) continue; if (r.top > innerHeight) break;
    if (vis(x)) return x;
  }
  return null;
}
function target(t) { let el = null; try { el = t.find(); } catch (e) {} return el && vis(el) ? el : null; }
const want = t => on() && !seen(t.id) && !used(t.id);

/* ---- 小提示：排隊、畫、跟著目標、收掉 ---- */
function request(t) {
  const id = 'tip-' + t.id;
  cur = { t, id, shown: false };
  OV.request({
    id, priority: PRIO, ctx: true, inside: t.inside,
    valid: () => { const ok = !!(cur && cur.t === t && target(t) && want(t)); if (!ok && cur && cur.t === t) cur = null; return ok; },
    show: () => showTip(t),
    defer: () => { if (cur && cur.t === t) cur = null; },   // 這次造訪的額度用完：不記「看過了」，下次再出
  });
}
function showTip(t) {
  const el = target(t);
  if (!cur || cur.t !== t || !el) { cur = null; OV.done('tip-' + t.id); return; }
  const f = FEAT_BY[t.id], canTry = t.try && (!t.canTry || t.canTry(el));
  const tip = document.createElement('div');
  tip.className = 'tw-tip'; tip.setAttribute('role', 'dialog'); tip.setAttribute('aria-modal', 'false'); tip.setAttribute('aria-labelledby', 'tw-tip-t');
  tip.innerHTML = '<i class="tw-ar" aria-hidden="true"></i><div class="tw-th"><span class="new">NEW</span><b id="tw-tip-t">' + esc(f.t) + '</b></div>'
    + '<p aria-live="polite">' + esc(t.s) + '</p><div class="tw-ta"><button type="button" class="set-btn tw-ok">知道了</button>'
    + (canTry ? '<button type="button" class="set-btn set-btn-p tw-try">試試看</button>' : '') + '</div>';
  const ring = document.createElement('div'); ring.className = 'tw-ring'; ring.setAttribute('aria-hidden', 'true');
  // 氣泡裡的點擊不往外傳：快速開關面板、手機「更多」不會因為點了氣泡就收起來
  tip.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b) return;
    const go = b.classList.contains('tw-try'), tg = target(t);
    closeTip(true);
    if (go) { markUsed(t.id); if (tg || !t.find) try { t.try(tg); } catch (er) {} }
  });
  tip.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeTip(true); } });
  // 快速開關裡的提示（Live2D 桌寵等）：直接在那一列下面展開，不浮在其他開關上面
  const inl = !!el.closest('.nsw');
  if (inl) { tip.classList.add('inl'); el.after(tip); } else { document.body.appendChild(ring); document.body.appendChild(tip); }
  Object.assign(cur, { shown: true, el: tip, ring, inl, lost: 0, seenT: setTimeout(() => { if (cur && cur.t === t) markSeen(t.id); }, SEEN_MS) });
  place(el);
  requestAnimationFrame(() => tip.classList.add('in'));
  loop();
}
function closeTip(ack) {
  const c = cur; if (!c) return;
  cur = null;
  clearTimeout(c.seenT); cancelAnimationFrame(c.raf);
  if (ack) markSeen(c.t.id);
  if (c.el) c.el.remove(); if (c.ring) c.ring.remove();
  if (c.shown) OV.done(c.id); else OV.cancel(c.id);
}
function loop() {
  if (!cur || !cur.shown) return;
  if (used(cur.t.id)) return closeTip(true);   // 使用者自己按下去了（點了電台、打開桌寵…）：提示功成身退
  if (cur.t.shut && cur.t.shut()) return closeTip(true);
  const el = target(cur.t);
  if (!el || !on()) {   // 目標不見了：給 0.25 秒緩衝（面板重畫、捲動中閃一下），還是不見就收掉；看夠了的算看過
    if (!cur.lost) cur.lost = performance.now();
    else if (performance.now() - cur.lost > 250) return closeTip(false);
    cur.el.style.visibility = cur.ring.style.visibility = 'hidden';
  } else { cur.lost = 0; cur.el.style.visibility = cur.ring.style.visibility = ''; if (!cur.inl) place(el); else if (el.nextElementSibling !== cur.el) el.after(cur.el); }
  cur.raf = requestAnimationFrame(loop);
}
function place(el) {
  const tip = cur.el, ring = cur.ring, r = el.getBoundingClientRect();
  const vw = root.clientWidth || innerWidth, vh = innerHeight, M = 10, G = 12;
  const bot = el.closest('.amp-full,.more-sheet') ? 0 : ovBottom();   // 氣泡也不蓋到底部導覽列／播放列
  const bw = Math.min(300, vw - M * 2);
  if (tip._w !== bw) { tip.style.width = bw + 'px'; tip._w = bw; }
  const bh = tip.offsetHeight, maxB = vh - bot - M;
  const below = maxB - r.bottom >= bh + G || maxB - r.bottom >= r.top;
  let top = below ? r.bottom + G : r.top - G - bh;
  top = Math.max(M, Math.min(maxB - bh, top));
  const cx = r.left + r.width / 2;
  const left = Math.max(M, Math.min(vw - bw - M, cx - bw / 2));
  tip.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
  tip.dataset.side = below ? 'b' : 't';
  tip.style.setProperty('--ax', Math.round(Math.max(18, Math.min(bw - 18, cx - left))) + 'px');
  ring.style.transform = 'translate(' + Math.round(r.left - 4) + 'px,' + Math.round(r.top - 4) + 'px)';
  ring.style.width = Math.round(r.width + 8) + 'px'; ring.style.height = Math.round(r.height + 8) + 'px';
}
// 每次畫面變動：看哪個目標剛出現（從看不到變成看得到），還沒提示過就排隊。一次只排一則
function tips() {
  if (!OV) return;
  if (!on()) { if (cur) closeTip(false); return; }
  for (const t of TIPS) {
    if (!(cur && cur.t === t) && !want(t)) { armed[t.id] = false; continue; }   // 看過或用過的不再量版面（量 getClientRects 很貴）
    const ok = !!target(t), was = armed[t.id];
    armed[t.id] = ok;
    if (cur && cur.t === t) { if (!ok && !cur.shown) { const c = cur; cur = null; OV.cancel(c.id); } continue; }
    if (!ok || was || cur || !want(t)) continue;
    request(t);
  }
}

/* ---- 首頁「這週新功能」 ---- */
function weekItems() {
  const x = jget(K_WKX);
  return FEAT.filter(f => fresh(f) && !used(f.id) && !x[f.id]).slice(0, WK_MAX);
}
function weekHTML(items) {
  return '<div class="tw-wh"><span class="new">NEW</span><b>這週新功能</b><span class="tw-wn">' + items.length + ' 項還沒試過</span></div>'
    + '<button type="button" class="modal-x tw-wx" aria-label="關閉這週新功能">✕</button><div class="tw-wl">'
    + items.map(f => '<button type="button" class="tw-wi" data-tw-go="' + f.id + '"' + (f.attr ? ' ' + f.attr : '') + ' style="--c:' + f.c + '"><span class="tw-ic">' + IC[f.id] + '</span>'
      + '<span class="tw-wt"><b>' + esc(f.t) + '</b><span>' + esc(f.s) + '</span></span>' + IC.go + '</button>').join('')
    + '</div><button type="button" class="tw-wall" data-tw-all="1">所有更新紀錄</button>';
}
function week() {
  const page = q('.sc-page');
  const items = on() && A && A.state && A.state.page === 'home' && page ? weekItems() : [];
  if (!items.length) { if (wk) { wk.remove(); wk = null; } return; }
  if (!wk) {
    wk = document.createElement('div');
    wk.className = 'spot tw-week'; wk.setAttribute('role', 'region'); wk.setAttribute('aria-label', '這週新功能');
    if (OV) wk.setAttribute('data-ov-hold', '');   // 先藏著，等 js/overlay.js 排到它才露出（不會先閃一下）
    wk.addEventListener('click', weekClick);
  }
  const key = items.map(f => f.id).join();
  if (wk._k !== key) { wk._k = key; wk.innerHTML = weekHTML(items); }
  // 放在最上面那幾張卡片（問卷、角色選擇、新功能、App 推薦）後面、頁面內容前面
  let ref = null;
  for (const c of page.children) { if (c === wk || c.matches('.stage-head,.sv-entry,.spot')) continue; ref = c; break; }
  if (wk.parentNode !== page || (ref ? wk.nextElementSibling !== ref : page.lastElementChild !== wk)) page.insertBefore(wk, ref);
}
function weekClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.classList.contains('tw-wx')) {   // 關掉：這幾項（含還沒輪到的）都不再列，有新的功能才再出現
    const x = jget(K_WKX); FEAT.filter(fresh).forEach(f => { x[f.id] = 1; }); jset(K_WKX, x);
    return week();
  }
  if (b.dataset.twAll) return A.go('whatsnew');
  const f = FEAT_BY[b.dataset.twGo]; if (!f) return;
  markUsed(f.id);
  if (f.go) { try { f.go(); } catch (er) {} }   // data-oshi／data-report 的由 js/gx.js、js/report.js 的委派接手
  week();
}
// 舊的單張新功能卡（js/discover.js）：這週新功能在的時候先藏起來
function oldSpot() {
  document.querySelectorAll('.sc-page > .spot:not(.tw-week)').forEach(el => {
    const hide = !!wk && wk.isConnected && !!el.querySelector('.new');
    if (hide !== el.hasAttribute('data-tw-hide')) { if (hide) el.setAttribute('data-tw-hide', ''); else el.removeAttribute('data-tw-hide'); }
  });
}

/* ---- 快速開關的「新功能提示」那一列 ---- */
function rowHTML() {
  return '<span>新功能提示</span><button type="button" class="tw-rs" title="看過的新功能提示全部重新出現">重設</button>'
    + '<input type="checkbox" role="switch" aria-label="新功能提示" data-tw-sw="1"' + (on() ? ' checked' : '') + '><i></i>';
}
function rows() {
  document.querySelectorAll('.nav-sw .nsw').forEach(box => {
    let r = box.querySelector('.tw-r');
    if (!r) {
      r = document.createElement('label'); r.className = 'nsw-r tw-r'; r.innerHTML = rowHTML();
      box.insertBefore(r, box.querySelector('.nsw-oshi'));
    } else { const i = r.querySelector('input'); if (i.checked !== on()) i.checked = on(); }
  });
}

/* ---- 「點過了」：在站上自己用過那個功能 ---- */
const USE_SEL = [
  ['radio', '.amp-rd[data-act="rdgo"],.amp-ch[data-act="rdgo"]'], ['drama', '[data-drama]'], ['ktv', '.kr-ktvb'], ['oshi', '[data-oshi]'],
  ['report', '[data-report]'], ['yt', '[data-yt-song] a,.ytl-box a,.ytl-row a'],
];
function onClick(e) {
  const t = e.target; if (!t || !t.closest) return;
  for (const [id, s] of USE_SEL) if (t.closest(s)) markUsed(id);
  if (t.closest('.tw-rs')) {   // 重設：看過、點過、關掉的紀錄全部清掉
    e.preventDefault(); e.stopPropagation();
    jset(K_SEEN, null); jset(K_USED, null); jset(K_WKX, null);
    try { localStorage.removeItem(K_OFF); } catch (er) {}
    Object.keys(armed).forEach(k => { armed[k] = false; });
    toast('新功能提示已重設，會再提示一次');
    soon();
  }
  setTimeout(soon, 80); setTimeout(soon, 420);   // 點了多半會打開什麼（面板、選單）：馬上看一次
}
function onChange(e) {
  const t = e.target; if (!t || !t.matches) return;
  if (t.matches('input[data-tw-sw]')) {
    try { if (t.checked) localStorage.removeItem(K_OFF); else localStorage.setItem(K_OFF, '1'); } catch (er) {}
    if (!t.checked && cur) closeTip(false);
    soon();
  } else if (t.matches('.nav-sw input[data-k="pet"]') && t.checked) markUsed('pet');
}
function onInput(e) { const t = e.target; if (t && t.matches && t.matches('input[data-k="sq"]') && /[a-z]{2}/i.test(t.value)) markUsed('search'); }

const CSS = `
.tw-tip{position:fixed;left:0;top:0;z-index:9450;box-sizing:border-box;padding:12px 14px 12px;border:1.5px solid color-mix(in oklab,var(--accent-solid,#0b8fa3) 55%,var(--border));border-radius:14px;
  background:var(--card);color:var(--text);box-shadow:0 14px 34px -12px rgba(10,14,28,.45),0 2px 6px rgba(10,14,28,.12);font-size:13px;line-height:1.6;opacity:0;will-change:transform}
.tw-tip.in{opacity:1;transition:opacity .18s ease-out}
.tw-tip.inl{position:relative;z-index:auto;transform:none!important;width:auto!important;margin:4px 0 8px;box-shadow:none}
.tw-tip.inl .tw-ar{top:-7.5px;left:22px;border-right:0;border-bottom:0;border-radius:3px 0 0 0}
.tw-tip .tw-ar{position:absolute;left:calc(var(--ax,50%) - 7px);width:12px;height:12px;background:var(--card);border:1.5px solid color-mix(in oklab,var(--accent-solid,#0b8fa3) 55%,var(--border));transform:rotate(45deg)}
.tw-tip[data-side="b"] .tw-ar{top:-7.5px;border-right:0;border-bottom:0;border-radius:3px 0 0 0}
.tw-tip[data-side="t"] .tw-ar{bottom:-7.5px;border-left:0;border-top:0;border-radius:0 0 3px 0}
.tw-th{display:flex;align-items:center;gap:7px;margin-bottom:3px}.tw-th b{font-size:14px;color:var(--ink,var(--text))}
.tw-tip p{margin:0;color:var(--text-2)}
.tw-ta{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}.tw-ta .set-btn{min-height:36px;padding:0 14px}
.tw-ring{position:fixed;left:0;top:0;z-index:9449;box-sizing:border-box;border-radius:12px;pointer-events:none;border:2px solid var(--accent-solid,#0b8fa3);
  box-shadow:0 0 0 4px color-mix(in oklab,var(--accent-solid,#0b8fa3) 22%,transparent);animation:twPulse 1.6s ease-in-out infinite}
@keyframes twPulse{50%{box-shadow:0 0 0 8px color-mix(in oklab,var(--accent-solid,#0b8fa3) 8%,transparent)}}
[data-tw-hide]{display:none!important}
.tw-week{display:block;position:relative;margin-bottom:16px;background:linear-gradient(135deg,color-mix(in oklab,var(--accent-solid,#0b8fa3) 9%,var(--card)),var(--card) 70%)}
.tw-wh{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-right:40px;margin-bottom:10px}.tw-wh b{font-size:15px}
.tw-wn{font-size:12px;color:var(--text-3)}
.tw-wx{position:absolute;top:10px;right:10px}
.tw-wl{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}
.tw-wi{display:flex;align-items:center;gap:11px;min-height:60px;padding:9px 10px 9px 9px;border:1px solid var(--border);border-radius:var(--r-md,12px);background:var(--card);color:var(--text);font:inherit;text-align:left;cursor:pointer}
.tw-wi:hover{border-color:color-mix(in oklab,var(--c) 55%,var(--border));background:color-mix(in oklab,var(--c) 6%,var(--card))}
.tw-wi:focus-visible,.tw-wall:focus-visible,.tw-rs:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.tw-ic{flex:none;width:38px;height:38px;display:grid;place-items:center;border-radius:11px;background:color-mix(in oklab,var(--c) 15%,var(--card));color:color-mix(in oklab,var(--c) 78%,var(--ink,#000))}
.tw-ic svg{width:20px;height:20px}
.tw-wt{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.tw-wt b{font-size:13.5px;color:var(--ink,var(--text))}
.tw-wt span{font-size:12px;line-height:1.5;color:var(--text-2);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.tw-chev{flex:none;width:16px;height:16px;color:var(--text-3)}
.tw-wall{margin-top:8px;min-height:32px;padding:0 4px;border:0;background:none;color:var(--accent-deep,var(--accent));font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.tw-r .tw-rs{flex:none;min-height:28px;padding:0 9px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2,transparent);color:var(--text-2);font:inherit;font-size:11.5px;font-weight:700;cursor:pointer}
.tw-r .tw-rs:hover{color:var(--accent-deep,var(--accent))}
/* 手機：2 欄格子、只留圖示＋標題，四項一次看得到，不用左右滑，也不把活動主視覺擠到第二屏 */
@media (max-width:600px){.tw-week{padding:14px 12px 10px}.tw-wh{padding-right:44px;margin-bottom:8px}.tw-wx{top:8px;right:8px}
  .tw-wl{grid-template-columns:1fr 1fr;gap:6px}
  .tw-wi{min-height:52px;gap:8px;padding:7px 8px}.tw-ic{width:32px;height:32px;border-radius:9px}.tw-ic svg{width:18px;height:18px}
  .tw-wt b{font-size:13px;line-height:1.3}.tw-wt span,.tw-chev{display:none}.tw-wall{margin:4px 0 0}}
@media (prefers-reduced-motion:reduce){.tw-tip,.tw-tip.in{transition:none}.tw-ring{animation:none}}
`;

/* 畫面變動時最多每 400ms 掃一次（以前每個 DOM 變動的下一格都掃，選歌視窗一次插 700 多張封面就連續強迫排版好幾秒） */
let lastTick = 0, tickT = 0;
function soon() {
  if (tickQ || tickT) return;
  const wait = 400 - (Date.now() - lastTick);
  if (wait > 0) { tickT = setTimeout(() => { tickT = 0; soon(); }, wait); return; }
  tickQ = requestAnimationFrame(() => { tickQ = 0; lastTick = Date.now(); tick(); });
}
function tick() {
  if (!A || document.documentElement.classList.contains('cs-gaming') || document.querySelector('.spk-ov')) return;   // 選歌視窗開著時也不掃（蓋住整頁，不會出提示）   // 譜面模擬器全螢幕／遊玩中（html.cs-gaming）網站介面都藏起來了：先不掃，離開時 DOM 變動會再叫一次
  try { rows(); } catch (e) {}
  if (ovReady) { try { week(); oldSpot(); } catch (e) {} }   // 排隊模組載好才畫，卡片才不會先閃一下
  try {   // 播歌時開著全螢幕播放器超過 12 秒：律動波紋看過了（小提示在這之前出）
    if (!q('.amp-full.playing:not(.closing)')) vizT = 0;
    else if (!vizT) vizT = Date.now();
    else if (Date.now() - vizT > 12000) markUsed('viz');
  } catch (e) {}
  try { tips(); } catch (e) {}
}

/* 給測試／除錯用：目前的狀態 */
export function state() { return { on: on(), seen: Object.keys(jget(K_SEEN)), used: Object.keys(jget(K_USED)), tip: cur && cur.t.id, shown: !!(cur && cur.shown), week: weekItems().map(f => f.id) }; }

export function mount(app) {
  if (A || !app) return;
  A = app;
  const st = document.createElement('style'); st.id = 'tw-css'; st.textContent = CSS; document.head.appendChild(st);
  addEventListener('click', onClick, true);
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  setInterval(() => { if (!document.hidden) soon(); }, 1000);   // 開合面板只改 class（快速開關）、捲動到目標：一秒對一次就夠
  addEventListener('scroll', () => { if (!cur) soon(); }, { passive: true, capture: true });
  import(new URL(OV_URL, location.origin).href).then(m => { OV = app._overlay || m; ovReady = true; soon(); }).catch(() => { OV = null; ovReady = true; soon(); });
  try { app._tips = { state, reset: () => { jset(K_SEEN, null); jset(K_USED, null); jset(K_WKX, null); soon(); } }; } catch (e) {}
  soon();
}
