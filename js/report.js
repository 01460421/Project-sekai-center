/* ---------- 站內「回報問題」（js/gx.js 開站後才載這支，主程式沒有預算） ----------
   一、入口：任何帶 data-report 的元素點了就開表單 —— 快速開關面板（頁首右上／手機「更多」，js/gx.js 畫的）與線上客服面板頁首（app.html）。
       不另加浮動按鈕。
   二、表單：一句描述（必填）、選填截圖（相簿選檔；電腦瀏覽器另有「截目前畫面」，用瀏覽器內建的分享畫面，不靠外部套件）、選填聯絡方式。
       截圖在前端壓成 webp（Safari 不支援 webp 編碼時改 jpeg），長邊最多 1600px、300 KB 內。
   三、自動附上（每一組都列在表單上、可以取消勾選，也可以展開看實際要送的內容）：
       · 頁面與設定：目前頁面、網址參數（名稱像 token／code／key 的值會拿掉）、伺服器、語言、主題、顯示版本、程式版本
       · 裝置與瀏覽器：UA、螢幕與視窗尺寸、像素比、是否從主畫面開啟、觸控點數、網路類型
       · 最近的錯誤：這支載入後攔 window error／unhandledrejection（最多 50 筆，只在記憶體），再加上主程式先前記過的錯誤訊息（app._teleSeen，只讀）
       · 播放紀錄：播放器 audio 的事件序列（loadstart、playing、pause、ended、error 代碼…、當下秒數、來源主機、音檔名）＋目前播放狀態＋預抓（js/prefetch.js 的 stats()）
         做法同 js/audiotest.js：包住 app._newAudio（呼叫原本的、只多掛 addEventListener）並每 2 秒看一次 app._audio，不改任何播放行為
       · 綁定的玩家 ID：預設不帶，使用者勾了才帶
       不收帳號、密碼、cookie、localStorage 的內容；送出時不帶 cookie（credentials: 'omit'）。IP 只在 Worker 端存雜湊。
   四、後台「使用者回報」分頁：模板 templates/admin-page.html 的 #rp-adm 出現時畫列表／詳細內容／標記已處理（Worker 的 /report/list、/report/<id>）。 */

