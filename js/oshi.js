/* ---------- 推角專屬頁＋語音鬧鐘／計時器：js/gx.js 點到 [data-oshi] 才載入，畫面全部自己畫（原生 DOM），不佔首屏 ----------
   推角存在 localStorage['sekai-oshi']（角色 id 字串；桌寵等其他功能也讀這個鍵），換推角時發 window 事件 'sekai-oshi'（detail.id）。
   全螢幕覆蓋頁「我的推角」，可以選一到五位推角（localStorage['sekai-oshi-list']＝角色 id 陣列，第一位＝主推＝'sekai-oshi'），一頁整理：
   · 總覽（預設分頁）：推角的近期／即將的卡池與活動（主演、加成）倒數、生日倒數、最新卡、持有率（持卡 app.ownSet()）、
     個人劇情／卡片劇情／區域對話的閱讀進度（劇情閱讀器的已讀紀錄）、相關歌曲；推角主題色開關；推角提醒（接「我的帳號」的偵測訂閱，
     推播／Email 照帳號的通知設定，後端 worker/src/watch.js 的 schedule：gacha_start＋ch、bday、event_start＋chara，預設關）；
     分享圖（js/oshi-share.js，Canvas 自繪，按了才載）
   以下分頁看「目前選中的那一位」（多位時頂部的頭像可以切換）：
   · 卡面：所有卡（主程式的卡片索引 rateCards），可切特訓前後，點卡看大圖、聽招募語音、開卡片劇情
   · 歌曲：有參與演唱的版本（data/karaoke-index.js 的 VOC：每首的演唱版本與歌手），用主播放器播放／隨機播放（強制播推角唱的那個版本）
   · 劇情：個人劇情、主線、推角有活動卡的活動劇情、卡片劇情、區域對話；點了交給主程式的劇情閱讀器（stOpenRow）
   · 生日倒數：生日當天換慶祝樣式（26 人的生日取自 data/bday-party-jp.js 的生日派對日期，寫成常數）
   · 語音合集：素材站 sound/system_live2d/voice（主畫面：生日、節日、季節、登入、週年…）、sound/system/voice（練習、結算、特訓）、
     sound/gacha/get_voice（招募語音）。目錄用 S3 列表（storage.sekai.best，偶爾 500 加 &r=1 重試）抓，不行再試鏡像 storage.pjsk.moe 的 JSON 目錄
   · 提醒：倒數計時器、鬧鐘、活動結束前 N 分鐘；到點播推角語音＋畫面提醒（可加系統通知）。設定存 localStorage['sekai-oshi-alarm']。
     網頁要開著才會響：背景分頁的 setTimeout 會被瀏覽器放慢，所以每 30 秒以內重排一次，回到前景（visibilitychange）時再補判一次。 */

import { describe as errDescribe, box as errBox, show as errShow } from '/js/errmsg.js?v=6b9dfee5d6';   // 錯誤提示：講清楚原因＋重試／回報
const OK = 'sekai-oshi', AK = 'sekai-oshi-alarm';
const S3 = 'https://storage.sekai.best/sekai-jp-assets', MIRROR = 'https://storage.pjsk.moe/sekai-jp-assets';
/* 生日（月, 日）：data/bday-party-jp.js 每一場生日派對的生日當天（日服 26 人齊全），寫成常數免得為了日期載整份派對資料 */
const BDAY = { 1: [8, 11], 2: [5, 9], 3: [10, 27], 4: [1, 8], 5: [4, 14], 6: [10, 5], 7: [3, 19], 8: [12, 6], 9: [3, 2], 10: [7, 26], 11: [11, 12], 12: [5, 25], 13: [5, 17],
  14: [9, 9], 15: [7, 20], 16: [6, 24], 17: [2, 10], 18: [1, 27], 19: [4, 30], 20: [8, 27], 21: [8, 31], 22: [12, 27], 23: [12, 27], 24: [1, 30], 25: [11, 5], 26: [2, 17] };
/* 素材站 sound/system/voice/ 底下的資料夾名（01ichika…26kaito） */
const ROMA = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya', 'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito'];
const UNIT_N = { ln: 'Leo/need', mmj: 'MORE MORE JUMP！', vbs: 'Vivid BAD SQUAD', wxs: 'Wonderlands×Showtime', n25: '25時、Nightcord見。', vs: 'VIRTUAL SINGER' };
const UNIT_KEY = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
const UNITS = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
const unitOf = id => id <= 4 ? 'ln' : id <= 8 ? 'mmj' : id <= 12 ? 'vbs' : id <= 16 ? 'wxs' : id <= 20 ? 'n25' : 'vs';
const c3 = id => String(id).padStart(3, '0');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = n => String(n).padStart(2, '0');
const SV = p => '<svg viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
const st = (w) => ' fill="none" stroke="currentColor" stroke-width="' + (w || 1.9) + '" stroke-linecap="round" stroke-linejoin="round"';
const IC = {
  x: SV('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"' + st(2.1) + '/>'),
  swap: SV('<path d="M7 7h11l-3-3M17 17H6l3 3"' + st() + '/>'),
  play: SV('<path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z" fill="currentColor"/>'),
  stop: SV('<rect x="6" y="6" width="12" height="12" rx="2.2" fill="currentColor"/>'),
  shuffle: SV('<path d="M3.5 7h3.2c2 0 3.2.9 4.3 2.6l2 3c1.1 1.7 2.3 2.4 4.3 2.4h3.2M17.5 4.5 20.5 7l-3 2.5M3.5 17h3.2c1.4 0 2.4-.5 3.2-1.4M13.8 8.4c.8-.9 1.8-1.4 3.2-1.4M17.5 14.5l3 2.5-3 2.5"' + st() + '/>'),
  list: SV('<path d="M4 6.5h11M4 11h11M4 15.5h7"' + st() + '/><path d="M15.5 14v6l4.5-3z" fill="currentColor"/>'),
  bell: SV('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5zM10 20.5a2 2 0 0 0 4 0"' + st() + '/>'),
  cake: SV('<path d="M4 20.5h16M5.5 20.5v-6.5h13v6.5M5.5 16.5c1.5 1 3 1 4.3 0 1.3 1 2.9 1 4.3 0 1.4 1 2.9 1 4.4 0M12 14v-3M12 8.5c-1-1-1-2.2 0-3.5 1 1.3 1 2.5 0 3.5z"' + st(1.7) + '/>'),
  card: SV('<rect x="5" y="3.5" width="14" height="17" rx="2.2"' + st(1.8) + '/><path d="M8.5 15.5l2.5-3 2 2 1.5-1.8 1.5 2.8M9.5 8.5h.01"' + st(1.8) + '/>'),
  note: SV('<path d="M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9V5.5l9-2v11.5a2.5 2.5 0 1 1-2.5-2.5H18"' + st(1.8) + '/>'),
  book: SV('<path d="M12 6.5c-2-1.5-4.6-2-7.5-1.5v13c2.9-.5 5.5 0 7.5 1.5 2-1.5 4.6-2 7.5-1.5V5c-2.9-.5-5.5 0-7.5 1.5zM12 6.5v13"' + st(1.8) + '/>'),
  mic: SV('<rect x="9" y="3.5" width="6" height="11" rx="3"' + st(1.8) + '/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"' + st(1.8) + '/>'),
  clock: SV('<circle cx="12" cy="13" r="7.5"' + st(1.8) + '/><path d="M12 9v4l2.5 2M9.5 2.8h5"' + st(1.8) + '/>'),
  chev: SV('<path d="M9 6l6 6-6 6"' + st(2) + '/>'),
  prev: SV('<path d="M15 6l-6 6 6 6"' + st(2.2) + '/>'),
  next: SV('<path d="M9 6l6 6-6 6"' + st(2.2) + '/>'),
  heart: SV('<path d="M12 20.2s-7.2-4.3-7.2-9.6A4.1 4.1 0 0 1 12 8.1a4.1 4.1 0 0 1 7.2 2.5c0 5.3-7.2 9.6-7.2 9.6z"' + st(1.9) + '/>'),
  grid: SV('<rect x="4" y="4" width="7" height="7" rx="1.6"' + st(1.8) + '/><rect x="13" y="4" width="7" height="7" rx="1.6"' + st(1.8) + '/><rect x="4" y="13" width="7" height="7" rx="1.6"' + st(1.8) + '/><rect x="13" y="13" width="7" height="7" rx="1.6"' + st(1.8) + '/>'),
  share: SV('<path d="M12 15V4M8 8l4-4 4 4M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"' + st(1.9) + '/>'),
};

let A = null;   // 主程式元件（js/app.js）
const tr = s => { try { return A && A._introTr ? A._introTr(s) : s; } catch (e) { return s; } };
const T = s => esc(tr(s));

