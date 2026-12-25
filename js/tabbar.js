/* ---------- 分頁籤選單（js/gx.js 開站後載這支，主程式沒有預算） ----------
   以前站上的分頁籤（功能家族的 .subtabs、後台第二排 .adm-tabs）在手機上是一列橫滑：要找的那一顆常常在畫面外，
   最後一顆只露出半個字（「訂…」），使用者說「很難滑到想要的功能」。橫滑本身就是問題，所以這裡不加漸層或箭頭，而是：
   · 不橫滑、全部列出來：手機排成每列 2～3 顆的格子，桌機一排換行；每一顆前面有線條圖示、完整名稱，不截字
   · 選中的那一顆實心底色＋aria-current；數量小標（未讀、筆數）照舊
   · 手機上 5 顆以上時平常收成一條「目前：流量與錯誤　切換 ▾」，點了才展開格子，選完自動收回，內容不會被擠到下面去
   · 超過 6 顆的列分組：手機格子裡每組上面一行小標題，桌機用一條細分隔線
   · 每顆至少 44px 高；左右鍵在籤之間移動焦點，Esc 收回展開的格子
   做法：MutationObserver 找到 .subtabs、.adm-tabs 與帶 data-tabbar 的列，只加屬性與樣式（圖示是 ::before 或序號 .ix 的 SVG 遮罩），
   不動 React 的節點與事件；收合狀態的點擊在列上用捕獲階段攔下來（不會傳到 React 的 onClick）。 */

const SEL = '.subtabs,.adm-tabs,[data-tabbar]';
const HS = ':is(.chips-scroll,[data-hs])';
const ON = '[aria-selected="true"],[aria-current="page"],[aria-current="true"],[aria-pressed="true"]';
const PHONE = '(max-width:640px)';
const COLLAPSE_MIN = 5;   // 手機上幾顆以上才收成「目前：…」

