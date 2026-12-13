/* ---------- 稱號合成：照遊戲內名片的疊法把稱號畫出來 ----------
   收集室（稱號分頁列表與詳情）、Haruki 專區（名片上的稱號、持有稱號）、活動資料（排名獎勵）、玩家名片頁共用。
   座標全部照遊戲的 380×80（主稱號）／180×80（副稱號），CSS 用百分比換算，所以任何寬度、任何 devicePixelRatio 都對得齊。

   疊圖順序（下 → 上）：底圖 → 外框 → 等級圖示 → 名次／段位圖或卷軸＋數字
   ・底圖        稱號組有 backgroundAssetbundleName 就用組的（名次、メモリアル、生日稱號都共用組的底圖），沒有才用稱號自己的
                 honor/<abn>/degree_main.webp（380×80）、degree_sub.webp（180×80）
   ・名次圖      名稱是 TOPxx／x位／第x名，或 abn 是 honor_top_*、honor_memorial：honor/<abn>/rank_main.webp
                 一般是 150×78（主稱號放在 x=190）、120×38（副稱號放在 x=30, y=42）；
                 有自訂外框的活動（abn 形如 honor_top_000100_event_xxx）是整張 380×80／180×80 的疊圖
   ・段位賽      底圖 rank_live/honor/<賽季>/degree_*.webp；段位圖 rank_live/honor/<abn>/main.webp（180×78，x=190）、sub.webp（158×40，x=11, y=40）
   ・LIVE Master 每個等級自己的 abn：底圖＋ scroll.webp（101×75，主稱號 x=215, y=3；副稱號置中），卷軸下緣寫數字
   ・外框        遊戲內建的稀有度外框 img/honor/fm_1..4.webp、fs_1..4.webp（遊戲解包圖；low 只有 364／164 寬，放在 x=8）
                 稱號組有 frameName：honor_frame/<frameName>/frame_degree_m|s_<1-4>.webp（生日四種都有；活動組只有 3、4，其餘照用內建）
   ・等級圖示    img/honor/lv.webp（16×16）從 x=50 起每 16px 一顆、y=61，只畫已達成的等級；6～10 級的前 (等級-5) 顆換成高階色
                 生日組用 honor_frame/<frameName>/frame_degree_level_<稀有度>.webp（19×18）
   ・羈絆稱號    兩人的代表色左右各半（x=10～370 的圓角膠囊）＋內側白邊＋兩人的 Q 版（bonds_honor/character/chr_sd_<角色團體 id>_01.webp，160×136）
                 ＋稱號語（bonds_honor/word/<abn>_0N.webp，380×80，只有主稱號）＋等級圖示＋外框；副稱號只露出兩人各半邊
   素材網址：台服先走台服桶（中文字），台服桶沒有的（外框、段位、HONOR_TC_MISS）固定日服桶；載不到時 js/app.js 的 onImgErr 會再換另一個桶，
   兩個桶都沒有就把那一層藏起來，底下的 .hon::before 會露出稱號名稱的膠囊，不會出現破圖。 */

export const HON_RN = { low: 1, middle: 2, high: 3, highest: 4 };
const RANKED = /^(第\s*\d+\s*名|TOP\s*\d+|\d+\s*位)/i;
const IMG = '/img/honor/';
const P = (n, d) => +(n * 100 / d).toFixed(4) + '%';   // 遊戲座標 → 百分比