/* ---------------- 推角設定 ---------------- */
export function getOshi() { try { const v = +localStorage.getItem(OK); return v >= 1 && v <= 26 ? Math.floor(v) : 0; } catch (e) { return 0; } }
/* 多位推角：'sekai-oshi-list'（id 陣列，最多 5 位）；第一位同步寫回 'sekai-oshi'，其他功能（桌寵、電台、結算提醒、週報）照舊只讀主推 */
const LK = 'sekai-oshi-list', OSHI_MAX = 5;
export function getList() {
  const p = getOshi(); let l = [];
  try { l = JSON.parse(localStorage.getItem(LK) || '[]'); } catch (e) {}
  l = (Array.isArray(l) ? l : []).map(Number).filter(v => v >= 1 && v <= 26);
  if (p) l = [p].concat(l.filter(v => v !== p)); else l = [];   // 主推被別的地方清掉＝整串清掉
  return [...new Set(l)].slice(0, OSHI_MAX);
}
function setList(ids) {
  ids = [...new Set((ids || []).map(Number).filter(v => v >= 1 && v <= 26))].slice(0, OSHI_MAX);
  try { if (ids.length) localStorage.setItem(LK, JSON.stringify(ids)); else localStorage.removeItem(LK); } catch (e) {}
  setOshi(ids[0] || 0);
}
function setOshi(id) {
  id = +id || 0;
  try { if (id) localStorage.setItem(OK, String(id)); else localStorage.removeItem(OK); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('sekai-oshi', { detail: { id: id ? String(id) : '' } })); } catch (e) {}
}
const color = id => (A && A.CHARA_COLOR && A.CHARA_COLOR[id]) || '#33ccbb';
function shortName(id) {
  try { const n = A.charShort ? A.charShort(id) : ''; if (n) return tr(n); } catch (e) {}
  return '#' + id;
}
function fullName(id) {
  try { const n = A.charName(id); if (n && n[0] !== '#') return tr(n); } catch (e) {}
  return shortName(id);
}
// 代表色上的字：黑或白，挑對比高的那個
function onColor(hex) {
  const x = parseInt(hex.slice(1), 16), f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = 0.2126 * f(x >> 16 & 255) + 0.7152 * f(x >> 8 & 255) + 0.0722 * f(x & 255);
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#16181d' : '#ffffff';
}
const sdLocal = id => '/img/gx/sd_' + id + '.webp';
/* 代表色常常很淺（鈴、連、雫…）：實心按鈕、開關改用「對頁面底至少 3:1」的版本（淺色主題往黑混、深色主題往白混） */
const rgb = h => { const x = parseInt(String(h).replace('#', ''), 16); return [x >> 16 & 255, x >> 8 & 255, x & 255]; };
const lum = a => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]); };
const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// 深色主題：同 js/gx.js 的判斷（.theme-dark／data-theme，沒指定就跟系統）
function pageDark() {
  const r = document.documentElement, c = r.classList, t = r.getAttribute('data-theme');
  if (c.contains('theme-dark') || c.contains('dark') || t === 'dark') return true;
  if (c.contains('theme-light') || t === 'light') return false;
  try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; }
}
function solid(hex, dark) {
  const c = rgb(hex), ref = rgb(dark ? '#0e1629' : '#f2f3f7'), to = dark ? 255 : 0;
  for (let t = 0; t <= 1.0001; t += 0.04) { const m = c.map(v => v + (to - v) * t); if (con(m, ref) >= 3) return '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }
  return dark ? '#ffffff' : '#000000';
}
function paintVars(node, c) {
  const s = solid(c, pageDark());
  node.style.setProperty('--oc', c); node.style.setProperty('--oc-on0', onColor(c));
  node.style.setProperty('--oc-s', s); node.style.setProperty('--oc-on', onColor(s));
  node.style.setProperty('--oc-t', textOn(c, pageDark()));
}
/* 代表色當文字用（標籤、倒數、連結）：對最深的淺色底（卡片底、淡色底）至少 4.6:1（WCAG AA），淺色主題往黑混、深色往白混 */
function textOn(hex, dark) {
  const c = rgb(hex), ref = rgb(dark ? '#1f2a44' : '#e6e9f0'), to = dark ? 255 : 0;
  for (let t = 0; t <= 1.0001; t += 0.03) { const m = c.map(v => v + (to - v) * t); if (con(m, ref) >= 4.6) return '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }
  return dark ? '#ffffff' : '#000000';
}

/* ---------------- 生日 ---------------- */
function bdayInfo(id, now) {
  const b = BDAY[id]; if (!b) return null;
  const d = new Date(now || Date.now()), today = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let next = new Date(d.getFullYear(), b[0] - 1, b[1]);
  if (next < today) next = new Date(d.getFullYear() + 1, b[0] - 1, b[1]);
  return { m: b[0], d: b[1], days: Math.round((next - today) / 86400000), today: next.getTime() === today.getTime() };
}

/* ---------------- 等主程式的資料 ---------------- */
function waitFor(fn, ms) {
  return new Promise(res => {
    const t0 = Date.now();
    const tick = () => { let v = null; try { v = fn(); } catch (e) {} if (v) return res(v); if (Date.now() - t0 > (ms || 20000) || (navigator.onLine === false && Date.now() - t0 > 4000)) return res(null); setTimeout(tick, 150); };   // 離線：快取裡沒有就別讓人等滿 20 秒（4 秒就放棄）
    tick();
  });
}
const D = { cards: null, songs: null, voc: null, stories: null, ev: null };
function needCards() {
  if (D.cards) return Promise.resolve(D.cards);
  try { A.loadCards(); } catch (e) {}
  return waitFor(() => (A.state.rateCards || []).length ? A.state.rateCards : null).then(v => (D.cards = v));
}
function needSongs() {
  if (D.songs) return Promise.resolve(D.songs);
  try { A.loadSongs(); } catch (e) {}
  return waitFor(() => (A.state.songs || []).length ? A.state.songs : null).then(v => (D.songs = v));
}
function needVoc() {
  if (D.voc) return Promise.resolve(D.voc);
  const u = window.scData ? window.scData('karaoke-index.js') : new URL('/data/karaoke-index.js', location.origin).href;
  return import(u).then(m => (D.voc = m.VOC || {})).catch(() => null);
}
function needStories() {
  if (D.stories) return Promise.resolve(D.stories);
  try { A.loadStories(); } catch (e) {}
  return waitFor(() => A.state.stories || null, 25000).then(v => (D.stories = v));
}
function needEv() {
  if (D.ev) return Promise.resolve(D.ev);
  let p = null; try { p = A.loadEvInfo(); } catch (e) {}
  // loadEvInfo 自己回 null＝這次確定沒載到：之前還會再空等 15 秒（離線 4 秒）才顯示結果
  return Promise.resolve(p).then(v => v || (p ? null : waitFor(() => A.state.evInfo || null, 15000))).then(v => (D.ev = v));
}

/* ---------------- 素材站目錄（S3 列表 → 鏡像 JSON 目錄） ---------------- */
/* 之前這兩支目錄請求沒有逾時：素材站卡住不回時「語音清單載入中…」會一直轉。逾時就不再試同一站的另外兩個網址，直接換鏡像 */
const tmo = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
const dirCache = {};
async function s3List(prefix) {
  const files = [], dirs = [];
  let token = '', page = 0;
  do {
    let txt = '';
    for (const r of ['', '&r=1', '&r=2']) {
      try {
        const res = await fetch(S3 + '/?list-type=2&delimiter=/&prefix=' + encodeURIComponent(prefix) + (token ? '&continuation-token=' + encodeURIComponent(token) : '') + r, tmo(8000));
        if (res.ok) { txt = await res.text(); if (/ListBucketResult/.test(txt)) break; }
      } catch (e) { if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw e; }
      txt = '';
    }
    if (!txt) throw new Error('list');
    const x = new DOMParser().parseFromString(txt, 'application/xml');
    x.querySelectorAll('Contents > Key').forEach(k => files.push(k.textContent.slice(prefix.length)));
    x.querySelectorAll('CommonPrefixes > Prefix').forEach(k => dirs.push(k.textContent.slice(prefix.length).replace(/\/$/, '')));
    const tr0 = x.querySelector('IsTruncated'), nt = x.querySelector('NextContinuationToken');
    token = tr0 && tr0.textContent === 'true' && nt ? nt.textContent : '';
  } while (token && ++page < 6);
  return { base: S3, files, dirs };
}
async function mirrorList(prefix) {
  const r = await fetch(MIRROR + '/' + prefix, tmo(10000));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json(), str = a => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string');   // 形狀不對（不是陣列、沒有 name）就當空的，不要丟例外或混進 undefined
  if (!j || typeof j !== 'object') throw new Error('shape');
  return { base: MIRROR, files: str((Array.isArray(j.files) ? j.files : []).map(f => f && f.name)), dirs: str(j.directories) };
}
function listDir(prefix) {
  if (!dirCache[prefix]) dirCache[prefix] = s3List(prefix).catch(() => mirrorList(prefix)).catch(() => { delete dirCache[prefix]; return { base: S3, files: [], dirs: [], fail: 1 }; });   // fail：兩站都抓不到（跟「目錄是空的」分開，呼叫端才不會說成「沒有語音」）
  return dirCache[prefix];
}

/* ---------------- 語音清單 ---------------- */
const VCAT = [['bd', '生日'], ['bdo', '祝其他角色生日'], ['logbo', '登入獎勵'], ['holiday', '節日'], ['season', '季節'], ['anniv', '週年'], ['part', '主畫面互動'], ['sys', '練習 · 結算 · 特訓'], ['gacha', '招募語音'], ['etc', '其他']];
const SEASON = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
const SYS_N = { practice: '練習', training: '特訓', result: '結算畫面', result_clear: '過關', result_allperfect: 'ALL PERFECT', result_fullcombo: 'FULL COMBO', fullcombo: 'FULL COMBO', result_failed: '失敗' };
const VS_UNIT = { light_sound: 'Leo/need', idol: 'MMJ', street: 'VBS', theme_park: 'WxS', school_refusal: '25時', piapro: 'VS', band: 'Leo/need', night: '25時', wonder: 'WxS' };
const voiceCache = {};
function voices(id) {
  if (voiceCache[id]) return voiceCache[id];
  voiceCache[id] = (async () => {
    const me = c3(id), out = [];
    let bad = 0;   // 有目錄沒抓到：這次的清單不完整，只記一分鐘（之前只抓到一部分也會整場沿用，缺的分類要重新整理才回得來）
    const add = (cat, url, label, sort) => out.push({ cat, url, label, sort: sort || label });
    const vsTag = n => { const m = new RegExp('_' + me + '_([a-z_]+?)_\\d').exec(n) || new RegExp('_' + me + '_([a-z_]+)\\.mp3$').exec(n); return m && VS_UNIT[m[1]] ? '（' + VS_UNIT[m[1]] + '）' : ''; };
    // 主畫面語音：voicepack_<id>（虛擬歌手 21 是 voicepack_21_<團>）＋週年 voicepack_anniv_<id>_<年>
    const root = await listDir('sound/system_live2d/voice/'); bad |= root.fail;
    const packs = root.dirs.filter(d => new RegExp('^voicepack_' + id + '(_[a-z_]+)?$').test(d) || new RegExp('^voicepack_anniv_' + id + '_\\d{4}$').test(d));
    const lists = await Promise.all(packs.map(p => listDir('sound/system_live2d/voice/' + p + '/').then(l => ({ p, l }))));
    const n = {};
    const num = k => (n[k] = (n[k] || 0) + 1);
    lists.forEach(({ p, l }) => { bad |= l.fail; l.files.filter(f => /\.mp3$/.test(f)).sort().forEach(f => {
      const url = l.base + '/sound/system_live2d/voice/' + p + '/' + f, nm = f.replace(/^system_/, '').replace(/\.mp3$/, '');
      const ty = nm.split('_')[0], tag = vsTag(f);
      if (ty === 'birthday') {
        const who = +(/^birthday_(\d{3})/.exec(nm) || [])[1], yr = (/add(\d{4})/.exec(nm) || [])[1] || '';
        if (who === id) add('bd', url, tr('生日') + ' ' + num('bd') + tag + (yr ? ' · ' + yr : ''));
        else if (who >= 1 && who <= 26) add('bdo', url, shortName(who) + (yr ? ' · ' + yr : ''), c3(who) + yr + nm);
        else add('etc', url, tr('其他') + ' ' + num('etc'));
      } else if (ty === 'logbo') add('logbo', url, tr('登入獎勵') + ' ' + num('logbo') + tag);
      else if (ty === 'holiday') add('holiday', url, tr('節日') + ' ' + num('holiday') + tag);
      else if (SEASON[ty]) add('season', url, tr(SEASON[ty]) + ' ' + num(ty) + tag, ty.length + ty + nm);
      else if (ty === 'anniversary' || ty === '3rdaniv') { const yr = (/add(\d{4})/.exec(nm) || [])[1] || ''; add('anniv', url, tr('週年') + ' ' + num('anniv') + (yr ? ' · ' + yr : '')); }
      else if (ty === 'partvoice') add('part', url, tr('互動') + ' ' + num('part') + tag);
      else add('etc', url, tr('其他') + ' ' + num('etc') + tag);
    }); });
    // 遊戲系統語音：sound/system/voice/<NN><名字>/
    const sd = pad(id) + ROMA[id], sl = await listDir('sound/system/voice/' + sd + '/'); bad |= sl.fail;
    sl.files.filter(f => /\.mp3$/.test(f)).sort().forEach(f => {
      const nm = f.replace(/^system_/, '').replace(/\.mp3$/, ''), ty = nm.slice(0, nm.indexOf('_' + me));
      const lb = SYS_N[ty] || ty;
      add('sys', sl.base + '/sound/system/voice/' + sd + '/' + f, tr(lb) + ' ' + num('sys:' + ty) + vsTag(f), ty + nm);
    });
    // 招募語音：sound/gacha/get_voice/res<id>_noXXX/（目錄名＝卡片素材名）
    const gl = await listDir('sound/gacha/get_voice/'); bad |= gl.fail;
    const cards = {}; (D.cards || []).forEach(c => { cards[c[8]] = c; });
    gl.dirs.filter(d => d.indexOf('res' + me + '_') === 0).forEach(d => {
      const c = cards[d];
      add('gacha', gl.base + '/sound/gacha/get_voice/' + d + '/' + d + '.mp3', c ? c[7] : d, d);
    });
    out.sort((a, b) => a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0);
    if (!out.length) delete voiceCache[id];
    else if (bad) { const pr = voiceCache[id]; setTimeout(() => { if (voiceCache[id] === pr) delete voiceCache[id]; }, 60000); }
    out.bad = bad;   // 清單不完整：「找不到生日語音」要改說抓不到
    return out;
  })().catch(() => { delete voiceCache[id]; return []; });   // 中途丟例外：不要留一個永遠失敗的 Promise
  return voiceCache[id];
}
// 一定能播的保底：主畫面的登入語音（虛擬歌手的檔名多了團名）
function fallbackVoices(id) {
  const me = c3(id);
  if (id === 21) return [1, 2, 3].map(i => S3 + '/sound/system_live2d/voice/voicepack_21_piapro/system_logbo_021_piapro_00' + i + '.mp3');
  if (id > 21) return [1, 2, 3].map(i => S3 + '/sound/system_live2d/voice/voicepack_' + id + '/system_logbo_' + me + '_piapro_00' + i + '.mp3');
  return [1, 2, 3].map(i => S3 + '/sound/system_live2d/voice/voicepack_' + id + '/system_logbo_' + me + '_00' + i + '.mp3');
}

/* ---------------- 播語音（播之前停掉主播放器） ---------------- */
let VA = null, vaUrl = '', vaDone = null;
function stopVoice() {
  const a = VA; VA = null; vaUrl = '';
  if (a) { try { a.pause(); a.src = ''; } catch (e) {} }
  const f = vaDone; vaDone = null; if (f) f();
}
function playVoice(url, done) {
  stopVoice();
  try { A._killAudio(); A.setState({ playAbn: '' }); } catch (e) {}
  try { A.stStopVoice && A.stStopVoice(); } catch (e) {}
  const a = new Audio(url);
  VA = a; vaUrl = url; vaDone = done || null;
  a.onended = () => { if (VA === a) stopVoice(); };
  a.onerror = () => { const er = a.error; if (VA === a && er) { stopVoice(); errShow(er, { what: '語音', src: '素材站', title: '語音檔抓不到', hint: '語音來自外部素材站，可能暫時連不上；稍後再試。' }); } };
  return a.play().then(() => true).catch(() => { if (VA === a) stopVoice(); return false; });
}

/* ---------------- 樣式 ---------------- */
const CSS = `
html.oshi-open,html.oshi-open body{overflow:hidden}
.oshi{position:fixed;inset:0;z-index:9300;display:flex;flex-direction:column;background:var(--bg,#f2f3f7);color:var(--text);font-family:inherit;
  --oc-t:color-mix(in oklab,var(--oc) 45%,var(--text));--oc-tint:color-mix(in oklab,var(--oc) 13%,var(--card));--oc-line:color-mix(in oklab,var(--oc) 45%,var(--border));animation:oshiIn .22s ease-out}
@keyframes oshiIn{from{opacity:0;transform:translateY(10px)}}
.oshi *{box-sizing:border-box}
.oshi :where(button){font:inherit;color:inherit}
.oshi svg{width:18px;height:18px;flex:none}
.os-top{flex:none;display:flex;align-items:center;gap:8px;padding:8px max(12px,env(safe-area-inset-right)) 8px max(12px,env(safe-area-inset-left));padding-top:max(8px,env(safe-area-inset-top));
  border-bottom:1px solid var(--border);background:color-mix(in oklab,var(--card) 88%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
.os-top b{flex:1;min-width:0;font-size:15px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.os-ib{width:40px;height:40px;flex:none;display:grid;place-items:center;border:1px solid var(--border);border-radius:12px;background:var(--card);cursor:pointer}
.os-ib:hover{border-color:var(--oc-line)}
.os-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;padding:0 13px;border:1px solid var(--border);border-radius:12px;background:var(--card);font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
.os-btn:hover{border-color:var(--oc-line)}
.os-btn.p{background:var(--oc-s);border-color:transparent;color:var(--oc-on)}
.os-btn.p:hover{filter:brightness(1.05)}
.os-btn:disabled{opacity:.45;cursor:default}
.os-btn svg{width:16px;height:16px}
.oshi :is(button,input,select):focus-visible{outline:2px solid var(--oc-t);outline-offset:2px}
.os-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.os-wrap{max-width:1080px;margin:0 auto;padding:16px 16px calc(40px + env(safe-area-inset-bottom))}
.os-hero{position:relative;display:flex;gap:16px;align-items:stretch;padding:16px;border:1px solid var(--oc-line);border-radius:20px;overflow:hidden;
  background:linear-gradient(135deg,color-mix(in oklab,var(--oc) 24%,var(--card)),var(--card) 62%)}
.os-art{flex:none;width:150px;aspect-ratio:3/4;border-radius:14px;overflow:hidden;background:color-mix(in oklab,var(--oc) 22%,var(--card-2))}
.os-art img{width:100%;height:100%;object-fit:cover;object-position:center 8%;display:block}
.os-ht{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
.os-unit{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:var(--text-3)}
.os-unit img{width:20px;height:20px;object-fit:contain}
.os-ht h2{margin:0;font-size:clamp(22px,4vw,30px);font-weight:900;line-height:1.15;color:var(--text);word-break:keep-all;overflow-wrap:anywhere}
.os-ht h2 i{display:block;width:48px;height:4px;margin-top:8px;border-radius:4px;background:var(--oc);font-size:0}
.os-stats{display:flex;flex-wrap:wrap;gap:6px}
.os-stats span{padding:3px 9px;border-radius:var(--r-pill);background:var(--oc-tint);color:var(--oc-t);font-size:12px;font-weight:800}
.os-bd{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:auto;padding:10px 12px;border-radius:14px;background:color-mix(in oklab,var(--card) 80%,transparent);border:1px solid var(--border)}
.os-bd>svg{width:22px;height:22px;color:var(--oc-t)}
.os-bd .t{flex:1;min-width:120px;font-size:13px;color:var(--text-2);line-height:1.45}
.os-bd .t b{display:block;font-size:20px;font-weight:900;color:var(--text);font-variant-numeric:tabular-nums}
.os-bd.today{border-color:var(--oc);background:linear-gradient(120deg,color-mix(in oklab,var(--oc) 30%,var(--card)),color-mix(in oklab,var(--oc) 10%,var(--card)));box-shadow:0 10px 30px -14px var(--oc)}
.os-bd.today .t b{color:var(--oc-t)}
.os-conf{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.os-conf i{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;opacity:.85;animation:osFall linear infinite}
@keyframes osFall{to{transform:translateY(420px) rotate(540deg)}}
.os-tabs{position:sticky;top:0;z-index:2;display:flex;gap:6px;margin:14px -16px 12px;padding:8px 16px;overflow-x:auto;scrollbar-width:none;background:var(--bg,#f2f3f7)}
.os-tabs::-webkit-scrollbar{display:none}
.os-tab{display:inline-flex;align-items:center;gap:6px;flex:none;min-height:38px;padding:0 14px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);font-size:13.5px;font-weight:800;color:var(--text-2);cursor:pointer}
.os-tab[aria-selected="true"]{background:var(--oc-s);border-color:transparent;color:var(--oc-on)}
.os-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.os-bar .grow{flex:1;min-width:0;font-size:13px;color:var(--text-3);font-weight:700}
.os-seg{display:inline-flex;padding:3px;border:1px solid var(--border);border-radius:12px;background:var(--card)}
.os-seg button{min-height:32px;padding:0 12px;border:0;border-radius:9px;background:transparent;font-size:12.5px;font-weight:800;color:var(--text-2);cursor:pointer}
.os-seg button[aria-pressed="true"]{background:var(--oc-tint);color:var(--oc-t)}
.os-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.os-chip{min-height:32px;padding:0 11px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);font-size:12.5px;font-weight:700;color:var(--text-2);cursor:pointer}
.os-chip[aria-pressed="true"]{border-color:var(--oc-line);background:var(--oc-tint);color:var(--oc-t);font-weight:800}
.os-chip small{margin-left:4px;opacity:.7;font-weight:700}
.os-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,104px),1fr));gap:10px}
.os-card{display:flex;flex-direction:column;padding:0;border:1px solid var(--border);border-radius:14px;background:var(--card);overflow:hidden;cursor:pointer;text-align:left;transition:transform .18s}
.os-card:hover{transform:translateY(-2px);border-color:var(--oc-line)}
.os-card .im{position:relative;aspect-ratio:1;background:var(--card-2)}
.os-card img{width:100%;height:100%;object-fit:cover;display:block}
.os-card .r{position:absolute;left:5px;top:5px;padding:1px 6px;border-radius:var(--r-pill);background:rgba(12,16,28,.62);color:#fff;font-size:10.5px;font-weight:800}
.os-card .n{padding:6px 8px 8px;font-size:11.5px;font-weight:700;line-height:1.35;color:var(--text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:3.1em}
.os-more{display:flex;justify-content:center;margin-top:14px}
.os-empty{padding:28px 12px;text-align:center;color:var(--text-3);font-size:13px;line-height:1.7}
.os-load{display:flex;align-items:center;justify-content:center;gap:10px;padding:28px 12px;color:var(--text-3);font-size:13px}
.os-load::before{content:"";width:16px;height:16px;border-radius:50%;border:2px solid var(--border);border-top-color:var(--oc-t);animation:osSpin .8s linear infinite}
@keyframes osSpin{to{transform:rotate(360deg)}}
.os-songs{display:flex;flex-direction:column;gap:8px}
.os-song{display:flex;align-items:center;gap:10px;padding:8px 10px 8px 8px;border:1px solid var(--border);border-radius:14px;background:var(--card);min-width:0}
.os-song img{width:52px;height:52px;flex:none;border-radius:10px;object-fit:cover;background:var(--card-2)}
.os-song .t{flex:1;min-width:0}
.os-song .t b{display:block;font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.os-song .t span{display:block;font-size:11.5px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.os-song .v{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}
.os-song .v button{min-height:24px;padding:0 8px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);font-size:11px;font-weight:700;color:var(--text-2);cursor:pointer}
.os-song .v button[aria-pressed="true"]{border-color:var(--oc-line);color:var(--oc-t);background:var(--oc-tint)}
.os-play{width:40px;height:40px;flex:none;display:grid;place-items:center;border:0;border-radius:50%;background:var(--oc-s);color:var(--oc-on);cursor:pointer}
.os-play svg{width:16px;height:16px}
.os-sec{margin:0 0 18px}
.os-sec h3{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:14px;font-weight:900}
.os-sec h3 svg{color:var(--oc-t)}
.os-sec h3 small{font-size:12px;color:var(--text-3);font-weight:700}
.os-rows{display:flex;flex-direction:column;gap:8px}
.os-row{display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid var(--border);border-radius:14px;background:var(--card);min-width:0}
.os-row>img{width:44px;height:44px;flex:none;border-radius:10px;object-fit:cover;background:var(--card-2)}
.os-row>img.logo{width:72px;height:36px;object-fit:contain;background:transparent}
.os-row .t{flex:1;min-width:0}
.os-row .t b{display:block;font-size:13.5px;font-weight:800;line-height:1.35;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.os-row .t span{display:block;font-size:11.5px;color:var(--text-3);margin-top:2px}
.os-eps{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
.os-ep{min-height:30px;padding:0 10px;border:1px solid var(--border);border-radius:10px;background:var(--card-2);font-size:12px;font-weight:700;color:var(--text);cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.os-ep:hover{border-color:var(--oc-line);color:var(--oc-t)}
.os-ep.rd::after{content:"";display:inline-block;width:6px;height:6px;margin-left:6px;border-radius:50%;background:var(--oc-s);vertical-align:1px}
.os-vgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:8px}
.os-vc{display:flex;align-items:center;gap:8px;min-height:42px;padding:6px 10px;border:1px solid var(--border);border-radius:12px;background:var(--card);font-size:12.5px;font-weight:700;text-align:left;cursor:pointer;min-width:0}
.os-vc span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.os-vc i{width:26px;height:26px;flex:none;display:grid;place-items:center;border-radius:50%;background:var(--oc-tint);color:var(--oc-t)}
.os-vc i svg{width:12px;height:12px}
.os-vc.on{border-color:var(--oc);background:var(--oc-tint)}
.os-vc.on i{background:var(--oc-s);color:var(--oc-on)}
.os-vc.al{box-shadow:inset 0 0 0 1.5px var(--oc-line)}
.os-vnow{position:sticky;bottom:10px;z-index:2;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px;padding:8px 10px;border:1px solid var(--oc-line);border-radius:14px;background:color-mix(in oklab,var(--card) 92%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 10px 28px -14px rgba(0,0,0,.4)}
.os-vnow b{flex:1;min-width:120px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.os-note{font-size:12px;color:var(--text-3);line-height:1.65;margin:0 0 12px}
.os-panels{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.os-pn{padding:14px;border:1px solid var(--border);border-radius:16px;background:var(--card);min-width:0}
.os-pn h3{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:14px;font-weight:900}
.os-pn h3 svg{color:var(--oc-t)}
.os-big{font-size:clamp(34px,9vw,48px);font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:.02em;line-height:1.1;margin:2px 0 10px;color:var(--text)}
.os-big.run{color:var(--oc-t)}
.os-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
.os-line label{font-size:13px;font-weight:700;color:var(--text-2)}
.os-in{min-height:38px;padding:0 10px;border:1px solid var(--border);border-radius:10px;background:var(--card-2);color:var(--text);font:inherit;font-size:14px;font-weight:700;min-width:0}
.os-in[type=number]{width:84px}
.os-sw{display:flex;align-items:center;gap:10px;min-height:36px;font-size:13px;font-weight:700;cursor:pointer}
.os-sw input{position:absolute;opacity:0;width:1px;height:1px}
.os-sw i{position:relative;width:46px;height:28px;flex:none;border-radius:999px;background:var(--border-2,#c7cbd6);transition:background .2s}
.os-sw i::after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
.os-sw input:checked+i{background:var(--oc-s)}
.os-sw input:checked+i::after{transform:translateX(18px)}
.os-sw input:focus-visible+i{outline:2px solid var(--oc-t);outline-offset:2px}
.os-sub{font-size:12px;color:var(--text-3);line-height:1.6}
.os-sub b{color:var(--text)}
.os-pick{display:flex;flex-direction:column;gap:16px}
.os-pick h3{margin:0 0 8px;font-size:13px;font-weight:900;color:var(--text-2)}
.os-pg{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,86px),1fr));gap:8px}
.os-pk{display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 4px 9px;border:1px solid var(--border);border-radius:14px;background:var(--card);cursor:pointer;font-size:12.5px;font-weight:800;border-bottom:3px solid var(--c)}
.os-pk img{width:56px;height:56px;object-fit:contain}
.os-pk[aria-pressed="true"]{background:color-mix(in oklab,var(--c) 18%,var(--card));border-color:var(--c)}
.os-pk:hover img{animation:osBob .6s ease-in-out}
@keyframes osBob{50%{transform:translateY(-4px)}}
.os-lb{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;background:rgba(8,10,18,.92);color:#fff;animation:oshiIn .18s ease-out}
.os-lb[hidden]{display:none}
.os-lb-im{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:12px}
.os-lb-im img{max-width:100%;max-height:100%;object-fit:contain;border-radius:12px;box-shadow:0 20px 60px -20px #000}
.os-lb-bar{flex:none;display:flex;flex-direction:column;gap:8px;padding:12px 16px calc(14px + env(safe-area-inset-bottom));background:rgba(0,0,0,.35)}
.os-lb-bar b{font-size:15px;font-weight:800}
.os-lb-bar span{font-size:12px;opacity:.8}
.os-lb-bar .row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.os-lb .os-btn{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);color:#fff}
.os-lb .os-btn.p{background:var(--oc);color:var(--oc-on0);border-color:transparent}
.os-lb .os-seg{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.2)}
.os-lb .os-seg button{color:rgba(255,255,255,.8)}
.os-lb .os-seg button[aria-pressed="true"]{background:rgba(255,255,255,.2);color:#fff}
.os-lb-nav{position:absolute;top:50%;width:44px;height:44px;margin-top:-44px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
.os-lb-nav.l{left:10px}.os-lb-nav.r{right:10px}
.os-lb-x{position:absolute;top:max(10px,env(safe-area-inset-top));right:10px;width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;cursor:pointer}
.os-toast{position:absolute;left:50%;bottom:calc(22px + env(safe-area-inset-bottom));z-index:8;max-width:calc(100% - 32px);transform:translate(-50%,20px);opacity:0;pointer-events:none;display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:14px;background:var(--text);color:var(--card);font-size:13px;font-weight:700;transition:opacity .2s,transform .2s}
.os-toast.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.os-toast button{min-height:30px;padding:0 10px;border:0;border-radius:9px;background:var(--oc);color:var(--oc-on0);font-size:12px;font-weight:800;cursor:pointer}
.os-alert{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));z-index:9600;width:min(380px,calc(100vw - 24px));transform:translateX(-50%);display:flex;gap:12px;align-items:center;padding:14px;
  border:2px solid var(--oc);border-radius:20px;background:var(--card);color:var(--text);box-shadow:0 24px 60px -18px rgba(0,0,0,.5);font-family:inherit;animation:osAlert .45s cubic-bezier(.34,1.5,.5,1)}
.os-alert *{box-sizing:border-box}
.os-alert img{width:64px;height:64px;flex:none;object-fit:contain;animation:osBob 1.1s ease-in-out infinite}
.os-alert .t{flex:1;min-width:0}
.os-alert .t b{display:block;font-size:15px;font-weight:900}
.os-alert .t span{display:block;font-size:12.5px;color:var(--text-2);margin-top:2px;line-height:1.5}
.os-alert .bt{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.os-alert button{min-height:34px;padding:0 12px;border:1px solid var(--border);border-radius:10px;background:var(--card-2);color:var(--text);font:inherit;font-size:12.5px;font-weight:800;cursor:pointer}
.os-alert button.p{background:var(--oc-s);border-color:transparent;color:var(--oc-on)}
@keyframes osAlert{from{opacity:0;transform:translate(-50%,30px) scale(.94)}}
.os-focus{display:flex;gap:6px;margin:0 0 10px;overflow-x:auto;scrollbar-width:none}
.os-focus::-webkit-scrollbar{display:none}
.os-focus button{display:inline-flex;align-items:center;gap:6px;flex:none;min-height:44px;padding:0 12px 0 4px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);font-size:13px;font-weight:800;color:var(--text-2);cursor:pointer}
.os-focus button img{width:34px;height:34px;object-fit:contain;border-radius:50%;background:color-mix(in oklab,var(--c) 22%,var(--card-2))}
.os-focus button small{font-size:11px;font-weight:700;color:var(--text-3)}
.os-focus button[aria-pressed="true"]{border-color:var(--c);background:color-mix(in oklab,var(--c) 14%,var(--card));color:var(--text)}
.os-pk{position:relative}
.os-pk em{position:absolute;top:4px;right:4px;min-width:20px;height:20px;padding:0 5px;border-radius:var(--r-pill);background:var(--oc-s);color:var(--oc-on);font-size:11px;font-style:normal;font-weight:900;line-height:20px}
.os-pbar{position:sticky;bottom:0;z-index:2;display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 -4px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));border:1px solid var(--oc-line);border-radius:16px;background:color-mix(in oklab,var(--card) 94%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 10px 28px -14px rgba(0,0,0,.4)}
.os-pbar span{flex:1;min-width:140px;font-size:13px;font-weight:700;color:var(--text-2)}
.os-pbar .os-btn{min-height:44px}
.os-fold{margin:0 0 10px;border:1px solid var(--border);border-radius:16px;background:var(--card);overflow:hidden}
.os-fold>summary{display:flex;align-items:center;gap:8px;min-height:48px;padding:0 14px;cursor:pointer;list-style:none;font-size:14.5px;font-weight:900}
.os-fold>summary::-webkit-details-marker{display:none}
.os-fold>summary>svg:first-child{color:var(--oc-t)}
.os-fold>summary span{flex:none}
.os-fold>summary small{flex:1;min-width:0;text-align:right;font-size:12.5px;font-weight:700;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.os-fold>summary>svg:last-child{width:16px;height:16px;color:var(--text-3);transition:transform .18s}
.os-fold[open]>summary>svg:last-child{transform:rotate(90deg)}
.os-fold>summary:focus-visible{outline:2px solid var(--oc-t);outline-offset:-2px}
.os-fb{padding:0 12px 12px}
.os-fb>.os-load,.os-fb>.os-empty{padding:16px 8px}
.os-tls{display:flex;flex-direction:column;gap:8px}
.os-tl{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:8px 10px;border:1px solid var(--border);border-radius:14px;background:var(--card-2);text-align:left;min-width:0}
button.os-tl{cursor:pointer}
button.os-tl:hover{border-color:var(--oc-line)}
.os-tl>img.logo{width:64px;height:32px;flex:none;object-fit:contain}
.os-tl .sds{display:flex;flex:none;width:64px;justify-content:center}
.os-tl .sds img{width:34px;height:34px;object-fit:contain;border-radius:50%;background:color-mix(in oklab,var(--c) 22%,var(--card));margin-left:-10px;border:2px solid var(--card-2)}
.os-tl .sds img:first-child{margin-left:0}
.os-tl .t{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.os-tl .t b{font-size:13.5px;font-weight:800;line-height:1.35;color:var(--text);overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.os-tl .t>span:last-child{font-size:12px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.os-tl .tg{align-self:flex-start;font-size:11.5px;font-weight:800;color:var(--text-2)}
.os-tl .tg.ld{color:var(--oc-t)}
.os-cd{flex:none;max-width:42%;text-align:right;font-size:12.5px;font-weight:800;color:var(--text-2);font-variant-numeric:tabular-nums;line-height:1.3}
.os-cd.on{color:var(--oc-t)}
.os-pcs{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:10px}
.os-pc{padding:12px;border:1px solid var(--border);border-top:3px solid var(--c);border-radius:14px;background:var(--card-2);min-width:0}
.os-pc .hd{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.os-pc .hd img{width:42px;height:42px;flex:none;object-fit:contain;border-radius:50%;background:color-mix(in oklab,var(--c) 22%,var(--card))}
.os-pc .hd b{display:block;font-size:14.5px;font-weight:900}
.os-pc .hd small{display:block;font-size:12.5px;color:var(--text-3);font-variant-numeric:tabular-nums}
.os-pc .nw{display:flex;align-items:center;gap:10px;width:100%;min-height:52px;padding:6px 8px;margin-bottom:8px;border:1px solid var(--border);border-radius:12px;background:var(--card);text-align:left;cursor:pointer}
.os-pc .nw img{width:44px;height:44px;flex:none;border-radius:8px;object-fit:cover;background:var(--card-2)}
.os-pc .nw span{flex:1;min-width:0}
.os-pc .nw small{display:block;font-size:11.5px;font-weight:700;color:var(--text-3)}
.os-pc .nw b{display:block;font-size:13px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.os-pc .nw svg{color:var(--text-3)}
.os-pc .bars{list-style:none;margin:0;padding:0;display:grid;gap:7px}
.os-pc .bars li{display:grid;grid-template-columns:5.2em 1fr auto;align-items:center;gap:8px;font-size:13px;min-height:22px}
.os-pc .bars li span{color:var(--text-2);font-weight:700}
.os-pc .bars li i{height:7px;border-radius:99px;background:color-mix(in oklab,var(--text) 10%,transparent);position:relative;overflow:hidden}
.os-pc .bars li i::after{content:"";position:absolute;inset:0 auto 0 0;width:var(--p);border-radius:inherit;background:var(--oc-s)}
.os-pc .bars li b{font-size:12.5px;font-weight:800;font-variant-numeric:tabular-nums;text-align:right;min-width:4.5em}
.os-pc .bars li .os-lnk{grid-column:2/4;justify-self:start}
.os-lnk{display:inline;min-height:0;padding:0;border:0;background:none;color:var(--oc-t);font:inherit;font-size:13px;font-weight:800;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.os-fb h4{margin:14px 0 4px;font-size:13px;font-weight:900;color:var(--text-2)}
.os-fb .os-sw{align-items:flex-start;min-height:48px;padding:6px 0}
.os-fb .os-sw i{margin-top:2px}
.os-fb .os-sw span{display:flex;flex-direction:column;gap:2px;font-size:14px;font-weight:800}
.os-fb .os-sw small{font-size:12.5px;font-weight:600;color:var(--text-3);line-height:1.5}
.os-fb .os-sw input:disabled+i{opacity:.45}
.os-shv{position:absolute;inset:0;z-index:6;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,10,18,.78);animation:oshiIn .18s ease-out}
.os-shv[hidden]{display:none}
.os-shc{display:flex;flex-direction:column;gap:12px;max-width:min(440px,100%);max-height:100%;padding:14px;border-radius:18px;background:var(--card)}
.os-shc img{display:block;min-height:0;max-width:100%;max-height:calc(100dvh - 150px);object-fit:contain;border-radius:12px}
.os-shc a.os-btn{text-decoration:none;min-height:44px}
.os-shc .os-btn{min-height:44px}
@media (min-width:900px){.os-tls{display:grid;grid-template-columns:1fr 1fr}}
@media (max-width:560px){
  .os-hero{flex-direction:column;padding:14px}
  .os-art{position:absolute;right:10px;top:10px;width:84px;opacity:.95}
  .os-ht{padding-right:92px}
  .os-bd{margin-right:-92px}
  .os-wrap{padding:12px 12px calc(40px + env(safe-area-inset-bottom))}
  .os-stats{display:none}
  .os-tabs{margin:12px -12px 10px;padding:8px 12px}
}
@media (max-width:340px){
  .os-art{width:64px}.os-ht{padding-right:70px}.os-bd{margin-right:-70px}
  .os-top .os-btn span{display:none}
  .os-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (prefers-reduced-motion:reduce){.oshi,.os-lb,.os-alert,.os-alert img,.os-conf i,.os-shv{animation:none!important}.os-fold>summary>svg:last-child{transition:none}}
`;
function ensureCss() {
  if (document.getElementById('oshi-css')) return;
  const s = document.createElement('style'); s.id = 'oshi-css'; s.textContent = CSS; document.head.appendChild(s);
}

/* ---------------- 覆蓋頁 ---------------- */
let el = null, prevFocus = null, cid = 0, picking = false, tab = 'ov', uiT = 0, pickSel = [];
const V = { tlN: 6, fold: {}, trained: false, rar: 'all', cardN: 60, songF: 'all', songN: 80, vcat: '', lb: -1, storyN: { card: 12, ev: 8, talk: 24 }, open: {} };
let toastT = 0;
function toast(msg, act) {
  if (!el) return;
  const t = el.querySelector('.os-toast'); if (!t) return;
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (act ? '<button type="button" data-act="' + act[1] + '">' + esc(act[0]) + '</button>' : '');
  t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), act ? 4200 : 2200);
}

