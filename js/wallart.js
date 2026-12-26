/* 桌布專區（page=wallpaper）的繪圖引擎：一張卡面原圖＋設計 → 畫進 <canvas>。js/pg-wallpaper.js 進頁才載。
   ・桌布本身要像設計過的作品，不要像工具輸出：字用 Google Fonts 的展示字型（明朝、楷書、Didone、手寫體），
     裝飾全是程式畫的路徑、漸層、紙紋與光斑；除了卡面，不用任何外部圖片。
   ・它是「桌布」：卡面要佔滿畫面，字放小、放在不擋東西的地方——
     電腦：桌面圖示在左（Windows）或右（macOS）那一條要安靜，底下留給工作列／Dock，上緣留給 macOS 選單列；
     手機：上面三成是鎖定畫面的大時鐘，下面一成半是 Dock，中間是 App 格子；鎖定畫面把卡面往下移、時鐘那段放同一張圖的模糊延伸，
     主畫面只在 Dock 上方放一行小字。guides() 在預覽上畫出示意的圖示／時鐘（下載的圖不會有）。
   ・所有尺寸都用畫布的相對單位（u = 短邊 / 1000），預覽（縮小版）跟下載的原尺寸是同一張圖；亂數用卡號＋設計當種子。
   ・進階選項（o）：字型 fo、字級 ts、裝飾多寡 dn、遮罩強度 ov、背景模糊 bl、顆粒 gr、暗角 vg、縮放 z、
     亮度／對比／飽和 br／ct／sa、鏡像 mir、多張卡 more（第二、三張的原圖）。全部有預設值，不給就是設計原本的樣子。
   ・團體主題（各團圖樣最多）與後六種設計（極簡、拍立得、霓虹、復古海報、漫畫、月曆）在 js/wallart2.js，選到才載（install() 把這裡的工具借過去）。
   ・render() 分成好幾步，每步之間讓出主執行緒（4K 不會卡住頁面），alive() 回 false 就中途放棄（換了設定）。 */
import '/js/rar.js?v=237d8eb4f5';   // 稀有度圖示（window.SekaiRar）

/* ---------- 字型：每個設計只載它用到的（Google Fonts css2，中日文字型照 unicode-range 分片，document.fonts.load 帶實際文字才會抓到需要的分片） ---------- */
const CSS = {
  serif: 'Noto+Serif+TC:wght@500;700;900', mincho: 'Shippori+Mincho+B1:wght@500;800', kai: 'LXGW+WenKai+TC:wght@400;700',
  play: 'Playfair+Display:ital,wght@0,700;0,900;1,400;1,700', corm: 'Cormorant+Garamond:ital,wght@0,500;0,600;1,400;1,600',
  vibes: 'Great+Vibes', allura: 'Allura', marker: 'Permanent+Marker', rye: 'Rye',
  sans: 'Noto+Sans+TC:wght@400;500;700;900', brush: 'Yuji+Syuku', mont: 'Montserrat:ital,wght@0,500;0,800;0,900;1,500',
};
const FAM = {
  serif: '"Noto Serif TC", "Songti TC", serif', mincho: '"Shippori Mincho B1", "Noto Serif TC", serif', kai: '"LXGW WenKai TC", "Noto Serif TC", serif',
  play: '"Playfair Display", "Noto Serif TC", serif', corm: '"Cormorant Garamond", "Noto Serif TC", serif', vibes: '"Great Vibes", "LXGW WenKai TC", cursive',
  allura: 'Allura, "LXGW WenKai TC", cursive', marker: '"Permanent Marker", "Noto Sans TC", cursive', rye: 'Rye, "Noto Serif TC", serif',
  sans: '"Noto Sans TC", sans-serif', brush: '"Yuji Syuku", "LXGW WenKai TC", serif', mont: 'Montserrat, "Noto Sans TC", sans-serif',
};
/* 進階的「字型」：把設計原本的展示字型整組換掉（小字說明用的 corm 保留） */
const FMAPS = {
  serif: { kai: 'serif', mincho: 'serif', vibes: 'play', allura: 'play', marker: 'play', rye: 'play', sans: 'serif', brush: 'serif', mont: 'play' },
  sans: { serif: 'sans', mincho: 'sans', kai: 'sans', play: 'mont', vibes: 'mont', allura: 'mont', marker: 'mont', rye: 'mont', brush: 'sans' },
  brush: { serif: 'brush', mincho: 'brush', kai: 'brush', sans: 'brush', play: 'marker', mont: 'marker', vibes: 'marker', allura: 'marker', rye: 'marker' },
  script: { serif: 'kai', mincho: 'kai', sans: 'kai', brush: 'kai', play: 'vibes', mont: 'vibes', marker: 'vibes', rye: 'vibes', allura: 'vibes' },
};
const ONE = { vibes: 1, allura: 1, marker: 1, rye: 1, brush: 1 };   // 只有一種粗細的字型（要 900 會變假粗體）
let FM = null;
const fk = k => (FM && FM[k]) || k;
const cssP = {};
function css(k) {
  if (cssP[k]) return cssP[k];
  return (cssP[k] = new Promise(res => {
    const id = 'wp-font-' + k;
    if (document.getElementById(id)) return res();
    const l = document.createElement('link');
    l.id = id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + CSS[k] + '&display=swap';
    l.onload = () => res(); l.onerror = () => { res(); setTimeout(() => { l.remove(); delete cssP[k]; }, 3e4); };   // 字型表沒載到：30 秒後拿掉標籤與記錄，之後重畫會再試（以前這次開站就一直用後備字型）
    document.head.appendChild(l);
  }));
}
const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
/* specs：[[字型簡稱, 粗細, 斜體, 文字]…]（文字決定要抓哪些中日文分片） */
export function loadFonts(specs) {
  specs = specs.map(([k, w, it, t]) => [fk(k), ONE[fk(k)] ? 400 : w, it, t]);
  const keys = [...new Set(specs.map(s => s[0]))];
  return wait(Promise.all(keys.map(css)).then(() => Promise.all(specs.map(([k, w, it, t]) =>
    document.fonts.load((it ? 'italic ' : '') + w + ' 40px ' + FAM[k], t || 'Aa').catch(() => {})))), 9000);
}
const fnt = (k, w, px, it) => { k = fk(k); return (it ? 'italic ' : '') + (ONE[k] ? 400 : w) + ' ' + Math.max(1, Math.round(px * 10) / 10) + 'px ' + FAM[k]; };

