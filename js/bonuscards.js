/* 加分卡參考（/bonuscards）的程式：首屏主程式的大小有預算（tests/budget.mjs），這頁的畫面資料延後載入，
   用 bcMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/costumes.js 的做法）。資料來自 js/app.js 的 eiRows()（活動資料 data/event-info.js）。 */
export function bcMembers() {
  return {
    /* 加成角色：虛擬歌手要看卡片的支援團，所以名字後面帶團名。六位同一團收成「虛擬歌手 MMJ」；
       WL 的虛擬歌手各團版本都列一次（＝不限團），只寫名字；26 位都有（WL 終章）寫「全部角色」 */
    bcChars(list) {
      const by = new Map(), U = this.UNITS || {};
      list.forEach(([cid, u]) => { if (!by.has(cid)) by.set(cid, []); by.get(cid).push(u); });
      if (by.size >= 26) return [{ n: '全部角色', u: '', t: '' }];
      const nm = cid => this.chS(cid) || this.charName(cid) || '#' + cid, un = u => U[u] ? U[u].n : '';
      const vs = Array.from(by.keys()).filter(c => c > 20), one = vs.map(c => by.get(c).length === 1 ? by.get(c)[0] : '*');
      const fold = vs.length === 6 && one.every(u => u === one[0]);
      const out = Array.from(by.keys()).filter(c => !fold || c <= 20).map(c => ({ n: nm(c), u: c > 20 && by.get(c).length === 1 ? un(by.get(c)[0]) : '', t: this.chTip(c) }));
      if (fold) out.push({ n: '虛擬歌手', u: one[0] === '*' ? '' : un(one[0]), t: vs.map(c => this.chTip(c)).join('、') });
      return out;
    },
    /* 加分卡參考（/bonuscards）：每期的加成屬性、加成角色與當期加成卡。卡片的大字是合計（當期加成＋屬性／角色加成），
       兩種加成的 % 都從 master 來（tools/build-event-info.py 的第 21 欄），World Link、第 36 期以前的數值不同。
       進行中的排第一、下一期接著，其他從新到舊；預設 8 期，一次再多 8 期。可用期數／活動名與加成角色找 */
    bcVals(s) {
      if (s.page !== 'bonuscards') return {};
      const rows = this.eiRows(), out = { bcLoading: !rows.length && !s.evInfoErr, bcErr: rows.length ? '' : (s.evInfoErr || ''), bcHas: rows.length > 0, bcEvs: [], bcMore: false, bcNone: false, bcQ: s.bcQ || '', bcCh: s.bcCh || '', bcChs: [], bcCount: '' };
      if (!rows.length) return out;
      const now = Date.now(), cur = this.eiAuto(rows), ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
      out.bcChs = Array.from({ length: 26 }, (_, i) => ({ v: String(i + 1), n: /^#/.test(this.charName(i + 1)) ? this.CH_TW[i + 1] || '' : this.charName(i + 1) }));   // 角色名單還沒載好時 charName 只回 #編號
      // 台服資料會先放好幾期未來活動：只列已開始的、本期與下一期
      const nextUp = rows.filter(e => e.s > now).sort((a, b) => a.s - b.s)[0];
      const q = String(s.bcQ || '').trim().toLowerCase().replace(/^[#第]\s*/, '').replace(/\s*期$/, ''), ch = +s.bcCh || 0;
      const ord = e => now >= e.s && now < e.a ? 0 : e === nextUp ? 1 : 2;
      const list = rows.filter(e => (e.s <= now || e.id === cur.id || e === nextUp)
        && (!q || (/^\d+$/.test(q) ? String(e.id) === q : e.name.toLowerCase().indexOf(q) >= 0)) && (!ch || e.chars.some(c => c[0] === ch)))
        .sort((a, b) => ord(a) - ord(b) || b.s - a.s);
      const n = Math.min(list.length, s.bcN || 8);
      out.bcNone = !list.length;
      out.bcCount = (q || ch ? '符合 {0} 期' : '共 {0} 期').replace('{0}', list.length);
      out.bcEvs = list.slice(0, n).map(e => {
        const A = this.SM_ATTR[e.attr], T = this.DV_EV_TYPES[e.type] || [e.type, '#8b93ac'], B = e.bn || [0, 0, 0, [], []];
        const all = e.cards.map((c, i) => ({ c, f: +c[6] || 0, b: +(B[4] || [])[i] || 0 }));
        // 第 35 期以前沒有「當期加成」：改列當期卡池的卡，合計只有屬性／角色加成
        let cards = all.filter(x => x.f > 0); if (!cards.length) cards = all.filter(x => !x.c[8] && x.b > 0);
        cards.sort((x, y) => (y.f + y.b) - (x.f + x.b) || y.c[2] - x.c[2] || x.c[0] - y.c[0]);
        const phase = now < e.s ? '未開始' : now < e.a ? '進行中' : '';
        const chars = this.bcChars(e.chars);
        // 回憶活的 B 是 [25, 0, 75]：75 是屬性＋角色的合計，不是角色單獨的加成，只寫在「兩者都符合」
        return { id: e.id, name: e.name, no: '第 ' + e.id + ' 期', type: T[0], typeBg: T[1], typeFg: this.fgOn(T[1]), range: this.dr(e.s, e.a, 1), phase, hasPhase: !!phase,
          attr: A ? A[0] : '', attrColor: A ? A[1] : '#8b93ac', attrIc: this.attrIc(e.attr), hasAttr: !!A, attrP: B[0] ? '+' + B[0] + '%' : '',
          chars, charP: B[1] ? '+' + B[1] + '%' : '', hasChars: chars.length > 0, bothP: B[2] ? '+' + B[2] + '%' : '',
          cards: cards.map(({ c, f, b }) => { const tot = '+' + (f + b) + '%', who = this.chS(c[1]) || this.charName(c[1]) || '';
            return { id: c[0], img: c[4] ? this.cardImg(c[4], c[2]) : '', n: c[5] || ('#' + c[0]), ch: who, chTip: this.chTip(c[1]), rar: c[2] === 9 ? '生日' : '★' + c[2],
              attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1], attrIc: this.attrIc(c[3]), at: this.ATTR_ZH[ATTRS[c[3]]] || '', rate: tot, shop: !!c[8],
              pf: f ? '當期 ' + f : '', pb: !b ? '' : e.attr ? '屬性角色 ' + b : '角色 ' + b, plus: !!(f && b), pl: c[7] ? '隊長 +' + c[7] + '%' : '',
              label: (c[5] || '#' + c[0]) + ' · ' + (this.charName(c[1]) || '') + ' · ' + tot, patch: JSON.stringify({ dbPick: { kind: 'card', id: c[0] } }) }; }),
          hasCards: cards.length > 0, noCards: !cards.length, patch: JSON.stringify({ eiId: e.id }) };
      });
      out.bcMore = n < list.length; out.bcMoreLabel = '再顯示 ' + Math.min(8, list.length - n) + ' 期（目前 ' + n + '／' + list.length + '）';
      return out;
    }
  };
}
