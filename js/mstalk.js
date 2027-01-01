/* 豆森對話（/mstalk）的列表與勾選：js/app.js 的 loadMst() 跟 data/mysekai-talks-index.js 一起延後載入，
   用 mstMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/exchanges.js），圖鑑模組 js/pg-db.js 的 dbVals 會叫 mstVals。
   對話的勾選存 mstDone（{ 對話組id: 1 }）、家具存 mstOwn（{ 家具id: 1 }），格式不變。
   一則對話列了好幾件家具＝任一件即可（mstSat／mstLack 在 js/app.js，首頁與待辦也用）。 */
export function mstMembers() {
  const UNIT_CHARS = { ln: [1, 2, 3, 4], mmj: [5, 6, 7, 8], vbs: [9, 10, 11, 12], wxs: [13, 14, 15, 16], n25: [17, 18, 19, 20], vs: [21, 22, 23, 24, 25, 26] };
  const KINDS = [['', '全部條件'], ['f', '需要家具'], ['s', '需要劇情'], ['p', '天氣現象'], ['v', '來訪次數']];
  /* 角色與條件完全相同的對話併成一組（來訪類一位角色同一個次數有 20～100 則，畫面上分不出來） */
  const groupOf = rows => { const m = new Map(); rows.forEach(r => { const k = JSON.stringify([r[1], r[2]]); const g = m.get(k); if (g) g.push(r); else m.set(k, [r]); }); return Array.from(m.values()); };
  return {
    mstVals(s, out, ctx) {
      const { q, hit, chip, page, pick } = ctx;
      const d = s.mst, F = s.fixtures, done = s.mstDone || {}, own = s.mstOwn || {};
      const fixMap = {}; if (F) F.rows.forEach(r => { fixMap[r[0]] = r; });
      const fixName = id => (fixMap[id] || [])[1] || ('家具 #' + id);
      const N = d ? d.names : {}, short = c => this.charShort(c) || ('#' + c);
      const condText = c => c[0] === 'f' ? fixName(c[1]) : c[0] === 's' ? '看過劇情：' + ((N.s || {})[c[1]] || '#' + c[1]) : c[0] === 'p' ? '天氣：' + ((N.p || {})[c[1]] || '#' + c[1]) : c[0] === 'v' ? '來訪 ' + c[1] + ' 次' : (c[0] + ' ' + c[1]);
      const rows0 = d ? d.rows : [], isTalk = (s.mstView || 'talk') !== 'fix';
      let all = rows0;
      if (s.mstUnit) all = all.filter(r => r[1].some(c => (UNIT_CHARS[s.mstUnit] || []).includes(c)));
      if (s.mstChar) all = all.filter(r => r[1].includes(s.mstChar));
      if (s.mstKind) all = all.filter(r => r[2].some(c => c[0] === s.mstKind));
      if (q) {
        const chs = new Set(); for (let c = 1; c <= 26; c++) if (this.chHit(c, q)) chs.add(c);   // 角色全名、日文名與簡稱也搜得到
        all = all.filter(r => r[1].some(c => chs.has(c)) || hit(r[1].map(c => this.charShort(c)).join(' '), r[2].map(condText).join(' ')));
      }
      // 對話清單以「組」篩狀態：沒全部勾完＝還沒看、勾過任一則＝已看過；家具檢視照則數
      let groups = isTalk ? groupOf(all).map(g => ({ g, n: g.length, k: g.filter(r => done[r[0]]).length })) : [];
      if (isTalk) {
        if (s.mstStat === 'todo') groups = groups.filter(x => x.k < x.n); else if (s.mstStat === 'done') groups = groups.filter(x => x.k > 0);
        if (s.mstStat) all = groups.reduce((a, x) => a.concat(x.g), []);
      } else if (s.mstStat === 'todo') all = all.filter(r => !done[r[0]]); else if (s.mstStat === 'done') all = all.filter(r => !!done[r[0]]);
      this._mstFiltered = all;   // 「全部勾完」只勾目前篩選範圍內的
      // 篩選籤
      out.mstViewChips = [{ v: 'talk', n: '對話清單' }, { v: 'fix', n: '家具檢視' }].map(c => Object.assign(c, chip((s.mstView || 'talk') === c.v)));
      out.mstUnitChips = [{ v: '', n: '全部' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n }))).map(c => Object.assign(c, chip(s.mstUnit === c.v, c.v ? this.UNITS[c.v].c : '')));
      const charIds = s.mstUnit ? UNIT_CHARS[s.mstUnit] : [].concat.apply([], this.UNIT_OF.map(u => UNIT_CHARS[u]));
      out.mstCharChips = [{ v: 0, n: '全部' }].concat(charIds.map(c => ({ v: c, n: short(c) }))).map(c => Object.assign(c, chip(s.mstChar === c.v, c.v ? this.CHARA_COLOR[c.v] : '')));
      out.mstStatChips = [{ v: '', n: '全部' }, { v: 'todo', n: '還沒看' }, { v: 'done', n: '已看過' }].map(c => Object.assign(c, chip(s.mstStat === c.v, 'var(--accent-deep)')));
      out.mstKindChips = KINDS.map(([v, n]) => Object.assign({ v, n }, chip(s.mstKind === v, 'var(--accent-deep)')));
      out.mstIsTalk = isTalk; out.mstIsFix = !isTalk;
      // 進度
      const doneN = rows0.filter(r => done[r[0]]).length, fDone = all.filter(r => done[r[0]]).length;
      out.mstTotal = this.n(rows0.length); out.mstDoneN = this.n(doneN);
      out.mstPct = rows0.length ? Math.round(doneN * 100 / rows0.length) + '%' : '0%';
      out.mstFiltered = all.length !== rows0.length ? '（篩選中：' + this.n(fDone) + ' / ' + this.n(all.length) + '）' : '';
      const charChip = c => ({ id: c, n: short(c), c: this.CHARA_COLOR[c] || '#888', img: this.ASSET + '/character/character_sd_l/chr_sp_' + c + '.webp' });
      if (isTalk) {
        out.mstRows = page(groups, 60).map(x => {
          const r = x.g[0], dn = x.k === x.n, many = x.n > 1, names = r[1].map(short).join(' · ');
          return { id: r[0], ids: x.g.map(y => y[0]).join(','), many, prog: this.n(x.k) + ' / ' + this.n(x.n) + ' 則', left: many && !dn, some: many && x.k > 0, allBtn: dn ? '取消全部' : '全部勾完',
            checked: dn ? 'true' : x.k ? 'mixed' : 'false', mark: dn ? '✓' : x.k ? '–' : '', ckLabel: '已看過：' + names, chars: r[1].map(charChip), names,
            anyFix: r[2].filter(c => c[0] === 'f').length > 1,
            conds: r[2].map(c => { const f = c[0] === 'f'; return { t: condText(c), isFix: f, notFix: !f, fid: f ? c[1] : 0, own: f && !!own[c[1]], img: f && fixMap[c[1]] ? this.fixImg(fixMap[c[1]]) : '' }; }),
            bg: dn ? 'color-mix(in oklab,var(--accent) 9%,var(--card))' : 'var(--card)', op: dn ? '.66' : '1', cur: many ? 'default' : 'pointer',
            boxBg: dn ? 'var(--cta)' : 'var(--card-2)', boxFg: dn ? '#fff' : 'var(--text-2)', boxBd: dn ? 'var(--cta)' : 'var(--border-2)' };
        });
        out.mstFixRows = [];
      } else {
        // 家具檢視：依「解鎖條件」彙整還沒看完的對話；家具以外的條件各自成一列。need＝還沒看、也還沒被其他家具解鎖的則數
        const g = {};
        all.forEach(r => { const sat = this.mstSat(r); r[2].forEach(c => {
          const key = c[0] + ':' + c[1]; const e = g[key] || (g[key] = { key, kind: c[0], fid: c[0] === 'f' ? c[1] : 0, total: 0, todo: 0, need: 0, chars: {} });
          e.total++; if (!done[r[0]]) { e.todo++; if (!sat) e.need++; r[1].forEach(cid => { e.chars[cid] = 1; }); }
        }); });
        let list = Object.values(g);
        if (s.mstOwnF === 'no') list = list.filter(e => e.kind !== 'f' || !own[e.fid]); else if (s.mstOwnF === 'yes') list = list.filter(e => e.kind === 'f' && own[e.fid]);
        // 還沒看完的在前；家具在前（非家具的條件沒辦法靠製作完成）；做了能多解鎖的在前；缺越多越前
        const has = e => e.kind === 'f' && (own[e.fid] ? 2 : e.need ? 0 : 1);
        list.sort((a, b) => ((b.todo > 0) - (a.todo > 0)) || ((a.kind === 'f' ? 0 : 1) - (b.kind === 'f' ? 0 : 1)) || (has(a) - has(b)) || (b.need - a.need) || (b.todo - a.todo) || (a.fid - b.fid));
        out.mstOwnChips = [{ v: '', n: '全部家具' }, { v: 'no', n: '未擁有' }, { v: 'yes', n: '已擁有' }].map(c => Object.assign(c, chip(s.mstOwnF === c.v, 'var(--accent-deep)')));
        const lack = this.mstLack(all);
        out.mstFixSummary = lack ? ('還缺 ' + this.n(lack.n) + ' 件家具（可解鎖 ' + this.n(lack.talks) + ' 則對話）') : '';
        this._dbNav = { kind: 'fix', ids: list.filter(e => e.kind === 'f').map(e => e.fid) };
        out.mstFixRows = page(list, 40).map(e => {
          const isF = e.kind === 'f', r = isF ? fixMap[e.fid] : null, isOwn = isF && !!own[e.fid], clear = e.todo === 0, cs = Object.keys(e.chars).map(Number).sort((a, b) => a - b);
          const cost = r ? r[10].map(x => { const m = (F && F.mats[x[0]]) || ['素材 #' + x[0], '', '']; return { id: x[0], n: m[0], q: '×' + x[1], img: m[1] ? this.ASSET + '/mysekai/thumbnail/material/' + m[1] + '.webp' : '' }; }) : [];
          return { key: e.key, fid: e.fid, isFix: isF, name: isF ? fixName(e.fid) : condText([e.kind, e.key.split(':')[1]]).replace(/^(看過劇情|天氣)：/, '$1 · '),
            img: r ? this.fixImg(r) : '', hasImg: !!r,
            todo: e.todo, total: e.total, count: clear ? '全部看完（' + e.total + ' 則）' : '還有 ' + e.todo + ' / ' + e.total + ' 則',
            countFg: clear ? 'var(--accent-deep)' : 'var(--ink)', alt: !isF || isOwn || clear ? '' : this.freeBpSet().has(e.fid) ? '不用藍圖' : !e.need ? '已可用其他家具解鎖' : '',   // 免藍圖家具在 mstSat 視同已擁有，不能說成「其他家具」
            chars: cs.slice(0, 10).map(charChip), more: cs.length > 10 ? '＋' + (cs.length - 10) : '',
            isOwn, ownBtn: isOwn ? '已擁有 ✓' : '標記已擁有', ownBg: isOwn ? 'var(--cta)' : 'var(--card-2)', ownFg: isOwn ? '#fff' : 'var(--text-2)', ownBd: isOwn ? 'var(--cta)' : 'var(--border)',
            allBtn: clear ? '取消全部勾選' : '全部勾完', cost, hasCost: cost.length > 0, noCraft: !!r && !r[10].length && !r[12] ? '無法自行製作' : '',
            op: clear ? '.6' : '1' };
        });
        out.mstRows = [];
      }
      const r = F && pick('fix') != null ? fixMap[pick('fix')] : null;
      if (!r) return null;
      const on = !!own[r[0]];
      return Object.assign(this.fixDetail(F, r), { own: { id: r[0], on, t: on ? '已擁有 ✓' : '標記已擁有', bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text)', bd: on ? 'var(--cta)' : 'var(--border)' } });
    },
    mstH() {
      const saveDone = o => this.mstSave('mstDone', 'sekai-mst-done', o);
      const markAll = ids => {
        const done = Object.assign({}, this.state.mstDone || {}), allDone = ids.every(i => done[i]), before = Object.assign({}, done);
        ids.forEach(i => { if (allDone) delete done[i]; else done[i] = 1; });
        saveDone(done);
        // 一次改很多則，給 5 秒「復原」
        if (ids.length > 1) this._toastUndo(allDone ? '已取消 ' + ids.length + ' 則的勾選' : '已勾選 ' + ids.length + ' 則對話', () => saveDone(before));
      };
      const idsOf = e => String(e.currentTarget.dataset.ids || '').split(',').map(Number).filter(Boolean);
      return {
        // 整張卡可點的只有單則；同角色同條件有好幾則的那種用卡片裡的「−1／＋1／全部勾完」
        onMstToggle: e => { const ids = idsOf(e); if (ids.length === 1) markAll(ids); },
        onMstStep: e => {
          e.stopPropagation();
          const ids = idsOf(e), up = e.currentTarget.dataset.d === '1', done = Object.assign({}, this.state.mstDone || {});
          const L = ids.filter(i => up ? !done[i] : done[i]), id = up ? L[0] : L[L.length - 1]; if (!id) return;
          if (up) done[id] = 1; else delete done[id];
          saveDone(done);
        },
        onMstAll: e => { e.stopPropagation(); markAll(idsOf(e)); },
        onMstOwn: e => { e.stopPropagation(); const id = +e.currentTarget.dataset.id, o = Object.assign({}, this.state.mstOwn || {}); if (o[id]) delete o[id]; else o[id] = 1; this.mstSave('mstOwn', 'sekai-mst-own', o); },
        onMstFix: e => { e.stopPropagation(); this.setState({ dbPick: { kind: 'fix', id: +e.currentTarget.dataset.id } }); },
        onMstDoneAll: e => {
          e.stopPropagation();
          const key = e.currentTarget.dataset.key, d = this.state.mst; if (!d || !key) return;
          const [k, v] = key.split(':');
          markAll((this._mstFiltered || d.rows).filter(r => r[2].some(c => c[0] === k && String(c[1]) === v)).map(r => r[0]));
        },
        onMstClear: () => { if (!confirm('清除這台裝置上「豆森對話」的全部勾選與家具擁有紀錄？')) return; const d0 = this.state.mstDone || {}, o0 = this.state.mstOwn || {}; saveDone({}); this.mstSave('mstOwn', 'sekai-mst-own', {}); this._toastUndo('已清除', () => { saveDone(d0); this.mstSave('mstOwn', 'sekai-mst-own', o0); }, 8000); },
      };
    },
  };
}
