/* ---------- 功能介紹（page=whatsnew）與更新紀錄（page=updates） ----------
   以前兩樣放在同一頁：上面四十幾張功能卡、下面三百則更新紀錄，想找的功能很難滑到。現在拆成兩頁（同在「我的 › 說明與社群」）：
   · 功能介紹：data/changelog.js 的功能卡依 cat 分成八類。上方分類籤（手機可橫滑、黏在頁首下面）點了跳到那一類，
     捲動時自動點亮目前那一類；搜尋框即時篩選；每類可收合；整張卡片點了直接前往（to）。
   · 更新紀錄：data/syslog.js 依月份分組，可搜尋、可依功能區（p 欄位那一頁所屬的空間）篩選，有 p 的可以直接前往；
     先顯示最近 30 則，「看更多」再多 30 則。
   做法同 js/recap.js：App 進這兩頁時 loadWn() 動態載入、Object.assign 到實例上（方法裡的 this 就是 App），
   renderVals 只留一行 this.wnVals(s)；主程式（app.min.js）不帶這些。
   搜尋用 js/songsearch.js 的 norm（大小寫、全半形、平片假名、空白標點都不分），再把兩邊轉成簡體比（data/t2s-chars.js，
   第一次真的有人打字才載），繁體簡體互通。 */
import { norm } from '/js/songsearch.js?v=8da2a9dc4f';

