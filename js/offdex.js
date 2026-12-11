/* ---------- 離線使用：哪些頁離線能開＋「下載整個圖鑑」（按了才載：設定頁「離線使用」、離線提示上的「哪些頁可以用」） ----------
   · 哪些頁離線能開：
       - 殼層（app.html）要在 SW 的快取裡（看過任何一頁就有）
       - 圖鑑類（卡片、角色、家具、素材、歌曲…）的資料是台服／日服 master（raw.githubusercontent.com，跨網域），
         平常不進快取：要先「下載整個圖鑑」才算
       - 其他頁：資料都在本站（data/*.js、模板、程式），看過一次就進了 SW 的快取。哪些頁屬於這種是實測出來的（OFFLINE_OK：
         2026/12 用 Playwright 先連網看過、再斷網重開，畫得出內容的頁）；排名、榜線、帳號這類即時資料的頁不列
       - 模板（templates/<頁>.html）也要在快取裡：沒看過的頁就算資料在本站也開不起來，所以只列「看過的」＋已下載的圖鑑
   · 下載整個圖鑑：請 SW 進「錄製」（sw.js 的 DEX 快取），在畫面外用隱藏的 iframe 依序開每一個圖鑑頁，
       讓頁面自己的載入程式去抓它要的檔（不在這裡另寫一份檔案清單，頁面改了也不會漏抓）。
       iframe 的 window.name 是 sekai-offrec：主程式不送統計、js/gx.js 不掛播放器與桌寵這些額外的東西。
       進度：第幾頁／共幾頁、存了幾個檔、多少 MB（SW 回報）；可以取消（已存的保留）。開始前用 navigator.storage.estimate() 看剩餘空間。
       圖片（卡面、縮圖）在外站 CDN、太大，而且跨網域的不透明回應會被瀏覽器灌水算空間：不下載，離線時顯示佔位圖。
   · 刪除：清掉 DEX 快取與紀錄（localStorage sekai-dex）。 */
let APP = null, el = null, busy = null;
const tr = s => { try { return APP && APP._introTr ? APP._introTr(s) : s; } catch (e) { return s; } };
const F = (s, ...a) => tr(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'sekai-dex';
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };
/* 紀錄壞掉（不是物件、沒有 pages 陣列）當成沒下載過：以前 render() 讀 m.pages.length 直接丟例外，面板的下載按鈕整塊出不來 */
const meta = () => { try { const m = JSON.parse(ls(KEY) || 'null'); return m && Array.isArray(m.pages) ? m : null; } catch (e) { return null; } };
const MB = b => (b / 1048576).toFixed(b < 10485760 ? 1 : 0) + ' MB';
/* 實測離線開得起來的頁（看過一次之後）：資料全在本站。圖鑑類另外靠「下載整個圖鑑」 */
const OFFLINE_OK = ['home', 'calc', 'skillmult', 'wl3pow', 'teampower', 'b30', 'tut', 'qa', 'whatsnew', 'updates', 'credits', 'settings', 'favs', 'calendar', 'gacha', 'gachasim', 'wallpaper', 'songcard', 'chart', 'dolls', 'bonuscards', 'distrib', 'sched', 'evinfo', 'recap', 'accuracy', 'wl3'];
const DEX_EXTRA = ['songs', 'cardlib'];
const dexPages = () => ((APP && APP.DB_PAGES) || []).concat(DEX_EXTRA);
const name = p => { const x = APP && APP.PAGES && APP.PAGES[p]; return tr((x && x[0]) || p); };