export function open(app, id) {
  A = app || A; if (!A) return;
  ensureCss();
  if (id) { const l = getList(); setList([+id].concat(l.filter(v => v !== +id))); }   // data-oshi-id：設成主推，其他推角留著
  cid = getOshi();
  if (evSt === 2) evSt = 0;   // 重新打開推角頁：活動資料再試一次
  if (A._oshiW === 2) A._oshiW = 0;   // 訂閱清單上次沒載到：也再試一次
  picking = !cid; pickSel = getList();
  if (!el) build();
  render();
  startUi();
  resume(A);
}
function build() {
  prevFocus = document.activeElement;
  el = document.createElement('div');
  el.className = 'oshi'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', tr('我的推角'));
  el.innerHTML = '<div class="os-top"><button type="button" class="os-ib" data-act="close" aria-label="' + T('關閉') + '" title="' + T('關閉') + '">' + IC.x + '</button><b>' + T('我的推角') + '</b>'
    + '<button type="button" class="os-ib" data-act="share" aria-label="' + T('存成分享圖') + '" title="' + T('存成分享圖') + '">' + IC.share + '</button>'
    + '<button type="button" class="os-btn" data-act="pickOpen">' + IC.swap + '<span>' + T('換推角') + '</span></button></div>'
    + '<div class="os-body"><div class="os-wrap"></div></div><div class="os-lb" hidden></div><div class="os-toast" role="status" aria-live="polite"></div>';
  document.body.appendChild(el);
  document.documentElement.classList.add('oshi-open');
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  el.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.f) V.fold[d.dataset.f] = d.open; }, true);
  el.addEventListener('error', e => {   // 圖片載不到：卡圖換另一版、其他的淡掉（error 不冒泡，用捕獲）
    const t = e.target; if (!t || t.tagName !== 'IMG') return;
    const fb = t.getAttribute('data-fb');
    if (fb) { t.removeAttribute('data-fb'); t.src = fb; } else if (window.__imgPh) window.__imgPh(t); else t.style.opacity = '0';   // 全站統一佔位圖
  }, true);
  document.addEventListener('keydown', onKey);
  setTimeout(() => { const b = el && el.querySelector('[data-act="close"]'); if (b) b.focus(); }, 30);
}
function close() {
  if (!el) return;
  stopVoice();
  document.removeEventListener('keydown', onKey);
  el.remove(); el = null;
  if (shUrl) { URL.revokeObjectURL(shUrl); shUrl = ''; }
  document.documentElement.classList.remove('oshi-open');
  clearInterval(uiT); uiT = 0;
  try { if (prevFocus && prevFocus.focus) prevFocus.focus(); } catch (e) {}
}
function onKey(e) {
  if (!el) return;
  const sv = el.querySelector('.os-shv');
  if (e.key === 'Escape') { e.preventDefault(); if (sv && !sv.hidden) shareClose(); else if (V.lb >= 0) lbClose(); else if (picking && cid) { picking = false; render(); } else close(); return; }
  if (V.lb >= 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); lbStep(e.key === 'ArrowLeft' ? -1 : 1); }
}

