/* 設計系統 2.0「讓每個好功能都被看見」：NextStep（每頁底部「接下來你可能需要」）、NEW 標記、FeatureSpotlight、
   第一次來的角色選擇（跑榜／收集／研究／創作）與側欄「我的釘選」。
   開站後瀏覽器閒下來才由 js/app.js 的 loadDisc() 載入（不佔首屏），用 discMembers.call(app) 混進元件（同 js/costumes.js）。
   「下一步」照〈功能適配〉每頁的「下一步」欄，不隨機推薦；理由寫成一句白話。 */

// 頁面 → [[目標 id, 理由], …]（x_ 開頭是特別專案，cmd 是打開 ⌘K，newbie 是教學大全的「第一週新手」）
const NEXT = {
  home: [['newbie', '剛入坑？怎麼變強、該抽哪種池、每天該做什麼'], ['plan', '下一池夠不夠吃天井'], ['cards', '依團體、屬性與技能篩選每一張卡'], ['tut', '教學、AI 助手與社群'], ['gachasim', '抽之前先模擬機率'], ['collect', '勾選持有的卡，看收集進度'], ['res', '官方、社群與工具']],   // 首頁：已經在「快速前往」的入口不再重複列（見 discView）
  favs: [['home', '回到今天的總覽'], ['event', '看當期活動的進度']],
  notices: [['account', '登入狀態與同步'], ['settings', '要收哪些通知']],
  event: [['calc', '算還要打幾場才到目標'], ['rank', '看前百與各段榜線'], ['settings', '開推播，結算前不錯過']],
  evinfo: [['bonuscards', '這期的加成卡有哪些'], ['plan', '替下一池存水晶'], ['recap', '結算後回顧這一期']],
  recap: [['accuracy', '預測準不準，回測一次就知道'], ['evinfo', '看下一期活動的資料']],
  jpnow: [['sched', '日服的活動大約什麼時候到台服'], ['distrib', '歷年活動類型怎麼分布']],
  rank: [['calc', '離下一段榜線還要幾場'], ['analysis', '誰在衝、節奏怎麼樣'], ['lookup', '查任一位玩家的公開資料']],
  borderdb: [['accuracy', '預測的誤差有多大'], ['recap', '這一期最後怎麼收尾']],
  analysis: [['x_theater', '把前百名的逐場紀錄演成一齣劇'], ['borderdb', '歷期榜線疊在一起比較']],
  accuracy: [['analysis', '看即時的節奏分析'], ['sched', '排程預測也有命中率']],
  lookup: [['profile', '看自己的帳號分析'], ['rank', '回到活動排名']],
  calendar: [['gacha', '每一池的詳細內容'], ['plan', '把想抽的池加進存石規劃']],
  gacha: [['newbie', '限定、Fes、生日池差在哪，該抽哪一種'], ['plan', '這一池夠不夠吃天井'], ['gachasim', '用官方機率試抽看看'], ['cards', '池裡的卡片詳情']],
  twpend: [['sched', '活動與卡池的排程預測'], ['jpnow', '日服現在進行到哪裡'], ['plan', '照預測排好存石計畫']],
  sched: [['twpend', '日服有、台服還沒有的歌曲、卡片與活動'], ['plan', '照預測排好存石計畫'], ['gacha', '已經公布的卡池'], ['accuracy', '預測準不準']],
  distrib: [['gacha', '回到卡池列表'], ['sched', '接下來的排程預測']],
  news: [['notices', '站內通知'], ['event', '當期活動總覽']],
  lives: [['ost', '原聲帶試聽'], ['songs', '歌曲清單']],
  wl3: [['wl3pow', '綜合力怎麼碰到 33.6 萬上限'], ['wlsup', '後排支援隊的最佳組合']],
  wl3pow: [['wlsup', '後排加成的最佳組合'], ['deckpro', '組出單局活動 P 最高的隊伍']],
  wlsup: [['wl3pow', '主隊綜合力上限'], ['deckpro', '進階組卡與最佳化']],
  car: [['bot', '菜根機器人的指令一覽'], ['rank', '看即時排名']],
  bot: [['car', '私車排班'], ['tut', '教學大全']],
  cards: [['cardlib', '每張卡的技能逐級數值'], ['art', '下載卡面原圖'], ['rate', '勾選你有的卡']],
  cardlib: [['skillmult', '理論技能倍率一覽'], ['deckpro', '用技能組出最強隊伍']],
  art: [['cards', '回到卡片圖鑑'], ['wallpaper', '把卡面做成電腦與手機桌布'], ['namecard', '把卡面拼成自訂名片']],
  bonuscards: [['evinfo', '每期的時程與排名獎勵'], ['event', '當期活動總覽'], ['deckpro', '用加成卡組隊算活動 P']],
  skillmult: [['deckpro', '照倍率組出最佳隊伍'], ['cardlib', '看每張卡的技能敘述']],
  chars: [['cards', '角色的所有卡片'], ['story', '角色劇情'], ['costumes', '可穿的服裝']],   // 這裡還沒選角色，也不預設性別
  costumes: [['cards', '服裝對應的卡片'], ['chars', '角色圖鑑'], ['x_live2d', '看服裝的 Live2D 模型']],
  collect: [['rate', '卡片收集率'], ['evinfo', '稱號和貼圖從哪期活動拿']],
  songs: [['x_starmap', '全曲庫化成一片星空'], ['x_soundprint', '每首歌的聲音指紋'], ['chart', '把譜面攤成一張圖'], ['chartsim', '譜面即時模擬播放']],
  ost: [['lives', '虛擬 Live 的歌單'], ['x_soundprint', '每首歌的聲音指紋']],
  story: [['chars', '登場角色的資料'], ['evinfo', '這一期活動的資料']],
  comics: [['story', '劇情閱讀器'], ['tut', '教學大全']],
  fixtures: [['mystudio', '用家具做豆森設計圖'], ['materials', '素材從哪裡拿'], ['mstalk', '家具會觸發的對話']],
  mstalk: [['fixtures', '還缺哪些家具'], ['mystudio', '豆森工作室']],
  bdayparty: [['chars', '壽星的角色資料'], ['fixtures', '生日家具']],
  dolls: [['shop', '月卡值不值得買'], ['wl3pow', '玩偶加成怎麼算進綜合力']],
  materials: [['exchanges', '哪個兌換所換得到'], ['fixtures', '做家具要用的素材']],
  exchanges: [['materials', '素材從哪裡拿'], ['evinfo', '活動兌換所的期間']],
  calc: [['plan', '算完 P，再看水晶夠不夠'], ['rank', '對照即時榜線'], ['deckpro', '組出單局活動 P 最高的隊']],
  deckpro: [['calc', '回到計算中心'], ['teampower', '自己排五張卡，看綜合力與倍率'], ['skillmult', '理論技能倍率表']],
  teampower: [['deckpro', '讓程式幫你組出最佳隊伍'], ['skillmult', '各團各色的理論最高倍率'], ['dolls', '月卡玩偶輪替']],
  plan: [['gacha', '接下來的卡池'], ['shop', '不夠的話，哪個商品最划算'], ['gachasim', '試抽看看運氣']],
  gachasim: [['plan', '算完天井，看未來每一池能不能都抽到'], ['gacha', '卡池列表']],
  shop: [['plan', '存石規劃'], ['dolls', '月卡附贈的玩偶']],
  mystudio: [['fixtures', '家具圖鑑'], ['materials', '素材圖鑑']],
  namecard: [['art', '下載卡面原圖'], ['stickers', '貼圖製作器']],
  b30: [['profile', '帳號分析'], ['songs', '歌曲清單']],
  stickers: [['collect', '收集室的貼圖'], ['namecard', '名片拼圖']],
  sharezone: [['tut', '教學大全'], ['shop', '商店與儲值'], ['wallpaper', '桌布專區']],
  wallpaper: [['art', '卡面原圖直接下載'], ['x_standby', '全螢幕待機畫面'], ['stickers', '貼圖製作器']],
  songcard: [['songs', '歌曲清單'], ['chart', '譜面預覽產生器']],
  chart: [['chartsim', '全模擬譜面預覽（即時播放）'], ['songs', '歌曲清單'], ['songcard', '樂曲追加圖產生器']],
  chartsim: [['chart', '整首譜面攤成一張圖'], ['songs', '歌曲清單'], ['karaoke', '練歌房']],
  guesswho: [['chars', '角色圖鑑'], ['guessjacket', '換猜封面']],
  guessjacket: [['songs', '歌曲清單'], ['guessmusic', '換聽歌猜曲']],
  guessmusic: [['songs', '歌曲清單'], ['guessjacket', '換猜封面']],
  profile: [['songs', '最容易補的歌在歌曲清單'], ['b30', '做一張 B30 圖卡'], ['rate', '卡片收集率']],
  rate: [['cards', '卡片圖鑑'], ['plan', '缺的卡要存多少水晶']],
  haruki: [['profile', '帳號分析'], ['deckpro', '用你的卡組隊']],
  account: [['settings', '外觀、伺服器與通知'], ['notices', '站內通知']],
  settings: [['account', '我的帳號'], ['updates', '最近上線了什麼']],
  admin: [['status', '系統狀態']],
  tut: [['newbie', '第一週新手：從頭看一次'], ['assistant', '直接問 AI 助手'], ['calc', '計算中心']],
  assistant: [['tut', '教學大全'], ['cmd', '全站搜尋（⌘K）']],
  qa: [['tut', '教學大全'], ['assistant', 'AI 助手']],
  whatsnew: [['updates', '最近上線了什麼'], ['cmd', '全站搜尋（⌘K）']],
  updates: [['whatsnew', '所有功能一覽'], ['home', '回到今天']],
  res: [['credits', '製作與致謝'], ['jpnow', '日服現況']],
  credits: [['res', '資源連結']],
  status: [['rank', '活動排名']]
};
// 上線 30 天內的功能（日期照更新紀錄）；點過一次 NEW 就消失
const NEW = { sharezone: '2026/12/25', exchanges: '2026/12/02', costumes: '2026/12/02', x_live2d: '2026/12/02', x_assets: '2026/12/02', story: '2026/12/02', x_standby: '2026/12/04', mac: '2026/12/04', karaoke: '2026/12/04', wallpaper: '2026/12/07', twpend: '2026/12/09', chartsim: '2026/12/09' };
const NEW_SAY = {
  twpend: '日服已經有、台服還沒有的歌曲、卡片與活動，一頁看完，依預測的台服上線時間排序。',
  chartsim: '官方譜面即時落下播放、跟歌曲同步：自動演奏與打擊特效、A-B 循環與 0.25–2 倍速練譜，音符、軌道、背景與音效都能自訂。',
  sharezone: '42 張資料圖表，切換台服或日服後下載 PNG。內容依站上資料即時計算。',
  wallpaper: '把喜歡的卡面做成電腦或手機桌布：縱書、水彩、霓虹、漫畫、月曆等十二種設計，文字、配色與濾鏡都能自己調，最高 4K。',
  x_standby: '全螢幕時鐘配上隨機的限定卡面，手機橫放在充電座上就是桌面時鐘。',
  karaoke: '選一首歌跟著唱：所有演唱版本、MV、逐句歌詞，還有中文翻譯與羅馬拼音。',
  mac: 'Mac 原生 App：選單列快捷鍵、關掉視窗音樂照樣播，Dock 一鍵打開待機畫面。',
  exchanges: '64 個兌換所換得到什麼、要多少、限換幾次與期限，一次看完。',
  costumes: '台服一千多套服裝：全部配色、可穿角色與相關卡片。',
  x_live2d: '角色各套服裝的 Live2D 模型，視線跟著游標，可存成 PNG。',
  x_assets: '台服、日服遊戲素材的完整目錄，圖片音樂都能直接預覽。',
  story: '劇情閱讀器改讀台服中文劇本，還能搜尋台詞。'
};
// 角色：決定首頁「為你挑的」與側欄「我的釘選」（最多 6 個）
const ROLES = [
  ['run', '跑榜', '倒數、榜線、EP 計算', ['event', 'rank', 'calc', 'car', 'deckpro', 'borderdb']],
  ['collect', '收集', '圖鑑、收集率、存石', ['cards', 'rate', 'plan', 'gacha', 'collect', 'costumes']],
  ['study', '研究', '技能倍率、組卡、分析', ['skillmult', 'deckpro', 'analysis', 'cardlib', 'accuracy', 'sched']],
  ['create', '創作', '豆森、名片、貼圖', ['mystudio', 'namecard', 'stickers', 'songcard', 'chart', 'chartsim', 'b30']]
];
const ls = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} return null; };

