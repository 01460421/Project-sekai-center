/* ---------- 頁面模組：圖鑑類分頁（DB_PAGES：卡片、角色、服裝、兌換、家具、豆森對話、素材、漫畫、OST、Live、公告、劇情） ----------
   從 js/app.js 搬出來（做法見 app.js 的 PM／loadPm）：dbVals（各頁的列表與詳情視窗 dbPick*）、只有這幾頁用的小工具，
   以及 templates/db-page.html 的處理函式。載入後 Object.assign 到 App 實例上，方法裡的 this 就是 App。
   詳情視窗（dbPick*）的模板在 app.html，但只在圖鑑類分頁打開，模組還沒到之前 dbPickOpen 是空的、視窗不會出現。 */
/* 角色圖鑑搜尋：日服 gameCharacters 的讀音（台服 master 沒有 ruby 欄位），照角色編號 1–26 */
const CH_RUBY = '|ほしのいちか|てんまさき|もちづきほなみ|ひのもりしほ|はなさとみのり|きりたにはるか|ももいあいり|ひのもりしずく|あずさわこはね|しらいしあん|しののめあきと|あおやぎとうや|てんまつかさ|おおとりえむ|くさなぎねね|かみしろるい|よいさきかなで|あさひなまふゆ|しののめえな|あきやまみずき|はつねみく|かがみねりん|かがみねれん|めぐりねるか|めいこ|かいと'.split('|');
/* 團名與簡稱：打團名就列出全團 */
const UNIT_Q = { light_sound: ['Leo/need', 'LN', 'レオニ'], idol: ['MORE MORE JUMP!', 'MMJ', 'モモジャン'], street: ['Vivid BAD SQUAD', 'VBS', 'ビビバス'], theme_park: ['Wonderlands×Showtime', 'ワンダーランズ×ショウタイム', 'WxS', 'WS', 'ワンダショ'],
  school_refusal: ['25點，Nightcord見。', '25時、Nightcord見。', '25時、ナイトコードで。', 'N25', 'ニーゴ'], piapro: ['VIRTUAL SINGER', 'VS', '虛擬歌手', 'バーチャル・シンガー'] };
