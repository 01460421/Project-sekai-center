/* ---------- 封面選歌（共用）：看封面挑歌，取代一長串下拉選單 ----------
   用法：const m = await import('./js/songpick.js'); m.openSongPick({ title, items, value, none, onPick(id), tr })
   items：[{ id, t, sub }]，省略＝整個曲庫。封面、團體、上線日從 data/songs-index.js 對。
   songs：已載入的曲庫（state.songs）可以直接給，省一次載入。
   none：給字串就多一格「不指定」，選了 onPick('')。最近選過的歌記在 localStorage。
   主站（app.js）與舊版頁（core.js）都用這支，所以只用原生 DOM，樣式自己帶。
   搜尋除了曲名、作曲者、編號，也比對中文譯名、英文名、暱稱與羅馬拼音（js/songsearch.js）。 */

const ASSET = 'https://storage.sekai.best/sekai-jp-assets/thumbnail/music_jacket/';
const UNITS = [['ln', 'Leo/need', '#4455dd'], ['mmj', 'MMJ', '#88cc44'], ['vbs', 'VBS', '#ee6644'], ['wxs', 'WxS', '#ffbb33'], ['n25', '25時', '#aa66cc'], ['vs', 'VS', '#44cccc']];
const RKEY = 'sekai-songpick-recent';
let idxP = null, open = false;

const norm = t => { let x = String(t == null ? '' : t); try { x = x.normalize('NFKC'); } catch (e) {} return x.toLowerCase().replace(/[\s　・·]/g, ''); };
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const jacketOf = (id, meta) => {
  const j = meta && meta.jkt != null ? meta.jkt : 'jacket_s_' + String(id).padStart(3, '0');
  return !j ? '' : /^(https?:|data:)/.test(j) ? j : ASSET + j + '.webp';
};
function loadIndex() {
  const v = (self.SC_DATA_V || {})['songs-index.js'];
  if (!idxP) idxP = import(new URL('../data/songs-index.js?v=' + (v || new Date().toISOString().slice(0, 10)), import.meta.url).href).then(m => m.SONGS || []).catch(() => { idxP = null; return []; });
  return idxP;
}
const getRecent = () => { try { return (JSON.parse(localStorage.getItem(RKEY) || '[]') || []).map(Number).filter(Boolean); } catch (e) { return []; } };
function addRecent(id) {
  if (!id) return;
  try { localStorage.setItem(RKEY, JSON.stringify([+id].concat(getRecent().filter(x => x !== +id)).slice(0, 12))); } catch (e) {}
}

