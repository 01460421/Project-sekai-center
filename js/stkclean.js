/* ---------- 貼圖製作器：「去掉原本的字」（page=stickers，按了才載） ----------
   官方貼圖的字是畫死在圖上的：粗體彩色字＋一圈粗白邊，常在上下或旁邊一條，有時壓在角色身上。
   這裡用顏色分類＋連通塊找出「被外圍白邊包住、幾乎沒有深色線」的那些塊當成字（角色有深色線稿、字沒有），
   字底下是透明背景就挖成透明，壓在角色上就用周圍顏色推拉補洞（inpaint）。寧可留一點字，也不要挖到角色。
   296×256 的貼圖大約 100–300 ms。全部在瀏覽器裡做，圖不會上傳。
   另有手動筆刷（擦除＝挖成透明、修補＝用周圍顏色補）、復原、還原原圖。 */
const P = { wMin: 218, wSpread: 16, kL: 72, owFrac: 0.85, kFrac: 0.03 };

// 分類：0 透明、1 白、2 深色線、3 其他顏色
function classify(d, w, h) {
  const N = w * h, c = new Uint8Array(N);
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    const a = d[j + 3]; if (a < 128) { c[i] = 0; continue; }
    const r = d[j], g = d[j + 1], b = d[j + 2], mn = Math.min(r, g, b), mx = Math.max(r, g, b);
    if (mn >= P.wMin && mx - mn <= P.wSpread) c[i] = 1;
    else if (0.299 * r + 0.587 * g + 0.114 * b < P.kL) c[i] = 2;
    else c[i] = 3;
  }
  return c;
}

// 連通塊（4 連通）
function label(w, h, pred) {
  const N = w * h, lab = new Int32Array(N).fill(-1), st = new Int32Array(N); let n = 0;
  for (let s = 0; s < N; s++) {
    if (lab[s] >= 0 || !pred(s)) continue;
    let sp = 0; st[sp++] = s; lab[s] = n;
    while (sp) {
      const i = st[--sp], x = i % w;
      if (x > 0 && lab[i - 1] < 0 && pred(i - 1)) { lab[i - 1] = n; st[sp++] = i - 1; }
      if (x < w - 1 && lab[i + 1] < 0 && pred(i + 1)) { lab[i + 1] = n; st[sp++] = i + 1; }
      if (i >= w && lab[i - w] < 0 && pred(i - w)) { lab[i - w] = n; st[sp++] = i - w; }
      if (i < N - w && lab[i + w] < 0 && pred(i + w)) { lab[i + w] = n; st[sp++] = i + w; }
    }
    n++;
  }
  return { lab, n };
}

