/* ---------- QR 碼產生器（分享播放清單用；按了「顯示 QR 碼」才載） ----------
   qr(文字) → 二維陣列（true＝黑）；太長放不下回 null。UTF-8 位元組模式、容錯 L，版本 1～40 自動選。純函式，不碰畫面。
   qrSvg(文字, 說明) → <svg> 元素：白底黑格、四周留 4 格空白，掃描器才認得到。 */
/* 容錯 L 的規格表：每塊的容錯碼數、塊數（版本 1～40） */
const EC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
const BL = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25];
/* 扣掉定位圖案後可以放資料的格數 */
const raw = v => { let r = (16 * v + 128) * v + 64; if (v > 1) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v > 6) r -= 36; } return r; };
const cap = v => (raw(v) >> 3) - EC[v - 1] * BL[v - 1];
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function gen(n) { const g = new Array(n).fill(0); g[n - 1] = 1; let r = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { g[j] = mul(g[j], r); if (j + 1 < n) g[j] ^= g[j + 1]; } r = mul(r, 2); } return g; }
function rem(d, g) { const r = new Array(g.length).fill(0); d.forEach(b => { const f = b ^ r.shift(); r.push(0); g.forEach((c, i) => { r[i] ^= mul(c, f); }); }); return r; }
function codewords(bytes, v) {
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); }, max = cap(v) * 8;
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8)); put(0, Math.min(4, max - bits.length)); put(0, (8 - bits.length % 8) % 8);
  for (let p = 0xec; bits.length < max; p ^= 0xfd) put(p, 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const nb = BL[v - 1], ne = EC[v - 1], all = raw(v) >> 3, short = nb - all % nb, len = Math.floor(all / nb), g = gen(ne), blocks = [], ecs = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + len - ne + (i < short ? 0 : 1)); k += d.length; blocks.push(d); ecs.push(rem(d, g)); }
  const out = []; for (let i = 0; i <= len - ne; i++) blocks.forEach(b => { if (i < b.length) out.push(b[i]); }); for (let i = 0; i < ne; i++) ecs.forEach(b => out.push(b[i]));
  return out;
}
const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
function build(bytes, v, mask) {
  const n = v * 4 + 17, M = [], F = []; for (let i = 0; i < n; i++) { M.push(new Array(n).fill(false)); F.push(new Array(n).fill(false)); }
  const set = (x, y, d) => { M[y][x] = !!d; F[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const find = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4); } };
  find(3, 3); find(n - 4, 3); find(3, n - 4);
  if (v > 1) {
    const k = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((n - 13) / (k * 2 - 2)) * 2, at = [6]; for (let p = n - 7; at.length < k; p -= step) at.splice(1, 0, p);
    at.forEach((ax, i) => at.forEach((ay, j) => { if ((i === 0 && j === 0) || (i === 0 && j === k - 1) || (i === k - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  /* 格式：容錯 L 是 01 */
  let f = (1 << 3) | mask, r = f; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); f = ((f << 10) | r) ^ 0x5412; const bit = (x, i) => (x >>> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(f, i)); set(8, 7, bit(f, 6)); set(8, 8, bit(f, 7)); set(7, 8, bit(f, 8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(f, i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(f, i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(f, i)); set(8, n - 8, 1);
  if (v > 6) { let q = v; for (let i = 0; i < 12; i++) q = (q << 1) ^ ((q >>> 11) * 0x1f25); const w = (v << 12) | q; for (let i = 0; i < 18; i++) { const a = n - 11 + i % 3, b = Math.floor(i / 3); set(a, b, bit(w, i)); set(b, a, bit(w, i)); } }
  const cw = codewords(bytes, v); let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) { const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert; if (!F[y][x]) { let d = i < cw.length * 8 && ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; if (MASK[mask](x, y) === 0) d = !d; M[y][x] = d; } } }
  return M;
}
function score(M) {
  const n = M.length; let s = 0, dark = 0;
  const line = get => { let run = 0, last = null, h = ''; for (let i = 0; i < n; i++) { const c = get(i); h += c ? '1' : '0'; if (c === last) { run++; if (run === 5) s += 3; else if (run > 5) s++; } else { run = 1; last = c; } } for (let i = h.indexOf('1011101'); i >= 0; i = h.indexOf('1011101', i + 1)) if (h.slice(Math.max(0, i - 4), i) === '0000' || h.slice(i + 7, i + 11) === '0000') s += 40; };
  for (let y = 0; y < n; y++) { line(i => M[y][i]); line(i => M[i][y]); for (let x = 0; x < n; x++) { if (M[y][x]) dark++; if (x < n - 1 && y < n - 1 && M[y][x] === M[y][x + 1] && M[y][x] === M[y + 1][x] && M[y][x] === M[y + 1][x + 1]) s += 3; } }
  return s + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
}
export function qr(text, maxVer) {
  const bytes = Array.from(new TextEncoder().encode(String(text))); let v = 1; const top = maxVer || 40; while (v <= top && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > cap(v) * 8) v++; if (v > top) return null;
  let best = null, bs = Infinity; for (let m = 0; m < 8; m++) { const M = build(bytes, v, m), s = score(M); if (s < bs) { bs = s; best = M; } } return best;
}
export function qrSvg(text, label, maxVer) {
  const M = qr(text, maxVer); if (!M) return null; const n = M.length + 8, NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'), b = document.createElementNS(NS, 'rect'); let d = '';
  M.forEach((r, y) => { for (let x = 0; x < r.length; x++) if (r[x]) { let k = 1; while (r[x + k]) k++; d += 'M' + (x + 4) + ' ' + (y + 4) + 'h' + k + 'v1h-' + k + 'z'; x += k; } });
  s.setAttribute('viewBox', '0 0 ' + n + ' ' + n); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label || ''); s.setAttribute('shape-rendering', 'crispEdges'); b.setAttribute('width', n); b.setAttribute('height', n); b.setAttribute('fill', '#fff'); p.setAttribute('d', d); p.setAttribute('fill', '#000'); s.appendChild(b); s.appendChild(p); return s;
}
