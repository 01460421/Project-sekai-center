/* ---------- 錯誤訊息：講清楚真正原因、給對應的下一步（js/gx.js 開站後載入；延後載入的模組直接 import，主程式沒有預算） ----------
   以前的提示多半只有「載入失敗」「無法播放」，使用者不知道是自己網路斷了、對方伺服器掛了、被瀏覽器擋了，還是網站壞了。
   這支把錯誤分成幾類，每一類有固定的說法與處理方法：
     offline     navigator.onLine 是 false              → 等連上網路（不給回報）
     network     fetch 失敗但沒有狀態碼（連不上／被外掛擋）→ 稍後再試；一直這樣可能是擋廣告外掛
     timeout     逾時（TimeoutError、訊息含 timeout）     → 網路慢或對方忙，稍後再試
     server      HTTP 5xx                               → 問題在對方伺服器，不是你的網路
     busy        HTTP 429                               → 等一兩分鐘
     notfound    HTTP 404／410                          → 資料移除或網站剛更新：重新整理；給回報
     forbidden   HTTP 401／403                          → 對方拒絕存取（防盜連等）；給回報
     module      動態載入程式失敗                        → 網站可能剛更新：重新整理
     blocked     NotAllowedError                        → 自動播放被擋：按一下播放；權限（通知、麥克風）被擋：去網站設定打開
     quota       QuotaExceededError                     → 瀏覽器儲存空間滿了
     denied      SecurityError（存資料被擋）              → 無痕模式或封鎖了網站資料
     decode      音檔解碼失敗（MediaError 3）             → 檔案壞了或格式不支援；給回報
     unsupported 音檔來源不能用（MediaError 4）           → 各來源都試過了；給回報
     unknown     其他                                   → 稍後再試；給回報
   對外：
     describe(err, ctx) → { kind, title, hint, retry, reload, report, status }
       err：Error／DOMException／MediaError／Response／{status}／狀態碼數字／錯誤訊息字串（'HTTP 404'、'Failed to fetch'…）都可以
       ctx：字串（「什麼東西」，例如 '卡片資料'）或 { what, src（對方是誰，例如 '素材站'）, op（'load'｜'play'｜'save'｜'send'｜'set'）,
            perm（'notify'｜'mic'｜'camera'：NotAllowedError 時當成權限被擋）, module（載的是程式：離線時改給「重新整理」，
            因為瀏覽器會記住載入失敗的模組，原地再 import 一次也不會好）, title／hint（分不出原因時用的說法） }
       retry：值得再試一次；reload：重新整理比較有用；report：可能是網站的問題，給「回報問題」
     show(err, ctx, opts)：describe 之後浮出提示卡（opts.onRetry 有給才出「再試一次」；opts.retryLabel 改按鈕字）
     notice(info, opts)：直接用 { title, hint, retry, reload, report } 浮出提示卡
     box(info, retryAttrs)：給空狀態用的 HTML 字串（重試鈕的屬性由呼叫端給，例如 'data-act="retry"'）
     timed(promise, ms)：逾時就丟 TimeoutError；httpError(res)：帶 status 的 Error
     mount(app)：js/gx.js 呼叫一次 ——
       · 包住 app._toast：主程式裡幾則固定的錯誤提示（播放被擋、音檔抓不到、模組載不到、通知被擋…）換成上面的說法＋按鈕
         （主程式首屏預算已滿，不在 app.js 加字）
       · 資料庫頁的「資料載入失敗（原因），點此重試」改成說得出原因的版本；恢復連線時自動重試
       · 頁面模板（templates/*.html）抓不到時分辨離線／網站剛更新（404）／伺服器故障，並給重新整理、再試一次、回報問題；恢復連線時自動再抓
       · 離線提示：斷網時頁首下方出現「目前離線，部分資料可能是舊的」，恢復連線後自動消失
         （目前還沒有共用的浮動層管理（js/overlay.js），所以放在頁首正下方、pointer-events:none，不擋任何點擊）
   提示卡的「回報問題」是 <button data-report>，由 js/report.js 的委派接手，描述欄會先帶入這則錯誤的標題。 */

