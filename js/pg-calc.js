/* ---------- 頁面模組：計算中心（page=calc：EP 精算、效率表、摸魚表、衝榜規劃、倍率、抽卡、支援活動、體力、豆森、控分） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：renderVals 裡依 ctab 算各分頁結果的那一大段（pgCalcPre，
   回傳 resultLabel／resultValue／calcFields／formulaText… 給 renderVals）、只有 templates/calc.html 用的值與處理函式，
   以及只有這裡用的小工具（supportCalc、rankMatch、gachaBudget…）。共用的算法（epCalc、effRanking、moyuRanking…）仍在 app.js。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function pgCalcMembers() {
  return {
    /* 應援點數試算：每場 = 火數係數 × 評價係數（係數直接讀 master；挑戰 Live 固定一種係數） */
    supportCalc(s) {
      const ev = this.supCurrent(), now = Date.now();
      /* 棋盤版（v2）的 master 沒有火數與評價係數：借最近一場有係數的來算，畫面上標明是參考值 */
      const hasCoef = ev && ev.boost && Object.keys(ev.boost).length > 0;
      const ref = hasCoef ? ev : (this.state.supEvents || []).filter(x => x.boost && Object.keys(x.boost).length && (!ev || x.s < ev.s)).sort((a, b) => b.s - a.s)[0];
      const boost = (ref && ref.boost) || { solo: [1, 5, 10, 15, 19, 23, 26, 29, 31, 33, 35], multi_open: [1, 5, 10, 15, 19, 23, 26, 29, 31, 33, 35], challenge_live: [10] };
      const rank = (ref && ref.rank && Object.keys(ref.rank).length && ref.rank) || { S: 20, A: 18, B: 15, C: 10, D: 1 };
      const arr = boost[s.spType] || boost.multi_open || boost.solo || [1];
      const bi = Math.min(Math.max(+s.spBoost || 0, 0), arr.length - 1);
      const per = (arr[bi] || 0) * (rank[s.spRank] || 0);
      const plays = Math.max(0, +s.spPlays || 0), cur = Math.max(0, +s.spCur || 0);
      const personal = (ev && ev.personal) || [], total = (ev && ev.total) || [];
      const next = personal.find(r => r[0] > cur) || null;
      // 「還值得刷」的最後一段：之後每段只剩稱號（或 50 水晶＋稱號）
      let good = null; personal.forEach(r => { if (r[2] >= 100 || (!r[2] && r[1] !== '團體稱號')) good = r; });
      const need = thr => per > 0 ? Math.max(0, Math.ceil((thr - cur) / per)) : 0;
      const phase = !ev ? 'none' : (now < ev.s ? 'soon' : now <= ev.agg ? 'on' : now <= ev.c ? 'closing' : 'over');
      const daysLeft = ev && phase === 'on' ? Math.max(0, Math.ceil((ev.agg - now) / 86400000)) : 0;
      return { ev, arr, rank, per, plays, cur, day: per * plays, personal, total, next, good, need, phase, daysLeft, board: !!(ev && ev.v === 'v2'), borrowed: !!(ev && !hasCoef && ref), refName: ref && !hasCoef ? this.supEventName(ref) : '' };
    },
    calcSaveDo() {
      const s = this.state, name = String(s.calcSaveName || '').trim();
      if (!name) { this._toast('先幫這組設定取個名字'); return; }
      const cur = s.calcPresets || [], dup = cur.some(p => p.n === name);
      if (dup && !window.confirm('已經有一組叫「' + name + '」，要用目前的設定覆蓋嗎？')) return;
      if (!dup && cur.length >= 12 && !window.confirm('最多存 12 組，存這組會刪掉最舊的「' + cur[0].n + '」，確定嗎？')) return;
      const v = { power: s.power, bonus: s.bonus, energy: s.energy, skill: s.skill, s6: s.s6, mode: s.mode, songKey: s.songKey, diff: s.diff, goal: s.goal, cur: s.cur, scoreMode: s.scoreMode, planHrs: s.planHrs, interval: s.interval };
      const next = cur.filter(p => p.n !== name).concat([{ n: name, t: Date.now(), v }]).slice(-12);
      this.setState({ calcPresets: next, calcSaveOpen: false, calcSaveName: '' }); try { localStorage.setItem('sekai-calc-presets', JSON.stringify(next)); } catch (e) {}
      if (dup || cur.length >= 12) this._toastUndo((dup ? '已覆蓋「' : '已儲存「') + name + '」', () => { this.setState({ calcPresets: cur }); try { localStorage.setItem('sekai-calc-presets', JSON.stringify(cur)); } catch (e) {} }, 8000);   // 覆蓋或擠掉最舊的一組：給「復原」
      else this._toast('已儲存「' + name + '」');
    },
    rankMatch() {
      const s = this.state;
      const sa = (+s.rmAp || 0) * 3 + (+s.rmAg || 0) * 2 + (+s.rmAd || 0);
      const sb = (+s.rmBp || 0) * 3 + (+s.rmBg || 0) * 2 + (+s.rmBd || 0);
      let verdict = sa > sb ? '我方勝' : sb > sa ? '對手勝'
        : (+s.rmAp > +s.rmBp ? '同分 → 我方 PERFECT 較多，我方勝' : +s.rmBp > +s.rmAp ? '同分 → 對手 PERFECT 較多，對手勝' : '同分且 PERFECT 相同 → 比最大連段 → 剩餘 Life');
      const p = (+s.rmWin || 0) / 100, needRP = 5 * Math.max(1, +s.rmCls || 1) - Math.min(5, +s.rmRP || 0);
      const drift = 2 * p - 1;
      const games = drift > 0 ? Math.ceil(needRP / drift) : null;
      return { sa, sb, verdict, needRP, games };
    },
    /* 抽卡預算：現在的水晶＋每天存的 × 天數，對照天井差多少、約合台幣 */
    gachaBudget(g) {
      const s = this.state, days = Math.max(0, +s.gcDays || 0), then = (+s.gcC || 0) + days * Math.max(0, +s.gcDaily || 0);
      const lack = Math.max(0, g.toCeil - then), rate = Math.max(0.1, +s.jRate || 7);
      return { then, pulls: Math.floor(then / 300), lack, twd: Math.ceil(lack / rate) };
    },
    /* 目前進行中的那場；沒有就拿最近一場（結束的或未來的），沒資料回 null */
    supCurrent(now) {
      const list = this.state.supEvents || [];
      now = now || Date.now();
      return list.find(x => x.s <= now && now <= x.c) || list.filter(x => x.s > now).sort((a, b) => a.s - b.s)[0] || list.slice().sort((a, b) => b.s - a.s)[0] || null;
    },
    ctrlModeOf(s) { return s.ctrlMode || (s.mode === 'multi' || s.mode === 'cheer' ? 'multi' : 'solo'); },
    /* 簡易模式：只問綜合力與目標（名次或活動 P），其他用目前的共用設定（預設協力、火 3、預設歌曲），算出大概要打幾場、幾小時 */
    calcSimpleVals(s, songN, epR, pl) {
      const pi = this.planInfo(), tiers = this.planTierChips(s), mode = { solo: '單人', auto: '自動', multi: '協力', cheer: '排位對戰' }[s.mode] || s.mode;
      const left = pl.left, hrs = pl.totalMin / 60;
      /* 目標或綜合力沒填：不給場數，先說要填什麼；目標大於 0 且目前已到才算達標 */
      const miss = !(s.goal > 0) ? '請填目標活動 P 或選名次' : left > 0 && !(s.power > 0) ? '請填隊伍綜合力' : '';
      const ok = !miss && left > 0 && epR.ep > 0;
      return {
        smTiers: tiers.map(t => Object.assign(t, { on: s.planTier === t.rank, a: this.tier(t.rank), b: this.short(t.v) })), smHasTiers: tiers.length > 0,
        smGames: !ok ? (miss || left > 0 ? '—' : '已達標') : this.n(pl.plays) + ' 場',
        smHours: !ok ? miss || (left > 0 ? '曲庫載入中…' : '') : '約 ' + (hrs >= 1 ? hrs.toFixed(1) + ' 小時' : (Math.round(pl.totalMin) || 1) + ' 分鐘') + '（每場約 ' + Math.round(epR.cycle) + ' 秒）',
        smPerDay: ok && pi.active && pi.perDay ? '活動還有 ' + pi.daysLeft + ' 天：每天約 ' + this.n(pi.perDay) + ' 場、' + pi.hrsDay + ' 小時' : '',
        smLeftOn: ok,
        smLeft: '距目標還差 ' + this.n(left) + ' 活動 P · 每場約 ' + this.n(epR.ep) + ' P',
        smAssume: this.fmt(this.tl('假設：{0}、每場用 {1} 火（體力）、{2}、活動加成 {3}%、技能實效值 {4}%、每場間隔 {5} 秒。'), this.tl(mode + ' Live'), s.energy, this.tl(songN || '預設歌曲'), s.bonus, Math.round((+s.skill || 0) * 100), this.ivOf()),
      };
    },
    SP_TYPES: [['multi_open', '協力（公開）'], ['multi_private', '協力（私人）'], ['solo', '單人'], ['cheerful_carnival_open', '排位對戰'], ['challenge_live', '挑戰 Live']],
    pgCalcPre(s, _L) {
      let { calcFields, calcInputTitle, formulaNote, formulaText, planDaysNote, resultLabel, resultStats, resultSub, resultValue } = _L;
      const { epR, hours, left, modeLabels, pl, planDays, plays, song } = _L;
      const iv = this.ivOf(), ivTag = '間隔 ' + iv + 's（共用設定）';   // 每場間隔：所有分頁讀共用設定同一個值，結果旁註明用了幾秒
      if (s.ctab === 'ep') {
        calcInputTitle = '活動 P 精算參數';
        // 平均技能倍率／S6 倍率上面共用設定已經有一組，這裡不再放第二組（以前兩組並排，不知道該改哪一組）；
        // 分數欄只在「直接輸入分數」時出現，選「由綜合力推算」時填了也不會生效
        calcFields = (s.scoreMode === 'direct' ? [{ k: 'score', label: '分數（直接輸入）', value: s.score }] : []).concat([
          { k: 'life', label: '結束剩餘 Life（排位對戰）', value: s.life }
        ]);
        resultLabel = '每局活動 P';
        resultValue = this.n(epR.ep);
        resultSub = modeLabels[s.mode] + ' · 加成 ' + s.bonus + '% · R' + epR.rate + ' · 體力 ' + s.energy + '（×' + epR.F + '）';
        resultStats = [
          { l: '活動 P / 分鐘', v: this.n(epR.perMin), sub: '含' + ivTag },
          { l: '活動 P / 小時', v: this.short(epR.perHour), sub: '不間斷周回' },
          { l: '每體力活動 P', v: this.n(epR.perEnergy), sub: '省體力指標' },
          { l: '推算分數', v: this.short(epR.score), sub: s.scoreMode === 'direct' ? '直接輸入' : '由綜合力推算' }
        ];
        formulaText = epR.detail;
        formulaNote = 'sekai-calculator v0.17（scoot method）：Solo/Auto 用 ⌊score/20000⌋；Multi/Cheer 用 ⌊(score + 0.075×綜合力×5)/17000⌋ + 123。體力倍率 0→1、1→5、2→10、3→15、4→20、5→25、6→27、7→29、8→31、9→33、10→35。';
      } else if (s.ctab === 'eff') {
        calcInputTitle = '效率排行參數';
        calcFields = [];
        // 大卡跟下面排行表用同一個「歌長＋每場間隔」（共用設定）：以前大卡用載入 15 秒、表格用間隔 50 秒，同一首歌兩個數字對不起來
        const effCyc = epR.cycle, effPH = effCyc > 0 ? Math.round(epR.ep * 3600 / effCyc) : 0;
        resultLabel = '目前選曲效率';
        resultValue = this.short(effPH, ' P/h');
        resultSub = (song ? song.t : '未選曲') + ' · ' + epR.time + 's ＋ ' + ivTag + ' · R' + epR.rate;
        resultStats = [
          { l: '每局活動 P（EP）', v: this.n(epR.ep), sub: modeLabels[s.mode] },
          { l: '每分鐘活動 P', v: this.n(effCyc > 0 ? Math.round(epR.ep * 60 / effCyc) : 0), sub: '含間隔' },
          { l: '每小時場次', v: effCyc > 0 ? (3600 / effCyc).toFixed(1) : '—', sub: ivTag },
          { l: '每小時體力', v: this.n(effCyc > 0 ? Math.round((+s.energy || 0) * 3600 / effCyc) : 0), sub: '體力 ' + s.energy + '/場' }
        ];
        formulaText = '每小時活動 P ＝ 每局活動 P × 3600 ÷（歌長＋間隔）';
        formulaNote = '排行依所選難度與模式重算全曲庫；每場間隔（目前 ' + iv + ' 秒）在上方共用設定改，含載入、結算與選歌／配對時間，單人約 20–30 秒、協力車隊常用 45–60 秒。';
      } else if (s.ctab === 'moyu') {
        calcInputTitle = '摸魚表參數';
        calcFields = [
          { k: 'moyuLimit', label: '顯示筆數', value: s.moyuLimit }
        ];
        const mo = this.moyuRanking(s.moyuSort || 'ep', 1, false)[0];
        resultLabel = '目前設定下的最高單局 P';
        resultValue = mo ? this.n(mo.ep) : '—';
        resultSub = mo ? (mo.title + ' · ' + (this.DIFF_NAME[mo.diff] || mo.diff) + ' Lv.' + mo.lv) : '曲庫載入中…';
        resultStats = [
          { l: '每小時 P', v: mo ? this.short(mo.eph) : '—', sub: ivTag },
          { l: '每體力 P', v: mo ? this.n(mo.epe) : '—', sub: '體力 ' + s.energy + '/場' },
          { l: '推算分數', v: mo ? this.short(mo.score) : '—', sub: modeLabels[s.mode] },
          { l: '歌長', v: mo ? (mo.time + 's') : '—', sub: mo ? ('係數 R' + mo.rate) : '' }
        ];
        formulaText = '每首歌先在 綠/藍/黃/紅/紫 五個難度裡挑出活動 P 最高的那一個，再把所有彩譜加回來一起排。';
        formulaNote = '彩譜(APPEND)不參與五選一 —— 它跟同一首歌的其他難度是分開算的，所以有彩譜的歌會出現兩列：一列是五選一的贏家，一列是彩譜本身。同一首歌的歌長固定，所以「最高 P」跟「最高每小時 P」挑出來的難度必然相同。';
      } else if (s.ctab === 'plan') {
        calcInputTitle = '活動試算';
        calcFields = [
          { k: 'goal', label: '目標活動 P', value: s.goal },
          { k: 'cur', label: '目前活動 P', value: s.cur },
          { k: 'planHrs', label: '每天可玩（小時）', value: s.planHrs }
        ];
        resultLabel = '需要場次';
        resultValue = plays ? this.n(plays) : '—';
        resultSub = '距目標 ' + this.short(left) + ' P · 每局 ' + this.n(epR.ep) + ' P';
        resultStats = [
          { l: '所需時間', v: hours >= 1 ? hours.toFixed(1) + ' h' : Math.round(pl.totalMin) + ' 分', sub: '每局 ' + Math.round(epR.cycle) + 's（歌長 ' + epR.time + 's＋' + ivTag + '）' },
          { l: '需要體力', v: this.n(pl.totalEnergy), sub: '每場 ' + s.energy + ' 體力' },
          { l: '差引體力', v: this.n(pl.net), sub: '已扣可回復 ' + this.n(pl.recoverable) },
          { l: '水晶換體力約', v: this.n(pl.crystal), sub: '每 10 體力 100 顆水晶' },
          { l: '約合台幣', v: 'NT$' + this.n(pl.twd), sub: s.jRate + ' 顆水晶／元 · 每 NT$1 ≈ ' + this.n(pl.epPerTwd) + ' 活動 P' }
        ];
        const pi = this.planInfo();
        if (pi.active && plays) resultStats.unshift(
          { l: '剩餘天數', v: pi.daysLeft + ' 天', sub: '到活動結算' },
          { l: '每天要打', v: this.n(pi.perDay) + ' 場', sub: '約 ' + pi.hrsDay + ' 小時' + (pi.feasible ? '' : '，超過每天可玩') },
          { l: '每天體力', v: this.n(pi.energyDay), sub: '自然回復約 48／天' });
        /* 逐日配速：把剩下的場次平均攤到結算前每一天（最後一天只算到結算那一刻），每天列要打幾場、幾小時、累計要到多少 EP、
           體力夠不夠（自然回復 48／天，罐子平均攤）。超過「每天可玩」的天標紅，讓人提早知道要加罐或調目標。 */
        if (pi.active && plays && pi.daysLeft && epR.cycle > 0) {
          const ev0 = this.eventOf(s.live), endMs = new Date(ev0.aggregate_at || ev0.closed_at || ev0.aggregated_at || ev0.end_at).getTime(), now0 = Date.now();
          const days = pi.daysLeft, cap = +s.planHrs || 0, canE = ((+s.lCan || 0) * 10 + (+s.sCan || 0) * 5 + (+s.crys || 0) * 10) / days;
          let remain = plays, cum = +s.cur || 0; const W = ['日', '一', '二', '三', '四', '五', '六'];
          for (let i = 0; i < days; i++) {
            const dayStart = now0 + i * 86400000, dayEnd = Math.min(endMs, dayStart + 86400000), frac = Math.max(0, Math.min(1, (dayEnd - dayStart) / 86400000));
            const g = i === days - 1 ? remain : Math.min(remain, Math.ceil(plays / days)); remain -= g; cum += g * epR.ep;
            const hrs = g * epR.cycle / 3600, energy = g * (+s.energy || 0), rec = 48 * frac + canE, d = new Date(dayStart);
            planDays.push({ d: (d.getMonth() + 1) + '/' + d.getDate() + '（' + W[d.getDay()] + '）' + (i === days - 1 ? ' 結算日' : ''), games: g ? g + ' 場' : '休息', hrs: g ? hrs.toFixed(1) + ' h' : '—', ep: this.short(Math.min(cum, +s.goal || cum)),
              energy: g ? this.n(energy) + (energy > rec ? '／缺 ' + this.n(Math.ceil(energy - rec)) : '') : '—', over: !!(cap && hrs > cap), lack: energy > rec,
              fg: (cap && hrs > cap) ? 'var(--bad)' : 'var(--ink)' });
          }
          planDaysNote = '每天 ' + this.n(Math.ceil(plays / days)) + ' 場、自然回復 48 體力／天' + (canE ? '＋罐子攤 ' + this.n(Math.round(canE)) + '／天' : '') + (cap ? '；每天可玩 ' + cap + ' 小時' : '') + '。體力「缺」的天要補罐或用石。';
        }
        formulaText = '場次 = ⌈(目標 − 目前) ÷ 每局活動 P⌉；時間 = 場次 × (歌長 + 間隔 ' + iv + 's)';
        formulaNote = '可回復體力 = 自然回復小時×2 ＋ 大罐×10 ＋ 小罐×5 ＋ 水晶×10。' + (this.SRV === 'jp' ? '金額欄是用台服的水晶價格換算成台幣，日服請把「水晶 CP」改成你買石的價格（顆／圓）再看，數字單位也跟著變成圓。' : '');
      } else if (s.ctab === 'mult') {
        calcInputTitle = '推隊倍率';
        calcFields = [
          { k: 'leader', label: '隊長 %', value: s.leader },
          { k: 'm1', label: '隊員 1 %', value: s.m1 },
          { k: 'm2', label: '隊員 2 %', value: s.m2 },
          { k: 'm3', label: '隊員 3 %', value: s.m3 },
          { k: 'm4', label: '隊員 4 %', value: s.m4 }
        ];
        const mu = this.mult();
        resultLabel = '推隊倍率';
        resultValue = '×' + mu.toFixed(2);
        resultSub = '隊長 ' + s.leader + '% ＋ 隊員平均';
        const eff = Math.round((mu - 1) * 1000) / 10;   // 實效值（%）＝推隊倍率 − 1：共用設定的「實效值」就是這個數
        resultStats = [{ l: '隊員總和', v: this.n((+s.m1 || 0) + (+s.m2 || 0) + (+s.m3 || 0) + (+s.m4 || 0)) + '%', sub: '÷ 5 計入' },
          { l: '實效值', v: eff + '%', sub: '＝ 推隊倍率 − 100%' + (eff > 288 ? '，超過上限 288%' : '') }];
        formulaText = '[' + (+s.leader || 0) + ' + 100 + (' + [s.m1, s.m2, s.m3, s.m4].map(x => +x || 0).join(' + ') + ') ÷ 5] ÷ 100 = ' + mu.toFixed(2);
        formulaNote = '隊長技能全額計入，隊員技能總和除以 5。推隊倍率 ×' + mu.toFixed(2) + ' 含基本的 100%；共用設定填的「實效值」不含這 100%，所以是 ' + eff + '%（上限 288%）。';
      } else if (s.ctab === 'gacha') {
        calcInputTitle = '抽卡天井';
        calcFields = [
          { k: 'gcC', label: '持有水晶', value: s.gcC },
          { k: 'gcP', label: '已抽次數（貼紙）', value: s.gcP },
          { k: 'gcV', label: '持有交換券', value: s.gcV },
          { k: 'gcDaily', label: '每天約存水晶', value: s.gcDaily },
          { k: 'gcDays', label: '距目標卡池天數', value: s.gcDays }
        ];
        const g = this.gacha(), gb = this.gachaBudget(g);
        resultLabel = '預算內至少中 1 張';
        resultValue = (g.pAfford * 100).toFixed(1) + '%';
        resultSub = '現有水晶可抽 ' + g.afford + ' 次 · 天井 ' + g.ceil + ' 抽';
        resultStats = [
          { l: '期望抽數', v: g.eNo.toFixed(0), sub: '無天井 ≈ ' + this.short(g.eNo * 300) + ' 水晶' },
          { l: '抽到即停', v: g.eCeil.toFixed(1), sub: '含天井保底' },
          { l: '距天井', v: this.short(g.toCeil), sub: '水晶' },
          (+s.gcDays || 0) > 0 ? { l: '屆時水晶', v: this.short(gb.then), sub: (+s.gcDays || 0) + ' 天後 · 可抽 ' + this.n(gb.pulls) + ' 次' }
            : { l: '目前水晶', v: this.short(gb.then), sub: '可抽 ' + this.n(gb.pulls) + ' 次 · 點卡池清單自動帶入天數' },
          { l: '天井差額', v: gb.lack ? this.short(gb.lack) : '足夠', sub: gb.lack ? ('約 NT$' + this.n(gb.twd) + '（' + s.jRate + ' 顆水晶／元）') : '不用儲值' }
        ];
        formulaText = 'P(N) = 1 − (1 − ' + g.p + ')^N';
        formulaNote = this.tl(g.note) + this.tl('。★4 3%、Fes 6%、指定 PU 每張 0.4%；單抽 300 水晶。');
      } else if (s.ctab === 'support') {
        calcInputTitle = '應援活動';
        calcFields = [
          { k: 'spPlays', label: '每天打幾場', value: s.spPlays },
          { k: 'spCur', label: '目前應援點數', value: s.spCur }
        ];
        const sp = this.supportCalc(s), tl = (this.SP_TYPES.find(x => x[0] === s.spType) || [])[1] || s.spType;
        resultLabel = '每場應援點數';
        resultValue = this.n(sp.per);
        resultSub = tl + ' · 火 ' + Math.min(+s.spBoost || 0, sp.arr.length - 1) + '（係數 ' + sp.arr[Math.min(+s.spBoost || 0, sp.arr.length - 1)] + '）× ' + s.spRank + ' 評價（係數 ' + (sp.rank[s.spRank] || 0) + '）';
        const last = sp.personal.slice(-1)[0];
        resultStats = [
          { l: '每天', v: this.n(sp.day), sub: sp.plays + ' 場 × ' + this.n(sp.per) + (sp.daysLeft ? ' · 到結算約 ' + this.n(sp.day * sp.daysLeft) : '') }].concat(sp.personal.length ? [
          { l: '下一段獎勵', v: sp.next ? this.n(sp.next[0]) : (sp.personal.length ? '全部達成' : '—'), sub: sp.next ? ('還要 ' + this.n(sp.need(sp.next[0])) + ' 場 · ' + sp.next[1]) : '' },
          { l: '值得刷到', v: sp.good ? this.n(sp.good[0]) : '—', sub: sp.good ? (sp.cur >= sp.good[0] ? '已達成，之後只剩稱號' : '還要 ' + this.n(sp.need(sp.good[0])) + ' 場' + (sp.plays ? '（約 ' + this.n(Math.ceil(sp.need(sp.good[0]) / sp.plays)) + ' 天）' : '')) : '沒有獎勵資料' },
          { l: '最高一段', v: last ? this.n(last[0]) : '—', sub: last ? ('還要 ' + this.n(sp.need(last[0])) + ' 場' + (sp.plays ? '（約 ' + this.n(Math.ceil(sp.need(last[0]) / sp.plays)) + ' 天）' : '')) : '' }
        ] : [
          // 棋盤版沒有個人得分獎勵：一張說明卡取代三張只寫「—」、看起來像壞掉的卡
          { l: '個人獎勵', v: '無', sub: '這一場沒有個人得分獎勵（棋盤版），只有全體獎勵' }
        ]);
        formulaText = '每場應援點數 = 火數係數 × 評價係數';
        formulaNote = (sp.board ? '第 ' + (sp.ev.n || sp.ev.id) + ' 回是 6.4 新增的棋盤版：master 沒有火數係數與個人得分獎勵，個人獎勵改由棋盤格發放（共 ' + (sp.ev.tiles || 0) + ' 格、' + (sp.ev.turn || 0) + ' 回合）；下面的每場點數借' + (sp.refName || '前幾回') + '的係數，只供參考。' : '') + '係數直接讀' + (this.SRV === 'jp' ? '日服' : '台服') + ' master 的應援活動表' + (sp.ev && !sp.borrowed ? '（第 ' + (sp.ev.n || sp.ev.id) + ' 回）' : '') + '：火 0～10 對應 1／5／10／15／19／23／26／29／31／33／35，S／A／B／C／D 評價對應 20／18／15／10／1，挑戰 Live 固定 10；假設每場都拿到所選評價，實際仍以遊戲內顯示為準。個人獎勵在 25,000 pt 後多半只剩稱號，教學的「40,000 pt 之後沒有資源性價比」也是這個意思。';
      } else if (s.ctab === 'stam') {
        calcInputTitle = '體力回復試算';
        calcFields = [
          { k: 'stCur', label: '目前體力（Live Bonus）', value: s.stCur },
          { k: 'stMax', label: '上限', value: s.stMax },
          { k: 'stTarget', label: '想回到幾點', value: s.stTarget }
        ];
        // 每 30 分鐘自然回復 1 點；一天 48 點。回滿與到目標的時刻用現在時間往後推
        const cur = Math.max(0, +s.stCur || 0), max = Math.max(1, +s.stMax || 10), tgt = Math.min(max, Math.max(0, +s.stTarget || max));
        const toFull = Math.max(0, max - cur) * 30, toTgt = Math.max(0, tgt - cur) * 30;
        const at = min => { const d = new Date(Date.now() + min * 60000); const day = d.toDateString() === new Date().toDateString() ? '今天' : (d.getMonth() + 1) + '/' + d.getDate(); return day + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
        const dur = min => min <= 0 ? '已到' : (min >= 60 ? Math.floor(min / 60) + ' 小時 ' + (min % 60 ? (min % 60) + ' 分' : '') : min + ' 分');
        resultLabel = '回滿還要';
        resultValue = dur(toFull);
        resultSub = toFull > 0 ? ('約 ' + at(toFull) + ' 回滿 ' + max + ' 點') : '已滿';
        resultStats = [
          { l: '到目標 ' + tgt + ' 點', v: dur(toTgt), sub: toTgt > 0 ? at(toTgt) : '已到' },
          { l: '一天自然回復', v: '48 點', sub: '每 30 分鐘 1 點' },
          { l: '目前可打', v: cur + ' 火', sub: '火 10 一場、火 1 十場' },
          { l: '滿了會浪費', v: toFull > 0 ? dur(toFull) + '後' : '現在', sub: '超過上限不再回復' }
        ];
        formulaText = '回復時間 = (目標 − 目前) × 30 分';
        formulaNote = '遊戲的 Live Bonus 每 30 分鐘回復 1 點，上限預設 10（有加成道具或活動加碼時自行改上限）；時刻以你的裝置時間推算。';
      } else if (s.ctab === 'mysekai') {
        calcInputTitle = 'MySekai 採集';
        calcFields = [
          { k: 'msFever', label: '體力倍率（橘體 5／藍體 1）', value: s.msFever },
          { k: 'msStam', label: '消費體力總量', value: s.msStam }
        ];
        const m = this.mysekai();
        resultLabel = '每點體力 P';
        resultValue = this.n(m.per);
        resultSub = 'a = ' + m.a + ' → b = ' + m.b + ' · ' + (+s.msFever >= 5 ? '橘體' : '藍體') + ' ×' + s.msFever;
        resultStats = [
          { l: '木/石/音色', v: this.n(m.per), sub: '1 體力 / 個' },
          { l: '發光草叢/木桶', v: this.n(Math.round(m.per * 0.5)), sub: '0.5 體力' },
          { l: '植物/寶箱', v: this.n(Math.round(m.per * 0.2)), sub: '0.2 體力' },
          { l: '合計', v: this.short(m.total), sub: '消費 ' + s.msStam + ' 體力' }
        ];
        formulaText = 'a = ⌊綜合力 / 45萬⌋（2 位）；b = ⌊(a+1) × (加成+100)/100⌋；每點體力 P = b × 100 × 體力倍率（橘體 5／藍體 1）';
        formulaNote = '共用設定的綜合力與活動加成會直接套用。';
      } else if (s.ctab === 'ctrl') {
        /* 控分速查：活動P 是無條件捨去的，所以分數在同一個 20,000 級距內活動P 一樣。
           想多拿 1 點就得跨過下一階 —— 「還差多少分」正是控分要知道的事。
           概念與計算源自 good果汁 改良的控分表（原作 SYLVIA0x0）。 */
        calcInputTitle = '控分（反推達成方案）';
        calcFields = [
          { k: 'ctrlNow', label: '目前活動 P', value: s.ctrlNow },
          { k: 'ctrlGoal', label: '目標活動 P', value: s.ctrlGoal },
          { k: 'bonus', label: '活動加成 %（留原值＝就用這個加成）', value: s.bonus }
        ];
        const now = Math.max(0, +s.ctrlNow || 0), goal = Math.max(0, +s.ctrlGoal || 0);
        const bo = +s.bonus || 0;
        const D = goal - now;                      // 還差多少活動P
        const MAX_D = 10000;                       // 控分是最後微調用的，差額超過一萬就不是控分了
        /* 單人：base ＝ 100 ＋ ⌊分數/20,000⌋；協力：base ＝ 123 ＋ ⌊(分數 ＋ 0.075×綜合力×5)/17,000⌋（跟 calcEPValue 同一條式子）。
           單局活動P ＝ ⌊base × (1+加成)⌋ × 火倍率（控分表用的曲子係數 100）。分數打得出來才算數：單人滿分實務上約 260 萬、協力約 300 萬。
           「排除過低分數」：要壓到 50 萬分以下的段實戰很難打（得故意漏一大堆），開著就不列；關掉時也排在後面。 */
        const multi = this.ctrlModeOf(s) === 'multi', LOW = 500000, noLow = !!+s.ctrlNoLow;
        const step = multi ? 17000 : 20000, B0 = multi ? 123 : 100, C = multi ? 0.075 * (+s.power || 0) * 5 : 0;
        const MAX_SCORE = multi ? 3000000 : 2600000;
        const MIN_BASE = B0 + Math.floor(C / step), MAX_BASE = B0 + Math.floor((MAX_SCORE + C) / step);
        const ENERGY = [0, 1, 2, 3, 5, 7, 10];
        const k = 1 + bo / 100;
        const scoreOf = base => ({ s1: Math.max(0, Math.ceil((base - B0) * step - C)), s2: Math.min(MAX_SCORE, Math.ceil((base - B0 + 1) * step - C) - 1) });
        const isLow = base => scoreOf(base).s2 < LOW;
        let lowCut = 0;
        // 一段 ＝ 同一配置(火 f、每局 base)打 n 局。先列成表，之後兩段組合只要查表
        const segsFor = kk => {
          const out = [];
          for (const f of ENERGY) {
            const m = this.EM[f] || 1;
            for (let base = MIN_BASE; base <= MAX_BASE; base++) {
              const per = Math.floor(base * kk) * m;
              if (per <= 0 || per > D) continue;
              const low = isLow(base);
              for (let n = 1; n <= 8; n++) {
                const val = per * n;
                if (val > D) break;
                if (low && noLow) { if (kk === k) lowCut++; continue; }
                out.push({ f, m, n, base, per, val, energy: f * n, low });
              }
            }
          }
          return out;
        };
        const better = (x, o) => !o || (x.low ? 1 : 0) < (o.low ? 1 : 0) || ((x.low === o.low) && x.energy < o.energy);
        const segs = D > 0 && D <= MAX_D ? segsFor(k) : [];
        const byVal = new Map();               // 活動P → 最好打（不低分、再省體力）的那一段
        segs.forEach(g => { if (better(g, byVal.get(g.val))) byVal.set(g.val, g); });
        const plans = [];
        const one = byVal.get(D);
        if (one) plans.push({ segs: [one], energy: one.energy, n: one.n });
        // 兩段：主體 ＋ 尾巴。加成湊不出整除時，混搭不同火倍率往往就有解。
        if (D > 0 && D <= MAX_D) {
          const seen = new Set();
          for (const a of segs) {
            const rest = D - a.val;
            if (rest <= 0) continue;
            const b2 = byVal.get(rest);
            if (!b2) continue;
            const key = [a.f, a.n, a.base, b2.f, b2.n, b2.base].join('|');
            const key2 = [b2.f, b2.n, b2.base, a.f, a.n, a.base].join('|');
            if (seen.has(key) || seen.has(key2)) continue;
            seen.add(key);
            plans.push({ segs: [a, b2], energy: a.energy + b2.energy, n: a.n + b2.n });
            if (plans.length > 400) break;
          }
        }
        plans.forEach(x => { x.low = x.segs.some(g => g.low); });
        // 好打的排前面：沒有低分段的先，再比省體力、局數、段數
        plans.sort((x, y) => ((x.low ? 1 : 0) - (y.low ? 1 : 0)) || (x.energy - y.energy) || (x.n - y.n) || (x.segs.length - y.segs.length));
        // 湊不出來時掃鄰近加成（加成可用換卡微調）
        const alts = [];
        if (D > 0 && D <= MAX_D && !plans.length) {
          for (let db = 1; db <= 80 && alts.length < 6; db++) {
            for (const cand of [bo - db * 0.5, bo + db * 0.5]) {
              if (cand < 0 || alts.some(x => x.bonus === cand)) continue;
              const hit = segsFor(1 + cand / 100).filter(g => g.val === D).sort((x, y) => x.energy - y.energy)[0];
              if (hit) alts.push(Object.assign({ bonus: cand }, hit, scoreOf(hit.base)));
            }
          }
        }
        this._ctrlPlans = plans.slice(0, 12).map(pl => Object.assign({}, pl, {
          segs: pl.segs.map(x => Object.assign({}, x, scoreOf(x.base))),
        }));
        this._ctrlAlts = alts;
        this._ctrlOver = D > MAX_D;
        this._ctrlLowCut = lowCut;

        calcInputTitle = '控分（反推達成方案）';
        resultLabel = '還差活動 P';
        resultValue = D > 0 ? this.n(D) : (D === 0 ? '已達標' : '已超過');
        resultSub = D > MAX_D
          ? ('差額 ' + this.n(D) + ' 超過 ' + this.n(MAX_D) + '，控分是最後微調用的')
          : (D > 0
            ? ((multi ? '協力' : '單人') + ' · 目前 ' + this.n(now) + ' → 目標 ' + this.n(goal) + ' · 加成 ' + bo + '% · ' + plans.length + ' 種組合')
            : (D === 0 ? '剛好等於目標' : ('超過目標 ' + this.n(-D) + ' P')));
        resultStats = [];
        formulaText = multi ? '單局活動 P ＝ ⌊(123 ＋ ⌊(歌曲分數 ＋ 0.075×綜合力×5) / 17,000⌋) × (1 ＋ 加成/100)⌋ × 火倍率'
          : '單局活動 P ＝ ⌊(100 ＋ ⌊歌曲分數 / 20,000⌋) × (1 ＋ 加成/100)⌋ × 火倍率';
        formulaNote = (D > MAX_D
          ? '請把差額縮到 ' + this.n(MAX_D) + ' 以內再算 —— 差額大的時候直接照平常打就好，控分是為了最後精準收尾。'
          : D <= 0 ? '把目標活動 P 設得比目前高，就會列出達成方案。'
          : plans.length
            ? '可以分段：不同火倍率混搭常常比單一配置更容易湊到剛好。分數只要落在該段區間內，活動 P 就會命中該段的值。' + (multi ? '協力的分數區間用共用設定的綜合力 ' + this.n(+s.power || 0) + ' 算。' : '')
            : '這個差額用目前加成湊不出剛好的數字' + (noLow && lowCut ? '（已排除要壓到 50 萬分以下的方案，可關掉「排除過低分數」再看）' : '') + '。下方列出最接近、且能精準命中的加成（加成可用換卡微調）。')
          + '　控分表原始資料（独りんぼエンヴィー／蝦・單人 0 體）：good果汁 改良、原作 SYLVIA0x0。';
      } else {
        calcInputTitle = '排位賽';
        calcFields = [
          { k: 'rmAp', label: '我方 PERFECT', value: s.rmAp },
          { k: 'rmAg', label: '我方 GREAT', value: s.rmAg },
          { k: 'rmAd', label: '我方 GOOD', value: s.rmAd },
          { k: 'rmBp', label: '對手 PERFECT', value: s.rmBp },
          { k: 'rmBg', label: '對手 GREAT', value: s.rmBg },
          { k: 'rmBd', label: '對手 GOOD', value: s.rmBd },
          { k: 'rmWin', label: '預估勝率 %', value: s.rmWin },
          { k: 'rmRP', label: '目前 RP（0–5）', value: s.rmRP },
          { k: 'rmCls', label: '目標升 Class 數', value: s.rmCls }
        ];
        const r = this.rankMatch();
        resultLabel = '判定分';
        resultValue = this.n(r.sa) + ' : ' + this.n(r.sb);
        resultSub = r.verdict;
        resultStats = [
          { l: '所需 RP', v: r.needRP, sub: '每 Class 5 RP' },
          { l: '預估場數', v: r.games != null ? this.n(r.games) : '勝率不足', sub: '勝 +1 / 敗 −1' }
        ];
        formulaText = 'PERFECT×3 ＋ GREAT×2 ＋ GOOD×1，高者勝；同分比 PERFECT 數 → 最大連段 → 剩餘 Life';
        formulaNote = '2024/09 起不再降段位，只降 Class。';
      }
      return { calcFields, calcInputTitle, formulaNote, formulaText, planDaysNote, resultLabel, resultStats, resultSub, resultValue };
    },
    pgCalcVals(s, _L) {
      const { boostTable, calcFields, calcInputTitle, chip, effRows, effSortChips, epR, formulaNote, formulaText, modeLabels, moyuFHint, moyuFMode, moyuFilterChips, moyuRows, moyuScopeChips, moyuSort, moyuSortChips, moyuUnit, pl, planDays, planDaysNote, resultLabel, resultStats, resultSub, resultValue, seg, song } = _L;
      const simple = !s.calcAdv && s.ctab === 'ep', songN = song && ((/^(en|ja)$/.test(s.lang) ? '' : song.tc) || song.t);   // 英日介面曲名一律用日文原名
      return {
        calcCols: s.mobile ? '1fr' : '320px 1fr',
        /* 計算中心 */
        presets: Object.keys(this.PRESETS).map(k => Object.assign({ v: k, n: this.PRESETS[k].n }, chip(s.preset === k, 'var(--cta)'))),
        hkTeamBusy: !!s.hkTeamBusy,
        hkTeamBtn: s.hkTeamBusy ? '計算中…' : '從 Haruki 帶入目前隊伍',
        hkTeamMsg: s.hkTeamMsg || '用 Haruki（第三方的遊戲資料工具）的遊戲資料算目前隊伍的綜合力、加成與實效值：讀 Haruki 專區匯入的那份，沒有就讀你綁定的玩家 ID 的公開資料（台服、日服都可以）',
        onHkTeam: async () => {
          if (this.state.hkTeamBusy) return;
          this.setState({ hkTeamBusy: true, hkTeamMsg: '載入組卡引擎與 master 資料（第一次比較久）…' });
          try {
            await this.hzLoad();
            const t = await this.hzTeamStats(this.state.mode);
            // hzTeamStats 回的是推隊倍率（1＋實效值），共用設定存的是實效值：減 1 再夾到上限 2.88
            const sk = Math.max(0, Math.min(2.88, Math.round(((+t.skill || 1) - 1) * 100) / 100));
            this.setState({ hkTeamBusy: false, power: t.power, bonus: t.bonus, skill: sk,
              hkTeamMsg: '已帶入：綜合力 ' + t.power.toLocaleString() + '、加成 ' + t.bonus + '%、實效值 ' + Math.round(sk * 100) + '%' + (t.ev ? '（' + t.ev + '）' : '') });
          } catch (e) { this.setState({ hkTeamBusy: false, hkTeamMsg: (e && e.message) || String(e) }); }
        },
        /* 實效值兩欄以 % 顯示（狀態仍存倍數，data-pct 讓 onField 除以 100）：跟推隊倍率分頁的 ×3.03 不再都叫「倍率」 */
        sharedFields: [
          { k: 'power', label: '隊伍綜合力', value: s.power },
          { k: 'bonus', label: '活動加成 %', value: s.bonus },
          { k: 'skill', label: '實效值（%）', value: +((+s.skill || 0) * 100).toFixed(1), pct: '1' },
          { k: 's6', label: 'S6 實效值（%）', value: +((+s.s6 || 0) * 100).toFixed(1), pct: '1' },
          { k: 'interval', label: '每場間隔（秒）', value: s.interval }
        ],
        /* 共用設定只在算式會用到的分頁顯示（MySekai、控分用綜合力與加成）；手機只有活動 P 精算預設展開 */
        calcSharedOn: ['ep', 'eff', 'moyu', 'plan', 'mysekai', 'ctrl'].includes(s.ctab), calcSharedOpen: !s.mobile || s.ctab === 'ep',
        calcSharedSum: this.n(+s.power || 0) + ' · ' + (+s.bonus || 0) + '% · ' + s.energy + ' 火' + (song ? ' · ' + songN : ''),
        calcAdvOn: !simple,
        calcSimple: simple,
        ...(simple ? this.calcSimpleVals(s, songN, epR, pl) : {}),
        smPower: s.power, smGoal: s.goal, smCur: s.cur,
        onCalcAdv: e => { const on = e.currentTarget.dataset.v === '1'; this.setState(on ? { calcAdv: true } : { calcAdv: false, ctab: 'ep' }); try { localStorage.setItem('sekai-calc-adv', on ? '1' : '0'); } catch (er) {} },
        calcSrvNote: this.SRV === 'jp' ? '日服模式：曲庫已收錄日服曲（含日服限定曲），分數係數來自日服 music_metas；應援活動、榜線與卡池讀日服資料。' : '',
        ctrlModeChips: [{ v: 'solo', n: '單人' }, { v: 'multi', n: '協力' }].map(m => Object.assign(m, chip(this.ctrlModeOf(s) === m.v))),
        ctrlLowOn: !!+s.ctrlNoLow, ctrlLowV: +s.ctrlNoLow ? 0 : 1,
        ctrlLowText: (+s.ctrlNoLow ? '已排除' : '排除') + '過低分數（50 萬分以下）',
        ctrlLowNote: +s.ctrlNoLow && this._ctrlLowCut ? '有些組合要把分數壓到 50 萬以下才打得出來，實戰很難，已先拿掉；關掉開關就會列出來（排在最後）。' : '好打的方案排前面：先列分數都在 50 萬以上的，再比省體力。',
        resultActOn: s.ctab === 'mult',
        resultActText: s.ctab === 'mult' ? '帶入共用設定（實效值 ' + Math.min(288, Math.round((this.mult() - 1) * 1000) / 10) + '%）' : '',
        onResultAct: () => {
          const v = Math.max(0, Math.min(2.88, Math.round((this.mult() - 1) * 100) / 100));
          this.setState({ skill: v }); this._toast('已把實效值 ' + Math.round(v * 100) + '% 填進共用設定' + (this.mult() - 1 > 2.88 ? '（超過上限，已用 288%）' : ''));
        },
        epEmpty: !(s.epSongs && s.epSongs.length),
        epMsg: s.epErr ? s.epErr : '曲庫載入中…（點此重新載入）',
        songRate: 'R' + (song ? song.rate : 100),   // R 跟數字同一個文字節點，術語問號才標在 R100 後面
        songTime: song ? song.time : 0,
        // 英日介面曲名一律用日文原名（台服中文譯名對英日玩家沒有意義），跟歌曲清單一致
        songCur: songN || '尚未選歌',
        songSub: song ? '#' + song.id + (songN !== song.t ? ' · ' + song.t : '') : '點這裡看封面挑一首',
        songImg: song ? this.songJacket(song.id) : '',
        diffChips: this.DIFFS.map(([k, n, c]) => {
          const has = !!(song && song.d && song.d[k]), on = s.diff === k;
          const st = chip(on);   // 選中一律主色實心＋白字（全站同一種「選中」）；難度色只留在左邊的字母徽章
          return Object.assign({ v: k, n, c, lv: has ? song.d[k][0] : '—', op: has ? '1' : '.4', dis: !has, cur: has ? 'pointer' : 'not-allowed' }, st, { fg: on ? '#fff' : 'var(--text)' });
        }),
        boostChips: [0, 1, 2, 3, 5, 7, 10].map(b => Object.assign({ v: b, n: b, mult: '×' + (this.EM[b] || 1) }, chip(s.energy === b, 'var(--cta)'))),
        scoreModeChips: [{ v: 'calc', n: '由綜合力推算' }, { v: 'direct', n: '直接輸入分數' }]
          .map(m => Object.assign(m, chip(s.scoreMode === m.v))),
        scoreHint: s.scoreMode === 'calc'
          ? '用譜面係數 × 綜合力 × 技能倍率推算分數：' + this.n(epR.score) + ' 分'
          : '直接使用你輸入的分數：' + this.n(+s.score || 0) + ' 分',
        isCtrlTab: s.ctab === 'ctrl',
        ctrlPlans: (this._ctrlPlans || []).map((pl, i) => ({
          i: i + 1,
          cost: pl.energy === 0 ? '0 體' : (pl.energy + ' 體'),
          games: pl.n + ' 局',
          tag: pl.segs.length > 1 ? '分 ' + pl.segs.length + ' 段' : '單一配置',
          segs: pl.segs.map(x => ({
            energy: x.f === 0 ? '不用火' : ('火 ' + x.f),
            games: x.n + ' 局',
            per: '每局 ' + this.n(x.per) + ' P',
            sub: this.n(x.per * x.n) + ' P 小計',
            score: '分數 ' + this.n(x.s1) + ' ～ ' + this.n(x.s2),
          })),
        })),
        ctrlHasPlans: !!(this._ctrlPlans || []).length,
        ctrlOver: !!this._ctrlOver,
        ctrlAlts: (this._ctrlAlts || []).slice(0, 6).map(x => ({
          bonus: '加成 ' + x.bonus + '%',
          detail: (x.f === 0 ? '不用火' : '火 ' + x.f) + ' × ' + x.n + ' 局 · 分數 '
            + this.n(x.s1) + ' ～ ' + this.n(x.s2),
        })),
        ctrlHasAlts: !!(this._ctrlAlts || []).length,
        hasMoyuTable: s.ctab === 'moyu',
        moyuRows,
        moyuSortChips,
        moyuScopeChips,
        moyuQ: s.moyuQ,
        moyuFilterChips,
        moyuFOn: moyuFMode !== 'none',
        moyuFN: s.moyuFN,
        moyuFUnit: moyuFMode === 'min' ? moyuUnit : '%',
        moyuFHint,
        moyuQHint: s.moyuQ ? ('「' + s.moyuQ + '」符合 ' + moyuRows.length + ' 列') : '',
        moyuTitle: '摸魚表 · ' + (moyuSort === 'score' ? '單局分數' : moyuSort === 'eph' ? '每小時活動 P' : moyuSort === 'epe' ? '每體力活動 P' : '單局活動 P'),
        moyuCols: s.mobile ? '30px minmax(0,1fr) 84px' : '38px minmax(0,1fr) 110px 104px',
        moyuNote: modeLabels[s.mode] + ' · 加成 ' + s.bonus + '% · 體力 ' + s.energy + ' · 共 ' + moyuRows.length + ' 列',
        moyuEmptyText: s.moyuQ ? ('沒有曲名符合「' + s.moyuQ + '」。') : (moyuFMode !== 'none' ? '目前的自訂篩選沒有任何結果，把 n 放寬一點或改成不篩選。' : '曲庫還沒載入完，或目前的篩選沒有任何結果。'),
        moyuEmpty: s.ctab === 'moyu' && !moyuRows.length,
        hasEffTable: s.ctab === 'eff',
        effRows,
        effSortChips,
        effTitle: (s.effSort === 'score' ? '單首分數' : s.effSort === 'ep' ? '單局活動 P' : '時間效率') + ' TOP 15',
        effCols: s.mobile ? '30px minmax(0,1fr) 82px' : '38px minmax(0,1fr) 110px 110px',
        effNote: modeLabels[s.mode] + ' · ' + s.diff + ' · 體力 ' + s.energy,
        hasPlanCards: s.ctab === 'plan',
        planTierChips: s.ctab === 'plan' ? this.planTierChips(s) : [],
        planHasTiers: s.ctab === 'plan' && this.planTierChips(s).length > 0,
        planNoTiers: s.ctab === 'plan' && !this.planTierChips(s).length,
        planCanCur: (s.pdata || {}).myScore != null,
        planMyScore: this.short((s.pdata || {}).myScore || 0),
        planTierNote: '點一段把「預測終線」帶入目標活動 P' + ((this.planInfo().active) ? '，並依剩餘 ' + this.planInfo().daysLeft + ' 天攤成每天要打的場數。' : '。'),
        hasGcUpcoming: s.ctab === 'gacha' && this.gcUpcoming(s).length > 0,
        gcUpcoming: s.ctab === 'gacha' ? this.gcUpcoming(s) : [],
        calcPresetChips: (s.calcPresets || []).map(p => ({ n: p.n })),
        calcSaveOpen: !!s.calcSaveOpen,
        calcSaveName: s.calcSaveName || '',
        // 手機版排行表只有 3 欄：次要數字併進第 3 欄下方，不再掉進 30px 的序號欄斷成兩行
        rowSubIn: s.mobile ? 'block' : 'none',
        rowSubCell: s.mobile ? 'none' : 'block',
        // 逐日配速：手機版收掉「時間」欄，體力（缺口）才放得下一行
        planCols: s.mobile ? '1.5fr .8fr 1fr 1.2fr' : '1.4fr .8fr .7fr 1fr 1.2fr',
        planTimeDisp: s.mobile ? 'none' : 'block',
        planFields: [
          { k: 'natHr', label: '自然回復（小時）', value: s.natHr },
          { k: 'lCan', label: '大罐（×10）', value: s.lCan },
          { k: 'sCan', label: '小罐（×5）', value: s.sCan },
          { k: 'crys', label: '石換體（×10）', value: s.crys },
          { k: 'jRate', label: '水晶 CP（顆／元）', value: s.jRate }
        ],
        planSummary: '約合 NT$' + this.n(pl.twd) + '（每 NT$1 ≈ ' + this.n(pl.epPerTwd) + ' 活動 P）｜需要 ' + this.n(pl.totalEnergy) + ' 體力，可回復 ' + this.n(pl.recoverable) + '（自然 ' + (+s.natHr || 0) * 2 + '／大罐 ' + (+s.lCan || 0) * 10 + '／小罐 ' + (+s.sCan || 0) * 5 + '／水晶 ' + (+s.crys || 0) * 10 + '），差引 ' + this.n(pl.net) + ' 體力 ≈ ' + this.n(pl.crystal) + ' 顆水晶。',
        calcTabs: [
          { v: 'ep', n: '活動 P 精算' }, { v: 'eff', n: '效率排行' }, { v: 'moyu', n: '摸魚表' }, { v: 'plan', n: '活動試算' },
          { v: 'mult', n: '推隊倍率' }, { v: 'gacha', n: '抽卡天井' },
          { v: 'support', n: '應援活動' }, { v: 'mysekai', n: 'MySekai' }, { v: 'stam', n: '體力回復' }, { v: 'rank', n: '排位賽' }, { v: 'ctrl', n: '控分速查' }
        ].map(t => Object.assign(t, seg(s.ctab === t.v), { on: s.ctab === t.v ? 'true' : 'false' })),
        showSpChips: s.ctab === 'support',
        spTypeChips: this.SP_TYPES.map(([v, n]) => Object.assign({ v, n }, chip(s.spType === v))),
        spBoostChips: (s.ctab === 'support' ? this.supportCalc(s).arr : []).map((r, i) => Object.assign({ v: i, n: i, mult: '×' + r }, chip(Math.min(+s.spBoost || 0, (this.supportCalc(s).arr.length - 1)) === i, 'var(--cta)'))),
        spRankChips: ['S', 'A', 'B', 'C', 'D'].map(v => Object.assign({ v, n: v + ' 評價' }, chip(s.spRank === v))),
        hasSpTable: s.ctab === 'support' && this.supportCalc(s).personal.length > 0,
        spTableTitle: (() => { if (s.ctab !== 'support') return ''; const sp = this.supportCalc(s); return sp.ev ? ('第 ' + (sp.ev.n || sp.ev.id) + ' 回個人獎勵（' + this.dr(new Date(sp.ev.s), new Date(sp.ev.agg)) + '）') : '個人獎勵'; })(),
        spDateNote: (() => {
          if (s.ctab !== 'support') return '';
          const sp = this.supportCalc(s), ev = sp.ev;
          if (!ev) return s.supEvents ? (this.SRV === 'jp' ? '日服' : '台服') + ' master 目前沒有應援活動資料。' : '載入應援活動資料…';
          if (sp.phase === 'soon') return '下一場 ' + this.md(new Date(ev.s)) + ' 開始，' + this.md(new Date(ev.agg)) + ' 結算。';
          if (sp.phase === 'on') return '進行中：' + this.md(new Date(ev.agg)) + ' ' + new Date(ev.agg).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }) + ' 結算（剩 ' + this.dur(ev.agg - Date.now()) + '），獎勵領取到 ' + this.md(new Date(ev.c)) + '。';
          if (sp.phase === 'closing') return '已結算，獎勵領取到 ' + this.md(new Date(ev.c)) + '。';
          // 實際資料跟推測分開寫：推測那段標明「推測」
          return '上一場 ' + this.dr(new Date(ev.s), new Date(ev.agg)) + '。（推測）近年大約在一月底～二月與九月底～十月各一場；下一場進 master 後日曆與這頁會自動更新。';
        })(),
        spRows: (() => {
          if (s.ctab !== 'support') return [];
          const sp = this.supportCalc(s);
          return sp.personal.map(r => { const done = sp.cur >= r[0], isGood = sp.good && sp.good[0] === r[0];
            return { score: this.n(r[0]), reward: r[1], need: done ? '已達成' : (sp.per > 0 ? this.n(sp.need(r[0])) + ' 場' : '—'),
              rowBg: isGood ? 'var(--sup-bg)' : (done ? 'var(--card-2)' : 'transparent'), fg: done ? 'var(--text-3)' : 'var(--ink)', mark: isGood ? '值得刷到這' : '' }; });
        })(),
        spTotalRows: (() => { if (s.ctab !== 'support') return []; const sp = this.supportCalc(s); return sp.total.map(r => ({ score: r[0] >= 1e8 ? (r[0] / 1e8).toLocaleString('zh-TW') + ' 億' : this.n(r[0]), reward: r[1] })); })(),
        hasSpTotal: s.ctab === 'support' && this.supportCalc(s).total.length > 0,
        calcInputTitle,
        calcFields,
        showModeChips: s.ctab === 'ep' || s.ctab === 'eff' || s.ctab === 'moyu' || s.ctab === 'plan',
        modeChips: [
          { v: 'solo', n: '個人' }, { v: 'auto', n: '自動' }, { v: 'multi', n: '協力' }, { v: 'cheer', n: '排位對戰' }
        ].map(m => Object.assign(m, chip(s.mode === m.v))),
        showGcTarget: s.ctab === 'gacha',
        resultLabel,
        resultValue,
        resultSub,
        resultStats,
        planDays,
        hasPlanDays: planDays.length > 0,
        planDaysNote,
        hasBoostTable: s.ctab === 'ep',
        boostTable,
        showFormula: this.props.showFormulas !== false,
        formulaText,
        formulaNote,
        onPreset: e => this.applyPreset(e.currentTarget.dataset.v),
        onPlanTier: e => { const d = e.currentTarget.dataset, goal = +d.v || 0; this.setState({ planTier: +d.rank || 0, goal }); try { localStorage.setItem('sekai-app-goal', String(goal)); } catch (e2) {} },
        onPlanCur: () => { const pd = this.state.pdata || {}; if (pd.myScore == null) { this._toast('還沒對到你的名次'); return; } this.setState({ cur: pd.myScore }); try { localStorage.setItem('sekai-app-cur', String(pd.myScore)); } catch (e) {} },
        onGcDays: e => this.setState({ gcDays: +e.currentTarget.dataset.v || 0 }),
        /* 存設定：以前用 window.prompt（TWA／WebView 常被擋），同名直接覆蓋、超過 12 組默默丟掉最舊的。
           現在是站內的輸入列，同名先問要不要覆蓋，滿 12 組先說會刪掉哪一組 */
        onCalcSave: () => this.setState({ calcSaveOpen: !this.state.calcSaveOpen, calcSaveName: '' }),
        onCalcSaveCancel: () => this.setState({ calcSaveOpen: false, calcSaveName: '' }),
        onCalcSaveKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.calcSaveDo(); } else if (e.key === 'Escape') this.setState({ calcSaveOpen: false }); },
        onCalcSaveDo: () => this.calcSaveDo(),
        onCalcLoad: e => { const n = e.currentTarget.dataset.n, p = (this.state.calcPresets || []).find(x => x.n === n); if (!p) return; this.setState(Object.assign({ preset: '' }, p.v || {})); this._toast('已套用「' + n + '」'); },
        onCalcDel: e => { const n = e.currentTarget.dataset.n; if (!window.confirm('刪除「' + n + '」？')) return; const prev = this.state.calcPresets || [], next = prev.filter(x => x.n !== n), put = v => { this.setState({ calcPresets: v }); try { localStorage.setItem('sekai-calc-presets', JSON.stringify(v)); } catch (e2) {} }; put(next); this._toastUndo('已刪除「' + n + '」', () => put(prev), 8000); },
        onReloadEp: () => this.loadEpSongs(true),
        onCalcPickSong: () => {
          const L = this.state.epSongs || [];
          if (!L.length) { this.loadEpSongs(true); return; }
          this.pickSong({ title: '選曲（活動 PT 係數）', value: this.state.songKey, items: L.map(x => ({ id: x.id, t: (/^(en|ja)$/.test(this.state.lang) ? '' : x.tc) || x.t, alt: x.t, sub: 'R' + x.rate + ' · ' + x.time + 's' })), onPick: id => this.setState({ songKey: +id }) });
        },
      };
    },
  };
}
