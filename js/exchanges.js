/* 兌換所總覽（/exchanges）的程式：js/app.js 的 loadExchanges() 跟 data/exchanges.js 一起延後載入，
   用 exMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/costumes.js），不佔首屏。 */
export function exMembers() {
  const CAT = { master_piece: '心願碎片', master_piece_sp: '心願碎片（特殊）', master_crystal: '心願純結晶', card_ticket: '成員兌換券', vocal_card_ticket: '主唱卡兌換券',
    gacha_seal: '招募貼紙', common_ticket: '通用兌換券', consume_material: '道具兌換', mysekai_material_game_character: '七彩記憶', home_exchange: '活動／期間兌換所' };
  const FIXED = { coin: '金幣', jewel: '水晶', paid_jewel: '付費水晶', virtual_coin: '虛擬硬幣', character_rank_exp: '角色等級經驗值', avatar_coordinate: '虛擬人偶服裝',
    mysekai_item: 'MySekai 道具', mysekai_fixture: 'MySekai 家具' };
  const KIND = { material: '素材', mysekai_material: 'MySekai 素材', practice_ticket: '練習譜', skill_practice_ticket: '技能練習譜', gacha_ticket: '招募券', boost_item: 'LIVE BONUS 飲料',
    mysekai_tool: 'MySekai 工具', mysekai_blueprint: '家具藍圖', costume_3d: '服裝', card: '卡片' };
  return {
    EX_CAT: CAT,
    /* 一筆 [類型, id, 數量] 的顯示名稱 */
    exName(x) {
      const [t, id, q] = x, N = (this.state.exch && this.state.exch.names) || {};
      let n = '';
      if (t === 'card') {
        const c = (this.state.rateCards || []).find(r => r[0] === id);
        n = c ? '[' + (this.charShort(c[1]) || '') + '] ' + c[7] : ((N.card || {})[id] ? (N.card || {})[id] : '卡片 #' + id);
      } else if (FIXED[t]) n = FIXED[t];
      else n = (N[t] || {})[id] || ((KIND[t] || t) + ' #' + id);
      return n + (q > 1 || (q && t !== 'card' && t !== 'costume_3d') ? ' ×' + this.n(q) : '');
    },
    exStatus(sh, now) { return sh[3] * 1000 > now ? 'soon' : (sh[4] && sh[4] * 1000 < now) ? 'end' : 'now'; },
    exView(s, out, ctx) {
      const { q, hit, chip, page, pick } = ctx; let view = null;
      const d = s.exch, now = Date.now();
      let all = d ? d.shops : [];
      const cats = [...new Set(all.map(x => x[1]))];
      if (s.exCat) all = all.filter(x => x[1] === s.exCat);
      if (s.exStat) all = all.filter(x => this.exStatus(x, now) === s.exStat || (s.exStat === 'now' && this.exStatus(x, now) === 'soon'));
      if (q) all = all.filter(x => hit(x[2], CAT[x[1]] || '', x[6].map(i => (i[2] || []).map(r => this.exName(r)).join(' ')).join(' ')));
      out.exCatChips = [{ v: '', n: '全部分類' }].concat(cats.map(c => ({ v: c, n: CAT[c] || c }))).map(c => Object.assign(c, chip(s.exCat === c.v)));
      out.exStatChips = [['now', '進行中與即將開始'], ['end', '已結束'], ['', '全部']].map(([v, n]) => Object.assign({ v, n }, chip((s.exStat == null ? 'now' : s.exStat) === v)));
      this._dbNav = { kind: 'ex', ids: all.map(x => x[0]) };
      const per = t => !t ? '' : this.dbDate(t * 1000);
      out.exRows = page(all, 48).map(x => {
        const st = this.exStatus(x, now);
        return { id: x[0], name: x[2] || ('兌換所 #' + x[0]), cat: CAT[x[1]] || x[1], n: x[6].length + ' 項',
          when: st === 'soon' ? per(x[3]) + ' 開始' : x[4] ? per(x[3]) + ' ～ ' + per(x[4]) : '常駐', dim: st === 'end' ? '.6' : '1' };
      });
      const x = d && pick('ex') != null ? d.shops.find(y => y[0] === pick('ex')) : null;
      if (x) {
        const RC = { none: '', daily: '每天重置', weekly: '每週重置', monthly: '每月重置' };
        const noRew = x[6].filter(i => !i[2]).length;
        view = { title: x[2] || '兌換所 #' + x[0], sub: (CAT[x[1]] || x[1]) + ' · ' + (x[4] ? per(x[3]) + ' ～ ' + per(x[4]) : '常駐') + ' · ' + x[6].length + ' 項', img: '', imgRatio: '1/1', wide: true,
          chips: [], rows: [], colors: [],
          text: noRew ? noRew + ' 項是台服獨有、日服沒有的項目，獎勵內容官方資料沒有公開，只列價格。' : '',
          list: x[6].map(i => ({ name: i[2] ? i[2].map(r => this.exName(r)).join('、') : '（獎勵內容未公開）', hasImg: false, img: '',
            sub: i[1].map(c => this.exName(c)).join('＋') + (i[3] ? '・限 ' + i[3] + ' 次' : '') + (RC[i[4]] ? '・' + RC[i[4]] : '') + (i[6] && i[6] !== x[4] ? '・至 ' + per(i[6]) : '') })),
          listTitle: '兌換項目（獎勵 ← 價格）', listGrid: false };
      }
      return view;
    },
  };
}
