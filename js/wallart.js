/* 桌布專區（page=wallpaper）的繪圖引擎：一張卡面原圖＋設計 → 畫進 <canvas>。js/pg-wallpaper.js 進頁才載。
   ・桌布本身要像設計過的作品，不要像工具輸出：字用 Google Fonts 的展示字型（明朝、楷書、Didone、手寫體），
     裝飾全是程式畫的路徑、漸層、紙紋與光斑；除了卡面與站上的團體標誌，不用任何外部圖片。
   ・所有尺寸都用畫布的相對單位（u = 短邊 / 1000），預覽（縮小版）跟下載的原尺寸是同一張圖；
     亂數用卡號＋設計當種子，預覽與下載的星星、水彩暈染位置都一樣。
   ・render() 分成好幾步，每步之間讓出主執行緒（4K 不會卡住頁面），alive() 回 false 就中途放棄（換了設定）。 */

/* ---------- 字型：每個設計只載它用到的（Google Fonts css2，中日文字型照 unicode-range 分片，document.fonts.load 帶實際文字才會抓到需要的分片） ---------- */
const CSS = {
  serif: 'Noto+Serif+TC:wght@500;700;900', mincho: 'Shippori+Mincho+B1:wght@500;800', kai: 'LXGW+WenKai+TC:wght@400;700',
  play: 'Playfair+Display:ital,wght@0,700;0,900;1,400;1,700', corm: 'Cormorant+Garamond:ital,wght@0,500;0,600;1,400;1,600',
  vibes: 'Great+Vibes', allura: 'Allura', marker: 'Permanent+Marker', rye: 'Rye',
};
const FAM = {
  serif: '"Noto Serif TC", "Songti TC", serif', mincho: '"Shippori Mincho B1", "Noto Serif TC", serif', kai: '"LXGW WenKai TC", "Noto Serif TC", serif',
  play: '"Playfair Display", "Noto Serif TC", serif', corm: '"Cormorant Garamond", "Noto Serif TC", serif', vibes: '"Great Vibes", cursive',
  allura: 'Allura, cursive', marker: '"Permanent Marker", "Noto Serif TC", cursive', rye: 'Rye, "Noto Serif TC", serif',
};
const cssP = {};
function css(k) {
  if (cssP[k]) return cssP[k];
  return (cssP[k] = new Promise(res => {
    const id = 'wp-font-' + k;
    if (document.getElementById(id)) return res();
    const l = document.createElement('link');
    l.id = id; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + CSS[k] + '&display=swap';
    l.onload = () => res(); l.onerror = () => res();
    document.head.appendChild(l);
  }));
}
const wait = (p, ms) => Promise.race([p, new Promise(r => setTimeout(r, ms))]);
/* specs：[[字型簡稱, 粗細, 斜體, 文字]…]（文字決定要抓哪些中日文分片） */
export function loadFonts(specs) {
  const keys = [...new Set(specs.map(s => s[0]))];
  return wait(Promise.all(keys.map(css)).then(() => Promise.all(specs.map(([k, w, it, t]) =>
    document.fonts.load((it ? 'italic ' : '') + w + ' 40px ' + FAM[k], t || 'Aa').catch(() => {})))), 9000);
}
const fnt = (k, w, px, it) => (it ? 'italic ' : '') + w + ' ' + Math.max(1, Math.round(px * 10) / 10) + 'px ' + FAM[k];

/* ---------- 小工具 ---------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const tick = () => new Promise(r => setTimeout(r, 0));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const free = c => { try { c.width = c.height = 0; } catch (e) {} };
const hex = h => { h = String(h || '#888').replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgba = (h, a) => { const [r, g, b] = hex(h); return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'; };
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = h => { const [r, g, b] = hex(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const CJK = /[぀-ヿ㐀-鿿豈-﫿]/;

/* 卡面填滿一個矩形：fx／fy（0～1）決定裁掉哪一邊——0 是貼左／上，1 是貼右／下 */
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
/* g：{ ctx, W, H, P(直式), u, r(亂數), img, o(選項), I(文字資料), T(要不要字), V(變體), flip(文字在左) } */
const DES = {};

