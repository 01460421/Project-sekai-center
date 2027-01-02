/* ---------- 頁面模組：分享專區（page=sharezone） ----------
   一批「一張看完」的圖表，用站上資料即時畫成 PNG：清單（分類、台服／日服、淺色／深色）、縮圖（捲到才畫）、放大預覽、下載與分享。
   ・圖表的計算與版型都在 js/sharecharts.js，這裡只有清單、標題、縮圖排隊與下載。
   ・ONLY＝只有台服的圖（預測日程、卡池、存石：日服沒有「接下來」的資料）。
   ・圖裡的文字是繁體中文；頁面介面走一般翻譯。
   ・szId／szSrv 編進網址（app.js 的 URL_KEYS），連結貼給別人就是同一張圖。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgSharezoneMembers() {
  const KEY = 'sekai-sharezone', ONLY = { upcoming: 1, gachas: 1, saving: 1 };
  const CATS = [
    ['組隊與卡片', [['challenge', '挑戰 LIVE 最佳隊伍', '26 位角色各自分數最高的五張卡與分數'], ['power', '綜合力最高隊伍', '26 位角色各自綜合力最高的五張卡'], ['unitteam', '同團同色最高倍率', '六團 × 五種屬性的推隊倍率'], ['unitbest', '各團最高倍率隊伍', '同團、不限顏色的五張卡'], ['skills', '★4 技能與張數', '技能等級 4 的效果數值'], ['fes', 'Fes 限定卡一覽', '七彩慶典與絢爛慶典'], ['wait', '距離上一張 ★4 的天數', '26 位角色，由久到近']]],
    ['歌曲', [['apphard', 'APPEND 定數最高 30 首', '玩家整理的 AP 難度定數'], ['mashard', 'MASTER 定數最高 30 首', '玩家整理的 AP 難度定數'], ['easymas', 'MASTER 等級最低 30 首', '附音符數與歌曲長度'], ['easyapp', 'APPEND 等級最低 30 首', '附音符數與歌曲長度'], ['density', 'MASTER 每秒音符最多 30 首', '總音符 ÷ 歌曲長度'], ['masnote', 'MASTER 音符最多 30 首', '總音符數'], ['short', '長度最短 30 首', '附 EXPERT、MASTER 等級'], ['evrate', '活動 P 係數最高 30 首', '附歌曲長度']]],
    ['活動', [['upcoming', '接下來的活動', '台服預計日程'], ['nowbonus', '本期活動加成', '加成屬性、角色與當期卡片'], ['bonusq', '活動加成速查', '角色、屬性、當期卡與專精合計'], ['borders', '近 15 期榜線', 'T1～T5000 結算分數'], ['wlborders', 'World Link 章節榜線', 'T1～T5000 結算分數'], ['t100', 'T100 最高 30 期', '歷代結算分數'], ['hours', '名次與所需時數', '近 10 期中位數 ÷ 時速'], ['rate', '倍率與分數對照', '倍率 3.00～3.88'], ['rewards', '活動排名獎勵', '水晶、技能升級譜與稱號']]],
    ['抽卡', [['pulls', '中獎機率與抽數', '50%、80%、90%、95% 各需幾抽'], ['curve', '抽數與機率曲線', '0～300 抽'], ['gachas', '接下來的卡池', '台服預計日程與機率提升卡'], ['saving', '存石時間表', '每池開始前累積的抽數']]],
    ['課金', [['payrank', '每抽價格排行', '目前販售的水晶與禮包'], ['paypass', '通行證比較', '價格、水晶與每抽價格'], ['paybudget', '每月預算與抽數', '各預算抽數最多的組合'], ['payfact', '付費水晶與限購規則', '六項規則']]],
    ['養成', [['area', '區域道具每級加成', '角色、團體與屬性道具'], ['growth', '劇情、專精與畫布', '各稀有度增加的綜合力'], ['boost', '體力倍率表', '0～10 火'], ['gather', '豆森素材採集地點', '素材、取得方式與區域'], ['bdparty', '生日派對露水對照', '慶典之花與加成'], ['birthdays', '生日月曆', '26 位角色']]],
    ['教學', [['daily', '每日重置項目', '六個項目與時間'], ['strong', '綜合力的來源', '六種提升方式'], ['score', '分數計算公式', '權重、判定、連擊與技能'], ['day30', '新手 30 天項目表', '時間、項目與數值']]],
  ];
  const ALL = CATS.flatMap(([c, l]) => l.map(x => ({ id: x[0], n: x[1], d: x[2], c }))), BY = {}; ALL.forEach(x => { BY[x.id] = x; });
  const pref = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const day = () => { const d = new Date(); return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate(); };
  const dt = e => e.currentTarget.dataset;
  return {
    szSrv() { const v = this.state.szSrv; return v === 'jp' || v === 'tw' ? v : this.SRV === 'jp' ? 'jp' : 'tw'; },
    szDark() { if (this._szDk == null) this._szDk = !!pref().dark; return this._szDk; },
    szLib() { return this._szL || (this._szL = import(new URL('/js/sharecharts.min.js?v=e504f45efa', location.origin).href).catch(e => { this._szL = null; throw e; })); },
    /* 同一張圖（伺服器＋編號）的資料只算一次；畫的時候再決定大小與深淺 */
    szSpec(id, srv, tick) {
      const C = this._szC || (this._szC = {}), k = srv + ':' + id; if (C[k]) return C[k];
      const DD = this._szD || (this._szD = {});
      return (C[k] = this.szLib().then(L => L.buildSpec(id, DD[srv] || (DD[srv] = L.makeData(this, srv)), tick)).catch(e => { delete C[k]; throw e; }));
    },
    async szDraw(id, srv, dark, scale, tick) {
      const L = await this.szLib(), spec = await this.szSpec(id, srv, tick), m = BY[id];
      return L.drawChart(spec, { title: m.n, sub: m.d, srvT: srv === 'jp' ? '日服' : '台服', date: day() + ' 產生', site: 'project-sekai-center.com', nm: i => this.charShort(i) }, { theme: dark ? 'dark' : 'light', scale });
    },
    /* 縮圖：捲進畫面才排隊，一次畫一張 */
    szThumb(id) {
      const R = this._szR || (this._szR = {});
      return R[id] || (R[id] = el => {
        const T = this._szT || (this._szT = {}); T[id] = el; if (!el) return;
        if (!this._szIO) this._szIO = new IntersectionObserver(es => es.forEach(e => { e.target._szSee = e.isIntersecting; if (e.isIntersecting) this.szPump(); }), { rootMargin: '200px' });
        el._szId = id; this._szIO.observe(el);
      });
    },
    async szPump() {
      if (this._szBusy) return; this._szBusy = true;
      try {
        for (;;) {
          if (this.state.page !== 'sharezone' || this.state.szId) break;
          const srv = this.szSrv(), dark = this.szDark(), key = srv + dark, T = this._szT || {};
          const id = Object.keys(T).find(i => T[i] && T[i].isConnected && T[i]._szSee && T[i]._szKey !== key + i && !(srv === 'jp' && ONLY[i])); if (!id) break;
          const el = T[id]; el._szKey = key + id; if (el.dataset.st !== 'ok') el.dataset.st = 'load';   // 已經畫過的（換配色、換伺服器重畫）不再蓋上「繪製中…」
          try { const c = await this.szDraw(id, srv, dark, 0.3); if (el._szKey === key + id) { el.width = c.width; el.height = Math.round(c.width * 0.8); const x = el.getContext('2d'); x.fillStyle = dark ? '#10172a' : '#f4f6fb'; x.fillRect(0, 0, el.width, el.height); x.drawImage(c, 0, 0); el.dataset.st = 'ok'; } }
          catch (e) { el.dataset.st = 'err'; }
          await new Promise(r => setTimeout(r, 16));
        }
      } finally { this._szBusy = false; }
    },
    szStage() { return this._szS || (this._szS = el => { this._szCv = el; if (el) this.szShow(); }); },
    async szShow() {
      const id = this.state.szId, el = this._szCv, srv = ONLY[id] ? 'tw' : this.szSrv(), dark = this.szDark(), key = [id, srv, dark].join(); if (!el || !BY[id] || el._k === key) return;
      el._k = key; this.setState({ szSt: 'load', szPct: 0 });
      try {
        const c = await this.szDraw(id, srv, dark, 1, n => { if (el._k === key) this.setState({ szPct: Math.round(n / 26 * 100) }); }); if (el._k !== key) return;
        el.width = c.width; el.height = c.height; el.getContext('2d').drawImage(c, 0, 0); this.setState({ szSt: 'ok' });
      } catch (e) { if (el._k === key) { el._k = ''; this.setState({ szSt: 'err', szEr: String((e && e.message) || '') }); } }
    },
    szBlob() { return new Promise((res, rej) => { try { this._szCv.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); } catch (e) { rej(e); } }); },
    szFile() { const id = this.state.szId, srv = ONLY[id] ? 'tw' : this.szSrv(); return 'SEKAI_' + id + '_' + srv + (this.szDark() ? '_dark' : '') + '.png'; },
    pgSharezoneVals(s) {
      if (s.page !== 'sharezone') return {};
      const srv = this.szSrv(), dark = this.szDark(), cat = s.szCat || '', cur = BY[s.szId] || null, ok = x => !(srv === 'jp' && ONLY[x.id]);
      const list = ALL.filter(ok), shown = list.filter(x => !cat || x.c === cat), i = cur ? list.findIndex(x => x.id === cur.id) : -1;
      if (cur) setTimeout(() => this.szShow(), 0); else setTimeout(() => this.szPump(), 0);
      return Object.assign({
        szList: !cur, szOne: !!cur,
        szSrvOpts: [['tw', '台服'], ['jp', '日服']].map(([v, n]) => ({ v, n, on: srv === v })),
        szThOpts: [['0', '淺色'], ['1', '深色']].map(([v, n]) => ({ v, n, on: (v === '1') === dark })),
        szCats: [['', '全部']].concat(CATS.map(c => [c[0], c[0]])).map(([v, n]) => ({ v, n, on: cat === v })),
        szCnt: '共 ' + shown.length + ' 張',
        szItems: shown.map(x => ({ id: x.id, n: x.n, d: x.d, ref: this.szThumb(x.id) })),
        szT: cur ? cur.n : '', szDs: cur ? cur.d : '', szRef: this.szStage(), szTwOnly: !!(cur && ONLY[cur.id]), szSrvOn: !!(cur && !ONLY[cur.id]),
        szLoad: s.szSt !== 'ok' && s.szSt !== 'err', szBad: s.szSt === 'err', szErT: s.szEr || '', szPctOn: (s.szPct || 0) > 0 && s.szSt === 'load', szPctT: (s.szPct || 0) + '%', szNo: s.szSt !== 'ok',
        szPrev: i > 0 ? list[i - 1].id : '', szNext: i >= 0 && i < list.length - 1 ? list[i + 1].id : '', szNoPrev: i <= 0, szNoNext: i < 0 || i >= list.length - 1, szPos: (i + 1) + '／' + list.length,
      }, this._szH || (this._szH = {
        onSzSrv: e => this.setState({ szSrv: dt(e).v }), onSzCat: e => this.setState({ szCat: dt(e).v }),
        onSzTh: e => { this._szDk = dt(e).v === '1'; try { localStorage.setItem(KEY, JSON.stringify({ dark: this._szDk })); } catch (er) {} this.setState({ szV: (this.state.szV || 0) + 1 }); },
        onSzOpen: e => { const id = dt(e).id; if (!BY[id]) return; this._szY = window.scrollY; this.setState({ szId: id, szSt: 'load', szPct: 0 }, () => window.scrollTo(0, 0)); },
        onSzBack: () => { const y = this._szY || 0; this.setState({ szId: '' }, () => setTimeout(() => window.scrollTo(0, y), 30)); },
        onSzRetry: () => { if (this._szCv) this._szCv._k = ''; this.szShow(); },
        onSzDl: async () => { try { const b = await this.szBlob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = this.szFile(); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); this._toast('已下載圖片'); } catch (e) { this._toast('下載失敗，請再試一次'); } },
        onSzShare: async () => { try { const b = await this.szBlob(), f = new File([b], this.szFile(), { type: 'image/png' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } this._copyLink(); },
      }));
    },
  };
}