// 相容性：不用正規式 lookbehind／具名群組／:has()；字級用 cqw 時先給固定值當備援（iPad 舊版 WebKit）
let cssOn = false;
export function honorCss() {
  if (cssOn || typeof document === 'undefined') return;
  cssOn = true;
  const el = document.createElement('style');
  el.id = 'hon-css';
  el.textContent =
    "@font-face{font-family:'HonNum';font-weight:900;font-display:swap;src:url(" + IMG + "num.woff2) format('woff2');unicode-range:U+30-39}" +   // 數字字型：M PLUS 1 Black（OFL，只取 0-9），接近遊戲內的粗黑數字
    '.hon{position:relative;display:block;width:100%;aspect-ratio:380/80;container-type:inline-size;isolation:isolate;overflow:hidden;-webkit-user-select:none;user-select:none}' +
    '.hon.hon-s{aspect-ratio:180/80}' +
    '@supports not (aspect-ratio:1){.hon{height:0;padding-top:21.0526%}.hon.hon-s{padding-top:44.4444%}}' +
    // 底：稱號名稱的膠囊（圖還沒載到或兩個桶都沒有時看到的就是它）
    '.hon::before{content:attr(aria-label);position:absolute;left:2.6316%;right:2.6316%;top:2.5%;bottom:2.5%;border-radius:999px;z-index:0;display:flex;align-items:center;justify-content:center;padding:0 8%;' +
    'background:linear-gradient(180deg,#f4f6fb,#dfe3ee);color:#5a5f7a;font:700 12px/1.15 system-ui,sans-serif;font-size:calc(100cqw * 22 / 380);text-align:center;overflow:hidden;box-sizing:border-box}' +
    '.hon-s::before{left:5.5556%;right:5.5556%;font-size:calc(100cqw * 16 / 180);padding:0 10%}' +
    '.hon>*{position:absolute;pointer-events:none;margin:0;max-width:none}' +
    '.hon img{display:block;border:0;-webkit-user-drag:none}' +
    '.hon-b,.hon-w{left:0;top:0;width:100%;height:100%;object-fit:fill;z-index:1}' +
    '.hon-f{left:0;top:0;width:100%;height:100%;object-fit:fill;z-index:3}' +
    '.hon-m.hon-f1 .hon-f{left:' + P(8, 380) + ';width:' + P(364, 380) + '}.hon-s.hon-f1 .hon-f{left:' + P(8, 180) + ';width:' + P(164, 180) + '}' +
    // 等級圖示：每顆自己定位（left 由 style 給）
    '.hon-lv{z-index:4;left:0;top:0;width:100%;height:100%}' +
    '.hon-d{position:absolute;top:' + P(61, 80) + ';width:' + P(16, 380) + ';height:' + P(16, 80) + ';background:url(' + IMG + 'lv.webp) center/100% 100% no-repeat}' +
    '.hon-s .hon-d{width:' + P(16, 180) + '}' +
    '.hon-d.hi{filter:hue-rotate(105deg) saturate(1.35) brightness(.95)}.hon-d.hi2{filter:hue-rotate(-125deg) saturate(1.7) brightness(1.15)}' +
    '.hon-d.hon-di{top:' + P(60, 80) + ';width:' + P(19, 380) + ';height:' + P(18, 80) + ';background-size:100% 100%}.hon-s .hon-d.hon-di{width:' + P(19, 180) + '}' +
    // 名次圖
    '.hon-rk{z-index:5;left:' + P(190, 380) + ';top:0;width:' + P(150, 380) + ';height:' + P(78, 80) + ';object-fit:fill}' +
    '.hon-s .hon-rk{left:' + P(30, 180) + ';top:' + P(42, 80) + ';width:' + P(120, 180) + ';height:' + P(38, 80) + '}' +
    '.hon-rkf,.hon-s .hon-rkf{z-index:5;left:0;top:0;width:100%;height:100%;object-fit:fill}' +
    '.hon-rkm{z-index:5;left:' + P(190, 380) + ';top:0;width:' + P(180, 380) + ';height:' + P(78, 80) + ';object-fit:fill}' +
    '.hon-s .hon-rkm{left:' + P(11, 180) + ';top:' + P(40, 80) + ';width:' + P(158, 180) + ';height:' + P(40, 80) + '}' +
    // LIVE Master 卷軸＋數字
    '.hon-sc{z-index:5;left:' + P(215, 380) + ';top:' + P(3, 80) + ';width:' + P(101, 380) + ';height:' + P(75, 80) + '}' +
    '.hon-s .hon-sc{left:' + P(39.5, 180) + ';width:' + P(101, 180) + '}' +
    '.hon-sc img{position:absolute;left:0;top:0;width:100%;height:100%}' +
    '.hon-sc b{position:absolute;left:8%;right:14%;top:66%;height:28%;display:flex;align-items:center;justify-content:center;font:normal 900 12px/1 "HonNum","Archivo",system-ui,sans-serif;font-size:calc(100cqw * 18 / 380);color:#fff;' +
    'text-shadow:0 0 1px rgba(40,20,60,.55),0 1px 1px rgba(40,20,60,.35);letter-spacing:.02em;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    '.hon-s .hon-sc b{font-size:calc(100cqw * 18 / 180)}' +
    '.hon img.img-ph,.hon img.sb-miss{visibility:hidden!important}' +   // 載不到的層：不要蓋上全站的「圖片無法載入」佔位圖
    // 羈絆稱號：x=10～370 的圓角膠囊，左右兩人代表色，內側白邊，Q 版在兩端
    '.hon-bg{z-index:1;left:' + P(10, 380) + ';top:0;width:' + P(360, 380) + ';height:100%;border-radius:' + P(40, 360) + '/50%;overflow:hidden;background:linear-gradient(90deg,var(--c1,#9aa6c4) 50%,var(--c2,#c4a6b8) 50%)}' +
    '.hon-s .hon-bg{left:' + P(10, 180) + ';width:' + P(160, 180) + ';border-radius:25%/50%}' +
    '.hon-bg::before{content:"";position:absolute;left:' + P(2, 360) + ';right:' + P(2, 360) + ';top:' + P(2, 80) + ';bottom:' + P(2, 80) + ';border-radius:' + P(38, 356) + '/50%;' +
    'box-shadow:inset 0 0 0 6px rgba(255,255,255,.92);box-shadow:inset 0 0 0 calc(100cqw * 8 / 380) rgba(255,255,255,.92);background:radial-gradient(ellipse at 50% 50%,rgba(255,255,255,.35),rgba(255,255,255,0) 65%)}' +
    '.hon-s .hon-bg::before{left:' + P(2, 160) + ';right:' + P(2, 160) + ';border-radius:' + P(38, 156) + '/50%;box-shadow:inset 0 0 0 4px rgba(255,255,255,.92);box-shadow:inset 0 0 0 calc(100cqw * 6 / 180) rgba(255,255,255,.92)}' +
    '.hon-bg img{position:absolute;top:' + P(-43, 80) + ';width:' + P(160, 360) + ';height:' + P(136, 80) + '}' +
    '.hon-bg .hon-c1{left:' + P(-10, 360) + '}.hon-bg .hon-c2{left:' + P(208, 360) + '}' +
    '.hon-s .hon-bg img{top:' + P(-21, 80) + ';width:' + P(120, 160) + ';height:' + P(102, 80) + '}' +
    '.hon-s .hon-bg .hon-c1{left:' + P(-10, 160) + ';-webkit-clip-path:inset(0 25% 0 0);clip-path:inset(0 25% 0 0)}' +
    '.hon-s .hon-bg .hon-c2{left:' + P(50, 160) + ';-webkit-clip-path:inset(0 0 0 25%);clip-path:inset(0 0 0 25%)}' +
    '.hon-w{z-index:2}';
  document.head.appendChild(el);
}