import { describe } from '/js/errmsg.min.js?v=ea1659a194';   // 錯誤說法共用 js/errmsg.js
const GAMES = 'https://games.project-sekai-center.com';
const MAX_DESC = 1000, MAX_IMG = 300 * 1024, LONG = 1600, MAX_INFO = 30 * 1024;
const SENS = /token|code|key|secret|pass|auth|session|sig|state|email|mail/i;   // 網址參數名稱像這些的，值一律不送
const AEV = ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'waiting', 'stalled', 'pause', 'seeked', 'ended', 'error', 'abort', 'emptied'];
const AERR = { 1: 'aborted', 2: 'network', 3: 'decode', 4: 'src_not_supported' };
let APP = null;
const ERRS = [], AUD = [];
const seenA = new WeakSet();
const root = document.documentElement;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const api = () => (APP && APP.GAMES_API) || GAMES;
const host = u => { try { return new URL(u, location.href).host; } catch (e) { return ''; } };
const abnOf = u => { const m = /\/([^/?#]+)\.(?:mp3|m4a|ogg|flac|wav)(?:[?#]|$)/i.exec(u || ''); return m ? m[1].slice(0, 40) : ''; };
const r1 = v => (isFinite(v) ? Math.round(v * 10) / 10 : null);

/* ---------- 錯誤：越早攔越好，所以模組一載入就掛 ---------- */
function pushErr(msg, src) {
  const m = String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!m) return;
  const last = ERRS[ERRS.length - 1];
  if (last && last[1] === m) { last[3] = (last[3] || 1) + 1; return; }   // 同一則連續發生只記次數
  ERRS.push([Date.now(), m, src || '', 1]);
  if (ERRS.length > 50) ERRS.shift();
}
addEventListener('error', e => {
  if (e && e.target && e.target !== window && e.target.tagName) return;   // 圖片／音檔載入失敗不是 JS 錯誤（播放紀錄另有記）
  const f = e && e.filename ? String(e.filename).split('/').pop().split('?')[0] + ':' + (e.lineno || 0) + ':' + (e.colno || 0) : '';
  pushErr((e && e.message) || 'error', f);
}, true);
addEventListener('unhandledrejection', e => { const r = e && e.reason; pushErr('unhandled: ' + ((r && r.message) || String(r || '')), ''); });

/* ---------- 播放紀錄：只聽事件，不改元素 ---------- */
function logA(a, ev) {
  const src = a.currentSrc || a.src || '';
  const row = { t: Date.now(), ev, cur: APP && APP._audio === a ? 1 : 0, at: r1(a.currentTime), h: host(src), abn: abnOf(src), rs: a.readyState, ns: a.networkState };
  if (ev === 'error' && a.error) { row.code = a.error.code; row.err = AERR[a.error.code] || ''; if (a.error.message) row.msg = String(a.error.message).slice(0, 120); }
  if (ev === 'loadedmetadata') row.dur = r1(a.duration);
  AUD.push(row);
  if (AUD.length > 80) AUD.shift();
}
function watchAudio(a) {
  if (!a || typeof a.addEventListener !== 'function' || seenA.has(a)) return;
  seenA.add(a);
  AEV.forEach(ev => a.addEventListener(ev, () => { try { logA(a, ev); } catch (e) {} }));
}
function hookAudio(app) {
  const orig = app._newAudio;
  if (typeof orig === 'function' && !orig.__rp) {
    const w = function () { const a = orig.apply(this, arguments); try { watchAudio(a); } catch (e) {} return a; };
    w.__rp = 1; app._newAudio = w;
  }
  setInterval(() => { try { if (app._audio) watchAudio(app._audio); } catch (e) {} }, 2000);   // 沿用預載元素（js/prefetch.js）那種不經過 _newAudio 的也收得到
}

/* ---------- 收集自動資訊 ---------- */
function devLabel() {
  const ua = navigator.userAgent || '', mp = navigator.maxTouchPoints || 0;
  const os = /iPad/.test(ua) || (/Macintosh/.test(ua) && mp > 1) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '?';
  const b = /Edg\/(\d+)/.exec(ua) ? 'Edge ' + RegExp.$1 : /SamsungBrowser\/(\d+)/.exec(ua) ? 'Samsung ' + RegExp.$1 : /Firefox\/(\d+)|FxiOS\/(\d+)/.exec(ua) ? 'Firefox ' + (RegExp.$1 || RegExp.$2)
    : /CriOS\/(\d+)/.exec(ua) ? 'Chrome ' + RegExp.$1 : /Chrome\/(\d+)/.exec(ua) ? 'Chrome ' + RegExp.$1 : /Version\/([\d.]+).*Safari/.exec(ua) ? 'Safari ' + RegExp.$1 : /Safari/.test(ua) ? 'Safari' : '';
  const sa = standalone() ? ' · PWA' : '';
  return (os + (b ? ' · ' + b : '') + ' · ' + innerWidth + '×' + innerHeight + sa).slice(0, 80);
}
function standalone() { try { return !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches); } catch (e) { return false; } }
function themeNow() {
  const s = (APP && APP.state) || {}, c = root.classList;
  let eff = c.contains('theme-dark') ? 'dark' : c.contains('theme-light') ? 'light' : '';
  if (!eff) { try { eff = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { eff = '?'; } }
  return (s.theme || 'auto') + (s.theme && s.theme !== 'auto' ? '' : '→' + eff);
}
function appVer() { const sc = document.querySelector('script[src*="app.min.js"],script[src*="app.js"]'); const m = sc && /[?&]v=([0-9a-f]+)/.exec(sc.getAttribute('src') || ''); return m ? m[1] : ''; }
function pfStats() {
  /* 跟 js/amp.js 載的是同一個網址（同一份模組），所以 stats() 讀得到播放器那邊累積的數字；播放器沒開過就是一份空的 */
  return import(new URL('/js/prefetch.js?v=8dbf6c3ad9', location.origin).href).then(m => (m && typeof m.stats === 'function' ? m.stats() : null)).catch(() => null);
}
async function collect() {
  const s = (APP && APP.state) || {}, q = {};
  try { let n = 0; new URLSearchParams(location.search).forEach((v, k) => { if (n++ < 20) q[k.slice(0, 40)] = SENS.test(k) ? '(removed)' : v.slice(0, 120); }); } catch (e) {}
  const ctx = { page: s.page || '', path: location.pathname.slice(0, 120), q, srv: APP && APP.SRV === 'jp' ? 'jp' : 'tw', lang: s.lang || root.lang || '', theme: themeNow(), skin: (() => { try { return APP.skinNow(); } catch (e) { return ''; } })(), ver: appVer() };
  let net = '';
  try { const c = navigator.connection; if (c) net = (c.effectiveType || '') + (c.saveData ? ' save-data' : ''); } catch (e) {}
  const dev = { dev: devLabel(), ua: String(navigator.userAgent || '').slice(0, 400), scr: screen.width + 'x' + screen.height, vp: innerWidth + 'x' + innerHeight, dpr: r1(devicePixelRatio || 1), standalone: standalone(), touch: navigator.maxTouchPoints || 0, net };
  /* 主程式在這支載入前記過的錯誤（app._teleSeen：{訊息: 時間}，只讀） */
  const errs = ERRS.slice();
  try { const ts = APP && APP._teleSeen; if (ts) for (const m of Object.keys(ts)) if (!errs.some(e => e[1].indexOf(m.slice(0, 80)) === 0 || m.indexOf(e[1].slice(0, 80)) >= 0)) errs.push([+ts[m] || 0, String(m).slice(0, 300), 'app', 1]); } catch (e) {}
  errs.sort((a, b) => a[0] - b[0]);
  const a = APP && APP._audio;
  let player = null;
  if (a) {
    const src = a.currentSrc || a.src || '';
    player = { abn: abnOf(src) || s.playAbn || '', h: host(src), paused: !!a.paused, at: r1(a.currentTime), dur: r1(a.duration), rs: a.readyState, ns: a.networkState, err: a.error ? a.error.code : 0, vol: r1(a.volume), muted: !!a.muted, playing: s.playAbn || '' };
    try { player.ios1 = !!(APP._one && APP._one()); } catch (e) {}
  }
  const pf = await pfStats();
  return { ctx, dev, errs: errs.slice(-50), audio: { audio: AUD.slice(-50), player, pf }, pid: s.pid ? String(s.pid).slice(0, 30) : '' };
}
function buildInfo(c, on) {
  const info = {};
  if (on.ctx) Object.assign(info, c.ctx);
  if (on.dev) Object.assign(info, c.dev);
  if (on.errs && c.errs.length) info.errs = c.errs;
  if (on.audio) { if (c.audio.audio.length) info.audio = c.audio.audio; if (c.audio.player) info.player = c.audio.player; if (c.audio.pf) info.pf = c.audio.pf; }
  if (on.pid && c.pid) info.pid = c.pid;
  /* 太大就先砍最舊的播放紀錄與錯誤（Worker 收 32 KB） */
  while (JSON.stringify(info).length > MAX_INFO && ((info.audio && info.audio.length) || (info.errs && info.errs.length))) {
    if (info.audio && info.audio.length > 5) info.audio.shift(); else if (info.errs && info.errs.length) info.errs.shift(); else if (info.audio) info.audio.shift();
  }
  if (info.pf && JSON.stringify(info).length > MAX_INFO) delete info.pf;
  return info;
}

/* ---------- 圖片：壓成 webp（不行就 jpeg），長邊 1600、300 KB 內 ---------- */
const toBlob = (cv, type, q) => new Promise(res => { try { cv.toBlob(b => res(b), type, q); } catch (e) { res(null); } });
function loadImg(file) {
  if (window.createImageBitmap) return createImageBitmap(file).catch(() => loadImgEl(file));
  return loadImgEl(file);
}
function loadImgEl(file) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 1000); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('img')); }; im.src = u; });
}
async function compress(src) {
  const w0 = src.naturalWidth || src.videoWidth || src.width, h0 = src.naturalHeight || src.videoHeight || src.height;
  if (!w0 || !h0) return null;
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  let type = 'image/webp';
  for (const side of [LONG, 1280, 1024, 800, 640]) {
    const k = Math.min(1, side / Math.max(w0, h0));
    cv.width = Math.max(1, Math.round(w0 * k)); cv.height = Math.max(1, Math.round(h0 * k));
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);   // 透明 PNG 轉 jpeg 時不要變黑底
    ctx.drawImage(src, 0, 0, cv.width, cv.height);
    for (const q of [0.82, 0.7, 0.58, 0.46]) {
      let b = await toBlob(cv, type, q);
      if (b && b.type !== type && type === 'image/webp') { type = 'image/jpeg'; b = await toBlob(cv, type, q); }   // Safari 舊版不會編 webp，會偷偷回 PNG
      if (b && b.size <= MAX_IMG) return { blob: b, w: cv.width, h: cv.height };
    }
  }
  return null;
}
const blobUrl = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(b); });

