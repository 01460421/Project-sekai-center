/* ---------- 全模擬譜面預覽（page=chartsim，/tool/make/chartsim）的引擎 ----------
   官方譜面（SUS，跟譜面預覽產生器同一份、同一套解析：js/sus.js）即時播成落下式的 12 軌畫面，跟歌曲音源同步。
   畫面、音效、介面全部自己畫（Canvas 2D／內嵌 SVG／WebAudio 合成），不用遊戲的圖與音效素材。
   ・時鐘：有音源時以 <audio> 的 currentTime 為主：currentTime 變動時才取樣、取樣當下用 performance.now() 記時間，近 3 秒的點算出音訊時間線，
     誤差用微調時鐘速度慢慢追（±10% 內），超過 150ms 才硬對齊；播放中只往前走、不倒退。沒有音源就用 performance.now() 走純譜面時鐘。
     譜面時間 0 ＝ 第 0 小節開頭，等於音檔的 fillerSec 秒（musics.json；音檔開頭的留白）。延遲校正（offset）只移動畫面，不移動聲音；單位是實際毫秒，變速時換成譜面時間（× 倍率）。
   ・變速：BPM 變化（tick→秒）與 hi-speed 時間線（#TIL，每個音符跟自己的時間線走）：位置＝(縮放後時間 − 現在的縮放後時間) ÷ 落下時間。
   ・繪圖：背景＋軌道＋判定線烘成一張快取畫布；音符用每種顏色烘一次的九宮格精靈圖（三次 drawImage 一個），長押身體每格依時間取樣成多邊形。
     版面數字沒變就不重烘；暫停且畫面沒變時約 9fps 重畫（箭頭擺動停住）、舞台捲出畫面外不畫；進度條游標移到下一個像素才重畫。
   ・打擊音、節拍器：WebAudio 自己合成的短音（五套），依音訊時鐘預排 120ms＋輸出延遲內要響的音（暫停、跳位置時把還沒響的取消）。錄影：canvas.captureStream＋MediaRecorder，
     音樂（CORS 載入的音檔才接得進 WebAudio）與打擊音一起錄。
   用法：const m = await import('/js/chartsim.min.js'); const h = m.mountChartSim(el, ctx); h.dispose()
     ctx：{ asset, songs(), loadSongs(), pickSong(cb), songAbn(song), cands(url), filler(id), jpTitle(id), toast(msg), onPlay(), onSong(id, diff), start: { id, diff } } */
import { parseSus, buildChart, EASE, DEMO } from '/js/sus.js?v=7e7b5c5d71';

const KEY = 'sekai-chartsim-v1', KEY_IMG = 'sekai-chartsim-img';
const DIFFS = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const DIFF_COL = { easy: '#5bd15b', normal: '#4aa8ff', hard: '#ffb340', expert: '#ff5a7a', master: '#c95cff', append: '#ff7fc0' };
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const FONT = 'Archivo,"Noto Sans TC","PingFang TC",system-ui,sans-serif';
/* 判定字的字型：M PLUS 1 Black（OFL，Google Fonts 只取數字與 COMBO／PERFECT 等用到的大寫字母，2.6 KB），比 Archivo 更接近遊戲內的粗黑字。
   進模擬器才載；載好前先用 Archivo，載好後判定字快取重畫（js/csplay.js 看 E.hudFont()） */
let hudFontP = null;
function loadHudFont() {
  if (hudFontP) return hudFontP;
  try { const f = new FontFace('CsHud', 'url(/img/chartsim/hud.woff2) format("woff2")', { weight: '900' }); document.fonts.add(f); hudFontP = f.load().then(() => true, () => false); } catch (e) { hudFontP = Promise.resolve(false); }
  return hudFontP;
}
const MONO = '"JetBrains Mono",ui-monospace,Menlo,Consolas,monospace';

/* ===================== 設定：預設值與每一項的範圍（存 localStorage、可匯出匯入） ===================== */
const COLORS = { tap: '#4fd6ff', crit: '#ffcc3d', flick: '#ff5c9d', slide: '#3fe0a4', trace: '#b9f3ff', tick: '#eafff6', guide: '#7fb2ff', guideCrit: '#ffd76a',
  body: '#3fe0a4', bodyCrit: '#ffcc3d', sim: '#ffffff', judge: '#c58bff', lane: '#e6ecff', stage: '#070b1c', fx: '#9ff6ff', outline: '#ffffff', bg1: '#0b1230', bg2: '#3a1f5c' };
const DEF = {
  speed: 10, gameLayout: true, skin: 'game', laneW: 80, persp: 70, judgeY: 84, topY: 5, mirror: false, hidden: 0, sudden: 0,
  theme: 'capsule', noteShape: 'theme', noteR: 45, noteH: 100, sTap: 100, sCrit: 100, sFlick: 100, sSlide: 100, sTrace: 100, sTick: 100, sArrow: 100,
  outline: true, outW: 15, bodyA: 50, guideA: 40, simLine: true, simW: 100,
  col: Object.assign({}, COLORS),
  bg: 'game', bgAng: 160, bgBlur: 30, bgDim: 85,
  laneStyle: 'solid', laneA: 30, laneEvery: 2, stageA: 45, stageEdge: true, judgeW: 100, judgeGlow: true,
  auto: true, fx: true, fxAmt: 100, fxColor: 'note', laneFlash: false, holdFx: true, combo: true, score: true,
  showBpm: true, showBar: true, showBarNo: true, showBeat: true, showSkill: false, showInfo: true, showFps: false,
  hit: 'game', hitVol: 70, tickSnd: true, flickSnd: true, musVol: 80, metro: false, metVol: 60, offset: 0, ver: 5, lay: 5,
  fps: 60, dpr: 0, rate: 1, preroll: 1, loop: false, recFmt: 'mp4',
  touchH: 50, touchW: 100, touchFb: true, playSnd: true, keys: 'qwertyuiop[]', lockLand: true, barHide: true, noDie: false, showRes: true, judgeLv: 'game', judgePicked: false, judgePerf: 60, judgeAsym: false, laneTol: .75, holdGap: 150, missWhy: false, touchMap: 'lane', touchGrid: false, countdown: true, resumeBack: true, visOff: 0, vib: true, skillFx: true, holdSnd: true, jdgShow: true, jdgSize: 100, jdgY: 30, comboSize: 100, comboPos: 'right', playW: 100, touchDots: false, diag: false,
  team: { power: 250000, order: 'seq', cards: [115, 110, 110, 110, 110].map(v => ({ t: 'score', v, h: 0, p: 0 })) },   // 預設同計算中心
};
/* [鍵, 最小, 最大]（數字）；列舉；布林。匯入或讀回時照這張表檢查，壞值換回預設 */
const NUM = { speed: [1, 12], laneW: [30, 100], persp: [0, 95], judgeY: [50, 95], topY: [0, 40], hidden: [0, 70], sudden: [0, 70], noteH: [40, 220],
  sTap: [40, 200], sCrit: [40, 200], sFlick: [40, 200], sSlide: [40, 200], sTrace: [40, 200], sTick: [40, 200], sArrow: [40, 220], outW: [0, 60], noteR: [0, 100],
  bodyA: [0, 100], guideA: [0, 100], simW: [20, 300], bgAng: [0, 360], bgBlur: [0, 80], bgDim: [0, 100], laneA: [0, 100], laneEvery: [1, 4], stageA: [0, 100],
  judgeW: [20, 400], fxAmt: [0, 200], hitVol: [0, 100], musVol: [0, 100], metVol: [0, 100], offset: [-400, 800], fps: [0, 240], dpr: [0, 3], rate: [0.25, 2], preroll: [0, 4], touchH: [0, 80], touchW: [70, 150], laneTol: [0, 1], holdGap: [0, 300], judgePerf: [30, 120], visOff: [-200, 200], jdgSize: [50, 200], jdgY: [5, 70], comboSize: [50, 200], playW: [80, 100] };
const ENUM = { skin: ['game', 'site'], theme: ['capsule', 'prism', 'neon', 'flat'], noteShape: ['theme', 'round'], bg: ['game', 'jacket', 'solid', 'grad', 'image', 'theme'], laneStyle: ['solid', 'dashed', 'glow', 'none'],
  fxColor: ['note', 'custom'], judgeLv: ['game', 'easy', 'easier', 'custom'], touchMap: ['full', 'lane'], comboPos: ['right', 'center'], recFmt: ['mp4', 'webm'], hit: ['game', 'click', 'wood', 'synth', 'bell', 'soft', 'off'] };
const HEX = /^#[0-9a-f]{6}$/i;
/* 延遲校正：介面上的值就是內部實際值（0 ＝不補償；2026/12 拿掉原本內部 -400 ms 的基準，那會讓畫面與判定比聽到的音樂早約 360ms）。
   ver 2 存的顯示值 v 原本代表內部 -400+v，ver 3 起照樣讀成 v；更舊的（沒有 ver，存內部值 x）跟以前一樣換成顯示值 x+400。
   ver 3 同時把還是舊預設的觸控設定換新：觸控換算「全螢幕寬度」→「跟畫面軌道一致」（遊玩時判定線上的軌道已經很寬）、觸控區高度 35% → 33%。
   ver 4 再放寬成像遊戲：觸控區高度 33% → 50%、軌道邊界寬容 0.5 → 0.75 軌（還是舊預設才換）。
   ver 5 加「軌道寬度」（遊玩配置的 12 軌總寬，預設寬度的 80–100%）：平板拿掉 860px 上限、預設改成約畫面寬 90%，舊設定一律從 100% 開始。 */
const OLD0 = -400;
function clean(raw) {
  const S = JSON.parse(JSON.stringify(DEF));
  if (!raw || typeof raw !== 'object') return S;
  if (raw.ver == null && raw.offset != null && isFinite(+raw.offset)) raw = Object.assign({}, raw, { offset: +raw.offset - OLD0 });
  if (!(raw.ver >= 3)) { const o = Object.assign({}, raw); if (o.touchMap === 'full') o.touchMap = 'lane'; if (o.touchH === 35) o.touchH = 33; raw = o; }   // 還是舊預設的觸控設定換新（自己改過的不動）
  if (!(raw.ver >= 4)) { const o = Object.assign({}, raw); if (o.touchH === 33) o.touchH = 50; if (o.laneTol === .5) o.laneTol = .75; raw = o; }
  if (!(raw.ver >= 5)) raw = Object.assign({}, raw, { playW: 100 });
  if (raw.lay == null) raw = Object.assign({}, raw, { laneEvery: 2, jdgY: 30 });   // 改成遊戲配置前存的設定：軌道線改每 2 軌一條、判定字位置照遊戲
  if (!(raw.lay >= 2)) raw = Object.assign({}, raw, { skin: 'game' }, raw.bg === 'jacket' || raw.bg == null ? { bg: 'game' } : {});   // 改成遊戲素材前存的設定：音符換遊戲素材、背景從曲繪模糊換遊戲預設背景
  if (!(raw.lay >= 3) && (raw.hit == null || raw.hit === 'click')) raw = Object.assign({}, raw, { hit: 'game' });   // 改成遊戲打擊音前存的設定：原本是預設音色的換成遊戲音效
  if (!(raw.lay >= 4)) {   // 顏色照遊戲畫面重調前存的設定：還是舊預設的背景亮度、軌道不透明度、軌道線與判定線顏色換新（自己改過的不動）
    const o = Object.assign({}, raw), c = o.col && typeof o.col === 'object' ? Object.assign({}, o.col) : null;
    if (o.bgDim === 42) o.bgDim = 85; if (o.stageA === 72) o.stageA = 45;
    if (c) { if (String(c.lane).toLowerCase() === '#9fb4ff') c.lane = '#e6ecff'; if (String(c.judge).toLowerCase() === '#7ff0ff') c.judge = '#c58bff'; o.col = c; }
    raw = o;
  }
  if (!(raw.lay >= 5)) raw = Object.assign({}, raw, { laneFlash: false }, raw.laneStyle === 'glow' ? { laneStyle: 'solid' } : {});   // 軌道特效預設關（按下時軌道亮起、發光軌道線）：舊設定一併關掉
  for (const k in DEF) {
    const v = raw[k];
    if (v === undefined) continue;
    if (k === 'ver' || k === 'lay') continue;
    if (k === 'judgeLv' && (v === 'std' || v === 'hard')) { S.judgeLv = v === 'std' ? 'easy' : 'game'; continue; }   // 舊檔位名稱
    if (k === 'team') { const t = v && typeof v === 'object' ? v : {}, n = (x, a, b, d) => { x = +x; return isFinite(x) ? Math.min(b, Math.max(a, x)) : d; };
      S.team = { power: n(t.power, 0, 1e7, S.team.power), order: t.order === 'rand' ? 'rand' : 'seq', cards: [0, 1, 2, 3, 4].map(i => { const c = (Array.isArray(t.cards) && t.cards[i]) || {}, d = S.team.cards[i]; return { t: ['score', 'judge', 'heal'].includes(c.t) ? c.t : 'score', v: n(c.v, 0, 300, d.v), h: n(c.h, 0, 3000, 0), p: n(c.p, 0, 1e6, 0) }; }) }; continue; }
    if (k === 'keys') { const t = String(v).toLowerCase(); if ([...t].length === 12 && new Set(t).size === 12 && !/\s/.test(t)) S.keys = t; continue; }
    if (k === 'col') { if (v && typeof v === 'object') for (const c in COLORS) if (typeof v[c] === 'string' && HEX.test(v[c])) S.col[c] = v[c].toLowerCase(); continue; }
    if (NUM[k]) { const n = +v; if (isFinite(n)) S[k] = Math.min(NUM[k][1], Math.max(NUM[k][0], n)); }
    else if (ENUM[k]) { if (ENUM[k].includes(v)) S[k] = v; }
    else if (typeof DEF[k] === 'boolean') { if (typeof v === 'boolean') S[k] = v; }
  }
  return S;
}
/* 快速組合：一次換一整組外觀。只動 LOOK 列的外觀項（先回預設再套組合），速度、判定、按鍵、隊伍、校正這些玩法設定不碰 */
const LOOK = 'gameLayout skin laneW persp judgeY topY theme noteShape noteR noteH sTap sCrit sFlick sSlide sTrace sTick sArrow outline outW bodyA guideA simLine simW bg bgAng bgBlur bgDim laneStyle laneA laneEvery stageA stageEdge judgeW judgeGlow fx fxAmt fxColor laneFlash holdFx combo score showBeat showBarNo'.split(' ');
const PRESETS = {
  def: ['照遊戲（預設）', {}],
  fam: ['玩家熟悉配色', { skin: 'site', theme: 'capsule', persp: 72, judgeY: 85, bodyA: 50, laneStyle: 'solid', col: { tap: '#36d6ff', crit: '#ffd02a', flick: '#ff4f8b', slide: '#2fe08a', body: '#3fe39a', bodyCrit: '#ffd84a', trace: '#c9f6ff', tick: '#effff6', judge: '#a9f3ff', lane: '#b6c4ff' } }],   // 只借用玩家看慣的「一般藍、關鍵金、Flick 粉紅、長押綠」配色與判定線位置，形狀質感都是本站自繪
  neon: ['霓虹夜', { skin: 'site', theme: 'neon', bg: 'grad', laneStyle: 'glow', laneA: 45, stageA: 55, col: { bg1: '#05010f', bg2: '#2b0b4a', tap: '#38e8ff', crit: '#ffe14d', flick: '#ff3fb4', slide: '#4dffb8', body: '#4dffb8', lane: '#c77dff', judge: '#ff7af5', fx: '#ff9cf5' }, fxColor: 'custom' }],
  clear: ['清爽', { skin: 'site', theme: 'flat', bg: 'theme', laneStyle: 'dashed', laneA: 25, stageA: 40, outline: false, bodyA: 40, judgeGlow: false, col: { stage: '#101830', tap: '#3db8ff', slide: '#2fcf8a', body: '#2fcf8a' } }],
  hc: ['高對比', { skin: 'site', theme: 'flat', bg: 'solid', stageA: 100, laneA: 60, outW: 30, noteH: 120, bgDim: 100, col: { bg1: '#000000', stage: '#000000', tap: '#00d0ff', crit: '#ffe600', flick: '#ff2d6f', slide: '#00ff8c', body: '#00ff8c', lane: '#ffffff', judge: '#ffffff', outline: '#ffffff' } }],
  zen: ['極簡', { skin: 'site', theme: 'prism', fx: false, combo: false, score: false, laneFlash: false, holdFx: false, showBeat: false, showBarNo: false, laneStyle: 'none', stageEdge: true }],
};