/* ---------- 小工具 ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const tick = () => new Promise(r => setTimeout(r, 0));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const free = c => { try { c.width = c.height = 0; } catch (e) {} };
const hex = h => { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgba = (h, a) => { const [r, g, b] = hex(h); return 'rgba(' + r + ',' + g + ',' + b + ',' + Math.max(0, Math.min(1, a)) + ')'; };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = h => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const CJK = /[぀-ヿ㐀-鿿豈-﫿]/;

/* 卡面填滿一個矩形：fx／fy（0～1）決定裁掉哪一邊——0 是貼左／上，1 是貼右／下；zoom > 1 再放大 */
function cover(ctx, img, x, y, w, h, fx, fy, zoom) {
  const iw = img.width, ih = img.height, s = Math.max(w / iw, h / ih) * (zoom || 1);
  const dw = iw * s, dh = ih * s;
  ctx.drawImage(img, x + (w - dw) * fx, y + (h - dh) * fy, dw, dh);
}
/* 底片顆粒／紙紋：一塊亂數小圖鋪滿 */
const tiles = {};
function grain(g, amt, mode, soft) {
  const key = (soft ? 's' : 'g');
  let t = tiles[key];
  if (!t) {
    const n = 320; t = tiles[key] = mk(n, n);
    const c = t.getContext('2d'), d = c.createImageData(n, n), r = rng(7);
    for (let i = 0; i < d.data.length; i += 4) { const v = soft ? 128 + (r() + r() + r() - 1.5) * 70 : r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    c.putImageData(d, 0, 0);
  }
  const { ctx, W, H } = g;
  ctx.save(); ctx.globalAlpha = amt; ctx.globalCompositeOperation = mode || 'overlay';
  ctx.fillStyle = ctx.createPattern(t, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.restore();
}
function lin(ctx, x0, y0, x1, y1, stops) { const gr = ctx.createLinearGradient(x0, y0, x1, y1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; }
function rad(ctx, x, y, r0, r1, stops) { const gr = ctx.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(s => gr.addColorStop(s[0], s[1])); return gr; }
function glow(ctx, x, y, r, col, a) { ctx.fillStyle = rad(ctx, x, y, 0, r, [[0, rgba(col, a)], [0.4, rgba(col, a * 0.35)], [1, rgba(col, 0)]]); ctx.fillRect(x - r, y - r, r * 2, r * 2); }

/* 字距拉開的橫排字；mode：'f' 填色、's' 描邊 */
function tr(ctx, s, x, y, track, align, mode) {
  const cs = [...String(s)], ws = cs.map(c => ctx.measureText(c).width);
  const tot = ws.reduce((a, b) => a + b, 0) + track * Math.max(0, cs.length - 1);
  let cx = align === 'center' ? x - tot / 2 : align === 'right' ? x - tot : x;
  const keep = ctx.textAlign; ctx.textAlign = 'left';
  cs.forEach((c, i) => { if (mode === 's') ctx.strokeText(c, cx, y); else ctx.fillText(c, cx, y); cx += ws[i] + track; });
  ctx.textAlign = keep; return tot;
}
const tw = (ctx, s, track) => { const cs = [...String(s)]; return cs.reduce((a, c) => a + ctx.measureText(c).width, 0) + (track || 0) * Math.max(0, cs.length - 1); };
/* 字級縮到放得下 maxW */
function fit(ctx, s, k, w, px, maxW, it, track) {
  for (let i = 0; i < 40; i++) { ctx.font = fnt(k, w, px, it); if (tw(ctx, s, (track || 0) * px) <= maxW) break; px *= 0.94; }
  return px;
}
/* 一疊橫排字：L = [字型, 粗細, 斜體, 字級, 字, 顏色, 字距(em), 行高]；空字串跳過。bottom 時 y 是最後一行的基線 */
function block(g, x, y, al, lines, maxW, bottom) {
  const { ctx } = g; ctx.textBaseline = 'alphabetic';
  const L = lines.filter(l => l && l[4]).map(l => { const px = maxW ? fit(ctx, l[4], l[0], l[1], l[3], maxW, l[2], l[6] || 0) : l[3]; return [px, l]; });
  let h = 0; L.forEach(([px, l], i) => { h += i ? px * (l[7] || 1.4) : 0; });
  let cy = bottom ? y - h : y;
  L.forEach(([px, l], i) => { if (i) cy += px * (l[7] || 1.4); ctx.font = fnt(l[0], l[1], px, l[2]); ctx.fillStyle = l[5]; tr(ctx, l[4], x, cy, (l[6] || 0) * px, al); });
  return h;
}
/* 直排：中日文一字一格；英數字成串轉 90 度；括號、長音換成直排字形 */
const VF = { '…': '︙' };
const VROT = /[ー～〜—－\-~（）()【】《》〈〉：]/;
const VBR = /[「」『』]/;
const VPUN = /[、。，．]/;
function vtoks(s) { return String(s).match(/[A-Za-z0-9][A-Za-z0-9 .,'’&\/×+#*:!?-]*|./gu) || []; }
function vlen(ctx, s, px, gap) {
  let h = 0; for (const t of vtoks(s)) h += (t.length > 1 || /[A-Za-z0-9]/.test(t)) ? ctx.measureText(t).width + px * 0.18 : px * gap;
  return h;
}
function vert(ctx, s, x, y, px, gap, mode) {
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let cy = y;
  const put = (t, X, Y) => (mode === 's' ? ctx.strokeText(t, X, Y) : ctx.fillText(t, X, Y));
  for (const t of vtoks(s)) {
    if (t.length > 1 || /[A-Za-z0-9]/.test(t)) {
      const w = ctx.measureText(t).width; ctx.save(); ctx.translate(x, cy + w / 2 + px * 0.09); ctx.rotate(Math.PI / 2); put(t, 0, 0); ctx.restore(); cy += w + px * 0.18;
    } else if (VBR.test(t)) {
      /* 直排的鉤括號自己畫（字型的直排字形不一定有）：開﹁在格子下半、關﹂在格子上半 */
      const open = t === '「' || t === '『', dbl = t === '『' || t === '』', a = px * 0.34, lw = Math.max(1, px * 0.055);
      ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = lw; ctx.lineCap = 'square';
      const draw = o => { ctx.beginPath(); if (open) { const yy = cy + px * gap * 0.72 + o; ctx.moveTo(x - a, yy); ctx.lineTo(x + a - o, yy); ctx.lineTo(x + a - o, yy + a * 0.9); } else { const yy = cy + px * gap * 0.28 - o; ctx.moveTo(x - a + o, yy - a * 0.9); ctx.lineTo(x - a + o, yy); ctx.lineTo(x + a, yy); } ctx.stroke(); };
      draw(0); if (dbl) draw(px * 0.12);
      ctx.restore(); cy += px * gap;
    } else if (VROT.test(t)) { ctx.save(); ctx.translate(x, cy + px * gap / 2); ctx.rotate(Math.PI / 2); put(t, 0, 0); ctx.restore(); cy += px * gap; }
    else if (VPUN.test(t)) { put(t, x + px * 0.6, cy + px * gap / 2 - px * 0.6); cy += px * gap; }
    else { put(VF[t] || t, x, cy + px * gap / 2); cy += px * gap; }
  }
  ctx.restore(); return cy - y;
}
/* 折行（中文逐字、英文逐詞） */
function wrap(ctx, s, maxW) {
  const out = []; let line = '';
  const parts = CJK.test(s) ? [...s] : s.split(/(\s+)/);
  for (const p of parts) { const t = line + p; if (line && ctx.measureText(t).width > maxW) { out.push(line.trim()); line = p.trimStart(); } else line = t; }
  if (line.trim()) out.push(line.trim());
  return out;
}

/* ---------- 卡面：調色、鏡像、模糊、滿版 ---------- */
/* 亮度／對比／飽和（-1～1）與左右鏡像：逐像素算一次，同一組設定只算一次 */
const PREP = new WeakMap();
function prep(img, o) {
  const br = +o.br || 0, ct = +o.ct || 0, sa = +o.sa || 0, mir = !!o.mir;
  if (!img || (!br && !ct && !sa && !mir)) return img;
  const key = [br, ct, sa, mir].join(), old = PREP.get(img);
  if (old && old.k === key) return old.c;
  const c = mk(img.width, img.height), x = c.getContext('2d');
  if (mir) { x.translate(c.width, 0); x.scale(-1, 1); }
  x.drawImage(img, 0, 0); x.setTransform(1, 0, 0, 1, 0, 0);
  if (br || ct || sa) {
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, B = 1 + br * 0.6, C = 1 + ct * 0.8, S = 1 + sa;
    for (let i = 0; i < p.length; i += 4) {
      let r = p[i] * B, gg = p[i + 1] * B, b = p[i + 2] * B;
      const l = 0.299 * r + 0.587 * gg + 0.114 * b;
      r = l + (r - l) * S; gg = l + (gg - l) * S; b = l + (b - l) * S;
      p[i] = (r - 128) * C + 128; p[i + 1] = (gg - 128) * C + 128; p[i + 2] = (b - 128) * C + 128;
    }
    x.putImageData(d, 0, 0);
  }
  if (old) free(old.c);
  PREP.set(img, { k: key, c });
  return c;
}
/* 縮成很小再放大＝柔焦。逐次減半縮小，放大時先放到 4 倍再放滿，邊緣比較不會有格子感 */
function small(im, w, h, fx, fy, z) {
  let c = mk(w * 8, h * 8); cover(c.getContext('2d'), im, 0, 0, c.width, c.height, fx, fy, z);
  while (c.width > w * 1.5) { const n = mk(c.width / 2, c.height / 2), x = n.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); free(c); c = n; }
  const m = mk(w * 4, h * 4), mx = m.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(c, 0, 0, m.width, m.height); free(c);
  return m;
}
/* 模糊的卡面填滿矩形；amt 0～1（g.bl 是使用者的「背景模糊」） */
function blurArt(g, x, y, w, h, amt, im, flipY) {
  const { ctx } = g, n = Math.max(6, Math.round(70 * (1 - Math.min(0.95, amt)))), s = small(im || g.img, n, Math.max(2, Math.round(n * h / w)), g.o.fx, g.o.fy, g.o.z);
  ctx.save(); ctx.imageSmoothingQuality = 'high';
  if (flipY) { ctx.translate(0, y); ctx.scale(1, -1); ctx.drawImage(s, x, 0, w, h); } else ctx.drawImage(s, x, y, w, h);
  ctx.restore(); free(s);
}
function art(g, x, y, w, h, im) { const { ctx } = g; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); cover(ctx, im || g.img, x, y, w, h, g.o.fx, g.o.fy, g.o.z); ctx.restore(); }
/* 滿版卡面。手機鎖定畫面：卡面往下移兩成，時鐘那段是同一張圖往上鏡射再模糊（顏色接得上，又夠安靜） */
function bleed(g) {
  const { ctx, W, H, P } = g;
  if (!P || g.home) return art(g, 0, 0, W, H);
  const y0 = Math.round(H * 0.2), h = H - y0;
  blurArt(g, 0, y0, W, h, 0.55 + g.bl * 0.4); blurArt(g, 0, y0, W, h, 0.55 + g.bl * 0.4, null, 1);
  const c = mk(W, h), cx = c.getContext('2d');
  cover(cx, g.img, 0, 0, W, h, g.o.fx, g.o.fy, g.o.z);
  cx.globalCompositeOperation = 'destination-in'; cx.fillStyle = lin(cx, 0, 0, 0, H * 0.14, [[0, 'rgba(0,0,0,0)'], [1, '#000']]); cx.fillRect(0, 0, W, h);
  ctx.drawImage(c, 0, y0); free(c);
}
/* 圖示區柔化：電腦在圖示那一側與工作列、手機在時鐘與 Dock 各壓一層很淡的漸層，圖示下的小字才看得清 */
function scrim(g, col, a) {
  const { ctx, W, H, P, X } = g; a *= g.ov;
  if (a <= 0) return;
  ctx.save();
  if (P) {
    if (!g.home) { ctx.fillStyle = lin(ctx, 0, 0, 0, H * 0.34, [[0, rgba(col, a * 0.8)], [1, rgba(col, 0)]]); ctx.fillRect(0, 0, W, H * 0.34); }
    ctx.fillStyle = lin(ctx, 0, H * 0.8, 0, H, [[0, rgba(col, 0)], [1, rgba(col, a)]]); ctx.fillRect(0, H * 0.8, W, H * 0.2);
  } else {
    ctx.fillStyle = lin(ctx, X(0), 0, X(W * 0.17), 0, [[0, rgba(col, a)], [1, rgba(col, 0)]]); ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = lin(ctx, 0, H * 0.86, 0, H, [[0, rgba(col, 0)], [1, rgba(col, a * 0.8)]]); ctx.fillRect(0, H * 0.86, W, H * 0.14);
  }
  ctx.restore();
}
/* 手機主畫面：只在 Dock 上方放一行小字 */
function tiny(g, col, sh) {
  const { ctx, W, H, I } = g, k = W / 820 * g.ts;
  const s = [I.zh, I.title].filter(Boolean).join('  ·  ');
  if (!s) return;
  ctx.save(); ctx.textBaseline = 'alphabetic';
  if (sh) { ctx.shadowColor = sh; ctx.shadowBlur = k * 8; }
  const px = fit(ctx, s, 'serif', 500, k * 22, W * 0.8, false, 0.12);
  ctx.font = fnt('serif', 500, px); ctx.fillStyle = col; tr(ctx, s, W / 2, H * 0.842, px * 0.12, 'center');
  ctx.restore();
}

/* 水彩用：變形多邊形（Tyler Hobbs 的疊層水彩畫法） */
function gauss(r) { return (r() + r() + r() + r() - 2) / 2; }
function blobPts(cx, cy, rx, ry, n, sq) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pts.push([cx + rx * Math.sign(c) * Math.pow(Math.abs(c), 2 / sq), cy + ry * Math.sign(s) * Math.pow(Math.abs(s), 2 / sq)]); }
  return pts;
}
function deform(pts, depth, amt, r) {
  let p = pts;
  for (let d = 0; d < depth; d++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      q.push(a, [(a[0] + b[0]) / 2 + gauss(r) * len * amt, (a[1] + b[1]) / 2 + gauss(r) * len * amt]);
    }
    p = q;
  }
  return p;
}
function fillPts(ctx, p) { ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath(); ctx.fill(); }

/* 四芒星（星光） */
function sparkle(ctx, x, y, r, col, a) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath();
  const t = r * 0.13;
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x + t, y - t, x + r, y); ctx.quadraticCurveTo(x + t, y + t, x, y + r); ctx.quadraticCurveTo(x - t, y + t, x - r, y); ctx.quadraticCurveTo(x - t, y - t, x, y - r);
  ctx.fill(); ctx.restore();
}
/* 新月：大圓扣掉偏移的圓 */
function moon(ctx, x, y, r, col, off) {
  ctx.save(); ctx.beginPath(); ctx.rect(x - r * 3, y - r * 3, r * 6, r * 6); ctx.arc(x + r * off, y - r * off * 0.55, r * 0.92, 0, Math.PI * 2, true); ctx.clip('evenodd');
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
/* 筆刷線：一條粗細會變的筆畫（簽名底線、花草莖） */
function brush(ctx, pts, w0, w1, col) {
  if (pts.length < 2) return;
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    const t = i / (pts.length - 1), w = (w0 + (w1 - w0) * t) * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)) / 2 + 0.3;
    L.push([pts[i][0] - dy / d * w, pts[i][1] + dx / d * w]); R.push([pts[i][0] + dy / d * w, pts[i][1] - dx / d * w]);
  }
  ctx.fillStyle = col; fillPts(ctx, L.concat(R.reverse()));
}
const bez = (p0, p1, p2, p3, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, m = 1 - t; return [m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0], m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1]]; });