/* ---------- 表單 ---------- */
const IC = {
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  img: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8.5"/></svg>',
  shot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="3"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6z"/></svg>',
};
const CSS = `
.rp-scrim{position:fixed;inset:0;z-index:9390;background:rgba(15,20,40,.42);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px);animation:rpFade .2s ease}
.rp{position:fixed;z-index:9400;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 32px);display:flex;flex-direction:column;
  background:var(--card,#fff);color:var(--text,#222);border:1px solid var(--border,#ddd);border-radius:var(--r-lg,18px);box-shadow:0 30px 80px -20px rgba(20,30,70,.45);font-size:14px;animation:rpIn .22s cubic-bezier(.2,1.1,.3,1)}
.rp *{box-sizing:border-box}
.rp-hd{display:flex;align-items:center;gap:10px;padding:14px 14px 10px 18px;border-bottom:1px solid var(--border,#ddd)}
.rp-hd b{flex:1;font-size:16px;font-weight:800;color:var(--ink,var(--text))}
.rp-x{width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:var(--r-md,10px);background:transparent;color:var(--text-2,#555);cursor:pointer}
.rp-x:hover{background:var(--card-2,#f3f3f6)}.rp-x svg{width:18px;height:18px}
.rp-bd{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px 18px 6px}
.rp-l{display:block;font-size:12px;font-weight:800;color:var(--text-2,#555);margin:0 0 6px}
.rp-l small{font-weight:600;color:var(--text-3,#888);margin-left:4px}
.rp-ta,.rp-in{width:100%;font:inherit;font-size:16px;color:var(--text,#222);background:var(--card-2,#f6f6f9);border:1px solid var(--border,#ddd);border-radius:var(--r-md,10px);padding:10px 12px}
.rp-ta{min-height:92px;resize:vertical;line-height:1.55}
.rp-ta:focus,.rp-in:focus{outline:2px solid var(--accent,#0eb3c5);outline-offset:0;border-color:transparent}
.rp-cnt{text-align:right;font-size:11px;color:var(--text-3,#888);margin:3px 0 12px}
.rp-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.rp-btn{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 14px;border:1px solid var(--border,#ddd);border-radius:var(--r-pill);background:var(--card,#fff);color:var(--text,#222);font:inherit;font-size:13px;font-weight:700;cursor:pointer}
.rp-btn:hover{border-color:var(--accent,#0eb3c5)}.rp-btn svg{width:17px;height:17px;flex:none}.rp-btn[disabled]{opacity:.5;cursor:default}
.rp-pv{display:flex;align-items:center;gap:10px;margin:-4px 0 12px;padding:8px;border:1px solid var(--border,#ddd);border-radius:var(--r-md,10px);background:var(--card-2,#f6f6f9);font-size:12px;color:var(--text-2,#555)}
.rp-pv img{width:64px;height:64px;object-fit:cover;border-radius:8px;flex:none;background:#000}
.rp-pv span{flex:1;min-width:0}.rp-pv .rp-x{width:32px;height:32px}
.rp-auto{margin:4px 0 10px;padding:10px 12px;border:1px solid var(--border,#ddd);border-radius:var(--r-md,10px)}
.rp-auto h4{margin:0 0 4px;font-size:12px;font-weight:800;color:var(--text-2,#555)}
.rp-ck{display:flex;gap:10px;align-items:flex-start;padding:7px 0;cursor:pointer;font-size:13px;line-height:1.45}
.rp-ck+.rp-ck{border-top:1px dashed var(--border,#ddd)}
.rp-ck input{width:18px;height:18px;margin:1px 0 0;flex:none;accent-color:var(--accent-solid,var(--accent,#0eb3c5))}
.rp-ck b{display:block;font-weight:700;color:var(--text,#222)}
.rp-ck small{display:block;font-size:11.5px;color:var(--text-3,#888);word-break:break-word}
.rp-det{margin-top:6px;font-size:12px}
.rp-det summary{cursor:pointer;color:var(--accent-deep,var(--accent,#0a8a99));font-weight:700;min-height:32px;display:flex;align-items:center}
.rp-pre{margin:6px 0 0;max-height:220px;overflow:auto;padding:8px 10px;border-radius:8px;background:var(--card-2,#f6f6f9);font:11px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;word-break:break-all;color:var(--text-2,#555)}
.rp-priv{display:flex;gap:8px;font-size:11.5px;line-height:1.6;color:var(--text-3,#888);margin:0 0 8px}
.rp-priv svg{width:16px;height:16px;flex:none;margin-top:1px;color:var(--ok,#2a9d6a)}
.rp-ft{display:flex;align-items:center;gap:10px;padding:10px 18px calc(12px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--border,#ddd)}
.rp-ft .rp-msg{flex:1;font-size:12px;color:var(--bad,#d33);min-width:0}
.rp-go{min-height:44px;padding:0 20px;border:0;border-radius:var(--r-pill);background:var(--cta,var(--accent,#0eb3c5));color:#fff;font:inherit;font-size:14px;font-weight:800;cursor:pointer}
.rp-go[disabled]{opacity:.45;cursor:default}
.rp-done{text-align:center;padding:26px 8px 14px}
.rp-done svg{width:52px;height:52px;color:var(--ok,#2a9d6a)}
.rp-done b{display:block;font-size:17px;margin:8px 0 4px;color:var(--ink,var(--text))}
.rp-done p{margin:0 0 14px;font-size:13px;color:var(--text-2,#555);line-height:1.7}
.rp-id{display:inline-block;font:800 22px/1 ui-monospace,Menlo,monospace;letter-spacing:3px;color:var(--accent-deep,var(--accent,#0a8a99));padding:10px 16px;border:1px dashed var(--border,#ddd);border-radius:12px;margin-bottom:12px}
.rp-hide{visibility:hidden!important}
@media (max-width:600px){
  .rp{left:0;right:0;top:auto;bottom:0;transform:none;width:auto;max-height:calc(100dvh - env(safe-area-inset-top,0px) - 12px);border-radius:22px 22px 0 0;animation:rpUp .28s cubic-bezier(.2,1.1,.3,1)}
}
@keyframes rpFade{from{opacity:0}}
@keyframes rpIn{from{opacity:0;transform:translate(-50%,-46%)}}
@keyframes rpUp{from{transform:translateY(40px);opacity:0}}
@media (prefers-reduced-motion:reduce){.rp,.rp-scrim{animation:none}}
/* 後台「使用者回報」 */
#rp-adm .rpa-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
#rp-adm .rpa-h b{font-size:14px;font-weight:800;color:var(--ink);margin-right:auto}
#rp-adm .rpa-chip{min-height:34px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
#rp-adm .rpa-chip[aria-pressed="true"]{background:var(--cta,var(--accent));border-color:transparent;color:#fff}
#rp-adm .rpa-row{display:grid;grid-template-columns:92px 1fr;gap:2px 12px;width:100%;padding:10px 4px;border:0;border-top:1px solid var(--border);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
#rp-adm .rpa-row:hover{background:var(--card-2)}
#rp-adm .rpa-t{grid-row:span 2;font-size:12px;color:var(--text-3);font-variant-numeric:tabular-nums;line-height:1.5}
#rp-adm .rpa-d{font-size:13px;font-weight:700;color:var(--text);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rp-adm .rpa-m{font-size:11.5px;color:var(--text-3);display:flex;flex-wrap:wrap;gap:4px 10px;min-width:0}
#rp-adm .rpa-tag{display:inline-block;padding:0 6px;border-radius:6px;background:var(--card-2);color:var(--text-2);font-weight:700}
#rp-adm .rpa-new{background:color-mix(in oklab,var(--cta,#0eb3c5) 16%,transparent);color:var(--accent-deep,var(--accent))}
#rp-adm .rpa-empty{padding:16px 4px;font-size:13px;color:var(--text-3)}
#rp-adm .rpa-back{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:10px}
#rp-adm .rpa-desc{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.7;padding:10px 12px;border-radius:var(--r-md);background:var(--card-2);margin-bottom:10px;color:var(--text)}
#rp-adm .rpa-kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;font-size:12px;margin:0 0 12px}
#rp-adm .rpa-kv dt{color:var(--text-3);font-weight:700}
#rp-adm .rpa-kv dd{margin:0;color:var(--text);word-break:break-all}
#rp-adm .rpa-sec{font-size:12px;font-weight:800;color:var(--text-2);margin:14px 0 6px}
#rp-adm .rpa-img{display:block;max-width:100%;max-height:420px;border-radius:10px;border:1px solid var(--border);cursor:zoom-in;background:#000}
#rp-adm .rpa-img.zoom{max-height:none;cursor:zoom-out}
#rp-adm .rpa-log{font:11.5px/1.55 ui-monospace,Menlo,monospace;max-height:280px;overflow:auto;padding:8px 10px;border-radius:8px;background:var(--card-2);white-space:pre-wrap;word-break:break-all;color:var(--text-2)}
#rp-adm .rpa-bad{color:var(--bad,#d33)}
`;

