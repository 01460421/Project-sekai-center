/* 兌換所總覽（/exchanges）的程式：js/app.js 的 loadExchanges() 跟 data/exchanges.js 一起延後載入，
   用 exMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/costumes.js），不佔首屏。 */
export function exMembers() {
  const CAT = { master_piece: '心願碎片', master_piece_sp: '心願碎片（特殊）', master_crystal: '心願純結晶', card_ticket: '成員兌換券', vocal_card_ticket: '主唱卡兌換券',
    gacha_seal: '招募貼紙', common_ticket: '通用兌換券', consume_material: '道具兌換', mysekai_material_game_character: '七彩記憶', home_exchange: '活動／期間兌換所' };
  const FIXED = { coin: '金幣', jewel: '水晶', paid_jewel: '付費水晶', virtual_coin: '虛擬硬幣', avatar_coordinate: '虛擬人偶服裝' };
  const KIND = { material: '素材', mysekai_material: 'MySekai 素材', practice_ticket: '練習譜', skill_practice_ticket: '技能練習譜', gacha_ticket: '招募券', boost_item: 'LIVE BONUS 飲料',
    mysekai_tool: 'MySekai 工具', mysekai_blueprint: '家具藍圖', mysekai_item: 'MySekai 道具', mysekai_fixture: 'MySekai 家具', costume_3d: '服裝', card: '卡片' };
  return {
    EX_CAT: CAT,
    /* 一筆 [類型, id, 數量] 的顯示名稱 */
    exName(x) {
      const [t, id, q] = x, N = (this.state.exch && this.state.exch.names) || {};
      let n = '';
      if (t === 'card') {
        const c = (this.state.rateCards || []).find(r => r[0] === id);
        n = c ? '[' + (this.charShort(c[1]) || '') + '] ' + c[7] : ((N.card || {})[id] ? (N.card || {})[id] : '卡片 #' + id);
      } else if (t === 'character_rank_exp') n = (this.charShort(id) || '') + ' 角色等級經驗值';
      else if (t === 'costume_3d' && !id) return '服裝 共 ' + this.n(q) + ' 件';   // 整包服裝只存件數
      else if (t === 'mysekai_blueprint' && !(N[t] || {})[id] && (N.mysekai_blueprint_jp || {})[id]) n = N.mysekai_blueprint_jp[id] + '（日服名）';
      else if (FIXED[t]) n = FIXED[t];
      else n = (N[t] || {})[id] || ((KIND[t] || t) + ' #' + id);
      return n + (q > 1 || (q && t !== 'card' && t !== 'costume_3d') ? ' ×' + this.n(q) : '');
    },
    /* 價格文字：同一組用「＋」全部付；價格第 4 欄（組序）不同＝任選一組付，用「或」；超過 3 組時縮成「第一組，或其他任一種」 */
    exPrice(costs) {
      const nm = x => this.exName(x).replace(/\s+/g, ' '), g = [];
      (costs || []).forEach(c => { const k = (c[3] || 1) - 1; (g[k] = g[k] || []).push(c); });
      const G = g.filter(Boolean), one = l => l.map(nm).join('＋');
      if (G.length <= 3) return G.map(one).join(' 或 ');
      const rest = G.slice(1), q0 = rest[0][0][2], base = rest.map(l => this.exName([l[0][0], l[0][1], 0]));
      const mem = base.every(n => /記憶$/.test(n)), same = rest.every(l => l.length === 1 && l[0][2] === q0);
      return this.fmt(mem ? '{0}，或其他記憶任一種' : '{0}，或其他任一種', one(G[0])) + (same ? ' ×' + this.n(q0) : '');
    },
    /* 素材在兌換所的兩種角色：give＝當獎勵換得到、use＝當價格花掉（素材編號 → true） */
    exMatRole(d) {
      if (this._exMR && this._exMR.d === d) return this._exMR;
      const R = { d, give: {}, use: {} };
      d.shops.forEach(x => x[6].forEach(i => { (i[2] || []).forEach(r => { if (r[0] === 'material') R.give[r[1]] = true; }); (i[1] || []).forEach(r => { if (r[0] === 'material') R.use[r[1]] = true; }); }));
      return (this._exMR = R);
    },
    /* 素材詳情的按鈕：換得到才放「去哪裡換」、能當價格才放「可以換什麼」，都沒有就不放 */
    exMatActs(d, id) {
      const R = this.exMatRole(d), a = [], go = (n, k) => a.push({ n, p: 'exchanges', patch: JSON.stringify({ dbq: '', exStat: '', exCat: '', exMat: k + id }) });
      if (R.give[id]) go('去哪裡換', 'g');
      if (R.use[id]) go('可以換什麼', 'u');
      return a;
    },
    exStatus(sh, now) { return sh[3] * 1000 > now ? 'soon' : (sh[4] && sh[4] * 1000 < now) ? 'end' : 'now'; },
    exView(s, out, ctx) {
      const { q, hit, chip, page, pick } = ctx; let view = null;
      const d = s.exch, now = Date.now();
      let all = d ? d.shops : [];
      const cats = [...new Set(all.map(x => x[1]))];
      if (s.exCat) all = all.filter(x => x[1] === s.exCat);
      if (s.exStat) all = all.filter(x => this.exStatus(x, now) === s.exStat || (s.exStat === 'now' && this.exStatus(x, now) === 'soon'));
      const shopHit = x => hit(x[2], CAT[x[1]] || '', x[6].map(i => (i[7] || '') + ' ' + (i[2] || []).concat(i[1] || []).map(r => this.exName(r)).join(' ')).join(' '));   // 獎勵與價格的名稱都比對
      if (q) all = all.filter(shopHit);
      // 從素材詳情過來：g15＝換得到素材 15 的兌換所、u15＝可以用素材 15 換東西的兌換所
      const em = /^([gu])(\d+)$/.exec(s.exMat || '');
      const matHas = l => (l || []).some(r => r[0] === 'material' && r[1] === +em[2]), matHit = x => !em || x[6].some(i => matHas(em[1] === 'g' ? i[2] : i[1]));
      if (em && d) {
        const id = +em[2];
        all = all.filter(matHit);
        out.exMatOn = (em[1] === 'g' ? '換得到：' : '可以用來換：') + this.exName(['material', id, 0]).replace(/\n/g, '');
      }
      const nm = x => this.exName(x).replace(/\s+/g, ' '), img1 = c => c && c[0] === 'material' && +c[1] < 1000 ? this.matImg(c[1]) : '';
      // 卡片第三行：用什麼換（取最多項目用的那一種）；搜尋時改寫符合的獎勵與價格
      const pay = x => {
        if (q) {
          const m = x[6].filter(i => (i[2] || []).some(r => this.zk(this.exName(r)).includes(q)));
          if (m.length) { const r = m[0][2].find(y => this.zk(this.exName(y)).includes(q)); return { pay: nm(r) + ' ← ' + this.exPrice(m[0][1]) + (m.length > 1 ? this.fmt('（共 {0} 項符合）', m.length) : ''), payImg: img1((m[0][1] || [])[0]) }; }
        }
        const by = {}; x[6].forEach(i => { const c = (i[1] || [])[0]; if (c) { const k = c[0] + ':' + c[1]; (by[k] = by[k] || { c, n: 0 }).n++; } });
        const L = Object.values(by).sort((a, b) => b.n - a.n); if (!L.length) return { pay: '', payImg: '' };
        const n = nm([L[0].c[0], L[0].c[1], 0]);
        return { pay: L.length > 1 ? this.fmt('用 {0} 等 {1} 種換', n, L.length) : this.fmt('用 {0} 換', n), payImg: img1(L[0].c) };
      };
      // 搜尋時不列已結束的：算出有幾個，列表下面給一顆鈕切到全部
      const nEnd = q && s.exStat && s.exStat !== 'end' ? (d ? d.shops : []).filter(x => (!s.exCat || x[1] === s.exCat) && this.exStatus(x, now) === 'end' && matHit(x) && shopHit(x)).length : 0;
      out.exEndBtn = nEnd ? this.fmt('另有 {0} 個已結束，顯示', nEnd) : '';
      out.exCatChips = [{ v: '', n: '全部分類' }].concat(cats.map(c => ({ v: c, n: CAT[c] || c }))).map(c => Object.assign(c, chip(s.exCat === c.v)));
      out.exStatChips = [['now', '進行中與即將開始'], ['end', '已結束'], ['', '全部']].map(([v, n]) => Object.assign({ v, n }, chip((s.exStat == null ? 'now' : s.exStat) === v)));
      // 2099 年這類是官方的佔位日期：開始日寫「未定」、結束日當常駐（以前顯示「2099/10/06 開始」）
      const far = t => t && new Date(t * 1000).getFullYear() >= 2090;
      const per = t => !t ? '' : far(t) ? '未定' : this.dbDate(t * 1000);
      const endOf = x => (x[4] && !far(x[4])) ? x[4] : 0;
      // 排序：進行中（快截止的在前，常駐最後）→ 即將開始（近的在前）→ 已結束（新的在前）
      const SO = { now: 0, soon: 1, end: 2 };
      all = all.slice().sort((a, b) => { const sa = this.exStatus(a, now), sb = this.exStatus(b, now); if (sa !== sb) return SO[sa] - SO[sb];
        if (sa === 'now') return (endOf(a) || 9e12) - (endOf(b) || 9e12) || a[0] - b[0];
        if (sa === 'soon') return a[3] - b[3] || a[0] - b[0];
        return (b[4] || 0) - (a[4] || 0) || b[0] - a[0]; });
      this._dbNav = { kind: 'ex', ids: all.map(x => x[0]) };
      const ST = { now: ['進行中', '#3ec49a'], soon: ['即將開始', '#e0a800'], end: ['已結束', '#8b93ac'] };
      out.exRows = page(all, 48).map(x => {
        const st = this.exStatus(x, now), e = endOf(x), left = st === 'now' && e ? Math.ceil((e * 1000 - now) / 86400000) : 0;
        return Object.assign(pay(x), { id: x[0], name: x[2] || ('兌換所 #' + x[0]), cat: CAT[x[1]] || x[1], n: x[6].length + ' 項',
          stat: st === 'now' ? (e ? '剩 ' + left + ' 天' : '常駐') : st === 'soon' ? (far(x[3]) ? '開始日未定' : per(x[3]) + ' 開始') : '已結束 ' + per(x[4]), statBg: ST[st][1], statFg: this.fgOn(ST[st][1]),
          dim: st === 'end' ? '.6' : '1' });
      });
      if (this.SRV === 'jp' && out.dbCount && all.length) out.dbCount += ' · 目前只有台服資料';
      const x = d && pick('ex') != null ? d.shops.find(y => y[0] === pick('ex')) : null;
      if (x) {
        const RC = { none: '', daily: '每天重置', weekly: '每週重置', monthly: '每月重置' };
        const noRew = x[6].filter(i => !i[2]).length;
        // 獎勵縮圖：素材用素材圖、卡片用卡面縮圖，其他類型沒有圖
        const thumb = r => { if (!r) return ''; if (r[0] === 'material') return this.matImg(r[1]);
          if (r[0] === 'card') { const c = (this.state.rateCards || []).find(y => y[0] === r[1]); return c ? this.cardImg(c[8], c[2]) : ''; } return ''; };
        // 依價格排：同一種貨幣放一起、便宜的在前（以前 1000 碎片和 5 碎片混著排）
        const cost = i => (i[1] && i[1][0]) || [];
        const fut = i => i[5] * 1000 > now && x[3] * 1000 <= now;   // 兌換所開著、這一項還沒開放：寫開放日、排最後
        const items = x[6].slice().sort((a, b) => fut(a) - fut(b) || (fut(a) ? a[5] - b[5] : 0) || String(cost(a)[0] || '').localeCompare(String(cost(b)[0] || '')) || (cost(a)[1] || 0) - (cost(b)[1] || 0) || (cost(a)[2] || 0) - (cost(b)[2] || 0));
        // 全部同一個價格時只在上面寫一次；超過 30 項給搜尋框（獎勵名稱、角色）
        const price = i => this.exPrice(i[1]), same = items.length > 1 && items.every(i => price(i) === price(items[0])), lqOn = items.length > 30;
        const lq = lqOn && s.exLq && s.exLq.id === x[0] ? s.exLq.q : '', lk = this.zq(lq);
        const rk = r => { const c = r[0] === 'card' && (this.state.rateCards || []).find(y => y[0] === r[1]); return this.exName(r) + (c ? ' ' + this.charName(c[1]) : ''); };
        const shown = lk ? items.filter(i => (i[7] && this.zk(i[7]).includes(lk)) || (i[2] || []).some(r => this.zk(rk(r)).includes(lk))) : items;
        view = { lqOn, lq, title: x[2] || '兌換所 #' + x[0], sub: (CAT[x[1]] || x[1]) + ' · ' + (endOf(x) ? per(x[3]) + ' ～ ' + per(x[4]) : '常駐') + ' · ' + x[6].length + ' 項', img: '', imgRatio: '1/1', wide: true,
          chips: [], rows: [], colors: [],
          text: noRew ? noRew + ' 項是台服獨有、日服沒有的項目，獎勵內容官方資料沒有公開，只列價格。' : '',
          list: shown.map(i => ({ name: i[7] ? i[7] : i[2] ? i[2].map(r => nm(r)).join('、') : '（獎勵內容未公開）', hasImg: !!thumb(i[2] && i[2][0]), img: thumb(i[2] && i[2][0]),
            sub: [fut(i) ? (far(i[5]) ? '開放日未定' : per(i[5]) + ' 開放') : '', i[7] ? '內容：' + i[2].map(nm).join('、') : '', same ? '' : price(i), i[3] ? '限 ' + i[3] + ' 次' : '', RC[i[4]] || '', i[6] && i[6] !== x[4] ? '至 ' + per(i[6]) : ''].filter(Boolean).join(' · ') })),
          listNote: lk && !shown.length ? '沒有符合的項目' : same ? '每項：' + price(items[0]) : '',
          listTitle: '兌換項目' + (lk ? '（' + shown.length + ' / ' + items.length + '）' : ''), listGrid: false };
      }
      return view;
    },
  };
}