/* 手繪感的小花枝：一根彎莖、互生的葉子、末端幾顆小果 */
function sprig(g, x, y, len, ang, curl, col, a) {
  const { ctx, r, u } = g;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = a;
  const stem = bez([0, 0], [len * 0.35, -len * curl * 0.5], [len * 0.7, -len * curl], [len, -len * curl * 0.6], 40);
  brush(ctx, stem, u * 2.6, u * 0.8, col);
  for (let i = 4; i < 38; i += 4) {
    const p = stem[i], q = stem[i + 1], dir = Math.atan2(q[1] - p[1], q[0] - p[0]), side = (i / 4) % 2 ? 1 : -1;
    const L = len * (0.13 - i * 0.0018) * (0.85 + r() * 0.3), w = L * 0.36, la = dir + side * (0.75 + r() * 0.25);
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(la); ctx.fillStyle = col; ctx.globalAlpha = a * (0.75 + r() * 0.25);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(L * 0.45, -w, L, 0); ctx.quadraticCurveTo(L * 0.45, w, 0, 0); ctx.fill();
    ctx.globalAlpha = a * 0.5; ctx.strokeStyle = col; ctx.lineWidth = u * 0.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L * 0.8, 0); ctx.stroke();
    ctx.restore();
  }
  const e = stem[stem.length - 1];
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(e[0] + (r() - 0.3) * len * 0.08, e[1] + (r() - 0.5) * len * 0.08, u * (2.4 + r() * 2), 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); }
  ctx.restore();
}
/* 會用 destination-out 擦色的圖樣先畫在自己的小圖層上，免得把底下的卡面一起擦掉 */
function layer(g, x, y, w, h, fn) {
  x = Math.floor(x); y = Math.floor(y);
  const c = mk(w + 2, h + 2), cx = c.getContext('2d'); cx.translate(-x, -y);
  fn(Object.assign({}, g, { ctx: cx }));
  g.ctx.drawImage(c, x, y); free(c);
}
/* 印章：四字 2×2（右行先讀）、三字以下直排一行；章框邊緣與朱泥都做一點斑駁 */
function seal(g, cx, cy, sz, chars, col, paper) { layer(g, cx - sz * 1.2, cy - sz * 1.2, sz * 2.4, sz * 2.4, h => seal0(h, cx, cy, sz, chars, col, paper)); }
function seal0(g, cx, cy, sz, chars, col, paper) {
  const { ctx, r, u } = g;
  const cs = [...chars].filter(c => CJK.test(c)).slice(0, 4), n = cs.length || 1;
  const w = n === 4 ? sz : n === 1 ? sz : sz * 0.62, h = n === 4 || n === 1 ? sz : sz * (n === 2 ? 1.12 : 1.5);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate((r() - 0.5) * 0.06);
  const p = blobPts(0, 0, w / 2, h / 2, 48, 9).map(([x, y]) => [x + (r() - 0.5) * u * 1.1, y + (r() - 0.5) * u * 1.1]);
  ctx.fillStyle = col; fillPts(ctx, p);
  ctx.fillStyle = paper; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!cs.length) { ctx.font = fnt('corm', 600, sz * 0.7, true); ctx.fillText(String(chars || '?').trim().charAt(0).toUpperCase(), 0, sz * 0.04); }
  else if (n === 4) { ctx.font = fnt('serif', 900, sz * 0.4); const o = sz * 0.215; [[o, -o], [o, o], [-o, -o], [-o, o]].forEach(([x, y], i) => ctx.fillText(cs[i], x, y)); }
  else { const px = Math.min(w * 0.72, (h * 0.86) / n); ctx.font = fnt('serif', 900, px); cs.forEach((c, i) => ctx.fillText(c, 0, -((n - 1) / 2 - i) * px * 1.02)); }
  /* 朱泥沒沾滿的斑點 */
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 70; i++) { ctx.globalAlpha = 0.25 + r() * 0.5; ctx.beginPath(); ctx.arc((r() - 0.5) * w, (r() - 0.5) * h, u * (0.2 + r() * 0.9), 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
/* 一圈墨痕（円相）：起筆重、收筆飛白 */
function enso(g, cx, cy, R, col, a) { layer(g, cx - R * 1.4, cy - R * 1.4, R * 2.8, R * 2.8, h => enso0(h, cx, cy, R, col, a)); }
function enso0(g, cx, cy, R, col, a) {
  const { ctx, r, u } = g;
  const start = -1.9 + r() * 0.3, sweep = Math.PI * 1.82;
  ctx.save(); ctx.globalAlpha = a;
  for (let k = 0; k < 5; k++) {
    const pts = [], jit = (r() - 0.5) * R * 0.03;
    for (let i = 0; i <= 120; i++) { const t = i / 120, an = start + sweep * t, rr = R + jit + Math.sin(t * 9 + k) * R * 0.008; pts.push([cx + Math.cos(an) * rr, cy + Math.sin(an) * rr]); }
    brush(ctx, pts, R * (0.26 - k * 0.04), R * 0.02, col);
  }
  /* 飛白：收筆附近擦掉幾道細紋 */
  ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = u * 0.7;
  for (let i = 0; i < 26; i++) { const rr = R * (0.94 + r() * 0.13), a0 = start + sweep * (0.55 + r() * 0.45); ctx.globalAlpha = 0.4 + r() * 0.5; ctx.beginPath(); ctx.arc(cx, cy, rr, a0, a0 + 0.25 + r() * 0.5); ctx.stroke(); }
  ctx.restore();
}
/* 音符：符頭＋符桿＋符尾 */
function note(ctx, x, y, s, col, flag) {
  ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = col; ctx.translate(x, y);
  ctx.save(); ctx.rotate(-0.35); ctx.beginPath(); ctx.ellipse(0, 0, s * 0.62, s * 0.43, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.lineWidth = s * 0.12; ctx.beginPath(); ctx.moveTo(s * 0.55, -s * 0.1); ctx.lineTo(s * 0.55, -s * 2.9); ctx.stroke();
  if (flag) { ctx.beginPath(); ctx.moveTo(s * 0.55, -s * 2.9); ctx.bezierCurveTo(s * 0.7, -s * 2.1, s * 1.6, -s * 1.9, s * 1.2, -s * 0.9); ctx.bezierCurveTo(s * 1.35, -s * 1.7, s * 0.9, -s * 2.0, s * 0.55, -s * 2.3); ctx.fill(); }
  ctx.restore();
}


/* ---------- 設計 ---------- */
/* g：{ ctx, W, H, P(直式), u, r(亂數), img, more(其他卡), o(選項), I(文字), T(要不要字), V(變體), L(桌面圖示在左), X(以圖示側為 0 的 x),
       home(手機主畫面), k(字級單位，含字級倍率), ts, dn(裝飾倍率), N(n)=裝飾數量, ov(遮罩倍率), bl(背景模糊) } */
const DES = {};

/* 1. 縱書：滿版卡面、文字那側一條淡紙色、直排明朝名字、円相、印章 */
DES.tate = {
  fonts: I => [['serif', 700, 0, I.zh + I.title], ['serif', 900, 0, I.zh], ['mincho', 500, 0, I.ja], ['corm', 500, 1, I.en + I.unit], ['corm', 600, 0, I.en]],
  steps: g => {
    const { W, H, P, u, X } = g, dark = g.V === 'ink';
    const paper = dark ? '#121319' : '#f3ede1', ink = dark ? '#efe7d6' : '#1c1916', red = dark ? '#c8433a' : '#b3342b';
    const side = g.L ? 1 : -1, st = [];
    st.push(() => bleed(g));
    st.push(() => {
      const { ctx } = g, a = Math.min(1, 0.9 * g.ov), bw = W * 0.2;
      if (P) ctx.fillStyle = lin(ctx, 0, H * 0.6, 0, H, [[0, rgba(paper, 0)], [0.4, rgba(paper, a * 0.6)], [1, rgba(paper, a)]]);
      else ctx.fillStyle = lin(ctx, X(W - bw * 2.3), 0, X(W), 0, [[0, rgba(paper, 0)], [0.45, rgba(paper, a * 0.55)], [0.75, rgba(paper, a * 0.85)], [1, rgba(paper, a)]]);
      ctx.fillRect(0, 0, W, H);
      /* 紙的纖維：細短曲線 */
      ctx.save(); ctx.strokeStyle = rgba(dark ? '#ffffff' : '#7a6a55', (dark ? 0.035 : 0.06) * g.ov); ctx.lineWidth = u * 0.5;
      for (let i = 0; i < g.N(220); i++) { const x = P ? g.r() * W : X(W - g.r() * bw * 1.2), y = P ? H * (0.7 + g.r() * 0.3) : g.r() * H, l = u * (6 + g.r() * 18), a = g.r() * 6.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.6, y + Math.sin(a + 1) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
      ctx.restore();
      grain(g, dark ? 0.07 : 0.1, 'overlay', 1);
      scrim(g, '#000', 0.16);
    });
    if (!g.T) { if (g.dn && !P) st.push(() => enso(g, X(W - W * 0.1), H * 0.42, H * 0.15, ink, 0.6)); return st; }
    if (g.home) { st.push(() => tiny(g, ink)); return st; }
    const zh = g.I.zh, n = [...zh].length;
    st.push(() => {
      const { ctx, k } = g;
      const px = Math.min((P ? W * 0.085 : H * 0.082) * g.ts, (P ? H * 0.19 : H * 0.5) / (Math.max(2, n) * 1.06));
      ctx.font = fnt('serif', 700, px);
      const nh = n ? vlen(ctx, zh, px, 1.06) : 0;
      const nx = P ? W * 0.84 : X(W - W * 0.055), top = P ? H * 0.805 - nh - px * 0.8 : H * 0.12;
      if (n) {
        if (g.dn) enso(g, nx - side * px * 0.25, top + nh * 0.46, Math.max(nh * 0.55, px * 1.5), dark ? '#d9c9a8' : '#8f2f24', (dark ? 0.16 : 0.13) * Math.min(1.5, g.dn));
        ctx.fillStyle = ink; ctx.font = fnt('serif', 700, px); vert(ctx, zh, nx, top, px, 1.06);
      }
      /* 日文名或羅馬拼音：小一號，貼在內側 */
      const px2 = px * 0.28, jx = nx - side * px * 0.98, sd = P ? 1 : side;
      ctx.globalAlpha = 0.78;
      if (g.I.ja && g.I.ja !== zh) { ctx.font = fnt('mincho', 500, px2); vert(ctx, g.I.ja, P ? nx - px * 0.98 : jx, top + px * 0.08, px2, 1.12); }
      else if (g.I.en) { ctx.font = fnt('corm', 500, px2 * 1.1, true); vert(ctx, g.I.en, P ? nx - px * 0.98 : jx, top + px * 0.08, px2, 1.1); }
      ctx.globalAlpha = 1;
      const lx = (P ? nx - px * 0.98 : jx) - sd * px * 0.34;
      if (nh) { ctx.strokeStyle = rgba(ink, 0.55); ctx.lineWidth = Math.max(1, u * 0.7); ctx.beginPath(); ctx.moveTo(lx, top + px * 0.1); ctx.lineTo(lx, top + nh * 0.92); ctx.stroke(); }
      if (g.I.title) {
        let px3 = px * 0.235; const t = '「' + g.I.title + '」';
        ctx.font = fnt('serif', 500, px3); const maxH = Math.max(nh, px * 3) * 1.05;
        while (vlen(ctx, t, px3, 1.08) > maxH && px3 > px * 0.12) { px3 *= 0.94; ctx.font = fnt('serif', 500, px3); }
        ctx.fillStyle = rgba(ink, 0.82); vert(ctx, t, lx - sd * px * 0.36, top + px * 0.55, px3, 1.08);
      }
      if (n && g.dn) seal(g, nx, top + nh + px * 0.55, px * 0.5, zh, red, paper);
      /* 下方小字：團名（斜體）與英文名（拉開字距）；電腦在紙色那條的底部，手機在名字左邊 */
      const cx = P ? W * 0.34 : X(W - W * 0.11), by = P ? H * 0.8 : H * 0.88;
      block(g, cx, by, 'center', [['corm', 500, 1, k * (P ? 30 : 24), g.I.unit, rgba(ink, 0.88)], ['corm', 600, 0, k * (P ? 18 : 15), g.I.en.toUpperCase(), rgba(ink, 0.6), 0.3, 1.9]], P ? W * 0.5 : W * 0.17, 1);
    });
    return st;
  },
};

/* 2. 雜誌封面：描邊刊頭字（放在文字那側上方、不太大）、細線、名字區 */
DES.cover = {
  fonts: I => [['play', 900, 0, I.given.toUpperCase()], ['play', 400, 1, I.line + '"“”'], ['serif', 900, 0, I.zh], ['serif', 500, 0, I.title], ['mincho', 500, 0, I.ja], ['corm', 600, 0, I.unit + I.en + 'Nº0123456789'], ['corm', 500, 1, I.en + I.title]],
  steps: g => {
    const { W, H, P, u, X } = g, light = g.V === 'light';
    const ink = light ? '#15120f' : '#fbf7ef', shade = light ? '#f6f1e8' : '#0b0b12', acc = g.I.c1, acc2 = g.I.c2;
    const al = P ? 'center' : g.L ? 'right' : 'left', ax = P ? W / 2 : X(W * 0.955), st = [];
    st.push(() => {
      const { ctx } = g;
      bleed(g);
      const a = g.ov * (light ? 0.7 : 0.75);
      ctx.fillStyle = P ? lin(ctx, 0, H * 0.45, 0, H, [[0, rgba(shade, 0)], [0.45, rgba(shade, a * 0.6)], [1, rgba(shade, a)]])
        : lin(ctx, 0, 0, 0, H, [[0, rgba(shade, a * 0.6)], [0.3, rgba(shade, 0)], [0.55, rgba(shade, 0)], [1, rgba(shade, a)]]);
      ctx.fillRect(0, 0, W, H);
      grain(g, 0.08, 'overlay');
      scrim(g, light ? '#ffffff' : '#000', light ? 0.12 : 0.2);
    });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, ink, light ? 0 : 'rgba(0,0,0,.6)')); return st; }
    st.push(() => {
      const { ctx, k } = g;
      const word = g.I.given.toUpperCase();
      /* 刊頭：電腦在文字那側上方（避開 macOS 選單列），手機在名字上方 */
      const px = fit(ctx, word, 'play', 900, (P ? W * 0.24 : H * 0.17) * g.ts, P ? W * 0.84 : W * 0.4, false, -0.02);
      ctx.font = fnt('play', 900, px); ctx.textBaseline = 'alphabetic';
      const asc = ctx.measureText(word).actualBoundingBoxAscent || px * 0.72, trk = -0.02 * px;
      const base = P ? H * 0.585 + asc : H * 0.075 + asc;
      if (word) {
        ctx.save(); ctx.globalAlpha = light ? 0.18 : 0.22; ctx.fillStyle = acc2; ctx.globalCompositeOperation = light ? 'multiply' : 'screen';
        tr(ctx, word, ax + px * 0.02, base + px * 0.02, trk, al); ctx.restore();
        ctx.save(); ctx.strokeStyle = rgba(acc, 0.85); ctx.lineWidth = Math.max(1.2, px * 0.007); ctx.globalCompositeOperation = light ? 'multiply' : 'screen';
        tr(ctx, word, ax - px * 0.012, base - px * 0.008, trk, al, 's'); ctx.restore();
        ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, px * 0.012); ctx.lineJoin = 'round';
        tr(ctx, word, ax, base, trk, al, 's');
      }
      /* 細線＋一行刊頭資訊 */
      const ly = base + px * 0.12, lw = Math.max(1, u * 0.9), rw = P ? W * 0.84 : W * 0.4, x0 = al === 'center' ? ax - rw / 2 : al === 'right' ? ax - rw : ax;
      ctx.fillStyle = ink; ctx.fillRect(x0, ly, rw, lw);
      const mp = k * (P ? 17 : 15); ctx.font = fnt('corm', 600, mp); ctx.textBaseline = 'top'; ctx.globalAlpha = 0.9;
      tr(ctx, g.I.unit.toUpperCase(), x0, ly + mp * 0.7, mp * 0.18, 'left');
      tr(ctx, 'Nº ' + g.I.id, x0 + rw, ly + mp * 0.7, mp * 0.18, 'right');
      ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
      /* 名字區：由下往上（電腦在文字那側、工作列上方；手機在 Dock 上方） */
      const by = P ? H * 0.835 : H * 0.885, mw = P ? W * 0.84 : W * 0.36;
      let line = g.I.en; if (g.I.ja && g.I.ja !== g.I.zh) line = g.I.ja + (line ? '　' + line : '');
      const cj = CJK.test(g.I.title);
      const L = [
        g.I.title ? [cj ? 'serif' : 'corm', 500, !cj, k * (P ? 26 : 21) * (cj ? 1 : 1.15), (cj ? '「' : '“') + g.I.title + (cj ? '」' : '”'), rgba(ink, 0.9)] : 0,
        ['serif', 900, 0, k * (P ? 64 : 56), g.I.zh, ink, 0.04, 1.25],
        ['mincho', 500, 0, k * (P ? 21 : 18), line, rgba(ink, 0.82), 0, 1.7],
        !P && g.I.line ? ['play', 400, 1, k * 18, '“' + g.I.line + '”', rgba(ink, 0.75), 0, 2.1] : 0,
      ];
      const h = block(g, ax, by, al, L, mw, 1);
      if (!P && h) { ctx.fillStyle = acc; ctx.fillRect(g.L ? ax + k * 16 : ax - k * 20, by - h - k * 18, k * 4, h + k * 22); }
    });
    return st;
  },
};

