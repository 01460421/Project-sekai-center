/* WL3 專區：World Link 3 一頁看完。資料在 data/wl3-zone.js（tools/build-wl3-zone.py 每天從活動資料、榜線資料庫與 WL3 計算器的規則表挑出來）。
   這頁本身不算東西：時程、榜線、限定卡、規則與滿配加成都是建好的數字，這裡只負責「依伺服器挑時間、排版、連到對應的工具」。
   台服：master 已經有的那幾期用正式時間，其他照排程預測（日服同一時刻加 lagH 小時）並標「預估」；日服：日服 master 的時間。 */
const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];   // 與 cards-index.js 相同順序
const KEY = 'sekai-wl3zone';

export function wzMembers() {
  return {
    wzInit() {
      if (this.state.wzReady) return;
      import(scData('wl3-zone.js')).then(m => {
        this._wz = m.WL3Z;
        let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
        this.setState({ wzReady: true, wz: Object.assign({ tier: 1000 }, saved || {}) });
      }).catch(() => this.setState({ wzErr: 'WL3 專區的資料載入失敗，請檢查網路後重試。' }));
    },
    wzSet(patch) {
      const wz = Object.assign({}, this.state.wz, patch);
      try { localStorage.setItem(KEY, JSON.stringify(wz)); } catch (e) {}
      this.setState({ wz });
    },
    wzVals(s) {
      if (!s.wzReady || !this._wz) return { wzOn: false };
      const key = (s.mobile ? 'm' : 'd') + (s.lang || '') + (s.i18nV || '') + this.SRV + JSON.stringify(s.wz) + (s.gachas || []).length + Math.floor(Date.now() / 60000);
      if (this._wzKey === key && this._wzOut) return this._wzOut;
      const Z = this._wz, jp = this.SRV === 'jp', now = Date.now(), out = { wzOn: true };
      const jpName = s.lang === 'ja' || s.lang === 'en' || jp;   // 日文、英文介面與日服模式用日服原名
      const T = e => (jp ? e.jpT : e.twT), CT = c => (jp ? [c[2], c[3]] : [c[4], c[5]]);
      const p2 = n => String(n).padStart(2, '0');
      // 全站統一：台服顯示台服時間（UTC+8）、日服顯示日本時間（UTC+9），不跟著裝置時區跑（排程預測頁同一套）
      const TZ = (jp ? 9 : 8) * 3600000, Z8 = t => new Date(t + TZ);
      const fdt = t => { const d = Z8(t); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); };
      const fd = t => { const d = Z8(t); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
      const fmd = t => { const d = Z8(t); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); };
      const fdy = t => { const d = Z8(t); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
      const fdyJ = t => fdy(t + (9 * 3600000 - TZ));   // 標「日服」的日期一律日本時間：台服模式下以前拿台服時區去換日服的時刻
      const tzN = jp ? '日本時間' : '台服時間';
      const nm = e => (jpName || !e.tw ? e.jp : e.tw);
      const chip = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
      const evTag = e => (e.fin ? '終章' : '第 ' + e.part + ' 期');
      const wan = v => (v == null ? '—' : (v >= 1e8 ? (v / 1e8).toFixed(2) + ' 億' : Math.round(v / 1e4).toLocaleString() + ' 萬'));
      const charN = c => this.charShort(c) || '#' + c;
      const E = Z.events, first = E[0], last = E[E.length - 1];

      /* ---- 狀態：還沒開始（倒數）／進行中（哪一期哪一章）／已結束 ---- */
      const st = T(first)[0], en = T(last)[1];
      const curE = E.find(e => T(e)[0] <= now && now <= T(e)[1]);
      const curC = curE ? curE.ch.find(c => CT(c)[0] <= now && now <= CT(c)[1] && c[1]) : null;
      const srvN = jp ? '日服' : '台服';
      out.wzStateSub = '';   // 主標太長會斷成三行：日期、時區、是否公布放副標
      if (now < st) {
        const days = Math.ceil((st - now) / 86400000);
        out.wzState = this.tl(srvN + ' WL3 第一期') + (this.state.lang === 'en' ? ': ' : '：') + this.tl(nm(first));   // 英日介面：前綴與活動名分開翻（活動名換日服原名）
        out.wzStateSub = fdt(st) + ' 開跑（' + tzN + '）' + (!jp && first.twOff ? ' · 已公布' : !jp ? ' · 預估' : '');
        out.wzCount = '還有 ' + days + ' 天';
      } else if (curE) {
        out.wzState = '進行中：' + evTag(curE) + '「' + nm(curE) + '」' + (curC ? '第 ' + curC[0] + ' 章 · ' + charN(curC[1]) + '（到 ' + fdt(CT(curC)[1]) + '）' : '（到 ' + fdt(T(curE)[1]) + '）');
        out.wzCount = '';
      } else if (now > en) {
        out.wzState = srvN + ' WL3 已在 ' + fdy(en) + ' 全部結束；下面是完整的時程、榜線與限定卡。';
        out.wzCount = '';
      } else {
        const nx = E.find(e => T(e)[0] > now);
        out.wzState = '兩期之間：下一期' + (nx ? '「' + nm(nx) + '」' + fdt(T(nx)[0]) + ' 開跑' : '');
        out.wzCount = nx ? '還有 ' + Math.ceil((T(nx)[0] - now) / 86400000) + ' 天' : '';
      }
      out.wzHasCount = !!out.wzCount;
      out.wzLive = !!curE;
      // 只有台服 master 已排的期數算「已公布」，其餘是預測，講清楚
      const offN = E.filter(e => e.twOff).length;
      out.wzRange = srvN + ' ' + fdy(st) + ' – ' + fdy(en) + (jp ? '' : (offN >= E.length ? '（全部已公布）' : offN ? '（第 ' + (offN + 1) + ' 期起為預測）' : '（預測：日服加一年）'));
      out.wzTzNote = jp ? '時間是日本時間（UTC+9）。' : '時間是台服時間（UTC+8）；台服 master 還沒有的期數照「日服同一時刻加一年」推估，逐期回測命中率見排程預測頁。';

      /* ---- 重點數字 ---- */
      const ch1 = E.find(e => !e.fin) || first, fin = E.find(e => e.fin) || last;
      const nCh = E.reduce((a, e) => a + e.ch.filter(c => c[1]).length, 0);
      out.wzStats = [
        { k: '期數', v: E.length + ' 期 · ' + nCh + ' 章' },
        { k: '總合力上限', v: ch1.cap ? this.n(ch1.cap) : '—' },
        { k: '後排支援隊', v: Z.supN + ' 張' },
        { k: '章節活動加成上限', v: ch1.bAll + '%', n: '主隊 ' + ch1.bMain + '＋後排 ' + ch1.bSup },
        { k: '終章活動加成上限', v: fin.bAll + '%', n: '主隊 ' + fin.bMain + '＋後排 ' + fin.bSup },
      ];

      /* ---- 時程 ---- */
      const hm = t => { const d = Z8(t); return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()); };
      /* 各章的開始、結束時刻都一樣就只在區塊頂端寫一次，每章只留日期 */
      const allC = E.reduce((a, e) => a.concat(e.ch.filter(c => c[1]).map(CT)), []), h0 = allC.length ? hm(allC[0][0]) : '', h1 = allC.length ? hm(allC[0][1]) : '';
      const sameH = allC.length > 0 && allC.every(x => hm(x[0]) === h0 && hm(x[1]) === h1), fdc = sameH ? fd : fmd;
      out.wzChHour = sameH ? '每章 ' + h0 + ' 開始，最後一天 ' + h1 + ' 結束。' : '';
      const openE = curE || E.find(e => T(e)[0] > now);   // 手機只展開進行中或下一期
      out.wzEvents = E.map(e => {
        const [a, b] = T(e), on = a <= now && now <= b, done = now > b;
        return {
          id: String(e.id), tag: evTag(e), name: nm(e), sub: !jpName && e.tw && e.tw !== e.jp ? e.jp : '', hasSub: false,
          logo: this.ASSET + '/event/' + e.abn + '/logo/logo.webp',
          open: !s.mobile || e === openE,
          when: sameH && hm(a) === h0 && hm(b) === h1 ? fdy(a) + ' – ' + fd(b) : fdt(a) + ' – ' + fdt(b), whenTag: jp ? '日服' : (e.twOff ? '台服公布' : '台服預估'),
          other: jp ? '' : '日服 ' + fdyJ(e.jpT[0]) + ' – ' + fdyJ(e.jpT[1]),
          st: on ? '進行中' : done ? '已結束' : '還沒開始', stC: on ? '#3ec49a' : done ? 'var(--text-3)' : 'var(--accent-deep)',
          hasInfo: jp || e.twOff,
          infoPatch: JSON.stringify({ eiId: e.id }),
          chs: e.ch.filter(c => c[1]).map(c => {
            const [ca, cb] = CT(c), cOn = ca <= now && now <= cb;
            return { n: charN(c[1]), img: this.charaSd(c[1]), no: '第 ' + c[0] + ' 章', d: fdc(ca) + ' – ' + fdc(cb), c: this.CHARA_COLOR[c[1]] || 'var(--border)', on: cOn, bd: cOn ? '2px solid #3ec49a' : '1px solid var(--border)' };
          }),
          isFin: e.fin,
          finNote: e.fin ? '終章不分章節，26 位角色一起；排名報酬看你終章期間最常用的隊長是誰。' : '',
        };
      });
      out.wzEvents.forEach(x => { x.hasSub = !!x.sub; x.hasChs = x.chs.length > 0; });

      /* ---- 規則與滿配（數字都來自 master，跟 WL3 計算器同一份規則表） ---- */
      const shu = Object.entries(fin.shuffle || {}).sort((a, b) => a[0] - b[0]);
      const sp = Z.sup;
      const pz = v => '+' + v + '%', each = v => pz(v) + '／張';
      out.wzRules = [
        { k: '總合力上限', v: ch1.cap ? this.n(ch1.cap) : '—', p: 'wl3pow', rows: [], n: '每期相同，超過的綜合力不計分。' },
        { k: '章節：主隊', v: pz(ch1.bMain), p: 'wl3pow', rows: [['本期章節角色', each(ch1.cb)], ['本期活動卡', each(ch1.ec)], ['★4 專精 5', each(Z.rar4)], ['五種屬性', pz(Z.attr5)]] },
        { k: '後排支援隊', v: pz(ch1.bSup), p: 'wlsup', rows: [['本章角色 ★4', each(sp.spec)], ['專精 5', each(sp.mr)], ['技能 Lv4', each(sp.sl)], ['WL1、WL2 限定卡', '再 ' + each(20)]], n: '共 ' + Z.supN + ' 張；當期活動卡不能放後排。' },
        { k: '終章：主隊', v: pz(fin.bMain), p: 'wl3pow', rows: [['WL3 限定卡' + (fin.limMax == null ? '' : '（最多 ' + fin.limMax + ' 張）'), each(fin.ec)], ['全角色', each(fin.cb)], ['★4 專精 5', each(Z.rar4)], ['五種屬性', pz(Z.attr5)]]
          .concat(shu.length ? [[shu.map(x => x[0]).join('／') + ' 個團體', '+' + shu.map(x => x[1]).join('／') + '%']] : []).concat([['隊長是限定卡', pz(fin.lead)], ['主稱號', pz(fin.title)]]), n: shu.length ? 'VS 卡算 VIRTUAL SINGER 一團。' : '' },
        { k: '終章：上限', v: (fin.skill != null ? '技能 +' + fin.skill + '%' : '') + (fin.doll != null ? ' · 玩偶 ' + fin.doll + '%' : ''), p: 'deckpro', rows: [], n: '單張卡的技能效果與玩偶綜合力加成的上限；玩偶平常 10%。' },
        { k: '活動加成上限', v: ch1.bAll + '%／' + fin.bAll + '%', p: 'wl3pow', rows: [['章節', '主隊 ' + ch1.bMain + '＋後排 ' + ch1.bSup], ['終章', '主隊 ' + fin.bMain + '＋後排 ' + fin.bSup]] },
      ].map(r => Object.assign(r, { rows: r.rows.map(([k, v]) => ({ k, v })), hasRows: r.rows.length > 0, n: r.n || '' }));

      /* ---- 日服最終榜線 ---- */
      const tiers = Z.tiers, ti = Math.max(0, tiers.indexOf(+(s.wz && s.wz.tier) || 1000));
      // 選中的分段用實心主色＋白字，並給 aria-pressed（以前只靠一點底色差）
      out.wzTiers = tiers.map(t => Object.assign({ v: String(t), n: 'T' + t.toLocaleString(), on: t === tiers[ti] }, t === tiers[ti] ? { bg: 'var(--accent-solid)', fg: 'var(--on-accent)', bd: 'transparent' } : chip(false)));
      out.wzTierN = 'T' + tiers[ti].toLocaleString();
      out.wzBorders = E.map(e => ({
        tag: evTag(e), name: nm(e), main: wan((e.main || [])[ti]),
        rows: e.ch.filter(c => c[1]).map(c => ({ n: charN(c[1]), img: this.charaSd(c[1]), no: '第 ' + c[0] + ' 章', v: wan((c[6] || [])[ti]) })),
      }));
      out.wzBorders.forEach(x => { x.hasRows = x.rows.length > 0; });
      out.wzBorderNote = '日服每一章（章節榜）與整期（總榜）的最終榜線，資料來自本站的日服榜線資料庫。日服人數較多，台服榜線通常較低，只能當量級參考；台服歷屆數字看「WL 榜線資料庫」，開跑後即時榜線看「WL 個榜」。';

      /* ---- WL3 限定卡 ---- */
      const evTagById = {}; E.forEach(e => { evTagById[e.id] = evTag(e); });
      out.wzCards = Z.cards.map(c => {
        const at = (this.SM_ATTR || {})[ATTRS[c[2]]] || ['', 'var(--text-3)'];
        return { id: c[0], img: this.cardImg(c[3], 4), name: (jpName || !c[5]) ? c[4] : c[5], jpOnly: !jpName && !c[5], ch: charN(c[1]), at: at[0], atC: at[1], atIc: this.attrIc(ATTRS[c[2]]), ev: evTagById[c[6]] || '' };
      });
      /* 台服還沒有中文名的卡寫日文原名：不逐張標，寫在區塊頂端一次 */
      const jpEv = E.filter(e => Z.cards.some(c => c[6] === e.id && !c[5])), hasTw = Z.cards.some(c => c[5]), j0 = E.indexOf(jpEv[0]);
      const tail = jpEv.length && E.every((e, i) => { const own = Z.cards.filter(c => c[6] === e.id); return i < j0 ? own.every(c => c[5]) : own.every(c => !c[5]); });
      out.wzCardJp = jpName || !jpEv.length ? '' : !hasTw ? '卡名為日服原名' : tail ? '第 ' + jpEv[0].part + ' 期起為日服原名' : '台服未推出的為日服原名';
      out.wzCardT = 'WL3 限定卡 · ' + Z.cards.length + ' 張';
      out.wzCardNote = '各章的活動卡就是 WL3 限定卡：章節期間是本期活動卡（+' + ch1.ec + '%），終章 26 張一起當限定卡（每張 +' + fin.ec + '%）。下一屆 WL 時，它們在後排會再多 +20。';

      /* ---- 相關卡池（台服預測卡池表裡掛在 WL3 期數的池） ---- */
      const ids = new Set(E.map(e => String(e.id)));
      const pools = (s.gachas || []).filter(g => g.eid && ids.has(String(g.eid)) && /World Link/.test(g.t || ''));
      // 試算表備註（「可井WL1、WL2卡片 僅會出現…」）整理成通順的句子；類型用顯示名稱
      const poolNote = t => String(t || '').replace(/可井\s*/g, '天井可兌換 ').replace(/\s*僅會出現\s*/g, '；卡池只會出現 ').replace(/\s+/g, ' ').trim();
      out.wzPools = pools.map(g => ({ n: g.n || '', t: this.tone(g.t).label, d: (g.s || '') + ' – ' + (g.e || ''), ch: g.ch || '', note: poolNote(g.note), hasNote: !!g.note, patch: JSON.stringify({ gachaGid: g.id }) }));
      out.wzHasPools = out.wzPools.length > 0;
      out.wzPoolNote = jp ? '' : '台服卡池是預測時間（照日服同一天加一年），目前排到 ' + ((s.gachas || []).reduce((m, g) => (g.s && g.s > m ? g.s : m), '') || '—') + ' 開始的池。';   // 用開始日：常駐池的結束日寫 2099

      out.wzPRank = JSON.stringify({ rankTab: 'wl' }); out.wzPBdb = JSON.stringify({ bdbWL: true }); 
      const TQ = 'World Link 怎麼配隊伍';
      out.wzPTut = JSON.stringify({ tq: TQ, tcat: 'all', tOpen: { ['adv::' + TQ]: 1 } });
      /* WL 個榜沒有進行中的期數時沒有資料：排到最後、變淡、寫開放日 */
      const nxE = E.find(e => T(e)[0] > now);
      out.wzRankOff = !curE; out.wzRankOffT = nxE ? fd(T(nxE)[0]) + ' 開放' : '目前沒有進行中的期數';
      this._wzKey = key; this._wzOut = out;
      return out;
    },
    wzHandlers() {
      return {
        onWzTier: e => this.wzSet({ tier: +e.currentTarget.dataset.v || 1000 }),
        /* 連到別頁並帶狀態（活動資料的期數、榜線資料庫切到 WL、排名切到 WL 個榜、卡池選定那一池） */
        onWzGo: e => {
          const d = e.currentTarget.dataset; let patch = {};
          try { patch = JSON.parse(d.patch || '{}') || {}; } catch (err) {}
          if (Object.keys(patch).length) this.setState(patch);
          if (d.p) this.go(d.p);
        },
      };
    },
  };
}