/* 線條圖示（24×24、2px 圓頭線）：當 ::before 的遮罩，顏色跟著文字 */
const G = {
  home: "<path d='M4 11l8-7 8 7v9h-5v-6H9v6H4z'/>",
  star: "<path d='M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'/>",
  bell: "<path d='M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4'/>",
  flag: "<path d='M5 21V4h11.5l-2.2 4.2 2.2 4.3H5'/>",
  info: "<circle cx='12' cy='12' r='9'/><path d='M12 11v5.5M12 7.6h.01'/>",
  hist: "<path d='M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5M12 8v4.5l3 2'/>",
  globe: "<circle cx='12' cy='12' r='9'/><path d='M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18'/>",
  trophy: "<path d='M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20.5h7M10 17h4'/>",
  db: "<ellipse cx='12' cy='6' rx='7' ry='2.8'/><path d='M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8'/>",
  line: "<path d='M3.5 20.5h17M5 16l4.5-5 3.5 3 6-7'/>",
  target: "<circle cx='12' cy='12' r='8.5'/><circle cx='12' cy='12' r='4.5'/><path d='M12 12h.01'/>",
  search: "<circle cx='11' cy='11' r='6.5'/><path d='M16 16l4.5 4.5'/>",
  cal: "<rect x='4' y='5' width='16' height='15' rx='2.5'/><path d='M4 10h16M8.5 3v4M15.5 3v4'/>",
  spark: "<path d='M12 3l1.9 5.6 5.6 1.4-5.6 1.9-1.9 5.6-1.9-5.6L4.5 10l5.6-1.4zM18.5 16.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z'/>",
  clock: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3.2 2'/>",
  bars: "<path d='M6 20v-8M12 20V5M18 20v-5M3.5 20h17'/>",
  mega: "<path d='M4 10v4h3l7 4.5v-13L7 10zM17.5 9a4 4 0 0 1 0 6'/>",
  play: "<circle cx='12' cy='12' r='9'/><path d='M10 8.5l5.5 3.5-5.5 3.5z'/>",
  link: "<path d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'/>",
  calc: "<rect x='5' y='3' width='14' height='18' rx='2.5'/><path d='M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01'/>",
  users: "<circle cx='9' cy='8.5' r='3.2'/><path d='M3.5 19.5a5.5 5.5 0 0 1 11 0M15.5 5.6a3.2 3.2 0 0 1 0 6M17 14.3a5.5 5.5 0 0 1 3.5 5.2'/>",
  car: "<path d='M5 12l2-5h10l2 5M3.5 12h17v4.5h-17zM7 19.5v-3M17 19.5v-3M7.5 14.2h.01M16.5 14.2h.01'/>",
  chat: "<path d='M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z'/>",
  card: "<rect x='6' y='3' width='12' height='18' rx='2'/><path d='M9.5 16.5h5M12 7.5l1.2 2.4 2.6.3-1.9 1.8.5 2.6L12 13.4l-2.4 1.2.5-2.6-1.9-1.8 2.6-.3z'/>",
  book: "<path d='M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z'/>",
  image: "<rect x='3.5' y='5' width='17' height='14' rx='2'/><circle cx='9' cy='10' r='1.6'/><path d='M4 17l5-4.5 3.5 3 3-2.5 4.5 4'/>",
  person: "<circle cx='12' cy='8' r='3.8'/><path d='M4.8 20.5a7.2 7.2 0 0 1 14.4 0'/>",
  shirt: "<path d='M9 3.5L4 6l1.5 4.5L8 9.5v11h8v-11l2.5 1L20 6l-5-2.5a3 3 0 0 1-6 0z'/>",
  cube: "<path d='M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9'/>",
  box: "<path d='M3.5 7.5h17v3h-17zM5 10.5V20h14v-9.5M10 14h4'/>",
  music: "<path d='M9 18V5.5l11-2.5v13'/><circle cx='6' cy='18' r='3'/><circle cx='17' cy='16' r='3'/>",
  phones: "<path d='M4 15v-3a8 8 0 0 1 16 0v3'/><rect x='3.5' y='14' width='4' height='6.5' rx='1.5'/><rect x='16.5' y='14' width='4' height='6.5' rx='1.5'/>",
  mic: "<rect x='9' y='3' width='6' height='11' rx='3'/><path d='M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7'/>",
  gift: "<rect x='4' y='8.5' width='16' height='4' rx='1'/><path d='M5.5 12.5V20h13v-7.5M12 8.5V20M12 8.5C10.5 4 6.5 5 8 8.5M12 8.5C13.5 4 17.5 5 16 8.5'/>",
  heart: "<path d='M12 20.2s-7.2-4.3-7.2-9.6A4.1 4.1 0 0 1 12 8.1a4.1 4.1 0 0 1 7.2 2.5c0 5.3-7.2 9.6-7.2 9.6z'/>",
  swap: "<path d='M4 8h14l-3.5-3.5M20 16H6l3.5 3.5'/>",
  sliders: "<path d='M4 7h9M17 7h3M4 17h3M11 17h9'/><circle cx='15' cy='7' r='2.2'/><circle cx='9' cy='17' r='2.2'/>",
  cart: "<path d='M3.5 4.5H6l2 11h10.5l2-8H7'/><circle cx='9.5' cy='19.5' r='1.3'/><circle cx='17' cy='19.5' r='1.3'/>",
  grid: "<rect x='4' y='4' width='7' height='7' rx='1.6'/><rect x='13' y='4' width='7' height='7' rx='1.6'/><rect x='4' y='13' width='7' height='7' rx='1.6'/><rect x='13' y='13' width='7' height='7' rx='1.6'/>",
  quest: "<circle cx='12' cy='12' r='9'/><path d='M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 17.2h.01'/>",
  check: "<circle cx='12' cy='12' r='9'/><path d='M8 12.3l2.7 2.7 5.3-5.5'/>",
  gear: "<circle cx='12' cy='12' r='3'/><path d='M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8'/>",
  shield: "<path d='M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z'/>",
  pulse: "<path d='M3 12h4l2.5-6 4 12 2.5-6H21'/>",
  phone: "<rect x='7' y='3' width='10' height='18' rx='2.5'/><path d='M11 17.5h2'/>",
  laptop: "<rect x='5' y='5' width='14' height='10' rx='1.5'/><path d='M3 19h18'/>",
  desk: "<rect x='3' y='4' width='18' height='12' rx='1.5'/><path d='M9 20h6M12 16v4'/>",
  frame: "<rect x='3.5' y='3.5' width='17' height='17' rx='2.5'/><rect x='7.5' y='7.5' width='9' height='9' rx='1'/>",
};
/* 頁 id → 圖示（功能家族分頁籤的 data-p）；後台分頁（data-v）；更新紀錄的功能區（data-v：空＝全部、0～4＝五個空間、x＝全站） */
const PAGE_IC = {
  home: 'home', favs: 'star', notices: 'bell', event: 'flag', evinfo: 'info', recap: 'hist', jpnow: 'globe',
  rank: 'trophy', borderdb: 'db', analysis: 'line', accuracy: 'target', lookup: 'search',
  calendar: 'cal', gacha: 'spark', sched: 'clock', twpend: 'clock', distrib: 'bars', news: 'mega', lives: 'play',
  wl3: 'link', wl3pow: 'calc', wlsup: 'users', car: 'car', bot: 'chat',
  cards: 'card', cardlib: 'book', art: 'image', bonuscards: 'star', skillmult: 'bars',
  chars: 'person', costumes: 'shirt', cos3d: 'cube', collect: 'box', songs: 'music', ost: 'phones', karaoke: 'mic',
  story: 'book', comics: 'image', fixtures: 'cube', mstalk: 'chat', bdayparty: 'gift', dolls: 'heart', materials: 'box', exchanges: 'swap',
  calc: 'calc', deckpro: 'sliders', teampower: 'users', gachasim: 'spark', plan: 'target', shop: 'cart',
  b30: 'image', mystudio: 'grid', namecard: 'card', stickers: 'image', wallpaper: 'image', sharezone: 'bars', songcard: 'image', chart: 'bars', chartsim: 'bars', guesswho: 'quest', guessjacket: 'quest', guessmusic: 'quest',
  profile: 'person', rate: 'check', haruki: 'link', account: 'person', settings: 'gear', botadm: 'sliders', admin: 'shield',
  tut: 'book', assistant: 'chat', qa: 'chat', whatsnew: 'grid', updates: 'hist', res: 'link', credits: 'heart', status: 'pulse', android: 'phone', mac: 'laptop', windows: 'desk',
};
/* 收集室的分類籤（data-v）：貼圖、稱號、邊框、收藏 BOX */
const COL_IC = { stamp: 'image', honor: 'trophy', frame: 'frame', shop: 'box' };
const ADM_IC = { overview: 'grid', reports: 'flag', rating: 'star', tele: 'pulse', users: 'users', watches: 'bell', ai: 'spark', health: 'shield' };
/* 計算中心的「計算項目」分頁籤（.subtabs 但用 data-k="ctab"＋data-v，不是 data-p）：以前沒對到圖示，::before 畫成一塊實心方塊 */
const CALC_IC = { ep: 'calc', eff: 'bars', moyu: 'clock', plan: 'target', mult: 'users', gacha: 'spark', support: 'mega', mysekai: 'cube', stam: 'pulse', rank: 'trophy', ctrl: 'sliders' };
const AREA_IC = { '': 'grid', 0: 'home', 1: 'flag', 2: 'card', 3: 'calc', 4: 'person', x: 'globe' };
/* 分組：{第一顆的 id: 小標題}，同一組在模板裡本來就連續排；只有超過 6 顆的列才分 */
const GROUPS = {
  subtabs: { tut: '學習與提問', whatsnew: '關於本站', android: 'App' },
  adm: { overview: '概況', users: '使用者與稽核', health: '系統' },
};

