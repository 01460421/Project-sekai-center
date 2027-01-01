/* ---------- 全站歌曲的 YouTube 連結（js/gx.js 開站後才載這支，主程式沒有預算） ----------
   影片 id 兩個來源，進到有歌的畫面才載：
     · data/song-videos.js：官方影片（遊戲 3DMV、2DMV、原版 MV），tools/build-song-videos.py 從 Sekaipedia 備份抽出（CC BY-SA 4.0）
     · data/karaoke-yt.js：tools/build-karaoke-yt.py 從 VocaDB 整理的原曲 MV（m）與各演唱版本完整版（v），練歌房也用同一份
   網址的優先順序：3DMV → 2DMV（完整版、遊戲版）→ 原版 MV → VocaDB 的原曲 MV → 演唱版本（播放器先挑正在播的那個版本）
   → 都沒有就開 YouTube 搜尋「曲名 作曲者 プロセカ」。詳情視窗把每一支都列出來；遊戲有 3D／2D MV 但沒有影片 id 的，給一個標明「搜尋」的連結。
   放在哪裡：
     · 模板裡的插槽 <span data-yt-song="{{ 歌曲 id }}" style="display:contents"></span>：這支在裡面放一顆小圖示連結
       （data-yt-k="ov" 疊在封面右上角；data-yt-k="end" 靠右）。不是遊戲歌曲（原聲帶）改用 data-yt-q="{{ 曲名 }}"，一律走搜尋。
       插槽是 display:contents，這支還沒載入時不佔位、不多出 flex 間距。
     · 歌曲詳情視窗（app.html，首屏預算滿了不改模板）：依 state.songId 找到視窗，在「播放」上面插一排 YouTube 按鈕。
     · 首頁今日摘要的「新曲」、收藏頁的歌曲：本來就是 data-p="songs" data-patch='{"songId":…}' 的按鈕，從 data-patch 讀 id
       （收藏頁放在按鈕旁邊；摘要是格線，在格線下面另起一排）。
     · 全螢幕播放器「⋯」選單：js/amp.js 呼叫這裡的 open()。
   小圖示的點擊在 document 捕捉階段就 stopPropagation（不 preventDefault，照常另開分頁），外層卡片的點擊不會被觸發。
   React 之後換掉同一個節點的 id（翻頁、排序）時，MutationObserver 看到屬性變了會重填。 */

const RED = '#ff0033';
const LOGO = '<svg viewBox="0 0 28 20" aria-hidden="true" focusable="false"><rect width="28" height="20" rx="5.6" fill="' + RED + '"/><path d="M11.2 5.8v8.4l7.3-4.2z" fill="#fff"/></svg>';
const W = id => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
const Q = q => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
const root = document.documentElement;
let APP = null, YT = null, VD = null, dataP = null, mo = null, t = 0, langKey = '';

const CSS = `
.ytl{display:inline-grid;place-items:center;flex:none;width:32px;height:32px;margin:-2px 0;padding:0;border-radius:var(--r-pill);text-decoration:none;cursor:pointer;
  -webkit-tap-highlight-color:transparent;transition:background .15s,transform .2s cubic-bezier(.34,1.45,.44,1)}
.ytl svg{display:block;width:21px;height:15px}
.ytl:hover{background:color-mix(in oklab,${RED} 14%,transparent)}
.ytl:active{transform:scale(.92)}
.ytl:focus-visible{outline:2px solid var(--accent,#0eb3c5);outline-offset:1px}
.ytl-end{margin-left:auto}
.ytl-ov{position:absolute;top:6px;right:6px;z-index:1;margin:0;background:rgba(15,20,40,.58);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);box-shadow:0 2px 9px rgba(0,0,0,.32)}
.ytl-ov:hover{background:rgba(15,20,40,.78)}
.ytl-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.ytl-chip{gap:7px;max-width:100%;min-width:0;min-height:36px}
.ytl-chip svg{flex:none;width:20px;height:14px;display:block}
.ytl-chip span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.ytl-under{align-self:flex-start;margin-top:-2px}
.jn-song{position:relative}
.ytl-box{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:0 0 9px}
.ytl-main{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:6px 14px 6px 11px;border:1px solid color-mix(in oklab,${RED} 45%,var(--border,#ccd));border-radius:var(--r-md,10px);
  background:color-mix(in oklab,${RED} 9%,var(--card,#fff));color:var(--ink,#1b2033);font-size:13px;font-weight:800;text-decoration:none;max-width:100%;min-width:0}
.ytl-main svg{flex:none;width:24px;height:17px;display:block}
.ytl-main small{font-size:11px;font-weight:700;color:var(--text-3,#7a8299);white-space:nowrap}
.ytl-main:hover{background:color-mix(in oklab,${RED} 16%,var(--card,#fff))}
.ytl-main:focus-visible,.ytl-alt:focus-visible{outline:2px solid var(--accent,#0eb3c5);outline-offset:2px}
.ytl-alt{display:inline-flex;align-items:center;min-height:32px;padding:4px 11px;border:1px solid var(--border,#ccd);border-radius:var(--r-pill);background:var(--card-2,#f3f4f8);
  color:var(--text-2,#454c63);font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap}
.ytl-src{flex-basis:100%;font-size:11px;color:var(--text-3,#7a8299);line-height:1.4}
.ytl-alt:hover{color:var(--ink,#1b2033);border-color:color-mix(in oklab,${RED} 45%,var(--border,#ccd))}
@media print{.ytl,.ytl-box{display:none}}
`;