// 歐氏距離轉換（Felzenszwalb）：回傳到 seed 的距離（不是平方）
function edt(w, h, seed) {
  const INF = 1e10, N = w * h, f = new Float64Array(N);
  for (let i = 0; i < N; i++) f[i] = seed(i) ? 0 : INF;
  const m = Math.max(w, h), z = new Float64Array(m + 1), v = new Int32Array(m), t = new Float64Array(m);
  // 一維平方距離轉換（Felzenszwalb）：f 的第 o 格起、每 st 格一個，共 n 格，原地改寫
  const pass = (o, st, n) => {
    for (let q = 0; q < n; q++) t[q] = f[o + q * st];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      while (true) { const p = v[k]; s = ((t[q] + q * q) - (t[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break; }
      if (k === 0 && s <= z[0]) { v[0] = q; z[0] = -INF; z[1] = INF; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; f[o + q * st] = (q - p) * (q - p) + t[p]; }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  for (let i = 0; i < N; i++) f[i] = Math.sqrt(f[i]);
  return f;
}

const median = a => { if (!a.length) return 0; a.sort((x, y) => x - y); return a[a.length >> 1]; };

function analyze(d, w, h) {
  const N = w * h, c = classify(d, w, h);
  const ow = new Uint8Array(N), q = new Int32Array(N); let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (c[i] === 0) { ow[i] = 2; q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], x = i % w;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w];
    for (const k of nb) if (k >= 0 && k < N && !ow[k] && c[k] === 1) { ow[k] = 1; q[qt++] = k; }
  }
  const { lab, n } = label(w, h, i => c[i] >= 2);
  const S = [];
  for (let k = 0; k < n; k++) S.push({ n: 0, k: 0, bo: 0, bi: 0, x0: w, y0: h, x1: 0, y1: 0, r: 0, g: 0, b: 0, txt: 0 });
  for (let i = 0; i < N; i++) {
    const L = lab[i]; if (L < 0) continue; const s = S[L], x = i % w, y = (i / w) | 0;
    s.n++; if (c[i] === 2) s.k++;
    if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y;
    if (c[i] === 3) { s.r += d[i * 4]; s.g += d[i * 4 + 1]; s.b += d[i * 4 + 2]; }
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const k of nb) { if (k < 0) { s.bo++; continue; } if (lab[k] === L) continue; if (ow[k]) s.bo++; else s.bi++; }
  }
  for (const s of S) { const m = Math.max(1, s.n - s.k); s.r /= m; s.g /= m; s.b /= m; }
  return { c, ow, lab, n, S };
}

// 找字：回傳 { G: 字的像素, A }
function detect(d, w, h) {
  const A = analyze(d, w, h), { c, lab, S } = A, N = w * h;
  const big = S.reduce((m, s) => Math.max(m, s.n), 0);
  // 第一輪：外圍白邊包住、幾乎沒有深色線
  S.forEach(s => { const fo = s.bo / (s.bo + s.bi); if (fo >= P.owFrac && s.k / s.n <= P.kFrac) s.txt = 1; });
  // 不是字的那些（角色）到每個像素的距離：離角色太近（只隔一條細白線）的小塊多半是頭髮反光，不算
  let keep = i => lab[i] >= 0 && !S[lab[i]].txt;
  let dC = edt(w, h, keep);
  const gap = new Float64Array(S.length).fill(1e9);
  for (let i = 0; i < N; i++) { const L = lab[i]; if (L >= 0 && S[L].txt && dC[i] < gap[L]) gap[L] = dC[i]; }
  S.forEach((s, L) => { if (s.txt && gap[L] < 3.5 && s.n < 400) s.txt = 0; });
  // 很小的塊（< 60 像素）要靠近大字（標點、濁點）才算：單獨的小點多半是腮紅、反光
  { const dBig = edt(w, h, i => lab[i] >= 0 && S[lab[i]].txt && S[lab[i]].n >= 200), nb = new Float64Array(S.length).fill(1e9);
    for (let i = 0; i < N; i++) { const L = lab[i]; if (L >= 0 && dBig[i] < nb[L]) nb[L] = dBig[i]; }
    S.forEach((s, L) => { if (s.txt && s.n < 60 && nb[L] > 28 && gap[L] < 12) s.txt = 0; }); }
  // 第二輪：被白色包住、沒有深色線、顏色跟已找到的字很像的塊（字壓在角色身上時，字的白邊被角色圍住）
  const T = S.filter(s => s.txt && s.n >= 60);
  if (T.length) {
    const d1 = edt(w, h, i => lab[i] >= 0 && S[lab[i]].txt === 1), near1 = new Float64Array(S.length).fill(1e9);
    for (let i = 0; i < N; i++) { const L = lab[i]; if (L >= 0 && d1[i] < near1[L]) near1[L] = d1[i]; }
    S.forEach((s, L) => {
      if (s.txt || s.k > 0 || s.n < 20 || near1[L] > 30) return;
      const near = T.some(t => Math.hypot(t.r - s.r, t.g - s.g, t.b - s.b) < 40);
      if (near && s.n < big) s.txt = 2;
    });
  }
  const G = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const L = lab[i]; if (L >= 0 && S[L].txt) G[i] = 1; }
  return { G, A };
}

