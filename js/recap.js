/* ---------- 活動回顧（page=recap）與預測準確度（page=accuracy） ----------
   做法同 haruki.js／car.js／maker.js：匯出一個回傳成員物件的函式，App 進這兩頁時 loadRecapMod() 動態載入後
   Object.assign 到實例上，方法裡的 this 就是 App。主程式（app.min.js）不再帶這 220 行，只有看回顧的人才下載。
   回顧讀 data/history/<期數>.json（公用時序，結算後就是完整的）、BORDERS_DB 的官方終線與歷屆對照、
   data/border-accuracy.json 的留一法預測、以及這台裝置自己記的快照（我的分數）。
   準確度資料由 tools/build-border-accuracy.py 每天產：每一期都用「沒看過它」的模型在 25／50／75／90% 進度預測，
   跟官方終線比，另附線性外推與賽前先驗兩個對照組。
   模板在 app.html 的 isRecap／isAccuracy 兩段；按鈕的處理函式仍在 app.js 的 handlers（它們呼叫這裡的 loadRecap）。
   公用時序（data/history）、留一法回測與群眾回報都只有台服。日服模式下全域的 BORDERS_DB 與活動資料是日服那份
   （borders-db-jp.js、event-info-jp.js），以前直接拿來用，就變成「台服的時序配日服的官方終線、歷屆對照與日文活動名」。
   現在日服模式另外載台服的 event-info.js 與 borders-db.js（rcTw），這頁一律用台服的名稱與數字。 */