export function pgDbMembers() {
  return {
    /* 搜尋鍵：繁簡互通（zk）、去標點、片假名轉平假名 */
    chKey(t) { return this.zk(t).replace(/×/g, 'x').replace(/\u4f86/g, () => String.fromCharCode(0x6765)).replace(/[\/・、。，,!！.·'’\-]/g, '').replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)); },
    /* 台服模式：這一期活動是否未開放。event-info 只排到近幾期，沒有日期且期數比已開的最新一期大的也算；event-info 載不到時用「日服才有的期數」 */
    stFutEv(id) {
      if (this.SRV === 'jp') return false;
      const I = this.state.evInfo, now = Date.now(), m = Math.floor(now / 60000);
      if (!I) return !!(this._stJpEv && this._stJpEv.has(id));
      let C = this._stFE;
      if (!C || C.I !== I || C.m !== m) { C = this._stFE = { I, m, s: {}, last: 0 }; (I.ev || []).forEach(r => { C.s[r[0]] = r[5]; if (r[5] && r[5] <= now && r[0] > C.last) C.last = r[0]; }); }
      return C.s[id] ? C.s[id] > now : id > C.last;
    },
    /* 區域對話是否未開放：日服才有的、還沒到的愚人節，或解鎖條件是未開放活動的劇情（條件編號 1EEECC：EEE＋1＝活動期數） */
    stFutTalk(t) {
      if (this.SRV === 'jp') return false;
      const c = +t[5], af = /aprilfool(20\d\d)/.exec(t[4] || '');   // 愚人節的對話：劇本名是日服年份，台服隔年 4/1 才開
      return !!(af && Date.UTC(+af[1] + 1, 2, 31, 16) > Date.now()) || !!(this._stJpSid && this._stJpSid.has(String(t[3] || t[4]))) || (c >= 100000 && c < 200000 && this.stFutEv(Math.floor((c - 100000) / 100) + 1));
    },
    /* 英日介面的角色與團體介紹：用英文服／日服 master 的官方文字（台服 master 只有中文）。
       回傳 null 表示還在抓或不需要（繁中、簡中，或日服模式的日文本來就是日服 master）；抓到後 setState 重畫 */
    charLoc(lang) {
      const L = lang === 'en' || (lang === 'ja' && this.SRV !== 'jp') ? lang : '';
      if (!L) return null;
      const c = this._charLoc || (this._charLoc = {});
      if (L in c) return c[L];
      c[L] = null;
      const base = L === 'en' ? 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-en-diff/main' : this.JP_MASTER;
      /* 以前：沒逾時（GitHub raw 卡住就一直掛著）；回 404／5xx 當成空陣列存起來，這次開站就再也不會有英日文介紹；
         失敗後馬上 delete，下一次重畫（計時器、任何 setState）又抓一次，斷線時等於每次重畫都打一次。
         現在：15 秒逾時、非 2xx 或格式不對算失敗、失敗後隔 60 秒才准再試（這段期間照舊顯示台服文字）。
         404 例外：那個檔在來源就是沒有，照舊當空的，不要拖累另一個抓得到的檔、也不必每分鐘重打。 */
      const j = f => this.fetchT(base + '/' + f + '.json', {}, 15000).then(r => { if (r.status === 404) return []; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(a => { if (!Array.isArray(a)) throw new Error('bad shape'); return a; });
      Promise.all([j('characterProfiles'), j('unitProfiles')]).then(([pf, up]) => {
        const prof = {}, unit = {};
        pf.forEach(x => { if (x) prof[x.characterId] = x; });
        up.forEach(u => { if (u) unit[u.unit] = u.profileSentence || ''; });
        c[L] = { prof, unit }; this.setState({ charLocV: Date.now() });
      }).catch(() => { setTimeout(() => { delete c[L]; }, 60000); });
      return null;
    },
    /* 生日「8月11日」照介面語言排：英文 Aug 11、日文 8月11日 */
    bdayFmt(v, lang) {
      const m = /(\d+)月(\d+)日/.exec(v || '');
      if (!m || !/^(en|ja)$/.test(lang)) return v;
      try { return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2000, +m[1] - 1, +m[2])); } catch (e) { return v; }
    },
    /* ===== 卡片列表的分段渲染（1,300 張以上全部展開時） =====
       以前「再顯示」一路按到底（或捲到底自動載入）就是 1,300 個卡片節點，之後每一次重畫（點「已持有」、捲動時頁首變化、計時器）
       都要重建全部：實測（tests 外的量測，見 PR 說明）展開那一下主執行緒 11 秒、點一下「已持有」到畫面更新 3.4 秒、捲到底 220 秒。
       現在超過 144 張就只畫「畫面上下各一個螢幕高」範圍內的那幾排，其餘用格線容器的 padding 撐住原本的高度，
       捲動條長度、位置、返回鍵還原的捲動位置都跟全部畫出來一樣。捲動超過半個緩衝區才換一段（setState 一次）。
       代價：還沒捲到的卡不在 DOM 裡，瀏覽器的「頁內搜尋」找不到 —— 用上方搜尋框（卡名、角色、技能都搜得到）。 */
    cdWin(n) {
      const g = typeof document !== 'undefined' && document.getElementById('cdGrid'), all = { a: 0, b: n, padT: 0, padB: 0 };
      if (n <= 144 || !g) { this._cdW = null; return all; }
      let cols = 1, rowH = this._cdRowH || 0;
      try {
        cols = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length);
        const t = g.querySelector('.cv-card'), gap = parseFloat(getComputedStyle(g).rowGap) || 0;
        if (t && t.offsetHeight) rowH = this._cdRowH = t.offsetHeight + gap;
      } catch (e) {}
      if (!rowH) return all;
      const rows = Math.ceil(n / cols), top = g.getBoundingClientRect().top, vh = innerHeight || 800;
      const buf = Math.max(3, Math.ceil(vh / rowH));
      const r0 = Math.max(0, Math.floor(-top / rowH)), r1 = Math.min(rows, Math.ceil((vh - top) / rowH));
      const a = Math.max(0, Math.min(r0, rows) - buf), b = Math.min(rows, Math.max(r1, 0) + buf);
      this._cdW = { a, b, rows, cols, rowH, buf, n };
      this._cdScrollOn();
      return { a: a * cols, b: Math.min(n, b * cols), padT: Math.round(a * rowH), padB: Math.max(0, Math.round((rows - b) * rowH)) };
    },
    /* 捲動、改視窗大小時看要不要換一段：目前畫的範圍離畫面邊緣剩不到半個緩衝區才重畫 */
    _cdScrollOn() {
      if (this._cdOn) return;
      this._cdOn = true;
      let q = 0;
      const chk = () => {
        q = 0;
        const W = this._cdW, g = document.getElementById('cdGrid');
        if (!W || !g || this.state.page !== 'cards') return;
        const top = g.getBoundingClientRect().top, vh = innerHeight || 800;
        const r0 = Math.floor(-top / W.rowH), r1 = Math.ceil((vh - top) / W.rowH), half = Math.max(1, Math.floor(W.buf / 2));
        const cols = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length);
        if (cols !== W.cols || (W.a > 0 && r0 - W.a < half) || (W.b < W.rows && W.b - r1 < half)) this.setState({ cdWinV: (this.state.cdWinV || 0) + 1 });
      };
      const on = () => { if (!q) q = requestAnimationFrame(chk); };
      addEventListener('scroll', on, { passive: true });
      addEventListener('resize', on);
    },
    dbVals(s) {
      const p = s.page;
      if (!this.DB_PAGES.includes(p)) return {};
      const q = this.zq(s.dbq);
      const hit = (...f) => !q || this.zk(f.join(' ')).includes(q);
      const chip = (on, c) => ({ on: !!on, bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? (c === 'var(--accent-deep)' ? 'var(--on-accent)' : '#fff') : 'var(--text-2)',   // accent-deep 在深色模式是亮青色：白字只有 2.2:1，改用 on-accent（深色模式是深藍）
      bd: on ? (c || 'var(--cta)') : 'var(--border)' });   // on 給 aria-pressed，選中狀態不只靠底色
      const bk = this.DB_KEY[p], busy = s.dbLoad === bk || (!s[bk] && !s.dbErr && !!(this._dbP || {})[bk]);   // dbLoad 只記最後開始載的那一份（劇情頁會同時載卡片資料），自己的還在抓也算
      const PH = { cards: '搜尋卡名、角色、技能名…', story: '搜尋劇情標題、活動、角色…', chars: '搜尋角色或團名…', fixtures: '搜尋家具名、標籤、說明…', costumes: '搜尋服裝名、設計者、卡名…', exchanges: '搜尋兌換所或獎勵…', mstalk: '搜尋角色、家具名、條件…', materials: '搜尋素材名、說明…', comics: '搜尋漫畫標題（只比對標題文字）…', ost: '搜尋曲名…', lives: '搜尋名稱、曲名、角色…', news: '搜尋公告標題…' };
      const out = { dbShowSearch: true, dbq: s.dbq, dbPlaceholder: PH[p] || '搜尋…', dbBusy: busy, dbHasErr: !!s.dbErr, dbErrMsg: s.dbErr, dbMore: false, dbMoreLabel: '', dbEmpty: false, dbCount: busy ? '載入中…' : '' };
      let view = null;
      const page = (all, per, own) => {
        // own：劇情各頁籤用自己的每頁筆數（30／40／60），「再顯示」照樣每次多 48；其他頁維持 dbN（預設 48）
        const n = Math.min(all.length, own ? (per || 48) + Math.max(0, (s.dbN || 48) - 48) : (s.dbN || per || 48));
        // 計數全站同一種寫法：「共 1,272 張・顯示 1–48」（單位照內容；以前各頁項／張／筆／個混用，斜線全半形不一）
        const N = this.n(all.length), k = this.n(Math.min(48, all.length - n)), cur = this.n(n);
        const tot = p === 'cards' ? '共 ' + N + ' 張' : p === 'costumes' ? '共 ' + N + ' 件' : '共 ' + N + ' 項';
        out.dbCount = all.length ? [tot, n < all.length ? '顯示 1–' + cur : ''].filter(Boolean).join(' · ') : (busy ? '載入中…' : s.dbErr ? '' : tot);   // 載入失敗時不寫數量；0 筆的說明在下方空白狀態
        // 按鈕跟頂端計數用同一組數字：寫「再顯示幾張（目前 n / 總數）」，不再寫成已經顯示了下一批的數字
        out.dbMore = n < all.length; out.dbMoreLabel = p === 'cards' ? '再顯示 ' + k + ' 張（目前 ' + cur + ' / ' + N + '）' : p === 'costumes' ? '再顯示 ' + k + ' 件（目前 ' + cur + ' / ' + N + '）' : '再顯示 ' + k + ' 項（目前 ' + cur + ' / ' + N + '）';
        out.dbEmpty = !busy && !s.dbErr && all.length === 0;
        return all.slice(0, n);
      };
      const pick = kind => (s.dbPick && s.dbPick.kind === kind) ? s.dbPick.id : null;

      if (p === 'cards') {
        /* 台服模式也列日服先行的卡（台服卡表還沒有的；素材查不到圖的不列），標「日服先行」。只加在圖鑑這裡，收集率、組隊等仍只算台服的卡 */
        let cards = s.rateCards || [];
        if (this.SRV !== 'jp') {
          if (!(s.jpCards || []).length && !s.jpLoad && !s.jpErr && cards.length) setTimeout(() => this.loadCardsJP(), 0);
          if ((s.jpCards || []).length && cards.length) {
            const C = this._cdJpC;
            if (C && C.a === cards && C.b === s.jpCards) cards = C.r;
            else { const tw = new Set(cards.map(c => c[0])), add = s.jpCards.filter(c => c[9] !== 0 && !tw.has(c[0])); this._cdJp = new Set(add.map(c => c[0])); this._cdJpC = { a: s.rateCards, b: s.jpCards, r: cards = cards.concat(add) }; }
          }
        }
        const jpOnly = id => !!(this._cdJp && this.SRV !== 'jp' && this._cdJp.has(id));
        const X = s.cardX, chars = (s.rateChars || []).map(c => [c[0], this.charName(c[0]), c[2]]);   // 日服模式的人名照設定（日文原名／台服譯名）
        const ATTR = [['cool', '帥氣', this.txt('#4d8ef5')], ['happy', '快樂', this.txt('#ffaa1c')], ['mysterious', '神秘', this.txt('#9d62d8')], ['cute', '可愛', this.txt('#ff6ba0')], ['pure', '純真', this.txt('#7fcf3f')]];   // 順序照 cards-index 的 ATTRS；文字安全色
        const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
        const charOf = id => chars.find(c => c[0] === id) || [id, '#' + id, 5];
        let all = cards.filter(r => r[8]);
        if (s.cdUnit) all = all.filter(r => this.UNIT_OF[charOf(r[1])[2]] === s.cdUnit);
        if (s.cdChar) all = all.filter(r => r[1] === s.cdChar);
        if (s.cdAttr >= 0) all = all.filter(r => r[3] === s.cdAttr);
        if (s.cdRar) all = all.filter(r => r[2] === s.cdRar);
        if (s.cdSup >= 0) all = all.filter(r => r[4] === s.cdSup);
        const rel = id => (X && X.extra[id] ? X.extra[id][1] : 0), relS = id => rel(id) || (jpOnly(id) ? 4e9 + id : 0);   // 日服先行的卡沒有台服釋出日：年份篩選不算它，排序（勾了才列）排在最新
        const yrOf = id => rel(id) ? new Date(rel(id) * 1000).getFullYear() : 0;
        // 查詢語法：認得出的字當篩選，剩下的才是卡名關鍵字
        const pq = this.parseCardQuery(s.dbq || '');
        if (pq.unit) all = all.filter(r => this.UNIT_OF[charOf(r[1])[2]] === pq.unit || (r[5] >= 0 && this.UNIT_OF[r[5]] === pq.unit));
        if (pq.chars.length) all = all.filter(r => pq.chars.includes(r[1]));
        if (pq.attr != null) all = all.filter(r => r[3] === pq.attr);
        if (pq.rar) all = all.filter(r => r[2] === pq.rar);
        if (pq.sup) all = all.filter(r => pq.sup.includes(r[4]));
        if (pq.year) all = all.filter(r => yrOf(r[0]) === pq.year);
        const q2 = this.zk(pq.rest.join(' '));
        if (q2) all = all.filter(r => [r[7], charOf(r[1])[1], (X && X.extra[r[0]] ? X.extra[r[0]][9] : '')].some(v => this.zk(v).includes(q2)));
        // 技能類型（分類同卡片技能庫的 CL_CAT）、上線年份
        if (s.cdSk) all = all.filter(r => { const e = X && X.extra[r[0]]; return e && (this.CL_CAT[e[0]] === s.cdSk || this.CL_CAT[e[10]] === s.cdSk); });
        if (s.cdYr) all = all.filter(r => yrOf(r[0]) === s.cdYr);
        // 台服模式的日服先行卡預設不列（以前直接混進來、還排在最新），勾「含日服先行」才列
        const nJp = all.filter(r => jpOnly(r[0])).length;
        if (!s.cdJp) all = all.filter(r => !jpOnly(r[0]));
        // 預設只看已上線：台服卡表會先放好幾十張預定卡，「最新優先」第一排就全是還沒出的卡
        const nFut = all.filter(r => this.cardFut(r[0])).length;
        if (!s.cdFut) all = all.filter(r => !this.cardFut(r[0]));
        const ac = 'var(--accent-deep)';
        out.cdFutChips = [[0, '只看已上線'], [1, '含未上線（' + nFut + '）']].map(([v, n]) => Object.assign({ k: 'cdFut', v, n }, chip((s.cdFut || 0) === v, ac)))
          .concat(nJp || s.cdJp ? [Object.assign({ k: 'cdJp', v: s.cdJp ? 0 : 1, n: '含日服先行（' + nJp + '）' }, chip(!!s.cdJp, ac))] : []);
        const yrs = {}; cards.forEach(r => { const y = yrOf(r[0]); if (y && (s.cdFut || !this.cardFut(r[0]))) yrs[y] = 1; });
        out.cdYrChips = [0].concat(Object.keys(yrs).map(Number).reverse()).map(v => Object.assign({ v, n: v ? String(v) : '全部' }, chip((s.cdYr || 0) === v, ac)));
        out.cdSkChips = [''].concat(Object.keys(this.CL_GROUP)).map(v => Object.assign({ v, n: v ? this.CL_GROUP[v][0] : '全部' }, chip((s.cdSk || '') === v, ac)));
        out.cdQueryHint = pq.tags.length ? '已依關鍵字套用：' + pq.tags.join(' · ') + (q2 ? '，並搜尋「' + q2 + '」' : '') : '';
        /* 綜合力：滿等的表演＋技巧＋體力，★3／★4 再加特訓加成（卡片詳情的「滿等綜合力（特訓後）」同一個數字）。詳細資料還沒載到時是 0，排在後面 */
        const pow = id => { const e = X && X.extra[id]; return e ? e[2] + e[3] + e[4] + e[5] + e[6] + e[7] : 0; };
        const byPow = s.cdSort === 'pow' || s.cdSort === 'powA', bySk = s.cdSort === 'sk' || s.cdSort === 'skA';
        const sk = id => { const e = X && X.extra[id]; return e ? Math.max(this.skillMax(X.skills[e[0]]), e[10] ? this.skillMax(X.skills[e[10]]) : 0) : 0; };   // Bloom Fes 算特訓後的技能
        /* 排序結果記起來：篩選條件與資料沒變就沿用（綜合力、技能排序每次比較都要重算，1,300 張排一次要幾十毫秒；
           以前點一下「已持有」、捲動造成的重畫都會整份重排）。key 是篩選用到的值，資料用陣列本身（換資料就是新陣列） */
        const sk0 = [cards, X, s.cdUnit, s.cdChar, s.cdAttr, s.cdRar, s.cdSup, s.dbq, s.cdSort, s.cdFut, s.cdSk, s.cdYr, s.cdJp, all.length, this.SRV], SM = this._cdSort;
        if (SM && SM.k.every((v, i) => v === sk0[i])) all = SM.all; else all = (this._cdSort = { k: sk0, all: all.slice().sort((a, b) => s.cdSort === 'old' ? ((relS(a[0]) - relS(b[0])) || (a[0] - b[0])) : s.cdSort === 'id' ? (a[0] - b[0])
          : s.cdSort === 'pow' ? ((pow(b[0]) - pow(a[0])) || (b[0] - a[0])) : s.cdSort === 'powA' ? (((pow(a[0]) || 1e9) - (pow(b[0]) || 1e9)) || (a[0] - b[0]))
          : s.cdSort === 'sk' ? ((sk(b[0]) - sk(a[0])) || (pow(b[0]) - pow(a[0])) || (b[0] - a[0])) : s.cdSort === 'skA' ? (((sk(a[0]) || 1e9) - (sk(b[0]) || 1e9)) || (a[0] - b[0]))
          : ((relS(b[0]) - relS(a[0])) || (b[0] - a[0]))) }).all;
        out.cdUnitChips = [{ v: '', n: '全部', t: '' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n, t: this.UNITS[u].full || this.UNITS[u].n }))).map(c => Object.assign(c, chip(s.cdUnit === c.v, c.v ? this.UNITS[c.v].c : '')));
        out.cdCharChips = chars.filter(c => !s.cdUnit || this.UNIT_OF[c[2]] === s.cdUnit).map(c => Object.assign({ v: c[0], n: this.chS(c[0]) || c[1], full: this.chTip(c[0]) }, chip(s.cdChar === c[0], this.CHARA_COLOR[c[0]])));
        // 屬性膠囊：圖示＋文字（新手看不出綠芽、紫月各是哪個屬性）
      out.cdAttrChips = [{ v: -1, n: '全部', lbl: '全部' }].concat(ATTR.map((a, i) => ({ v: i, n: a[1], lbl: a[1], ic: this.attrIc(i) }))).map(c => Object.assign(c, chip(s.cdAttr === c.v, c.v >= 0 ? ATTR[c.v][2] : '')));
        out.cdRarChips = [{ v: 0, n: '全部' }].concat(this.RARITY.map(r => ({ v: r[0], n: r[1] }))).map(c => Object.assign(c, chip(s.cdRar === c.v)));
        out.cdSupChips = [{ v: -1, n: '全部' }].concat(this.SUPPLYN.map((n, i) => ({ v: i, n }))).map(c => Object.assign(c, chip(s.cdSup === c.v, 'var(--accent-deep)')));
        out.cdSortChips = [['new', '最新優先'], ['old', '最舊優先'], ['id', '依編號'], ['pow', '綜合力高→低'], ['powA', '綜合力低→高'], ['sk', '技能效果高→低'], ['skA', '技能效果低→高']].map(x => Object.assign({ v: x[0], n: x[1] }, chip((s.cdSort || 'new') === x[0], 'var(--accent-deep)')));
        this._dbNav = { kind: 'card', ids: all.map(r => r[0]) };
        // srcset：縮圖只有 128px，2x 以上螢幕改用中尺寸卡面
      if (!this._own) this.ownLoad();   // 「已持有」跟收集率、存石規劃同一份（sekai-cards-own）
      const own = this.ownSet();
      // 分段渲染：展開超過 144 張後只畫畫面附近幾排，上下用 padding 撐出原本的高度（cdWin），捲動時換一段
      const shown = page(all, 48), win = this.cdWin(shown.length);
      out.cdPadT = win.padT + 'px'; out.cdPadB = win.padB + 'px';
      out.cdRows = shown.slice(win.a, win.b).map(r => ({ id: r[0], own: own.has(r[0]), ownLbl: (own.has(r[0]) ? '取消已持有：' : '標為已持有：') + this.zh(r[7]), name: this.zh(r[7]), fut: jpOnly(r[0]) ? '日服先行' : this.cardFut(r[0]) ? '台服未上線' : '', img: this.cardImg(r[8], r[2]), srcset: this.cardImg(r[8], r[2]) + ' 1x, ' + this.cardMid(r[8], r[2] === 3 || r[2] === 4) + ' 2x', sub: charOf(r[1])[1] + (byPow && pow(r[0]) ? ' · ' + this.n(pow(r[0])) : '') + (bySk && sk(r[0]) ? ' · 技能最高 ' + sk(r[0]) + '%' : ''), rar: RAR[r[2]] || '', attr: ATTR[r[3]] ? ATTR[r[3]][1] : '', attrIc: this.attrIc(r[3]), attrBg: ATTR[r[3]] ? ATTR[r[3]][2] : '#888', attrFg: this.fgOn(ATTR[r[3]] ? ATTR[r[3]][2] : '#888'), color: this.CHARA_COLOR[r[1]] || '#888' }));
        if (!s.cdFut && nFut && out.dbCount && all.length) out.dbCount += '（另有 ' + nFut + ' 張台服未上線）';
        const r = pick('card') != null ? cards.find(x => x[0] === pick('card')) : null;
        if (r) {
          const ex = (X && X.extra[r[0]]) || null, ch = charOf(r[1]);
        if (!s.cardParams) this.loadCardParams();   // 等級滑桿的資料：從網址直接開詳情、或用上一張／下一張切過來時也要載（以前只有點卡片才載）
          const tot = ex ? ex[2] + ex[3] + ex[4] : 0, bonus = ex ? ex[5] + ex[6] + ex[7] : 0;
          const skill = ex && X.skills[ex[0]] ? X.skills[ex[0]] : null;
          const su = r[5] >= 0 ? this.UNITS[this.UNIT_OF[r[5]]] : null;
          // 相關：同角色且與釋出日相近（±3 天）的卡池、卡片劇情、角色圖鑑
          const relMs = ex && ex[1] ? ex[1] * 1000 : 0, cs = this.charShort(r[1]);
          const relG = (s.gachas || []).filter(g => { const a = this.pd(g.s); return relMs && a && cs && String(g.ch || '').includes(cs) && Math.abs(a.getTime() - relMs) <= 3 * 864e5; }).slice(0, 2);
          // 這張卡出現在哪期活動（活動卡清單）、附帶哪套服裝（服裝圖鑑）：資料載到了才列
          const EI = s.evInfo && s.evInfo.ev ? s.evInfo.ev.filter(e => (e[13] || []).some(c => (Array.isArray(c) ? c[0] : c) === r[0])).slice(0, 2) : [];
          const COS = s.costumes ? s.costumes.rows.filter(c => c[9].includes(r[0])).slice(0, 3) : [];
          const related = relG.map(g => ({ n: '卡池：' + this.zh(g.n), p: 'gacha', patch: { gq: g.n, gp: 1, gt: '' } }))
            .concat(EI.map(e => ({ n: '活動：' + e[1], p: 'evinfo', patch: { eiId: e[0] } })))
            .concat(COS.map(c => ({ n: '服裝：' + c[1], p: 'costumes', patch: { dbPick: { kind: 'cos', id: c[0] } } })))
            .concat([{ n: '卡片劇情', p: 'story', patch: { stTab: 'card', stChar: r[1], dbq: r[7] } }, { n: '角色：' + ch[1], p: 'chars', patch: { dbPick: { kind: 'char', id: r[1] } } }]);
          // 主圖用卡面原圖（1024×576）而不是 128px 縮圖放大；原圖載不到才退回縮圖（data-alt）。★3／★4 可切特訓後（cdTrained）
          const canT = r[2] === 3 || r[2] === 4, tOn = canT && !!s.cdTrained;
          // 主圖預設中尺寸（約 30–170 KB）；原圖 2520×1440 動輒 1 MB，放在「看原圖」
        view = { related, title: this.zh(r[7]), sub: [ch[1], r[2] === 9 ? '' : RAR[r[2]], '卡片 ID ' + r[0]].filter(Boolean).join(' · '), img: this.cardMid(r[8], tOn), imgFull: this.ASSET + '/character/member/' + r[8] + '/card_' + (tOn ? 'after_training' : 'normal') + '.webp', imgAlt: this.cardImg(r[8], r[2]), imgRatio: '16/9', imgFit: 'cover', wide: true,
            imgTabs: canT ? [[0, '特訓前'], [1, '特訓後']].map(([v, n]) => ({ v, n, on: (tOn ? 1 : 0) === v })) : [],
            chips: (r[2] === 9 ? [{ n: '生日卡', t: '生日卡', ic: 'img/ui/rar-bday.svg', bg: 'var(--card-2)', fg: 'var(--text)', bd: 'var(--border)' }] : []).concat([{ n: ATTR[r[3]] ? ATTR[r[3]][1] : '', t: ATTR[r[3]] ? ATTR[r[3]][1] + '屬性' : '', ic: this.attrIc(r[3]), bg: 'var(--card-2)', fg: 'var(--text)', bd: 'var(--border)' }, { n: r[4] || r[6] ? this.SUPPLYN[r[4]] || '' : '', bg: 'var(--accent-deep)' }, { n: r[6] ? '卡池可得' : '非卡池（活動報酬等）', bg: 'var(--text-3)' }].concat(su ? [{ n: '支援團 ' + su.n, bg: su.c }] : []).concat(r[10] === 1 ? [{ n: '取得即特訓後', bg: '#c2185b' }] : []).filter(x => x.n || x.ic)),
            // 三維與綜合力只放在下面的等級滑桿（預設滿等）；滑桿資料載不到時才在表格裡列
            rows: ex ? [['釋出日', ex[1] ? this.dbDate(ex[1] * 1000) + (ex[1] * 1000 > Date.now() ? '（台服尚未上線）' : '') : ''],
              ...(s.cardParams && s.cardParams[r[0]] ? [] : [['滿等綜合力', this.n(tot) + (bonus ? '（特訓後 ' + this.n(tot + bonus) + '）' : '')],
              ['表演／技巧／體力', this.n(ex[2]) + ' / ' + this.n(ex[3]) + ' / ' + this.n(ex[4]) + (bonus ? '（特訓 +' + ex[5] + ' / +' + ex[6] + ' / +' + ex[7] + '）' : '')]]),
              ['技能', ex[9] || ''], ['效果 Lv1–4', skill ? this.lvMerge([1, 2, 3, 4].map(l => this.skillText(skill, l, ch[1]))) : ''],
              ...(ex[10] && X.skills[ex[10]] ? [['特訓後技能', ex[11] || ''], ['效果 Lv1–4', this.lvMerge([1, 2, 3, 4].map(l => this.skillText(X.skills[ex[10]], l, ch[1])))]] : []),
              ['招募台詞', ex[8] && ex[8] !== '-' ? ex[8] : '']].filter(x => x[1]).map(x => ({ l: x[0], v: x[1] })) : [],
            text: X ? '' : '詳細資料載入中…', colors: [], goTo: 'art', goLabel: '前往卡面下載（原圖／立繪）',
            // 特訓前後的縮圖（★3／★4 才有特訓後）
            list: (r[2] === 3 || r[2] === 4) ? [{ name: '特訓前', sub: '特訓前', img: this.ASSET + '/thumbnail/chara/' + r[8] + '_normal.webp', hasImg: true }, { name: '特訓後', sub: '特訓後', img: this.ASSET + '/thumbnail/chara/' + r[8] + '_after_training.webp', hasImg: true }] : [],
            listTitle: (r[2] === 3 || r[2] === 4) ? '特訓前後' : '', listGrid: true,
            // 等級滑桿：任一等級的三項數值與綜合力（特訓加成另計）
            lv: (() => {
              const P = s.cardParams && s.cardParams[r[0]]; if (!P) return null;
              const L = P.map(x => this.cardParamList(x)), n = Math.max(...L.map(a => a.length)); if (!n) return null;
              const lv = Math.min(n, Math.max(1, s.cardLv || n)), v = L.map(a => a[Math.min(lv, a.length) - 1] || 0), sum = v[0] + v[1] + v[2];
              return { max: n, cur: lv, label: 'Lv ' + lv + ' / ' + n, perf: this.n(v[0]), tech: this.n(v[1]), stam: this.n(v[2]), total: this.n(sum),
                trained: bonus ? '特訓後綜合力 ' + this.n(sum + bonus) + '（三項各 +' + this.n(ex[5]) + '）' : '' };
            })() };
        }
      }

      if (p === 'story') {
        const d = s.stories, rd = s.rd;
        Object.assign(out, { stEpBox: !['unit', 'find', 'line', 'bday'].includes(s.stTab), stEventRows: [], stUnitGroups: [], stEpRows: [], stCardRows: [], stTalkRows: [], stSelfRows: [], stCharChips: [], stAreaChips: [], stHasBack: false, stBackLabel: '', stOutline: '', rdLines: [], rdTitle: '', rdSub: '', rdKind: '', rdBusy: false, rdErr: '', rdHasErr: false, rdCount: '' });
        const TABS = [['event', '活動劇情'], ['unit', '主線劇情'], ['card', '卡片劇情'], ['talk', '區域對話'], ['self', '個人劇情'], ['special', '特別劇情'], ['find', '台詞搜尋'], ['line', '活動時間線'], ['bday', '角色生日']];
        out.stTabs = TABS.map(t => Object.assign({ v: t[0], n: t[1] }, chip(s.stTab === t[0])));
        // 個人劇情也留著搜尋框（篩角色名），切分頁時版面不會跳
        out.rdOpen = !!rd; out.rdClosed = !rd; out.dbShowSearch = !rd;
        const readSet = this.stReadSet();
        this._stNav = null;   // 閱讀器的上一話／下一話：目前列表的完整清單
        ['event', 'unit', 'card', 'talk', 'self', 'special', 'find', 'line', 'bday'].forEach(k => { out['stIs' + k[0].toUpperCase() + k.slice(1)] = !rd && s.stTab === k; });
        const ck = id => this.stxCk ? this.stxCk(id) : (this.charShort(id) || '');   // 角色的短名、全名、羅馬拼音（列表搜尋「雫／日野森雫／Shizuku」都中）
        const FUT = '未上線・日文原文', tw = this.SRV !== 'jp';
        if (rd) {
          out.rdTitle = rd.title; out.rdSub = rd.sub; out.rdKind = this.ST_KIND[rd.kind] || '';
          out.rdBusy = !rd.lines && !rd.err; out.rdErr = rd.err; out.rdHasErr = !!rd.err;
          out.rdLines = ((this.stxTrLines && this.stxTrLines(s, rd)) || rd.lines || []).map((l, i) => ({ i, isTalk: l.t === 'talk', isBg: l.t === 'bg', isTelop: l.t === 'telop', name: l.name || '', body: l.body || '', color: this.txt(l.color || '#8b93ac'), dot: l.color || '#8b93ac',   // 名字用加深（深色主題加亮）的角色色到 4.5:1，原色只當左邊的圓點 img: l.img || '', text: l.text || '',
            segs: l.t === 'talk' ? [{ tx: l.body || '' }] : [], hasVoice: !!l.voice, on: s.rdVoice === i, vbg: s.rdVoice === i ? 'var(--cta)' : 'var(--card-2)', vfg: s.rdVoice === i ? '#fff' : 'var(--text-2)', icon: s.rdVoice === i ? '❚❚' : '▶︎' }));
          out.rdCount = rd.lines ? rd.lines.filter(l => l.t === 'talk').length + ' 句對話' : '';
          out.dbCount = ''; out.dbMore = false; out.dbEmpty = false;
          // 台服沒有文本時退到日服原文：講清楚，不要頁首寫台服、內文卻是日文
          out.rdJpNote = rd.fut && tw ? '' : rd.lines && rd.jp ? '台服文本暫缺，顯示日文原文' : '';
          out.rdFut = !!(rd.fut && tw);
          out.rdLines.forEach(l => { l.hl = rd.focus === l.i ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'transparent'; });
          const nav = rd.nav, ni = nav ? nav.i : -1;
          out.rdHasPrev = ni > 0; out.rdHasNext = !!nav && ni >= 0 && ni < nav.rows.length - 1;
          out.rdPrevLabel = out.rdHasPrev ? '← 上一話：' + (nav.rows[ni - 1].label || '') : '';
          out.rdNextLabel = out.rdHasNext ? '下一話 →：' + (nav.rows[ni + 1].label || '') : '';
          out.rdHasNav = out.rdHasPrev || out.rdHasNext;
        } else if (d) {
          const chars = s.rateChars || [];
          if (s.stTab === 'event') {
            if (!s.stEvent) {
              // 期數與開始日期（event-info 的第 6 欄）；讀過的話數；加成角色（第 13 欄）也能搜
              // 團體篩選（stEU：箱活的團或 mix＝混活）與排序（stEO=old 由舊到新）；團體來自 event-info 的第 4 欄（空字串＝混活）
              const evStart = {}, evCh = {}, evU = {}, eu = s.stEU || ''; ((s.evInfo && s.evInfo.ev) || []).forEach(r => { evStart[r[0]] = r[5]; evU[r[0]] = r[3] || 'mix'; evCh[r[0]] = (r[12] || []).map(c => ck(c[0])).join(' '); });
              const all0 = d.events.filter(e => (!eu || (evU[e[0]] || 'mix') === eu) && hit(e[1], e[3], evCh[e[0]] || '')).sort((a, b) => (s.stEO === 'old' ? 1 : -1) * (a[0] - b[0]));
              out.stEvTop = true; out.stEvChips = [Object.assign({ v: '', n: '全部' }, chip(!eu))].concat(['ln', 'mmj', 'vbs', 'wxs', 'n25'].map(k => Object.assign({ v: k, n: this.UNITS[k].n }, chip(eu === k, this.UNITS[k].c))), [Object.assign({ v: 'mix', n: '混活' }, chip(eu === 'mix', '#7a86a8'))]);
              out.stEvOrdV = s.stEO === 'old' ? '' : 'old'; out.stEvOrd = s.stEO === 'old' ? '改成由新到舊' : '改成由舊到新';
              /* 台服還沒開的期數是劇透：「隱藏未上線」開著（預設）就不列，關掉才列出並標示。活動資料還沒到時先不列，免得未開放的先閃出來 */
              const wait = tw && !s.evInfo && !s.evInfoErr, hf = tw && (!this.stxHideFut || this.stxHideFut()), nFut = all0.filter(e => this.stFutEv(e[0])).length;
              const all = wait ? [] : hf ? all0.filter(e => !this.stFutEv(e[0])) : all0;
              const evRow = e => { const rn = e[4].filter(ep => readSet.has(ep[2])).length;
                // 開始日在未來的日期是預測：標「台服預計」；點進去讀到的是日文原文
              const U = this.UNITS[evU[e[0]]];
              return { id: e[0], ub: evU[e[0]] ? (U ? U.n + ' 箱活' : '混活') : '', uc: U ? U.c : '#7a86a8', fut: this.stFutEv(e[0]) ? FUT : '', name: this.zh(e[1]) || ('活動 #' + e[0]), outline: e[3], n: [e[4].length + ' 話', rn ? '已讀 ' + rn + ' / ' + e[4].length : ''].filter(Boolean).join(' · '), meta: ['第 ' + e[0] + ' 期', !evStart[e[0]] ? '' : evStart[e[0]] > Date.now() ? '台服預計 ' + this.dbDate(evStart[e[0]]) : this.dbDate(evStart[e[0]])].filter(Boolean).join(' · '), img: this.ASSET + '/event/' + e[2].replace(/_story$/, '') + '/logo/logo.webp' }; };
              out.stEventRows = page(all, 30, true).map(evRow);
              out.stFutN = nFut;
              if (wait) { out.dbEmpty = false; out.dbCount = '載入中…'; }
              else if (!all.length && nFut) { out.dbEmpty = false; out.dbCount = this.fmt('另有 {0} 期未上線（已隱藏）', nFut); }
              out.stHasBack = false;
            } else {
              const e = d.events.find(x => x[0] === s.stEvent);
              out.stHasBack = true; out.stBackLabel = e ? e[1] : '';
              out.stOutline = e ? e[3] : '';
              const fu = this.stFutEv(s.stEvent) ? FUT : ''; out.stBackFut = fu; out.dbShowSearch = false;   // 這一頁只有幾話，標題搜尋框收掉
              out.stOlOpen = !!s.stOlOpen; out.stOlCls = s.stOlOpen ? 'on' : ''; out.stOlBtn = (out.stOutline || '').length > 48 ? (s.stOlOpen ? '收起' : '展開') : '';
              out.stEpRows = e ? e[4].map(ep => ({ label: '第 ' + ep[0] + ' 話', title: ep[1], kind: 'event', sid: ep[2], abn: e[2], sub: e[1] + ' 第 ' + ep[0] + ' 話', fut: fu })) : [];
              this._stNav = out.stEpRows; out.stEpAll = out.stEpRows;
              out.dbCount = e ? '共 ' + e[4].length + ' 話' : ''; out.dbMore = false; out.dbEmpty = !e;
            }
          }
          if (s.stTab === 'unit') {
            const rows = [];
            d.units.forEach(u => { const key = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' }[u[0]] || 'vs';
              u[1].forEach(c => c[3].forEach(ep => rows.push({ uk: key, unit: this.UNITS[key].n, color: this.UNITS[key].c, label: ep[0], title: ep[1], kind: 'unit', sid: ep[2], abn: c[1], sub: this.UNITS[key].n + ' ' + ep[0] }))); });
            const all = rows.filter(r => hit(r.title, r.unit, r.label));
            this._stNav = all; out.stEpAll = all;   // 台詞搜尋與上一話／下一話用完整清單，不用分頁後的
            /* 依團體分組（團徽＋團名，可摺疊）：以前是一串「第1章 …」不知道哪幾章是哪一團。預設收合，點開自己喜歡的團；有搜尋字時有結果的團自動展開 */
            const op = s.stUnitOpen || {};
            out.stUnitGroups = this.UNIT_OF.map(k => {
              const U = this.UNITS[k] || {}, rs = all.filter(r => r.uk === k), rn = rs.filter(r => readSet.has(r.sid)).length, open = q ? rs.length > 0 : !!op[k];
              rs.forEach(r => { r.read = readSet.has(r.sid) ? '✓' : ''; r.readLbl = r.read ? '已讀' : ''; });
              return { k, name: U.full || U.n || k, color: U.c || 'var(--accent)', logo: 'img/unit/' + k + '.webp', open, rows: open ? rs : [], meta: rs.length + ' 話' + (rn ? ' · 已讀 ' + rn : ''), mark: open ? '▴' : '▾' };
            }).filter(g => g.rows.length || !q && all.some(r => r.uk === g.k));
            const opRows = [].concat(...out.stUnitGroups.map(g => g.rows)); if (opRows.length) out.stEpAll = opRows;   // 台詞搜尋：有展開的團就搜那幾團
            out.dbCount = all.length ? this.fmt('共 {0} 話 · 點團名展開', this.n(all.length)) : out.dbCount; out.dbMore = false; out.dbEmpty = !all.length;
          }
          if (s.stTab === 'card') {
            out.stCharChips = [{ v: 0, n: '全部角色' }].concat(chars.map(c => ({ v: c[0], n: this.charShort(c[0]) || c[1] }))).map(c => Object.assign(c, chip(s.stChar === c.v, c.v ? this.CHARA_COLOR[c.v] : '')));
            const hf = tw && this.stxHideFut && this.stxHideFut();   // 「隱藏未上線」
            const cards0 = (s.rateCards || []).filter(r => d.cards[r[0]] && (!s.stChar || r[1] === s.stChar) && hit(r[7], ck(r[1]))), cwait = hf && !s.cardX && !s.dbErr, cards = cwait ? [] : hf ? cards0.filter(r => !this.cardFut(r[0])) : cards0;   // 釋出日還沒載到：先不列，免得未上線的先閃出來
            out.stFutN = tw ? cards0.filter(r => this.cardFut(r[0])).length : 0;
            const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
            // 按鈕一律寫前篇／後篇（資料裡有 200 筆標題是日文「サイドストーリー（前編）」，以前直接拿來當按鈕文字）
            const ptSub = pt => (pt[0] && !/^サイドストーリー/.test(pt[0])) ? pt[0] : (pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）');
            const cAll = cards.slice().sort((a, b) => b[0] - a[0]);
            // 台詞搜尋用整個篩選結果的每一篇（不只這一頁）
            out.stEpAll = [].concat.apply([], cAll.map(r => d.cards[r[0]].map(pt => ({ kind: 'card', sid: pt[1], abn: r[8], title: r[7], sub: ptSub(pt), label: r[7] + ' ' + (pt[2] === 's' ? '後篇' : '前篇'), fut: tw && this.cardFut(r[0]) }))));
            out.stCardRows = page(cAll, 40, true).map(r => ({ id: r[0], fut: tw && this.cardFut(r[0]) ? FUT : '', name: r[7], sub: (chars.find(c => c[0] === r[1]) || [])[1] + ' · ' + (RAR[r[2]] || ''), img: this.cardImg(r[8], r[2]), abn: r[8],
              parts: d.cards[r[0]].map(pt => ({ label: (pt[2] === 's' ? '後篇' : '前篇') + (readSet.has(pt[1]) ? ' ✓' : ''), kind: 'card', sid: pt[1], abn: r[8], title: r[7], sub: ptSub(pt), fut: tw && this.cardFut(r[0]) ? '1' : '' })) }));
            this._stNav = out.stEpAll;
            if (cwait) { out.dbEmpty = false; out.dbCount = '載入中…'; }
          }
          // 區域對話（角色組合篩選、第一句預覽、解鎖來源）在 js/pg-story.js
          if (s.stTab === 'talk' && this.stxTalk) this.stxTalk(s, d, out, page, hit, q, chip);
          if (s.stTab === 'self') {
            out.stSelfRows = chars.filter(c => d.self[c[0]] && hit(c[1], ck(c[0]))).map(c => ({ id: c[0], name: c[1], aria: c[1] + ' 的個人劇情', color: this.CHARA_COLOR[c[0]] || '#888', img: this.ASSET + '/character/character_select/chr_tl_' + c[0] + '.webp', kind: 'self', sid: d.self[c[0]], abn: '', title: c[1] + ' 的個人劇情', sub: '個人劇情' }));
            out.dbCount = '共 ' + out.stSelfRows.length + ' 位'; out.dbMore = false; out.dbEmpty = !out.stSelfRows.length;
          }
          if (s.stTab === 'special') {
            const rows = [];
            d.special.forEach(sp => sp[3].forEach(ep => rows.push({ label: (sp[1] || ('特別劇情 #' + sp[0])) + ' · ' + ep[0], title: ep[1], kind: 'special', sid: ep[2], abn: sp[2], sub: sp[1] || ('特別劇情 #' + sp[0]) })));
            const all = rows.filter(r => hit(r.title, r.label));
            out.stEpRows = page(all, 60, true); this._stNav = all;
          }
          if (s.stTab === 'self') out.stEpAll = out.stSelfRows;
          // 讀過的話打勾
          (out.stEpRows || []).forEach(r => { r.read = readSet.has(r.sid) ? '✓' : ''; r.readLbl = r.read ? '已讀' : ''; });
        }
        // 時間線、生日一覽、防劇透開關、字級、分享網址還原（js/pg-story.js，進劇情頁才載）
        if (this.stxVals) this.stxVals(s, d, out, page, chip); else if (s.stTab === 'line' || s.stTab === 'bday') out.dbCount = '載入中…';
      }

      if (p === 'chars') {
        const d = s.chars;
        const cq = q ? this.chKey(s.dbq) : '', has = a => a.some(x => x && this.chKey(x).includes(cq));
        const unHit = {}; if (d && cq) d.units.forEach(u => { unHit[u.key] = has([u.name].concat(UNIT_Q[u.key] || [])); });
        const list = !d ? [] : !q ? d.list : !cq ? [] : d.list.filter(c => unHit[c.unit] || has([c.name, c.ruby, c.en, CH_RUBY[c.id], (this.CH_JA || [])[c.id], (this.CH_JA_S || [])[c.id], (this.CH_TW || [])[c.id]]));
        const loc = this.charLoc(s.lang);
        out.charUnits = d ? d.units.map(u => ({ key: u.key, grid: u.key === 'piapro' ? '' : 'ch-4', op: !!(s.chIn || {})[u.key], opC: (s.chIn || {})[u.key] ? 'on' : '', opB: (s.chIn || {})[u.key] ? '收起' : '展開', name: u.name, color: u.color, tcolor: this.txt(u.color), sentence: (loc && loc.unit[u.key]) || u.sentence,
          chars: list.filter(c => c.unit === u.key).map(c => ({ id: c.id, name: c.name, color: c.color, img: this.ASSET + '/character/character_select/chr_tl_' + c.id + '.webp' })) }))
          .filter(u => u.chars.length) : [];
        // 上下筆與「21 / 26」照畫面上的順序（依團分區），不是角色編號的順序
        this._dbNav = { kind: 'char', ids: out.charUnits.reduce((a, u) => a.concat(u.chars.map(c => c.id)), []) };
        out.dbCount = d ? ('共 ' + list.length + ' 位角色') : (busy ? '載入中…' : '');
        out.dbEmpty = !!d && list.length === 0;
        const c = d && pick('char') != null ? d.list.find(x => x.id === pick('char')) : null;
        if (c) {
          const u = d.units.find(x => x.key === c.unit) || {}, pr = Object.assign({}, c.p, loc && loc.prof[c.id], { birthday: this.bdayFmt((c.p || {}).birthday, s.lang) });
          /* 相關卡片：新→舊（有釋出日用釋出日，沒有用編號），標出台服未上線；每格可點（到卡片圖鑑開詳情），只列最新 12 張，其餘到卡片圖鑑看 */
          const X = s.cardX, relOf = r => (X && X.extra && X.extra[r[0]] ? X.extra[r[0]][1] : 0) || 0;
          const allC = (s.rateCards || []).filter(r => r[1] === c.id).sort((a, b) => (relOf(b) - relOf(a)) || (b[0] - a[0]));
          const cards = allC.slice(0, 12).map(r => ({ id: r[0], name: this.zh(r[7]), sub: (this.RARITY.find(x => x[0] === r[2]) || ['', ''])[1], fut: this.cardFut(r[0]), img: this.cardImg(r[8], r[2]), hasImg: true,   // 未上線改成卡片右上角的角標
            go: 'cards', patch: JSON.stringify({ dbPick: { kind: 'card', id: r[0] } }) }));
          // 角色資料裡的年級等欄位混著全形英數與日文長音（「２ーA」）：轉成半形，英數之間的「ー」換成「-」
          const half = v => v == null ? v : String(v).replace(/[Ａ-Ｚａ-ｚ０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/([0-9A-Za-z])[ー－](?=[0-9A-Za-z])/g, '$1-');
          const intro = pr.introduction ? String(pr.introduction).trim().replace(/([^。！？!?.…」』）)])$/, '$1。') : '';   // 介紹結尾少了句號就補上
          view = { related: [{ n: '豆森對話', p: 'mstalk', patch: { mstChar: c.id, mstUnit: '', mstView: 'talk' } }, { n: '卡片劇情', p: 'story', patch: { stTab: 'card', stChar: c.id } }, { n: '相關卡池', p: 'gacha', patch: { gq: c.name, gp: 1, gt: '' } }].concat(allC.length ? [{ n: '全部 ' + allC.length + ' 張卡片', p: 'cards', patch: { cdChar: c.id, cdUnit: '', cdFut: 1 } }] : []),
            title: c.name, sub: [c.ruby, c.en].filter(Boolean).join(' · '), img: this.ASSET + '/character/character_select/chr_tl_' + c.id + '.webp', imgRatio: '3/4', wide: true,
            chips: [{ n: u.name || c.unit, bg: u.color || c.color }],
            // 性別併進資料表（以前是一顆只寫「女」的膠囊）
            rows: [['性別', c.gender === 'female' ? '女' : c.gender === 'male' ? '男' : ''], ['聲優', pr.characterVoice], ['生日', pr.birthday], ['身高', pr.height], ['學校', pr.school], ['年級', half(pr.schoolYear)], ['興趣', pr.hobby], ['特技', pr.specialSkill], ['喜歡的食物', pr.favoriteFood], ['討厭的食物', pr.hatedFood], ['不擅長', pr.weak]].filter(r => r[1]).map(r => ({ l: r[0], v: r[1] })),
            text: intro, list: cards, listTitle: cards.length ? '相關卡片（最新 ' + cards.length + ' / ' + allC.length + ' 張）' : (s.rateLoad ? '卡片載入中…' : ''), listGrid: true, colors: [] };
        }
      }

      if (p === 'fixtures') {
        const d = s.fixtures;
        const tagName = id => (d && d.tags[id] ? d.tags[id][0] : '');
        const genreOf = id => ((d ? d.genres.find(g => g[0] === id) : null) || [])[1] || '';
        const subOf = id => ((d ? d.subs.find(g => g[0] === id) : null) || [])[1] || '';
        const charTags = d ? Object.keys(d.tags).filter(k => d.tags[k][1] === 'game_character').map(k => ({ id: +k, name: d.tags[k][0], cid: d.tags[k][2] })).sort((a, b) => a.cid - b.cid) : [];
        let all = d ? d.rows : [];
        if (s.fixGenre) all = all.filter(r => r[2] === s.fixGenre);
        if (s.fixSub) all = all.filter(r => r[3] === s.fixSub);
        if (s.fixChar) all = all.filter(r => r[4].includes(s.fixChar));
        // 資料裡就有的屬性做成篩選：r[12] 可自己做、r[13] 生日派對家具、r[14] 不用藍圖
        if (s.fixAttr === 'craft') all = all.filter(r => r[10].length || r[12]); else if (s.fixAttr === 'bday') all = all.filter(r => r[13]); else if (s.fixAttr === 'free') all = all.filter(r => r[14]);
        if (q) all = all.filter(r => hit(r[1], r[8], r[4].map(tagName).join(' ')));
        if (s.fixSort === 'new') all = all.slice().sort((a, b) => b[0] - a[0]);
        else if (s.fixSort === 'size') all = all.slice().sort((a, b) => (b[5][0] * b[5][1] * Math.max(1, b[5][2])) - (a[5][0] * a[5][1] * Math.max(1, a[5][2])) || a[0] - b[0]);
        const img = r => this.fixImg(r);
        const usedG = new Set((d ? d.rows : []).map(r => r[2]));
        out.fixGenreChips = [{ v: 0, n: '全部' }].concat(d ? d.genres.filter(g => g[0] !== 1 && usedG.has(g[0])).map(g => ({ v: g[0], n: g[1] })) : []).map(g => Object.assign(g, chip(s.fixGenre === g.v)));
        const usedS = new Set((d ? d.rows : []).filter(r => !s.fixGenre || r[2] === s.fixGenre).map(r => r[3]));
        out.fixSubChips = (d && s.fixGenre) ? [{ v: 0, n: '全部子分類' }].concat(d.subs.filter(g => g[0] !== 1 && usedS.has(g[0])).map(g => ({ v: g[0], n: g[1] }))).map(g => Object.assign(g, chip(s.fixSub === g.v, 'var(--accent-deep)'))) : [];
        out.fixHasSub = out.fixSubChips.length > 1;
        out.fixCharChips = [Object.assign({ v: 0, n: '全部' }, chip(!s.fixChar))].concat(charTags.map(t => Object.assign({ v: t.id, n: this.charShort(t.cid) || t.name }, chip(s.fixChar === t.id, this.CHARA_COLOR[t.cid]))));
        out.fixAttrChips = [['', '全部'], ['craft', '可自己做'], ['bday', '生日派對家具'], ['free', '不用藍圖']].map(([v, n]) => Object.assign({ v, n }, chip((s.fixAttr || '') === v, 'var(--accent-deep)')));
        out.fixSortChips = [['', '預設順序'], ['new', '最新'], ['size', '尺寸大→小']].map(([v, n]) => Object.assign({ v, n }, chip((s.fixSort || '') === v, 'var(--accent-deep)')));
        // 角色籤 27 顆，預設收起來（選了角色時才展開），家具格子不會被推到第四行之後
        const fcSel = charTags.find(t => t.id === s.fixChar);
        out.fixCharOpen = !!(s.fixCharOpen || s.fixChar);
        out.fixCharBtn = (out.fixCharOpen ? '收起角色篩選 ▴' : '依角色篩選 ▾') + (fcSel ? '（' + (this.charShort(fcSel.cid) || fcSel.name) + '）' : '');
        this._dbNav = { kind: 'fix', ids: all.map(r => r[0]) };
        // 牆壁／地板這類貼圖沒有格數，尺寸全 0 就不顯示
        // 卡片寫「分類・子分類」，跟上面的分類籤用同一套詞（以前只寫子分類「建築物」，籤叫「家」對不起來）
        out.fixRows = page(all, 48).map(r => { const g = genreOf(r[2]), sb = subOf(r[3]); return { id: r[0], name: r[1], img: img(r), sub: (g && sb && sb !== g ? g + ' · ' + sb : (sb || g || '')) + (r[5].some(v => v > 0) ? ' · ' + r[5][0] + '×' + r[5][1] + '×' + r[5][2] : '') }; });
        const r = d && pick('fix') != null ? d.rows.find(x => x[0] === pick('fix')) : null;
        if (r) view = this.fixDetail(d, r);
      }

      if (p === 'costumes' && this.cosView) view = this.cosView(s, out, { q, hit, chip, page, pick }) || view;
      if (p === 'exchanges' && this.exView) view = this.exView(s, out, { q, hit, chip, page, pick }) || view;

      if (p === 'mstalk') {
        const d = s.mst, F = s.fixtures, done = s.mstDone || {}, own = s.mstOwn || {};
        const fixMap = {}; if (F) F.rows.forEach(r => { fixMap[r[0]] = r; });
        const fixName = id => (fixMap[id] || [])[1] || ('家具 #' + id);
        const N = d ? d.names : {};
        const condText = c => c[0] === 'f' ? fixName(c[1]) : c[0] === 's' ? '看過劇情：' + ((N.s || {})[c[1]] || '#' + c[1]) : c[0] === 'p' ? '天氣：' + ((N.p || {})[c[1]] || '#' + c[1]) : c[0] === 'v' ? '來訪 ' + c[1] + ' 次' : (c[0] + ' ' + c[1]);
        const UNIT_CHARS = { ln: [1, 2, 3, 4], mmj: [5, 6, 7, 8], vbs: [9, 10, 11, 12], wxs: [13, 14, 15, 16], n25: [17, 18, 19, 20], vs: [21, 22, 23, 24, 25, 26] };
        const unitOfChar = cid => Object.keys(UNIT_CHARS).find(u => UNIT_CHARS[u].includes(cid)) || '';
        const KINDS = [['', '全部條件'], ['f', '需要家具'], ['s', '需要劇情'], ['p', '天氣現象'], ['v', '來訪次數']];
        const rows0 = d ? d.rows : [];
        let all = rows0;
        if (s.mstUnit) all = all.filter(r => r[1].some(c => unitOfChar(c) === s.mstUnit));
        if (s.mstChar) all = all.filter(r => r[1].includes(s.mstChar));
        if (s.mstKind) all = all.filter(r => r[2].some(c => c[0] === s.mstKind));
        if (s.mstStat === 'todo') all = all.filter(r => !done[r[0]]); else if (s.mstStat === 'done') all = all.filter(r => !!done[r[0]]);
        if (q) all = all.filter(r => hit(r[1].map(c => this.charShort(c)).join(' '), r[2].map(condText).join(' ')));
        this._mstFiltered = all;   // 「全部勾完」只勾目前篩選範圍內的
        // 篩選籤
        out.mstViewChips = [{ v: 'talk', n: '對話清單' }, { v: 'fix', n: '家具檢視' }].map(c => Object.assign(c, chip((s.mstView || 'talk') === c.v)));
        out.mstUnitChips = [{ v: '', n: '全部' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n }))).map(c => Object.assign(c, chip(s.mstUnit === c.v, c.v ? this.UNITS[c.v].c : '')));
        const charIds = s.mstUnit ? UNIT_CHARS[s.mstUnit] : [].concat.apply([], this.UNIT_OF.map(u => UNIT_CHARS[u]));
        out.mstCharChips = [{ v: 0, n: '全部' }].concat(charIds.map(c => ({ v: c, n: this.charShort(c) || ('#' + c) }))).map(c => Object.assign(c, chip(s.mstChar === c.v, c.v ? this.CHARA_COLOR[c.v] : '')));
        out.mstStatChips = [{ v: '', n: '全部' }, { v: 'todo', n: '還沒看' }, { v: 'done', n: '已看過' }].map(c => Object.assign(c, chip(s.mstStat === c.v, 'var(--accent-deep)')));
        out.mstKindChips = KINDS.map(([v, n]) => Object.assign({ v, n }, chip(s.mstKind === v, 'var(--accent-deep)')));
        out.mstIsTalk = (s.mstView || 'talk') !== 'fix'; out.mstIsFix = !out.mstIsTalk;
        // 進度
        const doneN = rows0.filter(r => done[r[0]]).length, fDone = all.filter(r => done[r[0]]).length;
        out.mstTotal = this.n(rows0.length); out.mstDoneN = this.n(doneN);
        out.mstPct = rows0.length ? Math.round(doneN * 100 / rows0.length) + '%' : '0%';
        out.mstFiltered = all.length !== rows0.length ? '（篩選中：' + this.n(fDone) + ' / ' + this.n(all.length) + '）' : '';
        const charChip = c => ({ id: c, n: this.charShort(c) || ('#' + c), c: this.CHARA_COLOR[c] || '#888', img: this.ASSET + '/character/character_sd_l/chr_sp_' + c + '.webp' });
        if (out.mstIsTalk) {
          out.mstRows = page(all, 60).map(r => {
            const dn = !!done[r[0]];
            return { id: r[0], done: dn, checked: dn ? 'true' : 'false', mark: dn ? '✓' : '', ckLabel: '已看過：' + r[1].map(c => this.charShort(c) || ('#' + c)).join(' · '), chars: r[1].map(charChip), names: r[1].map(c => this.charShort(c) || ('#' + c)).join(' · '),
              conds: r[2].map(c => ({ t: condText(c), isFix: c[0] === 'f', notFix: c[0] !== 'f', fid: c[0] === 'f' ? c[1] : 0, own: c[0] === 'f' && !!own[c[1]], ownTag: c[0] === 'f' ? (own[c[1]] ? '已擁有' : '未擁有') : '', ownFg: own[c[1]] ? 'var(--accent-deep)' : 'var(--lim-fg)', img: c[0] === 'f' && fixMap[c[1]] ? this.fixImg(fixMap[c[1]]) : '' })),
              bg: dn ? 'color-mix(in oklab,var(--accent) 9%,var(--card))' : 'var(--card)', op: dn ? '.66' : '1',
              boxBg: dn ? 'var(--cta)' : 'var(--card-2)', boxFg: dn ? '#fff' : 'transparent', boxBd: dn ? 'var(--cta)' : 'var(--border-2)' };
          });
          out.mstFixRows = [];
        } else {
          // 家具檢視：依「解鎖條件」彙整還沒看完的對話；家具以外的條件各自成一列
          const g = {};
          all.forEach(r => r[2].forEach(c => {
            const key = c[0] + ':' + c[1]; const e = g[key] || (g[key] = { key, kind: c[0], fid: c[0] === 'f' ? c[1] : 0, total: 0, todo: 0, chars: {} });
            e.total++; if (!done[r[0]]) { e.todo++; r[1].forEach(cid => { e.chars[cid] = 1; }); }
          }));
          let list = Object.values(g);
          if (s.mstOwnF === 'no') list = list.filter(e => e.kind !== 'f' || !own[e.fid]); else if (s.mstOwnF === 'yes') list = list.filter(e => e.kind === 'f' && own[e.fid]);
          // 還沒看完的在前；家具在前（非家具的條件沒辦法靠製作完成）；未擁有在前；缺越多越前
          list.sort((a, b) => ((b.todo > 0) - (a.todo > 0)) || ((a.kind === 'f' ? 0 : 1) - (b.kind === 'f' ? 0 : 1)) || ((a.kind === 'f' && own[a.fid] ? 1 : 0) - (b.kind === 'f' && own[b.fid] ? 1 : 0)) || (b.todo - a.todo) || (a.fid - b.fid));
          out.mstOwnChips = [{ v: '', n: '全部家具' }, { v: 'no', n: '未擁有' }, { v: 'yes', n: '已擁有' }].map(c => Object.assign(c, chip(s.mstOwnF === c.v, 'var(--accent-deep)')));
          const freeBp = this.freeBpSet();
          const lack = list.filter(e => e.kind === 'f' && e.todo > 0 && !own[e.fid] && !freeBp.has(e.fid));
          out.mstFixSummary = d ? ('還缺 ' + this.n(lack.length) + ' 件家具（可解鎖 ' + this.n(lack.reduce((a, e) => a + e.todo, 0)) + ' 則對話）') : '';
          this._dbNav = { kind: 'fix', ids: list.filter(e => e.kind === 'f').map(e => e.fid) };
          out.mstFixRows = page(list, 40).map(e => {
            const r = e.kind === 'f' ? fixMap[e.fid] : null, isOwn = e.kind === 'f' && !!own[e.fid], clear = e.todo === 0;
            const cost = r ? r[10].map(x => { const m = (F && F.mats[x[0]]) || ['素材 #' + x[0], '', '']; return { id: x[0], n: m[0], q: '×' + x[1], img: m[1] ? this.ASSET + '/mysekai/thumbnail/material/' + m[1] + '.webp' : '' }; }) : [];
            return { key: e.key, fid: e.fid, isFix: e.kind === 'f', name: e.kind === 'f' ? fixName(e.fid) : condText([e.kind, e.fid === 0 ? e.key.split(':')[1] : e.fid]).replace(/^(看過劇情|天氣)：/, '$1 · '),
              img: r ? this.fixImg(r) : '', hasImg: !!r,
              todo: e.todo, total: e.total, count: clear ? '全部看完（' + e.total + ' 則）' : '還有 ' + e.todo + ' / ' + e.total + ' 則',
              countFg: clear ? 'var(--accent-deep)' : 'var(--ink)',
              chars: Object.keys(e.chars).map(Number).sort((a, b) => a - b).slice(0, 10).map(charChip), more: Object.keys(e.chars).length > 10 ? '＋' + (Object.keys(e.chars).length - 10) : '',
              isOwn, ownBtn: isOwn ? '已擁有 ✓' : '標記已擁有', ownBg: isOwn ? 'var(--cta)' : 'var(--card-2)', ownFg: isOwn ? '#fff' : 'var(--text-2)', ownBd: isOwn ? 'var(--cta)' : 'var(--border)',
              allBtn: clear ? '取消全部勾選' : '全部勾完', cost, hasCost: cost.length > 0, noCraft: !!r && !r[10].length && !r[12] ? '無法自行製作（活動、任務或商店取得）' : '',
              op: clear ? '.6' : '1' };
          });
          out.mstRows = [];
        }
        const r = F && pick('fix') != null ? fixMap[pick('fix')] : null;
        if (r) view = this.fixDetail(F, r);
      }

      if (p === 'materials') {
        const d = s.mats;
        /* 收藏的家具（收藏與待辦頁的 ★）當願望清單：把製作素材加總，讀了 Haruki 公開 suite 的持有量就標缺多少 */
        const F = s.fixtures, favFix = (s.favs || []).filter(f => f.kind === 'fix');
        out.wishN = favFix.length; out.wishEmpty = !favFix.length; out.wishLoading = !!favFix.length && !F;
        if (F && favFix.length) {
          const byId = {}; (F.rows || []).forEach(r => { byId[r[0]] = r; });
          const tot = new Map(); favFix.forEach(f => { const r = byId[+f.id]; if (r) (r[10] || []).forEach(([m, q]) => tot.set(m, (tot.get(m) || 0) + q)); });
          const have = s.myMats || null;
          out.wishRows = [...tot.entries()].sort((a, b) => b[1] - a[1]).map(([m, q]) => { const mm = (F.mats || {})[m] || ['素材 #' + m, '', '']; const h = have ? (have[m] || 0) : null;
            return { name: mm[0], img: mm[1] ? this.ASSET + '/mysekai/thumbnail/material/' + mm[1] + '.webp' : '', need: this.n(q), have: h != null ? this.n(h) : '—', lack: h == null ? '' : h < q ? '缺 ' + this.n(q - h) : '夠', lackFg: h != null && h < q ? 'var(--bad)' : 'var(--ok)' }; });
          out.wishFix = favFix.map(f => { const r = byId[+f.id]; return { id: f.id, name: (r && r[1]) || f.n || ('#' + f.id) }; });
          out.wishLack = have ? out.wishRows.filter(r => r.lack.startsWith('缺')).length : null;
        }
        out.hasWish = !!(out.wishRows && out.wishRows.length); out.myMatsMsg = s.myMatsMsg || ''; out.myMatsBusy = !!s.myMatsBusy; out.myMatsBtn = s.myMatsBusy ? '讀取中…' : (s.myMats ? '重新讀取持有量' : '讀取持有量（Haruki）');
        const TYPES = [['', '全部'], ['common', '一般素材'], ['master_lesson', '專精課程'], ['music', '樂曲'], ['character_rank_exp_ticket', '角色經驗'], ['card_ticket', '卡片券'], ['web_ticket', '網頁券'], ['vocal_card_ticket', '歌唱券'], ['mysekai', 'MySekai'], ['other', '其他']];
        out.wishTip = out.wishEmpty && (!s.matType || s.matType === 'mysekai');   // 只在會用到家具材料的分類提示
        const known = new Set(TYPES.map(t => t[0]).filter(Boolean));
        const typeOf = x => known.has(x.type) ? x.type : 'other';
        const label = x => (TYPES.find(t => t[0] === typeOf(x)) || [])[1] || '';
        let all = d || [];
        if (s.matType) all = all.filter(x => typeOf(x) === s.matType);
        if (q) all = all.filter(x => hit(x.name, x.desc));
        const usedT = new Set((d || []).map(typeOf));
        out.matTypeChips = TYPES.filter(t => !t[0] || usedT.has(t[0])).map(t => Object.assign({ v: t[0], n: t[1] }, chip(s.matType === t[0])));
        const RAR = { 1: '★', 2: '★★', 3: '★★★', 4: '★★★★' };
        this._dbNav = { kind: 'mat', ids: all.map(x => x.id) };
        out.wishNotEmpty = !out.wishEmpty;
        /* 分類把搜尋結果擋掉時，給「在全部分類找到 N 項」；全部分類也沒有就清掉搜尋字 */
        if (d && !all.length) {
          const n = q && s.matType ? d.filter(x => hit(x.name, x.desc)).length : 0;
          out.matEmptyK = n || !q ? 'matType' : 'dbq'; out.matEmptyAct = n ? '在全部分類找到 ' + n + ' 項' : q ? '清除搜尋' : '清除篩選';
        }
        /* 手機的分類列是橫滑的：載入或切換後把選中的那顆捲到看得到的位置 */
        if (d && this._mtSc !== s.matType) {
          this._mtSc = s.matType;
          setTimeout(() => { const el = document.querySelector('.mat-cats [aria-pressed="true"]'), w = el && el.parentNode; if (!w) { this._mtSc = null; return; }
            const a = el.getBoundingClientRect(), b = w.getBoundingClientRect(); w.scrollLeft += a.left - b.left - (b.width - a.width) / 2; }, 120);
        }
        out.matRows = page(all, 60).map(x => ({ id: x.id, name: x.name, img: x.img, initial: String(this.tl(x.name) || '').replace(/^\s*(\[[^\]]*\]|[「『★])*/, '').charAt(0), sub: x.type === 'mysekai' ? ('MySekai ' + (RAR[x.rarity] || '')) : label(x) }));
        const x = d && pick('mat') != null ? d.find(y => y.id === pick('mat')) : null;
        if (x) {
          // 用途與取得：MySekai 素材列出用到它的家具（可點開家具詳情）；其他素材連到兌換所用素材名搜
          const kid = x.type === 'mysekai' ? +String(x.id).slice(1) : 0;
          const uses = kid && F ? (F.rows || []).filter(r => (r[10] || []).some(m => m[0] === kid)) : [];
          const amt = r => ((r[10] || []).find(m => m[0] === kid) || [])[1] || 0;
          uses.sort((a, b) => amt(b) - amt(a) || a[0] - b[0]);   // 用量多的在前
          const useN = s.matUse && s.matUse.id === x.id ? s.matUse.n : 30;
          const useList = uses.slice(0, useN).map(r => ({ id: r[0], name: r[1], sub: '×' + amt(r), img: this.fixImg(r), hasImg: true, go: 'fixtures', patch: JSON.stringify({ dbPick: { kind: 'fix', id: r[0] } }) }));
          // 一般素材的「去哪裡換」「可以換什麼」：js/exchanges.js 的 exMatActs，跟兌換所資料一起延後載入
          if (!kid && !s.exch && !this._exMatT) { this._exMatT = 1; setTimeout(() => this.loadExchanges(), 0); }
          const acts = !kid && s.exch && this.exMatActs ? this.exMatActs(s.exch, String(x.id).slice(1)) : [];
          view = { title: x.name, sub: x.type === 'mysekai' ? 'MySekai 素材' + (x.rarity ? ' · ' + RAR[x.rarity] : '') : label(x), img: x.img, imgRatio: '1/1', imgMax: '160px', wide: false, chips: [], rows: [], text: x.desc,
            list: useList, listTitle: kid ? (uses.length ? '用到的家具 ' + uses.length + ' 件' : (F ? '沒有家具用到這個素材' : '')) : '', listGrid: false, colors: [], acts, moreTab: kid ? '用到的家具' : '',
            listMore: uses.length > useN ? '再顯示 ' + Math.min(30, uses.length - useN) + ' 件' : '' };
        }
      }

      if (p === 'comics') {
        const d = s.comics;
        let all = d || [];
        if (q) all = all.filter(x => hit(x.title));
        // 台服桶有翻譯版；沒有的話 onImgErr 會自動換日服桶
        const img = x => (this.SRV === 'jp' ? this.ASSET : this.ASSET.replace('sekai-jp-assets', 'sekai-tc-assets')) + '/comic/one_frame/' + x.abn + '.webp';
        this._dbNav = { kind: 'comic', ids: all.map(x => x.id) };
        out.comicRows = page(all, 24).map(x => ({ id: x.id, title: x.title, img: img(x), sub: '#' + x.id + (x.rank > 1 ? ' · Rank ' + x.rank + ' 起' : '') }));
        const x = d && pick('comic') != null ? d.find(y => y.id === pick('comic')) : null;
        if (x) view = { title: x.title, sub: '一格漫畫 #' + x.id, img: img(x), imgRatio: '4/3', wide: true, chips: [], rows: [], text: '', list: [], listTitle: '', colors: [], link: img(x), linkLabel: '開啟原圖 ↗︎' };
      }

      if (p === 'ost') {
        const d = s.ost;
        let all = d ? d.rows : [];
        if (s.ostCat) all = all.filter(x => x.cat === s.ostCat);
        if (s.ostCat === this.OST_EV && s.ostUnit) all = all.filter(x => x.unit === s.ostUnit);
        if (q) all = all.filter(x => hit(x.title));
        const catName = id => ((d ? d.cats.find(c => c.id === id) : null) || {}).name || '';
        const uName = {}; this.OST_UNIT.forEach(([k, n]) => { uName[k] = n; });
        const evRows = d ? d.rows.filter(x => x.cat === this.OST_EV) : [], uUsed = new Set(evRows.map(x => x.unit));
        out.ostIsEv = s.ostCat === this.OST_EV;
        out.ostUnitChips = [{ v: '', n: '全部團體' }].concat(this.OST_UNIT.filter(([k]) => uUsed.has(k)).map(([k, n]) => ({ v: k, n }))).map(c => Object.assign(c, chip((s.ostUnit || '') === c.v)));
        out.ostCount = all.length;
        const used = new Set((d ? d.rows : []).map(x => x.cat));
        out.ostCatChips = [{ v: 0, n: '全部' }].concat(d ? d.cats.filter(c => used.has(c.id)).map(c => ({ v: c.id, n: c.name })) : []).map(c => Object.assign(c, chip(s.ostCat === c.v)));
        // 團體與來源類型拆成兩排（以前 15 顆擠一排，桌機折兩行、手機要捲很遠）；兩排共用同一個 ostCat
        const UCAT = new Set(['團體綜合'].concat(this.OST_UNIT.map(u => u[1])));
        out.ostCatUnitChips = out.ostCatChips.filter(c => !c.v || UCAT.has(c.n));
        out.ostCatTypeChips = out.ostCatChips.filter(c => c.v && !UCAT.has(c.n));
        const curAbn = this._cur && this._cur.abn, playing = s.playAbn;
        out.ostRows = page(all, 200).map(x => { const on = curAbn === x.abn && s.playerOn, pl = on && playing === x.abn; return { id: x.id, title: x.title, sub: catName(x.cat) + (x.unit ? ' · ' + (uName[x.unit] || '') : ''), url: x.url, cover: x.jkt,
          bg: on ? 'color-mix(in oklab,var(--accent) 14%,var(--card))' : 'transparent', icon: pl ? '❚❚' : '▶︎',
          aria: (pl ? '暫停 ' : '播放 ') + x.title, pressed: pl ? 'true' : 'false' }; });   // 每列的按鈕名稱帶曲名與目前狀態，報讀器才分得出是哪首
        // 工具列顯示正在播的原聲帶曲目（以前寫死關掉，按了全部播放看不出在播哪首）
        const nowOst = this._cur && /^ost:/.test(this._cur.abn || '') && s.playerOn ? this._cur : null;
        out.ostNow = nowOst ? (nowOst.title || '') : ''; out.ostHasNow = !!nowOst;
        out.ostAllLabel = '▶︎ 播放這 ' + this.n(all.length) + ' 首';
      }

      if (p === 'lives') {
        const d = s.lives, now = Date.now();
        const TY = { normal: ['一般', '#5ec9f2'], cheerful_carnival: ['歡樂嘉年華', '#ffb86b'], virtual_message: ['虛擬留言', '#c39df2'], beginner: ['新手', '#8bc34a'], streaming: ['直播', '#ff9db4'], archive: ['回顧', '#9aa9ff'], connect_live: ['連線 Live', '#ff8fb0'], solo_virtual_live: ['個人 Live', '#6fcf97'] };
        /* 狀態看場次不看公開期間（公開日常比首場早一天以上）：首場前＝即將開演、首末場之間＝進行中、末場後＝場次已結束；
           沒有場次表的照期間；2099 年才結束的是常駐 */
        const shows = x => x.members ? [].concat.apply([], x.members.map(shows)).sort((a, b) => a[0] - b[0]) : x.sch ? x.sch[2].map(o => [x.sch[0] + o * 6e4, x.sch[0] + (o + x.sch[1]) * 6e4]) : [];
        const info = x => {
          if (x._li && x._li.t === now) return x._li;
          const w = shows(x), n = w.length, perm = x.e > 4e12, nx = w.find(y => y[0] > now), end = w.reduce((a, y) => Math.max(a, y[1]), 0);
          const st = perm ? 'perm' : n ? (w[0][0] > now ? 'up' : end >= now ? 'on' : x.e > now ? 'fin' : 'end') : x.s > now ? 'up' : x.e && x.e < now ? 'end' : 'on';
          return (x._li = { t: now, st, first: n ? w[0][0] : x.s, next: nx ? nx[0] : 0, last: n ? w[n - 1][0] : 0 });
        };
        const stat = x => info(x).st, inF = (x, f) => { const st = stat(x); return st === f || (f === 'on' && st === 'perm') || (f === 'end' && st === 'fin'); };
        const hm = t => { const y = this.dbDate(t, true); return y.slice(0, 5) === new Date(now).getFullYear() + '/' ? y.slice(5) : y; };
        const when = x => { const i = info(x), per = this.dbDate(x.s) + '～' + this.dbDate(x.e); return i.st === 'perm' ? '常駐' : !i.last || i.st === 'end' || i.st === 'fin' ? per : i.st === 'up' ? '首場 ' + hm(i.first) : i.next ? '下一場 ' + hm(i.next) : '末場 ' + hm(i.last); };
        const ST = { on: ['進行中', '#3ec49a'], up: ['即將開演', '#e0a800'], perm: ['常駐', '#7c9cc4'], fin: ['場次已結束', '#8b93ac'], end: ['已結束', '#8b93ac'] };
        const chN = x => x.ch.map(c => this.charShort(c) + ' ' + this.charName(c)).join(' ');
        let all = d || [];
        // 6.0 起同一組的 Live（五週年特別留言 26 場）合併成一列，id 用負的群組 id；搜尋時仍逐場找
        const G = this._liveGroups || [];
        // 搜尋時也保留群組（以前一輸入就拆成 26 張卡），群組卡標「符合 N 場」
        const liveHit = x => hit(x.n, x.set.map(y => y[1]).join(' '), chN(x));
        if (G.length) {
          const byG = {}, gHit = {}; G.forEach(g => { gHit[g[0]] = !q || hit(g[1]); });   // 群組名稱符合就保留整組
          all.forEach(x => { if (x.g && (gHit[x.g] || liveHit(x))) (byG[x.g] = byG[x.g] || []).push(x); });
          all = all.filter(x => !x.g).concat(G.filter(g => byG[g[0]]).map(g => { const ms = byG[g[0]]; return { id: -g[0], grp: g[0], gq: !!q, ty: ms[0].ty, n: g[1] + (q ? '（符合 ' + ms.length + ' 場）' : '（' + ms.length + ' 場）'), abn: ms[0].abn, s: g[2] || Math.min.apply(null, ms.map(x => x.s)), e: g[3] || Math.max.apply(null, ms.map(x => x.e)), sch: null, set: [], ch: [...new Set([].concat.apply([], ms.map(x => x.ch)))], members: ms }; }));
        }
        // 預設排序：進行中 → 即將開演（近到遠）→ 常駐 → 已結束（新到舊）；以前新到舊，最前面是一年後的生日 Live
        const SO = { on: 0, up: 1, perm: 2, fin: 3, end: 4 };
        all = all.slice().sort((a, b) => { const sa = stat(a), sb = stat(b); if (sa !== sb) return SO[sa] - SO[sb]; return sa === 'up' ? info(a).first - info(b).first || a.id - b.id : (((b.s || 0) - (a.s || 0)) || (b.id - a.id)); });
        if (s.liveType) all = all.filter(x => x.ty === s.liveType);
        if (s.liveStat) all = all.filter(x => inF(x, s.liveStat));
        if (q) all = all.filter(x => x.gq || liveHit(x));
        const usedT = new Set((d || []).map(x => x.ty));
        const TYT = { normal: '一般的虛擬 Live', cheerful_carnival: '歡樂嘉年華期間的對戰 Live', virtual_message: '虛擬留言＝可以留言互動的特別 Live', beginner: '給新玩家的入門 Live', streaming: '直播形式的特別 Live', archive: '回顧＝過去 Live 的重播', connect_live: '連動演唱會', solo_virtual_live: '一位角色單獨演出的 Live' };
        out.liveTypeChips = [{ v: '', n: '全部' }].concat(Object.keys(TY).filter(k => usedT.has(k)).map(k => ({ v: k, n: TY[k][0] }))).map(c => Object.assign(c, chip(s.liveType === c.v), { on: s.liveType === c.v, title: TYT[c.v] || '' }));
        out.liveStatChips = [{ v: '', n: '全部時間' }, { v: 'on', n: '進行中' }, { v: 'up', n: '即將開演' }, { v: 'end', n: '已結束' }].map(c => Object.assign(c, chip(s.liveStat === c.v, 'var(--accent-deep)'), { on: s.liveStat === c.v }));
        const banner = x => this.ASSET + '/virtual_live/select/banner/' + x.abn + '/' + x.abn + '.webp';
        this._dbNav = { kind: 'live', ids: all.map(x => x.id) };
        out.liveRows = page(all, 24).map(x => ({ id: x.id, name: x.n, img: banner(x), type: (TY[x.ty] || [x.ty])[0], typeBg: (TY[x.ty] || ['', '#888'])[1], typeFg: this.fgOn((TY[x.ty] || ['', '#888'])[1]),
          stat: ST[stat(x)][0], statBg: ST[stat(x)][1], statFg: this.fgOn(ST[stat(x)][1]), period: when(x),
          meta: [x.sch ? x.sch[2].length + ' 場' : '', x.set.length ? x.set.length + ' 首' : '', x.ch.length ? x.ch.map(c => this.charShort(c)).filter(Boolean).slice(0, 6).join(' · ') : ''].filter(Boolean).join(' · ') }));
        const pk = pick('live');
        const x = d && pk != null ? (pk < 0 ? all.find(y => y.id === pk) : d.find(y => y.id === pk)) : null;
        if (x && x.members) {
          view = { title: x.n, sub: stat(x) === 'perm' ? '常駐' : this.dbDate(x.s, true) + '～' + this.dbDate(x.e, true), img: banner(x), imgRatio: '16/7', wide: true,
            chips: [{ n: (TY[x.ty] || [x.ty])[0], bg: (TY[x.ty] || ['', '#888'])[1] }, { n: ST[stat(x)][0], bg: ST[stat(x)][1] }],
            rows: [['場次', x.members.length + ' 場'], ['期間', this.dbDate(x.s, true) + '～' + this.dbDate(x.e, true)]].map(r => ({ l: r[0], v: r[1] })), text: '',
            list: x.members.map(m => ({ id: m.id, name: m.n, sub: this.dbDate(m.s) + (m.ch.length ? ' · ' + m.ch.map(c => this.charShort(c)).filter(Boolean).join(' · ') : ''), img: banner(m), hasImg: true })),
            listTitle: '各場（' + x.members.length + '）', listGrid: false, colors: [] };
        } else if (x) {
          const sched = x.sch ? x.sch[2].map(o => x.sch[0] + o * 60000) : [];
          const next = sched.find(t => t + (x.sch ? x.sch[1] : 0) * 60000 > now);
          view = { title: x.n, sub: stat(x) === 'perm' ? '常駐' : this.dbDate(x.s, true) + '～' + this.dbDate(x.e, true), img: banner(x), imgRatio: '16/7', wide: true,
            // 角色 chip 改白底＋角色色邊框（角色色當底時有的對比只有 4:1）
            chips: [{ n: (TY[x.ty] || [x.ty])[0], bg: (TY[x.ty] || ['', '#888'])[1] }, { n: ST[stat(x)][0], bg: ST[stat(x)][1] }].concat(x.ch.map(c => ({ n: this.charShort(c) || ('#' + c), bg: 'var(--card)', fg: 'var(--ink)', bd: this.CHARA_COLOR[c] || 'var(--border)' }))),
            liveIcs: x.id,
            // 還沒開始時「下一場」就是首場，不重複列
            rows: [['場次', sched.length ? sched.length + ' 場，每場 ' + x.sch[1] + ' 分鐘' : '—'], ['首場', sched.length ? this.dbDate(sched[0], true) : ''], ['末場', sched.length ? this.dbDate(sched[sched.length - 1], true) : ''], ['下一場', next && stat(x) !== 'up' ? this.dbDate(next, true) : '']].filter(r => r[1]).map(r => ({ l: r[0], v: r[1] })),
            text: '', list: x.set.map((y, i) => ({ id: y[0], name: y[1], sub: 'M' + (i + 1), img: y[2] ? this.ASSET + '/music/jacket/' + y[2] + '/' + y[2] + '.webp' : '', hasImg: !!y[2] })),
            listTitle: x.set.length ? '歌單（' + x.set.length + ' 首）' : '', listGrid: false, colors: [] };
        }
      }

      if (p === 'news') {
        const d = s.news, now = Date.now();
        const TAG = { information: ['公告', '#7fb4f7'], event: ['活動', '#ff9db4'], gacha: ['招募', '#c39df2'], music: ['樂曲', '#5ec9f2'], campaign: ['企劃', '#ffb86b'], update: ['更新', '#3ee0a8'], bug: ['問題', '#e0576a'] };
        const stat = x => x.s > now ? 'up' : (x.e && x.e < now) ? 'end' : 'on';
        let all = d || [];
        if (s.newsTag) all = all.filter(x => x.tag === s.newsTag);
        if (s.newsStat) all = all.filter(x => stat(x) === s.newsStat);
        if (q) all = all.filter(x => hit(x.title));
        const used = new Set((d || []).map(x => x.tag));
        out.newsTagChips = [{ v: '', n: '全部' }].concat(Object.keys(TAG).filter(k => used.has(k)).map(k => ({ v: k, n: TAG[k][0] }))).map(c => Object.assign(c, chip(s.newsTag === c.v)));
        // 狀態是看公告的顯示期限（不是活動期間）：「進行中」改叫「仍在公告中」，補上「即將開始」
        out.newsStatChips = [{ v: '', n: '全部時間' }, { v: 'up', n: '即將開始' }, { v: 'on', n: '仍在公告中' }, { v: 'end', n: '已結束' }].map(c => Object.assign(c, chip(s.newsStat === c.v, 'var(--accent-deep)'), { on: s.newsStat === c.v }));
        out.newsRows = page(all, 40).map(x => ({ id: x.id, title: x.title, tag: (TAG[x.tag] || [x.tag])[0], tagBg: (TAG[x.tag] || ['', '#888'])[1], tagFg: this.fgOn((TAG[x.tag] || ['', '#888'])[1]),
          // endAt 是公告的下架日，不是活動期間；已結束改成淡字＋小徽章，不再整列降透明度
          date: this.dbDate(x.s), until: (x.e && x.e < 4e12) ? '公告到 ' + this.dbDate(x.e) : '', url: x.url || '#', ended: stat(x) === 'end', titleC: stat(x) === 'end' ? 'var(--text-3)' : 'var(--ink)' }));
      }

      // 劇情閱讀器的台詞搜尋：一期活動的各話、或主線列出的各話
      if (p === 'story') {
        // 搜尋用完整清單（主線以前只搜分頁後的 48 話）
        // 每一種劇情都能搜：活動要先點進一期；卡片、區域對話用目前篩選出來的清單（最多 150 話，先用篩選縮小範圍）
        const rows = out.stEpAll || out.stEpRows || [], R = s.stFindRes, ok = !s.rd && (s.stTab === 'find' || rows.length > 0 && (s.stTab === 'event' ? !!s.stEvent : s.stTab !== 'line' && s.stTab !== 'bday')), LIM = 150;
        this._stFindRows = rows;
        const fo = s.stTab === 'find' || !!s.stFindOpen;   // 台詞搜尋：「台詞搜尋」分頁直接給，其他分頁收成一顆按鈕
        Object.assign(out, { stCanFind: ok && fo, stFindTog: ok && s.stTab !== 'find', stFindOpen: fo, stFindTogLbl: fo ? '收起台詞搜尋' : '搜尋台詞', stFindQ: s.stFindQ || '', stFindLabel: rows.length > LIM ? '在前 {0} 話裡找台詞（共 {1} 話）'.replace('{0}', LIM).replace('{1}', this.n(rows.length)) : '在這 ' + rows.length + ' 話裡找台詞', stFindBusy: s.stFindBusy || '', stFindRetry: !!s.stFindRetry,
          stFindTip: '',
          stFindHas: !!(R && ok), stFindSum: R ? R.sum || ((R.total ? '找到 ' + R.total + ' 句有「' + R.q + '」' + (R.total > 200 ? '（只列前 200 句）' : '') : '這幾話沒有「' + R.q + '」') + (R.more ? '；只搜了前 {0} 話，可先用上方篩選縮小範圍'.replace('{0}', R.n) : '') + (R.fail ? '；有 {0} 話劇本抓不到（素材站或網路問題）'.replace('{0}', R.fail) : '') + (R.jp ? '；其中 ' + R.jp + ' 話台服文本暫缺、是日文原文，中文關鍵字搜不到' : '')) : '',
          stFindHits: R ? R.hits.map(h => ({ kind: h.row.kind, sid: h.row.sid, abn: h.row.abn, title: h.row.title, sub: h.row.sub, label: h.row.label, name: h.name, line: h.i, body: h.body.length > 120 ? h.body.slice(0, 120) + '…' : h.body })) : [] });
        // 全站台詞搜尋、閱讀設定、書籤與進度、劇中時序、歌名連結（js/pg-story2.js，進劇情頁才載）
        if (this.st2Vals) this.st2Vals(s, s.stories, out, chip);
      }
      // 有非預設的篩選就給「清除篩選」（搜尋字串與排序不算）
      // 點進一期活動（stEvent）、切換豆森檢視（mstView）是導覽不是篩選，不給「清除篩選」
      const fk = (this.URL_KEYS[p] || []).filter(k => k !== 'dbq' && k !== 'cdSort' && k !== 'stTab' && k !== 'stEvent' && k !== 'mstView' && k !== 'stEO' && k !== 'stLM');   // 排序（stEO）與時間線排列方式（stLM）不算篩選
      out.dbFiltered = fk.some(k => String(s[k] == null ? '' : s[k]) !== String((this._urlDefaults || {})[k] == null ? '' : this._urlDefaults[k]));
      out.dbEmptyClr = out.dbEmpty && !out.matEmptyAct && (!!q || out.dbFiltered);   // 無結果時一次清掉搜尋與篩選
      // 「更多篩選」（手機、電腦都預設收起）：收起來時把套用中的篩選數寫在按鈕上，才不會忘了還有條件
      const xfN = p === 'cards' ? [s.cdAttr >= 0, !!s.cdRar, s.cdSup >= 0, !!s.cdFut, !!s.cdSk, !!s.cdYr, !!s.cdJp].filter(Boolean).length
        : p === 'costumes' ? [s.cosSrc >= 0, s.cosRar >= 0, s.cosSex >= 0, !!s.cosFut, !!s.cosImgOk].filter(Boolean).length
        : p === 'mstalk' ? [!!s.mstStat, !!s.mstKind, !!s.mstOwnF].filter(Boolean).length : 0;
      out.dbXf = !!s.dbXf; out.dbXfCls = s.dbXf ? 'on' : ''; out.dbXfLabel = (s.dbXf ? '收合篩選' : '更多篩選') + (xfN ? '（已套用 ' + xfN + ' 項）' : '') + (s.dbXf ? ' ▴' : ' ▾');
      out.dbPickNav = !!(view && this._dbNav && s.dbPick && this._dbNav.kind === s.dbPick.kind && this._dbNav.ids.length > 1 && this._dbNav.ids.indexOf(s.dbPick.id) >= 0);   // 篩選外的卡（未上線、日服先行）從別頁點進來時不在列表裡：不顯示「第 0 張」
      const nv = (this._dbNav && this._dbNav.ids) || [], pi = this.n(nv.indexOf((s.dbPick || {}).id) + 1), pn = this.n(nv.length), pkd = (s.dbPick || {}).kind;   // 寫明是「列表裡的第幾張」，不跟卡片 ID 混在一起
    out.dbPickPos = !out.dbPickNav ? '' : pkd === 'card' ? '列表第 ' + pi + ' / ' + pn + ' 張' : pkd === 'char' ? '列表第 ' + pi + ' / ' + pn + ' 位' : pkd === 'cos' ? '列表第 ' + pi + ' / ' + pn + ' 件' : '列表第 ' + pi + ' / ' + pn + ' 項';   // 寫明是「列表裡的第幾張」，不跟卡片 ID 混在一起
      out.dbPickOpen = !!view;
      out.dbPickKind = view ? pkd || '' : ''; out.dbPickNavTop = out.dbPickNav && pkd !== 'char';   // 角色只留底部有頭像與名字的那一組
      out.dbPickPrevLbl = pkd === 'char' ? '上一位' : '上一筆'; out.dbPickNextLbl = pkd === 'char' ? '下一位' : '下一筆'; out.dbPickNavLbl = out.dbPickPrevLbl + '／' + out.dbPickNextLbl;
      out.dbPickListMts = pkd === 'ex' || pkd === 'live' ? 'sum' : 'more'; out.dbPickLq = !!(view && view.lqOn);   // 兌換所的清單、Live 的歌單就是主要內容，放在概要
      view = view || { title: '', sub: '', img: '', imgRatio: '1/1', wide: false, chips: [], rows: [], text: '', list: [], listTitle: '', colors: [] };
      view.chips = (view.chips || []).map(c => Object.assign({ fg: this.fgOn(c.bg), bd: 'transparent' }, c));
      out.dbPickIcs = view.liveIcs || '';   // Live 詳情：匯出開演時間到行事曆
      view.related = (view.related || []).map(r => Object.assign({ patchJson: JSON.stringify(r.patch || {}) }, r));
      view.list = (view.list || []).map(x => Object.assign({ go: '', patch: '', noGo: !x.go, cur: x.go ? 'pointer' : 'default' }, x));
      out.dbPickHasRelated = view.related.length > 0;
      out.dbPickHasActs = !!(view.acts && view.acts.length);
      out.dbPickView = view;
      const FAV_PAGE = { card: 'cards', char: 'chars', cos: 'costumes', fix: 'fixtures', mat: 'materials', comic: 'comics', live: 'lives' };
      const pk = s.dbPick || {};
      Object.assign(out, this.favOut('dbPick', pk.kind || '', pk.id != null ? pk.id : null, view.title + (view.titleTag || ''), FAV_PAGE[pk.kind] || s.page, pk.kind ? { dbPick: { kind: pk.kind, id: pk.id } } : null));
      // 家具：只有星號看不出收藏有什麼用，按鈕寫明「收藏（算材料）」
      out.dbPickFavLbl = view.favLbl ? (out.dbPickFavMark === '★' ? '已收藏' : '收藏（算材料）') : '';
      if (view.favLbl) out.dbPickFavTitle = out.dbPickFavMark === '★' ? '從收藏移除' : '加入收藏：素材頁會加總收藏家具的製作材料';
      out.dbPickFavW = view.favLbl ? 'auto' : ''; out.dbPickFavPad = view.favLbl ? '0 12px' : '';
      out.dbPickImgMax = view.imgMax || '100%';
      out.dbPickW = view.wide ? '680px' : '440px';
      out.dbPickImgAlt = view.imgAlt || ''; out.dbPickImgFit = view.imgFit || 'contain'; out.dbPickImgPad = view.imgFit === 'cover' ? '0' : '12px';
      view.imgTabs = (view.imgTabs || []).map(t => Object.assign(t, chip(t.on))); out.dbPickHasImgTabs = view.imgTabs.length > 0;
      out.dbPickHasImg = !!view.img; out.dbPickFull = view.imgFull || ''; out.dbPickHasChips = view.chips.length > 0; out.dbPickHasRows = view.rows.length > 0;
      out.dbPickHasText = !!view.text; out.dbPickHasList = view.list.length > 0 || !!view.listTitle; out.dbPickHasColors = (view.colors || []).length > 0;
      out.dbPickHasLink = !!view.link; out.dbPickLink = view.link || '#'; out.dbPickLinkLabel = view.linkLabel || '';
      out.dbPickListGrid = !!view.listGrid; out.dbPickListRows = !view.listGrid;
      out.dbPickHasLv = !!view.lv; out.dbPickLv = view.lv || { max: 1, cur: 1, label: '', perf: '', tech: '', stam: '', total: '', trained: '' };
      out.dbPickHasGo = !!view.goTo; out.dbPickGo = view.goTo || ''; out.dbPickGoLabel = view.goLabel || '';
      const BUILT_OF = { lives: 'lives', fixtures: 'fixtures', mstalk: 'mst', story: 'stories' };
      const bd = (s.built || {})[BUILT_OF[p]];
      // 公告其實是讀 GitHub 上的台服 master 快照，不是即時；載入失敗時不顯示
      out.dbBuilt = s.dbErr ? '' : bd ? '資料更新 ' + String(bd).slice(0, 10).replace(/-/g, '/') : p === 'news' ? '台服 master 快照' : (p === 'materials' || p === 'comics' ? '資料即時' : '')   // 角色資料是建置時的靜態檔，不寫「資料即時」;
      out.dbSkel = busy ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => ({ i })) : [];
      return out;
    },
    /* 家具詳情視窗的資料：家具圖鑑與豆森對話共用 */
    fixDetail(d, r) {
      const tagName = id => (d.tags[id] ? d.tags[id][0] : '');
      const genreOf = id => (d.genres.find(g => g[0] === id) || [])[1] || '';
      const subOf = id => (d.subs.find(g => g[0] === id) || [])[1] || '';
      const SITE = { any: '室內外皆可放', room: '只能放室內', home: '只能放室外' };
      return { related: [{ n: '會觸發的角色對話', p: 'mstalk', patch: { mstView: 'fix', dbq: r[1] } }, { n: '到素材頁算材料', p: 'materials', patch: { matType: 'mysekai', dbq: '' } }],
        favLbl: true,   // 收藏鈕帶文字：收藏的家具會在素材頁加總製作材料
        title: r[1], sub: genreOf(r[2]) + (subOf(r[3]) ? ' › ' + subOf(r[3]) : '') + ' · #' + r[0], img: this.fixImg(r), imgRatio: '1/1', wide: false,
        chips: r[4].map(tagName).filter(Boolean).map(n => ({ n, bg: 'var(--text-3)' })).concat([{ n: '尺寸 ' + r[5].join('×'), bg: 'var(--accent-deep)' }, { n: SITE[r[11]] || r[11], bg: 'var(--accent-deep)' }]).concat(r[13] ? [{ n: '生日派對家具', bg: '#e0508a' }] : []).concat(r[14] ? [{ n: '不用持有藍圖也能做', bg: '#2e7d32' }] : []),
        rows: [], text: r[8] || '', colors: (r[9] || []).map(c => ({ c })),
        // 每列可點：到素材頁打開那個素材（素材頁的 MySekai 素材 id 是 'k'＋編號）
        list: r[10].map(x => { const m = d.mats[x[0]] || ['素材 #' + x[0], '', '']; return { id: x[0], name: m[0], sub: '×' + x[1], img: m[1] ? this.ASSET + '/mysekai/thumbnail/material/' + m[1] + '.webp' : '', hasImg: !!m[1], go: 'materials', patch: JSON.stringify({ matType: 'mysekai', dbq: '', dbPick: { kind: 'mat', id: 'k' + x[0] } }) }; }),
        listTitle: r[10].length ? '製作所需素材' : (r[12] ? '' : '無法自行製作（活動、任務或商店取得）'), listGrid: false };
    },
    parseCardQuery(q) {
      const out = { unit: null, chars: [], attr: null, rar: null, sup: null, year: null, rest: [], tags: [] };
      const now = new Date().getFullYear();
      String(q || '').split(/\s+/).filter(Boolean).forEach(raw => {
        const tk = raw.toLowerCase();
        if (this.Q_UNIT[tk] != null) { out.unit = this.Q_UNIT[tk]; out.tags.push(this.UNITS[out.unit].n); return; }
        if (this.Q_CHAR[tk] != null) { out.chars.push(this.Q_CHAR[tk]); out.tags.push(this.charShort(this.Q_CHAR[tk]) || raw); return; }
        if (this.CHARA_ID[raw] != null) { out.chars.push(this.CHARA_ID[raw]); out.tags.push(raw); return; }
        if (this.Q_ATTR[tk] != null) { out.attr = this.Q_ATTR[tk]; out.tags.push(['帥氣', '快樂', '神秘', '可愛', '純真'][out.attr]); return; }
        if (this.Q_RAR[tk] != null) { out.rar = this.Q_RAR[tk]; out.tags.push(out.rar === 9 ? '生日卡' : '★' + out.rar); return; }
        if (this.Q_SUP[tk] != null) { out.sup = this.Q_SUP[tk]; out.tags.push(raw); return; }
        const ym = /^(20\d\d)年?$/.exec(tk); if (ym) { out.year = +ym[1]; out.tags.push(ym[1] + ' 年'); return; }
        if (tk === '今年') { out.year = now; out.tags.push(now + ' 年'); return; }
        if (tk === '去年') { out.year = now - 1; out.tags.push((now - 1) + ' 年'); return; }
        out.rest.push(raw);
      });
      return out;
    },
    ostToggle(id, shuffle) {
      const d = this.state.ost; if (!d) return;
      const list = this.ostList(); if (!list.length) return;
      const t = id ? list.find(x => x.id === id) || d.rows.find(x => x.id === id) : list[shuffle ? Math.floor(Math.random() * list.length) : 0];
      if (!t) return;
      if (this._audio && this.state.playAbn === t.abn) { this._audio.pause(); this.setState({ playAbn: '' }); return; }   // 同一首：暫停
      if (this._audio && !this.state.playAbn && this._cur && this._cur.abn === t.abn) { this._plCtl('toggle'); return; }   // 暫停中的同一首：繼續
      let q = list.includes(t) ? list.slice() : [t];
      if (shuffle) { const r = q.filter(x => x !== t); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } q = [t].concat(r); }   // 隨機播放：第一首也是隨機挑的
      this._queue = q; this._queueOrig = q.slice(); this._qIdx = q.indexOf(t);
      this.setState({ playerOn: true, playerMin: this.state.mobile ? true : this.state.playerMin });
      this._playSong(t); this._bumpQ && this._bumpQ();
    },
    /* 技能敘述：master 的樣板長 {{效果id;欄位}}，d=秒數、v=數值、e=同團加成、m=加成上限、c=角色名；
       少數技能（體力連動、角色等級連動、隨機成員）的欄位是編組時才算得出來的組合值，那些留成「…」並加註。 */
    /* 技能效果值（卡片清單的「技能效果」排序用）：技能滿級（Lv4）時，說明裡所有「％」前面的分數加成取最大值；
       有上限的（「最高可提升 m%」「上限為 x%」）算上限，也就是編組最理想時的數字。判定強化、體力恢復不是 % 的不算。 */
    skillMax(skill) {
      if (!skill) return 0;
      this._skMax = this._skMax || new Map();
      if (this._skMax.has(skill)) return this._skMax.get(skill);
      const tpl = String(skill[0] || ''), eff = skill[1] || {};
      let best = 0;
      for (const m of tpl.matchAll(/\{\{([\d,]+);([vm])\}\}\s*[%％]/g)) {
        let v = 0;
        for (const id of m[1].split(',')) {   // {{53,103;v}}：兩個效果相加（Bloom Fes：110% ＋角色等級最多 50%）
          const e = eff[id]; if (!e || !e.lv || !e.lv.length) continue;
          const row = e.lv[e.lv.length - 1] || {};
          const x = m[2] === 'm' ? (row.m != null ? row.m : e.m) : row.v;
          if (typeof x === 'number') v += x;
        }
        if (v > best) best = v;
      }
      this._skMax.set(skill, best);
      return best;
    },
    stVoice(i) {
      const rd = this.state.rd; if (!rd || !rd.lines) return;
      const ln = rd.lines[i]; if (!ln || !ln.voice) return;
      if (this.state.rdVoice === i) { this.stStopVoice(); return; }
      this.stStopVoice();
      try { this._killAudio(); this.setState({ playAbn: '' }); } catch (e) {}
      const a = new Audio(ln.voice);
      a.onended = () => { if (a === this._stA) this.setState({ rdVoice: -1 }); };
      a.onerror = () => { if (a === this._stA && a.error) { this._stA = null; this.setState({ rdVoice: -1 }); this._toast('語音無法載入'); } };
      this._stA = a; this.setState({ rdVoice: i });
      a.play().catch(() => { if (a === this._stA) { this._stA = null; this.setState({ rdVoice: -1 }); this._toast('語音無法播放'); } });
    },
    /* 原聲帶播放：獨立於歌曲播放器（那邊有交叉淡入淡出與佇列，BGM 不需要），同時只有一條在響 */
    /* 原聲帶改用主播放器：點哪一首，就把目前篩選出來的整個清單排進佇列從那首開始播（鎖定畫面、連續播放、上下首都跟歌曲一樣） */
    ostList() {
      const s = this.state, d = s.ost; if (!d) return [];
      let all = d.rows;
      if (s.ostCat) all = all.filter(x => x.cat === s.ostCat);
      if (s.ostCat === this.OST_EV && s.ostUnit) all = all.filter(x => x.unit === s.ostUnit);
      const q = this.zq(s.dbq); if (q) all = all.filter(x => this.zk(x.title).includes(q));
      return all;
    },
    /* 卡片查詢語法：搜尋框可以直接打「mmj 藍 限定 2025」這種組合，認得出的字當篩選、其餘當卡名關鍵字。
       團體：ln／mmj／vbs／ws／25／vs（含中日文別名）；角色：站內短名與常見羅馬拼音／縮寫；
       屬性：紅藍綠黃紫或 cute／cool／pure／happy／mysterious；稀有度：4／四星／★4／生日；
       來源：限定／常駐／fes／期間限定／聯動；年份：2025／2025年／今年／去年 */
    Q_UNIT: { ln: 'ln', leo: 'ln', leoneed: 'ln', 'leo/need': 'ln', mmj: 'mmj', more: 'mmj', morejump: 'mmj', vbs: 'vbs', vivid: 'vbs', vividbad: 'vbs', ws: 'wxs', wxs: 'wxs', wonder: 'wxs', wonderlands: 'wxs', 'ワンダショ': 'wxs', 'ニーゴ': 'n25', '25': 'n25', n25: 'n25', '25時': 'n25', niigo: 'n25', nightcord: 'n25', vs: 'vs', virtual: 'vs', 'v家': 'vs', 'vsinger': 'vs' },
    cardParamList(str) {
      if (!str) return [];
      const i = str.indexOf(':'), out = [+str.slice(0, i)];
      str.slice(i + 1).split(',').filter(Boolean).forEach(part => { const [d, n] = part.split('x'); for (let k = 0; k < (+n || 1); k++) out.push(out[out.length - 1] + +d); });
      return out;
    },
    /* 卡片各等級數值（data/card-params.js；tools/build-card-params.py 的「Lv1 值:差值[x次數],…」） */
    loadCardParams() {
      if (this.state.cardParams || this._cpP) return this._cpP;
      // dbVals 每次重畫都會呼叫：載入失敗後以前每一次重畫都重抓一次（斷線時停不下來），現在失敗後隔 10 秒才再試
      if (Date.now() - (this._cpFail || 0) < 10000) return null;
      this._cpP = import(scData(this.SRV === 'jp' ? 'card-params-jp.js' : 'card-params.js')).then(m => this.setState({ cardParams: m.CARD_PARAMS || {} })).catch(() => { this._cpP = null; this._cpFail = Date.now(); });
      return this._cpP;
    },
    /* 台詞搜尋的程式在 js/story-find.js，第一次按搜尋才載 */
    stFindRun(rows, q) {
      // 一定要用站根的絕對網址：這支是真正的 ES module，'./js/…' 會從 /js/ 算成 /js/js/story-find.js（2026/12 整個台詞搜尋 404）
      this.setState({ stFindRetry: false });
      return (this._stFindMod || (this._stFindMod = import(new URL('/js/story-find.js?v=6edded8234', location.origin).href).catch(e => { this._stFindMod = null; throw e; })))
        .then(m => m.stFindRun.call(this, rows, q), () => this.setState({ stFindRetry: true, stFindRes: null,
          stFindBusy: navigator.onLine === false ? '目前沒有網路連線（離線），連上網路後按「重試」。' : '台詞搜尋的程式檔載入失敗（可能是網站剛更新），按「重試」或重新整理頁面。' }));
    },
    Q_SUP: { '限定': [2, 3, 4, 5, 6], limited: [2, 3, 4, 5, 6], '常駐': [0], normal: [0], fes: [3, 4], 'フェス': [3, 4], '彩fes': [3], 'bfes': [4], '花fes': [4], '期間限定': [2], '聯動': [6], collab: [6], '團限': [5], '團體限定': [5] },
    // 團名跟歌曲頁、練歌房統一用同一套短名（全名在 UNITS[k].full）
    OST_UNIT: [['ln', 'Leo/need', '#4455dd'], ['mmj', 'MMJ', '#88dd44'], ['vbs', 'VBS', '#ee1166'], ['wxs', 'WxS', '#ff9900'], ['n25', '25時', '#884499'], ['vs', 'VS', '#33ccbb'], ['mix', '混合活動', '#7a86a8']],
    Q_ATTR: { '紅': 3, red: 3, cute: 3, '可愛': 3, '藍': 0, blue: 0, cool: 0, '帥氣': 0, '綠': 4, green: 4, pure: 4, '純真': 4, '黃': 1, yellow: 1, happy: 1, '快樂': 1, '紫': 2, purple: 2, mysterious: 2, '神秘': 2 },
    Q_RAR: { '4': 4, '四星': 4, '★4': 4, '4星': 4, '3': 3, '三星': 3, '★3': 3, '3星': 3, '2': 2, '二星': 2, '★2': 2, '1': 1, '一星': 1, '★1': 1, '生日': 9, bd: 9, birthday: 9, '生日卡': 9 },
    ostStop() { this._playerStop(); },
    pgDbVals(s, _L) {
      return {
        ...this.dbVals(s),
        onLoadMyMats: async () => {
          const id = String(this.state.pid || '').trim(); if (!/^\d{6,20}$/.test(id)) { this.setState({ myMatsMsg: '先在首頁綁定台服玩家 ID（要在 Haruki 工具箱上傳過並開公開 API）' }); return; }
          if (this.state.myMatsBusy) return; this.setState({ myMatsBusy: true, myMatsMsg: '讀取 Haruki 公開 suite…（約 8 MB）' });
          try { const u = this.hkNormalize(await this.hkPublic('suite', id, 'tw'), id); const m = {}; (u.userMysekaiMaterials || []).forEach(x => { m[+x.mysekaiMaterialId] = +x.quantity || 0; });
            this.setState({ myMats: m, myMatsBusy: false, myMatsMsg: '持有量已更新（' + Object.keys(m).length + ' 種）' }); }
          catch (e2) { this.setState({ myMatsBusy: false, myMatsMsg: '讀不到：' + ((e2 && e2.message) === 'not_public' ? '沒有公開 suite' : ((e2 && e2.message) || '')) }); }
        },
        onDbClearFilters: () => { const p = this.state.page, patch = { dbq: '', dbN: 48 }; (this.URL_KEYS[p] || []).forEach(k => { if (!/^(cdSort|stTab|stEvent|mstView)$/.test(k)) patch[k] = (this._urlDefaults || {})[k]; }); this.setState(patch); },
        /* 圖鑑類分頁共用：搜尋、篩選籤、顯示更多、詳情 */
        onDbField: e => this.setState({ dbq: e.target.value, dbN: 48 }),
        onDbChip: e => { const d = e.currentTarget.dataset; const patch = { [d.k]: d.num ? +d.v : d.v, dbN: 48 }; if (d.k === 'fixGenre') patch.fixSub = 0; if (d.k === 'cdUnit') patch.cdChar = 0; if (d.k === 'mstUnit') patch.mstChar = 0; this.setState(patch); },
        onMatUseMore: () => this.setState(st => { const id = (st.dbPick || {}).id, u = st.matUse; return { matUse: { id, n: (u && u.id === id ? u.n : 30) + 30 } }; }),
        onDbMore: () => this.setState(st => ({ dbN: (st.dbN || 48) + 48 })),
        onDbXf: () => this.setState(st => ({ dbXf: !st.dbXf })),
        onCdOwn: e => { e.stopPropagation(); const id = +e.currentTarget.dataset.id, o = this.ownSet(); if (!id) return; if (o.has(id)) o.delete(id); else o.add(id); this.ownSave(); },
        onDbPick: e => { const d = e.currentTarget.dataset; this.setState({ dbPick: { kind: d.kind, id: d.num ? +d.id : d.id } }); if (d.kind === 'card') { this.loadCardParams(); this.setState({ cardLv: 0 }); if (this.SRV !== 'jp') { this.loadEvInfo(); this.loadCostumes(); } } if (d.kind === 'char') this.loadCardX(); },   // 角色詳情的相關卡片要釋出日排序、標未上線
        /* 豆森對話：勾選／家具擁有紀錄 */
        onMstToggle: e => { const id = +e.currentTarget.dataset.id, d = Object.assign({}, this.state.mstDone || {}); if (d[id]) delete d[id]; else d[id] = 1; this.mstSave('mstDone', 'sekai-mst-done', d); },
        onMstOwn: e => { e.stopPropagation(); const id = +e.currentTarget.dataset.id, o = Object.assign({}, this.state.mstOwn || {}); if (o[id]) delete o[id]; else o[id] = 1; this.mstSave('mstOwn', 'sekai-mst-own', o); },
        onMstFix: e => { e.stopPropagation(); this.setState({ dbPick: { kind: 'fix', id: +e.currentTarget.dataset.id } }); },
        onMstDoneAll: e => {
          e.stopPropagation();
          const key = e.currentTarget.dataset.key, d = this.state.mst; if (!d || !key) return;
          const [k, v] = key.split(':'), done = Object.assign({}, this.state.mstDone || {});
          const ids = (this._mstFiltered || d.rows).filter(r => r[2].some(c => c[0] === k && String(c[1]) === v)).map(r => r[0]);
          const allDone = ids.every(i => done[i]), before = Object.assign({}, this.state.mstDone || {});
          ids.forEach(i => { if (allDone) delete done[i]; else done[i] = 1; });
          this.mstSave('mstDone', 'sekai-mst-done', done);
          // 一次改很多則，給 5 秒「復原」
          this._toastUndo(allDone ? '已取消 ' + ids.length + ' 則的勾選' : '已勾選 ' + ids.length + ' 則對話', () => this.mstSave('mstDone', 'sekai-mst-done', before));
        },
        onMstClear: () => { if (!confirm('清除這台裝置上「豆森對話」的全部勾選與家具擁有紀錄？')) return; const d0 = this.state.mstDone || {}, o0 = this.state.mstOwn || {}; this.mstSave('mstDone', 'sekai-mst-done', {}); this.mstSave('mstOwn', 'sekai-mst-own', {}); this._toastUndo('已清除', () => { this.mstSave('mstDone', 'sekai-mst-done', d0); this.mstSave('mstOwn', 'sekai-mst-own', o0); }, 8000); },
        /* 劇情閱讀器 */
        onStTab: e => this.setState({ stTab: e.currentTarget.dataset.v, stEvent: 0, dbq: '', dbN: 48, stFindRes: null, stFindBusy: '', stFindOpen: false, stEp: '', stL: -1 }),
        onStFindInput: e => this.setState({ stFindQ: e.currentTarget.value }),
        onStFindGo: () => this.state.stTab === 'find' && this.st2Find ? this.st2Find(this.state.stFindQ) : this.stFindRun(this._stFindRows || [], this.state.stFindQ),
        onStFindKey: e => { if (e.key === 'Enter') { const v = e.currentTarget.value; this.setState({ stFindQ: v }); if (this.state.stTab === 'find' && this.st2Find) this.st2Find(v); else this.stFindRun(this._stFindRows || [], v); } },
        onStEvent: e => this.setState({ stTab: 'event', stEvent: +e.currentTarget.dataset.id, dbq: '', stFindRes: null, stFindBusy: '', stFindOpen: false, stOlOpen: false, stEp: '', stL: -1 }),
        onStBack: () => this.setState({ stEvent: 0, stEp: '', stL: -1 }),
        onStFindTog: () => this.setState(st => ({ stFindOpen: !st.stFindOpen })),
        onStOl: () => this.setState(st => ({ stOlOpen: !st.stOlOpen })),
        onChIntro: e => { const k = e.currentTarget.dataset.k; this.setState(st => ({ chIn: Object.assign({}, st.chIn, { [k]: !(st.chIn || {})[k] }) })); },
        onExLq: e => { const q = e.target.value; this.setState(st => ({ exLq: { id: (st.dbPick || {}).id, q } })); },
        onStUnit: e => { const k = e.currentTarget.dataset.k; this.setState(s2 => ({ stUnitOpen: Object.assign({}, s2.stUnitOpen, { [k]: !(s2.stUnitOpen || {})[k] }) })); },
        onStOpen: e => {
          const d = e.currentTarget.dataset, k = d.kind;
          /* 劇本在 storage.sekai.best 是 .asset（內容是 JSON），不是 .json —— 2026-09-17 用 GitHub Runner 實測：
             event_story/{abn}/scenario/{sid}.asset、character/member/{abn}/{sid}.asset、scenario/profile/{sid}.asset 都是 200，
             同路徑換 .json 一律 404。目錄不加 _rip。 */
          this.stOpenRow({ kind: k, sid: d.sid, sid2: d.sid2, abn: d.abn, title: d.title, sub: d.sub, fut: !!d.fut }, d.line);
        },
        // 閱讀器底部的上一話／下一話
        onRdStep: e => { const rd = this.state.rd, nav = rd && rd.nav; if (!nav) return; const r = nav.rows[nav.i + (+e.currentTarget.dataset.d)]; if (r) this.stOpenRow(r, null, nav.rows); },
        onRdClose: () => { this.stStopVoice(); this.setState({ rd: null, stEp: '', stL: -1 }); },
        // 劇本載入失敗的「重試」：stLoad 用 this.state.rd !== rd 判斷是不是還在看這一話，所以要先換一個新的 rd 物件（err 清成空字串，跟 stOpen 一開始一樣）再抓
        onRdRetry: () => { const rd = this.state.rd; if (!rd || !rd.err) return; const n = Object.assign({}, rd, { err: '' }); this.setState({ rd: n }, () => this.stLoad(n)); },
        onRdVoice: e => this.stVoice(+e.currentTarget.dataset.i),
        onDbReload: () => { const p = this.state.page, k = this.DB_KEY[p]; if (!k) return; this.setState({ dbErr: '', [k]: null }, () => this.go(p)); },
        onOstPlay: e => this.ostToggle(+e.currentTarget.dataset.id),
        onOstAll: e => this.ostToggle(0, e.currentTarget.dataset.v === 'shuffle'),
        onOstStop: () => this.ostStop(),
        onFixCharTog: () => this.setState(st => ({ fixCharOpen: !(st.fixCharOpen || st.fixChar) })),
        ...(this.stxH ? this.stxH() : {}),
        ...(this.st2H ? this.st2H() : {}),
      };
    },
  };
}
