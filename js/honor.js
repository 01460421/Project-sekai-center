/* ---------- 稱號合成：照遊戲內名片的疊法把稱號畫出來 ----------
   收集室（稱號分頁列表與詳情）、Haruki 專區（名片上的稱號、持有稱號）、活動資料（排名獎勵）共用。
   只用 storage.sekai.best 上的官方素材，由這支程式疊圖；遊戲內建在主程式、素材庫沒有的部分（一般稱號的稀有度外框、
   等級菱形、羈絆稱號的底色）用 CSS／SVG 自己畫，形狀與位置照遊戲的 380×80（主稱號）／180×80（副稱號）座標。

   疊圖順序（下 → 上）：底圖 → 外框（依稀有度）→ 等級菱形 → 名次／段位圖或卷軸＋數字
   素材路徑（2026/12 用 S3 列舉確認過）：
   ・底圖        honor/<abn>/degree_main.webp、degree_sub.webp（台服桶有中文字版；稱號組有 backgroundAssetbundleName 的名次稱號用組的）
   ・名次圖      honor/<abn>/rank_main.webp（150×78）、rank_sub.webp（120×38）
   ・段位賽      底圖 rank_live/honor/<賽季>/degree_main.webp；段位圖 rank_live/honor/common/tier_NN/main.webp（180×78）、sub.webp（158×40）：只在日服桶
   ・LIVE Master 底圖 honor/honor_3013_100/degree_main.webp（各等級的 abn 不同）＋卷軸 scroll.webp（101×75），數字由程式寫上
   ・稱號組外框  honor_frame/<frameName>/frame_degree_m_<1-4>.webp、frame_degree_s_<1-4>.webp、等級圖 frame_degree_level_<1-4>.webp
                （生日稱號四種都有；活動組只有 3、4；應援祭 supportv2 沒有圖）：只在日服桶
   ・羈絆稱號    bonds_honor/word/<稱號語 abn>_0N.webp（字，380×80）＋ bonds_honor/character/chr_sd_<角色團體 id>_01.webp（Q 版，160×136）
   素材網址：台服先走台服桶（中文字），台服桶沒有的（外框、段位）固定日服桶；載不到時 js/app.js 的 onImgErr 會再換另一個桶。 */

export const HON_RN = { low: 1, middle: 2, high: 3, highest: 4 };
const RANKED = /^(第\s*\d+\s*名|TOP\s*\d+|\d+\s*位)$/i;