let APP = null;
const root = document.documentElement;
const tr = s => { try { return APP && APP._introTr ? APP._introTr(s) : s; } catch (e) { return s; } };
const cap = t => /^[a-z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t;   // 英文介面：「the asset server is down」句首大寫
const fill = (s, ...a) => cap(a.reduce((t, v, i) => t.replace('{' + i + '}', () => (v == null ? '' : tr(String(v)))), tr(s)));   // 用函式填：值裡的 $& 之類不會被 replace 當成特殊記號
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const isOnline = () => { try { return navigator.onLine !== false; } catch (e) { return true; } };

/* ---------- 分類 ---------- */
function statusKind(st) {
  if (st === 404 || st === 410) return 'notfound';
  if (st === 401 || st === 403) return 'forbidden';
  if (st === 408) return 'timeout';
  if (st === 429) return 'busy';
  if (st >= 500) return 'server';
  return st >= 400 ? 'http' : '';
}
export function statusOf(err) {
  if (typeof err === 'number') return err;
  if (!err) return 0;
  const st = typeof err === 'object' ? +(err.status || err.st || (err.response && err.response.status) || 0) : 0;
  if (st) return st;
  const m = /\bHTTP\s*(\d{3})\b/i.exec(typeof err === 'string' ? err : String(err.message || ''));
  return m ? +m[1] : 0;
}
export function kindOf(err) {
  if (!isOnline()) return 'offline';
  if (err == null || err === '') return 'unknown';
  const name = (typeof err === 'object' && err.name) || '';
  const msg = typeof err === 'string' ? err : String((err && err.message) || '');
  if (typeof MediaError !== 'undefined' && err instanceof MediaError || (typeof err === 'object' && 'code' in err && 'MEDIA_ERR_DECODE' in err)) {
    return err.code === 2 ? 'network' : err.code === 3 ? 'decode' : err.code === 4 ? 'unsupported' : 'unknown';
  }
  if (name === 'NotAllowedError' || /NotAllowedError|not allowed by the user agent|permission denied/i.test(msg)) return 'blocked';
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || (typeof err === 'object' && err.code === 22) || /quota/i.test(msg)) return 'quota';
  if (name === 'SecurityError') return 'denied';
  if (name === 'TimeoutError' || /time(d)?\s?out|逾時|沒有回應/i.test(msg)) return 'timeout';
  if (name === 'AbortError') return 'abort';
  const st = statusOf(err);
  if (st) return statusKind(st) || 'unknown';
  if (/dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(msg) || name === 'ModuleLoad') return 'module';
  if (name === 'NetworkError' || /Failed to fetch|NetworkError|Load failed|network error|ERR_[A-Z_]+|net::/i.test(msg)) return 'network';
  if (name === 'NotSupportedError') return 'unsupported';
  return 'unknown';
}

