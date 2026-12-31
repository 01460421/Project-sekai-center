/* ---------- 全站滿意度評分（js/gx.js 開站後才載這支，主程式沒有預算） ----------
   一、自動詢問：只問常來的人，而且一次造訪最多一次、不跟其他彈窗搶。
     · 條件（全部成立才問）：
         不是第一次造訪（sessionStorage 記這次造訪算過了沒；localStorage 記造訪次數 ≥ 2）
         ＋（造訪過 3 個不同的日子，或累計「有在用」滿 8 分鐘：分頁看得到、最近 60 秒內有點按／捲動／打字，每 15 秒記一次）
         ＋ 60 天內沒評過、沒按過 ✕；7 天內沒按過「之後再說」；3 天內沒出現過（出現了沒理它、直接離開也算）
       計數都存在 localStorage['sekai-rate']（讀寫都包 try/catch；無痕模式寫不進去就永遠不問，不會出錯）。
     · 不問的時候：練歌房（state.page === 'karaoke'，唱歌中最不該打斷）、管理後台、全螢幕（document.fullscreenElement）、
       全螢幕播放器 .amp-full、任何對話框（.modal、[aria-modal="true"]、回報問題 .rp、問卷 .sv、手機「更多」…）開著時。
       已經出現了又遇到這些情況：先藏起來，關掉之後再放回來。
     · 交給 js/overlay.js 排隊：priority 12（比歡迎引導 100、語言提示 90、問卷 80、角色 40、小幫手 35、新功能卡 30／31、
       新功能小提示 25、App 推薦 20 都低），passive（更優先的來了就先收起來、之後放回來），算在「一次造訪最多 2 個」裡。
     · 樣子：右下角（手機是底部、左右各留 12px）一張小卡，不擋畫面、沒有遮罩；直接點星星就打開完整表單。
       位置避開手機導覽列與迷你播放列（js/overlay.js 的 --ov-bottom）和客服鈕 .hp-fab。
       「之後再說」＝7 天後再問；✕＝60 天內不再問。
   二、隨時可評：任何帶 data-rate 的元素點了就開表單（快速開關面板裡「給網站評分」，js/gx.js 畫的）。冷卻只管自動詢問。
   三、表單：1～5 顆星（radiogroup，方向鍵可換、每顆至少 44px）→ 選了星之後才出現「最喜歡」「最想改進」（可複選的小標籤）、
       選填留言（最多 500 字）→ 送出到 Worker 的 POST /rate。送出成功：謝謝畫面；3 顆星以下多一個「回報問題」，
       按了把留言帶進回報表單（js/report.js 的 open()）。
       另外附上：目前頁面、語言、程式版本、平台（phone／tablet／desktop／pwa／twa）、這台瀏覽器的匿名亂數（Worker 只存雜湊，
       用來讓同一個人 30 天內再評時覆蓋舊的）。不帶 cookie（credentials: 'omit'）、不收帳號與裝置細節。
   四、後台「滿意度」分頁：模板 templates/admin-page.html 的 #rt-adm 出現時才載 js/admrate.js 畫統計（Worker 的 /rate/stats）。 */

const OV_URL = '/js/overlay.min.js?v=07985b46a3', RP_URL = '/js/report.js?v=1ce7dc8a71', EM_URL = '/js/errmsg.min.js?v=b4612f56ce', AD_URL = '/js/admrate.js?v=e52dc6a98c';
const GAMES = 'https://games.project-sekai-center.com';
const K = 'sekai-rate', KS = 'sekai-rate-s';
const DAY = 864e5, NEED_DAYS = 3, NEED_MS = 8 * 60e3, COOL = 60 * DAY, LATER = 7 * DAY, SHOWN = 3 * DAY, TICK = 15e3, IDLE = 60e3;
const PRIO = 12, MAX_C = 500;
export const AREAS = [['event', '活動與榜線'], ['gacha', '卡池'], ['music', '歌曲與播放器'], ['karaoke', '練歌房'], ['db', '圖鑑'], ['calc', '計算工具'], ['story', '劇情'], ['ui', '介面設計'], ['speed', '速度'], ['other', '其他']];
const SLAB = ['很不滿意', '不太滿意', '普通', '滿意', '非常滿意'];
const SARIA = ['1 顆星：很不滿意', '2 顆星：不太滿意', '3 顆星：普通', '4 顆星：滿意', '5 顆星：非常滿意'];
/* 畫面上的字都放這裡（樣板字串裡只放 ${T.x}）：tools/i18n-strings.mjs 才會一條一條抓到、英日詞典對得上 */
const T = {
  pt: '喜歡 SEKAI 資源中心嗎？', pp: '花 10 秒幫網站評個分，讓我們知道哪裡做得好、哪裡要加強。', later: '之後再說',
  px: '關閉，60 天內不再詢問', pxt: '不再詢問', pg: '點星星評分（1 到 5 顆星）',
  title: '給網站評分', close: '關閉', q: '整體來說，你對 SEKAI 資源中心滿意嗎？', pick: '點星星評分',
  lk: '最喜歡哪些部分？', im: '最想改進哪些部分？', multi: '選填，可複選', more: '想多說一點嗎？', opt: '選填',
  ph: '例如：最常用哪個功能、哪裡用起來卡卡的、希望加什麼',
  priv: '匿名送出：不會收集帳號、Email 或 Cookie，只附上目前頁面、語言、版本與裝置類型（勾了「附上目前頁面狀態」才另附網址、設定與畫面尺寸）。IP 只存無法還原的雜湊，用來防止洗版。',
  send: '送出評分', thx: '謝謝你的評分！', thx2: '每一則都會看，我們會照大家的意見決定先改哪裡。',
  low: '遇到不好用的地方嗎？用「回報問題」可以附上截圖與裝置資訊，站長會直接處理。', report: '回報問題',
  st: '附上目前頁面狀態，方便重現問題', std: '網址、網站設定與畫面尺寸；不含帳號、玩家 ID 或其他個資。', stv: '看會送出的內容',
};
/* 「附上目前頁面狀態」：網址路徑與參數（名稱像 token／code／key／email／玩家 id 的整個不送）、伺服器、語言、主題、顯示版本、
   程式版本、視窗與螢幕尺寸、像素比、是否從主畫面開啟。Worker（worker/src/rate.js 的 cleanState）會再用同一套白名單過濾一次。 */