let APP = null;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const svg = g => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${G[g]}</svg>`)}")`;
const icRules = (sel, map, attr) => Object.entries(map).map(([k, g]) => `${sel}>[${attr}="${k}"]{--tb-ic:var(--tbi-${g})}`).join('');
const T = ':is(.subtabs,.adm-tabs,[data-tabbar])[data-tb]';
const I = `${T}>:is(button,a,[role="tab"])`;
const C = `${T}[data-tb-c]:not([data-tb-open])`;   // 手機收合中
/* 樣式（不寫 CSS 註解：樣板字串裡的中文會被翻譯工具當成介面字串）：
   · 全部列出、不橫滑：一排換行，蓋掉手機版原本的 nowrap＋橫滑＋右緣遮罩；每顆至少 44px，圖示畫在 ::before（功能家族分頁籤畫在序號 .ix 上）
   · 選中實心底色（後台分頁原本是白底膠囊、功能家族分頁籤預設是白底框線，跟沒選的分不太出來；舞台、SEKAI、文青版有自己的選中樣式，不蓋）
   · 桌機：組與組之間一條細分隔線（::after）
   · 手機：每列 2～3 顆的格子；分組的第一顆換到新的一列，上面用 ::after 寫小標題
   · 手機收成一條「目前：○○　切換 ▾」：只留選中的那一顆，列本身的 ::before／::after 寫開頭與「切換」
   · 後台的分頁列（data-tabbar-sticky）黏在頁首下面；手機上「重新整理」排在收合條右邊 */