/* ---------- 說法 ---------- */
const OPS = {   // 分不出原因時，依動作講「沒有怎樣」
  load: '{0}沒有載到', play: '{0}沒有播起來', save: '{0}沒有存起來', send: '{0}沒有送出', set: '{0}沒有設定成功',
};
export function describe(err, ctx) {
  const c = typeof ctx === 'string' ? { what: ctx } : Object.assign({}, ctx || {});
  const what = c.what || '資料', src = c.src || '資料來源', op = OPS[c.op] ? c.op : 'load';
  const kind = kindOf(err), st = statusOf(err);
  const out = { kind, status: st || 0, title: '', hint: '', retry: false, reload: false, report: false };
  const set = (title, hint, o) => Object.assign(out, { title, hint }, o || {});
  switch (kind) {
    case 'offline':
      set(op === 'play' ? fill('目前離線，播不了{0}', what) : op === 'send' ? fill('目前離線，{0}沒有送出', what) : op === 'save' ? fill(OPS.save, what) : fill('目前離線，{0}沒有載到', what),
        tr(op === 'send' ? '內容還留著，連上網路後再送一次。' : c.module ? '連上網路後重新整理一次。' : '連上網路後再試一次。'), c.module ? { reload: true } : { retry: true });
      break;
    case 'network':
      set(fill('連不上{0}', src), tr('可能是網路不穩，或對方暫時連不上；稍後再試。一直這樣的話，可能是擋廣告或防追蹤外掛把它擋下了。'), { retry: true, report: true });
      break;
    case 'timeout':
      set(op === 'send' ? fill('{0}送出逾時，對方太久沒有回應', what) : fill('{0}太久沒有回應，先停下來了', what), tr('網路可能很慢，或對方伺服器正忙；稍後再試。'), { retry: true });
      break;
    case 'server':
      set(fill('{0}暫時故障（HTTP {1}）', src, st || '5xx'), tr('問題在對方的伺服器，不是你的網路；過一會兒再試。'), { retry: true });
      break;
    case 'busy':
      set(tr('請求太頻繁，被暫時限流了'), tr('等一兩分鐘再試。'), { retry: true });
      break;
    case 'notfound':
      set(fill('找不到{0}（HTTP {1}）', what, st || 404), tr('資料可能已經移除或換了位置；如果網站剛更新，重新整理一次就好。一直這樣請回報問題。'), { reload: true, report: true });
      break;
    case 'forbidden':
      set(fill('{0}拒絕了這次存取（HTTP {1}）', src, st || 403), tr('通常是對方的防盜連或暫時封鎖；稍後再試，一直這樣請回報問題。'), { retry: true, report: true });
      break;
    case 'module':
      set(fill('{0}的程式沒有載到', what), tr('可能是網路不穩，或網站剛更新；重新整理一次通常就好。'), { reload: true, report: true });
      break;
    case 'blocked':
      if (c.perm === 'notify') set(tr('通知被瀏覽器封鎖了'), tr('這裡沒辦法再跳出詢問。請點網址列左邊的圖示（或到瀏覽器的網站設定），把「通知」改成允許，再回來開啟。'));
      else if (c.perm === 'mic') set(tr('麥克風被瀏覽器封鎖了'), tr('這裡沒辦法再跳出詢問。請點網址列左邊的圖示（或到瀏覽器的網站設定），把「麥克風」改成允許，再重新整理。'));
      else if (c.perm === 'camera') set(tr('相機被瀏覽器封鎖了'), tr('這裡沒辦法再跳出詢問。請點網址列左邊的圖示（或到瀏覽器的網站設定），把「相機」改成允許，再重新整理。'));
      else set(tr('瀏覽器擋下了自動播放'), tr('這是瀏覽器防止網頁突然出聲的保護，不是壞掉了；按一下播放就能開始。'), { retry: true });
      break;
    case 'quota':
      set(fill('瀏覽器的儲存空間滿了，{0}沒有存起來', what), tr('到瀏覽器設定清掉一些網站資料（或其他網站的快取）後再試。'));
      break;
    case 'denied':
      set(fill('瀏覽器不讓本站存資料，{0}沒有存起來', what), tr('可能開了無痕模式，或封鎖了網站資料（Cookie）；到瀏覽器設定允許本站儲存資料。'));
      break;
    case 'decode':
      set(fill('{0}解碼失敗', what), tr('檔案可能損壞，或這個瀏覽器不支援這種格式；換一首或換個瀏覽器試試。一直這樣請回報問題。'), { retry: true, report: true });
      break;
    case 'unsupported':
      set(fill('{0}現在無法使用', what), tr('每個來源都試過了，可能被擋下或格式不支援；稍後再試，一直這樣請回報問題。'), { retry: true, report: true });
      break;
    case 'abort':
      set(tr('已取消'), '');
      break;
    default:
      set(c.title ? tr(c.title) : fill(OPS[op], what), c.hint ? tr(c.hint) : tr('稍後再試；一直發生請回報問題。'), { retry: true, report: true });
  }
  return out;
}

/* ---------- 小工具 ---------- */
export function httpError(res, msg) {
  const st = (res && res.status) || 0;
  return Object.assign(new Error(msg || ('HTTP ' + st)), { status: st });
}
export function timed(p, ms) {
  let t = 0;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms || 15000); })]).finally(() => clearTimeout(t));
}

