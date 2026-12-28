/* 聊天頁的圖表：把 spec（純資料，js/hichart-build.js 或後端 make_chart 給的）畫到 canvas。
   drawSpec(spec, { dark, scale }) → canvas；chartEl(part, api) → 訊息裡的圖（捲到才畫，畫完轉成圖片，canvas 立刻放掉，免得一次十張把 iPad 的記憶體吃光）。
   版型：stats、heat、line、bars、cols、table、gantt、clock、tiles、range、prog、chips、pairs、steps、pics、text。 */
const W = 960, P = 28, IN = W - P * 2, SANS = "'Noto Sans TC','PingFang TC','Hiragino Sans','Microsoft JhengHei',system-ui,sans-serif";
const TH = {
  l: { a: '#dfe9fb', b: '#f3e6f7', c: '#fbeaf0', card: 'rgba(255,255,255,.80)', edge: 'rgba(255,255,255,.95)', ink: '#1d2440', sub: '#59617f', line: 'rgba(60,70,110,.16)', tri: .5, base: 'rgba(60,70,110,.07)', r: '#d63f6b', bl: '#2f6fd0', g: '#1b8a63', y: '#b97400', n: '#8a91a8', tile: '#fff' },
  d: { a: '#131a30', b: '#211a36', c: '#2b1c30', card: 'rgba(30,38,64,.82)', edge: 'rgba(120,135,180,.28)', ink: '#eef2fd', sub: '#aeb8d6', line: 'rgba(190,200,235,.18)', tri: .16, base: 'rgba(190,200,235,.09)', r: '#ff86a8', bl: '#7db1ff', g: '#5fd6a5', y: '#ffc857', n: '#8f99b8', tile: '#26304e' },
};
const MANY = ['bl', 'r', 'g', 'y', '#8450c4', '#0f8b9d', '#c2549d', '#7a7f2b', '#5a6bd8', 'n'];
const tone = (C, k) => k === 'b' ? C.bl : typeof k === 'number' ? C[MANY[k % 10]] || MANY[k % 10] : k && k[0] === '#' ? k : C[k] || C.bl;
const f = (x, s, w) => { x.font = (w || 500) + ' ' + s + 'px ' + SANS; };
const alpha = (c, a) => /^#/.test(c) ? c + Math.round(a * 255).toString(16).padStart(2, '0') : c;
const num = v => { const a = Math.abs(v); return a >= 1e8 ? +(v / 1e8).toFixed(2) + '億' : a >= 1e4 ? +(v / 1e4).toFixed(a >= 1e6 ? 0 : 1) + '萬' : String(+(+v).toFixed(2)); };