const SENS = /token|code|key|secret|pass|auth|session|sig|state|email|mail|uid|pid|player/i;
function pageState() {
  const q = {};
  try { new URLSearchParams(location.search).forEach((v, k) => { if (Object.keys(q).length < 12 && /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(k) && !SENS.test(k)) q[k] = String(v).slice(0, 80); }); } catch (e) {}
  const st = { path: (location.pathname.replace(/[^A-Za-z0-9._~\/-]/g, '') || '/').slice(0, 120), srv: APP && APP.SRV === 'jp' ? 'jp' : 'tw', ver: appVer(),
    vw: innerWidth, vh: innerHeight, sw: (screen && screen.width) || 0, sh: (screen && screen.height) || 0, dpr: Math.round((devicePixelRatio || 1) * 100) / 100 };
  if (Object.keys(q).length) st.q = q;
  const l = langNow(); if (l) st.lang = l;
  /* 以前看的是 .dark，但站上的 class 是 theme-dark／theme-light（跟隨系統時兩個都沒有），結果暗色使用者一律回報成 light */
  const tc = root.classList; let dk = tc.contains('theme-dark');
  if (!dk && !tc.contains('theme-light')) { try { dk = matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) {} }
  st.theme = dk ? 'dark' : 'light';
  try { const k = APP && APP.skinNow ? String(APP.skinNow() || '') : ''; if (/^[a-z0-9-]{1,16}$/.test(k)) st.skin = k; } catch (e) {}
  try { if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) st.pwa = true; } catch (e) {}
  return st;
}
const root = document.documentElement;
let APP = null, OV = null;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const fill = (s, ...a) => String(s).replace(/\{(\d)\}/g, (m, i) => (a[+i] != null ? a[+i] : m));
const api = () => (APP && APP.GAMES_API) || GAMES;
const hap = k => { try { const h = window.sekaiHaptic; if (h && typeof h[k] === 'function') h[k](); } catch (e) {} };

/* ---------- 本機計數（全部包 try/catch） ---------- */
function load() { try { const o = JSON.parse(localStorage.getItem(K) || 'null'); if (o && typeof o === 'object') return o; } catch (e) {} return {}; }
function save(o) { try { localStorage.setItem(K, JSON.stringify(o)); return true; } catch (e) { return false; } }
function upd(f) { const o = load(); f(o); save(o); return o; }
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
function countVisit() {
  let first = false;
  try { if (!sessionStorage.getItem(KS)) { sessionStorage.setItem(KS, '1'); first = true; } } catch (e) { return; }   // sessionStorage 不能用：不算（也就不會問）
  upd(o => {
    if (first) o.vis = (+o.vis || 0) + 1;
    const t = today();
    if (o.day !== t) { o.day = t; o.days = (+o.days || 0) + 1; }
  });
}
function cid() {
  const o = load();
  if (typeof o.cid === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(o.cid)) return o.cid;
  let s = '';
  try { s = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join(''); } catch (e) { s = (Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 24); }
  if (s.length < 16) s = s.padEnd(16, '0');
  o.cid = s; return save(o) ? s : '';   // 存不進去就不帶（Worker 改用 IP 認人）
}
/* 該不該問（不管畫面情況） */
export function due(o) {
  o = o || load();
  const now = Date.now();
  if ((+o.vis || 0) < 2) return false;
  if (!((+o.days || 0) >= NEED_DAYS || (+o.ms || 0) >= NEED_MS)) return false;
  return now >= (+o.until || 0);
}
/* 現在畫面上方不方便問 */
const BUSY = '.amp-full,.modal,[aria-modal="true"],.rp,.rt,.sv[role=dialog],.more-sheet,.cmdk,.hp-panel,#boot,#sc-intro,.sb[role=dialog],.oshi[role=dialog]';
function ctxOk() {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) return false;
    const pg = (APP && APP.state && APP.state.page) || '';
    if (pg === 'karaoke' || pg === 'admin') return false;   // 練歌房唱歌中、管理後台：不問
    for (const el of document.querySelectorAll(BUSY)) if (el.getClientRects().length) return false;
  } catch (e) {}
  return true;
}

