/* 卡片技能庫（/cardlib）的程式：首屏主程式的大小有預算（tests/budget.mjs），這頁的畫面資料延後載入，
   用 clMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/costumes.js 的做法）。技能分類 CL_CAT／CL_GROUP 別頁也用，留在 js/app.js。 */
export function clMembers() {
  return {
    /* 技能分類簡稱的完整說明：放在篩選膠囊的 title，簡稱（P分、絢爛吸技…）看不懂時滑過去或報讀器聽得到 */
    CL_GROUP_TIP: { score: '分數提升：一段時間內分數提升', judge: '判定強化：一段時間內較低的判定也算 PERFECT，並提升分數', heal: '體力恢復：恢復體力並提升分數', perfect: 'P分：只有 PERFECT 時分數提升', cfes_life: '七彩血分：Colorful FES 卡，體力越多分數提升越多',
      good: '七彩 GOOD 以上：Colorful FES 卡，判定保持 GOOD 以上時分數提升較多', birthday: '生日：生日卡專屬技能', unit: '團分：依隊伍裡同團成員人數提升分數', bfes_char: '絢爛角色：Bloom FES 卡特訓後技能，依該角色的角色等級提升分數（每 2 級 +1%）', bfes_ref: '絢爛吸技：Bloom FES 卡，參照隊伍其他成員的技能效果', bfes_vs: '絢爛虛擬：Bloom FES 虛擬歌手卡的技能' },
    clView() {
      const s = this.state, cards = s.rateCards || [], chars = (s.rateChars || []).map(c => [c[0], this.charName(c[0]), c[2]]), X = s.cardX;   // 日服模式的人名照設定
      const ready = cards.length > 0 && !!X;
      const out = { clReady: ready, clLoading: !ready && !s.dbErr && !s.rateErr, clErr: ready ? '' : (s.dbErr || s.rateErr || ''), clQ: s.clQ || '' };
      if (!ready) return out;
      const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];   // cards-index 的順序
      const nmOf = {}; chars.forEach(c => { nmOf[c[0]] = c[1]; });
      const ex = X.extra || {}, sk = X.skills || {};
      const grp = sid => this.CL_GROUP[this.CL_CAT[sid]] || ['其他', '#8b93ac'], gkey = sid => this.CL_CAT[sid] || '';
      const q = String(s.clQ || '').trim().toLowerCase();
      let rows = cards.filter(c => c[9] !== 0);
      // 預設只看已上線（跟卡片圖鑑同一套 cardFut），未上線卡要切「含未上線」才列，列出來時也標出來
      const nFut = rows.filter(c => this.cardFut(c[0])).length;
      if (!+s.clFut) rows = rows.filter(c => !this.cardFut(c[0]));
      if (s.clRar !== 'all') rows = rows.filter(c => String(c[2]) === String(s.clRar));
      if (s.clAttr !== 'all') rows = rows.filter(c => ATTRS[c[3]] === s.clAttr);
      if (s.clChar !== 'all') rows = rows.filter(c => String(c[1]) === String(s.clChar));
      if (s.clSk !== 'all') rows = rows.filter(c => { const e = ex[c[0]]; return e && (gkey(e[0]) === s.clSk || gkey(e[10]) === s.clSk); });
      if (q) rows = rows.filter(c => { const e = ex[c[0]] || []; return [c[7], nmOf[c[1]], e[9], e[8], e[11]].some(t => t && String(t).toLowerCase().includes(q)); });
      const rel = c => (ex[c[0]] || [])[1] || 0, pow = c => { const e = ex[c[0]] || []; return (e[2] || 0) + (e[3] || 0) + (e[4] || 0); };
      const sort = s.clSort;
      rows.sort((x, y) => sort === 'old' ? (rel(x) - rel(y) || x[0] - y[0]) : sort === 'power' ? (pow(y) - pow(x) || y[0] - x[0]) : sort === 'char' ? (x[1] - y[1] || rel(y) - rel(x)) : (rel(y) - rel(x) || y[0] - x[0]));
      const total = rows.length, shown = rows.slice(0, s.clN || 48);
      const rarLabel = r => r === 9 ? '生日' : '★' + r;
      // 篩到的是特訓後技能（絢爛角色）時，格子直接列特訓後那一個
      const tr2 = e => s.clSk !== 'all' && gkey(e[0]) !== s.clSk && gkey(e[10]) === s.clSk;
      out.clRows = shown.map(c => { const e = ex[c[0]] || [], t2 = tr2(e), sid = t2 ? e[10] : e[0], g = grp(sid), skill = sk[sid]; return {
        id: c[0], name: this.zh(c[7]), ch: nmOf[c[1]] || ('#' + c[1]), img: this.cardImg(c[8], c[2]), rar: rarLabel(c[2]), attr: this.ATTR_ZH[ATTRS[c[3]]] || '', attrIc: this.attrIc(c[3]), attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1],
        group: g[0], groupColor: g[1], skName: (t2 ? e[11] : e[9]) || '', sk4: skill ? this.zh(this.skillText(skill, 4, nmOf[c[1]])) : '', ring: s.clPick === c[0] ? 'inset 0 0 0 2px var(--accent)' : 'none', fut: this.cardFut(c[0]), on: s.clPick === c[0] }; });
      out.clCount = '共 ' + total.toLocaleString() + ' 張' + (shown.length < total ? ' · 顯示 1–' + shown.length.toLocaleString() : '') + (!+s.clFut && nFut ? '（另有 ' + nFut + ' 張台服未上線）' : '');
      out.clFutChips = [['0', '只看已上線'], ['1', '含未上線（' + nFut + '）']].map(([v, n]) => Object.assign(this._chip(v, n, String(+s.clFut || 0)), { k: 'clFut' }));
      out.clMore = shown.length < total; out.clEmpty = total === 0;
      const chips = (k, list, sel) => list.map(([v, n]) => Object.assign(this._chip(v, n, sel), { k }));
      out.clRarChips = chips('clRar', [['all', '全部'], ['4', '★4'], ['3', '★3'], ['2', '★2'], ['1', '★1'], ['9', '生日']], String(s.clRar));
      out.clAttrChips = chips('clAttr', [['all', '全部']].concat(ATTRS.map(x => [x, this.ATTR_ZH[x]])), s.clAttr).map(c => Object.assign(c, { ic: this.attrIc(c.v), lbl: c.n }));   // 圖示＋文字
      out.clSkChips = chips('clSk', [['all', '全部']].concat(Object.keys(this.CL_GROUP).map(k => [k, this.CL_GROUP[k][0]])), s.clSk).map(c => Object.assign(c, { t: this.CL_GROUP_TIP[c.v] || '' }));
      out.clCharChips = chips('clChar', [['all', '全部']].concat(chars.map(c => [String(c[0]), this.chS(c[0]) || c[1]])), String(s.clChar)).map(c => Object.assign(c, { full: c.v === 'all' ? c.n : this.chTip(+c.v) }));   // 膠囊用簡稱（同卡片圖鑑），全名放 title／aria-label
      out.clSortChips = chips('clSort', [['new', '新→舊'], ['old', '舊→新'], ['power', '綜合力高→低'], ['char', '依角色']], s.clSort);
      // 選中的卡不在目前的篩選結果裡（例：搜尋換了、結果 0 張）就不顯示詳情，不讓無關的詳情把空狀態推到下面
      const pc = s.clPick != null && rows.some(c => c[0] === s.clPick) ? cards.find(c => c[0] === s.clPick) : null;
      if (pc) {
        const e = ex[pc[0]] || [], skill = sk[e[0]], g = grp(e[0]), skill2 = sk[e[10]], g2 = grp(e[10]), trained = pc[2] === 3 || pc[2] === 4;
        const art = t => this.ASSET + '/character/member/' + pc[8] + '/card_' + (t ? 'after_training' : 'normal') + '.webp';
        const rd = e[1] ? new Date(e[1] * 1000) : null, n = v => (v || 0).toLocaleString();
        out.clDetail = { id: pc[0], name: pc[7], ch: nmOf[pc[1]] || '', rar: rarLabel(pc[2]), attr: this.ATTR_ZH[ATTRS[pc[3]]] || '', attrIc: this.attrIc(pc[3]), attrColor: (this.SM_ATTR[ATTRS[pc[3]]] || ['', '#8b93ac'])[1],
          supply: pc[4] || pc[6] ? this.SUPPLYN[pc[4]] || '' : '', gacha: pc[6] ? '卡池可得' : '非卡池取得',
          rel: (rd ? rd.getFullYear() + '/' + String(rd.getMonth() + 1).padStart(2, '0') + '/' + String(rd.getDate()).padStart(2, '0') : '—') + (this.cardFut(pc[0]) ? '（台服尚未上線）' : ''),
          artN: art(false), artT: trained ? art(true) : '', hasT: trained, perf: n(e[2]), tech: n(e[3]), stam: n(e[4]), total: n((e[2] || 0) + (e[3] || 0) + (e[4] || 0)),
          bonus: e[5] ? '特訓後三維各 +' + e[5] + '／+' + e[6] + '／+' + e[7] : '', quote: e[8] && e[8] !== '-' ? e[8] : '', skName: e[9] || '', group: g[0], groupColor: g[1],
          has2: !!skill2, skName2: e[11] || '', group2: g2[0], groupColor2: g2[1], lv2: skill2 ? [{ l: 'Lv.1–4', t: this.lvMerge([1, 2, 3, 4].map(l => this.skillText(skill2, l, nmOf[pc[1]]))) }] : [],   // 特訓後換成另一個技能（Bloom FES）
          lv: skill ? [{ l: 'Lv.1–4', t: this.lvMerge([1, 2, 3, 4].map(l => this.skillText(skill, l, nmOf[pc[1]]))) }] : [] };   // 四級只差數字：合成一行
      }
      out.clHasDetail = !!out.clDetail;
      return out;
    },
  };
}