/* 素材網址：台服的字在台服桶；台服桶沒有的資料夾固定日服桶 */
const roots = env => {
  const jp = env.jp || 'https://storage.sekai.best/sekai-jp-assets';
  const tc = env.srv === 'jp' ? jp : jp.replace('sekai-jp-assets', 'sekai-tc-assets'), miss = env.miss;
  // 台服桶還沒有的（data/collection-assets.js 的 HONOR_TC_MISS）直接走日服桶
  // 段位賽（rank_live）sekai.best 的台服桶沒有 → 台服改用 pjsk.moe 的台服桶（中文字的段位圖）
  const rk = env.srv === 'jp' ? jp : (env.tw || 'https://storage.pjsk.moe/sekai-tw-assets');
  return { jp, rk, loc: tc, img: env.img || IMG, of: abn => (miss && miss.has && miss.has(abn) ? jp : tc) };
};
const lvNum = d => { const m = /(\d[\d,]*)/.exec(String(d || '')); return m ? m[1].replace(/,/g, '') : ''; };

/* 等級圖示：只畫已達成的等級（最多 5 顆）；6～10 級前幾顆換紫色，11 級以上再換金色。max ≤ 1 的稱號不畫 */
function diamonds(lv, max, icon, sub) {
  const out = [];
  if (max <= 1) return out;
  lv = Math.max(1, Math.min(lv, max));
  // 1～5：青色顆數；6～10：前 (等級-5) 顆變紫；11 以上：五顆紫底，前 (等級-10) 顆再升成金色
  const top = lv > 10 ? Math.min(5, lv - 10) : 0;
  const n = lv > 10 ? 5 : Math.min(5, lv), hi = lv > 10 ? 5 : (lv > 5 ? lv - 5 : 0), W = sub ? 180 : 380, step = icon ? 17 : 16;
  for (let i = 0; i < n; i++) out.push({ c: 'hon-d on' + (icon ? ' hon-di' : '') + (i < top ? ' hi2' : (i < hi ? ' hi' : '')), st: 'left:' + P(50 + step * i, W) + (icon ? ';background-image:url(' + icon + ')' : '') });
  return out;
}

