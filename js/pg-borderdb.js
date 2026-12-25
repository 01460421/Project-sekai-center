/* ---------- 頁面模組：榜線資料庫（page=borderdb） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：歷代榜線表（篩選、排序、分頁）、WL 交換所規劃，
   以及 templates/border-db.html 的處理函式。資料（BORDERS_DB）仍由 app.js 的 loadBorderDB 在 go() 進頁時開始抓。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function pgBorderdbMembers() {
  return {
    pgBorderdbVals(s, _L) {
      const { chip } = _L;
      return {
        /* WL 交換所規劃（good果汁）：徽章要花在哪，先看總需求再決定 */
        ...(() => {
          const DB = (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
          const ex = DB && DB.exchange && Object.keys(DB.exchange).length ? DB.exchange : null;   // 日服版沒有交換所規劃表
          if (!ex) return { exOn: false, exSecs: [], exTurnChips: [], exTotal: '', exChChips: [] };
          const turns = Object.keys(ex).sort();
          const cur = ex[s.exTurn] ? s.exTurn : turns[turns.length - 1];
          const secs = ex[cur] || [];
          // 表上每屆都列滿 6 個章節交換所，但實際章節數各場不同：
          //   WL2 —— OC 團 4 章、V 家 6 章
          //   WL3 —— 5 章，其中 3.2 是 6 章
          //   終章 —— 只有一個交換所，不需要規劃，所以不列在選項裡
          // 這種差異沒辦法從表本身推出來，讓使用者選才不會給出誤導的總需求。
          const CH_OPTS = {
            WL2: [[4, 'OC 團 4 章'], [6, 'V 家 6 章']],
            WL3: [[5, '5 章'], [6, '3.2 版 6 章']],
          };
          const opts = CH_OPTS[cur] || [[4, '4 章'], [6, '6 章']];
          const chapters = opts.some(o => o[0] === +s.exCh) ? +s.exCh : opts[0][0];
          let total = 0, chSeen = 0;
          secs.forEach(sec => {
            const isCh = /章節/.test(sec.title);
            if (isCh) { chSeen++; if (chapters && chSeen > chapters) return; }   // 超出實際章節數的不計
            sec.items.forEach(it => { total += (it.cost || 0) * (it.max || 0); });
          });
          return {
            exOn: true,
            exTurnChips: turns.map(v => Object.assign({ v, n: v },
              chip(v === cur, 'var(--cta)'), { fg: v === cur ? '#fff' : 'var(--text)' })),
            exTotal: '全部換滿需 ' + this.n(total) + ' 徽章（綜合 ＋ ' + chapters + ' 章）',
            exChChips: opts.map(([v, n]) =>
              Object.assign({ v: String(v), n }, chip(chapters === v, 'var(--cta)'),
                { fg: chapters === v ? '#fff' : 'var(--text)' })),
            // 各章節交換所品項完全一樣時只列一張「每章交換所 × N 章」（以前同一張卡重複 6 次）
            exSecs: (() => { const chs = secs.filter(x => /章節/.test(x.title)), sig = x => JSON.stringify(x.items.map(it => [it.n, it.cost, it.max]));
              const same = chs.length > 1 && chs.every(x => sig(x) === sig(chs[0]));
              return same ? secs.filter(x => !/章節/.test(x.title) || x === chs[0]).map(x => x === chs[0] ? Object.assign({}, x, { title: '每章交換所（× ' + chapters + ' 章）', mult: chapters }) : x) : secs; })().map((sec, si, arr) => ({
              title: sec.title,
              // 這屆沒有的章節仍列出來（原表就有），但標灰並註明不計入總需求
              dim: /章節/.test(sec.title) && chapters
                && secs.slice(0, si + 1).filter(x => /章節/.test(x.title)).length > chapters,
              sub: sec.items.length + ' 項 · ' + this.n(sec.items.reduce((a, it) => a + (it.cost || 0) * (it.max || 0), 0)) + ' 徽章' + (sec.mult ? '／章，共 ' + this.n(sec.items.reduce((a, it) => a + (it.cost || 0) * (it.max || 0), 0) * sec.mult) + ' 徽章' : ''),
              op: (!sec.mult && /章節/.test(sec.title) && chapters
                && arr.slice(0, si + 1).filter(x => /章節/.test(x.title)).length > chapters) ? '.42' : '1',
              items: sec.items.map(it => ({
                // 原表的「(角色)」是佔位字：改成「該章角色」，括號換全形
                n: String(it.n || '').replace(/\(角色\)/g, '該章角色').replace(/\(/g, '（').replace(/\)/g, '）'),
                cost: it.cost != null ? this.n(it.cost) : '—',
                max: it.max != null ? ('×' + it.max) : '',
                sum: (it.cost && it.max) ? this.n(it.cost * it.max) : '—',
              })),
            })),
          };
        })(),
        ...(() => {
          const DB = (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
          const base = { bdbBusy: !s.bdbReady && !s.bdbErr, bdbErrMsg: s.bdbErr, bdbOn: false,
                         bdbRows: [], bdbTierChips: [], bdbTypeChips: [], bdbUnitChips: [],
                         bdbDayChips: [], bdbAttrChips: [], bdbSortChips: [], bdbStats: [],
                         bdbCount: '', bdbMoreBtn: false, bdbMoreN: 0, bdbCols: '', bdbMinW: '',
                         bdbWLChips: [], bdbSrcNote: '' };
          if (!DB) return base;
          const isWL = !!s.bdbWL;
          const all = isWL ? (DB.wl || []) : (DB.borders || []);
          const tiers = isWL ? (DB.wlTiers || []) : (DB.tiers || []);
          // 活動一覽補上屬性（榜線總表沒有這欄，靠期數對回去）
          const attrOf = {};
          (DB.events || []).forEach(e => { attrOf[e.id] = e.attr; });
          const uniq = (arr, k) => [...new Set(arr.map(x => (x[k] || '').trim()).filter(Boolean))];
          // 活動一覽有 banner 角（活動角色）；WL 總表的角色在 name 欄
          const charaOf = {};
          (DB.events || []).forEach(e => { charaOf[e.id] = e.chara; });
          // WL 章節榜：「型態」那一排換成第幾屆（WL1／WL2／WL3），可以分開看
          const rows0 = all.map(r => Object.assign({}, r, {
            attr: attrOf[r.id] || '', type: isWL ? r.round || '' : r.type,
            chara: isWL ? (r.name || r.chara || '') : (r.chara || charaOf[r.id] || ''),
          }));
          // 複選：空陣列＝不限；有選就是「任一符合」
          const sel = v => (Array.isArray(v) ? v : (v && v !== 'all' ? [v] : []));
          const anyOf = (list, val) => !list.length || list.indexOf(String(val)) >= 0;
          const fType = sel(s.bdbType), fUnit = sel(s.bdbUnit), fDays = sel(s.bdbDays),
                fAttr = sel(s.bdbAttr), fChara = sel(s.bdbChara);
          const pass = r => anyOf(fType, r.type) && anyOf(fUnit, r.unit)
            && anyOf(fDays, r.days) && anyOf(fAttr, r.attr) && anyOf(fChara, r.chara);
          const hit = rows0.filter(pass);
          const ti = Math.max(0, tiers.indexOf(+s.bdbTier));
          const val = r => (r.t || [])[ti];
          // 排行＝依該段位分數排序（沒有這段紀錄的期數不列、不給名次）；預設按期數新到舊
          const noVal = hit.filter(r => !val(r)).length;
          const sorted = (s.bdbSort === 'score' ? hit.filter(val) : hit.slice()).sort((a, b) =>
            s.bdbSort === 'score' ? ((val(b) || 0) - (val(a) || 0))
              : (parseFloat(b.id) - parseFloat(a.id)));
          const shown = sorted.slice(0, s.bdbN);
          this._bdbNav = sorted.map(r => r.id);   // 依期數跳轉（js/listnav.js）要整份排好的順序
          // 沒限定型態時，統計不算 World Link（3 天的 WL 終章動輒 2 億，和一般活動平均在一起會誤導）
          const statRows = (!isWL && !fType.length) ? hit.filter(r => r.type !== 'World Link') : hit;
          const noWL = statRows.length < hit.length ? '（不含 WL）' : '';   // 列表沒有排除 WL：統計卡的標題寫清楚範圍，才不會跟排行第 1 名對不上
          const scored = statRows.filter(r => val(r)), scores = scored.map(val);
          const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
          const mxR = scored.length ? scored.reduce((a, b) => val(b) > val(a) ? b : a) : null, mnR = scored.length ? scored.reduce((a, b) => val(b) < val(a) ? b : a) : null;
          const unitN = u => u === '/' ? '混活' : u;   // 原表混活寫成「/」
          // 複選 chips：「全部」＝清空該維度；其餘各自可切換，選中的用實心底
          const mkChips = (list, curArr, key, fmt) => {
            const cur = sel(curArr);
            return [{ v: '', n: '全部' }].concat(list.map(x => ({ v: String(x), n: fmt ? fmt(x) : String(x) })))
              .map(x => {
                const on = x.v === '' ? !cur.length : cur.indexOf(x.v) >= 0;
                return Object.assign({}, x, chip(on, 'var(--cta)'),
                  { fg: on ? '#fff' : 'var(--text)', k: key, on: on ? 'true' : 'false' });
              });
          };
          return {
            bdbBusy: false, bdbErrMsg: s.bdbErr, bdbOn: true,
            // 「一般活動」其實也列 WL 的整期榜，改名免得和型態篩選的 World Link 搞混
            bdbWLChips: [{ v: '0', n: '整期榜' }, { v: '1', n: 'WL 章節榜' }]
              .map(x => Object.assign({}, x, chip((s.bdbWL ? '1' : '0') === x.v, 'var(--cta)'),
                { fg: (s.bdbWL ? '1' : '0') === x.v ? '#fff' : 'var(--text)' })),
            bdbTierChips: tiers.map(t => Object.assign({ v: String(t), n: this.tier(t), on: +s.bdbTier === t ? 'true' : 'false' },
              chip(+s.bdbTier === t, 'var(--cta)'), { fg: +s.bdbTier === t ? '#fff' : 'var(--text)' })),
            bdbTypeChips: mkChips(uniq(rows0, 'type'), s.bdbType, 'bdbType'), bdbTypeL: isWL ? '第幾屆' : '活動型態',
            bdbUnitChips: mkChips(uniq(rows0, 'unit'), s.bdbUnit, 'bdbUnit', unitN),
            bdbDayChips: mkChips([...new Set(rows0.map(r => r.days).filter(d => d))].sort((a, b) => a - b),
              s.bdbDays, 'bdbDays', d => d + ' 天'),
            bdbAttrChips: isWL ? [] : mkChips(uniq(rows0, 'attr'), s.bdbAttr, 'bdbAttr'),
            bdbCharaChips: mkChips(uniq(rows0, 'chara').sort(), s.bdbChara, 'bdbChara'),
            // 只剩「全部」或只有一個選項的篩選列整列不顯示（WL 模式的屬性、型態）
            bdbHasType: uniq(rows0, 'type').length > 1, bdbHasAttr: !isWL && uniq(rows0, 'attr').length > 1,
            bdbAnyFilter: (fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length) > 0,
            bdbFoldSum: (fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length) ? '已選 {0} 個'.replace('{0}', fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length) : '',
            bdbFilterHint: (fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length)
              ? '各欄可複選，同欄任一符合即算；「全部」清除該欄' : '各欄可複選（點多個條件）',
            bdbSortChips: [{ v: 'id', n: '依期數' }, { v: 'score', n: '依分數排行' }]
              .map(x => Object.assign({}, x, chip(s.bdbSort === x.v, 'var(--cta)'),
                { fg: s.bdbSort === x.v ? '#fff' : 'var(--text)' })),
            bdbStats: [
              { l: this.tier(+s.bdbTier) + ' 平均', lx: noWL, v: scores.length ? this.short(avg) : '—', sub: scores.length ? (isWL ? scores.length + ' 章簡單平均' : scores.length + ' 期簡單平均') : '' },
              { l: '最高', lx: noWL, v: mxR ? this.short(val(mxR)) : '—', sub: mxR ? '#' + mxR.id + (mxR.days ? ' · ' + mxR.days + ' 天' : '') : '' },
              { l: '最低', lx: noWL, v: mnR ? this.short(val(mnR)) : '—', sub: mnR ? '#' + mnR.id + (mnR.days ? ' · ' + mnR.days + ' 天' : '') : '' },
            ],
            bdbHit: sorted.length > 0, bdbNone: !sorted.length, bdbNoneT: isWL ? '沒有符合條件的章節' : '沒有符合條件的期數',
            bdbNotWL: !isWL,   // WL 時活動欄已寫「WL1 角色」,再開一欄角色是重複的
            bdbCols: s.bdbSort === 'score'
              ? (s.mobile ? '78px minmax(0,1fr) 86px'
                 : (isWL ? '86px minmax(0,1fr) 76px 64px 108px' : '86px minmax(0,1fr) 96px 70px 64px 108px'))
              : (s.mobile ? '52px minmax(0,1fr) 86px'
                 : (isWL ? '58px minmax(0,1fr) 76px 64px 108px' : '58px minmax(0,1fr) 96px 70px 64px 108px')),   // 榜線欄放寬：以前 68px，2 億的數字被切成「200,700,51」
            bdbMinW: s.mobile ? '0' : '600px',
            bdbWide: !s.mobile,
            bdbRows: shown.map((r, i) => ({
              // 排行時也要看得出是哪一期（原本是 1~N 流水號，看不出對應哪場活動）
              rk: '#' + r.id,
              no: s.bdbSort === 'score' ? (i + 1) : 0,
              hasNo: s.bdbSort === 'score',
              // WL 的「活動名稱」欄放的是章節角色，且要標出是第幾屆，否則 176.1 看不出 WL1 還 WL2
              name: isWL ? ((r.round ? r.round + '　' : '') + (r.name || r.chara || '—')) : r.name,
              chara: isWL ? (r.round || '—') : (r.chara || '—'),
              unit: unitN(r.unit || '—'), id: String(r.id), ev: String(parseInt(r.id, 10) || ''), cid: isWL ? String(this.CHARA_ID[r.name] || 0) : '0',
              days: r.days ? r.days + ' 天' : '—', type: r.type || '—',
              sub: [r.days ? r.days + ' 天' : '', unitN(r.unit || ''), isWL ? '' : (r.chara || '')].filter(Boolean).join(' · '),   // 手機收掉的欄位改成名字下的小字
              score: val(r) ? this.n(val(r)) : '—',
              bg: i % 2 ? 'transparent' : 'color-mix(in oklab,var(--accent) 3%,transparent)',
            })),
            bdbCount: isWL ? '符合 ' + hit.length + ' 章，顯示 ' + shown.length + ' 筆' : '符合 ' + hit.length + ' 期，顯示 ' + shown.length + ' 筆',
            bdbMiss: !noVal ? '' : isWL ? '其中 ' + noVal + ' 章無 ' + this.tier(+s.bdbTier) + ' 紀錄' : '其中 ' + noVal + ' 期無 ' + this.tier(+s.bdbTier) + ' 紀錄',
            bdbMoreBtn: sorted.length > s.bdbN,
            bdbMoreN: Math.max(0, sorted.length - s.bdbN),
            bdbSheets: this.SRV !== 'jp',   // 原始表格是台服的，日服不顯示
            bdbSrcNote: this.SRV === 'jp' ? '資料來源：整期榜是 Sekai Viewer 的歷史排名快照，WL 章節榜是 Haruki 日服追蹤器（第 202 期起），每天自動補上新結束的期數。第 87～123 期與 WL1／WL2 各章兩邊都沒有留下資料。' : '資料來源：good果汁的公開表格，由本站定期同步。',
          };
        })(),
        /* 榜線資料庫 */
        // 切換一般/WL 要把篩選全部重置 —— 兩邊的團體、活動長度值域完全不同,
        // 留著舊條件會篩出 0 筆,看起來像壞掉
        onBdbWL: e => this.setState({ bdbWL: e.currentTarget.dataset.v === '1', bdbTier: 100,
          bdbType: [], bdbUnit: [], bdbDays: [], bdbAttr: [], bdbChara: [], bdbSort: 'id', bdbN: 40 }),
        onBdbTier: e => this.setState({ bdbTier: +e.currentTarget.dataset.v }),
        // 複選：空 value＝清空該維度；否則在陣列裡切換
        onBdbFilter: e => {
          const d = e.currentTarget.dataset;
          this.setState(s2 => {
            const cur = Array.isArray(s2[d.k]) ? s2[d.k] : [];
            if (!d.v) return { [d.k]: [], bdbN: 40 };
            const i = cur.indexOf(d.v);
            return { [d.k]: i >= 0 ? cur.filter(x => x !== d.v) : cur.concat(d.v), bdbN: 40 };
          });
        },
        onBdbSort: e => this.setState({ bdbSort: e.currentTarget.dataset.v, bdbN: 40 }),
        onBdbMore: () => this.setState(s2 => ({ bdbN: s2.bdbN + 60 })),
        onExTurn: e => this.setState({ exTurn: e.currentTarget.dataset.v }),
        onExCh: e => this.setState({ exCh: +e.currentTarget.dataset.v }),
        /* 相關連結：關掉目前的視窗、換頁、再套篩選。patch 交給 go() 併進換頁那一筆 setState（排在清掉搜尋與 dbPick 之後）：
           以前是 go() 之後再 setState，但有換頁轉場（View Transitions）時 go() 的換頁晚一拍才套用，會把剛設好的 dbPick 清掉 → 點相關卡片只到卡片圖鑑、沒開那張卡 */
        // 榜線資料庫的列：點了直接看那一期的歷代排名（最終前百＋各段榜線）；WL 章節榜的列直接開那一章，整期榜的列開整期
        onBdbRow: e => { const d = e.currentTarget.dataset, id = d.ev; if (!id) return; this.go('rank'); this.setState({ rankTab: 'past', pastEv: id, pastQuery: '', pastWlCh: +d.c || 0, pastMore: false }); this.loadEvList(); this.loadPast(id); },
        onBdbClear: () => this.setState({ bdbType: [], bdbUnit: [], bdbDays: [], bdbAttr: [], bdbChara: [] }),
      };
    },
  };
}
