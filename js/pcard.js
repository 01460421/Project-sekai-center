/* ---------- 個人檔案卡（帳號分析的「個人檔案」分頁，js/pg-profile.js 切到那一頁才載） ----------
   把公開檔案（台服 HiSekai /user/{id}/profile；日服或補充用 Haruki 公開 suite）排成一張個人檔案：
   左欄 隊長卡頭像、暱稱、伺服器與 ID、Rank、X 帳號、自我介紹、名片上的三個稱號、目前隊伍五張卡（等級、星數與特訓、專精、屬性）；
   右欄 各難度 Clear／Full Combo／All Perfect、26 位角色等級、挑戰 Live 最高分、協力 MVP 與 SUPERSTAR 次數。
   「自訂樣式」：主題（跟著網站／明亮／深色／玻璃／六個團體色／推角色）、強調色、背景（漸層／純色／隊長卡面模糊／隊伍任一張卡面／自己的圖片）、
   圓角、字重與字級、版面（雙欄／單欄／精簡）、區塊開關與順序、隊伍顯示方式、自我介紹覆寫。
   樣式存在這台裝置（localStorage，讀寫都包 try/catch），也編進分享網址的 pcs 參數，別人打開看到同一個樣子（上傳的圖不會進網址）。
   「下載成圖片」用 Canvas 照目前樣式重畫一張 PNG：素材站的圖都帶 crossOrigin（storage.sekai.best 有開 CORS），
   角色頭像、屬性圖示、站標是本站檔案；載不到的圖就略過，不讓整張失敗。
   稱號照 js/honor.js 的 honorView／bondsView（同一套疊圖資料）畫；這支只呼叫它，不改它。
   相容性：不用 ?. ?? ??= ||=、.at()、findLast、structuredClone、正規式 lookbehind／具名群組（iPad 舊版 WebKit）。 */

const DIFFS = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const DN = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT', master: 'MASTER', append: 'APPEND' };
// 難度色：跟 js/app.js 的 DIFF_COLOR 同一組（全站的難度標籤都用這組）
const DC = { easy: '#54ba54', normal: '#42abd4', hard: '#eba041', expert: '#e0576a', master: '#8a50d6', append: '#f0619e' };
const ATTRS = ['cool', 'happy', 'mysterious', 'cute', 'pure'];
const UNIT_C = { ln: '#4455dd', mmj: '#88cc44', vbs: '#ee6644', wxs: '#ffbb33', n25: '#aa66cc', vs: '#33ccbb' };
const UNIT_N = { ln: 'Leo/need', mmj: 'MORE MORE JUMP!', vbs: 'Vivid BAD SQUAD', wxs: 'Wonderlands×Showtime', n25: '25時，Nightcord見。', vs: 'VIRTUAL SINGER' };
const BLOCKS = { A: '基本資料', T: '稱號', D: '隊伍', C: '通關統計', R: '角色等級', X: '挑戰 Live／協力' };
const LEFT = 'ATD';   // 雙欄時放左欄的區塊；其餘在右欄。順序在各欄內生效
const SANS = "'Noto Sans TC','PingFang TC','Microsoft JhengHei',system-ui,sans-serif";
const MONO = "'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace";
const DEF = { th: 'site', ch: 0, ac: '', bg: 'grad', bc: 0, bb: 14, b1: '', b2: '', rd: 16, fw: 'n', fs: 100, ly: 'two', bl: 'ATDCRX', dk: 'flma', bio: '' };
const LS = 'sekai-pcard-style', LS_IMG = 'sekai-pcard-bgimg';
const THEMES = ['site', 'light', 'dark', 'glass', 'ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs', 'oshi'];
const TH_N = { site: '跟著網站', light: '明亮', dark: '深色', glass: '玻璃', oshi: '推角色' };
const BG_N = [['grad', '漸層'], ['solid', '純色'], ['leader', '隊長卡面（模糊）'], ['card', '隊伍裡的卡面'], ['upload', '自己的圖片'], ['none', '不放背景']];
const LY_N = [['two', '雙欄'], ['stack', '單欄'], ['compact', '精簡']];
const FW_N = [['l', '細'], ['n', '一般'], ['b', '粗']];
const DK_N = [['f', '卡框'], ['l', '等級'], ['m', '專精'], ['a', '屬性']];

// 放進 HTML 屬性或接在標籤後面的字：抽成常數，翻譯工具（tools/i18n-strings.mjs）才收得到乾淨的原文
const L = { up: '上移', down: '下移', bg1: '背景顏色 1', bg2: '背景顏色 2', mr: '專精', follow: '跟著主題', cfg: '自訂樣式', link: '複製分享連結', png: '下載成圖片', shared: '正在看分享連結裡的樣式', mine: '改用我的樣式', reset: '重設為預設樣式', saved: '樣式自動存在這台裝置；分享連結會帶上目前的樣式', bioPh: '留空就用遊戲裡的自我介紹', bioAria: '自訂自我介紹' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => v == null ? '—' : Number(v).toLocaleString('en-US');
const HEX = /^#[0-9a-f]{6}$/i;

/* ===== 顏色小工具 ===== */
const rgb = h => { const x = parseInt(String(h).slice(1), 16); return [x >> 16 & 255, x >> 8 & 255, x & 255]; };
const hex = a => '#' + a.map(v => ('0' + Math.max(0, Math.min(255, Math.round(v))).toString(16)).slice(-2)).join('');
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return hex(A.map((v, i) => v + (B[i] - v) * t)); };
const lum = a => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const rgba = (h, a) => { const c = rgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
// 強調色在白底上至少 3:1（字、框線看得清楚）；深色主題反過來往亮調
function deep(h, dark) {
  const c = rgb(h);
  for (let t = 0; t <= 1; t += 0.04) {
    const m = dark ? c.map(v => v + (255 - v) * t) : c.map(v => v * (1 - t));
    const L = lum(m), ok = dark ? (L + 0.05) / (lum(rgb('#1a2036')) + 0.05) >= 3 : 1.05 / (L + 0.05) >= 3;
    if (ok) return hex(m);
  }
  return dark ? '#ffffff' : '#333333';
}

/* ===== 樣式：預設、讀寫、網址編碼 ===== */
function clean(o) {
  const s = Object.assign({}, DEF);
  if (!o || typeof o !== 'object') return s;
  if (THEMES.indexOf(o.th) >= 0) s.th = o.th;
  if (+o.ch >= 1 && +o.ch <= 26) s.ch = +o.ch;
  if (HEX.test(o.ac || '')) s.ac = o.ac.toLowerCase();
  if (BG_N.some(b => b[0] === o.bg)) s.bg = o.bg;
  if (+o.bc > 0 && +o.bc < 1e6) s.bc = Math.floor(+o.bc);
  if (o.bb != null && isFinite(+o.bb)) s.bb = Math.max(0, Math.min(30, Math.round(+o.bb)));
  if (HEX.test(o.b1 || '')) s.b1 = o.b1.toLowerCase();
  if (HEX.test(o.b2 || '')) s.b2 = o.b2.toLowerCase();
  if (o.rd != null && isFinite(+o.rd)) s.rd = Math.max(0, Math.min(28, Math.round(+o.rd)));
  if (FW_N.some(b => b[0] === o.fw)) s.fw = o.fw;
  if (o.fs != null && isFinite(+o.fs)) s.fs = Math.max(85, Math.min(125, Math.round(+o.fs)));
  if (LY_N.some(b => b[0] === o.ly)) s.ly = o.ly;
  if (typeof o.bl === 'string' && o.bl.length === 6 && 'ATDCRX'.split('').every(k => o.bl.toUpperCase().indexOf(k) >= 0)) s.bl = o.bl;
  if (typeof o.dk === 'string') s.dk = o.dk.split('').filter((c, i, a) => 'flma'.indexOf(c) >= 0 && a.indexOf(c) === i).join('');
  if (typeof o.bio === 'string') s.bio = o.bio.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, 120);
  return s;
}
function diff(s) { const o = {}; Object.keys(DEF).forEach(k => { if (s[k] !== DEF[k]) o[k] = s[k]; }); return o; }
export function encodeStyle(s) {
  const o = diff(s); if (!Object.keys(o).length) return '';
  try { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); } catch (e) { return ''; }
}
export function decodeStyle(t) {
  if (!t || typeof t !== 'string' || t.length > 1200) return null;
  try { let b = t.replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '='; return clean(JSON.parse(decodeURIComponent(escape(atob(b))))); } catch (e) { return null; }
}
function loadLocal() { try { const v = localStorage.getItem(LS); return v ? clean(JSON.parse(v)) : null; } catch (e) { return null; } }
function saveLocal(s) { try { localStorage.setItem(LS, JSON.stringify(diff(s))); } catch (e) {} }
let TMP_IMG = '';   // localStorage 存不下時只留在這次開著的頁面
function loadImg() { try { return localStorage.getItem(LS_IMG) || TMP_IMG; } catch (e) { return TMP_IMG; } }