// 去字：回傳新的 ImageData 資料（Uint8ClampedArray）與統計
function clean(d, w, h) {
  const N = w * h, { G, A } = detect(d, w, h), { c, ow, lab } = A;
  let gn = 0; for (let i = 0; i < N; i++) gn += G[i];
  if (!gn) return { out: null, gn: 0 };
  const isC = i => c[i] >= 2 && !G[i];                       // 留下的角色像素
  const dG = edt(w, h, i => G[i]), dC = edt(w, h, isC), dT = edt(w, h, i => d[i * 4 + 3] < 128);
  // 外框寬度：角色／字貼著外圍白邊的那圈，到透明處的距離
  const bc = [], bt = [];
  for (let i = 0; i < N; i++) {
    if (c[i] < 2) continue; const x = i % w;
    const adj = (x > 0 && ow[i - 1] === 1) || (x < w - 1 && ow[i + 1] === 1) || (i >= w && ow[i - w] === 1) || (i < N - w && ow[i + w] === 1);
    if (!adj || dT[i] > 30) continue; (G[i] ? bt : bc).push(dT[i]);
  }
  const Bc = Math.max(2, median(bc)) || 6, Bt = Math.max(2, median(bt)) || Bc;
  // 字的地盤：字本身＋離字比離角色近、在字的白邊範圍內的白色／半透明像素
  // 角色內部的白塊（不連到外框）：大半貼著字的，是字的白邊被圍起來了，也算字的地盤
  const wl = label(w, h, i => c[i] === 1 && !ow[i]), wG = new Float64Array(wl.n), wO = new Float64Array(wl.n);
  for (let i = 0; i < N; i++) {
    const L = wl.lab[i]; if (L < 0) continue; const x = i % w;
    for (const k of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) { if (k < 0 || k >= N || wl.lab[k] === L) continue; if (G[k]) wG[L]++; else wO[L]++; }
  }
  const tw = i => { const L = wl.lab[i]; return L >= 0 && wG[L] >= 0.4 * (wG[L] + wO[L]); };
  const terr = new Uint8Array(N), lim = Bt + 2.5;
  for (let i = 0; i < N; i++) {
    if (G[i]) { terr[i] = 1; continue; }
    if (c[i] >= 2) continue;
    if (c[i] === 1 && !ow[i]) { if (tw(i) || dG[i] <= 1.5) terr[i] = 1; continue; }           // 角色裡面的白（皮膚、襯衫）只有貼著字才動
    if (d[i * 4 + 3] === 0) continue;
    if (dG[i] <= lim && dG[i] < dC[i]) terr[i] = 1;
  }
  // 地盤裡的像素往 16 個方向看：碰到角色的方向越多，越像是「字擋住了角色」（要補畫），否則是背景（挖成透明）
  const hard = i => !terr[i] && d[i * 4 + 3] >= 128 && !(c[i] === 1 && ow[i]);   // 角色（含內部白色）
  const hardA = new Uint8Array(N); for (let i = 0; i < N; i++) hardA[i] = hard(i) ? 1 : 0;
  // 角色被畫面邊緣切掉的地方：射線出界也算碰到角色
  const edge = [new Uint8Array(w), new Uint8Array(w), new Uint8Array(h), new Uint8Array(h)];
  for (let x = 0; x < w; x++) { edge[0][x] = hardA[x]; edge[1][x] = hardA[(h - 1) * w + x]; }
  for (let y = 0; y < h; y++) { edge[2][y] = hardA[y * w]; edge[3][y] = hardA[y * w + w - 1]; }
  const nearEdge = (arr, p) => { for (let k = Math.max(0, p - 6); k <= Math.min(arr.length - 1, p + 6); k++) if (arr[k]) return 1; return 0; };
  const score = new Uint8Array(N), DX = [], DY = [];
  for (let k = 0; k < 16; k++) { DX.push(Math.cos(k * Math.PI / 8)); DY.push(Math.sin(k * Math.PI / 8)); }
  const Rf = Math.max(w, h) * 0.35, R = Math.ceil(Rf), OX = new Int16Array(16 * R), OY = new Int16Array(16 * R);
  for (let di = 0; di < 16; di++) for (let t = 1; t < R; t++) { OX[di * R + t] = Math.round(DX[di] * t); OY[di * R + t] = Math.round(DY[di] * t); }
  // 每格先算好：1 碰到角色、2 停（透明處）、0 繼續
  const stp = new Uint8Array(N);
  for (let j = 0; j < N; j++) stp[j] = hardA[j] ? 1 : (!terr[j] && d[j * 4 + 3] < 128 ? 2 : 0);
  for (let i = 0; i < N; i++) {
    if (!terr[i]) continue; const x0 = i % w, y0 = (i / w) | 0; let hit = 0;
    for (let di = 0; di < 16; di++) {
      const b0 = di * R;
      for (let t = 1; t < Rf; t++) {
        const x = x0 + OX[b0 + t], y = y0 + OY[b0 + t];
        if (x < 0 || y < 0 || x >= w || y >= h) {
          const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y));
          if ((y < 0 && nearEdge(edge[0], cx)) || (y >= h && nearEdge(edge[1], cx)) || (x < 0 && nearEdge(edge[2], cy)) || (x >= w && nearEdge(edge[3], cy))) hit++;
          break;
        }
        const k = stp[y * w + x];
        if (k) { if (k === 1) hit++; break; }
      }
    }
    score[i] = hit;
  }
  // 字的白邊咬進角色輪廓的缺口（頭髮尖端被字蓋住）：輪廓做閉運算，缺口裡的補成角色的顏色
  const r = Math.max(4, Math.min(10, Bt * 0.7));
  const dCh = edt(w, h, i => hardA[i]), dil = new Uint8Array(N);
  for (let i = 0; i < N; i++) dil[i] = dCh[i] <= r ? 1 : 0;
  const dOut = edt(w, h, i => !dil[i]);
  let hole = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (terr[i] && ((score[i] >= 13 && (dCh[i] <= Bt * 2 || score[i] >= 15)) || (score[i] >= 11 && dCh[i] <= Bt * 1.2) || dOut[i] > r)) hole[i] = 1;
  // 補完的範圍：殘留的細白線、原本輪廓的淺色反鋸齒（夾在新舊之間）一起補；再做小開運算去掉細刺
  { const dH = edt(w, h, i => hole[i]), dNH = edt(w, h, i => !hardA[i]);
    for (let i = 0; i < N; i++) {
      if (hole[i] || dH[i] > 3 || c[i] === 2) continue; const j = i * 4;
      if (c[i] === 1 || (c[i] === 3 && 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2] > 195 && (!hardA[i] || (dNH[i] <= 2 && dH[i] <= 2))) || (c[i] === 3 && dCh[i] > 0)) hole[i] = 1;
    }
    const dd = edt(w, h, i => hardA[i] || hole[i]), dl = new Uint8Array(N);
    for (let i = 0; i < N; i++) dl[i] = dd[i] <= 3 ? 1 : 0;
    const de = edt(w, h, i => !dl[i]);
    for (let i = 0; i < N; i++) if (!hole[i] && !hardA[i] && de[i] > 3 && dH[i] <= 6 && (terr[i] || dd[i] <= 3)) hole[i] = 1;
    const filled0 = i => hardA[i] || hole[i];
    const e1 = edt(w, h, i => !filled0(i)), op = new Uint8Array(N);
    for (let i = 0; i < N; i++) op[i] = e1[i] > 2 ? 1 : 0;
    const o1 = edt(w, h, i => op[i]);
    for (let i = 0; i < N; i++) if (hole[i] && o1[i] > 2) hole[i] = 0; }
  // 夾在補畫範圍中間的淺色細線（舊輪廓的反鋸齒）：兩側都是要補的地方就一起補
  for (let pass = 0; pass < 2; pass++) {
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (hole[i] || (c[i] === 2 && !terr[i])) continue;
      const hz = (sx, sy) => { for (let t = 1; t <= 3; t++) { const xx = x + sx * t, yy = y + sy * t; if (xx < 0 || yy < 0 || xx >= w || yy >= h) return 0; if (hole[yy * w + xx]) return 1; } return 0; };
      if ((hz(1, 0) && hz(-1, 0)) || (hz(0, 1) && hz(0, -1)) || (hz(1, 1) && hz(-1, -1)) || (hz(1, -1) && hz(-1, 1))) add.push(i);
    }
    add.forEach(i => { hole[i] = 1; });
  }
  const out = new Uint8ClampedArray(d);
  const dTr = edt(w, h, i => terr[i] || hole[i]);
  inpaint(out, w, h, hole, i => hardA[i] && dTr[i] > 2.5 && c[i] === 3);
  // 新補出來、貼著外面的那一圈（離原本的角色有一段距離），畫回角色的深色線
  const filled = i => hardA[i] || hole[i], dX = edt(w, h, i => !filled(i));
  let lr = 0, lg = 0, lb = 0, ln = 0;
  for (let i = 0; i < N; i++) if (c[i] === 2 && !G[i] && dG[i] < Bt * 3) { lr += d[i * 4]; lg += d[i * 4 + 1]; lb += d[i * 4 + 2]; ln++; }
  if (ln) { lr /= ln; lg /= ln; lb /= ln; }
  const dF = edt(w, h, filled);
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    if (hole[i]) {
      if (ln && dCh[i] >= 2) { const t = Math.max(0, Math.min(1, 2.2 - dX[i])) * Math.min(1, (dCh[i] - 1) / 3); if (t > 0) { out[j] += (lr - out[j]) * t; out[j + 1] += (lg - out[j + 1]) * t; out[j + 2] += (lb - out[j + 2]) * t; } }
      out[j + 3] = 255; continue;
    }
    if (!terr[i]) continue;
    const a = Math.max(0, Math.min(1, Bc + 0.5 - dF[i]));
    out[j] = out[j + 1] = out[j + 2] = 255; out[j + 3] = Math.round(a * 255);
  }
  // 收尾：去字後留下、浮在旁邊的小碎塊（標點的白邊、半個點）整塊挖掉
  { const isl = label(w, h, i => out[i * 4 + 3] >= 128), sz = new Int32Array(isl.n), nt = new Int32Array(isl.n);
    for (let i = 0; i < N; i++) { const L = isl.lab[i]; if (L < 0) continue; sz[L]++; if (terr[i] || dG[i] <= lim) nt[L]++; }
    let big = 0; for (let k = 0; k < isl.n; k++) big = Math.max(big, sz[k]);
    for (let i = 0; i < N; i++) { const L = isl.lab[i]; if (L >= 0 && nt[L] && sz[L] < Math.max(150, big * 0.02)) out[i * 4 + 3] = 0; }
    // 半透明的邊（< 128）跟著被挖掉的碎塊：旁邊沒有不透明像素就清掉
    const dO = edt(w, h, i => out[i * 4 + 3] >= 128);
    for (let i = 0; i < N; i++) if (out[i * 4 + 3] && out[i * 4 + 3] < 128 && dO[i] > 1.5) out[i * 4 + 3] = 0; }
  return { out, gn, Bc, Bt, terr, inside: hole, G };
}

