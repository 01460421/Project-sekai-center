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
    const qq = query(q);
    return fs.call(this, s, '').filter(x => match(prep(x.id, x.title + ' ' + (x.composer || '')), qq));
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
