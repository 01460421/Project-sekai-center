/* 桌布專區選到才載的設計：團體主題（六團各自的圖樣）與後六種：極簡留白、拍立得拼貼、霓虹、復古海報、漫畫分格、月曆。
   js/wallart.js 選到這幾種才載入這支，install() 把那裡的工具（字型、漸層、模糊、滿版、圖示區柔化…）借過來，再把設計登記回 DES。
   版面規則跟前六種一樣：電腦的桌面圖示那條（g.X(0) 那側）要安靜、底部留工作列；手機上三成留給時鐘、下面一成半留給 Dock。 */
let fnt, fit, tr, block, wrap, vert, vlen, lin, rad, glow, grain, rgba, mix, lum, mk, free, cover, art, blurArt, bleed, scrim, tiny, sparkle, moon, note, gauss, CJK;
const D = {};
export function install(K) {
  ({ fnt, fit, tr, block, wrap, vert, vlen, lin, rad, glow, grain, rgba, mix, lum, mk, free, cover, art, blurArt, bleed, scrim, tiny, sparkle, moon, note, gauss, CJK } = K);
  Object.assign(K.DES, D);
}

/* 圓角矩形路徑 */
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
/* 卡面畫進多邊形（漫畫分格、拍立得）：s = { im, fx, fy, z } */
function shot(g, pts, s) {
  const { ctx } = g, xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  ctx.save(); ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.clip();
  cover(ctx, s.im, x, y, w, h, s.fx, s.fy, s.z); ctx.restore();
}
/* 這張桌布用的幾張圖：第二、三張沒選就用同一張卡的不同裁切（特寫、另一側） */
function pics(g) {
  const o = g.o, m = g.more, a = { im: g.img, fx: o.fx, fy: o.fy, z: o.z || 1 };
  const b = m[0] ? { im: m[0], fx: 0.5, fy: 0.3, z: 1 } : { im: g.img, fx: Math.min(1, Math.max(0, o.fx)), fy: Math.max(0, o.fy - 0.08), z: 2.3 };
  const c = m[1] ? { im: m[1], fx: 0.5, fy: 0.3, z: 1 } : m[0] ? { im: g.img, fx: o.fx, fy: o.fy, z: 2.2 } : { im: g.img, fx: o.fx > 0.5 ? 0.12 : 0.88, fy: 0.55, z: 1.7 };
  return [a, b, c];
}
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