const STYLE = `
:root{${Object.keys(G).map(g => `--tbi-${g}:${svg(g)}`).join(';')}}
${icRules('.subtabs[data-tb]', PAGE_IC, 'data-p')}${icRules('.subtabs[data-tb]', CALC_IC, 'data-k="ctab"][data-v')}${icRules('.subtabs[data-tb]', COL_IC, 'data-v')}${icRules('.adm-tabs[data-tb]', ADM_IC, 'data-v')}${icRules('.up-areas[data-tb]', AREA_IC, 'data-v')}
${T}{display:flex!important;flex-wrap:wrap!important;overflow:visible!important;gap:8px;padding-right:0!important;-webkit-mask-image:none!important;mask-image:none!important;contain:none!important}
${I}{position:relative;display:inline-flex;align-items:center;gap:7px;min-height:44px;flex:none;white-space:normal;text-align:left;line-height:1.3}
${I}[data-tb-ic]::before{content:"";width:18px;height:18px;flex:none;background:currentColor;-webkit-mask:var(--tb-ic) center/contain no-repeat;mask:var(--tb-ic) center/contain no-repeat}
:root .subtabs[data-tb] .ix{display:inline-block!important;width:18px;height:18px;flex:none;font-size:0!important;background:currentColor!important;-webkit-mask:var(--tb-ic) center/contain no-repeat!important;mask:var(--tb-ic) center/contain no-repeat!important;opacity:1!important}
.adm-tabs[data-tb]>[aria-selected="true"]{background:var(--sel-tint);color:var(--ink);box-shadow:inset 0 0 0 1px var(--sel-line)}
:root:not(.skin-literary):not(.skin-stage):not(.skin-sekai) .subtabs[data-tb]>.subtab[data-tb-on]{background:var(--sel-tint)!important;color:var(--ink)!important;border-color:var(--sel-line)!important;box-shadow:none}
:root:not(.skin-literary):not(.skin-stage):not(.skin-sekai) .subtabs[data-tb]>.subtab[data-tb-on] .ix{color:var(--accent-deep)}
:root:is(.skin-literary,.skin-stage,.skin-sekai) .subtabs[data-tb]>.subtab[data-tb-on] .ix{color:inherit}
${I}[data-tb-g]:not([data-tb-first]){margin-left:13px}
${I}[data-tb-g]:not([data-tb-first])::after{content:"";position:absolute;left:-11px;top:10px;bottom:10px;width:1px;background:var(--border)}
@media ${PHONE}{
  ${T}{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(min(100%,118px),1fr));gap:6px;align-items:end}
  ${I}{width:100%;min-width:0;margin:0;padding-left:12px;padding-right:10px;justify-content:flex-start;font-size:13px;align-self:end;height:auto}
  ${I}[data-tb-g],${I}[data-tb-g]:not([data-tb-first]){grid-column-start:1;margin:22px 0 0}
  ${I}[data-tb-g][data-tb-first]{margin-top:20px}
  ${I}[data-tb-g]::after,${I}[data-tb-g]:not([data-tb-first])::after{content:attr(data-tb-g);position:absolute;left:4px;top:-19px;bottom:auto;width:auto;background:none;font-size:11px;font-weight:800;letter-spacing:.04em;color:var(--text-3);white-space:nowrap;pointer-events:none}
  ${C}{display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:8px;min-height:54px;padding:4px 4px 4px 14px!important;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);box-shadow:var(--sh-xs);cursor:pointer}
  ${C}>:not([data-tb-on]){display:none!important}
  ${C}>[data-tb-on]{width:auto;flex:0 1 auto;margin:0}
  ${C}>[data-tb-on]::after{content:none!important}
  ${C}::before{content:attr(data-tb-now);flex:none;font-size:12px;font-weight:700;color:var(--text-3)}
  ${C}::after{content:attr(data-tb-sw);margin-left:auto;flex:none;display:inline-flex;align-items:center;min-height:44px;padding:0 32px 0 12px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230b819a' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") right 12px center/14px no-repeat;font-size:13px;font-weight:800;color:var(--accent-deep);white-space:nowrap}
  ${T}[data-tb-c][data-tb-open]{padding:10px!important;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);box-shadow:var(--sh-sm)}
}
@media ${PHONE}{${HS}[data-more]{-webkit-mask-image:none!important;mask-image:none!important;padding-right:0!important}
${HS}[data-more]::after{content:attr(data-more) " \\203A";position:sticky;right:0;flex:none;align-self:stretch;display:grid;place-items:center;min-width:44px;margin-left:-8px;padding:0 8px 0 14px;font-size:12px;font-weight:800;color:var(--text-2);background:linear-gradient(90deg,transparent,var(--hs-bg,var(--bg)) 12px);cursor:pointer}}
[data-tabbar-sticky]{position:sticky;top:var(--head-h,58px);z-index:15;padding-top:6px;padding-bottom:6px;background:color-mix(in oklab,var(--bg) 92%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
@media ${PHONE}{[data-tabbar-sticky]{flex-wrap:nowrap!important;align-items:flex-start!important}[data-tabbar-sticky]>[data-tb]{flex:1 1 0%!important;min-width:0}[data-tabbar-sticky]>button{flex:none;min-height:54px}}
`;