// 推拉補洞（premultiplied）：hole=1 的像素用周圍平滑內插
function inpaint(d, w, h, hole, src) {
  let any = 0; for (let i = 0; i < hole.length; i++) if (hole[i]) { any = 1; break; } if (!any) return;
  const lv = [];
  let W = w, H = h, cur = new Float32Array(w * h * 5);
  for (let i = 0; i < w * h; i++) { if (hole[i] || (src && !src(i))) continue; const a = d[i * 4 + 3] / 255; cur[i * 5] = d[i * 4] * a; cur[i * 5 + 1] = d[i * 4 + 1] * a; cur[i * 5 + 2] = d[i * 4 + 2] * a; cur[i * 5 + 3] = a; cur[i * 5 + 4] = 1; }
  lv.push([cur, W, H]);
  while (W > 1 || H > 1) {
    const nw = Math.max(1, (W + 1) >> 1), nh = Math.max(1, (H + 1) >> 1), nx = new Float32Array(nw * nh * 5);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 5, t = ((y >> 1) * nw + (x >> 1)) * 5, wt = cur[s + 4]; for (let k = 0; k < 4; k++) nx[t + k] += cur[s + k] * wt; nx[t + 4] += wt; }
    for (let i = 0; i < nw * nh; i++) { const t = i * 5, wt = nx[t + 4]; if (wt > 0) { for (let k = 0; k < 4; k++) nx[t + k] /= wt; nx[t + 4] = Math.min(1, wt); } }
    cur = nx; W = nw; H = nh; lv.push([cur, W, H]);
  }
  for (let l = lv.length - 2; l >= 0; l--) {
    const [a, aw, ah] = lv[l], [b, bw, bh] = lv[l + 1];
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
      const s = (y * aw + x) * 5, wt = a[s + 4]; if (wt >= 1) continue;
      // 雙線性取上一層
      const fx = Math.min(bw - 1, Math.max(0, (x - 0.5) / 2)), fy = Math.min(bh - 1, Math.max(0, (y - 0.5) / 2));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), ax = fx - x0, ay = fy - y0;
      for (let k = 0; k < 4; k++) {
        const v = (b[(y0 * bw + x0) * 5 + k] * (1 - ax) + b[(y0 * bw + x1) * 5 + k] * ax) * (1 - ay) + (b[(y1 * bw + x0) * 5 + k] * (1 - ax) + b[(y1 * bw + x1) * 5 + k] * ax) * ay;
        a[s + k] = a[s + k] * wt + v * (1 - wt);
      }
      a[s + 4] = 1;
    }
  }
  const f = lv[0][0];
  for (let i = 0; i < w * h; i++) {
    if (!hole[i]) continue; const al = f[i * 5 + 3];
    d[i * 4 + 3] = Math.round(al * 255);
    if (al > 0.001) { d[i * 4] = f[i * 5] / al; d[i * 4 + 1] = f[i * 5 + 1] / al; d[i * 4 + 2] = f[i * 5 + 2] / al; }
  }
}