const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
const zh = () => !/^(en|ja)/.test(root.lang || '');
const label = (pre, name) => tr(pre) + (name ? (zh() ? '：' : ': ') + name : '');
const songs = () => (APP && APP.state && APP.state.songs) || [];
let byIdOf = null, byId = new Map();
const songOf = id => { const a = songs(); if (byIdOf !== a) { byIdOf = a; byId = new Map(a.map(x => [x.id, x])); } return byId.get(+id) || null; };
const searchOf = s => Q([s && s.title, s && s.composer && s.composer !== '—' && s.composer !== '-' ? s.composer : '', 'プロセカ'].filter(Boolean).join(' '));

function load() {
  if (!dataP) {
    const u = f => window.scData ? window.scData(f) : new URL('/data/' + f, location.origin).href;
    dataP = Promise.all([import(u('song-videos.js')).then(m => m.VIDEOS || {}, () => ({})), import(u('karaoke-yt.js')).then(m => m.YT || {}, () => ({}))])
      .then(([v, y]) => { VD = v; YT = y; }).then(soon);   // 載不到就少一個來源；兩個都沒有就全部走搜尋
  }
  return dataP;
}

/* 一首歌的所有連結：[{ u, k: 'd'|'f'|'g'|'o'（Sekaipedia）|'m'|'v'（VocaDB）|'q'（搜尋）, n: 標籤 }]，第一個就是主連結 */
function linksOf(id, abn, fb) {
  const s = songOf(id) || fb || null, e = (YT && YT[id]) || {}, p = (VD && VD[id]) || {}, out = [], seen = new Set();
  const add = (vid, k, n) => { if (vid && !seen.has(vid)) { seen.add(vid); out.push({ u: W(vid), k, n }); } };
  add(p.d, 'd', '3DMV'); add(p.f, 'f', '2DMV'); add(p.g, 'g', '2DMV（遊戲版）'); add(p.o, 'o', '原版 MV');
  if (e.m) add(e.m[0], 'm', '原曲 MV');
  const v = e.v || {}, vn = key => s && key === s.abnS ? 'SEKAI 版' : s && key === s.abnV ? '虛擬歌手版' : /^an_/.test(key) ? 'Another Vocal ver.' : '其他演唱版本';
  const keys = Object.keys(v).sort((a, b) => (b === abn) - (a === abn) || (s && b === s.abnS) - (s && a === s.abnS));
  keys.forEach(key => add(v[key] && v[key][0], 'v', vn(key)));
  if (!out.length) out.push({ u: searchOf(s), k: 'q', n: '搜尋' });
  return out;
}
export const urlOf = (id, abn, fb) => linksOf(id, abn, fb)[0].u;

function anchor(href, cls, lbl, html) {
  const a = document.createElement('a');
  a.className = cls; a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  a.setAttribute('translate', 'no');
  if (lbl) { a.title = lbl; a.setAttribute('aria-label', lbl); }
  a.innerHTML = html;
  return a;
}
const icon = (href, name, extra) => anchor(href, 'ytl' + (extra ? ' ' + extra : ''), label('在 YouTube 觀看', name), LOGO);

/* ---- 模板插槽 ---- */
function fillSlot(el) {
  const id = el.getAttribute('data-yt-song') || '', q = el.getAttribute('data-yt-q') || '', k = el.getAttribute('data-yt-k') || '';
  const key = (id ? 's' + id + (el.getAttribute('data-yt-t') || '') : q ? 'q' + q : '') + '|' + langKey + '|' + (YT ? 1 : 0) + (VD ? 1 : 0) + '|' + songs().length;
  if (el._ytk === key) return;
  el._ytk = key;
  el.textContent = '';
  if (!id && !q) return;
  const extra = k === 'ov' ? 'ytl-ov' : k === 'end' ? 'ytl-end' : '';
  if (q) { el.appendChild(icon(Q(q + ' プロセカ'), q, extra)); return; }
  const s = songOf(id) || (el.getAttribute('data-yt-t') ? { title: el.getAttribute('data-yt-t') } : null);   // 曲庫還沒載到這首（日服首頁的新曲）就用插槽帶的曲名
  el.appendChild(icon(urlOf(+id, '', s), s ? s.title : '', extra));
}