/* 這一頁的主要資料還沒到（有錯誤就不等，照常顯示） */
function nextWait(app, s) {
  if (s.page === 'songs') return !(s.songs || []).length;
  if (s.page === 'event') return !!s.liveLoad && !s.live;
  const k = (app.DB_KEY || {})[s.page];
  return !!k && !s[k] && !s.dbErr;
}
export function discMembers() {
  return {
    NEXT_STEPS: NEXT,
    _newSeen: ls('sekai-new-seen') || {},
    isNew(id, days = 30) {
      const d = NEW[id]; if (!d || this._newSeen[id]) return false;
      const t = new Date(d.replace(/\//g, '-') + 'T00:00:00+08:00').getTime();
      return Date.now() - t < days * 864e5;
    },
    /* 家族有任一頁是新功能，側欄那一項就標 NEW。側欄只標 14 天內的（30 天會同時亮一大排，NEW 就沒意義了）。
       延伸的特別專案不算進家族：它們不在家族的分頁籤裡，逛完家族每一頁 NEW 也消不掉；特別專案自己在側欄晶片與樞紐卡上標 NEW */
    famIsNew(fid) { return this.famNewTop().includes(fid); },
    // 同時最多 2 個家族標 NEW（取最新的兩個）：以前四個家族一起亮，NEW 就成了雜訊
    famNewTop() {
      const k = Math.floor(Date.now() / 6e4);
      if (this._fnt && this._fnt.k === k && this._fnt.s === this._newSeen) return this._fnt.v;
      const ts = id => this.isNew(id, 14) ? new Date(NEW[id].replace(/\//g, '-') + 'T00:00:00+08:00').getTime() : 0, fi = this._famIndex(), best = [];
      Object.keys(fi).forEach(id => { const f = fi[id]; if (f[0] !== id) return; const t = Math.max(...[f[0]].concat(f[3]).map(ts)); if (t) best.push([id, t]); });
      const v = best.sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
      this._fnt = { k, s: this._newSeen, v }; return v;
    },
    markSeen(id) { if (!NEW[id] || this._newSeen[id]) return; this._newSeen = Object.assign({}, this._newSeen, { [id]: 1 }); ls('sekai-new-seen', this._newSeen); },
    discName(id) { return id === 'cmd' ? '全站搜尋' : id === 'newbie' ? '新手入門' : (this.PAGES[id] ? this.PAGES[id][0] : ((this.EXTRA_LINKS || []).find(x => x[0] === id) || [])[1] || id); },
    discNewNames() { const o = {}; Object.keys(NEW).forEach(id => { if (this.isNew(id, 14)) o[this.discName(id)] = 1; }); return o; },
    discRoles() { const r = ls('sekai-roles'); return Array.isArray(r) ? r : null; },
    discView(s) {
      const roles = this.discRoles() || [];
      const quick = s.page === 'home' && this.quickShown ? new Set(this.quickShown()) : null;   // 首頁的快速前往已經列了的不再推一次
      const rows = (NEXT[s.page] || [])
        .filter(([id]) => id === 'cmd' || id === 'newbie' || this.PAGES[id] || (this.EXTERNAL && this.EXTERNAL[id]) || id === 'x_intro' || id === 'x_standby')
        .filter(([id]) => !quick || !(quick.has(id) || (this.famOf && quick.has(this.famOf(id)))))
        .filter(([id]) => !(id === 'newbie' && s.page === 'tut' && s.tcat === 'newbie'));
      // 說明跟標題一樣（NEXT 表只寫了頁名，例：「歌曲清單／歌曲清單」）就改用那一頁自己的一句話介紹；也沒有就留空（CSS 不畫空的那一行）
      const nextSteps = rows.slice(0, 3).map(([id, why], i) => { const name = this.discName(id), d = this.PAGES[id] ? this.PAGES[id][1] || '' : '';
        return { id, why: why && why !== name ? why : (d !== name ? d : ''), name, ix: '→ ' + String(i + 1).padStart(2, '0') }; });
      // 釘選：依角色的預設清單合併（最多 6 個）；沒選角色就不顯示
      const pins = []; roles.forEach(r => { const R = ROLES.find(x => x[0] === r); if (R) R[3].forEach(id => { if (pins.length < 6 && !pins.includes(id) && this.PAGES[id]) pins.push(id); }); });
      // FeatureSpotlight：只在首頁，一次最多一張；關掉記住。空間首頁的新功能改在樞紐卡片上標 NEW（以前同一個功能卡片一張、聚光燈又一張，手機一屏內重複）
      const off = ls('sekai-spot-off') || {};
      const spotId = s.page === 'home' ? Object.keys(NEW).find(id => this.isNew(id) && !off[id]) : null;
      const rolesOn = s.page === 'home' && !ls('sekai-roles-done');   // 按「好了」之前一直留著，可以多選
      return {
        // 主要資料還在載入時先不放「接下來你可能需要」：內容晚到會把它往下推（CLS 0.3），也可能誤點。模板還沒到時由 .hold-v 撐住一個畫面
        nextSteps, hasNext: nextSteps.length > 0 && !this.HUBS[s.page] && !nextWait(this, s),
        navPins: pins.map(id => ({ id, href: this._navHref ? this._navHref(id) : '#', name: this.famLabel(id) && this.famOf(id) === id ? this.famLabel(id) : this.PAGES[id][0] })), hasPins: pins.length > 0,
        spotOn: !!spotId && !rolesOn, spot: spotId ? { id: spotId, name: this.discName(spotId), say: NEW_SAY[spotId] || '' } : { id: '', name: '', say: '' },
        rolesOn, roleBtns: ROLES.map(([v, n, d]) => ({ v, n, d, on: roles.includes(v) ? 'true' : 'false' })),
        onNextGo: e => { const p = e.currentTarget.dataset.p; if (p === 'cmd') this.openCmd(); else if (p === 'newbie') this.go('tut', { patch: { tcat: 'newbie', tq: '', tOpen: {}, tutMore: false } }); else this.go(p); },
        onRoleToggle: e => { const v = e.currentTarget.dataset.v; const cur = this.discRoles() || []; ls('sekai-roles', cur.includes(v) ? cur.filter(x => x !== v) : cur.concat(v)); this.setState({ discV: (this.state.discV || 0) + 1 }); },
        onRoleSkip: () => { ls('sekai-roles-done', 1); if (!this.discRoles()) ls('sekai-roles', []); this.setState({ discV: (this.state.discV || 0) + 1 }); },
        onSpotClose: () => { if (spotId) { ls('sekai-spot-off', Object.assign({}, off, { [spotId]: 1 })); this.markSeen(spotId); } this.setState({ discV: (this.state.discV || 0) + 1 }); },
        onSpotGo: () => { if (spotId) { ls('sekai-spot-off', Object.assign({}, off, { [spotId]: 1 })); this.go(spotId); } }
      };
    }
  };
}
