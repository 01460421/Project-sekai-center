/* ---------- 頁面模組：帳號分析（page=profile，/me/profile） ----------
   以前是獨立頁 profile.html 用 iframe 內嵌在 app 裡（自己一套頂欄、樣式、深淺色切換，高度靠 postMessage 回報）；
   現在整頁搬進主站：畫面由這支建在模板 templates/profile.html 的掛載點（pfRef）裡，元件與色票用主站的（輸入框 .lu-in、
   按鈕 .set-btn、分頁籤 .mt-tabs＋js/tabbar.js、空狀態 .empty），深淺色、顯示版本、英日介面（js/i18n.js 翻 DOM）都跟著全站走。
   profile.html 只剩一支轉址：舊的 /profile?id=…&vs=…&tab=card&pcs=… 會換成 app 的 ?page=profile&pfId=…&pfVs=…&pfTab=card&pfPcs=…。
   資料：台服讀 HiSekai 公開檔案（直連，被擋改走本站 Worker 代理）；兩服都再讀 Haruki 工具箱的公開 suite（本站 Worker 轉接）。
   伺服器跟著全站的台服／日服切換（this.SRV），查到的玩家 ID、比較對象、分頁與個人檔案樣式寫進網址（app.js 的 URL_KEYS.profile）。
   「個人檔案」分頁用 js/pcard.js（切到那一頁才載），稱號用 js/honor.js 合成，伺服器傳玩家所在的服：台服玩家走台服桶的中文稱號圖。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。
   相容性：不用 ?. ?? ??= ||=、.at()、findLast、structuredClone、正規式 lookbehind／具名群組（iPad 舊版 WebKit）。 */