export function recapMembers() {
  return {
    RECAP_TIERS: [100, 500, 1000, 2000, 5000, 10000, 50000],
    async loadAccuracy() {
      if (this.SRV === 'jp') this.rcTw(); else this.loadEvInfo();   // 準確度頁的「缺哪一期」要跟台服活動時程比
      /* _accP 也可能是 app.js loadAccData 起的那一個：它失敗時只回 null、不寫 accData，這頁就一直停在載入中。
         這裡補上「沒有資料」的狀態（failed＝是連線問題、不是真的沒有這份檔案），轉圈才會結束 */
      if (this._accP) return this._accP.then(d => { if (!d && !this.state.accData) this.setState({ accData: { missing: true, failed: true } }); return d; });
      // 加逾時、5xx 當失敗：以前連線卡住就一直停在載入中，暫時性的 5xx 也被當成「沒有這份資料」記住、整個分頁不再重抓
      this._accP = this.fetchT('data/border-accuracy.json', { cache: 'no-cache' }, 15000).then(r => { if (r.ok) return r.json(); if (r.status >= 500) throw new Error('HTTP ' + r.status); return null; })
        .then(d => { this.setState({ accData: d && typeof d === 'object' ? d : { missing: true } }); return d; })
        // 逾時／斷線／5xx 另外記 failed 與失敗時間：跟「真的沒有這份檔案」分開，race.js 的目標線卡片才知道可以再試（app.js loadAccData 用 _accFailAt 擋 60 秒）
        .catch(() => { this._accP = null; this._accFailAt = Date.now(); this.setState({ accData: { missing: true, failed: true } }); return null; });
      return this._accP;
    },
    /* 日服模式：另外載台服的活動資料與榜線資料庫（不動全域的日服 BORDERS_DB／evInfo）。
       borders-db.js 是 window.BORDERS_DB=… 的 script，這裡抓文字、去掉前綴當 JSON 解析 */
    rcTw() {
      if (this._rcTwP) return this._rcTwP;
      const db = this.fetchT(window.scData('borders-db.js'), {}, 20000).then(r => r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status)))
        .then(t => JSON.parse(t.slice(t.indexOf('window.BORDERS_DB=') + 18).trim().replace(/;\s*$/, '')));
      const ei = import(window.scData('event-info.js')).then(m => ((m.EVENT_INFO || {}).ev || []).map(r => ({ id: r[0], name: r[1], type: r[2], unit: r[3], abn: r[4], s: r[5], a: r[6] })));
      this._rcTwP = Promise.all([db.catch(() => null), ei.catch(() => [])]).then(([d, e]) => {
        // 任一份沒載到就不留著這個 promise：以前失敗一次，整個分頁的日服回顧都沒有名稱與官方終線，下次進頁再抓
        if (!d || !e.length) this._rcTwP = null;
        if (d) this._rcTwDB = d; if (e.length) this._rcTwEi = e; this.setState({ rcTwV: Date.now() });
      });
      return this._rcTwP;
    },
    async loadRecap(id) {
      this.loadBorderDB(); this.loadEvInfo(); this.loadAccuracy();
      if (this.SRV === 'jp') this.rcTw();
      // 連點不同期數：只認最後一次（以前較慢的那個回來會把畫面蓋回舊的期數，上面選中的卻是新的）
      const tok = this._recapTok = (this._recapTok || 0) + 1;
      // 期數清單抓失敗不記住：以前失敗就存成 []，整個分頁都是「沒有這一期的榜線紀錄」，要重新整理才會好
      let idxFail = false, netFail = false;   // netFail：那一期的檔案是逾時／斷線／5xx（不是 404），訊息要說「載入失敗」而不是「沒有紀錄」
      if (!this._histIdx) {
        const ix = await this.fetchT(this.HIST + '/index.json', { cache: 'no-cache' }, 15000).then(r => r.ok ? r.json() : null).catch(() => null);
        if (Array.isArray(ix)) this._histIdx = ix; else idxFail = true;
        if (tok !== this._recapTok) return;
      }
      const ids = (this._histIdx || []).map(Number).filter(Boolean).sort((a, b) => b - a);
      let want = +(id || this.state.recapEv) || 0;
      if (!ids.includes(want)) want = 0;
      this._recapCache = this._recapCache || {};
      const now = Date.now();
      const ended = h => h && h.aggregateAt && Date.parse(h.aggregateAt) + 3600e3 < now;
      const get = async i => {
        // 失敗（逾時、非 2xx、形狀不對）不留在快取，再點一次那一期就會重抓
        if (!this._recapCache[i]) this._recapCache[i] = this.fetchT(this.HIST + '/' + i + '.json', { cache: 'force-cache' }, 45000).then(r => { if (r.ok) return r.json(); if (r.status !== 404) netFail = true; return null; }).catch(() => { netFail = true; return null; })
          .then(h => { if (!h || typeof h !== 'object') { delete this._recapCache[i]; return null; } return h; });
        return this._recapCache[i];
      };
      this.setState({ recapLoad: true, recapErr: '', recapIds: ids });
      try {
        if (!want) {   // 預設最近一期已結算的（最新的那期通常還在進行中）
          for (const i of ids.slice(0, 4)) { const h = await get(i); if (tok !== this._recapTok) return; if (ended(h)) { want = i; break; } }   // 最多往回找 4 期：全部失敗時以前會把整份清單逐一打過
          if (!want) want = ids[0] || 0;
        }
        netFail = false;   // 上面找預設期數時試過的那幾期失敗不算，只看要顯示的這一期
        const h = want ? await get(want) : null;
        if (tok !== this._recapTok) return;
        if (!h) throw new Error(idxFail || netFail ? '載入失敗' : '沒有這一期的榜線紀錄');
        this.setState({ recapLoad: false, recapEv: String(want), recapHist: h });
        // 這一期的玩家回報（群眾榜線）：人數顯示在前百那一區；失敗就不顯示
        this.fetchT(this.GAMES_API + '/contrib?ev=' + want + '&srv=tw', { headers: { Accept: 'application/json' } }, 10000).then(r => r.ok ? r.json() : null)
          .then(d => { if (String(this.state.recapEv) === String(want)) this.setState({ recapContrib: d || null }); }).catch(() => {});
      } catch (e) {
        if (tok !== this._recapTok) return;
        this.setState({ recapLoad: false, recapErr: (e && e.message) || '載入失敗' });
      }
    },
    /* 某一期的時序整理成圖表用的列：[[ms, {tier: score}]]，先修單調 */
    recapRows(h) {
      if (this._recapRowsFor === h) return this._recapRows;
      const tiers = h.tiers || [];
      const fixed = this.fixMono(this.histT100(h), tiers.length);
      this._recapRowsFor = h;
      this._recapRows = fixed.map(s => { const o = {}; tiers.forEach((t, i) => { if (s[i + 1] != null) o[t] = s[i + 1]; }); return [s[0] * 1000, o]; });
      return this._recapRows;
    },
    recapVals(s) {
      const h = s.recapHist, pid = s.pid;
      const ids = s.recapIds || [];
      const jp = this.SRV === 'jp';   // 日服模式：名稱、官方終線、歷屆都換成台服那份（見檔頭）
      const DB = jp ? this._rcTwDB || null : (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
      const ei = jp ? this._rcTwEi || [] : this.eiRows ? this.eiRows() : [];
      const nameOf = i => { const e = ei.find(x => x.id === i) || (DB && (DB.events || []).find(x => +x.id === i)); return e ? e.name : ''; };
      const chipSt = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
      // 期數清單對照活動列表補上中間缺的期數（例：185～187 沒有公用時序），停用並說明，不要讓人以為漏掉了
      const have = new Set(ids), lo = ids.length ? Math.min(...ids) : 0, hi = ids.length ? Math.max(...ids) : 0, nowT = Date.now();
      const gaps = ei.filter(e => e.id > lo && e.id < hi && !have.has(e.id) && e.s <= nowT).map(e => e.id);
      const all = ids.concat(gaps).sort((a, b) => b - a);
      const chips = all.map(i => { const on = String(i) === String(s.recapEv), miss = !have.has(i), nm = nameOf(i);
        return Object.assign({ v: String(i), n: (s.mobile ? '#' + i : '第 ' + i + ' 期' + (nm ? '　' + nm : '')) + (miss ? '（無紀錄）' : ''), tip: '第 ' + i + ' 期' + (nm ? '　' + nm : '') + (miss ? '：這期沒有榜線時序紀錄' : ''), dis: miss, on: on ? 'true' : 'false' }, chipSt(on)); });
      const out = { recapLoad: !!s.recapLoad, recapErr: s.recapErr || '', recapHas: !!h, recapChips: chips, recapIsJp: this.SRV === 'jp' };
      if (!h) return out;
      const id = +h.eventId, now = Date.now();
      const st = Date.parse(h.startAt), en = Date.parse(h.aggregateAt), days = (en - st) / 86400e3;
      const dbEv = DB && (DB.events || []).find(e => +e.id === id);
      const eiEv = ei.find(e => e.id === id);
      const type = eiEv ? (this.DV_EV_TYPES[eiEv.type] || [eiEv.type])[0] : (dbEv ? dbEv.type : '');
      const unit = eiEv ? (eiEv.unit ? this.UNITS[eiEv.unit].n : (eiEv.type === 'world_bloom' ? 'World Link' : '混活')) : (dbEv ? dbEv.unit : '');
      const fd = ms => { const t = new Date(ms); return (t.getFullYear() !== new Date().getFullYear() ? t.getFullYear() + '/' : '') + (t.getMonth() + 1) + '/' + t.getDate() + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };   // 不是今年的期數補上年份
      out.recapTitle = h.name || ('第 ' + id + ' 期'); out.recapNo = '第 ' + id + ' 期'; out.recapMeta = [type, unit, days.toFixed(2) + ' 天'].filter(Boolean).join(' · ');
      out.recapRange = fd(st) + ' – ' + fd(en); out.recapEnded = en + 3600e3 < now; out.recapLive = !out.recapEnded;
      out.recapLogo = eiEv && eiEv.abn ? this.ASSET + '/event/' + eiEv.abn + '/logo/logo.webp' : ''; out.recapHasLogo = !!out.recapLogo;
      const rows = this.recapRows(h), last = rows.length ? rows[rows.length - 1][1] : {};
      const dbB = DB && (DB.borders || []).find(b => +b.id === id);
      const ref = DB ? this.bdbRef(id, DB) : null;
      const acc = s.accData && s.accData.events ? s.accData.events.find(e => +e.id === id) : null;
      const accT = spec => acc ? (acc.tiers || []).find(t => t.spec === spec) : null;
      const tiers = this.RECAP_TIERS.filter(t => (h.tiers || []).includes(t));
      const pct = (a, b) => (!a || !b) ? '' : ((a / b - 1) >= 0 ? '+' : '') + ((a / b - 1) * 100).toFixed(1) + '%';
      const officialOf = t => { const i = DB ? (DB.tiers || []).indexOf(t) : -1; return dbB && i >= 0 && dbB.t && dbB.t[i] ? dbB.t[i] : null; };
      /* 沒有官方值時先用回測檔的結算值（段位比 BORDERS_DB 多，含 T1萬），跟下面「預測準不準」同一個終線；跟最後快照一樣就還是算快照 */
      const settledOf = t => { const a = accT('T' + t); return a && a.final && a.final !== last[t] ? a.final : null; };
      const live = out.recapLive;
      out.recapWide = !s.mobile && !!acc; out.recapTierCols = out.recapWide ? 'auto 1fr 1fr 1fr' : 'auto 1fr 1fr';   // 手機收掉「50% 時的預測」欄（下面「預測準不準」有完整版）；沒有回測的期數也不留空欄
      out.recapTierH = live ? '目前榜線' : '最終榜線'; out.recapFinH = live ? '目前' : '終線'; out.recapRefH = live ? '歷屆終線' : '歷屆同型態';
      out.recapTiers = tiers.map(t => {
        const official = officialOf(t);
        const settled = official ? null : settledOf(t), fin = official || settled || last[t] || null, sure = official || settled;
        const r = ref && ref.by[t];
        const a = accT('T' + t), p50 = a && a.at && a.at['0.5'];
        // 沒有官方值時用最後快照：加「≈」、灰色斜體，跟官方終線分開
        return { t: this.tier(t), final: fin ? (sure || live ? '' : '≈') + this.n(fin) : '—', finalFg: sure || live ? 'var(--ink)' : 'var(--text-2)', finalFs: sure || live ? 'normal' : 'italic', src: official ? '官方' : settled ? '結算值' : (fin && !live ? '最後快照' : ''),
          // 比歷屆高只代表比較競爭，不是壞事：用中性的強調色，不用紅綠
          ref: r ? this.short(r.med) : '—', refPct: r && fin && !live ? pct(fin, r.med) : '',   // 進行中是「目前分數」，跟歷屆終線比沒有意義
           refColor: r && fin ? (fin >= r.med ? 'var(--accent-deep)' : 'var(--text-2)') : 'var(--text-3)',
          pred: p50 ? this.short(p50.pred) : '—', predErr: p50 && fin ? pct(p50.pred, fin) : '', on: +s.recapTier === t, v: String(t), ...chipSt(+s.recapTier === t) };
      });
      out.recapTierNote = ref && !live ? '點段位看走勢；百分比是跟歷屆同型態比' : '點段位看走勢';
      out.recapRefNote = ref ? this.fmt('歷屆：同型態、同天數的前 {0} 期，越近的期數比重越高', ref.n) : '歷屆：同型態、同天數的期數不到 3 期，不比較';
      out.recapSrcNote = live ? '' : '沒有官方終線的段位用結算值，再沒有就用最後快照（≈）';
      out.recapAccNote = out.recapWide ? '50% 時的預測：活動進行到一半時算出的終線' : '';
      // 走勢圖與每日增量（選定段位）
      const tier = tiers.includes(+s.recapTier) ? +s.recapTier : (tiers.includes(1000) ? 1000 : tiers[0]);
      out.recapTierName = this.tier(tier);
      const list = rows.map(r => r[1][tier] != null ? [r[0], r[1][tier]] : null).filter(Boolean);
      out.recapChartOk = list.length >= 2;
      let vw = 0; try { vw = window.innerWidth || 0; } catch (e) {}
      const cw = vw && s.mobile ? Math.max(300, Math.min(640, vw - 64)) : 640; out.recapTickFs = s.mobile ? 11 : 8;   // 手機：畫布寬≈實際顯示寬，刻度字維持 11px（以前 640 縮成 330，字只剩 5px）；桌機的圖會放大，用 8
      if (out.recapChartOk) {
        const c = this.mkChart(list, { key: 'recap', w: cw });
        Object.keys(c).forEach(k => { out['recapC' + k[0].toUpperCase() + k.slice(1)] = c[k]; });
        const at = ms => { let v = null; for (const x of list) { if (x[0] <= ms) v = x[1]; else break; } return v; };
        // 時序在結算前就斷掉（終值和官方終線差超過 2%）：明講，不然「終」看起來像官方終線
        const lastT = list[list.length - 1][0], lastV = list[list.length - 1][1], offT = officialOf(tier);
        const cut = (offT && Math.abs(lastV / offT - 1) > 0.02) || (out.recapEnded && en - lastT > 3 * 3600e3);
        out.recapCutNote = cut ? ('紀錄在結算前約 ' + Math.max(1, Math.round((en - lastT) / 3600e3)) + ' 小時中斷' + (offT ? '，官方終線是 ' + this.n(offT) + '（比最後一筆多 ' + this.short(offT - lastV) + '）' : '') + '；每日增量只算到中斷為止') : '';
        const nd = Math.ceil(days), bars = [], hrs = [];
        for (let d = 0; d < nd; d++) {
          const d0 = st + d * 86400e3, d1 = Math.min(en, d0 + 86400e3, cut || live ? lastT : Infinity);   // 進行中：只算到最後一筆，還沒到的天數顯示「—」
          const a = d === 0 ? (at(st) || 0) : at(d0), b = d1 > d0 ? at(d1) : null;   // 開跑那一刻每個段位都是 0
          bars.push(a != null && b != null ? b - a : null); hrs.push(Math.max(0, (d1 - d0) / 3600e3));
        }
        const mx = Math.max(1, ...bars.filter(x => x != null));
        /* 單位寫在標題，下面只放數字：格子很窄，帶「萬」會被切掉。數字小的段位（T5萬）才留一位小數 */
        const isEn = s.lang === 'en', M = isEn && mx >= 1e6, U = M ? 1e6 : isEn ? 1e3 : 1e4, dp = M ? (mx >= 1e7 ? 1 : 2) : mx / U < 10 ? 1 : 0;
        const gl = g => (g / U).toFixed(dp);
        out.recapDayH = M ? 'Daily gain (M)' : '每日增量（萬）';   // 英文譯文的單位是 K
        out.recapDays = bars.map((g, d) => ({ d: (hrs[d] < 23.5 ? '第 ' + (d + 1) + ' 天（' + hrs[d].toFixed(1) + ' 小時）' : '第 ' + (d + 1) + ' 天'), g: g == null ? '—' : gl(g), w: g == null ? '2%' : Math.max(2, Math.round(g / mx * 100)) + '%', tip: g == null ? '沒有紀錄' : this.n(g) }));
        // 最後一天常常不滿 24 小時：換算成日速再跟整天的平均比；紀錄中斷時不下結論
        const full = bars.map((g, d) => (g != null && hrs[d] >= 23.5) ? g : null).filter(x => x != null);
        const li = bars.length - 1, lastDay = bars[li], lh = hrs[li] || 0, avg = full.length ? full.reduce((a, b) => a + b, 0) / full.length : 0;
        out.recapDayNote = (!cut && !live && lastDay != null && avg && lh >= 1) ? ((lh < 23.5 ? '最後 ' + lh.toFixed(1) + ' 小時漲 ' + this.short(lastDay) + '，換算成日速是' : '最後一天漲 ' + this.short(lastDay) + '，是') + '平均每天的 ' + (lastDay / (lh / 24) / avg).toFixed(1) + ' 倍') : '';
      }
      // 前百
      const rk = h.ranks || [], rl = rk.length ? rk[rk.length - 1] : null;
      out.recapTop1 = rl && rl[1] ? this.n(rl[1]) : '—';
      // 第 100 名優先用官方 T100（前百快照常在結算前就斷了，會跟上面的最終榜線對不上）
      { const o100 = officialOf(100), snap = rl && rl[100] ? rl[100] : (last[100] || null);
        out.recapTop100 = o100 ? this.n(o100) : (snap ? (live ? '' : '≈') + this.n(snap) : '—'); out.recapTop100Src = o100 ? '官方' : (snap && rk.length ? '最後快照 ' + fd(rk[rk.length - 1][0] * 1000) : ''); }
      out.recapTop1Src = rl && rk.length ? '最後快照 ' + fd(rk[rk.length - 1][0] * 1000) : '';
      const ro = h.roster || [];
      if (ro.length >= 2) {
        const fin = ro[ro.length - 1], tEnd = fin[0] * 1000;
        let before = null; for (const r of ro) { if (r[0] * 1000 <= tEnd - 86400e3) before = r; else break; }
        if (before) { const was = new Set(before.slice(1)); out.recapIn24 = fin.slice(1).filter(u => !was.has(u)).length + ' 人'; }
        const allU = new Set(); ro.forEach(r => r.slice(1).forEach(u => allU.add(u)));
        out.recapEverTop = allU.size + ' 人';
      }
      { const c = s.recapContrib; out.recapCt = c && +c.ev === id && c.players ? this.fmt('群眾榜線回報 {0} 人', this.n(c.players)) : ''; }
      // 我的這期：先看公用前百名單（有名次與分數），再看這台裝置自己記的快照
      out.recapMe = null; out.recapMeHas = false;
      if (pid) {
        const ui = (h.users || []).findIndex(u => this.sameUid(u, pid));
        const sAt = {}; rk.forEach(r => { sAt[r[0]] = r; });
        const rank = [], score = [];
        if (ui >= 0) ro.forEach(r => { const pos = r.indexOf(ui, 1); if (pos < 1) return; rank.push([r[0] * 1000, pos]); const sr = sAt[r[0]]; if (sr && sr[pos] != null) score.push([r[0] * 1000, sr[pos]]); });
        let local = [];
        try { local = JSON.parse(localStorage.getItem(this.snapKey(id)) || '[]') || []; } catch (e) { local = []; }
        const ls = local.filter(x => x[2] != null).map(x => [x[0], x[2]]);
        const useScore = score.length >= 2 ? score : ls;
        if (rank.length >= 2 || useScore.length >= 2) {
          out.recapMeHas = true;
          const finalRank = rank.length ? rank[rank.length - 1][1] : null, best = rank.length ? Math.min(...rank.map(x => x[1])) : null;
          out.recapMeFinal = finalRank ? ('第 ' + finalRank + ' 名') : (ls.length ? '前百以外' : '—');
          out.recapMeBest = best ? ('最高第 ' + best + ' 名') : '';
          out.recapMeScore = useScore.length ? this.n(useScore[useScore.length - 1][1]) : '—';
          out.recapMeSrc = rank.length >= 2 ? '來源：公用前百名單（只涵蓋你在前百的時段）' : '來源：這台裝置開著網站時記下的分數';
          out.recapMeChartOk = useScore.length >= 2;
          if (out.recapMeChartOk) { const c = this.mkChart(useScore, { key: 'recapme', w: cw }); Object.keys(c).forEach(k => { out['recapM' + k[0].toUpperCase() + k.slice(1)] = c[k]; }); }
          out.recapMeRankOk = rank.length >= 2;
          if (out.recapMeRankOk) { const c = this.mkChart(rank, { key: 'recaprk', w: cw, invert: true, fmt: v => '#' + v }); Object.keys(c).forEach(k => { out['recapR' + k[0].toUpperCase() + k.slice(1)] = c[k]; }); }
        }
      }
      out.recapMeNone = !!pid && !out.recapMeHas; out.recapNoPid = !pid;
      /* 綁定玩家 ID：進設定頁後捲到輸入欄並聚焦（欄位在第二屏，只停在頁首會找不到）。模板可能還在下載，最多等 6 秒 */
      out.onRecapBind = () => {
        this.go('settings'); let n = 0;
        const t = setInterval(() => {
          const el = document.querySelector('input[data-k="pidInput"]');
          if (this.state.page !== 'settings' || ++n > 40) { clearInterval(t); return; }
          if (!el || n < 3) return;
          clearInterval(t); try { el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); } catch (e) {}
        }, 150);
      };
      // 預測 vs 實際（留一法）
      const taus = (s.accData && s.accData.taus) || [0.25, 0.5, 0.75, 0.9];
      out.recapAccHas = !!acc; out.recapAccNone = !acc;
      out.recapAccPred = !s.mobile;   // 手機只列誤差：預測值加誤差會折成三行
      out.recapAccHead = taus.map(t => Math.round(t * 100) + '%');
      const specs = ['T100', 'T500', 'T1000', 'T2000', 'T5000', 'T10000', 'R1', 'R10', 'R50'];
      out.recapAcc = !acc ? [] : specs.map(sp => { const rec = (sp[0] === 'R' ? acc.ranks : acc.tiers || []).find(x => x.spec === sp); if (!rec) return null;
        return { spec: sp[0] === 'R' ? '第 ' + sp.slice(1) + ' 名' : this.tier(+sp.slice(1)), final: this.short(rec.final), cells: taus.map(t => { const p = rec.at && rec.at[String(t)]; if (!p) return { v: '—', e: '', color: 'var(--text-3)' };
          const e = p.pred / rec.final - 1; return { v: this.short(p.pred), e: (e >= 0 ? '+' : '') + (e * 100).toFixed(1) + '%', color: Math.abs(e) < 0.05 ? 'var(--ok)' : Math.abs(e) < 0.15 ? 'var(--warn)' : 'var(--bad)' }; }) }; }).filter(Boolean);
      out.recapShareUrl = this._linkTo('recap', { recapEv: String(id) });
      return out;
    },
    accVals(s) {
      const D = s.accData;
      const out = { accLoad: !D, accFailed: !!(D && D.failed), accMissing: !!(D && D.missing && !D.failed), accHas: !!(D && D.summary),
        onAccRetry: () => { this._accP = null; this.setState({ accData: null }); this.loadAccuracy(); } };
      if (!out.accHas) return out;
      const taus = D.taus || [0.25, 0.5, 0.75, 0.9];
      const tau = taus.map(String).includes(String(s.accTau)) ? String(s.accTau) : '0.5';
      const chipSt = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
      out.accTaus = taus.map(t => Object.assign({ v: String(t), n: '進度 ' + Math.round(t * 100) + '%', on: String(t) === tau }, chipSt(String(t) === tau)));
      const pct = v => v == null ? '—' : (v * 100).toFixed(1) + '%';
      const T = (D.summary.tier || {})[tau] || {}, R = (D.summary.rank || {})[tau] || {};
      const all = T.all || {};
      // 好壞除了顏色也加形狀（● 好、▲ 普通、■ 差），色弱也分得出來
      const lvl = v => v == null ? { color: 'var(--ink)', mark: '' } : v < 0.05 ? { color: 'var(--ok)', mark: '● ' } : v < 0.15 ? { color: 'var(--warn)', mark: '▲ ' } : { color: 'var(--bad)', mark: '■ ' };
      const nEv = (D.events || []).filter(e => (e.tiers || []).some(t => t.at && t.at[tau])).length, cv = all.cover != null ? Math.round(all.cover * 100) : null;
      out.accSay = all.medAPE == null ? '' : this.fmt('活動進行到 {0}% 時，預測通常差 {1}%', Math.round(+tau * 100), (all.medAPE * 100).toFixed(1));
      out.accCards = [
        Object.assign({ k: '本站預測', v: pct(all.medAPE), sub: nEv + ' 期 · ' + (all.n || 0) + ' 個預測' }, lvl(all.medAPE)),
        Object.assign({ k: '照目前速度', v: pct(all.linMedAPE), sub: '用當時的平均速度推到結束' }, lvl(all.linMedAPE)),
        Object.assign({ k: '只看歷屆', v: pct(all.priorMedAPE), sub: '同型態歷屆終線的加權平均' }, lvl(all.priorMedAPE)),
        { k: '落在預測區間', v: cv != null ? cv + '%' : '—', sub: cv == null ? '理想值 80%' : cv === 80 ? '剛好是理想值 80%' : this.fmt(cv < 80 ? '理想值 {0}%，低 {1} 個百分點' : '理想值 {0}%，高 {1} 個百分點', 80, Math.abs(cv - 80)), color: cv == null ? 'var(--ink)' : Math.abs(cv - 80) <= 5 ? 'var(--ok)' : Math.abs(cv - 80) <= 15 ? 'var(--warn)' : 'var(--bad)', mark: '' },
      ];
      const GL = { A: 'T100～T300', B: 'T400～T1000', C: 'T1500～T5000', D: 'T10000～T20000', E: 'T30000 以上', r_top: '第 1～3 名', r_mid: '第 10～20 名', r_low: '第 30～100 名' };
      const row = (g, v) => Object.assign({ g: GL[g] || g, n: v.n, med: pct(v.medAPE), mean: pct(v.mape), lin: pct(v.linMedAPE), prior: pct(v.priorMedAPE), cover: v.cover != null ? Math.round(v.cover * 100) + '%' : '—', tip: g === 'r_top' ? '前三名請看區間上緣' : '' }, lvl(v.medAPE));
      out.accGroups = ['A', 'B', 'C', 'D', 'E'].filter(g => T[g]).map(g => row(g, T[g]));
      out.accRankGroups = ['r_top', 'r_mid', 'r_low'].filter(g => R[g]).map(g => row(g, R[g]));
      out.accRankAll = R.all && R.all.medAPE != null ? this.fmt('整體通常差 {0}%', (R.all.medAPE * 100).toFixed(1)) : '';   // 整句在這裡組好：模板裡文字夾值會拆成好幾個文字節點，英日介面查不到整句
      const UN = { 'L/N': 'ln', MMJ: 'mmj', VBS: 'vbs', WXS: 'wxs', 25: 'n25', VS: 'vs' };   // 回測檔的團名縮寫 → 站上的團名；「/」是混活
      const unitN = u => u === '/' ? '混活' : UN[u] && this.UNITS[UN[u]] ? this.UNITS[UN[u]].n : u;
      const evs = (D.events || []).slice().sort((a, b) => b.id - a.id), few = s.mobile && !s.accAll && evs.length > 5;
      out.accEvMore = few; out.accEvMoreN = this.fmt('看全部 {0} 期', evs.length); out.onAccAll = () => this.setState({ accAll: true });
      out.accEvents = (few ? evs.slice(0, 5) : evs).map(e => {
        const cell = sp => { const rec = (e.tiers || []).find(x => x.spec === sp); const p = rec && rec.at && rec.at[tau]; if (!rec || !p) return { v: '—', e: '', color: 'var(--text-3)' };
          const err = p.pred / rec.final - 1; return { v: this.short(p.pred) + ' / ' + this.short(rec.final), e: (err >= 0 ? '+' : '') + (err * 100).toFixed(1) + '%', color: Math.abs(err) < 0.05 ? 'var(--ok)' : Math.abs(err) < 0.15 ? 'var(--warn)' : 'var(--bad)' }; };
        const r = { id: e.id, name: e.name || ('第 ' + e.id + ' 期'), meta: [e.type, unitN(e.unit), e.days ? e.days + ' 天' : ''].filter(Boolean).join(' · '), c100: cell('T100'), c1000: cell('T1000'), c5000: cell('T5000'), c10000: cell('T10000') };
        r.cells = [['T100', r.c100], ['T1000', r.c1000], ['T5000', r.c5000], ['T10000', r.c10000]].map(([k, c]) => Object.assign({ k }, c));
        r.none = !r.cells.every(c => c.v === '—') ? '' : (e.tiers || []).length ? '這個進度沒有快照' : '沒有終線'; r.has = !r.none;
        return r;
      });
      out.accBuilt = D.builtFrom || ''; out.accBuiltAt = D.builtAt ? this.fmt('最近一次重算 {0}，共 {1} 期，只有台服資料', D.builtAt.slice(0, 10).replace(/-/g, '/'), (D.events || []).length) : '';
      /* 只有真的漏掉已結算的期數才提醒：最新一期結算超過 2 天、卻不在回測檔裡（以前只看檔案日期，活動還沒結束也會報延遲） */
      { const ei = this.SRV === 'jp' ? this._rcTwEi || [] : this.eiRows ? this.eiRows() : [];
        const lt = ei.filter(e => e.a && e.a + 2 * 86400e3 < Date.now()).sort((a, b) => b.id - a.id)[0];
        out.accStale = lt && !evs.some(e => e.id >= lt.id) ? this.fmt('第 {0} 期還沒算進來', lt.id) : ''; }
      out.accWide = !s.mobile; out.accNarrow = !!s.mobile; out.accGroupCols = s.mobile ? 'repeat(5,auto)' : 'auto repeat(6,1fr)'; 
      return out;
    },
  };
}
