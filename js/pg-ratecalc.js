/* ---------- 頁面模組：單曲評分計算（B30 產生器頁 page=b30 的第二個分頁） ----------
   選一張譜（或自己填定數與總音符數），輸入 PERFECT／GREAT／GOOD／BAD／MISS，算準確率、修正值與這次遊玩的評分（定數＋修正值）。
   準確率：PERFECT 1、GREAT 2/3、GOOD 1/3、BAD／MISS 0（以總音符數 N 為分母）。
   修正值依準確率分三段線性：99% 以上每 1% 加 2（99% 時 +2，全 PERFECT 時 +4）；97%～99% 每 1% 加 1（97% 時 0）；97% 以下每 1% 減 2/3。
   這套算法是英語圈社群（39s Chart Constants 那一群）在用的，數值參考 SYSbuga 的說明；程式是本站自己寫的。
   定數用站上現成的 data/b30-consts.js（難易度表，AP 基準；EXPERT 有 39s 表的值就用，沒有就以等級 .0 計），總音符數用 data/songs-index.js。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgRatecalcMembers() {
  const KEY = 'sekai-ratecalc';
  const PLUS = [0, 0.05, 0.09999999];   // 難易度表的「+」「++」：跟 B30 產生器同一套換算
  const DN = { master: ['MASTER', '#8a50d6'], append: ['APPEND', '#f0619e'], expert: ['EXPERT', '#e0576a'] };
  const JK = [['p', 'PERFECT'], ['g', 'GREAT'], ['gd', 'GOOD'], ['b', 'BAD'], ['m', 'MISS']];
  /* 段位（看修正值）：門檻照社群的分法，名稱是本站自己取的 */
  const TIERS = [[-4, '再練練'], [-2, '起步'], [0, '及格邊緣'], [1, '達標'], [2, '穩定'], [3, '熟練'], [3.5, '精湛'], [4, '頂尖'], [Infinity, 'ALL PERFECT']];
  const fm = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
  const ceil1 = v => (Math.ceil(v * 10 - 1e-6) / 10).toFixed(1);   // 定數一律無條件進位到小數一位
  const sgn = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
  const norm = s => { let x = String(s || ''); try { x = x.normalize('NFKC'); } catch (e) {} return x.toLowerCase().replace(/[\s　・!！?？'"“”‘’()（）「」『』\-ー～~.,、。]/g, ''); };
  const intOf = v => { const t = String(v == null ? '' : v).trim(); if (!t) return 0; const n = Number(t); return isFinite(n) && n >= 0 && Math.floor(n) === n ? n : NaN; };
  /* 純函式：判定數 → 準確率、修正值（N＝總音符數） */
  const score = (n, j) => {
    if (!(n > 0)) return null;
    const lost = j.g + 2 * j.gd + 3 * j.b + 3 * j.m, acc = (3 * n - lost) / (3 * n);
    if (!(acc <= 1) || acc < 0) return null;
    const mod = acc >= 0.99 ? (acc - 0.99) * 200 + 2 : acc >= 0.97 ? (acc - 0.97) * 100 : (acc - 0.97) * 200 / 3;
    return { acc, mod };
  };
  return {
    rcScore: score,
    rcInit() {
      if (this.state.rc) return;
      let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
      o = o && typeof o === 'object' ? o : {};
      this.state.rc = { k: typeof o.k === 'string' ? o.k : '', q: '', c: o.c != null ? String(o.c) : '', n: o.n != null ? String(o.n) : '', auto: o.auto !== false,
        j: { p: '', g: '', gd: '', b: '', m: '' } };
    },
    rcSet(patch) {
      const rc = Object.assign({}, this.state.rc, patch);
      this.setState({ rc });
      try { localStorage.setItem(KEY, JSON.stringify({ k: rc.k, c: rc.c, n: rc.n, auto: rc.auto })); } catch (e) {}
    },
    /* 定數表（window 全域腳本，用文字解析，不汙染全域）＋曲庫（總音符數） */
    rcLoad() {
      if (this._rcP) return this._rcP;
      this._rcP = Promise.all([
        this.fetchT(scData('b30-consts.js'), {}, 20000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }),
        import(scData('songs-index.js')),
      ]).then(([txt, S]) => {
        const m = /B30_CONSTS\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(txt.trim()), o = m ? JSON.parse(m[1]) : null;
        if (!o || !Array.isArray(o.charts)) throw new Error('format');
        const nt = {};
        (S.SONGS || []).forEach(x => { if (x && x.nt) nt[x.id] = x.jpn ? Object.assign({ append: x.jpn }, x.nt) : x.nt; });   // jpn：台服還沒有 APPEND 的歌用日服音符數
        const rows = o.charts.filter(c => c && DN[c.d]).map(c => {
          const xs = c.d === 'expert' && c.x != null, v = xs ? c.x : c.c + PLUS[c.p || 0];
          return { k: c.d[0] + c.id, id: c.id, d: c.d, t: c.t || '', tc: c.tc || '', jkt: c.jkt || '', v,
            ct: xs ? ceil1(c.x) : this.apLab(c, o.marks), lvOnly: c.d === 'expert' && !xs, est: !!c.e, n: (nt[c.id] || {})[c.d] || 0,
            s: norm(c.t) + '|' + norm(c.tc) };
        });
        this._rc = { rows, by: new Map(rows.map(r => [r.k, r])), src: o.source || '', xsrc: o.xsource || '', url: /^https:\/\/docs\.google\.com\//.test(o.url || '') ? o.url : '', au: o.author || '腐食' };
        this.setState({ rcErr: '', rcV: (this.state.rcV || 0) + 1 });
      }).catch(e => { this._rcP = null; this.setState({ rcErr: '定數資料載入失敗（' + ((e && e.message) || '原因不明') + '），點此重試' }); });
      return this._rcP;
    },
    rcPick(k) {
      const r = this._rc && this._rc.by.get(k); if (!r) return;
      this.rcSet({ k, q: '', c: String(+r.v.toFixed(2)), n: r.n ? String(r.n) : '' });
    },
    rcView(s) {
      if (!s.rc) this.rcInit();
      const rc = s.rc || this.state.rc, D = this._rc;
      if (!D) { this.rcLoad(); return { rcLoading: !s.rcErr, rcErr: s.rcErr || '', rcReady: false }; }
      const sel = rc.k ? D.by.get(rc.k) : null;
      /* 搜尋：曲名（日文原名或中文譯名）或曲目編號；同分時定數高的在前 */
      const q = norm(rc.q), hits = [];
      if (q) {
        const num = /^\d+$/.test(q) ? +q : 0;
        for (const r of D.rows) { if ((num && r.id === num) || r.s.indexOf(q) >= 0) hits.push(r); if (hits.length >= 40) break; }
        hits.sort((a, b) => b.v - a.v);
      }
      const card = r => ({ k: r.k, n: r.tc || r.t, sub: r.tc && r.tc !== r.t ? r.t : '', dn: DN[r.d][0], dc: DN[r.d][1], ct: r.ct,
        tag: r.lvOnly ? '＝等級' : r.est ? '推估' : '', jkt: r.jkt ? this.ASSET + '/music/jacket/' + r.jkt + '/' + r.jkt + '.webp' : '' });
      /* 判定數 */
      const j = {}; let bad = '';
      JK.forEach(([k]) => { j[k] = intOf(rc.j[k]); if (isNaN(j[k])) bad = '判定數要填 0 以上的整數。'; });
      const cv = Number(String(rc.c).trim()), nIn = intOf(rc.n);
      let n = 0;
      if (!bad) {
        if (rc.auto) { n = nIn; if (!(n > 0)) bad = '先選一張譜，或填總音符數。'; else { j.p = n - j.g - j.gd - j.b - j.m; if (j.p < 0) bad = 'GREAT 以下的判定加起來超過總音符數了。'; } }
        else { n = j.p + j.g + j.gd + j.b + j.m; if (!(n > 0)) bad = '填入五種判定的數量。'; }
      }
      const res = bad ? null : score(n, j);
      const hasC = String(rc.c).trim() !== '' && isFinite(cv) && cv > 0 && cv < 60;
      let out = null;
      if (res) {
        const ti = TIERS.findIndex(t => res.mod < t[0] - 1e-9);
        const ap = j.g + j.gd + j.b + j.m === 0;
        const idx = ap ? TIERS.length - 1 : Math.min(ti, TIERS.length - 2);
        out = { acc: (res.acc * 100).toFixed(4) + '%', mod: sgn(res.mod), rate: hasC ? (cv + res.mod).toFixed(2) : '—', tier: TIERS[idx][1], ti: idx,
          mis: !rc.auto && nIn > 0 && nIn !== n ? fm('五種判定加起來是 {0}，跟總音符數 {1} 不同；準確率以判定總和計算。', n, nIn) : '',
          noC: hasC ? '' : '填入定數（或選一張譜）才算得出評分。' };
      }
      const lo = [-Infinity].concat(TIERS.map(t => t[0]));
      const tiers = TIERS.map((t, i) => ({ n: t[1], on: !!out && out.ti === i,
        r: i === TIERS.length - 1 ? '= +4.00' : i === 0 ? '< ' + sgn(t[0]) : sgn(lo[i]) + ' ～ ' + sgn(t[0]) }));
      return {
        rcLoading: false, rcErr: '', rcReady: true,
        rcQ: rc.q, rcHits: hits.slice(0, 8).map(card), rcHasHits: hits.length > 0, rcNoHit: !!q && !hits.length,
        rcSel: sel ? card(sel) : null, rcHasSel: !!sel,
        rcC: rc.c, rcN: rc.n, rcAuto: !!rc.auto,
        rcJ: JK.map(([k, l]) => ({ k, l, v: k === 'p' && rc.auto ? (res ? String(j.p) : '') : rc.j[k], ro: k === 'p' && rc.auto })),
        rcBad: bad && (rc.j.g + rc.j.gd + rc.j.b + rc.j.m + rc.j.p + rc.n) !== '' ? bad : '',
        rcOut: out, rcHasOut: !!out, rcTiers: tiers,
        rcSrcA: D.src || 'EMERALD', rcSrcUrl: D.url || '', rcSrcBy: D.au || '', rcSrcB: D.xsrc || '39s Chart Constants',
      };
    },
    pgRatecalcVals(s) {
      const tab = s.page === 'b30' && s.rcTab === 'rate' ? 'rate' : 'b30';
      const base = {
        rcTabs: [['b30', 'B30 產生器'], ['rate', '單曲評分計算']].map(([v, n]) => ({ v, n, on: tab === v })), rcOn: true,
        rcIsRate: tab === 'rate', rcB30Disp: tab === 'rate' ? 'none' : 'block',
        onRcTab: e => this.setState({ rcTab: e.currentTarget.dataset.v }),
        onRcQ: e => this.rcSet({ q: e.currentTarget.value }),
        onRcPick: e => this.rcPick(e.currentTarget.dataset.k),
        onRcClear: () => this.rcSet({ k: '', c: '', n: '' }),
        onRcField: e => this.rcSet({ [e.currentTarget.dataset.k]: e.currentTarget.value }),
        onRcJ: e => { const k = e.currentTarget.dataset.k; if (k === 'p' && this.state.rc.auto) return; this.rcSet({ j: Object.assign({}, this.state.rc.j, { [k]: e.currentTarget.value }) }); },
        onRcAuto: () => this.rcSet({ auto: !this.state.rc.auto }),
        onRcReset: () => this.rcSet({ j: { p: '', g: '', gd: '', b: '', m: '' } }),
        onRcRetry: () => { this._rcP = null; this.setState({ rcErr: '' }); this.rcLoad(); },
      };
      return tab === 'rate' ? Object.assign(base, this.rcView(s)) : base;
    },
  };
}
