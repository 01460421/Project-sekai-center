/* ---------- 頁面模組：劇情閱讀器的延伸功能（js/app.js 的 PM.story，進劇情頁才載） ----------
   js/pg-db.js 的 dbVals 管目錄與閱讀器本體；這支補：
   · 區域對話：角色組合篩選、每列第一句台詞預覽（看到哪幾列才抓那幾列的劇本）、解鎖來源（stories-index 的 ST_TALK_COND）
   · 活動時間線（由舊到新、依團體篩選）與角色生日一覽（依月份，連到角色、生日卡、生日卡劇情、生日池）
   · 「隱藏未上線」開關（活動、卡片、區域對話、時間線共用）、閱讀器字級（小／中／大）—— 兩個都記在這台裝置
   · AI 翻譯：台服還沒有、只能顯示日文原文的劇情，一鍵翻成繁中（Worker 的 /story/tr，同一話全站只翻一次）；
     翻過一次就記在這台裝置，下一話是日文時自動翻；可切回日文原文
   · 分享網址：?stEvent=188&stEp=3（第幾話）、&stL=23（第幾句）重新整理或貼給朋友都回到同一話、同一句
   載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。 */
const LS_FUT = 'sekai-st-hidefut', LS_FS = 'sekai-rd-fs', LS_TR = 'sekai-rd-aitr';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const FS = [['s', '小', 13], ['m', '中', 15], ['l', '大', 18]];
const EV_TYPE = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
const LINE_UNITS = [['ln'], ['mmj'], ['vbs'], ['wxs'], ['n25'], ['mix', '混合活動', '#7a86a8']];

