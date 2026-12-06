/* ---------- 練歌房：Sekaipedia 歌詞對齊（js/karaoke.js 在那首有 Sekaipedia 資料時才載入） ----------
   資料：data/sp-lyrics/<歌曲 id>.json（tools/build-sekaipedia.py 從 Sekaipedia 的公開資料產生，CC BY-SA 4.0）：
   人工校對過的日文原文、羅馬拼音、英譯與分部，但沒有時間軸。時間軸借 AI 辨識的歌詞（每句開始／結束與逐詞時間）：
   - 兩邊的文字都正規化（全半形、片假名轉平假名、拿掉空白與標點）後做最長共同子序列（LCS），一個字一個字對起來；
   - AI 那邊每個字都有時間（有逐詞時間就照詞內比例，沒有就整句平均），Sekaipedia 的每一句取對到的字的最早／最晚時間；
   - 對到的字不到一半的 Sekaipedia 句子＝遊戲版沒唱（完整版多出來的段落），丟掉；
     AI 的句子被 Sekaipedia 蓋到不到四成＝對不上，保留 AI 那一句（連同它的中文翻譯）。
   - 中文翻譯（AI 產生、跟著 AI 的句子）：放在對到同一句 AI 歌詞的第一句 Sekaipedia 句子上。
   兩種模式：replace＝顯示 Sekaipedia 的句子；annotate＝使用者修正過的歌詞（優先）保持原樣，只把分部／拼音／英譯貼到對得上的句子。
   區塊（Game Version／SEKAI／VIRTUAL SINGER…）：用這個演唱版本的歌手跟區塊裡標到的角色比（Jaccard），再看分頁名稱的提示。 */

const HIRA = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
/* 正規化：回傳 { s: 正規化後的字元陣列 } */
export const normChars = text => [...HIRA(String(text || '').normalize('NFKC').toLowerCase())].filter(c => /[\p{L}\p{N}]/u.test(c));

/* 區塊挑選：版本的歌手 chars、版本種類 vtype（s＝SEKAI、v／o＝虛擬歌手、a＝另一位歌手…） */
export function pickBlock(sp, chars, vtype) {
  const bs = (sp && sp.b) || []; if (!bs.length) return null;
  const C = new Set(chars || []);
  let best = bs[0], bsc = -1;
  bs.forEach((b, k) => {
    const U = new Set(); b.l.forEach(l => (l[3] || []).forEach(id => U.add(id)));
    let inter = 0; U.forEach(id => { if (C.has(id)) inter++; });
    const uni = new Set([...U, ...C]).size;
    let sc = U.size ? inter / (uni || 1) : 0.1;
    const n = String(b.n || '');
    if ((vtype === 'v' || vtype === 'o') && /virtual/i.test(n)) sc += 0.3;
    if (vtype === 's' && /sekai/i.test(n)) sc += 0.3;
    if (vtype === 'a' && /another/i.test(n)) sc += 0.3;
    if (b.g) sc += 0.05;
    sc -= k * 0.001;
    if (sc > bsc) { bsc = sc; best = b; }
  });
  return best;
}

/* AI 歌詞的每個（正規化後的）字：{ c, t, li } */
function aiChars(lines) {
  const out = [];
  lines.forEach((l, li) => {
    if (!l || !l.text || l.t == null) return;
    const nx = lines.slice(li + 1).find(x => x && x.t != null && x.t > l.t);
    // AI 的句子偶爾互相重疊（上一句的結束晚於下一句的開始）：結束一律不超過下一句的開始，字的時間才會照順序
    const end = Math.min(l.e || l.t + Math.max(1.2, l.text.length * 0.45 + 0.8), nx ? nx.t : l.t + 8);
    if (Array.isArray(l.w) && l.w.length) {
      l.w.forEach((w, k) => {
        const cs = normChars(w[1]), ws = +w[0], we = k + 1 < l.w.length ? +l.w[k + 1][0] : end;
        cs.forEach((c, j) => out.push({ c, t: ws + (Math.max(0.05, we - ws) * j) / Math.max(1, cs.length), li }));
      });
    } else {
      const cs = normChars(l.text);
      cs.forEach((c, j) => out.push({ c, t: l.t + ((end - l.t) * j) / Math.max(1, cs.length), li }));
    }
  });
  return out;
}