/* 6. 團體主題：各團的顏色與圖樣；標題放小、放在文字那側 */
const UNIT_T = {
  ln: { f: ['corm', 600, 1], fill: '#ffffff', glow: '#7aa2ff', over: ['#101a5a', '#3d5bd9'] },
  mmj: { f: ['play', 900, 1], fill: '#ffffff', glow: '#ff7fbf', over: ['#ff9ccf', '#a8f0c6'] },
  vbs: { f: ['marker', 400, 0], fill: '#ffffff', glow: '#ee1166', over: ['#1a0a12', '#ee1166'] },
  wxs: { f: ['rye', 400, 0], fill: '#fff3d6', glow: '#ff9900', over: ['#3a1800', '#ffb733'] },
  n25: { f: ['corm', 500, 1], fill: '#f4eefe', glow: '#a77bd6', over: ['#140a22', '#884499'] },
  vs: { f: ['play', 700, 1], fill: '#ffffff', glow: '#33ccbb', over: ['#063434', '#33ccbb'] },
};
D.unit = {
  fonts: I => { const t = UNIT_T[I.uk] || UNIT_T.vs; return [[t.f[0], t.f[1], t.f[2], I.given + I.en], ['serif', 700, 0, I.zh], ['serif', 500, 0, I.title], ['corm', 500, 1, I.title + I.unit]]; },
  steps: g => {
    const { W, H, P, X } = g, uk = g.I.uk, T = UNIT_T[uk] || UNIT_T.vs;
    const st = [];
    st.push(() => {
      const { ctx } = g, A = Math.min(1.5, g.ov);
      bleed(g);
      ctx.save(); ctx.globalAlpha = Math.min(1, A);
      if (uk === 'mmj') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#ffc2e2'], [1, '#c6f5d8']]); ctx.fillRect(0, 0, W, H); }
      else if (uk === 'wxs') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = '#ffcf6b'; ctx.globalAlpha = 0.5 * A; ctx.fillRect(0, 0, W, H); }
      else if (uk === 'n25') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.55 * A; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#2a1a44'], [1, '#55306e']]); ctx.fillRect(0, 0, W, H); }
      else if (uk === 'vbs') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.3 * A; ctx.fillStyle = '#3a1020'; ctx.fillRect(0, 0, W, H); }
      else if (uk === 'ln') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.3 * A; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#2b3aa8'], [1, '#141c5c']]); ctx.fillRect(0, 0, W, H); }
      else { ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.5 * A; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, '#7fe8de'], [1, '#ffb0d0']]); ctx.fillRect(0, 0, W, H); }
      ctx.restore();
      ctx.fillStyle = lin(ctx, 0, P ? H * 0.55 : H * 0.5, 0, H, [[0, rgba(T.over[0], 0)], [1, rgba(T.over[0], (uk === 'mmj' ? 0.45 : 0.7) * Math.min(1, A))]]); ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rad(ctx, W / 2, H / 2, Math.min(W, H) * 0.35, Math.hypot(W, H) * 0.62, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,' + (uk === 'mmj' || uk === 'wxs' ? 0.15 : 0.35) * A + ')']]);
      ctx.fillRect(0, 0, W, H);
    });
    if (g.dn) st.push(() => {
      /* 圖樣是照「圖示在左」畫的；圖示在右就整層左右翻過來 */
      const { ctx } = g; if (!g.L && !P) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      (MOTIF[uk] || MOTIF.vs)(g);
    });
    st.push(() => { grain(g, 0.08, 'overlay'); scrim(g, '#000', 0.2); });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, '#ffffff', 'rgba(0,0,0,.6)')); return st; }
    st.push(() => {
      const { ctx, k } = g;
      const al = P ? 'center' : g.L ? 'right' : 'left', x = P ? W / 2 : X(W * 0.95), bot = P ? H * 0.835 : H * 0.885;
      const word = uk === 'mmj' || uk === 'wxs' ? g.I.given.toUpperCase() : g.I.given;
      const zp = k * (P ? 32 : 28), tp = k * (P ? 24 : 21), cj = CJK.test(g.I.title);
      const tl = g.I.title ? (cj ? '「' + g.I.title + '」' : g.I.title) : '';
      const ty = bot, uy = ty - (tl ? tp * 1.9 : 0), zy = uy - (g.I.unit ? zp * 1.35 : 0);
      ctx.textAlign = al; ctx.textBaseline = 'alphabetic';
      const fp = fit(ctx, word, T.f[0], T.f[1], k * (P ? 120 : (word.length <= 3 ? 120 : 104)), P ? W * 0.8 : W * 0.34, T.f[2]);
      const base = zy - zp * 1.5 - (uk === 'wxs' ? fp * 0.22 : 0);
      if (word) {
        ctx.font = fnt(T.f[0], T.f[1], fp, T.f[2]);
        const ww = ctx.measureText(word).width, x0 = al === 'center' ? x - ww / 2 : al === 'right' ? x - ww : x;
        ctx.save();
        if (uk === 'vbs') { ctx.fillStyle = '#ee1166'; ctx.fillText(word, x + k * 6, base + k * 6); ctx.fillStyle = T.fill; ctx.fillText(word, x, base); if (g.dn) crown(g, x0 + ww * 0.05, base - fp * 0.86, fp * 0.34); }
        else if (uk === 'wxs') { if (g.dn) marquee(g, x0, base, ww, fp); ctx.lineJoin = 'round'; ctx.strokeStyle = '#6b3000'; ctx.lineWidth = fp * 0.09; ctx.strokeText(word, x, base); ctx.fillStyle = T.fill; ctx.fillText(word, x, base); }
        else { ctx.shadowColor = rgba(T.glow, 0.95); ctx.shadowBlur = k * 24; ctx.fillStyle = T.fill; ctx.fillText(word, x, base); ctx.shadowBlur = 0; ctx.fillText(word, x, base); }
        ctx.restore();
      }
      ctx.textAlign = al;
      if (g.I.zh) { ctx.font = fnt('serif', 700, zp); ctx.fillStyle = '#ffffff'; tr(ctx, g.I.zh, x, zy, zp * 0.3, al); }
      if (g.I.unit) { ctx.font = fnt('corm', 500, zp * 0.72, true); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText(g.I.unit, x, uy); }
      if (tl) { ctx.font = cj ? fnt('serif', 500, tp) : fnt('corm', 500, tp * 1.15, true); ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fillText(tl, x, ty); }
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
function marquee(g, x, base, w, fp) {
  const { ctx, u } = g;
  const x0 = x - fp * 0.32, y0 = base - fp * 0.98, bw = w + fp * 0.64, bh = fp * 1.18, R = fp * 0.22;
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
    for (let i = 0; i < g.N(360); i++) { const x = r() * W, y = Math.pow(r(), 1.6) * H * 0.8; ctx.globalAlpha = 0.25 + r() * 0.6; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, u * (0.3 + Math.pow(r(), 3) * 1.4), 0, Math.PI * 2); ctx.fill(); }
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
    for (let i = 0; i < g.N(5); i++) {
      const x0 = W * (0.08 + i * 0.21) + (r() - 0.5) * W * 0.05, x1 = x0 + (r() - 0.5) * W * 0.5, sp = W * (0.12 + r() * 0.08);
      ctx.fillStyle = lin(ctx, x0, -H * 0.05, x1, H, [[0, rgba(cols[i % 4], 0.5)], [0.6, rgba(cols[i % 4], 0.12)], [1, rgba(cols[i % 4], 0)]]);
      ctx.beginPath(); ctx.moveTo(x0 - u * 6, -H * 0.05); ctx.lineTo(x0 + u * 6, -H * 0.05); ctx.lineTo(x1 + sp, H); ctx.lineTo(x1 - sp, H); ctx.closePath(); ctx.fill();
      glow(ctx, x0, 0, u * 70, '#ffffff', 0.6);
    }
    for (let i = 0; i < g.N(24); i++) { const x = r() * W, y = r() * H * 0.85, s = u * (5 + r() * 12); glow(ctx, x, y, s * 2, cols[i % 4], 0.5); sparkle(ctx, x, y, s, '#ffffff', 0.95); }
    ctx.restore();
    ctx.save();
    for (let i = 0; i < g.N(90); i++) { const x = r() * W, y = r() * H, w = u * (4 + r() * 8), h = u * (1.6 + r() * 2.4); ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3); ctx.globalAlpha = 0.55 + r() * 0.4; ctx.fillStyle = cols[i % 4]; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore(); }
    ctx.restore();
  },
  /* Vivid BAD SQUAD：噴漆霧、滴流、濺點 */
  vbs(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save();
    const path = Array.from({ length: 8 }, (_, i) => [W * (P ? 0.06 + i * 0.125 : 0.56 + i * 0.055), H * (P ? 0.74 : 0.72) + Math.sin(i * 1.3) * H * 0.02 - i * H * 0.008]);
    const cols = ['#ee1166', '#ff7a3d', '#ee1166'];
    for (let pass = 0; pass < 3; pass++) {
      ctx.fillStyle = cols[pass];
      for (let i = 0; i < g.N(16000); i++) {
        const s = Math.floor(r() * (path.length - 1)), t = r(), p = path[s], q = path[s + 1];
        const x = p[0] + (q[0] - p[0]) * t + gauss(r) * u * 50, y = p[1] + (q[1] - p[1]) * t + gauss(r) * u * (pass === 1 ? 40 : 70) + (pass - 1) * u * 22;
        ctx.globalAlpha = 0.07 + r() * 0.2; ctx.beginPath(); ctx.arc(x, y, u * (0.7 + r() * 2.6), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#ee1166'; ctx.strokeStyle = '#ee1166'; ctx.lineCap = 'round';
    for (let i = 0; i < g.N(12); i++) { const p = path[1 + Math.floor(r() * (path.length - 2))], x = p[0] + (r() - 0.5) * W * 0.05, y = p[1] + u * 30, L = u * (20 + Math.pow(r(), 2) * 80); ctx.lineWidth = u * (1.5 + r() * 3); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + L); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y + L, ctx.lineWidth * 0.9, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 0; i < g.N(60); i++) { ctx.globalAlpha = 0.5 + r() * 0.5; ctx.fillStyle = i % 3 ? '#ee1166' : '#ffd23f'; const x = r() * W, y = r() * H; ctx.beginPath(); ctx.arc(x, y, u * (0.8 + Math.pow(r(), 4) * 8), 0, Math.PI * 2); ctx.fill(); }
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
    for (let i = 0; i < g.N(140); i++) { const x = r() * W, y = r() * H, s = u * (3 + r() * 6); ctx.save(); ctx.translate(x, y); ctx.rotate(r() * 6.3); ctx.globalAlpha = 0.6 + r() * 0.4; ctx.fillStyle = cols[i % cols.length]; if (i % 3) ctx.fillRect(-s / 2, -s / 4, s, s / 2); else { ctx.beginPath(); ctx.arc(0, 0, s * 0.35, 0, Math.PI * 2); ctx.fill(); } ctx.restore(); }
    for (let i = 0; i < g.N(8); i++) sparkle(ctx, r() * W, r() * H * 0.7, u * (8 + r() * 10), '#fff6d8', 0.9);
  },
  /* 25時、ナイトコードで。：深夜的月、細雨般的光痕、飄落的羽毛 */
  n25(g) {
    const { ctx, W, H, P, u, r } = g;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const mx = P ? W * 0.78 : W * 0.83, my = P ? H * 0.3 : H * 0.2, mr = u * (P ? 70 : 60);
    glow(ctx, mx, my, mr * 5, '#c9a8ff', 0.3); glow(ctx, mx, my, mr * 2, '#efe4ff', 0.25);
    moon(ctx, mx, my, mr, '#f3ecff', 0.38);
    ctx.strokeStyle = 'rgba(200,180,255,0.16)'; ctx.lineWidth = Math.max(1, u * 0.6);
    for (let i = 0; i < g.N(110); i++) { const x = r() * W, y = r() * H, L = u * (40 + r() * 140); ctx.globalAlpha = 0.3 + r() * 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L * 0.12, y + L); ctx.stroke(); }
    ctx.globalAlpha = 1;
    for (let i = 0; i < g.N(160); i++) { const x = r() * W, y = Math.pow(r(), 1.5) * H * 0.8; ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + r() * 0.6) + ')'; ctx.beginPath(); ctx.arc(x, y, u * (0.3 + r() * 1.0), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.save();
    for (let i = 0; i < g.N(9); i++) {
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
    for (let i = 0; i < g.N(16); i++) { const x = W * (0.04 + i * 0.062) + (r() - 0.5) * W * 0.02, y = f(x, 0) + (Math.floor(r() * 5) - 2) * gap; note(ctx, x, y, gap * 1.05, cols[i % 3], r() < 0.4); }
    for (let i = 0; i < g.N(12); i++) { const x = r() * W, y = r() * H * 0.5, s = u * (8 + r() * 10); ctx.globalAlpha = 0.5 + r() * 0.4; note(ctx, x, y, s, cols[i % 3], r() < 0.6); }
    ctx.globalAlpha = 1;
    for (let i = 0; i < g.N(160); i++) { ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + r() * 0.6) + ')'; ctx.beginPath(); ctx.arc(r() * W, Math.pow(r(), 1.5) * H, u * (0.3 + r()), 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  },
};

/* 7. 極簡留白：大片底色、一塊乾淨的卡面、細線與很小的字 */
D.mini = {
  fonts: I => [['serif', 700, 0, I.zh], ['corm', 500, 1, I.en + I.title + I.line], ['mont', 500, 0, (I.unit + ' No. ' + I.id + I.en).toUpperCase()], ['serif', 500, 0, I.title]],
  steps: g => {
    const { W, H, P, u, X } = g, dark = g.V === 'dark';
    const bg = dark ? mix('#141518', g.I.c1, 0.06) : mix('#f3f0ea', g.I.c1, 0.06), ink = dark ? '#ece8e0' : '#22201d', acc = dark ? mix(g.I.c1, '#ffffff', 0.15) : mix(g.I.c1, '#22201d', 0.15);
    let px, py, pw, ph;
    if (P) { px = W * 0.08; pw = W * 0.84; py = g.home ? H * 0.07 : H * 0.3; ph = (g.home ? H * 0.75 : H * 0.48); }
    else { pw = W * 0.6; ph = H * 0.78; px = X(W * 0.955) - (g.L ? pw : 0); py = H * 0.075; }
    const st = [];
    st.push(() => {
      const { ctx } = g;
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      if (g.bl > 0.55) { ctx.save(); ctx.globalAlpha = (g.bl - 0.55) * 0.35; blurArt(g, 0, 0, W, H, 0.92); ctx.restore(); }
      grain(g, dark ? 0.05 : 0.07, 'overlay', 1);
      if (g.dn) { ctx.strokeStyle = rgba(acc, 0.7); ctx.lineWidth = Math.max(1, u * 1.1); const d = u * 16; ctx.strokeRect(px + (P ? d : g.L ? -d : d), py + d, pw, ph); }
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,' + (dark ? 0.5 : 0.16) * g.ov + ')'; ctx.shadowBlur = u * 30; ctx.shadowOffsetY = u * 10; ctx.fillStyle = bg; ctx.fillRect(px, py, pw, ph); ctx.restore();
      art(g, px, py, pw, ph);
    });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, ink)); return st; }
    st.push(() => {
      const { ctx, k } = g;
      const meta = [g.I.unit, 'No. ' + g.I.id].filter(Boolean).join('  —  ').toUpperCase();
      if (P) {
        const x = px, y = py + ph + k * 58;
        block(g, x, y, 'left', [['serif', 700, 0, k * 40, g.I.zh, ink, 0.12], ['corm', 500, 1, k * 22, [g.I.en, g.I.title].filter(Boolean).join(' · '), rgba(ink, 0.7), 0, 1.6]], pw, 0);
        ctx.font = fnt('mont', 500, k * 13); ctx.fillStyle = rgba(ink, 0.55); tr(ctx, meta, px + pw, y, k * 3, 'right');
        if (g.I.line && g.dn) { ctx.font = fnt('corm', 500, k * 20, true); ctx.fillStyle = rgba(ink, 0.6); ctx.textAlign = 'center'; ctx.fillText(g.I.line, W / 2, py - k * 30); }
        return;
      }
      const al = g.L ? 'right' : 'left', x = g.L ? px - W * 0.022 : px + pw + W * 0.022, by = py + ph;
      block(g, x, by, al, [['serif', 700, 0, k * 44, g.I.zh, ink, 0.14], ['corm', 500, 1, k * 23, g.I.en, rgba(ink, 0.75), 0, 1.55], ['corm', 500, 1, k * 20, g.I.title, rgba(ink, 0.6), 0, 1.5]], W * 0.24, 1);
      ctx.font = fnt('mont', 500, k * 12); ctx.fillStyle = rgba(ink, 0.55);
      ctx.save(); ctx.translate(x, py + k * 4); ctx.rotate(Math.PI / 2); tr(ctx, meta, 0, g.L ? -k * 2 : k * 12, k * 4, 'left'); ctx.restore();
      if (g.dn) { ctx.fillStyle = acc; ctx.fillRect(g.L ? x - k * 34 : x, by + k * 22, k * 34, Math.max(1, k * 3)); }
      if (g.I.line && g.dn) { ctx.font = fnt('corm', 500, k * 21, true); ctx.fillStyle = rgba(ink, 0.55); ctx.textAlign = al; ctx.fillText('“' + g.I.line + '”', x, H * 0.5); }
    });
    return st;
  },
};

