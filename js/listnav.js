/* ---------- 長列表的索引跳轉＋「回到列表頂端」（js/gx.js 開站後載這支，主程式不加字） ----------
   歌曲列表 760 首分 26 頁、卡片圖鑑 1,200 多張（每次顯示 48）、榜線資料庫 180 多期（先顯示 40、每次再 60）：
   以前要找某一首／某一年／某一期只能一直按下一頁或「再顯示」。
   · 模板裡放了兩個空容器：列表上方 .lnav[data-lnav]、列表下方 .lnav-end[data-lnav-top]（React 不管它們的子節點，跟 ytlink 的做法一樣）
   · 上方：「跳到」下拉選單——歌曲依曲名字首（A–Z、數字、日文五十音各行、其他）、卡片依上線年份、榜線資料庫依期數（每 10 期一段）
     選了就換到那一頁（或把「再顯示」展開到那裡），捲到那一筆並把焦點放上去
   · 下方：「回到列表頂端」，捲回列表開頭、焦點回到跳轉選單（鍵盤與報讀器不用從頭 Tab）
   · 選項照目前的篩選與排序算（同一份 filteredSongs／_dbNav／_bdbNav），篩選一變就重算 */

let APP = null, raf = 0;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };

/* 曲名字首：英文字母、數字（#）、日文假名照五十音的行、其他（漢字、符號） */
const ROWS = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ'];
const ROW_END = 'おごぞどのぽもよろん';   // 每一行最後一個平假名（含濁音、半濁音），照 Unicode 順序比
function initial(t) {
  let c = String(t || '').trim().normalize('NFKC').charAt(0);
  if (!c) return '';
  if (/[a-z]/i.test(c)) return c.toUpperCase();
  if (/[0-9]/.test(c)) return '#';
  let k = c.charCodeAt(0);
  if (k >= 0x30a1 && k <= 0x30f6) k -= 0x60;   // 片假名 → 平假名
  if (k >= 0x3041 && k <= 0x3096) { for (let i = 0; i < ROW_END.length; i++) if (k <= ROW_END.charCodeAt(i)) return ROWS[i] + tr('行'); }
  return tr('其他');
}

/* 各列表：取整份排好的順序、每筆的分組、每頁幾筆、怎麼翻到第 i 筆、畫面上那一筆的元素 */
const LISTS = {
  songs: {
    on: s => s.page === 'songs',
    items: () => (APP.filteredSongs ? APP.filteredSongs() : []).map(x => ({ id: x.id, g: initial(APP.songName ? APP.songName(x) : x.title) })),
    order: g => /^[A-Z]$/.test(g) ? g.charCodeAt(0) : g === '#' ? 100 : ROWS.indexOf(g.charAt(0)) >= 0 ? 200 + ROWS.indexOf(g.charAt(0)) : 300,   // 選單照 A–Z、數字、五十音、其他排
    label: '曲名字首',
    show: i => { const sp = Math.floor(i / 30) + 1; if (APP.state.sp !== sp) APP.setState({ sp }); },
    el: id => document.querySelector('#main [role="button"][data-id="' + id + '"]')
  },
  cards: {
    on: s => s.page === 'cards',
    items: () => {
      const n = APP._dbNav, X = APP.state.cardX;
      if (!n || n.kind !== 'card' || !X || !X.extra) return [];
      return n.ids.map(id => { const t = X.extra[id] && X.extra[id][1]; return { id, g: t ? String(new Date(t * 1000).getFullYear()) : tr('其他') }; });
    },
    label: '上線年份',
    show: i => { const n = Math.ceil((i + 1) / 48) * 48; if ((APP.state.dbN || 48) < n) APP.setState({ dbN: n }); },
    el: id => document.querySelector('#main .cv-card[data-id="' + id + '"] .rb'),
    // 卡片展開超過 144 張時只畫畫面附近幾排（js/pg-db.js 的 cdWin）：目標還不在 DOM 就先捲到估算的那一排，讓它畫出來
    near: i => { const W = APP._cdW, g = document.getElementById('cdGrid'); if (!W || !g) return; window.scrollTo(0, Math.max(0, g.getBoundingClientRect().top + window.scrollY + Math.floor(i / W.cols) * W.rowH - innerHeight / 3)); }
  },
  bdb: {
    on: s => s.page === 'borderdb',
    items: () => (APP._bdbNav || []).map(id => { const n = Math.floor(parseFloat(id)); if (!(n > 0)) return { id, g: tr('其他') }; const a = Math.floor((n - 1) / 10) * 10 + 1; return { id, g: tr('第 {0}–{1} 期').replace('{0}', a).replace('{1}', a + 9) }; }),
    label: '期數',
    show: i => { const n = i + 20; if ((APP.state.bdbN || 40) < n) APP.setState({ bdbN: n }); },   // 預設顯示 40 期、「再顯示」每次 60
    el: id => document.querySelector('#main [role="button"][data-id="' + id + '"]')
  }
};