const CSS = `
.odx-bg{position:fixed;inset:0;z-index:96;background:rgba(10,14,28,.45);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}
.odx{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:97;width:min(520px,calc(100vw - 24px));max-height:86vh;overflow-y:auto;padding:18px;
  border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);color:var(--text);box-shadow:var(--sh-lg,0 20px 50px -20px rgba(0,0,0,.5));font-size:13.5px;line-height:1.6}
.odx h2{margin:0;font-size:16px;font-weight:800;color:var(--ink)}
.odx h3{margin:14px 0 6px;font-size:13px;font-weight:800;color:var(--ink)}
.odx .hd{display:flex;align-items:center;gap:8px}.odx .hd h2{flex:1}
.odx .x{width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);color:var(--text-2);cursor:pointer}
.odx .x svg{width:14px;height:14px}
.odx .note{font-size:12px;color:var(--text-3)}
.odx .pgs{display:flex;flex-wrap:wrap;gap:6px}
.odx .pgs button{min-height:36px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);color:var(--ink);font:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.odx .pgs button[data-dex]{border-color:color-mix(in oklab,var(--accent) 45%,var(--border))}
.odx .bar{height:8px;border-radius:999px;background:var(--card-2);overflow:hidden;margin:8px 0 4px}
.odx .bar i{display:block;height:100%;width:0;background:var(--accent-solid,var(--accent));transition:width .3s}
.odx .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.odx .acts button{min-height:40px;padding:0 16px;border-radius:var(--r-pill);border:1px solid var(--border);background:var(--card-2);color:var(--ink);font:inherit;font-weight:800;cursor:pointer}
.odx .acts .pri{background:var(--accent-solid,var(--accent));border-color:transparent;color:#fff}
.odx .acts button:disabled{opacity:.5;cursor:default}
@media (prefers-reduced-motion:reduce){.odx .bar i{transition:none}}
`;
async function cached(url) {
  try { return !!(await caches.match(url, { ignoreVary: true })); } catch (e) { return false; }
}
/* 每一頁的模板網址（含戳記）：從殼層模板原文的 <sc-if value="{{ isXxx }}"><sc-tpl src=…> 對出來（同 js/gx.js） */
function tplMap() {
  const T = {};
  try {
    const nm = typeof window.__dcRootName === 'function' ? window.__dcRootName() : 'Root';
    const src = typeof window.__dcTemplateSource === 'function' ? String(window.__dcTemplateSource(nm) || '') : '';
    const re = /<sc-if value="\{\{\s*is([A-Za-z0-9]+)\s*\}\}"[^>]*>\s*<sc-tpl src="([^"]+)"/g;
    let m; while ((m = re.exec(src))) T[m[1].toLowerCase().replace(/(?:pg|page)$/, '')] = new URL(m[2], document.baseURI).href;
  } catch (e) {}
  return T;
}
/* 離線開得起來的頁：[{ p, dex }]（dex＝靠下載的圖鑑） */
export async function offlinePages() {
  if (!('caches' in window)) return [];
  const shell = await cached(location.origin + '/app.html');
  if (!shell) return [];
  const T = tplMap(), m = meta(), out = [];
  const dexOk = new Set(m && m.pages || []);
  for (const p of OFFLINE_OK.concat(dexPages())) {
    if (!APP.PAGES[p] || out.some(x => x.p === p)) continue;
    const isDex = dexPages().includes(p);
    if (isDex && !dexOk.has(p)) continue;
    const t = T[p.toLowerCase()];
    if (t && !(await cached(t))) continue;   // 模板沒看過（也沒下載過）
    out.push({ p, dex: isDex });
  }
  return out;
}
function frameLoad(p, signal) {
  return new Promise(res => {
    const f = document.createElement('iframe');
    f.name = 'sekai-offrec'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1;
    f.style.cssText = 'position:fixed;left:-12000px;top:0;width:1024px;height:768px;border:0;visibility:hidden;pointer-events:none';
    f.src = '/app.html?page=' + encodeURIComponent(p);
    let last = -1, since = Date.now(); const t0 = Date.now();
    const done = () => { clearInterval(iv); try { f.remove(); } catch (e) {} res(); };
    const iv = setInterval(() => {
      if (signal.stop) return done();
      let n = -1;
      try { n = f.contentWindow.performance.getEntriesByType('resource').length; } catch (e) {}
      if (n !== last) { last = n; since = Date.now(); }
      // 請求數連續 3 秒沒再增加（頁面要的資料都抓完了），或最多等 45 秒
      if ((n > 0 && Date.now() - since > 3000 && Date.now() - t0 > 4000) || Date.now() - t0 > 45000) done();
    }, 500);
    document.body.appendChild(f);
  });
}
function swAsk(msg) {
  return new Promise(res => {
    const sw = navigator.serviceWorker, c = sw && sw.controller;
    if (!c) return res(null);
    const on = e => { if (e.data && e.data.sekaiDex) { sw.removeEventListener('message', on); res(e.data.sekaiDex); } };
    sw.addEventListener('message', on);
    c.postMessage(msg);
    setTimeout(() => { sw.removeEventListener('message', on); res(null); }, 3000);
  });
}
export async function download(onStep) {
  if (busy) return busy;
  const sig = { stop: false };
  busy = (async () => {
    const pages = dexPages().filter(p => APP.PAGES[p]);
    const keep = ['sekai-recent', 'sekai-visits'].map(k => [k, ls(k)]);   // iframe 裡換頁會寫「最近前往」：結束後還原
    const st0 = await swAsk({ sekaiDexRec: 15 * 60e3 });
    if (!st0) throw new Error('nosw');
    let st = st0, i = 0;
    const tick = setInterval(async () => { const x = await swAsk({ sekaiDexStat: 1 }); if (x) { st = x; onStep({ i, n: pages.length, p: pages[i], files: x.n, bytes: x.bytes }); } }, 800);
    try {
      for (; i < pages.length && !sig.stop; i++) {
        onStep({ i, n: pages.length, p: pages[i], files: st.n, bytes: st.bytes });
        await frameLoad(pages[i], sig);
      }
    } finally {
      clearInterval(tick);
      await new Promise(r => setTimeout(r, 600));   // 最後幾個檔寫進快取
      st = (await swAsk({ sekaiDexRec: 0 })) || st;
      keep.forEach(([k, v]) => ls(k, v));
    }
    const got = pages.slice(0, i);
    const old = meta() || {};
    const m = { at: Date.now(), pages: [...new Set((sig.stop ? (old.pages || []) : []).concat(got))], files: Math.max(st.have || 0, st.n), bytes: (sig.stop ? (old.bytes || 0) : 0) + st.bytes, stopped: sig.stop };
    ls(KEY, JSON.stringify(m));
    return m;
  })().finally(() => { busy = null; });
  busy.stop = () => { sig.stop = true; };
  return busy;
}
export async function clear() {
  await swAsk({ sekaiDexClear: 1 });
  try { await caches.delete('sekai-dex-v1'); } catch (e) {}
  ls(KEY, null);
}

