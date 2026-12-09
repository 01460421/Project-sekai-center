/* ---------- 「我的推角」分享圖：Canvas 自繪 1080×1350（js/oshi.js 按「存成分享圖」才載） ----------
   圖：主推的立繪（素材站 character_select，跟推角頁頂部同一張；要帶 CORS 才能匯出，抓不到就用站上的 Q 版 /img/gx/sd_*.webp），
   其他推角用站上的 Q 版。每位一列：生日倒數、持有率、最近的卡池／活動倒數。底色照主推代表色，字一律深色或白色、挑對比高的。
   不用遊戲 UI 素材，框、條、字全部自己畫。輸出 PNG Blob。 */
const W = 1080, H = 1350;
function img(url, cors) {
  return new Promise(res => {
    const im = new Image(); let done = false;
    const end = v => { if (!done) { done = true; res(v); } };
    if (cors) im.crossOrigin = 'anonymous';
    im.referrerPolicy = 'no-referrer'; im.decoding = 'async';
    im.onload = () => end(im); im.onerror = () => end(null);
    setTimeout(() => end(null), 7000);
    im.src = url;
  });
}
const rgb = h => { const x = parseInt(String(h).replace('#', ''), 16); return [x >> 16 & 255, x >> 8 & 255, x & 255]; };
const lum = a => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const mix = (a, b, t) => 'rgb(' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t)).join(',') + ')';
// 代表色太淺時當線條／進度條用要壓深一點，對白底至少 3:1
function deep(hex) {
  const c = rgb(hex);
  for (let t = 0; t <= 1; t += 0.04) { const m = c.map(v => v * (1 - t)); if ((1.05) / (lum(m) + 0.05) >= 3) return 'rgb(' + m.map(Math.round).join(',') + ')'; }
  return '#333';
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function fit(g, t, max) {   // 太長就截斷加刪節號
  t = String(t || ''); if (g.measureText(t).width <= max) return t;
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1);
  return t + '…';
}
function cover(g, im, x, y, w, h, fy) {   // object-fit:cover，fy＝垂直對齊（0 頂、0.5 中）
  const s = Math.max(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s;
  g.drawImage(im, x + (w - iw) / 2, y + (h - ih) * (fy == null ? 0.5 : fy), iw, ih);
}
function contain(g, im, x, y, w, h) { const s = Math.min(w / im.width, h / im.height), iw = im.width * s, ih = im.height * s; g.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }

export async function make(o) {
  const rs = o.rs || [], tr = o.tr || (x => x), F = o.F || ((t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[i]));
  if (!rs.length) throw new Error('no oshi');
  const P = rs[0], c0 = P.color || '#33ccbb';
  const font = (() => { try { return getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch (e) { return 'sans-serif'; } })();
  const f = (w, s) => w + ' ' + s + 'px ' + font;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  try { if (document.fonts && document.fonts.ready) await document.fonts.ready; } catch (e) {}
  const [art, ...sds] = await Promise.all([img(o.asset + '/character/character_select/chr_tl_' + P.id + '.webp', true)].concat(rs.map(r => img('/img/gx/sd_' + r.id + '.webp', false))));

  // 底：主推代表色往白混的淺底＋右上大圓
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, mix(c0, '#ffffff', 0.55)); bg.addColorStop(0.5, mix(c0, '#ffffff', 0.82)); bg.addColorStop(1, '#f6f7fb');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = mix(c0, '#ffffff', 0.3); g.globalAlpha = 0.35; g.beginPath(); g.arc(W - 120, 150, 330, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;

  // 標題
  g.fillStyle = '#16181d'; g.textBaseline = 'alphabetic';
  g.font = f(900, 64); g.fillText(tr('我的推角'), 64, 120);
  const d = new Date(); g.font = f(700, 28); g.fillStyle = '#3d4252';
  g.fillText(d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'), 64, 166);

  // 主推：左邊立繪框、右邊名字＋生日
  const hx = 64, hy = 210, hw = 360, hh = 440;
  g.save(); rr(g, hx, hy, hw, hh, 32); g.fillStyle = mix(c0, '#ffffff', 0.45); g.fill(); g.clip();
  if (art) cover(g, art, hx, hy, hw, hh, 0.08); else if (sds[0]) contain(g, sds[0], hx + 30, hy + 60, hw - 60, hh - 120);
  g.restore();
  g.lineWidth = 6; g.strokeStyle = deep(c0); rr(g, hx, hy, hw, hh, 32); g.stroke();
  const tx = hx + hw + 48, tw = W - tx - 64;
  g.fillStyle = deep(c0); rr(g, tx, hy + 8, 150, 46, 23); g.fill();
  g.fillStyle = '#ffffff'; g.font = f(800, 26); g.textAlign = 'center'; g.fillText(tr('主推'), tx + 75, hy + 41); g.textAlign = 'left';
  g.fillStyle = '#16181d'; g.font = f(900, P.name.length > 6 ? 58 : 72); g.fillText(fit(g, P.name, tw), tx, hy + 140);
  g.fillStyle = '#3d4252'; g.font = f(700, 30); g.fillText(fit(g, o.unitName ? o.unitName(P.unit) : '', tw), tx, hy + 190);
  if (P.b) {
    g.fillStyle = '#ffffff'; rr(g, tx, hy + 240, tw, 170, 28); g.fill();
    g.fillStyle = '#3d4252'; g.font = f(700, 28); g.fillText(F('生日 {0}/{1}', P.b.m, P.b.d), tx + 32, hy + 292);
    g.fillStyle = '#16181d'; g.font = f(900, 60); g.fillText(fit(g, P.b.today ? tr('今天生日！') : F('還有 {0} 天', P.b.days), tw - 64), tx + 32, hy + 374);
  }

  // 每位推角一列
  const top = 700, rowH = rs.length > 3 ? 108 : 140, gap = 14, maxN = Math.min(rs.length, 5);
  for (let i = 0; i < maxN; i++) {
    const r = rs[i], y = top + i * (rowH + gap), x = 64, w = W - 128, c = r.color || '#888';
    g.fillStyle = '#ffffff'; rr(g, x, y, w, rowH, 26); g.fill();
    g.fillStyle = deep(c); rr(g, x, y, 12, rowH, 6); g.fill();
    const av = rowH - 28;
    g.fillStyle = mix(c, '#ffffff', 0.7); g.beginPath(); g.arc(x + 40 + av / 2, y + rowH / 2, av / 2, 0, Math.PI * 2); g.fill();
    if (sds[i]) contain(g, sds[i], x + 40, y + 14, av, av);
    const nx = x + 64 + av, colW = 300;
    g.fillStyle = '#16181d'; g.font = f(900, 34); g.fillText(fit(g, r.short || r.name, colW - 20), nx, y + rowH / 2 - (rowH > 120 ? 8 : 4));
    g.fillStyle = '#3d4252'; g.font = f(700, 24);
    g.fillText(fit(g, r.b ? (r.b.today ? tr('今天生日！') : F('生日還有 {0} 天', r.b.days)) : '', colW - 20), nx, y + rowH / 2 + 30);
    // 持有率
    const px = nx + colW, pw = 190;
    if (r.n) {
      g.fillStyle = '#3d4252'; g.font = f(700, 22); g.fillText(tr('持有'), px, y + rowH / 2 - 14);
      g.fillStyle = '#e6e8ef'; rr(g, px, y + rowH / 2, pw, 14, 7); g.fill();
      if (r.has > 0) { g.fillStyle = deep(c); rr(g, px, y + rowH / 2, Math.max(14, pw * r.has / r.n), 14, 7); g.fill(); }
      g.fillStyle = '#16181d'; g.font = f(800, 24); g.fillText(r.has >= 0 ? r.has + '/' + r.n : F('共 {0} 張', r.n), px, y + rowH / 2 + 46);
    }
    // 最近的卡池／活動
    const qx = px + pw + 36, qw = x + w - qx - 28;
    if (r.next) {
      g.fillStyle = '#3d4252'; g.font = f(700, 22); g.fillText(fit(g, r.next.tag, qw), qx, y + rowH / 2 - 14);
      g.fillStyle = '#16181d'; g.font = f(800, 26); g.fillText(fit(g, r.next.cd, qw), qx, y + rowH / 2 + 22);
      if (rowH > 120) { g.fillStyle = '#3d4252'; g.font = f(600, 20); g.fillText(fit(g, r.next.n, qw), qx, y + rowH / 2 + 52); }
    }
  }

  // 頁尾：站名
  g.fillStyle = '#3d4252'; g.font = f(700, 24); g.textAlign = 'right';
  g.fillText('project-sekai-center.com', W - 64, H - 48); g.textAlign = 'left';
  g.fillStyle = deep(c0); rr(g, 64, H - 70, 64, 10, 5); g.fill();

  return await new Promise((res, rej) => {
    try { cv.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); }
    catch (e) {   // 立繪沒帶到 CORS 把畫布弄髒了：退回不用立繪再畫一次
      if (art) make(Object.assign({}, o, { asset: 'data:' })).then(res, rej); else rej(e);
    }
  });
}