function groups(L) {
  const out = [], seen = new Map();
  L.items().forEach((x, i) => { if (x.g && !seen.has(x.g)) { seen.set(x.g, i); out.push([x.g, i, x.id]); } });
  return L.order ? out.sort((a, b) => L.order(a[0]) - L.order(b[0])) : out;
}
// 跳到第 i 筆：先翻頁／展開，等畫面畫出那一筆再捲過去、放焦點，閃一下讓眼睛找得到
function jump(L, i, id) {
  L.show(i);
  let n = 0;
  const go = () => {
    const el = L.el(id);
    if (!el) { if (n === 3 && L.near) L.near(i); if (++n < 40) setTimeout(go, 80); return; }
    const box = el.closest('.song-row,.cv-card') || el.closest('[data-id]:not(.rb)') || el;
    try { box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch (e) { box.scrollIntoView(); }
    try { el.focus({ preventScroll: true }); } catch (e) {}
    box.classList.remove('lnav-hit'); void box.offsetWidth; box.classList.add('lnav-hit');
    setTimeout(() => box.classList.remove('lnav-hit'), 1600);
  };
  setTimeout(go, 30);
}

function fill() {
  raf = 0;
  const s = APP && APP.state; if (!s) return;
  document.querySelectorAll('.lnav[data-lnav]').forEach(box => {
    const k = box.dataset.lnav, L = LISTS[k];
    const G = L && L.on(s) ? groups(L) : [];
    const sig = k + '|' + G.map(g => g[0] + g[1]).join(',') + '|' + (s.lang || '');
    if (box._sig === sig) return;
    box._sig = sig;
    if (G.length < 2) { box.innerHTML = ''; box._g = null; return; }   // 只有一組就不必跳
    box._g = G;
    const id = 'lnav-' + k;
    box.innerHTML = '<label for="' + id + '">' + tr('跳到') + '</label><select id="' + id + '" aria-label="' + tr('依{0}跳到列表中的位置').replace('{0}', tr(L.label)) + '"><option value="">' + tr(L.label) + '…</option>'
      + G.map((g, j) => '<option value="' + j + '">' + g[0] + '</option>').join('') + '</select>';
  });
  document.querySelectorAll('.lnav-end[data-lnav-top]').forEach(box => {
    const L = LISTS[box.dataset.lnavTop], on = !!(L && L.on(s)) && (L.items().length > 20);
    if (!!box.firstChild === on && box._lang === s.lang) return;
    box._lang = s.lang;
    box.innerHTML = on ? '<button type="button" class="lnav-top"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" aria-hidden="true"><path d="M5 12.5L10 7l5 5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' + tr('回到列表頂端') + '</button>' : '';
  });
}

export function mount(app) {
  if (APP || !app) return; APP = app;
  const st = document.createElement('style');
  st.textContent = '.lnav:empty,.lnav-end:empty{display:none}'
    + '.lnav{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:12.5px;font-weight:700;color:var(--text-2)}'
    + '.lnav select{min-height:36px;max-width:220px;padding:4px 28px 4px 10px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font:inherit;font-weight:700;cursor:pointer}'
    + '.lnav-end{display:flex;justify-content:center;margin:14px 0 4px}'
    + '.lnav-top{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:8px 18px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font:inherit;font-size:13px;font-weight:700;cursor:pointer}'
    + '.lnav-top:hover{color:var(--accent-deep);border-color:var(--border-2)}'
    + '@keyframes lnavHit{0%,40%{box-shadow:0 0 0 3px var(--accent)}100%{box-shadow:0 0 0 3px transparent}}'
    + '.lnav-hit{animation:lnavHit 1.5s ease-out;border-radius:var(--r-md)}';
  document.head.appendChild(st);
  document.addEventListener('change', e => {
    const t = e.target; if (!t || !t.matches || !t.matches('.lnav select')) return;
    const box = t.closest('.lnav'), L = LISTS[box.dataset.lnav], g = box._g && box._g[+t.value];
    t.value = '';
    if (L && g) jump(L, g[1], g[2]);
  });
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('.lnav-top'); if (!b) return;
    const k = b.closest('.lnav-end').dataset.lnavTop, top = document.querySelector('.lnav[data-lnav="' + k + '"]');
    const sel = top && top.querySelector('select'), anchor = top && top.firstChild ? top : document.getElementById('pgH1');
    const y = anchor ? anchor.getBoundingClientRect().top + window.scrollY - (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--head-h'), 10) || 60) - 16 : 0;
    try { window.scrollTo({ top: Math.max(0, y), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch (er) { window.scrollTo(0, Math.max(0, y)); }
    try { (sel || anchor).focus({ preventScroll: true }); } catch (er) {}
  });
  new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(fill); }).observe(document.body, { childList: true, subtree: true });
  fill();
}