/* 1. 縱書：紙色漸層帶、直排明朝大字、円相、印章、留白 */
DES.tate = {
  fonts: I => [['serif', 700, 0, I.zh + I.title], ['serif', 900, 0, I.zh], ['mincho', 500, 0, I.ja], ['corm', 500, 1, I.en + I.unit], ['corm', 600, 0, I.en]],
  steps: g => {
    const { W, H, P, u } = g, dark = g.V === 'ink';
    const paper = dark ? '#121319' : '#f3ede1', ink = dark ? '#efe7d6' : '#1c1916', red = dark ? '#c8433a' : '#b3342b';
    const bw = P ? W * 0.42 : W * 0.33, side = g.flip ? -1 : 1, X = x => (side > 0 ? x : W - x);
    /* 直式（手機）：紙色從下往上淡出，直排名字在右下；橫式：紙色帶在右（或左） */
    const bc = P ? X(W * 0.72) : X(W - bw * 0.5), capX = P ? X(W * 0.24) : bc;
    const st = [];
    st.push(() => cover(g.ctx, g.img, 0, 0, W, H, g.o.fx, g.o.fy));
    st.push(() => {
      const { ctx } = g;
      if (P) ctx.fillStyle = lin(ctx, 0, H * 0.4, 0, H, [[0, rgba(paper, 0)], [0.18, rgba(paper, 0.45)], [0.36, rgba(paper, 0.88)], [1, rgba(paper, 0.97)]]);
      else {
        const x0 = X(W - bw * 1.75), x1 = X(W - bw * 0.95), x2 = X(W);
        ctx.fillStyle = lin(ctx, x0, 0, x2, 0, [[0, rgba(paper, 0)], [0.35, rgba(paper, 0.5)], [Math.abs(x1 - x0) / Math.abs(x2 - x0), rgba(paper, 0.9)], [1, rgba(paper, 0.97)]]);
      }
      ctx.fillRect(0, 0, W, H);
      /* 紙的纖維：細短曲線 */
      ctx.save(); ctx.strokeStyle = rgba(dark ? '#ffffff' : '#7a6a55', dark ? 0.035 : 0.06); ctx.lineWidth = u * 0.5;
      for (let i = 0; i < 260; i++) { const x = P ? g.r() * W : X(W - g.r() * bw * 1.1), y = P ? H * (0.55 + g.r() * 0.45) : g.r() * H, l = u * (6 + g.r() * 18), a = g.r() * 6.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.6, y + Math.sin(a + 1) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
      ctx.restore();
      grain(g, dark ? 0.07 : 0.1, 'overlay', 1);
    });
    if (!g.T) {
      st.push(() => enso(g, bc, P ? H * 0.75 : H * 0.48, (P ? W * 0.22 : H * 0.24), ink, 0.85));
      return st;
    }
    const zh = g.I.zh, n = [...zh].length;
    st.push(() => {
      const { ctx } = g;
      const px = Math.min(P ? W * 0.13 : H * 0.112, (P ? H * 0.28 : H * 0.6) / (Math.max(2, n) * 1.06));
      ctx.font = fnt('serif', 700, px);
      const nh = vlen(ctx, zh, px, 1.06);
      const top = P ? H * 0.6 : (H - nh) * 0.42, nx = bc + side * px * 0.42;
      /* 円相在名字後面，淡淡一圈 */
      enso(g, nx - side * px * 0.2, top + nh * 0.46, Math.max(nh * 0.55, px * 1.5), dark ? '#d9c9a8' : '#8f2f24', dark ? 0.16 : 0.13);
      ctx.fillStyle = ink; ctx.font = fnt('serif', 700, px); vert(ctx, zh, nx, top, px, 1.06);
      /* 日文名或羅馬拼音：小一號，貼在左側 */
      const px2 = px * 0.28, jx = nx - side * px * 0.98;
      ctx.globalAlpha = 0.78;
      if (g.I.ja && g.I.ja !== zh) { ctx.font = fnt('mincho', 500, px2); vert(ctx, g.I.ja, jx, top + px * 0.08, px2, 1.12); }
      else { ctx.font = fnt('corm', 500, px2 * 1.1, true); vert(ctx, g.I.en, jx, top + px * 0.08, px2, 1.1); }
      ctx.globalAlpha = 1;
      /* 細直線 */
      ctx.strokeStyle = rgba(ink, 0.55); ctx.lineWidth = Math.max(1, u * 0.7);
      const lx = jx - side * px * 0.34; ctx.beginPath(); ctx.moveTo(lx, top + px * 0.1); ctx.lineTo(lx, top + nh * 0.92); ctx.stroke();
      /* 卡名：再往外一行，「」換成直排括號 */
      if (g.I.title) {
        let px3 = px * 0.235; const t = '「' + g.I.title + '」';
        ctx.font = fnt('serif', 500, px3); const maxH = nh * 1.05;
        while (vlen(ctx, t, px3, 1.08) > maxH && px3 > px * 0.12) { px3 *= 0.94; ctx.font = fnt('serif', 500, px3); }
        ctx.fillStyle = rgba(ink, 0.82); vert(ctx, t, lx - side * px * 0.36, top + px * 0.55, px3, 1.08);
      }
      /* 印章 */
      seal(g, nx, top + nh + px * 0.62, px * 0.6, zh, red, paper);
      /* 下方：團名（斜體）與英文名（小型大寫、拉開字距） */
      const by = P ? H * 0.925 : H * 0.905;
      ctx.fillStyle = rgba(ink, 0.88); ctx.textBaseline = 'alphabetic';
      ctx.font = fnt('corm', 500, P ? W * 0.04 : H * 0.026, true);
      const uw = tw(ctx, g.I.unit), ufit = P ? Math.min(1, W * 0.4 / uw) : 1; ctx.font = fnt('corm', 500, (P ? W * 0.04 : H * 0.026) * ufit, true);
      tr(ctx, g.I.unit, capX, by, 0, 'center');
      ctx.font = fnt('corm', 600, P ? W * 0.024 : H * 0.0165); ctx.fillStyle = rgba(ink, 0.6);
      tr(ctx, g.I.en.toUpperCase(), capX, by + (P ? W * 0.05 : H * 0.034), (P ? W : H) * 0.006, 'center');
      ctx.strokeStyle = rgba(ink, 0.4); ctx.lineWidth = Math.max(1, u * 0.6);
      const rw = (P ? W : H) * 0.05; ctx.beginPath(); ctx.moveTo(capX - rw, by - (P ? W * 0.075 : H * 0.05)); ctx.lineTo(capX + rw, by - (P ? W * 0.075 : H * 0.05)); ctx.stroke();
    });
    return st;
  },
};

/* 2. 雜誌封面：巨大描邊標題字、套印錯位、細線、左下角的人名區 */
DES.cover = {
  fonts: I => [['play', 900, 0, I.given.toUpperCase()], ['play', 400, 1, I.line + '"“”'], ['serif', 900, 0, I.zh], ['serif', 500, 0, I.title], ['mincho', 500, 0, I.ja], ['corm', 600, 0, I.unit + I.en + 'Nº0123456789'], ['corm', 500, 1, I.en + I.title]],
  steps: g => {
    const { W, H, P, u } = g, light = g.V === 'light';
    const ink = light ? '#15120f' : '#fbf7ef', shade = light ? '#f6f1e8' : '#0b0b12', acc = g.I.c1, acc2 = g.I.c2;
    const side = g.flip ? -1 : 1, X = x => (side > 0 ? x : W - x), AL = side > 0 ? 'left' : 'right', AR = side > 0 ? 'right' : 'left';
    const st = [];
    st.push(() => {
      const { ctx } = g;
      cover(ctx, g.img, 0, 0, W, H, g.o.fx, g.o.fy);
      ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, rgba(shade, light ? 0.62 : 0.55)], [P ? 0.36 : 0.42, rgba(shade, 0)], [P ? 0.6 : 0.55, rgba(shade, 0)], [1, rgba(shade, light ? 0.78 : 0.82)]]);
      ctx.fillRect(0, 0, W, H);
      grain(g, 0.08, 'overlay');
    });
    if (!g.T) {
      st.push(() => { const { ctx } = g; ctx.strokeStyle = rgba(ink, 0.7); ctx.lineWidth = Math.max(1, u * 0.9); const y = P ? H * 0.3 : H * 0.36; ctx.beginPath(); ctx.moveTo(W * 0.05, y); ctx.lineTo(W * 0.95, y); ctx.stroke(); });
      return st;
    }
    st.push(() => {
      const { ctx } = g;
      const word = g.I.given.toUpperCase(), maxW = W * (P ? 0.9 : 0.9);
      const px = fit(ctx, word, 'play', 900, P ? W * 0.42 : H * 0.3, maxW, false, -0.02);
      ctx.font = fnt('play', 900, px); ctx.textBaseline = 'alphabetic';
      const m = ctx.measureText(word), asc = m.actualBoundingBoxAscent || px * 0.72;
      const base = (P ? H * 0.16 : H * 0.07) + asc, cx = W / 2, trk = -0.02 * px;
      /* 三層：淡淡的實心（團色）、錯位的角色色描邊、主描邊 */
      ctx.save(); ctx.globalAlpha = light ? 0.18 : 0.22; ctx.fillStyle = acc2; ctx.globalCompositeOperation = light ? 'multiply' : 'screen';
      tr(ctx, word, cx + px * 0.025, base + px * 0.025, trk, 'center'); ctx.restore();
      ctx.save(); ctx.strokeStyle = rgba(acc, 0.85); ctx.lineWidth = Math.max(1.2, px * 0.006); ctx.globalCompositeOperation = light ? 'multiply' : 'screen';
      tr(ctx, word, cx - px * 0.012, base - px * 0.008, trk, 'center', 's'); ctx.restore();
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1.5, px * 0.011); ctx.lineJoin = 'round';
      tr(ctx, word, cx, base, trk, 'center', 's');
      /* 細線＋一行刊頭資訊 */
      const ly = base + px * 0.1, lw = Math.max(1, u * 0.9);
      ctx.fillStyle = ink; ctx.fillRect(W * 0.05, ly, W * 0.9, lw);
      const mp = P ? W * 0.026 : H * 0.019; ctx.font = fnt('corm', 600, mp); ctx.textBaseline = 'top'; ctx.globalAlpha = 0.9;
      tr(ctx, g.I.unit.toUpperCase(), W * 0.05, ly + mp * 0.7, mp * 0.18, 'left');
      tr(ctx, 'Nº ' + g.I.id, W * 0.95, ly + mp * 0.7, mp * 0.18, 'right');
      if (!P) { ctx.font = fnt('corm', 500, mp, true); tr(ctx, g.I.rar === 'Birthday' ? 'Birthday Edition' : 'Colorful Stage', W / 2, ly + mp * 0.62, mp * 0.12, 'center'); }
      ctx.globalAlpha = 1;
    });
    st.push(() => {
      const { ctx } = g;
      const k = P ? W / 900 : H / 1000, x = X(P ? W * 0.08 : W * 0.06);
      const bottom = P ? H * 0.86 : H * 0.9;
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = AL;
      /* 由下往上排：英日名、中文大名、卡名 */
      const s3 = k * (P ? 30 : 25); ctx.fillStyle = rgba(ink, 0.82);
      let line = g.I.en; if (g.I.ja && g.I.ja !== g.I.zh) line = g.I.ja + '　' + line;
      ctx.font = fnt('mincho', 500, s3); ctx.fillText(line, x, bottom);
      const s2 = fit(ctx, g.I.zh, 'serif', 900, k * (P ? 120 : 92), P ? W * 0.84 : W * 0.4, false, 0.04);
      ctx.font = fnt('serif', 900, s2); ctx.fillStyle = ink;
      const yN = bottom - s3 * 1.6; tr(ctx, g.I.zh, x, yN, s2 * 0.04, AL);
      if (g.I.title) {
        const s1 = k * (P ? 34 : 28); const cj = CJK.test(g.I.title);
        ctx.font = cj ? fnt('serif', 500, s1) : fnt('corm', 500, s1 * 1.15, true); ctx.fillStyle = rgba(ink, 0.9);
        const tl = wrap(ctx, (cj ? '「' : '“') + g.I.title + (cj ? '」' : '”'), P ? W * 0.84 : W * 0.42).slice(0, 2);
        tl.reverse().forEach((t, i) => ctx.fillText(t, x, yN - s2 * 1.02 - i * s1 * 1.4));
        /* 側邊色條 */
        const top = yN - s2 * 1.02 - (tl.length - 1) * s1 * 1.4 - s1;
        ctx.fillStyle = acc; ctx.fillRect(x - side * k * 22, top, side * k * 4, bottom - top);
      }
      /* 一句話（右下） */
      if (g.I.line) {
        const s4 = k * (P ? 30 : 24); ctx.font = fnt('play', 400, s4, true); ctx.fillStyle = rgba(ink, 0.88); ctx.textAlign = P ? 'center' : AR;
        const lx = P ? W / 2 : X(W * 0.94), ly = P ? H * 0.935 : H * 0.9;
        ctx.fillText('“' + g.I.line + '”', lx, ly);
        if (!P) { ctx.fillStyle = rgba(ink, 0.5); ctx.fillRect(lx - side * k * 160, ly + s4 * 0.7, side * k * 160, Math.max(1, u * 0.8)); }
      }
      ctx.textAlign = 'left';
    });
    return st;
  },
};