/* 8. 拍立得拼貼：一張寬幅拍立得＋一兩張小的，紙膠帶與手寫字；可以放 2～3 張不同的卡 */
D.polar = {
  fonts: I => [['kai', 700, 0, I.zh], ['kai', 400, 0, I.title + I.line], ['allura', 400, 0, I.en + I.given + '2026']],
  steps: g => {
    const { W, H, P, u, X } = g, blur = g.V === 'blur';
    const S = pics(g), st = [];
    st.push(() => {
      const { ctx, r } = g;
      if (blur) { blurArt(g, 0, 0, W, H, 0.6 + g.bl * 0.38); ctx.fillStyle = rgba('#14100c', 0.35 * g.ov); ctx.fillRect(0, 0, W, H); }
      else {
        ctx.fillStyle = mix('#e7dfd1', g.I.c1, 0.05); ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(110,90,60,0.06)'; ctx.lineWidth = Math.max(0.6, u * 0.5);
        for (let i = 0; i < 900; i++) { const x = r() * W, y = r() * H, l = u * (5 + r() * 18), a = r() * 6.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
        ctx.fillStyle = rad(ctx, W * 0.6, H * 0.35, 0, Math.max(W, H) * 0.8, [[0, 'rgba(255,250,240,0.35)'], [1, 'rgba(60,40,20,0.12)']]); ctx.fillRect(0, 0, W, H);
      }
      grain(g, 0.1, blur ? 'overlay' : 'multiply', 1);
    });
    /* 一張拍立得：cx, cy 中心、pw 相片寬、a 相片寬高比、rot 角度（弧度） */
    const pola = (s, cx, cy, pw, a, rot, cap, tape) => {
      const { ctx, k } = g, ph = pw / a, sd = pw * 0.06, top = pw * 0.06, bot = ph * (a > 1 ? 0.3 : 0.24), fw = pw + sd * 2, fh = ph + top + bot;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,' + (blur ? 0.5 : 0.3) + ')'; ctx.shadowBlur = u * 26; ctx.shadowOffsetY = u * 9; ctx.fillStyle = '#fbfaf6'; ctx.fillRect(-fw / 2, -fh / 2, fw, fh); ctx.restore();
      ctx.fillStyle = lin(ctx, 0, -fh / 2, 0, fh / 2, [[0, '#fdfcf9'], [1, '#efece4']]); ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
      const x0 = -pw / 2, y0 = -fh / 2 + top;
      shot(g, rect(x0, y0, pw, ph), s);
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(x0, y0, pw, ph);
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = Math.max(1, u * 0.6); ctx.strokeRect(x0, y0, pw, ph);
      if (cap && g.T) {
        const cy2 = y0 + ph + bot * 0.62, ink = '#2a2723';
        ctx.textBaseline = 'alphabetic';
        if (cap[0]) { const p = fit(ctx, cap[0], 'kai', 700, Math.min(bot * 0.46, k * 46), pw * 0.55); ctx.font = fnt('kai', 700, p); ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.fillText(cap[0], x0 + pw * 0.02, cy2); }
        if (cap[1]) { const p = fit(ctx, cap[1], cap[2] || 'kai', 400, Math.min(bot * 0.32, k * 30), pw * (cap[0] ? 0.42 : 0.9)); ctx.font = fnt(cap[2] || 'kai', 400, p); ctx.fillStyle = rgba(ink, 0.75); ctx.textAlign = cap[0] ? 'right' : 'center'; ctx.fillText(cap[1], cap[0] ? x0 + pw * 0.98 : 0, cy2); }
      }
      if (tape && g.dn) {
        const tw0 = pw * 0.32, th = pw * 0.075;
        ctx.save(); ctx.translate(tape * pw * 0.28, -fh / 2); ctx.rotate(-tape * 0.12 + 0.03);
        ctx.fillStyle = rgba(mix(g.I.c1, '#ffffff', 0.35), 0.72); ctx.fillRect(-tw0 / 2, -th / 2, tw0, th);
        ctx.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 6; i++) ctx.fillRect(-tw0 / 2 + i * tw0 / 6, -th / 2, tw0 / 12, th);
        ctx.restore();
      }
      ctx.restore();
    };
    st.push(() => {
      const { k } = g, I = g.I, cap0 = [I.zh, I.title], cap1 = [0, I.en || I.given, 'allura'], cap2 = [0, I.line, 'kai'];
      if (P) {
        const pw = W * 0.66, cy = g.home ? H * 0.45 : H * 0.56;
        pola(S[2], W * 0.3, cy + H * 0.14, W * 0.42, 0.82, -0.14, cap2, 1);
        pola(S[1], W * 0.72, cy - H * 0.13, W * 0.42, 0.82, 0.12, cap1, -1);
        pola(S[0], W * 0.5, cy, pw, 0.8, -0.035, cap0, 1);
      } else {
        const pw = Math.min(W * 0.47, H * 0.86), cy = H * 0.45;
        pola(S[2], X(W * 0.3), H * 0.6, H * 0.34, 0.8, -0.13 * (g.L ? 1 : -1), cap2, 1);
        pola(S[1], X(W * 0.84), H * 0.56, H * 0.36, 0.8, 0.09 * (g.L ? 1 : -1), cap1, -1);
        pola(S[0], X(W * 0.585), cy, pw, 1.6, -0.03 * (g.L ? 1 : -1), cap0, 1);
      }
      void k;
    });
    if (g.dn) st.push(() => {
      /* 原子筆畫的小星星與箭頭 */
      const { ctx, r } = g, col = blur ? 'rgba(255,255,255,0.8)' : 'rgba(40,36,30,0.65)';
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, u * 1.6); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const spots = P ? [[0.14, g.home ? 0.12 : 0.3], [0.86, 0.82]] : [[0.93, 0.13], [0.2, 0.18], [0.94, 0.86]];
      spots.slice(0, Math.max(1, g.N(spots.length))).forEach(([x, y]) => {
        const cx = P ? W * x : X(W * x), cy = H * y, R = u * (16 + r() * 10);
        ctx.beginPath(); for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr0 = i % 2 ? R * 0.42 : R; ctx.lineTo(cx + Math.cos(a) * rr0 + (r() - 0.5) * u, cy + Math.sin(a) * rr0 + (r() - 0.5) * u); } ctx.stroke();
      });
    });
    if (!P) st.push(() => scrim(g, '#000', blur ? 0.15 : 0));
    return st;
  },
};