/* 3. 水彩：紙紋、疊層暈染、卡面邊緣化開（放大到佔畫面七成）、手繪花枝與手寫簽名 */
DES.aqua = {
  fonts: I => [['kai', 700, 0, I.zh], ['kai', 400, 0, '「」' + I.title], ['allura', 400, 0, I.en], ['corm', 500, 1, I.unit + I.line]],
  steps: g => {
    const { W, H, P, u, X } = g, dark = g.V === 'dark';
    const paper = dark ? '#1a2030' : '#f5efe3', ink = dark ? '#e3c98f' : '#2b2622';
    let box = P ? (g.home ? { x: -W * 0.04, y: H * 0.07, w: W * 1.08, h: H * 0.76 } : { x: W * 0.0, y: H * 0.27, w: W, h: H * 0.5 }) : { x: W * 0.1, y: H * 0.03, w: W * 0.67, h: H * 0.86 };
    if (!P && !g.L) box = Object.assign({}, box, { x: W - box.x - box.w });
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const cols = [g.I.c1, g.I.c2, dark ? '#8fa8ff' : '#f2a7a0'];
    const st = [];
    st.push(() => {
      const { ctx, r } = g;
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, R = (0.1 + r() * 0.3) * Math.max(W, H); ctx.fillStyle = rad(ctx, x, y, 0, R, [[0, rgba(dark ? '#000' : '#8a6d4a', 0.035)], [1, rgba('#000', 0)]]); ctx.fillRect(x - R, y - R, R * 2, R * 2); }
      ctx.strokeStyle = rgba(dark ? '#9fb0d0' : '#7a6448', 0.07); ctx.lineWidth = Math.max(0.6, u * 0.45);
      for (let i = 0; i < 700; i++) { const x = r() * W, y = r() * H, l = u * (4 + r() * 16), a = r() * 6.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 0.8) * l * 0.5, y + Math.sin(a + 0.8) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
      grain(g, dark ? 0.12 : 0.16, dark ? 'overlay' : 'multiply', 1);
    });
    /* 暈染：在卡面四周點幾團顏料（每團疊 26 層、每層約 3%），邊緣描幾次做出水漬積色的深邊 */
    const blooms = [[-0.42, -0.42, 0.36, 0], [0.44, 0.42, 0.4, 1], [0.5, -0.38, 0.24, 2], [-0.46, 0.46, 0.26, 1], [0.08, 0.52, 0.22, 0], [-0.1, -0.54, 0.2, 2]];
    if (g.dn) [0, 1, 2].forEach(pass => st.push(() => {
      const { ctx, r } = g, A = Math.min(2, g.dn);
      ctx.save(); ctx.globalCompositeOperation = dark ? 'source-over' : 'multiply';
      blooms.filter((b, i) => i % 3 === pass).forEach(([bx, by, br, ci]) => {
        const c = cols[ci], R = Math.min(box.w, box.h) * br * (0.8 + r() * 0.25), bx0 = cx + bx * box.w, by0 = cy + by * box.h;
        const base = deform(blobPts(bx0, by0, R * (1.15 + r() * 0.35), R * (0.8 + r() * 0.25), 8, 2), 2, 0.22, r);
        ctx.fillStyle = rgba(c, (dark ? 0.022 : 0.032) * A); ctx.strokeStyle = rgba(dark ? mix(c, '#ffffff', 0.3) : mix(c, '#000000', 0.25), (dark ? 0.035 : 0.04) * A); ctx.lineWidth = Math.max(1, u * 0.7);
        for (let i = 0; i < 26; i++) {
          const k = 0.7 + r() * 0.45, q = deform(base.map(([x, y]) => [bx0 + (x - bx0) * k, by0 + (y - by0) * k]), 4, 0.3, r);
          fillPts(ctx, q); if (i % 6 === 0) ctx.stroke();
        }
      });
      ctx.restore();
      if (pass === 2) {
        ctx.save();
        for (let i = 0; i < g.N(110); i++) { const a = r() * 6.3, d = 0.5 + Math.abs(gauss(r)) * 0.35; const x = cx + Math.cos(a) * box.w * d, y = cy + Math.sin(a) * box.h * d; ctx.fillStyle = rgba(cols[i % 3], (dark ? 0.35 : 0.3) + r() * 0.35); ctx.beginPath(); ctx.arc(x, y, u * (0.6 + Math.pow(r(), 3) * 6), 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }));
    /* 卡面：用半解析度的軟邊遮罩化開邊緣（ov 越大化得越開） */
    st.push(() => {
      const { ctx, r } = g, k = 0.5, e = 0.47 - 0.05 * Math.min(2, g.ov);
      const art0 = mk(box.w, box.h), ac = art0.getContext('2d');
      cover(ac, g.img, 0, 0, box.w, box.h, g.o.fx, g.o.fy, g.o.z);
      const m = mk(box.w * k, box.h * k), mc = m.getContext('2d');
      const base = deform(blobPts(box.w * k / 2, box.h * k / 2, box.w * k * e, box.h * k * (e - 0.01), 12, 4), 3, 0.2, r);
      mc.fillStyle = 'rgba(0,0,0,0.085)';
      for (let i = 0; i < 24; i++) fillPts(mc, deform(base, 3, 0.16, r));
      ac.globalCompositeOperation = 'destination-in'; ac.drawImage(m, 0, 0, box.w, box.h);
      ctx.drawImage(art0, box.x, box.y);
      free(art0); free(m);
      grain(g, 0.05, 'overlay', 1);
    });
    if (g.dn) st.push(() => {
      const L = Math.min(box.w, box.h) * 0.3, col = dark ? '#d8bf86' : mix(g.I.c1, '#2b2622', 0.55), A = Math.min(1, 0.5 + g.dn / 2);
      sprig(g, box.x + box.w * 0.92, box.y + box.h * 0.04, L, -2.35, 0.32, col, 0.85 * A);
      sprig(g, box.x + box.w * 0.97, box.y + box.h * 0.12, L * 0.7, -1.95, -0.25, col, 0.6 * A);
      if (g.dn > 1) sprig(g, box.x + box.w * 0.06, box.y + box.h * 0.95, L * 0.9, 0.62, 0.3, col, 0.8 * A);
    });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, ink)); return st; }
    st.push(() => {
      const { ctx, k } = g;
      let tx, ty, wMax;
      if (P) { tx = W / 2; ty = H * 0.8; wMax = W * 0.8; }
      else { tx = g.L ? (box.x + box.w + W) / 2 + W * 0.005 : box.x / 2 - W * 0.005; ty = H * 0.46; wMax = W - box.w - box.x - W * 0.04; }
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      if (P) { ctx.fillStyle = rad(ctx, tx, ty, 0, W * 0.5, [[0, rgba(paper, 0.8)], [0.55, rgba(paper, 0.5)], [1, rgba(paper, 0)]]); ctx.save(); ctx.translate(tx, ty); ctx.scale(1, 0.4); ctx.translate(-tx, -ty); ctx.fillRect(0, ty - W * 0.5, W, W); ctx.restore(); }
      if (!P && g.I.unit) { ctx.fillStyle = rgba(ink, 0.7); ctx.font = fnt('corm', 500, k * 24, true); tr(ctx, g.I.unit, tx, ty - k * 110, k * 2, 'center'); }
      const zp = fit(ctx, g.I.zh, 'kai', 700, k * (P ? 66 : 74), wMax, false, 0.06);
      if (g.I.zh) { ctx.fillStyle = ink; ctx.font = fnt('kai', 700, zp); tr(ctx, g.I.zh, tx, ty, zp * 0.06, 'center'); }
      /* 手寫羅馬拼音，略斜、蓋在名字下緣 */
      const ep = fit(ctx, g.I.en, 'allura', 400, k * (P ? 70 : 82), wMax * 1.05);
      if (g.I.en) {
        ctx.save(); ctx.translate(tx, ty + ep * 0.62); ctx.rotate(-0.06); ctx.font = fnt('allura', 400, ep);
        ctx.fillStyle = dark ? '#f1dca6' : mix(g.I.c1, '#3a2a22', 0.45); ctx.fillText(g.I.en, 0, 0);
        const ew = ctx.measureText(g.I.en).width;
        brush(ctx, bez([-ew * 0.48, ep * 0.22], [-ew * 0.1, ep * 0.05], [ew * 0.2, ep * 0.42], [ew * 0.55, ep * 0.1], 50), u * 0.6, u * 3.2, ctx.fillStyle);
        ctx.restore();
      }
      if (g.I.title && !P) {
        const tp = k * 25; ctx.font = fnt('kai', 400, tp); ctx.fillStyle = rgba(ink, 0.85);
        wrap(ctx, '「' + g.I.title + '」', wMax).slice(0, 2).forEach((t, i) => ctx.fillText(t, tx, ty + ep * 1.5 + i * tp * 1.45));
      }
    });
    return st;
  },
};

