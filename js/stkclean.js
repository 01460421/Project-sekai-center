/* ---------- 貼圖製作器：「去掉原本的字」（page=stickers，按了才載） ----------
   官方貼圖的字是畫死在圖上的：粗體彩色字＋一圈粗白邊，常在上下或旁邊一條，有時壓在角色身上。
   這裡用顏色分類＋連通塊找出「被外圍白邊包住、幾乎沒有深色線」的那些塊當成字（角色有深色線稿、字沒有），
   字底下是透明背景就挖成透明、新的邊重新描上角色的深色線和貼圖白邊；壓在角色上（字的兩側都碰得到角色、
   那一側沒有角色的外框線）就用附近完好的頭髮、線稿小區塊拼起來補（多尺度 PatchMatch），髮絲會接下去，不會糊成一團。
   離主要那串字很遠的小塊（效果線、星星）當裝飾留著。寧可留一點字，也不要挖到角色。
   296×256 的貼圖在 Chromium 大約 0.2–0.7 秒。全部在瀏覽器裡做，圖不會上傳。
   另有手動筆刷（擦除＝挖成透明、修補＝用附近的區塊拼起來補）、復原、還原原圖。 */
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

// 方框模糊（原地，半徑 r，水平再垂直）
function blur(F, w, h, r) {
  const t = new Float32Array(Math.max(w, h)), k = 2 * r + 1;
  const pass = (o, st, n) => {
    let s = 0; for (let q = -r; q <= r; q++) s += F[o + Math.min(n - 1, Math.max(0, q)) * st];
    for (let q = 0; q < n; q++) { t[q] = s / k; s += F[o + Math.min(n - 1, q + r + 1) * st] - F[o + Math.max(0, q - r) * st]; }
    for (let q = 0; q < n; q++) F[o + q * st] = t[q];
  };
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
  for (let x = 0; x < w; x++) pass(x, w, h);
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
  // 字會擠成一整串；離主要那串字很遠的零星小塊（角色旁邊的效果線、星星）是裝飾，留著
  { const dg = edt(w, h, i => G[i]), cl = label(w, h, i => dg[i] <= 7), cn = new Int32Array(cl.n); let mx = 0;
    for (let i = 0; i < N; i++) if (G[i]) cn[cl.lab[i]]++;
    for (let k = 1; k < cl.n; k++) if (cn[k] > cn[mx]) mx = k;
    const dm = edt(w, h, i => G[i] && cl.lab[i] === mx), md = new Float64Array(cl.n).fill(1e9);
    for (let i = 0; i < N; i++) if (G[i] && dm[i] < md[cl.lab[i]]) md[cl.lab[i]] = dm[i];
    for (let i = 0; i < N; i++) if (G[i]) { const k = cl.lab[i]; if (k !== mx && cn[k] < cn[mx] * 0.12 && md[k] > 18) G[i] = 0; } }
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
  const score = new Uint8Array(N), pairs = new Uint8Array(N), hd = new Float32Array(16), DX = [], DY = [];
  for (let k = 0; k < 16; k++) { DX.push(Math.cos(k * Math.PI / 8)); DY.push(Math.sin(k * Math.PI / 8)); }
  const Rf = Math.max(w, h) * 0.35, R = Math.ceil(Rf), OX = new Int16Array(16 * R), OY = new Int16Array(16 * R);
  for (let di = 0; di < 16; di++) for (let t = 1; t < R; t++) { OX[di * R + t] = Math.round(DX[di] * t); OY[di * R + t] = Math.round(DY[di] * t); }
  // 每格先算好：1 碰到角色、2 停（透明處）、0 繼續
  const stp = new Uint8Array(N);
  for (let j = 0; j < N; j++) stp[j] = hardA[j] ? 1 : (!terr[j] && d[j * 4 + 3] < 128 ? 2 : 0);
  const LP = Math.max(24, Bt * 5);
  for (let i = 0; i < N; i++) {
    if (!terr[i]) continue; const x0 = i % w, y0 = (i / w) | 0; let hit = 0;
    for (let di = 0; di < 16; di++) {
      const b0 = di * R; hd[di] = 1e9;
      for (let t = 1; t < Rf; t++) {
        const x = x0 + OX[b0 + t], y = y0 + OY[b0 + t];
        if (x < 0 || y < 0 || x >= w || y >= h) {
          const cx = Math.min(w - 1, Math.max(0, x)), cy = Math.min(h - 1, Math.max(0, y));
          if ((y < 0 && nearEdge(edge[0], cx)) || (y >= h && nearEdge(edge[1], cx)) || (x < 0 && nearEdge(edge[2], cy)) || (x >= w && nearEdge(edge[3], cy))) { hit++; hd[di] = t; }
          break;
        }
        const k = stp[y * w + x];
        if (k) { if (k === 1) { hit++; hd[di] = t; } break; }
      }
    }
    score[i] = hit;
    // 兩個相反方向都在近處碰到角色（字夾在頭髮中間）：算幾個方向軸
    let pa = 0; for (let di = 0; di < 8; di++) if (hd[di] <= LP && hd[di + 8] <= LP) pa++; pairs[i] = pa;
  }
  // 字的白邊咬進角色輪廓的缺口（頭髮尖端被字蓋住）：輪廓做閉運算，缺口裡的補成角色的顏色
  const r = Math.max(4, Math.min(10, Bt * 0.7));
  const dCh = edt(w, h, i => hardA[i]), dil = new Uint8Array(N);
  for (let i = 0; i < N; i++) dil[i] = dCh[i] <= r ? 1 : 0;
  const dOut = edt(w, h, i => !dil[i]);
  let hole = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (terr[i] && ((score[i] >= 13 && (dCh[i] <= Bt * 2 || score[i] >= 15)) || (score[i] >= 11 && dCh[i] <= Bt * 1.2) || dOut[i] > r || pairs[i] >= 2)) hole[i] = 1;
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
  // 角色在這裡本來就有深色外框（輪廓線沿著字的白邊走）＝角色到這裡就結束，字只是貼在旁邊：那一塊不補
  { const hl = label(w, h, i => hole[i] && !hardA[i]), tot = new Int32Array(hl.n), ln = new Int32Array(hl.n), dk = edt(w, h, i => hardA[i] && c[i] === 2);
    for (let i = 0; i < N; i++) {
      if (!hardA[i]) continue; const x = i % w;
      for (const k of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) { if (k < 0 || k >= N) continue; const L = hl.lab[k]; if (L >= 0) { tot[L]++; if (dk[i] <= 1.5) ln[L]++; } }
    }
    for (let i = 0; i < N; i++) { const L = hl.lab[i]; if (L >= 0 && tot[L] > 8 && ln[L] > tot[L] * 0.6) hole[i] = 0; } }
  // 新輪廓修圓：字的地盤裡，角色＋要補的範圍模糊後取一半，字形留下的凹凸、尖角變成順的弧線
  { const F = new Float32Array(N); for (let i = 0; i < N; i++) F[i] = hardA[i] || hole[i] ? 1 : 0;
    blur(F, w, h, 5); blur(F, w, h, 5);
    for (let i = 0; i < N; i++) if (terr[i] && !hardA[i]) hole[i] = F[i] > 0.5 ? 1 : 0; }
  // 要補的範圍自己浮成一塊（沒跟角色連著、大半是新的）：多半是字壓在透明處被誤判，不補
  { const fl = label(w, h, i => hardA[i] || hole[i]), sz = new Int32Array(fl.n), og = new Int32Array(fl.n);
    for (let i = 0; i < N; i++) { const L = fl.lab[i]; if (L >= 0) { sz[L]++; if (!hole[i]) og[L]++; } }
    for (let i = 0; i < N; i++) { const L = fl.lab[i]; if (L >= 0 && hole[i] && og[L] < sz[L] * 0.5) hole[i] = 0; } }
  // 夾在角色跟補畫範圍之間的細縫（字白邊的中線）、被補畫範圍整個圍住的字的空心（「ろ」「の」的洞）：一起補
  { const fd = i => hardA[i] || hole[i], dd = edt(w, h, fd), de = edt(w, h, i => dd[i] > 2.5), dh = edt(w, h, i => hole[i]);
    for (let i = 0; i < N; i++) if (!fd(i) && dh[i] <= 3 && d[i * 4 + 3] && (de[i] > 2.5 || (!terr[i] && dT[i] > Bc + 2))) hole[i] = 1;
    const gl = label(w, h, i => !fd(i)), bad = new Uint8Array(gl.n);
    for (let i = 0; i < N; i++) { const L = gl.lab[i]; if (L < 0) continue; const x = i % w; if (x === 0 || x === w - 1 || i < w || i >= N - w || (!terr[i] && d[i * 4 + 3] < 128)) bad[L] = 1; }
    for (let i = 0; i < N; i++) { const L = gl.lab[i]; if (L >= 0 && !bad[L] && terr[i]) hole[i] = 1; } }
  // 補的範圍往外多吃一圈：字白邊跟角色交界的淺色反鋸齒一起重畫，不留細白線
  { const dH = edt(w, h, i => hole[i] && !hardA[i]);
    for (let i = 0; i < N; i++) if (!hole[i] && hardA[i] && dH[i] <= 2.3) hole[i] = 1; }
  const out = new Uint8ClampedArray(d);
  const dTr = edt(w, h, i => terr[i] || hole[i]);
  { const ok = new Uint8Array(N); for (let i = 0; i < N; i++) ok[i] = hardA[i] && dTr[i] > 2.5 ? 1 : 0; fill(out, w, h, hole, ok); }
  // 新補出來、貼著外面的那一圈（離原本的角色有一段距離），畫回角色的深色線
  // 字裡面零星的幾個像素（字的反光點）：不算角色，否則會在字原本的位置長出一顆白色泡泡
  const drop = new Uint8Array(N);
  { const fl = label(w, h, i => hardA[i] || hole[i]), sz = new Int32Array(fl.n), tt = new Uint8Array(fl.n);
    for (let i = 0; i < N; i++) { const L = fl.lab[i]; if (L < 0) continue; sz[L]++; const x = i % w; if ((x > 0 && terr[i - 1]) || (x < w - 1 && terr[i + 1]) || (i >= w && terr[i - w]) || (i < N - w && terr[i + w])) tt[L] = 1; }
    for (let i = 0; i < N; i++) { const L = fl.lab[i]; if (L >= 0 && tt[L] && sz[L] < 40) { drop[i] = 1; hole[i] = 0; out[i * 4 + 3] = 0; } } }
  const filled = i => (hardA[i] || hole[i]) && !drop[i], dX = edt(w, h, i => !filled(i));
  let lr = 0, lg = 0, lb = 0, ln = 0;
  for (let i = 0; i < N; i++) if (c[i] === 2 && !G[i] && dG[i] < Bt * 3) { lr += d[i * 4]; lg += d[i * 4 + 1]; lb += d[i * 4 + 2]; ln++; }
  if (ln) { lr /= ln; lg /= ln; lb /= ln; }
  const dF = edt(w, h, filled);
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    if (hole[i]) {
      if (ln && dCh[i] >= 2) { const t = Math.max(0, Math.min(1, 2.7 - dX[i])) * Math.min(1, (dCh[i] - 1) / 3); if (t > 0) { out[j] += (lr - out[j]) * t; out[j + 1] += (lg - out[j + 1]) * t; out[j + 2] += (lb - out[j + 2]) * t; } }
      out[j + 3] = 255; continue;
    }
    if (!terr[i]) continue;
    const a = Math.max(0, Math.min(1, Bc + 0.5 - dF[i]));
    out[j] = out[j + 1] = out[j + 2] = 255; out[j + 3] = Math.round(a * 255);
  }
  // 收尾：去字後留下、浮在旁邊的小碎塊（標點的白邊、半個點）整塊挖掉
  // 整塊大半是新補出來的（跟原本的角色沒連在一起）也挖掉：多半是字壓在透明處被誤判成角色
  { const isl = label(w, h, i => out[i * 4 + 3] >= 128), sz = new Int32Array(isl.n), nt = new Int32Array(isl.n), og = new Int32Array(isl.n);
    for (let i = 0; i < N; i++) { const L = isl.lab[i]; if (L < 0) continue; sz[L]++; if (terr[i] || dG[i] <= lim) nt[L]++; if (hardA[i] && !hole[i]) og[L]++; }
    let big = 0; for (let k = 0; k < isl.n; k++) big = Math.max(big, sz[k]);
    for (let i = 0; i < N; i++) { const L = isl.lab[i]; if (L >= 0 && nt[L] && sz[L] < big && (sz[L] < Math.max(150, big * 0.02) || og[L] < sz[L] * 0.4)) out[i * 4 + 3] = 0; }
    // 半透明的邊（< 128）跟著被挖掉的碎塊：旁邊沒有不透明像素就清掉
    const dO = edt(w, h, i => out[i * 4 + 3] >= 128);
    for (let i = 0; i < N; i++) if (out[i * 4 + 3] && out[i * 4 + 3] < 128 && dO[i] > 1.5) out[i * 4 + 3] = 0; }
  return { out, gn, terr, inside: hole };
}