/* ---------- 畫面：浮出的提示卡＋空狀態 ---------- */
const CSS = `
.em-note{position:fixed;left:50%;bottom:calc(84px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:9450;box-sizing:border-box;width:max-content;max-width:min(440px,calc(100vw - 32px));
  padding:12px 40px 12px 14px;border-radius:var(--r-md,12px);background:var(--ink,#16181d);color:var(--card,#fff);box-shadow:var(--sh-md,0 12px 30px -10px rgba(0,0,0,.35));
  font-size:13px;line-height:1.55;animation:emIn .2s ease-out}
.em-note b{display:block;font-size:13.5px;font-weight:800}
.em-note p{margin:3px 0 0;opacity:.86;font-size:12.5px}
.em-note .em-a{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px}
.em-note .em-a button{min-height:34px;padding:0 13px;border:1px solid color-mix(in oklab,var(--card,#fff) 35%,transparent);border-radius:var(--r-pill);background:transparent;color:inherit;font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.em-note .em-a button.p{background:var(--card,#fff);color:var(--ink,#16181d);border-color:transparent}
.em-note .em-x{position:absolute;top:6px;right:6px;width:32px;height:32px;display:grid;place-items:center;border:0;border-radius:50%;background:transparent;color:inherit;opacity:.75;cursor:pointer;font-size:15px}
.em-note :is(button):focus-visible{outline:2px solid var(--accent,#33ccbb);outline-offset:2px}
@media (min-width:821px){.em-note{bottom:28px}}
.em-box{margin:12px 0;padding:16px;border:1px solid var(--border,#d6d9e0);border-radius:var(--r-md,12px);background:var(--card,#fff);color:var(--text-2,inherit);font-size:13px;line-height:1.6;text-align:left}
.em-box b{display:block;color:var(--text,inherit);font-size:14px;font-weight:800}
.em-box p{margin:4px 0 0}
.em-box .em-a{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.em-box .em-a button{min-height:36px;padding:0 14px;border:1px solid var(--border,#d6d9e0);border-radius:var(--r-pill);background:var(--card-2,transparent);color:var(--accent-deep,var(--accent,inherit));font:inherit;font-size:13px;font-weight:800;cursor:pointer}
.em-off{position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:9450;display:flex;align-items:center;gap:7px;max-width:calc(100vw - 32px);box-sizing:border-box;
  padding:6px 12px;border-radius:var(--r-pill);background:color-mix(in oklab,var(--ink,#16181d) 88%,transparent);color:var(--card,#fff);font-size:12px;font-weight:700;line-height:1.3;
  box-shadow:var(--sh-sm,0 4px 12px rgba(0,0,0,.2));pointer-events:none;white-space:nowrap;animation:emIn .2s ease-out;transition:opacity .3s}
.em-off i{width:7px;height:7px;flex:none;border-radius:50%;background:#f5a524}
.em-off.ok i{background:#2fbf71}
.em-off span{overflow:hidden;text-overflow:ellipsis}
.em-off.mini span.l{display:none}
.em-off:not(.mini) span.s{display:none}
.em-off button{pointer-events:auto;margin:-3px -6px -3px 2px;min-height:30px;padding:0 11px;border:0;border-radius:var(--r-pill);background:color-mix(in oklab,var(--card,#fff) 20%,transparent);color:inherit;font:inherit;cursor:pointer}
@keyframes emIn{from{opacity:0;translate:0 6px}}
@media (prefers-reduced-motion:reduce){.em-note,.em-off{animation:none}}
@media print{.em-note,.em-off{display:none}}
`;
let cssOn = false;
function css() {
  if (cssOn) return; cssOn = true;
  const s = document.createElement('style'); s.id = 'em-css'; s.textContent = CSS; document.head.appendChild(s);
}
const RELOAD = () => { try { location.reload(); } catch (e) {} };
let noteEl = null, noteT = 0, noteFn = null;
function noteClose() { clearTimeout(noteT); if (noteEl) { noteEl.remove(); noteEl = null; } noteFn = null; }
/* 放在底部浮動元件（迷你播放器、手機底部導覽列）的上面，不蓋住它們 */
function notePlace(el) {
  try {
    let top = innerHeight;
    const n = el.getBoundingClientRect();
    document.querySelectorAll('.amp-mini,.dock').forEach(x => {
      if (!x.getClientRects().length) return;
      const r = x.getBoundingClientRect(), cs = getComputedStyle(x);
      if (cs.visibility === 'hidden' || +cs.opacity === 0 || r.height < 8 || r.bottom < innerHeight * 0.6 || r.right < n.left || r.left > n.right) return;   // 橫向沒有重疊的（寬螢幕右下角的迷你播放器）不用讓
      top = Math.min(top, r.top);
    });
    if (top < innerHeight) el.style.bottom = Math.max(16, Math.round(innerHeight - top + 10)) + 'px';
  } catch (e) {}
}
/* info：{ title, hint, retry, reload, report }；opts：{ onRetry, retryLabel, ms } */
export function notice(info, opts) {
  if (!info || !info.title) return null;
  css(); noteClose();
  const o = opts || {}, retry = info.retry && typeof o.onRetry === 'function', reload = info.reload && !retry;
  const el = noteEl = document.createElement('div');
  el.className = 'em-note'; el.setAttribute('role', 'alert');
  el.innerHTML = '<b>' + esc(info.title) + '</b>' + (info.hint ? '<p>' + esc(info.hint) + '</p>' : '')
    + (retry || reload || info.report ? '<div class="em-a">'
      + (retry ? '<button type="button" class="p" data-em="retry">' + esc(tr(o.retryLabel || '再試一次')) + '</button>' : '')
      + (reload ? '<button type="button" class="p" data-em="reload">' + esc(tr('重新整理')) + '</button>' : '')
      + (info.report ? '<button type="button" data-report="err" data-rp-d="' + esc(info.title) + '">' + esc(tr('回報問題')) + '</button>' : '')
      + '</div>' : '')
    + '<button type="button" class="em-x" data-em="close" aria-label="' + esc(tr('關閉')) + '">✕</button>';
  noteFn = retry ? o.onRetry : null;
  el.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-em]'); if (!b) return;
    const a = b.getAttribute('data-em'), fn = noteFn;
    noteClose();
    if (a === 'retry' && fn) { try { fn(); } catch (er) {} }
    else if (a === 'reload') RELOAD();
  });
  const arm = ms => { clearTimeout(noteT); noteT = setTimeout(() => { if (noteEl === el) noteClose(); }, ms); };
  const ms = o.ms || (retry || reload || info.report ? 12000 : 7000);
  el.addEventListener('pointerenter', () => clearTimeout(noteT));
  el.addEventListener('pointerleave', () => arm(4000));
  el.addEventListener('focusin', () => clearTimeout(noteT));
  document.body.appendChild(el);
  notePlace(el);
  arm(ms);
  // 震動回饋（js/haptics.js）：離線、限流、被擋、逾時算提醒，其他算錯誤；只有使用者剛操作過才會震，背景自己出錯不震
  try { if (window.sekaiHaptic) window.sekaiHaptic.fire(/^(offline|busy|blocked|timeout)$/.test(info.kind || '') ? 'warning' : 'error'); } catch (e) {}
  return el;
}
export function show(err, ctx, opts) {
  const info = describe(err, ctx);
  if (info.kind === 'abort') return info;
  notice(info, opts);
  return info;
}
/* 空狀態：retryAttrs 是重試鈕要帶的屬性（呼叫端自己接點擊），不給就不出重試鈕 */
export function box(info, retryAttrs) {
  css();
  const retry = retryAttrs && info.retry, reload = info.reload && !retry;
  return '<div class="em-box" role="alert"><b>' + esc(info.title) + '</b>' + (info.hint ? '<p>' + esc(info.hint) + '</p>' : '')
    + (retry || reload || info.report ? '<div class="em-a">'
      + (retry ? '<button type="button" ' + retryAttrs + '>' + esc(tr('再試一次')) + '</button>' : '')
      + (reload ? '<button type="button" data-em-reload="1">' + esc(tr('重新整理')) + '</button>' : '')
      + (info.report ? '<button type="button" data-report="err" data-rp-d="' + esc(info.title) + '">' + esc(tr('回報問題')) + '</button>' : '')
      + '</div>' : '') + '</div>';
}

