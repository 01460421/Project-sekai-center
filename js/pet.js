/* ---------- Live2D 桌寵：推角的 Live2D 模型待在網頁角落，點他會說話、做動作 ----------
   js/gx.js 依「快速開關」的「Live2D 桌寵」載入（預設關：Live2D 元件＋模型約 2 MB，第一次要使用者自己打開）。
   · 推角：localStorage['sekai-oshi']（角色 id 1–26，推角頁寫入；window 的 sekai-oshi 事件即時換角）。
     沒設推角就隨機一位，腳邊多一顆「選一位推角」小按鈕（點了丟 sekai-oshi-open 事件，推角頁那邊會接）
   · 模型：跟 live2d.html 一樣從 storage.pjsk.moe 抓舊版（非 v2_）模型、改貼圖路徑；貼圖先抓同資料夾的 webp（小五倍），失敗才退回 png
   · 動作與表情：storage.sekai.best 的 live2d/motion/v1 是 Unity AnimationClip 匯出的 JSON（.anim）。
     這裡直接解 StreamedClip（三次多項式係數）／DenseClip（逐格取樣）／ConstantClip；綁定的 path 是 CRC32("Parameters/參數名")，
     拿模型自己的參數名算一次就對得上。套用時從目前姿勢淡入，播完停在最後一格（跟遊戲一樣）
   · 台詞：data/pet-lines.js（tools/build-pet-lines.py 從台服 systemLive2ds 整理：遊戲首頁點角色時說的話，含語音、動作、表情），
     依生日、節日、季節挑；語音在 sound/system_live2d/voice/<語音包>/<語音>.mp3。主播放器在播、或關了桌寵語音時只出對話框不出聲。
     英日介面看不懂中文台詞：對話框改用翻譯過的通用句子，語音照播（是日文）
   · 開站依當地時段（早上、中午、下午、晚上、深夜）打招呼；推角生日（虛擬歌手是紀念日）當天特別問候
   · 拖曳到四個角落吸附（存 localStorage），自動避開播放器、客服鈕、手機底部導覽列、寬螢幕側欄；可收成小圓頭像，或直接關掉（等於關快速開關）
   · 分頁在背景、收起時停止繪製（30 fps 上限）；prefers-reduced-motion 時不做閒置動作；寬度 < 400 縮小；
     元件被擋、模型載不到、不支援 WebGL 就消失，第一次時浮出提示卡說原因（js/errmsg.js） */

const LIBS = [
  'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pixi.js/6.5.10/browser/pixi.min.js',
  'https://cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/cubism4.min.js',
];
const MODEL_ORIGIN = 'https://storage.pjsk.moe', BUCKET = { tw: 'sekai-tw-assets', jp: 'sekai-jp-assets' };
const BEST = 'https://storage.sekai.best/sekai-jp-assets';
const SLUG = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya',
  'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito'];
const NAME = ['', '星乃一歌', '天馬咲希', '望月穗波', '日野森志步', '花里實乃理', '桐谷遙', '桃井愛莉', '日野森雫', '小豆澤心羽', '白石杏', '東雲彰人', '青柳冬彌',
  '天馬司', '鳳笑夢', '草薙寧寧', '神代類', '宵崎奏', '朝比奈真冬', '東雲繪名', '曉山瑞希', '初音未來', '鏡音鈴', '鏡音連', '巡音流歌', 'MEIKO', 'KAITO'];
// 生日（虛擬歌手是紀念日），月日；跟 tools/build-pet-lines.py 的 BDAY 同一份
const BDAY = ['', '0811', '0509', '1027', '0108', '0414', '1005', '0319', '1206', '0302', '0726', '1112', '0525',
  '0517', '0909', '0720', '0624', '0210', '0127', '0430', '0827', '0831', '1227', '1227', '0130', '1105', '0217'];
const OSHIK = 'sekai-oshi', POSK = 'sekai-pet-pos', MINK = 'sekai-pet-min', VOK = 'sekai-pet-voice';
/* 每位角色都有的 v1 動作（tools 端核對過 26 人的 buildmotiondata）：女生 w-、男生 m-、連 n- */
const MO = {
  w: { hi: 'w-normal-greeting01', idle: ['w-normal-nod01', 'w-normal-tilthead01', 'w-normal-tilthead02', 'w-cute-tilthead01', 'w-normal-yurayura01'], tap: ['w-normal-glad01', 'w-cute-glad01', 'w-happy-glad01', 'w-cute-wink02', 'w-normal-nod02', 'w-happy-nod01'] },
  m: { hi: 'm-normal-nod01', idle: ['m-normal-nod02', 'm-normal-tilthead01', 'm-adult-tilthead01', 'm-cool-nod01'], tap: ['m-normal-pride01', 'm-normal-pose01', 'm-adult-nod01', 'm-cool-tilthead01', 'm-normal-nod03'] },
  n: { hi: 'n-normal-nod01', idle: ['n-normal-tilthead01', 'n-normal-nod02', 'n-cool-tilthead01'], tap: ['n-len-glad01', 'n-normal-pride01', 'n-len-nod01', 'n-len-smug01'] },
};
const SMILE = ['face_smile_01', 'face_smile_02', 'face_smile_03'], FACE_IDLE = ['face_normal_01', 'face_smile_01', 'face_smallmouth_01'];
const moSet = id => id === 23 ? MO.n : [11, 12, 13, 16, 26].includes(id) ? MO.m : MO.w;