/* 3. 水彩：紙紋、疊層暈染、卡面邊緣化開、手繪花枝與手寫簽名 */
DES.aqua = {
  fonts: I => [['kai', 700, 0, I.zh], ['kai', 400, 0, '「」' + I.title], ['allura', 400, 0, I.en], ['corm', 500, 1, I.unit + I.line]],
  steps: g => {
    const { W, H, P, u } = g, dark = g.V === 'dark';
    const paper = dark ? '#1a2030' : '#f5efe3', ink = dark ? '#e3c98f' : '#2b2622';
    const side = g.flip ? -1 : 1;
    let box = P ? { x: W * 0.04, y: H * 0.1, w: W * 0.92, h: H * 0.52 } : { x: W * 0.035, y: H * 0.06, w: W * 0.63, h: H * 0.88 };
    if (side < 0 && !P) box = Object.assign({}, box, { x: W - box.x - box.w });
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const cols = [g.I.c1, g.I.c2, dark ? '#8fa8ff' : '#f2a7a0'];
    const st = [];
    st.push(() => {
      const { ctx, r } = g;
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      /* 紙面深淺不均 */
      for (let i = 0; i < 26; i++) { const x = r() * W, y = r() * H, R = (0.1 + r() * 0.3) * Math.max(W, H); ctx.fillStyle = rad(ctx, x, y, 0, R, [[0, rgba(dark ? '#000' : '#8a6d4a', 0.035)], [1, rgba('#000', 0)]]); ctx.fillRect(x - R, y - R, R * 2, R * 2); }
      ctx.strokeStyle = rgba(dark ? '#9fb0d0' : '#7a6448', 0.07); ctx.lineWidth = Math.max(0.6, u * 0.45);
      for (let i = 0; i < 700; i++) { const x = r() * W, y = r() * H, l = u * (4 + r() * 16), a = r() * 6.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a + 0.8) * l * 0.5, y + Math.sin(a + 0.8) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
      grain(g, dark ? 0.12 : 0.16, dark ? 'overlay' : 'multiply', 1);
    });
    /* 三種顏色的暈染，各疊 26 層（每層 2.6% 不透明） */
    /* 暈染：在卡面四周點幾團顏料（每團疊 20 層、每層約 2%），邊緣再描幾次做出水漬積色的深邊 */
    const blooms = [[-0.42, -0.42, 0.36, 0], [0.44, 0.42, 0.4, 1], [0.5, -0.38, 0.24, 2], [-0.46, 0.46, 0.26, 1], [0.08, 0.52, 0.22, 0], [-0.1, -0.54, 0.2, 2]];
    [0, 1, 2].forEach(pass => st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = dark ? 'source-over' : 'multiply';
      blooms.filter((b, i) => i % 3 === pass).forEach(([bx, by, br, ci]) => {
        const c = cols[ci], R = Math.min(box.w, box.h) * br * (0.8 + r() * 0.25), bx0 = cx + bx * box.w, by0 = cy + by * box.h;
        const base = deform(blobPts(bx0, by0, R * (1.15 + r() * 0.35), R * (0.8 + r() * 0.25), 8, 2), 2, 0.22, r);
        ctx.fillStyle = rgba(c, dark ? 0.022 : 0.032); ctx.strokeStyle = rgba(dark ? mix(c, '#ffffff', 0.3) : mix(c, '#000000', 0.25), dark ? 0.035 : 0.04); ctx.lineWidth = Math.max(1, u * 0.7);
        for (let i = 0; i < 26; i++) {
          const k = 0.7 + r() * 0.45, q = deform(base.map(([x, y]) => [bx0 + (x - bx0) * k, by0 + (y - by0) * k]), 4, 0.3, r);
          fillPts(ctx, q); if (i % 6 === 0) ctx.stroke();
        }
      });
      ctx.restore();
      if (pass === 2) {
        /* 濺點 */
        ctx.save();
        for (let i = 0; i < 110; i++) { const a = r() * 6.3, d = 0.5 + Math.abs(gauss(r)) * 0.35; const x = cx + Math.cos(a) * box.w * d, y = cy + Math.sin(a) * box.h * d; ctx.fillStyle = rgba(cols[i % 3], (dark ? 0.35 : 0.3) + r() * 0.35); ctx.beginPath(); ctx.arc(x, y, u * (0.6 + Math.pow(r(), 3) * 6), 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
      }
    }));
    /* 卡面：用半解析度的軟邊遮罩化開邊緣 */
    st.push(() => {
      const { ctx, r } = g, k = 0.5;
      const art = mk(box.w, box.h), ac = art.getContext('2d');
      cover(ac, g.img, 0, 0, box.w, box.h, g.o.fx, g.o.fy);
      const m = mk(box.w * k, box.h * k), mc = m.getContext('2d');
      const base = deform(blobPts(box.w * k / 2, box.h * k / 2, box.w * k * 0.45, box.h * k * 0.44, 12, 4), 3, 0.2, r);
      mc.fillStyle = 'rgba(0,0,0,0.085)';
      for (let i = 0; i < 24; i++) fillPts(mc, deform(base, 3, 0.16, r));
      ac.globalCompositeOperation = 'destination-in'; ac.drawImage(m, 0, 0, box.w, box.h);
      ctx.drawImage(art, box.x, box.y);
      free(art); free(m);
      grain(g, 0.05, 'overlay', 1);
    });
    /* 手繪花枝 */
    st.push(() => {
      const L = Math.min(box.w, box.h) * 0.32, col = dark ? '#d8bf86' : mix(g.I.c1, '#2b2622', 0.55);
      sprig(g, box.x + box.w * 0.92, box.y + box.h * 0.02, L, -2.35, 0.32, col, 0.85);
      sprig(g, box.x + box.w * 0.97, box.y + box.h * 0.1, L * 0.7, -1.95, -0.25, col, 0.6);
      sprig(g, box.x + box.w * 0.04, box.y + box.h * 0.97, L * 0.9, 0.62, 0.3, col, 0.8);
    });
    if (!g.T) return st;
    st.push(() => {
      const { ctx } = g;
      let tx, ty, wMax;
      if (P) { tx = W / 2; ty = H * 0.77; wMax = W * 0.82; }
      else { tx = side > 0 ? (box.x + box.w + W) / 2 + W * 0.01 : box.x / 2 - W * 0.01; ty = H * 0.44; wMax = W - box.w - W * 0.12; }
      const k = P ? W / 820 : H / 1000;
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = rgba(ink, 0.7); ctx.font = fnt('corm', 500, k * (P ? 34 : 27), true);
      tr(ctx, g.I.unit, tx, ty - k * (P ? 150 : 135), k * 2, 'center');
      ctx.fillStyle = ink; const zp = fit(ctx, g.I.zh, 'kai', 700, k * (P ? 120 : 96), wMax, false, 0.06);
      ctx.font = fnt('kai', 700, zp); tr(ctx, g.I.zh, tx, ty, zp * 0.06, 'center');
      /* 手寫羅馬拼音，略斜、蓋在名字下緣 */
      const ep = fit(ctx, g.I.en, 'allura', 400, k * (P ? 125 : 104), wMax * 1.05);
      ctx.save(); ctx.translate(tx, ty + ep * 0.72); ctx.rotate(-0.06); ctx.font = fnt('allura', 400, ep);
      ctx.fillStyle = dark ? '#f1dca6' : mix(g.I.c1, '#3a2a22', 0.45); ctx.fillText(g.I.en, 0, 0);
      const ew = ctx.measureText(g.I.en).width;
      brush(ctx, bez([-ew * 0.48, ep * 0.22], [-ew * 0.1, ep * 0.05], [ew * 0.2, ep * 0.42], [ew * 0.55, ep * 0.1], 50), u * 0.6, u * 3.2, ctx.fillStyle);
      ctx.restore();
      if (g.I.title) {
        const tp = k * (P ? 36 : 29); ctx.font = fnt('kai', 400, tp); ctx.fillStyle = rgba(ink, 0.85);
        wrap(ctx, '「' + g.I.title + '」', wMax).slice(0, 2).forEach((t, i) => ctx.fillText(t, tx, ty + ep * 1.55 + i * tp * 1.45));
      }
    });
    return st;
  },
};