/* 4. 星夜：夜色調、漏光、散景光斑、星點與手寫標題（另有黎明色調） */
DES.night = {
  fonts: I => [['vibes', 400, 0, I.given + I.en], ['serif', 500, 0, I.zh], ['corm', 500, 1, I.title + I.unit], ['serif', 500, 0, I.title]],
  steps: g => {
    const { W, H, P, u, X } = g, dawn = g.V === 'dawn';
    const side = g.L ? 1 : -1;
    const pal = dawn ? ['#ffd6e6', '#fff1c9', '#cfe0ff', g.I.c1] : ['#9fd0ff', '#ffd9a0', '#ffb4d8', g.I.c1];
    const st = [];
    st.push(() => {
      const { ctx } = g, A = Math.min(1, g.ov);
      bleed(g);
      ctx.save();
      if (dawn) {
        ctx.globalAlpha = A; ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#ffc9dc'], [0.5, '#f7e6ff'], [1, '#c8d9ff']]); ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.2 * A; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#ffe3ef'], [1, '#e4ecff']]); ctx.fillRect(0, 0, W, H);
      } else {
        ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.6 * A; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#141a4a'], [0.6, '#3a2f6e'], [1, '#2a1c46']]); ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 0.45 * A; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = lin(ctx, 0, H * 0.55, 0, H, [[0, 'rgba(8,8,24,0)'], [1, 'rgba(8,8,24,0.75)']]); ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    });
    st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      /* 漏光：文字那側上角的暖光＋一道斜光 */
      const lx = X(W * 1.02), ly = -H * 0.05, R = Math.max(W, H) * 0.75, A = Math.min(1.4, g.dn);
      ctx.fillStyle = rad(ctx, lx, ly, 0, R, [[0, rgba(dawn ? '#ffd2a8' : '#ff9a5c', 0.6 * A)], [0.3, rgba(dawn ? '#ffb3cf' : '#ff4f8f', 0.26 * A)], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
      ctx.translate(X(W * 0.7), H * 0.2); ctx.rotate(side * 0.55); ctx.fillStyle = lin(ctx, -W * 0.1, 0, W * 0.1, 0, [[0, 'rgba(255,220,190,0)'], [0.5, rgba(dawn ? '#fff4e0' : '#ffc6a0', 0.16 * A)], [1, 'rgba(255,220,190,0)']]);
      ctx.fillRect(-W * 0.1, -H, W * 0.2, H * 3);
      ctx.restore();
      /* 散景光斑：避開桌面圖示那一條 */
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < g.N(22); i++) {
        const x = P ? r() * W : X(W * (0.16 + r() * 0.84)), y = Math.pow(r(), 1.2) * H * 0.85, rr = u * (14 + Math.pow(r(), 2) * 60), c = pal[i % pal.length], a = 0.07 + r() * 0.14;
        ctx.fillStyle = rad(ctx, x, y, 0, rr, [[0, rgba(c, a * 0.55)], [0.82, rgba(c, a * 0.8)], [0.93, rgba(c, a)], [1, rgba(c, 0)]]);
        ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
    st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < g.N(420); i++) { const x = r() * W, y = Math.pow(r(), 1.7) * H * 0.9, rr = u * (0.35 + Math.pow(r(), 3) * 1.4); ctx.globalAlpha = 0.3 + r() * 0.6; ctx.fillStyle = r() < 0.15 ? pal[1] : '#ffffff'; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < g.N(9); i++) { const x = P ? r() * W : X(W * (0.2 + r() * 0.8)), y = (P ? 0.36 + r() * 0.4 : Math.pow(r(), 1.5) * 0.7) * H, s = u * (6 + r() * 12); glow(ctx, x, y, s * 2.2, pal[i % 3], 0.5); sparkle(ctx, x, y, s, '#fffdf6', 0.95); }
      if (!dawn && !P && g.dn) { const mx = X(W * 0.84), my = H * 0.17, mr = u * 30; glow(ctx, mx, my, mr * 4, '#fff1cf', 0.22); moon(ctx, mx, my, mr, '#fff6df', side * 0.42); }
      ctx.restore();
      grain(g, 0.07, 'overlay', 1);
      scrim(g, dawn ? '#3a2350' : '#05050f', dawn ? 0.12 : 0.22);
    });
    if (!g.T) return st;
    const ink = dawn ? '#3a2350' : '#fff7ec';
    if (g.home) { st.push(() => tiny(g, ink, dawn ? 'rgba(255,255,255,.8)' : 'rgba(0,0,0,.6)')); return st; }
    st.push(() => {
      const { ctx, k } = g;
      const al = P ? 'center' : g.L ? 'right' : 'left', x = P ? W / 2 : X(W * 0.95), bot = P ? H * 0.835 : H * 0.885;
      const zp = k * (P ? 30 : 26), tp = k * (P ? 24 : 21), cj = CJK.test(g.I.title);
      const ty = bot, zy = ty - (g.I.title ? tp * 2 : 0), vb = zy - zp * 1.75;
      if (dawn) { ctx.save(); ctx.globalAlpha = 0.5; const gx = P ? W / 2 : X(W * 0.82); ctx.fillStyle = rad(ctx, gx, vb, 0, (P ? W * 0.6 : H * 0.42), [[0, 'rgba(255,250,252,0.9)'], [0.6, 'rgba(255,250,252,0.35)'], [1, 'rgba(255,250,252,0)']]); ctx.fillRect(0, 0, W, H); ctx.restore(); }
      ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
      const vp = fit(ctx, g.I.given, 'vibes', 400, k * (P ? 140 : 128), P ? W * 0.84 : W * 0.34);
      if (g.I.given) {
        ctx.font = fnt('vibes', 400, vp);
        ctx.save(); ctx.shadowColor = dawn ? 'rgba(255,255,255,0.95)' : rgba(g.I.c1, 0.9); ctx.shadowBlur = k * 26; ctx.fillStyle = ink; ctx.fillText(g.I.given, x, vb); ctx.restore();
        ctx.fillStyle = ink; ctx.fillText(g.I.given, x, vb);
      }
      if (g.I.zh) {
        ctx.font = fnt('serif', 500, zp); ctx.fillStyle = rgba(ink, 0.95);
        const tl = tr(ctx, g.I.zh, x, zy, zp * 0.42, al), lx0 = al === 'center' ? x - tl / 2 : al === 'left' ? x : x - tl;
        ctx.fillStyle = rgba(ink, 0.5); ctx.fillRect(lx0, zy + zp * 0.62, tl, Math.max(1, u * 0.8));
      }
      if (g.I.title) { ctx.font = cj ? fnt('serif', 500, tp) : fnt('corm', 500, tp * 1.15, true); ctx.fillStyle = rgba(ink, 0.85); ctx.fillText(g.I.title, x, ty); }
    });
    return st;
  },
};

/* 5. 畫廊：牆面打光、細框、卡紙，作品放大到佔畫面七成多；手機改成直式裁切的畫 */
DES.gallery = {
  fonts: I => [['serif', 700, 0, I.zh], ['serif', 500, 0, I.title + '《》'], ['corm', 500, 0, I.en + I.unit + 'Card illustration, Project SEKAI COLORFUL STAGE 0123456789·★'], ['corm', 500, 1, I.title + I.line]],
  steps: g => {
    const { W, H, P, u, X } = g, dark = g.V === 'dark';
    const wall = dark ? '#1b1b1f' : '#e8e3da', frameC = dark ? '#b99a5f' : '#26221e', mat = dark ? '#f0ece3' : '#f8f6f1';
    const a = P ? 0.78 : Math.max(1.35, Math.min(1.78, g.img.width / g.img.height));
    const lab = g.T && !g.home, SQ = P || W / H < 1.45;   // 直式與接近正方形：畫在上、說明牌在下
    let ow, oh, m, f, fx, fy, lw = 0;
    if (SQ) { ow = W * (g.home ? 0.84 : P ? 0.76 : 0.74); oh = ow / a; m = W * 0.045; f = W * 0.012; fx = W / 2; fy = g.home ? H * 0.44 : P ? H * 0.29 + oh / 2 + m + f : H * 0.37; }
    else {
      oh = H * 0.66; ow = oh * a; m = H * 0.038; f = H * 0.01; lw = lab ? Math.max(H * 0.3, W * 0.15) : 0;
      if (ow + 2 * (m + f) + lw + H * 0.04 > W * 0.86) { ow = W * 0.86 - 2 * (m + f) - lw - H * 0.04; oh = ow / a; }
      const fw = ow + 2 * (m + f);
      fx = X(lab ? W * 0.965 - lw - H * 0.04 - fw / 2 : W * 0.5425); fy = H * 0.455;
    }
    const FW = ow + 2 * (m + f), FH = oh + 2 * (m + f), X0 = fx - FW / 2, Y0 = fy - FH / 2;
    const st = [];
    st.push(() => {
      const { ctx } = g;
      ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
      if (g.bl > 0.6) { ctx.save(); ctx.globalAlpha = (g.bl - 0.6) * 0.5; blurArt(g, 0, 0, W, H, 0.9); ctx.restore(); }
      ctx.fillStyle = rad(ctx, fx, Y0 - H * 0.25, 0, Math.max(W, H) * 0.85, [[0, rgba(dark ? '#4a463e' : '#fbf8f2', dark ? 0.85 : 0.95)], [0.55, rgba(dark ? '#2a2825' : '#efeae2', 0.4)], [1, rgba(wall, 0)]]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = lin(ctx, 0, H * 0.75, 0, H, [[0, 'rgba(0,0,0,0)'], [1, rgba('#000', dark ? 0.35 : 0.08)]]); ctx.fillRect(0, 0, W, H);
      grain(g, dark ? 0.05 : 0.07, 'overlay', 1);
    });
    st.push(() => {
      const { ctx } = g, S = P ? W : H;
      ctx.save(); ctx.fillStyle = frameC;
      ctx.shadowColor = 'rgba(0,0,0,' + (dark ? 0.6 : 0.28) + ')'; ctx.shadowBlur = S * 0.05; ctx.shadowOffsetY = S * 0.025; ctx.fillRect(X0, Y0, FW, FH);
      ctx.shadowColor = 'rgba(0,0,0,' + (dark ? 0.5 : 0.25) + ')'; ctx.shadowBlur = S * 0.008; ctx.shadowOffsetY = S * 0.004; ctx.fillRect(X0, Y0, FW, FH);
      ctx.restore();
      if (dark) { ctx.fillStyle = lin(ctx, X0, Y0, X0 + FW, Y0 + FH, [[0, '#d8bd7f'], [0.45, '#9d7f46'], [0.7, '#c9ab6c'], [1, '#86693a']]); ctx.fillRect(X0, Y0, FW, FH); }
      ctx.strokeStyle = 'rgba(255,255,255,' + (dark ? 0.35 : 0.12) + ')'; ctx.lineWidth = Math.max(1, u * 0.8); ctx.strokeRect(X0 + f * 0.3, Y0 + f * 0.3, FW - f * 0.6, FH - f * 0.6);
      ctx.fillStyle = mat; ctx.fillRect(X0 + f, Y0 + f, FW - 2 * f, FH - 2 * f);
      ctx.save(); ctx.beginPath(); ctx.rect(X0 + f, Y0 + f, FW - 2 * f, FH - 2 * f); ctx.clip();
      ctx.fillStyle = lin(ctx, 0, Y0, 0, Y0 + FH, [[0, 'rgba(0,0,0,0.07)'], [0.12, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.02)']]); ctx.fillRect(X0, Y0, FW, FH); ctx.restore();
      const ax = fx - ow / 2, ay = fy - oh / 2, b = Math.max(2, S * 0.004);
      ctx.fillStyle = '#fffdf8'; ctx.beginPath(); ctx.moveTo(ax - b, ay - b); ctx.lineTo(ax + ow + b, ay - b); ctx.lineTo(ax + ow, ay); ctx.lineTo(ax, ay); ctx.lineTo(ax, ay + oh); ctx.lineTo(ax - b, ay + oh + b); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e2ddd2'; ctx.beginPath(); ctx.moveTo(ax + ow + b, ay - b); ctx.lineTo(ax + ow + b, ay + oh + b); ctx.lineTo(ax - b, ay + oh + b); ctx.lineTo(ax, ay + oh); ctx.lineTo(ax + ow, ay + oh); ctx.lineTo(ax + ow, ay); ctx.closePath(); ctx.fill();
      art(g, ax, ay, ow, oh);
      ctx.fillStyle = lin(ctx, ax, ay, ax + ow * 0.6, ay + oh, [[0, 'rgba(255,255,255,0.10)'], [0.45, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(ax, ay, ow, oh);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(1, u * 0.5); ctx.strokeRect(ax, ay, ow, oh);
    });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, dark ? '#e8e3da' : '#3a3530')); return st; }
    st.push(() => {
      const { ctx } = g;
      const k = (P ? W / 900 : SQ ? W / 1350 : H / 1000) * g.ts, pad = k * 26;
      const lines = [];
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      const LW = P ? W * 0.56 : SQ ? W * 0.4 : lw, inner = LW - pad * 2;
      lines.push(['serif', 700, k * 32, 0, g.I.zh, '#1d1b18', 1.2]);
      lines.push(['corm', 500, k * 24, 0, g.I.en, '#55504a', 1.15]);
      if (g.I.title) {
        const cj = CJK.test(g.I.title), f2 = cj ? 'serif' : 'corm', s2 = k * (cj ? 21 : 25);
        ctx.font = fnt(f2, 500, s2, !cj);
        wrap(ctx, cj ? '《' + g.I.title + '》' : g.I.title, inner).slice(0, P ? 1 : 3).forEach((t, i) => lines.push([f2, 500, s2, !cj, t, '#2c2924', 1.5, i === 0 ? 0.9 : 0]));
      }
      lines.push(['corm', 500, k * 19, 0, g.I.unit + (g.I.rar ? ' ·' : ''), '#66605a', 1.5, 0.9, g.I.rar]);   // 第 9 格：後面接稀有度的圖
      if (!P) lines.push(['corm', 500, k * 18, 1, 'Card illustration, Project SEKAI', '#87807a', 1.35]);
      const ls = lines.filter(L => L[4]);
      let h = pad * 1.2; ls.forEach(L => { h += L[2] * L[6] + (L[7] ? L[2] * L[7] : 0); }); h += pad * 0.4;
      let lx, ly;
      if (SQ) { lx = (W - LW) / 2; ly = Math.min(H * (P ? 0.84 : 0.9) - h, Y0 + FH + H * 0.025); }
      else { lx = g.L ? X0 + FW + H * 0.04 : X0 - H * 0.04 - LW; ly = Y0 + FH - h; }
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = k * 10; ctx.shadowOffsetY = k * 4; ctx.fillStyle = '#fbfaf6'; ctx.fillRect(lx, ly, LW, h); ctx.restore();
      let y = ly + pad * 1.2;
      ls.forEach(L => { y += (L[7] ? L[2] * L[7] : 0) + L[2]; ctx.font = fnt(L[0], L[1], L[2], L[3]); ctx.fillStyle = L[5]; const s = L[4]; ctx.fillText(ctx.measureText(s).width > inner ? s.slice(0, Math.floor(s.length * inner / ctx.measureText(s).width)) : s, lx + pad, y); if (L[8]) window.SekaiRar.draw(ctx, L[8], lx + pad + Math.min(inner, ctx.measureText(s).width) + L[2] * 0.35, y - L[2] * 0.3, L[2] * 1.05, { t: g.I.rarT }); y += L[2] * (L[6] - 1); });
      ctx.fillStyle = g.I.c1; ctx.beginPath(); ctx.arc(lx + LW - pad * 0.9, ly + pad * 0.95, k * 7, 0, Math.PI * 2); ctx.fill();
    });
    return st;
  },
};


/* 設計表（id 順序＝介面上的順序；v：色調，第一個是預設；x：畫法在 js/wallart2.js；m：最多用幾張卡） */
export const DESIGNS = [
  { id: 'tate', v: ['paper', 'ink'] }, { id: 'cover', v: ['dark', 'light'] }, { id: 'aqua', v: ['light', 'dark'] },
  { id: 'night', v: ['night', 'dawn'] }, { id: 'gallery', v: ['light', 'dark'] }, { id: 'unit', v: [], x: 1 },
  { id: 'mini', v: ['light', 'dark'], x: 1 }, { id: 'polar', v: ['paper', 'blur'], x: 1, m: 3 }, { id: 'neon', v: ['pink', 'blue'], x: 1 },
  { id: 'retro', v: ['cream', 'navy'], x: 1 }, { id: 'manga', v: ['mono', 'color'], x: 1, m: 3 }, { id: 'cal', v: ['light', 'dark'], x: 1 },
];
export const SIZES = [
  { id: 'fhd', w: 1920, h: 1080 }, { id: 'qhd', w: 2560, h: 1440 }, { id: 'uhd', w: 3840, h: 2160 },
  { id: 'uw', w: 3440, h: 1440 }, { id: 'phone', w: 1179, h: 2556 }, { id: 'and', w: 1080, h: 2400 },
];
export function fontsFor(design, I) { return (DES[design] || DES.tate).fonts(I); }

/* 團體主題與後六種設計：選到才載，把這裡的工具借給它 */
const KIT = { DES, fnt, fit, tr, block, wrap, vert, vlen, lin, rad, glow, grain, rgba, mix, lum, mk, free, cover, art, blurArt, bleed, scrim, tiny, sparkle, moon, note, gauss, CJK };
let P2 = null;
export function more() {
  return P2 || (P2 = import(new URL('/js/wallart2.min.js?v=66d6940682', location.origin).href).then(m => { m.install(KIT); }, e => { P2 = null; throw e; }));
}

/* 畫：cv 是目標畫布（尺寸已設好）；o = { design, variant, text, fx, fy, flip(圖示在右), pm(手機 lock/home), seed, 進階… }；I = 文字資料；回傳 false 代表中途放棄 */
export async function render(cv, img, o, I, prog, alive) {
  if (!DES[o.design] && (DESIGNS.find(d => d.id === o.design) || {}).x) await more();
  const D = DES[o.design] || DES.tate, fm = FMAPS[o.fo] || null;
  FM = fm;
  await loadFonts(D.fonts(I));
  if (I.rar) await window.SekaiRar.load();   // 展場標籤上的稀有度圖要先載好
  if (alive && !alive()) return false;
  const W = cv.width, H = cv.height, ctx = cv.getContext('2d'), P = H > W * 1.05, ts = +o.ts || 1, L = !o.flip, dn = o.dn == null ? 1 : +o.dn;
  const g = {
    ctx, W, H, P, u: Math.min(W, H) / 1000, r: rng(((o.seed | 0) * 2654435761) ^ (o.design.length * 977)), img: prep(img, o), more: (o.more || []).filter(Boolean).map(m => prep(m, o)),
    o, I, T: o.text !== false, V: o.variant, L, X: x => (L ? x : W - x), home: P && o.pm === 'home', ts, k: (P ? W / 820 : H / 1000) * ts,
    dn, N: n => Math.round(n * dn), ov: o.ov == null ? 1 : +o.ov, bl: o.bl == null ? 0.5 : +o.bl,
  };
  ctx.save(); ctx.clearRect(0, 0, W, H);
  const st = D.steps(g);
  /* 最後：使用者加的暗角與底片顆粒 */
  if (o.vg > 0) st.push(() => { ctx.fillStyle = rad(ctx, W / 2, H / 2, Math.min(W, H) * 0.25, Math.hypot(W, H) * 0.58, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,' + Math.min(0.85, o.vg * 0.8) + ')']]); ctx.fillRect(0, 0, W, H); });
  if (o.gr > 0) st.push(() => grain(g, Math.min(0.5, o.gr * 0.32), 'overlay'));
  for (let i = 0; i < st.length; i++) {
    FM = fm;   // 預覽和縮圖可能交錯在畫，每步都設回這一張的字型
    ctx.save(); st[i](); ctx.restore();
    if (prog) prog((i + 1) / st.length);
    await tick();
    if (alive && !alive()) { ctx.restore(); return false; }
  }
  ctx.restore();
  return true;
}

/* 預覽上的示意：桌面圖示、工作列／Dock、手機時鐘或 App 格子（只畫在預覽，下載的圖沒有） */
export function guides(cv, o) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, P = H > W * 1.05, u = Math.min(W, H) / 1000;
  const box = (x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); c.fill(); c.stroke(); };
  c.save(); c.fillStyle = 'rgba(255,255,255,0.42)'; c.strokeStyle = 'rgba(0,0,0,0.3)'; c.lineWidth = Math.max(1, u * 1.6);
  if (P) {
    if (o.pm === 'home') {
      const s = W * 0.155, gx = (W - s * 4) / 5;
      for (let r = 0; r < 6; r++) for (let k = 0; k < 4; k++) { const x = gx + k * (s + gx), y = H * 0.075 + r * s * 1.62; box(x, y, s, s, s * 0.24); c.fillRect(x + s * 0.15, y + s * 1.12, s * 0.7, s * 0.1); }
      box(W * 0.035, H * 0.875, W * 0.93, H * 0.095, W * 0.09);
    } else {
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = '600 ' + (W * 0.05) + 'px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.8)';
      c.shadowColor = 'rgba(0,0,0,0.35)'; c.shadowBlur = W * 0.02;
      c.fillText('Monday, December 7', W / 2, H * 0.105);
      c.font = '700 ' + (W * 0.25) + 'px system-ui, sans-serif'; c.fillText('9:41', W / 2, H * 0.215);
      c.shadowBlur = 0; c.fillStyle = 'rgba(255,255,255,0.42)';
      [W * 0.15, W * 0.85].forEach(x => { c.beginPath(); c.arc(x, H * 0.92, W * 0.065, 0, 7); c.fill(); c.stroke(); });
    }
    c.fillStyle = 'rgba(255,255,255,0.75)'; box(W * 0.33, H * 0.985, W * 0.34, H * 0.005, 9);
  } else {
    const s = H * 0.055, L = !o.flip, x = L ? W * 0.014 : W * 0.986 - s;
    for (let r = 0; r < 6; r++) { const y = H * (L ? 0.03 : 0.06) + r * s * 1.85; box(x, y, s, s, s * 0.18); c.fillRect(x - s * 0.08, y + s * 1.12, s * 1.16, s * 0.14); }
    if (L) { c.fillStyle = 'rgba(20,20,28,0.55)'; c.fillRect(0, H * 0.952, W, H * 0.048); c.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = -4; i <= 4; i++) box(W / 2 + i * H * 0.05 - H * 0.016, H * 0.96, H * 0.032, H * 0.032, H * 0.006); }
    else { c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(0, 0, W, H * 0.026); box(W * 0.3, H * 0.915, W * 0.4, H * 0.075, H * 0.02); }
  }
  c.restore();
}