/* ---- 外框（遊戲內建、素材庫沒有）：自己畫的 SVG，膠囊外框＋依稀有度加裝飾 ---- */
function frameSvg(w, r) {
  const x0 = 9.5, x1 = w - 9.5, cy = 40;
  const g = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' + ({
    1: '<stop offset="0" stop-color="#8a89ad"/><stop offset="1" stop-color="#626188"/>',
    2: '<stop offset="0" stop-color="#eef2f8"/><stop offset=".5" stop-color="#a7b1c4"/><stop offset="1" stop-color="#d6dce8"/>',
    3: '<stop offset="0" stop-color="#fff0b8"/><stop offset=".45" stop-color="#e3a933"/><stop offset="1" stop-color="#ffd56a"/>',
    4: '<stop offset="0" stop-color="#ff9fd2"/><stop offset=".33" stop-color="#ffd76a"/><stop offset=".66" stop-color="#8fe3ff"/><stop offset="1" stop-color="#c89bff"/>'
  })[r] + '</linearGradient></defs>';
  let s = g + '<rect x="' + x0 + '" y="1.5" width="' + (x1 - x0) + '" height="77" rx="38.5" fill="none" stroke="url(#g)" stroke-width="' + (r > 2 ? 3.4 : 3) + '"/>';
  if (r >= 2) s += '<rect x="' + (x0 + 3) + '" y="4.5" width="' + (x1 - x0 - 6) + '" height="71" rx="35.5" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1"/>';
  const both = f => f(1) + f(-1);   // 左右對稱：-1 ＝ 右端
  const X = (d, x) => d > 0 ? x : w - x;
  const star = (x, y, k, c) => '<path d="M' + x + ' ' + (y - k) + 'Q' + x + ' ' + y + ' ' + (x + k) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y + k) + 'Q' + x + ' ' + y + ' ' + (x - k) + ' ' + y + 'Q' + x + ' ' + y + ' ' + x + ' ' + (y - k) + 'Z" fill="' + c + '" stroke="#fff" stroke-width=".8"/>';
  if (r === 2) s += both(d => star(X(d, 15), 13, 6, '#c3cbdb') + star(X(d, 9), 61, 4.5, '#dfe4ee'));
  if (r >= 3) {
    // 月桂葉：沿兩端的半圓排一串葉子
    const leaf = (d, a, c) => { const rad = a * Math.PI / 180, ccx = X(d, 48), x = ccx - d * Math.cos(rad) * 39, y = cy - Math.sin(rad) * 39;
      return '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="6.2" ry="2.6" fill="' + c + '" stroke="#fff" stroke-width=".7" transform="rotate(' + (d * (90 - a) + (d > 0 ? 30 : -30)).toFixed(0) + ' ' + x.toFixed(1) + ' ' + y.toFixed(1) + ')"/>'; };
    const cols = r === 4 ? ['#f7c548', '#9fd86b', '#f7c548', '#9fd86b', '#f7c548'] : ['#e7b23c', '#d39a22', '#e7b23c', '#d39a22', '#e7b23c'];
    s += both(d => [-52, -26, 0, 26, 52].map((a, i) => leaf(d, a, cols[i])).join(''));
    if (r === 4) {
      const flower = (x, y, c) => [0, 72, 144, 216, 288].map(a => { const rad = a * Math.PI / 180; return '<circle cx="' + (x + Math.cos(rad) * 3.2).toFixed(1) + '" cy="' + (y + Math.sin(rad) * 3.2).toFixed(1) + '" r="2.6" fill="' + c + '"/>'; }).join('') + '<circle cx="' + x + '" cy="' + y + '" r="1.8" fill="#fff6b0"/>';
      s += both(d => flower(X(d, 20), 9, '#ff8fc8') + flower(X(d, 6), 40, '#8fd4ff') + flower(X(d, 20), 71, '#ffb36b'));
      s += star(w / 2, 3, 4.5, '#ffe27a') + star(w / 2, 77, 4.5, '#ffe27a');
    } else s += star(w / 2, 2.5, 4, '#ffe08a');
  }
  return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' 80" preserveAspectRatio="none">' + s + '</svg>') + '")';
}

