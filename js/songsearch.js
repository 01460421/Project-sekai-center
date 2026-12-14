/* ---------- 歌曲搜尋（共用）：曲名之外，也比對中文譯名、英文名、暱稱與羅馬拼音 ----------
   為什麼：曲名幾乎都是日文，沒有日文輸入法的人搜不到（搜「lost」找不到ロストワンの号哭）。
   - 別名與讀音在 data/song-alias.js（tools/build-song-alias.py 每日產生，約 24 KB gzip）：第一次真的有人搜尋才載
   - 羅馬拼音用讀音（平假名）即時算：ろすとわんのごうこく → rosutowannogoukoku；
     比對時兩邊都做寬鬆化（ou→o、si→shi、tu→tsu…），goukoku／gokoku、shi／si 都搜得到
   - 大小寫、全形半形、空白與常見標點都不分；片假名與平假名不分；繁體簡體不分（data/t2s-chars.js 逐字轉簡體再比）
   用的地方：歌曲清單（mount 包住 js/app.js 的 _filteredSongs）、摸魚表與指令面板的曲名比對（包住 songHay）、
   封面選歌 js/songpick.js（各頁選歌、播放器「看封面選一首播放」都走它）自己 import 這支。
   js/gx.js 開站後載（主程式沒有預算）。 */