/* ---------- 主程式的固定錯誤提示 → 新說法（主程式首屏預算已滿，在這裡對應） ---------- */
const replay = () => { try { if (APP && APP._cur) APP._playSong(APP._cur); } catch (e) {} };
const audioErr = () => { try { const a = APP && APP._audio; return (a && a.error) || null; } catch (e) { return null; } };
const MOD = (what) => () => ({ err: { name: 'ModuleLoad' }, ctx: { what, module: true } });
const TOAST = {
  '瀏覽器擋下了播放，請再按一次播放鍵': () => ({ err: { name: 'NotAllowedError' }, ctx: { what: '音樂', op: 'play' }, opts: { onRetry: replay, retryLabel: '播放' } }),
  '這首這次沒播起來，再按一次播放試試': () => ({ err: audioErr(), ctx: { what: '這首歌', op: 'play', src: '素材站', hint: '音檔在素材站上，但這次沒有載入成功，多半是網路不穩或剛從背景切回來。' }, opts: { onRetry: replay } }),
  '音檔無法載入，已暫停': () => ({ err: audioErr(), ctx: { what: '音檔', op: 'play', src: '素材站', title: '素材站的音檔都抓不到，已暫停播放', hint: '本站的音樂來自外部素材站（sekai.best 與鏡像站），連續幾首都抓不到，可能是對方暫時故障或被網路擋下。稍後再試，一直這樣請回報問題。' }, opts: { onRetry: replay } }),
  '播放一直中斷，已先暫停': () => ({ info: { title: tr('播放一直中斷，已先暫停'), hint: tr('這首在幾秒內反覆從頭開始，可能是網路不穩或瀏覽器的播放問題。再試一次，還是這樣請回報問題。'), retry: true, report: true }, opts: { onRetry: replay } }),
  '語音無法載入': () => ({ err: audioErr(), ctx: { what: '語音', src: '素材站', title: '語音檔抓不到', hint: '語音來自外部素材站，可能暫時連不上；稍後再試。' } }),
  '語音無法播放': () => ({ err: null, ctx: { what: '語音', op: 'play', hint: '再點一次試試；如果手機開了靜音模式，也可能聽不到聲音。' } }),
  '圖片載入失敗': () => ({ err: null, ctx: { what: '底圖', src: '素材伺服器', title: '底圖載不到', hint: '素材伺服器可能暫時連不上；換一張，或改用上傳圖片。' } }),
  '瀏覽器沒有允許通知': () => {
    let p = ''; try { p = Notification.permission; } catch (e) {}
    return p === 'denied' ? { err: { name: 'NotAllowedError' }, ctx: { perm: 'notify' } }
      : { info: { title: tr('還沒允許通知'), hint: tr('剛才的詢問被關掉了；再按一次開啟推播，跳出詢問時選「允許」。') } };
  },
  '站方尚未設定推播金鑰': () => ({ info: { title: tr('推播功能還沒開放'), hint: tr('站方還沒設定好推播服務，不是你的設定問題。'), report: true } }),
  '翻譯模組載入失敗，請稍後再試': MOD('翻譯'),
  '問卷載入失敗，重新整理再試一次': MOD('問卷'),
  '選歌視窗載入失敗，重新整理再試一次': MOD('選歌視窗'),
  '待機畫面載入失敗': MOD('待機畫面'),
  'AI 模組載入失敗，請重新整理': MOD('AI 助手'),
  'Haruki 專區載入失敗，請重新整理': MOD('Haruki 專區'),
  '客服視窗載入失敗，請重新整理': MOD('PRO SEK“AI”'),
};
const TOAST_RE = [
  [/^發生錯誤：([\s\S]*)$/, () => ({ info: { title: tr('頁面程式出錯了'), hint: tr('重新整理通常就好；一直發生請回報問題。'), reload: true, report: true } })],
  [/^推播設定失敗：([\s\S]*)$/, m => {
    const why = m[1] || '';
    if (/Notification is not defined|Can't find variable: Notification|pushManager|serviceWorker/i.test(why) && !/就緒|沒有回應/.test(why)) {
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || '') || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1);
      return { info: { title: tr('這個瀏覽器不支援網頁推播'), hint: tr(ios ? 'iPhone／iPad 要先用 Safari 的「分享 → 加入主畫面」，再從主畫面的圖示開啟本站，才能開推播。' : '請改用 Chrome、Edge、Firefox 或 Safari 16.4 以上的版本。') } };
    }
    if (/無痕/.test(why)) return { info: { title: tr('推播服務沒有回應'), hint: tr('無痕模式不支援推播；請用一般視窗開啟本站再試。'), retry: true } };
    return { err: why, ctx: { what: '推播', op: 'set', src: '推播服務', perm: 'notify', hint: why } };
  }],
];
function mapToast(msg) {
  if (typeof msg !== 'string') return null;
  const f = TOAST[msg];
  if (f) return f();
  for (const [re, g] of TOAST_RE) { const m = re.exec(msg); if (m) return g(m); }
  return null;
}
function hookToast(app) {
  const orig = app._toast;
  if (typeof orig !== 'function' || orig.__em) return;
  const w = function (msg, ms) {
    let r = null;
    if (!this._undoNext) { try { r = mapToast(msg); } catch (e) { r = null; } }
    if (!r) return orig.call(this, msg, ms);
    const info = r.info || describe(r.err, r.ctx);
    notice(info, r.opts);
    // 播放器列（plToast）還是給一句短的，全螢幕／迷你播放器看得到發生什麼事
    try { if (this.state.playerOn) { this.setState({ plToast: info.title }); clearTimeout(this._emPlT); this._emPlT = setTimeout(() => this.setState({ plToast: '' }), 4000); } } catch (e) {}
  };
  w.__em = 1; app._toast = w;
}