import '/js/rar.js?v=237d8eb4f5';   // 稀有度圖示（window.SekaiRar）
export function pgProfileMembers() {
  const ASSET = 'https://storage.sekai.best/sekai-jp-assets', HS = 'https://api.hisekai.org/tw', GAMES = 'https://games.project-sekai-center.com';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = v => v == null ? '—' : Number(v).toLocaleString();
  const pct = (a, b) => b ? Math.round(a / b * 1000) / 10 + '%' : '—';
  const DIFFS = ['easy', 'normal', 'hard', 'expert', 'master', 'append'], DN = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT', master: 'MASTER', append: 'APPEND' };
  const UNIT = { ln: 'Leo/need', mmj: 'MORE MORE JUMP!', vbs: 'Vivid BAD SQUAD', wxs: 'Wonderlands×Showtime', n25: '25時，Nightcord見。', vs: 'VIRTUAL SINGER' };
  const TABS = [['ov', '總覽'], ['pc', '個人檔案'], ['ch', '角色'], ['sg', '歌曲'], ['cl', '挑戰 Live'], ['cd', '卡片'], ['ms', '豆森'], ['vs', '比較']];
  const RAR = (r, t) => window.SekaiRar.html(r, { t });   // t＝那張卡確定已特訓
  const charImg = id => ASSET + '/character/character_sd_l/chr_sp_' + id + '.webp';   // 官方 Q 版小人（同 app.js 的 charaSd）
  const parseBig = t => JSON.parse(t.replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"'));
  const RES = { not_clear: -1, clear: 0, full_combo: 1, full_perfect: 2 };
  // 遠端資料的陣列欄位：不是陣列（null、物件）或裡面夾了 null 時當成沒有，以前會在 forEach 丟錯、整頁變成「讀不到資料」
  const arr = v => Array.isArray(v) ? v.filter(Boolean) : [];
  /* watchdog(ms)：ms 內沒有 kick() 就中止。HiSekai 整個請求 15 秒；suite 有 5～10 MB，改算「連續 20 秒沒收到資料」，慢網路照樣讀得完。
     等 suite 表頭另給 70 秒：Worker 轉接 Haruki 時每台最多等 30 秒、兩台輪流，20 秒就放棄會把它還救得回來的請求砍掉 */
  const watchdog = ms => { const c = new AbortController(); let t = 0; const kick = m => { clearTimeout(t); t = setTimeout(() => c.abort(), m || ms); }; kick(); return { signal: c.signal, kick, done: () => clearTimeout(t) }; };
  const netMsg = e => !e ? '讀取失敗' : e.name === 'AbortError' || e.name === 'TimeoutError' ? '連線逾時，請稍後再試' : e.name === 'TypeError' ? '連不上伺服器（網路中斷或對方暫時沒回應）' : e.message || '讀取失敗';
  const parseObj = (t, who) => { let p = null; try { p = parseBig(t); } catch (e) {} if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error(who + ' 回應格式不對'); return p; };
  /* 建立帳號的大概日期：日服玩家 ID 是 snowflake 式，右移 22 位元就是 2020-09-16 起算的毫秒（算法參考 SYSbuga）。
     台服 ID 套同一個式子會算出 2070 年代，規則不同，所以台服不顯示。不用 BigInt（舊 iPad）：19 位數轉成 Number 會掉尾數，
     但除以 2^22 之後誤差不到 1 毫秒。算出來不在「上線前後～今天」之間就當作不適用 */
  const joinedAt = (id, srv) => { if (srv !== 'jp' || !/^\d{15,20}$/.test(id)) return 0; const t = Math.floor(Number(id) / 4194304) + 1600218000000; return t > 1598918400000 && t < Date.now() + 864e5 ? t : 0; };
  const ymd = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  /* 排位：tierId 每 4 個一個段位（第 7 段大師不分 Class，tierPoint 是累積的 ♪ 數）；勝率不計和局（計算方式參考 SYSbuga） */
  const GRADE = ['', '新手', '青銅', '白銀', '黃金', '白金', '鑽石', '大師'];
  const rkSeason = s => { const tid = +s.rankMatchTierId || 0, g = tid ? Math.min(Math.floor((tid - 1) / 4) + 1, 7) : 0, plays = +s.playCount || 0, win = +s.winCount || 0, draw = +s.drawCount || 0;
    return { id: +s.rankMatchSeasonId || 0, g, cls: g && g < 7 ? (tid - 4 * (g - 1)) || 4 : 0, tp: s.tierPoint != null ? +s.tierPoint || 0 : null, plays, win, lose: +s.loseCount || 0, draw,
      cur: s.consecutiveWinCount != null ? +s.consecutiveWinCount || 0 : null, max: +s.maxConsecutiveWinCount || 0, rate: plays - draw > 0 ? win / (plays - draw) : null }; };
  const rkLabel = r => (GRADE[r.g] || '—') + (r.g >= 7 ? (r.tp != null ? ' ♪×' + n(r.tp) : '') : r.cls ? ' Class ' + r.cls : '');
  const rkRate = r => r.rate == null ? '—' : (Math.round(r.rate * 1000) / 10).toFixed(1) + '%';
  /* 各難度環圖：圓周 100 的 SVG 圓（r=15.915），用 stroke-dasharray 畫一段一段；不用 conic-gradient，舊 WebKit 也畫得出來 */
  const ring = segs => { let off = 0; return '<svg viewBox="0 0 36 36" aria-hidden="true"><circle class="trk" cx="18" cy="18" r="15.915"></circle>' + segs.map(x => { const v = Math.max(0, Math.min(100 - off, x[0])); const c = v > 0 ? '<circle class="' + x[1] + '" cx="18" cy="18" r="15.915" stroke-dasharray="' + v.toFixed(3) + ' ' + (100 - v).toFixed(3) + '" stroke-dashoffset="' + (-off).toFixed(3) + '"></circle>' : ''; off += v; return c; }).join('') + '</svg>'; };
  const MASTER = { tw: ['https://raw.githubusercontent.com/Team-Haruki/haruki-sekai-tc-master/main/master', 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-tc-diff/main'], jp: ['https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main'] };

  /* 頁面狀態放在 App 實例上（this._pf），離開這頁再回來時查過的結果還在，不用重抓 */
  const F = { st: { A: null, B: null, Berr: '', loading: false }, tab: 'ov', seenTab: null, wrote: null, root: null, last: null, D: null, dP: null, jp: null, jpP: null, jpAgain: false, pcP: null, masterP: {}, hideT: 0, consts: null };

  async function fetchHs1(url) {
    const w = watchdog(15000);
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: w.signal });
      if (!r.ok) { const e = new Error(r.status === 404 ? '找不到這個 ID，或玩家沒有公開個人檔案' : 'HiSekai HTTP ' + r.status); e.status = r.status; throw e; }
      return parseObj(await r.text(), 'HiSekai');
    } finally { w.done(); }
  }
  /* 直連 api.hisekai.org 被 CORS 或網路擋下時，改走本站 Worker 代理（/proxy/hisekai/user/{id}/profile，同 app.js 的 apiFetch） */
  async function fetchHs(id) {
    try { return await fetchHs1(HS + '/user/' + id + '/profile'); }
    catch (e) { if (e.status === 404 || !/^\d{15,20}$/.test(id)) throw e; return fetchHs1(GAMES + '/proxy/hisekai/user/' + id + '/profile'); }
  }
  async function fetchHk(id, srv, onProg) {
    const w = watchdog(20000); w.kick(70000);
    try {
      const r = await fetch(GAMES + '/haruki/public/' + srv + '/suite/' + id, { signal: w.signal }); w.kick();
      if (!r.ok) { const e = new Error(r.status === 404 ? 'not_public' : 'Haruki HTTP ' + r.status); e.status = r.status; throw e; }
      let text;
      if (r.body && r.body.getReader) {
        const total = +r.headers.get('content-length') || 0; const reader = r.body.getReader(); const chunks = []; let got = 0;
        for (;;) { const x = await reader.read(); if (x.done) break; w.kick(); chunks.push(x.value); got += x.value.length; if (onProg) onProg(got, total); }
        const buf = new Uint8Array(got); let o = 0; chunks.forEach(c => { buf.set(c, o); o += c.length; });
        text = new TextDecoder().decode(buf);
      } else { w.kick(90000); text = await r.text(); }
      const p = parseObj(text, 'Haruki'), u = p.updatedData !== undefined ? p.updatedData : p;
      if (!u || typeof u !== 'object' || Array.isArray(u)) throw new Error('Haruki 回應格式不對');
      return u;
    } finally { w.done(); }
  }

  /* ===== 站上的資料檔：角色表、挑戰 Live 關卡數、曲目、卡片、豆森材料（進頁才載，同 app 其他頁用的同一份 data/*.js） ===== */
  function loadData() {
    if (F.D) return Promise.resolve(F.D);
    if (F.dP) return F.dP;
    F.dP = Promise.all([import(scData('mysekai-studio.js')), import(scData('songs-index.js')), import(scData('cards-index.js')), import(scData('fixtures-index.js'))]).then(([ms, so, ca, fx]) => {
      const CH = {}; ms.CHARS.forEach(c => { CH[c[0]] = { id: c[0], name: c[1], unit: c[2], color: c[3] }; });
      const CARD = {}; ca.CARDS.forEach(c => { CARD[c[0]] = c; });
      F.D = { CH, CHAL_STAGES: ms.CHAL_STAGES || {}, SONGS: so.SONGS, CARDS: ca.CARDS, CARD, FIX_MATS: fx.FIX_MATS || {} };
      return F.D;
    }, e => { F.dP = null; throw e; });
    return F.dP;
  }
  /* 日服帳號的卡片要用日服索引（台服還沒實裝的卡只有那份有）。查日服時才載（約 100 KB）；載不到就退回台服索引，其他照常 */
  function loadJpCards() {
    if (F.jp) return Promise.resolve();
    if (F.jpP) return F.jpP;
    F.jpP = Promise.race([import(scData('cards-index-jp.js')), new Promise((_, j) => setTimeout(() => j(new Error('timeout')), 20000))])
      .then(m => { const o = {}; m.CARDS.forEach(c => { o[c[0]] = c; }); F.jp = { list: m.CARDS, map: o }; })
      .catch(() => {}).then(() => { F.jpP = null; });
    return F.jpP;
  }
  const jpMiss = P => !!P && P.srv === 'jp' && !F.jp;
  const cardsOf = P => P.srv === 'jp' && F.jp ? F.jp.list : F.D.CARDS;
  const cardOf = (P, id) => (P.srv === 'jp' && F.jp ? F.jp.map : F.D.CARD)[id];
  // 分母跟著伺服器，還沒上線的曲子不算
  const songsOf = P => { const now = Date.now(), jp = P.srv === 'jp'; return F.D.SONGS.filter(s => { const t = jp ? s.jpp || s.published : s.published; return (jp || !s.jp) && (!t || t <= now); }); };

  function build(id, srv, hs, hk) {
    const P = { id, srv, name: '', rank: 0, word: '', twitter: '', hs: !!hs, hk: !!hk, power: null, diff: {}, multi: null, chars: {}, chal: { best: null, per: {} }, res: new Map(), unlocked: null, cards: null, mats: null, honors: null, decks: [], upload: 0 };
    /* 個人檔案分頁（js/pcard.js）要的：名片上的三個稱號、目前隊伍五張卡（等級、專精、特訓、預設卡面）、隊長 */
    P.pf = { honors: [], prog: {}, deck: [], leader: 0 };
    P.joined = joinedAt(String(id), srv);
    const rk = arr((hk && hk.userRankMatchSeasons) || (hs && hs.userRankMatchSeasons)).map(rkSeason).filter(r => r.id).sort((a, b) => b.id - a.id);
    P.ranked = rk.length ? rk : null;
    const pfHon = list => arr(list).map(h => ({ t: h.profileHonorType === 'bonds' ? 'bonds' : 'normal', id: +h.honorId || 0, lv: +h.honorLevel || 1, seq: +h.seq || 0, w: +h.bondsHonorWordId || 0 })).filter(h => h.id);
    const pfDeck = (d, cards) => { const uc = {}; arr(cards).forEach(c => { uc[+c.cardId] = c; }); P.pf.deck = [1, 2, 3, 4, 5].map(i => +d['member' + i]).filter(Boolean).map(cid => { const u = uc[cid] || {}; return { id: cid, lv: +u.level || 0, mr: +u.masterRank || 0, tr: u.specialTrainingStatus === 'done', art: u.defaultImage === 'special_training' }; }); P.pf.leader = +d.leader || +d.member1 || 0; };
    if (hs) {
      const u = hs.user || {}, pf = hs.userProfile || {}, tp = hs.totalPower || {};
      P.name = u.name || ''; P.rank = +u.rank || 0; P.word = pf.word || ''; P.twitter = pf.twitterId || '';
      P.power = { total: tp.totalPower || 0, basic: tp.basicCardTotalPower || 0, area: tp.areaItemBonus || 0, charRank: tp.characterRankBonus || 0, honor: tp.honorBonus || 0, fixture: tp.mysekaiFixtureGameCharacterPerformanceBonus || 0, gate: tp.mysekaiGateLevelBonus || 0 };
      arr(hs.userMusicDifficultyClearCount).forEach(d => { P.diff[d.musicDifficultyType] = { clear: d.liveClear || 0, fc: d.fullCombo || 0, ap: d.allPerfect || 0 }; });
      if (hs.userMultiLiveTopScoreCount) P.multi = { mvp: hs.userMultiLiveTopScoreCount.mvp || 0, superStar: hs.userMultiLiveTopScoreCount.superStar || 0 };
      arr(hs.userCharacters).forEach(c => { P.chars[c.characterId] = { rank: +c.characterRank || 0 }; });
      if (hs.userChallengeLiveSoloResult && hs.userChallengeLiveSoloResult.highScore) P.chal.best = { id: hs.userChallengeLiveSoloResult.characterId, score: hs.userChallengeLiveSoloResult.highScore };
      const done = {}; arr(hs.userChallengeLiveSoloStages).forEach(s => { done[s.characterId] = Math.max(done[s.characterId] || 0, s.rank || 0); });
      Object.keys(done).forEach(k => { P.chal.per[k] = Object.assign(P.chal.per[k] || {}, { done: done[k] }); });
      P.honors = arr(hs.userHonors).length || null;
      if (hs.userDeck) P.decks = [{ name: hs.userDeck.name, m: [1, 2, 3, 4, 5].map(i => hs.userDeck['member' + i]).filter(Boolean) }];
      P.deckCards = {}; arr(hs.userCards).forEach(c => { P.deckCards[c.cardId] = c; });
      P.pf.honors = pfHon(hs.userProfileHonors);
      arr(hs.userHonors).forEach(x => { if (Array.isArray(x)) P.pf.prog[x[0]] = x[2]; else if (x.honorId) P.pf.prog[x.honorId] = x.progress; });
      if (hs.userDeck) pfDeck(hs.userDeck, hs.userCards);
    }
    if (hk) {
      const g = hk.userGamedata || hk.user || {}, pf = hk.userProfile || {};
      P.name = P.name || g.name || ''; P.rank = P.rank || +g.rank || 0; P.word = P.word || pf.word || ''; P.twitter = P.twitter || pf.twitterId || '';
      arr(hk.userCharacters).forEach(c => { P.chars[c.characterId] = Object.assign(P.chars[c.characterId] || {}, { rank: +c.characterRank || (P.chars[c.characterId] || {}).rank || 0, exp: c.totalExp }); });
      arr(hk.userChallengeLiveSoloResults).forEach(r => { P.chal.per[r.characterId] = Object.assign(P.chal.per[r.characterId] || {}, { score: r.highScore || 0 }); if (!P.chal.best || r.highScore > P.chal.best.score) P.chal.best = { id: r.characterId, score: r.highScore || 0 }; });
      const done = {}; arr(hk.userChallengeLiveSoloStages).forEach(s => { if (s.challengeLiveStageStatus === 'complete') done[s.characterId] = (done[s.characterId] || 0) + 1; });
      Object.keys(done).forEach(k => { P.chal.per[k] = Object.assign(P.chal.per[k] || {}, { done: Math.max(done[k], (P.chal.per[k] || {}).done || 0) }); });
      P.unlocked = new Set(arr(hk.userMusics).map(m => +m.musicId));
      const put = (mid, d, r, hsc, mvp, pt) => { const k = mid + ':' + d, cur = P.res.get(k) || { r: -1, hs: 0, mvp: 0 }; cur.r = Math.max(cur.r, r); cur.hs = Math.max(cur.hs, hsc || 0); cur.mvp += mvp || 0; if (pt === 'solo') cur.solo = Math.max(cur.solo || 0, hsc || 0); P.res.set(k, cur); };
      const rv = r => RES[r.playResult] != null ? RES[r.playResult] : (r.fullPerfectFlg ? 2 : r.fullComboFlg ? 1 : 0);
      arr(hk.userMusicResults).forEach(r => put(+r.musicId, r.musicDifficultyType || r.musicDifficulty, rv(r), r.highScore, r.mvpCount, r.playType));
      arr(hk.userMusics).forEach(m => arr(m.userMusicDifficultyStatuses).forEach(st => arr(st.userMusicResults).forEach(r => put(+m.musicId, st.musicDifficulty || st.musicDifficultyType, rv(r), r.highScore, r.mvpCount, r.playType))));
      if (!Object.keys(P.diff).length && P.res.size) { DIFFS.forEach(d => { P.diff[d] = { clear: 0, fc: 0, ap: 0 }; }); P.res.forEach((v, k) => { const d = k.split(':')[1]; if (!P.diff[d] || v.r < 0) return; P.diff[d].clear++; if (v.r >= 1) P.diff[d].fc++; if (v.r >= 2) P.diff[d].ap++; }); }
      if (!P.multi && P.res.size) { let mvp = 0; P.res.forEach(v => { mvp += v.mvp; }); P.multi = { mvp, superStar: null }; }
      P.cards = arr(hk.userCards).map(c => ({ id: +c.cardId, lv: +c.level || 0, mr: +c.masterRank || 0, sk: +c.skillLevel || 0, tr: c.specialTrainingStatus === 'done' }));
      P.mats = arr(hk.userMysekaiMaterials).map(m => ({ id: +m.mysekaiMaterialId, q: +m.quantity || 0, at: +m.lastObtainedAt || 0 }));
      P.honors = Math.max(P.honors || 0, arr(hk.userHonors).length) || P.honors;
      if (arr(hk.userDecks).length) P.decks = arr(hk.userDecks).map(d => ({ name: d.name, m: [1, 2, 3, 4, 5].map(i => d['member' + i]).filter(Boolean) }));
      if (!P.pf.honors.length) P.pf.honors = pfHon(hk.userProfileHonors);
      arr(hk.userHonors).forEach(x => { if (x.honorId && P.pf.prog[x.honorId] == null) P.pf.prog[x.honorId] = x.progress; });
      if (!P.pf.deck.length) { const dk = arr(hk.userDecks), cur = +((hk.userGamedata || {}).deck) || 0, d = dk.filter(x => +x.deckId === cur)[0] || dk[0]; if (d) pfDeck(d, hk.userCards); }
      let up = +(hk.upload_time || hk.uploadTime || 0); if (up && up < 1e12) up *= 1000; P.upload = up;
    }
    P.name = P.name || ('玩家 ' + id);
    const ranks = Object.values(P.chars).map(c => c.rank).filter(Boolean); P.avgRank = ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0;
    return P;
  }

  return {
    /* ===== 給模板的值：只有掛載點 ===== */
    pgProfileVals(s) {
      if (s.page !== 'profile') return {};
      // 網址或站內連結改了要查的玩家（排名詳情「帳號分析 →」、玩家查詢、返回鍵）、切了台服／日服：在畫面上跟著換
      if (F.root) Promise.resolve().then(() => this._pfSync());
      if (F.root && F.st.A && s.consts && F.consts !== s.consts) Promise.resolve().then(() => { if (F.root && !F.st.loading) this._pfRender(); });   // 定數表晚到：歌曲頁補上定數
      return { pfRef: this._pfRefFn || (this._pfRefFn = el => this._pfMount(el)) };
    },
    pfDispose() { F.root = null; window.__profile = null; },
    _pfQ(sel) { return F.root ? F.root.querySelector(sel) : null; },
    _pfMount(el) {
      if (!el) return;
      if (F.root === el) return;
      F.root = el;
      this.loadConsts && this.loadConsts();
      el.innerHTML = '<div class="pfa-card pfa-form">' +
        '<div class="pfa-sum"><span id="pfa-sumT"></span><button type="button" class="set-btn" id="pfa-again">換人／比較</button></div>' +
        '<div class="pfa-row pfa-q"><input type="text" class="lu-in" id="pfa-pid" inputmode="numeric" enterkeyhint="search" autocomplete="off" placeholder="玩家 ID（純數字）" aria-label="玩家 ID">' +
        '<input type="text" class="lu-in" id="pfa-vs" inputmode="numeric" enterkeyhint="search" autocomplete="off" placeholder="比較對象的玩家 ID（選填）" aria-label="比較對象的玩家 ID">' +
        '<button type="button" class="lu-go" id="pfa-go">分析</button></div>' +
        '<details class="pfa-src-d"><summary>資料來源</summary><p class="pfa-note" id="pfa-srvnote"></p></details>' +
        '<div id="pfa-load" hidden><div class="pfa-note" id="pfa-loadT"></div><div class="pfa-prog"><i id="pfa-loadB" style="width:0"></i></div></div>' +
        '<div class="pfa-err" id="pfa-err" role="alert" hidden></div></div>' +
        '<div id="pfa-res" hidden><div class="pfa-card" id="pfa-hero"></div>' +
        '<div class="mt-tabs pfa-tabs" role="tablist" aria-label="帳號分析" data-tabbar>' + TABS.map(t => '<button type="button" role="tab" data-v="' + t[0] + '" aria-selected="' + (t[0] === F.tab) + '">' + t[1] + '</button>').join('') + '</div>' +
        TABS.map(t => '<div class="pfa-pane' + (t[0] === F.tab ? ' on' : '') + '" id="pfa-p-' + t[0] + '" role="tabpanel"></div>').join('') + '</div>' +
        '<div class="empty" id="pfa-intro"><b>填玩家 ID 開始</b>自己的 ID 在遊戲右上角選單 → 個人檔案；查別人也可以，只讀公開資料。</div>';
      el.querySelectorAll('.pfa-tabs [role="tab"]').forEach(b => { b.onclick = () => this._pfTab(b.dataset.v, true); });
      const go = () => this._pfGo();
      this._pfQ('#pfa-again').onclick = () => { F.fold = false; this._pfMini(false); const i = this._pfQ('#pfa-pid'); if (i) { i.focus(); i.select(); } };
      this._pfQ('#pfa-go').onclick = go;
      this._pfQ('#pfa-pid').onkeydown = e => { if (e.key === 'Enter') go(); };
      this._pfQ('#pfa-vs').onkeydown = e => { if (e.key === 'Enter') go(); };
      /* 結果裡的站內連結（玩家查詢、豆森工作室）：站內換頁，不整頁重載 */
      el.addEventListener('click', e => {
        const a = e.target.closest && e.target.closest('[data-pfa-go]'); if (!a || !el.contains(a)) return;
        if (e.ctrlKey || e.metaKey || e.shiftKey || (e.button || 0) !== 0) return;
        e.preventDefault();
        const pg = a.getAttribute('data-pfa-go');
        if (pg === 'lookup') this.setState({ luId: a.getAttribute('data-id') || '' });
        this.go(pg);
      });
      this._pfSrvNote();
      window.__profile = { state: F.st, go };   // 測試用（tests/smoke.mjs、Playwright）
      if (F.st.A) {   // 回到這頁：上次查的結果還在
        this._pfQ('#pfa-pid').value = F.st.A.id; this._pfQ('#pfa-vs').value = F.st.B ? F.st.B.id : (F.last && F.last.vs) || '';
        F.fold = true; this._pfRender();
      }
      this._pfSync(true);
    },
    /* 手機：查到之後查詢列收成一行，按「換人／比較」再展開（樣式在 templates/profile.html 的 .mini） */
    _pfMini(on) { const f = this._pfQ('.pfa-form'); if (f) f.classList.toggle('mini', !!on); },
    _pfSrvNote() {
      const t = this._pfQ('#pfa-srvnote'); if (!t) return;
      t.textContent = this.SRV === 'jp' ? '日服：Haruki 工具箱的公開 suite（玩家上傳過並允許公開 API）。資料只在這個瀏覽器裡整理，不會上傳。'
        : '台服：HiSekai 公開檔案（遊戲內要開「公開個人檔案」）。每首歌、每位角色與材料的細節來自 Haruki 工具箱的公開 suite（玩家上傳過並允許公開 API）。資料只在這個瀏覽器裡整理，不會上傳。';
    },
    /* 網址／狀態 → 畫面。first：剛掛上（沒指定玩家時帶入自己的 ID） */
    _pfSync(first) {
      if (!F.root) return;
      const s = this.state, srv = this.SRV === 'jp' ? 'jp' : 'tw';
      // 分頁只跟著「別人改的」pfTab 走（自己點分頁時已經先記下 seenTab），不然 setState 還沒生效前的那次重畫會把分頁切回去
      const tabNow = s.pfTab === 'card' ? 'card' : '';
      if (first || tabNow !== F.seenTab) { F.seenTab = tabNow; const wantTab = tabNow ? 'pc' : F.tab === 'pc' ? 'ov' : F.tab; if (wantTab !== F.tab) this._pfTab(wantTab, false); }
      // 自己剛寫進 state 的 pfId／pfVs 還沒生效：等它生效再比，不然會拿舊的 ID 又查一次
      if (F.wrote) { if ((s.pfId || '') === F.wrote.id && (s.pfVs || '') === F.wrote.vs) F.wrote = null; else return; }
      const L = F.last;
      if (L && L.srv !== srv) this._pfSrvNote();
      let id = String(s.pfId || ''), vs = String(s.pfVs || '');
      if (first && !id && !L) {   // 沒指定玩家：自己設定過的 ID 直接查；沒有就填上次查的，等使用者按
        let pid = String(s.pid || ''), lastQ = ''; try { lastQ = localStorage.getItem('sekai-profile-last') || ''; } catch (e) {}
        if (/^\d{6,20}$/.test(pid) && srv === 'tw') id = pid;
        else { const inp = this._pfQ('#pfa-pid'); if (inp && !inp.value) inp.value = pid || lastQ; return; }
      }
      if (!id) return;
      if (L && L.id === id && L.vs === vs && L.srv === srv) return;
      if (F.st.loading) return;   // 讀完會再對一次
      const a = this._pfQ('#pfa-pid'), b = this._pfQ('#pfa-vs');
      if (a) a.value = id; if (b) b.value = vs;
      this._pfGo();
    },
    _pfWrite(id, vs) { if ((this.state.pfId || '') !== id || (this.state.pfVs || '') !== vs) { F.wrote = { id, vs }; this.setState({ pfId: id, pfVs: vs }); } },
    _pfTab(k, user) {
      if (!F.root) { F.tab = k; return; }
      F.tab = k;
      F.root.querySelectorAll('.pfa-tabs [role="tab"]').forEach(t => t.setAttribute('aria-selected', String(t.dataset.v === k)));
      F.root.querySelectorAll('.pfa-pane').forEach(p => p.classList.toggle('on', p.id === 'pfa-p-' + k));
      // 個人檔案分頁記在網址（pfTab=card），重新整理、分享都回到這一頁
      if (user) { const want = k === 'pc' ? 'card' : ''; F.seenTab = want; if ((this.state.pfTab || '') !== want) this.setState(want ? { pfTab: want } : { pfTab: '', pfPcs: '' }); }
      if (k === 'pc') this._pfCard();
    },
    _pfToast(m) { if (this._toast) this._toast(m); },
    async _pfLoadPlayer(id, srv, label, onHs) {
      const L = this._pfQ('#pfa-load'), T = this._pfQ('#pfa-loadT'), B = this._pfQ('#pfa-loadB');
      const show = (t, w) => { if (!F.root) return; const l = this._pfQ('#pfa-load'), tt = this._pfQ('#pfa-loadT'), bb = this._pfQ('#pfa-loadB'); if (l) l.hidden = false; if (t != null && tt) tt.textContent = t; if (w != null && bb) bb.style.width = w; };
      // 先取消上一位讀完時排的「收起進度條」：以前讀比較對象時，進度條 0.3 秒後就被第一位留下的計時器收掉
      clearTimeout(F.hideT); if (L && T && B) show(null, '5%');
      let hs = null, hk = null, hsErr = '', hkErr = '', hkFail = false, no = false;
      if (srv === 'tw') { show(label + '：讀取 HiSekai 公開檔案…'); try { hs = await fetchHs(id); } catch (e) { hsErr = netMsg(e); no = e.status === 404; } show(null, '25%'); if (hs && onHs) { try { onHs(hs); } catch (e) {} } }
      show(label + '：讀取 Haruki 工具箱公開 suite…（約 5～10 MB）');
      // content-length 是壓縮後的大小、讀到的是解壓後的位元組，比總量大時就不顯示總量，進度條停在 95%
      try { hk = await fetchHk(id, srv, (got, total) => { const ok = total && got <= total; show(label + '：讀取 Haruki 公開 suite… ' + (got / 1048576).toFixed(1) + ' MB' + (ok ? '／' + (total / 1048576).toFixed(1) + ' MB' : ''), (25 + (total ? Math.min(1, got / total) * 70 : 40)) + '%'); }); }
      catch (e) { hkFail = e.message !== 'not_public'; hkErr = hkFail ? netMsg(e) : '沒有 Haruki 公開 suite（玩家沒上傳過，或沒開公開 API）'; }
      show(null, '100%'); F.hideT = setTimeout(() => { const l = this._pfQ('#pfa-load'); if (l) l.hidden = true; }, 300);
      if (!hs && !hk) { const e = new Error((hsErr ? 'HiSekai：' + hsErr + '；' : '') + (hkErr ? 'Haruki：' + hkErr : '')); e.kind = no ? 'id' : srv === 'jp' && !hkFail ? 'suite' : 'net'; throw e; }
      const P = build(id, srv, hs, hk); P.hsErr = hsErr; P.hkErr = hkErr; P.hkFail = hkFail; return P;
    },
    async _pfGo() {
      if (!F.root) return;
      const pi = this._pfQ('#pfa-pid'), vi = this._pfQ('#pfa-vs');
      const id = ((pi.value.match(/\d{6,20}/g) || []).pop()) || '', vs = ((vi.value.match(/\d{6,20}/g) || []).pop()) || '';
      // 有填但格式不對（例如只有 5 位數）要分開說，不然看起來像沒填
      if (!id) { this._pfToast(pi.value.trim() ? '玩家 ID 是 6～20 位數字，請再確認' : '請填玩家 ID'); return; }
      if (F.st.loading) return;
      const srv = this.SRV === 'jp' ? 'jp' : 'tw', st = F.st;   // 讀取中切換台服／日服不影響這一次
      st.loading = true; F.last = { id, vs, srv }; F.fold = true;
      const E = this._pfQ('#pfa-err'), go = this._pfQ('#pfa-go');
      if (E) { E.hidden = true; } if (go) go.disabled = true;
      try {
        await loadData();
        const jc = srv === 'jp' ? loadJpCards() : null;   // 跟玩家資料同時載，畫面出來前等它
        // 在「個人檔案」分頁時，HiSekai 一到就先畫（只要公開檔案就畫得出來），Haruki suite 讀完再補
        st.A = await this._pfLoadPlayer(id, srv, '玩家', hs => { if (F.tab !== 'pc') return; const P0 = build(id, srv, hs, null); P0.hkLoading = true; st.A = P0; st.B = null; this._pfRender(); });
        st.Berr = '';
        st.B = vs ? await this._pfLoadPlayer(vs, srv, '比較對象').catch(e => { st.Berr = e.message; this._pfToast('比較對象讀不到：' + e.message); return null; }) : null;
        try { if (srv === 'tw') localStorage.setItem('sekai-profile-last', id); } catch (e) {}
        await jc;
        this._pfWrite(id, vs);   // 寫進網址：重新整理、分享才不會掉
        this._pfRender();
      } catch (e) {
        // 錯誤和引導卡不要疊在一起；附上下一步可以按的按鈕
        this._pfWrite(id, vs);
        const Er = this._pfQ('#pfa-err');
        if (Er) {
          const R = this._pfQ('#pfa-res'), I = this._pfQ('#pfa-intro'); if (R) R.hidden = true; if (I) I.hidden = true;
          Er.hidden = false;
          F.fold = false; this._pfMini(false);
          // 依原因給下一步：ID 查無（台服）只要重試、日服沒有 suite 才給 Haruki 的兩顆、其他（逾時、連不上）照實寫原因
          const k = e && e.kind, lk = (u, t) => '<a class="set-btn" href="https://haruki.seiunx.com/' + u + '" target="_blank" rel="noopener">' + t + ' ↗︎</a>';
          Er.innerHTML = '<b>' + (k === 'id' ? '找不到這個 ID' : k === 'suite' ? '沒有 Haruki 公開 suite' : '讀不到資料') + '</b><span>' + (k === 'id' ? '請確認數字，或在遊戲內開啟「公開個人檔案」。自己的 ID 在遊戲右上角選單 → 個人檔案。' : k === 'suite' ? '玩家沒有上傳過，或沒有開啟公開 API。' : esc(e && e.message)) + '</span><div class="pfa-row">' + (k === 'suite' ? lk('upload-data', '前往 Haruki 上傳') + lk('user/game-account-bindings', '開啟公開 API') : '') + '<button type="button" class="set-btn" id="pfa-errRetry">重試</button></div>';
          const rt = this._pfQ('#pfa-errRetry'); if (rt) rt.onclick = () => this._pfGo();
        }
      }
      st.loading = false; const g2 = this._pfQ('#pfa-go'); if (g2) g2.disabled = false;
      Promise.resolve().then(() => this._pfSync());   // 讀取中網址又換了玩家：補查
    },

    /* ===== 畫面 ===== */
    _pfRender() {
      const P = F.st.A; if (!F.root || !P || !F.D) return;
      F.consts = this.state.consts || null;
      const q = s => this._pfQ(s);
      q('#pfa-res').hidden = false; q('#pfa-intro').hidden = true; q('#pfa-err').hidden = true;
      if (F.fold) { F.fold = false; this._pfMini(true); }   // 只在查完後第一次畫時收合；之後重畫（隱藏名稱、Haruki 補到）不動使用者展開的查詢列
      q('#pfa-sumT').textContent = this._pfAnon() ? '玩家' : 'ID ' + P.id;
      this._pfJpRetry(P);
      q('#pfa-hero').innerHTML = this._pfHero(P);
      q('#pfa-p-ov').innerHTML = this._pfOverview(P); q('#pfa-p-ch').innerHTML = this._pfChars(P); q('#pfa-p-sg').innerHTML = this._pfSongs(P);
      q('#pfa-p-cl').innerHTML = this._pfChal(P); q('#pfa-p-cd').innerHTML = this._pfCards(P); q('#pfa-p-ms').innerHTML = this._pfMats(P); q('#pfa-p-vs').innerHTML = this._pfCompare(F.st.A, F.st.B, F.st.Berr);
      const hr = q('#pfa-heroRetry'); if (hr) hr.onclick = () => this._pfGo();
      const an = q('#pfa-anon'); if (an) an.onclick = () => { F.anon = !this._pfAnon(); try { localStorage.setItem('sekai-profile-anon', F.anon ? '1' : '0'); } catch (e) {} this._pfRender(); const b = this._pfQ('#pfa-anon'); if (b) b.focus(); };
      if (F.tab === 'pc') this._pfCard();
      F.root.querySelectorAll('#pfa-p-sg .pfa-seg button').forEach(b => { b.onclick = () => { b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); F.root.querySelectorAll('#pfa-p-sg [data-d]').forEach(x => { x.hidden = x.dataset.d !== b.dataset.v; }); }; });
      const mo = q('#pfa-more'); if (mo && this.state.mobile) mo.onclick = e => { if (e.target.closest('.set-btn')) mo.open = false; };
      const cp = q('#pfa-copySum'); if (cp) cp.onclick = () => this._pfCopy(this._pfSummary(P), '已複製摘要');
      /* 結果分享圖卡（js/share-result.js，按下才載入）。暱稱與 ID 預設不放，視窗裡勾選才加上 */
      const si = q('#pfa-shareImg'); if (si) si.onclick = () => {
        const d = P.diff || {}, top = ['append', 'master', 'expert'].filter(k => d[k])[0];
        const kv = [P.rank ? ['Rank', String(P.rank)] : null, P.avgRank ? ['角色平均等級', P.avgRank.toFixed(1)] : null, top ? [DN[top] + ' AP', n(d[top].ap)] : null, P.cards ? ['持有卡片', n(P.cards.length) + ' 張'] : null].filter(Boolean);
        const spec = P.power ? { label: '綜合力', big: n(P.power.total) } : { label: 'Rank', big: String(P.rank || '—') };
        import(new URL('/js/share-result.js?v=f5a439f356', location.origin).href).then(m => m.openShareResult(Object.assign({ ov: ['帳號分析', P.srv === 'tw' ? '台服' : '日服'], kv: kv.filter(x => x[0] !== spec.label).slice(0, 3), who: this._pfAnon() ? '' : P.name + ' · ID ' + P.id, file: 'profile', url: this._pfLink(P), toast: m2 => this._pfToast(m2) }, spec))).catch(() => this._pfToast('圖卡產生失敗'));
      };
      const sh = q('#pfa-shareBtn'); if (sh) sh.onclick = () => this._pfCopy(this._pfLink(P), '連結已複製');
    },
    _pfLink(P, extra) { return this._linkTo('profile', Object.assign({ pfId: P.id, pfVs: F.st.B && F.st.A === P ? F.st.B.id : '', pfTab: F.tab === 'pc' ? 'card' : '', pfPcs: F.tab === 'pc' ? (this.state.pfPcs || '') : '' }, extra || {})); },
    _pfCopy(t, ok) {
      const done = () => this._pfToast(ok), fail = () => this._pfToast('複製失敗');
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t).then(done, fail); return; } } catch (e) {}
      try { const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); const r = document.execCommand('copy'); ta.remove(); if (r) done(); else fail(); } catch (e) { fail(); }
    },
    /* 日服卡片索引沒載到（斷線、逾時）時比例一律顯示「—」、只留張數，並在背景再載一次，載到就重畫 */
    _pfJpRetry(P) {
      if (F.jpAgain || !jpMiss(P)) return; F.jpAgain = true;
      loadJpCards().then(() => { F.jpAgain = false; if (F.jp && F.st.A === P && !F.st.loading) this._pfRender(); });
    },
    /* 「隱藏名稱與 ID」：截圖分享用，暱稱、ID、推特、簡介都不畫（重新整理後照上次的選擇） */
    _pfAnon() { if (F.anon == null) { F.anon = false; try { F.anon = localStorage.getItem('sekai-profile-anon') === '1'; } catch (e) {} } return F.anon; },
    _pfName(P) { return this._pfAnon() ? (P === F.st.B ? '比較對象' : '玩家') : P.name; },
    _pfHero(P) {
      const up = P.upload ? new Date(P.upload).toLocaleString() : '', anon = this._pfAnon();
      const idLine = [anon ? '' : 'ID ' + esc(P.id), P.rank ? 'Rank ' + P.rank : '', !anon && P.twitter ? '@' + esc(P.twitter) : '', P.joined ? '<span title="由日服玩家 ID 推算；計算方式參考 SYSbuga">建立帳號約於 ' + ymd(P.joined) + '</span>' : ''].filter(Boolean).join(' · ');
      return '<div class="pfa-hero"><div class="pfa-who"><div class="pfa-nm' + (anon ? '' : ' notranslate') + '">' + esc(this._pfName(P)) + '</div>' + (idLine ? '<div class="pfa-id">' + idLine + '</div>' : '') + (P.word && !anon ? '<div class="pfa-word notranslate">' + esc(P.word) + '</div>' : '') + '</div>' +
        '<div class="pfa-row pfa-srcs"><span class="pfa-src ' + (P.hs ? 'ok' : 'no') + '" title="' + esc(P.hsErr || '') + '">' + (P.srv === 'tw' ? (P.hs ? 'HiSekai 公開檔案' : 'HiSekai 沒讀到') : '日服') + '</span><span class="pfa-src ' + (P.hk ? 'ok' : 'no') + '" title="' + esc(P.hkErr || '') + '">' + (P.hkLoading ? 'Haruki suite 讀取中…' : P.hk ? 'Haruki suite' + (up ? '（<span>上傳時間</span> <span class="notranslate">' + esc(up) + '</span>）' : '') : 'Haruki suite 沒讀到') + '</span></div>' +
        '<div class="pfa-row"><button type="button" class="set-btn" id="pfa-shareImg">分享圖卡</button><button type="button" class="set-btn" id="pfa-anon" aria-pressed="' + anon + '">' + (anon ? '顯示名稱與 ID' : '隱藏名稱與 ID') + '</button>' +
        '<details class="mt-fold mt-more" id="pfa-more"' + (this.state.mobile ? '' : ' open') + '><summary><span>更多</span></summary><div class="mt-more-in"><button type="button" class="set-btn" id="pfa-copySum">複製摘要</button><button type="button" class="set-btn" id="pfa-shareBtn">分享連結</button><a class="set-btn" href="' + esc(this._linkTo('lookup', { luId: P.id })) + '" data-pfa-go="lookup" data-id="' + esc(P.id) + '">玩家查詢頁</a></div></details></div></div>' +
        // suite 是逾時／伺服器錯誤而不是「沒公開」時，不能叫玩家去上傳，給重試
        (P.hkLoading ? '' : !P.hk && P.hkFail ? '<p class="pfa-note" style="margin-top:8px">Haruki 公開 suite 這次沒讀到（' + esc(P.hkErr) + '），歌曲、卡片、豆森材料與每位角色的挑戰分數暫時看不到。<button type="button" class="set-btn" id="pfa-heroRetry">重試</button></p>' : !P.hk ? '<p class="pfa-note" style="margin-top:8px">沒有 Haruki 公開 suite：歌曲、卡片、豆森材料與每位角色的挑戰分數需要它。玩家在 <a href="https://haruki.seiunx.com/" target="_blank" rel="noopener">Haruki 工具箱</a> 上傳遊戲資料並把 suite 設成「允許公開 API」後再查一次。</p>' : '');
    },
    _pfOverview(P) {
      const d = P.diff, tot = {}, pool = songsOf(P), CH = F.D.CH; DIFFS.forEach(k => { tot[k] = pool.filter(s => s.lv && s.lv[k] != null).length; });
      const t = [];
      if (P.power) t.push(['綜合力', n(P.power.total), '卡片 ' + n(P.power.basic)]);
      if (P.rank) t.push(['玩家等級', 'Rank ' + P.rank, '']);
      if (P.avgRank) t.push(['角色平均等級', P.avgRank.toFixed(1), '26 位合計 ' + n(Math.round(P.avgRank * Object.keys(P.chars).length))]);
      if (P.multi) t.push(['多人 MVP', n(P.multi.mvp), P.multi.superStar != null ? 'SUPERSTAR ' + n(P.multi.superStar) : '']);
      if (P.chal.best) t.push(['挑戰 Live 最高', n(P.chal.best.score), (CH[P.chal.best.id] || {}).name || '']);
      if (P.cards) t.push(['持有卡片', n(P.cards.length) + ' 張', (jpMiss(P) ? '—' : pct(P.cards.length, cardsOf(P).filter(c => c[9] !== 0).length)) + ' 收集率']);
      if (d.master) t.push(['MASTER FC／AP', n(d.master.fc) + '／' + n(d.master.ap), '通關 ' + n(d.master.clear)]);
      if (d.append) t.push(['APPEND FC／AP', n(d.append.fc) + '／' + n(d.append.ap), '通關 ' + n(d.append.clear)]);
      if (P.honors) t.push(['稱號', n(P.honors) + ' 個', '']);
      let h = '<div class="pfa-card"><h2>總覽</h2><div class="pfa-tiles">' + t.map(x => '<div class="pfa-tile"><span>' + x[0] + '</span><b>' + x[1] + '</b>' + (x[2] ? '<small>' + x[2] + '</small>' : '') + '</div>').join('') + '</div></div>';
      if (P.power) {
        const p = P.power, parts = [['卡片基礎', p.basic, '#5b8def'], ['區域道具', p.area, '#49b36b'], ['角色等級', p.charRank, '#f0a030'], ['稱號', p.honor, '#c060c0'], ['豆森家具', p.fixture, '#2fb5a8'], ['豆森大門', p.gate, '#8e6cd6']].filter(x => x[1] > 0), sum = parts.reduce((s, x) => s + x[1], 0) || 1;
        h += '<div class="pfa-card"><h2>綜合力拆解 <span class="n">合計 ' + n(p.total) + '</span></h2><div class="pfa-bar">' + parts.map(x => '<i style="width:' + (x[1] / sum * 100) + '%;background:' + x[2] + '" title="' + x[0] + ' ' + n(x[1]) + '"></i>').join('') + '</div><div class="pfa-legend">' + parts.map(x => '<span><i style="background:' + x[2] + '"></i>' + x[0] + ' <b class="pfa-mono">' + n(x[1]) + '</b> <span class="pfa-dim">' + pct(x[1], sum) + '</span></span>').join('') + '</div></div>';
      }
      if (Object.keys(d).length) h += '<div class="pfa-card"><h2>各難度進度 <span class="n">分母是' + (P.srv === 'jp' ? '日服' : '台服') + '已上線的譜面數</span></h2><div class="pfa-rings">' +
        DIFFS.filter(k => d[k]).map(k => { const x = d[k], T = tot[k] || 0, ap = Math.min(x.ap, T), fc = Math.min(Math.max(x.fc, ap), T), cl = Math.min(Math.max(x.clear, fc), T), p = v => T ? v / T * 100 : 0;
          const row = (cls, label, v) => '<li><i class="' + cls + '"></i>' + label + ' <b class="pfa-mono">' + n(v) + '</b> <span class="pfa-dim pfa-mono">' + pct(Math.min(v, T), T) + '</span></li>';
          return '<div class="pfa-ring"><div class="pfa-rw">' + ring([[p(ap), 'ap'], [p(fc - ap), 'fc'], [p(cl - fc), 'cl']]) + '<span class="pfa-d-' + k + '">' + DN[k] + '</span></div><ul>' + row('ap', 'AP', x.ap) + row('fc', 'FC', x.fc) + row('cl', '通關', x.clear) + '<li class="pfa-dim"><i class="no"></i>總譜面 <b class="pfa-mono">' + n(T) + '</b></li></ul></div>'; }).join('') +
        '</div><p class="pfa-note">環圖從頂端順時針依序是 AP、FC（未 AP）、通關（未 FC），灰色是還沒通關；FC 含 AP、通關含 FC。期間限定或已下架的曲子站上的資料分不出來，仍算在分母裡。</p></div>';
      if (P.ranked) {
        const r = P.ranked[0], tiles = [['段位', rkLabel(r), r.g && r.g < 7 && r.tp != null ? '本級 ' + r.tp + '／5' : ''], ['勝率', rkRate(r), '不計和局'], ['戰績', r.win + ' 勝 ' + r.lose + ' 敗' + (r.draw ? ' ' + r.draw + ' 平' : ''), n(r.plays) + ' 場'], ['目前連勝', r.cur != null ? n(r.cur) : '—', '最高 ' + n(r.max)]];
        h += '<div class="pfa-card"><h2>排位賽 <span class="n">賽季 #' + r.id + '</span></h2><div class="pfa-tiles">' + tiles.map(x => '<div class="pfa-tile"><span>' + x[0] + '</span><b>' + x[1] + '</b>' + (x[2] ? '<small>' + x[2] + '</small>' : '') + '</div>').join('') + '</div>' +
          (P.ranked.length > 1 ? '<div class="pfa-tw" style="margin-top:10px"><table class="pfa-t"><thead><tr><th>賽季</th><th>段位</th><th class="num">場數</th><th class="num">勝率</th><th class="num">最高連勝</th></tr></thead><tbody>' + P.ranked.slice(1, 13).map(x => '<tr><td class="pfa-mono">#' + x.id + '</td><td>' + rkLabel(x) + '</td><td class="num">' + n(x.plays) + '</td><td class="num">' + rkRate(x) + '</td><td class="num">' + n(x.max) + '</td></tr>').join('') + '</tbody></table></div>' : '') +
          '<p class="pfa-note">勝率＝勝場 ÷（總場數 − 和局）；大師段位顯示累積的 ♪ 數。計算方式參考 SYSbuga</p></div>';
      }
      if (P.decks.length) {
        const dk = P.decks[0];
        h += '<div class="pfa-card"><h2>' + (P.decks.length > 1 ? '第一隊' : '目前編組') + ' <span class="n notranslate">' + esc(dk.name || '') + '</span></h2><div class="pfa-row">' + dk.m.map(id => {
          const c = cardOf(P, id); const own = (P.cards || []).filter(x => x.id === id)[0] || (P.deckCards || {})[id];
          return c ? '<div class="pfa-deckc"><img src="' + ASSET + '/thumbnail/chara/' + c[8] + '_' + ((c[2] === 3 || c[2] === 4) && (!own || own.tr || own.specialTrainingStatus === 'done') ? 'after_training' : 'normal') + '.webp" alt="" width="64" height="64" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div>' + esc((CH[c[1]] || {}).name || '') + '<br><span class="pfa-dim">' + RAR(c[2], own && (own.tr || own.specialTrainingStatus === 'done')) + (own && +(own.masterRank || own.mr) ? ' MR' + +(own.masterRank || own.mr) : '') + '</span></div></div>' : '';
        }).join('') + '</div></div>';
      }
      return h;
    },
    _pfChars(P) {
      const CH = F.D.CH;
      const list = Object.keys(P.chars).map(id => Object.assign({ id: +id }, P.chars[id], CH[id] || {})).filter(c => c.name).sort((a, b) => b.rank - a.rank);
      if (!list.length) return '<div class="empty">沒有角色等級資料。</div>';
      const max = Math.max.apply(null, list.map(c => c.rank)), units = {}; list.forEach(c => { (units[c.unit] = units[c.unit] || []).push(c.rank); });
      const uavg = Object.keys(units).map(u => ({ u, avg: units[u].reduce((a, b) => a + b, 0) / units[u].length, n: units[u].length })).sort((a, b) => b.avg - a.avg);
      const low = list.slice(-5).reverse();
      return '<div class="pfa-card"><h2>角色等級 <span class="n">平均 ' + P.avgRank.toFixed(1) + ' · 最高 ' + max + ' · 最低 ' + list[list.length - 1].rank + '</span></h2><div class="pfa-tiles" style="margin-bottom:10px">' + uavg.map(x => '<div class="pfa-tile" style="border-left:4px solid var(--unit-' + x.u + '-text,var(--border))"><span>' + esc(UNIT[x.u] || x.u) + '</span><b>' + x.avg.toFixed(1) + '</b><small>' + x.n + ' 位平均</small></div>').join('') + '</div>' +
        '<div class="pfa-chars">' + list.map(c => '<div class="pfa-ch"><img src="' + charImg(c.id) + '" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div><b>' + esc(c.name) + '</b><div class="mb"><i style="width:' + (c.rank / max * 100) + '%;background:' + c.color + '"></i></div></div><div style="text-align:right"><span class="rk">' + c.rank + '</span>' + (c.exp != null ? '<small>EXP ' + n(c.exp) + '</small>' : '') + '</div></div>').join('') + '</div>' +
        '<p class="pfa-note" style="margin-top:10px"><span>最低的五位：</span><span>' + low.map(c => esc(c.name) + '（' + c.rank + '）').join('、') + '</span></p></div>';
    },
    _pfSongs(P) {
      if (!P.res.size) return '<div class="empty"><b>需要 Haruki 公開 suite</b>每首歌的成績在那裡。有了之後這裡會列出各難度最容易補的下一首 FC／AP、各等級的完成度與最高難度紀錄。</div>';
      const tabs = ['expert', 'master', 'append'], pool = songsOf(P), CONST = this.state.consts || {}, CLAB = (this.state.constsMeta || {}).lab || {};   // CLAB＝難易度表的寫法（37.9♯、37+ Ⅱ）；數值只拿來排序
      let h = '<div class="pfa-card"><h2>歌曲 <span class="n">定數依腐食氏 EMERALD AP 難易度表（非官方）；沒有定數的用等級</span></h2><div class="pfa-seg" role="group" aria-label="難度">' + tabs.map((d, i) => '<button type="button" data-v="' + d + '" aria-pressed="' + (i === 1) + '">' + DN[d] + '</button>').join('') + '</div></div>';
      tabs.forEach((d, i) => {
        const rows = pool.filter(s => s.lv && s.lv[d] != null).map(s => { const r = P.res.get(s.id + ':' + d); return { s, lv: s.lv[d], c: CONST[s.id + ':' + d] != null ? CONST[s.id + ':' + d] : null, cl: CLAB[s.id + ':' + d] || '', r: r ? r.r : -2, hs: r ? r.hs : 0, un: !P.unlocked || P.unlocked.has(s.id) }; });
        const key = x => (x.c != null ? x.c : x.lv);
        const nextFC = rows.filter(x => x.r < 1 && x.un).sort((a, b) => key(a) - key(b)).slice(0, 18), nextAP = rows.filter(x => x.r === 1).sort((a, b) => key(a) - key(b)).slice(0, 18);
        const fcMax = Math.max.apply(null, [0].concat(rows.filter(x => x.r >= 1).map(x => x.lv))), apMax = Math.max.apply(null, [0].concat(rows.filter(x => x.r >= 2).map(x => x.lv)));
        const hardestFC = rows.filter(x => x.r >= 1).sort((a, b) => key(b) - key(a)).slice(0, 6), hardestAP = rows.filter(x => x.r >= 2).sort((a, b) => key(b) - key(a)).slice(0, 6);
        const lvs = {}; rows.forEach(x => { const l = lvs[x.lv] = lvs[x.lv] || { t: 0, c: 0, fc: 0, ap: 0 }; l.t++; if (x.r >= 0) l.c++; if (x.r >= 1) l.fc++; if (x.r >= 2) l.ap++; });
        const st = r => r === -2 ? '沒打過' : r === -1 ? '未通關' : r === 0 ? '已通關' : r === 1 ? 'FC' : 'AP';
        const card = x => '<div class="pfa-sg"><img src="' + ASSET + '/music/jacket/' + x.s.jkt + '/' + x.s.jkt + '.webp" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div style="min-width:0"><div class="t notranslate">' + esc(x.s.title) + '</div><div class="s">Lv ' + x.lv + (x.c != null ? ' · 定數 <span translate="no">' + esc(x.cl || x.c.toFixed(1)) + '</span>' : '') + ' · ' + st(x.r) + (x.hs ? ' · ' + n(x.hs) : '') + '</div></div></div>';
        h += '<div data-d="' + d + '"' + (i === 1 ? '' : ' hidden') + '>' +
          '<div class="pfa-card"><h2 class="pfa-d-' + d + '">' + DN[d] + ' <span class="n">' + rows.length + ' 首 · FC ' + rows.filter(x => x.r >= 1).length + ' · AP ' + rows.filter(x => x.r >= 2).length + ' · 最高 FC Lv ' + fcMax + ' · 最高 AP Lv ' + apMax + '</span></h2>' +
          '<div class="pfa-tw"><table class="pfa-t"><thead><tr><th>等級</th><th class="num">曲數</th><th class="num">通關</th><th class="num">FC</th><th class="num">AP</th><th>FC 率</th></tr></thead><tbody>' + Object.keys(lvs).sort((a, b) => a - b).map(l => { const x = lvs[l]; return '<tr><td class="pfa-mono">Lv ' + l + '</td><td class="num">' + x.t + '</td><td class="num">' + x.c + '</td><td class="num">' + x.fc + '</td><td class="num">' + x.ap + '</td><td><div class="pfa-bar sm" style="min-width:80px"><i style="width:' + (x.fc / x.t * 100) + '%;background:var(--accent)"></i><i style="width:' + (x.ap / x.t * 100) + '%;background:#c060c0;margin-left:-' + (x.ap / x.t * 100) + '%"></i></div></td></tr>'; }).join('') + '</tbody></table></div></div>' +
          '<div class="pfa-two"><div class="pfa-card"><h2>最容易補的下一首 FC <span class="n">' + rows.filter(x => x.r < 1 && x.un).length + ' 首還沒 FC</span></h2>' + (nextFC.length ? '<div class="pfa-songs">' + nextFC.map(card).join('') + '</div>' : '<p class="pfa-dim">全部 FC 了！</p>') + '</div>' +
          '<div class="pfa-card"><h2>最容易補的下一首 AP <span class="n">' + rows.filter(x => x.r === 1).length + ' 首 FC 但還沒 AP</span></h2>' + (nextAP.length ? '<div class="pfa-songs">' + nextAP.map(card).join('') + '</div>' : '<p class="pfa-dim">沒有「FC 但未 AP」的曲子。</p>') + '</div></div>' +
          '<div class="pfa-two"><div class="pfa-card"><h2>最難的 FC 紀錄</h2>' + (hardestFC.length ? '<div class="pfa-songs">' + hardestFC.map(card).join('') + '</div>' : '<p class="pfa-dim">—</p>') + '</div><div class="pfa-card"><h2>最難的 AP 紀錄</h2>' + (hardestAP.length ? '<div class="pfa-songs">' + hardestAP.map(card).join('') + '</div>' : '<p class="pfa-dim">—</p>') + '</div></div></div>';
      });
      return h;
    },
    _pfChal(P) {
      const CH = F.D.CH, ids = Object.keys(CH).map(Number), per = P.chal.per;
      if (!Object.keys(per).length && !P.chal.best) return '<div class="empty">沒有挑戰 Live 資料。</div>';
      const rows = ids.map(id => ({ id, name: CH[id].name, color: CH[id].color, score: (per[id] || {}).score || 0, done: (per[id] || {}).done || 0, total: F.D.CHAL_STAGES[id] || 0 })).sort((a, b) => b.score - a.score || b.done - a.done);
      const max = Math.max.apply(null, [1].concat(rows.map(r => r.score))), sum = rows.reduce((s, r) => s + r.score, 0), doneSum = rows.reduce((s, r) => s + r.done, 0), totSum = rows.reduce((s, r) => s + r.total, 0);
      const hasScore = rows.some(r => r.score);
      return '<div class="pfa-card"><h2>挑戰 Live <span class="n">' + [P.chal.best ? '最高 ' + n(P.chal.best.score) + '（' + esc((CH[P.chal.best.id] || {}).name || '') + '）' : '', hasScore ? '26 位合計 ' + n(sum) : '', '關卡 ' + n(doneSum) + '／' + n(totSum)].filter(Boolean).map(x => '<span>' + x + '</span>').join(' · ') + '</span></h2>' +
        (hasScore ? '' : '<p class="pfa-note" style="margin-bottom:8px">每位角色的分數要有 Haruki 公開 suite；這裡先用公開檔案裡的關卡進度。</p>') +
        '<div class="pfa-chars">' + rows.map(r => '<div class="pfa-ch"><img src="' + charImg(r.id) + '" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div><b>' + esc(r.name) + '</b><div class="mb"><i style="width:' + (r.score / max * 100) + '%;background:' + r.color + '"></i></div><small>關卡 ' + r.done + (r.total ? '／' + r.total : '') + '</small></div><div style="text-align:right"><span class="rk" style="font-size:14px">' + (r.score ? n(r.score) : '—') + '</span></div></div>').join('') + '</div>' +
        '<p class="pfa-note" style="margin-top:10px">每日 1 次；關卡獎勵為固定內容。</p></div>';
    },
    _pfCards(P) {
      if (!P.cards) return '<div class="empty"><b>需要 Haruki 公開 suite</b>持卡清單在那裡；有了之後這裡會算各稀有度與各角色的收集率、專精與特訓數。</div>';
      const CH = F.D.CH, miss = jpMiss(P), avail = miss ? [] : cardsOf(P).filter(c => c[9] !== 0), own = new Set(P.cards.map(c => c.id)), byR = {}, tot = {};   // 日服索引沒載到：不拿台服的卡片清單當分母
      avail.forEach(c => { tot[c[2]] = (tot[c[2]] || 0) + 1; if (own.has(c[0])) byR[c[2]] = (byR[c[2]] || 0) + 1; });
      const mr5 = P.cards.filter(c => c.mr >= 5).length, tr = P.cards.filter(c => c.tr).length, mrSum = P.cards.reduce((s, c) => s + c.mr, 0);
      const four = {}; avail.filter(c => c[2] === 4).forEach(c => { const f = four[c[1]] = four[c[1]] || { t: 0, o: 0 }; f.t++; if (own.has(c[0])) f.o++; });
      const chRows = Object.keys(four).map(id => ({ id: +id, name: (CH[id] || {}).name || id, color: (CH[id] || {}).color || '#888', o: four[id].o, t: four[id].t })).sort((a, b) => (b.o / b.t) - (a.o / a.t) || b.o - a.o);
      return '<div class="pfa-card"><h2>卡片 <span class="n">持有 ' + n(P.cards.length) + (miss ? '' : '／' + n(avail.length) + '（' + pct(P.cards.length, avail.length) + '）') + '</span></h2><div class="pfa-tiles">' + [4, 3, 9, 2, 1].filter(r => tot[r]).map(r => '<div class="pfa-tile"><span>' + RAR(r) + '</span><b>' + n(byR[r] || 0) + '<span style="font-size:12px"> ／' + n(tot[r]) + '</span></b><small>' + pct(byR[r] || 0, tot[r]) + '</small></div>').join('') + '<div class="pfa-tile"><span>專精 5</span><b>' + n(mr5) + '</b><small>專精合計 ' + n(mrSum) + '</small></div><div class="pfa-tile"><span>已特訓</span><b>' + n(tr) + '</b></div></div></div>' +
        (miss ? '' : '<div class="pfa-card"><h2>各角色 ★4 收集率</h2><div class="pfa-chars">' + chRows.map(r => '<div class="pfa-ch"><img src="' + charImg(r.id) + '" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async"><div><b>' + esc(r.name) + '</b><div class="mb"><i style="width:' + (r.o / r.t * 100) + '%;background:' + r.color + '"></i></div></div><div style="text-align:right"><span class="rk" style="font-size:15px">' + r.o + '<span class="pfa-dim" style="font-size:11px">／' + r.t + '</span></span></div></div>').join('') + '</div></div>');
    },
    _pfMats(P) {
      if (!P.mats) return '<div class="empty"><b>需要 Haruki 公開 suite</b>豆森材料庫存在那裡。</div>';
      const FM = F.D.FIX_MATS;
      const rows = P.mats.map(m => { const f = FM[m.id] || ['素材 #' + m.id, '', '']; return { id: m.id, name: f[0], icon: f[1], rar: f[2], q: m.q, at: m.at }; }).sort((a, b) => b.q - a.q);
      return '<div class="pfa-card"><h2>豆森材料 <span class="n">' + rows.length + ' 種 · <a href="' + esc(this._linkTo('mystudio', {})) + '" data-pfa-go="mystudio">豆森工作室</a> 算像素畫要多少</span></h2><div class="pfa-tw"><table class="pfa-t"><thead><tr><th>素材</th><th class="num">庫存</th><th>最近取得</th></tr></thead><tbody>' + rows.map(r => '<tr><td><span class="pfa-mat">' + (r.icon ? '<img src="' + ASSET + '/mysekai/thumbnail/material/' + r.icon + '.webp" alt="" referrerpolicy="no-referrer" loading="lazy" decoding="async">' : '') + esc(r.name) + '</span></td><td class="num">' + n(r.q) + '</td><td class="pfa-dim" style="font-size:11px">' + (r.at ? new Date(r.at).toLocaleDateString() : '—') + '</td></tr>').join('') + '</tbody></table></div></div>';
    },
    _pfCompare(A, B, err) {
      // 第二個 ID 讀失敗時原本只閃一下提示，這一頁還寫「要比較就填第二個 ID」，看起來像沒填
      if (!B && err) return '<div class="empty"><b>比較對象讀不到</b>' + esc(err) + '</div>';
      if (!B) return '<div class="empty"><b>要比較就在上面填第二個 ID</b>兩個帳號的等級、綜合力、FC／AP、挑戰 Live、持卡會並排，再列 26 位角色等級的差。</div>';
      const CH = F.D.CH, th = P => { const t = esc(this._pfName(P)); return '<th class="num notranslate" title="' + t + '"><span class="nm">' + t + '</span></th>'; };   // 名稱限寬，完整的在卡片標題
      const M = [
        ['玩家等級', P => P.rank], ['綜合力', P => P.power && P.power.total], ['卡片基礎綜合力', P => P.power && P.power.basic], ['區域道具加成', P => P.power && P.power.area], ['角色等級加成', P => P.power && P.power.charRank],
        ['角色平均等級', P => P.avgRank ? +P.avgRank.toFixed(1) : null], ['角色等級合計', P => { const v = Object.values(P.chars).map(c => c.rank); return v.length ? v.reduce((a, b) => a + b, 0) : null; }],
        ['多人 MVP', P => P.multi && P.multi.mvp], ['SUPERSTAR', P => P.multi && P.multi.superStar], ['挑戰 Live 最高', P => P.chal.best && P.chal.best.score], ['挑戰 Live 合計', P => { const v = Object.values(P.chal.per).map(x => x.score || 0); return v.some(Boolean) ? v.reduce((a, b) => a + b, 0) : null; }],
        ['持有卡片', P => P.cards && P.cards.length], ['專精 5 張數', P => P.cards && P.cards.filter(c => c.mr >= 5).length], ['稱號數', P => P.honors]];
      ['expert', 'master', 'append'].forEach(d => { M.push([DN[d] + ' 通關', P => P.diff[d] && P.diff[d].clear], [DN[d] + ' FC', P => P.diff[d] && P.diff[d].fc], [DN[d] + ' AP', P => P.diff[d] && P.diff[d].ap]); });
      const cls = (x, y) => x > y ? 'win' : x < y ? 'lose' : '';
      let h = '<div class="pfa-card"><h2>比較 <span class="n notranslate">' + esc(this._pfName(A)) + ' vs ' + esc(this._pfName(B)) + '</span></h2><div class="pfa-tw"><table class="pfa-t pfa-cmp"><thead><tr><th>項目</th>' + th(A) + th(B) + '<th class="num">差</th></tr></thead><tbody>';
      M.forEach(m => { const a = m[1](A), b = m[1](B); if (a == null && b == null) return; const ok = a != null && b != null, da = ok ? a - b : null; h += '<tr><td>' + m[0] + '</td><td class="a ' + (ok ? cls(a, b) : '') + '">' + n(a) + '</td><td class="b ' + (ok ? cls(b, a) : '') + '">' + n(b) + '</td><td class="num pfa-dim">' + (da == null ? '—' : (da > 0 ? '+' : '') + n(Math.round(da * 10) / 10)) + '</td></tr>'; });
      h += '</tbody></table></div></div>';
      const ids = Object.keys(CH).map(Number).filter(id => (A.chars[id] || B.chars[id]));
      if (ids.length) h += '<div class="pfa-card"><h2>角色等級</h2><div class="pfa-tw"><table class="pfa-t pfa-cmp"><thead><tr><th>角色</th>' + th(A) + th(B) + '<th class="num">差</th></tr></thead><tbody>' + ids.map(id => { const a = (A.chars[id] || {}).rank || 0, b = (B.chars[id] || {}).rank || 0, d = a - b; return '<tr><td><span class="pfa-chip"><i style="background:' + CH[id].color + '"></i>' + esc(CH[id].name) + '</span></td><td class="a ' + cls(a, b) + '">' + a + '</td><td class="b ' + cls(b, a) + '">' + b + '</td><td class="num pfa-dim">' + (d > 0 ? '+' : '') + d + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
      return h;
    },
    _pfSummary(P) {
      const d = P.diff, CH = F.D.CH, L = [P.name + '（ID ' + P.id + (P.rank ? '，Rank ' + P.rank : '') + '）'];
      if (P.power) L.push('綜合力 ' + n(P.power.total) + '（卡片 ' + n(P.power.basic) + '、區域道具 ' + n(P.power.area) + '、角色等級 ' + n(P.power.charRank) + '）');
      if (P.avgRank) L.push('角色平均等級 ' + P.avgRank.toFixed(1));
      DIFFS.filter(k => d[k]).forEach(k => L.push(DN[k] + ' 通關 ' + d[k].clear + '／FC ' + d[k].fc + '／AP ' + d[k].ap));
      if (P.multi) L.push('多人 MVP ' + n(P.multi.mvp) + (P.multi.superStar != null ? '、SUPERSTAR ' + n(P.multi.superStar) : ''));
      if (P.chal.best) L.push('挑戰 Live 最高 ' + n(P.chal.best.score) + '（' + ((CH[P.chal.best.id] || {}).name || '') + '）');
      if (P.cards) L.push('持有卡片 ' + n(P.cards.length) + ' 張');
      if (P.ranked) L.push('排位 ' + rkLabel(P.ranked[0]) + '，勝率 ' + rkRate(P.ranked[0]) + '（不計和局）');
      L.push('— ' + this._pfLink(P, { pfVs: '', pfTab: '', pfPcs: '' }));
      return L.join('\n');
    },
    /* ===== 個人檔案（js/pcard.js，切到「個人檔案」分頁才載；稱號圖用 js/honor.js 合成） ===== */
    // master 單檔（稱號表等）：台服先 Haruki TC、失敗或空表改 Sekai-World（同 app.js 的 tdbJson）；日服讀 Sekai-World 日服 master
    _pfMaster(srv, name) {
      const k = srv + ':' + name; if (F.masterP[k]) return F.masterP[k];
      const one = u => { const w = watchdog(30000); return fetch(u, { signal: w.signal }).then(r => { w.done(); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }, e => { w.done(); throw e; }); };
      const p = MASTER[srv === 'jp' ? 'jp' : 'tw'].reduce((acc, base) => acc.then(d => Array.isArray(d) && d.length ? d : one(base + '/' + name + '.json').catch(() => d)), Promise.resolve(null))
        .then(d => { if (!Array.isArray(d)) throw new Error('master'); return d; });
      F.masterP[k] = p.catch(e => { delete F.masterP[k]; throw e; });
      return F.masterP[k];
    },
    _pfCard() {
      const P = F.st.A, el = this._pfQ('#pfa-p-pc'); if (!P || !el || el.__pcFor === P) return;
      if (!el.__pcFor) el.innerHTML = '<div class="empty loading">個人檔案載入中…</div>';
      if (!F.pcP) F.pcP = Promise.all([import(new URL('/js/pcard.min.js?v=5f1241c83d', location.origin).href), import(new URL('/js/honor.min.js?v=2e331027c8', location.origin).href), import(scData('collection-assets.js')).catch(() => ({}))])
        .then(r => ({ pc: r[0], H: r[1], miss: r[2].HONOR_TC_MISS ? new Set(r[2].HONOR_TC_MISS) : null }), e => { F.pcP = null; throw e; });
      F.pcP.then(m => {
        if (F.st.A !== P || F.tab !== 'pc' || !el.isConnected) return;
        el.__pcFor = P;
        m.pc.mountCard(el, P, {
          ASSET, srv: P.srv, CH: F.D.CH, cardOf: id => cardOf(P, id), H: m.H, miss: P.srv === 'jp' ? null : m.miss, toast: t => this._pfToast(t), styleParam: this.state.pfPcs || '',
          probe: F.root,   // 「跟著網站」主題讀色票：舊變數名只定義在 .pfa 上
          master: name => this._pfMaster(P.srv, name),
          // 分享連結給 app 的網址：玩家、伺服器、分頁與樣式（伺服器由 _linkTo 依全站設定帶 srv=jp）
          shareUrl: enc => this._pfLink(P, { pfVs: '', pfTab: 'card', pfPcs: enc || '' }),
          onStyle: enc => { if ((this.state.pfPcs || '') !== (enc || '')) this.setState({ pfPcs: enc || '' }); }
        });
      }).catch(() => { if (F.st.A === P && el.isConnected) el.innerHTML = '<div class="empty"><b>個人檔案載入失敗</b>網路不穩時會這樣，切到別的分頁再切回來重試。</div>'; });
    },
  };
}