/* 4. 星夜：夜色調、漏光、散景光斑、星點與手寫標題（另有黎明色調） */
DES.night = {
  fonts: I => [['vibes', 400, 0, I.given + I.en], ['serif', 500, 0, I.zh], ['corm', 500, 1, I.title + I.unit], ['serif', 500, 0, I.title]],
  steps: g => {
    const { W, H, P, u } = g, dawn = g.V === 'dawn';
    const side = g.flip ? -1 : 1, X = x => (side > 0 ? x : W - x);
    const pal = dawn ? ['#ffd6e6', '#fff1c9', '#cfe0ff', g.I.c1] : ['#9fd0ff', '#ffd9a0', '#ffb4d8', g.I.c1];
    const st = [];
    st.push(() => {
      const { ctx } = g;
      cover(ctx, g.img, 0, 0, W, H, g.o.fx, g.o.fy);
      ctx.save();
      if (dawn) {
        ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#ffc9dc'], [0.5, '#f7e6ff'], [1, '#c8d9ff']]); ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.22; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#ffe3ef'], [1, '#e4ecff']]); ctx.fillRect(0, 0, W, H);
      } else {
        ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.72; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#141a4a'], [0.6, '#3a2f6e'], [1, '#2a1c46']]); ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = 0.5; ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = lin(ctx, 0, H * 0.5, 0, H, [[0, 'rgba(8,8,24,0)'], [1, 'rgba(8,8,24,0.75)']]); ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    });
    st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      /* 漏光：一個角落的暖光＋一道斜光 */
      const lx = X(W * 1.02), ly = -H * 0.05, R = Math.max(W, H) * 0.75;
      ctx.fillStyle = rad(ctx, lx, ly, 0, R, [[0, rgba(dawn ? '#ffd2a8' : '#ff9a5c', 0.75)], [0.3, rgba(dawn ? '#ffb3cf' : '#ff4f8f', 0.32)], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
      const ex = X(-W * 0.05), ey = H * 1.05; ctx.fillStyle = rad(ctx, ex, ey, 0, R * 0.7, [[0, rgba(dawn ? '#bfe0ff' : '#6b5cff', 0.35)], [1, 'rgba(0,0,0,0)']]); ctx.fillRect(0, 0, W, H);
      ctx.translate(X(W * 0.7), H * 0.2); ctx.rotate(side * 0.55); ctx.fillStyle = lin(ctx, -W * 0.1, 0, W * 0.1, 0, [[0, 'rgba(255,220,190,0)'], [0.5, rgba(dawn ? '#fff4e0' : '#ffc6a0', 0.18)], [1, 'rgba(255,220,190,0)']]);
      ctx.fillRect(-W * 0.1, -H, W * 0.2, H * 3);
      ctx.restore();
      /* 散景光斑 */
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 26; i++) {
        const e = r(), x = (e < 0.5 ? e * 0.7 : 1 - (e - 0.5) * 0.7) * W, y = Math.pow(r(), 1.2) * H, rr = u * (14 + Math.pow(r(), 2) * 70), c = pal[i % pal.length], a = 0.08 + r() * 0.16;
        ctx.fillStyle = rad(ctx, x, y, 0, rr, [[0, rgba(c, a * 0.55)], [0.82, rgba(c, a * 0.8)], [0.93, rgba(c, a)], [1, rgba(c, 0)]]);
        ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
    st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 520; i++) { const x = r() * W, y = Math.pow(r(), 1.7) * H * 0.9, rr = u * (0.35 + Math.pow(r(), 3) * 1.6); ctx.globalAlpha = 0.3 + r() * 0.7; ctx.fillStyle = r() < 0.15 ? pal[1] : '#ffffff'; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 13; i++) { const x = r() * W, y = Math.pow(r(), 1.5) * H * 0.75, s = u * (7 + r() * 16); glow(ctx, x, y, s * 2.2, pal[i % 3], 0.5); sparkle(ctx, x, y, s, '#fffdf6', 0.95); }
      if (!dawn && !P) { const mx = X(W * 0.86), my = H * 0.16, mr = u * 34; glow(ctx, mx, my, mr * 4, '#fff1cf', 0.25); moon(ctx, mx, my, mr, '#fff6df', side * 0.42); }
      ctx.restore();
      grain(g, 0.07, 'overlay', 1);
    });
    if (!g.T) return st;
    st.push(() => {
      const { ctx } = g;
      const k = P ? W / 820 : H / 1000, al = P ? 'center' : side > 0 ? 'left' : 'right';
      const x = P ? W / 2 : X(W * 0.07), base = P ? H * 0.78 : H * 0.79, ink = dawn ? '#3a2350' : '#fff7ec';
      if (dawn) { ctx.save(); ctx.globalAlpha = 0.55; const gx = P ? W / 2 : X(W * 0.2); ctx.fillStyle = rad(ctx, gx, base, 0, (P ? W : H) * 0.5, [[0, 'rgba(255,250,252,0.9)'], [0.6, 'rgba(255,250,252,0.35)'], [1, 'rgba(255,250,252,0)']]); ctx.fillRect(0, 0, W, H); ctx.restore(); }
      ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
      const vp = fit(ctx, g.I.given, 'vibes', 400, k * (P ? 230 : 190), P ? W * 0.86 : W * 0.5);
      ctx.font = fnt('vibes', 400, vp);
      ctx.save(); ctx.shadowColor = dawn ? 'rgba(255,255,255,0.95)' : rgba(g.I.c1, 0.9); ctx.shadowBlur = k * 34; ctx.fillStyle = ink; ctx.fillText(g.I.given, x, base); ctx.restore();
      ctx.fillStyle = ink; ctx.fillText(g.I.given, x, base);
      /* 下方：中文名（拉開字距）＋細線＋卡名 */
      const zp = k * (P ? 40 : 32); ctx.font = fnt('serif', 500, zp); ctx.fillStyle = rgba(ink, 0.95);
      const zy = base + zp * 1.9, tl = tr(ctx, g.I.zh, P ? x : x, zy, zp * 0.42, al);
      const lx0 = al === 'center' ? x - tl / 2 : al === 'left' ? x : x - tl;
      ctx.fillStyle = rgba(ink, 0.55); ctx.fillRect(lx0, zy + zp * 0.7, tl, Math.max(1, u * 0.8));
      if (g.I.title) { const cj = CJK.test(g.I.title), tp = k * (P ? 32 : 26); ctx.font = cj ? fnt('serif', 500, tp) : fnt('corm', 500, tp * 1.15, true); ctx.fillStyle = rgba(ink, 0.85); ctx.fillText(g.I.title, x, zy + zp * 0.7 + tp * 1.9); }
    });
    return st;
  },
};

/* 5. 畫廊：牆面打光、深色細框、寬白卡紙、展品說明牌 */
DES.gallery = {
  fonts: I => [['serif', 700, 0, I.zh], ['serif', 500, 0, I.title + '《》'], ['corm', 500, 0, I.en + I.unit + 'Card illustration, Project SEKAI COLORFUL STAGE 0123456789·★'], ['corm', 500, 1, I.title + I.line]],
  steps: g => {
    const { W, H, P, u } = g, dark = g.V === 'dark';
    const wall = dark ? '#1b1b1f' : '#e8e3da', frameC = dark ? '#b99a5f' : '#26221e', mat = dark ? '#f0ece3' : '#f8f6f1';
    const side = g.flip ? -1 : 1;
    const a = Math.max(1.35, Math.min(1.78, g.img.width / g.img.height));
    let ow, oh, m, f, fx, fy, lw, lx, ly;
    if (P) { ow = W * 0.8; oh = ow / a; m = W * 0.055; f = W * 0.012; fx = W / 2; fy = H * 0.42; lw = W * 0.64; }
    else {
      oh = H * 0.52; ow = oh * a; m = H * 0.062; f = H * 0.011; lw = Math.max(H * 0.36, W * 0.17);
      const tot = ow + 2 * (m + f) + H * 0.06 + lw; const left = (W - tot) / 2;
      fx = side > 0 ? left + ow / 2 + m + f : W - left - ow / 2 - m - f; fy = H * 0.46;
    }
    const FW = ow + 2 * (m + f), FH = oh + 2 * (m + f), X0 = fx - FW / 2, Y0 = fy - FH / 2;
    const st = [];
    st.push(() => {
      const { ctx } = g;
      ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rad(ctx, fx, Y0 - H * 0.25, 0, Math.max(W, H) * 0.85, [[0, rgba(dark ? '#4a463e' : '#fbf8f2', dark ? 0.85 : 0.95)], [0.55, rgba(dark ? '#2a2825' : '#efeae2', 0.4)], [1, rgba(wall, 0)]]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = lin(ctx, 0, H * 0.75, 0, H, [[0, 'rgba(0,0,0,0)'], [1, rgba('#000', dark ? 0.35 : 0.08)]]); ctx.fillRect(0, 0, W, H);
      grain(g, dark ? 0.05 : 0.07, 'overlay', 1);
    });
    st.push(() => {
      const { ctx } = g;
      /* 掛畫的影子：一層大而淡、一層小而深 */
      ctx.save(); ctx.fillStyle = frameC;
      ctx.shadowColor = 'rgba(0,0,0,' + (dark ? 0.6 : 0.28) + ')'; ctx.shadowBlur = (P ? W : H) * 0.06; ctx.shadowOffsetY = (P ? W : H) * 0.03; ctx.fillRect(X0, Y0, FW, FH);
      ctx.shadowColor = 'rgba(0,0,0,' + (dark ? 0.5 : 0.25) + ')'; ctx.shadowBlur = (P ? W : H) * 0.008; ctx.shadowOffsetY = (P ? W : H) * 0.004; ctx.fillRect(X0, Y0, FW, FH);
      ctx.restore();
      if (dark) { ctx.fillStyle = lin(ctx, X0, Y0, X0 + FW, Y0 + FH, [[0, '#d8bd7f'], [0.45, '#9d7f46'], [0.7, '#c9ab6c'], [1, '#86693a']]); ctx.fillRect(X0, Y0, FW, FH); }
      ctx.strokeStyle = 'rgba(255,255,255,' + (dark ? 0.35 : 0.12) + ')'; ctx.lineWidth = Math.max(1, u * 0.8); ctx.strokeRect(X0 + f * 0.3, Y0 + f * 0.3, FW - f * 0.6, FH - f * 0.6);
      /* 卡紙與斜切口 */
      ctx.fillStyle = mat; ctx.fillRect(X0 + f, Y0 + f, FW - 2 * f, FH - 2 * f);
      ctx.save(); ctx.beginPath(); ctx.rect(X0 + f, Y0 + f, FW - 2 * f, FH - 2 * f); ctx.clip();
      ctx.fillStyle = lin(ctx, 0, Y0, 0, Y0 + FH, [[0, 'rgba(0,0,0,0.07)'], [0.12, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0.02)']]); ctx.fillRect(X0, Y0, FW, FH); ctx.restore();
      const ax = fx - ow / 2, ay = fy - oh / 2, b = Math.max(2, (P ? W : H) * 0.0045);
      ctx.fillStyle = '#fffdf8'; ctx.beginPath(); ctx.moveTo(ax - b, ay - b); ctx.lineTo(ax + ow + b, ay - b); ctx.lineTo(ax + ow, ay); ctx.lineTo(ax, ay); ctx.lineTo(ax, ay + oh); ctx.lineTo(ax - b, ay + oh + b); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#e2ddd2'; ctx.beginPath(); ctx.moveTo(ax + ow + b, ay - b); ctx.lineTo(ax + ow + b, ay + oh + b); ctx.lineTo(ax - b, ay + oh + b); ctx.lineTo(ax, ay + oh); ctx.lineTo(ax + ow, ay + oh); ctx.lineTo(ax + ow, ay); ctx.closePath(); ctx.fill();
      cover(ctx, g.img, ax, ay, ow, oh, g.o.fx, g.o.fy);
      ctx.fillStyle = lin(ctx, ax, ay, ax + ow * 0.6, ay + oh, [[0, 'rgba(255,255,255,0.10)'], [0.45, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]); ctx.fillRect(ax, ay, ow, oh);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(1, u * 0.5); ctx.strokeRect(ax, ay, ow, oh);
    });
    if (!g.T) return st;
    st.push(() => {
      const { ctx } = g;
      const k = P ? W / 760 : H / 1000, pad = k * 30;
      const lines = [];
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      const inner = lw - pad * 2;
      lines.push(['serif', 700, k * 38, 0, g.I.zh, '#1d1b18', 1.2]);
      lines.push(['corm', 500, k * 28, 0, g.I.en, '#55504a', 1.15]);
      if (g.I.title) {
        const cj = CJK.test(g.I.title), f2 = cj ? 'serif' : 'corm', s2 = k * (cj ? 25 : 29);
        ctx.font = fnt(f2, 500, s2, !cj);
        wrap(ctx, cj ? '《' + g.I.title + '》' : g.I.title, inner).slice(0, 3).forEach((t, i) => lines.push([f2, 500, s2, !cj, t, '#2c2924', 1.5, i === 0 ? 0.9 : 0]));
      }
      lines.push(['corm', 500, k * 23, 0, g.I.unit + (g.I.rar ? ' · ' + g.I.rar : ''), '#66605a', 1.5, 0.9]);
      lines.push(['corm', 500, k * 22, 1, 'Card illustration, Project SEKAI', '#87807a', 1.35]);
      let h = pad * 1.25; lines.forEach(L => { h += L[2] * L[6] + (L[7] ? L[2] * L[7] : 0); }); h += pad * 0.5;
      if (P) { lx = fx - FW / 2 + f; ly = Y0 + FH + H * 0.04; }
      else { lx = side > 0 ? X0 + FW + H * 0.06 : X0 - H * 0.06 - lw; ly = Y0 + FH - h; }
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = k * 10; ctx.shadowOffsetY = k * 4; ctx.fillStyle = '#fbfaf6'; ctx.fillRect(lx, ly, lw, h); ctx.restore();
      let y = ly + pad * 1.25;
      lines.forEach(L => { y += (L[7] ? L[2] * L[7] : 0) + L[2]; ctx.font = fnt(L[0], L[1], L[2], L[3]); ctx.fillStyle = L[5]; ctx.fillText(L[4], lx + pad, y); y += L[2] * (L[6] - 1); });
      /* 小圓點（畫廊的「已售出」貼紙），用角色色 */
      ctx.fillStyle = g.I.c1; ctx.beginPath(); ctx.arc(lx + lw - pad * 0.9, ly + pad * 0.95, k * 8, 0, Math.PI * 2); ctx.fill();
    });
    return st;
  },
};

/* 6. 團體主題：各團的顏色與圖樣 */
const UNIT_T = {
  ln: { f: ['corm', 600, 1], fill: '#ffffff', glow: '#7aa2ff', over: ['#101a5a', '#3d5bd9'] },
  mmj: { f: ['play', 900, 1], fill: '#ffffff', glow: '#ff7fbf', over: ['#ff9ccf', '#a8f0c6'] },
  vbs: { f: ['marker', 400, 0], fill: '#ffffff', glow: '#ee1166', over: ['#1a0a12', '#ee1166'] },
  wxs: { f: ['rye', 400, 0], fill: '#fff3d6', glow: '#ff9900', over: ['#3a1800', '#ffb733'] },
  n25: { f: ['corm', 500, 1], fill: '#f4eefe', glow: '#a77bd6', over: ['#140a22', '#884499'] },
  vs: { f: ['play', 700, 1], fill: '#ffffff', glow: '#33ccbb', over: ['#063434', '#33ccbb'] },
};
DES.unit = {
  fonts: I => { const t = UNIT_T[I.uk] || UNIT_T.vs; return [[t.f[0], t.f[1], t.f[2], I.given + I.en], ['serif', 700, 0, I.zh], ['serif', 500, 0, I.title], ['corm', 500, 1, I.title + I.line]]; },
  steps: g => {
    const { W, H, P, u } = g, uk = g.I.uk, T = UNIT_T[uk] || UNIT_T.vs;
    const st = [];
    st.push(() => {
      const { ctx } = g;
      cover(ctx, g.img, 0, 0, W, H, g.o.fx, g.o.fy);
      ctx.save();
      if (uk === 'mmj') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#ffc2e2'], [1, '#c6f5d8']]); ctx.fillRect(0, 0, W, H); }
      else if (uk === 'wxs') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = '#ffcf6b'; ctx.globalAlpha = 0.6; ctx.fillRect(0, 0, W, H); }
      else if (uk === 'n25') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.62; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#2a1a44'], [1, '#55306e']]); ctx.fillRect(0, 0, W, H); }
      else if (uk === 'vbs') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.35; ctx.fillStyle = '#3a1020'; ctx.fillRect(0, 0, W, H); }
      else if (uk === 'ln') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.35; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#2b3aa8'], [1, '#141c5c']]); ctx.fillRect(0, 0, W, H); }
      else { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.55; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#7fe8de'], [1, '#ffb0d0']]); ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      ctx.fillStyle = lin(ctx, 0, P ? H * 0.45 : H * 0.42, 0, H, [[0, rgba(T.over[0], 0)], [1, rgba(T.over[0], uk === 'mmj' ? 0.55 : 0.82)]]); ctx.fillRect(0, 0, W, H);
      const v = rad(ctx, W / 2, H / 2, Math.min(W, H) * 0.35, Math.hypot(W, H) * 0.62, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,' + (uk === 'mmj' || uk === 'wxs' ? 0.18 : 0.42) + ')']]);
      ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    });
    st.push(() => MOTIF[uk] ? MOTIF[uk](g) : MOTIF.vs(g));
    st.push(() => grain(g, 0.08, 'overlay'));
    if (!g.T) return st;
    st.push(() => {
      const { ctx } = g;
      const k = P ? W / 820 : H / 1000, x = P ? W / 2 : W * 0.065, al = P ? 'center' : 'left';
      const base = P ? H * 0.79 : H * 0.8, word = uk === 'mmj' || uk === 'wxs' ? g.I.given.toUpperCase() : g.I.given;
      ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
      const fp = fit(ctx, word, T.f[0], T.f[1], k * (P ? 200 : (word.length <= 3 ? 210 : 175)), P ? W * 0.88 : W * 0.55, T.f[2]);
      ctx.font = fnt(T.f[0], T.f[1], fp, T.f[2]);
      ctx.save();
      if (uk === 'vbs') { ctx.translate(x, base); ctx.rotate(-0.06); ctx.fillStyle = '#ee1166'; ctx.fillText(word, k * 9, k * 9); ctx.fillStyle = T.fill; ctx.fillText(word, 0, 0); crown(g, (P ? 0 : ctx.measureText(word).width * 0.08), -fp * 0.86, fp * 0.42); }
      else if (uk === 'wxs') { marquee(g, x, base, ctx.measureText(word).width, fp, al); ctx.lineJoin = 'round'; ctx.strokeStyle = '#6b3000'; ctx.lineWidth = fp * 0.09; ctx.strokeText(word, x, base); ctx.fillStyle = T.fill; ctx.fillText(word, x, base); }
      else { ctx.shadowColor = rgba(T.glow, 0.95); ctx.shadowBlur = k * 30; ctx.fillStyle = T.fill; ctx.fillText(word, x, base); ctx.shadowBlur = 0; ctx.fillText(word, x, base); }
      ctx.restore();
      const zp = k * (P ? 44 : 36); ctx.font = fnt('serif', 700, zp); ctx.fillStyle = '#ffffff'; ctx.textAlign = al;
      const zy = base + zp * 1.75 + (uk === 'wxs' ? fp * 0.24 : 0); const zw = tr(ctx, g.I.zh, x, zy, zp * 0.3, al);
      ctx.font = fnt('corm', 500, zp * 0.78, true); ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const ux = al === 'center' ? x : x + zw + zp * 0.8;
      if (al === 'center') ctx.fillText(g.I.unit, x, zy + zp * 1.35); else ctx.fillText('—  ' + g.I.unit, ux, zy);
      if (g.I.title) { const cj = CJK.test(g.I.title), tp = k * (P ? 32 : 27); ctx.font = cj ? fnt('serif', 500, tp) : fnt('corm', 500, tp * 1.15, true); ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fillText(cj ? '「' + g.I.title + '」' : g.I.title, x, zy + zp * (al === 'center' ? 2.6 : 1.45)); }
    });
    return st;
  },
};
/* 塗鴉皇冠（VBS） */
function crown(g, x, y, s) {
  const { ctx, u } = g;
  ctx.save(); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = Math.max(2, s * 0.09); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + s * 0.12, y - s * 0.75); ctx.lineTo(x + s * 0.42, y - s * 0.25); ctx.lineTo(x + s * 0.7, y - s * 0.95); ctx.lineTo(x + s * 0.95, y - s * 0.22); ctx.lineTo(x + s * 1.25, y - s * 0.7); ctx.lineTo(x + s * 1.2, y + s * 0.02); ctx.closePath(); ctx.stroke();
  [[0.12, -0.75], [0.7, -0.95], [1.25, -0.7]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(x + s * a, y + s * b - s * 0.12, s * 0.07, 0, Math.PI * 2); ctx.fillStyle = '#ffd23f'; ctx.fill(); });
  ctx.restore(); void u;
}
/* 遊樂園跑馬燈：標題外框一圈燈泡（WxS） */
function marquee(g, x, base, w, fp, al) {
  const { ctx, u } = g;
  const x0 = (al === 'center' ? x - w / 2 : x) - fp * 0.32, y0 = base - fp * 0.98, bw = w + fp * 0.64, bh = fp * 1.18, R = fp * 0.22;
  ctx.save(); ctx.fillStyle = 'rgba(90,30,0,0.45)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x0, y0, bw, bh, R) : ctx.rect(x0, y0, bw, bh); ctx.fill();
  ctx.strokeStyle = '#ffcf6b'; ctx.lineWidth = Math.max(1.5, u * 1.6); ctx.stroke();
  const per = 2 * (bw + bh), n = Math.round(per / (fp * 0.22));
  for (let i = 0; i < n; i++) {
    let d = i / n * per, px, py;
    if (d < bw) { px = x0 + d; py = y0; } else if ((d -= bw) < bh) { px = x0 + bw; py = y0 + d; } else if ((d -= bh) < bw) { px = x0 + bw - d; py = y0 + bh; } else { d -= bw; px = x0; py = y0 + bh - d; }
    glow(ctx, px, py, fp * 0.09, '#fff0b0', 0.8); ctx.fillStyle = i % 2 ? '#fff6d8' : '#ffd36b'; ctx.beginPath(); ctx.arc(px, py, fp * 0.032, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
const MOTIF = {
  /* Leo/need：星座連線與一顆拖著長尾的流星 */
  ln(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 360; i++) { const x = r() * W, y = Math.pow(r(), 1.6) * H * 0.8; ctx.globalAlpha = 0.25 + r() * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, u * (0.3 + Math.pow(r(), 3) * 1.4), 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    const cx = P ? W * 0.62 : W * 0.72, cy = P ? H * 0.3 : H * 0.3, R = P ? W * 0.3 : H * 0.26;
    const pts = Array.from({ length: 7 }, (_, i) => { const a = -2.6 + i * 0.48 + (r() - 0.5) * 0.2; return [cx + Math.cos(a) * R * (0.8 + r() * 0.4), cy + Math.sin(a) * R * (0.7 + r() * 0.5)]; });
    ctx.strokeStyle = 'rgba(200,220,255,0.55)'; ctx.lineWidth = Math.max(1, u * 0.9); ctx.setLineDash([u * 6, u * 5]);
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); ctx.setLineDash([]);
    pts.forEach((p, i) => { glow(ctx, p[0], p[1], u * 26, '#9fc0ff', 0.55); sparkle(ctx, p[0], p[1], u * (i % 3 ? 9 : 15), '#ffffff', 1); });
    /* 流星 */
    const sx = P ? W * 1.02 : W * 1.02, sy = P ? H * 0.05 : H * 0.02, ex = P ? W * 0.3 : W * 0.56, ey = P ? H * 0.16 : H * 0.16;
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(sy - ey, sx - ex)); const L = Math.hypot(sx - ex, sy - ey);
    ctx.fillStyle = lin(ctx, 0, 0, L, 0, [[0, 'rgba(255,255,255,0.95)'], [0.15, 'rgba(160,190,255,0.55)'], [1, 'rgba(120,150,255,0)']]);
    ctx.beginPath(); ctx.moveTo(0, -u * 2.2); ctx.lineTo(L, -u * 0.2); ctx.lineTo(L, u * 0.2); ctx.lineTo(0, u * 2.2); ctx.fill(); ctx.restore();
    glow(ctx, ex, ey, u * 40, '#c8d8ff', 0.8); sparkle(ctx, ex, ey, u * 22, '#ffffff', 1);
    ctx.restore();
  },
  /* MORE MORE JUMP！：舞台聚光燈、閃光與彩帶 */
  mmj(g) {
    const { ctx, W, H, u, r } = g;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const cols = ['#ff9ed2', '#b8f5cf', '#fff3b0', '#ffc2e6'];
    for (let i = 0; i < 5; i++) {
      const x0 = W * (0.08 + i * 0.21) + (r() - 0.5) * W * 0.05, x1 = x0 + (r() - 0.5) * W * 0.5, sp = W * (0.12 + r() * 0.08);
      ctx.fillStyle = lin(ctx, x0, -H * 0.05, x1, H, [[0, rgba(cols[i % 4], 0.5)], [0.6, rgba(cols[i % 4], 0.12)], [1, rgba(cols[i % 4], 0)]]);
      ctx.beginPath(); ctx.moveTo(x0 - u * 6, -H * 0.05); ctx.lineTo(x0 + u * 6, -H * 0.05); ctx.lineTo(x1 + sp, H); ctx.lineTo(x1 - sp, H); ctx.closePath(); ctx.fill();
      glow(ctx, x0, 0, u * 70, '#ffffff', 0.6);
    }
    for (let i = 0; i < 24; i++) { const x = r() * W, y = r() * H * 0.85, s = u * (5 + r() * 12); glow(ctx, x, y, s * 2, cols[i % 4], 0.5); sparkle(ctx, x, y, s, '#ffffff', 0.95); }
    ctx.restore();
    ctx.save();
    for (let i = 0; i < 90; i++) { const x = r() * W, y = r() * H, w = u * (4 + r() * 8), h = u * (1.6 + r() * 2.4); ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3); ctx.globalAlpha = 0.55 + r() * 0.4; ctx.fillStyle = cols[i % 4]; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore(); }
    ctx.restore();
  },
  /* Vivid BAD SQUAD：噴漆霧、滴流、濺點 */
  vbs(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save();
    const path = Array.from({ length: 8 }, (_, i) => [W * (P ? 0.06 + i * 0.125 : 0.02 + i * 0.055), H * (P ? 0.74 : 0.72) + Math.sin(i * 1.3) * H * 0.02 - i * H * 0.008]);
    const cols = ['#ee1166', '#ff7a3d', '#ee1166'];
    for (let pass = 0; pass < 3; pass++) {
      ctx.fillStyle = cols[pass];
      for (let i = 0; i < 16000; i++) {
        const s = Math.floor(r() * (path.length - 1)), t = r(), p = path[s], q = path[s + 1];
        const x = p[0] + (q[0] - p[0]) * t + gauss(r) * u * 50, y = p[1] + (q[1] - p[1]) * t + gauss(r) * u * (pass === 1 ? 40 : 70) + (pass - 1) * u * 22;
        ctx.globalAlpha = 0.07 + r() * 0.2; ctx.beginPath(); ctx.arc(x, y, u * (0.7 + r() * 2.6), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#ee1166'; ctx.strokeStyle = '#ee1166'; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) { const p = path[1 + Math.floor(r() * (path.length - 2))], x = p[0] + (r() - 0.5) * W * 0.05, y = p[1] + u * 30, L = u * (20 + Math.pow(r(), 2) * 80); ctx.lineWidth = u * (1.5 + r() * 3); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + L); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y + L, ctx.lineWidth * 0.9, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < 60; i++) { ctx.globalAlpha = 0.5 + r() * 0.5; ctx.fillStyle = i % 3 ? '#ee1166' : '#ffd23f'; const x = r() * W, y = r() * H; ctx.beginPath(); ctx.arc(x, y, u * (0.8 + Math.pow(r(), 4) * 8), 0, Math.PI * 2); ctx.fill(); }
    /* 角落的模板噴字感箭頭 */
    ctx.globalAlpha = 0.9; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u * 4; ctx.lineJoin = 'round';
    const ax = P ? W * 0.84 : W * 0.9, ay = P ? H * 0.12 : H * 0.12, s = u * 40;
    ctx.beginPath(); ctx.moveTo(ax - s * 2, ay + s); ctx.quadraticCurveTo(ax - s * 0.6, ay + s * 1.4, ax, ay); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax - s * 0.6, ay - s * 0.05); ctx.lineTo(ax, ay); ctx.lineTo(ax + s * 0.1, ay + s * 0.6); ctx.stroke();
    ctx.restore();
  },
  /* Wonderlands×Showtime：三角旗、紙花、遠方的光 */
  wxs(g) {
    const { ctx, W, H, P, u, r } = g;
    const cols = ['#ff9900', '#ff5f7e', '#4fc3f7', '#ffd54f', '#8bd36a', '#b07cff'];
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    glow(ctx, W * 0.5, H * 0.05, Math.max(W, H) * 0.5, '#ffd27a', 0.35); ctx.restore();
    [[0, P ? 0.05 : 0.0, P ? 0.07 : 0.07], [1, P ? 0.1 : 0.035, P ? 0.09 : 0.09]].forEach(([row, y0, sag]) => {
      const x0 = -W * 0.02, x1 = W * 1.02, n = P ? 9 : 16, pt = t => [x0 + (x1 - x0) * t, H * y0 + Math.sin(t * Math.PI) * H * sag * (row ? 0.6 : 1)];
      ctx.strokeStyle = 'rgba(60,30,10,0.7)'; ctx.lineWidth = Math.max(1, u * 1.2); ctx.beginPath(); for (let i = 0; i <= 60; i++) { const p = pt(i / 60); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); } ctx.stroke();
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, p = pt(t - 0.5 / n * 0.7), q = pt(t + 0.5 / n * 0.7), m = pt(t), fl = (q[0] - p[0]) * 0.9;
        ctx.fillStyle = cols[(i + row * 3) % cols.length]; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.lineTo(m[0], m[1] + fl); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(m[0], m[1] + fl); ctx.closePath(); ctx.fill();
      }
    });
    for (let i = 0; i < 140; i++) { const x = r() * W, y = r() * H, s = u * (3 + r() * 6); ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3); ctx.globalAlpha = 0.6 + r() * 0.4; ctx.fillStyle = cols[i % cols.length]; if (i % 3) ctx.fillRect(-s / 2, -s / 4, s, s / 2); else { ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
    for (let i = 0; i < 8; i++) sparkle(ctx, r() * W, r() * H * 0.7, u * (8 + r() * 10), '#fff6d8', 0.9);
  },
  /* 25時、ナイトコードで。：深夜的月、細雨般的光痕、飄落的羽毛 */
  n25(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const mx = P ? W * 0.78 : W * 0.83, my = P ? H * 0.3 : H * 0.2, mr = u * (P ? 70 : 60);
    glow(ctx, mx, my, mr * 5, '#c9a8ff', 0.3); glow(ctx, mx, my, mr * 2, '#efe4ff', 0.25);
    moon(ctx, mx, my, mr, '#f3ecff', 0.38);
    ctx.strokeStyle = 'rgba(200,180,255,0.16)'; ctx.lineWidth = Math.max(1, u * 0.6);
    for (let i = 0; i < 110; i++) { const x = r() * W, y = r() * H, L = u * (40 + r() * 140); ctx.globalAlpha = 0.3 + r() * 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L * 0.12, y + L); ctx.stroke(); }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 160; i++) { const x = r() * W, y = Math.pow(r(), 1.5) * H * 0.8; ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + r() * 0.6) + ')'; ctx.beginPath(); ctx.arc(x, y, u * (0.3 + r() * 1.0), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const x = r() * W, y = r() * H, s = u * (18 + r() * 22);
      ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3); ctx.globalAlpha = 0.35 + r() * 0.3; ctx.fillStyle = '#efe6ff';
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.32, -s * 0.2, 0, s); ctx.quadraticCurveTo(-s * 0.22, -s * 0.1, 0, -s); ctx.fill();
      ctx.strokeStyle = 'rgba(80,50,120,0.5)'; ctx.lineWidth = u * 0.5; ctx.beginPath(); ctx.moveTo(0, -s * 0.9); ctx.lineTo(0, s * 1.15); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  },
  /* VIRTUAL SINGER：流動的五線譜與音符 */
  vs(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const y0 = P ? H * 0.6 : H * 0.6, amp = P ? H * 0.04 : H * 0.07, gap = u * (P ? 9 : 8), f = (x, k) => y0 + Math.sin(x / W * Math.PI * 2.2 + 0.6) * amp + Math.sin(x / W * 9 + k) * amp * 0.12;
    for (let l = 0; l < 5; l++) { ctx.strokeStyle = 'rgba(220,255,250,0.5)'; ctx.lineWidth = Math.max(1, u * 0.9); ctx.beginPath(); for (let x = -10; x <= W + 10; x += W / 120) { const y = f(x, 0) + (l - 2) * gap; x < 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); }
    const cols = ['#e8fffb', '#ffd0e6', '#bff3ff'];
    for (let i = 0; i < 16; i++) { const x = W * (0.04 + i * 0.062) + (r() - 0.5) * W * 0.02, y = f(x, 0) + (Math.floor(r() * 5) - 2) * gap; note(ctx, x, y, gap * 1.05, cols[i % 3], r() < 0.4); }
    for (let i = 0; i < 12; i++) { const x = r() * W, y = r() * H * 0.5, s = u * (8 + r() * 10); ctx.globalAlpha = 0.5 + r() * 0.4; note(ctx, x, y, s, cols[i % 3], r() < 0.6); }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 160; i++) { ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + r() * 0.6) + ')'; ctx.beginPath(); ctx.arc(r() * W, Math.pow(r(), 1.5) * H, u * (0.3 + r()), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  },
};

/* 設計表（id 順序＝介面上的順序；變體：第一個是預設） */
export const DESIGNS = [
  { id: 'tate', v: ['paper', 'ink'], side: 1 },
  { id: 'cover', v: ['dark', 'light'], side: 1 },
  { id: 'aqua', v: ['light', 'dark'], side: 1 },
  { id: 'night', v: ['night', 'dawn'], side: 1 },
  { id: 'gallery', v: ['light', 'dark'], side: 1 },
  { id: 'unit', v: [], side: 0 },
];
export const SIZES = [
  { id: 'fhd', w: 1920, h: 1080 }, { id: 'qhd', w: 2560, h: 1440 }, { id: 'uhd', w: 3840, h: 2160 },
  { id: 'uw', w: 3440, h: 1440 }, { id: 'phone', w: 1179, h: 2556 },
];
export function fontsFor(design, I) { return (DES[design] || DES.tate).fonts(I); }

/* 畫：cv 是目標畫布（尺寸已設好）；o = { design, variant, text, fx, fy, flip, seed }；I = 文字資料；回傳 false 代表中途放棄 */
export async function render(cv, img, o, I, prog, alive) {
  const D = DES[o.design] || DES.tate;
  await loadFonts(D.fonts(I));
  if (alive && !alive()) return false;
  const W = cv.width, H = cv.height, ctx = cv.getContext('2d');
  const g = { ctx, W, H, P: H > W * 1.05, u: Math.min(W, H) / 1000, r: rng(((o.seed | 0) * 2654435761) ^ (o.design.length * 977)), img, o, I, T: o.text !== false, V: o.variant, flip: !!o.flip };
  ctx.save(); ctx.clearRect(0, 0, W, H);
  const st = D.steps(g);
  for (let i = 0; i < st.length; i++) {
    ctx.save(); st[i](); ctx.restore();
    if (prog) prog((i + 1) / st.length);
    await tick();
    if (alive && !alive()) { ctx.restore(); return false; }
  }
  ctx.restore();
  return true;
}