/* 9. 霓虹：夜色與雨絲，霓虹管框住畫面（桌面圖示那條在框外），手寫霓虹招牌字 */
D.neon = {
  fonts: I => [['vibes', 400, 0, I.given + I.en], ['sans', 500, 0, I.zh + I.title], ['mont', 500, 0, (I.unit + I.title).toUpperCase()]],
  steps: g => {
    const { W, H, P, u, X } = g, blue = g.V === 'blue';
    const A = blue ? '#36d8ff' : '#ff4fa8', B = mix(g.I.c1, '#ffffff', 0.25), C2 = blue ? '#7a5cff' : '#ffb347';
    const fr = P ? (g.home ? { x: W * 0.06, y: H * 0.06, w: W * 0.88, h: H * 0.78 } : { x: W * 0.07, y: H * 0.3, w: W * 0.86, h: H * 0.535 })
      : { x: g.L ? W * 0.125 : W * 0.035, y: H * 0.06, w: W * 0.84, h: H * 0.83 };
    const st = [];
    st.push(() => {
      const { ctx } = g, a = Math.min(1, g.ov);
      bleed(g);
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.42 * a; ctx.fillStyle = lin(ctx, 0, 0, 0, H, [[0, '#2a2060'], [1, '#0a0a1e']]); ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'soft-light'; ctx.globalAlpha = 0.4 * a; ctx.fillStyle = lin(ctx, 0, 0, W, H, [[0, A], [1, C2]]); ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.35 * a; ctx.fillStyle = lin(ctx, 0, H * 0.6, 0, H, [[0, rgba(A, 0)], [1, rgba(A, 0.6)]]); ctx.fillRect(0, 0, W, H);
      ctx.restore();
      /* 框外再壓暗一層：桌面圖示／時鐘的位置很安靜 */
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); rr(ctx, fr.x, fr.y, fr.w, fr.h, u * 36); ctx.clip('evenodd');
      ctx.fillStyle = 'rgba(6,4,18,' + 0.45 * a + ')'; ctx.fillRect(0, 0, W, H); ctx.restore();
    });
    if (g.dn) st.push(() => {
      const { ctx, r } = g;
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.strokeStyle = 'rgba(200,220,255,0.12)'; ctx.lineWidth = Math.max(1, u * 0.7);
      for (let i = 0; i < g.N(240); i++) { const x = r() * W, y = r() * H, L0 = u * (20 + r() * 60); ctx.globalAlpha = 0.3 + r() * 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - L0 * 0.18, y + L0); ctx.stroke(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < g.N(18); i++) { const x = fr.x + r() * fr.w, y = fr.y + fr.h * (0.55 + r() * 0.45), R0 = u * (12 + r() * 40); glow(ctx, x, y, R0, i % 2 ? A : C2, 0.18); }
      ctx.restore();
    });
    /* 霓虹管：外光、內光、亮白的芯 */
    const tube = (draw, col, w) => {
      const { ctx } = g; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      [[w * 9, 0.55, w * 1.2, col], [w * 3, 0.9, w * 0.9, col], [w * 0.8, 1, w * 0.42, mix(col, '#ffffff', 0.7)]].forEach(([b, a, lw, c]) => { ctx.shadowColor = rgba(col, a); ctx.shadowBlur = b; ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = lw; draw(ctx); });
      ctx.restore();
    };
    st.push(() => {
      const { ctx, k } = g, word = g.T ? g.I.given : '';
      let sx = 0, sy = 0, sw = 0, sh = 0, vp = 0;
      if (word && !g.home) {
        vp = fit(ctx, word, 'vibes', 400, k * (P ? 120 : 112), P ? fr.w * 0.8 : W * 0.3);
        ctx.font = fnt('vibes', 400, vp); sw = ctx.measureText(word).width; sh = vp * 0.9;
        sx = P ? W / 2 - sw / 2 : g.L ? fr.x + fr.w - sw - W * 0.03 : fr.x + W * 0.03; sy = fr.y + fr.h + vp * 0.12;
      }
      ctx.save();
      if (sw) { ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.rect(sx - vp * 0.3, sy - sh, sw + vp * 0.6, sh + vp * 0.75); ctx.clip('evenodd'); }
      tube(c => { rr(c, fr.x, fr.y, fr.w, fr.h, u * 36); c.stroke(); }, A, u * 5);
      if (g.dn) tube(c => { rr(c, fr.x + u * 22, fr.y + u * 22, fr.w - u * 44, fr.h - u * 44, u * 22); c.stroke(); }, C2, u * 2.6);
      ctx.restore();
      if (sw) {
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.font = fnt('vibes', 400, vp);
        tube(c => { c.fillText(word, sx, sy); }, B, u * 4);
        const zp = k * (P ? 26 : 22), zs = [g.I.zh, g.I.title].filter(Boolean).join('  ·  ');
        if (zs) { ctx.font = fnt('sans', 500, zp); ctx.shadowColor = rgba(A, 0.9); ctx.shadowBlur = zp * 0.8; ctx.fillStyle = mix(A, '#ffffff', 0.75); tr(ctx, zs, P ? W / 2 : g.L ? sx + sw : sx, sy + zp * 1.7, zp * 0.25, P ? 'center' : g.L ? 'right' : 'left'); }
      }
      if (g.dn) [[0.08, 0.12], [0.92, 0.2]].forEach(([a, b], i) => { const x = fr.x + fr.w * (g.L || P ? a : 1 - a), y = fr.y + fr.h * b; tube(c => { c.beginPath(); for (let j = 0; j <= 10; j++) { const t = -Math.PI / 2 + j * Math.PI / 5, R0 = (j % 2 ? 0.4 : 1) * u * (i ? 18 : 26); c.lineTo(x + Math.cos(t) * R0, y + Math.sin(t) * R0); } c.closePath(); c.stroke(); }, i ? A : C2, u * 2.2); });
    });
    st.push(() => { grain(g, 0.09, 'overlay'); if (g.T && g.home) tiny(g, '#ffffff', rgba(A, 0.9)); });
    return st;
  },
};