/* ---------- 「有在用」的時間 ---------- */
let lastAct = 0, lastTick = 0;
function onAct() { lastAct = Date.now(); }
function tick() {
  const now = Date.now(), dt = Math.min(TICK, now - (lastTick || now)); lastTick = now;
  if (!document.hidden && now - lastAct < IDLE && dt > 0) upd(o => { o.ms = Math.min(1e9, (+o.ms || 0) + dt); });
  check();
}

/* ---------- 平台、版本 ---------- */
export function plat() {
  const ua = navigator.userAgent || '', mp = navigator.maxTouchPoints || 0;
  try { if (/^android-app:/.test(document.referrer || '') || /[?&]src=twa/.test(location.search || '') || localStorage.getItem('sekai-in-twa')) return 'twa'; } catch (e) {}
  try { if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) return 'pwa'; } catch (e) {}
  if (/iPad|Tablet/.test(ua) || (/Macintosh/.test(ua) && mp > 1) || (/Android/.test(ua) && !/Mobile/.test(ua))) return 'tablet';
  if (/iPhone|iPod|Mobile|Android/.test(ua)) return 'phone';
  return 'desktop';
}
function appVer() { const sc = document.querySelector('script[src*="app.min.js"],script[src*="app.js"]'); const m = sc && /[?&]v=([0-9a-f]+)/.exec(sc.getAttribute('src') || ''); return m ? m[1] : ''; }
function langNow() { const l = (APP && APP.state && APP.state.lang) || root.lang || ''; return /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(l) ? l : ''; }
function pageNow() { const p = (APP && APP.state && APP.state.page) || ''; return /^[A-Za-z0-9_-]{1,40}$/.test(p) ? p : ''; }

/* ---------- 圖示 ---------- */
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.9l2.75 5.72 6.3.78-4.62 4.36 1.16 6.24L12 16.95 6.41 20l1.16-6.24L2.95 9.4l6.3-.78z"/></svg>';
const IC = {
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/></svg>',
  flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>',
};