/* ===== 主題 → 一組具體顏色（畫面與 Canvas 共用） ===== */
function tint(c, dark) {
  if (dark) return { dark: true, panel: mix(c, '#141a2e', 0.86), panel2: mix(c, '#141a2e', 0.78), ink: '#f1f3fa', ink2: '#a9b1c8', line: mix(c, '#141a2e', 0.6), acc: deep(c, true), g1: mix(c, '#0c1022', 0.7), g2: mix(c, '#0c1022', 0.45) };
  return { dark: false, panel: '#ffffff', panel2: mix(c, '#ffffff', 0.9), ink: '#1b2233', ink2: '#5b6478', line: mix(c, '#ffffff', 0.7), acc: deep(c, false), g1: mix(c, '#ffffff', 0.62), g2: mix(c, '#ffffff', 0.86) };
}
function palette(s, CH, siteDark) {
  let p;
  if (s.th === 'light') p = { dark: false, panel: '#ffffff', panel2: '#f3f5fa', ink: '#1b2233', ink2: '#5b6478', line: '#e1e5ee', acc: '#1f8fa8', g1: '#e9f0fb', g2: '#f7e8f3' };
  else if (s.th === 'dark') p = { dark: true, panel: '#1a2036', panel2: '#232a44', ink: '#eef1f8', ink2: '#a3abc2', line: '#323a58', acc: '#5fd4e6', g1: '#0f1428', g2: '#2a1a45' };
  else if (s.th === 'glass') p = { dark: false, glass: true, panel: 'rgba(255,255,255,.58)', panel2: 'rgba(255,255,255,.45)', ink: '#18203a', ink2: '#46506a', line: 'rgba(255,255,255,.75)', acc: '#6a4fe0', g1: '#9cc3ff', g2: '#ffbfe0' };
  else if (UNIT_C[s.th]) p = tint(UNIT_C[s.th], siteDark);
  else if (s.th === 'oshi') p = tint((CH[s.ch] && CH[s.ch].color) || '#33aaee', siteDark);
  else p = { site: true, dark: siteDark };
  if (s.ac) p.acc = p.site ? s.ac : deep(s.ac, p.dark);
  return p;
}
// 「跟著網站」主題：從頁面的 CSS 變數讀實際顏色（Canvas 不認得 var()）；color-mix 之類的值先交給瀏覽器算，再從 1px 畫布讀回 rgba
// 網站目前是不是深色：獨立頁用 :root.dark；主站用 :root.theme-dark，「跟隨系統」時兩個都沒有、看系統設定（<html data-auto-theme>）
function siteIsDark() {
  const r = document.documentElement, c = r.classList;
  if (c.contains('dark') || c.contains('theme-dark')) return true;
  if (c.contains('theme-light') || !r.hasAttribute('data-auto-theme')) return false;
  try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; }
}
// host：讀色票的探針放在哪個元素底下（主站的帳號分析把舊變數名 --panel、--bg-3… 只定義在頁面容器上，放 body 底下讀不到）
function resolveSite(p, host) {
  const el = document.createElement('i'); el.style.display = 'none'; (host || document.body).appendChild(el);
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const g = cv.getContext('2d');
  const read = v => { el.style.color = ''; el.style.color = v; const c = getComputedStyle(el).color; g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return hex([d[0], d[1], d[2]]); };
  const o = { dark: p.dark, panel: read('var(--panel)'), panel2: read('var(--bg-2)'), ink: read('var(--ink)'), ink2: read('var(--ink-3)'), line: read('var(--border)'), acc: p.acc && HEX.test(p.acc) ? deep(p.acc, p.dark) : read('var(--acc)'), g1: read('var(--bg)'), g2: read('var(--bg-3)') };
  el.remove();
  return o;
}

/* ===== 素材網址 ===== */
function art(env, card, u, big) {
  if (!card || !card[8]) return '';
  const tr = (card[2] === 3 || card[2] === 4) && u && u.art;
  return big ? env.ASSET + '/character/member_small/' + card[8] + '/card_' + (tr ? 'after_training' : 'normal') + '.webp'
    : env.ASSET + '/thumbnail/chara/' + card[8] + '_' + (tr ? 'after_training' : 'normal') + '.webp';
}
const charIc = id => 'img/gx/sd_' + id + '.webp';
const attrIc = a => 'img/attr/' + a + '.webp';

/* ===== 稱號：master 表 + js/honor.js 的疊圖資料 ===== */
const honCache = {};
async function honorViews(P, env) {
  const list = (P.pf.honors || []).slice().sort((a, b) => a.seq - b.seq).slice(0, 3);
  if (!list.length || !env.H) return [];
  const key = env.srv + ':' + list.map(h => h.t + h.id + '.' + h.lv + '.' + h.w).join(',');
  if (honCache[key]) return honCache[key];
  const needB = list.some(h => h.t === 'bonds');
  const [ho, hg, bh, bw, bo] = await Promise.all([env.master('honors'), env.master('honorGroups'), needB ? env.master('bondsHonors') : [], needB ? env.master('bondsHonorWords') : [], needB ? env.master('bonds') : []].map(p => Promise.resolve(p).catch(() => [])));
  const by = (a, k) => { const m = {}; (a || []).forEach(x => { if (x) m[+x[k || 'id']] = x; }); return m; };
  const H = by(ho), G = by(hg), B = by(bh), W = by(bw), BG = by(bo, 'groupId');
  const henv = { jp: env.ASSET, srv: env.srv, miss: env.miss };
  const out = list.map((ph, i) => {
    const sub = i > 0;
    if (ph.t === 'bonds') {
      const b = B[ph.id] || {}, grp = BG[+b.bondsGroupId] || {}, w = W[ph.w] || {};
      const c1 = env.CH[+grp.characterId1], c2 = env.CH[+grp.characterId2];
      const v = env.H.bondsView({ u1: +b.gameCharacterUnitId1 || 0, u2: +b.gameCharacterUnitId2 || 0, c1: c1 && c1.color, c2: c2 && c2.color, word: w.assetbundleName || '', rarity: b.honorRarity || '', lv: ph.lv, max: (b.levels || []).length || 1, sub, name: b.name || '' }, henv);
      return { v, sub, name: (w.name || b.name || '羈絆稱號') };
    }
    const h = H[ph.id];
    if (!h) return { v: null, sub, name: '稱號 #' + ph.id };
    const pr = P.pf.prog ? P.pf.prog[ph.id] : null;
    const v = env.H.honorView(h, G[+h.groupId] || {}, { lv: ph.lv, sub, num: h.honorMissionType && pr != null ? +pr : null }, henv);
    return { v, sub, name: h.name || '' };
  });
  honCache[key] = out;
  return out;
}
function honHTML(x) {
  if (!x || !x.v) return '<div class="pc-hph' + (x && x.sub ? ' s' : '') + '">' + esc(x ? x.name : '') + '</div>';
  const v = x.v, im = (c, s) => s ? '<img class="' + c + '" src="' + esc(s) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">' : '';
  let h = '<div class="' + esc(v.cls) + '" role="img" aria-label="' + esc(v.alt || x.name) + '">';
  if (v.bonds) h += '<span class="hon-bg" style="' + esc(v.bst) + '">' + im('hon-c1', v.s1) + im('hon-c2', v.s2) + '</span>' + im('hon-w', v.word);
  h += im('hon-b', v.base) + im('hon-f', v.fr);
  if (v.hasLv) h += '<span class="hon-lv">' + v.lv.map(d => '<i class="' + esc(d.c) + '" style="' + esc(d.st) + '"></i>').join('') + '</span>';
  h += im(v.rkc, v.rk);
  if (v.hasNum) h += '<span class="hon-sc">' + im('', v.scr) + '<b>' + esc(v.num) + '</b></span>';
  return h + '</div>';
}