/* ---- 首頁摘要「新曲」、收藏頁：data-p="songs" 的按鈕 ---- */
function patchId(b) { try { return +(JSON.parse(b.getAttribute('data-patch') || '{}').songId) || 0; } catch (e) { return 0; } }
function fillPatch(b) {
  const id = patchId(b), s = id && (songOf(id) || (b.title ? { title: b.title } : null));
  const key = id + '|' + langKey + '|' + (YT ? 1 : 0) + (VD ? 1 : 0) + '|' + (s ? 1 : 0);
  let a = b._ytA;
  if (a && a.isConnected && b._ytk === key && a.previousSibling === b) return;
  if (a) a.remove();
  b._ytA = null; b._ytk = key;
  if (!id) return;
  // 父層是直排 flex（首頁主視覺下的「台服限定」卡）時，光一顆圖示會自己佔一整行、看起來像掉出來的：改成帶曲名的小膠囊
  const col = getComputedStyle(b.parentElement).flexDirection.startsWith('column'), name = s ? s.title : '';
  a = col ? anchor(urlOf(id, '', s), 'ytl-alt ytl-chip ytl-under', label('在 YouTube 觀看', name), LOGO + '<span>' + esc(name || tr('在 YouTube 觀看')) + '</span>')
          : icon(urlOf(id, '', s), name);
  b.after(a);
  b._ytA = a;
}
/* 首頁今日摘要：按鈕排在格線裡，旁邊多一格會亂、放進按鈕裡又點不到（按鈕會吃掉點擊），
   所以在整個格線下面另起一排「▶ 曲名」的小連結 */
const rows = new Set();
function fillGridRows(btns) {
  const by = new Map();
  btns.forEach(b => { const g = b.parentElement; if (!by.has(g)) by.set(g, []); by.get(g).push(b); });
  rows.forEach(r => { if (!r.isConnected || !by.has(r._grid)) { r.remove(); rows.delete(r); if (r._grid) r._grid._ytRow = null; } });
  by.forEach((list, g) => {
    const ids = list.map(patchId).filter(Boolean);
    const key = ids.join(',') + '|' + langKey + '|' + (YT ? 1 : 0) + (VD ? 1 : 0) + '|' + songs().length;
    let r = g._ytRow;
    if (r && r.isConnected && r.previousSibling === g && r._ytk === key) return;
    if (!r) { r = document.createElement('div'); r.className = 'ytl-row'; r.setAttribute('translate', 'no'); r._grid = g; g._ytRow = r; rows.add(r); }
    if (r.previousSibling !== g) g.after(r);
    r._ytk = key; r.textContent = '';
    const seen = new Set();   // 同一首歌在摘要裡出現兩格（台服聯動＋新曲）時只放一個連結
    list.forEach(b => {
      const id = patchId(b); if (!id || seen.has(id)) return;
      seen.add(id);
      const s = songOf(id), name = s ? s.title : (b.title || '');
      r.appendChild(anchor(urlOf(id, '', s || (name ? { title: name } : null)), 'ytl-alt ytl-chip', label('在 YouTube 觀看', name), LOGO + '<span>' + esc(name || tr('在 YouTube 觀看')) + '</span>'));
    });
  });
}