// [cat id, 分類名, 一句話]；順序就是分類籤與分組的順序（data/changelog.js 的 cat 照這張）
const CATS = [
  ['event', '活動', '活動總覽、時程與卡池、World Link 與車隊'],
  ['rank', '排名', '即時排名、榜線分析與歷代資料'],
  ['db', '圖鑑', '卡片、角色與服裝、劇情與豆森'],
  ['song', '歌曲', '曲庫、播放器與電台'],
  ['karaoke', '練歌房', '跟著唱、唱歌評分與對唱分部'],
  ['tool', '工具', '計算、規劃、製作與小遊戲'],
  ['me', '我的', '帳號分析、收集與推角'],
  ['help', '說明', '教學、助手、回報與更新紀錄'],
];
const CAT_N = Object.fromEntries(CATS.map(c => [c[0], c[1]]));
// 特別動作的卡片：徽章借用相關家族的名稱
const XF = { x_radio: 'songs', x_oshi: 'profile', x_pet: 'settings', x_report: 'tut' };
const NEW_DAYS = 30, STEP = 30;
const dayMs = d => { const m = /^(\d{4})\/(\d\d)\/(\d\d)$/.exec(d || ''); return m ? new Date(+m[1], m[2] - 1, +m[3]).getTime() : 0; };
const plain = t => String(t || '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const dot = t => /[。！？]$/.test(t) ? t : t + '。';
// 帶數字的句子寫成整句再填數字（js/i18n.js 會把數字換回 {n} 查翻譯；拆成好幾段字串連接，翻譯工具會收到一堆半句）
const fmt = (t, ...a) => t.replace(/\{(\d)\}/g, (m, i) => a[i]);

/* 繁→簡（逐字）：兩邊都轉成簡體再比 */
let TS = null, tsP = null;
const s2 = x => { if (!TS || !/[㐀-鿿]/.test(x)) return x; let o = ''; for (const c of x) o += TS.get(c) || c; return o; };
const key = x => s2(norm(x));

/* 分類籤：捲動時點亮目前那一類（只動 DOM 屬性，不重畫）；手機的「目前：○○」收合條由 js/tabbar.js 跟著更新 */
let spyOn = false, spyQ = 0;
const headH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 58;
const barH = () => { const b = document.querySelector('.wn-bar'); return b ? b.getBoundingClientRect().height : 0; };
function mark(id) {
  const box = document.querySelector('.wn-cats'); if (!box) return;
  box.querySelectorAll('.wn-cat').forEach(b => { const y = b.dataset.c === id; if (b.getAttribute('aria-current') !== String(y)) b.setAttribute('aria-current', String(y)); });
}
function spy() {
  spyQ = 0;
  const secs = document.querySelectorAll('.wn-sec'); if (!secs.length) return;
  const top = headH() + barH() + 24;
  let cur = secs[0].dataset.c;
  secs.forEach(s => { if (s.getBoundingClientRect().top <= top) cur = s.dataset.c; });
  // 捲到底：最後一類可能永遠到不了頂端，直接點亮最後一類
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = secs[secs.length - 1].dataset.c;
  mark(cur);
}

export function wnMembers() {
  const A = this;
  const loadTS = () => {
    if (TS || tsP) return;
    tsP = import(window.scData('t2s-chars.js')).then(m => { const S = [...m.S]; TS = new Map([...m.T].map((c, i) => [c, S[i]])); A._wnK = A._upK = null; A.setState({ wnTs: 1 }); }, () => {});
  };
  if (!spyOn) { spyOn = true; addEventListener('scroll', () => { if (!spyQ) spyQ = requestAnimationFrame(spy); }, { passive: true }); }
  const jump = id => {
    const el = document.getElementById('wn-' + id); if (!el) return;
    const y = el.getBoundingClientRect().top + scrollY - headH() - barH() - 8;
    try { scrollTo({ top: Math.max(0, y), behavior: A._smooth ? A._smooth() : 'smooth' }); } catch (e) { scrollTo(0, Math.max(0, y)); }
    mark(id);
  };
  // 隱藏的觸發鈕：推角專屬頁、回報問題由 js/gx.js／js/report.js 在 document 上委派 data-oshi／data-report 的點擊
  const fire = attr => { const b = document.createElement('button'); b.type = 'button'; b.hidden = true; b.setAttribute(attr, 'wn'); document.body.appendChild(b); try { b.click(); } finally { b.remove(); } };
  const H = {
    onWnCat: e => {
      const id = e.currentTarget.dataset.c;
      if ((A.state.wnFold || {})[id]) A.setState(st => ({ wnFold: Object.assign({}, st.wnFold, { [id]: false }) }), () => requestAnimationFrame(() => jump(id)));
      else jump(id);
    },
    onWnFold: e => { const id = e.currentTarget.dataset.c; A.setState(st => ({ wnFold: Object.assign({}, st.wnFold, { [id]: !(st.wnFold || {})[id] }) })); },
    onWnGo: e => {
      const p = e.currentTarget.dataset.p;
      if (p === 'x_oshi') return fire('data-oshi');
      if (p === 'x_report') return fire('data-report');
      if (p === 'x_pet') {   // 快速開關：寬螢幕在頁首右上，手機在「更多」選單裡
        const b = document.querySelector('.hd-sw .hsw-b');
        if (b && b.offsetParent) { b.click(); try { b.scrollIntoView({ block: 'nearest' }); } catch (er) {} } else A.setState({ sheet: true });
        return;
      }
      if (p === 'x_radio') {   // 播放器全螢幕的「曲庫」面板，最上面就是 SEKAI 電台；播放器被關掉時退回歌曲清單
        try { dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: 'lib' } })); } catch (er) {}
        setTimeout(() => { if (!document.querySelector('.amp-full')) A.go('songs'); }, 400);
        return;
      }
      if (p) A.go(p);
    },
    onUpArea: e => A.setState({ upA: e.currentTarget.dataset.v || '', upN: STEP }),
    onUpMore: () => A.setState(st => ({ upN: Math.max(STEP, +st.upN || STEP) + STEP })),
  };

  /* syslog 的 p → 實際要去的頁：p:'whatsnew' 的那幾則講的是更新紀錄；x_chart 這種舊寫法退回同名頁 */
  const target = p => {
    if (!p) return '';
    if (p === 'whatsnew') return 'updates';
    if (A.PAGES[p] || (A.EXTRA_FAM || {})[p]) return p;
    const q = p.replace(/^x_/, ''); return A.PAGES[q] ? q : '';
  };
  const SPACE = () => A.NAV_SECTIONS.map(x => x[0]);   // ['今天','活動','圖鑑','工具','我的']
  const spaceOf = t => {
    if (!t) return -1;
    const hub = Object.keys(A.SPACE_HUB).find(k => A.SPACE_HUB[k] === t); if (hub) return A.SPACE_SLUG.indexOf(hub);
    if (t === 'hubCom') return 4;
    const fid = A.famOf(t) || (A.EXTRA_FAM || {})[t];
    return A.NAV_SECTIONS.findIndex(([, fams]) => fams.some(f => f[0] === fid));
  };
  const pageName = t => (A.PAGES[t] || [])[0] || ((A.EXTRA_LINKS || []).find(x => x[0] === t) || [])[1] || '';

  return {
    ...H,
    wnVals(s) {
      if (s.page === 'whatsnew') return this.wnFeat(s);
      if (s.page === 'updates') return this.wnLog(s);
      return {};
    },
    /* 功能介紹 */
    wnFeat(s) {
      const CL = this.CHANGELOG || [];
      const q = String(s.wnQ || '').trim();
      const base = { wnReady: CL.length > 0, wnLoading: !CL.length, wnQ: s.wnQ || '', onWnCat: H.onWnCat, onWnFold: H.onWnFold, onWnGo: H.onWnGo };
      if (!CL.length) return base;
      if (q) loadTS();
      if (!this._wnK || this._wnK.n !== CL || this._wnK.ts !== !!TS)
        this._wnK = { n: CL, ts: !!TS, k: CL.map(c => key([c.title, c.desc, c.cta, CAT_N[c.cat], this.famLabel(XF[c.to] || c.to), pageName(c.to)].join(' '))) };
      const qk = q ? key(q) : '', K = this._wnK.k, fold = s.wnFold || {}, now = Date.now();
      let hits = 0;
      const groups = CATS.map(([id, label, desc]) => {
        const items = [];
        CL.forEach((c, i) => {
          if ((CAT_N[c.cat] ? c.cat : 'help') !== id || (qk && !K[i].includes(qk))) return;
          const d = dayMs(c.d);
          items.push({ k: id + i, title: c.title, desc: dot(c.desc || ''), to: c.to, cta: c.cta || '前往',
            fam: this.famLabel(XF[c.to] || c.to) || label, isNew: !!d && now - d < NEW_DAYS * 864e5 });
        });
        hits += items.length;
        const open = qk ? true : !fold[id];
        return { id, label, desc, n: String(items.length), has: items.length > 0, open, items: open ? items : [],
          foldLabel: (open ? '收合' : '展開') + label };
      });
      return Object.assign(base, {
        wnCats: groups.map(g => ({ id: g.id, label: g.label, n: g.n, off: g.has ? 'false' : 'true' })),
        wnGroups: groups.filter(g => g.has),
        wnNone: !!qk && !hits,   // 第一次畫好（或搜尋改變分組）後點亮目前那一類
        _wnSpy: spyQ || (spyQ = requestAnimationFrame(spy)),
        wnMeta: qk ? fmt('找到 {0} 項，共 {1} 項功能', hits, CL.length) : fmt('共 {0} 項功能 · 點卡片直接前往', CL.length),
      });
    },
    /* 更新紀錄 */
    wnLog(s) {
      const L = this.SYSLOG || [];
      const base = { upReady: L.length > 0, wnLoading: !L.length, upQ: s.upQ || '', onUpArea: H.onUpArea, onUpMore: H.onUpMore };
      if (!L.length) return base;
      const q = String(s.upQ || '').trim(); if (q) loadTS();
      const SP = SPACE();
      if (!this._upK || this._upK.n !== L || this._upK.ts !== !!TS)
        this._upK = { n: L, ts: !!TS, m: L.map(u => {
          const to = target(u.p), gi = spaceOf(to), pn = pageName(to), txt = plain(u.s);
          return { to, pn, a: gi >= 0 ? String(gi) : 'x', s: txt, k: key([u.t, txt, pn, gi >= 0 ? SP[gi] : '全站'].join(' ')) };
        }) };
      const M = this._upK.m, qk = q ? key(q) : '', area = s.upA || '';
      const byQ = L.map((u, i) => i).filter(i => !qk || M[i].k.includes(qk));
      const cnt = {}; byQ.forEach(i => { cnt[M[i].a] = (cnt[M[i].a] || 0) + 1; });
      // 功能區：活動、圖鑑、工具、我的、今天，沒有 p 的歸「全站」；筆數照目前的搜尋算，0 筆的不列（選中的除外）
      const areas = [{ v: '', label: '全部', n: String(byQ.length), on: !area }]
        .concat([1, 2, 3, 4, 0].map(gi => ({ v: String(gi), label: SP[gi], n: String(cnt[gi] || 0), on: area === String(gi) })))
        .concat([{ v: 'x', label: '全站', n: String(cnt.x || 0), on: area === 'x' }])
        .filter(a => !a.v || a.on || +a.n > 0);
      const rows = area ? byQ.filter(i => M[i].a === area) : byQ;
      const lim = Math.max(STEP, +s.upN || STEP), vis = rows.slice(0, lim);
      const months = []; let cur = null, prevD = '';
      vis.forEach(i => {
        const u = L[i], m = M[i], ym = u.d.slice(0, 7);
        if (!cur || cur.ym !== ym) { cur = { ym, label: fmt('{0} 年 {1} 月', ym.slice(0, 4), +ym.slice(5, 7)), n: '', items: [] }; months.push(cur); prevD = ''; }
        cur.items.push({ k: i, day: u.d.slice(5), same: u.d === prevD ? 'true' : 'false', t: u.t, s: m.s, to: m.to, pn: m.pn, go: !!m.to });
        prevD = u.d;
      });
      // 每個月的總筆數（不只目前顯示的），標在月份標題
      const mTot = {}; rows.forEach(i => { const ym = L[i].d.slice(0, 7); mTot[ym] = (mTot[ym] || 0) + 1; });
      months.forEach(mm => { mm.n = fmt('{0} 則', mTot[mm.ym]); });
      return Object.assign(base, {
        upAreas: areas, upMonths: months,
        upSum: fmt('顯示 {0} / {1} 則', vis.length, rows.length),
        upMoreOn: rows.length > vis.length, upMore: fmt('看更多（還有 {0} 則）', rows.length - vis.length), upNone: !rows.length,
      });
    },
  };
}