/* ===== 畫面（DOM） ===== */
const CSS = `
.pc-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
.pc-bar .sp{flex:1}
.pc-share{font-size:12px;color:var(--ink-3)}
.pc-cfg{background:var(--panel);border:1px solid var(--border);border-radius:var(--r,14px);padding:12px 14px;margin-bottom:12px}
.pc-cfg h3{font-size:13px;font-weight:800;margin:10px 0 6px;color:var(--ink-2)}.pc-cfg h3:first-child{margin-top:0}
.pc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:4px 18px}
.pc-f{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:4px 0;font-size:12.5px;min-width:0}
.pc-f>label:first-child,.pc-f>span:first-child{flex:0 0 74px;color:var(--ink-3);font-weight:700}
.pc-f input[type=range]{flex:1;min-width:90px}
.pc-f input[type=color]{width:38px;height:30px;padding:0;border:1px solid var(--line-2);border-radius:8px;background:none}
.pc-f select,.pc-f textarea{flex:1;min-width:0;max-width:100%}
.pc-f textarea{min-height:56px;padding:6px 10px;border:1px solid var(--line-2);border-radius:10px;background:var(--bg-2);color:var(--ink);font:inherit;resize:vertical}
.pc-sw{display:flex;flex-wrap:wrap;gap:6px}
.pc-sw button{display:inline-flex;align-items:center;gap:6px;min-height:32px;padding:4px 10px 4px 5px;border-radius:999px;border:1px solid var(--line-2);background:var(--panel-2);font-size:12px;font-weight:700;color:var(--ink-2)}
.pc-sw button i{width:20px;height:20px;border-radius:50%;border:1px solid rgba(0,0,0,.12);flex:none}
.pc-sw button[aria-pressed="true"]{border-color:var(--acc);color:var(--ink);box-shadow:0 0 0 2px color-mix(in srgb,var(--acc) 30%,transparent)}
.pc-bls{display:grid;gap:4px}
.pc-bl{display:flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--border);border-radius:10px;background:var(--panel-2);font-size:12.5px}
.pc-bl label{flex:1;display:flex;align-items:center;gap:6px;min-height:30px}
.pc-bl button{width:30px;height:30px;border-radius:8px;border:1px solid var(--line-2);background:var(--panel)}
.pc-bl button:disabled{opacity:.35}
.pc-note{font-size:11.5px;color:var(--ink-3);line-height:1.6}
.pcard{position:relative;isolation:isolate;overflow:hidden;color:var(--pc-ink);font-family:${SANS};font-size:var(--pc-fz,14px);line-height:1.5;padding:18px;border-radius:calc(var(--pc-rd) * 1.2 + 2px);border:1px solid var(--pc-line);margin-bottom:12px}
.pcard *{box-sizing:border-box}
.pc-bgl{position:absolute;inset:0;z-index:-1;overflow:hidden;background:var(--pc-bgc)}
.pc-bgl img{position:absolute;left:-6%;top:-6%;width:112%;height:112%;object-fit:cover;filter:blur(var(--pc-bb,0))}
.pc-bgl::after{content:"";position:absolute;inset:0;background:var(--pc-scrim,transparent)}
.pc-cols{display:grid;grid-template-columns:minmax(0,38fr) minmax(0,62fr);gap:14px;align-items:start}
.pc-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.pcard.ly-stack .pc-cols{grid-template-columns:minmax(0,1fr)}
.pcard.ly-compact{padding:10px}.pcard.ly-compact .pc-cols,.pcard.ly-compact .pc-col{gap:8px}.pcard.ly-compact .pc-blk{padding:10px 12px}
@media (max-width:760px){.pc-cols{grid-template-columns:minmax(0,1fr)}}
.pc-blk{background:var(--pc-panel);border:1px solid var(--pc-line);border-radius:var(--pc-rd);padding:14px 16px;min-width:0}
.pcard.glass .pc-blk{-webkit-backdrop-filter:blur(14px) saturate(1.2);backdrop-filter:blur(14px) saturate(1.2)}
.pc-h{font-size:.78em;font-weight:var(--pc-w2);letter-spacing:.08em;color:var(--pc-ink2);margin:0 0 8px;display:flex;align-items:center;gap:6px}
.pc-h::before{content:"";width:4px;height:1em;border-radius:2px;background:var(--pc-acc)}
.pc-me{display:flex;gap:14px;align-items:center;min-width:0}
.pc-av{flex:none;width:min(112px,30%);aspect-ratio:1;border-radius:calc(var(--pc-rd) * .7);overflow:hidden;background:var(--pc-panel2);border:2px solid var(--pc-acc)}
.pc-av img{width:100%;height:100%;object-fit:cover;display:block}
.pc-who{min-width:0;flex:1}
.pc-nm{font-size:1.6em;font-weight:var(--pc-w2);line-height:1.2;overflow-wrap:anywhere}
.pc-id{font-family:${MONO};font-size:.8em;color:var(--pc-ink2);margin-top:3px;overflow-wrap:anywhere}
.pc-rk{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:8px}
.pc-rkb{display:inline-flex;align-items:baseline;gap:6px;padding:3px 12px;border-radius:999px;background:var(--pc-acc);color:var(--pc-on)}
.pc-rkb small{font-size:.72em;font-weight:var(--pc-w2);letter-spacing:.08em}.pc-rkb b{font-family:${MONO};font-size:1.15em;font-weight:var(--pc-w2)}
.pc-pw{font-size:.8em;color:var(--pc-ink2)}.pc-pw b{font-family:${MONO};color:var(--pc-ink);font-weight:var(--pc-w1)}
.pc-tw{display:flex;align-items:center;gap:8px;margin-top:12px;padding:7px 10px;border-radius:calc(var(--pc-rd) * .6);background:var(--pc-panel2);font-weight:var(--pc-w1);overflow-wrap:anywhere}
.pc-x{flex:none;width:22px;height:22px;border-radius:6px;background:var(--pc-ink);color:var(--pc-panel);display:inline-flex;align-items:center;justify-content:center;font:800 12px/1 ${SANS}}
.pc-bio{margin-top:10px;padding:10px 12px;border-radius:calc(var(--pc-rd) * .6);background:var(--pc-panel2);border:1px solid var(--pc-line);white-space:pre-wrap;overflow-wrap:anywhere;font-weight:var(--pc-w1)}
.pc-hons{display:flex;gap:8px;align-items:center;max-width:760px}
.pc-hons>div{min-width:0}.pc-hons>.m{flex:380 1 0}.pc-hons>.s{flex:180 1 0}
.pc-hph{aspect-ratio:380/80;border-radius:999px;border:1px dashed var(--pc-line);display:flex;align-items:center;justify-content:center;font-size:.75em;color:var(--pc-ink2);padding:0 8px;text-align:center;overflow:hidden}.pc-hph.s{aspect-ratio:180/80}
.pc-deck{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px}
.pc-cd{min-width:0;text-align:center}
.pc-th{position:relative;aspect-ratio:1;border-radius:calc(var(--pc-rd) * .5);overflow:hidden;background:var(--pc-panel2)}
.pc-cd.fr .pc-th{padding:3px;background:var(--pc-fr)}
.pc-th>img.t{display:block;width:100%;height:100%;object-fit:cover;border-radius:calc(var(--pc-rd) * .5 - 2px)}
.pc-at{position:absolute;left:5%;top:5%;width:24%;height:24%;object-fit:contain;filter:drop-shadow(0 1px 1px rgba(0,0,0,.4))}
.pc-mr{position:absolute;right:4%;top:4%;min-width:24%;aspect-ratio:1;border-radius:50%;background:linear-gradient(135deg,#ffe27a,#f39a12);color:#4a2a00;font:800 .72em/1 ${MONO};display:flex;align-items:center;justify-content:center;border:1.5px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.3)}
.pc-st{position:absolute;left:5%;bottom:4%;display:flex;gap:1px;width:70%}
.pc-st svg,.pc-st img{width:20%;max-width:16px;height:auto;filter:drop-shadow(0 1px 1px rgba(0,0,0,.45))}
.pc-lv{margin-top:4px;font:var(--pc-w1) .8em/1.2 ${MONO};color:var(--pc-ink2)}.pc-lv b{color:var(--pc-ink)}
.pc-ctw{overflow-x:auto}
.pc-ct{width:100%;border-collapse:separate;border-spacing:0 4px;font-size:.86em;table-layout:fixed}
.pc-ct th,.pc-ct td{padding:5px 2px;text-align:center;border:0}
.pc-ct thead th{padding:0 2px}
.pc-ct thead th:first-child,.pc-ct tbody th{width:27%}
.pc-dp{display:block;border-radius:999px;color:#fff;font:800 .72em/1.9 ${SANS};letter-spacing:.02em;overflow:hidden;text-overflow:clip;white-space:nowrap}
.pc-ct tbody th{text-align:left;font-size:.85em;font-weight:var(--pc-w2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pc-ct tbody th svg{width:1.25em;height:1.25em;vertical-align:-.25em;margin-right:4px}
.pc-ct tbody td{font-family:${MONO};font-weight:var(--pc-w1);background:var(--pc-panel2)}
.pc-ct tbody td:nth-child(2){border-radius:8px 0 0 8px}.pc-ct tbody td:last-child{border-radius:0 8px 8px 0}
.pc-chars{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:8px 6px}
.ly-compact .pc-chars{grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:6px 4px}
.pc-ch{text-align:center;min-width:0}
.pc-ch i{display:block;width:100%;max-width:52px;margin:0 auto;aspect-ratio:1;border-radius:50%;background:var(--pc-panel2) center/88% no-repeat;border:2px solid var(--c)}
.pc-ch b{display:block;font:var(--pc-w2) .86em/1.3 ${MONO};margin-top:2px}
.pc-xs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:8px}
.pc-xt{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:calc(var(--pc-rd) * .6);background:var(--pc-panel2);min-width:0}
.pc-xt i{flex:none;width:42px;height:42px;border-radius:50%;background:var(--pc-panel) center/88% no-repeat;border:2px solid var(--c,var(--pc-acc))}
.pc-xt span{display:block;font-size:.7em;font-weight:var(--pc-w2);letter-spacing:.06em;color:var(--pc-ink2)}
.pc-xt b{display:block;font:var(--pc-w2) 1.25em/1.2 ${MONO};white-space:nowrap}.pc-xt>div{min-width:0}
.pc-foot{margin-top:12px;text-align:right}.pc-foot span{display:inline-block;padding:6px 12px;border-radius:999px;background:var(--pc-panel);font:500 .75em/1.2 ${MONO};color:var(--pc-ink2)}
.pc-ct .s{display:none}
@media (max-width:520px){.pc-ct .l{display:none}.pc-ct .s{display:inline}.pc-ct thead th:first-child,.pc-ct tbody th{width:17%}.pc-dp{font-size:.62em}}
.pc-miss{font-size:.8em;color:var(--pc-ink2)}
`;
let cssOn = false;
function css() { if (cssOn) return; cssOn = true; const el = document.createElement('style'); el.id = 'pcard-css'; el.textContent = CSS; document.head.appendChild(el); }

const DIAM = {
  clear: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5 18.5 10 10 18.5 1.5 10z" fill="#ffd45a" stroke="#c98d12" stroke-width="1.4"/><path d="M10 5 15 10 10 15 5 10z" fill="#fff4c6"/></svg>',
  fc: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5 18.5 10 10 18.5 1.5 10z" fill="#ff7cbf" stroke="#c23a83" stroke-width="1.4"/><path d="M10 5 15 10 10 15 5 10z" fill="#ffe0f0"/></svg>',
  ap: '<svg viewBox="0 0 20 20" aria-hidden="true"><defs><linearGradient id="pcap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9fd2"/><stop offset=".35" stop-color="#ffe27a"/><stop offset=".7" stop-color="#8fe3ff"/><stop offset="1" stop-color="#c89bff"/></linearGradient></defs><path d="M10 1.5 18.5 10 10 18.5 1.5 10z" fill="url(#pcap)" stroke="#7a52c8" stroke-width="1.4"/><path d="M10 5 15 10 10 15 5 10z" fill="#fff"/></svg>'
};
const ROWS = [['clear', 'Clear', 'clear', 'CLR'], ['fc', 'Full Combo', 'fc', 'FC'], ['ap', 'All Perfect', 'ap', 'AP']];
const STAR = c => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2 14.6 8.9 20.8 9.6 16.2 13.8 17.5 20 12 16.9 6.5 20 7.8 13.8 3.2 9.6 9.4 8.9z" fill="' + c + '" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
const RAR_FR = { 1: '#b9c2d0', 2: '#7cc4e8', 3: 'linear-gradient(135deg,#fff0b8,#e3a933 50%,#ffd56a)', 4: 'linear-gradient(135deg,#ff9fd2,#ffd76a 35%,#8fe3ff 68%,#c89bff)', 9: 'linear-gradient(135deg,#ffb3d6,#ff6fae 50%,#ffc6e0)' };

/* 這位玩家能畫的資料（畫面、Canvas 共用） */
function model(P, env, s) {
  const card = id => env.cardOf(id);
  const deck = (P.pf.deck || []).map(u => ({ u, c: card(u.id) })).filter(x => x.c);
  const lead = P.pf.leader ? deck.filter(x => x.u.id === P.pf.leader)[0] || deck[0] : deck[0];
  const chars = Object.keys(P.chars || {}).map(Number).filter(id => id >= 1 && id <= 26 && P.chars[id].rank).sort((a, b) => a - b).map(id => ({ id, rank: P.chars[id].rank }));
  const hasDiff = DIFFS.some(d => P.diff && P.diff[d]);
  const has = { A: true, T: (P.pf.honors || []).length > 0, D: deck.length > 0, C: hasDiff, R: chars.length > 0, X: !!(P.chal && P.chal.best) || !!P.multi };
  const bio = s.bio || P.word || '';
  return { deck, lead, chars, has, bio };
}
function blockOrder(s) { return s.bl.split('').filter(c => c === c.toUpperCase()); }