function render() {
  if (!el) return;
  const c = color(cid || 21);
  paintVars(el, c);
  const sw = el.querySelector('[data-act="pickOpen"]'); if (sw) sw.hidden = picking;
  const sh = el.querySelector('[data-act="share"]'); if (sh) sh.hidden = picking || !cid;
  const w = el.querySelector('.os-wrap');
  if (picking) { w.innerHTML = pickHtml(); return; }
  if (!getList().includes(cid)) cid = getOshi();
  w.innerHTML = focusHtml() + heroHtml() + tabsHtml() + '<div class="os-pane" role="tabpanel" id="osPane"></div>';
  renderPane();
  loadStats();
}

/* ---- 選推角 ---- */
/* 選推角：點一下加入／移除（最多 5 位），第一位是主推（主題色、桌寵、電台用這位）；按「完成」才存 */
function pickHtml() {
  let h = '<div class="os-pick"><div><h2 style="margin:0 0 4px;font-size:20px;font-weight:900">' + T('選推角') + '</h2><p class="os-note">' + T('可以選 1～5 位，第一位是主推（全站主題色跟著主推）。設定只存在這台裝置。') + '</p></div>';
  UNITS.forEach(u => {
    const ids = []; for (let i = 1; i <= 26; i++) if (unitOf(i) === u) ids.push(i);
    h += '<section><h3>' + T(UNIT_N[u]) + '</h3><div class="os-pg">' + ids.map(i => { const k = pickSel.indexOf(i); return '<button type="button" class="os-pk" data-act="pick" data-id="' + i + '" aria-pressed="' + (k >= 0) + '" style="--c:' + color(i) + '">' + (k >= 0 ? '<em aria-hidden="true">' + (k ? k + 1 : T('主推')) + '</em>' : '') + '<img src="' + sdLocal(i) + '" alt="" loading="lazy">' + esc(shortName(i)) + '</button>'; }).join('') + '</div></section>';
  });
  h += '<div class="os-pbar"><span>' + esc(pickSel.length ? A.fmt(tr('已選 {0} 位'), pickSel.length) + '：' + pickSel.map(shortName).join('、') : tr('還沒有選')) + '</span>'
    + (cid ? '<button type="button" class="os-btn" data-act="pickBack">' + T('取消') + '</button>' : '')
    + '<button type="button" class="os-btn p" data-act="pickDone">' + T(pickSel.length || !cid ? '完成' : '不設定推角') + '</button></div>';
  return h + '</div>';
}
/* 多位推角：頂部頭像列，點了切換下面各分頁看的是哪一位 */
function focusHtml() {
  const l = getList(); if (l.length < 2) return '';
  return '<div class="os-focus" role="group" aria-label="' + T('切換推角') + '">' + l.map((i, k) => '<button type="button" data-act="focus" data-id="' + i + '" aria-pressed="' + (i === cid) + '" style="--c:' + color(i) + '"><img src="' + sdLocal(i) + '" alt="" loading="lazy">' + esc(shortName(i)) + (k ? '' : '<small>' + T('主推') + '</small>') + '</button>').join('') + '</div>';
}

/* ---- 頂部：立繪、名字、生日倒數 ---- */
function heroHtml() {
  const u = unitOf(cid), b = bdayInfo(cid);
  let conf = '';
  if (b && b.today) { const cols = [color(cid), '#ffd54a', '#ff7eb6', '#7ad3ff', '#b28cff']; for (let i = 0; i < 18; i++) conf += '<i style="left:' + (i * 5.6 + 1) + '%;background:' + cols[i % 5] + ';animation-duration:' + (3 + (i * 7 % 5)) + 's;animation-delay:-' + (i * 0.37).toFixed(2) + 's"></i>'; }
  return '<section class="os-hero">' + (conf ? '<div class="os-conf" aria-hidden="true">' + conf + '</div>' : '')
    + '<div class="os-art"><img src="' + esc(A.ASSET + '/character/character_select/chr_tl_' + cid + '.webp') + '" data-fb="' + sdLocal(cid) + '" alt="" referrerpolicy="no-referrer" decoding="async"></div>'
    + '<div class="os-ht"><div class="os-unit"><img src="/img/unit/' + u + '.webp" alt="">' + T(UNIT_N[u]) + '</div>'
    + '<h2 class="notranslate">' + esc(fullName(cid)) + '<i></i></h2>'
    + '<div class="os-stats" id="osStats"></div>'
    + (b ? '<div class="os-bd' + (b.today ? ' today' : '') + '">' + IC.cake + '<div class="t">' + (b.today
      ? '<b>' + T('今天生日！') + '</b>' + T('生日快樂！來聽聽生日語音吧。')
      : '<b>' + esc(tr('還有 ' + b.days + ' 天')) + '</b>' + esc(tr('生日 ' + b.m + ' 月 ' + b.d + ' 日'))) + '</div>'
      + '<button type="button" class="os-btn' + (b.today ? ' p' : '') + '" data-act="bdVoice">' + IC.play + T('生日語音') + '</button></div>' : '')
    + '</div></section>';
}
function loadStats() {
  const id = cid;
  Promise.all([needCards(), needVoc(), needStories()]).then(([cards, voc, sto]) => {
    if (!el || id !== cid) return;
    const h2 = el.querySelector('.os-ht h2'); if (h2 && h2.firstChild) h2.firstChild.textContent = fullName(id);
    const box = el.querySelector('#osStats'); if (!box) return;
    const nC = (cards || []).filter(c => c[1] === id).length;
    let nS = 0; Object.keys(voc || {}).forEach(k => { if ((voc[k] || []).some(v => v[1] !== 'i' && (v[3] || []).includes(id))) nS++; });
    const parts = [];
    if (nC) parts.push(tr('卡面 ' + nC + ' 張'));
    if (nS) parts.push(tr('歌曲 ' + nS + ' 首'));
    if (sto) { const n = (sto.talks || []).filter(t => (t[2] || []).includes(id)).length; if (n) parts.push(tr('區域對話 ' + n + ' 段')); }
    box.innerHTML = parts.map(p => '<span>' + esc(p) + '</span>').join('');
  });
}

/* ---- 分頁 ---- */
const TABS = [['ov', '總覽', 'grid'], ['cards', '卡面', 'card'], ['songs', '歌曲', 'note'], ['story', '劇情', 'book'], ['voice', '語音', 'mic'], ['alarm', '鬧鐘 · 計時', 'clock']];
function tabsHtml() {
  return '<div class="os-tabs" role="tablist" aria-label="' + T('我的推角') + '">' + TABS.map(t => '<button type="button" role="tab" class="os-tab" data-act="tab" data-v="' + t[0] + '" aria-selected="' + (tab === t[0]) + '" aria-controls="osPane">' + IC[t[2]] + T(t[1]) + '</button>').join('') + '</div>';
}
function setTab(v) {
  tab = v;
  el.querySelectorAll('.os-tab').forEach(b => { const on = b.dataset.v === v; b.setAttribute('aria-selected', String(on)); if (on) { try { b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (e) {} } });
  renderPane();
}
function pane() { return el && el.querySelector('#osPane'); }
function renderPane() {
  const p = pane(); if (!p) return;
  if (tab === 'ov') return paneOv(p);
  if (tab === 'cards') return paneCards(p);
  if (tab === 'songs') return paneSongs(p);
  if (tab === 'story') return paneStory(p);
  if (tab === 'voice') return paneVoice(p);
  return paneAlarm(p);
}
const loading = s => '<div class="os-load">' + T(s || '載入中…') + '</div>';
/* 載入失敗的空狀態：離線就說離線；否則說是哪裡抓不到，附「再試一次」（重畫這一頁）與「回報問題」 */
const DATA_HINT = '資料來源可能暫時連不上，或網路太慢；再試一次，還是不行請回報問題。';
const failBox = (what, ctx) => errBox(errDescribe(null, Object.assign({ what, hint: DATA_HINT }, ctx)), 'data-act="retryPane"');

/* ---- 卡面 ---- */
const RAR_N = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };
// 生日卡的稀有度用本站的生日標記（img/ui/rar-bday.svg；遊戲的官方標誌素材站沒有），圖上掛「生日卡」文字標籤
const BD_IMG = () => '<img class="rar-bd" src="img/ui/rar-bday.svg" alt="' + T('生日卡') + '" aria-label="' + T('生日卡') + '" title="' + T('生日卡') + '" width="16" height="16">';
const RAR_H = r => r === 9 ? BD_IMG() : T(RAR_N[r] || '');
let cardList = [];
function thumbUrl(c, trained) { return A.ASSET + '/thumbnail/chara/' + c[8] + '_' + (trained && (c[2] === 3 || c[2] === 4) ? 'after_training' : 'normal') + '.webp'; }
function paneCards(p) {
  p.innerHTML = loading('卡片資料載入中…');
  const id = cid;
  needCards().then(cards => {
    if (!el || tab !== 'cards' || id !== cid) return;
    if (!cards) { p.innerHTML = failBox('卡片資料'); return; }
    const mine = cards.filter(c => c[1] === id).sort((a, b) => b[0] - a[0]);
    const cnt = {}; mine.forEach(c => { cnt[c[2]] = (cnt[c[2]] || 0) + 1; });
    cardList = mine.filter(c => V.rar === 'all' || String(c[2]) === V.rar);
    const chips = [['all', '全部', mine.length]].concat([4, 9, 3, 2, 1].filter(r => cnt[r]).map(r => [String(r), RAR_N[r], cnt[r]]));
    p.innerHTML = '<div class="os-bar"><span class="grow">' + esc(tr('共 ' + cardList.length + ' 張')) + '</span>'
      + '<div class="os-seg" role="group" aria-label="' + T('特訓前後') + '"><button type="button" data-act="trained" data-v="0" aria-pressed="' + !V.trained + '">' + T('特訓前') + '</button><button type="button" data-act="trained" data-v="1" aria-pressed="' + V.trained + '">' + T('特訓後') + '</button></div></div>'
      + '<div class="os-chips">' + chips.map(c => '<button type="button" class="os-chip" data-act="rar" data-v="' + c[0] + '" aria-pressed="' + (V.rar === c[0]) + '">' + (c[0] === '9' ? BD_IMG() + ' ' : '') + T(c[1]) + '<small>' + c[2] + '</small></button>').join('') + '</div>'
      + (cardList.length ? '<div class="os-grid">' + cardList.slice(0, V.cardN).map((c, i) => {
        const u = thumbUrl(c, V.trained), alt = thumbUrl(c, !V.trained);
        return '<button type="button" class="os-card" data-act="card" data-i="' + i + '" title="' + esc(c[7]) + '"><span class="im"><img src="' + esc(u) + '"' + (u !== alt ? ' data-fb="' + esc(alt) + '"' : '') + ' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><span class="r">' + RAR_H(c[2]) + '</span></span><span class="n">' + esc(c[7]) + '</span></button>';
      }).join('') + '</div>' + (cardList.length > V.cardN ? '<div class="os-more"><button type="button" class="os-btn" data-act="cardMore">' + esc(tr('再顯示 ' + Math.min(60, cardList.length - V.cardN) + ' 張')) + '</button></div>' : '')
        : '<div class="os-empty">' + T('沒有符合的卡片') + '</div>');
  });
}
/* 大圖：特訓前後、招募語音、卡片劇情 */
function lbOpen(i) { V.lb = i; lbRender(); }
function lbClose() { V.lb = -1; const b = el && el.querySelector('.os-lb'); if (b) { b.hidden = true; b.innerHTML = ''; } stopVoice(); }
function lbStep(d) { if (V.lb < 0) return; const n = cardList.length; V.lb = (V.lb + d + n) % n; lbRender(); }
function lbRender() {
  const b = el && el.querySelector('.os-lb'), c = cardList[V.lb]; if (!b || !c) return;
  const canT = c[2] === 3 || c[2] === 4, tOn = V.trained && canT;
  const big = k => A.ASSET + '/character/member/' + c[8] + '/card_' + k + '.webp';
  const u = big(tOn ? 'after_training' : 'normal'), alt = canT ? big(tOn ? 'normal' : 'after_training') : thumbUrl(c, false);
  const st0 = D.stories && D.stories.cards && D.stories.cards[c[0]];
  const parts = (st0 || []).map(pt => '<button type="button" class="os-btn" data-act="cardStory" data-sid="' + esc(pt[1]) + '" data-pt="' + pt[2] + '">' + IC.book + T(pt[2] === 's' ? '卡片劇情 · 後篇' : '卡片劇情 · 前篇') + '</button>').join('');
  const AT = ['cool', 'happy', 'mysterious', 'cute', 'pure'][c[3]], atN = (A.ATTR_ZH && A.ATTR_ZH[AT]) || '';
  b.innerHTML = '<button type="button" class="os-lb-x" data-act="lbClose" aria-label="' + T('關閉') + '">' + IC.x + '</button>'
    + '<div class="os-lb-im"><img src="' + esc(u) + '" data-fb="' + esc(alt) + '" alt="' + esc(c[7]) + '" referrerpolicy="no-referrer"></div>'
    + (cardList.length > 1 ? '<button type="button" class="os-lb-nav l" data-act="lbPrev" aria-label="' + T('上一張') + '">' + IC.prev + '</button><button type="button" class="os-lb-nav r" data-act="lbNext" aria-label="' + T('下一張') + '">' + IC.next + '</button>' : '')
    + '<div class="os-lb-bar"><div><b>' + esc(c[7]) + '</b><br><span>' + (c[2] === 9 ? BD_IMG() + ' ' : '') + esc([c[2] === 9 ? '' : tr(RAR_N[c[2]] || ''), tr(atN), '#' + c[0]].filter(Boolean).join(' · ')) + '</span></div><div class="row">'
    + (canT ? '<div class="os-seg" role="group"><button type="button" data-act="trained" data-v="0" aria-pressed="' + !tOn + '">' + T('特訓前') + '</button><button type="button" data-act="trained" data-v="1" aria-pressed="' + tOn + '">' + T('特訓後') + '</button></div>' : '')
    + '<button type="button" class="os-btn p" data-act="gachaVoice">' + IC.mic + T('招募語音') + '</button>' + parts + '</div></div>';
  b.hidden = false;
  const x = b.querySelector('.os-lb-x'); if (x) x.focus();
}