/* ---------- 資料庫頁：「資料載入失敗（原因），點此重試」 ---------- */
function dbMsg(why, tail) {
  const auto = /自動重試/.test(tail), k = kindOf(why), st = statusOf(why);
  const end = tr(auto ? '2 秒後自動重試…' : '點此重試');
  switch (k) {
    case 'offline': return tr(auto ? '目前離線，資料沒有載到；連上網路後會自動重試。' : '目前離線，資料沒有載到；連上網路後會自動重試，也可以點此重試。');
    case 'server': return fill('資料來源暫時故障（HTTP {0}），不是你的網路問題。', st) + end;
    case 'busy': return tr('資料來源暫時限流，等一兩分鐘再試。') + end;
    case 'notfound': return fill('找不到這份資料（HTTP {0}），可能剛更新過。', st) + end;
    case 'forbidden': return fill('資料來源拒絕了存取（HTTP {0}）。', st) + end;
    case 'timeout': return tr('資料來源太久沒有回應，網路可能很慢。') + end;
    case 'network': return tr('連不上資料來源，可能是網路不穩，或被擋廣告外掛擋下。') + end;
    default: return null;
  }
}
function hookDb(app) {
  const ss = app.setState;
  if (typeof ss !== 'function' || ss.__em) return;
  const w = function (u, cb) {
    if (u && typeof u === 'object' && typeof u.dbErr === 'string' && u.dbErr) {
      const m = /^資料載入失敗（([\s\S]*)），([\s\S]*)$/.exec(u.dbErr);
      const t = m && dbMsg(m[1], m[2]);
      if (t) u = Object.assign({}, u, { dbErr: t });
    }
    return ss.call(this, u, cb);
  };
  w.__em = 1; app.setState = w;
}
function dataRetry(app) {   // 恢復連線：還掛著錯誤的資料（歌曲、卡池、活動、卡片、榜線、收集室、即時排名、資料庫頁）全部重抓，跟重試鈕同一支（js/app.js 的 errAgain）
  try { if (app.errAgain) app.errAgain(); } catch (e) {}
}