/* 依時段的招呼語（找不到對應台詞時用；英日介面也用這些，走翻譯） */
const GREET = {
  morning: ['早安！今天也一起加油吧。', '早上好～昨晚睡得好嗎？'],
  noon: ['午安！記得好好吃午餐喔。', '中午了，休息一下再繼續吧。'],
  afternoon: ['午後好睏……來點音樂提提神吧？', '下午也要打起精神喔！'],
  evening: ['晚上好！今天辛苦了。', '晚上了呢，要不要來打一場 LIVE？'],
  night: ['這麼晚還沒睡嗎？別熬夜太久喔。', '深夜了呢……早點休息吧。'],
};
const TAP = ['嗯？怎麼了？', '有什麼事嗎？', '今天也要開心喔！', '要一起聽歌嗎？', '嘿嘿，被你發現了。', '想聊聊天嗎？'];
const PER = h => h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 14 ? 'noon' : h >= 14 && h < 18 ? 'afternoon' : h >= 18 && h < 23 ? 'evening' : 'night';

const SV = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC = {
  min: SV('<path d="M6 12h12"/>'),
  x: SV('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
  vo: SV('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" stroke-width="1.6"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>'),
  mute: SV('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" stroke-width="1.6"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  heart: SV('<path d="M12 19.5s-7-4.3-7-9.3A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.2c0 5-7 9.3-7 9.3z"/>'),
};

const CSS = `
.pet{position:fixed;z-index:57;width:var(--pet-w,156px);height:var(--pet-h,196px);pointer-events:none;-webkit-user-select:none;user-select:none;
  transition:left .38s cubic-bezier(.34,1.3,.5,1),right .38s cubic-bezier(.34,1.3,.5,1),top .38s cubic-bezier(.34,1.3,.5,1),bottom .38s cubic-bezier(.34,1.3,.5,1),opacity .25s}
.pet.drag,.pet.init{transition:none}
.pet-cv{position:absolute;inset:0;width:100%!important;height:100%!important;pointer-events:none;opacity:0;transition:opacity .45s;
  -webkit-mask-image:linear-gradient(180deg,#000 74%,transparent 98%);mask-image:linear-gradient(180deg,#000 74%,transparent 98%)}   /* 只畫到腰：下緣淡出，不會像被切一刀 */
.pet.ready .pet-cv{opacity:1}
.pet-sd{position:absolute;left:50%;bottom:6px;width:62%;max-width:96px;transform:translateX(-50%);pointer-events:none;opacity:.55;animation:petLd 1.2s ease-in-out infinite alternate}
.pet.ready .pet-sd{display:none}
@keyframes petLd{to{opacity:.25;transform:translateX(-50%) translateY(-4px)}}
.pet-hit{position:absolute;left:20%;right:20%;top:3%;bottom:0;margin:0;padding:0;border:0;background:none;border-radius:42% 42% 18% 18%;pointer-events:auto;cursor:grab;touch-action:none;-webkit-tap-highlight-color:transparent}
.pet-hit:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.pet.drag .pet-hit{cursor:grabbing}
.pet-bar{position:absolute;top:0;display:flex;flex-direction:column;gap:5px;pointer-events:auto;opacity:0;transition:opacity .2s}
.pet[data-c$="l"] .pet-bar{right:0}.pet[data-c$="r"] .pet-bar{left:0}
.pet:hover .pet-bar,.pet:focus-within .pet-bar,.pet.tapped .pet-bar{opacity:1}
.pet.drag .pet-bar{opacity:0}
.pet-bar button,.pet-head{display:grid;place-items:center;margin:0;padding:0;border:1px solid var(--border);border-radius:50%;background:color-mix(in oklab,var(--card) 90%,transparent);color:var(--text-2);cursor:pointer;box-shadow:var(--sh-xs,0 1px 3px rgba(0,0,0,.15));-webkit-tap-highlight-color:transparent}
.pet-bar button{width:28px;height:28px}
.pet-bar button:hover,.pet-head:hover{color:var(--accent-deep,var(--accent))}
.pet-bar svg{width:14px;height:14px}
.pet-bub{position:absolute;bottom:calc(100% - 4px);width:max-content;max-width:min(236px,calc(100vw - 24px));padding:8px 12px;border-radius:14px;border:1px solid var(--border);background:var(--card);color:var(--text);
  box-shadow:var(--sh-md,0 12px 30px -10px rgba(0,0,0,.3));font-size:13px;font-weight:600;line-height:1.55;white-space:pre-line;overflow-wrap:anywhere;pointer-events:auto;cursor:pointer;
  opacity:0;visibility:hidden;transform:translateY(6px) scale(.96);transition:opacity .2s,transform .25s cubic-bezier(.34,1.4,.5,1),visibility 0s .25s}
.pet-bub.on{opacity:1;visibility:visible;transform:none;transition:opacity .2s,transform .25s cubic-bezier(.34,1.4,.5,1)}
.pet-bub::after{content:"";position:absolute;bottom:-6px;width:10px;height:10px;background:var(--card);border:solid var(--border);border-width:0 1px 1px 0;transform:rotate(45deg)}
.pet[data-c$="l"] .pet-bub{left:8px}.pet[data-c$="l"] .pet-bub::after{left:28%}
.pet[data-c$="r"] .pet-bub{right:8px}.pet[data-c$="r"] .pet-bub::after{right:28%}
.pet[data-c^="t"] .pet-bub{bottom:auto;top:calc(100% - 4px)}
.pet[data-c^="t"] .pet-bub::after{bottom:auto;top:-6px;border-width:1px 0 0 1px}
.pet-tag{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:800;color:var(--accent-deep,var(--accent));margin-bottom:2px}
.pet-tag svg{width:12px;height:12px}
.pet-pick{position:absolute;left:50%;bottom:-2px;transform:translateX(-50%);white-space:nowrap;margin:0;padding:4px 10px;border:1px solid var(--border);border-radius:999px;background:var(--card);color:var(--text);
  font:inherit;font-size:11.5px;font-weight:800;cursor:pointer;pointer-events:auto;box-shadow:var(--sh-xs,0 1px 3px rgba(0,0,0,.15))}
.pet-pick:hover{color:var(--accent-deep,var(--accent));border-color:var(--accent)}
.pet-head{position:absolute;inset:0;display:none;width:56px;height:56px;overflow:hidden;pointer-events:auto}
.pet-head img{width:50px;height:50px;object-fit:contain;object-position:center top;margin-top:6px;pointer-events:none}
.pet.min{width:56px;height:56px}
.pet.min>:not(.pet-head){display:none!important}
.pet.min .pet-head{display:grid}
@media (max-width:399px){.pet{--pet-w:118px;--pet-h:148px}.pet-bub{font-size:12.5px}}
@media (prefers-reduced-motion:reduce){.pet,.pet-bub,.pet-bub.on,.pet-cv{transition:none}.pet-sd{animation:none}}
@media print{.pet{display:none!important}}
`;

let A = null, OPT = {}, box = null, cv = null, bub = null, app = null, model = null, im = null, P = null, mounted = false, gen = 0;
let chara = 0, picked = false, corner = 'bl', lines = null, lastLine = -1, idleT = 0, bubT = 0, placeT = 0, audio = null, talkUntil = 0, ready = false;
let layers = { body: null, face: null }, blink0 = null, pidx = null, mouthI = -1, eyeI = -1, raf = 0, ptr = null;
const clipCache = new Map();
const tr = s => { try { return A && A._introTr ? A._introTr(s) : s; } catch (e) { return s; } };
const pick = a => a[Math.floor(Math.random() * a.length)];
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; };
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const zh = () => /^zh/i.test(document.documentElement.lang || 'zh');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dataUrl = f => { try { if (window.scData) return window.scData(f); } catch (e) {} return new URL('/data/' + f, location.origin).href; };
const mmdd = (d = new Date()) => String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
const isBday = () => chara && BDAY[chara] === mmdd();
function oshi() { const n = parseInt(ls(OSHIK), 10); return n >= 1 && n <= 26 ? n : 0; }

/* CRC32（Unity 動畫綁定用它把 "Parameters/ParamAngleX" 這種路徑雜湊成數字） */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = s => { let c = -1; for (let i = 0; i < s.length; i++) c = CRC[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

/* ---- 外部元件：開了才載，依序（pixi-live2d-display 要等前兩支） ---- */
let libP = null;
function loadLibs() {
  if (window.PIXI && window.PIXI.live2d && window.Live2DCubismCore) return Promise.resolve();
  if (libP) return libP;
  const one = src => new Promise((res, rej) => {
    if (document.querySelector('script[data-pet="' + src + '"]')) return res();
    const s = document.createElement('script'); s.src = src; s.async = false; s.crossOrigin = 'anonymous'; s.dataset.pet = src;
    s.onload = res; s.onerror = () => { s.remove(); rej(new Error('load ' + src)); }; document.head.appendChild(s);
  });
  libP = LIBS.reduce((p, src) => p.then(() => (src === LIBS[1] && window.PIXI) ? null : one(src)), Promise.resolve())
    .then(() => { if (!window.PIXI || !window.PIXI.live2d) throw new Error('live2d'); })
    .catch(e => { libP = null; throw e; });
  return libP;
}
function webgl() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }

/* ---- Unity AnimationClip（.anim JSON）→ 可以直接求值的曲線 ---- */
function parseAnim(j) {
  const c = j.m_MuscleClip.m_Clip.data, B = j.m_ClipBindingConstant.genericBindings || [], sc = c.m_StreamedClip;
  const u = Uint32Array.from(sc.data || []), f = new Float32Array(u.buffer), n = new Int32Array(u.buffer), keys = [];
  // 每一格：時間、這格有幾個鍵；每個鍵：曲線編號＋四個係數（((c0·dt + c1)·dt + c2)·dt + 值）
  for (let p = 0; p + 1 < u.length;) {
    const t = f[p], k = n[p + 1]; p += 2;
    for (let i = 0; i < k && p + 4 < u.length; i++, p += 5) (keys[n[p]] = keys[n[p]] || []).push(t, f[p + 1], f[p + 2], f[p + 3], f[p + 4]);
  }
  const D = c.m_DenseClip || {}, dn = D.m_CurveCount || 0, cons = (c.m_ConstantClip && c.m_ConstantClip.data) || [], out = [];
  const hash = i => B[i] ? B[i].path >>> 0 : 0;
  for (let i = 0; i < (sc.curveCount || 0); i++) if (keys[i]) out.push({ h: hash(i), k: Float32Array.from(keys[i]) });
  for (let i = 0; i < dn; i++) out.push({ h: hash(sc.curveCount + i), d: i });
  for (let i = 0; i < cons.length; i++) out.push({ h: hash(sc.curveCount + dn + i), v: cons[i] });
  return { dur: j.m_MuscleClip.m_StopTime || 1, curves: out, dense: dn ? { s: Float32Array.from(D.m_SampleArray || []), n: dn, rate: D.m_SampleRate || 60, t0: D.m_BeginTime || 0, fr: D.m_FrameCount || 1 } : null };
}
function evalCurve(clip, c, t) {
  if (c.v !== undefined) return c.v;
  if (c.k) {
    const k = c.k; let b = 0;
    for (let i = 0; i < k.length; i += 5) { if (k[i] <= t) b = i; else break; }
    if (k[b] < -1e30) return k[b + 4];   // 開頭的哨兵格（時間 -FLT_MAX）只有初始值
    const d = t - k[b];
    return ((k[b + 1] * d + k[b + 2]) * d + k[b + 3]) * d + k[b + 4];
  }
  const D = clip.dense, x = Math.max(0, Math.min(D.fr - 1, (t - D.t0) * D.rate)), i0 = Math.floor(x), i1 = Math.min(D.fr - 1, i0 + 1), w = x - i0;
  return D.s[i0 * D.n + c.d] * (1 - w) + D.s[i1 * D.n + c.d] * w;
}
function animUrl(kind, name) {
  const nn = String(chara).padStart(2, '0');
  return BEST + '/live2d/motion/v1/main/' + nn + '_' + SLUG[chara] + '/' + nn + SLUG[chara] + '_motion_base/' + kind + '/' + name + '.anim';
}
function getClip(kind, name) {
  const url = animUrl(kind, name);
  if (!clipCache.has(url)) {
    clipCache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(parseAnim).catch(() => { clipCache.delete(url); return null; }));
    if (clipCache.size > 40) clipCache.delete(clipCache.keys().next().value);
  }
  return clipCache.get(url);
}
/* 參數名 → 索引；身體動作不碰呼吸與眼珠（交給呼吸、視線跟隨），表情另外不碰頭和身體的角度 */
const SKIP_ALL = /^Param(Breath|EyeBall[XY])$/, SKIP_FACE = /^Param(Angle|BodyAngle)[XYZ]$/;
function bindClip(clip, face) {
  if (!clip || !P) return null;
  const cs = [];
  for (const c of clip.curves) {
    const i = pidx.get(c.h);
    if (i === undefined) continue;
    const id = P.ids[i];
    if (SKIP_ALL.test(id) || (face && SKIP_FACE.test(id))) continue;
    cs.push([i, c]);
  }
  return cs.length ? { clip, cs } : null;
}
async function play(kind, name) {
  if (!name || !model) return;
  const g = gen, face = kind === 'facial', b = bindClip(await getClip(kind, name), face);
  if (!b || g !== gen || !model) return;
  const L = { b, t0: performance.now() / 1000, from: Float32Array.from(P.values) };
  layers[face ? 'face' : 'body'] = L;
  if (face && eyeI >= 0 && im) {   // 閉眼的表情（笑到瞇眼、閉眼）時關掉自動眨眼，不然眼睛會被打開
    const e = b.cs.find(x => x[0] === eyeI), closed = e && evalCurve(b.clip, e[1], b.clip.dur) < 0.5;
    if (closed && im.eyeBlink) { blink0 = im.eyeBlink; im.eyeBlink = null; } else if (!closed && blink0) { im.eyeBlink = blink0; blink0 = null; }
  }
}
const motion = n => play('motion', n), face = n => play('facial', n);
function applyLayers() {
  if (!P) return;
  const now = performance.now() / 1000, v = P.values;
  for (const k of ['body', 'face']) {
    const L = layers[k]; if (!L) continue;
    const { clip, cs } = L.b, t = Math.min(now - L.t0, clip.dur), w = Math.min(1, (now - L.t0) / 0.35);
    for (const [i, c] of cs) { const x = evalCurve(clip, c, t); v[i] = w >= 1 ? x : L.from[i] + (x - L.from[i]) * w; }
  }
}
/* 對嘴：有語音時用語音播放中的時間、沒語音時用文字長度，嘴巴隨機開合（不必分析音訊，跨站音檔也不用 CORS） */
function lipSync() {
  if (mouthI < 0 || !P) return;
  const now = performance.now();
  const on = audio ? !audio.paused && !audio.ended : now < talkUntil;
  if (!on) return;
  const x = 0.15 + 0.85 * Math.abs(Math.sin(now / 95) * Math.sin(now / 37 + 1.3));
  P.values[mouthI] = Math.max(P.values[mouthI], x);
}

/* ---- 模型 ---- */
async function pickModel() {
  const m = await import(dataUrl('live2d-models.js'));
  const L = m.LIVE2D || {}, pre = String(chara).padStart(2, '0') + SLUG[chara];
  for (const srv of ['tw', 'jp']) {
    const list = L[srv] || [];
    const e = list.find(x => x[0] === pre + '_unit') || list.find(x => x[0] === pre + '_normal') || list.find(x => x[0].startsWith(pre + '_'));
    if (e) return { srv, e };
  }
  throw new Error('no model');
}
async function loadModel() {
  const { srv, e } = await pickModel();
  const dir = MODEL_ORIGIN + '/' + BUCKET[srv] + '/live2d/model/' + e[0] + '/';
  const json = await fetch(dir + e[1]).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  json.url = dir + e[1];
  const { Live2DModel } = window.PIXI.live2d, opt = { autoInteract: false, autoUpdate: false };
  const withTex = t => Live2DModel.from(Object.assign({}, json, { FileReferences: Object.assign({}, json.FileReferences, { Textures: t }) }), opt);
  try { return await withTex(e[2].map(t => t.replace(/\.png$/, '.webp'))); } catch (err) { return withTex(e[2]); }
}
/* 實際身形的範圍（看得到的網格頂點，比例 0–1）：角色高矮不同，頭的位置差很多，不能用畫布比例硬切 */
function bodyBox() {
  if (im._petBox) return im._petBox;
  let t = Infinity, b = -Infinity, l = Infinity, r = -Infinity;
  try {
    const cm = im.coreModel, n = cm.getDrawableCount();
    for (let i = 0; i < n; i++) {
      if (cm.getDrawableOpacity(i) < 0.05) continue;
      const v = im.getDrawableVertices(i);
      for (let j = 0; j < v.length; j += 2) { if (v[j] < l) l = v[j]; if (v[j] > r) r = v[j]; if (v[j + 1] < t) t = v[j + 1]; if (v[j + 1] > b) b = v[j + 1]; }
    }
  } catch (e) {}
  const W = im.originalWidth, H = im.originalHeight;
  return (im._petBox = isFinite(t) && b > t ? { t: t / H, b: b / H, cx: (l + r) / 2 / W } : { t: 0.03, b: 1, cx: 0.5 });
}
function fit() {
  if (!model || !app) return;
  const w = app.renderer.screen.width, h = app.renderer.screen.height, k = bodyBox();
  model.scale.set(1); model.anchor.set(0, 0);
  const W0 = model.width, H0 = model.height;
  // 只露出頭到腰（身高的上半），桌寵小小一隻也看得清楚臉
  const s = h * 0.97 / ((k.b - k.t) * H0 * 0.5);
  model.scale.set(s);
  model.position.set(w / 2 - k.cx * W0 * s, h * 0.03 - k.t * H0 * s);
}
async function start() {
  const g = ++gen;
  ready = false; box.classList.remove('ready');
  try {
    if (!webgl()) throw new Error('webgl');
    await loadLibs();
    if (g !== gen) return;
    const PIXI = window.PIXI;
    try { PIXI.utils.skipHello(); PIXI.live2d.config.logLevel = PIXI.live2d.config.LOG_LEVEL_ERROR; } catch (e) {}
    if (!app) {
      app = new PIXI.Application({ view: cv, width: box.clientWidth, height: box.clientHeight, backgroundAlpha: 0, antialias: true, autoDensity: true, resolution: Math.min(2, window.devicePixelRatio || 1), powerPreference: 'low-power' });
      app.ticker.maxFPS = reduced() ? 24 : 30;
      app.ticker.add(() => { if (model) model.update(app.ticker.deltaMS); });
      const c0 = cv; cv.addEventListener('webglcontextlost', ev => { if (mounted && ev.target === c0 && c0 === cv) fail(); });
    }
    const m = await loadModel();
    if (g !== gen) { m.destroy(); return; }
    dropModel();
    model = m; im = m.internalModel;
    const core = im.coreModel.getModel();
    P = core.parameters; pidx = new Map(); mouthI = eyeI = -1;
    P.ids.forEach((id, i) => { pidx.set(crc32('Parameters/' + id), i); if (id === 'ParamMouthOpenY') mouthI = i; if (id === 'ParamEyeLOpen') eyeI = i; });
    layers = { body: null, face: null }; blink0 = null;
    im.on('afterMotionUpdate', applyLayers);
    im.on('beforeModelUpdate', lipSync);
    app.stage.addChild(model); fit();
    ready = true; box.classList.add('ready');
    run();
    greet();
    idle();
  } catch (e) { if (g === gen) { why(e); fail(); } }
}
function dropModel() {
  if (!model) return;
  try { app.stage.removeChild(model); model.destroy(); } catch (e) {}
  model = im = P = null; layers = { body: null, face: null };
}
/* 出錯就消失（不留空框）；第一次載不起來時浮出一張提示卡說原因（不支援 WebGL／元件被擋／模型抓不到），之後同一次瀏覽不再提示 */
function fail() { unmount(); }
let told = false;
function why(e) {
  if (told) return; told = true;
  const m = String((e && e.message) || '');
  import(new URL('/js/errmsg.js?v=cc88c45ab3', location.origin).href).then(em => {
    if (m === 'webgl') return em.notice({ title: tr('這台裝置不支援 Live2D 桌寵'), hint: tr('桌寵要用 WebGL（瀏覽器的 3D 繪圖）；這個瀏覽器沒有開啟，可以換個瀏覽器，或在瀏覽器設定打開硬體加速。') });
    if (/^load |^live2d$/.test(m)) return em.show(/^load /.test(m) ? 'Failed to fetch' : e, { what: 'Live2D 元件', src: 'Live2D 元件的伺服器（cubism.live2d.com、cdnjs、jsdelivr）' });
    em.show(e, { what: '桌寵模型', src: '素材站', hint: '模型來自外部素材站，可能暫時連不上；之後重新打開「快速開關」的 Live2D 桌寵再試。' });
  }).catch(() => {});
}

/* ---- 台詞 ---- */
let linesP = null;
function loadLines() {
  if (!linesP) linesP = import(dataUrl('pet-lines.js')).then(m => (m.PET && m.PET.c) || {}).catch(() => { linesP = null; return {}; });
  return linesP;
}
function season() { const m = new Date().getMonth() + 1; return m >= 3 && m <= 5 ? 'sp' : m <= 8 && m >= 6 ? 'su' : m >= 9 && m <= 11 ? 'au' : 'wi'; }
function inRange(tag, md) { const [a, b] = tag.slice(1).split('-'); return a <= b ? md >= a && md < b : md >= a || md < b; }
function pool() {
  const L = (lines && lines[chara]) || [];
  if (!L.length) return [];
  const md = mmdd(), idx = (f) => L.map((x, i) => f(x) ? i : -1).filter(i => i >= 0);
  if (isBday()) { const b = idx(x => x[5] === 'b'); if (b.length) return b; }
  const d = idx(x => x[5][0] === 'd' && inRange(x[5], md));
  const s = idx(x => x[5] === season());
  return d.concat(s, d).length ? d.concat(s, d) : idx(x => x[5].length === 2);   // 節日當天的台詞機率加倍
}
function voiceUrls(x) {
  const pack = x[1] || 'voicepack_' + chara, p = '/sound/system_live2d/voice/' + pack + '/' + x[2] + '.mp3';
  return [MODEL_ORIGIN + '/' + BUCKET.tw + p, BEST + p];
}
const voiceOn = () => ls(VOK) !== '0';
const mainBusy = () => { try { const a = A && A._audio; return !!(a && !a.paused && !a.ended); } catch (e) { return false; } };

/* ---- 對話框 ---- */
function say(text, o = {}) {
  if (!bub) return;
  clearTimeout(bubT);
  bub.innerHTML = (o.tag ? '<span class="pet-tag">' + IC.heart + esc(o.tag) + '</span>' : '') + esc(text);
  bub.classList.add('on');
  const ms = o.ms || Math.min(9000, Math.max(3500, text.length * 180));
  talkUntil = o.voice ? 0 : performance.now() + Math.min(2600, text.length * 70);
  bubT = setTimeout(() => bub && bub.classList.remove('on'), ms);
}
function stopVoice() { if (audio) { try { audio.pause(); } catch (e) {} audio = null; } }
function speak(x, text, tag) {
  stopVoice();
  const urls = voiceUrls(x);
  const a = new Audio(); audio = a; a.preload = 'auto'; a.volume = 0.55;
  let k = 0;
  const next = () => { if (k >= urls.length || audio !== a) { if (audio === a) audio = null; return; } a.src = urls[k++]; const p = a.play(); if (p && p.catch) p.catch(() => {}); };
  a.addEventListener('error', next);
  a.addEventListener('loadedmetadata', () => { if (audio === a && isFinite(a.duration)) say(text, { tag, voice: 1, ms: Math.max(3500, a.duration * 1000 + 1400) }); });
  a.addEventListener('ended', () => { if (audio === a) audio = null; });
  say(text, { tag, voice: 1, ms: 9000 });
  next();
}
function talk() {
  if (!ready) return;
  box.classList.add('tapped'); clearTimeout(box._tt); box._tt = setTimeout(() => box && box.classList.remove('tapped'), 4000);   // 觸控沒有 hover：點過之後露出收起／關閉鈕
  loadLines().then(c => {
    if (!ready) return;
    lines = c;
    const S = moSet(chara), ids = pool();
    let i = ids.length ? pick(ids) : -1;
    if (ids.length > 1) for (let n = 0; n < 4 && i === lastLine; n++) i = pick(ids);
    lastLine = i;
    const x = i >= 0 ? lines[chara][i] : null, tag = isBday() && x && x[5] === 'b' ? bdayTag() : '';
    const text = x && zh() ? x[0] : tr(pick(TAP));
    motion((x && x[3]) || pick(S.tap));
    face((x && x[4]) || pick(SMILE));
    if (x && voiceOn() && !mainBusy()) speak(x, text, tag); else { stopVoice(); say(text, { tag }); }
    idle();
  });
}
const bdayTag = () => tr(chara > 20 ? '紀念日快樂！' : '生日快樂！');
async function greet() {
  const g = gen, S = moSet(chara);
  lines = await loadLines();
  if (g !== gen || !ready) return;
  motion(S.hi); face(pick(SMILE));
  const L = (lines && lines[chara]) || [], md = mmdd();
  if (isBday()) {
    const b = L.filter(x => x[5] === 'b'), x = b.length ? pick(b) : null;
    say(x && zh() ? x[0] : tr(chara > 20 ? '今天是我的紀念日，謝謝你記得！' : '今天是我的生日，謝謝你記得！'), { tag: bdayTag(), ms: 8000 });
    return;
  }
  const d = L.filter(x => x[5][0] === 'd' && inRange(x[5], md));
  if (d.length && zh()) { say(pick(d)[0], { ms: 7000 }); return; }
  say(tr(pick(GREET[PER(new Date().getHours())])), { ms: 6000 });
}
/* 閒置時偶爾點個頭、歪個頭；減少動態時不做 */
function idle() {
  clearTimeout(idleT);
  if (reduced()) return;
  idleT = setTimeout(() => {
    if (ready && !document.hidden && !box.classList.contains('min') && !(bub && bub.classList.contains('on'))) {
      const S = moSet(chara); motion(pick(S.idle)); if (Math.random() < 0.4) face(pick(FACE_IDLE));
    }
    idle();
  }, 14000 + Math.random() * 14000);
}

/* ---- 繪製開關：分頁在背景、收起時停 ---- */
function run() {
  if (!app) return;
  const on = ready && !document.hidden && !box.classList.contains('min');
  if (on) app.start(); else app.stop();
  if (document.hidden) stopVoice();
}

/* ---- 位置：四個角落，避開固定在畫面上的播放器、客服鈕、底部導覽列、頁首、寬螢幕側欄 ---- */
const OBS = ['.dock-bar', '.amp-mini', '.hp-fab', '#appToTop', '#appReloadFab', '.app-head', '.sv-side'];
function fixedEl(el) { for (let e = el; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === 'fixed' || p === 'sticky') return true; } return false; }
function place() {
  if (!box || box.classList.contains('drag')) return;
  const vw = document.documentElement.clientWidth || innerWidth, vh = innerHeight, W = box.offsetWidth, H = box.offsetHeight;
  const bottom = corner[0] === 'b', left = corner[1] === 'l';
  let side = 12;
  if (left) { const sn = document.querySelector('.side-nav'); if (sn) { const r = sn.getBoundingClientRect(); if (r.width && r.height > vh * 0.6 && r.left < 40 && r.right < vw * 0.5) side = Math.max(side, r.right + 12); } }
  const x0 = left ? side : vw - side - W, x1 = x0 + W;
  let off = 12;
  for (const sel of OBS) for (const el of document.querySelectorAll(sel)) {
    if (el === box || box.contains(el)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.right < x0 || r.left > x1) continue;
    if (bottom ? r.top < vh * 0.5 || r.top > vh : r.bottom > vh * 0.5 || r.bottom < 0) continue;
    if (!fixedEl(el)) continue;
    off = Math.max(off, bottom ? vh - r.top + 8 : r.bottom + 8);
  }
  off = Math.min(off, Math.max(12, vh - H - 12));
  const s = box.style;
  s.left = left ? side + 'px' : 'auto'; s.right = left ? 'auto' : side + 'px';
  s.top = bottom ? 'auto' : off + 'px'; s.bottom = bottom ? off + 'px' : 'auto';
  box.dataset.c = corner;
}
function snap(x, y) {
  const vw = document.documentElement.clientWidth || innerWidth;
  corner = (y < innerHeight / 2 ? 't' : 'b') + (x < vw / 2 ? 'l' : 'r');
  ls(POSK, corner);
  box.classList.remove('drag');
  const s = box.style; s.left = s.top = s.right = s.bottom = '';
  place();
}
/* 拖曳（滑鼠、手指都行）：移動超過 6px 才算拖，否則是點一下 */
function dragBind(el, onTap) {
  let st = null, moved = false;
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    const r = box.getBoundingClientRect();
    st = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, id: e.pointerId }; moved = false;
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
  });
  el.addEventListener('pointermove', e => {
    if (!st || e.pointerId !== st.id) return;
    if (!moved && Math.hypot(e.clientX - st.x, e.clientY - st.y) < 6) return;
    if (!moved) { moved = true; box.classList.add('drag'); if (bub) bub.classList.remove('on'); }
    const s = box.style, W = box.offsetWidth, H = box.offsetHeight;
    s.right = s.bottom = 'auto';
    s.left = Math.max(0, Math.min(innerWidth - W, e.clientX - st.dx)) + 'px';
    s.top = Math.max(0, Math.min(innerHeight - H, e.clientY - st.dy)) + 'px';
  });
  const end = e => {
    if (!st || e.pointerId !== st.id) return;
    const r = box.getBoundingClientRect(); st = null;
    if (moved) { snap(r.left + r.width / 2, r.top + r.height / 2); el._dragged = true; setTimeout(() => { el._dragged = false; }, 50); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('click', e => { if (el._dragged) { e.preventDefault(); return; } onTap(); });
}

/* ---- 畫面 ---- */
function build() {
  if (!document.getElementById('pet-css')) { const st = document.createElement('style'); st.id = 'pet-css'; st.textContent = CSS; document.head.appendChild(st); }
  box = document.createElement('div');
  box.className = 'pet init'; box.setAttribute('role', 'complementary'); box.setAttribute('aria-label', tr('Live2D 桌寵'));
  box.innerHTML = '<div class="pet-bub" role="status" aria-live="polite"></div>'
    + '<img class="pet-sd" alt="" decoding="async">'
    + '<canvas class="pet-cv" aria-hidden="true"></canvas>'
    + '<button type="button" class="pet-hit"></button>'
    + '<div class="pet-bar"><button type="button" data-a="vo"></button><button type="button" data-a="min" title="' + tr('收起桌寵') + '" aria-label="' + tr('收起桌寵') + '">' + IC.min + '</button>'
    + '<button type="button" data-a="x" title="' + tr('關閉桌寵') + '" aria-label="' + tr('關閉桌寵') + '">' + IC.x + '</button></div>'
    + '<button type="button" class="pet-head" title="' + tr('展開桌寵') + '" aria-label="' + tr('展開桌寵') + '"><img alt="" decoding="async"></button>';
  cv = box.querySelector('.pet-cv'); bub = box.querySelector('.pet-bub');
  document.body.appendChild(box);
  dragBind(box.querySelector('.pet-hit'), talk);
  dragBind(box.querySelector('.pet-head'), () => setMin(false));
  bub.addEventListener('click', () => { bub.classList.remove('on'); });
  box.querySelector('.pet-bar').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'min') setMin(true);
    else if (b.dataset.a === 'x') close();
    else if (b.dataset.a === 'vo') { ls(VOK, voiceOn() ? '0' : null); if (!voiceOn()) stopVoice(); voBtn(); }
  });
  voBtn();
}
function voBtn() {
  const b = box && box.querySelector('[data-a="vo"]'); if (!b) return;
  const on = voiceOn(), t = tr(on ? '桌寵語音：開' : '桌寵語音：關');
  b.innerHTML = on ? IC.vo : IC.mute; b.title = t; b.setAttribute('aria-label', t); b.setAttribute('aria-pressed', String(on));
}
function setChara(id, isPicked) {
  chara = id; picked = isPicked;
  box.querySelector('.pet-sd').src = '/img/gx/sd_' + id + '.webp';
  box.querySelector('.pet-head img').src = '/img/gx/sd_' + id + '.webp';
  box.querySelector('.pet-hit').setAttribute('aria-label', NAME[id] + '：' + tr('點一下說話，拖曳可移到其他角落'));
  let pk = box.querySelector('.pet-pick');
  if (!picked && !pk) {
    pk = document.createElement('button'); pk.type = 'button'; pk.className = 'pet-pick'; pk.textContent = tr('選一位推角');
    pk.addEventListener('click', () => { try { window.dispatchEvent(new CustomEvent('sekai-oshi-open')); } catch (e) {} });
    box.appendChild(pk);
  } else if (picked && pk) pk.remove();
}
function setMin(on) {
  if (!box) return;
  box.classList.toggle('min', on); ls(MINK, on ? '1' : null);
  if (on) { stopVoice(); if (bub) bub.classList.remove('on'); }
  place();
  if (!on && !app && !ready) start(); else run();
}
function close() {
  const f = OPT.onClose;
  unmount();
  if (typeof f === 'function') f();
  try { A && A._toast && A._toast(tr('已關閉 Live2D 桌寵，可以在「快速開關」重新打開')); } catch (e) {}
}
function onOshi(e) {
  if (!mounted) return;
  let id = oshi();
  const d = e && e.detail; if (!id && d) { const n = +(typeof d === 'object' ? d.id || d.chara || d.cid : d); if (n >= 1 && n <= 26) id = n; }
  if (!id || id === chara) { if (id) setChara(id, true); return; }   // 同一位（隨機剛好抽到推角）不必重載
  setChara(id, true);
  stopVoice(); if (bub) bub.classList.remove('on');
  clipCache.clear();
  if (box.classList.contains('min')) { dropModel(); ready = false; box.classList.remove('ready'); gen++; return; }
  start();
}
const onVis = () => { run(); };
const onResize = () => { clearTimeout(placeT); placeT = setTimeout(() => { place(); if (app && box && !box.classList.contains('min')) { app.renderer.resize(box.clientWidth, box.clientHeight); fit(); } }, 120); };
const onStorage = e => { if (e.key === OSHIK) onOshi(); };
/* 視線跟著滑鼠（整個頁面都算，不只模型上面）；觸控沒有游標就不跟 */
const onPtr = e => {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  ptr = [e.clientX, e.clientY];
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; if (!model || !ready || !ptr) return; const r = cv.getBoundingClientRect(); model.focus(ptr[0] - r.left, ptr[1] - r.top); });
};