const PUNCT = /[\s　・·'’"“”!！?？.,，、。:：;；~〜～\-‐–—_()（）[\]［］「」『』【】]/g;
let AL = null, alP = null, ver = 0, TS = null, failAt = 0;
/* 正體→簡體（逐字）：兩邊都轉成簡體再比，繁體輸入也找得到只有簡體譯名的歌，反之亦然。只在含漢字時才算 */
const HAN = /[\u3400-\u9fff]/;
const toS = x => { if (!TS || !HAN.test(x)) return ''; let o = ''; for (const c of x) o += TS.get(c) || c; return o; };
const cache = new Map();

/* 片假名 → 平假名（ヴ 也轉成 ゔ） */
const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
export function norm(t) {
  let x = String(t == null ? '' : t);
  try { x = x.normalize('NFKC'); } catch (e) {}
  return kata2hira(x.toLowerCase()).replace(PUNCT, '');
}

/* ---- 平假名 → 羅馬拼音（平文式為主） ---- */
const ROM = {};
(() => {
  const rows = { '': 'あいうえお', k: 'かきくけこ', s: 'さしすせそ', t: 'たちつてと', n: 'なにぬねの', h: 'はひふへほ', m: 'まみむめも', y: 'や ゆ よ', r: 'らりるれろ', w: 'わゐ ゑを',
    g: 'がぎぐげご', z: 'ざじずぜぞ', d: 'だぢづでど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ' };
  Object.keys(rows).forEach(c => [...rows[c]].forEach((k, i) => { if (k !== ' ') ROM[k] = c + 'aiueo'[i]; }));
  Object.assign(ROM, { し: 'shi', ち: 'chi', つ: 'tsu', ふ: 'fu', じ: 'ji', ぢ: 'ji', づ: 'zu', ゐ: 'i', ゑ: 'e', を: 'o', ん: 'n', ゔ: 'vu',
    ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o', ゎ: 'wa' });
})();
export function romaji(kana) {
  const s = kata2hira(String(kana || '')); let out = '', dbl = false;
  for (const ch of s) {
    if (ch === 'っ') { dbl = true; continue; }
    if (ch === 'ー') { const v = /[aeiou]$/.exec(out); if (v) out += v[0]; continue; }
    if ('ゃゅょ'.includes(ch)) { const v = 'auo'['ゃゅょ'.indexOf(ch)]; out = /(sh|ch|j)i$/.test(out) ? out.slice(0, -1) + v : /i$/.test(out) ? out.slice(0, -1) + 'y' + v : out + 'y' + v; continue; }
    if ('ぁぃぅぇぉ'.includes(ch) && /[^aeiou][aeiou]$/.test(out)) { out = out.slice(0, -1) + ROM[ch]; continue; }   // ふぁ fa、てぃ ti、ゔぁ va
    let r = ROM[ch];
    if (r == null) r = /[a-z0-9]/.test(ch) ? ch : '';   // 英數照抄；漢字與符號略過（讀音本來就是全平假名，這裡只影響沒有讀音、改用曲名算的情況）
    if (dbl && /^[a-z]/.test(r)) out += r[0] === 'c' ? 't' : r[0];
    dbl = false; out += r;
  }
  return out;
}
/* 寬鬆化：兩邊都套，訓令式／ワープロ式／長音寫法不同也對得上 */
export const loose = r => String(r || '').replace(/[^a-z0-9 ]/g, '')
  .replace(/si/g, 'shi').replace(/ti/g, 'chi').replace(/tu/g, 'tsu').replace(/(^|[^sc])hu/g, '$1fu').replace(/[zd]i/g, 'ji').replace(/du/g, 'zu')
  .replace(/sy/g, 'sh').replace(/[tc]y/g, 'ch').replace(/[zj]y/g, 'j').replace(/wo/g, 'o').replace(/m(?=[bp])/g, 'n')
  .replace(/([aeiou])\1+/g, '$1').replace(/ou/g, 'o').replace(/nn/g, 'n').replace(/ /g, '');

/* ---- 別名資料 ---- */
export function ready() {
  if (AL) return Promise.resolve(AL);
  /* 載入失敗後 15 秒內不重抓：歌曲清單每次篩選、選歌視窗每次打字都會來問，離線時以前每按一個鍵就重抓一次 */
  if (!alP && Date.now() - failAt < 15000) return Promise.resolve(null);
  if (!alP) {
    const v = (self.SC_DATA_V || {})['song-alias.js'] || new Date().toISOString().slice(0, 10);
    // 繁簡對照（data/t2s-chars.js，約 14 KB gzip）一起載：載不到就只是少了繁簡互通，不影響別名
    const tv = (self.SC_DATA_V || {})['t2s-chars.js'] || v;
    const tsP = import(new URL('../data/t2s-chars.js?v=' + tv, import.meta.url).href).then(m => { const S = [...m.S]; TS = new Map([...m.T].map((c, i) => [c, S[i]])); }, () => {});
    alP = Promise.all([import(new URL('../data/song-alias.js?v=' + v, import.meta.url).href), tsP])
      .then(([m]) => { AL = m.SONG_ALIAS || {}; cache.clear(); ver++; return AL; })
      .catch(() => { alP = null; failAt = Date.now(); return null; });
  }
  return alP;
}
export const loaded = () => !!AL;
const aliasOf = id => (AL && AL[id]) || '';

/* 一首歌的比對鍵：{ h: 正規化後的全部名稱, r: 寬鬆羅馬拼音 }。base 是呼叫端已有的文字（曲名、作曲…） */
export function prep(id, base) {
  const ck = id + '\u0001' + base, hit = cache.get(ck); if (hit) return hit;
  const a = aliasOf(id), i = a.indexOf('|'), kana = i < 0 ? a : a.slice(0, i), names = i < 0 ? '' : a.slice(i + 1);
  const rom = romaji(kana || norm(base));   // 沒有讀音就用曲名裡的假名
  const h = norm(base + ' ' + names + ' ' + kana), k = { h, r: loose(rom), s: rom.replace(/[^a-z0-9]/g, ''), t: toS(h) };
  cache.set(ck, k);
  return k;
}
export function query(q) {
  const k = norm(q);
  return { k, r: /^[a-z0-9]+$/.test(k) ? loose(k) : '', t: toS(k) };
}
export const match = (key, qq) => !qq.k || key.h.includes(qq.k) || (!!qq.t && !!key.t && key.t.includes(qq.t)) || (!!qq.r && qq.r.length >= 2 && (key.r.includes(qq.r) || key.s.includes(qq.k)));
export const hit = (id, base, q) => match(prep(id, base), typeof q === 'string' ? query(q) : q);

/* ---- 容錯比對（打錯字也找得到）：token-set 比對 ＋ Levenshtein 編輯距離 ----
   做法參考 SYSbuga（github.com/Sbotga/sysbuga）的歌名搜尋：相似度＝0.8 × token-set ＋ 0.2 × 整串編輯距離比，0.6 以上才算像；
   同分取編輯距離小的。程式是這裡自己寫的。用在：歌曲清單「一般比對都沒結果」時的備援、小遊戲打字作答的判定。 */
const SAME = { 131: [388], 388: [131] };   // 同一首歌在遊戲裡有兩個編號（初音ミクの激唱：131 一般、388 是 APPEND 用的另一筆）
export const same = (a, b) => +a === +b || (SAME[+a] || []).indexOf(+b) >= 0;
export const sameIds = id => [+id].concat(SAME[+id] || []);
const SEP = /[\s　・·'’"“”!！?？.,，、。:：;；~〜～\-‐–—_()（）[\]［］「」『』【】/／]+/;
const toks = t => { let x = String(t == null ? '' : t); try { x = x.normalize('NFKC'); } catch (e) {} return kata2hira(x.toLowerCase()).split(SEP).filter(Boolean); };
export function lev(a, b) {
  if (a === b) return 0;
  if (a.length > 80) a = a.slice(0, 80);
  if (b.length > 80) b = b.slice(0, 80);
  if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = new Array(b.length + 1), cur = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i; const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const c = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      cur[j] = v;
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[b.length];
}
const ratio = (a, b) => { const m = Math.max(a.length, b.length); return m ? 1 - lev(a, b) / m : 1; };
/* 兩段文字的相似度：{ s: 0～1, d: 編輯距離 } */
export function sim(a, b) {
  const ta = toks(a), tb = toks(b), A = ta.join(''), B = tb.join('');
  if (!A || !B) return { s: 0, d: Math.max(A.length, B.length) };
  const sb = new Set(tb), sa = new Set(ta);
  const inter = ta.filter((x, i) => sb.has(x) && ta.indexOf(x) === i).sort();
  const onlyA = ta.filter((x, i) => !sb.has(x) && ta.indexOf(x) === i).sort(), onlyB = tb.filter((x, i) => !sa.has(x) && tb.indexOf(x) === i).sort();
  const I = inter.join(''), IA = I + onlyA.join(''), IB = I + onlyB.join('');
  const ts = Math.max(I ? ratio(I, IA) : 0, I ? ratio(I, IB) : 0, ratio(IA, IB));
  const d = lev(A, B);
  return { s: 0.8 * ts + 0.2 * (1 - d / Math.max(A.length, B.length)), d };
}
export const FUZZ_MIN = 0.6;
/* 一首歌拿來比的各種名字：曲名、別名（台服名、英文名、譯名、暱稱）、羅馬拼音 */
function names(id, title) {
  const a = aliasOf(id), i = a.indexOf('|'), kana = i < 0 ? a : a.slice(0, i), al = i < 0 ? [] : a.slice(i + 1).split('|');
  const out = [String(title || '')].concat(al);
  if (kana) { out.push(kana); out.push(romaji(kana)); }
  return out.filter(Boolean);
}
/* 難度縮寫：「ロキ mas」「tyw apd」查詢後面接的難度。單獨打「mas」不算（可能就是曲名的一部分） */
const DIFF_AB = { easy: ['ez', 'easy', 'eas'], normal: ['norm', 'normal', 'nor', 'nm'], hard: ['hard', 'hrd', 'hd'], expert: ['exp', 'expert', 'ex'], master: ['mas', 'master', 'mst', 'ma'], append: ['apd', 'append', 'apnd'] };
const DIFF_OF = {}; Object.keys(DIFF_AB).forEach(d => DIFF_AB[d].forEach(a => { DIFF_OF[a] = d; }));
/* 拆查詢：{ text: 去掉難度縮寫後的字, diff: 難度或 '', id: 「#39」「id39」指定的編號或 0, num: 純數字查詢的數字或 0 } */
export function parse(q) {
  let t = String(q == null ? '' : q).trim(); try { t = t.normalize('NFKC'); } catch (e) {}
  let diff = '';
  const parts = t.split(/\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1].toLowerCase(), first = parts[0].toLowerCase();
    if (DIFF_OF[last]) { diff = DIFF_OF[last]; parts.pop(); } else if (DIFF_OF[first]) { diff = DIFF_OF[first]; parts.shift(); }
  }
  t = parts.join(' ');
  const m = /^(?:#|id[:：]?\s*)(\d{1,4})$/i.exec(t);
  return { text: m ? '' : t, diff, id: m ? +m[1] : 0, num: /^\d{1,4}$/.test(t) ? +t : 0 };
}
/* 依容錯相似度排出最像的歌：list 是 [{ id, title }]，回 [{ x, s, d }]（s ≥ 0.6，高到低，同分距離小的先） */
const rankCache = { k: '', l: null, v: null };
export function rank(q, list, min) {
  const t = typeof q === 'string' ? q : (q && q.text) || '';
  const k = norm(t); if (k.length < 2) return [];
  const ck = k + '\u0001' + ver + '\u0001' + list.length + '\u0001' + (min || '');
  if (rankCache.k === ck && rankCache.l === list) return rankCache.v;
  const out = [];
  for (const x of list) {
    let best = null;
    for (const n of names(x.id, x.title)) { const r = sim(t, n); if (!best || r.s > best.s || (r.s === best.s && r.d < best.d)) best = r; }
    if (best && best.s >= (min || FUZZ_MIN)) out.push({ x, s: best.s, d: best.d });
  }
  out.sort((a, b) => (b.s - a.s) || (a.d - b.d) || (a.x.id - b.x.id));
  rankCache.k = ck; rankCache.l = list; rankCache.v = out;
  return out;
}
/* 把一段輸入認成一首歌（小遊戲打字作答用）：回 { x, how: 'title'|'id'|'fuzzy', s } 或 null
   順序：「#39」指定編號 → 曲名／別名直接相符（純數字也先當曲名，例如「39」「1925」）→ 純數字當編號 → 容錯比對 */
export function resolve(q, list) {
  const p = parse(q); if (!p.text && !p.id) return null;
  const byId = id => list.find(x => +x.id === id) || null;
  if (p.id) { const x = byId(p.id); return x ? { x, how: 'id', s: 1 } : null; }
  const k = norm(p.text); if (!k) return null;
  const exact = list.filter(x => names(x.id, x.title).some(n => norm(n) === k));
  if (exact.length) return { x: exact[0], how: 'title', s: 1 };
  const qq = query(p.text);
  const sub = k.length >= 2 ? list.filter(x => match(prep(x.id, x.title), qq)) : [];
  if (sub.length === 1) return { x: sub[0], how: 'title', s: 1 };
  if (p.num) { const x = byId(p.num); if (x && !sub.length) return { x, how: 'id', s: 1 }; }
  const r = rank(p.text, sub.length ? sub : list);
  if (r.length) return { x: r[0].x, how: sub.length ? 'title' : 'fuzzy', s: r[0].s };
  return sub.length ? { x: sub[0], how: 'title', s: 1 } : null;
}

/* ---- 掛到主程式 ---- */
export function mount(app) {
  if (!app || app.__ssOn) return; app.__ssOn = true;
  const refresh = () => { app._fsKey = null; try { app.setState({ ssV: ver }); } catch (e) {} };
  const need = () => { if (!AL) ready().then(r => { if (r) refresh(); }); };
  // 歌曲清單：先照原本的篩選與排序（不帶關鍵字），再用這裡的比對挑出符合的
  const fs = app._filteredSongs;
  if (typeof fs === 'function') app._filteredSongs = function (s, q) {
    if (!q || /^(?:lv\.?\s*)?\d{1,2}\s*[+＋]$/i.test(q.trim())) return fs.call(this, s, q);   // 「29+」是官方等級搜尋（js/app.js 用 js/offlv.js 處理），不當曲名比
    need();
    /* 「ロキ mas」「tyw apd」：後面的難度縮寫拿掉再比，APPEND 只留有 APPEND 譜面的歌；「#39」直接找編號 39 */
    const full = fs.call(this, s, '');
    /* 整串原樣先比一次：曲名本身就以「ex」「hard」這類字結尾或開頭時，不要被當成難度縮寫拿掉 */
    const qf = query(q), whole = full.filter(x => match(prep(x.id, x.title + ' ' + (x.composer || '')), qf));
    if (whole.length) return whole;
    const p = parse(q), all = full.filter(x => !p.diff || !x.lv || x.lv[p.diff] != null);
    if (p.id) return all.filter(x => +x.id === p.id);
    if (!p.text) return all;
    const qq = query(p.text);
    const hits = all.filter(x => match(prep(x.id, x.title + ' ' + (x.composer || '')), qq));
    if (hits.length) return hits;
    // 純數字（例如「39」）先當曲名比，比不到才當編號
    if (p.num) { const byId = all.filter(x => +x.id === p.num); if (byId.length) return byId; }
    // 都沒有：打錯字的容錯比對，最像的排前面
    return AL ? rank(p.text, all).map(r => r.x) : hits;
  };
  // 摸魚表、指令面板：它們用 normSong(關鍵字) 去比 songHay(歌)，所以這裡把別名與兩種羅馬拼音接在後面
  const sh = app.songHay;
  if (typeof sh === 'function') app.songHay = function (x) {
    const base = sh.call(this, x); if (!x) return base;
    need();
    const k = prep(x.id, (x.t || '') + ' ' + (x.tc || ''));
    return base + ' ' + k.h + ' ' + k.s + ' ' + k.r;
  };
  if (app.state && app.state.sq) refresh();   // 網址帶著搜尋字進站：別名載好之後重算一次
}
