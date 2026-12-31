/* 語音彩球與螢幕邊框的畫法。球是遊戲抽卡時四星那顆：透明泡泡、左上柔白高光、細白亮圈，
   裡面一顆彩虹音符（泡泡與音符用圖檔，其餘在這裡畫）。

   貼圖只在建立（或換主題）時畫一次，之後不再重畫：動的部分全由 CSS 的 transform／opacity 做。
   用逐點上色而不是 conic-gradient＋blur：舊 Safari 會每一格重算 blur，這樣只付一次。

   Orb(host, { size, dark, tag })  → { el, set(state), level(0~1), theme(dark), destroy() }
   Edge({ dark })                 → { el, set(state), level(0~1), theme(dark), destroy() }
   level 只在 listen 時呼叫，每 66 毫秒一次（setInterval，不要用 requestAnimationFrame）：中間的補間交給 CSS transition，
   在合成器上跑。每格改一次的話，主執行緒負擔約是這樣的兩倍以上。叫得太密會自己略過，邊框再減半；離開 listen 會自己歸位。 */

/* 一圈的顏色。青藍紫粉佔得多、黃綠佔得少，跟遊戲裡那顆一樣；六色平均會變成一般的彩虹圓盤 */
const PAL = [[0, 86, 222, 246], [.17, 84, 142, 255], [.36, 160, 112, 255], [.54, 255, 112, 196], [.68, 255, 168, 130], [.77, 255, 220, 104], [.87, 116, 232, 168], [1, 86, 222, 246]];
/* 淺色底的邊框要深一點、濃一點才看得見 */
const PAL_L = [[0, 0, 184, 220], [.17, 52, 108, 250], [.36, 140, 78, 246], [.54, 246, 62, 160], [.68, 255, 126, 84], [.77, 250, 184, 30], [.87, 44, 196, 128], [1, 0, 184, 220]];
const TAU = Math.PI * 2, NONE = [0, 0, 0, 0];
/* 顏色先算成一張 512 格的表：逐點上色時只查表，建立時間少一半以上 */
function hue(pal, t) {
  const L = pal.lut || (pal.lut = Array.from({ length: 512 }, (_, i) => mixAt(pal, i / 512)));
  return L[((t - Math.floor(t)) * 512) & 511];
}
function mixAt(pal, t) {
  let i = 1; while (pal[i][0] < t) i++;
  const a = pal[i - 1], b = pal[i], k = (t - a[0]) / (b[0] - a[0]), s = k * k * (3 - 2 * k);
  return [a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s, a[3] + (b[3] - a[3]) * s];
}
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h || w; c.setAttribute('aria-hidden', 'true'); return c; }
/* 逐點上色：f(x, y) 收 -1~1，回 [r, g, b, a] */
function paint(w, h, f) {
  const c = cv(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p += 4) {
    const v = f((x + .5) / w * 2 - 1, (y + .5) / h * 2 - 1);
    d[p] = v[0]; d[p + 1] = v[1]; d[p + 2] = v[2]; d[p + 3] = v[3] * 255;
  }
  g.putImageData(im, 0, 0); return c;
}
const mixC = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const mixW = (c, k) => [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
function copy(src) { const c = cv(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; }

/* 泡泡裡的底色：左青、中藍、右紫粉，左上到右下。圖還沒載到時也看得出是一顆球 */
const texBody = () => paint(96, 96, (x, y) => {
  const r = Math.sqrt(x * x + y * y), t = Math.max(0, Math.min(1, .5 + (x * .62 + y * .42) * .72));
  const c = t < .5 ? mixC([24, 214, 246], [76, 128, 255], t * 2) : mixC([76, 128, 255], [214, 84, 250], t * 2 - 1);
  return c.concat((.3 + .36 * step(.1, .95, r)) * (1 - step(.955, .995, r)));
});
/* 光暈：外圍彩色，靠球那一側最亮。半徑 1/1.84 是球的邊 */
const texHalo = dark => paint(96, 96, (x, y) => {
  const r = Math.sqrt(x * x + y * y), a = Math.atan2(y, x) / TAU, e = 1 / 1.84;
  if (r < e * .8 || r >= 1) return NONE;
  const k = (r - e) / (1 - e), f = k < 0 ? 1 : Math.pow(1 - k, 2.6);
  const w = .82 + .18 * Math.sin(a * TAU * 3 + 1);
  return mixW(hue(dark ? PAL : PAL_L, a + .56), dark ? .08 : .12).concat(f * w * (dark ? .8 : .62));
});
const texCore = () => paint(72, 72, (x, y) => {
  const r = Math.sqrt(x * x + y * y);
  return [255, 255, 255, Math.min(1, 1.35 * Math.pow(Math.max(0, 1 - r / .92), 2.3))];
});
function rad(g, x, y, r, stops) {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(s => q.addColorStop(s[0], s[1])); g.fillStyle = q;
}
/* 泡泡與音符是圖檔（img/orb/），跟遊戲抽卡時四星那顆一樣；高光在左上，所以泡泡不轉 */
function pic(n) { const e = new Image(); e.alt = ''; e.decoding = 'async'; e.draggable = false; e.src = '/img/orb/' + n + '.webp'; return e; }
/* 錯誤：彩色退成霧灰藍，帶一點珊瑚紅，中間一個驚嘆號。不只靠顏色分辨 */
function texFog(px, dark) {
  const c = cv(px), g = c.getContext('2d'), R = px / 2;
  g.translate(R, R);
  rad(g, -R * .2, -R * .25, R * 1.4, dark ? [[0, '#8f97b2'], [.55, '#646c8c'], [1, '#43496a']] : [[0, '#c3c9da'], [.55, '#8f97b3'], [1, '#666e90']]);
  g.beginPath(); g.arc(0, 0, R * .985, 0, TAU); g.fill();
  rad(g, R * .2, R * .95, R * 1.05, [[0, 'rgba(255,116,108,.95)'], [.5, 'rgba(244,112,112,.45)'], [1, 'rgba(240,110,110,0)']]);
  g.beginPath(); g.arc(0, 0, R * .985, 0, TAU); g.fill();
  return c;
}
function texBang(px) {
  const c = cv(px), g = c.getContext('2d'), u = px / 100;
  g.scale(u, u); g.fillStyle = '#fff'; g.shadowColor = 'rgba(30,34,70,.45)'; g.shadowBlur = 5 * u;
  g.beginPath(); g.moveTo(45.4, 33); g.quadraticCurveTo(45, 28, 50, 28); g.quadraticCurveTo(55, 28, 54.6, 33); g.lineTo(53, 54); g.quadraticCurveTo(52.6, 57, 50, 57); g.quadraticCurveTo(47.4, 57, 47, 54); g.closePath(); g.fill();
  g.beginPath(); g.arc(50, 67, 4.6, 0, TAU); g.fill();
  return c;
}
/* 說話往外擴的圈：細線帶彩色 */
const texRing = dark => paint(192, 192, (x, y) => {
  const r = Math.sqrt(x * x + y * y); if (r < .8 || r > 1) return NONE;
  const k = Math.exp(-Math.pow((r - .955) / .016, 2)) + .3 * Math.exp(-Math.pow((r - .93) / .05, 2)) * (r < .955 ? 1 : 0);
  return mixW(hue(dark ? PAL : PAL_L, Math.atan2(y, x) / TAU + .56), dark ? .3 : 0).concat(Math.min(1, k) * (1 - step(.985, 1, r)));
});
const texDot = dark => paint(48, 48, (x, y) => {
  const r = Math.sqrt(x * x + y * y);
  const k = 1 - step(.2, .42, r);
  return mixW(dark ? [196, 214, 255] : [118, 122, 250], k).concat(Math.max(k, Math.pow(Math.max(0, 1 - r), 1.8) * (dark ? .8 : .95)));
});
/* 思考時繞著球跑的三顆小泡泡 */
function texBeads(px, dark) {
  const c = cv(px), g = c.getContext('2d'), R = px / 2;
  g.translate(R, R);
  [[0, .085], [.33, .066], [.66, .05]].forEach(p => {
    const a = p[0] * TAU, x = Math.cos(a) * R * .9, y = Math.sin(a) * R * .9, r = R * p[1], k = hue(dark ? PAL : PAL_L, p[0] + .1).map(Math.round).join(',');
    const w = mixW(hue(PAL, p[0] + .1), .55).map(Math.round).join(',');
    rad(g, x, y, r * 1.75, [[0, 'rgba(' + k + ',.6)'], [.5, 'rgba(' + k + ',.45)'], [1, 'rgba(' + k + ',0)']]); g.beginPath(); g.arc(x, y, r * 1.75, 0, TAU); g.fill();
    rad(g, x, y, r, [[0, 'rgba(' + w + ',1)'], [.6, 'rgba(' + w + ',1)'], [.94, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  });
  return c;
}
const memo = {};
const once = (k, f) => copy(memo[k] || (memo[k] = f()));
function mk(tag, cls, kids) { const e = document.createElement(tag); if (cls) e.className = cls; (kids || []).forEach(k => e.appendChild(k)); return e; }

const SPOT = [[12, 30], [86, 22], [92, 64], [22, 82], [62, 94], [50, 4]];
export function Orb(host, opt) {
  const o = opt || {}, size = o.size || 56, el = mk(o.tag || 'button', 'vo');
  if (el.tagName === 'BUTTON') el.type = 'button';
  el.style.setProperty('--vo-d', size + 'px');
  const px = Math.min(360, Math.round(size * Math.max(2, Math.min(3, window.devicePixelRatio || 1))));
  let dark = !!o.dark, core, halo, lv = 0, at = 0;
  function build() {
    const D = dark ? 'd' : 'l', P = px + D;
    el.textContent = '';
    halo = mk('i', 'vo-halo', [mk('i', 'vo-hs', [once('halo' + D, () => texHalo(dark))])]);
    core = mk('i', 'vo-core', [once('core', texCore)]);
    const fog = mk('i', 'vo-veil', [once('fog' + P, () => texFog(px, dark))]);
    const ball = mk('i', 'vo-ball', [
      mk('i', 'vo-body', [mk('i', 'vo-lay vo-l1', [once('body', texBody)])]),
      mk('i', 'vo-corew', [core]), fog,
      mk('i', 'vo-glass vo-bub', [pic('glass')]),
      mk('i', 'vo-mark', [mk('i', 'vo-bob', [pic('note')])]),
      mk('i', 'vo-glass vo-bang', [once('bang' + px, () => texBang(px))]),
    ]);
    const orbit = mk('i', 'vo-orb', [mk('i', 'vo-beads', [once('beads' + P, () => texBeads(px, dark))])]);
    const spk = mk('i', 'vo-spk', SPOT.slice(0, size < 80 ? 4 : 6).map((p, i) => {
      const b = mk('b', '', [once('dot' + D, () => texDot(dark))]); b.style.left = p[0] + '%'; b.style.top = p[1] + '%'; b.style.animationDelay = -i * 1.3 + 's';
      if (size < 80) b.style.width = b.style.height = '9%';
      return b;
    }));
    [halo, mk('i', 'vo-ring', [once('ring' + D, () => texRing(dark))]), mk('i', 'vo-ring', [once('ring' + D, () => texRing(dark))]), ball, orbit, spk].forEach(n => el.appendChild(n));
  }
  function put(v) { lv = v; core.style.transform = v ? 'scale(' + (.82 + v * .62).toFixed(3) + ')' : ''; halo.style.transform = v ? 'scale(' + (.95 + v * .2).toFixed(3) + ')' : ''; }
  build(); el.setAttribute('data-s', 'idle'); if (host) host.appendChild(el);
  return {
    el,
    set(s) { if (s !== 'listen') put(0); el.setAttribute('data-s', s); },
    /* 起得快、落得慢：跟著聲音走但不抖 */
    level(v) { const n = Date.now(); if (n - at < 50) return; at = n; v = Math.max(.001, Math.min(1, v)); put(lv + (v - lv) * (v > lv ? .75 : .32)); },
    theme(d) { if (!!d !== dark) { dark = !!d; build(); } },
    destroy() { if (el.parentNode) el.parentNode.removeChild(el); },
  };
}

/* 邊框貼圖：每一邊只露出半圈彩虹，整張是一圈半（位移一整圈剛好無縫）；
   右、左兩邊晚半圈開始，四個角的顏色才接得上、相鄰的角又不同色，往內淡掉；厚薄沿著邊起伏，像水光 */
function texEdge(vert, dark) {
  const L = 300, T = 48, pal = dark ? PAL : PAL_L;
  const f = (s, d) => {   // s 沿邊 0~1.5 圈，d 離邊 0~1
    const w = .72 + .16 * Math.sin(s * TAU * 2 + 1) + .12 * Math.sin(s * TAU * 3 + 2.2), k = d / w;
    const glow = Math.pow(Math.max(0, 1 - k), 2.4) * (dark ? .74 : .66), line = Math.exp(-d / .034);
    return mixW(hue(pal, s), line * (dark ? .5 : .24)).concat(Math.min(1, glow + line * .55));
  };
  return vert ? paint(T, L, (x, y) => f((y + 1) * .75 + .5, (1 - x) / 2)) : paint(L, T, (x, y) => f((x + 1) * .75, (y + 1) / 2));
}
export function Edge(opt) {
  let dark = !!(opt && opt.dark), lv = 0, was = 0, at = 0, hs, vs;
  const el = mk('div', 'voe'); el.setAttribute('aria-hidden', 'true');
  function build() {
    const D = dark ? 'd' : 'l'; hs = []; vs = []; el.textContent = '';
    el.appendChild(mk('div', 'voe-in', ['t', 'r', 'b', 'l'].map(k => {
      const v = k === 'r' || k === 'l', u = mk('u', '', [once('edge' + v + D, () => texEdge(v, dark))]);
      (v ? vs : hs).push(u); return mk('s', 'voe-' + k, [u]);
    })));
  }
  function put(v) { lv = v; if (v && was && Math.abs(v - was) < .012) return; was = v; const k = v ? (.72 + v * .6).toFixed(3) : 0; hs.forEach(u => { u.style.transform = k ? 'scaleY(' + k + ')' : ''; }); vs.forEach(u => { u.style.transform = k ? 'scaleX(' + k + ')' : ''; }); }
  build(); document.body.appendChild(el);
  return {
    el,
    set(s) { if (s !== 'listen') put(0); el.setAttribute('data-s', s); },
    level(v) { const n = Date.now(); if (n - at < 120) return; at = n; v = Math.max(.001, Math.min(1, v)); put(lv + (v - lv) * (v > lv ? .75 : .4)); },
    theme(d) { if (!!d !== dark) { dark = !!d; build(); } },
    destroy() { if (el.parentNode) el.parentNode.removeChild(el); },
  };
}