// 相容性：不用正規式 lookbehind／具名群組；字級用 cqw 時先給固定值當備援（iPad 舊版 WebKit）
let cssOn = false;
export function honorCss() {
  if (cssOn || typeof document === 'undefined') return;
  cssOn = true;
  const F = [1, 2, 3, 4].map(r => '.hon-m.hon-r' + r + '{--hon-f:' + frameSvg(380, r) + '}.hon-s.hon-r' + r + '{--hon-f:' + frameSvg(180, r) + '}').join('');
  const el = document.createElement('style');
  el.id = 'hon-css';
  el.textContent = F +
    '.hon{position:relative;display:block;width:100%;aspect-ratio:380/80;container-type:inline-size;isolation:isolate;overflow:hidden}' +
    '.hon.hon-s{aspect-ratio:180/80}' +
    '.hon>*{position:absolute;pointer-events:none;margin:0}' +
    '.hon-b,.hon-f,.hon-w{left:0;top:0;width:100%;height:100%;display:block;object-fit:fill;z-index:0}' +
    '.hon::after{content:"";position:absolute;inset:0;z-index:1;background:var(--hon-f) center/100% 100% no-repeat;pointer-events:none}' +
    '.hon.hon-fi::after{display:none}.hon-f{z-index:1}' +
    '.hon-lv{z-index:2;display:flex;left:14.21%;top:80%;width:21.05%;height:20%}' +
    '.hon-s .hon-lv{left:30%;width:44.44%}' +
    '.hon-d{flex:1 1 0;position:relative;height:100%}' +
    '.hon-d::before{content:"";position:absolute;inset:20%;transform:rotate(45deg);border-radius:1.5px;background:rgba(40,40,72,.38);box-shadow:inset 0 0 0 1px rgba(255,255,255,.75)}' +
    '.hon-d.on::before{background:linear-gradient(135deg,#fffbe0,#ffd23f 48%,#f39a12);box-shadow:inset 0 0 0 1px #fff,0 0 0 .6px #a8640a}' +
    '.hon-d.hi::before{background:linear-gradient(135deg,#fff0fa,#ff7cc6 48%,#9a6bff);box-shadow:inset 0 0 0 1px #fff,0 0 0 .6px #7a3aa8}' +
    '.hon-d.hon-di{background:center/contain no-repeat}.hon-d.hon-di::before{display:none}.hon-d.hon-di:not(.on){opacity:.3;filter:grayscale(1)}' +
    '.hon-rk{z-index:3;left:50%;top:0;width:39.47%;height:97.5%;object-fit:contain}' +
    '.hon-s .hon-rk{left:16.67%;top:52.5%;width:66.67%;height:47.5%}' +
    '.hon-rkm{z-index:3;left:50%;top:0;width:47.37%;height:97.5%;object-fit:contain}' +
    '.hon-s .hon-rkm{left:6.11%;top:50%;width:87.78%;height:50%}' +
    '.hon-sc{z-index:3;left:63.95%;top:3.75%;width:26.58%;height:93.75%}' +
    '.hon-s .hon-sc{left:21.94%;width:56.11%}' +
    '.hon-sc img{display:block;width:100%;height:100%}' +
    '.hon img.img-ph,.hon img.sb-miss{visibility:hidden!important}' +   // 載不到的層：不要蓋上全站的「圖片無法載入」佔位圖
    '.hon-sc b{position:absolute;left:4%;right:4%;top:51%;height:34%;display:flex;align-items:center;justify-content:center;font:900 12px/1 var(--font-num,system-ui),system-ui,sans-serif;font-size:calc(100cqw * 19 / 380);color:#fff;-webkit-text-stroke:2px #2b2f6e;-webkit-text-stroke-width:calc(100cqw * 3 / 380);paint-order:stroke fill;letter-spacing:.02em}' +
    '.hon-s .hon-sc b{font-size:calc(100cqw * 19 / 180);-webkit-text-stroke-width:calc(100cqw * 3 / 180)}' +
    '.hon-bg{z-index:0;left:2.63%;top:1.9%;right:2.63%;bottom:1.9%;border-radius:var(--r-pill);overflow:hidden;background:linear-gradient(100deg,var(--c1,#9aa) 0 49.5%,#fff 49.5% 50.5%,var(--c2,#a9b) 50.5%)}' +
    '.hon-bg img{position:absolute;bottom:-6%;height:112%;width:auto}' +
    '.hon-bg .hon-c1{left:6%}.hon-bg .hon-c2{right:6%;transform:scaleX(-1)}' +
    '.hon-s .hon-bg .hon-c1{left:-4%}.hon-s .hon-bg .hon-c2{right:-4%}';
  document.head.appendChild(el);
}

/* 素材網址：台服的字在台服桶；台服桶沒有的資料夾固定日服桶 */
const roots = env => {
  const jp = env.jp || 'https://storage.sekai.best/sekai-jp-assets';
  const tc = env.srv === 'jp' ? jp : jp.replace('sekai-jp-assets', 'sekai-tc-assets'), miss = env.miss;
  // 台服桶還沒有的（data/collection-assets.js 的 HONOR_TC_MISS）直接走日服桶
  return { jp, loc: tc, of: abn => (miss && miss.has && miss.has(abn) ? jp : tc) };
};
const lvNum = d => { const m = /(\d[\d,]*)/.exec(String(d || '')); return m ? m[1].replace(/,/g, '') : ''; };

/* 等級菱形：最多 5 格；6～10 級時前 (等級-5) 格換成高階色（遊戲 10 級稱號的升階） */
function diamonds(lv, max, icon) {
  const n = Math.min(5, max), out = [];
  if (max <= 1) return out;
  const hi = lv > 5 ? lv - 5 : 0, on = Math.min(lv, 5);
  for (let i = 0; i < n; i++) out.push({ c: 'hon-d' + (icon ? ' hon-di' : '') + (i < on ? ' on' : '') + (!icon && i < hi ? ' hi' : ''), st: icon ? 'background-image:url(' + icon + ')' : '' });
  return out;
}

/* 一個一般稱號的畫面資料。
   h：master 的 honors 列（id、name、assetbundleName、honorRarity、levels…）
   g：它的 honorGroups 列（honorType、backgroundAssetbundleName、frameName），沒有給 {}
   o：{ lv：顯示的等級（預設最高）, sub：半寬（副稱號）, num：LIVE Master 的數字（沒給就用該等級條件裡的數字） }
   env：{ jp：日服桶網址, srv：'tw'｜'jp' } */