// 橫滑列（.chips-scroll、[data-hs]）：右邊還有幾顆沒露出來就在右緣釘「+N ›」，點了往右捲；底色取最近有底色的容器
function hsUpd(el) {
  const R = el.getBoundingClientRect().right, n = el.scrollWidth > el.clientWidth + 2 ? [...el.children].filter(c => c.getBoundingClientRect().right > R - 2).length : 0;
  setA(el, 'data-more', n ? '+' + n : null);
}
// [data-hs]：選中的捲進可視範圍，右邊扣掉「+N ›」的寬度
function hsCur(el) {
  const c = el.querySelector('[aria-selected="true"]'); if (!c || !phone()) return;
  const R = el.getBoundingClientRect(), r = c.getBoundingClientRect();
  el.scrollLeft += Math.min(r.left - R.left - 8, Math.max(0, r.right - R.right + 68));
}
function hs(el) {
  if (el._hs) return; el._hs = 1;
  let q = 0; const u = () => { if (!q) q = requestAnimationFrame(() => { q = 0; if (el.isConnected) hsUpd(el); }); };
  el.addEventListener('scroll', u, { passive: true });
  try { new ResizeObserver(u).observe(el); } catch (e) {}
  new MutationObserver(u).observe(el, { childList: true });
  if (el.hasAttribute('data-hs')) {
    const cur = () => requestAnimationFrame(() => { hsCur(el); u(); });
    new MutationObserver(cur).observe(el, { childList: true, characterData: true, subtree: true, attributeFilter: ['aria-selected'] });
    try { document.fonts.ready.then(cur); } catch (e) {}
    cur();
  }
  el.addEventListener('click', e => { if (e.target === el && el.hasAttribute('data-more') && e.clientX > el.getBoundingClientRect().right - 48) el.scrollBy({ left: el.clientWidth * .7, behavior: 'smooth' }); });
  for (let p = el.parentElement; p; p = p.parentElement) { const c = getComputedStyle(p).backgroundColor; if (c && !/rgba\(.*,\s*0\)|transparent/.test(c)) { el.style.setProperty('--hs-bg', c); break; } }
  u();
}
const phone = () => { try { return matchMedia(PHONE).matches; } catch (e) { return false; } };
const items = el => [...el.children].filter(c => c.matches('button,a,[role="tab"]'));
const kind = el => el.classList.contains('subtabs') ? 'subtabs' : el.classList.contains('adm-tabs') ? 'adm' : '';
const idOf = b => b.dataset.p != null ? b.dataset.p : b.dataset.v != null ? b.dataset.v : b.dataset.c || '';
const setA = (n, k, v) => { if (v == null || v === false) { if (n.hasAttribute(k)) n.removeAttribute(k); } else if (n.getAttribute(k) !== String(v)) n.setAttribute(k, v); };