const CSS = `
.spk-ov{position:fixed;inset:0;z-index:9000;background:rgba(10,12,24,.55);display:flex;align-items:center;justify-content:center;padding:16px;animation:spk-in .18s ease}
@keyframes spk-in{from{opacity:0}}
.spk{width:min(920px,100%);height:min(86vh,780px);display:flex;flex-direction:column;background:var(--card,#fff);color:var(--text,#1b2140);border:1px solid var(--border,#dde);border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden;font-family:inherit}
.spk-hd{display:flex;align-items:center;gap:10px;padding:14px 16px 10px}
.spk-hd h2{margin:0;font-size:17px;font-weight:800;flex:1;min-width:0}
.spk-hd small{font-size:12px;color:var(--text-3,#778);font-weight:600}
.spk-x{width:36px;height:36px;border:0;border-radius:50%;background:var(--card-2,#f2f3f8);color:inherit;font-size:20px;line-height:1;cursor:pointer;flex:none}
.spk-tools{display:flex;gap:8px;padding:0 16px 8px;flex-wrap:wrap}
.spk-q{flex:1;min-width:180px;padding:9px 14px;min-height:42px;border:1.5px solid var(--border,#dde);border-radius:12px;background:var(--card-2,#f6f7fb);color:inherit;font:inherit;font-size:14px;outline:none}
.spk-q:focus,.spk-sort:focus{border-color:var(--accent,#5b6cff)}

.spk-apd{display:none;position:absolute;top:6px;left:6px;padding:2px 7px;border-radius:8px;background:rgba(20,20,32,.82);color:#fff;font-style:normal;font-size:11px;font-weight:800;letter-spacing:.02em}
.spk-grid.d3 .spk-d3,.spk-grid.d4 .spk-d4,.spk-grid.d5 .spk-d5{display:block}
.spk-sort{padding:8px 10px;min-height:42px;border:1.5px solid var(--border,#dde);border-radius:12px;background:var(--card-2,#f6f7fb);color:inherit;font:inherit;font-size:13px}
.spk-units{display:flex;gap:6px;padding:0 16px 10px;overflow-x:auto;scrollbar-width:none}
.spk-units::-webkit-scrollbar{display:none}
.spk-u{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:6px 12px;border:1px solid var(--border,#dde);border-radius:var(--r-pill);background:var(--card-2,#f6f7fb);color:inherit;font:inherit;font-size:12px;font-weight:800;cursor:pointer}
.spk-u i{width:9px;height:9px;border-radius:50%}
.spk-u[aria-pressed="true"]{background:var(--accent,#5b6cff);border-color:var(--accent,#5b6cff);color:#fff}
.spk-body{flex:1;overflow:auto;padding:0 16px 16px;overscroll-behavior:contain}
.spk-lbl{font-size:12px;font-weight:800;color:var(--text-2,#556);margin:6px 0 8px}
.spk-rec{display:flex;gap:8px;overflow-x:auto;padding-bottom:6px;margin-bottom:6px;scrollbar-width:thin}
.spk-rec .spk-t{width:84px;flex:none}
.spk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:12px}
.spk-t{content-visibility:auto;contain-intrinsic-size:auto 112px auto 170px;position:relative;display:flex;flex-direction:column;gap:5px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:12px;min-width:0}
.spk-t img,.spk-t .spk-ph{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;background:var(--card-2,#eef);display:block;box-shadow:0 2px 6px rgba(0,0,0,.12);transition:transform .15s ease}
.spk-t .spk-ph{display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;color:var(--text-3,#889)}
.spk-t:hover img,.spk-t:focus-visible img{transform:translateY(-2px)}
.spk-t:focus-visible{outline:3px solid var(--accent,#5b6cff);outline-offset:3px}
.spk-t b{font-size:12.5px;font-weight:700;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.spk-t small{font-size:11px;color:var(--text-3,#778);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.spk-t[aria-current="true"] img,.spk-t[aria-current="true"] .spk-ph{box-shadow:0 0 0 3px var(--accent,#5b6cff)}
.spk-t[aria-current="true"]::after{content:"✓";position:absolute;top:6px;right:6px;width:22px;height:22px;border-radius:50%;background:var(--accent,#5b6cff);color:#fff;font-size:13px;font-weight:900;display:flex;align-items:center;justify-content:center}
.spk-dots{position:absolute;left:6px;top:6px;display:flex;gap:3px}
.spk-dots i{width:8px;height:8px;border-radius:50%;box-shadow:0 0 0 1.5px rgba(255,255,255,.9)}
.spk-empty{padding:40px 10px;text-align:center;color:var(--text-3,#778);font-size:13px}
@media (max-width:640px){.spk-ov{padding:0;align-items:flex-end}.spk{height:92vh;border-radius:18px 18px 0 0}.spk-grid{grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:10px}}
@media (prefers-reduced-motion:reduce){.spk-ov{animation:none}.spk-t img{transition:none}}
`;

