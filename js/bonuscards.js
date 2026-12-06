/* 加分卡參考（/bonuscards）的程式：首屏主程式的大小有預算（tests/budget.mjs），這頁的畫面資料延後載入，
   用 bcMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/costumes.js 的做法）。資料來自 js/app.js 的 eiRows()（活動資料 data/event-info.js）。 */
export function bcMembers() {
  return {
    /* 加分卡參考（/bonuscards）：用活動資料（data/event-info.js，台服／日服各一份）列出每期的加成屬性、加成角色與當期加成卡（bonusRate），
       新的在前、預設 8 期，一次再多 8 期；點「看這期詳情」到活動資料頁。原本整頁是寫死的通用文字，跟實際規則也對不上 */
    bcVals(s) {
      if (s.page !== 'bonuscards') return {};
      const rows = this.eiRows(), out = { bcLoading: !rows.length && !s.evInfoErr, bcErr: rows.length ? '' : (s.evInfoErr || ''), bcHas: rows.length > 0, bcEvs: [], bcMore: false };
      if (!rows.length) return out;
      const now = Date.now(), cur = this.eiAuto(rows), ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
      const fd = ms => { if (!ms) return '—'; const t = new Date(ms); return t.getFullYear() + '/' + (t.getMonth() + 1) + '/' + t.getDate(); };
      // 台服資料會先放好幾期未來活動：只列已開始的、本期與下一期，從新到舊
      const nextUp = rows.filter(e => e.s > now).sort((a, b) => a.s - b.s)[0];
      const list = rows.filter(e => e.s <= now || e.id === cur.id || e === nextUp).slice().sort((a, b) => b.s - a.s);
      const n = Math.min(list.length, s.bcN || 8);
      out.bcEvs = list.slice(0, n).map(e => {
        const A = this.SM_ATTR[e.attr], T = this.DV_EV_TYPES[e.type] || [e.type, '#8b93ac'];
        const cards = e.cards.filter(c => +c[6] > 0).slice().sort((a, b) => (b[6] - a[6]) || (b[2] - a[2]) || (a[0] - b[0]));
        const phase = now < e.s ? '未開始' : now < e.a ? '進行中' : '';
        return { id: e.id, name: e.name, no: '第 ' + e.id + ' 期', type: T[0], typeBg: T[1], typeFg: this.fgOn(T[1]), range: fd(e.s) + ' – ' + fd(e.a), phase, hasPhase: !!phase,
          attr: A ? A[0] : '', attrColor: A ? A[1] : '#8b93ac', attrIc: this.attrIc(e.attr), hasAttr: !!A,
          chars: Array.from(new Set(e.chars.map(([cid]) => cid))).map(cid => this.charShort(cid) || this.charName(cid) || '#' + cid).join('、'), hasChars: e.chars.length > 0,   // WL 的虛擬歌手會按團各列一次，名字只寫一次
          cards: cards.map(c => ({ id: c[0], img: c[4] ? this.cardImg(c[4], c[2]) : '', n: c[5] || ('#' + c[0]), ch: this.charShort(c[1]) || this.charName(c[1]) || '', rar: c[2] === 9 ? '生日' : '★' + c[2],
            attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1], attrIc: this.attrIc(c[3]), at: this.ATTR_ZH[ATTRS[c[3]]] || '', rate: '+' + c[6] + '%' + (c[7] ? '（隊長 +' + c[7] + '%）' : ''), src: c[8] ? '活動商店' : '卡池',
            label: (c[5] || '#' + c[0]) + ' · ' + (this.charName(c[1]) || '') + ' · 加成 +' + c[6] + '%', patch: JSON.stringify({ dbPick: { kind: 'card', id: c[0] } }) })),
          hasCards: cards.length > 0, noCards: !cards.length, patch: JSON.stringify({ eiId: e.id }) };
      });
      out.bcMore = n < list.length; out.bcMoreLabel = '再顯示 ' + Math.min(8, list.length - n) + ' 期（目前 ' + n + '／' + list.length + '）';
      out.bcSrvNote = this.SRV === 'jp' ? '目前顯示日服的活動資料' : '目前顯示台服的活動資料';
      return out;
    }
  };
}