/* 合成結果快取：同一個稱號、同一組參數回傳同一個物件（列表重繪時不用重算，React 也少比對） */
const CACHE = new Map();
const memo = (k, f) => { let v = CACHE.get(k); if (!v) { if (CACHE.size > 3000) CACHE.clear(); v = f(); CACHE.set(k, v); } return v; };
const envKey = env => (env.srv || '') + '|' + (env.jp || '') + '|' + (env.miss && env.miss.size || 0) + '|' + (env.img || '');

/* 一個一般稱號的畫面資料。
   h：master 的 honors 列（id、name、assetbundleName、honorRarity、levels…）
   g：它的 honorGroups 列（honorType、backgroundAssetbundleName、frameName），沒有給 {}
   o：{ lv：顯示的等級（預設最高）, sub：半寬（副稱號）, num：LIVE Master 的數字（沒給就用該等級條件裡的數字） }
   env：{ jp：日服桶網址, srv：'tw'｜'jp', miss：台服桶缺的 abn Set, img：內建外框圖的資料夾（預設 /img/honor/） } */
export function honorView(h, g, o, env) {
  h = h || {}; g = g || {}; o = o || {}; env = env || {};
  const k = [h.id, h.assetbundleName, h.honorRarity, h.name, (h.levels || []).length, g.id, g.honorType, g.backgroundAssetbundleName, g.frameName, o.lv, o.sub ? 1 : 0, o.num, envKey(env)].join('|');
  return memo('h|' + k, () => buildHonor(h, g, o, env));
}
function buildHonor(h, g, o, env) {
  const R = roots(env), sub = !!o.sub, MS = sub ? 'sub' : 'main', levels = h.levels || [];
  const max = Math.max(1, levels.length);
  let lv = Math.max(1, Math.min(max, +o.lv || max));
  const mission = !h.assetbundleName && !!(levels[0] && levels[0].assetbundleName);
  // LIVE Master：每 100 首換一個 abn（卷軸顏色跟著變）→ 有給玩家的數字就照數字挑等級（達成條件 ≤ 數字的最高等級）
  if (mission && o.num != null && o.num !== '' && isFinite(+o.num)) {
    let k = 0;
    for (let i = 0; i < levels.length; i++) { const need = +lvNum(levels[i].description); if (need > 0 && need <= +o.num) k = i + 1; }
    if (k) lv = k;
  }
  const L = levels[lv - 1] || {};   // LIVE Master：每個等級自己的 abn 與稀有度
  const abn = mission ? L.assetbundleName : (h.assetbundleName || '');
  const rar = (mission && L.honorRarity) || h.honorRarity || 'low', rn = HON_RN[rar] || 1;
  const v = { cls: 'hon ' + (sub ? 'hon-s' : 'hon-m') + ' hon-r' + rn, base: '', fr: '', rk: '', rkc: 'hon-rk', scr: '', num: '', lv: [], hasLv: false, bonds: false, alt: h.name || '' };
  const bg = g.backgroundAssetbundleName || '';
  if (g.honorType === 'rank_match') {
    v.base = bg ? R.rk + '/rank_live/honor/' + bg + '/degree_' + MS + '.webp' : '';
    v.rk = abn ? R.rk + '/rank_live/honor/' + abn + '/' + MS + '.webp' : ''; v.rkc = 'hon-rkm';
  } else {
    const b = bg || abn;
    v.base = b ? R.of(b) + '/honor/' + b + '/degree_' + MS + '.webp' : '';
    if (abn && !mission && (RANKED.test(h.name || '') || /^honor_top_/.test(abn) || abn === 'honor_memorial')) {
      v.rk = R.of(abn) + '/honor/' + abn + '/rank_' + MS + '.webp';
      if (/^honor_top_\d+_event_/.test(abn)) v.rkc = 'hon-rkf';   // 自訂外框活動的名次圖是整張疊圖
    }
  }
  if (mission) { v.scr = R.of(abn) + '/honor/' + abn + '/scroll.webp'; v.num = String(o.num != null && o.num !== '' ? o.num : lvNum(L.description)); }
  // 外框：稱號組自己的（生日四種都有；活動組只有稀有、最高；應援祭 supportv2 沒有圖）→ 其餘用遊戲內建的稀有度外框
  const fn = g.frameName || '';
  let lvIcon = '';
  if (fn && !/supportv2/.test(fn) && (/birthday/.test(fn) || rn >= 3)) {
    v.fr = R.jp + '/honor_frame/' + fn + '/frame_degree_' + (sub ? 's' : 'm') + '_' + rn + '.webp'; v.cls += ' hon-fi';
    if (/birthday/.test(fn)) lvIcon = R.jp + '/honor_frame/' + fn + '/frame_degree_level_' + rn + '.webp';
  } else {
    v.fr = R.img + 'f' + (sub ? 's' : 'm') + '_' + rn + '.webp';
    if (rn === 1) v.cls += ' hon-f1';
  }
  if (!mission) { v.lv = diamonds(lv, max, lvIcon, sub); v.hasLv = v.lv.length > 0; }
  v.hasNum = !!v.scr;
  return v;
}