/* ---- 歌曲詳情視窗 ---- */
function detailModal(id) {
  for (const m of document.querySelectorAll('.modal')) {
    if (m.querySelector('.modal-head') && m.querySelector(':scope > button[data-abn]') && m.querySelector('button[data-id="' + id + '"]')) return m;
  }
  return null;
}
function fillDetail() {
  const id = APP && APP.state && APP.state.songId;
  if (!id) return;
  const m = detailModal(id); if (!m) return;
  const meta = APP.state.songMeta && APP.state.songMeta[id], mv = meta ? +meta[7] : 0;
  const key = id + '|' + langKey + '|' + (YT ? 1 : 0) + (VD ? 1 : 0) + '|' + mv;
  let box = m._ytBox;
  if (box && box.isConnected && m._ytk === key) return;
  if (box) box.remove();
  m._ytk = key;
  const s = songOf(id), name = s ? s.title : '', ls = linksOf(id, s && s.abn);
  box = document.createElement('div'); box.className = 'ytl-box'; box.setAttribute('translate', 'no');
  const p = ls[0];
  box.appendChild(anchor(p.u, 'ytl-main', label(p.k === 'q' ? '在 YouTube 搜尋' : '在 YouTube 觀看', name),
    LOGO + '<span>' + esc(tr(p.k === 'q' ? '在 YouTube 搜尋' : '在 YouTube 觀看')) + '</span>' + (p.k !== 'q' ? '<small>' + esc(tr(p.n)) + '</small>' : '')));
  ls.slice(1).forEach(x => box.appendChild(anchor(x.u, 'ytl-alt', label('在 YouTube 觀看', name + (zh() ? '（' + tr(x.n) + '）' : ' (' + tr(x.n) + ')')), esc(tr(x.n)))));
  // 遊戲有 3D／2D MV、但兩個來源都沒有影片 id：標明是搜尋
  if (s && ((mv === 3 && !ls.some(x => x.k === 'd')) || (mv === 2 && !ls.some(x => x.k === 'f' || x.k === 'g')))) {
    const n = mv === 3 ? '遊戲 3D MV（搜尋）' : '遊戲 2D MV（搜尋）';
    box.appendChild(anchor(Q(s.title + (mv === 3 ? ' 3DMV' : ' 2DMV') + ' プロジェクトセカイ'), 'ytl-alt', label(n, name), esc(tr(n))));
  }
  // 出處（Sekaipedia 的資料是 CC BY-SA 4.0，要標）
  const from = [ls.some(x => 'dfgo'.includes(x.k)) && 'Sekaipedia（CC BY-SA 4.0）', ls.some(x => x.k === 'm' || x.k === 'v') && 'VocaDB'].filter(Boolean);
  if (from.length) { const c = document.createElement('small'); c.className = 'ytl-src'; c.textContent = tr('影片資料') + (zh() ? '：' + from.join('、') : ': ' + from.join(', ').replace('（', ' (').replace('）', ')')); box.appendChild(c); }
  const play = m.querySelector(':scope > button[data-abn]');
  m.insertBefore(box, play);
  m._ytBox = box;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function scan() {
  t = 0;
  if (document.documentElement.classList.contains('cs-gaming')) return;   // 譜面模擬器全螢幕／遊玩中（html.cs-gaming）網站介面都藏起來了：先不掃，離開時 DOM 變動會再叫一次
  if (!APP) return;
  langKey = root.lang || '';
  const slots = document.querySelectorAll('[data-yt-song],[data-yt-q]');
  const pats = document.querySelectorAll('button[data-p="songs"][data-patch*="songId"]:not(.hn-it):not(.twp-row)');   // 首頁「最新歌曲」是封面卡格線，底下不另起一排 YouTube 連結；台服尚未實裝（.twp-row）是密集清單，點進詳情才列
  const det = !!(APP.state && APP.state.songId);
  if (!slots.length && !pats.length && !det) { if (rows.size) fillGridRows([]); return; }
  if (!YT) { load(); return; }   // 資料到了 load() 會再叫一次 scan
  slots.forEach(fillSlot);
  const flex = [], grid = [];
  pats.forEach(b => (getComputedStyle(b.parentElement).display.includes('flex') ? flex : grid).push(b));   // 收藏頁是一排 flex；首頁摘要是格線
  flex.forEach(fillPatch);
  fillGridRows(grid);
  if (det) fillDetail();
  if (mo) mo.takeRecords();   // 自己插的不要再觸發一輪
}
const soon = () => { if (!t) t = setTimeout(scan, 120); };

/* 播放器（js/amp.js 的「⋯」選單）：s 是播放中的歌，abn 是正在播的演唱版本。原聲帶（ost:）沒有影片資料，用曲名搜尋 */
export function open(s, abn) {
  if (!s) return;
  const ost = /^ost:/.test(s.abn || '') || /^ost:/.test(abn || '');
  const go = () => {
    const u = ost ? Q((s.title || '') + ' プロセカ') : urlOf(s.id, abn, s);
    const a = anchor(u, '', '', ''); a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
  };
  if (ost || YT) go(); else load().then(go);
}

export function mount(app) {
  if (APP) return; APP = app;
  if (!document.getElementById('ytl-css')) { const st = document.createElement('style'); st.id = 'ytl-css'; st.textContent = CSS; document.head.appendChild(st); }
  // 點小圖示：只讓連結自己開新分頁，外層卡片（看詳情、播放）的點擊不觸發
  const stop = e => {
    const a = e.target && e.target.closest && e.target.closest('.ytl,.ytl-main,.ytl-alt'); if (!a) return;
    if (e.type === 'keydown') { if (e.key !== 'Enter' && e.key !== ' ') return; if (e.key === ' ') { e.preventDefault(); a.click(); } }
    e.stopPropagation();
  };
  document.addEventListener('click', stop, true);
  document.addEventListener('keydown', stop, true);
  mo = new MutationObserver(soon);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-yt-song', 'data-yt-q', 'data-yt-t', 'data-patch', 'data-id'] });
  new MutationObserver(soon).observe(root, { attributes: true, attributeFilter: ['lang'] });
  soon();
}
