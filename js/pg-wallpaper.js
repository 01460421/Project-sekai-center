/* ---------- 頁面模組：桌布專區（page=wallpaper） ----------
   選一張卡（搜尋＋角色／團體／稀有度篩選；卡片清單可切台服／日服）、一個設計、一個尺寸，預覽後下載整張 PNG。
   ・原圖：官方素材庫的 card_normal／card_after_training（同卡面下載頁；台服卡與日服卡的圖都在 sekai-jp-assets 桶），用 fetch（CORS、不帶 Referer）抓成 blob 再畫，畫布才匯得出來；
     storage.sekai.best 會回 CORS 標頭、但帶本站 Referer 會 403，所以一律 no-referrer；它掛了（js/sb-fallback.js 判定）或抓不到就換鏡像 storage.pjsk.moe（Access-Control-Allow-Origin: *）。
     卡片清單：台服 data/cards-index.js（中文卡名）、日服 data/cards-index-jp.js（日文卡名、含台服還沒有的卡，第 10 欄為 0 的是素材還沒上架的，排除）。
   ・繪圖在 js/wallart.js（前六種設計）與 js/wallart2.js（後六種，選到才載）；預覽是同一套畫法的縮小版，下載時在畫面外另開原尺寸畫布，分步畫、每步讓出主執行緒。
   ・「進階」：文字改寫、字型、字級、配色、縮放與鏡像、亮度／對比／飽和、背景模糊、顆粒、暗角、裝飾多寡、遮罩強度、第二三張卡、自己的圖（只在瀏覽器裡畫，不會上傳）、自訂尺寸。
   ・設定存在這台瀏覽器（sekai-wallpaper，含自己存的組合 ps）；同一份設定也編進網址（?bzs=…，app.js 的 URL_KEYS），連結貼給別人就是同一張桌布（自己的圖除外）。
   載入後 Object.assign 到 App 實例上（做法見 app.js 的 PM／loadPm），方法裡的 this 就是 App。 */