const CSS = `
.rt-pr,.rt,.rt-scrim{--rt-on:#f2a900;--rt-on-ink:#b77a00;--rt-off:var(--text-3,#999)}
.rt-pr *,.rt *{box-sizing:border-box}
/* 自動詢問的小卡 */
.rt-pr{position:fixed;z-index:9300;right:16px;bottom:var(--rt-b,16px);width:min(340px,calc(100vw - 32px));padding:14px 12px 10px 16px;
  background:var(--card,#fff);color:var(--text,#222);border:1px solid var(--border,#ddd);border-radius:var(--r-lg,16px);
  box-shadow:0 18px 44px -16px rgba(15,20,40,.45),0 2px 6px rgba(15,20,40,.1);font-size:13px;animation:rtUp .26s cubic-bezier(.2,1.1,.3,1)}
.rt-pr[hidden],.rt-pr.rt-off{display:none}
.rt-pr b{display:block;font-size:15px;font-weight:800;color:var(--ink,var(--text));padding-right:40px;line-height:1.4}
.rt-pr p{margin:3px 0 6px;color:var(--text-2,#555);line-height:1.55;padding-right:8px}
.rt-px{position:absolute;top:6px;right:6px;width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:12px;background:transparent;color:var(--text-3,#888);cursor:pointer}
.rt-px:hover{background:var(--card-2,#f3f3f6);color:var(--text,#222)}.rt-px svg{width:16px;height:16px}
.rt-pst{display:flex;gap:2px;margin:0 0 2px -6px}
.rt-pa{display:flex;justify-content:flex-end;margin-top:2px}
.rt-later{min-height:44px;padding:0 12px;border:0;border-radius:var(--r-pill);background:transparent;color:var(--text-2,#555);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.rt-later:hover{background:var(--card-2,#f3f3f6)}
@media (max-width:600px){.rt-pr{left:12px;right:12px;width:auto}}
/* 星星（小卡與表單共用） */
.rt-s{width:48px;height:48px;display:grid;place-items:center;padding:0;border:0;border-radius:12px;background:transparent;color:var(--rt-off);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s}
.rt-s svg{width:34px;height:34px;fill:transparent;stroke:currentColor;stroke-width:1.6;stroke-linejoin:round;transition:fill .12s,color .12s}
.rt-s.on{color:var(--rt-on-ink)}.rt-s.on svg{fill:var(--rt-on)}
.rt-s:hover{transform:scale(1.08)}.rt-s:active{transform:scale(.94)}
.rt-s:focus-visible{outline:2px solid var(--accent,#0eb3c5);outline-offset:0}
/* 表單 */
.rt-scrim{position:fixed;inset:0;z-index:9390;background:rgba(15,20,40,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);animation:rtFade .2s ease}
.rt{position:fixed;z-index:9400;left:50%;top:50%;transform:translate(-50%,-50%);width:min(480px,calc(100vw - 24px));max-height:calc(100dvh - 32px);display:flex;flex-direction:column;
  background:var(--card,#fff);color:var(--text,#222);border:1px solid var(--border,#ddd);border-radius:var(--r-lg,18px);box-shadow:0 30px 80px -20px rgba(20,30,70,.45);font-size:14px;animation:rtIn .22s cubic-bezier(.2,1.1,.3,1)}
.rt-hd{display:flex;align-items:center;gap:10px;padding:12px 10px 10px 18px;border-bottom:1px solid var(--border,#ddd)}
.rt-hd b{flex:1;font-size:16px;font-weight:800;color:var(--ink,var(--text))}
.rt-x{width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:var(--r-md,10px);background:transparent;color:var(--text-2,#555);cursor:pointer}
.rt-x:hover{background:var(--card-2,#f3f3f6)}.rt-x svg{width:18px;height:18px}
.rt-bd{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px 18px 6px}
.rt-lead{margin:0 0 6px;font-size:14px;font-weight:700;color:var(--text,#222);text-align:center}
.rt-stars{display:flex;justify-content:center;gap:4px}
.rt-stars .rt-s{width:52px;height:52px}.rt-stars .rt-s svg{width:38px;height:38px}
.rt-sl{min-height:20px;margin:2px 0 12px;text-align:center;font-size:13px;font-weight:800;color:var(--text-3,#888)}
.rt-sl.on{color:var(--rt-on-ink)}
.rt-l{display:block;font-size:12.5px;font-weight:800;color:var(--text-2,#555);margin:4px 0 7px}
.rt-l small{font-weight:600;color:var(--text-3,#888);margin-left:6px}
.rt-chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.rt-chip{min-height:40px;padding:0 13px;border:1px solid var(--border,#ddd);border-radius:var(--r-pill);background:var(--card,#fff);color:var(--text-2,#555);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.rt-chip:hover{border-color:var(--accent,#0eb3c5)}
.rt-chip[aria-pressed="true"]{background:var(--cta,var(--accent,#0eb3c5));border-color:transparent;color:#fff}
.rt-chip:focus-visible{outline:2px solid var(--accent,#0eb3c5);outline-offset:2px}
@media (pointer:coarse){.rt-chip{min-height:44px}}
.rt-ta{width:100%;min-height:84px;resize:vertical;font:inherit;font-size:16px;line-height:1.55;color:var(--text,#222);background:var(--card-2,#f6f6f9);border:1px solid var(--border,#ddd);border-radius:var(--r-md,10px);padding:10px 12px}
.rt-ta:focus{outline:2px solid var(--accent,#0eb3c5);outline-offset:0;border-color:transparent}
.rt-cnt{text-align:right;font-size:11px;color:var(--text-3,#888);margin:3px 0 10px}
.rt-stk{display:flex;align-items:flex-start;gap:9px;padding:8px 10px;border:1px solid var(--border,#ddd);border-radius:10px;margin:2px 0 6px;cursor:pointer;min-height:44px;box-sizing:border-box}
.rt-stk input{flex:none;width:18px;height:18px;margin:2px 0 0;accent-color:var(--cta,#076d76)}.rt-stk span{display:flex;flex-direction:column;gap:1px;min-width:0}
.rt-stk b{font-size:12.5px;color:var(--text,#222)}.rt-stk small{font-size:11.5px;color:var(--text-3,#888);line-height:1.5}
.rt-stv{font-size:11.5px;color:var(--text-3,#888);margin:0 0 8px}.rt-stv summary{cursor:pointer;min-height:28px}
.rt-stv pre{margin:4px 0 0;max-height:140px;overflow:auto;padding:6px 8px;border-radius:8px;background:var(--card-2,#f4f4f4);font-size:11px;white-space:pre-wrap;word-break:break-all}
.rt-priv{display:flex;gap:8px;font-size:11.5px;line-height:1.6;color:var(--text-3,#888);margin:4px 0 8px}
.rt-priv svg{width:16px;height:16px;flex:none;margin-top:1px;color:var(--ok,#2a9d6a)}
.rt-ft{display:flex;align-items:center;gap:10px;padding:10px 18px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border,#ddd)}
.rt-msg{flex:1;font-size:12px;color:var(--bad,#d33);min-width:0}
.rt-go{min-height:44px;padding:0 22px;border:0;border-radius:var(--r-pill);background:var(--cta,var(--accent,#0eb3c5));color:#fff;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.rt-go[disabled]{opacity:.45;cursor:default}
.rt-btn{display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 16px;border:1px solid var(--border,#ddd);border-radius:var(--r-pill);background:var(--card,#fff);color:var(--text,#222);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.rt-btn:hover{border-color:var(--accent,#0eb3c5)}.rt-btn svg{width:17px;height:17px}
.rt-done{text-align:center;padding:22px 6px 12px}
.rt-done>svg{width:52px;height:52px;color:var(--ok,#2a9d6a)}
.rt-done b{display:block;font-size:17px;margin:8px 0 4px;color:var(--ink,var(--text))}
.rt-done p{margin:0 0 12px;font-size:13px;color:var(--text-2,#555);line-height:1.7}
.rt-low{margin:6px 0 4px;padding:12px 14px;border:1px dashed var(--border,#ddd);border-radius:var(--r-md,12px);background:var(--card-2,#f6f6f9);text-align:left}
.rt-low p{margin:0 0 10px;font-size:12.5px}
@media (max-width:600px){
  .rt{left:0;right:0;top:auto;bottom:0;transform:none;width:auto;max-height:calc(100dvh - env(safe-area-inset-top,0px) - 12px);border-radius:22px 22px 0 0;animation:rtUp .28s cubic-bezier(.2,1.1,.3,1)}
}
@keyframes rtFade{from{opacity:0}}
@keyframes rtIn{from{opacity:0;transform:translate(-50%,-46%)}}
@keyframes rtUp{from{transform:translateY(30px);opacity:0}}
@media (prefers-reduced-motion:reduce){.rt,.rt-pr,.rt-scrim{animation:none}.rt-s,.rt-s svg{transition:none}.rt-s:hover,.rt-s:active{transform:none}}
:root.theme-dark .rt,:root.theme-dark .rt-pr{--rt-on:#ffc233;--rt-on-ink:#ffc233}
@media (prefers-color-scheme:dark){:root:not(.theme-light) .rt,:root:not(.theme-light) .rt-pr{--rt-on:#ffc233;--rt-on-ink:#ffc233}}
@media (forced-colors:active){.rt-s.on svg{fill:CanvasText}}
`;