/* ===================== 小工具 ===================== */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rgb = hex => { const n = parseInt(String(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (hex, a) => { const c = rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
const mix = (hex, to, t) => { const a = rgb(hex), b = rgb(to); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const F = (s, ...a) => s.replace(/\{(\d)\}/g, (m, i) => a[i]);   // 句子整句寫成一個字串（{0} 填值），js/i18n.js 才能整句翻譯
const fmt = s => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };
/* 輸入事件的時間：用事件自己的 timeStamp（跟 performance.now 同一個時鐘）；在未來或差超過 1 秒（少數舊瀏覽器給的是別的時基）就改用現在 */
/* iPad Safari 偶爾給「過期」的 timeStamp：比實際按下早 150～300 ms（同一下的 pointerdown 和 pointerup 帶同一個值），主執行緒卻沒卡。
   照單全收會把準時的一下判成太早而漏判。所以：延遲超過「距上一格畫面的時間＋34 ms」（至少 60 ms）就當過期，改用現在減去平常的延遲。
   主執行緒真的卡住時畫面也會停，上一格就很久以前，允許的延遲跟著變大，不會誤殺。 */
const EVT = { lf: 0, ml: 12 };
const evTime = e => {
  const n = performance.now(), t = e && e.timeStamp;
  if (!(t > 0 && t <= n + 1 && n - t <= 1000)) return n;
  const lag = n - t, allow = Math.max(60, (EVT.lf ? n - EVT.lf : 0) + 34);
  if (lag > allow) { EVT.stale = (EVT.stale || 0) + 1; return n - Math.min(EVT.ml, 40); }
  EVT.ml = EVT.ml * .9 + lag * .1;
  return t;
};
/* 每格要畫的短字（小節號、時間與曲名）：第一次畫成小圖快取，之後只貼圖（軟體繪圖時 fillText 很貴）。字型、顏色、基線、對齊照呼叫當下的 context。
   快取滿了只丟最久沒用到的一張（整個清掉會讓所有固定的字在同一格重畫）；k＝貼圖時的縮放（小節號隨遠近縮小，不必每種字級各畫一張）。
   每打一個音符就變的數字（分數、準確率、體力、倒數）用 txn：一個字一張圖、照字寬排，不會每個數值都新建一張畫布 */
const TXC = new Map();
if (typeof document !== 'undefined' && document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => TXC.clear());
function txg(c, s) {
  const f = c.font, col = c.fillStyle, bl = c.textBaseline, k = f + '|' + col + '|' + bl + '|' + s;
  let e = TXC.get(k);
  if (e) TXC.delete(k);
  else {
    if (TXC.size > 240) TXC.delete(TXC.keys().next().value);
    const m = /(\d+(?:\.\d+)?)px/.exec(f), px = m ? +m[1] : 12, o = document.createElement('canvas'), q = o.getContext('2d'); q.font = f;
    const a = q.measureText(s).width, w = Math.ceil(a) + 4, h = Math.ceil(px * 1.6) + 4, by = bl === 'middle' ? h / 2 : bl === 'top' ? 2 : Math.round(px * 1.2) + 2;
    o.width = Math.max(1, w); o.height = h; q.font = f; q.fillStyle = col; q.textBaseline = bl; q.fillText(s, 2, by); e = { o, w, by, a };
  }
  TXC.set(k, e); return e;
}
function tx(c, s, x, y, k) {
  const e = txg(c, String(s)), a = c.textAlign, dx = a === 'right' || a === 'end' ? e.w - 2 : a === 'center' ? e.w / 2 : 2;
  if (k) c.drawImage(e.o, x - dx * k, y - e.by * k, e.o.width * k, e.o.height * k); else c.drawImage(e.o, Math.round(x - dx), Math.round(y - e.by));
}
function txn(c, s, x, y) {
  const a = c.textAlign, L = [...String(s)].map(ch => txg(c, ch)); let w = 0; for (const e of L) w += e.a;
  x -= a === 'right' || a === 'end' ? w : a === 'center' ? w / 2 : 0;
  for (const e of L) { c.drawImage(e.o, Math.round(x) - 2, Math.round(y - e.by)); x += e.a; }
}
/* 長押身體的顏色字串：同一個（顏色、透明度）每格都要用，算一次記起來（lite＝邊線用的偏白色） */
const RC = new Map(), rgbaC = (hex, a, lite) => { const k = hex + a + lite; let v = RC.get(k); if (!v) { if (RC.size > 300) RC.clear(); RC.set(k, v = rgba(lite ? mix(hex, '#ffffff', .4) : hex, a)); } return v; };
const bs = (arr, v, get) => { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (get(arr[mid]) <= v) lo = mid + 1; else hi = mid; } return lo; };   // 第一個 > v 的位置
const mk = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const svg = d => '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">' + d + '</svg>';
const IC = {
  play: svg('<path d="M8 5v14l11-7z"/>'), pause: svg('<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>'),
  prev: svg('<path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/>'), next: svg('<path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z"/>'),
  start: svg('<path d="M6 6h2v12H6zM20 6v12l-9-6z"/>'), full: svg('<path d="M4 4h6v2H6v4H4zm10 0h6v6h-2V6h-4zM4 14h2v4h4v2H4zm14 0h2v6h-6v-2h4z"/>'),
  shot: svg('<path d="M9 4 7.2 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.2L15 4zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/>'),
  rec: svg('<circle cx="12" cy="12" r="7"/>'), stop: svg('<rect x="6" y="6" width="12" height="12" rx="2"/>'),
  loop: svg('<path d="M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z"/>'),
  gear: svg('<path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.48.48 0 0 0-.12-.61l-2.01-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z"/>'),
  search: svg('<path d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/>'),
  x: svg('<path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>'),
};

/* ===================== 時間：tick ↔ 秒、hi-speed 縮放時間 ===================== */
function makeTiming(sc) {
  const tpb = sc.tpb, segs = [];
  const list = sc.bpms.slice().sort((a, b) => a.tick - b.tick);
  segs.push({ tick: 0, sec: 0, bpm: list[0].bpm });
  for (const b of list) {
    const last = segs[segs.length - 1];
    if (b.tick <= last.tick) { last.bpm = b.bpm; continue; }
    segs.push({ tick: b.tick, sec: last.sec + (b.tick - last.tick) / tpb * 60 / last.bpm, bpm: b.bpm });
  }
  const t2s = tick => { const i = Math.max(0, bs(segs, tick, s => s.tick) - 1), s = segs[i]; return s.sec + (tick - s.tick) / tpb * 60 / s.bpm; };
  const s2t = sec => { const i = Math.max(0, bs(segs, sec, s => s.sec) - 1), s = segs[i]; return s.tick + (sec - s.sec) * s.bpm / 60 * tpb; };
  const bpmAt = sec => segs[Math.max(0, bs(segs, sec, s => s.sec) - 1)].bpm;
  /* hi-speed：每條時間線 [{ s: 秒, v: 縮放後時間, k: 倍率 }]；第一個變速點之前倍率 1（縮放後時間＝實際時間） */
  const groups = {};
  for (const g in (sc.til || {})) {
    const E = [];
    for (const e of sc.til[g]) { const s = t2s(e.tick); if (!E.length) E.push({ s, v: s, k: e.speed }); else { const p = E[E.length - 1]; E.push({ s, v: p.v + (s - p.s) * p.k, k: e.speed }); } }
    groups[g] = E;
  }
  const scaled = (g, t) => { const E = groups[g]; if (!E || !E.length || t < E[0].s) return t; const e = E[bs(E, t, x => x.s) - 1]; return e.v + (t - e.s) * e.k; };
  const hsAt = (g, t) => { const E = groups[g]; if (!E || !E.length || t < E[0].s) return 1; return E[bs(E, t, x => x.s) - 1].k; };
  return { t2s, s2t, bpmAt, scaled, hsAt, groups, segs };
}

/* ===================== 譜面 → 模擬用的資料 ===================== */
function prepare(sc, fx) {
  const ch = buildChart(sc), T = makeTiming(sc);
  if (fx) fx(ch);   // 趣味模式的音符變換（js/csfun.js；平常沒有）
  const main = Object.keys(T.groups)[0] || '00';
  const notes = [], hits = [], sims = new Map(), slides = [], hid = [];
  const addSim = (tick, hs, u) => { const k = Math.round(tick) + '|' + hs; const a = sims.get(k); if (a) a.us.push(u); else sims.set(k, { tick, hs, us: [u] }); };
  const kindOf = (o, slide) => o.flick ? 'flick' : o.trace ? 'trace' : slide ? 'slide' : 'tap';
  for (const s of ch.singles) {
    const t = T.t2s(s.tick), u = s.lane - 2, k = kindOf(s, false);
    notes.push({ t, s: T.scaled(s.hs, t), g: s.hs, u, w: s.width, k, c: s.critical, dir: s.flick, tr: !!s.trace });   // tr：Trace Flick（k 是 flick）
    hits.push({ t, u, w: s.width, k, c: s.critical, dir: s.flick });
    addSim(s.tick, s.hs, u + s.width / 2);
  }
  for (const o of ch.slides) {
    const J = o.joints.map(j => ({ tick: j.tick, t: T.t2s(j.tick), u: j.lane - 2, w: j.width, e: EASE[j.ease] || EASE.linear, g: j.hs || '00' }));
    const sl = { active: o.active, c: o.critical, J, t0: J[0].t, t1: J[J.length - 1].t, g: J[0].g };
    /* sMin＝整條長押在縮放後時間上最早的位置（節點與區間內每個變速點，倒退、停止的時間線最小值會落在變速點上）：
       draw() 用它一次判斷整條還沒進畫面。節點不在同一條時間線就不預判（−Infinity） */
    sl.sMin = J.reduce((m, j) => j.g === sl.g ? Math.min(m, T.scaled(j.g, j.t)) : -Infinity, Infinity);
    for (const e of T.groups[sl.g] || []) if (e.s >= sl.t0 && e.s <= sl.t1 && e.v < sl.sMin) sl.sMin = e.v;
    slides.push(sl);
    if (!o.active) continue;
    for (const h of o.hidden || []) hid.push({ t: T.t2s(h), sl });   // 長押每半拍的隱藏判定（遊玩模式要判）
    for (const c of o.conns) {
      const t = T.t2s(c.tick);
      if (c.type === 'start' || c.type === 'end') {
        const k = kindOf(c, true), u = c.lane - 2;
        if (c.type === 'start') sl.head = true;   // 有判定的起點（沒有的＝接在 Flick／點擊後面、頭被藏起來的長押，模擬器讓撥過的手指也能接）
        notes.push({ t, s: T.scaled(c.hs, t), g: c.hs, u, w: c.width, k, c: c.critical, dir: c.flick || null, tr: !!c.trace, sl: c.type === 'start' ? sl : null, slr: sl, end: c.type === 'end' });
        hits.push({ t, u, w: c.width, k: c.type === 'end' && !c.flick && !c.trace ? 'end' : k, c: c.critical, dir: c.flick || null });
        addSim(c.tick, c.hs, u + c.width / 2);
      } else if (c.type === 'tick' || c.type === 'attach') {
        const pos = lanesAt(sl, c.tick);
        notes.push({ t, s: T.scaled(c.hs, t), g: c.hs, u: pos[0], w: pos[1] - pos[0], k: 'tick', c: c.critical, slr: sl });
        hits.push({ t, u: pos[0], w: pos[1] - pos[0], k: 'tick', c: c.critical });
      }
    }
  }
  const simList = [];
  for (const v of sims.values()) if (v.us.length > 1) { const t = T.t2s(v.tick); simList.push({ t, s: T.scaled(v.hs, t), g: v.hs, a: Math.min(...v.us), b: Math.max(...v.us) }); }
  notes.sort((a, b) => a.t - b.t); hits.sort((a, b) => a.t - b.t); slides.sort((a, b) => a.t0 - b.t0); simList.sort((a, b) => a.t - b.t);
  const judged = ch.judged.map(T.t2s);
  /* 小節線、拍點線、BPM 變化與技能點（依主時間線） */
  const lines = [];
  for (const m of sc.measures) {
    const beats = Math.max(1, Math.round(m.len / sc.tpb));
    for (let b = 0; b < beats; b++) { const t = T.t2s(m.start + b * m.len / beats); lines.push({ t, s: T.scaled(main, t), bar: b === 0, m: m.m }); }
  }
  const bpmMarks = sc.bpms.map(b => { const t = T.t2s(b.tick); return { t, s: T.scaled(main, t), bpm: b.bpm }; });
  const skills = ch.skills.map(tk => { const t = T.t2s(tk); return { t, s: T.scaled(main, t) }; });
  const measures = sc.measures.map(m => ({ m: m.m, t: T.t2s(m.start) }));
  const last = Math.max(notes.length ? notes[notes.length - 1].t : 0, slides.reduce((a, s) => Math.max(a, s.t1), 0));
  /* 密度（進度條底圖）：每 0.5 秒的判定數 */
  const bins = new Array(Math.max(1, Math.ceil((last + 2) / 0.5))).fill(0);
  judged.forEach(t => { const i = Math.floor(Math.max(0, t) / 0.5); if (i < bins.length) bins[i]++; });
  return { sc, ch, T, main, notes, hits, slides, hid, sims: simList, judged, lines, bpmMarks, skills, measures, last, bins, total: ch.total };
}
/* 長押在某個 tick 的左右邊（0..12 軌座標），照起點的緩動算 */
function lanesAt(sl, tick) {
  const J = sl.J;
  for (let j = 0; j < J.length - 1; j++) {
    const a = J[j], b = J[j + 1];
    if (tick >= a.tick - 1e-6 && tick <= b.tick + 1e-6) {
      const p = b.tick > a.tick ? (tick - a.tick) / (b.tick - a.tick) : 0, e = a.e(p);
      const l = a.u + (b.u - a.u) * e, r = a.u + a.w + (b.u + b.w - a.u - a.w) * e; return [l, r];
    }
  }
  const z = tick < J[0].tick ? J[0] : J[J.length - 1]; return [z.u, z.u + z.w];
}

/* ===================== 打擊音：自己合成（五套） ===================== */
function synth(ac, preset) {
  const sr = ac.sampleRate, buf = (dur, fn) => { const n = Math.ceil(dur * sr), b = ac.createBuffer(1, n, sr), d = b.getChannelData(0); let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; }; for (let i = 0; i < n; i++) d[i] = fn(i / sr, rnd); return b; };
  const env = (t, a, d) => t < a ? t / a : Math.exp(-(t - a) / d);
  const P = {
    click: { tap: t => Math.sin(2 * Math.PI * 1850 * t) * env(t, .001, .018) * .9, crit: t => (Math.sin(2 * Math.PI * 1850 * t) * .6 + Math.sin(2 * Math.PI * 2790 * t) * .45) * env(t, .001, .035), tick: t => Math.sin(2 * Math.PI * 2400 * t) * env(t, .001, .012) * .45 },
    wood: { tap: t => Math.sin(2 * Math.PI * 820 * t * (1 + .4 * Math.exp(-t * 60))) * env(t, .0015, .03), crit: t => (Math.sin(2 * Math.PI * 820 * t) + .5 * Math.sin(2 * Math.PI * 1640 * t)) * env(t, .0015, .05) * .75, tick: t => Math.sin(2 * Math.PI * 1200 * t) * env(t, .001, .015) * .4 },
    synth: { tap: t => Math.sign(Math.sin(2 * Math.PI * 660 * t)) * env(t, .002, .03) * .35, crit: t => (Math.sign(Math.sin(2 * Math.PI * 660 * t)) * .3 + Math.sign(Math.sin(2 * Math.PI * 990 * t)) * .25) * env(t, .002, .06), tick: t => Math.sign(Math.sin(2 * Math.PI * 1320 * t)) * env(t, .001, .012) * .2 },
    bell: { tap: t => (Math.sin(2 * Math.PI * 1320 * t) + .4 * Math.sin(2 * Math.PI * 3560 * t)) * env(t, .001, .09) * .6, crit: t => (Math.sin(2 * Math.PI * 1568 * t) + .5 * Math.sin(2 * Math.PI * 2349 * t) + .3 * Math.sin(2 * Math.PI * 4200 * t)) * env(t, .001, .14) * .5, tick: t => Math.sin(2 * Math.PI * 2640 * t) * env(t, .001, .03) * .3 },
    soft: { tap: (t, r) => (r() * .5 + Math.sin(2 * Math.PI * 300 * t)) * env(t, .002, .02) * .6, crit: (t, r) => (r() * .4 + Math.sin(2 * Math.PI * 450 * t)) * env(t, .002, .04) * .6, tick: (t, r) => r() * env(t, .001, .008) * .25 },
  }[preset] || null;
  if (!P) return null;
  const flick = (t, r) => { const f = 1 - Math.exp(-t * 40); return r() * env(t, .004, .05) * .55 * f + Math.sin(2 * Math.PI * (900 + 2600 * t / .12) * t) * env(t, .002, .04) * .25; };
  /* 軌跡：輕短的高音；長押結尾：略低的收尾；長押持續：0.5 秒剛好整數週期、可無縫循環的低音量嗡聲 */
  const trace = t => Math.sin(2 * Math.PI * 2600 * t) * env(t, .0008, .012) * .35, end = t => (Math.sin(2 * Math.PI * 1320 * t) * .6 + Math.sin(2 * Math.PI * 1980 * t) * .3) * env(t, .001, .03);
  const loop = t => (Math.sin(2 * Math.PI * 440 * t) * .5 + Math.sin(2 * Math.PI * 660 * t) * .25 + Math.sin(2 * Math.PI * 880 * t) * .12) * (.8 + .2 * Math.sin(2 * Math.PI * 8 * t)) * .35;
  const critFlick = (t, r) => flick(t, r) * .9 + P.crit(t, r) * .55;
  return { tap: buf(.12, P.tap), crit: buf(.2, P.crit), tick: buf(.06, P.tick), flick: buf(.14, flick), critFlick: buf(.2, critFlick), trace: buf(.05, trace), end: buf(.1, end), loop: buf(.5, loop),
    met: buf(.05, t => Math.sin(2 * Math.PI * 1000 * t) * env(t, .001, .012)), metHi: buf(.06, t => Math.sin(2 * Math.PI * 1600 * t) * env(t, .001, .016)) };
}

/* ===================== 精靈圖：音符外觀（四套主題）烘成小畫布 ===================== */
function rrect(c, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
/* rf：圓角音符（設定「音符形狀＝圓角」）時的圓角大小，佔半個高度的比例 0–1；沒給（null）就照主題原本的形狀 */
function barSprite(theme, color, h, ow, oc, rf) {
  h = Math.max(4, Math.round(h));
  const rnd = rf != null, R = k => rnd ? h / 2 * rf : h * k;   // 各主題的圓角半徑：圓角模式時全部換成同一個
  /* cap：兩端不拉伸的寬度。圓角模式只要包住圓角與內層裝飾的轉角就好（窄音符擠壓兩端時，圓角才不會被壓成橢圓） */
  const glow = theme === 'neon', pad = glow ? Math.ceil(h * .5) : Math.ceil(ow + 1), cap = Math.ceil(rnd ? Math.max(h * .4, R(0) + h * .1) : h * .62) + pad, mid = 6;
  const W = cap * 2 + mid, H = h + pad * 2, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'), x0 = pad, y0 = pad, w = W - pad * 2;
  const lite = mix(color, '#ffffff', .5), dark = mix(color, '#000000', .38);
  if (theme === 'capsule') {
    const g = c.createLinearGradient(0, y0, 0, y0 + h); g.addColorStop(0, lite); g.addColorStop(.48, color); g.addColorStop(1, dark);
    rrect(c, x0, y0, w, h, R(.5)); c.fillStyle = g; c.fill();
    if (ow > 0) { c.lineWidth = ow; c.strokeStyle = oc; rrect(c, x0 + ow / 2, y0 + ow / 2, w - ow, h - ow, rnd ? Math.max(0, R(0) - ow / 2) : (h - ow) / 2); c.stroke(); }
    const hl = rnd ? Math.max(h * .2, R(0) * .9) : h * .45;
    c.fillStyle = 'rgba(255,255,255,.55)'; rrect(c, x0 + hl, y0 + h * .2, w - hl * 2, Math.max(1, h * .14), h * .07); c.fill();
  } else if (theme === 'prism' && rnd) {   // 稜鏡＋圓角：外形改圓角矩形，裡面照樣上亮下暗、中間一條主色
    const r = R(0), path = () => rrect(c, x0, y0, w, h, r), ins = Math.max(h * .15, r * .5);
    path(); c.fillStyle = dark; c.fill();
    c.save(); path(); c.clip(); c.fillStyle = lite; c.fillRect(x0, y0, w, h / 2); c.restore();
    c.fillStyle = color; rrect(c, x0 + ins, y0 + h * .3, w - ins * 2, h * .4, Math.min(r, h * .2)); c.fill();
    if (ow > 0) { path(); c.lineWidth = ow; c.strokeStyle = oc; c.stroke(); }
  } else if (theme === 'prism') {
    const k = h * .5, yc = y0 + h / 2, x1 = x0 + w, path = () => { c.beginPath(); c.moveTo(x0, yc); c.lineTo(x0 + k, y0); c.lineTo(x1 - k, y0); c.lineTo(x1, yc); c.lineTo(x1 - k, y0 + h); c.lineTo(x0 + k, y0 + h); c.closePath(); };
    path(); c.fillStyle = dark; c.fill();
    c.beginPath(); c.moveTo(x0, yc); c.lineTo(x0 + k, y0); c.lineTo(x1 - k, y0); c.lineTo(x1, yc); c.closePath(); c.fillStyle = lite; c.fill();
    c.fillStyle = color; c.beginPath(); c.moveTo(x0 + k * .55, yc); c.lineTo(x0 + k, y0 + h * .3); c.lineTo(x1 - k, y0 + h * .3); c.lineTo(x1 - k * .55, yc); c.lineTo(x1 - k, y0 + h * .7); c.lineTo(x0 + k, y0 + h * .7); c.closePath(); c.fill();
    if (ow > 0) { path(); c.lineWidth = ow; c.strokeStyle = oc; c.lineJoin = 'round'; c.stroke(); }
  } else if (theme === 'neon') {
    rrect(c, x0, y0, w, h, R(.32)); c.fillStyle = rgba(color, .25); c.fill();
    c.shadowColor = color; c.shadowBlur = h * .55; c.lineWidth = Math.max(2, h * .16); c.strokeStyle = color; rrect(c, x0 + h * .08, y0 + h * .08, w - h * .16, h - h * .16, rnd ? Math.max(0, R(0) - h * .08) : h * .26); c.stroke();
    c.shadowBlur = 0; c.lineWidth = Math.max(1, h * .06); c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke();
    if (ow > 0) { c.lineWidth = ow * .6; c.strokeStyle = rgba(oc, .5); rrect(c, x0, y0, w, h, R(.32)); c.stroke(); }
  } else {
    rrect(c, x0, y0, w, h, R(.2)); c.fillStyle = color; c.fill();
    const fi = rnd ? Math.max(h * .2, R(0) * .8) : h * .2;
    c.fillStyle = dark; c.fillRect(x0 + fi, y0 + h * .72, w - fi * 2, h * .16);
    if (ow > 0) { c.lineWidth = ow; c.strokeStyle = oc; rrect(c, x0 + ow / 2, y0 + ow / 2, w - ow, h - ow, rnd ? Math.max(0, R(0) - ow / 2) : h * .2); c.stroke(); }
  }
  return { cv, cap, pad, mid, W, H, h };
}
function gemSprite(theme, color, d, ow, oc, rf) {
  d = Math.max(4, Math.round(d));
  const glow = theme === 'neon', pad = glow ? Math.ceil(d * .45) : Math.ceil(ow + 1), S = d + pad * 2, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'), m = S / 2, r = d / 2;
  const path = rf != null && rf > 0   // 圓角模式：菱形四個角也磨圓（從邊的中點起筆，四個角都走 arcTo）
    ? () => { const q = r * .5 * rf; c.beginPath(); c.moveTo(m + r / 2, m - r / 2); c.arcTo(m + r, m, m, m + r, q); c.arcTo(m, m + r, m - r, m, q); c.arcTo(m - r, m, m, m - r, q); c.arcTo(m, m - r, m + r, m, q); c.closePath(); }
    : () => { c.beginPath(); c.moveTo(m, m - r); c.lineTo(m + r, m); c.lineTo(m, m + r); c.lineTo(m - r, m); c.closePath(); };
  if (glow) { path(); c.fillStyle = rgba(color, .3); c.fill(); c.shadowColor = color; c.shadowBlur = d * .5; c.lineWidth = Math.max(2, d * .14); c.strokeStyle = color; c.stroke(); c.shadowBlur = 0; }
  else {
    const g = c.createLinearGradient(0, m - r, 0, m + r); g.addColorStop(0, mix(color, '#ffffff', .55)); g.addColorStop(1, mix(color, '#000000', theme === 'flat' ? .1 : .35));
    path(); c.fillStyle = theme === 'flat' ? color : g; c.fill();
    if (ow > 0) { c.lineWidth = ow; c.strokeStyle = oc; c.lineJoin = 'round'; c.stroke(); }
  }
  return { cv, S, d };
}
function arrowSprite(theme, color, w, ow, oc, dir) {
  w = Math.max(6, Math.round(w));
  const h = w * .62, pad = Math.ceil(theme === 'neon' ? w * .3 : ow + 2), S = Math.ceil(Math.max(w, h * 1.9) + pad * 2), cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d'); c.translate(S / 2, S / 2); c.rotate(dir === 'left' ? -.55 : dir === 'right' ? .55 : 0);
  const chev = (y, a) => { c.beginPath(); c.moveTo(-w / 2, y + h * .5); c.lineTo(0, y - h * .5); c.lineTo(w / 2, y + h * .5); c.lineTo(w * .3, y + h * .5); c.lineTo(0, y - h * .1); c.lineTo(-w * .3, y + h * .5); c.closePath(); c.globalAlpha = a; };
  for (const [y, a] of [[h * .45, .55], [-h * .35, 1]]) {
    chev(y, a);
    if (theme === 'neon') { c.shadowColor = color; c.shadowBlur = w * .25; c.fillStyle = rgba(color, .35); c.fill(); c.lineWidth = Math.max(1.5, w * .05); c.strokeStyle = color; c.stroke(); c.shadowBlur = 0; }
    else { c.fillStyle = theme === 'flat' ? color : mix(color, '#ffffff', .25); c.fill(); if (ow > 0) { c.lineWidth = ow * .8; c.strokeStyle = oc; c.lineJoin = 'round'; c.stroke(); } }
  }
  return { cv, S };
}
function columnSprite(color) {   // 打擊光柱：直的漸層
  const cv = document.createElement('canvas'); cv.width = 8; cv.height = 128;
  const c = cv.getContext('2d'), g = c.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, rgba(color, .85)); g.addColorStop(.35, rgba(color, .3)); g.addColorStop(1, rgba(color, 0));
  c.fillStyle = g; c.fillRect(0, 0, 8, 128); return cv;
}

/* ===================== 介面字串（在 DOM 上，js/i18n.js 會照字典翻英日） ===================== */
/* 設定視窗的分類：[鍵, 名稱, 圖示（24×24 線條圖，樣式在 templates/chartsim.html 的 .csd-cat svg）, 一句說明]。比照遊戲 LIVE 設定的分法再細分，讓每一項一眼就知道在哪一類（另外有搜尋） */
const CATS = [
  ['play', '常用', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>', '自動演奏、音符速度、時機調整、音量、判定寬鬆度'],
  ['touch', '觸控與鍵盤', '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h1m3 0h1m3 0h1m3 0h1M7 14h10"/>', '遊玩時手指與鍵盤怎麼對應到軌道'],
  ['view', '版面與背景', '<path d="M4 18a8 8 0 1 1 16 0m-8 0 4-6"/>', '版面與透視、軌道與背景'],
  ['look', '音符外觀', '<rect x="3" y="9" width="18" height="6" rx="3"/><path d="M8 5h8M8 19h8"/>', '音符素材、形狀、大小、外框與顏色'],
  ['fx', '特效與顯示', '<path d="M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6"/>', '打擊特效、判定字、連擊數與譜面資訊'],
  ['vol', '音量與音效', '<path d="M4 9v6h4l5 4V5L8 9zm12 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>', 'BGM 與打擊音音量、音色、音源'],
  ['practice', '練習', '<path d="M4 12a8 8 0 0 1 14-5l2 2m0-5v5h-5m5 3a8 8 0 0 1-14 5l-2-2m0 5v-5h5"/>', '播放速度、A-B 循環、跳小節、節拍器與趣味模式'],
  ['team', '隊伍與分數', '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19a6 6 0 0 1 12 0m0 0a4.5 4.5 0 0 1 6.5-4"/>', '隊伍綜合力與技能（算分數用）、不死模式與結算'],
  ['adv', '進階', '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>', '判定細節、倒數、全螢幕、效能、匯出與匯入設定'],
];
const OLD_TAB = { live: 'play', adv: 'view' };   // 舊版設定面板記住的分頁
const THEME_N = { capsule: '膠囊', prism: '稜鏡', neon: '霓虹', flat: '平面' };
const BG_N = { game: '遊戲預設背景', jacket: '曲繪模糊', solid: '純色', grad: '漸層', image: '自訂圖片', theme: '跟網站配色' };
const LANE_N = { solid: '實線', dashed: '虛線', glow: '發光', none: '不畫' };
const HIT_N = { game: '遊戲音效', click: '清脆', wood: '木魚', synth: '電子', bell: '鈴聲', soft: '輕柔', off: '關閉' };
const COL_N = [['tap', '一般'], ['crit', '金色'], ['flick', 'Flick'], ['slide', '長押頭尾'], ['trace', 'Trace'], ['tick', '中繼點'], ['body', '長押身體'], ['bodyCrit', '金色長押身體'],
  ['guide', 'Guide'], ['guideCrit', '金色 Guide'], ['sim', '同時押連線'], ['judge', '判定線'], ['lane', '軌道線'], ['stage', '軌道底色'], ['fx', '特效（自訂色）'], ['outline', '外框'], ['bg1', '背景色 1'], ['bg2', '背景色 2']];

export function mountChartSim(root, ctx) {
  /* ---------- 狀態 ---------- */
  let S = clean((() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } })());
  loadHudFont().then(ok => { if (ok) st.hudFont = true; });
  let bgImg = null; try { const u = localStorage.getItem(KEY_IMG); if (u) { bgImg = new Image(); bgImg.onload = () => { dirty.bg = true; }; bgImg.src = u; } } catch (e) {}
  const st = {
    slowN: 0, dprT: 0, relT: 0,
    D: null, song: null, diff: '', level: 0, title: '', custom: false, jacket: null, filler: 0, req: 0, loading: '', err: '',
    playing: false, now: -2, base: -2, perf: 0, A: null, B: null, audio: null, audioOk: false, audioCors: false, abn: '', localAudio: null,
    ac: null, master: null, hitGain: null, musGain: null, recDest: null, mes: null, sounds: null, soundKey: '',
    schedT: -1e9, hitIdx: 0, metIdx: 0, fxIdx: 0, fx: [], flash: [], comboShown: 0, pulse: 0,
    fun: { note: '', spd: 0, half: '' }, sc: null,   // fun：趣味模式（js/csfun.js，這次瀏覽才有、不存）；sc：目前譜面的原始解析結果（換趣味模式時重算用）
    pend: [], rec: null, recChunks: [], recT0: 0, raf: 0, last: 0, frames: [], drawMs: [], fps: 0, disposed: false, dragging: null,
  };
  const dirty = { bg: true, sprites: true, size: true };
  let W = 0, H = 0, dpr = 1, G = null;   // G＝每次尺寸／設定改變時重算的版面數字
  const saveSoon = (() => { let t = 0; return () => { clearTimeout(t); t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(st.autoBack ? Object.assign({}, S, { auto: false }) : S)); } catch (e) {} }, 250); }; })();   // 結算按「看自動演奏」時 AUTO 只是暫時開的（st.autoBack）：這段時間存檔不把它存進去

  /* ---------- DOM ---------- */
  root.innerHTML = '';
  const wrap = mk('div', 'cs'); wrap.setAttribute('data-nogl', '');   // 站上的名詞問號（js/gloss.js）不要插進模擬器
  wrap.innerHTML =
    '<div class="mk-card cs-pick">' +
      '<div class="cs-pick-row"><input class="mk-in cs-q" type="search" enterkeyhint="search" placeholder="搜尋曲名（中文、日文、編號或 29+）" aria-label="搜尋曲名">' +
      '<button type="button" class="mk-btn p cs-cover" aria-haspopup="dialog">看封面選</button>' +
      '<button type="button" class="mk-btn cs-pmore" aria-expanded="false">更多</button>' +
      '<div class="cs-pext"><button type="button" class="mk-btn cs-bylv" aria-haspopup="dialog">依難度選</button>' +
      '<label class="mk-btn cs-file">上傳 SUS<input type="file" accept=".sus,.txt,text/plain" hidden></label>' +
      '<label class="mk-btn cs-afile">自己的音檔<input type="file" accept="audio/*" hidden></label>' +
      '<button type="button" class="mk-btn cs-demo">範例譜面</button></div></div>' +
      '<div class="mk-results cs-results" hidden></div>' +
      '<div class="cs-diffs mk-chips"></div>' +
      '<div class="cs-info"></div>' +
    '</div>' +
    '<div class="cs-body">' +
      '<div class="cs-stagecol">' +
        '<div class="cs-stage" tabindex="0" aria-label="譜面模擬畫面（空白鍵播放／暫停）">' +
          '<canvas class="cs-cv"></canvas>' +
          '<button type="button" class="cs-big" aria-label="播放">' + IC.play + '</button>' +
          '<div class="cs-msg" aria-live="polite"></div>' +
          '<div class="cs-recdot" hidden><i></i><span>REC</span> <b>0:00</b></div>' +
          '<div class="cs-bar">' +
            '<canvas class="cs-seek" aria-label="進度條（可拖曳）"></canvas>' +
            '<div class="cs-ctl">' +
              '<button type="button" class="cs-ib" data-a="prevm" aria-label="上一小節" title="上一小節（,）">' + IC.prev + '</button>' +
              '<button type="button" class="cs-ib cs-play" data-a="play" aria-label="播放" title="播放／暫停（空白鍵）">' + IC.play + '</button>' +
              '<button type="button" class="cs-ib" data-a="nextm" aria-label="下一小節" title="下一小節（.）">' + IC.next + '</button>' +
              '<span class="cs-time">0:00 / 0:00</span>' +
              '<select class="cs-rate mk-in" aria-label="播放速度">' + SPEEDS.map(v => '<option value="' + v + '">' + v + '×</option>').join('') + '</select>' +
              '<button type="button" class="cs-tb cs-tg" data-a="auto" title="自動演奏（P）">AUTO</button>' +
              '<span class="cs-sp"></span>' +
              '<button type="button" class="cs-tb cs-setb" aria-haspopup="dialog" aria-label="設定" title="模擬器設定（O）">' + IC.gear + '<span>設定</span></button>' +
              '<button type="button" class="cs-tb cs-cmore" data-a="more" aria-expanded="false">更多</button>' +
              '<button type="button" class="cs-ib" data-a="full" aria-label="全螢幕" title="全螢幕（F）">' + IC.full + '</button>' +
            '</div>' +
            '<div class="cs-ctl cs-ctl2" hidden>' +
              '<button type="button" class="cs-ib" data-a="start" aria-label="回到開頭" title="回到開頭（Home）">' + IC.start + '</button>' +
              '<form class="cs-goto"><label><span>小節</span><input class="mk-in" type="number" inputmode="numeric" min="1" placeholder="小節" aria-label="跳到第幾小節"></label><button type="submit" class="cs-ib cs-go" aria-label="前往">GO</button></form>' +
              '<button type="button" class="cs-tb" data-a="A" title="設定 A 點（[）">A</button><button type="button" class="cs-tb" data-a="B" title="設定 B 點（]）">B</button>' +
              '<button type="button" class="cs-ib cs-tg" data-a="loop" aria-label="A-B 循環" title="A-B 循環（L）">' + IC.loop + '</button>' +
              '<button type="button" class="cs-ib" data-a="shot" aria-label="截圖 PNG" title="截圖 PNG（S）">' + IC.shot + '</button>' +
              '<button type="button" class="cs-ib cs-recb" data-a="rec" aria-label="錄影" title="錄影（R）">' + IC.rec + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="cs-keys">快捷鍵：空白 播放／暫停 · ← → 前後 2 秒（Shift 一小節） · , . 逐小節 · [ ] 設 A／B · L 循環 · 1–8 速度 · P 自動演奏 · M 鏡像 · F 全螢幕 · O 設定 · S 截圖 · R 錄影。手機：點畫面播放／暫停、左右拖曳快轉。</div>' +
      '</div>' +
    '</div>';
  root.appendChild(wrap);
  let stageRef = null; const $ = s => wrap.querySelector(s) || (stageRef && stageRef.querySelector(s));   // 全螢幕時畫面（.cs-stage）搬到 body 下的遊玩層，兩邊都找
  /* 上層畫布不用 desynchronized（低延遲）：Android（含 App／TWA）與 ChromeOS 的 Chrome 會改成單一緩衝直接上螢幕，
     這張又是透明的、每格先 clearRect 再畫音符 —— 畫到一半的那一刻就被顯示出來（音符、特效一閃一閃，控制列淡入淡出時整張忽明忽暗）。Android 平板預設「電腦版網站」時 UA 是 Linux 不含 Android，用「Linux＋觸控」一併認出來。其他平台照舊 */
  const cv = $('.cs-cv'), g2 = cv.getContext('2d', { desynchronized: !(/Android|CrOS/.test(navigator.userAgent) || /Linux/.test(navigator.userAgent) && navigator.maxTouchPoints > 0) }), stage = stageRef = $('.cs-stage'), seek = $('.cs-seek'), sk = seek.getContext('2d');
  /* 背景＋軌道＋判定線畫在畫布底下另一張 canvas（.cs-bgc），只在版面或設定變了才重畫；每格只清空上層再畫音符與特效（錄影時才把背景一起畫進上層） */
  const bgc = mk('canvas', 'cs-bgc'), bgx = bgc.getContext('2d', { alpha: false }); bgc.setAttribute('aria-hidden', 'true'); cv.before(bgc);
  const msg = $('.cs-msg'), big = $('.cs-big'), timeEl = $('.cs-time'), rateSel = $('.cs-rate'), recDot = $('.cs-recdot'), recB = recDot.querySelector('b');

  /* ---------- 選曲 ---------- */
  const qIn = $('.cs-q'), resEl = $('.cs-results');
  /* 官方等級（含「+」，日服 v7.2.0 新制；js/offlv.js，跟歌曲清單共用 sekai-olv）：難度鈕顯示 29+；搜尋打「29+」找官方等級 29+ 的譜面 */
  let OL = null, olOn = false; try { olOn = localStorage.getItem('sekai-olv') === '1'; } catch (e) {}
  const olLoad = () => OL ? Promise.resolve(OL) : import(new URL('/js/offlv.js?v=b3373d08e9', location.origin).href).then(m => m.load().then(() => (OL = m)));
  const lvTxt = (s, d) => olOn && OL ? OL.get(s.id, d, s.lv[d]) : s.lv[d];
  if (olOn) olLoad().then(() => { renderDiffs(); if (st.song) { st.level = lvTxt(st.song, st.diff); renderInfo(); dirty.bg = true; } }).catch(() => {});
  const search = q => {
    q = String(q || '').trim().toLowerCase(); if (!q) return [];
    if (OL && OL.isQuery(q)) { const k = OL.parse(q); return (ctx.songs() || []).filter(s => DIFFS.some(d => s.lv && s.lv[d] != null && OL.key(OL.get(s.id, d, s.lv[d])) === k)).slice(0, 30); }
    if (/^(?:lv\.?\s*)?\d{1,2}\s*[+＋]$/i.test(q)) { olLoad().then(() => qIn.dispatchEvent(new Event('input'))).catch(() => {}); return []; }
    const qq = SS && SS.query(q);
    return (ctx.songs() || []).filter(s => { const jp = ctx.jpTitle(s.id) || ''; return String(s.id) === q || (s.title + '\n' + jp).toLowerCase().includes(q) || (qq && SS.match(SS.prep(s.id, s.title + ' ' + jp), qq)); }).slice(0, 12);
  };
  /* 別名、譯名、羅馬拼音與繁簡（js/songsearch.js，全站共用）：第一次打字才載，載到再搜一次 */
  let SS = null, ssP = null;
  const ssLoad = () => ssP || (ssP = import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href).then(m => m.ready().then(() => { SS = m; })).catch(() => {}).then(() => { if (qIn.value) qIn.dispatchEvent(new Event('input')); }));
  qIn.addEventListener('input', () => {
    if (qIn.value) ssLoad();
    const list = search(qIn.value), none = !list.length && qIn.value.trim() && SS && (ctx.songs() || []).length;
    resEl.hidden = !list.length && !none; resEl.innerHTML = '';
    if (none) { const n = mk('p', 'cs-none'); n.setAttribute('role', 'status'); n.textContent = '找不到這首歌，換個關鍵字或看封面選。'; resEl.appendChild(n); }
    for (const s of list) {
      const b = mk('button'); b.type = 'button';
      const jp = ctx.jpTitle(s.id), img = s.jkt ? ctx.asset + '/music/jacket/' + s.jkt + '/' + s.jkt + '.webp' : '';
      b.innerHTML = '<img alt="" loading="lazy" referrerpolicy="no-referrer"><span style="min-width:0"><span class="t" translate="no"></span><span class="s" translate="no"></span></span>';
      if (img) b.querySelector('img').src = img; else b.querySelector('img').remove();
      b.querySelector('.t').textContent = s.title; b.querySelector('.s').textContent = (jp && jp !== s.title ? jp + ' · ' : '') + '#' + s.id + (OL && OL.isQuery(qIn.value) ? ' · ' + DIFFS.filter(d => s.lv && s.lv[d] != null && OL.key(OL.get(s.id, d, s.lv[d])) === OL.parse(qIn.value)).map(d => d.toUpperCase() + ' ' + OL.get(s.id, d, s.lv[d])).join(' / ') : '');
      b.addEventListener('click', () => { qIn.value = ''; resEl.hidden = true; loadSong(s, st.diff || 'master', true); });
      resEl.appendChild(b);
    }
  });
  $('.cs-pmore').addEventListener('click', e => { const on = $('.cs-pick').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(on)); });
  $('.cs-cover').addEventListener('click', () => ctx.pickSong((s, d) => loadSong(s, d || st.diff || 'master', true)));
  /* 依難度選：同一個封面選歌視窗，一打開就是「目前難度（沒選過用 MASTER）高→低」的排序（EXPERT／MASTER／APPEND） */
  $('.cs-bylv').addEventListener('click', () => ctx.pickSong((s, d) => loadSong(s, d || st.diff || 'master', true), { sort: 'd' + Math.max(3, DIFFS.indexOf(st.diff || 'master')) }));
  $('.cs-demo').addEventListener('click', () => { loadText(DEMO, { title: 'DEMO', diff: 'master' }); toStage(); });
  $('.cs-file input').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; const rd = new FileReader(); rd.onload = () => loadText(String(rd.result), { title: f.name.replace(/\.\w+$/, '') }); rd.readAsText(f); });
  $('.cs-afile input').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (st.localAudio) URL.revokeObjectURL(st.localAudio);
    st.localAudio = URL.createObjectURL(f); st.filler = 0; setAudio([st.localAudio], true); ctx.toast(F('已載入音檔「{0}」：譜面 0 秒對音檔 0 秒，可用延遲校正微調', f.name));
  });
  const diffsEl = $('.cs-diffs'), infoEl = $('.cs-info');
  function renderDiffs() {
    diffsEl.innerHTML = '';
    const s = st.song; if (!s) return;
    for (const d of DIFFS) {
      const lv = s.lv && s.lv[d]; if (lv == null) continue;
      const b = mk('button', 'mk-chip cs-diff' + (d === st.diff ? ' on' : '')); b.type = 'button'; b.style.setProperty('--dc', DIFF_COL[d]);
      b.innerHTML = '<b>' + d.toUpperCase() + '</b> <small>Lv.' + lvTxt(s, d) + '</small>'; b.addEventListener('click', () => loadSong(s, d, true)); diffsEl.appendChild(b);
    }
  }
  /* 官方等級（含 +，日服 v7.2.0 新制）：設定 → 特效與顯示 的開關 */
  function olSet(on) { olOn = on; try { localStorage.setItem('sekai-olv', on ? '1' : '0'); } catch (e) {} (on ? olLoad() : Promise.resolve()).then(() => { renderDiffs(); if (st.song) { st.level = lvTxt(st.song, st.diff); renderInfo(); dirty.bg = true; } }).catch(() => {}); }
  function renderInfo() {
    const D = st.D;
    if (!D) { infoEl.textContent = st.loading || st.err || '選一首歌與難度（或上傳 SUS、看範例譜面）就能開始播放。'; return; }
    const bpms = [...new Set(D.sc.bpms.map(b => b.bpm))], hsN = Object.values(D.T.groups).reduce((a, E) => a + E.length, 0);
    const official = st.song?.nt?.[st.diff];
    const count = official > 0 ? 'MAX COMBO ' + official + (official !== D.total ? ' (SUS ' + D.total + ')' : '') : 'Notes ' + D.total;
    const parts = [st.title, (st.diff ? st.diff.toUpperCase() : 'CUSTOM') + (st.level ? ' ' + st.level : ''), count, 'BPM ' + (bpms.length > 1 ? Math.min(...bpms) + '–' + Math.max(...bpms) : bpms[0]),
      D.sc.measures.length + ' bars', fmt(D.last)];
    if (hsN) parts.push('Hi-speed ×' + hsN);
    infoEl.innerHTML = ''; const b = mk('b'); b.setAttribute('translate', 'no'); b.textContent = parts.shift(); infoEl.appendChild(b);
    infoEl.appendChild(document.createTextNode(' · ' + parts.join(' · ')));
    if (st.fun.note || st.fun.spd || st.fun.half) { infoEl.appendChild(document.createTextNode(' · ')); const f = mk('span'); f.textContent = '趣味模式'; infoEl.appendChild(f); }   // 自己一個文字節點，英日才翻得到
    const a = mk('span', 'cs-astate'); a.textContent = st.audio ? (st.audioOk ? '音源已就緒' : '音源載入中…') : (st.loading ? '' : '沒有音源：用譜面時鐘播放（可開節拍器）'); infoEl.appendChild(a);
  }

  /* 選好歌、譜面到了：舞台（含控制列）沒有整個在畫面內就捲到頁首下方 */
  function toStage() {
    if (shell || st.disposed) return;
    const r = stage.getBoundingClientRect(), dk = document.querySelector('.dock'), bot = dk && dk.getClientRects().length ? dk.getBoundingClientRect().top : innerHeight;
    const hh = ctx.topH();
    if (r.top >= hh && r.bottom <= bot) return;
    st.scrolled = true; try { window.scrollTo({ top: scrollY + r.top - hh - 8, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, scrollY + r.top - hh - 8); }
  }
  async function loadSong(song, diff, user) {
    const avail = DIFFS.filter(d => song.lv && song.lv[d] != null);
    if (!avail.length) { ctx.toast('這首沒有難度資料'); return; }
    if (!avail.includes(diff)) diff = avail.includes('master') ? 'master' : avail[avail.length - 1];
    const my = ++st.req, prev = { song: st.song, diff: st.diff, level: st.level, title: st.title, custom: st.custom, filler: st.filler, fillerOff: st.fillerOff }; pause();
    /* 載入失敗：畫面上還是原本那張譜跟音樂，所以曲名、難度、網址都退回原本那首（不然會是新曲名配舊譜面），並跳提示。
       原本就沒有譜面（第一首就失敗）：留著新選的這首與難度鈕，錯誤直接寫在畫面上，可以馬上換別的難度 */
    const fail = msg => { const p = st.D && prev; Object.assign(st, p, { loading: '', err: msg }); renderDiffs(); renderInfo(); updateCtl(); if (p) { if (msg) ctx.toast(msg); ctx.onSong(p.song ? p.song.id : 0, p.song ? p.diff : ''); } };
    Object.assign(st, { song, diff, level: lvTxt(song, diff), title: song.title, custom: false, loading: '讀取譜面中…', err: '' });
    renderDiffs(); renderInfo(); ctx.onSong(song.id, diff);
    const pad = String(song.id).padStart(4, '0'), urls = ctx.cands(ctx.asset + '/music/music_score/' + pad + '_01/' + diff + '.txt');
    let text = '';
    for (const u of urls) { try { const r = await fetch(u, { referrerPolicy: 'no-referrer' }); if (r.ok) { const t = await r.text(); if (/^\s*#\d{3}\w{2,3}\s*:/m.test(t)) { text = t; break; } } } catch (e) {} }   // 有的鏡像找不到檔也回 200（一頁 HTML）：不像 SUS 就換下一個來源
    if (my !== st.req) return;
    if (!text) { fail(F('抓不到這首的「{0}」譜面檔，可能還沒上素材鏡像。', diff.toUpperCase())); return; }
    let filler = 0; try { filler = await ctx.filler(song.id); } catch (e) {}
    if (my !== st.req) return;
    st.fillerOff = filler || 0; st.filler = st.localAudio ? 0 : st.fillerOff;   // 自己上傳的音檔一律「譜面 0 秒＝音檔 0 秒」，換難度也不套官方留白；官方留白另外記著，換回官方音源時用
    if (!setChart(text)) { fail(''); return; }
    st.loading = ''; renderInfo(); if (user) toStage();
    const abn = ctx.songAbn(song);
    if (abn && !filler && !st.localAudio) ctx.toast('抓不到音檔開頭的留白秒數，音樂可能對不上譜面（重新整理再試）');   // 官方音檔的留白沒有 0 秒的：拿到 0 就是 musics.json 沒抓到
    if (abn && !st.localAudio) setAudio(ctx.cands(ctx.asset + '/music/long/' + abn + '/' + abn + '.mp3'));
    else if (!st.localAudio) setAudio(null);
    loadJacket(song);
  }
  function loadText(text, opt) {
    const sc = readSus(text); if (!sc) return;   // 先確定讀得懂再動目前的狀態：壞檔不該把原本那首的曲名、難度、留白洗掉，也不該取消正在載的歌
    st.req++; pause();
    Object.assign(st, { song: null, diff: opt.diff || '', level: 0, title: opt.title || 'SUS', custom: true, err: '', loading: '', jacket: null, filler: 0, fillerOff: 0 });
    renderDiffs(); setChart(text, sc);
    if (!st.localAudio) setAudio(null);
    dirty.bg = true; renderInfo(); ctx.onSong(0, '');
  }
  function readSus(text) {
    let sc; try { sc = parseSus(text); } catch (e) { ctx.toast('譜面檔讀不懂'); return null; }
    if (!sc.taps.length && !sc.slides.length) { ctx.toast('這個檔裡沒有音符'); return null; }
    return sc;
  }
  function setChart(text, sc) {
    sc = sc || readSus(text); if (!sc) return false;
    st.sc = sc; st.D = prepare(sc, funFx()); st.A = st.B = null;
    seekTo(startTime()); renderInfo(); updateCtl(); return true;
  }
  function loadJacket(song) {
    const abn = song.jkt || ('jacket_s_' + String(song.id).padStart(3, '0')), my = st.req;
    const tryU = list => { const u = list.shift(); if (!u) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.onload = () => { if (my === st.req) { st.jacket = im; dirty.bg = true; } }; im.onerror = () => tryU(list); im.src = u; };
    tryU(ctx.cands(ctx.asset + '/music/jacket/' + abn + '/' + abn + '.png'));
  }

  /* ---------- 音源 ---------- */
  function setAudio(cands, local) {
    waFree();   // 換歌：放掉上一首解碼好的音檔
    if (st.audio) { try { st.audio.pause(); st.audio.removeAttribute('src'); st.audio.load(); } catch (e) {} }
    st.audio = null; st.audioOk = false; st.audioCors = false; st.mes = null;
    if (!cands || !cands.length) { renderInfo(); return; }
    const a = new Audio(); a.preload = 'auto'; a.crossOrigin = 'anonymous'; try { a.referrerPolicy = 'no-referrer'; } catch (e) {}
    a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true;
    const list = cands.slice(); let cors = true;
    const next = () => {
      const u = list.shift();
      if (!u) { if (cors && !local) { cors = false; list.push(...cands); a.removeAttribute('crossorigin'); return next(); } st.audio = null; renderInfo(); ctx.toast('音源載入失敗：改用譜面時鐘播放'); return; }
      a.src = u; a.load();
    };
    a.addEventListener('error', () => { if (st.audio === a && a.error && a.error.code !== 1) next(); });
    a.addEventListener('canplay', () => {
      if (st.audio !== a) return; const first = !st.audioOk; st.audioOk = true; st.audioCors = cors;
      if (first) { renderInfo(); a.playbackRate = S.rate; if (st.game || !S.auto) waLoad();   // 遊玩模式（沒開自動演奏）：選好歌就先在背景下載＋解碼，按開始時不用再等「準備音源中」
        if (st.playing) { const pos = audioNow() + st.filler; if (pos >= 0) { try { a.currentTime = pos; } catch (e) {} st.aHold = a.currentTime; a.play().catch(() => {}); st.audioWait = false; } else st.audioWait = true; } }
    });
    a.addEventListener('ended', () => { if (st.audio !== a) return; const show = st.playing && S.auto && !st.game && S.showRes && st.now > st.D.last; pause(); if (show) autoRes(); });
    a.volume = S.musVol / 100; a.playbackRate = S.rate;
    st.audio = a; next(); renderInfo();
  }
  const audioMode = () => !!(st.audio && st.audioOk);
  /* ---------- 遊玩用的 WebAudio 音樂（單一時鐘） ----------
     進遊玩時把音檔 fetch＋decodeAudioData 成 AudioBuffer，用 AudioBufferSourceNode 播；遊戲時間＝音樂在 AudioContext 上的位置，
     再用 getOutputTimestamp（舊瀏覽器用 currentTime − 輸出延遲）換成 performance.now，所以畫面、判定、打擊音、音樂全在同一個時鐘上。
     解碼失敗、不是 1 倍速（練習變速）或沒有 CORS 的音源就照舊用 <audio>。離開遊玩就放掉 AudioBuffer（約 40MB／2 分鐘）。 */
  function waLoad() {
    const a = st.audio; if (!a || !st.audioOk || S.rate !== 1 || !st.audioCors || !window.fetch) return;
    const url = a.currentSrc || a.src, ac = ensureAC(); if (!url || !ac || (st.wa && st.wa.url === url)) return;
    const w = st.wa = { url, buf: undefined };
    w.p = fetch(url, { referrerPolicy: 'no-referrer' }).then(r => r.ok ? r.arrayBuffer() : null)
      .then(ab => ab ? new Promise((res, rej) => { const p = ac.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }) : null)
      .catch(() => null).then(b => { w.buf = b || null;
        /* 遊玩已經用 <audio> 開始了（音檔晚到、倒數關掉）：解碼好就當場換成 WebAudio，後面都在同一個時鐘上，不用一直追 <audio> */
        if (b && st.wa === w && st.game && st.playing && !st.ws && S.rate === 1 && audioMode()) { try { st.audio.pause(); } catch (e) {} waStart(1); resetSched(); } });
  }
  function waStart(cont) {
    st.wLin = false; st.wD0 = 0;   // cont：播放中途換手，從 0.06 秒後的位置接著播，時鐘不停頓
    const ac = ensureAC(), b = st.wa.buf; waStop();
    if (!st.waG) { st.waG = ac.createGain(); st.waG.connect(st.master); }
    st.waG.gain.value = S.musVol / 100;
    const pos = audioNow() + st.filler, src = ac.createBufferSource(); src.buffer = b; src.connect(st.waG);
    const when = ac.currentTime + .06 + Math.max(0, -pos), off = Math.max(0, pos) + (cont && pos > 0 ? .06 : 0);
    try { src.start(when, Math.min(off, b.duration)); } catch (e) {}
    st.ws = { src, when, off }; st.wD = null; st.wOT = false;
  }
  function waStop() { const w = st.ws; st.ws = null; if (w) { try { w.src.stop(); } catch (e) {} try { w.src.disconnect(); } catch (e) {} } }
  function waFree() { waStop(); st.wa = null; st.waWait = false; }
  /* AudioContext 時間 − performance.now 秒（「這個 ctx 時間被聽到的那一刻」），平滑後用 */
  function waD() {
    const ac = st.ac; let d = null;
    try { const o = ac.getOutputTimestamp && ac.getOutputTimestamp(); if (o && o.performanceTime > 0 && o.contextTime > 0) d = o.contextTime - o.performanceTime / 1000; } catch (e) {}
    if (d == null) { if (st.wOT && st.wD != null) return st.wD; d = ac.currentTime - performance.now() / 1000 - (ac.outputLatency || ac.baseLatency || 0); }   // 有過 getOutputTimestamp 就沿用上一個值，不跟粗估的混
    else if (!st.wOT) { st.wOT = true; st.wD = null; }
    const pn = performance.now(); st.wD0 = st.wD0 || pn; const a = st.wDt ? 1 - Math.exp(-(pn - st.wDt) / (pn - st.wD0 < 1500 ? 158 : 1500)) : 1; st.wDt = pn;   // 前 1.5 秒快速收斂，之後改 1.5 秒時間常數（實際偏移幾乎不變，抖動才是雜訊）   // 平滑照經過的時間（約 0.16 秒時間常數），不照格數：120Hz 的 iPad Pro 跟 60Hz 一樣快收斂
    st.wD = st.wD == null || Math.abs(d - st.wD) > .08 ? d : st.wD + (d - st.wD) * Math.min(1, a);
    return st.wD;
  }
  /* iPhone／iPad：倒數 3 秒後才 play() 會被擋（不在使用者手勢裡）。開始、繼續、重來的那一下先在手勢裡 play()＋pause() 解鎖、喚醒 AudioContext */
  function unlockAudio() {
    ensureAC();
    const a = st.audio; if (!a || !st.audioOk || !a.paused) return;
    try { const p = a.play(); a.pause(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  }

  /* ---------- WebAudio：打擊音、節拍器、錄影的混音 ---------- */
  function ensureAC() {
    if (st.ac) { if (st.ac.state !== 'running' && st.ac.state !== 'closed') st.ac.resume().catch(() => {}); return st.ac; }   // iOS 來電、鎖屏後是 interrupted，一樣要叫醒
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const ac = st.ac = new AC({ latencyHint: 'interactive' });
    st.master = ac.createGain(); st.master.connect(ac.destination);
    st.comp = ac.createDynamicsCompressor(); try { st.comp.threshold.value = -12; st.comp.knee.value = 10; st.comp.ratio.value = 8; st.comp.attack.value = .002; st.comp.release.value = .08; } catch (e) {}
    st.comp.connect(st.master);   // 多顆同時響時壓一下，不爆音
    st.hitGain = ac.createGain(); st.hitGain.connect(st.comp);
    applyVol(); return ac;
  }
  function applyVol() {
    if (st.hitGain) st.hitGain.gain.value = S.hitVol / 100;
    if (st.musGain) st.musGain.gain.value = S.musVol / 100;
    if (st.waG) st.waG.gain.value = S.musVol / 100;
    if (st.audio && !st.mes) st.audio.volume = S.musVol / 100;
  }
  /* 遊戲音效（音色＝遊戲音效）：live/tap_se/custom01 的 mp3，播放時從解包站讀、解碼後蓋掉合成音；還沒載到或載不到的用「清脆」合成音頂著。
     一般音符照判定分 Perfect／Great／Good 三種聲音；金色、Flick、金 Flick、中繼點、Trace（金色各一）、長押持續音（金色一）各自一個檔 */
  const GSE = { tap: 'perfect', great: 'great', good: 'good', crit: 'critical', flick: 'flick', critFlick: 'flick_critical', tick: 'connect', tickC: 'connect_critical', trace: 'trace', traceC: 'trace_critical', end: 'perfect', loop: 'long', loopC: 'long_critical' };
  function gameSe(ac, set) {
    for (const k in GSE) {
      const path = ctx.asset + '/live/tap_se/custom01/se_live_' + GSE[k] + '.mp3', list = ctx.cands ? ctx.cands(path) : [path];
      const tryU = () => { const u = list.shift(); if (!u) return; fetch(u, { mode: 'cors', referrerPolicy: 'no-referrer' }).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).then(buf => { if (st.sounds === set) set[k] = buf; }).catch(tryU); };
      tryU();
    }
  }
  function sounds() {
    const ac = st.ac; if (!ac) return null;
    if (st.soundKey !== S.hit) { st.soundKey = S.hit; st.sounds = synth(ac, S.hit === 'off' || S.hit === 'game' ? 'click' : S.hit); if (S.hit === 'game') gameSe(ac, st.sounds); }
    return st.sounds;
  }
  const sndOf = (s, k) => s[k] || s[k === 'tickC' ? 'tick' : k === 'traceC' ? 'trace' : k === 'loopC' ? 'loop' : 'tap'];   // 合成音沒有的種類退回基本款
  function blip(buf, when, vol) {
    const ac = st.ac; if (!ac || !buf) return;
    const s = ac.createBufferSource(); s.buffer = buf;
    const g = ac.createGain(); g.gain.value = vol; s.connect(g); g.connect(st.hitGain);
    try { s.start(Math.max(ac.currentTime, when)); } catch (e) {}
    return s;
  }
  /* 音訊時間（還沒扣延遲校正的譜面時間）：打擊音照這個排，跟音樂在同一個時鐘上 */
  const offS = () => S.offset / 1000 * S.rate;   // 延遲校正（譜面秒）：校正的是實際延遲（毫秒），變速時譜面每實際秒走 rate 秒，要乘上倍率
  const audioNow = () => st.now + offS();
  /* 輸出延遲（秒）：AudioContext 的 outputLatency／getOutputTimestamp 換算（聲音排進去到真的從喇叭出來）；拿不到就用 baseLatency */
  function outLat() {
    const ac = st.ac; if (!ac) return 0;
    let L = ac.outputLatency || 0;
    try { const o = ac.getOutputTimestamp && ac.getOutputTimestamp(); if (o && o.contextTime > 0) { const d = ac.currentTime - o.contextTime; if (d > 0 && d < .3) L = Math.max(L, d); } } catch (e) {}
    if (!L) L = ac.baseLatency || 0;
    return clamp(L, 0, .3);
  }
  function schedule() {
    const D = st.D, ac = st.ac; if (!D || !ac || !st.playing || st.hold) return;   // 音檔還在跳位置、緩衝：先不排（索引也不動），不然打擊音會比音樂先響
    const P = st.pend, cT = ac.currentTime; let n = 0; for (let i = 0; i < P.length; i += 2) if (P[i + 1] > cT) { P[n++] = P[i]; P[n++] = P[i + 1]; } P.length = n;
    /* 預排範圍要再加上輸出延遲（藍牙可到 0.3 秒）：只看 120ms 的話，扣掉延遲後的時間已經過了，聲音會被擠到「現在」才響（偏晚） */
    const snd = sounds(), aNow = audioNow(), lat = outLat(), ahead = (.12 + lat) * S.rate, horizon = aNow + ahead, rate = S.rate;
    /* 時鐘是「聽到的位置」。音樂在 AudioContext 上（遊玩）：直接排在同一個樣本時間。錄過影之後 <audio> 也接進了 AudioContext（st.mes），
       音樂跟打擊音同一段輸出延遲，不能再扣。其餘（<audio> 直接出聲）：用平滑過的「ctx 時間 − performance 時間」換算這一格（st.perf）聽到的 ctx 時間，
       不用排程當下才讀、又一格一格跳的 ac.currentTime */
    const ws = st.ws, d = ws || st.mes ? 0 : waD(), at = ws ? (t => ws.when + (t + st.filler - ws.off)) : st.mes ? (t => cT + (t - aNow) / rate) : (t => d + st.perf / 1000 + (t - aNow) / rate);
    const on = ws || ac.state === 'running';   // AudioContext 沒在跑（被系統中斷）：不排，免得恢復時一口氣全響
    const bl = (b, t, v) => { if (on) { const w = at(t), s = blip(b, w, v); if (s) P.push(s, w); } };
    if (S.auto && S.hit !== 'off' && snd) {
      let lastT = -1, lastK = '';
      while (st.hitIdx < D.hits.length && D.hits[st.hitIdx].t <= horizon) {
        const h = D.hits[st.hitIdx++]; if (h.t < aNow - .03) continue;
        const k = h.k === 'flick' ? (h.c ? 'critFlick' : 'flick') : h.k === 'tick' ? (h.c ? 'tickC' : 'tick') : h.k === 'trace' ? (h.c ? 'traceC' : 'trace') : h.c ? 'crit' : h.k === 'end' ? 'end' : 'tap';   // 自動演奏跟遊玩同一套音色
        if ((k === 'tick' || k === 'tickC') && !S.tickSnd) continue; if ((k === 'flick' || k === 'critFlick') && !S.flickSnd) continue;
        if (Math.abs(h.t - lastT) < .002 && lastK === k) continue; lastT = h.t; lastK = k;
        bl(sndOf(snd, k), h.t, h.k === 'trace' && S.hit !== 'game' ? .55 : 1);
      }
    } else st.hitIdx = bs(D.hits, horizon, h => h.t);
    if (S.metro) {
      while (st.metIdx < D.lines.length && D.lines[st.metIdx].t <= horizon) { const l = D.lines[st.metIdx++]; if (l.t < aNow - .03) continue; bl(l.bar ? snd.metHi : snd.met, l.t, S.metVol / 100); }
    } else st.metIdx = bs(D.lines, horizon, l => l.t);
  }
  /* 已經排進去、還沒響的打擊音／節拍器取消掉（只管 schedule() 排的，校正工具的拍子不動）：暫停、跳位置、循環、變速後不會再響一次舊位置的音 */
  function cutPend() { const P = st.pend, ac = st.ac; for (let i = 0; i < P.length; i += 2) if (P[i + 1] > ac.currentTime) try { P[i].stop(); } catch (e) {} P.length = 0; }
  function resetSched() { cutPend(); const D = st.D; if (!D) return; const a = audioNow(); st.hitIdx = bs(D.hits, a - 1e-4, h => h.t); st.metIdx = bs(D.lines, a - 1e-4, l => l.t); st.fxIdx = bs(D.hits, st.now - 1e-4, h => h.t); st.fx.length = 0; st.flash.length = 0; }

  /* ---------- 時鐘與播放 ---------- */
  const startTime = () => { const D = st.D; if (!D) return 0; const first = D.notes.length ? D.notes[0].t : 0; return Math.min(first - 1.5, -leadTime()); };   // 音檔開頭之前（極少見）由時鐘先走，到 0 秒再開音樂
  const endTime = () => { const D = st.D; if (!D) return 0; const ad = st.audio && isFinite(st.audio.duration) ? st.audio.duration - st.filler : 0; return Math.max(D.last + 2, ad > 0 ? Math.min(ad, D.last + 8) : 0); };
  const leadTime = () => { const v = st.fun.spd || S.speed; return v > 12 ? .35 * 12 / v : 0.35 + 3.65 * Math.pow((12 - v) / 11, 1.31); };   // 落下時間（秒）：速度 1→4 秒、12→0.35 秒，曲線同 pjsekai 引擎
  function play() {
    if (!st.D) { ctx.toast('先選一首歌'); return; }
    if (!S.auto && !st.game) { startGame(); return; }   // 關掉 AUTO：進遊玩模式（js/csplay.js）
    ensureAC(); ctx.onPlay();
    if (st.now >= endTime() - .05) seekTo(startTime());
    st.playing = true; clkReset(st.now);
    if (st.game && !st.wa && S.rate === 1) waLoad();   // 進遊玩時音檔還沒能播（慢網路先按了開始）：startGame 那次 waLoad 沒做事，這裡補，不然整局都退回 <audio> 時鐘（要一直追、會抖）
    if ((st.game || st.rec) && st.wa && S.rate === 1) {   // 遊玩或錄影（1 倍速）：音樂改用解碼好的 AudioBuffer 在 AudioContext 上播，時鐘跟打擊音同一個
      if (st.wa.buf === undefined) {   // 還在解碼：等它好了再開始（倒數通常已經蓋過這段時間）
        st.playing = false;
        if (!st.waWait) { st.waWait = true; if (!shell) ctx.toast('準備音源中…');   /* 外殼裡網站的 toast 被藏起來：等待中的提示改由 js/csplay.js 在遊玩層裡顯示 */ st.wa.p.then(() => { if (st.waWait && st.game && !st.playing) { st.waWait = false; play(); } }); }
        updateCtl(); return;
      }
      if (st.wa.buf) { if (st.audio) try { st.audio.pause(); } catch (e) {} waStart(); resetSched(); updateCtl(); return; }
    }
    if (!st.scrolled) { st.scrolled = true; try { const r = stage.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 0) stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
    if (audioMode()) {
      const a = st.audio, pos = audioNow() + st.filler;
      a.playbackRate = S.rate;
      if (pos < 0) { st.audioWait = true; }   // 還沒到音檔開頭（不會發生在官方曲，fillerSec 都夠長），先走時鐘
      else { st.audioWait = false; try { a.currentTime = pos; } catch (e) {} st.aHold = a.currentTime; a.play().catch(() => { ctx.toast('瀏覽器擋下了自動播放，再按一次播放'); pause(); }); }
    }
    resetSched(); updateCtl();
  }
  function pause() {
    if (!st.playing) { updateCtl(); return; }
    st.playing = false; waStop(); if (st.audio) try { st.audio.pause(); } catch (e) {}
    cutPend(); holdLoops([]);   // 長押持續音平常由 draw() 停；分頁在背景時 rAF 不跑，這裡直接停
    updateCtl(); if (st.game) st.game.onEnginePause();
  }
  function toggle() { if (st.game) { st.playing ? st.game.pause() : st.game.resume(); return; } st.playing ? pause() : play(); }
  function seekTo(t) {
    const D = st.D; if (!D) return;
    t = clamp(t, startTime(), endTime());
    st.now = t; clkReset(t);
    if (st.ws) { if (st.playing) waStart(); }
    else if (audioMode()) { const pos = audioNow() + st.filler; if (pos >= 0) { try { st.audio.currentTime = pos; } catch (e) {} st.aHold = st.audio.currentTime; st.audioWait = false; if (st.playing && st.audio.paused) st.audio.play().catch(() => {}); } else { st.audioWait = true; try { st.audio.pause(); } catch (e) {} } }
    resetSched(); st.comboShown = comboAt(t);
  }
  function setRate(r) {
    r = clamp(Math.round(r * 100) / 100, .25, 2); S.rate = r; saveSoon();
    clkReset(st.now);
    if (st.audio) st.audio.playbackRate = r;
    rateSel.value = SPEEDS.includes(r) ? String(r) : ''; syncPanel(); resetSched();
  }
  /* 時鐘：st.now ＝ st.base ＋ (時間 − st.perf) × 速度 × st.k（st.k：追音訊用的微調倍率，平常 1）。每格在 rAF 時間 pn 重新錨定 */
  function clkReset(t) { st.base = t; st.perf = performance.now(); st.k = 1; st.aq = []; st.aLast = null; st.aT = 0; st.wLin = false; }
  const clkAt = ts => st.base + (ts - st.perf) / 1000 * S.rate * (st.k == null ? 1 : st.k);
  function clock(pn) {
    st.hold = false; if (!st.playing) return;
    const R = S.rate;
    let est = clkAt(pn);
    if (st.ws) {   // WebAudio：音樂在 AudioContext 上，聽到的位置直接換算，不用追
      const tgt = st.ws.off + (waD() + pn / 1000 - st.ws.when) - st.filler - offS() + (st.rec ? outLat() : 0);   // 錄影：畫面對「錄進去的聲音」（AudioContext 內的時間），不對喇叭延遲後聽到的時間，影片裡譜面和音樂才對齊
      /* 畫面要每格等速前進：照 rAF 的垂直同步時間線性往前推，跟音訊位置的差每格只修 8%（差超過 30ms 才直接跳）。
         音訊時間戳本身有幾毫秒的抖動，直接拿來畫，120Hz 下音符會一格快一格慢（看起來不順） */
      const lin = st.now + Math.max(0, pn - (st.perf || pn)) / 1000 * R, err = tgt - lin;
      est = st.wLin && Math.abs(err) < .03 ? lin + err * .08 : tgt; st.wLin = true; st.k = 1;
    }
    else if (audioMode()) {
      const a = st.audio;
      if (st.audioWait) { if (audioNow() + st.filler >= 0) { st.audioWait = false; try { a.currentTime = audioNow() + st.filler; } catch (e) {} st.aHold = a.currentTime; a.play().catch(() => {}); } }
      else if (!a.paused && (a.seeking || a.readyState < 3 || a.currentTime === st.aHold)) {
        /* 音檔還在跳位置、緩衝或剛按播放還沒真正走：畫面停住等它（不倒退、combo 不重算），開始走的第一個取樣再直接對上 */
        est = st.now; st.k = 0; st.aq = []; st.aLast = null; st.aSnap = true; st.hold = true;   // k＝0：停住時 timeAt() 也不往前推；aLast 清掉，恢復後第一個取樣一定收、k 回 1
      }
      else if (!a.paused) {
        /* HTMLAudio 的 currentTime 是一格一格跳的：只在它變動時取樣（時間用讀的當下的 performance.now()），
           近 3 秒的點以名目速度（點多時用回歸斜率，限 ±0.3%）推到這一格，取第 80 百分位（舊的點只會落後、不會超前）當音訊位置；
           誤差用時鐘速度 ±10% 慢慢追（約 1 秒收斂），超過 150ms 才處理：落後就直接跳上去、超前就停住等音樂（絕不倒退）。
           HTMLAudio 的 currentTime 已經是聽到的位置，不再扣 AudioContext 的輸出延遲。 */
        st.aHold = null;
        const P = performance.now(), ct = a.currentTime, q = st.aq || (st.aq = []);
        if (ct !== st.aLast) { st.aLast = ct; q.push(P, ct - st.filler - offS()); st.aT = P; }
        while (q.length > 4 && P - q[0] > 3000) q.splice(0, 2);
        const n = q.length / 2;
        if (n) {
          let b = R / 1000;
          if (n >= 8 && q[q.length - 2] - q[0] > 1500) {
            let sx = 0, sy = 0, sxx = 0, sxy = 0; for (let i = 0; i < q.length; i += 2) { const x = q[i] - P, y = q[i + 1]; sx += x; sy += y; sxx += x * x; sxy += x * y; }
            const d = n * sxx - sx * sx; if (d > 0) b = clamp((n * sxy - sx * sy) / d, b * .997, b * 1.003);
          }
          const r = st.aR || (st.aR = []); r.length = 0;
          for (let i = 0; i < q.length; i += 2) r.push(q[i + 1] + (pn - q[i]) * b);
          r.sort((x, y) => x - y);
          let tgt = r[Math.min(r.length - 1, Math.floor(r.length * .8))];
          if (P - st.aT > 300) tgt = Math.min(tgt, q[q.length - 1] + .3 * R);   // 好一陣子沒變（卡住、緩衝）：最多往前推 0.3 秒就停
          const err = tgt - est;
          if (st.aSnap || err > .15) { est = Math.max(est, tgt); st.k = 1; st.aSnap = false; }
          else if (err < -.15) st.k = 0;
          else st.k = 1 + clamp(err, -.1, .1);
        }
      }
      else st.k = 1;   // <audio> 被外部暫停：照名目速度走，不卡在 k＝0
    }
    else st.k = 1;   // 沒有音源（等音檔時換了音源、載入失敗）：回到譜面時鐘，不然 k＝0 會一直停著
    if (est < st.now) { est = st.now; if (st.ws) st.k = 0; }   // 播放中只往前走（WebAudio 開始前的等待：timeAt() 也停住）
    st.now = st.base = est; st.perf = pn;
    if (S.loop && !st.game && st.A != null && st.B != null && st.B > st.A + .2 && st.now >= st.B) { seekTo(st.A - S.preroll * S.rate); st.hold = true; return; }   // 這一格先不排打擊音：<audio> 才剛開始跳位置，下一格起由上面的等待接手
    if (st.now >= endTime()) { const show = S.auto && !st.game && S.showRes; pause(); st.now = endTime(); if (show) autoRes(); }
  }
  const comboAt = t => st.D ? bs(st.D.judged, t, x => x) : 0;
  const measureAt = t => { const M = st.D.measures; return Math.max(0, bs(M, t + 1e-6, m => m.t) - 1); };
  function stepMeasure(d) {
    const D = st.D; if (!D) return;
    const lead = st.playing ? S.preroll * S.rate : 0, i = measureAt(st.now + (d > 0 ? lead + .02 : 0)), cur = D.measures[i], onStart = Math.abs(st.now - cur.t) < .02 && !st.playing;
    let j = d > 0 ? i + 1 : (onStart || st.now - cur.t < .3 ? i - 1 : i);
    j = clamp(j, 0, D.measures.length - 1);
    seekTo(D.measures[j].t - lead);   // 播放中會落在小節線前 lead 秒（還在上一小節裡），所以往後跳時要連 lead 一起算才找得到「現在這一小節」，連按才會一直往後
  }
  function gotoMeasure(n) {
    const D = st.D; if (!D) return;
    const m = D.measures[clamp(n - 1, 0, D.measures.length - 1)]; if (!m) return;
    seekTo(m.t - S.preroll * S.rate);
  }

  /* ---------- 版面 ---------- */
  function layout() {
    /* 觀看全螢幕停著（暫停、逐小節、拖進度條）時控制列會一直顯示：畫面底部讓給控制列，判定線附近才看得到；播放中控制列會收起，用滿版（不跟著控制列每次喚醒重排） */
    if (shell) shell.layer.style.setProperty('--csg-bh', shell.stop ? $('.cs-bar').offsetHeight + 'px' : '0px');
    const r = (shell ? cv : stage).getBoundingClientRect(), cw = Math.max(200, Math.round(r.width)), ch = Math.max(160, Math.round(cv.getBoundingClientRect().height || r.height));
    /* 遊玩時畫質上限 1.5（全螢幕 2× 太吃效能）；連續掉格時再往下降（st.dprCap，見 frame：遊玩最低 1、全螢幕觀看最低 1.5） */
    const game = !!(shell && shell.mode === 'game');
    dpr = S.dpr > 0 ? S.dpr : Math.min(game ? 1.5 : 2, st.dprCap || 9, window.devicePixelRatio || 1);
    W = Math.round(cw * dpr); H = Math.round(ch * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    st.cvRect = cv.getBoundingClientRect();   // 遊玩時事件裡換算觸點用，不在事件裡量版面
    if (bgc.width !== W || bgc.height !== H) { bgc.width = W; bgc.height = H; } Object.assign(bgc.style, { left: cv.offsetLeft + 'px', top: cv.offsetTop + 'px', width: cw + 'px', height: ch + 'px' });
    const sr = seek.getBoundingClientRect(), sw = Math.max(10, Math.round(sr.width * dpr)), sh = Math.max(4, Math.round(sr.height * dpr));
    if (seek.width !== sw || seek.height !== sh) { seek.width = sw; seek.height = sh; st.skK = 0; }   // 改尺寸會清空畫布：進度條下一格一定重畫
    /* 全螢幕（遊玩層）：照螢幕長寬比重算，避開瀏海、圓角與手勢條（safe-area；測試可用 --csg-sat 等變數模擬） */
    let sa = { t: 0, r: 0, b: 0, l: 0 };
    if (shell) { const cs = getComputedStyle(shell.probe), f = v => (parseFloat(v) || 0) * dpr; sa = { t: f(cs.paddingTop), r: f(cs.paddingRight), b: f(cs.paddingBottom), l: f(cs.paddingLeft) }; }
    const judgeY = shell ? Math.min(H * S.judgeY / 100, H - sa.b - 30 * dpr) : H * S.judgeY / 100, topY = shell ? Math.max(H * S.topY / 100, sa.t + 6 * dpr) : H * S.topY / 100;
    const avail = W - sa.l - sa.r, k = shell ? clamp(W / H * 1.05, 1.7, 2.8) : 1.7;
    /* 判定線上 12 軌最寬佔可用寬度的比例：平板（短邊 600px 以上）像遊戲在 iPad 上一樣用掉大部分寬度（90%，左右留給 HUD 與邊緣）；
       手機（短邊 < 600）照舊 94%（16:9 以上的手機由畫面高決定，碰不到這個上限） */
    const fit = Math.min(W, H) / dpr >= 600 ? .9 : .94;
    /* 版面數字跟上次一樣（全螢幕後 350／900ms 的重新量測、位置變了尺寸沒變）：沿用舊的 G，不重烘背景與 25 張音符圖 */
    const fin = g => { const k = W + '|' + H + '|' + dpr + JSON.stringify(g); if (k !== st.lk) { st.lk = k; G = g; dirty.bg = dirty.sprites = true; st.relT = performance.now(); }   /* relT：版面真的變了（重配畫布、重做音符圖、重烘背景），之後 250ms 本來就慢，不算掉格（frame 的畫質自動降級） */ dirty.size = false; };
    if (S.gameLayout) return fin(gameGeom(avail, sa, fit));
    const lu = Math.min(avail * fit, (judgeY - topY) * k) * S.laneW / 100 / 12;
    const zFar = 1 - clamp(S.persp / 100, 0, .95) * .93, flat = zFar > .995;
    const yv = flat ? 0 : (topY - judgeY * zFar) / (1 - zFar);
    fin({ cx: sa.l + avail / 2, sa, judgeY, topY, lu, zFar, lnz: Math.log(zFar), flat, yv, noteH: lu * .5 * S.noteH / 100 });
  }
  /* 遊戲配置：數值照遊戲畫面（16:9 舞台，高度＝畫面高）。z＝軌道上的遠近比例（判定線 1、消失點 0），畫面 y 與 z 成正比、x 也乘 z。
     判定線在畫面高 79.1%、軌道頂端貼齊畫面上緣（z＝0.0553）、消失點在上緣外 4.6%；12 軌在判定線上總寬＝畫面高 × 1.399（16:9 時約畫面寬 78.7%）；
     音符從頂端出現到判定線，z＝1.06^(−45×剩餘比例)，跟落下時間的曲線同一套（社群重現的 pjsekai 引擎量測值）。
     比 16:9 窄的畫面（直拿手機、平板）垂直位置照舊，只把軌道寬度縮到放得下（平板橫拿約畫面寬 90%，像遊戲在 iPad 上）。
     音符厚＝軌寬 0.6（判定線上約畫面高 7%）；判定帶（自繪）厚約音符 0.93；combo 數字中心在畫面高 43.5%、軌道中心右邊 0.625 個畫面高；判定字中心 61.7%。 */
  const GL = { judge: 0.5824, vanish: 1.0926, lane: 0.11660, zFar: Math.pow(1.06, -45), combo: [0.625, 0.0652, 0.145], jdg: 0.117 };
  function gameGeom(avail, sa, fit) {
    const sh = H, cy = H / 2, judgeY = cy + GL.judge * sh / 2, yv = cy - GL.vanish * sh / 2, zFar = GL.zFar, topY = yv + (judgeY - yv) * zFar;
    const lu = Math.min(GL.lane * sh, avail * fit / 12) * S.playW / 100;   // 「軌道寬度」設定：預設寬度的 80–100%
    const cx = sa.l + avail / 2;
    const comboSz = Math.min(GL.combo[2] * sh, W * .09), comboY = cy - GL.combo[1] * sh, comboX = Math.min(cx + GL.combo[0] * sh, W - sa.r - comboSz * 1.1);
    const edge = cx + 6.5 * lu * (comboY - yv) / (judgeY - yv);   // combo 那個高度的軌道右緣（含外框）
    return { cx, sa, judgeY, topY, lu, zFar, lnz: Math.log(zFar), flat: false, yv, noteH: lu * .6 * S.noteH / 100, game: true, sh,
      comboX, comboY, comboSz, comboSide: comboX - comboSz * .9 > edge, jdgY: cy + GL.jdg * sh };
  }
  /* p（0＝判定線、1＝軌道頂端）→ 畫面 y 與水平縮放 */
  const zOf = p => G.flat ? 1 : Math.exp(G.lnz * p);
  const yOf = (p, z) => G.flat ? G.judgeY - p * (G.judgeY - G.topY) : G.yv + (G.judgeY - G.yv) * z;
  const xOf = (u, z) => G.cx + ((S.mirror ? 12 - u : u) - 6) * G.lu * z;
  const pOfY = y => G.flat ? (G.judgeY - y) / (G.judgeY - G.topY) : Math.log(Math.max(1e-6, (y - G.yv) / (G.judgeY - G.yv))) / G.lnz;

  /* ---------- 遊戲素材（音符來源＝遊戲）：執行時從解包站（sekai.best，掛了換鏡像）讀官方圖，不放進本站；沒載到的部分照畫本站自繪 ----------
     notes.png 是 354×188 一格、直排 7 格：金、長押頭尾、一般、Flick、Trace、金 Trace、Flick Trace；音符本體在格子裡 x 57–297、高 80（Trace 40），中心 y 94。
     箭頭照音符寬度選 01–06 號（左右用 diagonal、往右鏡像）；中繼點與 Trace 上的菱形各一張；長押身體顏色取自 longnoteline.png。 */
  const GSK = { base: '/live/note/custom01/textures/', img: {}, ok: false, req: false };
  const GROW = { crit: 0, slide: 1, tap: 2, flick: 3, trace: 4, critTrace: 5, flickTrace: 6 };
  const GBODY = { n: '#70ffe2', c: '#fdfaba' };   // longnoteline.png 中段的顏色（一般、金），透明度 0.8
  function gameSkin() {
    if (GSK.req) return; GSK.req = true;
    const names = { notes: 'notes', tick: 'noteskin/notes_long_among', tickC: 'noteskin/notes_long_among_crtcl', fd: 'noteskin/notes_friction_among_long', fdC: 'noteskin/notes_friction_among_crtcl', fdF: 'noteskin/notes_friction_among_flick' };
    for (let i = 1; i <= 6; i++) for (const c of ['', 'crtcl_']) for (const d of ['', '_diagonal']) names['a' + c + i + d] = 'noteskin/notes_flick_arrow_' + c + '0' + i + d;
    /* 音符貼圖與預設背景：鏡像 storage.pjsk.moe 沒有 live/note、live/2dmode 這兩類路徑（一律 404）。候選清單是音檔用的（iPhone／iPad 一律鏡像在前），
       照用的話 31 張圖各先 404 兩次才輪到有檔的那一個；這裡把鏡像拿掉，其他素材的順序不動 */
    const skinCands = path => { const all = ctx.cands ? ctx.cands(ctx.asset + path) : [ctx.asset + path], l = all.filter(u => String(u).indexOf('storage.pjsk.moe') < 0); return l.length ? l : all; };
    const load = (k, path) => { const list = skinCands(path); const tryU = () => { const u = list.shift(); if (!u) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.onload = () => { if (im.decode) im.decode().catch(() => {}); GSK.img[k] = im; if (k === 'notes') GSK.ok = true; if (k === 'bg') dirty.bg = true; }; im.onerror = tryU; im.src = u; }; tryU(); };
    for (const k in names) load(k, GSK.base + names[k] + '.png');
    load('bg', '/live/2dmode/background/default.png');
  }
  // 由提供的錄影擷取。每列 160px，上列是 AP 原色，下列是同一組數字的灰階版。
  const comboSheet = new Image();
  comboSheet.src = '/img/chartsim/combo.png';
  function drawCombo(c, n, x, y, h, sty, alpha, scale) {
    const row = sty === 'ap' ? 0 : 160, digits = String(n);
    const pad = (G.sa ? Math.max(G.sa.l, G.sa.r) : 0) + 6 * dpr;
    const width = Math.max(1.25, digits.length * .82 * scale);
    h = Math.min(h, (W - 2 * pad) / width);
    if (x + width * h / 2 > W - pad) x = W - pad - width * h / 2;   // 放不下：貼齊右緣，不再跳到畫面中間
    if (!comboSheet.naturalWidth) return { x, y };
    const unit = h * scale / 100, advance = 82 * unit;
    const left = x - digits.length * advance / 2;
    c.save(); c.globalAlpha = alpha;
    c.drawImage(comboSheet, 0, row, 112, 34, x - h * .56, y - h * .94, h * 1.12, h * .34);
    for (let i = 0; i < digits.length; i++) {
      c.drawImage(comboSheet, Number(digits[i]) * 82, row + 42, 82, 112,
        left + i * advance, y - 56 * unit, advance, 112 * unit);
    }
    c.restore();
    return { x, y };
  }
  const useGame = () => S.skin === 'game' && GSK.ok;
  /* 音符本體：左右兩端（含光暈）固定比例、中間拉長；s＝貼圖像素換成畫面像素的倍率（本體高 80 對到音符高度） */
  function drawGameBar(row, xl, xr, y, z) {
    const im = GSK.img.notes, s = G.noteH * z / 80, y0 = row * 188, cap = 40, pad = 57;
    let k = 1; if (xr - xl < cap * 2 * s) k = (xr - xl) / (cap * 2 * s);
    const dy = y - 94 * s, dh = 188 * s, lw = (pad + cap) * s * k, cw = cap * s * k;
    g2.drawImage(im, 0, y0, pad + cap, 188, xl - pad * s * k, dy, lw, dh);
    if (xr - xl - cw * 2 > 0) g2.drawImage(im, pad + cap, y0, 240 - cap * 2, 188, xl + cw, dy, xr - xl - cw * 2, dh);
    g2.drawImage(im, 297 - cap, y0, cap + pad, 188, xr - cw, dy, lw, dh);
  }
  function drawGameImg(im, cx, cy, w, h, flip) { if (!im) return false; if (flip) { g2.save(); g2.translate(cx, cy); g2.scale(-1, 1); g2.drawImage(im, -w / 2, -h / 2, w, h); g2.restore(); } else g2.drawImage(im, cx - w / 2, cy - h / 2, w, h); return true; }
  /* ---------- 精靈圖 ---------- */
  let SP = null;
  function sprites() {
    if (S.skin === 'game') gameSkin();
    const h = G.noteH, ow = S.outline ? S.outW / 10 * dpr : 0, oc = S.col.outline, th = S.theme, C = S.col, rf = S.noteShape === 'round' ? S.noteR / 100 : null;
    const bar = (col, mul) => barSprite(th, col, h * mul / 100, ow, oc, rf), barS = (t, col, hh, w, o) => barSprite(t, col, hh, w, o, rf), gemS = (t, col, d, w, o) => gemSprite(t, col, d, w, o, rf);
    SP = {
      tap: bar(C.tap, S.sTap), crit: bar(C.crit, S.sCrit), flick: bar(C.flick, S.sFlick), critFlick: bar(C.crit, S.sFlick), slide: bar(C.slide, S.sSlide), critSlide: bar(C.crit, S.sSlide),
      trace: barS(th, C.trace, h * .55 * S.sTrace / 100, ow * .8, oc), critTrace: barS(th, C.crit, h * .55 * S.sTrace / 100, ow * .8, oc),
      gem: gemS(th, C.tick, h * .9 * S.sTick / 100, ow, oc), critGem: gemS(th, C.crit, h * .9 * S.sTick / 100, ow, oc),
      tgem: gemS(th, C.trace, h * .75 * S.sTrace / 100, ow, oc), critTgem: gemS(th, C.crit, h * .75 * S.sTrace / 100, ow, oc),
      arrow: {}, col: {},
    };
    for (const d of ['up', 'left', 'right']) { SP.arrow[d] = arrowSprite(th, C.flick, G.lu * 1.5 * S.sArrow / 100, ow, oc, d); SP.arrow['c' + d] = arrowSprite(th, C.crit, G.lu * 1.5 * S.sArrow / 100, ow, oc, d); }
    for (const k of ['tap', 'crit', 'flick', 'slide', 'trace', 'tick', 'fx']) SP.col[k] = columnSprite(C[k]);
    dirty.sprites = false;
  }
  function drawBar(sp, xl, xr, y, z) {
    const s = z, cap = sp.cap * s, pad = sp.pad * s, h = sp.H * s, x0 = xl - pad, x1 = xr + pad, y0 = y - h / 2;
    let cw = cap; if (x1 - x0 < cw * 2) cw = (x1 - x0) / 2;
    g2.drawImage(sp.cv, 0, 0, sp.cap, sp.H, x0, y0, cw, h);
    if (x1 - x0 > cw * 2) g2.drawImage(sp.cv, sp.cap, 0, sp.mid, sp.H, x0 + cw, y0, x1 - x0 - cw * 2, h);
    g2.drawImage(sp.cv, sp.W - sp.cap, 0, sp.cap, sp.H, x1 - cw, y0, cw, h);
  }
  const drawGem = (sp, x, y, z) => { const s = sp.S * z; g2.drawImage(sp.cv, x - s / 2, y - s / 2, s, s); };

  /* ---------- 背景與軌道（烘成一張） ---------- */
  function bakeBg() {
    const c = bgx, C = S.col, dark = document.documentElement.classList.contains('theme-dark') || (!document.documentElement.classList.contains('theme-light') && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.filter = 'none';
    const cover = (im, blur) => {
      const k = blur > 0 ? Math.max(4, Math.round(Math.max(W, H) / (1 + blur / 3))) : 0;
      const ir = im.naturalWidth / im.naturalHeight, r = W / H; let sw = im.naturalWidth, sh = im.naturalHeight, sx = 0, sy = 0;
      if (ir > r) { sw = sh * r; sx = (im.naturalWidth - sw) / 2; } else { sh = sw / r; sy = (im.naturalHeight - sh) / 2; }
      if (!k) { c.drawImage(im, sx, sy, sw, sh, 0, 0, W, H); return; }
      const t = document.createElement('canvas'), tw = Math.max(2, Math.round(k * r > k ? k : k * r)), tt = Math.max(2, Math.round(tw / r)); t.width = tw; t.height = tt;
      const tc = t.getContext('2d'); tc.imageSmoothingQuality = 'high'; tc.drawImage(im, sx, sy, sw, sh, 0, 0, tw, tt);
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(t, -W * .04, -H * .04, W * 1.08, H * 1.08);
    };
    const grad = (a, b) => { const ang = S.bgAng * Math.PI / 180, dx = Math.sin(ang) * W / 2, dy = -Math.cos(ang) * H / 2, g = c.createLinearGradient(W / 2 - dx, H / 2 - dy, W / 2 + dx, H / 2 + dy); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, 0, W, H); };
    if (S.bg === 'solid') { c.fillStyle = C.bg1; c.fillRect(0, 0, W, H); }
    else if (S.bg === 'grad') grad(C.bg1, C.bg2);
    else if (S.bg === 'image' && bgImg && bgImg.naturalWidth) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); cover(bgImg, S.bgBlur); }
    else if (S.bg === 'game' && GSK.img.bg) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); cover(GSK.img.bg, 0); }
    else if ((S.bg === 'jacket' || S.bg === 'game') && st.jacket) { c.fillStyle = '#000'; c.fillRect(0, 0, W, H); cover(st.jacket, S.bgBlur); }
    else if (dark || S.bg !== 'theme') grad('#0b1226', '#1d2550');
    else grad('#dfe7f5', '#f6f8fb');
    if (S.bgDim < 100) { c.fillStyle = 'rgba(0,0,0,' + (1 - S.bgDim / 100) + ')'; c.fillRect(0, 0, W, H); }
    /* 軌道：梯形底、軌道線、邊框、判定線 */
    const p1 = G.game ? 1.11 : 1, z0 = zOf(-.12), z1 = zOf(p1), y0 = yOf(-.12, z0), y1 = yOf(p1, z1);
    const quad = (u0, u1, pa, pb) => { const za = zOf(pa), zb = zOf(pb), ya = yOf(pa, za), yb = yOf(pb, zb); c.beginPath(); c.moveTo(xOf(u0, za), ya); c.lineTo(xOf(u1, za), ya); c.lineTo(xOf(u1, zb), yb); c.lineTo(xOf(u0, zb), yb); c.closePath(); };
    quad(0, 12, -.12, p1); const sg = c.createLinearGradient(0, y1, 0, y0); sg.addColorStop(0, rgba(C.stage, S.stageA / 100 * .35)); sg.addColorStop(.6, rgba(C.stage, S.stageA / 100 * .85)); sg.addColorStop(1, rgba(C.stage, S.stageA / 100));
    c.fillStyle = sg; c.fill();
    if (S.laneStyle !== 'none') {
      c.save(); c.lineWidth = Math.max(1, dpr * (S.laneStyle === 'glow' ? 1.5 : 1));
      if (S.laneStyle === 'dashed') c.setLineDash([8 * dpr, 10 * dpr]);
      if (S.laneStyle === 'glow') { c.shadowColor = C.lane; c.shadowBlur = 8 * dpr; }
      for (let l = S.laneEvery; l < 12; l += S.laneEvery) { c.strokeStyle = rgba(C.lane, S.laneA / 100); c.beginPath(); c.moveTo(xOf(l, z0), y0); c.lineTo(xOf(l, z1), y1); c.stroke(); }
      c.restore();
    }
    if (S.stageEdge) { c.lineWidth = (G.game ? 1.5 : 2) * dpr; c.strokeStyle = rgba(C.lane, Math.min(1, S.laneA / 100 + .35)); for (const l of [0, 12]) { c.beginPath(); c.moveTo(xOf(l, z0), y0); c.lineTo(xOf(l, z1), y1); c.stroke(); } }
    const jw = 3 * dpr * S.judgeW / 100, jy = G.judgeY;
    c.save(); if (S.judgeGlow) { c.shadowColor = C.judge; c.shadowBlur = 14 * dpr; }
    if (G.game) {   // 遊戲配置：判定帶＝跟著透視的深色帶（厚約音符高）、外框用判定線顏色、帶內每軌一條分隔線
      const bh = G.noteH * .47, zy = y => (y - G.yv) / (jy - G.yv), za = zy(jy - bh), zb = zy(jy + bh), X = (u, z) => G.cx + (u - 6) * G.lu * z;
      c.beginPath(); c.moveTo(X(0, za), jy - bh); c.lineTo(X(12, za), jy - bh); c.lineTo(X(12, zb), jy + bh); c.lineTo(X(0, zb), jy + bh); c.closePath();
      c.fillStyle = 'rgba(0,0,0,.62)'; c.fill(); c.lineWidth = jw * .8; c.strokeStyle = C.judge; c.stroke(); c.shadowBlur = 0;
      c.lineWidth = dpr; c.strokeStyle = rgba(C.lane, .55); c.beginPath(); for (let l = 1; l < 12; l++) { c.moveTo(X(l, za), jy - bh); c.lineTo(X(l, zb), jy + bh); } c.stroke();
    } else { c.fillStyle = C.judge; c.fillRect(xOf(S.mirror ? 12 : 0, 1) - G.lu * .15, jy - jw / 2, G.lu * 12.3, jw); } c.restore();
    if (S.judgeGlow) { const gg = c.createLinearGradient(0, jy - G.lu * .8, 0, jy); gg.addColorStop(0, rgba(C.judge, 0)); gg.addColorStop(1, rgba(C.judge, .16)); c.fillStyle = gg; c.fillRect(G.cx - 6 * G.lu, jy - G.lu * .8, G.lu * 12, G.lu * .8); }   // 不走 xOf：鏡像時 xOf(0) 是右緣，光會畫到軌道外
    dirty.bg = false;
  }

  /* ---------- 每一格 ---------- */
  function frame(pn) {
    st.raf = requestAnimationFrame(frame);
    EVT.lf = performance.now();
    if (st.disposed) return;
    const minDt = S.fps > 0 && !st.game ? 1000 / S.fps : 0;   // 遊玩時不設上限，高更新率螢幕跟著跑
    if (minDt && pn - st.last < minDt - 1.5) return;
    const dt = st.last ? pn - st.last : 16.7; st.last = pn;
    /* 暫停、沒在拖、沒有特效、時間與版面都沒變：畫面不會動，約 9fps 重畫就好（設定、圖片、字型載入後 0.11 秒內自己補上），箭頭的上下擺動停在最後一格。
       這種格不算進 FPS 與掉格統計 */
    const idle = !st.playing && !st.game && !st.rec && !st.dragging && !st.fx.length && !st.flash.length && !(pn - st.pulse < 160) && st.now === st.dN && !dirty.size && !dirty.sprites && !dirty.bg;
    if (idle) { if (pn - st.dT < 110) return; }
    else { st.frames.push(dt); if (st.frames.length > 120) st.frames.shift(); st.dP = pn; }
    /* 連續掉格（一格超過 20ms）：畫質降一級。遊玩中（含倒數）最低 1（很慢時直接降到 1）；全螢幕觀看播放中最低 1.5
       （錄影中不算：改解析度會弄壞影片。有 FPS 上限時門檻改成上限間隔的 1.9 倍：上限跟螢幕更新率不整除時，正常的一格最長接近 2 倍） */
    const gm = st.game;
    if ((gm || shell && st.playing && !st.rec) && !(S.dpr > 0)) {
      st.slowN = pn - st.relT < 250 ? st.slowN : dt > Math.max(20, minDt * 1.9) ? st.slowN + 1 : Math.max(0, st.slowN - 2);
      if (st.slowN > 15 && dpr > (gm ? 1.01 : 1.51) && pn - st.dprT > 1000) { const avg = st.frames.slice(-15).reduce((x, y) => x + y, 0) / 15; st.dprCap = Math.max(gm ? 1 : 1.5, gm && avg > 28 ? 1 : dpr - .25); st.dprT = pn; st.slowN = 0; dirty.size = true; }
    }
    const t0 = performance.now();
    if (dirty.size) layout();
    if (!G) return;
    const off = st.off && !shell && !st.rec;   // 舞台捲出畫面外（IntersectionObserver）：時鐘與打擊音照走，不畫
    if (!off) { if (dirty.sprites) sprites(); if (dirty.bg) bakeBg(); }
    clock(pn); if (gm) gm.tick(st.now); schedule();
    if (off) { const D = st.D, n = st.now - S.visOff / 1000 * S.rate; holdLoops(D && S.auto ? D.slides.filter(s => s.active && s.t0 <= n && s.t1 >= n) : []); return; }   // 長押持續音平常由 draw() 開關：不畫的時候照樣算，不然會一直響
    draw(idle ? st.dP || pn : pn); st.dT = pn; st.dN = st.now;
    drawSeek();
    st.drawMs.push(performance.now() - t0); if (st.drawMs.length > 120) st.drawMs.shift();
    const fN = st.fN = (st.fN | 0) + 1;   // 用自己的計數（st.frames 滿 120 後長度不再變，拿它取餘數會變成每格都算）
    if (fN % 30 === 0) { const dm = st.drawMs.slice(-30).reduce((a, b) => a + b, 0) / Math.min(30, st.drawMs.length); st.fxQ = clamp((st.fxQ || 1) * (dm > 10 ? .8 : dm < 6 ? 1.1 : 1), .3, 1); }   // 畫一格太久就自動減少粒子
    if (fN % 15 === 0 && st.frames.length) { const avg = st.frames.reduce((a, b) => a + b, 0) / st.frames.length; st.fps = 1000 / avg; if (!gm) hzTip(); }
    if (st.rec) { const s = Math.floor((performance.now() - st.recT0) / 1000); if (s !== st.recS) { st.recS = s; recB.textContent = fmt(s); } }   // 秒數變了才寫 DOM
    if (!gm) { const tt = fmt(Math.max(0, st.now)) + ' / ' + fmt(st.D ? st.D.last : 0); if (tt !== st.tt) { st.tt = tt; timeEl.textContent = tt; } }   // 遊玩中不動 DOM（站上其他模組的 MutationObserver 才不會每秒醒來）
  }
  function draw(pn) {
    const c = g2, D = st.D, now = st.now - S.visOff / 1000 * S.rate;   // 畫面時機：只移動音符的畫面位置，不動判定
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    if (st.rec) c.drawImage(bgc, 0, 0); else c.clearRect(0, 0, W, H);
    if (!D) return;
    const lead = leadTime(), T = D.T, sMain = T.scaled(D.main, now);
    const sNowOf = {}; const sNow = g => (sNowOf[g] !== undefined ? sNowOf[g] : (sNowOf[g] = T.scaled(g, now)));
    const pOf = (s, g) => (s - sNow(g)) / lead;
    const hidP = S.hidden / 100, sudP = 1 - S.sudden / 100, auto = S.auto;
    /* 被遮住的範圍：Sudden（上）與 Hidden（下）之外剪掉 */
    c.save();
    { const yTop = yOf(Math.min(1.02, sudP), zOf(Math.min(1.02, sudP))), yBot = hidP > 0 ? yOf(hidP, zOf(hidP)) : H; c.beginPath(); c.rect(0, S.sudden > 0 ? yTop : 0, W, yBot - (S.sudden > 0 ? yTop : 0)); c.clip(); }
    /* 小節線、拍點線、BPM、技能 */
    const lineAt = (p, col, w, label, lcol) => {
      const z = zOf(p), y = yOf(p, z); c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(xOf(0, z), y); c.lineTo(xOf(12, z), y); c.stroke();
      if (label) { c.fillStyle = lcol || col; c.font = '600 ' + Math.round(11 * dpr) + 'px ' + FONT; c.textBaseline = 'middle'; c.textAlign = S.mirror ? 'left' : 'right'; tx(c, label, xOf(S.mirror ? 12 : 0, z) + (S.mirror ? 6 : -6) * dpr, y, Math.max(.6, z)); }
    };
    /* 線、同時押、音符都照時間排好：從第一個還沒過的開始看（前面的本來就會被時間條件跳過） */
    if (S.showBar || S.showBeat) for (let i = bs(D.lines, now - .3 - 1e-9, l => l.t); i < D.lines.length; i++) {
      const l = D.lines[i], p = (l.s - sMain) / lead; if (p > 1.02) { if (l.t > now + 60) break; continue; } if (p < -.05) continue;
      if (l.bar && S.showBar) lineAt(p, 'rgba(255,255,255,.42)', 1.5 * dpr, S.showBarNo ? String(l.m + 1) : '', 'rgba(255,255,255,.75)');
      else if (!l.bar && S.showBeat) lineAt(p, 'rgba(255,255,255,.13)', dpr, '');
    }
    if (S.showBpm) for (const b of D.bpmMarks) { const p = (b.s - sMain) / lead; if (p < -.02 || p > 1.02 || b.t < now - .3) continue; c.save(); c.setLineDash([6 * dpr, 5 * dpr]); lineAt(p, 'rgba(255,200,90,.8)', 1.5 * dpr, ''); c.restore(); const z = zOf(p); c.fillStyle = '#ffd27a'; c.font = '700 ' + Math.round(11 * dpr) + 'px ' + FONT; c.textAlign = S.mirror ? 'right' : 'left'; tx(c, 'BPM ' + b.bpm, xOf(S.mirror ? 0 : 12, z) + (S.mirror ? -6 : 6) * dpr, yOf(p, z)); }
    if (S.showSkill) for (const k of D.skills) { const p = (k.s - sMain) / lead; if (p < -.02 || p > 1.02 || k.t < now - .3) continue; c.save(); c.setLineDash([3 * dpr, 4 * dpr]); lineAt(p, 'rgba(120,240,230,.8)', 1.5 * dpr, 'SKILL', '#8ff0ee'); c.restore(); }
    /* Guide 與長押身體 */
    const C = S.col, held = st.heldA || (st.heldA = []), mono = D.mono != null ? D.mono : (D.mono = !Object.keys(T.groups).length);   // 每格重用同一個陣列、mono 每份譜面算一次：舊 iPad 上少一點每格配置與 GC
    held.length = 0;
    for (const sl of D.slides) {
      if (sl.t1 < now) continue;
      if (sl.t0 > now + 90) break;
      /* 還沒進畫面的：沒有變速的譜面照開始時間排，後面的也都還沒到；有變速的用整條最早的位置（sMin）判斷，超過 body() 會畫的範圍就整條跳過 */
      if (mono) { if ((sl.t0 - now) / lead > 1.05) break; } else if ((sl.sMin - sNow(sl.g)) / lead > 1.3) continue;
      const gb = useGame() && sl.active, col = gb ? (sl.c ? GBODY.c : GBODY.n) : sl.active ? (sl.c ? C.bodyCrit : C.body) : (sl.c ? C.guideCrit : C.guide), a = (gb ? S.bodyA : sl.active ? S.bodyA : S.guideA) / 100;
      const hd = auto || (st.game && st.game.held(sl));
      if (a > 0) body(sl, now, col, a, pOf, hd || !!st.game);   // 遊玩中長押身體一律在判定線截掉（像遊戲：按著、沒按著都不會掉到判定線下面）
      if (sl.active && sl.t0 <= now && hd) held.push(sl);
    }
    /* 同時押連線 */
    if (S.simLine) {
      c.strokeStyle = rgba(C.sim, .8); c.lineCap = 'round';
      for (let i = auto || st.game ? bs(D.sims, now - 1e-9, m => m.t) : 0; i < D.sims.length; i++) {
        const m = D.sims[i], p = pOf(m.s, m.g); if (p > 1) { if (mono) break; continue; } if (p < -.25) continue;
        const z = zOf(p), y = yOf(p, z); c.lineWidth = Math.max(1, 3 * dpr * z * S.simW / 100); c.beginPath(); c.moveTo(xOf(m.a, z), y); c.lineTo(xOf(m.b, z), y); c.stroke();
      }
    }
    /* 音符（遠的先畫） */
    const vis = st.visA || (st.visA = []); vis.length = 0;
    for (let i = bs(D.notes, (auto ? now : now - 1.2) - 1e-9, n => n.t); i < D.notes.length; i++) {
      const n = D.notes[i]; if (!auto && n.j) continue;
      const p = pOf(n.s, n.g); if (p > 1) { if (mono) break; continue; } if (p < (st.game ? (n.dir ? -.1 : -.035) : -.3)) continue;   // 遊玩中：過了判定線就不再往下畫（像遊戲，打到的、沒打到的都不會跑到線下）；Flick 還沒撥到時多留一點再消失（判定晚側比點擊寬）
      vis.push(n, p);
    }
    for (let i = vis.length - 2; i >= 0; i -= 2) note(vis[i], vis[i + 1], pn);
    /* 長押中：判定線上的握把 */
    holdLoops(held);
    for (const sl of held) {
      const pos = lanesAt(sl, T.s2t(now)), z = 1, y = G.judgeY;
      if (useGame()) drawGameBar(sl.c ? GROW.crit : GROW.slide, xOf(S.mirror ? pos[1] : pos[0], z) + 1, xOf(S.mirror ? pos[0] : pos[1], z) - 1, y, z);
      else drawBar(sl.c ? SP.critSlide : SP.slide, xOf(S.mirror ? pos[1] : pos[0], z) + 1, xOf(S.mirror ? pos[0] : pos[1], z) - 1, y, z);
      if (S.fx && S.holdFx && st.playing && Math.random() < .5 * S.fxAmt / 100) spark((pos[0] + pos[1]) / 2, (pos[1] - pos[0]), sl.c ? C.crit : C.slide, .6);
    }
    c.restore();
    /* Hidden／Sudden 的遮板 */
    if (S.hidden > 0) cover(0, hidP);
    if (S.sudden > 0) cover(sudP, 1.02);
    if (st.fun.half) halfCover(st.fun.half === 'left');
    /* 判定：特效、combo */
    if (auto && st.playing) {
      while (st.fxIdx < D.hits.length && D.hits[st.fxIdx].t <= now) {
        const h = D.hits[st.fxIdx++]; if (h.t < now - .25) continue;
        if (S.fx) hitFx(h);
      }
    } else if (!st.playing) st.fxIdx = bs(D.hits, now - 1e-4, h => h.t);
    drawFx(pn);
    if (st.game) st.game.draw(g2, pn);
    hud(pn);
  }
  function cover(pa, pb) {
    const c = g2, za = zOf(pa), zb = zOf(pb), ya = yOf(pa, za), yb = yOf(pb, zb);
    c.beginPath(); c.moveTo(xOf(0, za) - 4, ya); c.lineTo(xOf(12, za) + 4, ya); c.lineTo(xOf(12, zb) + 4, yb); c.lineTo(xOf(0, zb) - 4, yb); c.closePath();
    c.fillStyle = rgba(S.col.stage, .94); c.fill();
    c.strokeStyle = rgba(S.col.judge, .8); c.lineWidth = 2 * dpr; const ey = pa === 0 ? yb : ya, ez = pa === 0 ? zb : za; c.beginPath(); c.moveTo(xOf(0, ez), ey); c.lineTo(xOf(12, ez), ey); c.stroke();
  }
  /* 趣味模式「遮住半邊」：畫面上的左半或右半軌道（不管鏡像）從判定線前一小段蓋到最上面 */
  function halfCover(left) {
    const c = g2, pa = .14, pb = 1.02, za = zOf(pa), zb = zOf(pb), ya = yOf(pa, za), yb = yOf(pb, zb), x = (u, z) => G.cx + (u - 6) * G.lu * z + (u === 0 ? -4 : u === 12 ? 4 : 0);
    const u0 = left ? 0 : 6, u1 = left ? 6 : 12;
    c.beginPath(); c.moveTo(x(u0, za), ya); c.lineTo(x(u1, za), ya); c.lineTo(x(u1, zb), yb); c.lineTo(x(u0, zb), yb); c.closePath();
    c.fillStyle = S.col.stage; c.fill();
    c.strokeStyle = rgba(S.col.judge, .7); c.lineWidth = 2 * dpr; c.beginPath(); c.moveTo(x(u0, za), ya); c.lineTo(x(u1, za), ya); c.moveTo(x(6, za), ya); c.lineTo(x(6, zb), yb); c.stroke();
  }
  /* 長押身體：每段依 tick 取樣，左邊往前、右邊往回，一次填滿 */
  const PL = new Float32Array(2048), PR = new Float32Array(2048);
  function body(sl, now, col, a, pOf, hd) {
    const c = g2, T = st.D.T, J = sl.J, nowTick = T.s2t(now), auto = hd;
    let n = 0;
    for (let j = 0; j < J.length - 1 && n < 1000; j++) {
      const A = J[j], B = J[j + 1];
      if (B.tick <= A.tick) continue;
      let ta = A.tick; if (auto && B.tick < nowTick) continue; if (auto && ta < nowTick) ta = nowTick;
      const sa = pOf(T.scaled(A.g, T.t2s(ta)), A.g), sb = pOf(T.scaled(A.g, B.t), A.g);
      if (sa > 1.3 && sb > 1.3) { if (n) break; continue; }
      const ya = yOf(clamp(sa, -.3, 1.3), zOf(clamp(sa, -.3, 1.3))), yb = yOf(clamp(sb, -.3, 1.3), zOf(clamp(sb, -.3, 1.3)));
      const k = clamp(Math.ceil(Math.abs(ya - yb) / (7 * dpr)) + (A.e === EASE.linear ? 0 : 6), 1, 64);
      for (let i = (n ? 1 : 0); i <= k; i++) {
        const tk = ta + (B.tick - ta) * i / k, f = (tk - A.tick) / (B.tick - A.tick), e = A.e(f);
        const l = A.u + (B.u - A.u) * e, r = A.u + A.w + (B.u + B.w - A.u - A.w) * e;
        let p = pOf(T.scaled(A.g, T.t2s(tk)), A.g); if (p > 1.6) p = 1.6; else if (p < -.4) p = -.4;
        const z = zOf(p), y = yOf(p, z);
        PL[n * 2] = xOf(S.mirror ? r : l, z); PL[n * 2 + 1] = y; PR[n * 2] = xOf(S.mirror ? l : r, z); PR[n * 2 + 1] = y; n++;
        if (n >= 1000) break;
      }
    }
    if (n < 2) return;
    c.beginPath(); c.moveTo(PL[0], PL[1]);
    for (let i = 1; i < n; i++) c.lineTo(PL[i * 2], PL[i * 2 + 1]);
    for (let i = n - 1; i >= 0; i--) c.lineTo(PR[i * 2], PR[i * 2 + 1]);
    c.closePath(); c.fillStyle = rgbaC(col, a); c.fill();
    if (S.theme !== 'flat' && !useGame()) {
      c.lineWidth = Math.max(1, dpr * (S.theme === 'neon' ? 2 : 1.2)); c.strokeStyle = rgbaC(col, Math.min(1, a + .25), 1);
      c.beginPath(); c.moveTo(PL[0], PL[1]); for (let i = 1; i < n; i++) c.lineTo(PL[i * 2], PL[i * 2 + 1]); c.stroke();
      c.beginPath(); c.moveTo(PR[0], PR[1]); for (let i = 1; i < n; i++) c.lineTo(PR[i * 2], PR[i * 2 + 1]); c.stroke();
    }
  }
  function note(n, p, pn) {
    const z = zOf(p), y = yOf(p, z), gap = .06;
    const xl = xOf(S.mirror ? n.u + n.w - gap : n.u + gap, z), xr = xOf(S.mirror ? n.u + gap : n.u + n.w - gap, z);
    const fade = p < 0 ? Math.max(0, 1 + p * 4) : 1, hidP = S.hidden / 100, sudP = 1 - S.sudden / 100;
    let a = fade; if (hidP > 0 && p < hidP + .06) a *= clamp((p - hidP) / .06, 0, 1); if (S.sudden > 0 && p > sudP - .06) a *= clamp((sudP - p) / .06, 0, 1);
    if (a <= 0) return;
    g2.globalAlpha = a;
    if (useGame()) { gameNote(n, xl, xr, y, z, pn); g2.globalAlpha = 1; return; }
    if (n.k === 'tick') drawGem(n.c ? SP.critGem : SP.gem, (xl + xr) / 2, y, z);
    else if (n.k === 'trace') { drawBar(n.c ? SP.critTrace : SP.trace, xl, xr, y, z); drawGem(n.c ? SP.critTgem : SP.tgem, (xl + xr) / 2, y, z); }
    else {
      const sp = n.k === 'flick' ? (n.c ? SP.critFlick : SP.flick) : n.k === 'slide' ? (n.c ? SP.critSlide : SP.slide) : (n.c ? SP.crit : SP.tap);
      drawBar(sp, xl, xr, y, z);
    }
    if (n.dir) {
      const ar = SP.arrow[(n.c ? 'c' : '') + n.dir], s = ar.S * z * Math.min(1, .45 + n.w * .18), bob = Math.sin(pn / 140) * G.noteH * .12 * z;
      const dx = (n.dir === 'left' ? -1 : n.dir === 'right' ? 1 : 0) * (S.mirror ? -1 : 1) * G.lu * .25 * z;
      if (S.mirror && n.dir !== 'up') { g2.save(); g2.translate((xl + xr) / 2 + dx, y - G.noteH * 1.05 * z + bob); g2.scale(-1, 1); g2.drawImage(ar.cv, -s / 2, -s / 2, s, s); g2.restore(); }
      else g2.drawImage(ar.cv, (xl + xr) / 2 + dx - s / 2, y - G.noteH * 1.05 * z - s / 2 + bob, s, s);
    }
    g2.globalAlpha = 1;
  }
  function gameNote(n, xl, xr, y, z, pn) {
    const I = GSK.img, box = G.noteH * 1.27 * z, cx = (xl + xr) / 2;   // box：遊戲音符框的高度（本體高 ÷ 0.79），菱形照這個大小
    if (n.k === 'tick') { if (!drawGameImg(n.c ? I.tickC : I.tick, cx, y, box * 158 / 160 * 1.25, box * 1.25)) drawGem(n.c ? SP.critGem : SP.gem, cx, y, z); return; }
    const row = n.k === 'trace' ? (n.c ? GROW.critTrace : n.dir ? GROW.flickTrace : GROW.trace) : n.c ? GROW.crit : n.k === 'flick' ? GROW.flick : n.k === 'slide' ? GROW.slide : GROW.tap;
    drawGameBar(row, xl, xr, y, z);
    if (n.k === 'trace') drawGameImg(n.c ? I.fdC : n.dir ? I.fdF : I.fd, cx, y, box * 104 / 112, box);
    if (n.dir) {   // 箭頭：寬＝min(音符寬, 6) 軌的一半、正方形、底邊在音符中心，往上下晃動
      const sz = Math.max(1, Math.min(6, Math.round(n.w))), side = n.dir !== 'up', im = I['a' + (n.c ? 'crtcl_' : '') + sz + (side ? '_diagonal' : '')];
      if (!im) return;
      const aw = Math.min(n.w, 6) / 2 * G.lu * z * (side ? 1.1 : 1), ah = aw * im.naturalHeight / im.naturalWidth, right = (n.dir === 'right') !== !!S.mirror;
      const ph = (pn / 500) % 1, lift = ph * G.lu * .5 * z, dx = side ? (right ? 1 : -1) * ph * G.lu * .25 * z : 0;
      g2.save(); g2.globalAlpha *= 1 - ph * .6; drawGameImg(im, cx + dx, y - ah / 2 - lift, aw, ah, side && right); g2.restore();
    }
  }
  /* ---------- 判定特效（自繪：光環、光柱、火花、軌道閃光） ---------- */
  /* 長押持續音：按住中的每條長押一個循環音源（低音量），放開或結束就淡出停掉 */
  function holdLoops(held) {
    const L = st.loops || (st.loops = new Map()), want = st.playing && S.holdSnd && S.hit !== 'off' && (S.auto || st.game) ? held : [], ac = st.ac;
    for (const [sl, o] of L) if (!want.includes(sl)) { try { o.g.gain.setTargetAtTime(0, ac.currentTime, .015); o.src.stop(ac.currentTime + .08); } catch (e) {} L.delete(sl); }
    if (!ac || !want.length) return; const s = sounds(); if (!s || !s.loop) return;
    for (const sl of want) if (!L.has(sl)) { const src = ac.createBufferSource(), g = ac.createGain(); src.buffer = sl.c && s.loopC ? s.loopC : s.loop; src.loop = true; g.gain.value = S.hit === 'game' && s.loop.duration > 1 ? .5 : .12; src.connect(g); g.connect(st.hitGain); try { src.start(); } catch (e) {} L.set(sl, { src, g }); }
  }
  function hitFx(h) {
    const C = S.col, col = S.fxColor === 'custom' ? C.fx : h.k === 'flick' ? C.flick : h.c ? C.crit : h.k === 'slide' || h.k === 'end' ? C.slide : h.k === 'tick' ? C.tick : h.k === 'trace' ? C.trace : C.tap;
    const colKey = S.fxColor === 'custom' ? 'fx' : h.k === 'flick' ? 'flick' : h.c ? 'crit' : h.k === 'slide' || h.k === 'end' ? 'slide' : h.k === 'tick' ? 'tick' : h.k === 'trace' ? 'trace' : 'tap';
    /* 依判定分級：Perfect 光環＋光柱＋粒子＋軌道閃光、Great 少一點、Good／Bad 只有小光環；粒子數再乘上自動降級係數 */
    const g = h.g || 'perfect', lv = g === 'perfect' ? 1 : g === 'great' ? .6 : 0, amt = S.fxAmt / 100, big = h.k !== 'tick' && lv > 0;
    if (st.fx.length > 90) st.fx.splice(0, 20);
    st.fx.push({ k: 'ring', t: performance.now(), u: h.u + h.w / 2, w: h.w * (lv ? 1 : .6), col, ck: colKey, big, dir: h.dir, life: big ? 380 : 220 });
    if (big) for (let i = 0; i < Math.round((h.c ? 8 : 5) * amt * lv * (st.fxQ || 1)); i++) spark(h.u + h.w / 2, h.w, col, h.c ? 1.25 : 1);
    if (S.laneFlash && big) st.flash.push({ t: performance.now(), u: h.u, w: h.w, col });

  }
  function spark(u, w, col, power) {
    if (st.fx.length > 140) return;
    const ang = -Math.PI / 2 + (Math.random() - .5) * 1.6;
    st.fx.push({ k: 'spark', t: performance.now(), u: u + (Math.random() - .5) * w * .7, vx: Math.cos(ang) * (1 + Math.random()) * power, vy: Math.sin(ang) * (1.5 + Math.random() * 1.5) * power, col, life: 320 + Math.random() * 200 });
  }
  function drawFx(pn) {
    const c = g2, amt = S.fxAmt / 100, y = G.judgeY, lu = G.lu;
    for (let i = st.flash.length - 1; i >= 0; i--) {
      const f = st.flash[i], age = (pn - f.t) / 220; if (age >= 1) { st.flash.splice(i, 1); continue; }
      const za = 1, fp = G.game ? 1 : .45, zb = zOf(fp), yb = yOf(fp, zb), u0 = S.mirror ? 12 - f.u - f.w : f.u, u1 = u0 + f.w;
      const gk = f.col + amt, GC = G.fg || (G.fg = {});   // 漸層每種顏色建一次（換版面才重建），淡出用 globalAlpha
      let gg = GC[gk]; if (!gg) { gg = GC[gk] = c.createLinearGradient(0, y, 0, yb); gg.addColorStop(0, rgba(f.col, Math.min(1, .45 * amt))); gg.addColorStop(1, rgba(f.col, G.game ? .25 * amt : 0)); }
      c.globalAlpha = 1 - age; c.fillStyle = gg; c.beginPath(); c.moveTo(G.cx + (u0 - 6) * lu * za, y); c.lineTo(G.cx + (u1 - 6) * lu * za, y); c.lineTo(G.cx + (u1 - 6) * lu * zb, yb); c.lineTo(G.cx + (u0 - 6) * lu * zb, yb); c.closePath(); c.fill();
    }
    c.globalAlpha = 1;
    c.save(); c.globalCompositeOperation = 'lighter';
    for (let i = st.fx.length - 1; i >= 0; i--) {
      const f = st.fx[i], age = (pn - f.t) / f.life; if (age >= 1 || age < 0) { st.fx.splice(i, 1); continue; }
      const x = xOf(f.u, 1);
      if (f.k === 'ring') {
        const e = 1 - Math.pow(1 - age, 3), r = lu * (f.big ? (.5 + f.w * .35) : .45) * (.4 + e * .9) * Math.min(1.6, .6 + amt * .5);
        c.globalAlpha = (1 - age) * Math.min(1, amt); c.strokeStyle = f.col; c.lineWidth = Math.max(1, (f.big ? 4 : 2) * dpr * (1 - age));
        c.beginPath(); c.ellipse(x, y, r, r * .32, 0, 0, Math.PI * 2); c.stroke();
        if (f.big) {
          const col = SP.col[f.ck]; const ch = lu * 3.2 * amt * (1 - age * .6), cw = lu * f.w * .8 * (1 - age * .5);
          c.globalAlpha = (1 - age) * .8; c.drawImage(col, x - cw / 2, y - ch, cw, ch);
          c.globalAlpha = (1 - age) * .9; c.fillStyle = f.col; const d = lu * .22 * (1 - age); c.beginPath(); c.moveTo(x, y - d * 2.4); c.lineTo(x + d, y); c.lineTo(x, y + d * 1.2); c.lineTo(x - d, y); c.closePath(); c.fill();
          if (f.dir) { const dx = (f.dir === 'left' ? -1 : f.dir === 'right' ? 1 : 0) * (S.mirror ? -1 : 1); c.strokeStyle = f.col; c.lineWidth = 3 * dpr * (1 - age); c.beginPath(); const L = lu * 2.2 * e; c.moveTo(x, y - lu * .2); c.lineTo(x + dx * L * .5, y - L); c.stroke(); }
        }
      } else {
        const tt = age * f.life / 1000, sx = x + f.vx * lu * 2.2 * tt * 3, sy = y + (f.vy * lu * 2.4 * tt + 9 * lu * tt * tt) * 1.2, s = Math.max(1, lu * .09 * (1 - age));
        c.globalAlpha = (1 - age); c.fillStyle = f.col; c.fillRect(sx - s, sy - s, s * 2, s * 2);
      }
    }
    c.restore();
  }
  /* ---------- 畫面上的資訊：分數條、combo、時間、BPM、小節、FPS ---------- */
  function hud(pn) {
    const c = g2, D = st.D, now = st.now, combo = comboAt(now), u = dpr;
    c.textBaseline = 'alphabetic';
    if (S.combo && S.auto && combo > 0) {
      if (combo !== st.comboShown) { st.comboShown = combo; st.pulse = pn; }
      const scale = 1 + .12 * Math.max(0, 1 - (pn - st.pulse) / 160);
      const h = (G.game ? G.comboSz : Math.min(W, H) * .085) * S.comboSize / 100;
      const side = G.game ? G.comboX : G.cx + G.lu * 6 + Math.min(W * .18, G.lu * 3.2);
      const wide = S.comboPos !== 'center';   // 連擊數固定在右側（放不下就貼齊右緣，不再跑到中間）
      const y = G.game ? G.comboY : G.topY + (G.judgeY - G.topY) * (wide ? .55 : .32);
      drawCombo(c, combo, wide ? Math.min(side, W - h * 1.2) : G.cx, y, h, 'ap', wide ? 1 : .65, scale);
    }
    if (S.score && S.auto) {   // 遊戲配置：分數條在左上
      const q = Math.min(H, W * .5625) / 414, w = G.game ? 203 * q : Math.min(W * .5, 420 * u), x = G.game ? 63 * q + G.sa.l : (W - w) / 2, y = G.game ? 21 * q + G.sa.t : 12 * u, h = G.game ? 9 * q : 8 * u, f = D.total ? combo / D.total : 0, score = Math.round(1e6 * f);   // 遊戲配置：位置同遊玩時的 SCORE 條
      c.fillStyle = 'rgba(0,0,0,.45)'; rrect(c, x - 2 * u, y - 2 * u, w + 4 * u, h + 4 * u, 6 * u); c.fill();
      const sk2 = 'sg' + x + S.col.tap + S.col.crit; if (G.sgK !== sk2) { G.sgK = sk2; G.sg = c.createLinearGradient(x, 0, x + w, 0); G.sg.addColorStop(0, S.col.tap); G.sg.addColorStop(1, S.col.crit); } c.fillStyle = G.sg; rrect(c, x, y, Math.max(h, w * f), h, 4 * u); c.fill();
      c.fillStyle = 'rgba(255,255,255,.6)'; for (const m of [.5, .75, .9]) c.fillRect(x + w * m, y - 2 * u, 1.5 * u, h + 4 * u);
      c.font = '700 ' + Math.round(G.game ? 20 * q : 13 * u) + 'px ' + MONO; c.textAlign = G.game ? 'left' : 'center'; c.fillStyle = '#fff'; txn(c, String(score).padStart(G.game ? 8 : 7, '0'), G.game ? x + 3 * q : W / 2, G.game ? y + 29 * q : y + h + 17 * u);
    }
    if (S.showInfo) {
      const mi = measureAt(now), bpm = D.T.bpmAt(Math.max(0, now)), hs = D.T.hsAt(D.main, now);
      const lines = [fmt(Math.max(0, now)) + ' / ' + fmt(D.last), 'BAR ' + (mi + 1) + ' / ' + D.measures.length, 'BPM ' + Math.round(bpm * 10) / 10 + (Object.keys(D.T.groups).length ? '  HS ×' + (Math.abs(hs) >= 100 ? '∞' : (Math.round(hs * 100) / 100)) : ''), (S.rate !== 1 ? S.rate + '×  ' : '') + (S.mirror ? 'MIRROR  ' : '') + (st.A != null || st.B != null ? 'A-B' + (S.loop ? ' LOOP' : '') : '')];
      c.font = '600 ' + Math.round(11.5 * u) + 'px ' + MONO; c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.82)';
      const rx = W - 10 * u - G.sa.r, ty = 20 * u + G.sa.t, ly = G.game && S.score && S.auto ? Math.max(Math.min(H, W * .5625) * .16, Math.min(H, W * .5625) * 50 / 414 + 16 * u) + G.sa.t : ty, iy = ty + (st.game ? 66 * u : 0); lines.forEach((t, i) => { if (t) (i ? tx : txn)(c, t, rx, iy + i * 16 * u); });   // 遊玩中右上角是暫停鈕：資訊往下排；遊戲配置的曲名至少排在分數數字下面（全螢幕暫停時畫面變矮）
      c.textAlign = 'left'; c.font = '700 ' + Math.round(12.5 * u) + 'px ' + FONT; c.fillStyle = '#fff';
      /* 遊玩中左上角是 js/csplay.js 的評級框、分數與技能列：曲名與難度改靠右排在時間／BAR／BPM 下面 */
      const gm = !!st.game, nx = gm ? rx : 10 * u + G.sa.l, ny = gm ? iy + 4 * 16 * u + 4 * u : ly; if (gm) c.textAlign = 'right';
      const room = S.score && S.auto && !G.game ? (W - Math.min(W * .5, 420 * u)) / 2 - 40 * u : W * .35; const tk = st.title + '|' + Math.round(room) + '|' + c.font; if (st.ttlK !== tk) { let ttl = st.title; while (ttl.length > 2 && c.measureText(ttl).width > room) ttl = ttl.slice(0, -2) + '…'; st.ttlK = tk; st.ttl = ttl; } tx(c, st.ttl, nx, ny);
      c.font = '700 ' + Math.round(10.5 * u) + 'px ' + FONT; c.fillStyle = DIFF_COL[st.diff] || '#b9c2dd'; tx(c, (st.diff ? st.diff.toUpperCase() : 'CUSTOM') + (st.level ? ' ' + st.level : '') + '  ·  ' + D.total + ' NOTES', nx, ny + 16 * u);
    }
    if (S.showFps) { c.font = '600 ' + Math.round(11 * u) + 'px ' + MONO; c.textAlign = 'left'; c.fillStyle = '#9ff6a0'; const dm = st.drawMs.length ? st.drawMs.reduce((a, b) => a + b, 0) / st.drawMs.length : 0; c.fillText(Math.round(st.fps) + ' FPS · ' + dm.toFixed(1) + ' ms · ' + W + '×' + H, 10 * u + G.sa.l, H - 10 * u - G.sa.b); }
  }
  /* ---------- 進度條：密度圖、A／B、目前位置 ---------- */
  function drawSeek() {
    const c = sk, w = seek.width, h = seek.height, D = st.D;
    if (st.game) return;   // 遊玩中進度條藏著
    /* 游標沒移到下一個像素、A／B、譜面、起訖都沒變就不重畫（播放中每格只走約 0.25px） */
    const t0 = startTime(), t1 = endTime(), X = t => (t - t0) / (t1 - t0) * w, key = D ? Math.round(X(st.now)) + '|' + st.A + '|' + st.B + '|' + t0 + '|' + t1 : 1;
    if (key === st.skK && D === st.skD) return; st.skK = key; st.skD = D;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(127,140,170,.22)'; rrect(c, 0, 0, w, h, 6 * dpr); c.fill();
    if (!D) return;
    if (!st.densV || st.densD !== D || st.densW !== w || st.densK !== t0 + '|' + t1) {   // 起訖（音檔長度、音符速度）變了也要重烘，不然密度圖跟游標不同比例尺
      const o = document.createElement('canvas'); o.width = w; o.height = h; const oc = o.getContext('2d'), mx = Math.max(...D.bins, 1), bw = .5 / (t1 - t0) * w;
      oc.fillStyle = getComputedStyle(stage).getPropertyValue('--cs-dens').trim() || '#5ec9f2';
      D.bins.forEach((v, i) => { if (!v) return; const bh = h * .85 * Math.sqrt(v / mx); oc.globalAlpha = .55; oc.fillRect(X(i * .5), h - bh, Math.max(1, bw), bh); });
      st.densV = o; st.densD = D; st.densW = w; st.densK = t0 + '|' + t1;
    }
    c.drawImage(st.densV, 0, 0);
    if (st.A != null && st.B != null) { c.fillStyle = 'rgba(255,204,61,.25)'; c.fillRect(X(st.A), 0, X(st.B) - X(st.A), h); }
    c.fillStyle = '#ffcc3d'; for (const v of [st.A, st.B]) if (v != null) c.fillRect(X(v) - dpr, 0, 2 * dpr, h);
    const x = X(st.now); c.fillStyle = 'rgba(94,201,242,.35)'; c.fillRect(0, 0, x, h); c.fillStyle = '#fff'; c.fillRect(x - 1.5 * dpr, 0, 3 * dpr, h);
  }
  const seekFromX = clientX => { const r = seek.getBoundingClientRect(), f = clamp((clientX - r.left) / r.width, 0, 1); seekTo(startTime() + f * (endTime() - startTime())); };
  seek.addEventListener('pointerdown', e => { if (!st.D) return; seek.setPointerCapture(e.pointerId); st.dragging = 'seek'; seekFromX(e.clientX); });
  seek.addEventListener('pointermove', e => { if (st.dragging === 'seek' && (e.buttons || e.pointerType !== 'mouse')) seekFromX(e.clientX); });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) seek.addEventListener(k, () => { st.dragging = null; });   // 拖到一半被系統收走（切視窗、手勢）也要放開，不然之後滑鼠只是經過進度條就會跳位置

  /* ---------- 畫面上的觸控／滑鼠：點一下播放、左右拖曳快轉 ---------- */
  let drag = null;
  cv.addEventListener('pointerdown', e => { if (st.game) return; drag = { x: e.clientX, y: e.clientY, t: performance.now(), now: st.now, moved: false, idle: !!(shell && shell.layer.classList.contains('csg-idle')) }; barWake(); });
  cv.addEventListener('pointermove', e => {
    if (!drag || !st.D || st.game) return; const dx = e.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - drag.y)) { drag.moved = true; try { cv.setPointerCapture(e.pointerId); } catch (er) {} }
    if (drag.moved) seekTo(drag.now - dx / cv.getBoundingClientRect().width * 12);
  });
  cv.addEventListener('pointerup', () => { if (drag && !drag.moved && !drag.idle && performance.now() - drag.t < 400) { st.tapT = performance.now(); toggle(); } drag = null; });
  cv.addEventListener('pointercancel', () => { drag = null; });
  /* 觸控點畫面中央暫停：pointerup 暫停後大播放鈕馬上出現，同一下合成的 click 會打到它又播起來，所以剛點過畫面 0.5 秒內不理（鍵盤、真的點大播放鈕都從它自己開始，不受影響） */
  big.addEventListener('click', () => { if (performance.now() - (st.tapT || 0) < 500) return; stage.focus({ preventScroll: true }); toggle(); });

  /* ---------- 控制列 ---------- */
  const actions = {
    play: toggle, start: () => seekTo(startTime()), prevm: () => stepMeasure(-1), nextm: () => stepMeasure(1),
    A: () => { st.A = st.now; if (st.B != null && st.B <= st.A) st.B = null; updateCtl(); }, B: () => { if (st.A != null && st.now <= st.A) { ctx.toast('B 點要在 A 點之後'); return; } st.B = st.now; if (st.A == null) st.A = startTime(); S.loop = true; saveSoon(); updateCtl(); },
    loop: () => { S.loop = !S.loop; saveSoon(); updateCtl(); }, auto: () => { S.auto = !S.auto; st.autoBack = false; saveSoon(); resetSched(); updateCtl(); syncPanel(); if (!S.auto) loadGame().catch(() => {}); },
    more: () => { const m = $('.cs-ctl2'); m.hidden = !m.hidden; dirty.size = true; updateCtl(); if (!m.hidden && !shell) m.scrollIntoView({ block: 'nearest' }); }, shot: screenshot, rec: () => st.rec ? stopRec() : startRec(), full: fullscreen,
  };
  wrap.querySelectorAll('.cs-ctl [data-a]').forEach(b => b.addEventListener('click', () => { const f = actions[b.dataset.a]; if (f) f(); }));
  rateSel.addEventListener('change', () => { if (rateSel.value) setRate(+rateSel.value); });
  $('.cs-goto').addEventListener('submit', e => { e.preventDefault(); const v = +$('.cs-goto input').value; if (v > 0) gotoMeasure(v); });
  function updateCtl() {
    const pb = $('.cs-play'); pb.innerHTML = st.playing ? IC.pause : IC.play; pb.setAttribute('aria-label', st.playing ? '暫停' : '播放');
    big.hidden = st.playing || !st.D; big.innerHTML = IC.play;
    const D0 = !st.D, c2 = $('.cs-ctl2'), mb = $('.cs-cmore');   // 還沒有譜面：會動到譜面的鈕停用；更多收著時，裡面有開著的（A／B、循環、錄影）就把「更多」標起來
    [...$('.cs-bar').querySelectorAll('.cs-ctl button,.cs-ctl input')].forEach(b => { if (!/^(auto|more)$/.test(b.dataset.a) && !b.classList.contains('cs-setb')) b.disabled = D0; }); rateSel.disabled = D0;
    mb.setAttribute('aria-expanded', String(!c2.hidden)); mb.classList.toggle('on', !c2.hidden || !!st.rec || st.A != null || st.B != null);
    $('[data-a="loop"]').classList.toggle('on', !!S.loop);
    $('[data-a="auto"]').classList.toggle('on', !!S.auto);
    $('[data-a="A"]').classList.toggle('on', st.A != null); $('[data-a="B"]').classList.toggle('on', st.B != null);
    rateSel.value = SPEEDS.includes(S.rate) ? String(S.rate) : '';
    const gi = $('.cs-goto input'); if (st.D) gi.max = String(st.D.measures.length);
    msg.textContent = !st.D ? (st.loading || st.err || '選一首歌，或按「範例譜面」') : '';
    msg.hidden = !!st.D;
    if (shell) { const stop = shell.mode !== 'game' && !st.playing; if (stop !== !!shell.stop) { shell.stop = stop; dirty.size = true; } }
    syncPractice();
  }

  /* ---------- 鍵盤 ---------- */
  const onKey = e => {
    if (!root.isConnected || st.game) return;   // 遊玩中鍵盤由 js/csplay.js 接
    if (shell && e.key === 'Escape') { e.preventDefault(); shellExit(); return; }
    const a = document.activeElement, tag = a && a.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (a && a.closest && a.closest('[role="dialog"],dialog,.modal')) return;
    const k = e.key; let used = true;
    if (k === ' ' || k === 'Spacebar') toggle();
    else if (k === 'ArrowLeft') e.shiftKey ? stepMeasure(-1) : seekTo(st.now - 2);
    else if (k === 'ArrowRight') e.shiftKey ? stepMeasure(1) : seekTo(st.now + 2);
    else if (k === ',' || k === '<') stepMeasure(-1);
    else if (k === '.' || k === '>') stepMeasure(1);
    else if (k === '[') actions.A(); else if (k === ']') actions.B();
    else if (k === 'l' || k === 'L') actions.loop();
    else if (k === 'p' || k === 'P') actions.auto();
    else if (k === 'm' || k === 'M') { S.mirror = !S.mirror; saveSoon(); dirty.bg = true; syncPanel(); }
    else if (k === 'f' || k === 'F') fullscreen();
    else if (k === 'o' || k === 'O') openSet();
    else if (k === 's' || k === 'S') screenshot();
    else if (k === 'r' || k === 'R') actions.rec();
    else if (k === 'Home') seekTo(startTime());
    else if (/^[1-8]$/.test(k)) setRate(SPEEDS[+k - 1]);
    else if (k === '0') setRate(1);
    else used = false;
    if (used) e.preventDefault();
  };
  window.addEventListener('keydown', onKey);
  const onVis = () => { if (document.hidden) holdLoops([]); };   // 分頁到背景：rAF 停了、長押持續音沒人關，會一直響
  document.addEventListener('visibilitychange', onVis);

  /* ---------- 全螢幕外殼（遊玩層）：觀看與遊玩共用 ----------
     把整個畫面（.cs-stage）搬進掛在 <body> 下、蓋滿螢幕的 .csg-layer，網站其他介面全部隱藏、捲動鎖住（html.cs-gaming）；
     能用 Fullscreen API 就真的全螢幕（Android、桌面），iPhone 不支援元素全螢幕就停在「仿全螢幕」（100dvh 蓋滿）並提示加入主畫面。
     版面照螢幕長寬比與 safe-area 重算（layout）。使用者自己按 Esc／返回離開全螢幕時：觀看模式整個收起，遊玩模式暫停並跳出選單。 */
  let shell = null;
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  /* 要求全螢幕＋（遊玩時）鎖橫向。一定要在使用者手勢裡叫；不支援元素全螢幕（iPhone）時 hint＝要不要提示「加入主畫面」（只在第一次進外殼時提示） */
  function reqFs(hint) {
    const layer = shell.layer, req = layer.requestFullscreen || layer.webkitRequestFullscreen;
    const ok = () => { if (!shell) return; shell.fs = true; dirty.size = true; if (shell.mode === 'game' && S.lockLand && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); };
    if (req) { try { const r = req.call(layer, { navigationUI: 'hide' }); if (r && r.then) r.then(ok, () => {}); else ok(); } catch (e) {} }
    else if (hint && !(navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches))) {
      const h = mk('div', 'csg-a2hs'); h.textContent = '這個瀏覽器不支援全螢幕，已改用蓋滿畫面的模式；想要真正全螢幕，可用「分享 → 加入主畫面」從主畫面開啟本站。';
      layer.appendChild(h); setTimeout(() => h.remove(), 5000);
    }
  }
  function shellEnter(mode) {
    if (shell) {
      const was = shell.mode; shell.mode = mode; shell.layer.classList.toggle('csg-game', mode === 'game'); dirty.size = true;
      /* 結算的「看自動演奏」：沿用遊玩的外殼直接換成觀看（不先退出全螢幕再要求：兩個非同步動作會互相打架，晚到的退出會把新外殼收掉）；遊玩時鎖的橫向放開、控制列叫出來 */
      if (was === 'game' && mode !== 'game') { try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {} barWake(); updateCtl(); }
      if (mode === 'game' && !shell.fs) reqFs();   // 遊玩中使用者自己退出全螢幕（Esc／返回）後按繼續、重來（js/csplay.js 在那個手勢裡叫 E.shell('game')）：再要求一次全螢幕與鎖橫向，不重複提示
      return shell.layer;
    }
    const sx = window.scrollX, sy = window.scrollY;   // html.cs-gaming（overflow:hidden、height:100%）會把捲動位置歸零：先記下來，離開時捲回去
    const layer = mk('div', 'csg-layer' + (mode === 'game' ? ' csg-game' : ''));
    const probe = mk('div', 'csg-safe'); probe.setAttribute('aria-hidden', 'true'); layer.appendChild(probe);
    const ph = document.createComment('cs-stage'); stage.before(ph); layer.insertBefore(stage, probe);
    document.body.appendChild(layer); document.documentElement.classList.add('cs-gaming');
    if (!dlg.hidden) layer.appendChild(dlg);   // 設定視窗開著時進全螢幕：視窗跟著搬進外殼（body 其他東西在外殼裡看不到）
    shell = { layer, probe, ph, mode, fs: false, sx, sy, rq: performance.now() };
    reqFs(1);
    layer.addEventListener('pointermove', barWake); layer.addEventListener('pointerdown', barWake);
    stage.focus({ preventScroll: true }); barWake(); updateCtl(); dirty.size = true;
    return layer;
  }
  function shellExit() {
    if (!shell) return; const sh = shell, wasFs = fsEl() === sh.layer; shell = null;
    clearTimeout(st.barT);
    try { if (fsEl() === sh.layer) { const x = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (x && x.catch) x.catch(() => {}); } } catch (e) {}
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
    if (dlg.parentNode === sh.layer) document.body.appendChild(dlg);   // 設定視窗開著時離開全螢幕：搬回 body，視窗不關
    sh.ph.replaceWith(stage); sh.layer.remove(); document.documentElement.classList.remove('cs-gaming');
    if (!st.disposed) {   // 捲回進外殼前的位置、焦點還給畫面（鍵盤可以直接按空白鍵再來）；真的全螢幕退出有過場，下一格再捲一次
      const back = () => { try { window.scrollTo({ left: sh.sx, top: sh.sy, behavior: 'instant' }); } catch (e) { window.scrollTo(sh.sx, sh.sy); } };
      back(); requestAnimationFrame(back); if (wasFs) document.addEventListener('fullscreenchange', back, { once: true }); stage.focus({ preventScroll: true });
    }
    if (st.autoBack) { st.autoBack = false; if (st.playing) pause(); S.auto = false; resetSched(); saveSoon(); syncPanel(); }
    st.dprCap = 0; dirty.size = true; updateCtl();
  }
  /* 觀看模式全螢幕：控制列播放中 2.5 秒沒動就收起，點一下畫面再出現（那一下不會暫停） */
  function barWake() {
    if (!shell) return; shell.layer.classList.remove('csg-idle'); clearTimeout(st.barT);
    if (shell.mode !== 'game' && S.barHide) st.barT = setTimeout(() => { if (shell && st.playing && !stage.querySelector('.cs-bar:hover')) shell.layer.classList.add('csg-idle'); }, 2500);
  }
  function fullscreen() { if (st.game) return; if (shell) shellExit(); else shellEnter('watch'); }
  const onFs = () => {
    dirty.size = true;
    /* Safari（iPad）進出全螢幕有過場動畫：動畫中量到的畫布位置是中間值，之後尺寸不再變就不會重量，觸點會整片偏掉。過場後再量兩次 */
    st.cvRect = null; clearTimeout(st.fsT1); clearTimeout(st.fsT2);
    st.fsT1 = setTimeout(() => { st.cvRect = null; dirty.size = true; }, 350);
    st.fsT2 = setTimeout(() => { st.cvRect = null; dirty.size = true; }, 900);
    if (shell && shell.fs && fsEl() !== shell.layer) {
      shell.fs = false;
      if (!fsEl() && performance.now() - shell.rq < 500) return;   // 保險：剛建好外殼時才到的「離開全螢幕」是前一個外殼的退出（不是使用者按的），不拿來收新外殼，當成仿全螢幕繼續
      if (st.game) st.game.pause(); else shellExit();
    }
  };
  document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
  window.addEventListener('orientationchange', onFs);
  /* 位置變了但尺寸沒變（工具列收合、視覺視窗捲動）ResizeObserver 不會通知：清掉快取，下次觸點重新量 */
  const dropRect = () => { st.cvRect = null; };
  if (window.visualViewport) { visualViewport.addEventListener('resize', dropRect); visualViewport.addEventListener('scroll', dropRect); }
  window.addEventListener('scroll', dropRect, true);

  /* ---------- 遊玩模式（js/csplay.js，關掉 AUTO 時預先載） ---------- */
  /* 趣味模式（js/csfun.js）：練習分頁打開才載。音符變換要重算譜面（照原始解析結果重新 prepare，時間位置、A／B 點不動） */
  let funMod = null, funP = null;
  const loadFun = () => funP || (funP = import(new URL('/js/csfun.min.js?v=b6b2613111', location.origin).href).then(m => (funMod = m)).catch(e => { funP = null; throw e; }));
  function funFx() { const k = st.fun.note; return k && funMod ? ch => funMod.funChart(ch, k) : null; }
  function funSet(k, v) {
    if (st.game) return;
    st.fun[k] = v;
    if (k === 'note' && st.sc) { const t = st.now, A = st.A, B = st.B; st.D = prepare(st.sc, funFx()); st.A = A; st.B = B; seekTo(t); updateCtl(); }
    if (k === 'spd') resetSched();
    dirty.bg = true; renderInfo();
  }
  let gameMod = null, gameP = null;
  const loadGame = () => gameP || (gameP = import(new URL('/js/csplay.min.js?v=10e919d1fe', location.origin).href).then(m => (gameMod = m)).catch(e => { gameP = null; throw e; }));
  const E = {
    st, cv, stage, get S() { return S; }, get D() { return st.D; }, get G() { return G; }, W: () => W, H: () => H, dpr: () => dpr,
    lanesAt, hitFx, rr: rrect, drawCombo, hudFont: () => !!st.hudFont, startTime, endTime, seekTo, dirtySize: () => { dirty.size = true; },
    timeAt: ts => st.playing ? clkAt(ts) : st.now, evTime, tx, txn,
    /* 打擊音：AudioBuffer 預先合成好、每種音量一個預建的 GainNode，按下只建一個 BufferSource 立刻播 */
    sound: (k, vol) => { const ac = st.ac || ensureAC(); if (!ac || S.hit === 'off') return; const s = sounds(); const b = s && sndOf(s, k); if (!b) return; const key = k + vol;
      let g = (st.gpool || (st.gpool = {}))[key]; if (!g || g.context !== ac) { g = st.gpool[key] = ac.createGain(); g.gain.value = vol; g.connect(st.hitGain); }
      const src = ac.createBufferSource(); src.buffer = b; src.connect(g); src.start(0); },
    unlock: unlockAudio,
    beep: hi => { const ac = st.ac || ensureAC(); const s = ac && sounds(); if (s) blip(hi ? s.metHi : s.met, ac.currentTime, .9); },
    prewarm: () => { const ac = ensureAC(); if (!ac) return; sounds(); const P = st.gpool || (st.gpool = {}); for (const k of ['tap', 'crit', 'flick', 'tick']) for (const v of [1, .55]) if (!P[k + v]) { const g = P[k + v] = ac.createGain(); g.gain.value = v; g.connect(st.hitGain); } },
    rect: () => st.cvRect && st.cvRect.width ? st.cvRect : (st.cvRect = cv.getBoundingClientRect()),
    refreshRect: () => { const r = cv.getBoundingClientRect(); if (r.width) st.cvRect = r; },
    setOffset: v => { set('offset', clamp(Math.round(v), -400, 800)); syncPanel(); if (!shell) ctx.toast(F('延遲校正設為 {0} ms', S.offset)); },   // 外殼裡 toast 看不到；暫停選單那一列、結算的「已套用」已經顯示新值
    audioMode: () => audioMode(),
    outLat: () => outLat(),
    rawPlay: () => { if (st.game) play(); }, rawPause: () => { st.waWait = false; if (st.playing) { st.playing = false; waStop(); if (st.audio) try { st.audio.pause(); } catch (e) {} updateCtl(); } },
    shell: mode => shellEnter(mode), shellExit,
    done: (silent, keep) => { st.game = null; st.dprCap = 0; waStop(); st.waWait = false;   /* 解碼好的音檔留著：重打同一首不用再等（換歌或關掉模擬器才放掉） */ if (!keep) shellExit(); resetSched(); updateCtl(); },   // keep：結算按「看自動演奏」，外殼留著給 replay 直接換成觀看
    /* 結算的「看自動演奏」（E.replay）＝看一次自動演奏，不是重播玩家自己的輸入：AUTO 只是暫時打開（不存），離開觀看畫面時關回去，下次按播放還是遊玩；中途自己切了 AUTO 就照使用者的 */
    replay: () => { S.auto = st.autoBack = true; resetSched(); syncPanel(); updateCtl(); seekTo(startTime()); shellEnter('watch'); play(); },
    setSpeed: v => { set('speed', clamp(Math.round(v * 10) / 10, 1, 12)); syncPanel(); },   // 暫停選單的速度鈕。速度每格現算（leadTime），不必重排版面；判定照譜面時間，不受影響
    loopAB: () => S.loop && st.A != null && st.B > st.A + .2 ? [st.A, st.B] : null,   // 練習分頁設好的 A／B 段：遊玩模式（js/csplay.js 的 enter）只打這一段、過 B 點就結算；時鐘那邊的循環只給觀看模式（clock 的 !st.game）
  };
  /* 自動演奏播完：結算畫面（全 Perfect＋設定的隊伍技能） */
  function autoRes() {
    loadGame().then(m => {
      if (st.disposed || !st.D) return; if (st.resEl) st.resEl.remove();
      const again = () => { st.resEl = null; seekTo(startTime()); play(); };
      st.resEl = m.autoResult(E, { retry: again, replay: again, exit: () => { st.resEl = null; shellExit(); } });
    }).catch(() => {});
  }
  /* 第一次進遊玩：先選判定寬鬆度（之後記住，設定裡可改） */
  const JSRC = '遊戲標準數值參考社群實測與 Sonolus 開源重製引擎，非官方';
  function pickJudge(then) {
    const box = mk('div', 'csr cs-jpick'); box.setAttribute('data-nogl', ''); box.innerHTML = '<div class="csr-card" role="dialog" aria-modal="true" aria-label="判定要多寬？"><div class="csr-ttl">判定要多寬？</div><p class="csr-note">之後可在「設定 → 常用」改。</p><div class="csr-btns"></div><p class="csr-note"></p></div>';
    box.querySelector('.csr-btns+.csr-note').textContent = JSRC;
    const bb = box.querySelector('.csr-btns');
    [['game', '遊戲標準', '照音符種類分開的窗，接近遊戲'], ['easy', '寬鬆', 'Perfect ±60ms'], ['easier', '更寬鬆', 'Perfect ±75ms']].forEach(([v, n, h], i) => {
      const b = mk('button', i ? '' : 'p'); b.type = 'button'; b.innerHTML = '<b></b><small></small>'; b.querySelector('b').textContent = n; b.querySelector('small').textContent = h;
      b.addEventListener('click', () => { S.judgeLv = v; S.judgePicked = true; saveSoon(); syncPanel(); box.remove(); then(); }); bb.appendChild(b);
    });
    /* 固定在螢幕中央、掛在 body（全螢幕時掛在外殼）：以前疊在舞台裡，手機捲下去時標題被頁首蓋住。點旁邊或 Esc 取消 */
    box.addEventListener('click', e => { if (e.target === box) box.remove(); });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.remove(); } });
    if (st.jpick) st.jpick.remove(); st.jpick = box;
    (shell ? shell.layer : document.body).appendChild(box); try { bb.firstChild.focus({ preventScroll: true }); } catch (e) {}
  }
  function startGame() {
    if (!S.judgePicked) { pickJudge(startGame); return; }
    if (st.resEl) { st.resEl.remove(); st.resEl = null; }
    if (st.rec) stopRec();
    unlockAudio(); waLoad();   // 倒數的 3 秒裡先把音樂解碼好
    const go = () => { if (st.disposed || st.game || !st.D) return; st.game = gameMod.createGame(E); st.game.enter(); updateCtl(); };
    if (gameMod) go(); else loadGame().then(go, () => ctx.toast('遊玩模式載入失敗，請檢查網路後再試'));
  }

  /* ---------- 截圖、錄影 ---------- */
  const baseName = () => 'chartsim-' + (st.song ? st.song.id + '-' + st.diff : 'custom') + '-' + fmt(Math.max(0, st.now)).replace(':', 'm') + 's';
  const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  function screenshot() {
    if (!st.D) { ctx.toast('還沒有譜面'); return; }
    const o = document.createElement('canvas'); o.width = W; o.height = H; const oc = o.getContext('2d'); oc.drawImage(bgc, 0, 0); oc.drawImage(cv, 0, 0);   // 背景在另一層：合成一張
    try { o.toBlob(b => { if (!b) { ctx.toast('截圖失敗'); return; } download(b, baseName() + '.png'); ctx.toast('已下載截圖'); }, 'image/png'); } catch (e) { ctx.toast('截圖失敗（背景圖不允許匯出時，換成漸層背景再試）'); }
  }
  function startRec() {
    if (!st.D) { ctx.toast('還沒有譜面'); return; }
    /* 錄影時音樂改用解碼好的 AudioBuffer 在 AudioContext 上播（跟打擊音同一個時鐘、樣本對齊），影片裡譜面、音樂、打擊音才不會越錄越偏。還沒解碼好先等 */
    if (S.rate === 1 && st.audioOk && st.audioCors && (!st.wa || st.wa.buf === undefined)) {
      waLoad(); if (st.wa && st.wa.p && !st.recWait) { st.recWait = true; ctx.toast('準備音源中…'); st.wa.p.then(() => { st.recWait = false; if (!st.rec) startRec(); }); }
      return;
    }
    if (st.playing && !st.ws) pause();   // 正在用 <audio> 播：先停，下面開始錄影時改由 AudioBuffer 從同一個位置接著播
    /* 錄影不卡：畫布像素密度最多 1.5（2× 的 iPad 畫面編碼太重會掉格），開始擷取前就先套用（錄到一半改解析度會弄壞影片） */
    if (!(S.dpr > 0) && dpr > 1.5) { st.dprCap = 1.5; layout(); }
    if (!cv.captureStream || typeof MediaRecorder === 'undefined') { ctx.toast('這個瀏覽器不支援錄影（請用電腦版 Chrome、Edge 或 Firefox）'); return; }
    const ac = ensureAC(); const vt = cv.captureStream(Math.min(60, S.fps || 60)).getVideoTracks(), tracks = vt.slice();
    if (ac) {
      if (!st.recDest) { st.recDest = ac.createMediaStreamDestination(); st.master.connect(st.recDest); }
      if (st.audio && st.audioCors && !st.mes) {
        try { st.mes = ac.createMediaElementSource(st.audio); st.musGain = ac.createGain(); st.mes.connect(st.musGain); st.musGain.connect(st.master); st.audio.volume = 1; applyVol(); } catch (e) { st.mes = null; }
      }
      tracks.push(...st.recDest.stream.getAudioTracks());
    }
    /* 預設 MP4（手機、剪輯軟體、社群都能直接用）：Safari、新版 Chrome／Edge 支援；瀏覽器不支援 MP4 時退回 WebM 並提示 */
    const MP4 = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'], WEBM = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const types = S.recFmt === 'webm' ? WEBM.concat(MP4) : MP4.concat(WEBM);
    const type = types.find(t => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
    let r; try { r = new MediaRecorder(new MediaStream(tracks), type ? { mimeType: type, videoBitsPerSecond: 8e6 } : undefined); } catch (e) { ctx.toast('無法開始錄影'); return; }
    st.recChunks = []; r.ondataavailable = e => { if (e.data && e.data.size) st.recChunks.push(e.data); };
    r.onstop = () => { vt.forEach(t => t.stop());   // 畫面擷取每次錄影新開一條，錄完就關（聲音那條 recDest 會重複用，不關）
      const blob = new Blob(st.recChunks, { type: r.mimeType || type || 'video/webm' }); download(blob, baseName() + (/mp4/.test(r.mimeType || type) ? '.mp4' : '.webm')); ctx.toast(st.audio && !st.mes ? '已下載錄影（這個音源不能錄進影片，只有打擊音）' : '已下載錄影'); };
    if (S.recFmt !== 'webm' && !/mp4/.test(r.mimeType || type)) ctx.toast('這個瀏覽器不能錄 MP4，改錄 WebM（Safari 或新版 Chrome／Edge 可以錄 MP4）');
    r.start(500); st.rec = r; st.recT0 = performance.now(); st.recS = -1; recDot.hidden = false; $('.cs-recb').innerHTML = IC.stop; $('.cs-recb').classList.add('on');
    if (!st.playing) play();
  }
  function stopRec() { const r = st.rec; st.rec = null; if (!st.game && st.dprCap) { st.dprCap = 0; dirty.size = true; } recDot.hidden = true; $('.cs-recb').innerHTML = IC.rec; $('.cs-recb').classList.remove('on'); try { r.stop(); } catch (e) {} updateCtl(); }

  /* ===================== 設定視窗 =====================
     設定不再是畫面旁邊的分頁卡片，而是按「設定」打開的視窗（role=dialog）：左邊分類（手機在上面一排）、右邊內容，最上面可以搜尋所有分類的設定。
     看電腦版時掛在 <body>；全螢幕外殼（shell）裡掛在 .csg-layer 裡（body 其他東西在外殼裡是隱藏的）。遊玩中（st.game）不開。 */
  const dlg = mk('div', 'csd'); dlg.hidden = true; dlg.setAttribute('data-nogl', '');
  dlg.innerHTML = '<div class="csd-bd"></div>' +
    '<div class="csd-win" role="dialog" aria-modal="true" aria-labelledby="csdTitle" tabindex="-1">' +
      '<div class="csd-head"><h2 class="csd-t" id="csdTitle">' + IC.gear + '<span>模擬器設定</span></h2>' +
        '<label class="csd-search">' + IC.search + '<input class="mk-in csd-q" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="搜尋設定（例如：速度、音量、判定）" aria-label="搜尋設定"></label>' +
        '<button type="button" class="csd-x" aria-label="關閉設定" title="關閉（Esc）">' + IC.x + '</button></div>' +
      '<div class="csd-main"><nav class="csd-nav" role="tablist" aria-label="設定分類"></nav><div class="csd-body"><div class="csd-pane" role="tabpanel" aria-labelledby="csdTitle"></div></div></div>' +
      '<div class="csd-foot"><span class="csd-gs"></span><span class="csd-fb"></span></div>' +
    '</div>';
  const win = dlg.querySelector('.csd-win'), tabsEl = dlg.querySelector('.csd-nav'), pane = dlg.querySelector('.csd-pane'), dBody = dlg.querySelector('.csd-body'), dq = dlg.querySelector('.csd-q');
  let tab = 'play'; try { const t = localStorage.getItem(KEY + '-tab'); tab = OLD_TAB[t] || t || 'play'; } catch (e) {}   // 舊版的分頁值（live／adv）換成新分類
  if (!CATS.some(t => t[0] === tab)) tab = 'play';
  const pickTab = k => { tab = k; try { localStorage.setItem(KEY + '-tab', k); } catch (e) {} if (dq.value) dq.value = ''; dBody.scrollTop = 0; buildPane(); };
  CATS.forEach(([k, n, ic]) => {
    const b = mk('button', 'csd-cat'); b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.k = k; b.innerHTML = svg(ic) + '<span></span>'; b.querySelector('span').textContent = n;
    b.addEventListener('click', () => pickTab(k)); tabsEl.appendChild(b);
  });
  /* 分類列：上下（手機：左右）方向鍵換分類 */
  tabsEl.addEventListener('keydown', e => {
    const d = /^(ArrowDown|ArrowRight)$/.test(e.key) ? 1 : /^(ArrowUp|ArrowLeft)$/.test(e.key) ? -1 : 0; if (!d) return;
    e.preventDefault(); const i = (CATS.findIndex(t => t[0] === tab) + d + CATS.length) % CATS.length; pickTab(CATS[i][0]);
    const b = tabsEl.querySelector('[data-k="' + CATS[i][0] + '"]'); if (b) b.focus();
  });
  let dqT = 0; dq.addEventListener('input', () => { clearTimeout(dqT); dqT = setTimeout(() => { dBody.scrollTop = 0; buildPane(); }, 120); });
  dlg.querySelector('.csd-bd').addEventListener('click', () => closeSet());
  dlg.querySelector('.csd-x').addEventListener('click', () => closeSet());
  /* 焦點留在視窗裡（Tab／Shift+Tab 繞圈）；Esc 先清搜尋、再關視窗 */
  const focusables = () => [...win.querySelectorAll('button,input,select,textarea,a[href],[tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.type !== 'file' && (x.offsetWidth || x.offsetHeight || x.getClientRects().length));
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); if (dq.value && document.activeElement === dq) { dq.value = ''; buildPane(); } else closeSet(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables(); if (!f.length) { e.preventDefault(); return; }
    const a = document.activeElement, i = f.indexOf(a);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
  });
  let dlgFrom = null;
  function openSet(cat) {
    if (st.game || st.disposed) return;
    if (cat && CATS.some(t => t[0] === cat)) { tab = cat; dq.value = ''; }
    const host = shell ? shell.layer : document.body; if (dlg.parentNode !== host) host.appendChild(dlg);
    const wasOpen = !dlg.hidden; dlgFrom = wasOpen ? dlgFrom : document.activeElement;
    dlg.hidden = false; document.documentElement.classList.add('csd-open'); buildPane();
    if (!wasOpen) { dBody.scrollTop = 0; const b = tabsEl.querySelector('.on') || win; try { b.focus({ preventScroll: true }); } catch (e) { b.focus(); } }
  }
  function closeSet() {
    if (dlg.hidden) return; if (st.calStop) st.calStop(); clearTimeout(dqT);
    dlg.hidden = true; document.documentElement.classList.remove('csd-open'); dq.value = ''; pane.innerHTML = ''; practiceEls = null;
    const f = dlgFrom; dlgFrom = null; if (f && f.isConnected && f.focus) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
  }
  wrap.querySelectorAll('.cs-setb').forEach(b => b.addEventListener('click', () => openSet()));
  const get = k => k.includes('.') ? S.col[k.split('.')[1]] : S[k];
  function set(k, v, kind) {
    if (k[0] === '_') return;
    if (k.includes('.')) S.col[k.split('.')[1]] = v; else S[k] = v;
    saveSoon();
    if (kind === 'size') dirty.size = true; else if (kind === 'bg') dirty.bg = true; else if (kind === 'sprite') { dirty.sprites = true; dirty.bg = true; }
    if (k === 'rate') setRate(v); if (/Vol$/.test(k)) applyVol(); if (k === 'hit') st.soundKey = '';
    if (k === 'speed' && st.fun.spd) { st.fun.spd = 0; renderInfo(); }   // 自己調了音符速度：趣味模式的速度覆寫就不再套用
    if (k === 'speed' || k === 'auto') resetSched(); if (k === 'auto') { st.autoBack = false; if (!v) loadGame().catch(() => {}); }
    if (k === 'dpr') dirty.size = true;
    if (k === 'gameLayout') buildPane();
    if (k === 'hit' || k === 'judgeLv' || k.indexOf('col.') === 0) footSync();
  }
  /* 欄位產生器 */
  const row = (label, ctl, hint) => { const r = mk('label', 'cs-row'); const t = mk('span', 'cs-l'); t.textContent = label; r.appendChild(t); r.appendChild(ctl); if (hint) { const h = mk('small', 'cs-h'); h.textContent = hint; r.appendChild(h); } return r; };
  function range(k, label, min, max, step, kind, unit, hint) {
    const box = mk('span', 'cs-rg'), i = mk('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = get(k); i.dataset.k = k;
    const o = mk('output'); const show = () => { o.textContent = (+i.value).toFixed(step < 1 ? (step < .1 ? 2 : 1) : 0) + (unit || ''); };
    show(); i.addEventListener('input', () => { set(k, +i.value, kind); show(); }); box.append(i, o); return row(label, box, hint);
  }
  function toggleRow(k, label, kind, hint) { const i = mk('input'); i.type = 'checkbox'; i.checked = !!get(k); i.dataset.k = k; i.addEventListener('change', () => set(k, i.checked, kind)); const r = row(label, i, hint); r.classList.add('cs-ck'); return r; }
  function chips(k, label, opts, kind) {
    const box = mk('span', 'mk-chips cs-chips');
    for (const [v, n] of opts) { const b = mk('button', 'mk-chip' + (get(k) === v ? ' on' : '')); b.type = 'button'; b.textContent = n; b.dataset.v = v; b.addEventListener('click', () => { set(k, v, kind); box.querySelectorAll('.mk-chip').forEach(x => x.classList.toggle('on', x.dataset.v === String(v))); }); box.appendChild(b); }
    const r = mk('div', 'cs-row cs-row-chips'); const t = mk('span', 'cs-l'); t.textContent = label; r.append(t, box); return r;
  }
  function color(k, label) { const i = mk('input'); i.type = 'color'; i.value = get(k); i.dataset.k = k; i.addEventListener('input', () => set(k, i.value, /^col\.(bg1|bg2|stage|lane|judge)$/.test(k) ? 'bg' : 'sprite')); const r = row(label, i); r.classList.add('cs-colr'); return r; }
  const head = t => { const h = mk('div', 'cs-sec'); h.textContent = t; return h; };
  function btn(label, fn, cls) { const b = mk('button', 'mk-btn ' + (cls || '')); b.type = 'button'; b.textContent = label; b.addEventListener('click', fn); return b; }
  const noteP = t => { const n = mk('p', 'mk-note'); n.textContent = t; return n; };
  /* iPhone／iPad 的 Safari 預設把網頁限制在 60fps；ProMotion 機型（iPad Pro、iPhone 13 Pro 以後的 Pro）要關掉一個功能旗標才會跑 120Hz */
  const HZ_STEPS = ['iOS 18 以後：設定 → App → Safari → 進階 → 功能旗標，關掉「Prefer Page Rendering Updates near 60fps」',
    'iOS 17 以前：設定 → Safari → 進階 → 實驗性功能，關掉同名的選項',
    '關掉「低耗電模式」（開著會鎖 60fps）',
    '設定 → 輔助使用 → 動作，關掉「限制影格速率」',
    '改完把 Safari 完全關掉再重開（加到主畫面的也一樣），設定裡的 FPS 上限選 120 或不限'];
  function hzHelp() {
    const d = mk('details', 'cs-hz'), s = mk('summary'); s.textContent = 'iPhone／iPad 開啟 120Hz 教學'; d.appendChild(s);
    const ol = mk('ol'); HZ_STEPS.forEach(t => { const li = mk('li'); li.textContent = t; ol.appendChild(li); }); d.appendChild(ol);
    d.appendChild(noteP('只有 ProMotion 螢幕的機型（iPad Pro、iPhone 13 Pro 以後的 Pro 機型）能到 120Hz。目前量到：' + (st.fps ? Math.round(st.fps) + ' fps' : '播放後才量得到')));
    return d;
  }
  /* 在 iPhone／iPad 播放時一直只有 60fps：提示一次（每次開頁最多一次，按過「不再提醒」就不提示） */
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let hzTipT = 0, hzTipped = false; try { hzTipped = localStorage.getItem(KEY + '-hztip') === '1'; } catch (e) {}
  function hzTip() {
    if (hzTipped || !IOS || !st.playing || !st.fps) return;
    if (st.fps > 52 && st.fps < 66) { if (!hzTipT) hzTipT = performance.now(); else if (performance.now() - hzTipT > 6000) { hzTipped = true; ctx.toast('畫面只有 60fps：iPad Pro／iPhone Pro 可在設定 → App → Safari → 進階 → 功能旗標，關掉「Prefer Page Rendering Updates near 60fps」開到 120Hz（模擬器設定 → 進階有完整教學）'); } }
    else hzTipT = 0;
  }
  /* 視窗底部：一鍵照遊戲＋全部恢復預設（每個分類都看得到） */
  const gameOn = () => LOOK.every(x => JSON.stringify(S[x]) === JSON.stringify(DEF[x])) && S.hit === 'game' && S.judgeLv === 'game' && Object.keys(COLORS).every(c => S.col[c] === COLORS[c]);
  const gsEl = dlg.querySelector('.csd-gs'), fbEl = dlg.querySelector('.csd-fb');
  /* 一鍵照遊戲：外觀項（LOOK）回預設＝遊戲配置、遊戲音符素材與預設背景，再把打擊音與判定換回遊戲的；速度、校正、按鍵、隊伍不動 */
  const gameB = btn('全部照遊戲', () => { const base = JSON.parse(JSON.stringify(S)); for (const x of LOOK) base[x] = JSON.parse(JSON.stringify(DEF[x])); S = clean(Object.assign(base, { hit: 'game', judgeLv: 'game', col: Object.assign({}, COLORS) })); saveSoon(); dirty.size = dirty.sprites = dirty.bg = true; buildPane(); updateCtl(); ctx.toast('已改回照遊戲'); });
  fbEl.append(gameB,
    btn('全部恢復預設', () => { if (!confirm('所有自訂設定都會恢復預設，確定嗎？')) return; S = clean({}); saveSoon(); dirty.size = dirty.sprites = dirty.bg = true; setRate(S.rate); applyVol(); buildPane(); updateCtl(); }),
    btn('完成', () => closeSet(), 'p'));
  function footSync() { const on = gameOn(); gsEl.textContent = on ? '外觀、打擊音與判定都照遊戲' : '外觀、打擊音或判定有改過'; gameB.classList.toggle('p', !on); fbEl.lastChild.classList.toggle('p', on); }
  let practiceEls = null;
  /* 各分類的內容（add 依序加進目前的容器）；搜尋時每個分類都建一次再篩 */
  function buildCat(cat, add) {
    if (cat === 'play') {
      const cal = mk('details', 'cs-hz cs-calb'); cal.innerHTML = '<summary>跟著拍子校正</summary>'; cal.appendChild(calibrator());
      add(toggleRow('auto', '自動演奏（關掉＝遊玩）'),
        range('speed', '音符速度', 1, 12, .1, null, '', '數字越大落得越快'),
        range('offset', '時機調整（音訊）', -400, 800, 1, null, ' ms', '聲音比畫面晚聽到時調大'), cal);
      if (!dq.value) add(range('musVol', 'BGM 音量', 0, 100, 1, null, '%'), range('hitVol', 'SE 音量（打擊音）', 0, 100, 1, null, '%'));   // 搜尋時只列「音量與音效」那一份
      add(judgeBox(), btn('開始遊玩', () => { closeSet(); if (S.auto) { set('auto', false); syncPanel(); updateCtl(); } play(); }, 'p'));
    } else if (cat === 'touch') {
      add(head('觸控'), ...(S.gameLayout ? [range('playW', '軌道寬度', 80, 100, 1, 'size', '%', '遊玩時判定線上 12 軌的總寬（預設：平板約畫面寬 90%、手機照遊戲比例）；觸控範圍跟著畫面上的軌道')] : []), range('touchH', '觸控區高度', 0, 80, 1, null, '%', '判定帶往判定線上方延伸多高（軌道高度的百分比，預設一半）；往下一直到畫面底邊（只留手勢條），帶子外的按下不算'), range('touchW', '觸控軌道寬度', 70, 150, 1, null, '%', '大於 100% 時每顆音符左右的判定範圍加寬，小於 100% 時縮窄（手指對應的軌道位置不變）'),
        chips('touchMap', '觸控換算', [['full', '全螢幕寬度'], ['lane', '跟畫面軌道一致']]), range('laneTol', '軌道邊界寬容', 0, 1, .05, null, ' 軌', '手指落在兩軌交界時，左右各多算這麼寬'),
        head('觸控顯示'), toggleRow('touchFb', '顯示觸控點回饋', null, '手指位置的圓圈、按著的軌道發亮與觸控區上緣'), toggleRow('touchGrid', '顯示觸控區', null, '淡淡標出收觸點的判定帶與 12 軌分隔線，方便對位'),
        toggleRow('touchDots', '顯示觸控點', null, '每次按下都短暫標出手指位置、換算到的那一軌（黃色）與軌道編號，方便確認網站以為你按在哪裡'),
        toggleRow('missWhy', '顯示漏判原因', null, '沒打到音符時，在手指位置短暫標出原因（帶外、邊緣、無音符、太早、太晚、沒撥、方向錯），方便回報問題'));
      add(head('鍵盤'));
      const kr = mk('label', 'cs-row'); kr.innerHTML = '<span class="cs-l">鍵盤（12 軌）</span><input class="mk-in" maxlength="12" autocomplete="off" spellcheck="false" aria-label="12 軌對應的按鍵"><small class="cs-h">由左到右 12 個鍵，不能重複；空白鍵或 Esc 暫停</small>';
      const ki = kr.querySelector('input'); ki.value = S.keys; ki.addEventListener('change', () => { const t = ki.value.toLowerCase(); if ([...t].length === 12 && new Set(t).size === 12 && !/\s/.test(t)) { set('keys', t); ctx.toast(F('鍵盤改成「{0}」', t)); } else { ki.value = S.keys; ctx.toast('要剛好 12 個不重複的鍵'); } }); add(kr);
      add(head('問題回報'), toggleRow('diag', '錄製診斷記錄（回報問題用）', null, '遊玩時在記憶體裡記下觸控事件、換算到的軌道、每顆的判定與畫面更新間隔；結算畫面與暫停選單可下載診斷檔或複製摘要。只含裝置與瀏覽器資訊和這一局的設定，不含個人資料，也不會自動上傳'));
    } else if (cat === 'view') {
      add(head('版面與透視'), toggleRow('gameLayout', '遊戲配置', 'size', '照遊戲內版面：判定線位置、透視、軌道寬度與頂端、combo 位置都用遊戲的比例；關掉才能自己調下面四項'));
      if (!S.gameLayout) add(range('laneW', '軌道寬度', 30, 100, 1, 'size', '%'), range('persp', '透視角度', 0, 95, 1, 'size', '%', '0＝正上方俯視、越大越有遠近感'),
        range('judgeY', '判定線位置', 50, 95, 1, 'size', '%'), range('topY', '軌道頂端', 0, 40, 1, 'size', '%'));
      add(toggleRow('mirror', '鏡像（左右翻轉）', 'bg'),
        range('hidden', 'Hidden（下方遮罩）', 0, 70, 1, null, '%', '音符在接近判定線前消失'), range('sudden', 'Sudden（上方遮罩）', 0, 70, 1, null, '%', '音符要落到一半才出現'),
        head('軌道與判定線'), range('stageA', '軌道不透明度', 0, 100, 1, 'bg', '%'), chips('laneStyle', '軌道線樣式', Object.entries(LANE_N), 'bg'), range('laneA', '軌道線濃度', 0, 100, 1, 'bg', '%'), range('laneEvery', '每幾軌一條線', 1, 4, 1, 'bg', ''),
        toggleRow('stageEdge', '軌道外框', 'bg'), range('judgeW', '判定線粗細', 20, 400, 5, 'bg', '%'), toggleRow('judgeGlow', '判定線發光', 'bg'),
        head('背景'), chips('bg', '背景', Object.entries(BG_N), 'bg'), range('bgDim', '背景亮度', 0, 100, 1, 'bg', '%'), color('col.bg1', '背景色 1'), color('col.bg2', '背景色 2（漸層）'), range('bgAng', '漸層角度', 0, 360, 5, 'bg', '°'),
        range('bgBlur', '模糊', 0, 80, 1, 'bg', ''));
      const up = mk('label', 'mk-btn cs-upimg'); up.innerHTML = '選一張圖當背景<input type="file" accept="image/*" hidden>';
      up.querySelector('input').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) loadBgImage(f); });
      const r = mk('div', 'cs-row cs-btns'); r.append(up, btn('移除自訂圖片', () => { bgImg = null; try { localStorage.removeItem(KEY_IMG); } catch (e) {} if (S.bg === 'image') S.bg = 'jacket'; saveSoon(); dirty.bg = true; buildPane(); }));
      add(r, noteP('自訂圖片只存在這台瀏覽器（縮到 1600px 以內），不會上傳。'));
    } else if (cat === 'look') {
      add(head('素材與形狀'), chips('skin', '音符素材', [['game', '遊戲素材'], ['site', '本站自繪']], 'sprite'), chips('theme', '自繪主題', Object.entries(THEME_N), 'sprite'),
        chips('noteShape', '音符形狀', [['theme', '照主題'], ['round', '圓角']], 'sprite'), range('noteR', '圓角大小', 0, 100, 5, 'sprite', '%', '音符素材選「本站自繪」、形狀選「圓角」時有效；100% 是兩端全圓'),
        head('大小'), range('noteH', '音符大小', 40, 220, 5, 'size', '%'),
        range('sTap', '一般', 40, 200, 5, 'sprite', '%'), range('sCrit', '金色', 40, 200, 5, 'sprite', '%'), range('sFlick', 'Flick', 40, 200, 5, 'sprite', '%'),
        range('sArrow', 'Flick 箭頭', 40, 220, 5, 'sprite', '%'), range('sSlide', '長押頭尾', 40, 200, 5, 'sprite', '%'), range('sTrace', 'Trace', 40, 200, 5, 'sprite', '%'), range('sTick', '中繼點', 40, 200, 5, 'sprite', '%'),
        head('外框與長押'), toggleRow('outline', '音符外框', 'sprite'), range('outW', '外框粗細', 0, 60, 1, 'sprite', ''), range('bodyA', '長押身體濃度', 0, 100, 1, null, '%'), range('guideA', 'Guide 濃度', 0, 100, 1, null, '%'),
        toggleRow('simLine', '同時押連線'), range('simW', '同時押連線粗細', 20, 300, 5, null, '%'),
        head('顏色'));
      COL_N.filter(([k]) => !/^bg/.test(k)).forEach(([k, n]) => add(color('col.' + k, n)));
      add(btn('音符顏色恢復預設', () => { for (const k in COLORS) if (!/^bg/.test(k)) S.col[k] = COLORS[k]; saveSoon(); dirty.sprites = dirty.bg = true; buildPane(); }));
      add(head('外觀套組'));
      const pr = mk('div', 'mk-chips cs-chips cs-presets'); for (const k in PRESETS) { pr.appendChild(btn(PRESETS[k][0], () => { const base = JSON.parse(JSON.stringify(S)), p = PRESETS[k][1]; for (const x of LOOK) base[x] = DEF[x]; S = clean(Object.assign(base, p, { col: Object.assign({}, COLORS, p.col || {}) })); saveSoon(); dirty.size = dirty.sprites = dirty.bg = true; buildPane(); updateCtl(); ctx.toast(F('已套用「{0}」', PRESETS[k][0])); }, 'mk-chip')); } add(pr);
    } else if (cat === 'fx') {
      add(head('打擊特效'), toggleRow('fx', '打擊特效'), range('fxAmt', '特效強度', 0, 200, 5, null, '%'), chips('fxColor', '特效顏色', [['note', '跟音符'], ['custom', '自訂色']]),
        toggleRow('laneFlash', '軌道特效'), toggleRow('holdFx', '長押特效'), toggleRow('skillFx', '技能發動演出'), toggleRow('vib', '打擊時震動', null, '支援的裝置（Android 等）打中時短震一下；iPhone 不支援'),
        head('判定與連擊顯示'), toggleRow('jdgShow', '顯示判定字'), range('jdgSize', '判定字大小', 50, 200, 5, null, '%'), range('jdgY', '判定字位置', 5, 70, 1, null, '%', '判定線往上多高'),
        toggleRow('combo', '顯示連擊數'), range('comboSize', '連擊數大小', 50, 200, 5, null, '%'), chips('comboPos', '連擊數位置', [['right', '軌道右側'], ['center', '畫面中央']]),
        head('譜面資訊'), toggleRow('showBar', '小節線'), toggleRow('showBarNo', '小節號'), toggleRow('showBeat', '拍點線'), toggleRow('showBpm', 'BPM 變化'), toggleRow('showSkill', '技能發動點'),
        toggleRow('showInfo', '時間、BPM 與曲名'), olRow(), toggleRow('score', '分數條（自動演奏）'), toggleRow('showFps', 'FPS 與繪圖時間'));
    } else if (cat === 'vol') {
      add(range('musVol', 'BGM 音量', 0, 100, 1, null, '%'), range('hitVol', 'SE 音量（打擊音）', 0, 100, 1, null, '%'),
        head('打擊音'), chips('hit', '音色', Object.entries(HIT_N)), btn('試聽', () => { const ac = ensureAC(); if (!ac) return; const s = sounds(); if (!s || S.hit === 'off') return; let t = ac.currentTime + .02; for (const k of ['tap', 'crit', 'flick', 'critFlick', 'trace', 'tick', 'end']) { blip(s[k], t, 1); t += .26; } }),
        toggleRow('playSnd', '遊玩時的打擊音'), toggleRow('tickSnd', '中繼點也響'), toggleRow('flickSnd', 'Flick 用刷聲'), toggleRow('holdSnd', '長押按住時的持續音'));
      const alt = st.song && st.song.abnV && st.song.abnS && st.song.abnV !== st.song.abnS;
      if (alt || st.localAudio) add(head('音源'));
      if (alt) {
        const r = mk('div', 'cs-row cs-btns'); const t = mk('span', 'cs-l'); t.textContent = '演唱版本'; r.appendChild(t);
        const ver = abn => () => { if (st.localAudio) URL.revokeObjectURL(st.localAudio); st.localAudio = null; st.filler = st.fillerOff || 0; setAudio(ctx.cands(ctx.asset + '/music/long/' + abn + '/' + abn + '.mp3')); };   // 從自己的音檔換回官方：留白要一起換回來，不然差 fillerSec 秒
        r.append(btn('虛擬歌手 ver.', ver(st.song.abnV)), btn('SEKAI ver.', ver(st.song.abnS)));
        add(r);
      }
      if (st.localAudio) add(btn('改回官方音源', () => { URL.revokeObjectURL(st.localAudio); st.localAudio = null; if (st.song) loadSong(st.song, st.diff); else setAudio(null); buildPane(); }));
    } else if (cat === 'practice') {
      add(range('rate', '播放速度', .25, 2, .05, null, '×', '音樂用瀏覽器的保持音高變速（0.25–2 倍）'));
      add(head('A-B 循環'));
      const ab = mk('div', 'cs-row cs-ab'); ab.innerHTML = '<span class="cs-l">A-B 段落</span><span class="cs-abv"></span>';
      const abb = mk('span', 'cs-btns'); abb.append(btn('設 A', actions.A), btn('設 B', actions.B), btn('清除', () => { st.A = st.B = null; updateCtl(); })); ab.appendChild(abb); add(ab);
      add(toggleRow('loop', 'A-B 循環', null, '到 B 點就跳回 A 點（含預備時間）；遊玩時只打 A～B 這一段，過 B 點就結算'));
      add(range('preroll', '跳轉預備時間', 0, 4, .25, null, ' 秒', '跳到小節或循環回 A 點時，提早幾秒開始'));
      const jm = mk('form', 'cs-row cs-jump'); jm.innerHTML = '<span class="cs-l">跳到小節</span><input class="mk-in" type="number" inputmode="numeric" min="1" aria-label="小節號碼"><span class="cs-btns"></span>';
      jm.querySelector('.cs-btns').append(btn('前往', () => {}, 'p'), btn('上一小節', () => stepMeasure(-1)), btn('下一小節', () => stepMeasure(1)));
      jm.querySelector('.mk-btn.p').type = 'submit'; jm.addEventListener('submit', e => { e.preventDefault(); const v = +jm.querySelector('input').value; if (v > 0) gotoMeasure(v); }); add(jm);
      add(head('練習輔助'), toggleRow('metro', '節拍器', null, '每拍一聲、小節第一拍較高；沒有音源時也能跟著練'));
      add(range('metVol', '節拍器音量', 0, 100, 1, null, '%'));
      const fb = mk('div', 'cs-funbox'); add(head('趣味模式'), fb);
      loadFun().then(m => { if (fb.isConnected) fb.appendChild(m.funPanel({ fun: st.fun, set: funSet, rate: () => S.rate, setRate: v => { setRate(v); syncPanel(); }, mk })); }, () => { fb.textContent = '趣味模式載入失敗，請檢查網路後再試'; });
      practiceEls = { ab: ab.querySelector('.cs-abv') };
      syncPractice();
    } else if (cat === 'team') {
      add(head('隊伍與技能（分數用）'), teamBox());
      add(head('血量與結算'), toggleRow('noDie', '不死模式', null, '血量歸零也繼續打到最後'), toggleRow('showRes', '自動演奏播完也顯示結算', null, '照上面的隊伍算全 Perfect 的分數'));
    } else if (cat === 'adv') {
      add(head('判定'), judgeInfo(), toggleRow('judgeAsym', '前後不對稱', null, '早按的窗略寬（×1.15）、晚按的略嚴（×0.85）'),
        range('holdGap', '長押放開容許', 0, 300, 10, null, ' ms', '長押中途（中繼點）手指短暫離開這麼久以內不算斷；終點提早放開不適用'),
        range('visOff', '時機調整（畫面）', -200, 200, 1, null, ' ms', '只移動音符的畫面位置，不動判定；正數＝音符晚一點到判定線'),
        head('開始與暫停'), toggleRow('countdown', '開始與繼續前倒數 3 秒'), toggleRow('resumeBack', '繼續時倒回 1 小節', null, '從暫停繼續時先往回 1 小節，讓手準備好'),
        toggleRow('lockLand', '遊玩時鎖橫向', null, '支援的手機（Android 的 Chrome 等）全螢幕後自動轉成橫向'));
      add(head('全螢幕'), toggleRow('barHide', '全螢幕時自動隱藏控制列', null, '播放中 2.5 秒沒動就收起，點一下畫面再出現'),
        head('效能'), chips('fps', 'FPS 上限', [[30, '30'], [60, '60'], [120, '120'], [0, '不限']]), chips('dpr', '畫質（像素密度）', [[0, '自動'], [.5, '0.5×'], [.75, '0.75×'], [1, '1×'], [1.5, '1.5×'], [2, '2×']], 'size'));
      add(head('錄影'), chips('recFmt', '錄影格式', [['mp4', 'MP4'], ['webm', 'WebM']]));
      add(hzHelp());
      add(head('匯出／匯入'));
      const box = mk('div', 'cs-btns');
      box.append(btn('下載設定 JSON', () => download(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }), 'chartsim-settings.json')),
        btn('複製設定', () => { const t = JSON.stringify(S); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => ctx.toast('已複製設定'), () => { ta.value = t; ta.select(); ctx.toast('已放進下面的框，請手動複製'); }); }));
      const imp = mk('label', 'mk-btn'); imp.innerHTML = '從檔案匯入<input type="file" accept="application/json,.json" hidden>';
      imp.querySelector('input').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; const rd = new FileReader(); rd.onload = () => importJson(String(rd.result)); rd.readAsText(f); });
      box.appendChild(imp); add(box);
      const ta = mk('textarea', 'mk-in cs-ta'); ta.rows = 4; ta.placeholder = '或把設定 JSON 貼在這裡'; ta.setAttribute('aria-label', '設定 JSON'); add(ta);
      add(btn('套用貼上的設定', () => importJson(ta.value)), noteP('設定存在這台瀏覽器（localStorage）。自訂背景圖不含在 JSON 裡。'));
    }
  }
  /* 搜尋：只比對每一列的標題（.cs-l）與按鈕字；區段標題（.cs-sec）比對到就整段顯示；說明、校正小工具、趣味模式跟著前一項 */
  function filterBox(box, q) {
    const has = t => String(t || '').toLowerCase().indexOf(q) >= 0;
    let grp = { h: null, hit: false, n: 0 }, prev = false, total = 0;
    const close = () => { if (grp.h) grp.h.hidden = !grp.n; };
    for (const el of [...box.children]) {
      if (el.classList.contains('cs-sec')) { close(); grp = { h: el, hit: has(el.textContent), n: 0 }; prev = false; continue; }
      let ok;
      if (el.matches('p.mk-note,.cs-cal,.cs-funbox')) ok = grp.hit || prev;
      else {
        const labs = [...el.querySelectorAll('.cs-l')];
        const t = labs.length ? labs.map(x => x.textContent).join(' ') : el.matches('button,.mk-btn') ? el.textContent : [...el.querySelectorAll('button,.mk-btn')].map(x => x.textContent).join(' ');
        ok = grp.hit || has(t); prev = ok;
      }
      el.hidden = !ok; if (ok) { grp.n++; total++; }
    }
    close(); return total;
  }
  function buildPane() {
    if (st.calStop) st.calStop();
    footSync();
    if (dlg.hidden) { pane.innerHTML = ''; practiceEls = null; return; }   // 視窗關著不建（開的時候 openSet 會建）
    const q = dq.value.trim().toLowerCase(), keep = dBody.scrollTop;
    tabsEl.querySelectorAll('.csd-cat').forEach(b => { const on = !q && b.dataset.k === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on || (q && b === tabsEl.firstChild) ? 0 : -1; });
    pane.innerHTML = ''; practiceEls = null;
    if (!q) {
      const c = CATS.find(t => t[0] === tab), h = mk('div', 'csd-ph'), t = mk('h3', 'csd-pt'), d = mk('p', 'csd-pd');
      t.textContent = c[1]; d.textContent = c[3]; h.append(t, d); pane.appendChild(h);
      const box = mk('div', 'csd-sec'); buildCat(tab, (...x) => x.forEach(e => box.appendChild(e))); pane.appendChild(box);
      dBody.scrollTop = keep; return;
    }
    let n = 0;
    for (const c of CATS) {
      const g = mk('section', 'csd-grp'), t = mk('button', 'csd-gt'); t.type = 'button'; t.innerHTML = svg(c[2]) + '<span></span>'; t.querySelector('span').textContent = c[1];
      t.addEventListener('click', () => pickTab(c[0]));
      const box = mk('div', 'csd-sec'); buildCat(c[0], (...x) => x.forEach(e => box.appendChild(e)));
      const m = filterBox(box, q); if (!m) continue; n += m; g.append(t, box); pane.appendChild(g);
    }
    if (!n) { const e = mk('p', 'csd-empty'); e.textContent = F('找不到「{0}」相關的設定', dq.value.trim()); pane.appendChild(e); }
    dBody.scrollTop = keep;
  }
  /* 判定寬鬆度：三檔＋自訂（滑桿調 Perfect 窗，其餘照標準的比例）；各窗的毫秒數在「進階」（judgeInfo） */
  function judgeBox() {
    const box = mk('div', 'cs-judge'), show = () => { pr.hidden = S.judgeLv !== 'custom'; };
    const ch = chips('judgeLv', '判定寬鬆度', [['game', '遊戲標準'], ['easy', '寬鬆'], ['easier', '更寬鬆'], ['custom', '自訂']]);
    ch.querySelectorAll('.mk-chip').forEach(b => b.addEventListener('click', show));
    const pr = range('judgePerf', '自訂 Perfect 窗', 30, 120, 1, null, ' ms', '其餘三個窗照「寬鬆」的比例跟著放大縮小');
    box.append(ch, pr); show(); return box;
  }
  function judgeInfo() {
    const T = { easy: [60, 100, 130, 160], easier: [75, 120, 150, 180] }, fr = x => Math.round(x / 60 * 10000) / 10, f = a => a.map(x => '±' + (Math.round(x * 10) / 10)).join('／');
    if (S.judgeLv === 'game') return noteP(F('點擊 ±{0}／{1}／{2}／{3} ms；關鍵點擊 Perfect ±{4} ms；Flick 早 {5}／晚 {6} ms 起；長押終點與 Trace 較寬（各音符種類分開、早晚不對稱，數值為近似）', fr(2.5), fr(5), fr(6.5), fr(7.5), fr(3.3), fr(2.5), fr(2.5)) + '。' + JSRC);
    const w = S.judgeLv === 'custom' ? T.easy.map(x => x * S.judgePerf / 60) : T[S.judgeLv] || T.easy;
    return noteP(F('點擊 Perfect／Great／Good／Bad：{0} ms；Flick、Trace、長押終點：{1} ms', f(w), f(w.map(x => x * 1.2))));
  }
  function olRow() { const i = mk('input'); i.type = 'checkbox'; i.checked = olOn; i.addEventListener('change', () => olSet(i.checked)); const r = row('官方等級（含 +，日服新制）', i); r.classList.add('cs-ck'); return r; }
  /* 隊伍：總綜合力（或 5 張各自的綜合力）、5 張卡的技能（加分／判定強化／回復），第 1 張是隊長 */
  function teamBox() {
    const T = S.team, box = mk('div', 'cs-team');
    const save = () => { S = clean(Object.assign({}, S, { team: T })); saveSoon(); };
    const num = (v, min, max, label, on) => { const i = mk('input', 'mk-in'); i.type = 'number'; i.inputMode = 'numeric'; i.min = min; i.max = max; i.value = v; i.setAttribute('aria-label', label); i.addEventListener('change', () => { on(+i.value || 0); save(); }); return i; };
    const pr = mk('label', 'cs-row'); pr.innerHTML = '<span class="cs-l">隊伍綜合力</span>'; pr.appendChild(num(T.power, 0, 9999999, '隊伍綜合力', v => { T.power = v; }));
    const h0 = mk('small', 'cs-h'); h0.textContent = '下面 5 張只要有填各自的綜合力，就改用 5 張的總和'; pr.appendChild(h0); box.appendChild(pr);
    const tb = mk('div', 'cs-tgrid'); tb.innerHTML = '<span></span><span>技能</span><span>加分 %</span><span>回復</span><span>綜合力</span>';
    T.cards.forEach((c, i) => {
      const l = mk('span', 'cs-l'); l.textContent = i ? F('第 {0} 張', i + 1) : '隊長';
      const sel = mk('select', 'mk-in'); sel.setAttribute('aria-label', F('{0}：技能種類', l.textContent)); [['score', '加分'], ['judge', '判定強化'], ['heal', '回復']].forEach(([v, n]) => { const o = mk('option'); o.value = v; o.textContent = n; sel.appendChild(o); }); sel.value = c.t; sel.addEventListener('change', () => { c.t = sel.value; save(); });
      tb.append(l, sel, num(c.v, 0, 300, F('{0}：加分 %', l.textContent), v => { c.v = v; }), num(c.h, 0, 3000, F('{0}：回復量', l.textContent), v => { c.h = v; }), num(c.p || '', 0, 999999, F('{0}：綜合力', l.textContent), v => { c.p = v; }));
    });
    box.appendChild(tb);
    const ch = chips('__order', '發動順序', [['seq', '隊長優先依序'], ['rand', '隨機']]); ch.querySelectorAll('.mk-chip').forEach(b => { b.classList.toggle('on', b.dataset.v === T.order); b.addEventListener('click', () => { T.order = b.dataset.v; save(); ch.querySelectorAll('.mk-chip').forEach(x => x.classList.toggle('on', x === b)); }); });
    box.appendChild(ch);
    const bb = mk('div', 'cs-btns'); bb.appendChild(btn('從計算中心帶入', () => { const t = ctx.team && ctx.team(); if (!t || !t.power) { ctx.toast('計算中心還沒有隊伍資料'); return; } T.power = t.power; t.skills.forEach((v, i) => { if (T.cards[i]) { T.cards[i].v = v; T.cards[i].p = 0; } }); save(); buildPane(); ctx.toast(F('已帶入：綜合力 {0}、技能 {1}', t.power, t.skills.join('/'))); }));
    box.appendChild(bb);
    const n = mk('p', 'mk-note'); n.textContent = '第 6 段技能固定是隊長發動。「判定強化」發動中 Great／Good 算 Perfect；「回復」發動時回血。分數公式見頁面下方「說明」。'; box.appendChild(n);
    return box;
  }
  function importJson(t) {
    let o; try { o = JSON.parse(t); } catch (e) { ctx.toast('不是有效的 JSON'); return; }
    if (!o || typeof o !== 'object') { ctx.toast('不是有效的設定'); return; }
    S = clean(o); saveSoon(); dirty.size = dirty.sprites = dirty.bg = true; setRate(S.rate); applyVol(); buildPane(); updateCtl(); ctx.toast('已匯入設定');
  }
  function syncPanel() { const fp = pane.querySelector('.cs-fun'); if (fp && fp.sync) fp.sync(); pane.querySelectorAll('[data-k]').forEach(i => { const v = get(i.dataset.k); if (i.type === 'checkbox') i.checked = !!v; else if (document.activeElement !== i) { i.value = v; i.dispatchEvent(new Event('sync')); const o = i.parentElement.querySelector('output'); if (o && i.type === 'range') o.textContent = (+v).toFixed(+i.step < 1 ? (+i.step < .1 ? 2 : 1) : 0) + (o.textContent.replace(/^[-\d.]+/, '')); } }); }
  function syncPractice() { if (!practiceEls) return; practiceEls.ab.textContent = (st.A != null ? 'A ' + fmt(Math.max(0, st.A)) + '.' + String(Math.floor(Math.abs(st.A % 1) * 10)) : 'A —') + '　' + (st.B != null ? 'B ' + fmt(Math.max(0, st.B)) + '.' + String(Math.floor(Math.abs(st.B % 1) * 10)) : 'B —'); }
  function loadBgImage(f) {
    const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => {
      const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      const data = c.toDataURL('image/jpeg', .85); const im2 = new Image(); im2.onload = () => { bgImg = im2; S.bg = 'image'; saveSoon(); dirty.bg = true; buildPane(); }; im2.src = data;
      try { localStorage.setItem(KEY_IMG, data); } catch (e) { ctx.toast('圖片太大，只用在這次（沒存起來）'); }
    };
    im.onerror = () => ctx.toast('讀不到這張圖'); im.src = u;
  }
  /* 延遲校正小工具：每 0.6 秒響一聲，跟著拍子按（空白鍵或按鈕）8 下以上，取中位數 */
  function calibrator() {
    const box = mk('div', 'cs-cal'); box.innerHTML = '<div class="cs-btns"></div><div class="cs-calv mk-note">按「開始」後跟著聲音按「拍」（或空白鍵、點這塊），按 8 下以上就會算出建議值。</div>';
    const v = box.querySelector('.cs-calv'); let run = null;
    /* 拍的時間用事件自己的 timeStamp（pointerdown，不等 click）；點了按鈕的 click 不再重複算，鍵盤按 Enter 才走 click */
    let lastPd = -1e9;
    const tapB = btn('拍', () => { if (performance.now() - lastPd > 600) tap(); }, 'p cs-calt'); tapB.disabled = true;
    tapB.addEventListener('pointerdown', e => { lastPd = performance.now(); tap(evTime(e)); });
    const startB = btn('開始', () => { if (run) stop(); else start(); });
    const apply = btn('套用建議值', () => { if (run && run.sug != null) { set('offset', run.sug); syncPanel(); ctx.toast(F('延遲校正設為 {0} ms', run.sug)); } }); apply.disabled = true;
    box.querySelector('.cs-btns').append(startB, tapB, apply);
    const perfOf = ctxT => { const ac = st.ac; try { const o = ac.getOutputTimestamp(); if (o && o.performanceTime) return o.performanceTime + (ctxT - o.contextTime) * 1000; } catch (e) {} return performance.now() + (ctxT - ac.currentTime + outLat()) * 1000; };
    function start() {
      const ac = ensureAC(); if (!ac) return; const s = sounds(); pause();
      run = { beats: [], taps: [], timer: 0, sug: null }; const t0 = ac.currentTime + .4;
      for (let i = 0; i < 40; i++) { const t = t0 + i * .6; blip(i % 4 ? s.met : s.metHi, t, 1); run.beats.push(t); }
      startB.textContent = '停止'; tapB.disabled = false; v.textContent = '跟著聲音按…';
      run.timer = setTimeout(stop, 40 * 600 + 600);
      run.key = e => { if (e.key === ' ' && !e.repeat && document.activeElement && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); e.stopImmediatePropagation(); tap(evTime(e)); } };
      window.addEventListener('keydown', run.key, true); st.calStop = stop;   // 面板重建、離開頁面時要能從外面停掉（不然空白鍵會被吃到計時結束）
    }
    function stop() { st.calStop = null; if (!run) return; clearTimeout(run.timer); window.removeEventListener('keydown', run.key, true); startB.textContent = '開始'; tapB.disabled = true; if (run.sug == null) run = null; else { v.textContent = F('已停止，建議延遲校正 {0} ms', run.sug); const keep = run; run = { sug: keep.sug, beats: [], taps: [] }; } }
    function tap(ts) {
      if (!run || !run.beats.length) return; const now = ts || performance.now(), off = perfOf(0);   // 拍的當下才換算（剛建立／剛喚醒的 AudioContext 一開始給的輸出時間不準，開始時一次算好會整批偏掉）
      let best = 1e9; for (const b of run.beats) { const d = now - off - b * 1000; if (Math.abs(d) < Math.abs(best)) best = d; }
      if (Math.abs(best) > 280) return; run.taps.push(best);
      const a = run.taps.slice(-12).sort((x, y) => x - y), med = a[a.length >> 1];
      if (run.taps.length >= 8) { run.sug = Math.round(clamp(med, -400, 800)); apply.disabled = false; v.textContent = F('已按 {0} 下，建議延遲校正 {1} ms（越穩越準）', run.taps.length, run.sug); }
      else v.textContent = F('已按 {0} 下…', run.taps.length);
    }
    box.addEventListener('pointerdown', e => { if (e.target === box || e.target === v) tap(evTime(e)); });
    return box;
  }

  /* ---------- 開始 ---------- */
  buildPane(); updateCtl(); renderInfo(); rateSel.value = String(S.rate);
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { dirty.size = true; }) : null;
  if (ro) ro.observe(stage); else window.addEventListener('resize', onFs);
  const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => { st.off = !es[es.length - 1].isIntersecting; }) : null; if (io) io.observe(stage);
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null, onMq = () => { dirty.bg = true; };
  if (mq && mq.addEventListener) mq.addEventListener('change', onMq);
  st.raf = requestAnimationFrame(frame);
  if (ctx.start && ctx.start.text) loadText(ctx.start.text, { title: ctx.start.title || 'SUS' });
  else if (ctx.start && ctx.start.id) Promise.resolve(ctx.loadSongs()).then(() => { const s = (ctx.songs() || []).find(x => x.id === ctx.start.id); if (s && !st.disposed) loadSong(s, ctx.start.diff || 'master'); });
  /* 給測試與效能量測用 */
  const api = {
    dispose() {
      st.disposed = true; st.req++; if (st.calStop) st.calStop(); if (st.game) st.game.exit(true);   // st.req++：還在抓的譜面回來後不再往下做（不然離開頁面後還會建 <audio> 把整首歌抓下來）
      shellExit(); dlg.remove(); if (st.jpick) st.jpick.remove(); document.documentElement.classList.remove('csd-open'); cancelAnimationFrame(st.raf); window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('orientationchange', onFs);
      document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs);
      if (window.visualViewport) { visualViewport.removeEventListener('resize', dropRect); visualViewport.removeEventListener('scroll', dropRect); } window.removeEventListener('scroll', dropRect, true); clearTimeout(st.fsT1); clearTimeout(st.fsT2);
      if (io) io.disconnect(); if (ro) ro.disconnect(); else window.removeEventListener('resize', onFs); if (mq && mq.removeEventListener) mq.removeEventListener('change', onMq);
      if (st.rec) stopRec(); if (st.audio) { try { st.audio.pause(); st.audio.removeAttribute('src'); st.audio.load(); } catch (e) {} }
      if (st.localAudio) URL.revokeObjectURL(st.localAudio);
      waFree(); if (st.ac) st.ac.close().catch(() => {});
      root.innerHTML = '';
    },
    load(id, diff) { const s = (ctx.songs() || []).find(x => x.id === id); if (s && !st.disposed) loadSong(s, diff); },
    play, pause, seek: seekTo, gotoMeasure, setRate,
    stats: () => ({ clk: st.ws ? 'webaudio' : audioMode() ? 'audio' : 'chart', wa: st.wa ? (st.wa.buf === undefined ? 'loading' : st.wa.buf ? 'ok' : 'fail') : st.audioCors ? 'none' : 'nocors', fps: st.fps, drawMs: st.drawMs.length ? st.drawMs.reduce((a, b) => a + b, 0) / st.drawMs.length : 0, p95: st.drawMs.slice().sort((a, b) => a - b)[Math.floor(st.drawMs.length * .95)] || 0, frames: st.frames.slice(), W, H, now: st.now, playing: st.playing, audio: audioMode(), notes: st.D ? st.D.notes.length : 0, total: st.D ? st.D.total : 0, combo: st.D ? comboAt(st.now) : 0 }),
    settings: () => JSON.parse(JSON.stringify(S)), apply: o => { S = clean(Object.assign(JSON.parse(JSON.stringify(S)), o, { col: Object.assign({}, S.col, (o && o.col) || {}) })); saveSoon(); dirty.size = dirty.sprites = dirty.bg = true; buildPane(); updateCtl(); },
    data: () => st.D,
    audioLat: () => st.ac ? { base: st.ac.baseLatency || 0, out: st.ac.outputLatency || 0, est: outLat() } : null,
    perfAt: t => st.perf + (t - st.base) / S.rate / (st.k || 1) * 1000,   // 測試：譜面時間 t 對應的 performance.now
    clock: () => st.playing ? clkAt(performance.now()) : st.now,
    game: () => st.game ? st.game.stats() : null, diag: () => st.game && st.game.diag ? st.game.diag() : null,   // diag：遊玩模式的診斷記錄（設定打開時；測試用）
    result: () => st.resEl ? st.resEl.textContent : '', loadGame: () => loadGame(), fs: () => shell ? { mode: shell.mode, fs: shell.fs, idle: shell.layer.classList.contains('csg-idle') } : null, full: fullscreen, layout: () => G && { cx: G.cx, judgeY: G.judgeY, topY: G.topY, lu: G.lu, W, H, dpr, sa: G.sa, game: !!G.game, yv: G.yv },
    /* 測試用：視窗 x 座標 → 遊玩時換算到的軌道座標（0–12） */
    touchU: x => st.game ? st.game.laneU(x) : null,
    /* 測試用：軌道 i（0–11，畫面由左到右）在判定線上的中心，換成視窗座標 */
    laneClient: (i, above) => { const r = cv.getBoundingClientRect(); return { x: r.left + (G.cx + (i + .5 - 6) * G.lu) / W * r.width, y: r.top + (G.judgeY - (above || 0) * dpr) / H * r.height }; },
    /* 畫面時鐘（此刻推算）減音檔位置，毫秒；沒有音源回 null（同步實測用） */
    lag: () => { const a = st.audio; if (!audioMode() || !st.playing || a.paused) return null; return Math.round((clkAt(performance.now()) - (a.currentTime - st.filler - offS())) * 1000); },
  };
  return api;
}