export function pgWallpaperMembers() {
  const KEY = 'sekai-wallpaper';
  const RAR = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
  /* 桌布上的人名：中文、日文原名、英文（名 姓）與名字 */
  const NAMES = {
    1: ['星乃一歌', '星乃一歌', 'Ichika Hoshino'], 2: ['天馬咲希', '天馬咲希', 'Saki Tenma'], 3: ['望月穗波', '望月穂波', 'Honami Mochizuki'], 4: ['日野森志步', '日野森志歩', 'Shiho Hinomori'],
    5: ['花里實乃理', '花里みのり', 'Minori Hanasato'], 6: ['桐谷遙', '桐谷遥', 'Haruka Kiritani'], 7: ['桃井愛莉', '桃井愛莉', 'Airi Momoi'], 8: ['日野森雫', '日野森雫', 'Shizuku Hinomori'],
    9: ['小豆澤心羽', '小豆沢こはね', 'Kohane Azusawa'], 10: ['白石杏', '白石杏', 'An Shiraishi'], 11: ['東雲彰人', '東雲彰人', 'Akito Shinonome'], 12: ['青柳冬彌', '青柳冬弥', 'Toya Aoyagi'],
    13: ['天馬司', '天馬司', 'Tsukasa Tenma'], 14: ['鳳笑夢', '鳳えむ', 'Emu Otori'], 15: ['草薙寧寧', '草薙寧々', 'Nene Kusanagi'], 16: ['神代類', '神代類', 'Rui Kamishiro'],
    17: ['宵崎奏', '宵崎奏', 'Kanade Yoisaki'], 18: ['朝比奈真冬', '朝比奈まふゆ', 'Mafuyu Asahina'], 19: ['東雲繪名', '東雲絵名', 'Ena Shinonome'], 20: ['曉山瑞希', '暁山瑞希', 'Mizuki Akiyama'],
    21: ['初音未來', '初音ミク', 'Hatsune Miku'], 22: ['鏡音鈴', '鏡音リン', 'Kagamine Rin'], 23: ['鏡音連', '鏡音レン', 'Kagamine Len'], 24: ['巡音流歌', '巡音ルカ', 'Megurine Luka'], 25: ['MEIKO', 'MEIKO', 'MEIKO'], 26: ['KAITO', 'KAITO', 'KAITO'],
  };
  const GIVEN = { 21: 'Miku', 22: 'Rin', 23: 'Len', 24: 'Luka', 25: 'Meiko', 26: 'Kaito' };
  const UK = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
  const UNIT_ART = { ln: 'Leo/need', mmj: 'MORE MORE JUMP！', vbs: 'Vivid BAD SQUAD', wxs: 'Wonderlands×Showtime', n25: '25時、ナイトコードで。', vs: 'VIRTUAL SINGER' };
  const UNIT_HEX = { ln: '#4455dd', mmj: '#88dd44', vbs: '#ee1166', wxs: '#ff9900', n25: '#884499', vs: '#33ccbb' };
  /* 桌布上的一句話（原創短句，不引用歌詞） */
  const LINE = { ln: 'Where our voices meet the night sky', mmj: 'Hope, delivered on stage', vbs: 'Louder than the city tonight', wxs: 'Every smile is a showtime', n25: 'A melody that waits for the dawn', vs: 'A song that keeps on singing' };
  const SUP = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
  const DESIGN_N = {
    tate: ['縱書', '直排明朝大字、墨圈與印章，留白的紙色漸層'], cover: ['雜誌封面', '描邊刊頭字、套印錯位與細線'], aqua: ['水彩', '紙紋、暈染與化開的邊緣，手寫簽名'],
    night: ['星夜', '夜色、漏光、散景光斑與星點，手寫標題'], gallery: ['畫廊', '深色細框、寬白卡紙與展品說明牌'], unit: ['團體主題', '依團體換配色與圖樣：星座、聚光燈、噴漆、遊樂園、深夜、音符'],
    mini: ['極簡留白', '大片底色、一塊乾淨的卡面與很小的字'], polar: ['拍立得', '寬幅拍立得疊兩張小的，紙膠帶與手寫字；可放 2～3 張卡'], neon: ['霓虹', '夜色雨絲，霓虹管框住畫面，手寫霓虹招牌'],
    retro: ['復古海報', '三色網版、半色調網點與套色錯位'], manga: ['漫畫分格', '斜切分格、特寫與集中線，直排旁白框；可放 2～3 張卡'], cal: ['月曆', '滿版卡面加上毛玻璃的本月月曆'],
  };
  const VAR_N = { paper: '紙色', ink: '墨色', dark: '深色', light: '淺色', night: '夜晚', dawn: '黎明', blur: '模糊底', pink: '粉紅', blue: '冰藍', cream: '米色', navy: '藏青', mono: '黑白', color: '彩色' };
  const SIZE_N = { fhd: ['1920×1080', 'Full HD 電腦'], qhd: ['2560×1440', '2K 電腦'], uhd: ['3840×2160', '4K 電腦'], uw: ['3440×1440', '超寬螢幕'], phone: ['1179×2556', 'iPhone'], and: ['1080×2400', 'Android 手機'] };
  const FONT_N = [['', '設計預設'], ['serif', '明體'], ['sans', '黑體'], ['brush', '毛筆'], ['script', '手寫']];
  const PAL = [['#f19cb7', '櫻'], ['#e0a43a', '琥珀'], ['#6cc6a8', '薄荷'], ['#5a6fd6', '夜藍'], ['#c8433a', '朱'], ['#3a3a40', '墨']];
  /* 進階拉桿：[鍵, 名稱, 最小, 最大, 預設] */
  const SL = [['ts', '字級', 60, 160, 100], ['z', '縮放', 100, 250, 100], ['br', '亮度', -50, 50, 0], ['ct', '對比', -50, 50, 0], ['sa', '飽和', -100, 100, 0], ['bl', '背景模糊', 0, 100, 50], ['ov', '遮罩強度', 0, 200, 100], ['dn', '裝飾多寡', 0, 200, 100], ['gr', '底片顆粒', 0, 100, 0], ['vg', '暗角', 0, 100, 0]];
  const DEF = { id: 0, tr: 1, d: 'tate', v: {}, sz: 'qhd', cw: 2560, ch: 1440, tx: 1, fx: 0.5, fy: 0.3, flip: 0, pm: 'lock', mir: 0, fo: '', ac: '', t: {}, ex: [], srv: '' };
  SL.forEach(s => { DEF[s[0]] = s[4]; });
  const BLEED = { tate: 1, cover: 1, night: 1, unit: 1, neon: 1, retro: 1, cal: 1 };   // 滿版設計（js/wallart.js 的 bleed）：卡面只有一個方向會被裁掉，另一個方向的位置拉桿沒有作用
  const PS_MAX = 12;
  const isPhone = s => !!s.mobile && Math.min(screen.width, screen.height) < 600;   // 平板直向也算 mobile，但尺寸沿用電腦預設
  const SHARE = Object.keys(DEF);
  const fm = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
  const unitOfChar = ch => (ch <= 20 ? UK[Math.floor((ch - 1) / 4)] : 'vs');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, +v || 0));
  const clamp01 = v => clamp(v, 0, 1);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const TMO = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
  /* 設定 ⇄ 網址：只放跟預設不同的鍵，JSON → base64url */
  const enc = st => { const o = {}; SHARE.forEach(k => { if (st[k] !== undefined && !same(st[k], DEF[k])) o[k] = st[k]; }); const j = JSON.stringify(o); if (j === '{}') return ''; try { return btoa(unescape(encodeURIComponent(j))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); } catch (e) { return ''; } };
  const dec = s => { try { const o = JSON.parse(decodeURIComponent(escape(atob(String(s).replace(/-/g, '+').replace(/_/g, '/'))))); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  /* 讀進來的設定一律整理過（網址、舊版存檔、自己存的組合都走這裡） */
  const norm = (st, L) => {
    st = Object.assign({}, DEF, st);
    SL.forEach(([k, , a, b, d]) => { st[k] = isFinite(+st[k]) ? clamp(Math.round(+st[k]), a, b) : d; });
    if (!SIZE_N[st.sz] && st.sz !== 'custom') st.sz = 'qhd';
    if (!DESIGN_N[st.d]) st.d = 'tate';
    ['v', 't'].forEach(k => { if (!st[k] || typeof st[k] !== 'object' || Array.isArray(st[k])) st[k] = {}; });
    st.t = Object.fromEntries(Object.entries(st.t).filter(([k, v]) => 'nesq'.includes(k) && typeof v === 'string').map(([k, v]) => [k, v.slice(0, 80)]));
    if (!Array.isArray(st.ex)) st.ex = [];
    st.ex = st.ex.slice(0, 2).map(x => +x || 0);
    st.fx = clamp01(st.fx); st.fy = clamp01(st.fy);
    st.cw = Math.round(+st.cw) || 2560; st.ch = Math.round(+st.ch) || 1440;
    if (!/^(lock|home)$/.test(st.pm)) st.pm = 'lock';
    if (!FONT_N.some(f => f[0] === st.fo)) st.fo = '';
    if (!/^(|u|#[0-9a-f]{6})$/i.test(st.ac)) st.ac = '';
    if (!/^(|tw|jp)$/.test(st.srv)) st.srv = '';
    void L; return st;
  };
  return {
    bzInit() {
      if (this.state.bz) return;
      let st = null; try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
      if (!st && !this.state.bzs && isPhone(this.state)) st = { sz: /iPhone|iPod/.test(navigator.userAgent || '') ? 'phone' : 'and' };   // 手機第一次開：預設手機尺寸（DEF 不動，舊分享連結的尺寸才不會變）
      st = st && typeof st === 'object' ? st : {};
      const ps = Array.isArray(st.ps) ? st.ps.filter(p => p && p.n && p.s).slice(0, PS_MAX) : [], gd = st.gd ? 1 : 0;
      const u = this.state.bzs ? dec(this.state.bzs) : null;   // 分享連結：網址上的設定蓋過這台瀏覽器上次的
      st = norm(Object.assign({}, st, u ? Object.assign({}, DEF, u) : {}));
      st.ps = ps; st.gd = gd;
      this.state.bz = st;   // 第一次 render 就要有（同組隊綜合力）
      this.state.bzs = enc(st);
      this.state.bzAdv = !this.state.mobile;
    },
    bzSet(patch, ui) {
      const wp = Object.assign({}, this.state.bz, patch);
      this.setState(Object.assign({ bz: wp, bzs: enc(wp) }, ui || {}), () => { try { localStorage.setItem(KEY, JSON.stringify(wp)); } catch (e) {} this.bzQueue(); });
    },
    bzSrv() { const s = (this.state.bz || {}).srv; return s || (this.SRV === 'jp' ? 'jp' : 'tw'); },
    /* 繪圖引擎＋卡片索引（台服中文卡名、日服日文卡名；預設跟著頁首的伺服器，選卡那裡可以切） */
    bzLoad() {
      const srv = this.bzSrv(), P = this._bzP || (this._bzP = {});
      if (P[srv]) return P[srv];
      P[srv] = Promise.all([
        this._bzLib ? Promise.resolve(this._bzLib) : import(new URL('/js/wallart.min.js?v=41b611dc21', location.origin).href),
        import(scData('cards-index' + (srv === 'jp' ? '-jp' : '') + '.js')),
      ]).then(([L, I]) => {
        this._bzLib = L;
        const units = I.UNITS || [];
        const rows = (I.CARDS || []).filter(c => c[9] !== 0 && c[8]).sort((a, b) => b[0] - a[0]);
        (this._bzD || (this._bzD = {}))[srv] = { rows, by: new Map(rows.map(r => [r[0], r])), units };
        this.setState({ bzErr: '', bzV: (this.state.bzV || 0) + 1 }, () => this.bzQueue());
      }, e => { delete P[srv]; this.setState({ bzErr: fm('資料載入失敗（{0}），點此重試', (e && e.message) || '原因不明') }); });
      return P[srv];
    },
    bzData() { return (this._bzD || {})[this.bzSrv()]; },
    /* 每日一張（網址 ?bzd=1）：問 Worker 今天是哪張（/wallpaper/daily.json，跟每日原圖網址同一張）；連不上就用同一套算法在本機選 */
    bzDaily(D) {
      const srv = this.bzSrv(); this._bzDay = srv;
      const local = () => {
        const L = D.rows.filter(x => x[2] === 4 || x[2] === 9).sort((a, b) => a[0] - b[0]); if (!L.length) return 0;
        const k = 'sekai-daily|' + srv + '|0|' + new Date(Date.now() + 288e5).toISOString().slice(0, 10); let h = 0x811c9dc5;
        for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return L[h % L.length][0];
      };
      /* 回來時已經換了伺服器（卡片清單不是同一份）就不套：以前慢的那一次回應會把別服的卡號塞進現在的設定 */
      const set = id => { if (id && D.by.has(id) && this.state.bzd && this._bzDay === srv && this.bzData() === D) this.bzSet({ id, tr: 1, t: {} }, { bzMsg: fm('今天的卡：{0}', D.by.get(id)[7] || '#' + id) }); };
      // 逾時 8 秒：Worker 卡住不回時改用本機算的那張，不要一直停在上次的卡
      fetch(this.GAMES_API + '/wallpaper/daily.json?srv=' + srv, TMO(8000)).then(r => (r.ok ? r.json() : null)).then(j => set(j && D.by.has(+j.id) ? +j.id : local()), () => set(local()));
    },
    bzRow(D) { const wp = this.state.bz; let r = D.by.get(+wp.id); if (!r) r = D.rows.find(x => x[2] === 4) || D.rows[0]; return r; },
    /* 桌布上的文字資料（進階裡改過的字、選的強調色蓋過卡片原本的） */
    bzInfo(r, D) {
      const wp = this.state.bz, t = wp.t || {}, ch = r[1], nm = NAMES[ch] || [String(ch), String(ch), String(ch)], uk = unitOfChar(ch);
      const sup = ch > 20 && r[5] >= 0 ? SUP[D.units[r[5]]] : '', theme = sup || uk;
      const lang = (document.documentElement.lang || '').slice(0, 2);
      const en = t.e != null ? t.e : nm[2], given = t.e != null ? t.e.trim().split(/\s+/)[0] || '' : GIVEN[ch] || en.split(' ')[0];
      const c1 = (this.CHARA_COLOR || {})[ch] || UNIT_HEX[uk], c2 = UNIT_HEX[theme];
      return { id: r[0], zh: t.n != null ? t.n : lang === 'ja' || lang === 'en' ? nm[1] : nm[0], ja: t.n != null ? '' : nm[1], en, given, title: t.s != null ? t.s : r[7] || '', unit: UNIT_ART[theme], uk: theme,
        c1: wp.ac === 'u' ? c2 : /^#/.test(wp.ac) ? wp.ac : c1, c2, cc: c1, rar: RAR[r[2]] || '', rarT: !!this.bzTrOf(r, wp.tr), line: t.q != null ? t.q : LINE[theme] };
    },
    bzCanTr(r) { return r && (r[2] === 3 || r[2] === 4) && r[10] !== 1; },   // 第 11 欄 1＝取得即特訓後：素材站沒有特訓前卡面，不能切換
    bzTrOf(r, want) { return !!r && (r[10] === 1 || (this.bzCanTr(r) && !!want)); },
    bzUrl(abn, trained, host) {
      const p = 'character/member/' + abn + '/card_' + (trained ? 'after_training' : 'normal') + '.png';
      return host ? 'https://storage.pjsk.moe/sekai-jp-assets/' + p : this.ASSET + '/' + p;
    },
    /* 原圖：先 sekai.best（掛了就先鏡像），抓成 blob 再解碼；特訓後抓不到就退回特訓前 */
    bzArt(abn, trained) {
      const key = abn + '|' + (trained ? 1 : 0), C = this._bzArt || (this._bzArt = new Map());
      if (C.has(key)) return C.get(key);
      let down = false; try { down = !!(window.sbFallback && window.sbFallback.down()); } catch (e) {}
      /* 逾時 60 秒（原圖 2～4 MB，慢的連線 30 秒抓不完，會被當成失敗、悄悄退回特訓前的圖）：素材站連得上卻不回時，以前預覽永遠停在「載入中」，也輪不到鏡像站；沒有 createImageBitmap 時用的 blob 網址解碼完就釋放 */
      const one = url => fetch(url, Object.assign({ mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }, TMO(60000))).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(b => (window.createImageBitmap ? createImageBitmap(b) : new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(b), end = () => URL.revokeObjectURL(u); im.onload = () => { end(); res(im); }; im.onerror = () => { end(); rej(new Error('decode')); }; im.src = u; })));
      const tryAll = tr => { const hosts = down ? [1, 0] : [0, 1]; return hosts.reduce((p, h) => p.catch(() => one(this.bzUrl(abn, tr, h))), Promise.reject(new Error('start'))); };
      const p = tryAll(trained).catch(e => (trained ? tryAll(false) : Promise.reject(e)));
      C.set(key, p); p.catch(() => C.delete(key));
      while (C.size > 5) C.delete(C.keys().next().value);   // 原圖解碼後約 14 MB，只留最近幾張（多張卡的設計最多同時用三張）
      return p;
    },
    /* 這張桌布要用的圖：主圖（或自己的圖）＋第二三張；沒選第二張時，可特訓的卡拿另一個造型當第二張 */
    async bzImgs(r, D) {
      const wp = this.state.bz, L = this._bzLib, dd = L.DESIGNS.find(x => x.id === wp.d) || {}, can = this.bzCanTr(r), tr = this.bzTrOf(r, wp.tr);
      const img = this._bzUp || await this.bzArt(r[8], tr), more = [];
      if (dd.m > 1) {
        const ex = (wp.ex || []).map(id => D.by.get(+id)).filter(Boolean).map(x => [x[8], this.bzTrOf(x, 1)]);
        if (!ex.length && can && !this._bzUp) ex.push([r[8], !tr]);
        for (const [a, t] of ex.slice(0, dd.m - 1)) { try { more.push(await this.bzArt(a, t)); } catch (e) {} }
      }
      return { img, more };
    },
    bzSize() {
      const wp = this.state.bz;
      if (wp.sz === 'custom') { let w = clamp(Math.round(wp.cw), 320, 7680), h = clamp(Math.round(wp.ch), 320, 7680); const k = Math.min(1, Math.sqrt(40e6 / (w * h))); return { id: 'custom', w: Math.round(w * k), h: Math.round(h * k) }; }
      const z = this._bzLib ? this._bzLib.SIZES.find(s => s.id === wp.sz) : null; return z || { id: 'qhd', w: 2560, h: 1440 };
    },
    bzOpts(design) {
      const wp = this.state.bz, L = this._bzLib, dd = L.DESIGNS.find(x => x.id === (design || wp.d)) || L.DESIGNS[0];
      const v = (wp.v || {})[dd.id], o = { design: dd.id, variant: dd.v.includes(v) ? v : dd.v[0] || '', text: !!wp.tx, fx: clamp01(wp.fx), fy: clamp01(wp.fy), flip: !!wp.flip, pm: wp.pm, mir: !!wp.mir, fo: wp.fo, seed: +wp.id || 1 };
      SL.forEach(([k]) => { o[k] = (+wp[k] || 0) / 100; });
      return o;
    },
    /* 預覽：設定一變就排一次（合併 90ms 內的連續變動），舊的那輪畫到一半就放棄 */
    bzQueue() { clearTimeout(this._bzT); this._bzT = setTimeout(() => this.bzDraw(), 90); },
    async bzDraw() {
      const cv = this._bzCv, D = this.bzData(), L = this._bzLib;
      if (!cv || !D || !L || this.state.page !== 'wallpaper') return;
      const tok = (this._bzTok = (this._bzTok || 0) + 1), alive = () => tok === this._bzTok && this.state.page === 'wallpaper';
      const r = this.bzRow(D), wp = this.state.bz, tr = this.bzTrOf(r, wp.tr);
      const z = this.bzSize(), k = z.h > z.w ? Math.min(1, 1170 / z.h) : Math.min(1, 1280 / z.w);
      let im;
      const ik = this._bzUp ? 'up' : r[8] + tr;
      if (this._bzImgKey !== ik) this.setState({ bzImgSt: 'loading' });
      try { im = await this.bzImgs(r, D); } catch (e) { if (alive()) this.setState({ bzImgSt: 'err' }); return; }
      if (!alive()) return;
      this._bzImgKey = ik;
      const ar = im.img.width / im.img.height; if (ar > 0 && ar !== this._bzImgR) { this._bzImgR = ar; this.setState({ bzV: (this.state.bzV || 0) + 1 }); }   // 位置拉桿有沒有作用要看圖的比例
      if (this.state.bzImgSt !== 'ok') this.setState({ bzImgSt: 'ok' });
      const off = document.createElement('canvas'); off.width = Math.round(z.w * k); off.height = Math.round(z.h * k);
      const I = this.bzInfo(r, D), o = Object.assign(this.bzOpts(), { more: im.more });
      let ok = false;
      try { ok = await L.render(off, im.img, o, I, null, alive); } catch (e) { if (alive()) this.setState({ bzImgSt: 'err' }); return; }
      if (!ok || !alive() || !this._bzCv) return;
      const c = this._bzCv; if (c.width !== off.width) c.width = off.width; if (c.height !== off.height) c.height = off.height;
      c.getContext('2d').drawImage(off, 0, 0); off.width = off.height = 0;
      if (wp.gd) L.guides(c, o);   // 圖示示意只畫在預覽
      this.bzMini();
      this.bzThumbs(im, I, alive);
    },
    /* 手機：預覽捲出畫面時，底部導覽列上方的小預覽（把預覽畫布再縮畫一次） */
    bzMini() {
      const a = this._bzCv, b = this._bzMiniCv; if (!a || !b || !a.width) return;
      const h = 168; b.height = h; b.width = Math.max(1, Math.round(h * a.width / a.height));
      const x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, b.width, b.height);
    },
    bzWatch(el) {
      if (this._bzIO) { this._bzIO.disconnect(); this._bzIO = null; }
      if (!el || !window.IntersectionObserver) return;
      this._bzIO = new IntersectionObserver(es => { const e = es[es.length - 1], off = !e.isIntersecting && e.boundingClientRect.top < 0; if (off !== !!this.state.bzMini) this.setState({ bzMini: off }); }, { rootMargin: '-90px 0px 0px 0px' });
      this._bzIO.observe(el);
    },
    /* 設計選單的小縮圖：同一張卡畫十二種設計（16:9），卡、文字或外觀設定變了才重畫 */
    async bzThumbs(im, I, alive) {
      const L = this._bzLib, wp = this.state.bz, key = JSON.stringify([I, this._bzImgKey, wp.tx, wp.v, wp.flip, wp.fo, wp.ac, wp.ex, wp.mir, wp.br, wp.ct, wp.sa, wp.dn, wp.ov]);
      if (this._bzThumbKey === key) return;
      for (const d of L.DESIGNS) {
        const cv = (this._bzThumbCv || {})[d.id]; if (!cv) continue;
        const off = document.createElement('canvas'); off.width = 320; off.height = 180;
        const o = Object.assign(this.bzOpts(d.id), { more: im.more, gr: 0, vg: 0 });
        try { if (!(await L.render(off, im.img, o, I, null, alive)) || !alive()) return; } catch (e) { return; }
        const c = (this._bzThumbCv || {})[d.id]; if (c) { c.width = 320; c.height = 180; c.getContext('2d').drawImage(off, 0, 0); }
        off.width = off.height = 0;
      }
      this._bzThumbKey = key;
    },
    pgWallpaperVals(s) {
      if (s.page !== 'wallpaper') return {};
      this.bzInit();
      const wp = s.bz, D = this.bzData(), L = this._bzLib;
      const out = Object.assign({ bzErr: s.bzErr || '', bzErrOn: !!s.bzErr, bzLoading: !(D && L) && !s.bzErr, bzOn: !!(D && L) }, this.bzH());
      if (!(D && L)) { if (!s.bzErr) this.bzLoad(); return out; }   // 失敗後不在 render 裡自動重載（以前離線時：失敗 → setState → render → 再載，無限循環）；按「重試」才再載
      if (s.bzd && this._bzDay !== this.bzSrv()) this.bzDaily(D);
      out.bzDailyOn = !!s.bzd;
      const r = this.bzRow(D), canTr = this.bzCanTr(r), z = this.bzSize(), I = this.bzInfo(r, D), srv = this.bzSrv();
      const nm = ch => (NAMES[ch] || [])[0] || this.charShort(ch) || '#' + ch;
      const sub = x => nm(x[1]) + ' · ' + (RAR[x[2]] || '');
      out.bzCardImg = this.cardImg(r[8], this.bzTrOf(r, wp.tr) ? 4 : 1);
      out.bzCardName = r[7] || '#' + r[0];
      out.bzCardTr = !!this.bzTrOf(r, wp.tr); out.bzCardSub = sub(r) + ' · ' + (this.UNITS[I.uk] || {}).n + ' · ' + (srv === 'jp' ? '日服' : '台服');
      out.bzCanTr = canTr && !this._bzUp;
      out.bzTrOpts = [{ v: '0', n: '特訓前', on: !wp.tr }, { v: '1', n: '特訓後', on: !!wp.tr }];
      out.bzUpOn = !!this._bzUp; out.bzUpMsg = fm('現在用的是你自己的圖（{0}），文字仍取自這張卡，可在「進階」改。', this._bzUpName || '');
      /* 選卡（pickFor：0 是主卡，1、2 是第二三張） */
      out.bzPicking = !!s.bzPick;
      out.bzSrvOpts = [{ v: 'tw', n: '台服卡', on: srv === 'tw' }, { v: 'jp', n: '日服卡（較新）', on: srv === 'jp' }];
      if (out.bzPicking) {
        const q = String(s.bzQ || '').trim().toLowerCase(), fr = s.bzFr || '', fu = s.bzFu || '', fc = s.bzFc || '', pf = s.bzPickFor || 0;
        const cn = {}; for (const k in NAMES) cn[k] = (NAMES[k].join(' ') + ' ' + (this.charShort(+k) || '')).toLowerCase();
        const list = D.rows.filter(x => (!fr || String(x[2]) === fr) && (!fc || String(x[1]) === fc)
          && (!fu || unitOfChar(x[1]) === fu || (fu !== 'vs' && x[5] >= 0 && SUP[D.units[x[5]]] === fu))
          && (!q || String(x[0]) === q || (x[7] || '').toLowerCase().includes(q) || (cn[x[1]] || '').includes(q)));
        const N = s.bzN || 36, cur = pf ? +(wp.ex || [])[pf - 1] : r[0];
        out.bzQ = s.bzQ || '';
        out.bzPickFor = pf ? fm('正在選第 {0} 張', pf + 1) : '';
        out.bzPickForOn = !!pf;
        out.bzPickCnt = list.length > N ? fm('符合 {0} 張，先列 {1} 張', this.n(list.length), this.n(N)) : fm('符合 {0} 張', this.n(list.length));
        out.bzPickList = list.slice(0, N).map(x => ({ id: String(x[0]), img: this.cardImg(x[8], x[2]), name: x[7] || '#' + x[0], sub: sub(x), on: x[0] === cur }));
        out.bzPickMore = list.length > N; out.bzPickEmpty = !list.length;
        const chip = (k, v, n, extra) => Object.assign({ k, v, n, on: (s[k] || '') === v }, extra || {});
        out.bzUnitChips = [chip('bzFu', '', '全部')].concat(UK.map(u => chip('bzFu', u, (this.UNITS[u] || {}).n || u)));
        out.bzCharChips = [chip('bzFc', '', '全部角色')].concat(Object.keys(NAMES).map(Number).filter(ch => !fu || unitOfChar(ch) === fu).map(ch => chip('bzFc', String(ch), this.charShort(ch) || nm(ch), { full: nm(ch) })));
        out.bzRarChips = [chip('bzFr', '', '全部')].concat([4, 9, 3, 2, 1].map(x => chip('bzFr', String(x), RAR[x])));
      }
      /* 設計 */
      const cur = L.DESIGNS.find(x => x.id === wp.d) || L.DESIGNS[0], o = this.bzOpts();
      out.bzDesigns = L.DESIGNS.map(d => ({ id: d.id, n: DESIGN_N[d.id][0], d: DESIGN_N[d.id][1], on: d.id === cur.id, ref: this.bzThumbRef(d.id) }));
      out.bzDesignName = DESIGN_N[cur.id][0];
      out.bzVars = cur.v.map(v => ({ v, n: VAR_N[v] || v, on: o.variant === v }));
      out.bzHasVars = cur.v.length > 1;
      const tall = z.h > z.w * 1.05;
      out.bzDesk = !tall; out.bzTall = tall;
      out.bzSides = [{ v: '0', n: '桌面圖示在左（Windows）', on: !wp.flip }, { v: '1', n: '在右（macOS）', on: !!wp.flip }];
      out.bzPms = [{ v: 'lock', n: '鎖定畫面', on: wp.pm !== 'home' }, { v: 'home', n: '主畫面', on: wp.pm === 'home' }];
      out.bzTexts = [{ v: '1', n: '放上文字', on: !!wp.tx }, { v: '0', n: '只要圖', on: !wp.tx }];
      out.bzGdOn = wp.gd ? 'true' : 'false';
      out.bzSizes = L.SIZES.map(x => ({ v: x.id, n: SIZE_N[x.id][0], sub: SIZE_N[x.id][1], on: x.id === z.id })).concat([{ v: 'custom', n: '自訂', sub: wp.sz === 'custom' ? z.w + '×' + z.h : '自己填寬高', on: wp.sz === 'custom' }]);
      if (isPhone(s)) out.bzSizes.sort((a, b) => /^(phone|and)$/.test(b.v) - /^(phone|and)$/.test(a.v));   // 手機：手機尺寸排前面
      out.bzCustom = wp.sz === 'custom'; out.bzCw = String(wp.cw); out.bzCh = String(wp.ch);
      out.bzFx = String(Math.round(clamp01(wp.fx) * 100)); out.bzFy = String(Math.round(clamp01(wp.fy) * 100));
      /* 滿版設計、沒有放大時：輸出比圖寬＝左右剛好填滿、比圖窄＝上下剛好填滿，那一條拉桿停用（鎖定畫面的卡面區高度是八成） */
      const boxR = z.w / (z.h * (tall && wp.pm !== 'home' ? 0.8 : 1)), imgR = this._bzImgR || 1.62, fit = BLEED[cur.id] && +wp.z === 100;
      out.bzFxOff = !!fit && boxR >= imgR; out.bzFyOff = !!fit && boxR <= imgR;
      out.bzZ = String(wp.z); out.bzZt = (wp.z / 100).toFixed(2) + '×'; out.bzZd = wp.z !== 100;
      out.bzAR = z.w + ' / ' + z.h;
      /* 進階 */
      out.bzAdv = !!s.bzAdv; out.bzAdvX = s.bzAdv ? 'true' : 'false';
      out.bzTxt = [['n', '名字', I.zh], ['e', '英文名', I.en], ['s', '副標（卡名）', I.title], ['q', '標語', I.line]].map(([k, n, v]) => ({ k, n, v, ph: '（留空就不放）' }));
      out.bzTxtEdited = Object.keys(wp.t || {}).length > 0;
      out.bzFonts = FONT_N.map(([v, n]) => ({ v, n, on: (wp.fo || '') === v }));
      const acc = I.c1;
      out.bzAcc = [{ v: '', n: '角色色', c: I.cc, on: !wp.ac }, { v: 'u', n: '團體色', c: I.c2, on: wp.ac === 'u' }].concat(PAL.map(([c, n]) => ({ v: c, n, c, on: wp.ac === c })));
      out.bzAccHex = /^#/.test(acc) ? acc : '#888888';
      out.bzSl = SL.filter(x => x[0] !== 'z').map(([k, n, a, b, d]) => ({ k, n, a: String(a), b: String(b), v: String(wp[k]), val: a < 0 ? (wp[k] > 0 ? '+' : '') + wp[k] : wp[k] + (b > 100 || k === 'ts' ? '%' : ''), dirty: wp[k] !== d }));
      out.bzMirOpts = [{ v: '0', n: '原本方向', on: !wp.mir }, { v: '1', n: '左右翻轉', on: !!wp.mir }];
      out.bzMulti = (cur.m || 1) > 1;
      out.bzSlots = out.bzMulti ? Array.from({ length: cur.m - 1 }, (_, i) => { const x = D.by.get(+(wp.ex || [])[i]); return { i: String(i + 1), n: fm('第 {0} 張', i + 2), has: !!x, no: !x, img: x ? this.cardImg(x[8], x[2]) : '', name: x ? x[7] || '#' + x[0] : i ? '同一張卡的另一處特寫' : (canTr ? '同一張卡的另一個造型' : '同一張卡的特寫') }; }) : [];
      out.bzPresets = (wp.ps || []).map((p, i) => ({ i: String(i), n: p.n }));
      out.bzHasPresets = out.bzPresets.length > 0;
      out.bzPsCnt = out.bzPresets.length + '／' + PS_MAX;
      out.bzPsFull = out.bzPresets.length >= PS_MAX && !(wp.ps || []).some(p => p.n === (s.bzPsName || '').trim());   // 名稱跟現有的一樣＝蓋掉那一組，滿了也能存
      out.bzPsName = s.bzPsName || '';
      /* 下載 */
      out.bzImgLoading = s.bzImgSt === 'loading'; out.bzImgErr = s.bzImgSt === 'err';
      out.bzBusy = !!s.bzBusy; out.bzIdle = !s.bzBusy;
      out.bzPct = String(Math.round((s.bzPct || 0) * 100));
      out.bzPctTxt = fm('製作中… {0}%', Math.round((s.bzPct || 0) * 100));
      out.bzDlLabel = fm('下載 PNG（{0}×{1}）', z.w, z.h);
      out.bzFile = this.bzFile(I, z, cur.id);
      out.bzPrevNote = fm('預覽是縮小版；下載的是 {0}×{1} 原尺寸，字與紋理都更細。', z.w, z.h);
      out.bzMini = !!s.bzMini && !s.bzPick; out.bzMiniDl = s.bzBusy ? fm('製作中… {0}%', Math.round((s.bzPct || 0) * 100)) : '下載';
      out.bzMsg = s.bzMsg || ''; out.bzHasMsg = !!s.bzMsg;
      return out;
    },
    bzFile(I, z, d) { return 'SEKAI-' + ((I.en || '').replace(/[^A-Za-z0-9]+/g, '') || 'card') + '-' + I.id + '-' + d + '-' + z.w + 'x' + z.h + '.png'; },
    bzThumbRef(id) {
      const R = this._bzTR || (this._bzTR = {});
      return R[id] || (R[id] = el => { const T = this._bzThumbCv || (this._bzThumbCv = {}); if (el) { T[id] = el; this._bzThumbKey = ''; this.bzQueue(); } else delete T[id]; });
    },
    /* 下載：畫面外開原尺寸畫布，分步畫（顯示進度），再轉 PNG */
    async bzDownload() {
      if (this.state.bzBusy) return;
      const D = this.bzData(), L = this._bzLib; if (!D || !L) return;
      const r = this.bzRow(D), z = this.bzSize(), I = this.bzInfo(r, D), o = this.bzOpts();
      this.setState({ bzBusy: true, bzPct: 0.02, bzMsg: '' });
      let cv;
      try {
        const im = await this.bzImgs(r, D); o.more = im.more;
        cv = document.createElement('canvas'); cv.width = z.w; cv.height = z.h;
        await L.render(cv, im.img, o, I, p => this.setState({ bzPct: 0.05 + p * 0.85 }));
        this.setState({ bzPct: 0.94 });
        const blob = await new Promise((res, rej) => { try { cv.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); } catch (e) { rej(e); } });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = this.bzFile(I, z, o.design);
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
        this.setState({ bzBusy: false, bzPct: 1, bzMsg: fm('已下載 {0}', a.download) });
        if (this.state.bzMini) this._toast(fm('已下載 {0}', a.download), 3200);   // 從底部小列下載：預覽下面的訊息在畫面外
      } catch (e) {
        this.setState({ bzBusy: false, bzPct: 0, bzMsg: '下載失敗：原圖載不到或瀏覽器記憶體不足，換小一點的尺寸再試一次。' });
        if (this.state.bzMini) this._toast('下載失敗：原圖載不到或瀏覽器記憶體不足，換小一點的尺寸再試一次。', 5000);
      } finally { if (cv) cv.width = cv.height = 0; }
    },
    /* 隨機：換設計、色調，偶爾換配色與字型（卡不換） */
    bzRandom() {
      const L = this._bzLib; if (!L) return;
      const wp = this.state.bz, pick = a => a[Math.floor(Math.random() * a.length)];
      const ds = L.DESIGNS.filter(d => d.id !== wp.d), d = pick(ds), patch = { d: d.id, v: Object.assign({}, wp.v, d.v.length ? { [d.id]: pick(d.v) } : {}) };
      patch.ac = Math.random() < 0.55 ? '' : Math.random() < 0.4 ? 'u' : pick(PAL)[0];
      patch.fo = Math.random() < 0.7 ? '' : pick(FONT_N.slice(1))[0];
      patch.dn = pick([60, 100, 100, 140]); patch.vg = pick([0, 0, 20, 35]); patch.gr = pick([0, 0, 15, 30]);
      this.bzSet(patch, { bzMsg: '' }); this._toast(fm('換成「{0}」', DESIGN_N[d.id][0]));
    },
    bzH() {
      if (this._bzHs) return this._bzHs;
      const d = e => e.currentTarget.dataset, val = e => e.currentTarget.value;
      const scrollTo = (id, all) => setTimeout(() => { try { const el = document.getElementById(id); if (el && (all || this.state.mobile)) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (er) {} }, 60);
      return (this._bzHs = {
        bzRef: el => { this._bzCv = el || null; this.bzWatch(el); if (el) this.bzQueue(); },
        bzMiniRef: el => { this._bzMiniCv = el || null; document.documentElement.classList.toggle('bz-mini-on', !!el); if (el) this.bzMini(); },
        onBzMini: () => { const el = document.getElementById('bzStage'); if (el) el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); },
        onBzZ: e => this.bzSet({ z: Math.round(+val(e)) || 100 }),
        onBzRetry: () => { this.setState({ bzErr: '' }); this.bzLoad(); },
        onBzImgRetry: () => { this._bzImgKey = ''; this.bzQueue(); },
        onBzOpen: () => { const open = !(this.state.bzPick && !this.state.bzPickFor); this.setState({ bzPick: open, bzPickFor: 0, bzN: 36 }); if (open) scrollTo('bzPicker', 1); },
        onBzSlot: e => { const i = +d(e).i; this.setState({ bzPick: true, bzPickFor: i, bzN: 36 }); scrollTo('bzPicker', 1); },
        onBzSlotClear: e => { const i = +d(e).i, ex = (this.state.bz.ex || []).slice(); ex[i - 1] = 0; while (ex.length && !ex[ex.length - 1]) ex.pop(); this.bzSet({ ex }); },
        onBzSrv: e => { const v = d(e).v; this.bzSet({ srv: v === (this.SRV === 'jp' ? 'jp' : 'tw') ? '' : v }, { bzN: 36 }); setTimeout(() => this.bzLoad(), 0); },
        onBzQ: e => this.setState({ bzQ: val(e), bzN: 36 }),
        onBzF: e => { const x = d(e), patch = { [x.k]: this.state[x.k] === x.v ? '' : x.v, bzN: 36 }; if (x.k === 'bzFu') patch.bzFc = ''; this.setState(patch); },
        onBzMore: () => this.setState({ bzN: (this.state.bzN || 36) + 36 }),
        onBzPickCard: e => {
          const id = +d(e).id, pf = this.state.bzPickFor || 0; if (!id) return;
          this._bzThumbKey = '';
          if (pf) { const ex = (this.state.bz.ex || []).slice(); while (ex.length < pf) ex.push(0); ex[pf - 1] = id; this.bzSet({ ex }, { bzPick: false, bzPickFor: 0, bzMsg: '' }); }
          else this.bzSet({ id, t: {} }, { bzPick: false, bzMsg: '', bzd: '' });   // 自己選了卡就離開每日模式
          scrollTo('bzStage');
        },
        onBzTr: e => this.bzSet({ tr: +d(e).v ? 1 : 0 }),
        onBzDesign: e => this.bzSet({ d: d(e).v }),
        onBzVar: e => { const wp = this.state.bz; this.bzSet({ v: Object.assign({}, wp.v, { [wp.d]: d(e).v }) }); },
        onBzSize: e => this.bzSet({ sz: d(e).v }),
        onBzCw: e => this.bzSet({ cw: Math.round(+val(e)) || 0 }),
        onBzCh: e => this.bzSet({ ch: Math.round(+val(e)) || 0 }),
        onBzText: e => this.bzSet({ tx: +d(e).v ? 1 : 0 }),
        onBzSide: e => this.bzSet({ flip: +d(e).v ? 1 : 0 }),
        onBzPm: e => this.bzSet({ pm: d(e).v }),
        onBzGd: () => this.bzSet({ gd: this.state.bz.gd ? 0 : 1 }),
        onBzFx: e => this.bzSet({ fx: clamp01(+val(e) / 100) }),
        onBzFy: e => this.bzSet({ fy: clamp01(+val(e) / 100) }),
        onBzCenter: () => this.bzSet({ fx: 0.5, fy: 0.3, z: 100 }),
        onBzAdv: () => this.setState({ bzAdv: !this.state.bzAdv }),
        onBzTxt: e => this.bzSet({ t: Object.assign({}, this.state.bz.t, { [d(e).k]: val(e).slice(0, 80) }) }),
        onBzTxtReset: () => { const t0 = (this.state.bz || {}).t || {}; this.bzSet({ t: {} }); this._toastUndo('文字已恢復預設', () => this.bzSet({ t: t0 }), 8000); },
        onBzFont: e => this.bzSet({ fo: d(e).v }),
        onBzAcc: e => this.bzSet({ ac: d(e).v }),
        onBzAccPick: e => this.bzSet({ ac: String(val(e)).toLowerCase() }),
        onBzSl: e => this.bzSet({ [d(e).k]: Math.round(+val(e)) }),
        onBzSlReset: () => { const p = {}, b = {}, bz = this.state.bz || {}; SL.forEach(([k, , , , v]) => { if (k === 'z') return; p[k] = v; b[k] = bz[k]; }); this.bzSet(p); this._toastUndo('已恢復預設', () => this.bzSet(b), 8000); },
        onBzMir: e => this.bzSet({ mir: +d(e).v ? 1 : 0 }),
        onBzUp: e => {
          const f = e.currentTarget.files && e.currentTarget.files[0]; if (!f) return;
          if (!/^image\//.test(f.type)) { this._toast('這個檔案不是圖片。', 3200); return; }
          /* 只在這台瀏覽器裡解碼、畫進畫布，不會上傳到任何地方 */
          createImageBitmap(f).then(b => { if (this._bzUp && this._bzUp.close) this._bzUp.close(); this._bzUp = b; this._bzUpName = f.name.slice(0, 60); this._bzImgKey = ''; this._bzThumbKey = ''; this.setState({ bzMsg: '' }); this.bzQueue(); }, () => this._toast('這張圖讀不出來，換一張 PNG 或 JPG 試試。', 3200));
          e.currentTarget.value = '';
        },
        onBzUpClear: () => { if (this._bzUp && this._bzUp.close) this._bzUp.close(); this._bzUp = null; this._bzUpName = ''; this._bzImgKey = ''; this._bzThumbKey = ''; this.setState({ bzMsg: '' }); this.bzQueue(); },
        onBzRandom: () => this.bzRandom(),
        onBzPsName: e => this.setState({ bzPsName: val(e).slice(0, 30) }),
        onBzPsSave: () => {
          const wp = this.state.bz, ps = (wp.ps || []).slice(), snap = {};
          let n = (this.state.bzPsName || '').trim(); for (let k = 1; !n; k++) { const t = fm('組合 {0}', k); if (!ps.some(p => p.n === t)) n = t; }
          SHARE.forEach(k => { snap[k] = wp[k]; });
          const i = ps.findIndex(p => p.n === n); if (i >= 0) ps[i] = { n, s: snap }; else { if (ps.length >= PS_MAX) return; ps.unshift({ n, s: snap }); }
          this.bzSet({ ps }, { bzPsName: '' }); this._toast(fm('已存成「{0}」', n));
        },
        onBzPsLoad: e => { const wp = this.state.bz, p = (wp.ps || [])[+d(e).i]; if (!p) return; const st = norm(p.s); st.ps = wp.ps; st.gd = wp.gd; this._bzThumbKey = ''; this.bzSet(st); this._toast(fm('已套用「{0}」', p.n)); if (st.srv !== wp.srv) setTimeout(() => this.bzLoad(), 0); },
        onBzPsDel: e => {
          const i = +d(e).i, ps = (this.state.bz.ps || []).slice(), x = ps.splice(i, 1)[0]; if (!x) return;
          this.bzSet({ ps });
          this._toastUndo(fm('已刪除「{0}」', x.n), () => { const q = (this.state.bz.ps || []).slice(); if (q.length >= PS_MAX || q.some(p => p.n === x.n)) return; q.splice(Math.min(i, q.length), 0, x); this.bzSet({ ps: q }); }, 8000);
        },
        onBzShare: () => this._copyLink(),
        /* 每天換一張：複製每日頁面（套用目前的設計，不帶卡號）或每日原圖網址；off＝離開每日模式 */
        onBzDaily: e => {
          const k = d(e).k, wp = this.state.bz, srv = this.bzSrv();
          if (k === 'off') { this.setState({ bzd: '' }); this._bzDay = ''; return; }
          const u = k === 'img' ? this.GAMES_API + '/wallpaper/daily.png' + (srv === 'jp' ? '?srv=jp' : '') : this._linkTo('wallpaper', { bzd: '1', bzs: enc(Object.assign({}, wp, { id: DEF.id, t: {}, ex: [] })) });
          const ok = () => this._toast(k === 'img' ? '已複製每日原圖網址，貼到手機捷徑的「取得 URL 內容」' : '已複製每日頁面連結：每天打開都是當天的卡', 3600);
          try { navigator.clipboard.writeText(u).then(ok, () => this._toast(u, 6000)); } catch (er) { this._toast(u, 6000); }
        },
        onBzDl: () => this.bzDownload(),
      });
    },
  };
}
