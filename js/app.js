class Component extends DCLogic {
  /* 頁面模板（templates/<頁>.html）：殼層的 <sc-tpl src=…> 畫到時呼叫 window.__dcTplLoad 來抓，
     抓到存進 window.__dcTpl 再重畫一次。寫成欄位是因為要在第一次 render 之前就掛好（直接開深層網址時第一次 render 就要用到）。 */
  _tplHook = (window.__dcTplLoad = src => this.loadTpl(src));
  BOOST = { 0:1, 1:5, 2:10, 3:15, 4:19, 5:23, 6:26, 7:29, 8:31, 9:33, 10:35 };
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
  SRV_JP = ['jpnow', 'wl3', 'wl3pow', 'news', 'rank', 'analysis', 'shop', 'borderdb', 'lookup', 'wlsup', 'collect', 'event', 'evinfo', 'calendar', 'gacha', 'lives', 'story', 'distrib', 'bonuscards', 'fixtures', 'mstalk', 'cardlib', 'cards', 'chars', 'materials', 'comics', 'ost', 'songs', 'sched', 'haruki', 'rate', 'art', 'skillmult', 'dolls', 'gachasim', 'bdayparty'];
  SRV_TW_ONLY = [];
  /* 日服模式照樣能用、但資料是台服的頁面：頁首提示一行，不擋也不跳走（日服的曲庫係數與譜面定數還沒有自己的版本） */
  SRV_TW_DATA = { calc: '活動 P 計算用的是台服曲庫與係數：日服獨有或較新的歌可能還沒有。', b30: 'B30 的譜面定數是台服的：日服獨有或較新的譜面可能還沒有。' };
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
        if (!seen) setTimeout(() => this.setState({ langHint: sug }), 2600);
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
    if (v === 'zh-TW' && !this._i18n) return;
    try {
      if (!this._i18n) this._i18n = await import('./js/i18n.js?v=7d3cd63a23');
      /* 英文、日文的全站詞典（各約一兩百 KB）只有選了那個語言才下載 */
      const DICTS = { en: () => import(scData('i18n-en.js')), ja: () => import(scData('i18n-ja.js')) };
      let dict = null;
      if (DICTS[v]) { try { dict = (await DICTS[v]()).I18N || null; } catch (e) { dict = null; } }
      await this._i18n.applyLang(v, dict);
      try { const w = this._wantTitle; if (w) document.title = this._i18n.tr(w); } catch (e) {}
    } catch (e) { this._toast('翻譯模組載入失敗，請稍後再試'); }
  }
  /* 日服模式下換掉頁首說明（原本寫的是台服來源） */
  SRV_SUB = {
    bdayparty: '日服豆森生日派對（祝祭の庭園）：慶典之花的流程與時程、露水與加成卡計算、累計獎勵與生日家具（日服 master）',
    news: '日服遊戲內公告（日服 master）：活動、卡池、樂曲、企劃與維護，點開是遊戲內的公告頁',
    rank: '日服即時排名與分段榜線（Haruki 日服追蹤器，約 10～20 秒更新一次）',
    borderdb: '日服歷屆終線（Sekai Viewer 與 Haruki 日服追蹤器）：依型態、團體、天數、屬性與角色交叉篩選，看各段位排行；含 T1 萬～T10 萬',
    analysis: '日服榜線預測、前百玩家的節奏與逐場紀錄、活躍度，以及第 202 期起的歷屆入榜紀錄（Haruki 日服追蹤器）',
    lookup: '用日服 Player ID 查活動的即時名次、與上一名的差距、近一小時的場數與每一場的得分（Haruki 活動追蹤器）',
    cards: '日服全部卡片（Sekai-World 日服 master）：依團體、角色、屬性、稀有度、來源篩選',
    chars: '26 位角色的檔案（日服 master）：聲優、生日、身高、學校、喜好與相關卡片',
    comics: '遊戲內小提示的一格漫畫（日服原版）',
    rate: '日服卡片勾選，即時算出各團與各稀有度的收集進度',
    songs: '日服全曲：台服曲加上日服限定曲，BPM／歌長來自社長 bot',
    event: '日服這一期一頁看完：倒數、我的名次（綁定日服 ID）、榜線、當期卡池、加分卡與劇情',
    evinfo: '日服任一期活動的時程、加成屬性與角色、活動卡、排名獎勵，WL 章節與嘉年華隊伍（日服 master）',
    calendar: '日服的卡池、活動、虛擬 Live 與豆森活動日曆（日本時間）',
    gacha: '日服卡池列表：近兩年的卡池與 PU 卡（日服 master，日本時間）',
    lives: '日服歷代虛擬 Live 的期間、場次、歌單與出演角色',
    story: '活動、主線、卡片、區域對話、個人與特別劇情：日服原文，可播語音',
    distrib: '日服卡池與活動的時間分布甘特圖',
    bonuscards: '日服各活動的加成卡一覽',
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
    ['sekai-app-pid', '綁定的玩家 ID'], ['sekai-app-pid-jp', '綁定的日服玩家 ID'], ['sekai-app-goal', '活動P 目標'], ['sekai-contrib', '榜線回報開關'], ['sekai-app-cur', '活動P 目前'],
    ['sekai-cards-own', '收集率:持有卡片'], ['sekai-mst-done', '豆森對話:已看過'], ['sekai-mst-own', '豆森對話:已擁有的家具'],
    ['sekai-fav', '收藏與待辦'], ['sekai-calc-presets', '計算中心:我的設定'], ['sekai-rs-presets', '跑榜工作室:儲存設定'],
    ['sekai-b30-marks', 'B30:成績'], ['sekai-b30-name', 'B30:顯示名稱'],
    ['sekai-b30-zh', 'B30:曲名語言'], ['sekai-b30-fmt', 'B30:定數格式'],
    ['sekai-b30-dec', 'B30:小數位數'], ['sekai-b30-ex', 'B30:紅譜定數來源'], ['sekai-ai-dual', 'AI:雙路並行'],
    ['sekai-shop-owned', '儲值分析:已購買'], ['sekai-shop-price-ov', '儲值分析:自填價格'],
    ['sekai-shop-roleid', '儲值分析:官網 role_id'], ['sekai-shop-webcart', '儲值分析:選購清單'],
    ['sekai-shop-owned-jp', '儲值分析:已購買（日服）'], ['sekai-shop-price-ov-jp', '儲值分析:自填價格（日服）'],
    ['sekai-base-ep', 'EP 計算器設定'], ['sekai-cards-lv', '收集率:專精與技能等級'], ['sekai-hk-asset', 'Haruki 專區:素材節點'], ['sekai-theme', '主題'], ['sekai-tone', '配色風格'], ['sekai-visual', '視覺模式'], ['sekai-skin', '顯示版本'], ['sekai-unit', '團體主題色'], ['sekai-srv', '伺服器（台服／日服）'], ['sekai-lang', '介面語言']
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
      const allow = new Set(this.BK_KEYS.map(x => x[0]));
      let n = 0, skip = 0;
      Object.keys(d).forEach(k => {
        if (!allow.has(k)) { skip++; return; }
        try { localStorage.setItem(k, String(d[k])); n++; } catch (e) {}
      });
      this.setState({ bkMsg: '已還原 ' + n + ' 項' + (skip ? '（略過 ' + skip + ' 項不認得的）' : '') + '，即將重新載入…' });
      setTimeout(() => location.reload(), 900);
    };
    fr.readAsText(file);
  }

  CARD_KEY = 'sekai-cards-own';
  /* 每張卡的專精與技能等級,跟持有清單分開存。
     不能塞進 CARD_KEY —— 那是 bitmap，一張卡只有一個 bit，而且它同時是
     分享碼，格式一改所有人手上的舊碼就失效了。 */
  LV_KEY = 'sekai-cards-lv';
  // cards-index.js 的 UNITS 順序 → 站內 UNITS 的鍵
  UNIT_OF = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
  RARITY = [[4, '★4'], [9, '生日'], [3, '★3'], [2, '★2'], [1, '★1']];
  SUPPLYN = ['常駐', '生日限定', '期間限定', '彩FES限定', 'BLOOMFES限定', '團體活動限定', '聯動限定'];

  /* 顯示版本：原版（''）以外的八個。後六個是各團體的セカイ（<html> 另外掛 skin-sekai），預設記號色 = 那一團的顏色，
     選了「團體主題色」就換成那一團（unit-* 在這六版照常掛） */
  SKIN_KEYS = ['literary', 'stage', 'notebook', 'idol', 'street', 'park', 'void', 'track'];
  SKIN_SEKAI = { notebook: 'ln', idol: 'mmj', street: 'vbs', park: 'wxs', void: 'n25', track: 'vs' };
  // 瀏覽器頂列顏色 [淺, 深]（app.html 頁首的小腳本有同一份）
  SKIN_TC = { literary: ['#eceef2', '#0c0f1b'], stage: ['#eceef1', '#0a0b0d'], notebook: ['#f4f1e8', '#1c2622'], idol: ['#fbf5fa', '#140f24'],
    street: ['#e8e5de', '#0e0e10'], park: ['#f3e8d0', '#1a1320'], void: ['#f1f1f3', '#111114'], track: ['#e9edef', '#14181b'] };
  SKIN_NOTE = {
    notebook: '筆記本版的螢光筆跟著「團體主題色」走，沒選就是 Leo/need 的藍；配色風格與合鳴只在原版生效。',
    idol: '偶像版的應援棒跟著「團體主題色」走，沒選就是 MMJ 的綠；配色風格與合鳴只在原版生效。',
    street: '街頭版的噴漆跟著「團體主題色」走，沒選就是 VBS 的紅；配色風格與合鳴只在原版生效。',
    park: '樂園版的燈泡跟著「團體主題色」走，沒選就是ワンダショ的黃；配色風格與合鳴只在原版生效。',
    void: '留白版唯一的顏色跟著「團體主題色」走，沒選就是ニーゴ的紫；配色風格與合鳴只在原版生效。',
    track: '音軌版的音符方塊跟著「團體主題色」走，沒選就是虛擬歌手的青綠；配色風格與合鳴只在原版生效。'
  };

  UNITS = {
    ln:  { n:'Leo/need', c:'#4455dd', t:'#fff', keys:['LN'] },
    mmj: { n:'MMJ', c:'#88cc44', t:'#1d2610', keys:['MMJ'] },
    vbs: { n:'VBS', c:'#ee6644', t:'#2b1410', keys:['VBS'] },
    wxs: { n:'ワンダショ', c:'#ffbb33', t:'#2b2208', keys:['WS'] },
    n25: { n:'ニーゴ', c:'#aa66cc', t:'#1e1030', keys:['25時'] },
    vs:  { n:'VIRTUAL SINGER', c:'#44cccc', t:'#0c2b29', keys:['VS', '無副團'] }
  };
  TONES = [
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
    assistant: '站內助手還在測試：AI 的回答可能有誤或過時，榜線、卡池、活動等重要資訊請以遊戲內公告與站上資料為準。',
  };
  PAGES = {
    home:     ['首頁', '當期活動、遊戲通知、主要卡池與我的進度'],
    event:    ['活動總覽', '本期活動一頁看完：倒數、我的名次、榜線預測、當期卡池、加分卡與劇情'],
    evinfo:   ['活動資料', '任一期活動的時程、加成屬性與角色、活動卡（抽卡／活動商店）、排名獎勵，WL 章節與嘉年華隊伍'],
    jpnow:    ['日服現況', '日服目前的版本、進行中的活動與即時榜線、開放中的卡池、新曲，以及網路上的日服資源'],
    sched:    ['排程預測', '台服照日服同一天加一年、日服照自己的年度排程：未來活動與卡池的預測時間（含日服還沒公布的），逐期回測命中率與延遲歷史'],
    favs:     ['收藏與待辦', '星號收藏的卡片、角色、家具、歌曲與卡池，加上還沒做完的事：跑榜目標、豆森缺的家具、未讀通知'],
    calendar: ['活動日曆', '卡池開放期間（台服預測時間）'],
    gacha:    ['卡池列表', '台服預測卡池 235 筆，資料至 2027/6'],
    songs:    ['歌曲清單', '台服全曲（Haruki 台服 master）＋日服未實裝曲（Sekai-World 日服 master），BPM／歌長來自社長 bot'],
    rank:     ['活動排名', '即時排名與分段榜線（HiSekai API）'],
    calc:     ['計算中心', 'EP 精算 · 效率排行 · 摸魚表 · 活動試算 · 倍率 · 天井 · 烤森 · 排位'],
    deckpro:  ['進階計算', '綜合力 · 組卡優化 · 分數估算 · 跑榜工作室（完整引擎，即時抓主資料庫）'],
    mystudio: ['豆森工作室', '圖片轉彩色方塊像素畫：材料、步驟、設計圖、建造播放；等距 3D 家具擺設模擬（照遊戲場地格數、可堆疊）；角色生日看板'],
    profile:  ['帳號分析', 'Player ID 一填：綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料，兩帳號並排比較'],
    plan:     ['存石規劃', '未來一年每一池的 PU 卡與你的持卡對照，水晶收支推算到每池能存幾抽，勾想抽的池看會不會不夠'],
    namecard: ['名片拼圖', '上傳任何圖片，自動拆成自訂名片能用的圖形：每一步的形狀、位置、大小、角度、顏色與透明度，照著一層層疊就能拼出來'],
    shop:     ['儲值分析', '商城全商品 CP 值 · 月卡通行證攤提 · 智慧推薦最省錢購買組合'],
    b30:      ['B30 產生器', 'Best 30 実効值圖卡(Unibot 風格版面),可下載 PNG'],
    haruki:   ['Haruki 專區', '用你在 Haruki 工具箱的遊戲資料：活動最佳組卡、角色等級 EXP，以及 master、素材與 API 資源'],
    tut:      ['教學大全', '123 則問答：養成、車隊、衝榜與音遊練習'],
    gachasim: ['抽卡模擬', '依官方機率模型模擬抽卡（可選期數與卡池）'],
    collect:  ['收集室', '貼圖與稱號圖鑑（台服主資料庫 · 官方素材）'],
    rate:     ['收集率', '卡片圖鑑勾選，即時算出各團與各稀有度的收集進度'],
    analysis: ['分析中心', '榜線終線預測與玩家節奏剖析'],
    res:      ['資源連結', '官方、資訊站、社群、Wiki 與工具'],
    borderdb: ['榜線資料庫', '歷期榜線交叉篩選與各段位排行'],
    credits:  ['製作與致謝', '共同作者、合作夥伴與感謝名單'],
    whatsnew: ['功能介紹', '本站所有功能一覽與快速前往'],
    account:  ['我的帳號', '登入後雲端同步設定，並管理偵測訂閱與通知'],
    settings: ['設定', '伺服器與語言、Player ID、歌曲音源、主題與顯示版本、首頁與側欄的版面、備份：全站的設定都在這一頁'],
    android:  ['Android App', '把資源中心裝成手機 App：全螢幕、長按圖示直達活動、圖鑑、工具，通知與離線瀏覽都能用'],
    mac:      ['Mac App', '把資源中心裝成 Mac 原生 App：選單列快捷鍵、關視窗音樂照播、Dock 直達待機畫面與各空間'],
    status:   ['系統狀態', '資料管線的執行狀況、即時排名來源是否正常、逐局追蹤器與各資料檔最近更新的日期'],
    recap:    ['活動回顧', '結算後的一期一報：最終榜線與歷屆對照、各段位走勢與每日增量、前百、你的名次曲線，以及預測準不準'],
    accuracy: ['預測準確度', '榜線終線預測的留一法回測：每一期在 25／50／75／90% 進度的預測跟官方終線差多少，對照線性外推與賽前先驗'],
    car:      ['私車排班', '菜根機器人的車隊班表：三車分開排班、報班與推手標記（Discord 或綁定 QQ 登入）'],
    bot:      ['菜根機器人', '車隊排班、查榜、點歌的機器人：Discord、QQ、網頁三邊同步，附指令清單圖'],
    admin:    ['管理後台', '使用者審核、站台統計與 Claude 助手'],
    assistant:['站內助手', '用問的就好：榜線、卡池、編組、規劃，它會自己去查站上的資料'],
    notices:  ['通知', '偵測訂閱觸發時的站內通知'],
    qa:       ['提問所', '提問與討論串；看不用登入，發文要核准的帳號'],
    cardlib:  ['卡片技能庫', '逐張卡的技能敘述與各等級數值（官方 master 資料）'],
    art:      ['卡面下載', '超高清原圖直連（特訓前後與去背立繪，官方素材庫）'],
    wlsup:    ['WL 後排加成', 'World Link 支援隊伍加成試算與最佳組合；終章另有主隊與總加成試算'],
    skillmult:['理論技能倍率表', '各團各色「同團同色」最佳五人隊的推隊倍率，台服當前與日服最新進度並列；另有同團不限色、同色不限團'],
    wl3:      ['WL3 專區', 'World Link 3 一頁看完：台服開跑倒數與每一章的時程、規則變化與滿配加成、日服每一章的最終榜線、26 張 WL3 限定卡與相關卡池，以及 WL 工具的入口'],
    wl3pow:   ['WL3 計算器', 'WL3 全部期數：綜合力怎麼碰到 33.6 萬上限（區域道具、MySekai 大門、玩偶），加上每一章的後排支援隊加成與終章主隊加成'],
    dolls:    ['月卡玩偶', '豆森娃月列表與輪替'],
    bdayparty:['豆森生日派對', '慶典之花的流程與時程、露水與加成卡計算、累計獎勵（LIVE BONUS 飲料、練習譜 EXP）與生日家具'],
    bonuscards:['加分卡參考', '各活動的加成卡一覽'],
    lookup:   ['玩家查詢', '用 ID 查任一玩家的公開資料與編組'],
    distrib:  ['活動分布', '歷屆卡池與活動的時間分布甘特圖：可切卡池／活動、範圍，滑過看說明、點條開詳情'],
    cards:    ['卡片圖鑑', '台服全部卡片：依團體、角色、屬性、稀有度、來源篩選，看滿等數值、技能與釋出日'],
    chars:    ['角色圖鑑', '26 位角色的檔案：聲優、生日、身高、學校、喜好與相關卡片'],
    fixtures: ['家具圖鑑', 'MySekai 家具：分類、標籤、尺寸、顏色與製作素材'],
    costumes: ['服裝圖鑑', '台服全部 3D 服裝：部位、配色、可穿角色、來源、設計者與相關卡片'],
    karaoke:  ['練歌房', '選一首歌跟著唱：完整版音樂與 MV、遊戲版所有演唱版本，一鍵去人聲變伴奏，歌詞逐句亮起，附中文翻譯與羅馬拼音'],
    cos3d:    ['3D 試衣間', '選角色試穿遊戲裡的 3D 服裝、髮型與頭飾：換配色、轉角度、放大看細節、存成圖片'],
    exchanges:['兌換所', '台服每個兌換所的全部兌換項目：換得到什麼、要多少素材、上限與期間'],
    mstalk:   ['豆森對話', 'MySekai 角色對話清單：勾選看過的對話，一眼看出還缺哪些家具'],
    materials:['素材圖鑑', '養成素材與 MySekai 素材一覽'],
    comics:   ['一格漫畫', '遊戲內小提示的一格漫畫（台服翻譯版）'],
    ost:      ['原聲帶', '遊戲內 BGM：區域、劇情、Live 與卡池音樂，站內直接播放'],
    lives:    ['虛擬 Live', '歷代虛擬 Live 的期間、場次、歌單與出演角色'],
    news:     ['遊戲公告', '台服遊戲內公告一覽，可依類型篩選與搜尋'],
    story:    ['劇情閱讀器', '活動、主線、卡片、區域對話、個人與特別劇情：台服翻譯文本，可播語音'],
    guesswho: ['猜角色', '看一小塊卡面猜是誰：十題一局，猜得越快分數越高'],
    guessjacket:['猜封面', '看一小塊曲繪猜歌名：十題一局，可調選項數與難度'],
    stickers: ['貼圖製作器', '官方貼圖或自己的圖加上文字，匯出 PNG 或直接複製'],
    songcard: ['樂曲追加圖產生器', '官方風格的「樂曲追加決定」圖：選曲自動帶入曲圖、創作者、MV、APPEND 與演唱陣容，附片假名轉換器'],
    chart:    ['譜面預覽產生器', '整首譜面攤成一張直欄式的圖：官方譜面檔直接畫，附每小節 combo、BPM 與技能點'],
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
              ['calendar', '時程與卡池', '#3ee0a8', ['gacha', 'sched', 'distrib', 'news', 'lives']], ['wl3', 'World Link', '#3f8cff', ['wl3pow', 'wlsup']], ['car', '車隊', '#9aa9ff', ['bot']]]],
    ['圖鑑', [['cards', '卡片', '#7fb4f7', ['cardlib', 'art', 'bonuscards', 'skillmult']], ['chars', '角色與服裝', '#ff9db4', ['costumes', 'cos3d', 'collect']],
              ['songs', '歌曲', '#c39df2', ['ost', 'karaoke']], ['story', '劇情與漫畫', '#9aa9ff', ['comics']], ['fixtures', '豆森 MySekai', '#b8e561', ['mstalk', 'bdayparty', 'dolls']], ['materials', '素材與兌換', '#ffc46b', ['exchanges']]]],
    ['工具', [['calc', '計算中心', '#7fb4f7', ['deckpro']], ['gachasim', '抽卡與存石', '#c39df2', ['plan', 'shop']],
              ['b30', '製作', '#5ec9f2', ['mystudio', 'namecard', 'stickers', 'songcard', 'chart']], ['guesswho', '小遊戲', '#ffd94d', ['guessjacket']]]],
    ['我的', [['profile', '我的帳號分析', '#f0a8d0', ['rate', 'haruki']], ['account', '帳號與設定', '#8be0d0', ['settings', 'admin']],
              ['tut', '說明與社群', '#b8e561', ['assistant', 'qa', 'whatsnew', 'res', 'credits', 'status', 'android', 'mac']]]],
  ];
  /* 特別專案：獨立設計的作品頁（不在 PAGES 表裡，go() 看到 x_ 前綴就直接換頁）。2.0 放進所屬家族的樞紐卡片，
     當成那個家族的「延伸」；EXTRA_FAM 是 [專案 id → 所屬家族入口]。手機「更多」選單底部照舊列一次。 */
  EXTRA_FAM = { x_starmap: 'songs', x_soundprint: 'songs', x_theater: 'rank', x_echoes: 'guesswho', x_live2d: 'chars', x_assets: 'chars', x_intro: 'tut', x_standby: 'tut' };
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
  pageOfPath(path) {
    const seg = String(path || '').split('/').filter(Boolean); if (!seg.length) return null;
    const gi = this.SPACE_SLUG.indexOf(seg[0]);
    if (gi < 0) return seg.length === 1 && this.PAGES[seg[0]] ? seg[0] : null;   // 舊的 /songs 形式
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
      if (tb && on && tb.scrollWidth > tb.clientWidth + 2) { const a = tb.getBoundingClientRect(), b = on.getBoundingClientRect(); tb.scrollLeft += (b.left - a.left) - (tb.clientWidth - b.width) / 2; } } catch (e) {} };
    requestAnimationFrame(run); setTimeout(run, 400);
  }
  famTabs(p) {
    const f = this._famIndex()[p]; if (!f) return [];
    const me = this.state.me;
    // 站內助手、通知沒登入也列出來（進去會看到登入提示，不然沒登入的人根本不知道有這些功能）；後台只給管理員，或正在後台頁時（才有選到的分頁）
    return [f[0]].concat(f[3]).filter(id => this.PAGES[id] && !(id === 'admin' && !(me && me.is_admin) && id !== p));
  }
  hubOf(p) { const f = this.famOf(p) || p; for (const k in this.HUBS) if (this.HUBS[k].includes(f)) return k; return null; }
  /* 卡片查詢語法：搜尋框可以直接打「mmj 藍 限定 2025」這種組合，認得出的字當篩選、其餘當卡名關鍵字。
     團體：ln／mmj／vbs／ws／25／vs（含中日文別名）；角色：站內短名與常見羅馬拼音／縮寫；
     屬性：紅藍綠黃紫或 cute／cool／pure／happy／mysterious；稀有度：4／四星／★4／生日；
     來源：限定／常駐／fes／期間限定／聯動；年份：2025／2025年／今年／去年 */
  Q_UNIT = { ln: 'ln', leo: 'ln', leoneed: 'ln', 'leo/need': 'ln', mmj: 'mmj', more: 'mmj', morejump: 'mmj', vbs: 'vbs', vivid: 'vbs', vividbad: 'vbs', ws: 'wxs', wxs: 'wxs', wonder: 'wxs', wonderlands: 'wxs', 'ワンダショ': 'wxs', 'ニーゴ': 'n25', '25': 'n25', n25: 'n25', '25時': 'n25', niigo: 'n25', nightcord: 'n25', vs: 'vs', virtual: 'vs', 'v家': 'vs', 'vsinger': 'vs' };
  Q_CHAR = { ichika: 1, ick: 1, saki: 2, honami: 3, hnm: 3, shiho: 4, shh: 4, minori: 5, mnr: 5, haruka: 6, hrk: 6, airi: 7, shizuku: 8, szk: 8, kohane: 9, khn: 9, an: 10, akito: 11, akt: 11, toya: 12, touya: 12, tsukasa: 13, tks: 13, emu: 14, nene: 15, rui: 16, kanade: 17, knd: 17, mafuyu: 18, mfy: 18, ena: 19, mizuki: 20, mzk: 20, miku: 21, rin: 22, len: 23, luka: 24, meiko: 25, kaito: 26 };
  Q_ATTR = { '紅': 3, red: 3, cute: 3, '可愛': 3, '藍': 0, blue: 0, cool: 0, '帥氣': 0, '綠': 4, green: 4, pure: 4, '純真': 4, '黃': 1, yellow: 1, happy: 1, '快樂': 1, '紫': 2, purple: 2, mysterious: 2, '神秘': 2 };
  Q_RAR = { '4': 4, '四星': 4, '★4': 4, '4星': 4, '3': 3, '三星': 3, '★3': 3, '3星': 3, '2': 2, '二星': 2, '★2': 2, '1': 1, '一星': 1, '★1': 1, '生日': 9, bd: 9, birthday: 9, '生日卡': 9 };
  Q_SUP = { '限定': [2, 3, 4, 5, 6], limited: [2, 3, 4, 5, 6], '常駐': [0], normal: [0], fes: [3, 4], 'フェス': [3, 4], '彩fes': [3], 'bfes': [4], '花fes': [4], '期間限定': [2], '聯動': [6], collab: [6], '團限': [5], '團體限定': [5] };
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
  }
  /* 圈內用語 → 站上功能 → 對應工具（五百多條，給站內助手與說明小幫手查）：放在 data/aliases.js，
     那兩個模組載入時才一起載（loadAliases），不再算進每個訪客開站要下載的主程式。 */
  get ALIASES() { return this._aliases || []; }
  loadAliases() {
    if (!this._aliasP) this._aliasP = import(scData('aliases.js')).then(m => { this._aliases = m.ALIASES || []; return this._aliases; }).catch(e => { this.teleErr('data aliases.js：' + ((e && e.message) || ''), 'dat'); this._aliasP = null; return []; });
    return this._aliasP;
  }

  /* 菜根機器人介紹頁（page=bot）。圖在 /bot-img/，換圖時把 BOT_IMG_VER 一起改掉才會破快取。 */
  BOT_IMG_VER = '20261016b';
  BOT_SHEET_DATE = '2026.10.16';
  BOT_SHEETS = [['淺藍', '淺色'], ['粉紫', '淺色'], ['灰藍', '淺色'], ['暖橘', '淺色'], ['草綠', '淺色'], ['糖果粉', '淺色'], ['薰衣草', '淺色'], ['夜色', '深色']];
  BOT_STATS = [{ k: '三邊', v: 'Discord、QQ、網頁同一張班表' }, { k: '三車', v: '同一群平行排班' }, { k: '快捷', v: '打 h20-24 就報班' }, { k: '手機', v: '網頁排班手機也能用' }];
  BOT_FEATURES = [
    { t: '報班與自動排位', d: '打 h20-24 就報進去，S6、雙開、外援各有寫法。依倍率自動排位，滿了進候補，有人砍班自動遞補。' },
    { t: '三車平行', d: '同一個群開到三台車，各車分開排班、分開鎖班；指令後面加車號，或在綁定的頻道直接報。橋接／合班的隊也能多車，整組共用。' },
    { t: '遊戲情報推播', d: '遊戲公告、Virtual Live、活動、卡池自動發到頻道，啟用時自動建通知身份組與領取面板。Live 開演前私訊領了身份組的人，按「看過了」就不再提醒；活動、卡池結束前 @ 提醒。打 /公告 遊戲情報 操作:排期 先看接下來會發什麼。', isNew: true },
    { t: '同車與多開', d: '時段已經有跑者時，跑者可以打 r20-24 同車（掛成第二跑者，佔 P2、班表標「跑」）或 r20-24 多開（另開一台車，沒開就自動多開）；QQ 打 /r 20-24 同车／多开，網頁按「同車」「多開」。車隊預設可設成問我、同車或多開。', isNew: true },
    { t: '排班規則', d: '排位順序、倍率級距、雙開三開怎麼排、最低上車倍率、當天截止時間、每時段收幾人、每人每天上限與連續時數、取消期限、滿班自動鎖，全部在網頁「設定」調，每台車可以不一樣；報班被擋時機器人直接講原因。', isNew: true },
    { t: '清單風班表與插畫圖庫', d: '美圖班表多了清單風版型：角色插畫加霧面卡片。插畫可以上傳多張輪換（每天換、隨機、固定），Discord 打 /班表 背景，網頁「設定 › 班表插畫」也能傳；主色跟著插畫或 /班表 配色。', isNew: true },
    { t: 'Google 試算表三方合併', d: '班表、時數、成員各一個分頁；逐格比對：表上被改的格子寫回機器人，沒人動的格子以機器人為準（Discord 剛報的班不會被舊表蓋掉）。第一次同步選方向，設定卡片有步驟引導、檢查連線、變更紀錄與一鍵復原。', isNew: true },
    { t: '色段參數與即時預覽', d: '色段監控的門檻與各項參數在網頁「統計 › 色段監控」調，改了會即時預覽警報結果，不用再回 Discord 打指令。', isNew: true },
    { t: '一鍵建設與教學', d: '/系統 建設 一鍵建好頻道、身份組與各頻道的教學；內容改版後重跑一次，教學原地更新不重貼。建了 #遊戲情報 頻道會順便啟用推播。', isNew: true },
    { t: '車隊模式與指定跑者', d: '多位跑者輪流開車：每個時段的 P1 各自指定，可從成員池挑，也能直接打外援的名字。' },
    { t: '跑者自行報跑', d: '管理員開放之後，登記過跑者倍率的成員可以自己開班：Discord 打 r20-24、QQ 打 /r 20-24，網頁按「我來開車」。' },
    { t: '排班身份組', d: '管理員指定一個 Discord 身分組，有它的人可以開班、換人、鎖班、確認、指定跑者，網頁的班表分頁跟管理員一樣；但不能改任何設定。' },
    { t: '班表圖顯示 P1', d: '車隊模式下可以選擇讓班表圖每個時段多一欄 P1（誰開車），有指定的跑者用主色標示；私車模式維持原樣。' },
    { t: '網頁排班', d: '看板拖拉換人、推手標記、鎖班與開放報班，手機也能用。成員只看得到自己所在的車隊。' },
    { t: '過往班表', d: '換期之後舊班表照樣查得到：Discord、QQ、網頁都能指定日期，連當時是誰開車都留著。' },
    { t: '查榜', d: '即時名次、時速、分段榜線與角色章節榜，算出到目標分數還差幾場；T100 直接取前百榜的第 100 名。過往期數的最終榜線也查得到：Discord 打 140b，QQ 打 /榜线 140。' },
    { t: 'Haruki 抓包', d: '成員用 Haruki 工具箱上傳自己的存檔、打開公開 API 後，機器人就讀得到完整隊伍與技能等級，倍率一模一樣。Discord 打 /查詢 抓包 看教學，QQ 打 /抓包。' },
    { t: '時數統計', d: '推車、S6、支援與開車時數分開計算，試算表的「時數」分頁也會跟著同步。' },
    { t: 'Discord 與 QQ 互通', d: '兩邊共用一張班表，群訊息可以互通，Discord 端會顯示發言者的 QQ 頭像。QQ 每小時 :55 提醒下一班的人。' },
    { t: 'QQ 小號', d: '一般 QQ 帳號進群當第二隻機器人：不用 @，裸打 h20-24 就報班；提醒真的 @ 到 QQ 號；管理員直接打房號，群名就改成「房號-原名」。跟官方機器人共用同一份名冊與班表，任何人 @ 官方機器人一次就自動對上。' },
    { t: '點歌與語音播報', d: 'YouTube 網址或關鍵字點歌，網頁也能排隊、跳過、調音量；音質上限可調，網路不穩時調低比較不會斷。' },
    { t: '語音錄音', d: '管理員可以錄下語音頻道的對話。開始時一定會公告、機器人暱稱也會標示，不提供安靜錄音。實驗功能。' },
    { t: '伺服器事件記錄', d: '訊息刪改、成員進出、語音動態、頻道與身分組變更，回報到指定頻道；各類別可以分開開關。' },
  ];
  BOT_SIDES = [
    { n: 'Discord', s: '頻道直接打字，或用斜線指令', c: '#5865f2', rows: [
      { c: 'h20-24', d: '報推手班；s 是 S6、d 是雙開' }, { c: 'x20-24', d: '取消自己的班' }, { c: 'sch9/13', d: '看那天的班表，過去的也行' },
      { c: 't100', d: '第 100 名現在幾分' }, { c: '/班表 跑者', d: '管理員指定某些時段由誰開車' }, { c: 'r20-24', d: '跑者自己報跑（要管理員先開放）' }, { c: '/設定 排班身份組', d: '指定能排班、不能改設定的身分組' }] },
    { n: 'QQ 群', s: '官方機器人要 @，小號免 @；指令用簡體', c: '#12a9c2', rows: [
      { c: '/h 20-24', d: '報推手班；/s 是 S6、/d 是雙開' }, { c: '/砍 20-24', d: '取消自己的班' }, { c: '/班表 明天', d: '出一張班表圖' },
      { c: '/排名 100', d: '查名次與分數' }, { c: '/榜线 140', d: '第 140 期的最終榜線' }, { c: '/报跑 20-24 小明', d: '管理員報跑順便指定跑者' }, { c: '/r 20-24', d: '跑者自己報跑（要管理員先開放）' }, { c: 'h20-24', d: '群裡有小號時裸打也收，不用 @' }] },
    { n: '網頁', s: '左側「車隊」裡的私車排班', c: '#8a6fe0', rows: [
      { c: '班表', d: '每一列右邊一鍵報班、砍班' }, { c: '看板', d: '管理員直接拖拉換人' }, { c: '統計', d: '缺額分析與任一天的歷史班表' },
      { c: '點歌', d: '搜尋、排隊、跳過、調音量' }, { c: '設定', d: '班表行為、權限、試算表、語音、事件記錄' }, { c: '我來開車', d: '跑者在每一列自己報跑、取消報跑' }] },
  ];
  BOT_STEPS = [
    { n: '1', t: '登記名字與倍率', rows: [{ c: '%小明 h3.88', d: 'Discord' }, { c: '/登记 小明 h3.88', d: 'QQ' }], note: 'S6 倍率用 s，雙開用 d，跑者用 r。' },
    { n: '2', t: '綁定遊戲 ID', rows: [{ c: 'myid 12345678', d: 'Discord' }, { c: '/绑定 12345678', d: 'QQ' }], note: '綁了之後查排名、查自己才找得到你。' },
    { n: '3', t: '等跑者先報跑', rows: [{ c: 'bgn20-24', d: 'Discord 管理員' }, { c: '/报跑 20-24', d: 'QQ 管理員' }], note: '時段還沒人報跑，推手報不進去。「報班沒反應」多半就是這個。' },
  ];
  /* 介紹頁的「指令導覽」：左邊情境分類、右邊模擬聊天視窗。
     每條：t 標題、dc Discord 寫法、qq QQ 寫法（沒有就留空，畫面會退到另一邊並註明 qn）、
     r 模擬回覆（繁體，Discord）、rq QQ 的簡體回覆（沒有就用 r）、x 解說、v 常見變化 [[寫法, 說明]]。
     網頁那一類沒有打字：ui 是要按的按鈕、w 是在哪裡。QQ 小號裸打的那條 noAt＝使用者泡泡不帶 @。
     回覆全是假資料，只示意機器人會回什麼，不打任何 API。 */
  CMD_TOUR = [
    { id: 'first', n: '第一次用', items: [
      { t: '登記名字與倍率', dc: '%小明 h3.88', qq: '/登记 小明 h3.88', r: ['已登記：小明', '推手倍率 3.88', '之後報班會用這個倍率排位'], rq: ['已登记：小明', '推手倍率 3.88', '之后报班会用这个倍率排位'],
        x: '把名字和推手倍率登記進名冊。沒登記的人報班一定會被擋，所以這是第一步。', v: [['%小明 s3.95', 'S6 倍率'], ['%小明 d3.60', '雙開倍率'], ['%小明 r3.40', '跑者倍率（要自己報跑才需要）'], ['/登记 小明 s3.95', 'QQ 登記 S6']] },
      { t: '綁定遊戲 ID', dc: 'myid 12345678', qq: '/绑定 12345678', r: ['已綁定 Player ID 12345678', '查排名、查自己（m）會直接找到你'], rq: ['已绑定 Player ID 12345678', '查排名、查自己会直接找到你'],
        x: '把 Discord／QQ 帳號跟遊戲 Player ID 綁在一起，之後 m、/我的 才知道要查誰。', v: [['myid2 12345678', '綁第二個帳號'], ['m', '綁好之後查自己的名次']] },
      { t: '等跑者先報跑', dc: 'bgn20-24', qq: '/报跑 20-24', r: ['已開班：今天 20-24', '跑者：跑者A', '推手現在可以報班了'], rq: ['已开班：今天 20-24', '跑者：跑者A', '推手现在可以报班了'],
        x: '管理員（或跑者）先宣告這段要跑，推手才報得進去。「報班沒反應」多半是這一步還沒做。', v: [['bgn20-24 明天', '開明天的班'], ['r20-24', '跑者自己報跑（要管理員先開放）'], ['/报跑 20-24 小明', 'QQ 報跑順便指定跑者']] },
    ] },
    { id: 'apply', n: '報班', items: [
      { t: '報推手班', dc: 'h20-24', qq: '/h 20-24', r: ['已報班：今天 20-24 推手', '20-21 P2　21-22 P2　22-23 P3　23-24 P3', '倍率 3.88，依倍率自動排位；滿了會進候補'], rq: ['已报班：今天 20-24 推手', '20-21 P2　21-22 P2　22-23 P3　23-24 P3', '倍率 3.88，依倍率自动排位；满了会进候补'],
        x: 'h＝推手，20-24＝20 點到 24 點，一次報四個小時。位置依倍率自動排，不用自己挑。', v: [['h20-22,23-24', '兩段分開報'], ['h20-24 明天', '報別天，也認 4/12、+1'], ['h20-24 21點才上', '後面接的字是備註'], ['h20-24 2車', '報進二車'], ['s20-24', 'S6 班'], ['d20-24', '雙開']] },
      { t: '報 S6 班', dc: 's20-24', qq: '/s 20-24', r: ['已報班：今天 20-24 S6', '用你登記的 S6 倍率 3.95', 'S6 一個時段只排一位'], rq: ['已报班：今天 20-24 S6', '用你登记的 S6 倍率 3.95', 'S6 一个时段只排一位'],
        x: 's 開頭就是 S6 班；要先登記過 S6 倍率（%名字 s3.95）才報得進去。', v: [['s20-22', '只報兩小時'], ['%小明 s3.95', '先登記 S6 倍率'], ['/s 20-24', 'QQ 寫法']] },
      { t: '報雙開', dc: 'd20-24', qq: '/d 20-24', r: ['已報班：今天 20-24 雙開', '你一個人佔兩格：小明、小明(2開)', '用二開倍率 3.60 排位'], rq: ['已报班：今天 20-24 双开', '你一个人占两格：小明、小明(2开)', '用二开倍率 3.60 排位'],
        x: 'd＝雙開，一個人同時佔兩個位置；要先登記雙開倍率。', v: [['%小明 d3.60', '先登記雙開倍率'], ['d20-24 明天', '報明天']] },
      { t: '報別天', dc: 'h20-24 明天', qq: '/h 20-24 明天', r: ['已報班：明天 20-24 推手', '20-21 P2　21-22 P2　22-23 P2　23-24 P2'], rq: ['已报班：明天 20-24 推手', '20-21 P2　21-22 P2　22-23 P2　23-24 P2'],
        x: '時段後面接日期就是報那一天；不寫就是今天。', v: [['h20-24 4/12', '月／日'], ['h20-24 +2', '後天'], ['h20-24 2026-04-25', '完整日期'], ['/h 20-24 5/11 晚点到', 'QQ 日期＋備註']] },
      { t: '報進二車', dc: 'h20-24 2車', qq: '/h 20-24 2车', r: ['已報班：二車 今天 20-24 推手', '20-21 P2　21-22 P3　22-23 P3　23-24 P3'], rq: ['已报班：二车 今天 20-24 推手', '20-21 P2　21-22 P3　22-23 P3　23-24 P3'],
        x: '同一個群可以開到三台車，指令後面加車號就報進那台；在綁定的頻道報班就不用加。', v: [['二車 h20-24', '車號寫前面也行'], ['/班表 二车', 'QQ 看二車班表'], ['/缺 车3', 'QQ 看三車缺額']] },
      { t: '跑者自己報跑', dc: 'r20-24', qq: '/r 20-24', r: ['已報跑：今天 20-24 由你開車', '跑者倍率 3.40', '推手現在可以報班了'], rq: ['已报跑：今天 20-24 由你开车', '跑者倍率 3.40', '推手现在可以报班了'],
        x: 'r＝跑者。要先登記跑者倍率，而且管理員要在網頁打開「跑者自行報跑」。別人已經報跑的時段不能搶，除非加「同車」或「多開」。', v: [['r20-24 明天', '帶日期'], ['r22-2', '跨午夜'], ['r20-24 同車', '那段已有跑者：當第二跑者（佔 P2）'], ['r20-24 多開', '那段已有跑者：另開一台車'], ['x20-24', '取消報跑']] },
      { t: '同一時段兩位跑者（同車）', dc: 'r20-24 同車', qq: '/r 20-24 同车', r: ['已報跑：今天 20-24 同車', '你是第二跑者，佔 P2；班表上標「跑」', '原跑者：跑者A'], rq: ['已报跑：今天 20-24 同车', '你是第二跑者，占 P2；班表上标「跑」', '原跑者：跑者A'],
        x: '那段已經有人報跑時，加「同車」就一起跑同一台：你佔 P2，班表有「跑」標記。', v: [['r20-24 多開', '改成另開一台車'], ['網頁 › 設定 › 同一時段已有跑者時', '車隊預設是問我、同車還是多開']] },
      { t: '同一時段另開一台（多開）', dc: 'r20-24 多開', qq: '/r 20-24 多开', r: ['已報跑：二車 今天 20-24 由你開車', '一車仍由跑者A 開', '推手報班時加 2車 就報到你這台'], rq: ['已报跑：二车 今天 20-24 由你开车', '一车仍由跑者A 开', '推手报班时加 2车 就报到你这台'],
        x: '那段已經有人報跑時，加「多開」就另開一台車，推手各自排。', v: [['h20-24 2車', '推手報進你這台'], ['r20-24 同車', '改成同車']] },
    ] },
    { id: 'cancel', n: '取消與換班', items: [
      { t: '取消自己的班', dc: 'x20-24', qq: '/砍 20-24', r: ['已取消：今天 20-24 的班', '候補的胖虎自動遞補 22-23'], rq: ['已取消：今天 20-24 的班', '候补的胖虎自动递补 22-23'],
        x: 'x＝取消，只砍自己的班；有人在候補就自動遞補。跑者打 x 是取消報跑，已報的推手會收到私訊。', v: [['x20-22', '只砍前兩小時'], ['x20-24 明天', '砍明天的'], ['/x 20-24', 'QQ 同義']] },
      { t: '換人（管理員）', dc: '20-22 小明補小華', qq: '', qn: 'QQ 群沒有換人指令，請到網頁的看板拖拉。', r: ['已換人：今天 20-22', '小華 → 小明（P3）', '已私訊通知小華'],
        x: '管理員或排班員用「時段 新人補舊人」直接換人；網頁看板拖拉是同一件事。', v: [['P3 小明 20-22', '指定位置'], ['看板 › 拖拉', '網頁換人']] },
      { t: '取消開班（管理員）', dc: 'ccl20-24', qq: '/砍跑 20-24', r: ['已取消開班：今天 20-24', '已報的 4 位推手一起清掉，並私訊通知'], rq: ['已取消开班：今天 20-24', '已报的 4 位推手一起清掉，并私信通知'],
        x: '整段不跑了就用 ccl；那段已報的人會一起清掉並收到私訊。', v: [['ccl20-24 明天', '取消明天的'], ['/砍跑 20-24', 'QQ 寫法']] },
    ] },
    { id: 'rank', n: '查榜與查分', items: [
      { t: '第 100 名現在幾分', dc: 't100', qq: '/排名 100', r: ['T100　12,345,678 分', '時速 +85,000／小時', '3 分鐘前更新'], rq: ['Top 100', 'T1. 小明 · 25,100,000', 'T2. 小华 · 24,800,000', '…', 'T100. 小美 · 12,345,678'],
        x: 't＋名次＝那個名次現在的分數與時速（名次只收 10、30、50、100）；榜線 T100 取的是前百的第 100 名。QQ 的 /排名 100 回的是前 100 名的名單。', v: [['t50', '第 50 名現在幾分'], ['b', '各檔榜線（T100…T1000…）；QQ /榜线'], ['e50', '第 50 名是誰'], ['140t100', '第 140 期的 T100']] },
      { t: '前 10 名圖', dc: 'e1-10', qq: '/e 1-10', r: ['（出一張前 10 名排行圖）', '#1 ○○○ 45,678,900', '#2 △△△ 44,120,000', '…'], rq: ['（出一张前 10 名排行图）', '#1 ○○○ 45,678,900', '#2 △△△ 44,120,000', '…'],
        x: 'e＋區間就出一張排行圖；e 後面只寫一個數字是單一名次的詳情。', v: [['e', '前 10 名'], ['e50', '第 50 名詳情'], ['140e50', '第 140 期的第 50 名'], ['/e 20-30', 'QQ 區間']] },
      { t: '過往期數榜線', dc: '140b', qq: '/榜线 140', r: ['第 140 期最終榜線', 'T100 25,100,000　T500 12,300,000', 'T1000 8,900,000　T5000 3,400,000'], rq: ['第 140 期最终榜线', 'T100 25,100,000　T500 12,300,000', 'T1000 8,900,000　T5000 3,400,000'],
        x: '期數＋b＝那一期的最終榜線；只打 b 是這期目前的各檔榜線。', v: [['b', '這期目前榜線'], ['/榜线 上期', 'QQ 上一期'], ['/榜线 179.6', 'QQ World Link 章節']] },
      { t: '查自己', dc: 'm', qq: '/我的', r: ['小明　#1,234　9,876,543 分', '時速 +120,000／小時'], rq: ['小明　#1,234　9,876,543 分', '时速 +120,000／小时'],
        x: 'm＝我的名次與分數；要先用 myid 綁定 Player ID。', v: [['myid 12345678', '先綁定'], ['m2', '第二個帳號']] },
      { t: '角色章節榜', dc: 'c21', qq: '/c 21', r: ['角色 21 章節榜　前 10', '#1 ○○○ 3,456,000', '#2 △△△ 3,210,000', '…'], rq: ['角色 21 章节榜　前 10', '#1 ○○○ 3,456,000', '#2 △△△ 3,210,000', '…'],
        x: 'c＋角色編號＝World Link 那位角色的章節榜。', v: [['c21b', '那章的榜線'], ['c21m', '我在那章的名次'], ['wl21', '這期 WL 第 21 章'], ['wl21b', '章節榜線'], ['/c 21 榜线', 'QQ 那章的榜線'], ['/c 21 我的', 'QQ 我在那章的名次'], ['/wl 179 21', 'QQ 指定期數']] },
      { t: '色段分析', dc: 'pt1', qq: '/色段 12345678', r: ['（出一張 Top 1 的色段圖）', '每小時跑了幾場、場均多少'], rq: ['（出一张 Top 1 的色段图）', '每小时跑了几场、场均多少'],
        x: 'pt＋名次＝那個名次的色段紀錄（每小時幾場、場均）。QQ 要直接給玩家 ID。', v: [['pt2', 'Top 2'], ['pt3', 'Top 3']] },
      { t: '算到目標還差幾場', dc: 'pc 9876543 15000000', qq: '/pc 9876543 15000000', r: ['目前 9,876,543 → 目標 15,000,000', '還差 5,123,457 分', '場均 25,000 的話還要 205 場，約 17 小時'], rq: ['目前 9,876,543 → 目标 15,000,000', '还差 5,123,457 分', '场均 25,000 的话还要 205 场，约 17 小时'],
        x: 'pc 當前分數 目標分數＝算還差幾場；pcm 只寫目標，當前用你綁定帳號的即時分數。', v: [['pcm 15000000', '用自己的即時分數'], ['m', '先看自己現在幾分'], ['/pcm 15000000', 'QQ 自動讀綁定帳號的分數'], ['/控分 当前 目标', 'QQ 同義，後面可接 综合力 加成% 火']] },
    ] },
    { id: 'admin', n: '管理員', items: [
      { t: '開班（報跑）', dc: 'bgn20-24', qq: '/报跑 20-24', r: ['已開班：今天 20-24', '跑者：跑者A', '推手現在可以報班了'], rq: ['已开班：今天 20-24', '跑者：跑者A', '推手现在可以报班了'],
        x: '宣告這段要跑並開放報班。車隊模式下後面加名字就順便指定跑者。', v: [['bgn20-24 明天', '開明天'], ['/报跑 20-24 小明', 'QQ 指定跑者'], ['/班表 跑者', 'Discord 斜線指定跑者']] },
      { t: '取消開班', dc: 'ccl20-24', qq: '/砍跑 20-24', r: ['已取消開班：今天 20-24', '已報的推手一起清掉，並私訊通知'], rq: ['已取消开班：今天 20-24', '已报的推手一起清掉，并私信通知'],
        x: '整段不跑了就用 ccl；已報的人一起清掉並收到私訊。', v: [['ccl20-24 明天', '取消明天的']] },
      { t: '指定位置', dc: 'P3 小明 20-22', qq: '', qn: 'QQ 群沒有指定位置指令，請到網頁的看板拖拉。', r: ['已指定：今天 20-22 P3 → 小明', '原本的 P3 阿華移到 P4'],
        x: '手動把某人放到指定位置，自動排位會讓路。', v: [['20-22 小明補小華', '換人'], ['看板 › 拖拉', '網頁']] },
      { t: '開放／停止報班', dc: '/班表 開放', qq: '/开班', r: ['已開放報班', '成員現在可以用 h20-24 報班'], rq: ['已开放报班', '成员现在可以用 /h 20-24 报班'],
        x: '整個班表的總開關；鎖班是單一時段的開關。', v: [['/班表 停止', '停止報班'], ['/关班', 'QQ 停止'], ['/锁报班', 'QQ 鎖班'], ['/不锁班', 'QQ 滿員也不自動鎖']] },
      { t: '排班身份組', dc: '/設定 排班身份組 身分組:@排班員', qq: '', qn: '這是 Discord 身分組的功能，QQ 群用不到。', r: ['排班身份組：@排班員　已開啟', '有這個身分組的人可以開班、換人、鎖班、確認、指定跑者', '不能改任何設定'],
        x: '指定一個 Discord 身分組當排班員：有管理員的排班工具，但不能改設定。', v: [['/設定 排班身份組 關閉:True', '關掉但保留設定']] },
      { t: '遊戲情報推播', dc: '/公告 遊戲情報', qq: '', qn: '遊戲情報推播目前只有 Discord 有。', r: ['遊戲情報推播已設定到 #公告', '會自動推：遊戲公告、Virtual Live、活動、卡池', 'Live 用私訊通知，附「看過了」按鈕'],
        x: '自動把台服公告、Virtual Live、活動與卡池推到指定頻道；底下附通知身份組面板，成員自己領。', v: [['/公告 遊戲情報 操作:排期', '預覽接下來的排期'], ['看過了', 'Live 私訊上的按鈕']] },
      { t: '班表圖背景', dc: '/班表 背景', qq: '', qn: '背景要在網頁上傳，QQ 的 /班表 出的是同一張圖。', r: ['班表圖已換成清單風＋插畫背景', '背景從插畫圖庫輪換'],
        x: '把班表圖換成清單風美圖；背景可以在網站分段上傳插畫，會輪換。', v: [['網頁 › 設定 › 班表插畫', '上傳背景']] },
    ] },
    { id: 'qq', n: 'QQ 群', items: [
      { t: '@官方機器人報班', dc: '', qq: '/h 20-24', qn: '', rq: ['已报班：今天 20-24 推手', '20-21 P2　21-22 P2　22-23 P3　23-24 P3'],
        x: '官方機器人要 @ 才收得到（從指令選單點會自動帶 @）；指令用簡體。', v: [['/s 20-24', 'S6'], ['/d 20-24', '雙開'], ['/外援 20-24', '外援，不檢查倍率'], ['/h 20-24 5/11 晚点到', '日期＋備註']] },
      { t: '小號免 @ 裸打', dc: '', qq: 'h20-24', noAt: true, rq: ['已报班：今天 20-24 推手', '（小号收到，不用 @）'],
        x: '群裡有小號時，裸打 h20-24、20-24、td、bgn 20-24 都收，不用 @。跟官方機器人共用同一份班表。', v: [['20-24', '純時段也收'], ['/网页 验证码', '打給小號也能綁網站帳號']] },
      { t: '出班表圖', dc: '明天', qq: '/班表 明天', r: ['（出一張明天的班表圖）', '20-24 跑者A　菜根 小明 阿華 小美'], rq: ['（出一张明天的班表图）', '20-24 跑者A　菜根 小明 阿华 小美'],
        x: '/班表 不接參數是今天；接 明天、+2、5-11 都行，過去的日期也查得到。', v: [['/班表 +2', '後天（別打簡體「后天」）'], ['/缺', '還缺人的時段'], ['/班表 二车', '二車']] },
      { t: '查排名', dc: 't100', qq: '/排名 100', r: ['T100　12,345,678 分', '時速 +85,000／小時'], rq: ['Top 100', 'T1. 小明 · 25,100,000', 'T2. 小华 · 24,800,000', '…', 'T100. 小美 · 12,345,678'],
        x: '/排名 後面接 10、30、50 或 100，回前 N 名的名單；/e 看詳情、/榜线 看各檔榜線。', v: [['/e 50', '詳情'], ['/榜线', '各檔榜線'], ['/我的', '自己的排名'], ['/活动', '活動資訊']] },
      { t: '每小時提醒', dc: '', qq: '/开提醒', rq: ['已开启提醒', '每小时 :55 @ 下一个时段的人'],
        x: '群主或群管理員設定。官方機器人要群設定開「主動發言」才送得出去；有小號就不用，直接 @ 到 QQ 號。', v: [['/关提醒', '關掉'], ['/开感谢', '每小時 :58 感謝下班的人'], ['/提醒状态', '上次提醒有沒有送出'], ['/at测试', '實測哪種 @ 會通知']] },
      { t: '用 Discord 的快捷寫法', dc: '', qq: '/快捷 h20-24', rq: ['已报班：今天 20-24 推手'],
        x: '/快捷 後面直接接 Discord 的快捷寫法，兩邊指令不用記兩套。', v: [['/快捷 x20-24', '取消'], ['/快捷 t100', '查榜']] },
      { t: '綁網站帳號', dc: '/我的 網頁', qq: '/网页 123456', r: ['你的網站連結：project-sekai-center.com/app.html?page=car', '用 Discord 登入就直接進'], rq: ['收到验证码 123456', '确认码：ABCD，本人再打一次 /网页 ABCD 完成绑定'],
        x: '網站「我的帳號」給你 6 位碼，打給機器人；它回確認碼，本人再打一次就綁好。', v: [['/网页', '拿網站連結'], ['/网页 解绑', '解除綁定']] },
    ] },
    { id: 'web', n: '網頁', items: [
      { t: '一鍵報班', ui: '報班', w: '班表分頁 › 每一列右邊', r: ['已報班：今天 20-21 推手', '按鈕變成「砍班」'],
        x: '登入後在班表每一列右邊按一下就報進去；已經報的列會變成「砍班」或「取消報班」。', v: [['我的班', '右側列出你未來所有的班'], ['切換車隊 ▾', '右上角換車隊']] },
      { t: '跑者自己開車', ui: '我來開車', w: '班表分頁 › 每一列', r: ['已報跑：今天 20-21 由你開車', '已有跑者的列會多出「同車」「多開」'],
        x: '跟 Discord 的 r20-24 一樣；那段已有跑者時，列上多出「同車」與「多開」兩顆。', v: [['跑者報跑', '工具列輸入時段一次開一整段'], ['設定 › 同一時段已有跑者時', '車隊預設：問我／同車／多開']] },
      { t: '看板拖拉換人', ui: '看板', w: '班表分頁 › 表格｜看板', r: ['把小明拖到 21-22 P3', '原本的小華移到候補'],
        x: '管理員或排班員把成員從成員池拖到格子裡就是換人；拖到 P1 就是指定跑者。', v: [['標記管理', '自訂推手標記的顏色'], ['鎖班', '單一時段鎖起來']] },
      { t: '排班規則', ui: '設定 › 排班規則', w: '設定分頁（管理員）', r: ['截止時間 19:30　每日上限 2 段', '過了截止時間成員不能再自己報班'],
        x: '截止時間、每日上限這些規則都在網頁設定；Discord 和 QQ 報班也照同一套規則擋。', v: [['設定 › 權限', '排班身份組'], ['設定 › Google 試算表', '三方合併同步']] },
      { t: '班表圖與色段', ui: '設定 › 班表插畫', w: '設定分頁（管理員）', r: ['清單風班表圖　背景：插畫輪換', '色段參數在「統計 › 色段監控」調，改完右邊即時預覽'],
        x: '班表圖背景可以在這裡分段上傳插畫，會輪換；色段監控的參數在「統計 › 色段監控」調，改完立刻看到預覽。', v: [['統計 › 歷史班表', '任一天都能翻'], ['統計 › 色段監控', '色段參數與紀錄']] },
      { t: 'Google 試算表同步', ui: '設定 › Google 試算表', w: '設定分頁（管理員）', r: ['已連線：菜根車隊班表', '班表、時數、成員三個分頁', '表上改的、機器人改的、Discord 剛報的三方合併'],
        x: '貼上試算表網址、共用給服務帳號就能雙向同步；三方合併不互蓋。', v: [['立即同步', '手動跑一次'], ['自動同步', '每 60 秒一次']] },
    ] },
  ];
  /* 試打看看的範例籌碼 */
  CMD_TRY_EX = ['h20-24', 'h20-22,23-24 明天', 'r20-24 同車', 'x20-24', 't100', 'e1-10', '140b', 'c21', 'pc 9876543 15000000', '%小明 h3.80', 'myid 12345678', '/h 20-24 2车'];
  /* 功能一覽（更新紀錄頁上半部的卡片）：只有更新紀錄頁用到，放在 data/changelog.js，進那一頁才載（跟 data/syslog.js 一樣），不佔首屏 */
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
    P[src] = fetch(src).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => { reg[src] = t; }, () => {
        /* 沒抓到（多半是離線）：先放一句說明，30 秒後允許下一次 render 再試 */
        reg[src] = '<div class="empty">這一頁的內容沒有載到，可能是網路斷了；連上網路後重新整理一次。</div>';
        setTimeout(() => { delete P[src]; delete reg[src]; }, 30000);
      })
      .then(() => this.setState({ tplV: (this.state.tplV || 0) + 1 }));
    return P[src];
  }
  loadDisc() {
    if (this._discP) return this._discP;
    this._discP = import('./js/discover.js?v=9fad2c3e68').then(m => { Object.assign(this, m.discMembers.call(this)); this.setState({ discV: (this.state.discV || 0) + 1 }); })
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
  // 站徽輪換用：52 種常駐素材（皆已實測有圖），每次載入隨機起點、之後依序輪換
  MATS = [{"id":1,"n":"可愛碎片"},{"id":2,"n":"帥氣碎片"},{"id":3,"n":"純真碎片"},{"id":4,"n":"快樂碎片"},{"id":5,"n":"神秘碎片"},{"id":6,"n":"可愛寶石"},{"id":7,"n":"帥氣寶石"},{"id":8,"n":"純真寶石"},{"id":9,"n":"快樂寶石"},{"id":10,"n":"神秘寶石"},{"id":11,"n":"魔法布"},{"id":12,"n":"魔法線"},{"id":13,"n":"音樂卡"},{"id":14,"n":"奇蹟寶石"},{"id":15,"n":"心願碎片"},{"id":16,"n":"心願純結晶"},{"id":17,"n":"不可思議的種子"},{"id":57,"n":"祈願水滴"},{"id":89,"n":"白色花瓣"},{"id":90,"n":"藍色花瓣"},{"id":91,"n":"綠色花瓣"},{"id":92,"n":"紅色花瓣"},{"id":93,"n":"橘色花瓣"},{"id":94,"n":"紫色花瓣"},{"id":95,"n":"白色幸運之花"},{"id":96,"n":"藍色幸運之花"},{"id":97,"n":"綠色幸運之花"},{"id":98,"n":"紅色幸運之花"},{"id":99,"n":"橘色幸運之花"},{"id":100,"n":"紫色幸運之花"},{"id":127,"n":"Leo/need的心願碎片"},{"id":128,"n":"MORE MORE JUMP！的心願碎片"},{"id":129,"n":"Vivid BAD SQUAD的心願碎片"},{"id":130,"n":"Wonderlands×Showtime的心願碎片"},{"id":131,"n":"25點，Nightcord見。的心願碎片"},{"id":132,"n":"虛擬歌手的心願碎片"},{"id":159,"n":"Leo/need的心願純結晶"},{"id":160,"n":"MORE MORE JUMP！的心願純結晶"},{"id":161,"n":"Vivid BAD SQUAD的心願純結晶"},{"id":162,"n":"Wonderlands×Showtime的心願純結晶"},{"id":163,"n":"25點，Nightcord見。的心願純結晶"},{"id":164,"n":"虛擬歌手的心願純結晶"},{"id":166,"n":"百變幸運之花"},{"id":168,"n":"七彩記憶"},{"id":170,"n":"世界碎片"},{"id":173,"n":"電子雞碎片"},{"id":200,"n":"紅色旋律水滴"},{"id":201,"n":"藍色旋律水滴"},{"id":202,"n":"紫色旋律水滴"},{"id":203,"n":"彩虹旋律水滴"},{"id":204,"n":"彩虹旋律"},{"id":211,"n":"金牌"}];

  // 官方角色代表色（gameCharacterUnits.json colorCode）
  CHARA_COLOR = { 1:'#33aaee',2:'#ffdd44',3:'#ee6666',4:'#bbdd22',5:'#ffccaa',6:'#99ccff',7:'#ffaacc',8:'#99eedd',9:'#ff6699',10:'#00bbdd',11:'#ff7722',12:'#0077dd',13:'#ffbb00',14:'#ff66bb',15:'#33dd99',16:'#bb88ee',17:'#bb6688',18:'#8888cc',19:'#ccaa88',20:'#ddaacc',21:'#33ccbb',22:'#ffcc11',23:'#ffee11',24:'#ffbbcc',25:'#dd4444',26:'#3366cc' };
  charaSd(id) { return this.ASSET + '/character/character_sd_l/chr_sp_' + id + '.webp'; }   // SD 頭像，每張約 8KB
  // 繁中名 → characterId（取自 gameCharacters.json givenName；「初音」為常見別名 → 未來）
  CHARA_ID = { '一歌':1,'咲希':2,'穗波':3,'志步':4,'實乃理':5,'遙':6,'愛莉':7,'雫':8,'心羽':9,'杏':10,'彰人':11,'冬彌':12,'司':13,'笑夢':14,'寧寧':15,'類':16,'奏':17,'真冬':18,'繪名':19,'瑞希':20,'未來':21,'初音':21,'鈴':22,'連':23,'流歌':24,'MEIKO':25,'KAITO':26 };
  // 把「遙, 杏, 彰人」這種字串轉成 Q 版頭像清單
  chSdList(chStr) {
    const out = [], seen = {};
    String(chStr || '').split(/[,，、\/\s]+/).forEach(nm => {
      const n = nm.trim(); if (!n) return;
      const id = this.CHARA_ID[n]; if (!id || seen[id]) return;
      seen[id] = 1;
      out.push({ id, n, img: this.charaSd(id), color: this.CHARA_COLOR[id] || 'var(--border)' });
    });
    return out;
  }
  OH = { solo: 15, auto: 15, multi: 45, cheer: 45 };
  ohOf(mode) { const v = this.OH[mode]; return v == null ? 15 : v; }
  DIFFS = [['E','EASY','#54ba54'],['N','NORMAL','#42abd4'],['H','HARD','#eba041'],['X','EXPERT','#c94a5c'],['M','MASTER','#8a55c8'],['A','APPEND','#f0619e']];
  DIFF_NAME = {E:'EASY',N:'NORMAL',H:'HARD',X:'EXPERT',M:'MASTER',A:'APPEND'};
  DIFF_COLOR = {E:'#54ba54',N:'#42abd4',H:'#eba041',X:'#e0576a',M:'#8a50d6',A:'#f0619e'};
  PRESETS = {
    t100:  { n:'衝 T100',  power:320000, bonus:380, energy:10, skill:2.88, s6:2.88, mode:'multi', song:74, diff:'M', goal:3000000, scoreMode:'calc' },
    casual:{ n:'輕鬆玩',   power:150000, bonus:120, energy:1,  skill:2,   s6:2,   mode:'solo',  song:1,  diff:'X', goal:300000,  scoreMode:'calc' }
  };

  state = {
    page: 'home', mobile: (() => { try { return window.matchMedia('(max-width: 900px)').matches; } catch (e) { return false; } })(),   // 一開始就照螢幕寬決定（以前先當桌機、didMount 才改，第一次 render 會用桌機版面）
    sheet: false, detail: null, deckPid: null, gachaGid: null, songId: null, songBpm: null, playAbn: '', playerOn: false, playerCur: '', playerJkt: '', playerMin: false, plOpen: false, plRepeat: 'all', plShuffle: false, plFull: true, plPos: 0, plDur: 0, plQ: 0, plToast: '', cmdk: false, cmdq: '', cmdi: 0, tick: 0,
    gachas: [], dolls: [],
    dollF: 'all', dvUnit: 'all',   // 月卡玩偶篩選、活動分布的團體篩選（原生頁，取代 iframe）
    dvMode: 'gacha', dvRange: '24', dvTip: null,   // 甘特圖：卡池／活動、時間範圍、滑過的說明
    evInfo: null, evInfoErr: '', eiId: 0, eiQ: '',   // 活動資料（data/event-info.js）與活動資料頁選的那期
    sched: null, schedErr: '', schedTab: 'ev', schedCat: 'all', schedMore: 0, schedMiss: false,   // 排程預測（data/schedule-forecast.js）
    luId: '', luLoad: false, luErr: '', luData: null,   // 玩家查詢（原生頁）
    rs: '',   // 進階計算（跑榜工作室）分享連結帶來的設定：base64url JSON，原封不動轉給內嵌的 index.html?embed=calc
    luTr: null, luTrLoad: false, luTrErr: '', luTrId: '',
    pfId: '', pfVs: '',   // 帳號分析（內嵌 profile.html）要查的 ID 與比較對象   // 玩家查詢：活動即時紀錄（Haruki 追蹤器）
    clQ: '', clRar: 'all', clAttr: 'all', clSk: 'all', clChar: 'all', clSort: 'new', clN: 48, clPick: null,   // 卡片技能庫（原生頁）
    gachaPk: null, gachaPkErr: false,   // 卡池詳情的 PU 卡（data/gacha-pickups.js，開第一個卡池時才載）
    gsList: null, gsErr: '', gsGid: '', gsQ: '', gsV: 0,   // 抽卡模擬（原生頁；池子與統計放 this._gs，gsV 只用來觸發重繪）
    carMod: false, carModErr: '',   // 車隊程式（js/car.js）已載入／載入失敗的訊息
    gcTarget: '0.004', gcCrystal: 30000, gcPulled: 0, gcVoucher: 0, gbMode: 'normal', gbHave: 0, gbPaid: 0, gbFree: 30000, gbTicket: 0,   // 抽卡期望・天井・招募點數（原生）
    calY: new Date().getFullYear(), calM: new Date().getMonth(), daySel: null,
    gq: '', gu: 'all', gt: '', gp: 1, gLive: 'all',
    krSong: 0, songs: [], songLoad: false, songErr: '', sq: '', su: 'all', sv: 'all', sp: 1, ssort: 'id', songView: 'list', vocalPref: 'virtual',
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
    guide: null, guideHide: false,
    toast: '', errBar: false, built: null, evCards: null, evRulesAll: null,
    visits: (() => { try { return JSON.parse(localStorage.getItem('sekai-visits') || '{}') || {}; } catch (e) { return {}; } })(),           // 全站提示（右下角短暫浮出）
    favs: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-fav') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(),
    calcPresets: (() => { try { const v = JSON.parse(localStorage.getItem('sekai-calc-presets') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })(),
    planTier: 0, planHrs: 3, gcDaily: 100, gcDays: 0,
    spType: 'multi_open', spBoost: 10, spRank: 'S', spPlays: 20, spCur: 0, supEvents: null,   // 應援活動試算
    calOff: (() => { try { return JSON.parse(localStorage.getItem('sekai-cal-off') || '{}') || {}; } catch (e) { return {}; } })(), loginBonus: null, charProfiles: null, consts: null,   // 日曆分類開關、登入活動、角色生日、定數
    navFold: (() => { try { return JSON.parse(localStorage.getItem('sekai-nav-fold') || '{}') || {}; } catch (e) { return {}; } })(),   // 側欄群組摺疊（1=收起）
    pushOn: (() => { try { return localStorage.getItem('sekai-push') === '1'; } catch (e) { return false; } })(), pushBusy: false,
    recent: (() => { try { return JSON.parse(localStorage.getItem('sekai-recent') || '[]'); } catch (e) { return []; } })(),
    cardChara: null, // cardId → characterId（排名頭像用）
    /* 收集率 */
    rateCards: [], rateChars: [], rateLoad: false, rateErr: '',
    smPick: '',   // 理論技能倍率表：選中的格（'團:色'、'u:團'、'a:色'）
    /* Haruki 專區（程式在 js/haruki.js，進頁才載） */
    mkReady: false, mkErr: '', mkDb: 0, sc: null, cp: null,
    wzReady: false, wzErr: '', wz: null,   // WL3 專區（js/wl3zone.js）
    wpReady: false, wpErr: '', wp: null,   // WL3 綜合力計算器（js/wl3pow.js）   // 製作工具（js/maker.js）：追加圖與譜面預覽的表單狀態
    hzReady: false, hzTab: 'home', hzTrainTab: 'crank', hzMysTab: 'res', hzHelpTab: 'guide', hzMeta: null, hzLive: 'multi', hzTarget: 'score', hzDiff: 'master', hzAlgo: 'ga', hzEv: '', hzMusic: '', hzWlChar: '',
    hzMaxLv: false, hzMaxMr: false, hzMaxSk: false, hzFixed: '', hzExclude: '', hzRes: null, hzCrank: null, hzCalcFrom: '', hzCalcTo: '',
    rq: '', ru: 'all', rr: 'all', rSup: 'all', rMiss: false, rp: 1,   // rSup：收集率的來源篩選（不能叫 rs，跑榜工作室的分享參數已經用了）
    rateFilOpen: false, rateStatOpen: false,   // 手機:篩選列/統計明細收合
    rOwnV: 0,        // 持有清單版本號；清單存在 this._own(Set)，靠這個觸發重繪
    rCode: '', rMsg: '',
    /* 分析中心 */
    anaTab: 'border', anaUid: '', anaQ: '', hist: null, anaTier: 100,
    anaMoreB: false, sysMore: false,   // 手機:榜線段位/系統更新漸進展開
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
    wlCh: 0, pastWlCh: 0, wlOpen: 0, wlTier: 100,
    // 帳號:me=null 代表未登入,undefined 代表還沒問過後端
    me: undefined, meErr: '', applyNote: '', watches: [], wEvents: [], wBusy: '',
    /* 私車排班：g＝車隊 gid、car＝第幾車（1～3），兩者都進網址（?page=car&g=…&car=2）；carMe＝/car/api/car/me 的結果 */
    g: '', car: 1, carView: 'table', carTab: 'sched', carSec: {}, carDate: '', carMe: undefined, carNeed: '', carErr: '', carBusy: false, carStates: {}, carStErr: {},
    carTags: null, carMembers: null, carPop: null, carActBusy: false, carPick: '', carPickRole: '', carTagSel: '', carTagScope: 'shift', carTagDetail: '', carTagUntil: '',
    carTagMgr: false, carTmForm: false, carTmId: '', carTmLabel: '', carTmColor: '#3f8cf3', carTmDetail: '', carTmVis: 'all',
    /* 帳號密碼登入／QQ 註冊／忘記密碼（lgQQ＝目前顯示中的 6 位數驗證碼）與帳號頁的密碼設定 */
    lgMode: 'login', lgUser: '', lgPass: '', lgMsg: '', lgBusy: false, lgQQ: null, lgNewPass: '', pwUser: '', pwCur: '', pwNew: '', pwMsg: '', pwBusy: false,
    artQ: '', artUnit: 'all', artChar: 'all', artRar: 'all', artSup: 'all', artPage: 1,
    wlsCh: 0, wlsEv: null, wlsMR: 5, wlsSL: 4, wlsPool: 'all', wlsFilter: null, wlsHelp: false, wlsEvOpen: false, wlsProg: 0, wlsProgBase: 0, wlsProgSpan: 0, wlsProgLabel: '', wlsProgSide: '', wlsData: null, wlsLoad: false, wlsErr: '',
    wlsScan: null, wlsShotBusy: false, wlsShotMsg: '',
    /* WL 終章：隊長角色、主隊五格（是否 WL2 限定／稀有度／專精）、異色數、稱號。記在這台瀏覽器。 */
    wlsLeader: 0, wlsFm: null, wlsFattr: 5, wlsFunit: 5, wlsFtitle: true,
    ...(() => { try { const j = JSON.parse(localStorage.getItem('sekai-wls-finale') || 'null');
      return j ? { wlsLeader: +j.leader || 0, wlsFm: Array.isArray(j.fm) ? j.fm : null, wlsFattr: +j.attr || 5, wlsFunit: +j.unit || 5, wlsFtitle: j.title !== false } : {}; } catch (e) { return {}; } })(),
    jpNow: null, jnErr: '', jnLive: null, jnBrd: null, jnLiveErr: '', jnLiveAt: 0,      // 日服現況（data/jp-now.js＋Worker 日服中繼）
    srvMenu: false, srvSwitching: '', lang: 'zh-TW', langHint: '',
    introOff: (() => { try { return localStorage.getItem('sekai-intro') === 'off'; } catch (e) { return false; } })(),   // 開場動畫自動播放關掉了沒                        // 頁首的伺服器／語言切換器
    hpReady: false, hpOpen: false, hpClosing: false, hpTab: 'bot', hpMsgs: [], hpText: '', hpTyping: false, hpTip: false,   // 線上客服（js/help.js）
    hpAiText: '', hpThreads: null, hpThread: null, hpPosts: null, hpThInfo: null, hpMsgText: '', hpNewCat: '', hpSending: false, hpMsgErr: '', hpUnread: 0,
    artSrv: this.SRV, jpCards: [], jpChars: [], jpLoad: false, jpErr: '',
    applyUid: '', applyLv: 0, acCheck: null, acNonce: '', acVerifyMsg: '',
    acApplyBusy: false, acVerifyBusy: false, admAuto: [],
    credits: null, crMsg: '', crBusy: false, crPend: [],
    usage: null, admUsage: null, aiQuota: null,
    sysOpen: {},
    wForm: null, admUsers: [], admStats: null, admAsk: '', admReply: '', admBusy: false, admMsg: '',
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
    colTab: 'stamp', stamps: [], honors: [], frames: [], cpShops: [], colLoad: false, colErr: '', cq: '', cp: 1, colPick: null,
    /* 圖鑑類分頁（角色／家具／素材／一格漫畫／原聲帶／虛擬 Live／公告）。
       共用一組搜尋字串 dbq、顯示數 dbN 與詳情 dbPick；換頁時在 go() 清掉，各頁資料各自快取在自己的 key。 */
    dbq: '', dbN: 48, dbPick: null, dbLoad: '', dbErr: '',
    chars: null, costumes: null, exch: null, fixtures: null, mats: null, comics: null, ost: null, lives: null, news: null,
    fixGenre: 0, fixSub: 0, fixChar: 0, cosPart: '', cosSrc: -1, cosRar: -1, cosSex: -1, cosChar: 0, cosSort: 'new', cosFut: 0, exCat: '', exStat: 'now', mstView: 'talk', mstUnit: '', mstChar: 0, mstStat: '', mstKind: '', mstOwnF: '',
    mstDone: (() => { try { return JSON.parse(localStorage.getItem('sekai-mst-done') || '{}') || {}; } catch (e) { return {}; } })(),
    mstOwn: (() => { try { return JSON.parse(localStorage.getItem('sekai-mst-own') || '{}') || {}; } catch (e) { return {}; } })(),
    matType: '', ostCat: 0, ostUnit: '', ostPlay: 0, liveType: '', liveStat: '', newsTag: '', newsStat: '',
    /* 小遊戲（猜角色／猜封面）與貼圖製作器 */
    qz: null, qzDiff: 'normal', qzUnits: [], qzRar: [3, 4], qzOpts: 6, qzTime: 60,
    qzBest: (() => { const o = {}; ['who', 'jacket'].forEach(k => { try { o[k] = +localStorage.getItem('sekai-quiz-best-' + k) || 0; } catch (e) {} }); return o; })(),
    stk: { base: null, text: '', size: 16, color: '#ff66bb', stroke: '#ffffff', sw: 8, x: 50, y: 22, rot: -4, sp: 0, font: 'Huninn', bg: 'transparent' },
    stkTab: 'stamp', stkq: '', stkChar: 0, stkN: 48,
    /* 卡片圖鑑的篩選；kbHelp = 快捷鍵說明視窗 */
    cardX: null, cdUnit: '', cdChar: 0, cdAttr: -1, cdRar: 0, cdSup: -1, cdSort: 'new', kbHelp: false,
    /* 劇情閱讀器：目錄索引 stories、分頁 stTab、目前打開的劇本 rd、正在播的語音行 rdVoice */
    stories: null, stTab: 'event', stEvent: 0, stChar: 0, stArea: 0, rd: null, rdVoice: -1,
    live: null, borders: null, liveErr: '', liveLoad: true, refreshing: false, autoSync: false, rankTab: 'live',
    evList: [], pastEv: '', pastQuery: '', pastTop: null, pastBrd: null, pastLoad: false, pastErr: '',
    recapEv: '', recapTier: 1000, recapHist: null, recapIds: [], recapLoad: false, recapErr: '', accData: null, accTau: '0.5',
    trend: null, trendLoad: false, trendErr: '', trendN: 12, trendProg: '',
    pid: '', pidInput: '', pdata: null, pErr: '',
    hkCfg: null, hkTok: null, hkBusy: false, hkMsg: '', hkLast: null, hkUid: '',
    ctab: 'ep', preset: '',
    moyuSort: 'ep', moyuScope: 'all', moyuLimit: 40, moyuQ: '', moyuFMode: 'none', moyuFN: 10,
    epSongs: [], epErr: '', tutQA: [], tutCats: [], tutDoc: '',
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
        + '@media(prefers-reduced-motion:reduce){#appToTop,#appToTop>span,#appToTop svg{transition:none!important;animation:none!important}}';
      document.head.appendChild(st);
    }
    b.id = 'appToTop';
    b.style.cssText = 'position:fixed;right:16px;z-index:70;padding:0;border:none;background:none;cursor:pointer;opacity:0;visibility:hidden;transform:translateY(14px) scale(.85);transition:opacity .3s ease,visibility .3s ease,transform .42s cubic-bezier(.34,1.45,.44,1)';
    b.firstChild.style.cssText = 'display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:999px;background:var(--grad-cta);color:#fff;box-shadow:var(--sh-md);border:1px solid color-mix(in oklab,var(--border) 60%,transparent);transition:transform .25s cubic-bezier(.34,1.45,.44,1),box-shadow .25s ease';
    b.querySelector('svg').style.cssText = 'width:20px;height:20px;display:block';
    const mq = this._mqNarrow();
    const place = () => { b.style.bottom = mq.matches ? 'calc(146px + env(safe-area-inset-bottom,0px))' : 'calc(88px + env(safe-area-inset-bottom,0px))'; };   // 疊在右下角線上客服按鈕的上面
    place();
    document.body.appendChild(b);
    this._toTopEl = b;
    let queued = false, lastY = 0;
    const apply = () => {
      queued = false;
      /* 往下捲時把浮動客服鈕收起來、往上捲或回到頂端附近再出現：它固定在右下角，幾乎每一頁都會蓋住右側的內容 */
      const y = window.scrollY, R = document.documentElement.classList;
      if (y > lastY + 6 && y > 240) R.add('fab-away'); else if (y < lastY - 6 || y <= 240) R.remove('fab-away');
      lastY = y;
      const on = window.scrollY > 700;   // 約一個螢幕高才浮出來,免得一開始就擋內容
      b.style.opacity = on ? '1' : '0';
      b.style.visibility = on ? 'visible' : 'hidden';
      b.style.transform = on ? 'translateY(0) scale(1)' : 'translateY(14px) scale(.85)';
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
    b.style.cssText = 'position:fixed;left:16px;z-index:70;padding:0;border:none;background:none;cursor:pointer;opacity:0;visibility:hidden;transform:translateY(14px) scale(.85);transition:opacity .3s,transform .3s cubic-bezier(.34,1.45,.44,1),visibility .3s';
    b.firstChild.style.cssText = 'display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:999px;background:var(--cta);color:#fff;box-shadow:var(--sh-md);transition:transform .2s cubic-bezier(.34,1.45,.44,1),box-shadow .2s';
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
      b.style.transform = on ? 'translateY(0) scale(1)' : 'translateY(14px) scale(.85)';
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
    setTimeout(() => this._subtabScroll(), 1200);   // 直接用網址開到後面的分頁時，也把選到的分頁籤捲進來
    this._bootDone(); this._imgFade(); this._vvGuard(); this._noStickyHover();
    this._mockReady = this._carMockInit();   // 只有本機開發（localhost）帶 ?carmock= 才有值；要在任何 API 呼叫之前
    this.applyProps();
    this._initToTop();
    this._initReloadFab();
    /* ?standby=1：直接打開待機畫面（Android App 長按圖示的「待機畫面」捷徑用）；開了就把這個參數從網址拿掉，重新整理不會又跳出來 */
    try {
      const u = new URL(location.href);
      if (u.searchParams.get('standby') === '1') {
        u.searchParams.delete('standby'); u.searchParams.delete('src');
        history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
        setTimeout(() => this.openStandby(), 600);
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
    // go() 會在換頁時清掉圖鑑類的搜尋，所以網址帶來的值要排在 go() 之後套
    // 這個執行環境的 setState 是同步的：先 setState({page}) 再 go()，go() 就看不出「換了頁」（最近前往、聚焦搜尋都靠它）
    if (sp && this.PAGES[sp]) { this.go(sp, { silent: true }); delete up.page; if (Object.keys(up).length) this.setState(up); }
    // 首頁右半的遊戲通知要公告資料；延後一點抓，先讓活動與排名先畫出來
    if (this.state.page === 'home') setTimeout(() => { if (this.state.page === 'home') this.loadNews(); }, 1200);
    // 返回鍵：照網址把分頁與篩選還原，不再另推一筆歷史
    this._pop = () => {
      if (this._ovSkip) { this._ovSkip = false; return; }                        // 我們自己為了收掉彈窗那一筆而退的
      if (this._ovPushed) { this._ovPushed = false; this._closeAll(); return; }  // 返回鍵／手勢：先關彈窗，不換頁
      const u = this._readUrl(); const pg = u.page || 'home'; delete u.page;
      const sv = (this._scrollPos || {})[pg];
      this.go(pg, { silent: true, keepScroll: !!sv });
      if (Object.keys(u).length) this.setState(u);
      // 還原離開時的捲動位置與已載入的筆數（資料是非同步的，多試一次）
      if (sv) { if (sv.dbN && this.DB_PAGES.includes(pg)) this.setState({ dbN: sv.dbN }); [60, 450].forEach(ms => setTimeout(() => { try { window.scrollTo({ top: sv.y }); } catch (e) {} }, ms)); }
    };
    window.addEventListener('popstate', this._pop);
    // 功能引導：這個瀏覽器沒勾過「不再顯示」、這次分頁也還沒看過，就在首頁跳一次（深連結進其他頁不打擾）
    try {
      if (!localStorage.getItem('sekai-guide-hide') && !sessionStorage.getItem('sekai-guide-seen') && (!sp || sp === 'home')) {
        sessionStorage.setItem('sekai-guide-seen', '1');
        setTimeout(() => this.setState({ guide: { step: 0 } }), 900);
      }
    } catch (e) {}
    // 開站就問一次「我是誰」——導覽列要知道是不是管理員才決定顯不顯示後台入口
    this.loadMe();
    this._langInit();
    this.hkBoot();   // Haruki 工具箱 OAuth：處理授權回呼、讀 client 設定
    this.mq = window.matchMedia('(max-width: 900px)');
    this._mobileGestures();
    this._msInit();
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
    // 站徽每 8 秒換一種常駐素材：直接改 <img data-logo-mat>，不走 setState（以前每 8 秒讓整站 renderVals＋上千個節點重算一次）；
    // 索引記在 this._matIdx，重繪時 renderVals 讀同一個值，不會把圖寫回舊素材
    this._matTimer = setInterval(() => {
      if (this.state.skin) return;
      this._matIdx = ((this._matIdx || 0) + 1) % this.MATS.length;
      const m = this.MATS[this._matIdx];
      document.querySelectorAll('img[data-logo-mat]').forEach(im => { im.src = this.ASSET + '/thumbnail/material/material' + m.id + '.webp'; im.alt = im.title = m.n; });
    }, 8000);
    const onDark = () => { if (this.state.theme === 'auto') this.applyTheme('auto'); };
    this.mqDark.addEventListener ? this.mqDark.addEventListener('change', onDark) : this.mqDark.addListener(onDark);
    window.addEventListener('resize', () => { if (this.state.page === 'distrib') { clearTimeout(this._dvT); this._dvT = setTimeout(() => this.dvDraw(), 80); } });
    // 開站就在玩家查詢頁且網址帶了 ID（分享連結）：go() 的進頁鉤子不會跑，這裡補查一次
    if (this.state.page === 'lookup' && /^\d+$/.test(String(this.state.luId || ''))) this.luLookup();

    import(scData('sekai-data.js'))
      .then(async m => {
        let G = m.GACHAS || [];
        if (this.SRV === 'jp') { try { G = (await import(scData('gachas-jp.js'))).GACHAS || []; } catch (e) { G = []; } }   // 日服：日服 master 整理的卡池列表（日本時間）
        this.setState({ gachas: G.map(g => Object.assign({}, g, { t: this.gachaTone(g) })), dolls: m.DOLLS || [] });
      })
      .catch(() => {});
    /* ep-songs（95 KB）只有計算中心與進階計算用得到，go() 進那兩頁時會載，
       不必在首頁啟動就抓。教學資料（26 KB）只供頁面底部的提示條與教學頁，
       留到瀏覽器閒下來再載：功能照舊，只是不擋首屏。 */
    this.loadEventArt();
    const idle = window.requestIdleCallback || (fn => setTimeout(fn, 2500));
    idle(() => setTimeout(() => this.loadHelp().then(() => {
      let seen = true; try { seen = !!localStorage.getItem('sekai-hp-tip'); } catch (e) {}
      if (!seen && !this.state.hpOpen) setTimeout(() => { if (!this.state.hpOpen && !this.state.guide) { this.setState({ hpTip: true }); try { localStorage.setItem('sekai-hp-tip', '1'); } catch (e) {} } }, 6000);
    }).catch(() => {}), 2500));
    idle(() => this.loadSyslog());
    idle(() => this.loadDisc());
    idle(() => import(scData('tutorial-data.js'))
      .then(m => this.setState({ tutQA: m.TUT_QA || [], tutCats: m.TUT_CATS || [], tutDoc: m.TUT_DOC || '' }))
      .catch(() => {}));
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
      const pid = localStorage.getItem(this.PID_KEY) || '';
      const goal = +localStorage.getItem('sekai-app-goal') || 1000000;
      const cur = +localStorage.getItem('sekai-app-cur') || 0;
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
      if (!/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) this._egg = ((this._egg || []).concat(e.key.length === 1 ? e.key.toLowerCase() : e.key)).slice(-10);   // 修飾鍵不算，Shift+B／A 也能對上
      if ((this._egg || []).join(',') === KONAMI) { this._egg = []; e.preventDefault(); this.openStarmap(true); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); this.openCmd(); return; }
      if (e.key === 'Escape') this._closeAll();
      if (e.key === '?' && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.setState(st => ({ kbHelp: !st.kbHelp })); }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && this.state.dbPick && this._dbNav && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.dbPickStep(e.key === 'ArrowRight' ? 1 : -1); }
      if (e.key === '/' && !/^(input|select|textarea)$/i.test((e.target.tagName || ''))) { e.preventDefault(); this.openCmd(); }
    };
    document.addEventListener('keydown', this._key);
    this._frameMsg = e => {
      const d = e && e.data;
      if (d && d.sekaiGoto) { this.go(d.sekaiGoto); return; }   // 小窗內連結 → 切到 app 內頁（不開新分頁）
      if (d && typeof d.sekaiScrollTo === 'number') {   // 內嵌引擎要外層捲到它的某一段（分享連結套用後捲到跑榜工作室）
        ['deckProFrame', 'shopFrame', 'b30Frame'].forEach(id => {
          const f = document.getElementById(id);
          if (f && f.contentWindow === e.source) { try { window.scrollTo({ top: f.getBoundingClientRect().top + window.scrollY + d.sekaiScrollTo - 72, behavior: 'smooth' }); } catch (err) { window.scrollTo(0, f.offsetTop + d.sekaiScrollTo - 72); } }
        });
        return;
      }
      if (!d || typeof d.sekaiCalcHeight !== 'number') return;
      // gachaSimFrame 也要跟著內容長高，否則十連的第二排會被固定高度切掉
      ['deckProFrame', 'miniStudioFrame', 'deckInfoFrame', 'shopFrame', 'b30Frame', 'mystudioFrame', 'profileFrame', 'planFrame', 'namecardFrame'].forEach(id => {
        const f = document.getElementById(id);
        if (f && f.contentWindow === e.source) f.style.height = Math.max(['deckProFrame', 'shopFrame', 'b30Frame', 'mystudioFrame', 'profileFrame', 'planFrame', 'namecardFrame'].includes(id) ? 560 : 260, d.sekaiCalcHeight + 8) + 'px';
      });
    };
    window.addEventListener('message', this._frameMsg);
  }
  componentDidUpdate() { this.applyProps(); this.mountFrames(); this.usageTick(); this._syncReloadFab(); this._ovSync(); this._syncUrl(); this._nativeSync(); this._modalSide(); this._histTick(); if (this.state.page === 'distrib') this.dvDraw(); if (this.state.gachaGid && !this.state.gachaPk) { this.loadGachaPk(); this.loadCards(); } }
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
      fetch(this.GAMES_API + '/contrib', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'text/plain' } })
        .then(r => { if (r.ok) { this._contribSentAt = now; this.setState({ contribV: (this.state.contribV || 0) + 1 }); } }).catch(() => {});
    } catch (e) {}
  }
  /* 這一期大家回報的點（每人最新一筆）；60 秒內不重抓 */
  loadContrib(force) {
    const ev = this.eventOf(this.state.live);
    if (!ev.id) return Promise.resolve(null);
    const k = this.SRV + ':' + ev.id, now = Date.now();
    if (!force && this._contribKey === k && now - (this._contribAt || 0) < 60000) return Promise.resolve(this.state.contrib);
    this._contribAt = now; this._contribKey = k;
    return fetch(this.GAMES_API + '/contrib?ev=' + encodeURIComponent(ev.id) + '&srv=' + (this.SRV === 'jp' ? 'jp' : 'tw'), { headers: { Accept: 'application/json' } })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (this._contribKey === k) this.setState({ contrib: d || null }); return d; })
      .catch(() => { if (this._contribKey === k) this.setState({ contrib: null }); return null; });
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
    out.ctMine = !on ? (off ? '你已關閉回報。' : '這個環境不送回報（自動化瀏覽器或本機）。') : !pid ? '綁定 Player ID 後，你看榜時會自動回報一筆（每 30 分鐘一次）。' : !(pd.myRank > 0) ? '還沒拿到你的名次，拿到就會自動回報。'
      : (this._contribSentAt ? '已回報你的 #' + this.n(pd.myRank) + '（' + this.ago(this._contribSentAt) + '）。' : '看榜時會自動回報你的 #' + this.n(pd.myRank) + '。');
    if (!out.ctHas) return out;
    const now = Date.now(), est = this.contribEstimate(this.bordersOf(s.borders), d.latest, now);
    out.ctPlayers = this.n(d.players); out.ctN = this.n(d.n); out.ctHour = this.n(d.hour);
    out.ctRows = est.rows.map(r => ({ rank: 'T' + this.n(r.rank), score: this.n(r.score), n: r.n ? r.n + ' 筆回報' : '只有官方線內插', color: r.n ? 'var(--ink)' : 'var(--text-3)' }));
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
  fgOn(c) {
    const str = String(c || '').trim(); let r, g, b;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(str);
    // txt() 混過 --ink 的底色：淺色主題混成深色、深色主題混成淺色，字色跟著卡片底色走（淺色白字、深色深字）
    if (/^(light-dark|color-mix)\(.*var\(--ink\)\)+$/.test(str)) return 'var(--card)';
    if (m) { let h = m[1]; if (h.length === 3) h = h.split('').map(x => x + x).join(''); r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); }
    else { const k = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(str); if (!k) return '#fff'; r = +k[1]; g = +k[2]; b = +k[3]; }
    const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return (0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)) > 0.215 ? '#1b2140' : '#fff';   // 0.215 是白字與深字對比相等的亮度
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
    const s = this.state; if (!s.mobile) return [];
    const W = ['日', '一', '二', '三', '四', '五', '六'], out = [], last = new Date(s.calY, s.calM + 1, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const day = new Date(s.calY, s.calM, d), t = day.getTime();
      const items = this._gachaSpans().filter(x => x[1] !== null && x[1] === t).map(x => x[0]).map(g => { const tn = this.tone(g.t); return { n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg }; });
      if (items.length) out.push({ key: s.calY + '-' + (s.calM + 1) + '-' + d, day: (s.calM + 1) + '/' + d, w: '週' + W[day.getDay()], items, on: s.daySel === (s.calY + '-' + (s.calM + 1) + '-' + d) });
    }
    return out;
  }
  _measureHead() {
    try { const h = document.querySelector('.app-head'); if (h) document.documentElement.style.setProperty('--head-h', Math.round(h.getBoundingClientRect().height) + 'px'); } catch (e) {}
  }
  _closeAll() {
    if (this.state.standby && this._sb) { this._sb.close(); return; }   // 返回鍵／Esc 先離開待機畫面
    if (this.state.hpOpen && typeof this.hpToggle === 'function') { this.hpToggle(false); return; }   // Esc 先關客服視窗，其他開著的東西下一次再關
    if (this.state.srvMenu) this.setState({ srvMenu: false });
    if (this.state.carGuide && typeof this.carGuideClose === 'function') this.carGuideClose(false);   // 要走 carGuideClose：它還會拆監聽、擋掉還在飛的量測
    this.setState({ cmdk: false, sheet: false, dbPick: null, colPick: null, kbHelp: false, detail: null, deckPid: null, gachaGid: null, songId: null, homeCfg: false, guide: null, carPop: null, carTagMgr: false });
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
      if (!isM() || e.touches.length !== 1) { t0 = null; return; }
      const t = e.touches[0], el = e.target && e.target.closest ? e.target.closest('.modal') : null;
      t0 = { x: t.clientX, y: t.clientY, modal: el, top: (window.scrollY || 0) <= 0, ptr: false };
      // 長按歌曲列 550ms → 加入播放清單（等同按 ＋），有震動就震一下
      const row = e.target && e.target.closest ? e.target.closest('.song-row') : null;
      if (row) t0.lp = setTimeout(() => { const b = row.querySelector('button[data-id]'); if (b) { b.click(); try { navigator.vibrate && navigator.vibrate(12); } catch (er) {} } t0 = null; }, 550);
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
  /* 「萬」短格式：無條件捨去，不四捨五入 —— 4,737,561 要寫 473W（以前 toFixed 進位成 474W，跟遊戲內對不上） */
  short(v) { v = Math.round(+v || 0); return v >= 1000000 ? Math.floor(v / 10000) + 'W' : v >= 10000 ? (Math.floor(v / 100) / 100).toFixed(2) + 'W' : this._comma(v); }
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
  md(d) { return d ? (d.getMonth() + 1) + '/' + d.getDate() : ''; }
  ago(ts) {
    if (!ts) return '—';
    const t = new Date(ts).getTime(); if (!t) return '—';
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return Math.floor(s) + ' 秒前';
    if (s < 3600) return Math.floor(s / 60) + ' 分前';
    if (s < 86400) return Math.floor(s / 3600) + ' 時前';
    return Math.floor(s / 86400) + ' 天前';
  }
  /* 音量漸變（淡入／淡出）；done 於到位後回呼 */
  _AC = { start: 10, clip: 60, fin: 3, fout: 3, vol: 0.88 };   // 起播秒／片段長／淡入／淡出／音量
  _fadeTo(a, target, dur, done) {   // 音量漸變（計時器存在該 audio 上，可同時跑兩軌交叉）
    if (!a) return;
    if (a._ft) { clearInterval(a._ft); a._ft = null; }
    const start = (typeof a.volume === 'number') ? a.volume : 1;
    const steps = Math.max(1, Math.round(dur * 20)); let i = 0;
    a._ft = setInterval(() => {
      i++; let v = start + (target - start) * (i / steps); v = v < 0 ? 0 : v > 1 ? 1 : v;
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
    return !!(s.standby || s.cmdk || s.sheet || s.dbPick || s.colPick || s.kbHelp || s.detail || s.deckPid || s.gachaGid || s.songId || s.homeCfg || s.guide || s.carPop || s.carTagMgr || s.hpOpen || s.srvMenu || s.carGuide);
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
      const el = e.target && e.target.closest ? e.target.closest('.dock-bar button, [role="tab"], [role="switch"], input[type="checkbox"], .set-btn, [aria-pressed]') : null;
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
    const s = this.state, a = this._audio, q = this._queue;
    const pick = x => x && { id: x.id, title: x.title, composer: x.composer, abn: x.abn, abnV: x.abnV, abnS: x.abnS, jkt: x.jkt, url: x.url };
    return {
      u: location.pathname + location.search, y: Math.round(window.scrollY || 0), t: Date.now(),
      pl: s.playerOn && q && q.length ? { q: q.slice(0, 300).map(pick), i: this._qIdx || 0, pos: a ? Math.floor(a.currentTime || 0) : 0 } : null
    };
  }
  _snapRestore() {
    let sn = null;
    try { sn = JSON.parse(sessionStorage.getItem('sekai-snap') || 'null'); sessionStorage.removeItem('sekai-snap'); } catch (e) {}
    if (!sn || !sn.t || Date.now() - sn.t > 6 * 3600e3) return;
    let nav = ''; try { nav = ((performance.getEntriesByType('navigation') || [])[0] || {}).type || ''; } catch (e) {}
    if (!(document.wasDiscarded || nav === 'reload')) return;   // 只接「被系統收掉重載」與按重新整理；一般點連結進站不動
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
        const i = Math.min(Math.max(0, pl.i | 0), q.length - 1), song = q[i], abn = this.songAbn(song);
        this._queue = q; this._queueOrig = q.slice(); this._qIdx = i; this._cur = song;
        const a = this._audio = this._newAudio(abn); a._resume = Math.max(0, pl.pos | 0); this._wire(a);
        this.setState({ playerOn: true, playerMin: true, playAbn: '', playerCur: song.title || '', playerJkt: song.jkt || '', plPos: a._resume, plDur: 0 });
        this._msSoon(); back = true;
      }
    }
    if (back) setTimeout(() => this._toast('已接回離開前的位置'), 900);
  }
  /* ---------- 首頁的二選一問卷（js/survey.js，按下才載入）：18 題，依答案幫使用者調設定，答案匿名送到 Worker ---------- */
  _surveyOn(s) {
    if (s.page !== 'home') return false;
    try {
      if (localStorage.getItem('sekai-survey-done')) return false;
      const later = +localStorage.getItem('sekai-survey-later') || 0;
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
      const m = await import('./js/survey.js?v=fbe69c16c0');
      m.openSurvey({
        tr: x => this._introTr(x),
        plan: a => this._surveyPlan(a),
        apply: (a, keys) => this._surveyApply(a, keys),
        // 失敗要丟出去：問卷視窗會顯示「送出失敗」並讓使用者重送，不能吞掉錯誤假裝已送出
        submit: p => fetch(this.GAMES_API + '/survey', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r; }),
        onClose: () => { this._svOpen = false; },
      });
    } catch (e) { this._svOpen = false; this._toast('問卷載入失敗，重新整理再試一次'); }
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
      const [m, ci] = await Promise.all([import('./js/standby.js?v=ecc83ff2f1'), import(scData('cards-index.js'))]);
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
  /* 播放器控制（待機畫面的大按鈕、之後別處也能共用）：上一首／播放暫停／下一首 */
  _plCtl(a) {
    if (a === 'next') { if (this._queue && this._queue.length) this._onEnded(); return; }
    if (a === 'prev') {
      const au = this._audio;
      if (au && (au.currentTime || 0) - (au._st || 0) > 5) { try { au.currentTime = au._st || 0; } catch (e) {} return; }
      if (this._queue && this._queue.length) { this._qIdx = (this._qIdx - 1 + this._queue.length) % this._queue.length; this._playSong(this._queue[this._qIdx]); }
      return;
    }
    const au = this._audio; if (!au) return;
    if (this.state.playAbn) { au.pause(); this.setState({ playAbn: '' }); }
    else { au.play().catch(() => {}); this.setState({ playAbn: au._abn || (this._queue && this._queue[this._qIdx] ? this.songAbn(this._queue[this._qIdx]) : this.state.playAbn) }); }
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
    set('play', () => { const a = this._audio; if (!a) return; a.play().catch(() => {}); this.setState({ playAbn: a._abn || this.state.playAbn }); this._msSoon(); });
    set('pause', () => { const a = this._audio; if (!a) return; a.pause(); this.setState({ playAbn: '' }); this._msSoon(); });
    set('stop', () => this._playerStop());
    set('nexttrack', () => { if (this._queue && this._queue.length) this._onEnded(); });
    set('previoustrack', () => {
      const a = this._audio;
      if (a && (a.currentTime || 0) - (a._st || 0) > 5) { try { a.currentTime = a._st || 0; } catch (e) {} this._msPos(a); return; }   // 播超過 5 秒先回到開頭，跟一般播放器一樣
      if (this._queue && this._queue.length) { this._qIdx = (this._qIdx - 1 + this._queue.length) % this._queue.length; this._playSong(this._queue[this._qIdx]); }
    });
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
        else fetch(/^https?:/.test(jkt) ? jkt : this.ASSET + '/music/jacket/' + jkt + '/' + jkt + '.webp', { referrerPolicy: 'no-referrer' })
          .then(r => r.ok ? r.blob() : Promise.reject(r.status)).then(b => { const u = URL.createObjectURL(b); this._msArt[jkt] = u; use(u); }).catch(() => {});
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
    this._disposeAudio(this._audio, keep); this._audio = null;
    this._disposeAudio(this._nextA); this._nextA = null;
  }
  songAbn(x) {   // 依偏好挑選音源版本：虛擬歌手 ver／世界 ver（如無則回退）
    if (!x) return '';
    const p = this._pref || this.state.vocalPref || 'virtual';
    if (p === 'sekai') return x.abnS || x.abnV || x.abn || '';
    return x.abnV || x.abnS || x.abn || '';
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
    if (this._one()) { a = this._oneEl || (this._oneEl = new Audio()); a._switching = true; a.src = url; }   // 換歌期間的 pause 事件不算使用者暫停
    else a = new Audio(url);
    a.__sbOwn = true; a._cands = cands;   // __sbOwn：js/sb-fallback.js 不要自己把網址換到鏡像（它換的鏡像沒有音檔），由 _recover 照順序換
    a.preload = 'auto'; try { a.volume = 0; } catch (e) {}
    a._st = 0; a._fi = false; a._fo = false; a._abn = abn; a._full = isOst; a._live = false; a._rec = false; a._retry = false;
    a._tok = (this._aTok = (this._aTok || 0) + 1);   // 這次載入的序號：iPhone／iPad 共用同一個 audio，舊歌晚到的 play() 失敗要認得出來、不能算到新歌頭上
    // 系統（鎖定畫面、耳機、來電）直接暫停或繼續 audio 時，播放器的狀態跟著變；淡出、曲終、換歌的暫停不算
    a.onpause = () => { if (a === this._audio && !a._fo && !a._switching && !a.ended && this.state.playAbn) this.setState({ playAbn: '' }); this._msSoon(); };
    a.onplay = () => { if (a === this._audio && !this.state.playAbn) this.setState({ playAbn: a._abn }); this._msSoon(); };
    a.onloadedmetadata = () => { const st = (!this.state.plFull && !a._full && a.duration && a.duration > c.start + c.fin + c.fout + 2) ? c.start : 0; a._st = st; const at = Math.max(st, a._resume || 0); a._resume = 0; if (at) { try { a.currentTime = at; } catch (e) {} } if (a === this._audio) this.setState({ plDur: a.duration || 0 }); };   // _resume：被系統收掉重載後接回原本播到的秒數
    return a;
  }
  _wire(a) {   // 綁定「目前曲」事件：淡入、到點淡出／交叉、結束／錯誤前進
    const c = this._AC;
    a.onplaying = () => { this._errRun = 0; a._switching = false; a._live = true; if (!a._fi) { a._fi = true; this._fadeTo(a, c.vol, this.state.plFull ? 1.2 : c.fin); } };
    a.ontimeupdate = () => {
      if (a !== this._audio) return;
      /* 進度回報：每 400ms 才 setState 一次，播放器收合時不報（renderVals 很重，別為看不到的進度條重算） */
      const now = Date.now();
      if (now - (this._posAt || 0) > 400 && !this.state.playerMin) { this._posAt = now; this.setState({ plPos: a.currentTime || 0, plDur: a.duration || 0 }); }
      if (now - (this._msPosAt || 0) > 2000) { this._msPosAt = now; this._msPos(a); }
      // 完整模式：播到曲終；試聽模式：起播秒 + 片段長
      const full = this.state.plFull || a._full;
      const end = full ? (a.duration || Infinity) : Math.min(a._st + c.clip, a.duration || (a._st + c.clip));
      // iPhone 共用 audio：全曲播到 ended 再接下一首；試聽片段到點就在這個事件裡同步切（不經計時器，背景才不會被擋）
      /* _live：這首真的開始出聲之後才算。Safari 換 src 後會先補發上一首的 timeupdate（currentTime 還是上一首的秒數），以前會被當成這首已經播完 */
      if (this._one()) { if (a._live && !full && !a._fo && a.duration && a.currentTime >= end) { a._fo = true; this._onEnded(); } return; }
      if (!a._fo && a.currentTime >= end - c.fout) {
        a._fo = true;
        const ni = this._nextIdx(1);
        if (this._queue && this._queue.length > 1 && ni >= 0 && ni !== this._qIdx) this._crossfade(a);
        else this._fadeTo(a, 0, c.fout, () => { if (this._queue && ni >= 0) this._onEnded(); else { try { a.pause(); } catch (e) {} this.setState({ playAbn: '' }); } });
      }
    };
    a.onended = () => { if (a === this._audio && !a._fo && (a._live || !this._one())) this._onEnded(); };   // 共用 audio：上一首殘留的 ended 不算
    /* 台服獨佔曲（如 11011 ハオ、11012 前ノハナシ）的 mp3 只在 sekai-tc-assets 桶，jp 桶 404；
       反過來 JP 曲在 tc 桶也 404。先試 jp、失敗再換 tc 桶重載一次，兩邊都沒有才算真的失敗。 */
    /* 沒有 a.error 的 error 事件是換 src 後殘留的舊事件（load() 中止舊抓取），忽略 */
    const tok = a._tok;
    a.onerror = () => { if (a !== this._audio || a._tok !== tok || !a.error || a.error.code === 1) return; this._recover(a, 'err'); };   // code 1 = 被中止（換歌），不是壞檔
  }
  /* 音檔的候選來源：sekai.best 日服 → 鏡像 storage.pjsk.moe 日服 → sekai.best 台服 → 鏡像台服（台服獨佔曲只在台服目錄）。
     sekai.best 已判定掛了（js/sb-fallback.js）就先走鏡像，不要每首都先撞一次。 */
  _audioCands(url) {
    const m = /^https:\/\/storage\.sekai\.best\/sekai-(jp|tc)-assets\/(.+)$/.exec(url || '');
    if (!m) return url ? [url] : [];
    const other = m[1] === 'jp' ? 'tc' : 'jp', sb = r => 'https://storage.sekai.best/sekai-' + r + '-assets/' + m[2], mr = r => 'https://storage.pjsk.moe/sekai-' + (r === 'tc' ? 'tw' : 'jp') + '-assets/' + m[2];
    let down = false; try { down = !!(window.sbFallback && window.sbFallback.down()); } catch (e) {}
    return down ? [mr(m[1]), mr(other), sb(m[1]), sb(other)] : [sb(m[1]), mr(m[1]), sb(other), mr(other)];
  }
  _altSrc(a) {   // 換下一個候選來源重載（沒有候選了回 false）
    const n = a && a._cands && a._cands.shift();
    if (!n) return false;
    a._fi = false; a._fo = false; a._rec = false; a._retry = false; a._live = false;
    const tok = a._tok;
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
    let p;
    try { p = fetch(url, { method: 'HEAD', cache: 'no-store', referrerPolicy: 'no-referrer' }).then(r => r.ok, () => null); } catch (e) { p = Promise.resolve(null); }
    p.then(ok => {
      if (!live()) return;
      this.teleErr('audio-fail ' + (this._os() || 'pc') + ' ' + why + ' e' + (a.error ? a.error.code : '-') + ' ' + (ok === null ? '?' : ok ? 'ok' : '404') + ' ' + (/pjsk\.moe/.test(url) ? 'mr-' : /sekai\.best/.test(url) ? 'sb-' : '') + (/(tc|tw)-assets/.test(url) ? 'tc' : /jp-assets/.test(url) ? 'jp' : 'other') + (a._retry ? ' retry' : ''));   // 統計用代碼，不翻譯
      if (ok === null && /storage\.sekai\.best/.test(url)) { try { window.sbFallback && window.sbFallback.markDown(); } catch (e) {} }   // 連 sekai.best 都連不上：之後的歌直接走鏡像
      if (ok === false || (ok === null && /storage\.sekai\.best/.test(url))) { if (this._altSrc(a)) return; if (ok === false) { this._audioFail(); return; } }   // 檔案不在：換下一個來源，全都沒有才跳下一首
      if (!a._retry) {   // 檔案在（或查不到）：原地重試一次，接回原本的秒數
        a._retry = true; a._rec = false; a._resume = a.currentTime || 0;
        try { a.src = url; a.load(); a.play().catch(err => { if (live() && !(err && /Abort|NotAllowed/.test(err.name || ''))) this._recover(a, 'retry:' + ((err && err.name) || '')); }); } catch (e) {}
        return;
      }
      try { a.pause(); } catch (e) {}
      this.setState({ playAbn: '' }); this._msSoon();
      this._toast('這首這次沒播起來，再按一次播放試試');
    });
  }
  _audioFail() {   // 兩個桶都失敗：連續失敗計數，超過就停，不要把清單一路跳到底或無限重載同一首
    this._errRun = (this._errRun || 0) + 1;
    if (this._errRun > Math.min(5, Math.max(2, (this._queue || []).length))) {
      this._killAudio(); this.setState({ playAbn: '' }); this._toast('音檔無法載入，已暫停'); this._errRun = 0; return;
    }
    if (this._queue) this._onEnded(); else this.setState({ playAbn: '' });
  }
  /* 下一首的索引：單曲循環回自己；不循環播到底回 -1；其餘環狀。上一首永遠環狀往回。 */
  _nextIdx(dir) {
    const q = this._queue; if (!q || !q.length) return -1;
    if (dir > 0 && this.state.plRepeat === 'one') return this._qIdx;
    const n = this._qIdx + dir;
    if (n >= q.length) return this.state.plRepeat === 'off' ? -1 : 0;
    if (n < 0) return q.length - 1;
    return n;
  }
  _bumpQ() { this.setState(st => ({ plQ: (st.plQ || 0) + 1 })); }
  _preloadNext() {   // 佇列模式：預先載入下一首，消除切歌空檔（iPhone 共用一個 audio，不預載）
    this._disposeAudio(this._nextA); this._nextA = null;
    if (this._one()) return;
    const q = this._queue; if (!q || q.length < 2) return;
    const ni = this._nextIdx(1); if (ni < 0 || ni === this._qIdx) return;
    const nx = q[ni], abn = this.songAbn(nx);
    if (!abn) return;
    const n = this._nextA = this._newAudio(abn); n._song = nx;
    try { n.load(); } catch (e) {}
  }
  _crossfade(cur) {   // 淡出目前曲、同時淡入已預載的下一首（重疊 → 連續不間斷）
    const c = this._AC;
    this._fadeTo(cur, 0, c.fout, () => this._disposeAudio(cur));
    this._qIdx = this._nextIdx(1);
    const nx = this._queue[this._qIdx];
    let n = this._nextA; this._nextA = null;
    if (!n) { n = this._newAudio(this.songAbn(nx)); n._song = nx; }
    this._audio = n; this._cur = nx;
    n._fi = true; n._fo = false;   // 手動淡入，避免 onplaying 重複淡入
    this._wire(n);
    try { if (n.currentTime < n._st) n.currentTime = n._st; } catch (e) {}
    n.play().then(() => this._fadeTo(n, c.vol, c.fout)).catch(() => this._fadeTo(n, c.vol, c.fout));
    this.setState({ playAbn: this.songAbn(nx), playerCur: nx.title, playerJkt: nx.jkt || '', plPos: 0, plDur: n.duration || 0 });
    this._msSoon();
    this._preloadNext();
  }
  _playSong(song) { if (!song) return; this._cur = song; this._playAbnDirect(this.songAbn(song), song.title, song.jkt || ''); }
  _playAbnDirect(abn, title, jkt) {
    if (!abn) return;
    if (this._kr) this._kr.pause();   // 練歌房正在播：主播放器一開始就先停掉它
    this._killAudio(true);
    this.setState({ playAbn: abn, playerCur: title || this.state.playerCur, playerJkt: jkt != null ? jkt : this.state.playerJkt, plPos: 0, plDur: 0 });
    this._msSoon();
    const a = this._audio = this._newAudio(abn);
    this._wire(a);
    const tok = a._tok;
    a.play().catch(err => {
      if (a !== this._audio || a._tok !== tok) return;                                          // 已經換歌了（iPhone／iPad 同一個 audio，只能靠序號分辨）
      if (err && err.name === 'AbortError') return;                                             // 被換歌／暫停打斷，不是音檔壞掉：以前會被當成 404 換桶，接著連跳好幾首
      if (err && err.name === 'NotAllowedError') { this.setState({ playAbn: '' }); return; }   // 瀏覽器擋自動播放：留在清單等使用者按播放
      this._recover(a, 'play:' + ((err && err.name) || ''));                                  // 先查檔案在不在：在就重試、不在才換素材庫或跳下一首
    });
    this._preloadNext();   // 佇列模式先備好下一首
  }
  _onEnded() {   // 手動下一首／自然結束／錯誤時的硬切前進
    const ni = this._nextIdx(1);
    if (this._queue && this._queue.length && ni >= 0) { this._qIdx = ni; this._playSong(this._queue[this._qIdx]); }
    else { try { if (this._audio) this._audio.pause(); } catch (e) {} this.setState({ playAbn: '' }); this._msSoon(); }
  }
  /* 佇列：從清單「某一首起」連播（清單順序），或把單曲加到尾端 */
  _queueFrom(list, song) {
    const q = (list || []).filter(x => this.songAbn(x));
    let i = q.findIndex(x => x.id === song.id);
    if (i < 0) { q.unshift(song); i = 0; }
    this._queue = q; this._queueOrig = q.slice(); this._qIdx = i;
    if (this.state.plShuffle) this._applyShuffle();
    this.setState({ playerOn: true, playerMin: false });
    this._playSong(this._queue[this._qIdx]);
    this._bumpQ();
  }
  _applyShuffle() {   // 目前這首留在原位，其餘洗牌
    const q = this._queue; if (!q || q.length < 3) return;
    const cur = q[this._qIdx];
    const rest = q.filter((_, i) => i !== this._qIdx);
    for (let i = rest.length - 1; i > 0; i--) { const j = (this._shuf = ((this._shuf || 7) * 9301 + 49297) % 233280) % (i + 1); const t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    this._queue = [cur].concat(rest); this._qIdx = 0;
  }
  _toast(msg, ms) {
    // 原本只寫進播放器列（plToast），播放器沒開時什麼都看不到；現在一律浮出全站提示，播放器開著時兩邊都顯示
    const u = !!this._undoNext; this._undoNext = false; if (!u) this._undoFn = null;
    this.setState({ toast: msg, toastUndo: u, plToast: this.state.playerOn ? msg : '' });
    clearTimeout(this._toastT); this._toastT = setTimeout(() => { this._undoFn = null; this.setState({ toast: '', toastUndo: false, plToast: '' }); }, ms || 1800);
  }
  /* 帶「復原」按鈕的提示（移除收藏這類沒有確認的操作用），5 秒內按都能救回來 */
  _toastUndo(msg, fn) { this._undoFn = fn; this._undoNext = true; this._toast(msg, 5000); }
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
    ['miniStudioFrame', 'deckInfoFrame', 'deckProFrame', 'shopFrame', 'b30Frame'].forEach(id => {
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
  /* ===== 今日摘要（首頁）：活動進度與我的變化、快結束／今天開始的卡池、今天的公告 ===== */
  digestVals(s) {
    if (s.page !== 'home') return {};
    const now = Date.now(), d = new Date(now), W = ['日', '一', '二', '三', '四', '五', '六'];
    const rows = [];
    const ev = this.eventOf(s.live);
    const st = new Date(ev.start_at || ev.started_at || 0).getTime(), en = new Date(ev.aggregate_at || ev.closed_at || ev.aggregated_at || ev.end_at || 0).getTime();
    if (ev.id != null && st && en && now < en) {
      const day = Math.floor((now - st) / 86400000) + 1, days = Math.ceil((en - st) / 86400000);
      let sub = '剩 ' + this.dur(en - now);
      const snaps = this.snapLocal(ev.id), old = snaps.filter(x => x[0] <= now - 20 * 3600000).pop(), cur = snaps[snaps.length - 1];
      if (old && cur) {
        const t1 = r => { const t = (r[1] || []).find(x => x[0] === 1000); return t ? t[1] : null; };
        const a = t1(old), b = t1(cur);
        if (a != null && b != null) sub += ' · T1000 線一天 +' + this.short(b - a);
        if (old[2] != null && cur[2] != null) sub += ' · 我 +' + this.short(cur[2] - old[2]);
      }
      rows.push({ ic: '活動', t: (ev.name || '活動') + '：第 ' + day + ' 天／共 ' + days + ' 天', s: sub, p: 'event', patchJson: '{}' });
    }
    const gs = (s.gachas || []), soon = [], today = [];
    gs.forEach(g => { const a = this.pd(g.s), b = this.pd(g.e); if (!a || !b) return; const endMs = b.getTime() + 86400000, left = endMs - now;
      if (left > 0 && left <= 48 * 3600000) soon.push({ g, left });
      if (a.getTime() <= now && now - a.getTime() < 86400000) today.push(g); });
    soon.sort((x, y) => x.left - y.left).slice(0, 3).forEach(({ g, left }) => rows.push({ ic: '卡池', t: '卡池「' + g.n + '」' + (left <= 24 * 3600000 ? '今天結束' : '明天結束'), s: '剩 ' + this.dur(left), p: 'gacha', patchJson: JSON.stringify({ gachaGid: g.id }) }));
    today.slice(0, 3).forEach(g => rows.push({ ic: '卡池', t: '卡池「' + g.n + '」今天開始', s: '到 ' + this.md(this.pd(g.e)), p: 'gacha', patchJson: JSON.stringify({ gachaGid: g.id }) }));
    (s.msEvents || []).forEach(x => {
      if (!(x.s && x.e)) return;
      if (now >= x.s && now <= x.e) rows.push({ ic: x.k === 'bday' ? '生日' : '豆森', t: this.msEventName(x) + '進行中', s: '到 ' + this.md(new Date(x.e)) + (x.k === 'bday' ? '，生日當天 ' + this.md(new Date(x.bs || x.s)) + '・看慶典之花攻略' : '，投稿截止後結算'), p: x.k === 'bday' ? 'bdayparty' : 'calendar', patchJson: '{}' });
      else if (x.s > now && x.s - now <= 2 * 86400000) rows.push({ ic: x.k === 'bday' ? '生日' : '豆森', t: this.msEventName(x) + (x.s - now <= 86400000 ? '明天開始' : '後天開始'), s: this.md(new Date(x.s)) + ' – ' + this.md(new Date(x.e)), p: 'calendar', patchJson: '{}' });
    });
    (s.supEvents || []).forEach(x => {
      if (!(x.s && x.c)) return;
      if (now >= x.s && now <= x.agg) rows.push({ ic: '應援', t: this.supEventName(x) + '進行中', s: '結算 ' + this.md(new Date(x.agg)) + '（剩 ' + this.dur(x.agg - now) + '），點開試算每天要打幾場', p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
      else if (now > x.agg && now <= x.c) rows.push({ ic: '應援', t: this.supEventName(x) + '已結算', s: '獎勵領取到 ' + this.md(new Date(x.c)), p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
      else if (x.s > now && x.s - now <= 2 * 86400000) rows.push({ ic: '應援', t: this.supEventName(x) + (x.s - now <= 86400000 ? '明天開始' : '後天開始'), s: this.md(new Date(x.s)) + ' – ' + this.md(new Date(x.agg)), p: 'calc', patchJson: JSON.stringify({ ctab: 'support' }) });
    });
    const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    (s.charProfiles || []).forEach(b => { if (b.m === d.getMonth() + 1 && b.d === d.getDate()) rows.push({ ic: '生日', t: '今天是 ' + (this.charShort(b.ch) || '#' + b.ch) + ' 的生日', s: '生日池與生日 Live 看日曆', p: 'calendar', patchJson: '{}' }); });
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
    rows.forEach(r => { if (r.t && r.ic !== '活動' && ticker.indexOf(r.t) < 0) ticker.push(r.t); });
    ticker.push('SEKAI 資源中心　project-sekai-center.com');
    return { digestRows: rows, digestEmpty: !rows.length, digestDate: (d.getMonth() + 1) + '/' + d.getDate() + '（' + W[d.getDay()] + '）', stageTicker: ticker };
  }
  /* ===== .ics 匯出：活動與卡池丟進手機／桌面行事曆 ===== */
  icsText(items) {
    const esc = t => String(t || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
    const utc = ms => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const day = ms => { const x = new Date(ms); return x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0') + String(x.getDate()).padStart(2, '0'); };
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SEKAI 中心//TW', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:SEKAI 中心'];
    items.forEach(it => {
      L.push('BEGIN:VEVENT', 'UID:' + it.uid + '@project-sekai-center.com', 'DTSTAMP:' + utc(Date.now()));
      if (it.allDay) L.push('DTSTART;VALUE=DATE:' + day(it.start), 'DTEND;VALUE=DATE:' + day(it.end));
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
      if (!s.pid) { this._toast('先在首頁綁定 Player ID'); return null; }
      const pd = s.pdata || {}, st = v.playerStats || [];
      return { ov: ['活動名次', ...evNo], label: '本期名次', big: pd.myRank ? '#' + pd.myRank : '未進前100',
        kv: kv(st.filter(x => x.k !== 'rank' && x.v !== '—').map(x => [x.l, x.v])), who: (pd.name ? pd.name + ' · ' : '') + 'ID ' + s.pid };
    }
    if (kind === 'rate') return { ov: '卡片收集率', label: v.rateTotalLabel || '全部卡片', big: v.rateTotalPct || '0%', kv: kv((v.rateUnitRows || []).map(x => [x.n, x.pct])) };
    if (kind === 'mst') return { ov: '豆森對話進度', label: '已看過的對話', big: v.mstPct || '0%', kv: kv([['已看過', v.mstDoneN || '0'], ['全部', v.mstTotal || '0']]) };
    if (kind === 'calc') {
      const t = (v.calcTabs || []).find(x => x.v === s.ctab);
      return { ov: [t ? t.n : '計算中心', ...evNo], label: v.resultLabel || '', big: v.resultValue || '—', kv: kv((v.resultStats || []).map(x => [x.l, x.v])) };
    }
    if (kind === 'gachasim') return { ov: ['抽卡模擬', v.gsName || ''], label: '已抽', big: v.gsPulls || '0', unit: '抽', kv: kv([['★4 種類', v.gsGot4], ['PU 入手', v.gsGotPk], ['消耗石', v.gsSpent]]) };
    if (kind === 'recap') {
      const ts = v.recapTiers || [], on = ts.find(x => x.on) || ts[0];
      if (!on) return null;
      return { ov: ['活動回顧', v.recapNo || ''], label: on.t + ' 終線', big: on.final, kv: kv(ts.filter(x => x !== on && x.final !== '—').map(x => [x.t, x.final])) };
    }
    return null;
  }
  async shareCard(kind) {
    const spec = this.shareSpec(kind);
    if (!spec) return;
    try {
      const m = await import('./js/share-result.js?v=9cbf7d2ec8');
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
    { v: 'notebook', n: '筆記本版', d: '教室のセカイ：橫線筆記本與藍色原子筆，深色是黑板與粉筆' },
    { v: 'idol', n: '偶像版', d: 'ステージのセカイ：雷射膜小卡、粉彩與星星閃粉' },
    { v: 'street', n: '街頭版', d: 'ストリートのセカイ：孔版海報、網點、貼紙與噴漆' },
    { v: 'park', n: '樂園版', d: 'ワンダーランドのセカイ：馬戲團海報、條紋帳篷與跑馬燈泡' },
    { v: 'void', n: '留白版', d: '誰もいないセカイ：近乎全白的虛空、髮絲線與極細大字' },
    { v: 'track', n: '音軌版', d: '虛擬歌手：VOCALOID 編輯器的鋼琴捲簾與音符方塊' }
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
    if (!l) { l = document.createElement('link'); l.id = 'sc-skins'; l.rel = 'stylesheet'; l.href = './css/skins.css?v=4d337bed19'; }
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
    for (let i = list.length - 1; i > 0; i--) { const j = (this._shuf = ((this._shuf || 7) * 9301 + 49297) % 233280) % (i + 1); const t = list[i]; list[i] = list[j]; list[j] = t; }
    this._queue = list.slice(); this._queueOrig = list.slice(); this._qIdx = 0;
    this.setState({ playerOn: true, playerMin: false, plShuffle: true });
    this._playSong(this._queue[0]);
    this._bumpQ();
  }
  dur(ms) {
    if (ms == null) return '—';
    if (ms <= 0) return '已結束';
    const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000),
          m = Math.floor(ms % 3600000 / 60000), s = Math.floor(ms % 60000 / 1000);
    return d > 0 ? d + '天 ' + h + ':' + String(m).padStart(2, '0') : h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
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
  async apiFetch(path) {
    try {
      const j = await this._apiFetchRaw(path);
      this._rankLkgSave(path, j);
      return j;
    } catch (e) {
      const c = this._rankLkgLoad(path);
      if (c) return c;
      throw e;
    }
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
      || (s.page === 'calc' && s.ctab === 'plan')
      || (s.page === 'home' && !!s.detail);
  }
  _histTick() {   // componentDidUpdate：頁面／分頁／詳情面板一變就看要不要抓（涵蓋 go()、分頁籤、深連結、返回鍵）
    const s = this.state, k = s.page + '|' + s.ctab + '|' + s.rankTab + '|' + (s.detail ? 1 : 0);
    if (k === this._histK) return;
    this._histK = k;
    if (this._histWanted(s)) this.loadBorderHistory();
  }
  async loadLive() {
    this._liveAt = Date.now();
    try {
      // 前百與榜線分開抓：以前 Promise.all 一起等，榜線端點一壞連前百都顯示「無法載入」
      const [topR, brdR] = await Promise.allSettled([this.apiFetch('/event/live/top100'), this.apiFetch('/event/live/border')]);
      if (topR.status !== 'fulfilled') throw topR.reason;
      const top = topR.value;
      // 榜線的 T100 直接取前百第 100 名（同一輪已經抓到前百，不多打請求）；下游的顯示、快照、分析、預測都吃合併後的這份
      const brd = brdR.status === 'fulfilled' && brdR.value ? this.t100Merge(brdR.value, top) : this.bordersFromTop(top);
      this.setState({ live: top, borders: brd, liveLoad: false, liveErr: '', liveStaleAt: (top && top._stale_at) || 0,
        liveSrc: (top && top._stale_at) ? 'stale' : (top && top.via === 'tracker') ? 'tracker' : ((top && top.source === 'exmeaning') || (brd && brd.source === 'exmeaning')) ? 'exm' : ((top && top.source === 'haruki') || (brd && brd.source === 'haruki')) ? 'haruki' : 'hisekai' });
      if (this.state.pid) { if (this.SRV === 'jp') this.loadPlayerJp(this.state.pid); else this.matchMyRank(top); }
      this.snapPush(top, brd);
      if (this.state.page === 'rank') this.loadContrib();   // 群眾榜線：跟著每分鐘的輪詢（Worker 端快取 60 秒，前端也 60 秒內不重抓）
      // 公用快照要等 live 出來才知道期數。切頁時 live 常常還沒回,那次的
      // loadBorderHistory 會因為拿不到 ev.id 直接放棄,所以這裡補一次;
      // 它自己有 _histFor 去重,重複呼叫不會多打。只有用得到的頁才抓（約 500 KB，以前 28 頁都抓）。
      if (this._histWanted()) this.loadBorderHistory();
    } catch (e) {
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
        const list = (Array.isArray(l) ? l : []).slice().sort((a, b) => b.id - a.id);
        if (!list.length) throw new Error('empty');
        // 歷代活動預設最近一期「已結算」的（進行中的那期還不是最終前百）
        const cur = list.find(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= Date.now());
        this.setState(st => ({ evList: list, pastEv: st.pastEv || String((cur || list[0] || {}).id || '') }));
        return list;
      } catch (e) {
        this._evListPromise = null;
        this.setState({ pastErr: '活動清單載入失敗，點此重試' });
        return [];
      }
    })();
    return this._evListPromise;
  }
  async loadPast(id) {
    id = String(id || this.state.pastEv || '');
    if (!id) return;
    if (this._pastKey === id) return;
    this._pastKey = id;
    this.setState({ pastLoad: true, pastErr: '', pastTop: null, pastBrd: null });
    try {
      const [t, b] = await Promise.all([
        this.apiFetch('/event/' + id + '/top100').catch(() => null),
        this.apiFetch('/event/' + id + '/border').catch(() => null)
      ]);
      if (this._pastKey !== id) return;   // 期間又切了別期
      // 預設期數就是當期，所以這裡也會查到進行中的活動：T100 同樣取前百第 100 名（已結算的期數兩邊相同）
      this.setState({ pastTop: t, pastBrd: this.t100Merge(b, t), pastLoad: false, pastErr: (t || b) ? '' : '這一期查不到資料' });
    } catch (e) {
      if (this._pastKey === id) this.setState({ pastLoad: false, pastErr: '歷代資料載入失敗' });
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
    if (ev.id == null || this._histFor === ev.id) return;
    this._histFor = ev.id;
    try {
      let d = await fetch(this.HIST + '/' + ev.id + '.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
      /* GitHub 的排程常常 4～5 小時才跑一次，git 上的時序在兩次之間是空的；
         Worker 的追蹤器每 5 分鐘也記一筆，把最後一筆之後的補上（lite：不帶前百玩家 ID） */
      const since = d && Array.isArray(d.samples) && d.samples.length ? d.samples[d.samples.length - 1][0] : 0;
      const rec = await fetch(this.GAMES_API + '/snaps?lite=1&ev=' + ev.id + '&since=' + since).then(r => r.ok ? r.json() : null).catch(() => null);
      if (rec && Array.isArray(rec.snaps) && rec.snaps.length) {
        if (!d || !Array.isArray(d.samples)) { const m = rec.meta || {}; d = { eventId: ev.id, name: m.name || '', startAt: m.startAt || '', aggregateAt: m.aggregateAt || '', tiers: [], samples: [], top1: [], ranks: [] }; }
        this.mergeSnaps(d, rec.snaps);
      }
      // 換了資料就把單調修復的快取一起清掉,否則會沿用舊快照修出來的結果
      if (d && Array.isArray(d.samples)) { this._snapCache = null; this._histFixId = null; this._wlFixKey = null; this.setState({ hist: d }); }
    } catch (e) {}
  }
  /* 把 Worker 的快照 [秒, [[名次,分數]…], [前百分數…], [[章,角色,開始,結算,[[名次,分數]…]]…]] 接到 data/history 的格式後面：
     規則跟 tools/record-border.py 的 add_sample 一樣（既有段位順序不動、新段位往後加、距上一筆不足 4 分鐘就略過） */
  mergeSnaps(h, snaps) {
    h.tiers = h.tiers || []; h.samples = h.samples || []; h.top1 = h.top1 || []; h.ranks = h.ranks || [];
    /* 同一期的第 1 名分數只會增加。比之後任何一筆還高的快照，是換期瞬間 API 已換新期數、前百卻還是上一期的資料
       （台服 #184 開跑第 1 秒記到第 1 名 1.5 億），整筆丟掉，不然名次走勢會從上一期的分數「掉」下來。Worker 也會擋，這裡防舊快取。 */
    let lo = Infinity;
    const keep = snaps.slice().reverse().filter(([, , tops]) => {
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

  /* 榜線時間軸折線圖：回傳 SVG path 與座標軸標記 */
  histChart(evId, rank) {
    const list = this.snapList(evId).map(s => {
      const f = (s[1] || []).find(x => x[0] === rank);
      return f ? [s[0], f[1]] : null;
    }).filter(Boolean);
    if (list.length < 2) return null;
    return this.mkChart(list, { key: 'border' });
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
  wlChart(chapter, rank) {
    const w = this.wlSnap(chapter);
    if (!w || !Array.isArray(w.samples)) return null;
    const i = (w.tiers || []).indexOf(+rank);
    if (i < 0) return null;
    const list = w.samples.map(s => [s[0] * 1000, s[i + 1]]).filter(x => x[1] != null);
    if (list.length < 2) return null;
    return this.mkChart(list, { key: 'wl' });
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
  /* 由 [[毫秒, 值], ...] 產生折線圖所需的 path 與座標標記 */
  mkChart(list, opt) {
    const inv = !!(opt && opt.invert), fmt = (opt && opt.fmt) || (v => this.n(v));
    const key = (opt && opt.key) || 'c';
    const W = 640, H = 170, PL = 8, PR = 8, PT = 10, PB = 22;
    const t0 = list[0][0], t1 = list[list.length - 1][0];
    // Y 軸貼著資料的實際範圍，不從 0 起 —— 榜線動輒上千萬，
    // 從 0 畫的話一整期的變化只有幾像素，等於看不出東西。
    // 代價是視覺差距被放大，所以下面一定要把軸的起訖值標出來。
    const vs = list.map(x => x[1]);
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
    const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const md = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const spanH = (t1 - t0) / 3600000;
    return {
      W, H, line,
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
      n: list.length,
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
  bdbRef(evId) {
    const DB = (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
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
    const sorted = tiers.slice().sort((a, b) => a.rank - b.rank);
    let prev = null;
    const rows = sorted.map(t => {
      const series = this.bmSeriesTier(ck.id, t.rank);
      const e = est('tier', t.rank, t.score, series, prev ? { spec: 'T' + prev.rank, series: prev.series, score: prev.score } : null);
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
    // 前百逐名次線：現分來自前百即時名單，時序來自公用快照的 ranks
    const live = this.ranksOf(this.state.live);
    const rankRows = this.BM_RANK_LINES.map(pos => {
      const p = live.find(x => +x.rank === pos);
      if (!p || p.score == null) return null;
      const e = est('rank', pos, p.score, this.bmSeriesRank(pos), null);
      const gap = myScore != null ? (p.score - myScore) : null;
      return { pos, rank: pos, isRankLine: true, name: p.name || '', score: p.score, proj: e.proj, lo: e.lo, hi: e.hi, method: e.method, tag: e.tag,
               measured: false, speed: null, spanH: null, gap, refMed: null, refLo: null, refHi: null, refPos: null,
               needH: (gap != null && gap > 0 && mySpeed > 0) ? gap / mySpeed : null, reach: null };
    }).filter(Boolean);
    return { clock: ck, rows, rankRows, myScore, mySpeed, snapN: this.snapList(ck.id).length, ref, useModel, modelN };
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
      .filter(x => x.s24 > 0 && x.s1 / x.s24 <= 0.5)
      .sort((a, b) => (a.s1 / a.s24) - (b.s1 / b.s24));
    const fastest = list.slice().sort((a, b) => sp(b, 'h1') - sp(a, 'h1')).filter(r => sp(r, 'h1') > 0);
    return { list, online, grinding, idle, rounds1h, surging, cooling, fastest, mins, sp, cnt1, jp, score1h: list.reduce((a, r) => a + sp(r, 'h1'), 0) };
  }

  /* ---------- 生涯紀錄：掃過去各期 top100 找同一位玩家 ---------- */
  async loadHistory(uid, span) {
    let id = String(uid || '').trim();
    if (!id) { this.setState({ hisErr: '請先輸入或選擇玩家 ID' }); return; }
    if (this.state.hisLoad) return;
    this.setState({ hisLoad: true, hisErr: '', hisRows: null, hisProg: '' });
    const jp = this.SRV === 'jp';
    if (jp && !/^[0-9a-f]{64}$/.test(id)) {   // 日服前百名單的 ID 是追蹤器的雜湊；數字 ID 先查本期追蹤器換成雜湊
      this.setState({ hisProg: '查詢這個 ID 在日服追蹤器的紀錄…' });
      await this.jpUserLoad(id);
      const ju = (this._jpU || {})[id];
      if (!ju || !ju.hash) { this.setState({ hisLoad: false, hisProg: '', hisErr: ju && ju.err ? '日服追蹤器暫時連不上，請稍後再試' : '日服只能比對追蹤器記過的玩家（本期前百或榜線位置上的人）；這個 ID 本期沒有被記錄，查不到歷屆前百。可以改從下方前百名單挑。' }); return; }
      id = ju.hash;
    }
    try {
      const all = await this.loadEvList();
      const now = Date.now();
      const done = (all || []).filter(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= now && (!jp || +e.id >= this.JP_TRACK_FROM));
      const only = String(this.state.hisOnly || '').trim();
      let pick;
      if (only) {                                  // 只查指定期數
        pick = done.filter(e => String(e.id) === only);
        if (!pick.length) { this.setState({ hisLoad: false, hisErr: '找不到第 ' + only + ' 期，或該期尚未結算' }); return; }
      } else if (span === 'all') {                 // 全期掃描
        pick = done;
      } else {
        pick = done.slice(0, Math.max(3, +span || 20));
      }
      const rows = [];
      let n = 0;
      // 逐批查，避免一次打太多請求；每期 top100 約 75 KB
      const batch = 6;
      for (let i = 0; i < pick.length; i += batch) {
        const part = pick.slice(i, i + batch);
        const res = await Promise.all(part.map(e =>
          this.apiFetch('/event/' + e.id + '/top100')
            .then(d => ({ e, hit: this.ranksOf(d).find(r => this.sameUid(r.uid, id)) || null }))
            .catch(() => ({ e, hit: null }))
        ));
        res.forEach(x => { n++; if (x.hit) rows.push({ ev: x.e, rank: x.hit.rank, score: x.hit.score, name: x.hit.name }); });
        this.setState({ hisProg: '已查 ' + n + ' / ' + pick.length + ' 期，找到 ' + rows.length + ' 次入榜' });
      }
      rows.sort((a, b) => b.ev.id - a.ev.id);
      this.setState({ hisRows: rows, hisScanned: pick.length, hisUid: id, hisLoad: false, hisProg: '' });
    } catch (e) {
      this.setState({ hisLoad: false, hisErr: '生涯紀錄載入失敗，請稍後再試', hisProg: '' });
    }
  }

  /* 榜線趨勢:每一期都要打一次 /event/{id}/border,選「全部」就是一百多個請求。
     所以分批送(一次 8 個)並顯示進度,不要一口氣全轟過去。 */
  async loadTrend(force) {
    if (this.state.trendLoad) return;
    if (this.state.trend && !force) return;
    await this.loadEvList();
    const now = Date.now();
    const done = (this.state.evList || []).filter(e => new Date(e.aggregate_at || e.closed_at || e.start_at).getTime() <= now);
    const want = this.state.trendN === 'all' ? done.length : Math.max(2, +this.state.trendN || 12);
    const pick = done.slice(0, want);
    if (!pick.length) return;
    this.setState({ trendLoad: true, trendErr: '', trendProg: pick.length > 20 ? '0 / ' + pick.length : '' });
    try {
      const out = [];
      const BATCH = 8;
      for (let i = 0; i < pick.length; i += BATCH) {
        const part = await Promise.all(pick.slice(i, i + BATCH).map(e =>
          this.apiFetch('/event/' + e.id + '/border').then(b => ({ e, rows: this.bordersOf(b) })).catch(() => ({ e, rows: [] }))
        ));
        out.push(...part);
        if (pick.length > 20) this.setState({ trendProg: Math.min(i + BATCH, pick.length) + ' / ' + pick.length });
      }
      const ok = out.filter(x => x.rows.length);
      this.setState({ trend: ok.length ? ok : null, trendLoad: false, trendProg: '',
        trendErr: ok.length ? '' : '榜線趨勢載入失敗' });
    } catch (e) {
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

  normRank(r) {
    if (!r || typeof r !== 'object') return {};
    const prof = (r.last_player_info && r.last_player_info.profile) || r.userProfile || {};
    return {
      rank: Number(r.rank != null ? r.rank : r.ranking != null ? r.ranking : r.position),
      score: Number(r.score != null ? r.score : r.event_point != null ? r.event_point : r.point),
      lastScore: r.last_score != null ? Number(r.last_score) : null,   // 上一局實得,非累計
      speed1h: (r.last_1h_stats && r.last_1h_stats.speed) != null ? r.last_1h_stats.speed : null,
      // 遊戲內富文字標籤（<#fd4>、</color>）直接顯示會變成原文，先去掉
      name: String(r.name || r.user_name || r.nickname || prof.name || '—').replace(/<\/?(?:#[0-9a-fA-F]{3,8}|color(?:=[^<>]{1,12})?|b|i|u|size(?:=[^<>]{1,6})?)>/g, '') || '—',
      uid: String(r.user_id != null ? r.user_id : r.userId != null ? r.userId : prof.id != null ? prof.id : r.id || ''),
      stats: { h1: r.last_1h_stats || null, h3: r.last_3h_stats || null, h24: r.last_24h_stats || null },
      lastPlayed: r.last_played_at || null,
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
      el.src = './js/core.js?v=9969843b35';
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
    if (this.state.accData || this._accP) return;
    this._accP = fetch('data/border-accuracy.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null)
      .then(d => { this.setState({ accData: d || { missing: true } }); return d; })
      .catch(() => { this._accP = null; return null; });
  }
  accSum() {
    const D = this.state.accData, T = D && D.summary && D.summary.tier && D.summary.tier['0.5'];
    if (!T || !T.all || T.all.medAPE == null) return null;
    const R = D.summary.rank && D.summary.rank['0.5'] && D.summary.rank['0.5'].all;
    const pc = v => (v * 100).toFixed(1) + '%';
    return { n: (D.events || []).length, med: pc(T.all.medAPE), lin: T.all.linMedAPE != null ? pc(T.all.linMedAPE) : '', rank: R && R.medAPE != null ? pc(R.medAPE) : '' };
  }
  accErrNote() { const a = this.accSum(); return a ? '（' + a.n + ' 期回測，進度 50% 時中位誤差 ' + a.med + '）' : ''; }
  accBiasText() {
    const a = this.accSum(), tail = 'T100 與前三名是少數人的個人行為，誤差較大，越前面越不準，目標線請看區間上緣。';
    if (!a) return '模型以留一法回測（數字見「預測準確度」頁）；' + tail;
    return '模型以 ' + a.n + ' 期留一法回測：進度 50% 時主榜中位誤差 ' + a.med + (a.lin ? '（線性外推 ' + a.lin + '）' : '') + (a.rank ? '、前百逐名 ' + a.rank : '') + '；' + tail;
  }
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
      const pr = await fetch('data/border-model.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null);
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
  async loadBorderDB() {
    if (this.state.bdbReady || this._bdbLoading) return;
    this._bdbLoading = true;
    if (typeof BORDERS_DB !== 'undefined') { this.setState({ bdbReady: true }); return; }
    await new Promise(res => {
      const s = document.createElement('script');
      // 這支由 CI 定期重建,不能吃 immutable 快取(vercel.json 已設 must-revalidate)
      s.src = this.SRV === 'jp' ? scData('borders-db-jp.js') : scData('borders-db.js');   // 日服：Sekai Viewer／Haruki 終線拼的日服歷屆榜線（同一個全域 BORDERS_DB）
      s.onload = () => { this.setState({ bdbReady: true }); res(); };
      s.onerror = () => { this.setState({ bdbErr: '榜線資料庫載入失敗' }); res(); };
      document.head.appendChild(s);
    });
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
    analysis: ['時速', '效率', '活動P', '加成', '跑榜'],
    borderdb: ['榜線', '跑榜', '車隊'],
    calc:     ['加成', '綜合力', '活動P', '效率', '火', '體力'],
    deckpro:  ['綜合力', '技能', '加成', '站位'],
    gacha:    ['卡池', '抽卡', '天井', '綠券'],
    gachasim: ['天井', '抽卡', '綠券', '卡面'],
    shop:     ['體力', '效益'],
    b30:      ['定數', '綜合力'],
    haruki:   ['綜合力', '加成', '技能', '角色等級'],
    songs:    ['定數', 'live'],
    rate:     ['卡面', '成員'],
    collect:  ['卡面'],
    calendar: ['活動', '卡池'],
  };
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

  /* 儀表板用的多系列折線圖。既有的 mkChart 是單系列、且為「榜線」這種
     大數值設計(Y 軸不從 0 起);儀表板要比較「幾個人／幾次」這種小數值,
     從 0 起才不會把 1 和 2 的差距畫成天壤之別。 */
  dashChart(days, series, colors) {
    const keys = Object.keys(series || {});
    if (!keys.length || !days || days.length < 2) return null;
    const W = 640, H = 170, PL = 30, PR = 10, PT = 12, PB = 24;
    let hi = 0;
    keys.forEach(k => (series[k] || []).forEach(v => { if (+v > hi) hi = +v; }));
    hi = Math.max(1, hi);
    const nice = Math.pow(10, Math.floor(Math.log10(hi)));
    const top = Math.ceil(hi / nice) * nice;                    // 讓 Y 軸頂端是整數刻度
    const X = i => PL + (i / (days.length - 1)) * (W - PL - PR);
    const Y = v => PT + (1 - (+v || 0) / top) * (H - PT - PB);
    const paths = keys.map((k, ki) => ({
      key: k, color: (colors && colors[k]) || ['#4ad1e8', '#ff9db4', '#b8e561', '#ffd94d'][ki % 4],
      d: (series[k] || []).map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' '),
      last: (series[k] || [])[(series[k] || []).length - 1] || 0,
      total: (series[k] || []).reduce((a, b) => a + (+b || 0), 0),
    }));
    const ticks = [0, 0.5, 1].map(f => ({ v: Math.round(top * (1 - f)), y: (PT + f * (H - PT - PB)).toFixed(1) }));
    const xlab = [0, days.length >> 1, days.length - 1].map(i => ({ x: X(i).toFixed(1), l: days[i] }));
    return { W, H, paths, ticks, xlab, top, gx1: PL, gx2: W - PR };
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
     只有登入且核准的使用者用得到，一般訪客不必下載那 500 KB。
     用到 AI 成員之前先 await this.loadAi()；renderVals 讀 AI_TEMPLATES 之類的要加 || []。 */
  async loadAi() {
    if (!this._aiReady) {
      this.loadSyslog(); this.loadAliases(); this.loadChangelog();   // 助手的「找功能／更新記錄」會搜尋 SYSLOG、ALIASES 與 CHANGELOG
      this._aiReady = import('./js/ai.min.js?v=16753826d1').then(m => { Object.assign(this, m.aiMembers.call(this)); this.setState({ aiReady: true }); return true; })
        .catch(e => { this._aiReady = null; this._toast('AI 模組載入失敗，請重新整理'); throw e; });
    }
    return this._aiReady;
  }
  /* ---------- 私車排班（延後載入，程式在 js/car.js；約四分之一的 App 程式只有進車隊頁才載） ---------- */
  loadCar() {
    if (this._carMod === true) return Promise.resolve(true);
    if (this._carMod) return this._carMod;
    this._carMod = import('./js/car.min.js?v=30b0ba899e').then(m => { Object.assign(this, m.carMembers.call(this)); this._carMod = true; this.setState({ carMod: true, carModErr: '' }); return true; })
      .catch(() => { this._carMod = null; this.setState({ carModErr: '車隊程式載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._carMod;
  }
  /* 進頁、登入後都會叫 carLoad；模組載好之後這支會被 js/car.js 的同名方法蓋掉（Object.assign 到實例上） */
  carLoad(...a) { return this.loadCar().then(ok => ok && this.carLoad(...a)); }
  /* ---------- 線上客服（延後載入，程式在 js/help.js）：開站閒下來就預載，第一次點開不用等 ---------- */
  loadHelp() {
    if (!this._hpReady) {
      this.loadAliases();
      this._hpReady = import('./js/help.js?v=a29b9cbd92').then(m => { Object.assign(this, m.helpMembers.call(this)); this.setState({ hpReady: true }); this.hpInit(); return true; })
        .catch(e => { this._hpReady = null; throw e; });
    }
    return this._hpReady;
  }
  /* 模組還沒載入時的右下角按鈕：只要位置與點擊 */
  hpBase(s) {
    const mob = !!s.mobile;
    const fabBottom = mob ? (s.playerOn ? 'calc(150px + env(safe-area-inset-bottom,0px))' : 'calc(84px + env(safe-area-inset-bottom,0px))') : (s.playerOn ? '100px' : '22px');
    return { hpFabBottom: fabBottom, hpOpen: false, hpPanel: false, hpState: 'closed', hpBadgeOn: false, hpTipOn: false, hpFabLabel: '線上客服：小幫手、AI 助手與留言給 omega', hpAva: this.charaSd(21) };
  }
  /* ---------- Haruki 專區（延後載入，程式在 js/haruki.js；組卡引擎另在 js/hk-deck-worker.js） ---------- */
  hzLoad() {
    if (!this._hzReady) {
      this._hzReady = import('./js/haruki.js?v=642cb19cd1').then(m => { Object.assign(this, m.hzMembers.call(this)); this.setState({ hzReady: true }); this.hzInit(); return true; })
        .catch(e => { this._hzReady = null; this._toast('Haruki 專區載入失敗，請重新整理'); throw e; });
    } else if (this.state.hzReady && this.hzInit) this.hkSuiteMeta().then(meta => this.setState({ hzMeta: meta })).catch(() => {});
    return this._hzReady;
  }

  /* ---------- 製作工具：追加圖與譜面預覽（延後載入，程式在 js/maker.js） ---------- */
  mkLoad() {
    if (this._mkReady) return this._mkReady;
    this._mkReady = import('./js/maker.js?v=4c750d6534').then(m => { Object.assign(this, m.makerMembers.call(this)); this.mkInit(); return true; })
      .catch(() => { this._mkReady = null; this.setState({ mkErr: '製作工具載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._mkReady;
  }

  /* 第一次畫面出來：收掉 app.html 的開機畫面（#boot），再開始抓字型。
     字型以前跟主程式同時下載，慢速網路下兩邊搶頻寬，主程式晚一秒到；現在等畫面出來才抓，display=swap 先用系統字型。 */
  /* 圖片載完才淡入：插進畫面時還沒載完的 <img> 先透明，load／error 後 0.4 秒淡入；已經在快取裡的照常直接顯示。
     src 換掉（詳細視窗換卡）也一樣。只加 class，不碰 inline style（onImgErr 設的 opacity 仍然優先）。 */
  _imgFade() {
    if (this._imgMo || typeof MutationObserver === 'undefined') return;
    try { if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}
    const done = ev => { const i = ev.currentTarget; i.removeEventListener('load', done); i.removeEventListener('error', done); i.classList.remove('if-0'); i.classList.add('if-1'); };
    const hook = i => {
      if (i.complete || i.closest('#boot')) return;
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
    if (bd) { const nm = this.charShort(bd.ch) || ''; out.line = tr('今天是 ' + nm + ' 的生日'); out.accent = this.CHARA_COLOR[bd.ch]; out.words = [tr(nm), 'HAPPY BIRTHDAY']; }
    const ev = this.eventOf(s.live);
    if (ev && ev.name && this._endMs && this._endMs > Date.now()) {
      const l = tr('「' + ev.name + '」進行中・剩 ' + this.dur(this._endMs - Date.now()));   // 名稱放「」：英日介面照句型翻、活動名換成日服原名
      if (out.line) out.sub = l; else { out.line = l; out.words = [ev.name, tr('活動進行中')]; }
    }
    if (!out.line) out.line = d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + tr('（' + '日一二三四五六'[d.getDay()] + '）');
    if (!out.sub) out.sub = tr('Project SEKAI 台服資源站・資料每日自動更新');
    return out;
  }
  playIntro(mode) {
    if (this._introBusy) return Promise.resolve(null);
    this._introBusy = true;
    const tr = x => this._introTr(x);
    return import('./js/intro.js?v=12eb98e2aa').then(m => {
      const h = m.playIntro({
        mode, colors: Object.values(this.CHARA_COLOR), title: ['SEKAI', tr('資源中心')],
        labels: { skip: tr('略過 ✕'), off: tr('不再自動播放'), hint: tr('點一下畫面換下一個・拖曳攪動粒子'), label: tr('開場動畫'), close: tr('離開 ✕') },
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
    this._wzReady = import('./js/wl3zone.js?v=89e7a76d79').then(m => { Object.assign(this, m.wzMembers.call(this)); this._wzH = this.wzHandlers(); this.wzInit(); return true; })
      .catch(() => { this._wzReady = null; this.setState({ wzErr: 'WL3 專區載入失敗，請檢查網路後按「重試」。' }); return false; });
    return this._wzReady;
  }

  /* ---------- WL3 綜合力計算器（延後載入，程式在 js/wl3pow.js，資料在 data/wl3-power.js） ---------- */
  wpLoad() {
    if (this._wpReady) return this._wpReady;
    this.setState({ wpErr: '' });
    this._wpReady = import('./js/wl3pow.js?v=eca4e89e5a').then(m => { Object.assign(this, m.wpMembers.call(this)); this._wpH = this.wpHandlers(); this.wpInit(); return true; })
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
    const r = await fetch(this.GAMES_API + path, o);
    let d = null; try { d = await r.json(); } catch (e) {}
    // 後端的 error 是機器可讀的代碼(server_error…),message 才是人看的原因。
    // 原本只取 error,結果畫面只顯示「server_error」,等於什麼都沒說。
    if (!r.ok) {
      const code = (d && d.error) || ('HTTP ' + r.status);
      const why = d && d.message ? (' — ' + d.message) : '';
      throw Object.assign(new Error(code + why), { status: r.status, code, data: d });
    }
    return d;
  }

  /* 開站就問一次「我是誰」。失敗不擋任何既有功能 —— 整站在沒登入時本來就能用。 */
  async loadMe() {
    if (this._meLoading) return;
    this._meLoading = true;
    try {
      const d = await this.api('/api/me');
      this.setState({ me: d && d.user ? d.user : null, meErr: '' });
      /* 把後端存著的申請內容帶回表單,並在完全沒填過時用本機綁定的 Player ID 補上 ——
         多數人早就在其他頁綁過了,不該叫他再打一次十九位數字。
         只在欄位還是空的時候補,否則使用者清空欄位會被一直塞回去。 */
      const mu = (d && d.user) || null;
      if (mu && mu.status === 'pending') {
        this.setState(st => {
          const patch = {};
          if (!st.applyUid) {
            let local = '';
            try { local = localStorage.getItem('sekai-app-pid') || ''; } catch (er) {}
            patch.applyUid = mu.apply_uid || local || '';
          }
          if (!st.applyLv && mu.apply_level) patch.applyLv = +mu.apply_level;
          if (!st.applyNote && mu.apply_note) patch.applyNote = mu.apply_note;
          return patch;
        });
      }
      if (d && d.user && d.user.status === 'approved') { this.pullCloud(); this.loadNotices(); this.loadCredits(); this.loadUsage();
        /* 登入前在首頁按「結算前提醒我」帶好的表單：登入回來後放回帳號頁的訂閱表單 */
        try { const pend = sessionStorage.getItem('sekai-wform-pending'); if (pend) { sessionStorage.removeItem('sekai-wform-pending'); const P = JSON.parse(pend); if (P && P.kind && !this.state.wForm) { this.setState({ wForm: P, wBusy: '已帶入登入前選的提醒，確認後按建立' }); if (this.state.page !== 'account') this.go('account'); } } } catch (er) {} }
    } catch (e) {
      /* 這裡本來把錯誤吞掉只顯示「未登入」,結果 CORS、cookie、500 全都長一樣,
         連我自己都查不出是哪一種。改成把實際原因留下來顯示在畫面上。 */
      this.setState({ me: null, meErr: (e && e.message) || String(e) });
    } finally {
      this._meLoading = false;
      if (this.state.page === 'car') setTimeout(() => this.carLoad(), 0);   // 車隊頁要等知道是誰才能問有哪些車隊
    }
  }

  /* ---------- 私車排班（菜根機器人的排班，經 Worker 的 /car/api/* 代理） ----------
     Worker 驗站內登入、簽章後轉給機器人；權限（成員／管理員）由機器人依車隊角色決定。
     每個請求都帶 gid（哪個車隊）與 car（1～3 車），三車各自一份班表、各自運作。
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
      await this.api('/auth/password/login', { method: 'POST', body: { username: u, password: p } });
      this.setState({ lgBusy: false, lgPass: '' });
      await this.loadMe();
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
      const d = await this.api('/auth/qq/start', { method: 'POST', body });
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
      try { d = await this.api('/auth/qq/poll?k=' + encodeURIComponent(q.k)); } catch (e) { d = e && e.status === 404 ? { status: 'expired' } : null; }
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
        await this.loadMe();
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
      await this.api('/auth/password/reset', { method: 'POST', body: { resetToken: q.token, password: p } });
      // Worker 重設成功時已經順便發了登入 cookie，直接重新問「我是誰」就好，不用再叫使用者登入一次
      this.setState({ lgBusy: false, lgQQ: null, lgNewPass: '', lgMode: 'login', lgPass: '', lgMsg: '' });
    } catch (e) { this.setState({ lgBusy: false, lgQQ: Object.assign({}, q, { msg: this._authErr(e) }) }); return; }
    await this.loadMe();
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
      await this.api('/auth/password/set', { method: 'POST', body });
      this.setState({ pwBusy: false, pwCur: '', pwNew: '', pwUser: '', pwMsg: me.hasPassword ? '密碼已更新，其他裝置已登出（這個瀏覽器維持登入）' : '已設定帳號密碼，之後可以用帳號密碼登入' });
      await this.loadMe();
    } catch (e) { this.setState({ pwBusy: false, pwMsg: this._authErr(e) }); }
  }

  /* 私車排班頁、登入卡、帳號頁「登入方式」、QQ 驗證碼視窗的畫面資料 */
  /* 登入卡（車隊頁與帳號頁共用）＋帳號頁；車隊頁本體見 js/car.js */
  lgVals(s) {
    const isCar = s.page === 'car', isAcc = s.page === 'account', isNtc = s.page === 'notices', me = s.me, api = this.GAMES_API;
    const back = isCar ? ('/app.html?page=car' + (s.g ? '&g=' + encodeURIComponent(s.g) : '')) : isNtc ? '/app.html?page=notices' : '/app.html?page=account';
    const segOn = on => on ? { bg: 'var(--card)', fg: 'var(--ink)', sh: 'var(--sh-xs)' } : { bg: 'transparent', fg: 'var(--text-2)', sh: 'none' };
    const pill = on => on ? { bg: 'var(--ink-grad)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    const q = s.lgQQ;
    const qLeft = q ? Math.max(0, Math.ceil((q.exp - (q.now || Date.now())) / 1000)) : 0;
    const out = {
      isCar,
      /* 登入卡：車隊頁與帳號頁在未登入時共用 */
      // 通知頁也用同一張登入卡（以前只給 Google 一種，帳號頁有 Discord、Google、帳號密碼三種）
      lgShow: (isCar || isAcc || isNtc) && (me === null || (isCar && !!me && s.carNeed === 'login')),
      lgTitle: isCar ? '登入以使用私車排班' : isNtc ? '登入以查看站內通知' : '登入以同步你的資料',
      lgDesc: isCar ? '車隊頁只顯示你所在車隊的班表。Discord 車隊用 Discord 登入；QQ 車隊用綁定過 QQ 的帳號密碼登入。'
        : '登入後遊戲 uid、持卡勾選、編組設定會存到雲端跨裝置共用，也能使用偵測訂閱與私車排班。',
      lgDiscordUrl: api + '/auth/discord?r=' + encodeURIComponent(back),
      lgGoogleUrl: api + '/auth/google?r=' + encodeURIComponent(back),
      lgModeLogin: (s.lgMode || 'login') === 'login', lgModeQQ: s.lgMode === 'qqreg', lgModeReset: s.lgMode === 'reset',
      lgModeTitle: s.lgMode === 'qqreg' ? 'QQ 車隊：用 QQ 註冊' : s.lgMode === 'reset' ? '忘記密碼' : '或用帳號密碼',
      lgPwShow: s.lgMode !== 'reset', lgPwAuto: s.lgMode === 'qqreg' ? 'new-password' : 'current-password',
      lgPwPh: s.lgMode === 'qqreg' ? '設定密碼（8～64 字）' : '密碼',
      lgLinks: ((s.lgMode || 'login') === 'login' ? [['qqreg', 'QQ 車隊？用 QQ 註冊'], ['reset', '忘記密碼']]
        : [['login', '← 回到帳號密碼登入'], s.lgMode === 'qqreg' ? ['reset', '忘記密碼'] : ['qqreg', '用 QQ 註冊']])
        .map(([v, n], i) => ({ v, n, fg: i === 0 ? 'var(--accent-deep)' : 'var(--text-3)' })),
      lgUser: s.lgUser || '', lgPass: s.lgPass || '', lgMsg: s.lgMsg || '', lgHasMsg: !!s.lgMsg,
      lgBtn: s.lgBusy ? '處理中…' : '登入', lgQQBtn: s.lgBusy ? '處理中…' : '取得 QQ 驗證碼', lgResetBtn: s.lgBusy ? '處理中…' : '用 QQ 驗證身分',
      lgErr: me === null ? (s.meErr || '') : '',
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
      });
      return out;
    }

    /* ===== 車隊頁 ===== 本體在 js/car.js 的 carPageVals；程式還沒載入時先給模板「載入中／載入失敗」 */
    return typeof this.carPageVals === 'function' ? this.carPageVals(s, out)
      : Object.assign(out, { carCodeWait: !s.carModErr && !out.lgShow, carCodeErr: s.carModErr || '' });
  }

  /* 雲端設定 → 本機。只補「本機沒有」的鍵，不覆蓋使用者當下的操作,
     否則在 A 裝置改到一半會被 B 裝置的舊值蓋掉。 */
  async pullCloud() {
    try {
      const d = await this.api('/api/prefs');
      const p = (d && d.prefs) || {}, got = [];
      Object.keys(p).forEach(k => {
        if (this.CLOUD_KEYS.indexOf(k) < 0) return;   // 舊版寫上去的無用鍵不落地
        try { if (localStorage.getItem(k) == null) { const v = p[k]; localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); got.push(k); } } catch (e) {}
      });
      if (got.length) this._rehydrate(got);
      this._cloudAt = Date.now();
    } catch (e) {}
  }

  /* 雲端補上的鍵，能立刻反映到畫面的就反映，其餘重新整理後生效 */
  _rehydrate(keys) {
    const rd = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    const patch = {};
    if (keys.includes('sekai-layout')) { const L = rd('sekai-layout'); if (L && typeof L === 'object') patch.layout = L; }
    if (keys.includes('sekai-mst-done')) patch.mstDone = rd('sekai-mst-done') || {};
    if (keys.includes('sekai-mst-own')) patch.mstOwn = rd('sekai-mst-own') || {};
    if (keys.includes('sekai-app-pid') && !this.state.pid) { let id = ''; try { id = localStorage.getItem('sekai-app-pid') || ''; } catch (e) {} if (id) { patch.pid = id; this.loadPlayer(id); } }
    if (Object.keys(patch).length) this.setState(patch);
    this._toast('已從雲端補上 ' + keys.length + ' 項設定');
  }

  /* ---------- 自訂版面 ---------- */
  // 預設順序：今日摘要排在摸魚表推廣卡前面（推廣卡在手機上比當期資訊還搶眼）；使用者自訂過的順序照舊
  HOME_BLOCKS = [['hero', '進行中的活動'], ['phase', '現在該做什麼'], ['digest', '今日摘要'], ['moyu', '摸魚表'], ['me', '我的排名 ＋ 遊戲通知／主要卡池'], ['studio', '當期跑榜最佳化小窗'], ['gacha', '近期卡池'], ['units', '依團體看卡池'], ['quick', '快速前往']];
  layoutOf(scope) { const L = (this.state.layout || {})[scope] || {}; return { order: Array.isArray(L.order) ? L.order : [], hidden: Array.isArray(L.hidden) ? L.hidden : [] }; }
  /* 依使用者設定重排：沒排到的照原本順序接在後面（新功能上線時才不會消失）。 */
  layoutApply(ids, scope) {
    const L = this.layoutOf(scope);
    const rank = {}; L.order.forEach((id, i) => { rank[id] = i; });
    return ids.slice().sort((a, b) => ((rank[a] == null ? 999 : rank[a]) - (rank[b] == null ? 999 : rank[b])));
  }
  layoutSave(next) {
    this.setState({ layout: next });
    try { localStorage.setItem('sekai-layout', JSON.stringify(next)); } catch (e) {}
    // 登入且已核准就順手同步到雲端；連按好幾下只送最後一次
    clearTimeout(this._layoutPush);
    this._layoutPush = setTimeout(() => {
      if (this.state.me && this.state.me.status === 'approved') { this.pushCloud().catch(() => {}); }
    }, 1500);
  }
  layoutMove(scope, id, dir, allIds) {
    const cur = this.layoutApply(allIds, scope);
    const i = cur.indexOf(id); if (i < 0) return;
    const j = dir === 'up' ? i - 1 : i + 1; if (j < 0 || j >= cur.length) return;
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
  QUICK_SUB = { calc: '一套設定通吃所有計算', rank: 'T100 與分段榜線', gacha: '235 筆台服預測', songs: '難度與團體篩選', calendar: '本月卡池一目瞭然', res: '官方・社群・工具' };
  quickAll() { return (this._navSpecIds || []).filter(id => !['home', 'account', 'notices', 'assistant', 'admin', 'settings'].includes(id)); }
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
  /* 功能引導的四步：文案放這裡，畫面只負責翻頁 */
  GUIDE = [
    { t: '歡迎來到 SEKAI 資源中心', b: '這裡把世界計畫台服的活動、卡池、歌曲、計算工具與圖鑑都收在一起。先挑一個喜歡的顯示版本，點了馬上換給你看；之後在「設定」頁也能隨時切換。', k: '', pick: 'skin' },
    { t: '搜尋什麼都從這裡開始', b: '點首頁上方的搜尋列，或按 ⌘K（Windows 用 Ctrl K）、鍵盤上的「/」：功能、歌曲、角色、活動期數與設定都搜得到，也聽得懂玩家的說法（摸魚、T100、交換所），還能直接輸入「ep 1500000」這種算式。', k: '⌘ K' },
    { t: '側欄只有 19 個入口', b: '分成主頁、追活動、圖鑑與資料、計算工具、社群與說明五區。同一類的頁面併成一個入口，點進去後在頁首的分頁籤切換，例如「排名與榜線」裡有即時排名、榜線資料庫、分析中心、活動分布與玩家查詢；手機的「更多」也是同一份清單。', k: '' },
    { t: '把首頁變成你的', b: '綁定 Player ID 之後首頁會顯示你的名次、時速與周回；右上角的「自訂首頁」可以調整區塊順序、選要顯示哪些數字與快速入口。主題、顯示版本、語言、伺服器與備份都集中在側欄的「設定」。', k: '' },
  ];
  guideStep(dir) {
    const g = this.state.guide; if (!g) return;
    const n = g.step + dir;
    if (n >= this.GUIDE.length) { this.guideClose(); return; }
    this.setState({ guide: { step: Math.max(0, n) } });
  }
  guideClose() {
    if (this.state.guideHide) { try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} }
    this.setState({ guide: null });
  }

  /* ── 介紹頁「指令導覽」（CMD_TOUR）──
     狀態：btCat／btIdx 現在在哪一條、btSide dc|qq、btPhase idle→typing→sent→reply→done、
     btTyped 已打進輸入框的字、btAuto 自動播放、btTry 試打看看的輸入。
     計時器只有一支（_btT），換條、換邊、離開頁面都先清掉；prefers-reduced-motion 不逐字打，直接顯示。 */
  btPos() {
    const s = this.state, cats = this.CMD_TOUR;
    const c = Math.min(Math.max(s.btCat == null ? 1 : +s.btCat, 0), cats.length - 1);
    const i = Math.min(Math.max(+s.btIdx || 0, 0), cats[c].items.length - 1);
    return { c, i, cat: cats[c], it: cats[c].items[i] };
  }
  btSideOf() { return this.state.btSide === 'qq' ? 'qq' : 'dc'; }
  /* 這一條在目前這一邊的寫法；那一邊沒有就退到另一邊（畫面會註明） */
  btCmdOf(it, side) {
    if (!it) return '';
    if (it.ui) return it.ui;
    const sd = side || this.btSideOf();
    return (sd === 'qq' ? (it.qq || it.dc) : (it.dc || it.qq)) || '';
  }
  btRM() { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } }
  btTimer(fn, ms) {
    this.btStopTimer();
    this._btT = setTimeout(() => { this._btT = null; if (this.state.page !== 'bot') return; fn(); }, ms);
  }
  btStopTimer() { if (this._btT) { clearTimeout(this._btT); this._btT = null; } }
  btGoto(c, i, play) {
    this.btStopTimer();
    const cats = this.CMD_TOUR;
    c = Math.min(Math.max(+c || 0, 0), cats.length - 1);
    i = Math.min(Math.max(+i || 0, 0), cats[c].items.length - 1);
    const patch = { btCat: c, btIdx: i, btTyped: '', btPhase: 'idle' };
    if (cats[c].id === 'qq') patch.btSide = 'qq';   // QQ 群那一類本來就是 QQ 寫法
    this.setState(patch);
    if (play) this.btPlay();
  }
  /* 往前／往後一條，跨分類；到頭回 false（自動播放靠這個停） */
  btStep(dir) {
    const { c, i } = this.btPos(), cats = this.CMD_TOUR;
    let nc = c, ni = i + dir;
    if (ni < 0) { if (c === 0) return false; nc = c - 1; ni = cats[nc].items.length - 1; }
    else if (ni >= cats[c].items.length) { if (c >= cats.length - 1) return false; nc = c + 1; ni = 0; }
    this.btGoto(nc, ni, true);
    return true;
  }
  btPlay() {
    this.btStopTimer();
    const { it } = this.btPos();
    const cmd = this.btCmdOf(it);
    if (!cmd) return;
    const finish = () => { this.setState({ btTyped: cmd, btPhase: 'done' }); this.btAfterDone(); };
    if (this.btRM() || it.ui) { finish(); return; }   // 減少動態：不逐字打；網頁那類是按鈕，沒有打字
    this.setState({ btTyped: '', btPhase: 'typing' });
    const step = () => {
      const cur = this.state.btTyped || '';
      if (cur.length >= cmd.length) {
        this.btTimer(() => { this.setState({ btPhase: 'sent' });
          this.btTimer(() => { this.setState({ btPhase: 'reply' });
            this.btTimer(finish, 420); }, 520); }, 340);
        return;
      }
      this.setState({ btTyped: cmd.slice(0, cur.length + 1) });
      this.btTimer(step, /[　-鿿＀-￯]/.test(cmd[cur.length]) ? 105 : 65);
    };
    this.btTimer(step, 180);
  }
  btAfterDone() {
    if (!this.state.btAuto) return;
    this.btTimer(() => { if (!this.btStep(1)) this.setState({ btAuto: false }); }, this.btRM() ? 2200 : 3000);
  }
  btSetSide(sd) {
    this.btStopTimer();
    const ph = this.state.btPhase || 'idle';
    const { it } = this.btPos();
    const patch = { btSide: sd === 'qq' ? 'qq' : 'dc' };
    // 已經播過的就直接換成那一邊的寫法，不用重播；打到一半就直接打完
    if (ph !== 'idle') { patch.btTyped = this.btCmdOf(it, patch.btSide); patch.btPhase = 'done'; }
    this.setState(patch);
  }
  btAutoToggle() {
    const on = !this.state.btAuto;
    this.setState({ btAuto: on });
    const ph = this.state.btPhase || 'idle';
    // 關掉：正在打字就讓它打完（btAfterDone 會看 btAuto 不再往下走）；已經播完就只取消「換下一條」的計時
    if (!on) { if (ph === 'done' || ph === 'idle') this.btStopTimer(); return; }
    if (ph === 'done') { if (!this.btStep(1)) this.setState({ btAuto: false }); }
    else if (ph !== 'typing') this.btPlay();
  }
  /* 「試打看看」：本機解析快捷寫法，只認得清單上那幾種格式，不打任何 API。
     回 { ok, title, lines }；ok=false 時 lines 是「怎麼寫」的提示。 */
  btParse(raw) {
    let s = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!s) return null;
    const bad = (why) => ({ ok: false, title: why || '認不得這一條', lines: [
      '快捷寫法是「字母＋時段」：h20-24 推手、s20-24 S6、d20-24 雙開、r20-24 跑者報跑、x20-24 取消；兩段用逗號分開 h20-22,23-24；後面可接 明天、4/12、+1、2車、同車、多開或備註。',
      '查榜：t100、e、e50、e1-10、140e50、b、140b、c21、wl21、m、pt1、pc 當前 目標、pcm 目標。',
      '登記與綁定：%小明 h3.80（s／d／r 換倍率種類）、myid 12345678。',
      'QQ 的寫法前面加斜線、字母後空一格：/h 20-24、/砍 20-24、/登记 小明 h3.80、/绑定 12345678、/c 21、/wl 179 21、/控分（/pc）當前 目標、/pcm 目標。',
    ] });
    const n = v => Number(String(v).replace(/,/g, '')).toLocaleString('en-US');
    const isQQ = /^\//.test(s);
    let m;
    // QQ 斜線：先翻成 Discord 的快捷寫法再解析，說明裡註明這是 QQ 寫法
    if (isQQ) {
      const q = s.slice(1).trim();
      // 每條回 Discord 寫法（接著用 Discord 的解析）、'/xx'（QQ 專屬指令，查 desc 表）或直接回結果物件（QQ 才有、沒有 Discord 對應的）
      const map = [[/^(h|s|d|r|x)\s+(.*)$/i, (a) => a[1].toLowerCase() + a[2]], [/^砍\s+(.*)$/, a => 'x' + a[1]], [/^外援\s+(.*)$/, a => 'h' + a[1] + ' 外援'],
        [/^登记\s+(.*)$/, a => '%' + a[1]], [/^绑定\s*(\d+)$/, a => 'myid ' + a[1]],
        [/^排名\s*(\d+)?$/, a => ({ ok: true, title: 'QQ：前 ' + (a[1] || '100') + ' 名', lines: ['回前 N 名的純文字名單（T1. 名字 · 分數…），N 只收 10、30、50、100；單一名次的分數與時速用 /e 名次。'] })],
        [/^e(?:\s+(.*))?$/i, a => 'e' + (a[1] || '')],
        [/^榜线\s*(?:(\d+)\.(\d+)|(\d+)|第(\d+)期|(上期))?$/, a => a[5] ? { ok: true, title: 'QQ：上一期的最終榜線', lines: ['最近結束的那一期；World Link 期會列出各章節，接著可打 /榜线 期數.章節。'] } : (a[1] ? a[1] + 'wl' + a[2] + 'b' : (a[3] || a[4] || '') + 'b')],
        [/^我的$/, () => 'm'], [/^报跑\s+(.*)$/, a => 'bgn' + a[1]], [/^砍跑\s+(.*)$/, a => 'ccl' + a[1]], [/^快捷\s+(.*)$/, a => a[1]],
        [/^c\s+(\d{1,2})\s*(榜线|我的)?$/, a => 'c' + a[1] + (a[2] === '榜线' ? 'b' : a[2] === '我的' ? 'm' : '')],
        [/^c\s+(\d{1,2})\s+(\d{1,3})(?:\s*[-~]\s*(\d{1,3}))?$/, a => 'c' + a[1] + 'e' + a[2] + (a[3] ? '-' + a[3] : '')],
        [/^wl\s+(?:(\d{1,4})\s+)?(\d{1,2})$/, a => (a[1] || '') + 'wl' + a[2]],
        [/^(?:控分|pc)\s+([\d,]+)\s+([\d,]+)/, a => 'pc ' + a[1] + ' ' + a[2]], [/^pcm\s+([\d,]+)/, a => 'pcm ' + a[1]],
        [/^色段\s*(\d+)?$/, a => ({ ok: true, title: 'QQ：色段分析' + (a[1] ? ' 玩家 ' + a[1] : ''), lines: ['出那位玩家的色段圖：每小時幾場、場均多少；Discord 用 pt1～pt3 看 Top 名次。'] })],
        [/^班表\s*(今天|明天|后天|後天|\+\d{1,2}|\d{1,2}[-\/]\d{1,2}|\d{4}-\d{2}-\d{2}|[一二三123]?[车車]|车[23])?$/, a => 'sch' + (a[1] || '今天')], [/^缺\s*(.*)$/, () => 'sch今天'],
        // 中文指令名後面不能用 \b（JS 的 \b 只認英數），改成「後面是結尾或空白」
        [/^(开班|关班|锁报班|不锁班|开提醒|关提醒|开感谢|提醒状态|at测试|网页|抓包|队伍|活动|合班|桥接)(?=\s|$).*$/, a => '/' + a[1]]];
      let t = '';
      for (const [re, fn] of map) { const a = q.match(re); if (a) { t = fn(a); break; } }
      if (t && typeof t === 'object') return t;
      if (!t) {
        // Discord 的斜線指令群組（/班表 開放、/公告 遊戲情報、/我的 網頁、/設定 …）：不是 QQ 指令，也不是這裡能解析的
        const dcGroup = q.match(/^(班表|公告|我的|設定|设定|查詢|查询|系統|系统)(?=\s|$)/);
        if (dcGroup) return { ok: true, title: 'Discord 斜線指令：/' + q, lines: ['這是 Discord 的斜線指令，在 Discord 輸入框打 / 從選單選，參數由選單帶；QQ 群與這裡的試打不解析它。'] };
        return bad('認不得這條 QQ 指令');
      }
      if (t.charAt(0) === '/') {
        const desc = { '开班': '開放報班（管理員）', '关班': '停止報班（管理員）', '锁报班': '鎖班（管理員）', '不锁班': '滿員也不自動鎖（管理員）', '开提醒': '每小時 :55 @ 下一個時段的人（群管理員）', '关提醒': '關掉每小時提醒', '开感谢': '每小時 :58 感謝下班的人', '提醒状态': '上次提醒有沒有送出、為什麼失敗', 'at测试': '實測哪一種 @ 真的會通知', '网页': '拿網站連結；接 6 位碼是綁網站帳號', '抓包': 'Haruki 抓包教學', '队伍': '用存檔算倍率', '活动': '活動資訊', '合班': '兩個群共用一張班表', '桥接': '跑者群與推手群分開時用' }[t.slice(1)];
        return { ok: true, title: 'QQ：' + desc, lines: ['這是 QQ 群的斜線指令，官方機器人要 @ 才收得到；群裡有小號就不用 @。'] };
      }
      const r = this.btParse(t);
      if (!r) return bad('認不得這條 QQ 指令');
      if (r.ok) r.lines = r.lines.concat(['這是 QQ 的寫法，等同 Discord 的 ' + t + '；官方機器人要 @，小號免 @。']);
      return r;
    }
    const low = s.toLowerCase();
    const seg = '(\\d{1,2})\\s*[-~]\\s*(\\d{1,2})';
    const segs = seg + '(?:\\s*[,，]\\s*' + seg + ')*';
    const hoursOf = (a, b) => { a = +a; b = +b; if (a > 24 || b > 24) return 0; return b > a ? b - a : (b === a ? 0 : 24 - a + b); };
    const segList = str => { const out = []; String(str).replace(/(\d{1,2})\s*[-~]\s*(\d{1,2})/g, (x, a, b) => { out.push([+a, +b]); return x; }); return out; };
    const segText = list => list.map(([a, b]) => a + '-' + b).join('、') + '（' + list.map(([a, b]) => { const h = hoursOf(a, b); return h ? h + ' 小時' + (b <= a ? '，跨午夜' : '') : '時段不對'; }).join('；') + '）';
    const tail = rest => {   // 時段後面的字：日期、車號、同車／多開、其餘當備註
      const out = { date: '今天', car: '', mode: '', note: [] };
      String(rest || '').split(' ').filter(Boolean).forEach(w => {
        if (/^(明天|今天|後天|后天|td|tm)$/.test(w)) out.date = w === 'td' ? '今天' : (w === 'tm' ? '明天' : w);
        else if (/^\+\d{1,2}$/.test(w)) out.date = w.slice(1) + ' 天後';
        else if (/^\d{1,2}\/\d{1,2}$/.test(w) || /^\d{4}-\d{2}-\d{2}$/.test(w)) out.date = w;
        else if (/^([1-3]|[一二三])\s*[車车]$/.test(w)) out.car = w.replace(/\s*[車车]$/, '').replace(/1/, '一').replace(/2/, '二').replace(/3/, '三') + '車';
        else if (/^同[車车]$/.test(w)) out.mode = 'same';
        else if (/^多[開开]$/.test(w)) out.mode = 'multi';
        else if (/^外援$/.test(w)) out.mode = 'guest';
        else out.note.push(w);
      });
      return out;
    };
    // 報班家族：h/s/d/r/x ＋ 時段 ＋ 尾巴；也認 bgn／ccl（管理員）與車號寫前面
    m = low.match(new RegExp('^(?:([一二三1-3])[車车]\\s*)?(h|s|d|r|x|bgn|ccl)\\s*(' + segs + ')\\s*(.*)$'));
    if (m) {
      const kind = m[2], list = segList(m[3]), t = tail(m[6] || ''), orig = s.slice(s.toLowerCase().indexOf(m[3]) + m[3].length).trim();
      const tt = tail(orig); if (m[1]) tt.car = m[1].replace(/1/, '一').replace(/2/, '二').replace(/3/, '三') + '車';
      if (list.some(([a, b]) => !hoursOf(a, b))) return bad('時段不對：要寫成 20-24 這種「開始-結束」，小時 0 到 24');
      const where = tt.date + (tt.car ? '　' + tt.car : '');
      const name = { h: '報推手班', s: '報 S6 班', d: '報雙開', r: '跑者報跑', x: kind === 'x' ? '取消' : '', bgn: '開班（管理員／排班員）', ccl: '取消開班（管理員／排班員）' }[kind];
      const lines = [];
      if (kind === 'h') lines.push('h＝推手。位置依你登記的倍率自動排，滿了進候補；要先 %名字 h倍率 登記過。');
      if (kind === 's') lines.push('s＝S6 班，一個時段只排一位；要先登記 S6 倍率（%名字 s倍率）。');
      if (kind === 'd') lines.push('d＝雙開，一個人佔兩格；要先登記雙開倍率（%名字 d倍率）。');
      if (kind === 'r') lines.push('r＝跑者自己報跑：要先登記跑者倍率，而且管理員要在網頁打開「跑者自行報跑」；開了之後推手才能報這段。');
      if (kind === 'x') lines.push('x＝取消自己這段的班（跑者打的話是取消報跑，已報的推手會收到私訊）；有人候補就自動遞補。');
      if (kind === 'bgn') lines.push('宣告這段要跑並開放報班；車隊模式下後面加名字就順便指定跑者。');
      if (kind === 'ccl') lines.push('整段不跑了：已報的人一起清掉並私訊通知。');
      lines.push('時段：' + segText(list) + '，日期：' + tt.date + (tt.car ? '，車：' + tt.car : '，車：一車（沒寫車號；在綁定的頻道報就是那台車）'));
      if (tt.mode === 'same') lines.push(kind === 'r' ? '同車：那段已經有人報跑，你當第二跑者，佔 P2，班表會標「跑」。' : '「同車」只對跑者報跑（r）有意義，推手報班會當成備註。');
      if (tt.mode === 'multi') lines.push(kind === 'r' ? '多開：那段已經有人報跑，另開一台車由你開，推手各自排。' : '「多開」只對跑者報跑（r）有意義，推手報班會當成備註。');
      if (tt.mode === 'guest') lines.push('外援：不檢查倍率，直接排進去。');
      if (tt.note.length) lines.push('備註：' + tt.note.join(' ') + '（時段後面不是日期、車號的字都當備註存起來）');
      return { ok: true, title: name + '：' + where + ' ' + list.map(([a, b]) => a + '-' + b).join('、'), lines };
    }
    // 換人／指定位置（管理員）
    m = s.match(new RegExp('^' + seg + '\\s+(\\S+)補(\\S+)$'));
    if (m) return { ok: true, title: '換人（管理員／排班員）：' + m[1] + '-' + m[2] + ' ' + m[3] + ' 補 ' + m[4], lines: ['把 ' + m[4] + ' 這段的位置換成 ' + m[3] + '，被換掉的人會收到私訊。網頁看板拖拉是同一件事。'] };
    m = low.match(new RegExp('^p([1-5])\\s+(\\S+)\\s+' + seg + '$'));
    if (m) return { ok: true, title: '指定位置（管理員／排班員）：' + m[3] + '-' + m[4] + ' P' + m[1] + ' → ' + s.split(' ')[1], lines: ['手動把這個人放到 P' + m[1] + '，自動排位會讓路。'] };
    // 登記與綁定
    m = s.match(/^[%％]\s*(\S+)\s+([hsdrHSDR])\s*(\d+(?:\.\d+)?)$/);
    if (m) { const k = m[2].toLowerCase(); return { ok: true, title: '登記倍率：' + m[1] + ' ' + ({ h: '推手', s: 'S6', d: '雙開', r: '跑者' }[k]) + ' ' + m[3], lines: ['把名字「' + m[1] + '」和' + ({ h: '推手', s: 'S6', d: '雙開', r: '跑者' }[k]) + '倍率 ' + m[3] + ' 登記進名冊；報班時用這個倍率排位。', k === 'h' ? '第一次用一定要先做這一步，否則報班會被擋。' : (k === 'r' ? '登記了跑者倍率才能自己報跑（r20-24）。' : '報 ' + (k === 's' ? 'S6（s20-24）' : '雙開（d20-24）') + ' 之前要先登記這個。')] }; }
    m = low.match(/^myid([123])?\s*(\d+)$/);
    if (m) return { ok: true, title: '綁定 Player ID ' + m[2] + (m[1] ? '（第 ' + m[1] + ' 個帳號）' : ''), lines: ['把你的帳號跟遊戲 Player ID 綁在一起；之後 m 查自己、排名查詢才找得到你。', 'QQ 寫法：/绑定 ' + m[2]] };
    // 查榜家族
    m = low.match(/^c\s*(\d{1,2})\s*m$/);
    if (m) return { ok: true, title: '角色 ' + m[1] + ' 章節榜：我的名次', lines: ['World Link 角色 ' + m[1] + ' 那章的榜上我排第幾（要先 myid 綁定）。'] };
    m = low.match(/^c\s*(\d{1,2})?\s*(?:(e)\s*(\d{0,3})(?:\s*[-~]\s*(\d{1,3}))?|(b))?$/);
    if (m && m[1]) {
      if (m[5]) return { ok: true, title: '角色 ' + m[1] + ' 章節榜線', lines: ['World Link 角色 ' + m[1] + ' 那一章目前的各檔榜線。'] };
      if (m[2]) return { ok: true, title: '角色 ' + m[1] + ' 章節榜：' + (m[4] ? '第 ' + (m[3] || 1) + ' 到 ' + m[4] + ' 名' : (m[3] ? '第 ' + m[3] + ' 名詳情' : '前 10 名')), lines: ['World Link 角色 ' + m[1] + ' 的章節排行。'] };
      return { ok: true, title: '角色 ' + m[1] + ' 章節榜（前 10 名）', lines: ['c＋角色編號＝World Link 那位角色的章節榜。c' + m[1] + 'b 看榜線、c' + m[1] + 'm 看自己的名次。'] };
    }
    m = low.match(/^(\d{0,4})\s*wl\s*(\d{1,2})\s*(b)?$/);
    if (m) return { ok: true, title: (m[1] ? '第 ' + m[1] + ' 期 ' : '這期 ') + 'World Link 第 ' + m[2] + ' 章' + (m[3] ? '榜線' : '章節榜'), lines: [m[3] ? '那一章的各檔榜線。' : '那一章的前 10 名；加 e50 看單一名次，加 b 看榜線。'] };
    m = low.match(/^(\d{0,4})\s*wl\s*(\d{1,2})\s*([et])\s*(\d{0,3})(?:\s*[-~]\s*(\d{1,3}))?$/);
    if (m) return { ok: true, title: (m[1] ? '第 ' + m[1] + ' 期 ' : '這期 ') + 'World Link 第 ' + m[2] + ' 章：' + (m[3] === 't' ? 'T' + (m[4] || 100) + ' 的分數' : (m[5] ? '第 ' + (m[4] || 1) + ' 到 ' + m[5] + ' 名' : (m[4] ? '第 ' + m[4] + ' 名詳情' : '前 10 名'))), lines: ['章節榜的查法跟當期一樣：e 排行、t 分數。'] };
    m = low.match(/^(\d{0,4})\s*([et])\s*(\d{0,3})(?:\s*[-~]\s*(\d{1,3}))?$/);
    if (m) {
      const ev = m[1] ? '第 ' + m[1] + ' 期' : '這期';
      if (m[2] === 't') return { ok: true, title: ev + ' T' + (m[3] || 100) + ' 現在幾分', lines: ['t＋名次＝那個名次的分數與時速；T100 取的是前百的第 100 名。', '也可以：e' + (m[3] || 100) + ' 看那一名是誰、b 看各檔榜線。'] };
      if (m[4]) return { ok: true, title: ev + ' 第 ' + (m[3] || 1) + ' 到 ' + m[4] + ' 名排行圖', lines: ['e＋區間出一張排行圖，含名次、分數、時速。'] };
      if (m[3]) return { ok: true, title: ev + ' 第 ' + m[3] + ' 名詳情', lines: ['單一名次：是誰、分數、時速、周回與場均。', '想看一整段用 e1-10 這種區間。'] };
      return { ok: true, title: ev + ' 前 10 名', lines: ['只打 e 就是這期前 10 名的排行圖。', '裸打 e 容易誤觸，捷徑頻道以外請打 e1 或 e1-10。'] };
    }
    m = low.match(/^(\d{0,4})\s*b$/);
    if (m) return { ok: true, title: m[1] ? '第 ' + m[1] + ' 期最終榜線' : '這期目前的各檔榜線', lines: [m[1] ? '過往期數的最終榜線：T100、T500、T1000…各檔分數。QQ 寫法：/榜线 ' + m[1] : '各檔榜線的現在分數與時速；期數＋b（例如 140b）看過往期數。'] };
    m = low.match(/^m\s*(\d{1,2})?$/);
    if (m) return { ok: true, title: '查自己' + (m[1] ? '（第 ' + m[1] + ' 個帳號）' : ''), lines: ['你綁定帳號的名次、分數與時速；要先 myid 綁定 Player ID。', 'QQ 寫法：/我的'] };
    m = low.match(/^pt\s*([123])$/);
    if (m) return { ok: true, title: 'Top ' + m[1] + ' 的色段分析', lines: ['出一張色段圖：那位玩家每小時跑了幾場、場均多少。', 'QQ 要直接給玩家 ID：/色段 玩家ID'] };
    m = low.match(/^pcm([123])?\s+([\d,]+)$/);
    if (m) return { ok: true, title: '控分：用自己的即時分數算到 ' + n(m[2]) + ' 還差幾場', lines: ['當前分數用你' + (m[1] ? '第 ' + m[1] + ' 個' : '') + '綁定帳號的即時分數，回還差多少分、照場均要幾場、大約幾小時。'] };
    m = low.match(/^pc\s+([\d,]+)\s+([\d,]+)$/);
    if (m) { const a = +m[1].replace(/,/g, ''), b = +m[2].replace(/,/g, ''); return { ok: true, title: '控分：' + n(a) + ' → ' + n(b), lines: [b > a ? '還差 ' + n(b - a) + ' 分；機器人會接著問你場均，算出還要幾場、大約幾小時。' : '目標沒有比當前高，機器人會請你重打。', '只寫目標用 pcm 目標，當前分數自動抓你綁定的帳號。'] }; }
    // 查班
    m = low.match(/^sch\s*(.*)$/) || low.match(/^(今天|明天|本週|本周|我的|td|tm)$/);
    if (m) { const w = (m[1] || m[0]).replace(/^sch/, '') || '今天'; return { ok: true, title: '查班：' + ({ '本週': '七天概覽', '本周': '七天概覽', '我的': '自己的班', td: '今天', tm: '明天' }[w] || w + ' 的班表'), lines: ['出那一天的班表圖：誰報了、還缺誰、你排到哪；過去的日期也查得到。', 'QQ 寫法：/班表 ' + w] }; }
    m = low.match(/^\?\s*(\d{1,2})$/);
    if (m) return { ok: true, title: '今天 ' + m[1] + ' 點誰報了', lines: ['列出那個時段的人與倍率。'] };
    if (/^\d{1,2}\s*[-~]\s*\d{1,2}$/.test(low)) return bad('純時段 20-24 只在捷徑頻道或 QQ 小號有效，請在前面加字母：h20-24');
    return bad();
  }
  /* 指令導覽要給模板的值，只在介紹頁算 */
  btVals(s) {
    const { c, i, cat, it } = this.btPos();
    const side = this.btSideOf(), ph = s.btPhase || 'idle';
    const cmd = this.btCmdOf(it);
    const ui = !!it.ui;
    const fellBack = !ui && (side === 'qq' ? !it.qq : !it.dc);
    const eff = fellBack ? (side === 'qq' ? 'dc' : 'qq') : side;   // 實際示範的那一邊（退回時聊天視窗照另一邊的樣子演）
    const typed = ph === 'idle' ? '' : (s.btTyped || '');
    const shown = ph === 'sent' || ph === 'reply' || ph === 'done';
    const lines = (eff === 'qq' && it.rq) ? it.rq : (it.r || it.rq || []);
    const flat = []; this.CMD_TOUR.forEach((g, gi) => g.items.forEach((x, xi) => flat.push([gi, xi])));
    const pos = flat.findIndex(([a, b]) => a === c && b === i);
    const tryOut = this.btParse(s.btTry);
    return {
      btCats: this.CMD_TOUR.map((g, gi) => ({ v: gi, n: g.n, k: g.items.length, on: gi === c ? 'true' : 'false' })),
      btCatName: cat.n,
      btList: cat.items.map((x, xi) => ({ c, i: xi, t: x.t, code: this.btCmdOf(x), on: xi === i ? 'true' : 'false' })),
      btSideDc: side === 'dc' ? 'true' : 'false', btSideQq: side === 'qq' ? 'true' : 'false', btIsQq: side === 'qq',
      btRoom: eff === 'qq' ? '菜根車隊 QQ 群' : '# 車隊頻道', btRoomDot: eff === 'qq' ? '#12a9c2' : '#5865f2',
      btTitle: it.t, btPosLabel: (pos + 1) + ' / ' + flat.length,
      btIsUi: ui, btUiBtn: it.ui || '', btUiWhere: it.w || '', btUiOn: ui && ph !== 'idle' ? 'true' : 'false',
      btInText: typed || (ui ? '' : (eff === 'qq' ? '在群裡打…' : '在頻道裡打…')), btInPh: typed ? '0' : '1',
      btCaret: ph === 'typing', btSendOn: ph === 'typing' && typed.length > 0 ? '1' : '0',
      btShowSent: shown, btSentText: ui ? '（按下「' + it.ui + '」）' : ((eff === 'qq' && !it.noAt) ? '@菜根机器人 ' + cmd : cmd),
      btShowReply: ph === 'reply' || ph === 'done', btReplyLines: lines.map(t => ({ t })),
      btBotName: eff === 'qq' ? '菜根机器人' : '菜根機器人', btBotTag: eff === 'qq' ? '机器人' : 'BOT',
      btShowExplain: ph === 'done', btExplain: it.x, btVars: (it.v || []).map(([k, d]) => ({ k, d })),
      btSideNote: fellBack ? ((side === 'qq' ? '這條 QQ 沒有對應寫法，下面示範的是 Discord 的' : '這條只有 QQ 有，下面示範的是 QQ 的') + (it.qn ? '：' + it.qn : '。')) : '',
      btPlayLabel: ph === 'idle' ? '播放' : (ph === 'done' ? '再播一次' : '播放中…'),
      btPrevDis: pos <= 0, btNextDis: pos >= flat.length - 1,
      btNotUi: !ui, btHasVars: !!(it.v && it.v.length),
      btAutoOn: s.btAuto ? 'true' : 'false', btAutoLabel: s.btAuto ? '自動播放中（按一下停）' : '自動播放',
      btTry: s.btTry || '', btTryEx: this.CMD_TRY_EX.map(k => ({ k })),
      btTryShow: !!tryOut, btTryOk: tryOut && tryOut.ok ? '1' : '0', btTryTitle: tryOut ? tryOut.title : '', btTryLines: tryOut ? tryOut.lines.map(t => ({ t })) : [],
    };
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
    if (!/^\d+$/.test(id)) { this.setState({ pErr: 'Player ID 應為純數字' }); return; }
    this.setState({ pid: id, pErr: '', pidInput: '', pdata: null });
    try { localStorage.setItem(this.PID_KEY, id); } catch (er) {}
    this.loadPlayer(id);
  }

  /* 本機 → 雲端。只送站上自己的鍵，不要把整個 localStorage 倒上去。 */
  /* 同步的鍵直接沿用備份清單（BK_KEYS），主題三個是裝置偏好不上雲。
     以前這裡列的是 sekai-owned／sekai-b30 這種站上根本沒寫過的鍵，等於什麼都沒同步到。 */
  CLOUD_KEYS = this.BK_KEYS.map(k => k[0]).filter(k => ['sekai-theme', 'sekai-tone', 'sekai-visual', 'sekai-skin', 'sekai-unit', 'sekai-srv', 'sekai-lang'].indexOf(k) < 0);
  async pushCloud() {
    const obj = {};
    this.CLOUD_KEYS.forEach(k => {
      // 只有物件／陣列才 parse；玩家 id 是 19 位數字字串，parse 成數字會失精
      try { const v = localStorage.getItem(k); if (v == null) return; obj[k] = /^[\[{]/.test(v) ? JSON.parse(v) : v; } catch (e) {}
    });
    // 遊戲 uid 是最常用的一個，單獨帶上（它不一定存在上面那些鍵裡）
    if (this.state.pid) obj['sekai-pid'] = this.state.pid;
    await this.api('/api/prefs', { method: 'POST', body: obj });
    return Object.keys(obj).length;
  }

  async loadWatchKinds() {
    if (this.state.watchKinds || this._wkLoading) return;
    this._wkLoading = true;
    try { const d = await this.api('/api/watch-kinds'); this.setState({ watchKinds: (d && d.kinds) || {}, caps: (d && d.capabilities) || {} }); }
    catch (e) { this.setState({ watchKinds: {} }); }
  }

  /* 站內通知。未讀數順著 /api/events 一起回來,不另外開一支輪詢。 */
  /* 單張截圖的完整流程。多選檔案時由 onWlsShot 逐檔呼叫，k/nAll 只拿來顯示進度。 */
  async wlsScanOne(f, k, nAll) {
    if (!f || this.state.wlsShotBusy) return;
    const pre = nAll > 1 ? '第 ' + k + '/' + nAll + ' 張　' : '';
    /* 第一次要連指紋庫一起載,比之後慢。不講的話畫面上只有
       「辨識中…」三個字,使用者會以為當掉而重按或關掉 —— 那一次額度就白花了。
       _sigsP 存在就代表這次開站已經載過,後面幾張快得多。 */
    const first = !this._sigsP;
    /* 進度條。AI 那一段拿不到真實進度 —— 一次請求，中間沒有回報 ——
       所以用「已經過幾秒」推一條會趨緩但永遠不停的線:
       pct = 起點 + 幅度 x (1 - e^(-t/40))，四十秒走一半、之後越來越慢，
       不會提前衝到終點、也不會卡住不動。卡住不動最容易讓人以為當掉而重按。
       比對那一段是本地運算，逐格回報真實進度。 */
    const t0 = Date.now();
    const prog = (pct, label) => this.setState({ wlsProg: pct, wlsProgLabel: label,
      wlsProgSide: Math.round((Date.now() - t0) / 1000) + ' 秒' });
    clearInterval(this._wlsTick);
    this._wlsTick = setInterval(() => {
      const st = this.state;
      if (!st.wlsShotBusy) { clearInterval(this._wlsTick); return; }
      const t = (Date.now() - t0) / 1000;
      const creep = st.wlsProgBase + st.wlsProgSpan * (1 - Math.exp(-t / 40));
      this.setState({ wlsProg: Math.max(st.wlsProg, creep),
        wlsProgSide: Math.round(t) + ' 秒' });
    }, 500);
    this.setState({ wlsShotBusy: true, wlsProg: 3, wlsProgBase: 3, wlsProgSpan: 0,
      wlsProgLabel: pre + '讀取圖片…', wlsProgSide: '0 秒',
      wlsShotMsg: first ? '第一次上傳要載入卡面指紋庫，會比之後慢，請勿關閉或重複點按。' : '' });
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error('圖片讀取失敗'));
        im.src = URL.createObjectURL(f);
      });
      /* 送給模型的那份一律重新轉檔。手機截圖動輒 3000px、HEIC/PNG 原檔十幾 MB,
         base64 之後會超過後端上限 —— 以前是丟一句「圖片太大，請裁掉空白再試」,
         但相機與截圖本來就是那個尺寸,那等於把工具做不到的事推回給使用者。
         改成自己降:先降品質、再降尺寸,一路試到送得走為止。
         只有送模型的這一份會縮;裁圖比對用的仍是原圖 img,辨識精度不受影響。 */
      const CAP = 2600000;   // base64 字元數。後端上限 4 MB，留給 system 與工具定義
      let b64 = '';
      for (const [max, q] of [[1600, .8], [1600, .62], [1280, .6], [1024, .55], [800, .5]]) {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(img.width * k));
        cv.height = Math.max(1, Math.round(img.height * k));
        const c2 = cv.getContext('2d');
        c2.imageSmoothingEnabled = true; c2.imageSmoothingQuality = 'high';
        c2.drawImage(img, 0, 0, cv.width, cv.height);
        b64 = cv.toDataURL('image/jpeg', q).split(',')[1] || '';
        if (b64.length <= CAP) break;
      }
      if (!b64) throw new Error('圖片轉檔失敗，請改用另一張圖片');

      const names = (this.state.rateChars || []).map(c => c[1]);
      // AI 那一段:從 8% 起，最多爬到 62%，四十秒走一半
      this.setState({ wlsProg: 8, wlsProgBase: 8, wlsProgSpan: 54,
        wlsProgLabel: pre + 'AI 讀取每一格的專精與技能等級…' });
      const r = await this.api('/api/chat', { method: 'POST', body: {
        op: this._wlsOp,
        // 截圖辨識沒有副作用,是雙路最划算的地方:兩家各讀一次再挑能用的那份
        dual: !!this.state.aiDual,
        /* 這裡曾經為了求快改走 vision 設定檔(Sonnet＋關閉思考＋effort low)。
           撤回了:實測 41 格的輸出裡,專精與技能等級全部是 MR5／SLv.4 ——
           真實卡庫不可能每張都滿,那是模型在複製貼上而不是在讀圖,
           連帶框也不準,整批辨識全錯。這一格的輸出有四十幾筆結構化資料,
           降階省下的時間換來的是不能用的結果。速度要另外想辦法。 */
        system: '你在讀一張 Project SEKAI 遊戲內「卡片一覽」的截圖。\n'
          + '每個卡片方塊上看得到這些東西：\n'
          + '・卡面下方的稀有度標記有兩種，先分清楚是哪一種再數：\n'
          + '　　星星（★）→ 一般卡，有幾顆就填幾（1～4）\n'
          + '　　蝴蝶結（緞帶打的結，左右各一片、中間一個結，只有一個，不是星形）→ 生日卡，填 9\n'
          + '　看到蝴蝶結就是 9，不要因為它只有一個就填 1 —— 生日卡沒有星星。\n'
          + '・左下角「SLv.N」＝技能等級，填 N（1～4）。整格找不到 SLv. 字樣才填 1。\n'
          + '・右下角菱形徽章裡的數字＝專精等級。**這一格沒有菱形徽章就是 0**，\n'
          + '　不要因為看不到就跳過、也不要猜一個數字 —— 大多數卡本來就是 0。\n'
          + '　有徽章的話，數字就寫在菱形正中央（1～5）。\n'
          + '・專精與技能等級直接決定加成的數值，是這張截圖最要緊的兩個數字，\n'
          + '　每一格都要各自看清楚再填，不要因為前一格是多少就沿用。\n'
          + '・角色＝從頭像辨認，只能填這個清單裡的名字：' + names.join('、') + '\n\n'
          + '每一格還要給它在圖片上的位置 box，用 0~1 的相對座標（x,y 是左上角，w,h 是寬高），'
          + '**要框住整個卡片方塊（含外框與下方的 SLv 條）**，不要只框臉。\n'
          + '看不清楚的那一格就不要放進來，寧可漏也不要猜 —— 猜錯會讓使用者的加成算錯。',
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
          { type: 'text', text: '把這張截圖裡每一張卡抄下來，呼叫 submit_cards 回報。' },
        ] }],
        tools: [{ name: 'submit_cards', description: '回報截圖裡辨識到的卡片。',
          input_schema: { type: 'object', properties: {
            cards: { type: 'array', description: '每張卡一筆，依畫面順序', items: { type: 'object', properties: {
              character: { type: 'string', description: '角色名，必須是清單裡的其中一個' },
              rarity: { type: 'integer', description: '星星幾顆就填幾（1-4）；標記是蝴蝶結（緞帶）的生日卡填 9' },
              master_rank: { type: 'integer', description: '右下角菱形徽章裡的數字 1-5；沒有菱形徽章就填 0' },
              skill_level: { type: 'integer', description: 'SLv. 後面的數字 1-4；沒看到 SLv. 就填 1' },
              box: { type: 'object', description: '這一格在圖上的相對位置 0~1', properties: {
                x: { type: 'number' }, y: { type: 'number' },
                w: { type: 'number' }, h: { type: 'number' } },
                required: ['x', 'y', 'w', 'h'] },
            }, required: ['character', 'rarity', 'master_rank', 'skill_level', 'box'] } },
            unreadable: { type: 'integer', description: '看不清楚而略過的張數' },
          }, required: ['cards'] } }],
      } });
      /* 上面那段註解記的失敗樣態(整批 MR5／SLv.4)一直沒有守門的程式,只有人眼發現。
         現在把它寫成驗證條件:整批專精＋技能等級完全一致就是模型在複製貼上,
         不是在讀圖。雙路模式下這一路會被判定不可用,自動改採另一家。 */
      const sane = (x) => {
        const cs = x && Array.isArray(x.cards) ? x.cards : null;
        if (!cs || !cs.length) return false;
        if (cs.length >= 6) {
          const uniq = {}; let k = 0;
          cs.forEach(c => { const key = c.master_rank + '/' + c.skill_level; if (!uniq[key]) { uniq[key] = 1; k++; } });
          if (k === 1) return false;
        }
        return true;
      };
      await this.loadAi(); const pick = this.aiPickLane(r, 'submit_cards', sane);
      const got = (pick.input && Array.isArray(pick.input.cards)) ? pick.input.cards : null;
      if (!got || !got.length) throw new Error('辨識沒有回傳結果，請換一張更清楚的截圖');
      if (!sane(pick.input)) throw new Error('辨識結果每一格都一樣，通常代表模型沒有真的在讀圖，請換一張更清楚的截圖');

      /* ---- 第二段:認出是哪一張卡 ---- */
      this.setState({ wlsProg: 64, wlsProgBase: 64, wlsProgSpan: 4,
        wlsProgLabel: pre + (first ? '載入卡面指紋庫…' : '比對卡面…') });
      const [SIGS] = await Promise.all([this.loadCardSigs(), this.loadCards()]);
      const s0 = this.state;
      const cards = s0.rateCards || [];
      const idOf = {}, nmOf = {}, unOf = {};
      (this.state.rateChars || []).forEach(c => { idOf[c[1]] = c[0]; nmOf[c[0]] = c[1]; unOf[c[0]] = c[2]; });
      /* 比對範圍是整個卡庫,不縮。
         這裡踩過兩次,兩邊都量過:

         ① 不能用模型讀到的角色當硬性條件。鏡音鈴讀成鏡音連的那一格,
            真正那張卡就被排除在候選之外,再怎麼比也比不中。

         ② 也不能用「上面選的那一章」來縮。章節本身是可靠的(使用者自己點的),
            但它只決定「哪些卡有資格進後排」,不決定「截圖裡有哪些卡」——
            卡庫截圖裡本來就有別團的卡。以 VBS 那一章為例,池子 236 張、
            池外 1,013 張;MEIKO 的 50 張裡只有 9 張進得了那個池,另外 41 張
            一定會被硬湊到池子裡最近的一張。實測三張池外的 MEIKO 卡,
            用池子比全部認錯,其中一張距離 74、差距 9,兩道門檻都通過,
            被標成「有把握」但是錯的;改用整庫比是 25~37、差距 37~61,三張全對。

         整庫比對得起:量過全部 1,249 張一起比,任兩張不同卡的指紋最近也差 74
         (5% 分位 80、中位 88),而對得上的落在 25~67。差得夠開。
         章節該用在哪裡?用在算加成時判斷資格 —— wlSupCalc 本來就在做那件事。 */
      /* 比對範圍。這件事來回改過幾次,把量到的結論寫在這裡:

         真實裁圖對得上的距離約 67,而全庫任兩張不同卡最近是 74 —— 只差 7。
         邊界這麼薄的原因是遊戲格子上疊著屬性圖示、星星、SLv 條、專精菱形,
         每一格都一樣,把所有距離往中間壓。攤開 2,074 枚指紋比,真答案一定
         會被某張撞贏(站主截了一整頁 MEIKO,站上標成真冬／愛莉／寧寧／穗波)。

         所以一定要縮。但不能用模型讀到的角色來縮 —— 它讀錯得最兇的正是
         MEIKO 這種,縮下去正解就永遠選不到;也不能用選到的章節來縮 ——
         卡庫截圖裡本來就有別團的卡(MEIKO 50 張只有 9 張進得了 VBS 那章的池)。

         可靠的依據只有一個:使用者自己在遊戲裡設的篩選。那是他知道、
         模型不知道的事,而且他本來就要設(頁面上一直在建議他設)。 */
      /* 比對範圍就是使用者指定的那一個,不做任何退路。
         這是站主的決定:上面第一步就寫著「在遊戲裡篩成什麼、這裡選一樣的」,
         沒有人會篩了 MEIKO 卻傳別的東西。代價要知道 —— 傳進來的卡若不在
         範圍內,會被硬湊到範圍裡最近的一張,而且看起來很有把握。 */
      const fSel = this.wlsFilterOf(this.wlSupCalc());
      const poolCards = cards.filter(c => this.wlsInPool(c, fSel, unOf));
      const byId = {}; cards.forEach(c => { byId[c[0]] = c; });
      const POOL = [];
      poolCards.forEach(c => (SIGS[c[0]] || []).forEach(sg => POOL.push([c[0], sg])));

      /* 把模型給的一堆框「拉回格線上」。
         遊戲的卡片一覽是規則格線:欄距、列距、格子大小都是固定的。
         但要模型逐格給座標,四五十格裡總有幾格會偏 —— 而偏 5% 指紋就全毀
         (實測距離從 29 掉到 128,等同亂數)。
         既然知道它是格線,就不該逐格採信:把所有框的中心分群成列與欄,
         取欄距、列距與格子大小的中位數,再用「第幾列第幾欄」重算每一格。
         少數幾個歪掉的框會被中位數吃掉,不會拖累其他格。 */
      const fitGrid = (boxes) => {
        if (boxes.length < 4) return null;
        const med = a => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
        const W = med(boxes.map(b => b.w)), H = med(boxes.map(b => b.h));
        if (!(W > 0 && H > 0)) return null;
        /* 分群:照座標排序,間隔超過半格就切一群。半格是安全的門檻 ——
           同一列的格子中心差距遠小於半格,不同列則至少差一整列。 */
        const group = (vals, tol) => {
          const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
          const gid = new Array(vals.length); const centers = [];
          let g = 0, acc = [idx[0][0]];
          gid[idx[0][1]] = 0;
          for (let k = 1; k < idx.length; k++) {
            if (idx[k][0] - idx[k - 1][0] > tol) { centers.push(med(acc)); g++; acc = []; }
            acc.push(idx[k][0]); gid[idx[k][1]] = g;
          }
          centers.push(med(acc));
          return { gid, centers };
        };
        const R = group(boxes.map(b => b.y + b.h / 2), H * 0.5);
        const C = group(boxes.map(b => b.x + b.w / 2), W * 0.5);
        // 只有一列或一欄時算不出間距,那就退回用格子大小本身
        const pitch = (cs, fallback) => {
          if (cs.length < 2) return fallback;
          const d = []; for (let i = 1; i < cs.length; i++) d.push(cs[i] - cs[i - 1]);
          return med(d) || fallback;
        };
        const PX = pitch(C.centers, W), PY = pitch(R.centers, H);
        // 原點取「各欄中心減掉 欄序×欄距」的中位數,單一偏掉的欄影響不到它
        const X0 = med(C.centers.map((c, i) => c - i * PX));
        const Y0 = med(R.centers.map((c, i) => c - i * PY));
        return { W, H, PX, PY, X0, Y0, gr: R.gid, gc: C.gid,
                 rows: R.centers.length, cols: C.centers.length };
      };
      const rawBoxes = got.map(x => {
        const b = x.box || {};
        return { x: Math.max(0, Math.min(1, +b.x || 0)) * img.width,
                 y: Math.max(0, Math.min(1, +b.y || 0)) * img.height,
                 w: Math.max(4, (+b.w || 0) * img.width),
                 h: Math.max(4, (+b.h || 0) * img.height) };
      });
      const GRID = fitGrid(rawBoxes);

      // 比對從 68% 走到 98%，逐格回報
      this.setState({ wlsProg: 68, wlsProgBase: 68, wlsProgSpan: 0, wlsProgLabel: pre + '比對卡面…' });
      let named = 0, unsure = 0, noMatch = 0, charFix = 0;
      const dists = [];
      const out = []; for (let i = 0; i < got.length; i++) { const x = got[i];
        const cid = idOf[String(x.character || '').trim()];
        const rar = [1, 2, 3, 4, 9].indexOf(+x.rarity) >= 0 ? +x.rarity : 0;
        /* 屬性以前是用來篩候選的三個約束之一,現在候選池由章節決定、
           身分由指紋決定,它已經沒有用途 —— 就不再叫模型讀,少一個欄位
           等於 46 格都少吐一截輸出。認出卡號後屬性直接從卡片本身拿。 */
        const ai = -1;
        const rec = {
          character: x.character, characterId: cid == null ? null : cid, rarity: rar, attr: ai,
          master_rank: Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
          skill_level: Math.min(4, Math.max(1, Math.round(+x.skill_level || 1))),
          cardId: null, cardName: '', sure: false,
        };
        /* 座標用「拉回格線」之後的,不用模型原本給的那一格。
           格線算不出來(格子太少)時才退回原始框。 */
        const rb = rawBoxes[i];
        const bx = GRID ? (GRID.X0 + GRID.gc[i] * GRID.PX - GRID.W / 2) : rb.x;
        const by = GRID ? (GRID.Y0 + GRID.gr[i] * GRID.PY - GRID.H / 2) : rb.y;
        const bw = GRID ? GRID.W : rb.w;
        const bh = GRID ? GRID.H : rb.h;
        /* 整格拿去比,不要裁。
           這點反直覺,但量過:官方縮圖本身就是「整個方形卡面」,遊戲的外框與
           SLv 條是疊在同一張圖上的。裁掉外框等於把真訊號一起裁掉 ——
           實測同一張已知正確的卡,裁過的距離 90+(淹沒在雜訊裡),不裁是 67;
           整排 20 格用不裁的參數重測是 20/20 全中,裁過的只有 3~4 格。

           但模型給的框只是「大概」。一張截圖塞四五十格時,它抓的邊界會整體
           偏掉幾個百分點 —— 偏一點指紋就全毀:兩張候選都對不上,距離雙雙
           落在 128 附近(256 bits 的亂數期望值),於是誰高誰低變成擲骰子,
           差距隨機地小於門檻,就被標成「不確定」。實際遇到過一批 45 張裡
           有 27 張是這樣來的。
           所以在框附近做一次小範圍對位:平移 ±6%、縮放 ±8% 各試幾檔,
           取距離最小的那個當答案。純瀏覽器端運算,不多花一次 AI 額度。 */
        const JO = [-0.06, -0.03, 0, 0.03, 0.06], JS = [0.92, 1, 1.08];
        const cx0 = bx + bw / 2, cy0 = by + bh / 2;
        /* 試位的指紋只算一次,兩段比對共用 —— 重算 75 次縮圖是白費力氣 */
        const QS = [];
        for (const sc of JS) {
          const w = bw * sc, h = bh * sc;
          for (const ox of JO) for (const oy of JO) {
            QS.push(this.sigOf(img, cx0 - w / 2 + ox * bw, cy0 - h / 2 + oy * bh, w, h));
          }
        }
        const scan = (pool) => {
          const m = new Map();   // 卡片id → 這張卡在所有試位裡的最短距離
          for (const q of QS) {
            for (let k = 0; k < pool.length; k++) {
              const pv = m.get(pool[k][0]);
              /* 已經有紀錄的話就給上限提早結束:上千枚指紋 × 75 個試位,
                 絕大多數比到一半就已經比現有的差了,算完整條是浪費。
                 回傳值只用來跟 pv 比大小,超過上限時回什麼都不影響結果。 */
              const d = pv == null ? this._ham(q, pool[k][1])
                                   : this._hamLt(q, pool[k][1], pv);
              if (pv == null || d < pv) m.set(pool[k][0], d);
            }
          }
          return m;
        };
        const dmin = scan(POOL);
        /* 第二名要取「另一張卡」的最短距離。★3/★4 每張卡存了特訓前後兩枚
           指紋,拿同一張卡的另一枚當第二名是沒有意義的比較。
           (實測同卡兩枚指紋的距離中位數 123、最小 87,本來就互不相像。) */
        /* 不拿模型讀到的角色做任何加權。試過,是反效果 ——
           它讀錯得最兇的正是 MEIKO 這種(短褐髮,跟望月穗波很像),
           而那也正是最需要救的情況;給它加權等於往錯的方向推。 */
        let best = null, second = null;
        dmin.forEach((d, id) => {
          if (!best || d < best.d) { second = best; best = { d, id, sc: d }; }
          else if (!second || d < second.d) second = { d, id, sc: d };
        });
        const row = best ? byId[best.id] : null;
        if (row) {
          rec.dist = best.d;
          dists.push(best.d);
          /* 兩個條件都要成立才算有把握:
             ① 跟第二名拉得開 —— 咬太近就是分不出來。
             ② 距離本身夠小 —— 兩張都對不上時差距也可能碰巧很大,
                那不是「有把握」,是兩個都錯。256 bits 的亂數期望 128、
                標準差 8；換算到 768 bits 之後，288 以上一律當成沒對上。 */
          /* 門檻跟著 bit 數走：256 bits 時是「差距 ≥8、距離 ≤96」，
             指紋放大到 768 bits（三通道）之後同比例變成 24 與 288。
             實測 rgb16＋遮罩的距離中位數 126、差距中位數 98，離門檻很寬。 */
          const gap = second ? (second.sc - best.sc) : 999;
          const absOk = best.d <= 288;
          const charSame = cid == null || row[1] === cid;
          rec.cardId = row[0]; rec.cardName = row[7];
          /* 模型讀到的角色跟比對結果不一樣時,要更大的餘裕才敢推翻它 ——
             整庫最近的兩張不同卡差 74、對得上的落在 29~67,兩者之間只隔幾個 bit,
             差距 8 夠在同一個角色的幾張卡之間分勝負,不夠拿來改寫角色。 */
          rec.sure = absOk && gap >= (charSame ? 24 : 48);
          /* 選定了一張卡,那張卡的角色與稀有度就是事實,一律以它為準 ——
             即使把握不足也一樣。原本只在「有把握」時才覆寫,結果畫面上
             出現自相矛盾的東西:卡名與卡面是 MEIKO 的,角色卻寫望月穗波
             (模型讀的)。兩個訊息打架的時候，該顯示的是證據強的那個，
             至於把握不足,是用「待確認」標出來,不是靠顯示錯的角色來表達。 */
          if (!charSame) { rec.charFixed = true; charFix++; }
          rec.characterId = row[1];
          rec.character = nmOf[row[1]] || rec.character;
          rec.rarity = row[2];
          if (rec.sure) named++;
          else { unsure++; if (!absOk) noMatch++; }
        }
        out.push(rec);
        /* 每幾格讓出一次控制權，畫面才畫得出進度。全部同步跑完的話
           進度條會從 68% 直接跳到 98%，等於沒有進度條。 */
        if (i % 3 === 2 || i === got.length - 1) {
          this.setState({ wlsProg: 68 + 30 * (i + 1) / got.length,
            wlsProgLabel: pre + '比對卡面 ' + (i + 1) + ' / ' + got.length });
          await new Promise(r => setTimeout(r, 0));
        }
      }

      // 累加而不是覆蓋（去重規則見 wlsMerge）
      const prev = this.state.wlsScan || [];
      const { merged, dup } = this.wlsMerge(prev, out);
      const newly = merged.length - prev.length;
      const skipped = (pick.input.unreadable || 0);
      this.setState({ wlsScan: merged, wlsPool: 'scan', wlsShotMsg:
        '讀到 ' + out.length + ' 張'
        + (skipped ? '（略過看不清楚的 ' + skipped + ' 張）' : '')
        + '，其中 ' + named + ' 張認出是哪張卡'
        + (charFix ? '（其中 ' + charFix + ' 張的角色與 AI 讀到的不同，已改用卡面比對的結果）' : '')
        + (unsure ? '、' + unsure + ' 張標為不確定'
             + (noMatch ? '（其中 ' + noMatch + ' 張是卡面未能對上，多半是截圖中格子太小或被裁切）' : '（候選太接近）')
           : '')
        + '。'
        /* 把比對距離講出來。對得上的落在 50~67,亂數是 128 ——
           中位數一看就知道這批是「認錯了」還是「根本沒對上」,
           不必再靠猜。 */
        + '　比對範圍 ' + poolCards.length + ' 張卡'
        + (fSel === 'all' ? '（沒指定遊戲內的篩選，容易撞錯；指定之後會準很多）' : '')

        + (dists.length ? '（卡面比對距離中位數 '
             + dists.slice().sort((a, b) => a - b)[dists.length >> 1]
             + ' / 768，120 上下表示對得上，280 以上表示未對上）' : '')
        + (dup ? '與先前重複的 ' + dup + ' 張已合併，這次新增 ' + newly + ' 張，' : '')
        + '累計 ' + merged.length + ' 張，可以再上傳下一張截圖繼續累加。' });
    } catch (er) {
      this.setState({ wlsShotMsg: '辨識失敗：' + ((er && er.message) || '') });
    }
    clearInterval(this._wlsTick);
    this.setState({ wlsShotBusy: false, wlsProg: 100, wlsProgLabel: pre + '' });
  }

  /* ---------- 提問所／討論串 ---------- */
  async loadQa() {
    this.setState({ qaLoad: true, qaMsg: '' });
    try {
      const d = await this.api('/api/qa?kind=' + (this.state.qaKind || 'question'));
      this.setState({ qaList: (d && d.threads) || [], qaCanPost: !!(d && d.can_post), qaLoad: false });
    } catch (e) { this.setState({ qaLoad: false, qaMsg: '載入失敗，請稍後再試' }); }
  }
  async openQa(id) {
    if (!id) { this.setState({ qaOpen: null, qaThread: null, qaPosts: [], qaReplyTo: null }); return; }
    this.setState({ qaOpen: id, qaThread: null, qaPosts: [], qaMsg: '' });
    try {
      const d = await this.api('/api/qa/' + encodeURIComponent(id));
      this.setState({ qaThread: (d && d.thread) || null, qaPosts: (d && d.posts) || [], qaCanPost: !!(d && d.can_post) });
    } catch (e) { this.setState({ qaMsg: '讀取失敗' }); }
  }
  async qaSend(path, body) {
    if (this.state.qaBusy) return null;
    this.setState({ qaBusy: true, qaMsg: '' });
    try { const d = await this.api(path, { method: 'POST', body: body || {} }); this.setState({ qaBusy: false }); return d; }
    catch (e) { this.setState({ qaBusy: false, qaMsg: (e && e.message) || '送出失敗' }); return null; }
  }
  async loadNotices() {
    if (this.state.me === null) return;   // 沒登入就不打（只會 401，畫面上已經是登入提示）
    try {
      const d = await this.api('/api/events?limit=50');
      this.setState({ wEvents: (d && d.events) || [], unread: (d && d.unread) || 0 });
    } catch (e) {}
  }
  async readNotice(id) {
    try {
      const d = await this.api('/api/events/read', { method: 'POST', body: id ? { id } : {} });
      this.setState(st => ({
        unread: (d && d.unread) || 0,
        wEvents: (st.wEvents || []).map(e => (!id || e.id === id) ? Object.assign({}, e, { read_at: 1 }) : e),
      }));
    } catch (e) {}
  }

  async loadWatches() {
    if (this.state.me === null) return;
    try {
      const [w, e] = await Promise.all([this.api('/api/watches'), this.api('/api/events?limit=30')]);
      this.setState({ watches: (w && w.watches) || [], wEvents: (e && e.events) || [] });
    } catch (er) { this.setState({ wBusy: er.message || '載入失敗' }); }
  }

  /* 建立訂閱。欄位規格來自後端,這裡只負責把使用者填的值收成 params。
     後端會再驗一次,前端擋掉必填只是為了少一次來回。 */
  async createWatch() {
    const f = this.state.wForm || {};
    const K = this.state.watchKinds || {};
    const kind = K[f.kind]; if (!kind) return;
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
    this.setState({ wBusy: '建立中…' });
    try {
      await this.api('/api/watches', { method: 'POST', body: {
        kind: f.kind, name: f.name || ((kind.label || '') + '・' + ((mode && mode.label) || '')),
        params, cooldown_s: kind.default_cooldown_s || 3600 } });
      this.setState({ wBusy: '已建立', wForm: null });
      this.loadWatches();
    } catch (e) { this.setState({ wBusy: '建立失敗：' + (e.message || '') }); }
  }
  async toggleWatch(id, on) {
    try { await this.api('/api/watches?id=' + encodeURIComponent(id), { method: 'PATCH', body: { enabled: on } }); this.loadWatches(); }
    catch (e) { this.setState({ wBusy: e.message || '' }); }
  }
  async deleteWatch(id) {
    try { await this.api('/api/watches?id=' + encodeURIComponent(id), { method: 'DELETE' }); this.loadWatches(); }
    catch (e) { this.setState({ wBusy: e.message || '' }); }
  }

  /* 儀表板。各分頁分開載,切到哪頁才打哪支 API —— 一次全撈的話光是
     使用者清單與稽核紀錄就會拖慢首屏,而多數時候只會看總覽。 */
  DASH_EP = { overview: '/admin/dash/overview', users: '/admin/dash/users',
              watches: '/admin/dash/watches', ai: '/admin/dash/ai', health: '/admin/dash/health', tele: '/admin/tele?days=30' };
  async loadDash(tab) {
    const t = tab || this.state.dashTab || 'overview';
    const ep = this.DASH_EP[t]; if (!ep) return;
    this.setState({ dashBusy: true, dashErr: '' });
    try {
      const jobs = [this.api(ep + (t === 'users' ? '?limit=100' : t === 'ai' ? '?limit=50' : ''))];
      if (t === 'overview') jobs.push(this.api('/admin/dash/series?days=14').catch(() => null));
      const [main, series] = await Promise.all(jobs);
      this.setState(st => ({
        dashData: Object.assign({}, st.dashData, { [t]: main }, series ? { series } : {}),
        dashBusy: false,
      }));
    } catch (e) {
      this.setState({ dashBusy: false, dashErr: (e && e.message) || '載入失敗' });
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
    const [ops, ...probes] = await Promise.all([
      this.fetchT(this.GAMES_API + '/ops/status' + (force ? '?r=' + Date.now() : ''), { headers: { Accept: 'application/json' } }, 10000).then(r => r.json()).catch(e => ({ error: (e && e.message) || '無法連線' })),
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
        if (r.ok) { const j = await r.json(); ops.pipeline = { checkedAt: Date.now(), items: this.pipeSummarize(j.workflow_runs || []), error: (ops.pipeline && ops.pipeline.error) || '', via: 'browser' }; }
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
    this._c3P = Promise.all([import(scData('costumes.js')), import(scData('costume3d.js')), this.c3Vals ? null : import('./js/cos3d.js?v=1e534a2258')]).then(([m, c, js]) => {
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
  ANDROID_APK = { ver: '1.1.0', kb: 575, sha: '50ffd62a3db447bef519ae66e9717c03c440238c0dc9d3cea5346e623e25ca13' };
  androidVals() {
    let ua = '', standalone = false, twa = false;
    try { ua = navigator.userAgent || ''; } catch (e) {}
    try { standalone = !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches); } catch (e) {}
    try { twa = /^android-app:\/\/com\.projectsekaicenter\.app/.test(document.referrer || '') || /[?&]src=twa/.test(location.search || ''); } catch (e) {}
    const android = /Android/i.test(ua), ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
    const a = this.ANDROID_APK;
    return { andInApp: android && (twa || standalone), andIOS: !android && ios, andDesk: !android && !ios,
      andVerLine: 'v' + a.ver + ' · ' + a.kb + ' KB', andSha: a.sha };
  }

  /* 練歌房（js/karaoke.js）：模組自己管畫面（選歌、MV、歌詞、翻譯），這裡只負責掛上去、收掉，
     以及跟主播放器互斥（一邊開始播，另一邊就暫停）與網址同步（?krSong=歌曲 id）。 */
  _krMount(el) {
    if (!el || this._krEl === el) return;
    if (this._kr) { this._kr.dispose(); this._kr = null; }
    this._krEl = el;
    import('./js/karaoke.js?v=ab145a4301').then(m => {
      if (this._krEl !== el || !el.isConnected) return;
      const names = {}; Object.keys(this.CHARA_ID).forEach(n => { const id = this.CHARA_ID[n]; if (!names[id] && n !== '初音') names[id] = this._introTr(n); });
      this._kr = m.mountKaraoke(el, {
        asset: this.ASSET, scData, names, api: this.GAMES_API, tr: x => this._introTr(x), startId: this.state.krSong || 0,
        onSong: id => this.setState({ krSong: id }),
        tele: msg => this.teleErr(msg, 'kr'),
        onPlay: () => { if (this._audio && this.state.playAbn) { try { this._audio.pause(); } catch (e) {} this.setState({ playAbn: '' }); } },
      });
    }).catch(e => { console.warn('[karaoke]', e); el.textContent = '練歌房載入失敗，重新整理再試一次'; });
  }
  /* Mac App 下載頁（App 本身是 mac/ 的 AppKit＋WKWebView 外殼，DMG 在 download/SEKAI-Center-mac.dmg）。
     發新版時改這裡的版本、大小與 SHA-256（sha256sum download/SEKAI-Center-mac.dmg），見 mac/README.md */
  MAC_APP = { ver: '1.0.0', kb: 234, sha: '63e2b7d8c69ddedf80b0f8de127b07e45d5cbe846465a454d9fd924a9f8250bd' };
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
    return { macInApp: inApp, macNotMac: !mac && !inApp,
      macVerLine: 'v' + m.ver + (m.kb ? ' · ' + (m.kb >= 1024 ? (m.kb / 1024).toFixed(1) + ' MB' : m.kb + ' KB') : ''), macSha: m.sha || '—' };
  }

  statusVals(s) {
    const ops = s.stOps || {}, pipe = ops.pipeline || {}, tr = ops.tracker || null, now = Date.now();
    const ago = ms => { if (!ms) return '—'; const m = Math.max(0, Math.round((now - ms) / 60000)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : m < 48 * 60 ? Math.round(m / 60) + ' 小時前' : Math.round(m / 1440) + ' 天前'; };
    const col = { ok: 'var(--ok)', stale: 'var(--warn)', fail: 'var(--bad)' }, txt = { ok: '正常', stale: '太久沒成功', fail: '失敗' };
    const raw = pipe.items || [];
    const row = it => ({ label: it.label, every: it.every || '依需要', state: txt[it.state] || it.state, color: col[it.state] || 'var(--text-3)', ago: it.lastOkAt ? ago(it.lastOkAt) : '沒有成功紀錄', running: it.running ? '執行中' : '', url: it.lastUrl || 'https://github.com/01460421/Project-sekai-center/actions' });
    const sched = raw.filter(it => it.scheduled).map(row), other = raw.filter(it => !it.scheduled).map(row);
    const trOk = !!(tr && !tr.error && tr.lastOk && now - tr.lastOk < 30 * 60000);
    const trRows = !tr ? [] : tr.error ? [{ k: '追蹤器', v: '無法取得：' + tr.error }] : [
      { k: '目前追蹤的活動', v: tr.event ? ('第 ' + tr.event.id + ' 期　' + (tr.event.name || '')) : '—' },
      { k: '上次成功抓到排名', v: ago(tr.lastOk) + (tr.src && tr.src !== 'hisekai' ? '（' + tr.src + ' 備援）' : '') },
      { k: '最近一次榜線快照', v: ago(tr.lastSnap) + '　本期共 ' + (tr.snaps || 0) + ' 筆' },
      { k: '本期已記錄', v: (tr.games || 0) + ' 局・' + (tr.users || 0) + ' 位玩家' + (tr.gaps ? '・' + tr.gaps + ' 段中斷' : '') },
      { k: '連續失敗', v: String(tr.fails || 0) + (tr.snapError && tr.snapError.msg ? '　快照錯誤：' + tr.snapError.msg : '') },
    ];
    const AT = (typeof self !== 'undefined' && self.SC_DATA_AT) || {};
    const files = Object.keys(AT).sort((a, b) => (AT[a] < AT[b] ? -1 : AT[a] > AT[b] ? 1 : a.localeCompare(b))).map(f => {
      const d = Date.parse(AT[f] + 'T00:00:00+08:00'), days = Math.max(0, Math.floor((now - d) / 86400000));
      return { f, at: AT[f], days: days === 0 ? '今天' : days + ' 天前', color: days > 30 ? 'var(--text-3)' : 'var(--ink)' };
    });
    const probes = (s.stProbes || []).map(p => ({ name: p.name, text: p.ok ? '正常' : '異常', color: p.ok ? 'var(--ok)' : 'var(--bad)', ms: p.ms + ' ms', note: p.note || '' }));
    const bad = sched.filter(x => x.state !== '正常').length + probes.filter(p => p.text !== '正常').length + (tr && !trOk ? 1 : 0) + (ops.error ? 1 : 0);
    return {
      stBusy: !!s.stBusy, stErr: s.stErr || '', stHas: !!s.stOps, stHold: (!s.stOps && !s.stErr) ? 'st-hold' : '', stAt: s.stAt ? ('瀏覽器探測於 ' + ago(s.stAt)) : '',
      stCheckedAt: pipe.checkedAt ? (ago(pipe.checkedAt) + (pipe.via === 'browser' ? '，由瀏覽器直接向 GitHub 查' : '')) : '尚未檢查',
      stPipeErr: pipe.error ? ('伺服器上次向 GitHub 查詢失敗：' + pipe.error + (pipe.via === 'browser' ? '（下面是瀏覽器自己查的；站方要收到通知得在 Worker 設 GITHUB_TOKEN）' : '')) : '',
      stSched: sched, stOther: other, stOtherN: other.length, stProbes: probes, stTracker: trRows, stTrackerColor: trOk ? 'var(--ok)' : 'var(--bad)', stTrackerText: trOk ? '正常' : '異常',
      stFiles: files, stFilesN: files.length, stSummary: s.stOps ? (bad ? ('有 ' + bad + ' 項異常') : '全部正常') : '檢查中…', stSummaryColor: bad ? 'var(--bad)' : 'var(--ok)',
      stCanPipe: !!(s.me && s.me.is_admin),
    };
  }
  /* 管理員儀表板「流量與錯誤」分頁（/admin/tele 的彙總） */
  teleVals(T) {
    const f = v => String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (!T) return { teleNone: true, teleCards: [], teleDays: [], telePages: [], teleDims: [], teleErrors: [] };
    const d = T.daily || [], max = Math.max(1, ...d.map(x => x.views));
    const days = d.map(x => ({ d: x.day.slice(5), w: Math.max(2, Math.round(x.views / max * 100)) + '%', tip: x.day + '　' + f(x.views) + ' 次・' + f(x.uniq) + ' 人・錯誤 ' + (x.errs + x.dats) }));
    const last7 = d.slice(-7).reduce((a, x) => a + x.views, 0);
    const tot = Math.max(1, (T.totals || {}).views || 0);
    const cards = [
      { k: '今天', v: f(T.today.views), sub: f(T.today.uniq) + ' 位訪客・錯誤 ' + (T.today.errs + T.today.dats) },
      { k: '近 7 天', v: f(last7), sub: '頁面次數' },
      { k: '近 ' + T.days + ' 天', v: f(T.totals.views), sub: f(T.totals.uniq) + ' 人次（每日不重複）' },
      { k: 'JS 錯誤／資料失敗', v: f(T.totals.errs) + ' / ' + f(T.totals.dats), sub: '近 ' + T.days + ' 天' },
    ];
    const dim = (list, name, label) => { const m = Math.max(1, ...(list || []).map(x => x.n)); return { name, rows: (list || []).map(x => ({ v: label ? (label[x.v] || x.v) : x.v, n: f(x.n), u: f(x.u), w: Math.round(x.n / m * 100) + '%' })) }; };
    const dims = [dim(T.devices, '裝置', { m: '手機', d: '桌機' }), dim(T.srv, '伺服器', { tw: '台服', jp: '日服' }), dim(T.langs, '介面語言'), dim(T.refs, '來源網站')];
    const pmax = Math.max(1, ...(T.pages || []).map(x => x.n));
    const pages = (T.pages || []).map(x => ({ v: (this.PAGES[x.v] || [x.v])[0], id: x.v, n: f(x.n), u: f(x.u), pct: (x.n / tot * 100).toFixed(1) + '%', w: Math.round(x.n / pmax * 100) + '%' }));
    const now = Date.now();
    const errors = (T.errors || []).map(e => ({ kind: e.k === 'dat' ? '資料' : 'JS', msg: e.msg, page: e.page || '—', ver: e.ver || '—', n: f(e.n), last: this.ago ? this.ago(e.last * 1000) : Math.round((now - e.last * 1000) / 60000) + ' 分鐘前' }));
    return { teleNone: false, teleCards: cards, teleDays: days, telePages: pages, teleDims: dims, teleErrors: errors, teleNoErr: !errors.length };
  }

  /* ===== 活動回顧（page=recap）與預測準確度（page=accuracy）：程式在 js/recap.js，進頁才載（做法同 car.js／maker.js） =====
     載入後 Object.assign 到實例上，這裡的 loadRecap／loadAccuracy 只是「先把模組載進來再呼叫真的那個」的殼；
     模板在模組還沒載好時拿到的是 recapLoad／accLoad 的載入中狀態。 */
  loadRecapMod() {
    if (this._rcMod === true) return Promise.resolve(true);
    if (this._rcMod) return this._rcMod;
    this._rcMod = import('./js/recap.js?v=222046fd22').then(m => { Object.assign(this, m.recapMembers.call(this)); this._rcMod = true; this.setState({ rcMod: true }); return true; })
      .catch(e => { this._rcMod = null; this.teleErr('module recap.js：' + ((e && e.message) || ''), 'dat'); this.setState({ rcMod: false, recapLoad: false, recapErr: '程式載入失敗，請重新整理後再試', accData: { missing: true } }); return false; });
    return this._rcMod;
  }
  loadRecap(...a) { return this.loadRecapMod().then(ok => ok && this.loadRecap(...a)); }
  loadAccuracy(...a) { return this.loadRecapMod().then(ok => ok && this.loadAccuracy(...a)); }
  /* 點數（beta）。beta 沒開時後端會回 enabled:false,前端據此整塊不顯示 ——
     不要用「有沒有拿到資料」判斷,那樣連線失敗會被誤當成功能關閉。 */
  async loadCredits() {
    try { this.setState({ credits: await this.api('/api/credits') }); }
    catch (e) { this.setState({ credits: null }); }
  }
  /* 我的 AI 用量:額度、今日／30 天／累計的次數、token 與估算費用。管理員回 unlimited。 */
  async loadUsage() {
    try { this.setState({ usage: await this.api('/api/usage') }); }
    catch (e) { this.setState({ usage: null }); }
  }
  /* 開一次操作。額度以操作計:一次提問／一次截圖辨識算一次,中間幾輪都算同一次。
     用完會直接丟錯(訊息由後端給,含重置時間),呼叫端把它顯示出來就好。 */
  async aiOpStart(kind) {
    const r = await this.api('/api/ai/op', { method: 'POST', body: { kind } });
    if (r && r.quota) this.setState({ aiQuota: r.quota });
    return r.op;
  }
  async loadAdmin() {
    if (this.state.me === null || (this.state.me && !this.state.me.is_admin)) return;   // 不是管理員就不打 /admin/*（只會 403）
    try {
      /* 自動核准的帳號也要撈:它們的 status 已經是 approved,不會出現在待審核清單裡,
         但仍在試用額度下、也還沒有人真的看過。不撈的話管理員在產品裡永遠找不到它們。 */
      const [u, ap, st, co, au] = await Promise.all([
        this.api('/admin/users?status=pending'),
        this.api('/admin/users?status=approved'),
        this.api('/admin/stats'),
        this.api('/admin/credits/orders').catch(() => null),
        this.api('/admin/usage').catch(() => null),
        this.api('/admin/secrets').catch(() => null),
        this.api('/admin/lyrics-log?limit=40').catch(() => null),
        this.api('/admin/asr-job').catch(() => null),
        this.api('/admin/yt-inst').catch(() => null),
        this.api('/admin/survey').catch(() => null),
        import('./js/survey.js?v=fbe69c16c0').then(m => m.QUESTIONS).catch(() => []),
      ]).then(r => { this._svQ = r[10] || []; this.setState({ admSecrets: (r[5] && r[5].secrets) || null, admLyrLog: r[6] || null, admAsrJob: r[7] || null, admYtInst: r[8] || null, admSurvey: r[9] || null }); return r; });
      this.setState({ crPend: (co && co.orders) || [], admUsage: au || null });
      const auto = ((ap && ap.users) || []).filter(x => String(x.reviewed_by || '') === 'system:auto');
      this.setState({ admUsers: (u && u.users) || [], admAuto: auto,
        admStats: (st && st.stats) || st || null });
    } catch (e) { this.setState({ admStats: { error: e.message } }); }
  }
  /* ---------- 逐局紀錄查詢（名字或 ID） ----------
     排名頁點玩家才打得開逐局面板；被移出排名、或已經掉出前百的玩家就點不到。
     這裡直接問追蹤器：/games?ev=&uidx=-1 只回該期的玩家名單（games 是空的，很輕），
     找到人再用 uid 抓他這期的每一場。追蹤器只記當時在前 100 名的場次。 */
  async gsxSearch(qIn, evIn) {
    const q = String(qIn != null ? qIn : (this.state.gsxQ || '')).trim();
    const ev = +(String(evIn != null ? evIn : (this.state.gsxEv || '')).trim() || ((this.state.live || {}).id) || 0);
    if (!q) { this.setState({ gsxErr: '請輸入玩家名字或 ID' }); return; }
    if (!ev) { this.setState({ gsxErr: '請輸入期數' }); return; }
    this.setState({ gsxBusy: 'search', gsxErr: '', gsxUsers: null, gsxPick: null, gsxRows: null });
    try {
      const r = await fetch(this.GAMES_API + '/games?ev=' + ev + '&uidx=-1');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      const lq = q.toLowerCase(), digits = /^\d+$/.test(q);
      const users = (d.users || []).map(u => ({ uid: String(u[1] || ''), name: String(u[2] || '') }))
        .filter(u => digits ? u.uid.includes(q) : u.name.toLowerCase().includes(lq)).slice(0, 30);
      const list = await this.loadEvList();
      const e = (list || []).find(x => +x.id === ev);
      this.setState({ gsxBusy: '', gsxUsers: users, gsxStart: e ? new Date(e.start_at).getTime() : 0,
        gsxEvName: e ? e.name + '（第 ' + ev + ' 期）' : '第 ' + ev + ' 期', gsxEvUsed: ev,
        gsxErr: users.length ? '' : '追蹤器第 ' + ev + ' 期的紀錄裡找不到「' + q + '」（只記得到曾進前 100 名的玩家）' });
    } catch (e) {
      this.setState({ gsxBusy: '', gsxErr: '查詢失敗，請稍後再試（' + e.message + '）' });
    }
  }
  async gsxOpen(uid) {
    const ev = this.state.gsxEvUsed, u = (this.state.gsxUsers || []).find(x => x.uid === uid);
    if (!ev || !u) return;
    this.setState({ gsxBusy: 'games', gsxErr: '', gsxPick: u, gsxRows: null });
    try {
      const r = await fetch(this.GAMES_API + '/games?ev=' + ev + '&uid=' + encodeURIComponent(uid));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      this.setState({ gsxBusy: '', gsxRows: (d.games || []).map(g => ({ t: g[1], delta: g[2], rank: g[3] })), gsxGaps: d.gaps || [] });
    } catch (e) {
      this.setState({ gsxBusy: '', gsxErr: '逐局紀錄載入失敗（' + e.message + '）' });
    }
  }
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
    (this.state.gsxGaps || []).filter(g => g[0] >= 0).forEach(g => out.push(q('追蹤中斷：' + this.gsxTime(g[0]) + ' ～ ' + this.gsxTime(g[1]))));
    const blob = new Blob(['﻿' + out.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // 檔名只用數字 ID：有些瀏覽器遇到非 ASCII 檔名會退回成「download」
    a.download = 'games-' + (this.state.gsxEvUsed || '') + '-' + u.uid + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 5000);
  }
  async loadGames(uid) {
    if (!uid || this.state.gamesUid === uid) return;
    this.setState({ gamesUid: uid, gamesLoad: true, gamesErr: '', gamesRows: null, gamesPick: -1 });
    try {
      const r = await fetch(this.GAMES_API + '/games?uid=' + encodeURIComponent(uid));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      // 這位玩家不在追蹤範圍(第 51 名之後)時 games 會是空陣列,不是錯誤
      this.setState({
        gamesRows: (d.games || []).filter(g => g[2] > 0).map(g => ({ t: g[1], delta: g[2], rank: g[3] })),   // 分數只會增加；負的是換期瞬間拿上一期分數當基準算出來的（Worker 已不再記，這裡防舊資料）
        gamesEv: d.event || null, gamesGaps: d.gaps || [], gamesLoad: false,
      });
    } catch (e) {
      this.setState({ gamesLoad: false, gamesErr: '逐局紀錄載入失敗' });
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
    ['終章・原創角色', ['比照原創角色章節', '隊長位放你要衝的角色']],
    ['終章・虛擬歌手', ['只吃四位當期', '第五位可選高倍率卡', '仍需五色屬性']]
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
    if (!this._chName) { this._chName = {}; Object.keys(this.CHARA_ID).forEach(n => { this._chName[this.CHARA_ID[n]] = n; }); }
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
  bordersOf(d) {
    if (!d) return [];
    // 現時榜線用 player_border_rankings；歷代活動的 /event/{id}/border 用 borderRankings
    const a = d.player_border_rankings || d.borderRankings || d.player_borders || d.border_rankings || d.borders || [];
    return Array.isArray(a) ? a.map(x => this.normRank(x)).filter(x => x.rank) : [];
  }
  eventOf(d) { return (d && (d.event || d.event_data)) || d || {}; }

  /* 綁定的 Player ID：兩服各存一格（台服 sekai-app-pid、日服 sekai-app-pid-jp），切伺服器不會互相蓋掉 */
  get PID_KEY() { return this.SRV === 'jp' ? 'sekai-app-pid-jp' : 'sekai-app-pid'; }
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
        name: c ? c[7] : '#' + d.id, ch: c ? this.charName(c[1]) : '', rar: rar === 9 ? '生日' : rar ? '★' + rar : '', attr: this.ATTR_ZH[at] || '', attrC: (this.SM_ATTR[at] || ['', '#8b93ac'])[1],
        meta: ['Lv.' + d.lv, d.mr ? 'MR ' + d.mr : '', d.sk ? 'SLv.' + d.sk : '', d.tr ? '已特訓' : ''].filter(Boolean).join(' · '), leader: d.leader };
    });
  }
  /* 編組詳情視窗（日服）的畫面資料 */
  deckJpView(s) {
    const k = String(s.deckPid || ''), P = (s.jpProf || {})[k];
    const out = { loading: false, err: '', ok: false, sub: '', cards: [], hasRes: false, res: [], resEv: '', btn: '', msg: '', note: '', note2: '', busy: false };
    if (this.SRV !== 'jp' || !k) return out;
    if (!/^\d{6,20}$/.test(k)) return Object.assign(out, { err: '日服排名裡的玩家 ID 是匿名的（追蹤器的雜湊），看不到他的編組；請改用玩家查詢輸入他的 Player ID。' });
    if (!P) { setTimeout(() => this.loadJpProfile(k), 0); return Object.assign(out, { loading: true }); }
    if (P.loading) return Object.assign(out, { loading: true });
    if (!P.src) return Object.assign(out, { err: this.jpProfNote(P, String(s.pid) === k) });
    const r = (s.jpDeckRes || {})[k];
    return Object.assign(out, { ok: true, sub: (P.name || '玩家 ' + k) + (P.rank ? '・Rank ' + P.rank : '') + (P.deckName ? '・' + P.deckName : ''),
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
    this._jpProfP[k] = (async () => {
      let suite = null, src = '';
      try { const rec = await this.hkSuiteGet(); if (rec && String(rec.uid) === k && rec.suite) { suite = this.hkNormalize(rec.suite, k); src = 'local'; } } catch (e) {}
      if (!suite) {
        try { suite = this.hkNormalize(await this.hkPublic('suite', k, 'jp'), k); src = 'public'; }
        catch (e) { return put({ id: k, src: '', err: e && e.status === 404 ? 'not_public' : 'error' }); }
      }
      this._jpSuites = this._jpSuites || {}; this._jpSuites[k] = suite;   // 編組詳情算綜合力時整份送進組卡引擎
      this.loadCards();
      return put(Object.assign({ id: k, src }, this.jpProfFrom(suite)));
    })();
    return this._jpProfP[k];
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
        const r = await fetch(this.GAMES_API + '/haruki/jp/event/live/user/' + encodeURIComponent(k), { headers: { Accept: 'application/json' } });
        let d = null; try { d = await r.json(); } catch (e) {}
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
    if (this._pjBusy) return;
    this._pjBusy = true;
    this.loadJpProfile(id).then(v => {   // 個人檔案（Haruki 工具箱）只抓一次；名次每分鐘跟著即時榜線更新
      if (!v || v.err || String(this.state.pid) !== String(id)) return;
      this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.myAt && s.pdata.name && !/^玩家 /.test(s.pdata.name)) ? s.pdata.name : (v.name || (s.pdata && s.pdata.name)),
        rank: v.rank || null, deckName: v.deckName || null, charRanks: v.chars }) }));
    });
    try {
      const r = await fetch(this.GAMES_API + '/haruki/jp/event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
      let d = null; try { d = await r.json(); } catch (e) {}
      if (String(this.state.pid) !== String(id)) return;
      if (r.status === 404 && d && d.error === 'not_tracked') { this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.name) || ('玩家 ' + id), jpNotTracked: true, myRank: null }), pErr: '' })); return; }
      if (!r.ok || !d) throw new Error('HTTP ' + r.status);
      const cur = (d.current && d.current.rankData) || {}, ud = (d.current && d.current.userData) || d.profile || {};
      const nx = (d.next && d.next.rankData) || null;
      const { games } = this.trDecode(d.trace), now = Date.now() / 1000;
      const win = h => games.filter(g => g[0] >= now - h * 3600);
      const sum = a => a.reduce((x, g) => x + g[1], 0);
      const h1 = win(1);
      this.setState(s => ({ pErr: '', pdata: Object.assign({}, s.pdata || {}, {
        name: ud.name || (s.pdata && s.pdata.name) || ('玩家 ' + id), jpNotTracked: false, jpWord: ud.profileWord || '', jpCard: ud.cardId || null,
        myRank: cur.rank || null, myScore: cur.score != null ? +cur.score : null, mySpeed: sum(h1),
        myRounds1h: h1.length, myRounds3h: win(3).length, myRounds24h: win(24).length, myAvg1h: h1.length ? sum(h1) / h1.length : null,
        myLastPlayed: games.length ? games[games.length - 1][0] * 1000 : null,
        myGap: nx && nx.score != null && cur.score != null ? +nx.score - +cur.score : null, myNextRank: nx ? nx.rank : null, myAt: Date.now(),
      }) }), () => this.contribPush());
    } catch (e) {
      this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: (s.pdata && s.pdata.name) || ('玩家 ' + id) }) }));
    } finally { this._pjBusy = false; }
  }
  matchMyRank(top) {
    if (this.SRV === 'jp') return;      // 日服前百的玩家 ID 是雜湊，比對不到；改由 loadPlayerJp 查
    const me = this.ranksOf(top).find(r => this.sameUid(r.uid, this.state.pid));
    if (!me) return;
    const st = me.stats || {};
    const cnt = k => (st[k] && st[k].count != null) ? st[k].count : null;   // 周回數(近1/3/24小時)
    this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, {
      myRank: me.rank, myScore: me.score, myLastScore: me.lastScore, mySpeed: me.speed1h,
      myRounds1h: cnt('h1'), myRounds3h: cnt('h3'), myRounds24h: cnt('h24'),
      myAvg1h: (st.h1 && st.h1.average != null) ? st.h1.average : null,
      myLastPlayed: me.lastPlayed || null
    }) }), () => this.contribPush());
  }
  async loadPlayer(id) {
    if (this.SRV === 'jp') return this.loadPlayerJp(id);
    try {
      const d = await this.apiFetch('/user/' + id + '/profile');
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
        }), pErr: ''
      }));
      if (this.state.live) this.matchMyRank(this.state.live);
    } catch (e) {
      this.setState(s => ({ pdata: Object.assign({}, s.pdata || {}, { name: '玩家 ' + id }) }));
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
        this.setState({ songs: m.SONGS, songLoad: false, songErr: '' });
        if (live || this._songLiveWant) this._songsLiveLater();
        return;
      }
    } catch (e) {}
    await this._songsLive(false);
  }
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
      const j = u => fetch(u).then(r => r.json()).catch(() => []);
      const [ms, md, mv, jms, jmd, jmv] = await Promise.all([
        this.tdbJson('musics.json').catch(() => []), this.tdbJson('musicDifficulties.json').catch(() => []), this.tdbJson('musicVocals.json').catch(() => []),
        j(JDB + '/musics.json'), j(JDB + '/musicDifficulties.json'), j(JDB + '/musicVocals.json')
      ]);
      const cu = c => c <= 4 ? 'ln' : c <= 8 ? 'mmj' : c <= 12 ? 'vbs' : c <= 16 ? 'wxs' : c <= 20 ? 'n25' : 'vs';
      const build = (mlist, dlist, vlist, jp) => {
        const lv = {}, nt = {};
        dlist.forEach(d => { (lv[d.musicId] = lv[d.musicId] || {})[d.musicDifficulty] = d.playLevel; (nt[d.musicId] = nt[d.musicId] || {})[d.musicDifficulty] = d.totalNoteCount; });
        const um = {}, vV = {}, vS = {}, vAny = {};   // 音源版本：虛擬歌手 ver／世界 ver／任一
        vlist.forEach(v => {
          (um[v.musicId] = um[v.musicId] || new Set());
          (v.characters || []).forEach(c => { if (c.characterId) um[v.musicId].add(cu(c.characterId)); });
          const abn = v.assetbundleName; if (!abn) return;
          if (!vAny[v.musicId]) vAny[v.musicId] = abn;
          const t = v.musicVocalType;
          if (t === 'virtual_singer' && !vV[v.musicId]) vV[v.musicId] = abn;
          else if (t === 'original_song' && !vV[v.musicId]) vV[v.musicId] = abn;   // VS 原曲＝虛擬歌手 ver
          if (t === 'sekai' && !vS[v.musicId]) vS[v.musicId] = abn;
        });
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
      const tw = build(ms, md, mv, 0);
      const have = new Set(tw.map(x => x.id));
      const songs = tw.concat(build(jms.filter(x => !have.has(x.id)), jmd, jmv, 1));
      if (quiet) {
        // 背景對一次：台服或日服任一邊沒抓到（空清單）就不換，免得把索引裡的歌蓋掉一半
        if (ms.length && jms.length && JSON.stringify(songs) !== JSON.stringify(this.state.songs)) this.setState({ songs });
        return;
      }
      this.setState({ songs, songLoad: false, songErr: songs.length ? '' : '歌曲資料來源無回應' });
    } catch (e) {
      if (!quiet) this.setState({ songLoad: false, songErr: '歌曲資料載入失敗' });
    }
  }

  /* ---------- 收集率：卡片圖鑑勾選 ----------
     API 的 /user/{id}/profile 只回隊伍與展示卡(共 14 張)，拿不到完整持有清單，
     所以跟參考站一樣採手動勾選，存在 localStorage。 */
  /* 日服卡片索引。台服 master 只有台服已實裝的 1,249 張,日服有 1,435 張 ——
     多出來的 186 張是台服還沒上的卡,卡面在素材庫裡早就存在了。
     兩份分開放、分開載:平常看台服的人不必為了那 91 KB 付流量。 */
  /* WL 支援隊伍(後排)的加成表。三張表都很小(合計約 13 KB),直接抓就好,
     不必為了這頁載入 486 KB 的完整引擎。
     規則(逐條對齊 js/core.js 的 _wlSupport,兩邊算出來必須一致):
       每張後排卡加成 ＝ 角色加成(本章主角 specific／其他 others,依稀有度)
                      ＋ 專精加成(依稀有度與 MR)
                      ＋ 技能等級加成(依稀有度與 SL)
                      ＋ 該章限定卡的固定加成
       入選資格 ＝ 角色原生團＝本章主角的團,或該卡的支援團＝本章團(VS 卡靠這條)
       張數 ＝ WL1(活動 id≤140) 12 張、WL2(≤180) 20 張、WL3 25 張 */
  /* WL 後排加成試算。刻意不呼叫 core.js 的 _wlSupport:那支寫死 MR5/SL4、
     章節只認 Date.now()、終章一律回 null,而這頁要讓使用者自己選章節與專精。
     規則逐條照抄,兩邊算出來必須一致 —— 站上不該有兩個答案。 */
  wlSupCalc() {
    const s = this.state, D = s.wlsData;
    const cards = s.rateCards || [], chars = s.rateChars || [];
    if (!D || !cards.length || !chars.length) return null;

    const uOf = {}, nOf = {};
    chars.forEach(c => { uOf[c[0]] = c[2]; nOf[c[0]] = c[1]; });

    // 依活動分組章節,挑「最近一期已開跑的」當預設
    const byEv = {};
    (D.wb || []).forEach(w => { (byEv[w.eventId] = byEv[w.eventId] || []).push(w); });
    const evIds = Object.keys(byEv).map(Number).sort((a, b) => a - b);
    if (!evIds.length) return null;
    const now = Date.now();
    const stOf = id => Math.min.apply(null, byEv[id].map(c => c.chapterStartAt));
    const enOf = id => Math.max.apply(null, byEv[id].map(c => c.chapterStartAt));

    /* World Link 分「屆」:一屆是連著開的好幾期,屆與屆之間隔了大半年
       (WL1 最後一期 2025-08、WL2 第一期 2026-04)。用間隔切而不是把期數寫死,
       WL3 開跑時就不必再改一次程式。後排收幾張也是跟著屆數走的。 */
    const SEASON_GAP = 120 * 86400000;
    const seasonOf = {}; let sn = 1;
    evIds.forEach((id, i) => {
      if (i > 0 && stOf(id) - enOf(evIds[i - 1]) > SEASON_GAP) sn++;
      seasonOf[id] = sn;
    });

    const started = evIds.filter(id => stOf(id) <= now);
    /* 預設帶最近一期已開跑的,但每一期都要點得到 —— 使用者常常是回頭算
       先前某一屆某一期的後排(那些卡與限定加成都還在,算得出來)。 */
    const evId = (s.wlsEv != null && byEv[s.wlsEv]) ? +s.wlsEv
      : (started.length ? started[started.length - 1] : evIds[evIds.length - 1]);
    const chs = byEv[evId].slice().sort((a, b) => a.chapterNo - b.chapterNo);

    // 預設帶「現在進行中」的章節,沒有就帶最後一章
    let def = chs.findIndex(c => now >= c.chapterStartAt && now <= c.aggregateAt);
    if (def < 0) def = now < chs[0].chapterStartAt ? 0 : chs.length - 1;
    const idx = Math.min(Math.max(0, +s.wlsCh || 0), chs.length - 1);
    const cur = chs[(s.wlsCh == null || s.wlsCh === '') ? def : idx] || chs[def];
    /* 終章沒有章節主角。支援隊規則與一般 WL2 章節相同，只差角色限制：
         ・入選不限團體；
         ・specific 檔（多的那 5%）與 WL1 限定卡 +20 都改成跟「主隊隊長的角色」走。
       所以終章把使用者選的隊長角色當成 special，下面的算式完全沿用。 */
    const finale = cur.gameCharacterId == null;
    const leader = finale ? ((+s.wlsLeader && nOf[+s.wlsLeader]) ? +s.wlsLeader : (chars[0] ? chars[0][0] : 1)) : null;
    const special = finale ? leader : cur.gameCharacterId;

    const RAR = { 1: 'rarity_1', 2: 'rarity_2', 3: 'rarity_3', 4: 'rarity_4', 9: 'rarity_birthday' };
    const supByRar = {}; (D.sup || []).forEach(r => { supByRar[r.cardRarityType] = r; });
    const pick = (arr, k, v) => (((arr || []).find(o => o[k] === v)) || {}).bonusRate || 0;
    const limMap = {};
    (D.lim || []).forEach(x => { if (x.eventId === evId && x.gameCharacterId === special) limMap[x.cardId] = x.bonusRate; });

    /* 當期活動的新卡不能放後排 —— 那四張是拿來組前排主隊的。
       排除的單位是「活動」而不是「章節」:同一屆 WL 的各章共用同一份排除名單。
       只排當期這一屆。先前幾屆的 World Link 卡照放，而且它們還帶著自己那屆的
       限定固定加成（+20%），往往是整個後排單張最高的一格 —— 把「團體活動限定」
       整類排掉是過度排除，會少算十幾個百分點。 */
    const banned = {};
    (D.evc || []).forEach(x => { if (+x.eventId === evId) banned[+x.cardId] = 1; });

    const mr = Math.min(5, Math.max(0, Math.round(+s.wlsMR))), sl = Math.min(4, Math.max(1, Math.round(+s.wlsSL)));
    const mode = s.wlsPool || 'all';
    const scan = mode === 'scan' ? (s.wlsScan || []) : null;
    const own = mode === 'own' ? this.ownSet() : null;
    const chUnit = finale ? null : (special != null ? uOf[special] : null);

    const list = [];
    /* 截圖辨識來的卡:有角色、稀有度、專精、技能等級,但沒有卡號 ——
       所以每張用它自己的 MR/SL 算(比全隊套同一個假設值準),
       但認不出限定卡的 +20%,也判斷不了 VS 卡的支援團。兩件事都要在畫面上講。 */
    /* 掃到的每一張卡都要看得到,連同「為什麼沒被算進去」。
       只列前 20 張的話,傳了第二張截圖卻沒有任何一格擠進前 20 時,
       畫面完全不動 —— 使用者只會看到「累計 N 張」而以為東西掉了。 */
    const scanAll = [];
    if (special != null && scan) {
      const idOf = {}; chars.forEach(c => { idOf[c[1]] = c[0]; });
      const byId = {}; cards.forEach(c => { byId[c[0]] = c; });
      scan.forEach((x, i) => {
        const cid = x.characterId != null ? x.characterId : idOf[String(x.character || '').trim()];
        const rr0 = [1, 2, 3, 4, 9].indexOf(+x.rarity) >= 0 ? +x.rarity : 0;
        const row0 = x.cardId != null ? byId[x.cardId] : null;
        const put = why => scanAll.push({
          key: 's' + i, name: x.cardName || '（沒認出是哪張卡）',
          chara: cid != null ? (nOf[cid] || '') : (x.character || '？'),
          rar: rr0, mr: Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
          sl: Math.min(4, Math.max(1, Math.round(+x.skill_level || 1))),
          id: x.cardId != null ? x.cardId : null, unsure: x.cardId != null && !x.sure,
          img: row0 ? this.cardImg(row0[8], rr0) : '', why,
        });
        if (cid == null) { put('角色未辨識'); return; }
        /* 認出卡號的話,支援團也就知道了 —— VS 卡進不進得了後排要看這個。
           沒認出來就只能靠角色的原生團判斷。 */
        const row = row0;
        if (x.cardId != null && banned[x.cardId]) { put('當期新卡，不可放後排'); return; }
        const okUnit = finale || uOf[cid] === chUnit || (row && row[5] === chUnit);
        if (!okUnit) { put('非本章團體'); return; }
        const rr = rr0;
        const t = supByRar[RAR[rr]]; if (!t) { put('查不到這個稀有度的加成表'); return; }
        const m = Math.min(5, Math.max(0, Math.round(+x.master_rank || 0)));
        const k = Math.min(4, Math.max(1, Math.round(+x.skill_level || 1)));
        // 有卡號才吃得到本章限定卡的固定加成,這是認出實際卡片最實際的好處
        const ex = (x.cardId != null && limMap[x.cardId]) ? limMap[x.cardId] : 0;
        const b = pick(t.worldBloomSupportDeckCharacterBonuses, 'worldBloomSupportDeckCharacterType',
                       cid === special ? 'specific' : 'others')
          + pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m)
          + pick(t.worldBloomSupportDeckSkillLevelBonuses, 'skillLevel', k) + ex;
        const bonus = Math.round(b * 10) / 10;
        list.push({ id: x.cardId != null ? x.cardId : -(i + 1),
          name: x.cardName || ('MR' + m + '／SLv.' + k),
          chara: nOf[cid] || '', rar: rr, mr: m, sl: k,
          isSpecial: cid === special, isLim: !!ex, unsure: x.cardId != null && !x.sure,
          bonus: bonus,
          img: row ? this.cardImg(row[8], rr) : '' });
        put(null);
        scanAll[scanAll.length - 1].bonus = bonus;
        scanAll[scanAll.length - 1].listKey = (x.cardId != null ? x.cardId : -(i + 1));
      });
    }
    if (special != null && !scan) {
      for (const c of cards) {
        if (own && !own.has(c[0])) continue;
        if (banned[c[0]]) continue;   // 當期的卡放前排，不進後排
        /* 入選資格:角色原生團＝本章主角的團,或這張卡的支援團＝本章團。
           後者是 VS 卡進得了後排的唯一途徑。 */
        if (!finale && uOf[c[1]] !== chUnit && c[5] !== chUnit) continue;
        const t = supByRar[RAR[c[2]]]; if (!t) continue;
        const b = pick(t.worldBloomSupportDeckCharacterBonuses, 'worldBloomSupportDeckCharacterType',
                       c[1] === special ? 'specific' : 'others')
          + pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', mr)
          + pick(t.worldBloomSupportDeckSkillLevelBonuses, 'skillLevel', sl)
          + (limMap[c[0]] || 0);
        list.push({ id: c[0], name: c[7], chara: nOf[c[1]] || '', rar: c[2], mr, sl,
          isSpecial: c[1] === special, isLim: !!limMap[c[0]],
          bonus: Math.round(b * 10) / 10, img: this.cardImg(c[8], c[2]) });
      }
    }
    list.sort((a, b) => b.bonus - a.bonus || a.id - b.id);
    /* 每張卡的「邊際價值」，只在截圖模式有意義（理論值全是 MR5/SL4）：
       ・mrGain：這張卡專精升一級，後排總分多幾 %（只查該稀有度的專精檔位差）。
       ・swapLoss：把這張卡拿掉、由第 N+1 名遞補，總分少幾 %。
       玩家真正的決策是「該練哪張」與「哪張可以割」，總分本身回答不了。 */
    const mrStep = (rar, m) => {
      const t = supByRar[RAR[rar]]; if (!t || m >= 5) return 0;
      const cur = pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m);
      const nxt = pick(t.worldBloomSupportDeckMasterRankBonuses, 'masterRank', m + 1);
      return Math.round((nxt - cur) * 10) / 10;
    };
    // 張數依屆數:WL1 收 12 張、WL2 收 20 張、之後 25 張
    const season = seasonOf[evId] || 1;
    const n = season === 1 ? 12 : season === 2 ? 20 : 25;
    const use = list.slice(0, n);
    const total = Math.round(use.reduce((x, r) => x + r.bonus, 0) * 10) / 10;
    const sub = list[n] ? list[n].bonus : 0;   // 第 N+1 名：拿掉任一張時的遞補
    use.forEach(r => {
      r.mrGain = mode === 'scan' ? mrStep(r.rar, r.mr) : 0;
      r.swapLoss = Math.round((r.bonus - sub) * 10) / 10;
    });
    return {
      evId, chs, cur, special, chUnit, n, list, use, total, season, scanAll,
      banned: Object.keys(banned).length,
      evs: evIds.slice().reverse().map(id => {
        const main = byEv[id].map(c => c.gameCharacterId).find(x => x != null);
        return { id, season: seasonOf[id], unit: main != null ? uOf[main] : null,
                 started: stOf(id) <= now };
      }),
      pool: list.length, short: Math.max(0, n - use.length),
      finale, leader, fin: finale ? this.wlsFinaleMain(D, evId, total, n, season) : null,
      // 還沒結束的終章那一期（給「改算終章」捷徑用；預設帶的是最近一期已開跑的，終章開跑前要自己切過去）
      finaleUp: evIds.find(id => byEv[id].every(c => c.gameCharacterId == null)
        && Math.max.apply(null, byEv[id].map(c => c.aggregateAt)) > now) || null,
      chIndex: (s.wlsCh == null || s.wlsCh === '') ? def : idx,
      mr, sl, mode, scanN: scan ? scan.length : 0,
    };
  }

  /* WL 終章的主隊加成。規則（master 逐項對過：eventDeckBonuses 第 180 期 56 個角色條目全是 5%、
     eventCards 26 張 WL2 限定卡 bonusRate 25／leaderBonusRate 20、eventHonorBonuses 每角色 6 個稱號各 50）：
       ・角色加成：所有角色都是 5%，所以五張怎麼組都是 25%；
       ・WL 限定卡：每張另 +25%；最多計幾張看 eventCardBonusLimits——WL2 終章（第 180 期）有一筆 4 張，WL3 終章（第 218 期）沒有＝五張都算；
       ・稀有度×專精：照一般活動（★4 MR0→5 ＝ 10／12.5／15／17.5／20／25，單張最多 25%）；
       ・隊內異色：3／4／5 色 ＝ 75／100／125%；
       ・WL3 終章新增「混團加成」eventShuffleUnitBonuses：隊內 3／4／5 個團體 ＝ 10／30／50%（VS 卡算 VIRTUAL SINGER 一團）；
       ・隊長是 WL 限定卡 +20%；主稱號是「隊長角色」那一章的排名稱號 +50%（稱號角色要與隊長一致）。
     WL2 滿配 375＋20＋50＝445%，加支援隊 370% ＝ 815%；WL3 滿配 400＋50＋20＋50＝520%，加支援隊 465% ＝ 985%。隊長與稱號遊戲內會併在主隊那一格顯示。 */
  WLS_FM_DEF = [{ lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }, { lim: 1, rar: 4, mr: 5 }];   // WL3 起五張限定卡都算；WL2 終章的第五張會標「只計 4 張」
  wlsFmSlots() {
    const f = this.state.wlsFm;
    return this.WLS_FM_DEF.map((d, i) => {
      const x = (Array.isArray(f) && f[i]) || d;
      const rar = [1, 2, 3, 4, 9].indexOf(+x.rar) >= 0 ? +x.rar : 4;
      return { lim: x.lim ? 1 : 0, rar, mr: Math.min(5, Math.max(0, Math.round(+x.mr || 0))) };
    });
  }
  wlsFinSave(patch) {
    const s = Object.assign({}, this.state, patch || {});
    try { localStorage.setItem('sekai-wls-finale', JSON.stringify({ leader: +s.wlsLeader || 0, fm: s.wlsFm || null, attr: +s.wlsFattr || 5, unit: +s.wlsFunit || 5, title: s.wlsFtitle !== false })); } catch (e) {}
  }
  wlsFinaleMain(D, evId, supTotal, supN, season) {
    const s = this.state;
    const RAR = { 1: 'rarity_1', 2: 'rarity_2', 3: 'rarity_3', 4: 'rarity_4', 9: 'rarity_birthday' };
    const FB = { rarity_1: [0, .1, .2, .3, .4, .5], rarity_2: [0, .2, .4, .6, .8, 1], rarity_3: [0, 1, 2, 3, 4, 5],
                 rarity_4: [10, 12.5, 15, 17.5, 20, 25], rarity_birthday: [5, 7, 9, 11, 13, 15] };
    const tbl = {};
    (D.rar || []).forEach(x => { (tbl[x.cardRarityType] = tbl[x.cardRarityType] || [])[x.masterRank] = +x.bonusRate || 0; });
    const rarB = (rar, mr) => { const t = (tbl[RAR[rar]] && tbl[RAR[rar]].length) ? tbl[RAR[rar]] : (FB[RAR[rar]] || []); return t[mr] != null ? t[mr] : 0; };
    const attrT = { 1: 0, 2: 0, 3: 75, 4: 100, 5: 125 };
    (D.attr || []).forEach(x => { attrT[x.attributeCount] = +x.bonusRate || 0; });
    const ec = (D.evc || []).find(x => +x.eventId === evId) || {};
    const ofEv = arr => (Array.isArray(arr) ? arr : []).find(x => +x.eventId === evId) || null;
    const cnl = ofEv(D.cnl), skl = ofEv(D.skl), dll = ofEv(D.dll);
    // 限定卡張數：master 有這一期的 eventCardBonusLimits 才有上限（WL2 終章 4 張），沒有＝五張都算（WL3 終章）
    const LIM = +ec.bonusRate || 25, LEAD = +ec.leaderBonusRate || 20, LIM_MAX = (cnl && +cnl.memberCountLimit) || 5, CHAR = 5;
    const LIM_NAME = 'WL' + (season || '') + ' 限定卡';
    // 混團加成（WL3 終章起）：隊內幾個團體；這一期 master 沒有就是 0
    const SHU = {};
    (D.shu || []).forEach(x => { if (+x.eventId === evId) SHU[+x.unitCount] = +x.bonusRate || 0; });
    const hasShu = Object.keys(SHU).length > 0, SHU_MAX = hasShu ? Math.max.apply(null, Object.values(SHU)) : 0;
    // 技能上限：scoreUpRateLimit 兩期寫法不同——大於 200 是含本體 100% 的倍率（日服第 180 期 240＝+140%），
    // 200 以下就是技能效果本身（日服第 218 期 140＝+140%，官方「一部スコアUPスキル 効果上限が140%まで」）。
    // 玩偶上限：bonusRateLimit 20＝2.0%。沒有資料＝不設限
    const skillCap = this.skillCapOf(skl);
    const dollPct = dll && dll.bonusRateLimit != null ? +dll.bonusRateLimit / 10 : null;
    const hon = (D.hon || []).find(x => +x.eventId === evId);
    const TITLE = hon ? (+hon.bonusRate || 50) : 50;
    let limUsed = 0;
    const slots = this.wlsFmSlots().map((x, i) => {
      const rar = x.lim ? 4 : x.rar;                       // WL 限定卡都是 ★4
      const counted = x.lim && limUsed < LIM_MAX;
      if (counted) limUsed++;
      const limB = counted ? LIM : 0, rb = rarB(rar, x.mr);
      return { i, lim: x.lim, rar, mr: x.mr, charB: CHAR, limB, rarB: rb, capped: !!(x.lim && !counted), sum: CHAR + limB + rb };
    });
    const attrN = Math.min(5, Math.max(1, Math.round(+s.wlsFattr || 5)));
    const charSum = slots.length * CHAR, limSum = slots.reduce((a, x) => a + x.limB, 0), rarSum = slots.reduce((a, x) => a + x.rarB, 0);
    const attrB = attrT[attrN] || 0;
    const unitN = Math.min(5, Math.max(1, Math.round(+s.wlsFunit || 5))), unitB = hasShu ? (SHU[unitN] || 0) : 0;
    const leaderB = slots[0].lim ? LEAD : 0, titleB = s.wlsFtitle !== false ? TITLE : 0;
    const deck = charSum + limSum + rarSum + attrB + unitB;  // 主隊本身
    const main = deck + leaderB + titleB;                    // 遊戲內「主隊」那一格看到的數字
    const r1 = v => Math.round(v * 10) / 10;
    const supT = (D.sup || []).find(r => r.cardRarityType === 'rarity_4') || {};
    const mx = (arr) => Math.max.apply(null, [0].concat((arr || []).map(o => +o.bonusRate || 0)));
    // 前幾屆 WL 限定卡對隊長角色的固定加成：WL2 終章只有 WL1 一張（+20），WL3 終章有 WL1、WL2 兩張（+40）；取加成最多的角色
    const limBy = {};
    (D.lim || []).forEach(x => { if (+x.eventId === evId && x.gameCharacterId != null) limBy[x.gameCharacterId] = (limBy[x.gameCharacterId] || 0) + (+x.bonusRate || 0); });
    const limTheory = Object.keys(limBy).length ? Math.max.apply(null, Object.values(limBy)) : 20;
    const supTheory = supN * (mx(supT.worldBloomSupportDeckCharacterBonuses) + mx(supT.worldBloomSupportDeckMasterRankBonuses) + mx(supT.worldBloomSupportDeckSkillLevelBonuses)) + limTheory;
    const deckTheory = 5 * CHAR + Math.min(5, LIM_MAX) * LIM + 5 * rarB(4, 5) + (attrT[5] || 125) + SHU_MAX;
    return { skillCap, dollPct, slots, attrN, attrT, charSum, limSum: r1(limSum), rarSum: r1(rarSum), attrB, leaderB, titleB, LIM, LEAD, TITLE, LIM_MAX, LIM_NAME,
      unitN, unitB, hasShu, SHU,
      deck: r1(deck), main: r1(main), sup: r1(supTotal), total: r1(main + supTotal),
      theory: { deck: r1(deckTheory), main: r1(deckTheory + LEAD + TITLE), sup: r1(supTheory), total: r1(deckTheory + LEAD + TITLE + supTheory) } };
  }

  /* 截圖篩選:沒指定過就帶本章主角。兩個地方都要用同一份判斷,
     不然畫面上寫的範圍會跟實際比對的範圍不一樣。 */
  wlsFilterOf(W) {
    const f = this.state.wlsFilter;
    if (f) return f;
    return (W && W.special != null) ? ('c' + W.special) : 'all';
  }
  wlsInPool(c, f, uo) {
    if (f === 'all') return true;
    if (f.charAt(0) === 'c') return c[1] === +f.slice(1);
    const u = this.UNIT_OF.indexOf(f);
    return u < 0 || uo[c[1]] === u || c[5] === u;
  }

  /* 卡面指紋。284 KB,只在真的要辨識截圖時才載。
     必須跟 tools/build-card-sigs.py 的 dhash() 算出同一組 bit —— 16x15、
     左右相鄰比大小。只看梯度方向,所以截圖那層半透明白不影響。 */
  async loadCardSigs() {
    if (this._sigsP) return this._sigsP;
    this._sigsP = import(scData('card-sigs.js')).then(m => {
      const by = {};
      const flat = [];   // [卡片id, 指紋] 攤平一份，整庫掃描時直接跑這個
      (m.SIGS || []).forEach(([cid, tr, b64]) => {
        const bin = atob(b64);
        const u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        (by[cid] = by[cid] || []).push(u);
        flat.push([cid, u]);
      });
      by._flat = flat;
      return by;
    }).catch(e => { this._sigsP = null; throw new Error('卡面指紋載入失敗'); });
    return this._sigsP;
  }

  /* 對一塊畫布區域算指紋。resize 用 canvas 的內建縮放,跟 Python 的 LANCZOS
     不完全相同 —— 但候選只有兩三張時,這點差異吃得下。 */
  sigOf(img, sx, sy, sw, sh) {
    /* 三個顏色通道各做一次 dHash，並把遊戲覆蓋層那兩塊塗成中性灰。
       兩件事都是量出來的：
       ・顏色 —— 灰階把卡面差異最大的資訊丟掉了。同樣 16x16 加上顏色，
         「第一名與第二名的差距」相對值從 0.086 提升到 0.128。
       ・遮罩 —— 左上的屬性圖示與下方的 SLv 條／專精菱形每一格都長一樣，
         會把所有卡的距離往中間壓。參考與查詢都塗，比較才公平。
       這幾個常數必須跟 tools/build-card-sigs.py 一字不差，順序也要一樣：
       先縮到 (N+1)xN、再套遮罩、再依 R、G、B 逐列取 bit。 */
    const N = 16, CHANS = 3;
    const MASK_ROW_FROM = Math.floor(N * 0.78);
    const MASK_TL_X = Math.floor((N + 1) * 0.24);
    const MASK_TL_Y = Math.floor(N * 0.24);
    const cv = document.createElement('canvas');
    cv.width = N + 1; cv.height = N;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, sx, sy, sw, sh, 0, 0, N + 1, N);
    const d = cx.getImageData(0, 0, N + 1, N).data;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N + 1; x++) {
        if (y >= MASK_ROW_FROM || (x < MASK_TL_X && y < MASK_TL_Y)) {
          const i = (y * (N + 1) + x) * 4;
          d[i] = 128; d[i + 1] = 128; d[i + 2] = 128;
        }
      }
    }
    /* N×N bits × 3 通道 = 768 bits = 96 bytes。長度算錯的話，
       JS 對 Uint8Array 越界寫入是靜默忽略的，比對會永遠對不上而且不報錯。 */
    const out = new Uint8Array((N * N * CHANS + 7) >> 3);
    let k = 0;
    for (let c = 0; c < CHANS; c++) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const a = (y * (N + 1) + x) * 4 + c, b = (y * (N + 1) + x + 1) * 4 + c;
          if (d[b] > d[a]) out[k >> 3] |= 1 << (k & 7);
          k++;
        }
      }
    }
    return out;
  }

  /* 漢明距離。原本每個 byte 逐位剝,整庫掃描時會跑 2,074 枚指紋 × 75 個試位 ×
     每一格,那樣太慢 —— 改成 256 格的查表,同樣的迴圈次數但每個 byte 只要一次查表。 */
  _popTable() {
    let P = this._pop;
    if (!P) {
      P = this._pop = new Uint8Array(256);
      for (let i = 0; i < 256; i++) { let v = i, c = 0; while (v) { c += v & 1; v >>= 1; } P[i] = c; }
    }
    return P;
  }
  _ham(a, b) {
    const P = this._popTable();
    let n = 0;
    for (let i = 0; i < a.length; i++) n += P[a[i] ^ b[i]];
    return n;
  }

  /* 同上，但超過 lim 就不算了。整庫掃描時多數比對只是要確認「比現有的差」，
     沒必要把 32 個 byte 都加完。回傳值只用來跟 lim 比大小。 */
  _hamLt(a, b, lim) {
    const P = this._popTable();
    let n = 0;
    for (let i = 0; i < a.length; i++) {
      n += P[a[i] ^ b[i]];
      if (n >= lim) return n;
    }
    return n;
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

  async loadCards() {
    if (this.state.rateLoad || this.state.rateCards.length) return;
    this.setState({ rateLoad: true, rateErr: '' });
    try {
      if (this.SRV === 'jp') {
        const j = await import(scData('cards-index-jp.js'));
        this.ownLoad();
        this.setState({ rateCards: (j.CARDS || []).filter(c => c[9] !== 0), rateChars: j.CHARAS || [], rateLoad: false });
        return;
      }
      const m = await import(scData('cards-index.js'));
      this.ownLoad();
      this.setState({ rateCards: m.CARDS || [], rateChars: m.CHARAS || [], rateLoad: false });
    } catch (e) {
      this.setState({ rateLoad: false, rateErr: '卡片資料載入失敗，點此重試' });
    }
  }

  /* 合併兩批辨識結果並去重。截圖與「從卡庫導入」兩條路都會走這裡 ——
     卡庫一頁截不完,本來就要連傳好幾張,而捲動時前後兩張一定會重疊;
     同一張卡留兩筆的話它會在後排佔掉兩格,加成直接算多。
     卡庫裡每張卡只有一張,所以卡號就是天然的唯一鍵;認不出卡號的那幾張
     退而用「角色×稀有度×屬性×專精×技能」當鍵(那五項本來就決定加成)。 */
  wlsMerge(prev, out) {
    const seen = new Map();
    /* 同一張讀到兩次就留「看得比較清楚」的那次:先看有沒有被標成待確認,
       再比專精與技能 —— 邊緣被裁到的那格通常是少讀到菱形徽章,
       數字只會偏低不會偏高,所以取大的。 */
    const score = x => (x.sure ? 1000 : 0) + (+x.master_rank || 0) * 10 + (+x.skill_level || 0);
    let dup = 0;
    for (const r of (prev || []).concat(out || [])) {
      const k = r.cardId != null ? 'c' + r.cardId
        : 'x' + [r.characterId, r.rarity, r.attr, r.master_rank, r.skill_level].join('/');
      const old = seen.get(k);
      if (!old) { seen.set(k, r); continue; }
      dup++;
      if (score(r) > score(old)) seen.set(k, r);
    }
    return { merged: Array.from(seen.values()), dup };
  }

  /* 持有清單存成 bitmap→base64，1249 張只要約 210 字元，方便當分享碼 */
  ownSet() { if (!this._own) this._own = new Set(); return this._own; }
  ownLoad() {
    try { this.ownFromCode(localStorage.getItem(this.CARD_KEY) || ''); } catch (e) { this._own = new Set(); }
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
  // 只有 ★3/★4 有花後圖，★1/★2/生日 一律 normal（實測 after_training 為 404）
  cardImg(abn, rarity) {
    return this.ASSET + '/thumbnail/chara/' + abn + '_' + (rarity === 3 || rarity === 4 ? 'after_training' : 'normal') + '.webp';
  }
  /* 依目前篩選條件取卡片；c = [id,角色,稀有度,屬性,取得,支援團,卡池,卡名,素材] */
  rateFiltered() {
    const s = this.state, o = this.ownSet();
    const q = (s.rq || '').trim().toLowerCase();
    const uOf = {}; (s.rateChars || []).forEach(c => { uOf[c[0]] = this.UNIT_OF[c[2]] || 'vs'; });
    const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
    return (s.rateCards || []).filter(c => {
      if (s.ru !== 'all') {
        const u = c[5] >= 0 ? this.UNIT_OF[c[5]] : uOf[c[1]];
        if (u !== s.ru) return false;
      }
      if (s.rr !== 'all' && String(c[2]) !== s.rr) return false;
      if (s.rSup !== 'all' && String(c[4]) !== s.rSup) return false;
      if (s.rMiss && o.has(c[0])) return false;
      if (q && !((c[7] || '').toLowerCase().includes(q) || (nOf[c[1]] || '').toLowerCase().includes(q) || String(c[0]) === q)) return false;
      return true;
    });
  }
  /* 總覽統計：整體 + 依團體 + 依稀有度 */
  rateStat() {
    const s = this.state, o = this.ownSet(), cards = s.rateCards || [];
    const uOf = {}; (s.rateChars || []).forEach(c => { uOf[c[0]] = this.UNIT_OF[c[2]] || 'vs'; });
    const mk = () => ({ n: 0, have: 0 });
    const all = mk(), byU = {}, byR = {};
    this.UNIT_OF.forEach(u => { byU[u] = mk(); });
    this.RARITY.forEach(r => { byR[r[0]] = mk(); });
    cards.forEach(c => {
      const has = o.has(c[0]);
      all.n++; if (has) all.have++;
      const u = c[5] >= 0 ? this.UNIT_OF[c[5]] : uOf[c[1]];
      if (byU[u]) { byU[u].n++; if (has) byU[u].have++; }
      if (byR[c[2]]) { byR[c[2]].n++; if (has) byR[c[2]].have++; }
    });
    return { all, byU, byR };
  }
  pct(have, n) { return n > 0 ? (have / n * 100) : 0; }

  /* 收集室：貼圖 + 稱號圖鑑。素材清單為實際列舉 CDN 產生，只留真的有圖的，避免破圖 */
  /* ---------- 圖鑑類分頁的資料 ----------
     角色／素材／一格漫畫／原聲帶／公告的來源檔都很小（< 300 KB），直接抓台服 master；
     虛擬 Live 與家具原檔各 1～3 MB，由 tools/build-db-index.py 壓成索引檔再載。
     每頁各自快取在 state；失敗把錯誤放進 dbErr，畫面上給重試鈕。 */
  DB_PAGES = ['cards', 'chars', 'costumes', 'exchanges', 'fixtures', 'mstalk', 'materials', 'comics', 'ost', 'lives', 'news', 'story'];
  DB_KEY = { cards: 'cardX', chars: 'chars', costumes: 'costumes', exchanges: 'exch', fixtures: 'fixtures', mstalk: 'mst', materials: 'mats', comics: 'comics', ost: 'ost', lives: 'lives', news: 'news', story: 'stories' };
  /* 目前伺服器的 master 單檔：台服走 tdbJson（Haruki TC，缺表退 Sekai-World），日服讀 Sekai-World 日服 master */
  srvJson(file) {
    if (this.SRV !== 'jp') return this.tdbJson(file);
    return fetch(this.JP_MASTER + '/' + file).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  dbGet(name) {
    if (this.SRV === 'jp' && this.JP_DB_FILES.includes(name)) {
      return fetch(this.JP_MASTER + '/' + name + '.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    }
    return this.tdbJson(name + '.json');
  }
  /* 台服 master 的單一檔：先 Haruki，404／網路錯誤／空陣列就改抓 Sekai-World 同名檔；兩邊都失敗才丟錯 */
  tdbJson(file) {
    const sw = () => fetch(this.TDB_SW + '/' + file).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    return fetch(this.TDB + '/' + file).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(d => (Array.isArray(d) && !d.length) ? sw().catch(() => d) : d, () => sw());
  }
  async dbRun(key, task, retried) {
    if (this.state.dbLoad === key || this.state[key]) return;
    this.setState({ dbLoad: key, dbErr: '' });
    try {
      const v = await task();
      this.setState({ [key]: v, dbLoad: '' });
    } catch (e) {
      const why = (e && e.message) || '原因不明';
      if (!retried) {   // 行動網路瞬斷很常見：先自己重試一次，再把錯誤交給使用者
        this.setState({ dbLoad: '', dbErr: '資料載入失敗（' + why + '），2 秒後自動重試…' });
        setTimeout(() => { if (!this.state[key] && this.state.dbErr) this.dbRun(key, task, true); }, 2000);
        return;
      }
      this.setState({ dbLoad: '', dbErr: '資料載入失敗（' + why + '），點此重試' });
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
  }
  skillText(skill, lv, charName) {
    const tpl = skill[0] || '', eff = skill[1] || {};
    let unresolved = false;
    const txt = String(tpl).replace(/\{\{([\d,]+);(\w+)\}\}/g, (m, ids, k) => {
      if (k === 'c') return charName || '角色';
      if (k === 'v' && ids.includes(',')) {   // 兩個效果相加（Bloom Fes 的「最大 160%」）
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
    }).replace(/\n/g, ' ');
    return txt + (unresolved ? '（「…」的數值依編組或狀態而定）' : '');
  }
  /* ---------- 劇情閱讀器 ----------
     目錄從 data/stories-index.js 來（每日排程壓好），劇本本文從素材 CDN 抓：
     台服桶（sekai-tc-assets）有翻譯過的文字，抓不到再退回日服桶；背景圖與語音固定走日服桶。
     劇本檔是 .asset（JSON 內容，實測 .json 全 404），路徑不加 _rip。
     劇本 JSON 的 Snippets 依序指到 TalkData（對話）／SpecialEffectData（換背景、字幕）；
     角色名優先用劇本裡的 WindowDisplayName（已翻譯），character2ds 只拿來對角色色。 */
  loadStories() {
    return this.dbRun('stories', async () => {
      const m = await (this.SRV === 'jp' ? import(scData('stories-index-jp.js')) : import(scData('stories-index.js')));
      return { events: m.ST_EVENTS || [], units: m.ST_UNITS || [], cards: m.ST_CARDS || {}, areas: m.ST_AREAS || [], talks: m.ST_TALKS || [], special: m.ST_SPECIAL || [], self: m.ST_SELF || {} };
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
  /* 台詞搜尋的程式在 js/story-find.js，第一次按搜尋才載 */
  stFindRun(rows, q) {
    return (this._stFindMod || (this._stFindMod = import('./js/story-find.js?v=ce3412f674').catch(e => { this._stFindMod = null; throw e; })))
      .then(m => m.stFindRun.call(this, rows, q)).catch(() => this.setState({ stFindBusy: '台詞搜尋載入失敗，請檢查網路後再試一次。' }));
  }
  stOpen(kind, title, sub, paths, voiceDir) {
    this.stStopVoice();
    const urls = [].concat.apply([], paths.map(x => this.stUrls(x)));
    const rd = { kind, title, sub: sub || '', urls, voiceBase: this.ASSET + '/' + voiceDir, lines: null, err: '' };
    this.setState({ rd, rdVoice: -1 }, () => this.stLoad(rd));
    try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (e) {}
  }
  async stLoad(rd) {
    const tryFetch = async urls => {
      let last = '';
      for (const u of urls) {
        // .asset 的 content-type 是 octet-stream，自己 parse，不靠 r.json()
        try { const r = await fetch(u); if (r.ok) { const t = await r.text(); try { return JSON.parse(t); } catch (e) { last = '劇本格式非預期'; continue; } } last = 'HTTP ' + r.status; } catch (e) { last = (e && e.message) || '抓取失敗'; }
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
      this.setState({ rd: Object.assign({}, rd, { lines: this.stParse(data, rd, c2d || [], mobs || []) }) });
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
        lines.push({ t: 'talk', name, body: String(td.Body || '').replace(/\r/g, ''), color: gid ? (this.CHARA_COLOR[gid] || '#888') : '#8b93ac',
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
  }
  /* 服裝圖鑑（台服）：tools/build-costumes.py 產的 data/costumes.js */
  loadCostumes() {
    // 服裝圖鑑的程式（篩選、詳情）在 js/costumes.js，跟資料一起延後載入，不佔首屏
    return this.dbRun('costumes', async () => {
      const [m, js] = await Promise.all([import(scData('costumes.js')), this.cosView ? null : import('./js/costumes.js?v=58a97eed6d')]);
      if (js) Object.assign(this, js.cosMembers.call(this));
      return { rows: m.COSTUMES || [], colors: m.COS_COLORS || [] };
    });
  }
  /* 卡片各等級數值（data/card-params.js；tools/build-card-params.py 的「Lv1 值:差值[x次數],…」） */
  loadCardParams() {
    if (this.state.cardParams || this._cpP) return this._cpP;
    this._cpP = import(scData(this.SRV === 'jp' ? 'card-params-jp.js' : 'card-params.js')).then(m => this.setState({ cardParams: m.CARD_PARAMS || {} })).catch(() => { this._cpP = null; });
    return this._cpP;
  }
  cardParamList(str) {
    if (!str) return [];
    const i = str.indexOf(':'), out = [+str.slice(0, i)];
    str.slice(i + 1).split(',').filter(Boolean).forEach(part => { const [d, n] = part.split('x'); for (let k = 0; k < (+n || 1); k++) out.push(out[out.length - 1] + +d); });
    return out;
  }
  /* 兌換所總覽：程式 js/exchanges.js＋資料 data/exchanges.js，進頁才載 */
  loadExchanges() {
    return this.dbRun('exch', async () => {
      const [m, js] = await Promise.all([import(scData('exchanges.js')), this.exView ? null : import('./js/exchanges.js?v=9d3079fe36')]);
      if (js) Object.assign(this, js.exMembers.call(this));
      return { shops: m.EX_SHOPS || [], names: m.EX_NAMES || {} };
    });
  }
  cosImg(a) { return a ? this.ASSET + '/thumbnail/costume/' + a + '.webp' : ''; }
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
  /* 第幾回用 n（依開始時間排序）：Haruki 的 6.4 master 重新編號，id 已經不等於回數。v2 是 6.4 新增的棋盤版 */
  supEventName(x) { return '第 ' + (x.n || x.id) + ' 回應援活動' + (x.v === 'v2' ? '（棋盤版）' : ''); }
  /* 日曆的四類補充：登入活動（limitedLoginBonuses）、角色生日（characterProfiles 的「8月11日」）；新曲用 songs.published、Live 用 lives-index */
  loadLoginBonus() {
    return this.dbRun('loginBonus', async () => { const l = await this.dbGet('limitedLoginBonuses'); return (l || []).map(x => ({ id: x.id, n: x.name || '登入活動', s: x.startAt || 0, e: x.endAt || 0 })).filter(x => x.s && x.e); });
  }
  loadCharProfiles() {
    return this.dbRun('charProfiles', async () => { const l = await this.dbGet('characterProfiles'); return (l || []).map(x => { const m = /(\d+)月(\d+)日/.exec(x.birthday || ''); return m ? { ch: x.characterId, m: +m[1], d: +m[2] } : null; }).filter(Boolean); });
  }
  /* B30 定數表（data/b30-consts.js 是 window 全域腳本，不是 module）：歌曲詳情各難度顯示定數 */
  loadConsts() {
    if (this.state.consts || this._constsP) return;
    this._constsP = fetch(scData('b30-consts.js')).then(r => r.text()).then(txt => {
      const m = /B30_CONSTS\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec(txt.trim()); const o = m ? JSON.parse(m[1]) : null; const map = {};
      ((o && o.charts) || []).forEach(c => { map[c.id + ':' + c.d] = c.c; });
      this.setState({ consts: map });
    }).catch(() => this.setState({ consts: {} }));
  }
  calOn(label) { return !(this.state.calOff || {})[label]; }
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
  SP_TYPES = [['multi_open', '協力（公開）'], ['multi_private', '協力（私人）'], ['solo', '單人'], ['cheerful_carnival_open', '排位對戰'], ['challenge_live', '挑戰 Live']];
  /* 目前進行中的那場；沒有就拿最近一場（結束的或未來的），沒資料回 null */
  supCurrent(now) {
    const list = this.state.supEvents || [];
    now = now || Date.now();
    return list.find(x => x.s <= now && now <= x.c) || list.filter(x => x.s > now).sort((a, b) => a.s - b.s)[0] || list.slice().sort((a, b) => b.s - a.s)[0] || null;
  }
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
  }
  loadMst() {
    return this.dbRun('mst', async () => { const m = await (this.SRV === 'jp' ? import(scData('mysekai-talks-index-jp.js')) : import(scData('mysekai-talks-index.js'))); return { rows: m.MST_TALKS || [], names: m.MST_NAMES || {} }; });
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
    if (this.state.hkCfg) return this.state.hkCfg;
    try {
      const r = await fetch(this.GAMES_API + '/haruki/config');
      const c = r.ok ? await r.json() : null;
      const cfg = { base: (c && c.oauth && c.oauth.base) || 'https://toolbox-api-direct.haruki.seiunx.com', clientId: (c && c.oauth && c.oauth.clientId) || '', scopes: (c && c.oauth && c.oauth.scopes) || ['offline_access', 'game-data:read'], apiToken: !!(c && c.api && c.api.token) };
      this.setState({ hkCfg: cfg }); return cfg;
    } catch (e) { const cfg = { base: '', clientId: '', scopes: [] }; this.setState({ hkCfg: cfg }); return cfg; }
  }
  async hkStart() {
    const cfg = await this.hkLoadCfg();
    if (!cfg.clientId) { this.setState({ hkMsg: '站方還沒拿到 Haruki 的 OAuth client，暫時不能連結。' }); return; }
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
    const r = await fetch(this.GAMES_API + '/haruki/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ client_id: cfg.clientId }, body)).toString() });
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
    try { return this.hkSaveTok(await this.hkTokenReq({ grant_type: 'refresh_token', refresh_token: t.refresh }), t).access; }
    catch (e) { if (e.code === 'invalid_grant' || e.code === 'invalid_token') this.hkForget(); throw e; }
  }
  async hkGet(path) {
    const cfg = await this.hkLoadCfg();
    const go = async tok => fetch(this.GAMES_API + '/haruki/oauth/' + path.replace(/^\/api\/oauth2\//, ''), { headers: { Authorization: 'Bearer ' + tok } });
    let r = await go(await this.hkAccess());
    if (r.status === 401 && this.state.hkTok && this.state.hkTok.refresh) r = await go(await this.hkAccess(true));
    let p = null; try { p = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error((p && (p.error_description || p.message)) || ('HTTP ' + r.status));
    return p && p.updatedData !== undefined ? p.updatedData : p;
  }
  /* 工具箱公開 API（玩家在工具箱把帳號設成「允許公開 API」就不必登入）：經 Worker 轉送，404＝沒上傳或沒公開 */
  async hkPublic(kind, uid, srv) {
    const r = await fetch(this.GAMES_API + '/haruki/public/' + (srv === 'jp' ? 'jp' : 'tw') + '/' + kind + '/' + uid);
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
        const list = await this.hkGet('/api/oauth2/user/bindings');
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
    if (!/^\d{6,20}$/.test(uid)) { this.setState({ hkMsg: pub ? '先填你的' + sv + ' Player ID，或貼上工具箱的網址。' : '先在上面填你的' + sv + ' Player ID（或在 Haruki 綁定' + sv + '帳號），再按匯入。' }); return; }
    this.setState({ hkBusy: true, hkMsg: '向 Haruki 讀取' + sv + ' ' + uid + ' 的遊戲資料…' });
    try {
      const suite = this.hkNormalize(pub ? await this.hkPublic('suite', uid, this.SRV) : await this.hkGet('/api/oauth2/game-data/' + this.SRV + '/suite/' + uid), uid);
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
      try { localStorage.setItem('sekai-cards-own-prev', localStorage.getItem(this.CARD_KEY) || ''); } catch (e) {}
      this._own = new Set(r.own); this.ownSave();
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
    const go = async tok => fetch(this.GAMES_API + path, { method, headers: Object.assign({ Authorization: 'Bearer ' + tok }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined });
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
      if (!/^\d{6,20}$/.test(uid)) { this.setState({ hkGrantBusy: false, hkMsg: '先在上方填你的台服 Player ID（或在 Haruki 綁定台服帳號），才知道要授權哪個帳號。' }); return; }
      await this.hkAccess();   // 先確定 token 是最新的（過期會先換），交給 Worker 的才不會馬上失效
      const r = await this.hkGrantReq('POST', '/haruki/grant', this.hkGrantBody(this.state.hkTok, uid));
      if (r.status === 503) { this.setState({ hkGrant: { off: true }, hkGrantBusy: false }); return; }
      if (!r.ok) {
        const why = r.p.error === 'uid_not_bound' ? '你的 Haruki 帳號沒有綁定（並驗證）台服 ' + uid + '，請先到 Haruki 工具箱綁定這個遊戲帳號再試。' : '授權失敗：' + (r.p.error_description || r.p.error || ('HTTP ' + r.status));
        this.setState({ hkGrantBusy: false, hkMsg: why }); return;
      }
      this.setState({ hkGrant: { granted: true, since: r.p.since || Math.floor(Date.now() / 1000), uid }, hkGrantBusy: false, hkMsg: '已允許菜根機器人讀取 ' + uid + ' 的 Haruki 存檔。機器人端記得用 /成員 綁定id（Discord）或 /绑定（QQ）綁同一個遊戲 ID。' });
    } catch (e) { this.setState({ hkGrantBusy: false, hkMsg: '授權失敗：' + ((e && e.message) || e) }); }
  }
  async hkGrantRevoke(quiet) {
    const g = this.state.hkGrant;
    if (!g || !g.granted || !g.uid) return;
    this.setState({ hkGrantBusy: true });
    try { await this.hkGrantReq('DELETE', '/haruki/grant/' + g.uid); } catch (e) {}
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
    if (t && cfg && cfg.clientId) { try { await fetch(this.GAMES_API + '/haruki/oauth/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refresh || t.access, token_type_hint: t.refresh ? 'refresh_token' : 'access_token', client_id: cfg.clientId }).toString() }); } catch (e) {} }
    this.hkForget(); this.setState({ hkMsg: '已解除連結；匯入過的資料留在這台裝置上。' });
  }
  hkUndoCards() {
    let prev = null; try { prev = localStorage.getItem('sekai-cards-own-prev'); } catch (e) {}
    if (prev == null) { this.setState({ hkMsg: '沒有可以還原的收集率紀錄。' }); return; }
    this.ownFromCode(prev); this.ownSave(); try { localStorage.removeItem('sekai-cards-own-prev'); } catch (e) {}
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
    const out = { evHas: !!id, evNoData: !id && !s.liveLoad, evLoading: !id && !!s.liveLoad };
    let ba = null; try { ba = this.borderAnalysis(); } catch (e) {}
    const tiers = ba ? ba.rows : this.bordersOf(s.borders).map(t => ({ rank: t.rank, score: t.score }));
    const want = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    out.evTiers = tiers.filter(t => want.includes(t.rank)).map(t => ({
      t: 'T' + this.n(t.rank), score: this.n(t.score), proj: t.proj != null ? this.short(t.proj) : '—',
      range: (t.lo != null && t.hi != null) ? this.short(t.lo) + '～' + this.short(t.hi) : '',
      gap: t.gap != null ? (t.gap > 0 ? '差 ' + this.short(t.gap) : '領先 ' + this.short(-t.gap)) : '',
      gapFg: (t.gap != null && t.gap > 0) ? 'var(--lim-fg)' : 'var(--accent-deep)' }));
    out.evHasTiers = out.evTiers.length > 0; out.evNoTiers = !out.evHasTiers;
    out.evTierCols = s.pid ? 'auto 1fr 1fr auto' : 'auto 1fr 1fr';   // 沒綁定時不留一整欄空白的「我」
    { const et = (s.evType || {})[id], T = this.DV_EV_TYPES[et]; out.evTypeN = T ? T[0] : ''; out.evTypeBg = T ? T[1] : ''; out.evTypeFg = T ? this.fgOn(T[1]) : '#fff'; }
    out.evPredNote = ba ? (ba.useModel ? '終線預測：速率剖面模型' + this.accErrNote() : '終線預測：實測時速線性外推') : '';
    // 時速／日速籤：我（前百有 API 的 1h/3h/24h 統計）與 T1000／T5000（快照差分）
    const spd = [], meRow = s.pid ? this.ranksOf(s.live).find(r => this.sameUid(r.uid, s.pid)) : null;
    if (meRow) { const st = meRow.stats || {}; [['h1', '近 1h', 1], ['h3', '近 3h', 3], ['h24', '日速（24h）', 24]].forEach(([k, l, hrs]) => { const o = st[k]; if (!o) return;
      const v = o.speed != null ? o.speed : (o.count != null && o.average != null ? o.count * o.average / hrs : null);
      if (v != null) spd.push({ l: '我 · ' + l, v: this.short(v) + '/h', sub: o.count != null ? o.count + ' 場' : '' }); }); }
    if (ev.id) [1000, 5000].forEach(rk => [1, 24].forEach(h => { const r = this.snapSpeedWin(ev.id, rk, h); if (r) spd.push({ l: 'T' + this.n(rk) + ' · ' + (h === 24 ? '日速' : '近 1h'), v: this.short(r.speed) + '/h', sub: '實測 ' + r.hours.toFixed(1) + 'h' }); }));
    out.evSpeed = spd; out.evHasSpeed = spd.length > 0;
    const gs = (s.gachas || []).filter(g => id && String(g.eid) === id).map(g => { const tn = this.tone(g.t), a = this.pd(g.s), b = this.pd(g.e); return { n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, range: this.md(a) + ' – ' + this.md(b), ch: g.ch || '', chSd: this.chSdList(g.ch), note: g.note || '', patchJson: JSON.stringify({ gq: g.n, gp: 1, gt: '' }) }; });
    out.evGachas = gs; out.evHasGachas = gs.length > 0; out.evNoGachas = !gs.length;
    const cards = s.rateCards || [], byId = {}; cards.forEach(r => { byId[r[0]] = r; });
    const bonus = (s.evCards || []).filter(x => String(x[0]) === id);
    out.evBonus = bonus.map(x => { const r = byId[x[1]]; return r ? { id: r[0], name: r[7], img: this.cardImg(r[8], r[2]), rate: (+x[2] ? '+' + x[2] + '%' : '無加成') + (x[3] ? '（隊長+' + x[3] + '）' : ''), ch: this.charShort(r[1]) || '', rateN: +x[2] || 0 } : null; }).filter(Boolean).sort((a, b) => b.rateN - a.rateN).slice(0, 40);
    out.evHasBonus = out.evBonus.length > 0; out.evBonusLoad = !s.evCards || !cards.length; out.evBonusN = bonus.filter(x => +x[2] > 0).length ? bonus.filter(x => +x[2] > 0).length + ' 張' : '';   // 只數有加成的（活動商店卡 +0% 不算）
    out.evNoBonus = !out.evBonusLoad && !out.evHasBonus;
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
    out.evRateSeedN = ((s.pdata || {}).seenCards || []).length;
    return out;
  }
  loadMats() {
    return this.dbRun('mats', async () => {
      const [a, b] = await Promise.all([this.dbGet('materials'), this.dbGet('mysekaiMaterials')]);
      const rows = (a || []).map(x => ({ id: 'm' + x.id, name: x.name || '', desc: x.flavorText || '', type: x.materialType || 'common',
        img: this.ASSET + '/thumbnail/material/material' + x.id + '.webp', seq: x.seq || x.id }))
        .concat((b || []).map(x => ({ id: 'k' + x.id, name: x.name || '', desc: x.description || '', type: 'mysekai',
          rarity: +String(x.mysekaiMaterialRarityType || '').replace(/\D/g, '') || 0,
          img: this.ASSET + '/mysekai/thumbnail/material/' + x.iconAssetbundleName + '.webp', seq: 1e6 + (x.seq || x.id) })));
      rows.sort((x, y) => x.seq - y.seq);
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
  OST_UNIT = [['ln', 'Leo/need', '#4455dd'], ['mmj', 'MORE MORE JUMP！', '#88dd44'], ['vbs', 'Vivid BAD SQUAD', '#ee1166'], ['wxs', 'Wonderlands×Showtime', '#ff9900'], ['n25', '25時、Nightcord見。', '#884499'], ['vs', 'VIRTUAL SINGER', '#33ccbb'], ['mix', '混合活動', '#7a86a8']];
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
  /* 原聲帶播放：獨立於歌曲播放器（那邊有交叉淡入淡出與佇列，BGM 不需要），同時只有一條在響 */
  /* 原聲帶改用主播放器：點哪一首，就把目前篩選出來的整個清單排進佇列從那首開始播（鎖定畫面、連續播放、上下首都跟歌曲一樣） */
  ostList() {
    const s = this.state, d = s.ost; if (!d) return [];
    let all = d.rows;
    if (s.ostCat) all = all.filter(x => x.cat === s.ostCat);
    if (s.ostCat === this.OST_EV && s.ostUnit) all = all.filter(x => x.unit === s.ostUnit);
    const q = (s.dbq || '').trim().toLowerCase(); if (q) all = all.filter(x => (x.title || '').toLowerCase().includes(q));
    return all;
  }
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
  }
  ostStop() { this._playerStop(); }

  OST_CAT = { 'ユニット総合': '團體綜合', 'バチャシン': 'VIRTUAL SINGER', 'レオニ': 'Leo/need', 'モモジャン': 'MORE MORE JUMP！', 'ビビバス': 'Vivid BAD SQUAD', 'ワンダショ': 'Wonderlands×Showtime', 'ニーゴ': '25時、Nightcord見。', 'ゲーム内': '遊戲內', 'マイセカイ': 'MySekai', 'シナリオ': '劇情', 'ライブ': 'Live', 'バーチャルライブ': '虛擬 Live', 'ガチャ': '卡池', 'その他': '其他', 'コラボ': '聯動' };
  dbDate(ms, withTime) {
    if (!ms) return '';
    const d = new Date(ms), z = n => String(n).padStart(2, '0');
    return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + (withTime ? ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) : '');
  }
  charShort(cid) {
    if (!this._charShort) {
      this._charShort = {};
      Object.keys(this.CHARA_ID || {}).forEach(k => { const v = this.CHARA_ID[k]; if (!this._charShort[v] || k.length < this._charShort[v].length) this._charShort[v] = k; });
    }
    return this._charShort[cid] || '';
  }
  /* 圖鑑類分頁的畫面資料：只算目前這一頁的，其他頁回空物件，renderVals 不會因為多七頁而變慢。
     每頁的流程都一樣：拿快取 → 套篩選 → 套搜尋 → 只切前 dbN 筆 → 詳情視窗（dbPick）從同一份資料組出來。 */
  /* 家具縮圖：牆壁／地板是貼圖而不是模型，縮圖放在 surface_appearance 底下 */
  fixImg(r) {
    return r[2] === 7 ? this.ASSET + '/mysekai/thumbnail/surface_appearance/' + r[6] + '/tex_' + r[6] + '_wall_appearance_1.png'
      : r[2] === 8 ? this.ASSET + '/mysekai/thumbnail/surface_appearance/' + r[6] + '/tex_' + r[6] + '_floor_appearance_1.png'
      : this.ASSET + '/mysekai/thumbnail/fixture/' + r[6] + '_1.webp';   // 同路徑有 webp（3 KB）與 png（19 KB），實測 2026-09-17
  }
  /* 家具詳情視窗的資料：家具圖鑑與豆森對話共用 */
  fixDetail(d, r) {
    const tagName = id => (d.tags[id] ? d.tags[id][0] : '');
    const genreOf = id => (d.genres.find(g => g[0] === id) || [])[1] || '';
    const subOf = id => (d.subs.find(g => g[0] === id) || [])[1] || '';
    const SITE = { any: '室內外皆可放', room: '只能放室內', home: '只能放室外' };
    return { related: [{ n: '會觸發的角色對話', p: 'mstalk', patch: { mstView: 'fix', dbq: r[1] } }],
      title: r[1], sub: genreOf(r[2]) + (subOf(r[3]) ? ' › ' + subOf(r[3]) : '') + ' · #' + r[0], img: this.fixImg(r), imgRatio: '1/1', wide: false,
      chips: r[4].map(tagName).filter(Boolean).map(n => ({ n, bg: 'var(--text-3)' })).concat([{ n: '尺寸 ' + r[5].join('×'), bg: 'var(--accent-deep)' }, { n: SITE[r[11]] || r[11], bg: 'var(--accent-deep)' }]).concat(r[13] ? [{ n: '生日派對家具', bg: '#e0508a' }] : []).concat(r[14] ? [{ n: '不用持有藍圖也能做', bg: '#2e7d32' }] : []),
      rows: [], text: r[8] || '', colors: (r[9] || []).map(c => ({ c })),
      list: r[10].map(x => { const m = d.mats[x[0]] || ['素材 #' + x[0], '', '']; return { id: x[0], name: m[0], sub: '×' + x[1], img: m[1] ? this.ASSET + '/mysekai/thumbnail/material/' + m[1] + '.webp' : '', hasImg: !!m[1] }; }),
      listTitle: r[10].length ? '製作所需素材' : (r[12] ? '' : '無法自行製作（活動、任務或商店取得）'), listGrid: false };
  }
  dbVals(s) {
    const p = s.page;
    if (!this.DB_PAGES.includes(p)) return {};
    const q = this.normSong(s.dbq || '');
    const hit = (...f) => !q || this.normSong(f.join(' ')).includes(q);
    const chip = (on, c) => ({ bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
    const busy = s.dbLoad === this.DB_KEY[p];
    const PH = { cards: '搜尋卡名、角色、技能名…', story: '搜尋劇情標題、活動、角色…', chars: '搜尋角色名、假名、英文…', fixtures: '搜尋家具名、標籤、說明…', costumes: '搜尋服裝名、設計者、卡名…', exchanges: '搜尋兌換所名、獎勵（卡名、素材名）…', mstalk: '搜尋角色、家具名、條件…', materials: '搜尋素材名、說明…', comics: '搜尋漫畫標題…', ost: '搜尋曲名…', lives: '搜尋 Live 名稱、歌單曲名…', news: '搜尋公告標題…' };
    const out = { dbShowSearch: true, dbq: s.dbq, dbPlaceholder: PH[p] || '搜尋…', dbBusy: busy, dbHasErr: !!s.dbErr, dbErrMsg: s.dbErr, dbMore: false, dbMoreLabel: '', dbEmpty: false, dbCount: busy ? '載入中…' : '' };
    let view = null;
    const page = (all, per) => {
      const n = Math.min(all.length, s.dbN || per || 48);
      out.dbCount = all.length ? ('共 ' + this.n(all.length) + ' 項' + (n < all.length ? '，顯示前 ' + this.n(n) + ' 項' : '')) : (busy ? '載入中…' : '沒有符合的項目');
      out.dbMore = n < all.length; out.dbMoreLabel = '顯示更多（' + this.n(n) + ' / ' + this.n(all.length) + '）';
      out.dbEmpty = !busy && !s.dbErr && all.length === 0;
      return all.slice(0, n);
    };
    const pick = kind => (s.dbPick && s.dbPick.kind === kind) ? s.dbPick.id : null;

    if (p === 'cards') {
      const X = s.cardX, cards = s.rateCards || [], chars = s.rateChars || [];
      const ATTR = [['cool', '帥氣', this.txt('#4d8ef5')], ['happy', '快樂', this.txt('#ffaa1c')], ['mysterious', '神秘', this.txt('#9d62d8')], ['cute', '可愛', this.txt('#ff6ba0')], ['pure', '純真', this.txt('#7fcf3f')]];   // 順序照 cards-index 的 ATTRS；文字安全色
      const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
      const charOf = id => chars.find(c => c[0] === id) || [id, '#' + id, 5];
      let all = cards.filter(r => r[8]);
      if (s.cdUnit) all = all.filter(r => this.UNIT_OF[charOf(r[1])[2]] === s.cdUnit);
      if (s.cdChar) all = all.filter(r => r[1] === s.cdChar);
      if (s.cdAttr >= 0) all = all.filter(r => r[3] === s.cdAttr);
      if (s.cdRar) all = all.filter(r => r[2] === s.cdRar);
      if (s.cdSup >= 0) all = all.filter(r => r[4] === s.cdSup);
      const rel = id => (X && X.extra[id] ? X.extra[id][1] : 0);
      // 查詢語法：認得出的字當篩選，剩下的才是卡名關鍵字
      const pq = this.parseCardQuery(s.dbq || '');
      if (pq.unit) all = all.filter(r => this.UNIT_OF[charOf(r[1])[2]] === pq.unit || (r[5] >= 0 && this.UNIT_OF[r[5]] === pq.unit));
      if (pq.chars.length) all = all.filter(r => pq.chars.includes(r[1]));
      if (pq.attr != null) all = all.filter(r => r[3] === pq.attr);
      if (pq.rar) all = all.filter(r => r[2] === pq.rar);
      if (pq.sup) all = all.filter(r => pq.sup.includes(r[4]));
      if (pq.year) all = all.filter(r => rel(r[0]) && new Date(rel(r[0]) * 1000).getFullYear() === pq.year);
      const q2 = pq.rest.join(' ').trim().toLowerCase();
      if (q2) all = all.filter(r => [r[7], charOf(r[1])[1], (X && X.extra[r[0]] ? X.extra[r[0]][9] : '')].some(v => String(v || '').toLowerCase().includes(q2)));
      out.cdQueryHint = pq.tags.length ? '已依關鍵字套用：' + pq.tags.join(' · ') + (q2 ? '，並搜尋「' + q2 + '」' : '') : '';
      /* 綜合力：滿等的表演＋技巧＋體力，★3／★4 再加特訓加成（卡片詳情的「滿等綜合力（特訓後）」同一個數字）。詳細資料還沒載到時是 0，排在後面 */
      const pow = id => { const e = X && X.extra[id]; return e ? e[2] + e[3] + e[4] + e[5] + e[6] + e[7] : 0; };
      const byPow = s.cdSort === 'pow' || s.cdSort === 'powA', bySk = s.cdSort === 'sk' || s.cdSort === 'skA';
      const sk = id => { const e = X && X.extra[id]; return e ? Math.max(this.skillMax(X.skills[e[0]]), e[10] ? this.skillMax(X.skills[e[10]]) : 0) : 0; };   // Bloom Fes 算特訓後的技能
      all = all.slice().sort((a, b) => s.cdSort === 'old' ? ((rel(a[0]) - rel(b[0])) || (a[0] - b[0])) : s.cdSort === 'id' ? (a[0] - b[0])
        : s.cdSort === 'pow' ? ((pow(b[0]) - pow(a[0])) || (b[0] - a[0])) : s.cdSort === 'powA' ? (((pow(a[0]) || 1e9) - (pow(b[0]) || 1e9)) || (a[0] - b[0]))
        : s.cdSort === 'sk' ? ((sk(b[0]) - sk(a[0])) || (pow(b[0]) - pow(a[0])) || (b[0] - a[0])) : s.cdSort === 'skA' ? (((sk(a[0]) || 1e9) - (sk(b[0]) || 1e9)) || (a[0] - b[0]))
        : ((rel(b[0]) - rel(a[0])) || (b[0] - a[0])));
      out.cdUnitChips = [{ v: '', n: '全部團體' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n }))).map(c => Object.assign(c, chip(s.cdUnit === c.v, c.v ? this.UNITS[c.v].c : '')));
      out.cdCharChips = chars.filter(c => !s.cdUnit || this.UNIT_OF[c[2]] === s.cdUnit).map(c => Object.assign({ v: c[0], n: this.charShort(c[0]) || c[1] }, chip(s.cdChar === c[0], this.CHARA_COLOR[c[0]])));
      out.cdAttrChips = [{ v: -1, n: '全屬性' }].concat(ATTR.map((a, i) => ({ v: i, n: a[1] }))).map(c => Object.assign(c, chip(s.cdAttr === c.v, c.v >= 0 ? ATTR[c.v][2] : '')));
      out.cdRarChips = [{ v: 0, n: '全稀有度' }].concat(this.RARITY.map(r => ({ v: r[0], n: r[1] }))).map(c => Object.assign(c, chip(s.cdRar === c.v)));
      out.cdSupChips = [{ v: -1, n: '全部來源' }].concat(this.SUPPLYN.map((n, i) => ({ v: i, n }))).map(c => Object.assign(c, chip(s.cdSup === c.v, 'var(--accent-deep)')));
      out.cdSortChips = [['new', '最新優先'], ['old', '最舊優先'], ['id', '依編號'], ['pow', '綜合力高→低'], ['powA', '綜合力低→高'], ['sk', '技能效果高→低'], ['skA', '技能效果低→高']].map(x => Object.assign({ v: x[0], n: x[1] }, chip((s.cdSort || 'new') === x[0], 'var(--accent-deep)')));
      this._dbNav = { kind: 'card', ids: all.map(r => r[0]) };
      out.cdRows = page(all, 48).map(r => ({ id: r[0], name: r[7], img: this.cardImg(r[8], r[2]), sub: charOf(r[1])[1] + (byPow && pow(r[0]) ? ' · ' + this.n(pow(r[0])) : '') + (bySk && sk(r[0]) ? ' · 技能最高 ' + sk(r[0]) + '%' : ''), rar: RAR[r[2]] || '', attr: ATTR[r[3]] ? ATTR[r[3]][1] : '', attrBg: ATTR[r[3]] ? ATTR[r[3]][2] : '#888', attrFg: this.fgOn(ATTR[r[3]] ? ATTR[r[3]][2] : '#888'), color: this.CHARA_COLOR[r[1]] || '#888' }));
      const r = pick('card') != null ? cards.find(x => x[0] === pick('card')) : null;
      if (r) {
        const ex = (X && X.extra[r[0]]) || null, ch = charOf(r[1]);
        const tot = ex ? ex[2] + ex[3] + ex[4] : 0, bonus = ex ? ex[5] + ex[6] + ex[7] : 0;
        const skill = ex && X.skills[ex[0]] ? X.skills[ex[0]] : null;
        const su = r[5] >= 0 ? this.UNITS[this.UNIT_OF[r[5]]] : null;
        // 相關：同角色且與釋出日相近（±3 天）的卡池、卡片劇情、角色圖鑑
        const relMs = ex && ex[1] ? ex[1] * 1000 : 0, cs = this.charShort(r[1]);
        const relG = (s.gachas || []).filter(g => { const a = this.pd(g.s); return relMs && a && cs && String(g.ch || '').includes(cs) && Math.abs(a.getTime() - relMs) <= 3 * 864e5; }).slice(0, 2);
        // 這張卡出現在哪期活動（活動卡清單）、附帶哪套服裝（服裝圖鑑）：資料載到了才列
        const EI = s.evInfo && s.evInfo.ev ? s.evInfo.ev.filter(e => (e[13] || []).some(c => (Array.isArray(c) ? c[0] : c) === r[0])).slice(0, 2) : [];
        const COS = s.costumes ? s.costumes.rows.filter(c => c[9].includes(r[0])).slice(0, 3) : [];
        const related = relG.map(g => ({ n: '卡池：' + g.n, p: 'gacha', patch: { gq: g.n, gp: 1, gt: '' } }))
          .concat(EI.map(e => ({ n: '活動：' + e[1], p: 'evinfo', patch: { eiId: e[0] } })))
          .concat(COS.map(c => ({ n: '服裝：' + c[1], p: 'costumes', patch: { dbPick: { kind: 'cos', id: c[0] } } })))
          .concat([{ n: '卡片劇情', p: 'story', patch: { stTab: 'card', stChar: r[1], dbq: r[7] } }, { n: '角色：' + ch[1], p: 'chars', patch: { dbPick: { kind: 'char', id: r[1] } } }]);
        view = { related, title: r[7], sub: ch[1] + ' · ' + (RAR[r[2]] || '') + ' · #' + r[0], img: this.cardImg(r[8], r[2]), imgRatio: '1/1', wide: true,
          chips: [{ n: ATTR[r[3]] ? ATTR[r[3]][1] : '', bg: ATTR[r[3]] ? ATTR[r[3]][2] : '#888' }, { n: this.SUPPLYN[r[4]] || '', bg: 'var(--accent-deep)' }, { n: r[6] ? '卡池可得' : '非卡池（活動報酬等）', bg: 'var(--text-3)' }].concat(su ? [{ n: '支援團 ' + su.n, bg: su.c }] : []).concat(r[10] === 1 ? [{ n: '取得即特訓後', bg: '#c2185b' }] : []).filter(x => x.n),
          rows: ex ? [['釋出日', ex[1] ? this.dbDate(ex[1] * 1000) : ''],
            ['滿等綜合力', this.n(tot) + (bonus ? '（特訓後 ' + this.n(tot + bonus) + '）' : '')],
            ['表演／技巧／體力', this.n(ex[2]) + ' / ' + this.n(ex[3]) + ' / ' + this.n(ex[4]) + (bonus ? '（特訓 +' + ex[5] + ' / +' + ex[6] + ' / +' + ex[7] + '）' : '')],
            ['技能', ex[9] || ''], ['技能 Lv1', skill ? this.skillText(skill, 1, ch[1]) : ''], ['技能 Lv2', skill ? this.skillText(skill, 2, ch[1]) : ''],
            ['技能 Lv3', skill ? this.skillText(skill, 3, ch[1]) : ''], ['技能 Lv4', skill ? this.skillText(skill, 4, ch[1]) : ''],
            ...(ex[10] && X.skills[ex[10]] ? [['特訓後技能', ex[11] || ''], ['特訓後 Lv1', this.skillText(X.skills[ex[10]], 1, ch[1])], ['特訓後 Lv4', this.skillText(X.skills[ex[10]], 4, ch[1])]] : []),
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
      Object.assign(out, { stEventRows: [], stEpRows: [], stCardRows: [], stTalkRows: [], stSelfRows: [], stCharChips: [], stAreaChips: [], stHasBack: false, stBackLabel: '', stOutline: '', rdLines: [], rdTitle: '', rdSub: '', rdKind: '', rdBusy: false, rdErr: '', rdHasErr: false, rdCount: '' });
      const TABS = [['event', '活動劇情'], ['unit', '主線劇情'], ['card', '卡片劇情'], ['talk', '區域對話'], ['self', '個人劇情'], ['special', '特別劇情']];
      out.stTabs = TABS.map(t => Object.assign({ v: t[0], n: t[1] }, chip(s.stTab === t[0])));
      out.rdOpen = !!rd; out.rdClosed = !rd; out.dbShowSearch = !rd && s.stTab !== 'self';
      ['event', 'unit', 'card', 'talk', 'self', 'special'].forEach(k => { out['stIs' + k[0].toUpperCase() + k.slice(1)] = !rd && s.stTab === k; });
      if (rd) {
        out.rdTitle = rd.title; out.rdSub = rd.sub; out.rdKind = this.ST_KIND[rd.kind] || '';
        out.rdBusy = !rd.lines && !rd.err; out.rdErr = rd.err; out.rdHasErr = !!rd.err;
        out.rdLines = (rd.lines || []).map((l, i) => ({ i, isTalk: l.t === 'talk', isBg: l.t === 'bg', isTelop: l.t === 'telop', name: l.name || '', body: l.body || '', color: l.color || '', img: l.img || '', text: l.text || '',
          hasVoice: !!l.voice, on: s.rdVoice === i, vbg: s.rdVoice === i ? 'var(--cta)' : 'var(--card-2)', vfg: s.rdVoice === i ? '#fff' : 'var(--text-2)', icon: s.rdVoice === i ? '❚❚' : '▶' }));
        out.rdCount = rd.lines ? rd.lines.filter(l => l.t === 'talk').length + ' 句對話' : '';
        out.dbCount = ''; out.dbMore = false; out.dbEmpty = false;
      } else if (d) {
        const chars = s.rateChars || [];
        if (s.stTab === 'event') {
          if (!s.stEvent) {
            const all = d.events.filter(e => hit(e[1], e[3]));
            out.stEventRows = page(all, 30).map(e => ({ id: e[0], name: e[1] || ('活動 #' + e[0]), outline: e[3], n: e[4].length + ' 話', img: this.ASSET + '/event/' + e[2].replace(/_story$/, '') + '/logo/logo.webp' }));
            out.stHasBack = false;
          } else {
            const e = d.events.find(x => x[0] === s.stEvent);
            out.stHasBack = true; out.stBackLabel = e ? e[1] : '';
            out.stOutline = e ? e[3] : '';
            out.stEpRows = e ? e[4].map(ep => ({ label: '第 ' + ep[0] + ' 話', title: ep[1], kind: 'event', sid: ep[2], abn: e[2], sub: e[1] + ' 第 ' + ep[0] + ' 話' })) : [];
            out.dbCount = e ? e[4].length + ' 話' : ''; out.dbMore = false; out.dbEmpty = !e;
          }
        }
        if (s.stTab === 'unit') {
          const rows = [];
          d.units.forEach(u => { const key = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' }[u[0]] || 'vs';
            u[1].forEach(c => c[3].forEach(ep => rows.push({ unit: this.UNITS[key].n, color: this.UNITS[key].c, label: ep[0], title: ep[1], kind: 'unit', sid: ep[2], abn: c[1], sub: this.UNITS[key].n + ' ' + ep[0] }))); });
          const all = rows.filter(r => hit(r.title, r.unit, r.label));
          out.stEpRows = page(all, 60);
        }
        if (s.stTab === 'card') {
          out.stCharChips = chars.map(c => Object.assign({ v: c[0], n: this.charShort(c[0]) || c[1] }, chip(s.stChar === c[0], this.CHARA_COLOR[c[0]])));
          const cards = (s.rateCards || []).filter(r => d.cards[r[0]] && (!s.stChar || r[1] === s.stChar) && hit(r[7]));
          const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
          out.stCardRows = page(cards.slice().sort((a, b) => b[0] - a[0]), 40).map(r => ({ id: r[0], name: r[7], sub: (chars.find(c => c[0] === r[1]) || [])[1] + ' · ' + (RAR[r[2]] || ''), img: this.cardImg(r[8], r[2]), abn: r[8],
            parts: d.cards[r[0]].map(pt => ({ label: pt[0] || (pt[2] === 's' ? '後篇' : '前篇'), kind: 'card', sid: pt[1], abn: r[8], title: r[7], sub: (pt[0] || (pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）')) })) }));
        }
        if (s.stTab === 'talk') {
          const used = new Set(d.talks.map(t => t[1]));
          out.stAreaChips = [{ v: 0, n: '全部區域' }].concat(d.areas.filter(a => used.has(a[0])).map(a => ({ v: a[0], n: a[1] }))).map(a => Object.assign(a, chip(s.stArea === a.v)));
          const areaName = id => (d.areas.find(a => a[0] === id) || [])[1] || '';
          const all = d.talks.filter(t => (!s.stArea || t[1] === s.stArea) && (!q || hit(t[2].map(c => this.charName(c)).join(' '), areaName(t[1]))));
          out.stTalkRows = page(all.slice().sort((a, b) => b[0] - a[0]), 40).map(t => ({ id: t[0], chars: t[2].map(c => ({ n: this.charShort(c) || ('#' + c), c: this.CHARA_COLOR[c] || '#8b93ac', fg: this.fgOn(this.CHARA_COLOR[c] || '#8b93ac') })), area: areaName(t[1]), kind: 'talk', sid: t[3] || t[4], sid2: t[4], abn: String(Math.floor(t[0] / 100)), title: t[2].map(c => this.charShort(c) || ('#' + c)).join('・'), sub: areaName(t[1]) + ' · #' + t[0] }));
        }
        if (s.stTab === 'self') {
          out.stSelfRows = chars.filter(c => d.self[c[0]]).map(c => ({ id: c[0], name: c[1], color: this.CHARA_COLOR[c[0]] || '#888', img: this.ASSET + '/character/character_select/chr_tl_' + c[0] + '.webp', kind: 'self', sid: d.self[c[0]], abn: '', title: c[1] + ' 的個人劇情', sub: '個人劇情' }));
          out.dbCount = ''; out.dbMore = false; out.dbEmpty = false;
        }
        if (s.stTab === 'special') {
          const rows = [];
          d.special.forEach(sp => sp[3].forEach(ep => rows.push({ label: (sp[1] || ('特別劇情 #' + sp[0])) + ' · ' + ep[0], title: ep[1], kind: 'special', sid: ep[2], abn: sp[2], sub: sp[1] || ('特別劇情 #' + sp[0]) })));
          out.stEpRows = page(rows.filter(r => hit(r.title, r.label)), 60);
        }
      }
    }

    if (p === 'chars') {
      const d = s.chars;
      const list = d ? d.list.filter(c => hit(c.name, c.ruby, c.en)) : [];
      this._dbNav = { kind: 'char', ids: list.map(c => c.id) };
      out.charUnits = d ? d.units.map(u => ({ key: u.key, name: u.name, color: u.color, tcolor: this.txt(u.color), sentence: u.sentence,
        chars: list.filter(c => c.unit === u.key).map(c => ({ id: c.id, name: c.name, color: c.color, img: this.ASSET + '/character/character_select/chr_tl_' + c.id + '.webp' })) }))
        .filter(u => u.chars.length) : [];
      out.dbCount = d ? ('共 ' + list.length + ' 位角色') : (busy ? '載入中…' : '');
      out.dbEmpty = !!d && list.length === 0;
      const c = d && pick('char') != null ? d.list.find(x => x.id === pick('char')) : null;
      if (c) {
        const u = d.units.find(x => x.key === c.unit) || {}, pr = c.p || {};
        const cards = (s.rateCards || []).filter(r => r[1] === c.id).sort((a, b) => b[0] - a[0]).map(r => ({ id: r[0], name: r[7], sub: (this.RARITY.find(x => x[0] === r[2]) || ['', ''])[1], img: this.cardImg(r[8], r[2]), hasImg: true }));
        view = { related: [{ n: '豆森對話', p: 'mstalk', patch: { mstChar: c.id, mstUnit: '', mstView: 'talk' } }, { n: '卡片劇情', p: 'story', patch: { stTab: 'card', stChar: c.id } }, { n: '相關卡池', p: 'gacha', patch: { gq: c.name, gp: 1, gt: '' } }],
          title: c.name, sub: [c.ruby, c.en].filter(Boolean).join(' · '), img: this.ASSET + '/character/character_select/chr_tl_' + c.id + '.webp', imgRatio: '3/4', wide: true,
          chips: [{ n: u.name || c.unit, bg: u.color || c.color }].concat(c.gender === 'female' ? [{ n: '女', bg: 'var(--text-3)' }] : c.gender === 'male' ? [{ n: '男', bg: 'var(--text-3)' }] : []),
          rows: [['聲優', pr.characterVoice], ['生日', pr.birthday], ['身高', pr.height], ['學校', pr.school], ['年級', pr.schoolYear], ['興趣', pr.hobby], ['特技', pr.specialSkill], ['喜歡的食物', pr.favoriteFood], ['討厭的食物', pr.hatedFood], ['不擅長', pr.weak]].filter(r => r[1]).map(r => ({ l: r[0], v: r[1] })),
          text: pr.introduction || '', list: cards, listTitle: cards.length ? '相關卡片（' + cards.length + '）' : (s.rateLoad ? '卡片載入中…' : ''), listGrid: true, colors: [] };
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
      if (q) all = all.filter(r => hit(r[1], r[8], r[4].map(tagName).join(' ')));
      const img = r => this.fixImg(r);
      const usedG = new Set((d ? d.rows : []).map(r => r[2]));
      out.fixGenreChips = [{ v: 0, n: '全部' }].concat(d ? d.genres.filter(g => g[0] !== 1 && usedG.has(g[0])).map(g => ({ v: g[0], n: g[1] })) : []).map(g => Object.assign(g, chip(s.fixGenre === g.v)));
      const usedS = new Set((d ? d.rows : []).filter(r => !s.fixGenre || r[2] === s.fixGenre).map(r => r[3]));
      out.fixSubChips = (d && s.fixGenre) ? [{ v: 0, n: '全部子分類' }].concat(d.subs.filter(g => g[0] !== 1 && usedS.has(g[0])).map(g => ({ v: g[0], n: g[1] }))).map(g => Object.assign(g, chip(s.fixSub === g.v, 'var(--accent-deep)'))) : [];
      out.fixHasSub = out.fixSubChips.length > 1;
      out.fixCharChips = charTags.map(t => Object.assign({ v: t.id, n: this.charShort(t.cid) || t.name }, chip(s.fixChar === t.id, this.CHARA_COLOR[t.cid])));
      this._dbNav = { kind: 'fix', ids: all.map(r => r[0]) };
      // 牆壁／地板這類貼圖沒有格數，尺寸全 0 就不顯示
      out.fixRows = page(all, 48).map(r => ({ id: r[0], name: r[1], img: img(r), sub: (subOf(r[3]) || genreOf(r[2]) || '') + (r[5].some(v => v > 0) ? ' · ' + r[5][0] + '×' + r[5][1] + '×' + r[5][2] : '') }));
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
      out.mstUnitChips = [{ v: '', n: '全部團體' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n }))).map(c => Object.assign(c, chip(s.mstUnit === c.v, c.v ? this.UNITS[c.v].c : '')));
      const charIds = s.mstUnit ? UNIT_CHARS[s.mstUnit] : [].concat.apply([], this.UNIT_OF.map(u => UNIT_CHARS[u]));
      out.mstCharChips = [{ v: 0, n: '全部角色' }].concat(charIds.map(c => ({ v: c, n: this.charShort(c) || ('#' + c) }))).map(c => Object.assign(c, chip(s.mstChar === c.v, c.v ? this.CHARA_COLOR[c.v] : '')));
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
          return { id: r[0], done: dn, mark: dn ? '✓' : '', chars: r[1].map(charChip), names: r[1].map(c => this.charShort(c) || ('#' + c)).join('・'),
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
      const TYPES = [['', '全部'], ['common', '碎片與寶石'], ['master_lesson', '專精課程'], ['music', '樂曲'], ['character_rank_exp_ticket', '角色經驗'], ['card_ticket', '卡片券'], ['web_ticket', '網頁券'], ['vocal_card_ticket', '歌唱券'], ['mysekai', 'MySekai'], ['other', '其他']];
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
      out.matRows = page(all, 60).map(x => ({ id: x.id, name: x.name, img: x.img, sub: x.type === 'mysekai' ? ('MySekai ' + (RAR[x.rarity] || '')) : label(x) }));
      const x = d && pick('mat') != null ? d.find(y => y.id === pick('mat')) : null;
      if (x) view = { title: x.name, sub: x.type === 'mysekai' ? 'MySekai 素材' + (x.rarity ? ' · ' + RAR[x.rarity] : '') : label(x), img: x.img, imgRatio: '1/1', wide: false, chips: [], rows: [], text: x.desc, list: [], listTitle: '', colors: [] };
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
      const curAbn = this._cur && this._cur.abn, playing = s.playAbn;
      out.ostRows = page(all, 200).map(x => { const on = curAbn === x.abn && s.playerOn; return { id: x.id, title: x.title, sub: catName(x.cat) + (x.unit ? ' · ' + (uName[x.unit] || '') : ''), url: x.url, cover: x.jkt,
        bg: on ? 'color-mix(in oklab,var(--accent) 14%,var(--card))' : 'transparent', icon: on && playing === x.abn ? '❚❚' : '▶' }; });
      out.ostNow = ''; out.ostHasNow = false;
    }

    if (p === 'lives') {
      const d = s.lives, now = Date.now();
      const TY = { normal: ['一般', '#5ec9f2'], cheerful_carnival: ['歡樂嘉年華', '#ffb86b'], virtual_message: ['虛擬留言', '#c39df2'], beginner: ['新手', '#8bc34a'], streaming: ['直播', '#ff9db4'], archive: ['回顧', '#9aa9ff'], connect_live: ['連線 Live', '#ff8fb0'] };
      const stat = x => x.s > now ? 'up' : (x.e && x.e < now) ? 'end' : 'on';
      const ST = { on: ['進行中', '#3ec49a'], up: ['即將開始', '#e0a800'], end: ['已結束', '#8b93ac'] };
      let all = d || [];
      // 6.0 起同一組的 Live（五週年特別留言 26 場）合併成一列，id 用負的群組 id；搜尋時仍逐場找
      const G = this._liveGroups || [];
      if (G.length && !q) {
        const byG = {}; all.forEach(x => { if (x.g) (byG[x.g] = byG[x.g] || []).push(x); });
        all = all.filter(x => !x.g).concat(G.filter(g => byG[g[0]]).map(g => { const ms = byG[g[0]]; return { id: -g[0], grp: g[0], ty: ms[0].ty, n: g[1] + '（' + ms.length + ' 場）', abn: ms[0].abn, s: g[2] || Math.min.apply(null, ms.map(x => x.s)), e: g[3] || Math.max.apply(null, ms.map(x => x.e)), sch: null, set: [], ch: [...new Set([].concat.apply([], ms.map(x => x.ch)))], members: ms }; }));
        all.sort((a, b) => ((b.s || 0) - (a.s || 0)) || (b.id - a.id));
      }
      if (s.liveType) all = all.filter(x => x.ty === s.liveType);
      if (s.liveStat) all = all.filter(x => stat(x) === s.liveStat);
      if (q) all = all.filter(x => hit(x.n, x.set.map(y => y[1]).join(' ')));
      const usedT = new Set((d || []).map(x => x.ty));
      out.liveTypeChips = [{ v: '', n: '全部' }].concat(Object.keys(TY).filter(k => usedT.has(k)).map(k => ({ v: k, n: TY[k][0] }))).map(c => Object.assign(c, chip(s.liveType === c.v)));
      out.liveStatChips = [{ v: '', n: '全部時間' }, { v: 'on', n: '進行中' }, { v: 'up', n: '即將開始' }, { v: 'end', n: '已結束' }].map(c => Object.assign(c, chip(s.liveStat === c.v, 'var(--accent-deep)')));
      const banner = x => this.ASSET + '/virtual_live/select/banner/' + x.abn + '/' + x.abn + '.webp';
      this._dbNav = { kind: 'live', ids: all.map(x => x.id) };
      out.liveRows = page(all, 24).map(x => ({ id: x.id, name: x.n, img: banner(x), type: (TY[x.ty] || [x.ty])[0], typeBg: (TY[x.ty] || ['', '#888'])[1], typeFg: this.fgOn((TY[x.ty] || ['', '#888'])[1]),
        stat: ST[stat(x)][0], statBg: ST[stat(x)][1], statFg: this.fgOn(ST[stat(x)][1]), period: this.dbDate(x.s) + ' ～ ' + this.dbDate(x.e),
        meta: [x.sch ? x.sch[2].length + ' 場' : '', x.set.length ? x.set.length + ' 首' : '', x.ch.length ? x.ch.map(c => this.charShort(c)).filter(Boolean).slice(0, 6).join('・') : ''].filter(Boolean).join(' · ') }));
      const pk = pick('live');
      const x = d && pk != null ? (pk < 0 ? all.find(y => y.id === pk) : d.find(y => y.id === pk)) : null;
      if (x && x.members) {
        view = { title: x.n, sub: this.dbDate(x.s, true) + ' ～ ' + this.dbDate(x.e, true), img: banner(x), imgRatio: '16/7', wide: true,
          chips: [{ n: (TY[x.ty] || [x.ty])[0], bg: (TY[x.ty] || ['', '#888'])[1] }, { n: ST[stat(x)][0], bg: ST[stat(x)][1] }],
          rows: [['場次', x.members.length + ' 場'], ['期間', this.dbDate(x.s, true) + ' ～ ' + this.dbDate(x.e, true)]], text: '',
          list: x.members.map(m => ({ id: m.id, name: m.n, sub: this.dbDate(m.s) + (m.ch.length ? ' · ' + m.ch.map(c => this.charShort(c)).filter(Boolean).join('・') : ''), img: banner(m), hasImg: true })),
          listTitle: '各場（' + x.members.length + '）', listGrid: false, colors: [] };
      } else if (x) {
        const sched = x.sch ? x.sch[2].map(o => x.sch[0] + o * 60000) : [];
        const next = sched.find(t => t + (x.sch ? x.sch[1] : 0) * 60000 > now);
        view = { title: x.n, sub: this.dbDate(x.s, true) + ' ～ ' + this.dbDate(x.e, true), img: banner(x), imgRatio: '16/7', wide: true,
          chips: [{ n: (TY[x.ty] || [x.ty])[0], bg: (TY[x.ty] || ['', '#888'])[1] }, { n: ST[stat(x)][0], bg: ST[stat(x)][1] }].concat(x.ch.map(c => ({ n: this.charShort(c) || ('#' + c), bg: this.CHARA_COLOR[c] || 'var(--text-3)' }))),
          rows: [['場次', sched.length ? sched.length + ' 場，每場 ' + x.sch[1] + ' 分鐘' : '—'], ['首場', sched.length ? this.dbDate(sched[0], true) : ''], ['末場', sched.length ? this.dbDate(sched[sched.length - 1], true) : ''], ['下一場', next ? this.dbDate(next, true) : '']].filter(r => r[1]).map(r => ({ l: r[0], v: r[1] })),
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
      out.newsStatChips = [{ v: '', n: '全部時間' }, { v: 'on', n: '進行中' }, { v: 'end', n: '已結束' }].map(c => Object.assign(c, chip(s.newsStat === c.v, 'var(--accent-deep)')));
      out.newsRows = page(all, 40).map(x => ({ id: x.id, title: x.title, tag: (TAG[x.tag] || [x.tag])[0], tagBg: (TAG[x.tag] || ['', '#888'])[1], tagFg: this.fgOn((TAG[x.tag] || ['', '#888'])[1]),
        date: this.dbDate(x.s), until: (x.e && x.e < 4e12) ? '～ ' + this.dbDate(x.e) : '', url: x.url || '#', dim: stat(x) === 'end' ? '.62' : '1' }));
    }

    // 劇情閱讀器的台詞搜尋：一期活動的各話、或主線列出的各話
    if (p === 'story') {
      const rows = out.stEpRows || [], R = s.stFindRes, ok = !s.rd && rows.length > 0 && (s.stTab === 'event' ? !!s.stEvent : s.stTab === 'unit');
      this._stFindRows = rows;
      Object.assign(out, { stCanFind: ok, stFindQ: s.stFindQ || '', stFindLabel: '在這 ' + Math.min(rows.length, 60) + ' 話裡找台詞', stFindBusy: s.stFindBusy || '',
        stFindHas: !!(R && ok), stFindSum: R ? (R.total ? '找到 ' + R.total + ' 句有「' + R.q + '」' + (R.total > 200 ? '（只列前 200 句）' : '') : '這幾話沒有「' + R.q + '」') + (R.more ? '；只搜了前 60 話' : '') : '',
        stFindHits: R ? R.hits.map(h => ({ kind: h.row.kind, sid: h.row.sid, abn: h.row.abn, title: h.row.title, sub: h.row.sub, label: h.row.label, name: h.name, body: h.body.length > 120 ? h.body.slice(0, 120) + '…' : h.body })) : [] });
    }
    // 有非預設的篩選就給「清除篩選」（搜尋字串與排序不算）
    const fk = (this.URL_KEYS[p] || []).filter(k => k !== 'dbq' && k !== 'cdSort' && k !== 'stTab');
    out.dbFiltered = fk.some(k => String(s[k] == null ? '' : s[k]) !== String((this._urlDefaults || {})[k] == null ? '' : this._urlDefaults[k]));
    out.dbPickNav = !!(view && this._dbNav && s.dbPick && this._dbNav.kind === s.dbPick.kind && this._dbNav.ids.length > 1);
    out.dbPickPos = out.dbPickNav ? (this._dbNav.ids.indexOf(s.dbPick.id) + 1) + ' / ' + this._dbNav.ids.length : '';
    out.dbPickOpen = !!view;
    view = view || { title: '', sub: '', img: '', imgRatio: '1/1', wide: false, chips: [], rows: [], text: '', list: [], listTitle: '', colors: [] };
    view.chips = (view.chips || []).map(c => Object.assign({ fg: this.fgOn(c.bg) }, c));
    view.related = (view.related || []).map(r => Object.assign({ patchJson: JSON.stringify(r.patch || {}) }, r));
    out.dbPickHasRelated = view.related.length > 0;
    out.dbPickView = view;
    const FAV_PAGE = { card: 'cards', char: 'chars', cos: 'costumes', fix: 'fixtures', mat: 'materials', comic: 'comics', live: 'lives' };
    const pk = s.dbPick || {};
    Object.assign(out, this.favOut('dbPick', pk.kind || '', pk.id != null ? pk.id : null, view.title, FAV_PAGE[pk.kind] || s.page, pk.kind ? { dbPick: { kind: pk.kind, id: pk.id } } : null));
    out.dbPickW = view.wide ? '680px' : '440px';
    out.dbPickHasImg = !!view.img; out.dbPickHasChips = view.chips.length > 0; out.dbPickHasRows = view.rows.length > 0;
    out.dbPickHasText = !!view.text; out.dbPickHasList = view.list.length > 0 || !!view.listTitle; out.dbPickHasColors = (view.colors || []).length > 0;
    out.dbPickHasLink = !!view.link; out.dbPickLink = view.link || '#'; out.dbPickLinkLabel = view.linkLabel || '';
    out.dbPickListGrid = !!view.listGrid; out.dbPickListRows = !view.listGrid;
    out.dbPickHasLv = !!view.lv; out.dbPickLv = view.lv || { max: 1, cur: 1, label: '', perf: '', tech: '', stam: '', total: '', trained: '' };
    out.dbPickHasGo = !!view.goTo; out.dbPickGo = view.goTo || ''; out.dbPickGoLabel = view.goLabel || '';
    const BUILT_OF = { lives: 'lives', fixtures: 'fixtures', mstalk: 'mst', story: 'stories' };
    const bd = (s.built || {})[BUILT_OF[p]];
    out.dbBuilt = bd ? '資料 ' + String(bd).slice(5, 10).replace(/^0/, '').replace('-0', '/').replace('-', '/') + ' 更新' : (p === 'news' || p === 'materials' || p === 'chars' || p === 'comics' ? '資料即時' : '');
    out.dbSkel = busy ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => ({ i })) : [];
    return out;
  }

  /* ---------- 小遊戲：猜角色／猜封面 ----------
     兩個遊戲共用一顆引擎（qz）：十題一局，每題看一小塊圖猜答案，三次猜錯或超時算失敗；
     分數 = 1000 × 難度倍率 × 時間係數（越快越高，最低 0.5）× (1 − 0.3 × 猜錯次數)。
     圖用 CSS background 裁切（不進 canvas，不必管 CORS）；極限難度再隨機加濾鏡／翻轉。 */
  QZ_DIFF = { easy: ['簡單', 0.55, 0.8], normal: ['普通', 0.38, 1], hard: ['困難', 0.26, 1.5], extreme: ['極限', 0.17, 2.2] };
  QZ_ROUNDS = 10;
  charUnit(cid) { const c = (this.state.rateChars || []).find(x => x[0] === cid); return c ? this.UNIT_OF[c[2]] : ''; }
  /* eventSkillScoreUpLimits 的一列 → 單張卡技能效果上限（＋N%），沒有資料回 null。
     master 兩期的寫法不同：日服第 180 期 240（含本體 100% 的倍率，＝+140%）、第 218 期 140（技能效果本身，＝+140%）。
     現在的技能最低也有 +100%，「200 以下當倍率」會把每張卡都砍到 +100% 以下，跟官方「一部スコアUPスキル」對不上，所以 200 是分界。 */
  skillCapOf(row) { const v = row ? +row.scoreUpRateLimit : 0; return v ? (v > 200 ? v - 100 : v) : null; }
  charName(cid) { const c = (this.state.rateChars || []).find(x => x[0] === cid); return c ? c[1] : ('#' + cid); }

  /* ===== 豆森生日派對（慶典之花）：流程、露水計算、加成卡與累計獎勵 =====
     資料：tools/build-bday-party.py → data/bday-party(-jp).js（期間、露水與花、加成卡、每朵 pt、累計獎勵箱都從 master 來）。
     露水本身的掉落量（雙葉、一般採集、LIVE）伺服器才知道，頁面上標社群實測。 */
  BP_PT = 100;   // 每個露水的基本 pt（遊戲內顯示；master 沒有這個欄位）
  /* 雙葉（限定採集點）的社群實測（Game8、八神。的 400 輪紀錄，2026）：四區各 7 株共 28 株，一株 2.5 LIVE BONUS、約 42 個露水 */
  BP_SPROUT = { n: 28, dew: 42, lb: 2.5 };
  /* 收集期 3 天的自然回復上限：LIVE BONUS 每 30 分鐘回 1、上限 10，每 5 小時上線清一次＝一天 48、三天 144 */
  BP_NAT_LB = 144;
  BP_AREAS = ['最初的草地', '心願的沙灘', '繽紛的花田', '被遺忘之地'];
  /* 卡片等級的總 EXP（master levels.json 的 card），算「拿滿的練習譜夠升幾級」用 */
  BP_CARD_EXP = [0, 3000, 7000, 12000, 17400, 23200, 29400, 36000, 43000, 50400, 58200, 66400, 75000, 84000, 93400, 103200, 113400, 124000, 135000, 146400, 158200, 170400, 183000, 196000, 209400, 223200, 237400, 252000, 267000, 282400, 298200, 314400, 331000, 348000, 365400, 383200, 401400, 420000, 439000, 458400, 478200, 498400, 519000, 540000, 561400, 583200, 605400, 628000, 651000, 674400, 698200, 722400, 747000, 772000, 797400, 823200, 849400, 876000, 903000, 930400];
  loadBday() {
    if (this.state.bpOwn == null) { let o = {}; try { o = JSON.parse(localStorage.getItem(this.bpKey()) || '{}') || {}; } catch (e) {} this.setState({ bpOwn: o }); }
    return this.dbRun('bday', async () => (await (this.SRV === 'jp' ? import(scData('bday-party-jp.js')) : import(scData('bday-party.js')))).BDAY || null);
  }
  bpKey() { return 'sekai-bp-own' + (this.SRV === 'jp' ? '-jp' : ''); }
  /* 卡片等級總 EXP（master levels.json 的 card，Lv1～60；兩服相同） */
  bpCardExp() { return this.BP_CARD_EXP; }
  /* 文字攻略（給 Discord／LINE 貼）：這一場的日程、策略與常見問題 */
  bpGuideText() {
    const v = this.bpView(this.state); if (!v.bpReady) return '';
    const L = ['【' + v.bpWho + '的豆森生日派對・慶典之花攻略】', v.bpDew + ' → ' + v.bpFl, ''];
    L.push('■ 時程'); v.bpTimes.forEach(t => L.push('・' + t.k + '：' + t.v));
    L.push('', '■ 怎麼拔才不虧'); v.bpRules.forEach(r => L.push('・' + r.k + '：' + r.d));
    L.push('', '■ 日程'); v.bpPlan.forEach(x => L.push('・' + x.t + '　' + x.k + '：' + x.d));
    L.push('', '■ 情形對照：' + v.bpScTitle);
    v.bpScen.forEach(r => L.push('・' + r.bon + '（' + r.n + '）：一朵 ' + r.perFl + ' 個露水；只靠自然回復可開 ' + r.nat + '；只做蛋糕 ' + r.cake + ' LIVE BONUS；做齊家具 ' + r.fxLb + ' LIVE BONUS（' + r.fxCan + '）；拿滿 ' + v.bpMaxReq + ' 朵 ' + r.mxLb + ' LIVE BONUS（' + r.mxCan + '）'));
    L.push('（' + v.bpScNote + '）');
    if (v.bpHasFx) { L.push('', '■ 生日家具（' + v.bpFxTotal + '）'); v.bpFxRows.forEach(r => L.push('・' + r.name + ' ' + r.costT + '（累計 ' + r.cum + '：' + r.dew + ' 個露水、' + r.lb + ' LIVE BONUS、大罐 ' + r.can + '）')); }
    L.push('', '■ 開滿 ' + v.bpMaxReq + ' 朵的獎勵：LIVE BONUS 飲料 ' + v.bpCanN + ' 罐、' + v.bpExpTk + '（' + v.bpExpN + ' EXP，可把一張卡從 Lv1 升到 ' + v.bpExpLv + '）、' + v.bpSklTk);
    L.push('', '■ 常見問題'); v.bpQa.forEach(x => L.push('Q：' + x.q, 'A：' + x.a, ''));
    L.push('（雙葉掉落量為社群實測；期間、加成與獎勵讀自遊戲 master）', location.origin + '/app.html?page=bdayparty');
    return L.join('\n');
  }
  bpQa() {
    return [
      ['可以一次把露水全部倒完嗎？', '可以。每次慶典之花盛開，雙葉都會重生一大批，2～3 株的露水就夠開一朵，所以雙葉可以當作拔不完：拔 → 倒 → 開花 → 再拔，一次倒完也不會少拿。唯一要等的是：打算抽當年生日卡的話，抽到之前別大量倒（每個露水少 50 pt）。'],
      ['要第一天拔，還是最後一天再拔？', '什麼時候拔都可以，雙葉的數量可以當作無限，真正的上限是體力。但別到最後才卡點拔：想做生日椅子（200 朵）的話，據說要拔一個多小時。'],
      ['雙葉什麼時候重生？', '每次慶典之花盛開（在慶典的庭園倒滿 10,000 pt）都會重生一大批，2～3 株的露水就夠開下一朵，所以拔不完；每天 05:00 與 17:00 一般素材刷新時也會補。收集期（生日前 3 天 00:00 到生日前一天 23:59）過了就不會再長。'],
      ['藍色體力跟黃色體力要怎麼分？', '拔雙葉拿到的活動 PT 比採集一般素材少，所以每天的藍色體力優先拿去拔雙葉，黃色體力留給一般採集。同樣 10 藍色體力＋10 黃色體力：花藍色拔 4 株雙葉、黃色挖 10 個礦，活動 PT 會比黃色拔雙葉、藍色挖礦多。'],
      ['怎麼屯體力，00:00 一開就能大拔？', '收集開始前一天的早上 5 點就開始存。以穗波 10/27 生日為例：24 日 00:00 開始收集露水，就算好在 23 日 05:00 打歌用的體力差 1 就自然回滿；05:00 地圖刷新後進豆森，把打歌用的體力灌進豆森的體力條、不要花，當天自然回復的也都灌進去。24 日 00:00 一到，就有原本一整條＋19 小時自然回復的 38＋早上存進去的 24（日服）可以馬上拔雙葉。打歌用的體力也可以屯到 00:00 收集開始後再打 LIVE，多賺一點露水。'],
      ['00:00 有什麼要做的？', '生日前 3 天與生日當天的 00:00，一般採集區域也會刷新，記得趁機多拿豆森素材。'],
      ['拔一株要多少 LIVE BONUS？給多少露水？', '社群實測：一株 2.5 LIVE BONUS、約 42 個露水（每 1 LIVE BONUS 約 16.8 個）。四區各 7 株共 28 株，一輪約 1,176 個露水、70 LIVE BONUS。一般採集每 1 LIVE BONUS 約 8 個、打 LIVE 約 5 個，所以 LIVE BONUS 只花在雙葉上最划算。'],
      ['開滿 400 朵要多少 LIVE BONUS？', '全用雙葉的話：沒有加成卡 40,000 個露水 ≈ 2,381 LIVE BONUS；有當年生日卡 26,667 個 ≈ 1,588；當年＋往年 4 張 19,048 個 ≈ 1,134。扣掉收集期 3 天的自然回復（最多 144）與獎勵的 55 小罐，大約還要喝 219／139／94 大罐。'],
      ['做完全部生日家具要多少罐子？', '蛋糕 3、花束 10、氣球 20、掛旗 50、椅子 200，全部 283 朵。全用雙葉：沒有加成卡 28,300 個露水 ≈ 1,685 LIVE BONUS；當年生日卡 18,867 個 ≈ 1,124；當年＋往年 4 張 13,477 個 ≈ 803。扣掉自然回復 144 與 283 朵前領到的 38 小罐，大約還要喝 151／95／63 大罐。只做蛋糕開派對的話 8～18 LIVE BONUS 就夠，不用喝罐。'],
      ['不喝罐子能拿多少？', '估算：只靠收集期 3 天 LIVE BONUS 的自然回復（每 5 小時上線一次，共 144），沒有加成卡約 24 朵、當年生日卡約 36 朵、當年＋往年 4 張約 50 朵。玩家實測（沒有生日卡、不喝罐）：非推角體力只拿來打歌、不拔雙葉，大約 13 朵，剛好做蛋糕＋花束；次推只拔雙葉、體力全灌進豆森，勉強 33 朵，剛好做蛋糕＋花束＋氣球。掛旗與椅子就要喝罐。'],
      ['值得拿滿 400 朵嗎？', '推角才建議拿滿（最高階生日稱號在 400 朵）。其他角色做完想要的家具就好：蛋糕 3 朵就能開派對，全部生日家具 283 朵。中間 25、45、70、115、165、225、300 朵是大獎階段（稱號升級＋LIVE BONUS 飲料與練習譜）。'],
      ['拿滿的經驗值夠升滿一張卡嗎？', '不夠。400 朵共練習譜（中級）50 張＝500,000 EXP，可以把一張卡從 Lv1 升到 Lv42。★4 從 Lv1 到 Lv50 要 674,400 EXP（68 張中級），特訓後 50→60 再 256,000（26 張），1→60 共 930,400（94 張）；★3 從 1 到 40 要 458,400（46 張）、特訓後 40→50 再 216,000（22 張）。技能升級譜（中級）5 張＝250 技能 EXP，剛好把一張 ★3 的技能從 Lv1 升到 Lv4（★4 要 10,000、生日卡要 5,000）。'],
      ['加成卡要放在隊伍裡嗎？', '不用，持有就算。當年的新生日卡 +50%、往年的生日卡每張 +15%（台服目前往年最多 4 張、合計 +110%；日服 2026 年起往年 5 張、合計 +125%）；加成算在倒進去的那一刻，所以先抽卡再倒。'],
      ['卡池點數換露水划算嗎？', '一點換 150 個（最多 200 次），點數本來要換卡就別換；換完卡還有剩、又差一點露水才考慮。'],
      ['剩下的露水會怎樣？', '道具說明寫明只能用在當年這場生日活動，截止（生日後 2 天 23:59）之後就沒用了，記得倒完。'],
      ['什麼時候能做家具、開派對？', '活動期間用慶典之花做生日家具（截止後就不能做了）；生日當天起擺上生日蛋糕就能開生日派對。'],
    ].map(([q, a]) => ({ q, a }));
  }
  cardById(id) {
    const rows = this.state.rateCards || [];
    if (this._cbN !== rows.length) { this._cbN = rows.length; this._cb = {}; rows.forEach(c => { this._cb[c[0]] = c; }); }
    return this._cb[id] || null;
  }
  bpView(s) {
    const B = s.bday;
    if (!B || !(B.parties || []).length) return { bpReady: false, bpLoading: !B && !s.dbErr, bpErrOn: !B && !!s.dbErr, bpErr: s.dbErr || '' };
    const now = Date.now(), P = B.parties, AS = this.ASSET, N = B.names || {};
    const nm = k => N[k] || ['', '', 0];
    const cur = P.find(x => x[2] <= now && now <= x[4]) || P.find(x => x[2] > now) || P[P.length - 1];
    const p = P.find(x => String(x[0]) === String(s.bpId)) || cur;
    const [pid, cid, st, bd, en, dewId, flId, per, bonus, totals] = p;
    const dew = nm('material:' + dewId), fl = nm('mysekai_material:' + flId), who = this.charShort(cid) || ('#' + cid);
    const f = ms => this.dbDate(ms, true), md = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
    const left = ms => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); return d ? d + ' 天 ' + h + ' 小時' : h ? h + ' 小時 ' + (m % 60) + ' 分' : (m % 60) + ' 分'; };
    const phase = now < st ? 'soon' : now < bd ? 'collect' : now <= en ? 'pour' : 'over';
    const PH = { soon: ['還沒開始', left(st - now) + '後開始收集露水', '#8b93ac'], collect: ['收集露水中', '距生日當天還有 ' + left(bd - now), '#3ea76a'],
      pour: ['澆灌與做家具中', '距結束還有 ' + left(en - now), '#e0508a'], over: ['已結束', f(en) + ' 結束', '#8b93ac'] }[phase];
    /* 加成卡：沒手動勾過的，照收集率勾選的「持有」帶入 */
    const ownMap = s.bpOwn || {}, owned = this.ownSet ? this.ownSet() : new Set();
    let bonusSum = 0;
    const cards = bonus.map(([id, rate]) => {
      const c = this.cardById(id), on = ownMap[id] != null ? !!ownMap[id] : owned.has(id);
      if (on) bonusSum += rate;
      return { id, rate: '+' + rate + '%', on, onS: on ? '1' : '0', name: c ? c[7] : '#' + id, img: c ? this.cardImg(c[8], c[2]) : '', hasImg: !!c, isNew: rate >= 50,
        bd: on ? 'var(--cta)' : 'var(--border)', bg: on ? 'color-mix(in oklab,var(--cta) 12%,var(--card))' : 'var(--card)' };
    });
    const pt = this.BP_PT * (100 + bonusSum) / 100;
    const dewN = Math.max(0, Math.floor(+s.bpDew || 0)), maxReq = totals.length ? totals[totals.length - 1][0] : 0;
    const goal = Math.max(0, Math.floor(+s.bpGoal || 0)) || maxReq;
    const flowers = Math.floor(dewN * pt / per), rest = dewN * pt - flowers * per;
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
    /* 雙葉與 LIVE BONUS：剩下的露水全部靠雙葉的話要拔幾輪、花多少 LIVE BONUS（不含自然回復與卡池點數兌換） */
    const SP = this.BP_SPROUT, perLb = SP.dew / SP.lb, roundDew = SP.n * SP.dew, roundLb = SP.n * SP.lb;
    const needDew = Math.max(0, dewFor(goal) - dewN), needLb = Math.ceil(needDew / perLb);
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
      return { n, bon: '+' + bon + '%', me, bg: me ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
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
      { t: '收集期間', k: '藍色體力拔雙葉', d: '拔雙葉的活動 PT 比一般採集少：藍色體力優先拿去拔雙葉，黃色體力留給一般採集。什麼時候拔都可以、一次倒完也沒問題，但別拖到最後才卡點拔：想做生日椅子據說要拔一個多小時。' },
      { t: f(bd - 60000), k: '收集截止', d: '之後就拔不到雙葉、也掉不出露水；要用的 LIVE BONUS 在這之前花在雙葉上。' },
      { t: f(bd), k: '生日當天', d: '00:00 一般採集區域再刷新一次，記得拿素材。剩下的露水全部倒完、領累計獎勵、做家具，擺上蛋糕開生日派對。' },
      { t: f(en), k: '截止', d: '澆灌與做家具到這裡為止；沒倒的露水就作廢了。' },
    ];
    /* 練習譜換算：拿到的 EXP 能把一張卡從 Lv1 升到幾級 */
    const lvAt = e => { let lv = 1; const T = this.bpCardExp(); for (let i = 1; i < T.length; i++) if (T[i] <= e) lv = i + 1; return lv; };
    const chips = P.map(x => ({ v: String(x[0]), n: (this.charShort(x[1]) || '#' + x[1]) + ' ' + md(x[3]), on: x === p, cur: x === cur,
      bd: x === p ? 'var(--accent)' : 'var(--border)', bg: x === p ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card)', fg: x === p ? 'var(--accent-deep)' : 'var(--text-2)' }));
    return {
      bpReady: true, bpLoading: false, bpErrOn: false, bpChips: chips,
      bpWho: who, bpColor: this.CHARA_COLOR[cid] || 'var(--accent)', bpSd: this.charaSd(cid), bpPhase: PH[0], bpPhaseSub: PH[1], bpPhaseC: PH[2], bpPhaseFg: this.fgOn(PH[2]),
      bpDew: dew[0] || '露水', bpDewImg: dew[1] ? AS + '/' + dew[1] : '', bpFl: fl[0] || '慶典之花', bpFlImg: fl[1] ? AS + '/' + fl[1] : '',
      bpTimes: [
        { k: '收集露水', v: f(st) + ' ～ ' + f(bd - 60000), fw: phase === 'collect' ? 800 : 600 },
        { k: '生日當天', v: f(bd) + '（收集截止、生日派對開始）', fw: 600 },
        { k: '澆灌與做家具截止', v: f(en), fw: phase === 'pour' ? 800 : 600 },
      ],
      bpPlan: plan, bpScen: scen, bpFxRows: fxRows, bpPerFlowerDew: this.n(perFlowerDew), bpRoundDew: this.n(roundDew), bpRoundLb: roundLb, bpPerLb: perLb.toFixed(1),
      bpExpLv: 'Lv' + lvAt(expN), bpQa: this.bpQa(),
      bpScTitle: '全部用雙葉收集（一輪 28 株＝約 ' + this.n(roundDew) + ' 個露水、' + roundLb + ' LIVE BONUS）',
      bpScNote: '大罐＝LIVE BONUS 飲料（大）回 10：已扣掉收集期 3 天的自然回復（每 30 分鐘 1、上限 10，每 5 小時上線一次共 ' + NAT + '）與該朵數之前領到的獎勵小罐（做齊家具 ' + rewLb(fxAll) + '、拿滿 ' + rewLb(maxReq) + '）。卡池點數換露水另計。',
      bpFxTotal: '做齊 ' + fx.length + ' 件共 ' + this.n(fxAll) + ' 朵：照你勾的 +' + bonusSum + '% 要 ' + this.n(fxC.d) + ' 個露水 ≈ ' + this.n(fxC.lb) + ' LIVE BONUS，扣掉自然回復與獎勵小罐約喝 ' + this.n(fxC.can) + ' 大罐（沒有加成卡 ' + this.n(fxC0.can) + ' 罐、全收 +' + bonMax + '% ' + this.n(fxCm.can) + ' 罐）',
      bpRules: [
        { k: '1. 先抽卡再倒', d: '每個露水的 pt 看「倒進去那一刻」持有的加成卡；當年生日卡（+50%）在生日前 4 天的卡池就抽得到。' },
        { k: '2. 露水靠雙葉', d: '雙葉每 1 LIVE BONUS 約 ' + perLb.toFixed(1) + ' 個露水，一般採集約 8 個、打 LIVE 約 5 個。' },
        { k: '3. 雙葉拔不完', d: '每次慶典之花盛開都會重生一大批；2～3 株的露水就開一朵（現在一朵約 ' + this.n(perFlowerDew) + ' 個露水），數量可以當作無限，一次全倒完也沒問題。' },
        { k: '4. 藍色體力拔雙葉', d: '拔雙葉的活動 PT 比一般採集少：同樣 10 藍色＋10 黃色體力，藍色拔 4 株雙葉、黃色挖 10 個礦，活動 PT 比反過來多。' },
        { k: '5. 00:00 別錯過', d: '生日前 3 天與生日當天的 00:00，一般採集區域也會刷新，趁機多拿豆森素材；打歌用的體力也可以屯到 00:00 再打 LIVE，多賺露水。' },
        { k: '6. 前一天 05:00 開始屯體力', d: '收集前一天 05:00 起，把自然回復的打歌體力灌進豆森的體力條、不要花，00:00 一到就能一口氣拔（做法見常見問題）。' },
        { k: '7. 別到最後才卡點拔', d: '什麼時候拔都可以，但想做生日椅子據說要拔一個多小時；生日前一天 23:59 收集截止，之後拔不到。' },
      ],
      bpPer: this.n(per), bpPt: this.n(pt), bpBonus: '+' + bonusSum + '%', bpPtTitle: '每個露水 ' + this.n(pt) + ' pt（加成 +' + bonusSum + '%）',
      bpStep2: '：區域移動畫面右上角進去，把露水倒給慶典之樹。每個露水 100 pt，持有加成卡再往上加；每滿 ' + this.n(per) + ' pt 開一朵慶典之花，四個區域的雙葉也會重生一大批。',
      bpStep3: '：依開到的慶典之花朵數（2、3、4…' + maxReq + ' 朵）領 LIVE BONUS 飲料、練習譜、技能升級譜、心願碎片、記憶與生日稱號。',
      bpSumTitle: '開到 ' + this.n(goal) + ' 朵的累計獎勵', bpCanV: this.n(canN) + ' 罐', bpCanSub: '共回復 ' + this.n(canLb) + ' LIVE BONUS', bpTitlesV: titles + ' 個',
      bpMaxNote: '拿滿 ' + this.n(maxReq) + ' 朵要 ' + this.n(dewFor(maxReq)) + ' 個露水（照上面勾的加成）；下表綠底是現有露水已經拿得到的階段。',
      bpFxTitle: '全部做完要 ' + this.n(fxSum) + ' 朵（約 ' + this.n(dewFor(fxSum)) + ' 個露水）',
      bpSrc1: '一株約 ' + SP.dew + ' 個，最有效率；每開一朵慶典之花都會重生一大批，數量可以當作無限（每天 05:00／17:00 也會補）', bpCards: cards, bpHasCards: cards.length > 0,
      bpDewIn: s.bpDew || '', bpGoalIn: s.bpGoal || '', bpGoalPh: '目標朵數（預設 ' + maxReq + '）',
      bpCalc: [
        { l: '每個露水', v: this.n(pt) + ' pt' },
        { l: '現有露水可開', v: this.n(flowers) + ' 朵', sub: dewN ? '再 ' + this.n(Math.ceil((per - rest) / pt)) + ' 個露水開下一朵' : '輸入露水數量' },
        { l: '目標 ' + this.n(goal) + ' 朵要', v: this.n(dewFor(goal)) + ' 個', sub: dewN ? (dewN >= dewFor(goal) ? '已經夠了' : '還差 ' + this.n(dewFor(goal) - dewN) + ' 個') : '' },
        { l: '下一個獎勵', v: next ? this.n(next[0]) + ' 朵' : '已全部領完', sub: next && dewN ? '還差 ' + this.n(Math.max(0, dewFor(next[0]) - dewN)) + ' 個露水' : '' },
        { l: '開一朵要的露水', v: this.n(perFlowerDew) + ' 個', sub: '約 ' + (perFlowerDew / SP.dew).toFixed(1) + ' 株雙葉；開花後雙葉重生一大批' },
        { l: '目標還要的 LIVE BONUS', v: this.n(needLb), sub: needLb ? '約 ' + this.n(Math.ceil(needLb / 10)) + ' 大罐、雙葉約 ' + this.n(Math.ceil(needDew / SP.dew)) + ' 株（全用雙葉）' : '已經夠了' },
      ],
      bpGoalN: this.n(goal), bpCanN: this.n(canN), bpCanLb: this.n(canLb), bpCanName: cans.length ? cans.map(x => x.n).join('、') : 'LIVE BONUS 飲料',
      bpCanImg: cans.length ? cans[0].img : '', bpExpN: this.n(expN), bpExpTk: prac.map(x => x.n + ' ×' + this.n(x.q)).join('、') || '—', bpExpImg: prac.length ? prac[0].img : '',
      bpSklN: this.n(sklN), bpSklTk: skl.map(x => x.n + ' ×' + this.n(x.q)).join('、') || '—', bpSklImg: skl.length ? skl[0].img : '',
      bpOthers: others, bpTitles: titles, bpRows: rows, bpRowsN: rows.length,
      bpFx: fx, bpHasFx: fx.length > 0, bpFxSum: this.n(fxSum), bpFxDew: this.n(dewFor(fxSum)), bpMaxDew: this.n(dewFor(maxReq)), bpMaxReq: this.n(maxReq),
    };
  }

  /* ===== 月卡玩偶（原生頁；資料是 sekai-data.js 的 DOLLS，每天由 tools/sync-dolls.py 同步） ===== */
  _chip(v, n, sel) { const on = v === sel; return { v, n, on, bd: on ? 'var(--accent)' : 'var(--border)', bg: on ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card)', fg: on ? 'var(--accent-deep)' : 'var(--text-2)' }; }
  dollsView() {
    const s = this.state, f = s.dollF || 'all', all = s.dolls || [];
    const now = new Date(), cur = now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0');
    const rows = all.filter(d => f === 'all' ? true : f === 'CFES' ? (d.type === 'CFES' || d.type === '初始衣裝') : f === '普限' ? d.type === '普限' : d.round === +f);
    const TYPE = { CFES: ['CFES 彩色祭', this.txt('#9d62d8')], '初始衣裝': ['初始衣裝', this.txt('#4d8ef5')], '普限': ['普通限定', this.txt('#ff6ba0')] };
    const chips = [['all', '全部'], ['CFES', 'CFES'], ['普限', '普限'], ['1', '普限 輪 1'], ['2', '普限 輪 2'], ['3', '普限 輪 3'], ['4', '普限 輪 4']].map(([v, n]) => this._chip(v, n, f));
    return {
      dollChips: chips, dollEmpty: !all.length, dollN: rows.length,
      dollRows: rows.map(d => { const t = TYPE[d.type] || [d.type || '—', '#8b93ac']; const isNow = d.tw === cur; return {
        tw: d.tw, jp: d.jp, now: isNow, type: t[0], typeBg: 'color-mix(in oklab,' + t[1] + ' 16%,transparent)', typeFg: t[1],
        round: d.round ? '輪 ' + d.round : '—', chars: d.chars || '—', bg: isNow ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent' }; })
    };
  }

  /* ===== 玩家查詢（原生頁；HiSekai /user/{id}/profile，各版本欄位名不一，逐一試） ===== */
  /* 活動即時紀錄：Worker 的 /haruki/(jp/)event/live/user/{id}（Haruki 活動追蹤器 details/user）。
     追蹤器只記前百與各段位線上的玩家；分數軌跡約 10～20 秒一筆，ds 裡每一個正數就是一場。 */
  async luTrackLoad(id) {
    this.setState({ luTrLoad: true, luTr: null, luTrErr: '', luTrErrCode: '' });
    try {
      const r = await fetch(this.GAMES_API + '/haruki/' + (this.SRV === 'jp' ? 'jp/' : '') + 'event/live/user/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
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
    const ago = ts => { const m = Math.max(0, Math.round((now - ts) / 60)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分前'; };
    const hm = ts => { const x = new Date(ts * 1000); return String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0'); };
    /* 分數走勢：最近 24 小時（不足就全期），畫成 300×70 的折線 */
    let path = '', area = '';
    { const i0 = Math.max(0, T.findIndex(t => t >= now - 86400)); const tt = T.slice(i0), ss = S.slice(i0);
      if (tt.length > 1) { const x0 = tt[0], x1 = tt[tt.length - 1] || x0 + 1, y0 = ss[0], y1 = ss[ss.length - 1] || y0 + 1;
        const X = t => ((t - x0) / Math.max(1, x1 - x0) * 300).toFixed(1), Y = v => (66 - (v - y0) / Math.max(1, y1 - y0) * 62).toFixed(1);
        path = tt.map((t, i) => (i ? 'L' : 'M') + X(t) + ' ' + Y(ss[i])).join(' '); area = path + ' L300 70 L0 70 Z'; } }
    Object.assign(out, {
      luTr: { ev: evName, rank: cur.rank ? '#' + this.n(cur.rank) : '—', score: this.n(cur.score), name: ud.name || '', word: ud.profileWord || '',
        card: (() => { const c = (s.rateCards || []).find(x => x[0] === +ud.cardId); return c ? this.cardImg(c[8], c[2]) : ''; })(),
        gap: nx && nx.score != null && cur.score != null ? '距離上一名（#' + nx.rank + (nu.name ? ' ' + nu.name : '') + '）還差 ' + this.n(nx.score - cur.score) : '已經是第 1 名',
        h1: h1.length + ' 場・+' + this.n(sum(h1)), h1avg: h1.length ? '平均每場 ' + this.n(sum(h1) / h1.length) : '近一小時沒有打',
        h24: h24.length + ' 場・+' + this.n(sum(h24)), lastGame: games.length ? ago(games[games.length - 1][0]) + '（+' + this.n(games[games.length - 1][1]) + '）' : '還沒有紀錄',
        upd: last ? '追蹤器資料 ' + ago(last) : '',
        path, area, hasChart: !!path,
        recent: games.slice(-12).reverse().map(g => ({ t: hm(g[0]), v: '+' + this.n(g[1]) })) },
      luTrHasRecent: games.length > 0,
    });
    return out;
  }
  async luLookup() {
    const id = String(this.state.luId || '').trim();
    if (!/^\d+$/.test(id)) { this.setState({ luErr: 'Player ID 應為純數字', luData: null }); return; }
    if (this.state.luLoad) return;
    // 最近查過的 5 個 ID（只存這台裝置），輸入框下面當捷徑
    try { const rec = [id].concat((JSON.parse(localStorage.getItem('sekai-lu-recent') || '[]') || []).filter(x => x !== id)).slice(0, 5); localStorage.setItem('sekai-lu-recent', JSON.stringify(rec)); this.setState({ luRecent: rec }); } catch (e) {}
    this.setState({ luTrId: id, luErrCode: '' });
    this.luTrackLoad(id);
    if (this.SRV === 'jp') {   // 日服沒有 HiSekai 那種公開檔案：活動紀錄走追蹤器，個人檔案走 Haruki 工具箱（有公開才有）
      try { localStorage.setItem('sekai-app-pid-jp', id); } catch (e) {}
      this.setState({ luErr: '', luData: null, luProfLoad: true, luProfNote: '' });
      const v = await this.loadJpProfile(id, true);
      if (String(this.state.luTrId) !== id) return;
      if (!v || !v.src) { this.setState({ luProfLoad: false, luProfNote: this.jpProfNote(v, false) }); return; }
      const sum = v.chars.reduce((a, c) => a + c.rank, 0), fa = d => this.n(v.fc[d]) + '／' + this.n(v.ap[d]);
      const stats = [['玩家等級', v.rank ? 'Rank ' + v.rank : null], ['持有卡片', v.own.length ? this.n(v.own.length) + ' 張' : null], ['角色等級合計', sum ? this.n(sum) : null],
        ['MASTER FC／AP', v.hasMusic ? fa('m') : null], ['APPEND FC／AP', v.hasMusic ? fa('a') : null], ['EXPERT FC／AP', v.hasMusic ? fa('e') : null]]
        .filter(x => x[1] != null).map(([l, x]) => ({ l, v: x }));
      this.setState({ luProfLoad: false, luProfNote: this.jpProfNote(v, false), luData: { id, name: v.name || ('玩家 ' + id), word: v.word, twitter: v.twitter, stats, chars: v.chars } });
      return;
    }
    this.setState({ luLoad: true, luErr: '', luData: null });
    try {
      const data = await this.apiFetch('/user/' + id + '/profile');
      const u = data.user || data.userProfile || data.user_data || data.profile || data || {};
      const gd = data.userGamedata || data.user_gamedata || u.gamedata || u;
      const pick = (...ks) => { for (const k of ks) { if (u[k] != null) return u[k]; if (gd[k] != null) return gd[k]; if (data[k] != null) return data[k]; } return null; };
      const name = gd.name || u.name || u.user_name || u.nickname || ('玩家 ' + id);
      const rank = pick('rank', 'user_rank');
      const word = pick('word', 'bio', 'profile_word', 'userProfileWord');
      const twitter = pick('twitter_id', 'twitterId', 'twitter');
      const power = pick('total_power', 'totalPower', 'deck_total_power', 'power') || (data.userDeck && (data.userDeck.total_power || data.userDeck.totalPower)) || null;
      const fmt = v => typeof v === 'number' ? v.toLocaleString() : String(v);
      const stats = [
        ['總綜合力', power], ['玩家等級', rank != null ? 'Rank ' + rank : null], ['遊玩次數', pick('played_live_count', 'liveCount', 'total_live_count', 'playCount')],
        ['通關次數', pick('clear_live_count', 'clearCount')], ['Full Combo', pick('full_combo_count', 'fullComboCount', 'fc_count')],
        ['All Perfect', pick('all_perfect_count', 'allPerfectCount', 'ap_count')], ['MVP 次數', pick('mvp_count', 'mvpCount')]
      ].filter(x => x[1] != null).map(([l, v]) => ({ l, v: fmt(v) }));
      let chars = u.character_ranks || u.characterRanks || data.userCharacters || u.user_characters || data.characters || [];
      if (!Array.isArray(chars)) chars = [];
      chars = chars.map(c => ({ id: c.character_id ?? c.characterId ?? c.game_character_id ?? c.gameCharacterId ?? c.id, rank: c.character_rank ?? c.characterRank ?? c.rank ?? c.level }))
        .filter(c => c.id != null && c.rank != null).sort((x, y) => x.id - y.id);
      this.setState({ luLoad: false, luData: { id, name: String(name), word: word ? String(word) : '', twitter: twitter ? String(twitter) : '', stats, chars } });
    } catch (e) {
      const m = String((e && e.message) || '');
      this.setState({ luLoad: false, luErr: /404/.test(m) ? '找不到這個 Player ID，或玩家沒有公開個人檔案。' : '查詢失敗：ID 不存在、玩家未公開個人檔案，或 API 暫時連不上。', luErrCode: m.slice(0, 60) });
    }
  }
  luView() {
    const s = this.state, d = s.luData;
    let rec = s.luRecent; if (!rec) { try { rec = JSON.parse(localStorage.getItem('sekai-lu-recent') || '[]') || []; } catch (e) { rec = []; } }
    // 兩條錯誤（個人檔案＋即時紀錄）合成一張卡，HTTP 代碼放小字
    const errs = [s.luErr, s.luTrErr].filter(Boolean), codes = [s.luErrCode, s.luTrErrCode].filter(Boolean);
    return { ...this.luTrackView(), luId: s.luId, luLoad: s.luLoad, luErr: s.luErr, luHas: !!d,
      luAnyErr: errs.length > 0, luErrs: errs, luErrCodes: codes.join('・'),
      luSelf: s.pid && String(s.pid) !== String(s.luId) ? String(s.pid) : '', luRecentChips: (rec || []).filter(x => x !== String(s.luId) && x !== String(s.pid)).slice(0, 5).map(x => ({ v: x })),
      luNoSelfRecent: !(s.pid && String(s.pid) !== String(s.luId)) && (rec || []).some(x => x !== String(s.luId) && x !== String(s.pid)),
      luProfLoading: !!s.luProfLoad, luProfNote: s.luProfNote || '', luProfNoteOn: !!s.luProfNote && !s.luProfLoad,
      lu: d ? { id: d.id, name: d.name, word: d.word, twitter: d.twitter ? '@' + d.twitter : '', stats: d.stats, hasStats: d.stats.length > 0, noStats: d.stats.length === 0,
        chars: d.chars.map(c => ({ name: this.charName(c.id), rank: 'Rank ' + c.rank, color: this.CHARA_COLOR[c.id] || 'var(--border)' })), hasChars: d.chars.length > 0 } : null };
  }

  /* ===== 卡片技能庫（原生頁；資料用卡片圖鑑同一份 cards-index ＋ cards-extra，技能文字走 skillText 同一套樣板）
     技能分類照經典版 CardModule.SKILL_CAT（以 skillId 對照官方技能表）。 */
  CL_CAT = { 1: 'score', 2: 'score', 3: 'score', 4: 'score', 5: 'judge', 6: 'judge', 7: 'judge', 8: 'heal', 9: 'heal', 10: 'heal', 11: 'perfect', 12: 'cfes_life', 13: 'good', 14: 'birthday',
    15: 'unit', 16: 'unit', 17: 'unit', 18: 'unit', 19: 'unit', 22: 'bfes_char', 23: 'bfes_ref', 24: 'bfes_vs' };
  CL_GROUP = { score: ['分數提升', this.txt('#4d8ef5')], judge: ['判定強化', this.txt('#1565c0')], heal: ['體力回復', this.txt('#00897b')], perfect: ['P分', this.txt('#2e7d32')], cfes_life: ['七彩血分', this.txt('#6a1b9a')], good: ['七彩good以上', this.txt('#8e24aa')],
    birthday: ['生日', this.txt('#d81b60')], unit: ['團分', this.txt('#00838f')], bfes_char: ['絢爛角色', this.txt('#c62828')], bfes_ref: ['絢爛吸技', this.txt('#ad1457')], bfes_vs: ['絢爛虛擬', this.txt('#e65100')] };   // 文字安全色（txt）
  clView() {
    const s = this.state, cards = s.rateCards || [], chars = s.rateChars || [], X = s.cardX;
    const ready = cards.length > 0 && !!X;
    const out = { clReady: ready, clLoading: !ready && !s.dbErr && !s.rateErr, clErr: ready ? '' : (s.dbErr || s.rateErr || ''), clQ: s.clQ || '' };
    if (!ready) return out;
    const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];   // cards-index 的順序
    const nmOf = {}; chars.forEach(c => { nmOf[c[0]] = c[1]; });
    const ex = X.extra || {}, sk = X.skills || {};
    const grp = sid => this.CL_GROUP[this.CL_CAT[sid]] || ['其他', '#8b93ac'], gkey = sid => this.CL_CAT[sid] || '';
    const q = String(s.clQ || '').trim().toLowerCase();
    let rows = cards.filter(c => c[9] !== 0);
    if (s.clRar !== 'all') rows = rows.filter(c => String(c[2]) === String(s.clRar));
    if (s.clAttr !== 'all') rows = rows.filter(c => ATTRS[c[3]] === s.clAttr);
    if (s.clChar !== 'all') rows = rows.filter(c => String(c[1]) === String(s.clChar));
    if (s.clSk !== 'all') rows = rows.filter(c => { const e = ex[c[0]]; return e && gkey(e[0]) === s.clSk; });
    if (q) rows = rows.filter(c => { const e = ex[c[0]] || []; return [c[7], nmOf[c[1]], e[9], e[8]].some(t => t && String(t).toLowerCase().includes(q)); });
    const rel = c => (ex[c[0]] || [])[1] || 0, pow = c => { const e = ex[c[0]] || []; return (e[2] || 0) + (e[3] || 0) + (e[4] || 0); };
    const sort = s.clSort;
    rows.sort((x, y) => sort === 'old' ? (rel(x) - rel(y) || x[0] - y[0]) : sort === 'power' ? (pow(y) - pow(x) || y[0] - x[0]) : sort === 'char' ? (x[1] - y[1] || rel(y) - rel(x)) : (rel(y) - rel(x) || y[0] - x[0]));
    const total = rows.length, shown = rows.slice(0, s.clN || 48);
    const rarLabel = r => r === 9 ? '生日' : '★' + r;
    out.clRows = shown.map(c => { const e = ex[c[0]] || [], g = grp(e[0]), skill = sk[e[0]]; return {
      id: c[0], name: c[7], ch: nmOf[c[1]] || ('#' + c[1]), img: this.cardImg(c[8], c[2]), rar: rarLabel(c[2]), attr: this.ATTR_ZH[ATTRS[c[3]]] || '', attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1],
      group: g[0], groupColor: g[1], skName: e[9] || '', sk4: skill ? this.skillText(skill, 4, nmOf[c[1]]) : '', ring: s.clPick === c[0] ? 'inset 0 0 0 2px var(--accent)' : 'none' }; });
    out.clCount = '共 ' + total.toLocaleString() + ' 張' + (shown.length < total ? '，顯示前 ' + shown.length + ' 張' : '');
    out.clMore = shown.length < total; out.clEmpty = total === 0;
    const chips = (k, list, sel) => list.map(([v, n]) => Object.assign(this._chip(v, n, sel), { k }));
    out.clRarChips = chips('clRar', [['all', '全部'], ['4', '★4'], ['3', '★3'], ['2', '★2'], ['1', '★1'], ['9', '生日']], String(s.clRar));
    out.clAttrChips = chips('clAttr', [['all', '全部']].concat(ATTRS.map(x => [x, this.ATTR_ZH[x]])), s.clAttr);
    out.clSkChips = chips('clSk', [['all', '全部']].concat(Object.keys(this.CL_GROUP).map(k => [k, this.CL_GROUP[k][0]])), s.clSk);
    out.clCharChips = chips('clChar', [['all', '全部']].concat(chars.map(c => [String(c[0]), c[1]])), String(s.clChar));
    out.clSortChips = chips('clSort', [['new', '新→舊'], ['old', '舊→新'], ['power', '綜合力高→低'], ['char', '依角色']], s.clSort);
    const pc = s.clPick != null ? cards.find(c => c[0] === s.clPick) : null;
    if (pc) {
      const e = ex[pc[0]] || [], skill = sk[e[0]], g = grp(e[0]), trained = pc[2] === 3 || pc[2] === 4;
      const art = t => this.ASSET + '/character/member/' + pc[8] + '/card_' + (t ? 'after_training' : 'normal') + '.webp';
      const rd = e[1] ? new Date(e[1] * 1000) : null, n = v => (v || 0).toLocaleString();
      out.clDetail = { id: pc[0], name: pc[7], ch: nmOf[pc[1]] || '', rar: rarLabel(pc[2]), attr: this.ATTR_ZH[ATTRS[pc[3]]] || '', attrColor: (this.SM_ATTR[ATTRS[pc[3]]] || ['', '#8b93ac'])[1],
        supply: this.SUPPLYN[pc[4]] || '', gacha: pc[6] ? '卡池可得' : '非卡池取得',
        rel: rd ? rd.getFullYear() + '/' + String(rd.getMonth() + 1).padStart(2, '0') + '/' + String(rd.getDate()).padStart(2, '0') : '—',
        artN: art(false), artT: trained ? art(true) : '', hasT: trained, perf: n(e[2]), tech: n(e[3]), stam: n(e[4]), total: n((e[2] || 0) + (e[3] || 0) + (e[4] || 0)),
        bonus: e[5] ? '特訓後三維各 +' + e[5] + '／+' + e[6] + '／+' + e[7] : '', quote: e[8] && e[8] !== '-' ? e[8] : '', skName: e[9] || '', group: g[0], groupColor: g[1],
        lv: skill ? [1, 2, 3, 4].map(l => ({ l: 'Lv.' + l, t: this.skillText(skill, l, nmOf[pc[1]]) })) : [] };
    }
    out.clHasDetail = !!out.clDetail;
    return out;
  }

  /* ===== 卡池詳情（原生疊層；PU 卡由 tools/build-gacha-pickups.py 建置時從兩服 master 算好） ===== */
  loadGachaPk() {
    if (this._gpk) return this._gpk;
    this._gpk = (this.SRV === 'jp' ? import(scData('gacha-pickups-jp.js')) : import(scData('gacha-pickups.js'))).then(m => this.setState({ gachaPk: m.GACHA_PICKUPS || {}, gachaPkErr: false }))
      .catch(() => { this._gpk = null; this.setState({ gachaPkErr: true }); });
    return this._gpk;
  }
  gachaInfoView() {
    const s = this.state, gid = s.gachaGid; if (!gid) return null;
    const g = (s.gachas || []).find(x => String(x.id) === String(gid)) || null;
    const pk = s.gachaPk ? s.gachaPk[String(gid)] : null;
    const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
    const cards = pk ? pk.cards.map(c => ({ id: c[0], ch: this.charName(c[1]), name: c[5] || ('#' + c[0]), rar: c[2] === 9 ? '生日' : '★' + c[2], attr: this.ATTR_ZH[ATTRS[c[3]]] || '',
      attrColor: (this.SM_ATTR[ATTRS[c[3]]] || ['', '#8b93ac'])[1], img: this.cardImg(c[4], c[2]), skill: c[6] || '', isNew: !!c[7], color: this.CHARA_COLOR[c[1]] || 'var(--border)' })) : [];
    return { name: g ? g.n : ('卡池 #' + gid), sub: g ? [g.s + ' ～ ' + g.e, g.t, g.note].filter(Boolean).join('・') : '', mname: pk && pk.n && (!g || pk.n !== g.n) ? pk.n : '',
      loading: !s.gachaPk && !s.gachaPkErr, err: s.gachaPkErr ? '卡池資料載入失敗，請稍後再試。' : '', none: !!s.gachaPk && !pk, cards, n: cards.length, has: cards.length > 0, newN: cards.filter(c => c.isNew).length };
  }

  /* ===== 抽卡模擬（原生頁；模型照經典版 GachaSim）=====
     1. 先依 gachaCardRarityRates 抽稀有度；2. 再在該稀有度的池內依 gachaDetails 的 weight 加權抽一張（PU 的 weight 官方調成每張 0.4%）；
     3. 十連照 gachaBehaviors 的 over_rarity_3_once／over_rarity_4_once：最後一抽保底 ≥★3／★4。招募點數照 master gachaBonusPoints：付費 1 點、免費與券 0.5 點。
     台服的池子資料是台服 master 的 gachas.json（2.6 MB，進頁才抓），稀有度與卡名用卡片圖鑑同一份 cards-index；
     所以只能模擬台服已實裝的池，預測卡池列表裡台服還沒開的不行。池子與統計放 this._gs，不進 state（十連一次只重繪一回）。
     日服的 gachas.json 有 49 MB，改讀 data/gachasim-jp.js（tools/build-gachasim-jp.py 每天壓好的近 13 個月卡池），
     由 gsJpDecode 解回台服 master 同形狀的物件；卡片索引還沒收的新卡（通常就是 PU）由那份檔案的 cards 補上（gsCards）。 */
  GS_RAR = { 1: ['★1', '#9aa5c5'], 2: ['★2', '#5bb8e8'], 3: ['★3', '#f0a020'], 4: ['★4', '#f0619e'], 9: ['生日', '#c07ae8'] };
  GS_RART = { rarity_1: 1, rarity_2: 2, rarity_3: 3, rarity_4: 4, rarity_birthday: 9 };
  GS_BPT = [[50, '未持有的常駐 ★4'], [100, '該池 PU ★4']];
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
      this.setState({ gsList: ok, gsErr: ok.length ? '' : '台服 master 裡沒有可模擬的卡池。' });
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
    return (D.gachas || []).map(([id, name, s, e, abn, ri, groups, pk, bh]) => {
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
        gachaBehaviors: (bh || []).map(i => B[i]).filter(Boolean).map(b => ({ spinCount: b[0], costResourceType: b[1], costResourceQuantity: b[2], gachaBehaviorType: b[3] })) };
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
  gsCurrent() { const s = this.state, L = s.gsList || []; if (!L.length) return null; return L.find(g => String(g.id) === String(s.gsGid)) || L[0]; }
  gsRank(r) { return r === 9 ? 4 : r; }
  gsReset(g) {
    g = g || this.gsCurrent(); if (!g) return null;
    const cards = this.gsCards(), rarOf = {}; cards.forEach(c => { rarOf[c[0]] = c[2]; });
    const byRar = {};
    (g.gachaDetails || []).forEach(d => { const r = rarOf[d.cardId]; if (!r) return; const grp = byRar[r] = byRar[r] || { items: [], total: 0 }; const w = d.weight || 1; grp.total += w; grp.items.push({ id: d.cardId, w, acc: grp.total }); });
    const rates = (g.gachaCardRarityRates || []).filter(r => r.rate > 0).map(r => ({ r: this.GS_RART[r.cardRarityType] || 0, rate: r.rate }));
    const pick = new Set((g.gachaPickups || []).map(p => p.cardId));
    const std = cards.filter(c => c[4] === 0 && c[2] === 4).map(c => c[0]);   // 常駐 ★4：招募點數 50 點保底從這裡發
    this._gs = { gid: g.id, cardsN: cards.length, byRar, rates, pick, std, hist: [], spent: 0, pulls: 0, got: {}, tally: {}, pkHits: 0, since4: 0, gaps: [], bpt: 0, bptGot: [], spinN: 0 };
    return this._gs;
  }
  gsEnsure() {
    const g = this.gsCurrent(); if (!g) return null;
    const n = this.gsCards().length;
    if (!this._gs || this._gs.gid !== g.id || this._gs.cardsN !== n) this.gsReset(g);   // 換池或卡片資料剛載進來就重建
    return this._gs;
  }
  gsGo() {
    const q = String(this.state.gsQ || '').trim(), L = this.state.gsList || []; if (!q) return;
    const hit = /^\d+$/.test(q) ? L.find(g => String(g.id) === q) : L.find(g => (g.name || '').toLowerCase().includes(q.toLowerCase()));
    if (hit) this.setState({ gsGid: String(hit.id), gsQ: '' }); else this._toast(this.SRV === 'jp' ? '找不到符合的卡池（只能選日服近 13 個月的池）' : '找不到符合的卡池（只能選台服 master 裡的池）');
  }
  gsRollRarity(minRank) {
    const P = this._gs, pool = minRank ? P.rates.filter(x => this.gsRank(x.r) >= minRank) : P.rates, tot = pool.reduce((a, x) => a + x.rate, 0);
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
    const pool = tier >= 100 ? [...P.pick].filter(id => rarOf[id] && this.gsRank(rarOf[id]) >= 4) : P.std;
    if (!pool.length) return null;
    const fresh = pool.filter(id => !P.got[id] && !(exclude && exclude.has(id))), src = fresh.length ? fresh : pool, id = src[Math.floor(Math.random() * src.length)];
    return { id, r: rarOf[id] };
  }
  gsDoSpin(n, guard, cost, ct) {
    const P = this.gsEnsure(); if (!P) return;
    const res = this.gsSpin(n, +guard || 0);   // guard：最後一抽保底的最低稀有度（over_rarity_3_once → 3、over_rarity_4_once → 4，沒有保底 0）
    P.pulls += n; P.spent += cost || 0;
    const per = /paid_jewel/.test(ct) ? 1 : /jewel|gacha_ticket/.test(ct) ? 0.5 : 0;
    if (per > 0) {   // 招募點數保底是「包含在這 n 抽裡」，跨門檻就取代最後幾張（十連永遠 10 張）
      const before = P.bpt; P.bpt = Math.round((P.bpt + per * n) * 10) / 10;
      const drawn = new Set(res.map(x => x.id)); let slot = res.length - 1;
      this.GS_BPT.forEach(([need, label]) => {
        if (before >= need || P.bpt < need || slot < 0) return;
        const c = this.gsBptAward(need, drawn); if (!c) return;
        res[slot] = { id: c.id, r: c.r, pu: P.pick.has(c.id), bonus: need }; drawn.add(c.id); P.bptGot.push({ need, label, id: c.id }); slot--;
      });
    }
    res.forEach(x => { P.got[x.id] = (P.got[x.id] || 0) + 1; P.tally[x.r] = (P.tally[x.r] || 0) + 1; if (x.pu) P.pkHits++; P.since4++; if (this.gsRank(x.r) >= 4) { P.gaps.push(P.since4); P.since4 = 0; } });
    P.hist = res; P.spinN++;
    this.setState({ gsV: (this.state.gsV || 0) + 1 });
  }
  gsView() {
    const s = this.state, L = s.gsList, cards = this.gsCards(), jp = this.SRV === 'jp';
    const out = { gsLoading: !L && !s.gsErr, gsErr: s.gsErr || '', gsReady: !!(L && L.length) && cards.length > 0 && !s.gsErr, gsQ: s.gsQ || '', gsLoadText: jp ? '載入日服卡池資料…' : '載入台服卡池 master…' };
    if (!out.gsReady) return out;
    const g = this.gsCurrent(), P = this.gsEnsure(); if (!g || !P) { out.gsReady = false; return out; }
    const cardOf = {}; cards.forEach(c => { cardOf[c[0]] = c; });
    const nmOf = {}; (s.rateChars || []).forEach(c => { nmOf[c[0]] = c[1]; });
    const RAR = this.GS_RAR;
    const k4 = [4, 9].find(k => P.byRar[k] && P.byRar[k].items.some(i => P.pick.has(i.id))) || 4, G4 = P.byRar[k4];   // PU 在 ★4 或生日卡那一組
    const r4 = (P.rates.find(x => x.r === k4) || { rate: 0 }).rate;
    const puW = G4 ? G4.items.filter(i => P.pick.has(i.id)).map(i => i.w) : [];
    const puEach = (puW.length && G4 && G4.total) ? (puW.reduce((a, b) => a + b, 0) / puW.length / G4.total * r4) : 0;
    const pk = [...P.pick].map(id => cardOf[id]).filter(Boolean);
    const seen = new Set(), btns = [];
    (g.gachaBehaviors || []).filter(b => b.spinCount).forEach(b => {
      const key = [b.spinCount, b.costResourceType, b.costResourceQuantity, b.gachaBehaviorType].join(':'); if (seen.has(key)) return; seen.add(key);
      const gm = /over_rarity_(\d)/.exec(b.gachaBehaviorType || ''), guard = gm ? +gm[1] : 0, ct = b.costResourceType || '', qty = b.costResourceQuantity, bt = b.gachaBehaviorType || '', isJewel = /jewel/.test(ct);
      const cost = (!ct || qty == null) ? (/once_a_week/.test(bt) ? '通行證每週免費' : /once_a_day/.test(bt) ? '通行證每日免費' : '免費') : /paid_jewel/.test(ct) ? ('付費 ' + qty + ' 石') : isJewel ? (qty + ' 石') : (qty + ' 券');
      btns.push({ n: b.spinCount, guard: String(guard), cost: isJewel && qty != null ? qty : 0, ct, label: b.spinCount === 1 ? '單抽' : b.spinCount + ' 連', costLabel: cost, guardLabel: guard ? (b.spinCount === 1 ? '必出★' + guard : '保底★' + guard + '↑') : '', bg: b.spinCount === 1 ? 'var(--card)' : 'var(--cta)', fg: b.spinCount === 1 ? 'var(--ink)' : '#fff' });
    });
    const got4 = Object.keys(P.got).filter(id => { const c = cardOf[id]; return c && this.gsRank(c[2]) >= 4; }).length;
    const gotPk = Object.keys(P.got).filter(id => P.pick.has(+id)).length;
    const ceil = 300, ceilLeft = Math.max(0, ceil - P.pulls), ceilPct = Math.min(100, P.pulls / ceil * 100);
    const flip = P.spinN % 2 ? 'gsFlipA' : 'gsFlipB', glow = P.spinN % 2 ? 'gsGlowA' : 'gsGlowB';   // 兩套同樣的 keyframes 輪流用，每次開抽動畫才會重播
    const cells = P.hist.map((x, i) => { const c = cardOf[x.id] || [], ri = RAR[x.r] || ['?', '#888'], hi = this.gsRank(x.r) >= 4, col = x.pu ? '#f0619e' : ri[1], dly = (i * 0.07).toFixed(2) + 's';
      return { id: x.id, img: c[8] ? this.cardImg(c[8], c[2]) : '', name: c[7] || '', rar: ri[0] + (x.bonus ? '・' + x.bonus + ' 點保底' : ''), col, pu: x.pu, hi,
        anim: flip + ' .5s cubic-bezier(.3,1.4,.5,1) ' + dly + ' both,' + glow + ' 1.2s ease-out ' + dly + ' both', shine: hi ? ('gsShine 1s ease-out ' + (i * 0.07 + 0.35).toFixed(2) + 's both') : 'none' }; });
    const tot = P.pulls;
    const stat = P.rates.map(rt => { const ri = RAR[rt.r] || [rt.r, '#888'], got = P.tally[rt.r] || 0, pct = tot ? got / tot * 100 : 0, scale = Math.max(rt.rate * 2, pct * 1.15, 1);
      return { n: ri[0], c: ri[1], got, pct: pct.toFixed(2) + '%', rate: rt.rate + '%', w: Math.min(100, pct / scale * 100).toFixed(1) + '%', mark: Math.min(100, rt.rate / scale * 100).toFixed(1) + '%' }; });
    const nx = this.GS_BPT.find(t => P.bpt < t[0]);
    // 日服的池照日服其他頁的慣例用日本時間（UTC+9）的日期，台服用裝置時區
    const ms = t => { const d = new Date(jp ? t + 9 * 3600000 : t), f = jp ? 'getUTC' : 'get'; return d[f + 'FullYear']() + '/' + String(d[f + 'Month']() + 1).padStart(2, '0') + '/' + String(d[f + 'Date']()).padStart(2, '0'); };
    Object.assign(out, {
      gsName: g.name || ('#' + g.id), gsId: '#' + g.id, gsPeriod: g.startAt ? ms(g.startAt) + (g.endAt && g.endAt < 4e12 ? ' ～ ' + ms(g.endAt) : ' 起') + (jp ? '（日本時間）' : '') : '',
      gsSrcNote: jp ? '機率與卡池皆取自日服官方 master' : '機率與卡池皆取自台服官方 master',
      gsPh: jp ? '輸入卡池編號或名稱，按 Enter 前往（日服近 13 個月的池）' : '輸入卡池編號或名稱，按 Enter 前往（台服 master 內的池）',
      gsScope: jp ? '日服收錄近 13 個月內結束的池，加上進行中與已排好的池；夢幻選秀（ドリームピック）與 WL 支援池的自選不模擬，同一稀有度照池內權重抽。' : '只能模擬台服已實裝的池，台服還沒開的預測卡池不行。',
      gsLogo: g.assetbundleName ? this.ASSET + '/gacha/' + g.assetbundleName + '/logo/logo.webp' : '',
      gsRates: P.rates.map(rt => ({ n: (RAR[rt.r] || [rt.r])[0], c: (RAR[rt.r] || ['', '#888'])[1], rate: rt.rate + '%' })),
      gsHasPu: pk.length > 0, gsPuN: pk.length, gsPuEach: puEach.toFixed(puEach > 0 && puEach < 0.1 ? 3 : 2) + '%', gsPu: pk.map(c => ({ id: c[0], img: this.cardImg(c[8], c[2]), name: c[7] })),
      gsBtns: btns, gsOpts: L.slice(0, 60).map(x => ({ v: String(x.id), n: '#' + x.id + ' ' + (x.name || '') })),
      gsPulls: P.pulls.toLocaleString(), gsSpent: P.spent.toLocaleString(), gsGot4: got4, gsGotPk: gotPk + '/' + pk.length, gsCeilLeft: ceilLeft, gsBpt: P.bpt, gsCeilPct: ceilPct.toFixed(1) + '%',
      gsBptLine: nx ? ('招募點數 ' + P.bpt + '，距 ' + nx[0] + ' 點（' + nx[1] + '）還差 ' + (Math.round((nx[0] - P.bpt) * 10) / 10) + ' 點') : ('招募點數 ' + P.bpt + '，兩檔保底都已達成'),
      gsBptGot: P.bptGot.map(b => b.need + ' 點 → ' + ((cardOf[b.id] || [])[7] || '★4')).join('　'),
      // 卡池內容與機率：每個稀有度的總機率，加上池內每張卡的單抽機率（稀有度機率 × 權重 ÷ 該稀有度權重總和）
      ...(() => {
        const groups = P.rates.slice().sort((x, y) => this.gsRank(y.r) - this.gsRank(x.r) || y.r - x.r).map(rt => {
          const G = P.byRar[rt.r]; if (!G || !G.items.length) return null;
          const items = G.items.map(i => { const c = cardOf[i.id] || []; return { id: i.id, name: c[7] || ('#' + i.id), ch: nmOf[c[1]] || this.charShort(c[1]) || '', pu: P.pick.has(i.id), p: rt.rate * i.w / G.total }; })
            .sort((x, y) => y.p - x.p || (y.pu ? 1 : 0) - (x.pu ? 1 : 0) || y.id - x.id);
          const fmt = v => (v >= 0.1 ? v.toFixed(2) : v >= 0.01 ? v.toFixed(3) : v.toFixed(4)) + '%';
          const ri = RAR[rt.r] || [rt.r, '#888'];
          const SHOW = 40, more = Math.max(0, items.length - SHOW);
          return { n: ri[0], c: ri[1], rate: rt.rate + '%', cnt: items.length, items: items.slice(0, SHOW).map(x => ({ name: x.name, ch: x.ch, pu: x.pu, p: fmt(x.p) })),
            more: more ? '另有 ' + more + ' 張，每張 ' + fmt(items[items.length - 1].p) + '～' + fmt(items[SHOW].p) : '', hasMore: more > 0 };
        }).filter(Boolean);
        return { gsPool: groups, gsHasPool: groups.length > 0, gsPoolOpen: !!s.gsPoolOpen, gsPoolBtn: s.gsPoolOpen ? '收起卡池內容' : '展開卡池內容與每張卡的機率' };
      })(),
      gsCells: cells, gsHasHist: cells.length > 0, gsNoHist: cells.length === 0, gsTot: tot, gsHasStat: tot > 0, gsStat: stat, gsPkHits: P.pkHits, gsAvgGap: P.gaps.length ? (P.gaps.reduce((a, b) => a + b, 0) / P.gaps.length).toFixed(1) : '—', gsSince4: P.since4
    });
    return out;
  }

  /* ===== 抽卡期望・天井＋招募點數保底（原生；公式照經典版 GachaCalc／GachaBonus） =====
     機率與天井依台服現行值：★4 3%、Fes 6%、指定 PU 每張 0.4%；單抽 300 水晶、300 貼紙天井（交換券最多抵 10 張＝100 貼紙）、生日池 100 抽。
     招募點數：付費水晶一抽 1 點、免費水晶與招募券一抽 0.5 點（master gachaBonusPoints）；門檻依池型。 */
  GB_MODES = {
    normal: [[50, '未持有的常駐 ★4（隨機）'], [100, '該池 PU ★4']],
    rf: [[50, '未持有的常駐 ★4（隨機）'], [100, '未持有的 ★4（含期間限定／彩 FES）'], [150, '自選常駐 ★4'], [200, '自選 ★4（常駐／期間限定／彩 FES 皆可）']],
    fes: [[50, '未持有的常駐 ★4（隨機）'], [100, '該池 PU ★4'], [200, '自選 ★4（常駐／期間限定／彩 FES 皆可）']]
  };
  gcView() {
    const s = this.state, tv = String(s.gcTarget || '0.004'), bday = tv === '0.03b', p = bday ? 0.03 : (parseFloat(tv) || 0.004), ceil = bday ? 100 : 300;
    const crystal = Math.max(0, +s.gcCrystal || 0), pulled = Math.max(0, +s.gcPulled || 0), voucher = Math.max(0, +s.gcVoucher || 0);
    const afford = Math.floor(crystal / 300), pAff = 1 - Math.pow(1 - p, afford), eNo = 1 / p, eCeil = (1 - Math.pow(1 - p, ceil)) / p;
    let toCeil, note;
    if (bday) { toCeil = Math.max(0, ceil - pulled) * 300; note = '生日池天井 100 抽，不可使用交換券。'; }
    else { const usable = Math.min(voucher, 10), need = Math.max(0, 300 - pulled - usable * 10); toCeil = need * 300; note = '用 ' + usable + ' 張券（抵 ' + usable * 10 + ' 貼紙）後尚需 ' + need + ' 抽。'; }
    const step = Math.max(1, Math.round(ceil / 60)), bars = [];
    for (let n = 0; n <= ceil; n += step) { const v = (1 - Math.pow(1 - p, n)) * 100; bars.push({ h: v.toFixed(1), t: n + ' 抽：至少中 1 張 ' + v.toFixed(1) + '%' }); }
    const chip = (k, lst, sel) => lst.map(([v, n]) => Object.assign(this._chip(v, n, sel), { k }));
    const mode = this.GB_MODES[s.gbMode] ? s.gbMode : 'normal';
    const have = Math.max(0, +s.gbHave || 0), paid = Math.max(0, +s.gbPaid || 0), free = Math.max(0, +s.gbFree || 0), tk = Math.max(0, +s.gbTicket || 0);
    const paidP = Math.floor(paid / 300), freeP = Math.floor(free / 300), gain = paidP + freeP * 0.5 + tk * 0.5, total = have + gain;
    const f1 = n => (Math.round(n * 10) / 10).toLocaleString();
    const rows = this.GB_MODES[mode].map(([need, rew]) => {
      const doneNow = have >= need, doneAfter = total >= need, d = Math.max(0, need - have), nPaid = Math.ceil(d), nFree = Math.ceil(d / 0.5);
      return { need, rew, ok: doneNow, soon: !doneNow && doneAfter, color: doneNow ? '#2fa84f' : doneAfter ? 'var(--accent-deep)' : 'var(--text-2)',
        state: doneNow ? '已達成' : doneAfter ? '資源足夠，尚差 ' + f1(d) + ' 點' : '尚差 ' + f1(d) + ' 點，資源還不足 ' + f1(need - total) + ' 點',
        way: doneNow ? '—' : '付費 ' + nPaid + ' 抽（' + (nPaid * 300).toLocaleString() + ' 付費水晶）或免費 ' + nFree + ' 抽（' + (nFree * 300).toLocaleString() + ' 水晶）或 ' + nFree + ' 張券' };
    });
    return {
      gcTargets: chip('gcTarget', [['0.004', '指定 PU ★4（0.4%）'], ['0.03', '任一 ★4・一般池（3%）'], ['0.06', '任一 ★4・Fes 池（6%）'], ['0.03b', '生日限定卡（3%）']], tv),
      gcCrystal: crystal, gcPulled: pulled, gcVoucher: voucher, gcBday: bday, gcCeil: ceil,
      gcAfford: afford.toLocaleString(), gcPAff: (pAff * 100).toFixed(1) + '%', gcENo: eNo.toFixed(0), gcENoCry: Math.round(eNo * 300).toLocaleString(), gcECeil: eCeil.toFixed(1),
      gcStickers: pulled.toLocaleString(), gcVouchers: Math.floor(pulled / 10), gcToCeil: toCeil.toLocaleString(), gcNote: note, gcBars: bars,
      gbModes: chip('gbMode', [['normal', '常駐池（50／100 兩檔）'], ['rf', 'Recollection Festival 型（四檔含自選）'], ['fes', '限定自選池／夢幻選秀（自選含常駐）']], mode),
      gbHave: have, gbPaid: paid, gbFree: free, gbTicket: tk, gbHaveF: f1(have), gbGain: f1(gain), gbGainNote: '付費 ' + paidP + ' 抽＋免費 ' + freeP + ' 抽＋券 ' + tk + ' 張', gbTotal: f1(total), gbRows: rows
    };
  }

  /* ===== 活動分布甘特圖（原生頁） =====
     兩種模式：卡池（台服預測卡池列表：普限、常駐、FES、WL 池，依團體分列）與活動（data/event-info.js：每期活動依團體分列，
     混活與 WL 各一列）。時間範圍可選 12／18／24／36 個月或全部；橫軸每月固定寬度，太寬就橫向捲動；重疊的自動分行。
     顏色跟著 CSS 變數所以深色模式也對；滑過有說明、點條就開那期卡池或活動資料；可匯出 PNG。 */
  DV_UNITS = [['LN', 'ln'], ['MMJ', 'mmj'], ['VBS', 'vbs'], ['WS', 'wxs'], ['25時', 'n25'], ['VS', 'vs']];
  DV_EV_TYPES = { marathon: ['馬拉松', '#ff6f9c'], cheerful_carnival: ['嘉年華', '#f5a623'], world_bloom: ['World Link', '#3f8cff'] };
  DV_RANGES = [['12', '12 個月'], ['18', '18 個月'], ['24', '24 個月'], ['36', '36 個月'], ['all', '全部']];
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
        .map(g => ({ s: new Date(g.s), e: new Date(g.e), n: (g.n || '').replace(/\[.*?\]/g, '').trim(), t: g.t, tl: this.tone(g.t).label, gid: String(g.id || ''), units: this.DV_UNITS.filter(([u]) => (g.u || '').includes(u)).map(x => x[1]), kind: 'gacha' }));
    } else {
      items = this.eiRows().map(e => ({ s: new Date(e.s), e: new Date(e.a || e.c), n: e.name, t: e.type, tl: (this.DV_EV_TYPES[e.type] || [e.type])[0], id: e.id,
        units: [e.type === 'world_bloom' ? 'wl' : (e.unit || 'mix')], kind: 'event' })).filter(x => x.s.getTime() && x.e.getTime());
    }
    if (!items.length) return null;
    const far = new Date('2090/01/01');
    let min = null, max = null;
    items.forEach(g => { if (!min || g.s < min) min = g.s; if (g.e < far && (!max || g.e > max)) max = g.e; });
    if (!max) max = new Date(min.getFullYear(), min.getMonth() + 12, 1);
    const now = new Date(), range = s.dvRange || '24';
    let end = new Date(max.getFullYear(), max.getMonth() + 1, 1), start = new Date(min.getFullYear(), min.getMonth(), 1);
    if (range !== 'all') {
      const months = +range || 24;
      // 從資料最後一個月往前數 N 個月；但至少讓現在這個月看得到
      let st = new Date(end.getFullYear(), end.getMonth() - months, 1);
      const nowM = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      if (st > nowM) { st = nowM; end = new Date(st.getFullYear(), st.getMonth() + months, 1); }
      if (st > start) start = st;
    }
    const rowDefs = mode === 'gacha' ? this.DV_UNITS.map(([u, k]) => [k, this.UNITS[k].n, this.UNITS[k].c])
      : this.DV_UNITS.filter(x => x[1] !== 'vs').map(([u, k]) => [k, this.UNITS[k].n, this.UNITS[k].c]).concat([['mix', '混活／VS', '#8b93ac'], ['wl', 'World Link', '#3f8cff']]);
    const bars = rowDefs.map(([k, name, color]) => {
      const list = items.filter(g => g.units.includes(k)).filter(g => g.e > start && g.s < end).sort((x, y) => x.s - y.s);
      const lanes = [];   // 區間打包：放進第一條「上一期已結束」的行，沒有就開新行
      list.forEach(g => { let l = lanes.find(L => L[L.length - 1].e <= g.s); if (!l) { l = []; lanes.push(l); } l.push(g); });
      return { u: k, name, color, lanes: lanes.length ? lanes : [[]], n: list.length };
    });
    return { start, end, bars, mode, total: bars.reduce((x, b) => x + b.n, 0) };
  }
  dvView() {
    const s = this.state, sel = s.dvUnit || 'all', mode = s.dvMode === 'event' ? 'event' : 'gacha', d = this.dvData();
    const chips = [this._chip('all', '全部', sel)].concat((mode === 'gacha' ? this.DV_UNITS.map(x => x[1]) : this.DV_UNITS.filter(x => x[1] !== 'vs').map(x => x[1]).concat(['mix', 'wl'])).map(k => this._chip(k, k === 'mix' ? '混活／VS' : k === 'wl' ? 'World Link' : this.UNITS[k].n, sel)));
    const f = t => t.getFullYear() + '/' + String(t.getMonth() + 1).padStart(2, '0');
    const legend = mode === 'gacha' ? ['普通限定池', '常駐池', 'FES池', 'World Link池'].map(t => ({ n: this.tone(t).label, c: this.dvToneColor(t) }))
      : Object.keys(this.DV_EV_TYPES).map(k => ({ n: this.DV_EV_TYPES[k][0], c: this.DV_EV_TYPES[k][1] }));
    const tip = s.dvTip;
    return { dvChips: chips, dvModes: [['gacha', '卡池'], ['event', '活動']].map(([v, n]) => this._chip(v, n, mode)), dvRanges: this.DV_RANGES.map(([v, n]) => this._chip(v, n, s.dvRange || '24')),
      dvLegend: legend, dvEmpty: !d && (mode === 'gacha' ? !(s.gachas || []).length : !s.evInfo && !s.evInfoErr), dvNone: !d && (mode === 'gacha' ? !!(s.gachas || []).length : !!s.evInfo),
      dvErr: mode === 'event' ? (s.evInfoErr || '') : '', dvHasErr: mode === 'event' && !!s.evInfoErr,
      dvTipOn: !!tip, dvTipX: tip ? tip.x + 'px' : '0', dvTipY: tip ? tip.y + 'px' : '0', dvTipN: tip ? tip.n : '', dvTipSub: tip ? tip.sub : '', dvTipColor: tip ? tip.color : 'var(--accent)',
      dvMeta: d ? ('範圍 ' + f(d.start) + ' 至 ' + f(new Date(d.end - 1)) + '・' + d.total + (mode === 'gacha' ? ' 期卡池（普限、常駐、FES、WL 池）・資料：台服預測卡池列表' : ' 期活動（台服 master，含未開的）') + '・滑過看說明、點一條就開詳情') : '' };
  }
  dvDraw() {
    const c = this._dvCanvas; if (!c || !c.isConnected) return;
    const d = this.dvData(); this._dvHits = []; if (!d) { c.width = 0; c.height = 0; c.style.width = '0px'; c.style.height = '0px'; return; }
    const sel = this.state.dvUnit || 'all';
    const rows = d.bars.filter(b => sel === 'all' || b.u === sel);
    const css = getComputedStyle(document.documentElement), cv = (v, fb) => (css.getPropertyValue(v) || '').trim() || fb;
    const ink = cv('--ink', '#1b2140'), muted = cv('--text-3', '#8b93ac'), grid = cv('--border', '#e3e6ef'), card2 = cv('--card-2', '#f3f5fa'), accent = cv('--accent', '#0eb3c5');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const wrap = c.parentElement, months = (d.end.getFullYear() - d.start.getFullYear()) * 12 + d.end.getMonth() - d.start.getMonth();
    const padL = 104, padT = 40, padR = 16, laneH = 26, gap = 14, pxM = 62;
    const W = Math.max(wrap ? wrap.clientWidth - 18 : 860, padL + padR + months * pxM);
    const H = padT + rows.reduce((x, r) => x + r.lanes.length * laneH + gap, 0) + 8;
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
    rows.forEach(r => {
      const rh = r.lanes.length * laneH;
      ctx.fillStyle = r.color; rr(padL - 10, y, 3, Math.max(4, rh - 6), 1.5); ctx.fill();
      ctx.fillStyle = ink; ctx.font = 'bold 12px system-ui, -apple-system, sans-serif'; ctx.textAlign = 'right'; ctx.fillText(r.name, padL - 16, y + 15);
      ctx.font = '10.5px system-ui, -apple-system, sans-serif'; ctx.textAlign = 'left';
      r.lanes.forEach((lane, li) => lane.forEach((g, gi) => {
        const x1 = Math.max(padL, X(g.s)), x2 = Math.min(W - padR, X(g.e)), w = Math.max(12, x2 - x1), yy = y + li * laneH, bh = laneH - 7;
        const color = g.kind === 'gacha' ? this.dvToneColor(g.t) : (this.DV_EV_TYPES[g.t] || ['', r.color])[1];
        const hot = this.state.dvTip && this.state.dvTip.key === (g.kind + ':' + (g.gid || g.id));
        ctx.fillStyle = color; ctx.globalAlpha = hot ? 1 : (g.e < now ? .55 : .85); rr(x1, yy, w, bh, 5); ctx.fill(); ctx.globalAlpha = 1;
        if (hot) { ctx.strokeStyle = ink; ctx.lineWidth = 1.5; rr(x1, yy, w, bh, 5); ctx.stroke(); }
        /* 名字：條夠寬就寫在條裡（白字），不夠就寫在右邊到下一期開始之前的空間，放不下就不寫 */
        const inside = w >= 56;
        const room = inside ? w - 10 : (lane[gi + 1] ? X(lane[gi + 1].s) : W - padR) - (x1 + w) - 8;
        if (room > 22) {
          let t = g.n; while (t.length > 1 && ctx.measureText(t).width > room) t = t.slice(0, -1);
          if (t.length < g.n.length) t = t.slice(0, -1) + '…';
          ctx.fillStyle = inside ? '#fff' : ink; ctx.fillText(t, inside ? x1 + 6 : x1 + w + 4, yy + 13);
        }
        this._dvHits.push({ x1, y1: yy, x2: x1 + w, y2: yy + bh, g, color });
      }));
      y += rh + gap;
    });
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
    if (cur && cur.key === key && Math.abs(cur.x - h.px) < 40) return;
    const f = t => (t.getMonth() + 1) + '/' + t.getDate();
    const cvs = this._dvCanvas, left = cvs.offsetLeft + h.px;
    this.setState({ dvTip: { key, x: Math.max(cvs.offsetLeft, Math.min(left + 12, cvs.offsetLeft + cvs.clientWidth - 240)), y: cvs.offsetTop + h.y2 + 6, n: g.n, sub: g.tl + '・' + f(g.s) + ' – ' + f(g.e) + '・' + (g.kind === 'gacha' ? '點開卡池詳情' : '點看活動資料'), color: h.color } });
  }
  dvClick(e) {
    const h = this.dvHit(e); if (!h) return;
    if (h.g.kind === 'gacha') { if (h.g.gid) this.setState({ gachaGid: h.g.gid, dvTip: null }); }
    else { this.setState({ eiId: h.g.id, dvTip: null }); this.go('evinfo'); }
  }
  dvBind(el) {
    if (!el || el === this._dvCanvas) return;
    this._dvCanvas = el;
    el.addEventListener('mousemove', e => this.dvHover(e));
    el.addEventListener('mouseleave', () => { if (this.state.dvTip) this.setState({ dvTip: null }); });
    el.addEventListener('click', e => this.dvClick(e));
    el.style.cursor = 'pointer';
  }
  dvExport() {
    const c = this._dvCanvas; if (!c || !c.width) { this._toast('還沒有圖'); return; }
    const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d');
    x.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--card') || '').trim() || '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0);
    o.toBlob(b => { if (!b) { this._toast('匯出失敗'); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'distrib-' + (this.state.dvMode === 'event' ? 'events' : 'gachas') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }, 'image/png');
  }

  /* ===== 活動資料（data/event-info.js，由 tools/build-event-info.py 每天從台服 master 建置） =====
     任一期活動的時程、加成屬性與角色、活動卡（抽卡／活動商店）、排名獎勵、WL 章節與嘉年華隊伍。甘特圖的「活動」模式也讀這份。 */
  loadEvInfo() {
    if (this.state.evInfo) return Promise.resolve(this.state.evInfo);
    if (this._evInfoP) return this._evInfoP;
    this._evInfoP = (this.SRV === 'jp' ? import(scData('event-info-jp.js')) : import(scData('event-info.js'))).then(m => { const d = m.EVENT_INFO || null; this._eiRows = null; this.setState({ evInfo: d, evInfoErr: d ? '' : '活動資料是空的' }); return d; })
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
      this._jnP = import(scData('jp-now.js')).then(m => { this.setState({ jpNow: m.JP_NOW || null, jnErr: m.JP_NOW ? '' : '日服現況資料是空的' }); return m.JP_NOW; })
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
    const get = k => fetch(this.GAMES_API + '/haruki/jp/event/live/' + k, { headers: { Accept: 'application/json' } })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => JSON.parse(t.replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"')));
    try {
      const [t, b] = await Promise.allSettled([get('top100'), get('border')]);
      const top = t.status === 'fulfilled' ? t.value : null, brd = b.status === 'fulfilled' ? b.value : null;
      this.setState({ jnLive: top, jnBrd: brd ? this.t100Merge(brd, top) : this.bordersFromTop(top), jnLiveErr: (top || brd) ? '' : '日服即時榜線暫時拿不到', jnLiveAt: Date.now() });
    } catch (e) { this.setState({ jnLiveErr: '日服即時榜線暫時拿不到' }); }
    this._jnBusy = false;
  }
  /* 頁首的「伺服器・語言」切換器，以及日服模式下只有台服資料的頁面頂端提示 */
  srvVals(s) {
    const jp = this.SRV === 'jp', L = this.LANGS.find(x => x[0] === (s.lang || 'zh-TW')) || this.LANGS[0];
    const seg = on => on ? { bg: 'var(--ink-grad)', fg: '#fff', sh: '0 4px 14px -6px color-mix(in oklab,var(--accent) 70%,transparent)' } : { bg: 'transparent', fg: 'var(--text-2)', sh: 'none' };
    const jpPages = this.SRV_JP.filter(p => this.PAGES[p] && p !== 'jpnow').map(p => ({ id: p, n: this.PAGES[p][0] }));
    return {
      srvJp: jp, srvTw: !jp, srvTag: jp ? '日服' : '台服', srvTagC: jp ? '#e5484d' : 'var(--accent)', langTag: L[2],
      srvTitle: '伺服器：' + (jp ? '日服' : '台服') + '・語言：' + L[1] + '（點擊切換）',
      srvMenu: !!s.srvMenu, srvSwitching: !!s.srvSwitching, srvSwitchTo: s.srvSwitching === 'jp' ? '正在切到日服…' : '正在切回台服…',
      srvOpts: [['tw', '台服', '繁中 · HiSekai＋Haruki'], ['jp', '日服', 'Haruki 追蹤器＋Sekai-World']].map(([v, n, d]) => Object.assign({ v, n, d }, seg((jp ? 'jp' : 'tw') === v))),
      langOpts: this.LANGS.map(x => Object.assign({ v: x[0], n: x[1] }, seg((s.lang || 'zh-TW') === x[0]))),
      srvTwOnly: jp && this.SRV_TW_ONLY.includes(s.page),
      srvTwData: jp && !!this.SRV_TW_DATA[s.page], srvTwDataText: (jp && this.SRV_TW_DATA[s.page]) || '',
      srvTwOnlyPages: jpPages.slice(0, 8),
      langHintOn: !!s.langHint, langHintText: s.langHint === 'ja' ? 'このサイトを日本語で表示しますか？' : 'View this site in English?',
      langHintYes: s.langHint === 'ja' ? '日本語にする' : 'Switch to English', langHintNo: s.langHint === 'ja' ? 'このまま' : 'Keep Chinese',
    };
  }
  jnVals(s) {
    const on = s.page === 'jpnow' || (s.page === 'home' && this.SRV === 'jp');
    if (!on) return { isJpNow: false };
    const D = s.jpNow, out = { isJpNow: true, jnLoading: !D && !s.jnErr, jnErr: s.jnErr || '', jnHasErr: !!s.jnErr && !D, jnHas: !!D, jnIsJpMode: this.SRV === 'jp', jnIsTwMode: this.SRV !== 'jp' };
    if (!D) return out;
    const now = Date.now();
    const pad = v => String(v).padStart(2, '0');
    const fdt = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const fd = t => { const d = new Date(t); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
    const jst = t => { const d = new Date(t + 9 * 3600000); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
    const left = ms => { if (ms <= 0) return '已結束'; const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000), m = Math.floor(ms % 3600000 / 60000); return d > 0 ? d + ' 天 ' + h + ' 小時' : h > 0 ? h + ' 小時 ' + m + ' 分' : m + ' 分'; };
    const EVN = { marathon: '馬拉松', cheerful_carnival: '歡樂嘉年華', world_bloom: 'World Link' };
    const GTN = { ceil: '限定／PU', normal: '一般', gift: '禮物', beginner: '新手' };
    const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
    const unitName = u => u === 'none' || !u ? '混活' : (((this.UNITS[UK[u] || u] || {}).n) || u);
    const unitColor = u => ((this.UNITS[UK[u] || u] || {}).c) || 'var(--accent)';
    const AT = a => this.SM_ATTR[a] || [a || '—', 'var(--text-3)'];
    const SKG = k => this.CL_GROUP[k] || [k || '—', 'var(--text-3)'];
    const cardChip = c => ({ img: c[5] ? this.cardImg(c[5], c[2]) : '', n: this.charName(c[1]) || '#' + c[1], at: AT(c[3])[0], atC: AT(c[3])[1],
      sk: SKG(c[4])[0], skC: SKG(c[4])[1], line2: (c[2] === 9 ? '生日卡' : '★' + c[2]) + (c[4] && c[4] !== 'birthday' ? '・' + SKG(c[4])[0] : '') });
    const charsTxt = list => {
      const ids = [...new Set((list || []).map(x => x[0]))];
      if (!ids.length) return '';
      if (ids.length >= 26) return '全部 26 位角色';
      return ids.map(i => this.charName(i) || '#' + i).join('、');
    };
    out.jnVer = '日服 v' + (D.ver.app || '?') + '・資料版本 ' + (D.ver.data || '?');
    out.jnBuilt = '日服 master 整理於 ' + fd(D.built) + ' ' + fdt(D.built).split(' ')[1] + '・時間以你的裝置時區顯示（括號內為日本時間）';
    const evs = D.events || [];
    const cur = evs.filter(e => e[4] <= now && now < e[6]).sort((a, b) => b[4] - a[4])[0] || null;
    if (cur) {
      const running = now < cur[5];
      this._jnEnd = running ? cur[5] : 0;
      out.jnCur = {
        id: cur[0], name: cur[1], type: EVN[cur[2]] || cur[2], unit: unitName(cur[3]), unitC: unitColor(cur[3]),
        logo: this.ASSET + '/event/' + cur[7] + '/logo/logo.webp',
        when: fdt(cur[4]) + '（' + jst(cur[4]) + '）→ ' + fdt(cur[5]) + '（' + jst(cur[5]) + '）',
        state: running ? '進行中' : '已結算・等待公布',
        left: running ? left(cur[5] - now) : '已結算', pct: Math.max(2, Math.min(100, Math.round((now - cur[4]) / (cur[5] - cur[4]) * 100))) + '%', pctN: Math.max(0, Math.min(100, Math.round((now - cur[4]) / (cur[5] - cur[4]) * 100))),
        hasAt: !!cur[8], at: AT(cur[8])[0], atC: AT(cur[8])[1], chars: charsTxt(cur[9]), hasChars: (cur[9] || []).length > 0,
        cards: (cur[10] || []).map(cardChip), hasCards: (cur[10] || []).length > 0, noCards: !(cur[10] || []).length,
        wl: (cur[11] || []).map(w => ({ n: '第 ' + w[0] + ' 章・' + (this.charName(w[1]) || '#' + w[1]), sd: this.charaSd(w[1]),
          when: fdt(w[2]) + ' – ' + fdt(w[3]), on: w[2] <= now && now < w[3], bg: (w[2] <= now && now < w[3]) ? 'var(--ink-grad)' : 'var(--card-2)', fg: (w[2] <= now && now < w[3]) ? '#fff' : 'var(--text-2)' })),
      };
      out.jnCur.hasWl = out.jnCur.wl.length > 0;
    } else this._jnEnd = 0;
    out.jnHasCur = !!cur; out.jnNoCur = !cur;
    const evRow = e => ({ id: e[0], name: e[1], type: EVN[e[2]] || e[2], unit: unitName(e[3]), unitC: unitColor(e[3]), logo: this.ASSET + '/event/' + e[7] + '/logo/logo.webp',
      when: fd(e[4]) + ' – ' + fd(e[5]), at: e[8] ? AT(e[8])[0] : '', atC: AT(e[8])[1], soon: e[4] > now ? left(e[4] - now) + '後開始' : '' });
    out.jnNext = evs.filter(e => e[4] > now).map(evRow);
    out.jnHasNext = out.jnNext.length > 0; out.jnNoNext = !out.jnHasNext;   // 沒公布下一期也留卡片說明，不再整張消失
    out.jnPast = evs.filter(e => e[6] <= now || (e[5] <= now && e !== cur)).sort((a, b) => b[4] - a[4]).map(evRow);
    /* 即時榜線（Haruki 日服追蹤器，約 10～20 秒更新一次） */
    const tiers = this.bordersOf(s.jnBrd), top = this.ranksOf(s.jnLive);
    const want = [1, 2, 3, 10, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000];
    out.jnTiers = want.map(r => { const x = (r <= 100 ? top.find(y => y.rank === r) : null) || tiers.find(y => y.rank === r); return x && x.score != null ? { r: 'T' + this.n(r), v: this.n(x.score), top: r <= 3 } : null; }).filter(Boolean);
    out.jnTop = top.slice(0, 10).map(x => ({ r: x.rank, n: x.name || '—', v: this.n(x.score), medal: x.rank <= 3, mc: ['', this.txt('#f5b301'), this.txt('#9aa5b1'), this.txt('#cd7f32')][x.rank] || 'var(--text-3)' }));
    out.jnHasLive = out.jnTiers.length > 0 || out.jnTop.length > 0;
    out.jnNoTop = !out.jnTop.length && !!(s.jnLiveErr || s.jnLiveAt);   // 抓過了卻沒有前十：給重試鈕，不留空卡
    out.jnGridHold = (!out.jnHasLive && !s.jnLiveErr) ? 'hold' : '';   // 日服榜線還在路上：先撐住兩張卡的高度，到了不會把下面推走
    out.jnLiveErr = s.jnLiveErr || '';
    out.jnLiveAt = s.jnLiveAt ? '更新於 ' + fdt(s.jnLiveAt).split(' ')[1] + '・每 2 分鐘重抓（追蹤器約 10～20 秒更新一次）' : '讀取中…';
    /* 卡池：開放中與即將開放（常駐池建置時已排除） */
    const gaRow = g => ({ id: g[0], name: g[1], type: GTN[g[2]] || g[2], logo: this.ASSET + '/gacha/' + g[5] + '/logo/logo.webp',
      when: fdt(g[3]) + ' – ' + fdt(g[4]), left: g[3] > now ? left(g[3] - now) + '後開放' : '剩 ' + left(g[4] - now),
      soon: g[3] > now, pu: (g[6] || []).filter(c => c[5]).map(cardChip), hasPu: (g[6] || []).some(c => c[5]) });
    const ga = D.gachas || [];
    out.jnGaOpen = ga.filter(g => g[3] <= now && now < g[4]).sort((a, b) => (b[2] === 'ceil') - (a[2] === 'ceil') || a[4] - b[4]).map(gaRow);
    out.jnGaSoon = ga.filter(g => g[3] > now).map(gaRow);
    out.jnHasGaSoon = out.jnGaSoon.length > 0;
    out.jnGaN = out.jnGaOpen.length + ' 個開放中' + (out.jnGaSoon.length ? '・' + out.jnGaSoon.length + ' 個即將開放' : '');
    /* 新曲：依公開時間，還沒公開的標「即將公開」 */
    out.jnSongs = (D.songs || []).slice(0, 12).map(m => ({ id: m[0], t: m[1], by: [m[2], m[3]].filter((v, i, a) => v && v !== '-' && a.indexOf(v) === i).join('／'),
      img: this.ASSET + '/music/jacket/' + m[5] + '/' + m[5] + '.webp', when: m[4] > now ? left(m[4] - now) + '後公開' : fd(m[4]), soon: m[4] > now, past: m[4] <= now }));
    /* 我的日服名次：綁定的日服 Player ID（日服模式才有；台服模式的 pid 是台服的） */
    const pd = s.pdata || {}, mine = this.SRV === 'jp' && !!s.pid;
    out.jnMeBind = this.SRV === 'jp' && !s.pid; out.jnMeOn = mine; out.jnMeTw = this.SRV !== 'jp';
    out.jnPidInput = s.pidInput || ''; out.jnPErr = s.pErr || '';
    if (mine) {
      const agoM = ms => { const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? '剛剛' : m < 60 ? m + ' 分鐘前' : Math.floor(m / 60) + ' 小時前'; };
      out.jnMe = { name: pd.name || ('玩家 ' + s.pid), id: s.pid, rank: pd.myRank ? '#' + this.n(pd.myRank) : '—', score: pd.myScore != null ? this.n(pd.myScore) : '—',
        gap: pd.myGap != null ? '距離 #' + pd.myNextRank + ' 還差 ' + this.n(pd.myGap) : (pd.myRank === 1 ? '目前第 1 名' : ''),
        h1: pd.myRounds1h != null ? pd.myRounds1h + ' 場・+' + this.n(pd.mySpeed || 0) : '—', avg: pd.myAvg1h != null ? this.n(pd.myAvg1h) : '—',
        last: pd.myLastPlayed ? agoM(pd.myLastPlayed) : '—', h24: pd.myRounds24h != null ? pd.myRounds24h + ' 場' : '—',
        not: pd.jpNotTracked ? '這期的追蹤名單裡還沒有你：追蹤器只記前百與各段位線上的玩家（T200、T500、T1000…），進到這些名次就會出現。' : '',
        loading: !pd.myAt && !pd.jpNotTracked };
      /* 跟台服首頁一樣的帳號預覽：等級、簽名、目前隊伍（點開編組詳情）、總綜合力 */
      const P = (s.jpProf || {})[String(s.pid)] || null, deck = P && P.src ? this.jpDeckView(P) : [];
      Object.assign(out.jnMe, { hasProf: !!(P && P.src), rankLv: P && P.rank ? 'Rank ' + P.rank : '', word: (P && P.word) || '',
        deck, hasDeck: deck.length > 0, deckName: P && P.deckName ? P.deckName + '・' : '',
        power: pd.power != null ? this.short(pd.power) : '—', powerHint: pd.power != null ? '' : '在編組詳情計算',
        profNote: this.jpProfNote(P, true), profGo: !!(P && P.err === 'not_public'), profLoading: !!(P && P.loading) });
    }
    out.jnRes = this.JP_RES.map(g => ({ cat: g[0], items: g[1].map(x => ({ n: x[0], u: x[1], d: x[2] })) }));
    out.jnResNote = this.JP_RES_NOTE;
    return out;
  }
  sdVals(s) {
    if (s.page !== 'sched') return {};
    const D = s.sched, out = { sdLoading: !D && !s.schedErr, sdErr: s.schedErr || '', sdHasErr: !!s.schedErr && !D, sdHas: !!D };
    if (!D) return out;
    const R = D.rule, tab = s.schedTab || 'ev', now = Date.now(), more = +s.schedMore || 0;
    const chip = on => on ? { bg: 'var(--ink-grad)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    const hm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    const fd = t => { const d = new Date(t); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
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
    const SRC = { tw: ['官方已排', this.txt('#15803d')], pred: ['模型預測', this.txt('#b45309')], jp: ['日服未公布・推估', this.txt('#6d28d9')] };   // 文字安全色
    /* 角色、屬性、技能：屬性用 SM_ATTR、技能分類用卡片技能庫同一套 CL_GROUP、團名用 UNITS */
    const AT = a => this.SM_ATTR[a] || [a || '—', 'var(--text-3)'];
    const SKG = k => this.CL_GROUP[k] || [k || '—', 'var(--text-3)'];
    const UK = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
    const unitName = u => ((this.UNITS[UK[u] || u] || {}).n) || u;
    const cardChip = c => ({ img: c.abn ? this.cardImg(c.abn, c.rar) : '', n: this.charName(c.ch) || '#' + c.ch, at: AT(c.at)[0], atC: AT(c.at)[1],
      sk: SKG(c.sk)[0], skC: SKG(c.sk)[1], rar: c.rar === 9 ? '生日卡' : '★' + c.rar, line2: c.rar === 9 && c.sk === 'birthday' ? '生日卡' : (c.rar === 9 ? '生日卡' : '★' + c.rar) + '・' + SKG(c.sk)[0] });
    const charsTxt = list => {
      const ids = [...new Set((list || []).map(x => x[0]))];
      if (ids.length >= 26) return '全部 26 位角色';
      const mem = ids.filter(i => i <= 20), vs = ids.filter(i => i > 20), u = mem.length ? Math.ceil(mem[0] / 4) : 0;
      if (mem.length === 4 && mem.every(i => Math.ceil(i / 4) === u) && vs.length === 6) return unitName(['', 'light_sound', 'idol', 'street', 'theme_park', 'school_refusal'][u]) + ' 4 人＋虛擬歌手 6 人';
      return ids.map(i => this.charName(i) || '#' + i).join('、');
    };
    const unitChars = k => { const L = Object.keys(UK).find(x => UK[x] === k); return L && k !== 'vs' ? unitName(L) + ' 4 人＋虛擬歌手 6 人' : ''; };
    const CR = J.cards || {}, CA = CR.attr || {};
    out.sdTabs = [['ev', '未來活動'], ['ga', '未來卡池'], ['back', '逐期回測'], ['rule', '延遲與規律']].map(([v, n]) => Object.assign({ v, n }, chip(tab === v)));
    out.sdIsEv = tab === 'ev'; out.sdIsGa = tab === 'ga'; out.sdIsBack = tab === 'back'; out.sdIsRule = tab === 'rule';
    out.sdRule = '台服＝日服同一天、同一個當地時刻再加一年（活動 15:00、World Link 20:00；卡池 12:00、生日池 00:00）。現在用的規則：' + (R.activeName || '') + '，延遲 ' + Math.floor(R.lagHours / 24) + ' 天 ' + Math.round(R.lagHours % 24) + ' 小時。' + (J.n ? '日服還沒公布的期數，另外用日服自己的年度規律往後推估 ' + (J.horizonDays >= 360 ? '一年' : J.horizonDays + ' 天') + '，再換成台服時間。' : '');
    out.sdStats = [['已結算活動', R.evHit + '／' + R.evN, pct(R.evHit, R.evN)], ['最近 30 期', R.ev30Hit + '／' + R.ev30N, pct(R.ev30Hit, R.ev30N)], ['官方已排的未來活動', R.schedHit + '／' + R.schedN, pct(R.schedHit, R.schedN)], ['卡池', R.gaHit + '／' + R.gaN, pct(R.gaHit, R.gaN)]].concat(J.n ? [['日服下一期（推估）', J.hit + '／' + J.n, pct(J.hit, J.n)]] : []).map(([n, v, p]) => ({ n, v, p }));
    out.sdBuilt = '資料時間 ' + fd(D.built) + '・日服 master 到第 ' + R.jpLatestEvent + ' 期、台服 master 到第 ' + R.twLatestEvent + ' 期';
    if (tab === 'ev') {
      out.sdEvents = (D.evFuture || []).map(r => ({ id: r[0], n: r[6] === 'jp' ? '（日服未公布）' + (EVN[r[2]] || r[2]) + '・推估' : r[1], t: EVN[r[2]] || r[2], when: fdt(r[3]) + ' – ' + fdt(r[4]), src: (SRC[r[6]] || SRC.pred)[0], srcC: (SRC[r[6]] || SRC.pred)[1],
        agree: r[6] === 'tw' ? (r[8] ? '模型一致' : '與模型不同') : '', agreeC: r[8] ? 'var(--text-3)' : '#dc2626', days: days(r[3]), patch: JSON.stringify({ eiId: r[0] }), isTw: r[6] === 'tw', isJp: r[6] === 'jp', notJp: r[6] !== 'jp',
        jpWhen: r[6] === 'jp' ? '日服推估 ' + fjt(r[9]) + '（' + (r[13] || '') + '）' : '', unit: r[6] === 'jp' ? (r[2] === 'world_bloom' ? 'World Link' + (r[10] && r[10] !== 'none' ? '・' + (UN[r[10]] || r[10]) : '・跨團') : '團體候選：' + (UN[r[10]] || r[10]) + '、' + (UN[r[11]] || r[11]) + '（最久沒輪到的團；混活約 ' + (r[12] || 0) + '%）') : '',
        ...(() => {
          /* 已知期數：日服 master 的加成屬性、加成角色、活動卡；推估期數：屬性候選、加成角色（照第一候選團）、4★ 可能輪空 */
          const info = r[6] !== 'jp' ? (D.evInfo || {})[String(r[0])] : null;
          if (info) {
            const cards = (info[2] || []).map(c => cardChip({ ch: c[1], rar: c[2], at: c[3], sk: c[4], abn: c[5] }));
            return { hasInfo: true, hasPred: false, atN: info[0] ? AT(info[0])[0] : '', atC: AT(info[0])[1], hasAt: !!info[0],
              chars: charsTxt(info[1]), cards, hasCards: cards.length > 0 };
          }
          if (r[6] === 'jp' && r[2] !== 'world_bloom' && Array.isArray(r[14]) && r[14].length) {
            const at = r[14].map(a => ({ n: AT(a)[0], c: AT(a)[1] }));
            return { hasInfo: false, hasPred: true, predAt: at, predAtNote: '屬性候選（左邊最可能；單期回測前兩名 ' + pct(CA.top2, CA.n) + '）',
              predChars: unitChars(r[10]) ? '加成角色（' + (UN[r[10]] || r[10]) + '）：' + unitChars(r[10]) : '',   // 團名放括號：英日介面才能逐段翻
              predSit: r[15] ? '4★ 可能輪空：' + (this.charName(r[15]) || '#' + r[15]) + '（最近剛拿過 4★；回測 ' + ((CR.sitOut || {}).hit || 0) + '／' + ((CR.sitOut || {}).n || 0) + '）' : '' };
          }
          return { hasInfo: false, hasPred: false };
        })() }));
      out.sdEvNote = '每一期的加成屬性、加成角色、活動卡（角色・屬性・技能）照日服 master；「日服未公布・推估」的期數改列屬性候選與 4★ 可能輪空的團員（回測見「延遲與規律」）。「官方已排」是台服 master 裡已經有時間的期數（通常排到半年後），「模型預測」是台服 master 還沒有、用日服時間換算的；「日服未公布・推估」連日服都還沒排，是用日服自己的年度規律（去年同日的下一期、結算後隔兩天 15:00）往後連推的，期數是順號、名稱未知，越後面越不準（見「延遲與規律」的連鎖回測）。點前兩種開活動資料。';
    }
    if (tab === 'ga') {
      const cat = s.schedCat || 'all', GF = D.gaFuture || [];
      const cats = ['all'].concat(Object.keys(D.cats || {}).filter(c => GF.some(g => g[3] === c)));
      out.sdCats = cats.map(c => Object.assign({ v: c, n: c === 'all' ? '全部 ' + GF.length : (D.cats[c].name || c) + ' ' + GF.filter(g => g[3] === c).length }, chip(cat === c)));
      const gl = GF.filter(g => cat === 'all' || g[3] === cat), lim = 60 + more * 60;
      out.sdGachas = gl.slice(0, lim).map(g => ({ id: g[0], n: g[1], t: GTN[g[2]] || g[2], cat: (D.cats[g[3]] || {}).name || g[3], when: fdt(g[4]) + ' – ' + fdt(g[5]), days: days(g[4]),
        pu: (g[6] || []).filter(c => c[3]).map(c => cardChip({ ch: c[1], rar: c[2], abn: c[3], at: c[4], sk: c[5] })), hasPu: (g[6] || []).some(c => c[3]),
        hint: (() => {
          const h = g[9] === 'jp' && Array.isArray(g[13]) ? g[13] : null;
          if (!h || !h.length) return '';
          const at = (h[1] || []).map(a => AT(a)[0]);
          if (h[2] === 'birthday') {
            const who = '新生日卡：' + (this.charName(h[0]) || '#' + h[0]) + '・技能 生日・';
            if (h[3] === 'cycle') return who + '屬性 ' + (at[0] || '—') + '（五年一輪，新一輪照上一輪第一年）';
            if (h[3] === 'repeat') return who + '屬性 ' + (at[0] || '—') + '（照上一輪同一年' + (at.length > 1 ? '；這一輪還沒用過的還有 ' + at.slice(1).join('、') : '') + '）';
            return who + (at.length === 1 ? '屬性 ' + at[0] + '（這一輪只剩這一種沒用過）' : '屬性候選 ' + at.join('、') + '（這一輪還沒用過的）');
          }
          return at.length ? '活動卡池：卡跟著活動的加成屬性，候選 ' + at.join(' → ') : '';
        })(),
        ev: g[7] ? '第 ' + g[7] + ' 期' : '', hasEv: !!g[7] && g[9] !== 'jp', evTxt: g[7] && g[9] === 'jp' ? '第 ' + g[7] + ' 期（推估）' : '', evPatch: JSON.stringify({ eiId: g[7] }), src: (SRC[g[9]] || SRC.pred)[0], srcC: (SRC[g[9]] || SRC.pred)[1],
        man: g[9] === 'jp' ? '' : g[8] == null ? '站上列表沒有' : g[8] === 0 ? '站上列表一致' : '站上列表差 ' + sg(g[8]) + ' 天', manC: g[8] == null ? 'var(--text-3)' : g[8] === 0 ? 'var(--ok)' : 'var(--bad)',
        jpWhen: g[9] === 'jp' ? '日服推估 ' + fjt(g[11]) + '・規則：' + (g[12] || '') : '',
        conf: g[9] !== 'tw' ? '信心 ' + Math.round((g[10] || 0) * 100) + '%' : '' }));
      out.sdGaMore = gl.length > lim; out.sdGaMoreN = gl.length - lim;
      out.sdGaNote = '卡池照日服名稱分類，每一類從過去台服實際開放時間學一個修正量（周年、新春、禮物這類台服常自己排）；「站上列表」是卡池列表頁手動維護的台服排程，差幾天就標出來給站方核對。「日服未公布・推估」是連日服都還沒開的池：每一類用回測最準的那條規律往後推（活動池跟著推估的活動、生日池照生日前 4 天、通行證每月第一個週一、周年與新春照去年同日），名稱是照格式推的，PU 卡未知。';
    }
    if (tab === 'back') {
      const bl = (D.evBack || []).filter(r => !s.schedMiss || !r[8] || r[9]), lim = 60 + more * 60;
      out.sdBack = bl.slice(0, lim).map(r => ({ no: '第 ' + r[0] + ' 期', n: r[1], t: EVN[r[2]] || '', jp: fd(r[3]), pred: fdt(r[5]), act: fdt(r[4]), rule: RULEN[r[6]] || r[6], res: r[8] ? '命中' : '偏差 ' + sg(r[7]) + ' 小時', rc: r[8] ? '#15803d' : '#dc2626', len: r[9] ? '長度差 ' + sg(r[9]) + ' 小時' : '', future: r[4] > now ? '（官方已排，尚未開始）' : '' }));
      out.sdBackMore = bl.length > lim; out.sdBackMoreN = bl.length - lim; out.sdMissBtn = s.schedMiss ? '顯示全部' : '只看偏差'; out.sdMissOn = !!s.schedMiss;
      out.sdBackNote = '每一期只用「它之前 ' + R.window + ' 期」的命中率挑規則（四條候選：同一天加一年、加 365 天、加 366 天、照上一期的延遲），再把日服時間換成預測，跟台服 master 的實際開始時間比；一小時內算命中。長度差是台服活動期間比日服長或短多少。';
      out.sdGaBack = (D.gaBack || []).map(r => ({ id: r[0], n: r[1], cat: (D.cats[r[3]] || {}).name || r[3], jp: fd(r[4]), pred: fdt(r[6]), act: fdt(r[5]), res: r[8] ? '命中' : '偏差 ' + sg(r[7]) + ' 小時', rc: r[8] ? '#15803d' : '#dc2626' }));
      const jl = (D.jpBack || []).filter(r => !s.schedMiss || !r[7] || !r[9]);
      out.sdJpBack = jl.slice(0, lim).map(r => ({ no: '第 ' + r[0] + ' 期', n: r[1], t: EVN[r[2]] || '', act: fjt(r[3]), pred: fjt(r[4]), rule: r[5] === 'tpl' ? '去年同日的下一期' : '結算後隔兩天 15:00', res: r[7] ? '命中' : '偏差 ' + sg(Math.round(r[6] / 24 * 10) / 10) + ' 天', rc: r[7] ? '#15803d' : '#dc2626',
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
          '4★：單團活動每期 3 張、屬性都是加成屬性。最近剛拿過 4★ 的團員最常輪空：' + ((CR.sitOut || {}).hit || 0) + '／' + ((CR.sitOut || {}).n || 0) + '（亂猜 25%）',
          '4★ 技能（最近 ' + (CR.skillWindow || 40) + ' 期，出現的期數）：' + (CR.skills || []).map(x => SKG(x[0])[0] + ' ' + x[1]).join('、') + '；同一期很少重複，所以多半是其中三種各一張',
          '生日卡：技能一律是生日；屬性每個角色五年一輪、五種各一次（' + ((CR.bday || {}).ok || 0) + '／' + ((CR.bday || {}).cycles || 0) + ' 輪），第六年起跟五年前同一個（' + ((CR.bday || {}).repHit || 0) + '／' + ((CR.bday || {}).repN || 0) + '）'];
        out.sdChain = (J.chainBuckets || []).map(b => ({ k: '往後第 ' + b[0] + '–' + b[1] + ' 期', n: b[2] + ' 次', d1: pct(b[3], b[2]), d3: pct(b[5], b[2]), t: pct(b[4], b[2]) }));
        out.sdGaRules = Object.keys(J.gaRules || {}).map(c => J.gaRules[c]).filter(r => r.n >= 3).sort((a, b) => b.n - a.n).map(r => ({ n: r.catName, rule: r.name, s: r.hit + '／' + r.n, useC: r.hit * 10 >= r.n * 3 ? '#15803d' : 'var(--text-3)', use: r.hit * 10 >= r.n * 3 ? '採用' : '太不準，不推估' }));
        out.sdJpNote = '連鎖回測：從 2024 年起的每一期當起點，只用它之前的資料往後連推 ' + ((J.chainBuckets || []).slice(-1)[0] || [])[1] + ' 期（推估的期再當下一期的上一期），逐期跟實際比。越遠越不準是正常的：長度差一天就整條往後移一天。卡池的規則是每一類只看最近 24 個樣本挑的（排程改制過，舊規律不算數）。';
      }
      out.sdMethod = '做法：台服與日服的活動、卡池 id 與素材名完全相同，所以每一期都能一對一配對。對每一期，只拿它之前的期數來估延遲（四條候選規則各算一次近期命中率，挑最高的），再預測這一期並跟實際比；這樣逐期往前驗證，就不會拿未來的資料偷看。延遲歷史裡 +366 天的那幾段，正是跨過 2/29 的年份——「同一天加一年」自然吃下這個差異。卡池另依名稱分類，每一類從過去的偏差學修正量（眾數、至少兩個樣本且過半才採用）。';
    }
    return out;
  }
  eiRows() {
    const d = this.state.evInfo; if (!d) return [];
    if (!this._eiRows || this._eiRowsSrc !== d) {
      this._eiRowsSrc = d;
      this._eiRows = (d.ev || []).map(r => ({ id: r[0], name: r[1], type: r[2], unit: r[3], abn: r[4], s: r[5], a: r[6], r: r[7], d: r[8], c: r[9], de: r[10], attr: r[11], chars: r[12] || [], cards: r[13] || [], rw: r[14], wl: r[15] || [], teams: r[16] || [], m1: r[17], m2: r[18], theme: r[19], vl: r[20] }));
    }
    return this._eiRows;
  }
  eiAuto(rows) {
    const now = Date.now();
    return rows.find(e => e.s <= now && now < e.c) || rows.filter(e => e.s > now).sort((a, b) => a.s - b.s)[0] || rows.filter(e => e.s <= now).sort((a, b) => b.s - a.s)[0] || rows[rows.length - 1];
  }
  eiVals(s) {
    if (s.page !== 'evinfo') return {};
    const rows = this.eiRows(), out = { eiLoading: !rows.length && !s.evInfoErr, eiErr: s.evInfoErr || '', eiHasErr: !!s.evInfoErr && !rows.length, eiHas: rows.length > 0 };
    if (!rows.length) return out;
    const now = Date.now(), cur = this.eiAuto(rows);
    const ev = rows.find(e => e.id === +s.eiId) || cur;
    const idx = rows.indexOf(ev), prev = rows[idx - 1], next = rows[idx + 1];
    const f = ms => { if (!ms) return '—'; const t = new Date(ms); return (t.getMonth() + 1) + '/' + t.getDate() + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
    const fd = ms => { if (!ms) return '—'; const t = new Date(ms); return t.getFullYear() + '/' + (t.getMonth() + 1) + '/' + t.getDate(); };
    const chip = (on, c) => on ? { bg: c || 'var(--ink-grad)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' };
    out.eiId = ev.id; out.eiName = ev.name; out.eiNo = '第 ' + ev.id + ' 期';
    out.eiType = (this.DV_EV_TYPES[ev.type] || [ev.type])[0]; out.eiTypeColor = (this.DV_EV_TYPES[ev.type] || ['', '#8b93ac'])[1]; out.eiTypeFg = this.fgOn(out.eiTypeColor);
    out.eiUnit = ev.unit ? this.UNITS[ev.unit].n : (ev.type === 'world_bloom' ? 'World Link' : '混活');
    out.eiLogo = ev.abn ? this.ASSET + '/event/' + ev.abn + '/logo/logo.webp' : ''; out.eiHasLogo = !!ev.abn;
    out.eiBg = ev.abn ? this.ASSET + '/event/' + ev.abn + '/screen/bg.webp' : '';
    const phase = now < ev.s ? ['未開始', '距開始 ' + this.dur(ev.s - now), '#8b93ac'] : now < ev.a ? ['進行中', '距結算 ' + this.dur(ev.a - now), 'var(--ok)'] : now < ev.r ? ['結算中', '排名公布 ' + f(ev.r), '#b07500'] : now < ev.c ? ['已結算', '活動結束 ' + f(ev.c), '#d6336c'] : ['已結束', fd(ev.s) + ' – ' + fd(ev.c), '#5d6884'];
    out.eiPhase = phase[0]; out.eiPhaseSub = phase[1]; out.eiPhaseColor = phase[2];
    out.eiRange = fd(ev.s) + ' – ' + fd(ev.a) + (ev.c && ev.c !== ev.a ? '（' + this.md(new Date(ev.c)) + ' 關閉）' : '');   // 期間終點跟活動總覽一樣用結算時間
    out.eiPrevN = prev ? '← 第 ' + prev.id + ' 期' : ''; out.eiPrevId = prev ? prev.id : 0; out.eiNextN = next ? '第 ' + next.id + ' 期 →' : ''; out.eiNextId = next ? next.id : 0;
    out.eiCurId = cur.id; out.eiIsCur = cur.id === ev.id; out.eiCurN = cur.id === ev.id ? '' : '回到本期（第 ' + cur.id + ' 期）';
    const q = String(s.eiQ || '').trim().toLowerCase();
    out.eiQ = s.eiQ || ''; out.eiResults = q ? rows.filter(e => e.name.toLowerCase().includes(q) || String(e.id) === q).slice(-12).reverse().map(e => ({ id: e.id, n: '第 ' + e.id + ' 期・' + e.name, sub: fd(e.s) + '・' + (this.DV_EV_TYPES[e.type] || [e.type])[0] })) : [];
    { const allN = q ? rows.filter(e => e.name.toLowerCase().includes(q) || String(e.id) === q).length : 0;
      out.eiNoResults = !!q && !allN; out.eiMoreN = allN > 12 ? '還有 ' + (allN - 12) + ' 筆，請輸入更精確的關鍵字' : ''; }
    out.eiHasResults = out.eiResults.length > 0;
    /* 時程 */
    const tl = [{ t: ev.s, n: '活動開始', d: '開始累積活動 P、活動商店開放' }];
    if (ev.type === 'cheerful_carnival') { if (ev.m1) tl.push({ t: ev.m1, n: '中場發表 ①', d: '嘉年華隊伍第一次中間結果' }); if (ev.m2) tl.push({ t: ev.m2, n: '中場發表 ②', d: '第二次中間結果' }); }
    if (ev.type === 'world_bloom') ev.wl.forEach(ch => tl.push({ t: ch[2], n: '第 ' + ch[0] + ' 章開始', d: (this.charName(ch[1]) || '#' + ch[1]) + ' 章節，' + f(ch[3]) + ' 結算' }));
    tl.push({ t: ev.a, n: '結算', d: '停止計分，之後的場次不算活動 P' }, { t: ev.r, n: '排名公布', d: '最終排名與榜線確定' }, { t: ev.d, n: '獎勵發放', d: '排名獎勵（稱號、水晶、素材）入帳' }, { t: ev.c, n: '活動結束', d: '活動頁面關閉' }, { t: ev.de, n: '活動商店截止', d: '活動 P 兌換到此為止，記得換完' });
    // 先去掉沒有時間的項目再排序、再找「現在」：以前在沒過濾的列表上算序號，舊活動缺 ev.de 時高亮會偏一格
    const tl2 = tl.filter(x => x.t).sort((a, b) => a.t - b.t);
    let curIdx = -1; tl2.forEach((x, i) => { if (x.t <= now) curIdx = i; });
    out.eiTimeline = tl2.map((x, i) => ({ n: x.n + (i === curIdx ? '（現在）' : ''), d: x.d, t: f(x.t), full: fd(x.t) + ' ' + f(x.t).split(' ')[1], done: x.t <= now, cur: i === curIdx, after: x.t > ev.a, bt: x.t > ev.a ? '1px dashed var(--border-2)' : '1px solid var(--border)', dot: x.t <= now ? (i === curIdx ? 'var(--accent)' : 'var(--text-3)') : 'var(--border-2)', fg: x.t <= now ? 'var(--text)' : 'var(--text-2)' }));
    const total = ev.a - ev.s; out.eiProg = total > 0 ? Math.max(0, Math.min(100, Math.round((now - ev.s) / total * 100))) + '%' : '0%';
    /* 加成 */
    const A = this.SM_ATTR[ev.attr]; out.eiAttr = A ? A[0] : (ev.attr || '—'); out.eiAttrColor = A ? A[1] : '#8b93ac'; out.eiHasAttr = !!ev.attr;
    // 虛擬歌手的團名只在整組前面寫一次（以前每個 chip 都帶「（Leo/need）」，一人一整行）
    out.eiChars = ev.chars.map(([cid, u]) => ({ n: this.charName(cid) || '#' + cid, img: this.charaSd(cid), col: this.CHARA_COLOR[cid] || 'var(--border)' }));
    { const vu = ev.chars.map(c => c[1]).find((u, i) => ev.chars[i][0] > 20 && u && u !== 'vs'); out.eiVsUnit = vu && this.UNITS[vu] ? 'VS（' + this.UNITS[vu].n + ' 版）' : ''; }
    out.eiHasChars = out.eiChars.length > 0;
    out.eiBonusHead = ev.attr && ev.chars.length ? '屬性＋角色各 +25%' : ev.attr ? '屬性 +25%' : ev.chars.length ? '角色 +25%' : '依活動規則';
    out.eiBonusNote = ev.attr ? '隊上每張同屬性卡 +25%、每張加成角色的卡 +25%，兩者都中 +50%；當期活動卡另外加（見下）。' : '這期沒有屬性加成資料。';
    /* 活動卡 */
    const rar = r => r === 9 ? '生日' : '★' + r;
    const card = c => ({ id: c[0], img: c[4] ? this.cardImg(c[4], c[2]) : '', n: c[5] || ('#' + c[0]), ch: this.charName(c[1]) || '', rar: rar(c[2]), attrColor: (this.SM_ATTR[['cool', 'happy', 'mysterious', 'cute', 'pure'][c[3]]] || ['', '#8b93ac'])[1],
      patch: JSON.stringify({ dbPick: { kind: 'card', id: c[0] } }),
      bonus: c[6] ? '+' + c[6] + '%' + (c[7] ? '（隊長 +' + c[7] + '%）' : '') : '無加成', col: this.CHARA_COLOR[c[1]] || 'var(--border)' });
    out.eiGachaCards = ev.cards.filter(c => !c[8]).map(card); out.eiShopCards = ev.cards.filter(c => c[8]).map(card);
    out.eiHasGachaCards = out.eiGachaCards.length > 0; out.eiHasShopCards = out.eiShopCards.length > 0;
    out.eiCardsNote = ev.cards.length ? '抽卡取得的是當期卡池的 ★4（WL 為各章節角色卡），活動商店的 ★3／★2 用活動 P 兌換（排名獎勵不送卡）。' : '這期還沒有活動卡資料。';
    const gs = (s.gachas || []).filter(g => String(g.eid) === String(ev.id)).map(g => { const tn = this.tone(g.t), a = this.pd(g.s), b = this.pd(g.e); const pk = (s.gachaPk || {})[String(g.id)]; return { gid: String(g.id || ''), n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, range: this.md(a) + ' – ' + this.md(b), pu: pk ? pk.cards.map(c => ({ img: this.cardImg(c[4], c[2]), n: c[5], ch: this.charName(c[1]) || '', chS: this.charShort(c[1]) || this.charName(c[1]) || '' })) : [], hasPu: !!(pk && pk.cards.length) }; });
    out.eiGachas = gs; out.eiHasGachas = gs.length > 0;
    /* 排名獎勵 */
    const D = s.evInfo, tiers = (D.rw || {})[ev.rw] || [], items = D.it || [], hn = D.hn || {}, hg = D.hg || {}, mn = D.mn || {}, tk = D.tk || {}, pf = D.pf || {}, AS = this.ASSET;
    /* 道具的名稱與圖都從 master 來（build-event-info.py 帶過來）：稱號用底圖＋名次圖，其他用遊戲內縮圖 */
    const itemOf = i => { const it = items[i] || ['', 0, 0]; const [t, id, q] = it, x = q ? '×' + this.n(q) : '';
      if (t === 'honor') { const h = hn[id] || [], g = hg[h[1]] || []; const ranked = /^(第\s*\d+\s*名|TOP\s*\d+)$/i.test(h[0] || '');
        return { n: (g[0] ? g[0] + '・' : '') + (h[0] || '稱號 #' + id), img: g[1] ? AS + '/honor/' + g[1] + '/degree_main.webp' : '', rank: ranked && h[2] ? AS + '/honor/' + h[2] + '/rank_main.webp' : '', honor: !!g[1], thumb: false, q: '' }; }
      if (t === 'jewel') return { n: '水晶', img: AS + '/thumbnail/common_material/jewel.webp', thumb: true, q: x };
      if (t === 'coin') return { n: '金幣', img: AS + '/thumbnail/common_material/coin.webp', thumb: true, q: x };
      if (t === 'skill_practice_ticket') return { n: tk[id] || ('技能升級譜 #' + id), img: AS + '/thumbnail/skill_practice_ticket/ticket' + id + '.webp', thumb: true, q: x };
      if (t === 'material') return { n: mn[id] || ('素材 #' + id), img: AS + '/thumbnail/material/material' + id + '.webp', thumb: true, q: x };
      if (t === 'player_frame') { const f = pf[id] || []; return { n: (f[0] || '頭像框') + (f[1] ? '・' + (this.charName(f[1]) || '#' + f[1]) : ''), img: f[1] ? this.charaSd(f[1]) : '', thumb: !!f[1], q: '' }; }
      return { n: t + ' #' + id, img: '', thumb: false, q: x }; };
    out.eiRewards = tiers.map(t => ({ rank: t[0] === t[1] ? '第 ' + this.n(t[0]) + ' 名' : this.n(t[0]) + ' – ' + this.n(t[1]) + ' 名', top: t[1] <= 10, bg: t[1] <= 10 ? 'color-mix(in oklab,var(--accent) 7%,transparent)' : 'transparent', items: t[2].map(itemOf) }));
    // 不再用 520px 的內層捲動（手機捲動會卡住）：預設前 6 段，按鈕展開全部
    out.eiRewardsShown = s.eiRwAll ? out.eiRewards : out.eiRewards.slice(0, 6);
    out.eiRwMore = out.eiRewards.length > 6 ? (s.eiRwAll ? '收起' : '顯示全部（' + out.eiRewards.length + ' 段）') : '';
    out.eiHasRewards = out.eiRewards.length > 0; out.eiRewardNote = out.eiRewards.length ? '依台服 master 的排名獎勵區間；稱號依名次分段，水晶與技能練習券各段不同。' : '這期還沒有排名獎勵資料。';
    /* WL 章節、嘉年華 */
    out.eiIsWl = ev.type === 'world_bloom'; out.eiWl = ev.wl.map(ch => ({ no: '第 ' + ch[0] + ' 章', n: this.charName(ch[1]) || '#' + ch[1], img: this.charaSd(ch[1]), t: fd(ch[2]) + ' ' + f(ch[2]).split(' ')[1] + ' – ' + fd(ch[3]) + ' ' + f(ch[3]).split(' ')[1], cur: now >= ch[2] && now < ch[4], done: now >= ch[4] }));
    out.eiIsCc = ev.type === 'cheerful_carnival'; out.eiTeams = ev.teams.map(t => ({ n: t[1] })); out.eiTheme = ev.theme || '';
    out.eiStoryPatch = JSON.stringify({ stTab: 'event', stEvent: ev.id, dbq: '' });
    out.eiBorderPatch = JSON.stringify({ pastEv: String(ev.id) });
    // 上一期／下一期直接寫出期數（以前固定文字，看不出會切到哪一期）
    out.eiChips = [['cur', '本期'], ['prev', prev ? out.eiPrevN : '上一期'], ['next', next ? out.eiNextN : '下一期']].map(([v, n]) => Object.assign({ v, n, dis: (v === 'prev' && !prev) || (v === 'next' && !next) }, chip(v === 'cur' && cur.id === ev.id)));
    return out;
  }

  /* ===== 理論技能倍率表 =====
     數字在建置時就算好（tools/build-skill-table.py → data/skill-table.js）：日服 cards master 有 34 MB，
     不可能在瀏覽器裡算；這裡只負責把兩服的結果排成表、把選中的格攤成兩排卡。 */
  SM_ATTR = { cute: ['可愛', this.txt('#ff6ba0')], cool: ['帥氣', this.txt('#4d8ef5')], pure: ['純真', this.txt('#7fcf3f')], happy: ['快樂', this.txt('#ffaa1c')], mysterious: ['神秘', this.txt('#9d62d8')] };   // 文字安全色（txt）
  SM_SKT = { 15: '團分', 16: '團分', 17: '團分', 18: '團分', 19: '團分', 22: '角色等級型', 23: '吸技', 24: '混團' };
  loadSkillTable() {
    return this.dbRun('skillTable', async () => {
      const m = await import(scData('skill-table.js'));
      return m.SKILL_TABLE;
    });
  }
  /* ===== 我的卡：用建置時同一套規則，算使用者手上（收集率頁勾選的）卡在每一格能組到多少 =====
     pool 一列 = [id, 角色, 本團, 屬性, 稀有度, VS 支援團, basic, 團分每人, 團分條件團, 吸技比例, 吸技上限, 混團表]，
     規則與 tools/build-skill-table.py 的 team_values／mult_of 逐行對應，改一邊要改另一邊。 */
  smUnitsOf(r) { return r[1] <= 20 ? [r[2]] : (r[5] >= 0 ? [5, r[5]] : [5]); }
  smRound(x) { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); }   // Python round：五成雙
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
      if (r[9]) { let best = 0; base.forEach((b, j) => { if (j !== i && b > best) best = b; }); v += Math.min(r[10], this.smRound(best * r[9] / 100)); }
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
      const per = Array.from(byChar.values()).map(lst => lst.sort((x, y) => y[0] - x[0] || y[1][4] - x[1][4])[0]).sort((x, y) => y[0] - x[0]);
      team = per.slice(0, 5).map(x => x[1]);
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
    const uColor = u => (this.UNITS[uKey(u)] || {}).c || '#8b93ac';
    const aName = a => (this.SM_ATTR[a] || [a])[0], aColor = a => (this.SM_ATTR[a] || [a, '#8b93ac'])[1];
    const nmOf = {}; (s.rateCards || []).forEach(x => { nmOf[x[0]] = x[7]; });   // 日服那排盡量用台服卡名
    const fmt = m => m == null ? '—' : m.toFixed(2);
    const cell = (k, tw, jp) => {
      const a = tw ? tw.m : null, b = jp ? jp.m : null;
      const d = (a != null && b != null) ? Math.round((b - a) * 100) / 100 : 0;
      const on = s.smPick === k, me = mine(k);
      return { k, tw: fmt(a), jp: fmt(b), delta: d > 0 ? '+' + d.toFixed(2) : '', jpColor: d > 0 ? this.txt('#e0533a') : 'var(--text-3)',
        mine: hasOwn ? (me && me.cards.length === 5 ? '我 ' + fmt(me.m) : '我 —') : '',
        bg: on ? 'color-mix(in oklab,var(--accent) 14%,transparent)' : 'transparent', ring: on ? 'inset 0 0 0 2px var(--accent)' : 'none' };
    };
    out.smAttrs = T.attrs.map(a => ({ name: aName(a), color: aColor(a) }));
    out.smRows = T.units.map(u => ({ name: uName(u), color: uColor(u), cells: T.attrs.map(a => cell(u + ':' + a, T.tw.cells[u + ':' + a], T.jp.cells[u + ':' + a])) }));
    out.smUnitRows = T.units.map(u => Object.assign({ name: uName(u), color: uColor(u) }, cell('u:' + u, T.tw.unit[u], T.jp.unit[u])));
    out.smAttrRows = T.attrs.map(a => Object.assign({ name: aName(a), color: aColor(a) }, cell('a:' + a, T.tw.attr[a], T.jp.attr[a])));
    const built = T.builtAt ? new Date(T.builtAt) : null;
    out.smMeta = '台服 ' + T.tw.cards + ' 張・日服 ' + T.jp.cards + ' 張（領先 ' + Math.max(0, T.jp.cards - T.tw.cards) + ' 張）' +
      (built ? '・資料 ' + built.getFullYear() + '/' + String(built.getMonth() + 1).padStart(2, '0') + '/' + String(built.getDate()).padStart(2, '0') : '');
    out.smAssume = '技能全 SL' + (T.sl || 4) + '、角色等級 ' + (T.charRank || 100) + '、特訓後技能；倍率 ＝（隊長 ＋ 100 ＋ 其餘四人合計 ÷ 5）÷ 100，與計算中心的推隊倍率同一條公式。團分卡依同團人數加成、角色等級型取等級 ' + (T.charRank || 100) + ' 的檔、吸技卡取隊友最高技能的比例（有上限），都照隊伍實際組成算。';
    const k = s.smPick;
    if (k) {
      let tw, jp, title;
      if (k.startsWith('u:')) { const u = k.slice(2); tw = T.tw.unit[u]; jp = T.jp.unit[u]; title = uName(u) + '・不限屬性'; }
      else if (k.startsWith('a:')) { const at = k.slice(2); tw = T.tw.attr[at]; jp = T.jp.attr[at]; title = aName(at) + '・不限團體'; }
      else { const [u, at] = k.split(':'); tw = T.tw.cells[k]; jp = T.jp.cells[k]; title = uName(u) + '・' + aName(at) + '（同團同色）'; }
      const card = (d, isJp) => ({
        name: nmOf[d.id] || d.n, ch: this.charName(d.ch), img: this.cardImg(d.jkt, d.r), v: d.v + '%',
        type: this.SM_SKT[d.sk] || '', isNew: !!(isJp && d.new), rar: d.r === 9 ? '生日' : '★' + d.r, color: this.CHARA_COLOR[d.ch] || 'var(--border)',
        owned: hasOwn && own.has(d.id), missing: hasOwn && !own.has(d.id) && !(isJp && d.new)
      });
      const deck = (c, isJp) => !c ? [] : c.deck.map((d, i) => Object.assign(card(d, isJp), { lead: i === 0, idx: i + 1 }));
      /* 同倍率替代卡：建置時已算好「換上去整隊倍率不變」的卡與它能頂的位子（s = 隊伍索引） */
      const alts = (c, isJp) => (!c || !c.alts) ? [] : c.alts.map(x => Object.assign(card(x, isJp), { slots: '可換第 ' + x.s.map(i => i + 1).join('、') + ' 張' }));
      const pool = c => (c && c.n4 != null) ? ('可用 ★4 ' + c.n4 + ' 張・' + c.chars + ' 位角色') : '';
      const twA = alts(tw, false), jpA = alts(jp, true);
      /* 我的卡：持有清單裡符合這格條件的卡組出的最佳隊（卡名、圖從 cards-index 拿） */
      const rowOf = {}; (s.rateCards || []).forEach(x => { rowOf[x[0]] = x; });
      let my = null;
      const me = mine(k);
      if (me) {
        const full = me.cards.length === 5;
        my = {
          m: full ? fmt(me.m) : '—', full, short: !full, shortText: full ? '' : ('持有的卡只有 ' + me.n + ' 張符合這格（' + me.chars + ' 位角色），湊不到五人'),
          pool: '持有 ' + me.n + ' 張符合・' + me.chars + ' 位角色', empty: me.cards.length === 0,
          deck: me.cards.map((r, i) => { const x = rowOf[r[0]]; return {
            lead: i === 0, idx: i + 1, name: x ? x[7] : ('#' + r[0]), ch: this.charName(r[1]), img: x ? this.cardImg(x[8], r[4]) : '', v: me.values[i] + '%',
            type: r[7] ? '團分' : (r[9] ? '吸技' : (r[11] ? '混團' : '')), rar: r[4] === 9 ? '生日' : '★' + r[4], color: this.CHARA_COLOR[r[1]] || 'var(--border)', owned: true, missing: false }; })
        };
      }
      out.smPick = { title, twM: fmt(tw && tw.m), jpM: fmt(jp && jp.m), twDeck: deck(tw, false), jpDeck: deck(jp, true), twPool: pool(tw), jpPool: pool(jp),
        twEmpty: !tw, jpEmpty: !jp, jpNew: jp ? jp.deck.filter(d => d.new).length : 0,
        twAlts: twA, jpAlts: jpA, twAltN: twA.length, jpAltN: jpA.length, twHasAlts: twA.length > 0, jpHasAlts: jpA.length > 0,
        twNoAlts: !!tw && twA.length === 0, jpNoAlts: !!jp && jpA.length === 0,
        mine: my, noOwn: !hasOwn };
    }
    out.smHasPick = !!out.smPick;
    return out;
  }
  qzPool(kind) {
    const s = this.state, units = s.qzUnits || [];
    if (kind === 'who') {
      const rar = s.qzRar || [];
      return (s.rateCards || []).filter(r => r[8] && (!rar.length || rar.includes(r[2])) && (!units.length || units.includes(this.charUnit(r[1]))));
    }
    return (s.songs || []).filter(x => x.jkt && (!units.length || (x.units || []).some(u => units.includes(u))));
  }
  qzShuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = b[i]; b[i] = b[j]; b[j] = t; } return b; }
  qzStart(kind) {
    const s = this.state, pool = this.qzPool(kind), need = kind === 'who' ? this.QZ_ROUNDS : Math.max(this.QZ_ROUNDS, s.qzOpts || 6);
    if (pool.length < need) { this._toast('符合條件的題庫不夠（' + pool.length + '），放寬篩選再試'); return; }
    const picked = this.qzShuffle(pool).slice(0, this.QZ_ROUNDS);
    const rounds = picked.map(x => {
      if (kind === 'who') {
        const trained = (x[2] === 3 || x[2] === 4) && Math.random() < 0.5;
        const base = this.ASSET + '/character/member/' + x[8] + '/card_' + (trained ? 'after_training' : 'normal');
        // 先試 webp（小很多），沒有再退回實測存在的 png
        return { id: x[0], answer: x[1], name: this.charName(x[1]), title: x[7], urls: [base + '.webp', base + '.png'], thumb: this.cardImg(x[8], x[2]) };
      }
      const others = this.qzShuffle(pool.filter(y => y.id !== x.id)).slice(0, Math.max(1, (s.qzOpts || 6) - 1));
      const jk = this.ASSET + '/music/jacket/' + x.jkt + '/' + x.jkt + '.webp';
      return { id: x.id, answer: x.id, name: x.title, title: x.composer || '', urls: [jk], thumb: jk,
        options: this.qzShuffle(others.concat([x])).map(y => ({ id: y.id, n: y.title })) };
    });
    this.qzQuit(false);
    this.setState({ qz: { kind, phase: 'play', i: 0, rounds, strikes: 0, wrong: [], combo: 0, score: 0, results: [], fb: null, t0: 0, left: s.qzTime || 0, img: '', crop: null, distort: 'none', loading: true } }, () => this.qzLoadRound());
  }
  qzLoadRound() {
    const q = this.state.qz; if (!q || q.phase !== 'play') return;
    const r = q.rounds[q.i]; if (!r) return;
    const frac = (this.QZ_DIFF[this.state.qzDiff] || this.QZ_DIFF.normal)[1];
    const tryUrl = k => {
      if (k >= r.urls.length) { this.qzSkip(); return; }   // 每種副檔名都沒有：這題跳過
      const im = new Image();
      im.onload = () => {
        const cur = this.state.qz; if (!cur || cur.phase !== 'play' || cur.rounds[cur.i] !== r) return;
        const w = im.naturalWidth || 1, h = im.naturalHeight || 1, side = Math.max(24, Math.round(Math.min(w, h) * frac));
        const x = Math.round(Math.random() * Math.max(0, w - side)), y = Math.round(Math.random() * Math.max(0, h - side));
        const distort = this.state.qzDiff === 'extreme' ? this.qzShuffle(['none', 'gray', 'invert', 'hue', 'flipH', 'flipV'])[0] : 'none';
        this.setState({ qz: Object.assign({}, cur, { img: r.urls[k], crop: { x, y, side, w, h }, loading: false, t0: Date.now(), left: this.state.qzTime || 0, distort }) }, () => this.qzTick());
        const nx = cur.rounds[cur.i + 1]; if (nx) { const pre = new Image(); pre.src = nx.urls[0]; }   // 預載下一題，換題不用等
      };
      im.onerror = () => tryUrl(k + 1);
      im.src = r.urls[k];
    };
    tryUrl(0);
  }
  qzTick() {
    clearInterval(this._qzT);
    if (!(this.state.qzTime > 0)) return;
    this._qzT = setInterval(() => {
      const q = this.state.qz; if (!q || q.phase !== 'play' || q.fb || q.loading) return;
      const left = Math.max(0, (this.state.qzTime || 0) - (Date.now() - q.t0) / 1000);
      if (left <= 0) { clearInterval(this._qzT); this.qzAnswer(null); return; }
      this.setState({ qz: Object.assign({}, q, { left }) });
    }, 250);
  }
  qzSkip() {
    const q = this.state.qz; if (!q) return;
    const r = q.rounds[q.i];
    const results = q.results.concat([{ round: q.i + 1, name: r.name, title: r.title, thumb: r.thumb, guess: '（圖片無法載入，略過）', ok: false, pts: 0, sec: 0 }]);
    this.setState({ qz: Object.assign({}, q, { results }) }, () => this.qzNext());
  }
  qzAnswer(id) {
    const q = this.state.qz; if (!q || q.phase !== 'play' || q.fb || q.loading) return;
    const r = q.rounds[q.i], sec = (Date.now() - q.t0) / 1000;
    const ok = id != null && id === r.answer;
    const guessName = id == null ? '（超時）' : (q.kind === 'who' ? this.charName(id) : (((r.options || []).find(o => o.id === id) || {}).n || ''));
    if (!ok && id != null && q.strikes < 2) {   // 還有機會：記一次錯，把那個選項灰掉
      this.setState({ qz: Object.assign({}, q, { strikes: q.strikes + 1, wrong: (q.wrong || []).concat([id]) }) });
      return;
    }
    clearInterval(this._qzT);
    const mult = (this.QZ_DIFF[this.state.qzDiff] || this.QZ_DIFF.normal)[2];
    const tf = this.state.qzTime > 0 ? Math.max(0.5, 1 - 0.5 * sec / this.state.qzTime) : 1;
    const pts = ok ? Math.round(1000 * mult * tf * (1 - 0.3 * q.strikes)) : 0;
    const results = q.results.concat([{ round: q.i + 1, name: r.name, title: r.title, thumb: r.thumb, guess: guessName, ok, pts, sec: Math.round(sec * 10) / 10 }]);
    this.setState({ qz: Object.assign({}, q, { fb: { ok, pts, guess: guessName }, score: q.score + pts, combo: ok ? q.combo + 1 : 0, results }) });
    clearTimeout(this._qzN); this._qzN = setTimeout(() => this.qzNext(), 2600);
  }
  qzNext() {
    clearTimeout(this._qzN);
    const q = this.state.qz; if (!q || q.phase !== 'play') return;
    const i = q.i + 1;
    if (i >= q.rounds.length) {
      const best = Math.max(q.score, +((this.state.qzBest || {})[q.kind] || 0));
      const qzBest = Object.assign({}, this.state.qzBest, { [q.kind]: best });
      try { localStorage.setItem('sekai-quiz-best-' + q.kind, String(best)); } catch (e) {}
      this.setState({ qz: Object.assign({}, q, { phase: 'result', fb: null }), qzBest });
      return;
    }
    this.setState({ qz: Object.assign({}, q, { i, strikes: 0, wrong: [], fb: null, img: '', crop: null, loading: true, t0: 0 }) }, () => this.qzLoadRound());
  }
  qzQuit(reset) {
    clearInterval(this._qzT); clearTimeout(this._qzN);
    if (reset !== false && this.state.qz) this.setState({ qz: null });
  }
  qzVals(s) {
    const p = s.page; if (p !== 'guesswho' && p !== 'guessjacket') return {};
    const kind = p === 'guesswho' ? 'who' : 'jacket', q = s.qz && s.qz.kind === kind ? s.qz : null;
    const chip = (on, c) => ({ bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
    const pool = this.qzPool(kind);
    const busy = kind === 'who' ? (s.rateLoad && !(s.rateCards || []).length) : (s.songLoad && !(s.songs || []).length);
    const best = +((s.qzBest || {})[kind] || 0);
    const out = {
      qzIsWho: kind === 'who', qzIsJacket: kind === 'jacket',
      qzSetup: !q, qzPlay: !!q && q.phase === 'play', qzResult: !!q && q.phase === 'result',
      qzDiffChips: Object.keys(this.QZ_DIFF).map(k => Object.assign({ v: k, n: this.QZ_DIFF[k][0] + '（' + this.QZ_DIFF[k][2] + '×）' }, chip(s.qzDiff === k))),
      qzUnitChips: this.UNIT_OF.map(u => Object.assign({ v: u, n: this.UNITS[u].n }, chip((s.qzUnits || []).includes(u), this.UNITS[u].c))),
      qzRarChips: this.RARITY.map(r => Object.assign({ v: r[0], n: r[1] }, chip((s.qzRar || []).includes(r[0])))),
      qzOptChips: [4, 6, 8, 10].map(n => Object.assign({ v: n, n: n + ' 選 1' }, chip((s.qzOpts || 6) === n))),
      qzTimeChips: [[0, '不限時'], [30, '30 秒'], [60, '60 秒'], [120, '120 秒']].map(t => Object.assign({ v: t[0], n: t[1] }, chip((s.qzTime || 0) === t[0]))),
      qzPoolText: busy ? '題庫載入中…' : ('題庫 ' + this.n(pool.length) + (kind === 'who' ? ' 張卡面' : ' 首歌')),
      qzBestText: best ? '最佳成績 ' + this.n(best) : '',
      qzRule: kind === 'who' ? '每題出示一小塊卡面（★3／★4 有一半機率是特訓後），從角色裡選；三次猜錯或超時算失敗。'
                            : '每題出示一小塊曲繪，從選項裡挑出正確歌名；三次猜錯或超時算失敗。',
    };
    if (!q) return out;
    const r = q.rounds[q.i] || {}, total = q.rounds.length;
    out.qzHead = '第 ' + Math.min(q.i + 1, total) + ' / ' + total + ' 題';
    out.qzScore = this.n(q.score); out.qzCombo = q.combo > 1 ? q.combo + ' 連對' : '';
    out.qzStrikes = [0, 1, 2].map(i => ({ bg: i < 3 - q.strikes ? '#e0576a' : 'var(--border)' }));
    out.qzHasTimer = s.qzTime > 0; out.qzLeft = Math.ceil(q.left || 0) + ' 秒';
    out.qzLeftPct = s.qzTime > 0 ? Math.max(0, Math.min(100, (q.left || 0) / s.qzTime * 100)) : 100;
    out.qzLeftColor = (q.left || 0) < 10 && s.qzTime > 0 ? 'var(--bad)' : 'var(--accent)';
    out.qzLoading = !!q.loading;
    const c = q.crop;
    const filt = { none: '', gray: 'grayscale(1)', invert: 'invert(1)', hue: 'hue-rotate(180deg)' }[q.distort] || '';
    const flip = q.distort === 'flipH' ? 'scaleX(-1)' : q.distort === 'flipV' ? 'scaleY(-1)' : 'none';
    out.qzCropStyle = c ? ("background-image:url('" + q.img + "');background-size:" + (c.w / c.side * 100).toFixed(2) + '% auto;background-position:'
      + (c.w > c.side ? (c.x / (c.w - c.side) * 100).toFixed(2) : 0) + '% ' + (c.h > c.side ? (c.y / (c.h - c.side) * 100).toFixed(2) : 0) + '%;filter:' + (filt || 'none') + ';transform:' + flip) : '';
    out.qzDistortNote = { gray: '灰階', invert: '反相', hue: '色相翻轉', flipH: '左右翻轉', flipV: '上下翻轉' }[q.distort] || '';
    out.qzHasDistort = !!out.qzDistortNote;
    out.qzFb = !!q.fb; out.qzFbOk = !!(q.fb && q.fb.ok);
    out.qzFbTitle = q.fb ? (q.fb.ok ? '答對了！ +' + this.n(q.fb.pts) : (q.fb.guess === '（超時）' ? '時間到' : '答錯了')) : '';
    out.qzFbAnswer = r.name || ''; out.qzFbSub = r.title || '';
    out.qzFbImg = q.img || r.thumb || '';
    out.qzFbBg = q.fb ? (q.fb.ok ? 'color-mix(in oklab,#3ec49a 18%,var(--card))' : 'color-mix(in oklab,#e0576a 14%,var(--card))') : 'var(--card)';
    const wrong = new Set(q.wrong || []);
    if (kind === 'who') {
      const units = (s.qzUnits || []).length ? s.qzUnits : this.UNIT_OF;
      out.qzWhoUnits = units.map(u => ({ key: u, name: this.UNITS[u].n, color: this.UNITS[u].c,
        chars: (s.rateChars || []).filter(x => this.UNIT_OF[x[2]] === u).map(x => ({ id: x[0], n: this.charShort(x[0]) || x[1], c: this.CHARA_COLOR[x[0]] || '#888', dis: wrong.has(x[0]) ? '.3' : '1' })) }));
    } else {
      out.qzOptions = (r.options || []).map(o => ({ id: o.id, n: o.n, dis: wrong.has(o.id) ? '.3' : '1' }));
    }
    if (q.phase === 'result') {
      const okN = q.results.filter(x => x.ok).length;
      out.qzResScore = this.n(q.score); out.qzResOk = '答對 ' + okN + ' / ' + total; out.qzResBest = best ? '最佳成績 ' + this.n(best) : '';
      out.qzResRows = q.results.map(x => ({ round: x.round, name: x.name, title: x.title, thumb: x.thumb, guess: x.guess, pts: x.pts ? '+' + this.n(x.pts) : '0', sec: x.sec ? x.sec + ' 秒' : '', fg: x.ok ? '#3ec49a' : '#e0576a', mark: x.ok ? '○' : '✕' }));
    }
    return out;
  }

  /* ---------- 貼圖製作器 ----------
     底圖用官方貼圖（收集室那份清單，CDN 確定有圖）或自己上傳的圖，文字用 canvas 畫上去再匯出 PNG。
     字型走站上已載入的 Huninn／M PLUS Rounded 1c，不另外下載字型檔。 */
  STK_FONTS = [['Huninn', '粉圓'], ['M PLUS Rounded 1c', 'M PLUS Rounded'], ['sans-serif', '系統字型']];
  stkSetBase(base, color) {
    this._stkImg = null;
    const im = new Image();
    if (base.kind === 'stamp') im.crossOrigin = 'anonymous';   // 要進 canvas 再匯出，CDN 圖得帶 CORS
    im.onload = () => { if (this.state.stk.base === base) { this._stkImg = im; this.stkDraw(); } };
    im.onerror = () => { if (this.state.stk.base === base) this._toast('圖片載入失敗'); };
    im.src = base.url;
    const patch = { base };
    if (color) patch.color = color;
    if (!this.state.stk.text) patch.text = base.kind === 'stamp' ? '' : '';
    this.setState({ stk: Object.assign({}, this.state.stk, patch) });
  }
  stkDraw() {
    const cv = this._stkCanvas, st = this.state.stk, im = this._stkImg; if (!cv || !st) return;
    const iw = im ? (im.naturalWidth || 296) : 296, ih = im ? (im.naturalHeight || 256) : 256;
    const k = Math.min(1, 800 / Math.max(iw, ih)), w = Math.round(iw * k) || 296, h = Math.round(ih * k) || 256;
    if (cv.width !== w) cv.width = w;
    if (cv.height !== h) cv.height = h;
    const ctx = cv.getContext('2d'); if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (st.bg === 'white') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    if (im) { try { ctx.drawImage(im, 0, 0, w, h); } catch (e) {} }
    const text = String(st.text || ''); if (!text.trim()) return;
    const lines = text.split('\n'), fontPx = Math.max(6, w * (+st.size || 16) / 100);
    ctx.save();
    ctx.translate(w * (+st.x || 0) / 100, h * (+st.y || 0) / 100);
    ctx.rotate((+st.rot || 0) * Math.PI / 180);
    ctx.font = '800 ' + fontPx + 'px "' + (st.font || 'Huninn') + '", "M PLUS Rounded 1c", sans-serif';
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
  stkExport(mode) {
    const cv = this._stkCanvas; if (!cv) return;
    if (!this.state.stk.base) { this._toast('先選一張底圖'); return; }
    try {
      cv.toBlob(b => {
        if (!b) { this._toast('匯出失敗'); return; }
        if (mode === 'copy') {
          try { navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]).then(() => this._toast('已複製到剪貼簿')).catch(() => this._toast('這個瀏覽器不支援複製圖片，改用下載')); }
          catch (e) { this._toast('這個瀏覽器不支援複製圖片，改用下載'); }
          return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'sticker-' + Date.now() + '.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      }, 'image/png');
    } catch (e) { this._toast('匯出失敗：圖片來源不允許跨域使用'); }
  }
  stkVals(s) {
    if (s.page !== 'stickers') return {};
    const st = s.stk || {};
    const chip = (on, c) => ({ bg: on ? (c || 'var(--cta)') : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? (c || 'var(--cta)') : 'var(--border)' });
    const q = this.normSong(s.stkq || '');
    let all = (s.stamps || []);
    if (s.stkChar) all = all.filter(x => x.cid === s.stkChar);
    if (q) all = all.filter(x => this.normSong(x.name + ' ' + x.desc).includes(q));
    const n = Math.min(all.length, s.stkN || 48);
    // 畫布跟著狀態重畫：排在這一輪 render 之後
    clearTimeout(this._stkD); this._stkD = setTimeout(() => this.stkDraw(), 30);
    return {
      stkTabs: [{ v: 'stamp', n: '官方貼圖' }, { v: 'upload', n: '上傳圖片' }].map(t => Object.assign(t, chip(s.stkTab === t.v))),
      stkIsStamp: s.stkTab === 'stamp', stkIsUpload: s.stkTab === 'upload',
      stkCharChips: (s.rateChars || []).map(x => Object.assign({ v: x[0], n: this.charShort(x[0]) || x[1] }, chip(s.stkChar === x[0], this.CHARA_COLOR[x[0]]))),
      stkq: s.stkq,
      stkRows: all.slice(0, n).map(x => ({ abn: x.abn, name: x.name, img: this.ASSET + '/stamp/' + x.abn + '/' + x.abn + '.webp', bd: st.base && st.base.url && st.base.url.indexOf('/' + x.abn + '/') > -1 ? 'var(--cta)' : 'var(--border)' })),
      stkHold: s.colLoad ? '60vh' : '0',
      stkCount: s.colLoad ? '貼圖載入中…' : (all.length ? '共 ' + this.n(all.length) + ' 張' + (n < all.length ? '，顯示前 ' + n + ' 張' : '') : (s.colErr ? '貼圖清單載入失敗' : '沒有符合的貼圖')),
      stkMore: n < all.length, stkMoreLabel: '顯示更多（' + n + ' / ' + all.length + '）',
      stkHasBase: !!st.base, stkBaseName: st.base ? ('底圖：' + (st.base.name || '')) : '先從左邊選一張官方貼圖，或上傳自己的圖',
      stkPreviewBg: st.bg === 'white' ? '#fff' : 'repeating-conic-gradient(var(--card-2) 0 25%,var(--card) 0 50%) 0 0/16px 16px',
      stkText: st.text || '', stkSize: st.size, stkX: st.x, stkY: st.y, stkRot: st.rot, stkSp: st.sp, stkSw: st.sw, stkColor: st.color, stkStroke: st.stroke,
      stkFontChips: this.STK_FONTS.map(f => Object.assign({ v: f[0], n: f[1] }, chip(st.font === f[0]))),
      stkBgLabel: st.bg === 'white' ? '背景：白色' : '背景：透明',
    };
  }

  async loadCollect() {
    if (this.state.colLoad || this.state.stamps.length) return;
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
      const frames = (pf || []).map(f => { const g = fg[f.playerFrameGroupId] || {}; return { id: f.id, name: (g.name || '邊框').replace(/^\[邊框\]\s*/, '') + (f.gameCharacterId ? '・' + (this.charShort(f.gameCharacterId) || '#' + f.gameCharacterId) : ''), cid: f.gameCharacterId || 0, desc: f.description || '', group: g.name || '', abn: g.assetbundleName || '' }; });
      const cpShops = (cps || []).map(x => ({ id: x.id, name: String(x.name || '').replace(/\n/g, ' '), year: x.releasedYear || 0, cids: (x.customProfileGachaShopGameCharacters || []).map(c => c.gameCharacterId).filter(Boolean), abn: x.assetbundleName || '', desc: (x.customProfileGachaShopGameCharacters || []).map(c => this.charShort(c.gameCharacterId)).filter(Boolean).join('・') }));
      const sOk = new Set(ok.STAMP_OK || []), hNum = new Set(ok.HONOR_OK_NUM || []), hName = new Set(ok.HONOR_OK_NAMED || []);
      const hasHonor = a => { const m = /^honor_(\d+)$/.exec(a || ''); return m ? hNum.has(+m[1]) : hName.has(a); };
      const gName = {}; (hg || []).forEach(g => { gName[g.id] = g.name; });
      const stamps = (st || []).filter(s => s.archiveDisplayType !== 'hide' && s.assetbundleName && sOk.has(+String(s.assetbundleName).replace(/\D/g, '')))
        .map(s => ({ id: s.id, name: (s.name || '').replace(/^\[貼圖\]\s*/, ''), abn: s.assetbundleName, cid: s.characterId1 || 0, desc: s.description || '' }));
      // 同一 assetbundleName 可能對應多筆稱號(不同等級)，圖鑑只留一筆
      const seen = new Set(), honors = [];
      (ho || []).forEach(h => {
        if (!hasHonor(h.assetbundleName) || seen.has(h.assetbundleName)) return;
        seen.add(h.assetbundleName);
        const lv = (h.levels || []);
        honors.push({ id: h.id, name: h.name || '', abn: h.assetbundleName, rarity: h.honorRarity || '',
          group: gName[h.groupId] || '', desc: (lv[lv.length - 1] || {}).description || '', lvCount: lv.length });
      });
      this.setState({ stamps, honors, frames, cpShops, colLoad: false, colErr: (stamps.length || honors.length) ? '' : '收集室資料載入失敗，點此重試' });
    } catch (e) {
      this.setState({ colLoad: false, colErr: '收集室資料載入失敗，點此重試' });
    }
  }

  /* 活動美術：由主資料庫取 assetbundleName（HiSekai 只給 id/名稱），用於首頁 hero 的 logo／角色圖 */
  loadEventArt() {
    if (this._evArtLoading || Object.keys(this.state.evArt || {}).length) return;
    this._evArtLoading = true;
    /* 先用每日建好的小檔（data/event-art(-jp).js，幾 KB）；以前每次開站都抓整份 master events.json（台服 1.5 MB） */
    (this.SRV === 'jp' ? import(scData('event-art-jp.js')) : import(scData('event-art.js'))).then(mod => {
      const m = {}, ty = {};
      Object.entries(mod.EVART || {}).forEach(([id, [abn, t]]) => { if (abn) m[id] = abn; if (t) ty[id] = t; });
      if (!Object.keys(m).length) throw new Error('empty');
      this.setState({ evArt: m, evType: ty });
    }).catch(() => this.srvJson('events.json').then(list => {
      const m = {};
      const ty = {};
      (list || []).forEach(e => {
        if (e.id == null) return;
        if (e.assetbundleName) m[e.id] = e.assetbundleName;
        if (e.eventType) ty[e.id] = e.eventType;
      });
      this.setState({ evArt: m, evType: ty });
    })).catch(() => { this._evArtLoading = false; });
  }

  /* 計算中心共用設定曲庫（EP 係數）：進頁時載入、可重試、含 fetch 後備，避免單次失敗後永遠空白 */
  loadEpSongs(force) {
    if (this._epLoading) return;
    if (!force && this.state.epSongs && this.state.epSongs.length) return;
    this._epLoading = true;
    this.setState({ epErr: '' });
    const fail = why => {
      this._epLoading = false;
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
    fetch(scData('ep-songs.js'))
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(t => done(parse(t)))
      .catch(e1 => {
        import(scData('ep-songs.js'))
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
    if (this.EXTERNAL && this.EXTERNAL[p]) { if (p === 'x_starmap') this.openStarmap(true); else location.href = this.EXTERNAL[p]; return; }
    const changed = p !== this.state.page, silent = !!(opts && opts.silent);
    this.teleTrack('pv', { p });   // 匿名統計：哪一頁被看（同頁重複不算）
    if (changed) this._layoutProbe(p);
    const pre = {};   // 換頁順手要改的狀態：以前各自 setState，轉場前會先把舊頁多畫一次；現在併進 show() 那一筆
    if (changed) { this._scrollPos = this._scrollPos || {}; this._scrollPos[this.state.page] = { y: document.getElementById('boot') ? 0 : (window.scrollY || 0), dbN: this.state.dbN }; }   // 返回鍵時還原捲動位置（開站那一次不讀 scrollY：會逼瀏覽器先把剛渲染的整頁排版一次）
    if (p === 'rank') this.loadCards();   // 榜線時序由 _histTick 依分頁決定要不要抓（WL 個榜、詳情才用得到）
    if (p === 'jpnow' || (p === 'home' && this.SRV === 'jp')) this.loadJpNow();
    if (p === 'borderdb') this.loadBorderDB();   // 卡片索引供 WL 五色檢查/建議編組(75KB,有重複載入保護)
    if (p === 'songs') { this.loadSongs(true); this.loadSongBpm(); this.loadConsts(); }
    if (p === 'calc' || p === 'deckpro') this.loadEpSongs();
    if (p === 'rank') setTimeout(() => this.loadContrib(), 0);   // 群眾榜線（分段榜線分頁用）
    if (p !== 'deckpro' && this.state.rs) pre.rs = '';   // 分享連結帶來的設定只在這一次進頁有效
    if (p === 'collect') this.loadCollect();
    if (p === 'chars') { this.loadChars(); this.loadCards(); }
    if (p === 'cards') { this.loadCards(); this.loadCardX(); }
    if (p === 'story') { this.loadStories(); this.loadCards(); }
    if (p !== 'story' && this.state.rd) { this.stStopVoice(); pre.rd = null; }
    if (p === 'fixtures') this.loadFixtures();
    if (p === 'costumes') { this.loadCostumes(); this.loadCards(); }
    if (p === 'cos3d') this.loadCos3d(); else if (this.c3Dispose) this.c3Dispose();
    if (p !== 'karaoke' && this._kr) { this._kr.dispose(); this._kr = null; this._krEl = null; }   // 離開練歌房就停掉音檔與 MV   // 離開 3D 試衣間就收掉 WebGL
    if (p === 'exchanges') { this.loadExchanges(); this.loadCards(); }
    if (p === 'mstalk') { this.loadMst(); this.loadFixtures(); }
    if (p === 'materials') { this.loadMats(); this.loadFixtures(); }
    if (p === 'bdayparty') { this.loadBday(); this.loadCards(); this.loadFixtures(); }
    if (p === 'comics') this.loadComics();
    if (p === 'ost') this.loadOst();
    if (p === 'lives') this.loadLives();
    if (p === 'news' || p === 'home') this.loadNews();
    if (this.DB_PAGES.includes(p) && p !== this.state.page) Object.assign(pre, { dbq: '', dbN: 48, dbPick: null });
    if (this.DB_PAGES.includes(p)) this.loadBuilt();
    if (p === 'guesswho' || p === 'stickers') this.loadCards();
    if (p === 'guessjacket') this.loadSongs();
    if (p === 'stickers') {
      this.loadCollect();
      // 貼圖的粉圓字型：2.0 之後全站不再預載圓體，進貼圖頁才載 css/fonts-rounded.css
      if (!document.getElementById('sc-fonts-rounded')) { const l = document.createElement('link'); l.id = 'sc-fonts-rounded'; l.rel = 'stylesheet'; l.href = './css/fonts-rounded.css?v=cdf38a4806'; l.onload = () => { try { document.fonts.load('800 40px Huninn').then(() => this.stkDraw()); } catch (e) {} }; document.head.appendChild(l); }
      try { document.fonts.load('800 40px Huninn').then(() => this.stkDraw()); } catch (e) {}
    }
    if (p === 'songcard' || p === 'chart') { this.loadSongs(); this.mkLoad(); }
    if (p === 'wl3pow') this.wpLoad();
    if (p === 'wl3') this.wzLoad();
    if ((p === 'guesswho' || p === 'guessjacket') && p !== this.state.page) this.qzQuit();
    if (p === 'rate' || p === 'art') this.loadCards();
    if (p === 'skillmult') { this.loadSkillTable(); this.loadCards(); }
    if (p === 'cardlib') { this.loadCards(); this.loadCardX(); }
    if (p === 'gachasim') { this.loadGachaSim(); this.loadCards(); }
    if (p === 'lookup') {
      this.loadCards();
      if (this.SRV === 'jp' && !this.state.luId) { let j = ''; try { j = localStorage.getItem('sekai-app-pid-jp') || ''; } catch (e) {} if (j) pre.luId = j; }   // 日服記住上次查的 ID
      setTimeout(() => { if (/^\d+$/.test(String(this.state.luId || '')) && !this.state.luData && !this.state.luLoad && !this.state.luTrLoad && !this.state.luTr) this.luLookup(); }, 0);
    }
    if (p === 'art' && this.state.artSrv === 'jp') this.loadCardsJP();
    if (p === 'wlsup') { this.loadCards(); this.loadWLSup(); this.loadEvList(); }
    if (p === 'analysis') { this.loadLive(); this.loadEvList(); this.loadBorderHistory(); this.loadBorderDB(); this.loadBorderModel(); this.loadAccData(); }
    if (p === 'rank' || p === 'home' || p === 'assistant') { this.loadBorderModel(); this.loadBorderDB(); }
    if (p === 'account' || p === 'admin' || p === 'assistant') { if (this.state.me === undefined) this.loadMe(); }
    if (p === 'account') { this.loadWatchKinds(); this.loadWatches(); }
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
    if (p === 'event') { this.loadStories(); this.loadCards(); this.loadEventCards(); this.loadBorderModel(); this.loadBorderDB(); this.loadAccData(); }   // 跟分析中心用同一個模型，終線預測才不會兩頁差很多
    if (p === 'evinfo') { this.loadEvInfo(); this.loadCards(); this.loadGachaPk(); }
    if (p === 'sched') { this.loadSched(); this.loadCards(); }
    if (p === 'distrib' && this.state.dvMode === 'event') this.loadEvInfo();
    if (p === 'favs') { this.loadMst(); this.loadFixtures(); }
    if (p === 'calendar' || p === 'home' || p === 'favs') this.loadMsEvents();
    if (p === 'calendar' || p === 'home' || p === 'favs' || p === 'calc') this.loadSupportEvents();
    if (p === 'calendar' || p === 'home') { this.loadLoginBonus(); this.loadCharProfiles(); this.loadLives(); }
    if (p === 'home') this.loadEvList();
    if (this.LIVE_PAGES.includes(p) && !this.LIVE_PAGES.includes(this.state.page)) setTimeout(() => this._liveCatchUp(), 0);
    if (p === 'account') { this.hkLoadCfg(); if (this.state.hkTok && !this.state.hkGrant) this.hkGrantLoad().catch(() => {}); }
    if (p === 'haruki') { this.hzLoad().catch(() => {}); }
    if (p === 'calendar') this.loadSongs();
    if (p === 'whatsnew') { this.loadSyslog(); this.loadChangelog(); }
    if (p === 'status') this.loadStatus();
    if (p === 'recap') setTimeout(() => this.loadRecap(), 0);   // 等網址帶來的 recapEv 先套上
    if (p === 'accuracy') this.loadAccuracy();
    const show = () => this.setState(Object.assign(pre, { page: p, sheet: false, cmdk: false, homeCfg: false }), () => {
      // 側欄目前頁捲進視野（側欄長到要捲的時候才有感）；桌機進圖鑑頁直接聚焦搜尋框
      // 只捲側欄自己，而且要扣掉黏在頂端的 Logo＋搜尋列；以前用 scrollIntoView 會連帶把頂部捲出視野
      try { const nav = !this.state.mobile && document.querySelector('.side-nav'), b = nav && nav.querySelector('button[data-p="' + (this.famOf(p) || p) + '"]');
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
  _mat() {   // 站徽目前的常駐素材（隨機起點，避免每次都從碎片開始；之後由 componentDidMount 的計時器輪換）
    if (this._matIdx == null) this._matIdx = Math.floor(Math.random() * this.MATS.length);
    return this.MATS[this._matIdx % this.MATS.length] || this.MATS[0];
  }
  _smooth() {
    try { if (this.props.motion === 'subtle' || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return 'auto'; } catch (e) {}
    return 'smooth';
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
  URL_KEYS = { calc: ['ctab'], analysis: ['anaTab'], rank: ['rankTab'], collect: ['colTab', 'cq'], songs: ['sq', 'su', 'sv', 'ssort', 'songView'], gacha: ['gq', 'gt'], recap: ['recapEv', 'recapTier'], accuracy: ['accTau'],
    cards: ['dbq', 'cdUnit', 'cdChar', 'cdAttr', 'cdRar', 'cdSup', 'cdSort'], chars: ['dbq'], fixtures: ['dbq', 'fixGenre', 'fixSub', 'fixChar'], costumes: ['dbq', 'cosPart', 'cosSrc', 'cosRar', 'cosSex', 'cosChar', 'cosSort', 'cosFut'], exchanges: ['dbq', 'exCat', 'exStat'], mstalk: ['dbq', 'mstView', 'mstUnit', 'mstChar', 'mstStat', 'mstKind', 'mstOwnF'], materials: ['dbq', 'matType'], comics: ['dbq'],
    ost: ['dbq', 'ostCat', 'ostUnit'], karaoke: ['krSong'], lives: ['dbq', 'liveType', 'liveStat'], news: ['dbq', 'newsTag', 'newsStat'], story: ['stTab', 'stEvent', 'stChar', 'stArea', 'dbq'], stickers: ['stkChar', 'stkq'],
    guesswho: ['qzDiff', 'qzTime'], guessjacket: ['qzDiff', 'qzOpts', 'qzTime'], car: ['g', 'car', 'carView', 'carTab', 'carStView'],
    lookup: ['luId'], profile: ['pfId', 'pfVs'], deckpro: ['rs'], cardlib: ['clQ', 'clRar', 'clAttr', 'clSk', 'clChar', 'clSort'], gachasim: ['gsGid'] };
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
    (this.URL_KEYS[s.page] || []).forEach(k => {
      const v = s[k], d = (this._urlDefaults || {})[k];
      if (v === undefined || v === null || String(v) === '' || String(v) === String(d === undefined || d === null ? '' : d)) return;
      q.set(k, String(v));
    });
    const qs = q.toString();
    return pathMode ? (this.pathOf(s.page) + (qs ? '?' + qs : '')) : '?' + qs;
  }
  _syncUrl() {
    try {
      const push = !!this._pendingPage && this.state.page === this._pendingPage;
      if (push) this._pendingPage = null;
      const url = this._urlOf(this.state);
      if (url === this._lastUrl && !push) return;
      this._lastUrl = url;
      const reuse = push && this._ovReuse; this._ovReuse = false;   // 從彈窗裡換頁：彈窗那一筆歷史直接拿來當新頁（見 _ovSync）
      if (push && !reuse) history.pushState({ p: this.state.page }, '', url); else history.replaceState(Object.assign({ p: this.state.page }, this._ovPushed ? { ov: 1 } : {}), '', url);
      // 分頁標題跟著頁面走：瀏覽器分頁列與歷史紀錄看得出這是哪一頁
      const t = ((this.SRV === 'jp' && this.state.page === 'home') ? '日服現況' : ((this.PAGES[this.state.page] || [])[0] || '')) + (this.SRV === 'jp' ? '（日服）' : ''); const want = (t ? t + ' · ' : '') + 'SEKAI 資源中心';
      this._wantTitle = want;
      // 每頁自己的 description／og，分享出去的預覽才不會全站同一句
      try {
        const desc = (this.PAGES[this.state.page] || [])[1] || '';
        const setM = (q, v) => { const m = document.querySelector(q); if (m && v && m.getAttribute('content') !== v) m.setAttribute('content', v); };
        setM('meta[name="description"]', desc); setM('meta[property="og:description"]', desc); setM('meta[property="og:title"]', want); setM('meta[property="og:url"]', location.href);
        // 每頁各有自己的預覽圖（tools/build-og.mjs 產在 og/），沒有的頁退回首頁那張
        const og = 'https://project-sekai-center.com/og/' + (this.PAGES[this.state.page] ? this.state.page : 'home') + '.jpg';
        setM('meta[property="og:image"]', og); setM('meta[name="twitter:image"]', og);
      } catch (e) {}
      if (document.title !== want) document.title = want;
    } catch (e) {}
  }
  /* Worker 登入流程失敗時會把 ?auth_error=<代碼> 帶回來（彈回頁只閃一下，說明要在這裡顯示），顯示後從網址拿掉 */
  _authErrFromUrl() {
    try {
      const u = new URL(location.href), code = u.searchParams.get('auth_error');
      if (!code) return;
      u.searchParams.delete('auth_error');
      history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
      const MSG = { discord_taken: '這個 Discord 已綁在另一個網站帳號上' };
      const msg = MSG[code] || ('登入失敗（' + String(code).replace(/[^\w-]/g, '').slice(0, 30) + '）');
      setTimeout(() => this._toast(msg, 6000), 400);
    } catch (e) {}
  }
  _readUrl() {   // 只認得 URL_KEYS 裡登記的鍵；數字型的鍵照預設值的型別轉回數字
    const patch = {};
    try {
      const q = new URLSearchParams(location.search); let pg = q.get('page');
      if (!pg) pg = this.pageOfPath(location.pathname);   // /db/songs、/event/rank/borderdb，以及舊的 /songs 形式
      if (pg === 'hubCom') pg = 'hubMe';   // 舊的「社群」樞紐網址
      if (!pg || !this.PAGES[pg]) return patch;
      patch.page = pg;
      const pk = q.get('pick'); if (pk && this.DB_PAGES.includes(pg)) { const [kind, id] = pk.split(':'); if (kind && id) patch.dbPick = { kind, id: /^\d+$/.test(id) ? +id : id }; }
      (this.URL_KEYS[pg] || []).forEach(k => { if (!q.has(k)) return; const d = (this._urlDefaults || {})[k], raw = q.get(k); patch[k] = typeof d === 'number' ? (isFinite(+raw) ? +raw : d) : raw; });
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
  songHay(x) { return this.normSong((x.t || '') + ' ' + (x.tc || '')); }
  songLabel(x) {
    const zh = x.tc && x.tc !== x.t ? x.tc + '／' : '';
    return '#' + x.id + ' ' + zh + x.t + '（' + x.time + 's・R' + x.rate + '）';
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
    const ep = this.calcEPValue(s.mode, score, rate, +s.bonus || 0, F, +s.power || 0, +s.life || 0);
    const cycle = time + this.ohOf(s.mode);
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
    return this.calcEPValue(s.mode, this.scoreNow(song), song ? song.rate : (+s.rate || 100), +s.bonus || 0, this.EM[energyN] || 1, +s.power || 0, +s.life || 0);
  }
  /* 三種排序回答三個不同的問題：
       eph（每小時活動 P）→ 時間有限時該打哪首
       ep （單局活動 P）  → 體力有限時該打哪首
       score（單局分數）  → 想衝分數／B30 時該打哪首
     分數本來就算出來了,以前只是沒回傳。 */
  effRanking(sortBy, limit) {
    const s = this.state, F = this.EM[s.energy] || 1, iv = +s.interval || 50;
    const key = sortBy || s.effSort || 'eph';
    const rows = [];
    (s.epSongs || []).forEach(song => {
      if (!song.time || song.time <= 0) return;
      const d = song.d && song.d[s.diff];
      if (!d) return;
      const score = s.scoreMode === 'direct' ? (+s.score || 0) : this.calcSongScore(d, s.mode, +s.power || 0, +s.skill || 0, +s.s6 || 0);
      const ep = this.calcEPValue(s.mode, score, song.rate, +s.bonus || 0, F, +s.power || 0, +s.life || 0);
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
    const s = this.state, F = this.EM[s.energy] || 1, iv = +s.interval || 50;
    const key = sortBy || s.moyuSort || 'ep';
    const scope = s.moyuScope || 'all';
    const FIVE = ['E', 'N', 'H', 'X', 'M'];
    /* 曲名搜尋。全形轉半形再比,不然使用者打半形括號會搜不到全形的曲名;
       中文譯名(tc)有的話也一起比,只記得中文名的人才找得到。 */
    const q = this.normSong(s.moyuQ);
    const rows = [];
    (s.epSongs || []).forEach(song => {
      if (!song.time || song.time <= 0 || !song.d) return;
      if (q && this.songHay(song).indexOf(q) < 0) return;
      const cycle = song.time + iv;
      const mk = (dk) => {
        const d = song.d[dk];
        if (!d) return null;
        const score = this.calcSongScore(d, s.mode, +s.power || 0, +s.skill || 0, +s.s6 || 0);
        const ep = this.calcEPValue(s.mode, score, song.rate, +s.bonus || 0, F, +s.power || 0, +s.life || 0);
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
    const afford = Math.floor((+s.gcC || 0) / 300);
    const pAfford = 1 - Math.pow(1 - p, afford);
    const eNo = 1 / p, eCeil = (1 - Math.pow(1 - p, ceil)) / p;
    let toCeil, note;
    if (bd) { toCeil = Math.max(0, ceil - (+s.gcP || 0)) * 300; note = '生日池天井 100 抽，不可用交換券'; }
    else {
      const usable = Math.min(+s.gcV || 0, 10), need = Math.max(0, 300 - (+s.gcP || 0) - usable * 10);
      toCeil = need * 300; note = '用 ' + usable + ' 張券（抵 ' + usable * 10 + ' 貼紙）後尚需 ' + need + ' 抽';
    }
    return { p, ceil, afford, pAfford, eNo, eCeil, toCeil, note };
  }
  mysekai() {
    const s = this.state, a = Math.floor((+s.power || 0) / 450000 * 100) / 100;
    const b = Math.floor((a + 1) * ((+s.bonus || 0) + 100) / 100);
    const per = b * 100 * (+s.msFever || 1);
    return { a, b, per, total: Math.round(per * (+s.msStam || 0)) };
  }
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
      const evs = this.eventsOn(d);
      const isToday = d.getTime() === today.getTime();
      const key = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
      out.push({
        key, num: d.getDate(), dim,
        op: dim ? '.55' : '1',   // 非本月的日子淡一點就好；.4 時裡面的活動籤對比只剩 1.7
        bg: isToday ? 'color-mix(in oklab,var(--accent) 9%,var(--card))' : (s.daySel === key ? 'var(--bg-soft)' : 'var(--card)'),
        border: isToday ? 'var(--accent)' : (s.daySel === key ? 'var(--border-2)' : 'var(--border)'),
        numColor: isToday ? 'var(--accent-deep)' : 'var(--text)',
        events: evs.slice(0, 3).map(e => ({ n: e.n, bg: e.bg, fg: e.fg })),
        dots: evs.slice(0, 6).map(e => ({ fg: e.fg })),
        more: evs.length > 3, moreN: Math.max(0, evs.length - 3)
      });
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
    const t = d.getTime();
    const list = this._gachaSpans().filter(x => x[1] !== null && x[2] !== null && t >= x[1] && t <= x[2]).map(x => x[0]).map(g => {
      const tn = this.tone(g.t);
      return { n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, ch: g.ch || '—', chSd: this.chSdList(g.ch), note: g.note || '', range: this.md(this.pd(g.s)) + ' – ' + this.md(this.pd(g.e)) };
    });
    // 豆森活動（生日派對／百景競賽）：整天事件，跟卡池排在一起
    const tn = this.tone('豆森活動');
    (this.state.msEvents || []).forEach(x => {
      if (!(x.s && x.e && t + 86399000 >= x.s && t <= x.e)) return;
      list.unshift({ n: this.msEventName(x), t: tn.label, bg: tn.bg, fg: tn.fg, ch: x.k === 'bday' ? (this.charShort(x.ch) || '') : '', chSd: x.k === 'bday' ? this.chSdList(this.charShort(x.ch) || '') : [],
        note: x.k === 'bday' ? ('生日當天 ' + this.md(new Date(x.bs || x.s)) + '，派對期間可做專屬家具與配送') : (x.d || '') + (x.agg ? '（結算 ' + this.md(new Date(x.agg)) + '）' : ''),
        range: this.md(new Date(x.s)) + ' – ' + this.md(new Date(x.e)) });
    });
    // 應援活動：開始到結算算一整段，結算後到關閉只剩領獎
    const ts = this.tone('應援活動');
    (this.state.supEvents || []).forEach(x => {
      if (!(x.s && x.c && t + 86399000 >= x.s && t <= x.c)) return;
      const closing = t > x.agg;
      list.unshift({ n: this.supEventName(x) + (closing ? '（結算後領獎期間）' : ''), t: ts.label, bg: ts.bg, fg: ts.fg, ch: '', chSd: [],
        note: '結算 ' + this.md(new Date(x.agg)) + '，關閉 ' + this.md(new Date(x.c)) + '；個人獎勵到 ' + this.n((x.personal || []).slice(-1)[0] ? x.personal.slice(-1)[0][0] : 0) + ' pt，計算中心可試算每天要打幾場',
        range: this.md(new Date(x.s)) + ' – ' + this.md(new Date(x.agg)) });
    });
    // 新曲（台服實裝日）、虛擬 Live（期間）、登入活動、角色生日
    const dayEnd = t + 86399999, push = (label, o) => { const tn = this.tone(label); list.push(Object.assign({ t: tn.label, bg: tn.bg, fg: tn.fg, ch: '', chSd: [], note: '' }, o)); };
    (this.state.songs || []).forEach(x => { if (!x.jp && x.published && x.published >= t && x.published <= dayEnd) push('新曲', { n: '新曲「' + x.title + '」', note: x.composer ? '作者 ' + x.composer : '', range: this.md(d) }); });
    const seenG = {};
    (this.state.lives || []).forEach(l => {
      if (!(l.s && l.e && dayEnd >= l.s && t <= l.e)) return;
      if (l.g) { if (seenG[l.g]) return; seenG[l.g] = 1; }
      const n = (l.sch || []).length ? '（' + (l.sch[2] || []).length + ' 場／日）' : '';
      push('虛擬 Live', { n: l.n, note: '虛擬 Live' + n, range: this.md(new Date(l.s)) + ' – ' + this.md(new Date(l.e)) });
    });
    (this.state.loginBonus || []).forEach(x => { if (dayEnd >= x.s && t <= x.e) push('登入活動', { n: x.n, note: '登入就能領', range: this.md(new Date(x.s)) + ' – ' + this.md(new Date(x.e)) }); });
    (this.state.charProfiles || []).forEach(b => { if (b.m === d.getMonth() + 1 && b.d === d.getDate()) { const nm = this.charShort(b.ch) || ('#' + b.ch); push('角色生日', { n: nm + ' 的生日', ch: nm, chSd: this.chSdList(nm), note: '生日池與生日 Live 通常同天開', range: this.md(d) }); } });
    return list.filter(x => this.calOn(x.t));
  }

  /* ---------- 列表 ---------- */
  filteredGachas() {
    const s = this.state, q = s.gq.trim().toLowerCase();
    // 「本期」= 卡池的伴生活動就是現在這期。235 個卡池裡有 72 個填了 eid,
    // 生日池與有償池本來就沒有伴生活動,扣掉之後覆蓋率約七成。
    const ck = s.gLive === 'ev' ? this.eventClock() : null;
    const now = Date.now();
    return (s.gachas || []).filter(g => {
      if (s.gt && g.t !== s.gt) return false;
      if (s.gu !== 'all' && this.unitOf(g.u) !== s.gu) return false;
      if (s.gLive === 'now') {
        const a = this.pd(g.s), b = this.pd(g.e);
        // 結束日當天整天都還算開著,所以加一天
        if (!a || !b || a.getTime() > now || b.getTime() + 86400000 < now) return false;
      }
      if (s.gLive === 'ev') {
        if (!ck || !g.eid || +g.eid !== +ck.id) return false;
      }
      if (!q) return true;
      return ((g.n || '') + (g.ch || '') + (g.note || '') + (g.t || '')).toLowerCase().includes(q);
    });
  }
  filteredSongs() {
    const s = this.state, q = s.sq.trim().toLowerCase();
    // 715 首每個按鍵全掃一次會卡，同一組條件直接回上次結果
    const key = [q, s.su, s.sv, s.ssort, (s.songs || []).length, s.songBpm ? Object.keys(s.songBpm).length : 0].join('|');
    if (this._fsKey === key && this._fsSongs === s.songs) return this._fsVal;
    const val = this._filteredSongs(s, q);
    this._fsKey = key; this._fsSongs = s.songs; this._fsVal = val;
    return val;
  }
  _filteredSongs(s, q) {
    let list = (s.songs || []).filter(x => {
      if (s.su !== 'all' && !x.units.includes(s.su)) return false;
      if (s.sv === 'tw' && x.jp) return false;
      if (s.sv === 'jp' && !x.jp) return false;
      if (!q) return true;
      return (x.title + ' ' + x.composer).toLowerCase().includes(q);
    });
    const hi = x => (x.lv.append || 0) || (x.lv.master || 0) || (x.lv.expert || 0) || 0;
    // BPM／歌長來自社長 bot 的公開資料庫（songBpm[id] = [主BPM, 最低, 最高, 歌長秒]），沒資料的排最後
    const B = s.songBpm || {};
    const bpmOf = x => (B[x.id] && B[x.id][0]) || 0, lenOf = x => (B[x.id] && B[x.id][3]) || 0;
    if (s.ssort === 'new') list = list.slice().sort((a, b) => (b.published - a.published) || (b.id - a.id));
    else if (s.ssort === 'bpm') list = list.slice().sort((a, b) => (bpmOf(b) - bpmOf(a)) || (a.id - b.id));
    else if (s.ssort === 'bpmAsc') list = list.slice().sort((a, b) => ((bpmOf(a) || 9999) - (bpmOf(b) || 9999)) || (a.id - b.id));
    else if (s.ssort === 'len') list = list.slice().sort((a, b) => (lenOf(b) - lenOf(a)) || (a.id - b.id));
    else if (s.ssort === 'lenAsc') list = list.slice().sort((a, b) => ((lenOf(a) || 9999) - (lenOf(b) || 9999)) || (a.id - b.id));
    else if (s.ssort === 'master') list = list.slice().sort((a, b) => (hi(b) - hi(a)) || (a.id - b.id));
    else if (s.ssort === 'masterAsc') list = list.slice().sort((a, b) => (hi(a) - hi(b)) || (a.id - b.id));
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
    const s = this.state, q = (s.cq || '').trim().toLowerCase();
    const list = s.colTab === 'stamp' ? (s.stamps || []) : s.colTab === 'frame' ? (s.frames || []) : s.colTab === 'shop' ? (s.cpShops || []) : (s.honors || []);
    if (!q) return list;
    return list.filter(x => ((x.name || '') + ' ' + (x.group || '') + ' ' + (x.desc || '')).toLowerCase().includes(q));
  }

  /* ---------- 指令面板 ---------- */
  buildCmd() {
    const s = this.state, q = s.cmdq.trim(), lq = q.toLowerCase(), out = [];
    const m = q.match(/^(ep|score|分數|加成|bonus|綜合力|power|體力|火|boost|技能|skill)\s*([\d,\.]+)$/i);
    if (m) {
      const v = +m[2].replace(/,/g, '');
      const map = { ep: 'score', score: 'score', '分數': 'score', '加成': 'bonus', bonus: 'bonus', '綜合力': 'power', power: 'power', '體力': 'energy', '火': 'energy', boost: 'energy', '技能': 'skill', skill: 'skill' };
      const k = map[m[1].toLowerCase()] || 'score';
      const label = { score: '分數', bonus: '活動加成 %', power: '綜合力', energy: '消耗體力', skill: '技能倍率' }[k];
      const patch = { [k]: v, page: 'calc', ctab: 'ep', cmdk: false };
      if (k === 'score') patch.scoreMode = 'direct';
      out.push({ tag: '指令', tagBg: '#f0619e', main: '設定' + label + ' = ' + v.toLocaleString('en-US'), sub: '前往 EP 精算', run: () => this.setState(patch) });
    }
    if (!q) (s.recent || []).forEach(p => { if (this.PAGES[p]) out.push({ tag: '最近', tagBg: '#8b93ac', main: this.PAGES[p][0], sub: this.PAGES[p][1], run: () => this.go(p) }); });
    /* 手機頁首藏起了「複製連結」「待機畫面」兩顆，固定放在沒打字時的清單裡 */
    if (!q) {
      out.push({ tag: '指令', tagBg: '#6b7894', main: '複製這頁連結', sub: '含目前的篩選，可以直接貼給別人', run: () => { this.setState({ cmdk: false }); this._copyLink(); } });
      out.push({ tag: '開啟', tagBg: '#3f8cf3', main: '待機畫面', sub: this.EXTRA_DESC.x_standby, run: () => this.go('x_standby') });
    }
    if (q && /開場|動畫|專場|粒子|intro|anim/i.test(q)) out.push({ tag: '動畫', tagBg: '#ff9db4', main: '開場動畫專場', sub: '六色流星與上千顆光粒子；點畫面換下一個字', run: () => this.playIntro('show') });
    /* 比對：全形半形、大小寫不分；打好幾個字用空白隔開時每一個都要符合（「wl 榜線」「mmj 生日」） */
    const fold = t => String(t == null ? '' : t).normalize('NFKC').toLowerCase();
    const toks = fold(q).split(/\s+/).filter(Boolean);
    const hits = hay => { const h = fold(hay); return toks.every(t => h.includes(t)); };
    /* 有打字時：頁面、玩家用語、設定、角色、歌曲、活動全部計分後一起排（完全一樣＞開頭一樣＞包含），
       「摸魚」會先給「摸魚表」這個分頁，不會先給說明裡剛好提到摸魚表的「計算中心」 */
    const fq = fold(q).trim(), ranked = [];
    const add = (sc, r) => ranked.push({ sc, r, i: ranked.length });
    const lvl = (txt, hi) => { const f = fold(txt); return f === fq ? hi : f.startsWith(fq) ? hi - 8 : 0; };
    Object.keys(this.PAGES).forEach(p => {
      const [n, sub] = this.PAGES[p];
      if (!q) { if (!(s.recent || []).includes(p)) out.push({ tag: '前往', tagBg: '#3f8cf3', main: n, sub, run: () => this.go(p) }); return; }
      const sc = lvl(n, 100) || (hits(n + ' ' + p) ? 80 : hits(n + ' ' + p + ' ' + sub + ' ' + this.famLabel(p)) ? 50 : 0);
      if (sc) add(sc, { tag: '前往', tagBg: '#3f8cf3', main: n, sub, run: () => this.go(p) });
    });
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
        add(sc, { tag: '功能', tagBg: '#16a3a3', main: title, sub: '「' + this.PAGES[p][0] + '」' + (al ? '・符合「' + al + '」' : ''),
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
        add(lvl(nm, 96) || 70, { tag: '角色', tagBg: '#e2618f', main: nm, sub: (short && short !== nm ? short + '・' : '') + '角色圖鑑', run: () => { this.go('chars'); this.setState({ dbPick: { kind: 'char', id: cid } }); } });
      });
      /* 歌曲：曲名或作曲者（歌曲清單用 data/songs-index.js，打開搜尋時就先載好） */
      (s.songs || []).filter(x => hits(x.title + ' ' + (x.composer || ''))).slice(0, 6).forEach(x => {
        add(lvl(x.title, 94) || 45, { tag: '歌曲', tagBg: '#8a5cd0', main: x.title, sub: (x.composer || '') + (x.jp ? '・日服' : ''), run: () => { this.go('songs'); this.setState({ sq: x.title, sp: 1 }); } });
      });
      /* 活動：名稱或期數（首頁載過活動列表才有） */
      const evq = /^\d{1,3}$/.test(fq) ? +fq : 0;
      (s.evList || []).filter(e => e && (evq ? e.id === evq : hits(e.name || e.event_name || ''))).slice(0, 4).forEach(e => {
        add(evq ? 93 : 45, { tag: '活動', tagBg: '#d9822b', main: (e.name || e.event_name || ('第 ' + e.id + ' 期')), sub: '第 ' + e.id + ' 期・活動資料', run: () => { this.setState({ eiId: e.id, eiQ: '' }); this.go('evinfo'); } });
      });
      ranked.sort((x, y) => y.sc - x.sc || x.i - y.i);
      const capTag = {};   // 同一類最多幾筆，免得一類把清單塞滿
      ranked.forEach(({ r }) => { const c = capTag[r.tag] = (capTag[r.tag] || 0) + 1; if (c <= (r.tag === '前往' ? 8 : 5)) out.push(r); });
    }
    this.PRESETS && Object.keys(this.PRESETS).forEach(k => {
      const p = this.PRESETS[k];
      if (q && !p.n.toLowerCase().includes(lq)) return;
      out.push({ tag: '預設', tagBg: '#22c3d6', main: '套用情境：' + p.n, sub: '加成 ' + p.bonus + '% · 體力 ' + p.energy, run: () => { this.applyPreset(k); this.setState({ page: 'calc', cmdk: false }); } });
    });
    if (q) {
      // 彩蛋：只有打到相關的字才會浮出來
      if (/存石|存水晶|水晶規劃|要不要抽|抽不抽|未來卡池|規劃|plan/i.test(q)) out.unshift({ tag: '工具', tagBg: '#7a4fc0', main: '存石規劃', sub: '未來一年每一池的 PU 卡與持卡對照，水晶收支推算到每池能存幾抽', run: () => this.go('plan') });
      if (/帳號分析|分析帳號|我的帳號|角色等級|平均等級|收集率|FC|AP|挑戰|profile/i.test(q)) out.unshift({ tag: '工具', tagBg: '#2f6fb5', main: '帳號分析', sub: '綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料、兩帳號比較', run: () => this.go('profile') });
      if (/名片|自訂名片|拼圖|色塊|namecard/i.test(q)) out.unshift({ tag: '工具', tagBg: '#c2477a', main: '名片拼圖', sub: '上傳圖片，自動拆成自訂名片能用的圖形與拼圖步驟', run: () => this.go('namecard') });
    if (/摸魚|摸魚表|哪個難度|活動P|活動 P|每小時|ep-calc/i.test(q)) out.unshift({ tag: '工具', tagBg: '#111111', main: '摸魚表', sub: '活動 P 查詢：每首歌該打哪個難度、最輕鬆又幾乎不虧 P 的選擇', run: () => { location.href = './ep-calc'; } });
    if (/菜根|機器人|bot|排班系統|展示|demo/i.test(q)) out.unshift({ tag: '展示', tagBg: '#5b7cff', main: '菜根機器人展示', sub: 'Discord × 網頁 × Google 試算表，一分半看完', run: () => { location.href = './botdemo.html'; } });
      if (/豆森工作室|像素|像素畫|方塊|瓷磚|設計圖|看板|mystudio|pixel/i.test(q)) out.unshift({ tag: '工具', tagBg: '#4a8f2f', main: '豆森工作室', sub: '圖片轉彩色方塊像素畫（材料、步驟、設計圖、建造播放）、家具擺設模擬、生日看板', run: () => this.go('mystudio') });
      if (/星圖|星空|星座|天文|彩蛋|starmap|songscape/i.test(q)) out.unshift({ tag: '彩蛋', tagBg: '#c9a24a', main: 'SEKAI 星圖', sub: '全曲庫的天文圖鑑：七百多首歌化成一片星空', run: () => this.openStarmap(true) });
      if (/迴響|冒險|遊戲|記者會|公關|echoes|rpg|game/i.test(q)) out.unshift({ tag: '特別專案', tagBg: '#c9a24a', main: '迴響之境 ECHOES', sub: '在六個 SEKAI 之間漂流的抽象冒險：踩拍前進、調音鍛造、危機記者會', run: () => { location.href = 'echoes.html'; } });
      if (/聲紋|傅立葉|頻譜|soundprint|fourier|spectr/i.test(q)) out.unshift({ tag: '特別專案', tagBg: '#c9a24a', main: 'SEKAI 聲紋', sub: '每一首歌的傅立葉肖像：真正的短時傅立葉轉換畫成極座標聲紋', run: () => { location.href = 'soundprint.html'; } });
      (this.state.gachas || []).filter(g => hits((g.n || '') + ' ' + (g.ch || ''))).slice(0, 6).forEach(g => {
        out.push({ tag: '卡池', tagBg: '#b07500', main: g.n, sub: this.md(this.pd(g.s)) + ' – ' + this.md(this.pd(g.e)), run: () => this.setState({ page: 'gacha', gq: g.n, gp: 1, cmdk: false }) });
      });
      /* 指令面板的曲目搜尋跟共用設定用同一支正規化:原本只比對日文原名,
         曲庫裡有中文譯名的兩百多首用中文打就找不到。 */
      const nq = this.normSong(q);
      (this.state.epSongs || []).filter(x => this.songHay(x).includes(nq)).slice(0, 6).forEach(x => {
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
    this.setState({ cmdk: false }); this.loadHelp().then(() => { this.hpToggle(true); this.hpAsk(q); }).catch(() => {});
  }
  _copyLink() {
    if (this.state.mobile && navigator.share) { navigator.share({ title: document.title, url: location.href }).catch(() => {}); return; }
    try { navigator.clipboard.writeText(location.href).then(() => this._toast('已複製這一頁的連結'), () => this._toast('無法複製，請手動複製網址')); } catch (e) { this._toast('無法複製，請手動複製網址'); }
  }
  /* ⌘K 搜得到的設定項目：[顯示名稱, 設定頁的區塊 id, 關鍵字] */
  SET_SEARCH = [
    ['伺服器（台服／日服）', 'set-game', '伺服器 台服 日服 jp tw server 切換'],
    ['介面語言', 'set-game', '語言 language english 英文 日文 日本語 简体 簡體 中文 翻譯'],
    ['綁定 Player ID', 'set-game', '綁定 id uid player 玩家 解除綁定 遊戲帳號'],
    ['歌曲音源版本', 'set-game', '音源 試聽 虛擬歌手 世界 ver vocal 播放'],
    ['主題（淺色／深色）', 'set-look', '主題 深色 淺色 夜間 黑色 暗色 模式 dark light theme 護眼'],
    ['顯示版本', 'set-look', '顯示版本 外觀 皮膚 skin 換裝 文青 舞台 筆記本 偶像 街頭 遊樂園 虛空 賽道 セカイ'],
    ['配色風格與合鳴', 'set-look', '配色 顏色 色彩 合鳴 tone color'],
    ['團體主題色', 'set-look', '團體 主題色 應援色 顏色 ln mmj vbs ws 25'],
    ['開場動畫', 'set-look', '開場 動畫 自動播放 intro 關掉動畫'],
    ['首頁與側欄版面', 'set-layout', '版面 排序 順序 隱藏 側欄 選單 首頁 區塊 自訂 layout'],
    ['備份與還原', 'set-data', '備份 匯出 匯入 還原 清除 本機 資料 換手機 backup'],
    ['功能引導與快捷鍵', 'set-data', '引導 新手 快捷鍵 鍵盤 shortcut'],
  ];
  NAV_OPEN_DEFAULT = ['今天', '活動', '圖鑑', '工具', '我的'];   // 五個空間、23 個家族，預設全開
  /* 側邊欄「特別專案」的外部頁面：id → 網址（星圖走流星轉場的彩蛋入口） */
  EXTERNAL = { x_starmap: 'starmap.html', x_theater: 'theater.html', x_soundprint: 'soundprint.html', x_echoes: 'echoes.html', x_live2d: 'live2d', x_assets: 'assets' };
  navOpen(label) {
    const f = this.state.navFold || {};
    if (f[label] != null) return !f[label];
    return this.NAV_OPEN_DEFAULT.includes(label) || /^常用/.test(label);
  }
  /* ===== 收藏與待辦（sekai-fav；備份與雲端同步一起帶） ===== */
  favKey(kind, id) { return kind + ':' + id; }
  isFav(kind, id) { const k = this.favKey(kind, id); return (this.state.favs || []).some(f => f.k === k); }
  toggleFav(item) {
    const k = this.favKey(item.kind, item.id);
    const cur = this.state.favs || [], has = cur.some(f => f.k === k);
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
  mstLack() {
    const s = this.state, d = s.mst, done = s.mstDone || {}, own = s.mstOwn || {};
    if (!d) return null;
    const g = {}, freeBp = this.freeBpSet();
    d.rows.forEach(r => { if (done[r[0]]) return; r[2].forEach(c => { if (c[0] !== 'f' || own[c[1]] || freeBp.has(c[1])) return; g[c[1]] = (g[c[1]] || 0) + 1; }); });
    const ids = Object.keys(g);
    return { n: ids.length, talks: ids.reduce((a, id) => a + g[id], 0) };
  }
  favVals(s) {
    const out = {};
    if (s.page !== 'favs') return out;
    const KIND = { card: '卡片', char: '角色', fix: '家具', mat: '素材', song: '歌曲', gacha: '卡池', live: '虛擬 Live', comic: '一格漫畫' };
    const favs = (s.favs || []).slice().sort((a, b) => (b.t || 0) - (a.t || 0));
    const groups = {};
    favs.forEach(f => { const g = groups[f.kind] || (groups[f.kind] = { kind: f.kind, label: KIND[f.kind] || f.kind, items: [] }); g.items.push({ k: f.k, n: f.n || (f.kind + ' #' + f.id), p: f.p || 'home', patchJson: JSON.stringify(f.patch || {}) }); });
    out.favGroups = Object.values(groups).map(g => Object.assign(g, { count: g.items.length + ' 項' }));
    out.favN = favs.length; out.favEmpty = !favs.length;
    const todo = [];
    const pl = this.planInfo();
    /* 目標是預設的 100 萬、使用者從沒設定過時，不要假裝他有一個「距目標還差」的待辦；改成引導去設定 */
    let goalSet = false; try { goalSet = localStorage.getItem('sekai-app-goal') != null; } catch (e) {}
    const wan = v => v >= 10000 ? (Math.round(v / 1000) / 10) + ' 萬' : this.n(v);   // 待辦用「萬」，跟全站中文寫法一致（short() 的 W 是給圖表的）
    if (pl.active && !goalSet) todo.push({ id: 'plan', ic: '跑榜', t: '設定本期跑榜目標', s: '在活動試算選目標名次或分數，這裡就會算出每天要打幾場', p: 'calc', patchJson: JSON.stringify({ ctab: 'plan' }) });
    else if (pl.active && pl.left > 0) todo.push({ id: 'plan', ic: '跑榜', t: '跑榜：距目標還差 ' + wan(pl.left) + ' EP', s: pl.perDay ? ('每天約 ' + this.n(pl.perDay) + ' 場（約 ' + pl.hrsDay + ' 小時），還有 ' + pl.daysLeft + ' 天') : '到計算中心的活動試算設定每局 EP', p: 'calc', patchJson: JSON.stringify({ ctab: 'plan' }) });
    /* 豆森待辦只給真的在用豆森收集功能（勾過持有或看過對話）的人；資料還沒載到時顯示讀取中，不要整張卡空白 */
    const mstUsed = Object.keys(s.mstOwn || {}).length > 0 || Object.keys(s.mstDone || {}).length > 0;
    const lack = mstUsed ? this.mstLack() : null;
    out.favMstLoad = mstUsed && !s.mst;
    if (lack && lack.n) todo.push({ id: 'mst', ic: '豆森', t: '豆森：還缺 ' + this.n(lack.n) + ' 件家具', s: '做出來可解鎖 ' + this.n(lack.talks) + ' 則還沒看的對話', p: 'mstalk', patchJson: JSON.stringify({ mstView: 'fix', mstOwnF: 'no', mstStat: 'todo' }) });
    if (s.me && s.unread) todo.push({ id: 'notice', ic: '通知', t: '有 ' + s.unread + ' 則未讀通知', s: '訂閱的偵測或站內訊息', p: 'notices', patchJson: '{}' });
    if (!s.pid) todo.push({ id: 'pid', ic: '綁定', t: '還沒綁定 Player ID', s: '綁定後首頁與活動總覽會顯示你的名次與進度', p: 'home', patchJson: '{}' });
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
    // 首頁／活動總覽也要算每局 EP，曲庫沒載入時先載（一次，之後同計算中心共用）
    if (!this.songById(s.songKey)) { if (!s.epErr) this.loadEpSongs(); return ''; }
    const pi = this.planInfo();
    if (!pi.active || !(pi.left > 0) || !pi.perDay) return '';
    return '跑榜計畫：距目標 ' + this.short(pi.left) + ' EP，每天約 ' + this.n(pi.perDay) + ' 場（約 ' + pi.hrsDay + ' 小時）· 還有 ' + pi.daysLeft + ' 天' + (pi.feasible ? '' : ' · 超過每天可玩時數');
  }
  /* 活動試算的「目標名次」籤：各段預測終線（沒有模型就用現在的榜線） */
  planTierChips(s) {
    let rows = []; try { const ba = this.borderAnalysis(); rows = ba ? ba.rows : []; } catch (e) {}
    if (!rows.length) rows = this.bordersOf(s.borders).map(t => ({ rank: t.rank, score: t.score }));
    const want = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    const chip = on => ({ bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
    return rows.filter(t => want.includes(t.rank)).map(t => { const v = Math.round(t.proj != null ? t.proj : t.score); return Object.assign({ v, rank: t.rank, n: 'T' + this.n(t.rank) + ' · ' + this.short(v) }, chip(s.planTier === t.rank)); });
  }
  /* 抽卡預算：現在的水晶＋每天存的 × 天數，對照天井差多少、約合台幣 */
  gachaBudget(g) {
    const s = this.state, days = Math.max(0, +s.gcDays || 0), then = (+s.gcC || 0) + days * Math.max(0, +s.gcDaily || 0);
    const lack = Math.max(0, g.toCeil - then), rate = Math.max(0.1, +s.jRate || 7);
    return { then, pulls: Math.floor(then / 300), lack, twd: Math.ceil(lack / rate) };
  }
  gcUpcoming(s) {
    const now = Date.now(), chip = on => ({ bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
    return (s.gachas || []).filter(g => g.s && this.pd(g.s).getTime() > now).sort((a, b) => this.pd(a.s) - this.pd(b.s)).slice(0, 6)
      .map(g => { const days = Math.max(1, Math.ceil((this.pd(g.s).getTime() - now) / 86400000)); const nm = String(g.n || '卡池'); return Object.assign({ v: days, full: nm + '（' + this.md(this.pd(g.s)) + '）', n: (nm.length > 16 ? nm.slice(0, 15) + '…' : nm) + ' · ' + days + ' 天後' }, chip(+s.gcDays === days)); });
  }
  applyPreset(k) {
    const p = this.PRESETS[k]; if (!p) return;
    this.setState({
      preset: k, power: p.power, bonus: p.bonus, energy: p.energy, skill: p.skill, s6: p.s6,
      mode: p.mode, songKey: p.song, diff: p.diff, goal: p.goal, scoreMode: p.scoreMode
    });
    try { localStorage.setItem('sekai-app-goal', String(p.goal)); } catch (e) {}
  }

  renderVals() {
    const s = this.state, P0 = (this.SRV === 'jp' && s.page === 'home') ? ['日服現況', '切到日服時的首頁：日服版本、進行中的活動與即時榜線、開放中的卡池與新曲'] : (this.PAGES[s.page] || this.PAGES.home);
    const P = (this.SRV === 'jp' && this.SRV_SUB[s.page]) ? [P0[0], this.SRV_SUB[s.page]] : P0;
    const isDesktop = !s.mobile;
    const chip = (on, c) => on
      ? { bg: c || 'var(--ink-grad)', fg: '#fff', bd: 'transparent', sh: 'var(--sh-sm)' }
      : { bg: 'var(--card)', fg: 'var(--text)', bd: 'var(--border)', sh: 'none' };
    const seg = on => on ? { bg: 'var(--card)', fg: 'var(--ink)', sh: 'var(--sh-sm)' } : { bg: 'transparent', fg: 'var(--text-3)', sh: 'none' };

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
    const navExtra = this.EXTRA_LINKS.map(([id, name, dot]) => ({ id, name, dot, isNew: !!(this.isNew && this.isNew(id, 14)) }));
    const subTabs = this.famTabs(s.page).map((id, i) => ({ id, ix: String(i + 1).padStart(2, '0'), isNew: !!(this.isNew && this.isNew(id)), name: this.PAGES[id][0], on: id === s.page ? 'true' : 'false', cur: id === s.page ? 'page' : 'false',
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
        id, name, dot, tag: tag || '',
        bg: navCur === id ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent',
        fg: navCur === id ? 'var(--accent-deep)' : 'var(--text)',
        cur: navCur === id ? 'page' : 'false', isNew: !!(this.famIsNew && this.famIsNew(id))
      }));
      return { label, ic: ['today', 'event', 'db', 'tool', 'me'][gi] || 'today', open, arrow: open ? '▾' : '▸', count: open ? '' : String(all.length), items: open ? all : all.filter(it => it.id === navCur),
        hub, cur: hubOn ? 'page' : 'false', bg: hubOn ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent', fg: hubOn ? 'var(--accent-deep)' : 'var(--text-3)',
        hubTitle: hub === 'home' ? '首頁' : label + '空間首頁', foldLabel: (open ? '摺疊' : '展開') + label + (open ? '' : '（' + all.length + ' 項）') };
    });
    // 第六顆「更多」打開全部功能選單：以前只能長按 Dock 叫出，畫面上看不到入口
    const dockSpec = [['home', '今天', '#4ad1e8'], ['hubEvent', '活動', '#ff9db4'], ['hubDb', '圖鑑', '#7fb4f7'], ['hubTool', '工具', '#3ee0a8'], ['hubMe', '我的', '#ffd94d'], ['more', '更多', '#8b93ac']];
    const dockHub = s.page === 'favs' || s.page === 'notices' ? 'home' : (this.hubOf(s.page) || s.page);   // 在子頁時也把所屬空間點亮（今天＝首頁、收藏與待辦）
    const DOCK_IC = { home: 'today', hubEvent: 'event', hubDb: 'db', hubTool: 'tool', hubMe: 'me', more: 'more' };
    const dockItems = dockSpec.map(([id, name, dot]) => ({
      id, name, dot, ic: DOCK_IC[id] || 'today', cur: dockHub === id ? 'page' : 'false',
      bg: 'transparent',    // 選取底色改由 .dock-bar::before 的滑動膠囊畫（見 app.html），換分頁時從舊位置滑過去
      fg: dockHub === id ? 'var(--accent-deep)' : 'var(--text-2)'
    }));
    const dockIdx = dockSpec.findIndex(d => d[0] === dockHub);
    /* 樞紐頁：狀態一句話＋子頁卡片 */
    /* 狀態列：一句話＋（有意義時）整列可點；hubStatusGo 是點了要去的頁，hubStatusAct 是右側的動作字 */
    let hubStatusGo = '', hubStatusAct = '';
    const hubStatus = (() => {
      if (s.page === 'hubEvent') { const e = this.eventOf(s.live); const pd = s.pdata || {};
        if (!e.id) return s.liveLoad ? '讀取活動資料…' : s.liveErr ? '活動資料暫時載不到，稍後自動重試' : '目前沒有進行中的活動';
        hubStatusGo = 'event'; hubStatusAct = '活動總覽 →';
        const ea = e.aggregate_at || e.closed_at || e.aggregated_at || e.end_at, eaMs = ea ? new Date(ea).getTime() : 0, sa = e.start_at || e.started_at, saMs = sa ? new Date(sa).getTime() : 0, nw = Date.now();
        const when = saMs && nw < saMs ? '　·　' + this.dur(saMs - nw) + '後開始' : eaMs && nw < eaMs ? '　·　剩 ' + this.dur(eaMs - nw) : eaMs ? '　·　已結算' : '';
        return (saMs && nw < saMs ? '即將開始：' : eaMs && nw >= eaMs ? '' : '進行中：') + (e.name || '') + when + (pd.myRank ? '　·　我的名次 #' + this.n(pd.myRank) : '') + (pd.myScore != null ? '　·　' + this.short(pd.myScore) + ' P' : ''); }
      if (s.page === 'hubDb') { const b = s.built || {}; const d = b.cards || b.stories || ''; return d ? '圖鑑資料最近更新 ' + d : '卡片、歌曲、家具、劇情與 Live 圖鑑，資料每天自動重建（讀取資料版本…）'; }
      if (s.page === 'hubTool') { if ((s.calcPresets || []).length) return '已存 ' + s.calcPresets.length + ' 組計算設定'; hubStatusGo = 'calc'; hubStatusAct = '到計算中心設定 →'; return '還沒存任何計算設定：計算中心可以把常用的加成、體力存成一組'; }
      if (s.page === 'hubMe' || s.page === 'hubCom') {
        if (!s.me) { hubStatusGo = 'account'; hubStatusAct = '登入'; return s.me === undefined ? '讀取登入狀態…' : '登入後可用車隊排班、提問所與 AI 助手'; }
        if (s.unread) { hubStatusGo = 'notices'; hubStatusAct = '看通知 →'; }
        return (s.unread ? '有 ' + s.unread + ' 則未讀通知' : '沒有未讀通知') + (s.me.is_admin ? '　·　管理員' : ''); }
      return '';
    })();
    const hubCards = (this.HUBS[s.page] || []).filter(id => this.PAGES[id] && !(id === 'admin')).map(id => { const it = navItemOf[id] || (navSpec.flatMap(g => g[1]).find(x => x[0] === id)) || [id, this.PAGES[id][0], '#8b93ac']; const fam = this._famIndex()[id]; const subs = fam && fam[0] === id ? this.famTabs(id).map(x => this.PAGES[x][0]) : [];
      // 樞紐卡片：有子頁的家族列出成員頁名（比入口頁自己的描述更能看出裡面有什麼），單頁家族沿用頁面描述
      return { id, name: this.famLabel(id) || this.PAGES[id][0], desc: subs.length > 1 ? subs.join('・') : this.PAGES[id][1], dot: it[2] || '#8b93ac', ix: '', ext: false, isNew: !!(this.famIsNew && this.famIsNew(id)) }; })
      .map((c, i) => Object.assign(c, { ix: String(i + 1).padStart(2, '0') }))
      /* 特別專案放進所屬家族所在的空間，當「延伸」卡片 */
      .concat(this.EXTRA_LINKS.filter(([id]) => (this.HUBS[s.page] || []).includes(this.EXTRA_FAM[id])).map(([id, name, dot]) => ({ id, name, desc: this.EXTRA_DESC[id] || '', dot, ix: '延伸 · ' + this.famLabel(this.EXTRA_FAM[id]), ext: true, isNew: !!(this.isNew && this.isNew(id)) })));

    /* 首頁：活動 */
    const ev = this.eventOf(s.live);
    const endAt = ev.aggregate_at || ev.closed_at || ev.aggregated_at || ev.end_at;
    const startAt = ev.start_at || ev.started_at || ev.startAt;
    /* 榜線公布：結算之後約 10 分鐘（HiSekai 2026-09 新增 ranking_announce_at）。
       跑榜的人在意的是「幾點看得到最終名次」，不只是幾點截止。 */
    const annMs = ev.ranking_announce_at ? new Date(ev.ranking_announce_at).getTime() : null;
    const annLabel = annMs ? (() => { const d = new Date(annMs); const hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0');
      return '榜線公布 ' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm + (annMs < Date.now() ? '（已公布）' : ''); })() : '';
    const endMs = endAt ? new Date(endAt).getTime() : null;
    const startMs = startAt ? new Date(startAt).getTime() : null;
    const now = Date.now();
    this._endMs = (startMs && now < startMs) ? startMs : endMs;   // 給每秒倒數直接寫 DOM 用，免整頁重算；開跑前倒數的是開始時間
    let prog = 0;
    if (startMs && endMs && endMs > startMs) prog = Math.max(0, Math.min(1, (now - startMs) / (endMs - startMs)));
    const myRanks = this.ranksOf(s.live);
    const myBorders = this.bordersOf(s.borders);
    const pd = s.pdata || {};

    const hhmm = ms => { const d = new Date(ms); return this.md(d) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    /* 首頁依活動階段給建議：開跑前／開跑／中盤／最後衝刺／結算中／下期預告，各配四個捷徑 */
    const phase = (() => {
      if (!ev.id || (!startMs && !endMs)) return null;   // 沒活動資料就不猜
      const A = (n, p, patch) => ({ n, p, patchJson: JSON.stringify(patch || {}) });
      const nextEv = (s.evList || []).filter(e => e.start_at && new Date(e.start_at).getTime() > now).sort((a, b) => new Date(a.start_at) - new Date(b.start_at))[0] || null;
      const preActs = [A('活動加分卡', 'event'), A('當期卡池', 'gacha'), A('體力回復試算', 'calc', { ctab: 'stam' }), A('上期回顧', 'recap')];
      if (startMs && now < startMs) return { k: 'pre', label: '開跑前', tone: '#3f8cf3', title: '距開始 ' + this.dur(startMs - now) + '　·　' + hhmm(startMs) + ' 開跑',
        tip: '先看加分卡與卡池，把隊伍組好；開跑前把體力回滿、卡池要抽的先抽，開跑第一天就能上速度。', acts: preActs };
      if (endMs && now >= endMs) {
        const annDone = annMs ? now >= annMs : now >= endMs + 600000;
        if (nextEv) { const ns = new Date(nextEv.start_at).getTime();
          return { k: 'next', label: '下期預告', tone: '#9a63d8', title: (nextEv.name || '下期活動') + '　·　' + hhmm(ns) + ' 開始（' + this.dur(ns - now) + '）',
            tip: '結算後的空檔：領獎、補豆森素材、算下期抽卡預算；下期加分卡公布後再組隊。', acts: [A('最終榜線', 'rank', { rankTab: 'border' }), A('上期回顧', 'recap', { recapEv: String(ev.id || '') }), A('抽卡預算', 'calc', { ctab: 'gacha' }), A('活動日曆', 'calendar')] }; }
        return { k: 'post', label: annDone ? '已結算' : '結算中', tone: '#8b93ac', title: annDone ? '名次已公布，可以領獎了' : '結算後約 10 分鐘公布最終名次',
          tip: '看最終榜線與自己的名次曲線，順手存一張分享圖；下期時間出來會顯示在這裡。', acts: [A('最終榜線', 'rank', { rankTab: 'border' }), A('上期回顧', 'recap', { recapEv: String(ev.id || '') }), A('收藏與待辦', 'favs'), A('活動日曆', 'calendar')] };
      }
      if (endMs && endMs - now < 86400000) return { k: 'final', label: '最後衝刺', tone: '#ff5c7a', title: '剩 ' + this.dur(endMs - now) + '　·　' + hhmm(endMs) + ' 結算',
        tip: '最後一天榜線通常再漲一到兩成：盯目標分段的時速，別等結算前一小時才補分；結算前 10 分鐘的場次可能算不進去。', acts: [A('分段榜線', 'rank', { rankTab: 'border' }), A('摸魚表', 'calc', { ctab: 'moyu' }), A('跑榜工作室', 'deckpro'), A('活動試算', 'calc', { ctab: 'plan' })] };
      if (prog < 0.3) return { k: 'early', label: '開跑階段', tone: '#0eb3c5', title: '已過 ' + Math.round(prog * 100) + '%　·　先定目標與每天要打的場數',
        tip: '用活動試算把目標分段換算成每天場數，效率排行挑歌；前段榜線還沒定型，不用急著追。', acts: [A('活動試算', 'calc', { ctab: 'plan' }), A('活動加分卡', 'event'), A('效率排行', 'calc', { ctab: 'eff' }), A('榜線走勢', 'rank')] };
      return { k: 'mid', label: '中盤', tone: '#f0a020', title: '已過 ' + Math.round(prog * 100) + '%　·　對照榜線調整節奏',
        tip: '中盤榜線最準：看終線預測決定要加速還是摸魚，體力別攢到最後一天。', acts: [A('分段榜線', 'rank', { rankTab: 'border' }), A('摸魚表', 'calc', { ctab: 'moyu' }), A('分析中心', 'analysis'), A('活動試算', 'calc', { ctab: 'plan' })] };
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
          n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, ch: g.ch || '', chSd, hasSd: chSd.length > 0, patchJson: JSON.stringify({ gachaGid: g.id }),
          when: started ? '進行中 · 至 ' + this.md(b) : this.md(a) + ' 開始（' + Math.max(1, Math.ceil((a.getTime() - now) / 86400000)) + ' 天後）'
        };
      });

    /* 首頁右半：當前主要卡池（進行中、非有償／常駐；本期活動池優先，再依開始日新到舊）與遊戲通知 */
    const evId = String(ev.id || ev.event_id || '');
    const homeGacha = (s.gachas || []).map(g => ({ g, a: this.pd(g.s), b: this.pd(g.e) }))
      .filter(x => x.a && x.b && x.a.getTime() <= now && x.b.getTime() + 86399000 >= now && x.g.t !== '有償池' && x.g.t !== '常駐池')
      .sort((x, y) => ((evId && String(y.g.eid) === evId ? 1 : 0) - (evId && String(x.g.eid) === evId ? 1 : 0)) || (y.a - x.a))
      .slice(0, 3)
      .map(({ g, a, b }) => {
        const tn = this.tone(g.t), left = Math.max(1, Math.ceil((b.getTime() + 86399000 - now) / 86400000));
        const chSd = this.chSdList(g.ch);
        return { id: g.id, n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, ch: g.ch || '', chSd, hasSd: chSd.length > 0, patchJson: JSON.stringify({ gachaGid: g.id }),
          range: this.md(a) + ' – ' + this.md(b), left: left <= 1 ? '最後一天' : '剩 ' + left + ' 天', leftFg: left <= 1 ? 'var(--bad)' : 'var(--accent-deep)',
          note: g.note || '', main: (evId && String(g.eid) === evId) ? '本期活動池' : '' };
      });
    const NTAG = { information: ['公告', '#7fb4f7'], event: ['活動', '#ff9db4'], gacha: ['招募', '#c39df2'], music: ['樂曲', '#5ec9f2'], campaign: ['企劃', '#ffb86b'], update: ['更新', '#3ee0a8'], bug: ['問題', '#e0576a'] };
    const homeNews = (s.news || []).filter(x => x.s <= now && !(x.e && x.e < now)).slice(0, s.mobile ? 3 : 6)
      .map(x => ({ id: x.id, title: x.title, tag: (NTAG[x.tag] || [x.tag])[0], tagBg: (NTAG[x.tag] || ['', '#888'])[1], tagFg: this.fgOn((NTAG[x.tag] || ['', '#888'])[1]), date: this.dbDate(x.s), url: x.url || '#' }));

    /* 計算結果 */
    const epR = this.epResult(), pl = this.plan(), goal = +s.goal || 0, cur = +s.cur || 0;
    const left = pl.left, plays = pl.plays, hours = pl.totalMin / 60;
    const song = this.songById(s.songKey);
    const modeLabels = { solo: '個人', auto: '自動', multi: '協力', cheer: '排位對戰' };

    let resultLabel = '', resultValue = '', resultSub = '', resultStats = [], calcFields = [], formulaText = '', formulaNote = '', calcInputTitle = '', planDays = [], planDaysNote = '';
    if (s.ctab === 'ep') {
      calcInputTitle = 'EP 精算參數';
      calcFields = [
        { k: 'skill', label: '平均技能倍率（實效）', value: s.skill },
        { k: 's6', label: 'S6 倍率（第 6 技能欄）', value: s.s6 },
        { k: 'score', label: '分數（直接輸入時使用）', value: s.score },
        { k: 'life', label: '結束剩餘 Life（排位對戰）', value: s.life }
      ];
      resultLabel = '每局活動 P';
      resultValue = this.n(epR.ep);
      resultSub = modeLabels[s.mode] + ' · 加成 ' + s.bonus + '% · R' + epR.rate + ' · 體力 ' + s.energy + '（×' + epR.F + '）';
      resultStats = [
        { l: 'EP / 分鐘', v: this.n(epR.perMin), sub: '含載入 +15s' },
        { l: 'EP / 小時', v: this.short(epR.perHour), sub: '不間斷周回' },
        { l: '每體力 EP', v: this.n(epR.perEnergy), sub: '省體力指標' },
        { l: '推算分數', v: this.short(epR.score), sub: s.scoreMode === 'direct' ? '直接輸入' : '由綜合力推算' }
      ];
      formulaText = epR.detail;
      formulaNote = 'sekai-calculator v0.17（scoot method）：Solo/Auto 用 ⌊score/20000⌋；Multi/Cheer 用 ⌊(score + 0.075×綜合力×5)/17000⌋ + 123。體力倍率 0→1、1→5、2→10、3→15、4→20、5→25、6→27、7→29、8→31、9→33、10→35。';
    } else if (s.ctab === 'eff') {
      calcInputTitle = '效率排行參數';
      calcFields = [
        { k: 'skill', label: '平均技能倍率', value: s.skill },
        { k: 's6', label: 'S6 倍率', value: s.s6 },
        { k: 'interval', label: '每場間隔（秒）', value: s.interval }
      ];
      resultLabel = '目前選曲效率';
      resultValue = this.short(epR.perHour) + ' EP/h';
      resultSub = (song ? song.t : '未選曲') + ' · ' + epR.time + 's · R' + epR.rate;
      resultStats = [
        { l: '每局 EP', v: this.n(epR.ep), sub: modeLabels[s.mode] },
        { l: '每分 EP', v: this.n(epR.perMin), sub: '含間隔' },
        { l: '每小時場次', v: (3600 / (epR.time + (+s.interval || 50))).toFixed(1), sub: '間隔 ' + s.interval + 's' },
        { l: '每小時體力', v: this.n(Math.round((+s.energy || 0) * 3600 / (epR.time + (+s.interval || 50)))), sub: '體力 ' + s.energy + '/場' }
      ];
      formulaText = 'EP/h = 每局 EP × 3600 ÷ (歌長 + 間隔)';
      formulaNote = '排行依所選難度與模式重算全曲庫；間隔含結算與選歌時間，車隊常用 45–60 秒。';
    } else if (s.ctab === 'moyu') {
      calcInputTitle = '摸魚表參數';
      calcFields = [
        { k: 'skill', label: '平均技能倍率', value: s.skill },
        { k: 's6', label: 'S6 倍率', value: s.s6 },
        { k: 'interval', label: '每場間隔（秒）', value: s.interval },
        { k: 'moyuLimit', label: '顯示筆數', value: s.moyuLimit }
      ];
      const mo = this.moyuRanking(s.moyuSort || 'ep', 1, false)[0];
      resultLabel = '目前設定下的最高 PT';
      resultValue = mo ? this.n(mo.ep) : '—';
      resultSub = mo ? (mo.title + ' · ' + (this.DIFF_NAME[mo.diff] || mo.diff) + ' Lv.' + mo.lv) : '曲庫載入中…';
      resultStats = [
        { l: '每小時 P', v: mo ? this.short(mo.eph) : '—', sub: '間隔 ' + s.interval + 's' },
        { l: '每體力 P', v: mo ? this.n(mo.epe) : '—', sub: '體力 ' + s.energy + '/場' },
        { l: '推算分數', v: mo ? this.short(mo.score) : '—', sub: modeLabels[s.mode] },
        { l: '歌長', v: mo ? (mo.time + 's') : '—', sub: mo ? ('係數 R' + mo.rate) : '' }
      ];
      formulaText = '每首歌先在 綠/藍/黃/紅/紫 五個難度裡挑出活動 P 最高的那一個，再把所有彩譜加回來一起排。';
      formulaNote = '彩譜(APPEND)不參與五選一 —— 它跟同一首歌的其他難度是分開算的，所以有彩譜的歌會出現兩列：一列是五選一的贏家，一列是彩譜本身。同一首歌的歌長固定，所以「最高 P」跟「最高每小時 P」挑出來的難度必然相同。';
    } else if (s.ctab === 'plan') {
      calcInputTitle = '活動試算';
      calcFields = [
        { k: 'goal', label: '目標 EP', value: s.goal },
        { k: 'cur', label: '目前 EP', value: s.cur },
        { k: 'skill', label: '平均技能倍率', value: s.skill },
        { k: 's6', label: 'S6 倍率', value: s.s6 },
        { k: 'planHrs', label: '每天可玩（小時）', value: s.planHrs }
      ];
      resultLabel = '需要場次';
      resultValue = plays ? this.n(plays) : '—';
      resultSub = '距目標 ' + this.short(left) + ' EP · 每局 ' + this.n(epR.ep) + ' EP';
      resultStats = [
        { l: '所需時間', v: hours >= 1 ? hours.toFixed(1) + ' h' : Math.round(pl.totalMin) + ' 分', sub: '每局 ' + Math.round(epR.cycle) + 's' },
        { l: '需要體力', v: this.n(pl.totalEnergy), sub: '每場 ' + s.energy + ' 體力' },
        { l: '差引體力', v: this.n(pl.net), sub: '已扣可回復 ' + this.n(pl.recoverable) },
        { l: '石換體約', v: this.n(pl.crystal), sub: '每 10 體 100 石' },
        { l: '約合台幣', v: 'NT$' + this.n(pl.twd), sub: s.jRate + ' 石/元' },
        { l: '每 NT$1', v: this.n(pl.epPerTwd), sub: '活動P' }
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
            energy: g ? this.n(energy) + (energy > rec ? '（缺 ' + this.n(Math.ceil(energy - rec)) + '）' : '') : '—', over: !!(cap && hrs > cap), lack: energy > rec,
            fg: (cap && hrs > cap) ? 'var(--bad)' : 'var(--ink)' });
        }
        planDaysNote = '每天 ' + this.n(Math.ceil(plays / days)) + ' 場、自然回復 48 體力／天' + (canE ? '＋罐子攤 ' + this.n(Math.round(canE)) + '／天' : '') + (cap ? '；每天可玩 ' + cap + ' 小時' : '') + '。體力「缺」的天要補罐或用石。';
      }
      formulaText = '場次 = ⌈(目標 − 目前) ÷ 每局 EP⌉；時間 = 場次 × (歌長 + ' + this.ohOf(s.mode) + 's)';
      formulaNote = '可回復體力 = 自然回復小時×2 ＋ 大罐×10 ＋ 小罐×5 ＋ 石×10。';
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
      resultStats = [{ l: '隊員總和', v: this.n((+s.m1 || 0) + (+s.m2 || 0) + (+s.m3 || 0) + (+s.m4 || 0)) + '%', sub: '÷ 5 計入' }];
      formulaText = '[' + s.leader + ' + 100 + (隊員總和 ÷ 5)] ÷ 100 = ' + mu.toFixed(4);
      formulaNote = '隊長技能全額計入，隊員技能總和除以 5。';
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
        { l: '屆時水晶', v: this.short(gb.then), sub: (+s.gcDays || 0) + ' 天後 · 可抽 ' + this.n(gb.pulls) + ' 次' },
        { l: '天井差額', v: gb.lack ? this.short(gb.lack) : '足夠', sub: gb.lack ? ('約 NT$' + this.n(gb.twd) + '（' + s.jRate + ' 石/元）') : '不用儲值' }
      ];
      formulaText = 'P(N) = 1 − (1 − ' + g.p + ')^N';
      formulaNote = g.note + '。4★ 3%、Fes 6%、指定 PU 每張 0.4%；單抽 300 水晶。';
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
        { l: '每天', v: this.n(sp.day), sub: sp.plays + ' 場 × ' + this.n(sp.per) + (sp.daysLeft ? ' · 到結算約 ' + this.n(sp.day * sp.daysLeft) : '') },
        { l: '下一段獎勵', v: sp.next ? this.n(sp.next[0]) : (sp.personal.length ? '全部達成' : '—'), sub: sp.next ? ('還要 ' + this.n(sp.need(sp.next[0])) + ' 場 · ' + sp.next[1]) : '' },
        { l: '值得刷到', v: sp.good ? this.n(sp.good[0]) : '—', sub: sp.good ? (sp.cur >= sp.good[0] ? '已達成，之後只剩稱號' : '還要 ' + this.n(sp.need(sp.good[0])) + ' 場' + (sp.plays ? '（約 ' + this.n(Math.ceil(sp.need(sp.good[0]) / sp.plays)) + ' 天）' : '')) : '沒有獎勵資料' },
        { l: '最高一段', v: last ? this.n(last[0]) : '—', sub: last ? ('還要 ' + this.n(sp.need(last[0])) + ' 場' + (sp.plays ? '（約 ' + this.n(Math.ceil(sp.need(last[0]) / sp.plays)) + ' 天）' : '')) : '' }
      ];
      formulaText = '每場應援點數 = 火數係數 × 評價係數';
      formulaNote = (sp.board ? '第 ' + (sp.ev.n || sp.ev.id) + ' 回是 6.4 新增的棋盤版：master 沒有火數係數與個人得分獎勵，個人獎勵改由棋盤格發放（共 ' + (sp.ev.tiles || 0) + ' 格、' + (sp.ev.turn || 0) + ' 回合）；下面的每場點數借' + (sp.refName || '前幾回') + '的係數，只供參考。' : '') + '係數直接讀台服 master 的應援活動表' + (sp.ev && !sp.borrowed ? '（第 ' + (sp.ev.n || sp.ev.id) + ' 回）' : '') + '：火 0～10 對應 1／5／10／15／19／23／26／29／31／33／35，S／A／B／C／D 評價對應 20／18／15／10／1，挑戰 Live 固定 10；假設每場都拿到所選評價，實際仍以遊戲內顯示為準。個人獎勵在 25,000 pt 後多半只剩稱號，教學的「40,000 pt 之後沒有資源性價比」也是這個意思。';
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
      resultSub = toFull > 0 ? ('約 ' + at(toFull) + ' 回滿 ' + max + ' 點') : '已經滿了，先打幾場再說';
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
        { k: 'ctrlNow', label: '目前活動P', value: s.ctrlNow },
        { k: 'ctrlGoal', label: '目標活動P', value: s.ctrlGoal },
        { k: 'bonus', label: '活動加成 %（留原值＝就用這個加成）', value: s.bonus }
      ];
      const now = Math.max(0, +s.ctrlNow || 0), goal = Math.max(0, +s.ctrlGoal || 0);
      const bo = +s.bonus || 0;
      const D = goal - now;                      // 還差多少活動P
      const step = 20000;                        // 單人場每 20,000 分 base +1
      const MAX_D = 10000;                       // 控分是最後微調用的，差額超過一萬就不是控分了
      // 單局活動P ＝ ⌊base × (1+加成)⌋ × 火倍率；base ＝ 100 + ⌊歌曲分數/20000⌋。
      // 分數打得出來才算數：單人場滿分實務上約 260 萬。
      const MAX_SCORE = 2600000, MIN_BASE = 100;
      const MAX_BASE = MIN_BASE + Math.floor(MAX_SCORE / step);
      const ENERGY = [0, 1, 2, 3, 5, 7, 10];
      const k = 1 + bo / 100;
      const scoreOf = base => ({ s1: (base - MIN_BASE) * step, s2: (base - MIN_BASE + 1) * step - 1 });

      // 先把「一段」能打出的所有活動P 列成表：一段 ＝ 同一配置(火 f、每局 base)打 n 局。
      // 之後兩段組合只要查表，不必再巢狀枚舉。
      const segs = [];                       // {f,m,n,base,per,val}
      const byVal = new Map();               // 活動P → 最省體力的那一段
      if (D > 0 && D <= MAX_D) {
        for (const f of ENERGY) {
          const m = this.EM[f] || 1;
          for (let base = MIN_BASE; base <= MAX_BASE; base++) {
            const per = Math.floor(base * k) * m;      // 這個配置每局的活動P
            if (per <= 0 || per > D) continue;
            for (let n = 1; n <= 8; n++) {
              const val = per * n;
              if (val > D) break;
              const seg = { f, m, n, base, per, val, energy: f * n };
              segs.push(seg);
              const old = byVal.get(val);
              if (!old || seg.energy < old.energy) byVal.set(val, seg);
            }
          }
        }
      }
      // 單段：一次到位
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
      plans.sort((x, y) => (x.energy - y.energy) || (x.n - y.n) || (x.segs.length - y.segs.length));
      // 湊不出來時掃鄰近加成（加成可用換卡微調）
      const alts = [];
      if (D > 0 && D <= MAX_D && !plans.length) {
        for (let db = 1; db <= 80 && alts.length < 6; db++) {
          for (const cand of [bo - db * 0.5, bo + db * 0.5]) {
            if (cand < 0 || alts.some(x => x.bonus === cand)) continue;
            const kk = 1 + cand / 100;
            let hit = null;
            for (const f of ENERGY) {
              const m = this.EM[f] || 1;
              for (let base = MIN_BASE; base <= MAX_BASE && !hit; base++) {
                const per = Math.floor(base * kk) * m;
                if (per <= 0 || per > D) continue;
                for (let n = 1; n <= 8; n++) {
                  if (per * n === D) { hit = { f, n, base, per, energy: f * n }; break; }
                  if (per * n > D) break;
                }
              }
              if (hit) break;
            }
            if (hit) alts.push(Object.assign({ bonus: cand }, hit, scoreOf(hit.base)));
          }
        }
      }
      this._ctrlPlans = plans.slice(0, 12).map(pl => Object.assign({}, pl, {
        segs: pl.segs.map(x => Object.assign({}, x, scoreOf(x.base))),
      }));
      this._ctrlAlts = alts;
      this._ctrlOver = D > MAX_D;

      calcInputTitle = '控分（反推達成方案）';
      resultLabel = '還差活動 P';
      resultValue = D > 0 ? this.n(D) : (D === 0 ? '已達標' : '已超過');
      resultSub = D > MAX_D
        ? ('差額 ' + this.n(D) + ' 超過 ' + this.n(MAX_D) + '，控分是最後微調用的')
        : (D > 0
          ? ('目前 ' + this.n(now) + ' → 目標 ' + this.n(goal) + ' · 加成 ' + bo + '% · ' + plans.length + ' 種組合')
          : (D === 0 ? '剛好等於目標' : ('超過目標 ' + this.n(-D) + ' P')));
      resultStats = [];
      formulaText = '單局活動P ＝ ⌊(100 ＋ ⌊歌曲分數 / 20,000⌋) × (1 ＋ 加成/100)⌋ × 火倍率';
      formulaNote = (D > MAX_D
        ? '請把差額縮到 ' + this.n(MAX_D) + ' 以內再算 —— 差額大的時候直接照平常打就好，控分是為了最後精準收尾。'
        : D <= 0 ? '把目標活動P 設得比目前高，就會列出達成方案。'
        : plans.length
          ? '可以分段：不同火倍率混搭常常比單一配置更容易湊到剛好。分數只要落在該段區間內，活動P 就會命中該段的值。'
          : '這個差額用目前加成湊不出剛好的數字。下方列出最接近、且能精準命中的加成（加成可用換卡微調）。')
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
    const effRows = (s.ctab === 'eff' ? this.effRanking(effSort) : []).map((r, i) => ({
      i: i + 1, title: r.title, meta: 'Lv.' + r.lv + ' · ' + r.time + 's · R' + r.rate,
      // 主欄跟著排序走,次欄固定給另外兩個數字,一眼看得到取捨
      main: effSort === 'score' ? this.short(r.score) : effSort === 'ep' ? this.n(r.ep) : this.short(r.eph) + '/h',
      sub: effSort === 'score' ? (this.short(r.eph) + '/h') : effSort === 'ep' ? (this.short(r.eph) + '/h') : (this.n(r.ep) + ' EP'),
      eph: this.short(r.eph) + '/h', ep: this.n(r.ep) + ' EP', score: this.short(r.score),
      numColor: i === 0 ? this.txt('#eab308') : i === 1 ? this.txt('#94a3b8') : i === 2 ? this.txt('#e28743') : 'var(--text-3)',
      rowBg: r.id === +s.songKey ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent'
    }));

    /* 摸魚表 */
    const moyuSort = s.moyuSort || 'ep';
    const MOYU_SORTS = [['ep', '單局 P', '最高 PT'], ['eph', '每小時 P', '時間有限'], ['epe', '每體力 P', '省體力'], ['score', '單局分數', '衝分數']];
    const moyuSortChips = MOYU_SORTS.map(([v, n2, hint]) => {
      const on = moyuSort === v, st = chip(on, 'var(--cta)');
      return Object.assign({ v, n: n2, hint }, st);
    });
    const MOYU_SCOPES = [['all', '五選一＋彩譜'], ['five', '只看五選一'], ['append', '只看彩譜']];
    const moyuScopeChips = MOYU_SCOPES.map(([v, n2]) => {
      const on = (s.moyuScope || 'all') === v, st = chip(on, 'var(--ink-grad)');
      return Object.assign({ v, n: n2 }, st);
    });
    const moyuAll = s.ctab === 'moyu' ? this.moyuRanking(moyuSort, +s.moyuLimit || 40) : [];
    const MOYU_FILTERS = [['none', '不篩選'], ['top', '前 n%'], ['gap', '與最高差 ≤ n%'], ['min', '≥ n']];
    const moyuFMode = s.moyuFMode || 'none';
    const moyuFilterChips = MOYU_FILTERS.map(([v, n2]) => {
      const on = moyuFMode === v, st = chip(on, 'var(--ink-grad)');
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
      main: moyuSort === 'score' ? this.short(r.score) : moyuSort === 'eph' ? this.short(r.eph) + '/h'
            : moyuSort === 'epe' ? this.n(r.epe) : this.n(r.ep),
      sub: moyuSort === 'ep' ? (this.short(r.eph) + '/h') : (this.n(r.ep) + ' P'),
      numColor: i === 0 ? this.txt('#eab308') : i === 1 ? this.txt('#94a3b8') : i === 2 ? this.txt('#e28743') : 'var(--text-3)',
      rowBg: r.id === +s.songKey ? 'color-mix(in oklab,var(--accent) 9%,transparent)' : 'transparent'
    }));

    /* 教學 */
    const tq = s.tq.trim().toLowerCase();
    const tutAll = (s.tutQA || []).filter(x => {
      if (s.tcat !== 'all' && x.cat !== s.tcat) return false;
      if (!tq) return true;
      return ((x.q || '') + (x.kw || '') + (x.a || '')).toLowerCase().includes(tq);
    });
    const catMeta = id => (s.tutCats || []).find(c => c.id === id) || { name: id, c: '#8b93ac' };
    // 手機先給 20 則再展開;桌機維持原本的 60 上限
    const tutFold = s.mobile && !s.tutMore;
    const tutCap = tutFold ? 20 : 60;
    const tutMoreBtn = tutFold && tutAll.length > 20;
    const tutMoreN = Math.max(0, Math.min(tutAll.length, 60) - 20);
    const tutRows = tutAll.slice(0, tutCap).map((x, i) => {
      const key = x.cat + '::' + x.q, open = !!s.tOpen[key], cm = catMeta(x.cat);
      return {
        key, q: x.q, cat: cm.name, open,
        catBg: cm.c, catFg: '#15203a',
        border: open ? 'var(--border-2)' : 'var(--border)',
        arrow: open ? 'rotate(180deg)' : 'none',
        body: open ? React.createElement('div', { dangerouslySetInnerHTML: { __html: x.a || '' } }) : null
      };
    });

    /* 卡池 / 歌曲 */
    const gAll = this.filteredGachas(), gPer = 25;
    const gPages = Math.max(1, Math.ceil(gAll.length / gPer));
    const gp = Math.min(s.gp, gPages);
    const gachaRows = gAll.slice((gp - 1) * gPer, gp * gPer).map(g => {
      const tn = this.tone(g.t);
      const ds = this.pd(g.s), de = this.pd(g.e), nowD = Date.now();
      const dEnd = de ? new Date(de.getFullYear(), de.getMonth(), de.getDate() + 1).getTime() : 0;   // 結束日整天都算進行中
      const days = ms => Math.ceil(ms / 86400000);
      const st = !ds || !de ? ['', ''] : nowD < ds.getTime() ? [days(ds.getTime() - nowD) + ' 天後開始', 'var(--text-3)'] : nowD < dEnd ? ['進行中 · 剩 ' + days(dEnd - nowD) + ' 天', '#3ec49a'] : ['已結束', 'var(--text-3)'];
      return {
        gid: g.id || '',
        range: this.md(this.pd(g.s)) + ' – ' + this.md(this.pd(g.e)), status: st[0], statusFg: st[1], statusW: st[0] && st[0].startsWith('進行中') ? '800' : '600',
        n: g.n, t: tn.label, bg: tn.bg, fg: tn.fg, ch: g.ch || '—', chSd: this.chSdList(g.ch),
        ev: g.eid ? ('#' + g.eid + ' ' + (g.et || '') + (g.ech ? ' · ' + g.ech : '')) : (g.note || '—')
      };
    });

    const sAll = this.filteredSongs(), sPer = 30;
    const sPages = Math.max(1, Math.ceil(sAll.length / sPer));
    const sp = Math.min(s.sp, sPages);
    const dColor = { easy: '#3fbf57', normal: '#4599e8', hard: '#f0a020', expert: '#f45c9a', master: '#8e3ce6', append: '#ee4499' };   // master 壓深一點：白字對比 4.3 → 5.3
    const dOrder = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
    const songRows = sAll.slice((sp - 1) * sPer, sp * sPer).map(x => {
      const ab = this.songAbn(x);
      const on = !!(s.playAbn === ab && ab);
      const bi = (s.songBpm || {})[x.id];
      const bpmTxt = bi && bi[0] ? (bi[1] === bi[2] ? 'BPM ' + bi[0] : 'BPM ' + bi[1] + '–' + bi[2]) : '';
      const lenTxt = bi && bi[3] ? Math.floor(bi[3] / 60) + ':' + String(bi[3] % 60).padStart(2, '0') : '';
      return {
        id: x.id, title: x.title, composer: x.composer || '—', abn: ab,
        meta: [bpmTxt, lenTxt].filter(Boolean).join(' · '),
        jpTag: !!x.jp, playIcon: on ? '⏸' : '▶', playPath: on ? 'M6 5h4v14H6z M14 5h4v14h-4z' : 'M8 5v14l11-7z',
        jacket: x.jkt ? (/^(https?:|data:)/.test(x.jkt) ? x.jkt : this.ASSET + '/thumbnail/music_jacket/' + x.jkt + '.webp') : '', playing: on,   // 原聲帶的封面已經是完整網址   // 縮圖版(約10–27KB),清單一次30張才不會爆流量
        cardBd: on ? 'var(--accent)' : 'var(--border)', gBtnBg: on ? 'var(--cta)' : 'rgba(15,20,40,.58)',
        units: x.units.map(u => ({ n: this.UNITS[u] ? this.UNITS[u].n : u, c: this.UNITS[u] ? this.UNITS[u].c : 'var(--ot-bg)', t: this.UNITS[u] ? this.UNITS[u].t : 'var(--ot-fg)' })),
        diffs: dOrder.filter(d => x.lv[d]).map(d => ({ v: x.lv[d], c: dColor[d], fg: this.fgOn(dColor[d]) })),
        diffsMain: ['expert', 'master', 'append'].filter(d => x.lv[d]).map(d => ({ v: x.lv[d], c: dColor[d], fg: this.fgOn(dColor[d]) }))
      };
    });

    /* 排名 */
    const rankList = s.rankTab === 'live' ? myRanks : myBorders;
    /* 列建構器抽出來給主榜與 WL 個榜共用：WL 章節的 ranks 已走過 ranksOf()/normRank()，
       跟主榜同一種形狀（頭像 cardId、stats.h1/h3/h24、lastPlayed 都在），
       兩張表各自維護一定會走鐘，所以只留一套。 */
    const mkRankRow = (r, idx, tab) => {
      const cid = (s.cardChara && r.cardId && s.cardChara[r.cardId]) || 0;   // 對照表還沒有的新卡 → 只畫底色圓，不放空的 <img>（會變破圖）
      return {
      i: idx,
      rank: tab === 'border' ? 'T' + this.n(r.rank) : '#' + r.rank,
      name: r.name, score: s.mobile ? this.short(r.score) : this.n(r.score),   // 手機用 15554W 這種短格式，省下的寬度給名字
      extra: r.speed1h != null ? this.short(r.speed1h) + '/h' : '—',
      hasAv: !!cid, avatar: cid ? this.charaSd(cid) : '',
      avatarBg: cid ? 'color-mix(in oklab,' + (this.CHARA_COLOR[cid] || '#888') + ' 22%,transparent)' : 'var(--card-2)',
      active: !!(r.lastPlayed && (Date.now() - new Date(r.lastPlayed).getTime()) < 15 * 60000),
      rounds: (r.stats && r.stats.h1 && r.stats.h1.count != null) ? r.stats.h1.count + ' 回' : '—',
      seen: r.lastPlayed ? this.ago(r.lastPlayed) : '—',
      // 手機版欄位放不下，改成名字下方的小字
      subLine: ((r.stats && r.stats.h1 && r.stats.h1.count != null) ? ('近1h ' + r.stats.h1.count + ' 回') : '')
             + (r.lastPlayed ? ((r.stats && r.stats.h1 && r.stats.h1.count != null ? ' · ' : '') + this.ago(r.lastPlayed)) : ''),
      rankColor: r.rank === 1 ? this.txt('#eab308') : r.rank === 2 ? this.txt('#94a3b8') : r.rank === 3 ? this.txt('#e28743') : 'var(--ink)',
      rowBg: s.pid && this.sameUid(r.uid, s.pid) ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
      canDetail: tab !== 'border' && !!(r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)),
      // 點不開詳情的列（分段榜線、沒有統計）不要長得像按鈕
      role: (tab !== 'border' && !!(r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24))) ? 'button' : null,
      tabi: (tab !== 'border' && !!(r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24))) ? '0' : null,
      cur: (tab !== 'border' && !!(r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24))) ? 'pointer' : 'default'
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
    const perRow = (label, x) => ({ label, count: x && x.count != null ? this.n(x.count) + ' 回' : '—', score: x && x.score != null ? this.n(x.score) : '—', avg: x && x.average != null ? this.n(x.average) : '—', speed: x && x.speed != null ? this.short(x.speed) + '/h' : '—' });
    const detailData = dt ? {
      title: (dt.wl ? 'WL 第 ' + dt.wlChapter + ' 章・' + (dt.wlName || '') + '　' : '') + (dt.rank != null ? '#' + dt.rank + '　' : '') + (dt.name || '—'),
      score: this.n(dt.score), speed1h: dt.speed1h != null ? this.short(dt.speed1h) + '/h' : '—',
      lastScore: dt.lastScore != null ? this.n(dt.lastScore) : '—',
      lastPlayed: dt.lastPlayed ? this.ago(dt.lastPlayed) : '—',
      uid: dt.uid || '', hasUid: !!dt.uid,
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
          const d = new Date(startMs + t * 1000);
          return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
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
        const hhmm = t => {
          if (!startMs) return '—';
          const d = new Date(startMs + t * 1000);
          return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        };
        const md = t => { if (!startMs) return ''; const d = new Date(startMs + t * 1000); return (d.getMonth() + 1) + '/' + d.getDate(); };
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
              { l: '近 1h', v: n1h + ' 場' },
            ];
          })(),
          gamesHasPick: !!pick,
          gamesPickInfo: pick ? (md(pick.t) + ' ' + hhmm(pick.t) + '　+' + this.n(pick.delta) + ' P') : '',
          gamesPickSub: pick ? ('當下第 ' + pick.rank + ' 名' + (gapTxt(s.gamesPick) ? '　·　' + gapTxt(s.gamesPick) : '')) : '',
          gamesPickNo: pick ? (s.gamesPick + 1) + ' / ' + rows.length : '',
          // 這個範圍涵蓋的實際時間,讓人知道現在看的是哪一段
          gamesSpan: rows.length ? (md(rows[0].t) + ' ' + hhmm(rows[0].t) + ' ～ ' + md(rows[rows.length - 1].t) + ' ' + hhmm(rows[rows.length - 1].t)) : '',
          gamesNote: '每 15 秒取樣一次，一場協力最短約 150 秒，所以每個點就是一場。'
            + (s.gamesGaps && s.gamesGaps.length ? '　本期有 ' + s.gamesGaps.length + ' 段紀錄中斷，該區間的點可能是多場合併。' : ''),
        });
      })()
    } : null;

    const unitChips = [{ v: 'all', n: '全部', dot: 'var(--rainbow)' }].concat(Object.keys(this.UNITS).map(k => ({ v: k, n: this.UNITS[k].n, dot: this.UNITS[k].c })))
      .map(u => {
        const on = s.gu === u.v, c = u.v === 'all' ? null : this.UNITS[u.v].c;
        const st = chip(on, c);
        return Object.assign({}, u, st, { dot: on ? 'rgba(255,255,255,.85)' : u.dot, fg: on ? (u.v !== 'all' && this.UNITS[u.v] ? this.UNITS[u.v].t : '#fff') : 'var(--text)' });
      });
    const songUnitChips = [{ v: 'all', n: '全部', dot: 'var(--rainbow)' }].concat(Object.keys(this.UNITS).map(k => ({ v: k, n: this.UNITS[k].n, dot: this.UNITS[k].c })))
      .map(u => {
        const on = s.su === u.v, c = u.v === 'all' ? null : this.UNITS[u.v].c;
        const st = chip(on, c);
        return Object.assign({}, u, st, { dot: on ? 'rgba(255,255,255,.85)' : u.dot, fg: on ? (u.v !== 'all' && this.UNITS[u.v] ? this.UNITS[u.v].t : '#fff') : 'var(--text)' });
      });
    const songSvChips = [{ v: 'all', n: '台＋日服' }, { v: 'tw', n: '僅台服' }, { v: 'jp', n: '僅日服限定' }]
      .map(u => { const on = s.sv === u.v; return Object.assign({}, u, chip(on, null), { fg: on ? '#fff' : 'var(--text)' }); });

    const cmdResults = this.buildCmd().map(r => (r.tagFg = this.fgOn(r.tagBg), r));
    this._cmd = cmdResults;

    const daySel = s.daySel;
    const dayEvents = daySel ? (() => {
      const p = daySel.split('-');
      return this.eventsOn(new Date(+p[0], +p[1] - 1, +p[2]));
    })() : [];

    return {
      isDesktop, isMobile: s.mobile, rankWideCols: isDesktop && !(s.page === 'rank' && s.rankTab === 'border'),
      isHome: s.page === 'home' && this.SRV !== 'jp', ...this.jnVals(s), ...this.srvVals(s), ...(s.hpReady && this.hpVals ? this.hpVals(s) : this.hpBase(s)), isEvent: s.page === 'event', isFavs: s.page === 'favs', isCalendar: s.page === 'calendar', isGacha: s.page === 'gacha',
      isHub: !!this.HUBS[s.page], hubStatus, hubStatusGo, hubStatusAct, hubStatusLink: !!hubStatusGo, hubStatusText: !hubStatusGo, hubCards, hubCols: s.mobile ? '1fr 1fr' : 'repeat(auto-fill,minmax(min(100%,200px),1fr))',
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
        return s.gsxEvName + '：追蹤到 ' + r.length + ' 場、合計 ' + this.n(sum) + ' P；' + this.gsxTime(r[0].t) + ' ～ ' + this.gsxTime(r[r.length - 1].t);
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
      isB30: s.page === 'b30',
      bkMsg: s.bkMsg, bkHasMsg: !!s.bkMsg,
      bkRows: this.BK_KEYS.map(([k, n]) => { let has = false; try { has = localStorage.getItem(k) != null; } catch (e) {}
        return { n, has, mark: has ? '✓' : '—', fg: has ? 'var(--accent-deep)' : 'var(--text-3)' }; }),
      bkCount: (() => { const c = Object.keys(this.bkCollect()).length; return c + ' / ' + this.BK_KEYS.length + ' 項有資料'; })(),
      isTut: s.page === 'tut', isRes: s.page === 'res', isWhatsNew: s.page === 'whatsnew', changelog: this.CHANGELOG.map(c => Object.assign({}, c, { date: this.famLabel(c.to) || c.date })),
      /* 豆森娃月列表（資料整理：瑞憶春希）。當月那列標色，一眼看到現在輪到誰。 */
      ...(() => {
        const now = new Date();
        const cur = now.getFullYear() + '/' + String(now.getMonth() + 1).padStart(2, '0');
        const rows = (s.dolls || []).filter(d => d.tw);
        const TYPE = { 'CFES': ['color-mix(in oklab,#c39df2 22%,transparent)', '#7a4fb5'],
                       '普限': ['var(--card-2)', 'var(--text-2)'],
                       '初始衣裝': ['color-mix(in oklab,#4ad1e8 20%,transparent)', '#0e7f92'] };
        return {
          dollShow: !s.mobile || s.dollOpen,
          dollToggle: (!s.mobile || s.dollOpen) ? '' : '展開 ▾',
          dollSub: rows.length + ' 個月份・資料整理：瑞憶春希',
          dollCols: s.mobile ? '62px 62px 62px minmax(0,1fr)' : '78px 78px 84px minmax(0,1fr)',
          dollMinW: s.mobile ? '340px' : '0',
          dollRows: rows.map(d => {
            const on = d.tw === cur;
            const t = TYPE[d.type] || ['var(--card-2)', 'var(--text-2)'];
            return { tw: d.tw, jp: d.jp, type: d.type, chars: d.chars || '未公布',
                     bg: on ? 'color-mix(in oklab,var(--accent) 10%,transparent)' : 'transparent',
                     twFg: on ? 'var(--accent-deep)' : 'var(--ink)',
                     tBg: t[0], tFg: t[1] };
          }),
        };
      })(),
      /* WL 交換所規劃（good果汁）：徽章要花在哪，先看總需求再決定 */
      ...(() => {
        const DB = (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
        const ex = DB && DB.exchange && Object.keys(DB.exchange).length ? DB.exchange : null;   // 日服版沒有交換所規劃表
        if (!ex) return { exOn: false, exSecs: [], exTurnChips: [], exTotal: '', exChChips: [] };
        const turns = Object.keys(ex).sort();
        const cur = ex[s.exTurn] ? s.exTurn : turns[turns.length - 1];
        const secs = ex[cur] || [];
        // 表上每屆都列滿 6 個章節交換所，但實際章節數各場不同：
        //   WL2 —— OC 團 4 章、V 家 6 章
        //   WL3 —— 5 章，其中 3.2 是 6 章
        //   終章 —— 只有一個交換所，不需要規劃，所以不列在選項裡
        // 這種差異沒辦法從表本身推出來，讓使用者選才不會給出誤導的總需求。
        const CH_OPTS = {
          WL2: [[4, 'OC 團 4 章'], [6, 'V 家 6 章']],
          WL3: [[5, '5 章'], [6, '3.2 版 6 章']],
        };
        const opts = CH_OPTS[cur] || [[4, '4 章'], [6, '6 章']];
        const chapters = opts.some(o => o[0] === +s.exCh) ? +s.exCh : opts[0][0];
        let total = 0, chSeen = 0;
        secs.forEach(sec => {
          const isCh = /章節/.test(sec.title);
          if (isCh) { chSeen++; if (chapters && chSeen > chapters) return; }   // 超出實際章節數的不計
          sec.items.forEach(it => { total += (it.cost || 0) * (it.max || 0); });
        });
        return {
          exOn: true,
          exTurnChips: turns.map(v => Object.assign({ v, n: v },
            chip(v === cur, 'var(--cta)'), { fg: v === cur ? '#fff' : 'var(--text)' })),
          exTotal: '全部換滿需 ' + this.n(total) + ' 徽章（綜合 ＋ ' + chapters + ' 章）',
          exChChips: opts.map(([v, n]) =>
            Object.assign({ v: String(v), n }, chip(chapters === v, 'var(--cta)'),
              { fg: chapters === v ? '#fff' : 'var(--text)' })),
          // 各章節交換所品項完全一樣時只列一張「每章交換所 × N 章」（以前同一張卡重複 6 次）
          exSecs: (() => { const chs = secs.filter(x => /章節/.test(x.title)), sig = x => JSON.stringify(x.items.map(it => [it.n, it.cost, it.max]));
            const same = chs.length > 1 && chs.every(x => sig(x) === sig(chs[0]));
            return same ? secs.filter(x => !/章節/.test(x.title) || x === chs[0]).map(x => x === chs[0] ? Object.assign({}, x, { title: '每章交換所（× ' + chapters + ' 章）', mult: chapters }) : x) : secs; })().map((sec, si, arr) => ({
            title: sec.title,
            // 這屆沒有的章節仍列出來（原表就有），但標灰並註明不計入總需求
            dim: /章節/.test(sec.title) && chapters
              && secs.slice(0, si + 1).filter(x => /章節/.test(x.title)).length > chapters,
            sub: sec.items.length + ' 項・' + this.n(sec.items.reduce((a, it) => a + (it.cost || 0) * (it.max || 0), 0)) + ' 徽章' + (sec.mult ? '／章，共 ' + this.n(sec.items.reduce((a, it) => a + (it.cost || 0) * (it.max || 0), 0) * sec.mult) + ' 徽章' : ''),
            op: (!sec.mult && /章節/.test(sec.title) && chapters
              && arr.slice(0, si + 1).filter(x => /章節/.test(x.title)).length > chapters) ? '.42' : '1',
            items: sec.items.map(it => ({
              // 原表的「(角色)」是佔位字：改成「該章角色」，括號換全形
              n: String(it.n || '').replace(/\(角色\)/g, '該章角色').replace(/\(/g, '（').replace(/\)/g, '）'),
              cost: it.cost != null ? this.n(it.cost) : '—',
              max: it.max != null ? ('×' + it.max) : '',
              sum: (it.cost && it.max) ? this.n(it.cost * it.max) : '—',
            })),
          })),
        };
      })(),
      /* 榜線資料庫：歷期榜線 × 各段位，可依型態／團體／日數／屬性交叉篩選 */
      isBorderDB: s.page === 'borderdb',
      ...(() => {
        const DB = (typeof BORDERS_DB !== 'undefined') ? BORDERS_DB : null;
        const base = { bdbBusy: !s.bdbReady && !s.bdbErr, bdbErrMsg: s.bdbErr, bdbOn: false,
                       bdbRows: [], bdbTierChips: [], bdbTypeChips: [], bdbUnitChips: [],
                       bdbDayChips: [], bdbAttrChips: [], bdbSortChips: [], bdbStats: [],
                       bdbCount: '', bdbMoreBtn: false, bdbMoreN: 0, bdbCols: '', bdbMinW: '',
                       bdbWLChips: [], bdbSrcNote: '' };
        if (!DB) return base;
        const isWL = !!s.bdbWL;
        const all = isWL ? (DB.wl || []) : (DB.borders || []);
        const tiers = isWL ? (DB.wlTiers || []) : (DB.tiers || []);
        // 活動一覽補上屬性（榜線總表沒有這欄，靠期數對回去）
        const attrOf = {};
        (DB.events || []).forEach(e => { attrOf[e.id] = e.attr; });
        const uniq = (arr, k) => [...new Set(arr.map(x => (x[k] || '').trim()).filter(Boolean))];
        // 活動一覽有 banner 角（活動角色）；WL 總表的角色在 name 欄
        const charaOf = {};
        (DB.events || []).forEach(e => { charaOf[e.id] = e.chara; });
        const rows0 = all.map(r => Object.assign({}, r, {
          attr: attrOf[r.id] || '',
          chara: isWL ? (r.name || r.chara || '') : (r.chara || charaOf[r.id] || ''),
        }));
        // 複選：空陣列＝不限；有選就是「任一符合」
        const sel = v => (Array.isArray(v) ? v : (v && v !== 'all' ? [v] : []));
        const anyOf = (list, val) => !list.length || list.indexOf(String(val)) >= 0;
        const fType = sel(s.bdbType), fUnit = sel(s.bdbUnit), fDays = sel(s.bdbDays),
              fAttr = sel(s.bdbAttr), fChara = sel(s.bdbChara);
        const pass = r => anyOf(fType, r.type) && anyOf(fUnit, r.unit)
          && anyOf(fDays, r.days) && anyOf(fAttr, r.attr) && anyOf(fChara, r.chara);
        const hit = rows0.filter(pass);
        const ti = Math.max(0, tiers.indexOf(+s.bdbTier));
        const val = r => (r.t || [])[ti];
        // 排行＝依該段位分數排序；預設按期數新到舊
        const sorted = hit.slice().sort((a, b) =>
          s.bdbSort === 'score' ? ((val(b) || 0) - (val(a) || 0))
            : (parseFloat(b.id) - parseFloat(a.id)));
        const shown = sorted.slice(0, s.bdbN);
        // 沒限定型態時，統計不算 World Link（3 天的 WL 終章動輒 2 億，和一般活動平均在一起會誤導）
        const statRows = (!isWL && !fType.length) ? hit.filter(r => r.type !== 'World Link') : hit;
        const scored = statRows.filter(r => val(r)), scores = scored.map(val);
        const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
        const mxR = scored.length ? scored.reduce((a, b) => val(b) > val(a) ? b : a) : null, mnR = scored.length ? scored.reduce((a, b) => val(b) < val(a) ? b : a) : null;
        const unitN = u => u === '/' ? '混活' : u;   // 原表混活寫成「/」
        // 複選 chips：「全部」＝清空該維度；其餘各自可切換，選中的用實心底
        const mkChips = (list, curArr, key, fmt) => {
          const cur = sel(curArr);
          return [{ v: '', n: '全部' }].concat(list.map(x => ({ v: String(x), n: fmt ? fmt(x) : String(x) })))
            .map(x => {
              const on = x.v === '' ? !cur.length : cur.indexOf(x.v) >= 0;
              return Object.assign({}, x, chip(on, 'var(--cta)'),
                { fg: on ? '#fff' : 'var(--text)', k: key, on: on ? 'true' : 'false' });
            });
        };
        return {
          bdbBusy: false, bdbErrMsg: s.bdbErr, bdbOn: true,
          // 「一般活動」其實也列 WL 的整期榜，改名免得和型態篩選的 World Link 搞混
          bdbWLChips: [{ v: '0', n: '整期榜' }, { v: '1', n: 'WL 章節榜' }]
            .map(x => Object.assign({}, x, chip((s.bdbWL ? '1' : '0') === x.v, 'var(--cta)'),
              { fg: (s.bdbWL ? '1' : '0') === x.v ? '#fff' : 'var(--text)' })),
          bdbTierChips: tiers.map(t => Object.assign({ v: String(t), n: 'T' + this.n(t), on: +s.bdbTier === t ? 'true' : 'false' },
            chip(+s.bdbTier === t, 'var(--cta)'), { fg: +s.bdbTier === t ? '#fff' : 'var(--text)' })),
          bdbTypeChips: mkChips(uniq(rows0, 'type'), s.bdbType, 'bdbType'),
          bdbUnitChips: mkChips(uniq(rows0, 'unit'), s.bdbUnit, 'bdbUnit', unitN),
          bdbDayChips: mkChips([...new Set(rows0.map(r => r.days).filter(d => d))].sort((a, b) => a - b),
            s.bdbDays, 'bdbDays', d => d + ' 天'),
          bdbAttrChips: isWL ? [] : mkChips(uniq(rows0, 'attr'), s.bdbAttr, 'bdbAttr'),
          bdbCharaChips: mkChips(uniq(rows0, 'chara').sort(), s.bdbChara, 'bdbChara'),
          // 只剩「全部」或只有一個選項的篩選列整列不顯示（WL 模式的屬性、型態）
          bdbHasType: uniq(rows0, 'type').length > 1, bdbHasAttr: !isWL && uniq(rows0, 'attr').length > 1,
          bdbAnyFilter: (fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length) > 0,
          bdbFilterHint: (fType.length + fUnit.length + fDays.length + fAttr.length + fChara.length)
            ? '各欄可複選，同欄任一符合即算；「全部」清除該欄' : '各欄可複選（點多個條件）',
          bdbSortChips: [{ v: 'id', n: '依期數' }, { v: 'score', n: '依分數排行' }]
            .map(x => Object.assign({}, x, chip(s.bdbSort === x.v, 'var(--cta)'),
              { fg: s.bdbSort === x.v ? '#fff' : 'var(--text)' })),
          bdbStats: [
            { l: '符合期數', v: this.n(hit.length), sub: '' },
            { l: 'T' + this.n(+s.bdbTier) + ' 平均', v: this.short(avg), sub: scores.length + ' 期簡單平均' },
            { l: '最高', v: mxR ? this.short(val(mxR)) : '—', sub: mxR ? '#' + mxR.id + (mxR.days ? '・' + mxR.days + ' 天' : '') : '' },
            { l: '最低', v: mnR ? this.short(val(mnR)) : '—', sub: mnR ? '#' + mnR.id + (mnR.days ? '・' + mnR.days + ' 天' : '') : '' },
          ],
          bdbStatNote: '統計依目前篩選' + ((!isWL && !fType.length) ? '，沒選型態時不含 World Link' : '') + '；活動長度差很多，建議先選長度再看平均。',
          bdbNotWL: !isWL,   // WL 時活動欄已寫「WL1 角色」,再開一欄角色是重複的
          bdbCols: s.bdbSort === 'score'
            ? (s.mobile ? '78px minmax(0,1fr) 86px'
               : (isWL ? '86px minmax(0,1fr) 76px 64px 108px' : '86px minmax(0,1fr) 96px 70px 64px 108px'))
            : (s.mobile ? '52px minmax(0,1fr) 86px'
               : (isWL ? '58px minmax(0,1fr) 76px 64px 108px' : '58px minmax(0,1fr) 96px 70px 64px 108px')),   // 榜線欄放寬：以前 68px，2 億的數字被切成「200,700,51」
          bdbMinW: s.mobile ? '0' : '600px',
          bdbWide: !s.mobile,
          bdbRows: shown.map((r, i) => ({
            // 排行時也要看得出是哪一期（原本是 1~N 流水號，看不出對應哪場活動）
            rk: '#' + r.id,
            no: s.bdbSort === 'score' ? (i + 1) : 0,
            hasNo: s.bdbSort === 'score',
            // WL 的「活動名稱」欄放的是章節角色，且要標出是第幾屆，否則 176.1 看不出 WL1 還 WL2
            name: isWL ? ((r.round ? r.round + '　' : '') + (r.name || r.chara || '—')) : r.name,
            chara: isWL ? (r.round || '—') : (r.chara || '—'),
            unit: unitN(r.unit || '—'), id: String(parseInt(r.id, 10) || ''),
            days: r.days ? r.days + ' 天' : '—', type: r.type || '—',
            sub: [r.days ? r.days + ' 天' : '', unitN(r.unit || ''), isWL ? '' : (r.chara || '')].filter(Boolean).join('・'),   // 手機收掉的欄位改成名字下的小字
            score: val(r) ? this.n(val(r)) : '—',
            bg: i % 2 ? 'transparent' : 'color-mix(in oklab,var(--accent) 3%,transparent)',
          })),
          bdbCount: '符合 ' + hit.length + ' 期，顯示 ' + shown.length + ' 筆',
          bdbMoreBtn: sorted.length > s.bdbN,
          bdbMoreN: Math.max(0, sorted.length - s.bdbN),
          bdbSrcNote: this.SRV === 'jp' ? '資料來源：Sekai Viewer 的歷史排名快照（第 201 期以前）與 Haruki 日服追蹤器（第 202 期起），每天自動補上新結束的期數。第 87～123 期與 WL1／WL2 各章兩邊都沒有留下資料。' : '資料來源：good果汁的公開表格，由本站定期同步。',
        };
      })(),
      /* 菜根機器人介紹頁 */
      isBot: s.page === 'bot',
      botHeroImg: './bot-img/hero.webp?v=' + this.BOT_IMG_VER,
      botStats: this.BOT_STATS, botFeatures: this.BOT_FEATURES, botSides: this.BOT_SIDES, botSteps: this.BOT_STEPS,
      botSheetNote: '最近更新：' + this.BOT_SHEET_DATE + '，補上遊戲情報推播、同車／多開、排班規則、班表插畫圖庫、試算表三方合併。',
      botNewNote: this.BOT_SHEET_DATE.replace(/^(\d{4})\.(\d{2})\.\d{2}$/, (m, y, mo) => y + ' 年 ' + Number(mo) + ' 月'),   // 「標 NEW 的是 2026 年 10 月新加的」，只改 BOT_SHEET_DATE 就一起走
      botSheets: this.BOT_SHEETS.map((g, i) => ({
        n: '卡面 ' + (i + 1), tone: g[1], alt: '菜根機器人指令清單，卡面 ' + (i + 1) + '（' + g[0] + '）',
        full: './bot-img/cmd-' + (i + 1) + '.webp?v=' + this.BOT_IMG_VER,
        thumb: './bot-img/cmd-' + (i + 1) + '-thumb.webp?v=' + this.BOT_IMG_VER,
      })),
      ...(s.page === 'bot' ? this.btVals(s) : {}),   // 指令導覽（模擬聊天視窗＋試打看看）
      /* 製作與致謝 */
      isCredits: s.page === 'credits',
      isStatus: s.page === 'status',
      isAndroid: s.page === 'android',
      isMacPg: s.page === 'mac',
      isKaraoke: s.page === 'karaoke',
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
      ...(s.page === 'accuracy' ? (this.accVals ? this.accVals(s) : { accLoad: true }) : {}),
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
      /* 敘述依句號切成條列,但**預設只顯示第一句**。
         第一句幾乎都是「改了什麼」,後面是細節與理由 —— 全部攤開的話,
         76 則加起來一萬多字,想快速看過有哪些更新反而看不到。
         細節不刪,收在展開鈕後面。 */
      syslog: this.SYSLOG.slice(0, (s.mobile && !s.sysMore) ? 10 : this.SYSLOG.length).map(u => {
        const pts = String(u.s || '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '').split(/。\s*/).map(x => x.trim()).filter(Boolean);   // 純文字顯示：標籤拿掉，不要把 <b> 印出來
        const k = u.d + '|' + u.t;
        const open = !!(s.sysOpen || {})[k];
        return {
          k, d: u.d, t: u.t,
          pts: open ? pts : pts.slice(0, 1),
          hasMore: pts.length > 1,
          moreText: open ? '收合' : ('展開其餘 ' + (pts.length - 1) + ' 點'),
        };
      }),
      sysMoreBtn: s.mobile && !s.sysMore && this.SYSLOG.length > 10,
      sysMoreN: Math.max(0, this.SYSLOG.length - 10),
      isCollect: s.page === 'collect', isGachaSim: s.page === 'gachasim',
      isAccount: s.page === 'account',
      ...(() => {
        if (s.page !== 'account') return {};
        const c = s.hkCfg, t = s.hkTok, L = s.hkLast;
        const when = L ? (() => { const d = new Date(L.at); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); })() : '';
        return {
          hkReady: !!c, hkNoClient: !!c && !c.clientId, hkCanLink: !!(c && c.clientId && !t), hkLinked: !!t,
          hkBusy: !!s.hkBusy, hkMsg: s.hkMsg || '', hkHasMsg: !!s.hkMsg,
          ...(() => {
            const g = s.hkGrant;
            if (!t || !g || g.off) return { hkGrantShow: false, hkGrantOn: false, hkGrantOff: false, hkGrantBusy: false, hkGrantSince: '', hkGrantHasNote: false, hkGrantNote: '' };
            const d = g.since ? new Date(g.since * 1000) : null;
            const note = g.nouid ? '還沒填 Player ID：先在上方或首頁綁定，才知道要授權哪個帳號。' : (g.err ? '目前查不到授權狀態：' + g.err : '');
            return { hkGrantShow: true, hkGrantOn: !!g.granted, hkGrantOff: !g.granted && !g.nouid, hkGrantBusy: !!s.hkGrantBusy,
              hkGrantSince: d ? '已允許（自 ' + d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0') + '）' : '已允許',
              hkGrantHasNote: !!note, hkGrantNote: note };
          })(),
          hkUidLabel: s.pid ? '會匯入 Player ID ' + s.pid + (t && /bindings:read/.test(t.scope || '') ? '（或你在 Haruki 綁定的台服帳號）' : '') : (t && /bindings:read/.test(t.scope || '') ? '會匯入你在 Haruki 綁定的台服帳號' : '還沒填 Player ID：先在上方或首頁綁定，才知道要匯入哪個帳號'),
          hkHasLast: !!L,
          hkLastText: L ? (when + ' 匯入' + (L.name ? '「' + L.name + '」' : '') + (L.rank ? '（等級 ' + L.rank + '）' : '')) : '',
          hkLastRows: L ? [
            { k: '收集率', v: this.n(L.cards) + ' 張持有卡' }, { k: '專精／技能', v: this.n(L.lv) + ' 張' },
            { k: 'B30', v: 'AP ' + this.n(L.ap) + '、FC ' + this.n(L.fc) + (L.up ? '（新增或升級 ' + this.n(L.up) + ' 首）' : '') },
            { k: '豆森', v: L.mys ? ('看過的對話 ' + this.n(L.talks) + ' 則、有藍圖的家具 ' + this.n(L.fix) + ' 件') : ('看過的對話 ' + this.n(L.talks) + ' 則（沒有豆森資料，只匯入對話）') }
          ] : [],
          hkBtnLabel: s.hkBusy ? '處理中…' : '立即匯入', hkPubLabel: s.hkBusy ? '處理中…' : '從 Haruki 匯入', hkUidVal: s.hkUid || s.pid || '',
          hkHasUndo: (() => { try { return localStorage.getItem('sekai-cards-own-prev') != null; } catch (e) { return false; } })(),
        };
      })(), isAdminPage: s.page === 'admin', isAssistant: s.page === 'assistant', isNotices: s.page === 'notices', isQa: s.page === 'qa',
      isCardlib: s.page === 'cardlib', isDolls: s.page === 'dolls', isBdayParty: s.page === 'bdayparty', isBonusCards: s.page === 'bonuscards',
      ...(s.page === 'dolls' ? this.dollsView() : {}), ...(s.page === 'bdayparty' ? this.bpView(s) : {}), ...(s.page === 'distrib' ? this.dvView() : {}),
      ...(s.page === 'lookup' ? this.luView() : {}), ...(s.page === 'cardlib' ? this.clView() : {}), ...(s.page === 'gachasim' ? Object.assign(this.gcView(), this.gsView()) : {}),
      isArt: s.page === 'art',
      isStory: s.page === 'story', isCards: s.page === 'cards', isChars: s.page === 'chars', isFixtures: s.page === 'fixtures', isCostumes: s.page === 'costumes', isExchanges: s.page === 'exchanges', isMstalk: s.page === 'mstalk', isMaterials: s.page === 'materials', isComics: s.page === 'comics', isOst: s.page === 'ost', isLives: s.page === 'lives', isNews: s.page === 'news',
      isDbPage: this.DB_PAGES.includes(s.page),
      kbHelpOpen: !!s.kbHelp,
      toastShow: !!s.toast, toastText: s.toast || '', toastUndo: !!s.toastUndo,
      onToastUndo: () => { const f = this._undoFn; this._undoFn = null; clearTimeout(this._toastT); this.setState({ toast: '', toastUndo: false, plToast: '' }); if (f) f(); }, errBar: !!s.errBar,
      ...this.dbVals(s),
      ...this.lgVals(s),
      ...this.evVals(s),
      ...this.favVals(s),
      ...this.digestVals(s),
      isQuiz: s.page === 'guesswho' || s.page === 'guessjacket', isStickers: s.page === 'stickers',
      ...this.qzVals(s),
      ...this.stkVals(s),
      isEvinfo: s.page === 'evinfo', ...this.eiVals(s),
      isSched: s.page === 'sched', ...this.sdVals(s),
      /* 製作工具（追加圖、譜面預覽）：程式在 js/maker.js，載好前模板只顯示載入中 */
      isSongcard: s.page === 'songcard', isChart: s.page === 'chart', mkReady: !!s.mkReady, mkWait: (s.page === 'songcard' || s.page === 'chart') && !s.mkReady && !s.mkErr, mkErrHas: !!s.mkErr, mkErr: s.mkErr || '', onMkRetry: () => this.mkLoad(),
      ...(s.mkReady && this.mkVals ? this.mkVals(s) : {}),
      isWl3: s.page === 'wl3', wzWait: s.page === 'wl3' && !s.wzReady && !s.wzErr, wzErrHas: !!s.wzErr, wzErr: s.wzErr || '', onWzRetry: () => { this._wzReady = null; this.wzLoad(); },
      ...(s.page === 'wl3' && s.wzReady && this.wzVals ? Object.assign({}, this.wzVals(s), this._wzH) : { wzOn: false }),
      isWl3pow: s.page === 'wl3pow', wpWait: s.page === 'wl3pow' && !s.wpReady && !s.wpErr, wpErrHas: !!s.wpErr, wpErr: s.wpErr || '', onWpRetry: () => { this._wpReady = null; this.wpLoad(); },
      ...(s.page === 'wl3pow' && s.wpReady && this.wpVals ? Object.assign({}, this.wpVals(s), this._wpH) : { wpOn: false }),
      isWlsup: s.page === 'wlsup',
      isHaruki: s.page === 'haruki', hzLoadingPage: s.page === 'haruki' && !s.hzReady, ...(s.hzReady && this.hzVals ? this.hzVals(s) : { hzReady: false }),
      ...(() => {
        const W = this.wlSupCalc();
        if (!W) {
          return { wlsReady: false, wlsHas: false, wlsN: '', wlsChChips: [], wlsPoolChips: [],
            wlsMR: s.wlsMR, wlsSL: s.wlsSL, wlsAssume: '', wlsChLabel: '', wlsTotal: '0',
            wlsIsScan: false, wlsIsTheory: true, wlsIsOwn: false, wlsEvOpen: false, wlsEvBtn: '',
            wlsShotMsg: '', wlsShotBtn: '上傳卡庫截圖', wlsHasScan: false, wlsBanned: 0,
            wlsImportBtn: '導入我的卡庫', wlsFromOwnBtn: '從卡庫導入',
            wlsFilterChips: [], wlsCharChips: [], wlsPoolNote: '', wlsHasCharChips: false,
            wlsHelpOpen: false, wlsHelpBtn: '說明', wlsBusy: false,
            wlsProgPct: 2, wlsProgLabel: '', wlsProgSide: '',
            wlsScanRows: [], wlsScanTitle: '',
            wlsEvChips: [],
            wlsFilterHint: '本章主角所屬的團',
            wlsSummary: '', wlsShort: false, wlsShortMsg: '', wlsRows: [], wlsFinale: false, wlsFinBtnOn: false,
            wlsMsg: s.wlsErr || (s.wlsLoad || s.rateLoad ? '載入中…' : '資料載入中…') };
        }
        const nOf = {}; (s.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
        const RN = { 4: '★4', 9: '生日', 3: '★3', 2: '★2', 1: '★1' };
        const useIds = new Set(W.use.map(c => c.id));
        return {
          wlsReady: true,
          wlsHas: W.use.length > 0,
          wlsN: W.n, wlsBanned: W.banned,
          wlsEvChips: W.evs.map(e => {
            const on = e.id === W.evId, st = chip(on, 'var(--accent)');
            const U = e.unit != null ? this.UNITS[this.UNIT_OF[e.unit]] : null;
            return Object.assign({ v: String(e.id),
              n: 'WL' + e.season + '　第' + e.id + '期　' + (U ? U.n : '終章')
                 + (e.started ? '' : '（未開始）'),
              op: e.started ? '1' : '.55' }, st, { fg: on ? '#fff' : 'var(--text)' });
          }),
          wlsMR: W.mr, wlsSL: W.sl,
          wlsChChips: W.chs.map((c, i) => {
            const on = i === W.chIndex, st = chip(on, 'var(--cta)');
            const nm = c.gameCharacterId != null ? (nOf[c.gameCharacterId] || ('#' + c.gameCharacterId)) : '終章';
            return Object.assign({ v: String(i), n: '第' + c.chapterNo + '章 ' + nm }, st,
              { fg: on ? '#fff' : 'var(--text)' });
          }),
          wlsPoolChips: [{ v: 'all', n: '全部卡（理論值）' }, { v: 'own', n: '我勾選的持有卡' },
            { v: 'scan', n: '截圖辨識的卡' + (W.scanN ? '（' + W.scanN + '）' : '') }]
            .map(x => { const on = x.v === W.mode, st = chip(on, 'var(--cta)');
              return Object.assign({}, x, st, { fg: on ? '#fff' : 'var(--text)' }); }),
          wlsIsScan: W.mode === 'scan',
          wlsIsTheory: W.mode === 'all', wlsIsOwn: W.mode === 'own',
          wlsEvOpen: !!s.wlsEvOpen,
          /* 換屆是偶爾才做一次的事，平常只要看得到「現在是哪一期」就夠了。
             十三顆膠囊常駐會蓋過真正常動的章節。 */
          wlsEvBtn: (s.wlsEvOpen ? '收起　' : '') + 'WL' + W.season + '　第' + W.evId + '期'
            + (s.wlsEvOpen ? '' : '　▾'),
          wlsFilterHint: (W.chUnit != null && this.UNITS[this.UNIT_OF[W.chUnit]])
            ? (this.UNITS[this.UNIT_OF[W.chUnit]].n + ' 這一團')
            : '本章主角所屬的團',
          wlsShotMsg: s.wlsShotMsg || '',
          wlsShotBtn: s.wlsShotBusy ? '辨識中…' : '上傳卡庫截圖',
          wlsHasScan: !!(s.wlsScan || []).length,
          wlsImportBtn: '導入我的卡庫（'
            + (s.wlsScan || []).filter(x => x.cardId != null).length + ' 張）',
          wlsFromOwnBtn: '從卡庫導入（' + this.ownSet().size + ' 張）',
          /* 讓使用者指定「遊戲裡設了什麼篩選」。這是唯一可靠的縮小依據 ——
             模型讀到的角色會錯(MEIKO 最常被讀成望月穗波),選到的章節又不代表
             截圖內容。指定之後比對範圍從 1,249 縮到五十幾張,邊界就夠了。 */
          ...(() => {
            /* 預設就帶本章主角 —— 會來這一頁的人多半是為了本章去截那一位的卡。
               預設「不限」等於預設最不準的那一種。萬一傳的截圖跟篩選對不上也不會壞:
               比對是兩段式的,篩選範圍裡找不到夠像的就自動退回整庫(見 onWlsShot)。 */
            const f = this.wlsFilterOf(W);
            const cs = s.rateCards || [];
            const uo = {}; (s.rateChars || []).forEach(c => { uo[c[0]] = c[2]; });
            const n = cs.filter(c => this.wlsInPool(c, f, uo)).length;
            /* 角色膠囊只列「選到的那一團」。26 顆全列出來會擠成一大片,
               而選團本身就是有意義的一步,選完只剩四到六顆。 */
            const selUnit = f.charAt(0) === 'c'
              ? (uo[+f.slice(1)] != null ? this.UNIT_OF[uo[+f.slice(1)]] : null)
              : (f === 'all' ? null : f);
            const chars = (s.rateChars || []).filter(c => selUnit && this.UNIT_OF[c[2]] === selUnit);
            return {
              wlsPoolNote: n + ' 張卡' + (f === 'all' ? '（不限，建議指定）' : ''),
              wlsFilterChips: [{ v: 'all', n: '不限', c: null }].concat(
                this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
                .map(x => { const on = f === x.v || (selUnit === x.v && f !== 'all'), st = chip(on, x.c);
                  return Object.assign({}, x, st, { fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
              wlsHasCharChips: chars.length > 0,
              wlsCharChips: chars.map(c => {
                const U = this.UNITS[this.UNIT_OF[c[2]]] || {};
                const v = 'c' + c[0], on = f === v, st = chip(on, U.c || null);
                return Object.assign({ v: v, n: c[1] }, st, { fg: on ? (U.t || '#fff') : 'var(--text)' });
              }),
              wlsHelpOpen: !!s.wlsHelp,
              wlsHelpBtn: s.wlsHelp ? '收起說明' : '說明',
              wlsBusy: !!s.wlsShotBusy,
              wlsProgPct: Math.max(2, Math.min(100, Math.round(s.wlsProg || 0))),
              wlsProgLabel: s.wlsProgLabel || '',
              wlsProgSide: s.wlsProgSide || '',
            };
          })(),
          /* 掃到的每一張都列出來。前 20 名那份是「這一章會用到誰」,
             這一份是「我到底掃到了什麼」—— 傳第二張截圖時要靠它看見新東西,
             也要靠它抓出讀錯的專精。用不到的那幾張直接寫明原因,不要讓它們無聲消失。 */
          wlsScanTitle: '辨識結果一覽（' + W.scanAll.length + ' 張）',
          wlsScanRows: W.scanAll.map(r => {
            const used = r.why == null && useIds.has(r.listKey);
            return {
              key: r.key, name: r.name, chara: r.chara, img: r.img,
              rar: RN[r.rar] || '？', ms: 'MR' + r.mr + '　SLv.' + r.sl,
              bonus: r.bonus == null ? '—' : ('＋' + r.bonus.toFixed(1) + '%'),
              tag: r.why ? r.why : (used ? '已列入後排' : '加成不足，未入選'),
              tagBg: r.why ? '#8c8c96' : (used ? 'var(--accent)' : 'rgba(0,0,0,.35)'),
              bd: r.unsure ? '#c98a2b' : (used ? 'var(--accent)' : 'var(--border)'),
              warn: r.unsure ? '待確認' : '',
            };
          }),
          wlsAssume: '（假設每張後排卡都是 MR' + W.mr + '／SLv.' + W.sl + '）',
          wlsChLabel: W.finale ? ('終章（隊長：' + (nOf[W.leader] || '') + '）')
            : ('第' + W.cur.chapterNo + '章 ' + (W.special != null ? (nOf[W.special] || '') : '')),
          wlsTotal: W.total.toFixed(1),
          wlsSummary: (W.finale ? '終章不限團體；與隊長同角色的卡多 5%，WL1 限定 +20% 也只認隊長那一位。' : '')
            + ('取加成最高的 ' + W.use.length + ' / ' + W.n + ' 張　候選池 ' + W.pool + ' 張'
               + (W.mode === 'own' ? '（只算你勾選的持有卡）'
                  : W.mode === 'scan' ? '（截圖辨識的卡，每張用它自己的專精與技能等級）'
                  : '（全部卡，理論上限）')),
          wlsShort: W.short > 0,
          wlsShortMsg: '候選池只有 ' + W.pool + ' 張，離 ' + W.n + ' 張還差 ' + W.short
            + ' 張 —— 後排沒放滿，缺的那幾格等於 0%。'
            + (W.mode === 'own' ? '去收集率頁把持有的卡勾起來，或先看「全部卡」的理論值。'
               : W.mode === 'scan' ? '再上傳幾張截圖就能累加。' : ''),
          wlsRows: W.use.map(c => ({
            id: c.id, name: c.name, chara: c.chara, bonus: c.bonus.toFixed(1),
            rar: RN[c.rar] || '', img: c.img,
            /* 專精與技能等級一定要露出來。截圖辨識最可能錯的就是這兩個數字
               （尤其「沒有菱形徽章＝MR0」），而它們直接決定加成 ——
               不顯示的話使用者連自己被算錯了都看不出來。 */
            ms: 'MR' + c.mr + '　SLv.' + c.sl,
            edge: (W.mode === 'scan'
              ? ((c.mrGain ? '升 1 專精 +' + c.mrGain.toFixed(1) + '%　' : '') + '換掉 −' + (c.swapLoss || 0).toFixed(1) + '%')
              : ''),
            bd: c.isSpecial ? 'var(--accent)' : 'var(--border)',
            tag: c.unsure ? '待確認' : (c.isLim ? (W.finale ? 'WL1 限定' : '本章限定') : (c.isSpecial ? (W.finale ? '與隊長同角' : '本章主角') : (W.finale ? '其他角色' : '同團'))),
            tagBg: c.unsure ? '#c98a2b' : (c.isLim ? '#e0576a' : (c.isSpecial ? 'var(--accent)' : 'rgba(0,0,0,.45)')),
            tagFg: '#fff',
          })),
          wlsMsg: s.wlsErr || '',
          wlsFinale: !!W.finale,
          wlsFinBtnOn: !!(W.finaleUp && W.finaleUp !== W.evId),
          wlsFinEv: String(W.finaleUp || ''),
          wlsFinBtn: W.finaleUp ? ('改算終章（第 ' + W.finaleUp + ' 期）') : '',
          ...(() => {
            const F = W.fin;
            if (!F) return {};
            const pc = v => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '') + '%';
            const RN2 = { 4: '★4', 9: '生日', 3: '★3', 2: '★2', 1: '★1' };
            return {
              wlsLeader: String(W.leader),
              wlsLeaderOpts: (s.rateChars || []).slice().sort((a, b) => a[0] - b[0]).map(c => ({
                v: String(c[0]), n: ((this.UNITS[this.UNIT_OF[c[2]]] || {}).n || '') + '｜' + c[1] })),
              wlsRarOpts: [4, 9, 3, 2, 1].map(r => ({ v: String(r), n: RN2[r] })),
              wlsMrOpts: [0, 1, 2, 3, 4, 5].map(m => ({ v: String(m), n: 'MR' + m })),
              wlsFmRows: F.slots.map(x => ({
                i: String(x.i), label: x.i === 0 ? '隊長' : ('成員 ' + (x.i + 1)),
                limBtn: x.lim ? F.LIM_NAME : '一般卡',
                limBg: x.lim ? 'var(--cta)' : 'var(--card-2)', limFg: x.lim ? '#fff' : 'var(--text-2)',
                rar: String(x.rar), mr: String(x.mr), rarOp: x.lim ? '.5' : '1',
                parts: '角色 ' + x.charB + (x.limB ? '＋限定 ' + x.limB : (x.capped ? '＋限定 0（只計 ' + F.LIM_MAX + ' 張）' : '')) + '＋' + (RN2[x.rar] || '') + ' MR' + x.mr + ' ' + pc(x.rarB).replace('%', ''),
                sum: '＋' + pc(x.sum),
              })),
              wlsFattrChips: [1, 2, 3, 4, 5].map(nn => { const on = nn === F.attrN, st = chip(on, 'var(--cta)');
                return Object.assign({ v: String(nn), n: nn + ' 色 ＋' + (F.attrT[nn] || 0) + '%' }, st, { fg: on ? '#fff' : 'var(--text)' }); }),
              wlsFunitOn: F.hasShu,
              wlsFunitChips: F.hasShu ? [1, 2, 3, 4, 5].map(nn => { const on = nn === F.unitN, st = chip(on, 'var(--cta)');
                return Object.assign({ v: String(nn), n: nn + ' 團 ＋' + (F.SHU[nn] || 0) + '%' }, st, { fg: on ? '#fff' : 'var(--text)' }); }) : [],
              wlsFtitleBtn: F.titleB ? ('已設定　＋' + F.TITLE + '%') : '未設定',
              wlsFtitleBg: F.titleB ? 'var(--cta)' : 'var(--card-2)', wlsFtitleFg: F.titleB ? '#fff' : 'var(--text-2)',
              wlsFinTotal: pc(F.total).replace('%', ''),
              wlsFinLine: '主隊 ' + pc(F.main) + '　＋　支援 ' + pc(F.sup),
              wlsFinTheory: '滿配上限 ' + pc(F.theory.total) + '（主隊 ' + pc(F.theory.main) + '＋支援 ' + pc(F.theory.sup) + '）　目前差 ' + pc(Math.max(0, F.theory.total - F.total)),
              wlsFinRows: [
                { k: '角色加成', v: pc(F.charSum), n: '五位各 5%，怎麼組都一樣' },
                { k: F.LIM_NAME, v: pc(F.limSum), n: '每張 ＋' + F.LIM + '%，' + (F.LIM_MAX >= 5 ? '五張都算' : '最多計 ' + F.LIM_MAX + ' 張') },
                { k: '稀有度與專精', v: pc(F.rarSum), n: '單張最多 25%（★4 MR5）' },
                { k: '隊內異色', v: pc(F.attrB), n: '3／4／5 色 ＝ 75／100／125%' },
              ].concat(F.hasShu ? [{ k: '混團加成', v: pc(F.unitB), n: '隊內 3／4／5 個團體 ＝ ' + [3, 4, 5].map(k => F.SHU[k] || 0).join('／') + '%（VS 卡算 VIRTUAL SINGER）' }] : []).concat([
                { k: '隊長加成', v: pc(F.leaderB), n: F.leaderB ? '隊長是 ' + F.LIM_NAME : '隊長不是 ' + F.LIM_NAME + '，拿不到 ＋' + F.LEAD + '%' },
                { k: '稱號加成', v: pc(F.titleB), n: '主稱號＝隊長角色那一章的排名稱號（台服 T500 以內），角色要與隊長一致' },
                { k: '支援隊伍', v: pc(F.sup), n: '下方清單，隨隊長角色改變' },
              ]),
              wlsFinNotes: [
                '遊戲內「主隊」那一格會把隊長與稱號加成併進去，滿配看到的是主隊 ' + pc(F.theory.main) + '＋支援 ' + pc(F.theory.sup) + '。',
                (F.skillCap == null ? '技能上限：master 沒有這一期的資料，視為不設限。'
                  : F.skillCap >= 160 ? ('技能上限：台服 master 目前寫的是 ＋' + F.skillCap + '%，高過任何一張卡，等於不設限。日服當時是 ＋140%（滿配跑隊倍率最高 3.20、推隊 3.52，團分卡等同每位同團成員 8%）；開跑前 master 若改表，這裡與跑榜工作室會自動跟著套用。')
                  : ('終章期間單張卡的技能效果上限 ＋' + F.skillCap + '%（讀自 master）' + (F.skillCap === 140 ? '，滿配跑隊倍率最高 3.20、推隊最高 3.52；團分卡滿技同團五人一樣是 140%。' : '。') + '跑榜工作室的最佳化已套用。')),
                (F.dollPct == null ? 'MySekai 玩偶的角色綜合力加成：master 沒有這一期的上限資料。'
                  : ('終章期間 MySekai 玩偶給的角色綜合力加成上限 ' + F.dollPct + '%（平常 10%，讀自 master）' + (F.dollPct === 2 ? '，滿配跑隊與一般推隊的綜合力不會超過 36.15 萬，挑戰隊也會受影響' : '') + '。跑榜工作室的最佳化已套用。')),
                '終章排名報酬給哪個角色，看終章期間你用最多次的隊長是誰。',
                '控分：主隊一定有 25% 角色加成，單場最低 125 pt；沒有世界通行證時，藍體可以單次控 20／50 pt（橘體只能 100／250）。',
                '日服當時的配套：終章那四天 BASIC 月卡也有每日 99 次 AUTO，且 AUTO 周回之後常駐提速，99 次可能不到 3 小時就跑完，休息時間要重新估。',
              ],
            };
          })(),
        };
      })(),
      isLookup: s.page === 'lookup', isDistrib: s.page === 'distrib',
      isMystudio: s.page === 'mystudio', isProfile: s.page === 'profile', isPlan: s.page === 'plan', isNamecard: s.page === 'namecard', namecardSrc: './namecard.html?embed=1',
      mystudioSrc: './mystudio.html?embed=1', planSrc: './plan.html?embed=1' + (s.pid && this.SRV !== 'jp' ? '&id=' + encodeURIComponent(s.pid) : ''),
      profileSrc: './profile.html?embed=1' + (s.pfId || s.pid ? '&id=' + encodeURIComponent(s.pfId || s.pid) : '') + (s.pfVs ? '&vs=' + encodeURIComponent(s.pfVs) : '') + (this.SRV === 'jp' ? '&srv=jp' : ''),
      ...(s.page === 'skillmult' ? this.smView() : { isSkillMult: false }),
      ...(() => {
        /* 卡面下載。直連官方素材庫,本站不轉存 —— 所以這裡做的只有「把 1,249 張卡
           對到它們在資料庫裡的路徑」,加上篩選與分頁。
           路徑是實測過的:/character/member/{素材名}/card_normal.png 約 3～4 MB,
           特訓後只有 ★3/★4 才有(生日卡實測 404),去背立繪在 member_cutout 底下約 150 KB。 */
        /* 兩服共用同一套版面,只換資料來源。素材庫本來就是日服的
           (ASSET = sekai-jp-assets),所以台服卡的圖也在那裡 —— 差別只在
           「哪些卡存在」與「卡名是中文還是日文」。 */
        const jp = s.artSrv === 'jp';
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
        const rows = cards.filter(c => {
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
        const per = 48;
        const pages = Math.max(1, Math.ceil(rows.length / per));
        const pg = Math.min(Math.max(1, +s.artPage || 1), pages);
        const A = this.ASSET;
        return {
          artQ: s.artQ || '',
          artTotal: rows.length, artPage: pg, artPages: pages,
          artEmpty: cards.length > 0 && rows.length === 0,
          artMsg: (jp ? s.jpErr : s.rateErr) || (cards.length ? '' : '卡片索引載入中…'),
          artSrv: s.artSrv || 'tw',
          artIsTw: !jp, artIsJp: jp,
          artTwBg: jp ? 'var(--card-2)' : 'var(--ink-grad)',
          artTwFg: jp ? 'var(--text-2)' : '#fff',
          artTwBd: jp ? 'var(--border)' : 'transparent',
          artJpBg: jp ? 'var(--ink-grad)' : 'var(--card-2)',
          artJpFg: jp ? '#fff' : 'var(--text-2)',
          artJpBd: jp ? 'transparent' : 'var(--border)',
          artSrvNote: jp
            ? ('日服 ' + cards.length + ' 張，含台服尚未實裝的卡（卡名為日文）'
               + (jpPending ? '　另有 ' + jpPending + ' 張已公布但素材尚未上架' : ''))
            : ('台服 ' + cards.length + ' 張（繁體中文卡名）'),
          /* 用膠囊而不是 <select>：原本的下拉在部分瀏覽器上渲染成空白小方塊
             （站主的 iPad Safari 實際遇到，三個下拉包括選項寫死在常數裡的那兩個
             全都空的）。收集率頁一直是用膠囊，那個版式在同一台裝置上是好的，
             所以照抄它，而不是繼續猜 select 為什麼不渲染。
             搜尋現在也涵蓋稀有度與取得類別。 */
          artUnitChips: [{ v: 'all', n: '全部', c: null }].concat(
            this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
            .map(x => { const on = un === x.v, st = chip(on, x.c);
              return Object.assign({}, x, st, { fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
          /* 26 個角色全部給膠囊。原本只有團體 6 顆、要指定角色得自己打字搜尋 ——
             但「我要看冬彌的卡」是這一頁最常見的用法，不該還要先想到用搜尋框。
             選了團之後只列那一團的角色，26 顆才不會擠成一整片；
             分組用的是原生團（uOf），所以 VS 六人固定在 Virtual Singer 底下。 */
          artCharChips: [{ v: 'all', n: '全部角色', c: null, t: null }].concat(
            chars.filter(c => un === 'all' || uOf[c[0]] === un).map(c => {
              const U = this.UNITS[uOf[c[0]]] || {};
              return { v: String(c[0]), n: c[1], c: U.c || null, t: U.t || '#fff' };
            }))
            .map(x => { const on = ch === x.v, st = chip(on, x.c);
              return Object.assign({}, x, st, { fg: on ? (x.c ? x.t : '#fff') : 'var(--text)' }); }),
          artRarChips: [{ v: 'all', n: '全部' }].concat(this.RARITY.map(([code, label]) => ({ v: String(code), n: label })))
            .map(x => { const on = rr === x.v, st = chip(on, 'var(--cta)');
              return Object.assign({}, x, st, { fg: on ? '#fff' : 'var(--text)' }); }),
          artSupChips: [{ v: 'all', n: '全部' }].concat(this.SUPPLYN.map((nm, i) => ({ v: String(i), n: nm })))
            .map(x => { const on = sp === x.v, st = chip(on, 'var(--cta)');
              return Object.assign({}, x, st, { fg: on ? '#fff' : 'var(--text)' }); }),
          artRows: rows.slice((pg - 1) * per, pg * per).map(c => {
            const abn = c[8], trained = (c[2] === 3 || c[2] === 4);
            return {
              id: c[0], name: c[7], chara: nOf[c[1]] || '',
              rar: (this.RARITY.find(r => r[0] === c[2]) || [0, '?'])[1],
              sup: this.SUPPLYN[c[4]] || '',
              img: this.cardImg(abn, c[2]),
              normal: A + '/character/member/' + abn + '/card_normal.png',
              trained: trained ? (A + '/character/member/' + abn + '/card_after_training.png') : '',
              hasTrained: trained,
              cutout: A + '/character/member_cutout/' + abn + '/normal.png',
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
          qaLoading: !!s.qaLoad, qaNone: !s.qaLoad && !(s.qaList || []).length,
          qaCanPost: !!s.qaCanPost, qaLoggedOut: !me,
          qaPending: !!(me && me.status !== 'approved'),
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
        const evs = s.wEvents || [];
        return {
          noticeRows: evs.map(e => ({
            id: e.id, title: e.title || '（無標題）',
            body: e.body || '',
            when: e.created_at ? this.ago(e.created_at * 1000) : '',
            whenFull: e.created_at ? (() => { const d = new Date(e.created_at * 1000), p = v => String(v).padStart(2, '0'); return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); })() : '',
            unread: !e.read_at,
            bg: e.read_at ? 'var(--card)' : 'color-mix(in oklab,var(--accent) 8%,transparent)',
            dot: e.read_at ? 'transparent' : 'var(--cta)',
          })),
          noticeNone: !evs.length,
          noticeUnread: s.unread || 0,
          noticeHasUnread: (s.unread || 0) > 0,
        };
      })(),
      ...(() => {
        const D = s.dashData || {}, tab = s.dashTab || 'overview';
        const ov = D.overview || {};
        const num = v => (typeof v === 'number' ? this.n(v) : '—');
        const card = (k, v, sub) => ({ k, v: num(v), sub: sub || '' });
        const cards = tab !== 'overview' ? [] : [
          card('使用者', ov.users && ov.users.total, (ov.users ? ('今日 +' + (ov.users.today || 0)) : '')),
          card('待審核', ov.users && ov.users.pending, '需要處理'),
          card('已核准', ov.users && ov.users.approved, ''),
          card('綁 Discord', ov.users && ov.users.discord_linked, ''),
          card('訂閱', ov.watches && ov.watches.total, (ov.watches ? ('啟用 ' + (ov.watches.enabled || 0)) : '')),
          card('通知事件', ov.events && ov.events.total, (ov.events ? ('今日 ' + (ov.events.today || 0)) : '')),
          card('未寄出', ov.events && ov.events.unmailed, (ov.events && ov.events.failed ? ('失敗 ' + ov.events.failed) : '')),
          card('AI 今日', ov.ai && ov.ai.today, (ov.ai ? ('七日 ' + (ov.ai.last_7d || 0)) : '')),
          card('AI token', ov.ai && (ov.ai.tokens_in_today + ov.ai.tokens_out_today), '今日進出合計'),
          card('排程待跑', ov.tasks && ov.tasks.pending, (ov.tasks && ov.tasks.failed ? ('失敗 ' + ov.tasks.failed) : '')),
        ];
        // 趨勢圖
        const se = D.series || null;
        const ch = se && se.days ? this.dashChart(se.days, se.series || {}, { users: '#4ad1e8', ai: '#c39df2', events: '#ff9db4' }) : null;
        const LBL = { users: '新使用者', ai: 'AI 呼叫', events: '通知事件' };
        return {
          dashTabs: [['overview', '總覽'], ['tele', '流量與錯誤'], ['users', '使用者'], ['watches', '訂閱'], ['ai', 'AI 稽核'], ['health', '系統健康']]
            .map(([v, n2]) => { const on = tab === v, st = chip(on, 'var(--cta)'); return Object.assign({ v, n: n2, on: on ? 'true' : 'false' }, st); }),
          dashIsOverview: tab === 'overview', dashIsUsers: tab === 'users', dashIsWatches: tab === 'watches',
          dashIsAi: tab === 'ai', dashIsHealth: tab === 'health', dashIsTele: tab === 'tele',
          ...(tab === 'tele' ? this.teleVals(D.tele) : {}),
          dashCards: cards,
          dashBusy: !!s.dashBusy, dashErr: s.dashErr || '',
          dashChartOk: !!ch,
          dashChartW: ch ? ch.W : 640, dashChartH: ch ? ch.H : 170,
          dashPaths: ch ? ch.paths.map(p2 => ({ d: p2.d, color: p2.color, label: (LBL[p2.key] || p2.key) + ' 共 ' + this.n(p2.total) })) : [],
          dashTicks: ch ? ch.ticks.map(t2 => ({ y: t2.y, v: this.n(t2.v), x1: ch.gx1, x2: ch.gx2 })) : [],
          dashXlab: ch ? ch.xlab : [],
          dashAiTop: (ov.ai && ov.ai.top || []).map(r => ({ name: r.name, calls: this.n(r.calls),
            tok: this.n((r.tokens_in || 0) + (r.tokens_out || 0)) })),
          dashNoTop: !(ov.ai && ov.ai.top && ov.ai.top.length),
          dashUserRows: ((D.users && D.users.users) || []).map(u => ({
            name: u.name || '(未命名)', email: u.email || '', status: u.status,
            statusFg: u.status === 'approved' ? 'var(--ok)' : u.status === 'pending' ? 'var(--warn)' : 'var(--bad)',
            admin: u.is_admin ? '管理員' : '', when: u.created_at ? this.ago(u.created_at * 1000) : '',
          })),
          dashWatchRows: ((D.watches && D.watches.watches) || []).map(w => ({
            who: w.user_name || w.name || '', kind: w.kind, name: w.name || '',
            on: w.enabled ? '啟用' : '停用', onFg: w.enabled ? '#3ea76a' : 'var(--text-3)',
            fired: w.last_fired ? this.ago(w.last_fired * 1000) : '未觸發',
          })),
          dashAiRows: ((D.ai && (D.ai.log || D.ai.items || D.ai.rows)) || []).map(r => ({
            who: r.user_name || r.name || '', when: r.created_at ? this.ago(r.created_at * 1000) : '',
            what: String(r.prompt || r.tool || '').slice(0, 90),
            tool: r.tool || '', tokens: r.tokens_in != null ? this.n((r.tokens_in || 0) + (r.tokens_out || 0)) : '',
          })),
          dashHealth: (() => { const h = D.health || {}; const out = [];
            Object.keys(h).forEach(k => { const v = h[k];
              if (v && typeof v === 'object' && !Array.isArray(v)) {
                Object.keys(v).forEach(k2 => out.push({ k: k + '.' + k2, v: String(v[k2]) }));
              } else out.push({ k, v: String(v) }); });
            return out.slice(0, 40); })(),
        };
      })(),
      ...(() => {
        const rows = this.pageTutorials(s.page, 3);
        const open = !!s.tutHint;
        return {
          tutHintOn: rows.length > 0,
          tutHintOpen: open,
          tutHintArrow: open ? 'rotate(180deg)' : 'none',
          tutHintPeek: open ? '' : rows.map(r => r.q).slice(0, 2).join('　·　'),
          tutHintMore: Math.max(0, (s.tutQA || []).length - rows.length),
          tutHintRows: rows.map(r => ({
            q: r.q,
            body: React.createElement('div', { dangerouslySetInnerHTML: { __html: r.a || '' } }),
          })),
        };
      })(),
      ...(() => {
        const me = s.me, isAdm = !!(me && me.is_admin);
        const st = s.admStats || {};
        const pend = s.admUsers || [];
        const TOOL_LABEL = {
          set_my_uid: '設定 uid', get_my_status: '查我的狀態', get_current_event: '查當期活動',
          get_upcoming_events: '查未來活動', get_borders: '查榜線', get_gacha_schedule: '查卡池排程',
          get_history_borders: '查歷史榜線', search_tutorial: '查教學大全', get_my_cards: '查我的卡片',
          schedule_task: '建立排程',
        };
        /* 把對話轉成泡泡。工具往返不直接倒給使用者看,只顯示「查了什麼」——
           原始 JSON 又長又雜,看了只會干擾。 */
        const bubbles = [];
        (s.aiMsgs || []).forEach(m => {
          if (m.role === 'user') {
            if (typeof m.content === 'string') {
              bubbles.push({ text: m.content, html: null, wrap: 'pre-wrap', align: 'flex-end', bg: 'var(--ink-grad)', fg: '#fff', bd: 'transparent' });
            }
            return;   // tool_result 不顯示
          }
          const arr = Array.isArray(m.content) ? m.content : [];
          arr.forEach(c => {
            if (c.type === 'text' && c.text && c.text.trim()) {
              // 助手回覆是 Markdown,交給 mdLite 轉成元素;使用者訊息維持純文字
              bubbles.push({ text: '', html: React.createElement('div', {
                  dangerouslySetInnerHTML: { __html: this.mdLite(c.text.trim()) } }),
                wrap: 'normal', align: 'flex-start', bg: 'var(--card-2)', fg: 'var(--text)', bd: 'var(--border)' });
            } else if (c.type === 'tool_use') {
              bubbles.push({ text: '· ' + (TOOL_LABEL[c.name] || c.name), html: null, wrap: 'pre-wrap',
                             align: 'flex-start', bg: 'transparent', fg: 'var(--text-3)', bd: 'var(--border)' });
            }
          });
          /* 雙路模式的第二家答案。只顯示文字結論 —— 工具只在主路跑,
             副路的 tool_use 沒有被執行過,秀出來只會讓人以為它做了什麼。 */
          if (m._alt) {
            const a = m._alt;
            bubbles.push({ text: '', wrap: 'normal', align: 'flex-start',
              bg: 'transparent', fg: 'var(--text-3)', bd: 'var(--border)',
              html: React.createElement('div', null,
                React.createElement('div', { style: { fontSize: '11px', fontWeight: 800, color: 'var(--text-3)',
                  letterSpacing: '.3px', marginBottom: '4px' } }, '雙路對照 · ' + (a.provider || '')),
                a.err
                  ? React.createElement('div', { style: { fontSize: '12px', color: 'var(--text-3)' } }, '這一路失敗：' + a.err)
                  : React.createElement('div', { dangerouslySetInnerHTML: { __html: this.mdLite(a.text) } })) });
          }
        });
        return {
          admDenied: me !== undefined && !isAdm,
          admOk: isAdm,
          /* siteStats 回的是巢狀結構(users/watches/events/ai 各一包),
             所以要挑出來攤平成卡片,不能只撿「值是數字」的頂層鍵 —— 那樣會全被濾掉。 */
          admStatCards: (() => {
            const u = st.users || {}, w = st.watches || {}, e = st.events || {}, ai = st.ai || st.admin_log || {};
            const cards = [
              ['使用者', u.total], ['待審核', u.pending], ['已核准', u.approved],
              ['綁 Discord', u.discord_linked], ['訂閱數', w.total], ['啟用中', w.enabled],
              ['通知事件', e.total], ['未寄出', e.unmailed], ['寄信失敗', e.mail_failed],
              ['AI 次數', ai.total], ['AI 近七日', ai.last_7d],
            ];
            return cards.filter(c => typeof c[1] === 'number').map(c => ({ k: c[0], v: this.n(c[1]) }));
          })(),
          admStatErr: st && st.error ? ('統計載入失敗：' + st.error) : '',
          ...(() => {
            /* 全站 AI 用量與費用。每人一列是 30 天內的,每日長條是 14 天。 */
            const A = s.admUsage;
            const tok = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n || 0);
            const usd = x => 'US$ ' + (+x || 0).toFixed(+x >= 100 ? 0 : 2);
            const sumTok = w => (w.tokens_in || 0) + (w.tokens_out || 0) + (w.cache_read || 0) + (w.cache_write || 0);
            const W = [['今日', 'today'], ['7 天', 'd7'], ['30 天', 'd30'], ['累計', 'all']];
            const daily = (A && A.daily) || [];
            const maxCost = Math.max(0.0001, ...daily.map(d => d.cost_usd || 0));
            return {
              auShow: !!A,
              auTotals: A ? W.map(([k, key]) => { const w = (A.totals || {})[key] || {};
                return { k, calls: this.n(w.calls || 0), tok: tok(sumTok(w)), cost: usd(w.cost_usd || 0) }; }) : [],
              auDays: daily.map(d => ({ d: String(d.d || '').slice(5), calls: this.n(d.calls || 0), cost: usd(d.cost_usd || 0),
                w: Math.max(3, Math.round((d.cost_usd || 0) / maxCost * 100)) + '%' })),
              auUsers: ((A && A.users) || []).map(u => ({
                name: u.name || u.email || String(u.user_id || '').slice(0, 8), tag: u.is_admin ? '管理員・不限' : '',
                calls: this.n(u.calls || 0), tok: tok(sumTok(u)), cost: usd(u.cost_usd || 0),
                ops: '今日 ' + this.n(u.ops_today || 0) + '・30 天 ' + this.n(u.ops_30d || 0) + ' 次操作',
                when: u.last_at ? new Date(u.last_at * 1000).toLocaleDateString() : '' })),
              auNoUsers: !!A && !((A.users || []).length),
              auCaps: A && A.caps ? ('每人每日 ' + (A.caps.ops_user || 20) + ' 次操作' + (A.caps.ops_auto ? ('・試用 ' + A.caps.ops_auto + ' 次') : '') + '・站台 ' + A.caps.site + ' 次請求／日・管理員不限') : '',
              auModel: A ? (A.model || '') : '',
            };
          })(),
          admPendingN: pend.length,
          admNoPending: pend.length === 0,
          admUserRows: pend.map(u => {
            /* 自動審核的結果。分兩塊呈現且順序不能反:上面是程式碼列印的事實,
               下面才是 AI 對自由文字的意見 —— 管理員的判斷會被他讀到的第一段話
               帶著走,而 AI 那段的內容源頭是申請者本人,可以被操弄成謊報檢查結果。 */
            let rv = null;
            try { rv = u.review_json ? JSON.parse(u.review_json) : null; } catch (e) {}
            const V = { auto_approved: '已自動核准', needs_review: '待人工判斷',
                        hard_fail: '檢查未通過', unknown: '外部資料無法確認' };
            const C = { auto_approved: 'var(--accent-deep)', needs_review: 'var(--text-2)',
                        hard_fail: '#d9534f', unknown: 'var(--text-3)' };
            const L = [];
            if (rv) {
              L.push('遊戲 id ' + (rv.uid || '未填') + '：' + (
                rv.exists === 'yes' ? '帳號存在'
                : rv.exists === 'no' ? '查無此帳號'
                : '無法確認（' + (rv.exists_reason || '') + '）'));
              L.push('所有權驗證：' + (rv.owned ? '已通過' : '未驗證（僅憑填寫，任何人都能抄一個公開 id）'));
              if (rv.exists === 'yes') {
                L.push('等級：API 回報 ' + (rv.api_rank == null ? '—' : rv.api_rank)
                  + '，申請填寫 ' + (rv.claimed_level == null ? '—' : rv.claimed_level)
                  + (rv.level_ok === false ? '（不一致）' : ''));
              }
              if (rv.dup && rv.dup.length) {
                L.push('這個 id 也出現在另外 ' + rv.dup.length + ' 個帳號（尚未驗證所有權時，先送出的不一定是擁有者）');
              }
              if (rv.note_suspicious) L.push('填寫的文字含不可見字元，已清除');
              if (rv.note_auto) L.push(rv.note_auto);
            }
            let ai = '';
            if (rv && rv.ai) {
              const f = rv.ai.flags, on = [];
              if (f.spam) on.push('廣告');
              if (f.abusive) on.push('辱罵');
              if (f.nonsense) on.push('亂填');
              if (f.injection) on.push('試圖操弄 AI');
              ai = '標記：' + (on.length ? on.join('、') : '無') + '（信心 ' + f.confidence + '）\n' + (rv.ai.summary || '');
            } else if (rv && rv.ai_error) {
              ai = rv.ai_error;
            }
            return {
              id: u.id, name: u.name || '(未命名)', email: u.email || '', pic: u.picture || '',
              note: u.apply_note || '（沒有留言）',
              when: u.created_at ? new Date(u.created_at * 1000).toLocaleDateString() : '',
              hasReview: !!rv,
              verdict: rv ? (V[rv.verdict] || rv.verdict) : '',
              verdictColor: rv ? (C[rv.verdict] || 'var(--text-2)') : 'var(--text-2)',
              checkText: L.join('\n'),
              hasAi: !!ai,
              aiText: ai,
            };
          }),
          admMsg: s.admMsg || '',
          /* AI 金鑰（worker/src/secrets.js）：後台貼上就加密存 D1，Cloudflare 沒設的才會用到；這裡只看得到狀態與末四碼 */
          secRows: (s.admSecrets || []).map(x => ({
            name: x.name,
            label: x.name === 'GEMINI_API_KEY' ? 'Gemini（AI 聽歌辨識歌詞、站內助手的 Gemini 路）' : x.name === 'YOUTUBE_API_KEY' ? 'YouTube Data API v3（搜完整版伴奏，讓完整版也能去人聲）' : x.name,
            status: !x.set ? '尚未設定' : x.source === 'cloudflare' ? '已設定（Cloudflare）' + (x.overridden ? '，後台存的這把不會用到' : '') : '已設定（後台，末四碼 ' + (x.last4 || '????') + '，' + (x.updated_at ? new Date(x.updated_at).toLocaleString('zh-TW', { hour12: false }) : '') + '）',
            fg: x.set ? 'var(--good,#1f9d63)' : 'var(--bad,#d0435a)',
            canDel: x.source === 'admin' || !!x.last4,
          })),
          secVal: s.secVal || '',
          /* 完整版伴奏搜尋進度（worker/src/ytinst.js） */
          ytiText: (() => { const y = s.admYtInst; if (!y) return ''; return !y.hasKey ? '還沒設定 YOUTUBE_API_KEY，設好後排程每 15 分鐘自動搜 10 首（免費額度每天約 95 首，用完隔天繼續）' : '已搜 ' + (y.checked || 0) + ' 首、找到 ' + (y.found || 0) + ' 首完整版伴奏；排程每 15 分鐘自動搜 10 首（每天約 95 首）'; })(),
          ytiRows: ((s.admYtInst && s.admYtInst.recent) || []).slice(0, 8).map(x => ({ id: '#' + x.id, t: x.found ? (x.title || x.vid) + '（' + (x.ch || '') + '）' : '沒找到', fg: x.found ? 'var(--good,#1f9d63)' : 'var(--text-3)' })),
          ytiBusy: !!s.ytiBusy,
          /* 練歌房 AI 歌詞紀錄（worker/src/lyrics.js 的 lyrics_ai_log）：每次叫 AI 一筆，不限次數 */
          lyrLogStats: ((s.admLyrLog && s.admLyrLog.stats) || []).map(x => ({ k: ({ asr: 'AI 辨識（遊戲版）', 'asr-yt': 'AI 辨識（完整版）', align: '自動對齊', tr: 'AI 翻譯' })[x.kind] || x.kind,
            v: (x.today || 0) + ' 次', sub: '今天成功 ' + (x.today_ok || 0) + '・近 7 天 ' + (x.week || 0) + ' 次（成功 ' + (x.week_ok || 0) + '）・' + (x.users || 0) + ' 人' })),
          lyrLogRows: ((s.admLyrLog && s.admLyrLog.rows) || []).map(x => ({
            when: new Date(x.created_at).toLocaleString('zh-TW', { hour12: false }),
            kind: ({ asr: '遊戲版', 'asr-yt': '完整版', align: '對齊', tr: '翻譯' })[x.kind] || x.kind,
            src: x.src, ok: x.ok ? '成功' : '失敗', fg: x.ok ? 'var(--good,#1f9d63)' : 'var(--bad,#d0435a)',
            info: (x.ok ? x.lines + ' 句' : (x.detail || '')) + '・' + Math.round((x.ms || 0) / 1000) + ' 秒' + (x.model ? '・' + x.model : ''),
            who: String(x.ip || '').slice(0, 6),
          })),
          lyrLogNone: !((s.admLyrLog && s.admLyrLog.rows) || []).length,
          /* 預先辨識排程（worker/src/asrjob.js）：每一首的原版與遊戲版都先讓 AI 聽一遍存進資料庫 */
          asrJobText: (() => { const j = s.admAsrJob; if (!j) return '';
            if (!j.hasKey) return '還沒設定 GEMINI_API_KEY';
            return (j.paused ? '已暫停・' : '') + '遊戲版 ' + j.game.done + ' / ' + j.game.total + '・原版 ' + j.yt.done + ' / ' + j.yt.total + (j.failed ? '・放棄 ' + j.failed : '')
              + (!j.paused && j.next > Date.now() ? '・' + new Date(j.next).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' }) + ' 繼續' : ''); })(),
          asrJobBtn: s.admAsrJob && s.admAsrJob.paused ? '繼續' : '暫停',
          asrJobBusy: !!s.asrJobBusy || !s.admAsrJob,
          /* 首頁問卷統計（worker/src/survey.js）：每題兩個選項的票數與比例、最近留言 */
          svText: (() => { const v = s.admSurvey; if (!v) return ''; return '近 ' + v.days + ' 天 ' + v.n + ' 份（手機 ' + (v.dev.m || 0) + '・電腦 ' + (v.dev.d || 0) + '）'; })(),
          svRows: (() => { const v = s.admSurvey; if (!v) return []; const Q = this._svQ || [], byId = {}; (v.q || []).forEach(x => { byId[x[0]] = x; });
            return Q.filter(q => byId[q.id]).map(q => { const x = byId[q.id], tot = (x[1] + x[2]) || 1, p0 = Math.round(x[1] / tot * 100);
              return { q: q.q, a0: q.a[0] + ' ' + x[1] + '（' + p0 + '%）', a1: q.a[1] + ' ' + x[2] + '（' + (100 - p0) + '%）', w0: p0 + '%', fb: q.k === 'fb' ? '反饋' : '設定' }; }); })(),
          svNotes: ((s.admSurvey && s.admSurvey.notes) || []).map(n => ({ t: n.note, when: new Date(n.at).toLocaleString('zh-TW', { hour12: false }) })),
          svNone: !(s.admSurvey && s.admSurvey.n),
          asrJobFails: ((s.admAsrJob && s.admAsrJob.fails) || []).map(x => ({ id: '#' + x.song, t: (x.key.startsWith('yt4:') ? '原版 ' : '遊戲版 ') + x.key.replace(/^\w+:/, '') + '：' + (x.err || '') })),
          secMsg: s.secMsg || '',
          secBusy: !!s.secBusy,
          /* 自動核准、還沒有人覆核過的帳號。它們在試用額度下(AI 次數被壓到很低),
             管理員按一次「確認」就會把 reviewed_by 從 system:auto 換成他自己,額度隨之恢復。 */
          /* 待入帳的點數訂單。站上不接金流,所以「收到錢了沒」只有人知道 ——
             這一區就是把那個判斷交回給人的地方。 */
          crPendN: (s.crPend || []).length,
          crHasPend: (s.crPend || []).length > 0,
          crPendRows: (s.crPend || []).map(o => ({
            id: o.id, ref: o.ref,
            who: (o.user_name || '(未命名)') + '　' + (o.user_email || ''),
            what: o.points + ' 點　NT$ ' + (+o.price || 0).toLocaleString(),
            when: o.created_at ? new Date(o.created_at * 1000).toLocaleString() : '',
          })),
          admAutoN: (s.admAuto || []).length,
          admHasAuto: (s.admAuto || []).length > 0,
          admAutoRows: (s.admAuto || []).map(u => ({
            id: u.id, name: u.name || '(未命名)', email: u.email || '', pic: u.picture || '',
            when: u.reviewed_at ? new Date(u.reviewed_at * 1000).toLocaleString() : '',
          })),
          aiBubbles: bubbles,
          /* 模板永遠全部展開（不像模組要點才開）—— 它們的用途是「照著填」,
             收起來就等於沒有。分類只是視覺分組,不是互斥的開關。 */
          aiTplGroups: (this.AI_TEMPLATES || []).map(g => ({ n: g.n, c: g.c, qs: g.q.map(q => ({ q })) })),
          aiModules: (this.AI_MODULES || []).map(m => ({
            id: m.id, n: m.n, d: m.d, c: m.c,
            open: s.aiMod === m.id,
            bg: s.aiMod === m.id ? 'color-mix(in oklab,' + m.c + ' 16%,transparent)' : 'var(--card-2)',
            qs: s.aiMod === m.id ? m.q.map(q => ({ q })) : [],
          })),
          chatRows: (s.chatList || []).slice(0, 12).map(c => ({
            id: c.id, title: c.title || '（未命名對話）',
            when: c.updated_at ? this.ago(c.updated_at * 1000) : '',
            n: (c.msg_count || 0) + ' 則',
            cur: s.chatId === c.id,
            bg: s.chatId === c.id ? 'color-mix(in oklab,var(--accent) 13%,transparent)' : 'transparent',
          })),
          chatNone: !(s.chatList || []).length,
          chatHas: !!(s.chatList || []).length,
          aiEmpty: bubbles.length === 0,
          admBusy: !!s.admBusy,
          aiErr: s.aiErr || '',
          admAsk: s.admAsk || '',
        };
      })(),
      ...(() => {
        // me: undefined=還沒問過後端, null=未登入, 物件=已登入
        const me = s.me, api = this.GAMES_API;
        const ret = (r) => api + '/auth/' + r + '?r=' + encodeURIComponent('/app.html?page=' + (s.page === 'notices' ? 'notices' : 'account'));   // 從通知頁登入就回通知頁
        return {
          acLoading: me === undefined,
          acLoggedOut: me === null,
          acPending: !!(me && me.status !== 'approved'),
          acReady: !!(me && me.status === 'approved'),
          acPic: (me && me.picture) || '',
          acName: (me && me.name) || '',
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
                { v: 'out100', n: '我掉出 T100', t: '用綁定的 Player ID，掉出活動榜前 100 時通知' },
                { v: 'in1000', n: '我擠進 T1000', t: '用綁定的 Player ID，擠進活動榜前 1000 時通知' },
              ],
              // 站方沒設定寄信服務時要明講,否則訂閱建了卻永遠收不到信
              wMailOff: (s.caps && s.caps.mail === false),
              pushSupported: (typeof window !== 'undefined') && 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window,
              pushAvail: !!(s.caps && s.caps.push), pushOn: !!s.pushOn, pushBusy: !!s.pushBusy,
              pushBtn: s.pushBusy ? '處理中…' : (s.pushOn ? '關閉這台裝置的推播' : '開啟瀏覽器推播'),
              pushHint: !(s.caps && s.caps.push) ? '站方尚未設定推播金鑰（VAPID），設定後這裡就能開。' : (s.pushOn ? '這台裝置會在偵測條件成立、有人回覆你時跳系統通知。' : '開啟後不必開著網站，條件成立時這台裝置會跳系統通知。'),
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
                id: w.id, name: w.name || w.kind,
                kind: (K[w.kind] && K[w.kind].label) || w.kind,
                on: !!w.enabled, onFlag: w.enabled ? '1' : '0',
                toggleTxt: w.enabled ? '停用' : '啟用',
                params: (() => { try { const o = typeof w.params === 'string' ? JSON.parse(w.params) : (w.params || {});
                  return Object.keys(o).map(k => k + '=' + o[k]).join('　'); } catch (e) { return ''; } })(),
                fired: w.last_fired ? this.ago(w.last_fired * 1000) : '尚未觸發',
              })),
              wEmpty: !(s.watches || []).length,
              wEventRows: (s.wEvents || []).slice(0, 10).map(e => ({
                title: e.title || '', when: e.created_at ? this.ago(e.created_at * 1000) : '',
                mailed: e.mailed_at ? '已寄出' : (e.mail_error ? '寄信失敗' : '待寄出'),
                mailedFg: e.mailed_at ? 'var(--ok)' : (e.mail_error ? 'var(--bad)' : 'var(--text-3)'),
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
            const ST = { unlimited: ['管理員・不限次數', 'var(--accent-deep)'], ok: ['正常', 'var(--accent-deep)'],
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
            const quotaText = q ? (q.unlimited ? '管理員・不限次數' : ('今日操作 ' + (q.ops_used == null ? q.used : q.ops_used) + ' / ' + (q.ops_cap == null ? q.cap : q.ops_cap) + ' 次'))
              : U ? (U.unlimited ? '管理員・不限次數' : ('今日操作 ' + used + ' / ' + cap + ' 次')) : '';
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
              usPriceText: U && U.price ? ('輸入 $' + U.price[0] + '・輸出 $' + U.price[1] + '・快取讀取 $' + U.price[3] + '，每百萬 token') : '',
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
          applyNote: s.applyNote || '',
          applyNoteCount: (s.applyNote || '').length + ' / 100 字',
          applyUid: s.applyUid || '',
          // data-num 會把空字串轉成 0,所以 0 要顯示成空的,不然欄位裡會杵著一個 0
          applyLv: s.applyLv ? String(s.applyLv) : '',
          acApplyBtn: s.acApplyBusy ? '送出中…' : '送出申請',
          ...(() => {
            /* 送出後的系統檢查結果。模板不能寫三元或 ||,所以文案在這裡就組好。
               外部 API 失敗時的措辭要明確講「不是你的問題」—— 否則使用者會
               一直重送,而每次重送都是一次外部抓取。 */
            const ck = s.acCheck;
            let t = '';
            if (ck) {
              if (ck.exists === 'yes') {
                t = '已找到這個遊戲帳號';
                if (ck.api_level != null) t += '（遊戲內等級 ' + ck.api_level + '）';
                t += '，已自動核准。';
                if (ck.level_match === false) t += '（你填的等級和遊戲內對不上，不影響核准，但會一併記給管理員。）';
              } else if (ck.exists === 'no') {
                t = '查無此遊戲帳號（' + (ck.reason || '') + '）。申請還是收下了，但需要管理員人工確認 —— 如果是打錯了，改好再送一次會快很多。';
              } else {
                t = '目前無法確認（' + (ck.reason || '') + '）。這是外部資料來源的問題，不是你填錯，系統稍後會自動重試。';
              }
              if (ck.note_cleaned) t += '　（你填的文字含有不可見字元，已清除。）';
            }
            const meU = me || {};
            const nonce = s.acNonce || meU.verify_nonce || '';
            return {
              acCheckShow: !!ck,
              acCheckText: t,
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
      onLoadMyMats: async () => {
        const id = String(this.state.pid || '').trim(); if (!/^\d{6,20}$/.test(id)) { this.setState({ myMatsMsg: '先在首頁綁定台服 Player ID（要在 Haruki 工具箱上傳過並開公開 API）' }); return; }
        if (this.state.myMatsBusy) return; this.setState({ myMatsBusy: true, myMatsMsg: '讀取 Haruki 公開 suite…（約 8 MB）' });
        try { const u = this.hkNormalize(await this.hkPublic('suite', id, 'tw'), id); const m = {}; (u.userMysekaiMaterials || []).forEach(x => { m[+x.mysekaiMaterialId] = +x.quantity || 0; });
          this.setState({ myMats: m, myMatsBusy: false, myMatsMsg: '持有量已更新（' + Object.keys(m).length + ' 種）' }); }
        catch (e2) { this.setState({ myMatsBusy: false, myMatsMsg: '讀不到：' + (e2.message === 'not_public' ? '沒有公開 suite' : (e2.message || '')) }); }
      },
      onBkPick: e => { const f = e.target.files && e.target.files[0]; this.bkImport(f); e.target.value = ''; },

      /* ---------- 分析中心 ---------- */
      isAnalysis: s.page === 'analysis',
      anaTabs: [{ v: 'border', n: '榜線分析' }, { v: 'player', n: '玩家分析' }, { v: 'active', n: '活躍分析' }, { v: 'history', n: '生涯紀錄' }].map(t => Object.assign({}, t, seg(s.anaTab === t.v))),
      anaWide: !s.mobile, anaMinW: s.mobile ? '0' : '660px',
      wlCols: s.mobile ? '46px minmax(0,1fr) 96px' : '52px minmax(0,1fr) 110px 90px 92px 84px',
      // 手機四個分頁排 2×2 網格；桌機一橫排。膠囊圓角只在單排時用，
      // 換行時 999px 會讓第二排凸出去對不齊。
      anaTabDisp: s.mobile ? 'grid' : 'inline-flex',
      anaTabCols: s.mobile ? 'repeat(2,minmax(0,1fr))' : 'none',
      anaTabRad: s.mobile ? '17px' : '999px',
      anaTabBtnRad: s.mobile ? '13px' : '999px',
      anaSpdCols: s.mobile ? '72px repeat(3,minmax(0,1fr))' : '96px repeat(4,minmax(0,1fr))',
      anaFastCols: s.mobile ? '44px minmax(0,1fr) 78px' : '56px minmax(0,1fr) 98px 72px 84px',
      hisCols: s.mobile ? '52px minmax(0,1fr) 60px 72px' : '64px minmax(0,1fr) 74px 108px 78px',
      hisMinW: s.mobile ? '0' : '520px',
      // 沒綁定時「與我差距／我需時」兩欄整欄都是「—」：直接不輸出，表上方改放綁定入口
      anaCols: s.pid ? (s.mobile ? '68px minmax(0,1fr) 84px 76px' : '86px minmax(0,1fr) 100px 92px 106px 96px 78px') : (s.mobile ? '68px minmax(0,1fr) 92px' : '86px minmax(0,1fr) 100px 92px 120px'),
      anaHasPid: !!s.pid, anaNoPid: !s.pid, anaWidePid: !!s.pid && !s.mobile,
      anaIsBorder: s.anaTab === 'border', anaIsPlayer: s.anaTab === 'player', anaIsActive: s.anaTab === 'active', anaIsHistory: s.anaTab === 'history',
      anaQ: s.anaQ,
      ...(() => {
        // 只有分析頁用得到（ana* 全在 isAnalysis 之下）；以前每一頁、每次重繪都把 18 個段位 × 1,700 筆快照算一遍，佔掉 renderVals 的三分之二
        const B = s.page === 'analysis' ? this.borderAnalysis() : null;
        /* 資料還沒到：說明文字先放模型版的固定敘述、表格先撐住高度，資料到了內容換掉但版面不跳 */
        if (!B) return { anaReady: false, anaWait: true, anaBorderRows: [], anaTblMin: '70vh', anaMeta: '等待即時排名資料…', anaMethod: '預測來自回測過的模型：以台灣時刻、距結算時數與開跑時數的速率剖面推進度，再依進度集成 24h／6h 實測、歷史先驗與上一段位（小字為 P10～P90 區間）', anaBias: this.accBiasText(), anaHasMe: false, anaLeft: '—', anaFrac: '—', anaBMore: false };
        // 手機預設只列 T100~T5000(一般玩家關心的區間),T1萬以上收進「顯示全部段位」
        const anaFold = s.mobile && !s.anaMoreB;
        const ck = B.clock;
        const hm = h => h >= 24 ? (Math.floor(h / 24) + '天' + Math.round(h % 24) + '時') : (h >= 1 ? h.toFixed(1) + '時' : Math.round(h * 60) + '分');
        return {
          anaReady: true, anaWait: false, anaTblMin: '0',
          anaLeft: hm(ck.leftH), anaFrac: (ck.frac * 100).toFixed(1) + '%',
          anaMeta: '第 ' + ck.id + ' 期 · 已過 ' + (ck.frac * 100).toFixed(1) + '% · 剩 ' + hm(ck.leftH),
          anaMethod: (B.useModel
            ? ('預測來自回測過的模型：以台灣時刻、距結算時數與開跑時數的速率剖面推進度，再依進度集成 24h／6h 實測、歷史先驗與上一段位（' + B.snapN + ' 筆快照；小字為 P10～P90 區間）')
            : (B.rows.some(r => r.measured)
              ? ('模型參數尚未載入；已累積 ' + B.snapN + ' 筆快照，有實測速度的段位用實測推估')
              : ('模型參數尚未載入；快照 ' + B.snapN + ' 筆，尚不足以量出速度，先用線性推估')))
            + (B.ref ? ('。「史」為同型態活動（' + B.ref.type + '・' + B.ref.days + ' 天・' + B.ref.n + ' 期）的加權估計，'
                + '越近期權重越高（半衰期 6 期），只作對照不參與計算；預測低於近 8 期區間會標紅、高於標綠') : ''),
          // 拿 #175 回測過:兩種外推法都會低估終線,段位越前面低估越多。誠實寫出來,
          // 免得有人把預測值當成保證線。
          anaBias: (B.useModel ? this.accBiasText() : '外推法在末段普遍低估：以 #175 回測，活動走到六成之後，線性外推對 T5000 約低估 2～6%、T1000 約 10～13%、T100 約 14～22%，請把預測當下限看。'),
          ...(() => {
            const rk = +s.anaTier || 100;
            const c = this.histChart(ck.id, rk);
            // 收合時 chips 同步縮,但已選中的段位即使在 T1萬以上也要留著,不然選取狀態會憑空消失
            const chips = B.rows.filter(r => !anaFold || r.rank <= 5000 || r.rank === rk)
              .map(r => { const on = r.rank === rk; const st = chip(on, 'var(--cta)');
              return Object.assign({ v: String(r.rank), n: 'T' + this.n(r.rank), on: on ? 'true' : 'false' }, st, { fg: on ? '#fff' : 'var(--text)' }); });
            if (!c) return { anaChartOk: false, anaChartNo: true, anaTierChips: chips,
              anaChartTitle: 'T' + this.n(rk) + ' 榜線走勢', anaChartN: '尚無資料',
              anaChartW: 640, anaChartH: 190, anaChartLine: '', anaChartArea: '', anaChartTicks: [],
              anaChartFirst: '—', anaChartLast: '—', anaChartGain: '—',
              anaChartPct: '', anaChartAxis: '', anaChartGHi: 0, anaChartGLo: 0, anaChartGX1: 0, anaChartGX2: 0,
              anaChartMsg: '這一段還沒有足夠的時間軸資料（至少要 2 筆快照）。公用紀錄由伺服器每 30 分鐘寫一次，開著頁面也會自己累積。' };
            return {
              anaChartOk: true, anaChartNo: false, anaChartMsg: '', anaTierChips: chips,
              anaChartW: c.W, anaChartH: c.H, anaChartLine: c.line, anaChartArea: c.area,
              anaChartTicks: c.ticks, anaChartN: c.n + ' 筆 · 橫跨 ' + c.spanLabel,
              anaChartFirst: c.first, anaChartLast: c.last, anaChartGain: c.gain,
              anaChartPct: c.pct, anaChartAxis: c.axisNote, anaChartGHi: c.gHi, anaChartGLo: c.gLo, anaChartGX1: c.gX1, anaChartGX2: c.gX2,
              anaChartTitle: 'T' + this.n(rk) + ' 榜線走勢'
            };
          })(),
          anaHasMe: B.myScore != null,
          anaMyScore: B.myScore != null ? this.n(B.myScore) : '—',
          anaMySpeed: B.mySpeed != null ? this.short(B.mySpeed) + '/h' : '—',
          anaBMore: anaFold && B.rows.some(r => r.rank > 5000),
          anaBorderRows: (B.rankRows || []).concat(B.rows.filter(r => !anaFold || r.rank <= 5000)).map(r => ({
            rank: r.isRankLine ? ('第 ' + r.pos + ' 名') : ('T' + this.n(r.rank)),
            score: this.n(r.score),
            speed: r.measured ? ((r.speed >= 10000 ? this.short(r.speed) : (Math.round(r.speed / 100) / 100).toFixed(2) + 'W') + '/h') : '—',   // 整欄統一用 W（以前 1.08W/h 和 6,678/h 混在一起）
            src: r.method === 'model' ? '模型' : r.measured ? ('實測 ' + r.spanH.toFixed(1) + 'h') : '線性',
            srcBg: r.method === 'model' ? 'color-mix(in oklab,var(--cta) 18%,transparent)' : r.measured ? 'color-mix(in oklab,var(--accent) 16%,transparent)' : 'var(--card-2)',
            srcFg: r.method === 'model' ? 'var(--cta)' : r.measured ? 'var(--accent-deep)' : 'var(--text-3)',
            proj: this.short(r.proj),
            rng: r.lo != null ? (this.short(r.lo) + '～' + this.short(r.hi)) : '',
            // 歷史同型態中位數,純對照。預測明顯落在歷史區間外時把顏色點出來,
            // 提醒使用者這期偏冷/偏熱(或是預測本身有問題),但不去動預測值。
            ref: r.refMed == null ? '' : ('歷屆 ' + this.short(r.refMed)),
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
          .slice(0, 40).map(r => ({ uid: r.uid, n: '#' + r.rank + '　' + r.name,
            bg: this.sameUid(r.uid, uid) ? 'color-mix(in oklab,var(--accent) 15%,transparent)' : 'var(--card)',
            fg: this.sameUid(r.uid, uid) ? 'var(--accent-deep)' : 'var(--text)' }));
        const jpWait = this.SRV === 'jp' && uid && !((this._jpU || {})[String(uid)] || {}).at;
        if (!A) return { anaPlayerOk: false, anaPSeries: false, anaPNoSeries: false, anaPSeriesMsg: '', anaPlayerMsg: jpWait ? '讀取這位玩家的日服追蹤器紀錄…' : uid ? '這位玩家不在本期前 100 名內，暫時沒有可分析的節奏資料。' : '請在下方挑一位前百玩家，或在首頁綁定你的玩家 ID。', anaPickRows: opts, anaSpeedRows: [], anaInsights: [], anaBorderGap: [] };
        const hm = h => h >= 24 ? (Math.floor(h / 24) + '天' + Math.round(h % 24) + '時') : (h >= 1 ? h.toFixed(1) + '時' : Math.round(h * 60) + '分');
        const row = (l, st, sp) => ({ l, cnt: st.count != null ? this.n(st.count) + ' 回' : '—',
          score: st.score != null ? this.short(st.score) : '—',
          avg: st.average != null ? this.n(Math.round(st.average)) : '—',
          speed: sp != null ? this.short(sp) + '/h' : '—' });
        const momTxt = A.mom == null ? '—' : A.mom >= 1.15 ? '加速中' : A.mom <= 0.85 ? '降速中' : '穩定';
        const momFg = A.mom == null ? 'var(--text-3)' : A.mom >= 1.15 ? 'var(--ok)' : A.mom <= 0.85 ? 'var(--bad)' : 'var(--text-2)';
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
              anaPHasScore: !!S.score,
              anaPScoreGain: S.score ? S.score.gain : '—',
              ...g(S.rank, 'anaPRk'), ...g(S.score, 'anaPSc')
            };
          })(),
          anaPName: A.me.name, anaPRank: '#' + A.me.rank, anaPScore: this.n(A.me.score),
          anaPLast: A.me.lastScore != null ? this.n(A.me.lastScore) : '—',
          anaSpeedRows: [row('近 1 小時', A.h1, A.s1), row('近 3 小時', A.h3, A.s3), row('近 24 小時', A.h24, A.s24)],
          anaInsights: [
            { l: '動能（1h ÷ 24h）', v: A.mom == null ? '—' : (A.mom.toFixed(2) + '×　' + momTxt), fg: momFg },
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
            if (ahead.length || !bs.length) return { anaBorderGapTitle: '與各段榜線的距離', anaBorderGap: bs.map(t => cell('T' + this.n(t.rank), t.score)) };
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
          s1: this.short(x.s1) + '/h', s24: this.short(x.s24) + '/h',
          ratio: (x.s1 / x.s24).toFixed(2) + '×', seen: ago(x.r) });
        return {
          anaActiveOk: true,
          anaActRows: J ? [   // 日服追蹤器只給近 1 小時的分數成長：在線與場數看不到，改用時速
            { l: '近 1 小時有在跑', v: V.grinding.length + ' / ' + V.list.length, sub: '近 1 小時分數有成長' },
            { l: '休息中', v: V.idle.length + ' / ' + V.list.length, sub: '近 1 小時分數沒動' },
            { l: '前百平均時速', v: this.short(V.grinding.length ? V.score1h / V.grinding.length : 0) + '/h', sub: '只算在跑的人' },
            { l: '前百近 1 小時總得分', v: this.short(V.score1h), sub: '整體熱度' }
          ] : [
            { l: '此刻在線', v: V.online.length + ' / 100', sub: '15 分鐘內有成績' },
            { l: '近 1 小時有周回', v: V.grinding.length + ' / 100', sub: '實際在跑的人數' },
            { l: '休息中', v: V.idle.length + ' / 100', sub: '逾 1 小時沒動' },
            { l: '前百近 1 小時總周回', v: this.n(V.rounds1h) + ' 回', sub: '整體熱度' }
          ],
          anaSurgeSub: J ? '近 1 小時比自己的本期平均時速快 1.2 倍以上' : '近 1 小時打了 10 回以上、且比自己的日均快 1.2 倍',
          anaCoolSub: J ? '近 1 小時掉到本期平均時速的一半以下' : '近 1 小時掉到日均的一半以下',
          anaFastSub: J ? '依近 1 小時時速排序（日服追蹤器沒有場數與最後上線時間，點進玩家分析看單人逐場紀錄）' : '依近 1 小時時速排序',
          anaSurge: V.surging.slice(0, 8).map(line),
          anaCool: V.cooling.slice(0, 8).map(line),
          anaFast: V.fastest.slice(0, 10).map(r => ({ rank: '#' + r.rank, name: r.name,
            s1: this.short(V.sp(r, 'h1')) + '/h', cnt: J ? '—' : V.cnt1(r) + ' 回', seen: ago(r) })),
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
          hisSpanChips: spanChips, hisSpanNote: spanNote, hisOnly: s.hisOnly,
          hisMsg: s.hisLoad ? (s.hisProg || '查詢中…') : (s.hisErr || '輸入玩家 ID 或從前百挑一位，會逐期掃描過去的前百名單。'),
          hisBusy: s.hisLoad, hisInput: s.hisInput, hisErrOn: !!s.hisErr, hisEmpty: false };
        const best = rows.length ? Math.min(...rows.map(r => r.rank)) : null;
        const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.rank, 0) / rows.length) : null;
        const bestS = rows.length ? Math.max(...rows.map(r => r.score)) : null;
        return {
          hisOk: true, hisPickRows: opts, hisBusy: false, hisInput: s.hisInput, hisErrOn: false,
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

      /* ---------- 收集率 ---------- */
      isRate: s.page === 'rate',
      rateBusy: s.rateLoad, rateHasErr: !!s.rateErr, rateErrMsg: s.rateErr,
      rq: s.rq, rCode: s.rCode, rMsg: s.rMsg, rHasMsg: !!s.rMsg,
      rMissOn: s.rMiss,
      rMissChip: (() => { const st = chip(s.rMiss, 'var(--cta)'); return Object.assign({}, st, { fg: s.rMiss ? '#fff' : 'var(--text)' }); })(),
      // 手機:三排篩選 chips 收進「篩選」鈕(有套用中的條件時鈕會亮並顯示數量),統計明細也收合
      rateFilBtn: s.mobile, rateFilShow: !s.mobile || s.rateFilOpen,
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
          rateTotalLabel: this.n(all.have) + ' / ' + this.n(all.n) + ' 張',
          rateUnitRows: this.UNIT_OF.map(u => {
            const g = stat.byU[u] || { n: 0, have: 0 }, q = this.pct(g.have, g.n);
            return { k: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c || 'var(--accent)',
                     pct: q.toFixed(1) + '%', bar: q.toFixed(1) + '%', label: g.have + '/' + g.n };
          }),
          rateRarRows: this.RARITY.map(([code, label]) => {
            const g = stat.byR[code] || { n: 0, have: 0 }, q = this.pct(g.have, g.n);
            return { k: String(code), n: label, pct: q.toFixed(1) + '%', bar: q.toFixed(1) + '%', label: g.have + '/' + g.n };
          }),
          rateUnitChips: [{ v: 'all', n: '全部', c: null }].concat(this.UNIT_OF.map(u => ({ v: u, n: (this.UNITS[u] || {}).n || u, c: (this.UNITS[u] || {}).c })))
            .map(x => { const on = s.ru === x.v, st = chip(on, x.c); return Object.assign({}, x, st, { fg: on ? (x.c ? (this.UNITS[x.v] || {}).t || '#fff' : '#fff') : 'var(--text)' }); }),
          rateRarChips: [{ v: 'all', n: '全部' }].concat(this.RARITY.map(([code, label]) => ({ v: String(code), n: label })))
            .map(x => { const on = s.rr === x.v, st = chip(on, 'var(--cta)'); return Object.assign({}, x, st, { fg: on ? '#fff' : 'var(--text)' }); }),
          rateSupChips: [{ v: 'all', n: '全部' }].concat(this.SUPPLYN.map((nm, i) => ({ v: String(i), n: nm })))
            .map(x => { const on = s.rSup === x.v, st = chip(on, 'var(--cta)'); return Object.assign({}, x, st, { fg: on ? '#fff' : 'var(--text)' }); }),
          rateCount: rows.length ? ('符合 ' + this.n(rows.length) + ' 張（已持有 ' + rows.filter(c => own.has(c[0])).length + '）')
                                 : (s.rateLoad ? '載入中…' : '沒有符合的卡片'),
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
              bd: has ? 'var(--accent)' : 'var(--border)',
              mark: has ? '✓' : '',
              markBg: has ? 'var(--accent)' : 'transparent',
              markFg: has ? '#fff' : 'transparent'
            };
          })
        };
      })(),
      // 已綁定玩家時可自動帶入的資料（樂曲達成、角色等級）
      rateHasPlayer: !!s.pid,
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
        chip(s.colTab === t.v, 'var(--cta)'), { fg: s.colTab === t.v ? '#fff' : 'var(--text)' })),
      colIsStamp: s.colTab === 'stamp', colIsHonor: s.colTab === 'honor', colIsFrame: s.colTab === 'frame', colIsShop: s.colTab === 'shop',
      colBusy: s.colLoad, colErrMsg: s.colErr, colHasErr: !!s.colErr, cq: s.cq,
      colCount: (() => { const r = this.colFiltered(); return r.length ? ('共 ' + this.n(r.length) + ' 個' + ({ stamp: '貼圖', honor: '稱號', frame: '邊框', shop: '商店' }[s.colTab] || '')) : (s.colLoad ? '載入中…' : '沒有符合的項目'); })(),
      colRows: (() => {
        const all = this.colFiltered(), per = 60, tp = Math.max(1, Math.ceil(all.length / per)), cp = Math.min(s.cp, tp);
        const RL = { low: '普通', middle: '罕見', high: '稀有', highest: '最高' };
        return all.slice((cp - 1) * per, cp * per).map(x => Object.assign({}, x, {
          img: s.colTab === 'stamp' ? (this.ASSET + '/stamp/' + x.abn + '/' + x.abn + '.webp')
                                    : (this.ASSET + '/honor/' + x.abn + '/degree_main.webp'),
          accent: x.cid ? (this.CHARA_COLOR[x.cid] || 'var(--border)') : ((x.cids || [])[0] ? (this.CHARA_COLOR[x.cids[0]] || 'var(--border)') : 'var(--border)'),
          yearLabel: x.year ? x.year + ' 年' : '',
          // 同名稱號常有多個稀有度階級，副標顯示稀有度＋等級數才分得出來
          sub: (RL[x.rarity] || x.rarity || '') + (x.lvCount > 1 ? ' · ' + x.lvCount + ' 級' : '')
             + ((x.group && x.group !== x.name) ? ' · ' + x.group : '')
        }));
      })(),
      colEmpty: !s.colLoad && this.colFiltered().length === 0,
      colPageLabel: (() => { const t = Math.max(1, Math.ceil(this.colFiltered().length / 60)); return Math.min(s.cp, t) + ' / ' + t; })(),
      colPickOpen: !!s.colPick,
      colPickData: s.colPick ? Object.assign({}, s.colPick, {
        img: s.colPick.kind === 'stamp' ? (this.ASSET + '/stamp/' + s.colPick.abn + '/' + s.colPick.abn + '.webp')
                                        : (this.ASSET + '/honor/' + s.colPick.abn + '/degree_main.webp'),
        rarityLabel: { low: '普通', middle: '罕見', high: '稀有', highest: '最高' }[s.colPick.rarity] || (s.colPick.rarity || '—')
      }) : null,
      logoMat: s.skin ? './icons/icon-' + s.skin + '.svg' : this.ASSET + '/thumbnail/material/material' + this._mat().id + '.webp',
      logoMatName: s.skin ? 'SEKAI 資源中心' : this._mat().n,
      themeLabel: { light: '淺色', dark: '深色', auto: '跟隨系統' }[s.theme] || '跟隨系統',
      /* 設定頁 */
      isSettings: s.page === 'settings',
      setToc: [['set-game', '遊戲與資料'], ['set-look', '外觀'], ['set-layout', '版面'], ['set-data', '資料與說明']].map(([id, n]) => ({ id, n })),
      themeChips: [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']].map(([v, n]) => { const on = (s.theme || 'auto') === v;
        return { v, n, on: on ? 'true' : 'false', bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' }; }),
      setAccountBtn: s.me ? '前往我的帳號 →' : '登入 →',
      contribBtn: this._contribOn() ? '已開啟（點一下關閉）' : '已關閉（點一下開啟）',
      teleBtn: (() => { try { if (localStorage.getItem('sekai-tele') === '0') return '已關閉（點一下開啟）'; } catch (e) {} return (navigator.doNotTrack === '1' || navigator.globalPrivacyControl) ? '瀏覽器已要求不要追蹤，不會送' : '開啟中（點一下關閉）'; })(),
      themeTitle: (() => { const T = { light: '淺色', dark: '深色', auto: '跟隨系統' }, cur = T[s.theme] ? s.theme : 'auto'; return '主題：目前' + T[cur] + '，按一下切到' + T[{ light: 'dark', dark: 'auto', auto: 'light' }[cur]]; })(),
      themeIsLight: s.theme === 'light', themeIsDark: s.theme === 'dark', themeIsAuto: s.theme === 'auto',
      unitChips: [{ v: '', n: '不指定', c: 'var(--text-3)' }].concat(this.UNIT_OF.map(u => ({ v: u, n: this.UNITS[u].n, c: this.UNITS[u].c }))).map(x => Object.assign({}, x, (s.unit || '') === x.v ? { bg: 'var(--ink-grad)', fg: '#fff', bd: 'transparent' } : { bg: 'var(--card)', fg: 'var(--text-2)', bd: 'var(--border)' })),
      toneChips: this.SKINS.map(x => ({ v: x.v, n: x.n, c: x.c,
        bd: s.tone === x.v ? x.c : 'var(--border)',
        bg: s.tone === x.v ? 'color-mix(in oklab,' + x.c + ' 16%,transparent)' : 'var(--card)',
        fg: s.tone === x.v ? 'var(--accent-deep)' : 'var(--text-2)',
        ring: s.tone === x.v ? '0 0 0 2px color-mix(in oklab,' + x.c + ' 45%,transparent)' : 'none' })),
      skinIsLit: s.skin === 'literary', skinIsStage: s.skin === 'stage',
      skinSekaiOn: !!this.SKIN_SEKAI[s.skin], skinSekaiNote: this.SKIN_NOTE[s.skin] || '',
      skinDesc: (this.SKIN_VERS.find(x => x.v === (s.skin || '')) || this.SKIN_VERS[0]).d,
      ...(() => {
        const all = this.SKIN_VERS.map(x => {
          const on = (s.skin || '') === x.v, u = this.UNITS[this.SKIN_SEKAI[x.v]];
          return { v: x.v, n: x.n, d: x.d, key: x.v || 'classic', on: on ? 'true' : 'false', mark: on ? '✓ 使用中' : '', dot: u ? u.c : 'transparent',
            bd: on ? 'var(--accent)' : 'var(--border)', ring: on ? '0 0 0 3px color-mix(in oklab,var(--accent) 22%,transparent)' : 'none' };
        });
        return { skinChips: all, skinChipsBase: all.filter(x => !this.SKIN_SEKAI[x.v]), skinChipsSekai: all.filter(x => this.SKIN_SEKAI[x.v]) };
      })(),
      vmChips: [{ v: '', n: '經典', c: 'var(--text-3)' }].concat(this.VMODES).map(x => ({ v: x.v, n: x.n, c: x.c,
        bd: (s.vmode || '') === x.v ? x.c : 'var(--border)',
        bg: (s.vmode || '') === x.v ? 'color-mix(in oklab,' + x.c + ' 16%,transparent)' : 'var(--card)',
        fg: (s.vmode || '') === x.v ? 'var(--accent-deep)' : 'var(--text-2)',
        ring: (s.vmode || '') === x.v ? '0 0 0 2px color-mix(in oklab,' + x.c + ' 45%,transparent)' : 'none' })),
      pageTitle: P[0], pageSub: P[1], betaOn: !!this.BETA[s.page], betaNote: this.BETA[s.page] || '',
      stageHeadOn: s.page !== 'home',
      ...(() => { const hub = { hubEvent: 1, hubDb: 2, hubTool: 3, hubMe: 4, hubCom: 4 }[s.page]; const gi = hub != null ? hub : this.NAV_SECTIONS.findIndex(([, fams]) => fams.some(f => f[0] === navCur)); const flat = [].concat(...this.NAV_SECTIONS.map(([, fams]) => fams.map(f => f[0]))), ni = flat.indexOf(navCur); return { stageAct: gi >= 0 ? 'Act ' + ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'][gi] : 'Encore', stageGroup: gi >= 0 ? this.NAV_SECTIONS[gi][0] : 'SEKAI', pageNo: String(ni >= 0 ? ni + 1 : Math.max(gi + 1, 0)).padStart(2, '0') }; })(),
      pageDate: (() => { const d = new Date(); return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0'); })(),
      stagePath: '/ ' + String(s.page || 'home').replace(/[A-Z]/g, c => '-' + c.toLowerCase()).toUpperCase(),
      subTabs, hasSubTabs: subTabs.length > 1, navExtra, ...(this.discView ? this.discView(s) : this.DISC0),
      ...(() => { const on = this._surveyOn(s); return on ? { surveyOn: true, rolesOn: false, spotOn: false } : { surveyOn: false }; })(),   // 問卷卡在的時候聚光燈也先收起來，活動主視覺才不會被擠到第二屏   // 問卷還沒做：首頁先放問卷卡，角色選擇收起來（問卷裡就有）
      navGroups, dockItems, dockI: String(Math.max(0, dockIdx)), dockOn: dockIdx >= 0 ? '1' : '0', sheetOpen: s.sheet, cmdkOpen: s.cmdk, detailOpen: !!s.detail, detailData, deckOpen: !!s.deckPid, deckIsJp: this.SRV === 'jp', deckIsTw: this.SRV !== 'jp', deckJp: this.deckJpView(s), deckTitle: (String(s.deckPid||'')===String(s.pid||'') ? '我的編組' : '玩家編組') + ' · 自動計算加成', deckSrc: s.deckPid ? './index.html?embed=deck&pid=' + s.deckPid : '', gachaOpen: !!s.gachaGid, gachaInfo: this.gachaInfoView(),
      playerOn: s.playerOn, playerCur: s.playerCur || '播放中', playerIcon: s.playAbn ? '⏸' : '▶',
      playIconPath: s.playAbn ? 'M6 5h4v14H6z M14 5h4v14h-4z' : 'M8 5v14l11-7z',
      playerMin: s.playerMin, playerExpanded: !s.playerMin, playerPlaying: !!s.playAbn,
      playerBottom: s.mobile ? 'calc(72px + env(safe-area-inset-bottom,0px))' : '22px',
      playerSpin: s.playAbn ? 'spin 10s linear infinite' : 'none',
      vpVBg: s.vocalPref === 'virtual' ? 'var(--cta)' : 'transparent', vpVFg: s.vocalPref === 'virtual' ? '#fff' : 'var(--text-2)',
      vpSBg: s.vocalPref === 'sekai' ? 'var(--cta)' : 'transparent', vpSFg: s.vocalPref === 'sekai' ? '#fff' : 'var(--text-2)',
      vocalNote: this._cur ? (s.vocalPref === 'sekai' && !this._cur.abnS ? '此曲無世界 ver' : (s.vocalPref === 'virtual' && !this._cur.abnV && this._cur.abnS ? '此曲僅世界 ver' : '')) : '',
      playerJktUrl: s.playerJkt ? (/^(https?:|data:)/.test(s.playerJkt) ? s.playerJkt : 'https://storage.sekai.best/sekai-jp-assets/music/jacket/' + s.playerJkt + '/' + s.playerJkt + '.webp') : '',   // 原聲帶的封面直接是網址
      playerHasQueue: !!(this._queue && this._queue.length),
      playerSub: (this._queue && this._queue.length) ? ('播放清單 ' + ((this._qIdx || 0) + 1) + '／' + this._queue.length + (s.plFull ? ' · 完整播放' : ' · 試聽片段')) : (s.plFull ? '單曲 · 完整播放' : '單曲 · 試聽片段'),
      ...(() => {
        const q = this._queue || [], qi = this._qIdx || 0;
        const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
        const chip = on => ({ bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)' });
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
      playerUnitChips: [{ u: 'all', n: '全曲', c: 'var(--accent)', t: '#fff' }].concat(Object.keys(this.UNITS).map(k => ({ u: k, n: this.UNITS[k].n, c: this.UNITS[k].c, t: this.UNITS[k].t }))).map(o => ({ u: o.u, n: o.n, bg: s.su === o.u ? o.c : 'var(--card-2)', fg: s.su === o.u ? (o.t || '#fff') : 'var(--text-2)', bd: s.su === o.u ? o.c : 'var(--border)' })),
      songOpen: !!s.songId,
      ...this.favOut('song', 'song', s.songId || null, (((s.songs || []).find(y => y.id === s.songId) || {}).title), 'songs', s.songId ? { songId: s.songId } : null),
      ...this.favOut('gacha', 'gacha', s.gachaGid || null, (((s.gachas || []).find(g => String(g.id) === String(s.gachaGid)) || {}).n), 'gacha', s.gachaGid ? { gachaGid: s.gachaGid } : null),
      songDetailData: (() => {
        if (!s.songId) return null;
        const x = (s.songs || []).find(y => y.id === s.songId); if (!x) return null;
        const ASSET = 'https://storage.sekai.best/sekai-jp-assets';
        const DF = [['easy', 'EASY', '#43c93f'], ['normal', 'NORMAL', '#4599e8'], ['hard', 'HARD', '#f0a020'], ['expert', 'EXPERT', '#f45c9a'], ['master', 'MASTER', '#a24df0'], ['append', 'APPEND', '#ee4499']];
        // 創作者、發行日、MV 與演唱版本（data/song-meta.js 載到了才有）
        const credits = (() => {
            const m = s.songMeta && s.songMeta[x.id]; if (!m) return [];
            const MV = { 3: '3D MV', 2: '2D MV', 1: '靜態圖 MV' };
            const ver = [m[10] ? '虛擬歌手 ver.' : '', m[11] ? 'SEKAI ver.' : ''].filter(Boolean).join('、');
            return [['作詞', m[4]], ['作曲', m[3]], ['編曲', m[5]], ['創作者', m[9] && m[9] !== m[3] ? m[9] : ''], ['發行日', m[2] ? m[2].replace(/-/g, '/') : ''],
              ['MV', MV[m[7]] || ''], ['演唱版本', ver], ['分類', [/w/.test(m[6] || '') ? '書き下ろし（為遊戲寫的新曲）' : '', /f/.test(m[6] || '') ? '有完整版' : ''].filter(Boolean).join('、')]]
              .filter(r => r[1] && r[1] !== '-').map(([l, v]) => ({ l, v }));
          })();
        return {
          id: x.id, title: x.title, composer: x.composer || '—', abn: this.songAbn(x),
          jpTag: !!x.jp,
          jacket: x.jkt ? (ASSET + '/music/jacket/' + x.jkt + '/' + x.jkt + '.webp') : '',
          units: x.units.map(u => ({ n: this.UNITS[u] ? this.UNITS[u].n : u, c: this.UNITS[u] ? this.UNITS[u].c : 'var(--ot-bg)', t: this.UNITS[u] ? this.UNITS[u].t : 'var(--ot-fg)' })),
          bpm: (() => { const b = s.songBpm && s.songBpm[x.id]; if (!b) return ''; const t = b[0] ? (b[1] === b[2] ? 'BPM ' + b[0] : 'BPM ' + b[1] + '–' + b[2] + '（主要 ' + b[0] + '）') : ''; const l = b[3] ? '歌長 ' + Math.floor(b[3] / 60) + ':' + String(b[3] % 60).padStart(2, '0') : ''; return [t, l].filter(Boolean).join(' · '); })(),
          credits, hasCredits: credits.length > 0,
          related: [{ n: '虛擬 Live 場次', p: 'lives', patch: { dbq: x.title, liveType: '', liveStat: '' }, patchJson: JSON.stringify({ dbq: x.title, liveType: '', liveStat: '' }) }, { n: 'B30 產生器', p: 'b30', patch: {}, patchJson: '{}' }],
          diffs: DF.filter(([k]) => x.lv[k]).map(([k, n, c]) => ({ n, c, fg: this.fgOn(c), lv: x.lv[k], notes: (x.nt && x.nt[k]) ? this.n(x.nt[k]) + ' notes' : '', cst: (s.consts && s.consts[x.id + ':' + k] != null) ? '定數 ' + (+s.consts[x.id + ':' + k]).toFixed(1) : '' }))
        };
      })(),
      twoCol: s.mobile ? '1fr' : '1fr 1fr',
      ...(() => {
        const ids = this.HOME_BLOCKS.map(b => b[0]);
        const ord = this.layoutApply(ids, 'home'), hid = this.layoutOf('home').hidden;
        // 「現在該做什麼」是後來加的：舊的自訂順序沒有它時，放在活動卡正下方，不要掉到最尾巴
        if (!this.layoutOf('home').order.includes('phase')) { const i = ord.indexOf('phase'); if (i >= 0) { ord.splice(i, 1); ord.splice(ord.indexOf('hero') + 1, 0, 'phase'); } }
        // 「摸魚表」入口也是後來加的：舊的自訂順序沒有它時，放在「今日摘要」下面（推廣卡別排在當期資訊前面）
        if (!this.layoutOf('home').order.includes('moyu')) { const i = ord.indexOf('moyu'); if (i >= 0) { ord.splice(i, 1); ord.splice(ord.indexOf('digest') + 1, 0, 'moyu'); } }
        const homeOrd = {}, homeShow = {};
        ids.forEach(id => { homeOrd[id] = ord.indexOf(id); homeShow[id] = hid.indexOf(id) < 0; });
        // 手機預設不放 480px 高的跑榜小窗；使用者在自訂首頁按「顯示」才記進 mobileShow
        if (s.mobile && !(((s.layout || {}).home || {}).mobileShow || []).includes('studio')) homeShow.studio = false;
        const nameOf = {}; this.HOME_BLOCKS.forEach(([id, n]) => { nameOf[id] = n; });
        const navAll = []; navSpec.filter(g => !/^常用/.test(g[0])).forEach(([label, items]) => items.forEach(([id, name]) => navAll.push({ id, name, group: label })));
        const navOrd = this.layoutApply(navAll.map(x => x.id), 'nav'), navHid = this.layoutOf('nav').hidden;
        const navById = {}; navAll.forEach(x => { navById[x.id] = x; });
        const row = (id, name, group, hidden, fixed) => ({ id, name, group: group || '', fg: hidden ? 'var(--text-3)' : 'var(--text)',
          btn: fixed ? '固定' : (hidden ? '已隱藏' : '顯示中') });
        const STAT_NAMES = [['rank', '本期名次'], ['score', '活動P·累計'], ['last', '活動P·上局'], ['speed', '時速·近1h'], ['r1h', '周回·近1h'], ['r24h', '周回·近24h'], ['avg', '場均·近1h'], ['power', '總綜合力']];
        const statHid = this.layoutOf('stats').hidden, quickOn = new Set(this.quickShown());
        const chip = on => ({ bg: on ? 'var(--cta)' : 'var(--card-2)', fg: on ? '#fff' : 'var(--text-2)', bd: on ? 'var(--cta)' : 'var(--border)' });
        const fresh = this.newLog(), g = s.guide, gs = g ? this.GUIDE[g.step] : null;
        return {
          homeOrd, homeShow,
          /* 通知膠囊 */
          noticeOpen: s.page === 'home' && fresh.length > 0,
          noticeCount: fresh.length > 9 ? '9+' : fresh.length, noticeTitle: fresh.length ? fresh[0].t : '', noticeDate: fresh.length ? fresh[0].d : '',
          noticeMore: fresh.length > 1 ? '＋' + (fresh.length - 1) + ' 項' : '',
          /* 自訂首頁面板 */
          homeCfgOpen: !!s.homeCfg,
          /* 以前第三個分頁「資料設定」放的是全站設定（ID、主題、顯示版本、備份），已經搬到獨立的「設定」頁 */
          cfgTabs: [['layout', '版面'], ['info', '資訊顯示']].map(([v, n]) => Object.assign({ v, n }, chip((s.homeCfgTab || 'layout') === v))),
          cfgIsLayout: (s.homeCfgTab || 'layout') !== 'info', cfgIsInfo: s.homeCfgTab === 'info',
          statChips: STAT_NAMES.map(([k, n]) => Object.assign({ v: k, n }, chip(!statHid.includes(k)))),
          quickChips: this.quickAll().map(id => Object.assign({ v: id, n: (this.PAGES[id] || [id])[0] }, chip(quickOn.has(id)))),
          quickOnCount: quickOn.size,
          /* 功能引導 */
          guideOpen: !!g, guideTitle: gs ? gs.t : '', guideBody: gs ? gs.b : '', guideKey: gs ? gs.k : '', guideHasKey: !!(gs && gs.k),
          guideStepLabel: g ? (g.step + 1) + ' / ' + this.GUIDE.length : '',
          guideDots: this.GUIDE.map((_, i) => ({ bg: g && i === g.step ? 'var(--accent)' : 'var(--border-2)', w: g && i === g.step ? '22px' : '8px' })),
          guideIsFirst: !!g && g.step === 0, guideIsLast: !!g && g.step === this.GUIDE.length - 1,
          guidePrevOpacity: g && g.step === 0 ? '.35' : '1',
          guideNextLabel: g && g.step === this.GUIDE.length - 1 ? '開始使用' : '下一步 →',
          guideHideChecked: !!s.guideHide,
          guideIsPick: !!(gs && gs.pick === 'skin'),
          /* 自訂首頁面板：首列不能再上移、末列不能再下移；顯示切換改成開關（role=switch），手機預設隱藏的跑榜小窗附一句原因 */
          layoutHomeRows: ord.map((id, i) => Object.assign(row(id, nameOf[id], '', !homeShow[id], false), { first: i === 0, last: i === ord.length - 1, on: homeShow[id] ? 'true' : 'false',
            swLabel: '顯示「' + nameOf[id] + '」', note: id === 'studio' ? '手機預設隱藏（較耗流量）' : '' })),
          layoutNavRows: navOrd.map(id => navById[id]).filter(Boolean)
            .map(x => row(x.id, x.name, x.group, navHid.indexOf(x.id) >= 0, x.id === 'home' || x.id === 'account')),
        };
      })(),
      threeCol: s.mobile ? '1fr' : 'repeat(3,1fr)',
      calcCols: s.mobile ? '1fr' : '320px 1fr',
      gachaCols: s.mobile ? '1fr' : '108px minmax(0,1.5fr) 92px minmax(0,1fr) minmax(0,.9fr)',
      songCols: s.mobile ? '1fr' : '58px minmax(0,1.6fr) minmax(0,1fr) 150px',
      rankCols: s.page === 'rank' && s.rankTab === 'border' ? (s.mobile ? '64px minmax(0,1fr) 84px' : '84px minmax(0,1fr) 140px') : s.mobile ? '38px minmax(0,1fr) 72px 56px' : '58px minmax(0,1fr) 122px 96px 92px 104px',   // 手機：名字欄實測只剩兩三個字，其餘欄能縮就縮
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
      liveRange: startMs && endMs ? this.md(new Date(startMs)) + ' – ' + this.md(new Date(endMs)) : '—',
      liveCountdown: (startMs && now < startMs) ? this.dur(startMs - now) : (endMs && now >= endMs) ? hhmm(endMs) : (endMs ? this.dur(endMs - now) : '—'),
      liveCdLabel: (startMs && now < startMs) ? '距開始' : (endMs && now >= endMs) ? '結算時間' : '剩餘時間',
      phaseOn: !!phase, phaseHold: !phase && !!s.liveLoad, phaseLabel: phase ? phase.label : '', phaseTone: phase ? phase.tone : 'var(--accent)', phaseFg: phase ? this.fgOn(phase.tone) : '#fff', phaseTitle: phase ? phase.title : '', phaseTip: phase ? phase.tip : '', phaseActs: phase ? phase.acts : [],
      liveUrgent: !!(endMs && endMs > now && endMs - now < 86400000), liveCdColor: (endMs && endMs > now && endMs - now < 86400000) ? '#ffb4c2' : '#fff',
      liveProgress: (prog * 100).toFixed(1) + '%',
      liveAnnounce: annLabel, liveHasAnnounce: !!annLabel,
      liveProgressLabel: startMs && endMs ? '已過 ' + Math.round(prog * 100) + '%' : '',
      liveLogo: (ev.id != null && s.evArt[ev.id]) ? (this.ASSET + '/event/' + s.evArt[ev.id] + '/logo/logo.webp') : '',
      // World Link 活動沒有去背角色圖(官方 screen/character 不存在,會破圖),
      // 改用該期的團體宣傳圖 screen/bg。
      liveChar: (ev.id != null && s.evArt[ev.id])
        ? (this.ASSET + '/event/' + s.evArt[ev.id] + ((s.evType || {})[ev.id] === 'world_bloom' ? '/screen/bg.webp' : '/screen/character.webp'))
        : '',
      // cover 滿版裁切;WL 的 bg 是橫式主視覺,焦點在中央
      liveCharFit: 'cover',
      liveCharPos: ((s.evType || {})[ev.id] === 'world_bloom') ? 'center 30%' : 'center 12%',
      hasLiveArt: !!(ev.id != null && s.evArt[ev.id]),
      liveArtHold: !(ev.id != null && s.evArt[ev.id]) && (!!s.liveLoad || (ev.id != null && !Object.keys(s.evArt || {}).length && !!this._evArtLoading)),
      planHint: s.pid ? this.planHintText() : '',
      hasPlayer: !!s.pid, noPlayer: !s.pid, pidInput: s.pidInput, playerErr: s.pErr,
      playerId: s.pid, playerName: pd.name || ('玩家 ' + s.pid), playerInitial: (pd.name || 'P').slice(0, 1), playerChipLabel: '我的排名：' + (pd.name || ('玩家 ' + s.pid)),
      playerRankLabel: pd.rank ? 'Rank ' + pd.rank : '資料同步中',
      playerStats: [
        { k: 'rank', l: '本期名次', v: pd.myRank ? '#' + pd.myRank : '未進前100' },
        { k: 'score', l: '活動P·累計', v: pd.myScore != null ? this.short(pd.myScore) : '—' },
        { k: 'last', l: '活動P·上局', v: pd.myLastScore != null ? this.n(pd.myLastScore) : '—' },
        { k: 'speed', l: '時速·近1h', v: pd.mySpeed != null ? this.short(pd.mySpeed) + '/h' : '—' },
        { k: 'r1h', l: '周回·近1h', v: pd.myRounds1h != null ? pd.myRounds1h + ' 回' : '—' },
        { k: 'r24h', l: '周回·近24h', v: pd.myRounds24h != null ? this.n(pd.myRounds24h) + ' 回' : '—' },
        { k: 'avg', l: '場均·近1h', v: pd.myAvg1h != null ? this.short(pd.myAvg1h) : '—' },
        { k: 'power', l: '總綜合力', v: pd.power != null ? this.short(pd.power) : '—' }
      ].filter(x => !this.layoutOf('stats').hidden.includes(x.k)),
      homeIsWL: this.isWL(),
      homeBoardIsMain: (s.homeBoard || 'main') !== 'wl',
      homeBoardIsWl: s.homeBoard === 'wl' && this.isWL(),
      homeBoardChips: [
        { v: 'main', n: '主榜', on: (s.homeBoard || 'main') !== 'wl' },
        { v: 'wl', n: 'WL 個榜', on: s.homeBoard === 'wl' }
      ].map(c => ({ v: c.v, n: c.n,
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
            { l: '本章名次', v: me ? '#' + me.rank : '未進前100' },
            { l: '本章P·累計', v: me && me.score != null ? this.short(me.score) : '—' },
            { l: '本章P·上局', v: me && me.lastScore != null ? this.n(me.lastScore) : '—' },
            { l: '時速·近1h', v: me && me.speed1h != null ? this.short(me.speed1h) + '/h' : '—' },
            { l: '周回·近1h', v: cnt('h1') != null ? cnt('h1') + ' 回' : '—' },
            { l: '周回·近24h', v: cnt('h24') != null ? this.n(cnt('h24')) + ' 回' : '—' },
            { l: '場均·近1h', v: avg('h1') != null ? this.short(avg('h1')) : '—' },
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
        ['vs', 'VIRTUAL SINGER', 'バーチャル・シンガー'],
        ['ln', 'Leo/need', 'レオニード'],
        ['mmj', 'MORE MORE JUMP!', 'モアモアジャンプ'],
        ['vbs', 'Vivid BAD SQUAD', 'ビビッドバッドスクワッド'],
        ['wxs', 'ワンダーランズ×ショウタイム', 'ワンダショ'],
        ['n25', '25時、ナイトコードで。', 'ニーゴ']
      ].map(([v, n, jp]) => ({
        v, n, jp, c: this.UNITS[v] ? this.UNITS[v].c : 'var(--accent)', tc: this.UNITS[v] ? this.txt(this.UNITS[v].c) : 'var(--accent-deep)',
        count: (s.gachas || []).filter(g => this.unitOf(g.u) === v).length
      })),
      quickLinks: (() => {
        const dot = {}; navSpec.forEach(([, items]) => items.forEach(([id, , c]) => { dot[id] = c; }));
        return this.quickShown().map(id => ({ id, name: (this.PAGES[id] || [id])[0], sub: this.QUICK_SUB[id] || String((this.PAGES[id] || ['', ''])[1]).split(/[：:，,（(]/)[0].slice(0, 16), dot: dot[id] || 'var(--accent)' }));
      })(),

      /* 日曆 */
      calTitle: s.calY + ' 年 ' + (s.calM + 1) + ' 月',
      ...(() => {   // 日曆只有日曆頁用得到：其他頁不再每次重繪都算 42 天 × 全部卡池（以前首頁也算，手機上一次要 0.3 秒）
        if (s.page !== 'calendar') return { calDays: [], calAgenda: [], hasAgenda: false };
        const ag = this.calAgenda();
        return { calDays: this.calendarDays(), calAgenda: ag, hasAgenda: !!s.mobile && ag.length > 0 };
      })(),
      typeLegend: this.TONES.filter(t => t[0] !== 'World Link支援池').map(t => Object.assign(this.tone(t[0]), { op: this.calOn(t[2]) ? '1' : '.35', title: this.calOn(t[2]) ? '點一下隱藏這一類' : '已隱藏，點一下顯示' })),
      hasDaySel: !!daySel, dayEvents, dayEmpty: !!daySel && dayEvents.length === 0,
      daySelLabel: daySel ? daySel.replace(/-/g, '/') : '',

      /* 卡池 */
      gq: s.gq, gt: s.gt, unitChips,
      gachaTypes: [{ v: '', n: '全部類型' }].concat(this.TONES.map(t => ({ v: t[0], n: t[2] }))),
      // 卡池的快捷篩選:開放中 / 本期活動相關
      gLiveChips: [['all', '全部'], ['now', '開放中'], ['ev', '本期活動']].map(([v, n]) => {
        const on = (s.gLive || 'all') === v, st = chip(on, 'var(--cta)');
        return Object.assign({ v, n }, st);
      }),
      gachaRows, gachaEmpty: gAll.length === 0,
      gachaCount: '符合 ' + gAll.length + ' 筆 · 第 ' + gp + '／' + gPages + ' 頁',
      gachaPageLabel: gp + ' / ' + gPages,

      /* 歌曲 */
      sq: s.sq, ssort: s.ssort, songUnitChips, songSvChips, songRows, songGrid: s.songView === 'grid', songList: s.songView !== 'grid', gridBtnBg: s.songView === 'grid' ? 'var(--cta)' : 'var(--card)', gridBtnFg: s.songView === 'grid' ? '#fff' : 'var(--text-2)', listBtnBg: s.songView !== 'grid' ? 'var(--cta)' : 'var(--card)', listBtnFg: s.songView !== 'grid' ? '#fff' : 'var(--text-2)',
      songCount: s.songs.length ? '共 ' + sAll.length + ' 首（台服 ' + s.songs.filter(x => !x.jp).length + '＋日服限定 ' + s.songs.filter(x => x.jp).length + '）' : '',
      songPageLabel: sp + ' / ' + sPages,
      songEmpty: !!s.songs.length && sAll.length === 0,
      songBusy: s.songLoad || (!s.songs.length && !s.songErr) || !!s.songErr,
      songStatus: s.songErr || '載入歌曲資料庫…',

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
            const on = c.chapter === pick.chapter;
            return { v: String(c.chapter), n: c.name,
              tag: c.live ? '進行中' : c.done ? '已結束' : '未開始',
              bg: on ? c.color : 'var(--card-2)', fg: on ? '#111' : 'var(--text-2)',
              bd: c.live ? c.color : 'var(--border)',
              sh: on ? 'var(--sh-sm)' : 'none' };
          }),
          wlTitle: 'Chapter ' + pick.chapter + '　' + pick.name,
          wlSub: md(pick.start) + ' – ' + md(pick.end) + '　' + (pick.live ? '進行中' : pick.done ? '已結束' : '尚未開始')
                 + '　排名 ' + pick.ranks.length + ' 筆・榜線 ' + pick.borders.length + ' 段',
          wlHasRows: !!pick.ranks.length, wlHasBorders: !!pick.borders.length,
          wlRows: pick.ranks.slice(0, (s.mobile && !s.wlMoreR) ? 20 : 100).map(r => ({
            rank: '#' + r.rank, rankN: r.rank, name: r.name, score: this.n(r.score),
            last: r.lastScore != null ? this.n(r.lastScore) : '—',
            speed: r.speed1h != null ? this.short(r.speed1h) + '/h' : '—',
            seen: r.lastPlayed ? this.ago(r.lastPlayed) : '—',
            uid: r.uid,
            // 手機:點列展開顯示桌機才有的欄位
            open: s.mobile && s.wlOpen === r.rank,
            detail: '上局 ' + (r.lastScore != null ? this.n(r.lastScore) : '—')
                  + '　1h均速 ' + (r.speed1h != null ? this.short(r.speed1h) + '/h' : '—')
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
            return bs.map(b => {
              const sp = this.wlSpeed(pick.chapter, b.rank);
              let projV = sp ? b.score + sp.rate * leftH : b.score / frac, tag = sp ? '實測' : '線性', rng = '';
              if (useModel) {
                const m = this.bmPredict({ family: 'wl', spec: 'T' + b.rank, start: pick.start, end: pick.end, now, series: this.bmSeriesWl(pick.chapter, b.rank), score: b.score, prior: null, anchor: null });
                if (m && m.final >= b.score) { projV = m.final; tag = '模型'; rng = this.short(m.lo) + '～' + this.short(m.hi); }
              }
              return {
                rank: 'T' + this.n(b.rank), score: this.n(b.score), name: b.name,
                proj: pick.done ? '—' : this.short(projV), rng: pick.done ? '' : rng,
                projTag: pick.done ? '' : tag,
                projTagFg: tag === '模型' ? 'var(--cta)' : sp ? 'var(--accent-deep)' : 'var(--text-3)',
                projSub: pick.done ? '已結算' : ('剩 ' + (leftH >= 24 ? Math.floor(leftH / 24) + '天' + Math.round(leftH % 24) + '時' : leftH.toFixed(1) + '時'))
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
            const c = tiers.length ? this.wlChart(pick.chapter, rk) : null;
            const chips = tiers.map(t => {
              const on = t === rk, st = chip(on, 'var(--cta)');
              return Object.assign({ v: String(t), n: 'T' + this.n(t) }, st, { fg: on ? '#fff' : 'var(--text)' });
            });
            if (!c) return { wlChartOk: false, wlChartNo: true, wlChartHas: !!tiers.length, wlTierChips: chips,
              wlChartTitle: 'T' + this.n(rk) + ' 章節走勢', wlChartN: '尚無資料',
              wlChartW: 640, wlChartH: 190, wlChartLine: '', wlChartArea: '', wlChartTicks: [],
              wlChartFirst: '—', wlChartLast: '—', wlChartGain: '—', wlChartPct: '', wlChartAxis: '',
              wlChartGHi: 0, wlChartGLo: 0, wlChartGX1: 0, wlChartGX2: 0,
              wlChartMsg: tiers.length ? '這一段還沒有足夠的時間軸資料（至少要 2 筆快照）。' : '本章尚未累積公用快照，開跑後就會有走勢圖。' };
            return { wlChartOk: true, wlChartNo: false, wlChartHas: true, wlTierChips: chips,
              wlChartW: c.W, wlChartH: c.H, wlChartLine: c.line, wlChartArea: c.area,
              wlChartTicks: c.ticks, wlChartN: c.n + ' 筆 · 橫跨 ' + c.spanLabel,
              wlChartFirst: c.first, wlChartLast: c.last, wlChartGain: c.gain,
              wlChartPct: c.pct, wlChartAxis: c.axisNote, wlChartMsg: '',
              wlChartGHi: c.gHi, wlChartGLo: c.gLo, wlChartGX1: c.gX1, wlChartGX2: c.gX2,
              wlChartTitle: 'T' + this.n(rk) + ' 章節走勢' };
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
                attrN: ATTR_N[c[3]] || '',
                color: this.CHARA_COLOR[c[1]] || 'var(--accent)'
              })) : [],
              wlSugNote: sug ? ('同團 ' + sug.natives + ' 位・' + sug.colors + ' 色'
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
        if (!wb.length && !wt.length) return { pastWl: false, pastWlChips: [], pastWlRows: [], pastWlTitle: '', pastWlTop: [], pastWlHasTop: false };
        const chs = [];
        const push = (cid, brd, top) => {
          let e = chs.find(x => x.cid === cid);
          if (!e) { e = { cid, brd: [], top: [] }; chs.push(e); }
          if (brd) e.brd = this.bordersOf({ borderRankings: brd });
          if (top) e.top = this.ranksOf({ rankings: top });
        };
        wb.forEach(c => push(c.gameCharacterId, c.borderRankings, null));
        wt.forEach(c => push(c.gameCharacterId, null, c.rankings));
        const pick = chs.find(c => c.cid === +s.pastWlCh) || chs[0];
        return {
          pastWl: true,
          pastWlChips: chs.map(c => { const on = c.cid === pick.cid;
            return { v: String(c.cid), n: this.chNameOf(c.cid),
              bg: on ? (this.CHARA_COLOR[c.cid] || 'var(--cta)') : 'var(--card-2)',
              fg: on ? '#111' : 'var(--text-2)' }; }),
          pastWlTitle: this.chNameOf(pick.cid) + ' 章　榜線 ' + pick.brd.length + ' 段' + (pick.top.length ? '・前百 ' + pick.top.length + ' 筆' : ''),
          pastWlRows: pick.brd.map(b => ({ rank: 'T' + this.n(b.rank), score: this.n(b.score) })),
          pastWlTop: pick.top.slice(0, 100).map(r => ({ rank: '#' + r.rank, name: r.name, score: this.n(r.score) })),
          pastWlHasTop: !!pick.top.length
        };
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
        return a && b ? (a + ' – ' + b) : '';
      })(),
      pastTopRows: (() => {
        const rows = this.ranksOf(s.pastTop).slice(0, 100);
        return rows.map((r, i) => ({ i, rank: '#' + r.rank, name: r.name, score: this.n(r.score),
          rankColor: r.rank === 1 ? this.txt('#eab308') : r.rank === 2 ? this.txt('#94a3b8') : r.rank === 3 ? this.txt('#e28743') : 'var(--ink)' }));
      })(),
      pastBrdRows: this.bordersOf(s.pastBrd).slice().sort((a, b) => a.rank - b.rank)
        .map(r => ({ rank: 'T' + this.n(r.rank), score: this.n(r.score), name: r.name || '—' })),
      pastEmpty: !s.pastLoad && !this.ranksOf(s.pastTop).length && !this.bordersOf(s.pastBrd).length,
      /* 榜線趨勢：名次階級 × 最近數期 */
      trendBusy: s.trendLoad, trendErrMsg: s.trendErr, trendHasErr: !!s.trendErr,
      trendProg: s.trendProg,
      trendNChips: [['12', '最近 12 期'], ['30', '最近 30 期'], ['60', '最近 60 期'], ['all', '第 1 期至今']]
        .map(([v, n]) => Object.assign({ v, n }, chip(String(s.trendN) === v, 'var(--cta)'),
          { fg: String(s.trendN) === v ? '#fff' : 'var(--text)' })),
      trendHead: (s.trend || []).map(x => ({ n: '#' + x.e.id })),
      trendRows: (() => {
        const t = s.trend || []; if (!t.length) return [];
        const TIERS = [100, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
        return TIERS.map(tier => {
          const cells = t.map(x => {
            const hit = x.rows.find(r => r.rank === tier);
            return hit ? hit.score : null;
          });
          const latest = cells[0], prev = cells[1];
          const diff = (latest != null && prev != null) ? latest - prev : null;
          return {
            tier: 'T' + this.n(tier),
            cells: cells.map(v => ({ v: v != null ? this.short(v) : '—' })),
            diff: diff == null ? '' : (diff >= 0 ? '▲ ' : '▼ ') + this.short(Math.abs(diff)),
            diffColor: diff == null ? 'var(--text-3)' : diff >= 0 ? 'var(--ok)' : 'var(--bad)'
          };
        });
      })(),
      trendCols: (() => { const n = (s.trend || []).length; return '78px repeat(' + Math.max(1, n) + ',minmax(58px,1fr)) 78px'; })(),
      rankRows, boardRows, rankBusy: s.liveLoad || (!boardRows.length && !s.liveLoad),
      rankStatus: (s.liveErr && navigator.onLine === false) ? '目前離線：顯示的是上次載入的排名' : (s.liveErr || (s.liveLoad ? '載入排名資料…' : '目前沒有排名資料')),
      rankGap: s.mobile ? '8px' : '12px', rankPad: s.mobile ? '12px' : '16px', rankAv: s.mobile ? '28px' : '34px',   // 手機把間距、內距、頭像都收一點，名字欄多出約 30px
      rankScoreLabel: s.rankTab === 'wl' ? '章節 P' : s.rankTab === 'live' ? '活動 P' : '分數',
      rankExtraLabel: '1h 均速', rankNotBorder: s.rankTab !== 'border',   // 分段榜線只有段位、玩家、分數三欄（以前多三欄永遠是「—」）
      /* 重新載入按鈕的載入回饋（模板不能寫三元，全部在這裡算好）。手動：轉圈＋暫停用；
         自動：只讓綠點換色、文字變「更新中」。prefers-reduced-motion 會把 spin 關掉，
         所以文字與透明度是必要的非動態回饋。 */
      refreshBusy: !!s.refreshing,
      refreshLabel: s.refreshing ? '載入中…' : '重新載入',
      refreshAnim: s.refreshing ? 'spin .8s linear infinite' : 'none',
      refreshOp: s.refreshing ? '.72' : '1',
      refreshCur: s.refreshing ? 'wait' : 'pointer',
      autoDotBg: (s.autoSync || s.refreshing) ? 'var(--accent)' : '#34c77b',
      autoLabel: (s.autoSync || s.refreshing) ? '更新中' : '每 60 秒自動更新', rankAutoOn: s.rankTab === 'live' || s.rankTab === 'border' || s.rankTab === 'wl',   // 歷代與趨勢分頁不會自動更新，不顯示

      /* 計算中心 */
      presets: Object.keys(this.PRESETS).map(k => Object.assign({ v: k, n: this.PRESETS[k].n }, chip(s.preset === k, 'var(--cta)'))),
      hkTeamBusy: !!s.hkTeamBusy, hkTeamBtn: s.hkTeamBusy ? '計算中…' : '從 Haruki 帶入目前隊伍',
      hkTeamMsg: s.hkTeamMsg || '用你在 Haruki 的遊戲資料算目前隊伍的綜合力、活動加成與實效技能',
      onHkGuide: () => { if (this.state.hzReady && this.hzSetTab) this.hzSetTab('help', 'guide'); else this.setState({ hzTabReq: 'help', hzTabReqSub: 'guide' }); this.go('haruki'); },
      onHkZone: () => this.go('haruki'),
      onHkTeam: async () => {
        if (this.state.hkTeamBusy) return;
        this.setState({ hkTeamBusy: true, hkTeamMsg: '載入組卡引擎與 master 資料（第一次比較久）…' });
        try {
          await this.hzLoad();
          const t = await this.hzTeamStats(this.state.mode);
          this.setState({ hkTeamBusy: false, power: t.power, bonus: t.bonus, skill: t.skill,
            hkTeamMsg: '已帶入：綜合力 ' + t.power.toLocaleString() + '、加成 ' + t.bonus + '%、技能倍率 ' + t.skill + (t.ev ? '（' + t.ev + '）' : '') });
        } catch (e) { this.setState({ hkTeamBusy: false, hkTeamMsg: (e && e.message) || String(e) }); }
      },
      sharedFields: [
        { k: 'power', label: '隊伍綜合力', value: s.power },
        { k: 'bonus', label: '活動加成 %', value: s.bonus },
        { k: 'skill', label: '平均技能倍率', value: s.skill },
        { k: 's6', label: 'S6 倍率', value: s.s6 }
      ],
      songPickCols: s.mobile ? '1fr' : '1fr 1.4fr',
      epq: s.epq, songKey: s.songKey,
      epEmpty: !(s.epSongs && s.epSongs.length), epMsg: s.epErr ? s.epErr : '曲庫載入中…（點此重新載入）', epCount: (s.epSongs || []).length,
      songRate: song ? song.rate : 100, songTime: song ? song.time : 0,
      songOptions: (() => {
        /* 這裡原本寫死 list.slice(0, 240)。曲庫 715 首的現在,那代表有 475 首
           在下拉裡根本不存在 —— 使用者捲到底也選不到,而且沒有任何提示。
           曲庫愈更新愈嚴重。上限拿掉,只留一個純防呆的高值。

           記憶化:這個 view model 只要任何 state 變動就整個重算,而改綜合力、
           點難度這些跟選曲清單無關的操作也會害它重建七百多個選項物件。
           只在真正相關的三個輸入變動時才重建。 */
        const q = this.normSong(s.epq);
        const key = (s.epSongs || []).length + '|' + q + '|' + (song ? song.id : '');
        if (this._songOptKey === key) return this._songOptVal;
        let list = (s.epSongs || []);
        if (q) list = list.filter(x => this.songHay(x).includes(q));
        if (list.length > 2000) list = list.slice(0, 2000);
        if (song && !list.some(x => x.id === song.id)) list = [song].concat(list);
        this._songOptKey = key;
        this._songOptVal = list.map(x => ({ v: x.id, n: this.songLabel(x) }));
        return this._songOptVal;
      })(),
      diffChips: this.DIFFS.map(([k, n, c]) => {
        const has = !!(song && song.d && song.d[k]), on = s.diff === k;
        const st = chip(on, c);
        const ofg = this.fgOn(c);   // 選中時字色看底色：Easy／Normal／Hard／Append 亮底用深字，Expert／Master 用白字
        return Object.assign({ v: k, n, c: on ? (ofg === '#fff' ? 'rgba(255,255,255,.85)' : 'rgba(27,33,64,.75)') : c, lv: has ? song.d[k][0] : '—', op: has ? '1' : '.4', dis: !has, cur: has ? 'pointer' : 'not-allowed' }, st, { fg: on ? ofg : 'var(--text)' });
      }),
      boostChips: [0, 1, 2, 3, 5, 7, 10].map(b => Object.assign({ v: b, n: b, mult: '×' + (this.EM[b] || 1) }, chip(s.energy === b, 'var(--cta)'))),
      scoreModeChips: [{ v: 'calc', n: '由綜合力推算' }, { v: 'direct', n: '直接輸入分數' }]
        .map(m => Object.assign({}, m, chip(s.scoreMode === m.v, 'var(--ink-grad)'))),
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
          per: this.n(x.per) + ' P',
          sub: this.n(x.per * x.n) + ' P 小計',
          score: this.n(x.s1) + ' ～ ' + this.n(x.s2),
        })),
      })),
      ctrlHasPlans: !!(this._ctrlPlans || []).length,
      ctrlOver: !!this._ctrlOver,
      ctrlAlts: (this._ctrlAlts || []).slice(0, 6).map(x => ({
        bonus: '加成 ' + x.bonus + '%',
        detail: (x.f === 0 ? '不用火' : '火 ' + x.f) + ' × ' + x.n + ' 局・分數 '
          + this.n(x.s1) + ' ～ ' + this.n(x.s2),
      })),
      ctrlHasAlts: !!(this._ctrlAlts || []).length,
      hasMoyuTable: s.ctab === 'moyu', moyuRows, moyuSortChips, moyuScopeChips,
      moyuQ: s.moyuQ,
      moyuFilterChips, moyuFOn: moyuFMode !== 'none', moyuFN: s.moyuFN, moyuFUnit: moyuFMode === 'min' ? moyuUnit : '%', moyuFHint,
      moyuQHint: s.moyuQ ? ('「' + s.moyuQ + '」符合 ' + moyuRows.length + ' 列') : '',
      moyuTitle: '摸魚表 · ' + (moyuSort === 'score' ? '單局分數' : moyuSort === 'eph' ? '每小時活動 P' : moyuSort === 'epe' ? '每體力活動 P' : '單局活動 P'),
      moyuCols: s.mobile ? '30px minmax(0,1fr) 84px' : '38px minmax(0,1fr) 110px 104px',
      moyuNote: modeLabels[s.mode] + ' · 加成 ' + s.bonus + '% · 體力 ' + s.energy + ' · 共 ' + moyuRows.length + ' 列',
      moyuEmptyText: s.moyuQ ? ('沒有曲名符合「' + s.moyuQ + '」。') : (moyuFMode !== 'none' ? '目前的自訂篩選沒有任何結果，把 n 放寬一點或改成不篩選。' : '曲庫還沒載入完，或目前的篩選沒有任何結果。'),
      moyuEmpty: s.ctab === 'moyu' && !moyuRows.length,
      hasEffTable: s.ctab === 'eff', effRows, effSortChips,
      effTitle: (s.effSort === 'score' ? '單首分數' : s.effSort === 'ep' ? '單局活動 P' : '時間效率') + ' TOP 15', effCols: s.mobile ? '30px minmax(0,1fr) 82px' : '38px minmax(0,1fr) 110px 110px',
      effNote: modeLabels[s.mode] + ' · ' + s.diff + ' · 體力 ' + s.energy,
      hasPlanCards: s.ctab === 'plan',
      planTierChips: s.ctab === 'plan' ? this.planTierChips(s) : [],
      planHasTiers: s.ctab === 'plan' && this.planTierChips(s).length > 0,
      planNoTiers: s.ctab === 'plan' && !this.planTierChips(s).length,
      planCanCur: (s.pdata || {}).myScore != null, planMyScore: this.short((s.pdata || {}).myScore || 0),
      planTierNote: '點一段把「預測終線」帶入目標 EP' + ((this.planInfo().active) ? '，並依剩餘 ' + this.planInfo().daysLeft + ' 天攤成每天要打的場數。' : '。'),
      hasGcUpcoming: s.ctab === 'gacha' && this.gcUpcoming(s).length > 0, gcUpcoming: s.ctab === 'gacha' ? this.gcUpcoming(s) : [],
      calcPresetChips: (s.calcPresets || []).map(p => ({ n: p.n })),
      planFields: [
        { k: 'natHr', label: '自然回復（小時）', value: s.natHr },
        { k: 'lCan', label: '大罐（×10）', value: s.lCan },
        { k: 'sCan', label: '小罐（×5）', value: s.sCan },
        { k: 'crys', label: '石換體（×10）', value: s.crys },
        { k: 'jRate', label: '水晶 CP（石/元）', value: s.jRate }
      ],
      planSummary: '約合 NT$' + this.n(pl.twd) + '（每 NT$1 ≈ ' + this.n(pl.epPerTwd) + ' 活動P）｜需要 ' + this.n(pl.totalEnergy) + ' 體力，可回復 ' + this.n(pl.recoverable) + '（自然 ' + (+s.natHr || 0) * 2 + '／大罐 ' + (+s.lCan || 0) * 10 + '／小罐 ' + (+s.sCan || 0) * 5 + '／石 ' + (+s.crys || 0) * 10 + '），差引 ' + this.n(pl.net) + ' 體力 ≈ ' + this.n(pl.crystal) + ' 石。',
      calcTabs: [
        { v: 'ep', n: 'EP 精算' }, { v: 'eff', n: '效率排行' }, { v: 'moyu', n: '摸魚表' }, { v: 'plan', n: '活動試算' },
        { v: 'mult', n: '推隊倍率' }, { v: 'gacha', n: '抽卡天井' },
        { v: 'support', n: '應援活動' }, { v: 'mysekai', n: 'MySekai' }, { v: 'stam', n: '體力回復' }, { v: 'rank', n: '排位賽' }, { v: 'ctrl', n: '控分速查' }
      ].map(t => Object.assign({}, t, seg(s.ctab === t.v))),
      showSpChips: s.ctab === 'support',
      spTypeChips: this.SP_TYPES.map(([v, n]) => Object.assign({ v, n }, chip(s.spType === v, 'var(--ink-grad)'))),
      spBoostChips: (s.ctab === 'support' ? this.supportCalc(s).arr : []).map((r, i) => Object.assign({ v: i, n: i, mult: '×' + r }, chip(Math.min(+s.spBoost || 0, (this.supportCalc(s).arr.length - 1)) === i, 'var(--cta)'))),
      spRankChips: ['S', 'A', 'B', 'C', 'D'].map(v => Object.assign({ v, n: v + ' 評價' }, chip(s.spRank === v, 'var(--ink-grad)'))),
      hasSpTable: s.ctab === 'support' && this.supportCalc(s).personal.length > 0,
      spTableTitle: (() => { if (s.ctab !== 'support') return ''; const sp = this.supportCalc(s); return sp.ev ? ('第 ' + (sp.ev.n || sp.ev.id) + ' 回個人獎勵（' + this.md(new Date(sp.ev.s)) + ' – ' + this.md(new Date(sp.ev.agg)) + '）') : '個人獎勵'; })(),
      spDateNote: (() => {
        if (s.ctab !== 'support') return '';
        const sp = this.supportCalc(s), ev = sp.ev;
        if (!ev) return s.supEvents ? '台服 master 目前沒有應援活動資料。' : '載入應援活動資料…';
        if (sp.phase === 'soon') return '下一場 ' + this.md(new Date(ev.s)) + ' 開始，' + this.md(new Date(ev.agg)) + ' 結算。';
        if (sp.phase === 'on') return '進行中：' + this.md(new Date(ev.agg)) + ' ' + new Date(ev.agg).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' }) + ' 結算（剩 ' + this.dur(ev.agg - Date.now()) + '），獎勵領取到 ' + this.md(new Date(ev.c)) + '。';
        if (sp.phase === 'closing') return '已結算，獎勵領取到 ' + this.md(new Date(ev.c)) + '。';
        return '上一場 ' + this.md(new Date(ev.s)) + ' – ' + this.md(new Date(ev.agg)) + '；近年在一月底～二月與九月底～十月各一場，下一場進 master 後日曆與這頁會自動更新。';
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
      tq: s.tq, tutDoc: s.tutDoc, tutRows, tutEmpty: tutAll.length === 0 && !!(s.tutQA || []).length, tutListMin: (s.tutQA || []).length ? '0' : '80vh', tutMoreBtn, tutMoreN,
      tutCount: (s.tutQA || []).length ? '符合 ' + tutAll.length + ' 則（全部 ' + s.tutQA.length + ' 則）' + (tutAll.length > 60 ? '，顯示前 60 則' : '') : '載入教學資料…',
      tutCats: [{ v: 'all', n: '全部', dot: 'var(--rainbow)', count: (s.tutQA || []).length }]
        .concat((s.tutCats || []).map(c => ({ v: c.id, n: c.name, dot: c.c, count: (s.tutQA || []).filter(x => x.cat === c.id).length })))
        .map(c => {
          const on = s.tcat === c.v, st = chip(on, c.v === 'all' ? null : c.dot);
          return Object.assign({}, c, st, { dot: on ? 'rgba(255,255,255,.85)' : c.dot, fg: on ? '#fff' : 'var(--text)' });
        }),
      // 曲庫首數改成實算的:這份資料從現在起每天由排程重建,寫死的數字一定會過期
      songLibCount: (s.epSongs || []).length,
      songPickLabel: (() => {
        const all = (s.epSongs || []).length;
        if (!all) return '找歌（曲庫載入中）';
        const q = this.normSong(s.epq);
        if (!q) return '找歌（' + all + ' 首曲庫）';
        const n = (s.epSongs || []).filter(x => this.songHay(x).includes(q)).length;
        return n ? ('找歌（符合 ' + n + ' / ' + all + ' 首）') : '找歌（沒有符合的曲名）';
      })(),
      calcInputTitle, calcFields,
      showModeChips: s.ctab === 'ep' || s.ctab === 'eff' || s.ctab === 'moyu' || s.ctab === 'plan',
      modeChips: [
        { v: 'solo', n: '個人' }, { v: 'auto', n: '自動' }, { v: 'multi', n: '協力' }, { v: 'cheer', n: '排位對戰' }
      ].map(m => Object.assign({}, m, chip(s.mode === m.v, 'var(--ink-grad)'))),
      showGcTarget: s.ctab === 'gacha',
      gcTargets: [
        { v: '0.004', n: '指定 PU 4★（0.4%）' }, { v: '0.03', n: '任一 4★・一般池（3%）' },
        { v: '0.06', n: '任一 4★・Fes 池（6%）' }, { v: '0.03b', n: '生日限定卡（3%）' },
        { v: '0.002', n: '自選二段卡・WL 支援池（0.2%）' }
      ].map(t => Object.assign({}, t, chip(s.gcT === t.v, 'var(--ink-grad)'))),
      resultLabel, resultValue, resultSub, resultStats, planDays, hasPlanDays: planDays.length > 0, planDaysNote,
      hasBoostTable: s.ctab === 'ep', boostTable,
      showFormula: this.props.showFormulas !== false, formulaText, formulaNote,

      /* 資源 */
      resGroups: [
        { label: '官方資源', items: [
          { name: 'Project SEKAI 台服官網', url: 'https://project-sekai.com/tw/', sub: '台灣官方網站' },
          { name: '@pjsekai_tw', url: 'https://twitter.com/pjsekai_tw', sub: '官方 Twitter/X' },
          { name: 'Facebook 粉絲頁', url: 'https://www.facebook.com/pjsekaitw', sub: '官方 Facebook' },
          { name: '日服官網', url: 'https://pjsekai.sega.jp/', sub: '日本官方（先行資訊）' }
        ]},
        { label: '資訊站', items: [
          { name: 'Sekai.best', url: 'https://sekai.best/', sub: '英文綜合資料庫（卡牌、活動、歌曲）' },
          { name: 'pjsk.moe', url: 'https://pjsk.moe/zh-tw/', sub: '繁中全功能站（圖鑑、profile、劇情）' },
          { name: 'HiSekai（台服）', url: 'https://hisekai.org/tw', sub: '台服即時排名、歷史數據' },
          { name: 'Haruki 友情連結', url: 'https://haruki.seiunx.com/friend-links', sub: '台服工具／社群友站集合' }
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
          { name: '台服全榜線紀錄', url: 'https://docs.google.com/spreadsheets/d/1GrB74wgDgJyRe_lNKpwWHjXrnCYOZP9M8L9uuQHJafA/edit?usp=sharing', sub: 'good果汁・歷期榜線＋活動一覽＋各期排行（原表篩選器需電腦版）' },
          { name: '台服 WL 榜線紀錄', url: 'https://docs.google.com/spreadsheets/d/15P85CdYfmFh58iJxgOkS4ZvyrJ7SGPf6IIRA2AEh-ts/edit?usp=sharing', sub: 'good果汁・WL 各章榜線，附角色配色與排行' },
          { name: '控分表', url: 'https://docs.google.com/spreadsheets/d/1MPU418le2nOZP0JN_HLeRrCLtpJtKkqu/edit?usp=drive_link', sub: 'good果汁・各曲控分基準' },
          { name: 'WL 交換所規劃表', url: 'https://docs.google.com/spreadsheets/d/1V00MxDxbL0QyMD-5hha92Q2w9ZfTHzPMW-aeKI493Bk/edit?usp=drive_link', sub: 'good果汁・World Link 交換所資源規劃' }
        ]},
        { label: '本站工具', items: [
          { name: '存石規劃', url: '?page=plan', sub: '未來一年每一池的 PU 卡與你的持卡對照，水晶收支推算到每池能存幾抽，勾想抽的池看會不會不夠' },
          { name: '帳號分析', url: '?page=profile', sub: 'Player ID 一填：綜合力拆解、各難度 FC／AP、角色等級、挑戰 Live、最容易補的下一首、收集率、豆森材料，兩帳號並排比較' },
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
          { name: '教學大全', url: 'tutorial.html', sub: '123 則問答・養成到衝榜' },
          { name: '菜根機器人展示', url: 'botdemo.html', sub: 'Discord 報班、班表渲染、網頁、Google 試算表同步、共跑、提醒簽到：一分半看完，配樂隨機一首箱曲、可分享' },
          { name: '說明書', url: 'manual.html', sub: '網站使用手冊、排班系統、語音功能與排班論文：可搜尋、跳章節、下載 PDF' },
          { name: '經典長頁版', url: 'index.html', sub: '完整 23 區塊單頁' },
          { name: '抽卡模擬器', url: 'https://sekai.best/gacha', sub: 'Sekai.best' }
        ]}
      ],

      /* 指令面板 */
      cmdq: s.cmdq,
      cmdResults: cmdResults.map((r, i) => ({
        i, tag: r.tag, tagBg: r.tagBg, main: r.main, sub: r.sub, nw: !!(this.discNewNames && this.discNewNames()[r.main]), sel: i === s.cmdi ? 'true' : 'false',
        bg: i === s.cmdi ? 'color-mix(in oklab,var(--accent) 8%,transparent)' : 'transparent'
      })),
      cmdEmpty: cmdResults.length === 0, cmdActive: cmdResults.length ? 'cmdk-o' + (s.cmdi || 0) : '',
      cmdAskOn: !!String(s.cmdq || '').trim(), cmdAskLabel: '問小幫手「' + String(s.cmdq || '').trim().slice(0, 30) + '」',
      cmdPh: s.mobile ? '搜尋功能、歌曲、角色…' : '搜尋功能、歌曲、角色、活動、設定，或玩家說法（例：摸魚、T100、深色）',
      cmdTry: ['摸魚', 'T100', '生日', '深色'],
      homeSearchPh: s.mobile ? '搜尋功能、歌曲、角色…' : '搜尋功能、歌曲、角色、設定…（例：摸魚、T100）',
      cmdRef: el => { if (el) this._cmdEl = el; },

      /* 事件 */
      onGo: e => { const p = e.currentTarget.dataset.p; if (p) this.go(p); },
      onSmPick: e => { const k = e.currentTarget.dataset.k || ''; this.setState({ smPick: this.state.smPick === k ? '' : k }); },
      onSmReload: () => this.setState({ dbErr: '', skillTable: null }, () => this.loadSkillTable()),
      onStarEgg: () => this.openStarmap(true),   // 首頁右上角那顆會閃的小星（彩蛋）
      onBotSheets: () => { const el = document.getElementById('bot-sheets'); if (el && el.scrollIntoView) el.scrollIntoView({ behavior: this._smooth(), block: 'start' }); },
      /* 介紹頁的指令導覽 */
      onBtCat: e => this.btGoto(+e.currentTarget.dataset.v, 0, false),
      onBtPick: e => { const d = e.currentTarget.dataset; this.btGoto(+d.c, +d.i, true); },
      onBtPlay: () => this.btPlay(),
      onBtPrev: () => this.btStep(-1),
      onBtNext: () => this.btStep(1),
      onBtAuto: () => this.btAutoToggle(),
      onBtSide: e => this.btSetSide(e.currentTarget.dataset.v),
      onBtTryEx: e => this.setState({ btTry: e.currentTarget.dataset.k || '' }),
      onBtTryKey: e => { if (e.key === 'Escape') this.setState({ btTry: '' }); },
      /* 私車排班 */
      onCarGuildToggle: () => this.setState({ carGuildOpen: !this.state.carGuildOpen, carPop: null }),
      onCarGNameEdit: () => { const gd = this.carGuild && this.carGuild(); this.setState({ carGNameOpen: !this.state.carGNameOpen, carGNameVal: gd && gd.name_set ? String(gd.name || '') : '', carGNameErr: '', carGuildOpen: false, carPop: null }); },
      onCarGNameInput: e => this.setState({ carGNameVal: e.target.value }),
      onCarGNameKey: e => { if (e.key === 'Enter' && this.carGNameSave) { e.preventDefault(); this.carGNameSave(); } },
      onCarGNameSave: () => { if (this.carGNameSave) this.carGNameSave(); },
      onCarGNameCancel: () => this.setState({ carGNameOpen: false, carGNameErr: '' }),
      onCarGuildPick: e => { const v = String(e.currentTarget.dataset.v || ''); if (!v || v === String(this.state.g)) { this.setState({ carGuildOpen: false }); return; } this.setState({ g: v, carGuildOpen: false, carStates: {}, carStErr: {}, carSec: {}, carDate: '', carPop: null, carTags: null, carMembers: null, carTagMgr: false }); setTimeout(() => { this.carLoadStates(); this.carLoadSec(this.state.carTab); }, 0); },
      onCarTab: e => { const v = String(e.currentTarget.dataset.v || 'sched'); this.setState({ carTab: v, carPop: null, carTagMgr: false, carGuildOpen: false }); setTimeout(() => this.carLoadSec(v), 0); },
      onCarNo: e => { const no = +e.currentTarget.dataset.v; if (!no) return; this.setState({ car: no, carPop: null, carTagMgr: false }); if (!(this.state.carStates || {})[no]) this.carLoadStates(no); this.carLoadTags(no); setTimeout(() => this.carLoadSec(this.state.carTab), 0); },
      onCarView: e => this.setState({ carView: e.currentTarget.dataset.v === 'board' ? 'board' : 'table', carPop: null }),
      onCarDate: e => this.setState({ carDate: e.currentTarget.dataset.v || '', carPop: null }),
      onCarReload: () => { this.setState({ carPop: null }); this.carLoad(); },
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
      onCarSign: e => { const d = e.currentTarget.dataset; this.carSign(d.d, d.h, d.act, d.role); },
      onCarPlace: () => this.carPlace(),
      onCarPlaceHold: () => this.carPlaceHold(),
      onCarPickKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.carPlace(); } },
      onCarClear: () => this.carClearSeat(),
      onCarTagDel: () => this.carTagDel(),
      onCarTagPut: () => this.carTagPut(),
      onCarTagSel: e => this.setState({ carTagSel: e.currentTarget.dataset.id || '' }),
      onCarTagScope: e => this.setState({ carTagScope: e.currentTarget.dataset.v === 'member' ? 'member' : 'shift' }),
      onCarOpen: () => this.carSetOpen(),
      onCarMode: e => this.carSetMode(e.currentTarget.dataset.v === 'team'),
      onCarRunSelfAdm: e => this.carSetRunSelf(e.currentTarget.dataset.v === '1'),
      onCarRunSelfRow: e => this.carRunSelfRow(e.currentTarget),
      onCarRsMode: e => this.setState({ carRsMode: String(e.currentTarget.dataset.v || '') }),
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
        try { await this.api('/api/qq/unlink', { method: 'POST', body: { g } }); this.setState({ pwMsg: '已解除 QQ 綁定，其他裝置已登出（這個瀏覽器維持登入）' }); await this.loadMe(); }
        catch (er) { this.setState({ pwMsg: this._authErr(er) }); }
      },
      /* 圖片載入失敗的統一處理。dc-runtime 把 on* 屬性一律當 React 事件 prop，
         inline 字串會在事件觸發時炸 React #231（Expected onError listener to be a function），
         所以只能綁函式。data-fb 指定失敗後怎麼收：none／hidden／opacity。
         素材在 jp 桶 404 的（台服獨佔曲封面）先換 tc 桶再試一次，兩邊都沒有才收。 */
      onImgErr: e => {
        const im = e && e.currentTarget; if (!im) return;
        if (!im.getAttribute('src')) return;   // 封面還沒決定時 src 是空字串也會觸發 error，這時不能把圖藏起來（之後 src 補上就顯示不出來）
        // js/sb-fallback.js 正在換鏡像（data-sb-fb＝原網址）：讓它換完；兩層鏡像都沒有（sb-miss）才在這裡照 data-fb 淡化／隱藏
        const viaMirror = !!im.dataset.sbFb && !im.classList.contains('sb-miss');
        if (viaMirror) return;
        if (im.dataset.sbFb) im.dataset.a = '1';
        if (!im.dataset.a && /sekai-jp-assets/.test(im.src || '')) { im.dataset.a = '1'; im.src = im.src.replace('sekai-jp-assets', 'sekai-tc-assets'); return; }
        // 反過來也一樣：一格漫畫先抓台服翻譯版，台服桶沒有的就退回日服原版
        if (!im.dataset.a && /sekai-tc-assets/.test(im.src || '')) { im.dataset.a = '1'; im.src = im.src.replace('sekai-tc-assets', 'sekai-jp-assets'); return; }
        const fb = im.dataset.fb || 'none';
        if (fb === 'hidden') im.style.visibility = 'hidden';
        else if (fb === 'opacity') im.style.opacity = '.15';
        else if (fb === 'icon') { im.dataset.fb = 'none'; im.src = 'icons/icon-192.png'; }   // 客服頭像：外部角色圖載不到時換成站點圖示，不留空白圓
        else im.style.display = 'none';
      },
      onRankClick: e => {
        this.loadBorderHistory();
        const r = (this._rankList || [])[+e.currentTarget.dataset.i];
        if (r && r.stats && (r.stats.h1 || r.stats.h3 || r.stats.h24)) {
          const wl = this.state.rankTab === 'wl';
          const p = this._wlPick || {};
          // WL 列：詳情面板一樣開（1h/3h/24h 周回、場均、時速都在），但標記 wl 讓走勢圖與逐局紀錄走 WL 分支
          this.setState({ detail: wl ? Object.assign({}, r, { wl: true, wlChapter: p.chapter, wlName: p.name }) : r });
          if (r.uid && !wl) this.loadGames(r.uid);   // 逐局紀錄:非同步載,載完自己重繪（只採樣主榜）
        }
      },
      onDetailClose: () => this.setState({ detail: null }),
      onGsxSearch: () => this.gsxSearch(),
      // Enter 可能比 onInput 的 setState 先到，直接拿輸入框當下的值
      onGsxKey: e => { if (e.key !== 'Enter') return; const k = e.currentTarget.dataset.k, v = e.currentTarget.value; this.setState({ [k]: v }); this.gsxSearch(k === 'gsxQ' ? v : null, k === 'gsxEv' ? v : null); },
      onGsxPick: e => this.gsxOpen(e.currentTarget.dataset.uid),
      onGsxCsv: () => this.gsxCsv(),
      /* 榜線資料庫 */
      // 切換一般/WL 要把篩選全部重置 —— 兩邊的團體、活動長度值域完全不同,
      // 留著舊條件會篩出 0 筆,看起來像壞掉
      onBdbWL: e => this.setState({ bdbWL: e.currentTarget.dataset.v === '1', bdbTier: 100,
        bdbType: [], bdbUnit: [], bdbDays: [], bdbAttr: [], bdbChara: [], bdbSort: 'id', bdbN: 40 }),
      onBdbTier: e => this.setState({ bdbTier: +e.currentTarget.dataset.v }),
      // 複選：空 value＝清空該維度；否則在陣列裡切換
      onBdbFilter: e => {
        const d = e.currentTarget.dataset;
        this.setState(s2 => {
          const cur = Array.isArray(s2[d.k]) ? s2[d.k] : [];
          if (!d.v) return { [d.k]: [], bdbN: 40 };
          const i = cur.indexOf(d.v);
          return { [d.k]: i >= 0 ? cur.filter(x => x !== d.v) : cur.concat(d.v), bdbN: 40 };
        });
      },
      onBdbSort: e => this.setState({ bdbSort: e.currentTarget.dataset.v, bdbN: 40 }),
      onBdbMore: () => this.setState(s2 => ({ bdbN: s2.bdbN + 60 })),
      onExTurn: e => this.setState({ exTurn: e.currentTarget.dataset.v }),
      onExCh: e => this.setState({ exCh: +e.currentTarget.dataset.v }),
      onDollFold: () => this.setState(s2 => ({ dollOpen: !s2.dollOpen })),
      onGamesRange: e => this.setState({ gamesRange: e.currentTarget.dataset.v, gamesPick: -1 }),
      onGamesPick: e => { const i = +e.currentTarget.dataset.i; this.setState(s2 => ({ gamesPick: s2.gamesPick === i ? -1 : i })); },
      // 左右箭頭逐場切換:比點小圓點準,而且會自動把選中的點捲到視野中央
      onGamesPrev: () => this.gamesStep(-1),
      onGamesNext: () => this.gamesStep(1),
      // 從排名詳情開啟該玩家的編組（重用 ?embed=deck 的完整引擎：真實隊伍＋綜合力＋逐卡加成）
      onRankDeck: e => { const uid = e.currentTarget.dataset.uid; if (uid) this.setState({ deckPid: uid, detail: null }); },
      onHomeBoard: e => { const v = e.currentTarget.dataset.v; this.setState({ homeBoard: v }); },
      onDollF: e => this.setState({ dollF: e.currentTarget.dataset.v || 'all' }),
      onDvUnit: e => this.setState({ dvUnit: e.currentTarget.dataset.v || 'all', dvTip: null }),
      onDvMode: e => { const v = e.currentTarget.dataset.v === 'event' ? 'event' : 'gacha'; this.setState({ dvMode: v, dvUnit: 'all', dvTip: null }); if (v === 'event') this.loadEvInfo(); },
      onDvRange: e => this.setState({ dvRange: e.currentTarget.dataset.v || '24', dvTip: null }),
      onDvExport: () => this.dvExport(),
      onDvRetry: () => this.loadEvInfo(),
      dvRef: el => { if (el) { this.dvBind(el); this.dvDraw(); } },
      /* 活動資料頁 */
      onEiPick: e => this.setState({ eiId: +e.currentTarget.dataset.id || 0, eiQ: '' }),
      onSdTab: e => this.setState({ schedTab: e.currentTarget.dataset.v, schedMore: 0 }),
      onSdCat: e => this.setState({ schedCat: e.currentTarget.dataset.v, schedMore: 0 }),
      onSdMore: () => this.setState({ schedMore: (+this.state.schedMore || 0) + 1 }),
      onSdMiss: () => this.setState({ schedMiss: !this.state.schedMiss, schedMore: 0 }),
      onSdRetry: () => { this._schedP = null; this.setState({ schedErr: '' }); this.loadSched(); },
      onEiQ: e => this.setState({ eiQ: e.target.value }),
      onEiQKey: e => { if (e.key === 'Escape') this.setState({ eiQ: '' }); },
      // 點外面收起下拉：延遲一下，讓點選結果的 click 先跑完
      onEiQBlur: () => setTimeout(() => { if (this.state.eiQ && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#ei-results'))) this.setState({ eiQ: '' }); }, 150),
      onEiRwAll: () => this.setState({ eiRwAll: !this.state.eiRwAll }),
      onEiChip: e => { const v = e.currentTarget.dataset.v, rows = this.eiRows(); if (!rows.length) return; const cur = rows.find(x => x.id === +this.state.eiId) || this.eiAuto(rows), i = rows.indexOf(cur); const t = v === 'prev' ? rows[i - 1] : v === 'next' ? rows[i + 1] : this.eiAuto(rows); if (t) this.setState({ eiId: t.id, eiQ: '' }); },
      onEiRetry: () => this.loadEvInfo(),
      onEiGacha: e => { const gid = e.currentTarget.dataset.gid; if (gid) this.setState({ gachaGid: gid }); },
      onLuGo: () => this.luLookup(),
      onLuPick: e => { const v = e.currentTarget.dataset.v; if (v) this.setState({ luId: v }, () => this.luLookup()); },
      onLuKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.luLookup(); } },
      onLuDeck: () => { const d = this.state.luData; if (d) this.setState({ deckPid: d.id }); },
      onLuHistory: () => { const d = this.state.luData; if (!d) return; this.setState({ hisInput: d.id, anaTab: 'history', hisOnly: '' }, () => { this.go('analysis'); this.loadHistory(d.id, this.state.hisSpan); }); },
      onClField: e => { const d = e.currentTarget.dataset; this.setState({ [d.k]: e.target.value, clN: 48 }); },
      onClChip: e => { const d = e.currentTarget.dataset; this.setState({ [d.k]: d.v, clN: 48 }); },
      onClPick: e => { const id = +e.currentTarget.dataset.id; this.setState({ clPick: this.state.clPick === id ? null : id }); },
      onClClose: () => this.setState({ clPick: null }),
      onClMore: () => this.setState({ clN: (this.state.clN || 48) + 48 }),
      onGcChip: e => { const d = e.currentTarget.dataset; this.setState({ [d.k]: d.v }); },
      onGsSpin: e => { const d = e.currentTarget.dataset; this.gsDoSpin(+d.n || 1, +d.guard || 0, +d.cost || 0, d.ct || ''); },
      onGsReset: () => { this.gsReset(); this.setState({ gsV: (this.state.gsV || 0) + 1 }); },
      onGsGo: () => this.gsGo(),
      onGsKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.gsGo(); } },
      onGsCard: e => { const id = +e.currentTarget.dataset.id; if (id) this.setState({ clPick: id, clQ: '', clRar: 'all', clAttr: 'all', clSk: 'all', clChar: 'all', clN: 48 }, () => this.go('cardlib')); },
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
        if (me && me.stats && (me.stats.h1 || me.stats.h3 || me.stats.h24)) this.setState({ detail: me });
        else this.go('rank');   // 沒進前百 → 導去完整榜
      },
      onDeckDetail: () => { if (this.state.pid) this.setState({ deckPid: this.state.pid }); },
      onDeckClose: () => this.setState({ deckPid: null }),
      onBpParty: e => this.setState({ bpId: e.currentTarget.dataset.v }),
      onBpCopy: () => {
        const t = this.bpGuideText(); if (!t) return;
        this._share({ text: t }, '文字攻略已複製，可以直接貼到 Discord 或 LINE');
      },
      onBpCard: e => { const id = +e.currentTarget.dataset.id, o = Object.assign({}, this.state.bpOwn || {}), was = e.currentTarget.dataset.on === '1'; o[id] = !was; try { localStorage.setItem(this.bpKey(), JSON.stringify(o)); } catch (x) {} this.setState({ bpOwn: o }); },
      onJpDeckCalc: () => this.jpDeckCalc(this.state.deckPid),
      onGachaClick: e => { const gid = e.currentTarget.dataset.gid; if (gid) this.setState({ gachaGid: gid }); },
      onGachaClose: () => this.setState({ gachaGid: null }),
      onGsPool: () => this.setState({ gsPoolOpen: !this.state.gsPoolOpen }),
      onSongDetail: e => { const id = +e.currentTarget.dataset.id; if (id) { this.loadSongBpm(); this.loadSongMeta(); this.setState({ songId: id }); } },
      onSongClose: () => this.setState({ songId: null }),
      onPlaySong: e => {
        if (e && e.stopPropagation) e.stopPropagation();   // 別觸發整列的詳情
        const abn = e.currentTarget.dataset.abn;
        if (!abn) return;
        const song = (this.state.songs || []).find(y => this.songAbn(y) === abn || y.abnV === abn || y.abnS === abn || y.abn === abn);
        const cur = song ? this.songAbn(song) : abn;
        if (this._audio && this.state.playAbn && (this.state.playAbn === abn || this.state.playAbn === cur)) { this._audio.pause(); this.setState({ playAbn: '' }); return; }   // 同一首：暫停（保留佇列與進度）
        if (this._audio && this._cur && song && this._cur.id === song.id && !this.state.playAbn) { this._audio.play().catch(() => {}); this.setState({ playAbn: cur, playerOn: true }); return; }   // 同一首暫停中：續播
        /* 從清單點播＝以目前篩選/排序的清單為佇列、從這首起接續播放；
           詳情面板等清單外的來源則把這首插到佇列最前面。 */
        if (song) this._queueFrom(this.filteredSongs ? this.filteredSongs() : this.state.songs, song);
        else { this._queue = null; this.setState({ playerOn: true, playerMin: false }); this._playAbnDirect(abn, '', ''); }
      },
      onQueueAdd: e => {   // ＋：加到播放清單尾端；沒有佇列就從這首開始
        if (e && e.stopPropagation) e.stopPropagation();
        const id = +e.currentTarget.dataset.id;
        const song = (this.state.songs || []).find(y => y.id === id); if (!song || !this.songAbn(song)) return;
        if (!this._queue || !this._queue.length) { this._queue = [song]; this._queueOrig = [song]; this._qIdx = 0; this.setState({ playerOn: true, playerMin: false }); this._playSong(song); this._bumpQ(); this._toast('開始播放：' + song.title); return; }
        if (this._queue.some(x => x.id === id)) { this._toast('已在清單裡'); return; }
        this._queue.push(song); if (this._queueOrig) this._queueOrig.push(song);
        this._preloadNext(); this._bumpQ(); this._toast('已加入清單（' + this._queue.length + '）');
      },
      onPlayerQueue: () => this.setState(st => ({ plOpen: !st.plOpen })),
      onQueueJump: e => { const i = +e.currentTarget.dataset.i; if (!this._queue || !this._queue[i]) return; this._qIdx = i; this._playSong(this._queue[i]); this._bumpQ(); },
      onQueueRemove: e => {
        if (e && e.stopPropagation) e.stopPropagation();
        const i = +e.currentTarget.dataset.i; const q = this._queue; if (!q || !q[i]) return;
        const removed = q.splice(i, 1)[0]; if (this._queueOrig) this._queueOrig = this._queueOrig.filter(x => x.id !== removed.id);
        if (!q.length) { this._queue = null; this._killAudio(); this.setState({ playAbn: '', playerCur: '', playerJkt: '', plPos: 0, plDur: 0 }); this._bumpQ(); return; }
        if (i < this._qIdx) this._qIdx--;
        else if (i === this._qIdx) { this._qIdx = Math.min(this._qIdx, q.length - 1); this._playSong(q[this._qIdx]); }
        this._preloadNext(); this._bumpQ();
      },
      onQueueClear: () => { this._queue = null; this._queueOrig = null; this._killAudio(); this.setState({ playAbn: '', playerCur: '', playerJkt: '', plOpen: false, plPos: 0, plDur: 0, playerOn: false, playerMin: false }); this._bumpQ(); },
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
        this.setState({ plFull: full }, () => { const a = this._audio; if (a) { a._fo = false; if (!full && a._st === 0 && a.duration > this._AC.start + 8 && a.currentTime < this._AC.start) { try { a.currentTime = this._AC.start; } catch (e) {} } } });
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
      onVocalPref: e => {   // 切換音源版本（虛擬／世界）；播放中則立即以新版本重播當前曲
        const p = e.currentTarget.dataset.v; if (!p) return;
        this._pref = p; this.setState({ vocalPref: p });
        if (this._cur && this.state.playAbn) this._playSong(this._cur);
      },
      onPlayerNext: () => { if (this._queue) this._onEnded(); },
      onPlayerPrev: () => { if (this._queue) { this._qIdx = (this._qIdx - 1 + this._queue.length) % this._queue.length; this._playSong(this._queue[this._qIdx]); } },
      onPlayerToggle: () => {
        if (!this._audio) return;
        if (this.state.playAbn) { this._audio.pause(); this.setState({ playAbn: '' }); }
        else { this._audio.play().catch(() => {}); this.setState({ playAbn: this._queue && this._queue[this._qIdx] ? this.songAbn(this._queue[this._qIdx]) : this.state.playAbn }); }
      },
      onPlayerMin: () => this.setState(st => ({ playerMin: !st.playerMin })),
      onPlayerStop: () => this._playerStop(),
      onDock: e => {
        const p = e.currentTarget.dataset.p;
        if (p === 'more') this.setState(st => ({ sheet: !st.sheet }));
        else this.go(p);
      },
      onSheetClose: () => this.setState({ sheet: false }),
      onStandby: () => this.go('x_standby'),   // 頁首的待機畫面按鈕
      onUnitGo: e => { this.setState({ page: 'gacha', gu: e.currentTarget.dataset.u, gp: 1, gq: '', gt: '' }); try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {} },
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
        if ((d.k === 'skill' || d.k === 's6') && v > 2.88) patch[d.k] = 2.88;   // 技能倍率＝時效值，上限 2.88
        if (d.k === 'gq' || d.k === 'gt') patch.gp = 1;
        if (d.k === 'sq' || d.k === 'ssort') patch.sp = 1;
        if (d.k === 'cq') patch.cp = 1;
        if (d.k === 'artQ') patch.artPage = 1;
        if (d.k === 'tq') patch.tutMore = false;   // 換搜尋詞就回到收合,不然展開狀態會黏著
        if (d.k === 'songKey') {
          const sg = this.songById(v);
          if (sg && sg.d && !sg.d[this.state.diff]) {
            patch.diff = ['M', 'X', 'H', 'N', 'E', 'A'].find(k => sg.d[k]) || this.state.diff;
          }
        }
        this.setState(patch);
        if (d.k === 'goal' || d.k === 'cur') { try { localStorage.setItem('sekai-app-' + (d.k === 'goal' ? 'goal' : 'cur'), String(v)); } catch (er) {} }
      },
      onSet: e => {
        const d = e.currentTarget.dataset, v = d.num ? +d.v : d.v;
        const patch = { [d.k]: v };
        if (d.k === 'gu' || d.k === 'gLive') patch.gp = 1;   // 換篩選要回第一頁,否則會停在空白頁
        if (d.k === 'su' || d.k === 'sv') patch.sp = 1;
        if (d.k === 'tcat') patch.tutMore = false;
        this.setState(patch);
      },
      onWNew: () => this.setState({ wForm: { kind: 'border', mode: 'tier_score', vals: {}, name: '' }, wBusy: '' }),
      /* 其他頁的「提醒我」：帶好訂閱表單再跳到帳號頁的偵測訂閱區（沒登入就先去登入，表單留著） */
      onLuProfile: () => { const d = this.state.luData; if (d) this.setState({ pfId: String(d.id) }); this.go('profile'); },
      onWatchGo: e => {
        e.stopPropagation && e.stopPropagation();
        const d = e.currentTarget.dataset, k = d.k, v = d.v || '', uid = this.state.pid || '';
        const P = {
          evEnd: { kind: 'schedule', mode: 'event_end', vals: { what: 'event_end', before_h: 24, end_kind: 'aggregate' }, name: '活動結算前 24 小時' },
          gaEnd: { kind: 'schedule', mode: 'gacha_end', vals: { what: 'gacha_end', before_h: 24, filter: v }, name: (v ? v + '・' : '') + '卡池結束前 24 小時' },
          gaStart: { kind: 'schedule', mode: 'gacha_start', vals: { what: 'gacha_start', before_h: 24, filter: v }, name: (v ? v + '・' : '') + '卡池開放前 24 小時' },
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
          in1000: { kind: 'border', mode: 'my_rank_in', vals: { board: 'event', tier: 1000, uid }, name: '我擠進 T1000' },
        }[v];
        if (!P) return;
        this.setState({ wForm: P, wBusy: (v !== 'tier1000' && !uid) ? '請先在首頁綁定 Player ID，或在下面自己填 uid' : '已帶入預設，確認後按建立' });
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
      /* 訊息寫進 admMsg 而不是 aiErr —— aiErr 只渲染在站內助手頁,
         管理後台是另一段模板,按失敗會完全沒有反應。 */
      onApprove: async e => {
        const id = e.currentTarget.dataset.id;
        this.setState({ admMsg: '處理中…' });
        try { await this.api('/admin/users/review', { method: 'POST', body: { id, status: 'approved' } });
              this.setState({ admMsg: '已核准。' }); this.loadAdmin(); }
        catch (er) { this.setState({ admMsg: '核准失敗：' + (er.message || '') }); }
      },
      onReject: async e => {
        const id = e.currentTarget.dataset.id;
        this.setState({ admMsg: '處理中…' });
        try { await this.api('/admin/users/review', { method: 'POST', body: { id, status: 'rejected' } });
              this.setState({ admMsg: '已拒絕。' }); this.loadAdmin(); }
        catch (er) { this.setState({ admMsg: '拒絕失敗：' + (er.message || '') }); }
      },
      onDashTab: e => { const v = e.currentTarget.dataset.v; this.setState({ dashTab: v }); this.loadDash(v); },
      onDashReload: () => this.loadDash(this.state.dashTab),
      onTutHint: () => this.setState(st => ({ tutHint: !st.tutHint })),
      onAiSend: () => this.loadAi().then(() => this.aiSend(this.state.admAsk)).catch(() => {}),
      onAiKey: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this.loadAi().then(() => this.aiSend(this.state.admAsk)).catch(() => {}); } },
      onAiMod: e => { const v = e.currentTarget.dataset.v; this.setState(st => ({ aiMod: st.aiMod === v ? '' : v })); },
      onAiPick: e => { const q = e.currentTarget.dataset.q || ''; this.setState({ admAsk: q, aiMod: '' });
        try { const el = document.querySelector('input[data-k="admAsk"]'); if (el) { el.focus(); el.setSelectionRange(q.length, q.length); } } catch (er) {} },
      onQaKind: e => { this.setState({ qaKind: e.currentTarget.dataset.v, qaOpen: null }); setTimeout(() => this.loadQa(), 0); },
      onQaOpen: e => this.openQa(e.currentTarget.dataset.id),
      onQaBack: () => { this.openQa(null); this.loadQa(); },
      onQaReload: () => this.loadQa(),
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
        if (d && d.ok) { this.setState({ qaReply: '', qaReplyTo: null }); this.openQa(id); }
        else if (d && d.message) this.setState({ qaMsg: d.message });
      },
      onQaAsk: async () => {
        const id = this.state.qaOpen, t = this.state.qaThread; if (!id || !t || this.state.qaBusy) return;
        this.setState({ qaBusy: true, qaMsg: '助手查資料中…（會用掉一次 AI 額度，通常 20～60 秒）' });
        try {
          /* 把主題與最近幾則回覆一起給它，回答才接得上脈絡；太長的截掉。 */
          const ctx = (this.state.qaPosts || []).filter(x => !x.deleted && !x.via_ai).slice(-3)
            .map(x => '・' + (x.author || '') + '：' + String(x.body || '').slice(0, 300)).join('\n');
          const q = '這是站上提問所的一個' + (t.kind === 'question' ? '提問' : '討論') + '，請用站上的資料回答，講重點、給數字與依據，不要客套。\n\n'
            + '標題：' + t.title + '\n內容：' + String(t.body || '').slice(0, 2000)
            + (ctx ? '\n\n最近的回覆：\n' + ctx : '');
          await this.loadAi(); const ans = await this.aiAsk(q);
          if (!ans) { this.setState({ qaBusy: false, qaMsg: '助手沒有給出回答，請稍後再試。' }); return; }
          const d = await this.api('/api/qa/' + encodeURIComponent(id) + '/reply', { method: 'POST', body: { body: ans, via_ai: 1 } });
          this.setState({ qaBusy: false, qaMsg: (d && d.ok) ? '' : ((d && d.message) || '送出失敗') });
          if (d && d.ok) this.openQa(id);
        } catch (e) { this.setState({ qaBusy: false, qaMsg: (e && e.message) || '助手呼叫失敗' }); }
      },
      onQaSolve: async () => { const id = this.state.qaOpen; const d = await this.qaSend('/api/qa/' + id + '/solve'); if (d && d.ok) this.openQa(id); },
      onQaLock: async () => { const id = this.state.qaOpen; const d = await this.qaSend('/api/qa/' + id + '/lock'); if (d && d.ok) this.openQa(id); },
      onQaDelete: async () => { const id = this.state.qaOpen; if (!confirm('確定刪除這個主題？')) return; const d = await this.qaSend('/api/qa/' + id + '/delete'); if (d && d.ok) { this.openQa(null); this.loadQa(); } },
      onQaDelPost: async e => { const id = this.state.qaOpen, pid = e.currentTarget.dataset.pid; if (!confirm('刪除這則回覆？')) return; const d = await this.qaSend('/api/qa/' + id + '/post/' + pid); if (d && d.ok) this.openQa(id); },
      onLayoutMove: e => { const d = e.currentTarget.dataset; this.layoutMove(d.scope, d.id, d.dir, d.scope === 'home' ? this.HOME_BLOCKS.map(b => b[0]) : (this._navSpecIds || [])); },
      onLayoutToggle: e => { const d = e.currentTarget.dataset; if (d.scope === 'nav' && (d.id === 'home' || d.id === 'account')) return; this.layoutToggle(d.scope, d.id); },
      onLayoutReset: () => { this.layoutSave({}); },
      onSongCalc: e => { const id = +e.currentTarget.dataset.id; this.setState({ songId: null, ctab: 'ep', songKey: id, epq: '' }); this.go('calc'); },
      onPidKey: e => { if (e.key === 'Enter') { e.preventDefault(); this.bindPid(); } },
      onCopyLink: () => this._copyLink(),
      onClearField: e => { const k = e.currentTarget.dataset.k; const patch = { [k]: '' }; if (k === 'sq') patch.sp = 1; if (k === 'gq') patch.gp = 1; if (k === 'cq') patch.cp = 1; if (k === 'dbq') patch.dbN = 48; this.setState(patch); },
      onDbClearFilters: () => { const p = this.state.page, patch = { dbq: '', dbN: 48 }; (this.URL_KEYS[p] || []).forEach(k => { if (k !== 'cdSort' && k !== 'stTab') patch[k] = (this._urlDefaults || {})[k]; }); this.setState(patch); },
      /* 首頁：通知膠囊、自訂面板、功能引導 */
      onNoticeGo: () => { this.markLogSeen(); this.go('whatsnew'); },
      onNoticeDismiss: e => { e.stopPropagation(); this.markLogSeen(); },
      onHomeCfg: () => this.setState(st => ({ homeCfg: !st.homeCfg })),
      onHkStart: () => this.hkStart(), onHkImport: () => this.hkImport(), onHkUndo: () => this.hkUndoCards(), onHkPublic: () => this.hkImport('public'),
      onHkDisconnect: () => { if (confirm('解除 Haruki 連結？匯入過的資料會留在這台裝置上。')) this.hkDisconnect(); },
      onHkGrantSet: () => this.hkGrantSet(),
      onHkGrantRevoke: () => { if (confirm('撤銷菜根機器人的讀取權限？之後 /豆森 與 烤森 就讀不到你的 Haruki 存檔。')) this.hkGrantRevoke(); },
      onCfgTab: e => this.setState({ homeCfgTab: e.currentTarget.dataset.v }),
      onStatToggle: e => this.layoutToggle('stats', e.currentTarget.dataset.v),
      onQuickToggle: e => this.quickToggle(e.currentTarget.dataset.v),
      onGuideOpen: () => this.setState({ guide: { step: 0 }, homeCfg: false }),
      onGuideNext: () => this.guideStep(1),
      onGuidePrev: () => this.guideStep(-1),
      onGuideClose: () => this.guideClose(),
      onGuideHide: e => this.setState({ guideHide: !!e.target.checked }),
      onGuideReset: () => { try { localStorage.removeItem('sekai-guide-hide'); } catch (e) {} this.setState({ guideHide: false, guide: { step: 0 }, homeCfg: false }); },
      onContribToggle: () => { try { if (localStorage.getItem('sekai-contrib') === '0') localStorage.removeItem('sekai-contrib'); else localStorage.setItem('sekai-contrib', '0'); } catch (e) {} this.setState({ contribV: (s.contribV || 0) + 1 }); },
      onTeleToggle: () => { try { if (localStorage.getItem('sekai-tele') === '0') localStorage.removeItem('sekai-tele'); else localStorage.setItem('sekai-tele', '0'); } catch (e) {} this.setState({ teleV: (s.teleV || 0) + 1 }); },
      onStatusReload: () => this.loadStatus(true),
      onRecapPick: e => { const b = e.currentTarget, v = b.dataset.v; this.setState({ recapEv: v }); this.loadRecap(v); try { b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } catch (err) {} },   // 手機橫滑列：選中的期數捲到中間
      onRecapTier: e => this.setState({ recapTier: +e.currentTarget.dataset.v }),
      onRecapShare: () => this._share({ url: this._linkTo('recap', { recapEv: s.recapEv || '' }) }, '已複製回顧連結'),
      onAccTau: e => this.setState({ accTau: e.currentTarget.dataset.v }),
      onAccEvGo: e => { const v = e.currentTarget.dataset.v; this.setState({ recapEv: v }); this.go('recap'); },
      onSecSave: async (e) => {
        const name = (e && e.currentTarget && e.currentTarget.dataset.name) || 'GEMINI_API_KEY', value = String(this.state.secVal || '').trim();
        if (!value) { this.setState({ secMsg: '先貼上金鑰' }); return; }
        this.setState({ secBusy: true, secMsg: '儲存中…' });
        try { const r = await this.api('/admin/secrets', { method: 'POST', body: { name, value } });
          this.setState({ secBusy: false, secVal: '', admSecrets: r.secrets || this.state.admSecrets, secMsg: '已加密保存，一分鐘內全站生效。可以按「測試」確認。' }); }
        catch (er) { this.setState({ secBusy: false, secMsg: '儲存失敗：' + ((er && er.message) || '') }); }
      },
      onSurveyStart: () => this.openSurvey(),
      onSurveyLater: () => { try { localStorage.setItem('sekai-survey-later', String(Date.now())); } catch (e) {} this.setState({ surveyV: (this.state.surveyV || 0) + 1 }); this._toast('之後可在「設定」頁最上面重新開始問卷', 3200); },
      onAsrJobToggle: async () => {
        const j = this.state.admAsrJob; if (!j) return;
        this.setState({ asrJobBusy: true });
        try { const r = await this.api('/admin/asr-job', { method: 'POST', body: { paused: !j.paused } }); this.setState({ asrJobBusy: false, admAsrJob: r }); }
        catch (er) { this.setState({ asrJobBusy: false, secMsg: '排程設定失敗：' + ((er && er.message) || '') }); }
      },
      onSecDel: async (e) => {
        const name = (e && e.currentTarget && e.currentTarget.dataset.name) || 'GEMINI_API_KEY';
        if (!window.confirm('確定刪除後台存的 ' + name + '？')) return;
        try { const r = await this.api('/admin/secrets', { method: 'POST', body: { name, value: '' } });
          this.setState({ admSecrets: r.secrets || this.state.admSecrets, secMsg: '已刪除。' }); }
        catch (er) { this.setState({ secMsg: '刪除失敗：' + ((er && er.message) || '') }); }
      },
      onYtiRun: async () => {
        this.setState({ ytiBusy: true, secMsg: '搜尋中…（10 首約 1,010 單位額度）' });
        try { const r = await this.api('/admin/yt-inst/run', { method: 'POST', body: { n: 10 } });
          this.setState({ ytiBusy: false, admYtInst: r, secMsg: r.quota ? '今天的 YouTube 額度用完了，明天會自動繼續' : '這次搜了 ' + (r.done || 0) + ' 首、找到 ' + (r.found || 0) + ' 首，還剩 ' + (r.left || 0) + ' 首' }); }
        catch (er) { this.setState({ ytiBusy: false, secMsg: '搜尋失敗：' + ((er && er.message) || '') }); }
      },
      onSecTest: async (e) => {
        if (e && e.currentTarget && e.currentTarget.dataset.name === 'YOUTUBE_API_KEY') {   // YouTube 金鑰：實際搜 1 首試試
          this.setState({ secBusy: true, secMsg: '測試中…（用 YouTube Data API 搜 1 首）' });
          try { const r = await this.api('/admin/yt-inst/run', { method: 'POST', body: { n: 1 } });
            this.setState({ secBusy: false, admYtInst: r, secMsg: r.skipped ? '還沒設定 YOUTUBE_API_KEY' : r.quota ? '金鑰可以用，但今天的額度用完了' : '可以用：搜了 ' + (r.done || 0) + ' 首、找到 ' + (r.found || 0) + ' 首' }); }
          catch (er) { this.setState({ secBusy: false, secMsg: '測試失敗：' + ((er && er.message) || '') }); }
          return;
        }
        this.setState({ secBusy: true, secMsg: '測試中…（呼叫一次 Gemini）' });
        try { const r = await this.api('/admin/diag/gemini');
          const c = r.call || {};
          this.setState({ secBusy: false, secMsg: c.ok ? '可以用：' + (c.model || r.model) + ' 有回應（' + r.key_shape + '）' : '金鑰有設，但呼叫失敗：' + (c.error || '').slice(0, 160) }); }
        catch (er) { this.setState({ secBusy: false, secMsg: '測試失敗：' + ((er && er.message) || '') }); }
      },
      onPipeCheck: async () => { try { await this.api('/admin/pipeline', { method: 'POST', body: {} }); this._toast('已重新查過資料管線'); this.loadStatus(true); } catch (e) { this._toast('重查失敗：' + ((e && e.message) || '')); } },
      onClearLocal: () => {
        if (!confirm('要清除這個瀏覽器裡本站的所有資料嗎？（綁定的 ID、勾選的收集、B30 成績、版面設定…）建議先匯出備份。')) return;
        try { Object.keys(localStorage).filter(k => k.startsWith('sekai-')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
        location.reload();
      },
      onNoticeRead: e => this.readNotice(e.currentTarget.dataset.id),
      onNoticeReadAll: () => this.readNotice(null),
      onNoticeReload: () => this.loadNotices(),
      onAiNew: () => this.loadAi().then(() => this.newChat()).catch(() => {}),
      onChatOpen: e => { const id = e.currentTarget.dataset.id; this.loadAi().then(() => this.openChat(id)).catch(() => {}); },
      onChatDel: e => { e.stopPropagation(); const id = e.currentTarget.dataset.id; this.loadAi().then(() => this.deleteChat(id)).catch(() => {}); },
      onAiClear: () => this.loadAi().then(() => this.newChat()).catch(() => {}),
      onApply: async () => {
        if (this.state.acApplyBusy) return;              // 後端有冷卻,連點只會換來 429
        /* 先把上一輪的檢查結果拿掉。它就顯示在錯誤訊息正下方,不清的話
           使用者會看到「送出失敗」配上一則「已找到這個遊戲帳號」——
           而那是他上次填錯的那組 id 的結果。 */
        this.setState({ acCheck: null });
        const uid = String(this.state.applyUid || '').replace(/\D/g, '');
        const lv = String(this.state.applyLv || '').trim() === '' ? null : +this.state.applyLv;
        /* 前端先擋一次,純粹是為了不浪費使用者的冷卻額度 ——
           真正的驗證在後端,這裡擋不住的東西那邊照樣會擋。 */
        if (!/^\d{15,20}$/.test(uid)) { this.setState({ wBusy: '玩家 id 應為 15～20 位數字。' }); return; }
        if (lv != null && !(lv >= 1 && lv <= 999)) { this.setState({ wBusy: '玩家等級應為 1～999 的整數（也可以留空）。' }); return; }
        this.setState({ acApplyBusy: true, wBusy: '送出中…' });
        try {
          const r = await this.api('/api/apply', { method: 'POST',
            body: { uid, level: lv, note: this.state.applyNote || '' } });
          const passed = !!(r && r.status === 'approved');
          this.setState({ acCheck: (r && r.check) || null,
            wBusy: passed ? '查到帳號，已自動核准，歡迎使用！' : '已送出。目前查不到這個帳號，系統會再確認一次並通知管理員。' });
          await this.loadMe();
          if (passed) this._toast('帳號已核准');
        } catch (e) { this.setState({ wBusy: '送出失敗：' + (e.message || '') }); }
        this.setState({ acApplyBusy: false });
      },
      /* 兩支都要防連點:比對次數是有限的(每組碼 5 次、累計 40 次),
         而且每一次都是一輪外部抓取,連點等於替使用者把額度燒掉。 */
      /* 截圖辨識卡庫。為什麼這個用途值得用辨識:後排加成的公式不需要認出「是哪一張卡」,
         只要角色、稀有度、專精、技能等級 —— 前三樣都印在卡片上,角色是 26 選 1,
         比在 1,249 張裡認出特定一張容易得多。
         而且辨識出來的每張卡帶著自己的 MR/SL,比「全隊假設 MR5/SL4」更接近真實。
         代價:這會用掉一次你的 AI 額度,而且限定卡的 +20% 認不出來(那需要確切卡號)。 */
      /* 截圖辨識卡庫。兩段式,因為兩件事該由不同的東西做:

         ① 模型負責「看得懂畫面」—— 每一格的位置(正規化座標)、角色、稀有度、屬性、
            專精、技能等級。這些不依賴版面,換手機、換解析度都不受影響。
         ② 瀏覽器負責「認出是哪張卡」—— 依模型給的座標裁圖、算指紋、跟官方縮圖比。

         為什麼不讓模型直接說是哪張卡:實測它做不到。CLIP 在 1,249 張裡選 1,
         第一名與第二名的相似度只差 0.001~0.01,等於分不出來;要模型記住 1,249 張
         卡的長相更不可能。但反過來,模型給的三個約束(角色×稀有度×屬性)會把候選
         縮到中位數 2 張 —— 指紋只要在這兩張之間分勝負就好,那是它做得到的事。 */
      /* 一次可以選好幾張：排隊逐張跑，同一條進度條顯示第幾張。
         結果本來就會累加去重，所以逐張呼叫既有流程就好。 */
      onWlsShot: async e => {
        const files = Array.prototype.slice.call(e.currentTarget.files || []);
        e.currentTarget.value = '';
        if (!files.length || this.state.wlsShotBusy) return;
        // 一批截圖算一次操作:先開,再逐張跑;開不了(額度用完)就把後端的理由顯示出來
        try { this._wlsOp = await this.aiOpStart('scan'); }
        catch (err) { this.setState({ wlsShotMsg: (err && err.message) || '無法開始辨識' }); return; }
        for (let i = 0; i < files.length; i++) {
          await this.wlsScanOne(files[i], i + 1, files.length);
        }
      },
      onWlsFilter: e => this.setState({ wlsFilter: e.currentTarget.dataset.v }),
      onWlsHelp: () => this.setState(st => ({ wlsHelp: !st.wlsHelp })),
      onWlsEvOpen: () => this.setState(st => ({ wlsEvOpen: !st.wlsEvOpen })),
      onWlsClearShot: () => this.setState({ wlsScan: null, wlsShotMsg: '已清除辨識結果。' }),
      /* 把辨識到的卡寫進站上的「我的持有卡」(收集率頁那份,localStorage bitmap)。
         只加不減 —— 截圖只證明「這幾張你有」,證明不了「其他的你沒有」,
         拿它去覆蓋整份清單會把使用者先前手動勾的紀錄清掉。 */
      onWlsImportOwn: () => {
        const scan = this.state.wlsScan || [];
        const ids = Array.from(new Set(scan.map(x => x.cardId).filter(x => x != null)));
        if (!ids.length) { this.setState({ wlsShotMsg: '辨識結果中沒有已認出卡號的卡，無可導入的項目。' }); return; }
        if (!this._own) this.ownLoad();
        const own = this.ownSet();
        let add = 0;
        ids.forEach(id => { if (!own.has(id)) { own.add(id); add++; } });
        this.ownSave();
        /* 專精與技能等級一起存下來,「從卡庫導入」才有東西可以讀回去。
           只存這一次真的讀到的,不要替沒掃到的卡編一個預設值 ——
           那會讓之後分不出「掃過而且是 MR0」與「根本沒掃過」。 */
        const lv = this.lvAll();
        scan.forEach(x => {
          if (x.cardId == null) return;
          lv[x.cardId] = [Math.min(5, Math.max(0, Math.round(+x.master_rank || 0))),
                          Math.min(4, Math.max(1, Math.round(+x.skill_level || 1)))];
        });
        this.lvSave();
        const unsure = scan.filter(x => x.cardId != null && !x.sure).length;
        this.setState({ wlsShotMsg:
          '已導入我的卡庫：新增 ' + add + ' 張'
          + (ids.length - add ? '（另有 ' + (ids.length - add) + ' 張原本就勾過）' : '')
          + '，目前持有 ' + own.size + ' 張。'
          + '這 ' + ids.length + ' 張的專精與技能等級也一併存下，下次按「從卡庫導入」即可直接帶回，不必再耗用一次 AI 額度。'
          + (unsure ? '其中 ' + unsure + ' 張為「待確認」，請至收集率頁核對。' : '')
          + '（只會新增，不會取消原本已勾選的卡。）' });
      },
      onWlsEv: e => this.setState({ wlsEv: +e.currentTarget.dataset.v || null, wlsCh: '', wlsEvOpen: false }),
      /* 反向:把「我的持有卡」倒進辨識池。掃過一次、導進卡庫之後,
         之後每一期 WL 都可以直接叫回來算,不必為了同一份資料再截圖一次。
         沒存過等級的卡就退回上面那兩個假設值,並且把張數講出來 ——
         使用者要知道有多少張是真的讀過的、多少張是套來的。 */
      onWlsFromOwn: async () => {
        await this.loadCards();
        if (!this._own) this.ownLoad();
        const own = this.ownSet(), lv = this.lvAll();
        const cards = this.state.rateCards || [];
        if (!own.size) {
          this.setState({ wlsShotMsg: '「我的持有卡」目前是空的：請先上傳截圖辨識後按「導入我的卡庫」，或到收集率頁勾選。' });
          return;
        }
        const nOf = {}; (this.state.rateChars || []).forEach(c => { nOf[c[0]] = c[1]; });
        const mrD = Math.min(5, Math.max(0, Math.round(+this.state.wlsMR)));
        const slD = Math.min(4, Math.max(1, Math.round(+this.state.wlsSL)));
        let real = 0;
        const out = cards.filter(c => own.has(c[0])).map(c => {
          const e = lv[c[0]]; if (e) real++;
          return { character: nOf[c[1]] || '', characterId: c[1], rarity: c[2], attr: c[3],
            master_rank: e ? e[0] : mrD, skill_level: e ? e[1] : slD,
            cardId: c[0], cardName: c[7], sure: true };
        });
        const { merged, dup } = this.wlsMerge(this.state.wlsScan || [], out);
        this.setState({ wlsScan: merged, wlsPool: 'scan', wlsShotMsg:
          '從卡庫導入 ' + out.length + ' 張'
          + (dup ? '（與已有的辨識結果重複 ' + dup + ' 張，已合併）' : '')
          + '：其中 ' + real + ' 張帶有實際讀到的專精與技能等級，'
          + (out.length - real
              ? '另外 ' + (out.length - real) + ' 張沒有記錄，先套用上方的 MR' + mrD + '／SLv.' + slD + '。'
              : '全部都是實際讀到的。')
          + '目前池內共 ' + merged.length + ' 張。' });
      },
      onWlsCh: e => this.setState({ wlsCh: +e.currentTarget.dataset.v || 0 }),
      // 終章：隊長角色／異色數（data-k 指定欄位）、主隊五格（data-i 第幾格、data-f 哪一欄）、稱號開關
      onWlsFin: e => { const d = e.currentTarget.dataset, v = +(d.v != null ? d.v : e.target.value) || 0;
        const patch = { [d.k]: v }; this.setState(patch); this.wlsFinSave(patch); },
      onWlsFm: e => { const d = e.currentTarget.dataset, i = +d.i, slots = this.wlsFmSlots();
        if (!slots[i]) return;
        if (d.f === 'lim') slots[i].lim = slots[i].lim ? 0 : 1; else slots[i][d.f] = +e.target.value || 0;
        this.setState({ wlsFm: slots }); this.wlsFinSave({ wlsFm: slots }); },
      onWlsFtitle: () => { const patch = { wlsFtitle: this.state.wlsFtitle === false }; this.setState(patch); this.wlsFinSave(patch); },
      onWlsPool: e => this.setState({ wlsPool: e.currentTarget.dataset.v }),
      onArtUnit: e => this.setState({ artUnit: e.currentTarget.dataset.v, artChar: 'all', artPage: 1 }),
      onArtChar: e => this.setState({ artChar: e.currentTarget.dataset.v, artPage: 1 }),
      onArtRar: e => this.setState({ artRar: e.currentTarget.dataset.v, artPage: 1 }),
      onArtSup: e => this.setState({ artSup: e.currentTarget.dataset.v, artPage: 1 }),
      onArtSrv: e => {
        const v = e.currentTarget.dataset.v;
        // 換服等於換一整份清單,篩選條件的角色 id 兩服通用但頁碼一定要歸零
        this.setState({ artSrv: v, artPage: 1 });
        if (v === 'jp') this.loadCardsJP();
      },
      onArtPrev: () => this.setState(st => ({ artPage: Math.max(1, (+st.artPage || 1) - 1) })),
      onArtNext: () => this.setState(st => ({ artPage: (+st.artPage || 1) + 1 })),
      onSysToggle: e => {
        const k = e.currentTarget.dataset.k;
        this.setState(st => ({ sysOpen: Object.assign({}, st.sysOpen, { [k]: !(st.sysOpen || {})[k] }) }));
      },
      onBuy: async e => {
        if (this.state.crBusy) return;
        const plan = e.currentTarget.dataset.plan;
        this.setState({ crBusy: true, crMsg: '建立訂單…' });
        try {
          const r = await this.api('/api/credits/order', { method: 'POST', body: { plan } });
          this.setState({ crMsg: (r && r.note) || '訂單已建立。' });
          await this.loadCredits();
        } catch (er) { this.setState({ crMsg: er.message || '建立訂單失敗' }); }
        this.setState({ crBusy: false });
      },
      onCancelOrder: async e => {
        if (this.state.crBusy) return;
        const id = e.currentTarget.dataset.id;
        this.setState({ crBusy: true, crMsg: '取消中…' });
        try { await this.api('/api/credits/cancel', { method: 'POST', body: { id } });
              this.setState({ crMsg: '已取消。' }); await this.loadCredits(); }
        catch (er) { this.setState({ crMsg: er.message || '取消失敗' }); }
        this.setState({ crBusy: false });
      },
      onConfirmOrder: async e => {
        const id = e.currentTarget.dataset.id;
        this.setState({ admMsg: '入帳中…' });
        try { const r = await this.api('/admin/credits/confirm', { method: 'POST', body: { id } });
              this.setState({ admMsg: '已入帳 ' + ((r && r.order && r.order.points) || '') + ' 點。' });
              this.loadAdmin(); }
        catch (er) { this.setState({ admMsg: '入帳失敗：' + (er.message || '') }); }
      },
      onVerifyStart: async () => {
        if (this.state.acVerifyBusy) return;
        this.setState({ acVerifyBusy: true, acVerifyMsg: '取得驗證碼…' });
        try {
          const r = await this.api('/api/apply/verify-start', { method: 'POST', body: {} });
          this.setState({ acNonce: (r && r.nonce) || '', acVerifyMsg: '' });
        } catch (e) { this.setState({ acVerifyMsg: e.message || '取得失敗' }); }
        this.setState({ acVerifyBusy: false });
      },
      onVerifyCheck: async () => {
        if (this.state.acVerifyBusy) return;
        this.setState({ acVerifyBusy: true, acVerifyMsg: '比對中…' });
        try {
          const r = await this.api('/api/apply/verify-check', { method: 'POST', body: {} });
          this.setState({ acVerifyMsg: (r && r.message) || '' });
          if (r && r.matched) await this.loadMe();
        } catch (e) { this.setState({ acVerifyMsg: e.message || '比對失敗' }); }
        this.setState({ acVerifyBusy: false });
      },
      onPush: async () => {
        this.setState({ acSyncMsg: '上傳中…' });
        try { const n = await this.pushCloud(); this.setState({ acSyncMsg: '已上傳 ' + n + ' 項設定。' }); }
        catch (e) { this.setState({ acSyncMsg: '上傳失敗：' + (e.message || '') }); }
      },
      onPull: async () => {
        this.setState({ acSyncMsg: '載入中…' });
        try { await this.pullCloud(); this.setState({ acSyncMsg: '已從雲端載入（只補上本機沒有的項目）。重新整理後生效。' }); }
        catch (e) { this.setState({ acSyncMsg: '載入失敗：' + (e.message || '') }); }
      },
      onPreset: e => this.applyPreset(e.currentTarget.dataset.v),
      onPlanTier: e => { const d = e.currentTarget.dataset, goal = +d.v || 0; this.setState({ planTier: +d.rank || 0, goal }); try { localStorage.setItem('sekai-app-goal', String(goal)); } catch (e2) {} },
      onPlanCur: () => { const pd = this.state.pdata || {}; if (pd.myScore == null) { this._toast('還沒對到你的名次'); return; } this.setState({ cur: pd.myScore }); try { localStorage.setItem('sekai-app-cur', String(pd.myScore)); } catch (e) {} },
      onGcDays: e => this.setState({ gcDays: +e.currentTarget.dataset.v || 0 }),
      onFav: e => { try { const d = JSON.parse(e.currentTarget.dataset.fav || '{}'); if (d.kind && d.id != null) this.toggleFav(d); } catch (e2) {} },
      /* 移除收藏：沒有確認，所以給一個「復原」（暫存被移除的那一筆，按了放回原位） */
      onFavRemove: e => { const k = e.currentTarget.dataset.k; const cur = this.state.favs || [], gone = cur.find(f => f.k === k); const next = cur.filter(f => f.k !== k); this.setState({ favs: next }); try { localStorage.setItem('sekai-fav', JSON.stringify(next)); } catch (e2) {}
        if (gone) this._toastUndo('已移除「' + (gone.n || '收藏') + '」', () => { const back = (this.state.favs || []).filter(f => f.k !== gone.k).concat([gone]); this.setState({ favs: back }); try { localStorage.setItem('sekai-fav', JSON.stringify(back)); } catch (e3) {} }); },
      onCalcSave: () => {
        const name = (window.prompt('幫這組設定取個名字', '') || '').trim(); if (!name) return;
        const s = this.state, v = { power: s.power, bonus: s.bonus, energy: s.energy, skill: s.skill, s6: s.s6, mode: s.mode, songKey: s.songKey, diff: s.diff, goal: s.goal, cur: s.cur, scoreMode: s.scoreMode, planHrs: s.planHrs };
        const next = (s.calcPresets || []).filter(p => p.n !== name).concat([{ n: name, t: Date.now(), v }]).slice(-12);
        this.setState({ calcPresets: next }); try { localStorage.setItem('sekai-calc-presets', JSON.stringify(next)); } catch (e) {}
        this._toast('已儲存「' + name + '」');
      },
      onCalcLoad: e => { const n = e.currentTarget.dataset.n, p = (this.state.calcPresets || []).find(x => x.n === n); if (!p) return; this.setState(Object.assign({ preset: '' }, p.v || {})); this._toast('已套用「' + n + '」'); },
      onCalcDel: e => { const n = e.currentTarget.dataset.n; if (!window.confirm('刪除「' + n + '」？')) return; const next = (this.state.calcPresets || []).filter(x => x.n !== n); this.setState({ calcPresets: next }); try { localStorage.setItem('sekai-calc-presets', JSON.stringify(next)); } catch (e2) {} },
      onReloadEp: () => this.loadEpSongs(true),
      onColTab: e => this.setState({ colTab: e.currentTarget.dataset.v, cp: 1, cq: '' }),

      /* ---------- 分析中心 ---------- */
      onWlCh: e => this.setState({ wlCh: +e.currentTarget.dataset.v, wlOpen: 0, wlMoreB: false, wlMoreR: false }),
      onWlTier: e => this.setState({ wlTier: +e.currentTarget.dataset.v }),
      onWlRow: e => { const r = +e.currentTarget.dataset.r; this.setState(s2 => ({ wlOpen: s2.wlOpen === r ? 0 : r })); },
      onWlRule: () => this.setState(s2 => ({ wlRuleOpen: !s2.wlRuleOpen })),
      onWlMoreB: () => this.setState({ wlMoreB: true }),
      onWlMoreR: () => this.setState({ wlMoreR: true }),
      onPastWlCh: e => this.setState({ pastWlCh: +e.currentTarget.dataset.v }),
      onAnaTab: e => this.setState({ anaTab: e.currentTarget.dataset.v }),
      onAnaTier: e => this.setState({ anaTier: +e.currentTarget.dataset.v }),
      onAnaMoreB: () => this.setState({ anaMoreB: true }),
      onSysMore: () => this.setState({ sysMore: true }),
      // 詳情卡在挑選清單上方：選完自動捲上去，不然點了像沒反應
      onAnaPick: e => this.setState({ anaUid: e.currentTarget.dataset.uid, anaQ: '' }, () => setTimeout(() => { const el = document.getElementById('ana-detail'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30)),
      onAnaMe: () => { if (!this.state.pid) { this._toast('請先到設定綁定 Player ID'); return; } this.setState({ anaUid: this.state.pid }, () => setTimeout(() => { const el = document.getElementById('ana-detail'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30)); },
      onHisPick: e => {
        const uid = e.currentTarget.dataset.uid;
        this.setState({ hisInput: uid });
        this.loadHistory(uid, this.state.hisSpan);
      },
      onHisGo: () => this.loadHistory(this.state.hisInput, this.state.hisSpan),
      onHisSpan: e => {
        const v = e.currentTarget.dataset.v;
        this.setState({ hisSpan: v === 'all' ? 'all' : +v, hisOnly: '' });
      },
      onHisMe: () => {
        const id = this.state.pid || '';
        if (!id) { this.setState({ hisErr: '請先在首頁綁定你的玩家 ID' }); return; }
        this.setState({ hisInput: id });
        this.loadHistory(id, this.state.hisSpan);
      },

      /* ---------- 收集率 ---------- */
      onRateReload: () => { this.setState({ rateCards: [], rateErr: '' }); this.loadCards(); },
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
      onRateFil: () => this.setState(s2 => ({ rateFilOpen: !s2.rateFilOpen })),
      onRateStat: () => this.setState(s2 => ({ rateStatOpen: !s2.rateStatOpen })),
      // 只影響目前篩選出來的卡，不會誤傷其他分類
      onRateAll: () => { const o = this.ownSet(); this.rateFiltered().forEach(c => o.add(c[0])); this.ownSave(); },
      onRateNone: () => { const o = this.ownSet(); this.rateFiltered().forEach(c => o.delete(c[0])); this.ownSave(); },
      onRateWipe: () => {
        if (!confirm('確定要清空全部持有紀錄嗎？此動作無法復原。')) return;
        this._own = new Set(); this.ownSave(); this.setState({ rMsg: '已清空全部紀錄' });
      },
      // 從已綁定玩家的公開資料帶入隊伍與展示卡（API 只公開這 14 張）
      onRateSync: () => {
        const ids = ((this.state.pdata || {}).seenCards) || [];
        if (!ids.length) { this.setState({ rMsg: '沒有可帶入的卡片，請先在首頁綁定玩家 ID' }); return; }
        const o = this.ownSet(); let add = 0;
        ids.forEach(id => { if (!o.has(id)) { o.add(id); add++; } });
        this.ownSave();
        this.setState({ rMsg: '已帶入 ' + add + ' 張（公開資料僅含隊伍與展示卡共 ' + ids.length + ' 張）' });
      },
      onRateCopy: () => {
        const code = this.ownCode();
        if (!code) { this.setState({ rMsg: '目前沒有勾選任何卡片' }); return; }
        try { navigator.clipboard.writeText(code); this.setState({ rMsg: '備份碼已複製到剪貼簿（' + code.length + ' 字元）' }); }
        catch (e) { this.setState({ rCode: code, rMsg: '請手動複製下方欄位的備份碼' }); }
      },
      onRateLoadCode: () => {
        const code = (this.state.rCode || '').trim();
        if (!code) { this.setState({ rMsg: '請先貼上備份碼' }); return; }
        const prev = new Set(this.ownSet());          // 先留底，解析失敗才能真的還原
        this.ownFromCode(code);
        const after = this.ownSet().size;
        if (!after && prev.size) { this._own = prev; this.setState({ rMsg: '備份碼無法解析，已保留原本紀錄' }); return; }
        this.ownSave();
        this.setState({ rMsg: '已還原 ' + after + ' 張持有紀錄' });
      },
      // 換期數要重新抓(force),不然會被「已載入過就不重抓」擋下來
      onTrendN: e => { const v = e.currentTarget.dataset.v; this.setState({ trendN: v, trend: null }, () => this.loadTrend(true)); },
      onRankTab: e => {
        const v = e.currentTarget.dataset.v;
        this.setState({ rankTab: v });
        // 用 loadEvList 回傳的清單決定要載哪一期，不讀剛 setState 的 this.state（可能還沒生效）
        if (v === 'past') this.loadEvList().then(list => {
          const id = this.state.pastEv || String(((list || []).find(x => new Date(x.aggregate_at || x.closed_at || x.start_at).getTime() <= Date.now()) || (list || [])[0] || {}).id || '');
          if (id) this.loadPast(id);
        });
        else if (v === 'trend') this.loadTrend();
      },
      onPastEv: e => { const v = e.target.value; this.setState({ pastEv: v }); this.loadPast(v); },
      // 直接輸入期數或活動名稱；純數字且該期存在就立刻載入
      // 停手 400ms 才查：以前每打一個字就抓一次（輸入 150 會依序抓第 1、15、150 期）
      onPastSearch: e => {
        const q = e.target.value; this.setState({ pastQuery: q });
        clearTimeout(this._pastQT);
        this._pastQT = setTimeout(() => { if (this.state.pastQuery !== q) return; const hit = this.findEv(q); if (hit) { this.setState({ pastEv: String(hit.id) }); this.loadPast(hit.id); } }, 400);
      },
      onPastKey: e => {
        if (e.key !== 'Enter') return;
        const hit = this.findEv(e.target.value);
        if (hit) { this.setState({ pastEv: String(hit.id), pastQuery: '' }); this.loadPast(hit.id); }
        else this.setState({ pastErr: '找不到符合的活動，試著輸入期數（例：150）' });
      },
      onPastStep: e => {
        const d = +e.currentTarget.dataset.d, list = this.state.evList || [];
        const i = list.findIndex(x => String(x.id) === String(this.state.pastEv));
        const nx = list[(i < 0 ? 0 : i) + d];   // list 由新到舊：+1 = 更舊一期
        if (nx) { this.setState({ pastEv: String(nx.id), pastQuery: '' }); this.loadPast(nx.id); }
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
        if (x) this.setState({ colPick: Object.assign({ kind }, x) });
      },
      onColClose: () => this.setState({ colPick: null }),
      /* 圖鑑類分頁共用：搜尋、篩選籤、顯示更多、詳情 */
      onDbField: e => this.setState({ dbq: e.target.value, dbN: 48 }),
      onDbChip: e => { const d = e.currentTarget.dataset; const patch = { [d.k]: d.num ? +d.v : d.v, dbN: 48 }; if (d.k === 'fixGenre') patch.fixSub = 0; if (d.k === 'cdUnit') patch.cdChar = 0; if (d.k === 'mstUnit') patch.mstChar = 0; this.setState(patch); },
      onDbMore: () => this.setState(st => ({ dbN: (st.dbN || 48) + 48 })),
      onReload: () => { try { location.reload(); } catch (e) {} },
      /* 相關連結：關掉目前的視窗、換頁、再套篩選（go() 進圖鑑頁會先清掉搜尋，所以 patch 要在它之後） */
      // 榜線資料庫的列：點了直接看那一期的歷代排名（最終前百＋各段榜線）
      onBdbRow: e => { const id = e.currentTarget.dataset.id; if (!id) return; this.go('rank'); this.setState({ rankTab: 'past', pastEv: id, pastQuery: '' }); this.loadEvList(); this.loadPast(id); },
      onBdbClear: () => this.setState({ bdbType: [], bdbUnit: [], bdbDays: [], bdbAttr: [], bdbChara: [] }),
      onDbRelated: e => {
        const d = e.currentTarget.dataset; let patch = {};
        try { patch = JSON.parse(d.patch || '{}'); } catch (er) {}
        this.setState({ dbPick: null, songId: null, gachaGid: null });
        this.go(d.p);
        this.setState(Object.assign({ dbN: 48 }, patch));
      },
      onErrClose: () => this.setState({ errBar: false }),
      onDbPick: e => { const d = e.currentTarget.dataset; this.setState({ dbPick: { kind: d.kind, id: d.num ? +d.id : d.id } }); if (d.kind === 'card') { this.loadCardParams(); this.setState({ cardLv: 0 }); if (this.SRV !== 'jp') { this.loadEvInfo(); this.loadCostumes(); } } },
      onCardLv: e => this.setState({ cardLv: +e.currentTarget.value || 0 }),
      /* 豆森對話：勾選／家具擁有紀錄 */
      onMstToggle: e => { const id = +e.currentTarget.dataset.id, d = Object.assign({}, this.state.mstDone || {}); if (d[id]) delete d[id]; else d[id] = 1; this.mstSave('mstDone', 'sekai-mst-done', d); },
      onMstOwn: e => { e.stopPropagation(); const id = +e.currentTarget.dataset.id, o = Object.assign({}, this.state.mstOwn || {}); if (o[id]) delete o[id]; else o[id] = 1; this.mstSave('mstOwn', 'sekai-mst-own', o); },
      onMstFix: e => { e.stopPropagation(); this.setState({ dbPick: { kind: 'fix', id: +e.currentTarget.dataset.id } }); },
      onMstDoneAll: e => {
        e.stopPropagation();
        const key = e.currentTarget.dataset.key, d = this.state.mst; if (!d || !key) return;
        const [k, v] = key.split(':'), done = Object.assign({}, this.state.mstDone || {});
        const ids = (this._mstFiltered || d.rows).filter(r => r[2].some(c => c[0] === k && String(c[1]) === v)).map(r => r[0]);
        const allDone = ids.every(i => done[i]);
        ids.forEach(i => { if (allDone) delete done[i]; else done[i] = 1; });
        this.mstSave('mstDone', 'sekai-mst-done', done);
        this._toast(allDone ? '已取消 ' + ids.length + ' 則的勾選' : '已勾選 ' + ids.length + ' 則對話');
      },
      onMstClear: () => { if (!confirm('清除這台裝置上「豆森對話」的全部勾選與家具擁有紀錄？')) return; this.mstSave('mstDone', 'sekai-mst-done', {}); this.mstSave('mstOwn', 'sekai-mst-own', {}); this._toast('已清除'); },
      onDbClose: () => this.setState({ dbPick: null }),
      onDbPrev: () => this.dbPickStep(-1),
      onDbNext: () => this.dbPickStep(1),
      onDbGo: e => { const p = e.currentTarget.dataset.p; this.setState({ dbPick: null }); if (p) this.go(p); },
      onKbHelp: () => this.setState(st => ({ kbHelp: !st.kbHelp })),
      /* 劇情閱讀器 */
      onStTab: e => this.setState({ stTab: e.currentTarget.dataset.v, stEvent: 0, dbq: '', dbN: 48, stFindRes: null }),
      onStFindInput: e => this.setState({ stFindQ: e.currentTarget.value }),
      onStFindGo: () => this.stFindRun(this._stFindRows || [], this.state.stFindQ),
      onStFindKey: e => { if (e.key === 'Enter') { const v = e.currentTarget.value; this.setState({ stFindQ: v }); this.stFindRun(this._stFindRows || [], v); } },
      onStEvent: e => this.setState({ stEvent: +e.currentTarget.dataset.id, dbq: '', stFindRes: null }),
      onStBack: () => this.setState({ stEvent: 0 }),
      onStOpen: e => {
        const d = e.currentTarget.dataset, k = d.kind;
        /* 劇本在 storage.sekai.best 是 .asset（內容是 JSON），不是 .json —— 2026-09-17 用 GitHub Runner 實測：
           event_story/{abn}/scenario/{sid}.asset、character/member/{abn}/{sid}.asset、scenario/profile/{sid}.asset 都是 200，
           同路徑換 .json 一律 404。目錄不加 _rip。 */
        const paths = this.stPaths(k, d);
        const voiceDir = k === 'card' ? 'sound/card_scenario/voice' : k === 'talk' ? 'sound/actionset/voice' : 'sound/scenario/voice';
        this.stOpen(k, d.title || d.sid, d.sub || '', paths, voiceDir);
      },
      onRdClose: () => { this.stStopVoice(); this.setState({ rd: null }); },
      onRdVoice: e => this.stVoice(+e.currentTarget.dataset.i),
      onDbReload: () => { const p = this.state.page, k = this.DB_KEY[p]; if (!k) return; this.setState({ dbErr: '', [k]: null }, () => this.go(p)); },
      onOstPlay: e => this.ostToggle(+e.currentTarget.dataset.id),
      onOstAll: e => this.ostToggle(0, e.currentTarget.dataset.v === 'shuffle'),
      onOstStop: () => this.ostStop(),
      /* 猜角色／猜封面 */
      onQzChip: e => { const d = e.currentTarget.dataset, k = d.k; let v = d.num ? +d.v : d.v;
        if (k === 'qzUnits' || k === 'qzRar') { const cur = this.state[k] || []; v = cur.includes(v) ? cur.filter(x => x !== v) : cur.concat([v]); }
        this.setState({ [k]: v }); },
      onQzStart: () => this.qzStart(this.state.page === 'guesswho' ? 'who' : 'jacket'),
      onQzPick: e => this.qzAnswer(+e.currentTarget.dataset.id),
      onQzNext: () => this.qzNext(),
      onQzQuit: () => this.qzQuit(),
      /* 貼圖製作器 */
      stkRef: el => { if (el) { this._stkCanvas = el; this.stkDraw(); } },
      onStkTab: e => this.setState({ stkTab: e.currentTarget.dataset.v }),
      onStkChar: e => { const v = +e.currentTarget.dataset.v; this.setState({ stkChar: v === this.state.stkChar ? 0 : v, stkN: 48 }); },
      onStkQ: e => this.setState({ stkq: e.target.value, stkN: 48 }),
      onStkMore: () => this.setState(st => ({ stkN: (st.stkN || 48) + 48 })),
      onStkPick: e => { const abn = e.currentTarget.dataset.abn, x = (this.state.stamps || []).find(y => y.abn === abn); if (!x) return;
        this.stkSetBase({ kind: 'stamp', url: this.ASSET + '/stamp/' + abn + '/' + abn + '.webp', name: x.name }, this.CHARA_COLOR[x.cid] || ''); },
      onStkUpload: e => { const f = e.target.files && e.target.files[0]; if (!f) return; this.stkSetBase({ kind: 'upload', url: URL.createObjectURL(f), name: f.name }); e.target.value = ''; },
      onStkField: e => { const d = e.currentTarget.dataset, v = d.num ? +e.target.value : e.target.value; this.setState({ stk: Object.assign({}, this.state.stk, { [d.k]: v }) }); },
      onStkFont: e => this.setState({ stk: Object.assign({}, this.state.stk, { font: e.currentTarget.dataset.v }) }),
      onStkBg: () => this.setState({ stk: Object.assign({}, this.state.stk, { bg: this.state.stk.bg === 'white' ? 'transparent' : 'white' }) }),
      onStkSave: () => this.stkExport('save'),
      onStkCopy: () => this.stkExport('copy'),
      onTheme: e => this.cycleTheme(e),
      onHpFab: () => this.loadHelp().then(() => this.hpToggle()).catch(() => this._toast('客服視窗載入失敗，請重新整理')),
      onSrvMenu: e => { if (e) e.stopPropagation(); this.setState(st => ({ srvMenu: !st.srvMenu })); },
      onSrvClose: () => this.setState({ srvMenu: false }),
      onSrvPick: e => { const v = e.currentTarget.dataset.v; this.setSrv(v); },
      /* 日服現況在台服模式下的「完整排名／查名次」：先把整站切到日服再進那一頁，不然會打開台服的排名與查詢 */
      onJnSrvGo: e => { const p = e.currentTarget.dataset.p; if (!p) return; if (this.SRV === 'jp') { this.go(p); return; }
        try { localStorage.setItem('sekai-srv', 'jp'); } catch (err) {}
        const u = new URL(location.href); u.searchParams.set('srv', 'jp'); u.searchParams.set('page', p); this.setState({ srvSwitching: 'jp' }); setTimeout(() => location.assign(u.toString()), 260); },
      onSrvTw: () => this.setSrv('tw'),
      onLangPick: e => { const v = e.currentTarget.dataset.v; this.setLang(v); clearTimeout(this._srvMT); this._srvMT = setTimeout(() => this.setState({ srvMenu: false }), 380); },
      onLangHintYes: () => this.setLang(this.state.langHint),
      onLangHintNo: () => this.setState({ langHint: '' }),
      onJnRetry: () => { this.setState({ jnErr: '' }); this.loadJpNow(); },
      onJnLive: () => this.jnLoadLive(),
      onAiDual: () => this.loadAi().then(() => this.setAiDual(!this.state.aiDual)).catch(() => {}),
      onTone: e => { const v = e.currentTarget.dataset.v; this._reveal(e, () => { this.setState({ tone: v }); this.applyTone(v); }); },
      onIntroPlay: () => this.playIntro('show'),
      /* 設定頁：直接指定主題（頁首的按鈕是三段輪流切）、跳到某一區、到首頁打開「自訂首頁」的資訊顯示分頁 */
      onThemeSet: e => { const v = e.currentTarget.dataset.v; if (!v || v === (this.state.theme || 'auto')) return; this._reveal(e, () => { this.setState({ theme: v }); this.applyTheme(v); }); },
      onSetJump: e => { const el = document.getElementById(e.currentTarget.dataset.id); if (el) { const smooth = this.props.motion !== 'subtle'; try { el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' }); } catch (er) { el.scrollIntoView(); } } },
      onSetHomeCfg: () => { this.go('home'); this.setState({ homeCfg: true, homeCfgTab: 'info' }); },
      onIntroAuto: () => { const off = !this.state.introOff; try { if (off) localStorage.setItem('sekai-intro', 'off'); else { localStorage.removeItem('sekai-intro'); localStorage.removeItem('sekai-intro-day'); } } catch (e) {} this.setState({ introOff: off }); },
      introAutoLabel: s.introOff ? '每天自動播放：關' : '每天自動播放：開', introAutoOn: !s.introOff,
      onPushToggle: async () => {
        const s = this.state; if (s.pushBusy) return;
        this.setState({ pushBusy: true });
        try {
          if (s.pushOn) {
            const reg = await navigator.serviceWorker.ready, cur = await reg.pushManager.getSubscription();
            if (cur) { try { await this.api('/api/push', { method: 'DELETE', body: { endpoint: cur.endpoint } }); } catch (e) {} await cur.unsubscribe(); }
            this.setState({ pushOn: false }); try { localStorage.setItem('sekai-push', '0'); } catch (e) {}
            this._toast('已關閉這台裝置的推播');
          } else {
            const key = (s.caps || {}).push_key; if (!key) { this._toast('站方尚未設定推播金鑰'); return; }
            /* 權限要在點擊的同一個手勢裡要，先問再等 service worker */
            const within = (pr, ms, why) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error(why)), ms))]);
            const perm = await within(Notification.requestPermission(), 60000, '瀏覽器沒有回應通知權限');
            if (perm !== 'granted') { this._toast('瀏覽器沒有允許通知'); return; }
            const reg = await within(navigator.serviceWorker.ready, 15000, 'service worker 還沒就緒，稍後再試');
            const sub = (await reg.pushManager.getSubscription()) || await within(reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: this._b64uBytes(key) }), 20000, '推播服務沒有回應（無痕模式不支援推播）');
            const j = sub.toJSON();
            await this.api('/api/push', { method: 'POST', body: { endpoint: sub.endpoint, keys: j.keys || {} } });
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
        (this.state.loginBonus || []).filter(x => x.e > a && x.s < b).forEach(x => items.push({ uid: 'login-' + x.id, allDay: true, title: '登入活動：' + x.n, start: x.s, end: x.e + 1, desc: '', url: 'https://project-sekai-center.com/app.html?page=calendar' }));
        (this.state.charProfiles || []).forEach(c => { if (c.m === m + 1) { const st = new Date(y, m, c.d).getTime(); items.push({ uid: 'bday-' + c.ch + '-' + y, allDay: true, title: (this.charShort(c.ch) || '#' + c.ch) + ' 的生日', start: st, end: st + 1, desc: '', url: 'https://project-sekai-center.com/app.html?page=calendar' }); } });
        const ev = this.icsEventItem(); if (ev && ev.end > a && ev.start < b) items.unshift(ev);
        this.icsDownload('sekai-' + y + '-' + String(m + 1).padStart(2, '0'), items); },
      onCalTone: e => { const v = e.currentTarget.dataset.v; const o = Object.assign({}, this.state.calOff || {}); if (o[v]) delete o[v]; else o[v] = 1; this.setState({ calOff: o }); try { localStorage.setItem('sekai-cal-off', JSON.stringify(o)); } catch (e2) {} },
      onQaTpl: () => { const t = this.QA_TPL[this.state.qaKind]; if (!t) return; if (this.state.qaBody && !window.confirm('內容會被範本取代，確定？')) return; this.setState({ qaBody: t }); },
      onSkin: e => { const d = e.currentTarget.dataset.v, v = this.SKIN_KEYS.includes(d) ? d : ''; if (v === (this.state.skin || '')) return; this._reveal(e, () => { this.setState({ skin: v }); this.applySkin(v); }); },
      onVisualMode: e => { const v = e.currentTarget.dataset.v; const next = this.state.vmode === v ? '' : v; this.setState({ vmode: next }); this.applyVisualMode(next); },
      onTut: e => {
        const k = e.currentTarget.dataset.i;
        this.setState(st => {
          const m = Object.assign({}, st.tOpen);
          if (m[k]) delete m[k]; else m[k] = 1;
          return { tOpen: m };
        });
      },
      onTutMore: () => this.setState({ tutMore: true }),
      onPage: e => {
        const d = e.currentTarget.dataset, k = d.k, dir = +d.d;
        const colPages = Math.max(1, Math.ceil(this.colFiltered().length / 60));
        const ratePages = Math.max(1, Math.ceil(this.rateFiltered().length / 60));
        const max = k === 'gp' ? gPages : k === 'cp' ? colPages : k === 'rp' ? ratePages : sPages;
        const cur = k === 'gp' ? gp : k === 'cp' ? Math.min(this.state.cp, colPages)
                  : k === 'rp' ? Math.min(this.state.rp, ratePages) : sp;
        this.setState({ [k]: Math.min(max, Math.max(1, cur + dir)) });
        try { window.scrollTo({ top: 0, behavior: this._smooth() }); } catch (er) {}
      },
      onMonth: e => {
        const d = +e.currentTarget.dataset.d;
        if (d === 0) { const n = new Date(); this.setState({ calY: n.getFullYear(), calM: n.getMonth() }); return; }
        this.setState(st => {
          const m = st.calM + d;
          return { calY: st.calY + Math.floor(m / 12), calM: (m + 12) % 12 };
        });
      },
      onDay: e => { const k = e.currentTarget.dataset.k; this.setState(st => ({ daySel: st.daySel === k ? null : k })); },
      onDayClose: () => this.setState({ daySel: null }),
      onRefresh: () => { this.refreshLive(true); },
      onBind: () => this.bindPid(),
      onUnbind: () => {
        this.setState({ pid: '', pdata: null });
        try { localStorage.removeItem(this.PID_KEY); } catch (er) {}
      }
    };
  }
}