function blockHTML(k, P, M, env, s, hons) {
  const H = t => '<div class="pc-h">' + esc(t) + '</div>';
  const dk = s.dk;
  if (k === 'A') {
    const lead = M.lead;
    return '<div class="pc-blk pc-a"><div class="pc-me">' +
      (lead ? '<div class="pc-av"><img src="' + esc(art(env, lead.c, lead.u)) + '" alt="" referrerpolicy="no-referrer" decoding="async"></div>' : '') +
      '<div class="pc-who"><div class="pc-nm">' + esc(P.name) + '</div><div class="pc-id">[' + (P.srv === 'jp' ? '日服(JP)' : '台服(TW)') + '] ' + esc(P.id) + '</div>' +
      '<div class="pc-rk">' + (P.rank ? '<span class="pc-rkb"><small>RANK</small><b>' + esc(P.rank) + '</b></span>' : '') + (P.power && P.power.total ? '<span class="pc-pw">綜合力 <b>' + num(P.power.total) + '</b></span>' : '') + '</div></div></div>' +
      (P.twitter ? '<div class="pc-tw"><span class="pc-x" aria-label="X">X</span>@' + esc(P.twitter) + '</div>' : '') +
      (M.bio ? '<div class="pc-bio">' + esc(M.bio) + '</div>' : '') + '</div>';
  }
  if (k === 'T') {
    const list = hons || (P.pf.honors || []).slice(0, 3).map((h, i) => ({ v: null, sub: i > 0, name: '' }));
    return '<div class="pc-blk pc-tt">' + H('稱號') + '<div class="pc-hons">' + list.map(x => '<div class="' + (x.sub ? 's' : 'm') + '">' + (x.v && env.H && env.H.honorHtml ? env.H.honorHtml(x.v) : honHTML(x)) + '</div>').join('') + '</div>' +
      (hons ? '' : '<div class="pc-miss" style="margin-top:6px">稱號圖載入中…</div>') + '</div>';
  }
  if (k === 'D') {
    return '<div class="pc-blk pc-d">' + H('隊伍') + '<div class="pc-deck">' + M.deck.map(x => {
      const c = x.c, u = x.u, r = c[2], fr = dk.indexOf('f') >= 0, at = ATTRS[c[3]];
      const stars = r === 9 ? '<img src="img/ui/rar-bday.svg" alt="">' : new Array(Math.max(1, Math.min(4, r)) + 1).join(STAR(u.tr ? '#ff7cc6' : '#f5b014'));
      return '<div class="pc-cd' + (fr ? ' fr' : '') + '" title="' + esc(c[7] || '') + '"><div class="pc-th" style="--pc-fr:' + (RAR_FR[r] || RAR_FR[1]) + '">' +
        '<img class="t" src="' + esc(art(env, c, u)) + '" alt="' + esc(c[7] || '') + '" loading="lazy" decoding="async" referrerpolicy="no-referrer">' +
        (dk.indexOf('a') >= 0 && at ? '<img class="pc-at" src="' + attrIc(at) + '" alt="' + at + '">' : '') +
        (dk.indexOf('m') >= 0 && u.mr > 0 ? '<span class="pc-mr" title="' + L.mr + ' ' + u.mr + '">' + u.mr + '</span>' : '') +
        '<span class="pc-st">' + stars + '</span></div>' +
        (dk.indexOf('l') >= 0 ? '<div class="pc-lv">Lv.<b>' + (u.lv || '—') + '</b></div>' : '') + '</div>';
    }).join('') + '</div></div>';
  }
  if (k === 'C') {
    const d = P.diff || {}, cols = DIFFS.filter(x => d[x]);
    return '<div class="pc-blk pc-c">' + H('通關統計') + '<div class="pc-ctw"><table class="pc-ct"><thead><tr><th></th>' +
      cols.map(x => '<th><span class="pc-dp" style="background:' + DC[x] + '">' + DN[x] + '</span></th>').join('') + '</tr></thead><tbody>' +
      ROWS.map(r => '<tr><th>' + DIAM[r[0]] + '<span class="l">' + r[1] + '</span><span class="s">' + r[3] + '</span></th>' + cols.map(x => '<td>' + num(d[x][r[2]]) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div></div>';
  }
  if (k === 'R') {
    return '<div class="pc-blk pc-r">' + H('角色等級') + '<div class="pc-chars">' + M.chars.map(x => {
      const ch = env.CH[x.id] || {};
      return '<div class="pc-ch" title="' + esc(ch.name || '') + '"><i style="--c:' + esc(ch.color || '#999') + ';background-image:url(' + charIc(x.id) + ')"></i><b>' + x.rank + '</b></div>';
    }).join('') + '</div></div>';
  }
  if (k === 'X') {
    const b = P.chal && P.chal.best, ch = b ? env.CH[b.id] || {} : {}, m = P.multi || {};
    return '<div class="pc-blk pc-x2">' + H('挑戰 Live／協力') + '<div class="pc-xs">' +
      (b ? '<div class="pc-xt"><i style="--c:' + esc(ch.color || '') + ';background-image:url(' + charIc(b.id) + ')" title="' + esc(ch.name || '') + '"></i><div><span>CHALLENGE LIVE</span><b>' + num(b.score) + '</b></div></div>' : '') +
      (P.multi ? '<div class="pc-xt"><div><span>MULTI LIVE MVP</span><b>' + num(m.mvp) + '</b></div></div>' : '') +
      (P.multi && m.superStar != null ? '<div class="pc-xt"><div><span>SUPERSTAR</span><b>' + num(m.superStar) + '</b></div></div>' : '') + '</div></div>';
  }
  return '';
}

function cardVars(s, p, k) {
  const w = s.fw === 'b' ? [700, 900] : s.fw === 'l' ? [400, 700] : [500, 800];
  const v = ['--pc-rd:' + s.rd + 'px', '--pc-fz:' + (14 * s.fs / 100).toFixed(2) + 'px', '--pc-w1:' + w[0], '--pc-w2:' + w[1], '--pc-bb:' + s.bb + 'px'];
  if (p.site) {
    v.push('--pc-panel:var(--panel)', '--pc-panel2:var(--bg-2)', '--pc-ink:var(--ink)', '--pc-ink2:var(--ink-3)', '--pc-line:var(--border)', '--pc-acc:' + (p.acc || 'var(--acc)'), '--pc-on:' + (p.dark ? '#0f1117' : '#fff'));
  } else {
    v.push('--pc-panel:' + p.panel, '--pc-panel2:' + p.panel2, '--pc-ink:' + p.ink, '--pc-ink2:' + p.ink2, '--pc-line:' + p.line, '--pc-acc:' + p.acc, '--pc-on:' + (lum(rgb(p.acc)) > 0.45 ? '#141a2e' : '#ffffff'));
  }
  const g1 = s.b1 || (p.site ? 'var(--bg)' : p.g1), g2 = s.b2 || (p.site ? 'var(--bg-3)' : p.g2);
  v.push('--pc-bgc:' + (s.bg === 'grad' ? 'linear-gradient(135deg,' + g1 + ',' + g2 + ')' : s.bg === 'none' ? 'transparent' : g1));
  if (k) v.push('--pc-scrim:' + k);
  return v.join(';');
}
function bgSrc(s, M, env) {
  if (s.bg === 'leader' && M.lead) return art(env, M.lead.c, M.lead.u, true);
  if (s.bg === 'card') { const x = M.deck.filter(d => d.u.id === s.bc)[0] || M.lead; return x ? art(env, x.c, x.u, true) : ''; }
  if (s.bg === 'upload') return loadImg();
  return '';
}

/* ===== 控制面板 ===== */
function cfgHTML(s, M, env) {
  const sw = THEMES.map(t => {
    const c = t === 'site' ? 'linear-gradient(135deg,var(--bg),var(--panel))' : t === 'light' ? 'linear-gradient(135deg,#fff,#e9f0fb)' : t === 'dark' ? 'linear-gradient(135deg,#1a2036,#2a1a45)' : t === 'glass' ? 'linear-gradient(135deg,#9cc3ff,#ffbfe0)' : t === 'oshi' ? ((env.CH[s.ch] || {}).color || 'conic-gradient(#33aaee,#ff6699,#ffbb33,#88cc44,#33aaee)') : UNIT_C[t];
    return '<button type="button" data-th="' + t + '" aria-pressed="' + (s.th === t) + '"><i style="background:' + c + '"></i>' + esc(TH_N[t] || UNIT_N[t]) + '</button>';
  }).join('');
  const opt = (list, v) => list.map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
  const seg = (k, list, v) => '<div class="seg" role="group">' + list.map(o => '<button type="button" data-k="' + k + '" data-v="' + o[0] + '" aria-pressed="' + (o[0] === v) + '">' + esc(o[1]) + '</button>').join('') + '</div>';
  const chars = Object.keys(env.CH).map(Number).sort((a, b) => a - b).map(id => [id, env.CH[id].name]);
  const cards = M.deck.map(x => [x.u.id, (x.c[7] || ('#' + x.u.id)) + '（' + ((env.CH[x.c[1]] || {}).name || '') + '）']);
  const order = s.bl.split('');
  return '<div class="pc-cfg" id="pcCfg">' +
    '<h3>主題</h3><div class="pc-sw">' + sw + '</div>' +
    '<div class="pc-grid" style="margin-top:6px">' +
    '<div class="pc-f"' + (s.th === 'oshi' ? '' : ' hidden') + ' id="pcOshi"><label for="pcCh">推角色</label><select id="pcCh" data-k="ch">' + opt([[0, '選一位角色']].concat(chars), s.ch) + '</select></div>' +
    '<div class="pc-f"><label for="pcAc">強調色</label><input type="color" id="pcAc" data-k="ac" value="' + (s.ac || '#33aacc') + '"><button type="button" class="btn sm" data-clear="ac"' + (s.ac ? '' : ' disabled') + '>' + L.follow + '</button></div>' +
    '</div>' +
    '<h3>背景</h3><div class="pc-grid">' +
    '<div class="pc-f"><label for="pcBg">類型</label><select id="pcBg" data-k="bg">' + opt(BG_N, s.bg) + '</select></div>' +
    '<div class="pc-f"' + (s.bg === 'card' ? '' : ' hidden') + '><label for="pcBc">卡面</label><select id="pcBc" data-k="bc">' + opt(cards, s.bc || (cards[0] ? cards[0][0] : 0)) + '</select></div>' +
    '<div class="pc-f"' + (s.bg === 'upload' ? '' : ' hidden') + '><label for="pcUp">圖片</label><input type="file" id="pcUp" accept="image/*" style="flex:1;min-width:0;max-width:100%"></div>' +
    '<div class="pc-f"' + (/leader|card|upload/.test(s.bg) ? '' : ' hidden') + '><label for="pcBb">模糊</label><input type="range" id="pcBb" data-k="bb" min="0" max="30" value="' + s.bb + '"><span class="mono">' + s.bb + '</span></div>' +
    '<div class="pc-f"' + (/grad|solid/.test(s.bg) ? '' : ' hidden') + '><span>顏色</span><input type="color" data-k="b1" aria-label="' + L.bg1 + '" value="' + (s.b1 || '#e9f0fb') + '">' + (s.bg === 'grad' ? '<input type="color" data-k="b2" aria-label="' + L.bg2 + '" value="' + (s.b2 || '#f7e8f3') + '">' : '') + '<button type="button" class="btn sm" data-clear="b1,b2"' + (s.b1 || s.b2 ? '' : ' disabled') + '>' + L.follow + '</button></div>' +
    '</div>' + (s.bg === 'upload' ? '<p class="pc-note">上傳的圖只存在這台裝置的瀏覽器裡，不會上傳；分享連結裡沒有這張圖，別人看到的是漸層背景。</p>' : '') +
    '<h3>版面與文字</h3><div class="pc-grid">' +
    '<div class="pc-f"><span>版面</span>' + seg('ly', LY_N, s.ly) + '</div>' +
    '<div class="pc-f"><span>字重</span>' + seg('fw', FW_N, s.fw) + '</div>' +
    '<div class="pc-f"><label for="pcFs">字級</label><input type="range" id="pcFs" data-k="fs" min="85" max="125" step="5" value="' + s.fs + '"><span class="mono">' + s.fs + '%</span></div>' +
    '<div class="pc-f"><label for="pcRd">圓角</label><input type="range" id="pcRd" data-k="rd" min="0" max="28" value="' + s.rd + '"><span class="mono">' + s.rd + 'px</span></div>' +
    '</div>' +
    '<h3>區塊（勾選顯示，箭頭調順序；雙欄時頭像、稱號、隊伍在左欄，其他在右欄）</h3><div class="pc-bls">' + order.map((c, i) => {
      const K = c.toUpperCase(), on = c === K;
      return '<div class="pc-bl"><label><input type="checkbox" data-bl="' + K + '"' + (on ? ' checked' : '') + '>' + esc(BLOCKS[K]) + (M.has[K] ? '' : '<span class="pc-note">（這位玩家沒有公開資料）</span>') + '</label>' +
        '<button type="button" data-mv="' + K + '" data-d="-1" aria-label="' + L.up + '"' + (i ? '' : ' disabled') + '>↑</button><button type="button" data-mv="' + K + '" data-d="1" aria-label="' + L.down + '"' + (i < order.length - 1 ? '' : ' disabled') + '>↓</button></div>';
    }).join('') + '</div>' +
    '<h3>隊伍顯示</h3><div class="pc-f" style="gap:6px 14px"><span>顯示</span>' + DK_N.map(o => '<label style="display:inline-flex;align-items:center;gap:5px;min-height:30px"><input type="checkbox" data-dk="' + o[0] + '"' + (s.dk.indexOf(o[0]) >= 0 ? ' checked' : '') + '>' + esc(o[1]) + '</label>').join('') + '</div>' +
    '<h3>自我介紹</h3><div class="pc-f"><textarea id="pcBio" data-k="bio" maxlength="120" placeholder="' + L.bioPh + '" aria-label="' + L.bioAria + '">' + esc(s.bio) + '</textarea></div>' +
    '<div class="pc-bar" style="margin:10px 0 0"><button type="button" class="btn sm" id="pcReset">' + L.reset + '</button><span class="pc-note">' + L.saved + '</span></div>' +
    '</div>';
}

/* ===== 掛載 ===== */
export function mountCard(root, P, env) {
  css();
  const st = root.__pc || (root.__pc = { s: null, open: false, shared: false });
  if (!st.s) {
    const fromUrl = decodeStyle(env.styleParam || '');
    st.shared = !!fromUrl;
    st.s = fromUrl || loadLocal() || clean(null);
  }
  st.P = P; st.env = env; st.hons = null;
  const siteDark = siteIsDark;
  const draw = () => {
    const s = st.s, M = model(P, env, s), p = palette(s, env.CH, siteDark());
    const src = bgSrc(s, M, env), scrim = src ? rgba(p.site ? (p.dark ? '#0f1428' : '#ffffff') : (HEX.test(p.g1) ? p.g1 : '#ffffff'), p.dark ? 0.35 : 0.22) : '';
    const shown = blockOrder(s).filter(k => M.has[k]);
    const col = list => '<div class="pc-col">' + list.map(k => blockHTML(k, P, M, env, s, st.hons)).join('') + '</div>';
    const cols = s.ly === 'stack' ? col(shown) : col(shown.filter(k => LEFT.indexOf(k) >= 0)) + col(shown.filter(k => LEFT.indexOf(k) < 0));
    const d = new Date(), ds = d.getFullYear() + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2);
    const miss = ['T', 'D', 'C', 'R', 'X'].filter(k => !M.has[k]).map(k => BLOCKS[k]);
    st.M = M; st.p = p;
    root.querySelector('#pcCard').outerHTML = '<div class="pcard ly-' + s.ly + (p.glass ? ' glass' : '') + '" id="pcCard" style="' + esc(cardVars(s, p, scrim)) + '">' +
      '<div class="pc-bgl">' + (src ? '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" decoding="async">' : '') + '</div>' +
      '<div class="pc-cols">' + cols + '</div>' + '<div class="pc-foot"><span>project-sekai-center.com · ' + ds + '</span></div></div>';
    const mi = root.querySelector('#pcMiss');
    if (mi) mi.textContent = miss.length ? '這位玩家的公開資料沒有：' + miss.join('、') + '（該區塊不顯示）' : '';
  };
  // 換掉面板時聚焦中的欄位會 blur → change → 又來重畫：擋掉重入（不然 innerHTML 會丟錯）
  const drawCfg = () => { if (st.cfgBusy) return; st.cfgBusy = true; try { const c = root.querySelector('#pcCfgW'); c.innerHTML = st.open ? cfgHTML(st.s, st.M || model(P, env, st.s), env) : ''; } finally { st.cfgBusy = false; } };
  const set = (o, keepCfg) => {
    st.s = clean(Object.assign({}, st.s, o)); st.shared = false; saveLocal(st.s); draw();
    if (!keepCfg) drawCfg();
    if (env.onStyle) env.onStyle(encodeStyle(st.s));
  };
  root.innerHTML = '<div class="pc-bar"><button type="button" class="btn sm" id="pcCfgB" aria-expanded="' + st.open + '">' + L.cfg + '</button><button type="button" class="btn sm" id="pcLink">' + L.link + '</button><button type="button" class="btn sm pri" id="pcPng">' + L.png + '</button><span class="sp"></span><span class="pc-share" id="pcShared"' + (st.shared ? '' : ' hidden') + '>' + L.shared + ' <button type="button" class="btn sm" id="pcMine">' + L.mine + '</button></span></div>' +
    '<div id="pcCfgW"></div><div id="pcCard"></div><p class="pc-note" id="pcMiss"></p>';
  draw(); drawCfg();
  // 稱號圖：master 表載完再補上
  honorViews(P, env).then(h => { if (st.P !== P) return; st.hons = h; draw(); }, () => { if (st.P !== P) return; st.hons = (P.pf.honors || []).slice(0, 3).map((x, i) => ({ v: null, sub: i > 0, name: '稱號 #' + x.id })); draw(); });
  root.querySelector('#pcCfgB').onclick = e => { st.open = !st.open; e.currentTarget.setAttribute('aria-expanded', String(st.open)); drawCfg(); };
  const mine = root.querySelector('#pcMine'); if (mine) mine.onclick = () => { st.s = loadLocal() || clean(null); st.shared = false; root.querySelector('#pcShared').hidden = true; draw(); drawCfg(); if (env.onStyle) env.onStyle(encodeStyle(st.s)); };
  root.querySelector('#pcLink').onclick = () => {
    const u = env.shareUrl(encodeStyle(st.s));
    const ok = () => env.toast('連結已複製（含目前的樣式）'), bad = () => { window.prompt('複製這個連結', u); };
    try { navigator.clipboard.writeText(u).then(ok, bad); } catch (e) { bad(); }
  };
  root.querySelector('#pcPng').onclick = e => {
    const b = e.currentTarget; if (b.disabled) return; b.disabled = true; const t = b.textContent; b.textContent = '產生中…';
    renderPng(st.P, st.s, env, st.hons).then(blob => { saveBlob(blob, 'sekai-profile-' + P.id + '.png'); env.toast('圖片已產生'); }, err => { env.toast('圖片產生失敗：' + ((err && err.message) || err)); })
      .then(() => { b.disabled = false; b.textContent = t; });
  };
  // 設定面板（事件委派：面板每次改都重畫）
  const W = root.querySelector('#pcCfgW');
  W.onclick = e => {
    const t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
    if (t.dataset.th) return set({ th: t.dataset.th, ch: t.dataset.th === 'oshi' && !st.s.ch ? (P.chal && P.chal.best ? P.chal.best.id : (M0().lead ? M0().lead.c[1] : 1)) : st.s.ch });
    if (t.dataset.k && t.dataset.v) return set({ [t.dataset.k]: t.dataset.v });
    if (t.dataset.clear) { const o = {}; t.dataset.clear.split(',').forEach(k => { o[k] = ''; }); return set(o); }
    if (t.dataset.mv) {
      const a = st.s.bl.split(''), i = a.map(c => c.toUpperCase()).indexOf(t.dataset.mv), j = i + (+t.dataset.d);
      if (i < 0 || j < 0 || j >= a.length) return; const x = a[i]; a[i] = a[j]; a[j] = x; return set({ bl: a.join('') });
    }
    if (t.id === 'pcReset') { st.s = clean(null); try { localStorage.removeItem(LS); } catch (er) {} draw(); drawCfg(); if (env.onStyle) env.onStyle(''); env.toast('已重設為預設樣式'); }
  };
  const M0 = () => st.M || model(P, env, st.s);
  W.oninput = e => {
    const t = e.target;
    if (t.type === 'range' || t.type === 'color' || t.tagName === 'TEXTAREA') {
      const v = t.type === 'range' ? +t.value : t.value;
      if (t.type === 'range' && t.nextElementSibling) t.nextElementSibling.textContent = v + (t.dataset.k === 'fs' ? '%' : t.dataset.k === 'rd' ? 'px' : '');
      return set({ [t.dataset.k]: v }, true);
    }
  };
  W.onchange = e => {
    const t = e.target;
    if (t.tagName === 'SELECT') return set({ [t.dataset.k]: t.dataset.k === 'bg' ? t.value : +t.value });
    if (t.dataset.bl) { const a = st.s.bl.split('').map(c => c.toUpperCase() === t.dataset.bl ? (t.checked ? c.toUpperCase() : c.toLowerCase()) : c); return set({ bl: a.join('') }, true); }
    if (t.dataset.dk) { const f = 'flma'.split('').filter(c => c === t.dataset.dk ? t.checked : st.s.dk.indexOf(c) >= 0).join(''); return set({ dk: f }, true); }
    if (t.type === 'color') { drawCfg(); return; }
    if (t.id === 'pcUp' && t.files && t.files[0]) {
      shrinkUpload(t.files[0]).then(url => {
        try { localStorage.setItem(LS_IMG, url); } catch (er) { TMP_IMG = url; env.toast('圖片太大，這台裝置存不下；這次先顯示，重新整理後會消失'); }
        draw(); env.toast('背景已換上');
      }, () => env.toast('讀不到這張圖片'));
    }
  };
  // 網站切換深淺色時，「跟著網站」與團體主題要重算
  st.draw = draw;
  if (!st.mo && window.MutationObserver) { st.mo = new MutationObserver(() => { if (root.isConnected && root.querySelector('#pcCard')) st.draw(); }); st.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }); }
  // 載不到的稱號層：台服桶 ↔ 日服桶換一次，再不行就藏起來（不要露出破圖）
  if (!st.err) {
    st.err = true;
    root.addEventListener('error', e => {
      const im = e.target; if (!im || im.tagName !== 'IMG') return;
      const s = im.getAttribute('src') || '';
      if (!im.dataset.sw && /sekai-tc-assets/.test(s)) { im.dataset.sw = 1; im.src = s.replace('sekai-tc-assets', 'sekai-jp-assets'); return; }
      if (!im.dataset.sw && s.indexOf('storage.pjsk.moe/sekai-tw-assets') > 0) { im.dataset.sw = 1; im.src = s.replace('storage.pjsk.moe/sekai-tw-assets', 'storage.sekai.best/sekai-jp-assets'); return; }
      im.style.visibility = 'hidden';
    }, true);
  }
}

