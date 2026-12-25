/* 服裝圖鑑（/costumes）的程式：js/app.js 的 loadCostumes() 跟 data/costumes.js 一起延後載入，
   用 cosMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/wl3pow.js 的做法），不佔首屏的主程式大小。 */
export function cosMembers() {
  return {
    /* 性別看可穿角色（資料的 gender 欄有錯）：全是男角 → 1（男性用）；沒有男角 → 0（女性用）；混著 → 2（不分） */
    COS_MALE: new Set([11, 12, 13, 16, 23, 26]),
    cosSex(r) { const m = r[7].filter(c => this.COS_MALE.has(c)).length; return !r[7].length ? 0 : m === r[7].length ? 1 : m ? 2 : 0; },
    /* 上線日在未來（台服還沒出、或 2099 這種佔位日期）＝未上線 */
    cosFuture(r) { return r[6] && r[6] * 1000 > Date.now(); },
    /* 縮圖兩層鏡像都沒有的服裝（通常是剛上的新衣服）：記在本機 3 天，預設排序排到最後，不讓第一排全是空格 */
    cosMissSet() {
      if (!this._cosMiss) { let o = {}; try { o = JSON.parse(localStorage.getItem('sekai-cos-miss2') || '{}') || {}; } catch (e) {} const t = Date.now() - 3 * 864e5; this._cosMiss = new Set(Object.keys(o).filter(k => o[k] > t).map(Number)); }
      return this._cosMiss;
    },
    cosMiss(id) {
      const m = this.cosMissSet(); if (!id || m.has(id)) return; m.add(id);
      if (this.state.cosImgOk) { clearTimeout(this._cosMissT); this._cosMissT = setTimeout(() => this.setState({}), 300); }   // 「只看有縮圖」開著：載不到的那張從格子拿掉
      try { const o = JSON.parse(localStorage.getItem('sekai-cos-miss2') || '{}') || {}; o[id] = Date.now(); localStorage.setItem('sekai-cos-miss2', JSON.stringify(o)); } catch (e) {}
    },
    /* 選了部位時取那個部位的素材：r[10] 是角色專屬部位 [角色, 部位, [[配色, 素材]]]；有選角色先取該角色的 */
    cosPartV(r, part, ch) {
      const ex = (r[10] || []).find(e => e[1] === part && (!ch || e[0] === ch) && (e[2] || []).length), own = r[8][part];
      return ch ? (ex && ex[2]) || own : own || (ex && ex[2]);
    },
    /* 縮圖：選了部位先取該部位，其他情況取衣服 */
    cosTh(r, part, ch) { const p = (part && this.cosPartV(r, part, ch)) || r[8].body || r[8].head || r[8].hair || []; return (p[0] || [])[1] || ''; },
    /* 同名的男女款補性別（其他服裝的名稱本身就帶）。跟名稱分兩個 span 放，才查得到詞典 */
    cosTag(d, r) {
      if (this._cosNmFor !== d) { const g = {}; d.rows.forEach(x => { (g[x[1]] = g[x[1]] || new Set()).add(this.cosSex(x)); }); this._cosNmFor = d; this._cosNm = g; }
      return this._cosNm[r[1]].size > 1 ? ['（女性）', '（男性）', ''][this.cosSex(r)] : '';
    },
    cosPub(r) { return !r[6] ? '' : r[6] > 3.5e9 ? '未定' : this.dbDate(r[6] * 1000); },
    cosDetail(d, r, cardOf) {
      const SRC = ['卡片', '商店', '其他'], PART = { body: '服裝', head: '頭飾', hair: '髮型' };
      const colName = i => d.colors[i] || '配色 ' + (i + 1);
      const p0 = r[8].body || r[8].head || r[8].hair || [];
      const chars = r[7].length >= 20 ? '幾乎全角色（' + r[7].length + ' 位）' : r[7].map(c => this.charShort(c) || '#' + c).join('、');
      const MAT = { 11: '魔法布', 12: '魔法線' };   // 台服 materials.json；衣裝商店只用這兩種
      const RES = { material: '素材', coin: '金幣', jewel: '水晶', paid_jewel: '付費水晶' };
      const cost = r[11] ? r[11][0].map(x => (x[0] === 'material' ? MAT[x[1]] || '素材 #' + x[1] : RES[x[0]] || x[0]) + ' ×' + this.n(x[2])).join('、') : '';
      const list = [];
      ['body', 'head', 'hair'].forEach(k => (r[8][k] || []).forEach(v => list.push({ name: PART[k] + ' · ' + colName(v[0]), sub: PART[k] + ' ' + colName(v[0]).replace('原版顏色', '原色').replace('其他顏色', '配色'), img: this.cosImg(v[1]), hasImg: true })));
      (r[10] || []).forEach(e => (e[2] || []).forEach(v => list.push({ name: (this.charShort(e[0]) || '#' + e[0]) + ' 專屬' + (PART[e[1]] || e[1]), sub: (this.charShort(e[0]) || '') + ' ' + (PART[e[1]] || ''), img: this.cosImg(v[1]), hasImg: true })));
      return {
        // 可穿角色不多（≤6 位）時每位給一顆「用這位 3D 試穿」，不用再去試衣間重選角色
        related: [{ n: '3D 試穿', p: 'cos3d', patch: { c3Char: (r[7].includes(this.state.cosChar) ? this.state.cosChar : r[7][0] || ((r[10] || [])[0] || [])[0] || 1), c3Pend: r[0] } }]
          .concat(r[7].length > 1 && r[7].length <= 6 ? r[7].filter(c => c !== (r[7].includes(this.state.cosChar) ? this.state.cosChar : r[7][0])).map(c => ({ n: (this.charShort(c) || '#' + c) + ' 試穿', p: 'cos3d', patch: { c3Char: c, c3Pend: r[0] } })) : [])
          .concat(r[9].slice(0, 6).map(id => ({ n: (cardOf[id] || [])[7] ? '卡片：' + cardOf[id][7] : '卡片 #' + id, p: 'cards', patch: { dbPick: { kind: 'card', id } } }))),
        title: r[1], titleTag: this.cosTag(d, r), sub: '服裝 #' + r[0] + ' · ' + (r[4] === 2 ? '其他取得（活動、兌換等，資料未細分）' : SRC[r[4]] + '取得'), img: this.cosImg((p0[0] || [])[1]), imgRatio: '1/1', wide: list.length > 8,
        chips: [{ n: r[2] ? '稀有' : '一般', bg: r[2] ? '#8a55c8' : 'var(--text-3)' }, { n: ['女性用', '男性用', '男女皆可'][this.cosSex(r)], bg: 'var(--accent-solid)' }].concat(this.cosFuture(r) ? [{ n: '台服未上線', bg: '#c94a5c' }] : [])
          .concat(['body', 'head', 'hair'].filter(k => r[8][k]).map(k => ({ n: PART[k] + ' ' + r[8][k].length + ' 色', bg: 'var(--text-3)' }))),
        rows: [{ l: '設計者', v: r[5] || '未標示' }, { l: '上線日', v: !r[6] ? '初期就有或未標示' : this.cosFuture(r) ? '尚未上線（預定 ' + this.cosPub(r) + '）' : this.cosPub(r) }, { l: '可穿角色', v: chars || '—' }]
          .concat(r[9].length ? [{ l: '相關卡片', v: r[9].map(id => (cardOf[id] || [])[7] || '#' + id).join('、') }] : [])
          .concat(cost ? [{ l: '商店價格', v: cost }] : []),
        text: '', colors: [], list, listTitle: '全部部位與配色', listGrid: true };
    },
    /* 服裝圖鑑的列表與篩選（原本在 dbVals 裡）；回傳詳情 view 或 null */
    cosView(s, out, ctx) {
      const { q, hit, chip, page, pick } = ctx; let view = null;
        const d = s.costumes, C = (s.rateCards || []);
        const cardOf = {}; C.forEach(c => { cardOf[c[0]] = c; });
        const SRC = ['卡片', '商店', '其他'], PART = { body: '服裝', head: '頭飾', hair: '髮型' };
        const part = s.cosPart === 'body' ? '' : s.cosPart;   // 每件都有衣服：舊網址的 cosPart=body 當作全部
        if (s.cosPart === 'body') setTimeout(() => this.setState({ cosPart: '' }), 0);
        let all = d ? d.rows : [];
        if (part) all = all.filter(r => this.cosPartV(r, part, s.cosChar));
        if (s.cosSrc >= 0) all = all.filter(r => r[4] === s.cosSrc);
        if (s.cosRar >= 0) all = all.filter(r => r[2] === s.cosRar);
        if (s.cosSex >= 0) all = all.filter(r => this.cosSex(r) === s.cosSex);
        const nFut = all.filter(r => this.cosFuture(r)).length;
        if (!s.cosFut) all = all.filter(r => !this.cosFuture(r));
        if (s.cosChar) all = all.filter(r => r[7].includes(s.cosChar));
        const hasTh = r => !!this.cosTh(r, part, s.cosChar) && !this.cosMissSet().has(r[0]);
        const nNoTh = all.filter(r => !hasTh(r)).length;
        if (s.cosImgOk) all = all.filter(hasTh);   // 只看有縮圖：沒有素材名的、這台裝置確認過兩層鏡像都沒有的不列
        if (q) all = all.filter(r => hit(r[1], r[5], r[9].map(id => (cardOf[id] || [])[7] || '').join(' ')));
        all = all.slice().sort(s.cosSort === 'old' ? (a, b) => (a[6] || 9e9) - (b[6] || 9e9) || a[0] - b[0] : s.cosSort === 'id' ? (a, b) => a[0] - b[0] : (a, b) => (b[6] || 0) - (a[6] || 0) || b[0] - a[0]);
        if ((s.cosSort || 'new') === 'new') { const M = this.cosMissSet(); if (M.size) all = all.filter(r => !M.has(r[0])).concat(all.filter(r => M.has(r[0]))); }
        const thumb = r => this.cosImg(this.cosTh(r, part, s.cosChar));
        out.cosPartChips = [['', '全部'], ['head', '頭飾'], ['hair', '髮型']].map(([v, n]) => Object.assign({ v, n }, chip(part === v)));
        out.cosSrcChips = [[-1, '全部'], [0, '卡片'], [1, '商店'], [2, '其他']].map(([v, n]) => Object.assign({ v, n }, chip(s.cosSrc === v)));
        out.cosRarChips = [[-1, '全部'], [1, '稀有'], [0, '一般']].map(([v, n]) => Object.assign({ v, n }, chip(s.cosRar === v)));
        out.cosFutChips = [[0, '只看已上線'], [1, '含未上線（' + nFut + '）']].map(([v, n]) => Object.assign({ v, n }, chip((s.cosFut || 0) === v)));
        out.cosImgChips = [[0, '全部'], [1, '只看有縮圖' + (nNoTh && !s.cosImgOk ? this.fmt('（隱藏 {0}）', nNoTh) : '')]].map(([v, n]) => Object.assign({ v, n }, chip((s.cosImgOk || 0) === v)));
        out.cosSexChips = [[-1, '全部'], [0, '女性'], [1, '男性'], [2, '男女皆可']].map(([v, n]) => Object.assign({ v, n }, chip(s.cosSex === v)));
        out.cosSortChips = [['new', '新到舊'], ['old', '舊到新'], ['id', '編號']].map(([v, n]) => Object.assign({ v, n }, chip((s.cosSort || 'new') === v)));
        out.cosCharChips = [{ v: 0, n: '全部', full: '全部' }].concat(Array.from({ length: 26 }, (_, i) => ({ v: i + 1, n: this.charShort(i + 1) || '#' + (i + 1), full: this.charName(i + 1) }))).map(c => Object.assign(c, chip(s.cosChar === c.v, c.v ? this.CHARA_COLOR[c.v] : '')));
        this._dbNav = { kind: 'cos', ids: all.map(r => r[0]) };
        out.cosRows = page(all, 48).map(r => ({ id: r[0], name: r[1], tag: this.cosTag(d, r), img: thumb(r),
          // 日期獨立一行：桌機 7 欄時跟來源擠在同一行會被截斷
          sub: SRC[r[4]] + (r[2] ? ' · 稀有' : ''), date: this.cosFuture(r) ? '未上線' : r[6] ? this.cosPub(r) : '' }));
        const r = d && pick('cos') != null ? d.rows.find(x => x[0] === pick('cos')) : null;
        if (r) view = this.cosDetail(d, r, cardOf);
      return view;
    },
  };
}
