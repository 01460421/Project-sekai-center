/* ---------- 站內公告（js/gx.js 開站後才載這支，主程式沒有預算） ----------
   一、橫幅：抓 Worker 的 GET /ann（生效中的公告，邊緣快取 60 秒），依目前的伺服器（台服／日服）與介面語言篩選，
       放在內容區最上面（頁首正下方、跟著頁面捲動，不蓋住內容）；按 × 收起後這台裝置不再顯示那一則（localStorage['sekai-ann-hide']，只留最近 50 則）。
       切換語言（<html lang> 變了）會重新篩選；切伺服器本來就會整頁重新載入。
       公告文字是純文字（textContent），連結只會是 https 或本站路徑（Worker 端已過濾，這裡再檢查一次）。
   二、後台「站內公告」分頁：模板 templates/admin-page.html 的 #ann-adm 出現時才載 js/admann.js 畫表單與列表。 */

const GAMES = 'https://games.project-sekai-center.com';
const HK = 'sekai-ann-hide';
const AD_URL = '/js/admann.js?v=28f71d1b87';
let APP = null, LIST = [], EL = null;

const lsHide = () => { try { const v = JSON.parse(localStorage.getItem(HK) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const srvNow = () => (APP && APP.SRV === 'jp' ? 'jp' : 'tw');
const langNow = () => { const l = (APP && APP.state && APP.state.lang) || document.documentElement.lang || 'zh-TW'; return /^en/i.test(l) ? 'en' : /^ja/i.test(l) ? 'ja' : 'zh-TW'; };
const okLink = u => /^https:\/\/[^\s"'<>]+$/i.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u) || /^[a-z0-9-]+\.html(?:[?#][^\s"'<>]*)?$/i.test(u);

/* 跟 worker/src/ann.js 的 annFor 同一套規則 */
export function pick(list, srv, lang, hide, now) {
  const t = now || Date.now();
  return (list || []).filter(a => a && a.text && (!a.start || a.start <= t) && (!a.end || a.end > t)
    && (!(a.srv || []).length || a.srv.includes(srv)) && (!(a.langs || []).length || a.langs.includes(lang))
    && !(hide || []).includes(a.id));
}

const CSS = `.sa-bar{box-sizing:border-box;width:100%;margin:0 0 14px;
display:flex;align-items:center;gap:10px;padding:8px 6px 8px 14px;border-radius:12px;border:1px solid var(--border,#dee0e3);background:var(--card,#fff);color:var(--text,#222);
font-size:13px;line-height:1.6}
.sa-bar[data-lv="warn"]{border-color:color-mix(in oklab,#e0a000 55%,var(--border,#ddd));background:color-mix(in oklab,#ffb86b 16%,var(--card,#fff))}
.sa-bar i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--cta,#3f8cf3)}.sa-bar[data-lv="warn"] i{background:#e0a000}
.sa-bar span{flex:1;min-width:0;overflow-wrap:anywhere}.sa-bar a{flex:none;color:var(--accent-deep,#076d76);font-weight:800;text-decoration:underline;min-height:36px;display:inline-flex;align-items:center}
.sa-bar button{flex:none;width:36px;height:36px;border:0;border-radius:999px;background:transparent;color:var(--text-3,#666);font-size:20px;line-height:1;cursor:pointer}
.sa-bar button:hover{background:var(--card-2,#f2f2f2)}
@media print{.sa-bar{display:none}}`;

function render() {
  const a = pick(LIST, srvNow(), langNow(), lsHide())[0];
  if (!a) { if (EL) { EL.remove(); EL = null; } return; }
  if (!EL) {
    if (!document.getElementById('sa-css')) { const st = document.createElement('style'); st.id = 'sa-css'; st.textContent = CSS; document.head.appendChild(st); }
    EL = document.createElement('div'); EL.className = 'sa-bar'; EL.setAttribute('role', 'status');
    EL.innerHTML = '<i aria-hidden="true"></i><span translate="no"></span><a target="_blank" rel="noopener"></a><button type="button" aria-label="收起這則公告">×</button>';
    EL.querySelector('button').addEventListener('click', () => {
      const h = lsHide().filter(x => x !== +EL.dataset.id).concat([+EL.dataset.id]).slice(-50);
      try { localStorage.setItem(HK, JSON.stringify(h)); } catch (e) {}
      render();
    });
  }
  place();
  EL.dataset.id = a.id; EL.dataset.lv = a.level === 'warn' ? 'warn' : 'info';
  EL.querySelector('span').textContent = a.text;
  const ln = EL.querySelector('a');
  if (a.link && okLink(a.link)) {
    ln.hidden = false; ln.href = a.link; ln.textContent = langNow() === 'en' ? 'Details' : langNow() === 'ja' ? '詳細' : '詳情';
    if (!/^https:/i.test(a.link)) ln.removeAttribute('target'); else ln.target = '_blank';
  } else ln.hidden = true;
}

/* 放進內容區（#main 的 .sc-page）最前面。換頁時主程式可能重畫整塊，掉了就再放回去 */
function place() {
  if (!EL) return;
  const host = document.querySelector('#main .sc-page');
  if (host && host.firstChild !== EL) host.insertBefore(EL, host.firstChild);
  else if (!host && !EL.isConnected) document.body.appendChild(EL);
}

export function mount(app) {
  setInterval(() => { if (EL) place(); }, 1500);
  APP = app;
  const base = (app && app.GAMES_API) || GAMES;
  fetch(base + '/ann', { credentials: 'omit', signal: AbortSignal.timeout && AbortSignal.timeout(1e4) }).then(r => (r.ok ? r.json() : { ann: [] })).then(d => { LIST = (d && d.ann) || []; render(); }).catch(() => {});
  try { new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] }); } catch (e) {}
  /* 後台分頁 */
  let q = 0, loaded = false;
  const watch = () => {
    const host = document.getElementById('ann-adm');
    if (!host || loaded) return;
    loaded = true;
    import(new URL(AD_URL, location.origin).href).then(m => m.mount(app, host, base)).catch(() => { loaded = false; });
  };
  try { new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; if (!document.getElementById('ann-adm')) loaded = false; watch(); }); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  watch();
}