/* ---------- 自動詢問的小卡 ---------- */
let pr = null, H = null, live = false, placeT = 0;
/* 排隊中、顯示中、或這次造訪已經被延到下次：都不要再排（看 js/overlay.js 自己的狀態，不自己猜） */
function pending() {
  try { const s = OV.state(); return s.active === 'rate' || s.queue.indexOf('rate') >= 0 || s.deferred.indexOf('rate') >= 0; } catch (e) { return !!H; }
}
function request() {
  if (!OV || el || pending()) return;
  H = OV.request({
    id: 'rate', priority: PRIO, passive: true,
    show: showPrompt, hide: hidePrompt,
    valid: () => (live || due()) && ctxOk() && !el,   // 輪到時再看一次：已經評過、換到練歌房、開了對話框就不出
  });
}
function showPrompt() {
  if (!live) upd(o => { o.until = Math.max(+o.until || 0, Date.now() + SHOWN); o.shown = Date.now(); });   // 出現了沒理它、直接離開：3 天內不再出
  live = true;
  if (!pr) {
    pr = document.createElement('aside'); pr.className = 'rt-pr';
    pr.setAttribute('role', 'dialog'); pr.setAttribute('aria-modal', 'false'); pr.setAttribute('aria-labelledby', 'rt-pr-t');
    pr.innerHTML = `<button type="button" class="rt-px" data-a="x" title="${T.pxt}" aria-label="${T.px}">${IC.x}</button>
      <b id="rt-pr-t">${T.pt}</b><p>${T.pp}</p>
      <div class="rt-pst" role="group" aria-label="${T.pg}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rt-s" data-s="${n}" aria-label="${esc(SARIA[n - 1])}">${STAR}</button>`).join('')}</div>
      <div class="rt-pa"><button type="button" class="rt-later" data-a="later">${T.later}</button></div>`;
    pr.addEventListener('click', onPrompt);
    pr.addEventListener('pointerover', e => { const b = e.target.closest && e.target.closest('.rt-s'); paint(pr, b ? +b.dataset.s : 0); });
    pr.addEventListener('pointerleave', () => paint(pr, 0));
    document.body.appendChild(pr);
  }
  pr.hidden = false; pr.classList.remove('rt-off');
  place(); [300, 900, 2200].forEach(t => setTimeout(place, t));   // 迷你播放列、客服鈕可能還在滑進來（沒有 DOM 變動），多量幾次
}
function hidePrompt() { if (pr) pr.hidden = true; }   // 被更優先的提示蓋掉：overlay 會把它放回佇列，輪到時再呼叫 showPrompt
function closePrompt(until) {
  if (until) upd(o => { o.until = Math.max(+o.until || 0, Date.now() + until); });
  live = false;
  if (pr) { pr.remove(); pr = null; }
  const h = H; H = null;
  try { if (h) h.done(); else if (OV) OV.done('rate'); } catch (e) {}
}
function onPrompt(e) {
  const b = e.target.closest && e.target.closest('[data-a],[data-s]'); if (!b) return;
  if (b.dataset.s) { const n = +b.dataset.s; closePrompt(LATER); open(n); return; }   // 開了表單沒送出：當作「之後再說」
  if (b.dataset.a === 'later') { closePrompt(LATER); toast('好的，過幾天再問你'); }
  else if (b.dataset.a === 'x') { closePrompt(COOL); toast('不會再主動詢問；想評分時可以在「快速開關」找到「給網站評分」'); }
}
function toast(m) { try { APP && APP._toast && APP._toast(tr(m), 3200); } catch (e) {} }
/* 位置：避開底部導覽列／迷你播放列（--ov-bottom）與客服鈕 */
function place() {
  if (!pr || pr.hidden) return;
  const ovB = parseFloat(root.style.getPropertyValue('--ov-bottom')) || 0;
  let b = ovB ? ovB + 4 : 16;
  const r = pr.getBoundingClientRect(), vh = innerHeight;
  for (const s of ['.hp-fab', '.dock-bar', '.amp-mini:not(.disc)']) {
    const x = document.querySelector(s); if (!x || !x.getClientRects().length) continue;
    const q = x.getBoundingClientRect(), cs = getComputedStyle(x);
    if (q.width < 2 || q.height < 2 || cs.visibility === 'hidden' || +cs.opacity < 0.1 || q.top >= vh) continue;
    if (q.left < r.right && q.right > r.left) b = Math.max(b, Math.ceil(vh - q.top + 10));
  }
  b = Math.min(b, Math.max(16, vh - r.height - 70));   // 畫面很矮時最多抬到頁首下面
  pr.style.setProperty('--rt-b', b + 'px');
}
function check() {
  try {
    if (pr && live && !pr.hidden) {   // 正在顯示：遇到練歌房、全螢幕、對話框先藏起來，關掉之後放回來
      const off = !ctxOk(); pr.classList.toggle('rt-off', off);
      if (!off) place();
      return;
    }
    if (OV && !el && (live || due()) && ctxOk() && !pending()) request();
  } catch (e) {}
}

/* ---------- 表單 ---------- */
let el = null, scrim = null, prevFocus = null, F = null, busy = false;
function paint(box, n) {
  if (!box) return;
  const sel = F && box === el ? F.stars : 0, k = n || sel;
  box.querySelectorAll('.rt-s').forEach(b => b.classList.toggle('on', +b.dataset.s <= k));
}
function closeHosts() {
  document.querySelectorAll('.hd-sw.open').forEach(b => { b.classList.remove('open'); const x = b.querySelector('.hsw-b'); if (x) x.setAttribute('aria-expanded', 'false'); });
  try { if (APP && APP.state && APP.state.sheet) APP.setState({ sheet: false }); } catch (e) {}
}
const chips = g => AREAS.map(([k, n]) => `<button type="button" class="rt-chip" data-g="${g}" data-k="${k}" aria-pressed="false">${esc(n)}</button>`).join('');
export function open(stars) {
  if (el) return;
  closeHosts();
  if (pr && live) closePrompt(LATER);
  prevFocus = document.activeElement;
  F = { stars: 0, likes: [], improves: [], comment: '' }; busy = false;
  scrim = document.createElement('div'); scrim.className = 'rt-scrim';
  el = document.createElement('section'); el.className = 'rt';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'rt-title');
  el.innerHTML = `<div class="rt-hd"><b id="rt-title">${T.title}</b><button type="button" class="rt-x" data-a="close" title="${T.close}" aria-label="${T.close}">${IC.x}</button></div>
  <div class="rt-bd">
    <p class="rt-lead" id="rt-q">${T.q}</p>
    <div class="rt-stars" role="radiogroup" aria-labelledby="rt-q" aria-required="true">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rt-s" role="radio" aria-checked="false" tabindex="${n === 1 ? 0 : -1}" data-s="${n}" aria-label="${esc(SARIA[n - 1])}">${STAR}</button>`).join('')}</div>
    <div class="rt-sl" data-sl aria-hidden="true">${T.pick}</div>
    <div data-more hidden>
      <div class="rt-l" id="rt-lk">${T.lk}<small>${T.multi}</small></div>
      <div class="rt-chips" role="group" aria-labelledby="rt-lk">${chips('likes')}</div>
      <div class="rt-l" id="rt-im">${T.im}<small>${T.multi}</small></div>
      <div class="rt-chips" role="group" aria-labelledby="rt-im">${chips('improves')}</div>
      <label class="rt-l" for="rt-c">${T.more}<small>${T.opt}</small></label>
      <textarea id="rt-c" class="rt-ta" maxlength="${MAX_C}" placeholder="${T.ph}"></textarea>
      <div class="rt-cnt"><span data-n>0</span> / ${MAX_C}</div>
      <label class="rt-stk"><input type="checkbox" id="rt-st" checked><span><b>${T.st}</b><small>${T.std}</small></span></label>
      <details class="rt-stv"><summary>${T.stv}</summary><pre translate="no" data-stv></pre></details>
    </div>
    <div class="rt-priv">${IC.shield}<span>${T.priv}</span></div>
  </div>
  <div class="rt-ft"><span class="rt-msg" data-msg role="status"></span><button type="button" class="rt-go" data-a="send" disabled>${T.send}</button></div>`;
  document.body.appendChild(scrim); document.body.appendChild(el);
  el.addEventListener('click', onClick);
  el.addEventListener('keydown', onStarKey);
  const sg = el.querySelector('.rt-stars');
  sg.addEventListener('pointerover', e => { const b = e.target.closest && e.target.closest('.rt-s'); if (b) paint(el, +b.dataset.s); });
  sg.addEventListener('pointerleave', () => paint(el, 0));
  const ta = el.querySelector('#rt-c');
  ta.addEventListener('input', () => { el.querySelector('[data-n]').textContent = ta.value.length; });
  { const pv = el.querySelector('[data-stv]'); if (pv) pv.textContent = JSON.stringify(pageState(), null, 1); }
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  if (stars >= 1 && stars <= 5) setStars(stars, false);
  const fo = () => { try { const t = el && el.querySelector('.rt-s[tabindex="0"]'); if (t && !el.contains(document.activeElement)) t.focus(); } catch (e) {} };
  fo(); setTimeout(fo, 40);   // 先同步給焦點；點的入口在面板裡、面板收起來時瀏覽器可能把焦點丟回 body，所以稍後再補一次
}
export function close() {
  if (!el) return;
  document.removeEventListener('keydown', onKey, true);
  el.remove(); scrim.remove(); el = scrim = null; F = null;
  try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (e) {}
}
function onKey(e) {
  if (!el) return;
  if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
  if (e.key === 'Tab') {   // 焦點留在對話框裡（星星是 roving tabindex：只有選中的那顆在 Tab 順序裡）
    const f = [...el.querySelectorAll('button:not([disabled]),textarea,input,summary')].filter(x => x.offsetParent !== null && x.tabIndex >= 0);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
}
/* radiogroup：方向鍵換星（跟原生 radio 一樣，移到就選），Home／End 跳頭尾 */
function onStarKey(e) {
  const b = e.target.closest && e.target.closest('.rt-stars .rt-s'); if (!b) return;
  const n = +b.dataset.s;
  let t = 0;
  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = Math.min(5, n + 1);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = Math.max(1, n - 1);
  else if (e.key === 'Home') t = 1; else if (e.key === 'End') t = 5;
  else if (e.key === ' ' || e.key === 'Enter') t = n;
  if (!t) return;
  e.preventDefault();
  setStars(t, true);
}
function setStars(n, focus) {
  if (!el || !F) return;
  hap('select');   // 先震：iPhone 的觸覺是點一個藏起來的系統開關，會把焦點帶走，所以焦點最後才放回星星上
  F.stars = n;
  let cur = null;
  el.querySelectorAll('.rt-stars .rt-s').forEach(b => { const s = +b.dataset.s, on = s === n; b.setAttribute('aria-checked', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; if (on) cur = b; });
  paint(el, 0);
  const sl = el.querySelector('[data-sl]'); sl.textContent = SLAB[n - 1]; sl.classList.add('on');
  const more = el.querySelector('[data-more]'); if (more.hidden) more.hidden = false;
  el.querySelector('[data-a="send"]').disabled = busy;
  if (focus && cur) cur.focus();
}
function msg(t) { const m = el && el.querySelector('[data-msg]'); if (m) m.textContent = t ? tr(t) : ''; }
function onClick(e) {
  const b = e.target.closest && e.target.closest('[data-a],[data-s],[data-g]'); if (!b || !el.contains(b)) return;
  if (b.dataset.s && b.closest('.rt-stars')) { setStars(+b.dataset.s, true); return; }
  if (b.dataset.g) {
    const g = F[b.dataset.g], k = b.dataset.k, i = g.indexOf(k);
    if (i >= 0) g.splice(i, 1); else g.push(k);
    b.setAttribute('aria-pressed', i >= 0 ? 'false' : 'true');
    return;
  }
  const a = b.dataset.a;
  if (a === 'close') close();
  else if (a === 'send') send();
  else if (a === 'report') toReport(b.dataset.pre || '');
}
async function send() {
  if (!el || busy || !F.stars) return;
  const go = el.querySelector('[data-a="send"]');
  busy = true; go.disabled = true; go.textContent = tr('送出中…'); msg('');
  const comment = el.querySelector('#rt-c').value.trim().slice(0, MAX_C);
  const body = { stars: F.stars, likes: F.likes.slice(), improves: F.improves.slice(), comment, page: pageNow(), lang: langNow(), ver: appVer(), plat: plat(), cid: cid() };
  const stk = el.querySelector('#rt-st'); if (stk && stk.checked) body.st = pageState();
  if (!body.cid) delete body.cid;
  const me = el;   // 送出途中關掉又重開表單：舊請求的結果不能寫到新表單上
  try {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(() => { try { ctl && ctl.abort(); } catch (er) {} }, 20000);
    let r;
    try { r = await fetch(api() + '/rate', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }); }
    catch (er) { throw (er && er.name === 'AbortError') ? Object.assign(new Error('timeout'), { name: 'TimeoutError' }) : er; }
    finally { clearTimeout(to); }
    let j = null; try { j = await r.json(); } catch (er) {}
    if (!r.ok || !j || !j.ok) throw Object.assign(new Error((j && j.message) || ''), { status: r.status, st: r.status, code: j && j.error });
    upd(o => { o.rated = Date.now(); o.until = Math.max(+o.until || 0, Date.now() + COOL); });
    if (el !== me) return;
    hap('success');
    done(body.stars, comment);
  } catch (e) {
    if (el !== me) return;
    busy = false;
    go.disabled = false; go.textContent = tr(T.send);
    const why = await sendErr(e);
    if (el !== me) return;
    msg(why);
    hap('error');
  }
}
/* 送出失敗：限流、伺服器說了原因就照它說；其他交給 js/errmsg.js 判斷離線／逾時／故障（載不到就用一句通用的） */
async function sendErr(e) {
  if (e && e.st === 429) return e.message || '今天已經評過好幾次了，明天再來';
  if (e && e.st >= 400 && e.st < 500 && e.message) return fill('送出失敗：{0}', e.message);
  try {
    const m = await import(new URL(EM_URL, location.origin).href);
    if (m && typeof m.describe === 'function') {
      const i = m.describe(e && e.st ? e.st : e, { what: '評分', op: 'send', src: '評分伺服器' });
      return i.title + '。' + (i.kind === 'offline' ? i.hint : '選擇還留著，稍後再送一次。');
    }
  } catch (er) {}
  return '評分沒有送出，選擇還留著，稍後再送一次。';
}
function done(stars, comment) {
  if (!el) return;
  const pre = fill(tr('（網站評分 {0} 星）'), stars) + (comment ? '\n' + comment : '');
  el.querySelector('.rt-bd').innerHTML = `<div class="rt-done" data-done>${IC.ok}<b>${T.thx}</b><p>${T.thx2}</p>
    ${stars <= 3 ? `<div class="rt-low" data-low><p>${T.low}</p><button type="button" class="rt-btn" data-a="report" data-pre="${esc(pre)}">${IC.flag}<span>${T.report}</span></button></div>` : ''}</div>`;
  el.querySelector('.rt-ft').innerHTML = `<span class="rt-msg"></span><button type="button" class="rt-go" data-a="close">${T.close}</button>`;
  setTimeout(() => { const b = el && (el.querySelector('[data-a="report"]') || el.querySelector('.rt-ft [data-a="close"]')); if (b) b.focus(); }, 30);
}
function toReport(pre) {
  close();
  import(new URL(RP_URL, location.origin).href).then(m => { if (m && typeof m.open === 'function') m.open(pre); })
    .catch(() => { const b = document.querySelector('[data-report]'); if (b) b.click(); });
}

/* ---------- 後台「滿意度」分頁（#rt-adm）：載 js/admrate.js 畫 ---------- */
let adEl = null, adP = null;
function adWatch() {
  const box = document.getElementById('rt-adm');
  if (box === adEl) return;
  adEl = box;
  if (!box) return;
  if (!adP) adP = import(new URL(AD_URL, location.origin).href).catch(e => { adP = null; throw e; });
  adP.then(m => m.mount(box, APP, AREAS)).catch(() => { if (box.isConnected) box.textContent = tr('統計模組載入失敗，請重新整理'); });
}

/* 給測試／除錯用 */
export function state() { const o = load(); return { vis: +o.vis || 0, days: +o.days || 0, ms: +o.ms || 0, until: +o.until || 0, rated: +o.rated || 0, due: due(o), ctx: ctxOk(), live, pending: pending(), open: !!el, plat: plat() }; }

/* ---------- 掛上 ---------- */
export function mount(app) {
  if (APP) return; APP = app;
  const st = document.createElement('style'); st.id = 'rt-css'; st.textContent = CSS; document.head.appendChild(st);
  countVisit();
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest && e.target.closest('[data-rate]');
    if (t) { e.preventDefault(); e.stopPropagation(); open(+t.getAttribute('data-rate-s') || 0); }
  }, true);
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, onAct, { passive: true, capture: true }));
  addEventListener('scroll', onAct, { passive: true, capture: true });
  lastTick = Date.now();
  setInterval(tick, TICK);
  const soon = () => { clearTimeout(placeT); placeT = setTimeout(place, 120); };
  addEventListener('resize', soon);
  ['transitionend', 'animationend'].forEach(ev => document.addEventListener(ev, e => { if (pr && live && e.target !== pr) soon(); }, true));   // 播放列展開／收合、浮動鈕移位之後重新避開
  document.addEventListener('fullscreenchange', check);
  let q = 0;
  new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; adWatch(); if (live) check(); }); }).observe(document.body, { childList: true, subtree: true });
  adWatch();
  import(new URL(OV_URL, location.origin).href).then(m => { OV = app._overlay || m; setTimeout(check, 4000); }).catch(() => {});   // 開站先等 4 秒：引導、語言提示這些先排好
  try { app._rate = window.sekaiRate = { state, open, check, reset: () => { try { localStorage.removeItem(K); sessionStorage.removeItem(KS); } catch (e) {} } }; } catch (e) {}   // 同 window.sekaiOverlay：給測試／除錯用
}