function shrinkUpload(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = rej;
    fr.onload = () => {
      const im = new Image();
      im.onerror = rej;
      im.onload = () => {
        const k = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        try { res(c.toDataURL('image/jpeg', 0.82)); } catch (e) { rej(e); }
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function saveBlob(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 30000);
}

/* ===== 下載成圖片（Canvas） ===== */
function loadImage(url, cors) {
  return new Promise(res => {
    if (!url) return res(null);
    const im = new Image(); let done = false; const end = v => { if (!done) { done = true; res(v); } };
    if (cors && !/^data:/.test(url)) im.crossOrigin = 'anonymous';
    im.referrerPolicy = 'no-referrer'; im.decoding = 'async';
    im.onload = () => end(im.naturalWidth || im.width ? im : null); im.onerror = () => end(null);
    setTimeout(() => end(null), 9000);
    im.src = url;
  });
}
// 素材站的圖：先 storage.sekai.best，失敗換 pjsk.moe 鏡像（同 js/sb-fallback.js 的備援順序）；台服桶沒有的換日服桶
async function loadAsset(url) {
  if (!url) return null;
  if (!/^https:/.test(url)) return loadImage(url, false);
  const list = [url];
  if (/sekai-tc-assets/.test(url)) list.push(url.replace('sekai-tc-assets', 'sekai-jp-assets'));
  if (url.indexOf('storage.pjsk.moe/sekai-tw-assets') > 0) list.push(url.replace('storage.pjsk.moe/sekai-tw-assets', 'storage.sekai.best/sekai-jp-assets'));
  list.slice().forEach(u => { if (/storage\.sekai\.best\//.test(u)) list.push(u.replace('storage.sekai.best/', 'storage.pjsk.moe/')); });
  for (let i = 0; i < list.length; i++) { const im = await loadImage(list[i], true); if (im) return im; }
  return null;
}
function rr(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function cover(g, im, x, y, w, h) { const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
function contain(g, im, x, y, w, h) { const s = Math.min(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
function fit(g, t, max) { t = String(t || ''); if (g.measureText(t).width <= max) return t; while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; }
function wrap(g, t, max, lines) {
  const out = []; String(t || '').split('\n').forEach(par => {
    let cur = '';
    for (let i = 0; i < par.length; i++) { const c = par[i]; if (g.measureText(cur + c).width > max && cur) { out.push(cur); cur = c; } else cur += c; }
    out.push(cur);
  });
  if (out.length > lines) { const keep = out.slice(0, lines); keep[lines - 1] = fit(g, keep[lines - 1] + '…', max); return keep; }
  return out;
}
// 便宜的模糊：縮小再放大（ctx.filter 在舊 Safari 沒有）
function blurred(im, w, h, amt) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  if (amt <= 0) { cover(g, im, 0, 0, w, h); return c; }
  const k = Math.max(0.015, 0.5 / (1 + amt * 0.6)), sw = Math.max(4, Math.round(w * k)), sh = Math.max(4, Math.round(h * k));
  const t = document.createElement('canvas'); t.width = sw; t.height = sh; const tg = t.getContext('2d'); tg.imageSmoothingEnabled = true; cover(tg, im, 0, 0, sw, sh);
  g.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
  g.drawImage(t, -w * 0.03, -h * 0.03, w * 1.06, h * 1.06);
  return c;
}
function diamondPath(g, cx, cy, r) { g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); }
function drawDiamond(g, kind, cx, cy, r) {
  let f;
  if (kind === 'ap') { f = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r); f.addColorStop(0, '#ff9fd2'); f.addColorStop(0.35, '#ffe27a'); f.addColorStop(0.7, '#8fe3ff'); f.addColorStop(1, '#c89bff'); }
  else f = kind === 'fc' ? '#ff7cbf' : '#ffd45a';
  diamondPath(g, cx, cy, r); g.fillStyle = f; g.fill(); g.lineWidth = Math.max(1.5, r * 0.14); g.strokeStyle = kind === 'ap' ? '#7a52c8' : kind === 'fc' ? '#c23a83' : '#c98d12'; g.stroke();
  diamondPath(g, cx, cy, r * 0.55); g.fillStyle = kind === 'ap' ? '#ffffff' : kind === 'fc' ? '#ffe0f0' : '#fff4c6'; g.fill();
}
function starPath(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr2 = i % 2 ? r * 0.48 : r; const x = cx + Math.cos(a) * rr2, y = cy + Math.sin(a) * rr2; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
  g.closePath();
}
function fillFrame(g, r, x, y, w, h) {
  const stops = { 3: ['#fff0b8', '#e3a933', '#ffd56a'], 4: ['#ff9fd2', '#ffd76a', '#8fe3ff', '#c89bff'], 9: ['#ffb3d6', '#ff6fae', '#ffc6e0'] }[r];
  if (!stops) return r === 2 ? '#7cc4e8' : '#b9c2d0';
  const gr = g.createLinearGradient(x, y, x + w, y + h); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr;
}
/* 稱號進 Canvas：把 js/honor.js 組好的稱號 HTML 放到畫面外量每一層的位置（比例），再照同樣的位置、z 順序畫。
   不在這裡重抄 honor.js 的座標，那邊改版面這裡自動跟著。 */
const zOf = (el, root) => { let e = el; while (e.parentElement && e.parentElement !== root) e = e.parentElement; const z = parseInt(getComputedStyle(e).zIndex, 10); return isFinite(z) ? z : 0; };
async function prepHonor(x, env) {
  if (!x || !x.v) return null;
  const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:-10000px;top:0;width:' + (x.sub ? 180 : 380) + 'px';
  host.innerHTML = env.H && env.H.honorHtml ? env.H.honorHtml(x.v, { lazy: false, onerr: '' }) : honHTML(x);
  document.body.appendChild(host);
  const root = host.firstElementChild, R0 = root.getBoundingClientRect(), ops = [];
  if (!R0.width) { host.remove(); return null; }
  const rel = r => ({ x: (r.left - R0.left) / R0.width, y: (r.top - R0.top) / R0.width, w: r.width / R0.width, h: r.height / R0.width });
  Array.prototype.forEach.call(root.querySelectorAll('*'), (el, i) => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(); if (!r.width || cs.display === 'none' || cs.visibility === 'hidden') return;
    const o = { i, z: zOf(el, root), r: rel(r) };
    const bg = el.closest('.hon-bg'); if (bg && bg !== el) o.clip = rel(bg.getBoundingClientRect());
    if (el.tagName === 'IMG') { o.t = 'img'; o.src = el.getAttribute('src'); o.fit = cs.objectFit; o.flip = /matrix\(-1/.test(cs.transform); }
    else if (el.classList.contains('hon-bg')) { o.t = 'bg'; o.c1 = cs.getPropertyValue('--c1').trim() || '#9aa6c4'; o.c2 = cs.getPropertyValue('--c2').trim() || '#c4a6b8'; }
    else if (/^url\(/.test(cs.backgroundImage)) { o.t = 'img'; o.src = cs.backgroundImage.replace(/^url\(\s*["']?/, '').replace(/["']?\s*\)$/, ''); o.fit = 'fill'; o.filter = cs.filter && cs.filter !== 'none' ? cs.filter : ''; o.op = +cs.opacity; }
    else if (el.tagName === 'B') { o.t = 'txt'; o.txt = el.textContent; o.fz = parseFloat(cs.fontSize) / R0.width; o.fw = cs.fontWeight; o.ff = cs.fontFamily; o.col = cs.color; o.sh = cs.textShadow !== 'none'; }
    else return;
    ops.push(o);
  });
  const ar = R0.height / R0.width;
  host.remove();
  ops.sort((a, b) => a.z - b.z || a.i - b.i);
  if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load('900 20px HonNum', '0123456789').catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
  await Promise.all(ops.filter(o => o.t === 'img').map(o => loadAsset(new URL(o.src, location.href).href).then(im => { o.im = im; })));
  return { ops, ar };
}
function drawHonor(g, L, x, y, w) {
  const h = w * L.ar, B = r => [x + r.x * w, y + r.y * w, r.w * w, r.h * w];
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  L.ops.forEach(o => {
    const b = B(o.r); g.save();
    if (o.clip) { const c = B(o.clip); rr(g, c[0], c[1], c[2], c[3], c[3] / 2); g.clip(); }
    if (o.t === 'bg') {
      rr(g, b[0], b[1], b[2], b[3], b[3] / 2); g.clip();
      g.fillStyle = o.c1; g.fillRect(b[0], b[1], b[2] / 2, b[3]); g.fillStyle = o.c2; g.fillRect(b[0] + b[2] / 2, b[1], b[2] / 2, b[3]);
      rr(g, b[0] + 2, b[1] + 2, b[2] - 4, b[3] - 4, (b[3] - 4) / 2); g.lineWidth = w * 8 / 380; g.strokeStyle = 'rgba(255,255,255,.92)'; g.stroke();
    } else if (o.t === 'img' && o.im) {
      if (o.op < 1) g.globalAlpha = o.op;
      if (o.filter && 'filter' in g) g.filter = o.filter;
      if (o.flip) { g.translate(b[0] + b[2], b[1]); g.scale(-1, 1); b[0] = 0; b[1] = 0; }
      if (o.fit === 'contain') contain(g, o.im, b[0], b[1], b[2], b[3]); else if (o.fit === 'cover') cover(g, o.im, b[0], b[1], b[2], b[3]); else g.drawImage(o.im, b[0], b[1], b[2], b[3]);
    } else if (o.t === 'txt') {
      g.font = o.fw + ' ' + (o.fz * w) + 'px ' + o.ff; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (o.sh) { g.shadowColor = 'rgba(40,20,60,.55)'; g.shadowBlur = 1.5; g.shadowOffsetY = 1; }
      g.fillStyle = o.col; g.fillText(o.txt, b[0] + b[2] / 2, b[1] + b[3] / 2);
    }
    g.restore();
  });
  g.restore();
}

async function renderPng(P, s, env, hons) {
  if (document.fonts && document.fonts.load) await Promise.race([Promise.all(['500 20px "Noto Sans TC"', '800 20px "Noto Sans TC"', '600 20px "JetBrains Mono"'].map(f => document.fonts.load(f, '0123456789ABC' + String.fromCharCode(0x4e2d)).catch(() => {}))), new Promise(r => setTimeout(r, 4000))]);
  const M = model(P, env, s);
  let p = palette(s, env.CH, siteIsDark());
  if (p.site) p = resolveSite(p, env.probe);
  if (!hons) { try { hons = await honorViews(P, env); } catch (e) { hons = []; } }
  const k = s.fs / 100, compact = s.ly === 'compact', two = s.ly !== 'stack';
  const W = two ? (compact ? 1400 : 1600) : 960, pad = compact ? 28 : 44, gap = compact ? 14 : 24, bp = compact ? 18 : 26, R = s.rd * 1.6;
  const w1 = s.fw === 'b' ? 700 : s.fw === 'l' ? 400 : 500, w2 = s.fw === 'b' ? 900 : s.fw === 'l' ? 700 : 800;
  const F = (wt, sz, mono) => wt + ' ' + Math.round(sz * k) + 'px ' + (mono ? MONO : SANS);
  // 圖片先全部載好
  const I = {};
  const jobs = [];
  const want = (key, url, cors) => { jobs.push((cors ? loadAsset(url) : loadImage(url, false)).then(im => { I[key] = im; })); };
  if (M.lead) want('lead', art(env, M.lead.c, M.lead.u), true);
  M.deck.forEach((x, i) => want('d' + i, art(env, x.c, x.u), true));
  ATTRS.forEach(a => want('a_' + a, attrIc(a), false));
  M.chars.forEach(x => want('c' + x.id, charIc(x.id), false));
  if (P.chal && P.chal.best) want('c' + P.chal.best.id, charIc(P.chal.best.id), false);
  want('bday', 'img/ui/rar-bday.svg', false);
  want('logo', 'icons/icon-192.png', false);
  const bsrc = bgSrc(s, M, env); if (bsrc) want('bg', bsrc, !/^data:/.test(bsrc));
  const HL = [];
  (hons || []).forEach((x, i) => { jobs.push(prepHonor(x, env).then(L => { HL[i] = L; }, () => {})); });
  await Promise.all(jobs);

  const blocks = blockOrder(s).filter(kk => M.has[kk]);
  const head = (g, D, x, y, t) => { if (D) { g.fillStyle = p.acc; rr(g, x, y + 4 * k, 6, 20 * k, 3); g.fill(); g.fillStyle = p.ink2; g.font = F(w2, 19); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(t, x + 16, y + 14 * k); } return 40 * k; };
  const panel = (g, x, y, w, h) => { rr(g, x, y, w, h, R); g.fillStyle = p.panel; g.fill(); g.lineWidth = 1.5; g.strokeStyle = p.line; g.stroke(); };
  const sub = (g, x, y, w, h, r) => { rr(g, x, y, w, h, r == null ? R * 0.6 : r); g.fillStyle = p.panel2; g.fill(); };
  const on = lum(rgb(HEX.test(p.acc) ? p.acc : '#33aacc')) > 0.45 ? '#141a2e' : '#ffffff';
  // 每個區塊：D=false 只量高度
  const PAINT = {
    A(g, D, x, y, w) {
      const iw = w - bp * 2, av = Math.min(170, iw * 0.3); let cy = y + bp;
      const tx = x + bp + (M.lead ? av + 22 : 0), tw = x + w - bp - tx;
      if (D) {
        if (M.lead) { g.save(); rr(g, x + bp, cy, av, av, R * 0.7); g.clip(); g.fillStyle = p.panel2; g.fillRect(x + bp, cy, av, av); if (I.lead) cover(g, I.lead, x + bp, cy, av, av); g.restore(); rr(g, x + bp, cy, av, av, R * 0.7); g.lineWidth = 4; g.strokeStyle = p.acc; g.stroke(); }
        g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillStyle = p.ink; g.font = F(w2, 40); g.fillText(fit(g, P.name, tw), tx, cy + 44 * k);
        g.fillStyle = p.ink2; const idt = '[' + (P.srv === 'jp' ? '日服(JP)' : '台服(TW)') + '] ' + P.id; let fz = 20; g.font = F(500, fz, true); while (fz > 12 && g.measureText(idt).width > tw) { fz--; g.font = F(500, fz, true); } g.fillText(fit(g, idt, tw), tx, cy + 78 * k);
        let bx = tx; const by = cy + 96 * k, bh = 42 * k;
        if (P.rank) {
          g.font = F(w2, 15); const l1 = g.measureText('RANK').width; g.font = F(w2, 26, true); const l2 = g.measureText(String(P.rank)).width; const bw = l1 + l2 + 44;
          rr(g, bx, by, bw, bh, bh / 2); g.fillStyle = p.acc; g.fill(); g.fillStyle = on; g.textBaseline = 'middle';
          g.font = F(w2, 15); g.fillText('RANK', bx + 16, by + bh / 2 + 1); g.font = F(w2, 26, true); g.fillText(String(P.rank), bx + 28 + l1, by + bh / 2 + 1); bx += bw + 14;
        }
        if (P.power && P.power.total) { g.textBaseline = 'middle'; g.fillStyle = p.ink2; g.font = F(500, 17); const t = '綜合力 '; g.fillText(t, bx, by + bh / 2); const tw2 = g.measureText(t).width; g.fillStyle = p.ink; g.font = F(w1, 20, true); g.fillText(num(P.power.total), bx + tw2, by + bh / 2); }
      }
      cy += Math.max(M.lead ? av : 0, 96 * k + 42 * k);
      if (P.twitter) {
        cy += 16; const h = 48 * k;
        if (D) { sub(g, x + bp, cy, iw, h); const bx = x + bp + 12, s2 = 28 * k; rr(g, bx, cy + (h - s2) / 2, s2, s2, 7); g.fillStyle = p.ink; g.fill(); g.fillStyle = p.panel; g.font = F(800, 15); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('X', bx + s2 / 2, cy + h / 2 + 1); g.textAlign = 'left'; g.fillStyle = p.ink; g.font = F(w1, 19); g.fillText(fit(g, '@' + P.twitter, iw - s2 - 36), bx + s2 + 12, cy + h / 2 + 1); }
        cy += h;
      }
      if (M.bio) {
        cy += 14; g.font = F(w1, 19); const lines = wrap(g, M.bio, iw - 32, 5), lh = 30 * k, h = lines.length * lh + 28;
        if (D) { sub(g, x + bp, cy, iw, h); rr(g, x + bp, cy, iw, h, R * 0.6); g.lineWidth = 1.5; g.strokeStyle = p.line; g.stroke(); g.fillStyle = p.ink; g.textAlign = 'left'; g.textBaseline = 'middle'; lines.forEach((l, i) => g.fillText(l, x + bp + 16, cy + 14 + lh * (i + 0.5))); }
        cy += h;
      }
      return cy + bp - y;
    },
    T(g, D, x, y, w) {
      let cy = y + bp; cy += head(g, D, x + bp, cy, '稱號');
      const iw = w - bp * 2, hg = 12, list = (hons || []).slice(0, 3), unit = (iw - hg * 2) / 740, h = 380 * unit * 80 / 380;
      if (D) { let cx = x + bp; list.forEach((xx, i) => { const ww = (xx.sub ? 180 : 380) * unit; if (xx.v && HL[i]) drawHonor(g, HL[i], cx, cy, ww); else { rr(g, cx, cy, ww, h, h / 2); g.setLineDash([6, 5]); g.strokeStyle = p.line; g.lineWidth = 2; g.stroke(); g.setLineDash([]); g.fillStyle = p.ink2; g.font = F(500, 14); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(fit(g, xx.name, ww - 20), cx + ww / 2, cy + h / 2); } cx += ww + hg; }); }
      return cy + h + bp - y;
    },
    D(g, D, x, y, w) {
      let cy = y + bp; cy += head(g, D, x + bp, cy, '隊伍');
      const iw = w - bp * 2, cg = 12, cs = (iw - cg * 4) / 5, dk = s.dk, lvH = dk.indexOf('l') >= 0 ? 32 * k : 0;
      if (D) M.deck.forEach((d, i) => {
        const cx = x + bp + i * (cs + cg), r = d.c[2], fr = dk.indexOf('f') >= 0, rad = R * 0.5, ins = fr ? 5 : 0;
        if (fr) { rr(g, cx, cy, cs, cs, rad); g.fillStyle = fillFrame(g, r, cx, cy, cs, cs); g.fill(); }
        g.save(); rr(g, cx + ins, cy + ins, cs - ins * 2, cs - ins * 2, Math.max(2, rad - ins / 2)); g.clip(); g.fillStyle = p.panel2; g.fillRect(cx, cy, cs, cs); if (I['d' + i]) cover(g, I['d' + i], cx + ins, cy + ins, cs - ins * 2, cs - ins * 2); g.restore();
        const at = ATTRS[d.c[3]]; if (dk.indexOf('a') >= 0 && I['a_' + at]) g.drawImage(I['a_' + at], cx + cs * 0.05, cy + cs * 0.05, cs * 0.24, cs * 0.24);
        if (dk.indexOf('m') >= 0 && d.u.mr > 0) { const mr = cs * 0.13, mx = cx + cs - cs * 0.05 - mr, my = cy + cs * 0.05 + mr; g.beginPath(); g.arc(mx, my, mr, 0, Math.PI * 2); const gr = g.createLinearGradient(mx - mr, my - mr, mx + mr, my + mr); gr.addColorStop(0, '#ffe27a'); gr.addColorStop(1, '#f39a12'); g.fillStyle = gr; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#4a2a00'; g.font = '800 ' + Math.round(mr * 1.2) + 'px ' + MONO; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(d.u.mr), mx, my + 1); }
        const ss = cs * 0.15, sy = cy + cs - cs * 0.06 - ss / 2;
        if (r === 9) { if (I.bday) g.drawImage(I.bday, cx + cs * 0.05, sy - ss / 2, ss, ss); }
        else for (let j = 0; j < Math.max(1, Math.min(4, r)); j++) { const sx = cx + cs * 0.05 + ss / 2 + j * ss * 0.92; starPath(g, sx, sy, ss / 2); g.fillStyle = d.u.tr ? '#ff7cc6' : '#f5b014'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = '#fff'; g.stroke(); }
        if (lvH) { g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = F(w1, 18, true); const t1 = 'Lv.', t2 = String(d.u.lv || '—'), a = g.measureText(t1).width; g.font = F(w2, 18, true); const b = g.measureText(t2).width; const sx = cx + cs / 2 - (a + b) / 2; g.textAlign = 'left'; g.fillStyle = p.ink2; g.font = F(w1, 18, true); g.fillText(t1, sx, cy + cs + lvH / 2 + 4); g.fillStyle = p.ink; g.font = F(w2, 18, true); g.fillText(t2, sx + a, cy + cs + lvH / 2 + 4); }
      });
      return cy + cs + lvH + bp - y;
    },
    C(g, D, x, y, w) {
      let cy = y + bp; cy += head(g, D, x + bp, cy, '通關統計');
      const iw = w - bp * 2, d = P.diff || {}, cols = DIFFS.filter(z => d[z]), lw = iw * 0.27, cw = (iw - lw) / Math.max(1, cols.length), hh = 34 * k, rh = 50 * k, rg = 6;
      if (D) {
        cols.forEach((z, i) => { const cx = x + bp + lw + i * cw; rr(g, cx + 3, cy, cw - 6, hh, hh / 2); g.fillStyle = DC[z]; g.fill(); g.fillStyle = '#fff'; g.font = F(800, Math.min(15, cw / 6.4 / k)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(DN[z], cx + cw / 2, cy + hh / 2 + 1); });
        ROWS.forEach((r, j) => {
          const ry = cy + hh + rg + j * (rh + rg);
          drawDiamond(g, r[0], x + bp + 14 * k, ry + rh / 2, 12 * k); g.fillStyle = p.ink; g.font = F(w2, 17); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(fit(g, r[1], lw - 36 * k), x + bp + 32 * k, ry + rh / 2 + 1);
          if (cols.length) { rr(g, x + bp + lw, ry, iw - lw, rh, 10); g.fillStyle = p.panel2; g.fill(); }
          cols.forEach((z, i) => { g.fillStyle = p.ink; g.font = F(w1, 21, true); g.textAlign = 'center'; g.fillText(num(d[z][r[2]]), x + bp + lw + i * cw + cw / 2, ry + rh / 2 + 1); });
        });
      }
      return cy + hh + rg + 3 * (rh + rg) + bp - y;
    },
    R(g, D, x, y, w) {
      let cy = y + bp; cy += head(g, D, x + bp, cy, '角色等級');
      const iw = w - bp * 2, cg = compact ? 8 : 12, cols = Math.max(4, Math.min(13, Math.floor((iw + cg) / ((compact ? 62 : 74) + cg)))), cw = (iw - cg * (cols - 1)) / cols, ic = Math.min(cw, 76), rowH = ic + 30 * k + 8, rows = Math.ceil(M.chars.length / cols);
      if (D) M.chars.forEach((c, i) => {
        const col = i % cols, row = Math.floor(i / cols), cx = x + bp + col * (cw + cg) + cw / 2, ty = cy + row * rowH, ch = env.CH[c.id] || {};
        g.beginPath(); g.arc(cx, ty + ic / 2, ic / 2 - 2, 0, Math.PI * 2); g.fillStyle = p.panel2; g.fill();
        if (I['c' + c.id]) { g.save(); g.beginPath(); g.arc(cx, ty + ic / 2, ic / 2 - 2, 0, Math.PI * 2); g.clip(); contain(g, I['c' + c.id], cx - ic * 0.44, ty + ic * 0.06, ic * 0.88, ic * 0.88); g.restore(); }
        g.beginPath(); g.arc(cx, ty + ic / 2, ic / 2 - 2, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = ch.color || p.line; g.stroke();
        g.fillStyle = p.ink; g.font = F(w2, 19, true); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(c.rank), cx, ty + ic + 15 * k);
      });
      return cy + rows * rowH - 8 + bp - y;
    },
    X(g, D, x, y, w) {
      let cy = y + bp; cy += head(g, D, x + bp, cy, '挑戰 Live／協力');
      const iw = w - bp * 2, b = P.chal && P.chal.best, m = P.multi || {};
      const tiles = []; if (b) tiles.push(['CHALLENGE LIVE', num(b.score), b.id]); if (P.multi) tiles.push(['MULTI LIVE MVP', num(m.mvp), 0]); if (P.multi && m.superStar != null) tiles.push(['SUPERSTAR', num(m.superStar), 0]);
      const per = iw >= 560 ? tiles.length : 1, tg = 12, tw = (iw - tg * (per - 1)) / per, th = 92 * k;
      if (D) tiles.forEach((t, i) => {
        const tx = x + bp + (i % per) * (tw + tg), ty = cy + Math.floor(i / per) * (th + tg); sub(g, tx, ty, tw, th);
        let lx = tx + 18;
        if (t[2]) { const ic = 58 * k, ch = env.CH[t[2]] || {}; g.beginPath(); g.arc(lx + ic / 2, ty + th / 2, ic / 2, 0, Math.PI * 2); g.fillStyle = p.panel; g.fill(); if (I['c' + t[2]]) { g.save(); g.beginPath(); g.arc(lx + ic / 2, ty + th / 2, ic / 2, 0, Math.PI * 2); g.clip(); contain(g, I['c' + t[2]], lx + ic * 0.06, ty + th / 2 - ic * 0.44, ic * 0.88, ic * 0.88); g.restore(); } g.beginPath(); g.arc(lx + ic / 2, ty + th / 2, ic / 2, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = ch.color || p.acc; g.stroke(); lx += ic + 14; }
        g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = p.ink2; g.font = F(w2, 14); g.fillText(t[0], lx, ty + th / 2 - 8 * k); g.fillStyle = p.ink; let fz = 30; g.font = F(w2, fz, true); while (fz > 16 && g.measureText(t[1]).width > tx + tw - lx - 12) { fz--; g.font = F(w2, fz, true); } g.fillText(fit(g, t[1], tx + tw - lx - 12), lx, ty + th / 2 + 26 * k);
      });
      return cy + Math.ceil(tiles.length / per) * (th + tg) - tg + bp - y;
    }
  };
  const mg = document.createElement('canvas').getContext('2d');
  const colW = two ? [Math.round((W - pad * 2 - gap) * 0.38), 0] : [W - pad * 2, 0]; colW[1] = W - pad * 2 - gap - colW[0];
  const cols = two ? [blocks.filter(b => LEFT.indexOf(b) >= 0), blocks.filter(b => LEFT.indexOf(b) < 0)] : [blocks, []];
  const heights = cols.map((list, ci) => list.map(b => PAINT[b](mg, false, 0, 0, colW[ci])));
  const colH = heights.map(hs => hs.reduce((a, h) => a + h, 0) + Math.max(0, hs.length - 1) * gap);
  const footH = 56, H = Math.ceil(pad + Math.max(colH[0], colH[1]) + gap + footH + pad * 0.6);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  // 背景
  const g1 = s.b1 || p.g1, g2 = s.b2 || p.g2;
  if (s.bg === 'grad' || (s.bg !== 'solid' && !I.bg)) { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, g1); gr.addColorStop(1, g2); g.fillStyle = gr; } else g.fillStyle = g1;
  g.fillRect(0, 0, W, H);
  if (I.bg) { g.drawImage(blurred(I.bg, W, H, s.bb), 0, 0); g.fillStyle = rgba(HEX.test(p.g1) ? p.g1 : '#ffffff', p.dark ? 0.35 : 0.22); g.fillRect(0, 0, W, H); }
  cols.forEach((list, ci) => {
    let y = pad; const x = ci ? pad + colW[0] + gap : pad;
    list.forEach((b, i) => { const h = heights[ci][i]; panel(g, x, y, colW[ci], h); PAINT[b](g, true, x, y, colW[ci]); y += h + gap; });
  });
  // 頁尾：站標＋網址＋日期
  const fy = H - pad * 0.6 - footH / 2, d = new Date(), ds = d.getFullYear() + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2);
  g.font = '600 20px ' + MONO; g.textBaseline = 'middle'; g.textAlign = 'right';
  const ft = 'project-sekai-center.com · ' + ds, fw = g.measureText(ft).width;
  rr(g, W - pad - fw - 66, fy - 22, fw + 66, 44, 22); g.fillStyle = p.panel; g.fill();
  g.fillStyle = p.ink2; g.fillText(ft, W - pad - 16, fy + 1);
  if (I.logo) { g.save(); rr(g, W - pad - fw - 56, fy - 15, 30, 30, 8); g.clip(); g.drawImage(I.logo, W - pad - fw - 56, fy - 15, 30, 30); g.restore(); }
  return new Promise((res, rej) => {
    try {
      if (cv.toBlob) cv.toBlob(b => b ? res(b) : rej(new Error('toBlob')), 'image/png');
      else { const u = cv.toDataURL('image/png'), bin = atob(u.split(',')[1]), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); res(new Blob([a], { type: 'image/png' })); }
    } catch (e) { rej(e); }
  });
}
export { renderPng, DEF };