/* 羈絆稱號：o = { u1, u2：角色團體 id（gameCharacterUnitId）, c1, c2：兩人的代表色, word：稱號語 abn（沒有就只有兩人）, rarity, lv, max, sub,
   swap：左右對調（遊戲的 viewType reverse）, wordVar：稱號語圖的版本 1～3（預設依稀有度） } */
export function bondsView(o, env) {
  o = o || {}; env = env || {};
  const k = [o.u1, o.u2, o.c1, o.c2, o.word, o.rarity, o.lv, o.max, o.sub ? 1 : 0, o.swap ? 1 : 0, o.wordVar, o.name, envKey(env)].join('|');
  return memo('b|' + k, () => buildBonds(o, env));
}
function buildBonds(o, env) {
  const R = roots(env), sub = !!o.sub, rn = HON_RN[o.rarity] || 1, pad = n => String(n).padStart(2, '0');
  const lv = Math.max(1, +o.lv || 1), max = Math.max(1, +o.max || 1);
  const sw = !!o.swap, u1 = sw ? o.u2 : o.u1, u2 = sw ? o.u1 : o.u2, c1 = sw ? o.c2 : o.c1, c2 = sw ? o.c1 : o.c2;
  const wv = Math.max(1, Math.min(3, +o.wordVar || Math.min(3, rn)));
  const v = { cls: 'hon ' + (sub ? 'hon-s' : 'hon-m') + ' hon-r' + rn + (rn === 1 ? ' hon-f1' : ''), base: '', fr: R.img + 'f' + (sub ? 's' : 'm') + '_' + rn + '.webp', rk: '', rkc: 'hon-rk', scr: '', num: '', hasNum: false, bonds: true, alt: o.name || '',
    bst: '--c1:' + (c1 || '#9aa6c4') + ';--c2:' + (c2 || '#c4a6b8'),
    s1: u1 ? R.jp + '/bonds_honor/character/chr_sd_' + pad(u1) + '_01.webp' : '', s2: u2 ? R.jp + '/bonds_honor/character/chr_sd_' + pad(u2) + '_01.webp' : '',
    word: !sub && o.word ? R.loc + '/bonds_honor/word/' + o.word + '_' + pad(wv) + '.webp' : '' };
  v.lv = diamonds(Math.min(lv, max), max, '', sub); v.hasLv = v.lv.length > 0;
  return v;
}

