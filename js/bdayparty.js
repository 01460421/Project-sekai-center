/* 豆森生日派對（/bdayparty）的程式：js/app.js 的 loadBday() 跟 data/bday-party.js 一起延後載入，
   用 bpMembers.call(app) 拿到方法再 Object.assign 到元件上（同 js/exchanges.js），不佔首屏的 app.min.js。 */
export function bpMembers() {
  return {
    BP_PT: 100,   // 每個露水的基本 pt（遊戲內顯示；master 沒有這個欄位）
    /* 雙葉（限定採集點）的社群實測（Game8、八神。的 400 輪紀錄，2026）：四區各 7 株共 28 株，一株 2.5 LIVE BONUS、約 42 個露水 */
    BP_SPROUT: { n: 28, dew: 42, lb: 2.5 },
    /* 收集期 3 天的自然回復上限：LIVE BONUS 每 30 分鐘回 1、上限 10，每 5 小時上線清一次＝一天 48、三天 144 */
    BP_NAT_LB: 144,
    BP_AREAS: ['最初的草地', '心願的沙灘', '繽紛的花田', '被遺忘之地'],
    /* 卡片等級的總 EXP（master levels.json 的 card），算「拿滿的練習譜夠升幾級」用 */
    BP_CARD_EXP: [0, 3000, 7000, 12000, 17400, 23200, 29400, 36000, 43000, 50400, 58200, 66400, 75000, 84000, 93400, 103200, 113400, 124000, 135000, 146400, 158200, 170400, 183000, 196000, 209400, 223200, 237400, 252000, 267000, 282400, 298200, 314400, 331000, 348000, 365400, 383200, 401400, 420000, 439000, 458400, 478200, 498400, 519000, 540000, 561400, 583200, 605400, 628000, 651000, 674400, 698200, 722400, 747000, 772000, 797400, 823200, 849400, 876000, 903000, 930400],
    bpCardExp() { return this.BP_CARD_EXP; },
    /* 文字攻略（給 Discord／LINE 貼）：這一場的日程、策略與常見問題 */
    bpGuideText() {
      const v = this.bpView(this.state); if (!v.bpReady) return '';
      const L = ['【' + v.bpWho + '的豆森生日派對 · 慶典之花攻略】', v.bpDew + ' → ' + v.bpFl, ''];
      L.push('■ 時程'); v.bpTimes.forEach(t => L.push(' · ' + t.k + '：' + t.v));
      const jt = v.bpJpT ? '（說明裡的時刻為日本時間）' : '';
      L.push('', '■ 怎麼拔才不虧' + jt); v.bpRules.forEach(r => L.push(' · ' + r.k + '：' + r.d));
      L.push('', '■ 日程' + jt); v.bpPlan.forEach(x => L.push(' · ' + x.t + '　' + x.k + '：' + x.d));
      L.push('', '■ 情形對照：' + v.bpScTitle);
      v.bpScen.forEach(r => L.push(' · ' + r.bon + '（' + r.n + '）：一朵 ' + r.perFl + ' 個露水；只靠自然回復可開 ' + r.nat + '；只做蛋糕 ' + r.cake + ' LIVE BONUS；做齊家具 ' + r.fxLb + ' LIVE BONUS（' + r.fxCan + '）；拿滿 ' + v.bpMaxReq + ' 朵 ' + r.mxLb + ' LIVE BONUS（' + r.mxCan + '）'));
      L.push('（' + v.bpScNote + '）');
      if (v.bpHasFx) { L.push('', '■ 生日家具（' + v.bpFxTotal + '）'); v.bpFxRows.forEach(r => L.push(' · ' + r.name + ' ' + r.costT + '（累計 ' + r.cum + '：' + r.dew + ' 個露水、' + r.lb + ' LIVE BONUS、大罐 ' + r.can + '）')); }
      L.push('', '■ 開滿 ' + v.bpMaxReq + ' 朵的獎勵：LIVE BONUS 飲料 ' + v.bpCanN + ' 罐、' + v.bpExpTk + '（' + v.bpExpN + ' EXP，可把一張卡從 Lv1 升到 ' + v.bpExpLv + '）、' + v.bpSklTk);
      L.push('', '■ 常見問題'); v.bpQa.forEach(x => L.push('Q：' + x.q, 'A：' + x.a, ''));
      L.push('（雙葉掉落量為社群實測；期間、加成與獎勵讀自遊戲 master）', location.origin + '/app.html?page=bdayparty');
      return L.join('\n');
    },
    bpQa() {
      return [
        ['可以一次把露水全部倒完嗎？', '可以。每次慶典之花盛開，雙葉都會重生一大批，2～3 株的露水就夠開一朵，所以雙葉可以當作拔不完：拔 → 倒 → 開花 → 再拔，一次倒完也不會少拿。唯一要等的是：打算抽當年生日卡的話，抽到之前別大量倒（每個露水少 50 pt）。'],
        ['要第一天拔，還是最後一天再拔？', '什麼時候拔都可以，雙葉的數量可以當作無限，真正的上限是體力。但別到最後才卡點拔：200 朵的家具據說要拔一個多小時。'],
        ['雙葉什麼時候重生？', '每次慶典之花盛開（在慶典的庭園倒滿 10,000 pt）都會重生一大批，2～3 株的露水就夠開下一朵，所以拔不完；每天 05:00 與 17:00 一般素材刷新時也會補。收集期（生日前 3 天 00:00 到生日前一天 23:59）過了就不會再長。'],
        ['藍色體力跟黃色體力要怎麼分？', '拔雙葉拿到的活動 PT 比採集一般素材少，所以每天的藍色體力優先拿去拔雙葉，黃色體力留給一般採集。同樣 10 藍色體力＋10 黃色體力：花藍色拔 4 株雙葉、黃色挖 10 個礦，活動 PT 會比黃色拔雙葉、藍色挖礦多。'],
        ['怎麼屯體力，00:00 一開就能大拔？', '收集開始前一天的早上 5 點就開始存。以穗波 10/27 生日為例：24 日 00:00 開始收集露水，就算好在 23 日 05:00 打歌用的體力差 1 就自然回滿；05:00 地圖刷新後進豆森，把打歌用的體力灌進豆森的體力條、不要花，當天自然回復的也都灌進去。24 日 00:00 一到，就有原本一整條＋19 小時自然回復的 38＋早上存進去的 24（日服）可以馬上拔雙葉。打歌用的體力也可以屯到 00:00 收集開始後再打 LIVE，多賺一點露水。'],
        ['00:00 有什麼要做的？', '生日前 3 天與生日當天的 00:00，一般採集區域也會刷新，記得趁機多拿豆森素材。'],
        ['拔一株要多少 LIVE BONUS？給多少露水？', '社群實測：一株 2.5 LIVE BONUS、約 42 個露水（每 1 LIVE BONUS 約 16.8 個）。四區各 7 株共 28 株，一輪約 1,176 個露水、70 LIVE BONUS。一般採集每 1 LIVE BONUS 約 8 個、打 LIVE 約 5 個，所以 LIVE BONUS 只花在雙葉上最划算。'],
        ['開滿 400 朵要多少 LIVE BONUS？', '全用雙葉的話：沒有加成卡 40,000 個露水 ≈ 2,381 LIVE BONUS；有當年生日卡 26,667 個 ≈ 1,588；當年＋往年 4 張 19,048 個 ≈ 1,134。扣掉收集期 3 天的自然回復（最多 144）與獎勵的 55 小罐，大約還要喝 219／139／94 大罐。'],
        ['做完全部生日家具要多少罐子？', '五件分別要 3、10、20、50、200 朵，全部 283 朵。全用雙葉：沒有加成卡 28,300 個露水 ≈ 1,685 LIVE BONUS；當年生日卡 18,867 個 ≈ 1,124；當年＋往年 4 張 13,477 個 ≈ 803。扣掉自然回復 144 與 283 朵前領到的 38 小罐，大約還要喝 151／95／63 大罐。只做蛋糕開派對的話 8～18 LIVE BONUS 就夠，不用喝罐。'],
        ['不喝罐子能拿多少？', '估算：只靠收集期 3 天 LIVE BONUS 的自然回復（每 5 小時上線一次，共 144），沒有加成卡約 24 朵、當年生日卡約 36 朵、當年＋往年 4 張約 50 朵。玩家實測（沒有生日卡、不喝罐）：非推角體力只拿來打歌、不拔雙葉，大約 13 朵，剛好做蛋糕＋花束；次推只拔雙葉、體力全灌進豆森，勉強 33 朵，剛好做蛋糕＋花束＋氣球。50 朵與 200 朵的家具就要喝罐。'],
        ['值得拿滿 400 朵嗎？', '推角才建議拿滿（最高階生日稱號在 400 朵）。其他角色做完想要的家具就好：蛋糕 3 朵就能開派對，全部生日家具 283 朵。中間 25、45、70、115、165、225、300 朵是大獎階段：稱號升級與 LIVE BONUS 飲料，加上練習譜（45、115、225）或技能升級譜（25、70、165、300）。'],
        ['拿滿的經驗值夠升滿一張卡嗎？', '不夠。400 朵共練習譜（中級）50 張＝500,000 EXP，可以把一張卡從 Lv1 升到 Lv42。★4 從 Lv1 到 Lv50 要 674,400 EXP（68 張中級），特訓後 50→60 再 256,000（26 張），1→60 共 930,400（94 張）；★3 從 1 到 40 要 458,400（46 張）、特訓後 40→50 再 216,000（22 張）。技能升級譜（中級）5 張＝250 技能 EXP，剛好把一張 ★3 的技能從 Lv1 升到 Lv4（★4 要 10,000、生日卡要 5,000）。'],
        ['加成卡要放在隊伍裡嗎？', '不用，持有就算。當年的新生日卡 +50%、往年的生日卡每張 +15%（台服目前往年最多 4 張、合計 +110%；日服 2026 年起往年 5 張、合計 +125%）；加成算在倒進去的那一刻，所以先抽卡再倒。'],
        ['招募貼紙換露水划算嗎？', '1 張換 150 個，最多 200 次；換成員要 100 張。要換成員就別換露水，換完還有剩、又差一點露水才考慮。'],
        ['剩下的露水會怎樣？', '道具說明寫明只能用在當年這場生日活動，截止（生日後 2 天 23:59）之後就沒用了，記得倒完。'],
        ['什麼時候能做家具、開派對？', '活動期間用慶典之花做生日家具（截止後就不能做了）；生日當天起擺上生日蛋糕就能開生日派對。'],
      ].map(([q, a]) => ({ q, a }));
    },
    bpView(s) {
      const B = s.bday;
      if (!B || !(B.parties || []).length) return { bpReady: false, bpLoading: !B && !s.dbErr, bpErrOn: !B && !!s.dbErr, bpErr: s.dbErr || '' };
      const now = Date.now(), P = B.parties, AS = this.ASSET, N = B.names || {};
      const nm = k => N[k] || ['', '', 0];
      const cur = P.find(x => x[2] <= now && now <= x[4]) || P.find(x => x[2] > now) || P[P.length - 1];
      const p = P.find(x => String(x[0]) === String(s.bpId)) || cur;
      const [pid, cid, st, bd, en, dewId, flId, per, bonus, totals] = p;
      const dew = nm('material:' + dewId), fl = nm('mysekai_material:' + flId), who = this.charShort(cid) || ('#' + cid);
      const f = ms => this.dbDate(ms, true), md = ms => { const d = new Date(ms + (this.SRV === 'jp' ? 9 : 8) * 36e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };   // 生日是伺服器的日期：以前用裝置時區，在台灣看日服（生日 00:00 JST＝前一天 23:00）每位都少一天
      const left = ms => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? d + ' 天 ' + h + ' 小時' : h ? h + ' 小時 ' + (m % 60) + ' 分' : (m % 60) + ' 分'; };
      const phase = now < st ? 'soon' : now < bd ? 'collect' : now <= en ? 'pour' : 'over';
      const PH = { soon: ['還沒開始', left(st - now) + '後開始收集露水', '#8b93ac'], collect: ['收集露水中', '收集截止還有 ' + left(bd - now), '#3ea76a'],   // 生日當天 00:00 就是收集截止，直接講截止
        pour: ['澆灌與做家具中', '距結束還有 ' + left(en - now), '#e0508a'], over: ['已結束', f(en) + ' 結束', '#8b93ac'] }[phase];
      /* 加成卡：沒手動勾過的，照收集率勾選的「持有」帶入 */
      const ownMap = s.bpOwn || {}, owned = this.ownSet ? this.ownSet() : new Set();
      let bonusSum = 0;
      const cards = bonus.map(([id, rate]) => {
        const c = this.cardById(id), on = ownMap[id] != null ? !!ownMap[id] : owned.has(id);
        if (on) bonusSum += rate;
        return { id, rate: '+' + rate + '%', on, onS: on ? '1' : '0', name: c ? c[7] : '#' + id, img: c ? this.cardImg(c[8], c[2]) : '', hasImg: !!c, isNew: rate >= 50,
          bd: on ? 'var(--cta)' : 'var(--border)', bg: on ? 'color-mix(in oklab,var(--cta) 12%,var(--card))' : 'var(--card)', op: '1', pressed: on ? 'true' : 'false' };   // 沒勾的淡一點，選與沒選看得出差別
      });
      const pt = this.BP_PT * (100 + bonusSum) / 100;
      const dewBad = s.bpDew !== '' && s.bpDew != null && +s.bpDew < 0;   // 輸入負數要提示，不要默默當 0
      const dewN = Math.max(0, Math.floor(+s.bpDew || 0)), maxReq = totals.length ? totals[totals.length - 1][0] : 0;
      const goal = Math.max(0, Math.floor(+s.bpGoal || 0)) || maxReq;
      const haveBad = +s.bpHave < 0, have = Math.max(0, Math.floor(+s.bpHave || 0));   // 已收集（這一場累計開過）的慶典之花
      const more = Math.floor(dewN * pt / per), flowers = have + more, rest = dewN * pt - more * per;   // flowers＝已收集＋現有露水再開的
      const dewFor = n => Math.ceil(n * per / pt);
      /* 累計獎勵：每一階的內容＋到目標為止的總計（罐子＝LIVE BONUS 飲料、經驗值＝練習譜） */
      const itemV = ([t, i, q]) => { const x = nm(t + ':' + i); return { n: x[0] || (t + ' #' + i), img: x[1] ? AS + '/' + x[1] : '', hasImg: !!x[1], q: t === 'honor' ? '' : '×' + this.n(q), honor: t === 'honor' }; };
      const sum = {}, add = (t, i, q) => { const k = t + ':' + i; sum[k] = (sum[k] || 0) + q; };
      const rows = totals.map(([req, bx]) => {
        const items = (B.boxes || {})[bx] || [];
        if (req <= goal) items.forEach(([t, i, q]) => add(t, i, q));
        const big = items.some(x => x[0] === 'honor');
        return { req: this.n(req) + ' 朵', dew: this.n(dewFor(req)), got: req <= flowers, inGoal: req <= goal, big, items: items.map(itemV),
          bg: req <= flowers ? 'color-mix(in oklab,#3ea76a 10%,transparent)' : big ? 'color-mix(in oklab,var(--accent) 6%,transparent)' : 'transparent' };
      });
      const tot = (t) => Object.keys(sum).filter(k => k.startsWith(t + ':')).map(k => ({ k, n: nm(k)[0], v: nm(k)[2], q: sum[k], img: nm(k)[1] ? AS + '/' + nm(k)[1] : '' }));
      const cans = tot('boost_item'), prac = tot('practice_ticket'), skl = tot('skill_practice_ticket');
      const canN = cans.reduce((a, x) => a + x.q, 0), canLb = cans.reduce((a, x) => a + x.q * (x.v || 1), 0);
      const expN = prac.reduce((a, x) => a + x.q * x.v, 0), sklN = skl.reduce((a, x) => a + x.q * x.v, 0);
      const others = Object.keys(sum).filter(k => !/^(boost_item|practice_ticket|skill_practice_ticket|honor):/.test(k))
        .map(k => ({ n: nm(k)[0], img: nm(k)[1] ? AS + '/' + nm(k)[1] : '', hasImg: !!nm(k)[1], q: '×' + this.n(sum[k]) }));
      const titles = Object.keys(sum).filter(k => k.startsWith('honor:')).length;
      const next = totals.find(([req]) => req > flowers);
      /* 生日家具：家具圖鑑的「生日派對 id」欄＋製作素材裡的慶典之花數量 */
      const fx = ((s.fixtures && s.fixtures.rows) || []).filter(r => r[13] === pid).map(r => {
        const c = (r[10] || []).find(m => m[0] === flId); return { name: r[1], img: this.fixImg(r), cost: c ? c[1] : 0, costT: (c ? c[1] : 0) + ' 朵' };
      }).sort((a, b) => a.cost - b.cost);
      const fxSum = fx.reduce((a, x) => a + x.cost, 0);
      /* 雙葉與 LIVE BONUS：剩下的露水全部靠雙葉的話要拔幾輪、花多少 LIVE BONUS（不含自然回復與招募貼紙兌換） */
      const SP = this.BP_SPROUT, perLb = SP.dew / SP.lb, roundDew = SP.n * SP.dew, roundLb = SP.n * SP.lb;
      const needFl = Math.max(0, goal - have), needDew = Math.max(0, dewFor(needFl) - dewN), needLb = Math.ceil(needDew / perLb);
      const perFlowerDew = Math.ceil(per / pt);
      /* 情形對照：不同加成下，只做蛋糕／做齊家具／拿滿各要多少 LIVE BONUS；大罐＝扣掉收集期的自然回復與已領到的獎勵小罐後還要喝的 */
      const NAT = this.BP_NAT_LB, fxAll = fxSum || 283;
      const rewLb = n => totals.filter(([req]) => req <= n).reduce((a, [, bx]) => a + ((B.boxes || {})[bx] || []).filter(x => x[0] === 'boost_item')
        .reduce((b, [, i, q]) => b + q * (nm('boost_item:' + i)[2] || 1), 0), 0);
      const cost = (bon, n) => { const d = Math.ceil(n * per / (this.BP_PT * (100 + bon) / 100)), lb = Math.ceil(d / perLb);
        return { d, lb, can: Math.ceil(Math.max(0, lb - NAT - rewLb(n)) / 10) }; };
      const bonMax = bonus.reduce((a, b) => a + b[1], 0), pastN = bonus.filter(b => b[1] < 50).length;
      const scBase = [[0, '沒有加成卡'], [15, '往年生日卡 1 張'], [50, '只有當年生日卡'], [65, '當年＋往年 1 張']];
      if (bonMax > 65) scBase.push([bonMax, '當年＋往年 ' + pastN + ' 張（全收）']);
      if (!scBase.some(x => x[0] === bonusSum)) scBase.push([bonusSum, '你勾的加成卡']);
      const scen = scBase.sort((a, b) => a[0] - b[0]).map(([bon, n]) => {
        const ptB = this.BP_PT * (100 + bon) / 100, c3 = cost(bon, 3), cf = cost(bon, fxAll), cm = cost(bon, maxReq), me = bon === bonusSum;
        return { n: me ? n + '（你目前）' : n, bon: '+' + bon + '%', me, bg: me ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
          perFl: this.n(Math.ceil(per / ptB)), nat: this.n(Math.floor(NAT * perLb * ptB / per)) + ' 朵',
          cake: this.n(c3.lb), fxLb: this.n(cf.lb), fxCan: cf.can ? '大罐 ' + this.n(cf.can) : '不用喝', mxLb: this.n(cm.lb), mxCan: cm.can ? '大罐 ' + this.n(cm.can) : '不用喝' };
      });
      /* 生日家具：照便宜到貴累計，用目前勾的加成算露水、LIVE BONUS 與要喝的大罐 */
      let cum = 0;
      const fxRows = fx.map(x => { cum += x.cost; const c = cost(bonusSum, cum);
        return { name: x.name, img: x.img, costT: x.costT, cum: this.n(cum) + ' 朵', dew: this.n(c.d), lb: this.n(c.lb), can: c.can ? this.n(c.can) : '0' }; });
      const fxC = cost(bonusSum, fxAll), fxC0 = cost(0, fxAll), fxCm = cost(bonMax, fxAll);
      /* 日程（畫面顯示本機時間）。收集開始是伺服器時間 00:00，前一天 05:00（地圖刷新）＝ st − 19 小時，從這時開始屯體力 */
      const gachaAt = bd - 4 * 86400000, hoardAt = st - 19 * 3600000;
      const plan = [
        { t: '約 ' + f(gachaAt), k: '生日卡池開始', d: '當年的新生日卡（+50%）在這時就抽得到，比收集期早一天。要抽的話先抽：每個露水的 pt 是「倒進去那一刻」持有的加成算的。' },
        { t: f(hoardAt), k: '開始屯體力', d: '算好打歌用的體力在這時差 1 就回滿；地圖刷新後進豆森，把它灌進豆森的體力條、不要花，今天自然回復的也都灌進去，留到 00:00 一口氣拔雙葉。' },
        { t: f(st), k: '收集開始', d: '四個區域（' + this.BP_AREAS.join('、') + '）長出雙葉，一般採集區域也刷新：順手多拿豆森素材。拔 2～3 株 → 到慶典的庭園倒露水開花（現在一朵約 ' + this.n(perFlowerDew) + ' 個露水）→ 雙葉重生一大批 → 再拔，數量可以當作無限。屯著的打歌體力也可以這時再打 LIVE，多賺露水。' },
        { t: '收集期間', k: '藍色體力拔雙葉', d: '拔雙葉的活動 PT 比一般採集少：藍色體力優先拿去拔雙葉，黃色體力留給一般採集。什麼時候拔都可以、一次倒完也沒問題，但別拖到最後才卡點拔：200 朵的家具據說要拔一個多小時。' },
        { t: f(bd - 60000), k: '收集截止', d: '之後就拔不到雙葉、也掉不出露水；要用的 LIVE BONUS 在這之前花在雙葉上。' },
        { t: f(bd), k: '生日當天', d: '00:00 一般採集區域再刷新一次，記得拿素材。剩下的露水全部倒完、領累計獎勵、做家具，擺上蛋糕開生日派對。' },
        { t: f(en), k: '截止', d: '澆灌與做家具到這裡為止；沒倒的露水就作廢了。' },
      ];
      /* 練習譜換算：拿到的 EXP 能把一張卡從 Lv1 升到幾級 */
      const lvAt = e => { let lv = 1; const T = this.bpCardExp(); for (let i = 1; i < T.length; i++) if (T[i] <= e) lv = i + 1; return lv; };
      // 同一位角色有兩場以上（日服）就加年份；進行中的每一場都標，沒有進行中才標下一場
      const cn = {}; P.forEach(x => { cn[x[1]] = (cn[x[1]] || 0) + 1; });
      const yr = ms => "'" + String(new Date(ms + (this.SRV === 'jp' ? 9 : 8) * 36e5).getUTCFullYear()).slice(2) + ' ', isOn = x => x[2] <= now && now <= x[4], anyOn = P.some(isOn);
      const chips = P.map(x => ({ v: String(x[0]), n: (this.charShort(x[1]) || '#' + x[1]) + ' ' + (cn[x[1]] > 1 ? yr(x[3]) : '') + md(x[3]), on: x === p, pressed: x === p ? 'true' : 'false', cur: anyOn ? isOn(x) : x === cur,
        bd: x === p ? 'var(--accent)' : 'var(--border)', bg: x === p ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card)', fg: x === p ? 'var(--accent-deep)' : 'var(--text-2)' }));
      return {
        bpReady: true, bpLoading: false, bpErrOn: false, bpChips: chips,
        bpWho: who, bpCid: String(cid), bpColor: this.CHARA_COLOR[cid] || 'var(--accent)', bpSd: this.charaSd(cid), bpPhase: PH[0], bpPhaseSub: PH[1], bpPhaseC: PH[2], bpPhaseFg: this.fgOn(PH[2]),
        bpDew: dew[0] || '露水', bpDewImg: dew[1] ? AS + '/' + dew[1] : '', bpFl: fl[0] || '慶典之花', bpFlImg: fl[1] ? AS + '/' + fl[1] : '',
        bpTimes: [
          { k: '收集露水', v: f(st) + ' ～ ' + f(bd - 60000), fw: phase === 'collect' ? 800 : 600 },
          { k: '生日當天', v: f(bd) + '（收集截止、生日派對開始）', fw: 600 },
          { k: '澆灌與做家具截止', v: f(en), fw: phase === 'pour' ? 800 : 600 },
        ],
        bpStep1: '：' + f(st) + ' 起（本機時間，生日前 3 天）',   // 以前寫死「00:00 起」，跟上面依本機時間顯示的時程對不起來
        bpRowsShow: s.bpRowsAll ? rows : rows.slice(0, 15), bpRowsMore: !s.bpRowsAll && rows.length > 15, bpRowsBtn: '顯示全部 ' + rows.length + ' 階獎勵',
        bpJpT: this.SRV === 'jp',   // 日服：說明裡固定的時刻是日本時間（日程左欄的日期照本機時間）
        bpPlan: plan.map(x => Object.assign(x, { tz: this.SRV === 'jp' && /\d:\d\d/.test(x.d) })), bpScen: scen, bpFxRows: fxRows, bpPerFlowerDew: this.n(perFlowerDew), bpRoundDew: this.n(roundDew), bpRoundLb: roundLb, bpPerLb: perLb.toFixed(1),
        bpExpLv: 'Lv' + lvAt(expN), bpQa: this.bpQa(),
        bpScTitle: '全部用雙葉收集（一輪 28 株＝約 ' + this.n(roundDew) + ' 個露水、' + roundLb + ' LIVE BONUS）',
        bpScNote: '大罐＝LIVE BONUS 飲料（大）回 10：已扣掉收集期 3 天的自然回復（每 30 分鐘 1、上限 10，每 5 小時上線一次共 ' + NAT + '）與該朵數之前領到的獎勵小罐（做齊家具 ' + rewLb(fxAll) + '、拿滿 ' + rewLb(maxReq) + '）。招募貼紙換露水另計。',
        bpFxTotal: '做齊 ' + fx.length + ' 件共 ' + this.n(fxAll) + ' 朵：照你勾的 +' + bonusSum + '% 要 ' + this.n(fxC.d) + ' 個露水 ≈ ' + this.n(fxC.lb) + ' LIVE BONUS，扣掉自然回復與獎勵小罐約喝 ' + this.n(fxC.can) + ' 大罐（沒有加成卡 ' + this.n(fxC0.can) + ' 罐、全收 +' + bonMax + '% ' + this.n(fxCm.can) + ' 罐）',
        bpRules: [
          { k: '1. 先抽卡再倒', d: '每個露水的 pt 看「倒進去那一刻」持有的加成卡；當年生日卡（+50%）在生日前 4 天的卡池就抽得到。' },
          { k: '2. 露水靠雙葉', d: '雙葉每 1 LIVE BONUS 約 ' + perLb.toFixed(1) + ' 個露水，一般採集約 8 個、打 LIVE 約 5 個。' },
          { k: '3. 雙葉拔不完', d: '每次慶典之花盛開都會重生一大批；2～3 株的露水就開一朵（現在一朵約 ' + this.n(perFlowerDew) + ' 個露水），數量可以當作無限，一次全倒完也沒問題。' },
          { k: '4. 藍色體力拔雙葉', d: '拔雙葉的活動 PT 比一般採集少：同樣 10 藍色＋10 黃色體力，藍色拔 4 株雙葉、黃色挖 10 個礦，活動 PT 比反過來多。' },
          { k: '5. 00:00 別錯過', d: '生日前 3 天與生日當天的 00:00，一般採集區域也會刷新，趁機多拿豆森素材；打歌用的體力也可以屯到 00:00 再打 LIVE，多賺露水。' },
          { k: '6. 前一天 05:00 開始屯體力', d: '收集前一天 05:00 起，把自然回復的打歌體力灌進豆森的體力條、不要花，00:00 一到就能一口氣拔（做法見常見問題）。' },
          { k: '7. 別到最後才卡點拔', d: '什麼時候拔都可以，但 200 朵的家具據說要拔一個多小時；生日前一天 23:59 收集截止，之後拔不到。' },
        ],
        bpPer: this.n(per), bpPt: this.n(pt), bpBonus: '+' + bonusSum + '%', bpPtTitle: '每個露水 ' + this.n(pt) + ' pt（加成 +' + bonusSum + '%）',
        bpStep2: '：區域移動畫面右上角進去，把露水倒給慶典之樹。每個露水 100 pt，持有加成卡再往上加；每滿 ' + this.n(per) + ' pt 開一朵慶典之花，四個區域的雙葉也會重生一大批。',
        bpStep3: '：依開到的慶典之花朵數（2、3、4…' + maxReq + ' 朵）領 LIVE BONUS 飲料、練習譜、技能升級譜、心願碎片、記憶與生日稱號。',
        bpSumTitle: '開到 ' + this.n(goal) + ' 朵的累計獎勵', bpCanV: this.n(canN) + ' 罐', bpCanSub: '共回復 ' + this.n(canLb) + ' LIVE BONUS', bpTitlesV: titles + ' 個',
        bpMaxNote: '拿滿 ' + this.n(maxReq) + ' 朵要 ' + this.n(dewFor(maxReq)) + ' 個露水（照上面勾的加成）；下表綠底是已收集的花加上現有露水拿得到的階段。',
        bpFxTitle: '全部做完要 ' + this.n(fxSum) + ' 朵（約 ' + this.n(dewFor(fxSum)) + ' 個露水）',
        bpSrc1: '一株約 ' + SP.dew + ' 個，最有效率；每開一朵慶典之花都會重生一大批，數量可以當作無限（每天 05:00／17:00 也會補）', bpCards: cards, bpHasCards: cards.length > 0,
        bpDewIn: s.bpDew || '', bpHaveIn: s.bpHave || '', bpGoalIn: s.bpGoal || '', bpGoalPh: '預設 ' + maxReq,
        bpCalc: [
          { l: '每個露水', v: this.n(pt) + ' pt' },
          { l: '現有露水可開', v: this.n(more) + ' 朵', sub: dewBad ? '露水不能是負數，請重新輸入' : dewN ? '再 ' + this.n(Math.ceil((per - rest) / pt)) + ' 個露水開下一朵' : '輸入露水數量' },
          { l: '距離目標 ' + this.n(goal) + ' 朵', v: needFl ? '還差 ' + this.n(needFl) + ' 朵' : '已達成', sub: haveBad ? '朵數不能是負數，請重新輸入' : have ? '已收集 ' + this.n(have) + ' 朵' : '輸入已收集的朵數會扣掉' },
          { l: '還要露水', v: this.n(needDew) + ' 個', sub: !needDew ? '已經夠了' : dewN ? '共要 ' + this.n(dewFor(needFl)) + ' 個，已扣掉現有露水' : '' },
          { l: '下一個獎勵', v: next ? this.n(next[0]) + ' 朵' : '已全部領完', sub: next && (dewN || have) ? '還差 ' + this.n(Math.max(0, dewFor(next[0] - have) - dewN)) + ' 個露水' : '' },
          { l: '開一朵要的露水', v: this.n(perFlowerDew) + ' 個', sub: '約 ' + (perFlowerDew / SP.dew).toFixed(1) + ' 株雙葉；開花後雙葉重生一大批' },
          { l: '還要體力（LIVE BONUS）', v: this.n(needLb), sub: needLb ? '約 ' + this.n(Math.ceil(needLb / 10)) + ' 大罐、雙葉約 ' + this.n(Math.ceil(needDew / SP.dew)) + ' 株（全用雙葉）' : '已經夠了' },
        ],
        bpGoalN: this.n(goal), bpCanN: this.n(canN), bpCanLb: this.n(canLb), bpCanName: cans.length ? cans.map(x => x.n).join('、') : 'LIVE BONUS 飲料',
        bpCanImg: cans.length ? cans[0].img : '', bpExpN: this.n(expN), bpExpTk: prac.map(x => x.n + ' ×' + this.n(x.q)).join('、') || '—', bpExpImg: prac.length ? prac[0].img : '',
        bpSklN: this.n(sklN), bpSklTk: skl.map(x => x.n + ' ×' + this.n(x.q)).join('、') || '—', bpSklImg: skl.length ? skl[0].img : '',
        bpOthers: others, bpTitles: titles, bpRows: rows, bpRowsN: rows.length,
        bpFx: fx, bpHasFx: fx.length > 0, bpFxSum: this.n(fxSum), bpFxDew: this.n(dewFor(fxSum)), bpMaxDew: this.n(dewFor(maxReq)), bpMaxReq: this.n(maxReq),
      };
    },
  };
}