/* ---- 歌曲 ---- */
const VT = { s: 'SEKAI 版', a: 'Another Vocal', v: '虛擬歌手版', o: '原曲', l: '連線演唱會', f: '愚人節' };
const VT_ORDER = { s: 0, a: 1, v: 2, o: 3, l: 4, f: 5 };
let songRows = [];
function buildSongs(id, songs, voc) {
  const byId = {}; (songs || []).forEach(s => { byId[s.id] = s; });
  const rows = [];
  Object.keys(voc).forEach(k => {
    const s = byId[+k]; if (!s) return;
    const vs = (voc[k] || []).filter(v => v[1] !== 'i' && (v[3] || []).includes(id))
      .sort((a, b) => (VT_ORDER[a[1]] - VT_ORDER[b[1]]) || ((a[3] || []).length - (b[3] || []).length));
    if (vs.length) rows.push({ s, vs, sel: 0 });
  });
  return rows.sort((a, b) => (b.s.published || 0) - (a.s.published || 0) || b.s.id - a.s.id);
}
function songFor(r, vi) {
  const v = r.vs[vi == null ? r.sel : vi];
  return Object.assign({}, r.s, { abn: v[0], abnV: v[0], abnS: v[0] });   // 強制播推角唱的那個版本（播放器照 abnV／abnS 挑音源）
}
function paneSongs(p) {
  p.innerHTML = loading('歌曲資料載入中…');
  const id = cid;
  Promise.all([needSongs(), needVoc()]).then(([songs, voc]) => {
    if (!el || tab !== 'songs' || id !== cid) return;
    if (!songs || !voc) { p.innerHTML = failBox('歌曲資料'); return; }
    const all = buildSongs(id, songs, voc);
    const cnt = {}; all.forEach(r => { const t = r.vs[0][1]; cnt[t] = (cnt[t] || 0) + 1; });
    songRows = V.songF === 'all' ? all : all.filter(r => r.vs.some(v => v[1] === V.songF));
    const chips = [['all', '全部', all.length]].concat(['s', 'a', 'v', 'o', 'l', 'f'].map(t => [t, VT[t], all.filter(r => r.vs.some(v => v[1] === t)).length]).filter(c => c[2]));
    const jk = s => A.ASSET + '/music/jacket/' + s.jkt + '/' + s.jkt + '.webp';
    p.innerHTML = '<div class="os-bar"><span class="grow">' + esc(tr('共 ' + songRows.length + ' 首')) + '</span>'
      + '<button type="button" class="os-btn p" data-act="playAll"' + (songRows.length ? '' : ' disabled') + '>' + IC.list + T('全部播放') + '</button>'
      + '<button type="button" class="os-btn" data-act="shuffle"' + (songRows.length ? '' : ' disabled') + '>' + IC.shuffle + T('隨機播放') + '</button></div>'
      + '<div class="os-chips">' + chips.map(c => '<button type="button" class="os-chip" data-act="songF" data-v="' + c[0] + '" aria-pressed="' + (V.songF === c[0]) + '">' + T(c[1]) + '<small>' + c[2] + '</small></button>').join('') + '</div>'
      + (songRows.length ? '<div class="os-songs">' + songRows.slice(0, V.songN).map((r, i) => {
        const v = r.vs[r.sel], co = (v[3] || []).filter(x => x !== id), fut = A.SRV !== 'jp' && r.s.published > Date.now();
        return '<div class="os-song"><img src="' + esc(jk(r.s)) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><div class="t"><b>' + esc(r.s.title) + '</b><span>' + esc(tr(VT[v[1]] || v[2]) + (co.length ? ' · ' + tr('與') + ' ' + co.map(shortName).join('、') : ' · ' + tr('獨唱')) + (fut ? ' · ' + tr('台服未上線') : '')) + '</span>'
          + (r.vs.length > 1 ? '<div class="v">' + r.vs.map((x, j) => '<button type="button" data-act="songVer" data-i="' + i + '" data-j="' + j + '" aria-pressed="' + (j === r.sel) + '">' + esc(tr(VT[x[1]] || x[2])) + (r.vs.filter(y => y[1] === x[1]).length > 1 ? ' ' + (r.vs.filter(y => y[1] === x[1]).indexOf(x) + 1) : '') + '</button>').join('') + '</div>' : '')
          + '</div><button type="button" class="os-play" data-act="playSong" data-i="' + i + '" aria-label="' + esc(tr('播放') + ' ' + r.s.title) + '">' + IC.play + '</button></div>';
      }).join('') + '</div>' + (songRows.length > V.songN ? '<div class="os-more"><button type="button" class="os-btn" data-act="songMore">' + esc(tr('再顯示 ' + Math.min(80, songRows.length - V.songN) + ' 首')) + '</button></div>' : '')
        : '<div class="os-empty">' + T('沒有符合的歌曲') + '</div>');
  });
}
function playSongs(list, start, shuffle) {
  if (!list.length) return;
  stopVoice();
  try {
    if (shuffle) A._shuffleList(list.slice());
    else A._queueFrom(list, start || list[0]);
  } catch (e) { toast(tr('播放器還沒準備好，請稍後再試')); return; }
  toast(tr(shuffle ? '已開始隨機播放' : '已開始播放'), [tr('開啟播放器'), 'ampOpen']);
}

/* ---- 劇情 ---- */
function openStory(row, nav) {
  close();
  try { A.go('story'); } catch (e) {}
  setTimeout(() => { try { A.stOpenRow(row, null, nav || [row]); } catch (e) {} }, 80);
}
let storyRows = {};
function paneStory(p) {
  p.innerHTML = loading('劇情資料載入中…');
  const id = cid;
  Promise.all([needStories(), needCards(), needEv()]).then(([d, cards, ev]) => {
    if (!el || tab !== 'story' || id !== cid) return;
    if (!d) { p.innerHTML = failBox('劇情資料'); return; }
    let read = new Set(); try { read = A.stReadSet(); } catch (e) {}
    const name = fullName(id), u = unitOf(id);
    storyRows = {};
    const ep = (key, i, r, label) => { (storyRows[key] = storyRows[key] || [])[i] = r; return '<button type="button" class="os-ep' + (read.has(r.sid) ? ' rd' : '') + '" data-act="story" data-k="' + key + '" data-i="' + i + '" title="' + esc(r.title) + '">' + esc(label) + '</button>'; };
    let h = '';
    // 個人劇情
    if (d.self && d.self[id]) {
      const r = { kind: 'self', sid: d.self[id], abn: '', title: name + ' ' + tr('的個人劇情'), sub: tr('個人劇情'), label: tr('個人劇情') };
      h += '<section class="os-sec"><h3>' + IC.heart + T('個人劇情') + '</h3><div class="os-eps">' + ep('self', 0, r, tr('打開個人劇情')) + '</div></section>';
    }
    // 主線（推角所屬團；虛擬歌手是各團的 VS 篇）
    const un = (d.units || []).find(x => UNIT_KEY[x[0]] === u);
    if (un) {
      const all = []; un[1].forEach(c => c[3].forEach(e => all.push({ kind: 'unit', sid: e[2], abn: c[1], title: e[1], sub: UNIT_N[u] + ' ' + e[0], label: e[0] + ' ' + e[1] })));
      if (all.length) h += '<section class="os-sec"><h3>' + IC.book + T('主線劇情') + '<small>' + T(UNIT_N[u]) + ' · ' + esc(tr(all.length + ' 話')) + '</small></h3><div class="os-eps">' + all.map((r, i) => ep('unit', i, r, r.label)).join('') + '</div></section>';
      storyRows.unitNav = all;
    }
    // 活動劇情：推角有活動卡的那幾期
    const evs = ((ev && ev.ev) || []).filter(e => (e[13] || []).some(c => c[1] === id)).map(e => e[0]);
    const evRows = evs.map(eid => (d.events || []).find(x => x[0] === eid)).filter(Boolean).sort((a, b) => b[0] - a[0]);
    if (evRows.length) {
      h += '<section class="os-sec"><h3>' + IC.book + T('活動劇情') + '<small>' + esc(tr('推角有活動卡的 ' + evRows.length + ' 期')) + '</small></h3><div class="os-rows">'
        + evRows.slice(0, V.storyN.ev).map(e => {
          const eps = e[4].map(x => ({ kind: 'event', sid: x[2], abn: e[2], title: x[1], sub: e[1] + ' ' + tr('第 ' + x[0] + ' 話'), label: tr('第 ' + x[0] + ' 話') }));
          const key = 'ev' + e[0]; storyRows[key + 'Nav'] = eps;
          const on = !!V.open[key], rn = eps.filter(x => read.has(x.sid)).length;
          return '<div class="os-row" style="flex-wrap:wrap"><img class="logo" src="' + esc(A.ASSET + '/event/' + e[2].replace(/_story$/, '') + '/logo/logo.webp') + '" alt="" loading="lazy" referrerpolicy="no-referrer"><div class="t"><b>' + esc(e[1]) + '</b><span>' + esc(tr('第 ' + e[0] + ' 期') + ' · ' + tr(eps.length + ' 話') + (rn ? ' · ' + tr('已讀 ' + rn + '／' + eps.length) : '')) + '</span></div>'
            + '<button type="button" class="os-btn" data-act="evToggle" data-k="' + key + '" aria-expanded="' + on + '">' + T(on ? '收起' : '看各話') + '</button>'
            + (on ? '<div class="os-eps" style="flex-basis:100%">' + eps.map((r, i) => ep(key, i, r, r.label + ' ' + r.title)).join('') + '</div>' : '') + '</div>';
        }).join('') + '</div>' + (evRows.length > V.storyN.ev ? '<div class="os-more"><button type="button" class="os-btn" data-act="storyMore" data-k="ev">' + T('顯示更多') + '</button></div>' : '') + '</section>';
    }
    // 卡片劇情
    const cs = (cards || []).filter(c => c[1] === id && d.cards && d.cards[c[0]]).sort((a, b) => b[0] - a[0]);
    if (cs.length) {
      h += '<section class="os-sec"><h3>' + IC.card + T('卡片劇情') + '<small>' + esc(tr(cs.length + ' 張卡')) + '</small></h3><div class="os-rows">'
        + cs.slice(0, V.storyN.card).map(c => {
          const key = 'c' + c[0], parts = d.cards[c[0]].map(pt => ({ kind: 'card', sid: pt[1], abn: c[8], title: c[7], sub: tr(pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）'), label: tr(pt[2] === 's' ? '後篇' : '前篇') }));
          storyRows[key + 'Nav'] = parts;
          return '<div class="os-row"><img src="' + esc(thumbUrl(c, false)) + '" alt="" loading="lazy" referrerpolicy="no-referrer"><div class="t"><b>' + esc(c[7]) + '</b><div class="os-eps">' + parts.map((r, i) => ep(key, i, r, r.label)).join('') + '</div></div></div>';
        }).join('') + '</div>' + (cs.length > V.storyN.card ? '<div class="os-more"><button type="button" class="os-btn" data-act="storyMore" data-k="card">' + T('顯示更多') + '</button></div>' : '') + '</section>';
    }
    // 區域對話（角色 id 是 character2d 編號，26 以內就是本人）
    const tk = (d.talks || []).filter(t => (t[2] || []).includes(id)).sort((a, b) => b[0] - a[0]);
    if (tk.length) {
      const area = {}; (d.areas || []).forEach(a => { area[a[0]] = a[1]; });
      const rows = tk.map(t => { const others = t[2].filter(x => x !== id && x <= 26); return { kind: 'talk', sid: t[3] || t[4], sid2: t[4], abn: String(Math.floor(t[0] / 100)), title: t[2].map(x => x <= 26 ? shortName(x) : '').filter(Boolean).join(' · '), sub: (area[t[1]] || '') + ' · #' + t[0], label: others.length ? tr('與') + ' ' + others.map(shortName).join('、') : tr('獨白') }; });
      storyRows.talkNav = rows;
      h += '<section class="os-sec"><h3>' + IC.book + T('區域對話') + '<small>' + esc(tr(tk.length + ' 段')) + '</small></h3><div class="os-eps">' + rows.slice(0, V.storyN.talk).map((r, i) => ep('talk', i, r, r.label)).join('') + '</div>'
        + (tk.length > V.storyN.talk ? '<div class="os-more"><button type="button" class="os-btn" data-act="storyMore" data-k="talk">' + T('顯示更多') + '</button></div>' : '') + '</section>';
    }
    p.innerHTML = '<p class="os-note">' + T('點一話就會打開劇情閱讀器（可以邊讀邊聽語音）。有圓點的是讀過的。') + '</p>' + (h || '<div class="os-empty">' + T('找不到相關劇情') + '</div>');
  });
}
function storyNav(key) {
  if (key === 'unit') return storyRows.unitNav;
  if (key === 'talk') return storyRows.talkNav;
  return storyRows[key + 'Nav'] || storyRows[key];
}

/* ---- 語音合集 ---- */
function paneVoice(p) {
  p.innerHTML = '<p class="os-note">' + T('語音取自遊戲素材站，點一下播放，再點一下停止。播放時會先暫停音樂播放器。') + '</p>' + loading('語音清單載入中…');
  const id = cid;
  needCards().then(() => voices(id)).then(list => {
    if (!el || tab !== 'voice' || id !== cid) return;
    if (!list.length) { p.innerHTML = failBox('語音清單', { src: '素材站', title: '語音清單抓不到', hint: '語音目錄來自外部素材站（sekai.best 與鏡像站），兩邊現在都連不上；稍後再試，一直這樣請回報問題。' }); return; }
    const cnt = {}; list.forEach(v => { cnt[v.cat] = (cnt[v.cat] || 0) + 1; });
    const cats = VCAT.filter(c => cnt[c[0]]);
    if (!V.vcat || !cnt[V.vcat]) V.vcat = cats[0][0];
    const S = loadS(), sel = list.filter(v => v.cat === V.vcat);
    p.innerHTML = '<p class="os-note">' + T('語音取自遊戲素材站，點一下播放，再點一下停止。播放時會先暫停音樂播放器。') + '</p>'
      + '<div class="os-chips">' + cats.map(c => '<button type="button" class="os-chip" data-act="vcat" data-v="' + c[0] + '" aria-pressed="' + (V.vcat === c[0]) + '">' + T(c[1]) + '<small>' + cnt[c[0]] + '</small></button>').join('') + '</div>'
      + '<div class="os-vgrid">' + sel.map(v => '<button type="button" class="os-vc' + (vaUrl === v.url ? ' on' : '') + (S.vo && S.vo.u === v.url ? ' al' : '') + '" data-act="voice" data-u="' + esc(v.url) + '" data-n="' + esc(v.label) + '"><i>' + (vaUrl === v.url ? IC.stop : IC.play) + '</i><span>' + esc(v.label) + '</span></button>').join('') + '</div>'
      + '<div class="os-vnow" id="osVnow" hidden></div>';
    vnow();
  });
}
let vSel = null;
function vnow() {
  const b = el && el.querySelector('#osVnow'); if (!b) return;
  if (!vSel) { b.hidden = true; return; }
  const S = loadS(), isAl = S.vo && S.vo.u === vSel.u;
  b.hidden = false;
  b.innerHTML = '<b>' + esc(vSel.n) + '</b><button type="button" class="os-btn' + (isAl ? '' : ' p') + '" data-act="setAlarmVoice"' + (isAl ? ' disabled' : '') + '>' + IC.bell + T(isAl ? '已是提醒語音' : '設為提醒語音') + '</button>';
}
function voicePaint() {
  if (!el) return;
  el.querySelectorAll('.os-vc').forEach(b => { const on = b.dataset.u === vaUrl; b.classList.toggle('on', on); const i = b.querySelector('i'); if (i) i.innerHTML = on ? IC.stop : IC.play; });
}

/* ---------------- 提醒（計時器、鬧鐘、活動結束） ---------------- */
function loadS() {
  let s = null; try { s = JSON.parse(localStorage.getItem(AK) || 'null'); } catch (e) {}
  /* 存的內容不一定是這支寫的那個樣子（舊版、手動改、別的分頁寫到一半）：以前 done 不是陣列時 sched() 每次開站都丟例外、提醒整個不排；
     min 這些數字直接拼進 HTML 屬性，提醒語音網址直接拿去播。這裡一律轉回該有的型別與範圍，語音只收素材站的網址 */
  const o = v => (v && typeof v === 'object' ? v : {}), n = (v, lo, hi, d) => Math.max(lo, Math.min(hi, Math.round(+v) || d));
  s = o(s);
  s.tm = Object.assign({ min: 25, end: 0, left: 0, lab: '' }, o(s.tm));
  s.al = Object.assign({ on: 0, t: '07:30', rep: 1, next: 0 }, o(s.al));
  s.ev = Object.assign({ on: 0, min: 30, done: [] }, o(s.ev));
  s.tm.min = n(s.tm.min, 1, 600, 25); s.tm.end = +s.tm.end || 0; s.tm.left = Math.max(0, +s.tm.left || 0); s.tm.lab = String(s.tm.lab == null ? '' : s.tm.lab).slice(0, 40);
  s.al.t = /^\d{1,2}:\d{2}$/.test(s.al.t) ? s.al.t : '07:30'; s.al.next = +s.al.next || 0;
  s.ev.min = n(s.ev.min, 1, 1440, 30); if (!Array.isArray(s.ev.done)) s.ev.done = [];
  const vo = o(s.vo), u = typeof vo.u === 'string' ? vo.u : '';
  s.vo = u.indexOf(S3 + '/') === 0 || u.indexOf(MIRROR + '/') === 0 ? { u, n: String(vo.n == null ? '' : vo.n) } : null; s.nt = s.nt ? 1 : 0;
  return s;
}
function saveS(s) { try { localStorage.setItem(AK, JSON.stringify(s)); } catch (e) {} sched(); }
function nextAt(hhmm, from) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); if (!m) return 0;
  const d = new Date(from || Date.now()); d.setSeconds(0, 0); d.setHours(+m[1], +m[2]);
  if (d.getTime() <= (from || Date.now())) d.setDate(d.getDate() + 1);
  return d.getTime();
}
// 目前進行中的活動：活動資料（event-info）優先，沒有再看活動清單 API
function curEvent() {
  const now = Date.now();
  const ei = (A && A.state && A.state.evInfo && A.state.evInfo.ev) || [];
  const e = ei.find(x => x[5] <= now && now <= x[6]);
  if (e) return { id: e[0], name: e[1], start: e[5], end: e[6] };
  const l = (A && A.state && A.state.evList) || [];
  const x = l.find(v => v.start_at && new Date(v.start_at).getTime() <= now && now <= new Date(v.aggregate_at || v.closed_at || 0).getTime());
  return x ? { id: x.id, name: x.name, start: new Date(x.start_at).getTime(), end: new Date(x.aggregate_at || x.closed_at).getTime() } : null;
}
let schedT = 0, booted = false;
const LATE_MAX = 6 * 3600000;   // 晚超過 6 小時（電腦睡著之類）就不補響了
function sched() {
  clearTimeout(schedT); schedT = 0;
  const s = loadS(), now = Date.now(), due = [];
  if (s.tm.end) due.push(s.tm.end);
  if (s.al.on && s.al.next) due.push(s.al.next);
  if (s.ev.on) { const e = curEvent(); if (e && !s.ev.done.includes(e.id)) due.push(e.end - s.ev.min * 60000); }
  if (!due.length) return;
  const ms = Math.max(0, Math.min.apply(null, due) - now);
  schedT = setTimeout(check, Math.min(ms + 40, 30000));   // 背景分頁的計時器會被放慢：最多 30 秒就重新對一次時間
}
function check() {
  const s = loadS(), now = Date.now();
  let dirty = false;
  if (s.tm.end && s.tm.end <= now) {
    const late = now - s.tm.end; s.tm.end = 0; s.tm.left = 0; dirty = true;
    if (late < LATE_MAX) fire('timer', s, late);
  }
  if (s.al.on && s.al.next && s.al.next <= now) {
    const late = now - s.al.next; dirty = true;
    if (s.al.rep) s.al.next = nextAt(s.al.t, now); else { s.al.on = 0; s.al.next = 0; }
    if (late < LATE_MAX) fire('alarm', s, late);
  }
  if (s.ev.on) {
    const e = curEvent();
    if (e && !s.ev.done.includes(e.id) && now >= e.end - s.ev.min * 60000) {
      s.ev.done = s.ev.done.concat(e.id).slice(-20); dirty = true;
      if (now < e.end) fire('ev', s, 0, e);
    }
  }
  if (dirty) { try { localStorage.setItem(AK, JSON.stringify(s)); } catch (e) {} if (el && tab === 'alarm') renderPane(); }
  sched();
}
/* 開站時 js/gx.js 看到有排定的提醒就呼叫這裡；打開推角頁也會呼叫 */
export function resume(app) {
  A = app || A; if (!A) return;
  ensureCss();
  const s = loadS();
  if (s.ev.on) needEv().then(() => sched());
  if (!booted) {
    booted = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    addEventListener('focus', () => check());
    addEventListener('pageshow', () => check());
  }
  check();
}
async function pickAlarmVoice(id, s) {
  if (s.vo && s.vo.u) return s.vo.u;
  let pool = [];
  try { const l = voiceCache[id] ? await voiceCache[id] : []; pool = l.filter(v => v.cat === 'logbo' || (v.cat === 'sys' && /過關|clear/.test(v.label))).map(v => v.url); } catch (e) {}
  if (!pool.length) pool = fallbackVoices(id);
  return pool[Math.floor(Math.random() * pool.length)];
}
let alertEl = null;
function fire(kind, s, late, ev) {
  const id = getOshi() || 21;
  const name = shortName(id);
  const title = kind === 'timer' ? tr('時間到了！') : kind === 'alarm' ? tr('鬧鐘響了！') : tr('活動快結束了！');
  let body = kind === 'timer' ? (s.tm.lab || tr('計時結束，休息一下吧。')) : kind === 'alarm' ? tr('現在 ' + hm(Date.now())) : ((ev && ev.name ? ev.name + ' · ' : '') + tr('還有 ' + Math.max(1, Math.round((ev.end - Date.now()) / 60000)) + ' 分鐘結束'));
  if (late > 90000) body += ' ' + tr('（晚了 ' + Math.round(late / 60000) + ' 分鐘：網頁在背景時瀏覽器可能延後）');
  showAlert(id, name + '：' + title, body, kind);
  pickAlarmVoice(id, s).then(u => playVoice(u, null)).then(ok => { if (ok === false && alertEl) { const b = alertEl.querySelector('[data-a="replay"]'); if (b) b.classList.add('p'); } });
  try { if (window.sekaiHaptic) window.sekaiHaptic.alarm(); else if (navigator.vibrate) navigator.vibrate([220, 120, 220]); } catch (e) {}   // js/haptics.js：照「震動回饋」設定（關就不震）
  if (s.nt && typeof Notification !== 'undefined' && Notification.permission === 'granted' && (document.hidden || !document.hasFocus())) {
    try { new Notification(title, { body, icon: '/img/gx/sd_' + id + '.webp', tag: 'sekai-oshi-' + kind }); } catch (e) {}
  }
}
function showAlert(id, title, body, kind) {
  if (alertEl) alertEl.remove();
  const c = color(id);
  alertEl = document.createElement('div');
  alertEl.className = 'os-alert'; alertEl.setAttribute('role', 'alertdialog'); alertEl.setAttribute('aria-live', 'assertive');
  paintVars(alertEl, c);
  alertEl.innerHTML = '<img src="' + sdLocal(id) + '" alt=""><div class="t"><b>' + esc(title) + '</b><span>' + esc(body) + '</span><div class="bt">'
    + '<button type="button" class="p" data-a="ok">' + T('知道了') + '</button>'
    + (kind === 'timer' ? '<button type="button" data-a="snooze">' + T('再 5 分鐘') + '</button>' : '')
    + '<button type="button" data-a="replay">' + T('再聽一次') + '</button></div></div>';
  alertEl.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a;
    if (a === 'replay') { pickAlarmVoice(id, loadS()).then(u => playVoice(u)); return; }
    if (a === 'snooze') { const s = loadS(); s.tm.end = Date.now() + 5 * 60000; saveS(s); if (el && tab === 'alarm') renderPane(); }
    stopVoice(); alertEl.remove(); alertEl = null;
  });
  document.body.appendChild(alertEl);
  const ok = alertEl.querySelector('[data-a="ok"]'); if (ok) ok.focus();
}
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const md = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); };
const mmss = ms => { ms = Math.max(0, ms); const t = Math.ceil(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return (h ? h + ':' + pad(m) : pad(m)) + ':' + pad(x); };
const dhm = ms => { ms = Math.max(0, ms); const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000), m = Math.floor(ms % 3600000 / 60000); return (d ? d + ' 天 ' : '') + (d || h ? h + ' 小時 ' : '') + m + ' 分'; };