/* ---------- 頁面模板（templates/*.html）抓不到 ---------- */
const tplFailed = new Set();
function tplHtml(e) {
  const k = kindOf(e), st = statusOf(e);
  let title, hint, reload = false, retry = true, report = false;
  if (k === 'offline') { title = tr('目前離線，這一頁的內容還沒下載過'); hint = tr('連上網路後會自動再載入一次。'); }
  else if (k === 'notfound') { title = tr('網站剛更新過，這一頁要重新整理才載得到'); hint = tr('你開著的是舊版頁面，新版的檔案已經換了名字。'); reload = true; retry = false; }
  else if (k === 'server') { title = fill('伺服器暫時有問題（HTTP {0}），這一頁沒有載到', st); hint = tr('不是你的網路問題；稍後再試。'); }
  /* 本站自己的檔回 401／403：主機的安全驗證把這條連線擋下（短時間內請求太多、或同一個網路出口有人大量連線）。
     驗證只在「整頁載入」時做得了，背景抓檔過不去，所以不給「再試一次」、只給重新整理：過了驗證其餘的檔就載得到（30 秒後下一次畫面更新仍會自己再抓一次） */
  else if (k === 'forbidden') { title = fill('這一頁被網站的安全驗證擋下了（HTTP {0}）', st); hint = tr('短時間內連線太頻繁時會這樣，不是你的裝置壞了。重新整理一次讓瀏覽器通過驗證；還是不行請隔幾分鐘再開。'); reload = true; retry = false; report = true; }
  else { title = tr('這一頁的內容沒有載到'); hint = tr('可能是網路不穩；再試一次，還是不行請回報問題。'); report = true; reload = true; }
  return '<div class="empty em-tpl" role="alert" style="text-align:center"><b style="display:block;font-size:14px;color:var(--text)">' + esc(title) + '</b><p style="margin:6px 0 0">' + esc(hint) + '</p>'
    + '<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:12px">'
    + (retry ? '<button type="button" data-em-tpl="1" class="set-btn">' + esc(tr('再試一次')) + '</button>' : '')
    + (reload ? '<button type="button" data-em-reload="1" class="set-btn' + (retry ? '' : ' set-btn-p') + '">' + esc(tr('重新整理')) + '</button>' : '')
    + (report ? '<button type="button" data-report="err" data-rp-d="' + esc(title) + '" class="set-btn">' + esc(tr('回報問題')) + '</button>' : '')
    + '</div></div>';
}
function hookTpl(app) {
  if (typeof app.loadTpl !== 'function' || app.loadTpl.__em) return;
  const w = function (src) {
    const P = this._tplP || (this._tplP = {});
    if (P[src]) return P[src];
    const reg = window.__dcTpl || (window.__dcTpl = {});
    /* 主程式原本的 loadTpl 有 20 秒逾時，這裡包住後變成沒有：連線卡住時那一頁會一直停在「載入中…」，重試鈕也出不來 */
    P[src] = (typeof this.fetchT === 'function' ? this.fetchT(src, {}, 20000) : fetch(src)).then(r => { if (!r.ok) throw httpError(r); return r.text(); })
      .then(t => { reg[src] = t; tplFailed.delete(src); }, e => {
        reg[src] = tplHtml(e); tplFailed.add(src);
        setTimeout(() => { if (tplFailed.has(src)) tplAgain(app, src); }, 30000);   // 30 秒後允許下一次畫面更新再抓（同原本的行為）
      })
      .then(() => this.setState({ tplV: (this.state.tplV || 0) + 1 }));
    return P[src];
  };
  w.__em = 1; app.loadTpl = w;
}
function tplAgain(app, only) {
  const P = app._tplP || {}, reg = window.__dcTpl || {};
  let n = 0;
  for (const src of Array.from(tplFailed)) { if (only && src !== only) continue; tplFailed.delete(src); delete P[src]; delete reg[src]; n++; }
  if (n) { try { app.setState({ tplV: (app.state.tplV || 0) + 1 }); } catch (e) {} }
}

