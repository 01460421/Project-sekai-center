/* ---------- 練歌房：平假名（漢字上方標讀音）（js/karaoke.js 在打開「平假名」時才載入） ----------
   不靠字典：每一句本來就有羅馬拼音（Sekaipedia 人工校對／站內 AI 翻譯／AI 辨識一起回來的），
   1. 羅馬拼音 → 平假名（平文式：促音 kk→っ、n 在子音前或詞尾→ん、ō 之類長音→おう、ti／fa 等外來音）；
   2. 原文切成「漢字串」與「假名字」，假名當錨點，跟拼音轉出來的平假名做編輯距離對齊（DP）：
      假名對假名（は＝わ、へ＝え、を＝お、づ＝ず、ぢ＝じ、ー＝任何母音也算對），漢字串吃掉中間的平假名＝它的讀音；
   3. 對不太上（錯太多）的句子就不標，寧可不顯示也不要標錯。整句沒有漢字（全假名、英文）也不標。
   匯出 plain(text, ro)：整句只用平假名（漢字換成讀音；對不上時退回整句拼音轉的平假名）。
   匯出 ruby(text, ro)：回傳 HTML（漢字串包 <ruby>…<rt>讀音</rt></ruby>，其他字照原樣跳脫）或 ''（不標）。 */

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROW = {
  k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも', y: '', r: 'らりるれろ', w: '',
  g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ',
};
const T = {};
Object.entries(ROW).forEach(([c, s]) => {
  const a = c === 'y' ? ['や', 'い', 'ゆ', 'いぇ', 'よ'] : c === 'w' ? ['わ', 'うぃ', 'う', 'うぇ', 'を'] : [...s];
  'aiueo'.split('').forEach((v, i) => { T[c + v] = a[i]; });
});
Object.assign(T, { a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お', shi: 'し', chi: 'ち', tsu: 'つ', fu: 'ふ', ji: 'じ', si: 'し', ti: 'てぃ', tu: 'とぅ', di: 'でぃ', du: 'どぅ', hu: 'ふ', zi: 'じ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ', she: 'しぇ', che: 'ちぇ', je: 'じぇ', va: 'ゔぁ', vi: 'ゔぃ', vu: 'ゔ', ve: 'ゔぇ', vo: 'ゔぉ', la: 'ら', li: 'り', lu: 'る', le: 'れ', lo: 'ろ', ca: 'か', co: 'こ', cu: 'く' });
/* 拗音：kya／sha／cha／ja… */
[['ky', 'き'], ['gy', 'ぎ'], ['ny', 'に'], ['hy', 'ひ'], ['by', 'び'], ['py', 'ぴ'], ['my', 'み'], ['ry', 'り'], ['sh', 'し'], ['ch', 'ち'], ['j', 'じ'], ['dy', 'ぢ'], ['zy', 'じ'], ['sy', 'し'], ['ty', 'ち'], ['cy', 'ち']].forEach(([c, k]) => {
  [['a', 'ゃ'], ['u', 'ゅ'], ['o', 'ょ']].forEach(([v, s]) => { if (!T[c + v]) T[c + v] = k + s; });
});
const MAC = { 'ā': 'aa', 'ī': 'ii', 'ū': 'uu', 'ē': 'ee', 'ō': 'ou', 'â': 'aa', 'î': 'ii', 'û': 'uu', 'ê': 'ee', 'ô': 'ou' };

/* 羅馬拼音一個詞 → 平假名；轉不了的字母丟掉 */
function wordKana(w) {
  let out = '', i = 0;
  while (i < w.length) {
    const c = w[i], n1 = w[i + 1];
    if (c === 'n') {
      if (n1 === "'" || n1 === '-') { out += 'ん'; i += 2; continue; }
      if (n1 == null || !/[aiueoy]/.test(n1)) { out += 'ん'; i++; continue; }
    }
    if (c === "'" || c === '-') { i++; continue; }
    if (n1 === c && !/[aiueon]/.test(c)) { out += 'っ'; i++; continue; }
    if (c === 't' && n1 === 'c' && w[i + 2] === 'h') { out += 'っ'; i++; continue; }
    let hit = '';
    for (let L = 3; L >= 1; L--) { const s = w.substr(i, L); if (T[s]) { hit = s; break; } }
    if (hit) { out += T[hit]; i += hit.length; continue; }
    i++;   // 不認得的字母（英文詞的殘餘）
  }
  return out;
}
export function roKana(ro, orig) {
  const lat = new Set((String(orig || '').toLowerCase().match(/[a-z]+/g) || []));   // 原文裡本來就是英文的詞，拼音也照抄，跳過
  const ws = String(ro || '').toLowerCase().replace(/[āīūēōâîûêô]/g, c => MAC[c]).split(/[^a-z'\-]+/).filter(w => w && !lat.has(w)).map(wordKana);
  const bd = new Set([0]); let n = 0; ws.forEach(w => { n += w.length; bd.add(n); });   // 詞界（平假名的位置）
  return { h: ws.join(''), bd };
}

const H = c => { const k = c.charCodeAt(0); return k >= 0x30a1 && k <= 0x30f6 ? String.fromCharCode(k - 0x60) : c; };
const isKanji = c => /[㐀-鿿豈-﫿々〆ヶ]/.test(c);
const isKana = c => /[ぁ-ゖァ-ヺー]/.test(c);
const EQ = { 'は': 'わ', 'へ': 'え', 'を': 'お', 'づ': 'ず', 'ぢ': 'じ', 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お', 'ゎ': 'わ' };
const VOW = 'あいうえおぁぃぅぇぉゃゅょ';
const same = (a, b) => a === b || EQ[a] === b || EQ[b] === a || (a === 'ー' && VOW.includes(b)) || (EQ[a] && EQ[a] === EQ[b]);

/* 對齊：tok＝[{k:'漢字串'}|{c:'假名'}]，h＝平假名字串；回傳每個漢字串的讀音，或 null（錯太多） */
function align(tok, h, bd) {
  const N = tok.length, M = h.length, INF = 1e9;
  const D = Array.from({ length: N + 1 }, () => new Float64Array(M + 1).fill(INF)), B = Array.from({ length: N + 1 }, () => new Int32Array(M + 1).fill(-1));
  D[0][0] = 0;
  for (let j = 1; j <= M; j++) { D[0][j] = j; B[0][j] = j - 1; }   // 開頭多出來的平假名
  for (let i = 1; i <= N; i++) {
    const t = tok[i - 1];
    for (let j = 0; j <= M; j++) {
      let best = INF, bj = -1;
      if (t.k) {
        const n = t.k.length, mx = n * 4 + 2;
        for (let L = 1; L <= mx && L <= j; L++) {
          const v = D[i - 1][j - L] + Math.abs(L - n * 2) * 0.001 + (t.a && !bd.has(j - L) ? 0.01 : 0) + (t.z && !bd.has(j) ? 0.01 : 0);
          if (v < best) { best = v; bj = j - L; }
        }
      } else {
        if (j > 0) { const v = D[i - 1][j - 1] + (same(t.c, h[j - 1]) ? 0 : 1); if (v < best) { best = v; bj = j - 1; } }
        const v = D[i - 1][j] + 1; if (v < best) { best = v; bj = j; }   // 原文多一個假名
      }
      if (j > 0 && D[i][j - 1] + 1 < best && !t.k) { best = D[i][j - 1] + 1; bj = -2 - (j - 1); }   // 拼音多一個假名
      D[i][j] = best; B[i][j] = bj;
    }
  }
  const cost = D[N][M], nk = tok.filter(t => t.c).length;
  if (!(cost <= Math.max(1, nk * 0.2 + 0.5))) return null;
  const rd = new Array(N).fill(''); let i = N, j = M;
  while (i > 0) {
    const b = B[i][j];
    if (b <= -2) { j = -2 - b; continue; }
    if (tok[i - 1].k) rd[i - 1] = h.slice(b, j);
    j = b; i--;
  }
  return rd;
}

const cache = new Map();
export function ruby(text, ro) {
  text = String(text || ''); ro = String(ro || '');
  if (!ro || !/[㐀-鿿豈-﫿々〆]/.test(text)) return '';
  const key = text + '\n' + ro;
  if (cache.has(key)) return cache.get(key);
  /* 原文切段：漢字串／假名（參與對齊）／其他（英文、標點、空白：照原樣、不參與） */
  const seg = [];
  const cut = part => {
    let run = '';
    for (const c of part) {
      if (isKanji(c) && !(c === 'ヶ' && !run)) { run += c; continue; }
      if (run) { seg.push({ k: run }); run = ''; }
      seg.push(isKana(c) ? { c: H(c), raw: c } : { x: c });
    }
    if (run) seg.push({ k: run });
  };
  /* 歌詞自己用括號標了讀音（「悪戯（いたずら）」）：直接用它當 ruby，括號那段不再顯示 */
  const FIX = /([\u3400-\u9fff\uf900-\ufaff々〆]+)[（(]([\u3041-\u3096\u30a1-\u30fa\u30fc]+)[）)]/g;
  let at = 0, m;
  while ((m = FIX.exec(text))) { cut(text.slice(at, m.index)); seg.push({ k: m[1], fix: m[2] }); at = m.index + m[0].length; }
  cut(text.slice(at));
  /* 漢字串前後是空白／標點／句首句尾：讀音的頭尾最好也落在拼音的詞界上（「孤高 大都会」這種中間沒有假名的） */
  seg.forEach((s, k) => { if (s.k) { s.a = k === 0 || !!seg[k - 1].x; s.z = k === seg.length - 1 || !!seg[k + 1].x; } });
  const tok = seg.filter(s => !s.x), R = roKana(ro, text), rd = align(tok, R.h, R.bd);
  let html = '';
  if (rd || seg.some(s => s.fix)) {
    let ti = 0;
    seg.forEach(s => {
      if (s.x) { html += esc(s.x); return; }
      const r = s.fix || (rd && rd[ti]); ti++;
      html += s.k ? (r ? `<ruby>${esc(s.k)}<rt>${esc(/[付続綴]/.test(s.k) ? r.replace(/ず/g, 'づ') : r)}</rt></ruby>` : esc(s.k)) : esc(s.raw);   // 拼音分不出 zu＝ず／づ：續く・気付く用づ
    });
  }
  if (cache.size > 3000) cache.clear();
  cache.set(key, html);
  return html;
}

/* 只有平假名：漢字換成讀音（ruby 的 rt）；對不上就用整句羅馬拼音轉的平假名；原文本來就沒有漢字則照原文（片假名也轉平假名） */
export function plain(text, ro) {
  text = String(text || '');
  const kanji = /[㐀-鿿豈-﫿々〆]/.test(text);
  if (!kanji) return /[ァ-ヺ]/.test(text) ? esc([...text].map(H).join('')) : '';
  const r = ruby(text, ro);
  if (r) return r.replace(/<ruby>[^<]*<rt>([^<]*)<\/rt><\/ruby>/g, '$1').replace(/[ァ-ヺ]/g, H);
  const h = ro ? roKana(ro, text).h : '';
  return h ? esc(h) : '';
}
