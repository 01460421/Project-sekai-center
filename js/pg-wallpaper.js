/* ---------- 頁面模組：桌布專區（page=wallpaper） ----------
   選一張卡（搜尋＋角色／團體／稀有度篩選，同組隊綜合力的選卡）、一個設計、一個尺寸，預覽後下載整張 PNG。
   ・原圖：官方素材庫的 card_normal／card_after_training（同卡面下載頁），用 fetch（CORS、不帶 Referer）抓成 blob 再畫，畫布才匯得出來；
     storage.sekai.best 會回 CORS 標頭、但帶本站 Referer 會 403，所以一律 no-referrer；它掛了（js/sb-fallback.js 判定）或抓不到就換鏡像 storage.pjsk.moe（Access-Control-Allow-Origin: *）。
   ・繪圖在 js/wallart.js（設計、字型、紋理都在那裡）；預覽是同一套畫法的縮小版，下載時在畫面外另開原尺寸畫布，分步畫、每步讓出主執行緒。
   ・上次選的卡、設計、尺寸、位置存在這台瀏覽器（sekai-wallpaper）。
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
    tate: ['縱書', '直排明朝大字、墨圈與印章，留白的紙色漸層'], cover: ['雜誌封面', '巨大描邊標題字、套印錯位與細線'], aqua: ['水彩', '紙紋、暈染與化開的邊緣，手寫簽名'],
    night: ['星夜', '夜色、漏光、散景光斑與星點，手寫標題'], gallery: ['畫廊', '深色細框、寬白卡紙與展品說明牌'], unit: ['團體主題', '依團體換配色與圖樣：星座、聚光燈、噴漆、遊樂園、深夜、音符'],
  };
  const VAR_N = { paper: '紙色', ink: '墨色', dark: '深色', light: '淺色', night: '夜晚', dawn: '黎明' };
  const SIZE_N = { fhd: ['1920×1080', 'Full HD 電腦'], qhd: ['2560×1440', '2K 電腦'], uhd: ['3840×2160', '4K 電腦'], uw: ['3440×1440', '超寬螢幕'], phone: ['1179×2556', '手機直式'] };
  const fm = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);
  const unitOfChar = ch => (ch <= 20 ? UK[Math.floor((ch - 1) / 4)] : 'vs');
  const clamp01 = v => Math.max(0, Math.min(1, +v));
  return {
    bzInit() {
      if (this.state.bz) return;
      let st = null; try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
      st = Object.assign({ id: 0, tr: 1, d: 'tate', v: {}, sz: 'qhd', tx: 1, fx: 0.5, fy: 0.3, flip: 0 }, st && typeof st === 'object' ? st : {});
      if (!SIZE_N[st.sz]) st.sz = 'qhd';
      if (!DESIGN_N[st.d]) st.d = 'tate';
      if (!st.v || typeof st.v !== 'object') st.v = {};
      this.state.bz = st;   // 第一次 render 就要有（同組隊綜合力）
    },
    bzSet(patch, ui) {
      const wp = Object.assign({}, this.state.bz, patch);
      this.setState(Object.assign({ bz: wp }, ui || {}), () => { try { localStorage.setItem(KEY, JSON.stringify(wp)); } catch (e) {} this.bzQueue(); });
    },
    /* 繪圖引擎＋卡片索引（照頁首的伺服器：台服中文卡名、日服日文卡名） */
    bzLoad() {
      const srv = this.SRV === 'jp' ? 'jp' : 'tw', P = this._bzP || (this._bzP = {});
      if (P[srv]) return P[srv];
      P[srv] = Promise.all([
        this._bzLib ? Promise.resolve(this._bzLib) : import(new URL('/js/wallart.min.js?v=0409a21c65', location.origin).href),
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
    bzData() { return (this._bzD || {})[this.SRV === 'jp' ? 'jp' : 'tw']; },
    bzRow(D) { const wp = this.state.bz; let r = D.by.get(+wp.id); if (!r) r = D.rows.find(x => x[2] === 4) || D.rows[0]; return r; },
    /* 桌布上的文字資料 */
    bzInfo(r, D) {
      const ch = r[1], nm = NAMES[ch] || [String(ch), String(ch), String(ch)], uk = unitOfChar(ch);
      const sup = ch > 20 && r[5] >= 0 ? SUP[D.units[r[5]]] : '', theme = sup || uk;
      const lang = (document.documentElement.lang || '').slice(0, 2);
      const en = nm[2], given = GIVEN[ch] || en.split(' ')[0];
      return { id: r[0], zh: lang === 'ja' || lang === 'en' ? nm[1] : nm[0], ja: nm[1], en, given, title: r[7] || '', unit: UNIT_ART[theme], uk: theme,
        c1: (this.CHARA_COLOR || {})[ch] || UNIT_HEX[uk], c2: UNIT_HEX[theme], rar: r[2] === 9 ? 'Birthday' : RAR[r[2]] || '', line: LINE[theme] };
    },
    bzCanTr(r) { return r && (r[2] === 3 || r[2] === 4); },
    bzUrl(abn, trained, host) {
      const p = 'character/member/' + abn + '/card_' + (trained ? 'after_training' : 'normal') + '.png';
      return host ? 'https://storage.pjsk.moe/sekai-jp-assets/' + p : this.ASSET + '/' + p;
    },
    /* 原圖：先 sekai.best（掛了就先鏡像），抓成 blob 再解碼；特訓後抓不到就退回特訓前 */
    bzArt(abn, trained) {
      const key = abn + '|' + (trained ? 1 : 0), C = this._bzArt || (this._bzArt = new Map());
      if (C.has(key)) return C.get(key);
      let down = false; try { down = !!(window.sbFallback && window.sbFallback.down()); } catch (e) {}
      const one = url => fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(b => (window.createImageBitmap ? createImageBitmap(b) : new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(b); im.onload = () => res(im); im.onerror = rej; im.src = u; })));
      const tryAll = tr => { const hosts = down ? [1, 0] : [0, 1]; return hosts.reduce((p, h) => p.catch(() => one(this.bzUrl(abn, tr, h))), Promise.reject(new Error('start'))); };
      const p = tryAll(trained).catch(e => (trained ? tryAll(false) : Promise.reject(e)));
      C.set(key, p); p.catch(() => C.delete(key));
      while (C.size > 3) C.delete(C.keys().next().value);   // 原圖解碼後約 14 MB，只留最近幾張
      return p;
    },
    bzSize() { const z = this._bzLib ? this._bzLib.SIZES.find(s => s.id === this.state.bz.sz) : null; return z || { id: 'qhd', w: 2560, h: 1440 }; },
    bzOpts(design) {
      const wp = this.state.bz, L = this._bzLib, dd = L.DESIGNS.find(x => x.id === (design || wp.d)) || L.DESIGNS[0];
      const v = (wp.v || {})[dd.id];
      return { design: dd.id, variant: dd.v.includes(v) ? v : dd.v[0] || '', text: !!wp.tx, fx: clamp01(wp.fx), fy: clamp01(wp.fy), flip: !!wp.flip, seed: +wp.id || 1 };
    },
    /* 預覽：設定一變就排一次（合併 90ms 內的連續變動），舊的那輪畫到一半就放棄 */
    bzQueue() { clearTimeout(this._bzT); this._bzT = setTimeout(() => this.bzDraw(), 90); },
    async bzDraw() {
      const cv = this._bzCv, D = this.bzData(), L = this._bzLib;
      if (!cv || !D || !L || this.state.page !== 'wallpaper') return;
      const tok = (this._bzTok = (this._bzTok || 0) + 1), alive = () => tok === this._bzTok && this.state.page === 'wallpaper';
      const r = this.bzRow(D), wp = this.state.bz, tr = this.bzCanTr(r) && !!wp.tr;
      const z = this.bzSize(), k = z.h > z.w ? Math.min(1, 1170 / z.h) : Math.min(1, 1280 / z.w);
      let img;
      if (!this._bzImgKey || this._bzImgKey !== r[8] + tr) this.setState({ bzImgSt: 'loading' });
      try { img = await this.bzArt(r[8], tr); } catch (e) { if (alive()) this.setState({ bzImgSt: 'err' }); return; }
      if (!alive()) return;
      this._bzImgKey = r[8] + tr; this._bzImg = img;
      if (this.state.bzImgSt !== 'ok') this.setState({ bzImgSt: 'ok' });
      const off = document.createElement('canvas'); off.width = Math.round(z.w * k); off.height = Math.round(z.h * k);
      const I = this.bzInfo(r, D);
      const ok = await L.render(off, img, this.bzOpts(), I, null, alive);
      if (!ok || !alive() || !this._bzCv) return;
      const c = this._bzCv; if (c.width !== off.width) c.width = off.width; if (c.height !== off.height) c.height = off.height;
      c.getContext('2d').drawImage(off, 0, 0); off.width = off.height = 0;
      this.bzThumbs(img, I, tr, alive);
    },
    /* 設計選單的小縮圖：同一張卡畫六種設計（16:9），卡或特訓、文字開關變了才重畫 */
    async bzThumbs(img, I, tr, alive) {
      const L = this._bzLib, key = I.id + '|' + tr + '|' + (this.state.bz.tx ? 1 : 0) + '|' + JSON.stringify(this.state.bz.v || {});
      if (this._bzThumbKey === key) return;
      for (const d of L.DESIGNS) {
        const cv = (this._bzThumbCv || {})[d.id]; if (!cv) continue;
        const off = document.createElement('canvas'); off.width = 320; off.height = 180;
        const o = Object.assign(this.bzOpts(d.id), { flip: false });
        if (!(await L.render(off, img, o, I, null, alive)) || !alive()) return;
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
      if (!(D && L)) { this.bzLoad(); return out; }
      const r = this.bzRow(D), canTr = this.bzCanTr(r), z = this.bzSize(), I = this.bzInfo(r, D);
      const nm = ch => (NAMES[ch] || [])[0] || this.charShort(ch) || '#' + ch;
      out.bzCardImg = this.cardImg(r[8], canTr && wp.tr ? 4 : 1);
      out.bzCardName = r[7] || '#' + r[0];
      out.bzCardSub = nm(r[1]) + ' · ' + (RAR[r[2]] || '') + ' · ' + (this.UNITS[I.uk] || {}).n;
      out.bzCanTr = canTr;
      out.bzTrOpts = [{ v: '0', n: '特訓前', on: !wp.tr }, { v: '1', n: '特訓後', on: !!wp.tr }];
      /* 選卡 */
      out.bzPicking = !!s.bzPick;
      if (out.bzPicking) {
        const q = String(s.bzQ || '').trim().toLowerCase(), fr = s.bzFr || '', fu = s.bzFu || '', fc = s.bzFc || '';
        const cn = {}; for (const k in NAMES) cn[k] = (NAMES[k].join(' ') + ' ' + (this.charShort(+k) || '')).toLowerCase();
        const list = D.rows.filter(x => (!fr || String(x[2]) === fr) && (!fc || String(x[1]) === fc)
          && (!fu || unitOfChar(x[1]) === fu || (fu !== 'vs' && x[5] >= 0 && SUP[D.units[x[5]]] === fu))
          && (!q || String(x[0]) === q || (x[7] || '').toLowerCase().includes(q) || (cn[x[1]] || '').includes(q)));
        const N = s.bzN || 36;
        out.bzQ = s.bzQ || '';
        out.bzPickCnt = list.length > N ? fm('符合 {0} 張，先列 {1} 張', this.n(list.length), this.n(N)) : fm('符合 {0} 張', this.n(list.length));
        out.bzPickList = list.slice(0, N).map(x => ({ id: String(x[0]), img: this.cardImg(x[8], x[2]), name: x[7] || '#' + x[0], sub: nm(x[1]) + ' · ' + (RAR[x[2]] || ''), on: x[0] === r[0] }));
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
      out.bzHasSide = !!cur.side;
      out.bzSides = [{ v: '0', n: '文字在右', on: !wp.flip }, { v: '1', n: '文字在左', on: !!wp.flip }];
      out.bzTexts = [{ v: '1', n: '放上文字', on: !!wp.tx }, { v: '0', n: '只要圖', on: !wp.tx }];
      out.bzSizes = L.SIZES.map(x => ({ v: x.id, n: SIZE_N[x.id][0], sub: SIZE_N[x.id][1], on: x.id === z.id }));
      out.bzFx = String(Math.round(clamp01(wp.fx) * 100)); out.bzFy = String(Math.round(clamp01(wp.fy) * 100));
      out.bzAR = z.w + ' / ' + z.h;
      out.bzTall = z.h > z.w;
      out.bzImgLoading = s.bzImgSt === 'loading'; out.bzImgErr = s.bzImgSt === 'err';
      out.bzBusy = !!s.bzBusy; out.bzIdle = !s.bzBusy;
      out.bzPct = String(Math.round((s.bzPct || 0) * 100));
      out.bzPctTxt = fm('製作中… {0}%', Math.round((s.bzPct || 0) * 100));
      out.bzDlLabel = fm('下載 PNG（{0}×{1}）', z.w, z.h);
      out.bzFile = this.bzFile(I, z, cur.id);
      out.bzPrevNote = fm('預覽是縮小版；下載的是 {0}×{1} 原尺寸，字與紋理都更細。', z.w, z.h);
      out.bzMsg = s.bzMsg || ''; out.bzHasMsg = !!s.bzMsg;
      return out;
    },
    bzFile(I, z, d) { return 'SEKAI-' + I.en.replace(/[^A-Za-z0-9]+/g, '') + '-' + I.id + '-' + d + '-' + z.w + 'x' + z.h + '.png'; },
    bzThumbRef(id) {
      const R = this._bzTR || (this._bzTR = {});
      return R[id] || (R[id] = el => { const T = this._bzThumbCv || (this._bzThumbCv = {}); if (el) { T[id] = el; this._bzThumbKey = ''; this.bzQueue(); } else delete T[id]; });
    },
    /* 下載：畫面外開原尺寸畫布，分步畫（顯示進度），再轉 PNG */
    async bzDownload() {
      if (this.state.bzBusy) return;
      const D = this.bzData(), L = this._bzLib; if (!D || !L) return;
      const r = this.bzRow(D), wp = this.state.bz, tr = this.bzCanTr(r) && !!wp.tr, z = this.bzSize(), I = this.bzInfo(r, D), o = this.bzOpts();
      this.setState({ bzBusy: true, bzPct: 0.02, bzMsg: '' });
      let cv;
      try {
        const img = await this.bzArt(r[8], tr);
        cv = document.createElement('canvas'); cv.width = z.w; cv.height = z.h;
        await L.render(cv, img, o, I, p => this.setState({ bzPct: 0.05 + p * 0.85 }));
        this.setState({ bzPct: 0.94 });
        const blob = await new Promise((res, rej) => { try { cv.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); } catch (e) { rej(e); } });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = this.bzFile(I, z, o.design);
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
        this.setState({ bzBusy: false, bzPct: 1, bzMsg: fm('已下載 {0}', a.download) });
      } catch (e) {
        this.setState({ bzBusy: false, bzPct: 0, bzMsg: '下載失敗：原圖載不到或瀏覽器記憶體不足，換小一點的尺寸再試一次。' });
      } finally { if (cv) cv.width = cv.height = 0; }
    },
    bzH() {
      if (this._bzHs) return this._bzHs;
      const d = e => e.currentTarget.dataset, val = e => e.currentTarget.value;
      return (this._bzHs = {
        bzRef: el => { this._bzCv = el || null; if (el) this.bzQueue(); },
        onBzRetry: () => { this.setState({ bzErr: '' }); this.bzLoad(); },
        onBzImgRetry: () => { this._bzImgKey = ''; this.bzQueue(); },
        onBzOpen: () => { const open = !this.state.bzPick; this.setState({ bzPick: open, bzN: 36 }); if (open) setTimeout(() => { try { const el = document.getElementById('bzPicker'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (er) {} }, 60); },
        onBzQ: e => this.setState({ bzQ: val(e), bzN: 36 }),
        onBzF: e => { const x = d(e), patch = { [x.k]: this.state[x.k] === x.v ? '' : x.v, bzN: 36 }; if (x.k === 'bzFu') patch.bzFc = ''; this.setState(patch); },
        onBzMore: () => this.setState({ bzN: (this.state.bzN || 36) + 36 }),
        onBzPickCard: e => { const id = +d(e).id; if (!id) return; this._bzThumbKey = ''; this.bzSet({ id }, { bzPick: false, bzMsg: '' }); setTimeout(() => { try { const el = document.getElementById('bzStage'); if (el && this.state.mobile) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (er) {} }, 60); },
        onBzTr: e => this.bzSet({ tr: +d(e).v ? 1 : 0 }),
        onBzDesign: e => this.bzSet({ d: d(e).v }),
        onBzVar: e => { const wp = this.state.bz; this.bzSet({ v: Object.assign({}, wp.v, { [wp.d]: d(e).v }) }); },
        onBzSize: e => this.bzSet({ sz: d(e).v }),
        onBzText: e => this.bzSet({ tx: +d(e).v ? 1 : 0 }),
        onBzSide: e => this.bzSet({ flip: +d(e).v ? 1 : 0 }),
        onBzFx: e => this.bzSet({ fx: clamp01(+val(e) / 100) }),
        onBzFy: e => this.bzSet({ fy: clamp01(+val(e) / 100) }),
        onBzCenter: () => this.bzSet({ fx: 0.5, fy: 0.3 }),
        onBzDl: () => this.bzDownload(),
      });
    },
  };
}
