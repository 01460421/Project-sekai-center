/* ---------- 後台「流量與錯誤」分頁：匿名使用統計（/admin/tele）與錯誤週報（/tele/weekly）的整理 ----------
   做法同 recap.js：匯出一個回傳成員物件的函式，App 切到這個分頁時 loadAdmTele() 動態載入後 Object.assign 到實例上，
   方法裡的 this 就是 App。只有管理員會用到，所以不放在主程式（app.min.js）裡。
   模板在 templates/admin-page.html 的 dashIsTele 那一段。 */
const KIND = { err: 'JS', dat: '資料' };
/* 整句帶 {0}、{1} 的格式字串：翻譯詞典（tools/i18n）一句一條，不會被字串串接拆成一堆片段 */
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i]);
const CHG = { new: ['新出現', 'var(--bad)'], up: ['上升', 'var(--bad)'], down: ['下降', 'var(--ok)'], flat: ['持平', 'var(--text-3)'] };
export function admTeleMembers() {
  return {
    teleVals(T, W) {
      const f = v => String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      // 後端回不完整（例如 {}）時不能直接讀 T.today.views，否則整站崩潰；連 today／totals 都沒有就當沒資料
      const errw = this.errwVals(W);
      if (!T || (!T.today && !T.totals && !Array.isArray(T.daily))) return Object.assign({ teleNone: true, teleCards: [], teleDays: [], telePages: [], teleDims: [], teleErrors: [], unRows: [] }, errw);
      const td = T.today || {}, tt = T.totals || {};
      const d = T.daily || [], max = Math.max(1, ...d.map(x => x.views));
      const days = d.map(x => ({ d: String(x.day || '').slice(5), w: Math.max(2, Math.round(x.views / max * 100)) + '%', tip: x.day + '　' + f(x.views) + ' 次 · ' + f(x.uniq) + ' 人 · 錯誤 ' + (x.errs + x.dats) }));
      const last7 = d.slice(-7).reduce((a, x) => a + x.views, 0);
      const tot = Math.max(1, (T.totals || {}).views || 0);
      const cards = [
        { k: '今天', v: f(td.views), sub: f(td.uniq) + ' 位訪客 · 錯誤 ' + f((td.errs || 0) + (td.dats || 0)) },
        { k: '近 7 天', v: f(last7), sub: '頁面次數' },
        { k: '近 ' + (T.days || d.length) + ' 天', v: f(tt.views), sub: f(tt.uniq) + ' 人次（每日不重複）' },
        { k: 'JS 錯誤／資料失敗', v: f(tt.errs) + ' / ' + f(tt.dats), sub: '近 ' + (T.days || d.length) + ' 天' },
      ];
      const dim = (list, name, label) => { const m = Math.max(1, ...(list || []).map(x => x.n)); return { name, rows: (list || []).map(x => ({ v: label ? (label[x.v] || x.v) : x.v, n: f(x.n), u: f(x.u), w: Math.round(x.n / m * 100) + '%' })) }; };
      const dims = [dim(T.devices, '裝置', { m: '手機', d: '桌機' }), dim(T.srv, '伺服器', { tw: '台服', jp: '日服' }), dim(T.langs, '介面語言'), dim(T.refs, '來源網站'), dim(T.clicks, '宣傳點擊', { 'park-discord': '普羅公園：加入 Discord', 'park-close': '普羅公園：按叉關閉' })];
      const pmax = Math.max(1, ...(T.pages || []).map(x => x.n));
      const pages = (T.pages || []).map(x => ({ v: (this.PAGES[x.v] || [x.v])[0], id: x.v, n: f(x.n), u: f(x.u), pct: (x.n / tot * 100).toFixed(1) + '%', w: Math.round(x.n / pmax * 100) + '%' }));
      const now = Date.now();
      const errors = (T.errors || []).map(e => ({ kind: e.k === 'dat' ? '資料' : 'JS', msg: e.msg, page: e.page || '—', ver: e.ver || '—', ua: (e.ua || []).join('、'), n: f(e.n), last: this.ago ? this.ago(e.last * 1000) : Math.round((now - e.last * 1000) / 60000) + ' 分鐘前' }));
      // 版本篩選：出過錯的版本（新的在前）；再按一次同一版＝看全部
      const cur = T.ver || '', md = s => { const x = new Date(s * 1000); return (x.getMonth() + 1) + '/' + x.getDate(); };
      const vers = [{ v: '', label: '全部版本', on: !cur }].concat((T.vers || []).map(x => ({ v: x.v, label: x.v + '（' + f(x.n) + '，' + md(x.first) + '～' + md(x.last) + '）', on: x.v === cur })));
      return Object.assign({ teleNone: false, teleCards: cards, teleDays: days, telePages: pages, teleDims: dims, teleErrors: errors, teleNoErr: !errors.length,
        teleVers: vers, teleHasVers: vers.length > 1, teleVerNote: cur ? F('只看版本 {0} 的錯誤', cur) : '' }, errw, this.wvVals ? this.wvVals(T.vitals, 'teleWv') : {}, this.unusedVals(T));
    },
    /* 哪些功能沒人用：網站的頁面清單（this.PAGES）對照近 N 天每一頁的次數（/admin/tele 的 usage，不設筆數上限）。
       0 次＝沒人用；佔全部頁面次數不到 0.2%、或不到 5 人次＝很少用。帳號、通知、後台、設定這類不是「功能」的頁不列；
       統計只收小寫的頁面 id，名稱有大寫的頁收不到，也不列（免得一律顯示 0 次）。 */
    unusedVals(T) {
      const f = v => String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (!T || !Array.isArray(T.usage)) return { unRows: [], unNone: false, unSum: '這一版的 Worker 還沒有提供每頁統計。' };
      const SKIP = new Set(['home', 'account', 'notices', 'admin', 'settings', 'status']);
      const by = {}; T.usage.forEach(x => { by[x.v] = x; });
      const tot = Math.max(1, T.usage.reduce((a, x) => a + x.n, 0));
      const ids = Object.keys(this.PAGES || {}).filter(id => /^[a-z][a-z0-9_]{0,23}$/.test(id) && !SKIP.has(id));
      const rows = ids.map(id => { const u = by[id] || { n: 0, u: 0, last: 0 }; return { id, v: (this.PAGES[id] || [id])[0], n: u.n, u: u.u, last: u.last }; })
        .filter(r => r.n === 0 || r.n / tot < 0.002 || r.u < 5)
        .sort((a, b) => a.n - b.n || a.u - b.u || a.id.localeCompare(b.id));
      const zero = rows.filter(r => r.n === 0).length;
      return {
        unNone: !rows.length,
        unSum: F('網站共 {0} 個功能頁：{1} 頁這段期間沒有人打開，另外 {2} 頁很少用（佔全部頁面次數不到 0.2%，或不到 5 人次）。', ids.length, zero, rows.length - zero),
        unRows: rows.map(r => ({ id: r.id, v: r.v, n: f(r.n), u: f(r.u), tag: r.n === 0 ? '沒人用' : '很少用',
          bg: r.n === 0 ? 'color-mix(in oklab,var(--bad) 16%,var(--card))' : 'var(--card-2)', fg: r.n === 0 ? 'var(--bad)' : 'var(--text-2)',
          last: r.last ? F('最後 {0}', this.ago ? this.ago(r.last * 1000) : new Date(r.last * 1000).toLocaleDateString()) : '—' })),
      };
    },
    /* 錯誤週報（worker/src/teleweekly.js 的 GET /tele/weekly）：W 是 undefined＝載入中，{ error } ＝讀不到 */
    errwVals(W) {
      const f = v => String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      if (!W) return { errwLoad: true, errwRows: [], errwGone: [] };
      if (W.error || !W.ok) return { errwErrMsg: F('讀不到錯誤週報（/tele/weekly）：{0}', String(W.error || '格式不對')), errwRows: [], errwGone: [] };
      const t = W.totals || {}, d = W.days || 7;
      const pct = (a, b) => (b ? ((a - b) / b * 100 >= 0 ? '+' : '') + Math.round((a - b) / b * 100) + '%' : '—');
      const md = s => { const x = new Date((s || 0) * 1000); return s ? (x.getMonth() + 1) + '/' + x.getDate() + ' ' + String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0') : '—'; };
      const rows = (W.groups || []).map((g, i) => {
        const c = CHG[g.change] || CHG.flat, dv = g.dev || {};
        return {
          i: i + 1, kind: KIND[g.kind] || g.kind, sig: g.sig, id: g.id, n: f(g.n), prev: f(g.prev),
          chg: g.change === 'new' ? c[0] : (g.delta > 0 ? '+' : '') + f(g.delta) + ' ' + c[0], chgColor: c[1],
          users: f(g.users), dev: F('手機 {0} · 桌機 {1}', f(dv.m), f(dv.d)),
          ua: (g.ua || []).slice(0, 3).map(x => ({ v: x.v, p: Math.round(x.n / Math.max(1, g.n) * 100) + '%' })),
          pages: (g.pages || []).slice(0, 3).map(x => ({ v: (this.PAGES && this.PAGES[x.v] || [x.v])[0], n: f(x.n) })),
          first: md(g.firstSeen) + ' ～', last: md(g.last), samples: (g.samples || []).map(s => ({ s })),
        };
      });
      return {
        errwOk: true, errwRows: rows, errwNone: !rows.length,
        errwTitle: F('近 {0} 天，跟前 {1} 天比', d, d),
        errwSum: F('錯誤 {0} 次（上期 {1}，{2}） · 每千次頁面 {3}（上期 {4}） · 受影響 {5} 人次 · {6} 種問題',
          f(t.n), f(t.prev), pct(t.n, t.prev), t.rate == null ? '—' : t.rate, t.ratePrev == null ? '—' : t.ratePrev, f(t.users), f(t.sigs)),
        errwGone: (W.gone || []).map(x => ({ sig: x.sig, n: f(x.prev) })), errwHasGone: !!(W.gone || []).length,
        errwTrunc: !!W.truncated,
      };
    },
  };
}