/* LCS（最長共同子序列）：回傳 b 每個字對到 a 的哪個位置（對不到是 −1） */
export function lcsMap(a, b) {
  const n = a.length, m = b.length, W = m + 1;
  const dp = new Uint16Array((n + 1) * W);
  for (let i = 1; i <= n; i++) {
    const ai = a[i - 1], row = i * W, prev = (i - 1) * W;
    for (let j = 1; j <= m; j++) dp[row + j] = ai === b[j - 1] ? dp[prev + j - 1] + 1 : (dp[prev + j] >= dp[row + j - 1] ? dp[prev + j] : dp[row + j - 1]);
  }
  const map = new Int32Array(m).fill(-1);
  let i = n, j = m;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1] && dp[i * W + j] === dp[(i - 1) * W + j - 1] + 1) { map[j - 1] = i - 1; i--; j--; }
    else if (dp[(i - 1) * W + j] >= dp[i * W + j - 1]) i--;
    else j--;
  }
  return map;
}

/* 主函式：sp＝那首的 JSON、ai＝目前的歌詞行（AI 或使用者修正過的）、chars／vtype＝演唱版本、zh＝{原文: [中文, 拼音]}（AI 的翻譯表）
   回 { lines, block, matched, kept } 或 null（對得太少，不採用） */