function box(x, X, Y, w, h, r, fill, st) { r = Math.max(0, Math.min(r, w / 2, h / 2)); x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); if (fill) { x.fillStyle = fill; x.fill(); } if (st) { x.strokeStyle = st; x.lineWidth = 2; x.stroke(); } }
/* 放不下先縮小、再截斷 */
function tx(x, t, X, Y, s, w, col, max, al) {
  t = String(t == null ? '' : t); let z = s; f(x, z, w); while (max && z > s * .7 && x.measureText(t).width > max) f(x, --z, w);
  if (max && x.measureText(t).width > max) { let a = Array.from(t); while (a.length > 1 && x.measureText(a.join('') + '…').width > max) a.pop(); t = a.join('') + '…'; }
  x.fillStyle = col; x.textAlign = al || 'left'; x.fillText(t, X, Y); x.textAlign = 'left'; return x.measureText(t).width;
}
function wrap(x, t, s, w, max) { f(x, s, w); const o = []; String(t || '').split('\n').forEach(p => { let l = ''; (p.match(/[A-Za-z0-9.,%+\/'’:-]+|\s+|[\s\S]/gu) || []).forEach(k => { if (l && x.measureText(l + k).width > max && !/^[，。、；：）」！？]$/.test(k)) { o.push(l); l = k.trim(); } else l += k; }); if (l) o.push(l); }); return o; }
const head = (g, b) => { let y = 0; if (b.h) { if (!g.dry) tx(g.x, b.h, 0, 26, 25, 700, g.C.ink, g.w); y = 40; } if (b.note) { if (!g.dry) tx(g.x, b.note, 0, y + 18, 19, 500, g.C.sub, g.w); y += 32; } return y; };
const key = (g, l, y) => { if (!l || !l.length) return 0; if (!g.dry) { let X = 0; l.forEach(k => { box(g.x, X, y + 5, 20, 14, 4, tone(g.C, k[1])); X += 28 + tx(g.x, k[0], X + 28, y + 19, 19, 500, g.C.sub, 300) + 24; }); } return 32; };
const steps = (lo, hi, n) => { const r = (hi - lo) / n || 1, p = Math.pow(10, Math.floor(Math.log10(r))), s = [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= r), o = []; for (let v = Math.ceil(lo / s) * s; v <= hi + s * 1e-6; v += s) o.push(+v.toPrecision(12)); return o; };

const T = {
  stats(g, b) {
    const top = head(g, b), v = b.v, per = Math.min(v.length, v.length === 5 || v.length === 6 ? 3 : v.length > 6 ? 4 : v.length), cw = (g.w - 14 * (per - 1)) / per, rows = Math.ceil(v.length / per), h = 96;
    if (!g.dry) v.forEach((s, i) => { const X = (i % per) * (cw + 14), Y = top + Math.floor(i / per) * (h + 12); box(g.x, X, Y, cw, h, 14, g.dark ? g.C.tile : '#f1f4fc'); tx(g.x, s[0], X + 18, Y + 32, 20, 500, g.C.sub, cw - 30); tx(g.x, s[1], X + 18, Y + 74, 33, 800, s[2] ? tone(g.C, s[2]) : g.C.ink, cw - 30); });
    return top + rows * (h + 12) - 12;
  },
  heat(g, b) {
    const top = head(g, b), lw = 74, n = b.cols.length, cw = (g.w - lw) / n, rh = 42, all = b.rows.flatMap(r => r.c).filter(Boolean).map(c => c[0]), mx = Math.max(1, ...all); if (g.dry) return top + 30 + b.rows.length * rh;
    b.cols.forEach((c, i) => tx(g.x, c, lw + cw * (i + .5), top + 18, 17, 500, g.C.sub, cw, 'center'));
    b.rows.forEach((r, j) => { const Y = top + 30 + j * rh; tx(g.x, r.t, 0, Y + 27, 19, 600, g.C.sub, lw - 8); r.c.forEach((c, i) => { if (!c) return; const k = c[0] / mx, hot = c[0] === 0 ? g.C.base : alpha(k > .55 ? g.C.r : g.C.bl, k > .55 ? .18 + (k - .55) * .8 : .14 + k * .4); box(g.x, lw + i * cw + 1.5, Y + 1.500, cw - 3, rh - 3, 7, hot); tx(g.x, (c[0] || (c[1] ? '' : 0)) + (c[1] ? '*' : ''), lw + cw * (i + .5), Y + 27, 18, 700, c[0] ? g.C.ink : g.C.sub, cw - 4, 'center'); }); });
    return top + 30 + b.rows.length * rh;
  },
  line(g, b) {
    const top = head(g, b), x = g.x, C = g.C, h = b.h2 || 420, leg = b.s.length > 1 || b.s[0].n ? Math.ceil(b.s.length / 5) * 32 + 4 : 0; if (g.dry) return top + leg + h + 44;
    b.s.forEach((s, i) => { const X = (i % 5) * (g.w / 5), Y = top + Math.floor(i / 5) * 32; box(x, X, Y + 8, 24, 8, 4, tone(C, s.c)); tx(x, s.n, X + 32, Y + 20, 20, 600, C.ink, g.w / 5 - 40); });
    const R2 = b.s.some(s => s.ax === 'r'), L = 92, R = g.w - (R2 ? 60 : 14), t0 = top + leg + 6, b0 = t0 + h - 12, xs = b.s.flatMap(s => s.p.map(p => p[0])); let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1 = x0 + 1; const X = v => L + (v - x0) / (x1 - x0) * (R - L);
    const axis = (list, right) => {   // 每條軸自己的範圍；名次軸上下顛倒
      const ys = list.flatMap(s => s.p.map(p => p[1])), inv = right || list.some(s => s.inv), lg = b.log && !right && Math.min(...ys) > 0; let lo = Math.min(...ys), hi = Math.max(...ys); if (lo === hi) { lo -= lo > 1 ? 1 : 0; hi += 1; } if (!lg) { const pad = (hi - lo) * .05; lo = inv ? Math.max(1, lo - pad) : Math.max(lo >= 0 ? 0 : -Infinity, lo - pad); hi += pad; }
      const m = v => lg ? Math.log10(v) : v, Y = v => { const k = (m(v) - m(lo)) / (m(hi) - m(lo)); return inv ? t0 + k * (b0 - t0) : b0 - k * (b0 - t0); };
      let tk = lg ? [] : steps(lo, hi, 5); if (lg) for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) [1, 2, 5].forEach(q => { const v = q * Math.pow(10, e); if (v >= lo && v <= hi) tk.push(v); }); if (tk.length > 9) tk = tk.filter((_, i) => i % 2 === 0); if (inv) tk = tk.filter(v => v >= 1 && v % 1 === 0);
      tk.forEach(v => { if (!right) { x.fillStyle = C.line; x.fillRect(L, Y(v), R - L, 1.5); tx(x, (inv ? 'T' : '') + num(v), L - 10, Y(v) + 7, 18, 500, C.sub, L - 12, 'right'); } else tx(x, 'T' + v, R + 8, Y(v) + 7, 18, 500, C.sub, 52); }); return Y;
    };
    if (b.x === 'time') { const z = b.tz || 0, span = x1 - x0, st = [3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 2592000, 7776000].find(k => span / k <= 8) || 31536000; for (let v = Math.ceil((x0 + z) / st) * st - z; v <= x1; v += st) { x.fillStyle = C.line; x.fillRect(X(v), t0, 1.5, b0 - t0); const d = new Date((v + z) * 1000), dd = (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); tx(x, st >= 7776000 ? d.getUTCFullYear() + '/' + (d.getUTCMonth() + 1) : st < 86400 && d.getUTCHours() ? d.getUTCHours() + ':00' : dd, X(v), b0 + 28, 18, 500, C.sub, 90, 'center'); } }
    else (b.x === 'rank' ? [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100] : steps(x0, x1, 7)).filter(v => v >= x0 && v <= x1).forEach(v => tx(x, (b.x === 'rank' ? 'T' : '') + num(v), X(v), b0 + 28, 18, 500, C.sub, 90, 'center'));
    (b.brk || []).forEach(k => { const a = Math.max(x0, k[0]), z = Math.min(x1, k[1]); if (z > a) { x.fillStyle = C.base; x.fillRect(X(a), t0, X(z) - X(a), b0 - t0); } });
    const ax = [b.s.filter(s => s.ax !== 'r'), b.s.filter(s => s.ax === 'r')], Ys = ax.map((l, i) => l.length ? axis(l, i === 1) : null);
    ax.forEach((l, i) => l.forEach(s => { const Y = Ys[i], c = tone(C, s.c), cut = k => (b.brk || []).some(q => q[0] >= s.p[k - 1][0] - 400 && q[1] <= s.p[k][0] + 400 && q[1] - q[0] > 1800); x.beginPath(); s.p.forEach((p, k) => { if (!k || cut(k)) x.moveTo(X(p[0]), Y(p[1])); else { if (s.step) x.lineTo(X(p[0]), Y(s.p[k - 1][1])); x.lineTo(X(p[0]), Y(p[1])); } }); x.strokeStyle = c; x.lineWidth = i ? 2.500 : 4; x.lineJoin = 'round'; x.stroke();
      if (s.fill) { x.lineTo(X(s.p[s.p.length - 1][0]), b0); x.lineTo(X(s.p[0][0]), b0); x.fillStyle = alpha(c, .12); x.fill(); } const z = s.p[s.p.length - 1]; x.beginPath(); x.arc(X(z[0]), Y(z[1]), 6, 0, 7); x.fillStyle = c; x.fill(); }));
    return top + leg + h + 44;
  },
  bars(g, b) {
    const top = head(g, b), v = b.v, rh = v.length > 16 ? 44 : 54, mx = Math.max(...v.map(r => r.v), 1e-9), two = v.some(r => r.s); if (g.dry) return top + v.length * rh;
    const short = v.every(r => Array.from(String(r.t)).length <= 6 && r.t), lw = short ? 84 : 0;
    v.forEach((r, i) => { const Y = top + i * rh, c = tone(g.C, r.c), bw = g.w - lw, k = Math.max(.004, r.v / mx); box(g.x, lw, Y + 3, bw, rh - 6, 9, g.C.base); g.x.save(); box(g.x, lw, Y + 3, bw, rh - 6, 9); g.x.clip(); g.x.fillStyle = alpha(c, g.dark ? .38 : .26); g.x.fillRect(lw, Y + 3, bw * k, rh - 6); g.x.fillStyle = c; g.x.fillRect(lw, Y + 3, 6, rh - 6); g.x.restore();
      const m = Y + rh / 2 + 8, w = tx(g.x, r.x, g.w - 14, m, 23, 800, g.C.ink, 190, 'right'), free = bw - w - 44, nm = short ? r.n : r.t; if (short) tx(g.x, r.t, 0, m, 21, 700, g.C.sub, lw - 10); const nw = nm ? tx(g.x, nm, lw + 18, m, 21, 600, g.C.ink, two && r.s ? free * .58 : free) + 16 : 0; if (r.s) tx(g.x, r.s, lw + 18 + nw, m, 18, 500, g.C.sub, free - nw); });
    return top + v.length * rh;
  },
  cols(g, b) {
    const top = head(g, b), v = b.v, h = 300, mx = Math.max(...v.map(r => r[1]), 1e-9), cw = g.w / v.length; if (g.dry) return top + h + 34; const hot = Math.max(...v.map(r => r[1]));
    v.forEach((r, i) => { const k = r[1] / mx * (h - 34), Y = top + h - k; box(g.x, i * cw + 3, Y, cw - 6, Math.max(2, k), 6, alpha(r[1] === hot ? g.C.r : g.C.bl, b.now && i === v.length - 1 ? .45 : .85)); if (r[1]) tx(g.x, num(r[1]), i * cw + cw / 2, Y - 8, 16, 600, g.C.sub, cw + 2, 'center'); tx(g.x, r[0], i * cw + cw / 2, top + h + 24, 17, 500, g.C.sub, cw - 2, 'center'); });
    return top + h + 34;
  },
  table(g, b) {
    const top = head(g, b), n = b.head.length, x = g.x; f(x, 21, 600); const al = b.al || 'l' + 'r'.repeat(n - 1); let w = b.w;
    if (!w) { const need = b.head.map((t, i) => Math.min(360, Math.max(x.measureText(t).width, ...b.rows.map(r => x.measureText(r[i] || '').width)) + 26)), s = need.reduce((a, c) => a + c, 0); w = s > g.w ? need.map(k => k * g.w / s) : need.map((k, i) => k + (g.w - s) * (i === 0 ? .4 : .6 / Math.max(1, n - 1))); } else { const fix = w.reduce((a, c) => a + c, 0), z = w.filter(k => !k).length; w = w.map(k => k || (g.w - fix) / z); }
    const rh = b.rows.length > 20 ? 40 : 46, h = 42 + b.rows.length * rh; if (g.dry) return top + h; const put = (r, Y, s, wt, col) => { let X = 0; r.forEach((t, i) => { const R = al[i] === 'r'; tx(x, t, R ? X + w[i] - 12 : X + 12, Y, s, i === 0 ? 700 : wt, typeof col === 'function' ? col(i) : col, w[i] - 20, R ? 'right' : 'left'); X += w[i]; }); };
    put(b.head, top + 27, 19, 600, g.C.sub); x.fillStyle = g.C.line; x.fillRect(0, top + 40, g.w, 2);
    const mx = b.hm ? b.raw[0].map((_, i) => Math.max(...b.raw.map(r => r[i] || 0))) : null;
    b.rows.forEach((r, j) => { const Y = top + 42 + j * rh; if (b.me === j) box(x, 0, Y + 2, g.w, rh - 4, 8, alpha(g.C.bl, .2)); else if (j % 2) box(x, 0, Y, g.w, rh, 6, g.C.base); if (mx) { let X = w[0]; b.raw[j].forEach((v, i) => { if (v) box(x, X + 3, Y + 3, w[i + 1] - 6, rh - 6, 7, alpha(g.C.r, .05 + .4 * Math.pow(v / mx[i], 2))); X += w[i + 1]; }); } const hot = (b.hot || []).indexOf(j) >= 0; put(r, Y + rh / 2 + 8, 21, 600, i => i === n - 1 && b.tone ? tone(g.C, b.tone) : hot && i === 1 ? g.C.r : g.C.ink); });
    return top + h;
  },
  gantt(g, b) {
    const top = head(g, b), k = key(g, b.key, top), lw = 74, rh = 46, y0 = top + k + 26, X = v => lw + v / 24 * (g.w - lw); if (g.dry) return y0 + b.rows.length * rh;
    for (let v = 0; v <= 24; v += 3) { tx(g.x, String(v), X(v), top + k + 16, 17, 500, g.C.sub, 40, v === 24 ? 'right' : 'center'); g.x.fillStyle = g.C.line; g.x.fillRect(Math.min(X(v), g.w - 1.5), y0, 1.500, b.rows.length * rh); }
    b.rows.forEach((r, j) => { const Y = y0 + j * rh; tx(g.x, r.t, 0, Y + 30, 19, 600, g.C.sub, lw - 8); box(g.x, lw, Y + 7, g.w - lw, rh - 14, 6, g.C.base); r.s.forEach(s => { const w = Math.max(2.500, X(s[1]) - X(s[0])); g.x.fillStyle = s[2] === 'b' ? alpha(g.C.bl, .55) : tone(g.C, s[2]); g.x.fillRect(X(s[0]), Y + 7, w, rh - 14); }); });
    return y0 + b.rows.length * rh;
  },
  clock(g, b) {
    const top = head(g, b), h = 560; if (g.dry) return top + h; const x = g.x, cx = g.w / 2, cy = top + h / 2, r0 = 78, R = 218, mx = Math.max(...b.v, .1);
    [.5, 1].forEach(k => { x.beginPath(); x.arc(cx, cy, r0 + (R - r0) * k, 0, 7); x.strokeStyle = g.C.line; x.lineWidth = 1.500; x.stroke(); });
    b.v.forEach((v, i) => { const a = (i / 24) * Math.PI * 2 - Math.PI / 2, d = Math.PI / 24 * .86, k = v / mx, r = r0 + (R - r0) * k, m = a + Math.PI / 24; x.beginPath(); x.arc(cx, cy, r0, m - d, m + d); x.arc(cx, cy, Math.max(r0 + 2, r), m + d, m - d, true); x.closePath(); x.fillStyle = alpha(k > .7 ? g.C.r : k > .35 ? g.C.bl : g.C.n, .85); x.fill(); tx(x, String(i), cx + Math.cos(m) * (R + 28), cy + Math.sin(m) * (R + 28) + 7, 19, i % 6 === 0 ? 800 : 500, i % 6 === 0 ? g.C.ink : g.C.sub, 40, 'center'); });
    tx(x, '24 小時', cx, cy + 8, 24, 700, g.C.sub, 130, 'center'); return top + h;
  },
  tiles(g, b) {
    const top = head(g, b), n = b.n || 10, cw = g.w / n, rh = 62, k = key(g, b.key, top); if (!g.dry) b.v.forEach((v, i) => { const X = (i % n) * cw, Y = top + k + Math.floor(i / n) * rh, c = tone(g.C, v[2]); box(g.x, X + 3, Y + 3, cw - 6, rh - 6, 9, alpha(c, v[2] === 'n' ? .14 : .3)); tx(g.x, v[0], X + cw / 2, Y + 27, 20, 800, v[2] === 'n' ? g.C.sub : g.C.ink, cw - 10, 'center'); tx(g.x, v[1], X + cw / 2, Y + 48, 15, 500, g.C.sub, cw - 12, 'center'); });
    return top + k + Math.ceil(b.v.length / n) * rh;
  },
  range(g, b) {
    const top = head(g, b), k = key(g, b.key, top), rh = 58, l = 100, r = 330, mx = Math.max(...b.v.map(v => v.b)), mn = Math.max(1, Math.min(...b.v.map(v => v.now))) * .85, X = v => l + (Math.log(Math.max(mn, v)) - Math.log(mn)) / (Math.log(mx) - Math.log(mn)) * (g.w - l - r); if (g.dry) return top + k + b.v.length * rh;
    b.v.forEach((v, i) => { const Y = top + k + i * rh, m = Y + rh / 2; tx(g.x, v.t, 0, m + 8, 22, 700, g.C.ink, l - 10); box(g.x, l, m - 3, g.w - l - r, 6, 3, g.C.base); box(g.x, X(v.a), m - 9, Math.max(4, X(v.b) - X(v.a)), 18, 9, alpha(g.C.y, .5)); box(g.x, X(v.now) - 5, m - 13, 10, 26, 5, g.C.n); box(g.x, X(v.m) - 3, m - 15, 6, 30, 3, g.C.r); tx(g.x, v.x, g.w - 190, m + 8, 23, 800, g.C.r, 125, 'right'); tx(g.x, v.s, g.w, m + 7, 17, 500, g.C.sub, 180, 'right'); });
    return top + k + b.v.length * rh;
  },
  prog(g, b) { if (g.dry) return 104; tx(g.x, b.x, 0, 28, 28, 800, g.C.ink, g.w * .7); tx(g.x, Math.round(b.v * 100) + '%', g.w, 28, 28, 800, g.C.bl, 160, 'right'); box(g.x, 0, 46, g.w, 20, 10, g.C.base); if (b.v > 0) box(g.x, 0, 46, Math.max(20, g.w * b.v), 20, 10, g.C.bl); tx(g.x, b.a, 0, 96, 19, 500, g.C.sub, 300); tx(g.x, b.b, g.w, 96, 19, 500, g.C.sub, 300, 'right'); return 104; },
  chips(g, b) { const top = head(g, b), n = 6, cw = g.w / n, rh = 60; if (!g.dry) b.v.forEach((v, i) => { const X = (i % n) * cw, Y = top + Math.floor(i / n) * rh, m = g.pic('/img/gx/sd_' + v[0] + '.webp'); box(g.x, X + 3, Y + 3, cw - 6, rh - 6, 27, g.C.tile); if (m) g.x.drawImage(m, X + 10, Y + 8, 44, 44); tx(g.x, v[1], X + 60, Y + 37, 18, 600, g.C.ink, cw - 72); }); return top + Math.ceil(b.v.length / n) * rh; },
  pairs(g, b) { const top = head(g, b), n = Math.ceil(b.v.length / 2), cw = g.w / 2; if (!g.dry) b.v.forEach((v, i) => { const X = Math.floor(i / n) * cw, Y = top + (i % n) * 36; tx(g.x, v[0], X, Y + 25, 19, 500, g.C.ink, cw - 150); tx(g.x, v[1] + (v[2] ? '・' + v[2] : ''), X + cw - 20, Y + 25, 19, 700, v[3] ? tone(g.C, v[3]) : g.C.sub, 160, 'right'); }); return top + n * 36; },
  steps(g, b) { const top = head(g, b); let y = top; b.v.forEach((v, i) => { const L = wrap(g.x, v[1], 21, 500, g.w - 76), h = Math.max(56, 38 + L.length * 30); if (!g.dry) { box(g.x, 0, y + 2, 46, 46, 12, alpha(g.C.bl, .18)); tx(g.x, String(i + 1), 23, y + 34, 24, 800, g.C.bl, 40, 'center'); tx(g.x, v[0], 64, y + (L.length ? 26 : 34), 24, 700, g.C.ink, g.w - 70); L.forEach((l, k) => tx(g.x, l, 64, y + 58 + k * 30, 21, 500, g.C.sub, g.w - 66)); } y += h + 12; }); return y - 12; },
  pics(g, b) { const top = head(g, b), n = b.n || Math.min(6, Math.max(3, b.v.length)), cw = g.w / n, z = cw - 16, rh = z + 58; if (!g.dry) b.v.forEach((v, i) => { const X = (i % n) * cw + 8, Y = top + Math.floor(i / n) * rh, m = g.pic(v[0]); g.x.save(); box(g.x, X, Y, z, z, 14, g.C.base); g.x.clip(); if (m) fitImg(g.x, m, X, Y, z, z); g.x.restore(); tx(g.x, v[1], X + z / 2, Y + z + 26, 19, 700, g.C.ink, z, 'center'); if (v[2]) tx(g.x, v[2], X + z / 2, Y + z + 48, 16, 500, g.C.sub, z, 'center'); }); return top + Math.ceil(b.v.length / n) * rh; },
  mats(g, b) { const top = head(g, b), two = b.rows.length > 14 ? 2 : 1, n = Math.ceil(b.rows.length / two), cw = (g.w - (two - 1) * 24) / two, rh = 58; if (!g.dry) b.rows.forEach((r, i) => { const X = Math.floor(i / n) * (cw + 24), Y = top + (i % n) * rh; if ((i % n) % 2 === 0) box(g.x, X, Y, cw, rh, 8, g.C.base); tx(g.x, r[0], X + 8, Y + 36, 19, 800, g.C.ink, 58); const a = X + 68, m = (cw - 68 - (r[2] ? 62 : 0)) / Math.max(5, r[1].length); r[1].forEach((q, k) => { const im = g.pic(q[0]); if (im) fitImg(g.x, im, a + k * m, Y + 6, 34, 34); tx(g.x, q[1], a + k * m + 17, Y + 53, 14, 700, g.C.ink, m, 'center'); }); if (r[2]) tx(g.x, r[2], X + cw - 8, Y + 36, 16, 600, g.C.sub, 58, 'right'); }); return top + n * rh; },
  text(g, b) { const top = head(g, b), L = wrap(g.x, b.v, 22, 500, g.w); if (!g.dry) L.forEach((l, i) => tx(g.x, l, 0, top + 24 + i * 34, 22, 500, g.C.ink, g.w)); return top + L.length * 34; },
};

const fitImg = (x, m, X, Y, w, h) => { const k = Math.min(w / m.width, h / m.height), a = m.width * k, b = m.height * k; x.drawImage(m, X + (w - a) / 2, Y + (h - b) / 2, a, b); };
/* 圖片：站內路徑直接載；素材庫的相對路徑試兩個來源。載不到就畫底色，不擋出圖 */
const IMG = new Map();
function load(k) {
  if (IMG.has(k)) return IMG.get(k); const urls = k[0] === '/' ? [k] : ['https://storage.pjsk.moe/sekai-jp-assets/' + k, 'https://storage.sekai.best/sekai-jp-assets/' + k, 'https://storage.pjsk.moe/sekai-tw-assets/' + k];
  const p = new Promise(ok => { const go = i => { if (i >= urls.length) { IMG.delete(k); return ok(null); } const m = new Image(), t = setTimeout(() => { m.onload = m.onerror = null; go(i + 1); }, 7000); m.crossOrigin = 'anonymous'; m.referrerPolicy = 'no-referrer'; m.onload = () => { clearTimeout(t); ok(m); }; m.onerror = () => { clearTimeout(t); go(i + 1); }; m.src = urls[i]; }; go(0); });
  IMG.set(k, p); return p;
}
const imgs = s => { const o = []; if (s.head && s.head.img) o.push(s.head.img); s.blocks.forEach(b => { if (b.t === 'pics') b.v.forEach(v => v[0] && o.push(v[0])); if (b.t === 'mats') b.rows.forEach(r => r[1].forEach(q => q[0] && o.push(q[0]))); if (b.t === 'chips') b.v.forEach(v => o.push('/img/gx/sd_' + v[0] + '.webp')); }); return o; };

export async function drawSpec(S, { dark = false, scale = 2 } = {}) {
  const pic = {}, C = TH[dark ? 'd' : 'l'], c = document.createElement('canvas'), x = c.getContext('2d'); await Promise.all(imgs(S).map(k => load(k).then(m => { pic[k] = m; })));
  const g = { x, C, dark, w: IN - P * 2, pic: k => pic[k], dry: true }, hs = S.blocks.map(b => T[b.t] ? T[b.t](g, b) : 0), top = 128 + (S.head ? 128 : 0), foot = S.foot ? wrap(x, S.foot, 18, 500, IN) : [], H = Math.ceil(top + hs.reduce((a, h) => a + h + P * 2 + 16, 0) + foot.length * 27 + 52);
  c.width = W * scale; c.height = H * scale; if (!c.width || c.height > 16000) throw new Error('圖太長'); x.scale(scale, scale);
  const gr = x.createLinearGradient(0, 0, W, H); gr.addColorStop(0, C.a); gr.addColorStop(.55, C.b); gr.addColorStop(1, C.c); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, col = ['#8fd3f0', '#f7b6cf', '#d9c2f5', '#fbe3a6']; for (let i = 0; i < H / 46; i++) { const X = rnd() * W, Y = rnd() * H, r = 14 + rnd() * 46, a = rnd() * 7; x.beginPath(); for (let k = 0; k < 3; k++) x[k ? 'lineTo' : 'moveTo'](X + Math.cos(a + k * 2.094) * r, Y + Math.sin(a + k * 2.094) * r); x.closePath(); x.globalAlpha = C.tri * (.3 + rnd() * .5); x.fillStyle = col[i % 4]; x.fill(); } x.globalAlpha = 1;
  tx(x, S.title, P, 62, 40, 800, C.ink, IN - (S.left ? 300 : 0)); tx(x, S.sub, P, 100, 22, 600, C.sub, IN); if (S.left) tx(x, S.left, W - P, 58, 21, 700, C.ink, 290, 'right');
  if (S.head) { const h = S.head, Y = 122; box(x, P, Y, IN, 110, 18, C.card, C.edge); box(x, P + 20, Y + 34, 84, 42, 21, dark ? '#3a466c' : '#48506b'); tx(x, String(h.rank), P + 62, Y + 64, 27, 800, '#fff', 74, 'center'); const m = h.img && pic[h.img]; x.save(); box(x, P + 122, Y + 13, 84, 84, 12, C.base); x.clip(); if (m) x.drawImage(m, P + 122, Y + 13, 84, 84); x.restore(); tx(x, h.name, P + 224, Y + 52, 29, 800, C.ink, 390); tx(x, h.sub, P + 224, Y + 84, 19, 500, C.sub, 390); tx(x, h.score, W - P - 22, Y + 56, 36, 800, C.ink, 230, 'right'); tx(x, h.ago, W - P - 22, Y + 86, 18, 500, C.sub, 250, 'right'); }
  let y = top; g.dry = false; S.blocks.forEach((b, i) => { box(x, P, y, IN, hs[i] + P * 2, 18, C.card, C.edge); x.save(); x.translate(P * 2, y + P); T[b.t] && T[b.t](g, b); x.restore(); y += hs[i] + P * 2 + 16; });
  foot.forEach((l, i) => tx(x, l, P, y + 18 + i * 27, 18, 500, C.sub, IN)); y += foot.length * 27; tx(x, S.at, P, H - 18, 17, 500, C.sub, 420); tx(x, 'project-sekai-center.com', W - P, H - 18, 17, 600, C.sub, 420, 'right');
  return c;
}

/* 訊息裡的一張圖。api：{ tr, dark(), zone(part, dark) → Promise<Blob>, save(url, name), settle() 高度變了 }
   捲到附近才畫；畫好換成 <img>，canvas 立刻放掉。點圖放大看，右下角可以下載。 */
let line = Promise.resolve();
export function chartEl(p, api) {
  const T0 = api.tr, S = p.spec || {}, el = document.createElement('figure'), im = document.createElement('img'), cap = document.createElement('figcaption'), name = (S.title || T0('圖表')) + (S.head ? '-' + S.head.name : '');
  el.className = 'cht'; el.setAttribute('aria-label', name); el.appendChild(cap); cap.textContent = T0('畫圖中'); let url = '', on = false;
  const btn = (t, d, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ib'; b.title = T0(t); b.setAttribute('aria-label', T0(t)); b.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; b.addEventListener('click', fn); return b; };
  const zoom = () => { const D = document.createElement('dialog'); D.className = 'chz'; const i = document.createElement('img'); i.src = url; i.alt = name; D.appendChild(i); D.appendChild(btn('關閉', 'M6 6l12 12M18 6L6 18', () => D.close())); D.addEventListener('click', e => { if (e.target === D) D.close(); }); D.addEventListener('close', () => D.remove()); document.body.appendChild(D); if (D.showModal) D.showModal(); else window.open(url, '_blank'); };
  const go = () => {
    if (on) return; on = true;
    line = line.then(async () => {
      try {
        let blob; const dark = api.dark();
        if (S.kind === 'zone') blob = await api.zone(S, dark); else { const c = await drawSpec(S, { dark, scale: 2 }); blob = await new Promise(ok => c.toBlob(ok, 'image/png')); c.width = c.height = 0; }
        if (!blob) throw new Error('blob'); url = URL.createObjectURL(blob); im.alt = name; im.onload = () => { el.style.minHeight = ''; api.settle(); }; im.src = url; im.addEventListener('click', zoom); el.insertBefore(im, cap);
        cap.textContent = ''; cap.appendChild(btn('放大', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', zoom)); cap.appendChild(btn('下載', 'M12 4v11M7 11l5 5 5-5M5 20h14', () => api.save(url, name.replace(/[\\/:*?"<>|\s]+/g, '_') + '.png')));
      } catch (e) { on = false; cap.textContent = T0('這張圖畫不出來') + ' '; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm'; b.textContent = T0('重試'); b.addEventListener('click', () => { cap.textContent = T0('畫圖中'); go(); }); cap.appendChild(b); }
    });
  };
  el.style.minHeight = '220px';
  if (window.IntersectionObserver) { const io = new IntersectionObserver(l => { if (l.some(e => e.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '600px' }); io.observe(el); } else setTimeout(go, 0);
  return el;
}