export function pgStoryMembers() {
  return {
    /* 角色的搜尋鍵：站內短名、全名、羅馬拼音與縮寫（Q_CHAR）。列表搜尋打「雫」「日野森雫」「Shizuku」都中 */
    stxCk(id) {
      const C = this._stxCkM || (this._stxCkM = {});
      if (C[id] != null && C._n === (this.state.rateChars || []).length) return C[id];
      if (C._n !== (this.state.rateChars || []).length) { for (const k in C) delete C[k]; C._n = (this.state.rateChars || []).length; }
      const keys = [this.charShort(id) || '', ((this.state.rateChars || []).find(c => c[0] === id) || [])[1] || ''];
      Object.keys(this.Q_CHAR || {}).forEach(k => { if (this.Q_CHAR[k] === id) keys.push(k); });
      return (C[id] = keys.filter(Boolean).join(' '));
    },
    stxHideFut() { return this.state.stHideFut != null ? !!this.state.stHideFut : lsGet(LS_FUT, '1') === '1'; },   // 第一次來預設開（防劇透）
    stxNew(s) { return s.stLO ? s.stLO === 'new' : s.stLM !== 'story'; },   // 時間線的方向：預設由新到舊；劇中時序預設由前往後
    stxFs() { const v = this.state.rdFs || lsGet(LS_FS, 'm'); return FS.find(f => f[0] === v) || FS[1]; },

    /* ---------- AI 翻譯（state.stTr = { k: 這一話的劇本路徑, busy, err, map: {原文: 譯文}, names, on }） ---------- */
    stxTrKey(rd) { return rd ? (rd.paths || []).join('|') : ''; },
    stxTrCan(rd) { return !!(rd && rd.lines && !rd.err && this.SRV !== 'jp' && (rd.jp || rd.fut) && (rd.paths || []).length && !/sekai-t[wc]-assets/.test(rd.got || '')); },
    stxTrOf(s, rd) { const t = s.stTr; return t && rd && t.k === this.stxTrKey(rd) ? t : null; },
    /* 開著翻譯時給閱讀器的台詞（名字、台詞、字幕換成譯文；原本的 rd.lines 不動，廣播劇與書籤照用） */
    stxTrLines(s, rd) {
      const t = this.stxTrOf(s, rd); if (!t || !t.on || !t.map || !rd.lines) return null;
      const c = this._stxTrC; if (c && c.l === rd.lines && c.t === t) return c.a;
      const a = this.stxTrApply(rd.lines, t);
      this._stxTrC = { l: rd.lines, t, a };
      return a;
    },
    /* 把對照表套到一份台詞上（長度不變，廣播劇靠同一個索引對 BGM／語音） */
    stxTrApply(lines, t) {
      const M = t.map, N = t.names || {};
      return lines.map(l => l.t === 'talk' ? Object.assign({}, l, { name: N[l.name] || l.name, body: M[l.body] || l.body })
        : l.t === 'telop' ? Object.assign({}, l, { text: M[l.text] || l.text }) : l);
    },
    async stxTr(quiet) {
      const rd = this.state.rd, k = this.stxTrKey(rd), t0 = this.stxTrOf(this.state, rd);
      if (!this.stxTrCan(rd) || (t0 && t0.busy)) return;
      if (!quiet) lsSet(LS_TR, '1');   // 廣播劇自己叫的（quiet）不改使用者的自動翻譯偏好
      this.setState({ stTr: { k, busy: true } });
      let map = null, err = '';
      const names = {};
      // 區域對話可能有兩個劇本（sid2）：每個都翻，對照表併在一起；有一個成功就算成功
      // 加逾時（第一次翻最久約一分鐘，給 150 秒）：以前連線卡住時 busy 永遠不放，按鈕一直藏著、只能重新整理
      const res = await Promise.all(rd.paths.map(p => this.fetchT(this.GAMES_API + '/story/tr?v=lore2&path=' + encodeURIComponent(p), {}, 150000)
        .then(r => r.json().catch(() => null).then(b => ({ st: r.status, b })), () => ({ st: 0, b: null }))));
      res.forEach(x => {
        if (x.b && x.b.ok && x.b.map) { map = Object.assign(map || {}, x.b.map); Object.assign(names, x.b.names || {}); }
        else if (!err) err = x.st === 429 ? '今天的 AI 翻譯次數已用完，明天再試試' : x.st === 404 ? '找不到這一話的日文劇本，暫時無法翻譯' : 'AI 翻譯暫時失敗，請稍後再試';
      });
      const cur = this.state.stTr; if (!cur || cur.k !== k) return;   // 等的時候換了一話
      const nt = map ? { k, map, names, on: true } : { k, err };
      this.setState({ stTr: nt });
      return nt;
    },

    /* ---------- 區域對話 ---------- */
    stxTalk(s, d, out, page, hit, q, chip) {
      const used = new Set(d.talks.map(t => t[1]));
      // 同名區域（各團版的「教室的『世界』」等）合併成一顆籤，分「現實區域／各個世界」兩排
      const byName = {}; d.areas.filter(a => used.has(a[0])).forEach(a => { (byName[a[1]] = byName[a[1]] || { v: a[0], n: a[1], ty: a[2], ids: [] }).ids.push(a[0]); });
      const groups = Object.values(byName), selG = groups.find(g => g.ids.includes(s.stArea)), selIds = selG ? selG.ids : [];
      const mk = g => Object.assign({ v: g.v, n: g.n }, chip(!!selG && selG.v === g.v));
      out.stAreaChips = [Object.assign({ v: 0, n: '全部區域' }, chip(!s.stArea))].concat(groups.filter(g => g.ty !== 'spirit_world').map(mk));
      out.stAreaChips2 = groups.filter(g => g.ty === 'spirit_world').map(mk); out.stHasArea2 = out.stAreaChips2.length > 0;
      const areaName = id => (d.areas.find(a => a[0] === id) || [])[1] || '';
      /* 角色 id 是 character2d 編號：26 以後是各團版虛擬歌手與路人，用 character2ds 對回本尊，路人用 mobCharacters 的名字 */
      // 抓失敗不把空陣列寫進 _c2d／_mobs：以前一次斷線就整個工作階段都是「#編號」，閱讀器與台詞搜尋（共用這兩份）也跟著認不出角色。
      // 失敗記 _stC2dF（分享連結不再空等），30 秒後才准再試一次，不會每次重繪都重抓
      if (!this._c2d && !this._stC2dP) this._stC2dP = Promise.all([this.dbGet('character2ds').catch(() => null), this.dbGet('mobCharacters').catch(() => null)]).then(([c2, mb]) => {
        if (Array.isArray(c2)) this._c2d = c2; else { this._stC2dF = 1; setTimeout(() => { this._stC2dP = null; }, 30000); }
        if (Array.isArray(mb) && !this._mobs) this._mobs = mb;
        this.setState({ stC2dAt: Date.now() });
      });
      const c2 = {}; (this._c2d || []).forEach(c => { c2[c.id] = c; }); const mobN = {}; (this._mobs || []).forEach(m => { mobN[m.id] = m.name; });
      const tcid = c => { const x = c2[c]; return x ? (x.characterType === 'game_character' ? x.characterId : 0) : (c <= 26 ? c : 0); };
      const tName = c => { const x = c2[c], g = tcid(c); return (g && this.charShort(g)) || (x && x.characterType !== 'game_character' && mobN[x.characterId]) || this.charShort(c) || ('#' + c); };
      // 角色組合：選了幾個就只留「這幾個人都在」的對話（例：瑞希＋繪名）
      const tk = String(s.stTk || '').split(',').map(Number).filter(Boolean), tkS = new Set(tk);
      const chars = (s.rateChars || []).filter(c => c[0] <= 26);
      out.stTkChips = chars.map(c => Object.assign({ v: c[0], n: this.charShort(c[0]) || c[1] }, chip(tkS.has(c[0]), this.CHARA_COLOR[c[0]])));
      out.stTkOn = tk.length > 0; out.stTkLabel = tk.length ? '角色組合：' + tk.map(i => this.charShort(i) || ('#' + i)).join('＋') : '';
      const hf = this.SRV !== 'jp' && this.stxHideFut(), FUT = '未上線・日文原文';
      const cond = d.cond || {}, pv = this._stxPv || (this._stxPv = new Map());
      const key = [d.talks.length, s.stArea, s.stTk, q, (this._c2d || []).length, hf, !!s.evInfo].join('|');
      // 一筆對話 → 列表與閱讀器用的那一列；分享連結（stxRestore）也用它，不受篩選影響
      const mkRow = this._stxTalkRow = t => ({ id: t[0], chars: t[2].map(c => { const col = this.CHARA_COLOR[tcid(c)] || '#8b93ac'; return { n: tName(c), c: col, fg: this.fgOn(col) }; }), area: areaName(t[1]), cond: cond[t[5]] || '', fut: this.stFutTalk(t) ? FUT : '',
        kind: 'talk', sid: t[3] || t[4], sid2: t[4], abn: String(Math.floor(t[0] / 100)), title: t[2].map(c => tName(c)).join(' · '), sub: areaName(t[1]) + ' · #' + t[0], label: '#' + t[0] });
      let all = this._stxTalkK === key && this._stxTalkD === d ? this._stxTalkA : null;
      if (!all) {
        const all0 = d.talks.filter(t => (!s.stArea || selIds.includes(t[1])) && (!tk.length || tk.every(id => t[2].some(c => tcid(c) === id)))
          && (!q || hit(t[2].map(c => tName(c) + ' ' + (tcid(c) ? this.stxCk(tcid(c)) : '')).join(' '), areaName(t[1]), cond[t[5]] || '', pv.get(t[3] || t[4]) || '')));
        this._stxTalkN = all0.filter(t => this.stFutTalk(t)).length;
        all = all0.filter(t => !(hf && this.stFutTalk(t))).sort((a, b) => b[0] - a[0]).map(mkRow);
        this._stxTalkK = key; this._stxTalkD = d; this._stxTalkA = all;
      }
      out.stFutN = this._stxTalkN || 0;
      const shown = page(all, 40, true);
      out.stTalkRows = shown.map(r => Object.assign({}, r, { pv: pv.has(r.sid) ? pv.get(r.sid) : '…', hasCond: !!r.cond }));
      this._stNav = all; out.stEpAll = all;
      this.stxPreview(shown);
    },
    /* 第一句台詞：只抓畫面上這幾列（同時 4 個），抓過的留在記憶體；抓不到寫「（劇本暫時抓不到）」 */
    stxPreview(rows) {
      const pv = this._stxPv || (this._stxPv = new Map()), busy = this._stxPvB || (this._stxPvB = new Set());
      const todo = rows.filter(r => !pv.has(r.sid) && !busy.has(r.sid));
      if (!todo.length) return;
      todo.forEach(r => busy.add(r.sid));
      const q = todo.slice();
      let n = 0;
      const bump = () => { clearTimeout(this._stxPvT); this._stxPvT = setTimeout(() => this.setState({ stxPvV: ++this._stxPvN || (this._stxPvN = 1) }), 120); };
      const one = async r => {
        let txt = '';
        for (const u of [].concat.apply([], this.stPaths('talk', r).map(x => this.stUrls(x)))) {
          try {
            const res = await this.fetchT(u, {}, 15000); if (!res.ok) continue;   // 逾時：素材站卡住時這一列不會永遠停在「…」、也不佔住 4 個名額
            const j = JSON.parse(await res.text()), T = j.TalkData || [];
            const sn = (j.Snippets || []).find(x => x.Action === 1), td = sn ? T[sn.ReferenceIndex] : T[0];
            if (td) txt = (td.WindowDisplayName ? td.WindowDisplayName + '：' : '') + String(td.Body || '').replace(/\s+/g, ' ').trim();
            break;
          } catch (e) {}
        }
        pv.set(r.sid, txt ? (txt.length > 70 ? txt.slice(0, 70) + '…' : txt) : '（劇本暫時抓不到）'); busy.delete(r.sid);
        if (++n % 6 === 0 || n === todo.length) bump();
      };
      setTimeout(() => Promise.all([0, 1, 2, 3].map(async () => { while (q.length) await one(q.shift()); })), 0);
    },

    /* ---------- 時間線、生日、開關、分享網址 ---------- */
    stxVals(s, d, out, page, chip) {
      const tw = this.SRV !== 'jp', hf = tw && this.stxHideFut(), fs = this.stxFs();
      out.stFutShow = tw && !s.rd && (s.stTab === 'card' || s.stTab === 'line' || s.stTab === 'talk' || (s.stTab === 'event' && !s.stEvent));
      out.stFutOn = hf;
      out.rdFsBtns = FS.map(f => ({ v: f[0], n: f[1], on: fs[0] === f[0], aria: '字級：' + f[1] }));
      out.rdFsPx = fs[2] + 'px';
      out.rdFutMsg = '台服未上線・日文原文：這一段台服還沒開放，標題與簡介是台服預先放出的中文，內文是日服原文。';
      if (s.stTab === 'line' || s.stTab === 'bday') out.dbShowSearch = false;
      const rd = s.rd, can = this.stxTrCan(rd), tr = can ? this.stxTrOf(s, rd) : null;
      // 一顆按鈕：還沒翻（或失敗）＝「AI 翻譯成中文」，翻好了＝在譯文與原文之間切換；翻譯中不給按
      out.rdTrShow = can; out.rdTrBtn = !can || (tr && tr.busy) ? '' : tr && tr.map ? (tr.on ? '看日文原文' : '看 AI 翻譯') : 'AI 翻譯成中文';
      out.rdTrCls = tr && tr.map ? '' : 'set-btn-p';
      out.rdTrMsg = !tr ? '這一話是日文原文，可以用 AI 翻成中文' : tr.busy ? 'AI 翻譯中…第一次翻這一話約需半分鐘到一分鐘' : tr.err || (tr.on ? 'AI 翻譯，可能有誤' : '目前顯示日文原文');
      if (can && !tr && this._stxTrA !== rd && lsGet(LS_TR, '0') === '1') { this._stxTrA = rd; setTimeout(() => this.stxTr(), 0); }   // 上次選了翻譯：日文劇情自動翻
      if (!d) return;
      const evS = {}, evU = {}, evT = {}; ((s.evInfo && s.evInfo.ev) || []).forEach(r => { evS[r[0]] = r[5]; evU[r[0]] = r[3] || 'mix'; evT[r[0]] = r[2]; });
      if (!s.rd && s.stTab === 'line') {
        const lu = s.stLU || '', newF = this.stxNew(s), now = Date.now(), readSet = this.stReadSet();
        out.stLineChips = [Object.assign({ v: '', n: '全部' }, chip(!lu))].concat(LINE_UNITS.map(([k, n, c]) => Object.assign({ v: k, n: n || this.UNITS[k].n }, chip(lu === k, c || this.UNITS[k].c))));
        let all = d.events.filter(e => !lu || (evU[e[0]] || 'mix') === lu);
        out.stFutN = all.filter(e => this.stFutEv(e[0])).length;
        const wait = tw && !s.evInfo && !s.evInfoErr;   // 活動資料還沒到：不先列出未開放的
        all = wait ? [] : hf ? all.filter(e => !this.stFutEv(e[0])) : all;
        all = all.slice().sort((a, b) => ((evS[a[0]] || a[0] * 1e12) - (evS[b[0]] || b[0] * 1e12)) * (newF ? -1 : 1));
        out.stLineOrder = newF ? '改成由舊到新' : '改成由新到舊';
        out.stLineRows = page(all, 60, true).map(e => {
          const u = evU[e[0]] || 'mix', U = this.UNITS[u], rn = e[4].filter(ep => readSet.has(ep[2])).length;
          return { id: e[0], name: this.zh(e[1]) || ('活動 #' + e[0]), no: '第 ' + e[0] + ' 期', date: evS[e[0]] ? (evS[e[0]] > now ? '台服預計 ' : '') + this.dbDate(evS[e[0]]) : '',
            unit: U ? U.n : '混合活動', uc: U ? U.c : '#7a86a8', ufg: this.fgOn(U ? U.c : '#7a86a8'), type: EV_TYPE[evT[e[0]]] || '',
            n: e[4].length + ' 話' + (rn ? ' · 已讀 ' + rn : ''), fut: this.stFutEv(e[0]) ? '未上線・日文原文' : '' };
        });
        if (wait) { out.dbEmpty = false; out.dbCount = '載入中…'; }
      }
      if (!s.rd && s.stTab === 'bday') {
        if (!s.charProfiles) { if (!this._stxBdL) { this._stxBdL = 1; setTimeout(() => this.loadCharProfiles(), 0); } out.dbCount = '載入中…'; out.stBdMonths = []; }
        else {
          const t0 = new Date(); t0.setHours(0, 0, 0, 0); const cm = t0.getMonth() + 1, by = {};
          s.charProfiles.filter(b => b.ch <= 26).forEach(b => {
            let t = new Date(t0.getFullYear(), b.m - 1, b.d); if (t < t0) t = new Date(t0.getFullYear() + 1, b.m - 1, b.d);
            const left = Math.round((t - t0) / 864e5), nm = this.charShort(b.ch) || ('#' + b.ch), full = ((s.rateChars || []).find(c => c[0] === b.ch) || [])[1] || nm, col = this.CHARA_COLOR[b.ch] || '#888';
            const L = (n, p, patch) => ({ n, p, patch: JSON.stringify(patch), aria: full + '：' + n });
            (by[b.m] = by[b.m] || []).push({ id: b.ch, d: b.d, name: full, date: b.m + '/' + b.d, dot: col, left: left === 0 ? '今天生日' : '還有 ' + left + ' 天', today: left === 0,
              img: this.ASSET + '/character/character_select/chr_tl_' + b.ch + '.webp',
              links: [L('角色資料', 'chars', { dbPick: { kind: 'char', id: b.ch } }), L('生日卡', 'cards', { cdChar: b.ch, cdRar: 9, dbq: '' }), L('卡片劇情', 'story', { stTab: 'card', stChar: b.ch, dbq: '' }), L('生日池', 'gacha', { gq: nm, gt: '生日池', gp: 0, gu: 'all', gLive: '' })] });
          });
          out.stBdMonths = Object.keys(by).map(Number).sort((a, b) => a - b).map(m => ({ m: m + ' 月', cur: m === cm, bd: m === cm ? 'var(--accent)' : 'var(--border)', chars: by[m].sort((a, b) => a.d - b.d) }));
          out.dbCount = '共 ' + s.charProfiles.filter(b => b.ch <= 26).length + ' 位角色';
        }
        out.dbMore = false;
      }
      out.stFutLbl = out.stFutN ? this.fmt('隱藏未上線（{0}）', this.n(out.stFutN)) : '隱藏未上線';
      this.stxRestore(s, d, evS);
    },
    /* 網址帶 stEp（重新整理、別人分享的連結）：資料到齊就把那一話打開 */
    stxRestore(s, d, evS) {
      if (s.rd || !s.stEp) { if (!s.stEp) this._stxRk = ''; return; }
      const key = [s.stTab, s.stEvent, s.stEp].join('|');
      if (this._stxRk === key) return;
      const ep = String(s.stEp), tw = this.SRV !== 'jp', L = s.stL >= 0 ? s.stL : null;
      let row = null, wait = false;
      if (s.stTab === 'event') {
        const e = d.events.find(x => x[0] === s.stEvent), x = e && e[4].find(y => String(y[0]) === ep || y[2] === ep);
        if (x) row = { kind: 'event', sid: x[2], abn: e[2], title: x[1], sub: e[1] + ' 第 ' + x[0] + ' 話', fut: this.stFutEv(e[0]) };
        if (tw && !s.evInfo && !s.evInfoErr) wait = true;   // 等活動日期，才知道要不要標「未上線」
      } else if (s.stTab === 'card') {
        const cid = Object.keys(d.cards).find(k => d.cards[k].some(p => p[1] === ep)), r = cid && (s.rateCards || []).find(c => c[0] === +cid);
        if (cid && !r) wait = !(s.rateCards || []).length;
        if (r) { const pt = d.cards[cid].find(p => p[1] === ep); row = { kind: 'card', sid: ep, abn: r[8], title: r[7], sub: (pt[0] && !/^サイドストーリー/.test(pt[0])) ? pt[0] : (pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）'), fut: tw && this.cardFut(r[0]) }; }
      } else if (s.stTab === 'self') {
        const cid = Object.keys(d.self).find(k => d.self[k] === ep), nm = cid && (((s.rateChars || []).find(c => c[0] === +cid) || [])[1] || this.charShort(+cid));
        if (cid && !nm) wait = true;
        if (nm) row = { kind: 'self', sid: ep, abn: '', title: nm + ' 的個人劇情', sub: '個人劇情' };
      } else if (s.stTab === 'talk') {
        // 直接從全部對話找：「隱藏未上線」開著時，列表（_stNav）裡沒有未上線的對話
        const t = d.talks.find(x => String(x[3] || x[4]) === ep || String(x[4]) === ep);
        if (t && this._stxTalkRow) row = this._stxTalkRow(t);
        wait = (!this._c2d && !this._stC2dF) || (tw && !s.evInfo && !s.evInfoErr);   // 等角色對照與活動日期，名字和「未上線」才對
      } else row = (this._stNav || []).find(r => String(r.sid) === ep) || null;
      if (wait) return;
      this._stxRk = key;
      if (!row) { setTimeout(() => this.setState({ stEp: '', stL: -1 }), 0); return; }   // 舊連結、資料改版：回目錄就好
      setTimeout(() => this.stOpenRow(row, L, this._stNav || null), 0);
    },
    stxCopy(L) {
      const s = this.state, url = this._linkTo('story', L == null ? { stL: -1 } : { stL: L });
      try { navigator.clipboard.writeText(url).then(() => this._toast(L == null ? '已複製這一話的連結' : '已複製這一句的連結'), () => this._toast('無法複製，請手動複製網址')); } catch (e) { this._toast('無法複製，請手動複製網址'); }
      if (L != null && s.stL !== L) this.setState({ stL: L });
    },
    stxH() {
      return {
        onStxFs: e => { const v = e.currentTarget.dataset.v; lsSet(LS_FS, v); this.setState({ rdFs: v }); },
        onStxFut: () => { const v = !this.stxHideFut(); lsSet(LS_FUT, v ? '1' : '0'); this.setState({ stHideFut: v, dbN: 48 }); },
        onStxTk: e => { const id = +e.currentTarget.dataset.v, cur = String(this.state.stTk || '').split(',').map(Number).filter(Boolean), i = cur.indexOf(id);
          if (i >= 0) cur.splice(i, 1); else cur.push(id); this.setState({ stTk: cur.sort((a, b) => a - b).join(','), dbN: 48 }); },
        onStxTkClear: () => this.setState({ stTk: '', dbN: 48 }),
        onStxLO: () => this.setState(st => ({ stLO: this.stxNew(st) ? 'old' : 'new', dbN: 48 })),
        onStxCopy: () => this.stxCopy(null),
        onStxTr: () => { const t = this.stxTrOf(this.state, this.state.rd); if (!t || !t.map) return this.stxTr();
          lsSet(LS_TR, t.on ? '0' : '1'); this.setState({ stTr: Object.assign({}, t, { on: !t.on }) }); },
        onStxLine: e => { e.stopPropagation && e.stopPropagation(); this.stxCopy(+e.currentTarget.dataset.i); },
      };
    },
  };
}