export function merge({ sp, ai, chars, vtype, zh, mode }) {
  const blk = pickBlock(sp, chars, vtype); if (!blk || !ai || !ai.length) return null;
  const A = aiChars(ai);
  const spl = blk.l.map(l => ({ ja: l[0], ro: l[1] || '', en: l[2] || '', p: l[3] || null, cs: normChars(l[0]) }));
  const B = [], owner = [];
  spl.forEach((l, k) => l.cs.forEach(c => { B.push(c); owner.push(k); }));
  if (!A.length || !B.length || A.length * B.length > 6e6) return null;   // 太長就不對（避免手機卡住）
  const map = lcsMap(A.map(x => x.c), B);
  // 每句 Sekaipedia：對到的字、時間、主要落在哪一句 AI
  const info = spl.map(() => ({ hit: 0, t0: Infinity, t1: -Infinity, a0: Infinity, a1: -1, li: {} }));
  for (let j = 0; j < B.length; j++) {
    const i = map[j]; if (i < 0) continue;
    const f = info[owner[j]], x = A[i];
    f.hit++; if (x.t < f.t0) f.t0 = x.t; if (x.t > f.t1) f.t1 = x.t; if (i < f.a0) f.a0 = i; if (i > f.a1) f.a1 = i;
  }
  spl.forEach((l, k) => {
    const f = info[k];
    f.ok = l.cs.length > 0 && f.hit >= Math.max(1, Math.ceil(l.cs.length * 0.5)) && f.t1 - f.t0 < Math.max(6, l.cs.length * 0.8);
  });
  /* 補空隙：兩句對到的 Sekaipedia 句子中間夾著對不到的句子（AI 聽錯字，例如「昼夜逆転」聽成「銃口」），
     而 AI 在這段時間裡也有唱東西 → 把這段 AI 的字照字數比例分給中間那幾句，時間就有了，AI 聽錯的那句也不必留著 */
  for (let k = 0; k < spl.length; k++) {
    if (info[k].ok) continue;
    let q = k; while (q < spl.length && !info[q].ok) q++;
    const p = k - 1;
    if (p >= 0 && q < spl.length) {
      const a0 = info[p].a1 + 1, a1 = info[q].a0 - 1, nA = a1 - a0 + 1;
      const run = spl.slice(k, q), nB = run.reduce((s, l) => s + l.cs.length, 0);
      if (q - k <= 8 && nB && nA >= nB * 0.3 && nA <= nB * 3 + 10 && A[Math.max(a0, a1)] && A[info[q].a0].t - A[info[p].a1].t < 20) {
        let at = a0;
        run.forEach((l, r) => {
          const f = info[k + r], take = r === run.length - 1 ? a1 - at + 1 : Math.max(1, Math.round(nA * l.cs.length / nB));
          const s = at, e = Math.min(a1, at + take - 1);
          if (e >= s) { f.ok = true; f.fill = true; f.a0 = s; f.a1 = e; f.t0 = A[s].t; f.t1 = A[e].t; }
          at = e + 1;
        });
      }
    }
    k = q;
  }
  // 每句對到（或補到）的 AI 字 → 主要落在哪一句 AI；AI 每句被 Sekaipedia 蓋到的字數
  const aiTot = ai.map(l => (l && l.text ? normChars(l.text).length : 0)), aiHit = ai.map(() => 0);
  spl.forEach((l, k) => {
    const f = info[k]; if (!f.ok) return;
    if (f.fill) { for (let i = f.a0; i <= f.a1; i++) f.li[A[i].li] = (f.li[A[i].li] || 0) + 1; }
    else for (let j = 0; j < B.length; j++) if (owner[j] === k && map[j] >= 0) { const li = A[map[j]].li; f.li[li] = (f.li[li] || 0) + 1; }
    for (const li in f.li) aiHit[li] += f.li[li];
    f.main = +Object.keys(f.li).sort((p, q) => f.li[q] - f.li[p])[0];
  });
  const matched = spl.filter((l, k) => info[k].ok).length;
  if (matched < Math.max(2, Math.ceil(Math.min(spl.length, ai.length) * 0.25))) return null;
  if (mode === 'annotate') {
    // 使用者修正過的歌詞：不改字，只貼分部／拼音／英譯到「被 Sekaipedia 蓋到六成以上」的句子
    const lines = ai.map((l, li) => {
      if (!l || !l.text || aiTot[li] === 0 || aiHit[li] < aiTot[li] * 0.6) return l;
      const ks = spl.map((s, k) => k).filter(k => info[k].ok && info[k].main === li);
      if (!ks.length) return l;
      const ids = new Set(); ks.forEach(k => (spl[k].p || []).forEach(id => ids.add(id)));
      return Object.assign({}, l, { ro: ks.map(k => spl[k].ro).filter(Boolean).join(' '), en: ks.map(k => spl[k].en).filter(Boolean).join(' '), p: ids.size ? [...ids].sort((a, b) => a - b) : null });
    });
    return { lines, block: blk.n, matched, kept: ai.length };
  }
  const out = [];
  const zhDone = new Set();
  spl.forEach((l, k) => {
    const f = info[k]; if (!f.ok) return;
    const src = ai[f.main] || {};
    const z = zh && src.text && zh[src.text] && zh[src.text][0];
    const line = { t: Math.round(f.t0 * 100) / 100, e: Math.round((f.t1 + 0.35) * 100) / 100, text: l.ja, ro: l.ro, en: l.en, p: l.p, sp: f.fill ? 2 : 1 };
    if (z && !zhDone.has(f.main)) { line.zh = z; zhDone.add(f.main); }
    else if (z) line.zh = '';
    out.push(line);
  });
  // Sekaipedia 的句子照原本的順序：AI 把同一段重複聽寫在兩句時，對齊出來的時間可能前後顛倒，往後推一點
  for (let k = 1; k < out.length; k++) if (out[k].t < out[k - 1].t) { out[k].t = Math.round((out[k - 1].t + 0.05) * 100) / 100; if (out[k].e < out[k].t + 0.2) out[k].e = out[k].t + 0.2; }
  let kept = 0;
  ai.forEach((l, li) => { if (l && l.text && l.t != null && aiHit[li] < aiTot[li] * 0.4) { out.push(Object.assign({}, l)); kept++; } });
  out.sort((a, b) => a.t - b.t);
  // 相鄰兩句時間重疊（對齊的誤差）：前一句的結束不超過下一句的開始
  for (let k = 0; k + 1 < out.length; k++) if (out[k].e && out[k].e > out[k + 1].t) out[k].e = Math.max(out[k].t + 0.2, out[k + 1].t);
  return { lines: out, block: blk.n, matched, kept };
}
