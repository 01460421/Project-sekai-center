class Component extends DCLogic {
  /* 頁面模板（templates/<頁>.html）：殼層的 <sc-tpl src=…> 畫到時呼叫 window.__dcTplLoad 來抓，
     抓到存進 window.__dcTpl 再重畫一次。寫成欄位是因為要在第一次 render 之前就掛好（直接開深層網址時第一次 render 就要用到）。 */
  _tplHook = (window.__dcTplLoad = src => { this.pmOfTpl(src).forEach(k => this.loadPm(k)); return this.loadTpl(src); });
  /* 頁面模組（見 PM）的模板：模組還沒到之前，從登記表讀到的一律當成還沒抓到（畫面只有「載入中…」，按不到要靠模組的按鈕）。
     擋在讀取這一端，不管是誰抓模板（js/errmsg.js 開站後會換掉 loadTpl）都一樣；模板跟模組仍然同時抓。 */
  _tplGate = (window.__dcTpl = new Proxy(window.__dcTpl || {}, { get: (o, src) => this.tplGate(o, src) }));
  /* QQ 個人連結開車隊頁：sch.html 的按鈕 → /app.html?page=car#carlink（同分頁，sessionStorage 的 sch-link 還在）。
     網址帶 #carlink 或 ?from=sch、又有 token → 這個分頁記成連結模式（重新整理也算，按「改用網站帳號」才離開）；
     js/car.js 的 carApi 會加 X-Car-Link，Worker 就用 QQ 身分、不要求站內登入。要在第一次換網址（_syncUrl 會拿掉 #carlink）之前讀，所以寫成欄位 */
  _carLinkOn = (() => { try { if (!sessionStorage.getItem('sch-link')) return false; if (/carlink/.test(location.hash) || /[?&]from=sch(&|$)/.test(location.search)) sessionStorage.setItem('sch-link-car', '1'); return sessionStorage.getItem('sch-link-car') === '1'; } catch (e) { return false; } })();
  API = 'https://api.hisekai.org/tw';
  /* 台服 master：2026-09 起以 Haruki 的 6.4 版為主（卡片、歌曲、活動與總合力上限都比 Sekai-World 新），
     Haruki 缺的表（configs、userInformations、mobCharacters 等）或整張是空的，逐檔退回 Sekai-World。 */
  TDB = 'https://raw.githubusercontent.com/Team-Haruki/haruki-sekai-tc-master/main/master';
  TDB_SW = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-tc-diff/main';
  /* ---------- 台服／日服切換 ----------
     整站一次只看一個伺服器：網址 ?srv=jp 或上次的選擇（sekai-srv），換伺服器時整頁重新載入，
     各頁的快取（state、快照、卡片索引）就不會兩服混在一起。日服的資料來源：
       - master：Sekai-World 的日服 master（dbGet 只換 JP_DB_FILES 這幾張，其餘頁面照舊讀台服）
       - 排名：自家 Worker 的 /haruki/jp/…（日服追蹤器與 Haruki 公開 API），HiSekai 只有台服
       - 現況：data/jp-now.js（CI 每天從日服 master 算好的版本、活動、卡池、新曲）
     每頁支援到哪裡見 SRV_JP／SRV_TW_ONLY：只有台服資料的頁面在日服模式會在頁首提示並給「切回台服」。 */
  SRV = (() => {
    /* 2026/12 起持卡、等級、活動 P 目標與目前分數兩服各存一格（日服鍵加 -jp）。以前共用一格：已經在用日服模式的人，第一次開站先把那格抄一份給日服；原本那格是台服的，不刪 */
    try {
      const L = localStorage;
      if (!L.getItem('sekai-srv-split')) {
        if (L.getItem('sekai-srv') === 'jp' || L.getItem('sekai-app-pid-jp')) ['sekai-cards-own', 'sekai-cards-lv', 'sekai-app-goal', 'sekai-app-cur'].forEach(k => { const v = L.getItem(k); if (v != null && L.getItem(k + '-jp') == null) L.setItem(k + '-jp', v); });
        L.setItem('sekai-srv-split', '1');
      }
    } catch (e) {}
    try {
      const q = new URLSearchParams(location.search).get('srv');
      if (q === 'jp' || q === 'tw') { localStorage.setItem('sekai-srv', q); return q; }
      return localStorage.getItem('sekai-srv') === 'jp' ? 'jp' : 'tw';
    } catch (e) { return 'tw'; }
  })();
  JP_MASTER = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main';
  JP_DB_FILES = ['gameCharacters', 'events', 'characterProfiles', 'unitProfiles', 'gameCharacterUnits', 'materials', 'mysekaiMaterials', 'tips',
                 'musicSoundTracks', 'musicSoundTrackCategories', 'mobCharacters', 'eventCards', 'limitedLoginBonuses', 'mysekaiBlueprints', 'userInformations',
                 // 終章與 WL3 的規則表：日服模式要讀日服自己的（技能上限、玩偶上限、特效卡張數、稱號加成、總合力上限）
                 'eventCardBonusLimits', 'eventSkillScoreUpLimits', 'eventHonorBonuses', 'eventMysekaiFixtureGameCharacterPerformanceBonusLimits', 'eventTotalPowerLimits'];
  /* 日服資源：日服現況頁底部與資源連結頁共用。[分類, [[名稱, 網址, 說明]…]]。
     2026/10/23 逐一確認過還在更新（研究代理實際載入或用搜尋結果、API 佐證）；已停更的不列：
     pjsek.ai（API 停用）、AppMedia（2026/8 底停更）、wikiwiki.jp/pjsekai、Chart Cyanvas、sdvx.in 的プロセカ頁。 */
  JP_RES = [
    ['官方', [['プロジェクトセカイ 官方網站', 'https://pjsekai.sega.jp/', '日服官網：角色、歌曲、劇情與系統介紹'],
              ['官方 NEWS', 'https://pjsekai.sega.jp/news/index.html', '更新說明、活動、維護與徵稿公告'],
              ['官方 X（@pj_sekai）', 'https://x.com/pj_sekai', '活動、卡池、直播與維護消息最快的地方'],
              ['官方 YouTube', 'https://www.youtube.com/@pj_sekai_colorfulstage', '3DMV／2DMV、宣傳影片與官方直播'],
              ['官方網路商店', 'https://pjsekai.sega.jp/webstore', '水晶與通行證比遊戲內便宜（日本帳號）']]],
    ['資料庫', [['Sekai Viewer', 'https://sekai.best/', '多服資料庫：卡片、活動、卡池、歌曲、Live2D 與素材，介面有繁中'],
              ['Moesekai', 'https://pjsk.moe/zh-tw/', '卡片、歌曲 Meta、活動、MySekai、劇情與多種工具，介面有繁中'],
              ['ぷろせかもえ！', 'https://pjsekai.moe/', '日文資料分析站：卡片、歌曲、譜面與活動'],
              ['twy.name プロセカ資料', 'https://twy.name/PJSK/', '活動、歌曲、譜面、區域道具與 MySekai 素材／家具表'],
              ['SPICA 攻略資料庫', 'https://spica.wiki/proseka/', '卡片、歌曲、活動、卡池、稱號與服裝，附編成模擬器']]],
    ['Wiki 與攻略', [['プロジェクトセカイ攻略Wiki', 'https://pjsekai.com/', '日本玩家常用：難易度表、卡片一覽、活動與卡池時程'],
              ['Game8 プロセカ攻略', 'https://game8.jp/pjsekai', '最強編成、活動／卡池預測、MySekai 素材與家具'],
              ['Gamerch プロセカ攻略Wiki', 'https://gamerch.com/pjsekai/', '活動一覽、下期預測、卡池與排位賽攻略'],
              ['Sekaipedia', 'https://www.sekaipedia.org/wiki/Main_Page', '英文社群 Wiki：劇情英譯、卡片數值與機制說明'],
              ['Project SEKAI Wiki（Fandom）', 'https://projectsekai.fandom.com/', '英文 Wiki，用國際服譯名，有日服卡池／活動列表']]],
    ['榜線', [['Sekai Viewer 活動追蹤', 'https://sekai.best/eventtracker', '日服當期各名次即時分數與歷史榜線圖'],
              ['Haruki 工具箱｜榜線', 'https://haruki.seiunx.com/rank-border', '各服即時名次分數與走勢（本站日服榜線也來自 Haruki）'],
              ['33 Kit 活動預測', 'https://3-3.dev/pjsk-predict', '日服當期 T50～T100000 終分預測，另有歷屆最終資料'],
              ['Moesekai 即時排行榜', 'https://pjsk.moe/zh-tw/realtime-ranking-next/', '個人分數曲線、48 小時熱圖、時速與 P10～P90 預測']]],
    ['工具', [['Haruki 工具箱', 'https://haruki.seiunx.com/', '組隊推薦、活動規劃、PT 計算、劇情閱讀與資料查詢'],
              ['33 Kit 自動組隊', 'https://3-3.dev/sekai/deck-recommend', '照手上的卡算活動或分數最佳隊伍（以日服為主）'],
              ['Moesekai 組隊推薦', 'https://pjsk.moe/zh-tw/deck-recommend/', '活動收益與最佳隊伍；另有控分計算器'],
              ['Sekai Viewer 活動 PT 計算', 'https://sekai.best/event_calc', '活動 PT 試算與歌曲 Meta 效率比較'],
              ['プロセカ練習場', 'https://proseka-trainer.com/', 'AUTO 譜面影片分段、變速練習，HARD～MASTER 全曲'],
              ['Tomo 的活動 PT 計算機', 'https://keisan.site/exec/user/1745298080', '綜合力、實效值、加成 → 多人 Live 與 MySekai 每場 PT']]],
    ['社群與開放資料', [['Project SEKAI ENG（@pjsekai_eng）', 'https://x.com/pjsekai_eng', '非官方英譯日服公告與新聞'],
              ['r/ProjectSekai', 'https://www.reddit.com/r/ProjectSekai/', '最大的英文社群：日服與國際服資訊、新手問答'],
              ['Sekai-World 日服 master', 'https://github.com/Sekai-World/sekai-master-db-diff', '日服 master 的每日差分，本站日服資料的來源'],
              ['Team-Haruki', 'https://github.com/Team-Haruki', '日服 master 收集、API 代理與劇情播放器等開源專案']]],
  ];
  JP_RES_NOTE = '要讀帳號資料的個人化功能（Haruki、Moesekai 的「我的卡」等）需要透過代理或抓包模組上傳，使用前請先看遊戲使用條款。官方 2026/4/27 公告：5/5 起使用非官方製譜 App 可能被禁止參加官方大賽與活動。';
  SRV_JP = ['jpnow', 'wl3', 'wl3pow', 'news', 'rank', 'analysis', 'shop', 'borderdb', 'lookup', 'wlsup', 'collect', 'event', 'evinfo', 'calendar', 'gacha', 'lives', 'story', 'distrib', 'bonuscards', 'fixtures', 'mstalk', 'cardlib', 'cards', 'chars', 'materials', 'comics', 'ost', 'songs', 'sched', 'haruki', 'rate', 'art', 'skillmult', 'dolls', 'gachasim', 'bdayparty', 'teampower', 'wallpaper', 'twpend'];
  SRV_TW_ONLY = [];
  /* 日服模式照樣能用、但資料是台服的頁面：頁首提示一行，不擋也不跳走（日服的曲庫係數與譜面定數還沒有自己的版本） */
  SRV_TW_DATA = { b30: 'B30 的譜面定數是台服的：日服獨有或較新的譜面可能還沒有。', plan: '卡池時間是台服預測，儲值商品是台幣定價。', costumes: '服裝清單與上線日是台服的。',
    exchanges: '兌換所、價格與期間是台服的。', cos3d: '服裝清單是台服的。' };
  /* 介面語言：繁中是原文；其他三種由 js/i18n.js 在 DOM 上換字（簡中用 OpenCC 全站轉，英日用介面詞典）。
     網址 ?lang= 或上次的選擇；第一次來、瀏覽器是簡中就直接用簡中，英日只跳一次提示不自動換。 */
  LANGS = [['zh-TW', '繁體中文', '繁'], ['zh-CN', '简体中文', '简'], ['en', 'English', 'EN'], ['ja', '日本語', '日']];
  _langInit() {
    let v = '';
    try {
      const q = new URLSearchParams(location.search).get('lang');
      if (q && this.LANGS.some(x => x[0] === q)) { v = q; localStorage.setItem('sekai-lang', q); }
      else v = localStorage.getItem('sekai-lang') || '';
    } catch (e) {}
    if (!v) {
      const nav = String((navigator.languages && navigator.languages[0]) || navigator.language || '').toLowerCase();
      if (/^zh-(cn|sg|hans)/.test(nav)) v = 'zh-CN';
      else if (/^(en|ja)/.test(nav)) {
        const sug = nav.slice(0, 2);
        let seen = false; try { seen = !!localStorage.getItem('sekai-lang-hint'); localStorage.setItem('sekai-lang-hint', '1'); } catch (e) {}
        if (!seen) setTimeout(() => this.setState({ langHint: sug }), 1000);
      }
    }
    v = v || 'zh-TW';
    this.setState({ lang: v });
    if (v !== 'zh-TW') this.setLang(v, true);
  }
  async setLang(v, boot) {
    v = this.LANGS.some(x => x[0] === v) ? v : 'zh-TW';
    if (!boot) { try { if (v === 'zh-TW') localStorage.removeItem('sekai-lang'); else localStorage.setItem('sekai-lang', v); } catch (e) {} }
    this.setState({ lang: v, langHint: '' });
    /* 連按兩種語言時以最後一次為準：以前先按的那個若詞典或 OpenCC 比較晚到，會蓋掉後按的（選單顯示繁中、畫面卻是簡中）。
       applyLang 也排隊一個一個跑，免得兩次的 DOM 換字交錯 */
    const seq = this._langSeq = (this._langSeq || 0) + 1;
    if (v === 'zh-TW' && !this._i18n) return;
    try {
      if (!this._i18n) this._i18n = await import('./js/i18n.js?v=b6e3140e7d');
      /* 英文、日文的全站詞典（各約一兩百 KB）只有選了那個語言才下載；簡中另有一份幾 KB 的逐句修正（其餘由 OpenCC 轉） */
      const DICTS = { en: () => import(scData('i18n-en.js')), ja: () => import(scData('i18n-ja.js')), 'zh-CN': () => import(scData('i18n-zh-hans.js')) };
      let dict = null;
      if (DICTS[v]) { try { dict = (await DICTS[v]()).I18N || null; } catch (e) { dict = null; } }
      if (seq !== this._langSeq) return;
      await (this._langQ = (this._langQ || Promise.resolve()).catch(() => {}).then(() => seq === this._langSeq ? this._i18n.applyLang(v, dict) : null));
      if (seq !== this._langSeq) return;
      if (DICTS[v] && !dict && v !== 'zh-CN') this._toast('翻譯模組載入失敗，請稍後再試');   // 詞典沒載到：畫面只翻了一半，以前完全不提
      try { const w = this._wantTitle; if (w) document.title = this._i18n.tr(w); } catch (e) {}
      this.setState({ i18nV: v + Date.now() });   // 資料層的翻譯（技能敘述、卡池名、角色介紹）要等詞典到了再重畫一次
    } catch (e) { if (seq === this._langSeq) this._toast('翻譯模組載入失敗，請稍後再試'); }
  }
  /* 日服模式下換掉頁首說明（原本寫的是台服來源） */
  SRV_SUB = {
    collect: '貼圖、稱號、邊框與收藏 BOX 圖鑑（日服 master · 官方素材）',
    bdayparty: '日服豆森生日派對（祝祭の庭園）：慶典之花的流程與時程、露水與加成卡計算、累計獎勵與生日家具（日服 master）',
    news: '日服遊戲內公告（日服 master）：活動、卡池、樂曲、企劃與維護，點開是遊戲內的公告頁',
    rank: '日服即時排名與分段榜線（Haruki 日服追蹤器，約 10～20 秒更新一次）',
    borderdb: '日服歷屆終線（Sekai Viewer 與 Haruki 日服追蹤器）：依型態、團體、天數、屬性與角色交叉篩選，看各段位排行；含 T1萬～T10萬',
    analysis: '日服榜線預測、前百玩家的節奏與逐場紀錄、活躍度，以及第 202 期起的歷屆入榜紀錄（Haruki 日服追蹤器）',
    lookup: '用日服玩家 ID 查活動的即時名次、與上一名的差距、近一小時的場數與每一場的得分（Haruki 活動追蹤器）',
    cards: '日服全部卡片（Sekai-World 日服 master）：依團體、角色、屬性、稀有度、來源篩選',
    chars: '26 位角色的檔案（日服 master）：聲優、生日、身高、學校、喜好與相關卡片',
    comics: '遊戲內小提示的一格漫畫（日服原版）',
    rate: '日服卡片勾選，即時算出各團與各稀有度的收集進度',
    songs: '日服全曲，等級為日服現制（含 +）；BPM／歌長來自社長 bot',
    event: '日服這一期一頁看完：倒數、我的名次（綁定日服 ID）、榜線、當期卡池、加成卡與劇情',
    evinfo: '日服任一期活動的時程、加成屬性與角色、活動卡、排名獎勵，WL 章節與嘉年華隊伍（日服 master）',
    calendar: '日服的卡池、活動、虛擬 Live 與豆森活動日曆（日本時間）',
    gacha: '日服卡池列表：近兩年的卡池與 PU 卡（日服 master，日本時間）',
    lives: '日服歷代虛擬 Live 的期間、場次、歌單與出演角色',
    story: '活動、主線、卡片、區域對話、個人與特別劇情：日服原文，可播語音',
    distrib: '日服卡池與活動的時間分布，以及各角色距上次限定的天數',
    bonuscards: '各期活動的加成屬性、加成角色與當期加成卡一覽',
    fixtures: 'MySekai 家具（日服 master）：分類、標籤、尺寸、顏色與製作素材',
    mstalk: 'MySekai 角色對話清單（日服）：勾選看過的對話，一眼看出還缺哪些家具',
    cardlib: '日服逐張卡的技能敘述與各等級數值',
    shop: '日服商城全商品（日服 master，日圓定價）的 CP 值排行 · 月卡通行證攤提 · 智慧推薦最省錢購買組合',
    gachasim: '依日服官方機率與池內權重模擬近 13 個月的卡池（日服 master，日本時間）',
  };
  setSrv(v) {
    v = v === 'jp' ? 'jp' : 'tw';
    if (v === this.SRV) return;
    try { localStorage.setItem('sekai-srv', v); } catch (e) {}
    const u = new URL(location.href);
    if (v === 'jp') u.searchParams.set('srv', 'jp'); else u.searchParams.delete('srv');
    // 日服的首頁就是日服現況；停在只有台服資料的頁面就帶回首頁
    if (v === 'jp' && this.SRV_TW_ONLY.includes(this.state.page)) u.searchParams.delete('page');
    this.setState({ srvSwitching: v });
    setTimeout(() => location.assign(u.toString()), 260);
  }
  /* ---------- 收集率 ---------- */
  /* ---------- 全站資料備份 ----------
     app.html 與 index.html(經典版/B30/儲值分析)同源,共用同一份 localStorage,
     所以在這裡備份就涵蓋全站。只收使用者資料,不收可重建的快取。 */
  BK_KEYS = [
    ['sekai-amp-pls', '我的播放清單'], ['sekai-app-pid', '綁定的玩家 ID'], ['sekai-app-pid-jp', '綁定的日服玩家 ID'], ['sekai-app-goal', '活動P 目標'], ['sekai-contrib', '榜線回報開關'], ['sekai-app-cur', '活動P 目前'], ['sekai-app-goal-jp', '活動P 目標（日服）'], ['sekai-app-cur-jp', '活動P 目前（日服）'],
    ['sekai-cards-own', '收集率：持有卡片'], ['sekai-cards-own-jp', '收集率：持有卡片（日服）'], ['sekai-mst-done', '豆森對話：已看過'], ['sekai-mst-own', '豆森對話：已擁有的家具'],
    ['sekai-fav', '收藏與待辦'], ['sekai-oshi', '推角'], ['sekai-calc-presets', '計算中心：我的設定'], ['sekai-rs-presets', '跑榜工作室：儲存設定'],
    ['sekai-b30-marks', 'B30：成績'], ['sekai-b30-name', 'B30：顯示名稱'],
    ['sekai-b30-zh', 'B30：曲名語言'], ['sekai-b30-fmt', 'B30：定數格式'],
    ['sekai-b30-dec', 'B30：小數位數'], ['sekai-b30-ex', 'B30：紅譜定數來源'], ['sekai-ai-dual', 'AI：雙路並行'],
    ['sekai-gc-in', '抽卡模擬：天井期望的輸入'], ['sekai-shop-owned', '儲值分析：已購買'], ['sekai-shop-price-ov', '儲值分析：自填價格'],
    ['sekai-shop-roleid', '儲值分析：官網 role_id'], ['sekai-shop-webcart', '儲值分析：選購清單'],
    ['sekai-shop-owned-jp', '儲值分析：已購買（日服）'], ['sekai-shop-price-ov-jp', '儲值分析：自填價格（日服）'],
    ['sekai-base-ep', 'EP 計算器設定'], ['sekai-teampower', '組隊綜合力：隊伍與加成'], ['sekai-sharezone', '分享專區：圖片配色'], ['sekai-wallpaper', '桌布專區：上次的設定與自己存的組合'], ['sekai-cards-lv', '收集率：專精與技能等級'], ['sekai-cards-lv-jp', '收集率：專精與技能等級（日服）'], ['sekai-hk-asset', 'Haruki 專區：素材節點'], ['sekai-hk-respick', 'Haruki 專區：今日資源選了哪些'], ['sekai-bgm', '背景音樂：開關'], ['sekai-bgm-v', '背景音樂：音量'], ['sekai-theme', '主題'], ['sekai-tone', '配色風格'], ['sekai-visual', '視覺模式'], ['sekai-skin', '顯示版本'], ['sekai-unit', '團體主題色'], ['sekai-srv', '伺服器（台服／日服）'], ['sekai-jpnm', '日服模式的人名寫法'], ['sekai-home-mode', '首頁模式（新手／衝榜）'], ['sekai-tut-done', '教學大全：看完的條目'], ['sekai-last-seen', '首頁：你上次看到這裡'], ['sekai-sfx', '播放器：音效設定'], ['sekai-lang', '介面語言']
  ];
  bkCollect() {
    const d = {};
    this.BK_KEYS.forEach(([k]) => { try { const v = localStorage.getItem(k); if (v != null) d[k] = v; } catch (e) {} });
    return d;
  }
  bkExport() {
    const data = this.bkCollect(), n = Object.keys(data).length;
    if (!n) { this.setState({ bkMsg: '目前沒有任何可備份的資料' }); return; }
    const blob = new Blob([JSON.stringify({ app: 'project-sekai-center', v: 1, at: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sekai-center-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.setState({ bkMsg: '已匯出 ' + n + ' 項資料' });
  }
  /* CSV 匯出：持有卡片（收集率勾選）與收藏清單，給想自己做表的人；Excel 開得了（BOM＋CRLF） */
  bkExportCsv(kind) {
    const csv = rows => '\ufeff' + rows.map(r => r.map(v => { const t = String(v == null ? '' : v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n');
    let rows = [], name = '';
    if (kind === 'cards') {
      let own = []; try { this.ownFromCode(localStorage.getItem(this.CARD_KEY) || ''); own = [...(this._own || [])]; } catch (e) {}   // CARD_KEY 是 bitmap 編碼，不是 JSON
      const cards = this.state.rateCards || [], byId = {}; cards.forEach(c => { byId[c[0]] = c; });
      const AT = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
      rows = [['卡片 id', '卡名', '角色', '稀有度', '屬性']].concat(own.map(Number).filter(Boolean).sort((a, b) => a - b).map(id => { const c = byId[id]; return c ? [id, c[7], this.charName(c[1]) || c[1], c[2] === 9 ? '生日' : '★' + c[2], this.ATTR_ZH[AT[c[3]]] || ''] : [id, '', '', '', '']; }));
      name = 'sekai-cards-own'; if (!cards.length) this.loadCards();
    } else {
      rows = [['類型', 'id', '名稱', '頁面', '加入時間']].concat((this.state.favs || []).map(f => [f.kind, f.id, f.n || '', f.p || '', f.t ? new Date(f.t).toISOString() : '']));
      name = 'sekai-favs';
    }
    if (rows.length <= 1) { this.setState({ bkMsg: kind === 'cards' ? '還沒有勾選任何持有卡片（收集率頁勾）' : '還沒有收藏' }); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' })); a.download = name + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    this.setState({ bkMsg: '已匯出 ' + (rows.length - 1) + ' 列 CSV' });
  }
  bkImport(file) {
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      let j; try { j = JSON.parse(fr.result); } catch (e) { this.setState({ bkMsg: '檔案不是有效的 JSON' }); return; }
      const d = j && j.data;
      if (!d || typeof d !== 'object') { this.setState({ bkMsg: '這不是本站的備份檔' }); return; }
      /* 只收字串值：備份檔的值本來都是字串，被改過的檔若放了物件，String() 會把 "[object Object]" 寫進去蓋掉原本的資料 */
      const allow = new Set(this.BK_KEYS.map(x => x[0])), ks = Object.keys(d).filter(k => allow.has(k) && typeof d[k] === 'string');
      if (!ks.length) { this.setState({ bkMsg: '這個備份檔裡沒有可以還原的項目' }); return; }
      if (!confirm('用備份檔覆蓋這台裝置的 ' + ks.length + ' 項設定與紀錄？重新載入後幾秒內可以按「復原」。')) return;
      this._undoKeep('已從備份還原', ks);
      let n = 0, skip = 0;
      Object.keys(d).forEach(k => {
        if (!allow.has(k) || typeof d[k] !== 'string') { skip++; return; }
        try { localStorage.setItem(k, d[k]); n++; } catch (e) {}
      });
      this.setState({ bkMsg: '已還原 ' + n + ' 項' + (skip ? '（略過 ' + skip + ' 項不認得的）' : '') + '，即將重新載入…' });
      setTimeout(() => location.reload(), 900);
    };
    fr.onerror = () => this.setState({ bkMsg: '讀取失敗' });   // 以前讀不到檔案時什麼訊息都沒有
    fr.readAsText(file);
  }

  get CARD_KEY() { return this.SRV === 'jp' ? 'sekai-cards-own-jp' : 'sekai-cards-own'; }   // 兩服各存一格；匯入前的備份是同名加 -prev
  /* 每張卡的專精與技能等級,跟持有清單分開存。
     不能塞進 CARD_KEY —— 那是 bitmap，一張卡只有一個 bit，而且它同時是
     分享碼，格式一改所有人手上的舊碼就失效了。 */
  get LV_KEY() { return this.SRV === 'jp' ? 'sekai-cards-lv-jp' : 'sekai-cards-lv'; }
  // cards-index.js 的 UNITS 順序 → 站內 UNITS 的鍵
  UNIT_OF = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
  RARITY = [[4, '★4'], [3, '★3'], [2, '★2'], [1, '★1'], [9, '生日']];   // 生日卡排最後，不夾在 ★4 與 ★3 中間
  SUPPLYN = ['常駐', '生日限定', '期間限定', '彩FES限定', 'BLOOMFES限定', '團體活動限定', '聯動限定'];

  /* 顯示版本：原版（''）以外的八個。後六個是各團體的セカイ（<html> 另外掛 skin-sekai），預設記號色 = 那一團的顏色，
     選了「團體主題色」就換成那一團（unit-* 在這六版照常掛） */
  SKIN_KEYS = ['literary', 'stage', 'notebook', 'idol', 'street', 'park', 'void', 'track'];
  SKIN_SEKAI = { notebook: 'ln', idol: 'mmj', street: 'vbs', park: 'wxs', void: 'n25', track: 'vs' };
  // 瀏覽器頂列顏色 [淺, 深]（app.html 頁首的小腳本有同一份）
  SKIN_TC = { literary: ['#eceef2', '#0c0f1b'], stage: ['#eceef1', '#0a0b0d'], notebook: ['#f4f1e8', '#1c2622'], idol: ['#fbf5fa', '#140f24'],
    street: ['#e8e5de', '#0e0e10'], park: ['#f3e8d0', '#1a1320'], void: ['#f1f1f3', '#111114'], track: ['#e9edef', '#14181b'] };
  SKIN_NOTE = {
    notebook: '筆記本版的螢光筆跟著「團體主題色」走，沒選就是 Leo/need 的藍。',
    idol: '偶像版的應援棒跟著「團體主題色」走，沒選就是 MMJ 的綠。',
    street: '街頭版的噴漆跟著「團體主題色」走，沒選就是 VBS 的紅。',
    park: '樂園版的燈泡跟著「團體主題色」走，沒選就是 WxS 的黃。',
    void: '留白版唯一的顏色跟著「團體主題色」走，沒選就是 25時 的紫。',
    track: '音軌版的音符方塊跟著「團體主題色」走，沒選就是虛擬歌手的青綠。'
  };

  UNITS = {
    // n 是膠囊／表頭用的短名（繁中站統一用 WxS、25時，不用日文簡稱）；full 是全名，放在 title 給滑鼠與報讀器
    ln:  { n:'Leo/need', full:'Leo/need', c:'#4455dd', t:'#fff', keys:['LN'] },
    mmj: { n:'MMJ', full:'MORE MORE JUMP！', c:'#88cc44', t:'#1d2610', keys:['MMJ'] },
    vbs: { n:'VBS', full:'Vivid BAD SQUAD', c:'#ee6644', t:'#2b1410', keys:['VBS'] },
    wxs: { n:'WxS', full:'Wonderlands×Showtime', c:'#ffbb33', t:'#2b2208', keys:['WS'] },
    n25: { n:'25時', full:'25時、Nightcord見。', c:'#aa66cc', t:'#1e1030', keys:['25時'] },
    vs:  { n:'VS', full:'VIRTUAL SINGER', c:'#44cccc', t:'#0c2b29', keys:['VS', '無副團'] }
  };
  TONES = [
    ['活動', 'wl', '活動'],   // 每期活動（日曆）；其餘是卡池與其他日程的類型
    ['FES池', 'fes', 'FES 池'],
    ['普通限定池', 'lim', '限定池'],
    ['常駐池', 'nm', '常駐池'],
    ['有償池', 'paid', '有償池'],
    ['生日池', 'bd', '生日池'],
    ['World Link池', 'wl', 'WL 池'],
    ['World Link支援池', 'wl', 'WL 支援'],
    ['復刻限定池', 'rr', '復刻池'],
    ['免費池', 'free', '免費池'],
    ['禮物池', 'gift', '禮物池'],
    ['新手池', 'nb', '新手池'],
    ['豆森活動', 'ms', '豆森'],
    ['應援活動', 'sup', '應援'],
    ['選角池', 'sel', '選角池'],
    ['新曲', 'song', '新曲'],
    ['虛擬 Live', 'live', 'Live'],
    ['登入活動', 'login', '登入'],
    ['角色生日', 'cb', '生日'],
    ['其他', 'ot', '其他']
  ];
  /* 卡池表的「其他」太籠統：6.0 起有免費招募、歡樂禮物包（gift）、新手／回歸池，照名稱與備註分出來 */
  gachaTone(g) {
    if (g.t && g.t !== '其他') return g.t;
    const h = (g.n || '') + ' ' + (g.note || '');
    if (/免費/.test(h)) return '免費池';
    if (/禮物包|禮物招募/.test(h)) return '禮物池';
    if (/新手|回歸|邀請朋友/.test(h)) return '新手池';
    if (/選角|自選角色|セレクトキャラクター/.test(h)) return '選角池';   // 5.5 週年（日服 6.4）：自選角色的招募，抽到該角色另有氣球可換
    return g.t || '其他';
  }
  /* Beta 功能：標題旁掛「Beta」，頁首下方一行免責聲明（還在測試、結果可能有誤或隨時調整） */
  BETA = {
    karaoke: '練歌房還在測試：AI 辨識的歌詞、翻譯與羅馬拼音可能有誤；完整版音樂與 MV 是嵌入 YouTube 的公開影片，可能被下架或無法播放；去人聲與自動對齊的效果依歌曲而定。內容僅供練習參考，歌曲與影片版權屬原權利人。',
    cos3d: '3D 試衣間還在測試：模型即時從 sekai.best 的公開素材載入，部分服裝可能缺件、穿模或顯示異常，以遊戲內實際外觀為準。',
    assistant: 'AI 助手還在測試：AI 的回答可能有誤或過時，榜線、卡池、活動等重要資訊請以遊戲內公告與站上資料為準。',
  };
  PAGES = {
    home:     ['首頁', '當期活動、遊戲通知、主要卡池與我的進度'],
    event:    ['活動總覽', '本期活動一頁看完：倒數、我的名次、榜線預測、當期卡池、加成卡與劇情'],
    evinfo:   ['活動資料', '任一期活動的時程、加成屬性與角色、活動卡（抽卡／活動商店）、排名獎勵，WL 章節與嘉年華隊伍'],
    jpnow:    ['日服現況', '日服目前的版本、進行中的活動與即時榜線、開放中的卡池、新曲，以及網路上的日服資源'],
    twpend:   ['台服尚未實裝', '日服已有、台服還沒有的歌曲、卡片與活動'],
    sched:    ['排程預測', '台服照日服同一天加一年、日服照自己的年度排程：未來活動與卡池的預測時間（含日服還沒公布的），逐期回測命中率與延遲歷史'],
    favs:     ['收藏與待辦', '星號收藏的卡片、角色、家具、歌曲與卡池，加上還沒做完的事：跑榜目標、豆森缺的家具、未讀通知'],
    calendar: ['卡池與活動日曆', '卡池開放期間（台服預測時間）'],
    gacha:    ['卡池列表', '台服卡池與預測，資料至 2027/6'],
    songs:    ['歌曲清單', '台服全曲（Haruki 台服 master）＋日服未實裝曲（Sekai-World 日服 master），BPM／歌長來自社長 bot'],
    rank:     ['活動排名', '即時排名與分段榜線（HiSekai API）'],
    calc:     ['計算中心', '活動 P（EP）精算 · 效率排行 · 摸魚表 · 活動試算 · 推隊倍率 · 抽卡天井 · 應援活動 · MySekai · 體力回復 · 排位賽 · 控分速查'],
    deckpro:  ['進階計算', '綜合力 · 組卡優化 · 分數估算 · 跑榜工作室（完整引擎，即時抓主資料庫）'],
    teampower:['組隊綜合力與倍率', '自己排五張卡：卡面、特訓、專精、技能等級與卡片等級，加上區域道具、MySekai 大門、玩偶與角色等級，算隊伍綜合力與推隊倍率；可切換日服進度'],
    mystudio: ['豆森工作室', '圖片轉彩色方塊像素畫：材料、步驟、設計圖、建造播放；等距 3D 家具擺設模擬（照遊戲場地格數、可堆疊）；角色生日看板'],
    profile:  ['帳號分析', '玩家 ID 一填：綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料，兩帳號並排比較'],
    plan:     ['存石規劃', '未來一年每一池的 PU 卡與你的持卡對照，水晶收支推算到每池能存幾抽，勾想抽的池看會不會不夠'],
    namecard: ['名片拼圖', '上傳任何圖片，自動拆成自訂名片能用的圖形：每一步的形狀、位置、大小、角度、顏色與透明度，照著一層層疊就能拼出來'],
    shop:     ['儲值分析', '商城全商品 CP 值 · 月卡通行證攤提 · 智慧推薦最省錢購買組合'],
    b30:      ['B30 產生器', 'Best 30 實效值圖卡（Unibot 風格版面），可下載 PNG'],
    haruki:   ['Haruki 專區', '用你在 Haruki 工具箱的遊戲資料：活動最佳組卡、角色等級 EXP，以及 master、素材與 API 資源'],
    tut:      ['教學大全', '第一週新手入門、養成、車隊、衝榜與音遊練習問答'],
    gachasim: ['抽卡模擬', '依官方機率模型模擬抽卡（可選期數與卡池）'],
    collect:  ['收集室', '貼圖、稱號、邊框與收藏 BOX 圖鑑（台服主資料庫 · 官方素材）'],
    rate:     ['收集率', '卡片圖鑑勾選，即時算出各團與各稀有度的收集進度'],
    analysis: ['分析中心', '榜線終線預測與玩家節奏剖析'],
    res:      ['資源連結', '官方、資訊站、社群、Wiki 與工具'],
    borderdb: ['榜線資料庫', '歷期榜線交叉篩選與各段位排行'],
    credits:  ['製作與致謝', '共同作者、合作夥伴與感謝名單'],
    whatsnew: ['功能介紹', '本站所有功能一覽：依分類瀏覽或搜尋，點了直接前往'],
    updates:  ['更新紀錄', '網站每一次的功能新增與修正：依月份分組，可搜尋、依功能分類篩選'],
    account:  ['我的帳號', '登入後雲端同步設定，並管理偵測訂閱與通知'],
    settings: ['設定', '伺服器與語言、玩家 ID、歌曲音源、主題與顯示版本、首頁與側欄的版面、備份：全站的設定都在這一頁'],
    android:  ['Android App', '把資源中心裝成手機 App：全螢幕、長按圖示直達活動、圖鑑、工具，通知與離線瀏覽都能用'],
    mac:      ['Mac App', '把資源中心裝成 Mac 原生 App：選單列快捷鍵、關視窗音樂照播、Dock 直達待機畫面與各空間'],
    windows:  ['Windows App', '把資源中心裝成 Windows App：獨立視窗與快捷鍵、關視窗音樂照播、下載的播放清單不會被清掉'],
    status:   ['系統狀態', '資料管線的執行狀況、即時排名來源是否正常、逐局追蹤器與各資料檔最近更新的日期'],
    recap:    ['活動回顧', '結算後的一期一報：最終榜線與歷屆對照、各段位走勢與每日增量、前百、你的名次曲線，以及預測準不準'],
    accuracy: ['預測準確度', '每一期在 25／50／75／90% 進度的榜線預測，跟結算後的終線差多少'],
    car:      ['私車排班', '菜根機器人的車隊班表：多車分開排班（不限車數）、報班與推手標記（Discord 或綁定 QQ 登入）'],
    bot:      ['菜根機器人', '車隊排班、查榜、點歌的機器人：Discord、QQ、網頁三邊同步，附指令清單圖'],
    admin:    ['管理後台', '使用者管理、站台統計與金鑰'],
    botadm:   ['機器人管理', '查看機器人所在的伺服器並調整設定'],
    assistant:['AI 助手', '用問的就好：榜線、卡池、編組、規劃，它會自己去查站上的資料'],
    notices:  ['通知', '偵測訂閱觸發時的站內通知'],
    qa:       ['提問所', '提問與討論串；看不用登入，發文要登入'],
    cardlib:  ['卡片技能庫', '逐張卡的技能敘述與各等級數值（官方 master 資料）'],
    art:      ['卡面下載', '超高清原圖直連（特訓前後與去背立繪，官方素材庫）'],
    wlsup:    ['WL 後排加成', 'World Link 支援隊伍加成試算與最佳組合；終章另有主隊與總加成試算'],
    skillmult:['理論技能倍率表', '各團各色「同團同色」最佳五人隊的推隊倍率，台服當前與日服最新進度並列；另有同團不限色、同色不限團'],
    wl3:      ['WL3 專區', 'World Link 3 一頁看完：台服開跑倒數與每一章的時程、規則變化與滿配加成、日服每一章的最終榜線、26 張 WL3 限定卡與相關卡池，以及 WL 工具的入口'],
    wl3pow:   ['WL3 計算器', 'WL3 全部期數：綜合力怎麼碰到 33.6 萬上限（區域道具、MySekai 大門、玩偶），加上每一章的後排支援隊加成與終章主隊加成'],
    dolls:    ['月卡玩偶', '豆森娃月列表與輪替'],
    bdayparty:['豆森生日派對', '慶典之花的流程與時程、露水與加成卡計算、累計獎勵（LIVE BONUS 飲料、練習譜 EXP）與生日家具'],
    bonuscards:['加成卡參考', '各期活動的加成屬性、角色與加成卡'],
    lookup:   ['玩家查詢', '用 ID 查任一玩家的公開資料與編組'],
    distrib:  ['活動分布', '卡池與活動的時間分布甘特圖，以及 26 位角色距上次限定、Fes 新卡的天數'],
    cards:    ['卡片圖鑑', '台服全部卡片：依團體、角色、屬性、稀有度、來源篩選，看滿等數值、技能與釋出日'],
    chars:    ['角色圖鑑', '26 位角色的檔案：聲優、生日、身高、學校、喜好與相關卡片'],
    fixtures: ['家具圖鑑', 'MySekai 家具：分類、標籤、尺寸、顏色與製作素材'],
    costumes: ['服裝圖鑑', '台服全部 3D 服裝：部位、配色、可穿角色、來源、設計者與相關卡片'],
    karaoke:  ['練歌房', '跟唱 KTV 用（去人聲、歌詞逐句），不是譜面練習：完整版音樂與 MV、遊戲版所有演唱版本，一鍵去人聲變伴奏，附中文翻譯與羅馬拼音'],   // 音遊玩家看到「練歌」會以為是練譜，副標先講清楚
    cos3d:    ['3D 試衣間', '選角色試穿遊戲裡的 3D 服裝、髮型與頭飾：換配色、轉角度、放大看細節、存成圖片'],
    exchanges:['兌換所', '台服每個兌換所的全部兌換項目：換得到什麼、要多少素材、上限與期間'],
    mstalk:   ['豆森對話', 'MySekai 角色對話清單：勾選看過的對話，一眼看出還缺哪些家具'],
    materials:['素材圖鑑', '養成素材與 MySekai 素材一覽'],
    comics:   ['一格漫畫', '遊戲內小提示的一格漫畫（台服翻譯版）'],
    ost:      ['原聲帶', '遊戲內 BGM：區域、劇情、Live 與卡池音樂，站內直接播放'],
    lives:    ['虛擬 Live', '歷代虛擬 Live 的期間、場次、歌單與出演角色'],
    news:     ['遊戲公告', '台服遊戲內公告一覽，可依類型篩選與搜尋'],
    story:    ['劇情閱讀器', '活動、主線、卡片、區域對話、個人與特別劇情：台服翻譯文本，可播語音'],
    guesswho: ['猜角色', '看一小塊卡面猜是誰：十題一局，限時模式下猜得越快分數越高'],
    guessjacket:['猜封面', '看一小塊曲繪猜歌名：十題一局，可調選項數與難度'],
    guessmusic:['聽歌猜曲', '聽一小段歌曲猜歌名：1、3、5、8 秒逐段加長，可打字作答'],
    stickers: ['貼圖製作器', '官方貼圖或自己的圖加上文字，匯出 PNG 或直接複製'],
    sharezone:['分享專區','42 張資料圖表：組隊、歌曲、活動、抽卡、課金、養成與教學。可切台服／日服、淺色／深色，下載 PNG'],
    wallpaper:['桌布專區', '選一張卡面（台服或日服卡），套上縱書、水彩、霓虹、漫畫、月曆等十二種設計，自己調文字、配色與畫面，下載電腦與手機桌布（最高 4K）'],
    songcard: ['樂曲追加圖產生器', '官方風格的「樂曲追加決定」圖：選曲自動帶入曲圖、創作者、MV、APPEND 與演唱陣容，附片假名轉換器'],
    chart:    ['譜面預覽產生器', '整首譜面攤成一張直欄式的圖：官方譜面檔直接畫，附每小節 combo、BPM 與技能點'],
    chartsim: ['全模擬譜面預覽', '官方譜面即時落下播放、跟歌曲同步：自動演奏與打擊特效、A-B 循環與變速練譜，外觀幾乎都能自訂，可截圖、錄影'],
    hubEvent: ['活動', '跑榜的人最常待的地方：活動總覽、排名與榜線、時程與卡池、World Link、車隊'],
    hubDb:    ['圖鑑', '查資料、看收藏：卡片、角色與服裝、歌曲、劇情與漫畫、豆森、素材與兌換'],
    hubTool:  ['工具', '算、規劃、做東西：計算中心、抽卡與存石、製作、小遊戲'],
    hubMe:    ['我的', '跟你有關的一切：帳號分析與收集率、帳號與設定、說明與社群'],
    hubCom:   ['我的', '跟你有關的一切：帳號分析與收集率、帳號與設定、說明與社群']
  };
  /* 五個空間（設計系統 2.0〈資訊架構與導覽〉）：側欄群組＝手機 Dock＝樞紐頁，四處同名——今天、活動、圖鑑、工具、我的。
     「今天」的樞紐就是首頁；其他四個空間各有一頁樞紐（hubEvent／hubDb／hubTool／hubMe），列出這個空間的全部家族。 */
  HUBS = {
    hubEvent: ['event', 'rank', 'calendar', 'wl3', 'car'],
    hubDb:    ['cards', 'chars', 'songs', 'story', 'fixtures', 'materials'],
    hubTool:  ['calc', 'gachasim', 'b30', 'guesswho'],
    hubMe:    ['profile', 'account', 'tut']
  };
  /* 功能家族：每個空間 2–6 個家族 [入口頁 id, 側欄名稱, 顏色, 子頁 id…]。點入口去入口頁，家族內其他頁面在頁首以分頁籤切換；
     深連結、⌘K 搜尋與樞紐頁照舊認得每一個頁面 id。入口 id 盡量沿用舊的，使用者自訂的側欄順序與隱藏不會失效。 */
  NAV_SECTIONS = [
    ['今天', [['home', '首頁', '#4ad1e8', []], ['favs', '收藏與待辦', '#ffd94d', ['notices']]]],
    ['活動', [['event', '活動總覽', '#ff9db4', ['evinfo', 'recap', 'jpnow']], ['rank', '排名與榜線', '#ffc46b', ['borderdb', 'analysis', 'accuracy', 'lookup']],
              ['calendar', '時程與卡池', '#3ee0a8', ['gacha', 'sched', 'twpend', 'distrib', 'news', 'lives']], ['wl3', 'World Link', '#3f8cff', ['wl3pow', 'wlsup']], ['car', '車隊', '#9aa9ff', ['bot']]]],
    ['圖鑑', [['cards', '卡片', '#7fb4f7', ['cardlib', 'art', 'bonuscards', 'skillmult']], ['chars', '角色與服裝', '#ff9db4', ['costumes', 'cos3d', 'collect']],
              ['songs', '歌曲', '#c39df2', ['ost', 'karaoke']], ['story', '劇情與漫畫', '#9aa9ff', ['comics']], ['fixtures', '豆森 MySekai', '#b8e561', ['mstalk', 'bdayparty', 'dolls']], ['materials', '素材與兌換', '#ffc46b', ['exchanges']]]],
    ['工具', [['calc', '計算中心', '#7fb4f7', ['deckpro', 'teampower']], ['gachasim', '抽卡與存石', '#c39df2', ['plan', 'shop']],
              ['b30', '製作', '#5ec9f2', ['sharezone', 'mystudio', 'namecard', 'stickers', 'wallpaper', 'songcard', 'chart', 'chartsim']], ['guesswho', '小遊戲', '#ffd94d', ['guessjacket', 'guessmusic']]]],
    ['我的', [['profile', '我的帳號分析', '#f0a8d0', ['rate', 'haruki']], ['account', '帳號與設定', '#8be0d0', ['settings', 'botadm', 'admin']],
              ['tut', '說明與社群', '#b8e561', ['assistant', 'qa', 'whatsnew', 'updates', 'res', 'credits', 'status', 'android', 'mac', 'windows']]]],
  ];
  /* 特別專案：獨立設計的作品頁（不在 PAGES 表裡，go() 看到 x_ 前綴就直接換頁）。2.0 放進所屬家族的樞紐卡片，
     當成那個家族的「延伸」；EXTRA_FAM 是 [專案 id → 所屬家族入口]。手機「更多」選單底部照舊列一次。 */
  EXTRA_FAM = { x_starmap: 'songs', x_soundprint: 'songs', x_theater: 'rank', x_echoes: 'guesswho', x_live2d: 'chars', x_assets: 'chars', x_intro: 'guesswho', x_standby: 'b30' };
  EXTRA_DESC = { x_starmap: '全曲庫化成一片星空：依 BPM、難度定數、年代與曲長探索', x_soundprint: '每首歌的音訊頻譜繞成一圈：調性、速度與聲音的指紋',
    x_theater: '活動前百名的逐場紀錄，演成一齣衝榜劇', x_echoes: '在六個 SEKAI 之間漂流的抽象網頁冒險', x_live2d: '角色各套服裝的 Live2D 模型，可縮放、存 PNG',
    x_assets: '台服、日服遊戲素材的完整目錄，可預覽與下載', x_intro: '網站開場動畫的完整版', x_standby: '全螢幕時鐘配上隨機的限定卡面，還有活動倒數與正在播放的歌' };
  EXTRA_LINKS = [['x_intro', '開場動畫專場', '#ff9db4'], ['x_starmap', 'SEKAI 星圖', '#d4b673'], ['x_theater', '衝榜劇場', '#ecdcaa'], ['x_soundprint', 'SEKAI 聲紋', '#c8ab6e'], ['x_echoes', '迴響之境', '#8fa3ff'], ['x_live2d', 'Live2D 檢視器', '#ff9db4'], ['x_assets', '素材瀏覽器', '#7fb4f7'], ['x_standby', '待機畫面', '#4ad1e8']];
  /* 2.0 網址（〈資訊架構與導覽〉第 5 節）：/<空間>/<家族>/<頁>；家族入口頁是 /<空間>/<家族>，空間首頁是 /<空間>，首頁是 /。
     舊網址（?page=、/songs）照樣認得，載入後換成新網址；vercel.json 另有 308 導向與分享預覽（tools/build-routes.py 從這幾張表產生）。 */
  SPACE_SLUG = ['today', 'event', 'db', 'tool', 'me'];   // 跟 NAV_SECTIONS 的順序對齊
  SPACE_HUB = { event: 'hubEvent', db: 'hubDb', tool: 'hubTool', me: 'hubMe' };
  FAM_SLUG = { home: 'home', favs: 'favs', event: 'event', rank: 'rank', calendar: 'schedule', wl3: 'wl', car: 'car', cards: 'cards', chars: 'chars', songs: 'songs',
    story: 'story', fixtures: 'mysekai', materials: 'items', calc: 'calc', gachasim: 'gacha', b30: 'make', guesswho: 'play', profile: 'profile', account: 'account', tut: 'help' };
  pathOf(p) {
    if (!p || p === 'home') return '/';
    for (const sp in this.SPACE_HUB) if (this.SPACE_HUB[sp] === p) return '/' + sp;
    const fid = this.famOf(p); if (!fid) return '/' + p;
    const gi = this.NAV_SECTIONS.findIndex(([, fams]) => fams.some(f => f[0] === fid));
    const base = '/' + this.SPACE_SLUG[gi] + '/' + (this.FAM_SLUG[fid] || fid);
    return p === fid ? base : base + '/' + p;
  }
  /* 側欄、底部導覽的 <a href>：Ctrl／中鍵開新分頁、右鍵複製連結、爬蟲也找得到各頁；一般點擊由 onGo／onDock 攔下來走站內換頁 */
  _navHref(p) {
    if (this.EXTERNAL[p]) return '/' + this.EXTERNAL[p];
    if (/^x_|^more$/.test(p)) return '#';
    const jp = this.SRV === 'jp';
    return this._pathMode() ? this.pathOf(p) + (jp ? '?srv=jp' : '') : location.pathname + '?page=' + p + (jp ? '&srv=jp' : '');
  }
  /* 一般左鍵點 <a>：攔下來走站內換頁；按著 Ctrl／⌘／Shift／Alt 或不是左鍵就交給瀏覽器（開新分頁、新視窗） */
  _navClick(e) {
    const a = e.currentTarget;
    if (!a || a.tagName !== 'A') return true;
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || (e.button || 0) !== 0) return false;
    if (e.preventDefault) e.preventDefault();
    return true;
  }
  /* 是不是站上的頁：用 PAGES[p] 判斷的話 /constructor、?page=__proto__ 這種網址會撈到物件原型上的東西，被當成有這一頁而開出空白頁 */
  _isPage(p) { return typeof p === 'string' && Object.prototype.hasOwnProperty.call(this.PAGES, p); }
  pageOfPath(path) {
    const seg = String(path || '').split('/').filter(Boolean); if (!seg.length) return null;
    const gi = this.SPACE_SLUG.indexOf(seg[0]);
    if (gi < 0) return seg.length === 1 && this._isPage(seg[0]) ? seg[0] : null;   // 舊的 /songs 形式
    if (seg.length === 1) return gi === 0 ? 'home' : this.SPACE_HUB[seg[0]];
    const fam = this.NAV_SECTIONS[gi][1].find(f => (this.FAM_SLUG[f[0]] || f[0]) === seg[1]); if (!fam) return null;
    return seg[2] && this.PAGES[seg[2]] && this.famOf(seg[2]) === fam[0] ? seg[2] : fam[0];
  }
  _famIndex() { if (!this._famIdx) { const m = {}; this.NAV_SECTIONS.forEach(([, fams]) => fams.forEach(f => { m[f[0]] = f; f[3].forEach(id => { m[id] = f; }); })); this._famIdx = m; } return this._famIdx; }
  famOf(p) { const f = this._famIndex()[p]; return f ? f[0] : null; }       // 頁面所屬入口（入口頁本身也回自己）
  famLabel(p) { const f = this._famIndex()[p]; return f ? f[1] : ''; }
  /* 家族內的分頁籤：入口頁＋子頁。帳號家族的通知、助手要登入後才列，後台要管理員 */
  /* 分頁籤橫滑（手機）：選到的那一顆捲到中間，不然像「收集室」這種排在後面的分頁進來時根本看不到。換頁後與第一次載入時各叫一次 */
  _subtabScroll() {
    const run = () => { try { const tb = document.querySelector('.subtabs'), on = tb && tb.querySelector('.subtab[aria-current="page"],.subtab[aria-selected="true"]');
      if (tb && on && tb.scrollWidth > tb.clientWidth + 2) { const a = tb.getBoundingClientRect(), b = on.getBoundingClientRect(); tb.scrollLeft += (b.left - a.left) - (tb.clientWidth - b.width) / 2; }
      if (tb && !tb._more) {   // 右邊還有幾顆整個看不到：標成 +N（CSS 畫在右緣），點那裡往右捲；只靠淡出時第 4 顆常常完全被藏住
        const upd = () => { const r = tb.getBoundingClientRect().right - 40, n = [...tb.querySelectorAll('.subtab')].filter(x => x.getBoundingClientRect().left > r).length;
          if (n) tb.setAttribute('data-more', '+' + n); else tb.removeAttribute('data-more'); };
        tb._more = upd; tb.addEventListener('scroll', () => requestAnimationFrame(upd), { passive: true });
        tb.addEventListener('click', e => { if (e.target === tb && tb.hasAttribute('data-more') && e.clientX > tb.getBoundingClientRect().right - 48) tb.scrollBy({ left: tb.clientWidth * .7, behavior: 'smooth' }); });
      }
      if (tb) tb._more(); } catch (e) {} };
    requestAnimationFrame(run); setTimeout(run, 400);
  }
  famTabs(p) {
    const f = this._famIndex()[p]; if (!f) return [];
    const me = this.state.me;
    // 站內助手、通知沒登入也列出來（進去會看到登入提示，不然沒登入的人根本不知道有這些功能）；後台只給管理員，或正在後台頁時（才有選到的分頁）
    // 機器人管理給登入的人（能管哪些伺服器由後端判斷）；沒登入不列，免得帳號家族多一顆點進去只有「請先登入」的分頁
    return [f[0]].concat(f[3]).filter(id => this.PAGES[id] && !(id === 'admin' && !(me && me.is_admin) && id !== p) && !(id === 'botadm' && !me && id !== p));
  }
  hubOf(p) { const f = this.famOf(p) || p; for (const k in this.HUBS) if (this.HUBS[k].includes(f)) return k; return null; }
  Q_CHAR = { ichika: 1, ick: 1, saki: 2, honami: 3, hnm: 3, shiho: 4, shh: 4, minori: 5, mnr: 5, haruka: 6, hrk: 6, airi: 7, shizuku: 8, szk: 8, kohane: 9, khn: 9, an: 10, akito: 11, akt: 11, toya: 12, touya: 12, tsukasa: 13, tks: 13, emu: 14, nene: 15, rui: 16, kanade: 17, knd: 17, mafuyu: 18, mfy: 18, ena: 19, mizuki: 20, mzk: 20, miku: 21, rin: 22, len: 23, luka: 24, meiko: 25, kaito: 26 };
  /* 圈內用語 → 站上功能 → 對應工具（五百多條，給站內助手與說明小幫手查）：放在 data/aliases.js，
     那兩個模組載入時才一起載（loadAliases），不再算進每個訪客開站要下載的主程式。 */
  get ALIASES() { return this._aliases || []; }
  loadAliases() {
    if (!this._aliasP) this._aliasP = import(scData('aliases.js')).then(m => { this._aliases = m.ALIASES || []; return this._aliases; }).catch(e => { this.teleErr('data aliases.js：' + ((e && e.message) || ''), 'dat'); this._aliasP = null; return []; });
    return this._aliasP;
  }

  BOT_SHEET_DATE = '2026.10.16';
  /* 功能一覽（功能介紹頁的卡片，站內助手也會搜）：放在 data/changelog.js，進那一頁才載（跟 data/syslog.js 一樣），不佔首屏 */
  CHANGELOG = [];
  loadChangelog() {
    if (this._clP) return this._clP;
    this._clP = import(scData('changelog.js')).then(m => { this.CHANGELOG = m.CHANGELOG || []; this.setState({ sysV: (this.state.sysV || 0) + 1 }); })
      .catch(e => { this.teleErr('data changelog.js：' + ((e && e.message) || ''), 'dat'); this._clP = null; });
    return this._clP;
  }
  /* 系統更新記錄（更新紀錄頁、首頁新消息膠囊、站內助手）：全文約 100 KB，放在 data/syslog.js，
     開站後瀏覽器閒下來（或進更新紀錄頁、開助手）才載。新增一則請寫在 data/syslog.js 最上面。 */
  get SYSLOG() { return this._syslog || []; }
  /* 讓功能被看見（NextStep、NEW、FeatureSpotlight、角色與釘選）：js/discover.js，開站後閒下來才載 */
  DISC0 = { nextSteps: [], hasNext: false, navPins: [], hasPins: false, spotOn: false, spot: { id: '', name: '', say: '' }, rolesOn: false, roleBtns: [] };
  loadTpl(src) {
    const P = this._tplP || (this._tplP = {});
    if (P[src]) return P[src];
    const reg = window.__dcTpl || (window.__dcTpl = {});
    P[src] = this.fetchT(src, {}, 20000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })   // 加逾時：連線卡住不回時以前會一直停在「載入中…」，也輪不到下面的重試
      .then(t => { reg[src] = t; }, e => {
        /* 沒抓到（多半是離線）：先放一句說明，30 秒後允許下一次 render 再試 */
        reg[src] = this.tplErr(e);
        setTimeout(() => { delete P[src]; delete reg[src]; }, 30000);
      })
      .then(() => this.setState({ tplV: (this.state.tplV || 0) + 1 }));
    return P[src];
  }
  TPL_ERR = '<div class="empty">這一頁的內容沒有載到，可能是網路斷了；連上網路後重新整理一次。<div style="margin-top:12px"><button type="button" class="set-btn" data-em-reload="1">重新整理</button></div></div>';   // 按鈕由 js/errmsg.js 接
  /* 本站的模板回 401／403：主機的安全驗證擋下背景抓檔（短時間內連線太多）。驗證只在整頁載入時做得了，所以說清楚並請使用者重新整理，不要寫成網路斷了 */
  tplErr(e) { return /HTTP 40[13]/.test(String(e && e.message)) ? this.TPL_ERR.replace(/>[^<]+</, () => '>' + this.TPL_403 + '<') : this.TPL_ERR; }
  TPL_403 = '這一頁被網站的安全驗證擋下了（短時間內連線太頻繁時會這樣，不是你的裝置壞了）；重新整理一次讓瀏覽器通過驗證，還是不行請隔幾分鐘再開。';
  tplGate(o, src) {
    const v = o[src];
    if (v == null || typeof src !== 'string') return v;
    const pm = this.pmOfTpl(src);
    if (!pm.length || pm.every(k => (this._pmOk || {})[k])) return v;
    return pm.some(k => ((this._pmBad || {})[k] || 0) > Date.now() - 30000) ? this.TPL_ERR : undefined;   // 模組沒載到：同模板沒抓到的說明，30 秒後允許下一次 render 再試
  }
  /* ===== 頁面模組（js/pg-*.js）：只有某一頁（或一個家族）用得到的畫面整理、處理函式與常數，進頁才載 =====
     做法同 js/recap.js／js/whatsnew.js：模組匯出一個回傳成員物件的函式，載入後 Object.assign 到實例上（方法裡的 this 就是 App）；
     renderVals 只留一行 ...(this.xxVals ? this.xxVals(s, …) : {})。模組還沒到之前，模板登記表讀不到那一頁的模板（tplGate），
     所以那一頁只有「載入中…」。開始換頁（go）就先載；滑鼠移到、手指碰到側欄／分頁籤／卡片的入口（data-p）時也先載。
     PM：模組 → [網址（stamp-assets 會換戳記）, 匯出的函式名, [模板（templates/<名>.html）…], [用到它的頁…]]。 */
  PM = {
    db: ['./js/pg-db.min.js?v=47fb184781', 'pgDbMembers', ['db-page'], ['cards', 'chars', 'costumes', 'exchanges', 'fixtures', 'mstalk', 'materials', 'comics', 'ost', 'lives', 'news', 'story']],   // 同 DB_PAGES
    bot: ['./js/pg-bot.min.js?v=ab76de0b8b', 'pgBotMembers', ['bot'], ['bot']],
    wlsup: ['./js/pg-wlsup.min.js?v=73d2a9a8b9', 'pgWlsupMembers', ['wlsup'], ['wlsup']],
    analysis: ['./js/pg-analysis.min.js?v=4ec27f855e', 'pgAnalysisMembers', ['analysis'], ['analysis']],
    borderdb: ['./js/pg-borderdb.min.js?v=6905006c4e', 'pgBorderdbMembers', ['border-db'], ['borderdb']],
    admin: ['./js/pg-admin.min.js?v=47fad961dd', 'pgAdminMembers', ['admin-page', 'assistant'], ['admin', 'assistant']],
    botadm: ['./js/pg-botadm.min.js?v=dc3bcb96ca', 'pgBotadmMembers', ['botadm'], ['botadm']],   // 機器人管理（伺服器清單、設定、管理動作、紀錄；權限由 /api/botadmin/* 決定）
    calc: ['./js/pg-calc.min.js?v=743b87812b', 'pgCalcMembers', ['calc'], ['calc']],
    gachasim: ['./js/pg-gachasim.min.js?v=783191a6f1', 'pgGachasimMembers', ['gacha-sim'], ['gachasim']],
    quiz: ['./js/pg-quiz.min.js?v=90fa981040', 'pgQuizMembers', ['quiz'], ['guesswho', 'guessjacket', 'guessmusic']],
    teampower: ['./js/pg-teampower.min.js?v=e66a743109', 'pgTeampowerMembers', ['teampower'], ['teampower']],
    sharezone: ['./js/pg-sharezone.min.js?v=c6bc52d83f', 'pgSharezoneMembers', ['sharezone'], ['sharezone']],   // 分享專區：圖表清單與下載；計算與畫法在 js/sharecharts.js
    wallpaper: ['./js/pg-wallpaper.min.js?v=d7a701357a', 'pgWallpaperMembers', ['wallpaper'], ['wallpaper']],
    songs: ['./js/pg-songs.min.js?v=771ae90b38', 'pgSongsMembers', ['song-more'], ['songs']],   // 歌曲清單的常用篩選、練習清單、英文介面的英文曲名；歌曲詳情的同作曲家／同團（模板 song-more 等它，歌曲清單不擋）
    twpend: ['./js/pg-twpend.min.js?v=7062b16a44', 'pgTwpendMembers', ['twpend'], ['twpend']],
    story: ['./js/pg-story.min.js?v=eaac22c3a4', 'pgStoryMembers', [], ['story']],   // 劇情閱讀器的時間線、生日一覽、區域對話預覽、分享網址（模板跟圖鑑共用 db-page，不擋模板）
    story2: ['./js/pg-story2.min.js?v=e9646397b7', 'pgStory2Members', [], ['story']],   // 劇情閱讀器：全站台詞搜尋、閱讀設定、書籤與閱讀進度、劇中時序、歌名連結
    chartsim: ['./js/pg-chartsim.min.js?v=1257f4b6c4', 'pgChartsimMembers', ['chartsim'], ['chartsim']],
    profile: ['./js/pg-profile.min.js?v=7bf05cbe43', 'pgProfileMembers', ['profile'], ['profile']],   // 帳號分析（以前是 iframe 內嵌的 profile.html）：查詢、各分頁、比較、個人檔案卡（js/pcard.js 切到那一頁才載）   // 全模擬譜面預覽：掛載與站上資料的交接；引擎 js/chartsim.js 進頁後再載
    evx: ['./js/pg-evx.min.js?v=043c4f9d07', 'pgEvxMembers', [], ['evinfo', 'chars']],   // 活動資料頁的「全部活動」格子、角色詳情的登場活動時間軸（不擋模板）
    ratecalc: ['./js/pg-ratecalc.min.js?v=e9392b74e2', 'pgRatecalcMembers', [], ['b30']],   // B30 頁的「單曲評分計算」分頁（定數＋準確率修正值；不擋 B30 模板）
  };
  get PM_TPL() { if (!this._pmT) { const T = this._pmT = {}; for (const k in this.PM) for (const t of this.PM[k][2]) (T[t] = T[t] || []).push(k); } return this._pmT; }
  pmOf(p) { return Object.keys(this.PM).filter(k => this.PM[k][3].includes(p)); }
  pmOfTpl(src) { return this.PM_TPL[(/templates\/([\w.-]+)\.html/.exec(src) || [])[1]] || []; }
  loadPm(k) {
    const P = this._pmP || (this._pmP = {}), M = this.PM[k];
    if (!M) return Promise.resolve(false);
    return P[k] || (P[k] = import(M[0]).then(m => {
      Object.assign(this, m[M[1]].call(this)); (this._pmOk || (this._pmOk = {}))[k] = true; this.setState({ pmV: (this.state.pmV || 0) + 1 }); return true;
    }, e => {
      delete P[k]; (this._pmBad || (this._pmBad = {}))[k] = Date.now();
      this.teleErr('module ' + M[0].replace(/^\.\/|\?.*$/g, '') + '：' + ((e && e.message) || ''), 'dat');
      this.setState({ pmV: (this.state.pmV || 0) + 1 }); return false;
    }));
  }
  loadDisc() {
    if (this._discP) return this._discP;
    this._discP = import('./js/discover.js?v=6194ff8b02').then(m => { Object.assign(this, m.discMembers.call(this)); this.setState({ discV: (this.state.discV || 0) + 1 }); })
      .catch(() => { this._discP = null; });
    return this._discP;
  }
  loadSyslog() {
    if (this._syslogP) return this._syslogP;
    this._syslogP = import(scData('syslog.js')).then(m => { this._syslog = m.SYSLOG || []; this.setState({ sysV: (this.state.sysV || 0) + 1 }); return this._syslog; })
      .catch(e => { this.teleErr('data syslog.js：' + ((e && e.message) || ''), 'dat'); this._syslogP = null; return []; });
    return this._syslogP;
  }
  EM = { 0:1, 1:5, 2:10, 3:15, 4:20, 5:25, 6:27, 7:29, 8:31, 9:33, 10:35 };
  // 每局額外耗時(秒):協力/排位要配對＋等待全員＋結算,遠比個人長
  ASSET = 'https://storage.sekai.best/sekai-jp-assets';
  // 52 種常駐素材（皆已實測有圖）：js/nameic.js 在素材名稱旁放圖用（站徽改成固定的 icons/icon.svg）
  MATS = [{"id":1,"n":"可愛碎片"},{"id":2,"n":"帥氣碎片"},{"id":3,"n":"純真碎片"},{"id":4,"n":"快樂碎片"},{"id":5,"n":"神秘碎片"},{"id":6,"n":"可愛寶石"},{"id":7,"n":"帥氣寶石"},{"id":8,"n":"純真寶石"},{"id":9,"n":"快樂寶石"},{"id":10,"n":"神秘寶石"},{"id":11,"n":"魔法布"},{"id":12,"n":"魔法線"},{"id":13,"n":"音樂卡"},{"id":14,"n":"奇蹟寶石"},{"id":15,"n":"心願碎片"},{"id":16,"n":"心願純結晶"},{"id":17,"n":"不可思議的種子"},{"id":57,"n":"祈願水滴"},{"id":89,"n":"白色花瓣"},{"id":90,"n":"藍色花瓣"},{"id":91,"n":"綠色花瓣"},{"id":92,"n":"紅色花瓣"},{"id":93,"n":"橘色花瓣"},{"id":94,"n":"紫色花瓣"},{"id":95,"n":"白色幸運之花"},{"id":96,"n":"藍色幸運之花"},{"id":97,"n":"綠色幸運之花"},{"id":98,"n":"紅色幸運之花"},{"id":99,"n":"橘色幸運之花"},{"id":100,"n":"紫色幸運之花"},{"id":127,"n":"Leo/need的心願碎片"},{"id":128,"n":"MORE MORE JUMP！的心願碎片"},{"id":129,"n":"Vivid BAD SQUAD的心願碎片"},{"id":130,"n":"Wonderlands×Showtime的心願碎片"},{"id":131,"n":"25點，Nightcord見。的心願碎片"},{"id":132,"n":"虛擬歌手的心願碎片"},{"id":159,"n":"Leo/need的心願純結晶"},{"id":160,"n":"MORE MORE JUMP！的心願純結晶"},{"id":161,"n":"Vivid BAD SQUAD的心願純結晶"},{"id":162,"n":"Wonderlands×Showtime的心願純結晶"},{"id":163,"n":"25點，Nightcord見。的心願純結晶"},{"id":164,"n":"虛擬歌手的心願純結晶"},{"id":166,"n":"百變幸運之花"},{"id":168,"n":"七彩記憶"},{"id":170,"n":"世界碎片"},{"id":173,"n":"電子雞碎片"},{"id":200,"n":"紅色旋律水滴"},{"id":201,"n":"藍色旋律水滴"},{"id":202,"n":"紫色旋律水滴"},{"id":203,"n":"彩虹旋律水滴"},{"id":204,"n":"彩虹旋律"},{"id":211,"n":"金牌"}];

  // 官方角色代表色（gameCharacterUnits.json colorCode）
  CHARA_COLOR = { 1:'#33aaee',2:'#ffdd44',3:'#ee6666',4:'#bbdd22',5:'#ffccaa',6:'#99ccff',7:'#ffaacc',8:'#99eedd',9:'#ff6699',10:'#00bbdd',11:'#ff7722',12:'#0077dd',13:'#ffbb00',14:'#ff66bb',15:'#33dd99',16:'#bb88ee',17:'#bb6688',18:'#8888cc',19:'#ccaa88',20:'#ddaacc',21:'#33ccbb',22:'#ffcc11',23:'#ffee11',24:'#ffbbcc',25:'#dd4444',26:'#3366cc' };
  charaSd(id) { return this.ASSET + '/character/character_sd_l/chr_sp_' + id + '.webp'; }   // SD 頭像，每張約 8KB
  // 繁中名 → characterId（取自 gameCharacters.json givenName；「初音」為常見別名 → 未來）
  CHARA_ID = { '一歌':1,'咲希':2,'穗波':3,'志步':4,'實乃理':5,'遙':6,'愛莉':7,'雫':8,'心羽':9,'杏':10,'彰人':11,'冬彌':12,'司':13,'笑夢':14,'寧寧':15,'類':16,'奏':17,'真冬':18,'繪名':19,'瑞希':20,'未來':21,'初音':21,'鈴':22,'連':23,'流歌':24,'MEIKO':25,'KAITO':26 };
  // 把「遙, 杏, 彰人」這種字串轉成 Q 版頭像清單
  /* 卡池卡片（首頁「當前主要卡池」、活動總覽「當期卡池」共用）：類型、名稱、角色頭像＋名字、期間、剩幾天（還沒開始的寫幾天後開始） */
  gpCard(g, evId) {
    const tn = this.tone(g.t), a = this.pd(g.s), b = this.pd(g.e), now = Date.now(), chSd = this.chSdList(g.ch);
    const soon = a && a.getTime() > now ? Math.ceil((a.getTime() - now) / 864e5) : 0, left = b ? Math.ceil((b.getTime() + 86399000 - now) / 864e5) : 0;
    const perm = !!(b && b.getFullYear() >= 2090);   // 常駐池（新手池、必中券池）結束日寫 2099/12/31：不要顯示「剩 26684 天」
    return { id: g.id, n: this.gn(g.n), t: tn.label, bg: tn.bg, fg: tn.fg, ch: (g.ch || '').replace(/, /g, '、'), chSd, hasSd: chSd.length > 0, patchJson: JSON.stringify({ gachaGid: g.id }),
      range: perm ? (a ? this.ymd(a) + ' 起・常駐' : '常駐') : a && b ? this.dr(a, b) : (a ? this.ymd(a) : '') + '～' + (b ? this.ymd(b) : ''), note: g.note || '', main: evId && String(g.eid) === evId ? '本期活動池' : '',
      left: soon ? soon + ' 天後開始' : !b ? '' : perm ? '常駐' : left < 1 ? '已結束' : left <= 1 ? '最後一天' : '剩 ' + left + ' 天',
      leftFg: perm ? 'var(--text-3)' : !soon && b && left <= 1 ? 'var(--bad)' : soon ? 'var(--text-3)' : 'var(--accent-deep)' };
  }
  chSdList(chStr) {
    const out = [], seen = {};
    String(chStr || '').split(/[,，、\/\s]+/).forEach(nm => {
      const n = nm.trim(); if (!n) return;
      const id = this.CHARA_ID[n]; if (!id || seen[id]) return;
      seen[id] = 1;
      out.push({ id, n: this.chS(id) || n, img: this.charaSd(id), color: this.CHARA_COLOR[id] || 'var(--border)' });   // 顯示照日服人名設定
    });
    return out;
  }
  /* 每場間隔（秒）：歌長以外的時間（載入、結算、選歌／配對）。以前活動 P 精算與活動試算用依模式的固定值（單人 15、協力 45），
     效率排行與摸魚表另用可改的 50 秒，三個分頁同一首歌的時數對不起來；現在全部讀共用設定的同一個值。ohOf 留著給 js/ai.js 用 */
  ivOf() { const v = +this.state.interval; return isFinite(v) && v >= 0 ? Math.min(600, v) : 50; }
  ohOf() { return this.ivOf(); }
  DIFFS = [['E','EASY','#54ba54'],['N','NORMAL','#42abd4'],['H','HARD','#eba041'],['X','EXPERT','#c94a5c'],['M','MASTER','#8a55c8'],['A','APPEND','#f0619e']];
  DIFF_NAME = {E:'EASY',N:'NORMAL',H:'HARD',X:'EXPERT',M:'MASTER',A:'APPEND'};
  DIFF_COLOR = {E:'#54ba54',N:'#42abd4',H:'#eba041',X:'#e0576a',M:'#8a50d6',A:'#f0619e'};
  PRESETS = {
    t100:  { n:'衝 T100',  power:320000, bonus:380, energy:10, skill:2.88, s6:2.88, mode:'multi', song:74, diff:'M', goal:3000000, scoreMode:'calc' },
    casual:{ n:'輕鬆玩',   power:150000, bonus:120, energy:1,  skill:2,   s6:2,   mode:'solo',  song:1,  diff:'X', goal:300000,  scoreMode:'calc' }
  };

  state = {
    parkShow: (() => { try { return localStorage.getItem('sekai-park-hide') !== '1'; } catch (e) { return true; } })(),   // 首頁普羅公園宣傳卡：按叉關掉後記住
    page: 'home', mobile: (() => { try { return window.matchMedia('(max-width: 900px)').matches; } catch (e) { return false; } })(),   // 一開始就照螢幕寬決定（以前先當桌機、didMount 才改，第一次 render 會用桌機版面）
    sheet: false, detail: null, deckPid: null, gachaGid: null, songId: null, songBpm: null, playAbn: '', playerOn: false, playerCur: '', playerJkt: '', playerMin: false, plOpen: false, plRepeat: 'all', plShuffle: false, plFull: true, plPos: 0, plDur: 0, plQ: 0, plToast: '', cmdk: false, cmdq: '', cmdi: 0, tick: 0,
    gachas: [], gachaErr: '', dolls: [],
    ntcHide: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-notice-hide') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(), ntcUnread: false,   // 通知頁：在這台裝置隱藏的通知 id（後端沒有刪除 API）、只看未讀
    betaOpen: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-beta-open') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(),   // 展開 Beta 說明的頁面：預設收成一行「Beta 測試中・詳情」，按了才展開（以前每次進頁都佔好幾行）
    dollF: 'all', dvUnit: 'all',   // 月卡玩偶篩選、活動分布的團體篩選（原生頁，取代 iframe）
    dvMode: 'gacha', dvKind: 'lim', dvWl: 0, dvChErr: '', dvRange: 'all', dvTip: null,   // dvKind／dvWl：「角色」檢視的 限定新卡／Fes、含 WL。
    // 預設「全部」：資料本來就只有一年多，選 24 個月也只畫得出那麼多   // 甘特圖：卡池／活動、時間範圍、滑過的說明
    evInfo: null, evInfoErr: '', eiId: 0, eiQ: '',   // 活動資料（data/event-info.js）與活動資料頁選的那期
    sched: null, schedErr: '', schedTab: '', schedCat: 'all', schedMore: 0, schedMiss: false,   // 排程預測（data/schedule-forecast.js）
    luId: '', luLoad: false, luErr: '', luData: null,   // 玩家查詢（原生頁）
    rs: '',   // 進階計算（跑榜工作室）分享連結帶來的設定：base64url JSON，原封不動轉給內嵌的 index.html?embed=calc
    luTr: null, luTrLoad: false, luTrErr: '', luTrId: '',
    pfId: '', pfVs: '', pfTab: '', pfPcs: '',   // 帳號分析（js/pg-profile.js）要查的 ID、比較對象、分頁（card＝個人檔案）與個人檔案卡的樣式（pcard.js 的編碼）   // 玩家查詢：活動即時紀錄（Haruki 追蹤器）
    clQ: '', clRar: 'all', clAttr: 'all', clSk: 'all', clChar: 'all', clSort: 'new', clFut: 0, clN: 48, clPick: null,   // 卡片技能庫（原生頁）；clFut＝含台服未上線卡
    gachaPk: null, gachaPkErr: false,   // 卡池詳情的 PU 卡（data/gacha-pickups.js，開第一個卡池時才載）
    gsList: null, gsErr: '', gsGid: '', gsQ: '', gsV: 0,   // 抽卡模擬（原生頁；池子與統計放 this._gs，gsV 只用來觸發重繪）
    carMod: false, carModErr: '',   // 車隊程式（js/car.js）已載入／載入失敗的訊息
    gcTarget: '0.004', gcCrystal: 30000, gcPulled: 0, gcVoucher: 0, gcTicket: 0, gcFree: 0, gcPaid: 0, gbMode: 'normal', gbHave: 0, gbPaid: 0, gbFree: 30000, gbTicket: 0,   // 抽卡期望・天井・招募點數（原生）
    ...(() => { try { const o = JSON.parse(localStorage.getItem('sekai-gc-in')); if (o) return { gcSet: 1, gcTarget: String(o.gcTarget), gcCrystal: +o.gcCrystal || 0, gcPulled: +o.gcPulled || 0, gcVoucher: +o.gcVoucher || 0, gcTicket: +o.gcTicket || 0, gcFree: +o.gcFree || 0, gcPaid: +o.gcPaid || 0 }; } catch (e) {} return {}; })(),   // 上次的天井輸入，儲值分析也讀這份
    calY: new Date().getFullYear(), calM: new Date().getMonth(), daySel: null,
    gq: '', gu: 'all', gt: '', gp: 1, gLive: '',   // gLive ''＝自動：沒有搜尋與篩選時只列開放中，有的話列全部（見 gLiveOf）
    krSong: 0, csSong: 0, csDiff: '', songs: [], songLoad: false, songErr: '', sq: '', su: 'all', sv: 'all', sp: 1, ssort: 'id', songView: 'list', avChar: (() => { try { return Math.max(0, Math.min(99, +localStorage.getItem('sekai-av-char') || 0)); } catch (e) { return 0; } })(), vocalPref: (() => { try { const v = localStorage.getItem('sekai-vocal-pref'); return v === 'sekai' || v === 'anvo' ? v : 'virtual'; } catch (e) { return 'virtual'; } })(),   // 音源版本記住（Another Vocal 的清單等用到才載）
    sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '', songFilt: false,   // 歌曲清單：難度別＋等級範圍＋定數範圍（寫進網址）
    smv: '', sor: '', sul: '', syr: '', sch: '',   // 歌曲清單：MV 種類、原創／翻唱、解鎖方式、上線年份、演唱角色（逗號相連；js/pg-songs.js 的 sgAttrFilter）
    songZh: (() => { try { return localStorage.getItem('sekai-b30-zh') === '1'; } catch (e) { return false; } })(),   // 曲名語言：跟 B30 同一個偏好（預設日文原名）
    olv: (() => { try { return localStorage.getItem('sekai-olv') === '1'; } catch (e) { return false; } })(), olvV: 0,   // 官方等級（含 +，日服新制；js/offlv.js），預設關
    theme: 'auto',   // auto=跟隨系統 / light / dark
    tone: 'aurora',  // 配色風格：aurora(全彩)/sakura/jade/wisteria/amber/ink
    vmode: '',       // 視覺模式：''(經典) / 'ensemble'(合鳴，六團色環境光暈＋首頁旗艦動效)
    skin: (() => { try { const v = localStorage.getItem('sekai-skin'); return this.SKIN_KEYS.includes(v) ? v : ''; } catch (e) { return ''; } })(),   // 顯示版本：''(原版) 或 SKIN_KEYS 之一
    matIdx: 0,       // 站徽輪換到第幾個常駐素材
    evType: {},
    homeBoard: 'main',   // 首頁「我的排名」切換：main=主榜 / wl=WL 個榜（只在當期是 WL 活動時可切）
    /* 首頁：通知膠囊看過到哪一天、自訂面板（版面／資訊顯示／資料）、功能引導 */
    seenLog: (() => { try { return localStorage.getItem('sekai-seen-log') || ''; } catch (e) { return ''; } })(),
    homeCfg: false, homeCfgTab: 'layout',
    guide: null, guideSrv: '',
    // 首頁模式：'new' 新手（收起榜線、摸魚表，改放今天可以做的 3 件事）、'run' 衝榜；沒選過＝衝榜（照舊）
    homeMode: (() => { let v = ''; try { v = localStorage.getItem('sekai-home-mode') || ''; } catch (e) {} try { document.documentElement.classList.toggle('nb-home', v === 'new'); } catch (e) {} return v; })(),
    toast: '', errBar: false, built: null, evCards: null, evRulesAll: null,
    visits: (() => { try { return JSON.parse(localStorage.getItem('sekai-visits') || '{}') || {}; } catch (e) { return {}; } })(),           // 全站提示（右下角短暫浮出）
    favs: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-fav') || '[]'); return Array.isArray(v) ? v.filter(f => f && typeof f === 'object' && f.k != null) : []; } catch (e) { return []; } })(),
    calcPresets: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-calc-presets') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(),
    planTier: 0, planHrs: 3, gcDaily: 100, gcDays: 0,
    calcAdv: (() => { try { return localStorage.getItem('sekai-calc-adv') === '1'; } catch (e) { return false; } })(),   // 計算中心：false＝簡易模式（只問綜合力與目標）
    ctrlMode: '', ctrlNoLow: 1,   // 控分速查：單人／協力（空＝跟著共用設定的演出模式）、排除 50 萬分以下的方案
    spType: 'multi_open', spBoost: 10, spRank: 'S', spPlays: 20, spCur: 0, supEvents: null,   // 應援活動試算
    calOff: (() => { try { return JSON.parse(localStorage.getItem('sekai-cal-off') || '{}') || {}; } catch (e) { return {}; } })(), loginBonus: null, charProfiles: null, consts: null,   // 日曆分類開關、登入活動、角色生日、定數
    navFold: (() => { try { return JSON.parse(localStorage.getItem('sekai-nav-fold') || '{}') || {}; } catch (e) { return {}; } })(),   // 側欄群組摺疊（1=收起）
    pushOn: (() => { try { return localStorage.getItem('sekai-push') === '1'; } catch (e) { return false; } })(), pushBusy: false,
    recent: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-recent') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(),   // 這三個清單存壞了（不是陣列）render 裡的 .includes／.map 會整頁掛掉
    cardChara: null, // cardId → characterId（排名頭像用）
    /* 收集率 */
    rateCards: [], rateChars: [], rateLoad: false, rateErr: '',
    smPick: '',   // 理論技能倍率表：選中的格（'團:色'、'u:團'、'a:色'）
    smIsvSl: 4, smSide: 'tw',   // 理論技能倍率表詳情：技能等級 1～4（js/isv.js）、手機看哪一隊（tw／jp／me）
    /* Haruki 專區（程式在 js/haruki.js，進頁才載） */
    mkReady: false, mkErr: '', mkDb: 0, sc: null, cp: null,
    wzReady: false, wzErr: '', wz: null,   // WL3 專區（js/wl3zone.js）
    wpReady: false, wpErr: '', wp: null,   // WL3 綜合力計算器（js/wl3pow.js）   // 製作工具（js/maker.js）：追加圖與譜面預覽的表單狀態
    hzReady: false, hzLoadErr: false, hzTab: 'home', hzTrainTab: 'crank', hzMysTab: 'res', hzHelpTab: 'guide', hzMeta: null, hzLive: 'multi', hzTarget: 'score', hzDiff: 'master', hzAlgo: 'ga', hzEv: '', hzMusic: '', hzWlChar: '',
    hzMaxLv: false, hzMaxMr: false, hzMaxSk: false, hzFixed: '', hzExclude: '', hzRes: null, hzCrank: null, hzCalcFrom: '', hzCalcTo: '',
    rq: '', ru: 'all', rr: 'all', rSup: 'all', rMiss: false, rFut: false, rIdBusy: false, rp: 1,   // rSup：收集率的來源篩選（不能叫 rs，跑榜工作室的分享參數已經用了）
    rateFilOpen: false, rateStatOpen: false,   // 手機:篩選列/統計明細收合
    rOwnV: 0,        // 持有清單版本號；清單存在 this._own(Set)，靠這個觸發重繪
    rCode: '', rMsg: '',
    /* 分析中心 */
    anaTab: 'border', anaUid: '', anaQ: '', hist: null, anaTier: 100,
    anaMoreB: false,   // 手機:榜線段位漸進展開
    /* 逐局紀錄(Cloudflare Worker 每 15 秒採樣,只有前 100 名有) */
    gamesUid: '', gamesRows: null, gamesLoad: false, gamesErr: '',
    gsxEv: '', gsxQ: '', gsxBusy: '', gsxErr: '', gsxUsers: null, gsxPick: null, gsxRows: null, gsxGaps: [], gsxStart: 0, gsxEvName: '',
    gamesEv: null, gamesGaps: [], gamesRange: 'all', gamesPick: -1,
    dollOpen: false,   // 手機:豆森娃月列表預設收合
    /* 榜線資料庫(good果汁的表格轉成的靜態資料) */
    bdbReady: false, bdbErr: '', bdbTier: 100,
    /* 篩選改複選：各維度存已選值的陣列，空陣列＝全部 */
    bdbDays: [], bdbAttr: [], bdbType: [], bdbUnit: [], bdbChara: [],
    bdbSort: 'id', bdbWL: false, bdbN: 40,
    exTurn: 'WL3', exCh: 4,   // 交換所預設最新一屆、一般 4 章
    ctrlNow: 0, ctrlGoal: 3000,   // 控分:目前/目標活動P(用途是最後微調,差額通常幾百~幾千)
    wlCh: 0, pastWlCh: 0, pastMore: false, wlOpen: 0, wlTier: 100,
    // 帳號:me=null 代表未登入,undefined 代表還沒問過後端
    me: undefined, meErr: '', watches: [], wEvents: [], wBusy: '',
    bb: 'sekai', bg: '', bt: 'set',   // 機器人管理：哪個機器人、哪個伺服器、哪個分頁（網址鍵，手機按返回回清單）
    carAs: '',   // 站長以管理員身分看某個菜根伺服器的車隊頁（網址 carAs=<gid>；後端只認站長）
    /* 私車排班：g＝車隊 gid、car＝第幾車（1～99，車數不限；機器人只留 99 台的保險上限），兩者都進網址（?page=car&g=…&car=2）；carMe＝/car/api/car/me 的結果 */
    g: '', car: 1, carView: 'table', carTab: 'sched', carSec: {}, carDate: '', carMe: undefined, carNeed: '', carErr: '', carBusy: false, carStates: {}, carStErr: {},
    carTags: null, carMembers: null, carPop: null, carActBusy: false, carPick: '', carPickRole: '', carTagSel: '', carTagScope: 'shift', carTagDetail: '', carTagUntil: '',
    carTagMgr: false, carTmForm: false, carTmId: '', carTmLabel: '', carTmColor: '#3f8cf3', carTmDetail: '', carTmVis: 'all',
    /* 帳號密碼登入／QQ 註冊／忘記密碼（lgQQ＝目前顯示中的 6 位數驗證碼）與帳號頁的密碼設定 */
    lgMode: 'login', lgUser: '', lgPass: '', lgMsg: '', lgBusy: false, lgQQ: null, lgNewPass: '', pwUser: '', pwCur: '', pwNew: '', pwMsg: '', pwBusy: false,
    artQ: '', artUnit: 'all', artChar: 'all', artRar: 'all', artSup: 'all', artPage: 1, artSort: 'new', artFut: 0,
    wlsCh: 0, wlsEv: null, wlsMR: 5, wlsSL: 4, wlsPool: 'all', wlsFilter: null, wlsHelp: false, wlsProg: 0, wlsProgBase: 0, wlsProgSpan: 0, wlsProgLabel: '', wlsProgSide: '', wlsData: null, wlsLoad: false, wlsErr: '',
    wlsScan: null, wlsShotBusy: false, wlsShotMsg: '',
    /* WL 終章：隊長角色、主隊五格（是否 WL2 限定／稀有度／專精）、異色數、稱號。記在這台瀏覽器。 */
    wlsLeader: 0, wlsFm: null, wlsFattr: 5, wlsFunit: 5, wlsFtitle: true,
    ...(() => { try { const j = JSON.parse(localStorage.getItem('sekai-wls-finale') || 'null');
      return j ? { wlsLeader: +j.leader || 0, wlsFm: Array.isArray(j.fm) ? j.fm : null, wlsFattr: +j.attr || 5, wlsFunit: +j.unit || 5, wlsFtitle: j.title !== false } : {}; } catch (e) { return {}; } })(),
    jpNow: null, jnErr: '', jnLive: null, jnBrd: null, jnLiveErr: '', jnLiveAt: 0,      // 日服現況（data/jp-now.js＋Worker 日服中繼）
    srvMenu: false, srvSwitching: '', lang: 'zh-TW', langHint: '',
    bgm: (() => { try { return localStorage.getItem('sekai-bgm') === '1'; } catch (e) { return false; } })(),   // 全站背景音樂（js/bgm.js，打開才載）
    introOff: (() => { try { return localStorage.getItem('sekai-intro') === 'off'; } catch (e) { return false; } })(),   // 開場動畫自動播放關掉了沒                        // 頁首的伺服器／語言切換器
    hpReady: false, hpOpen: false, hpClosing: false, hpTab: 'ai', hpMsgs: [], hpText: '', hpTyping: false, hpTip: false, hpUnread: 0, hiDot: false, hiSl: false,   // 右下角小窗（js/help.js、js/hidock.js）
    jpCards: [], jpChars: [], jpLoad: false, jpErr: '',
    applyUid: '', acUidMsg: '', acNonce: '', acVerifyMsg: '',
    acApplyBusy: false, acVerifyBusy: false,
    credits: null, crMsg: '', crBusy: false, crPend: [],
    usage: null, admUsage: null, aiQuota: null,
    wForm: null, admStats: null, admAsk: '', admReply: '', admBusy: false, admMsg: '',
    aiMsgs: [], aiErr: '', watchKinds: null, caps: {}, acSyncMsg: '',
    // 雙路並行:同一題同時問 Claude 與 Gemini。預設關,開了成本大約翻倍
    aiDual: (() => { try { return localStorage.getItem('sekai-ai-dual') === '1'; } catch (e) { return false; } })(),
    effSort: 'eph', dashTab: 'overview', dashData: {}, dashBusy: false, dashErr: '', tutHint: false,
    chatList: [], chatId: null, aiMod: '', unread: 0,
    wlRuleOpen: false, wlMoreB: false, wlMoreR: false,
    bkMsg: '',
    jRate: 7,   // 水晶 CP:每 1 元台幣可得幾顆水晶(儲值分析可查,雙倍檔位約 7.0~7.8)
    hisUid: '', hisInput: '', hisRows: null, hisLoad: false, hisErr: '', hisProg: '', hisScanned: 0, hisSpan: 20, hisOnly: '',
    evArt: {},       // 活動 id → assetbundleName（首頁 hero 美術）
    colTab: 'stamp', stamps: [], honors: [], frames: [], cpShops: [], colLoad: false, colErr: '', cq: '', cp: 1, colPick: null, colChar: 0, colRar: '',
    /* 圖鑑類分頁（角色／家具／素材／一格漫畫／原聲帶／虛擬 Live／公告）。
       共用一組搜尋字串 dbq、顯示數 dbN 與詳情 dbPick；換頁時在 go() 清掉，各頁資料各自快取在自己的 key。 */
    dbq: '', dbN: 48, dbPick: null, dbLoad: '', dbErr: '',
    chars: null, costumes: null, exch: null, fixtures: null, mats: null, comics: null, ost: null, lives: null, news: null,
    fixGenre: 0, fixSub: 0, fixChar: 0, fixAttr: '', fixSort: '', fixCharOpen: null, cosPart: '', cosSrc: -1, cosRar: -1, cosSex: -1, cosChar: 0, cosSort: 'new', cosFut: 0, cosImgOk: 0, exCat: '', exStat: 'now', exMat: '', mstView: 'talk', mstUnit: '', mstChar: 0, mstStat: '', mstKind: '', mstOwnF: '',
    mstDone: (() => { try { return JSON.parse(localStorage.getItem('sekai-mst-done') || '{}') || {}; } catch (e) { return {}; } })(),
    mstOwn: (() => { try { return JSON.parse(localStorage.getItem('sekai-mst-own') || '{}') || {}; } catch (e) { return {}; } })(),
    matType: '', ostCat: 0, ostUnit: '', ostPlay: 0, liveType: '', liveStat: '', newsTag: '', newsStat: '',
    /* 小遊戲（猜角色／猜封面）與貼圖製作器 */
    qz: null, qzDiff: 'normal', qzUnits: [], qzRar: [3, 4], qzOpts: 6, qzTime: 60, qzJMode: 'crop', qzAns: 'pick',
    qzBest: (() => { const o = {}; ['who', 'jacket', 'music'].forEach(k => { try { o[k] = +localStorage.getItem('sekai-quiz-best-' + k) || 0; } catch (e) {} }); return o; })(),
    stk: { base: null, text: '', size: 16, color: '#ff66bb', stroke: '#ffffff', sw: 8, x: 50, y: 22, rot: -4, sp: 0, font: 'Huninn', bg: 'transparent' },
    stkTab: 'stamp', stkq: '', stkChar: 0, stkN: 48,
    /* 卡片圖鑑的篩選；kbHelp = 快捷鍵說明視窗 */
    cardX: null, cdUnit: '', cdChar: 0, cdAttr: -1, cdRar: 0, cdSup: -1, cdSort: 'new', cdFut: 0, cdSk: '', cdYr: 0, cdJp: 0, cdTrained: false, dbXf: false, kbHelp: false,
    /* 劇情閱讀器：目錄索引 stories、分頁 stTab、目前打開的劇本 rd、正在播的語音行 rdVoice */
    stories: null, stTab: 'event', stEvent: 0, stChar: 0, stArea: 0, rd: null, rdVoice: -1, stEp: '', stL: -1, stTk: '', stLU: '', stLO: '', stEU: '', stEO: '', stLM: '',   // stEp／stL：正在讀的那一話／那一句（網址可分享）；stTk 區域對話的角色組合；stLU／stLO 時間線的團體與排序
    live: null, borders: null, liveErr: '', liveLoad: true, refreshing: false, autoSync: false, rankTab: 'live',
    evList: [], pastEv: '', pastQuery: '', pastTop: null, pastBrd: null, pastLoad: false, pastErr: '',
    recapEv: '', recapTier: 1000, recapHist: null, recapIds: [], recapLoad: false, recapErr: '', accData: null, accTau: '0.5',
    trend: null, trendLoad: false, trendErr: '', trendN: 12, trendProg: '',
    pid: '', pidInput: '', pdata: null, pErr: '', pNote: '',
    hkCfg: null, hkTok: null, hkBusy: false, hkMsg: '', hkLast: null, hkUid: '',
    ctab: 'ep', preset: '',
    moyuSort: 'ep', moyuScope: 'all', moyuLimit: 40, moyuQ: '', moyuFMode: 'none', moyuFN: 10,
    epSongs: [], epErr: '', tutQA: [], tutCats: [], tutDoc: '', tutDone: (() => { try { return JSON.parse(localStorage.getItem('sekai-tut-done') || '{}') || {}; } catch (e) { return {}; } })(),   // 教學大全「看完了」的條目（分類::題目 → 1）
    layout: null,   // { nav:{order:[],hidden:[]}, home:{order:[],hidden:[]} }，null＝預設
    qaKind: 'question', qaList: [], qaCanPost: false, qaThread: null, qaPosts: [], qaOpen: null, qaLoad: false, qaReplyTo: null, qaMsg: '', qaTitle: '', qaBody: '', qaReply: '', qaBusy: false,
    songKey: 74, diff: 'M', epq: '', skill: 2.5, s6: 2.5, scoreMode: 'calc', energy: 3, interval: 50,
    natHr: 0, lCan: 0, sCan: 0, crys: 0,
    power: 250000, bonus: 250, rate: 115, score: 1200000, mode: 'multi', life: 800,
    tq: '', tcat: 'all', tOpen: {}, tutMore: false,
    leader: 115, m1: 110, m2: 110, m3: 110, m4: 110,
    gcT: '0.004', gcC: 30000, gcP: 0, gcV: 0,
    msFever: 1, msStam: 10,
    stCur: 0, stMax: 10, stTarget: 10,   // 體力回復試算
    rmAp: 1000, rmAg: 20, rmAd: 3, rmBp: 990, rmBg: 28, rmBd: 5, rmWin: 55, rmRP: 0, rmCls: 1,
    goal: 1000000, cur: 0
  };

  /* 返頂鍵:經典版有,App 版原本沒有——App 的底部功能列是五個換頁鍵,沒有「頂部」,
     所以桌機、手機都要放。用原生 DOM 掛在 body(不進模板,不受每次 renderVals 重繪影響);
     手機要讓開底部功能列,位置隨視窗寬度調整。 */
  _mqNarrow() {
    if (!this.__mqN) { try { this.__mqN = window.matchMedia('(max-width: 900px)'); } catch (e) { this.__mqN = { get matches() { return window.innerWidth <= 900; } }; } }
    return this.__mqN;
  }
  _mqOn(mq, fn) {
    try { if (mq.addEventListener) mq.addEventListener('change', fn); else if (mq.addListener) mq.addListener(fn); else window.addEventListener('resize', fn); } catch (e) { window.addEventListener('resize', fn); }
  }
  _initToTop() {
    if (this._toTopEl) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', '回到頁面頂端');
    b.title = '回到頂端';
    b.innerHTML = '<span><svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M5 12.5L10 7l5 5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';
    // 動畫:淡入時從下方滑上來(帶一點彈),hover 再上浮一點,按下縮一下,點擊後箭頭往上彈
    if (!document.getElementById('toTopKF')) {
      const st = document.createElement('style');
      st.id = 'toTopKF';
      st.textContent = '@keyframes toTopPop{0%{transform:translateY(0)}35%{transform:translateY(-6px)}100%{transform:translateY(0)}}'
        + '@media(prefers-reduced-motion:reduce){#appToTop,#appToTop>span,#appToTop svg{transition:none!important;animation:none!important}}'
        // 手機頁中段：客服鈕只露出右緣一角（fab-peek），不蓋表格右欄；點一下照樣打開
        + ':root.fab-peek:not(.fab-away) .hp-fab:not([data-state="open"]):not(:focus-visible){translate:40px var(--vv-fix,0px)}'
        + ':root.fab-peek .hp-fab::before{animation:none;opacity:0}:root.fab-peek .hp-badge{right:auto;left:-3px}'
        // 分頁籤右邊還有幾個沒露出來：右緣釘一個「+N ›」，點了往右捲（_subtabScroll 設 data-more）
        + '@media(max-width:640px){.subtabs[data-more]{-webkit-mask-image:none;mask-image:none;padding-right:0!important}'
        + '.subtabs[data-more]::after{content:attr(data-more) " \\203A";content:attr(data-more) " \\203A"/"";position:sticky;right:0;flex:none;display:grid;place-items:center;min-width:44px;margin-left:-8px;padding:0 8px 0 14px;font-size:12px;font-weight:800;color:var(--text-2);background:linear-gradient(90deg,transparent,var(--bg-soft,var(--bg)) 12px);cursor:pointer}}';
      document.head.appendChild(st);
    }
    b.id = 'appToTop';
    b.style.cssText = 'position:fixed;right:16px;z-index:70;padding:0;border:none;background:none;cursor:pointer;opacity:0;visibility:hidden;transform:translateY(6px) scale(.85);transition:opacity .3s ease,visibility .3s ease,transform .42s cubic-bezier(.34,1.45,.44,1)';
    b.firstChild.style.cssText = 'display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:var(--r-pill);background:var(--grad-cta);color:#fff;box-shadow:var(--sh-md);border:1px solid color-mix(in oklab,var(--border) 60%,transparent);transition:transform .25s cubic-bezier(.34,1.45,.44,1),box-shadow .25s ease';
    b.querySelector('svg').style.cssText = 'width:20px;height:20px;display:block';
    const mq = this._mqNarrow();
    const place = () => { b.style.bottom = mq.matches ? 'calc(146px + env(safe-area-inset-bottom,0px))' : 'calc(88px + env(safe-area-inset-bottom,0px))'; };   // 疊在右下角線上客服按鈕的上面
    place();
    document.body.appendChild(b);
    this._toTopEl = b;
    let queued = false, lastY = 0, idle = false, idleT = 0;
    const R = document.documentElement.classList;
    const show = () => {
      // 約一個螢幕高才浮出來,免得一開始就擋內容；手機上往下捲或停下來 2.5 秒就先收起（右下角正好是表格的數字欄），往上捲再出現
      const on = window.scrollY > 700 && !(mq.matches && (R.contains('fab-away') || idle) && document.activeElement !== b);
      R.toggle('totop-on', on);   // 跟其他右下角浮動元件（音符鈕、客服鈕）錯開由 js/overlay.js 統一處理：回頂鈕往上疊，音符鈕不動
      b.style.opacity = on ? '1' : '0';
      b.style.visibility = on ? 'visible' : 'hidden';
      b.style.transform = on ? 'translateY(0) scale(1)' : 'translateY(6px) scale(.85)';
    };
    const apply = () => {
      queued = false;
      /* 往下捲時把浮動客服鈕收起來、往上捲或回到頂端附近再出現：它固定在右下角，幾乎每一頁都會蓋住右側的內容 */
      const y = window.scrollY;
      if (y > lastY + 6 && y > 240) R.add('fab-away'); else if (y < lastY - 6 || y <= 240) R.remove('fab-away');
      lastY = y;
      // 手機：頁首附近與頁尾留白處才整顆露出，中段只露一角
      R.toggle('fab-peek', mq.matches && y > 240 && y + window.innerHeight < document.documentElement.scrollHeight - 160);
      idle = false; clearTimeout(idleT);
      if (mq.matches) idleT = setTimeout(() => { idle = true; show(); }, 2500);
      show();
    };
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(apply); } };
    onScroll();   // 讀 scrollY 會逼排版：開站時延到下一幀跟正常排版一起做
    window.addEventListener('scroll', onScroll, { passive: true });
    this._mqOn(mq, place);
    b.addEventListener('click', () => {
      const svg = b.querySelector('svg');
      svg.style.animation = 'none'; void svg.offsetWidth; svg.style.animation = 'toTopPop .45s cubic-bezier(.34,1.45,.44,1)';
      const smooth = getComputedStyle(document.documentElement).scrollBehavior === 'smooth';
      window.scrollTo(smooth ? { top: 0, behavior: 'smooth' } : { top: 0 });
      // 焦點交還頁首,鍵盤/讀屏使用者不會還卡在頁尾
      const m = document.querySelector('main');
      if (m) { m.setAttribute('tabindex', '-1'); m.focus({ preventScroll: true }); }
    });
    b.addEventListener('pointerenter', () => { b.firstChild.style.transform = 'translateY(-3px)'; b.firstChild.style.boxShadow = 'var(--sh-lg,var(--sh-md))'; });
    b.addEventListener('pointerdown', () => { b.firstChild.style.transform = 'scale(.9)'; });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { b.firstChild.style.transform = ''; b.firstChild.style.boxShadow = ''; }));
  }

  /* 排行榜頁的懸浮重新載入鈕：捲到看不見工具列時浮在左下角（回頂鈕在右下角，兩邊對稱）。
     跟回頂鈕一樣用原生 DOM 掛在 body，捲動時不觸發 renderVals；
     轉圈／停用狀態由 _syncReloadFab() 跟 state.refreshing 同步。 */
  _initReloadFab() {
    if (this._reloadFab) return;
    const b = document.createElement('button');
    b.type = 'button'; b.id = 'appReloadFab';
    b.setAttribute('aria-label', '重新載入排名'); b.title = '重新載入排名';
    b.innerHTML = '<span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg></span>';
    b.style.cssText = 'position:fixed;left:16px;z-index:70;padding:0;border:none;background:none;cursor:pointer;opacity:0;visibility:hidden;transform:translateY(6px) scale(.85);transition:opacity .3s,transform .3s cubic-bezier(.34,1.45,.44,1),visibility .3s';
    b.firstChild.style.cssText = 'display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:var(--r-pill);background:var(--cta);color:#fff;box-shadow:var(--sh-md);transition:transform .2s cubic-bezier(.34,1.45,.44,1),box-shadow .2s';
    b.querySelector('svg').style.cssText = 'width:19px;height:19px;display:block';
    const mq = this._mqNarrow();
    const place = () => { b.style.bottom = mq.matches ? 'calc(80px + env(safe-area-inset-bottom,0px))' : 'calc(20px + env(safe-area-inset-bottom,0px))'; };
    place();
    document.body.appendChild(b);
    this._reloadFab = b;
    let queued = false;
    const apply = () => {
      queued = false;
      const on = this.state.page === 'rank' && window.scrollY > 420;   // 工具列捲出視野後才浮出
      b.style.opacity = on ? '1' : '0';
      b.style.visibility = on ? 'visible' : 'hidden';
      b.style.transform = on ? 'translateY(0) scale(1)' : 'translateY(6px) scale(.85)';
    };
    this._reloadFabApply = apply;
    const onScroll = () => { if (!queued) { queued = true; requestAnimationFrame(apply); } };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    this._mqOn(mq, place);
    b.addEventListener('click', () => this.refreshLive(true));
    b.addEventListener('pointerenter', () => { if (!b.disabled) { b.firstChild.style.transform = 'translateY(-3px)'; b.firstChild.style.boxShadow = 'var(--sh-lg,var(--sh-md))'; } });
    b.addEventListener('pointerdown', () => { if (!b.disabled) b.firstChild.style.transform = 'scale(.9)'; });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { b.firstChild.style.transform = ''; b.firstChild.style.boxShadow = ''; }));
  }
  _syncReloadFab() {
    const b = this._reloadFab; if (!b) return;
    const busy = !!this.state.refreshing;
    b.disabled = busy; b.style.cursor = busy ? 'wait' : 'pointer';
    b.firstChild.style.opacity = busy ? '.72' : '1';
    b.querySelector('svg').style.animation = busy ? 'spin .8s linear infinite' : 'none';
    if (this._reloadFabApply) this._reloadFabApply();
  }

  componentDidMount() {
    try { const h = JSON.parse(localStorage.getItem('sekai-hero') || 'null'); if (h && h.e > Date.now() && this.SRV !== 'jp') this._heroGuess = h.u; } catch (e) {}
    if ((this._readUrl().page || 'home') === 'home') this.loadEventArt();   // 首頁主視覺（LCP）的素材名稱：第一件事就抓，抓到馬上預載角色立繪
    setTimeout(() => this._subtabScroll(), 1200);   // 直接用網址開到後面的分頁時，也把選到的分頁籤捲進來
    this._bootDone(); this._imgFade(); this._vvGuard(); this._noStickyHover();
    if (this.state.vocalPref === 'anvo') setTimeout(() => this._avLoad().then(() => this.setState({})), 1500);   // 上次選 Another Vocal：閒下來先載清單
    /* 頁尾累積瀏覽＋即時在線：頁面看得到時每分鐘送一次心跳（POST /t/ping），回在線人數與累積瀏覽；不搶首屏，晚 2.5 秒才開始 */
    const ping = () => {
      if (document.hidden || this._pingBusy) return;
      this._pingBusy = true;
      this.fetchT(this.GAMES_API + '/t/ping', { method: 'POST', headers: { Accept: 'application/json' } }, 10000).then(r => r.ok ? r.json() : null).catch(() => null).then(v => {
        this._pingBusy = false;
        if (v && v.views > 0) this.setState({ pvTotal: v });
      });
    };
    setTimeout(() => { ping(); setInterval(ping, 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); }); }, 2500);
    this._mockReady = this._carMockInit();   // 只有本機開發（localhost）帶 ?carmock= 才有值；要在任何 API 呼叫之前
    this.applyProps();
    this._initToTop();
    this._initReloadFab();
    /* 頁面模組預載：滑到、碰到或用鍵盤移到某一頁的入口（data-p）就先載那一頁的模組（見 PM），點下去時多半已經到了 */
    const pmPre = e => { const b = e.target && e.target.closest && e.target.closest('[data-p]'); if (b) this.pmOf(b.dataset.p).forEach(k => this.loadPm(k)); };
    for (const t of ['pointerover', 'touchstart', 'focusin']) document.addEventListener(t, pmPre, { passive: true });
    /* ?standby=1：直接打開待機畫面（Android App 長按圖示的「待機畫面」捷徑用）；開了就把這個參數從網址拿掉，重新整理不會又跳出來 */
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('standby') === '1') {
        u.searchParams.delete('standby'); u.searchParams.delete('src');
        history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
        setTimeout(() => this.openStandby(), 600);
      }
      /* ?survey=1：直接打開問卷（可以把連結貼到群組請大家填）；一樣從網址拿掉 */
      if (u.searchParams.get('survey') === '1') {
        u.searchParams.delete('survey');
        history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
        setTimeout(() => this.openSurvey(), 900);
      }
      /* ?search=1&q=…：直接打開全站搜尋面板並帶入關鍵字（Live2D 檢視器、素材瀏覽器頂端的搜尋框送過來的） */
      if (u.searchParams.get('search') === '1') {
        const q = (u.searchParams.get('q') || '').slice(0, 80);
        u.searchParams.delete('search'); u.searchParams.delete('q');
        history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
        setTimeout(() => { this.openCmd(); if (q) setTimeout(() => { this.setState({ cmdq: q, cmdi: 0 }); if (this._cmdEl) this._cmdEl.value = q; }, 80); }, 500);
      }
    } catch (e) {}
    // 起始頁:?page= 或 /songs 這種路徑深連結優先(可直接分享某個分頁),其次元件 props
    let sp = this.props.startPage;
    // 網址同步：先記下各鍵的預設值（之後只把「非預設」的值寫進網址），再讀網址裡的分頁與子分頁／篩選
    this._urlDefaults = {};
    Object.keys(this.URL_KEYS).forEach(pg => this.URL_KEYS[pg].forEach(k => { if (!(k in this._urlDefaults)) this._urlDefaults[k] = this.state[k]; }));
    const up = this._readUrl();
    if (up.page) sp = up.page;
    this._authErrFromUrl();
    // ?q=…（404 頁的搜尋框、搜尋引擎的站內搜尋）：開站就打開搜尋面板並帶入關鍵字
    try { const q0 = new URLSearchParams(location.search).get('q'); if (q0) setTimeout(() => { this.openCmd(); this.setState({ cmdq: q0.slice(0, 80) }); }, 400); } catch (e) {}
    // go() 會在換頁時清掉圖鑑類的搜尋，所以網址帶來的值要排在 go() 之後套
    // 這個執行環境的 setState 是同步的：先 setState({page}) 再 go()，go() 就看不出「換了頁」（最近前往、聚焦搜尋都靠它）
    if (this._isPage(sp)) { this.go(sp, { silent: true }); delete up.page; if (Object.keys(up).length) this.setState(up); if (up.songId) { this.loadSongBpm(); this.loadSongMeta(); } }
    // 首頁右半的遊戲通知要公告資料；延後一點抓，先讓活動與排名先畫出來
    if (this.state.bgm) this._idle(() => this._bgm().catch(() => {}));
    if (this.state.page === 'home') this._idle(() => { if (this.state.page === 'home') this.loadNews(); });
    // 返回鍵：照網址把分頁與篩選還原，不再另推一筆歷史
    this._pop = () => {
      // 我們自己為了收掉彈窗那一筆而退的：退回去的那一筆可能是深層連結開站時的網址（帶著 ?pick=），照現在的狀態（彈窗已關）改寫掉
      if (this._ovSkip) { this._ovSkip = false; this._lastUrl = null; this._syncUrl(); return; }
      if (this._ovPushed) { this._ovPushed = false; if (this._dock && this._dock.back()) this._ovSync(); else this._closeAll(); return; }  // 返回鍵／手勢：先關彈窗，不換頁
      const u = this._readUrl(); const pg = this._isPage(u.page) ? u.page : 'home'; delete u.page;
      const sv = (this._scrollPos || {})[pg];
      // 網址沒寫的篩選＝預設值：先填預設、再蓋上網址有的，跟換頁同一次 setState（以前只套網址有的鍵，舊頁會沿用後來那一頁的篩選）
      this.go(pg, { silent: true, keepScroll: !!sv, patch: Object.assign(this._urlReset(pg), u) });
      if (u.songId) { this.loadSongBpm(); this.loadSongMeta(); }
      // 還原離開時的捲動位置與已載入的筆數（資料是非同步的，多試一次）
      if (sv) { if (sv.dbN && this.DB_PAGES.includes(pg)) this.setState({ dbN: sv.dbN }); [60, 450].forEach(ms => setTimeout(() => { try { window.scrollTo({ top: sv.y }); } catch (e) {} }, ms)); }
    };
    window.addEventListener('popstate', this._pop);
    // 「跳到主要內容」：<base href="/"> 會把 #main 解析成首頁網址，交給瀏覽器會整頁跳回首頁；這裡直接把焦點移到 #main（tabindex=-1）
    document.addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[href="#main"]'); const m = a && document.getElementById('main'); if (!m) return; e.preventDefault(); try { m.focus({ preventScroll: true }); m.scrollIntoView({ block: 'start' }); } catch (er) {} }, true);
    ['pointerover', 'focusin', 'click'].forEach(n => document.addEventListener(n, e => this.hiNear(e)));
    document.addEventListener('click', e => this._gTipClick(e), true);   // 卡池類型標籤的白話說明
    // 功能引導：第一次進站由 js/overlay.js 排隊打開（首頁畫好、語言提示之後）
    // 開站就問一次「我是誰」——導覽列要知道是不是管理員才決定顯不顯示後台入口
    this.loadMe();
    this._langInit();
    this.hkBoot();   // Haruki 工具箱 OAuth：處理授權回呼、讀 client 設定
    this.mq = window.matchMedia('(max-width: 900px)');
    this._winCtl(); window.addEventListener('resize', () => this._winCtl());
    this._mobileGestures();
    this._msInit();
    /* 給站內 AI（js/hitools.js）與其他頁面用的播放器介面：第一次呼叫才載 js/playerapi.js，播放器還沒掛上它會自己先掛 */
    let PM = null, pmTry = 0; window.__player = { cmd: (n, x) => PM ? PM.cmd(this, n, x) : import(new URL('/js/playerapi.js?v=c626dd6136', location.origin).href + (pmTry ? '&r=' + pmTry : '')).then(m => (PM = m).cmd(this, n, x), () => (pmTry++, { ok: false, code: 'load', text: this._introTr ? this._introTr('播放器載不到，請重新整理') : '播放器載不到，請重新整理' })) };   // 載過就同步做：iPhone 要在點擊當下 play() 才會出聲。檔案載不到也照約定回 { ok:false }（只接載入失敗，指令自己的錯誤不吃掉）；下次呼叫會再載一次（網址加一個序號：有些瀏覽器會記住載入失敗的模組，同一個網址不會再試）
    /* 「用說的點歌」（data-aplay，全螢幕播放器與歌曲頁）：第一次按才載 js/aplay.js。掛在這裡是因為歌曲頁可能比 js/amp.js 早出現，那時按也要有反應 */
    document.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('[data-aplay]'); if (b) import(new URL('/js/aplay.js?v=a31b1685a1', location.origin).href).then(m => m.open(b, this)).catch(() => this._toast('載入失敗，請稍後再試')); }, true);
    this._snapInit(); this._snapRestore(); this._sbIdleInit();
    this._nativeFx();
    this._initErrorGuard();
    this._teleInit();
    setTimeout(() => this._measureHead(), 300); window.addEventListener('resize', () => this._measureHead());
    // 無障礙：模板裡可點的 div／span 加了 role=button，Enter／空白鍵也要能觸發
    document.addEventListener('keydown', e => { const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t && t.getAttribute && t.getAttribute('role') === 'button' && !/^(button|a|input|select|textarea)$/i.test(t.tagName)) { e.preventDefault(); t.click(); } });
    const onMq = e => this.setState({ mobile: e.matches });
    this.setState({ mobile: this.mq.matches });
    this.mq.addEventListener ? this.mq.addEventListener('change', onMq) : this.mq.addListener(onMq);

    // 主題:讀取已存偏好(無=跟隨系統);系統色變更時,auto 模式要跟著更新 theme-color
    this.mqDark = window.matchMedia('(prefers-color-scheme: dark)');
    let savedSkin = '';
    try { const v = localStorage.getItem('sekai-skin'); savedSkin = this.SKIN_KEYS.includes(v) ? v : ''; } catch (e) {}
    this._skinClass(savedSkin);
    this.setState({ skin: savedSkin });
    setTimeout(() => this._stageFx(), 0);
    let savedTheme = 'auto';
    try { savedTheme = (localStorage.getItem('sekai-theme')||localStorage.getItem('sekai-app-theme')) || 'auto'; } catch (e) {}
    this.setState({ theme: savedTheme });
    this.applyTheme(savedTheme);
    let savedTone = 'aurora';
    try { savedTone = localStorage.getItem('sekai-tone') || 'aurora'; } catch (e) {}
    this.setState({ tone: savedTone });
    this.applyTone(savedTone);
    let savedVmode = '';
    try { savedVmode = localStorage.getItem('sekai-visual') || ''; } catch (e) {}
    this.setState({ vmode: savedVmode });
    this.applyVisualMode(savedVmode);
    let savedUnit = '';
    try { savedUnit = localStorage.getItem('sekai-unit') || ''; } catch (e) {}
    this.setState({ unit: savedUnit });
    this.applyUnit(savedUnit);
    import(scData('card-chara.js')).then(m => this.setState({ cardChara: m.CARD_CHARA || null })).catch(() => {});
    const onDark = () => { if (this.state.theme === 'auto') this.applyTheme('auto'); };
    this.mqDark.addEventListener ? this.mqDark.addEventListener('change', onDark) : this.mqDark.addListener(onDark);
    window.addEventListener('resize', () => { if (this.state.page === 'distrib') { clearTimeout(this._dvT); this._dvT = setTimeout(() => this.dvDraw(), 80); } });
    // 開站就在玩家查詢頁且網址帶了 ID（分享連結）：go() 的進頁鉤子不會跑，這裡補查一次
    if (this.state.page === 'lookup' && /^\d+$/.test(String(this.state.luId || ''))) this.luLookup();

    this.loadGachas();
    /* ep-songs（95 KB）只有計算中心與進階計算用得到，go() 進那兩頁時會載，
       不必在首頁啟動就抓。教學資料（26 KB）只供頁面底部的提示條與教學頁，
       留到瀏覽器閒下來再載：功能照舊，只是不擋首屏。 */
    this.loadEventArt();
    const idle0 = window.requestIdleCallback || (fn => setTimeout(fn, 2500));
    /* 省流量模式或 2G（navigator.connection；iOS Safari 沒有，行為不變）：下面四個純預載（小幫手、更新紀錄、成員、教學資料，合計約 0.1 MB）
       不在閒置時抓，等第一次碰畫面、按鍵或滾輪才排；各功能點開時本來就會自己載。直接開教學頁的照載，不然那頁會是空的。 */
    const nc = navigator.connection, lite = !!(nc && (nc.saveData || /2g/.test(nc.effectiveType || ''))), liteQ = [], liteEv = ['pointerdown', 'keydown', 'touchstart', 'wheel'];   // wheel：桌機只用滾輪往下看的人，首頁成員區塊也要長出來
    const liteGo = () => { liteEv.forEach(e => removeEventListener(e, liteGo, true)); liteQ.splice(0).forEach(f => idle0(f)); };
    if (lite) liteEv.forEach(e => addEventListener(e, liteGo, { capture: true, passive: true }));
    const idle = fn => { if (lite) liteQ.push(fn); else idle0(fn); };
    idle(() => setTimeout(() => this.loadHelp().then(() => {
      let seen = true; try { seen = !!localStorage.getItem('sekai-hp-tip'); } catch (e) {}
      // 圖鑑類頁面（格狀列表、詳情面板）不自動冒泡：泡泡會蓋住右下角的卡與技能敘述；這次不算看過，之後在別頁再冒。
      // 冒出來後使用者一捲動就收起，不擋著內容
      // 工具頁（計算、產生器、小遊戲）也不冒：泡泡會蓋住表單欄位與作答按鈕
      // 帳號分析、Haruki、助手這類長表單頁也不冒：泡泡會壓在說明文字或輸入列上
      // 活動類（榜線預測、排名表、日服現況）也不冒：泡泡正好壓在右側的分數欄
      const gridPage = () => this.DB_PAGES.includes(this.state.page) || ['event', 'evinfo', 'jpnow', 'rank', 'cardlib', 'art', 'skillmult', 'bonuscards', 'cos3d', 'collect', 'calc', 'deckpro', 'teampower', 'gachasim', 'plan', 'shop', 'b30', 'mystudio', 'namecard', 'stickers', 'wallpaper', 'sharezone', 'songcard', 'chart', 'chartsim', 'guesswho', 'guessjacket', 'guessmusic', 'profile', 'haruki', 'assistant', 'account', 'rate'].includes(this.state.page);
      if (!seen && !this.state.hpOpen) setTimeout(() => { if (!this.state.hpOpen && !this.state.guide && !gridPage()) { this.setState({ hpTip: true }); try { localStorage.setItem('sekai-hp-tip', '1'); } catch (e) {}
        const off = () => { window.removeEventListener('scroll', off); if (this.state.hpTip) this.setState({ hpTip: false }); }; setTimeout(() => window.addEventListener('scroll', off, { passive: true }), 400); setTimeout(off, 6000); } }, 6000);   // 6 秒沒理它也自己收起
    }).catch(() => {}), 2500));
    idle(() => this.loadSyslog());
    idle(() => this.loadDisc());
    const tutLoad = this._tutLoad = () => this._tutP || (this._tutP = import(scData('tutorial-data.js'))
      .then(m => { this.setState({ tutQA: m.TUT_QA || [], tutCats: m.TUT_CATS || [], tutDoc: m.TUT_DOC || '' }); this.tutMove(m.TUT_MOVED); })
      .catch(() => {}));
    if (lite && this._readUrl().page === 'tut') tutLoad(); else idle(tutLoad);
    this.mountFrames();
    /* runtime 會把 sc-if 分支裡的節點在「主元件更新之後」才插進 DOM（串流 placeholder
       的子渲染有自己的生命週期），那時 componentDidUpdate 已經跑完了 —— 所以再用
       MutationObserver 盯著新增的節點，每一批只跑一次。 */
    try {
      let pend = false;
      this._frameMO = new MutationObserver(() => {
        if (pend) return; pend = true;
        requestAnimationFrame(() => { pend = false; this.mountFrames(); });
      });
      this._frameMO.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}

    try {
      try { const L = JSON.parse(localStorage.getItem('sekai-layout') || 'null'); if (L && typeof L === 'object') this.setState({ layout: L }); } catch (e) {}
      let pid = localStorage.getItem(this.PID_KEY) || '';
      if (!/^\d+$/.test(pid)) pid = '';   // 會直接接進 API 網址：只認純數字（跟 bindPid 同一條規則），存壞或被改過的值當成沒綁
      const goal = +localStorage.getItem(this.GOAL_KEY) || 1000000;
      const cur = +localStorage.getItem(this.CUR_KEY) || 0;
      this.setState({ pid, goal, cur });
      if (pid) this.loadPlayer(pid);
    } catch (e) {}

    this.loadLive();
    // 每 60 秒更新即時排名：只在看得到排名的頁、而且分頁在前景時打；回到前景或進這些頁時資料超過 60 秒就先補一次
    this._live = setInterval(() => { if (!document.hidden && this.LIVE_PAGES.includes(this.state.page)) this.refreshLive(false); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this._liveCatchUp(); });
    // 倒數計時直接寫 DOM：每秒 setState 會讓 800 行 renderVals 全量重算，純浪費
    this._tick = setInterval(() => {
      // 分頁標題：開站那一次被執行環境把 <head> 還原成模板原文，這裡每秒對一次、不同就再寫
      try { const w0 = this._wantTitle, w = w0 && this._i18n ? this._i18n.tr(w0) : w0; if (w && document.title !== w) document.title = w; } catch (e) {}
      if (this._jnEnd && this._jnEnd > Date.now() && (this.state.page === 'jpnow' || (this.state.page === 'home' && this.SRV === 'jp'))) {
        const j = document.getElementById('jnCd'); const tj = this.dur(this._jnEnd - Date.now());
        if (j && j.textContent !== tj) j.textContent = tj;
        return;
      }
      if (this.state.page !== 'home' || !this._endMs || this._endMs <= Date.now()) return;
      const el = document.getElementById('liveCd');
      if (!el) return;
      const t = this.dur(this._endMs - Date.now());
      if (el.textContent !== t) el.textContent = t;
    }, 1000);
    this.wireCharts();
    this._key = e => {
      /* 彩蛋：上上下下左右左右 B A → 流星劃過、進入星圖 */
      const KONAMI = 'ArrowUp,ArrowUp,ArrowDown,ArrowDown,ArrowLeft,ArrowRight,ArrowLeft,ArrowRight,b,a';
      if (typeof e.key !== 'string') return;   // 瀏覽器自動填入表單時送出的 keydown 沒有 key，下面的 e.key.length 會丟錯
      if (!/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) this._egg = ((this._egg || []).concat(e.key.length === 1 ? e.key.toLowerCase() : e.key)).slice(-10);   // 修飾鍵不算，Shift+B／A 也能對上
      if ((this._egg || []).join(',') === KONAMI) { this._egg = []; e.preventDefault(); this.openStarmap(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.openCmd(); return; }
      if (e.key === 'Escape') this._closeAll();
      if (e.key === 'Tab') {   // 圖鑑詳情彈窗開著時 Tab 只在彈窗裡循環，不跑到背後的列表
        const dlg = document.getElementById('dbPickDlg') || document.getElementById('colPickDlg') || document.getElementById('songDlg') || document.getElementById('guideDlg') || document.getElementById('carGuideCard');   // 車隊頁的設定引導也一樣
        if (dlg) {
          const f = Array.from(dlg.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])')).filter(x => x.offsetParent !== null);
          if (f.length) { const i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
        }
      }
      if (e.key === '?' && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.setState(st => ({ kbHelp: !st.kbHelp })); }
      // 帶修飾鍵的不攔：Alt+←／⌘+← 是瀏覽器的上一頁，以前詳情開著時會被吃掉變成換上一張
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey && ((this.state.dbPick && this._dbNav) || this.state.songId) && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.state.dbPick ? this.dbPickStep(e.key === 'ArrowRight' ? 1 : -1) : this.songStep(e.key === 'ArrowRight' ? 1 : -1); }
      if (e.key === '/' && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.openCmd(); }
    };
    document.addEventListener('keydown', this._key);
    this._frameMsg = e => {
      const d = e && e.data;
      if (d && d.sekaiGoto) { const g = d.sekaiGoto; if (e.origin === location.origin && (this._isPage(g) || g === 'hubCom' || (typeof g === 'string' && (g === 'x_intro' || g === 'x_standby' || g === 'x_survey' || Object.prototype.hasOwnProperty.call(this.EXTERNAL || {}, g))))) this.go(g); return; }   // 小窗內連結 → 切到 app 內頁（不開新分頁）；只收認得的頁名與 x_ 專場（以前 x_ 開頭的任何名字、甚至陣列都放行）
      if (d && typeof d.sekaiScrollTo === 'number') {   // 內嵌引擎要外層捲到它的某一段（分享連結套用後捲到跑榜工作室）
        ['deckProFrame', 'shopFrame', 'b30Frame', 'planFrame', 'namecardFrame'].forEach(id => {
          const f = document.getElementById(id);
          if (f && f.contentWindow === e.source) {
            if (d.sekaiScrollTo === 0 && f.getBoundingClientRect().top >= 0) return;
            const pad = this._topH() + 14;   // 頁首（含語言提示列）底緣再留 14px
            try { window.scrollTo({ top: f.getBoundingClientRect().top + window.scrollY + d.sekaiScrollTo - pad, behavior: 'smooth' }); } catch (err) { window.scrollTo(0, f.offsetTop + d.sekaiScrollTo - pad); }
          }
        });
        return;
      }
      if (d && typeof d.sekaiToast === 'string') {   // 存石規劃、名片拼圖、豆森工作室內嵌時的提示：框跟內容一樣高，在框裡顯示會落在頁底
        if (['planFrame', 'namecardFrame', 'mystudioFrame'].some(id => { const f = document.getElementById(id); return f && f.contentWindow === e.source; })) this._toast(d.sekaiToast.slice(0, 80), 2200); return;
      }
      if (!d || typeof d.sekaiCalcHeight !== 'number') return;
      // gachaSimFrame 也要跟著內容長高，否則十連的第二排會被固定高度切掉
      ['deckProFrame', 'miniStudioFrame', 'deckInfoFrame', 'shopFrame', 'b30Frame', 'mystudioFrame', 'planFrame', 'namecardFrame'].forEach(id => {
        const f = document.getElementById(id);
        if (f && f.contentWindow === e.source) d.sekaiReady && (f.dataset.ok = 1), f.dataset.sized = 1, f.style.height = Math.max(['deckProFrame', 'shopFrame', 'b30Frame', 'mystudioFrame', 'planFrame', 'namecardFrame'].includes(id) ? 560 : 260, d.sekaiCalcHeight + 8) + 'px';
      });
    };
    window.addEventListener('message', this._frameMsg);
    /* 進階計算的 iframe 不能自己捲，裡面的分頁列 sticky 沒效：外層捲動時告訴它頂端被頁首蓋住多少，讓分頁列跟著往下 */
    this._frameScroll = () => {
      if (this._fsRaf || (this.state.page !== 'deckpro' && this.state.page !== 'b30')) return;
      this._fsRaf = requestAnimationFrame(() => {
        this._fsRaf = 0;
        const f = document.getElementById(this.state.page === 'b30' ? 'b30Frame' : 'deckProFrame'); if (!f || !f.contentWindow) return;
        const hh = this._topH();
        try { f.contentWindow.postMessage({ sekaiViewTop: Math.round(hh - f.getBoundingClientRect().top) }, '*'); } catch (e) {}
      });
    };
    window.addEventListener('scroll', this._frameScroll, { passive: true });
  }
  componentDidUpdate() { if (this._dock) this._dock.tick(); this.applyProps(); this._dlgFocus(); this.mountFrames(); this.usageTick(); this._syncReloadFab(); this._ovSync(); this._syncUrl(); this._nativeSync(); this._modalSide(); this._histTick(); this.dvTick(); if (this.state.page === 'distrib') this.dvDraw(); if (this.state.page === 'wl3pow' || this.state.page === 'wl3' || this.state.page === 'calc') this._chipCenter(); if (this.state.gachaGid && !this.state.gachaPk && !this.state.gachaPkErr) { this.loadGachaPk(); if (!this.state.rateErr) this.loadCards(); } }   // 卡片索引失敗過就不在這裡自動重抓：loadCards 失敗會 setState，又回到這裡再叫一次，PU 資料還沒到之前會一直重抓停不下來
  /* 視窗開著時鎖住背景捲動（手機上滑視窗不會連底下頁面一起捲）；「顯示更多」捲到底自動按 */
  _modalSide() {
    const s = this.state;
    /* 全部功能選單（對話框）：打開時焦點移到第一個項目，關掉時回到原本按的那顆 */
    if (s.sheet && !this._sheetWas) { this._sheetWas = true; this._sheetPrev = document.activeElement; setTimeout(() => { try { const b = document.querySelector('.more-sheet [data-p]'); if (b) b.focus({ preventScroll: true }); } catch (e) {} }, 60); }
    else if (!s.sheet && this._sheetWas) { this._sheetWas = false; const p = this._sheetPrev; this._sheetPrev = null; try { if (p && p.isConnected) p.focus({ preventScroll: true }); } catch (e) {} }
    if (this._focusPage && this._focusPage === s.page && !s.dbLoad) {
      this._focusPage = null;
      try { const i = document.querySelector('input[placeholder^="搜尋"]'); if (i && (!document.activeElement || document.activeElement === document.body)) i.focus({ preventScroll: true }); } catch (e) {}
    }
    const open = !!(s.dbPick || s.colPick || s.songId || s.gachaGid || s.deckPid || s.detail || s.cmdk || s.kbHelp || s.homeCfg || s.guide || (s.sheet && s.mobile));
    if (open !== this._locked) { this._locked = open; try { document.body.style.overflow = open ? 'hidden' : ''; } catch (e) {} }
    try {
      const btn = document.getElementById('dbMoreBtn');
      if (btn && btn !== this._moreEl) {
        if (this._moreIO) this._moreIO.disconnect();
        this._moreEl = btn;
        if ('IntersectionObserver' in window) { this._moreIO = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { this._moreIO.disconnect(); this._moreEl = null; this.setState(st => ({ dbN: (st.dbN || 48) + 48 })); } }, { rootMargin: '200px' }); this._moreIO.observe(btn); }
      } else if (!btn && this._moreEl) { if (this._moreIO) this._moreIO.disconnect(); this._moreEl = null; }
    } catch (e) {}
  }
  /* 全域錯誤：以前出錯只會整頁沒反應。JS 例外提示一次，短時間連續出錯就掛上「重新整理」列。 */
  _initErrorGuard() {
    if (this._errGuard) return; this._errGuard = true;
    let n = 0, last = 0, toastAt = 0;
    const hit = (msg, loud) => {
      const t = Date.now(); n = (t - last < 15000) ? n + 1 : 1; last = t;
      if (n >= 3) { this.setState({ errBar: true }); return; }
      if (loud && t - toastAt > 15000) { toastAt = t; this._toast('發生錯誤：' + String(msg || '未知').slice(0, 70)); }
    };
    window.addEventListener('error', e => {
      hit(e && e.message, true);
      const f = e && e.filename ? ' @ ' + String(e.filename).split('/').pop().split('?')[0] + ':' + (e.lineno || 0) : '';
      this.teleErr(String((e && e.message) || '未知錯誤') + f);
    });
    window.addEventListener('unhandledrejection', e => {
      const r = e && e.reason; hit((r && r.message) || String(r || ''), false);
      this.teleErr('unhandled: ' + ((r && r.message) || String(r || '')));
    });
  }

  /* 匿名使用統計與錯誤回報（Worker 的 /t，worker/src/telemetry.js）。
     只送：頁面 id、手機／桌機、第一頁的來源主機名、介面語言、伺服器、程式版本戳、錯誤訊息。
     不用 cookie、不送 IP（伺服器用當天的雜湊辨識訪客，隔天就換）；瀏覽器開了「不要追蹤」／GPC、
     設定頁關掉、自動化瀏覽器、本機開發一律不送。關分頁那一刻用 sendBeacon 送出佇列。 */
  _teleOn() {
    try { if (localStorage.getItem('sekai-tele') === '0') return false; } catch (e) {}
    try {
      if (navigator.doNotTrack === '1' || navigator.globalPrivacyControl || navigator.webdriver) return false;
      if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return false;
      if (window.name === 'sekai-offrec') return false;   // 「下載整個圖鑑」在畫面外開的 iframe（js/offdex.js）不算瀏覽
    } catch (e) {}
    return true;
  }
  /* ===== 玩家榜線回報（群眾榜線；Worker 的 /contrib） =====
     官方只給 T100～T50000 那十幾條榜線，中間每一個名次只有站在那裡的玩家自己知道。綁定 Player ID 的玩家在站上看榜時，
     把自己的名次與分數匿名送上去（每 30 分鐘一筆），人一多就補出前百以外的整條曲線。只送期數、名次、分數；
     ID 只在 Worker 端雜湊成 12 碼用來辨識「同一個人」。設定頁可關（sekai-contrib = '0'）；自動化瀏覽器與本機不送。 */
  _contribOn() {
    try { if (localStorage.getItem('sekai-contrib') === '0') return false; } catch (e) {}
    try { if (navigator.webdriver || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return false; } catch (e) {}
    return true;
  }
  contribPush() {
    try {
      if (!this._contribOn()) return;
      const s = this.state, pd = s.pdata || {}, ev = this.eventOf(s.live);
      const pid = String(s.pid || '').trim();
      if (!/^\d{4,24}$/.test(pid) || !ev.id || !(pd.myRank > 0) || !(pd.myScore > 0)) return;
      const en = new Date(ev.aggregate_at || ev.closed_at || 0).getTime();
      if (en && Date.now() > en + 3600e3) return;   // 結算超過一小時的不再送（分數不會再動）
      const key = 'sekai-contrib-at', now = Date.now(), k = this.SRV + ':' + ev.id;
      let at = {}; try { at = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
      if (at[k] && now - at[k] < 30 * 60000) return;
      try { localStorage.setItem(key, JSON.stringify({ [k]: now })); } catch (e) {}   // 只留目前這一期
      const body = JSON.stringify({ ev: +ev.id, srv: this.SRV === 'jp' ? 'jp' : 'tw', pid, rank: Math.round(+pd.myRank), score: Math.round(+pd.myScore) });
      /* 沒送成（斷線、逾時、5xx、429）：以前時間戳已經先寫了，這 30 分鐘就白白不送；改成 5 分鐘後再試一次。加逾時：連線卡住時不要一直掛著 */
      const undo = () => { try { localStorage.setItem(key, JSON.stringify({ [k]: now - 25 * 60000 })); } catch (e) {} };
      this.fetchT(this.GAMES_API + '/contrib', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }, 10000)
        .then(r => { if (r.ok) { this._contribSentAt = now; this.setState({ contribV: (this.state.contribV || 0) + 1 }); } else if (r.status >= 500 || r.status === 429) undo(); }).catch(undo);
    } catch (e) {}
  }
  /* 這一期大家回報的點（每人最新一筆）；60 秒內不重抓 */
  loadContrib(force) {
    const ev = this.eventOf(this.state.live);
    if (!ev.id) return Promise.resolve(null);
    const k = this.SRV + ':' + ev.id, now = Date.now();
    if (!force && this._contribKey === k && now - (this._contribAt || 0) < 60000) return Promise.resolve(this.state.contrib);
    this._contribAt = now; this._contribKey = k;
    /* 加逾時；回來的形狀不對（latest 不是陣列）當失敗，不然 contribEstimate 在 render 裡 .filter 會丟例外。
       同一期已經拿到過的，這次重抓失敗就留著上一份（以前每分鐘輪詢失敗一次，整塊就閃成「暫時拿不到」） */
    return this.fetchT(this.GAMES_API + '/contrib?ev=' + encodeURIComponent(ev.id) + '&srv=' + (this.SRV === 'jp' ? 'jp' : 'tw'), { headers: { Accept: 'application/json' } }, 10000)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => { if (!d || typeof d !== 'object' || !Array.isArray(d.latest)) throw new Error('shape'); if (this._contribKey === k) { this._contribOk = k; this.setState({ contrib: d }); } return d; })
      .catch(() => { const keep = this._contribOk === k; if (this._contribKey === k && !keep) this.setState({ contrib: null }); return keep ? this.state.contrib : null; });
  }
  /* 群眾榜線：官方段位當錨點，玩家回報的點（最近 3 小時、分數要落在所在段位區間內，不然是舊的或錯的）補中間；
     目標名次在相鄰兩個錨點之間用 log(名次) 線性內插。回 { rows: [{ rank, score, n }], used, stale } */
  contribEstimate(tiers, latest, now) {
    const T = (tiers || []).filter(t => t.rank > 0 && t.score > 0).slice().sort((a, b) => a.rank - b.rank);
    if (T.length < 2) return { rows: [], used: 0, stale: 0 };
    const fresh = (latest || []).filter(p => p && p[0] > 0 && p[1] > 0 && now / 1000 - p[2] < 3 * 3600);
    const bracket = r => { for (let i = 0; i < T.length - 1; i++) if (r > T[i].rank && r < T[i + 1].rank) return i; return -1; };
    const okPts = fresh.filter(p => {
      const r = p[0], sc = p[1];
      if (r <= T[0].rank) return sc >= T[0].score;
      if (r >= T[T.length - 1].rank) return sc <= T[T.length - 1].score;
      const i = bracket(r);
      return i < 0 ? false : (sc <= T[i].score && sc >= T[i + 1].score);
    });
    const anchors = T.map(t => ({ r: t.rank, s: t.score })).concat(okPts.map(p => ({ r: p[0], s: p[1] }))).sort((a, b) => a.r - b.r);
    const targets = [150, 200, 300, 400, 700, 1500, 3000, 7000, 15000, 30000].filter(x => !T.some(t => t.rank === x) && x > T[0].rank && x < T[T.length - 1].rank);
    const rows = targets.map(x => {
      let lo = null, hi = null;
      for (const a of anchors) { if (a.r <= x) lo = a; if (a.r >= x) { hi = a; break; } }
      if (!lo || !hi) return null;
      const f = hi.r === lo.r ? 0 : (Math.log(x) - Math.log(lo.r)) / (Math.log(hi.r) - Math.log(lo.r));
      const bi = bracket(x), n = bi < 0 ? 0 : okPts.filter(p => p[0] > T[bi].rank && p[0] < T[bi + 1].rank).length;
      return { rank: x, score: Math.round(lo.s + (hi.s - lo.s) * f), n };
    }).filter(Boolean);
    return { rows, used: okPts.length, stale: fresh.length - okPts.length };
  }
  contribVals(s) {
    const d = s.contrib, on = this._contribOn(), pid = s.pid, pd = s.pdata || {};
    const out = { ctHas: !!(d && d.players), ctNone: !!(d && !d.players), ctErr: d === null, ctRows: [], ctPts: [], ctHasRows: false };
    let off = false; try { off = localStorage.getItem('sekai-contrib') === '0'; } catch (e) {}
    out.ctMine = !on ? (off ? '你已關閉回報。' : '這個環境不送回報（自動化瀏覽器或本機）。') : !pid ? '綁定玩家 ID 後，你看榜時會自動回報一筆（每 30 分鐘一次）。' : !(pd.myRank > 0) ? '還沒拿到你的名次，拿到就會自動回報。'
      : (this._contribSentAt ? '已回報你的 #' + this.n(pd.myRank) + '（' + this.ago(this._contribSentAt) + '）。' : '看榜時會自動回報你的 #' + this.n(pd.myRank) + '。');
    if (!out.ctHas) return out;
    const now = Date.now(), est = this.contribEstimate(this.bordersOf(s.borders), d.latest, now);
    out.ctPlayers = this.n(d.players); out.ctN = this.n(d.n); out.ctHour = this.n(d.hour);
    out.ctRows = est.rows.map(r => ({ rank: this.tier(r.rank), score: this.n(r.score), n: r.n ? r.n + ' 筆回報' : '只有官方線內插', color: r.n ? 'var(--ink)' : 'var(--text-3)' }));
    out.ctHasRows = est.rows.length > 0;
    out.ctNote = '最近 3 小時有效回報 ' + est.used + ' 筆' + (est.stale ? '、略過 ' + est.stale + ' 筆（太舊或分數跟所在段位對不上）' : '') + '；估計值是相鄰兩個點之間照名次的對數內插，點越多越準。';
    out.ctPts = (d.latest || []).slice(0, 60).map(p => ({ rank: '#' + this.n(p[0]), score: this.n(p[1]), ago: this.ago(p[2] * 1000) }));
    return out;
  }
  _teleInit() {
    this._teleQ = [];
    const flush = () => this._teleFlush();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  }
  _teleVer() {
    if (this._teleV != null) return this._teleV;
    let v = '';
    try { const sc = document.querySelector('script[src*="app.min.js"],script[src*="app.js"]'); const m = /[?&]v=([a-z0-9]+)/i.exec((sc && sc.getAttribute('src')) || ''); v = m ? m[1] : ''; } catch (e) {}
    return (this._teleV = v);
  }
  teleTrack(k, extra) {
    if (!this._teleQ || !this._teleOn()) return;
    const e = Object.assign({ k, p: this.state.page, d: this.state.mobile ? 'm' : 'd', l: this.state.lang || 'zh-TW', s: this.SRV, v: this._teleVer() }, extra || {});
    if (k === 'pv') {
      if (e.p === this._teleLastPv) return;   // 同一頁重複進（返回鍵、同頁 go）不算第二次
      this._teleLastPv = e.p;
      if (!this._teleRef) { this._teleRef = 1; e.r = document.referrer || ''; }   // 來源只在第一頁有意義
    }
    this._teleQ.push(e);
    if (this._teleQ.length >= 20) this._teleFlush();
    else if (!this._teleT) this._teleT = setTimeout(() => { this._teleT = null; this._teleFlush(); }, 4000);
  }
  /* 錯誤：同一則訊息一分鐘內只送一次；kind 'dat' 是資料載入失敗（API、資料檔） */
  teleErr(msg, kind) {
    const m = String(msg || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    if (!m) return;
    const t = Date.now(); this._teleSeen = this._teleSeen || {};
    if (this._teleSeen[m] && t - this._teleSeen[m] < 60000) return;
    this._teleSeen[m] = t;
    this.teleTrack(kind === 'dat' ? 'dat' : 'err', { m });
  }
  _teleFlush() {
    if (!this._teleQ || !this._teleQ.length) return;
    if (this._teleT) { clearTimeout(this._teleT); this._teleT = null; }
    const body = JSON.stringify({ v: 1, e: this._teleQ.splice(0, 20) }), url = this.GAMES_API + '/t';
    try {
      // text/plain：不觸發 preflight；sendBeacon 在關分頁時也送得出去
      if (!(navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' })))) {
        fetch(url, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {});
      }
    } catch (e) {}
    if (this._teleQ.length) this._teleT = setTimeout(() => { this._teleT = null; this._teleFlush(); }, 1000);
  }
  /* 亮色底配深字、暗色底配白字：白字壓在遊戲的亮黃、亮綠上對比只有 2 左右，深色模式尤其看不清 */
  /* 首頁小標籤（今日摘要、遊戲公告）的配色：同一種資訊同一色，底與字用色票 --tag-*（深色模式會跟著換） */
  tagTone(n) {
    const c = { 公告: 'blue', 活動: 'magenta', 跑榜: 'magenta', 招募: 'violet', 卡池: 'violet', 生日: 'violet', 樂曲: 'cyan', 新曲: 'cyan', 企劃: 'orange', 登入: 'orange', 更新: 'green', 豆森: 'green', 應援: 'green', 問題: 'red' }[n] || 'neutral';
    return { tagBg: 'var(--tag-' + c + '-bg)', tagFg: 'var(--tag-' + c + '-fg)' };
  }
  fgOn(c) {
    const str = String(c || '').trim(); let r, g, b;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str);
    // txt() 混過 --ink 的底色：淺色主題混成深色、深色主題混成淺色，字色跟著卡片底色走（淺色白字、深色深字）
    if (/^(light-dark|color-mix)\(.*var\(--ink\)\)+$/.test(str)) return 'var(--card)';
    if (str === 'var(--text-3)') return 'var(--card)';   // 灰底標籤：深色主題的 --text-3 是淺灰，白字看不清
    if (m) { let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join(''); r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
    else { const k = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(str); if (!k) return '#fff'; r = +k[1]; g = +k[2]; b = +k[3]; }
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return (0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)) > 0.215 ? '#0b0f1f' : '#fff';   // 0.215 是白字與深字對比相等的亮度；深字用近黑（#1b2140 在粉紅、紫這類中亮度色上只有 4.4:1）
  }
  /* 遊戲屬性色、技能分類色這些拿來當「文字」太淺（可愛粉在白底對比只有 2.4）：
     混一點 --ink 進去——淺色主題的 ink 是深藍，深色主題是近白，所以同一個寫法在兩個主題都會往可讀的方向走。
     越淺的顏色混越多。回傳的是 color-mix() 字串，只能給 CSS 用，不能給 canvas。
     深色主題反過來：越「深」的顏色要混越多近白的 ink（判定強化的深藍 #1565c0 以前在深色卡片上只有 3.6:1），
     所以用 light-dark() 各給一個比例；兩個主題、全部技能／屬性／團體色在卡片底上都到 4.5:1。 */
  txt(c) {
    const str = String(c || '').trim();
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(str)) return str;
    let h = str.slice(1); if (h.length === 3) h = h.split('').map(x => x + x).join('');
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * f(parseInt(h.slice(0, 2), 16)) + 0.7152 * f(parseInt(h.slice(2, 4), 16)) + 0.0722 * f(parseInt(h.slice(4, 6), 16));
    const k = L > 0.5 ? 34 : L > 0.3 ? 48 : L > 0.15 ? 66 : 84;
    const kd = L > 0.5 ? 88 : L > 0.3 ? 78 : L > 0.15 ? 62 : 44;
    return 'light-dark(color-mix(in oklab,' + str + ' ' + k + '%,var(--ink)),color-mix(in oklab,' + str + ' ' + kd + '%,var(--ink)))';
  }
  /* 手機的日曆議程：本月每天「開始」的卡池；點一列等於點那一天 */
  calAgenda() {
    const s = this.state;   // 桌機也列（以前只有手機有，桌機看不到「本月開始的卡池」）
    const W = ['日', '一', '二', '三', '四', '五', '六'], out = [], last = new Date(s.calY, s.calM + 1, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const day = new Date(s.calY, s.calM, d), t = day.getTime();
      const items = this._gachaSpans().filter(x => x[1] !== null && x[1] === t).map(x => x[0]).map(g => { const tn = this.tone(g.t); return { n: this.gn(g.n), t: tn.label, bg: tn.bg, fg: tn.fg }; });
      if (items.length) out.push({ key: s.calY + '-' + (s.calM + 1) + '-' + d, day: (s.calM + 1) + '/' + d, w: '週' + W[day.getDay()], items, on: s.daySel === (s.calY + '-' + (s.calM + 1) + '-' + d) });
    }
    return out;
  }
  /* 頁首高度；語言提示橫條固定在頁首下方時一併算進去（固定列與捲動定位用） */
  _topH() {
    const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 58, l = document.querySelector('.lang-hint');
    return h + (l && getComputedStyle(l).position === 'fixed' ? l.offsetHeight : 0);
  }
  /* iPad 加到主畫面、以視窗顯示時，系統的三顆控制鈕直接蓋在頁面左上角，safe-area 不含它：判斷出來就讓頁首（≤900px）或側欄讓開。
     打字時不重判：鍵盤會讓高度變小。app.html 開頭有同一段，第一次繪製前先判一次；要改兩邊一起改 */
  _winCtl() {
    const a = document.activeElement;
    if (document.body.classList.contains('kb-open') || (a && /^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName))) return;
    const f = window.scWinCtl, r = document.documentElement; if (!f) return;
    const on = f(); if (on !== r.classList.contains('win-ctl')) { r.classList.toggle('win-ctl', on); this._measureHead(); }
  }
  _measureHead() {
    try { const h = document.querySelector('.app-head'); if (h) document.documentElement.style.setProperty('--head-h', Math.round(h.getBoundingClientRect().height) + 'px'); } catch (e) {}
  }
  /* 圖鑑詳情彈窗的焦點：打開時移到關閉鈕（鍵盤／報讀器才進得去），關掉後回到原本點的那張卡；Tab 在彈窗內循環（_key） */
  _dlgFocus() {
    const dlg = document.getElementById('dbPickDlg') || document.getElementById('colPickDlg') || document.getElementById('songDlg') || document.getElementById('guideDlg');   // 收集室的貼圖／稱號詳情、歌曲詳情也一樣
    if (dlg && !this._dlgOn) {
      this._dlgOn = true; const a = document.activeElement;
      this._dlgRet = a && a !== document.body && !dlg.contains(a) ? a : null;
      const pk = this.state.dbPick, cp = this.state.colPick, sg = this.state.songId; this._dlgRetSel = (pk ? '[data-kind="' + pk.kind + '"][data-id="' + pk.id + '"]' : cp ? '[data-id="' + cp.id + '"]' : sg ? '[data-id="' + sg + '"]' : '') + ':is([role="button"],button)';
      requestAnimationFrame(() => { const x = dlg.querySelector('.db-pick-x'); if (x && !dlg.contains(document.activeElement)) x.focus({ preventScroll: true }); });
    } else if (!dlg && this._dlgOn) {
      this._dlgOn = false; let r = this._dlgRet; this._dlgRet = null;
      if (!r || !r.isConnected) { try { r = this._dlgRetSel ? document.querySelector(this._dlgRetSel) : null; } catch (e) { r = null; } }   // 列表重繪過：照原本那筆的 data-id 找回來。id 可能來自網址（?pick=），帶引號時選擇器不合法會丟例外
      if (r && r.focus && (!document.activeElement || document.activeElement === document.body)) { try { r.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  _closeAll() {
    if (this.state.standby && this._sb) { this._sb.close(); return; }   // 返回鍵／Esc 先離開待機畫面
    if (this.state.hpOpen && typeof this.hpToggle === 'function') { this.hpToggle(false); return; }   // Esc 先關客服視窗，其他開著的東西下一次再關
    if (this.state.srvMenu) this.setState({ srvMenu: false });
    if (this.state.carGuide && typeof this.carGuideClose === 'function') this.carGuideClose(false);   // 要走 carGuideClose：它還會拆監聽、擋掉還在飛的量測
    this.setState({ cmdk: false, sheet: false, dbPick: null, colPick: null, clPick: null, smPick: null, kbHelp: false, detail: null, deckPid: null, gachaGid: null, songId: null, homeCfg: false, guide: null, carPop: null, carTagMgr: false, carGuildOpen: false });   // 車隊頁的「切換車隊」清單也跟著 Esc 收起來
  }
  /* 手機手勢：底部抽屜下滑關閉、左右滑切上下一筆；排行榜頁頂端下拉重新載入；螢幕鍵盤打開時收起 Dock。
     全部掛在 document 上一次，靠 e.target 判斷落在哪裡，不用逐個元素綁。 */
  _mobileGestures() {
    if (this._gest) return; this._gest = true;
    const isM = () => !!this.state.mobile;
    const isField = el => el && /^(input|textarea|select)$/i.test(el.tagName) && !/checkbox|radio|range/.test(el.type || '');
    // 焦點在內嵌頁（同網域 iframe）裡的輸入框時，父頁的 document.activeElement 只會是那個 iframe
    const deepField = () => { const a = document.activeElement; if (isField(a)) return true; if (a && a.tagName === 'IFRAME') { try { return isField(a.contentDocument.activeElement); } catch (e) {} } return false; };
    document.addEventListener('focusin', e => { if (isM() && isField(e.target)) document.body.classList.add('kb-open'); });
    document.addEventListener('focusout', () => setTimeout(() => { if (!deepField()) document.body.classList.remove('kb-open'); }, 80));
    /* 計算器類分頁（存石規劃、帳號分析、儲值分析、B30、進階計算器、豆森工作室、名片、首頁的跑榜最佳化）是內嵌頁。
       iPhone 在內嵌頁打字時父頁收不到 focusin／focusout：底部導覽列不會收起來，浮在鍵盤上面；收鍵盤後 _vvGuard
       也不知道剛打完字，畫面沒歸位時要等很久才補。iframe 每次載入時在裡面掛監聽，轉成父頁的 kb-open 與 sc-kb-close。 */
    document.addEventListener('load', e => {
      const f = e.target; if (!f || f.tagName !== 'IFRAME') return;
      let d = null; try { d = f.contentDocument; } catch (er) {} if (!d) return;
      d.addEventListener('focusin', ev => { if (isM() && isField(ev.target)) document.body.classList.add('kb-open'); });
      d.addEventListener('focusout', ev => {
        if (!isField(ev.target)) return;
        try { window.dispatchEvent(new Event('sc-kb-close')); } catch (er) {}
        setTimeout(() => { if (!deepField()) document.body.classList.remove('kb-open'); }, 80);
      });
    }, true);
    let t0 = null;
    document.addEventListener('touchstart', e => {
      if (t0 && t0.lp) clearTimeout(t0.lp);   // 第二根手指放上來（雙指縮放）以前只把 t0 清掉、長按的計時器還在跑：550ms 後照樣把歌加進清單
      if (!isM() || e.touches.length !== 1) { t0 = null; return; }
      const t = e.touches[0], el = e.target && e.target.closest ? e.target.closest('.modal') : null;
      t0 = { x: t.clientX, y: t.clientY, modal: el, top: (window.scrollY || 0) <= 0, ptr: false };
      // 長按歌曲列 550ms → 加入播放清單（等同按 ＋），有震動就震一下
      const row = e.target && e.target.closest ? e.target.closest('.song-row') : null;
      if (row) t0.lp = setTimeout(() => { const b = row.querySelector('button[data-id]'); if (b) { this._haptic(12); b.click(); } t0 = null; }, 550);
      // 長按底部欄（任何位置）450ms → 叫出完整功能選單；放開時那一下點擊吃掉，免得順便換頁或把選單關掉
      const dock = e.target && e.target.closest ? e.target.closest('.dock-bar') : null;
      if (dock) t0.lp = setTimeout(() => { t0 = null; this._dockEat = Date.now(); this._haptic(15); this.setState({ sheet: true, cmdk: false }); }, 450);
    }, { passive: true });
    document.addEventListener('click', e => { if (this._dockEat && Date.now() - this._dockEat < 900 && !(e.target && e.target.closest && e.target.closest('#scHap'))) { this._dockEat = 0; e.preventDefault(); e.stopPropagation(); } }, true);
    document.addEventListener('contextmenu', e => { if (e.target && e.target.closest && e.target.closest('.dock-bar')) e.preventDefault(); });
    document.addEventListener('touchmove', e => {
      if (!t0) return;
      const dy = e.touches[0].clientY - t0.y;
      if (t0.lp && (Math.abs(dy) > 10 || Math.abs(e.touches[0].clientX - t0.x) > 10)) { clearTimeout(t0.lp); t0.lp = null; }
      if (t0.modal) return;
      if (this.state.page === 'rank' && t0.top && dy > 70 && !t0.ptr) { t0.ptr = true; this._toast('放開重新載入排名'); }
    }, { passive: true });
    document.addEventListener('touchcancel', () => { if (t0 && t0.lp) clearTimeout(t0.lp); t0 = null; }, { passive: true });   // 系統手勢打斷觸控時沒有 touchend，長按計時器要自己收
    document.addEventListener('touchend', e => {
      if (!t0) return;
      const st = t0; t0 = null; if (st.lp) clearTimeout(st.lp);
      const t = e.changedTouches[0], dx = t.clientX - st.x, dy = t.clientY - st.y, s = this.state;
      if (st.modal) {
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5 && s.dbPick) this.dbPickStep(dx < 0 ? 1 : -1);
        else if (dy > 90 && dy > Math.abs(dx) * 1.5 && st.modal.scrollTop <= 0) this._closeAll();
        return;
      }
      if (st.ptr && s.page === 'rank' && !s.refreshing) this.refreshLive(true);
    }, { passive: true });
  }
  /* 歌曲詳情的上一首／下一首：照歌曲清單目前的篩選與排序（renderVals 記在 _songNav） */
  songStep(dir) {
    const L = this._songNav || [], i = L.indexOf(this.state.songId), j = i + dir;
    if (i >= 0 && j >= 0 && j < L.length) this.setState({ songId: L[j] });
  }
  dbPickStep(dir) {
    const nav = this._dbNav, pk = this.state.dbPick; if (!nav || !pk || nav.kind !== pk.kind) return;
    const i = nav.ids.indexOf(pk.id); if (i < 0) return;
    const j = i + dir; if (j < 0 || j >= nav.ids.length) return;
    this.setState({ dbPick: { kind: pk.kind, id: nav.ids[j] } });
  }
  /* 切到「我的帳號」時重抓用量 —— 助手用過之後數字才會是新的。只在換頁那一刻抓一次。 */
  usageTick() {
    const p = this.state.page;
    if (p === this._usagePage) return;
    this._usagePage = p;
    if (p === 'account' && this.state.me && this.state.me.status === 'approved') this.loadUsage();
  }
  /* iframe 的 src 不寫在模板裡，改成 data-src、渲染後再由這裡填入。
     （名字不能叫 syncFrames —— 下面已經有一個同名方法在做主題色同步，
     class 裡後定義的會蓋掉先定義的，第一版就是這樣被蓋掉、整個沒跑。）
     原因量過：冷啟動時模板會先整份渲染一次（所有 sc-if 分支都在），
     13 個 iframe 的 src 一寫上去瀏覽器就全部去抓 —— 首頁只需要跑榜小窗一個，
     另外 11 個（計算器、儲值、B30、卡片技能庫…）各抓了 index.html 並開始啟動
     500 KB 的引擎，然後才被拆掉；連 {{ deckSrc }} 這種還沒綁值的字面文字也被當
     網址抓成 404。改成進到那一頁、元素真的在 DOM 裡才給 src，就只載用到的。
     已經有 src 的不動，所以切頁回來不會重載。 */
  mountFrames() {
    document.querySelectorAll('iframe[data-src]').forEach(f => {
      const want = f.getAttribute('data-src') || '';
      if (!want || want.indexOf('{{') >= 0) return;          // 還沒綁值就先不動
      if (f.getAttribute('src') !== want) f.setAttribute('src', want);
    });
  }
  componentWillUnmount() {
    window.removeEventListener('popstate', this._pop);
    if (this._frameMO) { try { this._frameMO.disconnect(); } catch (e) {} }
    clearInterval(this._live); clearInterval(this._tick);
    if (this._imgMo) { this._imgMo.disconnect(); this._imgMo = null; }
    document.removeEventListener('keydown', this._key);
    window.removeEventListener('message', this._frameMsg);
  }
  applyProps() {
    const r = document.documentElement;
    // 不要用 inline 設 --accent：inline 優先權高於樣式表，會同時蓋掉
    // 深色模式的提亮值與 :root.tone-* 的配色（曾造成深色下強調色仍是淺色值）
    r.style.removeProperty('--accent');
    r.style.setProperty('--anim', this.props.motion === 'subtle' ? '.01s' : '.5s');
  }

  /* ---------- 工具 ---------- */
  n(v) { return this._comma(Math.round(+v || 0)); }
  _comma(x) {   // 整數加千分位，跟 toLocaleString('en-US') 一樣的結果，快很多
    if (!isFinite(x)) return x.toLocaleString('en-US');
    const neg = x < 0, t = String(neg ? -x : x);
    if (t.length < 4 || /e/.test(t)) return neg && !/e/.test(t) ? '-' + t : (/e/.test(t) ? x.toLocaleString('en-US') : t);
    let o = '', i = t.length % 3 || 3;
    o = t.slice(0, i);
    for (; i < t.length; i += 3) o += ',' + t.slice(i, i + 3);
    return (neg ? '-' : '') + o;
  }
  /* 「萬」短格式：一律一位小數、無條件捨去（4,737,561 → 473.7萬，跟遊戲內一樣不進位），一億以上改「億」兩位小數；英文用 K／M、日文用「万／億」。
     u 是單位（'/h'）：帶單位的值是 0 就顯示「—」，不寫「0/h」 */
  short(v, u) {
    v = Math.round(+v || 0); if (u && !v) return '—';
    const a = Math.abs(v), L = this.state.lang, g = v < 0 ? '-' : '';
    return (a < 1e4 ? this._comma(v) : L === 'en' ? g + (a < 1e6 ? (Math.floor(a / 100) / 10).toFixed(1) + 'K' : (Math.floor(a / 1e5) / 10).toFixed(1) + 'M')
      : a >= 1e8 ? g + (Math.floor(a / 1e6) / 100).toFixed(2) + (L === 'ja' ? '億' : '億')   // 一億以上寫「3.33億」：「33,393.0萬」太寬，窄螢幕會撐出版面
      : g + this._comma(Math.floor(a / 1e4)) + '.' + Math.floor(a / 1e3) % 10 + (L === 'ja' ? '万' : '萬')) + (u || '');
  }
  /* 卡池名的中文排版：方括號後、中文與數字之間空一格（「[日野森雫] 生日池 2026」）。只在繁中介面改，英日介面要拿原名去對遊戲名稱詞典 */
  /* 中文卡池名正規化（tools/build-gacha-pickups.py 的 zh_name 同一套，資料檔已經過一次，這裡防人工表新加的列）：
     簡體轉繁體（S2T 常見字表）、「穂」改「穗」、【】改遊戲內的 []、中文後面的半形括號改全形。有假名的日文原名照舊 */
  // 簡→繁對照（兩兩一組：簡、繁；最後一組是日文漢字「穂」→「穗」）。寫成正規式常值只拿 source：介面翻譯的字串掃描不會把它當成要翻的字
  S2T = /欢歡来來员員选選择擇个個们們为為这這时時间間动動乐樂团團礼禮纪紀会會场場复復满滿开開发發对對环環战戰声聲队隊际際组組级級经經验驗请請让讓说說语語读讀写寫词詞刚剛还還没沒虽雖从從热熱门門单單买買卖賣岁歲节節庆慶运運势勢钟鐘终終给給绝絕专專属屬优優华華丽麗梦夢镜鏡铃鈴连連绘繪飞飛风風长長东東车車问問闻聞听聽见見观觀现現实實宝寶贝貝贵貴红紅绿綠蓝藍黄黃轻輕传傳达達远遠进進过過园園岛島线線条條页頁题題颜顏预預顶頂顺順须須领領头頭穂穗/.source;
  gNorm(n) {
    if (!n || /[\u3040-\u30ff]/.test(n)) return n;
    const m = this.S2T;
    return String(n).replace(/[^\x00-\u33ff]/g, c => { const i = m.indexOf(c); return i < 0 || i % 2 ? c : m[i + 1]; }).replace(/【/g, '[').replace(/】/g, ']').replace(/([\u3400-\u9fff])\(([^()]*)\)/g, '$1（$2）');
  }

  gn(n) { return n && this.state.lang === 'zh-TW' ? String(n).replace(/\](?=\S)/g, '] ').replace(/([\u3400-\u9fff])(?=\d)|(\d)(?=[\u3400-\u9fff])(?![年月日萬])/g, '$1$2 ') : n; }
  /* 段位名：T100、T1000、T1萬、T10萬（不加千分位；英文 T10K、日文 T1万） */
  tier(r) { r = +r; const L = this.state.lang; return 'T' + (r >= 1e4 && !(r % 1e4) ? (L === 'en' ? r / 1e3 + 'K' : r / 1e4 + (L === 'ja' ? '万' : '萬')) : r); }
  pd(s) {
    if (!s) return null;
    const c = this.__pdC || (this.__pdC = new Map());
    let t = c.get(s);
    if (t === undefined) {
      const p = String(s).split('/');
      t = p.length < 3 ? null : new Date(+p[0], +p[1] - 1, +p[2]).getTime();
      if (c.size > 20000) c.clear();
      c.set(s, t);
    }
    return t === null ? null : new Date(t);
  }
  /* 日期全站一種寫法：YYYY/MM/DD（月日補零），今年的省略年；區間用「～」，迄日跟起日同年就省略年。full＝起日一定寫年 */
  md(d) { return d ? ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2) : ''; }
  /* 榜線類時間一律用伺服器時區（台服 UTC+8、日服 UTC+9）；裝置時區不同時 srvTL 在括號附本地時間。
     以前照裝置時區：人在 UTC 的玩家看到「12:59 結算」，跟遊戲內與車隊講的 20:59 對不上 */
  srvT(ms, noDate) { const d = new Date(+ms + (this.SRV === 'jp' ? 9 : 8) * 36e5), p = v => ('0' + v).slice(-2); return (noDate ? '' : p(d.getUTCMonth() + 1) + '/' + p(d.getUTCDate()) + ' ') + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); }
  srvTL(ms, noDate) { const L = new Date(+ms); if (-L.getTimezoneOffset() === (this.SRV === 'jp' ? 540 : 480)) return this.srvT(ms, noDate); const p = v => ('0' + v).slice(-2); return '{0}（本地 {1}）'.replace('{0}', this.srvT(ms, noDate)).replace('{1}', (noDate ? '' : p(L.getMonth() + 1) + '/' + p(L.getDate()) + ' ') + p(L.getHours()) + ':' + p(L.getMinutes())); }
  ymd(d, full) { if (!d) return ''; d = new Date(d); return (full || d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '/' : '') + this.md(d); }
  dr(a, b, full) { if (!a || !b) return ''; a = new Date(a); b = new Date(b); return this.ymd(a, full) + '～' + (a.getFullYear() === b.getFullYear() ? '' : b.getFullYear() + '/') + this.md(b); }
  /* 技能 Lv1～4 合成一行：四段文字只差數字時，同一位置的數字用「／」並列（都一樣就只寫一次）：
     「體力恢復 700／750／800／850，5 秒內僅 PERFECT 時分數提升 60／65／70／80%」。結構不同就逐行列出 */
  lvMerge(a) {
    const P = a.map(t => String(t || '').split(/(\d+(?:\.\d+)?)/)), p0 = P[0];
    if (P.some(p => p.length !== p0.length || p.some((x, i) => !(i % 2) && x !== p0[i]))) return a.map(t => this.zh(t)).join('\n');
    const sep = this.state.lang === 'en' ? '/' : '／';   // 英文介面用半形斜線（250/300/350/400）
    return this.zh(p0.map((x, i) => { if (!(i % 2)) return x; const v = P.map(p => p[i]); return v.every(y => y === v[0]) ? v[0] : v.join(sep); }).join(''));
  }
  /* 卡面中尺寸（member_small，約 940×530、30–170 KB）：卡片詳情預設、卡片格高解析度螢幕用；原圖（2520×1440）只在「看原圖」才載 */
  cardMid(abn, t) { return this.ASSET + '/character/member_small/' + abn + '/card_' + (t ? 'after_training' : 'normal') + '.webp'; }
  /* 卡池期間：列表與詳情同一種寫法「2026/09/29～11/24」（跨年才寫結束年份） */
  gRange(g) { const a = String(g.s || ''), b = String(g.e || ''); return a + '～' + (b.slice(0, 5) === a.slice(0, 5) ? b.slice(5) : b); }
  /* 卡池備註（試算表原文「3000有償限定一次 獲得1四星自選券(26/5/23前常駐) 獲得1…」）：依「獲得」拆成一行一項、括號改全形、中英數之間留空 */
  gNote(t) { const l = String(t).replace(/\(/g, '（').replace(/\)/g, '）').split(/\s+(?=獲得)/).map(x => this.zh(x)); return l.length > 1 ? l.map(x => ' · ' + x).join('\n') : l[0]; }
  /* 顯示層的中文排版（資料本身不改）：方括號改【】、中文與英數之間留四分之一空、中文之間多餘的空白拿掉；日文（有假名）照原樣 */
  /* \u82f1\u65e5\u4ecb\u9762\uff1a\u5728\u8cc7\u6599\u5c64\u5148\u7ffb\uff08js/i18n.js \u7684\u8a5e\u5178\uff09\uff1b\u7e41\u4e2d\u3001\u7c21\u4e2d\u539f\u6a23\u4ea4\u56de\u3002\u4e32\u63a5\u6210\u4e00\u6bb5\u4e4b\u524d\u5148\u7ffb\uff0cDOM \u4e0a\u6574\u6bb5\u5c31\u5c0d\u4e0d\u4e0a\u8a5e\u5178\u4e86 */
  tl(t) { return this._i18n && /^(en|ja)$/.test(this.state.lang) && typeof t === 'string' ? this._i18n.tr(t) : t; }
  zh(t) {
    if (typeof t !== 'string' || !t) return t;
    /* \u82f1\u65e5\u4ecb\u9762\uff1a\u5148\u7528\u539f\u6587\u67e5\u8a5e\u5178\uff08\u5361\u540d\u3001\u5361\u6c60\u540d\u7684\u9375\u662f master \u539f\u6587\uff1b\u6392\u7248\u904e\u7684\u3010\u3011\u8207\u7d30\u7a7a\u767d\u5c31\u5c0d\u4e0d\u4e0a\u4e86\uff09\uff0c\u67e5\u5230\u5c31\u76f4\u63a5\u7528\u8b6f\u540d */
    const r = this.tl(t); if (r !== t) return r;
    if (/[\u3040-\u30ff]/.test(t)) return t;
    return t.replace(/([A-Za-z0-9'])！/g, '$1!').replace(/([A-Za-z0-9'])？/g, '$1?').replace(/\[([^\[\]]+)\]\s*/g, '【$1】').replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
      .replace(/([\u3400-\u9fff])(?=[A-Za-z0-9])/g, '$1\u2005').replace(/([A-Za-z0-9%])(?=[\u3400-\u9fff])/g, '$1\u2005');
  }
  ago(ts) {
    if (!ts) return '—';
    const t = new Date(ts).getTime(); if (!t) return '—';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return Math.floor(s) + ' 秒前';
    if (s < 3600) return Math.floor(s / 60) + ' 分鐘前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小時前';
    return Math.floor(s / 86400) + ' 天前';
  }
  /* 音量漸變（淡入／淡出）；done 於到位後回呼 */
  /* 播放清單分享連結（?pln=名稱&pli=36 進位 id，js/musicx.js 產生與匯入；plv＝演唱版本，js/ampio.js）：開站就先收起來，換頁改網址之後就沒了 */
  _plShareQ = (() => { try { const q = new URLSearchParams(location.search); return q.get('pli') ? { n: q.get('pln') || '', i: q.get('pli'), v: q.get('plv') || '' } : null; } catch (e) { return null; } })();
  _AC = { start: 10, clip: 60, fin: 3, fout: 3, vol: 0.88 };   // 起播秒／片段長／淡入／淡出／音量
  _fadeTo(a, target, dur, done) {   // 音量漸變（計時器存在該 audio 上，可同時跑兩軌交叉）
    if (!a) return;
    if (a._ft) { clearInterval(a._ft); a._ft = null; }
    if (this._mix) target *= this._mix.gain(a);
    const start = (typeof a.volume === 'number') ? a.volume : 1, up = target > start;   // 等功率曲線：兩首交叉時中間不會變小聲
    const steps = Math.max(1, Math.round(dur * 20)); let i = 0;
    a._ft = setInterval(() => {
      i++; const x = i / steps * Math.PI / 2; let v = start + (target - start) * (up ? Math.sin(x) : 1 - Math.cos(x)); v = v < 0 ? 0 : v > 1 ? 1 : v;
      try { a.volume = v; } catch (e) {}
      if (i >= steps) { clearInterval(a._ft); a._ft = null; if (done) done(); }
    }, 50);
  }
  _disposeAudio(a, keep) {
    if (!a) return;
    if (a._ft) { clearInterval(a._ft); a._ft = null; }
    a.ontimeupdate = a.onended = a.onerror = a.onplaying = a.onloadedmetadata = a.onpause = a.onplay = null;
    try { a.pause(); } catch (e) {}
    /* iPhone／iPad 共用的 audio 只是要換歌時不清空：清空再馬上設新網址，Safari 會晚一步丟出「空網址」的錯誤或事件，被算到新歌頭上 */
    if (keep && a === this._oneEl) return;
    try { a.removeAttribute('src'); a.load(); } catch (e) {}
  }
  /* ---------- 原生系統適配 ---------- */
  /* 返回鍵／返回手勢先關彈窗：Android 的返回鍵、iPhone 從邊緣右滑，以前會直接離開這一頁（彈窗跟著消失）。
     現在彈窗、選單、詳情一打開就多推一筆歷史（同網址、state.ov），按返回只會退掉這一筆、把彈窗關掉；
     用畫面上的 ✕ 關掉時自己退掉那一筆，歷史不會越疊越多。從彈窗裡點去別頁：那一筆直接改成新頁（_syncUrl）。 */
  _ovOpen() {
    const s = this.state;
    return !!(s.standby || s.cmdk || s.sheet || s.dbPick || s.colPick || s.kbHelp || s.detail || s.deckPid || s.gachaGid || s.songId || s.homeCfg || s.guide || s.carPop || s.carTagMgr || s.hpOpen || s.srvMenu || s.carGuide || (this._dock && this._dock.card));
  }
  _ovSync() {
    try {
      const open = this._ovOpen();
      if (open && !this._ovPushed) { history.pushState(Object.assign({}, history.state, { ov: 1 }), '', location.href); this._ovPushed = true; return; }
      if (!open && this._ovPushed) {
        this._ovPushed = false;
        if (this._pendingPage) { this._ovReuse = true; return; }
        if (history.state && history.state.ov) { this._ovSkip = true; clearTimeout(this._ovSkipT); this._ovSkipT = setTimeout(() => { this._ovSkip = false; }, 800); history.back(); }
      }
    } catch (e) {}
  }
  _os() { const c = document.documentElement.classList; return c.contains('os-ios') ? 'ios' : c.contains('os-android') ? 'android' : ''; }
  /* 觸覺回饋：Android 用 navigator.vibrate；iPhone（Safari 18 起）點一下隱藏的系統開關。只在使用者操作當下呼叫才有效 */
  _haptic(ms) {
    try {
      if (this._os() === 'android' && navigator.vibrate) { navigator.vibrate(ms || 8); return; }
      if (this._os() === 'ios') { const l = document.getElementById('scHap'); if (l) l.click(); }
    } catch (e) {}
  }
  /* 分享：手機叫出系統的分享面板（LINE、Discord、IG…），電腦或不支援時複製到剪貼簿 */
  _share(o, okMsg) {
    const d = { title: o.title || document.title };
    if (o.url) d.url = o.url; if (o.text) d.text = o.text;
    const copy = () => { const t = o.text ? (o.text + (o.url ? '\n' + o.url : '')) : (o.url || ''); try { navigator.clipboard.writeText(t).then(() => this._toast(okMsg || '已複製'), () => this._toast('複製失敗，請長按選取文字')); } catch (e) { this._toast('複製失敗，請長按選取文字'); } };
    if (this._touchOnly() && navigator.share) { navigator.share(d).catch(err => { if (!err || err.name !== 'AbortError') copy(); }); return; }
    copy();
  }
  /* 依系統的互動細節：Android 按壓漣漪與輕震；iPhone 點重要按鈕時輕觸覺 */
  _nativeFx() {
    if (this._nfx) return; this._nfx = true;
    const os = this._os(); if (!os) return;
    const SEL = 'button, a[href], [role="button"], [role="tab"], label';
    document.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || os !== 'android') return;
      const el = e.target && e.target.closest ? e.target.closest(SEL) : null;
      if (!el || el.disabled || el.id === 'scHap' || (el.closest && el.closest('canvas'))) return;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || r.width * r.height > 260000) return;   // 大區塊（整張卡片列）不畫
      const L = document.createElement('div'); L.className = 'sc-rip';
      const cs = getComputedStyle(el);
      L.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border-radius:' + cs.borderRadius + ';color:' + cs.color;
      const d = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
      const i = document.createElement('i'); i.style.cssText = 'width:' + d + 'px;height:' + d + 'px;left:' + (e.clientX - r.left - d / 2) + 'px;top:' + (e.clientY - r.top - d / 2) + 'px';
      L.appendChild(i); document.body.appendChild(L);
      setTimeout(() => L.remove(), 560);
    }, { passive: true, capture: true });
    // 底部導覽列、分頁籤、開關、主要按鈕：輕震一下
    document.addEventListener('click', e => {
      const el = e.target && e.target.closest ? e.target.closest('.dock-bar [data-p], [role="tab"], [role="switch"], input[type="checkbox"], .set-btn, [aria-pressed]') : null;
      if (el && !(el.closest && el.closest('#scHap'))) this._haptic(8);
    }, true);
  }
  /* 每次畫完：iPhone 的勾選框換成系統開關（input switch，Safari 17.4 起有 iOS 原生樣式與觸覺）；App 圖示角標顯示未讀通知數 */
  _nativeSync() {
    try {
      if (this._os() === 'ios') document.querySelectorAll('input[type="checkbox"]:not([switch])').forEach(x => { if (!x.closest('#scHap')) x.setAttribute('switch', ''); });
      const n = this.state.me ? (this.state.unread || 0) : 0;
      if (n !== this._badgeN && navigator.setAppBadge) {
        this._badgeN = n;
        (n ? navigator.setAppBadge(n) : navigator.clearAppBadge ? navigator.clearAppBadge() : navigator.setAppBadge(0)).catch(() => {});
      }
    } catch (e) {}
  }
  /* 背景被系統收掉後回來：手機記憶體不夠時，iPhone／Android 會把放在背景的分頁整個丟掉，切回來時從頭重新載入，
     看起來就像「背景自己重新整理」，捲到哪、播到哪都不見了。網站沒辦法阻止系統這麼做，但可以讓它接得回去：
     網址本來就記著頁面與篩選；這裡在進背景前另外記下捲動位置與播放器（歌單、第幾首、播到第幾秒），
     重新載入時（document.wasDiscarded 或 reload）接回去：捲回原位、播放器停在原本那首的原本秒數，按播放就繼續。 */
  _snapInit() {
    if (this._snapOn) return; this._snapOn = true;
    const save = () => { try { sessionStorage.setItem('sekai-snap', JSON.stringify(this._snapOf())); } catch (e) {} };
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    window.addEventListener('pagehide', save);
    const touched = () => { this._userMoved = true; };
    ['touchstart', 'wheel', 'keydown', 'mousedown'].forEach(k => window.addEventListener(k, touched, { passive: true, once: true }));
  }
  _snapOf() {
    const s = this.state, a = this._audio, q = this._queue, b = Math.max(0, (this._qIdx || 0) - 50);   // 佇列很長時從目前這首的前 50 首存起，才不會接回來變成別首
    const pick = x => x && { id: x.id, title: x.title, composer: x.composer, abn: x.abn, abnV: x.abnV, abnS: x.abnS, _va: x._va, _h: x._h, jkt: x.jkt, url: x.url };
    return {
      u: location.pathname + location.search, y: Math.round(window.scrollY || 0), t: Date.now(),
      pl: s.playerOn && q && q.length ? { q: q.slice(b, b + 300).map(pick), i: (this._qIdx || 0) - b, pos: a ? Math.floor(a.currentTime || 0) : 0, on: s.playAbn ? 1 : 0, abn: a ? a._abn : '', full: s.plFull ? 1 : 0 } : null   // on、abn、full：PRO SEK"AI"（js/himusic.js）從同一秒接著播
    };
  }
  _snapRestore() {
    let sn = null, hi = '';
    try { sn = JSON.parse(sessionStorage.getItem('sekai-snap') || 'null'); sessionStorage.removeItem('sekai-snap'); hi = sessionStorage.getItem('hi-from') || ''; sessionStorage.removeItem('hi-from'); if (hi || sessionStorage.getItem('hi-music')) this._idle(() => this.hiUp().catch(() => {})); } catch (e) {}   // 從 hi 回來：那邊在播的歌接回來
    if (hi) setTimeout(() => { const y = document.getElementById('hi-vt'); if (y) y.remove(); }, 1500);   // 從 hi 回來的轉場宣告（app.html 開頭）：播完就拿掉
    if (!sn || !sn.t || Date.now() - sn.t > 6 * 3600e3) return;
    let nav = ''; try { nav = ((performance.getEntriesByType('navigation') || [])[0] || {}).type || ''; } catch (e) {}
    if (!(document.wasDiscarded || nav === 'reload' || (hi && nav === 'back_forward'))) return;   // 只接「被系統收掉重載」、按重新整理、從 hi 退回來；一般點連結進站不動
    let back = false;
    if (sn.u === location.pathname + location.search && sn.y > 80) {
      back = true;
      [350, 900, 1800, 3200].forEach(ms => setTimeout(() => { if (!this._userMoved && (window.scrollY || 0) < sn.y - 40) { try { window.scrollTo(0, sn.y); } catch (e) {} } }, ms));   // 資料還在載、頁面還不夠長時多試幾次；使用者自己動了就不搶
    }
    const pl = sn.pl;
    if (pl && Array.isArray(pl.q)) {
      const q = pl.q.filter(x => x && (x.abnV || x.abnS || x.abn));
      q.forEach(x => { if (x.url && /^ost:/.test(x.abn || '')) this._ostUrl[x.abn] = x.url; });   // 原聲帶的 mp3 網址也要接回來
      if (q.length) {
        const i = Math.min(Math.max(0, pl.i | 0), q.length - 1), song = q[i];
        this._queue = q; this._queueOrig = q.slice(); this._qIdx = i; this._cur = song;
        this._cue(song, pl.pos); this.setState({ playerMin: true }); back = true;
      }
    }
    if (back && !hi) setTimeout(() => this._toast('已接回離開前的位置'), 900);
  }
  /* ---------- 首頁的二選一問卷（js/survey.js，按下才載入）：23 題，依答案幫使用者調設定，答案匿名送到 Worker ---------- */
  _surveyOn(s) {
    if (s.page !== 'home') return false;
    try {
      if (localStorage.getItem('sekai-survey-done')) return false;
      const later = +localStorage.getItem('sekai-survey-later') || 0;
      /* 這次造訪不會讓它出來的就一開始不畫（js/overlay.js：第一次來只出引導、一次造訪只出一個提示、英日瀏覽器先等語言提示）：
         以前先畫在首頁最上面，開站兩三秒後才被收掉，整頁往上跳 190px（手機 CLS 0.2），等輪到又跳回來 */
      if (this._svGate == null) {
        let v = 0; try { v = +(JSON.parse(localStorage.getItem('sekai-rate') || '{}').vis) || 0; } catch (e) {}
        const ss = k => sessionStorage.getItem(k), o = JSON.parse(ss('sekai-ov') || 'null') || {}, nav = String(navigator.language || '').toLowerCase();
        this._svGate = !(v + (ss('sekai-rate-s') ? 0 : 1) <= 1 && !localStorage.getItem('sekai-guide-hide') && !localStorage.getItem('sekai-hp-tip') && !later)
          && !(o.def || []).includes('survey') && !((o.n || 0) >= 1 && !(o.ids || []).includes('survey'))
          && !(/^(en|ja)/.test(nav) && !localStorage.getItem('sekai-lang') && !localStorage.getItem('sekai-ov-lh'));
      }
      if (!this._svGate) return false;
      return Date.now() - later > 7 * 864e5;   // 「之後再說」一週內不再出現
    } catch (e) { return false; }
  }
  /* 依答案列出要改的設定（只列跟目前不一樣的） */
  _surveyPlan(a) {
    const s = this.state, out = [], tr = x => this._introTr ? this._introTr(x) : x;
    if (a.srv != null) { const v = a.srv ? 'jp' : 'tw'; if (v !== this.SRV) out.push({ k: 'srv', t: tr(v === 'jp' ? '伺服器切換到日服（會重新載入頁面）' : '伺服器切換到台服（會重新載入頁面）') }); }
    if (a.theme != null) { const v = a.theme ? 'dark' : 'light'; if ((s.theme || 'auto') !== v) out.push({ k: 'theme', t: tr(v === 'dark' ? '外觀改成暗色' : '外觀改成亮色') }); }
    if (a.skin === 1 && !(s.skin || '')) out.push({ k: 'skin', t: tr('顯示版本改成舞台版') });
    if (a.skin === 0 && s.skin === 'stage') out.push({ k: 'skin', t: tr('顯示版本改回原版') });
    const roles = this._surveyRoles(a);
    if (roles.length) { const N = { run: '跑榜', collect: '收集', study: '研究', create: '創作' }; out.push({ k: 'roles', t: tr('側欄「我的釘選」放上：') + roles.map(r => tr(N[r])).join('、') }); }
    const L = this._surveyLayout(a);
    if (L) out.push({ k: 'home', t: L.t });
    if (a.intro === 1 && !s.introOff) out.push({ k: 'intro', t: tr('關閉每天第一次開站的開場動畫') });
    if (a.intro === 0 && s.introOff) out.push({ k: 'intro', t: tr('開啟每天第一次開站的開場動畫') });
    if (a.idle === 0 && a.dev !== 0 && !(+this._sbIdle > 0)) out.push({ k: 'idle', t: tr('電腦閒置 5 分鐘自動進入待機畫面') });
    if (a.idle === 1 && +this._sbIdle > 0) out.push({ k: 'idle', t: tr('關閉閒置自動進入待機畫面') });
    if (a.kz != null) { let z = true; try { const p = JSON.parse(localStorage.getItem('sekai-karaoke') || '{}'); if (p && p.z === false) z = false; } catch (e) {} if (z !== !a.kz) out.push({ k: 'kz', t: tr(a.kz ? '練歌房預設只顯示原文歌詞' : '練歌房歌詞附上中文翻譯') }); }
    return out;
  }
  _surveyRoles(a) {
    const r = [];
    if (a.run === 0) r.push('run');
    if (a.collect === 0) r.push('collect'); else if (a.collect === 1) r.push('study');
    if (a.create === 0) r.push('create');
    return r;
  }
  /* 首頁區塊：想先看卡池就把「近期卡池」移到活動下面；用不到摸魚表就收起來；隨緣玩就收起跑榜小窗 */
  _surveyLayout(a) {
    const tr = x => this._introTr ? this._introTr(x) : x;
    const cur = this.layoutOf('home'), hidden = cur.hidden.slice();
    let order = this.layoutApply(this.HOME_BLOCKS.map(b => b[0]), 'home');
    const say = [];
    if (a.home === 1 && order.indexOf('gacha') > order.indexOf('hero') + 1) { order = order.filter(x => x !== 'gacha'); order.splice(order.indexOf('hero') + 1, 0, 'gacha'); say.push(tr('近期卡池移到最上面')); }
    const hide = (id, on, t) => { const i = hidden.indexOf(id); if (on && i < 0) { hidden.push(id); say.push(t); } };
    hide('moyu', a.moyu === 1, tr('收起摸魚表'));
    hide('studio', a.run === 1, tr('收起當期跑榜小窗'));
    if (!say.length) return null;
    return { t: tr('首頁：') + say.join('、'), order, hidden };
  }
  _surveyApply(a, keys) {
    const has = k => keys.includes(k);
    if (has('theme')) { const v = a.theme ? 'dark' : 'light'; this.setState({ theme: v }); this.applyTheme(v); }
    if (has('skin')) { const v = a.skin ? 'stage' : ''; this.setState({ skin: v }); this.applySkin(v); }
    if (has('roles')) { try { localStorage.setItem('sekai-roles', JSON.stringify(this._surveyRoles(a))); localStorage.setItem('sekai-roles-done', '1'); } catch (e) {} }
    if (has('home')) { const L = this._surveyLayout(a); if (L) this.layoutSave(Object.assign({}, this.state.layout || {}, { home: { order: L.order, hidden: L.hidden } })); }
    if (has('intro')) { try { if (a.intro) localStorage.setItem('sekai-intro', 'off'); else localStorage.removeItem('sekai-intro'); } catch (e) {} this.setState({ introOff: !!a.intro }); }
    if (has('idle')) { const idle = a.idle ? 0 : 5; try { const c = JSON.parse(localStorage.getItem('sekai-standby') || '{}') || {}; c.idle = idle; localStorage.setItem('sekai-standby', JSON.stringify(c)); } catch (e) {} this._sbIdle = idle; if (idle) this._sbIdleInit(); }
    if (has('kz')) { try { const p = JSON.parse(localStorage.getItem('sekai-karaoke') || '{}') || {}; p.z = !a.kz; localStorage.setItem('sekai-karaoke', JSON.stringify(p)); } catch (e) {} }
    try { localStorage.setItem('sekai-survey-done', String(Date.now())); localStorage.setItem('sekai-roles-done', '1'); } catch (e) {}
    this.setState({ surveyV: (this.state.surveyV || 0) + 1, discV: (this.state.discV || 0) + 1 });
    if (keys.length) this._toast(this._introTr('已依問卷調整 ' + keys.length + ' 項設定'));
    if (has('srv')) setTimeout(() => this.setSrv(a.srv ? 'jp' : 'tw'), 600);   // 換伺服器會重新載入，放最後
  }
  async openSurvey() {
    if (this._svOpen) return; this._svOpen = true;
    try {
      const m = await import('./js/survey.js?v=a70c058db0');
      m.openSurvey({
        tr: x => this._introTr(x),
        plan: a => this._surveyPlan(a),
        apply: (a, keys) => this._surveyApply(a, keys),
        // 失敗要丟出去：問卷視窗會顯示「送出失敗」並讓使用者重送，不能吞掉錯誤假裝已送出；加逾時，連線卡住時不會一直停在「送出中…」
        submit: p => this.fetchT(this.GAMES_API + '/survey', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }, 15000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r; }),
        onClose: () => { this._svOpen = false; },
      });
    } catch (e) { this._svOpen = false; this._toast('問卷載入失敗，重新整理再試一次'); }
  }

  /* ---------- 封面選歌（js/songpick.js，按下才載入）：各頁選歌共用，看封面挑 ---------- */
  async pickSong(o) {
    try {
      const m = await import('./js/songpick.js?v=d9b269c648');
      m.openSongPick(Object.assign({ tr: x => this._introTr(x), songs: this.state.songs }, o));
    } catch (e) { this._toast('選歌視窗載入失敗，重新整理再試一次'); }
  }
  songJacket(id) {
    if (!id) return '';
    const x = (this.state.songs || []).find(z => z.id === +id), j = x ? x.jkt : 'jacket_s_' + String(id).padStart(3, '0');
    return !j ? '' : /^(https?:|data:)/.test(j) ? j : this.ASSET + '/thumbnail/music_jacket/' + j + '.webp';
  }

  /* ---------- 待機畫面（js/standby.js，按下才載入） ---------- */
  async openStandby(opt) {
    if (this._sb || this._sbOpening) return;
    this._sbOpening = true;
    /* 使用者點開的（不是閒置自動進入）：在點擊的當下就請求全螢幕，電腦版也能直接全螢幕待機；
       等模組載完才請求，點擊的「使用者操作」可能已經過期，瀏覽器會拒絕 */
    let fsPending = null;
    const de = document.documentElement;
    if (opt && opt.fs && !document.fullscreenElement && de.requestFullscreen && !de.classList.contains('os-ios')) {
      try { fsPending = de.requestFullscreen({ navigationUI: 'hide' }).then(() => true, () => false); } catch (e) { fsPending = null; }
    }
    try {
      const [m, ci] = await Promise.all([import('./js/standby.js?v=55685bd210'), import(scData('cards-index.js'))]);
      const names = {}; Object.keys(this.CHARA_ID).forEach(n => { const id = this.CHARA_ID[n]; if (id <= 26 && !names[id]) names[id] = this._introTr(n); });
      this._sb = m.openStandby({
        asset: this.ASSET, cards: ci.CARDS || [], names, colors: this.CHARA_COLOR, tr: x => this._introTr(x), fullscreen: !!fsPending, fsPending,
        info: () => {
          const s = this.state, e = this.eventOf(s.live), end = new Date(e.aggregate_at || e.closed_at || 0).getTime();
          return { ev: e && e.name && end ? { name: e.name, end } : null, song: s.playerOn && s.playerCur ? { title: s.playerCur, playing: !!s.playAbn } : null, me: this._sbMe() };
        },
        ctl: a => this._plCtl(a),
        onCfg: c => { this._sbIdle = +c.idle || 0; },
        onClose: () => { this._sb = null; this._sbLast = Date.now(); clearInterval(this._sbLive); this.setState({ standby: false }); }
      });
      this.setState({ standby: true });
      /* 名次與榜線：待機時不在排名頁，平常的 60 秒輪詢不會跑；改成每 5 分鐘抓一次（背景時跳過），省電也省流量 */
      const pull = () => { if (!document.hidden && this._sb && !this.state.refreshing) this.refreshLive(false); };
      if (Date.now() - (this._liveAt || 0) > 300000) pull();
      clearInterval(this._sbLive); this._sbLive = setInterval(pull, 300000);
    } catch (e) { this._toast('待機畫面載入失敗'); if (fsPending) fsPending.then(ok => { if (ok && document.fullscreenElement) document.exitFullscreen().catch(() => {}); }); }
    this._sbOpening = false;
  }
  /* 待機畫面的「我的名次」：綁了玩家 ID 才有。上一檔／下一檔用榜線（T100、T200…）算；
     前百名內改用前百名單算離上一名差多少（日服有 myGap 就直接用） */
  _sbMe() {
    const s = this.state, pd = s.pdata || {};
    if (!s.pid || !pd.myRank) return null;
    const rank = +pd.myRank, score = pd.myScore != null ? +pd.myScore : null;
    const bs = (((s.borders || {}).player_border_rankings) || []).map(b => ({ rank: +b.rank, score: +b.score })).filter(b => b.rank && isFinite(b.score)).sort((a, b) => a.rank - b.rank);
    let up = null, down = null;
    if (pd.myGap != null && pd.myNextRank) up = { rank: +pd.myNextRank, gap: Math.max(0, +pd.myGap) };
    else if (score != null && rank > 1) {
      if (rank <= 100) { const r = this.ranksOf(s.live).find(x => +x.rank === rank - 1); if (r && r.score != null) up = { rank: rank - 1, gap: Math.max(0, +r.score - score) }; }
      if (!up) { const b = bs.filter(x => x.rank < rank).pop(); if (b) up = { rank: b.rank, gap: Math.max(0, b.score - score) }; }
    }
    if (score != null) { const b = bs.find(x => x.rank > rank); if (b) down = { rank: b.rank, lead: Math.max(0, score - b.score) }; }
    return { rank, score, up, down };
  }
  /* 播放器控制：迷你列、全螢幕、鎖定畫面、待機畫面、js/playerapi.js 都走這裡。next／prev／play／pause／toggle */
  _plCtl(a) {
    if (a === 'next' || a === 'prev') return this._skip(a === 'next' ? 1 : -1);
    const on = !!this.state.playAbn, au = this._audio;
    if (a === 'pause' || (a !== 'play' && on)) {
      if (this._skT) this._killAudio();   // 連按換歌還沒載就按暫停：不要 0.2 秒後又自己播起來
      this._dropOut();   // 交叉淡入到一半：淡出中的上一首也要馬上停，不能暫停了還響
      if (au) { if (au._ft) { clearInterval(au._ft); au._ft = null; } au._fo = false; try { au.pause(); } catch (e) {} }
      this.setState({ playAbn: '' }); this._msSoon(); return;
    }
    if (a === 'play' && on && au && !au.paused) return;
    const q = this._queue, end = this._endQ; this._endQ = 0;
    if (end && q && q.length) { let n = 0; if (end === 2) { this._man = 1; n = Math.max(0, this._nextIdx(1)); this._man = 0; } this._qIdx = n; this._playSong(q[n]); this._bumpQ(); return; }   // 清單播完再按播放：從第一首；「這首播完就停」之後：接下一首
    if (!this._audio) { const x = this._cur || (q && q[this._qIdx]); if (x) this._playSong(x); return; }   // 有歌但音源已經收掉：重新載，不要按了沒反應
    if (end) { try { au.currentTime = au._st || 0; } catch (e) {} }
    au._fo = false; au.play().catch(() => {}); if (au._fi) this._fadeTo(au, this._AC.vol, .25);   // 停在淡出途中的音量是 0，要拉回來
    this.setState({ playAbn: au._abn || (q && q[this._qIdx] ? this.songAbn(q[this._qIdx]) : '') }); this._msSoon();
  }
  /* 手動上一首／下一首：第一下立刻換；半秒內連按只換歌名與封面，停手 0.22 秒才載最後那首（以前每按一下就開始下載一首，慢速網路要等很久）。
     iPhone／iPad 要在點擊當下 play() 才會出聲，照舊每下直接換 */
  _skip(d) {
    const q = this._queue, a = this._audio; if (!q || !q.length) return;
    if (d < 0 && !this._skT && a && ((a.currentTime || 0) - (a._st || 0) > 5 || (this._qIdx === 0 && this.state.plRepeat === 'off' && !this.state.plShuffle))) { try { a.currentTime = a._st || 0; } catch (e) {} if (a._fo) { a._fo = false; this._fadeTo(a, this._AC.vol, .25); } return; }   // 播超過 5 秒先回到開頭；「播完就停」時第一首沒有上一首（跟最後一首沒有下一首一致），也是回到開頭，不繞到最後一首
    if (d < 0 && this._skT && this._qIdx === 0 && this.state.plRepeat === 'off' && !this.state.plShuffle) return;   // 連按上一首已經退到第一首（還在等載入）：同上，不繞到最後一首
    const t = Date.now(), fast = t - (this._skAt || 0) < 500 && !this._one(); this._skAt = t;
    this._man = 1;   // 手動：不管單曲循環，一律往前
    try {
      if (d > 0 && !fast) { this._onEnded(); return; }
      const i = this._nextIdx(d); if (i < 0) { this._listEnd(1); return; }
      this._qIdx = i; if (!fast) { this._man = 0; this._playSong(q[i]); return; }
      const x = this._cur = q[i]; this._dropOut();
      if (a) { a._switching = true; if (a._ft) { clearInterval(a._ft); a._ft = null; } try { a.pause(); } catch (e) {} }
      this.setState({ playAbn: this.songAbn(x), playerCur: x.title || '', playerJkt: x.jkt || '', plPos: 0, plDur: 0 }); this._msSoon();
      clearTimeout(this._skT); this._skT = setTimeout(() => { this._skT = 0; this._playSong(this._queue && this._queue[this._qIdx]); }, 220);
    } finally { this._man = 0; }
  }
  /* 閒置自動進入待機畫面（待機畫面的設定裡開，預設關）：沒有點、捲、打字超過設定的分鐘數，
     而且頁面在前景、沒有開著的彈窗、沒在輸入框裡，就自動打開 */
  _sbIdleInit() {
    if (this._sbIdleOn) return; this._sbIdleOn = true;
    try { this._sbIdle = +(JSON.parse(localStorage.getItem('sekai-standby') || '{}').idle || 0); } catch (e) { this._sbIdle = 0; }
    this._sbLast = Date.now();
    const act = () => { this._sbLast = Date.now(); };
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(k => window.addEventListener(k, act, { passive: true, capture: true }));
    setInterval(() => {
      if (!this._sbIdle || this._sb || document.hidden || this._ovOpen()) return;
      const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(a.tagName) || a.isContentEditable)) return;
      if (Date.now() - this._sbLast >= this._sbIdle * 60000) this.openStandby();
    }, 15000);
  }
  _playerStop() { this._killAudio(); this._queue = null; this._queueOrig = null; this.setState({ playerOn: false, playAbn: '', playerCur: '', playerJkt: '', playerMin: false, plOpen: false, plPos: 0, plDur: 0 }); this._msSoon(); }
  /* 系統播放器（Media Session）：手機鎖定畫面與通知列、耳機／藍牙按鍵、車機、電腦鍵盤的媒體鍵與瀏覽器的媒體控制，
     都看得到歌名、作曲者、封面，並能播放／暫停、上一首／下一首、拖曳進度。
     封面在 storage.sekai.best（會擋帶本站 Referer 的請求），系統自己抓圖會被擋，所以用 no-referrer 抓成 blob 再交給它。 */
  _msInit() {
    const ms = navigator.mediaSession; if (!ms || this._msOn) return; this._msOn = true;
    const set = (k, fn) => { try { ms.setActionHandler(k, fn); } catch (e) {} };
    set('play', () => this._plCtl('play'));
    set('pause', () => this._plCtl('pause'));
    set('stop', () => this._playerStop());
    set('nexttrack', () => this._plCtl('next'));
    set('previoustrack', () => { this._plCtl('prev'); this._msPos(this._audio); });
    const seek = t => { const a = this._audio; if (!a || !isFinite(a.duration)) return; try { a.currentTime = Math.max(0, Math.min(a.duration - 0.5, t)); } catch (e) {} this._msPos(a); };
    set('seekto', d => seek(d && d.seekTime));
    set('seekbackward', d => { const a = this._audio; if (a) seek(a.currentTime - ((d && d.seekOffset) || 10)); });
    set('seekforward', d => { const a = this._audio; if (a) seek(a.currentTime + ((d && d.seekOffset) || 10)); });
  }
  _msSoon() { if (!this._msOn) return; clearTimeout(this._msT); this._msT = setTimeout(() => this._msSync(), 60); }
  _msPos(a) {
    const ms = navigator.mediaSession; if (!ms || !ms.setPositionState || !a) return;
    const d = a.duration;
    try { if (isFinite(d) && d > 0) ms.setPositionState({ duration: d, position: Math.min(d, Math.max(0, a.currentTime || 0)), playbackRate: a.playbackRate || 1 }); } catch (e) {}
  }
  _msSync() {
    const ms = navigator.mediaSession; if (!ms) return;
    const s = this.state, a = this._audio;
    if (!s.playerOn && !a) { try { ms.metadata = null; ms.playbackState = 'none'; } catch (e) {} return; }
    try { ms.playbackState = s.playAbn ? 'playing' : 'paused'; } catch (e) {}
    const title = s.playerCur || '', jkt = s.playerJkt || '';
    const song = this._cur && this._cur.title === title ? this._cur : null;
    const key = title + '|' + jkt;
    if (key !== this._msKey) {
      this._msKey = key;
      const meta = art => { if (this._msKey !== key || typeof MediaMetadata === 'undefined') return; try { ms.metadata = new MediaMetadata({ title, artist: (song && song.composer) || 'プロジェクトセカイ', album: 'SEKAI 資源中心', artwork: art }); } catch (e) {} };
      meta([{ src: './icons/icon-512.png', sizes: '512x512', type: 'image/png' }]);
      if (jkt) {
        this._msArt = this._msArt || {};
        const got = this._msArt[jkt];
        const use = u => meta([{ src: u, sizes: '512x512', type: 'image/webp' }]);
        if (got) use(got);
        else if (/^data:/.test(jkt)) { /* 自畫的 SVG 封面：系統播放器多半不吃，維持網站圖示 */ }
        else this.fetchT(/^https?:/.test(jkt) ? jkt : this.ASSET + '/music/jacket/' + jkt + '/' + jkt + '.webp', { referrerPolicy: 'no-referrer' }, 15000)
          .then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => {
            const A = this._msArt; if (A[jkt]) { use(A[jkt]); return; }   // 快速切歌切回來：同一張已經抓到了，不要再開一個 blob 網址
            const u = URL.createObjectURL(b); A[jkt] = u;
            /* 每首歌一個 blob 網址、以前從不釋放，連續播放聽越久占越多；只留最近 30 張（正在顯示的那張不動） */
            const ks = Object.keys(A); if (ks.length > 30) { const o = ks.find(x => x !== jkt && x !== this.state.playerJkt); if (o) { try { URL.revokeObjectURL(A[o]); } catch (e) {} delete A[o]; } }
            use(u);
          }).catch(() => {});
      }
    }
    if (a) this._msPos(a);
  }
  /* 手機版面回報：底部導覽列「跑掉」大多是整頁被某個元素撐得比螢幕寬（iPhone 會讓人左右滑、固定元件跟著偏），
     或 iPhone 的畫面平移卡住（_vvGuard）。這些只在真機、真資料才出現，測試抓不到；觸控裝置進頁 3 秒後量一次，
     有溢出就把頁面與撐寬的元素用匿名錯誤統計回報（管理頁「錯誤」看得到），同一頁同一個元素只報一次。 */
  _layoutProbe(p) {
    if (!this._touchOnly()) return;
    clearTimeout(this._lpT);
    this._lpT = setTimeout(() => {
      try {
        if (this.state.page !== p) return;
        const de = document.documentElement, W = de.clientWidth, over = de.scrollWidth - W;
        if (over <= 1) return;
        const clipped = el => { for (let q = el.parentElement; q && q !== de; q = q.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(q).overflowX)) return true; return false; };
        let who = '';
        for (const el of document.body.querySelectorAll('*')) {
          const b = el.getBoundingClientRect();
          if (b.width && b.right > W + 1 && getComputedStyle(el).position !== 'fixed' && !clipped(el)) { who = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''); break; }
        }
        this.teleErr('layout-overflow ' + p + ' +' + over + 'px w' + W + (who ? ' ' + who : ''));   // 統計用代碼，不翻譯
      } catch (e) {}
    }, 3000);
  }
  _killAudio(keep) {
    clearTimeout(this._skT); this._skT = 0; clearTimeout(this._pnT); this._endQ = 0; this._dropOut();
    if (keep) this._park(this._audio, keep); else { this._disposeAudio(this._audio); this._disposeAudio(this._prevA); this._prevA = null; }
    this._audio = null;
    this._disposeAudio(this._nextA); this._nextA = null;
  }
  /* 剛退下的那首：已經載完（或瀏覽器自己先停載了）就留著不清，按「上一首」馬上能播；還在下載的丟掉，不要搶頻寬 */
  _park(a, keep) {
    if (!a) return;
    const b = a.buffered, d = a.duration, done = d && b && b.length && b.end(b.length - 1) >= d - 1;
    if (this._one() || a.error || a.readyState < 2 || !(done || a.networkState === 1)) { this._disposeAudio(a, keep); return; }
    if (this._prevA !== a) this._disposeAudio(this._prevA);
    if (a._ft) { clearInterval(a._ft); a._ft = null; }
    a.ontimeupdate = a.onended = a.onerror = a.onplaying = null; try { a.pause(); } catch (e) {}
    this._prevA = a;
  }
  _dropOut() { const o = this._outA; this._outA = null; this._park(o); }   // 交叉淡入時正在淡出的那首：馬上收掉
  /* 起點與結束點只有這兩個地方算：完整模式跳過頭尾空白、接歌方式都在 js/ampmix.js（this._mix，沒載到就從 0 播到底） */
  _stOf(a) { const c = this._AC, d = a.duration || 0; return this.state.plFull || a._full ? (this._mix ? this._mix.start(a) : 0) : !this._one() && d > c.start + c.fin + c.fout + 2 ? c.start : 0; }
  _endOf(a) { const d = a.duration || Infinity; return this.state.plFull || a._full ? (this._mix ? this._mix.end(a, d) : d) : Math.min(a._st + this._AC.clip, d); }
  /* 起播秒照「現在」是完整或試聽重算：預載之後可能切過，以前會跳過前 10 秒 */
  _reSt(a) {
    if (!a || !a.duration || a.readyState < 1 || a._mx) return;   // _mx：對拍接歌已經先放到拍點上了
    a._st = this._stOf(a);
    if (Math.abs(a.currentTime - a._st) > .1) { try { a.currentTime = a._st; } catch (e) {} }
  }
  /* 已經載好的那個 audio（下一首、上一首、同一首重播）直接拿來播，當成新的一次載入 */
  _reuse(a) {
    a._tok = (this._aTok = (this._aTok || 0) + 1);
    a._mx = 0; a._fi = a._fo = a._live = a._rec = a._retry = a._switching = false; a._lastT = a._spur = a._spur2 = a._resume = a._pgTry = a._pgGave = a._pgBusy = 0; a._pf0 = a._pfWait; a._pfWait = '';
    const pf = a._pf0; a._pf0 = 0; if (a.preload !== 'auto') a.preload = 'auto';
    if (pf && this._pfHas && this._pfHas(a._abn)) { try { a.load(); } catch (e) {} }   // 還在等預抓、而預抓剛好抓完：改從快取拿
    try { a.volume = 0; } catch (e) {}
    this._reSt(a); return a;
  }
  /* 目前這首夠不夠放心，可以開始抓下一首：載完了、瀏覽器自己停載了、或前方有 30 秒而且下載速度撐得住兩首一起抓；
     剩不到 30 秒就提高優先順序。以前一出聲就同時抓兩首，慢速網路會害現在這首一直斷 */
  _ahead() {
    const a = this._audio, d = a && a.duration, t = a ? a.currentTime : 0; this._hd = 0; if (!d || !a._live) return false;
    let e = t; const b = a.buffered; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + .5 && b.end(i) >= t) e = b.end(i);
    const end = this._endOf(a), h = this._hd = e - t, left = end - t, now = Date.now();
    let w = this._bw; if (!w || w.k !== a._tok || e < w.e) w = this._bw = { k: a._tok, at: now, e, r: 0 };
    if (now - w.at > 900 && e < d - 1 && a.networkState === 2) this._rate = w.r = (e - w.e) / ((now - w.at) / 1000);   // 每秒載進幾秒的音樂；0＝還不知道
    if (e >= Math.min(end + 1, d - 1) || (a.networkState === 1 && h >= 15)) { this._hd = 999; return true; }
    return left < 30 ? h >= 8 || left < 6 : h >= 30 && w.r >= 2.2;
  }
  songAbn(x) {   // 依偏好挑選音源版本：虛擬歌手 ver／世界 ver／Another Vocal（如無則回退）
    if (!x) return ''; if (x._va) return x._va;   // _va：只替這一首指定的版本（播放器的「更多」版本，js/ampver.js）
    const p = this._pref || this.state.vocalPref || 'virtual';
    if (p === 'anvo') {
      /* Another Vocal：同一首有好幾版時，同一次播放固定一版（換下一首才重抽），沒有就退回 SEKAI 版／虛擬歌手版 */
      const av = this._avMap && this._avMap[x.id];
      if (av && av.length) {
        /* 正在播的一格（_avPick），其他首另外記（_avNx）：預載下一首時抽到的那版，換過去就用同一版，才不會載了又丟；也不會害正在播的這首被重抽 */
        const me = this._cur && this._cur.id === x.id, nx = this._avNx = this._avNx || {}, k = x.id + ':' + (me ? this._avSeed || 0 : 'c' + (this.state.avChar || 0));
        let p = me ? this._avPick : nx[x.id];
        if (!p || p.k !== k) {
          /* 選了歌手：只在有這位角色的版本裡挑；這首沒有就照樣從全部版本挑 */
          const ch = +this.state.avChar || 0, all = av.map((v, i) => i), mine = ch ? all.filter(i => (av[i][1] || []).indexOf(ch) >= 0) : [];
          const pool = mine.length ? mine : all;
          p = { k, i: pool[Math.floor(Math.random() * pool.length)] };
          if (me) this._avPick = p; else nx[x.id] = p;
        }
        return av[p.i][0];
      }
      return x.abnS || x.abnV || x.abn || '';
    }
    if (p === 'sekai') return x.abnS || x.abnV || x.abn || '';
    return x.abnV || x.abnS || x.abn || '';
  }
  /* 目前這首換演唱版本：js/ampver.js（this._ver）在同一秒對切；播放器還沒掛好就從頭播新版本。abn 不給＝照偏好；fail＝換不成時叫 */
  _reVer(abn, fail) {
    const x = this._cur; if (!x) return; delete x._va; const v = abn || this.songAbn(x);
    if (this._ver) this._ver(v, fail); else if (this.state.playAbn) this._playSong(x); else this._cue(x, this._audio ? this._audio.currentTime : 0);
  }
  /* Another Vocal 清單：練歌房同一份 data/karaoke-index.js 的 VOC（類型 a），選了 Another Vocal 才載 */
  _avLoad() {
    if (this._avMap) return Promise.resolve(this._avMap);
    if (!this._avP) this._avP = import(scData('karaoke-index.js')).then(m => {
      const V = (m && m.VOC) || {}, out = {};
      for (const id in V) { const a = (V[id] || []).filter(v => v && v[1] === 'a' && v[0]).map(v => [v[0], v[3] || []]); if (a.length) out[id] = a; }
      return (this._avMap = out);
    }).catch(() => { this._avP = null; return null; });
    return this._avP;
  }
  /* 目前這首 Another Vocal 是誰唱的（顯示在音源列旁邊） */
  _avWho(x) {
    const av = x && this._avMap && this._avMap[x.id]; if (!av || !this._avPick || this._avPick.k.indexOf(x.id + ':') !== 0) return '';
    const v = av[this._avPick.i]; return v ? (v[1] || []).map(c => this.charName(c)).filter(Boolean).join('、') : '';
  }
  /* iPhone 連續播放：Safari 只讓「使用者親手按過播放」的那一個 audio 在背景／鎖定畫面繼續出聲，
     每首歌 new 一個新的 audio，鎖定螢幕或切到別的 App 時下一首就會被擋（停在第一首結束）。
     iPhone 改成整個播放器共用同一個 audio，換歌只換 src、在 ended 事件裡同步接著 play()；
     iOS 的音量是唯讀的，淡入淡出與交叉淡化本來就沒作用，所以這個模式直接切歌、也不預載第二個 audio。 */
  _one() { return this._os() === 'ios'; }
  _newAudio(abn) {   // 建 audio（iPhone 共用同一個），載入 metadata 後定位到起播秒（全曲版、no-referrer 繞防盜連）
    const isOst = /^ost:/.test(abn);   // 原聲帶／活動 BGM：網址另外查表，而且一律放完整版（沒有試聽片段）
    const c = this._AC, cands = this._audioCands(isOst ? (this._ostUrl[abn] || '') : 'https://storage.sekai.best/sekai-jp-assets/music/long/' + abn + '/' + abn + '.mp3'), url = cands.shift() || '';
    let a;
    a = new Audio(url);   // iPhone／iPad 以前共用同一個 audio（為了鎖定畫面接下一首），實機上換歌後常被 Safari 誤判播完、一直跳歌；改回每首新建，跟診斷頁能播的作法一致
    a.__sbOwn = true; a._cands = cands;   // __sbOwn：js/sb-fallback.js 不要自己把網址換到鏡像（它換的鏡像沒有音檔），由 _recover 照順序換
    a.preload = 'auto'; try { a.volume = this._one() ? 1 : 0; } catch (e) {}
    a._st = 0; a._sk = 0; a._mx = 0; a._fi = false; a._fo = false; a._lastT = 0; a._spur = 0; a._abn = abn; a._full = isOst; a._live = false; a._rec = false; a._retry = false;
    a._tok = (this._aTok = (this._aTok || 0) + 1);   // 這次載入的序號：iPhone／iPad 共用同一個 audio，舊歌晚到的 play() 失敗要認得出來、不能算到新歌頭上
    // 系統（鎖定畫面、耳機、來電）直接暫停或繼續 audio 時，播放器的狀態跟著變；淡出、曲終、換歌的暫停不算
    a.onprogress = () => { a._dl = Date.now(); };   // 有在收資料：慢，但不是掛住（換來源會從頭載，反而更慢）
    a.onpause = () => { if (a === this._audio && !a._fo && !a._switching && !a.ended && this.state.playAbn) { this._dropOut(); this.setState({ playAbn: '' }); } this._msSoon(); };
    a.onplay = () => { if (a === this._audio && !this.state.playAbn) this.setState({ playAbn: a._abn }); this._msSoon(); };
    a.onloadedmetadata = () => { const st = a._st = this._stOf(a), at = Math.max(st, a._resume || 0); if (!a._resume && this._one()) a._sk = st; a._resume = 0;   /* iPhone／iPad 載入時跳秒會誤丟 ended：等出聲了再跳過空白 */
      if (at && !a._sk) { try { a.currentTime = at; } catch (e) {} } if (a === this._audio) this.setState({ plDur: a.duration || 0 }); };   // _resume：被系統收掉重載後接回原本播到的秒數
    return a;
  }
  _wire(a) {   // 綁定「目前曲」事件：淡入、到點淡出／交叉、結束／錯誤前進
    const c = this._AC; if ((a.currentTime || 0) > (a._lastT || 0)) a._lastT = a.currentTime;   // 預載時已停在起點（跳過開頭空白）：從那裡算起，不然按下一首、播完都會被當成誤報而從頭重播
    a.onplaying = () => { this._errRun = 0; this._deadN = 0; a._switching = false; a._live = true; a._liveAt = Date.now(); if (a._sk) { const k = a._sk; a._sk = 0; if (a.currentTime < k) { try { a.currentTime = k; } catch (e) {} } } if (!a._fi) { a._fi = true; this._fadeTo(a, c.vol, this.state.plFull ? 1.2 : c.fin); } };
    a.ontimeupdate = () => {
      if (a !== this._audio) return;
      { const ct = a.currentTime || 0, lt = a._lastT || 0; if (ct >= lt && ct - lt < 3) a._lastT = ct; }   // 實際播到哪：只認一路往前走的時間（跳到結尾那種不算）
      /* 進度回報：每 400ms 才 setState 一次，播放器收合時不報（renderVals 很重，別為看不到的進度條重算） */
      const now = Date.now();
      if (now - (this._posAt || 0) > 400 && !this.state.playerMin) { this._posAt = now; this.setState({ plPos: a.currentTime || 0, plDur: a.duration || 0 }); }
      if (now - (this._msPosAt || 0) > 2000) { this._msPosAt = now; this._msPos(a); }
      // 完整模式：播到曲終；試聽模式：起播秒 + 片段長
      const full = this.state.plFull || a._full, end = this._endOf(a), ct = a.currentTime;
      if (this._mix && this._mix.hold(a)) return;   // 段落循環、對拍準備中：先不要接下一首
      // iPhone 共用 audio：全曲播到 ended 再接下一首；試聽片段到點就在這個事件裡同步切（不經計時器，背景才不會被擋）
      /* _live：這首真的開始出聲之後才算。Safari 換 src 後會先補發上一首的 timeupdate（currentTime 還是上一首的秒數），以前會被當成這首已經播完 */
      if (this._one()) { a._due = end; if (a._live && !a._fo && a.duration && ct >= end && (!full || end < a.duration)) { a._fo = true; this._onEnded(); } return; }
      if (!a._fo && ct >= end - 12) {
        const ni = this._nextIdx(1), x = this._queue && this._queue.length > 1 && ni >= 0 && ni !== this._qIdx, stop = this._stopEnd;
        const loop = full && !x && !stop && this._queue && ni >= 0, fo = loop ? 0 : full && (!x || stop) ? Math.min(.15, c.fout) : c.fout;   // 後面沒有歌：把尾音播完
        a._due = end - fo; if (ct < a._due) return;
        if (loop) { if (end < a.duration) this._onEnded(); return; }   // 單曲循環：不淡出，播到底直接從頭接（沒有結尾空白的等 onended）
        a._fo = true;
        if (x && !stop) this._crossfade(a); else this._fadeTo(a, 0, fo, () => { if (a === this._audio) this._onEnded(); });
      }
    };
    /* 共用 audio：上一首殘留的 ended 不算。iPad Safari 在載入時跳秒，會剛出聲就丟 ended（實測：每 0.2 秒換一次歌、一直沒聲音）：
       開始出聲 2.5 秒內的 ended 當誤報，從頭重播一次；5 秒內自動換歌超過 5 次就停下來，不要無限循環 */
    a.onseeked = () => { a._lastT = a.currentTime || 0; if (a === this._audio) this._endQ = 0; };   // 使用者拖進度、點歌詞跳轉：從新位置算起
    a.onended = () => {
      if (a !== this._audio || a._fo || !(a._live || !this._one()) || (this._mix && this._mix.hold(a, 1))) return;
      const t = Date.now();
      /* 還沒播到尾（離結尾 4 秒以上）就丟 ended：Safari 誤報。接回實際播到的秒數，不換歌、不算進「一直中斷」；
         同一首第 3 次就整個換一個新的 audio 再接（iPhone 共用的那個可能壞了） */
      const d = a.duration ? this._endOf(a) : 0, lt = a._lastT || 0;
      if (d && d - lt > 4 && (a._spur || 0) < 4) {
        a._spur = (a._spur || 0) + 1;
        this.teleErr('audio-spur ' + (this._os() || 'pc') + ' n' + a._spur + ' ' + Math.round(lt) + '/' + Math.round(d) + (/pjsk/.test(a.src) ? ' mr' : ' sb'));
        if (a._spur >= 3 && this._one() && this._cur) { this._oneEl = null; this._playSong(this._cur); if (this._audio) { this._audio._resume = lt; this._audio._spur = a._spur; } return; }
        try { a.currentTime = lt; a.play().catch(() => {}); } catch (e) {}
        return;
      }
      this._endT = (this._endT || []).filter(x => t - x < 5000).concat(t);
      if (this._endT.length > 5) { this._endT = []; try { a.pause(); } catch (e) {} this.setState({ playAbn: '' }); this._toast('播放一直中斷，已先暫停'); this.teleErr('audio-loop ' + (this._os() || 'pc')); return; }
      this._onEnded();
    };
    /* 台服獨佔曲（如 11011 ハオ、11012 前ノハナシ）的 mp3 只在 sekai-tc-assets 桶，jp 桶 404；
       反過來 JP 曲在 tc 桶也 404。先試 jp、失敗再換 tc 桶重載一次，兩邊都沒有才算真的失敗。 */
    /* 沒有 a.error 的 error 事件是換 src 後殘留的舊事件（load() 中止舊抓取），忽略 */
    const tok = a._tok;
    a.onerror = () => { if (a !== this._audio || a._tok !== tok || !a.error || a.error.code === 1) return; this._recover(a, 'err'); };   // code 1 = 被中止（換歌），不是壞檔
    if (this._mix) this._mix.wire(a);
  }
  /* 音檔的候選來源：sekai.best 日服 → 鏡像 storage.pjsk.moe 日服 → sekai.best 台服 → 鏡像台服（台服獨佔曲只在台服目錄）。
     sekai.best 已判定掛了（js/sb-fallback.js）就先走鏡像，不要每首都先撞一次。 */
  _audioCands(url) {
    const m = /^https:\/\/storage\.sekai\.best\/sekai-(jp|tc)-assets\/(.+)$/.exec(url || '');
    if (!m) return url ? [url] : [];
    const other = m[1] === 'jp' ? 'tc' : 'jp', sb = r => 'https://storage.sekai.best/sekai-' + r + '-assets/' + m[2], mr = r => 'https://storage.pjsk.moe/sekai-' + (r === 'tc' ? 'tw' : 'jp') + '-assets/' + m[2];
    let down = this._one(); try { down = down || !!(window.sbFallback && window.sbFallback.down()); } catch (e) {}   // iPhone／iPad 一律先走鏡像：Safari 載音檔時不管 no-referrer 照樣帶上本站網址，sekai.best 防盜連直接回 403（鏡像不擋）
    const l = down ? [mr(m[1]), mr(other), sb(m[1]), sb(other)] : [sb(m[1]), mr(m[1]), sb(other), mr(other)];
    let own = ''; try { const a = /^music\/long\/([^/]+)\//.exec(m[2]); own = a && window.sbFallback && window.sbFallback.localAudio ? window.sbFallback.localAudio(a[1]) : ''; } catch (e) {}
    return own ? [own].concat(l) : l;   // 素材站沒有音檔、本站自存的歌（js/sb-fallback.js 的 LOCAL_AUDIO）：先放本站的檔
  }
  _altSrc(a) {   // 換下一個候選來源重載（沒有候選了回 false）
    const n = a && a._cands && a._cands.shift();
    if (!n) return false;
    a._fi = false; a._fo = false; a._rec = false; a._retry = false; a._live = false;
    const tok = a._tok; if (a === this._audio && !this.state.playAbn) { try { a.src = n; a.load(); } catch (e) {} return true; }   // 使用者已經按了暫停：只換來源，不要自己又播起來
    try { a.src = n; a.load(); a.play().catch(err => { if (a === this._audio && a._tok === tok && !(err && /Abort|NotAllowed/.test(err.name || ''))) this._recover(a, 'alt:' + ((err && err.name) || '')); }); } catch (e) { return false; }
    return true;
  }
  /* 播放失敗時先確認音檔到底在不在，再決定怎麼辦。以前只要 play() 失敗或丟 error 就當成「這個素材庫沒有」，
     改去台服素材庫找、找不到就跳下一首：iPad 的 Safari 在換歌、網路慢、剛從背景回來時常有「檔案明明在、只是這次沒播起來」的失敗，
     就這樣一路跳下去。現在：檔案在 → 原地重試一次，再失敗就停在這首等使用者按播放（不跳）；檔案真的不在 → 換素材庫，兩邊都沒有才跳下一首。
     onerror 與 play() 失敗兩條路都會進來，同一次載入只處理一次（_rec）。 */
  _recover(a, why) {
    if (!a || a._rec) return;
    a._rec = true;
    const tok = a._tok, url = a.src || '', live = () => a === this._audio && a._tok === tok;
    let p;   // 查檔限 6 秒：以前沒有逾時，素材站卡住不回時這首就停在「載入中」，不重試也不換來源
    try { p = this.fetchT(url, { method: 'HEAD', cache: 'no-store', referrerPolicy: 'no-referrer' }, 6000).then(r => r.ok, () => null); } catch (e) { p = Promise.resolve(null); }
    p.then(ok => {
      if (!live()) return;
      this.teleErr('audio-fail ' + (this._os() || 'pc') + ' ' + why + ' e' + (a.error ? a.error.code : '-') + ' ' + (ok === null ? '?' : ok ? 'ok' : '404') + ' ' + (/pjsk\.moe/.test(url) ? 'mr-' : /sekai\.best/.test(url) ? 'sb-' : '') + (/(tc|tw)-assets/.test(url) ? 'tc' : /jp-assets/.test(url) ? 'jp' : 'other') + (a._retry ? ' retry' : ''));   // 統計用代碼，不翻譯
      if (ok === null && /storage\.sekai\.best/.test(url)) { try { window.sbFallback && window.sbFallback.markDown(); } catch (e) {} }   // 連 sekai.best 都連不上：之後的歌直接走鏡像
      if (ok === false || (ok === null && /storage\.sekai\.best/.test(url))) { if (this._altSrc(a)) return; if (ok === false) { this._audioFail(); return; } }   // 檔案不在：換下一個來源，全都沒有才跳下一首
      if (!a._retry) {   // 檔案在（或查不到）：原地重試一次，接回原本的秒數
        a._retry = true; a._rec = false; a._resume = a.currentTime || 0;
        if (!this.state.playAbn) { try { a.src = url; a.load(); } catch (e) {} return; }
        try { a.src = url; a.load(); a.play().catch(err => { if (live() && !(err && /Abort|NotAllowed/.test(err.name || ''))) this._recover(a, 'retry:' + ((err && err.name) || '')); }); } catch (e) {}
        return;
      }
      if (this._altSrc(a)) return;   // 重試還是不行：換下一個來源（檔案「在」可能只是不帶來源去查才在，播放時帶了來源被擋）
      try { a.pause(); } catch (e) {}
      this.setState({ playAbn: '' }); this._msSoon();
      this._toast('這首這次沒播起來，再按一次播放試試');
    });
  }
  _audioFail() {   // 兩個桶都失敗：連續失敗計數，超過就停，不要把清單一路跳到底或無限重載同一首
    if (!this.state.playAbn) return;   // 暫停中載不到：留在這首，等使用者按播放再說
    this._errRun = (this._errRun || 0) + 1;
    if (this._errRun > Math.min(5, Math.max(2, (this._queue || []).length))) {
      this._killAudio(); this.setState({ playAbn: '' }); this._toast('音檔無法載入，已暫停'); this._errRun = 0; return;
    }
    if (this._queue) { if (this._queue.length > 1 && this._cur) this._markBad(this._cur, 1); this._onEnded(); } else this.setState({ playAbn: '' });
  }
  _markBad(x, now) { (this._dead = this._dead || {})[x.id] = Date.now(); this._toast('「' + (x.title || '') + (now ? '」的音檔載不到，已跳到下一首' : '」的音檔載不到，等一下會跳過'), 3500); }   // 10 分鐘內接歌時先跳過它
  /* 下一首的索引：單曲循環回自己；不循環播到底回 -1；其餘環狀。上一首永遠環狀往回。 */
  _nextIdx(dir) {
    const q = this._queue; if (!q || !q.length) return -1;
    if (dir > 0 && this.state.plRepeat === 'one' && !this._man) return this._qIdx;   // _man：使用者自己按的下一首不受單曲循環影響
    let n = this._qIdx;
    for (let k = 0; k < q.length; k++) {
      n += dir;
      if (n >= q.length) { if (this.state.plRepeat === 'off') return -1; n = 0; }
      if (n < 0) n = q.length - 1;
      const t = this._dead && this._dead[q[n].id]; if (!t || Date.now() - t > 6e5) break;   // 音檔確定載不到的先跳過
    }
    return n;
  }
  _bumpQ() { this.setState(st => ({ plQ: (st.plQ || 0) + 1 })); }
  _preloadNext() {   // 佇列模式：預先載入下一首，消除切歌空檔（iPhone 共用一個 audio，不預載）
    if (this._mix) this._mix.need();
    const q0 = this._queue;   // 隨機播到最後一首：其餘重新洗牌，下一輪換新順序（不會每輪都一樣）
    if (q0 && this.state.plShuffle && q0.length > 2 && this._qIdx === q0.length - 1) { const r = q0.slice(0, -1); for (let i = r.length - 1; i > 0; i--) { const j = this._rnd(i + 1); const t = r[i]; r[i] = r[j]; r[j] = t; } this._queue = r.concat(q0.slice(-1)); this._bumpQ(); }
    clearTimeout(this._pnT);
    const q = this._queue, ni = !this._one() && q && q.length > 1 ? this._nextIdx(1) : -1, nx = ni >= 0 && ni !== this._qIdx ? q[ni] : null;
    const n = this._nextA, pk = (this._pref || this.state.vocalPref) + '|' + (this.state.avChar || 0);
    if (n && nx && n._song === nx && n._pk === pk && !n.error) return;   // 下一首沒變：留著已經載的，不要重抓
    this._disposeAudio(n); this._nextA = null;
    if (nx) this._mkNext(nx, pk);
  }
  _mkNext(nx, pk) {   // 等目前這首緩衝夠了才真的開始抓；已經在快取裡的（js/prefetch.js 的 _pfHas）不用等
    clearTimeout(this._pnT);
    const abn = this.songAbn(nx); if (!abn) return;
    if (!(this._pfHas && this._pfHas(abn)) && !this._ahead()) { this._pnT = setTimeout(() => this._mkNext(nx, pk), this.state.playAbn ? 1000 : 2500); return; }
    const n = this._nextA = this._newAudio(abn); n._song = nx; n._pk = pk;
    /* 預載時就檢查：出錯或 6 秒完全沒回應，馬上換下一個來源，不要等到接歌才發現（以前會空白十幾秒） */
    const bad = hang => {
      if (n !== this._nextA || (hang && n.readyState)) return;
      if (hang && Date.now() - (n._dl || 0) < 4000) { this._pnT = setTimeout(() => bad(1), 4000); return; }
      if (hang && /storage\.sekai\.best/.test(n.src)) { try { window.sbFallback && window.sbFallback.markDown(); } catch (e) {} }
      const u = n._cands && n._cands.shift();
      if (u) { try { n.src = u; n.load(); } catch (e) {} this._pnT = setTimeout(() => bad(1), 6000); return; }
      if (hang || navigator.onLine === false || (this._deadN = (this._deadN || 0) + 1) > 2) return;   // 整個網路不通時不要把歌一首首標成壞的
      this._markBad(nx); this._preloadNext();
    };
    n.onerror = () => { if (n === this._nextA && n.error && n.error.code !== 1) { clearTimeout(this._pnT); bad(0); } };
    this._pnT = setTimeout(() => bad(1), 6000);
    try { n.load(); } catch (e) {}
  }
  _crossfade(cur) {   // 淡出目前曲、同時淡入已預載的下一首（重疊 → 連續不間斷）
    const c = this._AC, fo = c.fout;
    this._dropOut(); this._outA = cur;
    this._fadeTo(cur, 0, fo, () => { if (this._outA === cur) this._dropOut(); else this._disposeAudio(cur); });
    this._qIdx = this._nextIdx(1);
    const nx = this._queue[this._qIdx];
    let n = this._nextA; this._nextA = null; clearTimeout(this._pnT);
    if (n && (n.error || n._song !== nx)) { this._disposeAudio(n); n = null; }
    if (!n) { n = this._newAudio(this.songAbn(nx)); n._song = nx; }
    this._audio = n; this._cur = nx; this._avTake(nx);
    n._fi = true; n._fo = false;   // 手動淡入，避免 onplaying 重複淡入
    this._wire(n);
    this._reSt(n);
    n.play().then(() => this._fadeTo(n, c.vol, fo)).catch(() => this._fadeTo(n, c.vol, fo));
    this.setState({ playAbn: this.songAbn(nx), playerCur: nx.title, playerJkt: nx.jkt || '', plPos: 0, plDur: n.duration || 0 });
    this._msSoon();
    this._preloadNext();
  }
  _avTake(x) { const p = this._avNx && this._avNx[x.id], sd = this._avSeed = (this._avSeed || 0) + 1; if (p && p.k === x.id + ':c' + (this.state.avChar || 0)) { this._avPick = { k: x.id + ':' + sd, i: p.i }; delete this._avNx[x.id]; } }   // 換到這首：沿用預載時抽到的 Another Vocal 版本
  _playSong(song) { if (!song) return; this._cur = song; if (this._dead) delete this._dead[song.id]; this._avTake(song); this._playAbnDirect(this.songAbn(song), song.title, song.jkt || ''); }
  _playAbnDirect(abn, title, jkt) {
    if (!abn) return;
    if (this._kr) this._kr.pause();   // 練歌房正在播：主播放器一開始就先停掉它
    this._dropOut();
    /* 下一首已經預載好、或就是剛聽過的上一首：直接沿用那個 audio，不重新下載 */
    const old = this._one() ? null : [this._nextA, this._prevA, this._audio].find(x => x && x._abn === abn && !x.error && x.src && (x !== this._audio || x.readyState > 1));
    if (old) { if (old === this._nextA) this._nextA = null; else if (old === this._prevA) this._prevA = null; else { this._audio = null; if (old._ft) { clearInterval(old._ft); old._ft = null; } } }
    this._killAudio(true);
    this.setState({ playAbn: abn, playerCur: title || this.state.playerCur, playerJkt: jkt != null ? jkt : this.state.playerJkt, plPos: 0, plDur: 0 });
    this._msSoon();
    const a = this._audio = old ? this._reuse(old) : this._newAudio(abn);
    this._wire(a);
    const tok = a._tok;
    a.play().catch(err => {
      if (a !== this._audio || a._tok !== tok) return;                                          // 已經換歌了（iPhone／iPad 同一個 audio，只能靠序號分辨）
      if (err && err.name === 'AbortError') return;                                             // 被換歌／暫停打斷，不是音檔壞掉：以前會被當成 404 換桶，接著連跳好幾首
      if (err && err.name === 'NotAllowedError') { this.setState({ playAbn: '' }); this._toast('瀏覽器擋下了播放，請再按一次播放鍵'); this.teleErr('audio-blocked ' + (this._os() || 'pc')); return; }   // 瀏覽器擋自動播放：留在清單等使用者按播放
      this._recover(a, 'play:' + ((err && err.name) || ''));                                  // 先查檔案在不在：在就重試、不在才換素材庫或跳下一首
    });
    this._preloadNext();   // 佇列模式先備好下一首
  }
  _onEnded() {   // 手動下一首／自然結束／錯誤時的硬切前進
    const man = this._man, ni = this._nextIdx(1), q = this._queue, a = this._audio; this._man = 0;
    if (!man && this._stopEnd) {   // 睡眠定時「這首播完就停」（js/musicx.js）：停在這首的結尾，不讓下一首先響一下
      const f = this._stopEnd; this._stopEnd = null; try { a && a.pause(); } catch (e) {} this._endQ = 2; this.setState({ playAbn: '' }); this._msSoon(); f(); return;
    }
    if (!q || !q.length || ni < 0) { this._listEnd(man); return; }
    if (!man && ni === this._qIdx && a && a._live && !a.error && this._cur === q[ni] && (this._pref || this.state.vocalPref) !== 'anvo') {   // 單曲循環：同一個 audio 倒回開頭接著播，不重建、沒有空白
      const f = a._fo; a._fo = false; a._fi = true; a._liveAt = Date.now(); a._lastT = a._st;
      try { a.currentTime = a._st; } catch (e) {}
      if (a.paused || a.ended) a.play().catch(() => {});
      if (f) this._fadeTo(a, this._AC.vol, this._AC.fin);
      this.setState({ plPos: a._st }); this._msSoon(); return;
    }
    this._qIdx = ni; this._playSong(q[ni]);
  }
  _listEnd(man) {   // 清單到底（不循環）：手動按的留在這首；自然播完就停，講清楚再按播放會怎樣
    if (man) { if (navigator.onLine !== false) this._toast('已經是最後一首了'); return; }
    if (this._mix && this._mix.listEnd()) return;
    try { if (this._audio) this._audio.pause(); } catch (e) {}
    this._endQ = 1; this.setState({ playAbn: '' }); this._msSoon();
    if (this._queue && this._queue.length && navigator.onLine !== false) this._toast(this._queue.length > 1 ? '清單播完了，按播放會從第一首開始' : '播完了，按播放再聽一次', 3500);
  }
  /* 換到某首但先停著（暫停中刪掉目前這首、重新整理後接回、復原佇列） */
  _cue(song, pos) {
    this._killAudio(); this._cur = song;
    const a = this._audio = this._newAudio(this.songAbn(song)); a._resume = Math.max(0, pos | 0); this._wire(a);
    this.setState({ playerOn: true, playAbn: '', playerCur: song.title || '', playerJkt: song.jkt || '', plPos: a._resume, plDur: 0 });
    this._msSoon(); this._preloadNext();
  }
  /* 佇列的復原：清空、移除、整份換掉之前先記一份，提示上按「復原」就回到原本那首、那一秒 */
  _qSnap() { const q = this._queue, a = this._audio; return q && q.length ? { q: q.slice(), o: (this._queueOrig || q).slice(), i: this._qIdx || 0, c: this._cur, p: a ? a.currentTime || 0 : 0, on: !!this.state.playAbn } : null; }
  _qUndo(s, msg) { if (s) this._qLast = s; if (s) this._toastUndo(msg, () => this._qBack(s), 8000); }
  _qBack(s) {
    this._qLast = null;
    const same = this._audio && this._cur === s.c, x = s.q[s.i];
    this._queue = s.q; this._queueOrig = s.o; this._qIdx = s.i;
    if (same) { this.setState({ playerOn: true }); this._preloadNext(); }
    else if (s.on) { this.setState({ playerOn: true }); this._playSong(x); const a = this._audio; if (a) { if (a.readyState > 0) { try { a.currentTime = s.p; } catch (e) {} } else a._resume = s.p; } }
    else this._cue(x, s.p);
    this._bumpQ();
  }
  /* 把歌放進佇列：now＝插到目前這首後面馬上播（原本的佇列接在後面）、next＝下一首、end＝最後。已經在佇列裡的改成移動位置 */
  _qPut(xs, w) {
    xs = xs.filter(x => this.songAbn(x)); if (!xs.length) return 0;
    const q = this._queue; if (!q || !q.length) { this._queueFrom(xs, xs[0]); return xs.length; }
    const cur = q[this._qIdx], first = xs[0], has = {}; this._qLast = this._qSnap(); xs = xs.filter(x => x.id !== cur.id && !has[x.id] && (has[x.id] = 1));
    const put = l => { const r = l.filter(x => x === cur || !has[x.id]), i = r.findIndex(x => x.id === cur.id); r.splice(w === 'end' ? r.length : i + 1, 0, ...xs); return r; };
    if (xs.length) { this._queueOrig = put(this._queueOrig || q); this._queue = put(q); this._qIdx = this._queue.indexOf(cur); }
    if (w === 'now' && first.id !== cur.id) { this._qIdx++; this._playSong(first); } else { if (w === 'now' && !this.state.playAbn) this._plCtl('play'); this._preloadNext(); }
    this._bumpQ(); return xs.length;
  }
  /* 佇列：從清單「某一首起」連播（清單順序），或把單曲加到尾端 */
  _queueFrom(list, song) {
    const q = (list || []).filter(x => this.songAbn(x));
    let i = q.findIndex(x => x.id === song.id);
    if (i < 0) { q.unshift(song); i = 0; }
    const sn = this._qSnap();
    /* 只有一兩首的清單會一直重播同一首：用同團（不夠再用全部）的歌接下去 */
    const few = q.length < 3 && !(list || [])._only;
    if (few) { const h = {}, u = song.units || [], all = (this.state.songs || []).filter(x => this.songAbn(x)); q.forEach(x => { h[x.id] = 1; }); [all.filter(x => (x.units || []).some(y => u.indexOf(y) >= 0)), all].forEach(l => { l = l.filter(x => !h[x.id]); while (l.length && q.length < 30) { const x = l.splice(this._rnd(l.length), 1)[0]; h[x.id] = 1; q.push(x); } }); }
    this._queue = q; this._queueOrig = q.slice(); this._qIdx = i;
    if (this.state.plShuffle) this._applyShuffle();
    this.setState({ playerOn: true, playerMin: false });
    this._playSong(this._queue[this._qIdx]);
    this._bumpQ(); if (few && q.length > 2 && !sn) this._toast('播完會自動接相近的歌', 2600); this._qSwap(sn, q);
  }
  _qSwap(s, q) { if (s && s.q.length > 1 && (s.o.length !== q.length || s.o.some((x, i) => x.id !== q[i].id))) this._qUndo(s, '已換成新的播放順序'); }   // 整份佇列被換掉：可以復原（同一份清單只是換首歌就不吵）
  _rnd(n) { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); } }   // 洗牌用真亂數：以前的固定公式（LCG）低位有週期，洗出來看得出規律
  _applyShuffle() {   // 目前這首留在原位，其餘洗牌
    const q = this._queue; if (!q || q.length < 3) return;
    const cur = q[this._qIdx];
    const rest = q.filter((_, i) => i !== this._qIdx);
    for (let i = rest.length - 1; i > 0; i--) { const j = this._rnd(i + 1); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    this._queue = [cur].concat(rest); this._qIdx = 0;
  }
  _toast(msg, ms) {
    // 原本只寫進播放器列（plToast），播放器沒開時什麼都看不到；現在一律浮出全站提示，播放器開著時兩邊都顯示
    const u = !!this._undoNext; this._undoNext = false; if (!u) this._undoFn = null;
    this.setState({ toast: msg, toastUndo: u, plToast: this.state.playerOn ? msg : '' });
    clearTimeout(this._toastT); this._toastT = setTimeout(() => { this._undoFn = null; this.setState({ toast: '', toastUndo: false, plToast: '' }); }, ms || 1800);
  }
  /* 車隊頁：把班表上某個時段捲到畫面中間並閃兩下（h＝'20:00'、d＝日期；sel＝改找這個選擇器）。
     班表是切完分頁／日期之後才抓、才畫的，所以等一下再找；找不到（看板沒有那一格、時段不見了）就捲到班表卡片頂端。 */
  _carGoRow(h, d, sel) {
    let n = 0;
    const go = () => {
      const c = document.querySelector(sel || '.car-seat[data-h="' + h + '"][data-d="' + d + '"]'), el = c && c.closest('.car-row,.car-col');
      if (!el && ++n < 12) { setTimeout(go, 200); return; }
      const t = el || document.querySelector('[data-car-guide="day"]'); if (!t) return;
      t.scrollIntoView({ block: el ? 'center' : 'start', behavior: 'smooth' });
      if (el) { el.classList.add('car-flash'); setTimeout(() => el.classList.remove('car-flash'), 3400); }
    };
    setTimeout(go, 250);
  }
  /* 車隊頁：班表開著時每分鐘自己更新一次（別的管理員改的、Discord 報的班以前要按重新整理才看得到），切回分頁時也更新一次。
     彈窗開著、引導中、正在拖、正在送出、游標在輸入框裡都不更新（重畫會打斷操作）；剛更新過（9 秒內）不重抓；離開班表分頁就自己停。
     放在這裡而不是 js/car.js：car.min.js 的大小預算已經到頂。 */
  _carPollOn() {
    if (!this._carPollT) this._carPollT = setInterval(() => this._carPoll(), 60000);
    if (!this._carVis) document.addEventListener('visibilitychange', this._carVis = () => this._carPollT && this._carPoll());
  }
  _carPoll() {
    const s = this.state, a = document.activeElement;
    if (s.page !== 'car' || s.carTab !== 'sched') { clearInterval(this._carPollT); this._carPollT = 0; return; }
    if (document.hidden || s.carPop || s.carTagMgr || s.carGuide || s.carAPick || this._carDrag || this._carActBusy || this._carABusy
      || Date.now() - s.carStAt < 9000 || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) return;
    this.carLoadStates(this.carNo());
  }
  /* 車隊頁：座位／跑者／標記彈窗打開後，游標直接放進第一個要用的欄位（以前停在 ✕ 上，每次排人都要多點一下）。
     只在有滑鼠的裝置做：觸控裝置聚焦輸入框會跳出鍵盤，把座位旁邊的彈窗蓋住。彈窗模板是打開才載的，所以等一下再找。 */
  _carPopFocus() {
    if (!matchMedia('(hover:hover)').matches) return;
    setTimeout(() => { const q = x => document.querySelector('.car-pop ' + x), f = q('input.car-in:not([type=date])') || q('button.car-tag[data-id]') || q('.car-mini.pri'); if (f) f.focus(); }, 150);
  }
  /* 車隊頁：座位彈窗的操作做完，焦點還給那個座位（以前掉回 <body>，鍵盤要從頁首重新走）。
     班表重抓、重畫後原本那顆按鈕已經換掉，所以照時段／座位重新找；my＝成員剛報完班，焦點放到「我已報班」那行字，不放在原地變成「取消報班」的按鈕上。 */
  _carBack(pr, my) {
    const p = this.state.carPop; if (!p) return;
    Promise.resolve(pr).then(() => setTimeout(() => {
      if (this.state.carPop) return;
      const a = document.activeElement, q = '[data-h="' + p.hour + '"][data-d="' + p.date + '"]';
      if (!my && a && a !== document.body) return;
      const el = my ? document.querySelector('.car-my[data-my="' + p.hour + '"]') : document.querySelector(q + '[data-pos="' + p.pos + '"]:is(.car-name,.car-empty),' + q + '[data-pos="' + p.pos + '"] :is(.car-name,.car-empty)');
      if (el) try { el.focus({ preventScroll: true }); } catch (e) {}
    }, 700));
  }
  /* 帶「復原」按鈕的提示（移除收藏這類沒有確認的操作用），5 秒內按都能救回來 */
  _toastUndo(msg, fn, ms) { this._undoFn = fn; this._undoNext = true; this._toast(msg, ms || 5000); }
  /* 會整批覆蓋／清掉本機資料、而且之後要重新載入的操作（匯入備份、清除本站資料）：先把會動到的鍵留底在 sessionStorage，
     重新載入後 js/a11y.js 看到就跳「復原」提示（按了把留底寫回去再重新載入） */
  _undoKeep(msg, keys) { try { const o = {}; keys.forEach(k => { o[k] = localStorage.getItem(k); }); sessionStorage.setItem('sekai-undo', JSON.stringify({ m: msg, o, t: Date.now() })); } catch (e) {} }
  /* ---------- 主題（淺色／深色／跟隨系統） ---------- */
  applyTheme(t) {
    const c = document.documentElement.classList;
    c.remove('theme-dark', 'theme-light');
    if (t === 'dark') c.add('theme-dark'); else if (t === 'light') c.add('theme-light');
    const dark = t === 'dark' || (t === 'auto' && this.mqDark && this.mqDark.matches);
    const m = document.querySelector('meta[name="theme-color"]');
    const sk = this.skinNow();
    const tc = this.SKIN_TC[sk] || ['#eef1f9', '#0c0f1d'];
    if (m) m.content = tc[dark ? 1 : 0];
    try { if (t === 'auto') localStorage.removeItem('sekai-theme'); else localStorage.setItem('sekai-theme', t); } catch (e) {}
    this.syncFrames();
  }
  // 內嵌的經典版 iframe（跑榜小窗／編組／卡池／進階）不會自己知道 App 換了主題，
  // 不同步就會在深色 App 裡出現白色面板
  syncFrames() {
    const lit = this.skinFixed();
    const msg = { sekaiTheme: this.state.theme || 'auto', sekaiTone: lit ? 'ink' : (this.state.tone || 'aurora'), sekaiVisual: lit ? '' : (this.state.vmode || ''), sekaiSkin: this.skinNow() };
    // 存石規劃／豆森工作室／名片拼圖也要同步：以前外層切深色，這三個 iframe 還是米白
    ['miniStudioFrame', 'deckInfoFrame', 'deckProFrame', 'shopFrame', 'b30Frame', 'planFrame', 'mystudioFrame', 'namecardFrame'].forEach(id => {
      const f = document.getElementById(id);
      if (f && f.contentWindow) { try { f.contentWindow.postMessage(msg, '*'); } catch (e) {} }
    });
  }
  // 配色風格（注意：不可叫 TONES，會蓋掉上面卡池類型的 TONES 色表）
  SKINS = [
    { v: 'aurora', n: '全彩', c: '#0eb3c5' }, { v: 'sakura', n: '櫻緋', c: '#e06a92' },
    { v: 'jade', n: '青碧', c: '#2fa98d' }, { v: 'wisteria', n: '藤紫', c: '#8a72c8' },
    { v: 'amber', n: '琥珀', c: '#c98a2e' }, { v: 'ink', n: '墨藍', c: '#4a6da8' }
  ];
  applyTone(t) {
    const c = document.documentElement.classList;
    this.SKINS.forEach(x => c.remove('tone-' + x.v));
    if (t && t !== 'aurora' && !this.skinFixed()) c.add('tone-' + t);
    try { if (!t || t === 'aurora') localStorage.removeItem('sekai-tone'); else localStorage.setItem('sekai-tone', t); } catch (e) {}
    this.syncFrames();
  }
  _b64uBytes(str) { let b = String(str || '').replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return Uint8Array.from(atob(b), c => c.charCodeAt(0)); }
  /* 團體主題色：第四個獨立軸，只換強調色（--accent／--cta／--rainbow），底色與深淺色照舊 */
  applyUnit(u) {
    const c = document.documentElement.classList;
    this.UNIT_OF.forEach(x => c.remove('unit-' + x));
    if (u && this.UNITS[u] && this.skinNow() !== 'literary') c.add('unit-' + u);   // 舞台版：團體主題色就是舞台燈色（應援色）
    try { if (!u) localStorage.removeItem('sekai-unit'); else localStorage.setItem('sekai-unit', u); } catch (e) {}
    this.syncFrames();
  }
  /* 資料檔的建置日期（songs-index／cards-index／event-info 的 BUILT）：列表表頭的「資料更新：2026/12/14」 */
  builtTxt(b) { return b ? this.fmt('資料更新：{0}', String(b).slice(0, 10).replace(/-/g, '/')) : ''; }
  /* 首頁的「即將生日」「最新歌曲」「最新卡片」 */
  homeNewVals(s) {
    if (s.page !== 'home') return {};
    const now = Date.now(), d0 = new Date(now), y = d0.getFullYear(), today = new Date(y, d0.getMonth(), d0.getDate()).getTime(), jp = this.SRV === 'jp';
    const days = (s.charProfiles || []).map(b => { let t = new Date(y, b.m - 1, b.d).getTime(); if (t < today) t = new Date(y + 1, b.m - 1, b.d).getTime(); return { b, n: Math.round((t - today) / 864e5), t }; });
    const hbDays = days.sort((a, b) => a.n - b.n).slice(0, 6).map(({ b, n, t }) => ({ name: this.chS(b.ch) || '#' + b.ch, img: this.charaSd(b.ch), color: this.CHARA_COLOR[b.ch] || 'var(--border)',
      date: this.md(new Date(t)), left: n ? this.fmt('還剩 {0} 天', n) : '今天生日', fg: n ? 'var(--text-2)' : 'var(--accent-deep)', patchJson: JSON.stringify({ dbPick: { kind: 'char', id: b.ch } }) }));
    // 最新歌曲：照這個伺服器的上線時間（日服模式看日服、台服不列日服限定曲），還沒上線的不算
    const pub = x => jp ? (x.jp ? x.published : x.jpp || 0) : (x.jp ? 0 : x.published);
    const DF = [['easy', '#43c93f', 'EASY'], ['normal', '#4599e8', 'NORMAL'], ['hard', '#f0a020', 'HARD'], ['expert', '#f45c9a', 'EXPERT'], ['master', '#a24df0', 'MASTER'], ['append', '#ee4499', 'APPEND']];
    const hnSongs = (s.songs || []).filter(x => pub(x) && pub(x) <= now).sort((a, b) => (pub(b) - pub(a)) || (b.id - a.id)).slice(0, 6).map(x => ({ t: this.songName(x), img: this.songJacket(x.id), date: this.md(new Date(pub(x))),
      lv: DF.filter(d => x.lv[d[0]] != null).map(d => ({ v: x.lv[d[0]], c: d[1], fg: this.fgOn(d[1]), tip: d[2] + ' ' + x.lv[d[0]] })), patchJson: JSON.stringify({ songId: x.id }) }));
    // 最新卡片：cards-extra 的釋出日（台服還沒上線的預定卡不算）
    const X = s.cardX, rel = id => (X && X.extra[id] ? X.extra[id][1] || 0 : 0);
    const hnCards = !X ? [] : (s.rateCards || []).filter(c => rel(c[0]) && rel(c[0]) * 1000 <= now).sort((a, b) => (rel(b[0]) - rel(a[0])) || (b[0] - a[0])).slice(0, 6)
      .map(c => ({ name: this.zh(c[7]), img: this.cardImg(c[8], c[2]), sub: this.chS(c[1]) || '', date: this.md(new Date(rel(c[0]) * 1000)), patchJson: JSON.stringify({ dbPick: { kind: 'card', id: c[0] } }) }));
    return { hbDays, hbEmpty: !hbDays.length, hnSongs, hnSongsWait: !hnSongs.length, hnSongsMore: '{"ssort":"new","sp":1}', hnCards, hnCardsWait: !hnCards.length };
  }
  /* 「看全部」按下去按鈕就消失：焦點移到第一個新出現的項目（新項目插在按鈕原本的位置，所以序號相同） */
  _moreFocus(e, box, patch) {
    const b = e.currentTarget, w = b.closest(box), i = w ? Array.prototype.indexOf.call(w.querySelectorAll('button'), b) : -1, kb = !e.detail;
    this.setState(patch, () => { const n = i < 0 || b.isConnected ? null : w.querySelectorAll('button')[i]; if (n) n.focus({ preventScroll: !kb }); });
  }
  /* 今日摘要：手機先列 4 項，其餘按「看更多」（js/mine.js 會再補生日池，補完也走這支） */
  digestCut(rows) {
    const s = this.state, cut = !!s.mobile && !s.digestAll && rows.length > 4;
    return { digestAllRows: rows, digestRows: cut ? rows.slice(0, 4) : rows, digestEmpty: !rows.length, digestMore: cut, digestMoreN: '看更多（共 ' + rows.length + ' 筆）' };
  }
  /* ===== 今日摘要（首頁）：豆森與應援活動、生日、台服限定、今天的新曲與公告 ===== */
  digestVals(s) {
    if (s.page !== 'home') return {};
    const now = Date.now(), d = new Date(now), W = ['日', '一', '二', '三', '四', '五', '六'];
    const rows = [];
    const ev = this.eventOf(s.live), day = 86400000;   // 活動倒數在主卡、進行中的卡池在「當前主要卡池」，這裡不重複列
    /* 豆森：同類型、同日期的併成一張（鈴、連的生日派對同一天開） */
    const ms = {};
    (s.msEvents || []).forEach(x => {
      if (!(x.s && x.e)) return;
      const on = now >= x.s && now <= x.e; if (!on && !(x.s > now && x.s - now <= 2 * day)) return;
      const k = [x.k === 'bday', x.s, x.e, x.bs || 0].join('|');
      if (ms[k]) { ms[k].l.push(x); return; }
      const g = ms[k] = { x, on, l: [x], r: { patchJson: '{}' } }; rows.push(g.r);
    });
    Object.keys(ms).forEach(k => {
      const { x, on, l, r } = ms[k], bd = x.k === 'bday', i = on ? 0 : x.s - now <= day ? 1 : 2, stT = ['進行中', '明天開始', '後天開始'][i];
      r.ic = bd ? '生日' : '豆森'; r.p = on && bd ? 'bdayparty' : 'calendar';
      r.t = bd ? this.fmt(this.tl(['{0}的豆森生日派對進行中', '{0}的豆森生日派對明天開始', '{0}的豆森生日派對後天開始'][i]), l.map(y => this.tl(this.charShort(y.ch) || '#' + y.ch)).join(s.lang === 'en' ? ' and ' : '、'))
        : '百景競賽「' + l.map(y => y.n).join('」「') + '」' + stT;
      r.s = !on ? this.dr(new Date(x.s), new Date(x.e)) : '到 ' + this.md(new Date(x.e)) + (bd ? '，生日當天 ' + this.md(new Date(x.bs || x.s)) + ' · 看慶典之花攻略' : '，投稿截止後結算');
    });
    (s.supEvents || []).forEach(x => {
      if (!(x.s && x.c)) return;
      if (now >= x.s && now <= x.agg) rows.push({ ic: '應援', t: this.supEventName(x) + '進行中', s: '結算 ' + this.md(new Date(x.agg)) + '（剩 ' + this.dur(x.agg - now) + '），點開試算每天要打幾場', p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
      else if (now > x.agg && now <= x.c) rows.push({ ic: '應援', t: this.supEventName(x) + '已結算', s: '獎勵領取到 ' + this.md(new Date(x.c)), p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
      else if (x.s > now && x.s - now <= 2 * 86400000) rows.push({ ic: '應援', t: this.supEventName(x) + (x.s - now <= 86400000 ? '明天開始' : '後天開始'), s: this.dr(new Date(x.s), new Date(x.agg)), p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
    });
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const bdN = (s.charProfiles || []).filter(b => b.m === d.getMonth() + 1 && b.d === d.getDate()).map(b => this.charShort(b.ch) || '#' + b.ch);   // 同一天生日的併成一列（鈴、連）
    if (bdN.length) rows.push({ ic: '生日', t: bdN.length === 2 ? this.fmt(this.tl('今天是{0}、{1}的生日'), this.tl(bdN[0]), this.tl(bdN[1])) : '今天是' + bdN.join('、') + '的生日', s: '生日池與生日 Live 看日曆', p: 'calendar', patchJson: '{}' });
    // 台服限定（data/tw-extra.js，官方公告）：進行中、或兩天內開始；歌曲追加的話點進去開今天上的那首
    // 同一筆也放在主視覺正下方一條（twxHome）：精簡首頁把今日摘要收進「其他區塊」，台服獨有的活動要一打開就看得到
    const twx = [];
    (this.SRV === 'jp' ? [] : s.twExtra || []).forEach(x => {
      const ts = (x.songs || []).find(z => z[1] >= dayStart && z[1] < dayStart + 86400000), sg = ts && (s.songs || []).find(y => y.id === ts[0]);
      const p = ts ? 'songs' : 'calendar', patchJson = ts ? JSON.stringify({ songId: ts[0] }) : '{}';
      if (now >= x.s && now <= x.e) {
        rows.push({ ic: '台服', t: x.n + '進行中', s: x.note + '（官方公告），到 ' + this.md(new Date(x.e)), p, patchJson });
        twx.push({ st: '進行中', t: x.n, s: (sg ? '今天追加「' + sg.title + '」 · ' : x.note + ' · ') + '官方公告，到 ' + this.md(new Date(x.e)), p, patchJson });
      } else if (x.s > now && x.s - now <= 2 * 86400000) {
        const st = x.s - now <= 86400000 ? '明天開始' : '後天開始';
        rows.push({ ic: '台服', t: x.n + st, s: this.dr(new Date(x.s), new Date(x.e)) + '（官方公告）', p: 'calendar', patchJson: '{}' });
        twx.push({ st, t: x.n, s: this.dr(new Date(x.s), new Date(x.e)) + '（官方公告）', p: 'calendar', patchJson: '{}' });
      }
    });
    (s.songs || []).filter(x => !x.jp && x.published >= dayStart && x.published < dayStart + 86400000).slice(0, 2).forEach(x => rows.push({ ic: '新曲', t: '新曲「' + x.title + '」今天實裝', s: '到歌曲清單看難度與定數', p: 'songs', patchJson: JSON.stringify({ songId: x.id }) }));
    (s.loginBonus || []).filter(x => x.s >= dayStart && x.s < dayStart + 86400000).slice(0, 1).forEach(x => rows.push({ ic: '登入', t: '登入活動「' + x.n + '」今天開始', s: '到 ' + this.md(new Date(x.e)), p: 'calendar', patchJson: '{}' }));
    const newsN = (s.news || []).filter(x => x.s >= dayStart && x.s <= now).length;
    if (newsN) rows.push({ ic: '公告', t: '今天有 ' + newsN + ' 則遊戲公告', s: '點開看全部', p: 'news', patchJson: '{}' });
    const hint = s.pid ? this.planHintText() : '';
    if (hint) rows.push({ ic: '跑榜', t: hint.replace(/ →$/, ''), s: '到計算中心調整目標', p: 'calc', patchJson: JSON.stringify({ ctab: 'plan' }) });
    const lack = this.mstLack();
    if (lack && lack.n) rows.push({ ic: '豆森', t: '豆森還缺 ' + this.n(lack.n) + ' 件家具', s: '可解鎖 ' + this.n(lack.talks) + ' 則對話', p: 'mstalk', patchJson: JSON.stringify({ mstView: 'fix', mstOwnF: 'no', mstStat: 'todo' }) });
    const ticker = [];
    if (ev.id != null && ev.name) ticker.push('Now on stage　第 ' + ev.id + ' 期「' + ev.name + '」');   // 名稱放在「」裡：英日文的句型才對得上
    rows.forEach(r => { if (r.t && ticker.indexOf(r.t) < 0) ticker.push(r.t); });
    ticker.push('SEKAI 資源中心　project-sekai-center.com');
    return { twxHome: twx, twxOn: twx.length > 0, ...this.digestCut(rows.map(r => Object.assign(r, this.tagTone(r.ic)))), digestDate: (d.getMonth() + 1) + '/' + d.getDate() + '（' + W[d.getDay()] + '）', stageTicker: ticker };
  }
  /* ===== .ics 匯出：活動與卡池丟進手機／桌面行事曆 ===== */
  icsText(items) {
    const esc = t => String(t || '').replace(/\\/g, '\\\\').replace(/\r?\n|\r/g, '\\n').replace(/[,;]/g, m => '\\' + m);
    const utc = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = ms => { const x = new Date(ms); return x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0'); };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SEKAI 資源中心//TW', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:SEKAI 資源中心'];
    items.forEach(it => {
      L.push('BEGIN:VEVENT', 'UID:' + it.uid + '@project-sekai-center.com', 'DTSTAMP:' + utc(Date.now()));
      if (it.allDay) { const le = new Date(Math.max(it.start, it.end - 1)); L.push('DTSTART;VALUE=DATE:' + day(it.start), 'DTEND;VALUE=DATE:' + day(new Date(le.getFullYear(), le.getMonth(), le.getDate() + 1).getTime())); }   // 整天事件的 DTEND 不含當天：取「最後一天的隔天」。以前直接寫結束那天，行事曆上會少一天，單日事件還會變成起訖同一天（RFC 5545 不允許）
      else L.push('DTSTART:' + utc(it.start), 'DTEND:' + utc(it.end));
      L.push('SUMMARY:' + esc(it.title));
      if (it.desc) L.push('DESCRIPTION:' + esc(it.desc));
      if (it.url) L.push('URL:' + it.url);
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }
  icsDownload(name, items) {
    if (!items.length) { this._toast('沒有可匯出的項目'); return; }
    const blob = new Blob([this.icsText(items)], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.ics'; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    this._toast('已匯出 ' + items.length + ' 個行事曆項目');
  }
  icsEventItem() {
    const ev = this.eventOf(this.state.live);
    const st = new Date(ev.start_at || ev.started_at || 0).getTime(), en = new Date(ev.aggregate_at || ev.closed_at || ev.aggregated_at || ev.end_at || 0).getTime();
    if (ev.id == null || !st || !en) return null;
    return { uid: 'event-' + ev.id, title: '活動：' + (ev.name || '#' + ev.id), start: st, end: en, desc: '結算 ' + new Date(en).toLocaleString('zh-TW'), url: 'https://project-sekai-center.com/app.html?page=event' };
  }
  icsGachaItems(filter) {
    return (this.state.gachas || []).filter(g => this.pd(g.s) && this.pd(g.e) && (!filter || filter(g))).map(g => ({ uid: 'gacha-' + g.id, allDay: true, title: '卡池：' + g.n, start: this.pd(g.s).getTime(), end: this.pd(g.e).getTime() + 86400000, desc: (g.ch ? '出場：' + g.ch : '') , url: 'https://project-sekai-center.com/app.html?page=gacha' }));
  }
  /* ===== 結果分享（ShareResult 1080×1080）：每種結果整理成「功能 · 期數／小標／答案數字／三格補充」，
     畫圖與預覽視窗在 js/share-result.js（按下才載入）。暱稱與 Player ID 預設不放，視窗裡勾選才加上。 ===== */
  shareSpec(kind) {
    const v = this.renderVals(), s = this.state, ev = this.eventOf ? this.eventOf(s.live) : {};
    const evNo = ev && ev.id != null ? ['第 ' + ev.id + ' 期'] : [];
    const kv = a => (a || []).filter(x => x && x[1] != null && x[1] !== '').slice(0, 3);
    if (kind === 'rank') {
      if (!s.pid) { this._toast('先在首頁綁定玩家 ID'); return null; }
      const pd = s.pdata || {}, st = v.playerStats || [];
      return { ov: ['活動名次', ...evNo], label: '本期名次', big: pd.myRank ? '#' + pd.myRank : '未進前 100',
        kv: kv(st.filter(x => x.k !== 'rank' && x.v !== '—').map(x => [x.l, x.v])), who: (pd.name ? pd.name + ' · ' : '') + 'ID ' + s.pid };
    }
    if (kind === 'rate') return { ov: '卡片收集率', label: v.rateTotalLabel || '全部卡片', big: v.rateTotalPct || '0%', kv: kv((v.rateUnitRows || []).map(x => [x.n, x.pct])) };
    if (kind === 'mst') return { ov: '豆森對話進度', label: '已看過的對話', big: v.mstPct || '0%', kv: kv([['已看過', v.mstDoneN || '0'], ['全部', v.mstTotal || '0']]) };
    if (kind === 'calc') {
      const t = (v.calcTabs || []).find(x => x.v === s.ctab);
      return { ov: [t ? t.n : '計算中心', ...evNo], label: v.resultLabel || '', big: v.resultValue || '—', kv: kv((v.resultStats || []).map(x => [x.l, x.v])) };
    }
    if (kind === 'gachasim') return { ov: ['抽卡模擬', v.gsName || ''], label: '已抽', big: v.gsPulls || '0', unit: '抽', kv: kv([['★4 種類', v.gsGot4], ['PU 入手', v.gsGotPk], ['已花水晶', v.gsSpentAll]]) };
    if (kind === 'recap') {
      const ts = v.recapTiers || [], on = ts.find(x => x.on) || ts[0];
      if (!on) return null;
      return { ov: ['活動回顧', v.recapNo || ''], label: on.t + (v.recapLive ? ' 目前' : ' 終線'), big: on.final, kv: kv(ts.filter(x => x !== on && x.final !== '—').map(x => [x.t, x.final])) };
    }
    return null;
  }
  async shareCard(kind) {
    const spec = this.shareSpec(kind);
    if (!spec) return;
    try {
      const m = await import('./js/share-result.js?v=f5a439f356');
      m.openShareResult(Object.assign({ file: kind, url: location.href, tr: x => this._introTr(x), toast: t => this._toast(t) }, spec));
    } catch (e) { this._toast('圖卡產生失敗'); }
  }
  /* 提問所版型：車隊招募／榜線回報有固定欄位，套範本再填 */
  QA_TPL = {
    recruit: '【車隊招募】\n活動：\n目標名次／PT：\n時段（台灣時間）：\n需求（加成／技能／綜合力）：\n人數：\n聯絡方式（Discord／遊戲內 ID）：\n備註：',
    border: '【榜線回報】\n活動：\n時間（台灣時間）：\nT100：\nT500：\nT1000：\nT2000：\nT5000：\nT10000：\n來源／備註：'
  };
  /* 視覺模式（第三個獨立切換軸）：目前只有「合鳴」一種，用開關而不是像 tone 一樣做多選清單，
     之後要加新方向再擴充 VMODES 即可，寫法照抄 applyTone。 */
  VMODES = [{ v: 'ensemble', n: '合鳴', c: '#4455dd' }];
  applyVisualMode(v) {
    const c = document.documentElement.classList;
    this.VMODES.forEach(x => c.remove('style-' + x.v));
    if (v && !this.skinFixed()) c.add('style-' + v);
    this._skinCss();
    try { if (!v) localStorage.removeItem('sekai-visual'); else localStorage.setItem('sekai-visual', v); } catch (e) {}
    this.syncFrames();
  }
  /* 顯示版本（原版／文青版／舞台版）：跟主題、配色、合鳴不同，它是整套外觀。
     文青版：深藍 × 香檳金、襯線標題與直角細框；舞台版：參考 Awwwards 得獎站——超大頁名、等寬標註、LED 點陣數字、訊號橘與捲動進場。
     這兩版都是固定配色，所以選了之後 tone／unit／合鳴只記住、不套用。樣式在 app.html 的 :root.skin-literary／:root.skin-stage；
     頁首小腳本在第一次繪製前就掛 class、換好 icon，不會先閃一下原版。 */
  SKIN_VERS = [
    { v: '', n: '原版', d: '髮絲線分層、等寬數字，簡潔的資料介面' },
    { v: 'literary', n: '文青版', d: '深藍 × 香檳金、襯線標題與直角細框' },
    { v: 'stage', n: '舞台版', d: '黑白舞台、LED 點陣與譜面軌道，燈色跟著應援色' },
    { v: 'notebook', n: '筆記本版', d: 'Leo/need：橫線筆記本與藍色原子筆，深色是黑板與粉筆' },
    { v: 'idol', n: '偶像版', d: 'MORE MORE JUMP！：雷射膜小卡、粉彩與星星閃粉' },
    { v: 'street', n: '街頭版', d: 'Vivid BAD SQUAD：孔版海報、網點、貼紙與噴漆' },
    { v: 'park', n: '樂園版', d: 'Wonderlands×Showtime：馬戲團海報、條紋帳篷與跑馬燈泡' },
    { v: 'void', n: '留白版', d: '25時、Nightcord見。：近乎全白、髮絲線與極細大字' },
    { v: 'track', n: '音軌版', d: 'VIRTUAL SINGER：VOCALOID 編輯器的鋼琴捲簾與音符方塊' }
  ];
  skinNow() { const c = document.documentElement.classList; return this.SKIN_KEYS.find(k => c.contains('skin-' + k)) || ''; }
  skinFixed() { return !!this.skinNow(); }
  applySkin(v) {
    v = this.SKIN_KEYS.includes(v) ? v : '';
    this._skinClass(v);
    try { if (v) localStorage.setItem('sekai-skin', v); else localStorage.removeItem('sekai-skin'); } catch (e) {}
    // 另外三軸照原本的選擇重套一次：它們看目前是不是固定配色的版本決定要不要掛 class
    this.applyTone(this.state.tone || 'aurora');
    this.applyUnit(this.state.unit || '');
    this.applyVisualMode(this.state.vmode || '');
    this.applyTheme(this.state.theme || 'auto');
    this._skinIcons(v);
    this._skinFonts(v);
    this._stageFx();
  }
  _skinClass(v) {
    const c = document.documentElement.classList;
    this.SKIN_KEYS.forEach(k => c.toggle('skin-' + k, v === k));
    c.toggle('skin-sekai', !!this.SKIN_SEKAI[v]);
    this._skinCss();
  }
  /* 顯示版本與合鳴的樣式（css/skins.css，從主樣式表拆出來，首屏少 22 KB）：有掛 skin-*／style-ensemble 才載。
     一律放在 <body> 最後，排在主樣式表之後，同權重時照舊是版本規則贏（跟拆出來以前同一個層疊順序）。 */
  _skinCss() {
    if (!/(?:^|\s)(?:skin-|style-ensemble)/.test(document.documentElement.className)) return;
    let l = document.getElementById('sc-skins');
    if (!l) { l = document.createElement('link'); l.id = 'sc-skins'; l.rel = 'stylesheet'; l.href = './css/skins.css?v=3d6a39361e'; }
    if (l.parentNode !== document.body || l.nextElementSibling) document.body.appendChild(l);
  }
  // 分頁 icon、主畫面 icon 與 PWA manifest 跟著版本（開站時由 app.html 頁首的小腳本先換一次）；各版的檔名都是 icon-<版本>…
  SKIN_ICONS = { '': ['./icons/icon.svg', './favicon.ico', './icons/icon-180.png', './manifest.webmanifest'] };
  _skinIcons(v) {
    const I = v ? ['./icons/icon-' + v + '.svg', './icons/icon-' + v + '-48.png', './icons/icon-' + v + '-180.png', './manifest-' + v + '.webmanifest'] : this.SKIN_ICONS[''];
    const set = (sel, href) => { const el = document.querySelector(sel); if (el && el.getAttribute('href') !== href) el.setAttribute('href', href); };
    set('link[rel="icon"][type="image/svg+xml"]', I[0]);
    set('link[rel="icon"][sizes="48x48"]', I[1]);
    set('link[rel="apple-touch-icon"]', I[2]);
    set('link[rel="manifest"]', I[3]);
  }
  /* 各版本自己的字，只有選了那一版才下載。舞台版每個字族分開一個 link：Google Fonts 只要一個字族參數錯，整份 CSS 就 400 */
  SKIN_FONTS = {
    literary: ['family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Noto+Serif+TC:wght@600;700'],
    stage: ['family=Archivo:wdth,wght@62..125,100..900', 'family=Doto:wght@100..900', 'family=JetBrains+Mono:wght@400;500;600;700', 'family=Noto+Sans+TC:wght@700;900'],
    notebook: ['family=LXGW+WenKai+TC:wght@300;400;700', 'family=Caveat:wght@500;700'],
    idol: ['family=Chiron+GoRound+TC:wght@400;600;800', 'family=Fredoka:wght@500;600;700'],
    street: ['family=Anton', 'family=Permanent+Marker', 'family=Noto+Sans+TC:wght@700;900'],
    park: ['family=Rye', 'family=Noto+Serif+TC:wght@700;900'],
    void: ['family=Noto+Sans+TC:wght@200;300;400', 'family=Inter+Tight:wght@200;300;400;500'],
    track: ['family=Chakra+Petch:wght@500;600;700', 'family=Noto+Sans+TC:wght@700;900']
  };
  _skinFonts(v) {
    (this.SKIN_FONTS[v] || []).forEach((q, i) => {
      const id = 'sc-fonts-' + v + '-' + i;
      if (document.getElementById(id)) return;
      const l = document.createElement('link');
      l.id = id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?' + q + '&display=swap';
      document.head.appendChild(l);
    });
  }
  /* 舞台版的游標光圈：跟著滑鼠、移到可點的東西上會放大。只在舞台版、有滑鼠（pointer: fine）、
     沒開「減少動態效果」、動畫不是「精簡」時建立；換回其他版本就拆掉。原生游標照常顯示，光圈只是裝飾。 */
  _stageFx() {
    let want = false;
    try { want = this.skinNow() === 'stage' && this.props.motion !== 'subtle' && !!window.matchMedia && matchMedia('(pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (want && !this._stCur) {
      const el = document.createElement('div'); el.className = 'st-cursor'; el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
      const st = { el, x: -100, y: -100, tx: -100, ty: -100, raf: 0 };
      const tick = () => {
        st.x += (st.tx - st.x) * .24; st.y += (st.ty - st.y) * .24;
        el.style.transform = 'translate3d(' + st.x.toFixed(1) + 'px,' + st.y.toFixed(1) + 'px,0)';
        st.raf = Math.abs(st.tx - st.x) + Math.abs(st.ty - st.y) > .4 ? requestAnimationFrame(tick) : 0;
      };
      st.move = e => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        st.tx = e.clientX; st.ty = e.clientY; el.classList.add('vis');
        const t = e.target; el.classList.toggle('on', !!(t && t.closest && t.closest('a,button,[role="button"],input,select,textarea,label,summary')));
        if (!st.raf) st.raf = requestAnimationFrame(tick);
      };
      st.out = e => { if (!e.relatedTarget) el.classList.remove('vis'); };
      st.down = () => el.classList.add('down'); st.up = () => el.classList.remove('down');
      document.addEventListener('pointermove', st.move, { passive: true }); document.addEventListener('mouseout', st.out);
      document.addEventListener('pointerdown', st.down); document.addEventListener('pointerup', st.up);
      this._stCur = st;
    } else if (!want && this._stCur) {
      const st = this._stCur;
      document.removeEventListener('pointermove', st.move); document.removeEventListener('mouseout', st.out);
      document.removeEventListener('pointerdown', st.down); document.removeEventListener('pointerup', st.up);
      if (st.raf) cancelAnimationFrame(st.raf); st.el.remove(); this._stCur = null;
    }
  }
  cycleTheme(e) {   // 淺色 → 深色 → 跟隨系統 → 淺色…
    const next = { light: 'dark', dark: 'auto', auto: 'light' }[this.state.theme] || 'light';
    this._reveal(e, () => { this.setState({ theme: next }); this.applyTheme(next); });
    // 只有圖示看不出三段循環到哪了（觸控裝置也看不到 title），切完說一聲
    this._toast('已切到' + ({ light: '淺色', dark: '深色', auto: '跟隨系統' }[next]) + '主題');
  }
  /* 換主題／配色：新畫面從按下的按鈕位置圓形擴散開（View Transitions 拍下舊畫面、新畫面用 clip-path 圓形展開）。
     不支援、減少動態效果、motion=subtle 時直接換。 */
  _reveal(e, run) {
    if (!this._vtOk()) { run(); return; }
    let x = window.innerWidth - 40, y = 30;
    try { const r = e && e.currentTarget && e.currentTarget.getBoundingClientRect(); if (r && r.width) { x = r.left + r.width / 2; y = r.top + r.height / 2; } } catch (err) {}
    const R = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    const de = document.documentElement;
    let t = null;
    de.classList.add('vt-reveal');
    try { t = document.startViewTransition(() => window.ReactDOM.flushSync(run)); } catch (err) { t = null; }
    if (!t) { de.classList.remove('vt-reveal'); run(); return; }
    t.ready.then(() => de.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + Math.ceil(R) + 'px at ' + x + 'px ' + y + 'px)'] },
      { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
    const done = () => de.classList.remove('vt-reveal');
    t.finished.then(done, done);
  }
  _shuffleList(list) {   // 洗牌 → 建立連播佇列（存歌曲物件，音源版本於播放時解析）並播放
    if (!list || !list.length) return;
    const sn = this._qSnap();
    for (let i = list.length - 1; i > 0; i--) { const j = this._rnd(i + 1); const t = list[i]; list[i] = list[j]; list[j] = t; }
    this._queue = list.slice(); this._queueOrig = list.slice(); this._qIdx = 0;
    this.setState({ playerOn: true, playerMin: false, plShuffle: true });
    this._playSong(this._queue[0]);
    this._bumpQ(); this._qSwap(sn, this._queueOrig);
  }
  dur(ms) {
    if (ms == null) return '—';
    if (ms <= 0) return '已結束';
    const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000),
          m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000);
    return d > 0 ? d + ' 天 ' + h + ':' + String(m).padStart(2, '0') : h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  }
  /* 卡池類型的白話說明與新手建議（鍵是 TONES 的顯示名稱）：類型標籤點了跳說明（_gTip），卡池詳情底下也寫一次 */
  GTIP = {
    '限定池': ['限定池：這期的機率提升卡只在這段期間抽得到，錯過要等復刻，通常隔一年以上。', '新手建議：喜歡這幾位角色再抽，不然建議把水晶存到 FES 池（★4 機率是平常的兩倍）。'],
    'FES 池': ['FES 池：★4 機率是平常的兩倍（6%），還有只在 FES 才抽得到的限定卡，錯過要等下一次 FES。', '新手建議：★4 機率加倍又有限定卡，是新手最值得花水晶的池。'],
    '生日池': ['生日池：角色生日前後開放，出的是生日限定卡（不是 ★4），天井 100 抽，一年只有一次。', '新手建議：生日卡主要是收藏，對分數幫助不大；推的角色再抽，不然先存水晶。'],
    '復刻池': ['復刻池：以前的限定卡再開一次，可以補抽當初錯過的卡。', '新手建議：有特別想補的限定卡再抽，不然先存水晶。'],
    '常駐池': ['常駐池：這期的機率提升卡之後會留在一般招募裡，錯過了以後也抽得到。', '新手建議：不急著抽；除非很想要這幾張卡，建議把水晶存到限定池或 FES 池。'],
    '有償池': ['有償池：只能用付費水晶（花錢買的）抽，通常有次數限制。', '新手建議：要花錢，不必勉強；免費水晶抽不了這池。'],
    '免費池': ['免費池：不花水晶的免費招募，期間內每天記得抽。', '新手建議：免費的，每天上線順手抽完。'],
    '禮物池': ['禮物池：用付費水晶買的禮物包，內容固定或必中，屬於付費商品。', '新手建議：要花錢，看清楚內容再決定。'],
    '新手池': ['新手池：新手或回歸玩家專屬的招募，通常有折扣或自選 ★4。', '新手建議：多為付費水晶 3000 限 1 次，或使用專用券；免費水晶抽不了這池。'],
    '選角池': ['選角池：可以自己指定角色的招募，抽到指定的角色另有獎勵。', '新手建議：先選你最喜歡的角色。'],
    'WL 池': ['WL 池：World Link 活動期間的限定池，機率提升卡只在這段期間抽得到。', '新手建議：喜歡這幾位角色再抽，不然先存水晶。'],
    'WL 支援': ['WL 支援：World Link 活動配套的招募，抽到的卡跟活動加成有關。', '新手建議：有在跑這期 World Link 再考慮。'],
    '其他': ['其他：不屬於上面分類的招募（例如必中券、活動配套池），內容看卡池詳情。', '']
  };
  /* 點類型標籤（首頁卡池卡片、近期卡池、卡池列表）：在標籤下方跳一句白話說明，不開卡池詳情。
     首頁卡片整張是按鈕，所以在捕獲階段先攔下來；別處點一下、捲動、Esc、7 秒後收起 */
  _gTipClick(e) {
    const p = this._gtp, cl = s => e.target && e.target.closest ? e.target.closest(s) : null;
    let el = cl('.gtag,.gp-tags>span:first-child,button[data-gid]>span:first-child');
    // 手機上卡片與列表列的 ::after 往外擴大點擊範圍，點擊目標會是整張卡或整列：改用點擊座標判斷有沒有點在類型標籤上（鍵盤觸發的 click 座標是 0，不會誤中）
    const b = !el && cl('[data-gid]'), c = b && (b.querySelector('.gtag,.gp-tags>span:first-child') || (b.matches('button') ? b.firstElementChild : null));
    if (c && e.clientX) { const r = c.getBoundingClientRect(); if (e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4) el = c; }
    const t = el && this.GTIP[(el.textContent || '').trim()];
    if (!t) { if (p && !p.hidden && !p.contains(e.target)) p.hidden = true; return; }
    e.preventDefault(); e.stopPropagation();
    this._gTip(el, t[0]);
  }
  _gTip(el, txt) {
    let p = this._gtp;
    if (!p) {
      p = this._gtp = document.createElement('div'); p.className = 'gtip-pop'; p.setAttribute('role', 'status'); document.body.appendChild(p);
      const off = () => { p.hidden = true; };
      window.addEventListener('scroll', off, { passive: true }); document.addEventListener('keydown', ev => { if (ev.key === 'Escape') off(); });
    }
    if (!p.hidden && p._for === el) { p.hidden = true; return; }   // 再點同一個標籤就收起
    p._for = el; p.textContent = txt; p.hidden = false;
    const r = el.getBoundingClientRect(), w = Math.min(300, innerWidth - 24);
    p.style.width = w + 'px'; p.style.left = Math.max(12, Math.min(r.left, innerWidth - w - 12)) + 'px';
    const h = p.offsetHeight; p.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
    clearTimeout(this._gtpT); this._gtpT = setTimeout(() => { p.hidden = true; }, 7000);
  }
  tone(t) {
    const f = this.TONES.find(x => x[0] === t) || ['', 'ot', t || '其他'];
    return { bg: 'var(--' + f[1] + '-bg)', fg: 'var(--' + f[1] + '-fg)', label: f[2] };
  }
  unitOf(u) {
    if (!u) return null;
    for (const k in this.UNITS) if (this.UNITS[k].keys.some(x => u.includes(x))) return k;
    return null;
  }

  /* 排名資料的最後一道備援：每次成功就把即時前百／榜線存在這台裝置（localStorage，6 小時內有效）；
     直連、本站代理、Haruki 全部失敗時拿這份出來，回應帶 _stale_at（存下的時間），畫面標「N 分鐘前的資料」。 */
  RANK_LKG_TTL = 6 * 3600 * 1000;
  _rankLkgKey(path) { return /^\/event\/live\/(top100|border)$/.test(path) ? 'sekai-rank-lkg:' + (this.SRV || 'tw') + ':' + path : ''; }
  _rankLkgSave(path, j) {
    const k = this._rankLkgKey(path);
    if (!k || !j || j._stale_at) return;
    try { localStorage.setItem(k, JSON.stringify({ at: Date.now(), j })); } catch (e) { /* 空間不夠就算了 */ }
  }
  _rankLkgLoad(path) {
    const k = this._rankLkgKey(path);
    if (!k) return null;
    try {
      const o = JSON.parse(localStorage.getItem(k) || 'null');
      if (!o || !o.j || !o.at || Date.now() - o.at > this.RANK_LKG_TTL) return null;
      return Object.assign({}, o.j, { _stale_at: o.at });
    } catch (e) { return null; }
  }
  /* 排名回應的內容檢查：HTTP 200 但內容不對（{error:…}、空物件、缺排名陣列）也算這個來源失敗，換下一個 */
  rankShapeOk(path, j) {
    if (!j || typeof j !== 'object') return false;
    if (Array.isArray(j)) return true;
    const hasArr = Object.keys(j).some(k => Array.isArray(j[k]));
    if (!hasArr && (j.error || j.message || j.detail)) return false;
    if (!hasArr && /\/(top100|border)$/.test(path)) return false;
    return true;
  }
  /* 同一個路徑還在抓就共用那一次：自動輪詢、手動重整、歷代分頁常同時要 /event/live/top100，以前各打一次（每次最多三個來源） */
  apiFetch(path) {
    const m = this._apiIn || (this._apiIn = {});
    if (m[path]) return m[path];
    const p = m[path] = (async () => {
      try {
        const j = await this._apiFetchRaw(path);
        this._rankLkgSave(path, j);
        return j;
      } catch (e) {
        const c = this._rankLkgLoad(path);
        if (c) return c;
        throw e;
      }
    })();
    const done = () => { if (m[path] === p) delete m[path]; };
    p.then(done, done);
    return p;
  }
  async _apiFetchRaw(path) {
    if (this.SRV === 'jp') {
      // 日服沒有 HiSekai：排名類路徑走自家 Worker 的日服中繼，其餘（玩家檔案等）日服查不到
      if (!/^\/event\/((live|\d+)\/(top100|border)|list)$/.test(path)) throw new Error('日服沒有這項資料');
      const r = await this.fetchT(this.GAMES_API + '/haruki/jp' + path, { headers: { Accept: 'application/json' } }, 12000);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = await r.text();
      const jj = JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"'));
      if (!this.rankShapeOk(path, jj)) throw new Error('bad body');
      return jj;
    }
    const url = this.API + path;
    // 直連 → 自家 Worker 代理（30 秒邊緣快取）。以前最後還有 corsproxy／allorigins 兩個公共代理，現在一個回 401、一個 522，
    // 只是讓失敗多等 16 秒，拿掉了（js/core.js 同步拿掉）。
    /* 排名類路徑多一個來源：自家 Worker 的 Haruki 備援（遊戲原始資料轉成 HiSekai 同樣的欄位，回應帶 source:'haruki'）。 */
    const hk = /^\/event\/((live|\d+)\/(top100|border)|list)$/.test(path) ? [this.GAMES_API + '/haruki' + path] : [];
    const tries = [url, this.GAMES_API + '/proxy/hisekai' + path].concat(hk);
    /* 每個來源最多等 8 秒（以前沒有逾時：HiSekai 卡住不回時，後面的備援全部跟著乾等）；
       上次成功的來源排第一個，直連被擋的人不必每次都先撞一次牆 */
    const pref = this._apiPref || 0, order = tries.map((u, i) => i).sort((a, b) => (a === pref ? -1 : b === pref ? 1 : a - b));
    let err, stale = null;
    for (const i of order) {
      try {
        const r = await this.fetchT(tries[i], { headers: { Accept: 'application/json' } }, 8000);
        if (r.status === 404 && /^\/user\//.test(path)) { err = Object.assign(new Error('HTTP 404'), { status: 404 }); break; }   // 查無此 ID：不必再試別的來源
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const text = await r.text();
        // 19 位大整數 userId > Number.MAX_SAFE_INTEGER，直接 JSON.parse 會失精 → 名次比對比不中；先把「字串key: 16位以上整數」轉字串
        const j = JSON.parse(text.replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"'));
        // 200 但內容不對（錯誤訊息、缺排名陣列）也換下一個來源
        if (!this.rankShapeOk(path, j)) throw new Error('bad body');
        // 本站代理在 HiSekai 掛掉時回「最後一份好資料」（帶 _stale_at）：先記著，後面的 Haruki 拿得到新的就用新的
        if (j && j._stale_at) { if (!stale) stale = j; continue; }
        this._apiPref = i < 2 ? i : 0;   // 只記直連與自家代理；備援來源不黏住，下次還是先試正規的
        return j;
      } catch (e) { err = e; }
    }
    if (stale) return stale;
    if (err && err.status === 404) throw err;
    this.teleErr('api ' + path + '：' + ((err && err.message) || 'fetch failed'), 'dat');   // 三個來源都失敗才算一次資料載入失敗
    throw err || new Error('fetch failed');
  }
  /* 帶逾時的 fetch：外部 API 卡住不回時不要讓畫面一直轉圈 */
  fetchT(url, opts = {}, ms = 8000) {
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout && !opts.signal) return fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
    if (typeof AbortController === 'undefined' || opts.signal) return fetch(url, opts);
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    return fetch(url, { ...opts, signal: c.signal }).finally(() => clearTimeout(t));
  }

  /* 榜線段位端點壞掉時（2026-09 第 180 期 WL 終章：HiSekai /event/live/border 回 500、top100 正常），
     從前百補一份只有 T100 的榜線，WL 各章同樣取該章第 100 名。標 partial，畫面照常顯示前百。 */
  bordersFromTop(top) {
    if (!top) return null;
    const t100 = rows => (rows || []).filter(r => r && Number(r.rank) === 100).map(r => ({ rank: 100, score: r.score }));
    const out = {};
    ['id', 'name', 'start_at', 'closed_at', 'aggregate_at', 'ranking_announce_at', 'source', 'via'].forEach(k => { if (top[k] != null) out[k] = top[k]; });
    out.player_border_rankings = t100(top.player_top_100_rankings);
    if (Array.isArray(top.world_link_top_100_rankings)) {
      out.world_link_border_rankings = top.world_link_top_100_rankings.map(c => {
        const ch = Object.assign({}, c); delete ch.player_top_100_rankings; delete ch.player_rankings;
        ch.player_border_rankings = t100(c.player_top_100_rankings || c.player_rankings);
        return ch;
      });
    }
    out.partial = true;
    return out;
  }
  /* 結算後到官方終線公布前（約 10 分鐘），HiSekai 的段位榜線只剩 T100，其他段整個清空：分段榜線、活動總覽的終線表
     都只剩一列，看起來像壞掉。這段時間用結算前最後一筆快照（公用時序＋本機）補回各段，標 _snap（快照時間）；
     快照也沒有的段標 _wait（畫面寫「等待官方公布」）。官方段位一回來就原樣用官方的。結果帶 _settle。 */
  SETTLE_TIERS = [100, 200, 300, 400, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 10000, 20000, 40000, 60000, 80000, 100000];
  settleFill(brd, top) {
    try {
      const ev = this.eventOf(top || brd), end = new Date(ev.aggregate_at || ev.closed_at || 0).getTime();
      if (this.SRV === 'jp' || ev.id == null || !end || Date.now() < end) return brd;
      if (this.bordersOf(brd).some(t => t.rank !== 100 && !t.snapAt)) return brd;   // 官方段位已經回來
      const snaps = this.snapList(ev.id).filter(x => x[0] <= end + 60000 && (x[1] || []).filter(t => t[1] != null).length > 1);
      const last = snaps[snaps.length - 1], at = {};
      if (last) last[1].forEach(([r, v]) => { if (v != null) at[r] = v; });
      const raw = ((brd && (brd.player_border_rankings || brd.borderRankings)) || []).filter(r => r && Number(r.rank) === 100 && !r._snap);
      const ranks = this.SETTLE_TIERS.concat(Object.keys(at).map(Number)).filter((r, i, a) => a.indexOf(r) === i).sort((a, b) => a - b);
      const rows = ranks.map(r => r === 100 && raw[0] ? raw[0] : at[r] != null ? { rank: r, score: at[r], name: '', _snap: last[0] } : { rank: r, score: 0, name: '', _wait: 1 });
      const out = Object.assign({}, brd || this.bordersFromTop(top) || {}, { player_border_rankings: rows, _settle: last ? last[0] : -1 });
      delete out.borderRankings;
      return out;
    } catch (e) { return brd; }
  }

  /* 榜線的「第 100 名」那一階直接取前百榜的第 100 名，其他段位照舊。
     HiSekai 的榜線端點更新比前百慢（2026-09-30 第 181 期：前百第 100 名 1,490,668、榜線 T100 還停在 1,484,280），
     同一頁兩個「第 100 名」對不上。已結算的期數兩邊相同，套了等於沒變。

     - 前百拿不到、不足 100 人、兩邊期數對不上 → 原樣回傳；整段包 try，任何意外都退回原本的榜線，
       絕不因為多看一眼前百而讓原本查得到的榜線壞掉。
     - 回傳新物件，不改動 API 回應本身。
     - 兩種形狀都認：即時（player_border_rankings／world_link_border_rankings，章節用 chapter 對）
       與用期數查（borderRankings／userWorldBloomChapterRankingBorders，章節用 gameCharacterId 對）。
       自家 Worker 的 Haruki 備援連「用期數查」都回即時形狀，而且章節同時帶 player_border_rankings 與
       player_borders 兩個鍵指向同一個陣列，所以每個認得的鍵都要換。
     - 換進來的那筆拿掉前百才有的時速／周回欄位：分段榜線的列沒有這些資料（顯示 —、不能點開詳情），
       只有 T100 多出來版面就變了。名字、分數、頭像照常換成前百第 100 名。 */
  t100Merge(brd, top) {
    try {
      if (!brd || !top || typeof brd !== 'object' || typeof top !== 'object' || brd.partial) return brd;
      // 用期數查的前百回應沒有期數欄位，兩邊都有值才比
      const idOf = d => { const e = this.eventOf(d); return e.eventId != null ? e.eventId : e.id; };
      const be = idOf(brd), te = idOf(top);
      if (be != null && te != null && String(be) !== String(te)) return brd;
      const TOPK = ['player_top_100_rankings', 'top_100_player_rankings', 'player_rankings', 'rankings', 'ranking'];
      const BRDK = ['player_border_rankings', 'borderRankings', 'player_borders', 'border_rankings', 'borders'];
      const pick = t => {
        if (!t || typeof t !== 'object') return null;
        const a = TOPK.map(k => t[k]).find(Array.isArray);
        const r = (a || []).find(x => x && Number(x.rank) === 100 && x.score != null && isFinite(Number(x.score)));
        if (!r) return null;
        const o = Object.assign({}, r, { rank: 100 });
        ['last_score', 'last_1h_stats', 'last_3h_stats', 'last_24h_stats', 'last_played_at'].forEach(k => { delete o[k]; });
        return o;
      };
      const patch = (holder, row) => {
        if (!row) return holder;
        let out = holder;
        const done = new Map();          // 同一個陣列掛在兩個鍵上時只換一次，換完兩個鍵仍指向同一份
        BRDK.forEach(k => {
          const a = holder[k];
          if (!Array.isArray(a)) return;
          let b = done.get(a);
          if (!b) {
            b = a.slice();
            const i = b.findIndex(x => x && Number(x.rank) === 100);
            // 前百第 100 名比榜線原值還低＝前百那份比較舊（第 100 名的分數線只會往上；用期數查的前百與榜線
            // 在上游各自快取 1 小時）→ 這個陣列不換
            if (i >= 0 && Number(b[i].score) > Number(row.score)) b = a;
            else if (i >= 0) b[i] = row;
            else {
              // 本來沒有 100 這一階：照陣列自己的方向插進去（即時是 100→大、用期數查是大→100）
              const rk = b.map(x => Number(x && x.rank));
              const desc = rk.length > 1 && rk[0] > rk[rk.length - 1];
              let j = rk.findIndex(v => desc ? v < 100 : v > 100);
              if (j < 0) j = b.length;
              b.splice(j, 0, row);
            }
            done.set(a, b);
          }
          if (b === a) return;
          if (out === holder) out = Object.assign({}, holder);
          out[k] = b;
        });
        return out;
      };
      let out = patch(brd, pick(top));
      // World Link：每一章用「同一章」前百的第 100 名
      const topCh = [].concat(Array.isArray(top.world_link_top_100_rankings) ? top.world_link_top_100_rankings : [],
        Array.isArray(top.userWorldBloomChapterRankings) ? top.userWorldBloomChapterRankings : []).filter(c => c && typeof c === 'object');
      if (topCh.length) {
        const chOf = c => (c.chapter != null ? Number(c.chapter) : null);
        const gcOf = c => { const v = c.character != null ? c.character : c.gameCharacterId; return v != null ? Number(v) : null; };
        const findTop = c => {
          const a = chOf(c), g = gcOf(c);
          if (a != null) { const hit = topCh.find(t => chOf(t) === a); if (hit) return hit; }
          return g != null ? (topCh.find(t => (a == null || chOf(t) == null) && gcOf(t) === g) || null) : null;
        };
        ['world_link_border_rankings', 'userWorldBloomChapterRankingBorders'].forEach(k => {
          if (!Array.isArray(brd[k]) || !brd[k].length) return;
          let changed = false;
          const arr = brd[k].map(c => {
            if (!c || typeof c !== 'object') return c;
            const n = patch(c, pick(findTop(c)));
            if (n !== c) changed = true;
            return n;
          });
          if (changed) { if (out === brd) out = Object.assign({}, brd); out[k] = arr; }
        });
      }
      return out;
    } catch (e) { return brd; }
  }

  /* 榜線時序（data/history/<期>.json＋Worker /snaps，約 500 KB）只有這些地方用得到：分析頁、活動總覽、
     排名頁的 WL 個榜分頁與詳情面板、計算中心的活動試算、首頁的「我的詳情」。其他頁不抓。 */
  LIVE_PAGES = ['rank', 'home', 'event', 'analysis', 'calc', 'assistant', 'hubEvent'];   // 60 秒輪詢即時排名的頁
  _histWanted(s) {
    s = s || this.state;
    return s.page === 'analysis' || s.page === 'event'
      || (s.page === 'rank' && (s.rankTab === 'wl' || !!s.detail))
      || (s.page === 'calc' && (s.ctab === 'plan' || (s.ctab === 'ep' && !s.calcAdv)))   // 簡易模式的「本期預測分數線」跟活動總覽、分析中心用同一份時序，數字才會一樣
      || (s.page === 'home' && !!s.detail);
  }
  _histTick() {   // componentDidUpdate：頁面／分頁／詳情面板一變就看要不要抓（涵蓋 go()、分頁籤、深連結、返回鍵）
    const s = this.state, k = s.page + '|' + s.ctab + (s.calcAdv ? 1 : 0) + '|' + s.rankTab + '|' + (s.detail ? 1 : 0);
    if (k === this._histK) return;
    this._histK = k;
    if (this._histWanted(s)) this.loadBorderHistory(); else this.loadSnapRecent();
  }
  async loadLive() {
    const t0 = this._liveAt = Date.now();
    try {
      // 前百與榜線分開抓：以前 Promise.all 一起等，榜線端點一壞連前百都顯示「無法載入」
      const [topR, brdR] = await Promise.allSettled([this.apiFetch('/event/live/top100'), this.apiFetch('/event/live/border')]);
      if (topR.status !== 'fulfilled') throw topR.reason;
      if ((this._liveOkAt || 0) > t0) return;   // 比較晚發出的那次已經寫進畫面：這份較舊，不要蓋回去
      this._liveOkAt = t0;
      const top = topR.value;
      // 榜線的 T100 直接取前百第 100 名（同一輪已經抓到前百，不多打請求）；下游的顯示、快照、分析、預測都吃合併後的這份
      const brd = this.settleFill(brdR.status === 'fulfilled' && brdR.value ? this.t100Merge(brdR.value, top) : this.bordersFromTop(top), top);
      this.setState({ live: top, borders: brd, liveLoad: false, liveErr: '', liveStaleAt: (top && top._stale_at) || 0,
        liveSrc: (top && top._stale_at) ? 'stale' : (top && top.via === 'tracker') ? 'tracker' : ((top && top.source === 'exmeaning') || (brd && brd.source === 'exmeaning')) ? 'exm' : ((top && top.source === 'haruki') || (brd && brd.source === 'haruki')) ? 'haruki' : 'hisekai' });
      if (this.state.pid) { if (this.SRV === 'jp') this.loadPlayerJp(this.state.pid); else this.matchMyRank(top); }
      if (!(brd && brd._settle)) this.snapPush(top, brd);   // 結算後補的快照段不再記成新的一筆
      if (this.state.page === 'rank') this.loadContrib();   // 群眾榜線：跟著每分鐘的輪詢（Worker 端快取 60 秒，前端也 60 秒內不重抓）
      // 公用快照要等 live 出來才知道期數。切頁時 live 常常還沒回,那次的
      // loadBorderHistory 會因為拿不到 ev.id 直接放棄,所以這裡補一次;
      // 它自己有 _histFor 去重,重複呼叫不會多打。只有用得到的頁才抓（約 500 KB，以前 28 頁都抓）。
      this.loadSnapRecent();
      if (this._histWanted()) this.loadBorderHistory();
      else if (brd && brd._settle) setTimeout(() => this.loadBorderHistory(), 0);   // 結算後空檔要靠公用時序補各段（等 live 寫進 state 才知道期數）
    } catch (e) {
      if ((this._liveOkAt || 0) > t0) return;   // 較舊那次的失敗不蓋掉較新那次的成功
      this.setState({ liveLoad: false, liveErr: '排名資料暫時無法載入' });
    }
  }
  /* 手動／自動重載共用。手動：按鈕轉圈＋暫時停用；自動（每 60 秒）：只讓綠點換色，
     不動按鈕 —— 每分鐘閃一次 disabled 會像壞掉。轉圈至少 500ms，快取秒回時才看得出有在動。
     不借用 liveLoad：它同時驅動首頁活動卡文字與列表底部 spinner，會多出不必要的閃動。 */
  _liveCatchUp() {   // 離開排名相關頁或分頁在背景時不輪詢；回來時資料已經超過一分鐘就補抓一次
    if (!this.LIVE_PAGES.includes(this.state.page) || this.state.liveLoad || this.state.refreshing) return;
    if (Date.now() - (this._liveAt || 0) > 60000) this.refreshLive(false);
  }
  async refreshLive(manual) {
    if (this.state.refreshing) return;
    this.setState(manual ? { refreshing: true } : { autoSync: true });
    const t0 = Date.now();
    await this.loadLive();
    const wait = Math.max(0, 700 - (Date.now() - t0));
    clearTimeout(this._refreshT);
    this._refreshT = setTimeout(() => this.setState({ refreshing: false, autoSync: false }), wait);
  }
  /* 歷代活動：/event/list 取全部期數；/event/{id}/top100 與 /border 對任一期都可查（含已結束） */
  // 回傳活動清單本身（不要讓呼叫端讀 this.state，setState 是非同步的，剛設好可能還讀不到）
  async loadEvList() {
    if ((this.state.evList || []).length) return this.state.evList;
    if (this._evListPromise) return this._evListPromise;
    this._evListPromise = (async () => {
      try {
        const l = await this.apiFetch('/event/list');
        const list = (Array.isArray(l) ? l : []).filter(e => e && e.id != null && !this.isTestEv(e)).sort((a, b) => b.id - a.id);
        if (!list.length) throw new Error('empty');
        this._evListErr = false;
        // 歷代活動預設最近一期「已結算」的（進行中的那期還不是最終前百）
        const cur = list.find(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= Date.now());
        this.setState(st => ({ evList: list, pastEv: st.pastEv || String((cur || list[0] || {}).id || ''), pastErr: st.pastErr === '活動清單載入失敗，點此重試' ? '' : st.pastErr }));   // 之前失敗留下的那句錯誤，這次載到了就收掉（別的錯誤訊息不動）
        return list;
      } catch (e) {
        this._evListPromise = null;
        this._evListErr = true;   // 失敗也回 []，呼叫端分不出「載入失敗」與「真的沒有活動」：留這個旗標給它們判斷
        this.setState({ pastErr: '活動清單載入失敗，點此重試' });
        return [];
      }
    })();
    return this._evListPromise;
  }
  pastOpen() {
    this.loadEvList().then(list => {
      const id = this.state.pastEv || String(((list || []).find(x => new Date(x.aggregate_at || x.closed_at || x.start_at).getTime() <= Date.now()) || (list || [])[0] || {}).id || '');
      if (id) this.loadPast(id);
    });
  }
  async loadPast(id) {
    id = String(id || this.state.pastEv || '');
    if (!id) return;
    if (this._pastKey === id) return;
    if (!/^\d+$/.test(id)) { this._pastKey = ''; this.setState({ pastLoad: false, pastErr: '這一期查不到資料' }); return; }   // 期數會從網址參數進來，不是數字就不拿去組 API 路徑
    this._pastKey = id;
    this.setState({ pastLoad: true, pastErr: '', pastTop: null, pastBrd: null, pastLive: false });
    try {
      let [t, b] = await Promise.all([
        this.apiFetch('/event/' + id + '/top100').catch(() => null),
        this.apiFetch('/event/' + id + '/border').catch(() => null)
      ]);
      if (this._pastKey !== id) return;   // 期間又切了別期
      /* 剛結算的那期：HiSekai 用期數查的端點要過好幾個小時才有資料（#188 結算後 9 小時還是空陣列），
         即時端點卻已經是最終前百與榜線 → 期數對得上就先拿即時的（pastLive，畫面註明來源） */
      let fromLive = false;
      if (!this.ranksOf(t).length && !this.bordersOf(b).length && this.SRV !== 'jp') {
        const lt = this.state.live && String(this.eventOf(this.state.live).id) === id ? this.state.live : await this.apiFetch('/event/live/top100').catch(() => null);
        if (this._pastKey !== id) return;
        if (lt && String(this.eventOf(lt).id) === id && this.ranksOf(lt).length) {
          const lb = lt === this.state.live ? this.state.borders : await this.apiFetch('/event/live/border').catch(() => null);
          if (this._pastKey !== id) return;
          t = lt; b = this.settleFill(this.t100Merge(lb, lt) || this.bordersFromTop(lt), lt); fromLive = true;
        }
      }
      // 預設期數就是當期，所以這裡也會查到進行中的活動：T100 同樣取前百第 100 名（已結算的期數兩邊相同）
      const pb = fromLive ? b : this.t100Merge(b, t);
      /* 沒拿到任何名次（載入失敗、或剛結算上游還沒資料）就不記成「這期載過了」：以前 _pastKey 留著，
         之後再選同一期（搜尋按 Enter、切回歷代分頁）會被上面的去重擋掉，只能重新整理 */
      if (!this.ranksOf(t).length && !this.bordersOf(pb).length) this._pastKey = '';
      this.setState({ pastTop: t, pastBrd: pb, pastLive: fromLive, pastLoad: false, pastErr: (t || b) ? '' : '這一期查不到資料' });
    } catch (e) {
      if (this._pastKey === id) { this._pastKey = ''; this.setState({ pastLoad: false, pastErr: '歷代資料載入失敗' }); }
    }
  }
  /* 榜線趨勢：抓最近 N 期的榜線，比較各名次階級的分數線 */
  /* ---------- 榜線快照 ----------
     API 只給前百的 1h/3h/24h 速度，各段榜線沒有任何速度欄位，
     也沒有任何歷史/時序端點。所以自己在每次輪詢時記快照，
     累積成真的時間序列；不足時退回線性推估並標示清楚。 */
  // 公用榜線時序：GitHub Actions 的 tools/record-border.py 寫進 data/history，空檔再由 Worker 的 /snaps 補（見 loadBorderHistory）
  HIST = 'https://raw.githubusercontent.com/01460421/Project-sekai-center/main/data/history';
  async loadBorderHistory() {
    if (this.SRV === 'jp') return;      // data/history 是台服的時序，日服同一個期數是另一期活動
    const ev = this.eventOf(this.state.live);
    if (ev.id == null || this._histFor === ev.id || Date.now() - (this._histFailAt || 0) < 120000) return;
    this._histFor = ev.id;
    /* 兩個來源都沒拿到就不算載過：以前 _histFor 照樣留著，這一期的時序到重新整理前都不會再抓（圖表一直是空的）。
       改成隔 2 分鐘後可以再試；兩個請求也補上逾時，以前卡住不回就一直掛著。
       時序檔約 620 KB（壓縮後），慢的連線 20 秒抓不完、接著還要等 2 分鐘才能再試：比照 js/recap.js 給 45 秒 */
    const fail = () => { if (this._histFor === ev.id) { this._histFor = null; this._histFailAt = Date.now(); } };
    try {
      let d = await this.fetchT(this.HIST + '/' + ev.id + '.json', { cache: 'no-cache' }, 45000).then(r => r.ok ? r.json() : null).catch(() => null);
      /* GitHub 的排程常常 4～5 小時才跑一次，git 上的時序在兩次之間是空的；
         Worker 的追蹤器每 5 分鐘也記一筆，把最後一筆之後的補上（lite：不帶前百玩家 ID） */
      const since = d && Array.isArray(d.samples) && d.samples.length ? d.samples[d.samples.length - 1][0] : 0;
      const rec = await this.fetchT(this.GAMES_API + '/snaps?lite=1&ev=' + encodeURIComponent(ev.id) + '&since=' + encodeURIComponent(since), {}, 15000).then(r => r.ok ? r.json() : null).catch(() => null);
      if (!d && !rec) { fail(); return; }
      if (this._histFor !== ev.id) return;   // 等待期間換期了：不要拿舊期的時序蓋掉新期的
      if (rec && Array.isArray(rec.snaps) && rec.snaps.length) {
        if (!d || !Array.isArray(d.samples)) { const m = rec.meta || {}; d = { eventId: ev.id, name: m.name || '', startAt: m.startAt || '', aggregateAt: m.aggregateAt || '', tiers: [], samples: [], top1: [], ranks: [] }; }
        this.mergeSnaps(d, rec.snaps);
      }
      // 換了資料就把單調修復的快取一起清掉,否則會沿用舊快照修出來的結果
      if (d && Array.isArray(d.samples)) { this._snapCache = null; this._histFixId = null; this._wlFixKey = null;
        this.setState({ hist: d }, () => { const b = this.state.borders; if (b && b._settle) this.setState({ borders: this.settleFill(b, this.state.live) }); }); }
    } catch (e) { fail(); }
  }
  /* 手機「分段榜線」的時速小字：只要近 4.5 小時的快照（約 6 KB），不為了它抓整期時序（約 620 KB）；日服沒有公用時序。
     手上的公用快照（這裡抓的或整期時序）最後一筆在 30 分鐘內、或每一段都還算得出時速就不抓；分頁在背景放幾小時後兩者都不成立，會再抓一次。每次至少隔 2 分鐘 */
  async loadSnapRecent() {
    const s = this.state, id = this.eventOf(s.live).id, ck = this.eventClock(), R = this._snapRec, now = Date.now();
    if (!s.mobile || s.page !== 'rank' || s.rankTab !== 'border' || this.SRV === 'jp' || !ck || !ck.leftH) return;
    const old = R && R.id === id ? R.v : [], hs = (s.hist && s.hist.eventId === id && s.hist.samples) || [];
    if (R && R.id === id && now - R.at < 120000) return;
    const last = Math.max(old.length ? old[old.length - 1][0] : 0, hs.length ? hs[hs.length - 1][0] * 1000 : 0);
    if (last && (now - last < 1800000 || this.bordersOf(s.borders).every(b => this.bdSpeed(id, b.rank, ck.en, ck.now) != null))) return;
    const rec = this._snapRec = { id, at: now, v: old };   // 抓到新的才換掉，失敗就留著舊的
    try {
      const d = await this.fetchT(this.GAMES_API + '/snaps?lite=1&ev=' + encodeURIComponent(id) + '&since=' + Math.floor(now / 1000 - 16200), {}, 15000).then(r => r.ok ? r.json() : null);
      // T100 用同一筆的前百第 100 名（榜線端點那一格常缺）
      const h = this.mergeSnaps({}, ((d && d.snaps) || []).map(x => x[2] && x[2][99] != null ? [x[0], [[100, x[2][99]]].concat((x[1] || []).filter(y => y[0] !== 100))] : x));
      const v = this.fixMono(this.histT100(h), h.tiers.length).map(x => [x[0] * 1000, h.tiers.map((r, i) => [r, x[i + 1]])]);
      if (!v.length) return;
      rec.v = v;
      this.setState({ snapRecAt: now });
    } catch (e) {}
  }
  /* 把 Worker 的快照 [秒, [[名次,分數]…], [前百分數…], [[章,角色,開始,結算,[[名次,分數]…]]…]] 接到 data/history 的格式後面：
     規則跟 tools/record-border.py 的 add_sample 一樣（既有段位順序不動、新段位往後加、距上一筆不足 4 分鐘就略過） */
  mergeSnaps(h, snaps) {
    h.tiers = h.tiers || []; h.samples = h.samples || []; h.top1 = h.top1 || []; h.ranks = h.ranks || [];
    /* 同一期的第 1 名分數只會增加。比之後任何一筆還高的快照，是換期瞬間 API 已換新期數、前百卻還是上一期的資料
       （台服 #184 開跑第 1 秒記到第 1 名 1.5 億），整筆丟掉，不然名次走勢會從上一期的分數「掉」下來。Worker 也會擋，這裡防舊快取。 */
    let lo = Infinity;
    const keep = snaps.filter(Array.isArray).reverse().filter(([, , tops]) => {
      const v = tops && tops.length ? +(Array.isArray(tops[0]) ? tops[0][0] : tops[0]) : NaN;
      if (!Number.isFinite(v)) return true;
      if (v > lo) return false;
      lo = v; return true;
    }).reverse();
    for (const [ts, rows, tops, wl] of keep) {
      const last = h.samples[h.samples.length - 1];
      if (last && ts - last[0] < 240) continue;
      const by = {};
      (rows || []).forEach(([r, v]) => { by[r] = v; if (h.tiers.indexOf(r) < 0) h.tiers.push(r); });
      h.samples.push([ts].concat(h.tiers.map(r => by[r] == null ? null : by[r])));
      if (tops && tops.length) { if (tops[0] != null) h.top1.push([ts, tops[0]]); h.ranks.push([ts].concat(tops)); }
      (wl || []).forEach(([ch, chara, sa, aa, pb]) => {
        h.wl = h.wl || {};
        const slot = h.wl[String(ch)] = h.wl[String(ch)] || { chapter: ch, character: chara, startAt: sa || '', aggregateAt: aa || '', tiers: [], samples: [] };
        const wb = {};
        (pb || []).forEach(([r, v]) => { wb[r] = v; if (slot.tiers.indexOf(r) < 0) slot.tiers.push(r); });
        slot.samples.push([ts].concat(slot.tiers.map(r => wb[r] == null ? null : wb[r])));
      });
    }
    return h;
  }
  /* 公用時序 + 本機快照合併成同一條時間軸；公用的通常涵蓋整期，本機的補最近幾筆 */
  histSamples(evId) {
    const h = this.state.hist;
    if (!h || h.eventId !== evId || !Array.isArray(h.samples)) return [];
    const tiers = h.tiers || [];
    // 主榜同樣會被 WL 期間的 API 串值污染(#176 有 71 次下降),先修單調再用。
    // snapList 會把這份跟本機快照合併,所以圖表與實測速度都吃得到修好的資料。
    if (this._histFixId !== evId) {
      this._histFixId = evId;
      this._histFix = this.fixMono(this.histT100(h), tiers.length);
    }
    return this._histFix.map(s => [s[0] * 1000, tiers.map((r, i) => [r, s[i + 1]]), null]);
  }
  /* 公用時序的 T100 欄也對齊「前百第 100 名」：同一份檔的 ranks 是 [秒, 第1名…第100名]，與 samples 同一次取樣、
     同一個時間戳寫入。不對齊的話，本機快照（已是前百版）與公用時序（榜線端點版，偏低）合併後 T100 走勢會出現鋸齒。
     那一筆沒有第 100 名（前百不足 100 人、或沒有對應的 ranks 列）就保留原值。回傳新陣列，不改動 hist。 */
  histT100(h) {
    const samples = (h && h.samples) || [];
    try {
      const ci = (h.tiers || []).findIndex(t => Number(t) === 100);
      if (ci < 0 || !Array.isArray(h.ranks) || !h.ranks.length) return samples;
      const at = {}; h.ranks.forEach(r => { if (Array.isArray(r)) at[r[0]] = r; });
      return samples.map(s => {
        const r = Array.isArray(s) ? at[s[0]] : null;
        if (!r || r.length <= 100 || r[100] == null || s.length <= ci + 1) return s;
        const c = s.slice(); c[ci + 1] = r[100]; return c;
      });
    } catch (e) { return samples; }
  }
  snapKey(evId) { return 'sekai-snap-' + (this.SRV === 'jp' ? 'jp-' : '') + evId; }
  snapPush(top, brd) {
    try {
      const ev = this.eventOf(top);
      if (ev.id == null) return;
      const tiers = this.bordersOf(brd);
      if (!tiers.length) return;
      const list = this.snapLocal(ev.id);
      const now = Date.now();
      const last = list[list.length - 1];
      if (last && now - last[0] < 5 * 60000) return;     // 最密 5 分鐘一筆
      const me = this.state.pid ? this.ranksOf(top).find(r => this.sameUid(r.uid, this.state.pid)) : null;
      list.push([now, tiers.map(t => [t.rank, t.score]), me ? me.score : null]);
      while (list.length > 200) list.shift();
      localStorage.setItem(this.snapKey(ev.id), JSON.stringify(list));
      this._snapCache = null;
    } catch (e) {}
  }
  snapList(evId) {
    if (this._snapCache && this._snapCache.id === evId) return this._snapCache.v;
    let local = [];
    try { local = JSON.parse(localStorage.getItem(this.snapKey(evId)) || '[]') || []; } catch (e) { local = []; }
    const pub = this.histSamples(evId);
    // 兩邊合併去重（同一分鐘視為同一筆），公用資料優先
    const seen = new Set(), v = [];
    pub.concat(local).sort((a, b) => a[0] - b[0]).forEach(x => {
      const k = Math.round(x[0] / 60000);
      if (seen.has(k)) return;
      seen.add(k); v.push(x);
    });
    this._snapCache = { id: evId, v };
    return v;
  }
  // 只留本機的那份存回 localStorage，公用資料不重複佔空間
  snapLocal(evId) {
    try { return JSON.parse(localStorage.getItem(this.snapKey(evId)) || '[]') || []; } catch (e) { return []; }
  }
  /* 由快照量某一段的實測時速；跨距太短不算，回 null 讓呼叫端改用線性推估 */
  snapSpeed(evId, rank) {
    const l = this.snapList(evId);
    if (l.length < 2) return null;
    const at = s => { const f = (s[1] || []).find(x => x[0] === rank); return f ? f[1] : null; };
    const b = l[l.length - 1], aScore = at(b);
    if (aScore == null) return null;
    for (let i = 0; i < l.length - 1; i++) {          // 取夠久遠的那一筆當基準
      const h = (b[0] - l[i][0]) / 3600000;
      if (h < 0.5) break;
      const s0 = at(l[i]);
      if (s0 == null) continue;
      return { speed: (aScore - s0) / h, hours: h, points: l.length };
    }
    return null;
  }

  /* 榜線是累積活動點數,物理上只能遞增。但 World Link 活動期間 API 會回傳
     串到別處的值 —— #176 的主榜有 71 次下降、WL ch1 有 25 次、ch3 有 58 次,
     而且 ch1 的異常值與主榜逐位相同(T2000 在 08-09 19:27 都是
     1,275,330 → 1,067,467),ch3 甚至出現 T3000 高於 T1000 這種不可能的排序。
     非 WL 的 #175 與 WL ch2 則完全乾淨,所以污染跟著 WL 走。

     修法是「由後往前取 running-min」:分數只增不減,所以任何一點都不該高於
     它之後的值。污染是塞進來的高值,會被壓回合理範圍;而正常遞增的序列完全
     不受影響 —— 拿乾淨的 ch2 驗證過,改動 0.0%,最新一筆也原封不動。
     用 running-max 反而會把污染的高值鎖死成假平台。 */
  fixMono(rows, n) {
    const out = rows.map(r => r.slice());
    for (let i = 1; i <= n; i++) {
      let nxt = null;
      for (let j = out.length - 1; j >= 0; j--) {
        const x = out[j][i];
        if (x == null) continue;
        if (nxt != null && x > nxt) out[j][i] = nxt; else nxt = x;
      }
    }
    return out;
  }

  /* WL 章節的公用快照。存放格式與主榜不同:主榜是 [ts,[[rank,score]…]],
     WL 是 [ts, v1, v2, …] 依 tiers 順序對齊。key 是字串,但章節號是數字,
     所以比對 chapter 欄位而不是直接查 key。
     修過的結果做快取 —— 每個段位的圖與速度都會叫一次,1300 筆 ×13 段重算太貴。 */
  wlSnap(chapter) {
    const h = this.state.hist || {};
    const w = h.wl;
    if (!w) return null;
    const k = Object.keys(w).find(x => +(w[x] || {}).chapter === +chapter);
    if (!k) return null;
    const ck = (h.eventId || 0) + ':' + k;
    if (this._wlFixKey === ck) return this._wlFix;
    const src = w[k];
    this._wlFixKey = ck;
    this._wlFix = Object.assign({}, src, {
      samples: this.fixMono(src.samples || [], (src.tiers || []).length)
    });
    return this._wlFix;
  }
  /* 把 WL 某段位的時序轉成 mkChart 吃的 [[ms,值]],直接重用主榜那套繪圖 */
  wlChart(chapter, rank, opt) {
    const w = this.wlSnap(chapter);
    if (!w || !Array.isArray(w.samples)) return null;
    const i = (w.tiers || []).indexOf(+rank);
    if (i < 0) return null;
    const list = w.samples.map(s => [s[0] * 1000, s[i + 1]]).filter(x => x[1] != null);
    if (list.length < 2) return null;
    return this.mkChart(list, Object.assign({ key: 'wl' }, opt));
  }
  /* WL 某段位的實測時速。原本 WL 預測只能線性外推(當時還沒存 WL 快照),
     現在公用快照已含 wl 欄位,能量到真速度就用真的。
     用最近 winH 小時的窗口而不是整段平均 —— 章節只有 3 天,末段衝刺很兇,
     拿整段平均去推剩下的時間會明顯低估。窗口內跨距不足才退回整段。 */
  wlSpeed(chapter, rank, winH) {
    const w = this.wlSnap(chapter);
    if (!w || !Array.isArray(w.samples) || w.samples.length < 2) return null;
    const i = (w.tiers || []).indexOf(+rank);
    if (i < 0) return null;
    const pts = w.samples.map(s => [s[0] * 1000, s[i + 1]]).filter(x => x[1] != null);
    if (pts.length < 2) return null;
    const b = pts[pts.length - 1], win = (winH || 6) * 3600000;
    let a = pts.find(p => b[0] - p[0] <= win);
    if (!a || (b[0] - a[0]) / 3600000 < 0.5) a = pts[0];   // 窗口太窄就退回整段
    const h = (b[0] - a[0]) / 3600000;
    if (h < 0.5) return null;                              // 跨距太短,量到的是雜訊
    return { rate: (b[1] - a[1]) / h, spanH: h, n: pts.length };
  }

  /* 折線圖拖曳讀值:在圖上按住或滑過,顯示十字準星與該點的時間與數值。
     用事件委派 + 直接寫 DOM,不走 setState —— 每次移動都重算 800 行
     renderVals 會卡到爆。座標要從螢幕像素換回 viewBox 座標。 */
  wireCharts() {
    if (this._chartsWired) return;
    this._chartsWired = true;
    const pick = e => {
      const svg = e.target.closest && e.target.closest('svg[data-chart]');
      if (!svg) return null;
      const key = svg.getAttribute('data-chart');
      const c = (this._charts || {})[key];
      if (!c || !c.pts.length) return null;
      const r = svg.getBoundingClientRect();
      const cx = (e.touches ? e.touches[0].clientX : e.clientX);
      const vx = (cx - r.left) / r.width * c.W;          // 螢幕 → viewBox
      let best = c.pts[0], bd = Infinity;
      c.pts.forEach(p => { const d = Math.abs(p.x - vx); if (d < bd) { bd = d; best = p; } });
      return { svg, key, c, p: best };
    };
    const fmtT = ms => { const d = new Date(ms);
      return (d.getMonth() + 1) + '/' + d.getDate() + ' ' +
        String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const show = e => {
      const hit = pick(e);
      if (!hit) return;
      // Android 會在判定成捲動手勢時中斷 pointer 事件流，
      // 捕獲指標才能讓後續的 move 一路送到這個元素。
      if (e.type === 'pointerdown') {
        this._chartDrag = true;
        // 擋掉瀏覽器預設的選字／拖圖行為
        if (e.cancelable) e.preventDefault();
        if (e.pointerId != null && hit.svg.setPointerCapture) {
          try { hit.svg.setPointerCapture(e.pointerId); } catch (err) {}
        }
        // 有時選取已經開始了,直接清掉
        try { const s = getSelection(); if (s && !s.isCollapsed) s.removeAllRanges(); } catch (err) {}
      }
      if (e.type !== 'pointerdown' && e.buttons === 0 && e.pointerType !== 'mouse') return;
      const { svg, c, p, key } = hit;
      const ln = svg.querySelector('.cx-line'), dt = svg.querySelector('.cx-dot');
      if (ln) { ln.setAttribute('x1', p.x); ln.setAttribute('x2', p.x);
                ln.setAttribute('y1', 0); ln.setAttribute('y2', c.H - c.PB); ln.style.opacity = '1'; }
      if (dt) { dt.setAttribute('cx', p.x); dt.setAttribute('cy', p.y); dt.style.opacity = '1'; }
      const out = document.querySelector('[data-readout="' + key + '"]');
      if (out) { out.textContent = fmtT(p.t) + '　' + p.label; out.style.opacity = '1'; }
      if (e.cancelable && e.type === 'touchmove') e.preventDefault();   // 拖曳時不要跟著捲頁
    };
    const hide = e => {
      // pointerleave 用捕獲掛在 document：滑鼠每離開頁面上任何一個元素都會進來，以前每次都掃一遍全頁的圖表。只管離開圖表本身的那一次
      if (e.type === 'pointerleave' && !(e.target.matches && e.target.matches('svg[data-chart]'))) return;
      this._chartDrag = false;
      const svg = e.target.closest && e.target.closest('svg[data-chart]');
      if (svg && e.pointerId != null && svg.releasePointerCapture) {
        try { svg.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      const all = svg ? [svg] : [...document.querySelectorAll('svg[data-chart]')];
      all.forEach(s => {
        const ln = s.querySelector('.cx-line'), dt = s.querySelector('.cx-dot');
        if (ln) ln.style.opacity = '0';
        if (dt) dt.style.opacity = '0';
        const out = document.querySelector('[data-readout="' + s.getAttribute('data-chart') + '"]');
        if (out) out.style.opacity = '0';
      });
    };
    document.addEventListener('pointermove', show, { passive: true });
    document.addEventListener('pointerdown', show);
    document.addEventListener('touchmove', show, { passive: false });
    document.addEventListener('pointerleave', hide, true);
    document.addEventListener('pointerup', hide);
    document.addEventListener('pointercancel', hide);
    document.addEventListener('selectstart', e => { if (this._chartDrag) e.preventDefault(); });
    document.addEventListener('dragstart', e => { if (this._chartDrag) e.preventDefault(); });
    document.addEventListener('touchend', hide);
  }

  /* 前百某個名次的分數走勢（資料來自 data/history 的 ranks 欄位）。
     記的是「該名次位置」的分數,不是特定玩家的軌跡——玩家會在名次間移動。 */
  rankChart(pos) {
    const h = this.state.hist;
    const ev = this.eventOf(this.state.live);
    if (!h || h.eventId !== ev.id || !Array.isArray(h.ranks) || h.ranks.length < 2 || !pos) return null;
    const list = h.ranks.map(r => (r[pos] != null ? [r[0] * 1000, r[pos]] : null)).filter(Boolean);
    if (list.length < 2) return null;
    return this.mkChart(list, { key: 'rankpos' });
  }
  /* 由 [[毫秒, 值], ...] 產生折線圖所需的 path 與座標標記。
     opt.span=[開始, 結算, 現在]：橫軸改成整段期間；還沒結算時多給「現在」的位置（nowX／nowP）。
     opt.fc={ score, at, proj, lo, hi }：還沒結算才用。先把目前分數（at 時刻）接在快照後面，再從那一點直線連到結算時的預測終線（fcLine），
     lo／hi 都有時多一塊區間扇形（fan）。測試 tests/border-order.mjs */
  mkChart(list, opt) {
    { const k = list.filter(x => x && x[1] != null && isFinite(x[1])); if (k.length) list = k; }   // 沒有值的點不畫：留著的話 Math.min 得 NaN，整條 path 都是 NaN（第 191 期 T100）
    const sp = (opt && opt.span) || null, live = !!sp && sp[2] < sp[1];
    if (sp && !live) { const k = list.filter(x => x[0] <= sp[1]), z = list[list.length - 1]; if (k.length && k.length < list.length) list = k.concat([[sp[1], z[1]]]); }   // 結算後還在記的快照：只留最後的分數，畫在結算那一刻
    const n0 = list.length;
    const fc = live && opt.fc && opt.fc.proj > 0 && isFinite(opt.fc.proj) ? opt.fc : null;
    if (fc) { const z = list[n0 - 1], at = Math.min(fc.at || sp[2], sp[2]); if (at > z[0] && fc.score >= z[1]) list = list.concat([[at, fc.score]]); }
    const inv = !!(opt && opt.invert), fmt = (opt && opt.fmt) || (v => this.n(v));
    const key = (opt && opt.key) || 'c';
    const W = (opt && opt.w) || 640, H = 170, PL = 8, PR = 8, PT = 10, PB = 22;   // opt.w：窄螢幕用較窄的畫布，刻度字才不會跟著圖一起縮小（js/recap.js）
    const end = list[list.length - 1], d0 = list[0][0], d1 = end[0];
    const t0 = sp ? Math.min(sp[0], d0) : d0, t1 = sp ? Math.max(sp[1], d1) : d1;
    const fv = v => Math.max(v, end[1]), band = !!fc && fc.lo != null && fc.hi != null;   // 榜線只增不減：預測與區間不畫到最後一點下面
    // Y 軸貼著資料的實際範圍，不從 0 起 —— 榜線動輒上千萬，
    // 從 0 畫的話一整期的變化只有幾像素，等於看不出東西。
    // 代價是視覺差距被放大，所以下面一定要把軸的起訖值標出來。
    const vs = list.map(x => x[1]).concat(fc ? [fv(fc.proj)] : [], band ? [fv(fc.hi)] : []);
    const lo = Math.min(...vs), hi = Math.max(...vs);
    const pad = (hi - lo) * 0.12 || Math.max(1, hi * 0.02);
    const v0 = lo - pad, v1 = hi + pad;
    const X = t => PL + (t1 > t0 ? (t - t0) / (t1 - t0) : 0) * (W - PL - PR);
    const Y = v => { const f = (v - v0) / (v1 - v0 || 1); return PT + (inv ? f : 1 - f) * (H - PT - PB); };
    const pts = list.map(x => [X(x[0]), Y(x[1])]);
    // 存起來給拖曳讀值用；純資料，不進 state，避免每次移動都整頁重算
    if (!this._charts) this._charts = {};
    this._charts[key] = { W, H, PB, inv,
      pts: list.map((x, i) => ({ x: pts[i][0], y: pts[i][1], t: x[0], v: x[1], label: fmt(x[1]) })) };
    const xy = (t, v) => X(t).toFixed(1) + ' ' + Y(v).toFixed(1);
    if (fc) this._charts[key].pts.push({ x: X(sp[1]), y: Y(fv(fc.proj)), t: sp[1], v: fc.proj, label: '預測 ' + this.short(fc.proj) });   // 拖到右側讀得到預測終線
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const md = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const spanH = (d1 - d0) / 3600000;
    return {
      W, H, line,
      nowOn: live, nowX: live ? 'M' + X(sp[2]).toFixed(1) + ' ' + PT + ' V' + (H - PB) : '', nowP: live ? (X(sp[2]) / W * 100).toFixed(1) + '%' : '0%',
      fcOn: !!fc, fanOn: band, fcLine: fc ? 'M' + xy(d1, end[1]) + ' L' + xy(sp[1], fv(fc.proj)) : '',
      fan: band ? 'M' + xy(d1, end[1]) + ' L' + xy(sp[1], fv(fc.hi)) + ' L' + xy(sp[1], fv(fc.lo)) + ' Z' : '',
      fcV: fc ? this.short(fc.proj) : '', fcRng: !band ? '' : this.anaRng ? this.anaRng(fc.lo, fc.hi) : this.short(fc.lo) + '～' + this.short(fc.hi),
      area: line + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (H - PB) + ' L' + pts[0][0].toFixed(1) + ' ' + (H - PB) + ' Z',
      ticks: [0, 0.5, 1].map(f => ({ x: PL + f * (W - PL - PR), l: md(t0 + (t1 - t0) * f), a: f === 0 ? 'start' : f === 1 ? 'end' : 'middle' })),   // 頭尾靠邊對齊，不要超出圖框
      first: fmt(list[0][1]), last: fmt(list[list.length - 1][1]),
      gain: ((list[list.length - 1][1] - list[0][1]) >= 0 ? '+' : '') + this.short(list[list.length - 1][1] - list[0][1]),   // 帶正負號；呼叫端不要再加 '+'（以前變成「+-1.4 億」）
      delta: list[list.length - 1][1] - list[0][1],
      // 縱軸不是從 0 起，把實際範圍標出來，並畫上下兩條參考線
      key,
      axisNote: '縱軸 ' + fmt(lo) + ' ～ ' + fmt(hi) + (inv || lo === 0 ? '' : '（非零起點）'),   // 從 0 起就不要寫「非零起點」
      // 起點接近 0（活動 P 從開跑算起）時百分比沒有意義（+6099%），乾脆不給
      pct: (() => { const a = list[0][1], b = list[list.length - 1][1];
        if (!a || Math.abs(a) < Math.abs(b) * 0.1) return ''; const d = (b - a) / Math.abs(a) * 100;
        return (d > 0 ? '+' : '') + d.toFixed(d >= 10 || d <= -10 ? 0 : 1) + '%'; })(),
      gHi: Y(hi).toFixed(1), gLo: Y(lo).toFixed(1),
      gX2: W - PR, gX1: PL,
      n: n0,
      spanLabel: spanH >= 24 ? (spanH / 24).toFixed(1) + ' 天' : spanH.toFixed(1) + ' 小時'
    };
  }

  /* 特定玩家的名次與分數走勢。
     roster 記了每筆快照當下第 1～100 名各是誰(users 索引),
     所以可以回推某位玩家在每個時間點的名次與分數。
     只涵蓋他在前百的時段;掉出前百的時間點就沒有資料。 */
  playerSeries(uid) {
    if (this.SRV === 'jp') {   // 日服：追蹤器軌跡本身就是逐場的名次與分數（取最近 360 筆，圖才不會太密）
      const ju = (this._jpU || {})[String(uid || '')];
      if (!ju || !ju.T || ju.T.length < 2) return null;
      const from = Math.max(0, ju.T.length - 360), rank = [], score = [];
      for (let i = from; i < ju.T.length; i++) { if (ju.R[i] > 0) rank.push([ju.T[i] * 1000, ju.R[i]]); score.push([ju.T[i] * 1000, ju.S[i]]); }
      if (rank.length < 2) return null;
      return { rank: this.mkChart(rank, { invert: true, fmt: v => '#' + v, key: 'prank' }), score: this.mkChart(score, { key: 'pscore' }),
        best: Math.min(...rank.map(x => x[1])), worst: Math.max(...rank.map(x => x[1])), n: rank.length };
    }
    const hst = this.state.hist;
    const ev = this.eventOf(this.state.live);
    if (!hst || hst.eventId !== ev.id || !Array.isArray(hst.roster) || !hst.roster.length || !uid) return null;
    const ui = (hst.users || []).findIndex(u => this.sameUid(u, uid));
    if (ui < 0) return null;
    const scoreAt = {};
    (hst.ranks || []).forEach(r => { scoreAt[r[0]] = r; });
    const rank = [], score = [];
    hst.roster.forEach(row => {
      const pos = row.indexOf(ui, 1);
      if (pos < 1) return;                       // 這個時間點不在前百
      const ms = row[0] * 1000;
      rank.push([ms, pos]);
      const sr = scoreAt[row[0]];
      if (sr && sr[pos] != null) score.push([ms, sr[pos]]);
    });
    // 補上當下的即時排名當最後一點：只有一筆紀錄時也畫得出來，
    // 而且圖永遠含最新數值，不會落後排程最多 30 分鐘。
    const live = this.ranksOf(this.state.live).find(r => this.sameUid(r.uid, uid));
    if (live && live.rank) {
      const now = Date.now();
      const lastT = rank.length ? rank[rank.length - 1][0] : 0;
      if (now - lastT > 60000) {                 // 與最後一筆至少差一分鐘才補
        rank.push([now, live.rank]);
        if (live.score != null) score.push([now, live.score]);
      }
    }
    if (rank.length < 2) return null;
    return {
      rank: this.mkChart(rank, { invert: true, fmt: v => '#' + v, key: 'prank' }),
      score: score.length >= 2 ? this.mkChart(score, { key: 'pscore' }) : null,
      best: Math.min(...rank.map(x => x[1])),
      worst: Math.max(...rank.map(x => x[1])),
      n: rank.length
    };
  }

  /* ---------- 榜線分析 ---------- */
  eventClock() {
    const ev = this.eventOf(this.state.live);
    const st = new Date(ev.start_at || ev.started_at || 0).getTime();
    const en = new Date(ev.aggregate_at || ev.closed_at || 0).getTime();
    const now = Date.now();
    if (!st || !en || en <= st) return null;
    const totalH = (en - st) / 3600000;
    const elapsedH = Math.max(0.01, Math.min(totalH, (now - st) / 3600000));
    return { id: ev.id, st, en, now, totalH, elapsedH, leftH: Math.max(0, (en - now) / 3600000), frac: elapsedH / totalH };
  }
  /* 歷史同型態參考:從 BORDERS_DB 撈出型態與日數都相同的過去活動,給各段位的
     歷史區間。這是資料呈現、不是預測 —— 拿 #175 回測過,單用歷史中位數當預測
     誤差達 T100 -42%／T1000 -22%／T5000 -13%,遠比站上現行的外推差,所以只當
     對照用,不參與預測計算。只取最近 8 期是為了避開通膨(T100 兩年來漲了約 2.8 倍)。 */
  bdbRef(evId, DB) {   // DB：回顧頁在日服模式傳台服那份（js/recap.js），其他照全域 BORDERS_DB
    DB = DB || ((typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null);
    if (!DB || !DB.borders) return null;
    const me = (DB.events || []).find(e => +e.id === +evId);
    if (!me) return null;
    // 只取同型態同日數、且在本期之前的活動
    const same = DB.borders.filter(b => +b.id < +evId && b.type === me.type && b.days === me.days)
      .sort((a, b) => b.id - a.id);
    if (same.length < 3) return null;                 // 樣本太少,給了也沒參考價值
    const T = DB.tiers || [];
    const by = {};
    T.forEach((rk, i) => {
      const v = same.map(b => ({ id: b.id, v: b.t[i] })).filter(x => x.v != null);
      if (v.length < 3) return;
      // 半衰期 6 期的對數加權平均。回測 #150~#176 逐期比過四種算法:
      // 最近 8 期中位數雖然離散度小,卻系統性低估 7～23%(通膨吃不掉);
      // 這個寫法把偏誤壓到 2% 以內,而且 T2000 的絕對誤差 9.8%→5.7%、
      // T5000 12.0%→4.8%。權重自然衰減,不必再設期數上限。
      let num = 0, den = 0;
      v.forEach(x => { const w = Math.pow(0.5, (evId - x.id) / 6); num += w * Math.log(x.v); den += w; });
      const recent = v.slice(0, 8).map(x => x.v).sort((a, b) => a - b);
      by[rk] = { med: Math.exp(num / den), lo: recent[0], hi: recent[recent.length - 1], n: v.length };
    });
    return { type: me.type, days: me.days, n: same.length, ids: same.map(b => b.id), by };
  }

  /* 榜線終線預測。主體是回測過的模型（速率剖面＋隨進度集成，4 期留一法：主榜 5.6%、WL 5.9%、
     前百逐名 11.8%，線性外推是 13.8%）；模型或參數沒到、或活動已結算，才退回原本的實測時速／線性外推。
     rows＝各段位（T100～），rankRows＝前百逐名次線（第 1／2／3／10／20／30／40／50 名）。 */
  BM_RANK_LINES = [1, 2, 3, 10, 20, 30, 40, 50];
  /* 次序修正：cap 記前面各線的最小值；預測不低於目前分數，區間跟著預測夾住（測試 tests/border-order.mjs） */
  bmCap(cap, e, score) {
    const p = Math.max(score, Math.min(e.proj, cap.proj)); cap.proj = p;
    let lo = e.lo, hi = e.hi;
    if (lo != null) { lo = Math.min(lo, cap.lo, p); cap.lo = lo; }
    if (hi != null) { hi = Math.max(p, Math.min(hi, cap.hi)); cap.hi = hi; }
    return Object.assign({}, e, { proj: p, lo, hi });
  }
  borderAnalysis() {
    const ck = this.eventClock();
    const tiers = this.bordersOf(this.state.borders);
    if (!ck || !tiers.length) return null;
    const pd = this.state.pdata || {};
    const myScore = pd.myScore != null ? pd.myScore : null;
    const mySpeed = pd.mySpeed != null ? pd.mySpeed : null;
    const jp = this.SRV === 'jp';          // 日服載入的是日服歷屆榜線（borders-db-jp.js）：「史」對照帶照用，但模型先驗是拿台服回測的，日服不套
    const ref = this.bdbRef(ck.id);
    const DB = (!jp && typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
    const useModel = !!(this._bmParams && typeof BorderModel !== 'undefined' && ck.leftH > 0);
    let modelN = 0;
    const est = (kind, rank, score, series, anchor) => {
      const m = kind === 'tier' ? this.snapSpeed(ck.id, rank) : null;
      let proj = m ? (score + m.speed * ck.leftH) : (score / ck.frac);
      let lo = null, hi = null, method = m ? 'measured' : 'linear', tag = '';
      if (useModel) {
        let prior = null;
        if (DB && kind === 'tier') { try { prior = BorderModel.dbPrior(DB, ck.id, rank); } catch (e) { prior = null; } }
        const r = this.bmPredict({ family: kind, spec: (kind === 'tier' ? 'T' : 'R') + rank, start: ck.st, end: ck.en, now: ck.now,
                                   series, score, prior: prior || null, anchor: anchor || null });
        if (r && r.final >= score) { proj = r.final; lo = r.lo; hi = r.hi; method = 'model'; tag = r.method || ''; modelN++; }
      }
      return { m, proj, lo, hi, method, tag };
    };
    /* 各名次、各段位是分開估的，後面名次可能估得比前面高（#190 進度 49%：第 2 名 3.07 億、第 1 名 2.98 億）：
       由前往後把預測與區間壓到不高於前一條線（T100 接在第 50 名後面） */
    const cap = { proj: Infinity, lo: Infinity, hi: Infinity }, mono = (e, score) => this.bmCap(cap, e, score);
    // 前百逐名次線：現分來自前百即時名單，時序來自公用快照的 ranks。要先算：段位線接著它往下壓
    const live = this.ranksOf(this.state.live);
    const rankRows = this.BM_RANK_LINES.map(pos => {
      const p = live.find(x => +x.rank === pos);
      if (!p || p.score == null) return null;
      const e = mono(est('rank', pos, p.score, this.bmSeriesRank(pos), null), p.score);
      const gap = myScore != null ? (p.score - myScore) : null;
      return { pos, rank: pos, isRankLine: true, name: p.name || '', score: p.score, proj: e.proj, lo: e.lo, hi: e.hi, method: e.method, tag: e.tag,
               measured: false, speed: null, spanH: null, gap, refMed: null, refLo: null, refHi: null, refPos: null,
               needH: (gap != null && gap > 0 && mySpeed > 0) ? gap / mySpeed : null, reach: null };
    }).filter(Boolean);
    const sorted = tiers.slice().sort((a, b) => a.rank - b.rank);
    let prev = null;
    const rows = sorted.map(t => {
      const series = this.bmSeriesTier(ck.id, t.rank);
      const e = mono(est('tier', t.rank, t.score, series, prev ? { spec: 'T' + prev.rank, series: prev.series, score: prev.score } : null), t.score);
      prev = { rank: t.rank, series, score: t.score };
      const gap = myScore != null ? (t.score - myScore) : null;
      const projGap = myScore != null ? (e.proj - myScore - (mySpeed || 0) * ck.leftH) : null;
      const r = ref && ref.by[t.rank];
      return {
        rank: t.rank, score: t.score,
        measured: !!e.m, speed: e.m ? e.m.speed : null, spanH: e.m ? e.m.hours : null,
        proj: e.proj, lo: e.lo, hi: e.hi, method: e.method, tag: e.tag, gap,
        // 歷史同型態的區間,單純給對照(不參與計算)
        refMed: r ? r.med : null, refLo: r ? r.lo : null, refHi: r ? r.hi : null,
        refPos: r ? (e.proj < r.lo ? 'low' : e.proj > r.hi ? 'high' : 'in') : null,
        needH: (gap != null && gap > 0 && mySpeed > 0) ? gap / mySpeed : null,
        reach: projGap != null ? projGap <= 0 : null
      };
    });
    // _baLast：畫面上這一次的結果，js/race.js 的目標線直接用同一份（各算各的會停在快照更新前的舊值）
    return this._baLast = { clock: ck, rows, rankRows, myScore, mySpeed, snapN: this.snapList(ck.id).length, ref, useModel, modelN };
  }

  /* ---------- 玩家分析 ---------- */
  playerAnalysis(uid) {
    const list = this.ranksOf(this.state.live);
    if (!list.length) return null;
    const ju = this.SRV === 'jp' ? this.jpU(uid, this.state.page === 'analysis' && this.state.anaTab === 'player') : null;
    let me = uid ? list.find(r => this.sameUid(r.uid, uid) || (ju && ju.hash && this.sameUid(r.uid, ju.hash))) : null;
    if (!me) return null;
    if (ju && ju.stats) me = Object.assign({}, me, { stats: ju.stats, lastPlayed: ju.lastPlayed });   // 日服：場數／場均／3h／24h 來自這位的軌跡
    const ck = this.eventClock();
    const st = me.stats || {};
    const g = k => st[k] || {};
    const h1 = g('h1'), h3 = g('h3'), h24 = g('h24');
    const sp = k => (g(k).speed != null ? g(k).speed : null);
    const s1 = sp('h1'), s3 = sp('h3'), s24 = sp('h24');
    // 動能：近 1 小時相對 24 小時的節奏
    const mom = (s1 != null && s24) ? s1 / s24 : null;
    // 作息：24h 實際周回 vs 用近 3h 節奏推估的滿載周回
    const full = h3.count != null ? h3.count / 3 * 24 : null;
    const restH = (full && h24.count != null && full > 0) ? Math.max(0, (1 - h24.count / full) * 24) : null;
    // 終分：模型的玩家家族（用該玩家在前百的時序＋現分；沒時序也能用剖面比例），模型沒到才退回 24h 時速外推
    const useModel = !!(ck && this._bmParams && typeof BorderModel !== 'undefined' && ck.leftH > 0);
    const projOf = r => {
      const v = (r.stats && r.stats.h24 && r.stats.h24.speed) || 0;
      const lin = r.score + v * ck.leftH;
      if (!useModel || !r.rank) return { p: lin, lo: null, hi: null, model: false };
      const m = this.bmPredict({ family: 'player', spec: 'R' + r.rank, start: ck.st, end: ck.en, now: ck.now, series: this.bmSeriesPlayer(r.uid), score: r.score, prior: null, anchor: null });
      return (m && m.final >= r.score) ? { p: m.final, lo: m.lo, hi: m.hi, model: true } : { p: lin, lo: null, hi: null, model: false };
    };
    const mine = ck ? projOf(me) : null;
    const proj = mine ? mine.p : ((ck && s24 != null) ? me.score + s24 * ck.leftH : null);
    const projLo = mine ? mine.lo : null, projHi = mine ? mine.hi : null, projModel = !!(mine && mine.model);
    // 預測名次：把前百都投影後重排
    let projRank = null;
    if (ck) {
      const all = list.map(r => ({ uid: r.uid, p: projOf(r).p })).sort((a, b) => b.p - a.p);
      const i = all.findIndex(x => this.sameUid(x.uid, me.uid));
      if (i >= 0) projRank = i + 1;
    }
    // 場均在前百中的百分位
    const avgs = list.map(r => (r.stats && r.stats.h24 && r.stats.h24.average) || 0).filter(x => x > 0).sort((a, b) => a - b);
    const myAvg = h24.average || 0;
    const pctile = (avgs.length && myAvg) ? Math.round(avgs.filter(x => x <= myAvg).length / avgs.length * 100) : null;
    return {
      me, clock: ck, h1, h3, h24, s1, s3, s24, mom, restH, proj, projLo, projHi, projModel, projRank, pctile,
      borders: this.bordersOf(this.state.borders)
    };
  }

  /* ---------- 活躍分析：整個前百此刻的動態 ---------- */
  activeAnalysis() {
    const list = this.ranksOf(this.state.live);
    if (!list.length) return null;
    const now = Date.now();
    const mins = r => r.lastPlayed ? (now - new Date(r.lastPlayed).getTime()) / 60000 : null;
    const cnt1 = r => (r.stats && r.stats.h1 && r.stats.h1.count) || 0;
    /* 日服前百只有近 1 小時時速：沒有 24h 均速，改跟自己的本期平均時速（現分 ÷ 開跑時數）比 */
    const jp = this.SRV === 'jp', ck = jp ? this.eventClock() : null;
    const sp = (r, k) => (jp && k === 'h24') ? (ck ? r.score / ck.elapsedH : 0)
      : (jp && k === 'h1') ? (r.speed1h || 0) : ((r.stats && r.stats[k] && r.stats[k].speed) || 0);
    const online = list.filter(r => { const m = mins(r); return m != null && m <= 15; });
    const grinding = list.filter(r => jp ? sp(r, 'h1') > 0 : cnt1(r) > 0);
    const idle = list.filter(r => { if (jp) return !(sp(r, 'h1') > 0); const m = mins(r); return m == null || m > 60; });
    const rounds1h = list.reduce((a, r) => a + cnt1(r), 0);
    // 衝刺中：近 1h 時速明顯高於自己的 24h 均速
    const surging = list.map(r => ({ r, s1: sp(r, 'h1'), s24: sp(r, 'h24') }))
      .filter(x => x.s24 > 0 && x.s1 / x.s24 >= 1.2 && (jp || cnt1(x.r) >= 10))   // 至少打了 10 回才算：日均很低的人隨便打幾場倍數就衝到 15×
      .sort((a, b) => (b.s1 / b.s24) - (a.s1 / a.s24));
    const cooling = list.map(r => ({ r, s1: sp(r, 'h1'), s24: sp(r, 'h24') }))
      .filter(x => x.s24 > 0 && x.s1 > 0 && x.s1 / x.s24 <= 0.5)   // 近 1 小時沒打的算「休息中」，不列進降速
      .sort((a, b) => (a.s1 / a.s24) - (b.s1 / b.s24));
    const fastest = list.slice().sort((a, b) => sp(b, 'h1') - sp(a, 'h1')).filter(r => sp(r, 'h1') > 0);
    return { list, online, grinding, idle, rounds1h, surging, cooling, fastest, mins, sp, cnt1, jp, score1h: list.reduce((a, r) => a + sp(r, 'h1'), 0) };
  }

  /* ---------- 生涯紀錄：掃過去各期 top100 找同一位玩家 ---------- */
  async loadHistory(uid, span) {
    let id = String(uid || '').trim();
    if (!id) { this.setState({ hisErr: '請先輸入或選擇玩家 ID' }); return; }
    /* 以前查詢中一律擋掉：掃到一半改挑另一位，輸入框已經換人，出來的卻是上一位的結果。
       同一個查詢才擋；換了人／期數就讓新的蓋過舊的，舊的那輪在下一批之前停手 */
    const only = String(this.state.hisOnly || '').trim(), sig = id + '|' + span + '|' + only;
    if (this._hisBusy && this._hisSig === sig) return;
    this._hisBusy = true; this._hisSig = sig;
    const seq = this._hisSeq = (this._hisSeq || 0) + 1, stale = () => seq !== this._hisSeq;
    const end = st => { if (stale()) return; this._hisBusy = false; this.setState(Object.assign({ hisLoad: false, hisProg: '' }, st)); };
    this.setState({ hisLoad: true, hisErr: '', hisRows: null, hisProg: '' });
    const jp = this.SRV === 'jp';
    if (jp && !/^[0-9a-f]{64}$/.test(id)) {   // 日服前百名單的 ID 是追蹤器的雜湊；數字 ID 先查本期追蹤器換成雜湊
      this.setState({ hisProg: '查詢這個 ID 在日服追蹤器的紀錄…' });
      await this.jpUserLoad(id);
      if (stale()) return;
      const ju = (this._jpU || {})[id];
      if (!ju || !ju.hash) { end({ hisErr: ju && ju.err ? '日服追蹤器暫時連不上，請稍後再試' : '日服只能比對追蹤器記過的玩家（本期前百或榜線位置上的人）；這個 ID 本期沒有被記錄，查不到歷屆前百。可以改從下方前百名單挑。' }); return; }
      id = ju.hash;
    }
    try {
      const all = await this.loadEvList();
      if (stale()) return;
      // 活動清單沒載到時 loadEvList 回 []：以前照樣往下走，顯示「掃描最近 0 期，都沒有進過前 100 名」
      if (!(all || []).length) { end({ hisErr: '生涯紀錄載入失敗，請稍後再試' }); return; }
      const now = Date.now();
      const done = (all || []).filter(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= now && (!jp || +e.id >= this.JP_TRACK_FROM));
      let pick;
      if (only) {                                  // 只查指定期數
        pick = done.filter(e => String(e.id) === only);
        if (!pick.length) { end({ hisErr: '找不到第 ' + only + ' 期，或該期尚未結算' }); return; }
      } else if (span === 'all') {                 // 全期掃描
        pick = done;
      } else {
        pick = done.slice(0, Math.max(3, +span || 20));
      }
      const rows = [];
      let n = 0, bad = 0;   // bad：沒載到的期數。以前跟「沒進榜」混在一起，全部連不上時也顯示「都沒有進過前 100 名」
      // 逐批查，避免一次打太多請求；每期 top100 約 75 KB
      const batch = 6;
      for (let i = 0; i < pick.length; i += batch) {
        const part = pick.slice(i, i + batch);
        const res = await Promise.all(part.map(e =>
          this.apiFetch('/event/' + e.id + '/top100')
            .then(d => ({ e, hit: this.ranksOf(d).find(r => this.sameUid(r.uid, id)) || null }))
            .catch(() => ({ e, hit: null, bad: true }))
        ));
        if (stale()) return;
        res.forEach(x => { n++; if (x.bad) bad++; if (x.hit) rows.push({ ev: x.e, rank: x.hit.rank, score: x.hit.score, name: x.hit.name }); });
        this.setState({ hisProg: '已查 ' + n + ' / ' + pick.length + ' 期，找到 ' + rows.length + ' 次入榜' });
      }
      if (pick.length && bad >= pick.length) { end({ hisErr: '生涯紀錄載入失敗，請稍後再試' }); return; }
      rows.sort((a, b) => b.ev.id - a.ev.id);
      end({ hisRows: rows, hisScanned: pick.length - bad, hisUid: id });
      if (bad) this._toast('有 ' + bad + ' 期的前百名單沒載到，結果不含這幾期');
    } catch (e) {
      end({ hisErr: '生涯紀錄載入失敗，請稍後再試' });
    }
  }

  /* 榜線趨勢:每一期都要打一次 /event/{id}/border,選「全部」就是一百多個請求。
     所以分批送(一次 8 個)並顯示進度,不要一口氣全轟過去。 */
  async loadTrend(force) {
    /* 以前載入中一律擋掉：還在抓 12 期時改點「60 期」會被吃掉，選項亮在 60、出來的卻是 12 期。
       換期數（force）改成新的蓋過舊的；同一個期數重複點才擋 */
    const N = String(this.state.trendN);
    if (this._trendBusy && (!force || this._trendFor === N)) return;
    if (this.state.trend && !force) return;
    const seq = this._trendSeq = (this._trendSeq || 0) + 1, stale = () => seq !== this._trendSeq;
    this._trendBusy = true; this._trendFor = N;
    this.setState({ trendLoad: true, trendErr: '', trendProg: '' });
    try {
      // 用回傳的清單，不讀剛 setState 的 this.state；清單沒載到以前直接 return，畫面什麼都沒有也沒有錯誤訊息
      const all = await this.loadEvList();
      if (stale()) return;
      const now = Date.now(), jp = this.SRV === 'jp';
      // 日服追蹤器從 JP_TRACK_FROM 期才有資料：更早的期數一定抓不到，以前照抓又算成「沒載到」，預設 12 期的畫面永遠掛著那句提示
      const done = (all || []).filter(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= now && (!jp || +e.id >= this.JP_TRACK_FROM));
      const want = N === 'all' ? done.length : Math.max(2, +N || 12);
      const pick = done.slice(0, want);
      if (!pick.length) throw new Error('no events');
      if (pick.length > 20) this.setState({ trendProg: '0 / ' + pick.length });
      const out = [];
      const BATCH = 8;
      for (let i = 0; i < pick.length; i += BATCH) {
        const part = await Promise.all(pick.slice(i, i + BATCH).map(e =>
          this.apiFetch('/event/' + e.id + '/border').then(b => ({ e, rows: this.bordersOf(b) })).catch(() => ({ e, rows: [] }))
        ));
        if (stale()) return;
        out.push(...part);
        if (pick.length > 20) this.setState({ trendProg: Math.min(i + BATCH, pick.length) + ' / ' + pick.length });
      }
      const ok = out.filter(x => x.rows.length), miss = out.length - ok.length;
      this._trendBusy = false;
      // 部分期數沒載到時表格會少幾欄（「較上期」也會跳期比），以前完全不提
      this.setState({ trend: ok.length ? ok : null, trendLoad: false, trendProg: '',
        trendErr: !ok.length ? '榜線趨勢載入失敗' : miss ? '有 ' + miss + ' 期的榜線沒載到，表中不含這幾期' : '' });
    } catch (e) {
      if (stale()) return;
      this._trendBusy = false;
      this.setState({ trendLoad: false, trendProg: '', trendErr: '榜線趨勢載入失敗' });
    }
  }
  /* 玩家 ID 是 19 位大整數,超過 Number.MAX_SAFE_INTEGER,
     JSON.parse 之後尾數會被四捨五入(...167489 → ...168000)。
     兩邊都走一次 Number 正規化才能穩定比對。 */
  sameUid(a, b) {
    if (a == null || b == null || a === '' || b === '') return false;
    if (String(a) === String(b)) return true;
    // 19 位玩家 ID 超過 2^53，轉成數字會失精而撞在一起，只有安全整數範圍才用數值比對（吃掉前導 0）
    const na = Number(a), nb = Number(b);
    return Number.isSafeInteger(na) && Number.isSafeInteger(nb) && na === nb;
  }

  /* 有人把名字設成一個空格或看不見的字元：名字欄整格空白，看起來像沒載入 */
  RK_BLANK = '（空白名稱）';
  rkName(n) { return /^[\s\u00ad\u115f\u1160\u200b-\u200f\u2060\u2800\u3164\ufe0f\ufeff\uffa0]*$/.test(String(n)) ? this.RK_BLANK : String(n); }
  normRank(r) {
    if (!r || typeof r !== 'object') return {};
    const prof = (r.last_player_info && r.last_player_info.profile) || r.userProfile || {};
    return {
      rank: Number(r.rank != null ? r.rank : r.ranking != null ? r.ranking : r.position),
      score: Number(r.score != null ? r.score : r.event_point != null ? r.event_point : r.point),
      lastScore: r.last_score != null ? Number(r.last_score) : null,   // 上一局實得,非累計
      speed1h: (r.last_1h_stats && r.last_1h_stats.speed) != null ? r.last_1h_stats.speed : null,
      // 遊戲內富文字標籤（<#fd4>、</color>）直接顯示會變成原文，先去掉
      name: this.rkName(String(r.name || r.user_name || r.nickname || prof.name || '—').replace(/<\/?(?:#[0-9a-fA-F]{3,8}|color(?:=[^<>]{1,12})?|b|i|u|size(?:=[^<>]{1,6})?)>/g, '')),
      uid: String(r.user_id != null ? r.user_id : r.userId != null ? r.userId : prof.id != null ? prof.id : r.id || ''),
      stats: { h1: r.last_1h_stats || null, h3: r.last_3h_stats || null, h24: r.last_24h_stats || null },
      lastPlayed: r.last_played_at || null,
      snapAt: r._snap || 0, wait: !!r._wait,   // settleFill：結算前快照補的段／還沒有分數的段
      cardId: (r.last_player_info && r.last_player_info.card && r.last_player_info.card.id)
              || (Array.isArray(r.userCard) ? r.userCard[0] : null) || null
    };
  }

  /* ---------- 榜線資料庫 ----------
     資料是 good果汁 的公開表格轉成的靜態檔(tools/build-goodjuice.py)。
     為什麼不直接打 HiSekai API:那要一期一個請求(174 期就 174 次),而且沒有
     活動日數/型態/團體/屬性這些 metadata —— 交叉篩選正是靠它們。 */
  /* 惰性注入 js/core.js 並取回裡面的計算引擎。
     這些引擎（綜合力、組卡優化、跑榜工作室、分數估算）原本只有經典版頁面用得到,
     助手完全碰不到 —— 所以「我這隊多少戰力」「這期最佳隊是哪五張」這類問題
     它一律答不出來,而站上明明整頁都在算。

     為什麼可以直接注入（都實測驗證過,不是憑推測）:
     1. core.js 是 classic script,裡面的引擎全是頂層宣告 —— 檔案裡的 8 格縮排
        只是當初從 HTML 的 <script> 區塊抽出來時保留的排版,沒有語法意義。
     2. 載入時沒有副作用:唯一的 DOM 初始化包在 DOMContentLoaded 裡,而我們注入時
        那個事件早就觸發過了,整段不會執行。
     3. 不會撞名:它頂層只宣告 API / GACHAS / DOLLS 三個全域,而本頁的同名資料
        走的是 ES module import（模組作用域）,兩者不在同一個命名空間。
        撞名的後果是整支 script 拋 SyntaxError 完全不載入,所以這點必須確認過才敢做。

     486 KB,所以只在真的用到引擎的工具被呼叫時才載,而且只載一次。
     頂層 const 進的是全域「語彙」環境而不是 window,要用 new Function 才取得到。 */
  ensureEngine() {
    if (this._engP) return this._engP;
    this._engP = new Promise((res, rej) => {
      const el = document.createElement('script');
      el.src = './js/core.js?v=50f45841e1';
      el.onload = res;
      el.onerror = () => rej(new Error('計算引擎載入失敗'));
      document.head.appendChild(el);
    }).then(() => {
      const pick = n => {
        try { return new Function('return typeof ' + n + ' !== "undefined" ? ' + n + ' : null')(); }
        catch (e) { return null; }
      };
      const E = {};
      ['PowerEngine', 'SkillEngine', 'EventCalc', 'RunStudio', 'SongEff', 'MasterDB',
       'GachaBonus', 'EventScan', 'RerunModule', 'epBase', 'EC_BOOST',
       'GachaSim', 'EC_cidName'].forEach(n => { E[n] = pick(n); });
      if (!E.PowerEngine) throw new Error('計算引擎載入了，但取不到 PowerEngine');
      this._eng = E;
      return E;
    }).catch(e => { this._engP = null; throw e; });   // 失敗要能重試,不要把失敗也快取起來
    return this._engP;
  }

  /* ---------- 商城商品資料 ----------
     data/billing.js 是 tools/build-billing.py 從台服主資料庫(再併官網 GamePay 商店)
     join 好的 974 項商品:台幣價、有償/無償水晶、內容物、限購與販售期間都已攤平。
     375 KB,只在 AI 問到儲值/CP 值時才載,不佔首屏。
     這裡用 Promise 快取而不是 loadBorderDB 那種布林旗標 —— 兩個工具呼叫同時進來時,
     第二個必須等第一個載完,直接 return 會讓它讀到還沒定義的 BILLING_DATA。 */
  loadBilling() {
    if (this._billP) return this._billP;
    if (typeof BILLING_DATA !== 'undefined') { this.setState({ billReady: true }); return (this._billP = Promise.resolve()); }
    return (this._billP = new Promise(res => {
      const s = document.createElement('script');
      // 這支由 CI 每 30~90 分鐘重建,不能吃 immutable 快取(vercel.json 已設 must-revalidate);
      // ?v= 由 tools/stamp-assets.py 維護,重跑 build-billing.py 後要再跑一次 stamp-assets.py
      s.src = scData('billing.js');
      s.onload = () => { this.setState({ billReady: true }); res(); };
      s.onerror = () => { this._billP = null; this.setState({ billErr: '商城商品資料載入失敗，請重新整理再試' }); res(); };
      document.head.appendChild(s);
    }));
  }

  /* 榜線終線預測模型：js/border-model.js 是推論（純 JS），data/border-model.json 是參數
     （CI 每日用 data/history 已結束的期數重擬；固定網址、must-revalidate）。
     模型／參數任一沒到就回 null，呼叫端退回原本的實測／線性外推。 */
  /* 預測準確度（data/border-accuracy.json）：活動總覽與分析中心的「回測誤差」都從這份讀，
     以前三處各寫死一個數字（約 6%、5.6%、4.4%），互相矛盾又會過時。回顧頁的 recap.js 也用同一個 state.accData */
  loadAccData() {
    // 失敗後 60 秒內不重抓、請求加逾時：race.js 每次輸入都會叫這支，斷線時以前是每按一個字就再打一次，卡住的連線也一直掛著
    // 帶 failed 的 { missing, failed } 是「連線失敗」不是「沒有這份檔案」（js/recap.js 與 loadRecapMod 會寫）：不算載過，過了 60 秒可以再抓，
    // 不然斷線一次之後 race.js 的目標線卡片與準確度頁到重新整理前都當成「還沒有回測資料」
    const a = this.state.accData;
    if ((a && !a.failed) || this._accP || Date.now() - (this._accFailAt || 0) < 60000) return;
    this._accP = this.fetchT('data/border-accuracy.json', { cache: 'no-cache' }, 15000).then(r => r.ok ? r.json() : null)
      .then(d => { this.setState({ accData: d || { missing: true } }); return d; })
      .catch(() => { this._accP = null; this._accFailAt = Date.now(); return null; });
  }
  accSum() {
    const D = this.state.accData, T = D && D.summary && D.summary.tier && D.summary.tier['0.5'];
    if (!T || !T.all || T.all.medAPE == null) return null;
    const R = D.summary.rank && D.summary.rank['0.5'] && D.summary.rank['0.5'].all;
    const pc = v => (v * 100).toFixed(1) + '%';
    return { n: (D.events || []).length, med: pc(T.all.medAPE), lin: T.all.linMedAPE != null ? pc(T.all.linMedAPE) : '', rank: R && R.medAPE != null ? pc(R.medAPE) : '' };
  }
  accErrNote() { const a = this.accSum(); return a ? '（' + a.n + ' 期回測，進度 50% 時中位誤差 ' + a.med + '）' : ''; }
  async loadBorderModel() {
    if (this._bmLoading || this._bmParams) return;
    this._bmLoading = true;
    try {
      if (typeof BorderModel === 'undefined') {
        await new Promise((res, rej) => {
          const el = document.createElement('script');
          el.src = 'js/border-model.js?v=e2a6bca33f';
          el.onload = res; el.onerror = rej;
          document.head.appendChild(el);
        });
      }
      const pr = await this.fetchT('data/border-model.json', { cache: 'no-cache' }, 15000).then(r => r.ok ? r.json() : null);   // 加逾時：連線卡住時 _bmLoading 一直是 true，整個工作階段都不會再試
      if (pr && pr.families) { this._bmParams = pr; this.setState({ bmReady: true }); }
      else this._bmLoading = false;
    } catch (e) { this._bmLoading = false; }
  }
  bmPredict(inp) {
    const P = this._bmParams;
    if (!P || typeof BorderModel === 'undefined') return null;
    try {
      const r = BorderModel.predict(P, inp);
      return (r && isFinite(r.final) && r.final > 0) ? r : null;
    } catch (e) { return null; }
  }
  /* 給模型用的序列，一律 [[ms, 分數]]、只到現在、已修單調 */
  bmSeriesTier(evId, rank) {
    return this.snapList(evId).map(x => { const f = (x[1] || []).find(y => y[0] === rank); return (f && f[1] != null) ? [x[0], f[1]] : null; }).filter(Boolean);
  }
  bmSeriesRank(pos) {
    const h = this.state.hist, ev = this.eventOf(this.state.live);
    if (!h || h.eventId !== ev.id || !Array.isArray(h.ranks) || !h.ranks.length) return [];
    if (this._rankFixId !== h.eventId) { this._rankFixId = h.eventId; this._rankFix = this.fixMono(h.ranks, 100); }
    return this._rankFix.map(r => (r[pos] != null ? [r[0] * 1000, r[pos]] : null)).filter(Boolean);
  }
  bmSeriesPlayer(uid) {
    const h = this.state.hist, ev = this.eventOf(this.state.live);
    if (!h || h.eventId !== ev.id || !Array.isArray(h.roster) || !uid) return [];
    const ui = (h.users || []).findIndex(u => this.sameUid(u, uid));
    if (ui < 0) return [];
    const at = {}; (h.ranks || []).forEach(r => { at[r[0]] = r; });
    const out = [];
    h.roster.forEach(row => { const pos = row.indexOf(ui, 1); const sr = at[row[0]]; if (pos >= 1 && sr && sr[pos] != null) out.push([row[0] * 1000, sr[pos]]); });
    return out;
  }
  bmSeriesWl(chapter, rank) {
    const w = this.wlSnap(chapter);
    if (!w || !Array.isArray(w.samples)) return [];
    const i = (w.tiers || []).indexOf(+rank);
    if (i < 0) return [];
    return w.samples.map(x => (x[i + 1] != null ? [x[0] * 1000, x[i + 1]] : null)).filter(Boolean);
  }
  /* 歌曲 BPM（社長 bot／t-wy 的公開資料庫），只有打開歌曲詳情才載，~10 KB。 */
  loadSongBpm() {
    if (this._bpmP) return;
    this._bpmP = import(scData('song-bpm.js')).then(m => this.setState({ songBpm: m.SONG_BPM || null })).catch(() => { this._bpmP = null; });
  }
  /* 以前用布林旗標：載入失敗後旗標不會清，到重新整理前都不會再試；同時進來的第二個呼叫（AI 工具會 await 這支）
     也是直接 return，讀到還沒定義的 BORDERS_DB。改成共用同一個 Promise；失敗後 30 秒才能再試（race.js 重畫時會一直叫）。 */
  loadBorderDB() {
    if (this.state.bdbReady) return Promise.resolve();
    if (this._bdbP) return this._bdbP;
    if (typeof BORDERS_DB !== 'undefined') { this.setState({ bdbReady: true }); return Promise.resolve(); }
    if (Date.now() - (this._bdbFailAt || 0) < 30000) return Promise.resolve();
    if (this.state.bdbErr) this.setState({ bdbErr: '' });
    return (this._bdbP = new Promise(res => {
      const s = document.createElement('script');
      // 這支由 CI 定期重建,不能吃 immutable 快取(vercel.json 已設 must-revalidate)
      s.src = this.SRV === 'jp' ? scData('borders-db-jp.js') : scData('borders-db.js');   // 日服：Sekai Viewer／Haruki 終線拼的日服歷屆榜線（同一個全域 BORDERS_DB）
      s.onload = () => { this.setState({ bdbReady: true }); res(); };
      s.onerror = () => { this._bdbP = null; this._bdbFailAt = Date.now(); s.remove(); this.setState({ bdbErr: '榜線資料庫載入失敗' }); res(); };
      document.head.appendChild(s);
    }));
  }

  /* ---------- 逐局紀錄 ----------
     資料來自自架的 Cloudflare Worker(games.project-sekai-center.com):
     Durable Object alarm 每 15 秒掃一次即時排名,只記有變動的那筆 = 一局。
     一場協力最短約 150 秒,15 秒間隔不會把兩局併成一筆(時間戳誤差 ±15 秒)。
     只有前 100 名有 —— API 對非前百不提供本期活動分數。 */
  GAMES_API = 'https://games.project-sekai-center.com';

  /* 脈絡教學：每個功能頁自動帶出該頁相關的教學條目。
     教學大全有 115 則、243 個關鍵字,但攤在獨立頁面上等於要使用者自己去翻;
     真正需要解釋的時機是「他正在用那個功能、正對著那些數字」的時候。
     用關鍵字比對而不是全文掃描 —— 全文掃會把不相干的條目一起撈進來。 */
  PAGE_TUT = {
    home:     ['活動', '火', '倍率'],   // 首頁主角是當期活動：挑活動加成、火與倍率這類條目（以前會帶出車隊報跑，跟首頁無關）
    rank:     ['跑榜', '榜線', '名次', '時速', '終線'],   // 拿掉推車、報跑、車隊：排名頁的「關於這一頁」以前跑出車隊報跑教學
    analysis: ['時速', '效率', '活動 P', '加成', '跑榜'],
    borderdb: ['榜線', '跑榜', '車隊'],
    calc:     ['加成', '綜合力', '活動 P', '效率', '火', '體力'],
    deckpro:  ['綜合力', '技能', '加成', '站位'],
    gacha:    ['卡池', '抽卡', '天井', '綠券'],
    gachasim: ['天井', '抽卡', '綠券', '卡面'],
    shop:     ['體力', '效益'],
    b30:      ['定數', '綜合力'],
    haruki:   ['角色等級', '組卡', '工具箱'],   // 以前帶「技能」會抓到卡面技能種類，跟 Haruki 匯入無關
    songs:    ['定數', '難度', '譜面', 'APPEND', 'BPM'],   // 以前帶 'live'，幾乎每則都比對得到，跑出挑戰 LIVE、周回這些無關教學
    rate:     ['卡是', '稀有度', '收集', '生日卡'],   // 以前用「卡面、成員」會抓到卡面技能教學，跟收集率無關
    calendar: ['卡池', '天井', '日程'],   // 以前用「活動」會帶出活動加成、倍率這些跟日曆無關的教學
  };
  /* 收集率批次標記：超過 20 張先確認，改完留底給「復原」 */
  _rateBulk(on) {
    const rows = this.rateFiltered(), N = rows.length;
    if (!N) return;
    if (N > 20 && !confirm((on ? '會把 ' + N + ' 張標為持有，確定嗎？' : '會把 ' + N + ' 張標為未持有，確定嗎？'))) return;
    const o = this.ownSet(); this._rateUndo = new Set(o);
    rows.forEach(c => on ? o.add(c[0]) : o.delete(c[0]));
    this.ownSave();
    const m = on ? '已把 ' + N + ' 張標為持有' : '已把 ' + N + ' 張標為未持有';
    this.setState({ rMsg: m, rUndoMsg: m });
  }
  /* 併掉的重複條目：「看完了」的舊鍵值搬到保留的那則 */
  tutMove(mv) {
    const d = Object.assign({}, this.state.tutDone || {}), ks = Object.keys(mv || {}).filter(k => d[k]);
    if (!ks.length) return;
    ks.forEach(k => { d[mv[k]] = 1; delete d[k]; });
    try { localStorage.setItem('sekai-tut-done', JSON.stringify(d)); } catch (e) {}
    this.setState({ tutDone: d });
  }
  /* 搜尋用的純文字（圖示與標籤都去掉，不然搜「AP」會中 SVG 屬性與網址）；每則只算一次 */
  tutText(x) {
    if (x._t == null) x._t = String(x.a || '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, '').toLowerCase();
    return x._t;
  }
  /* 挑出與本頁相關、且分數最高的幾則。分數 = 關鍵字命中數,
     標題命中比內文命中重要(標題就是問題本身)。 */
  pageTutorials(page, limit) {
    const kws = this.PAGE_TUT[page];
    const src = this.state.tutQA || [];
    if (!kws || !src.length) return [];
    const scored = src.map(x => {
      const q = String(x.q || ''), a = String(x.a || ''), k = String(x.kw || '');
      let sc = 0;
      kws.forEach(w => {
        if (q.includes(w)) sc += 3;
        if (k.includes(w)) sc += 2;
        if (a.includes(w)) sc += 1;
      });
      return { x, sc };
    }).filter(r => r.sc >= 3).sort((m, n) => n.sc - m.sc);
    return scored.slice(0, limit || 3).map(r => r.x);
  }

  /* 助手回覆是 Markdown（它會用表格與粗體整理數字），純文字顯示會爛掉。
     這裡做一個夠用的子集：標題、表格、清單、粗體、行內程式碼、分隔線。
     內容雖然來自我們自己的模型，仍一律先 HTML 跳脫再組標籤 —— 工具結果裡
     可能夾帶玩家暱稱之類的外部字串，不能假設它安全。 */
  mdLite(src) {
    const esc = t => String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const inline = t => esc(t)
      .replace(/`([^`]+)`/g, '<code style="background:var(--card);padding:1px 5px;border-radius:5px;font-size:.92em">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<b style="color:var(--ink)">$1</b>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i>$2</i>')   // 不用 lookbehind：Safari 16.4 以前解析期就會 SyntaxError，整支腳本不執行;
    const lines = String(src || '').split('\n');
    const out = [];
    let i = 0, list = null;
    const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    while (i < lines.length) {
      const ln = lines[i];
      // 表格：| a | b | 後面接 |---|---|
      if (/^\s*\|/.test(ln) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
        closeList();
        const cells = r => r.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim());
        const head = cells(ln);
        i += 2;
        const body = [];
        while (i < lines.length && /^\s*\|/.test(lines[i])) { body.push(cells(lines[i])); i++; }
        out.push('<div style="overflow-x:auto;margin:8px 0"><table style="width:100%;border-collapse:collapse;font-size:12.5px">'
          + '<thead><tr>' + head.map(h => '<th style="text-align:left;padding:6px 9px;border-bottom:1px solid var(--border);color:var(--text-3);font-weight:700;white-space:nowrap">' + inline(h) + '</th>').join('') + '</tr></thead><tbody>'
          + body.map(r => '<tr>' + r.map(c => '<td style="padding:6px 9px;border-bottom:1px solid var(--border);vertical-align:top">' + inline(c) + '</td>').join('') + '</tr>').join('')
          + '</tbody></table></div>');
        continue;
      }
      let m;
      if ((m = ln.match(/^\s*(#{1,4})\s+(.*)$/))) {
        closeList();
        const sz = [15, 14, 13.5, 13][m[1].length - 1];
        out.push('<div style="font-size:' + sz + 'px;font-weight:800;color:var(--ink);margin:10px 0 5px">' + inline(m[2]) + '</div>');
      } else if ((m = ln.match(/^\s*[-*]\s+(.*)$/))) {
        if (list !== 'ul') { closeList(); out.push('<ul style="margin:5px 0 5px 18px;padding:0">'); list = 'ul'; }
        out.push('<li style="margin:3px 0">' + inline(m[1]) + '</li>');
      } else if ((m = ln.match(/^\s*(\d+)\.\s+(.*)$/))) {
        if (list !== 'ol') { closeList(); out.push('<ol style="margin:5px 0 5px 20px;padding:0">'); list = 'ol'; }
        out.push('<li style="margin:3px 0">' + inline(m[2]) + '</li>');
      } else if (/^\s*---+\s*$/.test(ln)) {
        closeList(); out.push('<div style="height:1px;background:var(--border);margin:9px 0"></div>');
      } else if (!ln.trim()) {
        closeList();
      } else {
        closeList(); out.push('<div style="margin:3px 0">' + inline(ln) + '</div>');
      }
      i++;
    }
    closeList();
    return out.join('');
  }

  /* ---------- AI 助手（延後載入，程式在 js/ai.js） ----------
     只有登入的使用者用得到，一般訪客不必下載那 500 KB。
     用到 AI 成員之前先 await this.loadAi()；renderVals 讀 AI_TEMPLATES 之類的要加 || []。 */
  async loadAi() {
    if (!this._aiReady) {
      this.loadSyslog(); this.loadAliases(); this.loadChangelog();   // 助手的「找功能／更新記錄」會搜尋 SYSLOG、ALIASES 與 CHANGELOG
      this._aiReady = import('./js/ai.min.js?v=e8138e1f43').then(m => { Object.assign(this, m.aiMembers.call(this)); this.setState({ aiReady: true }); return true; })
        .catch(e => { this._aiReady = null; this._toast('AI 模組載入失敗，請重新整理'); throw e; });
    }
    return this._aiReady;
  }
  /* ---------- 私車排班（延後載入，程式在 js/car.js；約四分之一的 App 程式只有進車隊頁才載） ---------- */
  loadCar() {
    if (this._carMod === true) return Promise.resolve(true);
    if (this._carMod) return this._carMod;
    this._carMod = import('./js/car.min.js?v=4b6dbbfd8f').then(m => { Object.assign(this, m.carMembers.call(this)); this._carMod = true; this.setState({ carMod: true, carModErr: '' }); return true; })
      .catch(() => { this._carMod = null; this.setState({ carModErr: '車隊程式載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._carMod;
  }
  /* 進頁、登入後都會叫 carLoad；模組載好之後這支會被 js/car.js 的同名方法蓋掉（Object.assign 到實例上） */
  carLoad(...a) { return this.loadCar().then(ok => ok && this.carLoad(...a)); }
  /* ---------- 右下角小窗（延後載入，快速回答與未讀在 js/help.js）：開站閒下來就預載，第一次點開不用等 ---------- */
  loadHelp() {
    if (!this._hpReady) {
      this.loadAliases();
      this._hpReady = import('./js/help.js?v=d6b95e32df').then(m => { Object.assign(this, m.helpMembers.call(this)); this.setState({ hpReady: true }); this.hpInit(); return true; })
        .catch(e => { this._hpReady = null; throw e; });
    }
    return this._hpReady;
  }
  /* 小窗裡的 PRO SEK“AI”：外殼、頁面工具與確認卡在 js/hidock.js，第一次打開小窗才載 */
  dockMod() {
    return this._dockP || (this._dockP = import('./js/hidock.js?v=21db6361da').then(m => (this._dock = m.mount(this))).catch(e => { this._dockP = null; throw e; }));
  }
  /* 模組還沒載入時的右下角按鈕：只要位置與點擊 */
  hpBase(s) {
    const mob = !!s.mobile;
    const fabBottom = mob ? (s.playerOn ? 'calc(150px + env(safe-area-inset-bottom,0px))' : 'calc(84px + env(safe-area-inset-bottom,0px))') : (s.playerOn ? '100px' : '22px');
    return { hpFabBottom: fabBottom, hpOpen: false, hpPanel: false, hpState: 'closed', hpBadgeOn: false, hpTipOn: false, hpFabLabel: '打開 PRO SEK“AI”', hpAva: this.charaSd(21) };
  }
  /* ---------- Haruki 專區（延後載入，程式在 js/haruki.js；組卡引擎另在 js/hk-deck-worker.js） ---------- */
  hzLoad() {
    if (!this._hzReady) {
      /* 載入失敗要記在 state（hzLoadErr）：以前只跳一下提示，頁面卻一直停在「載入 Haruki 專區…」，要離開再進來才會重試。
         模板看 hzLoadFail 顯示失敗說明與重試鈕（onHzRetry）；重新開始載入時先清掉 */
      if (this.state.hzLoadErr) this.setState({ hzLoadErr: false });
      this._hzReady = import('./js/haruki.js?v=211023d9ba').then(m => { Object.assign(this, m.hzMembers.call(this)); this.setState({ hzReady: true }); this.hzInit(); return true; })
        .catch(e => { this._hzReady = null; this.setState({ hzLoadErr: true }); this._toast('Haruki 專區載入失敗，請重新整理'); throw e; });
    } else if (this.state.hzReady && this.hzInit) this.hkSuiteMeta().then(meta => this.setState({ hzMeta: meta })).catch(() => {});
    return this._hzReady;
  }

  /* ---------- 製作工具：追加圖與譜面預覽（延後載入，程式在 js/maker.js） ---------- */
  openChart(id, diff) { this._cpWant = { id, diff }; this.setState({ songId: null }); this.go('chart'); }
  mkLoad() {
    if (this._mkReady) return this._mkReady;
    this._mkReady = import('./js/maker.js?v=d30f403702').then(m => { Object.assign(this, m.makerMembers.call(this)); this.mkInit(); return true; })
      .catch(() => { this._mkReady = null; this.setState({ mkErr: '製作工具載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._mkReady;
  }

  /* 第一次畫面出來：收掉 app.html 的開機畫面（#boot），再開始抓字型。
     字型以前跟主程式同時下載，慢速網路下兩邊搶頻寬，主程式晚一秒到；現在等畫面出來才抓，display=swap 先用系統字型。 */
  _bgm() {
    window.__bgmBusy = () => !!(this._audio && !this._audio.paused);
    return import(new URL('/js/bgm.js?v=009953a8bb', location.origin).href).then(() => { if (!this._bgmL) { this._bgmL = 1; addEventListener('sekai-bgm', () => { const b = window.__bgm.state(); this.setState({ bgm: b.on, bgmS: { m: b.mode, id: b.id, t: b.title, many: b.many } }); if (b.fail && b.on) this._toast('背景音樂載入失敗，請稍後再試'); }); } return window.__bgm; });
  }
  /* 瀏覽器閒下來再做（最晚 ms 毫秒）；沒有 requestIdleCallback（Safari）就晚一點用 setTimeout */
  _idle(fn, ms = 3000) { if (window.requestIdleCallback) requestIdleCallback(() => fn(), { timeout: ms }); else setTimeout(fn, Math.min(ms, 1200)); }
  /* 圖片載完才淡入：插進畫面時還沒載完的 <img> 先透明，load／error 後 0.4 秒淡入；已經在快取裡的照常直接顯示。
     src 換掉（詳細視窗換卡）也一樣。只加 class，不碰 inline style（onImgErr 設的 opacity 仍然優先）。 */
  _imgFade() {
    if (this._imgMo || typeof MutationObserver === 'undefined') return;
    // 列表格子會被重用：換了 src 就把上一張留下的「載不到」狀態（onImgErr 的 .img-fail、透明度、data-alt 是否試過）清掉
    if (!this._imgFailMo) {
      this._imgFailMo = new MutationObserver(list => { for (const m of list) { const i = m.target; if (i.tagName !== 'IMG' || (i.dataset.alt && i.src === i.dataset.alt)) continue; if (i.dataset.altTried) delete i.dataset.altTried; if (i.parentElement && i.parentElement.classList.contains('img-fail')) { i.parentElement.classList.remove('img-fail'); i.style.opacity = ''; } } });
      this._imgFailMo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['src'] });
    }
    try { if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}
    const done = ev => { const i = ev.currentTarget; i.removeEventListener('load', done); i.removeEventListener('error', done); i.classList.remove('if-0'); i.classList.add('if-1'); };
    const hook = i => {
      if (i.complete || i.closest('#boot') || i.getAttribute('fetchpriority') === 'high') return;   // 首屏主圖（LCP）不先藏起來，載到就直接顯示
      i.classList.remove('if-1'); i.classList.add('if-0');
      i.addEventListener('load', done); i.addEventListener('error', done);
    };
    this._imgMo = new MutationObserver(list => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.target.tagName === 'IMG') hook(m.target); continue; }
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === 'IMG') hook(n); else if (n.firstElementChild) n.querySelectorAll('img').forEach(hook);
        }
      }
    });
    this._imgMo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }
  /* ---------- 開場動畫（動畫專場；程式在 js/intro.js，要播才載） ----------
     自動播放：每天第一次「從首頁進站」播一次（約 6 秒，隨時可略過、可關）。
     不自動播：設定關閉、系統減少動態效果、自動化瀏覽器（測試與爬蟲）、背景分頁、帶了其他頁或參數的深連結。
     ?intro=1 或「特別專案」「⌘K」可以手動進專場模式：點畫面換字、拖曳攪動粒子，不會自己結束。 */
  _introAuto() {
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('intro') === '1') return 'show';
      if (navigator.webdriver || document.hidden) return '';
      if (localStorage.getItem('sekai-intro') === 'off') return '';
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return '';
      const keys = [...u.searchParams.keys()];
      if (keys.some(k => k !== 'page') || (u.searchParams.get('page') || 'home') !== 'home') return '';
      if (localStorage.getItem('sekai-intro-day') === new Date().toDateString()) return '';
      return 'auto';
    } catch (e) { return ''; }
  }
  _introTr(x) { try { return this._i18n && this.state.lang !== 'zh-TW' ? this._i18n.tr(x) : x; } catch (e) { return x; } }
  /* 今天的一句話：角色生日（用壽星的代表色）＞ 進行中的活動與剩餘時間 ＞ 日期 */
  _introCtx() {
    const tr = x => this._introTr(x), s = this.state, d = new Date(), out = {};
    const bd = (s.charProfiles || []).find(b => b.m === d.getMonth() + 1 && b.d === d.getDate());
    if (bd) { const nm = this.charShort(bd.ch) || ''; out.line = tr('今天是' + nm + '的生日'); out.accent = this.CHARA_COLOR[bd.ch]; out.words = [tr(nm), 'HAPPY BIRTHDAY']; }
    const ev = this.eventOf(s.live);
    if (ev && ev.name && this._endMs && this._endMs > Date.now()) {
      /* 剩餘時間寫成「3 天 3 小時」（跟待機畫面一樣）：「3天 3:11」的 3:11 看起來像 3 點 11 分 */
      const ms = this._endMs - Date.now(), dd = Math.floor(ms / 86400000), hh = Math.floor(ms % 86400000 / 3600000), mi = Math.floor(ms % 3600000 / 60000);
      const lt = dd ? tr(dd + ' 天 ' + hh + ' 小時') : hh ? tr(hh + ' 小時 ' + mi + ' 分') : mi < 1 ? tr('不到 1 分') : tr(mi + ' 分');
      const l = tr('「' + ev.name + '」進行中 · 剩 ' + lt);   // 名稱放「」：英日介面照句型翻、活動名換成日服原名
      if (out.line) out.sub = l; else { out.line = l; out.words = [ev.name, tr('活動進行中')]; }
    }
    if (!out.line) out.line = d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + tr('（' + '日一二三四五六'[d.getDay()] + '）');
    /* 沒有當天資訊時，副標題換成下一位壽星（每次都一樣的宣傳句排最後） */
    if (!out.sub) {
      const t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const nx = (s.charProfiles || []).map(b => { let t = new Date(d.getFullYear(), b.m - 1, b.d).getTime(); if (t <= t0) t = new Date(d.getFullYear() + 1, b.m - 1, b.d).getTime(); return { b, t }; }).sort((a, b) => a.t - b.t)[0];
      if (nx && this.charShort(nx.b.ch)) out.sub = tr('下一位壽星：' + this.charShort(nx.b.ch) + '（' + nx.b.m + '/' + nx.b.d + '）');
    }
    if (!out.sub) out.sub = tr('Project SEKAI 台服資源站 · 資料每日自動更新');
    return out;
  }
  playIntro(mode) {
    if (this._introBusy) return Promise.resolve(null);
    const tr = x => this._introTr(x);
    /* 手動開專場時也尊重「減少動態效果」：上千顆粒子的爆炸動畫正是前庭敏感的人要避開的，先問一聲 */
    try { if (mode === 'show' && matchMedia('(prefers-reduced-motion: reduce)').matches && !confirm(tr('你的系統設定了「減少動態效果」：開場動畫有大量粒子快速移動，仍要播放嗎？'))) return Promise.resolve(null); } catch (e) {}
    this._introBusy = true;
    return import('./js/intro.js?v=c6d757fced').then(m => {
      const h = m.playIntro({
        mode, colors: Object.values(this.CHARA_COLOR), title: ['SEKAI', tr('資源中心')],
        labels: { skip: tr('略過 ✕'), off: tr('不再自動播放'), hint: this._touchOnly() ? tr('點一下畫面換下一個 · 拖曳攪動粒子') : tr('點擊或按 → 換下一個 · 拖曳滑鼠攪動粒子'), label: tr('開場動畫'), close: tr('離開 ✕') },
        ctx: () => this._introCtx(),
        onOff: () => { try { localStorage.setItem('sekai-intro', 'off'); } catch (e) {} this.setState({ introOff: true }); this._toast(tr('已關閉自動播放；「特別專案」裡隨時可以再看')); },
        onClose: () => { this._introBusy = false; },
      });
      if (!h) this._introBusy = false;
      return h;
    }).catch(() => { this._introBusy = false; return null; });
  }
  /* iPhone：鍵盤收起後畫面沒歸位 —— iOS 打字時會把「看得到的畫面」（visual viewport）往下平移讓輸入框露出來，
     收鍵盤後有時候沒移回去（visualViewport.offsetTop 還留著幾百 px）。結果底部導覽列、回頂鈕、小幫手這些
     position:fixed 的東西全部浮在半空中，頂端黏著的標題列被推出畫面，要重新整理才會好。
     沒放大、沒在打字、卻偵測到平移時：先把版面捲到眼睛看到的位置（通常這樣就歸位）；
     WebKit 不理的話，改用 --vv-fix／--vv-top 把底部的固定元件往下、標題列往上補回去（app.html）。 */
  /* 純觸控裝置（手機、平板，沒有滑鼠游標） */
  _touchOnly() {
    try { return matchMedia('(hover: none) and (pointer: coarse)').matches; } catch (e) { return false; }
  }
  /* 觸控裝置沒有真正的「游標停在上面」：點一下之後 :hover 會一直黏著，卡片停在浮起來的位置、圖片停在放大，
     看起來像東西亂跑。在純觸控裝置上把所有 :hover 規則裡的位移／縮放拿掉（陰影、顏色照留），
     樣式表有新增規則時（版面執行環境會邊畫邊加）在下一次觸控前補掃。 */
  _noStickyHover() {
    if (!this._touchOnly() || this._nshOn) return;
    this._nshOn = true;
    const seen = new WeakMap();
    const walk = rules => {
      for (const r of rules) {
        if (r.cssRules && r.cssRules.length && !r.selectorText) { walk(r.cssRules); continue; }
        if (r.selectorText && r.selectorText.indexOf(':hover') >= 0 && r.style) {
          for (const k of ['transform', 'translate', 'scale', 'rotate']) if (r.style.getPropertyValue(k)) r.style.removeProperty(k);
        }
      }
    };
    const scrub = () => {
      for (const sh of document.styleSheets) {
        let rules; try { rules = sh.cssRules; } catch (e) { continue; }
        if (!rules || seen.get(sh) === rules.length) continue;
        seen.set(sh, rules.length);
        try { walk(rules); } catch (e) {}
      }
    };
    scrub();
    document.addEventListener('touchstart', scrub, { passive: true, capture: true });
  }
  _vvGuard() {
    const vv = window.visualViewport;
    if (!vv || this._vvG) return;
    this._vvG = true;
    const de = document.documentElement;
    let timer = 0, tries = 0, kbAt = 0;   // kbAt：最近一次從輸入框離開（收鍵盤）的時間
    let lastOff = -1, scrollAt = 0;       // 上一次量到的平移量、最近一次捲動頁面的時間（判斷「卡住」用）
    const typing = () => {
      let a = document.activeElement;
      if (a && a.tagName === 'IFRAME') { try { a = a.contentDocument.activeElement; } catch (e) { return true; } }   // 內嵌頁裡的輸入框也算在打字
      return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !!a.isContentEditable);
    };
    const clear = () => { if (!de.classList.contains('vv-fix')) return; de.classList.remove('vv-fix'); de.style.removeProperty('--vv-fix'); de.style.removeProperty('--vv-top'); };
    const check = () => {
      timer = 0;
      if (vv.scale > 1.02 || typing()) { tries = 0; return; }          // 使用者自己放大、或鍵盤開著：iOS 本來就會平移
      const off = vv.offsetTop;
      if (off < 2) { tries = 0; lastOff = -1; clear(); return; }
      // 剛收鍵盤的那幾秒照舊：先試著捲回去。超過幾秒才出現（或一直沒歸位）的平移：
      // 平常捲動時 iOS 網址列伸縮也會讓 offsetTop 短暫不為 0，所以要「沒在捲、隔 300ms 量兩次都一樣」才算卡住，
      // 卡住就直接用 --vv-fix 把底部固定元件補回去，不捲頁面（以前捲頁面會讓底部整排跟著跳）
      const fresh = Date.now() - kbAt <= 4000;
      if (!fresh && !de.classList.contains('vv-fix')) {
        const stuck = lastOff >= 0 && Math.abs(off - lastOff) < 2 && Date.now() - scrollAt > 250;
        lastOff = off;
        if (!stuck) { timer = setTimeout(check, 300); return; }
        tries = 2;
      }
      if (tries < 2) {                                                  // 第一次原地捲一下、第二次捲到看得到的位置
        tries++;
        try { window.scrollTo(window.scrollX, window.scrollY + (tries === 1 ? 0 : Math.round(off))); } catch (e) {}
        timer = setTimeout(check, 180);
        return;
      }
      de.style.setProperty('--vv-fix', Math.max(0, Math.min(Math.round(off), Math.round(off + vv.height - window.innerHeight))) + 'px');   // 最多補回平移量本身
      de.style.setProperty('--vv-top', Math.round(off) + 'px');
      if (!de.classList.contains('vv-fix')) this.teleErr('vv-stuck ' + Math.round(off) + 'px ' + (this.state.page || ''));   // 真機回報：哪幾頁常卡住
      de.classList.add('vv-fix');
    };
    const soon = ms => { clearTimeout(timer); timer = setTimeout(check, ms || 140); };
    vv.addEventListener('resize', () => soon());
    vv.addEventListener('scroll', () => soon());
    window.addEventListener('scroll', () => { scrollAt = Date.now(); if (vv.offsetTop >= 2 || de.classList.contains('vv-fix')) soon(320); }, { passive: true });
    document.addEventListener('focusout', e => { const t = e.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) { kbAt = Date.now(); soon(350); } });
    window.addEventListener('pageshow', () => soon());
    window.addEventListener('sc-kb-close', () => { kbAt = Date.now(); soon(350); });   // 內嵌頁收鍵盤（_mobileGestures 轉過來的）
  }
  _bootDone() {
    // 等第一次畫面真的上了螢幕（兩個 rAF）才淡出，才不會露出還沒畫完的頁面；淡出時內容稍微放大，像是「打開」進站
    const b = document.getElementById('boot'), intro = this._introAuto();
    const out = () => { if (!b || b.classList.contains('out')) return; b.classList.add('out'); setTimeout(() => b.remove(), 400); };
    if (intro) {
      if (intro === 'auto') { try { localStorage.setItem('sekai-intro-day', new Date().toDateString()); } catch (e) {} }
      // 開場動畫蓋上來（0.35 秒淡入）之後才收掉開機畫面；載不到就照常淡出
      this.playIntro(intro).then(h => { if (h) setTimeout(() => { if (b) b.remove(); }, 400); else out(); });
      setTimeout(() => { if (!document.getElementById('sc-intro')) out(); }, 2500);
    } else if (b) {
      try { requestAnimationFrame(() => requestAnimationFrame(out)); } catch (e) { out(); }
      setTimeout(() => { if (b.isConnected && !b.classList.contains('out')) out(); }, 600);   // 背景分頁不跑 rAF：保底
    }
    if (!document.getElementById('sc-fonts')) {
      const l = document.createElement('link');
      l.id = 'sc-fonts'; l.rel = 'stylesheet';
      // 字型表放在本站（tools/build-fonts.py 從 Google 抓回來的）：2.0 之後只有 Archivo（標題拉丁字）與 JetBrains Mono（數字），中文用系統黑體不下載。
      // Noto Sans JP 只有製作工具用得到，由 js/maker.js 進頁才載
      l.href = './css/fonts.css?v=04d34c69c7';
      document.head.appendChild(l);
    }
    this._skinFonts(this.skinNow());
    this._skinCss();
  }

  /* ---------- WL3 專區（延後載入，程式在 js/wl3zone.js，資料在 data/wl3-zone.js） ---------- */
  wzLoad() {
    if (this._wzReady) return this._wzReady;
    this.setState({ wzErr: '' });
    this._wzReady = import('./js/wl3zone.js?v=8ff38a3418').then(m => { Object.assign(this, m.wzMembers.call(this)); this._wzH = this.wzHandlers(); this.wzInit(); return true; })
      .catch(() => { this._wzReady = null; this.setState({ wzErr: 'WL3 專區載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._wzReady;
  }

  /* ---------- WL3 綜合力計算器（延後載入，程式在 js/wl3pow.js，資料在 data/wl3-power.js） ---------- */
  wpLoad() {
    if (this._wpReady) return this._wpReady;
    this.setState({ wpErr: '' });
    this._wpReady = import('./js/wl3pow.js?v=9eb4176d9f').then(m => { Object.assign(this, m.wpMembers.call(this)); this._wpH = this.wpHandlers(); this.wpInit(); return true; })
      .catch(() => { this._wpReady = null; this.setState({ wpErr: 'WL3 計算器載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._wpReady;
  }

  /* ---------- 帳號 ----------
     後端是同一個 Worker（games 子網域），跟主站不同來源，所以每個請求都要
     credentials:'include' 才會帶上 session cookie，後端也對應開了具名的 CORS。 */
  async api(path, opts) {
    if (this._mockReady) await this._mockReady;
    const o = Object.assign({ credentials: 'include', headers: {} }, opts || {});
    if (o.body && typeof o.body !== 'string') { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(o.body); }
    /* 以前沒有逾時：連線卡住時 await 永遠不回來，「處理中…」的按鈕與 _meLoading 這類旗標就一直鎖著。
       opts.timeout（毫秒）給各呼叫自己訂；沒給的用 240 秒保底（AI 對話後端最長會等 150 秒，不能更短）。 */
    const ms = o.timeout || 240000; delete o.timeout;
    let tm = 0, late = false, r, d = null;
    if (!o.signal && typeof AbortController !== 'undefined') { const c = new AbortController(); o.signal = c.signal; tm = setTimeout(() => { late = true; c.abort(); }, ms); }
    try {
      r = await fetch(this.GAMES_API + path, o);
      try { d = await r.json(); } catch (e) { if (late) throw e; }   // 讀內容讀到一半逾時不能當成「空的成功回應」
    } catch (e) {
      if (late) throw Object.assign(new Error('資料來源太久沒有回應，網路可能很慢。'), { name: 'TimeoutError' });
      throw e;
    } finally { clearTimeout(tm); }
    // 後端的 error 是機器可讀的代碼(server_error…),message 才是人看的原因。
    // 原本只取 error,結果畫面只顯示「server_error」,等於什麼都沒說。
    if (!r.ok) {
      const code = (d && d.error) || ('HTTP ' + r.status);
      const why = d && d.message ? (' — ' + d.message) : '';
      throw Object.assign(new Error(code + why), { status: r.status, code, data: d });
    }
    return d;
  }

  /* PRO SEK"AI"（hi.html，獨立的 AI 聊天頁）：入口人人看得到。轉場、預載與播放器交接在 js/hientry.js，滑過、聚焦或點入口才載，開站不多抓東西 */
  hiHref() { return this._pathMode() ? '/prosekai' : '/hi.html'; }
  hiMod() { return this._hiP || (this._hiP = import('./js/hientry.js?v=dbc79e15ab').catch(e => { this._hiP = null; throw e; })); }
  hiUp() { return this.hiMod().then(m => { m.mount(this.hiHref(), this); this._hiOk = true; return m; }); }
  hiNear(e) {
    if ((e.type === 'focusin' || e.pointerType === 'touch') && !this._dockP && e.target && e.target.closest && e.target.closest('.hic [data-hi]')) this.dockMod().catch(() => {});   // 首頁卡片在原地聊：點到才載小窗的程式
    const a = !this._hiOk && e.target && e.target.closest && e.target.closest('[data-hi]'); if (!a) return;
    if (e.type !== 'click' || !a.href) { this.hiUp().catch(() => {}); return; }
    if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); this.goHi(a);   // 還沒載到就點了：載好再走，轉場與播放器才接得上
  }
  /* 首頁介紹卡送出：要問的字放 sessionStorage（不放網址，才不會留在歷史、也不能從別的網站帶進來），聊天頁讀完就刪（js/hi.js）。空白＝只進聊天頁 */
  /* 卡片送出：在原地聊（js/hidock.js 的 inline，跟右下角小窗同一個 iframe）。3 秒內載不到、畫面太矮：照舊整頁過去。一次只走一邊 */
  hiAsk(e, t) {
    const b = e.currentTarget.closest('.hic').querySelector('.hic-box'), i = b.querySelector('input'); t = String(t == null ? i.value : t).trim();
    if (!t) { this.goHi(b); return; }
    if (this._hiBusy) return;
    if (this.state.hiSl) this.setState({ hiSl: false });
    this._hiBusy = true; i.value = t.slice(0, 2000);   // 確定送出才清掉
    let over = false; const end = ok => { if (over) return; over = true; clearTimeout(tm); this._hiBusy = false; if (!ok) this._hiFull(b, t); };
    const tm = setTimeout(() => end(false), 3000);
    this.dockMod().then(d => { if (!over) end(d.inline(t)); }).catch(() => end(false));
  }
  hiHas() { try { return /^[\w-]{1,64}$/.test(sessionStorage.getItem('hi-dock-c') || ''); } catch (e) { return false; } }   // 小窗裡有聊到一半的對話
  _hiFull(b, t) {
    try { if (t) sessionStorage.setItem('hi-ask', JSON.stringify({ t, at: Date.now() })); else sessionStorage.removeItem('hi-ask'); } catch (er) {}
    this.goHi(b);
  }
  hiSd() { let o = 0; try { o = +localStorage.getItem('sekai-oshi'); } catch (e) {} return '/img/gx/sd_' + (o >= 1 && o <= 26 ? o | 0 : 21) + '.webp'; }   // 推角，沒設就是 miku
  goHi(a) { const u = this.hiHref(); Promise.race([this.hiUp(), new Promise((ok, no) => setTimeout(no, 1200))]).then(m => m.open(u, a), () => { location.href = u; }); }

  /* 開站就問一次「我是誰」。失敗不擋任何既有功能 —— 整站在沒登入時本來就能用。 */
  /* fresh：剛登入／改完密碼後的呼叫。以前這時若開站那次還在飛就直接 return，
     之後拿到的是登入前送出的舊回應（未登入），畫面停在登入卡；現在等那次回來再問一次。
     其他呼叫照舊共用進行中的那一次（回同一個 promise，await 才真的等得到結果）。 */
  async loadMe(fresh) {
    if (this._meLoading) { if (fresh) this._meAgain = true; return this._meP; }
    this._meLoading = true;
    let done; this._meP = new Promise(ok => { done = ok; });
    try {
      const d = await this.api('/api/me', { timeout: 20000 });
      this.setState({ me: d && d.user ? d.user : null, meErr: '' });
      if (this.state.page === 'account' && d && d.user) this.loadMailSet(1);
      if (this.state.page === 'admin' && d && d.user && d.user.is_admin) { this.loadAdmin(); this.loadDash(); }   // 直接開後台時，等身分確認後才抓
      /* 帳號裡存的玩家 ID 帶回綁定欄位；沒存過就用本機設定的 Player ID 補上。
         只在欄位還是空的時候補,否則使用者清空欄位會被一直塞回去。 */
      const mu = (d && d.user) || null;
      if (mu) {
        this.setState(st => {
          if (st.applyUid) return {};
          let local = '';
          try { local = localStorage.getItem('sekai-app-pid') || ''; } catch (er) {}
          return { applyUid: mu.apply_uid || local || '' };
        });
      }
      if (d && d.user && d.user.status === 'approved') { this.loadSocial().then(() => { if (this.state.page === 'account') { this.pbLoad(); this.pbRefresh(); } return this.syncStart(); }).catch(() => this.pullCloud()); this.loadNotices(); this.loadCredits(); this.loadUsage();
        /* 登入前在首頁按「結算前提醒我」帶好的表單：登入回來後放回帳號頁的訂閱表單 */
        try { const pend = sessionStorage.getItem('sekai-wform-pending'); if (pend) { sessionStorage.removeItem('sekai-wform-pending'); const P = JSON.parse(pend); if (P && P.kind && !this.state.wForm) { this.setState({ wForm: P, wBusy: '已帶入登入前選的提醒，確認後按建立' }); if (this.state.page !== 'account') this.go('account'); } } } catch (er) {} }
    } catch (e) {
      /* 這裡本來把錯誤吞掉只顯示「未登入」,結果 CORS、cookie、500 全都長一樣,
         連我自己都查不出是哪一種。改成把實際原因留下來顯示在畫面上。 */
      this.setState({ me: null, meErr: (e && e.message) || String(e) });
    } finally {
      this._meLoading = false;
      if (this._meAgain) { this._meAgain = false; this.loadMe().then(done); }
      else { done(); if (this.state.page === 'car') setTimeout(() => this.carLoad(), 0); }   // 車隊頁要等知道是誰才能問有哪些車隊
    }
  }

  /* ---------- 私車排班（菜根機器人的排班，經 Worker 的 /car/api/* 代理） ----------
     Worker 驗站內登入、簽章後轉給機器人；權限（成員／管理員）由機器人依車隊角色決定。
     每個請求都帶 gid（哪個車隊）與 car（第幾車，1～99），每台車各自一份班表、各自運作。
     注意：名字、標籤、細節、候補名單全是使用者可控字串：一律交給模板的 {{ }}（React 文字節點），
       絕不拼進 innerHTML；顏色只接受 #RRGGBB，其他一律換成預設灰。 */
  CAR_USER_RE = /^[a-z0-9_]{3,20}$/;
  /* 本機開發用的假後端：只在 localhost／127.0.0.1 且網址帶 ?carmock=<模式> 才載入 tests/car-mock.js
     （那個資料夾不在 vercel.json 的 builds 裡，正式站連檔案都沒有；主機名不對也根本不會去抓）。 */
  _carMockInit() {
    let dev = false;
    try { dev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch (e) {}
    if (!dev) return null;
    let mode = '';
    try {
      const q = new URLSearchParams(location.search).get('carmock');
      if (q != null) { if (q === 'off' || q === '') sessionStorage.removeItem('sekai-carmock'); else sessionStorage.setItem('sekai-carmock', q); }
      mode = sessionStorage.getItem('sekai-carmock') || '';
    } catch (e) {}
    if (!mode) return null;
    return import('./tests/car-mock.js').then(m => m.install(this.GAMES_API, mode)).catch(e => { try { console.warn('car mock 載入失敗', e); } catch (er) {} });
  }
  /* 載入班表。only 給定時只重抓那一車（操作後），否則整個車隊的每一車平行抓（切車隊時）。 */
  /* ===== 車隊頁子分頁 =====
     CAR_TABS：[id, 名稱, 只限管理員]。每個分頁自己實作兩支方法（沒實作就是空分頁）：
       carSec_<id>(force)   讀資料：切到該分頁、切車隊／切車、按重新整理時呼叫
       carSecVals_<id>(c)   回傳該分頁模板要的值與 on* 事件；只有「目前分頁」會被呼叫
                            c = { s, gd, st, carNo, admin, segOn, pill }
     共用：carSecKey(name, perCar) 產生含 gid（與車號）的快取 key；
          carSecFetch(key, path, opt, force) 讀 /car/api<path>，結果放 state.carSec[key] = {data, err, busy, at}；
            重抓失敗但已經有上一份 data 時（實作在 js/car.js）：data 留著、只寫 err，at 不更新（下次進來會再抓），
            force 不是 'poll' 才跳提示（背景輪詢不吵人），並回傳 null。所以 err 有值時 data 可能是舊的，
            分頁不要當成剛抓到的來用（system 分頁在 err 有值時就不看 data）；
          carSecOf(key)／carSecPut(key, patch) 讀寫同一份快取。寫入動作一律走 carAct（一次一個、錯誤浮出、409 重抓）。 */

  /* @@SEC-A@@ sched（班表加強：開班砍班、代報、批次（複製／清空／鎖定）、成員池、鎖定／待確認標示、快速操作（重排補位、重繪看板））：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* 班表分頁加強（A 組）。state 鍵一律 carA* 開頭（初始值都是 undefined，讀的時候自己給預設）：
       carATool 排班工具分頁（run／proxy／copy／range）　carAD／carAR 工具共用的日期與時段文字
       carASignRole 報班身分（pusher／s6）　carAPxName 代報班的成員名　carACpFrom／carACpTo 複製班表
       carARole 成員池放人時的身分（''＝自動／s6／pusher）　carAPoolQ 成員池搜尋　carAPick 點選放置中的成員名
       carABusy 連續寫入進行中
     日期一律用機器人的「今天」（st.today）往後推，不用瀏覽器時鐘；時段「22-26」的 24 點以後落在隔天 00:00 起
     （機器人班表的 key 只存 00:00～23:00，跨日顯示的 24:00+ 是隔天的班）。 */
  /* 工具選單的日期：使用者選過就用他選的，否則跟著上面日期列選中的那天（跨日列或 7 天外就用今天） */
  /* 「20-22」→ {groups:[{date, hours:['20:00','21:00']}], n, txt}；單一數字＝那一小時；24 點以後排到隔天 */
  /* 名稱（或別名，不分大小寫）→ {uid, name}；本機名冊找不到就問機器人 /members?q= */
  /* 一連串寫入（開班一小時一個請求、跨午夜的時段分兩天送）：依序走 carAct，任何一個失敗就停在那裡
     （carAct 已經把錯誤浮出來）。回 {out:[成功的回應], fail} */
  /* 失敗在中途：把 carAct 浮出的錯誤訊息補上「已完成幾個」 */
  /* 機器人先回 {pending:true} 的動作：等它做完（約 5 秒）再抓一次班表 */
  /* 開班（mark）／砍班（unmark）一段時間：機器人 /run 一次一小時 */
  /* 管理員代報班／取消：機器人 /signup 帶 uid（管理員代報直接確認並重排） */
  /* 成員自己報一段時間／取消（機器人只准操作自己；鎖班或沒開班的時段會被略過） */
  /* 複製班表（同一台車）：只複製開班時段／連人員一起 */
  /* 整段處理：清空人員（保留開班）／鎖定／解鎖 */
  /* 快速操作：重排補位／重繪看板。機器人做不完會先回 {pending:true, msg}，5 秒後再抓一次班表 */
  /* 單一時段砍班（表格／看板每一列的按鈕）；跨日時段是昨天的日期，機器人會拒絕，先擋下 */
  /* 成員池「點一下成員、再點座位」：手機沒有 HTML5 拖放，靠這個排人（桌機也能用） */
  /* 多車：機器人回 400 {cars_enabled} ＝ 這台車已被關掉（別處把車數調低）。收掉超過的車，
     目前就在那台車的話切回第一台；回傳切過去那台的名字（給錯誤訊息用）。 */
  /* /state 會帶目前的車清單（cars）：車數或車名變了（例如在設定改了 cars_enabled／car_name_N）就同步分頁，
     新開的車順便載入班表；目前那台被關掉就切到第一台 */
  /* ===== 車隊模式：每個時段可以各自指定跑者（P1）=====
     /state 每一列帶 p1 {name, custom, bonus}（custom＝另外指定的；false＝車隊預設跑者），最上層 team_mode＝車隊（true）／私車（false）。
     私車模式只顯示不給改；車隊模式管理員可以：點跑者格開小視窗、看板把成員拖到／點到 P1 格、開班時順便帶跑者、「指定跑者」工具一次改一段。
     寫入 POST /runner {date, hours:[HH:MM…], runner}（runner 空字串＝恢復預設跑者；只會動已開班的時段，回 done／skip）。
     跨日列（昨天的日期）機器人會拒絕，前端先擋。state 鍵：carRunName／carRunChain（小視窗）、carARunWho（開班順便帶）、carARunSetWho（工具）。 */
  /* 角色：admin＝管理員（全部）；scheduler＝排班身份組（班表分頁的工具跟管理員一樣，但沒有設定／紀錄／系統分頁、不能改設定）；member */
  /* 輸入的文字 → 要送給機器人的 runner：剛好是名冊裡某人的名字或別名（不分大小寫）就換成他的正式名字，其餘原樣送（沒註冊的跑者直接打名字） */
  /* 這一列起、同一天「一小時接一小時」連著開班的時段（chain 關掉就只有自己） */
  /* ['20:00','21:00','22:00'] → 20-23；不連續就列幾個時段 */
  /* 小視窗的「指定」／「恢復預設跑者」 */
  /* 點跑者：只有車隊模式的管理員、而且不是跨日列才有反應。看板上如果成員池有點選中的人＝直接指定他，否則開小視窗 */
  /* 看板：成員池點選中的成員 → 點 P1 格；或把成員拖到 P1 格（座位上的人不能拖來當跑者） */
  /* 工具「指定跑者」：一段時間一次改（跨午夜分兩天送）。某一天整段都還沒開班機器人回 400 {skip}：算跳過、繼續下一天 */
  /* 私車／車隊模式開關（整個車隊共用，不分車）：POST /setting {key:'team_mode'}，改完每一台車都重抓 */
  /* 跑者自行報跑（車隊模式）：管理員的開關；跑者成員自己開班／取消。機器人端 POST /runself，身分一律看登入的人 */
  /* 班表分頁：切回來超過 8 秒就重抓目前這台車；管理員順便載名冊（成員池、代報班要 uid） */

  /* ---------- end @@SEC-A@@ ---------- */

  /* @@SEC-B@@ members（成員：名冊、成員編輯、在線人員）：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* 成員分頁＝兩個子畫面（state.carMbView：'roster' 名冊｜'online' 在線人員）。
     名冊 GET /members（整個車隊共用、不分車；成員版沒有 uid／綜合力）；編輯 POST /member（管理員）。
     在線人員 GET /online：「本時段就位」跟著車走，所以每一台車平行各問一次；語音／網頁／Discord 在線是整個車隊共用，
     取第一個成功的回應。開著這個畫面時每 10 秒自動更新（分頁藏起來、離開車隊頁或切走就停）。
     自己的 state 鍵一律 carMb 開頭：carMbView、carMbQ（搜尋字）、carMbSrv（名冊超過 300 人時的機器人端搜尋結果）、
     carMbEdit（編輯中的成員，含 gid）與表單 carMbFB／carMbFS／carMbFP／carMbFA。 */
  /* 機器人最多回 300 位（依倍率排序）。名冊有被截斷時，搜尋改問機器人（比對名稱、別名；管理員也比對 uid），
     否則直接在手上的名單裡篩，不必每打一個字就打一次 API。 */
  /* 綜合力：跟機器人同一套規則（小於 1000 當「萬」）；可以寫 35.2萬／35.2w。整數在這裡先算好再送，
     避免機器人 int(35.2*10000)=351999 的浮點誤差。回傳 null＝格式錯。 */
  /* 在線人員：每台車各問一次 /online（同一輪一次 setState）。quiet＝輪詢：不顯示載入骨架、失敗時保留上一份資料。 */

  /* ---------- end @@SEC-B@@ ---------- */

  /* @@SEC-C@@ stats（統計：缺額分析、歷史班表、色段監控與完整紀錄）：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* 統計分頁裡再分三塊（state.carStView）：
       insight 缺額分析（每車）GET /insight            → 未來 7 天填充率、缺額時段（缺 S6、候補可補）、出勤排行；停在這頁每 20 秒自動更新
       hist    歷史班表（每車，唯讀）GET /history?dates=1 → 日期索引（含封存期數）；GET /history?date= → 那天的班表
       seidan  色段監控（整個車隊）GET /seidan           → 先 live=0 秒回，再抓即時排名（機器人要等 HiSekai 最多 15 秒）；停在這頁每 60 秒更新
               完整紀錄 GET /seidan/detail?pid=&limit=&offset=＋判定分析 GET /seidan/analysis?pid=&hours=（成員也能看）
               管理員 POST /seidan {pid, action: toggle|field|clear_alerts|config|preview|meta|add|delete|default}
               設定面板＋即時預覽（state.carSeiEd）：改參數停手 0.4 秒就用草稿重播 round_log，停著時每 60 秒重算
     玩家名、暱稱、活動名、周邊玩家名都是外部字串：只走 {{ }}；pid／player_id 一律當字串（19 位數會失去精度）。 */
  /* 背景更新：只在「車隊頁 → 統計」而且分頁在前景時；失敗就安靜跳過（不把畫面換成錯誤卡） */
  /* 要看哪一天：使用者選過（清單或日期欄，任何 YYYY-MM-DD 都收——清單裡沒有的日期機器人一樣會去現用班表與封存裡找）
     > 今天（清單裡有的話）> 清單第一個 */
  /* 色段總覽：第一次先 live=0（馬上有畫面），再補即時排名；已經有資料時（重新整理、背景更新）只抓即時版 */
  /* 管理員操作成功後，用機器人回的值直接改本地資料（不用再等一次 HiSekai） */
  /* ===== 色段監控：設定面板＋即時預覽（管理員）、判定分析（所有人） =====
     POST /seidan {action:'meta'}                        下拉選單（頻道／身分組／成員）、預設值（快取 carSecKey('seimeta')）
     POST /seidan {action:'preview', pid, params, hours} 用草稿參數重播 round_log（改完停 0.4 秒才送；畫面停著時每 60 秒重算）
     POST /seidan {action:'config', pid, cfg}            一次存多個設定（只送有改的欄位；機器人全部驗證過才寫入）
     POST /seidan {action:'add'|'delete'|'default'}      新增／刪除監控、預設玩家
     GET  /seidan/analysis?pid&hours                     完整紀錄頁的判定分析（成員也能看；用目前存的參數）
     state.carSeiEd  = {g, pid, f:{欄位: 字串／布林／陣列}, base:{開啟或存檔時的 f}, hours, errs}（null＝沒開）
     state.carSeiAdd = {g, player, ch, nick, thresh, role}（新增表單；null＝收起）
     預覽跟真的警報用同一組判定函式（機器人 seidan_core.py），這裡只負責畫。 */
  /* [key, 群組, 名稱, 型別（int／pct＝存 0～1 顯示 %／x＝倍數／bool）, 單位, 拉桿最小, 最大, 間隔, 還原預設時保留（通知類）] */
  /* 玩家資料（GET /seidan 的一筆，或 config 回來的 player）→ 表單字串 */
  /* 表單 → 判定參數（只放合法的；機器人會再驗一次） */
  /* 改表單：馬上更新畫面，停手 0.4 秒才送預覽 */
  /* 預覽：同樣的草稿不重送；新的請求出去後，舊的回來一律丟掉 */
  /* 還原預設：判定類參數填回機器人的預設值（通知方式、頻道、名單不動），還沒存 */
  /* 新增監控：頻道預設用目前最多人用的那個 */
  /* 完整紀錄頁的判定分析（GET，成員也能看） */
  /* ---------- 圖表與狀態（設定面板與完整紀錄頁共用） ---------- */
  /* SVG 圖：dc-runtime 會把 {{ }} 包成 <span>，放在 <svg><text> 裡畫不出來 → 軸標籤、門檻標籤改用疊在圖上的 HTML（位置用百分比）。
     hi＝游標停著（手機點一下）的那一場的時間字串（state.carSchHi），圖下面顯示那一場的細節。 */
  /* 分析結果 → 狀態膠囊、接下來會發的警報、警報清單（base＝目前存的參數的次數，用來跟草稿比） */
  /* 手機上點圖：點本身只有 2～3 px，點不準 → 點在圖上任何地方，就選橫向最近的那一場（±24 個圖座標單位內） */
  /* 設定面板＋即時預覽的畫面資料 */
  /* 數字兩種：
       carStN 簡化（億／萬）——總分、時速、每小時合計這類「看大小就好」的數字；
       carStX 精確整數（千分位）——每場相關的數字（單場分數、場均、最佳／最差、門檻、狀態不佳線）：
         色段在比的就是單場幾分，69,665 跟 71,204 縮成 7.0／7.1 萬看不出差多少。負數保留正負號 */
  /* 機器人的時間是 isoformat 字串：只切字串，不丟給 Date（Safari 不吃空白分隔的日期時間） */
  /* 色段卡片共用：統計格、周邊排名、24 小時分佈 */
  /* 單一玩家完整紀錄 */

  /* ---------- end @@SEC-C@@ ---------- */

  /* @@SEC-D@@ music（點歌：正在播放與佇列、搜尋點播、播放控制）：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* 點歌（語音／音樂；整個車隊共用，不分車）
     GET /status：成員拿精簡版 {online, voice_connected, voice_channel, playing, queue_len, queue, member_view:true}；
                  管理員另有 voice_home、mix、volume、auto_genre、latency（gemini_keys／openai 屬於系統分頁，這裡不顯示）
     POST /music {action}：search／play 成員也能用（每人最多 3 首排隊，超過機器人回 429）；
                  pause／skip／stop／mix／leave／volume／auto 限管理員（成員 403）
     播放要機器人待在 Discord 語音頻道：QQ 車隊（gid 以 qqg_ 開頭）不抓、不輪詢、不送動作，只顯示說明。
     可能很久的動作（play、清單、auto…）機器人超過約 12 秒會先回 {ok, pending:true, msg}、背景做完：浮出 msg，5 秒後再抓一次狀態。
     輪詢：只有「點歌分頁開著＋頁面看得見」時每 10 秒抓一次 /status；離開分頁或換頁後，下一次 tick 就自己停掉。
     歌名、點播者、語音頻道名都是使用者可控字串：只進 {{ }}；縮圖只收 https://。 */
  /* 輪詢與動作後的重抓：失敗時保留舊畫面，只多一行「狀態更新失敗」；上一次還沒回來就排一次補抓 */
  /* 寫入一律走 carAct（一次一個、錯誤訊息浮出）；pending＝機器人還在背景處理 */
  /* 搜尋是讀取（不走 carAct，不擋其他操作）；網址就直接點播，跟舊面板一樣 */
  /* 音量：拖拉時只改畫面，停手 0.45 秒後才送一次（避免拖一下送幾十個請求） */

  /* ---------- end @@SEC-D@@ ---------- */

  /* @@SEC-E@@ bridge（合班：配對碼／加入／續期／退出、共用車房、代報、各隊頻道）：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* 合班＝私車橋接：多個伺服器／QQ 群共用一張班表。發起的那一隊是跑者方，一次 200 小時，到期自動解散。
     GET /bridge 成員也能看；POST /bridge 只有管理員（機器人 _WEB_TIER 預設 admin，handler 再用 bridge_is_admin 擋）。
     多車車隊也能橋接（機器人 v12 起）：每台車的班表各自共用（一車對一車、二車對二車），加入時整組車數取兩邊較多的。
     配對、續期、房號、頻道跟車無關（帶 car=1）；代報要選哪台車，帶那台車的 car。
     指定「別隊」的動作（channel）用 target_gid 帶對方；gid 永遠是自己這隊，只拿來驗權限（合約 C2）。
     表單草稿放在 carSec['bridgeUi:<gid>']：切車隊時 carSec 整包清掉，草稿不會跟到別隊。
     機器人給的名字、房號、略過原因一律只走 {{ }}；頻道 ID 是大整數，全程當字串。 */
  /* 代報可選的日期：那台車的班表裡今天起有開班的日子（橋接共用的就是那一份）；班表還沒載到就給今天起 7 天 */
  /* 所有橋接寫入都走 carAct（一次一個、錯誤浮出）；car 預設 1，代報帶選的那台車。
     失敗時把完整訊息留在該卡片（浮動提示是單行，手機上長訊息會被截斷）。
     機器人來不及做完會回 {pending:true, msg}（合約 C1）：提示 msg，5 秒後重抓狀態。 */
  /* 配對碼有效期間，停在合班分頁時每 8 秒看一次有沒有隊伍加入；有人加入（碼被用掉）或過期就停 */
  /* 代報要報哪台車：表單選過的 → 目前看的那台 → 1 車（超過目前開的台數就退回 1 車） */

  /* ---------- end @@SEC-E@@ ---------- */

  /* @@SEC-F@@ settings（設定／紀錄／系統：全部設定鍵、多車設定、試算表同步、操作紀錄、機器人狀態、維護動作）：這一組的方法全部寫在這一行下面、下一個 @@SEC 標記上面 */
  /* ===== 設定／紀錄／系統（三個分頁都只限管理員；成員就算網址帶 carTab 也不讀、不顯示）=====
     設定：值與目錄都在管理員的 /state（settings、settings_meta、sections、channels、vchannels），不另外抓；
           寫入 POST /setting {key, value}。分車鍵（機器人的 _CAR_SETTING_KEYS，/state 會附 car_label）只改目前這一車，
           其餘全車隊共用。頻道 id 是 19 位數：一律當字串送、當字串存（機器人回的 value 是數字、會失真，不拿來用）。
           下拉選單的值要照原型別送回（reminder_lead_min 的選項是數字，送字串機器人會回 bad option）。
     試算表：POST /sheet（每車一張表）。紀錄：GET /log?src=。系統：GET /status（分頁開著、畫面看得到時每 10 秒重抓一次）、
           POST /action（維護）、快速指令（/run、/swap、/music、/action，班表指令只作用在目前這一車）。
     慢的寫入（點歌、維護、試算表）機器人可能先回 {ok, pending, msg}：照樣提示 msg，約 5 秒後重抓。 */
  /* 機器人產生的提示字串（msg、紀錄的動作名）只拿掉彩色 emoji；★✓✕ 保留 */
  /* 機器人回 pending 時：約 5 秒後重抓（切了車隊就不抓） */
  /* 中文輸入法選字時按的 Enter 不算送出（Safari 的 isComposing 會是 false，要看 keyCode 229） */
  /* 多筆依序送（快速指令的開班／砍班／換人），跟 carAct 共用「一次只跑一個」的鎖 */

  /* ---------- 設定 ---------- */
  /* 班表插畫圖庫（整個車隊共用）：GET /schedbg 列表＋縮圖（data URL）；POST /schedbg
       chunk（分段上傳：Worker 一次只收 256 KB，所以瀏覽器先縮到長邊 1920 的 JPEG、再切 18 萬字一段依序送，
       最後一段到齊機器人才組起來加進圖庫）／remove／mode（daily random fixed）／style（classic sheet）／preview */
  /* 顯示值：送出中的值 > 還沒存的草稿 > /state 的值 */
  /* 「排班規則」分區最上面的白話摘要：用目前的設定值（含還在送出中的值）說明座位怎麼排。
     cur(k)＝這一車目前的值；機器人 /state 對排班參數一律回「生效中的值」（沒設＝預設），所以這裡不用再猜預設。 */
  /* 立即同步（mode：''＝三方合併；'bot'／'sheet'＝第一次同步選方向或以機器人為準重寫）。
     慢的時候機器人先回 {pending}（約 5 秒後重抓狀態與班表）；失敗回 500 {error: 看得懂的原因, hint}；
     兩邊都有資料又還沒選方向 → 200 {need_choice}（什麼都沒改，卡片會顯示兩個選項） */
  /* 同步／檢查超過 12 秒，機器人先回 {pending}、在背景跑完。每 4 秒重抓狀態，直到機器人說做完了（info.busy 不見；
     舊機器人沒有 busy → 看同步時間、錯誤、要選方向、檢查時間有沒有變），最多 90 秒；
     停下來時把「正在同步…完成後狀態會更新」那句換成結果，不會一直掛著 */
  /* 復原一筆「從試算表套用的變更」：只還原之後沒再被改過的時段；下一輪同步會把還原後的內容寫回表上 */

  /* ---------- 紀錄（GET /log?src=，機器人只回最新 150 筆，新的在前） ---------- */

  /* ---------- 系統：機器人狀態（輕量輪詢）、快速指令、快速操作、同步與維護 ---------- */
  /* 只在：車隊頁、系統分頁、管理員、畫面看得到 時才重抓；離開車隊頁或系統分頁就停掉計時器 */
  /* 快速指令（舊面板置頂指令列的文法）。班表指令只作用在目前這一車；多時段依序送 */
  /* ---------- end @@SEC-F@@ ---------- */

  /* 寫入型操作的共用外殼：一次只跑一個、錯誤訊息浮出來、座位變動（409）就重抓。
     soft(e)（選填）：呼叫端想自己消化某種錯誤時給——回傳非空值＝當成這次的結果、不浮錯誤；回傳空值＝照常浮出錯誤 */
  /* 拖拉換人：同一班內兩人互換（對方是空位＝原位清空）；拖到別的時段＝把他也排進那一格（原本的班不動）；
     拖到「移出」區＝清空原座位。邏輯跟機器人原本的網頁面板一致。 */

  /* ---------- 帳號密碼、QQ 註冊／綁定／重設（Worker 的 /auth/*） ---------- */
  _authErr(e) {
    if (e && e.status === 429) return '嘗試次數太多，請 15 分鐘後再試';
    const d = e && e.data;
    return String((d && (d.message || d.error)) || (e && e.message) || '發生錯誤');
  }
  async lgLogin() {
    const s = this.state, u = String(s.lgUser || '').trim().toLowerCase(), p = String(s.lgPass || '');
    if (!u || !p) { this.setState({ lgMsg: '請輸入帳號與密碼' }); return; }
    if (s.lgBusy) return;
    this.setState({ lgBusy: true, lgMsg: '' });
    try {
      await this.api('/auth/password/login', { method: 'POST', body: { username: u, password: p }, timeout: 20000 });
      this.setState({ lgBusy: false, lgPass: '' });
      await this.loadMe(1);
      if (this.state.me) this._toast('登入成功');
    } catch (e) { this.setState({ lgBusy: false, lgMsg: this._authErr(e) }); }
  }
  /* retry：驗證碼作廢／過期後按「重新取得」。註冊時密碼欄在第一次拿碼後就清掉了，
     所以帳密只暫存在記憶體（this._qqReg，不進 state、不進 localStorage），視窗關掉或完成就丟。 */
  async qqStart(purpose, retry) {
    const s = this.state, body = { purpose };
    const msgKey = purpose === 'link' ? 'pwMsg' : 'lgMsg';
    if (purpose === 'register') {
      const keep = retry && this._qqReg;
      const u = keep ? keep.u : String(s.lgUser || '').trim().toLowerCase(), p = keep ? keep.p : String(s.lgPass || '');
      if (!this.CAR_USER_RE.test(u)) { this.setState({ lgMsg: '帳號須為 3～20 個英文小寫、數字或底線' }); return; }
      if (p.length < 8 || p.length > 64) { this.setState({ lgMsg: '密碼須為 8～64 個字元' }); return; }
      body.username = u; body.password = p;
      this._qqReg = { u, p };
    } else this._qqReg = null;
    if (purpose === 'reset') {
      const u = String(s.lgUser || '').trim().toLowerCase();
      if (!this.CAR_USER_RE.test(u)) { this.setState({ lgMsg: '先填要重設的帳號名稱' }); return; }
      body.username = u;
    }
    if (s.lgBusy) return;
    this.setState({ lgBusy: true, [msgKey]: '' });
    try {
      const d = await this.api('/auth/qq/start', { method: 'POST', body, timeout: 20000 });
      const code = String((d && d.code) || '');
      if (!/^\d{6}$/.test(code) || !d.k) throw new Error('伺服器沒有回傳驗證碼');
      this.setState({ lgBusy: false, lgPass: purpose === 'register' ? '' : s.lgPass, lgQQ: { purpose, code, k: String(d.k), exp: Date.now() + (+d.ttl || 120) * 1000, status: 'pending', stage: '', qqn: '', now: Date.now() } });
      this.qqPoll();
    } catch (e) {
      // 重拿失敗（例如帳號名剛被註冊走）時把密碼放回欄位，使用者改個帳號名就能再送
      const back = purpose === 'register' && retry && this._qqReg ? { lgPass: this._qqReg.p } : {};
      this.setState(Object.assign({ lgBusy: false, [msgKey]: this._authErr(e) }, back));
    }
  }
  qqPoll() {
    clearTimeout(this._qqT);
    const tick = async () => {
      const q = this.state.lgQQ; if (!q || !q.k || q.status !== 'pending') return;
      if (Date.now() > q.exp + 3000) { this.setState({ lgQQ: Object.assign({}, q, { status: 'expired', now: Date.now() }) }); return; }
      let d = null;
      try { d = await this.api('/auth/qq/poll?k=' + encodeURIComponent(q.k), { timeout: 10000 }); }   // 輪詢卡住就當這輪沒結果，2 秒後再問
      catch (e) { d = e && e.status === 404 ? { status: 'expired' } : null; }
      const cur = this.state.lgQQ; if (!cur || cur.k !== q.k) return;
      if (d && d.status === 'done') {
        if (q.purpose === 'reset') {
          if (!d.resetToken) { this.setState({ lgQQ: Object.assign({}, cur, { status: 'fail', msg: String(d.text || d.message || '重設失敗') }) }); return; }
          this.setState({ lgQQ: Object.assign({}, cur, { status: 'reset', token: String(d.resetToken), now: Date.now() }), lgNewPass: '' });
          return;
        }
        this._qqReg = null;
        this.setState({ lgQQ: null });
        this._toast(q.purpose === 'register' ? '註冊完成，已登入' : '已綁定 QQ');
        await this.loadMe(1);
        if (this.state.page === 'car') this.carLoad();
        return;
      }
      if (d && (d.status === 'expired' || d.status === 'fail')) {
        const msg = d.status === 'fail' ? String(d.message || d.text || '這組驗證碼已作廢，請重新取得。') : String(d.text || d.message || '');
        this.setState({ lgQQ: Object.assign({}, cur, { status: d.status, reason: String(d.reason || ''), msg, now: Date.now() }) });
        return;
      }
      const patch = { now: Date.now() };
      if (d && d.status === 'pending') {
        // 第一步完成後 Worker 會把期限延到確認碼的期限，倒數跟著走，才不會網頁先喊過期
        if (+d.ttl > 0) patch.exp = Date.now() + (+d.ttl) * 1000;
        patch.stage = d.stage === 'confirm' ? 'confirm' : '';
        patch.qqn = d.stage === 'confirm' && d.qq && d.qq.n ? String(d.qq.n).slice(0, 40) : '';
      }
      this.setState({ lgQQ: Object.assign({}, cur, patch) });
      this._qqT = setTimeout(tick, 2000);
    };
    this._qqT = setTimeout(tick, 2000);
  }
  async lgResetFinish() {
    const s = this.state, q = s.lgQQ, p = String(s.lgNewPass || '');
    if (!q || !q.token) return;
    if (p.length < 8 || p.length > 64) { this.setState({ lgQQ: Object.assign({}, q, { msg: '密碼須為 8～64 個字元' }) }); return; }
    if (s.lgBusy) return;
    this.setState({ lgBusy: true });
    try {
      await this.api('/auth/password/reset', { method: 'POST', body: { resetToken: q.token, password: p }, timeout: 20000 });
      // Worker 重設成功時已經順便發了登入 cookie，直接重新問「我是誰」就好，不用再叫使用者登入一次
      this.setState({ lgBusy: false, lgQQ: null, lgNewPass: '', lgMode: 'login', lgPass: '', lgMsg: '' });
    } catch (e) { this.setState({ lgBusy: false, lgQQ: Object.assign({}, q, { msg: this._authErr(e) }) }); return; }
    await this.loadMe(1);
    if (this.state.me) { this._toast('密碼已重設，已登入；其他裝置已登出', 4000); if (this.state.page === 'car') this.carLoad(); }
    else this.setState({ lgMsg: '密碼已重設，請用新密碼登入（其他裝置已登出）' });
  }
  async pwSet() {
    const s = this.state, me = s.me || {}, p = String(s.pwNew || '');
    const body = { password: p };
    if (!me.username) {
      const u = String(s.pwUser || '').trim().toLowerCase();
      if (!this.CAR_USER_RE.test(u)) { this.setState({ pwMsg: '帳號須為 3～20 個英文小寫、數字或底線' }); return; }
      body.username = u;
    }
    if (me.hasPassword) {
      if (!s.pwCur) { this.setState({ pwMsg: '請輸入目前的密碼' }); return; }
      body.current = String(s.pwCur);
    }
    if (p.length < 8 || p.length > 64) { this.setState({ pwMsg: '新密碼須為 8～64 個字元' }); return; }
    if (s.pwBusy) return;
    this.setState({ pwBusy: true, pwMsg: '' });
    try {
      await this.api('/auth/password/set', { method: 'POST', body, timeout: 20000 });
      this.setState({ pwBusy: false, pwCur: '', pwNew: '', pwUser: '', pwMsg: me.hasPassword ? '密碼已更新，其他裝置已登出（這個瀏覽器維持登入）' : '已設定帳號密碼，之後可以用帳號密碼登入' });
      await this.loadMe(1);
    } catch (e) { this.setState({ pwBusy: false, pwMsg: this._authErr(e) }); }
  }

  /* 私車排班頁、登入卡、帳號頁「登入方式」、QQ 驗證碼視窗的畫面資料 */
  /* 登入卡（車隊頁與帳號頁共用）＋帳號頁；車隊頁本體見 js/car.js */
  lgVals(s) {
    const isCar = s.page === 'car', isAcc = s.page === 'account', isNtc = s.page === 'notices', me = s.me, api = this.GAMES_API;
    const back = isCar ? ('/app.html?page=car' + (s.g ? '&g=' + encodeURIComponent(s.g) : '')) : isNtc ? '/app.html?page=notices' : '/app.html?page=account';
    const segOn = on => on ? { bg: 'var(--card)', fg: 'var(--ink)', sh: 'var(--sh-xs)' } : { bg: 'transparent', fg: 'var(--text-2)', sh: 'none' };
    const pill = on => on ? { bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    const q = s.lgQQ;
    const qLeft = q ? Math.max(0, Math.ceil((q.exp - (q.now || Date.now())) / 1000)) : 0;
    const out = {
      isCar,
      /* 登入卡：車隊頁與帳號頁在未登入時共用 */
      // 通知頁也用同一張登入卡（以前只給 Google 一種，帳號頁有 Discord、Google、帳號密碼三種）
      lgShow: (isCar || isAcc || isNtc) && !(isCar && this._carLinkOn) && (me === null || (isCar && !!me && s.carNeed === 'login')),   // QQ 個人連結模式不用登入卡
      lgTitle: isCar ? '登入以使用私車排班' : isNtc ? '登入以查看站內通知' : '登入以同步你的資料',
      lgDesc: isCar ? '車隊頁只顯示你所在車隊的班表。Discord 車隊用 Discord 登入；QQ 車隊用綁定過 QQ 的帳號密碼登入。'
        : isNtc ? '登入後可以訂閱榜線、卡池與活動提醒，站內通知也會集中在這裡。'   // 通知頁只講通知，不提車隊
        : '登入後玩家 ID、持卡勾選、編組設定會存到雲端跨裝置共用，也能訂閱榜線與卡池提醒、跟車隊一起排班（私車排班）。',
      lgDiscordUrl: api + '/auth/discord?r=' + encodeURIComponent(back),
      lgGoogleUrl: api + '/auth/google?r=' + encodeURIComponent(back),
      lgModeLogin: (s.lgMode || 'login') === 'login', lgModeQQ: s.lgMode === 'qqreg', lgModeReset: s.lgMode === 'reset',
      lgModeTitle: s.lgMode === 'qqreg' ? 'QQ 車隊：用 QQ 註冊' : s.lgMode === 'reset' ? '忘記密碼' : '或用帳號密碼',
      lgPwShow: s.lgMode !== 'reset', lgPwAuto: s.lgMode === 'qqreg' ? 'new-password' : 'current-password',
      lgPwPh: s.lgMode === 'qqreg' ? '設定密碼（8～64 字）' : '密碼',
      lgLinks: ((s.lgMode || 'login') === 'login' ? (isCar ? [['qqreg', 'QQ 車隊？用 QQ 註冊'], ['reset', '忘記密碼']] : [['reset', '忘記密碼']])   // QQ 註冊只在車隊頁提
        : [['login', '← 回到帳號密碼登入'], s.lgMode === 'qqreg' ? ['reset', '忘記密碼'] : ['qqreg', '用 QQ 註冊']])
        .map(([v, n], i) => ({ v, n, fg: i === 0 ? 'var(--accent-deep)' : 'var(--text-3)' })),
      lgUser: s.lgUser || '', lgPass: s.lgPass || '', lgMsg: s.lgMsg || '', lgHasMsg: !!s.lgMsg,
      lgBtn: s.lgBusy ? '處理中…' : '登入', lgQQBtn: s.lgBusy ? '處理中…' : '取得 QQ 驗證碼', lgResetBtn: s.lgBusy ? '處理中…' : '用 QQ 驗證身分',
      lgErr: me === null ? (s.meErr || '') : '',
      // 原始錯誤（Failed to fetch）翻成看得懂的話，原文放括號給回報用
      lgErrText: me === null && s.meErr ? (/failed to fetch|networkerror|load failed/i.test(s.meErr) ? '連不到伺服器，請檢查網路後再試（' + s.meErr + '）' : s.meErr) : '',
      /* QQ 驗證碼視窗（註冊／加綁／重設共用） */
      qqShow: !!q,
      qqTitle: q ? ({ register: '用 QQ 註冊', link: '加綁 QQ', reset: '用 QQ 重設密碼' }[q.purpose] || 'QQ 驗證') : '',
      qqCode: q ? q.code : '', qqCmd: q ? '/网页 ' + q.code : '',
      qqPending: !!(q && q.status === 'pending'), qqExpired: !!(q && (q.status === 'expired' || q.status === 'fail')),
      qqConfirm: !!(q && q.status === 'pending' && q.stage === 'confirm'),
      qqConfirmMsg: q && q.stage === 'confirm' ? ('QQ「' + (q.qqn || 'QQ 使用者') + '」已送出碼，請在 QQ 送出機器人回覆的確認碼（/网页 確認碼）。如果不是你本人送的，請直接關掉這個視窗。') : '',
      qqWait: q && q.stage === 'confirm' ? '等待同一個 QQ 送出確認碼…' : '等待機器人確認中…',
      qqStep2: '送出之後機器人會在群裡回一組 6 位數確認碼，請用同一個 QQ 再傳一次「/网页 確認碼」才會完成。',
      qqRetryBtn: s.lgBusy ? '處理中…' : '重新取得驗證碼',
      qqReset: !!(q && q.status === 'reset'),
      qqLeft: q ? ('剩 ' + qLeft + ' 秒') : '', qqMsg: (q && q.msg) || (q && q.status === 'expired' ? '驗證碼已過期，請重新取得。' : ''),
      qqHow: q && q.purpose === 'link' ? '到你所在的 QQ 群 @機器人，傳送下面這行，就會把那個 QQ 身分綁到目前登入的帳號。'
        : q && q.purpose === 'reset' ? '到你綁定過的那個 QQ 群 @機器人，傳送下面這行；只有這個帳號已綁定的 QQ 能通過。'
        : '到你的車隊 QQ 群 @機器人，傳送下面這行，就會建立帳號並綁定這個 QQ。',
      lgNewPass: s.lgNewPass || '', qqResetBtn: s.lgBusy ? '處理中…' : '設定新密碼',
    };
    if (!isCar && !isAcc) return out;

    /* 帳號頁：登入方式與身分綁定 */
    if (isAcc) {
      const qqs = (me && Array.isArray(me.qq)) ? me.qq : [];
      const dc = me && me.discord;
      const gOn = !!(me && (me.google || me.email));
      const ids = [{ k: 'Google', v: gOn ? String((me && me.email) || '已綁定') : '未綁定', on: gOn },
        { k: 'Discord', v: dc ? String(dc.name || dc.id || '') : '未綁定', on: !!dc }]
        .concat(qqs.map(x => ({ k: 'QQ', v: String((x && x.n) || 'QQ 使用者') + (x && x.g ? ' · 群 ' + String(x.g).slice(0, 8) + '…' : ''), on: true, g: String((x && x.g) || '') })))
        .concat(qqs.length ? [] : [{ k: 'QQ', v: '未綁定', on: false }]);
      Object.assign(out, {
        acLoggedIn: !!me,
        acIds: ids.map((x, i) => ({ i: String(i), k: x.k, v: x.v, g: x.g || '', canUnlink: !!x.g, bg: x.on ? 'color-mix(in oklab,#2f9e57 14%,var(--card))' : 'var(--card-2)', fg: x.on ? 'color-mix(in oklab,#2f9e57 55%,var(--car-fg))' : 'var(--text-3)' })),
        acDiscordUrl2: api + '/auth/discord?r=' + encodeURIComponent('/app.html?page=account'),
        acDiscordBtn2: dc ? '重新綁定 Discord' : '綁定 Discord',
        acUsername: (me && me.username) || '',
        pwTitle: me && me.hasPassword ? '修改密碼' : '設定帳號密碼',
        pwDesc: me && me.hasPassword ? '要帶目前的密碼。忘記的話可以登出後在登入卡按「忘記密碼」，用綁定的 QQ 重設。'
          : '設好之後，QQ 車隊的成員也能直接用帳號密碼登入本站（帳號：3～20 個英文小寫、數字或底線；密碼 8～64 字）。',
        pwNeedUser: !!me && !me.username, pwShowUser: !!(me && me.username), pwNeedCur: !!(me && me.hasPassword),
        pwUser: s.pwUser || '', pwCur: s.pwCur || '', pwNew: s.pwNew || '', pwMsg: s.pwMsg || '',
        pwBtn: s.pwBusy ? '處理中…' : (me && me.hasPassword ? '更新密碼' : '儲存'),
        pwBtnOff: !!s.pwBusy || String(s.pwNew || '').length < 8,   // 不到 8 字不能送
        pwType: s.pwShow ? 'text' : 'password', pwShowOn: !!s.pwShow,
        onPwShow: () => this.setState(st => ({ pwShow: !st.pwShow })),
      });
      return out;
    }

    /* ===== 車隊頁 ===== 本體在 js/car.js 的 carPageVals；程式還沒載入時先給模板「載入中／載入失敗」 */
    return typeof this.carPageVals === 'function' ? this.carPageVals(s, out)
      : Object.assign(out, { carCodeWait: !s.carModErr && !out.lgShow, carCodeErr: s.carModErr || '' });
  }

  /* 雲端設定 → 本機。只補「本機沒有」的鍵，不覆蓋使用者當下的操作,
     否則在 A 裝置改到一半會被 B 裝置的舊值蓋掉。 */
  async pullCloud(strict) {
    try {
      const d = await this.api('/api/prefs', { timeout: 20000 });
      const p = (d && d.prefs) || {}, got = [];
      Object.keys(p).forEach(k => {
        if (this.CLOUD_KEYS.indexOf(k) < 0) return;   // 舊版寫上去的無用鍵不落地
        try { if (localStorage.getItem(k) == null && p[k] != null) { const v = p[k]; localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); got.push(k); } } catch (e) {}
      });
      if (got.length) this._rehydrate(got);
      this._cloudAt = Date.now();
    } catch (e) { if (strict) throw e; }   // 自動同步失敗就算了；使用者自己按「從雲端載入」要知道失敗（以前吞掉錯誤，按鈕永遠顯示成功）
  }

  /* 雲端補上的鍵，能立刻反映到畫面的就反映，其餘重新整理後生效 */
  _rehydrate(keys) {
    const rd = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const patch = {};
    if (keys.includes('sekai-layout')) { const L = rd('sekai-layout'); if (L && typeof L === 'object') patch.layout = L; }
    if (keys.includes('sekai-mst-done')) patch.mstDone = rd('sekai-mst-done') || {};
    if (keys.includes('sekai-mst-own')) patch.mstOwn = rd('sekai-mst-own') || {};
    if (keys.includes(this.PID_KEY) && !this.state.pid) { let id = ''; try { id = localStorage.getItem(this.PID_KEY) || ''; } catch (e) {} if (id) { patch.pid = id; this.loadPlayer(id); } }
    if (Object.keys(patch).length) this.setState(patch);
    this._toast('已從雲端補上 ' + keys.length + ' 項設定');
  }

  /* ---------- 自訂版面 ---------- */
  // 預設順序：今日摘要排在摸魚表推廣卡前面（推廣卡在手機上比當期資訊還搶眼）；使用者自訂過的順序照舊
  HOME_BLOCKS = [['hero', '進行中的活動'], ['hi', 'PRO SEK“AI”'], ['phase', '現在該做什麼'], ['digest', '今日摘要'], ['moyu', '摸魚表'], ['me', '我的排名、遊戲通知、主要卡池'], ['studio', '當期跑榜最佳化小窗'], ['gacha', '近期卡池'], ['bday', '即將生日'], ['newsongs', '最新歌曲'], ['newcards', '最新卡片'], ['units', '依團體看卡池'], ['quick', '快速前往']];
  layoutOf(scope) { const L = (this.state.layout || {})[scope] || {}; return { order: Array.isArray(L.order) ? L.order : [], hidden: Array.isArray(L.hidden) ? L.hidden : [] }; }
  /* 依使用者設定重排：沒排到的照原本順序接在後面（新功能上線時才不會消失）。 */
  layoutApply(ids, scope) {
    const L = this.layoutOf(scope);
    const rank = {}; L.order.forEach((id, i) => { rank[id] = i; });
    const out = ids.slice().sort((a, b) => ((rank[a] == null ? 999 : rank[a]) - (rank[b] == null ? 999 : rank[b])));
    if (scope === 'home' && L.order.length && rank.hi == null) { out.splice(out.indexOf('hi'), 1); out.splice(out.indexOf('hero') + 1, 0, 'hi'); }   // PRO SEK“AI” 卡是後來加的：舊的自訂順序放在活動卡正下方。寫在這裡，畫面與上下移動看到的順序才一致
    return out;
  }
  layoutSave(next) {
    this.setState({ layout: next });
    try { localStorage.setItem('sekai-layout', JSON.stringify(next)); } catch (e) {}
    // 登入就順手同步到雲端；連按好幾下只送最後一次
    clearTimeout(this._layoutPush);
    this._layoutPush = setTimeout(() => {
      if (this.state.me && this.state.me.status === 'approved') { this.pushCloud().catch(() => {}); }
    }, 1500);
  }
  layoutMove(scope, id, dir, allIds) {
    const cur = this.layoutApply(allIds, scope);
    const i = cur.indexOf(id); if (i < 0) return;
    const d = dir === 'up' ? -1 : 1, G = scope === 'nav' && this._navGrp || {}, gr = x => (G[x] || {}).group;
    let j = i + d; while (cur[j] && gr(cur[j]) !== gr(id)) j += d;   // 側欄照分組排：只跟同一組的上／下一個換
    if (j < 0 || j >= cur.length) return;
    cur.splice(i, 1); cur.splice(j, 0, id);
    const next = Object.assign({}, this.state.layout || {}); next[scope] = Object.assign({}, this.layoutOf(scope), { order: cur });
    this.layoutSave(next);
  }
  layoutToggle(scope, id) {
    const L = this.layoutOf(scope);
    if (scope === 'home' && id === 'studio' && this.state.mobile) {
      // 手機上跑榜小窗預設隱藏，這裡切的是「手機也要顯示」旗標，不動桌機的 hidden
      const next = Object.assign({}, this.state.layout || {});
      const cur = ((next.home || {}).mobileShow) || [];
      next.home = Object.assign({}, next.home || {}, L, { hidden: L.hidden.filter(x => x !== id), mobileShow: cur.includes(id) ? cur.filter(x => x !== id) : cur.concat([id]) });
      this.layoutSave(next); return;
    }
    const hidden = L.hidden.indexOf(id) >= 0 ? L.hidden.filter(x => x !== id) : L.hidden.concat([id]);
    const next = Object.assign({}, this.state.layout || {}); next[scope] = Object.assign({}, L, { hidden });
    this.layoutSave(next);
  }

  /* 首頁「我的排名」的八格數字與「快速前往」的項目也走同一套 layout（scope=stats／quick），
     所以跟版面一樣會存本機並跟著帳號同步。快速前往預設六個，其餘頁面預設隱藏：
     第一次改動時先把「預設之外的全部」寫進 hidden，之後才是單純的切換。 */
  QUICK_DEFAULT = ['event', 'rank', 'calendar', 'calc', 'cards', 'songs'];   // 只能是側欄入口（家族入口頁）
  QUICK_SUB = { calc: '一套設定通吃所有計算', rank: 'T100（前 100 名）與分段榜線', gacha: '台服卡池與預測', songs: '難度與團體篩選', calendar: '本月卡池與活動一目瞭然', res: '官方、社群與工具' };
  quickAll() { return (this._navSpecIds || []).filter(id => !['home', 'account', 'notices', 'assistant', 'admin', 'botadm', 'settings'].includes(id)); }
  quickShown() {
    const L = (this.state.layout || {}).quick;
    const all = this.quickAll();
    if (!L) return this.layoutApply(this.QUICK_DEFAULT.filter(id => all.includes(id) || !all.length), 'quick');
    const hid = this.layoutOf('quick').hidden;
    return this.layoutApply(all.filter(id => !hid.includes(id)), 'quick');
  }
  quickToggle(id) {
    const next = Object.assign({}, this.state.layout || {});
    if (!next.quick) next.quick = { order: this.QUICK_DEFAULT.slice(), hidden: this.quickAll().filter(x => !this.QUICK_DEFAULT.includes(x)) };
    const hid = next.quick.hidden || [];
    next.quick = Object.assign({}, next.quick, { hidden: hid.includes(id) ? hid.filter(x => x !== id) : hid.concat([id]) });
    this.layoutSave(next);
  }
  /* 功能引導的四步：文案在 js/overlay.js（觸控裝置、側欄／底部欄、入口數照現況產生），載好前沒有步驟 */
  GUIDE = [];
  guideStep(dir) {
    const g = this.state.guide; if (!g) return;
    if (dir > 0 && this._guideSrvGo(g.step + 1)) return;
    const n = g.step + dir;
    if (n >= this.GUIDE.length) { this.guideClose(); return; }
    this.setState({ guide: { step: Math.max(0, n) } });
  }
  guideClose() {
    try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {}   // 略過、看完都算看過（不再另有勾選框）
    this.setState({ guide: null });
    this._guideSrvGo(-1);
  }
  _guideSrvGo(at) {   // 引導或語言提示裡選了另一個伺服器：記下重新載入後要從第幾步接著（-1＝不再開引導），再切
    const v = this.state.guideSrv;
    if (!v || v === this.SRV) return false;
    try { if (at >= 0) localStorage.setItem('sekai-guide-at', String(at)); } catch (e) {}
    this.setSrv(v); return true;
  }
  setHomeMode(v) {
    v = v === 'new' ? 'new' : 'run';
    try { localStorage.setItem('sekai-home-mode', v); } catch (e) {}
    try { document.documentElement.classList.toggle('nb-home', v === 'new'); } catch (e) {}
    this.setState({ homeMode: v });
  }
  /* 新手模式的「今天可以做的 3 件事」：照現在真的狀態寫 —— 活動進行中／還沒開始／已結算（下期）、開放中的限定池與免費池。
     資料讀不到時不猜：活動那一條改成一般的「把火用掉」並請他到活動總覽看，卡池那一條寫「讀取中」 */
  nbPhase(I) {
    const A = (n, p, patch) => ({ n, p, patchJson: JSON.stringify(patch || {}) });
    const s = this.state, now = I.now, ev = I.ev || {}, D = 86400000, days = ms => Math.max(1, Math.ceil(ms / D));
    const dayF = ms => Math.floor(ms / D), hrs = ms => Math.max(1, Math.ceil(ms / 3600000)), nx = I.nextEv ? new Date(I.nextEv.start_at).getTime() - now : 0;   // 活動天數無條件捨去（「4 天多」），跟主卡的「4 天 5:04」一致
    const F = (x, ...a) => x.replace(/\{(\d)\}/g, (_, i) => a[+i]);   // 整句一個字串常值（js/i18n.js 照整句翻）
    const evName = this.tl(ev.name || '');
    let e1;
    if (ev.id && I.startMs && now < I.startMs) e1 = { t: I.startMs - now < D ? F('活動「{0}」不到 {1} 小時後開始', evName, hrs(I.startMs - now)) : F('活動「{0}」{1} 天多後開始', evName, dayF(I.startMs - now)), s: '開始前讓火回滿，組一隊有加成角色或屬性的卡，開跑就能多拿活動 P。' };
    else if (ev.id && I.endMs && now < I.endMs) e1 = I.endMs - now < D
      ? { t: F('活動「{0}」剩不到 {1} 小時', evName, hrs(I.endMs - now)), s: '最後一天：把火用在活動上，把活動 P 補到想拿的點數獎勵門檻。' }
      : { t: F('活動「{0}」進行中，剩 {1} 天多', evName, dayF(I.endMs - now)), s: '打任何歌都能累積活動 P；火每 30 分鐘回 1 個、最多 10 個，先用在活動上。' };
    else if (ev.id && I.endMs && I.nextEv) e1 = { t: nx < D ? F('活動已結算，下期「{0}」不到 {1} 小時後開始', this.tl(I.nextEv.name || ''), hrs(nx)) : F('活動已結算，下期「{0}」{1} 天多後開始', this.tl(I.nextEv.name || ''), dayF(nx)), s: '記得到禮物箱領獎；空檔的火拿去練角色等級，或去豆森採集。' };
    else if (ev.id && I.endMs) e1 = { t: '活動已結算', s: '記得到禮物箱領獎；下期時間公布後會顯示在這裡。空檔的火拿去練角色等級。' };
    else e1 = { t: '把火（LIVE BONUS）用掉', s: s.liveLoad ? '火每 30 分鐘回 1 個，最多 10 個，滿了就浪費。活動資料讀取中…' : '火每 30 分鐘回 1 個，最多 10 個，滿了就浪費。活動資料暫時讀不到，可到活動總覽看現在有沒有活動。' };
    // 卡池：開放中（結束日整天都算）、不是有償／禮物／常駐；限定類（FES、限定、生日、WL、復刻）與免費池分開講
    const G = (s.gachas || []).map(g => ({ g, a: this.pd(g.s), b: this.pd(g.e) })).filter(x => x.a && x.b);
    const open = G.filter(x => x.a.getTime() <= now && x.b.getTime() + D > now && x.b.getFullYear() < 2090);
    const LIM = ['FES池', '普通限定池', '生日池', 'World Link池', '復刻限定池'], lim = open.filter(x => LIM.includes(x.g.t)).sort((x, y) => LIM.indexOf(x.g.t) - LIM.indexOf(y.g.t) || x.b - y.b);
    const free = open.find(x => x.g.t === '免費池'), left = x => days(x.b.getTime() + D - now);
    let e3, gAct = A('卡池列表', 'gacha');
    if (!G.length) e3 = { t: '看看現在的卡池', s: '卡池資料讀取中…喜歡的角色出限定卡再抽，不然先存水晶。' };
    else if (free) e3 = { t: F('免費招募「{0}」開放中', this.gn(free.g.n)), s: lim.length ? F('不花水晶，期間內每天記得抽（還剩 {0} 天）；另外有 {1} 個限定類卡池開放中。', left(free), lim.length) : F('不花水晶，期間內每天記得抽（還剩 {0} 天）。', left(free)) };
    else if (lim.length) { const x = lim[0];
      e3 = { t: F('現在有 {0} 個限定類卡池', lim.length), s: F('最值得先看「{0}」，還剩 {1} 天。喜歡的角色再抽，不然先存水晶；卡池列表最上面有「該抽哪個」。', this.gn(x.g.n), left(x)) }; }
    else { const nx = G.filter(x => x.a.getTime() > now && LIM.includes(x.g.t)).sort((x, y) => x.a - y.a)[0];
      e3 = { t: '現在沒有限定卡池', s: nx ? F('先存水晶：下一個是「{0}」，{1} 天後開始。', this.gn(nx.g.n), days(nx.a.getTime() - now)) : '先存水晶，等喜歡的角色或 Fes。' }; }
    return { k: 'new', label: '新手', tone: '#2fbf8f', title: '今天可以做的 3 件事', tip: '看不懂術語？先讀「新手入門」：遊戲在玩什麼、怎麼變強、水晶該存還是抽。',
      list: [e1, { t: '打一次挑戰 LIVE', s: '每天 1 次（凌晨 4:00 重置），蓋章拿免費水晶，也是升角色等級的主要方法。' }, e3],
      acts: [A('新手入門', 'tut', { tcat: 'newbie', tq: '' }), A('活動總覽', 'event'), gAct, A('常見問題', 'tut', { tcat: 'faq', tq: '' })] };
  }

  /* 首頁通知膠囊：更新紀錄裡「比上次看過的日期新」的那幾則 */
  newLog() {
    // 第一次來的人沒有「看過到哪」的記錄，把 110 則全算成未讀沒有意義：沒記錄就只算最近 14 天的
    let seen = this.state.seenLog || '';
    if (!seen) { const d = new Date(Date.now() - 14 * 864e5), z = n => String(n).padStart(2, '0'); seen = d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()); }
    return this.SYSLOG.filter(u => u.d > seen);
  }
  markLogSeen() {
    const mark = () => {
      const d = (this.SYSLOG[0] || {}).d || '';
      if (!d) return;   // 更新紀錄還沒載到：不要把「看過到哪」記成空字串（下次會被當成第一次來）
      try { localStorage.setItem('sekai-seen-log', d); } catch (e) {}
      this.setState({ seenLog: d });
    };
    if (this._syslog) mark(); else this.loadSyslog().then(mark);
  }

  bindPid() {   // 首頁、自訂面板的綁定鈕與 Enter 都走這裡
    const id = String(this.state.pidInput || '').trim();
    if (!/^\d+$/.test(id)) { this.setState({ pErr: '玩家 ID 應為純數字' }); return; }
    // 位數範圍跟 Worker 驗證帳號同一條（worker/src/review.js：15 到 20 位）
    if (id.length < 15) { this.setState({ pErr: 'ID 位數不足' }); return; }
    if (id.length > 20) { this.setState({ pErr: 'ID 位數過多' }); return; }
    this.setState({ pid: id, pErr: '', pidInput: '', pdata: null, pNote: '查詢中…' });
    try { localStorage.setItem(this.PID_KEY, id); } catch (er) {}
    this._pidBind = id;
    this.loadPlayer(id, true);
  }

  /* 本機 → 雲端。只送站上自己的鍵，不要把整個 localStorage 倒上去。 */
  /* 同步的鍵直接沿用備份清單（BK_KEYS），主題三個是裝置偏好不上雲；播放清單還不能逐個合併，整包同步會互相蓋掉，先只進備份。
     以前這裡列的是 sekai-owned／sekai-b30 這種站上根本沒寫過的鍵，等於什麼都沒同步到。 */
  CLOUD_KEYS = this.BK_KEYS.map(k => k[0]).filter(k => ['sekai-amp-pls', 'sekai-theme', 'sekai-tone', 'sekai-visual', 'sekai-skin', 'sekai-unit', 'sekai-srv', 'sekai-lang'].indexOf(k) < 0);
  async pushCloud() {
    const obj = {};
    this.CLOUD_KEYS.forEach(k => {
      // 只有物件／陣列才 parse；玩家 id 是 19 位數字字串，parse 成數字會失精
      try { const v = localStorage.getItem(k); if (v == null) return; obj[k] = /^[\[{]/.test(v) ? JSON.parse(v) : v; } catch (e) {}
    });
    // 遊戲 uid 是最常用的一個，單獨帶上（它不一定存在上面那些鍵裡）
    if (this.state.pid) obj['sekai-pid'] = this.state.pid;
    await this.api('/api/prefs', { method: 'POST', body: obj, timeout: 20000 });
    return Object.keys(obj).length;
  }

  async loadWatchKinds() {
    if (this.state.watchKinds || this._wkLoading) return;
    this._wkLoading = true;
    try { const d = await this.api('/api/watch-kinds', { timeout: 15000 }); this.setState({ watchKinds: (d && d.kinds) || {}, caps: (d && d.capabilities) || {} }); }
    catch (e) {}
    /* 以前失敗時把 watchKinds 設成 {}、_wkLoading 也不放掉：規格一次沒抓到，到重新整理前都不會再抓，
       訂閱表單永遠是空的。現在失敗就維持 null，下次進帳號頁或按建立時再抓。 */
    finally { this._wkLoading = false; }
  }

  /* ---------- 提問所／討論串 ---------- */
  /* 給使用者看的失敗原因：後端的 message；代碼（cooldown…）與瀏覽器的英文錯誤不顯示 */
  qaWhy(e, d) { return (e && e.data && e.data.message) || (e && e.name === 'TimeoutError' && e.message) || d; }
  /* more＝載入更多：以最後一則的 updated_at 當 before 往前翻（後端一次 30 則），依 id 去重接在後面 */
  async loadQa(more) {
    const seq = this._qaSeq = (this._qaSeq || 0) + 1;   // 連點分類時，慢回來的舊分類不能蓋掉新分類的列表
    const old = more === true ? (this.state.qaList || []) : [], last = old[old.length - 1];
    this.setState({ qaLoad: true, qaMsg: '', qaErrMore: false });
    try {
      const d = await this.api('/api/qa?kind=' + encodeURIComponent(this.state.qaKind || 'question') + (last ? '&before=' + encodeURIComponent(last.updated_at) : ''), { timeout: 15000 });
      if (seq !== this._qaSeq) return;
      const got = (d && Array.isArray(d.threads)) ? d.threads : [], have = new Set(old.map(x => x.id));
      this.setState({ qaList: old.concat(got.filter(x => !have.has(x.id))), qaMore: got.length >= 30, qaCanPost: !!(d && d.can_post), qaLoad: false, qaErr: false });
    } catch (e) { if (seq === this._qaSeq) this.setState({ qaLoad: false, qaErr: true, qaErrMore: !!last, qaMsg: '載入失敗，請稍後再試' }); }   // qaErr：列表要顯示錯誤＋重試，不能說「還沒有提問」
  }
  async openQa(id) {
    const cur = this.state.qaOpen, D = this._qaDrafts = this._qaDrafts || {};   // 回覆草稿依主題分開存，不會帶到別的主題
    if (cur && cur !== id) D[cur] = this.state.qaReply;
    if (!id) { this.setState({ qaOpen: null, qaThread: null, qaPosts: [], qaReplyTo: null, qaThErr: '' }); return; }
    if (cur === id && this.state.qaThread) this.setState({ qaMsg: '', qaThErr: '' });   // 同一串重讀：先留著舊內容，不閃空白
    else this.setState(Object.assign({ qaOpen: id, qaThread: null, qaPosts: [], qaMsg: '', qaThErr: '' }, cur === id ? {} : { qaReply: D[id] || '', qaReplyTo: null }));
    try {
      const d = await this.api('/api/qa/' + encodeURIComponent(id), { timeout: 15000 });
      if (this.state.qaOpen !== id) return;   // 已經返回列表或改開別串：舊回應不能把另一串的內容塞進來
      if (!d || !d.thread) throw new Error('empty');
      this.setState({ qaThread: d.thread, qaPosts: (d && Array.isArray(d.posts)) ? d.posts : [], qaCanPost: !!(d && d.can_post) });
    } catch (e) {
      if (this.state.qaOpen !== id) return;
      const gone = !!(e && e.status === 404);
      this.setState(gone || !this.state.qaThread ? { qaThread: null, qaPosts: [], qaThErr: gone ? 'gone' : 'fail' } : { qaMsg: '讀取失敗' });
    }
  }
  async qaSend(path, body) {
    if (this.state.qaBusy) return null;
    this.setState({ qaBusy: true, qaMsg: '' });
    try { const d = await this.api(path, { method: 'POST', body: body || {}, timeout: 20000 }); this.setState({ qaBusy: false }); return d; }   // 加逾時：連線卡住時 qaBusy 以前要鎖到 240 秒
    catch (e) { this.setState({ qaBusy: false, qaMsg: this.qaWhy(e, '送出失敗') }); return null; }
  }
  async loadNotices() {
    if (this.state.me === null) return;   // 沒登入就不打（只會 401，畫面上已經是登入提示）
    try {
      const d = await this.api('/api/events?limit=50', { timeout: 15000 });
      this.setState({ wEvents: (d && Array.isArray(d.events)) ? d.events : [], unread: (d && +d.unread) || 0 });
    } catch (e) {}
  }
  async readNotice(id) {
    try {
      const d = await this.api('/api/events/read', { method: 'POST', body: id ? { id } : {}, timeout: 15000 });
      this.setState(st => ({
        unread: (d && d.unread) || 0,
        wEvents: (st.wEvents || []).map(e => (!id || e.id === id) ? Object.assign({}, e, { read_at: 1 }) : e),
      }));
    } catch (e) {}
  }

  /* 回傳 true／false：呼叫端（js/oshi.js 的提醒開關與同步）要分得出有沒有載到，以前一律回 undefined，
     只能靠 state.watches 有沒有換新陣列去猜。失敗不往外丟（其他呼叫端都沒有接） */
  async loadWatches() {
    if (this.state.me === null) return false;
    try {
      const [w, e] = await Promise.all([this.api('/api/watches', { timeout: 15000 }), this.api('/api/events?limit=30', { timeout: 15000 })]);
      this.setState({ watches: (w && Array.isArray(w.watches)) ? w.watches : [], wEvents: (e && Array.isArray(e.events)) ? e.events : [] });
      return true;
    } catch (er) { this.setState({ wBusy: (er && er.message) || '載入失敗' }); return false; }
  }

  /* 建立訂閱。欄位規格來自後端,這裡只負責把使用者填的值收成 params。
     後端會再驗一次,前端擋掉必填只是為了少一次來回。 */
  async createWatch() {
    const f = this.state.wForm || {};
    const K = this.state.watchKinds || {};
    const kind = K[f.kind];
    // 規格沒載到（剛才抓失敗）時以前按「建立」完全沒反應：說明原因並順手再抓一次
    if (!kind) { if (!Object.keys(K).length) { this.setState({ wBusy: this._wkLoading ? '載入中…' : '載入失敗' }); if (!this._wkLoading) this.loadWatchKinds(); } return; }   // 規格還在路上就說載入中，不要說失敗
    if (this._wMaking) return;   // 連按兩下「建立」會建出兩條一樣的訂閱
    const mode = (kind.modes || {})[f.mode];
    const fields = [].concat(kind.common_fields || [], (mode && mode.fields) || []);
    const params = {};
    if (kind.mode_key && f.mode) params[kind.mode_key] = f.mode;
    for (const fd of fields) {
      let v = (f.vals || {})[fd.key];
      if (v == null || v === '') v = fd.default;
      if (v == null || v === '') {
        if (fd.required) { this.setState({ wBusy: '「' + fd.label + '」是必填' }); return; }
        continue;
      }
      params[fd.key] = fd.type === 'number' ? Number(v) : v;
    }
    this._wMaking = true;
    this.setState({ wBusy: '建立中…' });
    try {
      await this.api('/api/watches', { method: 'POST', timeout: 20000, body: {
        kind: f.kind, name: f.name || ((kind.label || '') + ' · ' + ((mode && mode.label) || '')),
        params, cooldown_s: kind.default_cooldown_s || 3600 } });
      this.setState({ wBusy: '已建立', wForm: null });
      this.loadWatches();
    } catch (e) { this.setState({ wBusy: '建立失敗：' + ((e && e.message) || '') }); }
    finally { this._wMaking = false; }
  }
  async toggleWatch(id, on) {
    try { await this.api('/api/watches?id=' + encodeURIComponent(id), { method: 'PATCH', body: { enabled: on }, timeout: 15000 }); this.loadWatches(); }
    catch (e) { this.setState({ wBusy: (e && e.message) || '操作失敗' }); }
  }
  async deleteWatch(id) {
    try { await this.api('/api/watches?id=' + encodeURIComponent(id), { method: 'DELETE', timeout: 15000 }); this.loadWatches(); }
    catch (e) { this.setState({ wBusy: (e && e.message) || '操作失敗' }); }
  }

  /* 儀表板。各分頁分開載,切到哪頁才打哪支 API —— 一次全撈的話光是
     使用者清單與稽核紀錄就會拖慢首屏,而多數時候只會看總覽。 */
  DASH_EP = { overview: '/admin/dash/overview', users: '/admin/dash/users',
              watches: '/admin/dash/watches', ai: '/admin/dash/ai', health: '/admin/dash/health', tele: '/admin/tele?days=30' };
  async loadDash(tab) {
    if (!this.state.me || !this.state.me.is_admin) return;   // 同 loadAdmin：確認是管理員才打 /admin/dash/*
    const t = tab || this.state.dashTab || 'overview';
    const ep = this.DASH_EP[t]; if (!ep) return;
    const seq = this._dashSeq = (this._dashSeq || 0) + 1;   // 快速切分頁：前一頁慢回來時不能把「載入中」關掉、也不能把它的錯誤顯示在新分頁
    this.setState({ dashBusy: true, dashErr: '' });
    try {
      const jobs = [this.api(ep + (t === 'users' ? '?limit=100' : t === 'ai' ? '?limit=50' : t === 'tele' && this.state.teleVer ? '&ver=' + encodeURIComponent(this.state.teleVer) : ''), { timeout: 20000 })];   // 讀取都加 20 秒逾時（同 loadAdmin）
      if (t === 'overview') jobs.push(this.api('/admin/dash/series?days=14', { timeout: 20000 }).catch(() => null));
      if (t === 'tele') jobs.push(this.api('/tele/weekly?days=7', { timeout: 20000 }).catch(e => ({ error: (e && e.message) || '載入失敗' })), this.loadAdmTele());   // 錯誤週報（worker/src/teleweekly.js）
      if (t === 'health') jobs.push(0, this.loadAdmHealth());   // 系統健康的整理在 js/admhealth.js
      const [main, series] = await Promise.all(jobs);
      this.setState(st => Object.assign({
        dashData: Object.assign({}, st.dashData, { [t]: main }, series ? { [t === 'tele' ? 'errw' : 'series']: series } : {}),
      }, seq === this._dashSeq ? { dashBusy: false } : {}));
    } catch (e) {
      if (seq === this._dashSeq) this.setState({ dashBusy: false, dashErr: (e && e.message) || '載入失敗' });
    }
  }

  /* 系統狀態頁（page=status）：Worker 每小時查過的資料管線狀態與逐局追蹤器（/ops/status），
     加上瀏覽器現在親自打一次各個即時來源的結果。資料檔更新日從 data/stamps.js 的 SC_DATA_AT 來，不用再抓。 */
  async loadStatus(force) {
    if (this._statusBusy) return;
    this._statusBusy = true;
    this.setState({ stBusy: true, stErr: '' });
    const probe = async (name, url) => {
      const t0 = performance.now();
      try {
        const r = await this.fetchT(url, { headers: { Accept: 'application/json' } }, 10000);
        return { name, ok: r.ok, ms: Math.round(performance.now() - t0), note: r.ok ? '' : 'HTTP ' + r.status };
      } catch (e) { return { name, ok: false, ms: Math.round(performance.now() - t0), note: (e && e.name === 'TimeoutError') ? '逾時（10 秒）' : ((e && e.message) || '失敗') }; }
    };
    // 網站速度（Web Vitals 近 28 天的中位數與 p75，worker/src/telemetry.js 的 GET /t/vitals）：跟其他探測一起抓，抓不到就不顯示那一段
    this.fetchT(this.GAMES_API + '/t/vitals', { headers: { Accept: 'application/json' } }, 10000).then(r => r.ok ? r.json() : null).catch(() => null).then(v => this.setState({ stWv: v }));
    const [ops, ...probes] = await Promise.all([
      this.fetchT(this.GAMES_API + '/ops/status' + (force ? '?r=' + Date.now() : ''), { headers: { Accept: 'application/json' } }, 10000)
        // 以前不看 r.ok 也不看形狀：回 null 時畫面永遠停在「檢查中…」，5xx 帶 JSON 時被當成正常資料
        .then(async r => { let j = null; try { j = await r.json(); } catch (e) {} if (!j || typeof j !== 'object') throw new Error('HTTP ' + r.status); if (!r.ok && !j.error) j.error = 'HTTP ' + r.status; return j; })
        .catch(e => ({ error: (e && e.message) || '無法連線' })),
      probe('網站靜態檔（Vercel）', new URL('data/stamps.js?p=' + Date.now(), document.baseURI).href),
      probe('排名 API（HiSekai，經本站 Worker 代理）', this.GAMES_API + '/proxy/hisekai/event/list'),
      probe('Haruki 台服備援排名', this.GAMES_API + '/haruki/event/live/border'),
      probe('Haruki 日服追蹤器', this.GAMES_API + '/haruki/jp/event/live/border'),
      probe('行事曆訂閱源', this.GAMES_API + '/cal/sekai.ics'),
    ]);
    /* Worker 向 GitHub 查不到時（沒設 GITHUB_TOKEN 時 Cloudflare 共用出口 IP 常被限流），瀏覽器自己直接向 GitHub 查一次：
       同一套判定規則（下面 pipeSummarize），只是沒有「通知站方」那一段。 */
    if (ops && (!ops.pipeline || !(ops.pipeline.items || []).length)) {
      try {
        const r = await this.fetchT('https://api.github.com/repos/01460421/Project-sekai-center/actions/runs?per_page=100', { headers: { Accept: 'application/vnd.github+json' } }, 12000);
        if (r.ok) { const j = await r.json(); ops.pipeline = { checkedAt: Date.now(), items: this.pipeSummarize((j && Array.isArray(j.workflow_runs)) ? j.workflow_runs : []), error: (ops.pipeline && ops.pipeline.error) || '', via: 'browser' }; }
      } catch (e) {}
    }
    this._statusBusy = false;
    this.setState({ stBusy: false, stOps: ops, stProbes: probes, stAt: Date.now(), stErr: ops && ops.error ? '系統狀態服務無法連線：' + ops.error : '' });
  }
  /* 跟 worker/src/pipeline.js 的 summarize() 同一套規則（改一邊要改另一邊）：排程工作多久沒成功算異常 */
  PIPE_SCHEDULED = { 'billing-refresh.yml': ['儲值商品與每日資料更新', '每日', 36], 'ep-songs-refresh.yml': ['EP 曲庫與圖鑑索引更新', '每日', 36], 'bot-deploy.yml': ['機器人部署', '每日', 36], 'border-snapshot.yml': ['榜線快照', '每 30 分鐘', 3], 'canary.yml': ['正式站探針', '每小時', 3] };
  pipeSummarize(runs) {
    const LABELS = { 'ci.yml': 'CI 測試', 'og-refresh.yml': '分享預覽圖', 'worker-deploy.yml': 'Worker 部署', 'worker-push-setup.yml': 'Worker 推播設定', 'd1-migrate.yml': 'D1 遷移', 'live-games.yml': '逐局紀錄（手動）' };
    const BAD = { failure: 1, timed_out: 1, startup_failure: 1 }, now = Date.now(), by = {};
    runs.forEach(r => {
      const file = String(r.path || '').split('/').pop(); if (!file) return;
      const w = by[file] || (by[file] = { name: r.name || file, latest: null, lastDone: null, lastOk: null });
      const t = Date.parse(r.updated_at || r.created_at || 0) || 0, it = { id: r.id, status: r.status, conclusion: r.conclusion || null, t, url: r.html_url, title: r.display_title };
      if (!w.latest || t > w.latest.t) w.latest = it;
      if (r.status === 'completed' && (!w.lastDone || t > w.lastDone.t)) w.lastDone = it;
      if (r.status === 'completed' && r.conclusion === 'success' && (!w.lastOk || t > w.lastOk.t)) w.lastOk = it;
    });
    const files = Object.keys(this.PIPE_SCHEDULED).concat(Object.keys(by).filter(f => !this.PIPE_SCHEDULED[f]));
    const rank = { fail: 0, stale: 1, ok: 2 };
    return files.map(file => {
      const w = by[file] || { name: file }, spec = this.PIPE_SCHEDULED[file];
      let state = 'ok';
      if (w.lastDone && BAD[w.lastDone.conclusion]) state = 'fail';
      if (spec && (!w.lastOk || (now - w.lastOk.t) / 3600e3 > spec[2])) state = state === 'fail' ? 'fail' : 'stale';
      return { file, label: spec ? spec[0] : (LABELS[file] || w.name), scheduled: !!spec, every: spec ? spec[1] : '', maxAgeH: spec ? spec[2] : null, state,
        running: !!(w.latest && w.latest.status !== 'completed'), lastOkAt: w.lastOk ? w.lastOk.t : null, lastConclusion: w.lastDone ? w.lastDone.conclusion : null,
        lastUrl: (w.lastDone || w.latest || {}).url || null, lastRunId: w.lastDone ? w.lastDone.id : null, lastTitle: (w.lastDone || w.latest || {}).title || '' };
    }).sort((a, b) => (b.scheduled - a.scheduled) || (rank[a.state] - rank[b.state]) || a.label.localeCompare(b.label));
  }
  /* 3D 試衣間：程式 js/cos3d.js（three.js 在 vendor/three/，真的要畫才載）＋服裝表＋3D 對照表，進頁才抓 */
  loadCos3d() {
    if (this._c3P) { if (this.c3Pending) this.c3Pending(); return this._c3P; }
    this._c3P = Promise.all([import(scData('costumes.js')), import(scData('costume3d.js')), this.c3Vals ? null : import('./js/cos3d.js?v=735b786b89')]).then(([m, c, js]) => {
      if (js) Object.assign(this, js.c3Members.call(this));
      this._c3Opt = null;
      this.setState({ c3: { rows: m.COSTUMES || [], colors: m.COS_COLORS || [], map: c.C3 || {}, bt: c.C3_BT || {}, def: c.C3_DEF || {} } }, () => { this.c3Pending(); this.c3Apply(); });
    }).catch(e => { this._c3P = null; console.warn('[cos3d]', e); this.setState({ c3Msg: '資料載不到，重新整理再試一次', c3Err: true }); });
    return this._c3P;
  }
  /* Android App 下載頁：依裝置顯示不同提示（App 本身是 android/ 的 TWA 外殼，APK 在 download/sekai-center.apk）。
     發新版 APK 時改這裡的版本、大小與 SHA-256（sha256sum download/sekai-center.apk），見 android/README.md */
  /* 首頁的「裝成 Android App」提示：Android 手機、不是在 App（或加到主畫面）裡開的、沒關掉過 */
  _apkPromo() {
    if (this._os() !== 'android') return false;
    try { if (localStorage.getItem('sekai-apk-off')) return false; } catch (e) {}
    try {
      if (/^android-app:/.test(document.referrer || '') || /[?&]src=twa/.test(location.search || '')) localStorage.setItem('sekai-in-twa', '1');   // 從 App 開過一次就記住（之後換頁網址沒有 src 了）
      if (localStorage.getItem('sekai-in-twa') || matchMedia('(display-mode: standalone)').matches) return false;
    } catch (e) {}
    return true;
  }
  ANDROID_APK = { ver: '1.2.0', kb: 582, sha: '39c5538c2db425c6c153cb271328f858af13d7e74aba0c18924f137c75d286c5' };
  androidVals() {
    let ua = '', standalone = false, twa = false;
    try { ua = navigator.userAgent || ''; } catch (e) {}
    try { standalone = !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches); } catch (e) {}
    try { twa = /^android-app:\/\/com\.projectsekaicenter\.app/.test(document.referrer || '') || /[?&]src=twa/.test(location.search || ''); } catch (e) {}
    const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
    const a = this.ANDROID_APK;
    return { andInApp: android && (twa || standalone), andIOS: !android && ios, andNotIOS: android || !ios, andDesk: !android && !ios,
      andVerLine: 'v' + a.ver + ' · ' + a.kb + ' KB', andSha: a.sha };
  }

  /* 練歌房（js/karaoke.js）：模組自己管畫面（選歌、MV、歌詞、翻譯），這裡只負責掛上去、收掉，
     以及跟主播放器互斥（一邊開始播，另一邊就暫停）與網址同步（?krSong=歌曲 id）。 */
  _krMount(el) {
    if (!el || this._krEl === el) return;
    if (this._kr) { this._kr.dispose(); this._kr = null; }
    this._krEl = el;
    import('./js/karaoke.js?v=c3fef71197').then(m => {
      if (this._krEl !== el || !el.isConnected) return;
      const names = {}; Object.keys(this.CHARA_ID).forEach(n => { const id = this.CHARA_ID[n]; if (!names[id] && n !== '初音') names[id] = this._introTr(n); });
      this._kr = m.mountKaraoke(el, {
        asset: this.ASSET, scData, names, api: this.GAMES_API, tr: x => this._introTr(x), startId: this.state.krSong || 0,
        onSong: id => this.setState({ krSong: id }),
        tele: msg => this.teleErr(msg, 'kr'),
        onPlay: () => { if (this._audio && this.state.playAbn) { try { this._audio.pause(); } catch (e) {} this.setState({ playAbn: '' }); } },
      });
    }).catch(e => {
      console.warn('[karaoke]', e);
      if (this._krEl !== el) return;
      /* 以前只寫一行「重新整理再試一次」；_krEl 還留著，同一個元素不會再掛第二次。改成放一顆重試鈕，按了才清掉 _krEl 重掛
         （不自動清：ref 每次重畫都會叫 _krMount，會變成一直重抓） */
      el.textContent = '';
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = '練歌房載入失敗，點此重試';
      b.style.cssText = 'width:100%;padding:12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2);color:var(--accent-deep);font-size:13px;font-weight:700;cursor:pointer';
      b.onclick = () => { this._krEl = null; el.textContent = ''; this._krMount(el); };
      el.appendChild(b);
    });
  }
  /* Mac App 下載頁（App 本身是 mac/ 的 AppKit＋WKWebView 外殼，DMG 在 download/SEKAI-Center-mac.dmg）。
     發新版時改這裡的版本、大小與 SHA-256（sha256sum download/SEKAI-Center-mac.dmg），見 mac/README.md */
  MAC_APP = { ver: '1.0.1', kb: 234, sha: '32a8a7318eb2c27c03cda8880f39621d1d7b1cf592ffd8524ad98e72146147d7' };
  _inMacApp() {
    try { if (/SEKAICenterMac\//.test(navigator.userAgent || '') || document.documentElement.classList.contains('in-mac-app')) return true; } catch (e) {}
    return false;
  }
  _isMacDesk() {   // 真的 Mac（iPad 的 Safari 也自稱 Macintosh，但有觸控點）
    try { return /Macintosh/.test(navigator.userAgent || '') && !(navigator.maxTouchPoints > 1); } catch (e) { return false; }
  }
  /* 首頁的「下載 Mac App」提示：Mac 的瀏覽器、不是在 App 裡開的、沒關掉過 */
  _macPromo() {
    if (!this._isMacDesk() || this._inMacApp()) return false;
    try { if (localStorage.getItem('sekai-mac-off') || localStorage.getItem('sekai-in-mac')) return false; } catch (e) {}
    return true;
  }
  macVals() {
    const m = this.MAC_APP, inApp = this._inMacApp(), mac = this._isMacDesk();
    return { macInApp: inApp, macNotMac: !mac && !inApp, macIsMac: mac || inApp,
      macVerLine: 'v' + m.ver + (m.kb ? ' · ' + (m.kb >= 1024 ? (m.kb / 1024).toFixed(1) + ' MB' : m.kb + ' KB') : ''), macSha: m.sha || '—' };
  }

  statusVals(s) {
    const ops = s.stOps || {}, pipe = ops.pipeline || {}, tr = ops.tracker || null, now = Date.now();
    const ago = ms => { if (!ms) return '—'; const m = Math.max(0, Math.round((now - ms) / 60000)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : m < 48 * 60 ? Math.round(m / 60) + ' 小時前' : Math.round(m / 1440) + ' 天前'; };
    const col = { ok: 'var(--ok)', stale: 'var(--warn)', fail: 'var(--bad)' }, txt = { ok: '正常', stale: '太久沒成功', fail: '失敗' };
    const raw = pipe.items || [];
    const ICON = { ok: '✓', stale: '!', fail: '✕' };   // 狀態不只靠顏色：點旁加圖示
    const row = it => ({ label: it.label, every: it.every || '依需要', state: txt[it.state] || it.state, ic: ICON[it.state] || '', color: col[it.state] || 'var(--text-3)', ago: it.lastOkAt ? ago(it.lastOkAt) : '', never: !it.lastOkAt, running: it.running ? '執行中' : '', url: it.lastUrl || 'https://github.com/01460421/Project-sekai-center/actions' });
    const sched = raw.filter(it => it.scheduled).map(row), other = raw.filter(it => !it.scheduled).map(row);
    const trOk = !!(tr && !tr.error && tr.lastOk && now - tr.lastOk < 30 * 60000);
    const trRows = !tr ? [] : tr.error ? [{ k: '追蹤器', v: '無法取得：' + tr.error }] : [
      { k: '目前追蹤的活動', v: tr.event ? ('第 ' + tr.event.id + ' 期　' + (tr.event.name || '')) : '—' },
      { k: '上次成功抓到排名', v: ago(tr.lastOk) + (tr.src && tr.src !== 'hisekai' ? '（' + tr.src + ' 備援）' : '') },
      { k: '最近一次榜線快照', v: ago(tr.lastSnap) + '　本期共 ' + (tr.snaps || 0) + ' 筆' },
      { k: '本期已記錄', v: this.n(tr.games || 0) + ' 局 · ' + this.n(tr.users || 0) + ' 位玩家' + (tr.gaps ? ' · ' + tr.gaps + ' 段中斷' : '') },
      { k: '連續失敗', v: String(tr.fails || 0) + (tr.snapError && tr.snapError.msg ? '　快照錯誤：' + tr.snapError.msg : '') },
    ];
    const AT = (typeof self !== 'undefined' && self.SC_DATA_AT) || {};
    const files = Object.keys(AT).sort((a, b) => (AT[a] < AT[b] ? -1 : AT[a] > AT[b] ? 1 : a.localeCompare(b))).map(f => {
      const d = Date.parse(AT[f] + 'T00:00:00+08:00'), days = Math.max(0, Math.floor((now - d) / 86400000));
      return { f, at: AT[f].replace(/-/g, '/'), days: days === 0 ? '今天' : days + ' 天前', color: days > 30 ? 'var(--text-3)' : 'var(--ink)' };
    });
    const probes = (s.stProbes || []).map(p => ({ name: p.name, text: p.ok ? '正常' : '異常', ic: p.ok ? '✓' : '✕', color: p.ok ? 'var(--ok)' : 'var(--bad)', ms: p.ms + ' ms', note: p.note || '' }));
    const schedBad = sched.filter(x => x.state !== '正常').length, liveBad = probes.filter(p => p.text !== '正常').length + (tr && !trOk ? 1 : 0) + (ops.error ? 1 : 0);
    const bad = schedBad + liveBad;
    // 只有背景排程出狀況時，使用者看到的排名、榜線其實正常：用警告色並說清楚影響範圍，不要一片紅字嚇人
    const impact = !s.stOps || !bad ? '' : liveBad ? '即時排名或榜線來源有狀況，排名頁可能暫時讀不到或比較慢。' : '排名與榜線的即時來源正常，只影響背景排程（每日資料更新、歷史快照）；站方會收到通知處理。';
    return {
      stBusy: !!s.stBusy, stErr: s.stErr || '', stHas: !!s.stOps, stHold: (!s.stOps && !s.stErr) ? 'st-hold' : '', stAt: s.stAt ? ('瀏覽器探測於 ' + ago(s.stAt)) : '',
      stCheckedAt: pipe.checkedAt ? (ago(pipe.checkedAt) + (pipe.via === 'browser' ? '，由瀏覽器直接向 GitHub 查' : '')) : '尚未檢查',
      stPipeErr: pipe.error ? ('伺服器上次向 GitHub 查詢失敗：' + pipe.error + (pipe.via === 'browser' ? '（下面是瀏覽器自己查的；站方要收到通知得在 Worker 設 GITHUB_TOKEN）' : '')) : '',
      stSched: sched, stOther: other, stOtherN: other.length, stProbes: probes, stTracker: trRows, stTrackerColor: trOk ? 'var(--ok)' : 'var(--bad)', stTrackerText: trOk ? '正常' : '異常',
      stFiles: files, stFilesN: files.length, stSummary: s.stOps ? (bad ? ('有 ' + bad + ' 項異常') : '全部正常') : '檢查中…', stSummaryColor: liveBad ? 'var(--bad)' : bad ? 'var(--warn)' : 'var(--ok)', stImpact: impact,
      stCanPipe: !!(s.me && s.me.is_admin),
      ...this.wvVals(s.stWv && s.stWv.metrics, 'stWv'),
    };
  }
  /* Web Vitals 彙總（{ LCP: { n, p50, p75, good, m, d }, … }）→ 表格列。系統狀態頁（公開）與後台「流量與錯誤」共用。
     門檻照 Google：p75 在「良好」以內綠、「需要改善」黃、更差紅；樣本不到 20 筆只列數字不上色 */
  WV = { LCP: ['最大內容繪製', '主要內容（首頁主視覺、列表）畫出來要多久', 2500, 4000, 'ms'], INP: ['互動反應', '點按之後畫面多快有反應', 200, 500, 'ms'], CLS: ['版面位移', '載入時畫面跳動的程度（越小越穩）', 0.1, 0.25, ''] };
  wvVals(M, pre) {
    const f = (k, v) => v == null ? '—' : this.WV[k][4] === 'ms' ? (v >= 1000 ? (v / 1000).toFixed(2) + ' 秒' : Math.round(v) + ' 毫秒') : (+v).toFixed(3);
    const rows = !M ? [] : Object.keys(this.WV).filter(k => M[k]).map(k => {
      const x = M[k], W = this.WV[k], few = !(x.n >= 20), c = x.p75 == null || few ? 'var(--text-3)' : x.p75 <= W[2] ? 'var(--ok)' : x.p75 <= W[3] ? 'var(--warn)' : 'var(--bad)';
      const dv = (y, nm) => y && y.n ? nm + ' p75 ' + f(k, y.p75) + '（' + this.n(y.n) + ' 次）' : '';
      return { k, name: W[0], what: W[1], p50: f(k, x.p50), p75: f(k, x.p75), color: c, n: this.n(x.n || 0) + ' 次' + (few ? '（樣本太少）' : ''),
        good: x.good == null ? '' : '良好 ' + x.good + '%', dev: [dv(x.m, '手機'), dv(x.d, '桌機')].filter(Boolean).join(' · '), goal: '良好：p75 ≤ ' + f(k, W[2]) };
    });
    const any = rows.some(r => r.p50 !== '—');
    return { [pre + 'Rows']: any ? rows : [], [pre + 'None']: !!M && !any };
  }
  /* 後台「流量與錯誤」分頁（含錯誤週報）的整理在 js/admtele.js，切到這個分頁才載（做法同 recap.js） */
  loadAdmTele() {
    return this._atMod || (this._atMod = import('./js/admtele.js?v=ee68907487').then(m => { Object.assign(this, m.admTeleMembers()); })
      .catch(e => { this._atMod = null; this.teleErr('module admtele.js：' + ((e && e.message) || ''), 'dat'); }));
  }

  /* 「我的帳號」的 Email 通知設定在 js/mailset.js（進頁才載，同 admhealth.js）；載好就抓 /api/mail */
  /* 設定跨裝置自動同步、公開個人頁、年度回顧（js/social.js）：登入後或進「我的帳號」時才載 */
  loadSocial() {
    return this._socMod || (this._socMod = import('./js/social.min.js?v=7deb4aa458').then(m => { Object.assign(this, m.socialMembers()); this.setState({ socV: Date.now() }); return this; })
      .catch(e => { this._socMod = null; throw e; }));
  }
  loadMailSet(force) {
    if (!force && !this.state.me) return;
    (this._msMod || (this._msMod = import('./js/mailset.js?v=a2045f34a6').then(m => { Object.assign(this, m.mailSetMembers()); })
      .catch(e => { this._msMod = null; this.teleErr('module mailset.js：' + ((e && e.message) || ''), 'dat'); }))).then(() => this.loadMailData && this.loadMailData());
  }
  /* 後台「系統健康」分頁的整理在 js/admhealth.js（同 admtele.js） */
  loadAdmHealth() {
    return this._ahMod || (this._ahMod = import('./js/admhealth.js?v=82a78a7f7d').then(m => { Object.assign(this, m.admHealthMembers()); })
      .catch(e => { this._ahMod = null; this.teleErr('module admhealth.js：' + ((e && e.message) || ''), 'dat'); }));
  }

  /* ===== 活動回顧（page=recap）與預測準確度（page=accuracy）：程式在 js/recap.js，進頁才載（做法同 car.js／maker.js） =====
     載入後 Object.assign 到實例上，這裡的 loadRecap／loadAccuracy 只是「先把模組載進來再呼叫真的那個」的殼；
     模板在模組還沒載好時拿到的是 recapLoad／accLoad 的載入中狀態。 */
  loadRecapMod() {
    if (this._rcMod === true) return Promise.resolve(true);
    if (this._rcMod) return this._rcMod;
    this._rcMod = import('./js/recap.js?v=5403ab59cb').then(m => { Object.assign(this, m.recapMembers.call(this)); this._rcMod = true; this.setState({ rcMod: true }); return true; })
      .catch(e => { this._rcMod = null; this.teleErr('module recap.js：' + ((e && e.message) || ''), 'dat'); this._accFailAt = Date.now(); this.setState({ rcMod: false, recapLoad: false, recapErr: '程式載入失敗，請重新整理後再試', accData: { missing: true, failed: true } }); return false; });   // failed：是程式沒載到、不是沒有回測檔，loadAccData 過 60 秒可以自己再抓
    return this._rcMod;
  }
  loadRecap(...a) { return this.loadRecapMod().then(ok => ok && this.loadRecap(...a)); }
  /* 功能介紹（page=whatsnew）與更新紀錄（page=updates）：畫面整理在 js/whatsnew.js，進頁才載（做法同 recap.js） */
  loadWn() {
    this.loadSyslog(); this.loadChangelog();
    return this._wnMod || (this._wnMod = import('./js/whatsnew.js?v=db6ad54e30').then(m => { Object.assign(this, m.wnMembers.call(this)); this.setState({ wnMod: 1 }); })
      .catch(e => { this._wnMod = null; this.teleErr('module whatsnew.js：' + ((e && e.message) || ''), 'dat'); }));
  }
  loadAccuracy(...a) { return this.loadRecapMod().then(ok => ok && this.loadAccuracy(...a)); }
  /* 點數（beta）。beta 沒開時後端會回 enabled:false,前端據此整塊不顯示 ——
     不要用「有沒有拿到資料」判斷,那樣連線失敗會被誤當成功能關閉。 */
  /* 斷線／逾時（沒有 status）時留著上一次的資料：以前一律設成 null，離線時按購買／取消，整個點數區塊連同剛寫的錯誤訊息一起消失。
     只有伺服器明確回錯（例如 401 登出了）才清掉。加 20 秒逾時，不然要等到 240 秒的保底 */
  async loadCredits() {
    try { this.setState({ credits: await this.api('/api/credits', { timeout: 20000 }) }); }
    catch (e) { if (e && e.status) this.setState({ credits: null }); }
  }
  /* 我的 AI 用量:額度、今日／30 天／累計的次數、token 與估算費用。管理員回 unlimited。 */
  async loadUsage() {
    try { this.setState({ usage: await this.api('/api/usage', { timeout: 20000 }) }); }
    catch (e) { if (e && e.status) this.setState({ usage: null }); }   // 同 loadCredits：斷線時留著舊資料
  }
  /* 開一次操作。額度以操作計:一次提問／一次截圖辨識算一次,中間幾輪都算同一次。
     用完會直接丟錯(訊息由後端給,含重置時間),呼叫端把它顯示出來就好。 */
  async aiOpStart(kind) {
    const r = await this.api('/api/ai/op', { method: 'POST', body: { kind } });
    if (r && r.quota) this.setState({ aiQuota: r.quota });
    return r.op;
  }
  async loadAdmin() {
    if (!this.state.me || !this.state.me.is_admin) return;   // 還不知道是不是管理員（/api/me 未回）或不是管理員，就不打 /admin/*（只會 403）；loadMe 回來後會再叫一次
    try {
      // 這些都是讀取：各加 20 秒逾時，連線卡住時不必等到 240 秒的保底才看到錯誤
      const [st, co, au] = await Promise.all([
        this.api('/admin/stats', { timeout: 20000 }),
        this.api('/admin/credits/orders', { timeout: 20000 }).catch(() => null),
        this.api('/admin/usage', { timeout: 20000 }).catch(() => null),
        this.api('/admin/secrets', { timeout: 20000 }).catch(() => null),
        this.api('/admin/lyrics-log?limit=40', { timeout: 20000 }).catch(() => null),
        this.api('/admin/asr-job', { timeout: 20000 }).catch(() => null),
        this.api('/admin/yt-inst', { timeout: 20000 }).catch(() => null),
        this.api('/admin/survey', { timeout: 20000 }).catch(() => null),
        import('./js/survey.js?v=a70c058db0').then(m => m.QUESTIONS).catch(() => []),
      ]).then(r => { this._svQ = r[8] || []; this.setState({ admSecrets: (r[3] && r[3].secrets) || null, admLyrLog: r[4] || null, admAsrJob: r[5] || null, admYtInst: r[6] || null, admSurvey: (r[7] && typeof r[7].n === 'number') ? r[7] : null }); return r; });   // 問卷統計格式不對（例如回 {}）就當沒有，免得 renderVals 讀 v.dev.m 整站崩潰
      this.setState({ crPend: (co && co.orders) || [], admUsage: au || null });
      this.setState({ admStats: (st && st.stats) || st || null });
    } catch (e) { this.setState({ admStats: { error: e.message } }); }
  }
  /* ---------- 逐局紀錄查詢（名字或 ID） ----------
     排名頁點玩家才打得開逐局面板；被移出排名、或已經掉出前百的玩家就點不到。
     這裡直接問追蹤器：/games?ev=&uidx=-1 只回該期的玩家名單（games 是空的，很輕），
     找到人再用 uid 抓他這期的每一場。追蹤器只記當時在前 100 名的場次，從第 176 期開始記（templates/rank.html 的說明同步寫這個數字）；
     範圍外的期數（176 以前、還沒開始、整期沒記到）直接講原因，不要只說找不到這個人。 */
  async gsxSearch(qIn, evIn) {
    const q = String(qIn != null ? qIn : (this.state.gsxQ || '')).trim();
    const ev = +(String(evIn != null ? evIn : (this.state.gsxEv || '')).trim() || ((this.state.live || {}).id) || 0);
    // 下面三種直接擋下的情況也要換號：不然前一次還在路上的查詢晚回來，會把這裡寫的提示蓋掉
    if (!q) { this._gsxTk = (this._gsxTk || 0) + 1; this.setState({ gsxErr: '請輸入玩家名字或 ID' }); return; }
    if (!ev) { this._gsxTk = (this._gsxTk || 0) + 1; this.setState({ gsxErr: '請輸入期數' }); return; }
    const cur = +((this.state.live || {}).id) || 0;
    if (ev < 176 || ev > cur && cur) { this._gsxTk = (this._gsxTk || 0) + 1; this.setState({ gsxErr: ev < 176 ? '追蹤器從第 176 期才開始記錄，第 ' + ev + ' 期沒有逐局紀錄' : '第 ' + ev + ' 期還沒開始（目前是第 ' + cur + ' 期）', gsxUsers: null }); return; }
    this.setState({ gsxBusy: 'search', gsxErr: '', gsxUsers: null, gsxPick: null, gsxRows: null });
    /* 加逾時與「只認最後一次」：以前連線卡住就一直停在「查詢中…」；連按兩次查詢（或查到一半點了舊名單裡的人）時，
       先送出的那次晚回來會把後面的結果蓋掉 */
    const tk = this._gsxTk = (this._gsxTk || 0) + 1;
    try {
      const r = await this.fetchT(this.GAMES_API + '/games?ev=' + ev + '&uidx=-1', {}, 15000);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = (await r.json()) || {}, all = Array.isArray(d.users) ? d.users.filter(Array.isArray) : [];
      const lq = q.toLowerCase(), digits = /^\d+$/.test(q);
      const users = all.map(u => ({ uid: String(u[1] || ''), name: String(u[2] || '') }))
        .filter(u => digits ? u.uid.includes(q) : u.name.toLowerCase().includes(lq)).slice(0, 30);
      const list = await this.loadEvList();
      if (tk !== this._gsxTk) return;
      const e = (list || []).find(x => +x.id === ev);
      this.setState({ gsxBusy: '', gsxUsers: users, gsxStart: e ? new Date(e.start_at).getTime() : 0,
        gsxEvName: e ? e.name + '（第 ' + ev + ' 期）' : '第 ' + ev + ' 期', gsxEvUsed: ev,
        gsxErr: users.length ? '' : all.length ? '追蹤器第 ' + ev + ' 期的紀錄裡找不到「' + q + '」（只記得到曾進前 100 名的玩家）' : '追蹤器第 ' + ev + ' 期沒有任何紀錄（測試活動或當期沒記到）' });
    } catch (e) {
      if (tk === this._gsxTk) this.setState({ gsxBusy: '', gsxErr: '查詢失敗，請稍後再試（' + this._netMsg(e) + '）' });
    }
  }
  async gsxOpen(uid) {
    const ev = this.state.gsxEvUsed, u = (this.state.gsxUsers || []).find(x => x.uid === uid);
    if (!ev || !u) return;
    this.setState({ gsxBusy: 'games', gsxErr: '', gsxPick: u, gsxRows: null });
    const tk = this._gsxTk = (this._gsxTk || 0) + 1;   // 連點兩位玩家：只留最後點的那位（以前先點的晚回來，會變成甲的名字配乙的場次）
    try {
      const r = await this.fetchT(this.GAMES_API + '/games?ev=' + ev + '&uid=' + encodeURIComponent(uid), {}, 15000);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = (await r.json()) || {};
      if (tk !== this._gsxTk) return;
      this.setState({ gsxBusy: '', gsxRows: this._gRows(d.games), gsxGaps: Array.isArray(d.gaps) ? d.gaps : [] });
    } catch (e) {
      if (tk === this._gsxTk) this.setState({ gsxBusy: '', gsxErr: '逐局紀錄載入失敗（' + this._netMsg(e) + '）' });
    }
  }
  /* 逾時的原始訊息是英文（The operation was aborted／signal timed out），換成看得懂的 */
  _netMsg(e) { return e && /Abort|Timeout/.test(e.name || '') ? '連線逾時' : ((e && e.message) || '原因不明'); }
  /* /games 的 games（[uidx, t, 加分, 名次]）→ 列；格式不對的列丟掉，免得後面拿 undefined 去算 */
  _gRows(a) { return (Array.isArray(a) ? a : []).filter(g => Array.isArray(g) && g[2] > 0).map(g => ({ t: +g[1] || 0, delta: +g[2], rank: g[3] })); }
  /* t 是距開活的秒數；開活時間拿不到時只能給相對時間 */
  gsxTime(t) {
    const st = this.state.gsxStart;
    if (!st) return '開活後 ' + (t / 3600).toFixed(2) + ' 小時';
    return new Date(st + t * 1000 + 8 * 3600e3).toISOString().slice(0, 19).replace('T', ' ');
  }
  gsxCsv() {
    const rows = this.state.gsxRows || [], u = this.state.gsxPick || {};
    if (!rows.length) return;
    const q = v => { const x = String(v == null ? '' : v); return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    let sum = 0;
    const out = [['場次', '時間（台灣）', '開活後（分）', '加分', '累計（追蹤到的場次）', '當時名次'].join(',')];
    rows.forEach((g, i) => { sum += g.delta; out.push([i + 1, this.gsxTime(g.t), (g.t / 60).toFixed(1), g.delta, sum, g.rank].map(q).join(',')); });
    out.push('');
    out.push(q('玩家：' + u.name + '（' + u.uid + '）　' + (this.state.gsxEvName || '')));
    out.push(q('追蹤器只記錄當時在前 100 名的場次；累計是追蹤到的場次加總，不等於官方分數。'));
    (this.state.gsxGaps || []).filter(g => g[0] >= 0).forEach(g => out.push(q('追蹤中斷：' + this.gsxTime(g[0]) + '～' + this.gsxTime(g[1]))));
    const blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // 檔名只用數字 ID：有些瀏覽器遇到非 ASCII 檔名會退回成「download」
    a.download = 'games-' + (this.state.gsxEvUsed || '') + '-' + u.uid + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 5000);
  }
  /* 理論技能倍率表詳情的隊伍技能值（js/isv.js）：第一次點開詳情才載模組與 skills.json */
  _isvKick() {
    if (!this._isvMod) this._isvMod = import('./js/isv.js?v=bde5bebec7').then(m => { Object.assign(this, m.isvMembers.call(this)); this.isvLoad(); this.setState(s => ({ isvV: (s.isvV || 0) + 1 })); return true; })
      .catch(() => { this.setState({ isvErr: 1 }); return false; });   // 失敗不清 _isvMod：畫面每次重算都會呼叫這裡，清掉會一直重抓；重試鈕才清
    return this._isvMod;
  }
  /* 排名詳情的隊伍理論 pt／效率／效益（js/rkdetail.js）：第一次點開詳情才載模組，載完算這位玩家的隊伍 */
  _rkdKick(uid) {
    if (!this._rkdMod) this._rkdMod = import('./js/rkdetail.js?v=22bbd852d0').then(m => { Object.assign(this, m.rkdMembers.call(this)); this.setState(s => ({ rkdV: (s.rkdV || 0) + 1 })); return true; })
      .catch(() => { this._rkdMod = null; return false; });
    this._rkdMod.then(ok => { if (ok && uid && this.rkdLoad) this.rkdLoad(uid); });
  }
  async loadGames(uid) {
    if (!uid) return;
    /* 同一人：一分鐘內（或還在抓）不重抓；超過一分鐘再點就在背景重抓——以前同一人整個工作階段只抓一次，
       活動進行中看到的永遠是第一次點開時的場次。背景重抓不清畫面，失敗就留著上一份。 */
    const same = this.state.gamesUid === uid && this._gamesFor === uid;
    if (same && (this.state.gamesLoad || Date.now() - (this._gamesAt || 0) < 60000)) return;
    const tk = this._gamesTk = (this._gamesTk || 0) + 1;   // 連點兩位玩家：先點的晚回來不能蓋掉後點的（以前會變成乙的面板畫甲的場次）
    this._gamesFor = uid; this._gamesAt = Date.now();
    if (!same) this.setState({ gamesUid: uid, gamesLoad: true, gamesErr: '', gamesRows: null, gamesPick: -1 });
    try {
      const r = await this.fetchT(this.GAMES_API + '/games?uid=' + encodeURIComponent(uid), {}, 15000);   // 加逾時：連線卡住時以前一直停在「載入逐局紀錄…」
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = (await r.json()) || {};
      if (tk !== this._gamesTk) return;
      // 這位玩家不在追蹤範圍(第 51 名之後)時 games 會是空陣列,不是錯誤
      this.setState({
        gamesRows: this._gRows(d.games),   // 分數只會增加；負的是換期瞬間拿上一期分數當基準算出來的（Worker 已不再記，這裡防舊資料）
        gamesEv: d.event || null, gamesGaps: Array.isArray(d.gaps) ? d.gaps : [], gamesLoad: false,
      });
    } catch (e) {
      if (tk !== this._gamesTk || same) return;
      this._gamesFor = '';
      this.setState({ gamesUid: '', gamesLoad: false, gamesErr: '逐局紀錄載入失敗' });   // 清掉 gamesUid：不然再點同一位玩家會被開頭的「同一人不重抓」擋掉，失敗訊息永遠留著
    }
  }

  /* 逐場切換:沒選過就從最後一場(最新)開始;到頭到尾就停住不繞回去,
     免得使用者以為還有下一場。切完把該點捲到視野中央。 */
  gamesStep(dir) {
    const n = this._gamesShown || 0;
    if (!n) return;
    const cur = this.state.gamesPick;
    let next = cur < 0 ? (dir > 0 ? 0 : n - 1) : cur + dir;
    next = Math.max(0, Math.min(n - 1, next));
    this.setState({ gamesPick: next });
    setTimeout(() => {
      const el = document.querySelector('[data-gdot="' + next + '"]');
      if (el) el.scrollIntoView({ behavior: this._smooth(), inline: 'center', block: 'nearest' });
    }, 50);
  }

  /* ---------- World Link 個榜 ----------
     WL 每個章節有自己的角色、期程與獨立榜線/排名。
     /event/live/top100 → world_link_top_100_rankings
     /event/live/border → world_link_border_rankings
     兩者都是 4 章,欄位與主榜相同(含 1h/3h/24h 統計),所以
     ranksOf/bordersOf 直接套用即可。 */

  /* WL 配隊規則(取自教學大全「World Link 怎麼配隊伍」,台啤開瓶器編輯團隊整理)
     這裡只做「規則檢查與建議」,不動組卡最佳化引擎 —— WL 加成公式
     我沒有可靠來源,硬算會給出錯的隊伍。 */
  WL_RULES = [
    ['原創角色章節', ['當期章節角色 4 位（同團）＋ 團分卡 1 張', '五張需湊滿五色屬性']],
    ['虛擬歌手章節', ['V 家 5 位', '當期初音／MEIKO 擇一＋其餘四位當期', '五張需湊滿五色屬性']],
    ['終章 · 原創角色', ['比照原創角色章節', '隊長位放你要衝的角色']],
    ['終章 · 虛擬歌手', ['只吃四位當期', '第五位可選高倍率卡', '仍需五色屬性']]
  ];
  ATTR_ZH = { cool: '帥氣', happy: '快樂', mysterious: '神秘', cute: '可愛', pure: '純真' };

  /* ---------- 製作與致謝 ----------
     這站上的內容有相當比例不是我做的:教學問答由社群無償撰寫,好幾份資料表
     出自其他作者之手。名字、順序與出處都照提供者給的原樣列,不自行增刪或重排。 */
  CREDIT_EDITORS = ['Omega', 'La.', '狼', '春希', '邊緣兔', '萌忻', '雞米花', '有紀', '馬晞口', '夢', '星星', 'EF', '猜猜貓', 'Darling'];
  CREDIT_WORKS = [
    { who: '瑞憶春希', items: [
      { n: '卡池列表', d: '各期卡池與 PU 角色整理', u: 'https://docs.google.com/spreadsheets/d/1hSnDoo3MN_MexTf3hddOpq9Tyoa8qUSgffPojlFT9IM/edit?usp=sharing' },
      { n: '豆森娃月列表', d: 'MySekai 月卡玩偶的台日服排程對照', u: '' },
    ]},
    { who: '社長 bot（t-wy）', items: [
      { n: 'game-public-data', d: '台服獨佔曲的分數係數與歌長、全曲 BPM 段落（社長 bot 的公開資料庫，每日同步）', u: 'https://github.com/t-wy/game-public-data' },
      { n: '社長 bot', d: '多平台世界計畫查詢機器人', u: 'https://twy.name/contribution/' },
    ]},
    { who: 'good果汁', items: [
      { n: '控分表', d: '独りんぼエンヴィー（蝦）單人 0 體控分', u: 'https://docs.google.com/spreadsheets/d/1MPU418le2nOZP0JN_HLeRrCLtpJtKkqu/edit?usp=drive_link' },
      { n: 'WL 交換所規劃表', d: 'World Link 交換所的資源規劃', u: 'https://docs.google.com/spreadsheets/d/1V00MxDxbL0QyMD-5hha92Q2w9ZfTHzPMW-aeKI493Bk/edit?usp=drive_link' },
      { n: '台服全榜線紀錄', d: '歷期榜線、活動一覽與各期排行，可自行篩選與客製化', u: 'https://docs.google.com/spreadsheets/d/1GrB74wgDgJyRe_lNKpwWHjXrnCYOZP9M8L9uuQHJafA/edit?usp=sharing' },
      { n: '台服 WL 榜線紀錄', d: 'World Link 各章榜線，附角色配色與排行篩選', u: 'https://docs.google.com/spreadsheets/d/15P85CdYfmFh58iJxgOkS4ZvyrJ7SGPf6IIRA2AEh-ts/edit?usp=sharing' },
    ]},
  ];
  CREDIT_ADVISORS = ['初音飯', '花咲', '狼', 'astra', '萌忻', '春希'];
  /* 檢查目前收集率清單能否為某章角色湊出「四同團＋五色」 */
  wlCheck(charId) {
    const cards = this.state.rateCards || [];
    if (!cards.length) return null;
    const own = this.ownSet();
    const uOf = {}; (this.state.rateChars || []).forEach(c => { uOf[c[0]] = c[2]; });
    const unit = uOf[charId];
    if (unit == null) return null;
    // c = [id, 角色, 稀有度, 屬性, 取得, 支援團, 卡池, 卡名, 素材]
    const mine = cards.filter(c => own.has(c[0]) && (c[2] === 4 || c[2] === 9));
    const sameUnit = mine.filter(c => uOf[c[1]] === unit || c[5] === unit);
    const attrs = {};
    sameUnit.forEach(c => { (attrs[c[3]] = attrs[c[3]] || []).push(c); });
    const have = Object.keys(attrs).length;
    const A = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
    return {
      total: mine.length, unitCards: sameUnit.length,
      attrHave: have,
      missing: A.filter(a => !attrs[A.indexOf(a)] && !attrs[String(A.indexOf(a))]).map(a => this.ATTR_ZH[a]),
      byAttr: A.map((a, i) => ({ n: this.ATTR_ZH[a], c: (attrs[i] || []).length }))
    };
  }
  /* 建議編組:從持有卡挑「四位同團＋五色」的實際 5 張(規則檢查,非倍率最佳化)。
     每角色×每屬性留一張最好的,小型窮舉:同團原生角色數最優先(規則要 4 位),
     其次異色數(WL 加成 3/4/5 色→75/100/125),最後看卡的檔次。結果快取,持有清單變更才重算。 */
  wlSuggest(charId) {
    const cards = this.state.rateCards || [];
    if (!cards.length) return null;
    const key = charId + ':' + this.state.rOwnV;
    if (this._wlSug && this._wlSug.key === key) return this._wlSug.val;
    const own = this.ownSet();
    const uOf = {}; (this.state.rateChars || []).forEach(c => { uOf[c[0]] = c[2]; });
    const unit = uOf[charId];
    let val = null;
    if (unit != null) {
      // c = [id, 角色, 稀有度, 屬性, 取得, 支援團, 卡池, 卡名, 素材];屬性/團體都是數字索引
      const mine = cards.filter(c => own.has(c[0]) && (c[2] === 4 || c[2] === 9));
      const sameUnit = mine.filter(c => uOf[c[1]] === unit || c[5] === unit);
      const score = c => (c[1] === charId ? 40 : 0) + ((c[4] === 3 || c[4] === 4) ? 5 : 0) + (c[2] === 4 ? 3 : 0);
      const byChar = {};
      sameUnit.forEach(c => {
        const m = byChar[c[1]] = byChar[c[1]] || {};
        if (!m[c[3]] || score(c) > score(m[c[3]])) m[c[3]] = c;
      });
      // 每角色保留幾個屬性變體:窮舉規模是 C(角色數,5)×cap^5,依角色數收斂到百萬次以內。
      // 但 score 不看顏色,直接截斷會丟掉「全場唯一能補那個色的卡」→ 明明湊得出五色卻說湊不滿。
      // 所以稀缺色(只有 1~2 個角色能提供)一律補回。
      const chars = Object.keys(byChar);
      const provCnt = {};
      chars.forEach(cid => Object.keys(byChar[cid]).forEach(a => { provCnt[a] = (provCnt[a] || 0) + 1; }));
      const nCh = chars.length;
      const cap = nCh <= 10 ? 5 : nCh <= 12 ? 4 : nCh <= 14 ? 3 : nCh <= 18 ? 2 : 1;
      const charList = chars.map(cid => {
        const all = Object.values(byChar[cid]).sort((a, b) => score(b) - score(a));
        const vars = all.slice(0, cap);
        all.forEach(c => { if (vars.indexOf(c) < 0 && provCnt[c[3]] <= 2) vars.push(c); });
        return { cid: +cid, native: uOf[+cid] === unit, vars };
      });
      const WLB = { 3: 75, 4: 100, 5: 125 };
      const k = Math.min(5, charList.length);
      let best = null, bestV = -1;
      const picked = [];
      const rec = (i, left) => {
        if (!left) {
          let mask = 0, sc = 0, nat = 0;
          for (const p of picked) { mask |= 1 << p.card[3]; sc += score(p.card); if (p.native) nat++; }
          const colors = [1, 2, 4, 8, 16].filter(b => mask & b).length;
          const v = nat * 100000 + (WLB[colors] || 0) * 100 + colors * 10 + sc;
          if (v > bestV) { bestV = v; best = { team: picked.map(p => p.card), colors, natives: nat }; }
          return;
        }
        if (i >= charList.length || charList.length - i < left) return;
        for (const c of charList[i].vars) { picked.push({ card: c, native: charList[i].native }); rec(i + 1, left - 1); picked.pop(); }
        rec(i + 1, left);
      };
      if (k >= 1) rec(0, k);
      val = best ? { team: best.team, colors: best.colors, natives: best.natives } : null;
    }
    this._wlSug = { key, val };
    return val;
  }

  chNameOf(id) {
    if (!this._chName) { this._chName = {}; Object.keys(this.CHARA_ID).forEach(n => { const i = this.CHARA_ID[n]; if (!this._chName[i]) this._chName[i] = n; }); }   // 同一個 id 有別名（21＝未來／初音）時用第一個：以前後面的蓋掉前面，WL 章節只有初音顯示姓、其他人都顯示名
    return this._chName[id] || ('#' + id);
  }
  wlChapters() {
    const top = (this.state.live && this.state.live.world_link_top_100_rankings) || [];
    const brd = (this.state.borders && this.state.borders.world_link_border_rankings) || [];
    const byCh = {};
    top.forEach(c => { byCh[c.chapter] = Object.assign({}, c, { _top: c }); });
    brd.forEach(c => { byCh[c.chapter] = Object.assign({}, byCh[c.chapter] || c, { _brd: c }); });
    const now = Date.now();
    return Object.keys(byCh).map(k => byCh[k]).sort((a, b) => a.chapter - b.chapter).map(c => {
      const st = new Date(c.start_at).getTime(), en = new Date(c.aggregate_at || c.closed_at).getTime();
      return {
        chapter: c.chapter, character: c.character, name: this.chNameOf(c.character),
        color: this.CHARA_COLOR[c.character] || 'var(--accent)',
        start: st, end: en,
        live: now >= st && now <= en, done: now > en, soon: now < st,
        ranks: this.ranksOf(c._top || {}),
        borders: this.bordersOf(c._brd || {})   // 章節物件 2026-09 改名為 player_border_rankings，bordersOf 兩種都認
      };
    });
  }
  isWL() { return this.wlChapters().length > 0; }
  /* 首頁小工具用：優先選「正在進行」的章節，沒有的話退回最近一章（而不是第一章）——
     首頁講的是「現在」，冷開機或章節交接空窗時看最新一章比看第一章更有意義。 */
  myWlPick() {
    const chs = this.wlChapters();
    if (!chs.length) return null;
    return chs.find(c => c.live) || chs[chs.length - 1];
  }

  ranksOf(d) {
    if (!d) return [];
    const a = d.player_top_100_rankings || d.top_100_player_rankings || d.player_rankings || d.rankings || d.ranking || [];
    return Array.isArray(a) ? a.map(x => this.normRank(x)).filter(x => x.rank) : [];
  }
  bordersOf(d, keepWait) {
    if (!d) return [];
    // 現時榜線用 player_border_rankings；歷代活動的 /event/{id}/border 用 borderRankings
    const a = d.player_border_rankings || d.borderRankings || d.player_borders || d.border_rankings || d.borders || [];
    // 「等待官方公布」的空段（settleFill）只有分段榜線表要列出來，算速度、預測的地方不能把它當 0 分
    return Array.isArray(a) ? a.map(x => this.normRank(x)).filter(x => x.rank && (keepWait || !x.wait)) : [];
  }
  eventOf(d) { return (d && (d.event || d.event_data)) || d || {}; }

  /* 綁定的 Player ID：兩服各存一格（台服 sekai-app-pid、日服 sekai-app-pid-jp），切伺服器不會互相蓋掉 */
  get PID_KEY() { return this.SRV === 'jp' ? 'sekai-app-pid-jp' : 'sekai-app-pid'; }
  get GOAL_KEY() { return this.SRV === 'jp' ? 'sekai-app-goal-jp' : 'sekai-app-goal'; }
  get CUR_KEY() { return this.SRV === 'jp' ? 'sekai-app-cur-jp' : 'sekai-app-cur'; }
  /* 追蹤器的分數軌跡（columns：t0＋dt[]、s0＋ds[]、r0＋dr[]）→ 時間、分數、名次三條陣列，與每一場（分數往上跳一次＝一場） */
  trDecode(tr) {
    const T = [], S = [], R = [], n = +(tr && tr.n) || 0;
    if (n > 0) {
      let t = +tr.t0 || 0, sc = +tr.s0 || 0, rk = +tr.r0 || 0;
      T.push(t); S.push(sc); R.push(rk);
      for (let i = 0; i < n - 1; i++) { t += +(tr.dt || [])[i] || 0; sc += +(tr.ds || [])[i] || 0; rk += +(tr.dr || [])[i] || 0; T.push(t); S.push(sc); R.push(rk); }
    }
    const games = []; for (let i = 1; i < S.length; i++) if (S[i] > S[i - 1]) games.push([T[i], S[i] - S[i - 1]]);
    return { T, S, R, games };
  }
  /* 日服的玩家檔案（首頁綁定預覽、玩家查詢、編組詳情）：日服沒有 HiSekai 那種「填 ID 就查得到」的公開檔案 API，
     改用 Haruki 工具箱的遊戲資料——這台裝置在 Haruki 專區匯入過同一個 ID 就用那份，否則讀工具箱的公開 API
     （玩家要在工具箱上傳過、並把 Suite 設成「允許公開 API」）。整理成跟台服檔案一樣的欄位。 */
  JP_DECK_M = ['member1', 'member2', 'member3', 'member4', 'member5'];
  jpProfFrom(S) {
    const g = (S && S.userGamedata) || {}, pf = (S && S.userProfile) || {};
    const cards = (S && S.userCards) || [], byId = {};
    cards.forEach(c => { if (c && c.cardId) byId[+c.cardId] = c; });
    const decks = (S && S.userDecks) || [];
    const dk = decks.find(x => +x.deckId === +g.deck) || decks[0] || null;
    const deck = dk ? this.JP_DECK_M.map(m => +dk[m]).filter(Boolean).map((id, i) => {
      const c = byId[id] || {};
      return { id, lv: +c.level || 0, mr: +c.masterRank || 0, sk: +c.skillLevel || 0, tr: c.specialTrainingStatus === 'done', art: c.defaultImage === 'special_training', leader: i === 0 };
    }) : [];
    const p = this.hkParse(S, null, null), fc = { e: 0, m: 0, a: 0 }, ap = { e: 0, m: 0, a: 0 };
    Object.keys(p.marks).forEach(k => { const d = k.charAt(0); if (p.marks[k] >= 1) fc[d]++; if (p.marks[k] >= 2) ap[d]++; });
    const chars = ((S && S.userCharacters) || []).map(c => ({ id: +c.characterId, rank: +c.characterRank || 0 })).filter(c => c.id > 0 && c.rank > 0).sort((a, b) => a.id - b.id);
    let up = +((S && (S.upload_time || S.uploadTime)) || 0); if (up && up < 1e12) up *= 1000;
    return { name: g.name || pf.name || '', rank: +g.rank || +pf.rank || 0, word: pf.word || '', twitter: pf.twitterId || '',
      deck, deckName: (dk && dk.name) || '', own: Object.keys(byId).map(Number), fc, ap, hasMusic: Object.keys(p.marks).length > 0, chars, upload: up || 0 };
  }
  jpDeckView(P) {
    const rows = this.state.rateCards || [], AT = ['cool', 'happy', 'mysterious', 'cute', 'pure'];   // cards-index 的 ATTRS 順序
    if (this._cbN !== rows.length) { this._cbN = rows.length; this._cb = {}; rows.forEach(c => { this._cb[c[0]] = c; }); }
    return ((P && P.deck) || []).map(d => {
      const c = this._cb[d.id], rar = c ? c[2] : 0, at = c ? AT[c[3]] : '';
      return { id: d.id, hasImg: !!c, img: c ? this.ASSET + '/thumbnail/chara/' + c[8] + ((rar === 3 || rar === 4) && d.art ? '_after_training' : '_normal') + '.webp' : '',
        name: c ? c[7] : '#' + d.id, ch: c ? this.charName(c[1]) : '', rar: rar === 9 ? '生日' : rar ? '★' + rar : '', rarT: d.tr, attr: this.ATTR_ZH[at] || '', attrIc: this.attrIc(at), attrC: (this.SM_ATTR[at] || ['', '#8b93ac'])[1],
        meta: ['Lv.' + d.lv, d.mr ? 'MR ' + d.mr : '', d.sk ? 'SLv.' + d.sk : '', d.tr ? '已特訓' : ''].filter(Boolean).join(' · '), leader: d.leader };
    });
  }
  /* 編組詳情視窗（日服）的畫面資料 */
  /* 開別人的編組視窗時：上次是暫時性的失敗（err: 'error'）就再抓一次。deckJpView 只在沒有紀錄時才抓，
     以前工具箱一時連不上，這個 ID 到重新整理前都是「暫時連不上」；沒公開（not_public）的照舊記著不重抓。每開一次視窗只試一次 */
  _deckJpRetry(uid) {
    if (this.SRV !== 'jp') return;
    const P = (this.state.jpProf || {})[String(uid)];
    if (P && P.err === 'error') this.loadJpProfile(uid);
  }
  deckJpView(s) {
    const k = String(s.deckPid || ''), P = (s.jpProf || {})[k];
    const out = { loading: false, err: '', ok: false, sub: '', cards: [], hasRes: false, res: [], resEv: '', btn: '', msg: '', note: '', note2: '', busy: false };
    if (this.SRV !== 'jp' || !k) return out;
    if (!/^\d{6,20}$/.test(k)) return Object.assign(out, { err: '日服排名裡的玩家 ID 是匿名的（追蹤器的雜湊），看不到他的編組；請改用玩家查詢輸入他的玩家 ID。' });
    if (!P) { setTimeout(() => this.loadJpProfile(k), 0); return Object.assign(out, { loading: true }); }
    if (P.loading) return Object.assign(out, { loading: true });
    if (!P.src) return Object.assign(out, { err: this.jpProfNote(P, String(s.pid) === k) });
    const r = (s.jpDeckRes || {})[k];
    return Object.assign(out, { ok: true, sub: (P.name || '玩家 ' + k) + (P.rank ? ' · Rank ' + P.rank : '') + (P.deckName ? ' · ' + P.deckName : ''),
      cards: this.jpDeckView(P), hasRes: !!r, res: r ? [{ l: '總綜合力', v: this.n(r.power) }, { l: '活動加成', v: r.bonus + '%' }, { l: '技能倍率', v: '×' + r.skill }] : [],
      resEv: r && r.ev ? '以「' + r.ev + '」計算' : '', busy: !!s.jpDeckBusy, btn: s.jpDeckBusy ? '計算中…' : r ? '重新計算' : '計算綜合力與活動加成',
      msg: s.jpDeckMsg || '', note: this.jpProfNote(P, String(s.pid) === k), note2: '綜合力與加成由 Haruki 的組卡引擎在你的瀏覽器裡算（日服 master，含區域道具、角色等級、MySekai 家具與大門）。' });
  }
  jpProfNote(P, self) {
    if (!P || P.loading) return '';
    const at = P.upload ? '（' + this.dbDate(P.upload, true) + ' 上傳）' : '';
    if (P.src === 'local') return '個人檔案來自' + (self ? '你' : '') + '在 Haruki 專區匯入的資料' + at;
    if (P.src === 'public') return '個人檔案來自 Haruki 工具箱的公開資料' + at;
    if (P.err === 'not_public') return '這個 ID 沒有在 Haruki 工具箱公開資料，所以只有活動名次。到 Haruki 工具箱上傳遊戲資料並把 Suite 設成「允許公開 API」（或在 Haruki 專區匯入），就會顯示等級、目前隊伍與角色等級。';
    return 'Haruki 工具箱暫時連不上，個人檔案稍後再試。';
  }
  loadJpProfile(id, force) {
    const k = String(id || ''); if (!/^\d{6,20}$/.test(k)) return Promise.resolve(null);
    this._jpProfP = this._jpProfP || {};
    if (this._jpProfP[k] && !force) return this._jpProfP[k];
    const put = v => { this.setState(s => ({ jpProf: Object.assign({}, s.jpProf || {}, { [k]: v }) })); return v; };
    put(Object.assign({}, (this.state.jpProf || {})[k] || {}, { id: k, loading: true }));
    /* 以前這個 promise 一存就是整個工作階段：工具箱一時連不上（或連線卡住不回）之後，這個 ID 就永遠是
       「暫時連不上」／一直轉圈。現在：公開 API 最多等 15 秒；暫時性的失敗不留快取，下次呼叫會再試（404＝沒公開才記著）；
       整理資料時丟錯也收成錯誤狀態；force 重抓時舊的那次晚回來不蓋掉新的。 */
    let p; p = this._jpProfP[k] = (async () => {
      try {
        let suite = null, src = '';
        try { const rec = await this.hkSuiteGet(); if (rec && String(rec.uid) === k && rec.suite) { suite = this.hkNormalize(rec.suite, k); src = 'local'; } } catch (e) {}
        if (!suite) { suite = this.hkNormalize(await this._tmo(this.hkPublic('suite', k, 'jp'), 15000), k); src = 'public'; }
        if (!suite || typeof suite !== 'object') throw new Error('bad body');   // 200 但內容是空的：以前會存成一份全空的「公開資料」
        const v = Object.assign({ id: k, src }, this.jpProfFrom(suite));
        if (this._jpProfP[k] !== p) return v;
        this._jpSuites = this._jpSuites || {}; this._jpSuites[k] = suite;   // 編組詳情算綜合力時整份送進組卡引擎
        this.loadCards();
        return put(v);
      } catch (e) {
        const np = !!e && e.status === 404, cur = this._jpProfP[k] === p, v = { id: k, src: '', err: np ? 'not_public' : 'error' };
        if (cur && !np) delete this._jpProfP[k];
        return cur ? put(v) : v;
      }
    })();
    return p;
  }
  /* 沒有逾時的 promise（hkPublic 的 fetch）包一層：超過 ms 毫秒就當失敗，免得按鈕一直鎖著、畫面一直轉圈 */
  _tmo(p, ms) {
    return new Promise((ok, no) => { const t = setTimeout(() => no(new Error('連線逾時')), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });
  }
  /* 編組詳情（日服）：五張卡照遊戲裡的目前隊伍排；綜合力、活動加成與技能倍率按了才算（要載 Haruki 的組卡引擎與日服 master） */
  async jpDeckCalc(id) {
    const k = String(id || ''), suite = (this._jpSuites || {})[k];
    if (!suite || this.state.jpDeckBusy) return;
    this.setState({ jpDeckBusy: true, jpDeckMsg: '載入組卡引擎與日服 master（第一次比較久）…' });
    try {
      await this.hzLoad();
      const t = await this.hzTeamStats(this.state.mode, suite, 'jpprof:' + k + ':' + ((this.state.jpProf || {})[k] || {}).upload);
      const res = Object.assign({}, this.state.jpDeckRes || {}, { [k]: t });
      this.setState({ jpDeckBusy: false, jpDeckMsg: '', jpDeckRes: res });
      if (String(this.state.pid) === k) this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { power: t.power }) }));
    } catch (e) { this.setState({ jpDeckBusy: false, jpDeckMsg: (e && e.message) || String(e) }); }
  }
  /* 分析中心（日服）：日服即時前百只有近 1 小時時速，挑到哪位才抓那位的追蹤器軌跡（每一場一筆），
     算出近 1／3／24 小時的場數、得分、場均、時速，以及名次與分數走勢。一分鐘內不重抓；數字 ID 順便換成追蹤器的雜湊 ID。 */
  JP_TRACK_FROM = 202;   // Haruki 日服追蹤器從第 202 期開始有資料（2026/10 實測 201 期以前回 not found）
  jpU(uid, kick) {
    const k = String(uid || ''); if (!k) return null;
    const c = (this._jpU || {})[k];
    if (kick && (!c || (!c.p && Date.now() - c.at > 60000))) setTimeout(() => this.jpUserLoad(k), 0);
    return c || null;
  }
  jpUserLoad(uid) {
    const k = String(uid || ''); if (!k) return Promise.resolve();
    this._jpU = this._jpU || {};
    const c = this._jpU[k];
    if (c && c.p) return c.p;
    if (c && Date.now() - c.at < 60000) return Promise.resolve();
    const p = (async () => {
      let v;
      try {
        // 加逾時：連線卡住時 p 永遠不結束，這位玩家整個工作階段都不會再更新。userId 先轉字串：16 位以上的數字 JSON.parse 會失精，跟前百名單比對不中
        const r = await this.fetchT(this.GAMES_API + '/haruki/jp/event/live/user/' + encodeURIComponent(k), { headers: { Accept: 'application/json' } }, 12000);
        let d = null; try { d = JSON.parse((await r.text()).replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"')); } catch (e) {}
        if (d && typeof d !== 'object') d = null;
        if (r.status === 404 && d && d.error === 'not_tracked') v = { notTracked: true };
        else if (!r.ok || !d) throw new Error('HTTP ' + r.status);
        else {
          const cur = (d.current && d.current.rankData) || {};
          const { T, S, R, games } = this.trDecode(d.trace), now = Date.now() / 1000;
          const st = h => { const g = games.filter(x => x[0] >= now - h * 3600), sc = g.reduce((a, x) => a + x[1], 0); return { count: g.length, score: sc, average: g.length ? sc / g.length : null, speed: sc / h }; };
          v = { hash: String(cur.userId || (d.current && d.current.userData && d.current.userData.userId) || ''), rank: cur.rank || null,
            stats: { h1: st(1), h3: st(3), h24: st(24) }, lastPlayed: games.length ? games[games.length - 1][0] * 1000 : null, T, S, R };
        }
      } catch (e) { v = { err: true }; }
      this._jpU[k] = Object.assign({ at: Date.now() }, v);
      this.setState({ jpUTick: Date.now() });
    })();
    this._jpU[k] = Object.assign({}, c || {}, { at: Date.now(), p });
    return p;
  }
  /* 日服的「我的狀態」：Worker 的 /haruki/jp/event/live/user/{id}（追蹤器 details/user），跟著即時榜線每分鐘更新 */
  async loadPlayerJp(id) {
    /* 忙碌旗標改成記「正在抓哪個 ID」並加逾時：以前只有一個布林，換綁另一個 ID 時新的那次直接被丟掉（要等下一分鐘）；
       連線卡住不回時旗標永遠是 true，「我的狀態」整個工作階段不再更新 */
    const k = String(id);
    if (this._pjBusy === k) return;
    this._pjBusy = k;
    this.loadJpProfile(id).then(v => {   // 個人檔案（Haruki 工具箱）只抓一次；名次每分鐘跟著即時榜線更新
      if (!v || v.err || String(this.state.pid) !== String(id)) return;
      this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.myAt && s.pdata.name && !/^玩家 /.test(s.pdata.name)) ? s.pdata.name : (v.name || (s.pdata && s.pdata.name)),
        rank: v.rank || null, deckName: v.deckName || null, charRanks: v.chars }) }));
    });
    try {
      const r = await this.fetchT(this.GAMES_API + '/haruki/jp/event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } }, 12000);
      let d = null; try { d = await r.json(); } catch (e) {}
      if (d && typeof d !== 'object') d = null;
      if (String(this.state.pid) !== String(id)) return;
      if (r.status === 404 && d && d.error === 'not_tracked') { this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.name) || ('玩家 ' + id), jpNotTracked: true, myRank: null }), pErr: '', pNote: '本期排名查不到這個 ID' })); return; }
      if (!r.ok || !d) throw new Error('HTTP ' + r.status);
      const cur = (d.current && d.current.rankData) || {}, ud = (d.current && d.current.userData) || d.profile || {};
      const nx = (d.next && d.next.rankData) || null;
      const { games } = this.trDecode(d.trace), now = Date.now() / 1000;
      const win = h => games.filter(g => g[0] >= now - h * 3600);
      const sum = a => a.reduce((x, g) => x + g[1], 0);
      const h1 = win(1);
      this.setState(s => ({ pErr: '', pNote: '', pdata: Object.assign({}, s.pdata || {}, {
        name: ud.name || (s.pdata && s.pdata.name) || ('玩家 ' + id), jpNotTracked: false, jpWord: ud.profileWord || '', jpCard: ud.cardId || null,
        myRank: cur.rank || null, myScore: cur.score != null ? +cur.score : null, mySpeed: sum(h1),
        myRounds1h: h1.length, myRounds3h: win(3).length, myRounds24h: win(24).length, myAvg1h: h1.length ? sum(h1) / h1.length : null,
        myLastPlayed: games.length ? games[games.length - 1][0] * 1000 : null,
        myGap: nx && nx.score != null && cur.score != null ? +nx.score - +cur.score : null, myNextRank: nx ? nx.rank : null, myAt: Date.now(),
      }) }), () => this.contribPush());
    } catch (e) {
      if (String(this.state.pid) === String(id)) this._pidOffline(id);
    } finally { if (this._pjBusy === k) this._pjBusy = ''; }
  }
  matchMyRank(top) {
    if (this.SRV === 'jp') return;      // 日服前百的玩家 ID 是雜湊，比對不到；改由 loadPlayerJp 查
    const me = this.ranksOf(top).find(r => this.sameUid(r.uid, this.state.pid));
    if (!me) { this._mySeenLoad(top); return; }
    const st = me.stats || {};
    const cnt = k => (st[k] && st[k].count != null) ? st[k].count : null;   // 周回數(近1/3/24小時)
    this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, {
      myRank: me.rank, myScore: me.score, myLastScore: me.lastScore, mySpeed: me.speed1h,
      myRounds1h: cnt('h1'), myRounds3h: cnt('h3'), myRounds24h: cnt('h24'),
      myAvg1h: (st.h1 && st.h1.average != null) ? st.h1.average : null,
      myLastPlayed: me.lastPlayed || null
    }) }), () => this.contribPush());
  }
  /* 名單裡對不到綁定的 ID：來源換成追蹤器時，名單上是雜湊 ID，本人在前百也對不到。改查單人紀錄，
     分數與名字跟名單上某一位相同就是本人；都沒有，就記下最後一次出現的段位與時間（追蹤器只看得到前百與段位線上的人）。 */
  async _mySeenLoad(top) {
    const id = String(this.state.pid || ''), k = id + ':' + ((top && top.id) || ''); if (!/^\d{6,20}$/.test(id) || (this._mySeenK === k && Date.now() - (this._mySeenAt || 0) < 60000)) return;
    this._mySeenK = k; this._mySeenAt = Date.now();
    try {
      const r = await this.fetchT(this.GAMES_API + '/haruki/event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } }, 12000), d = r.ok ? await r.json() : null;
      if (String(this.state.pid) !== id) return;
      const t = d && d.tracked && d.trace, c = (d && d.current && d.current.rankData) || {}, u = (d && d.current && d.current.userData) || {};
      if (!t || !(+t.n > 0)) { this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { mySeen: null }) })); return; }
      const add = a => (a || []).reduce((x, y) => x + (+y || 0), 0), at = +t.t0 + add(t.dt), rank = +t.r0 + add(t.dr), score = +t.s0 + add(t.ds), list = this.ranksOf(this.state.live || top);
      const me = list.find(x => +x.score === +(c.score != null ? c.score : score) && (!u.name || x.name === u.name));
      if (me) {
        const now = Date.now() / 1000, g = []; let q = +t.t0; (t.dt || []).forEach((x, i) => { q += +x || 0; if (+(t.ds || [])[i] > 0) g.push([q, +t.ds[i]]); });
        const n = h => g.filter(x => x[0] >= now - h * 3600), h1 = n(1), sm = a => a.reduce((x, y) => x + y[1], 0);
        this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { mySeen: null, myRank: me.rank, myScore: +me.score, myLastScore: g.length ? g[g.length - 1][1] : null, mySpeed: sm(h1), myRounds1h: h1.length, myRounds3h: n(3).length, myRounds24h: n(24).length, myAvg1h: h1.length ? sm(h1) / h1.length : null, myLastPlayed: g.length ? new Date(g[g.length - 1][0] * 1000).toISOString() : null }) }), () => this.contribPush());
      } else this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { myRank: null, myScore: null, mySeen: { rank, at: at * 1000, score } }) }));
    } catch (e) { this._mySeenAt = Date.now() - 40000; }   // 沒連上：20 秒後可以再試
  }
  mySeenText() { const m = (this.state.pdata || {}).mySeen; return m ? this.fmt(this.tl('{0} 最後出現於 T{1}，當時 {2} P'), this.srvT(m.at), this.n(m.rank), this.short(m.score)) : ''; }
  /* 查不到資料（連線失敗）：ID 照存，講清楚是「目前無法查詢」 */
  _pidOffline(id) {
    if (this._pidBind === String(id)) { this._pidBind = ''; this._toast('目前無法查詢，已先儲存'); }   // 首頁、活動頁沒有那一行提示，用浮出訊息講
    this.setState(s => ({ pNote: '目前無法查詢，已先儲存', pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.name) || ('玩家 ' + id) }) }));
  }
  /* bind＝剛按下綁定：資料來源回 404（查無此 ID）就不綁，把輸入還給使用者改；開站時載入的舊 ID 只提示、不解除 */
  async loadPlayer(id, bind) {
    if (this.SRV === 'jp') return this.loadPlayerJp(id);
    try {
      const d = await this.apiFetch('/user/' + id + '/profile');
      if (String(this.state.pid) !== String(id)) return;
      const u = d.user || d.userProfile || d.profile || d || {};
      const gd = d.userGamedata || d.user_gamedata || u.gamedata || u;
      const tp = d.totalPower || {};
      const power = tp.totalPower || tp.total_power || u.total_power || u.totalPower || u.deck_total_power || u.power || null;
      const chHigh = (d.userChallengeLiveSoloResult && d.userChallengeLiveSoloResult.highScore) || null;
      const deckName = (d.userDeck && d.userDeck.name) || null;
      // 收集率用：profile 只公開隊伍與展示卡，可當勾選的起點
      const seenCards = Array.from(new Set((d.userCards || []).map(c => c.cardId).filter(Boolean)));
      const musicClear = d.userMusicDifficultyClearCount || [];
      const charRanks = d.userCharacters || [];
      this.setState(s => ({
        pdata: Object.assign({}, s.pdata || {}, {
          name: gd.name || u.name || ('玩家 ' + id),
          rank: gd.rank || u.rank || null, power,
          basePower: tp.basicCardTotalPower || null, charRankBonus: tp.characterRankBonus || null,
          chHigh, deckName, seenCards, musicClear, charRanks
        }), pErr: '', pNote: ''
      }));
      if (this.state.live) this.matchMyRank(this.state.live);
    } catch (e) {
      if (String(this.state.pid) !== String(id)) return;   // 查詢途中解除或換綁了
      if (!e || e.status !== 404) { this._pidOffline(id); return; }
      if (!bind) { this.setState(s => ({ pNote: '查無此 ID', pdata: Object.assign({}, s.pdata || {}, { name: '玩家 ' + id }) })); return; }
      this.setState({ pid: '', pdata: null, pNote: '', pidInput: String(id), pErr: '查無此 ID' });
      try { localStorage.removeItem(this.PID_KEY); } catch (er) {}
    }
  }

  /* 歌曲清單：先用預先整理好的 data/songs-index.js（tools/build-songs-index.py 每日重建，規則跟下面 _songsLive 一模一樣，
     壓縮後約 35 KB）立刻畫出來；以前每次都即時抓台服＋日服 master 六個檔（約 360 KB），歌曲頁、日曆頁在手機上要多等兩三秒。
     live＝在歌曲頁：瀏覽器閒下來再即時抓 master 對一次，有新歌就換上（不會因為每日建置而落後）。索引載不到就照舊即時抓。 */
  async loadSongs(live) {
    if (this.state.songs.length) { if (live) this._songsLiveLater(); return; }
    if (this.state.songLoad) { if (live) this._songLiveWant = true; return; }
    this.setState({ songLoad: true });
    try {
      const m = await import(scData('songs-index.js'));
      if (Array.isArray(m.SONGS) && m.SONGS.length > 300) {
        if (this.SRV === 'jp') this._songsJp(m.SONGS);
        this.setState({ songs: m.SONGS, songLoad: false, songErr: '', songsBuilt: m.BUILT || '' });
        if (live || this._songLiveWant) this._songsLiveLater();
        return;
      }
    } catch (e) {}
    await this._songsLive(false);
  }
  /* 日服模式：台服還沒有 APPEND、日服已有的歌補上日服的等級與音符數（apJp 標記，歌曲詳情的「各伺服器收錄」才分得出來） */
  _songsJp(l) { l.forEach(x => { if (x.jpa && !x.lv.append) { x.lv.append = x.jpa; x.nt.append = x.jpn; x.apJp = 1; } }); }
  _songsLiveLater() {
    if (this._songLiveP) return;
    this._songLiveP = true;
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 2500));
    idle(() => { this._songLiveP = this._songsLive(true); }, { timeout: 8000 });
  }
  /* 即時抓 master 整理歌曲清單。quiet＝背景對一次：不顯示載入中／錯誤，內容一樣就不重畫 */
  async _songsLive(quiet) {
    try {
      // 台服 master 為主；日服 master 補「台服尚未實裝」的曲目（標 jp:1），清單才是完整的 700+ 首。
      // 素材（封面／音檔）走日服桶，台服獨佔曲由播放器的 _altSrc 自動換台服桶。
      const JDB = 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main';
      // 加逾時、看 r.ok、不是陣列就當沒抓到：以前日服那三個檔卡住不回，歌曲頁就一直停在載入中；回來的不是陣列時下面的 forEach 會整個丟錯
      const A = q => q.then(x => Array.isArray(x) ? x : [], () => []);
      const j = u => A(this.fetchT(u, {}, 30000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
      const [ms, md, mv, mt, jms, jmd, jmv, jmt] = await Promise.all([
        ...['musics', 'musicDifficulties', 'musicVocals', 'musicTags'].map(f => A(this.tdbJson(f + '.json'))),
        ...['musics', 'musicDifficulties', 'musicVocals', 'musicTags'].map(f => j(JDB + '/' + f + '.json'))
      ]);
      const cu = c => c <= 4 ? 'ln' : c <= 8 ? 'mmj' : c <= 12 ? 'vbs' : c <= 16 ? 'wxs' : c <= 20 ? 'n25' : 'vs';
      const build = (mlist, dlist, vlist, jp, tags) => {
        const lv = {}, nt = {};
        dlist.forEach(d => { (lv[d.musicId] = lv[d.musicId] || {})[d.musicDifficulty] = d.playLevel; (nt[d.musicId] = nt[d.musicId] || {})[d.musicDifficulty] = d.totalNoteCount; });
        const um = {}, vV = {}, vS = {}, vAny = {};   // 音源版本：虛擬歌手 ver／世界 ver／任一
        vlist.forEach(v => {
          (um[v.musicId] = um[v.musicId] || new Set());
          // 只在愚人節版、演唱會版出現的團體不算（同 build-songs-index.py 的 UNIT_SKIP）
          if (!/^(april_fool_2022|streaming_live)$/.test(v.musicVocalType)) (v.characters || []).forEach(c => { if (c.characterId && (c.characterType || 'game_character') === 'game_character') um[v.musicId].add(cu(c.characterId)); });   // 原唱者（outside_character）的編號不是角色編號
          const abn = v.assetbundleName; if (!abn) return;
          if (!vAny[v.musicId]) vAny[v.musicId] = abn;
          const t = v.musicVocalType;
          if (t === 'virtual_singer' && !vV[v.musicId]) vV[v.musicId] = abn;
          else if (t === 'original_song' && !vV[v.musicId]) vV[v.musicId] = abn;   // VS 原曲＝虛擬歌手 ver
          if (t === 'sekai' && !vS[v.musicId]) vS[v.musicId] = abn;
        });
        tags.forEach(t => { if (t.musicTag === 'vocaloid') (um[t.musicId] = um[t.musicId] || new Set()).add('vs'); });   // 官方標為 VS、原唱是六位以外的虛擬歌手
        return mlist.map(x => {
          const abnV = vV[x.id] || '', abnS = vS[x.id] || '', abn0 = abnV || abnS || vAny[x.id] || '';
          const rec = {
            id: x.id, title: x.title || '', composer: x.composer || x.arranger || '',
            published: x.publishedAt || 0, units: Array.from(um[x.id] || []),
            lv: lv[x.id] || {}, nt: nt[x.id] || {}, abn: abn0, abnV, abnS, jkt: x.assetbundleName || ''
          };
          if (jp) rec.jp = 1;   // 日服限定：台服尚未實裝
          return rec;
        });
      };
      const tw = build(ms, md, mv, 0, mt), jpub = {};
      jms.forEach(x => { if (x.publishedAt) jpub[x.id] = Math.floor(x.publishedAt / 3600000) * 3600000; });   // 日服上線時間（同 build-songs-index.py 的 jpp，取到整點）
      const japp = {}, jan = {}; jmd.forEach(d => { if (d.musicDifficulty === 'append' && d.playLevel) { japp[d.musicId] = d.playLevel; jan[d.musicId] = d.totalNoteCount; } });   // 日服 APPEND 等級與音符數（同 build-songs-index.py 的 jpa、jpn）
      tw.forEach(x => { if (jpub[x.id]) x.jpp = jpub[x.id]; if (japp[x.id]) x.jpa = japp[x.id]; if (jan[x.id] && !x.nt.append) x.jpn = jan[x.id]; });
      const have = new Set(tw.map(x => x.id));
      const songs = tw.concat(build(jms.filter(x => !have.has(x.id)), jmd, jmv, 1, jmt));
      if (this.SRV === 'jp') this._songsJp(songs);
      if (quiet) {
        // 背景對一次：台服或日服任一邊沒抓到（空清單）就不換，免得把索引裡的歌蓋掉一半
        if (ms.length && jms.length && mt.length && jmt.length && JSON.stringify(songs) !== JSON.stringify(this.state.songs)) this.setState({ songs });
        return;
      }
      this.setState({ songs, songLoad: false, songErr: songs.length ? '' : '歌曲資料來源無回應' });
    } catch (e) {
      if (!quiet) this.setState({ songLoad: false, songErr: '歌曲資料載入失敗' });
    }
  }

  async loadWLSup() {
    if (this.state.wlsLoad || this.state.wlsData) return;
    this.setState({ wlsLoad: true, wlsErr: '' });
    try {
      /* eventCards 是拿來認「哪些卡是當期活動的」—— 那些卡要放前排主隊，
         master data 沒有另一張表寫這件事，只能從活動歸屬反推。 */
      const soft = f => this.srvJson(f).catch(() => []);
      const [wb, sup, lim, evc, rar, attr, hon, skl, dll, cnl, shu] = await Promise.all([
        this.srvJson('worldBlooms.json'),
        this.srvJson('worldBloomSupportDeckBonuses.json'),
        this.srvJson('worldBloomSupportDeckUnitEventLimitedBonuses.json'),
        this.srvJson('eventCards.json'),
        // 終章主隊用：稀有度×專精加成、隊內異色加成、稱號加成。三張都很小；抓不到就用計算端的備援常數
        soft('eventRarityBonusRates.json'), soft('worldBloomDifferentAttributeBonuses.json'), soft('eventHonorBonuses.json'),
        // 終章的三張限制表：技能上限、玩偶綜合力上限、特效卡計幾張（兩服數值不同，所以讀表不寫死）
        soft('eventSkillScoreUpLimits.json'), soft('eventMysekaiFixtureGameCharacterPerformanceBonusLimits.json'), soft('eventCardBonusLimits.json'),
        // WL3 終章新增的混團加成（隊內 3／4／5 個團體）
        soft('eventShuffleUnitBonuses.json'),
      ]);
      this.setState({ wlsData: { wb: wb || [], sup: sup || [], lim: lim || [], evc: evc || [],
        rar: rar || [], attr: attr || [], hon: hon || [], skl: skl || [], dll: dll || [], cnl: cnl || [], shu: shu || [] }, wlsLoad: false });
    } catch (e) {
      this.setState({ wlsLoad: false, wlsErr: 'World Link 加成表載入失敗，請稍後再試' });
    }
  }

  async loadCardsJP() {
    if (this.state.jpLoad || this.state.jpCards.length) return;
    this.setState({ jpLoad: true, jpErr: '' });
    try {
      const m = await import(scData('cards-index-jp.js'));
      this.setState({ jpCards: m.CARDS || [], jpChars: m.CHARAS || [], jpLoad: false });
    } catch (e) {
      this.setState({ jpLoad: false, jpErr: '日服卡片索引載入失敗，點此重試' });
    }
  }

  /* 重試鈕與恢復連線共用：把掛著的載入錯誤清掉、放掉各載入函式的失敗冷卻，再各自重抓一次（沒有錯誤的不動） */
  errAgain() {
    const s = this.state, p = s.page, o = {}, go = [];
    const T = { songErr: () => this.loadSongs(p === 'songs'), bdbErr: () => this.loadBorderDB(), gachaErr: () => this.loadGachas(), evInfoErr: () => this.loadEvInfo(), rateErr: () => this.loadCards(), jpErr: () => this.loadCardsJP(), colErr: () => this.loadCollect(),
      liveErr: () => this.refreshLive(true) };
    Object.keys(T).forEach(k => { if (s[k]) { if (k !== 'liveErr') o[k] = ''; go.push(T[k]); } });
    if (s.evInfoErr) this._evInfoP = null;
    this._bdbFailAt = this._cardsBadAt = 0;
    const k = this.DB_KEY[p], db = !!s.dbErr, mod = /頁面程式/.test((s.rateErr || '') + (s.evInfoErr || ''));   // 頁面程式沒載到（cardlib、bonuscards）也走 go()，它會再 import 一次
    if (db) { o.dbErr = ''; if (k) o[k] = null; }
    if (!go.length && !db) return;
    this.setState(o, db || mod ? () => this.go(p) : undefined);
    go.forEach(f => f());
  }
  async loadCards() {
    /* 失敗後 20 秒內不自動重抓（同 loadGachaPk）：render 路徑看到還沒有卡片就會再叫一次（js/race.js、本檔的持卡頁），
       失敗 → setState → 重畫 → 再叫，動態 import 會一直重打停不下來。手動「點此重試」（onRateReload）會先把 _cardsBadAt 歸零 */
    if (this.state.rateLoad || this.state.rateCards.length || Date.now() - (this._cardsBadAt || 0) < 20000) return;
    this.setState({ rateLoad: true, rateErr: '' });
    try {
      if (this.SRV === 'jp') {
        const j = await import(scData('cards-index-jp.js'));
        this.ownLoad();
        this.setState({ rateCards: (j.CARDS || []).filter(c => c[9] !== 0), rateChars: j.CHARAS || [], rateLoad: false, cardsBuilt: j.BUILT || '' });
        return;
      }
      const m = await import(scData('cards-index.js'));
      this.ownLoad();
      this.setState({ rateCards: m.CARDS || [], rateChars: m.CHARAS || [], rateLoad: false, cardsBuilt: m.BUILT || '' });
    } catch (e) {
      this._cardsBadAt = Date.now();
      this.setState({ rateLoad: false, rateErr: '卡片資料載入失敗，點此重試' });
    }
  }

  /* 持有清單存成 bitmap→base64，1249 張只要約 210 字元，方便當分享碼 */
  ownSet() { if (!this._own) this._own = new Set(); return this._own; }
  ownLoad() {
    try { this.ownFromCode(localStorage.getItem(this.CARD_KEY) || ''); } catch (e) { this._own = new Set(); }
    // 存石規劃（內嵌的 plan.html）或別的分頁改了持卡：跟著換，免得下一次勾選把那邊讀到的蓋掉
    if (!this._ownW) { this._ownW = 1; addEventListener('storage', e => { if (e.key === this.CARD_KEY) { this.ownFromCode(e.newValue || ''); this.setState(s => ({ rOwnV: s.rOwnV + 1 })); } }); }
  }
  ownSave() {
    try { localStorage.setItem(this.CARD_KEY, this.ownCode()); } catch (e) {}
    this.setState(s => ({ rOwnV: s.rOwnV + 1 }));
  }
  /* 專精／技能等級表:{ 卡片id: [MR, SL] }。目前唯一的來源是截圖辨識,
     導入卡庫時一併寫進來,之後「從卡庫導入」再讀回去 —— 這樣掃過一次就
     不必為了同一份資料再燒一次 AI 額度。 */
  lvAll() {
    if (this._lv) return this._lv;
    try { this._lv = JSON.parse(localStorage.getItem(this.LV_KEY) || '{}') || {}; }
    catch (e) { this._lv = {}; }
    return this._lv;
  }
  lvSave() { try { localStorage.setItem(this.LV_KEY, JSON.stringify(this.lvAll())); } catch (e) {} }
  ownCode() {
    const o = this.ownSet();
    let max = 0; o.forEach(id => { if (id > max) max = id; });
    if (!max) return '';
    const b = new Uint8Array((max >> 3) + 1);
    o.forEach(id => { b[id >> 3] |= (1 << (id & 7)); });
    let s = ''; b.forEach(x => { s += String.fromCharCode(x); });
    return btoa(s);
  }
  ownFromCode(code) {
    const o = new Set();
    if (code) {
      try {
        const s = atob(code);
        for (let i = 0; i < s.length; i++) {
          const v = s.charCodeAt(i);
          for (let k = 0; k < 8; k++) if (v & (1 << k)) o.add((i << 3) + k);
        }
      } catch (e) {}
    }
    this._own = o;
    return o;
  }
  /* 卡面下載的網址與檔名（「角色-中文卡名-特訓前後-卡號.png」）：日服模式的卡名也換成台服中文卡名（台服還沒有的才用日文）；記在 _artMeta 給打包用 */
  artMeta(c, nOf) {
    const M = this._artMeta = this._artMeta || {}; if (M[c[0]]) return M[c[0]];
    const A = this.ASSET, abn = c[8], trained = (c[2] === 3 || c[2] === 4), done = c[10] === 1;   // done＝取得即特訓後：素材站沒有特訓前卡面與立繪
    const tw = this.SRV === 'jp' && (this.state.rateCards || []).find(x => x[0] === c[0]), nm = (tw && tw[7]) || c[7], ch = this.charShort(c[1]) || nOf[c[1]] || '';
    const fn = t => [ch, nm, t, c[0]].join('-').replace(/[\\/:*?"<>|\s]+/g, '_') + '.png';
    if (done) return (M[c[0]] = { ch, done, card: [[A + '/character/member/' + abn + '/card_after_training.png', fn('特訓後')]], cut: [[A + '/character/member_cutout/' + abn + '/after_training.png', fn('去背立繪特訓後')]] });
    return (M[c[0]] = { ch,
      card: [[A + '/character/member/' + abn + '/card_normal.png', fn('特訓前')]].concat(trained ? [[A + '/character/member/' + abn + '/card_after_training.png', fn('特訓後')]] : []),
      cut: [[A + '/character/member_cutout/' + abn + '/normal.png', fn('去背立繪' + (trained ? '特訓前' : ''))]].concat(trained ? [[A + '/character/member_cutout/' + abn + '/after_training.png', fn('去背立繪特訓後')]] : []) });
  }
  // 只有 ★3/★4 有花後圖，★1/★2/生日 一律 normal（實測 after_training 為 404）
  cardImg(abn, rarity) {
    return this.ASSET + '/thumbnail/chara/' + abn + '_' + (rarity === 3 || rarity === 4 ? 'after_training' : 'normal') + '.webp';
  }
  /* 用玩家 ID 讀持卡：讀 Haruki 工具箱的公開 suite，只拿 userCards（跟存石規劃同一個來源、同一份 sekai-cards-own），
     遊戲裡有的就是全部，直接取代；舊的勾選留給「復原」 */
  async rateFromId() {
    const jp = this.SRV === 'jp', uid = this.hkUidFrom(this.state.rId != null ? this.state.rId : this.state.pid);
    if (!/^\d{6,20}$/.test(uid)) { this.setState({ rMsg: this.fmt('先填你的{0}玩家 ID（6～20 位數字）', jp ? '日服' : '台服') }); return; }
    if (this.state.rIdBusy) return;
    this.setState({ rIdBusy: true, rMsg: this.fmt('向 Haruki 讀取 {0} 的持卡…', uid) });
    try {
      const suite = this.hkNormalize(await this._tmo(this.hkPublic('suite', uid, this.SRV), 20000), uid);   // hkPublic 自己的逾時是 45 秒，這裡收緊到 20 秒，免得按鈕鎖在「讀取中」太久
      const ids = ((suite && Array.isArray(suite.userCards)) ? suite.userCards : []).map(c => +(c && c.cardId)).filter(x => x > 0);   // 回應是 null／格式不對時以前會把「Cannot read properties of null」原文貼給使用者
      if (!ids.length) throw new Error('這份資料裡沒有持卡');
      this._rateUndo = new Set(this.ownSet());
      this._own = new Set(ids); this.ownSave();
      const m = this.fmt(jp ? '已讀取 {0} 張持卡（日服的卡片圖鑑也用這一份）' : '已讀取 {0} 張持卡（存石規劃與卡片圖鑑也用這一份）', ids.length);
      this.setState({ rIdBusy: false, rMsg: m, rUndoMsg: m });
    } catch (e) {
      const m = e && e.message === 'not_public' ? '讀不到：這個 ID 沒有在 Haruki 工具箱上傳資料並開啟「公開 API」' : this.fmt('讀取失敗：{0}', (e && e.message) || '原因不明');
      this.setState({ rIdBusy: false, rMsg: m });
    }
  }
  /* 依目前篩選條件取卡片；c = [id,角色,稀有度,屬性,取得,支援團,卡池,卡名,素材] */
  rateFiltered() {
    const s = this.state, o = this.ownSet();
    const q = this.zq(s.rq);
    const uOf = {}; (s.rateChars || []).forEach(c => { uOf[c[0]] = this.UNIT_OF[c[2]] || 'vs'; });
    const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
    return (s.rateCards || []).filter(c => {
      if (!s.rFut && this.cardFut(c[0])) return false;   // 預設只列台服已上線的卡（同分母）
      if (s.ru !== 'all') {
        const u = c[5] >= 0 ? this.UNIT_OF[c[5]] : uOf[c[1]];
        if (u !== s.ru) return false;
      }
      if (s.rr !== 'all' && String(c[2]) !== s.rr) return false;
      if (s.rSup !== 'all' && String(c[4]) !== s.rSup) return false;
      if (s.rMiss && o.has(c[0])) return false;
      if (q && !(this.zk(c[7]).includes(q) || this.zk(nOf[c[1]]).includes(q) || String(c[0]) === q)) return false;
      return true;
    });
  }
  /* 總覽統計：整體 + 依團體 + 依稀有度 */
  rateStat() {
    const s = this.state, o = this.ownSet(), cards = s.rateCards || [];
    const uOf = {}; (s.rateChars || []).forEach(c => { uOf[c[0]] = this.UNIT_OF[c[2]] || 'vs'; });
    const mk = () => ({ n: 0, have: 0 });
    const all = mk(), byU = {}, byR = {}, any = mk();
    this.UNIT_OF.forEach(u => { byU[u] = mk(); });
    this.RARITY.forEach(r => { byR[r[0]] = mk(); });
    cards.forEach(c => {
      const has = o.has(c[0]);
      any.n++; if (has) any.have++;   // 含台服未上線的總數，另外顯示
      const fut = this.cardFut(c[0]); if (fut) any.fut = (any.fut || 0) + 1;
      if (!s.rFut && fut) return;   // 分母預設只算已上線：台服全收集才會是 100%
      all.n++; if (has) all.have++;
      const u = c[5] >= 0 ? this.UNIT_OF[c[5]] : uOf[c[1]];
      if (byU[u]) { byU[u].n++; if (has) byU[u].have++; }
      if (byR[c[2]]) { byR[c[2]].n++; if (has) byR[c[2]].have++; }
    });
    return { all, byU, byR, any };
  }
  pct(have, n) { return n > 0 ? (have / n * 100) : 0; }

  /* 收集室：貼圖 + 稱號圖鑑。素材清單為實際列舉 CDN 產生，只留真的有圖的，避免破圖 */
  /* ---------- 圖鑑類分頁的資料 ----------
     角色／素材／一格漫畫／原聲帶／公告的來源檔都很小（< 300 KB），直接抓台服 master；
     虛擬 Live 與家具原檔各 1～3 MB，由 tools/build-db-index.py 壓成索引檔再載。
     每頁各自快取在 state；失敗把錯誤放進 dbErr，畫面上給重試鈕。 */
  DB_PAGES = ['cards', 'chars', 'costumes', 'exchanges', 'fixtures', 'mstalk', 'materials', 'comics', 'ost', 'lives', 'news', 'story'];
  DB_KEY = { cards: 'cardX', chars: 'chars', costumes: 'costumes', exchanges: 'exch', fixtures: 'fixtures', mstalk: 'mst', materials: 'mats', comics: 'comics', ost: 'ost', lives: 'lives', news: 'news', story: 'stories' };
  /* 稱號合成（js/honor.js，收集室、Haruki、活動資料用到才載）：底圖、外框、等級菱形、名次圖照遊戲內的疊法 */
  honLoad() {
    // 台服桶還沒有的稱號素材清單（data/collection-assets.js 的 HONOR_TC_MISS）一起載：那些直接走日服桶，不先撞 404
    if (!this._honP) this._honP = Promise.all([import('./js/honor.min.js?v=2e331027c8'), this.SRV === 'jp' ? {} : import(scData('collection-assets.js')).catch(() => ({}))])
      .then(([m, ok]) => { if (ok.HONOR_TC_MISS) this._honMiss = new Set(ok.HONOR_TC_MISS); this.HON = m; this.setState({ honOk: 1 }); }, () => { this._honP = null; });
    return this._honP;
  }
  honV(h, g, o) { return this.HON ? this.HON.honorView(h, g, o, { jp: this.ASSET, srv: this.SRV, miss: this._honMiss }) : null; }
  /* 目前伺服器的 master 單檔：台服走 tdbJson（Haruki TC，缺表退 Sekai-World），日服讀 Sekai-World 日服 master */
  /* master 檔的 fetch 都加 30 秒逾時（srvJson／dbGet／tdbJson）：以前連線卡住不回時圖鑑頁一直停在載入中，dbRun 的自動重試與「點此重試」都輪不到 */
  srvJson(file) {
    if (this.SRV !== 'jp') return this.tdbJson(file);
    return this.fetchT(this.JP_MASTER + '/' + file, {}, 30000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  dbGet(name) {
    if (this.SRV === 'jp' && this.JP_DB_FILES.includes(name)) {
      return this.fetchT(this.JP_MASTER + '/' + name + '.json', {}, 30000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(d => name === 'events' && Array.isArray(d) ? d.filter(e => !this.isTestEv(e)) : d);
    }
    return this.tdbJson(name + '.json');
  }
  /* 日服 master／日服中繼的活動清單混有測試活動（第3回チアフルカーニバルイベントテストイベント，素材名 event_cheerfutest*）：
     不是正式期數，讀進來就濾掉（建置端 tools/build-event-info.py、build-jp-now.py 用同一套判斷） */
  isTestEv(e) { return !!e && (/テスト|\btest\b/i.test(e.name || '') || /test/.test(e.assetbundleName || e.assetbundle_name || '')); }
  /* 台服 master 的單一檔：先 Haruki，404／網路錯誤／空陣列就改抓 Sekai-World 同名檔；兩邊都失敗才丟錯 */
  /* Haruki TC 沒有的表（2026/12 逐一確認 404）：直接抓 Sekai-World，不再每次開站先撞一個 404。
     兩邊都 404 的表（例如台服還沒有的 eventShuffleUnitBonuses）記一天，期間不再請求，直接當成沒有這張表 */
  TDB_SW_ONLY = ['userInformations.json', 'mobCharacters.json'];
  tdbJson(file) {
    const NK = 'sekai-404:' + file;
    try { if (Date.now() - (+localStorage.getItem(NK) || 0) < 864e5) return Promise.reject(new Error('HTTP 404')); } catch (e) {}
    let h404 = this.TDB_SW_ONLY.includes(file);   // 兩邊都明確回 404 才記（網路斷掉不算）
    const sw = () => this.fetchT(this.TDB_SW + '/' + file, {}, 30000).then(r => { if (r.status === 404 && h404) try { localStorage.setItem(NK, '' + Date.now()); } catch (e) {} if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    if (h404) return sw();
    return this.fetchT(this.TDB + '/' + file, {}, 30000).then(r => { h404 = r.status === 404; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => (Array.isArray(d) && !d.length) ? sw().catch(() => d) : d, () => sw());
  }
  /* 回傳 promise：載到就是那份資料，失敗是 undefined（不往外丟，呼叫端都沒有接）。
     以前「已經在載」直接回 undefined，而且只靠 state.dbLoad 一個欄位記正在載哪個 key：
     - await this.loadFixtures() 之後馬上讀 state 的呼叫端（js/haruki.js 的排程試算）遇到別人先起的載入就等不到，拿空資料去算；
     - 兩個不同 key 同時載時 dbLoad 被後面的蓋掉，前一個 key 會被重複載第二次。
     改成每個 key 記自己進行中的 promise（_dbP），後來的呼叫拿同一個；跑完就清掉，之後的自動重試／online 重載才進得來。 */
  async dbRun(key, task, retried) {
    if (this.state[key]) return this.state[key];
    const P = this._dbP || (this._dbP = {});
    if (P[key]) return P[key];
    /* 最後一次也失敗之後 20 秒內不自動重入（同 loadGachaPk）：render 路徑看到還沒有資料就會再叫一次，失敗又 setState 重畫，會一直重打。
       只在錯誤還掛在畫面上時擋：手動重試（點錯誤列）都會先清掉 dbErr，2 秒自動重試與 online 重載帶 retried，不受影響 */
    if (!retried && this.state.dbErr && this._dbBad && Date.now() - (this._dbBad[key] || 0) < 20000) return;
    const run = this._dbRun1(key, task, retried);
    P[key] = run;
    try { return await run; } finally { if (P[key] === run) delete P[key]; }
  }
  async _dbRun1(key, task, retried) {
    this.setState({ dbLoad: key, dbErr: '' });
    try {
      const v = await task();
      if (this._dbBad) this._dbBad[key] = 0;
      this.setState({ [key]: v, dbLoad: '' });
      return v;
    } catch (e) {
      /* 給人看的說明，不再把原始錯誤（Failed to fetch dynamically imported module: https://…）整串貼出來：
         離線就說離線、等連上網路自動重載；連線錯誤說連線不穩；其他只留 HTTP 狀態碼 */
      const raw = String((e && e.message) || ''), code = (/HTTP \d+/.exec(raw) || [])[0];
      if (navigator.onLine === false) {
        this.setState({ dbLoad: '', dbErr: '目前離線：這份資料還沒存到這台裝置，連上網路後會自動載入。點此重試' });
        // 離線時每點一次「重試」就多掛一個 online 監聽，連上網路那一刻同一份資料會被重抓好幾次：同一個 key 只掛一個
        const W = this._dbOn || (this._dbOn = {});
        if (W[key]) return;
        const on = () => { removeEventListener('online', on); W[key] = 0; if (!this.state[key] && this.state.dbErr) this.dbRun(key, task, true); };
        W[key] = 1; addEventListener('online', on);
        return;
      }
      const net = !code && /fetch|network|load failed|import|abort|timed out/i.test(raw);   // 逾時（fetchT 中止）也算連線問題，不要顯示「原因不明」
      if (!retried) {   // 行動網路瞬斷很常見：先自己重試一次，再把錯誤交給使用者
        this.setState({ dbLoad: '', dbErr: net ? '連線不穩，資料沒有載到，2 秒後自動重試…' : '資料載入失敗（' + (code || '原因不明') + '），2 秒後自動重試…' });
        setTimeout(() => { if (!this.state[key] && this.state.dbErr) this.dbRun(key, task, true); }, 2000);
        return;
      }
      (this._dbBad || (this._dbBad = {}))[key] = Date.now();
      this.setState({ dbLoad: '', dbErr: net ? '連線不穩，資料沒有載到。點此重試' : '資料載入失敗（' + (code || '原因不明') + '），點此重試' });
    }
  }
  loadChars() {
    return this.dbRun('chars', async () => {
      const [gc, pf, up, gu] = await Promise.all([this.dbGet('gameCharacters'), this.dbGet('characterProfiles'), this.dbGet('unitProfiles'), this.dbGet('gameCharacterUnits')]);
      const prof = {}; (pf || []).forEach(x => { prof[x.characterId] = x; });
      const unitOf = {}; (gc || []).forEach(c => { unitOf[c.id] = c.unit; });
      // 角色代表色取「所屬團」那一筆（VS 在各團都有一筆副團色，主團才是本色）
      const color = {}; (gu || []).forEach(u => { if (!color[u.gameCharacterId] || u.unit === unitOf[u.gameCharacterId]) color[u.gameCharacterId] = u.colorCode; });
      // 虛擬歌手在 master 的代表色是 #ffffff，白底上等於看不見，改用站內的 VS 色
      const unitColor = u => (u.colorCode && u.colorCode.toLowerCase() !== '#ffffff') ? u.colorCode : this.UNITS.vs.c;
      const units = (up || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(u => ({ key: u.unit, name: u.unitName || u.unit, color: unitColor(u), sentence: u.profileSentence || '' }));
      const list = (gc || []).map(c => ({
        id: c.id, name: (c.firstName || '') + (c.givenName || ''), ruby: ((c.firstNameRuby || '') + ' ' + (c.givenNameRuby || '')).trim(),
        en: ((c.firstNameEnglish || '') + ' ' + (c.givenNameEnglish || '')).trim(), unit: c.unit, gender: c.gender,
        color: this.CHARA_COLOR[c.id] || color[c.id] || '#888', p: prof[c.id] || {}
      }));
      return { list, units };
    });
  }
  loadCardX() {
    return this.dbRun('cardX', async () => { const m = await (this.SRV === 'jp' ? import(scData('cards-extra-jp.js')) : import(scData('cards-extra.js'))); return { extra: m.CARD_EXTRA || {}, skills: m.SKILLS || {} }; });
  }
  /* 台服還沒上線的卡：cards-extra 的釋出日在未來（台服的卡表會先放預定卡）。卡片圖鑑、卡片技能庫、角色詳情共用，三頁的張數才對得起來；詳細資料還沒載到時一律當已上線 */
  /* 句型字串：'…{0}…'.replace 成值。整句是一個字面字串，英日詞典對得到整句（不會被拆成一堆片段） */
  fmt(t, ...a) { return String(t).replace(/\{(\d)\}/g, (_, i) => a[i]); }
  cardFut(id) { const X = this.state.cardX, e = X && X.extra && X.extra[id]; return !!(e && e[1] && e[1] * 1000 > Date.now()); }
  skillText(skill, lv, charName) {
    /* 英日介面：技能敘述是固定的幾種樣板，整個樣板（含 {{效果id;v}}）在 tools/i18n 有譯文，數值照樣填進去 */
    const I = this._i18n && /^(en|ja)$/.test(this.state.lang) ? this._i18n : null, eff = skill[1] || {};
    const tpl = I ? I.tr(skill[0] || '') : (skill[0] || '');
    if (I && charName) charName = I.tr(charName);
    let unresolved = false;
    const txt = String(tpl).replace(/\{\{([\d,]+);(\w+)\}\}/g, (m, ids, k) => {
      if (k === 'c') return charName || '角色';
      if (k === 'o') {   // 絢爛吸技的上限：自己的提升＋吸技上限（c2）
        const [a, b] = ids.split(','), x = ((eff[a] || {}).lv || [])[lv - 1], y = ((eff[b] || {}).lv || [])[lv - 1];
        if (x && x.v != null && y && y.c2 != null) return String(x.v + y.c2);
      }
      if ((k === 'v' && ids.includes(',')) || k === 'u') {   // 兩個效果相加（Bloom Fes 的「最大 160%」、絢爛虛擬的混團上限）
        let sum = 0, okAll = true;
        ids.split(',').forEach(id => { const r = ((eff[id] || {}).lv || [])[lv - 1]; if (r && r.v != null) sum += r.v; else okAll = false; });
        if (okAll) return String(sum);
      }
      if (k === 'r' || k === 's') { unresolved = true; return '…'; }   // 依角色等級而定
      const e = eff[ids.split(',')[0]];
      if (!e) { unresolved = true; return '…'; }
      const row = (e.lv || [])[lv - 1] || {};
      if (k === 'd' && row.d != null) return String(row.d);
      if (k === 'v' && row.v != null) return String(row.v);
      if (k === 'e' && e.e != null) return String(e.e);
      if (k === 'm' && e.m != null) return String(e.m);
      unresolved = true; return '…';
    }).replace(/\n/g, ' ').replace(/([，。、；：])\s+/g, '$1');   // 範本換行轉空白後，全形標點後面不留半形空白（「體力恢復700， 5秒內…」）
    const note = '（「…」的數值依編組或狀態而定）';
    return txt + (unresolved ? (I ? (this.state.lang === 'en' ? ' ' : '') + I.tr(note) : note) : '');
  }
  /* ---------- 劇情閱讀器 ----------
     目錄從 data/stories-index.js 來（每日排程壓好），劇本本文從素材 CDN 抓：
     台服桶（sekai-tc-assets）有翻譯過的文字，抓不到再退回日服桶；背景圖與語音固定走日服桶。
     劇本檔是 .asset（JSON 內容，實測 .json 全 404），路徑不加 _rip。
     劇本 JSON 的 Snippets 依序指到 TalkData（對話）／SpecialEffectData（換背景、字幕）；
     角色名優先用劇本裡的 WindowDisplayName（已翻譯），character2ds 只拿來對角色色。 */
  loadStories() {
    return this.dbRun('stories', async () => {
      const pick = m => ({ events: m.ST_EVENTS || [], units: m.ST_UNITS || [], cards: m.ST_CARDS || {}, areas: m.ST_AREAS || [], talks: m.ST_TALKS || [], special: m.ST_SPECIAL || [], self: m.ST_SELF || {}, cond: m.ST_TALK_COND || {} });
      if (this.SRV === 'jp') return pick(await import(scData('stories-index-jp.js')));
      /* 台服模式也收日服的新進度：日服有、台服目錄還沒有的活動／主線／特別劇情／區域對話／卡片／個人劇情併進來，
         標成「日服先行・日文原文」（劇本照 stUrls 先試台服、沒有就讀日服原文） */
      const [tw, jp] = await Promise.all([import(scData('stories-index.js')), import(scData('stories-index-jp.js')).catch(() => null)]);
      const d = pick(tw); this._stJpEv = new Set(); this._stJpSid = new Set();
      if (!jp) return d;
      const J = pick(jp), sid = new Set(), mark = x => { if (x) this._stJpSid.add(String(x)); };
      d.events.forEach(e => e[4].forEach(x => sid.add(String(x[2]))));
      const evIds = new Set(d.events.map(e => e[0]));
      J.events.forEach(e => { if (!evIds.has(e[0])) { d.events = d.events.concat([e]); this._stJpEv.add(e[0]); e[4].forEach(x => mark(x[2])); } });
      d.units.forEach(u => u[1].forEach(c => c[3].forEach(x => sid.add(String(x[2])))));
      J.units.forEach(ju => {
        let u = d.units.find(x => x[0] === ju[0]); if (!u) { u = [ju[0], []]; d.units = d.units.concat([u]); }
        ju[1].forEach(jc => {
          const c = u[1].find(x => x[0] === jc[0]), add = jc[3].filter(x => !sid.has(String(x[2])));
          if (!add.length) return; add.forEach(x => mark(x[2]));
          if (!c) u[1].push([jc[0], jc[1], jc[2], add]); else c[3] = c[3].concat(add);
        });
      });
      const spIds = new Set(d.special.map(x => x[0]));
      J.special.forEach(x => { if (!spIds.has(x[0])) { d.special = d.special.concat([x]); x[3].forEach(e => mark(e[2])); } });
      const arIds = new Set(d.areas.map(x => x[0])); J.areas.forEach(x => { if (!arIds.has(x[0])) d.areas = d.areas.concat([x]); });
      const tkIds = new Set(d.talks.map(x => x[0])); J.talks.forEach(x => { if (!tkIds.has(x[0])) { d.talks = d.talks.concat([x]); mark(x[3] || x[4]); } });
      Object.keys(J.cards).forEach(k => { if (!d.cards[k]) { d.cards[k] = J.cards[k]; J.cards[k].forEach(x => mark(x[1])); } });
      Object.keys(J.self).forEach(k => { if (!d.self[k]) { d.self[k] = J.self[k]; mark(J.self[k]); } });
      Object.keys(J.cond).forEach(k => { if (!d.cond[k]) d.cond[k] = J.cond[k]; });
      return d;
    });
  }
  ST_KIND = { event: '活動劇情', unit: '主線劇情', card: '卡片劇情', talk: '區域對話', self: '個人劇情', special: '特別劇情' };
  /* 劇本來源：2026-12 起 storage.sekai.best 的台服桶（sekai-tc-assets）已經沒有劇本（一律 404），以前台服使用者其實一直被退回日文原文。
     Moesekai 的素材站（storage.pjsk.moe）有台服與日服劇本，副檔名是 .json：台服先讀它，再試舊的台服桶，最後才是日文原文。 */
  stUrls(path) {
    const json = path.replace(/\.asset$/, '.json');
    if (this.SRV === 'jp') return [this.ASSET + '/' + path, 'https://storage.pjsk.moe/sekai-jp-assets/' + json];
    const tc = this.ASSET.replace('sekai-jp-assets', 'sekai-tc-assets');
    return ['https://storage.pjsk.moe/sekai-tw-assets/' + json, tc + '/' + path, this.ASSET + '/' + path];
  }
  /* 一話劇本在素材站的路徑（onStOpen 與台詞搜尋共用） */
  stPaths(k, d) {
    return k === 'event' ? ['event_story/' + d.abn + '/scenario/' + d.sid + '.asset']
      : k === 'unit' ? ['scenario/unitstory/' + d.abn + '/' + d.sid + '.asset']
      : k === 'card' ? ['character/member/' + d.abn + '/' + d.sid + '.asset']
      : k === 'talk' ? ['scenario/actionset/group' + d.abn + '/' + d.sid + '.asset'].concat(d.sid2 && d.sid2 !== d.sid ? ['scenario/actionset/group' + d.abn + '/' + d.sid2 + '.asset'] : [])
      : k === 'self' ? ['scenario/profile/' + d.sid + '.asset']
      : ['scenario/special/' + d.abn + '/' + d.sid + '.asset'];
  }
  stOpen(kind, title, sub, paths, voiceDir, extra) {
    this.stStopVoice();
    const urls = [].concat.apply([], paths.map(x => this.stUrls(x)));
    const rd = Object.assign({ kind, title, sub: sub || '', urls, paths, voiceBase: this.ASSET + '/' + voiceDir, lines: null, err: '' }, extra || {});
    this.setState({ rd, rdVoice: -1 }, () => this.stLoad(rd));
    if (rd.focus == null) { try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (e) {} }
    this.stMarkRead(paths.length ? (extra && extra.sid) || '' : '');
  }
  /* 已讀紀錄：讀過的劇本 sid 存在這台裝置（最多 3000 筆），列表打勾、活動卡寫已讀幾話 */
  stReadSet() {
    if (!this._stRead) { try { this._stRead = new Set(JSON.parse(localStorage.getItem('sekai-st-read') || '[]')); } catch (e) { this._stRead = new Set(); } }
    return this._stRead;
  }
  stMarkRead(sid) {
    if (!sid) return; const set = this.stReadSet(); if (set.has(sid)) return;
    set.add(sid); const arr = [...set].slice(-3000); this._stRead = new Set(arr);
    try { localStorage.setItem('sekai-st-read', JSON.stringify(arr)); } catch (e) {}
  }
  /* 打開列表裡的一話（列表點擊、搜尋結果、上一話／下一話共用） */
  stOpenRow(d, focus, navRows) {
    const k = d.kind, paths = this.stPaths(k, d);
    const voiceDir = k === 'card' ? 'sound/card_scenario/voice' : k === 'talk' ? 'sound/actionset/voice' : 'sound/scenario/voice';
    const rows = navRows || this._stNav || [], i = rows.findIndex(r => r.kind === k && String(r.sid) === String(d.sid));
    const fl = focus != null && focus !== '' && !isNaN(+focus) ? +focus : null, row = i >= 0 ? rows[i] : d;
    // 每一話都有自己的網址：活動寫第幾話（?stEvent=188&stEp=3），其他寫劇本 id；從台詞搜尋點進來再加 stL（第幾句）
    const ev = k === 'event' && this.state.stories ? (this.state.stories.events.find(e => e[4].some(x => x[2] === d.sid)) || null) : null, en = ev ? ev[4].find(x => x[2] === d.sid)[0] : 0;
    this.setState(ev ? { stEp: String(en), stL: fl == null ? -1 : fl, stEvent: ev[0] } : { stEp: String(d.sid || ''), stL: fl == null ? -1 : fl });
    this.stOpen(k, d.title || d.sid, d.sub || '', paths, voiceDir, { sid: d.sid, sid2: d.sid2 || row.sid2, abn: d.abn || row.abn, fut: !!(row.fut || d.fut || (this.SRV !== 'jp' && this._stJpSid && this._stJpSid.has(String(d.sid)))), focus: fl, nav: i >= 0 ? { rows, i } : null });
  }
  async stLoad(rd) {
    const tryFetch = async urls => {
      let last = '';
      for (const u of urls) {
        // .asset 的 content-type 是 octet-stream，自己 parse，不靠 r.json()
        // 加逾時：素材站卡住不回時以前整頁一直停在載入中，也輪不到下一個來源。內容不是物件（null、字串）也當格式不對，換下一個來源
        try { const r = await this.fetchT(u, {}, 15000); if (r.ok) { const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} if (!j || typeof j !== 'object') { last = '劇本格式非預期'; continue; } rd.got = u; return j; } last = 'HTTP ' + r.status; }
        catch (e) { last = e && /Timeout|Abort/.test(e.name || '') ? '連線逾時' : (e && e.message) || '抓取失敗'; }
      }
      throw new Error(last || '找不到劇本');
    };
    try {
      const [data, c2d, mobs] = await Promise.all([
        tryFetch(rd.urls),
        this._c2d ? this._c2d : this.dbGet('character2ds').then(x => (this._c2d = x)).catch(() => []),
        this._mobs ? this._mobs : this.dbGet('mobCharacters').then(x => (this._mobs = x)).catch(() => []),
      ]);
      if (this.state.rd !== rd) return;
      // 台服模式卻讀到日服桶：退回日文原文了，閱讀器頂端要講
      const jp = this.SRV !== 'jp' && /sekai-jp-assets/.test(rd.got || '');
      this.setState({ rd: Object.assign({}, rd, { lines: this.stParse(data, rd, c2d || [], mobs || []), jp }) });
      if (rd.focus != null) setTimeout(() => { try { const el = document.getElementById('rdl' + rd.focus); if (el) el.scrollIntoView({ block: 'center', behavior: this._smooth() }); } catch (e) {} }, 80);   // 從台詞搜尋點進來：捲到命中那一句
    } catch (e) {
      if (this.state.rd !== rd) return;
      this.setState({ rd: Object.assign({}, rd, { err: '劇本載入失敗（' + ((e && e.message) || '原因不明') + '）' }) });
    }
  }
  stParse(data, rd, c2d, mobs) {
    const byId = {}; c2d.forEach(c => { byId[c.id] = c; });
    const mobName = {}; mobs.forEach(m => { mobName[m.id] = m.name; });
    const bg = n => this.ASSET + '/scenario/background/' + n + '/' + n + '.webp';
    const lines = [];
    if (data.FirstBackground) lines.push({ t: 'bg', img: bg(data.FirstBackground) });
    const talks = data.TalkData || [], ses = data.SpecialEffectData || [];
    (data.Snippets || []).forEach(sn => {
      if (sn.Action === 1) {   // 對話
        const td = talks[sn.ReferenceIndex]; if (!td) return;
        const cid2 = (td.TalkCharacters && td.TalkCharacters[0] && td.TalkCharacters[0].Character2dId) || 0;
        const c = byId[cid2], gid = c && c.characterType === 'game_character' ? c.characterId : 0;
        const name = td.WindowDisplayName || (c ? (gid ? this.charName(gid) : (mobName[c.characterId] || '')) : '') || '？？？';
        const v = td.Voices && td.Voices[0] && td.Voices[0].VoiceId;
        lines.push({ t: 'talk', name, cid: gid, body: String(td.Body || '').replace(/\r/g, ''), color: gid ? (this.CHARA_COLOR[gid] || '#888') : '#8b93ac',
          voice: v ? rd.voiceBase + '/' + data.ScenarioId + '/' + v + '.mp3' : '' });
      } else if (sn.Action === 6) {   // 特效：只留換背景與字幕，其他（震動、淡入淡出）對閱讀沒有意義
        const se = ses[sn.ReferenceIndex]; if (!se) return;
        if (se.EffectType === 7 || se.EffectType === 17) lines.push({ t: 'bg', img: bg(se.StringValSub || se.StringVal) });
        else if ((se.EffectType === 8 || se.EffectType === 18 || se.EffectType === 24 || se.EffectType === 38) && se.StringVal) lines.push({ t: 'telop', text: se.StringVal });
      }
    });
    return lines;
  }
  stStopVoice() {
    const a = this._stA; this._stA = null;
    if (a) { try { a.pause(); a.src = ''; } catch (e) {} }
    if (this.state.rdVoice >= 0) this.setState({ rdVoice: -1 });
  }
  /* 服裝圖鑑（台服）：tools/build-costumes.py 產的 data/costumes.js */
  loadCostumes() {
    // 服裝圖鑑的程式（篩選、詳情）在 js/costumes.js，跟資料一起延後載入，不佔首屏
    return this.dbRun('costumes', async () => {
      const [m, js] = await Promise.all([import(scData('costumes.js')), this.cosView ? null : import('./js/costumes.js?v=38e685814f')]);
      if (js) Object.assign(this, js.cosMembers.call(this));
      return { rows: m.COSTUMES || [], colors: m.COS_COLORS || [] };
    });
  }
  /* 兌換所總覽：程式 js/exchanges.js＋資料 data/exchanges.js，進頁才載 */
  loadExchanges() {
    return this.dbRun('exch', async () => {
      const [m, js] = await Promise.all([import(scData('exchanges.js')), this.exView ? null : import('./js/exchanges.js?v=7b48d02800')]);
      if (js) Object.assign(this, js.exMembers.call(this));
      return { shops: m.EX_SHOPS || [], names: m.EX_NAMES || {} };
    });
  }
  /* 服裝表是台服的（Moesekai 台服服裝表）：縮圖先抓台服桶 —— 台服獨有／剛上的新衣服（cos8033、cos01079…）日服桶沒有，
     台服桶抽查全都有；台服桶也缺的由 js/sb-fallback.js 換鏡像（日服路徑 → pjsk.moe 台服），都沒有才顯示「縮圖尚未提供」 */
  cosImg(a) { return a ? (this.SRV === 'jp' ? this.ASSET : this.ASSET.replace('sekai-jp-assets', 'sekai-tc-assets')) + '/thumbnail/costume/' + a + '.webp' : ''; }
  /* 歌曲詮釋資料（data/song-meta.js，星圖頁也用）：作詞、編曲、發行日、MV、演唱版本，歌曲詳情用 */
  loadSongMeta() {
    if (this.state.songMeta || this._songMetaP) return this._songMetaP;
    this._songMetaP = import(scData('song-meta.js')).then(m => { this.setState({ songMeta: m.SONG_META || {} }); }).catch(() => { this._songMetaP = null; });
    return this._songMetaP;
  }
  loadFixtures() {
    return this.dbRun('fixtures', async () => {
      const m = await (this.SRV === 'jp' ? import(scData('fixtures-index-jp.js')) : import(scData('fixtures-index.js')));
      return { rows: m.FIXTURES || [], genres: m.FIX_GENRES || [], subs: m.FIX_SUBS || [], tags: m.FIX_TAGS || {}, mats: m.FIX_MATS || {} };
    });
  }
  /* 豆森活動（生日派對、百景競賽）：日曆、今日摘要、行事曆匯出用 */
  loadMsEvents() {
    return this.dbRun('msEvents', async () => { const m = await (this.SRV === 'jp' ? import(scData('mysekai-events-jp.js')) : import(scData('mysekai-events.js'))); return m.MS_EVENTS || []; });
  }
  msEventName(x) { return x.k === 'bday' ? (this.charShort(x.ch) || '#' + x.ch) + '的豆森生日派對' : '百景競賽「' + x.n + '」'; }
  /* 應援活動（supportEvents）：期程、火數×評價係數、個人／全體獎勵。日曆、摘要、.ics 與計算中心「應援活動」用 */
  loadSupportEvents() {
    return this.dbRun('supEvents', async () => { const m = await (this.SRV === 'jp' ? import(scData('support-events-jp.js')) : import(scData('support-events.js'))); return m.SUPPORT_EVENTS || []; });
  }
  /* 台服限定的排程（data/tw-extra.js，手動維護）：日服沒有的台服獨有活動，「日服加一年」的排程預測永遠不會出現，照官方公告手動加。
     日服模式不載；有歌曲追加、而且正在進行或兩天內開始，順便載歌曲索引（首頁今日摘要要用曲名） */
  loadTwExtra() {
    if (this.SRV === 'jp' || this.state.twExtra || this._twxP) return;
    this._twxP = import(scData('tw-extra.js')).then(m => {
      const P = t => Date.parse(t) || 0, now = Date.now();
      const l = (m.TW_EXTRA || []).map(x => Object.assign({}, x, { s: P(x.s), e: P(x.e), songs: (x.songs || []).map(z => [+z[0], P(z[1])]) })).filter(x => x.s && x.e);
      this.setState({ twExtra: l });
      if (l.some(x => x.songs.length && x.e > now && x.s - now < 2 * 86400000)) this.loadSongs();
    }).catch(() => { this._twxP = null; });
  }
  /* 第幾回用 n（依開始時間排序）：Haruki 的 6.4 master 重新編號，id 已經不等於回數。v2 是 6.4 新增的棋盤版 */
  supEventName(x) { return '第 ' + (x.n || x.id) + ' 回應援活動' + (x.v === 'v2' ? '（棋盤版）' : ''); }
  /* 日曆的四類補充：登入活動（limitedLoginBonuses）、角色生日（characterProfiles 的「8月11日」）；新曲用 songs.published、Live 用 lives-index */
  loadLoginBonus() {
    return this.dbRun('loginBonus', async () => { const l = await this.dbGet('limitedLoginBonuses'); return (l || []).map(x => ({ id: x.id, n: x.name || '登入活動', s: x.startAt || 0, e: x.endAt || 0 })).filter(x => x.s && x.e); });
  }
  loadCharProfiles() {
    return this.dbRun('charProfiles', async () => { const l = await this.dbGet('characterProfiles'); return (l || []).map(x => { const m = /(\d+)月(\d+)日/.exec(x.birthday || ''); return m ? { ch: x.characterId, m: +m[1], d: +m[2] } : null; }).filter(Boolean); });
  }
  /* 官方等級（含「+」，日服 v7.2.0 新制）：js/offlv.js＋data/official-levels-jp.js，打開開關、搜尋或等級篩選打了「+」才載。
     olvOn()＝這次要不要用官方等級（日服模式一律用，或開關開著，或搜尋／等級範圍有「+」）；還沒載好先照原等級，載好 olvV 加一重畫 */
  olvMod() {
    return this._olvP || (this._olvP = import(new URL('/js/offlv.js?v=b3373d08e9', location.origin).href).then(m => m.load().then(() => { this._olv = m; this.setState({ olvV: (this.state.olvV || 0) + 1 }); return m; }))
      .catch(e => { this._olvP = null; this.teleErr && this.teleErr('data official-levels-jp.js：' + ((e && e.message) || ''), 'dat'); }));
  }
  olvOn() { const s = this.state, w = !!(s.olv || this.SRV === 'jp' || /[+＋]/.test((s.sq || '') + s.slv0 + s.slv1)); if (w && !this._olv) this.olvMod(); return w && !!this._olv; }
  /* 定數的顯示：一律無條件進位到小數一位（表上偶有兩位小數的值，四捨五入會把 32.45 顯示成比實際低的 32.4／32.5 不一致） */
  cst1(v) { return (Math.ceil(+v * 10 - 1e-6) / 10).toFixed(1); }
  /* 難易度表定數給人看的寫法：作者的寫法（l 欄，官方 n+ 等級的「32+ Ⅶ♯」）；沒有 l 就是一位小數加細分記號（34.9♯）。
     記號跟著資料的 marks 欄（v35 起 ♯／𝄪，之前 +／++）。𝄪（U+1D12A）不少裝置的字型沒有，畫不出來就改寫成兩個 ♯ */
  apDs() {
    if (this._apDs == null) {
      try { const x = document.createElement('canvas').getContext('2d'); x.font = '700 16px sans-serif'; const w = t => x.measureText(t).width, a = w('\uD834\uDD2A'), b = w('\uD834\uDDFF'), c = w('\uD834\uDEFF'); this._apDs = !(a === b && b === c); }   // 後兩個是沒有指派的碼位：寬度都一樣＝缺字方塊
      catch (e) { this._apDs = true; }
    }
    return this._apDs;
  }
  apLab(c, M) {
    M = M || ['+', '++']; const p = c.p || 0, t = c.l || this.cst1(c.c) + (p ? M[p - 1] || '' : '');
    return t.indexOf('\uD834\uDD2A') >= 0 && !this.apDs() ? t.replace(/\uD834\uDD2A/g, M[0] + M[0]) : t;
  }
  /* B30 定數表（data/b30-consts.js 是 window 全域腳本，不是 module）：歌曲詳情各難度顯示定數 */
  loadConsts() {
    /* 以前失敗就把 consts 設成 {}（上面的判斷當成載好了），而且沒看 r.ok：一次斷線或 404 頁之後，定數與中文譯名整個工作階段都不會再載。
       現在失敗不寫 state（不觸發重畫），30 秒後才允許再試：歌曲詳情的 render 路徑也會呼叫這裡，不能每次重畫都重抓 */
    if (this.state.consts || this._constsP || Date.now() - (this._constsBad || 0) < 30000) return;
    this._constsP = this.fetchT(scData('b30-consts.js'), {}, 20000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(txt => {
      const m = /B30_CONSTS\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(txt.trim()); const o = m ? JSON.parse(m[1]) : null; const map = {};
      if (!o || !Array.isArray(o.charts)) throw new Error('format');
      // 順便記下：推估的定數（e=1，同 B30 的「推估」標籤）、中文譯名（tc，已轉繁體；歌曲清單切「中文譯名」時用）、
      // 給人看的寫法（lab：帶細分記號或作者的 n+ 寫法的才記，其餘照 cst1）、資料來源（表名、連結、製作者：作者要求三樣都標）
      const est = {}, tc = {}, lab = {};
      o.charts.forEach(c => { if (!c) return; const k = c.id + ':' + c.d; map[k] = c.c; if (c.e) est[k] = 1; if (c.tc) tc[c.id] = c.tc; if (c.l || c.p) lab[k] = this.apLab(c, o.marks); });
      this.setState({ consts: map, constsMeta: { est, tc, lab, src: o.source || '', url: /^https:\/\/docs\.google\.com\//.test(o.url || '') ? o.url : '', by: o.author || '' } });
    }).catch(() => { this._constsP = null; this._constsBad = Date.now(); });
  }
  /* 日曆的「全部／卡池／活動」：回傳要關掉的類型；calPresetOf＝目前的開關跟哪一段一樣（都不一樣＝自訂，回空字串） */
  calPreset(v) {
    const o = {}, isPool = t => /池$/.test(t[0]);
    if (v === 'gacha') this.TONES.forEach(t => { if (!isPool(t)) o[t[2]] = 1; });
    else if (v === 'event') this.TONES.forEach(t => { if (isPool(t) || t[0] === '其他') o[t[2]] = 1; });
    return o;
  }
  calPresetOf() { const k = o => Object.keys(o).sort().join(), c = k(this.state.calOff || {}); return ['all', 'gacha', 'event'].find(v => k(this.calPreset(v)) === c) || ''; }
  calOn(label) { return !(this.state.calOff || {})[label]; }
  /* 手機的分段榜線與分析中心小字：這一段近 3 小時平均每小時增加多少。只用實測快照，下列情形回 null（畫面不顯示）：
     已結算、最後一筆是 2 小時前、離 3 小時前最近的那一筆跨距不在 1.8～4.5 小時、沒有增加。測試 tests/border-order.mjs */
  bdSpeed(evId, rank, end, now) {
    if (now >= end) return null;
    const H = 3600000, R = this._snapRec; let l = this.snapList(evId), a = null, b = null;
    if (R && R.id === evId && R.v.length) l = R.v.concat(l).sort((x, y) => x[0] - y[0]);   // 近 4.5 小時的公用快照＋整期時序與本機快照
    for (let i = l.length - 1; i >= 0; i--) {
      const f = (l[i][1] || []).find(x => x[0] === rank), t = l[i][0];
      if (!f || f[1] == null) continue;
      if (!b) { if (now - t > 2 * H) return null; b = [t, f[1]]; continue; }
      const h = (b[0] - t) / H;
      if (h > 4.5) break;
      if (h >= 1.8 && (!a || Math.abs(h - 3) < Math.abs(a[0] - 3))) a = [h, f[1]];
    }
    return a && b[1] > a[1] ? (b[1] - a[1]) / a[0] : null;
  }
  /* 「+3.2萬/h」；1 千～1 萬寫成 0.6萬，跟同一欄其他列同單位。沒有值回空字串 */
  bdSpeedT(rank) {
    const ck = this.eventClock(), v = ck ? this.bdSpeed(ck.id, rank, ck.en, ck.now) : null, L = this.state.lang;
    return !v ? '' : '+' + (v >= 1e3 && v < 1e4 && L !== 'en' ? '0.' + Math.floor(v / 1e3) + (L === 'ja' ? '万' : '萬') + '/h' : this.short(v, '/h'));
  }
  /* 指定時窗的實測時速：拿離「現在－N 小時」最近的快照當基準；跨距不到六成就不算 */
  snapSpeedWin(evId, rank, hours) {
    const l = this.snapList(evId); if (l.length < 2) return null;
    const at = s => { const f = (s[1] || []).find(x => x[0] === rank); return f ? f[1] : null; };
    const b = l[l.length - 1], aScore = at(b); if (aScore == null) return null;
    const target = b[0] - hours * 3600000; let best = null;
    for (const x of l) { if (x === b || at(x) == null) continue; if (best === null || Math.abs(x[0] - target) < Math.abs(best[0] - target)) best = x; }
    if (!best) return null;
    const h = (b[0] - best[0]) / 3600000; if (h < hours * 0.6) return null;
    return { speed: (aScore - at(best)) / h, hours: h };
  }
  loadMst() {
    return this.dbRun('mst', async () => { const [m, js] = await Promise.all([this.SRV === 'jp' ? import(scData('mysekai-talks-index-jp.js')) : import(scData('mysekai-talks-index.js')), this.mstVals ? null : import('./js/mstalk.js?v=c69e647e10')]); if (js) Object.assign(this, js.mstMembers.call(this)); return { rows: m.MST_TALKS || [], names: m.MST_NAMES || {} }; });
  }
  /* ---------- Haruki 工具箱 OAuth 匯入 ----------
     流程照 Uni PJSK Viewer 與 33Kit 的公開 client：授權碼＋PKCE，token 只存在這台瀏覽器（localStorage）。
     Haruki 工具箱不對其他網站開 CORS，所以授權頁之外的呼叫（換 token、撤銷、讀資料）都經自家 Worker 的
     /haruki/oauth/* 原樣轉送，Worker 不記錄也不保存。client id 由 /haruki/config 提供，沒設就不顯示入口。
     匯入寫進站上原本的四份本機紀錄：收集率持有卡、專精／技能等級、B30 成績、豆森對話與家具。 */
  HK_TOK_KEY = 'sekai-haruki-oauth';
  HK_PEND_KEY = 'sekai-haruki-pending';
  HK_LAST_KEY = 'sekai-haruki-last';
  hkRedirect() { return location.origin + '/app.html'; }
  hkB64(bytes) { let s = ''; bytes.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  hkRand(n) { const b = new Uint8Array(n || 32); crypto.getRandomValues(b); return this.hkB64(b); }
  async hkBoot() {
    let tok = null, last = null;
    try { tok = JSON.parse(localStorage.getItem(this.HK_TOK_KEY) || 'null'); } catch (e) {}
    try { last = JSON.parse(localStorage.getItem(this.HK_LAST_KEY) || 'null'); } catch (e) {}
    this.setState({ hkTok: tok, hkLast: last });
    // 一開站就在帳號頁且已連結：查一次「讓機器人讀取」的狀態（go('account') 若比這裡先跑會錯過）
    if (tok && this.state.page === 'account' && !this.state.hkGrant) this.hkGrantLoad().catch(() => {});
    const q = new URLSearchParams(location.search);
    let pend = null; try { pend = JSON.parse(sessionStorage.getItem(this.HK_PEND_KEY) || 'null'); } catch (e) {}
    if (pend && (q.get('code') || q.get('error'))) {
      // 先把 code／state 從網址拿掉：重新整理或分享網址都不該再送一次
      try { const u = new URL(location.href); ['code', 'state', 'error', 'error_description', 'iss'].forEach(k => u.searchParams.delete(k)); u.searchParams.set('page', 'account'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) {}
      this.go('account', { silent: true });
      await this.hkLoadCfg();
      try { await this.hkFinish(q, pend); } catch (e) { this.setState({ hkBusy: false, hkMsg: '授權失敗：' + ((e && e.message) || e) }); }
    }
  }
  async hkLoadCfg() {
    /* 以前 Worker 一時連不上（或回 5xx）就把「沒有 client」的空設定存成 hkCfg，整個工作階段都顯示「站方還沒拿到 OAuth client」、
       換 token 也一律失敗。現在失敗的設定帶 fail 時間，30 秒後下一次呼叫會重抓；同時間的呼叫共用同一個請求；加逾時 */
    const c0 = this.state.hkCfg;
    if (c0 && !(c0.fail && Date.now() - c0.fail > 30000)) return c0;
    if (this._hkCfgP) return this._hkCfgP;
    return (this._hkCfgP = (async () => {
      let cfg;
      try {
        const r = await this.fetchT(this.GAMES_API + '/haruki/config', {}, 10000);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const c = await r.json();
        cfg = { base: (c && c.oauth && c.oauth.base) || 'https://toolbox-api-direct.haruki.seiunx.com', clientId: (c && c.oauth && c.oauth.clientId) || '', scopes: (c && c.oauth && Array.isArray(c.oauth.scopes) && c.oauth.scopes) || ['offline_access', 'game-data:read'], apiToken: !!(c && c.api && c.api.token) };
      } catch (e) { cfg = { base: '', clientId: '', scopes: [], fail: Date.now() }; }
      this.setState({ hkCfg: cfg }); return cfg;
    })().finally(() => { this._hkCfgP = null; }));
  }
  async hkStart() {
    const cfg = await this.hkLoadCfg();
    if (!cfg.clientId) { this.setState({ hkMsg: cfg.fail ? '連不上站方伺服器，請稍後再試。' : '站方還沒拿到 Haruki 的 OAuth client，暫時不能連結。' }); return; }
    const state = this.hkRand(24), verifier = this.hkRand(32);
    const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    try { sessionStorage.setItem(this.HK_PEND_KEY, JSON.stringify({ state, verifier, at: Date.now() })); } catch (e) {}
    const u = new URL('/api/oauth2/authorize', cfg.base);
    u.searchParams.set('response_type', 'code'); u.searchParams.set('client_id', cfg.clientId);
    u.searchParams.set('redirect_uri', this.hkRedirect()); u.searchParams.set('scope', cfg.scopes.join(' '));
    u.searchParams.set('state', state); u.searchParams.set('code_challenge', this.hkB64(new Uint8Array(dig))); u.searchParams.set('code_challenge_method', 'S256');
    location.assign(u.toString());
  }
  hkSaveTok(p, prev) {
    const t = { access: p.access_token || (prev && prev.access) || '', refresh: p.refresh_token || (prev && prev.refresh) || '', scope: p.scope || (prev && prev.scope) || '',
      exp: typeof p.expires_in === 'number' ? Date.now() + p.expires_in * 1000 : ((prev && prev.exp) || 0) };
    try { localStorage.setItem(this.HK_TOK_KEY, JSON.stringify(t)); } catch (e) {}
    this.setState({ hkTok: t }); return t;
  }
  async hkTokenReq(body) {
    const cfg = await this.hkLoadCfg();
    // 以下 Haruki 相關的請求都加逾時：連線卡住不回時 hkBusy／hkGrantBusy 以前永遠是 true，按鈕整個工作階段都按不了
    // 30 秒：要比 Worker 等上游的 20 秒長。以前兩邊一樣，Worker 剛換完 token 瀏覽器就放棄，手上的 refresh token 已經作廢，下次換發就被當成連結失效
    const r = await this.fetchT(this.GAMES_API + '/haruki/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ client_id: cfg.clientId }, body)).toString() }, 30000);
    let p = null; try { p = await r.json(); } catch (e) {}
    if (!r.ok) { const err = new Error((p && (p.error_description || p.message)) || ('HTTP ' + r.status)); err.code = p && p.error; throw err; }
    return p || {};
  }
  async hkFinish(q, pend) {
    try { sessionStorage.removeItem(this.HK_PEND_KEY); } catch (e) {}
    if (q.get('error')) throw new Error(q.get('error_description') || q.get('error'));
    if (!q.get('state') || q.get('state') !== pend.state) throw new Error('state 對不上，請重新連結一次');
    // 對方文件 §11：state 只能用一次（上面已從 sessionStorage 刪掉）且要有期限；超過 15 分鐘就請使用者重來
    if (!pend.at || Date.now() - pend.at > 15 * 60000) throw new Error('授權逾時，請重新連結一次');
    this.setState({ hkBusy: true, hkMsg: '換取授權中…' });
    const p = await this.hkTokenReq({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: this.hkRedirect(), code_verifier: pend.verifier });
    this.hkSaveTok(p, null);
    this.setState({ hkBusy: false, hkMsg: '已連結 Haruki，開始匯入…', hkGrant: null });
    this.hkGrantLoad().catch(() => {});
    await this.hkImport();
  }
  async hkAccess(force) {
    const t = this.state.hkTok;
    if (!t || (!t.access && !t.refresh)) throw new Error('還沒連結 Haruki');
    if (!force && t.access && (!t.exp || Date.now() < t.exp - 30000)) return t.access;
    if (!t.refresh) { this.hkForget(); throw new Error('授權過期，請重新連結'); }
    /* 同時間只換一次：匯入與「機器人讀取狀態」常一起跑，以前各自拿同一個 refresh token 去換，
       對方換發後舊的作廢，慢的那個收到 invalid_grant 就把剛換好的連結整個清掉 */
    return this._hkRefP || (this._hkRefP = this.hkTokenReq({ grant_type: 'refresh_token', refresh_token: t.refresh })
      .then(p => this.hkSaveTok(p, t).access, e => { if (e.code === 'invalid_grant' || e.code === 'invalid_token') this.hkForget(); throw e; })
      .finally(() => { this._hkRefP = null; }));
  }
  async hkGet(path, big) {
    const go = async tok => this.fetchT(this.GAMES_API + '/haruki/oauth/' + path.replace(/^\/api\/oauth2\//, ''), { headers: { Authorization: 'Bearer ' + tok } }, 45000);   // suite 常有好幾 MB，逾時放寬
    let r = await go(await this.hkAccess());
    if (r.status === 401 && this.state.hkTok && this.state.hkTok.refresh) r = await go(await this.hkAccess(true));
    // big：16 位以上的數字（玩家 ID）先包成字串再 parse，不然 JSON.parse 會丟精度（綁定清單用）
    let p = null; try { p = big ? JSON.parse((await r.text()).replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"')) : await r.json(); } catch (e) {}
    if (!r.ok) throw new Error((p && (p.error_description || p.message)) || ('HTTP ' + r.status));
    return p && p.updatedData !== undefined ? p.updatedData : p;
  }
  /* 工具箱公開 API（玩家在工具箱把帳號設成「允許公開 API」就不必登入）：經 Worker 轉送，404＝沒上傳或沒公開 */
  async hkPublic(kind, uid, srv) {
    const r = await this.fetchT(this.GAMES_API + '/haruki/public/' + (srv === 'jp' ? 'jp' : 'tw') + '/' + kind + '/' + encodeURIComponent(uid), {}, 45000);
    let p = null; try { p = await r.json(); } catch (e) {}
    if (!r.ok) { const err = new Error(r.status === 404 ? 'not_public' : ((p && (p.message || p.error)) || ('HTTP ' + r.status))); err.status = r.status; throw err; }
    return p && p.updatedData !== undefined ? p.updatedData : p;
  }
  /* 輸入框收 Player ID 或整段工具箱網址（網址裡最後一串 6～20 位數字就是 ID） */
  hkUidFrom(text) { const m = String(text || '').match(/\d{6,20}/g); return m ? m[m.length - 1] : ''; }
  /* 要匯入哪個台服帳號：授權有 bindings:read 就問 Haruki 綁了哪些，否則用站上填的 Player ID */
  async hkTargetUid() {
    const t = this.state.hkTok || {};
    if (/\bbindings:read\b/.test(t.scope || '')) {
      try {
        const list = await this.hkGet('/api/oauth2/user/bindings', true);
        // 工具箱只讓「已驗證」的綁定讀遊戲資料（對方文件 §7.3）：已驗證的排前面
        const tw = (Array.isArray(list) ? list : []).filter(b => String(b.server || b.region || '').toLowerCase() === this.SRV)
          .sort((x, y) => (y.verified ? 1 : 0) - (x.verified ? 1 : 0)).map(b => String(b.userId || b.user_id || b.gameUserId || '')).filter(Boolean);
        if (tw.length) return tw.includes(String(this.state.pid)) ? String(this.state.pid) : tw[0];
      } catch (e) {}
    }
    return String(this.state.pid || this.state.hkUid || '').trim();
  }
  /* 台服客戶端會把六張表（userMusicResults、userCharacterMissionV2Statuses 等）送成欄式 compact 格式：
     { __ENUM__: {欄: [字典]}, 欄: [值…] }，存在 compactXxx 或原鍵底下。Haruki 讀取時通常已展開成列，
     這裡照 Haruki-Toolbox-Backend 的 nuverserestore 規則再保險展開一次（列數取最短的欄）。純函式。 */
  hkExpandCompact(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const en = (v.__ENUM__ && typeof v.__ENUM__ === 'object') ? v.__ENUM__ : {};
    const cols = Object.keys(v).filter(k => k !== '__ENUM__' && Array.isArray(v[k]));
    if (!cols.length) return [];
    const n = Math.min.apply(null, cols.map(k => v[k].length));
    const rows = [];
    for (let i = 0; i < n; i++) {
      const r = {};
      cols.forEach(k => { const x = v[k][i], d = en[k]; r[k] = Array.isArray(d) && x != null && Number.isInteger(+x) && d[+x] !== undefined ? d[+x] : x; });
      rows.push(r);
    }
    return rows;
  }
  hkNormalize(suite, uid) {
    if (!suite || typeof suite !== 'object') return suite;
    /* Haruki 的公開 API 與 OAuth 只回管理員允許的鍵（預設清單沒有 userGamedata：裡面有金幣、水晶等），
       組卡引擎卻要它。補一份最小的：玩家 ID、目前隊伍（userDecks 第一隊）、userProfile 裡有的等級與暱稱。 */
    if (!suite.userGamedata || typeof suite.userGamedata !== 'object') {
      const pf = suite.userProfile || {}, d0 = (suite.userDecks || [])[0] || {};
      suite.userGamedata = { userId: uid || pf.userId || 0, deck: +d0.deckId || 1, rank: +pf.rank || 0, name: pf.name || '', exp: 0, totalExp: 0, coin: 0, virtualCoin: 0, customProfileId: 0 };
    }
    Object.keys(suite).forEach(k => {
      if (/^compact[A-Z]/.test(k)) {
        const row = k.charAt(7).toLowerCase() + k.slice(8);
        if (!Array.isArray(suite[row]) || !suite[row].length) suite[row] = this.hkExpandCompact(suite[k]);
        delete suite[k];
      } else if (/^user[A-Z]/.test(k) && suite[k] && typeof suite[k] === 'object' && !Array.isArray(suite[k]) && suite[k].__ENUM__) suite[k] = this.hkExpandCompact(suite[k]);
    });
    return suite;
  }
  /* 純函式：Haruki 的 suite／mysekai → 站上四份紀錄要寫的內容（抽出來方便測試） */
  hkParse(suite, mysekai, bpMap) {
    const cards = (suite && suite.userCards) || [];
    const own = cards.map(c => +c.cardId).filter(n => n > 0);
    const lv = {}; cards.forEach(c => { if (c.cardId) lv[c.cardId] = [+c.masterRank || 0, Math.max(1, +c.skillLevel || 1)]; });
    const marks = {}, D = { expert: 'e', master: 'm', append: 'a' };
    const put = (mid, diff, res) => {
      const k = D[diff]; if (!k || !mid) return;
      const m = res === 'full_perfect' ? 2 : res === 'full_combo' ? 1 : 0;
      if (m > (marks[k + mid] || 0)) marks[k + mid] = m;
    };
    ((suite && suite.userMusicResults) || []).forEach(r => put(r.musicId, r.musicDifficultyType || r.musicDifficulty, r.playResult || (r.fullPerfectFlg ? 'full_perfect' : r.fullComboFlg ? 'full_combo' : '')));
    ((suite && suite.userMusics) || []).forEach(m => (m.userMusicDifficultyStatuses || []).forEach(st => (st.userMusicResults || []).forEach(r =>
      put(m.musicId, st.musicDifficulty || st.musicDifficultyType, r.playResult || (r.fullPerfectFlg ? 'full_perfect' : r.fullComboFlg ? 'full_combo' : '')))));
    const talks = {}; ((suite && suite.userMysekaiCharacterTalks) || []).forEach(t => { const id = +(t.mysekaiCharacterTalkId || t.characterTalkId); if (id > 0 && t.isRead) talks[id] = 1; });
    const fix = {}; const bps = (mysekai && mysekai.updatedResources && mysekai.updatedResources.userMysekaiBlueprints) || (mysekai && mysekai.userMysekaiBlueprints) || [];
    bps.forEach(b => { const f = bpMap && bpMap[+(b.mysekaiBlueprintId || b.blueprintId)]; if (f) fix[f] = 1; });
    const g = (suite && (suite.userGamedata || suite.user)) || {};
    return { own, lv, marks, talks, fix, name: g.name || '', rank: g.rank || 0, hasMysekai: !!bps.length };
  }
  async hkImport(mode) {
    if (this.state.hkBusy) return;
    const pub = mode === 'public';
    const jp = this.SRV === 'jp', sv = jp ? '日服' : '台服';
    const uid = pub ? this.hkUidFrom(this.state.hkUid || (jp ? '' : this.state.pid)) : await this.hkTargetUid();
    if (!/^\d{6,20}$/.test(uid)) { this.setState({ hkMsg: pub ? '先填你的' + sv + ' 玩家 ID，或貼上工具箱的網址。' : '先在上面填你的' + sv + ' 玩家 ID（或在 Haruki 綁定' + sv + '帳號），再按匯入。' }); return; }
    this.setState({ hkBusy: true, hkMsg: '向 Haruki 讀取' + sv + ' ' + uid + ' 的遊戲資料…' });
    try {
      const suite = this.hkNormalize(pub ? await this.hkPublic('suite', uid, this.SRV) : await this.hkGet('/api/oauth2/game-data/' + this.SRV + '/suite/' + uid), uid);
      // 回 200 但內容不是物件（空的、被中途的頁面取代）：以前日服丟出看不懂的 TypeError，台服則照樣「匯入完成」並把收集率清成 0 張
      if (!suite || typeof suite !== 'object' || Array.isArray(suite)) throw new Error('Haruki 回傳的資料格式非預期');
      let mys = null, bpMap = null;
      if (jp) {
        /* 日服：整份只給 Haruki 專區用（另存一格，不蓋台服那份）。收集率、專精、B30、豆森與 Player ID 都是台服的紀錄，不動。 */
        try { mys = pub ? await this.hkPublic('mysekai', uid, 'jp') : await this.hkGet('/api/oauth2/game-data/jp/mysekai/' + uid); } catch (e) {}
        const g = suite.userGamedata || suite.user || {};
        await this.hkSuitePut(uid, suite, mys, g.name || '', g.rank || 0);
        this.setState({ hkBusy: false, hkMsg: '已匯入日服資料（只用在 Haruki 專區；台服的收集率、B30 與豆森紀錄不受影響）' });
        this._toast('已從 Haruki 匯入日服帳號 ' + (g.name || uid), 3000);
        return;
      }
      try {
        mys = pub ? await this.hkPublic('mysekai', uid) : await this.hkGet('/api/oauth2/game-data/tw/mysekai/' + uid);
        const bp = await this.dbGet('mysekaiBlueprints').catch(() => []);
        bpMap = {}; (bp || []).forEach(b => { if (b.mysekaiCraftType === 'mysekai_fixture') bpMap[b.id] = b.craftTargetId; });
      } catch (e) {}
      const r = this.hkParse(suite, mys, bpMap);
      // 0. 整份留一份給 Haruki 專區與其他頁帶入用（存失敗不影響下面的匯入）
      await this.hkSuitePut(uid, suite, mys, r.name, r.rank).catch(() => {});
      // 1. 收集率：遊戲裡有的就是全部，直接取代；舊的留一份，按「還原」可退回
      // 一張卡都沒有＝這份資料沒帶 userCards（Haruki 只回管理員允許的鍵），不是「玩家沒有卡」：不動原本的勾選
      if (r.own.length) {
        try { localStorage.setItem(this.CARD_KEY + '-prev', localStorage.getItem(this.CARD_KEY) || ''); } catch (e) {}
        this._own = new Set(r.own); this.ownSave();
      }
      // 2. 專精／技能等級：以遊戲為準覆寫這些卡
      const lv = this.lvAll(); Object.keys(r.lv).forEach(k => { lv[k] = r.lv[k]; }); this.lvSave();
      // 3. B30：只往上升（FC→AP），不把手動標過的降下來
      let marks = {}; try { marks = JSON.parse(localStorage.getItem('sekai-b30-marks') || '{}') || {}; } catch (e) {}
      let up = 0; Object.keys(r.marks).forEach(k => { if ((marks[k] | 0) < r.marks[k]) { marks[k] = r.marks[k]; up++; } });
      try { localStorage.setItem('sekai-b30-marks', JSON.stringify(marks)); } catch (e) {}
      try { if (typeof B30Maker !== 'undefined' && B30Maker._loaded) { B30Maker.marks = marks; B30Maker.render(); } } catch (e) {}
      // 4. 豆森：看過的對話、有藍圖的家具，聯集
      const done = Object.assign({}, this.state.mstDone || {}, r.talks), fx = Object.assign({}, this.state.mstOwn || {}, r.fix);
      this.mstSave('mstDone', 'sekai-mst-done', done); this.mstSave('mstOwn', 'sekai-mst-own', fx);
      // 5. 其他頁的自動帶入：還沒綁 Player ID 就綁這個帳號（首頁、排名、B30 查詢都用它）；B30 顯示名稱沒填就用遊戲暱稱
      if (!this.state.pid) { this.setState({ pid: uid }); try { localStorage.setItem('sekai-app-pid', uid); } catch (e) {} this.loadPlayer(uid); }
      try { if (r.name && !localStorage.getItem('sekai-b30-name')) localStorage.setItem('sekai-b30-name', r.name); } catch (e) {}
      // 6. 活動試算的「目前活動P」：進行中那期在 userEvents 有分數就帶入
      let evPt = null;
      try {
        const evs = await this.tdbJson('events.json'), now = Date.now();
        const run = (evs || []).find(e => e.startAt <= now && now <= e.aggregateAt);
        const ue = run && (suite.userEvents || []).find(x => +x.eventId === run.id);
        if (ue && +ue.eventPoint > 0) { evPt = +ue.eventPoint; this.setState({ cur: evPt }); try { localStorage.setItem('sekai-app-cur', String(evPt)); } catch (e) {} }
      } catch (e) {}
      const ap = Object.values(r.marks).filter(v => v === 2).length, fc = Object.values(r.marks).filter(v => v === 1).length;
      const last = { at: Date.now(), uid, name: r.name, rank: r.rank, cards: r.own.length, lv: Object.keys(r.lv).length, ap, fc, up, talks: Object.keys(r.talks).length, fix: Object.keys(r.fix).length, mys: r.hasMysekai, evPt };
      try { localStorage.setItem(this.HK_LAST_KEY, JSON.stringify(last)); } catch (e) {}
      this.setState({ hkBusy: false, hkLast: last, hkMsg: '匯入完成' });
      this._toast('已從 Haruki 匯入 ' + r.own.length + ' 張卡與 ' + (ap + fc) + ' 個 FC／AP', 3000);
    } catch (e) {
      const why = (e && e.message) === 'not_public'
        ? 'Haruki 找不到這個帳號的公開資料：請確認已在工具箱上傳過，並在工具箱把這個帳號的 Suite 設成「允許公開 API」（MySekai 選填）。'
        : '匯入失敗：' + ((e && e.message) || e) + '（若是 404，請先到 Haruki 工具箱上傳一次遊戲資料）';
      this.setState({ hkBusy: false, hkMsg: why });
    }
  }
  /* ---------- 讓菜根機器人也能讀取 ----------
     連結 Haruki 之後可再按「允許機器人讀取」：把手上的 refresh／access 交給自家 Worker 加密保存（/haruki/grant），
     Discord 的 /豆森 與 QQ 的 烤森 就能經 Worker 讀這個玩家上傳到 Haruki 的存檔，不必在 Haruki 打開公開 API。
     Worker 會先用同一個 token 向 Haruki 確認這個帳號真的綁著該台服 uid。Worker 回 503 = 站方沒開通，整個區塊不顯示。 */
  hkGrantBody(tok, uid, nowMs) {
    const t = tok || {}, now = nowMs == null ? Date.now() : nowMs;
    const left = t.exp ? Math.floor((t.exp - now) / 1000) : 0;
    const b = { uid: String(uid || ''), refresh_token: t.refresh || '' };
    if (t.access && left > 60) { b.access_token = t.access; b.expires_in = left; }
    if (t.scope) b.scope = t.scope;
    return b;
  }
  async hkGrantReq(method, path, body) {
    // 同 hkTokenReq：等 30 秒，比 Worker 的 20 秒上游逾時長，免得授權其實已經存好、這邊卻先放棄而顯示「授權失敗」
    const go = async tok => this.fetchT(this.GAMES_API + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + tok }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined }, 30000);
    let r = await go(await this.hkAccess());
    if (r.status === 401 && this.state.hkTok && this.state.hkTok.refresh) r = await go(await this.hkAccess(true));
    let p = null; try { p = await r.json(); } catch (e) {}
    return { status: r.status, ok: r.ok, p: p || {} };
  }
  async hkGrantLoad() {
    if (!this.state.hkTok || this.state.hkGrantBusy) return;
    this.setState({ hkGrantBusy: true });
    try {
      const uid = await this.hkTargetUid();
      if (!/^\d{6,20}$/.test(uid)) { this.setState({ hkGrant: { granted: false, nouid: true }, hkGrantBusy: false }); return; }
      const r = await this.hkGrantReq('GET', '/haruki/grant/' + uid);
      if (r.status === 503) { this.setState({ hkGrant: { off: true }, hkGrantBusy: false }); return; }
      this.setState({ hkGrant: r.ok ? { granted: !!r.p.granted, since: r.p.since || 0, uid } : { granted: false, uid, err: r.p.error_description || r.p.error || ('HTTP ' + r.status) }, hkGrantBusy: false });
    } catch (e) { this.setState({ hkGrant: { granted: false, err: (e && e.message) || String(e) }, hkGrantBusy: false }); }
  }
  async hkGrantSet() {
    if (!this.state.hkTok || this.state.hkGrantBusy) return;
    this.setState({ hkGrantBusy: true, hkMsg: '' });
    try {
      const uid = await this.hkTargetUid();
      if (!/^\d{6,20}$/.test(uid)) { this.setState({ hkGrantBusy: false, hkMsg: '先在上方填你的台服玩家 ID（或在 Haruki 綁定台服帳號），才知道要授權哪個帳號。' }); return; }
      await this.hkAccess();   // 先確定 token 是最新的（過期會先換），交給 Worker 的才不會馬上失效
      const r = await this.hkGrantReq('POST', '/haruki/grant', this.hkGrantBody(this.state.hkTok, uid));
      if (r.status === 503) { this.setState({ hkGrant: { off: true }, hkGrantBusy: false }); return; }
      if (!r.ok) {
        const why = r.p.error === 'uid_not_bound' ? '你的 Haruki 帳號沒有綁定（並驗證）台服 ' + uid + '，請先到 Haruki 工具箱綁定這個遊戲帳號再試。' : '授權失敗：' + (r.p.error_description || r.p.error || ('HTTP ' + r.status));
        this.setState({ hkGrantBusy: false, hkMsg: why }); return;
      }
      this.setState({ hkGrant: { granted: true, since: r.p.since || Math.floor(Date.now() / 1000), uid }, hkGrantBusy: false, hkMsg: '已允許菜根機器人讀取 ' + uid + ' 的 Haruki 存檔。機器人端記得用 /成員 綁定id（Discord）或 /绑定（QQ）綁同一個玩家 ID。' });
    } catch (e) { this.setState({ hkGrantBusy: false, hkMsg: '授權失敗：' + ((e && e.message) || e) }); }
  }
  async hkGrantRevoke(quiet) {
    const g = this.state.hkGrant;
    if (!g || !g.granted || !g.uid) return;
    this.setState({ hkGrantBusy: true });
    // 以前不管 Worker 有沒有收到都寫「已撤銷」：斷線或 5xx 時機器人其實還讀得到。沒成功就照實說並留著狀態（404＝本來就沒有，算成功）；解除連結時（quiet）照舊
    let bad = '';
    try { const r = await this.hkGrantReq('DELETE', '/haruki/grant/' + g.uid); if (!r.ok && r.status !== 404) bad = r.p.error_description || r.p.error || ('HTTP ' + r.status); } catch (e) { bad = e && /Timeout|Abort/.test(e.name || '') ? '連線逾時' : (e && e.message) || String(e); }   // 逾時不要把瀏覽器的英文原文貼出來
    if (bad && !quiet) { this.setState({ hkGrantBusy: false, hkMsg: '撤銷失敗：' + bad + '，請稍後再試。' }); return; }
    this.setState({ hkGrant: { granted: false, uid: g.uid }, hkGrantBusy: false, hkMsg: quiet ? this.state.hkMsg : '已撤銷，菜根機器人不再能讀取你的 Haruki 存檔。' });
  }
  hkForget() { try { localStorage.removeItem(this.HK_TOK_KEY); } catch (e) {} this.setState({ hkTok: null, hkGrant: null }); }
  /* 整份 suite 另存 IndexedDB（常有好幾 MB，localStorage 放不下）：Haruki 專區的組卡、角色等級，
     以及其他頁「從 Haruki 帶入」都讀這份。只存在這台瀏覽器，專區可一鍵清除。 */
  HK_IDB = 'sekai-haruki';
  hkIdb(mode, fn) {
    return new Promise((resolve, reject) => {
      let req; try { req = indexedDB.open(this.HK_IDB, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => { try { req.result.createObjectStore('kv'); } catch (e) {} };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result; let out;
        try {
          const tx = db.transaction('kv', mode), r = fn(tx.objectStore('kv'));
          if (r) r.onsuccess = () => { out = r.result; };
          tx.oncomplete = () => { db.close(); resolve(out); };
          tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        } catch (e) { db.close(); reject(e); }
      };
    });
  }
  /* 日服另存在 suite-jp／meta-jp：兩服的資料各一格，切伺服器不會互相覆蓋 */
  hkKey(k) { return this.SRV === 'jp' ? k + '-jp' : k; }
  hkSuiteMeta() { return this.hkIdb('readonly', st => st.get(this.hkKey('meta'))); }
  hkSuiteGet() { return this.hkIdb('readonly', st => st.get(this.hkKey('suite'))); }
  hkSuiteClear() { return this.hkIdb('readwrite', st => { st.delete(this.hkKey('suite')); return st.delete(this.hkKey('meta')); }); }   // 只清目前伺服器那一份
  hkSuitePut(uid, suite, mys, name, rank) {
    let up = +((suite && (suite.upload_time || suite.uploadTime)) || 0); if (up && up < 1e12) up *= 1000;
    const meta = { uid, at: Date.now(), name: name || '', rank: rank || 0, upload: up || 0, mys: !!mys };
    return this.hkIdb('readwrite', st => { st.put({ uid, at: meta.at, suite, mys: mys || null }, this.hkKey('suite')); return st.put(meta, this.hkKey('meta')); })
      .then(() => { this.setState({ hzMeta: meta }); if (this.hzAfterImport) this.hzAfterImport(); return meta; });
  }
  async hkDisconnect() {
    const t = this.state.hkTok, cfg = this.state.hkCfg;
    if (this.state.hkGrant && this.state.hkGrant.granted) { try { await this.hkGrantRevoke(true); } catch (e) {} }
    if (t && cfg && cfg.clientId) { try { await this.fetchT(this.GAMES_API + '/haruki/oauth/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh || t.access, token_type_hint: t.refresh ? 'refresh_token' : 'access_token', client_id: cfg.clientId }).toString() }, 15000); } catch (e) {} }
    this.hkForget(); this.setState({ hkMsg: '已解除連結；匯入過的資料留在這台裝置上。' });
  }
  hkUndoCards() {
    let prev = null; try { prev = localStorage.getItem(this.CARD_KEY + '-prev'); } catch (e) {}
    if (prev == null) { this.setState({ hkMsg: '沒有可以還原的收集率紀錄。' }); return; }
    this.ownFromCode(prev); this.ownSave(); try { localStorage.removeItem(this.CARD_KEY + '-prev'); } catch (e) {}
    this.setState({ hkMsg: '收集率已還原成匯入前的勾選。' });
  }
  /* 勾選／擁有紀錄只存這台裝置（可用備份匯出）。 */
  mstSave(key, ls, obj) { this.setState({ [key]: obj }); try { localStorage.setItem(ls, JSON.stringify(obj)); } catch (e) {} }
  /* 各索引檔的產生日期（data/data-built.js，排程每天寫），圖鑑頁角落顯示「資料 9/18」 */
  loadBuilt() {
    if (this.state.built || this._builtP) return;
    this._builtP = (this.SRV === 'jp' ? import(scData('data-built-jp.js')) : import(scData('data-built.js'))).then(m => this.setState({ built: m.BUILT || {} })).catch(() => this.setState({ built: {} }));
  }
  /* 活動總覽用：master 的 eventCards（活動 id、卡片 id、加成 %），全站只抓一次 */
  loadEventCards() {
    if (this.state.evCards || this._evCardsP) return;
    this._evCardsP = this.dbGet('eventCards').then(list => this.setState({ evCards: (list || []).map(x => [x.eventId, x.cardId, x.bonusRate, x.leaderBonusRate || 0]) })).catch(() => this.setState({ evCards: [] }));
    // 6.0 規則表（結局章節）:四張小表一起抓;沒有就空陣列
    const small = n => this.dbGet(n).catch(() => []);
    // 6.4（WL3）多一張 eventTotalPowerLimits：總合力上限
    Promise.all([small('eventCardBonusLimits'), small('eventSkillScoreUpLimits'), small('eventHonorBonuses'), small('eventMysekaiFixtureGameCharacterPerformanceBonusLimits'), small('eventTotalPowerLimits')])
      .then(([lim, sk, hon, fx, tp]) => this.setState({ evRulesAll: { lim: lim || [], sk: sk || [], hon: hon || [], fx: fx || [], tp: tp || [] } })).catch(() => this.setState({ evRulesAll: { lim: [], sk: [], hon: [], fx: [], tp: [] } }));
  }
  /* 活動總覽頁的畫面資料：倒數等 hero 值在 renderVals 本來就算好，這裡只補榜線、卡池、加分卡、劇情 */
  evVals(s) {
    if (s.page !== 'event') return {};
    const ev = this.eventOf(s.live), id = ev.id != null ? String(ev.id) : '';
    const out = { evHas: !!id, evNoData: !id && !s.liveLoad && !s.liveErr, evLiveErr: !id && !s.liveLoad && !!s.liveErr, evLoading: !id && !!s.liveLoad };
    let ba = null; try { ba = this.borderAnalysis(); } catch (e) {}
    /* 結算後：表頭改「最終榜線」，每段標官方或結算前快照（settleFill），不再顯示預測與時速 */
    const endMs = new Date(ev.aggregate_at || ev.closed_at || 0).getTime(), ended = !!(endMs && Date.now() >= endMs), snapAt = (s.borders && s.borders._settle) || 0;
    const tiers = ended ? this.bordersOf(s.borders, true).map(t => Object.assign({}, (ba && ba.rows.find(r => r.rank === t.rank)) || {}, t))
      : ba ? ba.rows : this.bordersOf(s.borders).map(t => ({ rank: t.rank, score: t.score }));
    const want = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const hm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    out.evTierHead = ended ? '最終榜線' : '榜線與終線預測'; out.evColNow = ended ? '最終' : '現在'; out.evColProj = ended ? '來源' : '預測終線';
    out.evTiers = tiers.filter(t => want.includes(t.rank)).map(t => ({
      t: this.tier(t.rank), score: t.wait ? '—' : this.short(t.score),
      proj: ended ? (t.wait ? '等待官方公布' : t.snapAt ? '快照 ' + hm(t.snapAt) : '官方') : t.proj != null ? this.short(t.proj) : '—',
      range: !ended && (t.lo != null && t.hi != null) ? this.short(t.lo) + '～' + this.short(t.hi) : '',
      gap: t.gap != null ? (t.gap > 0 ? '差 ' + this.short(t.gap) : '領先 ' + this.short(-t.gap)) : '',
      gapFg: (t.gap != null && t.gap > 0) ? 'var(--lim-fg)' : 'var(--accent-deep)' }));
    out.evHasTiers = out.evTiers.length > 0; out.evNoTiers = !out.evHasTiers;
    out.evTierCols = s.pid ? 'auto 1fr 1fr auto' : 'auto 1fr 1fr';   // 沒綁定時不留一整欄空白的「我」
    { const et = (s.evType || {})[id], T = this.DV_EV_TYPES[et]; out.evTypeN = T ? T[0] : ''; out.evTypeBg = T ? T[1] : ''; out.evTypeFg = T ? this.fgOn(T[1]) : '#fff'; }
    out.evPredNote = ended ? (snapAt > 0 ? '結算前最後快照（{0}），官方終線公布後更新'.replace('{0}', hm(snapAt)) : snapAt ? '結算前的快照還沒載到，官方終線公布後更新' : '官方公布的最終榜線')
      : ba ? (ba.useModel ? '終線預測：速率剖面模型' + this.accErrNote() : '終線預測：實測時速線性外推') : '';
    // 時速／日速籤：我（前百有 API 的 1h/3h/24h 統計）與 T1000／T5000（快照差分）
    const spd = [], meRow = s.pid ? this.ranksOf(s.live).find(r => this.sameUid(r.uid, s.pid)) : null;
    if (meRow && !ended) { const st = meRow.stats || {}; [['h1', '近 1 小時', 1], ['h3', '近 3 小時', 3], ['h24', '日速（24 小時）', 24]].forEach(([k, l, hrs]) => { const o = st[k]; if (!o) return;
      const v = o.speed != null ? o.speed : (o.count != null && o.average != null ? o.count * o.average / hrs : null);
      if (v != null) spd.push({ l: '我 · ' + l, v: this.short(v, '/h'), sub: o.count != null ? o.count + ' 場' : '' }); }); }
    if (ev.id && !ended) [1000, 5000].forEach(rk => [1, 24].forEach(h => { const r = this.snapSpeedWin(ev.id, rk, h); if (r) spd.push({ l: this.tier(rk) + ' · ' + (h === 24 ? '日速' : '近 1 小時'), v: this.short(r.speed, '/h'), sub: '實測 ' + r.hours.toFixed(1) + 'h' }); }));
    out.evSpeed = spd; out.evHasSpeed = spd.length > 0;
    const gs = (s.gachas || []).filter(g => id && String(g.eid) === id).map(g => this.gpCard(g, ''));
    out.evGachas = gs; out.evHasGachas = gs.length > 0; out.evNoGachas = !gs.length;
    const cards = s.rateCards || [], byId = {}; cards.forEach(r => { byId[r[0]] = r; });
    const bonus = (s.evCards || []).filter(x => String(x[0]) === id);
    // 這期的加成屬性與角色（活動資料同一份），列在加成卡最上面；活動商店卡也照這份標
    const row = this.eiRows().find(e => String(e.id) === id), shop = {}; out.evHasAttr = out.evHasChars = false;
    if (row) {
      row.cards.forEach(c => { if (c[8]) shop[c[0]] = 1; });
      const A = this.SM_ATTR[row.attr]; Object.assign(out, this.evChars(row));
      out.evHasAttr = !!A; out.evAttr = A ? A[0] : ''; out.evAttrIc = this.attrIc(row.attr); out.evHasChars = out.eiChars.length > 0;
    }
    out.evBonus = bonus.map(x => { const r = byId[x[1]]; return r ? { id: r[0], name: r[7], img: this.cardImg(r[8], r[2]), rate: +x[2] || x[3] ? '+' + (+x[2] || 0) + '%' + (x[3] ? '（隊長+' + x[3] + '）' : '') : shop[x[1]] ? '商店卡' : '+0%', rateT: this.evBonusTxt(x[2]), ch: this.chS(r[1]) || '', rateN: +x[2] || 0 } : null; }).filter(Boolean).sort((a, b) => b.rateN - a.rateN).slice(0, 40);
    out.evHasBonus = out.evBonus.length > 0; out.evBonusLoad = !s.evCards || !cards.length;
    out.evNoBonus = !out.evBonusLoad && !out.evHasBonus; out.evNoBonusT = row && !row.cards.length && Date.now() >= row.s ? '這期沒有新的活動卡。' : '這期還沒有加成卡資料。';
    // 6.0 規則（結局章節）:有規則表才顯示。技能上限照表：台服 300＝+200%（等於不設限）、日服 240
    const R = s.evRulesAll || null, eid = +id;
    out.evRulesText = '';
    if (R) {
      const L = R.lim.find(x => x.eventId === eid), S = R.sk.find(x => x.eventId === eid), F = R.fx.find(x => x.eventId === eid), H = R.hon.filter(x => x.eventId === eid), P = (R.tp || []).find(x => x.eventId === eid);
      const t = [];
      if (P && P.upperTotalPower) t.push('總合力上限 ' + this.n(P.upperTotalPower) + '（超過不計分）');
      if (L) t.push('特效卡只計前 ' + L.memberCountLimit + ' 張');
      if (bonus.some(x => x[3])) t.push('當期卡當隊長另 +' + Math.max.apply(null, bonus.map(x => x[3] || 0)) + '%');
      if (H.length) t.push('持有指定稱號且該角色當隊長 +' + Math.max.apply(null, H.map(x => x.bonusRate || 0)) + '%（' + H.length + ' 種稱號）');
      if (S) { const cap = this.skillCapOf(S); t.push('單張卡技能效果上限 ＋' + cap + '%' + (cap >= 160 ? '（高過任何一張卡，等於不設限）' : '')); }
      if (F) t.push('豆森玩偶加成上限 ' + (F.bonusRateLimit / 10) + '%');
      if (L || S || F || H.length || P) out.evRulesText = (P && !(L || S || F || H.length) ? 'WL3 規則：' : '結局章節規則：') + t.join('、') + '。WL 後排加成頁與進階計算已照這些規則試算。';
    }
    const st = (s.stories && s.stories.events) ? s.stories.events.find(e => String(e[0]) === id) : null;
    out.evHasStory = !!st; out.evStoryN = st ? st[4].length + ' 話' : ''; out.evStoryOutline = st ? (st[3] || '') : '';
    out.evStoryPatch = JSON.stringify({ stTab: 'event', stEvent: +id, dbq: '' });
    out.evMoyuPatch = JSON.stringify({ ctab: 'moyu' });
    /* 我的名次：沒有數字的格子不列；查不到帳號時只留狀態那一行 */
    { const pd = s.pdata || {}, bad = /^(查無此 ID|目前無法查詢|本期排名查不到)/.test(s.pNote || '');
      out.evPidRetry = !!s.pid && /^目前無法查詢/.test(s.pNote || '');
      out.evPidMsg = !s.pid || bad ? '' : pd.name && pd.myRank == null && !pd.jpNotTracked && this.SRV !== 'jp' ? (this.mySeenText() || '目前未進前 100，沒有分數與時速資料。') : '';
      out.evStatsOn = !!s.pid && !bad; }
    out.evRateSeedN = ((s.pdata || {}).seenCards || []).length;
    return out;
  }
  /* 素材縮圖：台服獨有的素材（id ≥ 1000：通行證交換券、派對徽章、回響點數、劇場版交換幣…）日服素材庫與兩個鏡像都沒有圖
     （2026/12 逐一確認 404），以前三個來源各撞一次 404 後留一個空框；直接給統一的素材佔位圖。其他的照舊，載不到由 js/sb-fallback.js 換鏡像、最後一樣換佔位圖 */
  MAT_PH = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%238b93ac' fill-opacity='.16'/%3E%3Cg transform='translate(20 20)' fill='none' stroke='%238b93ac' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='4' width='18' height='16' rx='2'/%3E%3Ccircle cx='9' cy='10' r='1.8'/%3E%3Cpath d='M21 16l-5-5-9 9M3 3l18 18'/%3E%3C/g%3E%3C/svg%3E";   // 跟 js/sb-fallback.js 的全站佔位圖同一張
  matImg(id) { return +id >= 1000 ? this.MAT_PH : this.ASSET + '/thumbnail/material/material' + id + '.webp'; }
  /* 台服 master 自己混進的簡體字（「回响点数」「[欢迎回来]★4成员自选」）：讀進來就換成正體，英日詞典也用正體當鍵（tools/build-i18n-official.py 同一張表） */
  TC_FIX = [['回响点数', '回響點數'], ['欢迎回来', '歡迎回來'], ['成员自选', '成員自選']];
  tcFix(t) { t = String(t || ''); this.TC_FIX.forEach(([a, b]) => { if (t.includes(a)) t = t.split(a).join(b); }); return t; }
  loadMats() {
    return this.dbRun('mats', async () => {
      const [a, b] = await Promise.all([this.dbGet('materials'), this.dbGet('mysekaiMaterials')]);
      const rows = (a || []).map(x => ({ id: 'm' + x.id, name: this.tcFix(x.name), desc: this.tcFix(x.flavorText), type: x.materialType || 'common',
        img: +x.id >= 1000 ? '' : this.matImg(x.id), seq: x.seq || x.id }))   // 台服獨有的沒有圖：格子顯示素材名首字
        .concat((b || []).map(x => ({ id: 'k' + x.id, name: x.name || '', desc: x.description || '', type: 'mysekai',
          rarity: +String(x.mysekaiMaterialRarityType || '').replace(/\D/g, '') || 0,
          img: this.ASSET + '/mysekai/thumbnail/material/' + x.iconAssetbundleName + '.webp', seq: 1e6 + (x.seq || x.id) })));
      // 常用養成素材（碎片、寶石、心願碎片與純結晶）→ MySekai → 其他 → 票券（官方排序前段與卡片券）→ 沒有圖的
      const rk = x => x.type === 'mysekai' ? 1 : !x.img ? 4 : (x.seq < 10000 || x.type === 'card_ticket') ? 3 : x.seq < 10300 ? 0 : 2;
      rows.sort((x, y) => rk(x) - rk(y) || x.seq - y.seq);
      return rows;
    });
  }
  loadComics() {
    return this.dbRun('comics', async () => {
      const t = await this.dbGet('tips');
      return (t || []).filter(x => x.assetbundleName).map(x => ({ id: x.id, title: x.title || '', abn: x.assetbundleName, rank: x.fromUserRank || 0 })).sort((x, y) => y.id - x.id);
    });
  }
  loadOst() {
    return this.dbRun('ost', async () => {
      const [tr, cat, evs, ei] = await Promise.all([this.dbGet('musicSoundTracks'), this.dbGet('musicSoundTrackCategories'), this.dbGet('events').catch(() => []),
        import(scData(this.SRV === 'jp' ? 'event-info-jp.js' : 'event-info.js')).then(m => m.EVENT_INFO).catch(() => null)]);
      const cats = (cat || []).map(c => ({ id: c.id, name: this.OST_CAT[c.name] || c.name }));
      const catN = {}; cats.forEach(c => { catN[c.id] = c.name; });
      /* 每首都是播放器吃得下的「歌」：abn 用 ost:<id>（播放器用 _ostUrl 對回 mp3），jkt 直接放封面網址，composer 放分類（鎖定畫面的副標） */
      const mk = (id, title, catId, url, cover, extra) => { const abn = 'ost:' + id; this._ostUrl[abn] = url; return Object.assign({ id, title, cat: catId, url, abn, jkt: cover, composer: catN[catId] || '' }, extra || {}); };
      const rows = (tr || []).slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map(x => mk(x.id, x.title || '', x.musicSoundTrackCategoryId || 0,
        this.ASSET + '/' + String(x.assetbundleName || '').replace(/^\/+/, '') + '/' + x.assetbundleFileName + '.mp3', this.ostCover(x.musicSoundTrackCategoryId || 0, catN[x.musicSoundTrackCategoryId] || '')));
      /* 活動 BGM：每期活動畫面的背景音樂（events 的 bgmAssetbundleName → event/<活動>/bgm/<活動>_top.mp3）。
         遊戲的原聲帶列表沒有收，這裡另外加一類；只列已經開始的活動，新的在前。台服獨有的檔在 tc 桶，播放失敗時自動換桶（ostToggle） */
      const now = Date.now();
      /* 活動的團體：加成角色（event-info 的第 13 欄 [[角色, 團]]）扣掉虛擬歌手後只有一個團 → 那個團（箱活）；只有虛擬歌手 → VS；其他 → 混活 */
      const unitOf = {};
      ((ei && ei.ev) || []).forEach(r => { const us = new Set((r[12] || []).map(x => x[1]).filter(u => u && u !== 'vs')); unitOf[r[0]] = us.size === 1 ? [...us][0] : us.size ? 'mix' : ((r[12] || []).length ? 'vs' : ''); });
      catN[this.OST_EV] = '活動 BGM';
      const ev = (evs || []).filter(e => e && e.bgmAssetbundleName && (e.startAt || 0) <= now).sort((a, b) => b.id - a.id).map(e => mk(this.OST_EV + e.id, e.name || ('#' + e.id), this.OST_EV,
        this.ASSET + '/' + String(e.bgmAssetbundleName).replace(/^\/+/, '') + '.mp3',
        e.assetbundleName ? this.ASSET + '/home/banner/' + e.assetbundleName + '/' + e.assetbundleName + '.webp' : this.ostCover(this.OST_EV, '活動 BGM'),
        { evId: e.id, unit: unitOf[e.id] || '' }));
      if (ev.length) cats.push({ id: this.OST_EV, name: '活動 BGM' });
      return { rows: rows.concat(ev), cats };
    });
  }
  loadLives() {
    return this.dbRun('lives', async () => { const m = await (this.SRV === 'jp' ? import(scData('lives-index-jp.js')) : import(scData('lives-index.js'))); this._liveGroups = m.LIVE_GROUPS || []; return m.LIVES || []; });
  }
  loadNews() {
    if (this._newsP) return this._newsP;
    return (this._newsP = this._loadNews().finally(() => { this._newsP = null; }));
  }
  _loadNews() {
    return this.dbRun('news', async () => {
      const u = await this.dbGet('userInformations');
      return (u || []).map(x => ({ id: x.id, title: x.title || '', tag: x.informationTag || 'information', type: x.informationType || 'normal',
        url: /^https?:/.test(x.path || '') ? x.path : x.path ? 'https://production-web.sekai.colorfulpalette.org/' + x.path.replace(/^\/+/, '') : '',   // 日服 internal 是相對路徑，開遊戲內同一個公告頁
        s: x.startAt || 0, e: x.endAt || 0 })).filter(x => x.title).sort((x, y) => (y.s - x.s) || (y.id - x.id));
    });
  }
  OST_EV = 100000;   // 活動 BGM 的分類 id 與曲目 id 起點（避開遊戲原聲帶的 id）
  _ostUrl = {};      // 'ost:<id>' → mp3 網址（播放器的 _newAudio 用）
  /* 原聲帶分類沒有封面圖（素材站沒有 jacket_s_soundtrack_*）：用團體代表色畫一張 SVG 封面 */
  ostCover(catId, name) {
    this._ostCv = this._ostCv || {};
    if (this._ostCv[catId]) return this._ostCv[catId];
    const C = { 1: ['#4455dd', '#ee1166'], 2: ['#33ccbb', '#1f8f86'], 3: ['#4455dd', '#2a347f'], 4: ['#88dd44', '#4f8f1f'], 5: ['#ee1166', '#8a0b3d'], 6: ['#ff9900', '#b35c00'], 7: ['#884499', '#4b2357'] };
    const [a, b] = C[catId] || ['#5a6b8c', '#27324a'];
    const esc = t => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs>'
      + '<rect width="200" height="200" fill="url(#g)"/><circle cx="150" cy="58" r="74" fill="#fff" opacity=".08"/><circle cx="40" cy="170" r="60" fill="#000" opacity=".12"/>'
      + '<path d="M86 64v58a16 16 0 1 1-8-14V58l52-10v52a16 16 0 1 1-8-14V58z" fill="#fff" opacity=".9" transform="translate(-4 6) scale(.92)"/>'
      + '<text x="16" y="186" font-family="system-ui,-apple-system,sans-serif" font-size="15" font-weight="700" fill="#fff" opacity=".92">' + esc(name || 'BGM') + '</text></svg>';
    return (this._ostCv[catId] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }

  OST_CAT = { 'ユニット総合': '團體綜合', 'バチャシン': 'VS', 'レオニ': 'Leo/need', 'モモジャン': 'MMJ', 'ビビバス': 'VBS', 'ワンダショ': 'WxS', 'ニーゴ': '25時', 'ゲーム内': '遊戲內', 'マイセカイ': 'MySekai', 'シナリオ': '劇情', 'ライブ': 'Live', 'バーチャルライブ': '虛擬 Live', 'ガチャ': '卡池', 'その他': '其他', 'コラボ': '聯動' };
  dbDate(ms, withTime) {
    if (!ms) return '';
    const d = new Date(ms), z = n => String(n).padStart(2, '0');
    return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + (withTime ? ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) : '');
  }
  /* 名稱旁邊放圖（團徽、角色頭像、素材、稀有度、技能／活動類型、難度）：邏輯在 js/nameic.js，開站後才載；載好前照舊只有文字。
     同時載 js/gx.js：六團遊戲元素＋防複製 */
  _nameIcons(o) {
    if (this._nicM) return this._nicM.decorate(this, o);
    if (!this._nicP) import('./js/gx.min.js?v=0ded13ff0a').then(m => m.boot && m.boot(this)).catch(() => {}), this._nicP = import('./js/nameic.js?v=acbc1800c8').then(m => { this._nicM = m; this.setState({ nicV: 1 }); }).catch(() => {});
    return o;
  }
  charShort(cid) {
    if (!this._charShort) {
      this._charShort = {};
      Object.keys(this.CHARA_ID || {}).forEach(k => { const v = this.CHARA_ID[k]; if (!this._charShort[v] || k.length < this._charShort[v].length) this._charShort[v] = k; });
    }
    return this._charShort[cid] || '';
  }
  /* 搜尋字是不是在指這位角色：中文全名與短名、日文名、羅馬拼音與圈內簡稱（英數字從頭比，不然「an」會中 kanade）。q 是 zq() 過的 */
  chHit(cid, q) {
    const C = this._chW || (this._chW = {});
    const w = C[cid] || (C[cid] = [this.charShort(cid), this.CH_TW[cid], this.CH_JA[cid], this.CH_JA_S[cid]].concat(Object.keys(this.CHARA_ID).filter(k => this.CHARA_ID[k] === cid), Object.keys(this.Q_CHAR).filter(k => this.Q_CHAR[k] === cid)).filter(Boolean));
    const en = /^[ -~]+$/.test(q);
    return w.some(x => { const k = this.zk(x); return en ? k.indexOf(q) === 0 : k.includes(q); });
  }
  /* 圖鑑類分頁的畫面資料：只算目前這一頁的，其他頁回空物件，renderVals 不會因為多七頁而變慢。
     每頁的流程都一樣：拿快取 → 套篩選 → 套搜尋 → 只切前 dbN 筆 → 詳情視窗（dbPick）從同一份資料組出來。 */
  /* 家具縮圖：牆壁／地板是貼圖而不是模型，縮圖放在 surface_appearance 底下 */
  fixImg(r) {
    return r[2] === 7 ? this.ASSET + '/mysekai/thumbnail/surface_appearance/' + r[6] + '/tex_' + r[6] + '_wall_appearance_1.png'
      : r[2] === 8 ? this.ASSET + '/mysekai/thumbnail/surface_appearance/' + r[6] + '/tex_' + r[6] + '_floor_appearance_1.png'
      : this.ASSET + '/mysekai/thumbnail/fixture/' + r[6] + '_1.webp';   // 同路徑有 webp（3 KB）與 png（19 KB），實測 2026-09-17
  }

  /* ---------- 小遊戲：猜角色／猜封面 ----------
     兩個遊戲共用一顆引擎（qz）：十題一局，每題看一小塊圖猜答案，三次猜錯或超時算失敗；
     分數 = 1000 × 難度倍率 × 時間係數（越快越高，最低 0.5）× (1 − 0.3 × 猜錯次數)。
     圖用 CSS background 裁切（不進 canvas，不必管 CORS）；極限難度再隨機加濾鏡／翻轉。 */
  QZ_DIFF = { easy: ['簡單', 0.55, 0.8], normal: ['普通', 0.38, 1], hard: ['困難', 0.26, 1.5], extreme: ['極限', 0.17, 2.2] };
  /* eventSkillScoreUpLimits 的一列 → 單張卡技能效果上限（＋N%），沒有資料回 null。
     master 兩期的寫法不同：日服第 180 期 240（含本體 100% 的倍率，＝+140%）、第 218 期 140（技能效果本身，＝+140%）。
     現在的技能最低也有 +100%，「200 以下當倍率」會把每張卡都砍到 +100% 以下，跟官方「一部スコアUPスキル」對不上，所以 200 是分界。 */
  skillCapOf(row) { const v = row ? +row.scoreUpRateLimit : 0; return v ? (v > 200 ? v - 100 : v) : null; }
  /* 日服模式的人名：「日文原名／台服譯名」（伺服器彈窗與設定頁切換，存 sekai-jpnm；預設日文原名）。
     charName（全名）、chS（膠囊用簡稱）照這個設定，chAlt 是另一種寫法（放 title，滑鼠移上去看）。台服模式一律台服譯名，跟以前一樣。
     以前日服模式首頁寫「小豆沢こはね」、加成卡參考與卡片篩選寫「心羽」（charShort 只有台服簡稱），同一頁兩種寫法。 */
  // 名單用 | 分隔：tools/build-i18n.py 不會把整串當成要翻譯的字串
  JPNM = (() => { try { return localStorage.getItem('sekai-jpnm') === 'tw' ? 'tw' : 'ja'; } catch (e) { return 'ja'; } })();
  CH_JA = '-|星乃一歌|天馬咲希|望月穂波|日野森志歩|花里みのり|桐谷遥|桃井愛莉|日野森雫|小豆沢こはね|白石杏|東雲彰人|青柳冬弥|天馬司|鳳えむ|草薙寧々|神代類|宵崎奏|朝比奈まふゆ|東雲絵名|暁山瑞希|初音ミク|鏡音リン|鏡音レン|巡音ルカ|MEIKO|KAITO'.split('|');
  CH_JA_S = '-|一歌|咲希|穂波|志歩|みのり|遥|愛莉|雫|こはね|杏|彰人|冬弥|司|えむ|寧々|類|奏|まふゆ|絵名|瑞希|ミク|リン|レン|ルカ|MEIKO|KAITO'.split('|');
  CH_TW = '-|星乃一歌|天馬咲希|望月穗波|日野森志步|花里實乃理|桐谷遙|桃井愛莉|日野森雫|小豆澤心羽|白石杏|東雲彰人|青柳冬彌|天馬司|鳳笑夢|草薙寧寧|神代類|宵崎奏|朝比奈真冬|東雲繪名|曉山瑞希|初音未來|鏡音鈴|鏡音連|巡音流歌|MEIKO|KAITO'.split('|');
  charName(cid) {
    if (this.SRV === 'jp' && cid > 0 && this.CH_TW[cid]) return (this.JPNM === 'tw' ? this.CH_TW : this.CH_JA)[cid];
    const c = (this.state.rateChars || []).find(x => x[0] === cid); return c ? c[1] : (cid > 0 && this.CH_TW[cid] ? this.CH_TW[cid] : '#' + cid);   // 卡片資料還沒載到（或載不到）時用內建的名字，不要顯示成 #22
  }
  /* 活動卡的加成說法（首頁日服現況、活動總覽、活動資料頁共用）：bonusRate 是「卡面額外」的 %，角色＋屬性加成另計；
     0 的卡（活動商店卡）只是沒有卡面額外，角色／屬性符合照樣加——以前寫「無加成」，看起來像帶了沒用 */
  evBonusTxt(r) { return +r ? '卡面額外 +' + r + '%' : '無卡面額外（角色／屬性照算）'; }
  chS(cid) { return this.SRV === 'jp' && this.JPNM !== 'tw' ? this.CH_JA_S[cid] || '' : this.charShort(cid); }
  chAlt(cid) { return this.SRV === 'jp' && cid > 0 ? (this.JPNM === 'tw' ? this.CH_JA : this.CH_TW)[cid] || '' : ''; }
  chTip(cid) { const a = this.chAlt(cid); return this.charName(cid) + (a ? '（' + a + '）' : ''); }
  setJpNm(v) { this.JPNM = v === 'tw' ? 'tw' : 'ja'; try { localStorage.setItem('sekai-jpnm', this.JPNM); } catch (e) {} this.setState({ jpNm: this.JPNM }); }

  /* ===== 豆森生日派對（慶典之花）：流程、露水計算、加成卡與累計獎勵 =====
     資料：tools/build-bday-party.py → data/bday-party(-jp).js（期間、露水與花、加成卡、每朵 pt、累計獎勵箱都從 master 來）。
     露水本身的掉落量（雙葉、一般採集、LIVE）伺服器才知道，頁面上標社群實測。
     常數、bpView、文字攻略與常見問題都搬到 js/bdayparty.js（進頁才載）。 */
  loadBday() {
    if (this.state.bpOwn == null) { let o = {}; try { o = JSON.parse(localStorage.getItem(this.bpKey()) || '{}') || {}; } catch (e) {} this.setState({ bpOwn: o }); }
    // 畫面與計算（bpView、文字攻略、常見問題）在 js/bdayparty.js，進頁才載，不佔首屏的 app.min.js
    if (!this.bpView && !this._bpModP) this._bpModP = import('./js/bdayparty.js?v=c4d1ec9ab3').then(js => { Object.assign(this, js.bpMembers.call(this)); this.setState({}); }).catch(() => { this._bpModP = null; this.setState({ dbErr: '生日派對頁的程式載入失敗，重新整理再試一次' }); });
    return this.dbRun('bday', async () => (await (this.SRV === 'jp' ? import(scData('bday-party-jp.js')) : import(scData('bday-party.js')))).BDAY || null);
  }
  bpKey() { return 'sekai-bp-own' + (this.SRV === 'jp' ? '-jp' : ''); }
  cardById(id) {
    const rows = this.state.rateCards || [];
    if (this._cbN !== rows.length) { this._cbN = rows.length; this._cb = {}; rows.forEach(c => { this._cb[c[0]] = c; }); }
    return this._cb[id] || null;
  }
  /* ===== 月卡玩偶（原生頁；資料是 sekai-data.js 的 DOLLS，每天由 tools/sync-dolls.py 同步） ===== */
  _chip(v, n, sel) { const on = v === sel; return { v, n, on, bd: on ? 'var(--accent)' : 'var(--border)', bg: on ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card)', fg: on ? 'var(--accent-deep)' : 'var(--text-2)' }; }
  /* 豆森娃的台服月份固定比日服晚 9 個月；表格第 6 輪曾填錯年份（日服 2027/02 寫成台服 2026/11），
     同一個月就有兩列被標「本月」。這裡一律用日服月份推回台服，再照台服月份排好 */
  fixDolls(list) {
    const m9 = jp => { const p = /^(\d{4})\/(\d{2})$/.exec(jp || ''); if (!p) return ''; const k = +p[1] * 12 + (+p[2] - 1) + 9; return Math.floor(k / 12) + '/' + String(k % 12 + 1).padStart(2, '0'); };
    return list.map(d => { const tw = m9(d.jp); return tw && tw !== d.tw ? Object.assign({}, d, { tw }) : d; }).sort((x, y) => (x.tw || '').localeCompare(y.tw || ''));
  }
  dollsView() {
    const s = this.state, f = s.dollF || 'all', all = s.dolls || [];
    // 「本月」用台服時間（UTC+8）判斷，不看裝置時區（月初那幾小時海外使用者會差一個月）
    const now = new Date(Date.now() + 8 * 3600000), cur = now.getUTCFullYear() + '/' + String(now.getUTCMonth() + 1).padStart(2, '0');
    // CFES 與初始衣裝拆成兩顆籤（以前選 CFES 也會列出初始衣裝）
    const rows = all.filter(d => f === 'all' ? true : f === 'CFES' ? d.type === 'CFES' : f === 'init' ? d.type === '初始衣裝' : f === '普限' ? d.type === '普限' : d.round === +f);
    const TYPE = { CFES: ['CFES 彩色祭', this.txt('#9d62d8')], '初始衣裝': ['初始衣裝', this.txt('#4d8ef5')], '普限': ['普通限定', this.txt('#ff6ba0')] };
    const hasInit = all.some(d => d.type === '初始衣裝');
    // 選中樣式跟全站籤一致（實心 cta），on 給 aria-pressed
    const chips = [['all', '全部'], ['CFES', 'CFES'], hasInit ? ['init', '初始衣裝'] : null, ['普限', '普限'], ['1', '普限 輪 1'], ['2', '普限 輪 2'], ['3', '普限 輪 3'], ['4', '普限 輪 4']].filter(Boolean)
      .map(([v, n]) => { const on = v === f; return { v, n, on, bd: on ? 'var(--cta)' : 'var(--border)', bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)' }; });
    return {
      dollChips: chips, dollEmpty: !all.length && !s.dollErr, dollErr: !all.length ? (s.dollErr || '') : '', dollNone: !!all.length && !rows.length, dollN: rows.length,
      dollRows: rows.map(d => { const t = TYPE[d.type] || [d.type || '—', '#8b93ac']; const isNow = d.tw === cur; return {
        tw: d.tw, jp: d.jp, now: isNow, type: t[0], typeBg: 'color-mix(in oklab,' + t[1] + ' 16%,transparent)', typeFg: t[1],
        round: d.round ? '輪 ' + d.round : '—', chars: String(d.chars || '—').replace(/\s*[,，]\s*/g, '、'), id: isNow ? 'dlNow' : '', bg: isNow ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent' }; })   // 角色名改用頓號分隔
    };
  }

  /* ===== 玩家查詢（原生頁；HiSekai /user/{id}/profile，各版本欄位名不一，逐一試） ===== */
  /* 活動即時紀錄：Worker 的 /haruki/(jp/)event/live/user/{id}（Haruki 活動追蹤器 details/user）。
     追蹤器只記前百與各段位線上的玩家；分數軌跡約 10～20 秒一筆，ds 裡每一個正數就是一場。 */
  async luTrackLoad(id) {
    this.setState({ luTrLoad: true, luTr: null, luTrErr: '', luTrErrCode: '' });
    try {
      const r = await this.fetchT(this.GAMES_API + '/haruki/' + (this.SRV === 'jp' ? 'jp/' : '') + 'event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } }, 12000);   // 加逾時：連線卡住時以前一直停在載入中
      let d = null; try { d = JSON.parse((await r.text()).replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"')); } catch (e) {}
      if (this.state.luTrId !== id) return;
      if (r.status === 404 && d && d.error === 'not_tracked') { this.setState({ luTrLoad: false, luTr: { tracked: false, ev: d } }); return; }
      if (!r.ok || !d) throw new Error('HTTP ' + r.status);
      this.setState({ luTrLoad: false, luTr: d, luTrAt: Date.now() });
    } catch (e) { if (this.state.luTrId === id) { const m = String((e && e.message) || e);
      // 404 代表追蹤器沒記這位玩家，不是「暫時」：照實說，免得一直重試
      this.setState({ luTrLoad: false, luTrErr: /404/.test(m) ? '這期沒有這位玩家的即時紀錄（只記前百與各段位線上的玩家）。' : '活動即時紀錄暫時拿不到，請稍後再試。', luTrErrCode: m }); } }
  }
  luTrackView() {
    const s = this.state, d = s.luTr;
    const out = { luTrLoading: !!s.luTrLoad, luTrErr: s.luTrErr || '', luTrHas: !!(d && d.tracked), luTrNot: !!(d && d.tracked === false), luJp: this.SRV === 'jp', luTw: this.SRV !== 'jp' };
    if (!d) return out;
    const evName = d.name || (d.ev && d.ev.name) || '';
    out.luTrNotText = '這個 ID 不在' + (this.SRV === 'jp' ? '日服' : '台服') + '「' + evName + '」的追蹤名單裡：追蹤器只記前百與各段位線上的玩家（T200、T500、T1000…）。';
    if (!d.tracked) return out;
    const cur = (d.current && d.current.rankData) || {}, ud = (d.current && d.current.userData) || d.profile || {};
    const nx = (d.next && d.next.rankData) || null, nu = (d.next && d.next.userData) || {};
    const tr = d.trace || {}, n = +tr.n || 0, T = [], S = [], R = [];
    if (n > 0) {
      let t = +tr.t0 || 0, sc = +tr.s0 || 0, rk = +tr.r0 || 0;
      T.push(t); S.push(sc); R.push(rk);
      for (let i = 0; i < n - 1; i++) { t += +(tr.dt || [])[i] || 0; sc += +(tr.ds || [])[i] || 0; rk += +(tr.dr || [])[i] || 0; T.push(t); S.push(sc); R.push(rk); }
    }
    const now = Math.floor(Date.now() / 1000), last = T.length ? T[T.length - 1] : 0;
    const games = []; for (let i = 1; i < S.length; i++) if (S[i] > S[i - 1]) games.push([T[i], S[i] - S[i - 1]]);
    const h1 = games.filter(g => g[0] >= now - 3600), h24 = games.filter(g => g[0] >= now - 86400);
    const sum = a => a.reduce((x, g) => x + g[1], 0);
    const ago = ts => { const m = Math.max(0, Math.round((now - ts) / 60)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分鐘前'; };
    const hm = ts => this.srvT(ts * 1000, 1);
    /* 分數走勢：最近 24 小時（不足就全期），畫成 300×70 的折線 */
    let path = '', area = '';
    { const i0 = Math.max(0, T.findIndex(t => t >= now - 86400)); const tt = T.slice(i0), ss = S.slice(i0);
      if (tt.length > 1) { const x0 = tt[0], x1 = tt[tt.length - 1] || x0 + 1, y0 = ss[0], y1 = ss[ss.length - 1] || y0 + 1;
        const X = t => ((t - x0) / Math.max(1, x1 - x0) * 300).toFixed(1), Y = v => (66 - (v - y0) / Math.max(1, y1 - y0) * 62).toFixed(1);
        path = tt.map((t, i) => (i ? 'L' : 'M') + X(t) + ' ' + Y(ss[i])).join(' '); area = path + ' L300 70 L0 70 Z'; } }
    Object.assign(out, {
      luTr: { ev: evName, rank: cur.rank ? '#' + this.n(cur.rank) : '—', score: this.n(cur.score), name: ud.name || '', word: ud.profileWord || '',
        card: this.luCard(ud.cardId),
        gaps: this.luGaps(cur, nx, nu),
        cells: [['近一小時', '+' + this.n(sum(h1)), h1.length + ' 場'], ['平均每場', h1.length ? this.n(sum(h1) / h1.length) : '—', '近一小時'], ['近 24 小時', '+' + this.n(sum(h24)), h24.length + ' 場'],
          ['最後一場', games.length ? '+' + this.n(games[games.length - 1][1]) : '—', games.length ? ago(games[games.length - 1][0]) : '還沒有紀錄']].map(([l, v, d]) => ({ l, v, d })),
        upd: last ? this.fmt(this.tl('{0} 最後出現於 T{1}（{2}）'), this.srvT(last * 1000), R[R.length - 1], this.tl(ago(last))) : '',
        path, area, hasChart: !!path,
        recent: games.slice(-6).reverse().map(g => ({ t: hm(g[0]), v: '+' + this.n(g[1]) })) },
      luTrHasRecent: games.length > 0,
    });
    return out;
  }
  luCard(id) { const c = (this.state.rateCards || []).find(x => x[0] === +id); return c ? this.cardImg(c[8], c[2]) : ''; }
  /* 追蹤器的 next 是後一名；前一名從已載入的即時前百找，用同一份快照裡兩人的分數相減 */
  luGaps(cur, nx, nu) {
    // 句中有玩家名稱，畫面上的整句對不到詞典：句型先翻好再填值
    const far = (r, nm, d) => nm ? this.fmt(this.tl('距離 #{0} {1} 還差 {2}'), r, nm, this.n(d)) : this.fmt(this.tl('距離 #{0} 還差 {1}'), r, this.n(d));
    const out = [], rk = +cur.rank || 0, L = this.state.live, rows = L ? this.ranksOf(L) : [];
    const me = rows.find(r => r.rank === rk), up = rk > 1 ? rows.find(r => r.rank === rk - 1) : null;
    if (me && up && String(me.uid) === String(this.state.luTrId) && up.score >= me.score) out.push(far(up.rank, up.name, up.score - me.score));
    if (nx && nx.score != null && cur.score != null && +nx.rank !== rk) {
      const d = nx.score - cur.score, nm = nu.name || '';
      if (+nx.rank > rk && d <= 0) out.push(nm ? this.fmt(this.tl('領先 #{0} {1} {2}'), nx.rank, nm, this.n(-d)) : this.fmt(this.tl('領先 #{0} {1}'), nx.rank, this.n(-d))); else if (+nx.rank < rk && d >= 0 && !out.length) out.push(far(nx.rank, nm, d));
    }
    return out;
  }
  async luLookup() {
    // 貼上的 ID 常帶空格、「ID:」或全形數字：只留數字
    const id = String(this.state.luId || '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\D/g, '');
    if (!id) { this.setState({ luInErr: '請輸入玩家 ID（數字）', luTrId: '', luData: null, luErr: '', luErrCode: '', luTr: null, luTrErr: '', luTrErrCode: '', luTrLoad: false, luLoad: false, luProfLoad: false, luProfNote: '' }); return; }
    this.setState({ luId: id, luInErr: '' });
    if (this.state.luLoad) return;
    // 最近查過的 5 個 ID（只存這台裝置），輸入框下面當捷徑
    try { const rec = [id].concat((JSON.parse(localStorage.getItem('sekai-lu-recent') || '[]') || []).filter(x => x !== id)).slice(0, 5); localStorage.setItem('sekai-lu-recent', JSON.stringify(rec)); this.setState({ luRecent: rec }); } catch (e) {}
    this.setState({ luTrId: id, luErrCode: '' });
    this.luTrackLoad(id);
    if (this.SRV === 'jp') {   // 日服沒有 HiSekai 那種公開檔案：活動紀錄走追蹤器，個人檔案走 Haruki 工具箱（有公開才有）
      try { localStorage.setItem('sekai-app-pid-jp', id); } catch (e) {}
      this.setState({ luErr: '', luNone: false, luData: null, luProfLoad: true, luProfNote: '' });
      const v = await this.loadJpProfile(id, true);
      if (String(this.state.luTrId) !== id) return;
      if (!v || !v.src) { this.setState({ luProfLoad: false, luProfNote: this.jpProfNote(v, false) }); return; }
      const sum = v.chars.reduce((a, c) => a + c.rank, 0), fa = d => this.n(v.fc[d]) + '／' + this.n(v.ap[d]);
      const stats = [['持有卡片', v.own.length ? this.n(v.own.length) + ' 張' : null], ['角色等級合計', sum ? this.n(sum) : null],
        ['MASTER FC／AP', v.hasMusic ? fa('m') : null], ['APPEND FC／AP', v.hasMusic ? fa('a') : null], ['EXPERT FC／AP', v.hasMusic ? fa('e') : null]]
        .filter(x => x[1] != null).map(([l, x]) => ({ l, v: x }));
      this.setState({ luProfLoad: false, luProfNote: this.jpProfNote(v, false), luData: { id, name: v.name || ('玩家 ' + id), word: v.word, twitter: v.twitter, rank: v.rank ? String(v.rank) : '', power: '', stats, chars: v.chars } });
      return;
    }
    this.setState({ luLoad: true, luErr: '', luNone: false, luData: null });
    try {
      const data = await this.apiFetch('/user/' + id + '/profile');
      const u = data.user || data.userProfile || data.user_data || data.profile || data || {};
      const gd = data.userGamedata || data.user_gamedata || u.gamedata || u;
      const pick = (...ks) => { for (const k of ks) { if (u[k] != null) return u[k]; if (gd[k] != null) return gd[k]; if (data[k] != null) return data[k]; } return null; };
      const name = gd.name || u.name || u.user_name || u.nickname || ('玩家 ' + id);
      const rank = pick('rank', 'user_rank');
      const word = pick('word', 'bio', 'profile_word', 'userProfileWord');
      const twitter = pick('twitter_id', 'twitterId', 'twitter');
      const tp = data.totalPower && typeof data.totalPower === 'object' ? data.totalPower : {}, prof = data.userProfile || {};   // totalPower 是物件：{ totalPower, basicCardTotalPower, … }
      const power = tp.totalPower || pick('total_power', 'totalPower', 'deck_total_power', 'power') || (data.userDeck && (data.userDeck.total_power || data.userDeck.totalPower)) || null;
      const mc = {}; (Array.isArray(data.userMusicDifficultyClearCount) ? data.userMusicDifficultyClearCount : []).forEach(x => { mc[x.musicDifficultyType] = x; });
      const mcs = Object.keys(mc), tot = k => mcs.length ? mcs.reduce((a, d) => a + (+mc[d][k] || 0), 0) : null, fa = d => mc[d] ? this.n(mc[d].fullCombo) + '／' + this.n(mc[d].allPerfect) : null;
      const top = data.userMultiLiveTopScoreCount || {};
      const stats = [
        ['通關譜面', tot('liveClear')], ['Full Combo', tot('fullCombo')], ['All Perfect', tot('allPerfect')], ['MVP 次數', top.mvp],
        ['EXPERT FC／AP', fa('expert')], ['MASTER FC／AP', fa('master')], ['APPEND FC／AP', fa('append')], ['SUPER STAR 次數', top.superStar]
      ].filter(x => x[1] != null && typeof x[1] !== 'object').map(([l, v]) => ({ l, v: typeof v === 'number' ? this.n(v) : String(v) }));
      let chars = u.character_ranks || u.characterRanks || data.userCharacters || u.user_characters || data.characters || [];
      if (!Array.isArray(chars)) chars = [];
      chars = chars.map(c => ({ id: c.character_id ?? c.characterId ?? c.game_character_id ?? c.gameCharacterId ?? c.id, rank: c.character_rank ?? c.characterRank ?? c.rank ?? c.level }))
        .filter(c => c.id != null && c.rank != null).sort((x, y) => x.id - y.id);
      if (String(this.state.luTrId) !== id) return;   // 查詢途中改成別的輸入
      const w = word || prof.word, tw = twitter || prof.twitterId, str = v => v && typeof v !== 'object' ? String(v) : '';
      this.setState({ luLoad: false, luData: { id, name: String(name), word: str(w), twitter: str(tw), rank: str(rank), power: +power > 0 ? this.n(+power) : '', leader: (data.userDeck || {}).leader, stats, chars } });
    } catch (e) {
      if (String(this.state.luTrId) !== id) return;
      // 本站中繼只收 15～20 位的 ID，其他長度回 403，跟 404 一樣是查無此人；位數正確的 403 才是被擋
      const m = String((e && e.message) || ''), none = /404/.test(m) || id.length < 15 || id.length > 20;
      this.setState({ luLoad: false, luErr: none ? '查不到這個 ID，請確認數字是否完整。' : '個人檔案暫時查不到，請稍後再試。', luNone: none, luErrCode: none ? '' : m.slice(0, 60) });
    }
  }
  luView() {
    const s = this.state, d = s.luData;
    let rec = s.luRecent; if (!rec) { try { rec = JSON.parse(localStorage.getItem('sekai-lu-recent') || '[]') || []; } catch (e) { rec = []; } }
    // 兩條錯誤（個人檔案＋即時紀錄）合成一張卡，HTTP 代碼放小字
    // 查無此人時只留一句；追蹤器查無這個 ID（404）只是一行說明，不算錯誤
    const tv = this.luTrackView(), trNone = /404/.test(s.luTrErrCode || ''), none = !!s.luNone && tv.luTrHas, errs = [none ? '沒有公開的個人檔案' : s.luNone && s.luTrLoad ? '' : s.luErr, s.luNone || trNone ? '' : s.luTrErr].filter(Boolean), codes = [s.luErrCode, trNone ? '' : s.luTrErrCode].filter(Boolean);
    const card = d ? this.luCard(d.leader) || (tv.luTrHas ? tv.luTr.card : '') : '';
    return { ...tv, luId: s.luId, luLoad: s.luLoad, luErr: s.luErr, luHas: !!d, luNoProf: !d, luInErr: s.luInErr || '', luWhere: !!s.luWhere, luWhereX: s.luWhere ? 'true' : 'false',
      luTrNot: tv.luTrNot && !s.luNone && !s.luLoad, luTrMiss: trNone && !s.luNone && !s.luLoad ? s.luTrErr : '',
      luAnyErr: errs.length > 0, luErrs: errs, luErrCodes: codes.join(' · '),
      luSelf: s.pid && String(s.pid) !== String(s.luId) ? String(s.pid) : '', luRecentChips: (rec || []).filter(x => x !== String(s.luId) && x !== String(s.pid)).slice(0, 5).map(x => ({ v: x })),
      luNoSelfRecent: !(s.pid && String(s.pid) !== String(s.luId)) && (rec || []).some(x => x !== String(s.luId) && x !== String(s.pid)),
      luProfLoading: !!s.luProfLoad, luProfNote: s.luProfNote || '', luProfNoteOn: !!s.luProfNote && !s.luProfLoad,
      lu: d ? { id: d.id, card, rank: d.rank || '', power: d.power || '', name: d.name, word: d.word, twitter: d.twitter ? '@' + d.twitter : '', stats: d.stats, hasStats: d.stats.length > 0, noStats: d.stats.length === 0,
        chars: d.chars.map(c => ({ name: this.charName(c.id), rank: c.rank, color: this.CHARA_COLOR[c.id] || 'var(--border)' })), hasChars: d.chars.length > 0 } : null };
  }

  /* ===== 卡片技能庫（原生頁；資料用卡片圖鑑同一份 cards-index ＋ cards-extra，技能文字走 skillText 同一套樣板）
     技能分類照經典版 CardModule.SKILL_CAT（以 skillId 對照官方技能表）。 */
  CL_CAT = { 1: 'score', 2: 'score', 3: 'score', 4: 'score', 5: 'judge', 6: 'judge', 7: 'judge', 8: 'heal', 9: 'heal', 10: 'heal', 11: 'perfect', 12: 'cfes_life', 13: 'good', 14: 'birthday',
    15: 'unit', 16: 'unit', 17: 'unit', 18: 'unit', 19: 'unit', 22: 'bfes_char', 23: 'bfes_ref', 24: 'bfes_vs' };
  CL_GROUP = { score: ['分數提升', this.txt('#4d8ef5')], judge: ['判定強化', this.txt('#1565c0')], heal: ['體力恢復', this.txt('#00897b')], perfect: ['P分', this.txt('#2e7d32')], cfes_life: ['七彩血分', this.txt('#6a1b9a')], good: ['七彩 GOOD 以上', this.txt('#8e24aa')],
    birthday: ['生日', this.txt('#d81b60')], unit: ['團分', this.txt('#00838f')], bfes_char: ['絢爛角色', this.txt('#c62828')], bfes_ref: ['絢爛吸技', this.txt('#ad1457')], bfes_vs: ['絢爛虛擬', this.txt('#e65100')] };   // 文字安全色（txt）

  /* ===== 卡池詳情（原生疊層；PU 卡由 tools/build-gacha-pickups.py 建置時從兩服 master 算好） ===== */
  loadGachaPk() {
    if (this._gpk) return this._gpk;
    this._gpk = (this.SRV === 'jp' ? import(scData('gacha-pickups-jp.js')) : import(scData('gacha-pickups.js'))).then(m => this.setState({ gachaPk: m.GACHA_PICKUPS || {}, gachaPkErr: false }))
      .catch(() => { this._gpk = null; this.setState({ gachaPkErr: true }); clearTimeout(this._gpkT); this._gpkT = setTimeout(() => { if (!this.state.gachaPk) this.setState({ gachaPkErr: false }); }, 20000); });   // 失敗後 20 秒才允許再試：componentDidUpdate 看到「還沒有資料」就會再叫一次，以前每次 setState 都重抓、停不下來
    return this._gpk;
  }
  gachaInfoView() {
    const s = this.state, gid = s.gachaGid; if (!gid) return null;
    const g = (s.gachas || []).find(x => String(x.id) === String(gid)) || null;
    const pk = s.gachaPk ? s.gachaPk[String(gid)] : null;
    const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
    const cards = pk ? pk.cards.map(c => ({ id: c[0], ch: this.charName(c[1]), name: c[5] || ('#' + c[0]), rar: c[2] === 9 ? '生日' : '★' + c[2], attr: this.ATTR_ZH[ATTRS[c[3]]] || '', attrIc: this.attrIc(c[3]),
      attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1], img: this.cardImg(c[4], c[2]), skill: c[6] || '', isNew: !!c[7], color: this.CHARA_COLOR[c[1]] || 'var(--border)' })) : [];
    // 開放狀態＋倒數（跟列表同一套判斷：結束日整天都算開著）
    const ds = g ? this.pd(g.s) : null, de = g ? this.pd(g.e) : null, nowD = Date.now();
    const dEnd = de ? new Date(de.getFullYear(), de.getMonth(), de.getDate() + 1).getTime() : 0, dd = ms => Math.ceil(ms / 86400000);
    const st = !ds || !de ? null : nowD < ds.getTime() ? [dd(ds.getTime() - nowD) + ' 天後開始', 'var(--text-2)', 'var(--card-2)'] : nowD < dEnd ? [de.getFullYear() >= 2090 ? '開放中 · 常駐' : '開放中 · 剩 ' + dd(dEnd - nowD) + ' 天', '#fff', 'var(--cta)'] : ['已結束', 'var(--text-3)', 'var(--card-2)'];
    // 試算表的內部備註（「4.25 BFES/153期伴生」）看不懂：「N期伴生」改寫成「第 N 期伴生」，其餘的版本號碼縮寫拿掉
    const note = g && g.note ? this.gNote(String(g.note).replace(/(\d+)\s*期伴生/g, '第 $1 期活動伴生').replace(/^\d+(\.\d+)+\s*/, '').replace(/\//g, (m, i, str) => /\d/.test(str[i - 1] || '') && /\d/.test(str[i + 1] || '') ? m : '・')) : '';   // 日期（26/5/23）裡的斜線不換
    const eid = g && g.eid ? +g.eid : 0;
    const tip = g ? (this.GTIP[this.tone(g.t).label] || []).filter(Boolean).join('\n') : '';   // 這類池是什麼＋新手建議
    return { name: g ? this.gn(g.n) : ('卡池 #' + gid), jn: g && g.jn && g.jn !== g.n ? g.jn : '', tip, sub: g ? [this.gRange(g), this.tone(g.t).label].filter(Boolean).join(' · ') : '', note,   // 備註另起一行、一項一行；jn＝日文原名（副標）
      st: st ? st[0] : '', stFg: st ? st[1] : '', stBg: st ? st[2] : '', hasEv: !!eid, evLabel: eid ? '第 ' + eid + ' 期活動' : '', eid: eid || '',
      loading: !s.gachaPk && !s.gachaPkErr, err: s.gachaPkErr ? '卡池資料載入失敗，請稍後再試。' : '', none: !!s.gachaPk && !pk, noneTxt: dEnd && nowD >= dEnd ? '沒有這期的 PU 資料。' : '查無這期卡池的 master 資料（可能太新，等每天的資料更新）。', cards, n: cards.length, has: cards.length > 0, newN: cards.filter(c => c.isNew).length };
  }

  GS_RART = { rarity_1: 1, rarity_2: 2, rarity_3: 3, rarity_4: 4, rarity_birthday: 9 };
  loadGachaSim() {
    if (this._gsP) return this._gsP;
    const byStart = L => L.sort((x, y) => (y.startAt || 0) - (x.startAt || 0));
    if (this.SRV === 'jp') {
      this._gsP = import(scData('gachasim-jp.js')).then(m => {
        const D = m.GACHASIM || {}, ok = byStart(this.gsJpDecode(D));
        this._gsXCards = D.cards || [];
        this.setState({ gsList: ok, gsErr: ok.length ? '' : '日服卡池資料裡沒有可模擬的卡池。' });
      }).catch(() => { this._gsP = null; this.setState({ gsErr: '卡池資料載入失敗，請稍後再試。' }); });
      return this._gsP;
    }
    this._gsP = this.tdbJson('gachas.json').then(list => {
      const ok = byStart((list || []).filter(g => (g.gachaDetails || []).length && (g.gachaCardRarityRates || []).length));
      ok.forEach(g => { if (g.name) g.name = this.gNorm(g.name); });   // 台服 master 偶爾有簡體名（「[欢迎回来]★4成员自选Step-up招募」）
      this.setState({ gsList: ok, gsErr: ok.length ? '' : '台服資料裡沒有可模擬的卡池。' });
    }).catch(() => { this._gsP = null; this.setState({ gsErr: '卡池資料載入失敗，請稍後再試。' }); });
    return this._gsP;
  }
  /* data/gachasim-jp.js → 台服 master 形狀的卡池（格式見 tools/build-gachasim-jp.py）。
     sets 是卡片 id 集合：「間距」或「間距+長度」的連續段，或 [基底集合, 加入段, 移除段]；gachaDetails 用到才展開（一池八九百筆）。 */
  gsJpDecode(D) {
    const seg = s => { const out = []; let p = 0; (s ? s.split(',') : []).forEach(t => { const k = t.indexOf('+'), a = p + +(k < 0 ? t : t.slice(0, k)), b = a + (k < 0 ? 0 : +t.slice(k + 1)); for (let i = a; i <= b; i++) out.push(i); p = b; }); return out; };
    const sets = [];
    (D.sets || []).forEach(x => {
      if (typeof x === 'string') { sets.push(seg(x)); return; }
      const rm = new Set(seg(x[2])), ids = (sets[x[0]] || []).filter(i => !rm.has(i)).concat(seg(x[1]));
      sets.push(ids.sort((a, b) => a - b));
    });
    const RT = { 1: 'rarity_1', 2: 'rarity_2', 3: 'rarity_3', 4: 'rarity_4', 9: 'rarity_birthday' }, B = D.behaviors || [];
    return (D.gachas || []).map(([id, name, s, e, abn, ri, groups, pk, bh, ceil, bpt]) => {
      let det = null;
      const details = () => {
        if (det) return det;
        det = [];
        (groups || []).forEach(([si, w, ex]) => {
          const W = {}; (ex || []).forEach(([ww, ...ids]) => ids.forEach(i => { W[i] = ww; }));
          (sets[si] || []).forEach(cardId => det.push({ cardId, weight: cardId in W ? W[cardId] : w }));
        });
        return det;
      };
      const g = { id, name, startAt: s * 1000, endAt: e * 1000, assetbundleName: abn || 'ab_gacha_' + id,
        gachaCardRarityRates: ((D.rates || [])[ri] || []).map(([r, rate]) => ({ cardRarityType: RT[r], rate })),
        gachaPickups: (pk || []).map(cardId => ({ cardId })),
        gachaBehaviors: (bh || []).map(i => B[i]).filter(Boolean).map(b => ({ spinCount: b[0], costResourceType: b[1], costResourceQuantity: b[2], gachaBehaviorType: b[3], executeLimit: b[4] || 0 })), ceil: ceil || 0, bpt: bpt || 0 };
      Object.defineProperty(g, 'gachaDetails', { get: details, enumerable: true });
      return g;
    });
  }
  /* 模擬用的卡片表：卡片索引（rateCards），日服再補上 gachasim-jp.js 裡索引還沒收的卡 */
  gsCards() {
    const base = this.state.rateCards || [], x = this._gsXCards;
    if (!x || !x.length || !base.length) return base;
    if (this._gsCardsFor !== base) { const have = new Set(base.map(c => c[0])); this._gsCardsAll = base.concat(x.filter(c => !have.has(c[0]))); this._gsCardsFor = base; }
    return this._gsCardsAll;
  }
  // 沒指定時預設停在「現在開放中的主要卡池」（gsDefault）；以前停在開始日最新的池，台服 master 會先收兩個月後才開的池
  gsCurrent() { const s = this.state, L = s.gsList || []; if (!L.length) return null; return L.find(g => String(g.id) === String(s.gsGid)) || this.gsDefault(L); }
  /* 預設卡池：開放中、有十連的池裡，先挑有機率提升（PU）的一般池，其次生日池、只收付費水晶的池；同一級挑最快結束的。
     日服最新的常常是カラフルパスガチャ（通行證池，只有每週免費單抽、沒有 PU），沒有十連的不選。都沒有就退回最新一個有十連的池 */
  gsDefault(L) {
    if (this._gsDefL === L) return this._gsDef;
    const now = Date.now(), ten = g => (g.gachaBehaviors || []).some(b => b.spinCount === 10);
    const rank = g => ((g.gachaPickups || []).length ? 0 : 4) + ((g.gachaCardRarityRates || []).some(r => r.cardRarityType === 'rarity_birthday' && r.rate > 0) ? 2 : 0)
      + ((g.gachaBehaviors || []).filter(b => b.spinCount === 10).every(b => /paid/.test(b.costResourceType || '')) ? 3 : 0);
    const open = L.filter(g => ten(g) && g.startAt <= now && now < g.endAt && g.endAt < 3.8e12).sort((a, b) => rank(a) - rank(b) || a.endAt - b.endAt);
    this._gsDefL = L; this._gsDef = open[0] || L.find(g => ten(g) && g.startAt <= now) || L.find(ten) || L[0];
    return this._gsDef;
  }
  /* 卡池的開放狀態：0 開放中、1 即將開放、2 已結束（抽卡模擬的下拉選單分組用） */
  gsPhase(g, now) { return g.startAt > now ? 1 : g.endAt && g.endAt <= now ? 2 : 0; }
  gsRank(r) { return r === 9 ? 4 : r; }
  /* 這個池適用哪幾檔招募點數保底（空＝不適用）。日服檔案直接帶最高一檔；台服看池子說明有沒有「關於招募附贈點數」那段：
     生日、紀念日、復刻、限定、FES 池都寫明「招募附贈點數不適用於本招募」 */
  gsBpt(g) {
    if (!g._bpt) {
      const x = g.gachaInformation || {}, m = g.bpt != null ? g.bpt : /關於招募附贈點數/.test('' + x.summary + x.description) ? 100 : 0;
      // 四檔只有大暗鍋（リコレクションフェスティバル）有；遊戲內 150、200 點是自選，模擬用隨機代替
      g._bpt = [[50, '未持有的常駐 ★4'], [100, m > 100 ? '未持有的 ★4' : '該池 PU ★4'], [150, '自選常駐 ★4'], [200, '自選 ★4']].filter(t => t[0] <= m);
    }
    return g._bpt;
  }
  gsReset(g) {
    g = g || this.gsCurrent(); if (!g) return null;
    const cards = this.gsCards(), rarOf = {}; cards.forEach(c => { rarOf[c[0]] = c[2]; });
    const byRar = {};
    (g.gachaDetails || []).forEach(d => { const r = rarOf[d.cardId]; if (!r) return; const grp = byRar[r] = byRar[r] || { items: [], total: 0 }; const w = d.weight || 1; grp.total += w; grp.items.push({ id: d.cardId, w, acc: grp.total }); });
    /* 同一稀有度有好幾列（夢幻選秀的 categorized_wish、WL 支援池的 rate_choice_*）就加總成一列，跟日服建置檔同一套：
       以前台服各自一列，機率表出現兩列 ★4、兩列統計共用同一個抽數，頁面拿第一列當 ★4 機率也只拿到一部分。
       保底格專用的機率列（lotteryType 帶 guarantee）不是一般抽的機率，不能併進同一張表 */
    const rates = [];
    (g.gachaCardRarityRates || []).forEach(x => {
      if (!(x.rate > 0) || /guarante/i.test(x.lotteryType || '')) return;
      const r = this.GS_RART[x.cardRarityType] || 0, h = rates.find(y => y.r === r);
      if (h) h.rate = Math.round((h.rate + +x.rate) * 1e6) / 1e6; else rates.push({ r, rate: +x.rate });
    });
    const pick = new Set((g.gachaPickups || []).map(p => p.cardId));
    const std = cards.filter(c => c[4] === 0 && c[2] === 4).map(c => c[0]);   // 常駐 ★4：招募點數 50 點保底從這裡發
    this._gs = { gid: g.id, bt: this.gsBpt(g), cardsN: cards.length, byRar, rates, pick, std, hist: [], spent: 0, paid: 0, pulls: 0, stk: 0, got: {}, tally: {}, pkHits: 0, since4: 0, gaps: [], bpt: 0, bptGot: [], spinN: 0 };
    (this._gsBy || (this._gsBy = {}))[g.id] = this._gs;
    return this._gs;
  }
  gsEnsure() {
    const g = this.gsCurrent(); if (!g) return null;
    const n = this.gsCards().length;
    const P = (this._gsBy || {})[g.id];   // 每個池各留一份本次結果：換去看別的池再換回來，抽過的還在
    if (P && P.cardsN === n) this._gs = P; else this.gsReset(g);   // 第一次選這個池、或卡片資料剛載進來就重建
    return this._gs;
  }
  gsRollRarity(minRank) {
    /* 保底格（十連最後一抽 ★3 以上確定）：被排除的稀有度的機率全部併到「允許的最低稀有度」，★4 維持原本的 3%（遊戲內是 ★3 97%／★4 3%）。
       以前把剩下的重新等比例放大，★4 變成 3/11.5≈26%，十連平均多出不少 ★4 */
    const P = this._gs, all = P.rates.reduce((a, x) => a + x.rate, 0);
    let pool = P.rates;
    if (minRank) {
      pool = P.rates.filter(x => this.gsRank(x.r) >= minRank).map(x => ({ r: x.r, rate: x.rate }));
      if (pool.length) { const low = pool.reduce((m, x) => (this.gsRank(x.r) < this.gsRank(m.r) ? x : m), pool[0]); low.rate += all - pool.reduce((a, x) => a + x.rate, 0); }
    }
    const tot = pool.reduce((a, x) => a + x.rate, 0);
    if (!tot) return (P.rates[P.rates.length - 1] || {}).r;
    let x = Math.random() * tot; for (const rt of pool) { x -= rt.rate; if (x <= 0) return rt.r; } return pool[pool.length - 1].r;
  }
  gsDrawOne(minRank) {
    const P = this._gs; let r = this.gsRollRarity(minRank), grp = P.byRar[r];
    if (!grp || !grp.items.length) { const avail = P.rates.map(x => x.r).filter(k => P.byRar[k] && P.byRar[k].items.length); r = avail[avail.length - 1]; grp = P.byRar[r]; }
    if (!grp) return null;
    const x = Math.random() * grp.total; let lo = 0, hi = grp.items.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (grp.items[mid].acc < x) lo = mid + 1; else hi = mid; }
    return { id: grp.items[lo].id, r, pu: P.pick.has(grp.items[lo].id) };
  }
  gsSpin(n, guard) { const out = []; for (let i = 0; i < n; i++) { const last = i === n - 1; const d = this.gsDrawOne(last && guard && !out.some(o => this.gsRank(o.r) >= guard) ? guard : 0); if (d) out.push(d); } return out; }
  gsBptAward(tier, exclude) {
    const P = this._gs, rarOf = {}; this.gsCards().forEach(c => { rarOf[c[0]] = c[2]; });
    const max = P.bt.length > 2, pool = tier % 100 ? P.std : max ? ((P.byRar[4] || {}).items || []).map(x => x.id) : [...P.pick].filter(id => rarOf[id] && this.gsRank(rarOf[id]) >= 4);   // 大暗鍋的 100、200 點是池內任一張 ★4
    if (!pool.length) return null;
    const fresh = pool.filter(id => !P.got[id] && !(exclude && exclude.has(id))), src = fresh.length ? fresh : pool, id = src[Math.floor(Math.random() * src.length)];
    return { id, r: rarOf[id] };
  }
  gsDoSpin(n, guard, cost, ct) {
    const P = this.gsEnsure(); if (!P) return;
    const res = this.gsSpin(n, +guard || 0);   // guard：最後一抽保底的最低稀有度（over_rarity_3_once → 3、over_rarity_4_once → 4，沒有保底 0）
    P.pulls += n; if (/paid_jewel/.test(ct)) P.paid += cost || 0; else P.spent += cost || 0;   // 付費水晶分開記
    if (ct) P.stk += n;   // 招募貼紙：通行證的免費招募不給
    const per = !P.bt.length ? 0 : /paid_jewel/.test(ct) ? 1 : /jewel|gacha_ticket/.test(ct) ? 0.5 : 0;   // 這池不適用招募點數就不累計、不發保底卡
    if (per > 0) {   // 招募點數保底是「包含在這 n 抽裡」，跨門檻就取代最後幾張（十連永遠 10 張）
      const before = P.bpt; P.bpt = Math.round((P.bpt + per * n) * 10) / 10;
      const drawn = new Set(res.map(x => x.id)); let slot = res.length - 1;
      P.bt.forEach(([need, label]) => {
        if (before >= need || P.bpt < need || slot < 0) return;
        const c = this.gsBptAward(need, drawn); if (!c) return;
        res[slot] = { id: c.id, r: c.r, pu: P.pick.has(c.id), bonus: need }; drawn.add(c.id); P.bptGot.push({ need, label, id: c.id }); slot--;
      });
    }
    res.forEach(x => { P.got[x.id] = (P.got[x.id] || 0) + 1; P.tally[x.r] = (P.tally[x.r] || 0) + 1; if (x.pu) P.pkHits++; P.since4++; if (this.gsRank(x.r) >= 4) { P.gaps.push(P.since4); P.since4 = 0; } });
    P.hist = res; P.spinN++;
    this.setState({ gsV: (this.state.gsV || 0) + 1 });
  }

  /* ===== 活動分布甘特圖（原生頁） =====
     兩種模式：卡池（台服預測卡池列表：普限、常駐、FES、WL 池，依團體分列）與活動（data/event-info.js：每期活動依團體分列，
     混活與 WL 各一列）。時間範圍可選 12／18／24／36 個月或全部；橫軸每月固定寬度，太寬就橫向捲動；重疊的自動分行。
     顏色跟著 CSS 變數所以深色模式也對；滑過有說明、點條就開那期卡池或活動資料；可匯出 PNG。 */
  DV_UNITS = [['LN', 'ln'], ['MMJ', 'mmj'], ['VBS', 'vbs'], ['WS', 'wxs'], ['25時', 'n25'], ['VS', 'vs']];
  DV_EV_TYPES = { marathon: ['馬拉松', '#ff6f9c'], cheerful_carnival: ['嘉年華', '#f5a623'], world_bloom: ['World Link', '#3f8cff'] };
  DV_RANGES = [['all', '全部'], ['12', '12 個月'], ['18', '18 個月'], ['24', '24 個月'], ['36', '36 個月']];
  dvToneColor(t) {
    const f = this.TONES.find(x => x[0] === t);
    const css = getComputedStyle(document.documentElement), v = f ? (css.getPropertyValue('--' + f[1] + '-fg') || '').trim() : '';
    return v || (css.getPropertyValue('--ot-fg') || '').trim() || '#5d6884';
  }
  dvData() {
    const s = this.state, mode = s.dvMode === 'event' ? 'event' : 'gacha';
    let items = [];
    if (mode === 'gacha') {
      items = (s.gachas || []).filter(g => /普通限定池|常駐池|FES池|World Link池/.test(g.t || '') && g.s && g.e)
        .map(g => {
          const units = this.DV_UNITS.filter(([u]) => (g.u || '').includes(u)).map(x => x[1]);
          // 卡池表的團體欄幾乎不填 VS，VIRTUAL SINGER 那列永遠空白：改看 PU 角色裡有沒有虛擬歌手
          if (!units.includes('vs') && /初音|鈴|連|流歌|MEIKO|KAITO/.test(g.ch || '')) units.push('vs');
          return { s: new Date(g.s), e: new Date(g.e), n: (g.n || '').replace(/\[.*?\]/g, '').trim(), t: g.t, tl: this.tone(g.t).label, gid: String(g.id || ''), pu: (g.ch || '').split(/[,，、]\s*/).filter(Boolean).join('、'), units, kind: 'gacha' };
        });
    } else {
      items = this.eiRows().map(e => ({ s: new Date(e.s), e: new Date(e.a || e.c), n: e.name, t: e.type, tl: (this.DV_EV_TYPES[e.type] || [e.type])[0], id: e.id,
        units: [e.type === 'world_bloom' ? 'wl' : (e.unit || 'mix')], kind: 'event' })).filter(x => x.s.getTime() && x.e.getTime());
    }
    if (!items.length) return null;
    const far = new Date('2090/01/01');
    let min = null, max = null;
    items.forEach(g => { if (!min || g.s < min) min = g.s; if (g.e < far && (!max || g.e > max)) max = g.e; });
    if (!max) max = new Date(min.getFullYear(), min.getMonth() + 12, 1);
    const now = new Date(), range = s.dvRange || 'all';
    let end = new Date(max.getFullYear(), max.getMonth() + 1, 1), start = new Date(min.getFullYear(), min.getMonth(), 1);
    const spanM = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth();   // 資料實際跨幾個月
    if (range !== 'all') {
      const months = +range || 24;
      // 從資料最後一個月往前數 N 個月；但至少讓現在這個月看得到
      let st = new Date(end.getFullYear(), end.getMonth() - months, 1);
      const nowM = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      if (st > nowM) { st = nowM; end = new Date(st.getFullYear(), st.getMonth() + months, 1); }
      if (st > start) start = st;
    }
    const rowDefs = mode === 'gacha' ? this.DV_UNITS.map(([u, k]) => [k, k === 'vs' && s.mobile ? 'VS' : this.UNITS[k].n, this.UNITS[k].c])
      : this.DV_UNITS.filter(x => x[1] !== 'vs').map(([u, k]) => [k, this.UNITS[k].n, this.UNITS[k].c]).concat([['mix', '混活／VS', '#8b93ac'], ['wl', 'World Link', '#3f8cff']]);
    const bars = rowDefs.map(([k, name, color]) => {
      const list = items.filter(g => g.units.includes(k)).filter(g => g.e > start && g.s < end).sort((x, y) => x.s - y.s);
      const lanes = [];   // 區間打包：放進第一條「上一期已結束」的行，沒有就開新行
      list.forEach(g => { let l = lanes.find(L => L[L.length - 1].e <= g.s); if (!l) { l = []; lanes.push(l); } l.push(g); });
      return { u: k, name, color, lanes: lanes.length ? lanes : [[]], n: list.length };
    });
    return { start, end, bars, mode, spanM, types: new Set(items.filter(g => g.e > start && g.s < end).map(g => g.t)), total: bars.reduce((x, b) => x + b.n, 0) };
  }
  /* 甘特圖實際要畫的列：選了團體只畫那列；全部時沒資料的列不畫（以前 VS 列永遠空白） */
  dvRows(d) {
    const sel = this.state.dvUnit || 'all';
    return d.bars.filter(b => sel === 'all' ? b.n > 0 : b.u === sel);
  }
  dvModeChips(mode) { return [['gacha', '卡池'], ['event', '活動'], ['char', '角色']].map(([v, n]) => this._chip(v, n, mode)); }
  DV_LANE = 26; DV_GAP = 14; DV_PADT = 40;
  _dvTouch() { try { return !matchMedia('(hover:hover)').matches; } catch (e) { return false; } }
  /* 「角色」檢視：畫面程式在 js/charlast.js（切到這個檢視才載）。卡片索引直接讀整份：日服的 rateCards 拿掉了素材還沒上架的卡，
     剛上線的新卡會漏算；活動資料用來認出第三輪起的 WL 卡（master 標成期間限定）。 */
  /* 網址帶 ?dvMode= 開站、按返回鍵時，檢視是在 go() 之後才套上的：換了檢視就補抓那個檢視的資料（同一個檢視只抓一次，失敗由重試鈕再抓） */
  dvTick() {
    const k = this.state.page === 'distrib' ? this.state.dvMode : ''; if (k === (this._dvLd || '')) return;
    this._dvLd = k; if (k === 'char') this.loadDvCh(); else if (k === 'event') this.loadEvInfo();
  }
  loadDvCh() {
    this.loadCards(); this.loadCardX(); this.loadEvInfo();
    if (this.dvcView || this._dvcP) return;
    this._dvcP = Promise.all([import('./js/charlast.js?v=86585ba452'), this.SRV === 'jp' ? import(scData('cards-index-jp.js')) : import(scData('cards-index.js'))])
      .then(([js, m]) => { this._dvcCards = m.CARDS || []; Object.assign(this, js.clMembers.call(this)); this.setState({}); })
      .catch(() => { this._dvcP = null; this.setState({ dvChErr: '卡片資料載入失敗，點此重試' }); });
  }
  dvView() {
    if (this.state.dvMode === 'char') { const s = this.state, err = (this.dvcView ? '' : s.dvChErr) || (s.evInfo ? '' : s.evInfoErr) || ((s.rateChars || []).length ? '' : s.rateErr) || (s.cardX ? '' : s.dbErr) || '';
      return Object.assign({ dvModes: this.dvModeChips('char'), dvGantt: false, dvChar: true, dvcLoading: !err, dvcErrOn: !!err, dvcErr: err, dvcHas: false }, this.dvcView && !err ? this.dvcView(s) : {}); }
    const s = this.state, sel = s.dvUnit || 'all', mode = s.dvMode === 'event' ? 'event' : 'gacha', d = this.dvData();
    const chips = [this._chip('all', '全部', sel)].concat((mode === 'gacha' ? this.DV_UNITS.map(x => x[1]) : this.DV_UNITS.filter(x => x[1] !== 'vs').map(x => x[1]).concat(['mix', 'wl'])).map(k => this._chip(k, k === 'mix' ? '混活／VS' : k === 'wl' ? 'World Link' : this.UNITS[k].n, sel)));
    const f = t => t.getFullYear() + '/' + String(t.getMonth() + 1).padStart(2, '0');
    // 圖例只列範圍內真的有的類型（以前活動模式會列出根本沒有的嘉年華）
    const has = t => !d || d.types.has(t);
    const legend = mode === 'gacha' ? ['普通限定池', '常駐池', 'FES池', 'World Link池'].filter(has).map(t => ({ n: this.tone(t).label, c: this.dvToneColor(t) }))
      : Object.keys(this.DV_EV_TYPES).filter(has).map(k => ({ n: this.DV_EV_TYPES[k][0], c: this.DV_EV_TYPES[k][1] }));
    const tip = s.dvTip, rows = d ? this.dvRows(d) : [];
    // 同一池可能同時出現在團體列和 VS 列（PU 有虛擬歌手），期數照不重複的算
    const shown = new Set([].concat(...rows.map(r => [].concat(...r.lanes).map(g => g.kind + ':' + (g.gid || g.id))))).size;
    // 範圍超過資料跨度的選項畫出來都一樣，不列；「全部」標出實際月數
    const RG = this.DV_RANGES.filter(([v]) => v === 'all' || !d || +v < d.spanM), rng = RG.some(x => x[0] === s.dvRange) ? s.dvRange : 'all';
    const ranges = RG.map(([v, n]) => this._chip(v, v === 'all' && d ? '全部（' + d.spanM + ' 個月）' : n, rng));
    const selName = sel === 'all' ? '' : (sel === 'mix' ? '混活／VS' : sel === 'wl' ? 'World Link' : (this.UNITS[sel] || {}).n || sel);
    const touch = this._dvTouch();
    const gErr = mode === 'gacha' && !!s.gachaErr && !(s.gachas || []).length;
    return { dvChips: chips, dvModes: this.dvModeChips(mode), dvGantt: true, dvChar: false, dvRanges: ranges,
      dvIntro: (mode === 'gacha' ? (this.SRV === 'jp' ? '各團體的普限、常駐、FES 與 WL 卡池（日服時間）' : '各團體的普限、常駐、FES 與 WL 卡池（台服預測時間）') : (this.SRV === 'jp' ? '每期活動依團體分列，混活與 WL 各一列（日服 master）' : '每期活動依團體分列，混活與 WL 各一列（台服 master）')) + '；' + (touch ? '點一條看詳情。' : '滑過看說明，點一條開詳情；也可以用 ← → 鍵逐條看。'),
      dvLabels: d ? rows.map(r => ({ name: r.name, color: r.color, h: (r.lanes.length * this.DV_LANE + this.DV_GAP) + 'px' })) : [], dvLabelTop: (this.DV_PADT + 8) + 'px',
      dvAria: '活動分布甘特圖，' + shown + (mode === 'gacha' ? ' 期卡池' : ' 期活動') + '；聚焦後用左右鍵逐條看、Enter 開詳情',
      dvLegend: legend, dvEmpty: !d && (mode === 'gacha' ? !(s.gachas || []).length && !s.gachaErr : !s.evInfo && !s.evInfoErr), dvNone: !d && (mode === 'gacha' ? !!(s.gachas || []).length : !!s.evInfo),
      dvErr: mode === 'event' ? (s.evInfoErr || '') : (gErr ? s.gachaErr : ''), dvHasErr: mode === 'event' ? !!s.evInfoErr : gErr,   // 卡池模式沒載到時以前一直是「資料載入中」
      dvTipOn: !!tip, dvTipX: tip ? tip.x + 'px' : '0', dvTipY: tip ? tip.y + 'px' : '0', dvTipN: tip ? tip.n : '', dvTipSub: tip ? tip.sub : '', dvTipColor: tip ? tip.color : 'var(--accent)',
      dvMeta: d ? ('範圍 ' + f(d.start) + ' 至 ' + f(new Date(d.end - 1)) + ' · ' + (selName ? selName + '：' : '') + shown + (mode === 'gacha' ? ' 期卡池（普限、常駐、FES、WL 池）' : ' 期活動（含未開的）')) : '' };
  }
  dvDraw(full) {
    const c = this._dvCanvas; if (!c || !c.isConnected) return;
    const d = this.dvData(); this._dvHits = []; if (!d) { c.width = 0; c.height = 0; c.style.width = '0px'; c.style.height = '0px'; return; }
    const rows = this.dvRows(d);
    const css = getComputedStyle(document.documentElement), cv = (v, fb) => (css.getPropertyValue(v) || '').trim() || fb;
    const ink = cv('--ink', '#1b2140'), muted = cv('--text-3', '#8b93ac'), grid = cv('--border', '#e3e6ef'), card2 = cv('--card-2', '#f3f5fa'), accent = cv('--accent', '#0eb3c5');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const wrap = c.parentElement, months = (d.end.getFullYear() - d.start.getFullYear()) * 12 + d.end.getMonth() - d.start.getMonth();
    // 列名改成左邊黏住的 HTML 欄（.dv-labels），畫布只畫時間軸，橫捲時看得到是哪一團；每月 180px；只看 12 個月或單一團體時 200px。月份很多時縮窄（最少 120px），畫布不超過舊 iPad 的上限（寬 16384、總面積 1677 萬像素）
    const padL = 8, padT = this.DV_PADT, padR = 16, laneH = this.DV_LANE, gap = this.DV_GAP, H = padT + rows.reduce((x, r) => x + r.lanes.length * laneH + gap, 0) + 8,
      maxW = Math.min(16384 / dpr, 16.7e6 / (H * dpr * dpr)) - padL - padR, pxM = Math.max(120, Math.min(this.state.dvRange === '12' || (this.state.dvUnit || 'all') !== 'all' ? 200 : 180, Math.floor(maxW / Math.max(1, months))));
    const sl = full || !wrap ? -1 : wrap.scrollLeft; this._dvEnds = [];   // 條已捲到列名欄後面時不畫它右邊的名字（匯出時照畫）
    const lab = wrap ? wrap.querySelector('.dv-labels') : null;
    const W = Math.max(wrap ? wrap.clientWidth - 18 - (lab ? lab.offsetWidth - 8 : 0) : 860, padL + padR + months * pxM);
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); c.style.width = W + 'px'; c.style.height = H + 'px';
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const cw = W - padL - padR, span = d.end - d.start, X = t => padL + (t - d.start) / span * cw;
    const rr = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
    const now = new Date();
    // 月格線：季首較深、一月寫年份；這個月整欄淡淡打底
    ctx.font = '11px system-ui, -apple-system, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (let m = new Date(d.start); m < d.end; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
      const nx = new Date(m.getFullYear(), m.getMonth() + 1, 1), x = X(m), x2 = Math.min(X(nx), W - padR);
      if (m.getFullYear() === now.getFullYear() && m.getMonth() === now.getMonth()) { ctx.fillStyle = card2; ctx.fillRect(x, padT - 10, x2 - x, H - padT + 10); }
      const q = m.getMonth() % 3 === 0;
      ctx.strokeStyle = grid; ctx.lineWidth = q ? 1.5 : 1; ctx.globalAlpha = q ? 1 : .6; ctx.beginPath(); ctx.moveTo(x, padT - 10); ctx.lineTo(x, H); ctx.stroke(); ctx.globalAlpha = 1;
      ctx.fillStyle = muted; ctx.font = (m.getMonth() === 0 ? 'bold ' : '') + '11px system-ui, -apple-system, sans-serif';
      ctx.fillText((m.getMonth() === 0 || m.getTime() === d.start.getTime() ? String(m.getFullYear()) + '年' : '') + (m.getMonth() + 1) + '月', (x + x2) / 2, padT - 16);
    }
    if (now > d.start && now < d.end) { const x = X(now); ctx.strokeStyle = '#e0533a'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(x, padT - 10); ctx.lineTo(x, H); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = '#e0533a'; ctx.font = 'bold 10px system-ui, -apple-system, sans-serif'; ctx.fillText('今天', x, padT - 28); }
    let y = padT;
    const tc = {};   // 卡池類型的顏色一次重畫只查一次：以前每一條都 getComputedStyle，而這裡每次 setState（滑過換說明）都會重畫
    rows.forEach(r => {
      const rh = r.lanes.length * laneH;
      ctx.font = '10.5px system-ui, -apple-system, sans-serif'; ctx.textAlign = 'left';
      r.lanes.forEach((lane, li) => lane.forEach((g, gi) => {
        const x1 = Math.max(padL, X(g.s)), x2 = Math.min(W - padR, X(g.e)), w = Math.max(12, x2 - x1), yy = y + li * laneH, bh = laneH - 7;
        const color = g.kind === 'gacha' ? (tc[g.t] || (tc[g.t] = this.dvToneColor(g.t))) : (this.DV_EV_TYPES[g.t] || ['', r.color])[1];
        const hot = this.state.dvTip && this.state.dvTip.key === (g.kind + ':' + (g.gid || g.id));
        // 已結束：實色＋斜線紋（以前降透明度，白字對比不足）
        ctx.fillStyle = color; rr(x1, yy, w, bh, 5); ctx.fill();
        if (g.e < now && !hot) { ctx.save(); rr(x1, yy, w, bh, 5); ctx.clip(); ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 3; for (let sx = x1 - bh; sx < x1 + w; sx += 8) { ctx.beginPath(); ctx.moveTo(sx, yy + bh); ctx.lineTo(sx + bh, yy); ctx.stroke(); } ctx.restore(); }
        if (hot) { ctx.strokeStyle = ink; ctx.lineWidth = 1.5; rr(x1, yy, w, bh, 5); ctx.stroke(); }
        /* 名字：條夠寬（56px）就寫在條裡，不夠就寫在右邊到下一期開始之前的空間；卡池名放不下就寫 PU 角色短名。
           截短後剩不到兩個字（右邊空間不到三個字）就改寫一位完整的 PU 角色，字級 10.5 放不下再試 9、8；都放不下才不寫 */
        const inside = w >= 56, ex = x1 + w;
        const room = inside ? w - 10 : (lane[gi + 1] ? X(lane[gi + 1].s) : W - padR) - ex - 8;
        if (!inside) this._dvEnds.push(ex);
        const mw = t => ctx.measureText(t).width, font = z => { ctx.font = z + 'px system-ui, -apple-system, sans-serif'; }, on = this.fgOn(color);
        font(10.5);
        const src = g.pu && mw(g.n) > room && mw(g.pu) < mw(g.n) ? g.pu : g.n;
        let t = src; while (t && mw(t === src ? t : t + '…') > room) t = t.slice(0, -1);
        const cut = t !== src, vsRe = /初音|鈴|連|流歌|MEIKO|KAITO/, pus = g.pu ? g.pu.split('、') : [];
        pus.sort((p, q) => (vsRe.test(q) - vsRe.test(p)) * (r.u === 'vs' ? 1 : -1));   // VS 列先寫虛擬歌手，團體列先寫團員
        let one = null;
        if (cut && t.length < (inside ? 2 : 3)) pus.some(p => [10.5, 9, 8].some(z => { font(z);
          const pw = mw(p), at = pw <= w - 4 ? 'in' : !inside && pw <= room + 4 ? 'out' : ''; if (at) one = { p, z, pw, at }; return !!at; }));
        if (one) { font(one.z);
          if (one.at === 'in') { ctx.fillStyle = on; ctx.fillText(one.p, x1 + (w - one.pw) / 2, yy + 13); }
          else if (ex > sl) { ctx.fillStyle = ink; ctx.fillText(one.p, ex + 4, yy + 13); }
        } else if (t.length > 1 && (inside || ex > sl)) { font(10.5); ctx.fillStyle = inside ? on : ink; ctx.fillText(cut ? t + '…' : t, inside ? x1 + 6 : ex + 4, yy + 13); }
        font(10.5);
        this._dvHits.push({ x1, y1: yy, x2: x1 + w, y2: yy + bh, g, color });
      }));
      y += rh + gap;
    });
    // 第一次畫（或換模式、範圍）時把「今天」捲到畫面左邊 35% 的位置，不要停在最左邊的舊月份
    const key = d.mode + '|' + (this.state.dvRange || 'all') + '|' + W;
    if (wrap && this._dvScrollKey !== key) { this._dvScrollKey = key; if (now > d.start && now < d.end) wrap.scrollLeft = Math.max(0, X(now) - wrap.clientWidth * 0.35); }
  }
  /* 滑鼠／觸控：找條、更新說明；點了就開卡池詳情或活動資料 */
  dvHit(e) {
    const c = this._dvCanvas; if (!c) return null;
    const b = c.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const h = (this._dvHits || []).find(h => x >= h.x1 && x <= h.x2 && y >= h.y1 && y <= h.y2);
    return h ? Object.assign({ px: x, py: y }, h) : null;
  }
  dvHover(e) {
    const h = this.dvHit(e), cur = this.state.dvTip;
    if (!h) { if (cur) this.setState({ dvTip: null }); return; }
    const g = h.g, key = g.kind + ':' + (g.gid || g.id);
    if (cur && cur.key === key && Math.abs(cur.cx - h.px) < 40) return;
    const f = t => (t.getMonth() + 1) + '/' + t.getDate();
    this.setState({ dvTip: { key, cx: h.px, ...this.dvTipPos(h.px + 12, h.y2 + 6), n: g.n, sub: g.tl + ' · ' + f(g.s) + '～' + f(g.e) + ' · ' + (g.kind === 'gacha' ? '點開卡池詳情' : '點看活動資料'), color: h.color } });
  }
  /* 說明框放在捲動框外層（不會被捲動框裁掉）：畫布座標換成外層座標，左右不超出框 */
  dvTipPos(px, py) {
    const c = this._dvCanvas, w = c.closest('.dv-wrap'), min = w.querySelector('.dv-labels').offsetWidth;
    return { x: Math.max(min, Math.min(c.offsetLeft + px - w.scrollLeft, w.clientWidth - 248)), y: c.offsetTop + py };
  }
  dvClick(e) {
    const h = this.dvHit(e); if (!h) return;
    if (h.g.kind === 'gacha') { if (h.g.gid) this.setState({ gachaGid: h.g.gid, dvTip: null }); }
    else { this.setState({ eiId: h.g.id, dvTip: null }); this.go('evinfo'); }
  }
  dvBind(el) {
    if (!el || el === this._dvCanvas) return;
    this._dvCanvas = el;
    el.addEventListener('mousemove', e => { if (!this._dvTouch()) this.dvHover(e); });   // 觸控點一下也會先送 mousemove
    el.addEventListener('mouseleave', () => { if (this.state.dvTip) this.setState({ dvTip: null }); });
    el.addEventListener('click', e => this.dvClick(e));
    el.style.cursor = 'pointer';
    // 鍵盤：← → 逐條移動並顯示說明，Enter 開詳情
    const wrap = el.closest('.dv-wrap');
    if (wrap && !wrap._dvKey) { wrap._dvKey = 1; wrap.addEventListener('keydown', e => this.dvKey(e, wrap));
      // 橫捲：說明框收起；有條捲進或捲出左側時才重畫
      wrap.addEventListener('scroll', () => {
        if (this._dvRaf) return;
        this._dvRaf = requestAnimationFrame(() => {
          this._dvRaf = 0; const x = wrap.scrollLeft, n = (this._dvEnds || []).filter(v => v <= x).length;
          if (this.state.dvTip && Math.abs(x - (this._dvKeySl == null ? -9 : this._dvKeySl)) > 2) this.setState({ dvTip: null });
          else if (n !== this._dvOutN) this.dvDraw();
          this._dvOutN = n;
        });
      }, { passive: true }); }
  }
  dvKey(e, wrap) {
    const H = this._dvHits || []; if (!H.length) return;
    if (e.key === 'Enter' && this._dvKi != null && H[this._dvKi]) { const h = H[this._dvKi]; e.preventDefault(); if (h.g.kind === 'gacha') { if (h.g.gid) this.setState({ gachaGid: h.g.gid, dvTip: null }); } else { this.setState({ eiId: h.g.id, dvTip: null }); this.go('evinfo'); } return; }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const order = H.map((h, i) => i).sort((a, b) => (H[a].x1 - H[b].x1) || (H[a].y1 - H[b].y1));
    let pos = order.indexOf(this._dvKi); pos = pos < 0 ? 0 : Math.max(0, Math.min(order.length - 1, pos + (e.key === 'ArrowRight' ? 1 : -1)));
    const i = order[pos], h = H[i], g = h.g; this._dvKi = i;
    const f = t => (t.getMonth() + 1) + '/' + t.getDate();
    wrap.scrollLeft = Math.max(0, h.x1 - wrap.clientWidth * 0.35); this._dvKeySl = wrap.scrollLeft;
    this.setState({ dvTip: { key: g.kind + ':' + (g.gid || g.id), cx: h.x1, ...this.dvTipPos(h.x1, h.y2 + 6), n: g.n, sub: g.tl + ' · ' + f(g.s) + '～' + f(g.e) + ' · Enter 開詳情', color: h.color } });
  }
  dvExport() {
    const c = this._dvCanvas; if (!c || !c.width) { this._toast('還沒有圖'); return; }
    this.dvDraw(true);
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d');
    // 列名在 HTML 欄裡，匯出時另外畫在左邊
    const css = getComputedStyle(document.documentElement), dpr = Math.min(2, window.devicePixelRatio || 1), LW = Math.round(140 * dpr);
    o.width = c.width + LW;
    x.fillStyle = (css.getPropertyValue('--card') || '').trim() || '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, LW, 0);
    this.dvDraw();   // 畫面還原成平常的畫法（捲出左側的條不寫名字）
    const d = this.dvData();
    if (d) { let y = this.DV_PADT; x.textAlign = 'right'; x.font = 'bold ' + Math.round(12 * dpr) + 'px system-ui, -apple-system, sans-serif'; x.fillStyle = (css.getPropertyValue('--ink') || '').trim() || '#1b2140';
      this.dvRows(d).forEach(r => { x.fillText(r.name, LW - 12 * dpr, (y + 15) * dpr); y += r.lanes.length * this.DV_LANE + this.DV_GAP; }); }
    o.toBlob(b => { if (!b) { this._toast('匯出失敗'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'distrib-' + (this.state.dvMode === 'event' ? 'events' : 'gachas') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }, 'image/png');
  }

  /* ===== 活動資料（data/event-info.js，由 tools/build-event-info.py 每天從台服 master 建置） =====
     任一期活動的時程、加成屬性與角色、活動卡（抽卡／活動商店）、排名獎勵、WL 章節與嘉年華隊伍。甘特圖的「活動」模式也讀這份。 */
  loadEvInfo() {
    if (this.state.evInfo) return Promise.resolve(this.state.evInfo);
    if (this._evInfoP) return this._evInfoP;
    this._evInfoP = (this.SRV === 'jp' ? import(scData('event-info-jp.js')) : import(scData('event-info.js'))).then(m => { const d = m.EVENT_INFO || null; this._eiRows = null; this.setState({ evInfo: d, evInfoErr: d ? '' : '活動資料是空的', evBuilt: m.BUILT || '' }); return d; })
      .catch(() => { this._evInfoP = null; this.setState({ evInfoErr: '活動資料載入失敗，點此重試' }); return null; });
    return this._evInfoP;
  }
  /* ===== 排程預測（data/schedule-forecast.js，由 tools/build-schedule-forecast.py 從兩服 master 算好） ===== */
  loadSched() {
    if (this.state.sched) return Promise.resolve(this.state.sched);
    if (this._schedP) return this._schedP;
    this._schedP = import(scData('schedule-forecast.js')).then(m => { const d = m.SCHED_FORECAST || null; this.setState({ sched: d, schedErr: d ? '' : '排程預測資料是空的' }); return d; })
      .catch(() => { this._schedP = null; this.setState({ schedErr: '排程預測資料載入失敗，點此重試' }); return null; });
    return this._schedP;
  }
  /* ===== 日服現況（data/jp-now.js 由 tools/build-jp-now.py 每天從日服 master 算好；即時榜線走 Worker 的日服中繼） =====
     台服模式也看得到（活動家族的分頁籤）；切到日服時首頁就是這一頁。 */
  loadJpNow() {
    if (!this._jnP) {
      // 資料是空的也要放掉 _jnP：「重試」會先清掉 jnErr，這裡不重跑的話就一直停在載入中
      this._jnP = import(scData('jp-now.js')).then(m => { if (!m.JP_NOW) this._jnP = null; this.setState({ jpNow: m.JP_NOW || null, jnErr: m.JP_NOW ? '' : '日服現況資料是空的' }); return m.JP_NOW; })
        .catch(() => { this._jnP = null; this.setState({ jnErr: '日服現況資料載入失敗，點此重試' }); return null; });
    }
    this.loadCards();
    this.jnLoadLive();
    clearInterval(this._jnLiveT);
    this._jnLiveT = setInterval(() => { if (this.state.page === 'jpnow' || (this.state.page === 'home' && this.SRV === 'jp')) this.jnLoadLive(); else clearInterval(this._jnLiveT); }, 120000);
    return this._jnP;
  }
  async jnLoadLive() {
    if (this._jnBusy) return;
    this._jnBusy = true;
    // 加 15 秒逾時：以前連線卡住不回時 _jnBusy 永遠放不掉，之後每 2 分鐘的重抓與「重試」鈕都被擋在上面那行
    const get = k => this.fetchT(this.GAMES_API + '/haruki/jp/event/live/' + k, { headers: { Accept: 'application/json' } }, 15000)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => JSON.parse(t.replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"')));
    try {
      const [t, b] = await Promise.allSettled([get('top100'), get('border')]);
      const top = t.status === 'fulfilled' ? t.value : null, brd = b.status === 'fulfilled' ? b.value : null;
      // 兩個都沒拿到：留著上一次的榜線只標錯誤（以前整塊清空，還把「更新於」寫成現在）
      if (!top && !brd) this.setState({ jnLiveErr: '日服即時榜線暫時拿不到' });
      else this.setState({ jnLive: top, jnBrd: brd ? this.t100Merge(brd, top) : this.bordersFromTop(top), jnLiveErr: '', jnLiveAt: Date.now() });
    } catch (e) { this.setState({ jnLiveErr: '日服即時榜線暫時拿不到' }); }
    finally { this._jnBusy = false; }
  }
  /* 頁首的「伺服器・語言」切換器，以及日服模式下只有台服資料的頁面頂端提示 */
  srvVals(s) {
    const jp = this.SRV === 'jp', L = this.LANGS.find(x => x[0] === (s.lang || 'zh-TW')) || this.LANGS[0];
    const seg = on => on ? { on: 'true', bg: 'var(--sel-tint)', fg: 'var(--ink)', sh: 'inset 0 0 0 1px var(--sel-line)' } : { on: 'false', bg: 'transparent', fg: 'var(--text-2)', sh: 'none' };
    const jpPages = this.SRV_JP.filter(p => this.PAGES[p] && p !== 'jpnow').map(p => ({ id: p, n: this.PAGES[p][0] }));
    return {
      srvJp: jp, srvTw: !jp, srvTag: jp ? '日服' : '台服', srvTagC: jp ? '#e5484d' : 'var(--accent)', langTag: L[2],
      srvTitle: '伺服器：' + (jp ? '日服' : '台服') + ' · 語言：' + L[1] + '（點擊切換）',
      srvMenu: !!s.srvMenu, srvSwitching: !!s.srvSwitching, srvSwitchTo: s.srvSwitching === 'jp' ? '正在切到日服…' : '正在切回台服…',
      srvOpts: [['tw', '台服', '台灣伺服器（繁中）'], ['jp', '日服', '日本伺服器（進度領先）']].map(([v, n, d]) => Object.assign({ v, n, d }, seg((jp ? 'jp' : 'tw') === v))),
      langOpts: this.LANGS.map(x => Object.assign({ v: x[0], n: x[1] }, seg((s.lang || 'zh-TW') === x[0]))),
      jpNmOpts: jp ? [['ja', '日文原名', '小豆沢こはね'], ['tw', '台服譯名', '小豆澤心羽']].map(([v, n, d]) => Object.assign({ v, n, d }, seg(this.JPNM === v))) : [],
      srvTwOnly: jp && this.SRV_TW_ONLY.includes(s.page),
      srvTwData: jp && !!this.SRV_TW_DATA[s.page], srvTwDataText: (jp && this.SRV_TW_DATA[s.page]) || '',
      srvTwOnlyPages: jpPages.slice(0, 8),
      langHintOn: !!s.langHint, langHintText: s.langHint === 'ja' ? 'このサイトを日本語で表示しますか？' : 'View this site in English?',
      langHintYes: s.langHint === 'ja' ? '日本語にする' : 'Switch to English', langHintNo: s.langHint === 'ja' ? 'このまま' : 'Keep Chinese',
      langHintSrv: s.langHint === 'ja' ? 'サーバー' : 'Server', langSrvChips: [['tw', s.langHint === 'ja' ? '台湾版' : 'Taiwan'], ['jp', s.langHint === 'ja' ? '日本版' : 'Japan']].map(([v, n]) => ({ v, n, on: String((s.guideSrv || this.SRV) === v) })),
    };
  }
  jnVals(s) {
    const on = s.page === 'jpnow' || (s.page === 'home' && this.SRV === 'jp');
    if (!on) return { isJpNow: false };
    const D = s.jpNow, out = { isJpNow: true, jnLoading: !D && !s.jnErr, jnErr: s.jnErr || '', jnHasErr: !!s.jnErr && !D, jnHas: !!D, jnIsJpMode: this.SRV === 'jp', jnIsTwMode: this.SRV !== 'jp' };
    if (!D) return out;
    const now = Date.now();
    const pad = v => String(v).padStart(2, '0');
    const fdt = t => { const d = new Date(t); return this.md(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const fd = t => this.ymd(t, 1);
    const jst = t => { const d = new Date(t + 9 * 3600000); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
    const left = ms => { if (ms <= 0) return '已結束'; const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000), m = Math.floor(ms % 3600000 / 60000); return d > 0 ? d + ' 天 ' + h + ' 小時' : h > 0 ? h + ' 小時 ' + m + ' 分' : m + ' 分'; };
    const EVN = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
    const GTN = { ceil: '限定／PU', normal: '一般', gift: '禮物', beginner: '新手' };
    const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
    const unitName = u => u === 'none' || !u ? '混活' : (((this.UNITS[UK[u] || u] || {}).n) || u);
    const unitColor = u => ((this.UNITS[UK[u] || u] || {}).c) || 'var(--accent)';
    const AT = a => this.SM_ATTR[a] || [a || '—', 'var(--text-3)'];
    const SKG = k => this.CL_GROUP[k] || [k || '—', 'var(--text-3)'];
    const cardChip = c => ({ img: c[5] ? this.cardImg(c[5], c[2]) : '', n: this.charName(c[1]) || '#' + c[1], nt: this.chTip(c[1]), at: AT(c[3])[0], atC: AT(c[3])[1], atIc: this.attrIc(c[3]),
      sk: SKG(c[4])[0], skC: SKG(c[4])[1], line2: (c[2] === 9 ? '生日卡' : '★' + c[2]) + (c[4] && c[4] !== 'birthday' ? ' · ' + SKG(c[4])[0] : ''), bn: c.length > 6 ? this.evBonusTxt(c[6]) : '' });
    const charsTxt = list => {
      const ids = [...new Set((list || []).map(x => x[0]))];
      if (!ids.length) return '';
      if (ids.length >= 26) return '全部 26 位角色';
      return ids.map(i => this.charName(i) || '#' + i).join('、');
    };
    out.jnVer = '日服 v' + (D.ver.app || '?');
    out.jnBuilt = '資料更新 ' + fdt(D.built);
    const evs = D.events || [];
    const cur = evs.filter(e => e[4] <= now && now < e[6]).sort((a, b) => b[4] - a[4])[0] || null;
    if (cur) {
      const running = now < cur[5];
      this._jnEnd = running ? cur[5] : 0;
      out.jnCur = {
        id: cur[0], name: cur[1], type: EVN[cur[2]] || cur[2], unit: unitName(cur[3]), unitC: unitColor(cur[3]),
        logo: this.ASSET + '/event/' + cur[7] + '/logo/logo.webp',
        when: fdt(cur[4]) + '（' + jst(cur[4]) + '）→ ' + fdt(cur[5]) + '（' + jst(cur[5]) + '）',
        state: running ? '進行中' : '已結算 · 等待公布',
        left: running ? left(cur[5] - now) : '已結算', pct: Math.max(2, Math.min(100, Math.round((now - cur[4]) / (cur[5] - cur[4]) * 100))) + '%', pctN: Math.max(0, Math.min(100, Math.round((now - cur[4]) / (cur[5] - cur[4]) * 100))),
        hasAt: !!cur[8], at: AT(cur[8])[0], atC: AT(cur[8])[1], atIc: this.attrIc(cur[8]), chars: charsTxt(cur[9]), charsTip: [...new Set((cur[9] || []).map(x => x[0]))].map(i => this.chAlt(i)).filter(Boolean).join('、'), hasChars: (cur[9] || []).length > 0,
        cards: (cur[10] || []).map(cardChip), hasCards: (cur[10] || []).length > 0, noCards: !(cur[10] || []).length,
        wl: (cur[11] || []).map(w => ({ n: '第 ' + w[0] + ' 章 · ' + (this.charName(w[1]) || '#' + w[1]), sd: this.charaSd(w[1]),
          when: fdt(w[2]) + '～' + fdt(w[3]), on: w[2] <= now && now < w[3], bg: (w[2] <= now && now < w[3]) ? 'var(--cta)' : 'var(--card-2)', fg: (w[2] <= now && now < w[3]) ? '#fff' : 'var(--text-2)' })),
      };
      out.jnCur.hasWl = out.jnCur.wl.length > 0;
    } else this._jnEnd = 0;
    out.jnHasCur = !!cur; out.jnNoCur = !cur;
    const evRow = e => ({ id: e[0], name: e[1], type: EVN[e[2]] || e[2], unit: unitName(e[3]), unitC: unitColor(e[3]), logo: this.ASSET + '/event/' + e[7] + '/logo/logo.webp',
      when: fd(e[4]) + '～' + fd(e[5]), at: e[8] ? AT(e[8])[0] : '', atC: AT(e[8])[1], atIc: e[8] ? this.attrIc(e[8]) : '', soon: e[4] > now ? left(e[4] - now) + '後開始' : '', q: 'eiId=' + e[0] });
    out.jnNext = evs.filter(e => e[4] > now).map(evRow);
    out.jnHasNext = out.jnNext.length > 0; out.jnNoNext = !out.jnHasNext;   // 沒公布下一期也留卡片說明，不再整張消失
    out.jnPast = evs.filter(e => e[6] <= now || (e[5] <= now && e !== cur)).sort((a, b) => b[4] - a[4]).map(evRow);
    /* 即時榜線（Haruki 日服追蹤器，約 10～20 秒更新一次） */
    const tiers = this.bordersOf(s.jnBrd), top = this.ranksOf(s.jnLive);
    const want = [1, 2, 3, 10, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000];
    out.jnTiers = want.map(r => { const x = (r <= 100 ? top.find(y => y.rank === r) : null) || tiers.find(y => y.rank === r); return x && x.score != null ? { r: this.tier(r), v: this.n(x.score), top: r <= 3 } : null; }).filter(Boolean);
    out.jnTop = top.slice(0, 10).map(x => ({ r: x.rank, n: x.name || '—', v: this.n(x.score), medal: x.rank <= 3, mc: ['', this.txt('#f5b301'), this.txt('#9aa5b1'), this.txt('#cd7f32')][x.rank] || 'var(--text-3)' }));
    out.jnHasLive = out.jnTiers.length > 0 || out.jnTop.length > 0;
    out.jnNoTop = !out.jnTop.length && !!(s.jnLiveErr || s.jnLiveAt);   // 抓過了卻沒有前十：給重試鈕，不留空卡
    out.jnGridHold = (!out.jnHasLive && !s.jnLiveErr) ? 'hold' : '';   // 日服榜線還在路上：先撐住兩張卡的高度，到了不會把下面推走
    out.jnLiveErr = s.jnLiveErr || '';
    out.jnLiveAt = s.jnLiveAt ? fdt(s.jnLiveAt).split(' ')[1] + ' 更新' : s.jnLiveErr ? '' : '讀取中…';   // 第一次就失敗：下面已有重試鈕，不再寫「讀取中」
    /* 卡池：開放中與即將開放（常駐池建置時已排除） */
    const gaRow = g => ({ id: g[0], name: g[1], type: GTN[g[2]] || g[2], logo: this.ASSET + '/gacha/' + g[5] + '/logo/logo.webp',
      when: g[3] > now ? fdt(g[3]) + ' 開始' : fdt(g[4]) + ' 結束', q: 'pick=gacha:' + g[0], left: g[3] > now ? left(g[3] - now) + '後開放' : '剩 ' + left(g[4] - now),
      soon: g[3] > now, pu: (g[6] || []).filter(c => c[5]).map(cardChip), hasPu: (g[6] || []).some(c => c[5]) });
    const ga = D.gachas || [];
    out.jnGaOpen = ga.filter(g => g[3] <= now && now < g[4]).sort((a, b) => (b[2] === 'ceil') - (a[2] === 'ceil') || a[4] - b[4]).map(gaRow);
    out.jnGaN0 = out.jnGaOpen.length; out.jnGaFold = out.jnGaOpen.length > 4 && !s.jnGaAll; out.jnGaFoldN = '看全部 ' + out.jnGaOpen.length + ' 個';   // 先列 4 個
    out.jnGaSoon = ga.filter(g => g[3] > now).map(gaRow);
    out.jnHasGaSoon = out.jnGaSoon.length > 0;
    out.jnGaN = out.jnGaN0 + ' 個開放中' + (out.jnGaSoon.length ? ' · ' + out.jnGaSoon.length + ' 個即將開放' : '');
    /* 新曲：依公開時間，還沒公開的標「即將公開」 */
    out.jnSongs = (D.songs || []).slice(0, 12).map(m => ({ id: m[0], t: m[1], by: [m[2], m[3]].filter((v, i, a) => v && v !== '-' && a.indexOf(v) === i).join('／'),
      img: this.ASSET + '/music/jacket/' + m[5] + '/' + m[5] + '.webp', when: m[4] > now ? left(m[4] - now) + '後公開' : fd(m[4]), soon: m[4] > now, past: m[4] <= now }));
    if (out.jnGaFold) out.jnGaOpen = out.jnGaOpen.slice(0, 4);
    out.jnSgFold = !!s.mobile && !s.jnSgAll && out.jnSongs.length > 4; out.jnSgFoldN = '看全部 ' + out.jnSongs.length + ' 首';   // 手機先列 4 首
    if (out.jnSgFold) out.jnSongs = out.jnSongs.slice(0, 4);
    /* 我的日服名次：綁定的日服 Player ID（日服模式才有；台服模式的 pid 是台服的） */
    const pd = s.pdata || {}, mine = this.SRV === 'jp' && !!s.pid;
    out.jnMeBind = this.SRV === 'jp' && !s.pid; out.jnMeOn = mine; out.jnMeTw = this.SRV !== 'jp';
    out.jnPidInput = s.pidInput || ''; out.jnPErr = s.pErr || '';
    if (mine) {
      const agoM = ms => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : Math.floor(m / 60) + ' 小時前'; };
      out.jnMe = { name: pd.name || ('玩家 ' + s.pid), id: s.pid, rank: pd.myRank ? '#' + this.n(pd.myRank) : '—', score: pd.myScore != null ? this.n(pd.myScore) : '—',
        gap: pd.myGap != null ? '距離 #' + pd.myNextRank + ' 還差 ' + this.n(pd.myGap) : (pd.myRank === 1 ? '目前第 1 名' : ''),
        h1: pd.myRounds1h != null ? pd.myRounds1h + ' 場 · +' + this.n(pd.mySpeed || 0) : '—', avg: pd.myAvg1h != null ? this.n(pd.myAvg1h) : '—',
        last: pd.myLastPlayed ? agoM(pd.myLastPlayed) : '—', h24: pd.myRounds24h != null ? pd.myRounds24h + ' 場' : '—',
        not: pd.jpNotTracked ? '這期的追蹤名單裡還沒有你：追蹤器只記前百與各段位線上的玩家（T200、T500、T1000…），進到這些名次就會出現。' : '',
        loading: !pd.myAt && !pd.jpNotTracked };
      /* 跟台服首頁一樣的帳號預覽：等級、簽名、目前隊伍（點開編組詳情）、總綜合力 */
      const P = (s.jpProf || {})[String(s.pid)] || null, deck = P && P.src ? this.jpDeckView(P) : [];
      Object.assign(out.jnMe, { hasProf: !!(P && P.src), rankLv: P && P.rank ? 'Rank ' + P.rank : '', word: (P && P.word) || '',
        deck, hasDeck: deck.length > 0, deckName: P && P.deckName ? P.deckName + ' · ' : '',
        power: pd.power != null ? this.short(pd.power) : '—', powerHint: pd.power != null ? '' : '在編組詳情計算',
        profNote: this.jpProfNote(P, true), profGo: !!(P && P.err === 'not_public'), profLoading: !!(P && P.loading) });
    }
    out.jnRes = this.JP_RES.map((g, i) => ({ cat: g[0], n: String(g[1].length), open: i === 0, items: g[1].map(x => ({ n: x[0], u: x[1], d: x[2] })) }));
    out.jnResNote = this.JP_RES_NOTE;
    return out;
  }
  sdVals(s) {
    if (s.page !== 'sched') return {};
    const D = s.sched, out = { sdLoading: !D && !s.schedErr, sdErr: s.schedErr || '', sdHasErr: !!s.schedErr && !D, sdHas: !!D };
    if (!D) return out;
    // 日服模式預設「日服未公布」（日本時間），台服的未來活動／卡池退成後面的分頁；台服模式這個分頁排在卡池後面
    const jpm = this.SRV === 'jp', R = D.rule, tab = s.schedTab || (jpm ? 'jp' : 'ev'), now = Date.now(), more = +s.schedMore || 0;
    const chip = on => on ? { on: true, bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { on: false, bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    // 標題寫「台服時間」：一律用 UTC+8 格式化（仿 fj/fjt），不再跟著裝置時區跑
    const hm = t => { const d = new Date(t + 8 * 3600000); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
    const fd = t => { const d = new Date(t + 8 * 3600000); return d.getUTCFullYear() + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + String(d.getUTCDate()).padStart(2, '0'); };
    const fdt = t => fd(t) + ' ' + hm(t);
    const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '－';
    const sg = v => (v > 0 ? '+' : '') + v;
    const EVN = { marathon: '馬拉松', cheerful_carnival: '嘉年華', world_bloom: 'World Link' };
    const RULEN = { calendar: '同一天加一年', d365: '加 365 天', d366: '加 366 天', last: '照上一期的延遲' };
    const GTN = { ceil: '限定／PU', normal: '一般', gift: '禮物', beginner: '新手' };
    const days = t => { const n = Math.ceil((t - now) / 86400000); return n <= 0 ? '進行中' : n + ' 天後'; };
    const fj = t => { const d = new Date(t + 9 * 3600000); return d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
    const fjt = t => { const d = new Date(t + 9 * 3600000); return fj(t) + ' ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
    const J = D.jp || {}, UN = { none: '混活' }; ['ln', 'mmj', 'vbs', 'wxs', 'n25'].forEach(k => { UN[k] = (this.UNITS[k] || {}).n || k; });
    const SRC = { tw: ['已確定', this.txt('#15803d')], pred: ['預測', this.txt('#b45309')], jp: ['日服未公布 · 推估', this.txt('#6d28d9')] };   // 文字安全色
    /* 角色、屬性、技能：屬性用 SM_ATTR、技能分類用卡片技能庫同一套 CL_GROUP、團名用 UNITS */
    const AT = a => this.SM_ATTR[a] || [a || '—', 'var(--text-3)'];
    const SKG = k => this.CL_GROUP[k] || [k || '—', 'var(--text-3)'];
    const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
    const unitName = u => ((this.UNITS[UK[u] || u] || {}).n) || u;
    const cardChip = c => ({ img: c.abn ? this.cardImg(c.abn, c.rar) : '', n: this.charName(c.ch) || '#' + c.ch, nt: this.chTip(c.ch), at: AT(c.at)[0], atC: AT(c.at)[1], atIc: this.attrIc(c.at),
      sk: SKG(c.sk)[0], skC: SKG(c.sk)[1], rar: c.rar === 9 ? '生日卡' : '★' + c.rar, line2: c.rar === 9 && c.sk === 'birthday' ? '生日卡' : (c.rar === 9 ? '生日卡' : '★' + c.rar) + ' · ' + SKG(c.sk)[0] });
    const charsTxt = list => {
      const ids = [...new Set((list || []).map(x => x[0]))];
      if (ids.length >= 26) return '全部 26 位角色';
      const mem = ids.filter(i => i <= 20), vs = ids.filter(i => i > 20), u = mem.length ? Math.ceil(mem[0] / 4) : 0;
      if (mem.length === 4 && mem.every(i => Math.ceil(i / 4) === u) && vs.length === 6) return unitName(['', 'light_sound', 'idol', 'street', 'theme_park', 'school_refusal'][u]) + ' 4 人＋虛擬歌手 6 人';
      return ids.map(i => this.charName(i) || '#' + i).join('、');
    };
    const CR = J.cards || {}, CA = CR.attr || {};
    out.sdTabs = (jpm ? [['jp', '日服未公布'], ['ev', '台服未來活動'], ['ga', '台服未來卡池']] : [['ev', '未來活動'], ['ga', '未來卡池'], ['jp', '日服未公布']]).concat([['back', '逐期回測'], ['rule', '延遲與規律']]).map(([v, n]) => Object.assign({ v, n, on: tab === v }, chip(tab === v)));
    out.sdHitNote = '命中＝與實際開始時間差 1 小時內（日服推估差 1 天內）。';
    // 手機先收成一行（規則＋命中率），展開才列各項命中率與資料時間；電腦版照舊全列
    out.sdRuleMore = !!s.mobile; out.sdRuleOpen = !!s.schedHero; out.sdFull = !s.mobile || !!s.schedHero; out.sdHeroC = out.sdFull ? 'full' : ''; out.sdRuleMoreLabel = s.schedHero ? '收合' : '展開';
    out.sdBrief = jpm && J.n ? '日服下一期推估命中 ' + pct(J.hit, J.n) : '台服＝日服加一年 · 近 30 期命中 ' + pct(R.ev30Hit, R.ev30N);
    out.sdIsEv = tab === 'ev' || tab === 'jp'; out.sdIsGa = tab === 'ga'; out.sdIsBack = tab === 'back'; out.sdIsRule = tab === 'rule';
    out.sdRule = '台服＝日服同一天、同一個當地時刻再加一年（活動 15:00、World Link 20:00；卡池 12:00、生日池 00:00）。現在用的規則：' + (R.activeName || '') + '，延遲 ' + Math.floor(R.lagHours / 24) + ' 天 ' + Math.round(R.lagHours % 24) + ' 小時。' + (J.n ? '日服還沒公布的期數，另外用日服自己的年度規律往後推估' + (J.horizonDays >= 360 ? '一年' : J.horizonDays + ' 天') + '，再換成台服時間。' : '');
    out.sdStats = [['已結算活動', R.evHit + '／' + R.evN, pct(R.evHit, R.evN)], ['最近 30 期', R.ev30Hit + '／' + R.ev30N, pct(R.ev30Hit, R.ev30N)], ['已確定的未來活動', R.schedHit + '／' + R.schedN, pct(R.schedHit, R.schedN)], ['卡池', R.gaHit + '／' + R.gaN, pct(R.gaHit, R.gaN)]].concat(J.n ? [['日服下一期（推估）', J.hit + '／' + J.n, pct(J.hit, J.n)]] : []).map(([n, v, p]) => ({ n, v, p }));
    out.sdBuilt = '資料時間 ' + fd(D.built) + ' · 日服 master 到第 ' + R.jpLatestEvent + ' 期、台服 master 到第 ' + R.twLatestEvent + ' 期';
    if (tab === 'ev' || tab === 'jp') {
      const isJ = tab === 'jp', EF = (D.evFuture || []).filter(r => !isJ || r[6] === 'jp'), elim = 30 + more * 30;   // 78 期一次全畫（每期帶卡圖）太重，跟卡池分頁一樣分批
      out.sdEvMore = EF.length > elim; out.sdEvMoreN = EF.length - elim;
      out.sdEvH = isJ ? '日服還沒公布的期數' : '未來活動'; out.sdEvSub = isJ ? '日本時間（UTC+9）· 照日服自己的年度規律推估' : '台服時間（UTC+8） · 有 › 的列可以點開活動資料';
      // 日服分頁：時間用日服推估的開始（r[9]），長度照同一期的台服換算（兩服同一期活動一樣長）
      // 日服未公布的共用說明只在第一期上面寫一次，各期只列日期與候選
      const j0 = EF.find(r => r[6] === 'jp'), j0id = j0 ? j0[0] : 0, jr = [...new Set(EF.filter(r => r[6] === 'jp').map(r => r[13]).filter(Boolean))].join('、');
      out.sdJpLead = ['日服未公布的期數為推估。', jr ? '日期：' + jr + '（World Link 20:00）。' : '', j0 && j0[12] ? '團體：最久沒輪到的兩團；混活約 ' + j0[12] + '%。' : '團體：最久沒輪到的兩團。', CA.n ? '屬性：左邊最可能，單期回測前兩名命中 ' + pct(CA.top2, CA.n) + '。' : '',
        CR.sitOut ? '★4 可能輪空：最近剛拿過 ★4 的角色，回測 ' + (CR.sitOut.hit || 0) + '／' + (CR.sitOut.n || 0) + '。' : ''].filter(Boolean).map(t => ({ t }));   // 一句一個節點：英日介面才逐句對得到詞典
      out.sdEvents = EF.slice(0, elim).map(r => ({ id: r[0], lead: r[0] === j0id, n: r[6] === 'jp' ? (EVN[r[2]] || r[2]) + '（推估）' : r[1], t: EVN[r[2]] || r[2], when: isJ ? fjt(r[9]) + '～' + fjt(r[9] + r[4] - r[3]) : fdt(r[3]) + '～' + fdt(r[4]), src: (SRC[r[6]] || SRC.pred)[0], srcC: (SRC[r[6]] || SRC.pred)[1],
        agree: r[6] === 'tw' ? (r[8] ? '' : '與預測不同') : '', agreeC: 'var(--bad)', days: days(isJ ? r[9] : r[3]), patch: JSON.stringify({ eiId: r[0] }), isTw: r[6] === 'tw', isJp: r[6] === 'jp', notJp: r[6] !== 'jp',
        jpWhen: r[6] === 'jp' && !isJ ? '日服推估 ' + fjt(r[9]) : '', unit: r[6] === 'jp' ? (r[2] === 'world_bloom' ? 'World Link' + (r[10] && r[10] !== 'none' ? ' · ' + (UN[r[10]] || r[10]) : ' · 跨團') : '團體候選：' + (UN[r[10]] || r[10]) + '、' + (UN[r[11]] || r[11])) : '',
        ...(() => {
          /* 已知期數：日服 master 的加成屬性、加成角色、活動卡；推估期數：屬性候選、加成角色（照第一候選團）、4★ 可能輪空 */
          const info = r[6] !== 'jp' ? (D.evInfo || {})[String(r[0])] : null;
          if (info) {
            const cards = (info[2] || []).map(c => cardChip({ ch: c[1], rar: c[2], at: c[3], sk: c[4], abn: c[5] }));
            return { hasInfo: true, hasPred: false, atN: info[0] ? AT(info[0])[0] : '', atC: AT(info[0])[1], atIc: info[0] ? this.attrIc(info[0]) : '', hasAt: !!info[0],
              chars: charsTxt(info[1]), charsTip: [...new Set((info[1] || []).map(x => x[0]))].map(i => this.chAlt(i)).filter(Boolean).join('、'), cards, hasCards: cards.length > 0 };
          }
          if (r[6] === 'jp' && r[2] !== 'world_bloom' && Array.isArray(r[14]) && r[14].length) {
            const at = r[14].map(a => ({ n: AT(a)[0], c: AT(a)[1] }));
            return { hasInfo: false, hasPred: true, predAt: at, predSit: r[15] ? '★4 可能輪空：' + (this.charName(r[15]) || '#' + r[15]) : '' };
          }
          return { hasInfo: false, hasPred: false };
        })() }));
      out.sdEvNote = (isJ ? '' : '已確定：台服 master 已有時間。預測：日服時間加一年。') + (j0 ? '推估：日服也還沒公布，越後面越不準（見「延遲與規律」）。' : '');
    }
    if (tab === 'ga') {
      const cat = s.schedCat || 'all', GF = D.gaFuture || [];
      const cats = ['all'].concat(Object.keys(D.cats || {}).filter(c => GF.some(g => g[3] === c)));
      out.sdCats = cats.map(c => Object.assign({ v: c, n: c === 'all' ? '全部 ' + GF.length : (D.cats[c].name || c) + ' ' + GF.filter(g => g[3] === c).length }, chip(cat === c)));
      const gl = GF.filter(g => cat === 'all' || g[3] === cat), lim = 60 + more * 60;
      out.sdGachas = gl.slice(0, lim).map(g => ({ id: g[0], n: g[1], t: GTN[g[2]] || g[2], cat: (D.cats[g[3]] || {}).name || g[3], when: fdt(g[4]) + '～' + fdt(g[5]), days: days(g[4]),
        pu: (g[6] || []).filter(c => c[3]).map(c => cardChip({ ch: c[1], rar: c[2], abn: c[3], at: c[4], sk: c[5] })), hasPu: (g[6] || []).some(c => c[3]),
        hint: (() => {
          const h = g[9] === 'jp' && Array.isArray(g[13]) ? g[13] : null;
          if (!h || !h.length) return '';
          const at = (h[1] || []).map(a => AT(a)[0]);
          if (h[2] === 'birthday') {
            const who = '新生日卡：' + (this.charName(h[0]) || '#' + h[0]) + ' · 技能 生日 · ';
            if (h[3] === 'cycle') return who + '屬性 ' + (at[0] || '—') + '（五年一輪，新一輪照上一輪第一年）';
            if (h[3] === 'repeat') return who + '屬性 ' + (at[0] || '—') + '（照上一輪同一年' + (at.length > 1 ? '；這一輪還沒用過的還有 ' + at.slice(1).join('、') : '') + '）';
            return who + (at.length === 1 ? '屬性 ' + at[0] + '（這一輪只剩這一種沒用過）' : '屬性候選 ' + at.join('、') + '（這一輪還沒用過的）');
          }
          return at.length ? '活動卡池：卡跟著活動的加成屬性，候選 ' + at.join(' → ') : '';
        })(),
        hintC: this.txt('#6d28d9'), ev: g[7] ? '第 ' + g[7] + ' 期' : '', hasEv: !!g[7] && g[9] !== 'jp', evTxt: g[7] && g[9] === 'jp' ? '第 ' + g[7] + ' 期（推估）' : '', evPatch: JSON.stringify({ eiId: g[7] }), src: (SRC[g[9]] || SRC.pred)[0], srcC: (SRC[g[9]] || SRC.pred)[1],
        // 「站上列表差 N 天」是給站方核對的；一般使用者只在列表沒收錄時提一句
        man: g[9] === 'jp' ? '' : !(s.me && s.me.is_admin) ? (g[8] == null ? '卡池列表尚未收錄' : '') : g[8] == null ? '站上列表沒有' : g[8] === 0 ? '站上列表一致' : '站上列表差 ' + sg(g[8]) + ' 天', manC: g[8] == null ? 'var(--text-3)' : g[8] === 0 ? 'var(--ok)' : 'var(--bad)',
        gid: g[9] !== 'jp' ? g[0] : '', role: g[9] !== 'jp' ? 'button' : 'group', tab: g[9] !== 'jp' ? '0' : '-1', cur: g[9] !== 'jp' ? 'pointer' : 'default',
        jpWhen: g[9] === 'jp' ? '日服推估 ' + fjt(g[11]) + ' · 規則：' + (g[12] || '') : '',
        conf: g[9] === 'tw' ? '' : g[10] == null ? '無回測樣本' : '信心 ' + Math.round(g[10] * 100) + '%' }));
      out.sdGaMore = gl.length > lim; out.sdGaMoreN = gl.length - lim;
      out.sdGaNote = '卡池照日服名稱分類，每一類從過去台服實際開放時間學一個修正量（周年、新春、禮物這類台服常自己排）；「站上列表」是卡池列表頁手動維護的台服排程，差幾天就標出來給站方核對。「日服未公布 · 推估」是連日服都還沒開的池：每一類用回測最準的那條規律往後推（活動池跟著推估的活動、生日池照生日前 4 天、通行證每月第一個週一、周年與新春照去年同日），名稱是照格式推的，PU 卡未知。';
    }
    if (tab === 'back') {
      const bl = (D.evBack || []).filter(r => !s.schedMiss || !r[8] || r[9]), lim = 60 + more * 60;
      out.sdBack = bl.slice(0, lim).map(r => ({ no: '第 ' + r[0] + ' 期', n: r[1], t: EVN[r[2]] || '', jp: fj(r[3]), pred: fdt(r[5]), act: fdt(r[4]), rule: RULEN[r[6]] || r[6], res: r[8] ? '命中' : '偏差 ' + sg(r[7]) + ' 小時', rc: r[8] ? 'var(--ok)' : 'var(--bad)', len: r[9] ? '長度差 ' + sg(r[9]) + ' 小時' : '', future: r[4] > now ? '（已確定，尚未開始）' : '' }));
      out.sdBackMore = bl.length > lim; out.sdBackMoreN = bl.length - lim; out.sdMissBtn = '只看偏差'; out.sdMissMark = s.schedMiss ? ' ✓' : ''; out.sdMissBg = s.schedMiss ? 'var(--cta)' : 'var(--card)'; out.sdMissFg = s.schedMiss ? '#fff' : 'var(--text-2)'; out.sdMissBd = s.schedMiss ? 'transparent' : 'var(--border)'; out.sdMissOn = !!s.schedMiss;   // 狀態交給 aria-pressed 與選中樣式，字面固定（sdMissOn 以前被吃進這行註解，aria-pressed 一直是空的）
      out.sdBackNote = '每一期只用「它之前 ' + R.window + ' 期」的命中率挑規則（四條候選：同一天加一年、加 365 天、加 366 天、照上一期的延遲），再把日服時間換成預測，跟台服 master 的實際開始時間比；一小時內算命中。長度差是台服活動期間比日服長或短多少。';
      out.sdGaBack = (D.gaBack || []).map(r => ({ id: r[0], n: r[1], cat: (D.cats[r[3]] || {}).name || r[3], jp: fj(r[4]), pred: fdt(r[6]), act: fdt(r[5]), res: r[8] ? '命中' : '偏差 ' + sg(r[7]) + ' 小時', rc: r[8] ? 'var(--ok)' : 'var(--bad)' }));
      const jl = (D.jpBack || []).filter(r => !s.schedMiss || !r[7] || !r[9]);
      out.sdJpBack = jl.slice(0, lim).map(r => ({ no: '第 ' + r[0] + ' 期', n: r[1], t: EVN[r[2]] || '', act: fjt(r[3]), pred: fjt(r[4]), rule: r[5] === 'tpl' ? '去年同日的下一期' : '結算後隔兩天 15:00', res: r[7] ? '命中' : '偏差 ' + sg(Math.round(r[6] / 24 * 10) / 10) + ' 天', rc: r[7] ? 'var(--ok)' : 'var(--bad)',
        typ: r[9] ? '' : '類型猜 ' + (EVN[r[8]] || r[8]) + '，實際 ' + (EVN[r[2]] || r[2]), unit: r[2] === 'world_bloom' ? '' : !UN[r[10]] || r[10] === 'none' ? '混活' : r[8] === 'world_bloom' ? '團體 ' + UN[r[10]] + '（猜成 World Link，沒給團體候選）' : '團體 ' + UN[r[10]] + '，候選 ' + (UN[r[11]] || r[11]) + '、' + (UN[r[12]] || r[12]) + (r[10] === r[11] ? '（第一候選中）' : r[10] === r[12] ? '（第二候選中）' : '（沒中）') }));
      out.sdJpBackMore = jl.length > lim; out.sdJpBackMoreN = jl.length - lim; out.sdHasJpBack = jl.length > 0;
      out.sdJpBackNote = '日服自己的規律，也是逐期往前驗證：每一期只拿它之前的期數，在「去年同日的下一期」與「結算後隔兩天 15:00」兩條裡挑近 ' + (R.window || 10) + ' 期命中最多的來預測日期（差一天內算命中），類型與長度照去年同一時段的那期，團體給「最久沒輪到」的前兩名。這是推估日服未公布期數的依據。';
    }
    if (tab === 'rule') {
      out.sdEras = (D.eras || []).map(e => ({ n: '第 ' + e[0] + (e[1] !== e[0] ? '–' + e[1] : '') + ' 期', lag: '+' + Math.floor(e[2] / 24) + ' 天 ' + (e[2] % 24) + ' 小時', cnt: e[3] + ' 期', from: '台服 ' + fd(e[4]) + ' 起', big: e[3] >= 10 }));
      out.sdCatRows = Object.keys(D.cats || {}).map(c => D.cats[c]).filter(c => c.n).sort((a, b) => b.n - a.n).map(c => ({ n: c.name, s: c.hit + '／' + c.n, corr: c.corr ? sg(c.corr) + ' 小時' : '無', offs: c.offsets.map(o => sg(o[0]) + ' 小時 ×' + o[1]).join('、') }));
      out.sdAnoms = (D.anomalies || []).map(a => ({ k: a[0] === 'event' ? '活動' : '卡池', id: a[1], n: a[2], act: fdt(a[3]), pred: fdt(a[4]), err: sg(a[5]) + ' 小時', note: a[6] || '' }));
      out.sdHours = (R.startHours || []).map(h => (EVN[h[0]] || h[0]) + ' ' + String(h[1]).padStart(2, '0') + ':00').join('、');
      out.sdHasJp = !!J.n;
      if (J.n) {
        out.sdJpLines = [
          '日期：' + J.activeName + '（兩條候選：去年同日的下一期 ' + (J.ruleHits || {}).tpl + '／' + J.n + '、結算後隔兩天 15:00 ' + (J.ruleHits || {}).cad + '／' + J.n + '；' + J.since + ' 年起逐期回測，差一天內算命中：' + J.hit + '／' + J.n + '，最近 30 期 ' + J.hit30 + '／' + J.n30 + '）',
          '類型：照去年同一時段那期（嘉年華已停辦就當馬拉松）：' + J.typeHit + '／' + J.n + '；World Link 季每年 4 月到 9 月，9 月底有 3 天的收尾章',
          '團體：最久沒輪到的團，第一候選 ' + J.unit1 + '／' + J.unitN + '、前兩名 ' + J.unit2 + '／' + J.unitN + '（只算團體活動；最近 60 期有 ' + J.mixed + '% 是混活）',
          '屬性：最久沒當加成屬性的排前面（World Link 沒有加成屬性不算）。' + (CA.n ? '第 ' + (CR.attrSince || 0) + ' 期起逐期回測：第一候選 ' + CA.top1 + '／' + CA.n + '、前兩名 ' + CA.top2 + '／' + CA.n + '、前三名 ' + CA.top3 + '／' + CA.n + '（亂猜 20%／40%／60%）' : ''),
          '加成角色：單團活動一定是那團 4 人＋虛擬歌手 6 人，所以跟著團體候選走；混活是跨團 5 人、World Link 是章節角色，沒有規律可猜',
          '★4：單團活動每期 3 張、屬性都是加成屬性。最近剛拿過 ★4 的團員最常輪空：' + ((CR.sitOut || {}).hit || 0) + '／' + ((CR.sitOut || {}).n || 0) + '（亂猜 25%）',
          '★4 技能（最近 ' + (CR.skillWindow || 40) + ' 期，出現的期數）：' + (CR.skills || []).map(x => SKG(x[0])[0] + ' ' + x[1]).join('、') + '；同一期很少重複，所以多半是其中三種各一張',
          '生日卡：技能一律是生日；屬性每個角色五年一輪、五種各一次（' + ((CR.bday || {}).ok || 0) + '／' + ((CR.bday || {}).cycles || 0) + ' 輪），第六年起跟五年前同一個（' + ((CR.bday || {}).repHit || 0) + '／' + ((CR.bday || {}).repN || 0) + '）'];
        out.sdChain = (J.chainBuckets || []).map(b => ({ k: '往後第 ' + b[0] + '–' + b[1] + ' 期', n: b[2] + ' 次', d1: pct(b[3], b[2]), d3: pct(b[5], b[2]), t: pct(b[4], b[2]) }));
        out.sdGaRules = Object.keys(J.gaRules || {}).map(c => J.gaRules[c]).filter(r => r.n >= 3).sort((a, b) => b.n - a.n).map(r => ({ n: r.catName, rule: r.name, s: r.hit + '／' + r.n, useC: r.hit * 10 >= r.n * 3 ? this.txt('#15803d') : 'var(--text-3)', use: r.hit * 10 >= r.n * 3 ? '採用' : '太不準，不推估' }));
        out.sdJpNote = '連鎖回測：從 2024 年起的每一期當起點，只用它之前的資料往後連推 ' + ((J.chainBuckets || []).slice(-1)[0] || [])[1] + ' 期（推估的期再當下一期的上一期），逐期跟實際比。越遠越不準是正常的：長度差一天就整條往後移一天。卡池的規則是每一類只看最近 24 個樣本挑的（排程改制過，舊規律不算數）。';
      }
      // 「做法」說明是固定文字，放在 templates/sched.html（主程式沒有預算）
    }
    return out;
  }
  eiRows() {
    const d = this.state.evInfo; if (!d) return [];
    if (!this._eiRows || this._eiRowsSrc !== d) {
      this._eiRowsSrc = d;
      this._eiRows = (d.ev || []).map(r => ({ id: r[0], name: r[1], type: r[2], unit: r[3], abn: r[4], s: r[5], a: r[6], r: r[7], d: r[8], c: r[9], de: r[10], attr: r[11], chars: r[12] || [], cards: r[13] || [], rw: r[14], wl: r[15] || [], teams: r[16] || [], m1: r[17], m2: r[18], theme: r[19], vl: r[20], bn: r[21] }));
    }
    return this._eiRows;
  }
  eiAuto(rows) {
    const now = Date.now();
    return rows.find(e => e.s <= now && now < e.c) || rows.filter(e => e.s > now).sort((a, b) => a.s - b.s)[0] || rows.filter(e => e.s <= now).sort((a, b) => b.s - a.s)[0] || rows[rows.length - 1];
  }
  /* 一期活動的加成角色標籤（活動資料、活動總覽共用）。同一位虛擬歌手的多個版本併成一個標籤。
     版本標示：全部同一團只在前面寫一次；原版＋五團都算寫「全部版本」；各人不同時標籤後面放團徽 */
  evChars(ev) {
    const out = {};
    const by = new Map(); ev.chars.forEach(([cid, u]) => { if (!by.has(cid)) by.set(cid, []); if (u && !by.get(cid).includes(u)) by.get(cid).push(u); });
    const vs = [...by].filter(x => x[0] > 20).map(x => x[1]), same = vs.length > 0 && vs.every(u => u.length === 1 && u[0] === vs[0][0]), all = vs.length > 0 && vs.every(u => u.length >= 6);
    out.eiVsUnit = same && vs[0][0] !== 'vs' && this.UNITS[vs[0][0]] ? this.fmt(this.tl('VS（{0} 版）'), this.tl(this.UNITS[vs[0][0]].n)) : ''; out.eiVsAll = all;
    out.eiChars = [...by].map(([cid, us]) => ({ n: this.charName(cid) || '#' + cid, img: this.charaSd(cid), col: this.CHARA_COLOR[cid] || 'var(--border)',
      us: cid > 20 && !same && !all ? us.filter(u => this.UNITS[u]).map(u => ({ ic: 'img/unit/' + u + '.webp', n: this.fmt(this.tl('{0} 版'), this.tl(this.UNITS[u].n)) })) : [] }));
    return out;
  }
  eiVals(s) {
    if (s.page !== 'evinfo') return {};
    const rows = this.eiRows(), out = { eiLoading: !rows.length && !s.evInfoErr, eiErr: s.evInfoErr || '', eiHasErr: !!s.evInfoErr && !rows.length, eiHas: rows.length > 0 };
    if (!rows.length) return out;
    const now = Date.now(), cur = this.eiAuto(rows);
    const ev = rows.find(e => e.id === +s.eiId) || cur;
    const idx = rows.indexOf(ev), prev = rows[idx - 1], next = rows[idx + 1];
    // 時程照伺服器時區寫（標題標明是哪一區），不跟裝置時區走
    const f = ms => ms ? this.srvT(ms).replace(/(^|\/)0/g, '$1') : '—';
    const fd = ms => ms ? new Date(+ms + (this.SRV === 'jp' ? 9 : 8) * 36e5).toISOString().slice(0, 10).replace(/-/g, '/') : '—';
    out.eiTz = (now >= ev.c ? fd(ev.s).slice(0, 4) + ' 年 · ' : '') + (this.SRV === 'jp' ? '日本時間' : '台灣時間');   // 已結束的活動補年份
    const chip = (on, c) => on ? { on: true, bg: c || 'var(--cta)', fg: '#fff', bd: 'transparent' } : { on: false, bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    out.eiId = ev.id; out.eiName = ev.name; out.eiNo = '第 ' + ev.id + ' 期';
    out.eiType = (this.DV_EV_TYPES[ev.type] || [ev.type])[0]; out.eiTypeColor = (this.DV_EV_TYPES[ev.type] || ['', '#8b93ac'])[1]; out.eiTypeFg = this.fgOn(out.eiTypeColor);
    out.eiUnit = ev.unit ? this.UNITS[ev.unit].n : (ev.type === 'world_bloom' ? '' : '混活');   // World Link 已寫在類型標籤
    out.eiLogo = ev.abn ? this.ASSET + '/event/' + ev.abn + '/logo/logo.webp' : ''; out.eiHasLogo = !!ev.abn;
    out.eiBg = ev.abn ? this.ASSET + '/event/' + ev.abn + '/screen/bg.webp' : '';
    const phase = now < ev.s ? ['未開始', '距開始 ' + this.dur(ev.s - now), '#8b93ac'] : now < ev.a ? ['進行中', '剩 ' + this.dur(ev.a - now), 'var(--ok)'] : now < ev.r ? ['結算中', '排名公布 ' + f(ev.r), '#b07500'] : now < ev.c ? ['已結算', '活動結束 ' + f(ev.c), '#d6336c'] : ['已結束', fd(ev.s) + ' – ' + fd(ev.c), '#5d6884'];
    out.eiPhase = phase[0]; out.eiPhaseSub = phase[1]; out.eiPhaseColor = phase[2];
    out.eiRange = fd(ev.s) + '～' + fd(ev.a) + (ev.c && ev.c !== ev.a ? '（' + fd(ev.c).slice(5) + ' 關閉）' : '');   // 期間終點跟活動總覽一樣用結算時間
    { const nb = e => e ? { on: true, id: e.id, no: '第 ' + e.id + ' 期', t: e.name, img: e.abn ? this.ASSET + '/home/banner/' + e.abn + '/' + e.abn + '.webp' : '' } : { on: false, id: 0, no: '', t: '', img: '' }; out.eiPv = nb(prev); out.eiNx = nb(next); out.eiBuilt = this.builtTxt(s.evBuilt); }   // 頁尾上一期／下一期小卡
    out.eiPrevN = prev ? '← 第 ' + prev.id + ' 期' : ''; out.eiPrevId = prev ? prev.id : 0; out.eiNextN = next ? '第 ' + next.id + ' 期 →' : ''; out.eiNextId = next ? next.id : 0;
    out.eiCurId = cur.id; out.eiIsCur = cur.id === ev.id; out.eiCurN = cur.id === ev.id ? '' : '回到本期（第 ' + cur.id + ' 期）';
    const q = this.zq(s.eiQ);
    out.eiQ = s.eiQ || ''; out.eiResults = q ? rows.filter(e => this.zk(e.name).includes(q) || String(e.id) === q).slice(-12).reverse().map(e => ({ id: e.id, n: '第 ' + e.id + ' 期 · ' + e.name, sub: fd(e.s) + ' · ' + (this.DV_EV_TYPES[e.type] || [e.type])[0] })) : [];
    { const allN = q ? rows.filter(e => this.zk(e.name).includes(q) || String(e.id) === q).length : 0;
      out.eiNoResults = !!q && !allN; out.eiMoreN = allN > 12 ? '還有 ' + (allN - 12) + ' 筆，請輸入更精確的關鍵字' : ''; }
    out.eiHasResults = out.eiResults.length > 0;
    /* 時程 */
    const tl = [{ t: ev.s, n: '活動開始', d: '開始累積活動 P、活動商店開放' }];
    if (ev.type === 'cheerful_carnival') { if (ev.m1) tl.push({ t: ev.m1, n: '中場發表 ①', d: '嘉年華隊伍第一次中間結果' }); if (ev.m2) tl.push({ t: ev.m2, n: '中場發表 ②', d: '第二次中間結果' }); }
    if (ev.type === 'world_bloom') ev.wl.forEach(ch => tl.push({ ch: 1, t: ch[2], n: '第 ' + ch[0] + ' 章開始', d: ch[1] ? this.fmt(this.tl('{0} 章節，{1} 結算'), this.tl(this.charName(ch[1])) || '#' + ch[1], f(ch[3])) : this.fmt(this.tl('終章，{0} 結算'), f(ch[3])) }));
    tl.push({ t: ev.a, n: '結算', d: '停止計分，之後的場次不算活動 P' }, { t: ev.r, n: '排名公布', d: '最終排名與榜線確定' }, { t: ev.d, n: '獎勵發放', d: '排名獎勵（稱號、水晶、素材）入帳' }, { t: ev.c, n: '活動結束', d: '活動頁面關閉' }, { t: ev.de, n: '活動商店截止', d: '活動 P 兌換到此為止，記得換完' });
    // 先去掉沒有時間的項目再排序、再找「現在」：以前在沒過濾的列表上算序號，舊活動缺 ev.de 時高亮會偏一格
    const tl2 = tl.filter(x => x.t).sort((a, b) => a.t - b.t);
    // 全部節點都過了（早就結束的活動）：不標「現在」、不亮點，也不再列各節點的說明（WL 章節的角色與結算時間照列）
    const over = tl2.length > 0 && now >= tl2[tl2.length - 1].t;
    let curIdx = -1; if (!over) tl2.forEach((x, i) => { if (x.t <= now) curIdx = i; });
    out.eiTimeline = tl2.map((x, i) => ({ n: x.n + (i === curIdx ? '（現在）' : ''), d: over && !x.ch ? '' : x.d, t: f(x.t), full: fd(x.t) + ' ' + f(x.t).split(' ')[1], done: x.t <= now, cur: i === curIdx, after: x.t > ev.a, bt: x.t > ev.a ? '1px dashed var(--border-2)' : '1px solid var(--border)', dot: x.t <= now ? (i === curIdx ? 'var(--accent)' : 'var(--text-3)') : 'var(--border-2)', fg: x.t <= now ? 'var(--text)' : 'var(--text-2)' }));
    const total = ev.a - ev.s; out.eiProg = total > 0 ? Math.max(0, Math.min(100, Math.round((now - ev.s) / total * 100))) + '%' : '0%';
    /* 加成 */
    const A = this.SM_ATTR[ev.attr]; out.eiAttr = A ? A[0] : (ev.attr || '—'); out.eiAttrSuf = ev.attr === 'all' ? '' : '屬性';   // 「全屬性」本身就帶「屬性」
    out.eiAttrColor = A ? A[1] : '#8b93ac'; out.eiAttrIc = this.attrIc(ev.attr); out.eiHasAttr = !!ev.attr;
    Object.assign(out, this.evChars(ev));
    out.eiHasChars = out.eiChars.length > 0;
    const all = ev.attr === 'all';   // 回憶活（Memories）：五種屬性都算，加成角色只有該團 4 人
    // 加成 % 照 ev.bn（[屬性, 角色, 都中, 例外]，master eventDeckBonuses，跟 /bonuscards 同一份）：第 1～35 期、WL 終章不是 25%。第 1～35 期與回憶活的活動卡沒有額外加成，那句就不寫
    const [ba, bc, bb, bx] = ev.bn || [0, 0, 0], cx = ev.cards.some(c => +c[6]) ? '；當期活動卡另外加（見下）。' : '。';
    const odd = (bx || []).map(x => this.fmt(this.tl('{0}例外：角色 +{1}%、都中 +{2}%。'), this.tl(this.charName(x[0])) || '#' + x[0], x[1], x[2])).join(' ');
    out.eiBonusHead = all ? '團員 +' + bb + '% · 其他卡 +' + ba + '%' : ba && bc ? (ba === bc ? '屬性＋角色各 +' + ba + '%' : '屬性 +' + ba + '% · 角色 +' + bc + '%') : ba ? '屬性 +' + ba + '%' : bc ? '角色 +' + bc + '%' : '依活動規則';
    out.eiBonusNote = all ? '回憶活：五種屬性的卡都有加成，該團團員的卡加更多' + cx
      : ev.type === 'world_bloom' ? (bc ? '隊上每張加成角色的卡 +' + bc + '%；' : '') + '隊內 3／4／5 種屬性 ＝ +75／100／125%' + cx
      : ba ? '隊上每張同屬性卡 +' + ba + '%、每張加成角色的卡 +' + bc + '%，兩者都中 +' + bb + '%' + cx : bc ? '隊上每張加成角色的卡 +' + bc + '%' + cx : '這期沒有屬性加成資料。';
    out.eiBonusOdd = !all && ev.type !== 'world_bloom' && ba ? odd : '';   // 例外句獨立一段：跟前一句接在一起時整段對不到詞典
    /* 活動卡 */
    const rar = r => r === 9 ? '生日' : '★' + r;
    const card = c => ({ id: c[0], img: c[4] ? this.cardImg(c[4], c[2]) : '', n: c[5] || ('#' + c[0]), ch: this.charName(c[1]) || '', rar: rar(c[2]), attrColor: (this.SM_ATTR[['cool', 'happy', 'mysterious', 'cute', 'pure'][c[3]]] || ['', '#8b93ac'])[1],
      patch: JSON.stringify({ dbPick: { kind: 'card', id: c[0] } }),
      bonus: c[6] ? this.evBonusTxt(c[6]) + (c[7] ? '（隊長 +' + c[7] + '%）' : '') : this.evBonusTxt(0), col: this.CHARA_COLOR[c[1]] || 'var(--border)' });
    out.eiGachaCards = ev.cards.filter(c => !c[8]).map(card); out.eiShopCards = ev.cards.filter(c => c[8]).map(card);
    out.eiHasGachaCards = out.eiGachaCards.length > 0; out.eiHasShopCards = out.eiShopCards.length > 0;
    out.eiCardsNote = ev.cards.length ? '抽卡取得的是當期卡池的 ★4（WL 為各章節角色卡），活動商店的 ★3／★2 用活動 P 兌換（排名獎勵不送卡）。' : now >= ev.s ? '這期沒有新的活動卡。' : '這期還沒有活動卡資料。';
    const gs = (s.gachas || []).filter(g => String(g.eid) === String(ev.id)).map(g => { const tn = this.tone(g.t), a = this.pd(g.s), b = this.pd(g.e); const pk = (s.gachaPk || {})[String(g.id)]; return { gid: String(g.id || ''), n: this.gn(g.n), t: tn.label, bg: tn.bg, fg: tn.fg, range: this.dr(a, b), pu: pk ? pk.cards.map(c => ({ img: this.cardImg(c[4], c[2]), n: c[5], ch: this.charName(c[1]) || '', chS: this.charShort(c[1]) || this.charName(c[1]) || '' })) : [], hasPu: !!(pk && pk.cards.length) }; });
    out.eiGachas = gs; out.eiHasGachas = gs.length > 0;
    /* 排名獎勵 */
    const D = s.evInfo, tiers = (D.rw || {})[ev.rw] || [], items = D.it || [], hn = D.hn || {}, hg = D.hg || {}, mn = D.mn || {}, tk = D.tk || {}, pf = D.pf || {}, AS = this.ASSET;
    /* 道具的名稱與圖都從 master 來（build-event-info.py 帶過來）：稱號用底圖＋名次圖，其他用遊戲內縮圖 */
    const itemOf = i => { const it = items[i] || ['', 0, 0]; const [t, id, q] = it, x = q ? '×' + this.n(q) : '';
      if (t === 'honor') { const h = hn[id] || [], g = hg[h[1]] || []; const ranked = /^(第\s*\d+\s*名|TOP\s*\d+)$/i.test(h[0] || '');
        if (!this.HON) this.honLoad();
        const hv = this.honV({ name: h[0] || '', assetbundleName: h[2] || '', honorRarity: { l: 'low', m: 'middle', h: 'high', x: 'highest' }[h[3]] || 'low', levels: [{}] }, g[1] && g[1] !== h[2] ? { backgroundAssetbundleName: g[1] } : {}, {});
        return { hon: 1, n: h[0] || '稱號 #' + id, img: g[1] ? AS + '/honor/' + g[1] + '/degree_main.webp' : '', rank: ranked && h[2] ? AS + '/honor/' + h[2] + '/rank_main.webp' : '', honor: !!g[1] && !hv, hv, hasHv: !!g[1] && !!hv, thumb: false, q: '' }; }
      if (t === 'jewel') return { n: '水晶', img: AS + '/thumbnail/common_material/jewel.webp', thumb: true, q: x };
      if (t === 'coin') return { n: '金幣', img: AS + '/thumbnail/common_material/coin.webp', thumb: true, q: x };
      if (t === 'skill_practice_ticket') return { n: tk[id] || ('技能升級譜 #' + id), img: AS + '/thumbnail/skill_practice_ticket/ticket' + id + '.webp', thumb: true, q: x };
      if (t === 'material') return { n: mn[id] || ('素材 #' + id), img: this.matImg(id), thumb: true, q: x };
      if (t === 'player_frame') { const f = pf[id] || []; return { n: (f[0] || '頭像框') + (f[1] ? ' · ' + (this.charName(f[1]) || '#' + f[1]) : ''), img: f[1] ? this.charaSd(f[1]) : '', thumb: !!f[1], q: '' }; }
      return { n: t + ' #' + id, img: '', thumb: false, q: x }; };
    /* 稱號以外獎勵相同的相鄰名次併成一列。預設只列常用名次所在的幾列、每列一張稱號圖；展開後列出全部區間與各名次的稱號 */
    const rwAll = !!s.eiRwAll, grp = [];
    tiers.forEach(t => {
      const its = t[2].map(itemOf), hon = its.filter(x => x.hon), rest = its.filter(x => !x.hon), k = JSON.stringify(t[2].filter((x, i) => !its[i].hon).map(x => items[x])), g = grp[grp.length - 1];
      if (g && g.k === k && !!g.hon.length === !!hon.length && t[0] === g.b + 1) { g.b = t[1]; g.hon = g.hon.concat(hon); } else grp.push({ k, a: t[0], b: t[1], hon, rest });
    });
    const usual = grp.filter(g => [10, 100, 500, 1000, 5000, 10000].some(r => g.a <= r && r <= g.b)), short = usual.length > 0 && usual.length < grp.length;
    out.eiRewardsShown = (rwAll || !short ? grp : usual).map(g => ({ rank: g.a === g.b ? '第 ' + this.n(g.a) + ' 名' : this.n(g.a) + ' – ' + this.n(g.b) + ' 名', bg: g.b <= 10 ? 'color-mix(in oklab,var(--accent) 7%,transparent)' : 'transparent',
      items: (rwAll || g.hon.length < 2 ? g.hon : [Object.assign({}, g.hon[0], { n: '共 ' + g.hon.length + ' 種稱號' })]).concat(g.rest) }));
    out.eiRwMore = short ? (rwAll ? '收起' : '顯示全部（' + grp.length + ' 段）') : '';
    out.eiHasRewards = grp.length > 0; out.eiRewardNote = grp.length ? '' : '這期還沒有排名獎勵資料。';
    /* WL 章節、嘉年華 */
    out.eiIsWl = ev.type === 'world_bloom'; out.eiWl = ev.wl.map(ch => ({ no: '第 ' + ch[0] + ' 章', n: ch[1] ? this.charName(ch[1]) || '#' + ch[1] : '終章', img: ch[1] ? this.charaSd(ch[1]) : '', t: fd(ch[2]) + ' ' + f(ch[2]).split(' ')[1] + '～' + fd(ch[3]) + ' ' + f(ch[3]).split(' ')[1], cur: now >= ch[2] && now < ch[4], done: now >= ch[4] }));
    out.eiIsCc = ev.type === 'cheerful_carnival'; out.eiTeams = ev.teams.map(t => ({ n: t[1] })); out.eiTheme = ev.theme || '';
    out.eiStoryPatch = JSON.stringify({ stTab: 'event', stEvent: ev.id, dbq: '' });
    out.eiBorderPatch = JSON.stringify({ pastEv: String(ev.id), pastQuery: '', pastWlCh: 0, pastMore: false });
    // 上一期／下一期直接寫出期數（以前固定文字，看不出會切到哪一期）
    out.eiChips = [['cur', '本期'], ['prev', prev ? out.eiPrevN : '上一期'], ['next', next ? out.eiNextN : '下一期']].map(([v, n]) => Object.assign({ v, n, dis: (v === 'prev' && !prev) || (v === 'next' && !next) }, chip(v === 'cur' && cur.id === ev.id), v === 'cur' ? {} : { on: undefined }));   // 上一期、下一期是動作鈕，不給 aria-pressed
    return out;
  }

  /* ===== 理論技能倍率表 =====
     數字在建置時就算好（tools/build-skill-table.py → data/skill-table.js）：日服 cards master 有 34 MB，
     不可能在瀏覽器裡算；這裡只負責把兩服的結果排成表、把選中的格攤成兩排卡。 */
  /* 屬性的遊戲原圖示（img/attr/*.webp，tools/build-webp.py 從同名 PNG 無損轉出，小三成）：a 可以是鍵（'cute'）或 cards-index 的編號（0 cool…4 pure） */
  attrIc(a) { const k = typeof a === 'number' ? ['cool', 'happy', 'mysterious', 'cute', 'pure'][a] : a; return this.SM_ATTR[k] ? 'img/attr/' + k + '.webp' : ''; }   // all（全屬性）是 img/attr/all.png：五屬性色的圓餅
  // all：加成屬性不只一種（回憶活 Memories 五屬性都算；tools/card_facts.py 的 bonus_attr），顯示「全屬性」
  SM_ATTR = { cute: ['可愛', this.txt('#ff6ba0')], cool: ['帥氣', this.txt('#4d8ef5')], pure: ['純真', this.txt('#7fcf3f')], happy: ['快樂', this.txt('#ffaa1c')], mysterious: ['神秘', this.txt('#9d62d8')], all: ['全屬性', this.txt('#5d6884')] };   // 文字安全色（txt）
  SM_SKT = { 15: '團分', 16: '團分', 17: '團分', 18: '團分', 19: '團分', 22: '角色等級型', 23: '吸技', 24: '混團' };
  loadSkillTable() {
    return this.dbRun('skillTable', async () => {
      const m = await import(scData('skill-table.js'));
      return m.SKILL_TABLE;
    });
  }
  /* ===== 我的卡：用建置時同一套規則，算使用者手上（收集率頁勾選的）卡在每一格能組到多少 =====
     pool 一列 = [id, 角色, 本團, 屬性, 稀有度, VS 支援團, basic, 團分每人, 團分條件團, 吸技比例, 吸技上限, 混團表, 技能id]，
     規則與 tools/build-skill-table.py 的 team_values／mult_of 逐行對應，改一邊要改另一邊。 */
  smUnitsOf(r) { return r[1] <= 20 ? [r[2]] : (r[5] >= 0 ? [5, r[5]] : [5]); }
  smTeamValues(team) {
    const units = team.map(r => this.smUnitsOf(r));
    const base = team.map((r, i) => {
      let v = r[6];
      if (r[7]) {
        let others = 0, all = team.length === 5;
        units.forEach((u, j) => { const has = u.includes(r[8]); if (j !== i && has) others++; if (!has) all = false; });
        v += r[7] * others + (all ? r[7] : 0);
      }
      if (r[11]) {
        const own = r[1] <= 20 ? r[2] : 5, d = new Set();
        units.forEach(us => us.forEach(u => { if (u !== own) d.add(u); }));
        let add = 0; r[11].forEach(([n, val]) => { if (n <= d.size && val > add) add = val; });
        v += add;
      }
      return v;
    });
    return team.map((r, i) => {
      let v = base[i];
      if (r[9]) { let best = 0; base.forEach((b, j) => { if (j !== i && b > best) best = b; }); v += Math.min(r[10], Math.floor(best * r[9] / 100)); }
      return v;
    });
  }
  smMult(values) {
    if (!values.length) return 0;
    const vs = values.slice().sort((a, b) => b - a);
    return Math.round((vs[0] + 100 + vs.slice(1).reduce((x, y) => x + y, 0) / 5) / 100 * 1000) / 1000;
  }
  smMine(T, key) {
    const own = this.ownSet(); if (!own.size || !T.tw.pool) return null;
    let unit = -1, attr = -1;
    if (key.startsWith('u:')) unit = T.units.indexOf(key.slice(2));
    else if (key.startsWith('a:')) attr = T.attrs.indexOf(key.slice(2));
    else { const [u, at] = key.split(':'); unit = T.units.indexOf(u); attr = T.attrs.indexOf(at); }
    const pool = T.tw.pool.filter(r => own.has(r[0]) && (attr < 0 || r[3] === attr) && (unit < 0 || this.smUnitsOf(r).includes(unit)));
    const est = r => r[6] + ((r[7] && (unit < 0 || r[8] === unit)) ? r[7] * 5 : 0) + r[10];   // 與建置相同的粗估：團分當滿隊、吸技當滿
    const byChar = new Map();
    pool.forEach(r => { const v = est(r); const lst = byChar.get(r[1]) || []; lst.push([v, r]); byChar.set(r[1], lst); });
    let team;
    if (unit >= 0) {   // 同團：每人最佳 → 取前五 → 實際重算（同 solve_same_unit）
      const top5 = m => Array.from(m.values()).map(lst => lst.sort((x, y) => y[0] - x[0] || y[1][4] - x[1][4])[0]).sort((x, y) => y[0] - x[0]).slice(0, 5).map(x => x[1]);
      team = top5(byChar);
      if (unit === 5) {   // VS：五張同一個支援團時吃得到那一團的團分，五個支援團各算一次取最高
        let best = this.smMult(this.smTeamValues(team));
        for (let su = 0; su < 5; su++) {
          const m = new Map();
          pool.forEach(r => { if (r[5] !== su) return; const lst = m.get(r[1]) || []; lst.push([r[6] + (r[7] && r[8] === su ? r[7] * 5 : 0) + r[10], r]); m.set(r[1], lst); });
          if (m.size < 5) continue;
          const t = top5(m), v = this.smMult(this.smTeamValues(t));
          if (v > best) { best = v; team = t; }
        }
      }
    } else {           // 同色不限團：每人留兩張、取前 16 做五人組合（同 solve_same_attr）
      const picks = [];
      byChar.forEach(lst => { lst.sort((x, y) => y[0] - x[0]); picks.push(...lst.slice(0, 2)); });
      picks.sort((x, y) => y[0] - x[0]);
      const top = picks.slice(0, 16).map(x => x[1]);
      if (top.length <= 5) team = top;
      else {
        let best = null;
        const n = top.length, idx = [0, 1, 2, 3, 4];
        for (;;) {
          const t = idx.map(i => top[i]);
          if (new Set(t.map(r => r[1])).size === 5) { const m = this.smMult(this.smTeamValues(t)); if (!best || m > best.m) best = { m, t }; }
          let k = 4; while (k >= 0 && idx[k] === n - 5 + k) k--;
          if (k < 0) break;
          idx[k]++; for (let j = k + 1; j < 5; j++) idx[j] = idx[j - 1] + 1;
        }
        team = best ? best.t : top.slice(0, 5);
      }
    }
    if (!team.length) return { m: 0, cards: [], values: [], n: pool.length, chars: byChar.size };
    const values = this.smTeamValues(team);
    const order = values.map((v, i) => i).sort((i, j) => values[j] - values[i]);
    return { m: this.smMult(values), cards: order.map(i => team[i]), values: order.map(i => values[i]), n: pool.length, chars: byChar.size };
  }
  smView() {
    const s = this.state, T = s.skillTable;
    const out = { isSkillMult: true, smReady: !!T, smLoading: !T && !s.dbErr, smErr: T ? '' : (s.dbErr || '') };
    if (!T) return out;
    const own = this.ownSet(), hasOwn = own.size > 0 && !!T.tw.pool;
    /* 「我的」倍率每格都要算，但只有持有清單或資料換了才需要重算 */
    const mk = (s.rOwnV || 0) + '|' + (T.builtAt || 0) + '|' + own.size;
    if (!this._smMine || this._smMine.k !== mk) this._smMine = { k: mk, c: {} };
    const mine = key => { if (!hasOwn) return null; const c = this._smMine.c; if (!(key in c)) c[key] = this.smMine(T, key); return c[key]; };
    out.smHasOwn = hasOwn;
    const uKey = u => this.UNIT_OF[T.units.indexOf(u)];
    const uName = u => (this.UNITS[uKey(u)] || {}).n || u;
    const aName = a => (this.SM_ATTR[a] || [a])[0], aColor = a => (this.SM_ATTR[a] || [a, '#8b93ac'])[1];
    const nmOf = {}; (s.rateCards || []).forEach(x => { nmOf[x[0]] = x[7]; });   // 日服那排盡量用台服卡名
    const fmt = m => m == null ? '—' : m.toFixed(2);
    /* lbl：格子的可讀名稱（報讀器只念數字聽不出是哪一格）。日服較高時用中性強調色加「↑」，不用紅色（紅色容易被讀成退步） */
    const cell = (k, tw, jp, lbl) => {
      const a = tw ? tw.m : null, b = jp ? jp.m : null;
      const d = (a != null && b != null) ? Math.round((b - a) * 100) / 100 : 0;
      const on = s.smPick === k, me = mine(k);
      return { k, tw: fmt(a), jp: fmt(b), delta: d > 0 ? '↑' + d.toFixed(2) : '', jpColor: d > 0 ? 'var(--accent-deep)' : 'var(--text-3)', on,
        label: lbl + '：台服 ' + fmt(a) + '，日服 ' + fmt(b) + (d > 0 ? '（日服高 ' + d.toFixed(2) + '）' : '') + (hasOwn && me && me.cards.length === 5 ? '，我的 ' + fmt(me.m) : ''),
        mine: hasOwn ? (me && me.cards.length === 5 ? '我 ' + fmt(me.m) : '我 —') : '',
        bg: on ? 'color-mix(in oklab,var(--accent) 14%,transparent)' : 'transparent', ring: on ? 'inset 0 0 0 2px var(--accent)' : 'none' };
    };
    out.smAttrs = T.attrs.map(a => ({ name: aName(a), color: aColor(a), ic: this.attrIc(a) }));
    const uIc = u => 'img/unit/' + uKey(u) + '.webp';
    out.smRows = T.units.map(u => ({ name: uName(u), ic: uIc(u), cells: T.attrs.map(a => cell(u + ':' + a, T.tw.cells[u + ':' + a], T.jp.cells[u + ':' + a], uName(u) + ' ' + aName(a))) }));
    out.smUnitRows = T.units.map(u => Object.assign({ name: uName(u), ic: uIc(u) }, cell('u:' + u, T.tw.unit[u], T.jp.unit[u], uName(u) + ' 不限屬性')));
    out.smAttrRows = T.attrs.map(a => Object.assign({ name: aName(a), color: aColor(a), ic: this.attrIc(a) }, cell('a:' + a, T.tw.attr[a], T.jp.attr[a], aName(a) + ' 不限團體')));
    const built = T.builtAt ? new Date(T.builtAt) : null;
    out.smMeta = '台服已上線 ' + T.tw.cards + ' 張 · 日服 ' + T.jp.cards + ' 張（領先 ' + Math.max(0, T.jp.cards - T.tw.cards) + ' 張）' +
      (built ? ' · 資料 ' + built.getFullYear() + '/' + String(built.getMonth() + 1).padStart(2, '0') + '/' + String(built.getDate()).padStart(2, '0') : '');
    out.smAssume = '技能全 SL' + (T.sl || 4) + '、角色等級 ' + (T.charRank || 100) + '、特訓後技能；倍率 ＝（隊長 ＋ 100 ＋ 其餘四人合計 ÷ 5）÷ 100，與計算中心的推隊倍率同一條公式。團分卡依同團人數加成、角色等級型取等級 ' + (T.charRank || 100) + ' 的檔、吸技卡取隊友最高技能的比例（有上限），都照隊伍實際組成算。';
    const k = s.smPick;
    if (k) {
      let tw, jp, title;
      if (k.startsWith('u:')) { const u = k.slice(2); tw = T.tw.unit[u]; jp = T.jp.unit[u]; title = uName(u) + ' · 不限屬性'; }
      else if (k.startsWith('a:')) { const at = k.slice(2); tw = T.tw.attr[at]; jp = T.jp.attr[at]; title = aName(at) + ' · 不限團體'; }
      else { const [u, at] = k.split(':'); tw = T.tw.cells[k]; jp = T.jp.cells[k]; title = uName(u) + ' · ' + aName(at) + '（同團同色）'; }
      const card = (d, isJp) => ({
        // 日服那排：台服有譯名就用台服名；台服還沒有的卡保留日文名（完整名稱放 title）並標「台服未實裝」
        name: nmOf[d.id] || d.n, full: isJp ? d.n || '' : '', ch: this.charName(d.ch), img: this.cardImg(d.jkt, d.r), v: d.v + '%',
        type: this.SM_SKT[d.sk] || '', isNew: !!(isJp && d.new), rar: d.r === 9 ? '生日' : '★' + d.r, color: this.CHARA_COLOR[d.ch] || 'var(--border)',
        owned: hasOwn && own.has(d.id), missing: hasOwn && !own.has(d.id) && !(isJp && d.new)
      });
      /* 同倍率替代卡：建置時已算好「換上去整隊倍率不變」的卡與它能頂的位子（s = 隊伍索引） */
      const alts = (c, isJp) => (!c || !c.alts) ? [] : c.alts.map(x => Object.assign(card(x, isJp), { slots: '可換第 ' + x.s.map(i => i + 1).join('、') + ' 張' }));
      const pool = c => (c && c.n4 != null) ? ('可用 ★4 ' + c.n4 + ' 張 · ' + c.chars + ' 位角色') : '';
      /* 技能等級 1～4 可切（js/isv.js 點開詳情才載）：倍率、每張卡的 %、隊長／總和都用同一個等級。
         SL4 建置時已算好，直接用表上的值；其他等級由 isvView 重算（隊伍組成仍是 SL4 選出的那五張） */
      if (!this._isvSk) this._isvKick();
      const sl = s.smIsvSl || 4, r1 = x => String(Math.round(x * 10) / 10);
      const sumT = (l, t, p) => '隊長 ' + l + '／總和 ' + t + '（＋' + p + '%）';
      const vSum = vs => { const l = vs[0] || 0, t = vs.reduce((x, y) => x + y, 0); return sumT(r1(l), r1(t), r1(l + (t - l) / 5)); };
      const side = (key, tab, tag, tagBg, tagFg, c, isJp) => {
        if (!c) return { key, tab, tag, tagBg, tagFg, team: false, m: '—', pool: '', deck: [], empty: (isJp ? '日服' : '台服') + '這一格還湊不出五張 ★4。' };
        const iv = this.isvView ? this.isvView(c.deck, sl) : { loading: true }, ok = !!(iv && iv.rows), A = alts(c, isJp);
        return { key, tab, tag, tagBg, tagFg, team: true, pool: pool(c), m: sl === 4 ? fmt(c.m) : ok ? fmt(iv.m) : '…',
          sum: sl === 4 ? vSum(c.deck.map(d => d.v)) : ok ? sumT(iv.leader, iv.total, iv.pct) : '', star: ok && iv.star, err: !ok && !!s.isvErr && !this._isvSk,
          deck: c.deck.map((d, i) => Object.assign(card(d, isJp), { lead: i === 0, idx: i + 1, v: sl === 4 ? d.v + '%' : ok ? iv.rows[i].v : '…' })),
          hasRows: ok, rows: ok ? iv.rows : [], altN: A.length, alts: A, noAlts: !A.length };
      };
      /* 我的卡：持有清單裡符合這格條件的卡組出的最佳隊（卡名、圖從 cards-index 拿）；同樣以 SL4 選出，其他等級由 isvView 重算（r[12] 是技能 id、r[5] 是 VS 支援團） */
      const rowOf = {}; (s.rateCards || []).forEach(x => { rowOf[x[0]] = x; });
      const me = mine(k), full = !!me && me.cards.length === 5, my = { key: 'me', tab: '我的卡', tag: '我的卡', tagBg: 'color-mix(in oklab,#2fa84f 18%,transparent)', tagFg: 'var(--ok)', team: !!me, noOwn: !hasOwn, m: '—', deck: [] };
      const mv = me && this.isvView ? this.isvView(me.cards.map(r => ({ sk: r[12], ch: r[1], su: r[1] > 20 && r[5] >= 0 ? T.units[r[5]] : '' })), sl) : null, mok = !!(mv && mv.rows);
      if (me) Object.assign(my, {
        m: !full ? '—' : sl === 4 ? fmt(me.m) : mok ? fmt(mv.m) : '…', star: full && mok && mv.star, err: me.cards.length > 0 && !mok && !!s.isvErr && !this._isvSk, hasRows: full && mok, rows: full && mok ? mv.rows : [],
        pool: '持有 ' + me.n + ' 張符合 · ' + me.chars + ' 位角色', sum: !full ? '' : sl === 4 ? vSum(me.values) : mok ? sumT(mv.leader, mv.total, mv.pct) : '',
        empty: me.cards.length ? '' : '你的持有卡裡沒有符合這格條件的卡。',
        short: full || !me.cards.length ? '' : '持有的卡只有 ' + me.n + ' 張符合這格（' + me.chars + ' 位角色），湊不到五人',
        deck: me.cards.map((r, i) => { const x = rowOf[r[0]]; return {
          lead: i === 0, idx: i + 1, name: x ? x[7] : ('#' + r[0]), ch: this.charName(r[1]), img: x ? this.cardImg(x[8], r[4]) : '', v: sl === 4 ? me.values[i] + '%' : mok ? mv.rows[i].v : '…',
          type: this.SM_SKT[r[12]] || '', rar: r[4] === 9 ? '生日' : '★' + r[4], color: this.CHARA_COLOR[r[1]] || 'var(--border)' }; }) });
      const cur = /^(tw|jp|me)$/.test(s.smSide || '') ? s.smSide : 'tw';
      out.smIsvSls = [1, 2, 3, 4].map(v => ({ v, n: 'SL' + v, on: v === sl }));
      out.smSlNote = sl === 4 ? '' : '隊伍以 SL4 選出';
      out.smSides = [side('tw', '台服', '台服當前', 'color-mix(in oklab,var(--accent) 16%,transparent)', 'var(--accent-deep)', tw, false),
        side('jp', '日服', '日服最新進度', 'color-mix(in oklab,#e0533a 16%,transparent)', 'light-dark(#bc4631,#ff8a70)', jp, true), my]
        .map(x => Object.assign(x, { on: x.key === cur, cls: 'sm-side' + (x.key === cur ? ' on' : '') }));
      out.smPick = { title };
    }
    out.smHasPick = !!out.smPick;
    return out;
  }
  qzShuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; } return b; }
  /* 載題、計時、作答與換題（qzLoadRound／qzTick／qzSkip／qzAnswer／qzNext）在 js/pg-quiz.js */
  qzQuit(reset) {
    clearInterval(this._qzT); clearTimeout(this._qzN); clearTimeout(this._qzS); clearTimeout(this._qzP);
    if (this._qzAud) { try { this._qzAud.pause(); } catch (e) {} this._qzAud = null; }   // 聽歌猜曲的音檔
    if (reset !== false && this.state.qz) this.setState({ qz: null });
  }

  /* ---------- 貼圖製作器 ----------
     底圖用官方貼圖（收集室那份清單，CDN 確定有圖）或自己上傳的圖，文字用 canvas 畫上去再匯出 PNG。
     字型走站上已載入的 Huninn／M PLUS Rounded 1c，不另外下載字型檔。 */
  STK_FONTS = [['Huninn', '粉圓'], ['M PLUS Rounded 1c', 'M PLUS Rounded'], ['sans-serif', '系統字型']];
  stkSetBase(base, color) {
    this._stkImg = null; this._stkW = null; this._stkHist = []; this._stkCov = null;   // 換底圖：去字的編輯（js/stkclean.js）跟著清掉
    // 換掉自己上傳的底圖時釋放它的 object URL：以前每上傳一張，檔案就留在記憶體到關分頁為止
    const old = this.state.stk.base; if (old && old !== base && old.kind === 'upload') { try { URL.revokeObjectURL(old.url); } catch (e) {} }
    const im = new Image();
    if (base.kind === 'stamp') im.crossOrigin = 'anonymous';   // 要進 canvas 再匯出，CDN 圖得帶 CORS
    im.onload = () => {
      if (this.state.stk.base !== base) return;
      this._stkImg = im;
      /* 底圖縮成 64×64 的「有沒有東西」格子（積分圖）：文字預設放在最空的地方，不蓋住原本的字與角色 */
      this._stkCov = null;
      try { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 64, 64); const d = x.getImageData(0, 0, 64, 64).data, S = new Float32Array(65 * 65);
        for (let r = 0; r < 64; r++) for (let i = 0; i < 64; i++) S[(r + 1) * 65 + i + 1] = (d[(r * 64 + i) * 4 + 3] > 40 ? 1 : 0) + S[r * 65 + i + 1] + S[(r + 1) * 65 + i] - S[r * 65 + i];
        this._stkCov = S; } catch (e) {}
      this.stkDraw();
    };
    im.onerror = () => { if (this.state.stk.base === base) this._toast('圖片載入失敗'); };
    im.src = base.url;
    const patch = { base, auto: true };   // 換底圖：文字位置重新自動找空白處
    if (color) patch.color = color;
    if (!this.state.stk.text) patch.text = base.kind === 'stamp' ? '' : '';
    this.setState({ stk: Object.assign({}, this.state.stk, patch), stkCl: { size: (this.state.stkCl || {}).size || 16 } });
  }
  _stkGoEdit() {
    const a = document.getElementById('stk-list'), b = document.getElementById('stk-edit'); if (!a || !b) return;
    if (b.getBoundingClientRect().top < a.getBoundingClientRect().bottom) return;   // 左右兩欄：預覽就在旁邊
    this._stkTop = window.pageYOffset;
    setTimeout(() => b.scrollIntoView({ behavior: this._smooth(), block: 'start' }), 30);
  }
  stkDraw() {
    const cv = this._stkCanvas, st = this.state.stk, im = this._stkW || this._stkImg; if (!cv || !st) return;   // _stkW：去過字／用筆刷改過的底圖
    const iw = im ? (im.naturalWidth || im.width || 296) : 296, ih = im ? (im.naturalHeight || im.height || 256) : 256;
    const k = Math.min(1, 800 / Math.max(iw, ih)) * (this._stkXs || 1), w = Math.round(iw * k) || 296, h = Math.round(ih * k) || 256;   // _stkXs：匯出 LINE／Discord 規格時先畫成 2 倍再縮
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (st.bg === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    if (im) { try { ctx.drawImage(im, 0, 0, w, h); } catch (e) {} }
    this._stkCw = w;
    const text = String(st.text || ''); if (!text.trim()) return;
    const lines = text.split('\n');
    let fontPx = Math.max(6, w * (+st.size || 16) / 100);
    /* 不被裁切：字（含描邊、旋轉後）比畫布寬就整體縮小到放得下，中心點再夾在畫布內（以前長句左邊第一個字會被切掉一半） */
    const rad = (+st.rot || 0) * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const fontOf = px => '800 ' + px + 'px "' + (st.font || 'Huninn') + '", "M PLUS Rounded 1c", sans-serif';
    const boxOf = px => {
      ctx.font = fontOf(px); try { ctx.letterSpacing = (px * (+st.sp || 0) / 100) + 'px'; } catch (e) {}
      const tw = Math.max(...lines.map(l => ctx.measureText(l).width)) + px * (+st.sw || 0) / 50, th = lines.length * px * 1.15;
      return [tw * cos + th * sin, tw * sin + th * cos];
    };
    let [bw, bh] = boxOf(fontPx);
    const fit = Math.min(1, w * 0.96 / bw, h * 0.96 / bh);
    if (fit < 1) { fontPx = Math.max(6, fontPx * fit); [bw, bh] = boxOf(fontPx); }
    /* 預設位置自動避開原本的字與角色：在 64×64 格子上把文字框滑過每個位置，找蓋到最少東西的地方；
       原尺寸怎麼放都會蓋到時，最多縮到 60% 再找（縮越多扣越多分）。使用者動過橫向／縱向就照他的 */
    let cx = w * (+st.x || 0) / 100, cy = h * (+st.y || 0) / 100;
    if (st.auto !== false && this._stkCov) {
      const S = this._stkCov, sum = (x, y, a, b) => S[(y + b) * 65 + x + a] - S[y * 65 + x + a] - S[(y + b) * 65 + x] + S[y * 65 + x];
      let best = null;
      for (const k of [1, 0.85, 0.72, 0.6]) {
        const fp = Math.max(6, fontPx * k), [w1, h1] = k === 1 ? [bw, bh] : boxOf(fp), gw = Math.min(64, Math.ceil(w1 / w * 64)), gh = Math.min(64, Math.ceil(h1 / h * 64));
        for (let y = 0; y + gh <= 64; y++) for (let x = 0; x + gw <= 64; x++) {
          const mx = (x + gw / 2) / 64, my = (y + gh / 2) / 64, v = sum(x, y, gw, gh) / (gw * gh) + Math.abs(mx - 0.5) * 0.03 - Math.abs(my - 0.5) * 0.02 + (1 - k) * 0.25;   // 同樣空時偏向水平置中、上下兩端
          if (!best || v < best.v - 1e-6) best = { v, fp, w1, h1, cx: mx * w, cy: my * h };
        }
        if (best && best.v < 0.05) break;
      }
      if (best) {
        fontPx = best.fp; bw = best.w1; bh = best.h1; cx = best.cx; cy = best.cy;
        const x = Math.round(cx / w * 100), y = Math.round(cy / h * 100);
        if (x !== st.x || y !== st.y) setTimeout(() => { const s2 = this.state.stk; if (s2 === st) this.setState({ stk: Object.assign({}, s2, { x, y }) }); }, 0);
      }
    }
    cx = Math.min(Math.max(cx, bw / 2 + w * 0.02), w - bw / 2 - w * 0.02);
    cy = Math.min(Math.max(cy, bh / 2 + h * 0.02), h - bh / 2 - h * 0.02);
    ctx.save();
    ctx.translate(bw < w ? cx : w / 2, bh < h ? cy : h / 2);
    ctx.rotate(rad);
    ctx.font = fontOf(fontPx);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    try { ctx.letterSpacing = (fontPx * (+st.sp || 0) / 100) + 'px'; } catch (e) {}
    const lw = fontPx * (+st.sw || 0) / 50;
    lines.forEach((ln, i) => {
      const y = (i - (lines.length - 1) / 2) * fontPx * 1.15;
      if (lw > 0) { ctx.lineWidth = lw; ctx.strokeStyle = st.stroke || '#fff'; ctx.strokeText(ln, 0, y); }
      ctx.fillStyle = st.color || '#333'; ctx.fillText(ln, 0, y);
    });
    ctx.restore();
  }
  /* 輸出尺寸選了 LINE／Discord 規格（state.stkOut）：載 js/stkexp.js，先畫成 2 倍再裁空白、縮進規格框 */
  async stkExport(mode) {
    let cv = this._stkCanvas; if (!cv) return;
    if (!this.state.stk.base) { this._toast('先選一張底圖'); return; }
    const pid = this.state.stkOut || '';
    let P = null, name = 'sticker-' + Date.now();
    if (pid) {
      try {
        const m = await import(new URL('/js/stkexp.js?v=b9f0f2052f', location.origin).href);
        this._stkXs = 2; this.stkDraw();
        try { const r = m.make(cv, pid, this.state.stk.bg === 'white'); cv = r.cv; P = r.p; } finally { this._stkXs = 1; this.stkDraw(); }
        if (P) name += '-' + P[0] + '-' + cv.width + 'x' + cv.height;
      } catch (e) { this._toast('規格輸出載入失敗，改用原尺寸'); }
    }
    try {
      cv.toBlob(b => {
        if (!b) { this._toast('匯出失敗'); return; }
        if (P && b.size > P[6] * 1024) this._toast('超過上限（{0} KB），這張 {1} KB，上傳前請再壓縮'.replace('{0}', P[6]).replace('{1}', Math.round(b.size / 1024)), 4200);
        else if (P) setTimeout(() => this._toast('已輸出 {0}×{1}（{2} KB）'.replace('{0}', cv.width).replace('{1}', cv.height).replace('{2}', Math.round(b.size / 1024))), 50);
        if (mode === 'copy') {
          // 複製失敗就真的改用下載（以前只說「改用下載」卻什麼都沒做）
          const dl = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); this._toast('這個瀏覽器不支援複製圖片，已改用下載'); };
          try { navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).then(() => this._toast('已複製到剪貼簿')).catch(dl); }
          catch (e) { dl(); }
          return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name + '.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      }, 'image/png');
    } catch (e) { this._toast('匯出失敗：圖片來源不允許跨域使用'); }
  }
  stkJa() {
    if (this._stkJa) return this._stkJa;
    if (!this._stkJaP) this._stkJaP = Promise.all([import(scData('sticker-ja.js')), import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href)])
      .then(([d, ss]) => { this._stkJaF = 0; this._stkJa = { ja: d.STICKER_JA || {}, ss, k: {} }; this.setState({ stkJaV: 1 }); })
      // 載入失敗要記下來並重畫：以前沒結果時一直停在「搜尋日文台詞中…」，看不出其實是載不到
      .catch(() => { this._stkJaF = 1; this.setState({ stkJaV: 0 }); setTimeout(() => { this._stkJaP = null; }, 30000); });
    return null;
  }
  stkVals(s) {
    if (s.page !== 'stickers') return {};
    const st = s.stk || {}, adv = s.stkAdv == null ? !s.mobile : !!s.stkAdv;   // 「更多調整」：手機預設收合
    const chip = (on, c) => ({ on: !!on, bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? (c ? this.fgOn(c) : '#fff') : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
    const q = this.zq(s.stkq);
    let all = (s.stamps || []);
    if (s.stkChar) all = all.filter(x => x.cid === s.stkChar);
    /* 日文台詞（data/sticker-ja.js，日服 master 的貼圖名）與羅馬拼音也比對：打 ありがとう、よろしく、arigatou 都找得到。
       台詞轉平假名與拼音用 js/songsearch.js 的 norm／romaji／loose（長音、訓令式寫法不同也對得上）；第一次打字才載 */
    const J = q && this.stkJa();
    if (q) {
      const qn = J ? J.ss.norm(s.stkq) : '', ql = J && /^[a-z\s'-]+$/i.test(s.stkq.trim()) ? J.ss.loose(s.stkq.toLowerCase()) : '';
      const jk = x => J.k[x.abn] || (J.k[x.abn] = (n => [n, J.ss.loose(J.ss.romaji(n))])(J.ss.norm(J.ja[x.abn] || '')));
      all = all.filter(x => this.zk(x.name + ' ' + x.desc).includes(q) || (J && ((qn && jk(x)[0].includes(qn)) || (ql.length >= 2 && jk(x)[1].includes(ql)))));
    }
    const n = Math.min(all.length, s.stkN || 48);
    // 畫布跟著狀態重畫：排在這一輪 render 之後
    clearTimeout(this._stkD); this._stkD = setTimeout(() => this.stkDraw(), 30);
    return {
      stkTabs: [{ v: 'stamp', n: '官方貼圖' }, { v: 'upload', n: '上傳圖片' }].map(t => Object.assign(t, chip(s.stkTab === t.v), { sel: s.stkTab === t.v ? 'true' : 'false' })),
      stkErr: !s.colLoad && !!s.colErr && !(s.stamps || []).length, stkNoBase: !st.base, stkOut: s.stkOut || '', stkAdvOn: adv, stkAdvOff: !adv, stkAdvExp: String(adv), stkBtnOp: st.base ? '1' : '.45',
      stkIsStamp: s.stkTab === 'stamp', stkIsUpload: s.stkTab === 'upload',
      stkCharChips: (s.rateChars || []).map(x => Object.assign({ v: x[0], n: this.charShort(x[0]) || x[1], on: s.stkChar === x[0] }, chip(s.stkChar === x[0], this.CHARA_COLOR[x[0]]))),
      stkq: s.stkq,
      stkRows: all.slice(0, n).map(x => ({ abn: x.abn, name: x.name, img: this.ASSET + '/stamp/' + x.abn + '/' + x.abn + '.webp', bd: st.base && st.base.url && st.base.url.indexOf('/' + x.abn + '/') > -1 ? 'var(--cta)' : 'var(--border)' })),
      stkHold: s.colLoad ? '60vh' : '0',
      // 去掉原本的字＋手動筆刷（程式在 js/stkclean.js，按了才載）
      stkCl: (c => ({ on: !!st.base, busy: !!c.busy, tools: !!c.tools, size: c.size || 16, noUndo: !c.n, ta: c.mode ? 'none' : 'auto', cur: c.mode ? 'crosshair' : 'default', e: Object.assign(chip(c.mode === 'erase'), { on: String(c.mode === 'erase') }), h: Object.assign(chip(c.mode === 'heal'), { on: String(c.mode === 'heal') }), auto: c.busy ? '處理中…' : '去掉原本的字', tl: c.tools ? '收起筆刷' : '手動擦除／修補' }))(s.stkCl || {}),
      stkCount: s.colLoad ? '貼圖載入中…' : (all.length ? '共 ' + this.n(all.length) + ' 張' + (n < all.length ? ' · 顯示 1–' + this.n(n) : '') : (s.colErr ? '貼圖清單載入失敗' : q && !J && !this._stkJaF ? '搜尋日文台詞中…' : '沒有符合的貼圖，可以試試中文或日文台詞（例如 謝謝、ありがとう、arigatou）')),
      stkMore: n < all.length, stkMoreLabel: '再顯示 ' + this.n(Math.min(48, all.length - n)) + ' 張（目前 ' + this.n(n) + ' / ' + this.n(all.length) + '）',
      stkHasBase: !!st.base, stkBaseName: st.base ? ('底圖：' + (st.base.name || '')) : '先選一張官方貼圖，或上傳自己的圖',
      stkPreviewBg: st.bg === 'white' ? '#fff' : 'repeating-conic-gradient(var(--card-2) 0 25%,var(--card) 0 50%) 0 0/16px 16px',
      stkText: st.text || '', stkSize: st.size, stkSizeLbl: (+st.size || 16) + '%' + (this._stkCw ? '・' + Math.round(this._stkCw * (+st.size || 16) / 100) + 'px' : ''), stkX: st.x, stkY: st.y, stkSpLbl: Math.round((this._stkCw || 296) * (+st.size || 16) / 100 * (+st.sp || 0) / 100) + 'px', stkSwLbl: Math.round((this._stkCw || 296) * (+st.size || 16) / 100 * (+st.sw || 0) / 50) + 'px', stkXLbl: st.auto !== false && st.base ? '自動' : st.x + '%', stkYLbl: st.auto !== false && st.base ? '自動' : st.y + '%', stkRot: st.rot, stkSp: st.sp, stkSw: st.sw, stkColor: st.color, stkStroke: st.stroke,
      stkFontChips: this.STK_FONTS.map(f => Object.assign({ v: f[0], n: f[1] }, chip(st.font === f[0]))),
      stkBgLabel: st.bg === 'white' ? '背景：白色' : '背景：透明',
    };
  }

  async loadCollect() {
    /* 載入中又被叫一次（站內助手 await 這支、同時換頁）時，以前碰到 colLoad 就直接 return，await 的那邊等不到資料。進行中的那一次共用同一個 promise */
    if (this._colP) return this._colP;
    if (this.state.colLoad || this.state.stamps.length) return;
    let fin; this._colP = new Promise(r => { fin = r; });
    this.setState({ colLoad: true, colErr: '' });
    try {
      const j = n => this.srvJson(n + '.json').catch(() => []);
      const [ok, st, ho, hg, pf, pg, cps] = await Promise.all([
        import(scData('collection-assets.js')),
        this.srvJson('stamps.json'),
        this.srvJson('honors.json'),
        j('honorGroups'),
        // 6.0 起：玩家邊框（WL 結局章節 TOP100 起）與收藏 BOX 復刻商店
        j('playerFrames'), j('playerFrameGroups'), j('customProfileGachaShops')
      ]);
      const fg = {}; (pg || []).forEach(g => { fg[g.id] = g; });
      const frames = (pf || []).map(f => { const g = fg[f.playerFrameGroupId] || {}; return { id: f.id, name: (g.name || '邊框').replace(/^\[邊框\]\s*/, '') + (f.gameCharacterId ? ' · ' + (this.charShort(f.gameCharacterId) || '#' + f.gameCharacterId) : ''), cid: f.gameCharacterId || 0, desc: f.description || '', group: g.name || '', abn: g.assetbundleName || '' }; });
      const cpShops = (cps || []).map(x => ({ id: x.id, name: String(x.name || '').replace(/\n/g, ' '), year: x.releasedYear || 0, cids: (x.customProfileGachaShopGameCharacters || []).map(c => c.gameCharacterId).filter(Boolean), abn: x.assetbundleName || '', desc: (x.customProfileGachaShopGameCharacters || []).map(c => this.charShort(c.gameCharacterId)).filter(Boolean).join(' · ') }));
      const sOk = new Set(ok.STAMP_OK || []), hNum = new Set(ok.HONOR_OK_NUM || []), hName = new Set(ok.HONOR_OK_NAMED || []);
      const hasHonor = a => { const m = /^honor_(\d+)$/.exec(a || ''); return m ? hNum.has(+m[1]) : hName.has(a); };
      const gName = {}, gOf = {}; (hg || []).forEach(g => { gName[g.id] = g.name; gOf[g.id] = g; });
      this.honLoad();
      const stamps = (st || []).filter(s => s.archiveDisplayType !== 'hide' && s.assetbundleName && sOk.has(+String(s.assetbundleName).replace(/\D/g, '')))
        .map(s => ({ id: s.id, name: (s.name || '').replace(/^\[貼圖\]\s*/, ''), abn: s.assetbundleName, cid: s.characterId1 || 0, cids: [s.characterId1, s.characterId2].filter(Boolean), desc: s.description || '' }));
      // 同一 assetbundleName 可能對應多筆稱號(不同等級)，圖鑑只留一筆
      const seen = new Set(), honors = [];
      // LIVE Master（每級自己的 abn，在 levels 裡）與段位賽稱號（rank_live/ 底下）不在 CDN 清單裡，直接收；段位同一階只留最新一季
      (ho || []).forEach(h => {
        const lv = (h.levels || []), g = gOf[h.groupId] || {}, rm = g.honorType === 'rank_match', mis = !h.assetbundleName && !!(lv[0] || {}).assetbundleName;
        const abn = h.assetbundleName || (lv[0] || {}).assetbundleName || '';
        if (!abn || (!rm && !mis && !hasHonor(abn))) return;
        const x = { id: h.id, name: h.name || '', abn, rarity: h.honorRarity || (lv[lv.length - 1] || {}).honorRarity || '',
          group: gName[h.groupId] || '', desc: (lv[lv.length - 1] || {}).description || '', lvCount: lv.length, h, g };
        if (seen.has(abn)) { if (rm) { const i = honors.findIndex(y => y.abn === abn); if (i > -1) honors[i] = x; } return; }
        seen.add(abn); honors.push(x);
      });
      // 分享連結（?pick=stamp:12、?pick=honor:34）：清單到了才打得開那一項
      const cw = this._colWant; this._colWant = null;
      const cx = cw && (cw.kind === 'stamp' ? stamps : honors).find(y => y.id === cw.id);
      this.setState({ stamps, honors, frames, cpShops, colLoad: false, colErr: (stamps.length || honors.length) ? '' : '收集室資料載入失敗，點此重試', ...(cx && this.state.page === 'collect' ? { colPick: Object.assign({ kind: cw.kind }, cx) } : {}) });
    } catch (e) {
      this.setState({ colLoad: false, colErr: '收集室資料載入失敗，點此重試' });
    }
    this._colP = null; fin();
  }

  /* 卡池列表與月卡玩偶（sekai-data.js；日服的卡池另外讀 gachas-jp.js）。
     以前寫在 componentDidMount 裡、失敗只記玩偶那邊的錯：卡池頁會顯示「沒有符合條件的卡池」、活動分布的卡池模式一直停在「資料載入中」，
     也沒有地方可以重試。現在獨立成一支，失敗記 gachaErr，重試鈕再叫一次 */
  loadGachas() {
    if (this._gachaLoading) return;
    this._gachaLoading = true;
    if (this.state.gachaErr) this.setState({ gachaErr: '' });
    const GERR = '卡池資料載入失敗，點此重試';
    import(scData('sekai-data.js'))
      .then(async m => {
        let G = m.GACHAS || [], gErr = '';
        if (this.SRV === 'jp') { try { G = (await import(scData('gachas-jp.js'))).GACHAS || []; } catch (e) { G = []; gErr = GERR; } }   // 日服：日服 master 整理的卡池列表（日本時間）；沒載到時玩偶照樣放進去，只有卡池記錯誤
        // 台服：台服 master 有這期就用官方名稱（mn）當主名稱，表上原本的名稱（常是還沒中文名時填的日文）留給搜尋；名稱一律過 gNorm
        const tw = this.SRV !== 'jp';
        this._gachaLoading = false;
        this.setState({ gachas: G.map(g => Object.assign({}, g, { t: this.gachaTone(g), n: tw ? this.gNorm(g.mn || g.n) : g.n, tn: g.n })), gachaErr: gErr, dolls: this.fixDolls(m.DOLLS || []), dollErr: (m.DOLLS || []).length ? '' : '玩偶資料是空的' });
      })
      .catch(() => { this._gachaLoading = false; this.setState({ dollErr: '玩偶資料載入失敗，重新整理再試一次', gachaErr: GERR }); });   // 以前失敗也一直顯示「載入中」
  }
  /* 活動美術：由主資料庫取 assetbundleName（HiSekai 只給 id/名稱），用於首頁 hero 的 logo／角色圖 */
  loadEventArt() {
    if (this._evArtLoading || Object.keys(this.state.evArt || {}).length) return;
    this._evArtLoading = true;
    /* 先用每日建好的小檔（data/event-art(-jp).js，幾 KB）；以前每次開站都抓整份 master events.json（台服 1.5 MB） */
    (this.SRV === 'jp' ? import(scData('event-art-jp.js')) : import(scData('event-art.js'))).then(mod => {
      const m = {}, ty = {}, now = Date.now() / 1000; let cur = null, nxt = 0;
      Object.entries(mod.EVART || {}).forEach(([id, [abn, t, st]]) => { if (abn) m[id] = abn; if (t) ty[id] = t;
        if (st && st <= now && (!cur || st > cur[2])) cur = [abn, t, st]; else if (st > now && (!nxt || st < nxt)) nxt = st; });
      if (!Object.keys(m).length) throw new Error('empty');
      /* 首頁主視覺的角色立繪是 LCP：照開始時間先猜當期活動、馬上預載（以前要等活動 API 回來、首頁畫好才開始抓，慢速手機晚 3～4 秒），
         也記進 localStorage，下次 app.html 的 <head> 一解析就能預載（到下一期開始前有效） */
      if (cur && cur[0] && this.SRV !== 'jp') {
        const u = this.ASSET + '/event/' + cur[0] + (cur[1] === 'world_bloom' ? '/screen/bg.webp' : '/screen/character.webp');
        try { localStorage.setItem('sekai-hero', JSON.stringify({ u, e: (nxt || now + 864e3) * 1000 })); } catch (e) {}
        this._heroGuess = u;
        if (this.state.page === 'home' && !document.querySelector('link[rel=preload][href="' + u + '"]')) {
          const l = document.createElement('link'); l.rel = 'preload'; l.as = 'image'; l.href = u; l.fetchPriority = 'high'; document.head.appendChild(l);
        }
      }
      this.setState({ evArt: m, evType: ty });
    }).catch(() => this.srvJson('events.json').then(list => {
      const m = {};
      const ty = {};
      (list || []).forEach(e => {
        if (e.id == null) return;
        if (e.assetbundleName) m[e.id] = e.assetbundleName;
        if (e.eventType) ty[e.id] = e.eventType;
      });
      if (!Object.keys(m).length) throw new Error('empty');   // 後備也拿到空表：當成失敗放掉 _evArtLoading，不然首頁主視覺的佔位一直不收
      this.setState({ evArt: m, evType: ty });
    })).catch(() => { this._evArtLoading = false; this.setState({}); });   // 補一次重畫：首頁主視覺的佔位（liveArtHold）看 _evArtLoading，以前要等別的事件觸發重畫才收
  }

  /* 計算中心共用設定曲庫（EP 係數）：進頁時載入、可重試、含 fetch 後備，避免單次失敗後永遠空白 */
  loadEpSongs(force) {
    if (this._epLoading) return;
    if (!force && this.state.epSongs && this.state.epSongs.length) return;
    /* 曲庫還空著時好幾個畫面每次重畫都會叫這支（衝榜模擬、活動 P 卡）：失敗 → setState → 重畫 → 再抓，斷線時變成不停重試。
       失敗後 10 秒內不自動再抓；「點此重試」帶 force 不受限 */
    if (!force && Date.now() - (this._epFailAt || 0) < 10000) return;
    this._epLoading = true;
    this.setState({ epErr: '' });
    const fail = why => {
      this._epLoading = false; this._epFailAt = Date.now();
      this.setState({ epErr: '曲庫載入失敗（' + (why || '原因不明') + '），點此重試' });
    };
    const done = arr => {
      this._epLoading = false;
      if (arr && arr.length) this.setState({ epSongs: arr, epErr: '' });
      else fail('內容是空的');
    };
    /* 用 fetch 拿文字自己解析,不走動態 import。
       import() 受瀏覽器的模組規則管轄:content-type 稍有出入就整個拒絕載入,
       而各家嚴格程度不一(Safari 特別嚴)。這支是純資料檔,沒有理由承受那個風險 ——
       一旦被擋,使用者看到的是一個空的選曲下拉,完全不知道發生什麼事。
       fetch 沒有 MIME 限制,各瀏覽器行為一致。動態 import 留作後備。 */
    const parse = t => {
      const k = t.indexOf('EP_SONGS');
      if (k < 0) throw new Error('格式不符');
      const i = t.indexOf('[', k);
      if (i < 0) throw new Error('找不到陣列');
      /* 從陣列開頭做括號配對。原本用 lastIndexOf(']') 抓結尾,那在檔案後面
         再加任何含 ] 的匯出時就會抓錯位置,而且錯得很安靜。 */
      let depth = 0, inStr = null, esc = false, end = -1;
      for (let p = i; p < t.length; p++) {
        const c = t[p];
        if (inStr) {
          if (esc) esc = false;
          else if (c === '\\') esc = true;
          else if (c === inStr) inStr = null;
          continue;
        }
        if (c === '"' || c === "'") { inStr = c; continue; }
        if (c === '[') depth++;
        else if (c === ']') { depth--; if (!depth) { end = p; break; } }
      }
      if (end < 0) throw new Error('陣列沒有結尾');
      return JSON.parse(t.slice(i, end + 1));
    };
    // 加 20 秒逾時：連線卡住不回時 _epLoading 一直是 true，選曲永遠空白、重試鈕也按不動
    this.fetchT(scData('ep-songs.js'), {}, 20000)
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => done(parse(t)))
      .catch(e1 => {
        // 後備的 import 也限 20 秒：模組請求卡住時 _epLoading 一樣放不掉
        Promise.race([import(scData('ep-songs.js')), new Promise((_, rej) => setTimeout(() => rej(new Error('逾時')), 20000))])
          .then(m => done(m.EP_SONGS || []))
          .catch(e2 => fail(((e1 && e1.message) || 'fetch 失敗') + '；' + ((e2 && e2.message) || 'import 失敗')));
      });
  }

  /* ---------- 導航 ---------- */
  go(p, opts) {
    if (p === 'hubCom') p = 'hubMe';
    if (this.markSeen) this.markSeen(p);   // 2.0 把「社群」樞紐併進「我的」，舊網址照樣能開
    if (p === 'x_intro') { this.setState({ sheet: false, cmdk: false }); this.playIntro('show'); return; }   // 開場動畫專場：疊在目前頁面上播，不換頁（先收掉「更多」選單）
    if (p === 'x_standby') { this.setState({ sheet: false, cmdk: false }); this.openStandby({ fs: true }); return; }   // 待機畫面：全螢幕疊在目前頁面上
    if (p === 'x_survey') { this.setState({ sheet: false, cmdk: false }); this.openSurvey(); return; }   // 二選一問卷：疊在目前頁面上，不換頁
    /* 只認表上自己的鍵：以前直接讀 this.EXTERNAL[p]，go('constructor') 會讀到原型上的函式，整頁被導去一個不存在的網址 */
    if (this.EXTERNAL && Object.prototype.hasOwnProperty.call(this.EXTERNAL, p)) { if (p === 'x_starmap') this.openStarmap(true); else location.href = this.EXTERNAL[p]; return; }
    if (!this._isPage(p)) return;   // 不認得的頁名以前會開出一張空白頁（網址也跟著改），現在直接不動
    const changed = p !== this.state.page, silent = !!(opts && opts.silent);
    this.pmOf(p).forEach(k => this.loadPm(k));   // 這一頁的程式在頁面模組：跟模板同時開始抓
    this.teleTrack('pv', { p });   // 匿名統計：哪一頁被看（同頁重複不算）
    if (changed) this._layoutProbe(p);
    const pre = {};   // 換頁順手要改的狀態：以前各自 setState，轉場前會先把舊頁多畫一次；現在併進 show() 那一筆
    if (changed) { this._scrollPos = this._scrollPos || {}; this._scrollPos[this.state.page] = { y: document.getElementById('boot') ? 0 : (window.scrollY || 0), dbN: this.state.dbN }; }   // 返回鍵時還原捲動位置（開站那一次不讀 scrollY：會逼瀏覽器先把剛渲染的整頁排版一次）
    if (changed) this._cardsBadAt = 0;   // 換頁算使用者自己要再試：loadCards 失敗後的 20 秒冷卻只擋 render 路徑的重複呼叫，不然剛失敗就換到別頁會整頁沒有卡片、也沒有重試鈕
    if (p === 'rank') this.loadCards();   // 榜線時序由 _histTick 依分頁決定要不要抓（WL 個榜、詳情才用得到）
    if (p === 'jpnow' || (p === 'home' && this.SRV === 'jp')) this.loadJpNow();
    if (p === 'borderdb') this.loadBorderDB();   // 卡片索引供 WL 五色檢查/建議編組(75KB,有重複載入保護)
    if (p === 'songs') { this.loadSongs(true); this.loadSongBpm(); this.loadConsts(); }
    if (p === 'home') this.loadEventArt();   // 開站那次沒載到的話，回首頁時再試一次（載入中或已有資料會直接 return）
    if (p === 'calc' || p === 'deckpro') this.loadEpSongs();
    if (p === 'tut' && this._tutLoad) this._tutLoad();   // 省流量模式沒有閒置預載：進教學頁時補載
    if (p === 'calc') { this.loadBorderModel(); this.loadBorderDB(); }   // 「本期預測分數線」要跟活動總覽、分析中心用同一個預測模型；少了這兩份會退成照目前速度直推（T100 差一成以上）
    if (p === 'rank') setTimeout(() => { this.loadContrib(); if (this.state.rankTab === 'past' && !this._pastKey) this.pastOpen(); }, 0);   // 群眾榜線（分段榜線分頁用）；直接開 ?rankTab=past 也要載歷代資料
    if (p !== 'deckpro' && this.state.rs) pre.rs = '';   // 分享連結帶來的設定只在這一次進頁有效
    if (p !== 'b30' && this.state.b30Song) pre.b30Song = 0;   // 從歌曲詳情帶去 B30 的那首：離開就清掉
    if (p === 'collect') this.loadCollect();
    if (p === 'chars') { this.loadChars(); this.loadCards(); }
    if (p === 'cards') { this.loadCards(); this.loadCardX(); }
    if (p === 'story') { this.loadStories(); this.loadCards(); this.loadEvInfo(); if (this.SRV !== 'jp') this.loadCardX(); }   // cards-extra 的釋出日：卡片劇情標「台服未上線」
    // 月卡玩偶：本月在表格中段（第 15 列左右），進頁自動捲到本月那列（已經在畫面裡就不動）
    // 生日派對：目前選的派對籤在手機上常在畫面外，捲進橫向列的可見範圍（只捲那一列，不動整頁）
    if (p === 'bdayparty') [600, 1800].forEach(ms => setTimeout(() => { try { const w = document.querySelector('.bp-chips'), b = w && w.querySelector('[aria-pressed="true"]'); if (b && (b.offsetLeft < w.scrollLeft || b.offsetLeft + b.offsetWidth > w.scrollLeft + w.clientWidth)) w.scrollLeft = b.offsetLeft - (w.clientWidth - b.offsetWidth) / 2; } catch (e) {} }, ms));
    if (p === 'dolls') [500, 1600].forEach(ms => setTimeout(() => { try { if (this.state.page !== 'dolls' || this._dlScrolled) return; const el = document.getElementById('dlNow'); if (!el) return; this._dlScrolled = true; const r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'center', behavior: this._smooth() }); } catch (e) {} }, ms));
    if (p !== 'dolls') this._dlScrolled = false;   // event-info：活動卡寫期數與開始日期
    if (p !== 'story' && this.state.rd) { this.stStopVoice(); pre.rd = null; pre.stEp = ''; pre.stL = -1; }
    if (p === 'fixtures') this.loadFixtures();
    if (p === 'costumes') { this.loadCostumes(); this.loadCards(); }
    if (p === 'cos3d') this.loadCos3d(); else if (this.c3Dispose) this.c3Dispose();
    if (p !== 'karaoke' && this._kr) { this._kr.dispose(); this._kr = null; this._krEl = null; }   // 離開練歌房就停掉音檔與 MV   // 離開 3D 試衣間就收掉 WebGL
    if (p !== 'chartsim' && this.csDispose) this.csDispose();
    if (p !== 'profile' && this.pfDispose) this.pfDispose();   // 離開帳號分析：收掉掛載點（查過的結果留著，回來不用重抓）   // 離開全模擬譜面預覽：停掉音樂、錄影與畫面迴圈
    if (p === 'exchanges') { this.loadExchanges(); this.loadCards(); }
    if (p === 'mstalk') { this.loadMst(); this.loadFixtures(); }
    if (p === 'materials') { this._mtSc = null; this.loadMats(); this.loadFixtures(); }
    if (p === 'bdayparty') { this.loadBday(); this.loadCards(); this.loadFixtures(); }
    if (p === 'comics') this.loadComics();
    if (p === 'ost') this.loadOst();
    if (p === 'lives') this.loadLives();
    if (p === 'news') this.loadNews();
    else if (p === 'home') this._idle(() => this.loadNews());   // 首頁的遊戲通知（userInformations 46 KB）在右半、不在第一屏：閒下來再抓，不跟活動 API 與主圖搶
    if (this.DB_PAGES.includes(p) && p !== this.state.page) Object.assign(pre, { dbq: '', dbN: 48, dbPick: null, exMat: '' });
    if (this.DB_PAGES.includes(p)) this.loadBuilt();
    if (p === 'guesswho' || p === 'stickers') this.loadCards();
    if (p === 'guessjacket' || p === 'guessmusic') this.loadSongs();
    if (p === 'stickers') {
      this.loadCollect();
      // 貼圖的粉圓字型：2.0 之後全站不再預載圓體，進貼圖頁才載 css/fonts-rounded.css
      if (!document.getElementById('sc-fonts-rounded')) { const l = document.createElement('link'); l.id = 'sc-fonts-rounded'; l.rel = 'stylesheet'; l.href = './css/fonts-rounded.css?v=cdf38a4806'; l.onload = () => { try { document.fonts.load('800 40px Huninn').then(() => this.stkDraw()); } catch (e) {} }; document.head.appendChild(l); }
      try { document.fonts.load('800 40px Huninn').then(() => this.stkDraw()); } catch (e) {}
    }
    if (p === 'songcard' || p === 'chart') { this.loadSongs(); this.mkLoad().then(ok => { if (ok && p === 'chart' && this.cpTake) this.cpTake(); }); }
    if (p === 'wl3pow') this.wpLoad();
    if (p === 'wl3') this.wzLoad();
    if ((p === 'guesswho' || p === 'guessjacket' || p === 'guessmusic') && p !== this.state.page) this.qzQuit();
    if (p === 'rate' || p === 'art') this.loadCards();
    if (p === 'skillmult') { this.loadSkillTable(); this.loadCards(); }
    if (p === 'cardlib') { this.loadCards(); this.loadCardX(); if (!this.clView && !this._clP) this._clP = import('./js/cardlib.js?v=2ffa1b9fb6').then(js => { Object.assign(this, js.clMembers.call(this)); this.setState({}); }).catch(() => { this._clP = null; this.setState({ rateErr: '頁面程式載入失敗，請重新整理' }); }); }   // 卡片技能庫的畫面程式延後載入（js/cardlib.js）
    if (p === 'gachasim') { this.loadGachaSim(); this.loadCards(); }
    if (p === 'lookup') {
      this.loadCards();
      if (this.SRV === 'jp' && !this.state.luId) { let j = ''; try { j = localStorage.getItem('sekai-app-pid-jp') || ''; } catch (e) {} if (j) pre.luId = j; }   // 日服記住上次查的 ID
      setTimeout(() => { if (/^\d+$/.test(String(this.state.luId || '')) && !this.state.luData && !this.state.luLoad && !this.state.luTrLoad && !this.state.luTr) this.luLookup(); }, 0);
    }
    if (p === 'art' && this.SRV === 'jp') this.loadCardsJP();
    if (p === 'art' || p === 'rate') this.loadCardX();   // 釋出日（收集率也要：分母預設只算台服已上線）：預設新→舊排序、標出台服未上線卡，張數才跟卡片圖鑑對得起來
    if (p === 'wlsup') { this.loadCards(); this.loadWLSup(); this.loadEvList(); }
    if (p === 'analysis') { this.loadLive(); this.loadEvList(); this.loadBorderHistory(); this.loadBorderDB(); this.loadBorderModel(); this.loadAccData(); }
    if (p === 'rank' || p === 'assistant') { this.loadBorderModel(); this.loadBorderDB(); }
    if (p === 'account' || p === 'admin' || p === 'assistant' || p === 'botadm') { if (this.state.me === undefined) this.loadMe(); }
    if (p === 'account') { this.loadWatchKinds(); this.loadWatches(); this.loadMailSet(); this.loadSocial().then(() => { if (this.state.me && this.state.me.status === 'approved') { this.pbLoad(); this.pbRefresh(); } }).catch(() => {}); }
    if (p === 'assistant') this.loadAi().then(() => this.loadChats()).catch(() => {});
    if (p === 'notices') this.loadNotices();
    if (p === 'car') this.loadCar().then(ok => ok && this.carLoad());
    if (p === 'qa') { if (this.state.me === undefined) this.loadMe(); this.loadQa(); }
    if (p === 'admin') { this.loadAdmin(); this.loadDash('overview'); }
    // 換頁才推一筆歷史（返回鍵回上一頁）；同頁重按、返回鍵觸發、開站第一次都不推。
    // 推的動作放在 componentDidUpdate 的 _syncUrl 裡做：setState 的 callback 比 didUpdate 晚，
    // 若在 callback 才 push，didUpdate 會先用新頁的網址 replace 掉舊頁那筆，返回鍵就回不去了。
    if (changed && !silent) this._pendingPage = p;
    if (changed && p !== 'home') {   // 最近前往：⌘K 沒輸入字時排最前面；使用次數：側欄「常用」自動排
      const recent = [p].concat((this.state.recent || []).filter(x => x !== p)).slice(0, 5);
      const visits = Object.assign({}, this.state.visits || {}); visits[p] = (visits[p] || 0) + 1;
      try { localStorage.setItem('sekai-recent', JSON.stringify(recent)); localStorage.setItem('sekai-visits', JSON.stringify(visits)); } catch (e) {}
      Object.assign(pre, { recent, visits });
    }
    if (p === 'event') { this.loadStories(); this.loadCards(); this.loadEventCards(); this.loadBorderModel(); this.loadBorderDB(); this.loadAccData(); this.loadEvList(); }   // 跟分析中心用同一個模型，終線預測才不會兩頁差很多；活動清單給結算後的 hero 預告下一期
    if (p === 'event') this.loadEvInfo();
    if (p === 'evinfo') { this.loadEvInfo(); this.loadCards(); this.loadGachaPk(); }
    if (p === 'bonuscards') { this.loadEvInfo(); if (!this.bcVals && !this._bcP) this._bcP = import('./js/bonuscards.js?v=5b49820065').then(js => { Object.assign(this, js.bcMembers.call(this)); this.setState({}); }).catch(() => { this._bcP = null; this.setState({ evInfoErr: '頁面程式載入失敗，請重新整理' }); }); }   // 加分卡參考的畫面程式延後載入（js/bonuscards.js）
    if (p === 'sched') { this.loadSched(); this.loadCards(); }
    if (p === 'distrib' && this.state.dvMode === 'event') this.loadEvInfo();
    if (p === 'distrib' && this.state.dvMode === 'char') this.loadDvCh();
    if (p === 'favs') {
      this.loadMst(); this.loadFixtures();
      const fk = {}; (this.state.favs || []).forEach(f => { fk[f.kind] = 1; });   // 縮圖與角色名要用的資料：有收藏那一類才載
      if (fk.card || fk.char) this.loadCards(); if (fk.song) this.loadSongs(); if (fk.gacha) this.loadGachaPk();
    }
    if (p === 'calendar' || p === 'favs') this.loadMsEvents();
    if (p === 'calendar' || p === 'favs' || p === 'calc') this.loadSupportEvents();
    if (p === 'calendar') { this.loadEvInfo(); this.loadSched(); this.loadLoginBonus(); this.loadCharProfiles(); this.loadLives(); this.loadTwExtra(); }
    /* 首頁：預測模型、榜線資料庫（31 KB）、豆森／支援活動、登入獎勵（11 KB）、生日、演唱會與活動清單都不在第一屏，
       以前跟活動 API、主圖同時一起抓；改成瀏覽器閒下來（最晚約 3 秒）再抓，抓到的內容一樣 */
    if (p === 'home') this._idle(() => { this.loadBorderModel(); this.loadBorderDB(); this.loadMsEvents(); this.loadSupportEvents(); this.loadLoginBonus(); this.loadCharProfiles(); this.loadLives(); this.loadEvList(); this.loadTwExtra(); });
    if (this.LIVE_PAGES.includes(p) && !this.LIVE_PAGES.includes(this.state.page)) setTimeout(() => this._liveCatchUp(), 0);
    if (p === 'account') { this.hkLoadCfg(); if (this.state.hkTok && !this.state.hkGrant) this.hkGrantLoad().catch(() => {}); }
    if (p === 'haruki') { this.hzLoad().catch(() => {}); }
    if (p === 'calendar') this.loadSongs();
    if (p === 'whatsnew' || p === 'updates') this.loadWn();
    if (p === 'status') this.loadStatus();
    if (p === 'recap') setTimeout(() => this.loadRecap(), 0);   // 等網址帶來的 recapEv 先套上
    if (p === 'accuracy') this.loadAccuracy();
    const show = () => this.setState(Object.assign(pre, { page: p, sheet: false, cmdk: false, homeCfg: false }, opts && opts.patch), () => {
      // 側欄目前頁捲進視野（側欄長到要捲的時候才有感）；桌機進圖鑑頁直接聚焦搜尋框
      // 只捲側欄自己，而且要扣掉黏在頂端的 Logo＋搜尋列；以前用 scrollIntoView 會連帶把頂部捲出視野
      try { const nav = !this.state.mobile && document.querySelector('.side-nav'), b = nav && nav.querySelector('[data-p="' + (this.famOf(p) || p) + '"]');
        if (b) { const nr = nav.getBoundingClientRect(), br = b.getBoundingClientRect(), top = nr.top + ((nav.querySelector('.side-top') || {}).offsetHeight || 0) + 8;
          if (br.top < top) nav.scrollTop -= top - br.top; else if (br.bottom > nr.bottom - 8) nav.scrollTop += br.bottom - nr.bottom + 8; } } catch (e) {}
      // 分頁籤橫滑（手機）：選到的那一顆捲到中間，不然像「收集室」這種排在後面的分頁進來時根本看不到
      this._subtabScroll();
      // 聚焦要等資料載完再做：載入中→載完那次重繪會把輸入框換掉，太早聚焦會被吃掉（在 _modalSide 裡完成）
      this._focusPage = (changed && !this.state.mobile && this.DB_PAGES.includes(p) && p !== 'story') ? p : null;
    });
    const keep = !!(opts && opts.keepScroll);
    /* 換頁轉場：支援 View Transitions 的瀏覽器先拍下舊畫面，同步畫好新頁再交叉淡化（新頁微微上浮，見 app.html 的 ::view-transition）。
       換頁一律直接回到頂端：以前是邊淡入邊平滑捲動，長頁捲回頂端那段會一路掃過新內容。同一頁重按才平滑捲回頂端。 */
    if (changed && this._vtOk()) {
      const R = document.documentElement.classList, rise = (window.scrollY || 0) < 120;
      R.add('vt-on'); if (rise) R.add('vt-rise');
      let t = null;
      try {
        t = document.startViewTransition(() => {
          window.ReactDOM.flushSync(show);
          if (!keep) window.scrollTo(0, 0);
        });
      } catch (e) { t = null; }
      if (t) {
        if (t.ready) t.ready.catch(() => {});   // 連點換頁時前一段轉場被跳過會 reject，不要變成錯誤訊息
        const done = () => R.remove('vt-on', 'vt-rise');
        t.finished.then(done, done);
        return;
      }
      R.remove('vt-on', 'vt-rise');
    }
    show();
    if (!keep) {
      const toTop = () => { try { window.scrollTo(changed ? { top: 0 } : { top: 0, behavior: this._smooth() }); } catch (e) {} };
      // 開站那一次（載入畫面還在）：捲動會逼瀏覽器先把還沒畫的整頁排版一次、重繪後再排一次；延到下一幀跟正常排版一起做
      if (document.getElementById('boot')) requestAnimationFrame(toTop); else toTop();
    }
  }
  /* 平滑捲動只在使用者沒選「減少動態效果」、動畫不是「精簡」時用（這兩種情況下平滑捲動本身就是動態） */
  _smooth() {
    try { if (this.props.motion === 'subtle' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return 'auto'; } catch (e) {}
    return 'smooth';
  }
  /* 清除鈕按完會跟著空白狀態消失：焦點移回搜尋框，鍵盤不用從頁首重來。觸控裝置不移，免得跳出螢幕鍵盤 */
  _focusFld(k) {
    try { if (this.state.mobile || !matchMedia('(pointer:fine)').matches) return; const el = document.querySelector('input[data-k="' + k + '"]'); if (el) el.focus(); } catch (e) {}
  }
  /* 換頁後捲到某個輸入框並聚焦（收藏與待辦的待辦鈕）：等頁面畫好；上方內容晚到會把欄位推走，所以捲兩次，中途自己捲過就不再動 */
  _goFld(k) {
    let n = 0, y = null;
    const sc = last => {
      const el = document.querySelector('#main input[data-k="' + k + '"]');
      if (!el) { if (++n < 25) setTimeout(() => sc(last), 200); return; }
      if (last && y != null && Math.abs(window.pageYOffset - y) > 4) return;
      el.scrollIntoView({ block: 'center', behavior: 'auto' }); y = window.pageYOffset;
      if (last) return;
      try { el.focus({ preventScroll: true }); } catch (e) {}
      setTimeout(() => sc(true), 900);
    };
    setTimeout(() => sc(false), 350);
  }
  /* 換頁轉場的條件：瀏覽器支援、使用者沒選「減少動態效果」、動畫不是「精簡」、分頁在前景、載入畫面已經收掉 */
  _vtOk() {
    try {
      return typeof document.startViewTransition === 'function' && !!(window.ReactDOM && window.ReactDOM.flushSync)
        && !this._touchOnly()   // 手機不用整頁快照轉場：iPhone 網址列伸縮時快照會整片滑動、底部導覽列跟著跳，改用原地淡入
        && this.props.motion !== 'subtle' && !document.hidden && !document.getElementById('boot')   // 開站那次（深連結）在載入畫面底下，不用轉場
        && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  }
  /* ---------- 網址同步 ----------
     分頁、子分頁與篩選寫進網址：連結可以分享（例：?page=calc&ctab=moyu、?page=cards&cdUnit=ln&cdRar=4），
     重新整理不會掉狀態，返回鍵能回上一頁。只寫「不是預設值」的鍵，網址才不會一長串。 */
  URL_KEYS = { calc: ['ctab'], analysis: ['anaTab', 'anaUid'], borderdb: ['bdbTier'], calendar: ['calY', 'calM'], sched: ['schedTab'], rank: ['rankTab'], collect: ['colTab', 'cq', 'colChar', 'colRar'], songs: ['sq', 'su', 'sv', 'ssort', 'songView', 'sdf', 'slv0', 'slv1', 'sc0', 'sc1', 'smv', 'sor', 'sul', 'syr', 'sch', 'songId'], gacha: ['gq', 'gt', 'gu'], distrib: ['dvMode', 'dvKind', 'dvWl'], evinfo: ['eiId'], recap: ['recapEv', 'recapTier'], accuracy: ['accTau'],
    cards: ['dbq', 'cdUnit', 'cdChar', 'cdAttr', 'cdRar', 'cdSup', 'cdSort', 'cdFut', 'cdSk', 'cdYr', 'cdJp'], chars: ['dbq'], fixtures: ['dbq', 'fixGenre', 'fixSub', 'fixChar', 'fixAttr', 'fixSort'], costumes: ['dbq', 'cosPart', 'cosSrc', 'cosRar', 'cosSex', 'cosChar', 'cosSort', 'cosFut', 'cosImgOk'], exchanges: ['dbq', 'exCat', 'exStat', 'exMat'], mstalk: ['dbq', 'mstView', 'mstUnit', 'mstChar', 'mstStat', 'mstKind', 'mstOwnF'], materials: ['dbq', 'matType'], comics: ['dbq'],
    ost: ['dbq', 'ostCat', 'ostUnit'], karaoke: ['krSong'], chartsim: ['csSong', 'csDiff'], lives: ['dbq', 'liveType', 'liveStat'], news: ['dbq', 'newsTag', 'newsStat'], story: ['stTab', 'stEvent', 'stChar', 'stArea', 'dbq', 'stEp', 'stL', 'stTk', 'stLU', 'stLO', 'stEU', 'stEO', 'stLM'], stickers: ['stkChar', 'stkq'],
    guesswho: ['qzDiff', 'qzTime'], guessjacket: ['qzJMode', 'qzDiff', 'qzAns', 'qzOpts', 'qzTime'], guessmusic: ['qzDiff', 'qzAns', 'qzOpts', 'qzTime'], car: ['g', 'car', 'carView', 'carTab', 'carStView', 'carDate', 'carAs'], botadm: ['bb', 'bg', 'bt'],
    evinfo: ['eiId'], lookup: ['luId'], profile: ['pfId', 'pfVs', 'pfTab', 'pfPcs'], deckpro: ['rs'], teampower: ['tpq'], cardlib: ['clQ', 'clRar', 'clAttr', 'clSk', 'clChar', 'clSort', 'clFut', 'clPick'], gachasim: ['gsGid'], wallpaper: ['bzs', 'bzd'], sharezone: ['szId', 'szSrv'], tut: ['tcat', 'tq'],
    art: ['artQ', 'artUnit', 'artChar', 'artRar', 'artSort'], bonuscards: ['bcQ', 'bcCh'], rate: ['rq', 'ru', 'rr'], wlsup: ['wlsEv', 'wlsCh'], whatsnew: ['wnQ'], updates: ['upQ'] };
  /* 路徑形式的網址（/songs、/recap?recapEv=183）：正式站一律用；本機 python http.server 只會給 /app.html，
     所以主機名是 localhost／127.0.0.1 且目前在 .html 上時維持 ?page=（重新整理才不會 404）。讀網址兩種都認得。 */
  _pathMode() {
    try { return /^https?:$/.test(location.protocol) && (!/\.html$/i.test(location.pathname) || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)); } catch (e) { return false; }
  }
  /* 可分享的絕對網址：_linkTo('recap', { recapEv: '183' }) → https://…/recap?recapEv=183 */
  _linkTo(page, extra) {
    const rel = this._urlOf(Object.assign({}, this.state, { page }, extra || {}));
    return location.origin + (this._pathMode() ? '' : location.pathname) + rel;
  }
  _urlOf(s) {
    const q = new URLSearchParams(), pathMode = this._pathMode();
    if (!pathMode) q.set('page', s.page);
    if (this.SRV === 'jp') q.set('srv', 'jp');          // 分享出去的連結也停在日服
    if (s.dbPick && this.DB_PAGES.includes(s.page)) q.set('pick', s.dbPick.kind + ':' + s.dbPick.id);   // 圖鑑詳情也能分享
    else if (s.songId && s.page === 'songs') q.set('pick', 'song:' + s.songId);   // 歌曲詳情跟卡片一樣：網址帶 ?pick=song:<id>，重新整理、分享都開同一首
    else if (s.gachaGid && s.page === 'gacha') q.set('pick', 'gacha:' + s.gachaGid);   // 卡池詳情
    else if (s.colPick && s.page === 'collect') q.set('pick', s.colPick.kind + ':' + s.colPick.id);   // 收集室的貼圖／稱號
    (this.URL_KEYS[s.page] || []).forEach(k => {
      if (k === 'songId') return;   // 歌曲詳情已經寫成 ?pick=song:<id>；舊的 ?songId= 只讀不寫，網址不會兩個都帶
      const v = s[k], d = (this._urlDefaults || {})[k];
      if (v === undefined || v === null || String(v) === '' || String(v) === String(d === undefined || d === null ? '' : d)) return;
      q.set(k, String(v));
    });
    // 譜面預覽與 B30 帶著哪首歌：?song=ID（譜面另帶 &diff=）
    if (s.page === 'chart' && s.cp && s.cp.songId) { q.set('song', s.cp.songId); q.set('diff', s.cp.diff || 'master'); }
    if (s.page === 'b30' && s.b30Song) q.set('song', s.b30Song);
    const qs = q.toString();
    return pathMode ? (this.pathOf(s.page) + (qs ? '?' + qs : '')) : '?' + qs;
  }
  _syncUrl() {
    try {
      const push = !!this._pendingPage && this.state.page === this._pendingPage;
      if (push) this._pendingPage = null;
      const url = this._urlOf(this.state);
      // 開著詳情（?pick=…）時分頁標題換成「項目名｜類型｜SEKAI 資源中心」；資料晚到（網址沒變）也要補上，關掉就還原
      const pm = this._pickMeta(), pk = pm ? pm.t : '', same = url === this._lastUrl && !push;
      if (same && pk === (this._lastPk || '')) return;
      this._lastPk = pk;
      if (!same) {
        this._lastUrl = url;
        const reuse = push && this._ovReuse; this._ovReuse = false;   // 從彈窗裡換頁：彈窗那一筆歷史直接拿來當新頁（見 _ovSync）
        if (push && !reuse) history.pushState({ p: this.state.page }, '', url); else history.replaceState(Object.assign({ p: this.state.page }, this._ovPushed ? { ov: 1 } : {}), '', url);
      }
      // 分頁標題跟著頁面走：瀏覽器分頁列與歷史紀錄看得出這是哪一頁
      const t = ((this.SRV === 'jp' && this.state.page === 'home') ? '日服現況' : ((this.PAGES[this.state.page] || [])[0] || '')) + (this.SRV === 'jp' ? '（日服）' : ''); const want = pk || ((t ? t + ' · ' : '') + 'SEKAI 資源中心');
      this._wantTitle = want;
      // 每頁自己的 description／og，分享出去的預覽才不會全站同一句
      try {
        const desc = pm ? pm.d : (this.PAGES[this.state.page] || [])[1] || '';
        const setM = (q, v) => { const m = document.querySelector(q); if (m && v && m.getAttribute('content') !== v) m.setAttribute('content', v); };
        setM('meta[name="description"]', desc); setM('meta[property="og:description"]', desc); setM('meta[property="og:title"]', want); setM('meta[property="og:url"]', location.href);
        // 每頁各有自己的預覽圖（tools/build-og.mjs 產在 og/），沒有的頁退回首頁那張
        const og = 'https://project-sekai-center.com/og/' + (this.PAGES[this.state.page] ? this.state.page : 'home') + '.jpg';
        setM('meta[property="og:image"]', og); setM('meta[name="twitter:image"]', og);
      } catch (e) {}
      if (document.title !== want) document.title = want;
    } catch (e) {}
  }
  _cardRow(id) { const s = this.state, f = r => r[0] === id; return (s.rateCards || []).find(f) || (s.jpCards || []).find(f); }   // 卡片圖鑑併進來的日服先行卡在 jpCards
  /* 卡片／角色詳情的上一筆、下一筆：底部兩張小卡（名稱＋縮圖），照列表目前的篩選與排序（_dbNav）；卡片圖鑑表頭的資料日期 */
  dbNbVals(s) {
    const out = s.page === 'cards' && s.cardsBuilt && !s.dbErr ? { dbBuilt: this.builtTxt(s.cardsBuilt) } : {};
    const nav = this._dbNav, pk = s.dbPick;
    const E = { on: false, t: '', img: '' }; out.dbPv = E; out.dbNx = E;
    if (!nav || !pk || nav.kind !== pk.kind || (pk.kind !== 'card' && pk.kind !== 'char')) return out;
    const i = nav.ids.indexOf(pk.id); if (i < 0) return out;
    const nb = j => { const id = nav.ids[j]; if (id == null) return E;
      if (pk.kind === 'char') return { on: true, t: this.chS(id) || this.charName(id), img: this.charaSd(id) };
      const c = this._cardRow(id); return c ? { on: true, t: this.zh(c[7]), img: this.cardImg(c[8], c[2]) } : E; };
    out.dbPv = nb(i - 1); out.dbNx = nb(i + 1);
    return out;
  }
  /* 詳情彈窗（歌曲、卡片、卡池）與活動資料頁選定的那期：分頁標題與 meta description 用的名稱；資料還沒到就是 null */
  _pickMeta() {
    const s = this.state, p = s.page, pk = s.dbPick;
    let n = '', ty = '', d = '';
    if (p === 'songs' && s.songId) { const x = (s.songs || []).find(y => y.id === s.songId); if (x) { n = this.songName(x); ty = '歌曲'; d = '{0}：歌曲詳情，各難度等級、Notes 數、譜面與試聽'; } }
    else if (p === 'cards' && pk && pk.kind === 'card') { const c = this._cardRow(pk.id); if (c) { n = this.zh(c[7]); ty = '卡片'; d = '{0}：卡片詳情，稀有度、屬性、技能與數值'; } }
    else if (p === 'evinfo' && +s.eiId) { const e = this.eiRows().find(y => y.id === +s.eiId); if (e) { n = e.name; ty = '活動'; d = '{0}：活動資料，時程、加成、活動卡與排名獎勵'; } }
    else if (p === 'gacha' && s.gachaGid) { const g = (s.gachas || []).find(y => String(y.id) === String(s.gachaGid)); if (g) { n = this.gn(g.n); ty = '卡池'; d = '{0}：卡池詳情，期間與 PU 卡'; } }
    const T = x => this._i18n ? this._i18n.tr(x) : x;   // 名稱是遊戲原文不翻，類型與說明照介面語言
    return n ? { t: n + '｜' + T(ty) + '｜' + T('SEKAI 資源中心'), d: this.fmt(T(d), n) } : null;
  }
  /* Worker 登入流程失敗時會把 ?auth_error=<代碼> 帶回來（彈回頁只閃一下，說明要在這裡顯示），顯示後從網址拿掉 */
  _authErrFromUrl() {
    try {
      const u = new URL(location.href), code = u.searchParams.get('auth_error');
      if (!code) return;
      u.searchParams.delete('auth_error');
      history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
      const MSG = { discord_taken: '這個 Discord 已綁在另一個網站帳號上', signup_limit: '這個網路今天建立的新帳號太多，請明天再試或換一個網路。' };
      const msg = MSG[code] || ('登入失敗（' + String(code).replace(/[^\w-]/g, '').slice(0, 30) + '）');
      setTimeout(() => this._toast(msg, 6000), 400);
    } catch (e) {}
  }
  /* 「複製此項連結」：目前開著的詳情彈窗（圖鑑、歌曲、卡池、收集室、卡片技能庫）的分享網址；沒有開著的就是這一頁 */
  pickLink() {
    const s = this.state;
    if (s.dbPick) return this._linkTo(this.DB_PAGES.includes(s.page) ? s.page : (this.DB_PAGES.find(p => p.startsWith(String(s.dbPick.kind).slice(0, 4))) || s.page), { dbPick: s.dbPick });
    if (s.songId) return this._linkTo('songs', { songId: s.songId });
    if (s.gachaGid) return this._linkTo('gacha', { gachaGid: s.gachaGid });
    if (s.colPick) return this._linkTo('collect', { colPick: s.colPick, colTab: s.colPick.kind });
    if (s.clPick && s.page === 'cardlib') return this._linkTo('cardlib', {});
    return location.href;
  }
  copyPickLink() {   // 同頁首的「複製連結」：手機叫出系統分享面板，電腦複製到剪貼簿
    const u = this.pickLink(), bad = () => this._toast('無法複製，網址：' + u, 6000);
    if (this.state.mobile && navigator.share) { navigator.share({ title: document.title, url: u }).catch(() => {}); return; }
    try { navigator.clipboard.writeText(u).then(() => this._toast('已複製這一項的連結'), bad); } catch (e) { bad(); }
  }
  /* 返回鍵用：這一頁的篩選鍵都回到預設值。玩家 ID、車隊、製作與播放類的頁不清（那些鍵跟已載入的資料綁在一起） */
  _urlReset(pg) {
    const D = this._urlDefaults || {}, out = {};
    if (/^(car|botadm|lookup|profile|deckpro|gachasim|chartsim|karaoke|wallpaper|sharezone)$/.test(pg)) return out;
    (this.URL_KEYS[pg] || []).forEach(k => { if (k !== 'songId') out[k] = D[k] === undefined ? '' : D[k]; });
    return out;
  }
  _readUrl(at) {   // at＝要解析的 URL（js/hidock.js 換頁用），省略＝目前網址。只認得 URL_KEYS 裡登記的鍵；數字型的鍵照預設值的型別轉回數字
    const patch = {}, L = at || location;
    try {
      const q = new URLSearchParams(L.search); let pg = q.get('page');
      if (!pg) pg = this.pageOfPath(L.pathname);   // /db/songs、/event/rank/borderdb，以及舊的 /songs 形式
      if (pg === 'hubCom') pg = 'hubMe';   // 舊的「社群」樞紐網址
      if (pg === 'whatsnew' && /log|upd|sys|hist/i.test(L.hash + (q.get('tab') || ''))) pg = 'updates';   // 更新紀錄以前在功能介紹頁下半部（#log、?tab=log 之類的舊連結）
      if (!pg || !this._isPage(pg)) return patch;   // 用 _isPage：?page=constructor、__proto__ 這類原型上的名字以前也過得了
      patch.page = pg;
      const pk = q.get('pick'); if (pk && this.DB_PAGES.includes(pg)) { const [kind, id] = pk.split(':'); if (kind && id && /^[A-Za-z]\w{0,19}$/.test(kind) && id.length <= 64 && !/["'\\\]\s<>]/.test(id)) patch.dbPick = { kind, id: /^\d+$/.test(id) ? +id : id }; }
      else if (pk && pg === 'songs') { const m = /^(?:song|music):(\d+)$/.exec(pk); if (m) patch.songId = +m[1]; }   // ?pick=song:1（也認 music:1）
      else if (pk && pg === 'gacha') { const m = /^gacha:(\d+)$/.exec(pk); if (m) patch.gachaGid = m[1]; }
      else if (pk && pg === 'collect') { const m = /^(stamp|honor):(\d+)$/.exec(pk); if (m) { patch.colTab = m[1]; this._colWant = { kind: m[1], id: +m[2] }; } }
      else if (pk && pg === 'cardlib') { const m = /^card:(\d+)$/.exec(pk); if (m) patch.clPick = +m[1]; }   // 卡片技能庫照舊寫 ?clPick=，也認 ?pick=card:
      (this.URL_KEYS[pg] || []).forEach(k => { if (!q.has(k)) return; const d = (this._urlDefaults || {})[k], raw = q.get(k); patch[k] = typeof d === 'number' || k === 'clPick' || k === 'songId' ? (isFinite(+raw) ? +raw : d) : raw; });
      const sg = +q.get('song'); if (sg > 0) { if (pg === 'chart') this._cpWant = { id: sg, diff: q.get('diff') || 'master' }; if (pg === 'b30') patch.b30Song = sg; if (pg === 'calc') { patch.songKey = sg; if (/^[ENHXMA]$/.test(q.get('diff') || '')) patch.diff = q.get('diff'); } }   // clPick 預設是 null，但存的是卡片編號（數字）
    } catch (e) {}
    return patch;
  }
  /* 彩蛋：通往 starmap.html（SEKAI 星圖）。首頁右上角的小星、指令面板打「星圖」、任何頁面輸入 Konami 密碼都會走這裡。
     shoot=true 先讓一道流星劃過、畫面漸暗成夜空，再換頁；偏好減少動態的人直接過去。 */
  openStarmap(shoot) {
    const url = 'starmap.html';
    if (!shoot || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { location.href = url; return; }
    if (!document.getElementById('egg-shoot-css')) {
      const st = document.createElement('style'); st.id = 'egg-shoot-css';
      st.textContent = '.egg-shoot{position:fixed;inset:0;z-index:99999;pointer-events:none;animation:eggFade 1.45s ease-in forwards}' +
        '.egg-shoot i{position:absolute;left:-14%;top:16%;width:300px;height:2.5px;border-radius:3px;background:linear-gradient(90deg,rgba(255,255,255,0),#fff 60%,#ecdcaa);box-shadow:0 0 16px 4px rgba(236,220,170,.7);transform:rotate(17deg);animation:eggStreak 1.35s cubic-bezier(.3,.6,.4,1) forwards}' +
        '.egg-shoot i::after{content:"";position:absolute;right:-3px;top:-3px;width:8px;height:8px;border-radius:50%;background:#fff;box-shadow:0 0 16px 6px rgba(255,255,255,.8)}' +
        '@keyframes eggStreak{0%{transform:translate(0,0) rotate(17deg);opacity:0}8%{opacity:1}100%{transform:translate(135vw,44vh) rotate(17deg);opacity:0}}' +
        '@keyframes eggFade{0%,50%{background:transparent}100%{background:var(--egg-bg)}}';
      document.head.appendChild(st);
    }
    let light = false; try { light = (localStorage.getItem('sekai-starmap-theme') || localStorage.getItem('sekai-theme') || localStorage.getItem('sekai-app-theme')) === 'light'; } catch (e) {}
    const el = document.createElement('div'); el.className = 'egg-shoot'; el.style.setProperty('--egg-bg', light ? '#f1ebdf' : '#05070e'); el.innerHTML = '<i></i>';
    document.body.appendChild(el);
    setTimeout(() => { location.href = url; }, 1400);
  }
  openCmd() {
    this.setState({ cmdk: true, cmdq: '', cmdi: 0 });
    // 搜尋會比對玩家用語（data/aliases.js）與歌曲清單（data/songs-index.js）：打開時先載，打字時多半已經好了
    this.loadAliases().then(() => { if (this.state.cmdk) this.setState({ aliasV: (this.state.aliasV || 0) + 1 }); });
    this.loadSongs();
    setTimeout(() => { if (this._cmdEl) this._cmdEl.focus(); }, 60);
  }

  /* ---------- 計算 ---------- */
  /* sekai-calculator v0.17（scoot method）— 由 ep-calculator.html 移植 */
  /* 剩餘 Life 填 0 是合法輸入（應援的 lifeRate 取下限 1.25），但 calcEPValue 把 0 當成「沒給」換成 1000（1.35）。
     calcEPValue 的預設不動（js/ai.js、js/race.js 傳 0 靠它）；這裡改由呼叫端至少傳 1：1～500 的 lifeRate 都是 1.25，跟真正的 0 同值 */
  _epLife(s) { return Math.max(1, +s.life || 0); }
  calcEPValue(liveType, score, eventRate, bonus, boostRate, power, life) {
    const musicRate0 = (eventRate || 100) / 100, deckRate = (bonus || 0) / 100 + 1;
    life = life || 1000; power = power || 0;
    if (liveType === 'solo' || liveType === 'auto') {
      return Math.floor((100 + Math.floor(score / 20000)) * musicRate0 * deckRate) * boostRate;
    }
    if (liveType === 'multi') {
      const sp = Math.floor((score + 0.075 * power * 5) / 17000);
      return Math.floor((sp + 123) * musicRate0 * deckRate) * boostRate;
    }
    if (liveType === 'cheer') {
      const sp = Math.floor((score + 0.075 * power * 5) / 17000);
      const lifeRate = 1.15 + Math.min(Math.max(life / 5000, 0.1), 0.2);
      return Math.floor(Math.floor((sp + 123) * musicRate0 * deckRate) * lifeRate) * boostRate;
    }
    return 0;
  }
  calcSongScore(d, liveType, power, skill, s6) {
    if (!d || d.length < 11) return 0;
    const base = d[2], baseAuto = d[3], fever = d[10];
    let rate;
    if (liveType === 'solo') rate = base + d[4] * skill + d[5] * s6;
    else if (liveType === 'auto') rate = baseAuto + d[8] * skill + d[9] * s6;
    else rate = base + fever * 0.5 + d[6] * skill + d[7] * s6;
    return Math.floor(rate * power * 4);
  }
  /* 曲名比對用的正規化。日文原名與中文譯名一起比,並且做 NFKC ——
     曲庫有 245 首有中文譯名,只比日文原名的話用中文根本搜不到;
     半形片假名與全形的差異也會讓人搜不到自己看得到的曲子。
     共用設定的選曲與摸魚表的搜尋都走這支,兩處行為要一致。 */
  normSong(t) {
    let x = String(t || '');
    try { x = x.normalize('NFKC'); } catch (e) {}
    return x.toLowerCase().replace(/[\s\u3000]/g, '');
  }
  /* 頁內搜尋的比對鍵：normSong 再逐字轉簡體（data/t2s-chars.js，搜尋字有漢字才載），搜尋字與資料兩邊都轉，繁體、簡體打哪一種都一樣。
     sp＝保留空白與原本的字距（⌘K 用空白分詞）。算過的記起來：同一份資料每打一個字就要整份重比一次 */
  zk(t, sp) {
    const r = String(t == null ? '' : t); if (!r) return '';
    const C = this._zkC || (this._zkC = [new Map(), new Map()]), M = C[sp ? 1 : 0], T = this._t2s; let v = M.get(r);
    if (v === undefined) {
      if (sp) { v = r; try { v = v.normalize('NFKC'); } catch (e) {} v = v.toLowerCase(); } else v = this.normSong(r);
      if (T) v = v.replace(/[㐀-鿿]/g, c => T.get(c) || c);
      if (M.size > 20000) M.clear(); M.set(r, v);
    }
    return v;
  }
  zq(t) { const k = this.zk(t); if (!this._t2s && /[㐀-鿿]/.test(k)) this.loadT2s(); return k; }   // 搜尋字用這支：有漢字就順便載繁簡表，載好重算一次
  loadT2s() {
    if (this._t2sP || Date.now() - (this._t2sBad || 0) < 30000) return this._t2sP || Promise.resolve(null);
    this._t2sP = import(scData('t2s-chars.js')).then(m => { const S = Array.from(m.S); this._t2s = new Map(Array.from(m.T).map((c, i) => [c, S[i]])); this._zkC = null; this.setState({ tsV: 1 }); return this._t2s; })
      .catch(() => { this._t2sP = null; this._t2sBad = Date.now(); return null; });
    return this._t2sP;
  }
  songHay(x) { return this.normSong((x.t || '') + ' ' + (x.tc || '')); }
  songLabel(x) {
    const zh = x.tc && x.tc !== x.t ? x.tc + '／' : '';
    return '#' + x.id + ' ' + zh + x.t + '（' + x.time + 's · R' + x.rate + '）';
  }
  songById(id) { return (this.state.epSongs || []).find(x => x.id === +id) || null; }
  scoreNow(song) {
    const s = this.state;
    if (s.scoreMode === 'direct') return +s.score || 0;
    if (!song || !song.d) return 0;
    const order = [s.diff, 'M', 'X', 'H', 'N', 'E', 'A'];
    const key = order.find(k => song.d[k]);
    return key ? this.calcSongScore(song.d[key], s.mode, +s.power || 0, +s.skill || 0, +s.s6 || 0) : 0;
  }
  epResult() {
    const s = this.state, song = this.songById(s.songKey);
    const rate = song ? song.rate : (+s.rate || 100), time = song ? song.time : 100;
    const score = this.scoreNow(song), F = this.EM[s.energy] || 1;
    const ep = this.calcEPValue(s.mode, score, rate, +s.bonus || 0, F, +s.power || 0, this._epLife(s));
    const cycle = time + this.ivOf();
    const modeName = { solo: 'Solo/Auto', auto: 'Solo/Auto', multi: 'Multi', cheer: 'Cheer' }[s.mode];
    const detail = (s.mode === 'solo' || s.mode === 'auto')
      ? '⌊(100 + ⌊' + this.n(score) + '/20000⌋) × ' + rate + '/100 × ' + ((+s.bonus || 0) / 100 + 1).toFixed(2) + '⌋ × ' + F
      : '⌊(⌊(' + this.n(score) + ' + 0.075×綜合力×5)/17000⌋ + 123) × ' + rate + '/100 × ' + ((+s.bonus || 0) / 100 + 1).toFixed(2) + '⌋' + (s.mode === 'cheer' ? ' × 生存率' : '') + ' × ' + F;
    return {
      ep, F, score, rate, time, cycle, detail, modeName,
      perEnergy: s.energy > 0 ? Math.round(ep / s.energy) : ep,
      perMin: cycle > 0 ? Math.round(ep / (cycle / 60)) : 0,
      perHour: cycle > 0 ? Math.round(ep * 3600 / cycle) : 0
    };
  }
  epFor(energyN) {
    const s = this.state, song = this.songById(s.songKey);
    return this.calcEPValue(s.mode, this.scoreNow(song), song ? song.rate : (+s.rate || 100), +s.bonus || 0, this.EM[energyN] || 1, +s.power || 0, this._epLife(s));
  }
  /* 三種排序回答三個不同的問題：
       eph（每小時活動 P）→ 時間有限時該打哪首
       ep （單局活動 P）  → 體力有限時該打哪首
       score（單局分數）  → 想衝分數／B30 時該打哪首
     分數本來就算出來了,以前只是沒回傳。 */
  effRanking(sortBy, limit) {
    const s = this.state, F = this.EM[s.energy] || 1, iv = this.ivOf();
    const key = sortBy || s.effSort || 'eph';
    const rows = [];
    (s.epSongs || []).forEach(song => {
      if (!song.time || song.time <= 0) return;
      const d = song.d && song.d[s.diff];
      if (!d) return;
      const score = s.scoreMode === 'direct' ? (+s.score || 0) : this.calcSongScore(d, s.mode, +s.power || 0, +s.skill || 0, +s.s6 || 0);
      const ep = this.calcEPValue(s.mode, score, song.rate, +s.bonus || 0, F, +s.power || 0, this._epLife(s));
      const cycle = song.time + iv;
      rows.push({ id: song.id, title: song.t, time: song.time, rate: song.rate, score,
                  ep, eph: Math.round(ep * 3600 / cycle), lv: d[0] });
    });
    return rows.sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, Math.max(1, +limit || 15));
  }

  /* 摸魚表：一首歌到底該打哪個難度。
     跟「效率排行」的差別是難度變成了一個維度 —— effRanking 是把全部歌固定在
     同一個難度上比,摸魚表是每首歌先自己挑出最划算的那一個難度再一起比。

     規則(依需求):
       1. 綠藍黃紅紫(EASY/NORMAL/HARD/EXPERT/MASTER)五個裡面,只留活動 P 最高的那一個。
       2. 彩譜(APPEND)不參與這個五選一,而是篩完之後整批加回來,各自成一列。
     所以最後的列表 = 每首歌一列(五選一) + 所有彩譜各一列。

     為什麼五選一可以直接用活動 P 比:同一首歌的歌長與間隔是固定的,
     每小時 P 只是每局 P 乘上一個同樣的常數,所以不論用哪個排序,
     五個難度裡勝出的都是同一個。挑的時候固定用 ep,語意才對得上「最高PT」。 */
  moyuRanking(sortBy, limit, useFilter) {
    const s = this.state, F = this.EM[s.energy] || 1, iv = this.ivOf();
    const key = sortBy || s.moyuSort || 'ep';
    const scope = s.moyuScope || 'all';
    const FIVE = ['E', 'N', 'H', 'X', 'M'];
    /* 曲名搜尋。全形轉半形再比,不然使用者打半形括號會搜不到全形的曲名;
       中文譯名(tc)有的話也一起比,只記得中文名的人才找得到。 */
    const q = this.zq(s.moyuQ);
    const rows = [];
    (s.epSongs || []).forEach(song => {
      if (!song.time || song.time <= 0 || !song.d) return;
      if (q && this.zk(this.songHay(song)).indexOf(q) < 0) return;
      const cycle = song.time + iv;
      const mk = (dk) => {
        const d = song.d[dk];
        if (!d) return null;
        const score = this.calcSongScore(d, s.mode, +s.power || 0, +s.skill || 0, +s.s6 || 0);
        const ep = this.calcEPValue(s.mode, score, song.rate, +s.bonus || 0, F, +s.power || 0, this._epLife(s));
        return { id: song.id, title: song.t, diff: dk, lv: d[0], notes: d[1],
                 time: song.time, rate: song.rate, score, ep,
                 eph: Math.round(ep * 3600 / cycle),
                 epe: (+s.energy || 0) > 0 ? Math.round(ep / s.energy) : ep };
      };
      if (scope !== 'append') {
        let best = null;
        FIVE.forEach(dk => { const r = mk(dk); if (r && (!best || r.ep > best.ep)) best = r; });
        if (best) { best.kind = 'pick'; rows.push(best); }
      }
      if (scope !== 'five') {
        const a = mk('A');
        if (a) { a.kind = 'append'; rows.push(a); }
      }
    });
    let sorted = rows.sort((a, b) => (b[key] || 0) - (a[key] || 0));
    /* 自訂篩選（omega 要的「前 n%」「≥ n」這類）：依目前排序的那個數值篩。
       top ＝依排序取前 n% 列；gap ＝與第 1 名差距在 n% 以內（值 ≥ 最高×(1−n%)）；min ＝值 ≥ n。
       有篩選時把列數上限放寬到 300，不然「前 30%」會被 40 列的預設上限截掉。 */
    const fm = useFilter === false ? 'none' : (s.moyuFMode || 'none');
    let cap = Math.max(1, +limit || 40);
    if (fm !== 'none' && sorted.length) {
      const n = Math.max(0, +s.moyuFN || 0), v = r => (r[key] || 0);
      if (fm === 'top') sorted = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * n / 100)));
      else if (fm === 'gap') { const top = v(sorted[0]); sorted = sorted.filter(r => v(r) >= top * (1 - n / 100)); }
      else if (fm === 'min') sorted = sorted.filter(r => v(r) >= n);
      cap = Math.max(cap, 300);
    }
    return sorted.slice(0, cap);
  }
  plan() {
    const s = this.state, r = this.epResult();
    const left = Math.max(0, (+s.goal || 0) - (+s.cur || 0));
    const plays = r.ep > 0 ? Math.ceil(left / r.ep) : 0;
    const totalMin = plays * r.cycle / 60;
    const totalEnergy = plays * (+s.energy || 0);
    const recoverable = (+s.natHr || 0) * 2 + (+s.lCan || 0) * 10 + (+s.sCan || 0) * 5 + (+s.crys || 0) * 10;
    const net = Math.max(0, totalEnergy - recoverable);
    const crystal = Math.ceil(net / 10) * 100;
    // NT$ → 水晶 → 體力 → 活動P:每 10 體力 100 石,每場 energy 體力產出 r.ep
    const rate = Math.max(0.1, +s.jRate || 7);
    const twd = crystal / rate;
    const epPerTwd = (+s.energy > 0) ? (r.ep / ((+s.energy) * 10) * rate) : 0;
    return { left, plays, totalMin, totalEnergy, recoverable, net, crystal, twd, epPerTwd, ep: r.ep };
  }
  mult() {
    const s = this.state;
    return ((+s.leader || 0) + 100 + ((+s.m1 || 0) + (+s.m2 || 0) + (+s.m3 || 0) + (+s.m4 || 0)) / 5) / 100;
  }
  gacha() {
    const s = this.state, bd = s.gcT === '0.03b', p = bd ? 0.03 : parseFloat(s.gcT), ceil = bd ? 100 : 300;
    const afford = Math.max(0, Math.floor((+s.gcC || 0) / 300));   // 欄位打成負數時機率會算成負的；已抽數、券數也一樣夾在 0 以上
    const pAfford = 1 - Math.pow(1 - p, afford);
    const eNo = 1 / p, eCeil = (1 - Math.pow(1 - p, ceil)) / p;
    /* 交換券每張抵 10 貼紙：一般池最多 10 張、生日池最多 5 張（master 的 gachaCeilExchangeSummaries：substituteLimit） */
    const usable = Math.max(0, Math.min(Math.floor(+s.gcV || 0), bd ? 5 : 10)), need = Math.max(0, ceil - Math.max(0, +s.gcP || 0) - usable * 10);
    const toCeil = need * 300, note = (bd ? '生日池天井 100 抽、最多用 5 張券；' : '') + '用 ' + usable + ' 張券（抵 ' + usable * 10 + ' 貼紙）後尚需 ' + need + ' 抽';
    return { p, ceil, afford, pAfford: (+s.gcC || 0) >= toCeil ? 1 : pAfford, eNo, eCeil, toCeil, note };   // 水晶夠抽到天井＝一定換得到，不是 1−(1−p)^n
  }
  mysekai() {
    // 先除 4500 取整再算：power / 450000 * 100 的浮點誤差會讓 4500 的整倍數少 0.01；b 也先乘完整數再除（跟 js/core.js、js/ai.js 同式）
    const s = this.state, q = Math.floor((+s.power || 0) / 4500), a = q / 100;
    const b = Math.floor((q + 100) * ((+s.bonus || 0) + 100) / 10000);
    const per = b * 100 * (+s.msFever || 1);
    return { a, b, per, total: Math.round(per * (+s.msStam || 0)) };
  }

  /* ---------- 日曆 ---------- */
  calendarDays() {
    const s = this.state, first = new Date(s.calY, s.calM, 1);
    const start = new Date(first); start.setDate(1 - first.getDay());
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const out = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const dim = d.getMonth() !== s.calM;
      const all = this.eventsOn(d), t0 = d.getTime(), t1 = t0 + 86399999;
      // 長期項目（超過 28 天，例如必中★4、新手應援池）每格都會出現，改放到月曆上方的「長期進行中」帶，不佔格內籤位；
      // 其餘照「今天開始或結束的排前面 → 期間短的排前面」，新開的卡池和活動才不會被擠進 +N
      const evs = all.filter(e => !this._calLong(e)).map((e, j) => [e, j]).sort((a, b) => {
        const ea = a[0], eb = b[0];
        if (!ea.isEv !== !eb.isEv) return ea.isEv ? -1 : 1;   // 每期活動固定排第一
        const ha = (ea._s >= t0 && ea._s <= t1) || (ea._e >= t0 && ea._e <= t1), hb = (eb._s >= t0 && eb._s <= t1) || (eb._e >= t0 && eb._e <= t1);
        if (ha !== hb) return ha ? -1 : 1;
        const la = ea._s && ea._e ? ea._e - ea._s : 0, lb = eb._s && eb._e ? eb._e - eb._s : 0;
        return (la - lb) || (a[1] - b[1]);
      }).map(x => x[0]);
      const isToday = d.getTime() === today.getTime();
      const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      const fresh = evs.filter(e => e._s >= t0 && e._s <= t1).length;
      out.push({
        key, num: d.getDate(), dim, sel: s.daySel === key,
        // 手機版格內只有色點，報讀時要講清楚：「12 月 12 日，15 項：百景競賽、…」
        aria: (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日' + (all.length ? '，' + all.length + ' 項：' + evs.concat(all.filter(e => this._calLong(e))).slice(0, 4).map(e => e.n).join('、') + (all.length > 4 ? '…' : '') : '，沒有項目'),
        fresh: fresh > 0, freshN: fresh,
        // 非本月的日子：以前整格 opacity .55，裡面的「新 N」與活動籤（尤其深色模式）對比掉到 3.3；改成凹陷底色＋虛線框＋日期數字用次要色，文字照原色
        op: '1',
        bg: isToday ? 'color-mix(in oklab,var(--accent) 9%,var(--card))' : (s.daySel === key || dim ? 'var(--bg-soft)' : 'var(--card)'),
        border: (isToday ? 'var(--accent)' : (s.daySel === key ? 'var(--border-2)' : 'var(--border)')) + (dim && !isToday ? ';border-style:dashed' : ''),
        numColor: isToday ? 'var(--accent-deep)' : dim ? 'var(--text-3)' : 'var(--text)',
        events: evs.slice(0, 3).map(e => ({ n: e.n, bg: e.bg, fg: e.fg })),
        // 手機格內的色點只分四色（活動、卡池、Live、其他），只點當天開始的；數字是當天開始的項數
        dots: this.CAL_KINDS.filter((k, i) => evs.some(e => e._s >= t0 && e._s <= t1 && this.calKind(e) === i)).map(k => ({ fg: k[1] })),
        more: evs.length > 3, moreN: Math.max(0, evs.length - 3)
      });
    }
    return out;
  }
  /* 橫捲籤列（.wp-chips、計算中心的 .calc-tabs）：選中的籤在畫面外時捲到中間（WL3 計算器預設選終章，在最右邊看不到）；
     只在選中的值換了才捲，使用者自己滑過的位置不會被拉回來 */
  _chipCenter() {
    try { document.querySelectorAll('.wp-chips,.calc-tabs').forEach(c => {
      const el = c.querySelector('[aria-pressed="true"],[aria-selected="true"]'); if (!el) return;
      const k = el.dataset.v || ''; if (c._selK === k || c.scrollWidth <= c.clientWidth + 1) return; c._selK = k;   // 還排得下（或樣式還沒套上）就先不記，下次更新再看
      const a = c.getBoundingClientRect(), b = el.getBoundingClientRect();
      if (b.left < a.left || b.right > a.right - 24) c.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
    }); } catch (e) {}
  }
  CAL_KINDS = [['活動', 'var(--accent-solid)'], ['卡池', 'var(--lim-fg)'], ['Live', 'var(--live-fg)'], ['其他', 'var(--text-3)']];
  calKind(e) { return e.isEv ? 0 : e.isGacha ? 1 : e.isLive ? 2 : 3; }
  /* 日曆的每期活動：活動資料（master 的官方時間）優先；台服 master 還沒有的用排程預測並標「預測」，日服未公布的標「推估」 */
  calEvents() {
    const s = this.state, jp = this.SRV === 'jp', k = [s.evInfo, s.sched];
    if (this.__calEv && this.__calEv.k[0] === k[0] && this.__calEv.k[1] === k[1]) return this.__calEv.v;
    const seen = {}, N = id => this.fmt(this.tl('第 {0} 期'), id), v = this.eiRows().map(e => { seen[e.id] = 1; return { id: e.id, n: e.name, ty: e.type, s: e.s, e: e.a, no: N(e.id), go: true }; });
    ((s.sched || {}).evFuture || []).forEach(r => {
      if (seen[r[0]] || (jp && r[6] !== 'jp')) return;
      const est = r[6] === 'jp', tag = r[6] === 'tw' ? '' : est ? '推估' : '預測', a = jp ? r[9] : r[3];
      v.push({ id: r[0], n: r[1] || '', ty: r[2], s: a, e: a + r[4] - r[3], no: N(r[0]), tag });
    });
    this.__calEv = { k, v };
    return v;
  }
  _calLong(e) { return !!(e._s && e._e && e._e - e._s > 28 * 86400000); }
  /* 這個月裡進行中的長期項目（超過 28 天），放在月曆上方一條帶子，不再每格都佔掉籤位 */
  calLongBand() {
    const s = this.state, a = new Date(s.calY, s.calM, 1).getTime(), b = new Date(s.calY, s.calM + 1, 0, 23, 59, 59).getTime(), seen = {};
    const out = [];
    const days = []; for (let d = new Date(s.calY, s.calM, 1); d.getTime() <= b; d.setDate(d.getDate() + 7)) days.push(new Date(d));
    days.push(new Date(s.calY, s.calM + 1, 0));   // 也取月底那天：只取 1、8、15、22、29 日的話，30、31 日才開始的長期項目這個月的色帶和日格都看不到
    for (const d of days) {
      this.eventsOn(new Date(d)).forEach(e => { if (!this._calLong(e) || seen[e.n] || e._e < a || e._s > b) return; seen[e.n] = 1; out.push({ n: e.n, bg: e.bg, fg: e.fg, range: e.range }); });
    }
    return out;
  }
  _gachaSpans() {   // [[卡池, 開始毫秒, 結束毫秒]]，跟著 state.gachas 換掉才重算
    const gs = this.state.gachas || [];
    if (this.__gsSrc !== gs) {
      this.__gsSrc = gs;
      this.__gsSpans = gs.map(g => { const a = this.pd(g.s), b = this.pd(g.e); return [g, a ? a.getTime() : null, b ? b.getTime() + 86399000 : null]; });
    }
    return this.__gsSpans;
  }
  eventsOn(d) {
    const t = d.getTime(), evs = [];
    const list = this._gachaSpans().filter(x => x[1] !== null && x[2] !== null && t >= x[1] && t <= x[2]).map(x => x[0]).map(g => {
      const tn = this.tone(g.t);
      const a = this.pd(g.s), b = this.pd(g.e);
      return { n: this.gn(g.n), t: tn.label, bg: tn.bg, fg: tn.fg, ch: (g.ch && g.ch !== '—' ? g.ch : '').replace(/, /g, '、'), chSd: this.chSdList(g.ch), note: g.note || '', range: this.dr(a, b),
        _s: a ? a.getTime() : 0, _e: b ? b.getTime() + 86399000 : 0, gid: g.id || '', isGacha: !!g.id };
    });
    // 每期活動：開始到結算
    { const te = this.tone('活動');
      this.calEvents().forEach(x => {
        if (!(x.s && x.e && t + 86399999 >= x.s && t <= x.e)) return;
        const ty = this.tl((this.DV_EV_TYPES[x.ty] || [x.ty])[0]);
        evs.push({ n: (x.n || x.no) + (x.tag ? '（' + x.tag + '）' : ''), t: te.label, bg: te.bg, fg: te.fg, ch: '', chSd: [], note: x.no + ' · ' + ty, isEv: true, eid: x.go ? x.id : '', range: this.dr(new Date(x.s), new Date(x.e)), _s: x.s, _e: x.e });
      }); }
    // 豆森活動（生日派對／百景競賽）：整天事件，跟卡池排在一起
    const tn = this.tone('豆森活動');
    (this.state.msEvents || []).forEach(x => {
      if (!(x.s && x.e && t + 86399000 >= x.s && t <= x.e)) return;
      list.unshift({ n: this.msEventName(x), t: tn.label, bg: tn.bg, fg: tn.fg, ch: x.k === 'bday' ? (this.charShort(x.ch) || '') : '', chSd: x.k === 'bday' ? this.chSdList(this.charShort(x.ch) || '') : [],
        note: x.k === 'bday' ? ('生日當天 ' + this.md(new Date(x.bs || x.s)) + '，派對期間可做專屬家具與配送') : (x.d || '') + (x.agg ? '（結算 ' + this.md(new Date(x.agg)) + '）' : ''),
        range: this.dr(new Date(x.s), new Date(x.e)), _s: x.s, _e: x.e });
    });
    // 應援活動：開始到結算算一整段，結算後到關閉只剩領獎
    const ts = this.tone('應援活動');
    (this.state.supEvents || []).forEach(x => {
      if (!(x.s && x.c && t + 86399000 >= x.s && t <= x.c)) return;
      const closing = t > x.agg;
      list.unshift({ n: this.supEventName(x) + (closing ? '（結算後領獎期間）' : ''), t: ts.label, bg: ts.bg, fg: ts.fg, ch: '', chSd: [],
        note: '結算 ' + this.md(new Date(x.agg)) + '，關閉 ' + this.md(new Date(x.c)) + '；個人獎勵到 ' + this.n((x.personal || []).slice(-1)[0] ? x.personal.slice(-1)[0][0] : 0) + ' pt，計算中心可試算每天要打幾場',
        range: this.dr(new Date(x.s), new Date(x.agg)), _s: x.s, _e: x.agg });
    });
    // 新曲（台服實裝日）、虛擬 Live（期間）、登入活動、角色生日
    const dayEnd = t + 86399999, push = (label, o) => { const tn = this.tone(label); list.push(Object.assign({ t: tn.label, bg: tn.bg, fg: tn.fg, ch: '', chSd: [], note: '' }, o)); };
    (this.state.songs || []).forEach(x => { if (!x.jp && x.published && x.published >= t && x.published <= dayEnd) push('新曲', { n: '新曲「' + x.title + '」', note: x.composer ? '作者 ' + x.composer : '', range: this.md(d), _s: x.published, _e: x.published }); });
    const seenG = {};
    (this.state.lives || []).forEach(l => {
      if (!(l.s && l.e && dayEnd >= l.s && t <= l.e)) return;
      if (l.g) { if (seenG[l.g]) return; seenG[l.g] = 1; }
      // sch[2] 是全部場次的開演時間；跟 Live 詳情一樣寫「共 N 場（M/D）」，不再誤寫成每天 N 場
      const sch = (l.sch && l.sch[2]) || [], days = {};   // sch = [首場毫秒, 每場分鐘, 各場相對首場的分鐘數]
      sch.forEach(o => { const dt = new Date(l.sch[0] + o * 60000); days[(dt.getMonth() + 1) + '/' + dt.getDate()] = 1; });
      const dk = Object.keys(days), n = sch.length ? '（共 ' + sch.length + ' 場' + (dk.length ? '，' + (dk.length > 2 ? dk[0] + '–' + dk[dk.length - 1] : dk.join('、')) : '') + '）' : '';
      push('虛擬 Live', { n: l.n, isLive: true, note: '虛擬 Live' + n, range: this.dr(new Date(l.s), new Date(l.e)), _s: l.s, _e: l.e });
    });
    // 台服限定（data/tw-extra.js，官方公告，不是預測）：歌曲追加歸在「新曲」類，說明裡列出這天上的曲目
    (this.SRV === 'jp' ? [] : this.state.twExtra || []).forEach(x => {
      if (!(dayEnd >= x.s && t <= x.e)) return;
      const ts = (x.songs || []).find(z => z[1] >= t && z[1] <= dayEnd), sg = ts && (this.state.songs || []).find(y => y.id === ts[0]);
      push(x.k === 'song' ? '新曲' : '其他', { n: x.n, note: '台服限定 · 官方公告：' + x.note + (sg ? '；這天追加「' + sg.title + '」' : ''), range: this.dr(new Date(x.s), new Date(x.e)), _s: x.s, _e: x.e });
    });
    (this.state.loginBonus || []).forEach(x => { if (dayEnd >= x.s && t <= x.e) push('登入活動', { n: x.n, note: '登入就能領', range: this.dr(new Date(x.s), new Date(x.e)), _s: x.s, _e: x.e }); });
    (this.state.charProfiles || []).forEach(b => { if (b.m === d.getMonth() + 1 && b.d === d.getDate()) { const nm = this.charShort(b.ch) || ('#' + b.ch); push('角色生日', { n: nm + ' 的生日', ch: nm, chSd: this.chSdList(nm), note: '生日池與生日 Live 通常同天開', range: this.md(d), _s: t, _e: t }); } });
    // 結束日 2099 年是沒有期限的項目
    return evs.concat(list).filter(x => this.calOn(x.t)).map(x => (x._e > 40e11 ? Object.assign(x, { range: '常駐' }) : x));
  }

  /* ---------- 列表 ---------- */
  gLiveOf(s) { return s.gLive || (s.gq || s.gt || s.gu !== 'all' ? 'all' : 'now'); }
  filteredGachas() {
    const s = this.state, q = this.zq(s.gq), live = this.gLiveOf(s);
    // 「本期」= 卡池的伴生活動就是現在這期。約三成的卡池填了 eid,
    // 生日池與有償池本來就沒有伴生活動,扣掉之後覆蓋率約七成。
    const ck = live === 'ev' ? this.eventClock() : null;
    const now = Date.now();
    // 0 開放中、1 即將開始、2 已結束；結束日當天整天都還算開著，所以加一天
    const ph = g => { const a = this.pd(g.s), b = this.pd(g.e); return !a || !b || b.getTime() + 86400000 <= now ? 2 : a.getTime() > now ? 1 : 0; };
    const G = [[], [], []], T = d => { const x = this.pd(d); return x ? x.getTime() : 0; };
    const hit = g => {
      if (s.gt && g.t !== s.gt) return false;
      if (s.gu !== 'all' && this.unitOf(g.u) !== s.gu) return false;
      if (live === 'ev') {
        if (!ck || !g.eid || +g.eid !== +ck.id) return false;
      }
      if (!q) return true;
      return this.zk((g.n || '') + (g.tn || '') + (g.jn || '') + (g.ch || '') + (g.note || '') + (g.t || '')).includes(q);
    };
    (s.gachas || []).forEach(g => {
      const p = ph(g), w = { now: 0, soon: 1, end: 2 }[live];
      if (w != null && p !== w) return;
      if (hit(g)) G[p].push(g);
    });
    // 開放中照結束日（快結束的在前、常駐在後）、即將開始由近到遠、已結束由新到舊
    return G[0].sort((a, b) => T(a.e) - T(b.e)).concat(G[1].sort((a, b) => T(a.s) - T(b.s)), G[2].sort((a, b) => T(b.s) - T(a.s)));
  }
  /* 曲名語言（跟 B30 共用 sekai-b30-zh）：中文譯名＝B30 定數表的 tc（社群譯名，已轉繁體），沒有譯名的照日文原名 */
  songName(x) { const t = this.state.songZh && ((this.state.constsMeta || {}).tc || {})[x.id]; return t || x.title; }
  filteredSongs() {
    const s = this.state, q = s.sq.trim().toLowerCase();
    // 715 首每個按鍵全掃一次會卡，同一組條件直接回上次結果
    const key = [q, s.su, s.sv, s.ssort, s.sdf, s.slv0, s.slv1, s.sc0, s.sc1, s.smv, s.sor, s.sul, s.syr, s.sch, !!s.spr, s.sgPv, !!s.consts, this.olvOn(), s.olvV, (s.songs || []).length, s.songBpm ? Object.keys(s.songBpm).length : 0].join('|');
    if (this._fsKey === key && this._fsSongs === s.songs) return this._fsVal;
    let val = this._filteredSongs(s, q);
    if (s.spr && this.sgPracIds) { const P = this.sgPracIds(); val = val.filter(x => P.has(x.id)); }   // 只看練習清單（js/pg-songs.js）
    if (this.sgAttrFilter) val = this.sgAttrFilter(val, s);   // MV／原創／解鎖／年份／演唱角色（js/pg-songs.js）
    this._fsKey = key; this._fsSongs = s.songs; this._fsVal = val;
    return val;
  }
  _filteredSongs(s, q) {
    const C = s.consts || {}, ds = s.sdf && s.sdf !== 'all' ? [s.sdf] : ['expert', 'master', 'append'];
    // 官方等級（含 +）開著：等級篩選、排序、搜尋「29+」都用官方等級，29 < 29+ < 30（js/offlv.js 的 key）；「定數」照舊是難易度表的小數
    const O = this.olvOn() ? this._olv : null, lk = (x, d) => O ? O.key(O.get(x.id, d, x.lv[d])) : x.lv[d];
    const pl = t => { const v = O ? O.parse(t) : parseFloat(t); return v > 0 ? v : 0; }, lq = O && O.isQuery(q) ? O.parse(q) : 0;
    const lv0 = pl(s.slv0), lv1 = pl(s.slv1) || 99, c0 = +s.sc0 || 0, c1 = +s.sc1 || 99, cOn = !!(+s.sc0 || +s.sc1), rng = !!(s.sdf !== 'all' || lv0 || pl(s.slv1) || cOn);
    let list = (s.songs || []).filter(x => {
      if (this.SRV === 'jp' && !x.jp && !x.jpp) return false;   // 日服模式不列台服獨佔、日服沒有收錄的歌
      if (s.su !== 'all' && !x.units.includes(s.su)) return false;
      if (s.sv === 'tw' && x.jp) return false;
      if (s.sv === 'jp' && !x.jp) return false;
      if (rng && !ds.some(d => x.lv[d] != null && lk(x, d) >= lv0 && lk(x, d) <= lv1 && (!cOn || (C[x.id + ':' + d] != null && C[x.id + ':' + d] >= c0 && C[x.id + ':' + d] <= c1)))) return false;
      if (lq) return ds.some(d => x.lv[d] != null && lk(x, d) === lq);   // 搜尋「29+」＝找官方等級 29+ 的譜面
      if (!q) return true;
      return (x.title + ' ' + x.composer).toLowerCase().includes(q);
    });
    // 難度別、等級範圍與定數範圍：選了難度別就只看那個難度；沒選就是 EX／MA／APD 任一個符合
    const lvOf = d => x => lk(x, d) || 0, cOf = x => C[x.id + ':master'] || 0;
    // 「最新加入」：日服模式照日服上線時間（日服 musics.publishedAt，跟首頁日服新曲區同一個來源）；台服沒有日服資料的曲目排最後
    const pubOf = this.SRV === 'jp' ? x => x.jp ? x.published : (x.jpp || 0) : x => x.published;
    // BPM／歌長來自社長 bot 的公開資料庫（songBpm[id] = [主BPM, 最低, 最高, 歌長秒]），沒資料的排最後
    const B = s.songBpm || {};
    const bpmOf = x => (B[x.id] && B[x.id][0]) || 0, lenOf = x => (B[x.id] && B[x.id][3]) || 0;
    if (s.ssort === 'new') list = list.slice().sort((a, b) => (pubOf(b) - pubOf(a)) || (b.id - a.id));
    else if (s.ssort === 'bpm') list = list.slice().sort((a, b) => (bpmOf(b) - bpmOf(a)) || (a.id - b.id));
    else if (s.ssort === 'bpmAsc') list = list.slice().sort((a, b) => ((bpmOf(a) || 9999) - (bpmOf(b) || 9999)) || (a.id - b.id));
    else if (s.ssort === 'len') list = list.slice().sort((a, b) => (lenOf(b) - lenOf(a)) || (a.id - b.id));
    else if (s.ssort === 'lenAsc') list = list.slice().sort((a, b) => ((lenOf(a) || 9999) - (lenOf(b) || 9999)) || (a.id - b.id));
    else if (/^(master|append|mc)(Asc)?$/.test(s.ssort)) {
      // 排序依單一難度：MASTER 等級／APPEND 等級／MASTER 定數（以前混用 APPEND 與 MASTER，看不出依哪個排）；沒有該難度的排最後
      const f = s.ssort.startsWith('mc') ? cOf : lvOf(s.ssort.replace('Asc', '')), up = s.ssort.endsWith('Asc');
      list = list.slice().sort((a, b) => ((!f(a)) - (!f(b))) || (up ? f(a) - f(b) : f(b) - f(a)) || (cOf(b) - cOf(a)) || (a.id - b.id));
    }
    else list = list.slice().sort((a, b) => a.id - b.id);
    return list;
  }

  // 輸入期數（純數字）或活動名稱關鍵字 → 對應的活動
  findEv(q) {
    q = String(q || '').trim(); if (!q) return null;
    const list = this.state.evList || []; if (!list.length) return null;
    if (/^\d+$/.test(q)) return list.find(x => String(x.id) === q) || null;
    const lc = q.toLowerCase();
    return list.find(x => (x.name || '').toLowerCase().includes(lc)) || null;
  }

  colFiltered() {
    const s = this.state, q = this.zq(s.cq);
    let list = s.colTab === 'stamp' ? (s.stamps || []) : s.colTab === 'frame' ? (s.frames || []) : s.colTab === 'shop' ? (s.cpShops || []) : (s.honors || []);
    // 角色篩選：貼圖、邊框、收藏 BOX 都有角色編號（稱號沒有，不篩）
    if (s.colChar && s.colTab !== 'honor') list = list.filter(x => x.cid === s.colChar || (x.cids || []).includes(s.colChar));
    if (s.colRar && s.colTab === 'honor') list = list.filter(x => x.rarity === s.colRar);
    if (!q) return list;
    const chs = Array.from({ length: 26 }, (_, i) => i + 1).filter(c => this.chHit(c, q));
    return list.filter(x => chs.some(c => x.cid === c || (x.cids || []).includes(c)) || this.zk((x.name || '') + ' ' + (x.group || '') + ' ' + (x.desc || '')).includes(q));
  }

  /* ---------- 指令面板 ---------- */
  buildCmd() {
    const s = this.state;
    if (!s.cmdk) return [];   // render 每次都會叫這支：面板關著（cmdq 還留著上次的字）時不必每次重畫都把五百多條用語、歌曲、卡池掃一遍
    const q = String(s.cmdq || '').trim(), out = [];
    const m = q.match(/^(ep|score|分數|加成|bonus|綜合力|power|體力|火|boost|技能|skill)\s*([\d,\.]+)$/i);
    const v = m ? +m[2].replace(/,/g, '') : NaN;
    if (isFinite(v)) {   // 「ep 1.2.3」這種解不出數字的不要給一列「= NaN」，按下去會把 NaN 寫進試算欄位
      const map = { ep: 'score', score: 'score', '分數': 'score', '加成': 'bonus', bonus: 'bonus', '綜合力': 'power', power: 'power', '體力': 'energy', '火': 'energy', boost: 'energy', '技能': 'skill', skill: 'skill' };
      const k = map[m[1].toLowerCase()] || 'score';
      const label = { score: '分數', bonus: '活動加成 %', power: '綜合力', energy: '消耗體力', skill: '技能倍率' }[k];
      const patch = { [k]: v, page: 'calc', ctab: 'ep', cmdk: false };
      if (k === 'score') patch.scoreMode = 'direct';
      out.push({ tag: '指令', tagBg: '#f0619e', main: '設定' + label + ' = ' + v.toLocaleString('en-US'), sub: '前往活動 P 精算', run: () => this.setState(patch) });
    }
    /* 沒打字：最近前往 → 熱門（活動總覽、排名、卡池）→ 其他頁面；「複製這頁連結」「待機畫面」排在頁面後面 */
    const HOT = ['event', 'rank', 'gacha'], rec = s.recent || [];
    if (!q) rec.forEach(p => { if (this.PAGES[p]) out.push({ tag: '最近', tagBg: '#8b93ac', main: this.PAGES[p][0], sub: this.PAGES[p][1], run: () => this.go(p) }); });
    if (!q) HOT.forEach(p => { if (!rec.includes(p)) out.push({ tag: '熱門', tagBg: '#d9822b', main: this.PAGES[p][0], sub: this.PAGES[p][1], run: () => this.go(p) }); });
    if (q && /開場|動畫|專場|粒子|intro|anim/i.test(q)) out.push({ tag: '動畫', tagBg: '#ff9db4', main: '開場動畫專場', sub: '六色流星與上千顆光粒子；點畫面換下一個字', run: () => this.playIntro('show') });
    /* 比對：全形半形、大小寫不分；打好幾個字用空白隔開時每一個都要符合（「wl 榜線」「mmj 生日」） */
    const fold = t => this.zk(t, 1);   // 繁簡互通：同頁內搜尋（表還沒載到就照舊）
    this.zq(q);
    const toks = fold(q).split(/\s+/).filter(Boolean);
    const hits = hay => { const h = fold(hay); return toks.every(t => h.includes(t)); };
    /* 有打字時：頁面、玩家用語、設定、角色、歌曲、活動全部計分後一起排（完全一樣＞開頭一樣＞包含），
       「摸魚」會先給「摸魚表」這個分頁，不會先給說明裡剛好提到摸魚表的「計算中心」 */
    const fq = fold(q).trim(), ranked = [];
    const add = (sc, r) => ranked.push({ sc, r, i: ranked.length });
    const lvl = (txt, hi) => { const f = fold(txt); return f === fq ? hi : f.startsWith(fq) ? hi - 8 : 0; };
    Object.keys(this.PAGES).forEach(p => {
      const [n, sub] = this.PAGES[p];
      if (!q) { if (!rec.includes(p) && !HOT.includes(p)) out.push({ tag: '前往', tagBg: '#3f8cf3', main: n, sub, run: () => this.go(p) }); return; }
      const sc = lvl(n, 100) || (hits(n + ' ' + p) ? 80 : hits(n + ' ' + p + ' ' + sub + ' ' + this.famLabel(p)) ? 50 : 0);
      if (sc) add(sc, { tag: '前往', tagBg: '#3f8cf3', main: n, sub, k: p, run: () => this.go(p) });
    });
    /* 手機頁首藏起了「複製連結」「待機畫面」兩顆，固定放在沒打字時的清單裡 */
    if (!q) {
      out.push({ tag: '指令', tagBg: '#6b7894', main: '複製這頁連結', sub: '含目前的篩選，可以直接貼給別人', run: () => { this.setState({ cmdk: false }); this._copyLink(); } });
      out.push({ tag: '開啟', tagBg: '#3f8cf3', main: '待機畫面', sub: this.EXTRA_DESC.x_standby, run: () => this.go('x_standby') });
    }
    { /* 待機畫面不是分頁（疊在目前頁面上），另外列；「時鐘」「桌布」「螢幕保護」也搜得到 */
      const n = '待機畫面', sub = this.EXTRA_DESC.x_standby, run = () => this.go('x_standby');
      if (q) { const sc = lvl(n, 100) || (hits(n + ' 時鐘 桌布 螢幕保護 standby clock') ? 80 : hits(sub) ? 50 : 0); if (sc) add(sc, { tag: '開啟', tagBg: '#3f8cf3', main: n, sub, run }); }
      /* 其他特別專案（素材瀏覽器、Live2D、衝榜劇場…）：名稱與描述都比對；星圖、迴響、聲紋另有彩蛋關鍵字，這裡跳過免得重複 */
      if (q) this.EXTRA_LINKS.forEach(([id, nm]) => {
        if (id === 'x_standby' || id === 'x_starmap' || id === 'x_echoes' || id === 'x_soundprint') return;
        const d = this.EXTRA_DESC[id] || '', sc = lvl(nm, 100) || (hits(nm + ' ' + id.slice(2)) ? 80 : hits(d) ? 50 : 0);
        if (sc) add(sc, { tag: '特別專案', tagBg: '#c9a24a', main: nm, sub: d, run: () => this.go(id) });
      });
    }
    { /* 問卷也不是分頁：打「問卷」「意見」「回饋」「建議」都找得到 */
      const n = '二選一問卷', sub = '23 題、約 3 分鐘：依回答調好設定，也把意見告訴我們', run = () => this.go('x_survey');
      if (q) { const sc = lvl(n, 100) || lvl('問卷', 98) || (hits(n + ' 問卷 意見 回饋 反饋 建議 調查 survey feedback') ? 80 : 0); if (sc) add(sc, { tag: '開啟', tagBg: '#3f8cf3', main: n, sub, run }); }
    }
    if (q) {
      /* 玩家用語（data/aliases.js，五百多條：「摸魚」「周回」「T100」「交換所」…）→ 對應的頁面與分頁 */
      const seenA = new Set();
      this.ALIASES.forEach(row => {
        const [name, , where, alias] = row;
        const als = String(alias || '').split('|').filter(Boolean);
        let al = '', sc = 0;
        als.forEach(a => { const v = lvl(a, 95) || (toks.every(t => fold(a).includes(t)) ? 60 : 0); if (v > sc) { sc = v; al = a; } });
        const nv = lvl(name, 95) || (hits(name) ? 60 : 0);
        if (nv > sc) { sc = nv; al = ''; }
        if (!sc) return;
        const m = /^([A-Za-z0-9_]+)(?:（([^）]*)）)?/.exec(String(where || '').split('／')[0].trim());
        if (!m || !this.PAGES[m[1]]) return;
        const p = m[1], kv = /^([A-Za-z]\w*)=([\w-]+)$/.exec(m[2] || ''), key = name + '|' + p;
        if (seenA.has(key)) return; seenA.add(key);
        const title = String(name).replace(/[，,]\s*sort_by=[^）)]*|（sort_by=[^）]*）/g, '');
        add(p === 'home' ? sc - 40 : sc, { tag: '功能', tagBg: '#16a3a3', k: kv ? '' : p, main: title, sub: '「' + this.PAGES[p][0] + '」' + (al ? ' · 符合「' + al + '」' : ''),
          run: () => { this.go(p); if (kv) this.setState({ [kv[1]]: kv[2] }); } });
      });
      /* 設定：一律帶到設定頁的那一區 */
      this.SET_SEARCH.forEach(([n, id, kw]) => {
        if (!hits(n + ' ' + kw)) return;
        add(lvl(n, 92) || 65, { tag: '設定', tagBg: '#6b7894', main: n, sub: '設定', run: () => { this.go('settings'); setTimeout(() => { const el = document.getElementById(id); if (el) el.scrollIntoView({ block: 'start' }); }, 120); } });
      });
      /* 角色：直接打開角色圖鑑的那一位（顯示玩家打的那個名字，例如「初音」） */
      const seenC = new Set();
      Object.keys(this.CHARA_ID || {}).forEach(nm => {
        const cid = this.CHARA_ID[nm];
        if (seenC.has(cid) || !hits(nm)) return;
        seenC.add(cid);
        const short = this.charShort(cid);
        add(lvl(nm, 96) || 70, { tag: '角色', tagBg: '#e2618f', main: nm, sub: (short && short !== nm ? short + ' · ' : '') + '角色圖鑑', run: () => this.go('chars', { patch: { dbPick: { kind: 'char', id: cid } } }) });
      });
      /* 歌曲：曲名或作曲者（歌曲清單用 data/songs-index.js，打開搜尋時就先載好） */
      (s.songs || []).filter(x => hits(x.title + ' ' + (x.composer || ''))).slice(0, 6).forEach(x => {
        add(lvl(x.title, 94) || 45, { tag: '歌曲', tagBg: '#8a5cd0', main: x.title, sub: (x.composer || '') + (x.jp ? ' · 日服' : ''), run: () => { this.go('songs'); this.setState({ sq: x.title, sp: 1 }); } });
      });
      /* 活動：名稱或期數（首頁載過活動列表才有） */
      const evq = /^\d{1,3}$/.test(fq) ? +fq : 0;
      (s.evList || []).filter(e => e && (evq ? +e.id === evq : hits(e.name || e.event_name || ''))).slice(0, 4).forEach(e => {
        add(evq ? 93 : 45, { tag: '活動', tagBg: '#d9822b', main: (e.name || e.event_name || ('第 ' + e.id + ' 期')), sub: '第 ' + e.id + ' 期 · 活動資料', run: () => { this.setState({ eiId: e.id, eiQ: '' }); this.go('evinfo'); } });
      });
      ranked.sort((x, y) => y.sc - x.sc || x.i - y.i);
      const capTag = {};   // 同一類最多幾筆，免得一類把清單塞滿
      const seenK = new Set();   // 同一頁只留分數最高的那一列（「WL」不會出現兩個 WL3 專區）
      ranked.forEach(({ r }) => { if (r.k) { if (seenK.has(r.k)) return; seenK.add(r.k); } const c = capTag[r.tag] = (capTag[r.tag] || 0) + 1; if (c <= (r.tag === '前往' ? 8 : 5)) out.push(r); });
    }
    this.PRESETS && Object.keys(this.PRESETS).forEach(k => {
      const p = this.PRESETS[k];
      if (q && !hits(p.n)) return;
      out.push({ tag: '預設', tagBg: '#22c3d6', main: '套用情境：' + p.n, sub: '加成 ' + p.bonus + '% · 體力 ' + p.energy, run: () => { this.applyPreset(k); this.setState({ page: 'calc', cmdk: false }); } });
    });
    if (q) {
      // 彩蛋：只有打到相關的字才會浮出來
      if (/存石|存水晶|水晶規劃|要不要抽|抽不抽|未來卡池|規劃|plan/i.test(q)) out.unshift({ tag: '工具', tagBg: '#7a4fc0', main: '存石規劃', sub: '未來一年每一池的 PU 卡與持卡對照，水晶收支推算到每池能存幾抽', run: () => this.go('plan') });
      if (/帳號分析|分析帳號|我的帳號|角色等級|平均等級|收集率|挑戰|profile|\b(fc|ap)\b/i.test(q)) out.unshift({ tag: '工具', tagBg: '#2f6fb5', main: '帳號分析', sub: '綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料、兩帳號比較', run: () => this.go('profile') });
      if (/名片|自訂名片|拼圖|色塊|namecard/i.test(q)) out.unshift({ tag: '工具', tagBg: '#c2477a', main: '名片拼圖', sub: '上傳圖片，自動拆成自訂名片能用的圖形與拼圖步驟', run: () => this.go('namecard') });
    if (/摸魚|摸魚表|哪個難度|活動P|活動 P|每小時|ep-calc/i.test(q)) out.unshift({ tag: '工具', tagBg: '#111111', main: '摸魚表', sub: '活動 P 查詢：每首歌該打哪個難度、最輕鬆又幾乎不虧 P 的選擇', run: () => { location.href = './ep-calc'; } });
    if (/菜根|機器人|bot|排班系統|展示|demo/i.test(q)) out.unshift({ tag: '展示', tagBg: '#5b7cff', main: '菜根機器人展示', sub: 'Discord × 網頁 × Google 試算表，一分半看完', run: () => { location.href = './botdemo.html'; } });
      if (/豆森工作室|像素|像素畫|方塊|瓷磚|設計圖|看板|mystudio|pixel/i.test(q)) out.unshift({ tag: '工具', tagBg: '#4a8f2f', main: '豆森工作室', sub: '圖片轉彩色方塊像素畫（材料、步驟、設計圖、建造播放）、家具擺設模擬、生日看板', run: () => this.go('mystudio') });
      if (/星圖|星空|星座|天文|彩蛋|starmap|songscape/i.test(q)) out.unshift({ tag: '彩蛋', tagBg: '#c9a24a', main: 'SEKAI 星圖', sub: '全曲庫的天文圖鑑：七百多首歌化成一片星空', run: () => this.openStarmap(true) });
      if (/迴響|冒險|遊戲|記者會|公關|echoes|rpg|game/i.test(q)) out.unshift({ tag: '特別專案', tagBg: '#c9a24a', main: '迴響之境 ECHOES', sub: '在六個 SEKAI 之間漂流的抽象冒險：踩拍前進、調音鍛造、危機記者會', run: () => { location.href = 'echoes.html'; } });
      if (/聲紋|傅立葉|頻譜|soundprint|fourier|spectr/i.test(q)) out.unshift({ tag: '特別專案', tagBg: '#c9a24a', main: 'SEKAI 聲紋', sub: '每一首歌的傅立葉肖像：真正的短時傅立葉轉換畫成極座標聲紋', run: () => { location.href = 'soundprint.html'; } });
      (this.state.gachas || []).filter(g => hits((g.n || '') + ' ' + (g.tn || '') + ' ' + (g.jn || '') + ' ' + (g.ch || ''))).slice(0, 6).forEach(g => {
        out.push({ tag: '卡池', tagBg: '#b07500', main: g.n, sub: this.dr(this.pd(g.s), this.pd(g.e)), run: () => this.setState({ page: 'gacha', gq: g.n, gp: 1, gLive: '', cmdk: false }) });
      });
      /* 指令面板的曲目搜尋跟共用設定用同一支正規化:原本只比對日文原名,
         曲庫裡有中文譯名的兩百多首用中文打就找不到。 */
      const nq = this.zk(q);
      (this.state.epSongs || []).filter(x => this.zk(this.songHay(x)).includes(nq)).slice(0, 6).forEach(x => {
        out.push({ tag: '選曲', tagBg: '#9a63d8', main: x.tc && x.tc !== x.t ? x.tc + '／' + x.t : x.t,
                   sub: x.time + 's · R' + x.rate,
                   run: () => this.setState({ page: 'calc', ctab: 'ep', songKey: x.id, epq: '', cmdk: false }) });
      });
      (this.state.tutQA || []).filter(x => hits((x.q || '') + ' ' + (x.kw || ''))).slice(0, 6).forEach(x => {
        out.push({ tag: '教學', tagBg: '#b8e561', main: x.q, sub: '教學大全', run: () => this.setState({ page: 'tut', tq: x.q, tcat: 'all', tOpen: { [x.cat + '::' + x.q]: 1 }, cmdk: false }) });
      });
    }
    /* 沒有結果：不再塞一列「問小幫手」假裝有結果，改由空狀態下方的按鈕（Enter 也會觸發）把問題交給小幫手 */
    return out.slice(0, 30);
  }
  _cmdAsk() {
    const q = String(this.state.cmdq || '').trim(); if (!q) return;
    // 小幫手模組載不到時以前什麼都不說：面板關了、問題也沒送出去，看起來像按了沒反應（提示字跟右下角按鈕同一句）
    this.setState({ cmdk: false }); this.loadHelp().then(() => { this.hpToggle(true, 'bot'); this.hpAsk(q); }, () => this._toast('客服視窗載入失敗，請重新整理')).catch(() => {});
  }
  _copyLink() {
    if (this.state.mobile && navigator.share) { navigator.share({ title: document.title, url: location.href }).catch(() => {}); return; }
    try { navigator.clipboard.writeText(location.href).then(() => this._toast('已複製這一頁的連結'), () => this._toast('無法複製，請手動複製網址')); } catch (e) { this._toast('無法複製，請手動複製網址'); }
  }
  /* ⌘K 搜得到的設定項目：[顯示名稱, 設定頁的區塊 id, 關鍵字] */
  SET_SEARCH = [
    ['伺服器（台服／日服）', 'set-game', '伺服器 台服 日服 jp tw server 切換'],
    ['介面語言', 'set-game', '語言 language english 英文 日文 日本語 简体 簡體 中文 翻譯'],
    ['綁定玩家 ID', 'set-game', '綁定 id uid player 玩家 解除綁定 遊戲帳號'],
    ['歌曲音源版本', 'set-game', '音源 試聽 虛擬歌手版 SEKAI 版 世界 ver vocal 播放'],
    ['主題（淺色／深色）', 'set-look', '主題 深色 淺色 夜間 黑色 暗色 模式 dark light theme 護眼'],
    ['顯示版本', 'set-look', '顯示版本 外觀 皮膚 skin 換裝 文青 舞台 筆記本 偶像 街頭 遊樂園 虛空 賽道 セカイ'],
    ['配色風格與合鳴', 'set-look', '配色 顏色 色彩 合鳴 tone color'],
    ['團體主題色', 'set-look', '團體 主題色 應援色 顏色 ln mmj vbs ws 25'],
    ['語音助手與唸回答', 'set-voice', '語音 助手 麥克風 聲音 唸 朗讀 喚醒 彩球 說話 聽寫 voice siri tts'],
    ['開場動畫', 'set-look', '開場 動畫 自動播放 intro 關掉動畫'],
    ['首頁與側欄版面', 'set-layout', '版面 排序 順序 隱藏 側欄 選單 首頁 區塊 自訂 layout'],
    ['備份與還原', 'set-data', '備份 匯出 匯入 還原 清除 本機 資料 換手機 backup'],
    ['功能引導與快捷鍵', 'set-data', '引導 新手 快捷鍵 鍵盤 shortcut'],
  ];
  NAV_OPEN_DEFAULT = ['今天', '活動', '圖鑑', '工具', '我的'];   // 五個空間、23 個家族，預設全開
  /* 側邊欄「特別專案」的外部頁面：id → 網址（星圖走流星轉場的彩蛋入口） */
  EXTERNAL = { x_starmap: 'starmap.html', x_theater: 'theater.html', x_soundprint: 'soundprint.html', x_echoes: 'echoes.html', x_live2d: 'live2d.html', x_assets: 'assets.html' };
  navOpen(label) {
    const f = this.state.navFold || {};
    if (f[label] != null) return !f[label];
    return this.NAV_OPEN_DEFAULT.includes(label) || /^常用/.test(label);
  }
  /* ===== 收藏與待辦（sekai-fav；備份與雲端同步一起帶） ===== */
  favKey(kind, id) { return kind + ':' + id; }
  /* sekai-fav 來自本機／匯入的備份檔，陣列裡可能夾 null 或缺欄位的項目：一律先確認是物件，否則每個詳情視窗的星號都會讓整頁畫不出來 */
  isFav(kind, id) { const k = this.favKey(kind, id); return (this.state.favs || []).some(f => f && f.k === k); }
  toggleFav(item) {
    const k = this.favKey(item.kind, item.id);
    const cur = (this.state.favs || []).filter(f => f && f.k), has = cur.some(f => f.k === k);
    const next = has ? cur.filter(f => f.k !== k) : cur.concat([{ k, kind: item.kind, id: item.id, n: item.name || '', p: item.p || 'home', patch: item.patch || null, t: Date.now() }]).slice(-200);
    this.setState({ favs: next });
    try { localStorage.setItem('sekai-fav', JSON.stringify(next)); } catch (e) {}
    this._toast(has ? '已從收藏移除' : '已加入收藏（收藏與待辦頁）');
  }
  /* 各詳情視窗的星號：prefix + FavMark／FavTitle／FavFg／FavData */
  favOut(prefix, kind, id, name, p, patch) {
    const on = id != null && this.isFav(kind, id);
    return { [prefix + 'FavMark']: on ? '★' : '☆', [prefix + 'FavTitle']: on ? '從收藏移除' : '加入收藏', [prefix + 'FavFg']: on ? '#f0a020' : 'var(--text-3)', [prefix + 'FavData']: JSON.stringify({ kind, id, name: name || '', p, patch: patch || null }) };
  }
  /* 豆森：還缺哪些家具（未擁有、且還有沒看過的對話靠它解鎖）；收藏與待辦頁用 */
  /* 6.0 起「不用持有藍圖也能做」的家具（fixtures 索引第 15 欄）：算「還缺家具」時視同已擁有 */
  freeBpSet() { const F = this.state.fixtures; if (!F || this._freeBpFor === F) return this._freeBp || new Set(); this._freeBpFor = F; this._freeBp = new Set((F.rows || []).filter(r => r[14]).map(r => r[0])); return this._freeBp; }
  /* 一則對話列了好幾件家具＝其中任一件就能解鎖（master 是同一則的不同變體）：有一件就算已解鎖。
     還沒解鎖的從「能解鎖最多則」的家具開始挑，已經被挑到的家具解鎖的對話不再重複算：n＝最少要做幾件、talks＝可解鎖幾則（不重複） */
  mstSat(r) { const own = this.state.mstOwn || {}, free = this.freeBpSet(); return r[2].some(c => c[0] === 'f' && (own[c[1]] || free.has(c[1]))); }
  mstLack(rows) {
    const s = this.state, d = s.mst, done = s.mstDone || {};
    if (!d) return null;
    const g = {}; let talks = 0, n = 0;
    (rows || d.rows).forEach(r => { if (done[r[0]] || this.mstSat(r)) return; const f = r[2].filter(c => c[0] === 'f'); if (f.length) talks++; f.forEach(c => { (g[c[1]] = g[c[1]] || []).push(r[0]); }); });
    const hit = new Set();
    Object.keys(g).sort((x, y) => g[y].length - g[x].length || x - y).forEach(id => { const left = g[id].filter(t => !hit.has(t)); if (left.length) { n++; left.forEach(t => hit.add(t)); } });
    return { n, talks };
  }
  /* 收藏清單每列的 [縮圖, 說明]：用 kind＋id 查現有資料，查不到就只有名稱 */
  favInfo(s, f) {
    const id = +f.id;
    if (f.kind === 'card') { const c = this._cardRow(id); return c ? [this.cardImg(c[8], c[2]), [this.charName(c[1]), c[2] === 9 ? '生日' : '★' + c[2]].filter(Boolean).join(' · ')] : []; }
    if (f.kind === 'song') { const x = (s.songs || []).find(y => y.id === id); return x && x.jkt ? [/^(https?:|data:)/.test(x.jkt) ? x.jkt : this.ASSET + '/thumbnail/music_jacket/' + x.jkt + '.webp'] : []; }
    if (f.kind === 'gacha') { const g = (s.gachas || []).find(y => String(y.id) === String(f.id)), c = (((s.gachaPk || {})[String(f.id)] || {}).cards || [])[0]; return [c ? this.cardImg(c[4], c[2]) : '', g ? this.md(this.pd(g.s)) + '～' + this.md(this.pd(g.e)) : '']; }
    if (f.kind === 'mat') return [this.matImg(id)];
    return [];
  }
  favVals(s) {
    const out = {};
    if (s.page !== 'favs') return out;
    const KIND = { card: '卡片', char: '角色', fix: '家具', mat: '素材', song: '歌曲', gacha: '卡池', live: '虛擬 Live', comic: '一格漫畫', cos: '服裝' };
    const favs = (s.favs || []).filter(f => f && f.k).sort((a, b) => (b.t || 0) - (a.t || 0));
    const groups = {};
    favs.forEach(f => { const lb = KIND[f.kind] || '其他', g = groups[lb] || (groups[lb] = { label: lb, items: [] }), x = this.favInfo(s, f);
      g.items.push({ k: f.k, n: f.n || (lb + ' #' + f.id), img: x[0] || '', noImg: !x[0], sub: x[1] || '', p: f.p || 'home', patchJson: JSON.stringify(f.patch || {}) }); });
    out.favGroups = Object.values(groups).map(g => Object.assign(g, { count: g.items.length + ' 項' }));
    out.favN = favs.length; out.favEmpty = !favs.length;
    const todo = [];
    const pl = this.planInfo();
    /* 目標是預設的 100 萬、使用者從沒設定過時，不要假裝他有一個「距目標還差」的待辦；改成引導去設定 */
    let goalSet = false; try { goalSet = localStorage.getItem(this.GOAL_KEY) != null; } catch (e) {}
    if (pl.active && !goalSet) todo.push({ id: 'plan', ic: '跑榜', t: '設定本期跑榜目標', s: '在活動試算選目標名次或分數，這裡就會算出每天要打幾場', p: 'calc', foc: 'goal', patchJson: JSON.stringify({ ctab: 'plan' }) });
    else if (pl.active && pl.left > 0) todo.push({ id: 'plan', ic: '跑榜', t: '跑榜：距目標還差 ' + this.short(pl.left) + ' P', s: pl.perDay ? ('每天約 ' + this.n(pl.perDay) + ' 場（約 ' + pl.hrsDay + ' 小時），還有 ' + pl.daysLeft + ' 天') : '到計算中心的活動試算設定每局 EP', p: 'calc', foc: 'goal', patchJson: JSON.stringify({ ctab: 'plan' }) });
    /* 豆森待辦只給真的在用豆森收集功能（勾過持有或看過對話）的人；資料還沒載到時顯示讀取中，不要整張卡空白 */
    const mstUsed = Object.keys(s.mstOwn || {}).length > 0 || Object.keys(s.mstDone || {}).length > 0;
    const lack = mstUsed ? this.mstLack() : null;
    out.favMstLoad = mstUsed && !s.mst;
    if (lack && lack.n) todo.push({ id: 'mst', ic: '豆森', t: '豆森：還缺 ' + this.n(lack.n) + ' 件家具', s: '做出來可解鎖 ' + this.n(lack.talks) + ' 則還沒看的對話', p: 'mstalk', patchJson: JSON.stringify({ mstView: 'fix', mstOwnF: 'no', mstStat: 'todo' }) });
    if (s.me && s.unread) todo.push({ id: 'notice', ic: '通知', t: '有 ' + s.unread + ' 則未讀通知', s: '訂閱的偵測或站內訊息', p: 'notices', patchJson: '{}' });
    if (!s.pid) todo.push({ id: 'pid', ic: '綁定', t: '還沒綁定玩家 ID', s: '綁定後首頁與活動總覽會顯示你的名次與進度', p: 'settings', foc: 'pidInput', patchJson: '{}' });
    out.favTodo = todo; out.favHasTodo = todo.length > 0; out.favNoTodo = !todo.length && !out.favMstLoad;
    return out;
  }
  /* 跑榜計畫：把活動試算的目標／目前 EP 攤到剩餘天數，算每天要打幾場、幾小時、多少體力 */
  planInfo() {
    const s = this.state, ev = this.eventOf(s.live);
    const endAt = ev.aggregate_at || ev.closed_at || ev.aggregated_at || ev.end_at;
    const endMs = endAt ? new Date(endAt).getTime() : 0, now = Date.now();
    const active = !!(ev.id != null && endMs > now);
    const pd = s.pdata || {};
    const left = Math.max(0, (+s.goal || 0) - (+s.cur || 0));
    let pl = null; try { pl = this.plan(); } catch (e) {}
    const plays = pl ? pl.plays : 0;
    const daysLeft = active ? Math.max(1, Math.ceil((endMs - now) / 86400000)) : 0;
    const perDay = daysLeft && plays ? Math.ceil(plays / daysLeft) : 0;
    const minPerDay = (pl && perDay && plays) ? perDay * (pl.totalMin / plays) : 0;
    const hrsDay = minPerDay ? Math.round(minPerDay / 6) / 10 : 0;
    const hrsCap = +s.planHrs || 0;
    return { active, left, plays, ep: pl ? pl.ep : 0, daysLeft, perDay, hrsDay, energyDay: perDay * (+s.energy || 0), feasible: !hrsCap || !hrsDay || hrsDay <= hrsCap, hrsCap, myScore: pd.myScore != null ? pd.myScore : null };
  }
  planHintText() {
    const s = this.state;
    if (!s.pid || !(+s.goal > +s.cur)) return '';
    // 目標是預設的 100 萬、使用者沒設定過：不顯示（同 favVals 的待辦）
    try { if (localStorage.getItem(this.GOAL_KEY) == null) return ''; } catch (e) { return ''; }
    // 首頁／活動總覽也要算每局 EP，曲庫沒載入時先載（一次，之後同計算中心共用）
    if (!this.songById(s.songKey)) { if (!s.epErr) this.loadEpSongs(); return ''; }
    const pi = this.planInfo();
    if (!pi.active || !(pi.left > 0) || !pi.perDay) return '';
    return '跑榜計畫：距目標 ' + this.short(pi.left) + ' P，每天約 ' + this.n(pi.perDay) + ' 場（約 ' + pi.hrsDay + ' 小時） · 還有 ' + pi.daysLeft + ' 天' + (pi.feasible ? '' : ' · 超過每天可玩時數');
  }
  /* 活動試算的「目標名次」籤：各段預測終線（沒有模型就用現在的榜線） */
  planTierChips(s) {
    let rows = []; try { const ba = this.borderAnalysis(); rows = ba ? ba.rows : []; } catch (e) {}
    if (!rows.length) rows = this.bordersOf(s.borders).map(t => ({ rank: t.rank, score: t.score }));
    const want = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const chip = on => ({ on: !!on, bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
    return rows.filter(t => want.includes(t.rank)).map(t => { const v = Math.round(t.proj != null ? t.proj : t.score); return Object.assign({ v, rank: t.rank, n: this.tier(t.rank) + ' · ' + this.short(v) }, chip(s.planTier === t.rank)); });
  }
  gcUpcoming(s) {
    const now = Date.now(), chip = on => ({ on: !!on, bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
    return (s.gachas || []).filter(g => g.s && this.pd(g.s).getTime() > now).sort((a, b) => this.pd(a.s) - this.pd(b.s)).slice(0, 6)
      // 直向清單顯示全名（以前橫捲晶片切成 15 字＋…，全名只放在手機看不到的 title）
      .map(g => { const days = Math.max(1, Math.ceil((this.pd(g.s).getTime() - now) / 86400000)); const nm = String(g.n || '卡池'); return Object.assign({ v: days, full: this.tl(nm) + '（' + this.md(this.pd(g.s)) + '）', n: this.tl(nm) + ' · ' + this.md(this.pd(g.s)) + ' · ' + this.tl(days + ' 天後'), on: +s.gcDays === days }, chip(+s.gcDays === days)); });
  }
  applyPreset(k) {
    const p = this.PRESETS[k]; if (!p) return;
    this.setState({
      preset: k, power: p.power, bonus: p.bonus, energy: p.energy, skill: p.skill, s6: p.s6,
      mode: p.mode, songKey: p.song, diff: p.diff, goal: p.goal, scoreMode: p.scoreMode
    });
    try { localStorage.setItem(this.GOAL_KEY, String(p.goal)); } catch (e) {}
  }

  /* 精簡模式（手機預設開）：設定存在 layout.compact（跟著版面一起存本機、登入後同步雲端）；沒設過＝手機開、桌機關 */
  compactOn(s) { const c = ((s || this.state).layout || {}).compact; return c === true || (c !== false && !!(s || this.state).mobile); }
  setCompact(on) { this.layoutSave(Object.assign({}, this.state.layout || {}, { compact: !!on })); }
  /* 精簡模式的首頁：一個主要資訊區（目前活動＋倒數）＋最多 3 個捷徑，其他區塊收進「其他區塊」，按了才展開 */
  _cmpPost(v) {
    const s = this.state, on = this.compactOn(s), de = document.documentElement;
    if (de.classList.contains('cmp') !== on) de.classList.toggle('cmp', on);
    v.cmpOn = on ? 'true' : 'false'; v.cmpState = on ? '開' : '關';
    v.cmpHome = false;
    if (!v.isHome || !on) return v;
    const ids = this.HOME_BLOCKS.map(b => b[0]), show = v.homeShow || {}, ord = v.homeOrd || {};
    const vis = ids.filter(id => show[id]).sort((a, b) => ord[a] - ord[b]);
    const main = show.hero ? 'hero' : vis.filter(id => id !== 'hi')[0], open = !!s.homeMore, hs = {}, ho = {}, ql = v.quickLinks || [];
    const keep = id => id === main || (id === 'hi' && ord.hi <= ord.hero + 1) /* 介紹卡：手機也直接看得到；自己移到下面的就照樣收合 */ || (id === 'phase' && s.homeMode === 'new');   // 「我是新手」：「今天可以做的 3 件事」緊接在主要資訊區下面，不收合
    ids.forEach(id => { hs[id] = !!show[id] && (keep(id) || open); ho[id] = id === main ? 0 : keep(id) ? 1 : 3 + vis.indexOf(id); });
    ho.promo = show.phase && keep('phase') && main !== 'phase' ? 2 : hs.hi && keep('hi') ? 1 : 0;   // 新手模式：宣傳卡排在 3 件事後面（樣式不動）
    if (ql.length <= 3) hs.quick = false;   // 前 3 個已經在捷徑列，「快速前往」只列其餘的
    const n = vis.filter(id => !keep(id) && (id !== 'quick' || ql.length > 3)).length;
    return Object.assign(v, { homeShow: hs, homeOrd: ho, cmpHome: true, cmpShort: ql.slice(0, 3), quickLinks: ql.slice(3), cmpHasMore: n > 0,
      cmpMoreOpen: open ? 'true' : 'false', cmpMoreLabel: open ? '收起其他區塊' : '其他區塊（' + n + '）' },
      open ? {} : { tutHintOn: false, hasNext: false });
  }
  renderVals() { let v = this.renderVals0(); try { v = this._cmpPost(v); } catch (e) {} try { this._homeLoad(v); } catch (e) {} return v; }
  /* 首頁「最新歌曲」「最新卡片」顯示著才載歌曲／卡片索引（精簡模式收在「其他區塊」裡時不載） */
  _homeLoad(v) {
    const h = v.isHome && v.homeShow, L = this._hnL || (this._hnL = {});
    if (!h) return;
    if (h.newsongs && !L.s) { L.s = 1; this._idle(() => this.loadSongs()); }
    if (h.newcards && !L.c) { L.c = 1; this._idle(() => { this.loadCards(); this.loadCardX(); }); }
  }
  renderVals0() {
    const s = this.state, P0 = (this.SRV === 'jp' && s.page === 'home') ? ['日服現況', '切到日服時的首頁：日服版本、進行中的活動與即時榜線、開放中的卡池與新曲'] : (this.PAGES[s.page] || this.PAGES.home);
    const P = (this.SRV === 'jp' && this.SRV_SUB[s.page]) ? [P0[0], this.SRV_SUB[s.page]] : P0;
    const isDesktop = !s.mobile;
    const chip = (on, c) => on   // on 給 aria-pressed：選中狀態不只靠底色
      ? { on: true, bg: c || 'var(--cta)', fg: '#fff', bd: 'transparent', sh: 'var(--sh-sm)' }
      : { on: false, bg: 'var(--card)', fg: 'var(--text)', bd: 'var(--border)', sh: 'none' };
    const seg = on => on ? { on: true, bg: 'var(--sel-tint)', fg: 'var(--ink)', sh: 'inset 0 0 0 1px var(--sel-line)' } : { on: false, bg: 'transparent', fg: 'var(--text-3)', sh: 'none' };

    /* 導覽 */
    this._navSpecIds = null;
    /* 側欄固定 19 個入口（NAV_SECTIONS），家族內的子頁靠頁首分頁籤切換；自訂順序與隱藏照舊套在入口 id 上。
       以前的來源分組與「常用」自動群組都併掉了：入口少到不需要再自動排常用。 */
    const navItemOf = {};
    const navSpec = this.NAV_SECTIONS.map(([label, fams]) => [label, fams.map(([id, name, dot]) => {
      // 帳號入口一律用家族名「帳號與設定」（樞紐卡、分頁籤都叫這個）；登入狀態改用名稱後的小標表示，不再把入口名稱換成「登入」
      const it = [id, name, dot, id === 'account' ? (s.me ? (s.unread ? s.unread + ' 則未讀' : '') : '未登入') : ''];
      navItemOf[id] = it; return it;
    })]);
    this._navSpecIds = [].concat.apply([], navSpec.map(([, items]) => items.map(it => it[0])));
    const navCur = this.famOf(s.page) || s.page;   // 在子頁時側欄點亮所屬入口
    const navExtra = this.EXTRA_LINKS.map(([id, name, dot]) => ({ id, name, dot, href: this._navHref(id), isNew: !!(this.isNew && this.isNew(id, 14)) }));
    // Mac App 的 NEW 只給 Mac 看（手機、Windows 裝不了，標 NEW 只會誤導）；iPad 的 UA 也寫 Macintosh，用觸控點數排除
    const onMac = (() => { try { return /Macintosh/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1); } catch (e) { return false; } })();
    const subTabs = this.famTabs(s.page).map((id, i) => ({ id, ix: String(i + 1).padStart(2, '0'), isNew: !!(this.isNew && this.isNew(id)) && (id !== 'mac' || onMac), name: this.PAGES[id][0], on: id === s.page ? 'true' : 'false', cur: id === s.page ? 'page' : 'false',
      badge: id === 'notices' && s.unread ? String(s.unread > 99 ? '99+' : s.unread) : '', badgeLabel: id === 'notices' && s.unread ? s.unread + ' 則未讀' : '',
      bg: id === s.page ? 'var(--cta)' : 'var(--card)', fg: id === s.page ? '#fff' : 'var(--text-2)', bd: id === s.page ? 'transparent' : 'var(--border)' }));
    /* 使用者的自訂順序與隱藏：在群組內排序（群組本身不動），首頁與帳號永遠留著 */
    const navHidden = this.layoutOf('nav').hidden;
    const navGroups = navSpec.map(([label, items]) => {
      const byId = {}; items.forEach(it => { byId[it[0]] = it; });
      const ordered = this.layoutApply(items.map(it => it[0]), 'nav').map(id => byId[id])
        .filter(it => it && (navHidden.indexOf(it[0]) < 0 || it[0] === 'home' || it[0] === 'account'));
      return { label, items: ordered };
    }).filter(g => g.items.length).map(({ label, items }) => {
      const gi = this.NAV_SECTIONS.findIndex(x => x[0] === label), hub = gi === 0 ? 'home' : this.SPACE_HUB[this.SPACE_SLUG[gi]];
      const hubOn = hub !== 'home' && s.page === hub;   // 在空間首頁時點亮群組標題（hub* 不屬於任何家族，項目本身不會亮）
      /* 群組可摺疊：預設只展開主頁、帳號、常用、即時資料，其餘收起只留標題；
         目前頁在收起的群組裡時仍顯示那一項，才知道自己在哪。摺疊狀態記本機。 */
      const open = this.navOpen(label);
      const all = items.map(([id, name, dot, tag]) => ({
        id, name, dot, tag: tag || '', href: this._navHref(id),
        bg: navCur === id ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent',
        fg: navCur === id ? 'var(--accent-deep)' : 'var(--text)',
        cur: navCur === id ? 'page' : 'false', isNew: !!(this.famIsNew && this.famIsNew(id))
      }));
      return { label, ic: ['today', 'event', 'db', 'tool', 'me'][gi] || 'today', open, count: open ? '' : String(all.length), all, items: open ? all : all.filter(it => it.id === navCur),
        hub, hubHref: this._navHref(hub), cur: hubOn ? 'page' : 'false', bg: hubOn ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent', fg: hubOn ? 'var(--accent-deep)' : 'var(--text-3)',
        hubTitle: hub === 'home' ? '首頁' : label + '空間首頁', foldLabel: (open ? '摺疊' : '展開') + label + (open ? '' : '（' + all.length + ' 項）') };
    });
    // 第六顆「更多」打開全部功能選單：以前只能長按 Dock 叫出，畫面上看不到入口
    const dockSpec = [['home', '今天', '#4ad1e8'], ['hubEvent', '活動', '#ff9db4'], ['hubDb', '圖鑑', '#7fb4f7'], ['hubTool', '工具', '#3ee0a8'], ['hubMe', '我的', '#ffd94d'], ['music', '音樂', '#44cccc'], ['more', '更多', '#8b93ac']];   // 音樂：手機的播放器入口收進底部導覽，不再用浮在內容上的音符鈕（沒開播放器時 CSS 藏起來）
    const dockHub = s.page === 'favs' || s.page === 'notices' ? 'home' : (this.hubOf(s.page) || s.page);   // 在子頁時也把所屬空間點亮（今天＝首頁、收藏與待辦）
    const DOCK_IC = { home: 'today', hubEvent: 'event', hubDb: 'db', hubTool: 'tool', hubMe: 'me', music: 'music', more: 'more' };
    /* 英日的底部欄用短字（全站詞典的「Database」「マイページ」「もっと見る」塞不進 54px，會從字中間斷行） */
    const dockL = { en: ['Today', 'Events', 'Library', 'Tools', 'Me', 'Music', 'More'], ja: ['今日', 'イベント', '図鑑', 'ツール', 'マイ', '音楽', 'その他'] }[s.lang];
    const dockItems = dockSpec.map(([id, name, dot], i) => ({
      id, name: dockL ? dockL[i] : name, dot, ic: DOCK_IC[id] || 'today', cur: dockHub === id ? 'page' : 'false', href: this._navHref(id), role: id === 'more' ? 'button' : 'link',
      bg: 'transparent',    // 選取底色改由 .dock-bar::before 的滑動膠囊畫（見 app.html），換分頁時從舊位置滑過去
      fg: dockHub === id ? 'var(--accent-deep)' : 'var(--text-2)'
    }));
    const dockIdx = dockSpec.findIndex(d => d[0] === dockHub);
    /* 樞紐頁：狀態一句話＋子頁卡片 */
    /* 狀態列：一句話＋（有意義時）整列可點；hubStatusGo 是點了要去的頁，hubStatusAct 是右側的動作字 */
    let hubStatusGo = '', hubStatusAct = '', hubSub = '';
    const hubStatus = (() => {
      if (s.page === 'hubEvent') { const e = this.eventOf(s.live); const pd = s.pdata || {};
        if (!e.id) return s.liveLoad ? '讀取活動資料…' : s.liveErr ? '活動資料暫時載不到，稍後自動重試' : '目前沒有進行中的活動';
        hubStatusGo = 'event'; hubStatusAct = '活動總覽 →';
        const ea = e.aggregate_at || e.closed_at || e.aggregated_at || e.end_at, eaMs = ea ? new Date(ea).getTime() : 0, sa = e.start_at || e.started_at, saMs = sa ? new Date(sa).getTime() : 0, nw = Date.now();
        const when = saMs && nw < saMs ? '　·　' + this.dur(saMs - nw) + '後開始' : eaMs && nw < eaMs ? '　·　剩 ' + this.dur(eaMs - nw) : eaMs ? '　·　已結算' : '';
        hubSub = (when + (pd.myRank ? '　·　我的名次 #' + this.n(pd.myRank) : '') + (pd.myScore != null ? '　·　' + this.short(pd.myScore) + ' P' : '')).replace(/^　·　/, '');
        return (saMs && nw < saMs ? '即將開始：' : eaMs && nw >= eaMs ? '' : '進行中：') + (e.name || ''); }
      // 圖鑑：介紹一句話，資料版本另放第二行（以前「（讀取資料版本…）」寫在句子裡、被截斷）
      if (s.page === 'hubDb') { const b = s.built || {}; const d = b.cards || b.stories || ''; hubSub = d ? '最近更新 ' + d : ''; return '卡片、歌曲、家具、劇情與 Live 圖鑑，資料每天自動重建'; }
      if (s.page === 'hubTool') { if ((s.calcPresets || []).length) return '已存 ' + s.calcPresets.length + ' 組計算設定'; hubStatusGo = 'calc'; hubStatusAct = '到計算中心設定 →'; return '還沒存任何計算設定：計算中心可以把常用的加成、體力存成一組'; }
      if (s.page === 'hubMe' || s.page === 'hubCom') {
        if (!s.me) { hubStatusGo = 'account'; hubStatusAct = '登入'; return s.me === undefined ? '讀取登入狀態…' : '登入後可用車隊排班、提問所與 AI 助手'; }
        if (s.unread) { hubStatusGo = 'notices'; hubStatusAct = '看通知 →'; }
        return (s.unread ? '有 ' + s.unread + ' 則未讀通知' : '沒有未讀通知') + (s.me.is_admin ? '　·　管理員' : ''); }
      return '';
    })();
    const hubCards = (this.HUBS[s.page] || []).filter(id => this.PAGES[id] && !(id === 'admin' || id === 'botadm')).map(id => { const it = navItemOf[id] || (navSpec.flatMap(g => g[1]).find(x => x[0] === id)) || [id, this.PAGES[id][0], '#8b93ac']; const fam = this._famIndex()[id]; const sub = fam && fam[0] === id ? this.famTabs(id) : [], subs = sub.map(x => this.PAGES[x][0]);
      // 樞紐卡片：有子頁的家族列出成員頁名（比入口頁自己的描述更能看出裡面有什麼），單頁家族沿用頁面描述
      // 精簡模式（手機）：說明縮成一行 —— 子頁只列前 3 個＋「等 N 項」，單頁家族只留描述的第一句
      const cmp = s.mobile && this.compactOn(s), d1 = String(this.PAGES[id][1] || '').split(/[：:，,。；（(]/)[0];
      return { id, name: this.famLabel(id) || this.PAGES[id][0], desc: subs.length > 1 ? (s.mobile ? (cmp && subs.length > 3 ? subs.slice(0, 3).join(' · ') + ' 等 ' + subs.length + ' 項' : subs.join(' · ')) : '') : (cmp ? d1 : this.PAGES[id][1]), subs: s.mobile || sub.length < 2 ? [] : sub.map(x => ({ id: x, n: this.PAGES[x][0], d: this.PAGES[x][1] })), hasSubs: !s.mobile && sub.length > 1, dot: it[2] || '#8b93ac', ix: '', ext: false, isNew: !!(this.famIsNew && this.famIsNew(id)) }; })
      .map((c, i) => Object.assign(c, { ix: String(i + 1).padStart(2, '0') }))
      /* 特別專案放進所屬家族所在的空間，當「延伸」卡片 */
      .concat(this.EXTRA_LINKS.filter(([id]) => (this.HUBS[s.page] || []).includes(this.EXTRA_FAM[id])).map(([id, name, dot]) => ({ id, name, desc: s.mobile && this.compactOn(s) ? String(this.EXTRA_DESC[id] || '').split(/[：:，,。；]/)[0] : (this.EXTRA_DESC[id] || ''), dot, ix: '延伸 · ' + this.famLabel(this.EXTRA_FAM[id]), ext: true, isNew: !!(this.isNew && this.isNew(id)) })));

    /* 首頁：活動 */
    const ev = this.eventOf(s.live);
    const endAt = ev.aggregate_at || ev.closed_at || ev.aggregated_at || ev.end_at;
    const startAt = ev.start_at || ev.started_at || ev.startAt;
    /* 榜線公布：結算之後約 10 分鐘（HiSekai 2026-09 新增 ranking_announce_at）。
       跑榜的人在意的是「幾點看得到最終名次」，不只是幾點截止。 */
    const annMs = ev.ranking_announce_at ? new Date(ev.ranking_announce_at).getTime() : null;
    const annLabel = annMs ? '榜線公布 ' + this.srvT(annMs) + (annMs < Date.now() ? '（已公布）' : '') : '';
    const endMs = endAt ? new Date(endAt).getTime() : null;
    const startMs = startAt ? new Date(startAt).getTime() : null;
    const now = Date.now();
    this._endMs = (startMs && now < startMs) ? startMs : endMs;   // 給每秒倒數直接寫 DOM 用，免整頁重算；開跑前倒數的是開始時間
    let prog = 0;
    if (startMs && endMs && endMs > startMs) prog = Math.max(0, Math.min(1, (now - startMs) / (endMs - startMs)));
    const myRanks = this.ranksOf(s.live);
    const myBorders = this.bordersOf(s.borders, true);
    const pd = s.pdata || {};

    const hhmm = ms => this.srvT(ms);   // 伺服器時區（見 srvT）
    /* 結算後到下期開始之間：首頁與活動總覽的 hero 直接預告下一期，提醒鈕改成「下期開始提醒我」 */
    const liveEnded = !!(endMs && now >= endMs);
    const nextEv = (s.evList || []).filter(e => e.start_at && new Date(e.start_at).getTime() > now).sort((a, b) => new Date(a.start_at) - new Date(b.start_at))[0] || null;
    /* 首頁依活動階段給建議：開跑前／開跑／中盤／最後衝刺／結算中／下期預告，各配四個捷徑 */
    const phase = s.homeMode === 'new' ? this.nbPhase({ ev, startMs, endMs, now, nextEv }) : (() => {
      if (!ev.id || (!startMs && !endMs)) return null;   // 沒活動資料就不猜
      const A = (n, p, patch) => ({ n, p, patchJson: JSON.stringify(patch || {}) });
      const preActs = [A('活動加成卡', 'event'), A('當期卡池', 'gacha'), A('體力回復試算', 'calc', { ctab: 'stam' }), A('上期回顧', 'recap')];
      if (startMs && now < startMs) return { k: 'pre', label: '開跑前', tone: '#3f8cf3', title: '距開始 ' + this.dur(startMs - now) + '　·　' + hhmm(startMs) + ' 開跑',
        tip: '先看加成卡與卡池，把隊伍組好；開跑前把體力回滿、卡池要抽的先抽，開跑第一天就能上速度。', acts: preActs };
      if (endMs && now >= endMs) {
        const annDone = annMs ? now >= annMs : now >= endMs + 600000;
        if (nextEv) { const ns = new Date(nextEv.start_at).getTime();
          return { k: 'next', label: '下期預告', tone: '#8350c4', title: this.tl(nextEv.name || '下期活動') + (s.lang === 'en' ? ' · ' : '　·　') + this.tl(hhmm(ns) + ' 開始（' + this.dur(ns - now) + '）'),   // 英日介面：活動名與時間分開翻（活動名裡的「，」會把整段切壞）
            tip: '結算後的空檔：領獎、補豆森素材、算下期抽卡預算；下期加成卡公布後再組隊。', acts: [A('最終榜線', 'rank', { rankTab: 'border' }), A('上期回顧', 'recap', { recapEv: String(ev.id || '') }), A('抽卡預算', 'calc', { ctab: 'gacha' }), A('活動日曆', 'calendar')] }; }
        return { k: 'post', label: annDone ? '已結算' : '結算中', tone: '#8b93ac', title: annDone ? '名次已公布，可以領獎了' : '結算後約 10 分鐘公布最終名次',
          tip: '看最終榜線與自己的名次曲線，順手存一張分享圖；下期時間出來會顯示在這裡。', acts: [A('最終榜線', 'rank', { rankTab: 'border' }), A('上期回顧', 'recap', { recapEv: String(ev.id || '') }), A('收藏與待辦', 'favs'), A('活動日曆', 'calendar')] };
      }
      if (endMs && endMs - now < 86400000) return { k: 'final', label: '最後衝刺', tone: '#ff5c7a', title: '剩 ' + this.dur(endMs - now) + '　·　' + hhmm(endMs) + ' 結算',
        tip: '最後一天榜線通常再漲一到兩成：盯目標分段的時速，別等結算前一小時才補分；結算前 10 分鐘的場次可能算不進去。', acts: [A('分段榜線', 'rank', { rankTab: 'border' }), A('效率排行', 'calc', { ctab: 'eff' }), A('跑榜工作室', 'deckpro'), A('活動試算', 'calc', { ctab: 'plan' })] };
      if (prog < 0.3) return { k: 'early', label: '開跑階段', tone: '#0eb3c5', title: '已過 ' + Math.round(prog * 100) + '% · 先定目標與每天要打的場數',
        tip: '用活動試算把目標分段換算成每天場數，效率排行挑歌；前段榜線還沒定型，不用急著追。', acts: [A('活動試算', 'calc', { ctab: 'plan' }), A('活動加成卡', 'event'), A('效率排行', 'calc', { ctab: 'eff' }), A('榜線走勢', 'rank')] };
      return { k: 'mid', label: '中盤', tone: '#f0a020', title: '已過 ' + Math.round(prog * 100) + '% · 對照榜線調整節奏',
        tip: '中盤榜線最準：看終線預測決定要加速還是摸魚，體力別攢到最後一天。', acts: [A('分段榜線', 'rank', { rankTab: 'border' }), A('效率排行', 'calc', { ctab: 'eff' }), A('分析中心', 'analysis'), A('活動試算', 'calc', { ctab: 'plan' })] };
    })();

    /* 近期卡池：以前是「沒結束的依開始日升冪取 3」，結果永遠是最早開、一路開到年底的長期池，即將開放的擠不進來。
       現在先取還沒開始的（依開始日），不足 3 張再補快結束的進行中池；常駐、新手、有償池不列 */
    const upAll = (s.gachas || []).map(g => ({ g, a: this.pd(g.s), b: this.pd(g.e) }))
      .filter(x => x.a && x.b && x.b.getTime() + 86399000 >= now && !/常駐|新手|有償/.test((x.g.t || '') + ' ' + (x.g.n || '')));
    const upSoon = upAll.filter(x => x.a.getTime() > now).sort((x, y) => x.a - y.a);
    const upLive = upAll.filter(x => x.a.getTime() <= now).sort((x, y) => x.b - y.b);
    const upcoming = upSoon.concat(upLive).slice(0, 3)
      .map(({ g, a, b }) => {
        const tn = this.tone(g.t), started = a.getTime() <= now, chSd = this.chSdList(g.ch);
        return {
          gid: String(g.id || ''), n: this.gn(g.n), t: tn.label, bg: tn.bg, fg: tn.fg, ch: (g.ch || '').replace(/, /g, '、'), chSd, hasSd: chSd.length > 0, patchJson: JSON.stringify({ gachaGid: g.id }),
          when: this.tl(started ? '進行中 · 至 ' + this.md(b) : this.md(a) + ' 開始（' + Math.max(1, Math.ceil((a.getTime() - now) / 86400000)) + ' 天後）')
        };
      });

    /* 首頁右半：當前主要卡池（進行中、非有償／常駐；本期活動池優先，再依開始日新到舊）與遊戲通知 */
    const evId = String(ev.id || ev.event_id || '');
    const homeGacha = (s.gachas || []).map(g => ({ g, a: this.pd(g.s), b: this.pd(g.e) }))
      .filter(x => x.a && x.b && x.a.getTime() <= now && x.b.getTime() + 86399000 >= now && x.g.t !== '有償池' && x.g.t !== '常駐池')
      .sort((x, y) => ((evId && String(y.g.eid) === evId ? 1 : 0) - (evId && String(x.g.eid) === evId ? 1 : 0)) || (y.a - x.a))
      .slice(0, 3)
      .map(({ g }) => this.gpCard(g, evId));
    const NTAG = { information: '公告', event: '活動', gacha: '招募', music: '樂曲', campaign: '企劃', update: '更新', bug: '問題' };
    const homeNews = (s.news || []).filter(x => x.s <= now && !(x.e && x.e < now)).slice(0, s.mobile ? 3 : 6)
      .map(x => ({ id: x.id, title: x.title, tag: NTAG[x.tag] || x.tag, ...this.tagTone(NTAG[x.tag]), date: this.md(new Date(x.s)), url: x.url || '#' }));   // 日期跟全站一樣寫 12/4

    /* 計算結果 */
    const epR = this.epResult(), pl = this.plan(), goal = +s.goal || 0, cur = +s.cur || 0;
    const left = pl.left, plays = pl.plays, hours = pl.totalMin / 60;
    const song = this.songById(s.songKey);
    const modeLabels = { solo: '個人', auto: '自動', multi: '協力', cheer: '排位對戰' };

    let resultLabel = '', resultValue = '', resultSub = '', resultStats = [], calcFields = [], formulaText = '', formulaNote = '', calcInputTitle = '', planDays = [], planDaysNote = '';
    if (this.pgCalcPre) ({ calcFields, calcInputTitle, formulaNote, formulaText, planDaysNote, resultLabel, resultStats, resultSub, resultValue } = this.pgCalcPre(s, { calcFields, calcInputTitle, formulaNote, formulaText, planDaysNote, resultLabel, resultStats, resultSub, resultValue, epR, hours, left, modeLabels, pl, planDays, plays, song }));   // 計算中心各分頁的結果與公式：js/pg-calc.js（進頁才載；之前這些值維持空的，calc.html 也還沒畫）

    const boostTable = [0, 1, 2, 3, 5, 7, 10].map(b => {
      const ep = this.epFor(b);
      return { n: b + ' ×' + (this.EM[b] || 1), ep: this.n(ep), per: b > 0 ? this.n(Math.round(ep / b)) : '—', rowBg: b === s.energy ? 'color-mix(in oklab,var(--accent) 8%,transparent)' : 'transparent' };
    });
    const effSort = s.effSort || 'eph';
    const EFF_SORTS = [['eph', '每小時 P', '時間有限'], ['ep', '單局 P', '體力有限'], ['score', '單局分數', '衝分數']];
    const effSortChips = EFF_SORTS.map(([v, n2, hint]) => {
      const on = effSort === v, st = chip(on, 'var(--cta)');
      return Object.assign({ v, n: n2, hint }, st);
    });
    /* 效率排行／摸魚表只有計算中心在畫。ctab 離開計算中心後還留著，以前在別頁每次重畫都把整個曲庫重算、重排一次 */
    const onCalc = s.page === 'calc';
    const effRows = (onCalc && s.ctab === 'eff' ? this.effRanking(effSort) : []).map((r, i) => ({
      i: i + 1, title: r.title, meta: 'Lv.' + r.lv + ' · ' + r.time + 's · R' + r.rate,
      // 主欄跟著排序走,次欄固定給另外兩個數字,一眼看得到取捨
      main: effSort === 'score' ? this.short(r.score) : effSort === 'ep' ? this.n(r.ep) : this.short(r.eph, '/h'),
      sub: effSort === 'score' ? (this.short(r.eph, '/h')) : effSort === 'ep' ? (this.short(r.eph, '/h')) : (this.n(r.ep) + ' P'),
      eph: this.short(r.eph, '/h'), ep: this.n(r.ep) + ' P', score: this.short(r.score),
      numColor: i === 0 ? this.txt('#eab308') : i === 1 ? this.txt('#94a3b8') : i === 2 ? this.txt('#e28743') : 'var(--text-3)',
      rowBg: r.id === +s.songKey ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent'
    }));

    /* 摸魚表 */
    const moyuSort = s.moyuSort || 'ep';
    const MOYU_SORTS = [['ep', '單局 P', '最高單局 P'], ['eph', '每小時 P', '時間有限'], ['epe', '每體力 P', '省體力'], ['score', '單局分數', '衝分數']];
    const moyuSortChips = MOYU_SORTS.map(([v, n2, hint]) => {
      const on = moyuSort === v, st = chip(on, 'var(--cta)');
      return Object.assign({ v, n: n2, hint }, st);
    });
    const MOYU_SCOPES = [['all', '五選一＋彩譜'], ['five', '只看五選一'], ['append', '只看彩譜']];
    const moyuScopeChips = MOYU_SCOPES.map(([v, n2]) => {
      const on = (s.moyuScope || 'all') === v, st = chip(on);
      return Object.assign({ v, n: n2 }, st);
    });
    const moyuAll = onCalc && s.ctab === 'moyu' ? this.moyuRanking(moyuSort, +s.moyuLimit || 40) : [];
    const MOYU_FILTERS = [['none', '不篩選'], ['top', '前 n%'], ['gap', '與最高差 ≤ n%'], ['min', '≥ n']];
    const moyuFMode = s.moyuFMode || 'none';
    const moyuFilterChips = MOYU_FILTERS.map(([v, n2]) => {
      const on = moyuFMode === v, st = chip(on);
      return Object.assign({ v, n: n2 }, st);
    });
    const moyuUnit = moyuSort === 'score' ? '分' : moyuSort === 'eph' ? 'P/h' : moyuSort === 'epe' ? 'P/體力' : 'P';
    const moyuFN = Math.max(0, +s.moyuFN || 0);
    const moyuFHint = moyuFMode === 'none' ? '' :
      moyuFMode === 'top' ? ('依' + (moyuSort === 'score' ? '單局分數' : moyuSort === 'eph' ? '每小時 P' : moyuSort === 'epe' ? '每體力 P' : '單局 P') + ' 排序取前 ' + moyuFN + '% → ' + moyuAll.length + ' 列') :
      moyuFMode === 'gap' ? ('與第 1 名差距 ≤ ' + moyuFN + '%' + (moyuAll.length ? '（≥ ' + this.n(Math.round((moyuAll[0][moyuSort] || 0) * (1 - moyuFN / 100))) + ' ' + moyuUnit + '）' : '') + ' → ' + moyuAll.length + ' 列') :
      ('≥ ' + this.n(moyuFN) + ' ' + moyuUnit + ' → ' + moyuAll.length + ' 列');
    const moyuRows = moyuAll.map((r, i) => ({
      i: i + 1, title: r.title,
      diff: this.DIFF_NAME[r.diff] || r.diff, diffColor: this.DIFF_COLOR[r.diff] || 'var(--text-3)', diffFg: this.fgOn(this.DIFF_COLOR[r.diff] || ''),
      // 彩譜是「另外加回來的那一批」,給它一個明確的標記,不然跟五選一的贏家混在一起看不出來
      tag: r.kind === 'append' ? '彩譜' : '五選一',
      tagBg: r.kind === 'append' ? 'color-mix(in oklab,#f0619e 18%,transparent)' : 'var(--card-2)',
      tagFg: r.kind === 'append' ? '#c4407c' : 'var(--text-3)',
      meta: 'Lv.' + r.lv + ' · ' + r.notes + ' notes · ' + r.time + 's · R' + r.rate,
      main: moyuSort === 'score' ? this.short(r.score) : moyuSort === 'eph' ? this.short(r.eph, '/h')
            : moyuSort === 'epe' ? this.n(r.epe) : this.n(r.ep),
      sub: moyuSort === 'ep' ? (this.short(r.eph, '/h')) : (this.n(r.ep) + ' P'),
      numColor: i === 0 ? this.txt('#eab308') : i === 1 ? this.txt('#94a3b8') : i === 2 ? this.txt('#e28743') : 'var(--text-3)',
      rowBg: r.id === +s.songKey ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent'
    }));

    /* 教學 */
    const tq = this.zq(s.tq);
    /* 只有教學大全頁用得到：搜尋詞離開頁面後還留著，以前在每一頁每次重畫都把全部教學內文轉小寫比對一次 */
    const tutSrc = s.page === 'tut' ? (s.tutQA || []) : [];
    // 排序：標題相符 → 關鍵字相符 → 內文相符，同級照原順序
    const tutHit = x => this.zk(x.q || '').includes(tq) ? 0 : this.zk(x.kw || '').includes(tq) ? 1 : this.zk(this.tutText(x)).includes(tq) ? 2 : 9;
    const tutHits = !tq ? tutSrc : tutSrc.map((x, i) => ({ x, i, r: tutHit(x) })).filter(o => o.r < 9).sort((a, b) => a.r - b.r || a.i - b.i).map(o => o.x);
    const tutAll = s.tcat === 'all' ? tutHits : tutHits.filter(x => x.cat === s.tcat);
    const tutAllN = tq && s.tcat !== 'all' && tutHits.length > tutAll.length ? tutHits.length : 0;   // 其他分類也有結果：列表下方給「全部分類有 N 則」
    const catMeta = id => (s.tutCats || []).find(c => c.id === id) || { name: id, c: '#8b93ac' };
    // 手機先給 20 則再展開;桌機維持原本的 60 上限
    // 手機先 20 則、桌機先 60 則，按「顯示其餘」就全部列出（以前桌機只到第 60 則、後面完全看不到，手機的剩餘數也算錯）
    const tutCap = s.tutMore || s.tcat === 'faq' ? Infinity : (s.mobile ? 20 : 60);   // 常見問題一頁看完（約 20 題）
    const tutMoreBtn = tutAll.length > tutCap;
    const tutMoreN = tutMoreBtn ? tutAll.length - tutCap : 0;
    // 閱讀進度：目前分類（或全部）裡勾了「看完了」的條目數
    const tDone = s.tutDone || {}, tScope = tutSrc.filter(x => s.tcat === 'all' || x.cat === s.tcat), tRead = tScope.filter(x => tDone[x.cat + '::' + x.q]).length;
    const tutRows = tutAll.slice(0, tutCap).map((x, i) => {
      // 點「第一週新手」時預設只展開第一則（tOpen 記 0＝使用者收起來）
      const key = x.cat + '::' + x.q, open = s.tOpen[key] != null ? !!s.tOpen[key] : (i === 0 && s.tcat === 'newbie' && !tq), cm = catMeta(x.cat), done = !!tDone[key];
      return {
        key, q: x.q, cat: cm.name, open, done, doneLbl: done ? '已看完' : '看完了',
        catBg: cm.c, catFg: '#15203a',
        border: open ? 'var(--border-2)' : 'var(--border)',
        arrow: open ? 'rotate(180deg)' : 'none',
        body: open ? React.createElement('div', { dangerouslySetInnerHTML: { __html: x.a || '' } }) : null
      };
    });

    /* 卡池 / 歌曲 */
    const gAll = this.filteredGachas(), gPer = 25;
    const gPages = Math.max(1, Math.ceil(gAll.length / gPer));
    const gp = Math.min(s.gp || 1, gPages);
    const gachaRows = gAll.slice((gp - 1) * gPer, gp * gPer).map(g => {
      const tn = this.tone(g.t);
      const ds = this.pd(g.s), de = this.pd(g.e), nowD = Date.now();
      const dEnd = de ? new Date(de.getFullYear(), de.getMonth(), de.getDate() + 1).getTime() : 0;   // 結束日整天都算進行中
      const days = ms => Math.ceil(ms / 86400000);
      const st = !ds || !de ? ['', ''] : nowD < ds.getTime() ? [days(ds.getTime() - nowD) + ' 天後開始', 'var(--text-3)'] : nowD < dEnd ? [de.getFullYear() >= 2090 ? '進行中 · 常駐' : '進行中 · 剩 ' + days(dEnd - nowD) + ' 天', 'var(--ok)'] : ['已結束', 'var(--text-3)'];   // 常駐池結束日寫 2099，不要顯示「剩 26690 天」
      const ended = !!(de && nowD >= dEnd), notYet = !!(ds && nowD < ds.getTime());
      return {
        gid: g.id || '',
        // 已結束的不給鈴鐺；還沒開的改成「開放前提醒」
        bell: !ended, bellK: notYet ? 'gaStart' : 'gaEnd', bellTitle: notYet ? '這池開放前 24 小時提醒我' : '這池結束前 24 小時提醒我',
        bellAria: (notYet ? '開放前提醒：' : '結束前提醒：') + g.n,
        range: this.gRange(g), status: st[0], statusFg: st[1], statusW: st[0] && st[0].startsWith('進行中') ? '800' : '600',
        n: this.gn(g.n), jn: g.jn && g.jn !== g.n ? g.jn : '', t: tn.label, bg: tn.bg, fg: tn.fg, ch: g.ch || (s.mobile ? '' : '—'), chSd: this.chSdList(g.ch),
        ev: g.eid ? ('#' + g.eid + ' ' + (g.et || '') + (g.ech ? ' · ' + g.ech : '')) : g.note ? this.gNote(g.note) : s.mobile ? '' : '—'   // 手機上空欄位不再單獨一行「—」
      };
    });

    const sAll = this.filteredSongs(), sPer = 30;
    this._songNav = sAll.map(x => x.id);   // 歌曲詳情的上一首／下一首
    const sPages = Math.max(1, Math.ceil(sAll.length / sPer));
    const sp = Math.min(s.sp, sPages);
    const dColor = { easy: '#3fbf57', normal: '#4599e8', hard: '#f0a020', expert: '#f45c9a', master: '#8e3ce6', append: '#ee4499' };   // master 壓深一點：白字對比 4.3 → 5.3
    const dOrder = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
    const dAb = { easy: 'EA', normal: 'NO', hard: 'HA', expert: 'EX', master: 'MA', append: 'APD' };   // 不用 AP：跟 All Perfect 撞
    const OL = this.olvOn() ? this._olv : null, olT = (x, d) => { const p = OL && OL.prev(x.id, d); return p != null ? '（日服新制，原 ' + p + '）' : ''; };
    const songRows = sAll.slice((sp - 1) * sPer, sp * sPer).map(x => {
      const ab = this.songAbn(x);
      const on = !!(s.playAbn === ab && ab);
      const bi = (s.songBpm || {})[x.id];
      const bpmTxt = bi && bi[0] ? (bi[1] === bi[2] ? 'BPM ' + bi[0] : 'BPM ' + bi[1] + '–' + bi[2]) : '';
      const lenTxt = bi && bi[3] ? Math.floor(bi[3] / 60) + ':' + String(bi[3] % 60).padStart(2, '0') : '';
      // 上線日：日服模式一律顯示日服上線日；台服模式依「最新加入」排序時顯示台服上線日
      const pub = this.SRV === 'jp' ? (x.jp ? x.published : x.jpp) : (s.ssort === 'new' || x.published > Date.now() ? x.published : 0);   // 台服還沒上線的（台服獨佔新曲已進 master）一律標「台服預定」
      const tn = this.songName(x), cd = s.sdf !== 'all' ? s.sdf : 'master', cv = (/^mc/.test(s.ssort) || s.sc0 || s.sc1) && s.consts ? s.consts[x.id + ':' + cd] : null, cl = cv != null && ((s.constsMeta || {}).lab || {})[x.id + ':' + cd];   // 依定數排序或篩選時，列上直接看得到定數（照難易度表的寫法）
      return {
        id: x.id, title: tn, jpSub: tn !== x.title ? x.title : '', composer: x.composer || '—', abn: ab, en: this.sgEn ? this.sgEn(x) : null,   // 英文介面：官方英文名或羅馬拼音（js/pg-songs.js）
        meta: [cv != null ? '定數 ' + dAb[cd] + ' ' + (cl || this.cst1(cv)) : '', bpmTxt, lenTxt, pub ? (this.SRV === 'jp' ? '日服' : '台服') + (pub > Date.now() ? '預定 ' : '上線 ') + this.ymd(pub, 1) : ''].filter(Boolean).join(' · '),
        jpTag: !!x.jp, playIcon: on ? '❚❚' : '▶︎', playPath: on ? 'M6 5h4v14H6z M14 5h4v14h-4z' : 'M8 5v14l11-7z',
        jacket: x.jkt ? (/^(https?:|data:)/.test(x.jkt) ? x.jkt : this.ASSET + '/thumbnail/music_jacket/' + x.jkt + '.webp') : '', playing: on,   // 原聲帶的封面已經是完整網址   // 縮圖版(約10–27KB),清單一次30張才不會爆流量
        cardBd: on ? 'var(--accent)' : 'var(--border)', gBtnBg: on ? 'var(--cta)' : 'rgba(15,20,40,.58)',
        units: x.units.map(u => ({ n: this.UNITS[u] ? this.UNITS[u].n : u, c: this.UNITS[u] ? this.UNITS[u].c : 'var(--ot-bg)', t: this.UNITS[u] ? this.UNITS[u].t : 'var(--ot-fg)' })),
        // 難度徽章帶名稱（title／aria-label）與縮寫：EXPERT 與 APPEND 顏色接近，APPEND 另加白框才分得出來
        // 固定六格（沒有 APPEND 的歌留一格空位），桌機表格每列的難度才對得齊
        // 官方等級（含 +）開著：格子顯示日服新制的等級（29+），title 寫出公告前的等級
        diffs: dOrder.map(d => x.lv[d] ? { v: OL ? OL.get(x.id, d, x.lv[d]) : x.lv[d], pc: OL && /\+$/.test(OL.get(x.id, d, x.lv[d])) ? 'p' : '', c: dColor[d], fg: this.fgOn(dColor[d]), n: d.toUpperCase() + olT(x, d), ab: dAb[d], ring: d === 'append' ? 'inset 0 0 0 1.5px #fff' : 'none', vis: 'visible' } : { v: '', pc: '', c: 'transparent', fg: '', n: '', ab: dAb[d], ring: 'none', vis: 'hidden' }),
        diffsMain: ['expert', 'master', 'append'].filter(d => x.lv[d]).map(d => ({ v: OL ? OL.get(x.id, d, x.lv[d]) : x.lv[d], c: dColor[d], fg: this.fgOn(dColor[d]), n: d.toUpperCase() + olT(x, d), ab: dAb[d], ring: d === 'append' ? 'inset 0 0 0 1.5px #fff' : 'none' })),
        initial: String(x.title || '').trim().charAt(0)   // 封面載不到時墊在底下的曲名首字
      };
    });

    /* 排名 */
    const rankList = s.rankTab === 'live' ? myRanks : myBorders;
    /* 列建構器抽出來給主榜與 WL 個榜共用：WL 章節的 ranks 已走過 ranksOf()/normRank()，
       跟主榜同一種形狀（頭像 cardId、stats.h1/h3/h24、lastPlayed 都在），
       兩張表各自維護一定會走鐘，所以只留一套。 */
    /* 名次變化：js/racex.js 拿追蹤器 1 小時前的前百快照算好 uid → 當時名次（_rkMv），只有台服主榜有。
       「15 分鐘內有成績」也用資料時間比：來源暫停更新時不會整排變成沒在跑 */
    const rkMv = s.rankTab === 'live' && this.SRV !== 'jp' ? this._rkMv : null, rkNow = (s.liveStaleAt && new Date(s.liveStaleAt).getTime()) || Date.now();
    const mkRankRow = (r, idx, tab) => {
      const cid = (s.cardChara && r.cardId && s.cardChara[r.cardId]) || 0;   // 對照表還沒有的新卡 → 只畫底色圓，不放空的 <img>（會變破圖）
      const h1 = (r.stats && r.stats.h1) || null, avg = h1 && h1.count > 0 && h1.average != null ? '場均 ' + this.short(h1.average) : '';
      const old = rkMv && r.uid && tab === 'live' ? rkMv.m[String(r.uid)] : undefined, mv = !rkMv || tab !== 'live' || !r.uid ? '' : old == null ? '新進' : old === r.rank ? '' : (old > r.rank ? '↑' : '↓') + Math.abs(old - r.rank);
      return {
      mv, mvFg: old == null ? 'var(--accent-deep)' : old > r.rank ? 'var(--ok)' : 'var(--bad)', avg,
      i: idx,
      rank: tab === 'border' ? this.tier(r.rank) : '#' + r.rank,
      name: r.wait ? '—' : r.snapAt ? '結算前快照' : r.name, nmFg: r.name === this.RK_BLANK ? 'var(--text-3)' : 'var(--ink)', score: r.wait ? '等待官方公布' : s.mobile ? this.short(r.score) : this.n(r.score),   // 手機用 15554W 這種短格式，省下的寬度給名字
      extra: r.speed1h != null ? this.short(r.speed1h, '/h') : '—',
      hasAv: !!cid, avatar: cid ? this.charaSd(cid) : '',
      avatarBg: cid ? 'color-mix(in oklab,' + (this.CHARA_COLOR[cid] || '#888') + ' 22%,transparent)' : r.rank <= 3 ? 'color-mix(in oklab,' + ['#eab308', '#94a3b8', '#e28743'][r.rank - 1] + ' 45%,transparent)' : 'var(--card-2)',   // 拿不到代表卡：前三名用名次色塊
      avTitle: cid ? '代表卡角色：' + this.charName(cid) : '',
      active: !!(r.lastPlayed && (rkNow - new Date(r.lastPlayed).getTime()) < 15 * 60000),
      rounds: (r.stats && r.stats.h1 && r.stats.h1.count != null) ? r.stats.h1.count + ' 場' : '—',
      seen: r.lastPlayed ? this.ago(r.lastPlayed) : '—',
      spd: tab === 'border' && s.mobile && !r.wait && !r.snapAt ? this.bdSpeedT(r.rank) : '',
      // 手機版欄位放不下，改成名字下方的小字；分段榜線改寫這一段的資料時間（伺服器時區）
      subLine: tab === 'border' ? (r.wait ? '等待官方公布' : r.snapAt ? '結算前快照 {0}'.replace('{0}', this.srvT(r.snapAt)) : liveEnded && annMs && now >= annMs && !(s.borders && s.borders._settle) ? '官方終線 · {0} 公布'.replace('{0}', this.srvT(annMs))
        : (s.liveStaleAt || this._liveAt) ? '資料時間 {0}'.replace('{0}', this.srvT(s.liveStaleAt || this._liveAt)) + (s.liveStaleAt ? '（來源暫停更新）' : '') : '') : [h1 && h1.count > 0 ? h1.count + ' 場/時' : '', h1 && h1.count > 0 && h1.average != null ? '均 ' + this.short(h1.average) : '', r.lastPlayed ? this.ago(r.lastPlayed).replace('分鐘前', '分前') : ''].filter(Boolean).join(' · '),   // 手機寫短句，尾端的「幾分前」才不會被截；這 1 小時沒跑的只寫最後更新
      hasSub: s.mobile || tab === 'border',
      rankColor: r.rank === 1 ? this.txt('#eab308') : r.rank === 2 ? this.txt('#94a3b8') : r.rank === 3 ? this.txt('#e28743') : 'var(--ink)',
      rowBg: s.pid && this.sameUid(r.uid, s.pid) ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
      canDetail: tab !== 'border' && !!((r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) || r.uid),
      // 點不開詳情的列（分段榜線、沒有統計也沒有玩家 ID）不要長得像按鈕
      role: (tab !== 'border' && !!((r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) || r.uid)) ? 'button' : null,
      tabi: (tab !== 'border' && !!((r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) || r.uid)) ? '0' : null,
      cur: (tab !== 'border' && !!((r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) || r.uid)) ? 'pointer' : 'default'
      };
    };
    const rankRows = rankList.slice(0, 100).map((r, idx) => mkRankRow(r, idx, s.rankTab));
    /* WL 個榜：同一張表、同一種列。手機預設 20 列，「顯示完整前百」再展開。 */
    let wlBoardRows = [], wlBoardList = [];
    const wlAvail = this.isWL();
    if (s.rankTab === 'wl' && wlAvail) {
      const chs = this.wlChapters();
      const pick = chs.find(c => c.chapter === +s.wlCh) || chs.find(c => c.live) || chs[0];
      if (pick) {
        this._wlPick = pick;
        wlBoardList = pick.ranks;
        wlBoardRows = pick.ranks.slice(0, (s.mobile && !s.wlMoreR) ? 20 : 100).map((r, idx) => mkRankRow(r, idx, 'wl'));
      }
    }
    const boardRows = s.rankTab === 'wl' ? wlBoardRows : rankRows;
    this._rankList = s.rankTab === 'wl' ? wlBoardList : rankList;   // 快取供 onRankClick 依 index 取詳情（兩邊都從 0 起）
    /* 排名詳情 sheet：周回/時段得分/場均/時速（1h/3h/24h），同資源中心 */
    const dt = s.detail;
    const perRow = (label, x) => ({ label, count: x && x.count != null ? this.n(x.count) + ' 場' : '—', score: x && x.score != null ? (s.mobile ? this.short(x.score) : this.n(x.score)) : '—', avg: x && x.average != null ? this.n(x.average) : '—', speed: x && x.speed != null ? this.short(x.speed, '/h') : '—' });
    const detailData = dt ? {
      title: (dt.wl ? 'WL 第 ' + dt.wlChapter + ' 章 · ' + (dt.wlName || '') + '　' : '') + (dt.rank != null ? '#' + dt.rank + '　' : '') + (dt.name || '—'),
      score: this.n(dt.score), speed1h: dt.speed1h != null ? this.short(dt.speed1h, '/h') : '—',
      lastScore: dt.lastScore != null ? this.n(dt.lastScore) : '—',
      lastPlayed: dt.lastPlayed ? this.ago(dt.lastPlayed) : '—',
      uid: dt.uid || '', hasUid: !!dt.uid,
      ...(this.rkdView ? this.rkdView(dt) : { rkdOn: false, rkdLoading: true }),   // ID／隊伍理論 pt／效率／效益：js/rkdetail.js（點開詳情才載）
      rows: [perRow('近 1 小時', dt.stats && dt.stats.h1), perRow('近 3 小時', dt.stats && dt.stats.h3), perRow('近 24 小時', dt.stats && dt.stats.h24)],
      ...(() => {                       // 直接嵌在詳情裡的名次走勢圖，不另開視窗
        // WL 個榜沒有逐名次序列（公用快照只記各段榜線），硬套主榜的走勢圖會畫出錯的資料。
        const c = (!dt.wl && dt.rank <= 100) ? this.rankChart(dt.rank) : null;
        if (!c) return { hasChart: false, chartNo: true,
          chartPct: '', chartMsg: dt.wl ? '章節個榜沒有逐名次走勢；本章各段榜線的走勢請看 WL 個榜分頁上方的「章節走勢」。'
                                   : dt.rank <= 100 ? '這個名次還沒有累積到足夠的走勢資料（伺服器每 30 分鐘記一筆）。'
                                   : '走勢紀錄只涵蓋前 100 名。' };
        return { hasChart: true, chartNo: false, chartMsg: '',
          chartW: c.W, chartH: c.H, chartLine: c.line, chartArea: c.area, chartTicks: c.ticks,
          chartMeta: '第 ' + dt.rank + ' 名 · ' + c.n + ' 筆 · 橫跨 ' + c.spanLabel,
          chartFirst: c.first, chartLast: c.last, chartGain: c.gain,
          chartPct: c.pct, chartAxis: c.axisNote, chartGHi: c.gHi, chartGLo: c.gLo, chartGX1: c.gX1, chartGX2: c.gX2 };
      })(),
      ...(() => {
        /* 逐局紀錄:每個小點一場。點多時（整期上看 900 場）不做聚合，
           改成橫向捲動＋時段篩選，這樣每一場都還看得到、手機也滑得動。 */
        const RANGES = [['all', '全部'], ['24', '24 小時'], ['12', '12 小時'], ['6', '6 小時'], ['3', '3 小時'], ['1', '1 小時']];
        const mk = extra => Object.assign({
          gamesOn: false, gamesBusy: s.gamesLoad, gamesErrMsg: s.gamesErr,
          gamesMsg: '', gamesDots: [], gamesStats: [], gamesPickInfo: '', gamesHasPick: false,
          gamesRangeChips: RANGES.map(([v, n]) => Object.assign({ v, n }, chip(s.gamesRange === v, 'var(--cta)'),
            { fg: s.gamesRange === v ? '#fff' : 'var(--text)' })),
          gamesDayChips: [], gamesHasDays: false,
          gamesNote: '',
        }, extra);
        // 逐局紀錄只採樣主榜前 50 名；gamesUid 快取會留著上一次主榜同一人的資料，WL 面板一定要在這裡擋掉
        if (dt.wl) return mk({ gamesMsg: '逐局紀錄目前只採樣主榜，章節個榜暫無。' });
        if (s.gamesLoad) return mk({ gamesMsg: '載入逐局紀錄…' });
        if (s.gamesErr) return mk({ gamesMsg: s.gamesErr });
        const all = s.gamesRows;
        if (!all) return mk({ gamesMsg: '' });
        if (!all.length) {
          return mk({ gamesMsg: dt.rank <= 100
            ? '這位玩家還沒有累積到逐局紀錄（開始追蹤後才有，不會回溯）。'
            : '逐局紀錄只涵蓋前 100 名——遊戲的公開資料對第 101 名之後不提供本期活動分數。' });
        }
        const ev = s.gamesEv || {};
        const startMs = ev.startAt || 0;
        const nowRel = startMs ? Math.floor((Date.now() - startMs) / 1000) : (all[all.length - 1].t);
        // 日期分組：跨天時只看 HH:MM 會分不出是哪一天，所以另外給一排日期可選
        const dayKey = t => {
          if (!startMs) return '';
          // 用伺服器時區分日（跟 srvT 同一個偏移）：以前用裝置時區，人在其他時區時日期籤跟每個點標的伺服器時間對不上
          const d = new Date(startMs + t * 1000 + (this.SRV === 'jp' ? 9 : 8) * 36e5);
          return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
        };
        const dayCount = {};
        if (startMs) all.forEach(g => { const k = dayKey(g.t); dayCount[k] = (dayCount[k] || 0) + 1; });
        const dayList = Object.keys(dayCount).sort();
        const isDay = String(s.gamesRange).startsWith('day:');
        const pickedDay = isDay ? String(s.gamesRange).slice(4) : '';
        const cut = (s.gamesRange === 'all' || isDay) ? -1 : nowRel - (+s.gamesRange) * 3600;
        const rows = isDay ? all.filter(g => dayKey(g.t) === pickedDay)
                   : (cut < 0 ? all : all.filter(g => g.t >= cut));
        const dayChips = dayList.map(k => {
          const [, m, d] = k.split('-');
          const on = pickedDay === k;
          return Object.assign({ v: 'day:' + k, n: +m + '/' + (+d) + '（' + dayCount[k] + '）' },
            chip(on, 'var(--cta)'), { fg: on ? '#fff' : 'var(--text)' });
        });
        if (!rows.length) return mk({ gamesOn: true, gamesDayChips: dayChips, gamesHasDays: dayChips.length > 1, gamesMsg: '這個範圍內沒有紀錄。' });
        const deltas = rows.map(g => g.delta);
        const sum = deltas.reduce((a, b) => a + b, 0);
        const max = Math.max(...deltas), min = Math.min(...deltas);
        const hhmm = t => startMs ? this.srvT(startMs + t * 1000, 1) : '—';   // 伺服器時區
        const md = t => startMs ? this.srvT(startMs + t * 1000).slice(0, 5).replace(/^0/, '').replace('/0', '/') : '';
        // 與上一場的間隔：看得出是連打還是中間休息了
        const gapTxt = i => {
          if (i <= 0) return '';
          const s2 = rows[i].t - rows[i - 1].t;
          if (s2 < 60) return '間隔 ' + s2 + ' 秒';
          if (s2 < 3600) return '間隔 ' + Math.floor(s2 / 60) + ' 分';
          return '間隔 ' + Math.floor(s2 / 3600) + ' 時 ' + Math.round((s2 % 3600) / 60) + ' 分';
        };
        const pick = s.gamesPick >= 0 && s.gamesPick < rows.length ? rows[s.gamesPick] : null;
        this._gamesShown = rows.length;   // 給左右箭頭知道可走的範圍(篩選後會變)
        return mk({
          gamesOn: true,
          gamesDayChips: dayChips, gamesHasDays: dayChips.length > 1,
          gamesDots: rows.map((g, i) => {
            // 深淺反映該局得分在這段區間裡的相對高低，一眼看得出哪幾場特別高
            const q = max > min ? (g.delta - min) / (max - min) : 1;
            const on = s.gamesPick === i;
            return {
              i, on,
              bg: on ? 'var(--accent-deep)' : `color-mix(in oklab, var(--accent) ${Math.round(24 + q * 66)}%, transparent)`,
              size: on ? '14px' : '9px',
              // 選中的點加一圈外光暈，在一整排小點裡才找得到自己在哪
              ring: on ? '0 0 0 3px color-mix(in oklab,var(--accent) 30%,transparent)' : 'none',
              title: md(g.t) + ' ' + hhmm(g.t) + '　+' + this.n(g.delta) + ' P',
            };
          }),
          gamesStats: (() => {
            // 查房：上次上分距今、間隔中位數、最長停車、近 1 小時場數（後三者看目前選的範圍）
            const fmtD = sec => sec < 60 ? sec + ' 秒' : sec < 3600 ? Math.floor(sec / 60) + ' 分' : (Math.floor(sec / 3600) + ' 時 ' + Math.round((sec % 3600) / 60) + ' 分');
            const gaps = rows.slice(1).map((g, i) => g.t - rows[i].t).sort((x, y) => x - y);
            const med = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0, longest = gaps.length ? gaps[gaps.length - 1] : 0;
            const lastAgo = Math.max(0, nowRel - all[all.length - 1].t), n1h = all.filter(g => g.t >= nowRel - 3600).length;
            return [
              { l: '場數', v: this.n(rows.length) },
              { l: '合計', v: this.short(sum) },
              { l: '場均', v: this.n(Math.round(sum / rows.length)) },
              { l: '最高', v: this.n(max) },
              { l: '上次上分', v: fmtD(lastAgo) + '前' },
              { l: '間隔中位', v: gaps.length ? fmtD(med) : '—' },
              { l: '最長停車', v: gaps.length ? fmtD(longest) : '—' },
              { l: '近 1 小時', v: n1h + ' 場' },
            ];
          })(),
          gamesHasPick: !!pick,
          gamesPickInfo: pick ? (md(pick.t) + ' ' + hhmm(pick.t) + '　+' + this.n(pick.delta) + ' P') : '',
          gamesPickSub: pick ? ('當下第 ' + pick.rank + ' 名' + (gapTxt(s.gamesPick) ? '　·　' + gapTxt(s.gamesPick) : '')) : '',
          gamesPickNo: pick ? (s.gamesPick + 1) + ' / ' + rows.length : '',
          // 這個範圍涵蓋的實際時間,讓人知道現在看的是哪一段
          gamesSpan: rows.length ? (md(rows[0].t) + ' ' + hhmm(rows[0].t) + '～' + md(rows[rows.length - 1].t) + ' ' + hhmm(rows[rows.length - 1].t)) : '',
          gamesNote: '每 15 秒取樣一次，一場協力最短約 150 秒，所以每個點就是一場。'
            + (s.gamesGaps && s.gamesGaps.length ? '　本期有 ' + s.gamesGaps.length + ' 段紀錄中斷，該區間的點可能是多場合併。' : ''),
        });
      })()
    } : null;

    const unitChips = [{ v: 'all', n: '全部', dot: 'var(--accent)' }].concat(Object.keys(this.UNITS).map(k => ({ v: k, n: this.UNITS[k].n, dot: this.UNITS[k].c })))
      .map(u => {
        const on = s.gu === u.v, c = u.v === 'all' ? null : this.UNITS[u.v].c;
        const st = chip(on, c);
        return Object.assign({}, u, st, { on, fg: on ? (u.v !== 'all' && this.UNITS[u.v] ? this.UNITS[u.v].t : '#fff') : 'var(--text)' });
      });
    const songUnitChips = [{ v: 'all', n: '全部', dot: 'var(--accent)' }].concat(Object.keys(this.UNITS).map(k => ({ v: k, n: this.UNITS[k].n, dot: this.UNITS[k].c })))
      .map(u => {
        const on = s.su === u.v, c = u.v === 'all' ? null : this.UNITS[u.v].c;
        const st = chip(on, c);
        return Object.assign({}, u, st, { on, full: u.v !== 'all' && this.UNITS[u.v] ? (this.UNITS[u.v].full || this.UNITS[u.v].n) : '', fg: on ? (u.v !== 'all' && this.UNITS[u.v] ? this.UNITS[u.v].t : '#fff') : 'var(--text)' });   // on 給 aria-pressed
      });
    // 「僅」跟「限定」意思重疊，改成「僅日服」
    const songSvChips = [{ v: 'all', n: '台＋日服' }, { v: 'tw', n: '僅台服' }, { v: 'jp', n: '僅日服' }]
      .map(u => { const on = s.sv === u.v; return Object.assign({}, u, chip(on, null), { on: String(on), fg: on ? '#fff' : 'var(--text)' }); });

    const cmdResults = this.buildCmd().map(r => (r.tagFg = this.fgOn(r.tagBg), r));
    const colAll = this.colFiltered();   // 收藏圖鑑的篩選結果：下面五個欄位共用這一份（以前每次重畫各篩一遍）
    this._cmd = cmdResults;

    const daySel = s.daySel;
    let dayLongN = 0;
    const dayEvents = daySel ? (() => {
      const p = daySel.split('-');
      // 卡池點開 PU 詳情、活動點開活動資料；其他項目沒有詳情，不給按鈕語意
      // 長期項目（必中池、Welcome LIVE）每天都一樣：收成一行，點了才列在最後
      const all = this.eventsOn(new Date(+p[0], +p[1] - 1, +p[2])), long = all.filter(e => this._calLong(e)); dayLongN = long.length;
      return all.filter(e => !this._calLong(e)).concat(s.dayLong ? long : []).map(e => { const go = e.isGacha || !!e.eid; return Object.assign({}, e, { role: go ? 'button' : 'group', tab: go ? '0' : '-1', cur: go ? 'pointer' : 'default', gid: e.gid || '', eid: e.eid || '', isEvGo: !!e.eid }); });
    })() : [];

    return this._nameIcons({
      isDesktop, isMobile: s.mobile, hiHref: this.hiHref(), rankWideCols: isDesktop && !(s.page === 'rank' && s.rankTab === 'border') && this.SRV !== 'jp',   // 日服追蹤器沒有近 1 小時場數與最後上分時間，整欄都會是「—」：不畫
      isHome: s.page === 'home' && this.SRV !== 'jp', ...this.jnVals(s), ...this.srvVals(s), ...(s.hpReady && this.hpVals ? this.hpVals(s) : this.hpBase(s)), isEvent: s.page === 'event', isFavs: s.page === 'favs', isCalendar: s.page === 'calendar', isGacha: s.page === 'gacha',
      isHub: !!this.HUBS[s.page], hubStatus, hubSub, hubStatusGo, hubStatusAct, hubStatusLink: !!hubStatusGo, hubStatusText: !hubStatusGo,
      // 本空間的家族與「延伸」特別專案分兩組列，延伸另起一個小標；精簡模式的手機改一欄清單
      hubCards: hubCards.filter(c => !c.ext), hubExt: hubCards.filter(c => c.ext), hubHasExt: hubCards.some(c => c.ext),
      hubCols: s.mobile ? (this.compactOn(s) ? '1fr' : '1fr 1fr') : 'repeat(auto-fill,minmax(min(100%,320px),1fr))',
      isSongs: s.page === 'songs', isRank: s.page === 'rank',
      gsxEv: s.gsxEv, gsxEvPh: '期數（預設 ' + (((s.live || {}).id) || '當期') + '）', gsxQ: s.gsxQ, gsxErr: s.gsxErr,
      gsxSearching: s.gsxBusy === 'search', gsxLoadingGames: s.gsxBusy === 'games',
      gsxUserList: (s.gsxUsers || []).map(u => ({ uid: u.uid, name: u.name || '（無名字）', on: !!(s.gsxPick && s.gsxPick.uid === u.uid) })),
      gsxHasUsers: !!(s.gsxUsers && s.gsxUsers.length),
      gsxHasRows: !!(s.gsxRows && s.gsxPick),
      gsxPickTitle: s.gsxPick ? s.gsxPick.name + '（' + s.gsxPick.uid + '）' : '',
      gsxSummary: (() => {
        const r = s.gsxRows || []; if (!r.length) return s.gsxRows ? '這期沒有追蹤到他的場次' : '';
        const sum = r.reduce((a, g) => a + g.delta, 0);
        return s.gsxEvName + '：追蹤到 ' + r.length + ' 場、合計 ' + this.n(sum) + ' P；' + this.gsxTime(r[0].t) + '～' + this.gsxTime(r[r.length - 1].t);
      })(),
      gsxLast: (() => {
        const r = s.gsxRows || []; let sum = 0;
        const acc = r.map((g, i) => { sum += g.delta; const tm = this.gsxTime(g.t); return { i: i + 1, time: /^\d{4}-/.test(tm) ? tm.slice(5) : tm, delta: this.n(g.delta), sum: this.n(sum), rank: g.rank }; });
        return acc.slice(-30).reverse();
      })(),
      gsxMore: (s.gsxRows || []).length > 30, isCalc: s.page === 'calc',
      isDeckPro: s.page === 'deckpro',
      deckProSrc: './index.html?embed=calc' + (s.rs ? '&rs=' + encodeURIComponent(s.rs) + '#run-studio' : ''),   // 分享連結：跑榜工作室直接套用
      isShop: s.page === 'shop',
      shopSrc: './index.html?embed=shop' + (this.SRV === 'jp' ? '&srv=jp' : ''),   // 日服：內嵌的儲值分析改讀 data/billing-jp.js
      isB30: s.page === 'b30', ...(this.pgRatecalcVals ? this.pgRatecalcVals(s) : {}),   // 單曲評分計算：js/pg-ratecalc.js（進頁才載）
      bkMsg: s.bkMsg, bkHasMsg: !!s.bkMsg,
      // 「0 / 34 項有資料」讀起來像錯誤，改成直接說存了幾類
      // 只有設定頁顯示：以前每一頁每次重畫都把全部備份鍵（含整包持有卡、B30）從 localStorage 讀一遍
      bkCount: s.page !== 'settings' ? '' : (() => { const c = Object.keys(this.bkCollect()).length; return c ? '這台裝置已存 ' + c + ' 類資料' : '這台裝置目前沒有存任何資料'; })(),
      isTut: s.page === 'tut', isRes: s.page === 'res',
      /* 豆森娃月列表（資料整理：瑞憶春希）。當月那列標色，一眼看到現在輪到誰。 */
      ...(() => {
        const now = new Date(Date.now() + 8 * 36e5);   // 表是台服月份：用 UTC+8 判斷「這個月」，以前用裝置時區，月初月底在其他時區會標錯列
        const cur = now.getUTCFullYear() + '/' + String(now.getUTCMonth() + 1).padStart(2, '0');
        const allD = (s.dolls || []).filter(d => d.tw), old = allD.filter(d => d.tw < cur).length, rows = s.dollOld ? allD : allD.filter(d => d.tw >= cur);   // 預設從本月開始，過去的月份按了才列
        const TYPE = { 'CFES': ['var(--tag-violet-bg)', 'var(--tag-violet-fg)'],
                       '普限': ['var(--card-2)', 'var(--text-2)'],
                       '初始衣裝': ['var(--tag-cyan-bg)', 'var(--tag-cyan-fg)'] };
        return {
          dollShow: !s.mobile || s.dollOpen,
          dollToggle: !s.mobile ? '' : s.dollOpen ? '收合 ▴' : '展開 ▾',
          dollSub: allD.length + ' 個月份', dollOldBtn: old && !s.dollOld ? '看之前的月份（{0}）'.replace('{0}', old) : '',
          dollCols: '78px 78px 84px minmax(0,1fr)',
          dollRows: rows.map(d => {
            const on = d.tw === cur;
            const t = TYPE[d.type] || ['var(--card-2)', 'var(--text-2)'];
            return { tw: d.tw, jp: d.jp, type: d.type, chars: String(d.chars || '未公布').replace(/\s*[,，]\s*/g, '、'),
                     bg: on ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
                     twFg: on ? 'var(--accent-deep)' : 'var(--ink)',
                     tBg: t[0], tFg: t[1] };
          }),
        };
      })(),
      ...(this.pgBorderdbVals ? this.pgBorderdbVals(s, { chip }) : {}),   // 榜線資料庫（page=borderdb）：js/pg-borderdb.js（進頁才載）
      /* 榜線資料庫：歷期榜線 × 各段位，可依型態／團體／日數／屬性交叉篩選 */
      isBorderDB: s.page === 'borderdb',
      /* 菜根機器人介紹頁 */
      isBot: s.page === 'bot',
      ...(this.pgBotVals ? this.pgBotVals(s) : {}),   // 菜根機器人介紹頁（page=bot）：js/pg-bot.js（進頁才載）
      botNewNote: this.BOT_SHEET_DATE.replace(/^(\d{4})\.(\d{2})\.\d{2}$/, (m, y, mo) => y + ' 年 ' + Number(mo) + ' 月'),   // 「標 NEW 的是 2026 年 10 月新加的」，只改 BOT_SHEET_DATE 就一起走
      /* 製作與致謝 */
      isCredits: s.page === 'credits',
      isStatus: s.page === 'status',
      isAndroid: s.page === 'android',
      isMacPg: s.page === 'mac',
      isWinPg: s.page === 'windows', winNot: s.page === 'windows' && !/Windows/.test(navigator.userAgent), winIsWin: s.page === 'windows' && /Windows/.test(navigator.userAgent),   // Windows App 下載頁（版本資訊在 templates/windows.html）
      isKaraoke: s.page === 'karaoke',
      isChartSim: s.page === 'chartsim', ...(this.pgChartsimVals ? this.pgChartsimVals(s) : {}),   // 全模擬譜面預覽：js/pg-chartsim.js 掛上 js/chartsim.js
      krRef: this._krRefFn || (this._krRefFn = el => this._krMount(el)),
      macPromo: s.page === 'home' && this._macPromo(),
      onMacGo: () => this.go('mac'),
      onMacClose: () => { try { localStorage.setItem('sekai-mac-off', '1'); } catch (e) {} this.setState({ discV: (this.state.discV || 0) + 1 }); },
      apkPromo: s.page === 'home' && this._apkPromo(),
      onApkGo: () => this.go('android'),
      onApkClose: () => { try { localStorage.setItem('sekai-apk-off', '1'); } catch (e) {} this.setState({ discV: (this.state.discV || 0) + 1 }); },
      isCos3d: s.page === 'cos3d',
      ...(s.page === 'cos3d' && this.c3Vals ? this.c3Vals(s) : { c3Ready: false, c3Loading: true }),
      ...(s.page === 'android' ? this.androidVals() : {}),
      ...(s.page === 'mac' ? this.macVals() : {}),
      ...(s.page === 'status' ? this.statusVals(s) : {}),
      isRecap: s.page === 'recap', isAccuracy: s.page === 'accuracy',
      ...(s.page === 'recap' ? (this.recapVals ? this.recapVals(s) : { recapLoad: true, recapChips: [] }) : {}),   // 模組（js/recap.js）還沒載好：先顯示載入中
      ...(s.page === 'accuracy' ? (this.accVals ? this.accVals(s) : { accLoad: s.rcMod !== false, accFailed: s.rcMod === false, onAccRetry: () => { this.setState({ rcMod: 0, accData: null }); this.loadAccuracy(); } }) : {}),
      creditEditors: this.CREDIT_EDITORS,
      creditAdvisors: this.CREDIT_ADVISORS,
      creditWorks: this.CREDIT_WORKS.map(w => ({
        who: w.who,
        sub: w.items.length + ' 份資料',
        items: w.items.map(it => Object.assign({}, it,
          // 沒有原始連結的(例如整理後直接內建在站上的),就不要做成假的可點連結
          { target: it.u ? '_blank' : '', arrow: it.u ? ' ↗︎' : '', u: it.u || 'javascript:void 0' })),
      })),
      // 手機先列 10 筆更新紀錄,更早的收進展開鈕(目前 40+ 筆全列會撐爆頁面)
      isWhatsNew: s.page === 'whatsnew', isUpdates: s.page === 'updates', ...(this.wnVals ? this.wnVals(s) : { wnLoading: true }),   // 功能介紹／更新紀錄：js/whatsnew.js（進頁才載）
      isCollect: s.page === 'collect', isGachaSim: s.page === 'gachasim',
      isTeamPower: s.page === 'teampower', ...(this.pgTeampowerVals ? this.pgTeampowerVals(s) : {}),
      isTwpend: s.page === 'twpend', ...(this.pgTwpendVals ? this.pgTwpendVals(s) : {}),   // 台服尚未實裝（page=twpend）：js/pg-twpend.js（進頁才載）
      isSharezone: s.page === 'sharezone', ...(this.pgSharezoneVals ? this.pgSharezoneVals(s) : {}),   // 分享專區（page=sharezone）：js/pg-sharezone.js（進頁才載）
      isWallpaper: s.page === 'wallpaper', ...(this.pgWallpaperVals ? this.pgWallpaperVals(s) : {}),   // 桌布專區（page=wallpaper）：js/pg-wallpaper.js（進頁才載），畫法在 js/wallart.js   // 組隊綜合力與倍率（page=teampower）：js/pg-teampower.js（進頁才載）
      isAccount: s.page === 'account',
      ...(() => {
        if (s.page !== 'account') return {};
        const c = s.hkCfg, t = s.hkTok, L = s.hkLast;
        const when = L ? (() => { const d = new Date(L.at); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); })() : '';
        return {
          hkReady: !!c, hkNoClient: !!c && !c.clientId && !c.fail, hkCfgFail: !!(c && c.fail), hkCanLink: !!(c && c.clientId && !t), hkLinked: !!t,
          hkBusy: !!s.hkBusy, hkMsg: s.hkMsg || '', hkHasMsg: !!s.hkMsg,
          ...(() => {
            const g = s.hkGrant;
            if (!t || !g || g.off) return { hkGrantShow: false, hkGrantOn: false, hkGrantOff: false, hkGrantBusy: false, hkGrantSince: '', hkGrantHasNote: false, hkGrantNote: '' };
            const d = g.since ? new Date(g.since * 1000) : null;
            const note = g.nouid ? '還沒填玩家 ID：先到 設定 → 玩家 ID 綁定，才知道要授權哪個帳號。' : (g.err ? '目前查不到授權狀態：' + g.err : '');
            return { hkGrantShow: true, hkGrantOn: !!g.granted, hkGrantOff: !g.granted && !g.nouid, hkGrantBusy: !!s.hkGrantBusy,
              hkGrantSince: d ? '已允許（自 ' + d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + '）' : '已允許',
              hkGrantHasNote: !!note, hkGrantNote: note };
          })(),
          hkUidLabel: s.pid ? '會匯入玩家 ID ' + s.pid + (t && /bindings:read/.test(t.scope || '') ? '（或你在 Haruki 綁定的台服帳號）' : '') : (t && /bindings:read/.test(t.scope || '') ? '會匯入你在 Haruki 綁定的台服帳號' : '還沒填玩家 ID：先在上方填，或到 設定 → 玩家 ID 綁定，才知道要匯入哪個帳號'),
          hkNoPid: !s.pid && !(t && /bindings:read/.test(t.scope || '')),   // 不知道要匯入哪個帳號時「連結 Haruki 帳號」先停用
          hkHasLast: !!L,
          hkLastText: L ? (when + ' 匯入' + (L.name ? '「' + L.name + '」' : '') + (L.rank ? '（等級 ' + L.rank + '）' : '')) : '',
          hkLastRows: L ? [
            { k: '收集率', v: this.n(L.cards) + ' 張持有卡' }, { k: '專精／技能', v: this.n(L.lv) + ' 張' },
            { k: 'B30', v: 'AP ' + this.n(L.ap) + '、FC ' + this.n(L.fc) + (L.up ? '（新增或升級 ' + this.n(L.up) + ' 首）' : '') },
            { k: '豆森', v: L.mys ? ('看過的對話 ' + this.n(L.talks) + ' 則、有藍圖的家具 ' + this.n(L.fix) + ' 件') : ('看過的對話 ' + this.n(L.talks) + ' 則（沒有豆森資料，只匯入對話）') }
          ] : [],
          hkBtnLabel: s.hkBusy ? '處理中…' : '立即匯入', hkPubLabel: s.hkBusy ? '處理中…' : '從 Haruki 匯入', hkUidVal: s.hkUid || s.pid || '',
          hkHasUndo: (() => { try { return localStorage.getItem(this.CARD_KEY + '-prev') != null; } catch (e) { return false; } })(),
        };
      })(), isAdminPage: s.page === 'admin', isBotadm: s.page === 'botadm', isAssistant: s.page === 'assistant', isNotices: s.page === 'notices', isQa: s.page === 'qa',
      isCardlib: s.page === 'cardlib', isDolls: s.page === 'dolls', isBdayParty: s.page === 'bdayparty', isBonusCards: s.page === 'bonuscards',
      ...(s.page === 'dolls' ? this.dollsView() : {}), ...(s.page === 'bdayparty' ? (this.bpView ? this.bpView(s) : { bpLoading: !s.dbErr, bpErrOn: !!s.dbErr, bpErr: s.dbErr || '' }) : {}), ...(s.page === 'distrib' ? this.dvView() : {}),
      ...(s.page === 'lookup' ? this.luView() : {}), ...(s.page === 'cardlib' ? (this.clView ? this.clView() : { clLoading: true }) : {}), ...(this.pgGachasimVals ? this.pgGachasimVals(s) : {}),
      isArt: s.page === 'art',
      isStory: s.page === 'story', isCards: s.page === 'cards', isChars: s.page === 'chars', isFixtures: s.page === 'fixtures', isCostumes: s.page === 'costumes', isExchanges: s.page === 'exchanges', isMstalk: s.page === 'mstalk', isMaterials: s.page === 'materials', isComics: s.page === 'comics', isOst: s.page === 'ost', isLives: s.page === 'lives', isNews: s.page === 'news',
      isDbPage: this.DB_PAGES.includes(s.page),
      kbHelpOpen: !!s.kbHelp,
      toastShow: !!s.toast, toastText: s.toast || '', toastUndo: !!s.toastUndo,
      onToastUndo: () => { const f = this._undoFn; this._undoFn = null; clearTimeout(this._toastT); this.setState({ toast: '', toastUndo: false, plToast: '' }); if (f) f(); }, errBar: !!s.errBar,
      ...(this.pgDbVals ? this.pgDbVals(s) : {}),   // 圖鑑類分頁（DB_PAGES）：js/pg-db.js（進頁才載）
      ...this.dbNbVals(s),
      ...this.lgVals(s),
      ...this.evVals(s),
      ...this.favVals(s),
      ...this.digestVals(s), ...this.homeNewVals(s),
      isQuiz: s.page === 'guesswho' || s.page === 'guessjacket' || s.page === 'guessmusic', isStickers: s.page === 'stickers',
      ...(this.pgQuizVals ? this.pgQuizVals(s) : {}),   // 小遊戲：猜角色／猜封面／聽歌猜曲（page=guesswho／guessjacket／guessmusic）：js/pg-quiz.js（進頁才載）
      ...this.stkVals(s),
      isEvinfo: s.page === 'evinfo', ...this.eiVals(s), ...(this.pgEvxVals ? this.pgEvxVals(s) : {}), ...(s.page === 'bonuscards' ? (this.bcVals ? this.bcVals(s) : { bcLoading: !s.evInfoErr, bcErr: s.evInfoErr || '' }) : {}),
      isSched: s.page === 'sched', ...this.sdVals(s),
      /* 製作工具（追加圖、譜面預覽）：程式在 js/maker.js，載好前模板只顯示載入中 */
      isSongcard: s.page === 'songcard', isChart: s.page === 'chart', mkReady: !!s.mkReady, mkWait: (s.page === 'songcard' || s.page === 'chart') && !s.mkReady && !s.mkErr, mkErrHas: !!s.mkErr, mkErr: s.mkErr || '', onMkRetry: () => this.mkLoad(),
      ...(s.mkReady && this.mkVals ? this.mkVals(s) : {}),
      isWl3: s.page === 'wl3', wzWait: s.page === 'wl3' && !s.wzReady && !s.wzErr, wzErrHas: !!s.wzErr, wzErr: s.wzErr || '', onWzRetry: () => { this._wzReady = null; this.wzLoad(); },
      ...(s.page === 'wl3' && s.wzReady && this.wzVals ? Object.assign({}, this.wzVals(s), this._wzH) : { wzOn: false }),
      isWl3pow: s.page === 'wl3pow', wpWait: s.page === 'wl3pow' && !s.wpReady && !s.wpErr, wpErrHas: !!s.wpErr, wpErr: s.wpErr || '', onWpRetry: () => { this._wpReady = null; this.wpLoad(); },
      ...(s.page === 'wl3pow' && s.wpReady && this.wpVals ? Object.assign({}, this.wpVals(s), this._wpH) : { wpOn: false }),
      isWlsup: s.page === 'wlsup',
      isHaruki: s.page === 'haruki', hzLoadingPage: s.page === 'haruki' && !s.hzReady && !s.hzLoadErr, hzLoadFail: s.page === 'haruki' && !s.hzReady && !!s.hzLoadErr, ...(s.hzReady && this.hzVals ? this.hzVals(s) : { hzReady: false }),
      ...(this.pgWlsupVals ? this.pgWlsupVals(s, { chip }) : {}),   // WL 後排加成計算（page=wlsup）：js/pg-wlsup.js（進頁才載）
      isLookup: s.page === 'lookup', isDistrib: s.page === 'distrib',
      isMystudio: s.page === 'mystudio', isProfile: s.page === 'profile', isPlan: s.page === 'plan', isNamecard: s.page === 'namecard', namecardSrc: './namecard.html?embed=1',
      mystudioSrc: './mystudio.html?embed=1', planSrc: './plan.html?embed=1' + (s.pid && this.SRV !== 'jp' ? '&id=' + encodeURIComponent(s.pid) : ''),
      ...(this.pgProfileVals ? this.pgProfileVals(s) : {}),   // 帳號分析（page=profile）：js/pg-profile.js（進頁才載）；pfTab＝card 時直接開「個人檔案」分頁（排名詳情、玩家查詢）
      ...(s.page === 'skillmult' ? this.smView() : { isSkillMult: false }),
      ...(() => {
        /* 卡面下載。直連官方素材庫,本站不轉存 —— 所以這裡做的只有「把 1,249 張卡
           對到它們在資料庫裡的路徑」,加上篩選與分頁。
           路徑是實測過的:/character/member/{素材名}/card_normal.png 約 3～4 MB,
           特訓後只有 ★3/★4 才有(生日卡實測 404),去背立繪在 member_cutout 底下約 150 KB。 */
        /* 兩服共用同一套版面,只換資料來源。素材庫本來就是日服的
           (ASSET = sekai-jp-assets),所以台服卡的圖也在那裡 —— 差別只在
           「哪些卡存在」與「卡名是中文還是日文」。 */
        /* 這一段的值只有 templates/art.html 在讀（_artAll／_artPages 也只給這頁的按鈕用）：
           卡片索引是全站共用的，以前在每一頁每次重畫都把一千多張卡篩選、排序一遍 */
        if (s.page !== 'art') return {};
        const jp = this.SRV === 'jp';   // 跟著頁首的伺服器
        /* 日服 master 會列出「已公布但素材還沒上架」的卡,建置時逐張確認過,
           第 10 欄為 0 就是查不到圖的 —— 放進格點只會給使用者破圖與死連結。 */
        const allJp = s.jpCards || [];
        const cards = jp ? allJp.filter(c => c[9] !== 0) : (s.rateCards || []);
        const jpPending = jp ? (allJp.length - cards.length) : 0;
        const chars = jp ? (s.jpChars || []) : (s.rateChars || []);
        const nOf = {}, uOf = {};
        chars.forEach(c => { nOf[c[0]] = c[1]; uOf[c[0]] = this.UNIT_OF[c[2]] || 'vs'; });
        const q = String(s.artQ || '').trim().toLowerCase();
        const un = s.artUnit || 'all', rr = s.artRar || 'all', sp = s.artSup || 'all';
        const ch = s.artChar || 'all';
        const futOn = !jp && !!+s.artFut;   // 預設只看已上線（跟卡片圖鑑 cdFut 一樣），切「含未上線」才列預定卡
        const rows = cards.filter(c => {
          if (!jp && !futOn && this.cardFut(c[0])) return false;
          if (un !== 'all' && uOf[c[1]] !== un) return false;
          if (ch !== 'all' && String(c[1]) !== ch) return false;
          if (rr !== 'all' && String(c[2]) !== rr) return false;
          if (sp !== 'all' && String(c[4]) !== sp) return false;
          if (q) {
            /* 比對範圍要涵蓋「卡片上看得到的所有字」。原本只比卡名、角色與素材名,
               於是打「生日」「常駐」「期間限定」會回 0 張 —— 而那些字就印在每張卡上,
               使用者當然會拿它們來搜。搜尋框對不上眼前的文字,用起來就是壞的。 */
            const hay = ((c[7] || '') + ' ' + (nOf[c[1]] || '') + ' ' + (c[8] || '')
              + ' ' + ((this.RARITY.find(r => r[0] === c[2]) || [0, ''])[1])
              + ' ' + (this.SUPPLYN[c[4]] || '')).toLowerCase();
            if (hay.indexOf(q) < 0) return false;
          }
          return true;
        });
        /* 排序：預設新→舊（跟卡片圖鑑、卡片技能庫一樣）。台服用 cards-extra 的釋出日；日服或釋出日還沒載到時用卡片編號（兩服的編號大致照推出順序） */
        const relX = (!jp && s.cardX && s.cardX.extra) || null, relOf = c => (relX && relX[c[0]] ? relX[c[0]][1] : 0) || 0;
        rows.sort(s.artSort === 'old' ? (a, b) => (relOf(a) - relOf(b)) || (a[0] - b[0]) : (a, b) => (relOf(b) - relOf(a)) || (b[0] - a[0]));
        this._artAll = { rows, nOf, byCh: ch !== 'all' ? cards.filter(c => String(c[1]) === ch && (jp || futOn || !this.cardFut(c[0]))) : null };   // 「全選目前篩選／這個角色」（onArtAct）
        const nFut = jp ? 0 : cards.filter(c => this.cardFut(c[0])).length;
        const per = 48;
        const pages = Math.max(1, Math.ceil(rows.length / per));
        const pg = Math.min(Math.max(1, +s.artPage || 1), pages);
        this._artPages = pages;   // 給上一頁／下一頁夾範圍用
        const A = this.ASSET;
        return {
          artQ: s.artQ || '',
          artTotal: rows.length, artCount: '共 ' + this.n(rows.length) + ' 張' + (pg < pages ? ' · 顯示 1–' + this.n(pg * per) : ''), artMore: pg < pages, artMoreLabel: '再顯示 ' + this.n(Math.min(per, rows.length - pg * per)) + ' 張（目前 ' + this.n(Math.min(rows.length, pg * per)) + ' / ' + this.n(rows.length) + '）',
          artFutShow: !jp, artFutChips: jp ? [] : [['0', '只看已上線'], ['1', '含未上線（' + this.n(nFut) + '）']].map(([v, n]) => Object.assign({ v, n, k: 'artFut' }, chip(String(+s.artFut || 0) === v, 'var(--cta)'), { on: String(+s.artFut || 0) === v, fg: String(+s.artFut || 0) === v ? '#fff' : 'var(--text)' })),
          artSortChips: [['new', '新→舊'], ['old', '舊→新']].map(([v, n]) => Object.assign({ v, n }, chip((s.artSort || 'new') === v, 'var(--cta)'), { on: (s.artSort || 'new') === v })).map(x => Object.assign(x, { fg: x.on ? '#fff' : 'var(--text)' })),
          artEmpty: cards.length > 0 && rows.length === 0,
          artMsg: (jp ? s.jpErr : s.rateErr) || (cards.length ? '' : '卡片索引載入中…'),
          artSrvNote: jp
            ? ('日服 ' + cards.length + ' 張，含台服尚未實裝的卡（卡名為日文）'
               + (jpPending ? '　另有 ' + jpPending + ' 張已公布但素材尚未上架' : ''))
            : ('台服 ' + (nFut ? this.n(cards.length - nFut) + ' 張已上線＋' + nFut + ' 張預定' : this.n(cards.length) + ' 張') + '（繁體中文卡名）'),
          /* 用膠囊而不是 <select>：原本的下拉在部分瀏覽器上渲染成空白小方塊
             （站主的 iPad Safari 實際遇到，三個下拉包括選項寫死在常數裡的那兩個
             全都空的）。收集率頁一直是用膠囊，那個版式在同一台裝置上是好的，
             所以照抄它，而不是繼續猜 select 為什麼不渲染。
             搜尋現在也涵蓋稀有度與取得類別。 */
          artUnitChips: [{ v: 'all', n: '全部', c: null }].concat(
            this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
            .map(x => { const on = un === x.v, st = chip(on, x.c);
              return Object.assign({}, x, st, { on, fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
          /* 26 個角色全部給膠囊。原本只有團體 6 顆、要指定角色得自己打字搜尋 ——
             但「我要看冬彌的卡」是這一頁最常見的用法，不該還要先想到用搜尋框。
             選了團之後只列那一團的角色，26 顆才不會擠成一整片；
             分組用的是原生團（uOf），所以 VS 六人固定在 Virtual Singer 底下。 */
          artCharChips: [{ v: 'all', n: '全部', full: '全部', c: null, t: null }].concat(
            chars.filter(c => un === 'all' || uOf[c[0]] === un).map(c => {
              const U = this.UNITS[uOf[c[0]]] || {};
              return { v: String(c[0]), n: this.charShort(c[0]) || c[1], full: c[1], c: U.c || null, t: U.t || '#fff' };   // 膠囊用簡稱（同卡片圖鑑），全名放 title／aria-label
            }))
            .map(x => { const on = ch === x.v, st = chip(on, x.c);
              return Object.assign({}, x, st, { on, fg: on ? (x.c ? x.t : '#fff') : 'var(--text)' }); }),
          artRarChips: [{ v: 'all', n: '全部' }].concat(this.RARITY.filter(r => r[0] !== 9).concat(this.RARITY.filter(r => r[0] === 9)).map(([code, label]) => ({ v: String(code), n: label })))   // 生日排最後，不夾在 ★4 與 ★3 中間
            .map(x => { const on = rr === x.v, st = chip(on, 'var(--cta)');
              return Object.assign({}, x, st, { on, fg: on ? '#fff' : 'var(--text)' }); }),
          artSupChips: [{ v: 'all', n: '全部' }].concat(this.SUPPLYN.map((nm, i) => ({ v: String(i), n: nm })))
            .map(x => { const on = sp === x.v, st = chip(on, 'var(--cta)');
              return Object.assign({}, x, st, { on, fg: on ? '#fff' : 'var(--text)' }); }),
          /* 勾選多張一次打包（js/artdl.js）：artSel＝{卡號: true}；檔名、網址記在 _artMeta，篩選換了也還找得到 */
          ...(() => { const n = Object.keys(s.artSel || {}).length, k = s.artKinds || 'card';
            return { artSelN: n, artHasSel: n > 0, artSelLabel: n ? '已選 {0} 張'.replace('{0}', n) : '勾選卡片左上角，可一次打包下載', artBusy: s.artBusy || '',
              artZipLabel: s.artBusy || (n ? '下載選取的 {0} 張（ZIP）'.replace('{0}', n) : '下載選取（ZIP）'), artZipOp: n && !s.artBusy ? '1' : '.5',
              artFltLabel: this.fmt('全選目前篩選（{0} 張）', this._artAll.rows.length), artChrLabel: this._artAll.byCh ? this.fmt('全選{0}的全部卡（{1} 張）', this.charShort(+ch) || nOf[ch] || '', this._artAll.byCh.length) : '',
              artKinds: k, artKindOpts: [['card', '原圖（特訓前＋後）'], ['normal', '只要特訓前原圖'], ['all', '原圖＋去背立繪']].map(([v, n]) => ({ v, n })) }; })(),
          artRows: rows.slice(0, pg * per).map(c => {   // 「再顯示」往下接（同卡片圖鑑、卡片技能庫）
            const abn = c[8], trained = (c[2] === 3 || c[2] === 4), meta = this.artMeta(c, nOf), done = meta.done, L = a => a[a.length - 1];
            return {
              sel: !!(s.artSel || {})[c[0]], hasN: !done, fN: meta.card[0][1], fT: trained ? L(meta.card)[1] : '', fC: meta.cut[0][1], fCT: trained ? L(meta.cut)[1] : '',
              id: c[0], name: c[7], chara: nOf[c[1]] || '',
              rar: (this.RARITY.find(r => r[0] === c[2]) || [0, '?'])[1],
              sup: this.SUPPLYN[c[4]] || '',
              img: this.cardImg(abn, c[2]),
              normal: A + '/character/member/' + abn + '/card_normal.png',
              trained: trained ? (A + '/character/member/' + abn + '/card_after_training.png') : '',
              hasTrained: trained, fut: !jp && this.cardFut(c[0]), cutLbl: trained ? '（特訓前）' : '',
              cutout: A + '/character/member_cutout/' + abn + '/normal.png',
              // 特訓後的去背立繪跟特訓前在同一個素材包（member_cutout/{素材名}/after_training.png）
              cutoutT: trained ? A + '/character/member_cutout/' + abn + '/after_training.png' : '',
            };
          }),
        };
      })(),
      ...(() => {
        const me = s.me || null, t = s.qaThread;
        const when = ts => ts ? this.ago(ts * 1000) : '';
        const RN = { question: '提問', discussion: '討論', recruit: '車隊招募', border: '榜線回報', support: '客服留言' };
        /* 客服留言是私訊：只有管理員在提問所看得到這一類（全部人的留言），一般人在右下角的客服視窗看自己的 */
        const kinds = [['question', '提問'], ['discussion', '討論'], ['recruit', '車隊招募'], ['border', '榜線回報']].concat(me && me.is_admin ? [['support', '客服留言']] : []);
        return {
          qaHasTpl: !!this.QA_TPL[s.qaKind], qaTplHint: this.QA_TPL[s.qaKind] ? '這一類有固定欄位，按「套用範本」再填。' : '',
          qaKindChips: kinds.map(([v, n]) => {
            const on = (s.qaKind || 'question') === v, st = chip(on, 'var(--cta)');
            return Object.assign({ v, n }, st, { fg: on ? '#fff' : 'var(--text)' });
          }),
          qaIsList: !s.qaOpen, qaIsThread: !!s.qaOpen, qaHasThread: !!t,
          qaThLoad: !!s.qaOpen && !t && !s.qaThErr, qaThErrOn: !t && !!s.qaThErr, qaThFail: s.qaThErr === 'fail', qaThErrTxt: s.qaThErr === 'gone' ? '主題不存在或已刪除' : '讀取失敗',
          qaMoreOn: !!s.qaMore && !s.qaLoad && !s.qaErr && !!(s.qaList || []).length,
          /* 主題頁不能回覆的原因 */
          qaNoReply: !t || s.qaCanPost ? '' : t.locked ? '主題已鎖定，不能回覆' : !me ? '登入後可回覆' : me.status === 'rejected' ? '帳號已停權，不能回覆' : '這個帳號目前不能回覆', qaNoReplyIn: !!t && !t.locked && !me,
          qaMsgOut: !!s.qaMsg && !(t && s.qaCanPost), qaMsgC: s.qaBusy ? 'var(--accent-deep)' : 'var(--bad)',   // 處理中以外的訊息都是失敗原因
          qaLoading: !!s.qaLoad, qaNone: !s.qaLoad && !s.qaErr && !(s.qaList || []).length,
          qaCanPost: !!s.qaCanPost, qaLoggedOut: !me,
          qaBlocked: !!(me && me.status === 'rejected'),
          qaNoPerm: !!(me && me.status === 'approved' && !s.qaCanPost && !s.qaLoad && !s.qaErr),   // 帳號正常卻不能發文：要說原因，不能什麼都不顯示
          qaHasMsg: !!s.qaMsg && !s.qaOpen, qaErrOn: !!s.qaErr,
          qaPostOff: !!s.qaBusy || !String(s.qaTitle || '').trim() || !String(s.qaBody || '').trim(),
          qaBodyCount: String(s.qaBody || '').length + ' / 4000',
          qaKindName: RN[s.qaKind || 'question'],
          qaRows: (s.qaList || []).map(x => ({
            id: x.id, title: x.title, preview: x.preview || '', author: x.author || '', when: when(x.updated_at),
            replies: x.reply_count || 0, tag: x.solved ? '已解決' : (x.locked ? '已鎖定' : ''),
            tagBg: x.solved ? 'var(--accent)' : '#8c8c96', hasTag: !!(x.solved || x.locked),
          })),
          qaTitle: s.qaTitle || '', qaBody: s.qaBody || '', qaReply: s.qaReply || '',
          qaHasReplyTo: !!s.qaReplyTo,
          qaReplyToLabel: s.qaReplyTo ? ('回覆 ' + (s.qaReplyTo.author || '') + '：' + String(s.qaReplyTo.excerpt || '').slice(0, 60)) : '',
          qaMsg: s.qaMsg || '', qaBusy: !!s.qaBusy,
          qaT: t ? { title: t.title, body: t.body, author: t.author || '', when: when(t.created_at),
            kind: RN[t.kind] || '', solved: !!t.solved, locked: !!t.locked,
            canSolve: !!(t.mine || (me && me.is_admin)), canDelete: !!(t.mine || (me && me.is_admin)), canLock: !!(me && me.is_admin),
            solveBtn: t.solved ? '取消已解決' : '標為已解決', lockBtn: t.locked ? '解除鎖定' : '鎖定主題',
            canAsk: !!s.qaCanPost && !t.locked } : {},
          qaPostRows: (s.qaPosts || []).map(x => ({
            id: x.id, body: x.deleted ? '（已刪除）' : x.body, author: x.author || '', when: when(x.created_at),
            canDel: !x.deleted && !!(x.mine || (me && me.is_admin)), isAdmin: !!x.author_admin, viaAi: !!x.via_ai,
            canReply: !!s.qaCanPost && !x.deleted,
            excerpt: String(x.body || '').replace(/\s+/g, ' ').slice(0, 80),
            hasQuote: !!x.reply_to, quoteAuthor: x.reply_to ? (x.reply_to.author || '') : '',
            quoteText: x.reply_to ? String(x.reply_to.excerpt || '') : '',
            color: x.deleted ? 'var(--text-3)' : 'var(--text)',
          })),
          qaPostNone: !!t && !(s.qaPosts || []).length,
        };
      })(),
      ...(() => {
        const evs = s.wEvents || [], hid = (s.ntcHide || []).map(String), vis = evs.filter(e => !hid.includes(String(e.id))), shown = s.ntcUnread ? vis.filter(e => !e.read_at) : vis;
        return {
          noticeRows: shown.map(e => ({
            id: e.id, title: e.title || '（無標題）',
            body: e.body || '',
            when: e.created_at ? this.ago(e.created_at * 1000) : '',
            whenFull: e.created_at ? (() => { const d = new Date(e.created_at * 1000), p = v => String(v).padStart(2, '0'); return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); })() : '',
            unread: !e.read_at,
            bg: e.read_at ? 'var(--card)' : 'color-mix(in oklab,var(--accent) 8%,transparent)',
            dot: e.read_at ? 'transparent' : 'var(--cta)',
          })),
          noticeNone: !evs.length, acReadyHasEv: !!evs.length,
          noticeFiltNone: !!evs.length && !shown.length,
          noticeHidN: evs.length - vis.length,
          noticeFAll: String(!s.ntcUnread), noticeFUnread: String(!!s.ntcUnread), noticeFAllCls: s.ntcUnread ? '' : 'set-btn-p', noticeFUnreadCls: s.ntcUnread ? 'set-btn-p' : '',
          noticeUnread: s.unread || 0,
          noticeHasUnread: (s.unread || 0) > 0,
        };
      })(),
      ...(this.pgAdminVals ? this.pgAdminVals(s, { chip }) : {}),   // 後台（page=admin）與 AI 助手（page=assistant）的畫面：js/pg-admin.js（進頁才載）
      ...(this.pgBotadmVals ? this.pgBotadmVals(s) : {}),   // 機器人管理（page=botadm）：js/pg-botadm.js（進頁才載）
      ...(() => {
        /* pageTutorials 會拿每個關鍵字去比全部教學的內文，結果只跟「哪一頁」與教學資料有關：記住上次的，不必每次重畫重掃 */
        const tm = this._tutHintM;
        const rows = tm && tm.p === s.page && tm.q === s.tutQA ? tm.r : (this._tutHintM = { p: s.page, q: s.tutQA, r: this.pageTutorials(s.page, 3) }).r;
        const open = !!s.tutHint;
        return {
          tutHintOn: rows.length > 0,
          tutHintOpen: open,
          tutHintArrow: open ? 'rotate(180deg)' : 'none',
          tutHintPeek: open ? '' : rows.map(r => this.tl(r.q)).slice(0, 2).join(this.state.lang === 'en' ? ' · ' : '　·　'),
          tutHintMore: Math.max(0, (s.tutQA || []).length - rows.length),
          tutHintRows: rows.map(r => ({
            q: r.q,
            body: React.createElement('div', { dangerouslySetInnerHTML: { __html: r.a || '' } }),
          })),
        };
      })(),
      ...(() => {
        // me: undefined=還沒問過後端, null=未登入, 物件=已登入
        const me = s.me, api = this.GAMES_API;
        const ret = (r) => api + '/auth/' + r + '?r=' + encodeURIComponent('/app.html?page=' + (s.page === 'notices' ? 'notices' : 'account'));   // 從通知頁登入就回通知頁
        return {
          acLoading: me === undefined,
          acLoggedOut: me === null,
          acBlocked: !!(me && me.status === 'rejected'),   // 停權；新帳號一建立就能用，沒有審核中
          acReady: !!(me && me.status === 'approved'),
          acPic: (me && me.picture) || '',
          // 沒頭像時顯示名字首字圓塊（以前是破圖）；名稱依序退回帳號、Email 前綴
          acHasPic: !!(me && me.picture), acNoPic: !(me && me.picture),
          acName: (me && (me.name || me.display_name || me.username || String(me.email || '').split('@')[0])) || '',
          acInitial: (Array.from(String((me && (me.name || me.display_name || me.username || me.email)) || '?'))[0] || '?').toUpperCase(),
          acEmail: (me && me.email) || '',
          acRole: me && me.is_admin ? '管理員' : '',
          acLoginUrl: ret('google'),
          acLogoutUrl: api + '/auth/logout',
          acDiscordUrl: ret('discord'),
          acDiscordBtn: (me && me.discord) ? '重新綁定' : '綁定 Discord',
          acDiscord: (me && me.discord) ? ('已綁定：' + (me.discord.name || me.discord.id)) : '尚未綁定',
          acMsg: s.wBusy || '',
          ...(() => {
            /* 訂閱表單。欄位規格全部來自後端的 /api/watch-kinds,
               這裡只負責把它攤成可以用 sc-for 渲染的扁平陣列。 */
            const K = s.watchKinds || {};
            const f = s.wForm || null;
            const kindKeys = Object.keys(K);
            const cur = f && K[f.kind] ? K[f.kind] : null;
            const modeKeys = cur ? Object.keys(cur.modes || {}) : [];
            const curMode = cur && f ? (cur.modes || {})[f.mode] : null;
            const fields = cur ? [].concat(cur.common_fields || [], (curMode && curMode.fields) || []) : [];
            const vals = (f && f.vals) || {};
            return {
              wOpen: !!f, wNotOpen: !f,
              /* 一鍵預設：最常見的三種訂閱直接帶好欄位，按了打開表單再確認送出 */
              wPresetChips: [
                { v: 'tier1000', n: 'T1000 破 300 萬', t: '活動榜 T1000 榜線分數 ≥ 3,000,000 時通知' },
                { v: 'out100', n: '我掉出 T100', t: '用綁定的玩家 ID，掉出活動榜前 100 時通知' },
                { v: 'evEnd', n: '活動結算前 24 小時', t: '榜線結算前 24 小時通知' },
              ],
              // 站方沒設定寄信服務時要明講,否則訂閱建了卻永遠收不到信
              wMailOff: (s.caps && s.caps.mail === false),
              // 寄不寄信看「提醒設定」卡（js/mailset.js）的設定：開了才說會寄
              wMailNote: (s.caps && s.caps.mail === false) ? '條件成立時通知會出現在「通知」頁。' : (s.mailSet && s.mailSet.enabled) ? '條件成立時通知會出現在「通知」頁，也會寄 Email。' : '條件成立時通知會出現在「通知」頁；想收 Email 或推播請在下方「提醒設定」設定。',
              ...(this.mailVals ? this.mailVals(s) : { msLoading: true }),
              ...(this.socVals ? this.socVals(s) : { syState: '', pbOpts: [] }),
              pushSupported: (typeof window !== 'undefined') && 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window,
              pushAvail: !!(s.caps && s.caps.push), pushOn: !!s.pushOn, pushBusy: !!s.pushBusy,
              pushBtn: s.pushBusy ? '處理中…' : (s.pushOn ? '關閉這台裝置的推播' : '開啟瀏覽器推播'),
              pushHint: !(s.caps && s.caps.push) ? (s.me && s.me.is_admin ? '站方尚未設定推播金鑰（VAPID），設定後這裡就能開。' : '瀏覽器推播尚未開放。') : (s.pushOn ? '這台裝置會在偵測條件成立、有人回覆你時跳系統通知。' : '開啟後不必開著網站，條件成立時這台裝置會跳系統通知。'),
              wKindChips: kindKeys.map(k => {
                const on = f && f.kind === k, st = chip(on, 'var(--cta)');
                return Object.assign({ v: k, n: K[k].label + (K[k].available === false ? '（未啟用）' : '') }, st);
              }),
              wModeChips: modeKeys.map(k => {
                const on = f && f.mode === k, st = chip(on, 'var(--cta)');
                return Object.assign({ v: k, n: (cur.modes[k].label || k) }, st);
              }),
              wFields: fields.map(fd => ({
                key: fd.key, label: fd.label + (fd.required ? ' *' : ''),
                isSelect: fd.type === 'select', isNumber: fd.type === 'number', isText: fd.type !== 'select' && fd.type !== 'number',
                val: vals[fd.key] != null ? String(vals[fd.key]) : (fd.default != null ? String(fd.default) : ''),
                hint: fd.hint || '',
                options: (fd.options || []).map(o => ({ v: String(o.value), n: o.label })),
              })),
              wNote: (curMode && curMode.note) || (cur && cur.desc) || '',
              wUnavail: !!(cur && cur.available === false),
              wName: (f && f.name) || '',
              wRows: (s.watches || []).map(w => ({
                // 沒取名的訂閱：種類名稱當標題，後面不再重複一次
                ...(k => ({ id: w.id, name: w.name || k || '訂閱', kind: w.name && w.name !== k ? k : '' }))((K[w.kind] && K[w.kind].label) || ({ border: '榜線', player: '玩家動態', team: '車隊房間', schedule: '活動與卡池排程' })[w.kind] || ''),
                on: !!w.enabled, onFlag: w.enabled ? '1' : '0',
                toggleTxt: w.enabled ? '停用' : '啟用',
                params: this.watchTxt ? this.watchTxt(K[w.kind], w.params) : [],
                fired: w.last_fired ? this.ago(w.last_fired * 1000) : '尚未觸發',
              })),
              wEmpty: !(s.watches || []).length,
              wEventRows: (s.wEvents || []).slice(0, 10).map(e => ({
                title: e.title || '', when: e.created_at ? this.ago(e.created_at * 1000) : '',
                // mail_error 是 skip:… 表示刻意不寄（沒開 Email、類別關掉…），sending 是寄送中（見 worker/src/mail.js）
                mailed: /^skip:/.test(e.mail_error || '') ? '僅站內' : e.mail_error === 'sending' ? '寄送中' : e.mail_error ? '寄信失敗' : e.mailed_at ? '已寄出' : (s.mailSet && s.mailSet.enabled) ? '待寄出' : '僅站內',
                mailedFg: /^skip:|^sending$/.test(e.mail_error || '') ? 'var(--text-3)' : e.mail_error ? 'var(--bad)' : e.mailed_at ? 'var(--ok)' : 'var(--text-3)',
              })),
              wNoEvents: !(s.wEvents || []).length,
            };
          })(),
          acErr: s.meErr || '',
          acSyncMsg: s.acSyncMsg || '',
          ...(() => {
            /* AI 用量。額度是 24 小時滾動窗;費用照官方定價估。管理員 unlimited,不畫進度條。 */
            const U = s.usage;
            const tok = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0);
            const usd = x => 'US$ ' + (+x || 0).toFixed(+x >= 100 ? 0 : 2);
            const ST = { unlimited: ['管理員 · 不限次數', 'var(--accent-deep)'], ok: ['正常', 'var(--accent-deep)'],
                         near: ['接近上限', '#e0a000'], exhausted: ['今日操作次數已用完', '#d9534f'],
                         paid: ['免費次數用完，改扣點數', '#e0a000'], site_full: ['站台今日總量已滿', '#d9534f'] };
            const st = U ? (ST[U.status] || ST.ok) : ST.ok;
            const cap = U && U.cap ? U.cap : 0;
            const used = U ? (U.used_today || 0) : 0;
            const pct = cap ? Math.min(100, Math.round(used / cap * 100)) : 0;
            const sumTok = w => (w.tokens_in || 0) + (w.tokens_out || 0) + (w.cache_read || 0) + (w.cache_write || 0);
            const win = k => { const w = (U && U[k]) || {}; return { calls: this.n(w.calls || 0), tok: tok(sumTok(w)), cost: usd(w.cost_usd || 0) }; };
            const mo = (U && U.month) || {};
            const allIn = (mo.tokens_in || 0) + (mo.cache_read || 0) + (mo.cache_write || 0);
            const q = s.aiQuota;
            // 上限不知道（cap 為空）時不顯示配額，免得出現「0 / 0 次」
            const qCap = q ? (q.ops_cap == null ? q.cap : q.ops_cap) : null;
            const quotaText = q ? (q.unlimited ? '管理員 · 不限次數' : (qCap ? ('今日操作 ' + ((q.ops_used == null ? q.used : q.ops_used) || 0) + ' / ' + qCap + ' 次') : ''))
              : U ? (U.unlimited ? '管理員 · 不限次數' : (cap ? ('今日操作 ' + used + ' / ' + cap + ' 次') : '')) : '';
            const resetText = U && U.reset_at ? ('台灣時間 00:00 重置') : '';
            return {
              usShow: !!U, usUnlimited: !!(U && U.unlimited), usLimited: !!(U && !U.unlimited),
              usStatusText: st[0], usStatusColor: st[1],
              usUsedText: cap ? (this.n(used) + ' / ' + this.n(cap) + ' 次操作') : (this.n(used) + ' 次操作'),
              usResetText: resetText, usReqText: U ? this.n(U.requests_today || 0) : '0',
              usPct: pct + '%', usBarColor: pct >= 100 ? '#d9534f' : pct >= 80 ? '#e0a000' : 'var(--accent)',
              usToday: win('today'), usMonth: win('month'), usAll: win('all'),
              usSiteText: U && U.site ? (this.n(U.site.used) + ' / ' + this.n(U.site.cap)) : '',
              usCacheText: allIn ? (Math.round((mo.cache_read || 0) / allIn * 100) + '%') : '—',
              usModel: U ? (U.model || '') : '', usProbation: !!(U && U.probation),
              usPriceText: U && U.price ? ('輸入 $' + U.price[0] + ' · 輸出 $' + U.price[1] + ' · 快取讀取 $' + U.price[3] + '，每百萬 token') : '',
              // 句子在這裡組好：缺值的段落整句不出現（以前模板直接插值，會出現「；。」「（：）」「總量  次」）
              usAdm: !!(s.me && s.me.is_admin),
              usNote1: '一次提問或一次截圖辨識算一次操作，中途查幾輪都算同一次' + (resetText ? '；' + resetText : '') + '。今日實際呼叫 ' + (U ? this.n(U.requests_today || 0) : '0') + ' 次。',
              usNote2: [U && U.price ? '費用依官方定價估算（' + (U.model ? U.model + '：' : '') + '輸入 $' + U.price[0] + ' · 輸出 $' + U.price[1] + ' · 快取讀取 $' + U.price[3] + '，每百萬 token）' : '',
                        allIn ? '近 30 天快取命中率 ' + Math.round((mo.cache_read || 0) / allIn * 100) + '%' : '',
                        U && U.site ? '站台今日總量 ' + this.n(U.site.used) + ' / ' + this.n(U.site.cap) + ' 次' : ''].filter(Boolean).join('；').replace(/.+/, '$&。'),
              aiQuotaShow: !!quotaText, aiQuotaText: quotaText,
              // 雙路並行的開關。模板不能寫三元,文案與樣式在這裡就算完
              aiDualOn: !!s.aiDual,
              aiDualText: s.aiDual ? '雙路並行：開' : '雙路並行：關',
              aiDualBg: s.aiDual ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card-2)',
              aiDualFg: s.aiDual ? 'var(--accent-deep)' : 'var(--text-3)',
            };
          })(),
          ...(() => {
            /* 點數（beta）。模板不能寫三元或 ||,所有文案與顏色在這裡就算完。 */
            const cr = s.credits;
            const on = !!(cr && cr.enabled);
            const money = (n, c) => (c === 'TWD' || !c ? 'NT$ ' : c + ' ') + (+n || 0).toLocaleString();
            const orders = (cr && cr.orders) || [];
            const openO = orders.find(o => o.status === 'pending') || null;
            const ST = { pending: ['待付款', 'var(--text-2)'], paid: ['已入帳', 'var(--accent-deep)'],
                         cancelled: ['已取消', 'var(--text-3)'] };
            const pay = String((cr && cr.pay_instructions) || '');
            return {
              crShow: on,
              crBalance: (cr && cr.balance) || 0,
              crPlans: on ? (cr.plans || []).map(pl => ({
                id: pl.id, name: pl.name, points: pl.points,
                priceText: money(pl.price, pl.currency),
                // 每點單價要讓人一眼看到划不划算,不要逼他自己除
                unit: money(Math.round(pl.price / Math.max(1, pl.points) * 10) / 10, pl.currency),
              })) : [],
              crHasOpen: !!openO,
              crNoOpen: on && !openO,
              crOpenId: openO ? openO.id : '',
              crOpenRef: openO ? openO.ref : '',
              crOpenName: openO ? openO.plan : '',
              crOpenPoints: openO ? openO.points : 0,
              crOpenPrice: openO ? money(openO.price, openO.currency) : '',
              crPayInfo: pay,
              crHasPayInfo: !!pay,
              crNoPayInfo: !!openO && !pay,
              crHasHistory: orders.length > 0,
              crOrders: orders.slice(0, 10).map(o => ({
                when: o.created_at ? new Date(o.created_at * 1000).toLocaleDateString() : '',
                points: o.points, priceText: money(o.price, o.currency), ref: o.ref,
                statusText: (ST[o.status] || [o.status])[0],
                color: (ST[o.status] || ['', 'var(--text-3)'])[1],
              })),
              crMsg: s.crMsg || '',
            };
          })(),
          applyUid: s.applyUid || '',
          ...(() => { const bad = !!s.applyErr && !/^\d{15,20}$/.test(String(s.applyUid || '').replace(/\D/g, '')); return { acUidBad: bad ? 'true' : 'false', acUidBd: bad ? 'var(--bad)' : 'var(--border)', acUidErr: bad ? '玩家 id 應為 15～20 位數字。' : '' }; })(),
          acApplyBtn: s.acApplyBusy ? '儲存中…' : '儲存', acUidMsg: s.acUidMsg || '',
          ...(() => {
            const meU = me || {};
            const nonce = s.acNonce || meU.verify_nonce || '';
            return {
              acVerifyShow: !!meU.apply_uid,
              acVerified: !!meU.uid_verified,
              acNotVerified: !!meU.apply_uid && !meU.uid_verified,
              acNonce: nonce,
              acNonceShow: !!nonce,
              acNonceBtn: s.acVerifyBusy ? '處理中…' : (nonce ? '換一組驗證碼' : '取得驗證碼'),
              acCheckBtn: s.acVerifyBusy ? '比對中…' : '我已經貼好了',
              acVerifyMsg: s.acVerifyMsg || '',
            };
          })(),
        };
      })(),

      onBkExport: () => this.bkExport(),
      onBkCsv: e => this.bkExportCsv(e.currentTarget.dataset.v),
      onBkPick: e => { const f = e.target.files && e.target.files[0]; this.bkImport(f); e.target.value = ''; },

      /* ---------- 分析中心 ---------- */
      isAnalysis: s.page === 'analysis',
      ...(this.pgAnalysisVals ? this.pgAnalysisVals(s, { chip, seg }) : {}),   // 分析中心（page=analysis）：js/pg-analysis.js（進頁才載）
      wlCols: s.mobile ? '46px minmax(0,1fr) 96px' : '52px minmax(0,1fr) 110px 90px 92px 84px',

      /* ---------- 收集率 ---------- */
      isRate: s.page === 'rate',
      rateBusy: s.rateLoad, rateHasErr: !!s.rateErr, rateErrMsg: s.rateErr,
      rq: s.rq, rCode: s.rCode, rMsg: s.rMsg, rHasMsg: !!s.rMsg, rHasUndo: !!(s.rMsg && s.rMsg === s.rUndoMsg && this._rateUndo), rMsgGoSet: !!s.rMsg && s.rMsg === s.rMsgGoSet,   // 只跟著產生它的那則訊息顯示
      rMissOn: s.rMiss,
      rMissChip: (() => { const st = chip(s.rMiss, 'var(--cta)'); return Object.assign({}, st, { fg: s.rMiss ? '#fff' : 'var(--text)' }); })(),
      // 手機:三排篩選 chips 收進「篩選」鈕(有套用中的條件時鈕會亮並顯示數量),統計明細也收合
      rateFilOpen: !!s.rateFilOpen, rateFilBtn: s.mobile, rateFilShow: !s.mobile || s.rateFilOpen,
      ...(() => {
        const n = (s.ru !== 'all' ? 1 : 0) + (s.rr !== 'all' ? 1 : 0) + (s.rSup !== 'all' ? 1 : 0);
        const on = s.rateFilOpen || n > 0;
        const st = chip(on, 'var(--cta)');
        return { rFilChip: Object.assign({}, st, { fg: on ? '#fff' : 'var(--text)' }),
                 rFilLabel: '篩選' + (n ? '·' + n : '') + (s.rateFilOpen ? ' ▴' : ' ▾') };
      })(),
      rateStatBtn: s.mobile, rateStatShow: !s.mobile || s.rateStatOpen,
      rateStatLabel: s.rateStatOpen ? '收合明細 ▴' : '各團與稀有度明細 ▾',
      ...(() => {
        const stat = this.rateStat(), all = stat.all;
        const p = this.pct(all.have, all.n);
        const rows = this.rateFiltered();
        const per = s.mobile ? 30 : 60, tot = Math.max(1, Math.ceil(rows.length / per));
        const pg = Math.min(Math.max(1, s.rp), tot);
        const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
        const own = this.ownSet();
        return {
          rateTotalPct: p.toFixed(1) + '%',
          rateTotalBar: p.toFixed(1) + '%',
          rateTotalLabel: this.n(all.have) + ' / ' + this.n(all.n) + ' 張' + (stat.any.n > all.n ? '（台服已上線）' : ''),
          rateAnyLabel: stat.any.fut ? (s.rFut ? this.fmt('目前連台服未上線的 {0} 張也算進分母', stat.any.fut) : this.fmt('含未上線：{0} / {1} 張（{2}%）', this.n(stat.any.have), this.n(stat.any.n), this.pct(stat.any.have, stat.any.n).toFixed(1))) : '',
          rFutChip: (() => { const st = chip(!!s.rFut, 'var(--cta)'); return Object.assign({}, st, { fg: s.rFut ? '#fff' : 'var(--text)' }); })(),
          rFutShow: this.SRV !== 'jp' && !!stat.any.fut, rFutLabel: '含未上線（' + (stat.any.fut || 0) + '）',
          // 0 張時分享出去只會是 0.0%，先停用並說明
          rateShareOff: !all.have, rateShareTip: all.have ? '' : '先勾選持有的卡',
          rpFirst: pg <= 1, rpLast: pg >= tot, rpTot: tot, rpCur: pg,
          rateUnitRows: this.UNIT_OF.map(u => {
            const g = stat.byU[u] || { n: 0, have: 0 }, q = this.pct(g.have, g.n);
            return { k: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c || 'var(--accent)',
                     pct: q.toFixed(1) + '%', bar: q.toFixed(1) + '%', label: this.n(g.have) + '/' + this.n(g.n) };
          }),
          // ★4→★1 依序排，「生日」是另一種分類，放最後才不會夾在稀有度中間被誤讀
          rateRarRows: this.RARITY.filter(r => r[0] !== 9).concat(this.RARITY.filter(r => r[0] === 9)).map(([code, label]) => {
            const g = stat.byR[code] || { n: 0, have: 0 }, q = this.pct(g.have, g.n);
            return { k: String(code), n: label, pct: q.toFixed(1) + '%', bar: q.toFixed(1) + '%', label: this.n(g.have) + '/' + this.n(g.n) };
          }),
          rateUnitChips: [{ v: 'all', n: '全部', c: null }].concat(this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
            .map(x => { const on = s.ru === x.v, st = chip(on, x.c); return Object.assign({}, x, st, { on, fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
          rateRarChips: [{ v: 'all', n: '全部' }].concat(this.RARITY.filter(r => r[0] !== 9).concat(this.RARITY.filter(r => r[0] === 9)).map(([code, label]) => ({ v: String(code), n: label })))   // 跟統計列同順序：★4→★1，生日最後
            .map(x => { const on = s.rr === x.v, st = chip(on, 'var(--cta)'); return Object.assign({}, x, st, { on, fg: on ? '#fff' : 'var(--text)' }); }),
          rateSupChips: [{ v: 'all', n: '全部' }].concat(this.SUPPLYN.map((nm, i) => ({ v: String(i), n: nm })))
            .map(x => { const on = s.rSup === x.v, st = chip(on, 'var(--cta)'); return Object.assign({}, x, st, { on, fg: on ? '#fff' : 'var(--text)' }); }),
          rateCount: rows.length ? ('符合 ' + this.n(rows.length) + ' 張（已持有 ' + rows.filter(c => own.has(c[0])).length + '）')
                                 : (s.rateLoad ? '載入中…' : s.rateErr ? '' : '沒有符合的卡片'),
          rateEmpty: !s.rateLoad && !s.rateErr && !rows.length,
          ratePageLabel: pg + ' / ' + tot,
          rateRows: rows.slice((pg - 1) * per, pg * per).map(c => {
            const has = own.has(c[0]);
            const lv = has ? (this.lvAll()[c[0]] || null) : null;   // 截圖辨識存下來的專精／技能
            return {
              id: c[0], name: c[7], chara: nOf[c[1]] || '',
              lv: lv ? ('MR' + lv[0] + ' SL' + lv[1]) : '', hasLv: !!lv,
              img: this.cardImg(c[8], c[2]),
              rar: (this.RARITY.find(r => r[0] === c[2]) || [0, '?'])[1],
              sup: this.SUPPLYN[c[4]] || '',
              own: has,
              bg: has ? 'var(--card)' : 'var(--card-2)',
              op: has ? '1' : '.42',
              bd: has ? 'var(--accent-solid)' : 'var(--border)',   // 已持有用實色外框，不只靠透明度
              mark: has ? '✓' : '',
              markBg: has ? 'var(--cta)' : 'transparent',
              markFg: has ? '#fff' : 'transparent'
            };
          })
        };
      })(),
      // 已綁定玩家時可自動帶入的資料（樂曲達成、角色等級）
      rateHasPlayer: !!s.pid, rIdVal: s.rId != null ? s.rId : (s.pid || ''), rIdBusy: !!s.rIdBusy, rIdBtn: s.rIdBusy ? '讀取中…' : '讀取持卡', rFut: !!s.rFut,
      rateSeenCount: (pd.seenCards || []).length,
      rateMusicRows: (() => {
        const DF = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT', master: 'MASTER', append: 'APPEND' };
        const CL = { easy: '#43c93f', normal: '#4599e8', hard: '#f0a020', expert: '#f45c9a', master: '#a24df0', append: '#ee4499' };
        return (pd.musicClear || []).map(m => ({
          n: DF[m.musicDifficultyType] || m.musicDifficultyType, c: CL[m.musicDifficultyType] || 'var(--accent)',
          clear: this.n(m.liveClear || 0), fc: this.n(m.fullCombo || 0), ap: this.n(m.allPerfect || 0)
        }));
      })(),
      rateCharRows: (() => {
        const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
        return (pd.charRanks || []).map(c => ({ n: nOf[c.characterId] || ('#' + c.characterId), v: c.characterRank }))
          .sort((a, b) => b.v - a.v);
      })(),
      rateHasMusic: !!(pd.musicClear || []).length,
      rateHasChar: !!(pd.charRanks || []).length,
      colTabs: [{ v: 'stamp', n: '貼圖' }, { v: 'honor', n: '稱號' }].concat((s.frames || []).length ? [{ v: 'frame', n: '邊框' }] : []).concat((s.cpShops || []).length ? [{ v: 'shop', n: '收藏 BOX' }] : []).map(t => Object.assign({}, t,
        chip(s.colTab === t.v, 'var(--cta)'), { on: s.colTab === t.v, fg: s.colTab === t.v ? '#fff' : 'var(--text)' })),
      colHasChar: s.colTab !== 'honor',
      colRarChips: s.colTab !== 'honor' ? [] : [['', '全部'], ['low', '普通'], ['middle', '罕見'], ['high', '稀有'], ['highest', '最高']].map(([v, n]) => { const on = (s.colRar || '') === v; return Object.assign({ v, n }, chip(on, 'var(--accent-deep)'), { on, fg: on ? 'var(--on-accent)' : 'var(--text)' }); }),
      colCharOn: s.colChar && s.colTab !== 'honor' ? this.charShort(s.colChar) + ' ×' : '', colFil: !!(s.cq || (s.colTab === 'honor' ? s.colRar : s.colChar)),
      colCharChips: [{ v: 0, n: '全部', full: '全部' }].concat(Array.from({ length: 26 }, (_, i) => ({ v: i + 1, n: this.charShort(i + 1) || '#' + (i + 1), full: this.charName(i + 1) })).sort((x, y) => s.mobile ? (y.v === s.colChar) - (x.v === s.colChar) || x.v - y.v : 0)).map(c => { const on = (s.colChar || 0) === c.v, st = chip(on, c.v ? this.CHARA_COLOR[c.v] : 'var(--cta)'); return Object.assign(c, st, { on, fg: on ? (c.v ? this.fgOn(this.CHARA_COLOR[c.v] || '#888') : '#fff') : 'var(--text)' }); }),
      colIsStamp: s.colTab === 'stamp', colIsHonor: s.colTab === 'honor', colIsFrame: s.colTab === 'frame', colIsShop: s.colTab === 'shop',
      colBusy: s.colLoad, colErrMsg: s.colErr, colHasErr: !!s.colErr, cq: s.cq,
      colCount: (() => { const r = colAll, n = Math.min(r.length, (s.cp || 1) * 60), N = this.n(r.length), t = s.colTab; return r.length ? [t === 'stamp' ? '共 ' + N + ' 張貼圖' : t === 'frame' ? '共 ' + N + ' 個邊框' : t === 'shop' ? '共 ' + N + ' 個收藏 BOX' : '共 ' + N + ' 個稱號', n < r.length ? '顯示 1–' + this.n(n) : ''].filter(Boolean).join(' · ') : (s.colLoad ? '載入中…' : s.colErr ? '' : '沒有符合的項目'); })(),
      colRows: (() => {
        const all = colAll, per = 60, tp = Math.max(1, Math.ceil(all.length / per)), cp = Math.min(s.cp, tp);
        const RL = { low: '普通', middle: '罕見', high: '稀有', highest: '最高' };
        return all.slice(0, cp * per).map(x => Object.assign({}, x, {   // 同卡片圖鑑、貼圖製作器：「再顯示」往下接，不再一頁一頁換
          img: s.colTab === 'stamp' ? (this.ASSET + '/stamp/' + x.abn + '/' + x.abn + '.webp')
                                    : (this.ASSET + '/honor/' + x.abn + '/degree_main.webp'),
          accent: x.cid ? (this.CHARA_COLOR[x.cid] || 'var(--border)') : ((x.cids || [])[0] ? (this.CHARA_COLOR[x.cids[0]] || 'var(--border)') : 'var(--border)'),
          yearLabel: x.year ? x.year + ' 年' : '',
          ...(hv => ({ hv, noHv: !hv }))(s.colTab === 'honor' && x.h ? this.honV(x.h, x.g, {}) : null),
          rar: RL[x.rarity] || '', hasRar: !!RL[x.rarity],   // 稱號圖上的稀有度角標：同名不同階的稱號圖案一樣，要一眼分得出來
          sub: [x.lvCount > 1 ? x.lvCount + ' 級' : '', x.group && x.group !== x.name ? x.group : ''].filter(Boolean).join(' · ')
        }));
      })(),
      colEmpty: !s.colLoad && !s.colErr && colAll.length === 0,
      colPageLabel: (() => { const a = colAll.length, n = Math.min(a, (s.cp || 1) * 60); return '再顯示 ' + this.n(Math.min(60, a - n)) + ' 項（目前 ' + this.n(n) + ' / ' + this.n(a) + '）'; })(),
      ...(() => { const t = Math.max(1, Math.ceil(colAll.length / 60)), c = Math.min(s.cp, t); return { colMore: c < t }; })(),   // 只有一頁就不顯示分頁器
      colPickOpen: !!s.colPick,
      colPickData: s.colPick ? Object.assign({}, s.colPick, {
        group: s.colPick.group === s.colPick.name ? '' : s.colPick.group,
        img: s.colPick.kind === 'stamp' ? (this.ASSET + '/stamp/' + s.colPick.abn + '/' + s.colPick.abn + '.webp')
                                        : (this.ASSET + '/honor/' + s.colPick.abn + '/degree_main.webp'),
        rarityLabel: { low: '普通', middle: '罕見', high: '稀有', highest: '最高' }[s.colPick.rarity] || (s.colPick.rarity || '—')
      }, (p => {   // 稱號詳情：主稱號（全寬）＋副稱號（半寬）兩種預覽，有等級的可以選等級看菱形
        if (p.kind !== 'honor' || !p.h || !this.HON) return { hvM: null, hvS: null, hasLvPick: false, noHvM: true, lvN: p.lvCount ? p.lvCount + ' 個等級' : '' };
        const max = Math.max(1, p.lvCount || 1), lv = Math.max(1, Math.min(max, +s.colLv || max)), L = (p.h.levels || [])[lv - 1] || {};
        return { hvM: this.honV(p.h, p.g, { lv }), hvS: this.honV(p.h, p.g, { lv, sub: true }), noHvM: false, hasLvPick: max > 1, lvMax: max, lvCur: lv,
          lvLabel: '等級 ' + lv + '／' + max, lvDesc: L.description || p.desc, lvN: max > 1 ? '' : '1 個等級', desc: max > 1 ? '' : p.desc };   // 有等級滑桿時，條件與等級數只寫在滑桿那裡
      })(s.colPick)) : null,
      logoMat: s.skin ? './icons/icon-' + s.skin + '.svg' : './icons/icon.svg',   // 固定站徽（以前每次隨機一張素材圖，靠第三方 CDN，常常空白好幾秒）
      logoMatName: 'SEKAI 資源中心',
      themeLabel: { light: '淺色', dark: '深色', auto: '跟隨系統' }[s.theme] || '跟隨系統',
      /* 設定頁 */
      isSettings: s.page === 'settings',
      setToc: [['set-game', '遊戲與資料'], ['set-look', '外觀'], ['set-voice', '語音助手'], ['set-layout', '版面'], ['set-data', '資料與說明']].map(([id, n]) => ({ id, n })),
      themeChips: [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']].map(([v, n]) => { const on = (s.theme || 'auto') === v;
        return { v, n, on: on ? 'true' : 'false', bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' }; }),
      setAccountBtn: s.me ? '前往我的帳號 →' : '登入 →',
      contribBtn: this._contribOn() ? '已開啟（點一下關閉）' : '已關閉（點一下開啟）', contribOn: this._contribOn() ? 'true' : 'false',
      teleOn: (() => { try { if (localStorage.getItem('sekai-tele') === '0') return 'false'; } catch (e) {} return (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) ? 'false' : 'true'; })(),   // 開關語意給報讀器
      teleBtn: (() => { try { if (localStorage.getItem('sekai-tele') === '0') return '已關閉（點一下開啟）'; } catch (e) {} return (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) ? '瀏覽器已要求不要追蹤，不會送' : '開啟中（點一下關閉）'; })(),
      themeTitle: (() => { const T = { light: '淺色', dark: '深色', auto: '跟隨系統' }, cur = T[s.theme] ? s.theme : 'auto'; return '主題：目前' + T[cur] + '，按一下切到' + T[{ light: 'dark', dark: 'auto', auto: 'light' }[cur]]; })(),
      themeIsLight: s.theme === 'light', themeIsDark: s.theme === 'dark', themeIsAuto: s.theme === 'auto',
      // 「不指定」用彩虹色點，不然像空的。名字不能叫 unitChips：卡池頁的篩選鈕同名又排在後面，會整份蓋掉（以前選了哪一團都不會亮）
      unitThemeChips: [{ v: '', n: '不指定', c: 'linear-gradient(135deg,#4455dd,#88cc44,#ee1166,#ff9900,#884499,#33ccbb)' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n, c: this.UNITS[u].c }))).map(x => Object.assign({}, x, (this.UNITS[s.unit] ? s.unit : '') === x.v ? { on: 'true', bg: 'var(--cta)', fg: '#fff', bd: 'transparent' } : { on: 'false', bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' })),
      toneChips: this.SKINS.map(x => ({ v: x.v, n: x.n, c: x.c,
        on: s.tone === x.v ? 'true' : 'false', bd: s.tone === x.v ? 'transparent' : 'var(--border)', bg: s.tone === x.v ? 'var(--cta)' : 'var(--card)', fg: s.tone === x.v ? '#fff' : 'var(--text-2)', ring: 'none' })),
      skinIsLit: s.skin === 'literary', skinIsStage: s.skin === 'stage',
      skinSekaiOn: !!this.SKIN_SEKAI[s.skin], skinSekaiNote: this.SKIN_NOTE[s.skin] || '',
      skinDesc: (this.SKIN_VERS.find(x => x.v === (s.skin || '')) || this.SKIN_VERS[0]).d,
      ...(() => {
        const all = this.SKIN_VERS.map(x => {
          const on = (s.skin || '') === x.v, u = this.UNITS[this.SKIN_SEKAI[x.v]];
          return { v: x.v, n: x.n, d: x.d, key: x.v || 'classic', on: on ? 'true' : 'false', mark: on ? '✓ 使用中' : '', dot: u ? u.c : 'transparent', badge: u ? './img/unit/' + this.SKIN_SEKAI[x.v] + '.webp' : '', uf: u ? u.full : '',
            bd: on ? 'var(--cta)' : 'var(--border)', ring: on ? '0 0 0 1px var(--cta)' : 'none' };
        });
        return { skinChips: all, skinChipsBase: all.filter(x => !this.SKIN_SEKAI[x.v]), skinChipsSekai: all.filter(x => this.SKIN_SEKAI[x.v]) };
      })(),
      ensOn: s.vmode ? 'true' : 'false', ensBtn: s.vmode ? '已開啟' : '已關閉', skinIsBase: !s.skin, skinNotBase: !!s.skin, skinUnitOk: s.skin !== 'literary',   // 配色風格、合鳴漸層只有原版吃；文青版連團體主題色也不吃
      pageTitle: P[0], pageSub: P[1], betaOn: !!this.BETA[s.page] && (s.betaOpen || []).includes(s.page), betaFolded: !!this.BETA[s.page] && !(s.betaOpen || []).includes(s.page), betaNote: this.BETA[s.page] || '',
      stageHeadOn: s.page !== 'home',
      pvTotalOn: !!(s.pvTotal && s.pvTotal.since), pvTotalTxt: s.pvTotal ? Number(s.pvTotal.views || 0).toLocaleString('en-US') : '', pvSinceTxt: s.pvTotal && s.pvTotal.since ? String(s.pvTotal.since).replace(/-/g, '.') : '', pvOnlineOn: !!(s.pvTotal && s.pvTotal.online > 0), ...(() => {   // 頁尾累積流量：worker 已經在兩個流量來源裡挑了數字比較大的那個（traffic）；兩個都還沒設定時用網站自己記的瀏覽數
        const t = s.pvTotal || {}, tr = t.traffic && t.traffic.requests > 0 && t.traffic.since ? t.traffic : null;
        const n = tr ? tr.requests : t.views, since = tr ? tr.since : t.since;
        return { pvMainTxt: n ? Number(n).toLocaleString('en-US') : '', pvMainSince: since ? String(since).replace(/-/g, '.') : '' };
      })(), pvOnlineTxt: s.pvTotal && s.pvTotal.online ? Number(s.pvTotal.online).toLocaleString('en-US') : '',   // 頁尾：開站到今天的累積瀏覽（GET /t/total）
      ...(() => { const hub = { hubEvent: 1, hubDb: 2, hubTool: 3, hubMe: 4, hubCom: 4 }[s.page]; const gi = hub != null ? hub : this.NAV_SECTIONS.findIndex(([, fams]) => fams.some(f => f[0] === navCur)); const flat = [].concat(...this.NAV_SECTIONS.map(([, fams]) => fams.map(f => f[0]))), ni = flat.indexOf(navCur); return { stageAct: gi >= 0 ? 'Act ' + ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][gi] : 'Encore', stageGroup: gi >= 0 ? this.NAV_SECTIONS[gi][0] : 'SEKAI', pageNo: String(ni >= 0 ? ni + 1 : Math.max(gi + 1, 0)).padStart(2, '0') }; })(),
      pageDate: (() => { const d = new Date(); return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); })(),
      stagePath: '/ ' + String(s.page || 'home').replace(/[A-Z]/g, c => '-' + c.toLowerCase()).toUpperCase(),
      subTabs, hasSubTabs: subTabs.length > 1 && !(s.qz && s.qz.phase === 'play' && /^guess/.test(s.page)), navExtra, ...(this.discView ? this.discView(s) : this.DISC0),
      ...(() => { const on = this._surveyOn(s); return on ? { surveyOn: true, rolesOn: false, spotOn: false } : { surveyOn: false }; })(),   // 問卷卡在的時候聚光燈也先收起來，活動主視覺才不會被擠到第二屏   // 問卷還沒做：首頁先放問卷卡，角色選擇收起來（問卷裡就有）
      navGroups, dockItems, dockI: String(Math.max(0, dockIdx)), dockOn: dockIdx >= 0 ? '1' : '0', sheetOpen: s.sheet, cmdkOpen: s.cmdk, detailOpen: !!s.detail, detailData, deckOpen: !!s.deckPid, deckIsJp: this.SRV === 'jp', deckIsTw: this.SRV !== 'jp', deckJp: this.deckJpView(s), deckTitle: (String(s.deckPid||'')===String(s.pid||'') ? '我的編組' : '玩家編組') + ' · 自動計算加成', deckSrc: s.deckPid ? './index.html?embed=deck&pid=' + s.deckPid : '', gachaOpen: !!s.gachaGid, gachaInfo: this.gachaInfoView(),
      playerOn: s.playerOn, playerCur: s.playerCur || '播放中', playerIcon: s.playAbn ? '❚❚' : '▶︎',
      playIconPath: s.playAbn ? 'M6 5h4v14H6z M14 5h4v14h-4z' : 'M8 5v14l11-7z',
      playerMin: s.playerMin, playerExpanded: !s.playerMin, playerPlaying: !!s.playAbn,
      playerBottom: s.mobile ? 'calc(72px + env(safe-area-inset-bottom,0px))' : '22px',
      playerSpin: s.playAbn ? 'spin 10s linear infinite' : 'none',
      vpVOn: s.vocalPref === 'virtual' ? 'true' : 'false', vpSOn: s.vocalPref === 'sekai' ? 'true' : 'false', vpAOn: s.vocalPref === 'anvo' ? 'true' : 'false',
      vpABg: s.vocalPref === 'anvo' ? 'var(--cta)' : 'transparent', vpAFg: s.vocalPref === 'anvo' ? '#fff' : 'var(--text-2)',
      ...(() => {   // Another Vocal：選歌手、這首的版本
        const on = s.vocalPref === 'anvo' && !!this._avMap, M = this._avMap || {}, cnt = {};
        if (!on) return { avOn: false, avCharOpts: [], avCharV: '0', avVerOn: false, avVerOpts: [], avVerV: '0', avCharSel: false };
        for (const id in M) M[id].forEach(v => (v[1] || []).forEach(c => { cnt[c] = (cnt[c] || 0) + 1; }));
        const opts = [{ v: '0', n: '任何角色' }].concat(Object.keys(cnt).map(Number).sort((a, b) => a - b).map(c => ({ v: String(c), n: this.charName(c) + '（' + cnt[c] + ' 首）' })));
        const x = this._cur, av = x && M[x.id];
        const vo = av ? av.map((v, i) => ({ v: String(i), n: (v[1] || []).map(c => this.charName(c)).join('、') || ('版本 ' + (i + 1)) })) : [];
        const pk = av && this._avPick && this._avPick.k.indexOf(x.id + ':') === 0 ? this._avPick.i : 0;
        return { avOn: true, avCharOpts: opts, avCharV: String(+s.avChar || 0), avCharSel: !!(+s.avChar), avVerOn: vo.length > 1, avVerOpts: vo, avVerV: String(pk) };
      })(),
      vpVBg: s.vocalPref === 'virtual' ? 'var(--cta)' : 'transparent', vpVFg: s.vocalPref === 'virtual' ? '#fff' : 'var(--text-2)',
      vpSBg: s.vocalPref === 'sekai' ? 'var(--cta)' : 'transparent', vpSFg: s.vocalPref === 'sekai' ? '#fff' : 'var(--text-2)',
      vocalNote: this._cur ? (s.vocalPref === 'anvo' ? (this._avMap && (this._avMap[this._cur.id] || []).length ? this._avWho(this._cur) : '這首沒有 Another Vocal') : s.vocalPref === 'sekai' && !this._cur.abnS ? '這首沒有 SEKAI 版' : (s.vocalPref === 'virtual' && !this._cur.abnV && this._cur.abnS ? '這首只有 SEKAI 版' : '')) : '',
      playerJktUrl: s.playerJkt ? (/^(https?:|data:)/.test(s.playerJkt) ? s.playerJkt : 'https://storage.sekai.best/sekai-jp-assets/music/jacket/' + s.playerJkt + '/' + s.playerJkt + '.webp') : '',   // 原聲帶的封面直接是網址
      playerHasQueue: !!(this._queue && this._queue.length),
      playerSub: (this._queue && this._queue.length) ? ('播放清單 ' + ((this._qIdx || 0) + 1) + '／' + this._queue.length + (s.plFull ? ' · 完整播放' : ' · 試聽片段')) : (s.plFull ? '單曲 · 完整播放' : '單曲 · 試聽片段'),
      ...(() => {
        const q = this._queue || [], qi = this._qIdx || 0;
        const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
        const chip = on => ({ on: !!on, bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)' });
        const rl = { all: '循環', one: '單曲循環', off: '播完停止' };
        return {
          plQ: s.plQ || 0,
          plOpen: !!s.plOpen, plCount: q.length, plCountText: q.length ? ('播放清單 ' + q.length + ' 首') : '播放清單',
          plRows: q.map((x, i) => Object.assign({ i, title: x.title, sub: x.composer || '', on: i === qi, no: i + 1,
            jkt: x.jkt ? (/^(https?:|data:)/.test(x.jkt) ? x.jkt : this.ASSET + '/thumbnail/music_jacket/' + x.jkt + '.webp') : '' },
            { bg: i === qi ? 'color-mix(in oklab,var(--accent) 12%,transparent)' : 'transparent', fg: i === qi ? 'var(--accent-deep)' : 'var(--ink)' })),
          plEmpty: !q.length,
          plPosText: fmt(s.plPos), plDurText: s.plDur ? fmt(s.plDur) : '--:--',
          plPct: (s.plDur ? Math.min(100, s.plPos / s.plDur * 100) : 0).toFixed(2) + '%',
          plRepeatLabel: rl[s.plRepeat] || '循環', plRepeatBg: chip(s.plRepeat !== 'off').bg, plRepeatFg: chip(s.plRepeat !== 'off').fg,
          plShuffleBg: chip(!!s.plShuffle).bg, plShuffleFg: chip(!!s.plShuffle).fg,
          plFullLabel: s.plFull ? '完整' : '試聽', plFullBg: chip(!!s.plFull).bg, plFullFg: chip(!!s.plFull).fg,
          plQueueBg: chip(!!s.plOpen).bg, plQueueFg: chip(!!s.plOpen).fg,
          plToast: s.plToast || '', plToastShow: !!s.plToast,
        };
      })(),
      playerUnitChips: [{ u: 'all', n: '全曲', c: 'var(--cta)', t: '#fff' }].concat(Object.keys(this.UNITS).map(k => ({ u: k, n: this.UNITS[k].n, c: this.UNITS[k].c, t: this.UNITS[k].t }))).map(o => ({ u: o.u, n: o.n, on: s.su === o.u, bg: s.su === o.u ? o.c : 'var(--card-2)', fg: s.su === o.u ? (o.t || '#fff') : 'var(--text-2)', bd: s.su === o.u ? o.c : 'var(--border)' })),
      songOpen: !!s.songId && (s.songs || []).some(y => y.id === s.songId),   // 網址帶 songId 進站：曲庫載好才開
      b30Src: './index.html?embed=b30' + (s.b30Song ? '&song=' + s.b30Song : ''),   // 從歌曲詳情過來：B30 捲到這首並標亮
      ...this.favOut('song', 'song', s.songId || null, (((s.songs || []).find(y => y.id === s.songId) || {}).title), 'songs', s.songId ? { songId: s.songId } : null),
      ...this.favOut('gacha', 'gacha', s.gachaGid || null, (((s.gachas || []).find(g => String(g.id) === String(s.gachaGid)) || {}).n), 'gacha', s.gachaGid ? { gachaGid: s.gachaGid } : null),
      songDetailData: (() => {
        if (!s.songId) return null;
        const x = (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
        const ASSET = this.ASSET;   // 走全站的素材網址（含鏡像與台服桶備援），不再寫死 sekai.best
        const DF = [['easy', 'EASY', '#43c93f'], ['normal', 'NORMAL', '#4599e8'], ['hard', 'HARD', '#f0a020'], ['expert', 'EXPERT', '#f45c9a'], ['master', 'MASTER', '#a24df0'], ['append', 'APPEND', '#ee4499']];
        // 創作者、發行日、MV 與演唱版本（data/song-meta.js 載到了才有）
        const credits = (() => {
            const m = s.songMeta && s.songMeta[x.id]; if (!m) return [];
            const MV = { 3: '3D MV', 2: '2D MV', 1: '靜態圖 MV' };
            const ver = [m[10] ? '虛擬歌手版' : '', m[11] ? 'SEKAI 版' : ''].filter(Boolean).join('、');
            return [['作詞', m[4]], ['作曲', m[3]], ['編曲', m[5]], ['創作者', m[9] && m[9] !== m[3] ? m[9] : ''], ['發行日', m[2] ? m[2].replace(/-/g, '/') + (!x.jp && x.published > Date.now() ? '（台服即將上線）' : '') : ''],
              ['MV', MV[m[7]] || ''], ['演唱版本', ver], ['分類', [/w/.test(m[6] || '') ? '書き下ろし（為遊戲寫的新曲）' : '', /f/.test(m[6] || '') ? '有完整版' : ''].filter(Boolean).join('、')]]
              .filter(r => r[1] && r[1] !== '-').map(([l, v]) => ({ l, v }))
              .map((r, i, a) => Object.assign(r, { col: i === a.length - 1 && a.length % 2 ? '1/-1' : 'auto' }));   // 單數筆時最後一筆佔滿整列，不留半格空白
          })();
        const L = this._songNav || [], si = L.indexOf(x.id), CM = s.constsMeta || {}, tn = this.songName(x);
        if (!s.consts) this.loadConsts();   // 從指令面板、首頁直接開詳情時定數表還沒載（以前就整排沒有定數）
        return {
          id: x.id, title: tn, ...(() => { const en = tn === x.title && this.sgEn ? this.sgEn(x) : null; return { jpSub: tn !== x.title ? x.title : en ? (en.r ? 'Romaji: ' : '') + en.t : '', subLang: en ? 'en' : 'ja' }; })(), composer: x.composer || '—', abn: this.songAbn(x), pos: si >= 0 && L.length > 1 ? '列表第 ' + this.n(si + 1) + ' / ' + this.n(L.length) + ' 首' : '',
          ...(() => { const nb = j => { const y = j >= 0 && j < L.length && (s.songs || []).find(z => z.id === L[j]); return y ? { on: true, t: this.songName(y), img: this.songJacket(y.id) } : { on: false, t: '', img: '' }; };
            return { pv: nb(si < 0 ? -1 : si - 1), nx: nb(si < 0 ? -1 : si + 1) }; })(),   // 上一首／下一首：底部兩張小卡（曲名＋封面）
          jpTag: !!x.jp,
          jacket: x.jkt ? (ASSET + '/music/jacket/' + x.jkt + '/' + x.jkt + '.webp') : '',
          units: x.units.map(u => ({ n: this.UNITS[u] ? this.UNITS[u].n : u, c: this.UNITS[u] ? this.UNITS[u].c : 'var(--ot-bg)', t: this.UNITS[u] ? this.UNITS[u].t : 'var(--ot-fg)' })),
          bpm: (() => { const b = s.songBpm && s.songBpm[x.id]; if (!b) return ''; const t = b[0] ? (b[1] === b[2] ? 'BPM ' + b[0] : 'BPM ' + b[1] + '–' + b[2] + '（主要 ' + b[0] + '）') : ''; const l = b[3] ? '歌長 ' + Math.floor(b[3] / 60) + ':' + String(b[3] % 60).padStart(2, '0') : ''; return [t, l].filter(Boolean).map(v => ({ v })); })(),
          credits, hasCredits: credits.length > 0,
          // 練歌房讀 state.krSong 當起始曲，直接帶這首過去
          chartD: x.lv.master != null ? 'master' : DF.filter(([k]) => x.lv[k] != null).map(([k]) => k).pop() || 'master',
          related: [{ n: '模擬播放譜面', p: 'chartsim', patch: { csSong: x.id, csDiff: x.lv.master != null ? 'master' : '' }, patchJson: JSON.stringify({ csSong: x.id, csDiff: x.lv.master != null ? 'master' : '' }) }, { n: '到練歌房唱這首', p: 'karaoke', patch: { krSong: x.id }, patchJson: JSON.stringify({ krSong: x.id }) }, { n: '虛擬 Live 場次', p: 'lives', patch: { dbq: x.title, liveType: '', liveStat: '' }, patchJson: JSON.stringify({ dbq: x.title, liveType: '', liveStat: '' }) }, { n: 'B30 產生器', p: 'b30', patch: { b30Song: x.id }, patchJson: JSON.stringify({ b30Song: x.id }) }],
          // 定數的來源與收錄範圍：MASTER／APPEND 來自難易度表，EXPERT 只算 Lv28–32 且＝等級；表上沒有的寫「定數未收錄」
          cstSrc: s.consts ? '定數來自非官方難易度表（AP 基準）。EXPERT 只收 Lv28–32，以等級計；「推估」＝難易度表未收錄，暫以等級計（.0）。定數是社群的主觀評估，每個人體感不同。「??.?」＝還沒評定。' : '', cstName: CM.src || '', cstUrl: CM.url || '', cstBy: CM.by ? (s.lang === 'en' ? ' ' : '') + this.fmt(this.tl('（製作：{0}）'), CM.by).trim() : '',   // 英文的「(by …)」前面要空一格（詞典的值頭尾空白會被去掉）
          diffCols: s.mobile ? 'repeat(3,minmax(0,1fr))' : 'repeat(' + Math.max(1, DF.filter(([k]) => x.lv[k]).length) + ',minmax(0,1fr))',   // 桌機一排放完（以前 APPEND 會獨自掉到第二行）
          diffs: DF.filter(([k]) => x.lv[k]).map(([k, n, c]) => { const ck = x.id + ':' + k, cv = s.consts && s.consts[ck], hi = /^(expert|master|append)$/.test(k), OL = this.olvOn() ? this._olv : null, op = OL && OL.prev(x.id, k);
            return { k, n, c, fg: this.fgOn(c), lv: OL ? OL.get(x.id, k, x.lv[k]) : x.lv[k], olTag: op != null ? '原 ' + op : OL && /\+$/.test(OL.get(x.id, k, x.lv[k])) ? '日服新制' : '', notes: (x.nt && x.nt[k]) ? this.n(x.nt[k]) + ' notes' : '', cst: cv != null ? this.fmt(this.tl('定數 {0}'), ((CM.lab || {})[ck] || this.cst1(cv)).replace(/ /g, '\u00A0')) : (s.consts && hi ? '定數 ??.?' : ''),   // 先翻好再代入（標籤帶 ♯、+ 時整行比對對不上詞典）；「33+ Ⅴ」中間用不斷行空白，窄格不會把羅馬數字單獨掉到下一行
              cTag: cv == null ? (s.consts && hi ? '未評定' : '') : (CM.est || {})[ck] ? '推估' : k === 'expert' ? '＝等級' : '', cMiss: String(cv == null), tip: '看 ' + n + ' 譜面' }; })
        };
      })(),
      twoCol: s.mobile ? '1fr' : '1fr 1fr',
      ...(() => {
        const ids = this.HOME_BLOCKS.map(b => b[0]);
        const ord = this.layoutApply(ids, 'home'), hid = this.layoutOf('home').hidden;
        // 「現在該做什麼」是後來加的：舊的自訂順序沒有它時，放在活動卡（與緊接著的 PRO SEK“AI” 卡）下方，不要掉到最尾巴
        if (!this.layoutOf('home').order.includes('phase')) { const i = ord.indexOf('phase'); if (i >= 0) { ord.splice(i, 1); const h = ord.indexOf('hero') + 1; ord.splice(ord[h] === 'hi' ? h + 1 : h, 0, 'phase'); } }
        // 「摸魚表」入口也是後來加的：舊的自訂順序沒有它時，放在「今日摘要」下面（推廣卡別排在當期資訊前面）
        if (!this.layoutOf('home').order.includes('moyu')) { const i = ord.indexOf('moyu'); if (i >= 0) { ord.splice(i, 1); ord.splice(ord.indexOf('digest') + 1, 0, 'moyu'); } }
        const homeOrd = {}, homeShow = {};
        ids.forEach(id => { homeOrd[id] = ord.indexOf(id); homeShow[id] = hid.indexOf(id) < 0; }); homeOrd.promo = homeOrd.hi === homeOrd.hero + 1 ? homeOrd.hi : homeOrd.hero;   // 介紹卡緊接在活動卡下面，宣傳卡再下一個
        // 手機預設不放 480px 高的跑榜小窗；使用者在自訂首頁按「顯示」才記進 mobileShow
        if (s.mobile && !(((s.layout || {}).home || {}).mobileShow || []).includes('studio')) homeShow.studio = false;
        if (s.homeMode === 'new') { homeShow.moyu = false; homeShow.studio = false; }
        const nameOf = {}; this.HOME_BLOCKS.forEach(([id, n]) => { nameOf[id] = n; });
        const navAll = []; navSpec.filter(g => !/^常用/.test(g[0])).forEach(([label, items]) => items.forEach(([id, name]) => navAll.push({ id, name, group: label })));
        const navOrd = this.layoutApply(navAll.map(x => x.id), 'nav'), navHid = this.layoutOf('nav').hidden;
        const navById = {}; navAll.forEach(x => { navById[x.id] = x; }); this._navGrp = navById;
        const foldSum = (n, h) => n + ' 項' + (h ? '，隱藏 ' + h + ' 項' : '');
        const row = (id, name, group, hidden, fixed) => ({ id, name, group: group || '', fg: hidden ? 'var(--text-3)' : 'var(--text)',
          btn: fixed ? '固定' : (hidden ? '已隱藏' : '顯示中'), on: hidden ? 'false' : 'true', swLabel: '顯示「' + name + '」', fix: fixed ? 'true' : 'false' });   // 顯示切換是開關（role=switch），不是狀態字
        const STAT_NAMES = [['rank', '本期名次'], ['score', '活動 P · 累計'], ['last', '活動 P · 上局'], ['speed', '時速 · 近 1 小時'], ['r1h', '周回 · 近 1 小時'], ['r24h', '周回 · 近 24 小時'], ['avg', '場均 · 近 1 小時'], ['power', '總綜合力']];
        const statHid = this.layoutOf('stats').hidden, quickOn = new Set(this.quickShown());
        const chip = on => ({ on: !!on, bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
        const fresh = this.newLog(), g = s.guide, gs = g ? this.GUIDE[g.step] : null;
        return {
          homeOrd, homeShow,
          /* 通知膠囊 */
          noticeOpen: s.page === 'home' && fresh.length > 0,
          noticeCount: fresh.length > 9 ? '9+' : fresh.length, noticeTitle: fresh.length ? fresh[0].t : '', noticeDate: fresh.length ? fresh[0].d : '',
          noticeMore: fresh.length > 1 ? '＋' + (fresh.length - 1) + ' 項' : '',
          /* 自訂首頁面板 */
          homeCfgOpen: !!s.homeCfg, hiSd: this.hiSd(), hiHas: this.hiHas(), hiSl: !!s.hiSl, hiEgC: 'hic-eg' + (s.hiSl ? ' off' : ''), hiDotOn: !!s.hiDot, parkShow: s.parkShow !== false,   // 首頁普羅公園宣傳卡（按叉關掉才藏）
          /* 以前第三個分頁「資料設定」放的是全站設定（ID、主題、顯示版本、備份），已經搬到獨立的「設定」頁 */
          cfgTabs: [['layout', '版面'], ['info', '資訊顯示']].map(([v, n]) => Object.assign({ v, n }, chip((s.homeCfgTab || 'layout') === v))),
          cfgIsLayout: (s.homeCfgTab || 'layout') !== 'info', cfgIsInfo: s.homeCfgTab === 'info',
          statChips: STAT_NAMES.map(([k, n]) => Object.assign({ v: k, n }, chip(!statHid.includes(k)))),
          quickChips: this.quickAll().map(id => Object.assign({ v: id, n: this.famLabel(id) || (this.PAGES[id] || [id])[0] }, chip(quickOn.has(id)))),
          quickOnCount: quickOn.size,
          /* 功能引導 */
          guideOpen: !!gs, guideTitle: gs ? gs.t : '', guideBody: gs ? gs.b : '', guideKey: gs ? gs.k : '', guideHasKey: !!(gs && gs.k),
          guideStepLabel: g ? '第 ' + (g.step + 1) + ' 步，共 ' + this.GUIDE.length + ' 步' : '',
          guideDots: this.GUIDE.map((_, i) => ({ bg: g && i === g.step ? 'var(--accent)' : 'var(--border-2)', w: g && i === g.step ? '22px' : '8px' })),
          guideIsFirst: !!g && g.step === 0, guideIsLast: !!g && g.step === this.GUIDE.length - 1,
          guideNextLabel: g && g.step === this.GUIDE.length - 1 ? '開始使用' : '下一步 →',
          guideIsPick: !!(gs && gs.pick === 'skin'), guideIsSrv: !!(gs && gs.pick === 'srv'),
          guideSrvChips: [['tw', '台服', '繁中服'], ['jp', '日服', '進度約領先台服一年']].map(([v, n, d]) => ({ v, n, d, on: String((s.guideSrv || this.SRV) === v) })),
          homeModes: [['new', '我是新手', '首頁先給今天能做的事與新手入門'], ['run', '我在衝榜', '首頁照舊：榜線、時速、摸魚表']].map(([v, n, d]) => ({ v, n, d, on: String((s.homeMode || 'run') === v) })),
          /* 自訂首頁面板：首列不能再上移、末列不能再下移；顯示切換改成開關（role=switch），手機預設隱藏的跑榜小窗附一句原因 */
          layoutHomeRows: ord.map((id, i) => Object.assign(row(id, nameOf[id], '', !homeShow[id], false), { first: i === 0, last: i === ord.length - 1, on: homeShow[id] ? 'true' : 'false',
            swLabel: '顯示「' + nameOf[id] + '」', note: id === 'studio' ? '手機預設隱藏（較耗流量）' : '' })),
          // 帳號入口在側欄會依登入狀態寫成「登入」，排序清單用家族固定名稱才找得到；首末列的 ↑／↓ 停用
          layoutHomeSum: foldSum(ids.length, ids.filter(id => !homeShow[id]).length), layoutNavSum: foldSum(navAll.length, navAll.filter(x => navHid.indexOf(x.id) >= 0).length),
          layoutHomeOpen: !!s.setFoldHome, layoutNavOpen: !!s.setFoldNav, layoutHomeExp: String(!!s.setFoldHome), layoutNavExp: String(!!s.setFoldNav),
          layoutNavGroups: navAll.map(x => x.group).filter((g, i, a) => a.indexOf(g) === i).map(g => ({ g, rows: navOrd.map(id => navById[id]).filter(x => x && x.group === g)
            .map((x, i, arr) => Object.assign(row(x.id, x.id === 'account' ? (this.famLabel('account') || x.name) : x.name, x.group, navHid.indexOf(x.id) >= 0, x.id === 'home' || x.id === 'account'), { first: i === 0, last: i === arr.length - 1 })) })),
        };
      })(),
      threeCol: s.mobile ? '1fr' : 'repeat(3,1fr)',
      ...(this.pgCalcVals ? this.pgCalcVals(s, { boostTable, calcFields, calcInputTitle, chip, effRows, effSortChips, epR, formulaNote, formulaText, modeLabels, moyuFHint, moyuFMode, moyuFilterChips, moyuRows, moyuScopeChips, moyuSort, moyuSortChips, moyuUnit, pl, planDays, planDaysNote, resultLabel, resultStats, resultSub, resultValue, seg, song }) : {}),   // 計算中心（page=calc）：js/pg-calc.js（進頁才載）
      gachaCols: s.mobile ? '1fr' : '108px minmax(0,1.5fr) 92px minmax(0,1fr) minmax(0,.9fr)',
      songCols: s.mobile ? '1fr' : '128px minmax(0,1.6fr) minmax(0,1fr) 236px',   // 第一欄要放兩顆 36px 按鈕＋#id；難度欄放得下含 APPEND 的五顆徽章
      rankCols: s.page === 'rank' && s.rankTab === 'border' ? (s.mobile ? '64px minmax(0,1fr) 84px' : '84px minmax(0,1fr) 140px') : s.mobile ? '30px minmax(0,1fr) max-content' : this.SRV === 'jp' ? '58px minmax(0,1fr) 122px 96px' : '58px minmax(0,1fr) 122px 96px 92px 104px',   // 手機：名字欄實測只剩兩三個字，其餘欄能縮就縮
      rowGap: s.mobile ? '4px' : '12px',
      rowPad: s.mobile ? '13px 15px' : '11px 16px',
      dayH: s.mobile ? '54px' : '92px',

      /* 首頁 */
      liveState: (s.liveLoad ? '載入中' : (s.liveErr ? '離線資料' : (startMs && now < startMs) ? '即將開始的活動' : (endMs && now >= endMs) ? '已結算的活動' : '進行中的活動')) + (this.SRV === 'jp' && !s.liveLoad ? '　·　Haruki 日服追蹤器' : (s.liveSrc === 'haruki' || s.liveSrc === 'tracker') && !s.liveLoad ? '　·　Haruki 備援資料' : s.liveSrc === 'exm' && !s.liveLoad ? '　·　Moesekai 備援資料' : s.liveSrc === 'stale' && !s.liveLoad ? '　·　暫存資料' : ''),
      liveSrcNote: s.liveSrc === 'stale' ? '排名來源暫時都連不上，先顯示 ' + Math.max(1, Math.round((now - (s.liveStaleAt || now)) / 60000)) + ' 分鐘前存下的資料（每分鐘會自動重試）。'
        : this.SRV === 'jp' ? '' : s.liveSrc === 'tracker' ? 'HiSekai 目前連不上，這一頁的排名改用 Haruki Event Tracker（經本站 Worker 轉換格式）。時速照常顯示；對方把玩家 ID 匿名化了，「我的排名」暫時比對不到，周回與場均也沒有。'
        : s.liveSrc === 'haruki' ? 'HiSekai 目前連不上，這一頁的排名改用 Haruki 公開 API（經本站 Worker 轉換格式），時速等統計欄位暫時沒有。'
        : s.liveSrc === 'exm' ? 'HiSekai 與 Haruki 目前都連不上，這一頁的排名改用 Moesekai（pjsk.moe）的排名服務（經本站 Worker 轉換格式），時速等統計欄位暫時沒有，WL 章節榜也沒有。'
        : (s.borders && s.borders.partial) ? '榜線段位端點暫時取不到資料（前百正常），分段榜線先只顯示由前百換算的 T100。' : '',
      liveName: s.liveLoad ? '載入活動資訊…' : (ev.name || ev.event_name || (s.liveErr || '目前沒有進行中的活動')),
      liveType: ev.id != null ? '第 ' + ev.id + ' 期' : '—',
      liveRange: startMs && endMs ? this.dr(new Date(startMs), new Date(endMs)) : '—',
      liveCountdown: (startMs && now < startMs) ? this.dur(startMs - now) : (endMs && now >= endMs) ? hhmm(endMs) : (endMs ? this.dur(endMs - now) : '—'),
      liveCdLabel: (startMs && now < startMs) ? '距開始' : liveEnded ? '結算時間' : '剩餘時間',
      liveRmK: liveEnded ? 'evStart' : 'evEnd', liveRmLabel: liveEnded ? '下期開始提醒我' : '結算前提醒我', liveRmTitle: liveEnded ? '下期活動開始前 1 小時用推播／信件提醒（可改時數）' : '結算前 24 小時用推播／信件提醒（可改時數）',
      liveNext: liveEnded && nextEv ? '下期：「{0}」{1} 開始'.replace('{0}', nextEv.name || '#' + nextEv.id).replace('{1}', hhmm(new Date(nextEv.start_at).getTime())) : '',
      phaseOn: !!phase, phaseHold: !phase && !!s.liveLoad, phaseList: (phase && phase.list) || [], phaseHasList: !!(phase && phase.list), phaseLabel: phase ? phase.label : '', phaseTone: phase ? phase.tone : 'var(--accent)', phaseFg: phase ? this.fgOn(phase.tone) : '#fff', phaseTitle: phase ? phase.title : '', phaseTip: phase ? phase.tip : '', phaseActs: phase ? phase.acts : [],
      liveUrgent: !!(endMs && endMs > now && endMs - now < 86400000), liveCdColor: (endMs && endMs > now && endMs - now < 86400000) ? '#ffb4c2' : '#fff',
      liveProgress: (prog * 100).toFixed(1) + '%',
      liveAnnounce: annLabel, liveHasAnnounce: !!annLabel,
      liveProgressLabel: startMs && endMs ? '已過 ' + Math.round(prog * 100) + '%' : '',
      liveLogo: (ev.id != null && s.evArt[ev.id]) ? (this.ASSET + '/event/' + s.evArt[ev.id] + '/logo/logo.webp') : '',
      // World Link 活動沒有去背角色圖(官方 screen/character 不存在,會破圖),
      // 改用該期的團體宣傳圖 screen/bg。
      liveChar: (ev.id != null && s.evArt[ev.id])
        ? (this.ASSET + '/event/' + s.evArt[ev.id] + ((s.evType || {})[ev.id] === 'world_bloom' ? '/screen/bg.webp' : '/screen/character.webp'))
        : (ev.id == null && this._heroGuess) || '',
      // cover 滿版裁切;WL 的 bg 是橫式主視覺,焦點在中央
      liveCharFit: 'cover',
      liveCharPos: ((s.evType || {})[ev.id] === 'world_bloom') ? 'center 30%' : 'center 12%',
      hasLiveArt: !!(ev.id != null && s.evArt[ev.id]) || (ev.id == null && !!this._heroGuess),   // 活動 API 還沒回來：先用猜到的當期立繪（已預載）畫右半，LCP 不用等 API
      hasLiveLogo: !!(ev.id != null && s.evArt[ev.id]),
      liveArtHold: !(ev.id != null && s.evArt[ev.id]) && (!!s.liveLoad || (ev.id != null && !Object.keys(s.evArt || {}).length && !!this._evArtLoading)),
      planHint: s.pid ? this.planHintText() : '',
      hasPlayer: !!s.pid, noPlayer: !s.pid, pidInput: s.pidInput, playerErr: s.pErr, playerNote: s.pNote || '', playerNm: pd.name && !/^玩家 \d+$/.test(pd.name) ? pd.name : '',
      playerId: s.pid, playerName: pd.name || ('玩家 ' + s.pid), playerInitial: (pd.name || 'P').slice(0, 1), playerChipLabel: '我的排名：' + (pd.name || ('玩家 ' + s.pid)),
      playerRankLabel: pd.rank ? 'Rank ' + pd.rank : s.pNote || '資料同步中',
      playerStats: [
        { k: 'rank', l: '本期名次', v: pd.myRank ? '#' + pd.myRank : '未進前 100' },
        ...(!pd.myRank && pd.mySeen ? [{ k: 'seen', l: '最後出現', v: 'T' + this.n(pd.mySeen.rank) + ' · ' + this.srvT(pd.mySeen.at) }, { k: 'seenp', l: '當時分數', v: this.short(pd.mySeen.score) }] : []),
        { k: 'score', l: '活動 P · 累計', v: pd.myScore != null ? this.short(pd.myScore) : '—' },
        { k: 'last', l: '活動 P · 上局', v: pd.myLastScore != null ? this.n(pd.myLastScore) : '—' },
        { k: 'speed', l: '時速 · 近 1 小時', v: pd.mySpeed != null ? this.short(pd.mySpeed, '/h') : '—' },
        { k: 'r1h', l: '周回 · 近 1 小時', v: pd.myRounds1h != null ? pd.myRounds1h + ' 場' : '—' },
        { k: 'r24h', l: '周回 · 近 24 小時', v: pd.myRounds24h != null ? this.n(pd.myRounds24h) + ' 場' : '—' },
        { k: 'avg', l: '場均 · 近 1 小時', v: pd.myAvg1h != null ? this.short(pd.myAvg1h) : '—' },
        { k: 'power', l: '總綜合力', v: pd.power != null ? this.short(pd.power) : '—' }
      ].filter(x => !this.layoutOf('stats').hidden.includes(x.k) && !(s.page === 'event' && (x.v === '—' || (x.k === 'rank' && !pd.myRank)))),
      homeIsWL: this.isWL(),
      homeBoardIsMain: (s.homeBoard || 'main') !== 'wl',
      homeBoardIsWl: s.homeBoard === 'wl' && this.isWL(),
      homeBoardChips: [
        { v: 'main', n: '主榜', on: (s.homeBoard || 'main') !== 'wl' },
        { v: 'wl', n: 'WL 個榜', on: s.homeBoard === 'wl' }
      ].map(c => ({ v: c.v, n: c.n, on: c.on,
        bd: c.on ? 'var(--accent)' : 'var(--border)',
        bg: c.on ? 'color-mix(in oklab,var(--accent) 14%,transparent)' : 'var(--card)',
        fg: c.on ? 'var(--accent-deep)' : 'var(--text-2)' })),
      /* WL 個榜的「我的名次」跟主榜是兩個獨立資料源：wlChapters() 每章的 ranks 已經走過
         ranksOf()/normRank()，跟主榜同一種形狀，才能直接沿用 sameUid 比對、直接沿用
         playerStats 同一組欄位標籤，只是資料換成該章節的。 */
      ...(() => {
        if (s.homeBoard !== 'wl' || !this.isWL()) return { homeWlChapterLabel: '', playerStatsWl: [] };
        const pick = this.myWlPick();
        if (!pick) return { homeWlChapterLabel: '', playerStatsWl: [] };
        const me = s.pid ? (pick.ranks || []).find(r => this.sameUid(r.uid, s.pid)) : null;
        const st = (me && me.stats) || {};
        const cnt = k => (st[k] && st[k].count != null) ? st[k].count : null;
        const avg = k => (st[k] && st[k].average != null) ? st[k].average : null;
        return {
          homeWlChapterLabel: '第 ' + pick.chapter + ' 章 · ' + pick.name + (pick.live ? '（進行中）' : pick.done ? '（已結束）' : '（尚未開始）'),
          playerStatsWl: [
            { l: '本章名次', v: me ? '#' + me.rank : '未進前 100' },
            { l: '本章 P · 累計', v: me && me.score != null ? this.short(me.score) : '—' },
            { l: '本章 P · 上局', v: me && me.lastScore != null ? this.n(me.lastScore) : '—' },
            { l: '時速 · 近 1 小時', v: me && me.speed1h != null ? this.short(me.speed1h, '/h') : '—' },
            { l: '周回 · 近 1 小時', v: cnt('h1') != null ? cnt('h1') + ' 場' : '—' },
            { l: '周回 · 近 24 小時', v: cnt('h24') != null ? this.n(cnt('h24')) + ' 場' : '—' },
            { l: '場均 · 近 1 小時', v: avg('h1') != null ? this.short(avg('h1')) : '—' },
            { l: '總綜合力', v: pd.power != null ? this.short(pd.power) : '—' }
          ]
        };
      })(),
      goal: s.goal, cur: s.cur,
      goalPct: (goal > 0 ? Math.min(100, cur / goal * 100) : 0).toFixed(1) + '%',
      goalPctLabel: (goal > 0 ? Math.min(100, cur / goal * 100).toFixed(1) : '0') + '%',
      goalLeft: this.short(left),
      goalStats: [
        { l: '還需場次', v: plays ? this.n(plays) : '—' },
        { l: '預估時間', v: plays ? hours.toFixed(1) + 'h' : '—' },
        { l: '需要體力', v: this.n(pl.totalEnergy) }
      ],
      epPerPlay: this.n(epR.ep), modeLabel: modeLabels[s.mode], boost: s.energy,
      upcoming,
      homeGacha, homeGachaEmpty: !homeGacha.length,
      rateSeedN: ((s.pdata || {}).seenCards || []).length, rateSeedLabel: '把 ' + ((s.pdata || {}).seenCards || []).length + ' 張隊伍／展示卡帶入收集率',
      homeNews, homeNewsEmpty: !homeNews.length && !!s.news, homeNewsLoad: !s.news && !s.dbErr, homeNewsErr: !s.news && !!s.dbErr,
      unitTiles: [
        ['vs', 'VIRTUAL SINGER', 'VS · 虛擬歌手'],
        ['ln', 'Leo/need', 'LN · 樂團'],
        ['mmj', 'MORE MORE JUMP!', 'MMJ · 偶像'],
        ['vbs', 'Vivid BAD SQUAD', 'VBS · 街頭音樂'],
        ['wxs', 'Wonderlands×\u200bShowtime', 'WxS · 舞台劇'],
        ['n25', '25點，Nightcord見。', '25時 · 創作社團']
      ].map(([v, n, jp]) => ({
        v, n, jp, c: this.UNITS[v] ? this.UNITS[v].c : 'var(--accent)', tc: this.UNITS[v] ? this.txt(this.UNITS[v].c) : 'var(--accent-deep)',
        count: (s.gachas || []).filter(g => this.unitOf(g.u) === v).length
      })),
      quickLinks: (() => {
        const dot = {}; navSpec.forEach(([, items]) => items.forEach(([id, , c]) => { dot[id] = c; }));
        return this.quickShown().map(id => ({ id, name: this.famLabel(id) || (this.PAGES[id] || [id])[0], sub: this.QUICK_SUB[id] || String((this.PAGES[id] || ['', ''])[1]).split(/[：:，,（(]/)[0].slice(0, 16), dot: dot[id] || 'var(--accent)' }));
      })(),

      /* 日曆 */
      calErr: ((g, e) => g && e ? '卡池與活動資料沒有載到' : g ? '卡池資料沒有載到' : e ? '活動資料沒有載到' : '')(s.gachaErr && !(s.gachas || []).length, s.evInfoErr && !s.evInfo), calTitle: s.calY + ' 年 ' + (s.calM + 1) + ' 月',
      ...(() => {   // 日曆只有日曆頁用得到：其他頁不再每次重繪都算 42 天 × 全部卡池（以前首頁也算，手機上一次要 0.3 秒）
        if (s.page !== 'calendar') return { calDays: [], calAgenda: [], hasAgenda: false };
        const ag = this.calAgenda(), band = this.calLongBand();
        // 卡池資料（預測）只排到某個月；之後的月份不要悄悄變空
        const lastE = (s.gachas || []).reduce((m, g) => { const b = this.pd(g.e); return b && b.getTime() > m ? b.getTime() : m; }, 0);
        const noData = !!lastE && new Date(s.calY, s.calM, 1).getTime() > lastE;
        return { calDays: this.calendarDays(), calAgenda: ag, hasAgenda: ag.length > 0, calLong: band, hasCalLong: band.length > 0,
          calLongT: '長期進行中 ' + band.length + ' 項', calKinds: this.CAL_KINDS.map(k => ({ n: k[0], c: k[1] })),
          calNowDis: (() => { const n = new Date(); return s.calY === n.getFullYear() && s.calM === n.getMonth() && s.daySel === n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate(); })(),
          calSeg: [['all', '全部'], ['gacha', '卡池'], ['event', '活動']].map(([v, n]) => ({ v, n, on: String(this.calPresetOf() === v) })), calMoreOn: String(!!s.calMoreF), calMoreF: !!s.calMoreF, calMoreT: '更多篩選' + (this.calPresetOf() ? '' : '（自訂）'),
          calNoData: noData ? '卡池預測資料只到 ' + new Date(lastE).getFullYear() + '/' + (new Date(lastE).getMonth() + 1) + '，這個月以後還沒有預測資料' : '' };
      })(),
      // 關掉的類型：灰底＋刪除線（不再只降透明度，對比不足），aria-pressed 給輔助技術
      typeLegend: this.TONES.filter(t => t[0] !== 'World Link支援池').map(t => { const on = this.calOn(t[2]), tn = this.tone(t[0]);
        return Object.assign(tn, { on, bg: on ? tn.bg : 'var(--card-2)', fg: on ? tn.fg : 'var(--text-3)', deco: on ? 'none' : 'line-through', bd: on ? 'transparent' : 'var(--border)', title: on ? '點一下隱藏這一類' : '已隱藏，點一下顯示' }); }),
      hasDaySel: !!daySel, dayEvents, dayEmpty: !!daySel && dayEvents.length === 0 && !dayLongN, dayLongT: dayLongN ? '長期進行中 ' + dayLongN + ' 項' : '', dayLongOpen: !!s.dayLong,
      daySelLabel: daySel ? daySel.replace(/-/g, '/') : '',

      /* 卡池 */
      gq: s.gq, gt: s.gt, unitChips,
      gachaTypes: [{ v: '', n: '全部類型' }].concat(this.TONES.filter(t => t[0] !== '活動').map(t => ({ v: t[0], n: t[2] }))),
      // 卡池的快捷篩選（常駐在搜尋框下）:開放中 / 即將開始 / 已結束 / 本期活動相關 / 全部
      gLiveChips: [['now', '開放中'], ['soon', '即將開始'], ['end', '已結束'], ['ev', '本期活動'], ['all', '全部']].map(([v, n]) => {
        const on = this.gLiveOf(s) === v, st = chip(on, 'var(--cta)');
        return Object.assign({ v, n, on }, st);
      }),
      gachaRows, gachaEmpty: gAll.length === 0 && !s.gachaErr && !(this._gachaLoading && !(s.gachas || []).length), gachaErr: s.gachaErr || '', gachaHasErr: !!s.gachaErr && !(s.gachas || []).length,   // 載入失敗、或還在載（按了重試之後）時不要寫成「沒有符合條件的卡池」
      gachaShow: (s.gachas || []).length > 0, gachaCount: !(s.gachas || []).length ? '' : ['共 ' + this.n(gAll.length) + ' 個卡池', '第 ' + gp + ' / ' + gPages + ' 頁'].join(' · '),   // 計數與分頁全站同一種寫法：「共 N 單位・第 x / y 頁」或「・顯示 1–48」
      gachaPageLabel: '第 ' + gp + ' / ' + gPages + ' 頁',
      gpFirst: gp <= 1, gpLast: gp >= gPages,
      // 「本期活動」只認有填伴生活動的卡池，生日池、有償池本來就沒有，先講清楚
      gachaEvNote: s.gLive === 'ev' ? '只列出有標伴生活動的卡池（生日池、有償池不算）' : '',
      gFiltered: !!(s.gq || s.gt || s.gu !== 'all' || (s.gLive && s.gLive !== 'now')),

      /* 歌曲 */
      sq: s.sq, ssort: s.ssort, songUnitChips, songSvChips, songRows,
      ...(this.sgVals && (s.page === 'songs' || s.songId) ? this.sgVals(s) : {}),   // 常用篩選、練習清單、歌曲詳情的同作曲家／同團（js/pg-songs.js）
      // 歌曲清單的難度／等級／定數篩選與曲名語言（跟 B30 共用偏好）；表頭 MA／AP 點了就依該欄排序
      sdfChips: [['all', '全部難度'], ['expert', 'EX'], ['master', 'MA'], ['append', 'APD']].map(([v, n]) => ({ v, n, on: String(s.sdf === v) })),
      slv0: s.slv0, slv1: s.slv1, sc0: s.sc0, sc1: s.sc1, songFiltOn: !!(s.sdf !== 'all' || s.slv0 || s.slv1 || s.sc0 || s.sc1 || s.smv || s.sor || s.sul || s.syr || s.sch),
      songZhChips: [['0', '日文原名'], ['1', '中文譯名']].map(([v, n]) => ({ v, n, on: String(s.songZh === (v === '1')) })),
      // 官方等級（含 +，日服新制）開關與說明：跟站上的「定數」（難易度表的小數）分開講清楚
      olvTg: this.SRV !== 'jp', olvOn: String(!!s.olv), olvNote: s.olv && this.SRV !== 'jp' ? '官方等級：日服 v7.2.0 起 MASTER／APPEND 等級可帶「+」（29 < 29+ < 30），並調整部分譜面的等級；台服尚未套用。等級範圍與搜尋都能打「29+」。「定數」是社群 AP 難易度表的小數（例 29.4），跟官方等級不同。' : '',
      lvIm: s.olv || this.SRV === 'jp' ? 'text' : 'numeric',
      maSortMark: s.ssort === 'master' ? '↓' : s.ssort === 'masterAsc' ? '↑' : '', apSortMark: s.ssort === 'append' ? '↓' : s.ssort === 'appendAsc' ? '↑' : '',
      maSortOn: String(/^master/.test(s.ssort)), apSortOn: String(/^append/.test(s.ssort)), songGrid: s.songView === 'grid', songList: s.songView !== 'grid', gridBtnBg: s.songView === 'grid' ? 'var(--sel-tint)' : 'transparent', gridBtnFg: s.songView === 'grid' ? 'var(--ink)' : 'var(--text-2)', gridBtnSh: s.songView === 'grid' ? 'inset 0 0 0 1px var(--sel-line)' : 'none', listBtnBg: s.songView !== 'grid' ? 'var(--sel-tint)' : 'transparent', listBtnFg: s.songView !== 'grid' ? 'var(--ink)' : 'var(--text-2)', listBtnSh: s.songView !== 'grid' ? 'inset 0 0 0 1px var(--sel-line)' : 'none',
      // 括號裡跟著篩選走（以前用全曲庫，選了 MMJ 還寫台服 660 首）
      songBuilt: this.builtTxt(s.songsBuilt),
      songCount: s.songs.length ? '共 ' + this.n(sAll.length) + ' 首' : '', songCountSv: s.songs.length && !s.mobile ? '（台服 ' + sAll.filter(x => !x.jp).length + '＋日服限定 ' + sAll.filter(x => x.jp).length + '）' : '',   // 頁數在列表底部的分頁
      songPageLabel: '第 ' + sp + ' / ' + sPages + ' 頁', spFirst: sp <= 1, spLast: sp >= sPages, songPager: sAll.length > sPer,
      songEmpty: !!s.songs.length && sAll.length === 0, songLg: s.songView !== 'grid' && !(s.songs.length && !sAll.length),
      songBusy: s.songLoad || (!s.songs.length && !s.songErr), songHasErr: !!s.songErr && !s.songLoad && !s.songs.length,
      songStatus: '載入歌曲資料庫…', songErrT: s.songErr,

      /* 排名 */
      rankTabs: [{ v: 'live', n: '即時排名' }, { v: 'border', n: '分段榜線' }]
        .concat(this.isWL() ? [{ v: 'wl', n: 'WL 個榜' }] : [])
        .concat([{ v: 'past', n: '歷代活動' }, { v: 'trend', n: '榜線趨勢' }])
        .map(t => Object.assign({}, t, seg(s.rankTab === t.v))),
      isLiveTab: s.rankTab === 'live' || s.rankTab === 'border', isWlTab: s.rankTab === 'wl', isBorderTab: s.rankTab === 'border',
      ...(s.page === 'rank' ? this.contribVals(s) : {}),
      isBoardTab: s.rankTab === 'live' || s.rankTab === 'border' || (s.rankTab === 'wl' && wlAvail),
      ...(() => {
        const chs = this.wlChapters();
        if (!chs.length) return { wlChips: [], wlRows: [], wlBorders: [], wlTitle: '', wlSub: '', wlEmpty: true, wlHasRows: false, wlHasBorders: false, wlRules: [], wlCkOn: false, wlCkMsg: '', wlCkRows: [], wlProjNote: '', wlSugOn: false, wlSugCards: [], wlSugNote: '', wlChartHas: false, wlChartOk: false, wlChartNo: false, wlTierChips: [] };
        const pick = chs.find(c => c.chapter === +s.wlCh) || chs.find(c => c.live) || chs[0];
        const md = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
        return {
          wlEmpty: false,
          wlChips: chs.map(c => {
            const on = c.chapter === pick.chapter, pct = c.done ? 100 : c.live && c.end > c.start ? Math.max(0, Math.min(100, Math.floor((Date.now() - c.start) / (c.end - c.start) * 100))) : 0;   // 章節時間進度（開始到結算）
            return { v: String(c.chapter), n: c.name, on, pw: pct + '%', pc: on ? 'rgba(0,0,0,.6)' : c.color, pl: '章節進度 ' + pct + '%',
              tag: c.live ? '進行中 ' + pct + '%' : c.done ? '已結束' : '未開始',
              bg: on ? c.color : 'var(--card-2)', fg: on ? '#111' : 'var(--text-2)',
              bd: c.live ? c.color : 'var(--border)',
              sh: on ? 'var(--sh-sm)' : 'none' };
          }),
          wlTitle: 'Chapter ' + pick.chapter + '　' + pick.name,
          wlSub: md(pick.start) + '～' + md(pick.end) + '　' + (pick.live ? '進行中' : pick.done ? '已結束' : '尚未開始')
                 + '　排名 ' + pick.ranks.length + ' 筆 · 榜線 ' + pick.borders.length + ' 段',
          wlHasRows: !!pick.ranks.length, wlHasBorders: !!pick.borders.length,
          wlRows: pick.ranks.slice(0, (s.mobile && !s.wlMoreR) ? 20 : 100).map(r => ({
            rank: '#' + r.rank, rankN: r.rank, name: r.name, score: this.n(r.score),
            last: r.lastScore != null ? this.n(r.lastScore) : '—',
            speed: r.speed1h != null ? this.short(r.speed1h, '/h') : '—',
            seen: r.lastPlayed ? this.ago(r.lastPlayed) : '—',
            uid: r.uid,
            // 手機:點列展開顯示桌機才有的欄位
            open: s.mobile && s.wlOpen === r.rank,
            detail: '上局 ' + (r.lastScore != null ? this.n(r.lastScore) : '—')
                  + '　1 小時均速 ' + (r.speed1h != null ? this.short(r.speed1h, '/h') : '—')
                  + '　最後 ' + (r.lastPlayed ? this.ago(r.lastPlayed) : '—')
          })),
          wlBorders: (() => {
            // 章節版預測終線:公用快照現在也存 WL 各章時序,量得到實測時速就用實測
            // (目前分數＋剩餘時數×實測速度),量不到才退回線性外推,兩種在卡片上分開標示。
            const now = Date.now();
            const frac = Math.max(0.02, Math.min(1, (now - pick.start) / (pick.end - pick.start || 1)));
            const leftH = Math.max(0, (pick.end - now) / 3600000);
            const bs = (s.mobile && !s.wlMoreB) ? pick.borders.slice(0, 6) : pick.borders;
            const useModel = !!(this._bmParams && typeof BorderModel !== 'undefined' && !pick.done && leftH > 0 && pick.start && pick.end);
            // 一段的預測：卡片與下面的走勢圖共用（_wlEst 只在這次繪製用）
            const est = this._wlEst = b => {
              const sp = this.wlSpeed(pick.chapter, b.rank);
              let projV = sp ? b.score + sp.rate * leftH : b.score / frac, tag = sp ? '實測' : '線性', lo = null, hi = null;
              if (useModel) {
                const m = this.bmPredict({ family: 'wl', spec: 'T' + b.rank, start: pick.start, end: pick.end, now, series: this.bmSeriesWl(pick.chapter, b.rank), score: b.score, prior: null, anchor: null });
                if (m && m.final >= b.score) { projV = m.final; tag = '模型'; lo = m.lo; hi = m.hi; }
              }
              return { sp, proj: projV, tag, lo, hi };
            };
            return bs.map(b => {
              const { sp, proj: projV, tag, lo, hi } = est(b), rng = lo != null ? this.short(lo) + '～' + this.short(hi) : '';
              return {
                rank: this.tier(b.rank), score: this.short(b.score), name: b.name,
                proj: pick.done ? '—' : this.short(projV), rng: pick.done ? '' : rng,
                projTag: pick.done ? '' : tag,
                projTagFg: tag === '模型' ? 'var(--cta)' : sp ? 'var(--accent-deep)' : 'var(--text-3)',
                projSub: pick.done ? '已結算' : '剩 ' + this.dur(leftH * 36e5)
              };
            });
          })(),
          wlProjNote: pick.done ? '' : ((this._bmParams && typeof BorderModel !== 'undefined') ? '標「模型」者＝回測過的預測模型（WL 章節 4 章留一法平均誤差 5.9%），小字是 P10～P90 區間；沒有本章時序時退回「實測」6 小時速度或「線性」外推。'
            : this.wlSpeed(pick.chapter, (pick.borders[0] || {}).rank)
            ? '標「實測」者＝目前分數＋剩餘時數×最近 6 小時的實際速度；標「線性」者是按已過進度等比外推，末段衝刺通常會被低估。'
            : '預測＝目前分數 ÷ 已過進度（線性外推）。章節僅 3 天，末段衝刺通常會高於此估。'),
          ...(() => {
            // WL 走勢圖:段位選擇沿用榜線分析那套 chips,圖本身重用 mkChart
            const rk = +s.wlTier || 100;
            const tiers = (this.wlSnap(pick.chapter) || {}).tiers || [];
            const wb = pick.live && pick.borders.find(b => b.rank === rk), we = wb && wb.score > 0 ? this._wlEst(wb) : null;
            const c = tiers.length ? this.wlChart(pick.chapter, rk, { span: [pick.start, pick.end, Date.now()], fc: we && { score: wb.score, at: +new Date(s.liveStaleAt || Date.now()), proj: we.proj, lo: we.lo, hi: we.hi } }) : null;
            const chips = tiers.map(t => {
              const on = t === rk, st = chip(on, 'var(--cta)');
              return Object.assign({ v: String(t), n: this.tier(t) }, st, { fg: on ? '#fff' : 'var(--text)' });
            });
            if (!c) return { wlChartOk: false, wlChartNo: true, wlChartHas: !!tiers.length, wlTierChips: chips,
              wlChartTitle: this.tier(rk) + ' 章節走勢', wlChartN: '尚無資料',
              wlFc: null, wlChartW: 640, wlChartH: 190, wlChartLine: '', wlChartArea: '', wlChartTicks: [],
              wlChartFirst: '—', wlChartLast: '—', wlChartGain: '—', wlChartPct: '', wlChartAxis: '',
              wlChartGHi: 0, wlChartGLo: 0, wlChartGX1: 0, wlChartGX2: 0,
              wlChartMsg: tiers.length ? '這一段還沒有足夠的時間軸資料（至少要 2 筆快照）。' : '本章尚未累積公用快照，開跑後就會有走勢圖。' };
            return { wlChartOk: true, wlChartNo: false, wlChartHas: true, wlTierChips: chips, wlFc: c,
              wlChartW: c.W, wlChartH: c.H, wlChartLine: c.line, wlChartArea: c.area,
              wlChartTicks: c.ticks, wlChartN: c.n + ' 筆 · 橫跨 ' + c.spanLabel,
              wlChartFirst: c.first, wlChartLast: c.last, wlChartGain: c.gain,
              wlChartPct: c.pct, wlChartAxis: c.axisNote, wlChartMsg: '',
              wlChartGHi: c.gHi, wlChartGLo: c.gLo, wlChartGX1: c.gX1, wlChartGX2: c.gX2,
              wlChartTitle: this.tier(rk) + ' 章節走勢' };
          })(),
          // 手機:預設只給前幾筆,點「顯示全部」再展開,避免一進頁就是一大坨
          wlBMore: s.mobile && !s.wlMoreB && pick.borders.length > 6,
          wlRMore: s.rankTab === 'wl' && s.mobile && !s.wlMoreR && pick.ranks.length > 20,
          wlRuleFold: s.mobile && !s.wlRuleOpen,
          wlRuleShow: !s.mobile || s.wlRuleOpen,
          wlRules: this.WL_RULES.map(([n, pts]) => ({ n, pts })),
          ...(() => {
            const ck = this.wlCheck(pick.character);
            if (!ck) return { wlCkOn: false, wlCkMsg: '到收集率頁勾選持有卡片後，這裡會檢查你能不能為本章湊出「四位同團＋五色屬性」。', wlCkRows: [], wlSugOn: false, wlSugCards: [], wlSugNote: '' };
            const sug = this.wlSuggest(pick.character);
            // cards-index ATTRS 順序:cool,happy,mysterious,cute,pure(屬性欄是索引不是字串)
            const ATTR_N = ['帥氣', '快樂', '神秘', '可愛', '純真'];
            const nOf = {}; (s.rateChars || []).forEach(x => { nOf[x[0]] = x[1]; });
            return {
              wlCkOn: true,
              wlCkMsg: '你持有的 ★4／生日卡共 ' + ck.total + ' 張，其中本章同團 ' + ck.unitCards + ' 張，'
                + (ck.attrHave >= 5 ? '五色屬性齊全 ✓' : ('目前 ' + ck.attrHave + ' 色，缺 ' + ck.missing.join('、'))),
              wlCkRows: ck.byAttr.map(a => ({ n: a.n, v: a.c + ' 張', fg: a.c ? 'var(--accent-deep)' : 'var(--bad)' })),
              wlSugOn: !!(sug && sug.team.length),
              wlSugCards: sug ? sug.team.map(c => ({
                id: c[0], img: this.cardImg(c[8], c[2]), name: c[7],
                chara: nOf[c[1]] || ('#' + c[1]),
                attrN: ATTR_N[c[3]] || '', attrIc: this.attrIc(c[3]),
                color: this.CHARA_COLOR[c[1]] || 'var(--accent)'
              })) : [],
              wlSugNote: sug ? ('同團 ' + sug.natives + ' 位 · ' + sug.colors + ' 色'
                + (sug.colors >= 5 ? '，五色齊 ✓'
                  : (sug.team.length < 5 ? '，持有卡湊不滿 5 個相異角色'
                    : '。上方檢查算的是「你的同團卡涵蓋幾色」，這裡是「實際排得出幾色」——一個角色只能上一張，某些顏色都集中在同一人身上時就湊不滿'))
                + '。僅按「四同團＋五色」規則挑選，非倍率最佳化。') : ''
            };
          })()
        };
      })(),
      isPastTab: s.rankTab === 'past',
      ...(() => {
        // 歷代 WL:/event/{id}/border 的 userWorldBloomChapterRankingBorders
        //         /event/{id}/top100 的 userWorldBloomChapterRankings
        const wb = (s.pastBrd && s.pastBrd.userWorldBloomChapterRankingBorders) || [];
        const wt = (s.pastTop && s.pastTop.userWorldBloomChapterRankings) || [];
        const lim = s.mobile && !s.pastMore ? 20 : 100;   // 手機先列 20 名，「顯示完整前百」再展開（跟 WL 個榜同一套）
        const board = (top, brd) => ({ pastTopMore: top.length > lim,
          pastTopRows: top.slice(0, lim).map((r, i) => ({ i, rank: '#' + r.rank, name: r.name, nmFg: r.name === this.RK_BLANK ? 'var(--text-3)' : 'var(--ink)', score: this.n(r.score),
            rankColor: r.rank === 1 ? this.txt('#eab308') : r.rank === 2 ? this.txt('#94a3b8') : r.rank === 3 ? this.txt('#e28743') : 'var(--ink)' })),
          pastBrdRows: brd.slice().sort((a, b) => a.rank - b.rank)
            .map(r => ({ rank: this.tier(r.rank), score: r.wait ? '等待官方公布' : this.n(r.score), name: r.snapAt ? '結算前快照' : r.name || '—' })) });
        const all = () => board(this.ranksOf(s.pastTop), this.bordersOf(s.pastBrd, true));
        if (!wb.length && !wt.length) return Object.assign({ pastWl: false, pastWlChips: [] }, all());
        const chs = [];
        const push = (cid, brd, top) => {
          let e = chs.find(x => x.cid === cid);
          if (!e) { e = { cid, brd: [], top: [] }; chs.push(e); }
          if (brd) e.brd = this.bordersOf({ borderRankings: brd });
          if (top) e.top = this.ranksOf({ rankings: top });
        };
        wb.forEach(c => push(c.gameCharacterId, c.borderRankings, null));
        wt.forEach(c => push(c.gameCharacterId, null, c.rankings));
        // 章節列最前面是「整期」（預設）：從榜線資料庫點整期榜進來時，先看到的就是剛才那個分數
        const pick = chs.find(c => c.cid === +s.pastWlCh);
        return Object.assign({ pastWl: true,
          pastWlChips: [{ cid: 0 }].concat(chs).map(c => { const on = c.cid === (pick ? pick.cid : 0);
            return { v: String(c.cid), n: c.cid ? this.chNameOf(c.cid) : '整期', on: on ? 'true' : 'false',
              bg: on ? (this.CHARA_COLOR[c.cid] || 'var(--cta)') : 'var(--card-2)',
              fg: on ? (c.cid ? '#111' : '#fff') : 'var(--text-2)' }; })
        }, pick ? board(pick.top, pick.brd) : all());
      })(), isTrendTab: s.rankTab === 'trend',
      /* 歷代活動 */
      evOptions: (s.evList || []).map(e => ({ v: String(e.id), n: '#' + e.id + ' ' + (e.name || '') })),
      pastEv: s.pastEv, pastQuery: s.pastQuery, pastBusy: s.pastLoad, pastErrMsg: s.pastErr, pastHasErr: !!s.pastErr,
      pastTitle: (() => { const e = (s.evList || []).find(x => String(x.id) === String(s.pastEv)); return e ? ('#' + e.id + ' ' + e.name) : '—'; })(),
      ...(() => { const e = (s.evList || []).find(x => String(x.id) === String(s.pastEv)), live = !!(e && new Date(e.aggregate_at || e.closed_at || 0).getTime() > Date.now());
        return { pastTopHead: live ? '目前前 100 名（未結算）' : '最終前 100 名', pastBrdHead: live ? '目前各段榜線（未結算）' : '最終各段榜線' }; })(),
      pastRange: (() => {
        const e = (s.evList || []).find(x => String(x.id) === String(s.pastEv)); if (!e) return '';
        const a = e.start_at ? this.md(new Date(e.start_at)) : '', b = (e.aggregate_at || e.closed_at) ? this.md(new Date(e.aggregate_at || e.closed_at)) : '';
        return a && b ? (a + '～' + b) : '';
      })(),
      pastBrdOrd: s.mobile ? '-1' : '0',   // 手機把各段榜線排在前百名單前面
      pastEmpty: !s.pastLoad && !this.ranksOf(s.pastTop).length && !this.bordersOf(s.pastBrd).length,
      /* 查不到資料時依期數說原因：最新一期是「還在整理」（附即時排名的連結），真的很早的期數才說來源沒收錄 */
      ...(() => {
        const list = s.evList || [], id = +s.pastEv, e = list.find(x => +x.id === id), t = Date.now();
        const lastDone = Math.max(0, ...list.filter(x => new Date(x.aggregate_at || x.closed_at || x.start_at).getTime() <= t).map(x => +x.id));
        const notYet = !!(e && e.start_at && new Date(e.start_at).getTime() > t), recent = !!e && !notYet && id >= lastDone;
        return { pastEmptyT: notYet ? '這一期還沒開始' : recent ? '結算資料整理中…' : '這一期沒有可查的排名資料',
          pastEmptyB: notYet ? '開始後這裡會顯示即時的前 100 名與榜線。' : recent ? '歷代資料要結算後幾個小時才會補上，最終前百請先看即時排名。'
            : id < lastDone - 30 ? '可能是太早的期數，資料來源沒有收錄。換一期試試。' : '資料來源暫時沒有這一期的資料，稍後再試或換一期。',
          pastEmptyLive: recent, pastLiveNote: s.pastLive ? '歷代資料還在整理，先顯示即時排名的最終資料（結算後幾個小時會換成歷代資料）。' : '' };
      })(),
      /* 榜線趨勢：名次階級 × 最近數期 */
      trendBusy: s.trendLoad, trendErrMsg: s.trendErr, trendHasErr: !!s.trendErr,
      trendProg: s.trendProg,
      trendNChips: [['12', '最近 12 期'], ['30', '最近 30 期'], ['60', '最近 60 期'], ['all', '第 1 期至今']]
        .map(([v, n]) => Object.assign({ v, n }, chip(String(s.trendN) === v, 'var(--cta)'),
          { fg: String(s.trendN) === v ? '#fff' : 'var(--text)' })),
      trendHead: (s.trend || []).map(x => ({ n: '#' + x.e.id })),
      trendRows: (() => {
        const t = s.trend || []; if (!t.length) return [];
        // 2 萬名以後的段位各期不同（台服近期是 4、6、8、10 萬，較早的期數有 3、5、15 萬；日服有 3、4、5 萬）：全部列入，下面再挑這幾期有的
        const TIERS = [100, 500, 1000, 2000, 5000, 10000, 20000, 30000, 40000, 50000, 60000, 80000, 100000, 150000];
        return TIERS.map(tier => {
          const cells = t.map(x => {
            const hit = x.rows.find(r => r.rank === tier);
            return hit ? hit.score : null;
          });
          if (cells[0] == null && cells.filter(v => v != null).length * 2 < cells.length) return null;   // 最新一期沒有、多數期數也沒有的段位整列不列
          const latest = cells[0], prev = cells[1];
          const diff = (latest != null && prev != null) ? latest - prev : null;
          return {
            tier: this.tier(tier),
            cells: cells.map(v => ({ v: v != null ? this.short(v) : '—' })),
            diff: diff == null ? '' : (diff >= 0 ? '▲ ' : '▼ ') + this.short(Math.abs(diff)),
            diffColor: diff == null ? 'var(--text-3)' : diff >= 0 ? 'var(--ok)' : 'var(--bad)'
          };
        }).filter(Boolean);
      })(),
      // 名次、與上期、各期：「與上期」緊接名次，不用滑到最右邊
      trendCols: '58px 86px repeat(' + Math.max(1, (s.trend || []).length) + ',minmax(78px,1fr))', trendMinW: 172 + Math.max(1, (s.trend || []).length) * 86 + 'px',
      rankRows, boardRows, rankBusy: s.liveLoad || (!boardRows.length && !s.liveLoad),
      rankStatus: (s.liveErr && navigator.onLine === false) ? '目前離線：顯示的是上次載入的排名' : (s.liveErr || (s.liveLoad ? '載入排名資料…' : '目前沒有排名資料')),
      rankGap: '12px', rankPad: s.mobile ? '12px' : '16px', rankAv: s.mobile ? '28px' : '34px',   // 手機把間距、內距、頭像都收一點，名字欄多出約 30px
      rankScoreLabel: s.rankTab === 'wl' ? '章節 P' : s.rankTab === 'live' ? '活動 P' : '分數',
      rankSpdLab: s.page === 'rank' && rankRows.some(r => r.spd),   // 手機分段榜線有時速小字時，表頭寫明口徑
      rankExtraLabel: '1 小時均速', rankNotBorder: s.rankTab !== 'border', rankActLeg: s.rankTab !== 'border' && this.SRV !== 'jp',
      rankMvNote: s.rankTab === 'live' && this.SRV !== 'jp' && this._rkMv ? '名次下的 ↑↓ 是跟追蹤器 1 小時前（{0}）的前百快照比；「新進」＝當時不在前 100 名。場均＝近 1 小時每場平均活動 P。'.replace('{0}', this.srvT(this._rkMv.at)) : '',
      rankJpNote: this.SRV === 'jp' && s.rankTab !== 'border' ? '日服追蹤器不提供近 1 小時場數與最後上分時間，日服模式不列這兩欄。頭像是玩家代表卡的角色；前排多半帶同一張強卡，所以頭像常常一樣。' : '',   // 分段榜線只有段位、玩家、分數三欄（以前多三欄永遠是「—」）
      /* 重新載入按鈕的載入回饋（模板不能寫三元，全部在這裡算好）。手動：轉圈＋暫停用；
         自動：只讓綠點換色、文字變「更新中」。prefers-reduced-motion 會把 spin 關掉，
         所以文字與透明度是必要的非動態回饋。 */
      refreshBusy: !!s.refreshing,
      refreshLabel: s.refreshing ? '載入中…' : '重新載入',
      refreshAnim: s.refreshing ? 'spin .8s linear infinite' : 'none',
      refreshOp: s.refreshing ? '.72' : '1',
      refreshCur: s.refreshing ? 'wait' : 'pointer',
      autoDotBg: (s.autoSync || s.refreshing) ? 'var(--accent)' : '#34c77b',
      autoLabel: (s.autoSync || s.refreshing) ? '更新中' : !liveEnded ? '每 60 秒自動更新' : s.borders && s.borders._settle ? '已結算 · 每 60 秒檢查官方終線' : '已結算 · 最終排名',
      /* 結算後：即時排名標明是最終前百；分段榜線在官方終線公布前標出用的是哪一筆快照 */
      rankSettleNote: !liveEnded ? '' : s.rankTab === 'live' ? '已結算 · 這是最終前 100 名（{0} 結算）'.replace('{0}', this.srvTL(endMs, 1))
        : !(s.rankTab === 'border' && s.borders && s.borders._settle) ? '' : s.borders._settle < 0 ? '結算前的快照還沒載到，官方終線公布後更新'
        : (annMs && annMs > now ? '結算前最後快照（{0}），官方終線 {1} 公布後更新' : '結算前最後快照（{0}），官方終線公布後更新').replace('{0}', this.srvTL(s.borders._settle, 1)).replace('{1}', annMs ? this.srvTL(annMs, 1) : ''),
      rankAutoOn: s.rankTab === 'live' || s.rankTab === 'border' || s.rankTab === 'wl',   // 歷代與趨勢分頁不會自動更新，不顯示

      onHzRetry: () => { this.hzLoad().catch(() => {}); },   // Haruki 專區程式沒載到時頁面上的「重試」
      onHkGuide: () => { if (this.state.hzReady && this.hzSetTab) this.hzSetTab('help', 'guide'); else this.setState({ hzTabReq: 'help', hzTabReqSub: 'guide' }); this.go('haruki'); },
      onHkZone: () => this.go('haruki'),
      epq: s.epq, songKey: s.songKey,
  epCount: (s.epSongs || []).length,

      tq: s.tq, tutDoc: s.tutDoc, tutRows, tutProg: tScope.length ? '已看完 {0} / {1} 則'.replace('{0}', tRead).replace('{1}', tScope.length) : '', tutProgW: (tScope.length ? Math.round(tRead / tScope.length * 100) : 0) + '%', tutEmpty: tutAll.length === 0 && !!(s.tutQA || []).length, tutEmptyT: tutAllN ? '這個分類沒有結果' : '找不到符合的教學條目', tutEmptyS: tutAllN ? '' : '換個關鍵字再搜尋。', tutAllN, tutAllT: '全部分類有 {0} 則'.replace('{0}', tutAllN), tutListMin: (s.tutQA || []).length ? '0' : '80vh', tutMoreBtn, tutMoreN,
      tutCount: (s.tutQA || []).length ? '顯示 ' + this.n(Math.min(tutCap, tutAll.length)) + '／' + this.n(tutAll.length) + ' 則' : '載入教學資料…',
      tutCats: [{ v: 'all', n: '全部', dot: 'var(--rainbow)', count: (s.tutQA || []).length }]
        .concat((s.tutCats || []).map(c => ({ v: c.id, n: c.name, dot: c.c, count: (s.tutQA || []).filter(x => x.cat === c.id).length })))
        .map(c => {
          const on = s.tcat === c.v;   // 選中：淡底＋主色框，分類色留在圓點
          return Object.assign({}, c, chip(on), { on }, on ? { bg: 'var(--sel-tint)', bd: 'var(--sel-line)', fg: 'var(--ink)' } : { fg: 'var(--text)' });
        }),
      // 曲庫首數改成實算的:這份資料從現在起每天由排程重建,寫死的數字一定會過期
      songLibCount: (s.epSongs || []).length,

      gcTargets: [
        { v: '0.004', n: '指定 PU ★4（0.4%）' }, { v: '0.03', n: '任一 ★4 · 一般池（3%）' },
        { v: '0.06', n: '任一 ★4 · Fes 池（6%）' }, { v: '0.03b', n: '生日限定卡（3%）' },
        { v: '0.002', n: '自選二段卡 · WL 支援池（0.2%）' }
      ].map(t => Object.assign({}, t, chip(s.gcT === t.v))),

      /* 資源 */
      resGroups: [
        { label: '官方資源', items: [
          { name: 'Project SEKAI 台服官網', url: 'https://www.tw-pjsekai.com/', sub: '台灣官方網站' },
          { name: '@pjsekai_tw', url: 'https://twitter.com/pjsekai_tw', sub: '官方 Twitter/X' },
          { name: 'Facebook 粉絲頁', url: 'https://www.facebook.com/pjsekaitw', sub: '官方 Facebook' },
          { name: '日服官網', url: 'https://pjsekai.sega.jp/', sub: '日本官方（先行資訊）' }
        ]},
        { label: '資訊站', items: [
          { name: 'Sekai.best', url: 'https://sekai.best/', sub: '英文綜合資料庫（卡牌、活動、歌曲）' },
          { name: 'pjsk.moe', url: 'https://pjsk.moe/zh-tw/', sub: '繁中全功能站（圖鑑、profile、劇情）' },
          { name: 'HiSekai（台服）', url: 'https://hisekai.org/tw', sub: '台服即時排名、歷史數據' },
          { name: 'Haruki 友情連結', url: 'https://haruki.seiunx.com/friend-links', sub: '台服工具／社群友站集合' },
          { name: 'Sekai.best 抽卡模擬', url: 'https://sekai.best/gacha', sub: '英文 · 日服卡池' }
        ]},
        { label: '日服資源', items: this.JP_RES.flatMap(g => g[1]).filter(x => /sekai\.best\/eventtracker|3-3\.dev\/pjsk-predict|pjsekai\.moe|twy\.name|spica\.wiki|game8|proseka-trainer|pjsekai\.sega\.jp\/news/.test(x[1])).map(x => ({ name: x[0], url: x[1], sub: x[2] }))
          .concat([{ name: '更多日服資源 →', url: 'app.html?page=jpnow', sub: '日服現況頁底部有完整清單（官方、資料庫、Wiki、榜線、工具）' }]) },
        { label: '討論社群', items: [
          { name: 'PTT ProjectSekai', url: 'https://www.ptt.cc/bbs/ProjectSekai/index.html', sub: '批踢踢專板' },
          { name: '巴哈姆特哈啦板', url: 'https://forum.gamer.com.tw/B.php?bsn=36276', sub: '台灣討論板' },
          { name: 'r/ProjectSekai', url: 'https://www.reddit.com/r/ProjectSekai/', sub: '國際社群' },
          { name: 'Discord 世界計畫', url: 'https://discord.gg/pjsekai', sub: '中文伺服器' }
        ]},
        { label: 'Wiki 百科', items: [
          { name: 'プロセカ攻略 wiki', url: 'https://pjsekai.com/', sub: '日文' },
          { name: 'Gamerch Wiki', url: 'https://gamerch.com/pjsekai/', sub: '日文' },
          { name: 'Fandom Wiki', url: 'https://projectsekai.fandom.com/', sub: '英文' },
          { name: 'Sekaipedia', url: 'https://www.sekaipedia.org/', sub: '英文' }
        ]},
        { label: '社群資料表', items: [
          { name: '台服全榜線紀錄', url: 'https://docs.google.com/spreadsheets/d/1GrB74wgDgJyRe_lNKpwWHjXrnCYOZP9M8L9uuQHJafA/edit?usp=sharing', sub: 'good果汁 · 歷期榜線＋活動一覽＋各期排行（原表篩選器需電腦版）' },
          { name: '台服 WL 榜線紀錄', url: 'https://docs.google.com/spreadsheets/d/15P85CdYfmFh58iJxgOkS4ZvyrJ7SGPf6IIRA2AEh-ts/edit?usp=sharing', sub: 'good果汁 · WL 各章榜線，附角色配色與排行' },
          { name: '控分表', url: 'https://docs.google.com/spreadsheets/d/1MPU418le2nOZP0JN_HLeRrCLtpJtKkqu/edit?usp=drive_link', sub: 'good果汁 · 各曲控分基準' },
          { name: 'WL 交換所規劃表', url: 'https://docs.google.com/spreadsheets/d/1V00MxDxbL0QyMD-5hha92Q2w9ZfTHzPMW-aeKI493Bk/edit?usp=drive_link', sub: 'good果汁 · World Link 交換所資源規劃' }
        ]},
        { label: '本站工具', items: [
          { name: '存石規劃', url: '?page=plan', sub: '未來一年每一池的 PU 卡與你的持卡對照，水晶收支推算到每池能存幾抽，勾想抽的池看會不會不夠' },
          { name: '帳號分析', url: '?page=profile', sub: '玩家 ID 一填：綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料，兩帳號並排比較' },
          { name: '豆森工作室', url: '?page=mystudio', sub: '圖片轉彩色方塊像素畫：材料、步驟、設計圖、建造播放；家具擺設模擬、生日看板' },
          { name: '名片拼圖', url: '?page=namecard', sub: '上傳圖片，自動拆成自訂名片能用的圖形與拼圖步驟' },
          { name: '摸魚表', url: 'ep-calc', sub: '活動 P 查詢：每首歌該打哪個難度、每小時 P、最輕鬆又幾乎不虧 P 的選擇' },
          { name: 'Live2D 檢視器', url: 'live2d', sub: '角色各套服裝的 Live2D 模型：視線跟隨、物理擺動、存成 PNG' },
          { name: '素材瀏覽器', url: 'assets', sub: '遊戲素材完整目錄：瀏覽資料夾、搜尋檔名、直接預覽圖片音樂影片' },
          { name: 'SEKAI 星圖', url: 'starmap.html', sub: '全曲庫化成星空：BPM／定數／年代投影、作曲者星座' },
          { name: '衝榜劇場', url: 'theater.html', sub: '前百名的每一場：每 15 秒一次的逐場紀錄、脈動牆與節奏熱圖' },
          { name: 'SEKAI 聲紋', url: 'soundprint.html', sub: '每一首歌的傅立葉肖像：極座標聲紋、頻譜、結構、調性與速度推算' },
          { name: '迴響之境 ECHOES', url: 'echoes.html', sub: '抽象網頁冒險：踩拍前進、調音鍛造、和弦強化、危機記者會' },
          { name: 'EP 計算器', url: 'ep-calculator.html', sub: '獨立版：EP／控分／排行' },
          { name: 'Android App', url: '?page=android', sub: '裝成手機 App：全螢幕、長按圖示直達活動／圖鑑／工具、通知與離線瀏覽' },
          { name: 'Mac App', url: '?page=mac', sub: '裝成 Mac 原生 App：選單列快捷鍵、關視窗音樂照播、Dock 直達待機畫面' },
          { name: '教學大全', url: '?page=tut', sub: '第一週新手入門、養成、車隊、衝榜與音遊練習問答' },
          { name: '菜根機器人展示', url: 'botdemo.html', sub: 'Discord 報班、班表渲染、網頁、Google 試算表同步、共跑、提醒簽到：一分半看完，配樂隨機一首箱曲、可分享' },
          { name: '說明書', url: 'manual.html', sub: '網站使用手冊、排班系統、語音功能與排班論文：可搜尋、跳章節、下載 PDF' },
          { name: '經典長頁版', url: 'index.html', sub: '完整 23 區塊單頁' },
          { name: '抽卡模擬器', url: '?page=gachasim', sub: '本站抽卡模擬：台服／日服卡池、保底與機率' }   // 以前連到 sekai.best，本站明明有自己的
        ]}
      ].map(g => Object.assign({}, g, { items: g.items.map(it => {
        // 站內頁（?page=…）在原分頁切換，不開新分頁；外部網站才開新分頁並標 ↗︎
        const m = /^\??(?:app\.html)?\?page=([a-z0-9_]+)$/.exec(it.url || '');
        return Object.assign({}, it, m ? { p: m[1], tgt: '_self', arrow: ' →' } : { p: '', tgt: '_blank', arrow: ' ↗︎' });
      }) })),
      // 通用複製鈕（Discord 帳號、SHA-256）：等 Promise 結果再說成功或失敗
      onCopyText: e => { const t = e.currentTarget.dataset.copy || ''; if (!t) return;
        try { navigator.clipboard.writeText(t).then(() => this._toast('已複製'), () => this._toast('複製失敗，請長按文字手動選取')); } catch (er) { this._toast('複製失敗，請長按文字手動選取'); } },
      onResGo: e => { const p = e.currentTarget.dataset.p; if (!p || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); this.go(p); },

      /* 指令面板 */
      cmdq: s.cmdq,
      cmdResults: cmdResults.map((r, i) => ({
        i, tag: r.tag === '前往' ? '' : r.tag, tagBg: r.tagBg, tagFg: r.tagFg, main: r.main, sub: r.sub, th: r.th || '', cls: r.th ? 'cmdk-row cmdk-thr' : 'cmdk-row', nw: !!(this.discNewNames && this.discNewNames()[r.main]), sel: i === s.cmdi ? 'true' : 'false',
        bg: i === s.cmdi ? 'color-mix(in oklab,var(--accent) 8%,transparent)' : 'transparent'
      })),
      cmdEmpty: cmdResults.length === 0, cmdActive: cmdResults.length ? 'cmdk-o' + (s.cmdi || 0) : '',
      cmdAskOn: !!String(s.cmdq || '').trim(), cmdAskLabel: '用快速回答查「' + String(s.cmdq || '').trim().slice(0, 30) + '」',
      cmdPh: s.mobile ? '搜尋功能、歌曲、角色…' : '搜尋功能、歌曲、角色、活動、設定，或玩家說法（例：摸魚、T100、深色）',
      cmdTry: ['摸魚', 'T100', '生日', '卡池'],
      homeSearchPh: '搜尋功能、歌曲、角色',   // 首頁、側欄同一句（英文只寫 Search，窄螢幕才不會被截斷）
      cmdRef: el => { if (!el) return; const fresh = this._cmdEl !== el; this._cmdEl = el; if (fresh && this.state.cmdk) setTimeout(() => { if (this.state.cmdk && document.activeElement !== el) el.focus(); }, 0); },   // 面板模板（templates/m-cmdk.html）第一次打開才到：長出來就聚焦

      /* 事件 */
      onGo: e => { if (!this._navClick(e)) return; const p = e.currentTarget.dataset.p; if (p) this.go(p); },
      // 詳情面板在所有表格下方：點了把面板捲進畫面（下方小表點了不會被往下推），關閉時捲回原本那格
      onSmPick: e => { const k = e.currentTarget.dataset.k || '', open = this.state.smPick !== k; this.setState({ smPick: open ? k : '' }, () => { const el = open && document.getElementById('smDetail'); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }); },
      onSmIsvSl: e => { const v = +e.currentTarget.dataset.v || 4; this.setState({ smIsvSl: Math.max(1, Math.min(4, v)) }); },
      onSmSide: e => this.setState({ smSide: e.currentTarget.dataset.v || 'tw' }),
      onSmIsvRetry: () => { this._isvP = null; if (!this.isvLoad) this._isvMod = null; this.setState({ isvErr: 0 }, () => { if (this.isvLoad) this.isvLoad(); else this._isvKick(); }); },
      onSmClose: () => { const k = this.state.smPick; this.setState({ smPick: '' }, () => { const c = k && document.querySelector('.sm-cell[data-k="' + k + '"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); } }); },
      onSmReload: () => this.setState({ dbErr: '', skillTable: null }, () => this.loadSkillTable()),
      onStarEgg: () => this.openStarmap(true),   // 首頁右上角那顆會閃的小星（彩蛋）
      /* 私車排班 */
      onCarGuildToggle: () => this.setState({ carGuildOpen: !this.state.carGuildOpen, carPop: null }),
      onCarGNameEdit: () => { const gd = this.carGuild && this.carGuild(); this.setState({ carGNameOpen: !this.state.carGNameOpen, carGNameVal: gd && gd.name_set ? String(gd.name || '') : '', carGNameErr: '', carGuildOpen: false, carPop: null }); },
      onCarGNameInput: e => this.setState({ carGNameVal: e.target.value }),
      onCarGNameKey: e => { if (e.key === 'Enter' && this.carGNameSave) { e.preventDefault(); this.carGNameSave(); } },
      onCarGNameSave: () => { if (this.carGNameSave) this.carGNameSave(); },
      onCarGNameCancel: () => this.setState({ carGNameOpen: false, carGNameErr: '' }),
      onCarGuildPick: e => { const v = String(e.currentTarget.dataset.v || ''); if (!v || v === String(this.state.g)) { this.setState({ carGuildOpen: false }); return; } this.setState({ g: v, carAs: '', carGuildOpen: false, carStates: {}, carStErr: {}, carSec: {}, carDate: '', carPop: null, carTags: null, carMembers: null, carTagMgr: false }); setTimeout(() => { this.carLoadStates(); this.carLoadSec(this.state.carTab); }, 0); },   // carAs（站長代管）只對當初那個伺服器有效，換車隊就清掉，免得後端回 bad_as
      onCarTab: e => { const v = String(e.currentTarget.dataset.v || 'sched'); this.setState({ carTab: v, carPop: null, carTagMgr: false, carGuildOpen: false, carAMsg: '' }); setTimeout(() => this.carLoadSec(v), 0); },
      onCarNo: e => { const no = +e.currentTarget.dataset.v; if (!no) return; if (e.currentTarget.closest('.car-alts')) this._carAltFocus(); this.setState({ car: no, carPop: null, carTagMgr: false, carAMsg: '' }); if (!(this.state.carStates || {})[no]) this.carLoadStates(no); this.carLoadTags(no); setTimeout(() => this.carLoadSec(this.state.carTab), 0); },
      onCarView: e => this.setState({ carView: e.currentTarget.dataset.v === 'board' ? 'board' : 'table', carPop: null }),
      // 選今天就不記日期（網址才不會每個都帶 carDate）；_carDateSel＝這次進頁自己點過日期，跨日清單（昨天的日期）才不會被 carDayOf 當成過期連結
      onCarDate: e => { const v = e.currentTarget.dataset.v || '', st = this.carAState && this.carAState(); this._carDateSel = 1; this.setState({ carDate: st && v === st.today ? '' : v, carPop: null, carAMsg: '' }); },
      // 回到現在：切回今天，把「現在」那一列捲進畫面
      onCarNow: () => { this.setState({ carDate: '', carPop: null }); this._carGoRow('', '', '.car-now'); },
      onCarMoreTgl: () => this.setState(st => ({ carMoreOpen: !st.carMoreOpen, carGuildOpen: false })),
      // 登入卡「先看看班表長怎樣」：捲到本頁的範例班表並展開（卡片由 js/race.js 進頁後才畫，還沒好就等一下）
      onCarSample: () => { let n = 0; const go = () => { const c = document.querySelector('[data-rc="sample"]');
        if (!c) { if (n++ < 25) setTimeout(go, 200); return; }
        const b = c.querySelector('[data-a="show"]'); if (b && b.getAttribute('aria-expanded') === 'false') b.click();
        const hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 58;
        window.scrollTo({ top: c.getBoundingClientRect().top + window.scrollY - hh - 12, behavior: 'smooth' }); }; go(); },
      onCarNoteTgl: () => this.setState(st => ({ carNoteOpen: !st.carNoteOpen })),
      // 手機捷徑列：跳到下面的卡片（排班工具先切到對應的工具），游標放進第一個欄位
      onCarJump: e => { const v = e.currentTarget.dataset.v, tool = v === 'run' || v === 'proxy'; if (tool) this.setState({ carATool: v });
        setTimeout(() => { const c = document.querySelector('[data-car-guide="' + (tool ? 'tools' : v) + '"]'); if (!c) return; c.scrollIntoView({ block: 'start', behavior: 'smooth' });
          const f = c.querySelector(tool ? '.car-in' : 'input.car-in,button'); if (f) f.focus({ preventScroll: true }); }, 80); },
      // 我的班／我的下一班：切到那一車那一天，捲到那個時段
      onCarMineGo: e => { const d = e.currentTarget.dataset, no = +d.no, st = this.carAState && this.carAState(); if (!no) return;
        this._carDateSel = 1; this.setState({ car: no, carTab: 'sched', carDate: st && d.d === st.today ? '' : d.d, carPop: null, carTagMgr: false });
        if (!(this.state.carStates || {})[no]) this.carLoadStates(no); this._carGoRow(d.h, d.d); },
      // 時段欄按 Enter＝送出（開班／代報班／我要報班；整段處理的第一顆是清空，不綁）。輸入法選字中、送出中不算
      onCarARKey: e => { if (e.key !== 'Enter' || e.isComposing || this.state.carABusy || this.state.carActBusy) return; e.preventDefault();
        const a = e.currentTarget.dataset.act; if (a === 'run') this.carARun('mark'); else if (a === 'proxy') this.carAProxy('add'); else this.carASelf('add'); },
      carNoteOpen: s.carNoteOpen ? 'true' : 'false', carNoteOpen1: s.carNoteOpen ? '1' : '', carNoteArrow: s.carNoteOpen ? '▴' : '▾',
      // 手機上收起來的「車隊設定」那一行：寫出目前的模式與跑者自行報跑的狀態（收著也看得到現在是什麼）
      carGsetTxt: (() => { const st = s.page === 'car' && this.carAState ? this.carAState() : null; return !st ? '' : !st.team_mode ? '私車模式' : typeof st.runner_self_signup !== 'boolean' ? '車隊模式' : st.runner_self_signup ? '車隊模式 · 跑者自行報跑：開' : '車隊模式 · 跑者自行報跑：關'; })(),
      carAMsg: s.carAMsg || '', carAMsgBad: s.carAMsgBad || '', carActBusyA: s.carActBusy || s.carABusy ? 'true' : 'false',
      carUpd: s.carStAt ? new Date(s.carStAt).toTimeString().slice(0, 5) : '',
      onCarReload: () => { this.setState({ carPop: null }); this.carLoad(); },
      onCarLinkExit: () => { if (this.carLinkExit) this.carLinkExit(); },   // QQ 個人連結模式 → 改用網站帳號（js/car.js）
      /* 設定引導（聚光燈逐步導覽；本體在 js/car.js 的 carGuide*） */
      onCarGuideOpen: () => { if (typeof this.carGuideOpen === 'function') this.carGuideOpen(); },
      onCarGuideNext: () => { const g = this.state.carGuide; if (g) this.carGuideGo(g.step + 1, 1); },
      onCarGuidePrev: () => { const g = this.state.carGuide; if (g) this.carGuideGo(g.step - 1, -1); },
      onCarGuideClose: () => { if (this.carGuideClose) this.carGuideClose(false); },
      onCarGuideHide: () => { if (this.carGuideClose) this.carGuideClose(true); },
      onCarSeat: e => this.carOpenPop('seat', e.currentTarget),
      onCarTag: e => { e.stopPropagation(); this.carOpenPop('tag', e.currentTarget); },
      onCarAddTag: e => { e.stopPropagation(); this.carOpenPop('addtag', e.currentTarget); },
      onCarEmpty: e => this.carOpenPop('empty', e.currentTarget),
      onCarPopClose: () => this.setState({ carPop: null }),
      onCarPopTag: e => { const d = e.currentTarget.dataset, p = this.state.carPop; if (p) this.setState({ carPop: Object.assign({}, p, { kind: 'tag', ti: +d.i }) }); },
      onCarPopAdd: () => { const p = this.state.carPop; if (p) this.setState({ carPop: Object.assign({}, p, { kind: 'addtag' }), carTagSel: '', carTagScope: 'shift', carTagDetail: '', carTagUntil: '' }); },
      onCarSign: e => { const d = e.currentTarget.dataset; this._carBack(this.carSign(d.d, d.h, d.act, d.role), d.act === 'add'); },
      onCarPlace: () => this._carBack(this.carPlace()),
      onCarPlaceHold: () => this._carBack(this.carPlaceHold()),
      onCarPickKey: e => { if (e.key === 'Enter') { e.preventDefault(); this._carBack(this.carPlace()); } },
      onCarClear: () => this._carBack(this.carClearSeat()),
      onCarTagDel: () => this.carTagDel(),
      onCarTagPut: () => this.carTagPut(),
      onCarTagSel: e => this.setState({ carTagSel: e.currentTarget.dataset.id || '' }),
      onCarTagScope: e => this.setState({ carTagScope: e.currentTarget.dataset.v === 'member' ? 'member' : 'shift' }),
      onCarOpen: () => this.carSetOpen(),
      onCarMode: e => this.carSetMode(e.currentTarget.dataset.v === 'team'),
      onCarRunSelfAdm: e => this.carSetRunSelf(e.currentTarget.dataset.v === '1'),
      onCarRunSelfRow: e => this.carRunSelfRow(e.currentTarget),
      onCarRsMode: e => this.setState({ carRsMode: String(e.currentTarget.dataset.v || '') }),
      onCarRunSelfTool: () => this.carRunSelfTool(),
      onCarRunSelfKey: e => { if (e.key === 'Enter') this.carRunSelfTool(); },
      onCarLockDay: e => { const st = (this.state.carStates || {})[this.carNo()], day = this.carDayOf(st, this.state.carDate); const v = e.currentTarget.dataset.v === '1';
        if (!day) return; if (v && !window.confirm('鎖定這一天的全部時段？鎖班後成員不能再自己報班。')) return; this.carLock((day.rows || []).map(r => r.hour), v); },
      onCarLockRow: e => { const d = e.currentTarget.dataset; this.carLock([d.h], d.v === '1'); },
      onCarTagMgr: () => this.setState(st => ({ carTagMgr: !st.carTagMgr, carTmForm: false, carTmId: '', carPop: null })),
      onCarTmPick: e => this.carTmEdit(e.currentTarget.dataset.id),
      onCarTmNew: () => this.carTmEdit(''),
      onCarTmColor: e => this.setState({ carTmColor: e.currentTarget.dataset.v }),
      onCarTmSave: () => this.carTmSave(),
      onCarTmDel: () => this.carTmDel(),
      onCarTmCancel: () => this.setState({ carTmForm: false, carTmId: '' }),
      onCarDragStart: e => { const d = e.currentTarget.dataset; if (!d.nm) return; this._carDrag = { nm: d.nm, h: d.h || '', pos: d.pos || '', d: d.d || '' };
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', d.nm); } catch (er) {} },
      onCarDragEnd: () => { this._carDrag = null; try { document.querySelectorAll('.car-over').forEach(x => x.classList.remove('car-over')); } catch (er) {} },
      onCarDragOver: e => { if (!this._carDrag) return; e.preventDefault(); try { e.currentTarget.classList.add('car-over'); } catch (er) {} },
      onCarDragLeave: e => { try { e.currentTarget.classList.remove('car-over'); } catch (er) {} },
      onCarDrop: e => { e.preventDefault(); const d = e.currentTarget.dataset; try { e.currentTarget.classList.remove('car-over'); } catch (er) {}
        this.carDrop({ h: d.h || '', pos: d.pos || '', nm: d.nm || '', d: d.d || '', zone: d.zone || '' }); },
      /* 登入卡與帳號密碼 */
      onLgMode: e => this.setState({ lgMode: e.currentTarget.dataset.v || 'login', lgMsg: '' }),
      onLgLogin: () => this.lgLogin(),
      onLgSubmit: e => { e.preventDefault && e.preventDefault(); const m = this.state.lgMode || 'login'; if (m === 'login') this.lgLogin(); else if (m === 'qqreg') this.qqStart('register'); else this.qqStart('reset'); },
      onLgRetry: () => { this.setState({ meErr: '' }); this.loadMe(); },
      onLgKey: e => { if (e.key === 'Enter') { e.preventDefault(); const m = this.state.lgMode || 'login'; if (m === 'login') this.lgLogin(); else if (m === 'qqreg') this.qqStart('register'); else this.qqStart('reset'); } },
      onLgQQReg: () => this.qqStart('register'),
      onLgReset: () => this.qqStart('reset'),
      onQQLink: () => this.qqStart('link'),
      onQQClose: () => { clearTimeout(this._qqT); this._qqReg = null; this.setState({ lgQQ: null }); },
      onQQRetry: () => {
        const q = this.state.lgQQ; if (!q || this.state.lgBusy) return;
        clearTimeout(this._qqT);
        // 帳號名被搶走時重拿同一個帳號名一定失敗：關掉視窗、把密碼放回去，讓使用者換帳號名
        if (q.purpose === 'register' && q.reason === 'username_taken') {
          const back = this._qqReg; this._qqReg = null;
          this.setState(Object.assign({ lgQQ: null, lgMode: 'qqreg', lgMsg: q.msg || '這個帳號名已被使用，請換一個。' }, back ? { lgPass: back.p } : {}));
          return;
        }
        this.setState({ lgQQ: null }); this.qqStart(q.purpose, true);
      },
      onQQCopy: () => { const q = this.state.lgQQ; if (!q) return; try { navigator.clipboard.writeText('/网页 ' + q.code).then(() => this._toast('已複製'), () => this._toast('無法複製，請手動輸入')); } catch (er) { this._toast('無法複製，請手動輸入'); } },
      onQQResetDone: () => this.lgResetFinish(),
      onPwSet: () => this.pwSet(),
      onQQUnlink: async e => {
        const g = e.currentTarget.dataset.g; if (!g || !window.confirm('解除這個 QQ 群的身分綁定？解除後就看不到那個 QQ 車隊的班表。')) return;
        try { await this.api('/api/qq/unlink', { method: 'POST', body: { g }, timeout: 20000 }); this.setState({ pwMsg: '已解除 QQ 綁定，其他裝置已登出（這個瀏覽器維持登入）' }); await this.loadMe(); }
        catch (er) { this.setState({ pwMsg: this._authErr(er) }); }
      },
      /* 圖片載入失敗的統一處理。dc-runtime 把 on* 屬性一律當 React 事件 prop，
         inline 字串會在事件觸發時炸 React #231（Expected onError listener to be a function），
         所以只能綁函式。data-fb 指定失敗後怎麼收：none／hidden／opacity。
         素材在 jp 桶 404 的（台服獨佔曲封面）先換 tc 桶再試一次，兩邊都沒有才收。 */
      onImgErr: e => {
        const im = e && e.currentTarget; if (!im) return;
        // 有 srcset（卡片格的高解析度版）：先拿掉，載不到的是高解析度版就退回 src 的縮圖；縮圖本身也壞才照下面的鏡像規則
        if (im.getAttribute('srcset')) { const hi = !!im.currentSrc && im.currentSrc !== im.src; im.removeAttribute('srcset'); if (hi) return; }
        if (!im.getAttribute('src')) return;   // 封面還沒決定時 src 是空字串也會觸發 error，這時不能把圖藏起來（之後 src 補上就顯示不出來）
        // js/sb-fallback.js 正在換鏡像（data-sb-fb＝原網址）：讓它換完；兩層鏡像都沒有（sb-miss）才在這裡照 data-fb 淡化／隱藏
        const viaMirror = !!im.dataset.sbFb && !im.classList.contains('sb-miss');
        if (viaMirror) return;
        if (im.dataset.sbFb) {
          /* 兩層鏡像都沒有：原網址換另一個伺服器的桶再從頭試一次（台服獨有的服裝縮圖只在台服桶、少數剛上的只在日服桶），兩邊都沒有才收 */
          const o = im.dataset.sbFb;
          if (!im.dataset.a && /sekai-(jp|tc)-assets/.test(o)) { im.dataset.a = '1'; im.removeAttribute('data-sb-fb'); im.classList.remove('sb-miss'); im.src = o.replace(/sekai-(jp|tc)-assets/, (m, k) => 'sekai-' + (k === 'jp' ? 'tc' : 'jp') + '-assets'); return; }
          im.dataset.a = '1';
        }
        if (!im.dataset.a && /sekai-jp-assets/.test(im.src || '')) { im.dataset.a = '1'; im.src = im.src.replace('sekai-jp-assets', 'sekai-tc-assets'); return; }
        // 反過來也一樣：一格漫畫先抓台服翻譯版，台服桶沒有的就退回日服原版
        if (!im.dataset.a && /sekai-tc-assets/.test(im.src || '')) { im.dataset.a = '1'; im.src = im.src.replace('sekai-tc-assets', 'sekai-jp-assets'); return; }
        // data-alt：原圖載不到時先退回替代圖（例：卡片詳情的大圖退回縮圖），替代圖也失敗才照 data-fb 處理
        if (im.dataset.alt && im.dataset.altTried !== '1' && im.src !== im.dataset.alt) { im.dataset.altTried = '1'; im.src = im.dataset.alt; return; }
        if (im.dataset.cos && this.cosMiss) this.cosMiss(+im.dataset.cos);   // 服裝縮圖兩層鏡像都沒有：記下來，下次排到最後
        const fb = im.dataset.fb || 'none';
        // 統一佔位圖（js/sb-fallback.js）：hidden／opacity 兩種都換成同一張；父層有首字（.fb-ini）或「無縮圖」字樣（.cos-na）的照舊用那個
        if ((fb === 'hidden' || fb === 'opacity') && window.__imgPh && !(im.parentElement && im.parentElement.querySelector(':scope>.fb-ini,:scope>.cos-na'))) { window.__imgPh(im); return; }
        if (fb === 'hidden') im.style.visibility = 'hidden';
        // 只調透明度會留下一個空灰框，看不出是載不到；父層加 .img-fail 顯示「圖片無法載入」的圖示（app.html）
        else if (fb === 'opacity') { im.style.opacity = '0'; if (im.parentElement) im.parentElement.classList.add('img-fail'); }
        else if (fb === 'icon') { im.dataset.fb = 'none'; im.src = 'icons/icon-192.png'; }   // 客服頭像：外部角色圖載不到時換成站點圖示，不留空白圓
        else im.style.display = 'none';
      },
      onRankClick: e => {
        this.loadBorderHistory();
        const r = (this._rankList || [])[+e.currentTarget.dataset.i];
        if (r && ((r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) || r.uid)) {   // 沒有逐時段統計但有玩家 ID 的列也開：ID、隊伍理論 pt 照樣看得到
          const wl = this.state.rankTab === 'wl';
          const p = this._wlPick || {};
          // WL 列：詳情面板一樣開（1h/3h/24h 周回、場均、時速都在），但標記 wl 讓走勢圖與逐局紀錄走 WL 分支
          this.setState({ detail: wl ? Object.assign({}, r, { wl: true, wlChapter: p.chapter, wlName: p.name, wlStart: p.start, wlEnd: p.end }) : r });
          if (r.uid && !wl) this.loadGames(r.uid);   // 逐局紀錄:非同步載,載完自己重繪（只採樣主榜）
          this._rkdKick(r.uid);
        }
      },
      onDetailClose: () => this.setState({ detail: null }),
      onRkdProfile: e => { const id = e.currentTarget.dataset.uid; if (!id) return; this.setState({ detail: null, pfId: String(id), pfVs: '', pfTab: 'card' }); this.go('profile'); },
      onRkdLookup: e => { const id = e.currentTarget.dataset.uid; if (!id) return; this.setState({ detail: null, luId: String(id) }, () => { this.go('lookup'); this.luLookup(); }); },
      onGsxSearch: () => this.gsxSearch(),
      // Enter 可能比 onInput 的 setState 先到，直接拿輸入框當下的值
      onGsxKey: e => { if (e.key !== 'Enter') return; const k = e.currentTarget.dataset.k, v = e.currentTarget.value; this.setState({ [k]: v }); this.gsxSearch(k === 'gsxQ' ? v : null, k === 'gsxEv' ? v : null); },
      onGsxPick: e => this.gsxOpen(e.currentTarget.dataset.uid),
      onGsxCsv: () => this.gsxCsv(),
      onDollOld: () => this.setState({ dollOld: true }),
      onDollFold: () => this.setState(s2 => ({ dollOpen: !s2.dollOpen })),
      onGamesRange: e => this.setState({ gamesRange: e.currentTarget.dataset.v, gamesPick: -1 }),
      onGamesPick: e => { const i = +e.currentTarget.dataset.i; this.setState(s2 => ({ gamesPick: s2.gamesPick === i ? -1 : i })); },
      // 左右箭頭逐場切換:比點小圓點準,而且會自動把選中的點捲到視野中央
      onGamesPrev: () => this.gamesStep(-1),
      onGamesNext: () => this.gamesStep(1),
      // 從排名詳情開啟該玩家的編組（重用 ?embed=deck 的完整引擎：真實隊伍＋綜合力＋逐卡加成）
      onRankDeck: e => { const uid = e.currentTarget.dataset.uid; if (uid) { this.setState({ deckPid: uid, detail: null }); this._deckJpRetry(uid); } },
      onHomeBoard: e => { const v = e.currentTarget.dataset.v; this.setState({ homeBoard: v }); },
      onDollF: e => this.setState({ dollF: e.currentTarget.dataset.v || 'all' }),
      onDvUnit: e => this.setState({ dvUnit: e.currentTarget.dataset.v || 'all', dvTip: null }),
      onDvMode: e => { const d = e.currentTarget.dataset.v, v = d === 'event' || d === 'char' ? d : 'gacha'; this.setState({ dvMode: v, dvUnit: 'all', dvTip: null }); if (v === 'event') this.loadEvInfo(); },
      onDvKind: e => this.setState({ dvKind: e.currentTarget.dataset.v === 'fes' ? 'fes' : 'lim' }),
      onDvWl: () => this.setState(st => ({ dvWl: st.dvWl ? 0 : 1 })),
      onDvRange: e => this.setState({ dvRange: e.currentTarget.dataset.v || 'all', dvTip: null }),
      onDvExport: () => this.dvExport(),
      /* 重試前先放掉 _evInfoP：模組載到了但 EVENT_INFO 是空的時，舊的 promise 還在，按鈕按了沒反應（同 onSdRetry）；卡池模式重抓卡池 */
      onDvRetry: () => { if (this.state.dvMode === 'char') { this.setState({ dvChErr: '' }); this.errAgain(); this.loadDvCh(); return; } if ((this.state.dvMode || 'gacha') === 'gacha') { this.loadGachas(); return; } this._evInfoP = null; this.setState({ evInfoErr: '' }); this.loadEvInfo(); },
      onGachaRetry: () => this.loadGachas(), onErrAgain: () => this.errAgain(),
      dvRef: el => { if (el) { this.dvBind(el); this.dvDraw(); } },
      /* 活動資料頁 */
      onEiPick: e => { const d = e.currentTarget.dataset; this.setState({ eiId: +d.id || 0, eiQ: '' }); if (d.top) try { window.scrollTo(0, 0); } catch (er) {} },   // 頁尾的上一期／下一期小卡：換期後回到頁首
      onSdTab: e => this.setState({ schedTab: e.currentTarget.dataset.v, schedMore: 0 }),
      onSdCat: e => this.setState({ schedCat: e.currentTarget.dataset.v, schedMore: 0 }),
      onSdMore: () => this.setState({ schedMore: (+this.state.schedMore || 0) + 1 }),
      // 卡池列整列可點開 PU 詳情；列裡的「第 N 期」連結不要連帶觸發
      onDbRelatedStop: e => { e.stopPropagation && e.stopPropagation(); const d = e.currentTarget.dataset; let patch = {}; try { patch = JSON.parse(d.patch || '{}'); } catch (er) {} this.setState({ dbPick: null, songId: null, gachaGid: null }); this.go(d.p, { patch: Object.assign({ dbN: 48 }, patch) }); },
      onSdHero: () => this.setState({ schedHero: !this.state.schedHero }),
      onSdMiss: () => this.setState({ schedMiss: !this.state.schedMiss, schedMore: 0 }),
      onCtRetry: () => this.loadContrib(true),   // 群眾回報沒載到時的重試（以前只能等 60 秒一次的輪詢）
      onSdRetry: () => { this._schedP = null; this.setState({ schedErr: '' }); this.loadSched(); },
      onEiQ: e => this.setState({ eiQ: e.target.value }),
      onEiQKey: e => { if (e.key === 'Escape') this.setState({ eiQ: '' }); },
      // 點外面收起下拉：延遲一下，讓點選結果的 click 先跑完
      onEiQBlur: () => setTimeout(() => { if (this.state.eiQ && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#ei-results'))) this.setState({ eiQ: '' }); }, 150),
      onEiRwAll: () => this.setState({ eiRwAll: !this.state.eiRwAll }),
      onEiChip: e => { const v = e.currentTarget.dataset.v, rows = this.eiRows(); if (!rows.length) return; const cur = rows.find(x => x.id === +this.state.eiId) || this.eiAuto(rows), i = rows.indexOf(cur); const t = v === 'prev' ? rows[i - 1] : v === 'next' ? rows[i + 1] : this.eiAuto(rows); if (t) this.setState({ eiId: v === 'cur' ? 0 : t.id, eiQ: '' }); },
      onEiRetry: () => { this._evInfoP = null; this.setState({ evInfoErr: '' }); this.loadEvInfo(); },   // 同 onDvRetry：不放掉 _evInfoP 的話「活動資料是空的」重試沒有反應
      onEiGacha: e => { const gid = e.currentTarget.dataset.gid; if (gid) this.setState({ gachaGid: gid }); },
      onLuGo: () => this.luLookup(), onLuWhere: () => this.setState(s => ({ luWhere: !s.luWhere })),
      onLuPick: e => { const v = e.currentTarget.dataset.v; if (v) this.setState({ luId: v }, () => this.luLookup()); },
      onLuKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.luLookup(); } },
      onLuDeck: () => { const d = this.state.luData; if (d) { this.setState({ deckPid: d.id }); this._deckJpRetry(d.id); } },
      onLuHistory: () => { const d = this.state.luData; if (!d) return; this.setState({ hisInput: d.id, anaTab: 'history', hisOnly: '' }, () => { this.go('analysis'); this.loadPm('analysis').then(ok => ok ? this.hisRun(d.id) : this.loadHistory(d.id, this.state.hisSpan)); }); },
      onClField: e => { const d = e.currentTarget.dataset; this.setState({ [d.k]: e.target.value, clN: 48 }); },
      onClChip: e => { const d = e.currentTarget.dataset; this.setState({ [d.k]: d.v, clN: 48 }); },
      // 詳情面板在列表上方：點了下面的卡要把面板捲進畫面，不然看起來像沒反應；收合時捲回原本那張卡
      onClPick: e => { const id = +e.currentTarget.dataset.id, open = this.state.clPick !== id; this.setState({ clPick: open ? id : null }, () => { if (!open) return; const d = document.querySelector('.cl-detail'); if (d) { d.scrollIntoView({ block: 'start', behavior: 'smooth' }); const x = d.querySelector('.cl-x'); if (x) x.focus({ preventScroll: true }); } }); },
      onClClose: () => { const id = this.state.clPick; this.setState({ clPick: null }, () => { const c = id != null && document.querySelector('.cl-card[data-id="' + id + '"]'); if (c) { c.scrollIntoView({ block: 'center' }); c.focus({ preventScroll: true }); } }); },
      onClMore: () => this.setState({ clN: (this.state.clN || 48) + 48 }),
      onGachaCard: e => { const id = +e.currentTarget.dataset.id; if (!id) return; this.setState({ gachaGid: null, clPick: id, clQ: '', clRar: 'all', clAttr: 'all', clSk: 'all', clChar: 'all', clN: 48 }, () => this.go('cardlib')); },
      /* 頁首的玩家膠囊：捲到首頁的「我的排名」（在首頁按以前完全沒反應） */
      onPlayerChip: () => { const sc = () => { const el = document.getElementById('home-me'); if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); };
        if (this.state.page !== 'home') { this.go('home'); setTimeout(sc, 450); } else sc(); },
      onMyDetail: () => {
        // WL 個榜的排名走勢圖是另一套資料源（wlSnap/wlChart，不是主榜的 rankChart），
        // 詳情面板的走勢圖只認得主榜資料，硬套會顯示錯的圖——直接導去榜線頁的 WL 個榜分頁，
        // 讓使用者在正確的頁面裡看，而不是打開一張圖表對不上的詳情卡。
        if (this.state.homeBoard === 'wl' && this.isWL()) { this.setState({ rankTab: 'wl' }); this.go('rank'); return; }
        const me = (this.ranksOf(this.state.live) || []).find(r => this.sameUid(r.uid, this.state.pid));
        if (me && me.stats && (me.stats.h1 || me.stats.h3 || me.stats.h24)) { this.setState({ detail: me }); this._rkdKick(me.uid); }
        else this.go('rank');   // 沒進前百 → 導去完整榜
      },
      onDeckDetail: () => { if (this.state.pid) { this.setState({ deckPid: this.state.pid }); this._deckJpRetry(this.state.pid); } },
      onDeckClose: () => this.setState({ deckPid: null }),
      onBpParty: e => this.setState({ bpId: e.currentTarget.dataset.v }),   // 朵數、露水、目標依場次各記各的（js/bdayparty.js 的 bpSaveIn）
      onBpRowsAll: () => this.setState(st => ({ bpRowsAll: !st.bpRowsAll })),
      onBpCopy: () => {
        const t = this.bpGuideText ? this.bpGuideText() : ''; if (!t) return;
        this._share({ text: t }, '文字攻略已複製，可以直接貼到 Discord 或 LINE');
      },
      onBpCard: e => { const id = +e.currentTarget.dataset.id, o = Object.assign({}, this.state.bpOwn || {}), was = e.currentTarget.dataset.on === '1'; o[id] = !was; try { localStorage.setItem(this.bpKey(), JSON.stringify(o)); } catch (x) {} this.setState({ bpOwn: o }); },
      onJpDeckCalc: () => this.jpDeckCalc(this.state.deckPid),
      onGachaClick: e => { const gid = e.currentTarget.dataset.gid; if (gid) this.setState({ gachaGid: gid }); },
      onGachaClose: () => this.setState({ gachaGid: null }),
      // 卡池彈窗底部的下一步：抽卡模擬／存石規劃／伴生活動
      onGachaNext: e => { const d = e.currentTarget.dataset, p = d.p; const patch = { gachaGid: null }; if (p === 'evinfo' && d.eid) Object.assign(patch, { eiId: +d.eid, eiQ: '' }); this.setState(patch, () => this.go(p)); },
      onGachaClear: () => this.setState({ gq: '', gt: '', gu: 'all', gLive: '', gp: 1 }),
      // 錨點 chip：手機版豆森娃清單預設收合，跳過去時順便展開
      onDollJump: e => { e.preventDefault && e.preventDefault(); this.setState({ dollOpen: true }, () => { const el = document.getElementById('ga-dolls'); if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); }); },
      onSongDetail: e => { const id = +e.currentTarget.dataset.id; if (id) { this.loadSongBpm(); this.loadSongMeta(); this.loadConsts(); this.setState({ songId: id }); } },
      onSongZh: e => { const on = e.currentTarget.dataset.v === '1'; try { localStorage.setItem('sekai-b30-zh', on ? '1' : '0'); } catch (er) {} this.loadConsts(); this.setState({ songZh: on }); },
      onSongSortCol: e => { const c = e.currentTarget.dataset.v; this.setState({ ssort: this.state.ssort === c ? c + 'Asc' : c, sp: 1 }); },
      onOlv: () => { const on = !this.state.olv; try { localStorage.setItem('sekai-olv', on ? '1' : '0'); } catch (er) {} if (on) this.olvMod(); this.setState({ olv: on }); },
      onSongClearAll: () => this.setState({ sq: '', su: 'all', sv: 'all', spr: false, sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '', smv: '', sor: '', sul: '', syr: '', sch: '', sp: 1 }, () => this._focusFld('sq')),   // 查無結果時一次清掉搜尋與所有篩選
      onSongFiltClear: () => this.setState({ sdf: 'all', slv0: '', slv1: '', sc0: '', sc1: '', smv: '', sor: '', sul: '', syr: '', sch: '', sp: 1 }),
      // 歌曲詳情 → 譜面預覽（/tool/make/chart?song=ID&diff=xxx）
      onSongChart: e => { const d = e.currentTarget.dataset; this.openChart(+d.id, d.d || 'master'); },
      onSongClose: () => this.setState({ songId: null }),
      onPickLink: () => this.copyPickLink(),   // 詳情彈窗的「複製此項連結」（?pick=…）
      onPlaySong: e => {
        if (e && e.stopPropagation) e.stopPropagation();   // 別觸發整列的詳情
        const abn = e.currentTarget.dataset.abn;
        if (!abn) return;
        const song = (this.state.songs || []).find(y => this.songAbn(y) === abn || y.abnV === abn || y.abnS === abn || y.abn === abn);
        const cur = song ? this.songAbn(song) : abn;
        if (this._audio && this.state.playAbn && (this.state.playAbn === abn || this.state.playAbn === cur)) { this._plCtl('pause'); return; }   // 同一首：暫停（保留佇列與進度）
        if (this._audio && this._cur && song && this._cur.id === song.id && !this.state.playAbn) { this._plCtl('play'); this.setState({ playerOn: true }); return; }   // 同一首暫停中：續播
        /* 從清單點播＝以目前篩選/排序的清單為佇列、從這首起接續播放；
           詳情面板等清單外的來源則把這首插到佇列最前面。 */
        if (song) { const l = this.filteredSongs ? this.filteredSongs() : this.state.songs; if (this._queue && this._queue.length > 1 && l.length < 5) this._qPut([song], 'now'); else this._queueFrom(l, song); }   // 搜到一兩首就點播：插進去馬上播，原本的佇列接在後面，不要整份蓋掉
        else { this._queue = null; this.setState({ playerOn: true, playerMin: false }); this._playAbnDirect(abn, '', ''); }
      },
      onQueueAdd: e => {   // ＋：加到播放清單尾端；沒有佇列就從這首開始
        if (e && e.stopPropagation) e.stopPropagation();
        const id = +e.currentTarget.dataset.id;
        const song = (this.state.songs || []).find(y => y.id === id); if (!song || !this.songAbn(song)) return;
        if (!this._queue || !this._queue.length) { this._qPut([song], 'end'); this._toast('開始播放：' + song.title); return; }
        const cur = this._queue[this._qIdx]; if (cur && cur.id === id) { this._toast('正在播放這首'); return; }
        const has = this._queue.some(x => x.id === id);
        this._qPut([song], has ? 'next' : 'end'); this._toast(has ? '改成下一首播放' : '已加到最後，再按一次改成下一首播放', 2600);
      },
      onPlayerQueue: () => this.setState(st => ({ plOpen: !st.plOpen })),
      /* Another Vocal 選歌手：之後每首都優先播有這位角色的版本 */
      onAvChar: e => {
        const c = Math.max(0, +e.target.value || 0);
        try { localStorage.setItem('sekai-av-char', String(c)); } catch (er) {}
        this.setState({ avChar: c });
        this._avPick = null;
        if (this._cur && this.state.playAbn) this._reVer();
      },
      /* 這首換一個 Another Vocal 版本 */
      onAvVer: e => {
        const i = +e.target.value, x = this._cur, av = x && this._avMap && this._avMap[x.id];
        if (!av || !av[i]) return;
        this._avPick = { k: x.id + ':' + (this._avSeed || 0), i };
        this._reVer(av[i][0]);
      },
      /* 只播這位角色唱的 Another Vocal（洗牌連播） */
      onAvCharPlay: () => {
        const c = +this.state.avChar || 0, M = this._avMap; if (!c || !M) return;
        const list = (this.state.songs || []).filter(x => (M[x.id] || []).some(v => (v[1] || []).indexOf(c) >= 0));
        if (!list.length) { this._toast('這位角色還沒有 Another Vocal'); return; }
        this._pref = 'anvo'; this.setState({ vocalPref: 'anvo' });
        this._shuffleList(list.slice());
      },
      onQueueJump: e => { const i = +e.currentTarget.dataset.i; if (!this._queue || !this._queue[i]) return; this._qIdx = i; this._playSong(this._queue[i]); this._bumpQ(); },
      onQueueRemove: e => {
        if (e && e.stopPropagation) e.stopPropagation();
        const i = +e.currentTarget.dataset.i; const q = this._queue; if (!q || !q[i]) return;
        const sn = this._qSnap(), on = !!this.state.playAbn, removed = q.splice(i, 1)[0], undo = () => this._qUndo(sn, '已移除「' + (removed.title || '') + '」'); if (this._queueOrig) this._queueOrig = this._queueOrig.filter(x => x.id !== removed.id);
        if (!q.length) { this._queue = null; this._killAudio(); this.setState({ playAbn: '', playerCur: '', playerJkt: '', plPos: 0, plDur: 0 }); this._cur = null; this._bumpQ(); undo(); return; }
        if (i < this._qIdx) this._qIdx--;
        else if (i === this._qIdx) { this._qIdx = Math.min(this._qIdx, q.length - 1); if (on) this._playSong(q[this._qIdx]); else this._cue(q[this._qIdx], 0); }   // 暫停中移除：換到下一首但停著，不要突然出聲
        this._preloadNext(); this._bumpQ(); undo();
      },
      onQueueClear: () => { const sn = this._qSnap(); this._queue = null; this._queueOrig = null; this._killAudio(); this._cur = null; this.setState({ playAbn: '', playerCur: '', playerJkt: '', plOpen: false, plPos: 0, plDur: 0, playerOn: false, playerMin: false }); this._msSoon(); this._bumpQ(); this._qUndo(sn, '已停止並清空佇列'); },
      onPlayerRepeat: () => { const nx = { all: 'one', one: 'off', off: 'all' }[this.state.plRepeat] || 'all'; this.setState({ plRepeat: nx }, () => this._preloadNext()); },
      onPlayerShuffle: () => {
        const on = !this.state.plShuffle;
        if (this._queue) {
          if (on) this._applyShuffle();
          else if (this._queueOrig) { const cur = this._queue[this._qIdx]; this._queue = this._queueOrig.slice(); this._qIdx = Math.max(0, this._queue.findIndex(x => cur && x.id === cur.id)); }
        }
        this.setState({ plShuffle: on }, () => { this._preloadNext(); this._bumpQ(); });
      },
      onPlayerFull: () => {   // 完整／試聽切換：立即生效，試聽模式下超過片段會在下一拍淡出
        const full = !this.state.plFull;
        this.setState({ plFull: full }, () => { const a = this._audio; if (this._nextA) this._reSt(this._nextA); if (a) { if (a._fo) { a._fo = false; this._fadeTo(a, this._AC.vol, .25); } if (!full && a._st === 0 && a.duration > this._AC.start + 8 && a.currentTime < this._AC.start) { try { a.currentTime = this._AC.start; } catch (e) {} } } });
      },
      onPlayerSeek: e => {   // 點進度條跳到該位置；若已在淡出，把音量拉回來
        const a = this._audio; if (!a || !a.duration) return;
        const r = e.currentTarget.getBoundingClientRect(); const x = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)));
        try { a.currentTime = x * a.duration; } catch (er) {}
        a._fo = false; this._fadeTo(a, this._AC.vol, .25);
        this.setState({ plPos: a.currentTime, plDur: a.duration });
      },
      onShuffleAll: () => {   // 隨機連續播放（依目前篩選/搜尋的播放範圍）
        const list = ((this.filteredSongs ? this.filteredSongs() : this.state.songs) || []).filter(x => this.songAbn(x));
        if (!list.length) { this.loadSongs(); return; }
        this._shuffleList(list);
      },
      onPlayerUnit: e => {   // 從播放器直接篩選某團連播
        const u = e.currentTarget.dataset.u;
        const src = (this.state.songs || []).filter(x => this.songAbn(x) && (u === 'all' || (x.units || []).includes(u)));
        if (!src.length) { if (!this.state.songs.length) this.loadSongs(); return; }
        this.setState({ su: u, sp: 1 });
        this._shuffleList(src.slice());
      },
      onVocalPref: e => {   // 切換音源版本（虛擬／世界／Another Vocal）；播放中就在同一秒換過去
        const p = e.currentTarget.dataset.v; if (!p) return;
        const was = this._pref || this.state.vocalPref || 'virtual', set = v => { this._pref = v; try { localStorage.setItem('sekai-vocal-pref', v); } catch (e) {} this.setState({ vocalPref: v }); };
        const go = () => { set(p); if (this._cur && this._audio) this._reVer('', () => set(was)); else this._preloadNext(); };
        if (p === 'anvo') this._avLoad().then(m => { if (!m) { this._toast('Another Vocal 清單載入失敗'); return; } go(); });
        else go();
      },
      onPlayerNext: () => this._plCtl('next'),
      onPlayerPrev: () => this._plCtl('prev'),
      onPlayerToggle: () => this._plCtl('toggle'),
      onPlayerMin: () => this.setState(st => ({ playerMin: !st.playerMin })),
      onPlayerStop: () => this._playerStop(),
      onDock: e => {
        if (!this._navClick(e)) return;
        const p = e.currentTarget.dataset.p;
        if (p === 'more') this.setState(st => ({ sheet: !st.sheet }));
        else if (p === 'music') {   // 更多面板收起時會退一筆歷史，等它退完再開播放器，不然退掉的是播放器剛推的那筆、一打開就自己關掉
          const go = () => { const m = document.querySelector('.amp-mini'); if (m) m.click(); }, t = Date.now();
          if (!this.state.sheet) go(); else { this.setState({ sheet: false }); const w = () => { if ((this._ovPushed || this._ovSkip) && Date.now() - t < 900) setTimeout(w, 30); else go(); }; setTimeout(w, 30); }
        }   // 跟點迷你播放器一樣：有歌就展開、沒歌打開曲庫
        else this.go(p);
      },
      onSheetClose: () => this.setState({ sheet: false }),
      onStandby: () => this.go('x_standby'),   // 頁首的待機畫面按鈕
      onUnitGo: e => { this.setState({ page: 'gacha', gu: e.currentTarget.dataset.u, gp: 1, gq: '', gt: '', gLive: '' }); try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {} },
      onCmdOpen: () => this.openCmd(),
      onCmdClose: () => this.setState({ cmdk: false }),
      onCmdInput: e => this.setState({ cmdq: e.target.value, cmdi: 0 }),
      onCmdKey: e => {
        const n = (this._cmd || []).length;
        if (e.key === 'ArrowDown') { e.preventDefault(); this.setState(st => ({ cmdi: n ? (st.cmdi + 1) % n : 0 })); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); this.setState(st => ({ cmdi: n ? (st.cmdi - 1 + n) % n : 0 })); }
        else if (e.key === 'Enter') { e.preventDefault(); const r = (this._cmd || [])[this.state.cmdi]; if (r) r.run(); else this._cmdAsk(); }
        else if (e.key === 'Escape') this.setState({ cmdk: false });
      },
      onCmdPick: e => { const r = (this._cmd || [])[+e.currentTarget.dataset.i]; if (r) r.run(); },
      onCmdAsk: () => this._cmdAsk(),
      onCmdTry: e => { const v = e.currentTarget.dataset.v || ''; this.setState({ cmdq: v, cmdi: 0 }); if (this._cmdEl) { this._cmdEl.value = v; this._cmdEl.focus(); } },
      onField: e => {
        const d = e.currentTarget.dataset, v = d.num ? (e.target.value === '' ? 0 : +e.target.value) : e.target.value;
        const patch = { [d.k]: v };
        if (d.pct && typeof v === 'number') patch[d.k] = v / 100;   // 實效值欄位以 % 顯示，狀態仍存倍數（2.03＝203%）
        /* 計算中心的共用數字：超出範圍直接夾回（提示在 js/uxfix.js 的 RULES，範圍兩邊要一致），不拿無效值繼續算 */
        const CL = { power: [0, 500000], bonus: [0, 1000], skill: [0, 2.88], s6: [0, 2.88], life: [0, 1000], interval: [0, 600] }[d.k];
        if (CL && this.state.page === 'calc' && typeof patch[d.k] === 'number') patch[d.k] = Math.max(CL[0], Math.min(CL[1], patch[d.k]));
        if (d.k === 'wlsMR' || d.k === 'wlsSL') { const lo = d.k === 'wlsMR' ? 0 : 1, hi = d.k === 'wlsMR' ? 5 : 4; if (e.target.value !== '' && (v < lo || v > hi)) { patch[d.k] = Math.max(lo, Math.min(hi, Math.round(v) || lo)); this._toast((d.k === 'wlsMR' ? '專精' : '技能等級') + '只能是 ' + lo + '～' + hi); } }
        if (d.k === 'gq' || d.k === 'gt') patch.gp = 1;
        if (/^(sq|ssort|sdf|slv0|slv1|sc0|sc1)$/.test(d.k)) patch.sp = 1;
        if (d.k === 'cq') patch.cp = 1;
        if (/^gc(Crystal|Pulled|Voucher|Ticket|Free|Paid)$/.test(d.k)) patch.gcSet = 1;   // 輸入過才存（js/pg-gachasim.js 的 gcView）
        if (d.k === 'bcQ' || d.k === 'bcCh') patch.bcN = 8;
        if (d.k === 'artQ') patch.artPage = 1;
        if (d.k === 'tq') patch.tutMore = false;   // 換搜尋詞就回到收合,不然展開狀態會黏著
        if (d.k === 'songKey') {
          const sg = this.songById(v);
          if (sg && sg.d && !sg.d[this.state.diff]) {
            patch.diff = ['M', 'X', 'H', 'N', 'E', 'A'].find(k => sg.d[k]) || this.state.diff;
          }
        }
        if (/^bp(Have|Dew|Goal)$/.test(d.k) && this.bpSaveIn) this.bpSaveIn(d.k, v);
        this.setState(patch);
        if (d.k === 'goal' || d.k === 'cur') { try { localStorage.setItem(d.k === 'goal' ? this.GOAL_KEY : this.CUR_KEY, String(v)); } catch (er) {} }
      },
      onSet: e => {
        const d = e.currentTarget.dataset, v = d.num ? +d.v : d.v;
        const patch = { [d.k]: v };
        if (d.k === 'gu' || d.k === 'gLive') patch.gp = 1;   // 換篩選要回第 1 頁，否則會停在空白頁
        if (/^(su|sv|sdf)$/.test(d.k)) patch.sp = 1;
        if (d.k === 'tcat') patch.tutMore = false;
        if (d.k === 'ctab' && this.state.page === 'calc' && !this.state.calcAdv) patch.calcAdv = true;   // 簡易模式下從分頁籤換頁：這次就留在進階
        this.setState(patch);
        if (d.k === 'ctab') {
          const bar = e.currentTarget.closest && e.currentTarget.closest('[role="tablist"]');
          requestAnimationFrame(() => { try {
            if (!bar) return;
            const hh = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--head-h')) || 58, top = bar.getBoundingClientRect().top;
            if (top < hh) window.scrollTo({ top: window.scrollY + top - hh - 8, behavior: 'smooth' });
          } catch (er) {} });
        }
      },
      onWNew: () => this.setState({ wForm: { kind: 'border', mode: 'tier_score', vals: {}, name: '' }, wBusy: '' }),
      /* 其他頁的「提醒我」：帶好訂閱表單再跳到帳號頁的偵測訂閱區（沒登入就先去登入，表單留著） */
      onLuProfile: () => { const d = this.state.luData; if (d) this.setState({ pfId: String(d.id), pfTab: '' }); this.go('profile'); },
      onLuCard: () => { const d = this.state.luData; if (d) this.setState({ pfId: String(d.id), pfVs: '', pfTab: 'card' }); this.go('profile'); },
      onWatchGo: e => {
        e.stopPropagation && e.stopPropagation();
        const d = e.currentTarget.dataset, k = d.k, v = d.v || '', uid = this.state.pid || '';
        const P = {
          evEnd: { kind: 'schedule', mode: 'event_end', vals: { what: 'event_end', before_h: 24, end_kind: 'aggregate' }, name: '活動結算前 24 小時' },
          evStart: { kind: 'schedule', mode: 'event_start', vals: { what: 'event_start', before_h: 1 }, name: '下期活動開始前 1 小時' },
          gaEnd: { kind: 'schedule', mode: 'gacha_end', vals: { what: 'gacha_end', before_h: 24, filter: v }, name: (v ? v + ' · ' : '') + '卡池結束前 24 小時' },
          gaStart: { kind: 'schedule', mode: 'gacha_start', vals: { what: 'gacha_start', before_h: 24, filter: v }, name: (v ? v + ' · ' : '') + '卡池開放前 24 小時' },
          tier: { kind: 'border', mode: 'tier_score', vals: { board: 'event', tier: +v || 1000, op: 'gte', value: 3000000 }, name: 'T' + (+v || 1000) + ' 榜線到門檻' },
          myOut: { kind: 'border', mode: 'my_rank_out', vals: { board: 'event', tier: +v || 1000, uid }, name: '我掉出 T' + (+v || 1000) },
        }[k];
        if (!P) return;
        // 未登入：登入是整頁導向（OAuth），回來時 state 會重設；先把表單存在這個分頁，登入回來後 loadMe 再帶回
        if (!this.state.me) { try { sessionStorage.setItem('sekai-wform-pending', JSON.stringify(P)); } catch (er) {} }
        this.setState({ wForm: P, wBusy: this.state.me ? '已帶入預設，改好門檻後按建立' : '登入後就能建立這條訂閱（表單已帶好）' });
        this._toast(this.state.me ? '訂閱表單已帶好，確認後按建立' : '先登入，表單已帶好');
        this.go('account');
        setTimeout(() => { const el = document.getElementById('ac-watch'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 450);
      },
      onWPreset: e => {
        const v = e.currentTarget.dataset.v, uid = this.state.pid || '';
        const P = {
          tier1000: { kind: 'border', mode: 'tier_score', vals: { board: 'event', tier: 1000, op: 'gte', value: 3000000 }, name: 'T1000 破 300 萬' },
          out100: { kind: 'border', mode: 'my_rank_out', vals: { board: 'event', tier: 100, uid }, name: '我掉出 T100' },
          evEnd: { kind: 'schedule', mode: 'event_end', vals: { what: 'event_end', before_h: 24, end_kind: 'aggregate' }, name: '活動結算前 24 小時' },
        }[v];
        if (!P) return;
        this.setState({ wForm: P, wBusy: (v === 'out100' && !uid) ? '請先到 設定 → 玩家 ID 綁定，或在下面自己填 uid' : '已帶入預設，確認後按建立' });
      },
      onWCancel: () => this.setState({ wForm: null, wBusy: '' }),
      onWKind: e => { const k = e.currentTarget.dataset.v; const K = this.state.watchKinds || {};
        const first = Object.keys((K[k] || {}).modes || {})[0] || '';
        this.setState(st => ({ wForm: Object.assign({}, st.wForm, { kind: k, mode: first, vals: {} }) })); },
      onWMode: e => { const v = e.currentTarget.dataset.v;
        this.setState(st => ({ wForm: Object.assign({}, st.wForm, { mode: v, vals: {} }) })); },
      onWField: e => { const k = e.currentTarget.dataset.k, v = e.currentTarget.value;
        this.setState(st => ({ wForm: Object.assign({}, st.wForm, { vals: Object.assign({}, st.wForm.vals, { [k]: v }) }) })); },
      onWName: e => { const v = e.currentTarget.value; this.setState(st => ({ wForm: Object.assign({}, st.wForm, { name: v }) })); },
      onWCreate: () => this.createWatch(),
      onWToggle: e => this.toggleWatch(e.currentTarget.dataset.id, e.currentTarget.dataset.on !== '1'),
      onWDelete: e => this.deleteWatch(e.currentTarget.dataset.id),
      onTutHint: () => this.setState(st => ({ tutHint: !st.tutHint })),
      onQaKind: e => { this.setState({ qaKind: e.currentTarget.dataset.v, qaOpen: null, qaList: [], qaLoad: true, qaErr: false, qaMore: false, qaMsg: '' }); setTimeout(() => this.loadQa(), 0); },
      onQaOpen: e => this.openQa(e.currentTarget.dataset.id),
      onQaBack: () => { this.openQa(null); this.loadQa(); },
      onQaReload: () => this.loadQa(!!this.state.qaErrMore),   // 「載入更多」失敗後的重試接著往下載，不從頭來
      onQaMore: () => this.loadQa(true),
      onQaRetry: () => this.openQa(this.state.qaOpen),
      onQaPost: async () => {
        const d = await this.qaSend('/api/qa', { kind: this.state.qaKind, title: this.state.qaTitle, body: this.state.qaBody });
        if (d && d.ok) { this.setState({ qaTitle: '', qaBody: '' }); this.openQa(d.id); }
        else if (d && d.message) this.setState({ qaMsg: d.message });
      },
      /* 指定回哪一則：只記 id 與作者、摘要給畫面用，送出時帶 reply_to */
      onQaReplyTo: e => { const d = e.currentTarget.dataset; this.setState({ qaReplyTo: { id: d.pid, author: d.author || '', excerpt: d.excerpt || '' } });
        const ta = document.querySelector('textarea[data-k="qaReply"]'); if (ta) { try { ta.focus(); } catch (er) {} } },
      onQaReplyCancel: () => this.setState({ qaReplyTo: null }),
      onQaReply: async () => {
        const id = this.state.qaOpen; if (!id) return;
        const rt = this.state.qaReplyTo;
        const d = await this.qaSend('/api/qa/' + encodeURIComponent(id) + '/reply', { body: this.state.qaReply, reply_to: rt ? rt.id : null });
        if (d && d.ok) { if (this._qaDrafts) delete this._qaDrafts[id]; if (this.state.qaOpen === id) { this.setState({ qaReply: '', qaReplyTo: null }); this.openQa(id); } }
        else if (d && d.message) this.setState({ qaMsg: d.message });
      },
      onQaAsk: async () => {
        const id = this.state.qaOpen, t = this.state.qaThread; if (!id || !t || this.state.qaBusy) return;
        this.setState({ qaBusy: true, qaMsg: '助手查資料中…（會用掉一次 AI 額度，通常 20～60 秒）' });
        try {
          /* 把主題與最近幾則回覆一起給它，回答才接得上脈絡；太長的截掉。 */
          const ctx = (this.state.qaPosts || []).filter(x => !x.deleted && !x.via_ai).slice(-3)
            .map(x => ' · ' + (x.author || '') + '：' + String(x.body || '').slice(0, 300)).join('\n');
          const q = '這是站上提問所的一個' + (t.kind === 'question' ? '提問' : '討論') + '，請用站上的資料回答，講重點、給數字與依據，不要客套。\n\n'
            + '標題：' + t.title + '\n內容：' + String(t.body || '').slice(0, 2000)
            + (ctx ? '\n\n最近的回覆：\n' + ctx : '');
          await this.loadAi(); const ans = await this.aiAsk(q);
          if (!ans) { this.setState({ qaBusy: false, qaMsg: '助手沒有給出回答，請稍後再試。' }); return; }
          const d = await this.api('/api/qa/' + encodeURIComponent(id) + '/reply', { method: 'POST', body: { body: ans, via_ai: 1 }, timeout: 20000 });
          this.setState({ qaBusy: false, qaMsg: (d && d.ok) ? '' : ((d && d.message) || '送出失敗') });
          if (d && d.ok && this.state.qaOpen === id) this.openQa(id);   // 助手要查 20～60 秒：這段時間已經回列表或改看別串的，不要被拉回這一串
        } catch (e) { this.setState({ qaBusy: false, qaMsg: this.qaWhy(e, '助手呼叫失敗') }); }
      },
      // id、pid 進網址前先編碼、空的不送（回覆那支有編，這四支以前直接串：id 是空的會打到 /api/qa/null/…）；回來時還在同一串才重讀
      onQaSolve: async () => { const id = this.state.qaOpen; if (!id) return; const d = await this.qaSend('/api/qa/' + encodeURIComponent(id) + '/solve'); if (d && d.ok && this.state.qaOpen === id) this.openQa(id); },
      onQaLock: async () => { const id = this.state.qaOpen; if (!id) return; const d = await this.qaSend('/api/qa/' + encodeURIComponent(id) + '/lock'); if (d && d.ok && this.state.qaOpen === id) this.openQa(id); },
      onQaDelete: async () => { const id = this.state.qaOpen; if (!id || !confirm('確定刪除這個主題？')) return; const d = await this.qaSend('/api/qa/' + encodeURIComponent(id) + '/delete'); if (d && d.ok) { this.openQa(null); this.loadQa(); } },
      onQaDelPost: async e => { const id = this.state.qaOpen, pid = e.currentTarget.dataset.pid; if (!id || !pid || !confirm('刪除這則回覆？')) return; const d = await this.qaSend('/api/qa/' + encodeURIComponent(id) + '/post/' + encodeURIComponent(pid)); if (d && d.ok && this.state.qaOpen === id) this.openQa(id); },
      onLayoutMove: e => { const d = e.currentTarget.dataset; this.layoutMove(d.scope, d.id, d.dir, d.scope === 'home' ? this.HOME_BLOCKS.map(b => b[0]) : (this._navSpecIds || [])); },
      onLayoutToggle: e => { const d = e.currentTarget.dataset; if (d.scope === 'nav' && (d.id === 'home' || d.id === 'account')) return; this.layoutToggle(d.scope, d.id); },
      onSetFold: e => { const k = 'setFold' + e.currentTarget.dataset.k; this.setState(st => ({ [k]: !st[k] })); },
      onLayoutReset: () => { const prev = this.state.layout || {}; this.layoutSave({}); this._toastUndo('版面已恢復預設', () => this.layoutSave(prev), 8000); },   // 不先問：直接做、給「復原」
      onSongCalc: e => { const id = +e.currentTarget.dataset.id; this.setState({ songId: null, ctab: 'ep', songKey: id, epq: '' }); this.go('calc'); },
      onPidKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.bindPid(); } },
      onCopyLink: () => this._copyLink(),
      onClearField: e => { const k = e.currentTarget.dataset.k; const patch = { [k]: '' }; if (k === 'sq') patch.sp = 1; if (k === 'gq') patch.gp = 1; if (k === 'cq') patch.cp = 1; if (k === 'dbq') patch.dbN = 48; this.setState(patch); },
      /* 首頁：通知膠囊、自訂面板、功能引導 */
      onNoticeGo: () => { this.markLogSeen(); this.go('updates'); },
      onNoticeDismiss: e => { e.stopPropagation(); this.markLogSeen(); },
      onHomeCfg: () => this.setState(st => ({ homeCfg: !st.homeCfg })),
      onHiKey: e => { if (e.key !== 'Enter' || e.keyCode === 229 || (e.nativeEvent || e).isComposing) return; e.preventDefault(); this.hiAsk(e); },   // 229：輸入法選字的 Enter（Safari 的 isComposing 已經是 false）
      onHiBack: e => { const b = e.currentTarget.closest('.hic').querySelector('.hic-box'); this.dockMod().then(d => { if (!d.inline('')) this.goHi(b); }).catch(() => this.goHi(b)); },   // 接著聊：打開剛才那個對話
      onHiType: e => { const on = /^\s*[\/／]/.test(e.target.value); if (on !== !!this.state.hiSl) this.setState({ hiSl: on }); },   // 打「/」就列常用指令
      onHiGo: e => this.hiAsk(e), onHiEg: e => this.hiAsk(e, e.currentTarget.dataset.q || e.currentTarget.textContent),
      onHiHide: () => { this.layoutToggle('home', 'hi'); this._toast('已收起，在「自訂首頁」可以再打開'); },
      onParkHide: () => { this.teleTrack('ck', { m: 'park-close' }); try { localStorage.setItem('sekai-park-hide', '1'); } catch (e) {} this.setState({ parkShow: false }); },
      onParkJoin: () => { this.teleTrack('ck', { m: 'park-discord' }); this._teleFlush(); },   // 不擋連結：照樣開新分頁，送出點擊紀錄
      onDigestMore: e => this._moreFocus(e, '[data-digest]', { digestAll: true }),
      onHomeMore: () => this.setState(st => ({ homeMore: !st.homeMore })),
      onCmpToggle: () => this.setCompact(!this.compactOn()),
      onHkStart: () => this.hkStart(), onHkImport: () => this.hkImport(), onHkUndo: () => this.hkUndoCards(), onHkPublic: () => this.hkImport('public'),
      onHkDisconnect: () => { if (confirm('解除 Haruki 連結？匯入過的資料會留在這台裝置上。')) this.hkDisconnect(); },
      onHkGrantSet: () => this.hkGrantSet(),
      /* 設定沒載到（hkCfg.fail）時的重試：fail 改成 1 讓 hkLoadCfg 的 30 秒間隔直接放行 */
      onHkCfgRetry: () => { const c = this.state.hkCfg; if (c && c.fail) this.setState({ hkCfg: Object.assign({}, c, { fail: 1 }) }, () => this.hkLoadCfg()); },
      onHkGrantRevoke: () => { if (confirm('撤銷菜根機器人的讀取權限？之後 /豆森 與 烤森 就讀不到你的 Haruki 存檔。')) this.hkGrantRevoke(); },
      onCfgTab: e => this.setState({ homeCfgTab: e.currentTarget.dataset.v }),
      onStatToggle: e => this.layoutToggle('stats', e.currentTarget.dataset.v),
      onQuickToggle: e => this.quickToggle(e.currentTarget.dataset.v),
      onGuideOpen: () => this.setState({ guide: { step: 0 }, homeCfg: false }),
      onGuideNext: () => this.guideStep(1),
      onGuidePrev: () => this.guideStep(-1),
      onGuideClose: () => this.guideClose(),
      onGuideSrv: e => this.setState({ guideSrv: e.currentTarget.dataset.v }),
      onHomeMode: e => this.setHomeMode(e.currentTarget.dataset.v),
      onBetaFold: () => {
        const p = this.state.page, cur = this.state.betaOpen || [], on = cur.includes(p);
        const next = on ? cur.filter(x => x !== p) : cur.concat([p]);
        try { localStorage.setItem('sekai-beta-open', JSON.stringify(next)); } catch (e) {}
        this.setState({ betaOpen: next });
      },
      onGuideReset: () => { try { localStorage.removeItem('sekai-guide-hide'); } catch (e) {} this.setState({ guide: { step: 0 }, homeCfg: false }); },
      onContribToggle: () => { try { if (localStorage.getItem('sekai-contrib') === '0') localStorage.removeItem('sekai-contrib'); else localStorage.setItem('sekai-contrib', '0'); } catch (e) {} this.setState({ contribV: (s.contribV || 0) + 1 }); },
      onTeleToggle: () => { try { if (localStorage.getItem('sekai-tele') === '0') localStorage.removeItem('sekai-tele'); else localStorage.setItem('sekai-tele', '0'); } catch (e) {} this.setState({ teleV: (s.teleV || 0) + 1 }); },
      onStatusReload: () => this.loadStatus(true),
      onRecapPick: e => { const b = e.currentTarget, v = b.dataset.v; this.setState({ recapEv: v }); this.loadRecap(v); try { b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (err) {} },   // 手機橫滑列：選中的期數捲到中間
      onRecapTier: e => this.setState({ recapTier: +e.currentTarget.dataset.v }),
      onYearRev: () => this.loadSocial().then(() => this.yrOpen()).catch(() => this._toast('年度回顧載入失敗，請稍後再試')),
      onRecapShare: () => this._share({ url: this._linkTo('recap', { recapEv: s.recapEv || '' }) }, '已複製回顧連結'),
      onAccTau: e => this.setState({ accTau: e.currentTarget.dataset.v }),
      onAccEvGo: e => { const v = e.currentTarget.dataset.v; this.setState({ recapEv: v }); this.go('recap'); },
      onSurveyStart: () => this.openSurvey(),
      onSurveyLater: () => { try { localStorage.setItem('sekai-survey-later', String(Date.now())); } catch (e) {} this.setState({ surveyV: (this.state.surveyV || 0) + 1 }); this._toast('之後可在「設定」頁最上面重新開始問卷', 3200); },
      onPipeCheck: async () => { try { await this.api('/admin/pipeline', { method: 'POST', body: {} }); this._toast('已重新查過資料管線'); this.loadStatus(true); } catch (e) { this._toast('重查失敗：' + ((e && e.message) || '')); } },
      onClearLocal: () => {
        if (!confirm('要清除這個瀏覽器裡本站的所有資料嗎？（綁定的 ID、勾選的收集、B30 成績、版面設定…）重新載入後幾秒內可以按「復原」，但建議先匯出備份。')) return;
        ['localStorage', 'sessionStorage'].forEach(a => { try { window[a].removeItem('hi-byok'); } catch (e) {} });   // PRO SEK“AI” 的 API 金鑰。不放進「復原」：那會把金鑰明文抄進 sessionStorage
        try { const ks = Object.keys(localStorage).filter(k => k.startsWith('sekai-')); this._undoKeep('已清除本站資料', ks); ks.forEach(k => localStorage.removeItem(k)); } catch (e) {}
        location.reload();
      },
      onNoticeRead: e => this.readNotice(e.currentTarget.dataset.id),
      onNoticeReadAll: () => this.readNotice(null),
      onNoticeFilt: e => this.setState({ ntcUnread: e.currentTarget.dataset.v === 'unread' }),
      // 隱藏只記在這台裝置（後端沒有刪除通知的 API），最多記 300 筆
      onNoticeHide: e => { const id = e.currentTarget.dataset.id, next = (this.state.ntcHide || []).map(String).filter(x => x !== id).concat(id).slice(-300);
        try { localStorage.setItem('sekai-notice-hide', JSON.stringify(next)); } catch (er) {} this.setState({ ntcHide: next });
        const ev = (this.state.wEvents || []).find(x => String(x.id) === id); if (ev && !ev.read_at) this.readNotice(ev.id); },   // 隱藏未讀的那則順便標已讀，未讀數才不會卡著
      onNoticeUnhide: () => { try { localStorage.removeItem('sekai-notice-hide'); } catch (er) {} this.setState({ ntcHide: [] }); },
      onNoticeReload: () => this.loadNotices(),
      onAiNew: () => this.loadAi().then(() => this.newChat()).catch(() => {}),
      onApply: async () => {
        if (this.state.acApplyBusy) return;              // 後端有冷卻,連點只會換來 429
        const uid = String(this.state.applyUid || '').replace(/\D/g, '');
        /* 前端先擋一次,純粹是為了不浪費使用者的冷卻額度 ——
           真正的驗證在後端,這裡擋不住的東西那邊照樣會擋。 */
        if (!/^\d{15,20}$/.test(uid)) { this.setState({ acUidMsg: '', applyErr: 1 }, () => { const el = document.querySelector('input[data-k="applyUid"]'); if (el) el.focus(); }); return; }
        this.setState({ acApplyBusy: true, applyErr: 0, acUidMsg: '儲存中…', acVerifyMsg: '' });
        try {
          const r = await this.api('/api/apply', { method: 'POST', timeout: 45000, body: { uid } });   // 後端查一次遊戲帳號（5 秒逾時）；不給的話用保底 240 秒，連線卡住時會鎖四分鐘
          const ck = (r && r.check) || {};
          this.setState({ acUidMsg: ck.exists === 'yes' ? '已儲存，找到這個遊戲帳號。' : ck.exists === 'no' ? '已儲存，但查無此遊戲帳號，請確認 ID 有沒有打錯。' : '已儲存。目前查不到遊戲資料，不影響使用。' });
          await this.loadMe();
        } catch (e) { this.setState({ acUidMsg: '儲存失敗：' + (e.message || '') }); }
        this.setState({ acApplyBusy: false });
      },
      onArtUnit: e => this.setState({ artUnit: e.currentTarget.dataset.v, artChar: 'all', artPage: 1 }),
      onArtChar: e => this.setState({ artChar: e.currentTarget.dataset.v, artPage: 1 }),
      onArtRar: e => this.setState({ artRar: e.currentTarget.dataset.v, artPage: 1 }),
      onArtSup: e => this.setState({ artSup: e.currentTarget.dataset.v, artPage: 1 }),
      // 頁碼夾在 1～總頁數：原本下一頁沒有上限，在最後一頁多按幾下，上一頁就要按同樣次數才有反應。
      // 從列表下方的分頁器換頁時（data-scroll）捲回列表頂端
      onArtNext: () => this.setState(st => ({ artPage: Math.min(this._artPages || 1, Math.max(1, +st.artPage || 1) + 1) })),   // 「再顯示」往下接
      onArtSort: e => { const d = e.currentTarget.dataset; this.setState({ [d.k || 'artSort']: d.v, artPage: 1 }); },
      /* 卡面下載：按鈕直接存檔（js/artdl.js 按了才載），勾選多張打包成 ZIP */
      onArtDl: e => {
        const a = e.currentTarget, f = a.dataset.f; if (!f || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;   // Ctrl／中鍵照舊開新分頁
        e.preventDefault(); const t = a.textContent; a.textContent = '下載中…';
        import(new URL('/js/artdl.js?v=378768e452', location.origin).href).then(m => m.one(a.href, f)).then(ok => { a.textContent = t; this._toast(ok ? '已下載 ' + f : '沒辦法直接下載，已改在新分頁開原圖（長按或右鍵另存）'); })
          .catch(() => { a.textContent = t; window.open(a.href, '_blank', 'noopener,noreferrer'); });
      },
      onArtSel: e => { const id = +e.currentTarget.dataset.id, sel = Object.assign({}, this.state.artSel); if (sel[id]) delete sel[id]; else sel[id] = true; this.setState({ artSel: sel }); },
      onArtAct: e => {
        const act = e.currentTarget.dataset.act, s = this.state;
        if (act === 'none') return this.setState({ artSel: {} });
        if (act === 'all') { const sel = Object.assign({}, s.artSel); document.querySelectorAll('#artGrid [data-id]').forEach(x => { sel[+x.dataset.id] = true; }); return this.setState({ artSel: sel }); }
        if (act === 'flt' || act === 'chr') { const A = this._artAll || {}, L = (act === 'chr' ? A.byCh : A.rows) || [], sel = Object.assign({}, s.artSel); L.forEach(c => { this.artMeta(c, A.nOf || {}); sel[c[0]] = true; }); return this.setState({ artSel: sel }); }
        if (act !== 'zip' || s.artBusy) return;
        const ids = Object.keys(s.artSel || {}), k = s.artKinds || 'card', M = this._artMeta || {};
        const items = [].concat(...ids.map(id => { const m = M[id]; if (!m) return []; return k === 'normal' ? (m.done ? [] : m.card.slice(0, 1)) : k === 'all' ? m.card.concat(m.cut) : m.card; }));
        if (!items.length) { this._toast(ids.length ? '勾選的卡沒有特訓前原圖' : '先勾選要下載的卡'); return; }
        const d = new Date(), chs = [...new Set(ids.map(id => (M[id] || {}).ch).filter(Boolean))];   // ZIP 檔名：只有一位角色就寫角色名
        const zip = ['SEKAI卡面', chs.length === 1 ? chs[0] : '', d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0'), ids.length + '張'].filter(Boolean).join('-').replace(/[\\/:*?"<>|\s]+/g, '_') + '.zip';
        this.setState({ artBusy: '準備中…' });
        import(new URL('/js/artdl.js?v=378768e452', location.origin).href)
          .then(m => m.many(items, zip, (n, all) => this.setState({ artBusy: '下載中 {0} / {1}…'.replace('{0}', n).replace('{1}', all) })))
          .then(r => { this.setState({ artBusy: '' }); this._toast(r.ok ? (r.zip ? '已打包 {0} 張成 {1}'.replace('{1}', zip) : '已下載 {0} 張').replace('{0}', r.ok) + (r.fails.length ? '，{0} 張抓不到（素材站可能還沒有）'.replace('{0}', r.fails.length) : '') : '一張都抓不到，請稍後再試'); })
          .catch(() => { this.setState({ artBusy: '' }); this._toast('打包失敗，請稍後再試'); });
      },
      onBuy: async e => {
        if (this.state.crBusy) return;
        const plan = e.currentTarget.dataset.plan;
        this.setState({ crBusy: true, crMsg: '建立訂單…' });
        try {
          const r = await this.api('/api/credits/order', { method: 'POST', body: { plan }, timeout: 30000 });
          this.setState({ crMsg: (r && r.note) || '訂單已建立。' });
          await this.loadCredits();
        } catch (er) { this.setState({ crMsg: er.message || '建立訂單失敗' }); if (!er.status) this.loadCredits(); }   // 逾時／斷線時訂單可能已經建立：重讀一次，待付款的單才不會要到重新整理才出現
        this.setState({ crBusy: false });
      },
      onCancelOrder: async e => {
        if (this.state.crBusy) return;
        const id = e.currentTarget.dataset.id;
        this.setState({ crBusy: true, crMsg: '取消中…' });
        try { await this.api('/api/credits/cancel', { method: 'POST', body: { id }, timeout: 30000 });
              this.setState({ crMsg: '已取消。' }); await this.loadCredits(); }
        catch (er) { this.setState({ crMsg: er.message || '取消失敗' }); if (!er.status) this.loadCredits(); }
        this.setState({ crBusy: false });
      },
      onVerifyStart: async () => {
        if (this.state.acVerifyBusy) return;
        this.setState({ acVerifyBusy: true, acVerifyMsg: '取得驗證碼…' });
        try {
          const r = await this.api('/api/apply/verify-start', { method: 'POST', body: {}, timeout: 20000 });
          this.setState({ acNonce: (r && r.nonce) || '', acVerifyMsg: '' });
        } catch (e) { this.setState({ acVerifyMsg: e.message || '取得失敗' }); }
        this.setState({ acVerifyBusy: false });
      },
      onVerifyCheck: async () => {
        if (this.state.acVerifyBusy) return;
        this.setState({ acVerifyBusy: true, acVerifyMsg: '比對中…' });
        try {
          const r = await this.api('/api/apply/verify-check', { method: 'POST', body: {}, timeout: 45000 });
          this.setState({ acVerifyMsg: (r && r.message) || '' });
          if (r && r.matched) await this.loadMe();
        } catch (e) { this.setState({ acVerifyMsg: e.message || '比對失敗' }); }
        this.setState({ acVerifyBusy: false });
      },
      // 上傳／載入進行中再按不重送：以前連點兩下就是兩次整包上傳，上傳與載入同時跑時訊息還會互蓋
      onPush: async () => {
        if (this._acSyncBusy) return; this._acSyncBusy = true;
        this.setState({ acSyncMsg: '上傳中…' });
        try { const n = await this.pushCloud(); this.setState({ acSyncMsg: '已上傳 ' + n + ' 項設定。' }); }
        catch (e) { this.setState({ acSyncMsg: '上傳失敗：' + ((e && e.message) || '') }); }
        finally { this._acSyncBusy = false; }
      },
      onPull: async () => {
        if (this._acSyncBusy) return; this._acSyncBusy = true;
        this.setState({ acSyncMsg: '載入中…' });
        try { await this.pullCloud(true); this.setState({ acSyncMsg: '已從雲端載入（只補上本機沒有的項目）。重新整理後生效。' }); }
        catch (e) { this.setState({ acSyncMsg: '載入失敗：' + ((e && e.message) || '') }); }
        finally { this._acSyncBusy = false; }
      },
      onFav: e => { try { const d = JSON.parse(e.currentTarget.dataset.fav || '{}'); if (d.kind && d.id != null) this.toggleFav(d); } catch (e2) {} },
      /* 移除收藏：沒有確認，所以給一個「復原」（暫存被移除的那一筆，按了放回原位） */
      onFavRemove: e => { const k = e.currentTarget.dataset.k; const cur = this.state.favs || [], gone = cur.find(f => f.k === k); const next = cur.filter(f => f.k !== k); this.setState({ favs: next }); try { localStorage.setItem('sekai-fav', JSON.stringify(next)); } catch (e2) {}
        if (gone) this._toastUndo('已移除「' + (gone.n || '收藏') + '」', () => { const back = (this.state.favs || []).filter(f => f.k !== gone.k).concat([gone]); this.setState({ favs: back }); try { localStorage.setItem('sekai-fav', JSON.stringify(back)); } catch (e3) {} }); },
      onColTab: e => this.setState({ colTab: e.currentTarget.dataset.v, cp: 1, cq: '' }),
      onColRar: e => this.setState({ colRar: e.currentTarget.dataset.v, cp: 1 }),
      onColClear: () => this.setState({ cq: '', colChar: 0, colRar: '', cp: 1 }),
      /* 手機選中的角色會排到「全部」後面：籤列捲回開頭，焦點跟到同一位角色 */
      onColChar: e => {
        const v = +e.currentTarget.dataset.v || 0;
        this.setState({ colChar: v, cp: 1 }, () => {
          const row = document.getElementById('colChars'), b = row && row.querySelector('[data-v="' + v + '"]');
          if (!b) return;
          if (this.state.mobile) row.scrollLeft = 0;
          b.focus({ preventScroll: true });
        });
      },

      /* ---------- 分析中心 ---------- */
      onWlCh: e => this.setState({ wlCh: +e.currentTarget.dataset.v, wlOpen: 0, wlMoreB: false, wlMoreR: false }),
      onWlTier: e => this.setState({ wlTier: +e.currentTarget.dataset.v }),
      onWlRow: e => { const r = +e.currentTarget.dataset.r; this.setState(s2 => ({ wlOpen: s2.wlOpen === r ? 0 : r })); },
      onWlRule: () => this.setState(s2 => ({ wlRuleOpen: !s2.wlRuleOpen })),
      onWlMoreB: () => this.setState({ wlMoreB: true }),
      onWlMoreR: () => this.setState({ wlMoreR: true }),
      onPastWlCh: e => this.setState({ pastWlCh: +e.currentTarget.dataset.v, pastMore: false }),
      onPastMore: () => this.setState({ pastMore: true }),

      /* ---------- 收集率 ---------- */
      onRateReload: () => { this._cardsBadAt = 0; this.setState({ rateCards: [], rateErr: '' }); this.loadCards(); },
      onRateToggle: e => {
        const id = +e.currentTarget.dataset.id;
        if (!id) return;
        const o = this.ownSet();
        if (o.has(id)) o.delete(id); else o.add(id);
        this.ownSave();
      },
      onRateUnit: e => this.setState({ ru: e.currentTarget.dataset.v, rp: 1 }),
      onRateRar: e => this.setState({ rr: e.currentTarget.dataset.v, rp: 1 }),
      onRateSup: e => this.setState({ rSup: e.currentTarget.dataset.v, rp: 1 }),
      onRateMiss: () => this.setState(s => ({ rMiss: !s.rMiss, rp: 1 })),
      onRateFut: () => this.setState(s => ({ rFut: !s.rFut, rp: 1 })),
      onRateFromId: () => this.rateFromId(),
      onRateFil: () => this.setState(s2 => ({ rateFilOpen: !s2.rateFilOpen })),
      onRateStat: () => this.setState(s2 => ({ rateStatOpen: !s2.rateStatOpen })),
      // 只影響目前篩選出來的卡，不會誤傷其他分類
      // 一次改很多張時先確認，完成後留一份底給「復原」（以前「取消目前篩選」看起來像清除篩選，按下去就清掉整頁紀錄）
      onRateAll: () => this._rateBulk(true),
      onRateNone: () => this._rateBulk(false),
      onRateUndo: () => { if (!this._rateUndo) return; this._own = new Set(this._rateUndo); this._rateUndo = null; this.ownSave(); this.setState({ rMsg: '已復原' }); },
      onRatePgJump: e => { const v = parseInt(e.currentTarget.value, 10); if (v > 0) { this.setState({ rp: v }); try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {} } },
      onRateWipe: () => {
        if (!confirm('確定要清空全部持有紀錄嗎？清空後幾秒內可以按「復原」。')) return;
        const prev = new Set(this.ownSet());
        this._own = new Set(); this.ownSave(); this.setState({ rMsg: '已清空全部紀錄' });
        this._toastUndo('已清空全部持有紀錄', () => { this._own = prev; this.ownSave(); this.setState({ rMsg: '已復原' }); }, 8000);
      },
      // 從已綁定玩家的公開資料帶入隊伍與展示卡（API 只公開這 14 張）
      onRateSync: () => {
        const ids = ((this.state.pdata || {}).seenCards) || [];
        if (!ids.length) { const m = '沒有可帶入的卡片，請先到 設定 → 玩家 ID 綁定'; this.setState({ rMsg: m, rMsgGoSet: m }); return; }
        const o = this.ownSet(); let add = 0;
        ids.forEach(id => { if (!o.has(id)) { o.add(id); add++; } });
        this.ownSave();
        this.setState({ rMsg: '已帶入 ' + add + ' 張（公開資料僅含隊伍與展示卡共 ' + ids.length + ' 張）' });
      },
      onRateCopy: () => {
        const code = this.ownCode();
        if (!code) { this.setState({ rMsg: '目前沒有勾選任何卡片' }); return; }
        // writeText 被拒絕是 Promise reject，不是同步例外，要等結果才知道成功沒
        const fail = () => this.setState({ rCode: code, rMsg: '請手動複製下方欄位的備份碼' });
        try { navigator.clipboard.writeText(code).then(() => this.setState({ rMsg: '備份碼已複製到剪貼簿（' + code.length + ' 字元）' }), fail); }
        catch (e) { fail(); }
      },
      onRateLoadCode: () => {
        const code = (this.state.rCode || '').trim();
        if (!code) { this.setState({ rMsg: '請先貼上備份碼' }); return; }
        const prev = new Set(this.ownSet());          // 先留底，解析失敗才能真的還原
        this.ownFromCode(code);
        const after = this.ownSet().size;
        if (!after) { this._own = prev; this.setState({ rMsg: '備份碼無法解析，已保留原本紀錄' }); return; }   // 原本沒有紀錄時，貼錯的碼以前會顯示「已還原 0 張」
        this.ownSave();
        this.setState({ rMsg: '已還原 ' + after + ' 張持有紀錄' });
      },
      // 換期數要重新抓(force),不然會被「已載入過就不重抓」擋下來
      onTrendN: e => { const v = e.currentTarget.dataset.v; this.setState({ trendN: v, trend: null }, () => this.loadTrend(true)); },
      onRankTab: e => {
        const v = e.currentTarget.dataset.v;
        this.setState({ rankTab: v });
        // 用 loadEvList 回傳的清單決定要載哪一期，不讀剛 setState 的 this.state（可能還沒生效）
        if (v === 'past') this.pastOpen();
        else if (v === 'trend') this.loadTrend();
      },
      onPastEv: e => { const v = e.target.value; this.setState({ pastEv: v, pastWlCh: 0, pastMore: false }); this.loadPast(v); },   // 換期一律回到整期、收起前百
      // 直接輸入期數或活動名稱；純數字且該期存在就立刻載入
      // 停手 400ms 才查：以前每打一個字就抓一次（輸入 150 會依序抓第 1、15、150 期）
      onPastSearch: e => {
        const q = e.target.value; this.setState({ pastQuery: q });
        clearTimeout(this._pastQT);
        this._pastQT = setTimeout(() => { if (this.state.pastQuery !== q) return; const hit = this.findEv(q); if (hit) { this.setState({ pastEv: String(hit.id), pastWlCh: 0, pastMore: false }); this.loadPast(hit.id); } }, 400);
      },
      onPastKey: e => {
        if (e.key !== 'Enter') return;
        const hit = this.findEv(e.target.value);
        if (hit) { this.setState({ pastEv: String(hit.id), pastQuery: '', pastWlCh: 0, pastMore: false }); this.loadPast(hit.id); }
        else this.setState({ pastErr: '找不到符合的活動，試著輸入期數（例：150）' });
      },
      onPastStep: e => {
        const d = +e.currentTarget.dataset.d, list = this.state.evList || [];
        const i = list.findIndex(x => String(x.id) === String(this.state.pastEv));
        const nx = list[(i < 0 ? 0 : i) + d];   // list 由新到舊：+1 = 更舊一期
        if (nx) { this.setState({ pastEv: String(nx.id), pastQuery: '', pastWlCh: 0, pastMore: false }); this.loadPast(nx.id); }
      },
      onPastRetry: () => {
        this._evListPromise = null; this._pastKey = null;
        this.setState({ pastErr: '' });
        this.loadEvList().then(list => {
          const id = this.state.pastEv || String(((list || [])[0] || {}).id || '');
          if (id) this.loadPast(id);
        });
      },
      onColReload: () => { this.setState({ stamps: [], honors: [], colErr: '' }); this.loadCollect(); },
      onColPick: e => {
        const id = +e.currentTarget.dataset.id, kind = this.state.colTab;
        const x = (kind === 'stamp' ? this.state.stamps : this.state.honors).find(y => y.id === id);
        if (x) this.setState({ colPick: Object.assign({ kind }, x), colLv: 0 });
      },
      onColLv: e => this.setState({ colLv: +e.currentTarget.value || 1 }),
      onColClose: () => this.setState({ colPick: null }),
      onBcClear: () => this.setState({ bcQ: '', bcCh: '', bcN: 8 }, () => this._focusFld('bcQ')),
      onBcMore: () => this.setState(st => ({ bcN: (st.bcN || 8) + 8 })),
      onCdTrained: e => this.setState({ cdTrained: e.currentTarget.dataset.v === '1' }),
      onReload: () => { try { location.reload(); } catch (e) {} },
      onDbRelated: e => {
        const d = e.currentTarget.dataset; let patch = {};
        try { patch = JSON.parse(d.patch || '{}'); } catch (er) {}
        this.setState({ dbPick: null, songId: null, gachaGid: null });
        this.go(d.p, { patch: Object.assign({ dbN: 48 }, patch) });
        if (d.foc) this._goFld(d.foc);
      },
      onErrClose: () => this.setState({ errBar: false }),
      onCardLv: e => this.setState({ cardLv: +e.currentTarget.value || 0 }),
      onDbClose: () => this.setState({ dbPick: null }),
      onSongStep: e => this.songStep(+e.currentTarget.dataset.d),
      onDbPrev: () => this.dbPickStep(-1),
      onDbNext: () => this.dbPickStep(1),
      onLiveIcs: e => {
        const id = +e.currentTarget.dataset.id, x = (this.state.lives || []).find(y => y.id === id); if (!x) return;
        const sched = x.sch ? x.sch[2].map(o => x.sch[0] + o * 60000) : [];
        const items = sched.length && sched.length <= 60 ? sched.map((t, i) => ({ uid: 'live-' + x.id + '-' + i, title: x.n, start: t, end: t + (x.sch[1] || 30) * 60000, desc: '虛擬 Live 第 ' + (i + 1) + '／' + sched.length + ' 場' }))
          : [{ uid: 'live-' + x.id, allDay: true, title: x.n, start: x.s, end: x.e, desc: '虛擬 Live' + (sched.length ? '，共 ' + sched.length + ' 場' : '') }];
        this.icsDownload('live-' + x.id, items);
      },
      onDbGo: e => { const p = e.currentTarget.dataset.p; this.setState({ dbPick: null }); if (p) this.go(p); },
      onKbHelp: () => this.setState(st => ({ kbHelp: !st.kbHelp })),
      /* 貼圖製作器 */
      stkRef: el => { if (el) { this._stkCanvas = el; this.stkDraw(); if (this._stkHook) this._stkHook(); } },
      onStkCl: e => { const a = e.currentTarget.dataset.a, v = e.target.value; import(new URL('/js/stkclean.min.js?v=846bfd233f', location.origin).href).then(m => m.run(this, a, v)).catch(() => this._toast('去字工具載入失敗，請重新整理')); },
      onStkAdv: () => this.setState(st => ({ stkAdv: !(st.stkAdv == null ? !st.mobile : st.stkAdv) })),
      /* 上下排（手機）時：選好底圖捲到編輯卡；「換一張」回到清單原本的位置 */
      onStkBack: () => { const el = document.getElementById('stk-list'); if (this._stkTop != null) window.scrollTo({ top: this._stkTop, behavior: this._smooth() }); else if (el) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); },
      onStkTab: e => this.setState({ stkTab: e.currentTarget.dataset.v }),
      onStkChar: e => { const v = +e.currentTarget.dataset.v; this.setState({ stkChar: v === this.state.stkChar ? 0 : v, stkN: 48 }); },
      onStkQ: e => this.setState({ stkq: e.target.value, stkN: 48 }),
      onStkMore: () => this.setState(st => ({ stkN: (st.stkN || 48) + 48 })),
      onStkPick: e => { const abn = e.currentTarget.dataset.abn, x = (this.state.stamps || []).find(y => y.abn === abn); if (!x) return;
        this.stkSetBase({ kind: 'stamp', url: this.ASSET + '/stamp/' + abn + '/' + abn + '.webp', name: x.name }, this.CHARA_COLOR[x.cid] || ''); this._stkGoEdit(); },
      onStkUpload: e => { const f = e.target.files && e.target.files[0]; if (!f) return; this.stkSetBase({ kind: 'upload', url: URL.createObjectURL(f), name: f.name }); e.target.value = ''; this._stkGoEdit(); },
      onStkField: e => { const d = e.currentTarget.dataset, v = d.num ? +e.target.value : e.target.value; this.setState({ stk: Object.assign({}, this.state.stk, { [d.k]: v }, d.k === 'x' || d.k === 'y' ? { auto: false } : null) }); },   // 動過位置就不再自動避開
      onStkFont: e => this.setState({ stk: Object.assign({}, this.state.stk, { font: e.currentTarget.dataset.v }) }),
      onStkBg: () => this.setState({ stk: Object.assign({}, this.state.stk, { bg: this.state.stk.bg === 'white' ? 'transparent' : 'white' }) }),
      /* 製作頁的「素材總覽與二創參考」對話框（js/mkguide.js，按了才載） */
      onMkGuide: () => import(new URL('/js/mkguide.js?v=b2288238ec', location.origin).href).then(m => m.open(p => this.go(p), t => this._toast(t))).catch(() => this._toast('載入失敗，請稍後再試')),
      onStkSave: () => this.stkExport('save'),
      onStkCopy: () => this.stkExport('copy'),
      onTheme: e => this.cycleTheme(e),
      onHpFab: () => this.loadHelp().then(() => this.hpToggle()).catch(() => this._toast('客服視窗載入失敗，請重新整理')),
      onSrvMenu: e => { if (e) e.stopPropagation(); this.setState(st => ({ srvMenu: !st.srvMenu })); },
      onSrvClose: () => this.setState({ srvMenu: false }),
      onSrvPick: e => { const v = e.currentTarget.dataset.v; this.setSrv(v); },
      /* 日服現況在台服模式下的「完整排名／查名次」：先把整站切到日服再進那一頁，不然會打開台服的排名與查詢 */
      onJnSrvGo: e => { const d = e.currentTarget.dataset, p = d.p, m = /^(\w+)=(?:gacha:)?(\d+)$/.exec(d.q || ''); if (!p) return;   // data-q＝帶到那一頁的網址參數（哪一期活動、哪個卡池）
        if (this.SRV === 'jp') {
          if (!m) this.go(p);
          else if (p === 'evinfo') this.go(p, { patch: { eiId: +m[2], eiQ: '' } });
          else if ((this.state.gachas || []).some(g => String(g.id) === m[2])) this.setState({ gachaGid: m[2] }); else this.go(p);
          return; }
        try { localStorage.setItem('sekai-srv', 'jp'); } catch (err) {}
        const u = new URL(location.href); u.searchParams.set('srv', 'jp'); u.searchParams.set('page', p); if (m) u.searchParams.set(m[1], d.q.slice(m[1].length + 1)); this.setState({ srvSwitching: 'jp' }); setTimeout(() => location.assign(u.toString()), 260); },
      onSrvTw: () => this.setSrv('tw'),
      onJpNm: e => this.setJpNm(e.currentTarget.dataset.v),
      onLangPick: e => { const v = e.currentTarget.dataset.v; this.setLang(v); clearTimeout(this._srvMT); this._srvMT = setTimeout(() => this.setState({ srvMenu: false }), 380); },
      onLangHintYes: () => this.setLang(this.state.langHint).then(() => this._guideSrvGo(0)),
      onLangHintNo: () => { this.setState({ langHint: '' }); this._guideSrvGo(0); },
      onJnAll: e => this._moreFocus(e, '.mk-card', { [e.currentTarget.dataset.k]: true }),
      onJnRetry: () => { this.setState({ jnErr: '' }); this.loadJpNow(); },
      onJnLive: () => this.jnLoadLive(),
      onTone: e => { const v = e.currentTarget.dataset.v; this._reveal(e, () => { this.setState({ tone: v }); this.applyTone(v); }); },
      onIntroPlay: () => this.playIntro('show'),
      /* 設定頁：直接指定主題（頁首的按鈕是三段輪流切）、跳到某一區、到首頁打開「自訂首頁」的資訊顯示分頁 */
      onThemeSet: e => { const v = e.currentTarget.dataset.v; if (!v || v === (this.state.theme || 'auto')) return; this._reveal(e, () => { this.setState({ theme: v }); this.applyTheme(v); }); },
      onSetJump: e => { const el = document.getElementById(e.currentTarget.dataset.id); if (el) { const smooth = this.props.motion !== 'subtle'; try { el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); } catch (er) { el.scrollIntoView(); } } },
      onSetHomeCfg: () => { this.go('home'); this.setState({ homeCfg: true, homeCfgTab: 'info' }); },
      onIntroAuto: () => { const off = !this.state.introOff; try { if (off) localStorage.setItem('sekai-intro', 'off'); else { localStorage.removeItem('sekai-intro'); localStorage.removeItem('sekai-intro-day'); } } catch (e) {} this.setState({ introOff: off }); },
      bgmOn: !!s.bgm, bgmOff: !s.bgm, bgmTitle: s.bgm ? '背景音樂：開' : '背景音樂：關', bgmLabel: s.bgm ? '開' : '關', bgmFg: s.bgm ? 'var(--accent-deep)' : 'var(--text-2)', bgmVolOn: !!s.bgm && !this._one(), bgmVol: (() => { try { const v = parseFloat(localStorage.getItem('sekai-bgm-v')); return v >= 0 ? Math.round(v * 100) : 50; } catch (e) { return 50; } })(),
      onBgm: () => { const v = !this.state.bgm; this.setState({ bgm: v }); this._bgm().then(b => b.set(v)).catch(() => { this.setState({ bgm: !v }); this._toast('背景音樂載入失敗，請稍後再試'); }); },
      bgmRows: s.bgm && window.__bgm ? [['theme', '全部隨機']].concat(window.__bgm.list.map(x => [x[0], x[1]])).map(x => ({ v: x[0], n: x[1] })) : [], bgmMode: (s.bgmS || {}).m || 'theme',
      bgmListOn: !!s.bgm && !!window.__bgm, bgmNow: (s.bgmS || {}).t || '', bgmMany: !!(s.bgmS || {}).many,
      onBgmMode: e => { if (window.__bgm) window.__bgm.mode(e.target.value); }, onBgmNext: () => { if (window.__bgm) window.__bgm.next(); },
      onBgmVol: e => { const v = +e.target.value / 100; if (window.__bgm) window.__bgm.volume(v); },
      introAutoLabel: s.introOff ? '每天自動播放：關' : '每天自動播放：開', introAutoOn: !s.introOff,
      onPushToggle: async () => {
        const s = this.state; if (s.pushBusy) return;
        this.setState({ pushBusy: true });
        try {
          const within = (pr, ms, why) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(why)), ms); })]).finally(() => clearTimeout(t)); };
          if (s.pushOn) {
            /* 關閉這條路以前沒有任何逾時：service worker 沒註冊成功時 ready 永遠不回來，按鈕就一直停在「處理中…」 */
            const reg = await within(navigator.serviceWorker.ready, 15000, 'service worker 還沒就緒，稍後再試'), cur = await reg.pushManager.getSubscription();
            if (cur) { try { await this.api('/api/push', { method: 'DELETE', body: { endpoint: cur.endpoint }, timeout: 15000 }); } catch (e) {} await cur.unsubscribe(); }
            this.setState({ pushOn: false }); try { localStorage.setItem('sekai-push', '0'); } catch (e) {}
            this._toast('已關閉這台裝置的推播');
          } else {
            const key = (s.caps || {}).push_key; if (!key) { this._toast('站方尚未設定推播金鑰'); return; }
            /* 權限要在點擊的同一個手勢裡要，先問再等 service worker */
            const perm = await within(Notification.requestPermission(), 60000, '瀏覽器沒有回應通知權限');
            if (perm !== 'granted') { this._toast('瀏覽器沒有允許通知'); return; }
            const reg = await within(navigator.serviceWorker.ready, 15000, 'service worker 還沒就緒，稍後再試');
            const sub = (await reg.pushManager.getSubscription()) || await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this._b64uBytes(key) }), 20000, '推播服務沒有回應（無痕模式不支援推播）');
            const j = sub.toJSON();
            await this.api('/api/push', { method: 'POST', body: { endpoint: sub.endpoint, keys: j.keys || {} }, timeout: 20000 });
            this.setState({ pushOn: true }); try { localStorage.setItem('sekai-push', '1'); } catch (e) {}
            this._toast('已開啟推播');
          }
        } catch (e) { this._toast('推播設定失敗：' + String(e && e.message || e).slice(0, 60)); }
        finally { this.setState({ pushBusy: false }); }
      },
      onNavFold: e => { const g = e.currentTarget.dataset.g; const f = Object.assign({}, this.state.navFold || {}); f[g] = this.navOpen(g) ? 1 : 0; this.setState({ navFold: f }); try { localStorage.setItem('sekai-nav-fold', JSON.stringify(f)); } catch (e2) {} },
      onUnitTheme: e => { const v = e.currentTarget.dataset.v || ''; this.setState({ unit: v }); this.applyUnit(v); },
      onShareCard: e => { this.shareCard(e.currentTarget.dataset.kind); },
      onIcsEvent: () => { const it = this.icsEventItem(); this.icsDownload(it ? ('sekai-event-' + it.uid.replace('event-', '')) : 'sekai-event', it ? [it] : []); },
      onIcsMonth: () => { const y = this.state.calY, m = this.state.calM, a = new Date(y, m, 1).getTime(), b = new Date(y, m + 1, 1).getTime();
        const items = this.icsGachaItems(g => this.pd(g.e).getTime() + 86400000 > a && this.pd(g.s).getTime() < b);
        (this.state.msEvents || []).filter(x => x.s && x.e && x.e > a && x.s < b).forEach(x => items.push({ uid: 'ms-' + x.k + '-' + x.id, allDay: true, title: '豆森：' + this.msEventName(x), start: x.s, end: x.e + 1, desc: x.k === 'bday' ? '生日當天 ' + new Date(x.bs || x.s).toLocaleDateString('zh-TW') : (x.d || ''), url: 'https://project-sekai-center.com/app.html?page=calendar' }));
        (this.state.supEvents || []).filter(x => x.s && x.agg && x.agg > a && x.s < b).forEach(x => items.push({ uid: 'sup-' + x.id, allDay: true, title: this.supEventName(x), start: x.s, end: x.agg + 1, desc: '結算 ' + new Date(x.agg).toLocaleString('zh-TW') + '，關閉 ' + new Date(x.c).toLocaleString('zh-TW'), url: 'https://project-sekai-center.com/app.html?page=calc&ctab=support' }));
        (this.state.songs || []).filter(x => !x.jp && x.published >= a && x.published < b).forEach(x => items.push({ uid: 'song-' + x.id, allDay: true, title: '新曲：' + x.title, start: x.published, end: x.published + 1, desc: x.composer || '', url: 'https://project-sekai-center.com/app.html?page=songs' }));
        (this.SRV === 'jp' ? [] : this.state.twExtra || []).filter(x => x.e > a && x.s < b).forEach(x => items.push({ uid: x.id, allDay: true, title: x.n, start: x.s, end: x.e + 1, desc: '台服限定 · 官方公告：' + x.note, url: 'https://project-sekai-center.com/app.html?page=calendar' }));
        (this.state.loginBonus || []).filter(x => x.e > a && x.s < b).forEach(x => items.push({ uid: 'login-' + x.id, allDay: true, title: '登入活動：' + x.n, start: x.s, end: x.e + 1, desc: '', url: 'https://project-sekai-center.com/app.html?page=calendar' }));
        (this.state.charProfiles || []).forEach(c => { if (c.m === m + 1) { const st = new Date(y, m, c.d).getTime(); items.push({ uid: 'bday-' + c.ch + '-' + y, allDay: true, title: (this.charShort(c.ch) || '#' + c.ch) + ' 的生日', start: st, end: st + 1, desc: '', url: 'https://project-sekai-center.com/app.html?page=calendar' }); } });
        this.calEvents().filter(x => x.e > a && x.s < b).forEach(x => items.push({ uid: 'event-' + x.id, title: '活動：' + (x.n || x.no) + (x.tag ? '（' + x.tag + '）' : ''), start: x.s, end: x.e, desc: x.no, url: 'https://project-sekai-center.com/app.html?page=evinfo' }));
        this.icsDownload('sekai-' + y + '-' + String(m + 1).padStart(2, '0'), items); },
      // 全部／卡池／活動三段切換（標籤是 TONES 的第三欄）
      onCalCopy: () => { const u = 'https://games.project-sekai-center.com/cal/sekai.ics'; try { navigator.clipboard.writeText(u).then(() => this._toast('已複製訂閱網址，貼到行事曆的「從網址訂閱」'), () => this._toast('複製失敗，請長按選取：' + u)); } catch (er) { this._toast('複製失敗，請長按選取：' + u); } },
      onCalPreset: e => {
        const o = this.calPreset(e.currentTarget.dataset.v);
        this.setState({ calOff: o }); try { localStorage.setItem('sekai-cal-off', JSON.stringify(o)); } catch (e2) {}
      },
      onCalTone: e => { const v = e.currentTarget.dataset.v; const o = Object.assign({}, this.state.calOff || {}); if (o[v]) delete o[v]; else o[v] = 1; this.setState({ calOff: o }); try { localStorage.setItem('sekai-cal-off', JSON.stringify(o)); } catch (e2) {} },
      onQaTpl: () => { const t = this.QA_TPL[this.state.qaKind]; if (!t) return; if (this.state.qaBody && !window.confirm('內容會被範本取代，確定？')) return; this.setState({ qaBody: t }); },
      onSkin: e => { const d = e.currentTarget.dataset.v, v = this.SKIN_KEYS.includes(d) ? d : ''; if (v === (this.state.skin || '')) return; this._reveal(e, () => { this.setState({ skin: v }); this.applySkin(v); }); },
      onVisualMode: () => { const next = this.state.vmode ? '' : 'ensemble'; this.setState({ vmode: next }); this.applyVisualMode(next); },
      onTut: e => {
        const k = e.currentTarget.dataset.i, was = e.currentTarget.getAttribute('aria-expanded') === 'true';
        this.setState(st => {
          const m = Object.assign({}, st.tOpen);
          m[k] = was ? 0 : 1;
          return { tOpen: m };
        });
      },
      onTutMore: () => this.setState({ tutMore: true }),
      // 「看完了」：記在這台裝置（sekai-tut-done，備份與雲端同步都會帶上），上面的閱讀進度跟著變
      onTutDone: e => {
        const k = e.currentTarget.dataset.i, on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
        const d = Object.assign({}, this.state.tutDone || {}); if (on) d[k] = 1; else delete d[k];
        try { localStorage.setItem('sekai-tut-done', JSON.stringify(d)); } catch (er) {}
        this.setState({ tutDone: d });
      },
      onPage: e => {
        const d = e.currentTarget.dataset, k = d.k, dir = +d.d;
        const colPages = Math.max(1, Math.ceil(this.colFiltered().length / 60));
        const ratePages = Math.max(1, Math.ceil(this.rateFiltered().length / (this.state.mobile ? 30 : 60)));   // 手機每頁 30 張，用 60 算會卡在一半頁數
        const max = k === 'gp' ? gPages : k === 'cp' ? colPages : k === 'rp' ? ratePages : sPages;
        const cur = k === 'gp' ? gp : k === 'cp' ? Math.min(this.state.cp, colPages)
                  : k === 'rp' ? Math.min(this.state.rp, ratePages) : sp;
        this.setState({ [k]: Math.min(max, Math.max(1, cur + dir)) });
        const top = k === 'gp' && document.getElementById('ga-top');   // 卡池列表前面還有「該抽哪個」：捲到列表的計數列就好
        if (top) { top.scrollIntoView({ block: 'start', behavior: this._smooth() }); return; }
        if (k !== 'cp') try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {}   // 收集室是「再顯示」往下接，不捲回頂端
      },
      onMonth: e => {
        const d = +e.currentTarget.dataset.d;
        // 換月收掉上一個月選的日期；「今天」直接選今天
        if (d === 0) { const n = new Date(); this.setState({ calY: n.getFullYear(), calM: n.getMonth(), daySel: n.getFullYear() + '-' + (n.getMonth() + 1) + '-' + n.getDate() }); return; }
        this.setState(st => {
          const m = st.calM + d;
          return { calY: st.calY + Math.floor(m / 12), calM: (m + 12) % 12, daySel: null };
        });
      },
      // 點日期後把詳情面板捲進畫面（以前面板在月曆和清單下面，點了看不到）
      onDay: e => { const k = e.currentTarget.dataset.k; this.setState(st => ({ daySel: st.daySel === k ? null : k }), () => { if (!this.state.daySel) return; setTimeout(() => { const el = document.getElementById('cal-day'); if (el) try { el.scrollIntoView({ behavior: this._smooth(), block: 'nearest' }); } catch (er) {} }, 30); }); },
      onCalMoreF: () => this.setState(st => ({ calMoreF: !st.calMoreF })),
      onDayLong: () => this.setState(st => ({ dayLong: !st.dayLong })),
      onCalItem: e => { const d = e.currentTarget.dataset; if (d.eid) this.go('evinfo', { patch: { eiId: +d.eid, eiTab: 'one', eiQ: '' } }); else if (d.gid) this.setState({ gachaGid: d.gid }); },
      onDayClose: () => this.setState({ daySel: null }),
      onRefresh: () => { this.refreshLive(true); },
      onBind: () => this.bindPid(),
      onPidRetry: () => { this.setState({ pNote: '查詢中…' }); this.loadPlayer(this.state.pid); },
      // 更換 ID：回到輸入框並帶入原本的 ID
      onPidChange: () => { const id = this.state.pid; this.setState({ pid: '', pdata: null, pNote: '', pErr: '', pidInput: String(id || '') }, () => setTimeout(() => { const el = document.querySelector('.pid-bind input'); if (el) el.focus(); }, 60)); try { localStorage.removeItem(this.PID_KEY); } catch (er) {} },
      onUnbind: () => {
        this.setState({ pid: '', pdata: null, pNote: '', pErr: '' });
        try { localStorage.removeItem(this.PID_KEY); } catch (er) {}
      }
    });
  }
}

