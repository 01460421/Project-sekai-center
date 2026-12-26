/* ---------- 右下角小窗 ----------
   - 主畫面是 PRO SEK“AI”（/prosekai?dock=1 的 iframe）：外殼、頁面工具與確認卡在 js/hidock.js，第一次打開才載。
     「給站長」的表單也在那個 iframe 裡（js/hifb.js）；這裡只留背景輪詢，右下角按鈕才亮得出未讀紅點。
   - 快速回答（次要入口）：站內即時回答，不經過 AI、不花額度、不用登入。先看是不是在問「現在」的事（當期活動、榜線、卡池、日服、語言），
     再到功能別名表（ALIASES，五百多條玩家用語）、頁面說明與教學大全裡找，給答案和「前往」按鈕；沒把握就說沒把握，交給 AI 或站長。
   這個檔案延後載入：開站閒下來時預載，app.js 的 loadHelp() 用 Object.assign(app, helpMembers.call(app)) 掛上。 */

const BOT_KEY = 'sekai-hp-bot', SEEN_KEY = 'sekai-hp-seen', TIP_KEY = 'sekai-hp-tip';

/* 正規化：全形轉半形、大小寫、去掉空白與常見標點（玩家打字不會照正式名稱打） */
export function hpNorm(t) {
  return String(t == null ? '' : t)
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
    .replace(/[\s・･·．.,，、!！?？~〜\-_'"「」『』（）()[\]：:;；/／]/g, '')
    .toLowerCase();
}
/* 比對分數：整段包含最高；否則用雙字組重疊（中文沒有空白，雙字組是最便宜又穩的切法） */
const FILLER = /請問|请问|想問|想问|我想知道|想知道|我想要|我想|我要|幫我|帮我|可以|怎麼|怎么|如何|哪裡|哪里|在哪|嗎|吗|呢|啊|吧|一下/g;
export function hpScore(q, key) {
  const a = hpNorm(q).replace(FILLER, '') || hpNorm(q), b = hpNorm(key);
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (b.length >= 2 && a.includes(b)) return 1.6 + Math.min(1, b.length / 8);
  if (a.length >= 2 && b.includes(a)) return 1.3 + Math.min(1, a.length / 8);
  const gram = s => { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
  const ga = gram(a), gb = gram(b);
  if (!ga.size || !gb.size) return 0;
  let n = 0; ga.forEach(x => { if (gb.has(x)) n++; });
  return n ? n / Math.sqrt(ga.size * gb.size) : 0;
}
/* 'calc（ctab=eff）'、'calc（ctab=gacha）／gachasim'、'dolls／deckpro' → { page, patch } */
export function hpTarget(t) {
  const first = String(t || '').split('／')[0];
  const m = first.match(/^([a-z_]+)(?:（([^）]*)）)?/i);
  if (!m) return null;
  const patch = {};
  (m[2] || '').split(/[，,]/).forEach(kv => { const p = kv.split('='); if (p.length === 2 && /^[a-zA-Z]+$/.test(p[0].trim())) patch[p[0].trim()] = p[1].trim(); });
  return { page: m[1], patch };
}

export function helpMembers() {
  return {
  hpInit() {
    let msgs = [];
    try { msgs = JSON.parse(sessionStorage.getItem(BOT_KEY) || '[]'); } catch (e) {}
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) {}
    this._hpSeen = seen && typeof seen === 'object' ? seen : {};
    /* 存的內容不是預期的形狀（壞掉、被別的版本寫過）時，以前 hpVals 讀 m.who 會丟例外、整個客服視窗畫不出來 */
    this.setState({ hpMsgs: Array.isArray(msgs) ? msgs.filter(m => m && typeof m === 'object' && typeof m.text === 'string').slice(-60) : [] });
    clearInterval(this._hpPoll);
    this._hpPoll = setInterval(() => this.hpPollTick(), 15000);
    setTimeout(() => this.hpLoadThreads(), 1500);
    /* 從小窗按登入會整頁離開；回來時把小窗打開（記號只用一次） */
    try { if (sessionStorage.getItem('hi-dock-open')) { sessionStorage.removeItem('hi-dock-open'); this.hpToggle(true); } } catch (e) {}
  },

  /* ---------- 開關 ---------- */
  hpToggle(open, tab) {
    const want = open === undefined ? !this.state.hpOpen || !!this.state.hpClosing : !!open;
    clearTimeout(this._hpCloseT);
    if (want) {
      try { localStorage.setItem(TIP_KEY, '1'); } catch (e) {}
      this.setState({ hpOpen: true, hpClosing: false, hpTip: false });
      this.hpSetTab(tab || 'ai');   // 每次打開都是 PRO SEK“AI”；⌘K 搜尋不到時交過來的問題指定 bot
      return;
    }
    if (!this.state.hpOpen) return;
    this.setState({ hpClosing: true });
    this._hpCloseT = setTimeout(() => this.setState({ hpOpen: false, hpClosing: false }), 230);
  },
  /* ai＝PRO SEK“AI”（js/hidock.js 畫）、bot＝快速回答（模板 m-helper.html 畫） */
  hpSetTab(t) {
    t = t === 'bot' ? 'bot' : 'ai';
    this.setState({ hpTab: t });
    if (t === 'ai') { this.hpDock(); return; }
    if (!(this.state.hpMsgs || []).length) this.hpGreet();
    this.hpScroll(true);
    setTimeout(() => { try { const el = document.querySelector('.hp-input'); if (el && !this.state.mobile) el.focus(); } catch (e) {} }, 320);
  },
  /* 載好 js/hidock.js 再做事；載不到就換成快速回答（那一頁不用另外載東西） */
  hpDock(fn) {
    return this.dockMod().then(d => { d.tick(); if (fn) fn(d); }, () => {
      this._toast('客服視窗載入失敗，請重新整理');
      if (this.state.hpOpen) this.hpSetTab('bot');
    });
  },
  /* 新訊息進來時捲到底；使用者自己往上捲在看舊訊息時不打擾（離底部超過 120px 就不捲） */
  hpScroll(force) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = document.querySelector('.hp-body');
      if (!el) return;
      if (force || el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTo({ top: el.scrollHeight, behavior: force ? 'auto' : 'smooth' });
    }));
  },

  /* ---------- 小幫手 ---------- */
  hpPush(m) {
    const msgs = (this.state.hpMsgs || []).concat([Object.assign({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), at: Date.now() }, m)]).slice(-60);
    this.setState({ hpMsgs: msgs });
    try { sessionStorage.setItem(BOT_KEY, JSON.stringify(msgs)); } catch (e) {}
    this.hpScroll();
  },
  /* 模擬打字：字越多等越久，但最多 1.3 秒 —— 夠像人在回，又不會讓人覺得慢 */
  hpReply(m) {
    const len = String(m.text || '').length;
    const wait = Math.max(420, Math.min(1300, 320 + len * 11));
    /* 連問好幾題時一題一題回，不會後面的把前面的蓋掉 */
    this._hpQ = (this._hpQ || Promise.resolve()).then(() => new Promise(done => {
      this.setState({ hpTyping: true });
      this.hpScroll();
      setTimeout(() => { this.setState({ hpTyping: false }); this.hpPush(Object.assign({ who: 'bot' }, m)); done(); }, wait);
    }));
  },
  hpGreet() {
    const h = new Date().getHours();
    const hi = h < 5 ? '夜深了，辛苦了' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚上好';
    const P = this.PAGES[this.state.page] || this.PAGES.home;
    const me = this.state.me;
    const name = me && me.name ? '，' + me.name : '';
    const where = this.state.page && this.state.page !== 'home' ? '你現在在「' + P[0] + '」。' : '';
    this.hpPush({ who: 'bot', text: hi + name + '！' + where + '\n這裡是快速回答：找功能、查現在的活動與榜線，直接打字就好，不用登入，也不使用 AI 額度。要算東西、做規劃，或處理目前這一頁，請用 PRO SEK“AI”。',
      acts: [] });   // 建議問題只放輸入框上方那一排（hpSugg），歡迎訊息不再重複一組
  },
  /* 依目前頁面給幾個常見的問題 */
  hpCtxActs() {
    const p = this.state.page, jp = this.SRV === 'jp';
    const by = {
      rank: [['現在 T100 多少', 'ask'], ['榜線預測怎麼看', 'ask']], home: [['現在的活動', 'ask'], ['現在 T1000 多少', 'ask']],
      calc: [['跑哪首歌最快', 'ask'], ['活動 P怎麼算', 'ask']], cards: [['怎麼篩選卡片', 'ask'], ['收集率在哪裡', 'ask']],
      haruki: [['怎麼匯入 Haruki 資料', 'ask'], ['組卡推薦怎麼用', 'ask']], gacha: [['現在有哪些卡池', 'ask'], ['抽卡天井', 'ask']],
      account: [['帳號需要審核嗎', 'ask'], ['AI 額度怎麼算', 'ask']], jpnow: [['日服現在的活動', 'ask'], ['日服 T100', 'ask']],
    };
    const base = (by[p] || by.home).map(([l, k]) => ({ l, k, a: l }));
    return base.concat([{ l: jp ? '切回台服' : '切到日服', k: 'srv', a: jp ? 'tw' : 'jp' }, { l: '給站長', k: 'tab', a: 'msg' }]);
  },
  hpIndex() {
    if (this._hpIdx && this._hpIdxN === (this.state.tutQA || []).length) return this._hpIdx;
    const idx = [];
    (this.ALIASES || []).forEach(r => {
      const tg = hpTarget(r[2]);
      if (!tg || !this.PAGES[tg.page]) return;
      idx.push({ kind: 'feat', title: String(r[0]).replace(/（[^）]*sort_by[^）]*）/, ''), page: tg.page, patch: tg.patch, keys: [r[0]].concat(String(r[3] || '').split('|').filter(Boolean)) });
    });
    Object.keys(this.PAGES).forEach(k => {
      if (/^hub/.test(k)) return;
      const P = this.PAGES[k];
      idx.push({ kind: 'page', title: P[0], sub: P[1], page: k, patch: {}, keys: [P[0], P[1]] });
    });
    (this.state.tutQA || []).forEach((t, i) => {
      const txt = String(t.a || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      idx.push({ kind: 'tut', title: t.q, text: txt, i, keys: [t.q] });
    });
    this._hpIdx = idx; this._hpIdxN = (this.state.tutQA || []).length;
    return idx;
  },
  hpSearch(q) {
    const idx = this.hpIndex();
    const scored = [];
    for (const e of idx) {
      let best = 0;
      for (const k of e.keys) { const v = hpScore(q, k); if (v > best) best = v; if (best >= 3) break; }
      if (e.kind === 'page' && e.sub) best = Math.max(best, hpScore(q, e.sub) * 0.7);
      if (best >= 0.34) scored.push([best, e]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const feats = [], seen = new Set();
    for (const [v, e] of scored) {
      if (e.kind === 'tut') continue;
      const key = e.page + JSON.stringify(e.patch);
      if (seen.has(key)) continue;
      seen.add(key);
      feats.push({ v, e });
      if (feats.length >= 3) break;
    }
    const tut = scored.find(([, e]) => e.kind === 'tut');
    return { feats, tut: tut ? { v: tut[0], e: tut[1] } : null, top: scored.length ? scored[0][0] : 0 };
  },
  /* 「現在」的事：當期活動、榜線、卡池、日服、語言、帳號與額度 */
  hpIntent(q) {
    const n = hpNorm(q), jp = this.SRV === 'jp' || /日服|日版|日本/.test(q);
    const pad = v => String(v).padStart(2, '0');
    const fdt = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    if (/^(hi|hello|hey|嗨|哈囉|哈啰|你好|您好|安安|在嗎|在吗)/.test(n)) return { text: '嗨！想找什麼都可以直接問我，例如「現在 T1000 多少」「跑哪首最快」「怎麼匯入 Haruki」。', acts: this.hpCtxActs() };
    if (/謝謝|感謝|謝啦|thx|thanks|3q|感恩/.test(n)) return { text: '不客氣！還有其他想問的隨時找我。', acts: [] };
    if (/簡體|简体|簡中|简中|english|英文|日文|日本語|日本语|語言|语言|繁體|繁中/.test(n)) {
      return { text: '介面語言可以在右上角的「伺服器 · 語言」切換，也可以直接按下面：簡體中文是整站轉換；英文與日文目前翻譯介面與主要頁面。',
        acts: [['繁體中文', 'zh-TW'], ['简体中文', 'zh-CN'], ['English', 'en'], ['日本語', 'ja']].map(([l, a]) => ({ l, k: 'lang', a })) };
    }
    if (/客服|回報|回报|建議|建议|bug|錯誤|错误|壞掉|坏掉|故障|意見|意见|反映|omega|站長|站长|聯絡|联络|聯繫|联系/.test(n)) {
      return { text: '可以寫給站長：選個分類、描述一下狀況（在哪一頁、看到什麼）。不使用 AI 額度；有回覆時右下角會亮紅點。', acts: [{ l: '給站長', k: 'tab', a: 'msg' }] };
    }
    if (/審核|审核|核准|帳號|账号|登入|登录|註冊|注册/.test(n)) {
      const me = this.state.me;
      const st = !me ? '你目前沒有登入。' : me.status === 'rejected' ? '這個帳號已停權，有疑問可以問站長。' : '你已登入，站上功能都能用。';
      return { text: st + '\n登入用 Google 或 Discord；不需要審核，登入後設定與持卡會雲端同步，也能用偵測訂閱。', acts: [{ l: '我的帳號', k: 'go', a: 'account' }].concat(me ? [{ l: '給站長', k: 'tab', a: 'msg' }] : this.hpLoginActs()) };
    }
    if (/^(ai|助手|額度|额度)|ai助手|ai額度|問ai|问ai/.test(n)) {
      return { text: 'PRO SEK“AI”會自己查站上的資料（榜線、卡池、你的卡、教學）再回答，也能看目前這一頁、幫你操作。剩下的額度寫在它的畫面裡；用完時，快速回答還是能用。', acts: [{ l: '打開 PRO SEK“AI”', k: 'tab', a: 'ai' }] };
    }
    if (/切到日服|切換日服|切换日服|日服模式|看日服|切回台服|台服模式/.test(n)) {
      const toJp = !/台服/.test(n);
      return { text: toJp ? '切到日服後，首頁會變成日服現況，排名、卡片與圖鑑改用日服資料；只有台服資料的頁面會在上方提示。' : '切回台服會重新載入頁面。', acts: [{ l: toJp ? '切到日服' : '切回台服', k: 'srv', a: toJp ? 'jp' : 'tw' }].concat(toJp ? [{ l: '只看日服現況', k: 'go', a: 'jpnow' }] : []) };
    }
    const tier = (() => { const m = n.match(/t(\d{1,6})|前(\d{1,6})名?|(\d{1,6})名/); return m ? +(m[1] || m[2] || m[3]) : (/前百/.test(n) ? 100 : 0); })();
    const how = /怎麼|怎么|如何|是什麼|是什么|教學|教学|預測|预测|規則|规则|意思/.test(n);   // 問「怎麼看」的交給下面的搜尋
    if (!how && (tier || /榜線|榜线|線多少|线多少|分數線|分数线|排名|名次/.test(n))) {
      const s = this.state;
      const brd = jp ? (this.SRV === 'jp' ? s.borders : s.jnBrd) : s.borders, top = jp ? (this.SRV === 'jp' ? s.live : s.jnLive) : s.live;
      if (jp && this.SRV !== 'jp' && !s.jnLive) { this.loadJpNow(); }
      const rows = this.bordersOf(brd), tops = this.ranksOf(top);
      const pick = r => (r <= 100 ? tops.find(x => x.rank === r) : null) || rows.find(x => x.rank === r);
      const want = tier ? [tier] : [100, 1000, 5000, 10000];
      const got = want.map(r => [r, pick(r)]).filter(x => x[1] && x[1].score != null);
      const ev = this.eventOf(top || brd || {});
      if (!got.length) return { text: (tier ? 'T' + tier + ' ' : '') + '的即時資料我這邊還沒拿到（或那個名次沒有公開的線）。到排名頁看最新的：', acts: [{ l: '活動排名', k: 'go', a: 'rank' }, { l: '榜線預測', k: 'go', a: 'analysis' }] };
      return { text: (jp ? '日服' : '台服') + (ev.name ? '「' + ev.name + '」' : '當期') + '現在的分數線：\n' + got.map(([r, x]) => 'T' + this.n(r) + '　' + this.n(x.score)).join('\n') + '\n要看走勢、時速和終線預測，往下點：',
        acts: [{ l: '活動排名', k: 'go', a: 'rank' }].concat(jp ? [{ l: '日服現況', k: 'go', a: 'jpnow' }] : [{ l: '榜線預測', k: 'go', a: 'analysis' }]) };
    }
    if (/現在.*活動|现在.*活动|當期|当期|這期|这期|本期|活動.*(結束|结束|倒數|倒数|剩)|倒數|倒数|還剩|还剩|什麼活動|什么活动/.test(n)) {
      if (jp) {
        const D = this.hpJpData();
        if (!D) return { text: '日服資料這次沒載到，直接看日服現況：', acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
        if (/下一期|下期|下個|下个|下一個|下一个|接下來|接下来|之後|之后|未來|未来/.test(n)) return this.hpJpAnswer('next', D);
        const now = Date.now(), cur = (D.events || []).filter(e => e[4] <= now && now < e[6]).sort((a, b) => b[4] - a[4])[0];
        if (!cur) return { text: '日服現在是活動之間的空檔。', acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
        return { text: '日服第 ' + cur[0] + ' 期「' + cur[1] + '」' + (now < cur[5] ? '進行中，' + fdt(cur[5]) + ' 結算（還有 ' + this.dur(cur[5] - now) + '）。' : '已結算，等待公布結果。'), acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }, { l: '日服排名', k: 'go', a: 'rank' }] };
      }
      const ck = this.eventClock(), ev = this.eventOf(this.state.live);
      if (!ck || !ev.name) return { text: '當期活動的資料還在載入，或現在是活動之間的空檔。', acts: [{ l: '活動總覽', k: 'go', a: 'event' }] };
      return { text: '台服第 ' + ev.id + ' 期「' + ev.name + '」' + (ck.leftH > 0 ? '進行中，' + fdt(ck.en) + ' 結算，還有 ' + this.dur(ck.en - Date.now()) + '（進度 ' + Math.round(ck.frac * 100) + '%）。' : '已結算。'),
        acts: [{ l: '活動總覽', k: 'go', a: 'event' }, { l: '活動排名', k: 'go', a: 'rank' }, { l: '這期的活動資料', k: 'go', a: 'evinfo' }] };
    }
    if (/(現在|现在|目前|開放|开放|有哪些).*(卡池|池)|卡池.*(現在|现在|開放|开放|有哪些)|^卡池$/.test(n)) {
      if (jp) return this.hpJpGachas();
      const t = new Date(), ymd = t.getFullYear() + '/' + pad(t.getMonth() + 1) + '/' + pad(t.getDate());
      const open = (this.state.gachas || []).filter(g => g.s <= ymd && ymd <= g.e && !/常駐/.test(g.t || '')).slice(0, 6);
      if (!open.length) return { text: '卡池資料還在載入，直接看卡池列表：', acts: [{ l: '卡池列表', k: 'go', a: 'gacha' }] };
      return { text: '台服現在開放的卡池（預測時間）：\n' + open.map(g => ' · ' + g.n + '（到 ' + g.e.slice(5) + '）').join('\n'), acts: [{ l: '卡池列表', k: 'go', a: 'gacha' }, { l: '抽卡模擬', k: 'go', a: 'gachasim' }] };
    }
    if (jp) {
      const D = this.hpJpData();
      const kind = /卡池|池子|抽卡|轉蛋|转蛋|扭蛋|ガチャ|gacha/.test(n) ? 'gacha'
        : /新曲|新歌|歌曲|曲子|樂曲|乐曲|新譜|新谱/.test(n) ? 'songs'
        : /下一期|下期|下個活動|下个活动|下一個活動|下一个活动|接下來|接下来|之後|之后|未來|未来|預定|预定|排程/.test(n) ? 'next'
        : /公告|消息|新聞|新闻|news|情報|情报|お知らせ|預告|预告|直播|放送局/.test(n) ? 'news'
        : /版本|version/.test(n) ? 'ver'
        : /最新|消息|情報|情报|資訊|资讯|新聞|新闻|news|公告|近況|近况|現況|现况|有什麼新|有什么新|更新|總覽|总览|現在|现在|目前|如何|怎樣|怎样|^(日服|日版|日本服?)$/.test(n) ? 'all' : '';
      if (kind) {
        if (!D) return { text: '日服資料這次沒載到，直接看日服現況：', acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
        return kind === 'gacha' ? this.hpJpGachas() : this.hpJpAnswer(kind, D);
      }
    }
    return null;
  },
  /* ---------- 日服現況（data/jp-now.js）---------- */
  hpJpData() { return this.state.jpNow || this._hpJp || null; },
  hpJpName(id) { const c = (this._hpChars || this.state.rateChars || []).find(x => x[0] === id); return c ? c[1] : '#' + id; },
  hpJpAnswer(kind, D) {
    const now = Date.now(), pad = v => String(v).padStart(2, '0');
    const fdt = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const fd = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); };
    const EVN = { marathon: '馬拉松', cheerful_carnival: '嘉年華', world_bloom: 'World Link' };
    const evs = (D.events || []).slice().sort((a, b) => a[4] - b[4]);
    const cur = evs.filter(e => e[4] <= now && now < e[6]).pop();
    const next = evs.filter(e => e[4] > now);
    const attr = k => (this.SM_ATTR[k] || [k || ''])[0];
    const evLine = e => '第 ' + e[0] + ' 期「' + e[1] + '」' + (EVN[e[2]] || e[2]) + (e[8] ? ' · 加成' + attr(e[8]) : '');
    const curLine = e => evLine(e) + (now < e[5] ? '，' + fdt(e[5]) + ' 結算（還有 ' + this.dur(e[5] - now) + '）' : '，已結算、等待公布結果');
    const songs = (D.songs || []).slice(0, 5);
    const songLine = m => '「' + m[1] + '」' + (m[3] && m[3] !== '-' ? '（' + m[3] + '）' : '') + (m[4] > now ? '　' + fd(m[4]) + ' 公開' : '　' + fd(m[4]) + ' 已公開');
    const ver = D.ver || {};   // 資料少了 ver 時不要整題答不出來
    const built = '（日服 v' + (ver.app || '?') + '，資料整理於 ' + fd(D.built) + '，時間是你裝置的時區）';
    const go = [{ l: '日服現況', k: 'go', a: 'jpnow' }];
    const ai = q => [{ l: '問 PRO SEK“AI”', k: 'ai', a: q }];
    const news = this._hpJpNews || [];
    const TAG = { event: '活動', gacha: '卡池', music: '樂曲', campaign: '活動宣傳', information: '公告', bug: '不具合', update: '更新' };
    const newsLine = x => fd(x.s) + (TAG[x.tag] ? '［' + TAG[x.tag] + '］' : '　') + x.t;
    if (kind === 'news') {
      if (!news.length) return { text: '日服的遊戲內公告這次沒抓到，看日服官方 NEWS：', acts: [{ l: '日服官方 NEWS', k: 'open', a: 'https://pjsekai.sega.jp/news/index.html' }].concat(ai('日服最新的公告有哪些？')) };
      return { text: '日服最新的遊戲內公告（日文原文）：\n' + news.slice(0, 6).map(x => ' · ' + newsLine(x)).join('\n') + '\n要中文翻譯與重點整理，可以問 PRO SEK“AI”。',
        acts: news.slice(0, 3).filter(x => x.url).map(x => ({ l: x.t.length > 18 ? x.t.slice(0, 18) + '…' : x.t, k: 'open', a: x.url })).concat(ai('幫我翻譯整理日服最新的公告')) };
    }
    if (kind === 'ver') return { text: '日服現在是 v' + (ver.app || '?') + '（資料版本 ' + (ver.data || '?') + '）。', acts: go };
    if (kind === 'songs') {
      if (!songs.length) return { text: '日服新曲的資料是空的，直接看日服現況：', acts: go };
      return { text: '日服最近的新曲（新到舊）：\n' + songs.map(m => ' · ' + songLine(m)).join('\n') + '\n' + built, acts: go.concat([{ l: '樂曲資料庫', k: 'go', a: 'songs' }]) };
    }
    if (kind === 'next') {
      if (!next.length) return { text: '日服 master 裡還沒排下一期活動' + (cur ? '；目前是' + curLine(cur) : '') + '。', acts: go.concat([{ l: '排程預測', k: 'go', a: 'sched' }]) };
      return { text: '日服接下來的活動：\n' + next.slice(0, 3).map(e => ' · ' + evLine(e) + '，' + fdt(e[4]) + ' 開始').join('\n') + '\n更後面的日服還沒公布。' + built,
        acts: go.concat([{ l: '排程預測', k: 'go', a: 'sched' }]) };
    }
    const g = this.hpJpGachas(true);
    const lines = [];
    if (cur) lines.push(' · 活動：' + curLine(cur));
    else lines.push(' · 活動：現在是活動之間的空檔');
    if (next.length) lines.push(' · 下一期：' + evLine(next[0]) + '，' + fdt(next[0][4]) + ' 開始');
    if (g) lines.push(' · 卡池：' + g);
    if (songs.length) lines.push(' · 新曲：' + songs.slice(0, 2).map(songLine).join('、'));
    if (news.length) lines.push(' · 最新公告：' + news.slice(0, 3).map(x => fd(x.s) + ' ' + x.t).join('／'));
    return { text: '日服現在的狀況：\n' + lines.join('\n') + '\n' + built + '\n遊戲內公告的翻譯可以問 PRO SEK“AI”。', acts: go.concat(ai('日服最新的公告有哪些？')) };
  },
  /* 開放中的日服卡池與 PU；short=true 回一行給總覽用 */
  hpJpGachas(short) {
    const D = this.hpJpData();
    if (!D) return short ? '' : { text: '日服資料這次沒載到，直接看日服現況：', acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
    const now = Date.now(), pad = v => String(v).padStart(2, '0');
    const fdt = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const pu = g => [...new Set((g[6] || []).filter(c => c[2] >= 4).map(c => this.hpJpName(c[1]) + (c[2] === 9 ? '（生日）' : '★' + c[2])))].slice(0, 4).join('、');
    const ga = (D.gachas || []).filter(g => g[3] <= now && now < g[4]).sort((a, b) => (b[2] === 'ceil') - (a[2] === 'ceil') || a[4] - b[4]);
    const soon = (D.gachas || []).filter(g => g[3] > now).sort((a, b) => a[3] - b[3]);
    if (short) return ga.length ? ga.slice(0, 2).map(g => '「' + g[1] + '」到 ' + fdt(g[4])).join('、') : '';
    if (!ga.length && !soon.length) return { text: '日服現在沒有限定池開放（常駐池不列）。', acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
    const row = g => ' · 「' + g[1] + '」' + fdt(g[3]) + ' – ' + fdt(g[4]) + (pu(g) ? '\n　PU：' + pu(g) : '');
    return { text: (ga.length ? '日服開放中的卡池：\n' + ga.slice(0, 5).map(row).join('\n') : '日服現在沒有限定池開放。')
      + (soon.length ? '\n即將開放：\n' + soon.slice(0, 3).map(row).join('\n') : '') + '\n（時間是你裝置的時區）',
      acts: [{ l: '日服現況', k: 'go', a: 'jpnow' }] };
  },
  hpLoginActs() {
    const back = '/app.html?page=' + (this.state.page || 'home') + (this.SRV === 'jp' ? '&srv=jp' : '');
    return [{ l: '用 Google 登入', k: 'url', a: this.GAMES_API + '/auth/google?r=' + encodeURIComponent(back) },
            { l: '用 Discord 登入', k: 'url', a: this.GAMES_API + '/auth/discord?r=' + encodeURIComponent(back) }];
  },
  hpAnswer(q) {
    const it = this.hpIntent(q);
    if (it) return it;
    const r = this.hpSearch(q);
    const acts = r.feats.map(({ e }) => ({ l: e.title.length > 22 ? (this.PAGES[e.page] || [e.title])[0] : e.title, k: 'go', a: e.page + (Object.keys(e.patch || {}).length ? '|' + JSON.stringify(e.patch) : '') }));
    const sure = r.top >= 1.2;
    if (r.tut && r.tut.v >= 1.1) {
      const t = r.tut.e, txt = t.text.length > 150 ? t.text.slice(0, 150) + '…' : t.text;
      return { text: '教學大全裡有一則「' + t.title + '」：\n' + txt, acts: [{ l: '看完整教學', k: 'tut', a: String(t.i) }].concat(acts.slice(0, 2)) };
    }
    if (acts.length && sure) {
      const f = r.feats[0].e;
      return { text: '你要找的應該是「' + (this.PAGES[f.page] || [f.title])[0] + '」' + (f.kind === 'feat' && f.title !== (this.PAGES[f.page] || [])[0] ? '裡的「' + f.title + '」' : '') + '。' + (acts.length > 1 ? '也可能是下面這幾個：' : ''), acts };
    }
    if (acts.length) return { text: '我不太確定你要的是哪一個，最接近的是這幾個：', acts: acts.concat([{ l: '問 PRO SEK“AI”', k: 'ai', a: q }]) };
    return { text: '快速回答裡沒有這一題。可以問 PRO SEK“AI”，或寫給站長。',
      acts: [{ l: '問 PRO SEK“AI”', k: 'ai', a: q }, { l: '給站長', k: 'tab', a: 'msg' }] };
  },
  async hpAsk(text) {
    const q = String(text || '').trim();
    if (!q) return;
    this.hpPush({ who: 'me', text: q });
    this.setState({ hpText: '' });
    /* 連問時回答的順序要跟問的順序一樣：日服的題目要先等資料（最多幾秒），緊接著問的一般題目不用等，以前會先答後面那題。
       每一題排在上一題後面處理；這條鏈不會 reject（一題出錯不擋後面的） */
    return this._hpAskQ = (this._hpAskQ || Promise.resolve()).then(() => this.hpAskRun(q)).catch(() => {});
  },
  async hpAskRun(q) {
    /* 問日服的事：先等日服現況與角色名載好再答（以前回「正在載入，再問一次」，看起來像不知道） */
    if (this.SRV === 'jp' || /日服|日版|日本/.test(q)) {
      /* 這兩個是動態 import，自己沒有逾時；現在題目是排隊回答的，連線卡住時後面每一題（連一般題目）都會被擋住。
         各等最多 8 秒，等不到就照「資料沒載到」回答（之後載到了下一題照樣用得到） */
      const cap = p => Promise.race([p, new Promise(r => setTimeout(r, 8000))]);
      try { if (!this.state.jpNow && !this._hpJp) this._hpJp = await cap(this.loadJpNow()); } catch (e) {}
      try { if (!this._hpChars) { const m = await cap(import(scData(this.SRV === 'jp' ? 'cards-index-jp.js' : 'cards-index.js'))); if (m) this._hpChars = m.CHARAS || []; } } catch (e) {}
      /* 日服遊戲內公告：下一期活動、新卡池常常先出現在這裡（master 要等更新才有）；十分鐘內不重抓 */
      /* 連問兩題共用同一次請求；抓不到（逾時、被擋）一分鐘內不再抓——以前每問一題都重抓，每題都多等 5 秒才回 */
      if (!this._hpJpNewsP && (!this._hpJpNewsAt || Date.now() - this._hpJpNewsAt > 600000)) {
        const ctl = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) {} }, 5000);   // 舊 Safari 沒有 AbortSignal.timeout
        this._hpJpNewsP = fetch(this.JP_MASTER + '/userInformations.json', ctl ? { signal: ctl.signal } : undefined).then(r => r.ok ? r.json() : null).catch(() => null).then(u => {
          clearTimeout(tm); this._hpJpNewsP = null;
          const now = Date.now();
          this._hpJpNewsAt = now - 540000;
          if (!Array.isArray(u)) return;
          try {
            this._hpJpNews = u.filter(x => x && x.title && (x.startAt || 0) <= now).sort((a, b) => (b.startAt || 0) - (a.startAt || 0) || b.id - a.id).slice(0, 12)
              .map(x => ({ t: String(x.title), s: x.startAt || 0, tag: x.informationTag || '',
                url: /^https?:/.test(x.path || '') ? x.path : x.path ? 'https://production-web.sekai.colorfulpalette.org/' + String(x.path).replace(/^\/+/, '') : '' }));
            this._hpJpNewsAt = now;
          } catch (e) {}
        });
      }
      if (this._hpJpNewsP) await this._hpJpNewsP;
    }
    let ans;
    try { ans = this.hpAnswer(q); } catch (e) { ans = { text: '我這邊出了點狀況，再問一次看看？', acts: [] }; }
    this.hpReply(ans);
  },
  hpAct(k, a, label) {
    if (k === 'ask') { this.hpAsk(a); return; }
    if (k === 'go') {
      const s0 = String(a), cut = s0.indexOf('|'), page = cut < 0 ? s0 : s0.slice(0, cut), pj = cut < 0 ? '' : s0.slice(cut + 1);   // 只切第一個 |：JSON 的值裡也可能有 |
      let patch = {}; try { patch = pj ? JSON.parse(pj) : {}; } catch (e) {}
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) patch = {};
      this.go(page);
      if (Object.keys(patch).length) this.setState(patch);
      if (this.state.mobile) this.hpToggle(false);
      return;
    }
    if (k === 'tut') {
      const t = (this.state.tutQA || [])[+a];
      this.go('tut');
      if (t) this.setState({ tq: t.q, tcat: 'all', tOpen: { [t.cat + '::' + t.q]: 1 } });
      if (this.state.mobile) this.hpToggle(false);
      return;
    }
    if (k === 'srv') { this.setSrv(a); return; }
    if (k === 'lang') { this.setLang(a); this.hpReply({ text: a === 'zh-TW' ? '換回繁體中文了。' : '好了，換過去了。想再換可以按右上角的「伺服器 · 語言」。' }); return; }
    /* 問題放進輸入框當草稿，由使用者自己送出（送出要花額度） */
    if (k === 'tab' || k === 'ai') { this.setState({ hpTab: 'ai' }); this.hpDock(d => { if (k === 'ai') d.ask(a); else d.view(a === 'msg' ? 'fb' : 'chat'); }); return; }
    /* 按鈕的內容存在 sessionStorage、公告連結來自外部資料：只放行本站登入網址與 http(s) 連結 */
    if (k === 'url') { if (String(a).indexOf(this.GAMES_API + '/auth/') === 0) location.href = a; return; }
    if (k === 'open') { try { if (/^https?:\/\//i.test(a)) window.open(a, '_blank', 'noopener'); } catch (e) {} return; }
    if (k === 'clear') { this.setState({ hpMsgs: [] }); try { sessionStorage.removeItem(BOT_KEY); } catch (e) {} this.hpGreet(); }
  },

  /* ---------- 給站長（kind=support）的未讀 ----------
     讀、寫都在小窗裡（js/hifb.js）；這裡每 90 秒看一次有沒有新回覆，關著小窗也會亮紅點 */
  async hpLoadThreads() {
    if (!this.state.me) { if (this.state.hpUnread) this.setState({ hpUnread: 0 }); return; }
    try {
      const d = await this.api('/api/qa?kind=support', { timeout: 20000 });   // 背景輪詢：不要用預設的 240 秒卡著
      const list = (d && Array.isArray(d.threads)) ? d.threads : [];
      this.setState({ hpUnread: list.filter(t => (t.reply_count || 0) > ((this._hpSeen || {})[t.id] || 0)).length });
    } catch (e) {}   // 背景輪詢，讀不到就等下一次
  },
  /* 小窗裡讀過了：已讀數寫在 localStorage，重讀再算一次 */
  hpSeenSync() {
    try { const j = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); if (j && typeof j === 'object') this._hpSeen = j; } catch (e) {}
    return this.hpLoadThreads();
  },
  hpPollTick() {
    if (document.hidden || !this.state.me) return;
    this._hpPollN = (this._hpPollN || 0) + 1;
    if (this._hpPollN % 6 === 0) this.hpLoadThreads();
  },

  /* ---------- 畫面 ---------- */
  hpVals(s) {
    const open = !!s.hpOpen, bot = s.hpTab === 'bot';
    const unread = s.hpUnread || 0;
    const mob = !!s.mobile;
    const base = this.hpBase(s);
    const tm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const out = Object.assign(base, {
      hpOpen: open, hpPanel: open, hpScrimDisplay: mob ? 'block' : 'none', hpMobOpen: mob && open, hpState: s.hpClosing ? 'closing' : (open ? 'open' : 'closed'),
      hpBadgeOn: unread > 0, hpBadge: unread > 9 ? '9+' : String(unread),
      hpTipOn: !!s.hpTip && !open, hpTipText: s.hpTipText || '需要幫忙嗎？找功能、查榜線，問我就好',
      hpPanelBottom: mob ? '0px' : 'calc(' + base.hpFabBottom + ' + 70px)',
      hpIsBot: bot, hpText: s.hpText || '',
      onHpClose: () => this.hpToggle(false),
      onHpTab: e => this.hpSetTab(e.currentTarget.dataset.v),
      onHpAct: e => { const d = e.currentTarget.dataset; this.hpAct(d.k, d.a, d.l); },
      onHpTipClose: e => { if (e) e.stopPropagation(); this.setState({ hpTip: false }); try { localStorage.setItem(TIP_KEY, '1'); } catch (er) {} },
    });
    if (open) out.hpFabLabel = '關閉小窗';
    if (!open || !bot) return out;
    out.hpBotMsgs = (s.hpMsgs || []).map((m, i, arr) => ({
      id: m.id, me: m.who === 'me', bot: m.who !== 'me', text: m.text, t: tm(m.at), cls: m.who === 'me' ? 'me' : 'bot',
      head: m.who !== 'me' && (i === 0 || arr[i - 1].who === 'me'),
      acts: (m.acts || []).map(a => ({ l: a.l, k: a.k, a: a.a })), hasActs: !!(m.acts && m.acts.length),
    }));
    out.hpTyping = !!s.hpTyping;
    out.hpSugg = this.hpCtxActs().slice(0, 4);
    out.onHpInput = e => this.setState({ hpText: e.target.value });
    out.onHpKey = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); this.hpAsk(this.state.hpText); } };
    out.onHpSend = () => this.hpAsk(this.state.hpText);
    out.hpCantSend = !String(s.hpText || '').trim();
    out.onHpReset = () => this.hpAct('clear');
    return out;
  },
  };
}