/* ---------- 畫面這一側：js/app.js 的 onStkCl 點了才載這支，run(app, 動作, 值) ----------
   app._stkW：正在編輯的底圖（canvas，跟預覽同尺寸）；stkDraw 有它就畫它，沒有就畫原圖 app._stkImg。
   app._stkHist：復原用的 ImageData 堆疊。狀態放 app.state.stkCl（busy、tools、mode、size、n）。 */
const set = (app, p) => app.setState({ stkCl: Object.assign({}, app.state.stkCl, p) });
function work(app) {
  if (app._stkW) return app._stkW;
  const im = app._stkImg; if (!im) return null;
  const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, k = Math.min(1, 800 / Math.max(iw, ih));
  const c = document.createElement('canvas'); c.width = Math.round(iw * k) || 1; c.height = Math.round(ih * k) || 1;
  c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height);
  app._stkHist = []; app._stkW = c;
  return c;
}
function push(app, W) {
  const h = app._stkHist || (app._stkHist = []);
  h.push(W.getContext('2d').getImageData(0, 0, W.width, W.height)); if (h.length > 20) h.shift();
}
const pos = (cv, W, e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W.width / r.width, (e.clientY - r.top) * W.height / r.height]; };
// 筆刷：在預覽畫布上拖。擦除直接挖成透明；修補先畫出範圍，放開時才用周圍的顏色補
function hook(app) {
  const cv = app._stkCanvas; if (!cv || cv._stkCl) return; cv._stkCl = 1;
  let S = null;
  const draw = (x0, y0, x1, y1) => {
    const g = S.ctx; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 + 0.01, y1); g.stroke();
    app.stkDraw();
    if (S.mode === 'heal') { const c = app._stkCanvas.getContext('2d'); c.save(); c.globalAlpha = 0.6; c.drawImage(S.M, 0, 0, app._stkCanvas.width, app._stkCanvas.height); c.restore(); }
  };
  cv.addEventListener('pointerdown', e => {
    const c = app.state.stkCl || {}, mode = c.mode; if (!mode || app._stkCanvas !== cv) return;
    let W; try { W = work(app); if (W) push(app, W); } catch (er) { app._toast('這張圖不能編輯（圖片來源不允許跨域使用）'); return; }
    if (!W) return;
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    let ctx;
    if (mode === 'heal') { const M = document.createElement('canvas'); M.width = W.width; M.height = W.height; ctx = M.getContext('2d', { willReadFrequently: true }); S = { mode, W, M, ctx }; ctx.strokeStyle = '#ff2bd6'; }
    else { ctx = W.getContext('2d'); ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = '#000'; S = { mode, W, ctx }; }
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.lineWidth = +c.size || 16;
    const p = pos(cv, W, e); S.p = p; draw(p[0], p[1], p[0], p[1]);
  });
  cv.addEventListener('pointermove', e => { if (!S) return; e.preventDefault(); const p = pos(cv, S.W, e); draw(S.p[0], S.p[1], p[0], p[1]); S.p = p; });
  const end = () => {
    if (!S) return; const s = S; S = null;
    if (s.mode === 'heal') {
      const w = s.W.width, h = s.W.height, m = s.ctx.getImageData(0, 0, w, h).data, hole = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) hole[i] = m[i * 4 + 3] > 0 ? 1 : 0;
      const g = s.W.getContext('2d'), id = g.getImageData(0, 0, w, h); inpaint(id.data, w, h, hole); g.putImageData(id, 0, 0);
    } else s.ctx.globalCompositeOperation = 'source-over';
    set(app, { n: (app._stkHist || []).length });
    app.stkDraw();
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}
export function run(app, act, v) {
  const c = app.state.stkCl || {};
  app._stkHook = () => hook(app); hook(app);
  if (act === 'size') return set(app, { size: +v || 16 });
  if (act === 'erase' || act === 'heal') return set(app, { mode: c.mode === act ? '' : act, tools: true });
  if (act === 'tools') return set(app, { tools: !c.tools, mode: '' });
  if (act === 'reset') { app._stkW = null; app._stkHist = []; set(app, { n: 0, mode: '' }); app.stkDraw(); return; }
  let W; try { W = work(app); } catch (e) { W = null; }
  if (!W) { app._toast('底圖還沒載入好，請稍候再試'); return; }
  const g = W.getContext('2d');
  if (act === 'undo') { const h = app._stkHist || []; if (h.length) { g.putImageData(h.pop(), 0, 0); set(app, { n: h.length }); app.stkDraw(); } return; }
  if (act !== 'auto' || c.busy) return;
  set(app, { busy: true });
  setTimeout(() => {   // 先讓「處理中」畫出來再算
    let msg;
    try {
      const w = W.width, h = W.height, id = g.getImageData(0, 0, w, h), d = id.data;
      let tr = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 128) tr++;
      if (tr < w * h * 0.03) msg = '這張圖沒有透明背景，自動去字只適用官方貼圖這類透明底的圖；請用擦除或修補筆刷手動處理';
      else {
        const r = clean(d, w, h);
        if (!r.out) msg = '沒找到可以自動去掉的字（整張都是字、或字跟角色黏在一起），可以用擦除或修補筆刷手動處理';
        else { push(app, W); g.putImageData(new ImageData(r.out, w, h), 0, 0); msg = '已去掉原本的字；還有殘留可以用擦除或修補筆刷處理'; }
      }
    } catch (e) { msg = '這張圖不能編輯（圖片來源不允許跨域使用）'; }
    set(app, { busy: false, tools: true, n: (app._stkHist || []).length });
    app.stkDraw(); app._toast(msg);
  }, 30);
}
export { clean };