/* 活動資料載不到時，之前是「載完 → 重畫 → 還是沒有 → 再載」一直繞（離線開著這頁就不停重抓），畫面也永遠寫「載入中…」。
   現在一次失敗就停（evSt：0 沒問過、1 載入中、2 失敗），顯示失敗與重試 */
let evSt = 0;
function paneAlarm(p) {
  const s = loadS(), now = Date.now(), e = curEvent();
  if (!D.ev && !evSt) { evSt = 1; needEv().then(v => { evSt = v ? 0 : 2; if (el && tab === 'alarm') renderPane(); }); }
  const tmRun = !!s.tm.end, tmPause = !tmRun && s.tm.left > 0;
  const tmShow = tmRun ? s.tm.end - now : tmPause ? s.tm.left : s.tm.min * 60000;
  const nPerm = typeof Notification === 'undefined' ? 'na' : Notification.permission;
  p.innerHTML = '<p class="os-note">' + T('到點會播推角的語音，畫面下方也會跳出提醒。網頁要開著才會響：關掉分頁或瀏覽器就不會響；手機鎖定畫面或切到別的 App 時，瀏覽器可能暫停網頁，回來才會補響。') + '</p><div class="os-panels">'
    // 計時器
    + '<div class="os-pn"><h3>' + IC.clock + T('倒數計時器') + '</h3><div class="os-big' + (tmRun ? ' run' : '') + '" id="osTm">' + mmss(tmShow) + '</div>'
    + (tmRun || tmPause ? '' : '<div class="os-chips">' + [5, 10, 15, 25, 50].map(m => '<button type="button" class="os-chip" data-act="tmPreset" data-v="' + m + '" aria-pressed="' + (s.tm.min === m) + '">' + esc(tr(m + ' 分鐘')) + '</button>').join('') + '</div>'
      + '<div class="os-line"><label for="osTmMin">' + T('自訂') + '</label><input class="os-in" id="osTmMin" type="number" min="1" max="600" inputmode="numeric" value="' + s.tm.min + '" data-ch="tmMin"><label>' + T('分鐘') + '</label></div>'
      + '<div class="os-line"><input class="os-in" style="flex:1" type="text" maxlength="40" placeholder="' + T('提醒文字（例如：起來伸展一下）') + '" value="' + esc(s.tm.lab) + '" data-ch="tmLab" aria-label="' + T('提醒文字') + '"></div>')
    + '<div class="os-line">' + (tmRun ? '<button type="button" class="os-btn" data-act="tmPause">' + T('暫停') + '</button><button type="button" class="os-btn" data-act="tmStop">' + T('取消') + '</button>'
      : tmPause ? '<button type="button" class="os-btn p" data-act="tmResume">' + IC.play + T('繼續') + '</button><button type="button" class="os-btn" data-act="tmStop">' + T('取消') + '</button>'
      : '<button type="button" class="os-btn p" data-act="tmStart">' + IC.play + T('開始') + '</button>') + '</div>'
    + (tmRun ? '<div class="os-sub">' + esc(tr('預計 ' + hm(s.tm.end) + ' 響')) + '</div>' : '') + '</div>'
    // 鬧鐘
    + '<div class="os-pn"><h3>' + IC.bell + T('鬧鐘') + '</h3>'
    + '<div class="os-line"><input class="os-in" type="time" value="' + esc(s.al.t) + '" data-ch="alT" aria-label="' + T('鬧鐘時間') + '" style="font-size:22px;min-height:46px"></div>'
    + '<label class="os-sw"><input type="checkbox" role="switch" data-ch="alOn"' + (s.al.on ? ' checked' : '') + '><i></i><span>' + T('開啟鬧鐘') + '</span></label>'
    + '<label class="os-sw"><input type="checkbox" role="switch" data-ch="alRep"' + (s.al.rep ? ' checked' : '') + '><i></i><span>' + T('每天重複') + '</span></label>'
    + '<div class="os-sub">' + (s.al.on && s.al.next ? esc(tr('下次響：' + md(s.al.next) + ' ' + hm(s.al.next))) : T('鬧鐘關著')) + '</div></div>'
    // 活動結束
    + '<div class="os-pn"><h3>' + IC.clock + T('活動結束提醒') + '</h3>'
    + (e ? '<div class="os-sub"><b>' + esc(e.name) + '</b><br>' + esc(tr('結束時間 ' + md(e.end) + ' ' + hm(e.end))) + '<br><span id="osEvLeft">' + esc(tr('還有 ' + dhm(e.end - now))) + '</span></div>'
      : '<div class="os-sub">' + (!D.ev && evSt === 2 ? '<button type="button" class="os-lnk" data-act="evRetry">' + T('活動資料載入失敗，點此重試') + '</button>' : T(D.ev ? '目前沒有進行中的活動' : '活動資料載入中…')) + '</div>')
    + '<div class="os-line"><label for="osEvMin">' + T('結束前') + '</label><input class="os-in" id="osEvMin" type="number" min="1" max="1440" inputmode="numeric" value="' + s.ev.min + '" data-ch="evMin"><label>' + T('分鐘提醒') + '</label></div>'
    + '<label class="os-sw"><input type="checkbox" role="switch" data-ch="evOn"' + (s.ev.on ? ' checked' : '') + '><i></i><span>' + T('開啟活動結束提醒') + '</span></label>'
    + (e && s.ev.on ? '<div class="os-sub">' + (s.ev.done.includes(e.id) ? T('這一期已經提醒過了') : esc(tr('預計 ' + md(e.end - s.ev.min * 60000) + ' ' + hm(e.end - s.ev.min * 60000) + ' 提醒'))) + '</div>' : '') + '</div>'
    // 提醒語音與通知
    + '<div class="os-pn"><h3>' + IC.mic + T('提醒語音') + '</h3><div class="os-sub">' + (s.vo && s.vo.u ? T('目前：') + '<b>' + esc(s.vo.n || '') + '</b>' : T('目前：隨機播推角的登入或過關語音')) + '</div>'
    + '<div class="os-line"><button type="button" class="os-btn" data-act="alTest">' + IC.play + T('測試提醒') + '</button>' + (s.vo && s.vo.u ? '<button type="button" class="os-btn" data-act="voRand">' + T('改回隨機') + '</button>' : '') + '<button type="button" class="os-btn" data-act="toVoice">' + T('從語音合集挑') + '</button></div>'
    + (nPerm === 'na' ? '<div class="os-sub">' + T('這個瀏覽器不支援系統通知') + '</div>'
      : '<label class="os-sw"><input type="checkbox" role="switch" data-ch="nt"' + (s.nt && nPerm === 'granted' ? ' checked' : '') + (nPerm === 'denied' ? ' disabled' : '') + '><i></i><span>' + T('同時跳出系統通知') + '</span></label>'
        + (nPerm === 'denied' ? '<div class="os-sub">' + T('通知權限被封鎖了，要到瀏覽器的網站設定裡打開。') + '</div>' : '<div class="os-sub">' + T('網頁在背景時才會跳通知；第一次開啟會詢問通知權限。') + '</div>'))
    + '</div></div>';
}
// 計時器、活動倒數每秒更新（只在推角頁開著、看得到時）
function startUi() {
  clearInterval(uiT);
  uiT = setInterval(() => {
    if (!el || document.hidden) return;
    if (tab === 'ov') return cdTick();
    if (tab !== 'alarm') return;
    const s = loadS(), now = Date.now(), t = el.querySelector('#osTm');
    if (t && s.tm.end) t.textContent = mmss(s.tm.end - now);
    const e = curEvent(), x = el.querySelector('#osEvLeft');
    if (x && e) x.textContent = tr('還有 ' + dhm(e.end - now));
  }, 1000);
}

/* ---- 總覽：卡池／活動倒數、生日、最新卡、持有率、劇情進度、相關歌曲、主題色、推角提醒 ----
   手機一次只講一件事：每一段是可摺疊的卡片，手機預設只展開「接下來」；桌機全部展開。 */
