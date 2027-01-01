/* ---------- 頁面模組：組隊綜合力與倍率（page=teampower） ----------
   自己排五張卡：每格選卡面、特訓、前後篇、畫布、專精、技能等級、等級；全隊設區域道具（逐項）、MySekai 大門（各團）、玩偶與角色等級（各角色），
   算綜合力（拆成基礎、角色等級、區域道具、大門、玩偶）、每張卡的技能實效值與推隊倍率。
   算式在 js/teampow.js（純函式，跟進階計算的 PowerEngine、WL3 計算器、理論技能倍率表同一套；tests/teampower.mjs 驗算）。
   資料：卡片用現成的 data/cards-index、cards-extra、card-params（台服或日服版），加成表是 tools/build-team-power.py 產的 data/team-power(-jp).js。
   「日服進度」只換這一頁用的資料（預設跟著全站的伺服器設定）。隊伍與加成存在這台瀏覽器（sekai-teampower），分享連結把設定壓進網址 ?tpq=。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgTeampowerMembers() {
  const KEY = 'sekai-teampower';
  const SLOT = () => ({ id: 0, lv: 0, tr: 1, ep: 1, cv: 1, mr: 5, sl: 4 });
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
  const UNIT_N = { light_sound: 'Leo/need', idol: 'MORE MORE JUMP！', street: 'Vivid BAD SQUAD', theme_park: 'Wonderlands×Showtime', school_refusal: '25時、Nightcord見。', piapro: '虛擬歌手' };
  const UNIT_K = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
  const KIND = [['char', '角色道具', '只加那位角色'], ['unit', '團體道具', '加卡片所屬團體；滿 5 張同團時翻倍'], ['vs', '虛擬歌手團體道具', 'VS 卡取這組與支援團體較高的一邊'],
    ['attr', '屬性道具', '加卡片屬性；滿 5 張同色時翻倍'], ['tree', '想いの大樹', '全角色；2 種以上團體再加一份']];
  const DOLL_OPTS = Array.from({ length: 101 }, (_, i) => ({ v: String(i / 10), n: i ? (i / 10).toFixed(1) + '%' : '沒有' }));
  const dec = s => { if (!s) return []; const i = s.indexOf(':'), o = [+s.slice(0, i)]; s.slice(i + 1).split(',').filter(Boolean).forEach(p => { const [d, n] = p.split('x'); for (let k = 0; k < (+n || 1); k++) o.push(o[o.length - 1] + +d); }); return o; };
  /* 句型一次寫完（'第 {0} 格'）：介面詞典照整句翻，不會被拆成一段一段的半句 */
  const fm = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
  const b64e = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64d = s => decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))));
  return {
    /* 第一次進頁：讀這台瀏覽器存的隊伍；網址帶 ?tpq=（分享連結）就用連結裡的 */
    tpInit() {
      if (this.state.tp) return;
      let st = null; try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
      st = this.tpNorm(st || {});
      st.srv = this.SRV === 'jp' ? 'jp' : 'tw';
      let msg = '';
      if (this.state.tpq) {
        try { const o = JSON.parse(b64d(this.state.tpq)); st = this.tpNorm(o); st.srv = o.srv === 'jp' ? 'jp' : o.srv === 'tw' ? 'tw' : st.srv; msg = '已套用分享連結裡的隊伍與加成設定（也存到這台瀏覽器）。'; }
        catch (e) { msg = '分享連結的內容讀不出來，改用這台瀏覽器上次的設定。'; }
      }
      this.state.tp = st;   // 第一次 render 就要有（setState 在 render 期間不能用）；下一輪再寫回 localStorage、清掉網址的 tpq
      setTimeout(() => { this.setState({ tpq: '', tpMsg: msg }); if (msg && !/讀不出來/.test(msg)) this.tpSave(); }, 0);
    },
    tpNorm(o) {
      const slots = Array.from({ length: 5 }, (_, i) => { const x = (o.slots || [])[i]; return x && +x.id ? Object.assign(SLOT(), x, { id: +x.id }) : null; });
      const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      return { slots, area: obj(o.area), gate: obj(o.gate), doll: obj(o.doll), rank: obj(o.rank), fresh: !o.slots };
    },
    tpSave() {
      const t = this.state.tp; if (!t) return;
      try { localStorage.setItem(KEY, JSON.stringify({ slots: t.slots, area: t.area, gate: t.gate, doll: t.doll, rank: t.rank })); } catch (e) {}
    },
    tpSet(patch, ui) {
      const tp = Object.assign({}, this.state.tp, patch, { fresh: false });
      tp.sample = false;
      this.setState(Object.assign({ tp }, ui || {}), () => this.tpSave());
    },
    tpSlot(i, patch) { const slots = this.state.tp.slots.slice(); slots[i] = Object.assign(SLOT(), slots[i] || {}, patch); this.tpSet({ slots }); },
    /* 資料：算式模組＋卡片索引、補充資料、各等級數值、加成表（台服或日服各一組，抓過就留著） */
    tpLoad(srv) {
      const P = this._tpP || (this._tpP = {});
      if (P[srv]) return P[srv];
      const sfx = srv === 'jp' ? '-jp' : '';
      P[srv] = Promise.all([
        this._tpF ? Promise.resolve(this._tpF) : import(new URL('/js/teampow.js?v=ecf4c962fb', location.origin).href),
        import(scData('cards-index' + sfx + '.js')), import(scData('cards-extra' + sfx + '.js')), import(scData('card-params' + sfx + '.js')), import(scData('team-power' + sfx + '.js')),
      ]).then(([F, I, X, C, T]) => {
        this._tpF = F;
        const now = Date.now() / 1000, ex = X.CARD_EXTRA || {};
        const rows = (I.CARDS || []).filter(c => c[9] !== 0 && ex[c[0]] && (srv === 'jp' || !(ex[c[0]][1] > now))).sort((a, b) => b[0] - a[0]);
        const D = { srv, P: T.TP, X: ex, SK: X.SKILLS || {}, PAR: C.CARD_PARAMS || {}, U: I.UNITS || [], A: I.ATTRS || [], rows, by: new Map(rows.map(r => [r[0], r])), chars: I.CHARAS || [], _c: {} };
        (this._tpD || (this._tpD = {}))[srv] = D;
        this.setState({ tpErr: '', tpV: (this.state.tpV || 0) + 1 });
      }, e => { delete P[srv]; if ((this.state.tp || {}).srv === srv) this.setState({ tpErr: '資料載入失敗（' + ((e && e.message) || '原因不明') + '），點此重試' }); });   // 已經切到另一個伺服器就不要把這邊的錯誤蓋上去
      return P[srv];
    },
    /* 卡號 → 算式要的卡片物件（解開各等級數值，留快取） */
    tpCard(D, id) {
      if (D._c[id]) return D._c[id];
      const r = D.by.get(+id); if (!r) return null;
      const x = D.X[r[0]] || [], p = D.PAR[r[0]] || [];
      return (D._c[id] = { id: r[0], ch: r[1], rar: r[2], attr: D.A[r[3]] || '', sup: r[5] >= 0 ? (D.U[r[5]] || '') : '', name: r[7] || '', abn: r[8] || '', auto: r[10] === 1,
        par: [dec(p[0]), dec(p[1]), dec(p[2])], tr: [x[5] || 0, x[6] || 0, x[7] || 0], sk: x[0] || 0, sk2: x[10] || 0 });
    },
    /* 沒存過隊伍：先放最新的 ★4（五位不同角色），一進來就看得到怎麼算 */
    tpSample(D) {
      const seen = new Set(), ids = [];
      for (const r of D.rows) { if (r[2] !== 4 || seen.has(r[1])) continue; seen.add(r[1]); ids.push(r[0]); if (ids.length === 5) break; }
      return ids.map(id => Object.assign(SLOT(), { id }));
    },
    /* 沒自己設過的加成用預設：台服照目前常見的等級（角色道具 Lv17、團體與屬性 Lv15；上限都是 Lv20，卡在夢想水晶球）、日服照 master 上限；大門 Lv40、玩偶 4%、角色等級 100（跟進階計算的預設一樣） */
    tpDefArea(D, it) { const mx = it[5].length; return D.srv === 'jp' ? mx : Math.min(mx, it[3] === 'char' ? 17 : 15); },
    tpCfg(D, t, chars) {
      const P = D.P, area = {}, gate = {}, doll = {}, rank = {};
      P.area.forEach(it => { const v = t.area[it[0]]; area[it[0]] = clamp(v == null || v === '' ? this.tpDefArea(D, it) : +v || 0, 0, it[5].length); });
      P.gates.forEach(g => { const v = t.gate[g[1]]; gate[g[1]] = clamp(v == null || v === '' ? 40 : +v || 0, 0, g[3].length); });
      chars.forEach(ch => {
        const d = t.doll[ch]; doll[ch] = clamp(d == null || d === '' ? 4 : +d || 0, 0, P.dollMax || 10);
        const r = t.rank[ch]; rank[ch] = clamp(Math.round(r == null || r === '' ? 100 : +r || 1), 1, P.rankMax || 999);
      });
      return { area, gate, doll, rank };
    },
    tpImg(c, trained) { return this.ASSET + '/thumbnail/chara/' + c.abn + '_' + (trained && (c.rar === 3 || c.rar === 4) ? 'after_training' : 'normal') + '.webp'; },
    pgTeampowerVals(s) {
      if (s.page !== 'teampower') return {};
      this.tpInit();
      const t = s.tp, srv = t.srv, D = (this._tpD || {})[srv];
      const out = { tpSrvTw: srv === 'tw', tpSrvJp: srv === 'jp', tpMsg: s.tpMsg || '', tpHasMsg: !!s.tpMsg, tpErr: s.tpErr || '', tpErrOn: !!s.tpErr, tpLoading: !D && !s.tpErr, tpOn: !!D };
      out.tpSrvNote = srv === 'jp' ? '日服進度：日服 master 的卡片與加成（含台服還沒有的卡、區域道具 Lv20、大門 Lv70 與想いの大樹）。' : '台服：台服目前上線的卡片與台服 master 的加成表。';
      Object.assign(out, this.tpH());
      /* 有錯誤時不自動重抓：以前失敗 → setState(tpErr) → 重畫 → 這裡又 tpLoad → 再失敗…，斷線時是停不下來的迴圈。
         重試交給「重試」按鈕（onTpRetry）或切換伺服器（onTpSrv 會清掉 tpErr）。 */
      if (!D) { if (!s.tpErr) this.tpLoad(srv); return out; }
      if (this._tpLh !== !!s.langHint) { this._tpLh = !!s.langHint; if (this._tpHero) setTimeout(() => { if (this._tpHero) out.tpHeroRef(this._tpHero); }, 100); }   // 語言提示出現或關掉：固定列的位置跟著變
      const F = this._tpF, P = D.P;
      if (t.fresh && !t.slots.some(Boolean)) { t.slots = this.tpSample(D); t.fresh = false; t.sample = true; }
      const members = t.slots.map(x => { if (!x || !x.id) return null; const c = this.tpCard(D, x.id); return c ? { c, lv: +x.lv || 0, trained: c.auto || !!x.tr, ep: !!x.ep, canvas: !!x.cv, mr: +x.mr || 0, sl: +x.sl || 4 } : null; });
      const chars = [...new Set(members.filter(Boolean).map(m => m.c.ch))];
      const cfg = this.tpCfg(D, t, chars);
      const R = F.tpPower(P, members, cfg), SV = F.tpSkills(P, members, cfg.rank);
      const live = members.map((m, i) => (m ? i : -1)).filter(i => i >= 0);
      const M = F.tpMult(SV, 0);
      const best = live.reduce((b, i) => (SV[i].v > SV[b].v ? i : b), live[0] || 0);
      const pct = v => (Math.round(v * 100) / 100) + '%';
      const nm = ch => this.charShort(ch) || ((D.chars.find(c => c[0] === ch) || [])[1]) || '#' + ch;
      const chOf = members.map(m => (m ? m.c.ch : 0)), dupCh = new Set(chOf.filter((c, i) => c && chOf.indexOf(c) !== i)), bad = dupCh.size > 0;   // 同一位角色放兩張：遊戲裡排不出來，不給總分
      out.tpBad = bad; out.tpSampleOn = !!t.sample;
      out.tpTotal = bad ? '—' : this.n(R.total);
      out.tpMult = bad ? '—' : '×' + M.mult.toFixed(2);
      out.tpEff = bad ? '—' : pct(M.eff);
      /* 數字一變就在固定列顯示差額 2.5 秒 */
      const sum = bad ? null : R.total;
      if (this._tpSum != null && sum != null && sum !== this._tpSum) {
        this._tpDf = sum - this._tpSum; clearTimeout(this._tpDfT);
        this._tpDfT = setTimeout(() => { this._tpDf = 0; if (this.state.page === 'teampower') this.setState({}); }, 2500);
      }
      this._tpSum = sum;
      const df = bad ? 0 : this._tpDf || 0;
      out.tpDiffOn = !!df; out.tpDiff = (df > 0 ? '+' : '−') + this.n(Math.abs(df)); out.tpDiffC = df > 0 ? 'var(--ok)' : 'var(--bad)';
      out.tpNone = !live.length;
      out.tpEffLine = bad ? '' : members[0] ? fm('實效值 ＝ 隊長 {0} ＋ 其他 {1} 張合計 {2} × 0.2', pct(M.lead), live.length - 1, pct(M.rest)) : '第 1 格是隊長，還沒放卡：倍率只算隊員的 × 0.2';
      out.tpBestLead = !bad && live.length > 1 && best !== 0 && SV[best].v > (SV[0] ? SV[0].v : 0) ? fm('把第 {0} 格（{1}，{2}）換成隊長，倍率是 ×{3}。', best + 1, nm(members[best].c.ch), pct(SV[best].v), F.tpMult(SV, best).mult.toFixed(2)) : '';
      out.tpHasBestLead = !!out.tpBestLead;
      const bonus = R.sum.rankB + R.sum.areaB + R.sum.gateB + R.sum.dollB;
      out.tpPartSum = fm('基礎 {0}、加成 +{1}', this.n(R.sum.base), this.n(bonus));
      out.tpStats = [
        { k: '基礎', v: this.n(R.sum.base) }, { k: '角色等級', v: '+' + this.n(R.sum.rankB) }, { k: '區域道具', v: '+' + this.n(R.sum.areaB) },
        { k: 'MySekai 大門', v: '+' + this.n(R.sum.gateB) }, { k: '玩偶', v: '+' + this.n(R.sum.dollB) },
      ];
      out.tpTeamNote = live.length ? (live.length < 5 ? '未滿 5 張，不套用同團、同色翻倍' : (R.T.sameUnit ? fm('全隊同團（{0}）', UNIT_N[R.T.common]) : '混團') + ' · ' + (R.T.sameAttr ? '全隊同色：屬性道具翻倍' : '不同色：屬性道具不翻倍')) : '';
      out.tpDup = bad ? fm('同一位角色不能放兩張：{0}', [...dupCh].map(nm).join('、')) : '';
      const miss = t.slots.map((x, i) => (x && x.id && !members[i] ? i + 1 : 0)).filter(Boolean);
      const missNo = miss.join('、');
      out.tpMiss = !miss.length ? '' : fm(srv === 'tw' ? '第 {0} 格的卡台服還沒有，切到「日服進度」才算得到。' : '第 {0} 格的卡在這份資料裡找不到。', missNo); out.tpHasMiss = !!out.tpMiss;

      /* 五格 */
      out.tpSlots = t.slots.map((x, i) => {
        const m = members[i], p = R.per[i], sv = SV[i], base = { i: String(i), no: String(i + 1), lead: i === 0, notLead: i > 0, open: s.tpPick === i, dup: dupCh.has(chOf[i]) };
        if (!m) return Object.assign(base, { empty: true, has: false, label: !(x && x.id) ? '還沒放卡' : srv === 'tw' ? '台服的資料裡沒有這張卡' : '日服的資料裡沒有這張卡' });
        const c = m.c, canTr = F.tpCanTrain(P, c.rar) && !c.auto, top = F.tpMaxLv(P, c.rar, p.trained);
        const sk = D.SK[F.tpSkillId(c, p.trained)];
        const sl = clamp(+x.sl || 4, 1, 4), at = this.SM_ATTR[c.attr] || ['', ''];
        const parts = sv ? sv.parts : {};
        const skBits = [];
        if (parts.cr) skBits.push(fm('角色等級 +{0}%', parts.cr));
        if (parts.enhUnit) skBits.push(fm('同團 +{0}%', parts.enh));
        if (parts.uc != null) skBits.push(fm('異團 {0} 種 +{1}%', parts.ucN, parts.uc));
        if (parts.ab != null) skBits.push(fm('吸技 +{0}%（取最高的隊友；遊戲為隨機）', parts.ab));
        return Object.assign(base, { empty: false, has: true, img: this.tpImg(c, p.trained), name: c.name || '#' + c.id, ch: nm(c.ch), rar: RAR[c.rar] || '', rarT: !!p.trained, atIc: this.attrIc(c.attr), at: at[0],
          canTr, trOn: p.trained, trNote: c.auto ? '取得即特訓' : '', epOn: !!x.ep, cvOn: !!x.cv,
          mrs: [0, 1, 2, 3, 4, 5].map(v => ({ v: String(v), on: (+x.mr || 0) === v })), sls: [1, 2, 3, 4].map(v => ({ v: String(v), on: sl === v })),
          lv: String(x.lv && +x.lv < top ? +x.lv : 0), lvOpts: [{ v: '0', n: fm('滿級 Lv{0}', top) }].concat(Array.from({ length: top - 1 }, (_, k) => ({ v: String(top - 1 - k), n: 'Lv' + (top - 1 - k) }))),
          adj: [p.trained ? '特訓' : '', fm('專精 {0}', +x.mr || 0), fm('技能 Lv{0}', sl), x.lv && +x.lv < top ? 'Lv' + x.lv : fm('滿級 Lv{0}', top)].filter(Boolean).join(' · '),
          power: this.n(p.total), skill: sv ? pct(sv.v) : '—', skBits: skBits.join(' · '), hasSkBits: skBits.length > 0,
          skName: (p.trained && c.sk2 ? (D.X[c.id] || [])[11] : (D.X[c.id] || [])[9]) || '', skText: sk ? this.skillText(sk, sl, nm(c.ch)) : '' });
      });

      /* 選卡 */
      out.tpPicking = s.tpPick != null && s.tpPick >= 0;
      if (out.tpPicking) {
        const q = String(s.tpQ || '').trim().toLowerCase(), fr = s.tpFr || '', fa = s.tpFa || '', fu = s.tpFu || '';
        const cn = {}; D.chars.forEach(c => { cn[c[0]] = (c[1] + ' ' + (this.charShort(c[0]) || '')).toLowerCase(); });
        const unitOf = r => (r[1] <= 20 ? UNIT_K[F.tpBand(r[1])] : 'vs');
        const list = D.rows.filter(r => (!fr || String(r[2]) === fr) && (!fa || (D.A[r[3]] || '') === fa)
          && (!fu || unitOf(r) === fu || (fu !== 'vs' && r[5] >= 0 && UNIT_K[D.U[r[5]]] === fu))
          && (!q || String(r[0]) === q || (r[7] || '').toLowerCase().includes(q) || (cn[r[1]] || '').includes(q)));
        const N = s.tpN || 48, cur = (t.slots[s.tpPick] || {}).id;
        out.tpPickNo = String(s.tpPick + 1); out.tpQ = s.tpQ || '';
        const cntN = this.n(list.length), showN = this.n(N);
        out.tpPickCnt = list.length > N ? fm('符合 {0} 張，先列 {1} 張', cntN, showN) : fm('符合 {0} 張', cntN);
        out.tpPickList = list.slice(0, N).map(r => {
          const at = chOf.findIndex((c, i) => c === r[1] && i !== s.tpPick);   // 這位角色已經在別格：不給選
          return { id: String(r[0]), img: this.cardImg(r[8], r[2]), name: r[7] || '#' + r[0], sub: at >= 0 ? fm('已在第 {0} 格', at + 1) : nm(r[1]) + ' · ' + (RAR[r[2]] || ''), off: at >= 0, on: r[0] === cur, atIc: this.attrIc(D.A[r[3]] || '') };
        });
        out.tpPickMore = list.length > N; out.tpPickEmpty = !list.length;
        const chip = (k, v, n, extra) => Object.assign({ k, v, n, on: (s[k] || '') === v }, extra || {});
        out.tpRarChips = [chip('tpFr', '', '全部')].concat([4, 9, 3, 2, 1].map(r => chip('tpFr', String(r), RAR[r])));
        out.tpAttrChips = [chip('tpFa', '', '全部', { ic: '' })].concat(['cute', 'cool', 'pure', 'happy', 'mysterious'].map(a => chip('tpFa', a, (this.SM_ATTR[a] || [a])[0], { ic: this.attrIc(a) })));
        out.tpUnitChips = [chip('tpFu', '', '全部')].concat(['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'].map(u => chip('tpFu', u, (this.UNITS[u] || {}).n || u)));
      }

      /* 加成設定 */
      const rel = new Set(F.tpRelevant(P, members));
      const tgt = it => it[3] === 'char' ? nm(it[4]) : it[3] === 'attr' ? (this.SM_ATTR[it[4]] || [it[4]])[0] : it[3] === 'tree' ? '全角色' : (UNIT_N[it[4]] || it[4]);
      const lvOpts = n => Array.from({ length: n + 1 }, (_, i) => ({ v: String(i), n: 'Lv' + i }));
      out.tpAreaGroups = KIND.map(([k, n, note]) => ({ n, note, rows: P.area.filter(it => it[3] === k && rel.has(it[0])).map(it => {
        const lv = cfg.area[it[0]];
        const gain = R.per.reduce((a, p) => a + (p ? (p.items.find(x => x[0] === it[0]) || [0, 0])[1] : 0), 0);
        return { id: String(it[0]), name: it[1], where: it[2] + ' · ' + tgt(it), img: it[10] ? this.ASSET + '/thumbnail/areaitem/' + it[10] + '.webp' : '', atIc: it[3] === 'attr' ? this.attrIc(it[4]) : '', lv: String(lv), opts: lvOpts(it[5].length), pct: lv && gain ? '+' + (Math.round(gain * 100) / 100) + '%' : '—' };
      }) })).filter(g => g.rows.length);
      out.tpHasArea = out.tpAreaGroups.length > 0;
      /* 四個一鍵設定：顯示目前值；各項不同時寫「各自設定」，都沒改過寫「預設」 */
      const relA = P.area.filter(it => rel.has(it[0]));
      const aUse = relA.length ? relA : P.area;   // 還沒放卡：看全部道具
      const amax = Math.max(0, ...aUse.map(it => it[5].length)), gmax = Math.max(0, ...P.gates.map(g => g[3].length));
      const same = a => (a.length && a.every(v => v === a[0]) ? String(a[0]) : '');
      const aLv = aUse.map(it => cfg.area[it[0]]), aTop = Math.max(0, ...aLv), aSame = aUse.every((it, i) => aLv[i] === Math.min(aTop, it[5].length));
      const aDef = aUse.every((it, i) => aLv[i] === this.tpDefArea(D, it));
      const mk = (cur, opts, lb) => {
        const o = cur === '' ? [{ v: '', n: lb || '各自設定' }].concat(opts) : opts.some(x => x.v === cur) ? opts : opts.concat([{ v: cur, n: 'Lv' + cur }]).sort((a, b) => a.v - b.v);
        return { v: cur, opts: o };
      };
      const noCh = chars.length ? '' : '先放卡';   // 玩偶與角色等級跟著角色存，沒放卡時停用
      const qA = mk(aSame ? String(aTop) : '', lvOpts(amax), aDef ? fm('預設（Lv{0}～{1}）', Math.min(...aLv), aTop) : '');
      const qG = mk(same(P.gates.map(g => cfg.gate[g[1]])), lvOpts(gmax));
      const qD = mk(same(chars.map(ch => cfg.doll[ch])), DOLL_OPTS.filter((o, i) => i % 5 === 0 || o.v === same(chars.map(ch => cfg.doll[ch]))), noCh);
      const qR = mk(same(chars.map(ch => cfg.rank[ch])), [1, 25, 50, 75, 100, 125, 150, 175, 200].filter(v => v <= (P.rankMax || 200)).map(v => ({ v: String(v), n: 'Lv' + v })), noCh);
      out.tpAreaCur = qA.v; out.tpAreaAll = qA.opts; out.tpGateCur = qG.v; out.tpGateAll = qG.opts; out.tpDollCur = qD.v; out.tpDollAll = qD.opts; out.tpRankCur = qR.v; out.tpRankAll = qR.opts;
      const used = new Set(members.filter(Boolean).map(m => (m.c.ch <= 20 ? F.tpBand(m.c.ch) : m.c.sup || '')));
      const hasVs = members.some(m => m && m.c.ch > 20 && !m.c.sup);
      out.tpGates = P.gates.map(g => ({ u: g[1], n: UNIT_N[g[1]] || g[2], lv: String(cfg.gate[g[1]]), use: used.has(g[1]) ? '隊上有這團的卡' : hasVs ? '沒有支援團體的 VS 卡取最高的一扇' : '這隊用不到',
        opts: Array.from({ length: g[3].length + 1 }, (_, i) => ({ v: String(i), n: 'Lv' + i + ' · ' + F.pctAt(g[3], i) + '%' })) }));
      out.tpDolls = chars.map(ch => ({ ch: String(ch), n: nm(ch), v: String(cfg.doll[ch]), opts: DOLL_OPTS }));
      out.tpRanks = chars.map(ch => ({ ch: String(ch), n: nm(ch), v: String(t.rank[ch] != null && t.rank[ch] !== '' ? t.rank[ch] : cfg.rank[ch]), max: String(P.rankMax || 200),
        pct: F.pctAt(P.rank, cfg.rank[ch]) + '%' }));
      out.tpHasChars = chars.length > 0;
      out.tpRankNote = fm('綜合力每級 +0.1%，Lv50 起固定 5%；Bloom Fes 技能看角色等級（每 2 級 +1%）。上限 Lv{0}。', P.rankMax || '');
      out.tpDollNote = fm('一套 S／M／L ＝ {0} ＝ {1}，只加那位角色；平常上限 {2}%。', (P.doll || []).join('＋'), pct((P.doll || []).reduce((a, b) => a + b, 0)), P.dollMax || 10);

      /* 每張卡的明細 */
      out.tpRows = live.map(i => { const p = R.per[i], m = members[i]; return { ch: nm(m.c.ch) + (i === 0 ? '（隊長）' : ''), base: this.n(p.base), rank: '+' + this.n(p.rankB), rankP: pct(p.rankPct),
        area: '+' + this.n(p.areaB), areaP: pct(p.areaPct), my: '+' + this.n(p.myB), myP: pct(Math.round((p.gatePct + p.dollPct) * 100) / 100), total: this.n(p.total), sk: pct(SV[i].v) }; });
      out.tpHasRows = out.tpRows.length > 0;
      out.tpSum = { base: this.n(R.sum.base), rank: '+' + this.n(R.sum.rankB), area: '+' + this.n(R.sum.areaB), my: '+' + this.n(R.sum.myB), total: out.tpTotal, sk: out.tpEff };
      const fd = ms => { const d = new Date(ms); return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'); };
      const srvN = srv === 'jp' ? '日服' : '台服';
      out.tpSrc = fm('{0} master · 整理於 {1} · 卡片 {2} 張', srvN, fd(P.built), this.n(D.rows.length));
      return out;
    },
    /* 處理函式（不跟著每次 render 重建） */
    tpH() {
      if (this._tpHs) return this._tpHs;
      const d = e => e.currentTarget.dataset, val = e => e.currentTarget.value;
      const t = () => this.state.tp;
      const D = () => (this._tpD || {})[t().srv];
      return (this._tpHs = {
        onTpRetry: () => { this.setState({ tpErr: '' }); this.tpLoad(t().srv); },
        onTpSrv: e => { const v = d(e).v === 'jp' ? 'jp' : 'tw'; if (v !== t().srv) this.setState({ tp: Object.assign({}, t(), { srv: v }, t().sample ? { slots: [null, null, null, null, null], fresh: true } : {}), tpMsg: '', tpErr: '' }); },   // 還是範例隊伍：換成那個伺服器的範例
        onTpClear: () => { this.tpSet({ slots: [null, null, null, null, null] }, { tpPick: -1 }); },
        /* 總分捲出畫面後，頁首下方出現一條固定列（.tp-stk） */
        tpHeroRef: el => {
          this._tpHero = el;
          if (this._tpIo) { this._tpIo.disconnect(); this._tpIo = null; }
          if (!el || typeof IntersectionObserver === 'undefined') return;
          const hh = this._topH();
          this._tpIo = new IntersectionObserver(es => { const x = es[es.length - 1], k = document.getElementById('tpStk'); if (k) k.classList.toggle('on', !x.isIntersecting && x.boundingClientRect.top < hh); }, { rootMargin: '-' + Math.round(hh) + 'px 0px 0px 0px' });
          this._tpIo.observe(el);
        },
        onTpOpen: e => { const i = +d(e).i; this.setState({ tpPick: this.state.tpPick === i ? -1 : i, tpN: 48 }); setTimeout(() => { try { const el = document.getElementById('tpPicker'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const q = document.getElementById('tpQ'); if (q && !this.state.mobile) q.focus({ preventScroll: true }); } catch (er) {} }, 60); },
        onTpClose: () => this.setState({ tpPick: -1 }),
        onTpQ: e => this.setState({ tpQ: val(e), tpN: 48 }),
        onTpF: e => { const x = d(e); this.setState({ [x.k]: this.state[x.k] === x.v ? '' : x.v, tpN: 48 }); },
        onTpMore: () => this.setState({ tpN: (this.state.tpN || 48) + 48 }),
        onTpPickCard: e => {
          const i = this.state.tpPick, id = +d(e).id; if (!(i >= 0) || !id || e.currentTarget.disabled) return;
          const old = t().slots[i] || SLOT();
          this.tpSlot(i, { id, lv: 0, tr: old.tr, ep: old.ep, cv: old.cv, mr: old.mr, sl: old.sl });
          this.setState({ tpPick: -1 });
          setTimeout(() => { try { const el = document.getElementById('tpSlot' + i); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (er) {} }, 60);
        },
        onTpRemove: e => { const i = +d(e).i, slots = t().slots.slice(); slots[i] = null; this.tpSet({ slots }); },
        onTpLead: e => { const i = +d(e).i, slots = t().slots.slice(); [slots[0], slots[i]] = [slots[i], slots[0]]; this.tpSet({ slots }); },
        onTpTog: e => { const x = d(e), i = +x.i, cur = (t().slots[i] || {})[x.k]; this.tpSlot(i, { [x.k]: cur ? 0 : 1 }); },
        onTpMr: e => { const x = d(e); this.tpSlot(+x.i, { mr: +x.v }); },
        onTpSl: e => { const x = d(e); this.tpSlot(+x.i, { sl: +x.v }); },
        onTpLv: e => { const x = d(e); this.tpSlot(+x.i, { lv: +val(e) || 0 }); },
        onTpArea: e => this.tpSet({ area: Object.assign({}, t().area, { [d(e).id]: +val(e) }) }),
        onTpAreaAll: e => { if (val(e) === '') return; const L = +val(e), area = {}, Dd = D(); (Dd ? Dd.P.area : []).forEach(it => { area[it[0]] = Math.min(L, it[5].length); }); this.tpSet({ area: Object.assign({}, t().area, area) }); },
        onTpGate: e => this.tpSet({ gate: Object.assign({}, t().gate, { [d(e).u]: +val(e) }) }),
        onTpGateAll: e => { if (val(e) === '') return; const L = +val(e), gate = {}, Dd = D(); (Dd ? Dd.P.gates : []).forEach(g => { gate[g[1]] = Math.min(L, g[3].length); }); this.tpSet({ gate: Object.assign({}, t().gate, gate) }); },
        onTpDoll: e => this.tpSet({ doll: Object.assign({}, t().doll, { [d(e).ch]: +val(e) }) }),
        onTpDollAll: e => { if (val(e) === '') return; const doll = Object.assign({}, t().doll); this.tpChars().forEach(ch => { doll[ch] = +val(e); }); this.tpSet({ doll }); },
        onTpRank: e => this.tpSet({ rank: Object.assign({}, t().rank, { [d(e).ch]: String(val(e)).replace(/[^\d]/g, '').slice(0, 3) }) }),
        onTpRankAll: e => { if (val(e) === '') return; const rank = Object.assign({}, t().rank); this.tpChars().forEach(ch => { rank[ch] = val(e); }); this.tpSet({ rank }); },
        onTpShare: () => {
          const x = t(), enc = b64e(JSON.stringify({ srv: x.srv, slots: x.slots, area: x.area, gate: x.gate, doll: x.doll, rank: x.rank }));
          const url = this._linkTo('teampower', { tpq: enc });
          try { navigator.clipboard.writeText(url).then(() => this._toast('已複製分享連結：打開就是這支隊伍與加成設定'), () => this._toast('無法複製，請手動複製網址')); } catch (er) { this._toast('無法複製，請手動複製網址'); }
        },
        onTpReset: () => {
          try { if (!confirm('要清空五格的卡，並把區域道具、大門、玩偶、角色等級改回預設嗎？')) return; } catch (er) {}
          const prev = t();
          this.tpSet({ slots: [null, null, null, null, null], area: {}, gate: {}, doll: {}, rank: {} }, { tpPick: -1, tpMsg: '' });
          this._toastUndo('已清空隊伍與加成設定', () => this.tpSet({ slots: prev.slots, area: prev.area, gate: prev.gate, doll: prev.doll, rank: prev.rank }), 8000);
        },
      });
    },
    tpChars() { const Dd = (this._tpD || {})[this.state.tp.srv]; if (!Dd) return []; return [...new Set(this.state.tp.slots.map(x => x && x.id && this.tpCard(Dd, x.id)).filter(Boolean).map(c => c.ch))]; },
  };
}