/* 10. 復古海報：三色網版（暗、角色色、紙色）＋半色調網點、套色錯位、紙邊與對位標記 */
D.retro = {
  fonts: I => [['mont', 900, 0, (I.given + I.en).toUpperCase()], ['sans', 900, 0, I.zh], ['mont', 500, 0, (I.unit + ' No. ' + I.id + I.title).toUpperCase()], ['sans', 500, 0, I.title]],
  steps: g => {
    const { W, H, P, u } = g, navy = g.V === 'navy';
    const paper = navy ? '#1d2742' : '#f1e6cf', ink = navy ? '#f1e6cf' : '#1f2747', dk = navy ? '#0f1528' : '#1f2747';
    const acc = g.I.c1, mid = mix(acc, dk, 0.25), lite = mix(acc, navy ? '#f1e6cf' : '#f1e6cf', 0.55);
    const m = Math.round(Math.min(W, H) * 0.028), st = [];
    let L = null, lw = 0, lh = 0;
    st.push(() => bleed(g));
    st.push(() => {
      /* 縮小取樣 → 依亮度分四階上色 */
      const { ctx } = g, sc = Math.min(1, 1500 / Math.max(W, H)); lw = Math.round(W * sc); lh = Math.round(H * sc);
      const c = mk(lw, lh), x = c.getContext('2d'); x.drawImage(g.ctx.canvas, 0, 0, lw, lh);
      const d = x.getImageData(0, 0, lw, lh), p = d.data; L = new Float32Array(lw * lh);
      const cols = [dk, mid, lite, paper].map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
      /* 門檻照這張圖自己的亮度分布取（第 22／48／78 百分位），亮的卡、暗的卡都分得出四階；ov 越大暗版越多 */
      const hist = new Uint32Array(256);
      for (let i = 0, j = 0; i < p.length; i += 4, j++) { const l = (0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / 255; L[j] = l; hist[Math.round(l * 255)]++; }
      const q0 = f => { let n = 0; const t = f * L.length; for (let i = 0; i < 256; i++) { n += hist[i]; if (n >= t) return i / 255; } return 1; };
      const sh = Math.min(0.3, Math.max(-0.1, (g.ov - 1) * 0.12)), t1 = q0(0.22 + sh), t2 = q0(0.48 + sh * 0.6), t3 = q0(0.78 + sh * 0.3);
      for (let i = 0, j = 0; i < p.length; i += 4, j++) {
        const l = L[j], q = cols[l < t1 ? 0 : l < t2 ? 1 : l < t3 ? 2 : 3]; p[i] = q[0]; p[i + 1] = q[1]; p[i + 2] = q[2];
        L[j] = l < t1 ? 0.15 : l < t2 ? 0.25 + 0.3 * (l - t1) / Math.max(0.01, t2 - t1) : l < t3 ? 0.55 + 0.2 * (l - t2) / Math.max(0.01, t3 - t2) : 0.9;
      }
      x.putImageData(d, 0, 0);
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingQuality = 'high'; ctx.drawImage(c, m, m, W - 2 * m, H - 2 * m);
      /* 套色錯位：角色色那版往右下偏一點 */
      ctx.save(); ctx.globalAlpha = 0.22; ctx.globalCompositeOperation = navy ? 'screen' : 'multiply'; ctx.drawImage(c, m + u * 4, m + u * 3, W - 2 * m, H - 2 * m); ctx.restore();
      free(c);
    });
    if (g.dn) st.push(() => {
      /* 半色調網點：中間調的地方疊暗色網點（45 度網格） */
      const { ctx } = g, sp = Math.max(3, u * 7 / Math.min(1.6, Math.max(0.5, g.dn)));
      ctx.save(); ctx.beginPath(); ctx.rect(m, m, W - 2 * m, H - 2 * m); ctx.clip(); ctx.fillStyle = rgba(dk, 0.55);
      ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI / 4);
      const R0 = Math.hypot(W, H) / 2;
      for (let y = -R0; y < R0; y += sp) for (let x = -R0; x < R0; x += sp) {
        const X0 = W / 2 + (x - y) * Math.SQRT1_2, Y0 = H / 2 + (x + y) * Math.SQRT1_2;
        if (X0 < m || Y0 < m || X0 > W - m || Y0 > H - m) continue;
        const l = L[Math.min(lh - 1, Math.floor(Y0 / H * lh)) * lw + Math.min(lw - 1, Math.floor(X0 / W * lw))];
        if (l < 0.22 || l > 0.78) continue;
        const rr0 = sp * 0.48 * Math.sqrt((0.78 - l) / 0.56);
        ctx.beginPath(); ctx.arc(x, y, rr0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    });
    st.push(() => {
      const { ctx, r } = g;
      grain(g, navy ? 0.12 : 0.2, navy ? 'overlay' : 'multiply', 1);
      /* 油墨沒吃滿的白點 */
      ctx.save(); ctx.fillStyle = rgba(paper, 0.5);
      for (let i = 0; i < 2600; i++) { ctx.globalAlpha = 0.2 + r() * 0.5; ctx.beginPath(); ctx.arc(r() * W, r() * H, u * (0.4 + r() * 1.2), 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      /* 對位標記（四角） */
      if (g.dn) { ctx.strokeStyle = rgba(ink, 0.6); ctx.lineWidth = Math.max(1, u * 0.8); [[m / 2, m / 2], [W - m / 2, m / 2], [m / 2, H - m / 2], [W - m / 2, H - m / 2]].forEach(([x, y]) => { const s = m * 0.32; ctx.beginPath(); ctx.arc(x, y, s * 0.6, 0, 7); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s); ctx.stroke(); }); }
    });
    if (!g.T) return st;
    if (g.home) { st.push(() => tiny(g, ink)); return st; }
    st.push(() => {
      const { ctx, k, X } = g;
      const al = P ? 'center' : g.L ? 'right' : 'left', x = P ? W / 2 : X(W * 0.95), by = P ? H * 0.835 : H * 0.885;
      const word = (g.I.given || '').toUpperCase(), wp = fit(ctx, word, 'mont', 900, k * (P ? 96 : 92), P ? W * 0.8 : W * 0.34, false, 0.02);
      const sub = [g.I.zh, g.I.title].filter(Boolean).join('　'), meta = [g.I.unit, 'No. ' + g.I.id].filter(Boolean).join('  ·  ').toUpperCase();
      const mw = P ? W * 0.74 : W * 0.3, zp = fit(ctx, sub, 'sans', 900, k * (P ? 26 : 24), mw, false, 0.08), mp = fit(ctx, meta, 'mont', 500, k * (P ? 14 : 13), mw, false, 0.3);
      const yMeta = by, ySub = yMeta - (meta ? mp * 2.1 : 0), yW = ySub - (sub ? zp * 1.5 : 0);
      /* 字後面一塊紙色色塊（網版海報的標題欄） */
      ctx.font = fnt('mont', 900, wp); const ww = ctx.measureText(word).width + wp * 0.02 * word.length;
      ctx.font = fnt('sans', 900, zp); const sw = ctx.measureText(sub).width;
      const bw = Math.max(ww, sw) + k * 50, bh = yMeta - yW + wp * 0.95 + k * 28, bx = al === 'center' ? x - bw / 2 : al === 'right' ? x - bw + k * 25 : x - k * 25, byy = yW - wp * 0.82 - k * 14;
      ctx.fillStyle = rgba(paper, 0.92); ctx.fillRect(bx, byy, bw, bh);
      ctx.strokeStyle = ink; ctx.lineWidth = Math.max(1, u * 1.2); ctx.strokeRect(bx + k * 6, byy + k * 6, bw - k * 12, bh - k * 12);
      ctx.textBaseline = 'alphabetic';
      if (word) { ctx.font = fnt('mont', 900, wp); ctx.fillStyle = acc; tr(ctx, word, x + u * 3, yW + u * 3, wp * 0.02, al); ctx.fillStyle = ink; tr(ctx, word, x, yW, wp * 0.02, al); }
      if (sub) { ctx.font = fnt('sans', 900, zp); ctx.fillStyle = ink; tr(ctx, sub, x, ySub, zp * 0.08, al); }
      if (meta) { ctx.font = fnt('mont', 500, mp); ctx.fillStyle = rgba(ink, 0.75); tr(ctx, meta, x, yMeta, mp * 0.3, al); }
    });
    return st;
  },
};

/* 11. 漫畫分格：白紙、黑框斜切分格（全景、特寫、集中線），直排旁白框；黑白網點或彩色 */
D.manga = {
  fonts: I => [['serif', 900, 0, I.zh + '「」'], ['serif', 700, 0, I.title + '「」'], ['brush', 400, 0, 'ドキッ'], ['mont', 800, 1, (I.given + ' No. ' + I.id).toUpperCase()]],
  steps: g => {
    const { W, H, P, u, X } = g, mono = g.V === 'mono';
    const paper = '#fbfaf6', S = pics(g), gut = u * 16, lw = Math.max(2, u * 4.2);
    let A, B, C;
    if (P) {
      const t = g.home ? H * 0.045 : H * 0.3, b = H * 0.86, x0 = W * 0.045, x1 = W * 0.955, mid = t + (b - t) * 0.46, sl = H * 0.02;
      A = [[x0, t], [x1, t], [x1, mid - sl - gut / 2], [x0, mid + sl - gut / 2]];
      const cx = W * 0.5;
      B = [[x0, mid + sl + gut / 2], [cx + W * 0.04 - gut / 2, mid + gut / 2 + sl * 0.2], [cx - W * 0.03 - gut / 2, b], [x0, b]];
      C = [[cx + W * 0.04 + gut / 2, mid + gut / 2 + sl * 0.1], [x1, mid - sl + gut / 2], [x1, b], [cx - W * 0.03 + gut / 2, b]];
    } else {
      const x0 = W * 0.105, x1 = W * 0.975, t = H * 0.045, b = H * 0.9, vx = x0 + (x1 - x0) * 0.6, sl = W * 0.025, my = t + (b - t) * 0.5;
      A = [[x0, t], [vx + sl - gut / 2, t], [vx - sl - gut / 2, b], [x0, b]];
      B = [[vx + sl + gut / 2, t], [x1, t], [x1, my - H * 0.03 - gut / 2], [vx + gut / 2 + sl * 0.05, my + H * 0.03 - gut / 2]];
      C = [[vx + gut / 2 + sl * 0.0, my + H * 0.03 + gut / 2], [x1, my - H * 0.03 + gut / 2], [x1, b], [vx - sl + gut / 2, b]];
      if (!g.L) [A, B, C].forEach(p => p.forEach(q => { q[0] = W - q[0]; }));
    }
    const st = [];
    st.push(() => {
      const { ctx } = g;
      ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
      grain(g, 0.06, 'multiply', 1);
      [[A, S[0]], [B, S[1]], [C, S[2]]].forEach(([p, s]) => shot(g, p, s));
      if (mono) {
        ctx.save(); ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080';
        [A, B, C].forEach(p => { ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill(); });
        ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(0,0,0,' + 0.35 * g.ov + ')'; ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    });
    const path = (ctx, p) => { ctx.beginPath(); p.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };
    if (g.dn) st.push(() => {
      const { ctx, r } = g;
      /* C 格：集中線（中間留白，越外面越密） */
      const xs = C.map(q => q[0]), ys = C.map(q => q[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, R1 = Math.hypot(Math.max(...xs) - cx, Math.max(...ys) - cy);
      ctx.save(); path(ctx, C); ctx.clip(); ctx.fillStyle = mono ? '#111' : 'rgba(255,255,255,0.85)';
      for (let i = 0; i < g.N(150); i++) { const a = r() * Math.PI * 2, r0 = R1 * (0.42 + r() * 0.22), w0 = u * (1 + r() * 2.6) * (P ? 1.2 : 1); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a + w0 / R1) * R1 * 1.1, cy + Math.sin(a + w0 / R1) * R1 * 1.1); ctx.lineTo(cx + Math.cos(a - w0 / R1) * R1 * 1.1, cy + Math.sin(a - w0 / R1) * R1 * 1.1); ctx.fill(); }
      ctx.restore();
      /* B 格：角落網點漸層 */
      ctx.save(); path(ctx, B); ctx.clip(); ctx.fillStyle = mono ? 'rgba(0,0,0,0.5)' : rgba(g.I.c1, 0.55);
      const bx = Math.max(...B.map(q => q[0])), by = Math.min(...B.map(q => q[1])), bw = Math.max(...B.map(q => q[0])) - Math.min(...B.map(q => q[0])), sp = u * 8;
      for (let y = 0; y < bw * 0.5; y += sp) for (let x = 0; x < bw * 0.5; x += sp) { const t = 1 - Math.hypot(x, y) / (bw * 0.5); if (t <= 0) continue; ctx.beginPath(); ctx.arc((g.L || P ? bx - x : Math.min(...B.map(q => q[0])) + x), by + y, sp * 0.42 * t, 0, 7); ctx.fill(); }
      ctx.restore();
    });
    st.push(() => {
      const { ctx } = g;
      ctx.strokeStyle = '#111'; ctx.lineWidth = lw; ctx.lineJoin = 'miter';
      [A, B, C].forEach(p => { path(ctx, p); ctx.stroke(); });
    });
    if (!g.T) return st;
    st.push(() => {
      const { ctx, k } = g, zh = g.I.zh, n = [...zh].length;
      /* 直排旁白框：A 格靠文字那側的上角 */
      if (n && !g.home) {
        const px = k * (P ? 46 : 44), t = g.I.title ? '「' + g.I.title + '」' : '';
        ctx.font = fnt('serif', 900, px); const nh = vlen(ctx, zh, px, 1.05);
        let p2 = px * 0.42; ctx.font = fnt('serif', 700, p2); while (t && vlen(ctx, t, p2, 1.05) > nh * 1.15 && p2 > px * 0.2) { p2 *= 0.93; ctx.font = fnt('serif', 700, p2); }
        const bw = px * 1.5 + (t ? p2 * 1.6 : 0), bh = Math.max(nh, t ? vlen(ctx, t, p2, 1.05) : 0) + px * 0.9;
        const ax = P ? A[1][0] - bw - W * 0.03 : g.L ? A[1][0] - bw - W * 0.035 : A[1][0] + W * 0.035, ay = A[0][1] + (P ? H * 0.02 : H * 0.04);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(ax, ay, bw, bh); ctx.strokeStyle = '#111'; ctx.lineWidth = lw * 0.7; ctx.strokeRect(ax, ay, bw, bh);
        ctx.fillStyle = '#111'; ctx.font = fnt('serif', 900, px); vert(ctx, zh, ax + bw - px * 0.78, ay + px * 0.45, px, 1.05);
        if (t) { ctx.font = fnt('serif', 700, p2); vert(ctx, t, ax + p2 * 1.0, ay + px * 0.45, p2, 1.05); }
      }
      /* 擬聲字（毛筆）：C 格裡 */
      if (g.dn) {
        const xs = C.map(q => q[0]), ys = C.map(q => q[1]), sx = Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * (g.L || P ? 0.72 : 0.28), sy = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * 0.3;
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(0.12); ctx.font = fnt('brush', 400, k * (P ? 70 : 74)); ctx.lineJoin = 'round'; ctx.textAlign = 'center';
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = k * 12; ctx.strokeText('ドキッ', 0, 0); ctx.fillStyle = mono ? '#111' : mix(g.I.c1, '#111111', 0.25); ctx.fillText('ドキッ', 0, 0); ctx.restore();
      }
      /* 頁腳：號數 */
      const fy = P ? H * 0.885 : H * 0.935, mp = k * (P ? 15 : 14), foot = ((g.I.given || '') + '  —  No. ' + g.I.id).toUpperCase();
      ctx.font = fnt('mont', 800, mp, true); ctx.fillStyle = '#222'; ctx.textBaseline = 'alphabetic';
      if (!g.home) tr(ctx, foot, P ? W / 2 : g.L ? W * 0.975 : W * 0.025, fy, mp * 0.2, P ? 'center' : g.L ? 'right' : 'left');
      if (g.home) tiny(g, '#222');
    });
    return st;
  },
};

/* 12. 月曆：滿版卡面＋毛玻璃月曆卡（本月，今天圈起來） */
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
D.cal = {
  fonts: I => [['play', 900, 0, '0123456789'], ['corm', 600, 1, MON.join('') + '0123456789'], ['mont', 500, 0, 'SMTWFTHUEDRIAO0123456789'], ['mont', 800, 0, '0123456789'], ['serif', 500, 0, I.zh + I.title + '·']],
  steps: g => {
    const { W, H, P, u, X } = g, dark = g.V === 'dark';
    const now = new Date(), y = now.getFullYear(), mo = now.getMonth(), today = now.getDate(), first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
    const ink = dark ? '#f4f2ee' : '#1b1a1f', acc = g.I.c1;
    let cx, cy, cw, ch;
    if (P) { cw = W * 0.86; ch = H * 0.29; cx = (W - cw) / 2; cy = H * 0.835 - ch; }
    else { cw = Math.min(W * 0.24, H * 0.44); ch = cw * 1.08; cx = X(W * 0.955) - (g.L ? cw : 0); cy = H * 0.885 - ch; }
    const st = [];
    st.push(() => { bleed(g); scrim(g, '#000', 0.18); });
    st.push(() => {
      const { ctx, k } = g, R = u * 26;
      /* 毛玻璃：同一張圖的模糊版，裁成卡片形狀 */
      ctx.save(); rr(ctx, cx, cy, cw, ch, R); ctx.clip();
      ctx.save(); ctx.filter = 'none'; blurArt(g, 0, 0, W, H, 0.82 + g.bl * 0.15); ctx.restore();
      ctx.fillStyle = dark ? 'rgba(14,14,22,' + 0.5 * g.ov + ')' : 'rgba(255,255,255,' + 0.55 * g.ov + ')'; ctx.fillRect(cx, cy, cw, ch);
      grain(g, 0.05, 'overlay', 1);
      ctx.restore();
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = u * 30; rr(ctx, cx, cy, cw, ch, R); ctx.strokeStyle = 'rgba(255,255,255,' + (dark ? 0.18 : 0.6) + ')'; ctx.lineWidth = Math.max(1, u * 1.2); ctx.stroke(); ctx.restore();
      const pad = cw * 0.075, K = cw / 380;
      /* 月份：大數字＋英文月名 */
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      const big = (P ? 44 : 64) * K * g.ts;
      ctx.font = fnt('play', 900, big); ctx.fillStyle = ink; const mw = ctx.measureText(String(mo + 1).padStart(2, '0')).width;
      const ty = cy + pad + big * 0.78; ctx.fillText(String(mo + 1).padStart(2, '0'), cx + pad, ty);
      ctx.font = fnt('corm', 600, big * 0.36, true); ctx.fillStyle = rgba(ink, 0.9); ctx.fillText(MON[mo], cx + pad + mw + big * 0.16, ty - big * 0.32);
      ctx.font = fnt('mont', 500, big * 0.17); ctx.fillStyle = rgba(ink, 0.6); tr(ctx, String(y), cx + pad + mw + big * 0.17, ty, big * 0.05, 'left');
      if (g.dn) { ctx.fillStyle = acc; ctx.fillRect(cx + pad, ty + big * 0.2, big * 0.5, Math.max(1, u * 2)); }
      /* 日期格 */
      const gy = ty + big * (P ? 0.5 : 0.62), cols = 7, gw = (cw - pad * 2) / cols, rows = Math.ceil((first + days) / 7), foot = (g.T && (g.I.zh || g.I.title)) ? K * 26 : 0, gh = (cy + ch - pad - foot - gy) / (rows + 0.9), fs = Math.min(gw, gh) * 0.42;
      ctx.textAlign = 'center';
      ctx.font = fnt('mont', 500, fs * 0.72); ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach((d, i) => { ctx.fillStyle = rgba(i === 0 ? mix(acc, ink, 0.3) : ink, 0.55); ctx.fillText(d, cx + pad + gw * (i + 0.5), gy + gh * 0.55); });
      for (let d = 1; d <= days; d++) {
        const i = first + d - 1, c = i % 7, r0 = Math.floor(i / 7), x = cx + pad + gw * (c + 0.5), yy = gy + gh * (r0 + 1.45);
        if (d === today) { ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(x, yy - fs * 0.36, Math.min(gw, gh) * 0.42, 0, 7); ctx.fill(); }
        ctx.font = fnt('mont', d === today ? 800 : 500, fs); ctx.fillStyle = d === today ? (lum(acc) > 0.62 ? '#1b1a1f' : '#ffffff') : rgba(c === 0 ? mix(acc, ink, 0.35) : ink, c === 0 || c === 6 ? 0.7 : 0.92);
        ctx.fillText(String(d), x, yy);
      }
      if (foot) { ctx.font = fnt('serif', 500, K * 15); ctx.fillStyle = rgba(ink, 0.7); ctx.textAlign = 'left'; const s = [g.I.zh, g.I.title].filter(Boolean).join(' · '); const p = fit(ctx, s, 'serif', 500, K * 15, cw - pad * 2); ctx.font = fnt('serif', 500, p); ctx.fillText(s, cx + pad, cy + ch - pad * 0.8); }
      void k;
    });
    st.push(() => grain(g, 0.06, 'overlay', 1));
    return st;
  },
};