const DAY = 864e5;
const F = (t, ...a) => A.fmt(tr(t), ...a);
const SEP = /[,，、\/\s]+/;
const chIds = str => { const C = A.CHARA_ID || {}; return [...new Set(String(str || '').split(SEP).map(x => C[x.trim()]).filter(Boolean))]; };
const chKeys = id => { const C = A.CHARA_ID || {}; return Object.keys(C).filter(k => C[k] === id); };
function left(ms) {   // 倒數：一天以上寫天＋小時，一天內寫小時＋分
  ms = Math.max(0, ms); const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / 36e5), m = Math.floor(ms % 36e5 / 6e4);
  return d ? F('{0} 天 {1} 小時', d, h) : h ? F('{0} 小時 {1} 分', h, m) : F('{0} 分', Math.max(1, m));
}
function cdText(a, b, now) { return now < a ? F('{0}後開始', left(a - now)) : now < b ? F('剩 {0}', left(b - now)) : tr('已結束'); }
const isWide = () => { try { return matchMedia('(min-width:720px)').matches; } catch (e) { return false; } };

/* 卡池＋活動＋生日排成一條時間線（多位推角一起看）；正在進行的排前面，再來是即將開始的 */
function timeline(ids, ev, now) {
  const set = new Set(ids), gachas = (A.state && A.state.gachas) || [], out = [];
  const lead = {};   // 活動主角：卡池表的 ech（同期活動的主角簡稱；WL 寫團名，對不到角色就略過）
  gachas.forEach(g => { const c = (A.CHARA_ID || {})[String(g.ech || '').trim()]; if (c && +g.eid) lead[+g.eid] = c; });
  const gs = [], es = [];
  gachas.forEach(g => {
    const who = chIds(g.ch).filter(c => set.has(c)); if (!who.length) return;
    const a = A.pd(g.s), b = A.pd(g.e); if (!a || !b || b.getFullYear() >= 2090) return;   // 常駐池不算
    gs.push({ k: 'g', id: g.id, s: a.getTime(), e: b.getTime() + DAY, who, n: A.gn ? A.gn(g.n) : g.n, tag: g.t || tr('卡池') });
  });
  ((ev && ev.ev) || []).forEach(r => {
    const ld = lead[r[0]] && set.has(lead[r[0]]) ? [lead[r[0]]] : [];
    const bon = [...new Set((r[12] || []).map(x => x[0]).concat((r[15] || []).map(x => x[1])))].filter(c => set.has(c));
    if (!ld.length && !bon.length) return;
    es.push({ k: 'e', id: r[0], s: r[5], e: r[6], who: [...new Set(ld.concat(bon))], n: r[1], abn: r[4], tag: ld.length ? tr('主演') : tr('加成角色') });
  });
  const pick = list => {
    const live = list.filter(x => x.e > now && x.s < now + 180 * DAY);
    if (live.length) return live;
    const past = list.filter(x => x.e <= now).sort((a, b) => b.e - a.e)[0];   // 近期沒有：放最近結束的那一個，標「已結束」
    return past ? [past] : [];
  };
  out.push(...pick(gs), ...pick(es));
  ids.forEach(id => { const b = bdayInfo(id, now); if (b && b.days <= 60) { const s = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate() + b.days).getTime(); out.push({ k: 'b', id, s, e: s + DAY, who: [id], n: F('{0}的生日', shortName(id)), tag: tr('生日') }); } });
  const rank = x => x.e <= now ? 2 : x.s <= now ? 0 : 1;
  return out.sort((a, b) => rank(a) - rank(b) || (rank(a) ? a.s - b.s : a.e - b.e));
}
function tlRow(x, now) {
  const ic = x.k === 'e' && x.abn ? '<img class="logo" src="' + esc(A.ASSET + '/event/' + x.abn + '/logo/logo.webp') + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
    : '<span class="sds">' + x.who.slice(0, 3).map(i => '<img src="' + sdLocal(i) + '" alt="" loading="lazy" style="--c:' + color(i) + '">').join('') + '</span>';
  const sub = (x.k === 'b' ? A.md(new Date(x.s)) : A.md(new Date(x.s)) + '～' + A.md(new Date(x.e - 1))) + (x.k === 'b' ? '' : ' · ' + x.who.map(shortName).join('、'));
  const inner = ic + '<span class="t"><span class="tg' + (x.k === 'e' && x.tag === tr('主演') ? ' ld' : '') + '">' + esc(x.k === 'g' ? tr(x.tag) : x.tag) + '</span><b>' + esc(x.n) + '</b><span>' + esc(sub) + '</span></span>'
    + '<span class="os-cd' + (x.s <= now && now < x.e ? ' on' : '') + '" data-a="' + x.s + '" data-b="' + x.e + '">' + esc(cdText(x.s, x.e, now)) + '</span>';
  return x.k === 'b' ? '<div class="os-tl">' + inner + '</div>' : '<button type="button" class="os-tl" data-act="ovGo" data-k="' + x.k + '" data-id="' + esc(x.id) + '">' + inner + '</button>';
}

/* 每位推角的摘要：生日、最新卡、持有率、劇情閱讀進度（分享圖也用這一份） */
function summ(id, cards, sto, now) {
  const r = { id, name: fullName(id), short: shortName(id), unit: unitOf(id), color: color(id), b: bdayInfo(id, now) };
  if (cards) {
    const fut = c => { try { return !!(A.cardFut && A.cardFut(c[0])); } catch (e) { return false; } };
    const mine = cards.filter(c => c[1] === id && !fut(c)).sort((a, b) => b[0] - a[0]);
    let O = null; try { if (!A._own || !A._oshiOwn) { A._oshiOwn = 1; A.ownLoad(); } O = A.ownSet(); } catch (e) {}
    r.n = mine.length; r.has = O && O.size ? mine.filter(c => O.has(c[0])).length : -1;
    r.card = mine[0] || null;
  }
  if (sto) {
    let read = new Set(); try { read = A.stReadSet(); } catch (e) {}
    const cnt = sids => [sids.filter(x => read.has(x)).length, sids.length];
    r.self = sto.self && sto.self[id] ? cnt([sto.self[id]]) : null;
    const cs = []; (cards || []).forEach(c => { if (c[1] === id && sto.cards && sto.cards[c[0]]) sto.cards[c[0]].forEach(pt => cs.push(pt[1])); });
    r.cardSt = cs.length ? cnt(cs) : null;
    const tk = (sto.talks || []).filter(t => (t[2] || []).includes(id)).map(t => t[3] || t[4]).filter(Boolean);
    r.talk = tk.length ? cnt(tk) : null;
  }
  return r;
}
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
function barRow(label, v, extra) {
  if (!v) return '';
  return '<li><span>' + T(label) + '</span><i style="--p:' + pct(v[0], v[1]) + '%"></i><b>' + v[0] + '/' + v[1] + '</b>' + (extra || '') + '</li>';
}
function progHtml(r) {
  const b = r.b;
  let h = '<div class="os-pc" style="--c:' + r.color + '"><div class="hd"><img src="' + sdLocal(r.id) + '" alt="" loading="lazy"><div><b class="notranslate">' + esc(r.name) + '</b><small>'
    + esc(b ? (b.today ? tr('今天生日！') : F('生日 {0}/{1} · 還有 {2} 天', b.m, b.d, b.days)) : '') + '</small></div></div>';
  if (r.card) h += '<button type="button" class="nw" data-act="ovGo" data-k="card" data-id="' + r.id + '"><img src="' + esc(thumbUrl(r.card, false)) + '" alt="" loading="lazy" referrerpolicy="no-referrer"><span><small>' + T('最新卡') + '</small><b>' + esc(r.card[7]) + '</b></span>' + IC.chev + '</button>';
  h += '<ul class="bars">';
  if (r.n != null) h += r.has >= 0 ? barRow('持有', [r.has, r.n]) : '<li><span>' + T('持有') + '</span><button type="button" class="os-lnk" data-act="ovGo" data-k="own">' + T('還沒有持卡紀錄，去登記') + '</button></li>';
  h += barRow('個人劇情', r.self) + barRow('卡片劇情', r.cardSt) + barRow('區域對話', r.talk);
  return h + '</ul></div>';
}

/* 推角主題：'sekai-oshi-theme'＝'0' 時關（js/gx.js 照這個決定要不要換主色）；預設開 */
const TK = 'sekai-oshi-theme';
export function themeOn() { try { return localStorage.getItem(TK) !== '0'; } catch (e) { return true; } }
function themeToggle(inp) {
  try { if (inp.checked) localStorage.removeItem(TK); else localStorage.setItem(TK, '0'); } catch (e) {}
  try { window.dispatchEvent(new CustomEvent('sekai-oshi', { detail: { id: String(getOshi()) } })); } catch (e) {}   // js/gx.js 收到就重算主題
  setTimeout(() => { const s = el && el.querySelector('#osSet'); if (s) s.innerHTML = setHtml(); }, 80);
}
const themeLive = () => { const s = document.getElementById('gx-oshi-theme'); return !!(s && s.textContent); };

/* 推角提醒：「我的帳號」的偵測訂閱（schedule），params 帶 oshi:1 認得是這裡開的；推播／Email 照帳號的通知設定 */
const RMD = [['gacha_start', '卡池開放', '推角 UP 的卡池開放前一天'], ['bday', '生日', '推角生日的前一天'], ['event_start', '活動開始', '推角是加成角色的活動開始前一天']];
const wParams = w => { try { return typeof w.params === 'string' ? JSON.parse(w.params) : (w.params || {}); } catch (e) { return {}; } };
const rmdFind = what => ((A.state && A.state.watches) || []).find(w => w.kind === 'schedule' && +wParams(w).oshi === 1 && wParams(w).what === what);
function rmdParams(what) {
  const l = getList(), p = { what, before_h: 24, oshi: 1 };
  if (what === 'gacha_start') p.ch = [...new Set([].concat(...l.map(chKeys)))].join(',');
  else p.chara = l.join(',');
  return p;
}
const rmdName = what => tr('推角提醒') + '：' + tr(RMD.find(r => r[0] === what)[1]) + '（' + getList().map(shortName).join('、') + '）';
/* 訂閱清單有沒有重新載到：loadWatches 有回傳就看回傳，沒有（舊版）就看 state.watches 有沒有換新陣列。
   寫入成功但清單沒載到時不能照舊資料畫開關（會重複建立或刪到已刪的），改顯示「載入失敗／重試」 */
const wOk = (r, w0) => r === undefined ? A.state.watches !== w0 : !!r;
function wBad() { A._oshiWok = 0; A._oshiW = 2; const x = el && el.querySelector('#osSet'); if (x) x.innerHTML = setHtml(); }
async function rmdToggle(inp) {
  const what = inp.dataset.w, w = rmdFind(what), on = inp.checked;
  inp.disabled = true;
  try {
    if (!on && w) await A.api('/api/watches?id=' + encodeURIComponent(w.id), { method: 'DELETE', timeout: 20000 });
    else if (on && !w) await A.api('/api/watches', { method: 'POST', body: { kind: 'schedule', name: rmdName(what), params: rmdParams(what), cooldown_s: 300 }, timeout: 20000 });
    const w0 = A.state.watches, r = await A.loadWatches();
    if (!wOk(r, w0)) wBad();
    toast(tr(on ? '已開啟：照「我的帳號」的通知設定用推播或 Email 通知' : '已關閉這項提醒'));
  } catch (er) {
    inp.checked = !on;
    toast(tr(/watch_limit/.test((er && er.message) || '') ? '訂閱已達上限（20 個），先到「我的帳號」刪掉用不到的' : '設定失敗，請稍後再試'));
  }
  inp.disabled = false;
}
/* 推角換了：已經開著的推角提醒跟著換對象（全部清掉推角就一起刪） */
async function rmdSync() {
  if (!A || !A.state || !A.state.me || !A._oshiWok) return;
  const l = getList();
  for (const [what] of RMD) {
    const w = rmdFind(what); if (!w) continue;
    try {
      if (!l.length) { await A.api('/api/watches?id=' + encodeURIComponent(w.id), { method: 'DELETE', timeout: 20000 }); continue; }
      const p = rmdParams(what), q = wParams(w);
      if (p.ch !== q.ch || p.chara !== q.chara) await A.api('/api/watches?id=' + encodeURIComponent(w.id), { method: 'PATCH', body: { params: p, name: rmdName(what) }, timeout: 20000 });
    } catch (e) {}
  }
  try { const w0 = A.state.watches; if (!wOk(await A.loadWatches(), w0)) wBad(); } catch (e) {}
}
function setHtml() {
  const on = themeOn(), me = A.state && A.state.me;
  let h = '<label class="os-sw"><input type="checkbox" data-ch="theme"' + (on ? ' checked' : '') + '><i></i><span>' + T('推角主題色') + '<small>' + T(on && !themeLive() ? '要先打開快速開關的「團體遊戲元素」才會套用' : '全站主色、Q 版與團徽換成主推的；文字對比照 WCAG AA 自動調深淺') + '</small></span></label>';
  h += '<h4>' + T('推角提醒') + '</h4>';
  if (me === null) return h + '<p class="os-note">' + T('登入後可以在卡池開放、生日、活動開始前一天收到推播或 Email。') + '</p><button type="button" class="os-btn" data-act="login">' + T('登入') + '</button>';
  if (!me || !A._oshiWok) {   // 訂閱清單這次開站還沒抓過：抓完再畫開關（不然全部看起來是關的）
    /* loadWatches 失敗時不會丟例外（自己吞掉、只寫 wBusy），之前一律當成功：開關全部畫成「關」，這時再打開會多建一筆重複的訂閱。
       成功時 state.watches 一定換成新陣列，沒換＝沒載到：顯示失敗與重試（_oshiW＝2），不畫開關 */
    if (me && !A._oshiW) { A._oshiW = 1; const w0 = A.state.watches; Promise.resolve(A.loadWatches()).catch(() => {}).then(r => { const ok = wOk(r, w0); A._oshiWok = ok ? 1 : 0; A._oshiW = ok ? 1 : 2; const s = el && el.querySelector('#osSet'); if (s) s.innerHTML = setHtml(); }); }
    if (me && A._oshiW === 2) return h + '<p class="os-note">' + T('載入失敗') + ' <button type="button" class="os-lnk" data-act="rmdRetry">' + T('重試') + '</button></p>';
    return h + loading();
  }
  const jp = A.SRV === 'jp';
  h += RMD.map(r => { const dis = jp && r[0] !== 'bday'; return '<label class="os-sw"><input type="checkbox" data-ch="rmd" data-w="' + r[0] + '"' + (rmdFind(r[0]) ? ' checked' : '') + (dis ? ' disabled' : '') + '><i></i><span>' + T(r[1]) + '<small>' + T(dis ? '日服的卡池與活動提醒還沒有接上，目前只支援台服' : r[2]) + '</small></span></label>'; }).join('');
  return h + '<p class="os-note" style="margin:6px 0 0">' + T('預設都是關的。推播或 Email 照「我的帳號」的通知設定送；換推角時已開的提醒會跟著換。') + ' <button type="button" class="os-lnk" data-act="login">' + T('通知設定') + '</button></p>';
}