export function mount(app_, opt) {
  A = app_ || A; OPT = opt || OPT;
  if (mounted) return;
  mounted = true;
  build();
  const o = oshi();
  setChara(o || 1 + Math.floor(Math.random() * 26), !!o);
  corner = /^[tb][lr]$/.test(ls(POSK) || '') ? ls(POSK) : 'bl';
  box.dataset.c = corner;
  place();
  requestAnimationFrame(() => box && box.classList.remove('init'));
  window.addEventListener('sekai-oshi', onOshi);
  window.addEventListener('storage', onStorage);
  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onPtr, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  box._iv = setInterval(() => { if (!document.hidden) place(); }, 1500);   // 播放器收合、客服鈕出現、換頁時跟著讓位
  if (ls(MINK) === '1') { box.classList.add('min'); place(); return; }   // 收起狀態先不載 Live2D，展開才載
  start();
}
export function unmount() {
  if (!mounted) return;
  mounted = false; gen++; ready = false;
  clearTimeout(idleT); clearTimeout(bubT); clearTimeout(placeT); stopVoice();
  window.removeEventListener('sekai-oshi', onOshi);
  window.removeEventListener('storage', onStorage);
  window.removeEventListener('resize', onResize);
  window.removeEventListener('pointermove', onPtr);
  document.removeEventListener('visibilitychange', onVis);
  dropModel();
  if (app) { try { app.destroy(false, { children: true }); } catch (e) {} app = null; }
  if (box) { clearInterval(box._iv); box.remove(); }
  box = cv = bub = null; lines = null; blink0 = null;
}