/* 列有變動（換頁、換分頁、重畫）就重算：選中標記、圖示、分組、要不要收合、收合條上的字 */
function sync(el) {
  const list = items(el), grp = list.length > 6 ? GROUPS[kind(el)] : null;
  let first = true;
  list.forEach(b => {
    const tab = b.getAttribute('role') === 'tab', on = tab ? b.getAttribute('aria-selected') === 'true' : b.matches(ON);
    setA(b, 'data-tb-on', on ? '' : null);
    if (tab) setA(b, 'aria-current', on ? 'true' : null);   // 後台的 role=tab：選中那顆也標 aria-current（判斷選中只看 aria-selected，不然會被自己標的卡住）
    setA(b, 'data-tb-ic', b.querySelector('svg') || b.querySelector('.ix') || !getComputedStyle(b).getPropertyValue('--tb-ic').trim() ? null : '');
    const g = grp && grp[idOf(b)];
    setA(b, 'data-tb-g', g ? tr(g) : null);
    setA(b, 'data-tb-first', g && first ? '' : null); if (g) first = false;
  });
  const col = kind(el) !== 'subtabs' && list.length >= COLLAPSE_MIN && list.some(b => b.hasAttribute('data-tb-on'));
  setA(el, 'data-tb-c', col ? '' : null);
  if (!col) setA(el, 'data-tb-open', null);
  const lb = el.getAttribute('aria-label');
  setA(el, 'data-tb-now', lb ? lb + (/^(zh|ja)/i.test(document.documentElement.lang || 'zh') ? '：' : ': ') : tr('目前：'));
  setA(el, 'data-tb-sw', tr('切換'));
}
function enhance(el) {
  if (el._tb) return; el._tb = 1;
  el.setAttribute('data-tb', '');
  let q = 0;
  const kick = () => { if (!q) q = requestAnimationFrame(() => { q = 0; if (el.isConnected) sync(el); }); };
  new MutationObserver(kick).observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-selected', 'aria-current', 'aria-pressed', 'data-p', 'data-v'] });   // characterData：換語言時重翻收合條與小標題
  /* 手機收合時：點整條＝展開（攔在捕獲階段，選中那顆的 onClick 不會被觸發）；展開時點選中那顆或空白處＝收回；
     點別顆＝先收回、再交給原本的 onClick（內容與黏著列下面的位置馬上對得上） */
  el.addEventListener('click', e => {
    if (!phone() || !el.hasAttribute('data-tb-c')) return;
    const b = e.target.closest && e.target.closest('button,a,[role="tab"]');
    const open = el.hasAttribute('data-tb-open');
    if (open && b && b.parentElement === el && !b.hasAttribute('data-tb-on')) { setA(el, 'data-tb-open', null); return; }
    e.preventDefault(); e.stopPropagation();
    setA(el, 'data-tb-open', open ? null : '');
    if (!open) requestAnimationFrame(() => { const c = el.querySelector('[data-tb-on]') || items(el)[0]; try { c.focus({ preventScroll: true }); } catch (er) {} });
  }, true);
  el.addEventListener('keydown', e => {
    if (e.key === 'Escape' && el.hasAttribute('data-tb-open')) { setA(el, 'data-tb-open', null); const c = el.querySelector('[data-tb-on]'); if (c) c.focus(); return; }
    if (!/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const list = items(el).filter(c => c.offsetParent !== null), i = list.indexOf(e.target); if (i < 0) return;
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)));
    e.preventDefault(); if (j !== i) list[j].focus();
  });
  sync(el);
}
function scan() { if (document.documentElement.classList.contains('cs-gaming')) return; document.querySelectorAll(SEL).forEach(enhance); document.querySelectorAll('.chips-scroll,[data-hs]').forEach(hs); }

let on = false;
export function mount(app) {
  APP = app || APP;
  if (on) return; on = true;
  const st = document.createElement('style'); st.id = 'tb-css'; st.textContent = STYLE; document.head.appendChild(st);
  let q = 0;
  new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; scan(); }); }).observe(document.body, { childList: true, subtree: true });
  scan();
}