/* ---------- 面板 ---------- */
function close() { if (el) { el.remove(); el = null; } document.removeEventListener('keydown', onKey, true); }
function onKey(e) { if (e.key === 'Escape' && el) { e.stopPropagation(); close(); } }
async function render() {
  if (!el) return;
  const box = el.querySelector('.odx'), m = meta(), off = navigator.onLine === false;
  const list = await offlinePages();
  let est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) {}
  const free = est && est.quota ? Math.max(0, est.quota - (est.usage || 0)) : null;
  const sw = !!(navigator.serviceWorker && navigator.serviceWorker.controller);
  box.querySelector('[data-list]').innerHTML = list.length
    ? '<div class="pgs">' + list.map(x => '<button type="button" data-go="' + esc(x.p) + '"' + (x.dex ? ' data-dex="1"' : '') + '>' + esc(name(x.p)) + '</button>').join('') + '</div>'
      + '<p class="note">' + esc(tr('看過的頁面與已下載的圖鑑離線也能開；排名、榜線、帳號這類即時資料要連網。圖片在外站，離線時顯示佔位圖。')) + '</p>'
    : '<p class="note">' + esc(sw ? tr('還沒有可以離線開的頁面：連網時看過的頁面會自動存起來，圖鑑要另外下載。') : tr('這個瀏覽器還沒裝好離線功能（重新整理一次後再試）。')) + '</p>';
  const d = box.querySelector('[data-dl]');
  if (busy) return;
  d.innerHTML = (m ? '<p>' + esc(F('已下載 {0} 頁、{1} 個檔、{2}（{3}）', m.pages.length, m.files, MB(m.bytes || 0), new Date(m.at).toLocaleDateString())) + (m.stopped ? esc(tr('，中途取消')) : '') + '</p>' : '')
    + '<p class="note">' + esc(F('卡片、角色、家具、素材、服裝、歌曲等 {0} 個圖鑑頁的資料（不含圖片），約 15～30 MB。', dexPages().length)) + (free != null ? esc(F('這台裝置還有約 {0} 可用。', MB(free))) : '') + '</p>'
    + '<div class="bar" hidden><i></i></div><p class="note" data-prog hidden></p>'
    + '<div class="acts"><button type="button" class="pri" data-a="dl"' + (off || !sw ? ' disabled' : '') + '>' + esc(m ? tr('更新離線圖鑑') : tr('下載整個圖鑑')) + '</button>'
    + (m ? '<button type="button" data-a="rm">' + esc(tr('刪除離線圖鑑')) + '</button>' : '') + '</div>'
    + (off ? '<p class="note">' + esc(tr('目前離線，連上網路後才能下載。')) + '</p>' : !sw ? '<p class="note">' + esc(tr('這個瀏覽器還沒裝好離線功能（重新整理一次後再試）。')) + '</p>' : '');
}
async function act(a) {
  const d = el && el.querySelector('[data-dl]'); if (!d) return;
  if (a === 'rm') { await clear(); render(); return; }
  if (a === 'stop') { if (busy && busy.stop) busy.stop(); return; }
  if (a !== 'dl') return;
  const bar = d.querySelector('.bar'), prog = d.querySelector('[data-prog]'), btn = d.querySelector('[data-a="dl"]');
  bar.hidden = false; prog.hidden = false;
  btn.textContent = tr('取消'); btn.dataset.a = 'stop'; btn.classList.remove('pri');
  const rm = d.querySelector('[data-a="rm"]'); if (rm) rm.disabled = true;
  try {
    await download(x => {
      if (!el) return;
      bar.firstChild.style.width = Math.round(Math.min(x.n, x.i + 0.5) / x.n * 100) + '%';
      prog.textContent = F('第 {0}／{1} 頁：{2}　已存 {3} 個檔、{4}', Math.min(x.n, x.i + 1), x.n, name(x.p || ''), x.files, MB(x.bytes || 0));
    });
    try { APP._toast(tr('離線圖鑑下載好了')); } catch (e) {}
  } catch (e) {
    try { APP._toast(tr('沒辦法下載：這個瀏覽器還沒裝好離線功能，重新整理一次後再試')); } catch (er) {}
  }
  render();
}
export function open(app) {
  APP = app || APP;
  if (el) return;
  if (!document.getElementById('odx-css')) { const st = document.createElement('style'); st.id = 'odx-css'; st.textContent = CSS; document.head.appendChild(st); }
  el = document.createElement('div');
  el.innerHTML = '<div class="odx-bg"></div><div class="odx" role="dialog" aria-modal="true" aria-labelledby="odx-t">'
    + '<div class="hd"><h2 id="odx-t">' + esc(tr('離線使用')) + '</h2><button type="button" class="x" aria-label="' + esc(tr('關閉')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
    + '<h3>' + esc(tr('可以離線開的頁面')) + '</h3><div data-list><p class="note">…</p></div>'
    + '<h3>' + esc(tr('下載整個圖鑑供離線用')) + '</h3><div data-dl></div></div>';
  document.body.appendChild(el);
  el.querySelector('.odx-bg').addEventListener('click', close);
  el.querySelector('.x').addEventListener('click', close);
  el.addEventListener('click', e => {
    const g = e.target.closest('[data-go]'); if (g) { close(); try { APP.go(g.dataset.go); } catch (er) {} return; }
    const b = e.target.closest('[data-a]'); if (b && !b.disabled) act(b.dataset.a);
  });
  document.addEventListener('keydown', onKey, true);
  render().then(() => { const x = el && el.querySelector('.x'); if (x) x.focus(); });
  addEventListener('online', render); addEventListener('offline', render);
}
/* 測試用 */
export const _meta = meta;