let el = null, scrim = null, prevFocus = null, img = null, info0 = null, busy = false;
const ON0 = { ctx: true, dev: true, errs: true, audio: true, pid: false };
let on = Object.assign({}, ON0);

function canShot() {
  try { return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/iPhone|iPad|Android|Mobile/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); } catch (e) { return false; }
}
function closeHosts() {
  // 從快速開關面板、手機「更多」或客服面板點的：先把它們收起來
  document.querySelectorAll('.hd-sw.open').forEach(b => { b.classList.remove('open'); const x = b.querySelector('.hsw-b'); if (x) x.setAttribute('aria-expanded', 'false'); });
  try { if (APP && APP.state && APP.state.sheet) APP.setState({ sheet: false }); } catch (e) {}
  try { if (APP && APP.state && APP.state.hpOpen && APP.hpToggle) APP.hpToggle(false); } catch (e) {}
}
export function open(pre) {
  if (el) return;
  closeHosts();
  prevFocus = document.activeElement;
  img = null; busy = false; on = Object.assign({}, ON0); info0 = null;
  scrim = document.createElement('div'); scrim.className = 'rp-scrim';
  el = document.createElement('section'); el.className = 'rp';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'rp-title');
  el.innerHTML = `<div class="rp-hd"><b id="rp-title">回報問題</b><button type="button" class="rp-x" data-a="close" title="關閉" aria-label="關閉">${IC.x}</button></div>
  <div class="rp-bd">
    <label class="rp-l" for="rp-d">發生了什麼事？<small>必填</small></label>
    <textarea id="rp-d" class="rp-ta" maxlength="${MAX_DESC}" placeholder="例如：在 iPad 歌曲頁按播放沒有聲音；活動頁的榜線數字跟遊戲裡不一樣"></textarea>
    <div class="rp-cnt"><span data-n>0</span> / ${MAX_DESC}</div>
    <div class="rp-l">附上截圖<small>選填，會壓縮到 300 KB 內</small></div>
    <div class="rp-row"><button type="button" class="rp-btn" data-a="pick">${IC.img}<span>從相簿選圖</span></button>${canShot() ? `<button type="button" class="rp-btn" data-a="shot">${IC.shot}<span>截目前畫面</span></button>` : ''}
      <input type="file" accept="image/*" data-f hidden></div>
    <div data-pv></div>
    <label class="rp-l" for="rp-c">聯絡方式<small>選填，想收到回覆再填</small></label>
    <input id="rp-c" class="rp-in" maxlength="200" autocomplete="off" placeholder="Email、Discord 或其他聯絡方式">
    <div class="rp-auto" style="margin-top:14px"><h4>自動附上的資訊（可以取消勾選）</h4><div data-ck><div class="rp-ck"><small>整理中…</small></div></div>
      <details class="rp-det"><summary>查看實際會送出的內容</summary><pre class="rp-pre" data-pre translate="no"></pre></details></div>
    <div class="rp-priv">${IC.shield}<span>不會收集帳號、密碼、Cookie 或瀏覽器裡存的其他資料；IP 只存無法還原的雜湊，用來防止洗版。回報只有站長看得到。</span></div>
  </div>
  <div class="rp-ft"><span class="rp-msg" data-msg role="status"></span><button type="button" class="rp-go" data-a="send" disabled>送出回報</button></div>`;
  document.body.appendChild(scrim); document.body.appendChild(el);
  const ta = el.querySelector('#rp-d'), go = el.querySelector('[data-a="send"]');
  ta.addEventListener('input', () => { el.querySelector('[data-n]').textContent = ta.value.length; go.disabled = busy || !ta.value.trim(); });
  if (pre) { ta.value = String(pre).slice(0, MAX_DESC - 2) + '\n'; ta.dispatchEvent(new Event('input')); }   // 從錯誤提示卡按「回報問題」：先帶入那則錯誤（data-rp-d），使用者接著補充
  el.addEventListener('click', onClick);
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-f]')) { const f = t.files && t.files[0]; t.value = ''; if (f) addImage(f); }
    else if (t.matches('input[data-k]')) { on[t.dataset.k] = t.checked; renderPre(); }
  });
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => { try { ta.focus(); } catch (e) {} }, 40);
  collect().then(c => { info0 = c; renderChecks(); renderPre(); }).catch(() => {});
}
function close() {
  if (!el) return;
  document.removeEventListener('keydown', onKey, true);
  el.remove(); scrim.remove(); el = scrim = null; img = null;
  try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (e) {}
}
function onKey(e) {
  if (!el) return;
  if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
  if (e.key === 'Tab') {   // 焦點留在對話框裡
    const f = [...el.querySelectorAll('button:not([disabled]),textarea,input:not([hidden]),summary')].filter(x => x.offsetParent !== null);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  }
}
function msg(t, ok) { const m = el && el.querySelector('[data-msg]'); if (m) { m.textContent = t ? tr(t) : ''; m.style.color = ok ? 'var(--text-3)' : ''; } }
function onClick(e) {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a;
  if (a === 'close') close();
  else if (a === 'pick') el.querySelector('[data-f]').click();
  else if (a === 'shot') grab();
  else if (a === 'rmimg') { img = null; renderPv(); }
  else if (a === 'send') send();
  else if (a === 'copy') { const id = b.dataset.id; try { navigator.clipboard.writeText('#' + id).then(() => { b.querySelector('span').textContent = tr('已複製'); }, () => {}); } catch (er) {} }   // 寫入是非同步的：被瀏覽器拒絕時以前照樣顯示「已複製」
}
function renderChecks() {
  if (!el || !info0) return;
  const c = info0, n = (a, w) => a + w;
  const rows = [
    ['ctx', '目前頁面與設定', [c.ctx.page || '—', c.ctx.srv === 'jp' ? '日服' : '台服', c.ctx.lang, c.ctx.theme].filter(Boolean).join(' · ')],
    ['dev', '裝置與瀏覽器', c.dev.dev],
    ['errs', '最近的錯誤訊息', c.errs.length ? n(c.errs.length, ' 筆') : '目前沒有'],
    ['audio', '播放紀錄與預抓狀態', c.audio.audio.length ? n(c.audio.audio.length, ' 個播放事件') : c.audio.player ? '目前的播放狀態' : '還沒播過歌'],
  ];
  if (c.pid) rows.push(['pid', '綁定的玩家 ID（預設不帶）', c.pid]);
  el.querySelector('[data-ck]').innerHTML = rows.map(([k, t, d]) => `<label class="rp-ck"><input type="checkbox" data-k="${k}"${on[k] ? ' checked' : ''}><span><b>${esc(t)}</b><small translate="no">${esc(d)}</small></span></label>`).join('');
}
function renderPre() {
  const p = el && el.querySelector('[data-pre]'); if (!p || !info0) return;
  const info = buildInfo(info0, on);
  p.textContent = Object.keys(info).length ? JSON.stringify(info, null, 1) : tr('（不附任何自動資訊）');
}
function renderPv() {
  const pv = el && el.querySelector('[data-pv]'); if (!pv) return;
  if (!img) { pv.innerHTML = ''; return; }
  pv.innerHTML = `<div class="rp-pv"><img alt="" src="${esc(img.url)}"><span translate="no">${img.w}×${img.h} · ${Math.round(img.bytes / 1024)} KB · ${esc(img.type.replace('image/', ''))}</span><button type="button" class="rp-x" data-a="rmimg" title="移除圖片" aria-label="移除圖片">${IC.x}</button></div>`;
}
async function useSource(src) {
  const r = await compress(src);
  if (!r) { msg('圖片太大或無法讀取，換一張試試'); return; }
  img = { url: await blobUrl(r.blob), w: r.w, h: r.h, bytes: r.blob.size, type: r.blob.type };
  msg(''); renderPv();
}
async function addImage(f) {
  if (!/^image\//.test(f.type || '') && !/\.(heic|heif|jpe?g|png|webp|gif|bmp)$/i.test(f.name || '')) { msg('請選圖片檔'); return; }
  msg('壓縮圖片中…', true);
  try { const src = await loadImg(f); await useSource(src); try { src.close && src.close(); } catch (e) {} }
  catch (e) { msg('這張圖片讀不出來，換一張或先截圖再選'); }
}
/* 截目前畫面：瀏覽器內建的分享畫面（電腦版 Chrome／Edge／Firefox／Safari 都有）。拿到一格畫面就停，不錄影 */
async function grab() {
  let stream = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 5 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
  } catch (e) { msg('沒有取得畫面（已取消或瀏覽器不允許）'); return; }
  const hide = on => [el, scrim].forEach(x => x && x.classList.toggle('rp-hide', on));
  hide(true);
  try {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream;
    await v.play();
    await new Promise(r => setTimeout(r, 450));   // 等對話框真的從畫面上消失
    const cv = document.createElement('canvas'); cv.width = v.videoWidth; cv.height = v.videoHeight;
    cv.getContext('2d').drawImage(v, 0, 0);
    stream.getTracks().forEach(t => t.stop()); stream = null;
    hide(false);
    msg('壓縮圖片中…', true);
    await useSource(cv);
  } catch (e) { msg('截圖失敗，改用相簿選圖'); }
  finally { if (stream) stream.getTracks().forEach(t => t.stop()); hide(false); }
}
async function send() {
  if (!el || busy) return;
  const d = el.querySelector('#rp-d').value.trim(); if (!d) return;
  busy = true; const go = el.querySelector('[data-a="send"]'); go.disabled = true; go.textContent = tr('送出中…'); msg('');
  const me = el;   // 送出途中關掉又重開表單：舊請求的結果不能寫到新表單上（以前會把新打的內容換成「已收到」或貼上舊的錯誤）
  try {
    if (!info0) info0 = await collect();
    const info = buildInfo(info0, on);
    const body = { d: d.slice(0, MAX_DESC), contact: el.querySelector('#rp-c').value.trim().slice(0, 200), page: on.ctx ? info0.ctx.page : '', info, img: img ? img.url : '' };
    const ctl = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(() => { try { ctl && ctl.abort(); } catch (er) {} }, 25000);   // 25 秒沒回應就算逾時
    let r;
    try { r = await fetch(api() + '/report', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined }); }
    catch (er) { throw (er && er.name === 'AbortError') ? Object.assign(new Error('timeout'), { name: 'TimeoutError' }) : er; }
    finally { clearTimeout(to); }
    let j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j || !j.ok) throw Object.assign(new Error((j && j.message) || ''), { st: r.status, code: j && j.error });
    if (el === me) done(j.id);
  } catch (e) {
    if (el !== me) return;
    busy = false;
    go.disabled = false; go.textContent = tr('送出回報');
    msg(sendErr(e));
  }
}
/* 送出失敗：講清楚是離線、逾時、回報伺服器故障還是被限流；內容都還留在表單裡 */
function sendErr(e) {
  if (e && e.st === 429) return e.message || '這一小時回報太多次了，請稍後再試';
  if (e && e.st >= 400 && e.st < 500 && e.message) return '送出失敗：' + e.message;   // 伺服器說明了原因（例如描述太長）就照它說
  const i = describe(e && e.st ? e.st : e, { what: '回報', op: 'send', src: '回報伺服器', hint: e && (e.message || e.code) ? '送出失敗：' + (e.message || e.code) : '' });
  return i.title + '。' + (i.kind === 'offline' ? i.hint : (i.kind === 'unknown' || i.kind === 'http') ? '內容還留著，稍後再送一次。' : i.hint.replace(/。.*$/, '') + '；內容還留著。');
}
function done(id) {
  if (!el) return;
  el.querySelector('.rp-bd').innerHTML = `<div class="rp-done">${IC.ok}<b>已收到，謝謝你的回報</b><p>站長會盡快查看。之後要補充或詢問進度時，請附上這個編號：</p>
    <div class="rp-id" translate="no">#${esc(id)}</div><div><button type="button" class="rp-btn" data-a="copy" data-id="${esc(id)}"><span>複製編號</span></button></div></div>`;
  el.querySelector('.rp-ft').innerHTML = '<span class="rp-msg"></span><button type="button" class="rp-go" data-a="close">關閉</button>';
  setTimeout(() => { const b = el && el.querySelector('.rp-ft [data-a="close"]'); if (b) b.focus(); }, 30);
}