/* 把 honorView／bondsView 的結果組成 HTML 字串（不用範本引擎的頁面用，例如玩家名片頁）。
   opts：{ lazy：預設 true（loading="lazy"）, onerr：img 的 onerror 屬性字串（預設：換另一個桶再試一次，仍失敗就藏起來） } */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const ERR = "var u=this.src;if(!this.dataset.a&&u.indexOf('storage.pjsk.moe/sekai-tw-assets')>0){this.dataset.a=1;this.src=u.replace('storage.pjsk.moe/sekai-tw-assets','storage.sekai.best/sekai-jp-assets')}else if(!this.dataset.a&&/sekai-(jp|tc)-assets/.test(u)){this.dataset.a=1;this.src=u.indexOf('sekai-jp-assets')>0?u.replace('sekai-jp-assets','sekai-tc-assets'):u.replace('sekai-tc-assets','sekai-jp-assets')}else this.style.visibility='hidden'";
export function honorHtml(v, opts) {
  if (!v) return '';
  opts = opts || {};
  const lz = opts.lazy === false ? '' : ' loading="lazy"', oe = opts.onerr != null ? opts.onerr : ERR;
  const im = (c, src) => src ? '<img' + (c ? ' class="' + c + '"' : '') + ' src="' + esc(src) + '" alt=""' + lz + ' decoding="async" referrerpolicy="no-referrer"' + (oe ? ' onerror="' + esc(oe) + '"' : '') + '>' : '';
  let s = '<div class="' + esc(v.cls) + '" role="img" aria-label="' + esc(v.alt) + '">';
  if (v.bonds) s += '<span class="hon-bg" style="' + esc(v.bst) + '">' + im('hon-c1', v.s1) + im('hon-c2', v.s2) + '</span>' + im('hon-w', v.word);
  s += im('hon-b', v.base) + im('hon-f', v.fr);
  if (v.hasLv) s += '<span class="hon-lv">' + v.lv.map(d => '<i class="' + esc(d.c) + '" style="' + esc(d.st) + '"></i>').join('') + '</span>';
  s += im(v.rkc, v.rk);
  if (v.hasNum) s += '<span class="hon-sc">' + im('', v.scr) + '<b>' + esc(v.num) + '</b></span>';
  return s + '</div>';
}

honorCss();