// 範例式補洞（多尺度 PatchMatch＋投票，Wexler 式）：hole=1 的像素用附近「完好的」小區塊拼出來，
// 頭髮的顏色、髮絲、線稿會從周圍延續，不會糊成一團。ok=1 的像素才能當來源（自動去字時只用角色本身，
// 不拿透明背景、字、白邊）。先在縮小的圖上決定大致的結構，再逐層放大修細節。R＝區塊半徑（7×7）。
function fill(d, w, h, hole, ok) {
  const R = 3, N0 = w * h;
  let any = 0; for (let i = 0; i < N0; i++) if (hole[i]) { any = 1; break; } if (!any) return;
  // 第 0 層（premultiplied）
  const mk = (w, h) => ({ w, h, I: new Float32Array(w * h * 4), H: new Uint8Array(w * h), M: new Uint8Array(w * h), V: new Uint8Array(w * h) });
  const L0 = mk(w, h);
  for (let i = 0; i < N0; i++) {
    const j = i * 4, a = d[j + 3] / 255;
    L0.I[j] = d[j] * a; L0.I[j + 1] = d[j + 1] * a; L0.I[j + 2] = d[j + 2] * a; L0.I[j + 3] = d[j + 3];
    L0.H[i] = hole[i] ? 1 : 0; L0.V[i] = ok[i] && !hole[i] ? 1 : 0; L0.M[i] = L0.V[i] || L0.H[i];
  }
  // 來源中心：整塊 (2R+1)² 都是可用像素
  const srcs = L => {
    const { w, h, V } = L, W1 = w + 1, ii = new Int32Array(W1 * (h + 1)), S = new Uint8Array(w * h), list = [];
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += V[y * w + x] ? 0 : 1; ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + s; } }
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) if (ii[(y + R + 1) * W1 + x + R + 1] - ii[(y - R) * W1 + x + R + 1] - ii[(y + R + 1) * W1 + x - R] + ii[(y - R) * W1 + x - R] === 0) { S[y * w + x] = 1; list.push(y * w + x); }
    L.S = S; L.list = list; return list.length;
  };
  // 只從「洞附近、顏色跟洞邊緣像」的地方取材（頭髮的洞只拿頭髮、線稿，不會把眼睛、臉頰搬過去）
  const V0 = L0.V.slice();
  { const dH = edt(w, h, i => hole[i]), hs = new Float32Array(513), V = L0.V, Dm = Math.max(48, Math.max(w, h) * 0.18); let nb = 0;
    const bin = j => d[j + 3] < 128 ? 512 : (d[j] >> 5) * 64 + (d[j + 1] >> 5) * 8 + (d[j + 2] >> 5);
    for (let i = 0; i < N0; i++) if (V[i] && dH[i] <= 4) { hs[bin(i * 4)]++; nb++; }
    const near = b => { if (b === 512) return hs[b]; let s = hs[b] * 2; const r = b >> 6, g = (b >> 3) & 7, u = b & 7;
      if (r) s += hs[b - 64]; if (r < 7) s += hs[b + 64]; if (g) s += hs[b - 8]; if (g < 7) s += hs[b + 8]; if (u) s += hs[b - 1]; if (u < 7) s += hs[b + 1]; return s; };
    if (nb > 20) for (let i = 0; i < N0; i++) { if (!V[i]) continue; const j = i * 4; if (dH[i] > Dm || (0.3 * d[j] + 0.59 * d[j + 1] + 0.11 * d[j + 2] >= 70 && near(bin(j)) < nb * 0.03)) V[i] = 0; } }
  if (srcs(L0) < 30) { L0.V = V0; if (srcs(L0) < 8) return; }
  // 金字塔：往下縮一半，洞＝任一子像素是洞
  const lv = [L0];
  for (;;) {
    const a = lv[lv.length - 1]; if (a.w < 48 || a.h < 48) break;
    const b = mk((a.w + 1) >> 1, (a.h + 1) >> 1), n = b.w * b.h, cnt = new Uint8Array(n); b.V.fill(1);
    for (let y = 0; y < a.h; y++) for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x, k = (y >> 1) * b.w + (x >> 1);
      if (a.H[i]) b.H[k] = 1; if (a.M[i]) b.M[k] = 1; if (!a.V[i]) b.V[k] = 0;
      if (!a.H[i]) { for (let c = 0; c < 4; c++) b.I[k * 4 + c] += a.I[i * 4 + c]; cnt[k]++; }
    }
    for (let k = 0; k < n; k++) { if (cnt[k]) for (let c = 0; c < 4; c++) b.I[k * 4 + c] /= cnt[k]; if (b.H[k]) b.V[k] = 0; }
    if (srcs(b) < 30) break;
    lv.push(b);
  }
  let seed = 12345; const rnd = n => { seed = (seed * 1103515245 + 12345) >>> 0; return (seed >>> 8) % n; };
  let prev = null;
  for (let l = lv.length - 1; l >= 0; l--) {
    const L = lv[l], { w, h, I, H, M, S, list } = L, n = w * h;
    // 要處理的區塊中心：區塊碰到洞的
    const isT = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (H[i]) { const x = i % w, y = (i / w) | 0; for (let yy = Math.max(0, y - R); yy <= Math.min(h - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(w - 1, x + R); xx++) isT[yy * w + xx] = 1; }
    const T = []; for (let i = 0; i < n; i++) if (isT[i]) T.push(i);
    const nnf = new Int32Array(n).fill(-1), cost = new Float32Array(n), npx = new Float32Array(n);
    // 來源只在附近找（洞裡的點：到洞邊的距離＋一段範圍），不會從另一個角色、遠處搬東西過來
    const dk = edt(w, h, i => !H[i]), rad = new Float32Array(n);
    for (const t of T) rad[t] = dk[t] + Math.max(6, 40 >> l);
    const far = (t, s) => Math.max(Math.abs(t % w - s % w), Math.abs(((t / w) | 0) - ((s / w) | 0))) > rad[t];
    const ssd = (t, s, lim) => {
      const tx = t % w, ty = (t / w) | 0; let e = 0;
      for (let dy = -R; dy <= R; dy++) {
        const yy = ty + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -R; dx <= R; dx++) {
          const xx = tx + dx; if (xx < 0 || xx >= w) continue;
          const p = yy * w + xx; if (!M[p]) continue;
          const o = p * 4, q = (s + dy * w + dx) * 4, a = I[o] - I[q], b = I[o + 1] - I[q + 1], c = I[o + 2] - I[q + 2], f = I[o + 3] - I[q + 3];
          e += a * a + b * b + c * c + f * f;
        }
        if (e >= lim) return e;
      }
      return e;
    };
    // 初始對應：上一層放大（同一個相對位置），沒有就隨機
    for (const t of T) {
      let s = -1;
      if (prev) {
        const x = t % w, y = (t / w) | 0, pw = prev.w, k = Math.min(prev.h - 1, y >> 1) * pw + Math.min(pw - 1, x >> 1), sb = prev.nnf[k];
        if (sb >= 0) { const c = (2 * ((sb / pw) | 0) + (y & 1)) * w + 2 * (sb % pw) + (x & 1); if (c < n && S[c]) s = c; }
      }
      if (s >= 0 && far(t, s)) s = -1;
      for (let k = 0, r = rad[t] | 0; s < 0 && k < 40; k++) { const c = (Math.min(h - 1, Math.max(0, ((t / w) | 0) + rnd(2 * r + 1) - r))) * w + Math.min(w - 1, Math.max(0, t % w + rnd(2 * r + 1) - r)); if (S[c]) s = c; }
      nnf[t] = s >= 0 ? s : list[rnd(list.length)];
      let c = 0; const tx = t % w, ty = (t / w) | 0;
      for (let yy = Math.max(0, ty - R); yy <= Math.min(h - 1, ty + R); yy++) for (let xx = Math.max(0, tx - R); xx <= Math.min(w - 1, tx + R); xx++) c += M[yy * w + xx];
      npx[t] = c || 1;
    }
    const vote = sharp => {
      const acc = new Float32Array(n * 4), ws = new Float32Array(n), e = [];
      for (const t of T) e.push(cost[t] / npx[t]);
      e.sort((a, b) => a - b); const s2 = 2 * Math.max(1, e[Math.floor(e.length * (sharp ? 0.5 : 0.75))] || 1);
      for (const t of T) {
        const s = nnf[t], wt = Math.exp(-cost[t] / npx[t] / s2) + 1e-6, tx = t % w, ty = (t / w) | 0;
        for (let dy = -R; dy <= R; dy++) {
          const yy = ty + dy; if (yy < 0 || yy >= h) continue;
          for (let dx = -R; dx <= R; dx++) {
            const xx = tx + dx; if (xx < 0 || xx >= w) continue;
            const p = yy * w + xx; if (!H[p]) continue;
            const q = (s + dy * w + dx) * 4; for (let c = 0; c < 4; c++) acc[p * 4 + c] += I[q + c] * wt; ws[p] += wt;
          }
        }
      }
      for (let p = 0; p < n; p++) if (H[p] && ws[p] > 0) for (let c = 0; c < 4; c++) I[p * 4 + c] = acc[p * 4 + c] / ws[p];
    };
    if (prev) { for (const t of T) cost[t] = ssd(t, nnf[t], 1e30); vote(0); }
    else {
      // 最粗那層：洞先用周圍的平均色一圈一圈往內填
      const has = new Uint8Array(n); for (let i = 0; i < n; i++) has[i] = M[i] && !H[i] ? 1 : 0;
      for (let ch = 1; ch;) {
        ch = 0; const nx = has.slice();
        for (let i = 0; i < n; i++) {
          if (has[i] || !H[i]) continue; const x = i % w, y = (i / w) | 0; let c = 0, a0 = 0, a1 = 0, a2 = 0, a3 = 0;
          for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) { const k = yy * w + xx; if (has[k]) { c++; a0 += I[k * 4]; a1 += I[k * 4 + 1]; a2 += I[k * 4 + 2]; a3 += I[k * 4 + 3]; } }
          if (c) { I[i * 4] = a0 / c; I[i * 4 + 1] = a1 / c; I[i * 4 + 2] = a2 / c; I[i * 4 + 3] = a3 / c; nx[i] = 1; ch = 1; }
        }
        has.set(nx);
      }
    }
    const its = l === lv.length - 1 ? 5 : l ? 3 : 2, rmax = l ? Math.max(4, Math.round(Math.max(w, h) / 3)) : 12;
    for (let it = 0; it < its; it++) {
      for (const t of T) cost[t] = ssd(t, nnf[t], 1e30);
      for (let dir = 1; dir >= -1; dir -= 2) {
        for (let k = dir > 0 ? 0 : T.length - 1; k >= 0 && k < T.length; k += dir) {
          const t = T[k]; let best = nnf[t], be = cost[t];
          const tryS = s => { if (s < 0 || s >= n || !S[s] || s === best || far(t, s)) return; const e = ssd(t, s, be); if (e < be) { be = e; best = s; } };
          const a = t - dir, b = t - dir * w;
          if (a >= 0 && a < n && nnf[a] >= 0 && ((a / w) | 0) === ((t / w) | 0)) { const s = nnf[a] + dir; if (((s / w) | 0) === ((nnf[a] / w) | 0)) tryS(s); }
          if (b >= 0 && b < n && nnf[b] >= 0) tryS(nnf[b] + dir * w);
          for (let r = rmax; r >= 1; r >>= 1) {
            const bx = best % w, by = (best / w) | 0, sx = bx + rnd(2 * r + 1) - r, sy = by + rnd(2 * r + 1) - r;
            if (sx >= 0 && sy >= 0 && sx < w && sy < h) tryS(sy * w + sx);
          }
          nnf[t] = best; cost[t] = be;
        }
      }
      vote(l === 0 && it === its - 1);
    }
    prev = { w, h, nnf };
  }
  const I = L0.I;
  for (let i = 0; i < N0; i++) {
    if (!hole[i]) continue; const j = i * 4, a = I[j + 3];
    d[j + 3] = Math.round(a);
    if (a > 0.5) { d[j] = I[j] * 255 / a; d[j + 1] = I[j + 1] * 255 / a; d[j + 2] = I[j + 2] * 255 / a; }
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
      const g = s.W.getContext('2d'), id = g.getImageData(0, 0, w, h), ok = new Uint8Array(w * h).fill(1); fill(id.data, w, h, hole, ok); g.putImageData(id, 0, 0);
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