/* ---------- 離線提示 ---------- */
let offEl = null, offT = 0, offRaf = 0;
/* 放在畫面下方（底部欄與浮動鈕的上面，js/overlay.js 算好的 --ov-bottom）：以前貼在頁首下面，正好蓋住「本區頁面」那一列的字 */
function offPlace() {
  if (!offEl) return;
  let bottom = 16, left = '';
  try {
    const ov = parseFloat(getComputedStyle(root).getPropertyValue('--ov-bottom'));
    const d = document.querySelector('.dock-bar');
    if (ov > 0) bottom = Math.round(ov) + 8;
    else if (d && d.getClientRects().length) { const r = d.getBoundingClientRect(); if (r.top < innerHeight) bottom = Math.round(innerHeight - r.top) + 10; }
    const m = document.querySelector('.sc-page');
    if (m && m.getClientRects().length) { const r = m.getBoundingClientRect(); left = Math.round(r.left + r.width / 2) + 'px'; }   // 寬螢幕有側欄：對齊內容欄的中間
  } catch (e) {}
  offEl.style.left = left;
  offEl.style.top = 'auto';
  offEl.style.bottom = 'calc(' + bottom + 'px + ' + (bottom === 16 ? 'env(safe-area-inset-bottom,0px)' : '0px') + ')';
}
function offShow(on) {
  clearTimeout(offT);
  root.classList.toggle('is-offline', !on);
  if (!on) {
    css();
    if (!offEl) {
      offEl = document.createElement('div'); offEl.className = 'em-off'; offEl.setAttribute('role', 'status'); offEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(offEl);
    }
    offEl.classList.remove('ok', 'mini');
    // 「哪些頁可以用」：js/gx.js 接 data-offdex，打開 js/offdex.js 的離線面板（看過的頁＋已下載的圖鑑）
    offEl.innerHTML = '<i aria-hidden="true"></i><span class="l">' + esc(tr('目前離線，部分資料可能是舊的')) + '</span><span class="s">' + esc(tr('離線中')) + '</span><button type="button" data-offdex="1">' + esc(tr('哪些頁可以用')) + '</button>';
    offPlace();
    offT = setTimeout(() => { if (offEl) offEl.classList.add('mini'); }, 10000);   // 十秒後縮成小標，少擋一點畫面
    return;
  }
  if (!offEl) return;
  offEl.classList.remove('mini'); offEl.classList.add('ok');
  offEl.innerHTML = '<i aria-hidden="true"></i><span class="l">' + esc(tr('已恢復連線')) + '</span>';
  offT = setTimeout(() => { if (offEl) { offEl.remove(); offEl = null; } }, 2500);
}

/* ---------- 掛上（js/gx.js 開站後呼叫一次） ---------- */
export function mount(app) {
  if (APP) return; APP = app;
  css();
  try { hookToast(app); } catch (e) {}
  try { hookDb(app); } catch (e) {}
  try { hookTpl(app); } catch (e) {}
  addEventListener('offline', () => offShow(false));
  addEventListener('online', () => { offShow(true); tplAgain(app); setTimeout(() => dataRetry(app), 600); });
  addEventListener('scroll', () => { if (offEl && !offRaf) offRaf = requestAnimationFrame(() => { offRaf = 0; offPlace(); }); }, { passive: true });
  addEventListener('resize', () => offPlace());
  if (!isOnline()) offShow(false);
  // 空狀態／模板失敗畫面的按鈕（提示卡自己接點擊）
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest && e.target.closest('[data-em-reload],[data-em-tpl]');
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-em-reload')) RELOAD(); else tplAgain(app);
  });
  // 按了提示卡上的「回報問題」：js/report.js 會接手開表單（它在 document 捕獲階段就停止傳遞），這裡在 window 捕獲階段先把提示卡收起來
  addEventListener('click', e => { const t = e.target && e.target.closest && e.target.closest('.em-note [data-report]'); if (t) setTimeout(noteClose, 0); }, true);
}
