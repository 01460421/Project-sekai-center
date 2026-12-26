/* ---------- 頁面模組：抽卡模擬（page=gachasim） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：抽卡機率與保底計算（gcView）、模擬器畫面與抽卡動作（gsView／gsGo），
   以及 templates/gacha-sim.html 的處理函式。卡池資料（loadGachaSim）仍由 app.js 在 go() 進頁時開始抓。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
import { GC_GOALS, gcProb, gcNeed, gcAfford, gcTiers, gcCells, gcNote, gcCurve } from '/js/gcmath.js?v=037d321dc8';
export function pgGachasimMembers() {
  return {
    gsView() {
      const s = this.state, L = s.gsList, cards = this.gsCards(), jp = this.SRV === 'jp', num = v => (v || 0).toLocaleString();
      const out = { gsLoading: !L && !s.gsErr, gsErr: s.gsErr || '', gsReady: !!(L && L.length) && cards.length > 0 && !s.gsErr, gsQ: s.gsQ || '', gsLoadText: jp ? '載入日服卡池資料…' : '載入台服卡池資料…' };
      if (!out.gsReady) return out;
      const g = this.gsCurrent(), P = this.gsEnsure(); if (!g || !P) { out.gsReady = false; return out; }
      const cardOf = {}; cards.forEach(c => { cardOf[c[0]] = c; });
      const nmOf = {}; (s.rateChars || []).forEach(c => { nmOf[c[0]] = c[1]; });
      const RAR = this.GS_RAR;
      const k4 = [4, 9].find(k => P.byRar[k] && P.byRar[k].items.some(i => P.pick.has(i.id))) || 4, G4 = P.byRar[k4];   // PU 在 ★4 或生日卡那一組
      const r4 = (P.rates.find(x => x.r === k4) || { rate: 0 }).rate;
      const puW = G4 ? G4.items.filter(i => P.pick.has(i.id)).map(i => i.w) : [];
      const puEach = (puW.length && G4 && G4.total) ? (puW.reduce((a, b) => a + b, 0) / puW.length / G4.total * r4) : 0;
      // 主打卡的權重：0＝高於同稀有度其他卡（機率提升）、1＝同稀有度只有這幾張、2＝跟其他卡一樣（自選池的示意卡），2 不寫「機率提升」與每張機率
      const puLow = !puW.length || Math.max(...puW) > Math.min(...G4.items.map(i => i.w)) ? 0 : puW.length === G4.items.length ? 1 : 2;
      const pk = [...P.pick].map(id => cardOf[id]).filter(Boolean);
      const seen = new Set(), btns = [];
      (g.gachaBehaviors || []).filter(b => b.spinCount).forEach(b => {
        const key = [b.spinCount, b.costResourceType, b.costResourceQuantity, b.gachaBehaviorType, b.executeLimit || 0].join(':'); if (seen.has(key)) return; seen.add(key);
        const gm = /over_rarity_(\d)/.exec(b.gachaBehaviorType || ''), guard = gm ? +gm[1] : 0, ct = b.costResourceType || '', qty = b.costResourceQuantity, bt = b.gachaBehaviorType || '', isJewel = /jewel/.test(ct);
        const lim = !ct || qty == null || !b.executeLimit ? '' : /once_a_day/.test(bt) ? '每日 1 次' : /once_a_week/.test(bt) ? '每週 1 次' : '限 ' + b.executeLimit + ' 次';
        const cost = (!ct || qty == null) ? (/once_a_week/.test(bt) ? '通行證每週免費' : /once_a_day/.test(bt) ? '通行證每日免費' : '免費') : /paid_jewel/.test(ct) ? ('付費水晶 ' + qty + ' 顆') : isJewel ? ('水晶 ' + qty + ' 顆') : (qty + ' 券');
        btns.push({ g: (!ct || qty == null) ? 0 : /paid_jewel/.test(ct) ? 1 : isJewel ? 2 : 3, col: b.spinCount === 1 ? '1' : '2', n: b.spinCount, guard: String(guard), cost: isJewel && qty != null ? qty : 0, ct, lim, label: b.spinCount === 1 ? '單抽' : b.spinCount + ' 連', costLabel: cost, guardLabel: guard ? (b.spinCount === 1 ? '必出★' + guard : '保底★' + guard + '↑') : '', bg: b.spinCount === 1 ? 'var(--card)' : 'var(--cta)', fg: b.spinCount === 1 ? 'var(--ink)' : '#fff' });
      });
      // 同一種貨幣排一列：左單抽、右 10 連。一般水晶那列放最上面：手機第一屏就看得到最常按的「水晶 10 連」，不會被底部導覽擋住
      const GO = [1, 2, 0, 3];
      btns.sort((a, b) => GO[a.g] - GO[b.g] || a.n - b.n);
      const isMain = b => b.g === btns[0].g, main = btns.filter(isMain), more = btns.filter(b => !isMain(b));   // 其他貨幣收進「其他抽法」，抽到的卡才會緊接在按鈕下面
      const got4 = Object.keys(P.got).filter(id => { const c = cardOf[id]; return c && this.gsRank(c[2]) >= 4; }).length;
      const gotPk = Object.keys(P.got).filter(id => P.pick.has(+id)).length;
      const ceil = this.gsCeil(g), ceilPct = ceil ? Math.min(100, P.stk / ceil * 100) : 0;
      const flip = P.spinN % 2 ? 'gsFlipA' : 'gsFlipB', glow = P.spinN % 2 ? 'gsGlowA' : 'gsGlowB';   // 兩套同樣的 keyframes 輪流用，每次開抽動畫才會重播
      const cells = P.hist.map((x, i) => { const c = cardOf[x.id] || [], ri = RAR[x.r] || ['?', '#888'], hi = this.gsRank(x.r) >= 4, col = x.pu ? '#f0619e' : ri[1], dly = (i * 0.07).toFixed(2) + 's';
        return { id: x.id, img: c[8] ? this.cardImg(c[8], c[2]) : '', name: c[7] || '', rar: ri[0] + (x.bonus ? ' · ' + x.bonus + ' 點保底' : ''), col, pu: x.pu, hi,
          anim: flip + ' .5s cubic-bezier(.3,1.4,.5,1) ' + dly + ' both,' + glow + ' 1.2s ease-out ' + dly + ' both', shine: hi ? ('gsShine 1s ease-out ' + (i * 0.07 + 0.35).toFixed(2) + 's both') : 'none' }; });
      const tot = P.pulls;
      const stat = P.rates.map(rt => { const ri = RAR[rt.r] || [rt.r, '#888'], got = P.tally[rt.r] || 0, pct = tot ? got / tot * 100 : 0, scale = Math.max(rt.rate * 2, pct * 1.15, 1);
        return { n: ri[0], c: ri[1], bd: +rt.r === 9 ? 'img/ui/rar-bday.svg' : '', got, pct: pct.toFixed(2) + '%', rate: rt.rate + '%', w: Math.min(100, pct / scale * 100).toFixed(1) + '%', mark: Math.min(100, rt.rate / scale * 100).toFixed(1) + '%' }; });
      const BT = P.bt, nx = BT.find(t => P.bpt < t[0]);
      // 卡池日期照伺服器的時區算：日服日本時間（UTC+9）、台服台灣時間（UTC+8）。台服以前用裝置時區，人在海外時開池／結束日會差一天
      const now = Date.now(), ph = this.gsPhase(g, now), PH = ['開放中', '尚未開放', '已結束'];
      const ms = t => { const d = new Date(t + (jp ? 9 : 8) * 3600000); return d.getUTCFullYear() + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + String(d.getUTCDate()).padStart(2, '0'); };
      Object.assign(out, {
        gsName: this.tl(g.name) || ('#' + g.id), gsId: '#' + g.id, gsPeriod: g.startAt ? ms(g.startAt) + (g.endAt && g.endAt < 4e12 ? '～' + ms(g.endAt).slice(ms(g.endAt).slice(0, 5) === ms(g.startAt).slice(0, 5) ? 5 : 0) : ' 起') + (jp ? '（日本時間）' : '') + ' · ' + PH[ph] : '',
        gsSrcNote: jp ? '資料：日服官方' : '資料：台服官方',
        gsScope: jp ? '日服收錄近 13 個月內結束的池，加上進行中與已排好的池；夢幻選秀（ドリームピック）與 WL 支援池的自選不模擬，同一稀有度照池內權重抽。' : '台服收錄開放中、已結束與已排好（尚未開放）的池；只有日服資料的預測卡池不能模擬。',
        gsLogo: g.assetbundleName ? this.ASSET + '/gacha/' + g.assetbundleName + '/logo/logo.webp' : '',
        gsRates: P.rates.map(rt => ({ n: (RAR[rt.r] || [rt.r])[0], c: (RAR[rt.r] || ['', '#888'])[1], rate: rt.rate + '%', bd: +rt.r === 9 ? 'img/ui/rar-bday.svg' : '' })),   // bd：生日卡的機率列前面放生日標記
        gsHasPu: pk.length > 0,
        gsPuText: (puLow === 0 ? '本期機率提升（PU）' + pk.length + ' 張' : '主打卡 ' + pk.length + ' 張') + (puEach > 0 && puLow < 2 ? ' · 每張 ' + puEach.toFixed(puEach < 0.1 ? 3 : 2) + '%' : ''),   // 算不出 PU 權重時不寫「每張 0.00%」
        // 下拉選單分三組：開放中（最快結束的在前，常駐排最後）、即將開放（最近要開的在前，標「尚未開放」）、已結束（新到舊）
        gsGidCur: String(g.id), gsPick: (() => {
          const G = [[], [], []]; L.forEach(x => G[this.gsPhase(x, now)].push(x));
          G[0].sort((a, b) => a.endAt - b.endAt); G[1].sort((a, b) => a.startAt - b.startAt);
          const opt = (x, i) => ({ v: String(x.id), n: (x.startAt ? ms(x.startAt) + '　' : '') + (this.tl(x.name) || ('#' + x.id)) + (i === 1 ? '（尚未開放）' : '') });
          return G.map((xs, i) => ({ g: ['開放中', '即將開放', '已結束'][i], o: (i === 2 ? xs.slice(0, Math.max(20, 80 - G[0].length - G[1].length)) : xs).map(x => opt(x, i)) })).filter(x => x.o.length);
        })(), gsPu: pk.map(c => ({ id: c[0], img: this.cardImg(c[8], c[2]), name: c[7] })),
        gsBtns: main, gsBtns2: more, gsHasMore: more.length > 0, gsMoreN: more.length + ' 種', gsOpts: L.slice(0, 60).map(x => ({ v: String(x.id), n: '#' + x.id + ' ' + (this.tl(x.name) || '') })),
        gsPulls: num(P.pulls), gsSpent: num(P.spent), gsPaid: P.paid ? '＋付費 ' + num(P.paid) : '', gsSpentAll: num(P.spent) + (P.paid ? '＋付費 ' + num(P.paid) : ''), gsGot4: got4, gsGotPk: gotPk + '/' + pk.length, gsHasCeil: ceil > 0, gsCeilLeft: ceil ? Math.max(0, ceil - P.stk) : '—', gsBpt: P.bpt, gsHasBpt: BT.length > 0, gsCeilPct: ceilPct.toFixed(1) + '%',
        gsBptLine: !BT.length ? '' : nx ? ('招募點數 ' + P.bpt + '，距 ' + nx[0] + ' 點（' + nx[1] + '）還差 ' + (Math.round((nx[0] - P.bpt) * 10) / 10) + ' 點') : ('招募點數 ' + P.bpt + (BT[2] ? '，四檔保底都已達成' : '，兩檔保底都已達成')),
        gsBptGot: P.bptGot.map(b => b.need + ' 點 → ' + ((cardOf[b.id] || [])[7] || '★4')).join('　'),
        // 卡池內容與機率：每個稀有度的總機率，加上池內每張卡的單抽機率（稀有度機率 × 權重 ÷ 該稀有度權重總和）
        ...(() => {
          const groups = P.rates.slice().sort((x, y) => this.gsRank(y.r) - this.gsRank(x.r) || y.r - x.r).map(rt => {
            const G = P.byRar[rt.r]; if (!G || !G.items.length) return null;
            const items = G.items.map(i => { const c = cardOf[i.id] || []; return { id: i.id, name: c[7] || ('#' + i.id), ch: nmOf[c[1]] || this.charShort(c[1]) || '', pu: P.pick.has(i.id), p: rt.rate * i.w / G.total }; })
              .sort((x, y) => y.p - x.p || (y.pu ? 1 : 0) - (x.pu ? 1 : 0) || y.id - x.id);
            const fmt = v => (v >= 0.1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(4)) + '%';
            const ri = RAR[rt.r] || [rt.r, '#888'];
            const SHOW = 40, more = Math.max(0, items.length - SHOW);
            return { n: ri[0], c: ri[1], rate: rt.rate + '%', cnt: items.length, items: items.slice(0, SHOW).map(x => ({ name: x.name, ch: x.ch, pu: x.pu, p: fmt(x.p) })),
              more: more ? '另有 ' + more + ' 張，每張 ' + fmt(items[items.length - 1].p) + '～' + fmt(items[SHOW].p) : '', hasMore: more > 0 };
          }).filter(Boolean);
          return { gsPool: groups, gsHasPool: groups.length > 0, gsPoolOpen: !!s.gsPoolOpen, gsPoolBtn: s.gsPoolOpen ? '收起卡池內容' : '展開卡池內容與每張卡的機率' };
        })(),
        gsCells: cells, gsHasHist: cells.length > 0, gsNoHist: cells.length === 0, gsTot: tot, gsHasStat: tot > 0, gsStat: stat, gsPkHits: P.pkHits, gsAvgGap: P.gaps.length ? (P.gaps.reduce((a, b) => a + b, 0) / P.gaps.length).toFixed(1) : '—', gsSince4: P.since4
      });
      return out;
    },
    gcView() {
      const s = this.state, tv = GC_GOALS[s.gcTarget] ? s.gcTarget : '0.004', G = GC_GOALS[tv], p = G.p, span = G.ceil || G.max, z = v => Math.max(0, +v || 0);
      const crystal = z(s.gcCrystal), paidC = z(s.gcPaid), pulled = z(s.gcPulled), voucher = z(s.gcVoucher), ticket = z(s.gcTicket), freeN = z(s.gcFree);
      const R = { crystal: G.paid ? paidC : crystal, pulled, pink: voucher, ticket, free: freeN };
      if (s.gcSet) { try { localStorage.setItem('sekai-gc-in', JSON.stringify({ gcTarget: tv, gcCrystal: crystal, gcPulled: pulled, gcVoucher: voucher, gcTicket: ticket, gcFree: freeN, gcPaid: paidC })); } catch (e) {} }   // 儲值分析「帶入抽卡模擬的天井缺口」讀這份
      const afford = gcAfford(G, R), pAff = gcProb(G, afford), eCeil = (1 - Math.pow(1 - p, span)) / p;
      /* 交換券每張抵 10 貼紙：一般池最多 10 張、生日池最多 5 張（master 的 gachaCeilExchangeSummaries：substituteLimit） */
      const { use: usable, need } = gcNeed(G, pulled, voucher), tiers = gcTiers(G, R);
      const step = Math.max(1, Math.round(span / 60)), bars = [];
      for (let n = 0; n <= span; n += step) { const v = gcProb(G, n) * 100; bars.push({ h: v.toFixed(1), t: n + ' 抽：至少中 1 張 ' + v.toFixed(1) + '%' }); }
      const bi = Math.min(bars.length - 1, Math.max(0, s.gcBarI == null ? bars.length - 1 : +s.gcBarI));
      bars.forEach((b, i) => { b.op = i === bi ? '1' : '.72'; });
      const chip = (k, lst, sel) => lst.map(([v, n]) => Object.assign(this._chip(v, n, sel), { k }));
      const mode = this.GB_MODES[s.gbMode] ? s.gbMode : 'normal';
      const have = Math.max(0, +s.gbHave || 0), paid = Math.max(0, +s.gbPaid || 0), free = Math.max(0, +s.gbFree || 0), tk = Math.max(0, +s.gbTicket || 0);
      const paidP = Math.floor(paid / 300), freeP = Math.floor(free / 300), gain = paidP + freeP * 0.5 + tk * 0.5, total = have + gain;
      const f1 = n => (Math.round(n * 10) / 10).toLocaleString();
      const rows = this.GB_MODES[mode].map(([need, rew]) => {
        const doneNow = have >= need, doneAfter = total >= need, d = Math.max(0, need - have), nPaid = Math.ceil(d), nFree = Math.ceil(d / 0.5);
        return { need, rew, ok: doneNow, soon: !doneNow && doneAfter, color: doneNow ? '#2fa84f' : doneAfter ? 'var(--accent-deep)' : 'var(--text-2)',
          // 狀態前加 ✓／✕：不只靠顏色分夠不夠；還需抽數拆三行（付費／免費／券）
          state: doneNow ? '✓ 已達成' : doneAfter ? '✓ 現有資源可達成' : '✕ 還缺 ' + f1(need - total) + ' 點',
          way: doneNow ? '—' : '付費 ' + nPaid + ' 抽（' + (nPaid * 300).toLocaleString() + ' 付費水晶）\n或免費 ' + nFree + ' 抽（' + (nFree * 300).toLocaleString() + ' 水晶）\n或 ' + nFree + ' 張券' };
      });
      return {
        gcGoals: chip('gcTarget', [['0.004', '指定 PU ★4（0.4%）'], ['0.03', '任一 ★4 · 一般池（3%）'], ['0.06', '任一 ★4 · Fes 池（6%）'], ['0.03b', '生日限定卡（3%）'], ['0.002', '自選二段卡 · WL 支援池（0.2%）'], ['0.03p', '任一 ★4 · 付費 10 連池（必出）']], tv),
        gcCryK: G.paid ? 'gcPaid' : 'gcCrystal', gcCryN: G.paid ? '持有付費水晶' : '持有水晶', gcCrystal: R.crystal, gcPulled: pulled, gcVoucher: voucher, gcTicket: ticket, gcFree: freeN, gcCeil: span, gcHasCeil: !!G.ceil, gcCells: gcCells(G, tiers),
        // 曲線說明整句一個文字節點（以前天井數字是插值，切成三段，英日詞典對不上）
        gcCurveNote: gcCurve(G),
        gcAfford: afford.toLocaleString(), gcPAff: (pAff * 100).toFixed(1) + '%', gcECeil: eCeil.toFixed(1),
        gcStickers: pulled.toLocaleString(), gcVouchers: Math.floor(pulled / 10), gcNote: gcNote(G, usable, need), gcBars: bars, gcHalf: Math.round(span / 2) + ' 抽', gcBarPick: (bars[bi] || {}).t || '', gcBarI: bi, gcBarMax: bars.length - 1,
        gcChartAria: '至少中 1 張的機率曲線：' + span + ' 抽時 ' + (bars[bars.length - 1] || {}).h + '%，' + Math.round(span / 2) + ' 抽時約 ' + (gcProb(G, Math.round(span / 2)) * 100).toFixed(1) + '%',
        gbModes: chip('gbMode', [['normal', '常駐池（50／100 兩檔）'], ['rf', 'Recollection Festival 型（四檔含自選）'], ['fes', '限定自選池／夢幻選秀（自選含常駐）']], mode),
        gbHave: have, gbPaid: paid, gbFree: free, gbTicket: tk, gbHaveF: f1(have), gbGain: f1(gain), gbGainNote: '付費 ' + paidP + ' 抽＋免費 ' + freeP + ' 抽＋券 ' + tk + ' 張', gbTotal: f1(total), gbRows: rows
      };
    },
    /* 這個池的天井要幾張招募貼紙（0＝沒有天井）。日服檔案直接帶；台服看池子說明裡「可使用 N 張招募貼紙」最大的那個 N
       （跟 gachaCeilExchangeSummaries 的兌換量一致：一般池 300、生日池 100），免得為一個數字多抓 1 MB */
    gsCeil(g) {
      if (g.ceil != null) return g.ceil;
      if (!g.gachaCeilItemId) return 0;
      const t = String((g.gachaInformation || {}).summary || ''), re = /使用\s*(\d+)\s*[張张]「[^」]*[貼贴][紙纸]」/g; let m, n = 0;
      while ((m = re.exec(t))) n = Math.max(n, +m[1]);
      return n > 1 ? n : (g.gachaCardRarityRates || []).some(r => r.cardRarityType === 'rarity_birthday' && r.rate > 0) ? 100 : 300;
    },
    /* 抽完：結果卡片不在畫面裡就捲到剛好看得到 */
    gsReveal() {
      setTimeout(() => {
        const el = document.querySelector('.gs-wrap .gs-grid'); if (!el) return;
        const r = el.getBoundingClientRect(), dock = document.querySelector('.dock-bar'), dt = dock ? dock.getBoundingClientRect() : null;
        const over = r.bottom + 10 - (dt && dt.height ? dt.top : innerHeight), up = r.top - 76;   // 76：頁首高度＋一點空
        const dy = over > 0 ? Math.min(over, up) : up < 0 ? up : 0;
        if (dy) window.scrollBy({ top: dy, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }, 60);
    },
    gsGo() {
      const q = String(this.state.gsQ || '').trim(), L = this.state.gsList || []; if (!q) return;
      const hit = /^\d+$/.test(q) ? L.find(g => String(g.id) === q) : L.find(g => (g.name || '').toLowerCase().includes(q.toLowerCase()));
      if (hit) this.setState({ gsGid: String(hit.id), gsQ: '' }); else this._toast(this.SRV === 'jp' ? '找不到符合的卡池（只收錄日服近 13 個月的池）' : '找不到符合的卡池（只收錄台服已有資料的池）');
    },
    /* ===== 抽卡期望・天井＋招募點數保底（原生；公式照經典版 GachaCalc／GachaBonus） =====
       機率與天井依台服現行值：★4 3%、Fes 6%、指定 PU 每張 0.4%；單抽 300 水晶、300 貼紙天井（交換券最多抵 10 張＝100 貼紙）、生日池 100 抽（交換券最多 5 張＝50 貼紙）。
       招募點數：付費水晶一抽 1 點、免費水晶與招募券一抽 0.5 點（master gachaBonusPoints）；門檻依池型。 */
    GB_MODES: {
      normal: [[50, '未持有的常駐 ★4（隨機）'], [100, '該池 PU ★4']],
      rf: [[50, '未持有的常駐 ★4（隨機）'], [100, '未持有的 ★4（含期間限定／彩 FES）'], [150, '自選常駐 ★4'], [200, '自選 ★4（常駐／期間限定／彩 FES 皆可）']],
      fes: [[50, '未持有的常駐 ★4（隨機）'], [100, '該池 PU ★4'], [200, '自選 ★4（常駐／期間限定／彩 FES 皆可）']]
    },
    /* ===== 抽卡模擬（原生頁；模型照經典版 GachaSim）=====
       1. 先依 gachaCardRarityRates 抽稀有度；2. 再在該稀有度的池內依 gachaDetails 的 weight 加權抽一張（PU 的 weight 官方調成每張 0.4%）；
       3. 十連照 gachaBehaviors 的 over_rarity_3_once／over_rarity_4_once：最後一抽保底 ≥★3／★4。招募點數照 master gachaBonusPoints：付費 1 點、免費與券 0.5 點。
       台服的池子資料是台服 master 的 gachas.json（2.6 MB，進頁才抓），稀有度與卡名用卡片圖鑑同一份 cards-index；
       所以只能模擬台服已實裝的池，預測卡池列表裡台服還沒開的不行。池子與統計放 this._gs，不進 state（十連一次只重繪一回）。
       日服的 gachas.json 有 49 MB，改讀 data/gachasim-jp.js（tools/build-gachasim-jp.py 每天壓好的近 13 個月卡池），
       由 gsJpDecode 解回台服 master 同形狀的物件；卡片索引還沒收的新卡（通常就是 PU）由那份檔案的 cards 補上（gsCards）。 */
    GS_RAR: { 1: ['★1', '#9aa5c5'], 2: ['★2', '#5bb8e8'], 3: ['★3', '#f0a020'], 4: ['★4', '#f0619e'], 9: ['生日', '#c07ae8'] },
    /* 手機：模擬抽卡、天井期望、招募點數保底三個工具用分頁籤分開，一次只顯示一個；桌機三個照舊一起列 */
    gsTabV(s) {
      const t = ['exp', 'bpt'].includes(s.gsTab) ? s.gsTab : 'sim', all = !s.mobile;
      return { gsTabs: [['sim', '模擬抽卡'], ['exp', '天井期望'], ['bpt', '招募點數']].map(([v, n]) => ({ v, n, on: t === v })),
        gsShowSim: all || t === 'sim', gsShowExp: all || t === 'exp', gsShowBpt: all || t === 'bpt', gsTabsOn: !all };
    },
    pgGachasimVals(s, _L) {
      return {
        ...(s.page === 'gachasim' ? Object.assign(this.gcView(), this.gsView(), this.gsTabV(s)) : {}),
        onGsTab: e => this.setState({ gsTab: e.currentTarget.dataset.v }),
        onGcChip: e => { const d = e.currentTarget.dataset; this.setState(Object.assign({ [d.k]: d.v, gcBarI: null }, d.k === 'gcTarget' ? { gcSet: 1 } : null)); },
          onGsRetry: () => { this._gsP = null; this.setState({ gsErr: '', gsList: null }); this.loadGachaSim(); },
        onGsSpin: e => { const d = e.currentTarget.dataset; this.gsDoSpin(+d.n || 1, +d.guard || 0, +d.cost || 0, d.ct || ''); this.gsReveal(); },
        onGsReset: () => {
          const P = this.gsEnsure(); if (!P) return;
          const draw = () => this.setState({ gsV: (this.state.gsV || 0) + 1 });
          this.gsReset(); draw();
          if (P.pulls) this._toastUndo('已重置', () => { this._gsBy[P.gid] = P; draw(); }, 8000);
        },
        onGsGo: () => this.gsGo(),
        onGsKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.gsGo(); } },
        onGsCard: e => { const id = +e.currentTarget.dataset.id; if (id) this.setState({ clPick: id, clQ: '', clRar: 'all', clAttr: 'all', clSk: 'all', clChar: 'all', clN: 48 }, () => this.go('cardlib')); },
        onGsPool: () => this.setState({ gsPoolOpen: !this.state.gsPoolOpen }),
      };
    },
  };
}