/* ---------- 後台「使用者回報」分頁（#rp-adm） ---------- */
const AD = { st: 'new', items: null, counts: null, more: false, err: '', one: null, busy: false };
const fmt = ms => { if (!ms) return ''; const d = new Date(ms), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); };
const fmtS = ms => { if (!ms) return ''; const d = new Date(ms), z = n => String(n).padStart(2, '0'); return z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds()); };
async function adApi(path, opts) {
  if (APP && APP.api) return APP.api(path, opts);
  const o = Object.assign({ credentials: 'include', headers: {} }, opts || {});
  if (o.body && typeof o.body !== 'string') { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
  const r = await fetch(api() + path, o); const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.message || j.error)) || 'HTTP ' + r.status);
  return j;
}
/* 最新的請求才算數：連點「未處理／已處理」或開了一筆又按返回時，慢的那個回應以前會蓋掉後來的畫面 */
let adSeq = 0;
async function adLoad(more) {
  const box = document.getElementById('rp-adm'); if (!box) return;
  const seq = ++adSeq;
  AD.busy = true; AD.err = ''; if (!more) { AD.items = null; AD.one = null; } adRender();
  try {
    const last = more && AD.items && AD.items.length ? AD.items[AD.items.length - 1].at : 0;
    const j = await adApi('/report/list?status=' + AD.st + '&limit=50' + (last ? '&before=' + last : ''), { timeout: 20000 });
    if (seq !== adSeq) return;
    AD.items = (more && AD.items ? AD.items : []).concat((j && j.items) || []); AD.counts = (j && j.counts) || null; AD.more = !!(j && j.more);
  } catch (e) { if (seq !== adSeq) return; AD.err = (e && e.message) || '載入失敗'; if (!AD.items) AD.items = []; }
  AD.busy = false; adRender();
}
async function adOpen(id) {
  const seq = ++adSeq;
  AD.busy = true; adRender();
  try { const one = await adApi('/report/' + encodeURIComponent(id), { timeout: 20000 }); if (seq !== adSeq) return; if (!one) throw new Error('載入失敗'); AD.one = one; AD.err = ''; }
  catch (e) { if (seq !== adSeq) return; AD.err = (e && e.message) || '載入失敗'; }
  AD.busy = false; adRender();
  const box = document.getElementById('rp-adm'); if (box) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
let adDoing = false;
async function adDone(id, done) {
  if (adDoing) return;   // 連點兩下會送兩次，上面的未處理／已處理數字就各多算一次
  adDoing = true;
  try {
    await adApi('/report/' + encodeURIComponent(id) + '/done', { method: 'POST', body: { done }, timeout: 20000 });
    if (AD.one && AD.one.id === id) AD.one.status = done ? 'done' : 'new';
    if (AD.items) AD.items = AD.items.filter(x => x.id !== id || AD.st === 'all').map(x => (x.id === id ? Object.assign({}, x, { status: done ? 'done' : 'new' }) : x));
    if (AD.counts) { AD.counts.new += done ? -1 : 1; AD.counts.done += done ? 1 : -1; }
    try { APP && APP._toast && APP._toast(done ? '已標記為已處理' : '已改回未處理'); } catch (e) {}
  } catch (e) { AD.err = (e && e.message) || '更新失敗'; }
  adDoing = false;
  adRender();
}
function kv(o, keys) {
  const rows = keys.filter(k => o[k] !== undefined && o[k] !== '' && o[k] !== null).map(k => `<dt>${esc(k)}</dt><dd>${esc(typeof o[k] === 'object' ? JSON.stringify(o[k]) : o[k])}</dd>`);
  return rows.length ? `<dl class="rpa-kv" translate="no">${rows.join('')}</dl>` : '';
}
function audLine(a) {
  const extra = [a.code ? 'code ' + a.code + (a.err ? ' ' + a.err : '') : '', a.msg || '', a.dur ? 'dur ' + a.dur : ''].filter(Boolean).join(' ');
  return `<div${a.ev === 'error' ? ' class="rpa-bad"' : ''}>${esc(fmtS(a.t))} ${a.cur ? '●' : '○'} ${esc(String(a.ev).padEnd(14))} t=${esc(a.at)} rs=${esc(a.rs)} ns=${esc(a.ns)} ${esc(a.h)} ${esc(a.abn)} ${esc(extra)}</div>`;
}
function textOf(r) {
  const i = r.info || {};
  return ['回報 #' + r.id + '　' + fmt(r.at), '頁面：' + (r.page || '—'), '裝置：' + (r.dev || '—'), r.contact ? '聯絡：' + r.contact : '', '', r.descr, '', JSON.stringify(i, null, 1)].filter(x => x !== null).join('\n');
}
function adRender() {
  const box = document.getElementById('rp-adm'); if (!box) return;
  const c = AD.counts;
  if (AD.one) {
    const r = AD.one, i = r.info || {}, done = r.status === 'done';
    const okImg = typeof r.img === 'string' && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(r.img);
    box.innerHTML = `<div class="rpa-back"><button type="button" class="set-btn adm-ghost" data-ra="back">返回列表</button><b style="margin-right:auto;font-size:14px" translate="no">#${esc(r.id)}</b>
      <button type="button" class="set-btn" data-ra="copy">複製全部內容</button>
      <button type="button" class="set-btn ${done ? '' : 'set-btn-p'}" data-ra="done" data-id="${esc(r.id)}" data-v="${done ? 0 : 1}">${done ? '改回未處理' : '標記已處理'}</button></div>
      ${AD.err ? `<div class="rpa-bad" style="font-size:12px;margin-bottom:8px">${esc(AD.err)}</div>` : ''}
      <div class="rpa-desc" translate="no">${esc(r.descr)}</div>
      <dl class="rpa-kv"><dt>時間</dt><dd>${esc(fmt(r.at))}</dd><dt>頁面</dt><dd translate="no">${esc(r.page || '—')}</dd><dt>裝置</dt><dd translate="no">${esc(r.dev || '—')}</dd>
      ${r.contact ? `<dt>聯絡方式</dt><dd translate="no">${esc(r.contact)}</dd>` : ''}${i.pid ? `<dt>玩家 ID</dt><dd translate="no">${esc(i.pid)}</dd>` : ''}<dt>狀態</dt><dd>${done ? '已處理 ' + esc(fmt(r.done_at)) : '未處理'}</dd></dl>
      ${okImg ? `<div class="rpa-sec">截圖（${Math.round((r.img_bytes || 0) / 1024)} KB）</div><img class="rpa-img" data-ra="zoom" alt="使用者附的截圖" src="${r.img}">` : ''}
      <div class="rpa-sec">頁面與設定</div>${kv(Object.assign({}, i, { q: i.q && Object.keys(i.q).length ? i.q : undefined }), ['page', 'path', 'q', 'srv', 'lang', 'theme', 'skin', 'ver']) || '<div class="rpa-empty">沒有附上</div>'}
      <div class="rpa-sec">裝置與瀏覽器</div>${kv(i, ['dev', 'ua', 'scr', 'vp', 'dpr', 'standalone', 'touch', 'net']) || '<div class="rpa-empty">沒有附上</div>'}
      <div class="rpa-sec">最近的錯誤（${(i.errs || []).length}）</div>${(i.errs || []).length ? `<div class="rpa-log" translate="no">${i.errs.map(e => `<div class="rpa-bad">${esc(fmtS(e[0]))} ${esc(e[1])}${e[2] ? ' @ ' + esc(e[2]) : ''}${e[3] > 1 ? ' ×' + esc(e[3]) : ''}</div>`).join('')}</div>` : '<div class="rpa-empty">沒有</div>'}
      <div class="rpa-sec">播放紀錄（${(i.audio || []).length}；● 目前播放的元素、○ 預載的下一首）</div>${(i.audio || []).length ? `<div class="rpa-log" translate="no">${i.audio.map(audLine).join('')}</div>` : '<div class="rpa-empty">沒有</div>'}
      ${i.player ? '<div class="rpa-sec">回報當下的播放狀態</div>' + kv(i.player, Object.keys(i.player)) : ''}
      ${i.pf ? `<div class="rpa-sec">預抓狀態</div><div class="rpa-log" translate="no">${esc(JSON.stringify(i.pf, null, 1))}</div>` : ''}`;
    return;
  }
  const chip = (v, n, k) => `<button type="button" class="rpa-chip" data-ra="st" data-v="${v}" aria-pressed="${AD.st === v}">${n}${k != null ? ' ' + esc(k) : ''}</button>`;
  const list = AD.items == null ? '<div class="rpa-empty">載入中…</div>' : !AD.items.length ? `<div class="rpa-empty">${AD.err ? '' : AD.st === 'new' ? '目前沒有未處理的回報。' : '沒有回報。'}</div>`
    : AD.items.map(x => `<button type="button" class="rpa-row" data-ra="open" data-id="${esc(x.id)}"><span class="rpa-t">${esc(fmt(x.at).slice(5))}<br><span translate="no">#${esc(x.id)}</span></span>
      <span class="rpa-d" translate="no">${esc(x.descr)}${x.more ? '…' : ''}</span>
      <span class="rpa-m"><span class="rpa-tag ${x.status === 'new' ? 'rpa-new' : ''}">${x.status === 'new' ? '未處理' : '已處理'}</span><span translate="no">${esc(x.page || '—')}</span><span translate="no">${esc(x.dev || '')}</span>${x.img ? '<span>有截圖</span>' : ''}${x.contact ? '<span>有聯絡方式</span>' : ''}</span></button>`).join('');
  box.innerHTML = `<div class="rpa-h"><b>使用者回報</b>${chip('new', '未處理', c ? c.new : null)}${chip('done', '已處理', c ? c.done : null)}${chip('all', '全部', null)}<button type="button" class="set-btn adm-ghost" data-ra="reload">重新整理</button></div>
    <div style="font-size:12px;color:var(--text-3);line-height:1.7;margin-bottom:6px">使用者從快速開關面板或線上客服按「回報問題」送來的。點一筆看完整描述、截圖與自動附上的診斷資訊（頁面、裝置、錯誤、播放紀錄）。</div>
    ${AD.err ? `<div class="rpa-bad" style="font-size:12px;margin:6px 0">${esc(AD.err)}</div>` : ''}
    <div>${list}</div>${AD.more ? '<div style="margin-top:10px"><button type="button" class="set-btn" data-ra="more">載入更多</button></div>' : ''}`;
}
function adClick(e) {
  const box = document.getElementById('rp-adm');
  // 後台頁頂的「重新整理」（主程式的 onDashReload 在這個分頁沒有事做）
  if (box && e.target.closest && e.target.closest('.adm-ghost') && !box.contains(e.target)) { setTimeout(() => adLoad(), 0); return; }
  const b = box && e.target.closest && e.target.closest('[data-ra]'); if (!b || !box.contains(b)) return;
  const a = b.dataset.ra;
  if (a === 'st') { AD.st = b.dataset.v; adLoad(); }
  else if (a === 'reload') adLoad();
  else if (a === 'more') adLoad(true);
  else if (a === 'open') adOpen(b.dataset.id);
  else if (a === 'back') { adSeq++; AD.busy = false; AD.one = null; AD.err = ''; adRender(); }
  else if (a === 'done') adDone(b.dataset.id, b.dataset.v === '1');
  else if (a === 'zoom') b.classList.toggle('zoom');
  else if (a === 'copy' && AD.one) { try { navigator.clipboard.writeText(textOf(AD.one)).then(() => { APP && APP._toast && APP._toast('已複製'); }, () => {}); } catch (er) {} }
}
let adEl = null;
function adWatch() {
  const box = document.getElementById('rp-adm');
  if (box === adEl) return;
  adEl = box;
  if (box) { if (AD.items && !AD.busy) adRender(); else adLoad(); }   // 換回這個分頁：先畫上次的結果
}

/* ---------- 掛上 ---------- */
export function mount(app) {
  if (APP) return; APP = app;
  const st = document.createElement('style'); st.id = 'rp-css'; st.textContent = CSS; document.head.appendChild(st);
  try { hookAudio(app); } catch (e) {}
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest && e.target.closest('[data-report]');
    if (t) { e.preventDefault(); e.stopPropagation(); open(t.getAttribute('data-rp-d') || ''); return; }
    adClick(e);
  }, true);
  let q = 0;
  new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; adWatch(); }); }).observe(document.body, { childList: true, subtree: true });
  adWatch();
}