/* 分段（可摺疊）：key、標題、圖示、內容 id */
function fold(k, title, ic, body, openDef) {
  const open = V.fold[k] != null ? V.fold[k] : openDef;
  return '<details class="os-fold" data-f="' + k + '"' + (open ? ' open' : '') + '><summary>' + IC[ic] + '<span>' + T(title) + '</span><small id="osF_' + k + '"></small>' + IC.chev + '</summary><div class="os-fb" id="' + body + '">' + loading() + '</div></details>';
}
let ovSongs = [];
function paneOv(p) {
  const ids = getList(), wide = isWide();
  if (!V.fold) V.fold = {};
  p.innerHTML = fold('tl', '接下來', 'clock', 'osTl', true) + fold('pg', '收藏與劇情進度', 'card', 'osPg', wide)
    + fold('sg', '相關歌曲', 'note', 'osSg', wide) + fold('st', '主題色與提醒', 'bell', 'osSet', false);
  const now = Date.now(), alive = () => el && tab === 'ov' && ids.join() === getList().join();
  const $ = id => el.querySelector('#' + id), sm = (k, t) => { const x = $('osF_' + k); if (x) x.textContent = t; };
  $('osSet').innerHTML = setHtml();
  sm('st', T(themeOn() ? '主題色開' : '主題色關'));
  needEv().then(ev => {
    if (!alive()) return;
    const all = timeline(ids, ev, now), b = $('osTl');
    if (!ev && !all.length) { b.innerHTML = failBox('活動資料'); return; }   // 活動資料沒載到、又沒有別的可列：之前會說成「最近沒有推角的卡池、活動或生日」
    const n = all.filter(x => x.e > now).length;
    sm('tl', n ? F('{0} 項', n) : '');
    b.innerHTML = all.length ? '<div class="os-tls">' + all.slice(0, V.tlN).map(x => tlRow(x, now)).join('') + '</div>'
      + (all.length > V.tlN ? '<div class="os-more"><button type="button" class="os-btn" data-act="ovMore">' + T('顯示更多') + '</button></div>' : '')
      : '<div class="os-empty">' + T('最近沒有推角的卡池、活動或生日') + '</div>';
  });
  Promise.all([needCards(), needStories()]).then(([cards, sto]) => {
    if (!alive()) return;
    if (!cards && !sto) { $('osPg').innerHTML = failBox('卡片與劇情資料'); return; }
    const rs = ids.map(id => summ(id, cards, sto, now));
    const ownN = rs.filter(r => r.has >= 0);
    sm('pg', ownN.length ? F('持有 {0}%', pct(ownN.reduce((a, r) => a + r.has, 0), ownN.reduce((a, r) => a + r.n, 0))) : '');
    $('osPg').innerHTML = '<div class="os-pcs">' + rs.map(progHtml).join('') + '</div>';
  });
  Promise.all([needSongs(), needVoc()]).then(([songs, voc]) => {
    if (!alive()) return;
    if (!songs || !voc) { $('osSg').innerHTML = failBox('歌曲資料'); return; }
    const by = {};
    ids.forEach(id => buildSongs(id, songs, voc).forEach(r => { const o = by[r.s.id] || (by[r.s.id] = { s: r.s, vs: r.vs, sel: 0, who: [] }); o.who.push(id); }));
    const rows = Object.values(by).sort((a, b) => (b.s.published || 0) - (a.s.published || 0) || b.s.id - a.s.id);
    ovSongs = rows.slice(0, 5);
    sm('sg', F('{0} 首', rows.length));
    const jk = s => A.ASSET + '/music/jacket/' + s.jkt + '/' + s.jkt + '.webp';
    $('osSg').innerHTML = rows.length ? '<div class="os-songs">' + ovSongs.map((r, i) => '<div class="os-song"><img src="' + esc(jk(r.s)) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"><div class="t"><b>' + esc(r.s.title) + '</b><span>' + esc(r.who.map(shortName).join('、') + ' · ' + tr(VT[r.vs[0][1]] || r.vs[0][2])) + '</span></div><button type="button" class="os-play" data-act="ovSong" data-i="' + i + '" aria-label="' + esc(tr('播放') + ' ' + r.s.title) + '">' + IC.play + '</button></div>').join('') + '</div>'
      + '<div class="os-more"><button type="button" class="os-btn" data-act="tab" data-v="songs">' + esc(F('看{0}的全部歌曲', shortName(cid))) + '</button></div>'
      : '<div class="os-empty">' + T('沒有符合的歌曲') + '</div>';
  });
}
function ovGo(b) {
  const k = b.dataset.k, id = b.dataset.id;
  if (k === 'card') { cid = +id; tab = 'cards'; V.rar = 'all'; render(); const t = el && el.querySelector('.os-tabs'); if (t) t.scrollIntoView({ block: 'start' }); return; }
  close();
  try {
    if (k === 'g') A.go('gacha', { patch: { gachaGid: id } });
    else if (k === 'e') A.go('evinfo', { patch: { eiId: +id, eiQ: '' } });
    else if (k === 'own') A.go('rate');
  } catch (e) {}
}
/* 倒數每秒對一次（只改有變的字） */
function cdTick() {
  if (!el || tab !== 'ov') return;
  const now = Date.now();
  el.querySelectorAll('.os-cd[data-a]').forEach(x => { const t = cdText(+x.dataset.a, +x.dataset.b, now); if (x.textContent !== t) x.textContent = t; });
}

/* ---- 分享圖（js/oshi-share.js 自繪 Canvas，按了才載） ---- */
let shUrl = '';
function shareOpen() {
  const ids = getList(); if (!ids.length || !el) return;
  const box = el.querySelector('.os-shv') || el.appendChild(Object.assign(document.createElement('div'), { className: 'os-shv' }));
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', tr('分享圖'));
  box.innerHTML = '<div class="os-shc">' + loading('分享圖產生中…') + '</div>';
  box.hidden = false;
  const now = Date.now();
  Promise.all([needCards(), needStories(), needEv()]).then(([cards, sto, ev]) => {
    const rs = ids.map(id => summ(id, cards, sto, now)), tl = timeline(ids, ev, now).filter(x => x.e > now);
    rs.forEach(r => { const x = tl.find(t => t.k !== 'b' && t.who.includes(r.id)); const dd = x ? Math.floor((now < x.s ? x.s - now : x.e - now) / DAY) : 0; r.next = x ? { n: x.n, tag: x.k === 'g' ? tr(x.tag) : x.tag, cd: dd ? F(now < x.s ? '{0} 天後開始' : '剩 {0} 天', dd) : cdText(x.s, x.e, now) } : null; });
    return import(new URL('/js/oshi-share.js?v=6b549699f6', location.origin).href).then(m => m.make({ rs, tr, F, unitName: u => tr(UNIT_N[u]), asset: A.ASSET, dark: pageDark() }));
  }).then(blob => {
    if (!el || box.hidden) return;
    if (shUrl) URL.revokeObjectURL(shUrl);
    shUrl = URL.createObjectURL(blob);
    const file = typeof File === 'function' ? new File([blob], 'oshi.png', { type: 'image/png' }) : null;
    const canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] }));
    box._file = file;
    box.innerHTML = '<div class="os-shc"><img src="' + shUrl + '" alt="' + T('我的推角分享圖') + '"><div class="os-line" style="justify-content:center">'
      + '<a class="os-btn p" href="' + shUrl + '" download="oshi.png">' + T('下載圖片') + '</a>'
      + (canShare ? '<button type="button" class="os-btn" data-act="shareSend">' + IC.share + T('分享') + '</button>' : '')
      + '<button type="button" class="os-btn" data-act="shareClose">' + T('關閉') + '</button></div></div>';
    const a = box.querySelector('a'); if (a) a.focus();
  }).catch(() => { if (el && !box.hidden) box.innerHTML = '<div class="os-shc"><div class="os-empty">' + T('分享圖產生失敗，請稍後再試') + '</div><div class="os-line" style="justify-content:center"><button type="button" class="os-btn" data-act="shareClose">' + T('關閉') + '</button></div></div>'; });
}
function shareClose() { const b = el && el.querySelector('.os-shv'); if (b) { b.hidden = true; b.innerHTML = ''; } const s = el && el.querySelector('[data-act="share"]'); if (s) s.focus(); }

/* ---------------- 事件 ---------------- */
function onClick(e) {
  const b = e.target.closest && e.target.closest('[data-act]');
  if (!b || !el || !el.contains(b)) return;
  const a = b.dataset.act, s = loadS();
  switch (a) {
    case 'close': return close();
    case 'retryPane': return renderPane();
    case 'evRetry': evSt = 0; return renderPane();
    case 'rmdRetry': { A._oshiW = 0; const x = el.querySelector('#osSet'); if (x) x.innerHTML = setHtml(); return; }
    case 'pickOpen': picking = true; pickSel = getList(); return render();
    case 'pickBack': picking = false; return render();
    case 'pickClear': setList([]); cid = 0; return close();
    case 'pick': {
      const id = +b.dataset.id, k = pickSel.indexOf(id);
      if (k >= 0) pickSel.splice(k, 1);
      else if (pickSel.length >= OSHI_MAX) return toast(A.fmt(tr('最多選 {0} 位'), OSHI_MAX));
      else pickSel.push(id);
      const sc = el.querySelector('.os-body'), y = sc ? sc.scrollTop : 0;
      render(); if (sc) sc.scrollTop = y;
      const nb = el.querySelector('.os-pk[data-id="' + id + '"]'); if (nb) nb.focus();
      return;
    }
    case 'pickDone': {
      if (!pickSel.length) { setList([]); cid = 0; return close(); }
      const old = getList().join(), first = !cid;
      setList(pickSel); picking = false;
      if (!pickSel.includes(cid) || first) cid = pickSel[0];
      V.lb = -1; V.cardN = 60; V.songN = 80; V.vcat = ''; V.rar = 'all'; V.songF = 'all'; vSel = null; stopVoice();
      if (first) tab = 'ov';
      render(); const body = el.querySelector('.os-body'); if (body) body.scrollTop = 0;
      if (old !== pickSel.join()) { rmdSync(); toast(tr('已設為推角：') + pickSel.map(shortName).join('、')); }
      return;
    }
    case 'focus': {
      const id = +b.dataset.id; if (id === cid) return;
      cid = id; V.lb = -1; V.cardN = 60; V.songN = 80; V.vcat = ''; V.rar = 'all'; V.songF = 'all'; vSel = null; stopVoice();
      return render();
    }
    case 'share': return shareOpen();
    case 'ovGo': return ovGo(b);
    case 'ovMore': V.tlN += 8; return paneOv(pane());
    case 'ovSong': { const list = ovSongs.map(x => songFor(x)); return playSongs(list, list[+b.dataset.i]); }
    case 'shareClose': return shareClose();
    case 'shareSend': { const f = b.closest('.os-shv')._file; try { navigator.share({ files: [f], title: tr('我的推角') }).catch(() => {}); } catch (x) {} return; }
    case 'login': close(); try { A.go('account'); } catch (x) {} return;
    case 'tab': return setTab(b.dataset.v);
    case 'bdVoice': {
      const id = cid;
      b.disabled = true;
      return needCards().then(() => voices(id)).then(l => {
        b.disabled = false;
        if (!el || id !== cid) return;   // 等清單時已經關掉推角頁或換了人：不要再出聲（關掉後沒有地方可以停）
        const own = l.filter(v => v.cat === 'bd'), pool = own.length ? own : l.filter(v => v.cat === 'logbo');
        if (!l.length || (!pool.length && l.bad)) return errShow(null, { what: '語音清單', src: '素材站', title: '語音清單抓不到', hint: '語音來自外部素材站，可能暫時連不上；稍後再試。' });
        if (!pool.length) return toast(tr('找不到生日語音'));
        const v = pool[Math.floor(Math.random() * pool.length)];
        playVoice(v.url, () => {}).then(ok => { if (ok) toast(v.label); });
      });
    }
    // 卡面
    case 'trained': V.trained = b.dataset.v === '1'; if (V.lb >= 0) { lbRender(); return paneCards(pane()); } return paneCards(pane());
    case 'rar': V.rar = b.dataset.v; V.cardN = 60; return paneCards(pane());
    case 'cardMore': V.cardN += 60; return paneCards(pane());
    case 'card': needStories(); return lbOpen(+b.dataset.i);
    case 'lbClose': return lbClose();
    case 'lbPrev': return lbStep(-1);
    case 'lbNext': return lbStep(1);
    case 'gachaVoice': {
      const c = cardList[V.lb]; if (!c) return;
      if (vaUrl) { stopVoice(); return; }
      return listDir('sound/gacha/get_voice/').then(l => {
        if (!el || cardList[V.lb] !== c) return;   // 等目錄時已經關掉或換到別張：不要播上一張的語音
        if (l.fail) return errShow(null, { what: '語音清單', src: '素材站', title: '語音清單抓不到', hint: '語音來自外部素材站，可能暫時連不上；稍後再試。' });   // 之前目錄抓不到也說成「這張卡沒有招募語音」
        if (!l.dirs.includes(c[8])) return toast(tr('這張卡沒有招募語音'));
        playVoice(l.base + '/sound/gacha/get_voice/' + c[8] + '/' + c[8] + '.mp3');
      });
    }
    case 'cardStory': {
      const c = cardList[V.lb]; if (!c) return;
      const parts = (D.stories && D.stories.cards[c[0]] || []).map(pt => ({ kind: 'card', sid: pt[1], abn: c[8], title: c[7], sub: tr(pt[2] === 's' ? '支線劇情（後篇）' : '支線劇情（前篇）'), label: tr(pt[2] === 's' ? '後篇' : '前篇') }));
      const r = parts.find(x => x.sid === b.dataset.sid); if (r) openStory(r, parts);
      return;
    }
    // 歌曲
    case 'songF': V.songF = b.dataset.v; V.songN = 80; return paneSongs(pane());
    case 'songMore': V.songN += 80; return paneSongs(pane());
    case 'songVer': { const r = songRows[+b.dataset.i]; if (!r) return; r.sel = +b.dataset.j; return paneSongs(pane()); }
    case 'playSong': { const r = songRows[+b.dataset.i]; if (!r) return; const list = songRows.map(x => songFor(x)); return playSongs(list, list[+b.dataset.i]); }
    case 'playAll': return playSongs(songRows.map(x => songFor(x)));
    case 'shuffle': return playSongs(songRows.map(x => songFor(x)), null, true);
    case 'ampOpen': try { window.dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: '' } })); } catch (x) {} return;
    // 劇情
    case 'story': { const nav = storyNav(b.dataset.k), r = nav && nav[+b.dataset.i]; if (r) openStory(r, nav); return; }
    case 'evToggle': V.open[b.dataset.k] = !V.open[b.dataset.k]; return paneStory(pane());
    case 'storyMore': V.storyN[b.dataset.k] += b.dataset.k === 'talk' ? 48 : 12; return paneStory(pane());
    // 語音
    case 'vcat': V.vcat = b.dataset.v; return paneVoice(pane());
    case 'voice': {
      const u = b.dataset.u;
      if (vaUrl === u) { stopVoice(); return voicePaint(); }
      vSel = { u, n: b.dataset.n }; vnow();
      playVoice(u, () => voicePaint()); return voicePaint();
    }
    case 'setAlarmVoice': if (!vSel) return; s.vo = { u: vSel.u, n: shortName(cid) + ' · ' + vSel.n }; saveS(s); vnow(); el.querySelectorAll('.os-vc').forEach(x => x.classList.toggle('al', x.dataset.u === vSel.u)); return toast(tr('已設為提醒語音'));
    // 提醒
    case 'tmPreset': s.tm.min = +b.dataset.v; saveS(s); return renderPane();
    case 'tmStart': s.tm.end = Date.now() + Math.max(1, s.tm.min) * 60000; s.tm.left = 0; saveS(s); renderPane(); return toast(tr('計時開始'));
    case 'tmPause': s.tm.left = Math.max(0, s.tm.end - Date.now()); s.tm.end = 0; saveS(s); return renderPane();
    case 'tmResume': s.tm.end = Date.now() + s.tm.left; s.tm.left = 0; saveS(s); return renderPane();
    case 'tmStop': s.tm.end = 0; s.tm.left = 0; saveS(s); return renderPane();
    case 'alTest': return fire('timer', Object.assign(s, { tm: Object.assign(s.tm, { lab: tr('這是測試提醒') }) }), 0);
    case 'voRand': s.vo = null; saveS(s); return renderPane();
    case 'toVoice': return setTab('voice');
  }
}
function onChange(e) {
  const t = e.target, k = t && t.dataset && t.dataset.ch; if (!k) return;
  if (k === 'theme') return themeToggle(t);
  if (k === 'rmd') return rmdToggle(t);
  const s = loadS();
  if (k === 'tmMin') { s.tm.min = Math.max(1, Math.min(600, Math.round(+t.value) || 25)); saveS(s); return renderPane(); }
  if (k === 'tmLab') { s.tm.lab = String(t.value || '').slice(0, 40); return saveS(s); }
  if (k === 'alT') { s.al.t = t.value || '07:30'; s.al.next = s.al.on ? nextAt(s.al.t) : 0; saveS(s); return renderPane(); }
  if (k === 'alOn') { s.al.on = t.checked ? 1 : 0; s.al.next = t.checked ? nextAt(s.al.t) : 0; saveS(s); renderPane(); if (t.checked) toast(tr('鬧鐘已開啟（網頁要開著才會響）')); return; }
  if (k === 'alRep') { s.al.rep = t.checked ? 1 : 0; saveS(s); return renderPane(); }
  if (k === 'evMin') { s.ev.min = Math.max(1, Math.min(1440, Math.round(+t.value) || 30)); saveS(s); return renderPane(); }
  if (k === 'evOn') { s.ev.on = t.checked ? 1 : 0; saveS(s); needEv().then(() => { sched(); if (el && tab === 'alarm') renderPane(); }); return; }
  if (k === 'nt') {
    if (!t.checked) { s.nt = 0; saveS(s); return renderPane(); }
    const go = p => { const x = loadS(); x.nt = p === 'granted' ? 1 : 0; saveS(x); if (el && tab === 'alarm') renderPane(); };
    try { const r = Notification.requestPermission(go); if (r && r.then) r.then(go); } catch (x) { go('denied'); }
  }
}