export function honorView(h, g, o, env) {
  h = h || {}; g = g || {}; o = o || {};
  const R = roots(env || {}), sub = !!o.sub, MS = sub ? 'sub' : 'main', levels = h.levels || [];
  const max = Math.max(1, levels.length), lv = Math.max(1, Math.min(max, +o.lv || max));
  const L = levels[lv - 1] || {};
  const mission = !h.assetbundleName && !!L.assetbundleName;   // LIVE Master：每個等級自己的 abn 與稀有度
  const abn = mission ? L.assetbundleName : (h.assetbundleName || '');
  const rar = (mission && L.honorRarity) || h.honorRarity || 'low', rn = HON_RN[rar] || 1;
  const v = { cls: 'hon ' + (sub ? 'hon-s' : 'hon-m') + ' hon-r' + rn, base: '', fr: '', rk: '', rkc: 'hon-rk', scr: '', num: '', lv: [], hasLv: false, bonds: false, alt: h.name || '' };
  if (g.honorType === 'rank_match') {
    v.base = g.backgroundAssetbundleName ? R.jp + '/rank_live/honor/' + g.backgroundAssetbundleName + '/degree_' + MS + '.webp' : '';
    v.rk = abn ? R.jp + '/rank_live/honor/' + abn + '/' + MS + '.webp' : ''; v.rkc = 'hon-rkm';
  } else if (RANKED.test(h.name || '')) {
    const bg = g.backgroundAssetbundleName || abn;
    v.base = bg ? R.of(bg) + '/honor/' + bg + '/degree_' + MS + '.webp' : '';
    v.rk = abn ? R.of(abn) + '/honor/' + abn + '/rank_' + MS + '.webp' : '';
  } else {
    const bg = abn || g.backgroundAssetbundleName;
    v.base = bg ? R.of(bg) + '/honor/' + bg + '/degree_' + MS + '.webp' : '';
  }
  if (mission) { v.scr = R.of(abn) + '/honor/' + abn + '/scroll.webp'; v.num = String(o.num != null && o.num !== '' ? o.num : lvNum(L.description)); }
  // 稱號組自己的外框（生日四種都有；活動組只有稀有、最高；應援祭 supportv2 沒有圖 → 用畫的）
  const fn = g.frameName || '';
  let lvIcon = '';
  if (fn && !/supportv2/.test(fn) && (/birthday/.test(fn) || rn >= 3)) {
    v.fr = R.jp + '/honor_frame/' + fn + '/frame_degree_' + (sub ? 's' : 'm') + '_' + rn + '.webp'; v.cls += ' hon-fi';
    if (/birthday/.test(fn)) lvIcon = R.jp + '/honor_frame/' + fn + '/frame_degree_level_' + rn + '.webp';
  }
  if (!mission) { v.lv = diamonds(lv, max, lvIcon); v.hasLv = v.lv.length > 0; }
  v.hasNum = !!v.scr;
  return v;
}

/* 羈絆稱號：o = { u1, u2：角色團體 id（gameCharacterUnitId）, c1, c2：兩人的代表色, word：稱號語 abn（沒有就只有兩人）, rarity, lv, max, sub } */
export function bondsView(o, env) {
  o = o || {};
  const R = roots(env || {}), sub = !!o.sub, rn = HON_RN[o.rarity] || 1, pad = n => String(n).padStart(2, '0');
  const lv = Math.max(1, +o.lv || 1), max = Math.max(1, +o.max || 1);
  const v = { cls: 'hon ' + (sub ? 'hon-s' : 'hon-m') + ' hon-r' + rn, base: '', fr: '', rk: '', rkc: 'hon-rk', scr: '', num: '', hasNum: false, bonds: true, alt: o.name || '',
    bst: '--c1:' + (o.c1 || '#9aa6c4') + ';--c2:' + (o.c2 || '#c4a6b8'),
    s1: o.u1 ? R.jp + '/bonds_honor/character/chr_sd_' + pad(o.u1) + '_01.webp' : '', s2: o.u2 ? R.jp + '/bonds_honor/character/chr_sd_' + pad(o.u2) + '_01.webp' : '',
    word: !sub && o.word ? R.loc + '/bonds_honor/word/' + o.word + '_' + pad(Math.min(3, rn)) + '.webp' : '' };
  v.lv = diamonds(Math.min(lv, max), max, ''); v.hasLv = v.lv.length > 0;
  return v;
}

honorCss();