/* 選了就呼叫 onPick(id)；關掉（Esc、點外面、×）呼叫 onClose */
export async function openSongPick(o) {
  if (open) return; open = true;
  o = o || {};
  const tr = typeof o.tr === 'function' ? o.tr : x => x;
  if (!document.getElementById('spk-css')) { const st = document.createElement('style'); st.id = 'spk-css'; st.textContent = CSS; document.head.appendChild(st); }
  const opener = document.activeElement;
  /* 難度排序：EXPERT／MASTER／APPEND 各一組高→低、低→高（值 d<難度序號>、d<序號>a；只列有那個難度的歌） */
  const DN = [[3, 'EXPERT'], [4, 'MASTER'], [5, 'APPEND']], DOPT = DN.map(([i, n]) => `<option value="d${i}">${esc(n + ' ' + tr('難度高→低'))}</option><option value="d${i}a">${esc(n + ' ' + tr('難度低→高'))}</option>`).join('');
  const ov = document.createElement('div');
  ov.className = 'spk-ov';
  ov.innerHTML = `<div class="spk" role="dialog" aria-modal="true" aria-label="${esc(tr(o.title || '選歌'))}">
    <div class="spk-hd"><h2>${esc(tr(o.title || '選歌'))} <small></small></h2><button type="button" class="spk-x" aria-label="${esc(tr('關閉'))}">×</button></div>
    <div class="spk-tools"><input class="spk-q" type="search" enterkeyhint="search" placeholder="${esc(tr('搜尋曲名、譯名、羅馬拼音或作曲者…'))}" aria-label="${esc(tr('搜尋曲名'))}">
      <select class="spk-sort" aria-label="${esc(tr('排序'))}"><option value="new">${esc(tr('新歌在前'))}</option><option value="old">${esc(tr('舊歌在前'))}</option><option value="name">${esc(tr('依曲名'))}</option>${DOPT}</select></div>
    <div class="spk-units" role="group" aria-label="${esc(tr('團體'))}"></div>
    <div class="spk-body"><div class="spk-loading spk-empty">${esc(tr('曲庫載入中…'))}</div></div></div>`;
  document.body.appendChild(ov);
  const box = ov.querySelector('.spk'), q = ov.querySelector('.spk-q'), sortSel = ov.querySelector('.spk-sort'), body = ov.querySelector('.spk-body'), cnt = ov.querySelector('.spk-hd small'), unitsEl = ov.querySelector('.spk-units');
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  let done = false;
  const close = picked => {
    if (done) return; done = true; open = false;
    document.removeEventListener('keydown', onKey, true);
    document.body.style.overflow = prevOverflow;
    ov.remove();
    if (picked === undefined) { if (o.onClose) o.onClose(); }
    else { addRecent(picked); try { o.onPick && o.onPick(picked, { diff: /^d\d/.test(sortSel.value) ? ['easy', 'normal', 'hard', 'expert', 'master', 'append'][+sortSel.value[1]] : '', apd: sortSel.value.indexOf('d5') === 0 }); } catch (e) {} }
    try { opener && opener.focus && opener.focus({ preventScroll: true }); } catch (e) {}
  };
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('.spk-x').addEventListener('click', () => close());

  document.addEventListener('keydown', onKey, true);   // 曲庫載入前就掛：以前要等曲庫載完才掛，載入中（連線慢）按 Esc 關不掉、Tab 也跑得出視窗
  let SS = null;
  import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href).then(m => { SS = m; try { if (!done && q.value) render(); } catch (e) {} }).catch(() => {});   // 曲庫還沒載好（render 還沒定義）時打的字，載好後 render() 會一起算
  const idx = (o.songs && o.songs.length ? o.songs : null) || await loadIndex();
  if (done) return;
  const meta = new Map(idx.map(x => [x.id, x]));
  const src = Array.isArray(o.items) ? o.items : idx.map(x => ({ id: x.id }));
  const cur = o.value == null ? '' : String(o.value);
  const list = src.map((it, i) => {
    const m = meta.get(+it.id) || {};
    const t = it.t || m.title || ('#' + it.id);
    return { id: it.id, t, sub: it.sub != null ? it.sub : (m.composer || ''), units: m.units || [], pub: m.published || 0, lvs: (() => { const v = m.lv || {}, D6 = ['easy', 'normal', 'hard', 'expert', 'master', 'append']; return D6.map((d, i) => +(v[d] != null ? v[d] : v[i]) || 0); })(), /* 曲庫的 lv 是 {master: 30, …}（也接受陣列） */ jp: m.jp, img: jacketOf(it.id, meta.get(+it.id)), hay: norm(t + ' ' + (it.alt || '') + ' ' + (m.title || '') + ' ' + (m.composer || '') + ' #' + it.id + ' ' + it.id), base: t + ' ' + (it.alt || '') + ' ' + (m.title || '') + ' ' + (m.composer || ''), i };
  });
  const tile = (x, small) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'spk-t'; b.dataset.id = x.id;
    if (String(x.id) === cur) b.setAttribute('aria-current', 'true');
    const dots = x.units.length ? '<span class="spk-dots">' + x.units.map(u => { const c = UNITS.find(z => z[0] === u); return c ? `<i style="background:${c[2]}" title="${c[1]}"></i>` : ''; }).join('') + '</span>' : '';
    b.innerHTML = (x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<span class="spk-ph">♪</span>`) + (small ? '' : dots) + (!small ? DN.map(([i, n]) => x.lvs[i] ? `<i class="spk-apd spk-d${i}">${n} ${x.lvs[i]}</i>` : '').join('') : '') + `<b>${esc(x.t)}</b>` + (small ? '' : `<small>${esc(x.sub)}${x.jp ? ' · ' + esc(tr('日服')) : ''}</small>`);
    b.title = x.t;
    const img = b.querySelector('img');
    if (img) img.addEventListener('error', () => { const p = document.createElement('span'); p.className = 'spk-ph'; p.textContent = '♪'; img.replaceWith(p); }, { once: true });
    b.addEventListener('click', () => close(String(x.id)));
    return b;
  };
  body.innerHTML = '';
  if (o.none) {
    const nb = document.createElement('button');
    nb.type = 'button'; nb.className = 'spk-u'; nb.style.marginBottom = '10px';
    nb.textContent = tr(o.none); if (!cur) nb.setAttribute('aria-pressed', 'true');
    nb.addEventListener('click', () => close(''));
    body.appendChild(nb);
  }
  const have = new Set(list.map(x => String(x.id)));
  const rec = getRecent().filter(id => have.has(String(id)));
  let recWrap = null;
  if (rec.length) {
    recWrap = document.createElement('div');
    recWrap.innerHTML = `<div class="spk-lbl">${esc(tr('最近選過'))}</div>`;
    const row = document.createElement('div'); row.className = 'spk-rec';
    rec.forEach(id => row.appendChild(tile(list.find(x => String(x.id) === String(id)), true)));
    recWrap.appendChild(row); body.appendChild(recWrap);
  }
  const lbl = document.createElement('div'); lbl.className = 'spk-lbl'; body.appendChild(lbl);
  const grid = document.createElement('div'); grid.className = 'spk-grid'; body.appendChild(grid);
  const empty = document.createElement('div'); empty.className = 'spk-empty'; empty.hidden = true; empty.textContent = tr('找不到符合的歌，換個關鍵字試試。'); body.appendChild(empty);
  list.forEach(x => { x.el = tile(x); });

  const hasUnits = list.some(x => x.units.length);
  let unit = '';
  if (hasUnits) {
    [['', tr('全部'), '']].concat(UNITS).forEach(([k, n, c]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'spk-u';
      b.innerHTML = (c ? `<i style="background:${c}"></i>` : '') + esc(n);
      b.setAttribute('aria-pressed', String(k === unit));
      b.addEventListener('click', () => { unit = k; unitsEl.querySelectorAll('.spk-u').forEach(z => z.setAttribute('aria-pressed', String(z === b))); render(); });
      unitsEl.appendChild(b);
    });
  } else unitsEl.hidden = true;
  DN.forEach(([i]) => { if (!list.some(x => x.lvs[i])) sortSel.querySelectorAll('[value^="d' + i + '"]').forEach(e => e.remove()); });   // 這批歌沒有那個難度：不給那組排序
  if (o.sort && sortSel.querySelector('[value="' + o.sort + '"]')) sortSel.value = o.sort;   // 呼叫端指定一開始的排序（譜面模擬器的「依難度選」）
  if (!list.some(x => x.pub)) { sortSel.querySelector('[value="new"]').textContent = tr('預設順序'); sortSel.querySelector('[value="old"]').remove(); }
  let shown = [];
  const render = () => {
    const k = norm(q.value), sort = sortSel.value, dsi = /^d\d/.test(sort) ? +sort[1] : 0, dsa = /a$/.test(sort);
    // 中文譯名、英文名、暱稱、羅馬拼音：js/songsearch.js 比對（別名資料第一次有人打字才載，載好再重畫一次）
    if (k && SS && !SS.loaded()) SS.ready().then(r => { if (r && !done) render(); });
    const qq = k && SS ? SS.query(q.value) : null;
    shown = list.filter(x => (!k || x.hay.includes(k) || (qq && SS.match(SS.prep(x.id, x.base), qq))) && (!unit || x.units.includes(unit)) && (!dsi || x.lvs[dsi]));   // 難度排序：只列有那個難度的歌
    if (dsi) shown.sort((a, b) => (dsa ? a.lvs[dsi] - b.lvs[dsi] : b.lvs[dsi] - a.lvs[dsi]) || (b.pub - a.pub) || (b.id - a.id));
    else if (sort === 'name') shown.sort((a, b) => a.t.localeCompare(b.t, 'ja'));
    else if (list.some(x => x.pub)) shown.sort((a, b) => sort === 'old' ? (a.pub - b.pub) || (a.id - b.id) : (b.pub - a.pub) || (b.id - a.id));
    else shown.sort((a, b) => a.i - b.i);
    const f = document.createDocumentFragment();
    shown.forEach(x => f.appendChild(x.el));
    grid.replaceChildren(f); ['d3', 'd4', 'd5'].forEach(c => grid.classList.toggle(c, c === 'd' + dsi));
    empty.hidden = !!shown.length;
    if (recWrap) recWrap.hidden = !!(k || unit);
    lbl.textContent = k || unit ? tr('符合') + ' ' + shown.length + ' ' + tr('首') : tr('全部歌曲');
    cnt.textContent = list.length + ' ' + tr('首');
  };
  let tmr = 0;
  q.addEventListener('input', () => { clearTimeout(tmr); tmr = setTimeout(render, 90); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); render(); if (shown[0]) close(String(shown[0].id)); } });
  sortSel.addEventListener('change', render);
  render();
  const sel = grid.querySelector('[aria-current="true"]');
  if (sel) sel.scrollIntoView({ block: 'center' });
  if (!matchMedia('(pointer:coarse)').matches) q.focus({ preventScroll: true });

  /* 方向鍵在封面之間移動；Tab 只在視窗內轉 */
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') {
      const f = Array.from(box.querySelectorAll('button,input,select')).filter(x => !x.closest('[hidden]') && x.offsetParent !== null);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      return;
    }
    const a = document.activeElement;
    if (!a || !a.classList.contains('spk-t') || a.parentNode !== grid) return;
    const els = Array.from(grid.children), i = els.indexOf(a);
    const cols = Math.max(1, Math.round(grid.clientWidth / (a.offsetWidth + 12)));
    const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!d) return;
    const n = els[i + d];
    if (n) { e.preventDefault(); n.focus(); n.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); q.focus(); }
  }
}
