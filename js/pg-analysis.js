/* ---------- 頁面模組：分析中心（page=analysis：榜線分析、玩家分析、活躍分析、生涯紀錄） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：四個分頁的畫面整理（表格欄寬、列、圖表）與 templates/analysis.html 的處理函式。
   計算本身（borderAnalysis／playerAnalysis／activeAnalysis／playerSeries）AI 助手（js/ai.js）也會用，所以留在 app.js。
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
export function pgAnalysisMembers() {
  return {
    accBiasText() {
      const a = this.accSum(), tail = 'T100 與前三名是少數人的個人行為，誤差較大，越前面越不準，目標線請看區間上緣。';
      if (!a) return '模型以留一法回測（數字見「預測準確度」頁）；' + tail;
      return '模型以 ' + a.n + ' 期留一法回測：進度 50% 時主榜中位誤差 ' + a.med + (a.lin ? '（線性外推 ' + a.lin + '）' : '') + (a.rank ? '、前百逐名 ' + a.rank : '') + '；' + tail;
    },
    /* 預測區間：單位相同只寫一次、百萬以上四捨五入到萬（「934.8萬～1,395.4萬」→「935～1,395萬」），窄欄才不會折行 */
    anaRng(lo, hi) {
      const f = v => { const m = Math.round(v / 1e4); return this.state.lang === 'en' || v < 1e6 || v >= 1e8 ? this.short(v) : m >= 1e4 ? this.short(1e8) : this._comma(m) + (this.state.lang === 'ja' ? '万' : '萬'); }, a = f(lo), b = f(hi), u = /[^\d.,]+$/;
      return ((a.match(u) || [''])[0] === (b.match(u) || [''])[0] ? a.replace(u, '') : a) + '～' + b;
    },
    /* 榜線時間軸折線圖：橫軸開跑到結算，row（borderAnalysis 的那一段）有預測時接上虛線與區間 */
    histChart(ck, rank, row) {
      const list = this.snapList(ck.id).map(s => {
        const f = (s[1] || []).find(x => x[0] === rank);
        return f && f[1] != null ? [s[0], f[1]] : null;   // 晚出現的段位：早期的列沒有這一欄（undefined）或留空（null），當成 0 會畫出 NaN 與假的「起 0」
      }).filter(Boolean);
      if (list.length < 2) return null;
      return this.mkChart(list, { key: 'border', span: [ck.st, ck.en, ck.now], fc: row && { score: row.score, at: +new Date(this.state.liveStaleAt || ck.now), proj: row.proj, lo: row.lo, hi: row.hi } });
    },
    /* 生涯紀錄：查完捲到結果（手機的統計卡以前剛好被底部導覽列蓋住，看起來像沒反應） */
    hisRun(uid) {
      this.setState({ hisPk: false });
      // 從玩家查詢頁按進來時，模板可能比結果晚到：等不到就每 200 毫秒再找一次，最多 2 秒
      const to = n => {
        if (!this.state.hisRows || this.state.hisErr || this.state.page !== 'analysis' || this.state.anaTab !== 'history') return;
        const el = document.getElementById('ana-his');
        if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); else if (n) setTimeout(() => to(n - 1), 200);
      };
      this.loadHistory(uid, this.state.hisSpan).then(() => setTimeout(() => to(10), 60));
    },
    pgAnalysisVals(s, _L) {
      const { chip, seg } = _L;
      return {
        anaTabs: [{ v: 'border', n: '榜線分析' }, { v: 'player', n: '玩家分析' }, { v: 'active', n: '活躍分析' }, { v: 'history', n: '生涯紀錄' }].map(t => Object.assign({}, t, seg(s.anaTab === t.v))),
        anaWide: !s.mobile,
        anaMinW: s.mobile ? '0' : '660px',
        // 手機四個分頁排 2×2 網格；桌機一橫排。膠囊圓角只在單排時用，
        // 換行時 999px 會讓第二排凸出去對不齊。
        anaTabDisp: s.mobile ? 'grid' : 'inline-flex',
        anaTabCols: s.mobile ? 'repeat(4,minmax(0,1fr))' : 'none',
        anaTabRad: s.mobile ? '17px' : '999px',
        anaTabBtnRad: s.mobile ? '13px' : '999px',
        anaSpdCols: s.mobile ? '72px repeat(3,minmax(0,1fr))' : '96px repeat(4,minmax(0,1fr))',
        anaFastCols: s.mobile ? '44px minmax(0,1fr) 78px' : '56px minmax(0,1fr) 98px 72px 84px',
        hisCols: s.mobile ? '52px minmax(0,1fr) 60px 72px' : '64px minmax(0,1fr) 74px 108px 78px',
        hisMinW: s.mobile ? '0' : '520px',
        // 沒綁定時「與我差距／我需時」兩欄整欄都是「—」：直接不輸出，表上方改放綁定入口
        anaCols: s.pid ? (s.mobile ? '58px minmax(0,1fr) 98px 72px' : '86px minmax(0,1fr) 100px 92px 140px 96px 78px') : (s.mobile ? '60px 84px minmax(0,1fr)' : '86px minmax(0,1fr) minmax(0,1fr) 110px 190px'),
        anaHasPid: !!s.pid,
        anaNoPid: !s.pid,
        anaWidePid: !!s.pid && !s.mobile,
        anaIsBorder: s.anaTab === 'border',
        anaIsPlayer: s.anaTab === 'player',
        anaIsActive: s.anaTab === 'active',
        anaIsHistory: s.anaTab === 'history',
        anaQ: s.anaQ,
        ...(() => {
          // 只有分析頁用得到（ana* 全在 isAnalysis 之下）；以前每一頁、每次重繪都把 18 個段位 × 1,700 筆快照算一遍，佔掉 renderVals 的三分之二
          const B = s.page === 'analysis' ? this.borderAnalysis() : null;
          /* 資料還沒到：說明文字先放模型版的固定敘述、表格先撐住高度，資料到了內容換掉但版面不跳 */
          if (!B) return { anaReady: false, anaWait: true, anaPadB: this.SRV === 'jp' ? '51px' : '85px', anaBorderRows: [], anaTblMin: '70vh', anaMeta: '等待即時排名資料…', anaMethod: '預測來自回測過的模型：以台灣時刻、距結算時數與開跑時數的速率剖面推進度，再依進度集成 24h／6h 實測、歷史先驗與上一段位（小字為 P10～P90 區間）', anaBias: this.accBiasText(), anaHasMe: false, anaLeft: '—', anaFrac: '—', anaBMore: false };
          // 手機預設只列 T100~T5000(一般玩家關心的區間),T1萬以上收進「顯示全部段位」
          const anaFold = s.mobile && !s.anaMoreB;
          const ck = B.clock;
          const hm = h => h >= 24 ? (Math.floor(h / 24) + ' 天 ' + Math.round(h % 24) + ' 小時') : (h >= 1 ? h.toFixed(1) + ' 小時' : Math.round(h * 60) + ' 分');
          return {
            anaPadB: this.SRV !== 'jp' && ck.leftH > 0 ? '85px' : '51px',   // 走勢圖佔位的下方留白：進行中的圖多「現在」與圖例兩行
            anaReady: true, anaWait: false, anaTblMin: '0',
            anaLeft: ck.leftH > 0 ? this.dur(ck.leftH * 36e5) : '已結算', anaFrac: Math.round(ck.frac * 100) + '%',
            // 結算後不寫「已過 100% · 剩 已結束」
            anaMeta: '第 ' + ck.id + ' 期 · ' + (ck.leftH > 0 ? '已過 {0}% · 剩 {1}'.replace('{0}', Math.round(ck.frac * 100)).replace('{1}', this.dur(ck.leftH * 36e5)) : '已結算'),
            anaMethod: (B.useModel
              ? ('預測來自回測過的模型：以台灣時刻、距結算時數與開跑時數的速率剖面推進度，再依進度集成 24h／6h 實測、歷史先驗與上一段位（' + B.snapN + ' 筆快照；小字為 P10～P90 區間）')
              : (B.rows.some(r => r.measured)
                ? ('模型參數尚未載入；已累積 ' + B.snapN + ' 筆快照，有實測速度的段位用實測推估')
                : ('模型參數尚未載入；快照 ' + B.snapN + ' 筆，尚不足以量出速度，先用線性推估')))
              + (B.ref ? ('。「史」為同型態活動（' + B.ref.type + ' · ' + B.ref.days + ' 天 · ' + B.ref.n + ' 期）的加權估計，'
                  + '越近期權重越高（半衰期 6 期），只作對照不參與計算；預測低於近 8 期區間會標紅、高於標綠') : ''),
            // 拿 #175 回測過:兩種外推法都會低估終線,段位越前面低估越多。誠實寫出來,
            // 免得有人把預測值當成保證線。
            anaBias: (B.useModel ? this.accBiasText() : '外推法在末段普遍低估：以 #175 回測，活動走到六成之後，線性外推對 T5000 約低估 2～6%、T1000 約 10～13%、T100 約 14～22%，請把預測當下限看。'),
            ...(() => {
              const rk = +s.anaTier || 100;
              const c = this.histChart(ck, rk, B.rows.find(r => r.rank === rk));
              // 收合時 chips 同步縮,但已選中的段位即使在 T1萬以上也要留著,不然選取狀態會憑空消失
              const chips = B.rows.filter(r => !anaFold || r.rank <= 5000 || r.rank === rk)
                .map(r => { const on = r.rank === rk; const st = chip(on, 'var(--cta)');
                return Object.assign({ v: String(r.rank), n: this.tier(r.rank), on: on ? 'true' : 'false' }, st, { fg: on ? '#fff' : 'var(--text)' }); });
              if (!c) return { anaChartOk: false, anaChartNo: true, anaTierChips: chips, anaFc: null,
                anaChartTitle: this.tier(rk) + ' 榜線走勢', anaChartN: '尚無資料',
                anaChartW: 640, anaChartH: 190, anaChartLine: '', anaChartArea: '', anaChartTicks: [],
                anaChartFirst: '—', anaChartLast: '—', anaChartGain: '—',
                anaChartPct: '', anaChartAxis: '', anaChartGHi: 0, anaChartGLo: 0, anaChartGX1: 0, anaChartGX2: 0,
                anaChartMsg: '這一段還沒有足夠的時間軸資料（至少要 2 筆快照）。公用紀錄由伺服器每 30 分鐘寫一次，開著頁面也會自己累積。' };
              return {
                anaChartOk: true, anaChartNo: false, anaChartMsg: '', anaTierChips: chips, anaFc: c,
                anaChartW: c.W, anaChartH: c.H, anaChartLine: c.line, anaChartArea: c.area,
                anaChartTicks: c.ticks, anaChartN: c.n + ' 筆 · 橫跨 ' + c.spanLabel,
                anaChartFirst: c.first, anaChartLast: c.last, anaChartGain: c.gain,
                anaChartPct: c.pct, anaChartAxis: c.axisNote, anaChartGHi: c.gHi, anaChartGLo: c.gLo, anaChartGX1: c.gX1, anaChartGX2: c.gX2,
                anaChartTitle: this.tier(rk) + ' 榜線走勢'
              };
            })(),
            anaHasMe: B.myScore != null,
            anaMyScore: B.myScore != null ? this.n(B.myScore) : '—',
            anaMySpeed: B.mySpeed != null ? this.short(B.mySpeed, '/h') : '—',
            anaBMore: anaFold && B.rows.some(r => r.rank > 5000),
            anaSpdLab: !!s.mobile && B.rows.some(r => this.bdSpeedT(r.rank)),
            anaBorderRows: (B.rankRows || []).concat(B.rows.filter(r => !anaFold || r.rank <= 5000)).map(r => ({
              rank: r.isRankLine ? ('第 ' + r.pos + ' 名') : (this.tier(r.rank)),
              score: this.short(r.score),
              speed: r.measured ? (r.speed > 0 && r.speed < 1e4 && this.state.lang !== 'en' ? '0.' + Math.floor(r.speed / 1e3) + (this.state.lang === 'ja' ? '万' : '萬') + '/h' : this.short(r.speed, '/h')) : '—',   // 整欄同一種單位（1 萬以下寫 0.6萬/h，不跟 6,678/h 混著）；0 寫「—」
              spd: s.mobile && !r.isRankLine ? this.bdSpeedT(r.rank) : '',
              src: r.method === 'model' ? '模型' : r.measured ? ('實測 ' + r.spanH.toFixed(1) + 'h') : '線性',
              srcBg: r.method === 'model' ? 'color-mix(in oklab,var(--cta) 18%,transparent)' : r.measured ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card-2)',
              srcFg: r.method === 'model' ? 'var(--cta)' : r.measured ? 'var(--accent-deep)' : 'var(--text-3)',
              proj: this.short(r.proj),
              rng: r.lo != null ? this.anaRng(r.lo, r.hi) : '',
              // 歷史同型態中位數,純對照。預測明顯落在歷史區間外時把顏色點出來,
              // 提醒使用者這期偏冷/偏熱(或是預測本身有問題),但不去動預測值。
              ref: r.refMed == null ? '' : ('歷屆 ' + this.short(r.refMed)), rk: r.isRankLine ? '' : String(r.rank),
              // 手機：歷屆收在預測那格，點了才在列的下方展開
              refBtn: !!s.mobile && r.refMed != null, refOut: !(s.mobile && r.refMed != null), refOpen: !!s.mobile && r.refMed != null && s.anaRef === r.rank, refX: String(s.anaRef === r.rank),
              refFg: r.refPos === 'low' ? 'var(--bad)' : r.refPos === 'high' ? 'var(--ok)' : 'var(--text-3)',
              // 中位數單看很容易被當成「應該會落在這」,但同型態之間離散度其實很大
              // (WL 的 T100 歷史值域從 3,649 萬到 1.11 億),所以把區間一起帶在提示裡
              refTip: r.refMed == null ? '' : ('同型態近 8 期落在 ' + this.short(r.refLo) + ' ～ ' + this.short(r.refHi)
                + '；加權估計 ' + this.short(r.refMed) + '（' + (B.ref ? B.ref.n : '') + ' 期樣本，越近期權重越高）'),
              gap: r.gap == null ? '—' : (r.gap <= 0 ? '已達標' : this.short(r.gap)),
              gapFg: r.gap == null ? 'var(--text-3)' : (r.gap <= 0 ? '#3ea76a' : 'var(--text)'),
              need: r.needH == null ? '—' : hm(r.needH),
              mark: r.reach === true ? '可達' : r.reach === false ? '差距中' : '—',
              markFg: r.reach === true ? 'var(--ok)' : r.reach === false ? 'var(--bad)' : 'var(--text-3)'
            }))
          };
        })(),
        ...(() => {
          const uid = s.anaUid || s.pid || '';
          const A = this.playerAnalysis(uid);
          const list = this.ranksOf(s.live);
          const q = (s.anaQ || '').trim().toLowerCase();
          const opts = list.filter(r => !q || (r.name || '').toLowerCase().includes(q) || String(r.rank) === q || this.sameUid(r.uid, q))
            .slice(0, 40).map(r => ({ on: this.sameUid(r.uid, uid), uid: r.uid, n: '#' + r.rank + '　' + r.name,
              bg: this.sameUid(r.uid, uid) ? 'color-mix(in oklab,var(--accent) 15%,transparent)' : 'var(--card)',
              fg: this.sameUid(r.uid, uid) ? 'var(--accent-deep)' : 'var(--text)' }));
          const jpWait = this.SRV === 'jp' && uid && !((this._jpU || {})[String(uid)] || {}).at;
          if (!A) return { anaPlayerOk: false, anaPSeries: false, anaPNoSeries: false, anaPSeriesMsg: '', anaPlayerMsg: jpWait ? '讀取這位玩家的日服追蹤器紀錄…' : uid ? '這位玩家不在本期前 100 名內，暫時沒有可分析的節奏資料。' : '請在下方挑一位前百玩家，或在首頁綁定你的玩家 ID。', anaPickRows: opts, anaSpeedRows: [], anaInsights: [], anaBorderGap: [] };
          const hm = h => h >= 24 ? (Math.floor(h / 24) + ' 天 ' + Math.round(h % 24) + ' 小時') : (h >= 1 ? h.toFixed(1) + ' 小時' : Math.round(h * 60) + ' 分');
          const row = (l, st, sp) => ({ l, cnt: st.count != null ? this.n(st.count) + ' 場' : '—',
            score: st.score != null ? this.short(st.score) : '—',
            avg: st.average != null ? this.n(Math.round(st.average)) : '—',
            speed: sp != null ? this.short(sp, '/h') : '—' });
          const idle = A.mom === 0;   // 近 1 小時沒打：跟活躍分析一樣算「休息中」，不算降速
          const momTxt = A.mom == null ? '—' : A.mom >= 1.15 ? '加速中' : A.mom <= 0.85 ? '降速中' : '穩定';
          const momFg = A.mom == null ? 'var(--text-3)' : A.mom >= 1.15 ? 'var(--ok)' : idle ? 'var(--text-2)' : A.mom <= 0.85 ? 'var(--bad)' : 'var(--text-2)';
          return {
            anaPlayerOk: true, anaPlayerMsg: '',
            anaPickRows: opts,
            ...(() => {
              const S = this.playerSeries(uid);
              if (!S) return { anaPSeries: false, anaPNoSeries: true, anaPSeriesMeta: '', anaPRankDelta: '', anaPRankFg: 'var(--text-3)', anaPHasScore: false, anaPSeriesMsg: this.SRV === 'jp' ? '還在讀取這位玩家的日服追蹤器軌跡，或追蹤器還沒有足夠的紀錄。' : '這位玩家還沒有累積到足夠的走勢資料（伺服器每 30 分鐘記一筆，需要至少 2 筆）。' };
              const g = (c, pre) => c ? {
                [pre + 'W']: c.W, [pre + 'H']: c.H, [pre + 'Line']: c.line, [pre + 'Area']: c.area,
                [pre + 'Ticks']: c.ticks, [pre + 'First']: c.first, [pre + 'Last']: c.last,
                [pre + 'Axis']: c.axisNote, [pre + 'Pct']: c.pct, [pre + 'GHi']: c.gHi, [pre + 'GLo']: c.gLo,
                [pre + 'GX1']: c.gX1, [pre + 'GX2']: c.gX2
              } : {};
              return {
                anaPSeries: true, anaPNoSeries: false, anaPSeriesMsg: '',
                anaPSeriesMeta: S.n + ' 筆 · 最佳 #' + S.best + ' · 最低 #' + S.worst,
                anaPRankDelta: (() => { const d = S.rank.delta; return d < 0 ? ('↑ 進步 ' + (-d) + ' 名') : d > 0 ? ('↓ 退步 ' + d + ' 名') : '名次持平'; })(),
                anaPRankFg: S.rank.delta < 0 ? 'var(--ok)' : S.rank.delta > 0 ? 'var(--bad)' : 'var(--text-2)',
                anaPHasScore: this.SRV === 'jp' && !!S.score,   // 台服的活動 P 走勢在疊圖卡，不重複畫
                anaPScoreGain: S.score ? S.score.gain : '—',
                ...g(S.rank, 'anaPRk'), ...g(S.score, 'anaPSc')
              };
            })(),
            anaPName: A.me.name, anaPRank: '#' + A.me.rank, anaPScore: this.n(A.me.score),
            anaPLast: A.me.lastScore != null ? this.n(A.me.lastScore) : '—',
            anaSpeedRows: [row('近 1 小時', A.h1, A.s1), row('近 3 小時', A.h3, A.s3), row('近 24 小時', A.h24, A.s24)],
            anaInsights: [
              { l: '動能（1h ÷ 24h）', v: A.mom == null ? '—' : idle ? '休息中' : (A.mom.toFixed(2) + '×　' + momTxt), fg: momFg },
              { l: '預估休息', v: A.restH == null ? '—' : (hm(A.restH) + ' / 天'), fg: 'var(--text)' },
              { l: '預測終分', v: A.proj == null ? '—' : this.short(A.proj), fg: 'var(--ink)' },
              { l: '預測名次', v: A.projRank == null ? '—' : ('#' + A.projRank + (A.projRank < A.me.rank ? '　↑' + (A.me.rank - A.projRank) : A.projRank > A.me.rank ? '　↓' + (A.projRank - A.me.rank) : '　持平')),
                fg: A.projRank == null ? 'var(--text-3)' : A.projRank < A.me.rank ? 'var(--ok)' : A.projRank > A.me.rank ? 'var(--bad)' : 'var(--text)' },
              { l: '場均在前百', v: A.pctile == null ? '—' : ('第 ' + A.pctile + ' 百分位'), fg: 'var(--text)' }
            ],
            // 頂尖玩家每條段位線都已超過（17 格「已超過 —」）：改列比他高的名次，看離上面幾名還差多少
            ...(() => {
              const bs = A.borders || [], ahead = bs.filter(t => t.score > A.me.score);
              const cell = (lab, sc) => { const gap = sc - A.me.score; return { rank: lab, score: this.short(sc), gap: gap <= 0 ? '已超過' : '差 ' + this.short(gap), fg: gap <= 0 ? '#3ea76a' : 'var(--text-2)', need: (gap > 0 && A.s24) ? hm(gap / A.s24) : '—' }; };
              if (ahead.length || !bs.length) return { anaBorderGapTitle: '與各段榜線的距離', anaBorderGap: bs.map(t => cell(this.tier(t.rank), t.score)) };
              const up = this.ranksOf(s.live).filter(x => x.rank < A.me.rank && x.score != null).sort((a, b) => b.rank - a.rank).slice(0, 6);
              return { anaBorderGapTitle: up.length ? '與上面名次的距離' : '目前第 1 名，前面沒有人了', anaBorderGap: up.map(x => cell('第 ' + x.rank + ' 名', x.score)) };
            })()
          };
        })(),
        ...(() => {
          const V = s.page === 'analysis' ? this.activeAnalysis() : null;
          if (!V) return { anaActiveOk: false, anaActRows: [], anaSurge: [], anaCool: [], anaFast: [], anaSurgeSub: '', anaCoolSub: '', anaFastSub: '' };
          const ago = r => r.lastPlayed ? this.ago(r.lastPlayed) : '—';
          const J = V.jp;
          const line = x => ({ rank: '#' + x.r.rank, name: x.r.name,
            s1: this.short(x.s1, '/h'), s24: this.short(x.s24, '/h'),
            ratio: (x.s1 / x.s24).toFixed(2) + '×', pct: (J ? '均速的 {0}%' : '日均的 {0}%').replace('{0}', Math.max(1, Math.round(x.s1 / x.s24 * 100))), seen: ago(x.r) });
          return {
            anaActiveOk: true,
            anaActRows: J ? [   // 日服追蹤器只給近 1 小時的分數成長：在線與場數看不到，改用時速
              { l: '近 1 小時有在跑', v: V.grinding.length + ' / ' + V.list.length, sub: '近 1 小時分數有成長' },
              { l: '休息中', v: V.idle.length + ' / ' + V.list.length, sub: '近 1 小時分數沒動' },
              { l: '前百平均時速', v: this.short(V.grinding.length ? V.score1h / V.grinding.length : 0, '/h'), sub: '只算在跑的人' },
              { l: '前百近 1 小時總得分', v: this.short(V.score1h), sub: '整體熱度' }
            ] : [
              { l: '此刻在線', v: V.online.length + ' / 100', sub: '15 分鐘內有成績' },
              { l: '近 1 小時有周回', v: V.grinding.length + ' / 100', sub: '實際在跑的人數' },
              { l: '休息中', v: V.idle.length + ' / 100', sub: '逾 1 小時沒動' },
              { l: '前百近 1 小時總周回', v: this.n(V.rounds1h) + ' 場', sub: '整體熱度' }
            ],
            anaSurgeSub: J ? '近 1 小時比自己的本期平均時速快 1.2 倍以上' : '近 1 小時打了 10 回以上、且比自己的日均快 1.2 倍',
            anaCoolSub: J ? '近 1 小時還在跑，時速是本期平均的一半以下' : '近 1 小時還在跑，時速是日均的一半以下',
            anaFastSub: J ? '依近 1 小時時速排序（日服追蹤器沒有場數與最後上線時間，點進玩家分析看單人逐場紀錄）' : '依近 1 小時時速排序',
            anaSurge: V.surging.slice(0, 8).map(line),
            anaCool: V.cooling.slice(0, 8).map(line),
            anaFast: V.fastest.slice(0, 10).map(r => ({ rank: '#' + r.rank, name: r.name,
              s1: this.short(V.sp(r, 'h1'), '/h'), cnt: J ? '—' : V.cnt1(r) + ' 場', seen: ago(r) })),
            anaSurgeEmpty: !V.surging.length, anaCoolEmpty: !V.cooling.length
          };
        })(),
        ...(() => {
          const rows = s.hisRows;
          const opts = this.ranksOf(s.live).slice(0, 30).map(r => ({ uid: r.uid, n: '#' + r.rank + '　' + r.name }));
          const jpH = this.SRV === 'jp';
          const doneN = ((s.evList || []).filter(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= Date.now() && (!jpH || +e.id >= this.JP_TRACK_FROM))).length;
          const spanChips = [{ v: '20', n: '最近 20 期' }, { v: '50', n: '最近 50 期' }, { v: 'all', n: '全部期數' }]
            .map(c => { const on = String(s.hisSpan) === c.v && !s.hisOnly; const st = chip(on, 'var(--cta)'); return Object.assign({}, c, st, { fg: on ? '#fff' : 'var(--text)' }); });
          const spanNote = (s.hisOnly ? ('只查第 ' + s.hisOnly + ' 期')
            : (s.hisSpan === 'all' ? ('全部 ' + (doneN || '—') + ' 期已結算活動，需要多花一點時間')
                                   : ('最近 ' + s.hisSpan + ' 期已結算活動')))
            + (jpH ? '（日服追蹤器從第 ' + this.JP_TRACK_FROM + ' 期開始記錄，更早的期數查不到）' : '');
          if (!rows) return { hisOk: false, hisPickRows: opts, hisRowList: [], hisStats: [],
            hisSpanChips: spanChips, hisSpanNote: spanNote, hisOnly: s.hisOnly, hisPickOn: true, hisPickBtn: false, hisErrTxt: s.hisErr || '',
            hisMsg: s.hisLoad ? (s.hisProg || '查詢中…') : s.hisErr ? '' : ('輸入玩家 ID 或從前百挑一位，會逐期掃描過去的前百名單。'),
            hisBusy: s.hisLoad, hisInput: s.hisInput, hisErrOn: !!s.hisErr, hisEmpty: false };
          const best = rows.length ? Math.min(...rows.map(r => r.rank)) : null;
          const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.rank, 0) / rows.length) : null;
          const bestS = rows.length ? Math.max(...rows.map(r => r.score)) : null;
          return {
            hisOk: true, hisPickRows: opts, hisBusy: false, hisInput: s.hisInput, hisErrOn: !!s.hisErr, hisErrTxt: s.hisErr || '',
            hisPickOn: !!s.hisPk, hisPickBtn: !s.hisPk,   // 有結果時挑選清單先收起來
            hisSpanChips: spanChips, hisSpanNote: spanNote, hisOnly: s.hisOnly,
            hisEmpty: !rows.length,
            hisMsg: rows.length ? ('掃描最近 ' + s.hisScanned + ' 期，入榜 ' + rows.length + ' 次')
                                : ('掃描最近 ' + s.hisScanned + ' 期，這位玩家都沒有進過前 100 名'),
            hisStats: rows.length ? [
              { l: '入榜次數', v: rows.length + ' / ' + s.hisScanned },
              { l: '最佳名次', v: '#' + best },
              { l: '平均名次', v: '#' + avg },
              { l: '最高分', v: this.short(bestS) }
            ] : [],
            hisRowList: rows.map((r, i) => {
              const prev = rows[i + 1];
              const d = prev ? (prev.rank - r.rank) : null;   // 名次變小＝進步
              return {
                ev: '#' + r.ev.id, name: r.ev.name || '',
                rank: '#' + r.rank, score: this.n(r.score),
                delta: d == null ? '—' : d > 0 ? ('↑' + d) : d < 0 ? ('↓' + (-d)) : '持平',
                dFg: d == null ? 'var(--text-3)' : d > 0 ? 'var(--ok)' : d < 0 ? 'var(--bad)' : 'var(--text-2)',
                bar: (Math.max(0, 101 - r.rank)) + '%'
              };
            })
          };
        })(),
        onAnaTab: e => this.setState({ anaTab: e.currentTarget.dataset.v }),
        onAnaTier: e => this.setState({ anaTier: +e.currentTarget.dataset.v }),
        onAnaRef: e => { const v = +e.currentTarget.dataset.v; this.setState({ anaRef: this.state.anaRef === v ? 0 : v }); },
        onAnaMoreB: () => this.setState({ anaMoreB: true }),
        // 詳情卡在挑選清單上方：選完自動捲上去，不然點了像沒反應
        onAnaPick: e => this.setState({ anaUid: e.currentTarget.dataset.uid, anaQ: '' }, () => setTimeout(() => { const el = document.getElementById('ana-detail'); if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); }, 30)),
        onAnaMe: () => { if (!this.state.pid) { this._toast('請先到設定綁定玩家 ID'); return; } this.setState({ anaUid: this.state.pid }, () => setTimeout(() => { const el = document.getElementById('ana-detail'); if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); }, 30)); },
        onHisPick: e => {
          const uid = e.currentTarget.dataset.uid;
          this.setState({ hisInput: uid });
          this.hisRun(uid);
        },
        onHisPk: () => this.setState({ hisPk: true }),
        onHisGo: () => this.hisRun(this.state.hisInput),
        onHisSpan: e => {
          const v = e.currentTarget.dataset.v;
          this.setState({ hisSpan: v === 'all' ? 'all' : +v, hisOnly: '' });
        },
        onHisMe: () => {
          const id = this.state.pid || '';
          if (!id) { this.setState({ hisErr: '請先在首頁綁定你的玩家 ID' }); return; }
          this.setState({ hisInput: id });
          this.hisRun(id);
        },
      };
    },
  };
}
