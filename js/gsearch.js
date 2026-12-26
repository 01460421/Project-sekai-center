/* ---------- 全站搜尋（頁首搜尋／⌘K 指令面板）：js/gx.js 開站後才載這支，主程式沒有預算 ----------
   為什麼：原本的指令面板只用「全形半形、大小寫不分的包含比對」找日文曲名、角色正式名、首頁載過的活動，
   搜「lost」「goukoku」「告訴你的世界」「ick」「電台」都找不到東西；卡片與劇情根本不在搜尋範圍裡。
   做法：包住 js/app.js 的 buildCmd()（指令面板每次 render 都會叫它產生結果列），原本的結果照算，
   再把「頁面與功能、歌曲、角色、卡片、活動、劇情」換成這裡的比對，依類別分組排好交回去 —— 主程式一行不改（js/gx.js 只多一行載入）：
   · 結果列還是主程式模板畫的那幾顆按鈕（↑↓ 選擇、Enter 開啟、點擊都沿用原本的行為），
     分組標題與「看更多」的樣子只靠這裡加的 data-* 屬性＋CSS（不插節點，不跟 React 搶 DOM）：
     組標題是第一列的 ::before（button::after 已被全站拿去放大觸控範圍，不能用），圖示是把標籤膠囊換成 SVG 遮罩
   · 比對：大小寫、全形半形、片假名平假名、常見標點都不分；繁體簡體互通（data/t2s-chars.js 逐字轉簡體再比）；
     歌曲用 js/songsearch.js（中文譯名、英文名、暱稱、羅馬拼音）；角色另有日文名、英文名與圈內簡稱（ick、mfy…）
   · 排序（同一組內）：完全符合 40 ＞ 開頭符合 30 ＞ 包含 20 ＞ 別名／羅馬拼音／附屬欄位命中 11–14；
     例外：卡片的角色、稀有度、屬性是「篩選字」，完全符合給 24（搜 ick、4星 列出一歌、四星的卡）；多個關鍵字分散命中 15（都完全符合 24）；
     活動期數完全符合 45；頁面的關鍵字（電台、推角…）完全符合 35。同分時卡片與活動新的在前，其他照資料順序
   · 組的順序：先看每組第一名落在哪一級（完全／開頭／包含／別名），同一級再照固定順序
     （指令永遠最上面，接著歌曲、角色、卡片、活動、劇情、頁面與功能、卡池、選曲、教學、預設）：搜 188 先看到活動、搜 lost 先看到歌曲
   · 每組前 5 筆，超過的話最後一列是「看更多」：有對應頁面的帶著搜尋字跳過去，沒有的就在面板裡展開
   · 最近搜尋：開了某一筆結果就記下搜尋字（localStorage 'sekai-gs-recent'，最多 8 筆），沒打字時列在最上面，可清除
   · 資料都是站上既有的索引，第一次打字才載：歌曲別名＋繁簡表（songsearch 那兩份）、卡片索引、劇情目錄（含活動名）、
     另一個伺服器的榜線資料庫只取活動名（台服看得到日文活動名、日服看得到台服譯名；兩服期數一致）
   · 口語問題與音遊術語（INTENT）：「怎麼變強」「新手」「該抽哪個」直接給教學大全的「第一週新手」；AP、FC、定數、APD、B30 給 B30 產生器、
     依難度排的歌曲清單與相關教學 —— 這一組永遠排第一（以前搜「怎麼變強」0 筆，搜「AP」先給 Android App）
   · 短英文縮寫（2～3 個英數字，AP、FC、ick）只認完全符合與開頭符合，不做「包含」：AP 不再配到 Android App、Happy Birthday
   · 找不到任何結果：不只剩要登入的「問小幫手」，另外列新手入門、教學大全搜這個字與熱門入口
   · 效能：連續打字時 debounce（90ms 內又打字就先沿用上一份結果），每次比對用 performance.now() 量，
     結果放在 window.__gsPerf（last／max／avg／n；base＝主程式原本那份、own＝這裡的比對、parts＝各組耗時，毫秒）；按 Enter 時若還在等，就立刻算好再交給原本的 Enter 處理 */

const DEB = 90, RK = 'sekai-gs-recent', RMAX = 8, CAP = 5;
const SS_URL = '/js/songsearch.js?v=860456b68e';
let APP = null, SS = null, AL = null, TS = null, CARDS = null, CHARAS = null, ST = null, EVALT = null;
let ver = 0, loading = false, stT = 0;
const perf = { last: 0, max: 0, avg: 0, n: 0 };

/* ---------- 正規化（同 js/songsearch.js 的規則，這支自己帶一份，資料還沒載完也能比） ---------- */
const PUNCT = /[\s　・·'’"“”!！?？.,，、。:：;；~〜～\-‐–—_()（）[\]［］「」『』【】#＃]/g;
const HAN = /[㐀-鿿]/;
const kata2hira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
function norm(t) {
  let x = String(t == null ? '' : t);
  try { x = x.normalize('NFKC'); } catch (e) {}
  return kata2hira(x.toLowerCase()).replace(PUNCT, '');
}
const toS = x => { if (!TS || !x || !HAN.test(x)) return ''; let o = ''; for (const c of x) o += TS.get(c) || c; return o; };
const loose = r => (SS && SS.loose ? SS.loose(r) : String(r || ''));
const F = t => { const n = norm(t); return [n, toS(n), t]; };   // 一個欄位：[正規化, 簡體版（沒有漢字就是空字串）, 原文（容錯比對要切單字）]

/* ---------- 等級搜尋 ----------
   「29+」「Lv31+」：官方等級（日服 v7.2.0 新制，含 +；js/offlv.js，第一次搜才載）＝ 29+ 的 EXPERT／MASTER／APPEND 譜面；
   「Lv31」（要打 Lv）：遊戲內等級 31（歌曲清單開著官方等級時照官方等級）。單打數字照舊是找曲名（「8.32」「25時」） */
const LV_D = [['expert', 'EXPERT'], ['master', 'MASTER'], ['append', 'APPEND']];
let olvWait = 0, olvFail = 0;
function lvQ(raw) {
  let t = String(raw == null ? '' : raw); try { t = t.normalize('NFKC'); } catch (e) {}
  const m = /^(?:(lv)\.?\s*)?(\d{1,2})\s*(\+)?$/i.exec(t.trim());
  if (!m || (!m[1] && !m[3])) return null;
  const n = +m[2]; if (n < 5 || n > 40) return null;
  return { n, plus: !!m[3], v: n + (m[3] ? 0.5 : 0), t: n + (m[3] ? '+' : '') };
}
/* 從搜尋帶條件過去的頁：先把那一頁的篩選回到預設再套這次的，上一次留下的團體、MV、等級篩選才不會疊上來。
   spr（只看練習清單）與卡池的 gu、gLive 不寫進網址，_urlReset 沒有；songView 是顯示方式，維持使用者選的 */
const fresh = (p, patch) => { const o = Object.assign({}, APP._urlReset(p), p === 'songs' ? { spr: false } : p === 'gacha' ? { gu: 'all', gLive: '' } : {}, patch); if (!('songView' in patch)) delete o.songView; return o; };
const lvGo = L => () => APP.go('songs', { patch: fresh('songs', L.plus ? { sq: L.t, sp: 1 } : { slv0: String(L.n), slv1: String(L.n), sp: 1 }) });

/* ---------- 比對與計分 ---------- */
function mkQ(raw) {
  let nf = String(raw || '').trim();
  try { nf = nf.normalize('NFKC'); } catch (e) {}
  const toks = nf.split(/\s+/).map(norm).filter(Boolean);
  const k = toks.join('');
  const m = /^(?:第|#|ev|event)?\s*(\d{1,4})\s*(?:期)?$/i.exec(nf);
  return { raw: String(raw || '').trim(), k, t: toS(k), toks: toks.map(x => [x, toS(x), /^[a-z0-9]{2,}$/.test(x) ? loose(x) : '']), r: /^[a-z0-9]{2,}$/.test(k) ? loose(k) : '', ev: m ? +m[1] : 0, one: k.length === 1 && !HAN.test(k),
    sa: /^[a-z0-9]{2,3}$/.test(k) && /[a-z]/.test(k) };   // 短英文縮寫（AP、FC、ick）：不做「包含」比對
}
// 短縮寫在原文裡是不是一個完整的字（「Android App」裡的 ap 不算，「AP／FC」的 AP 算）
function wordIn(t, Q) {
  let x = String(t == null ? '' : t); try { x = x.normalize('NFKC'); } catch (e) {}
  return new RegExp('(^|[^a-z0-9])' + Q.k + '([^a-z0-9]|$)', 'i').test(x);
}
// 一個欄位對整串關鍵字：4 完全符合、3 開頭、2 包含、0 沒有（單一個英數／假名只認完全與開頭，免得一個字母命中一大片）
function lv(f, Q) {
  const n = f[0], s = f[1];
  if (!n) return 0;
  if (n === Q.k || (Q.t && s && s === Q.t)) return 4;
  if (n.startsWith(Q.k) || (Q.t && s && s.startsWith(Q.t))) return 3;
  if (!Q.one && !Q.sa && (n.includes(Q.k) || (Q.t && s && s.includes(Q.t)))) return 2;
  return 0;
}
const tokIn = (f, tk) => f[0].includes(tk[0]) || (!!tk[1] && !!f[1] && f[1].includes(tk[1]));
/* it = { p: 主要名稱欄位, k: 關鍵字欄位, s: 附屬欄位, r: 寬鬆羅馬拼音 } → 分數（0＝不符合） */
function score(it, Q) {
  // 先用全部欄位接起來的字串快速排除（大部分項目一次 includes 就知道不符合），符合的才逐欄計分
  if (it._a == null) { const all = [].concat(it.p, it.k || [], it.s || []); it._a = all.map(f => f[0]).join('\u0001'); it._as = all.map(f => f[1]).join('\u0001'); it._r = (it.r || []).join('\u0001'); }
  if (Q.toks.length === 1) { if (!it._a.includes(Q.k) && !(Q.t && it._as.includes(Q.t)) && !(Q.r && it._r && it._r.includes(Q.r))) return 0; }
  else if (!Q.toks.every(tk => it._a.includes(tk[0]) || (!!tk[1] && it._as.includes(tk[1])) || (!!it._r && !!tk[2] && it._r.includes(tk[2])))) return 0;
  let b = 0;
  for (const f of it.p) { const l = lv(f, Q); if (l * 10 > b) b = l * 10; }
  if (b) return b;
  if (it.k) for (const f of it.k) { const l = lv(f, Q); const v = l === 4 ? 35 : l === 3 ? 25 : l === 2 ? 16 : 0; if (v > b) b = v; }
  if (b) return b;
  if (it.s) for (const f of it.s) { const l = lv(f, Q); const v = l === 4 && it.x ? 24 : l ? 10 + l : 0; if (v > b) b = v; }
  if (!b && Q.r && Q.r.length >= 2 && it.r && it.r.some(x => Q.sa ? x === Q.r || x.startsWith(Q.r) : x.includes(Q.r))) b = 11;
  if (b) return b;
  if (Q.toks.length > 1) {   // 「ick 4星」：每個關鍵字各自命中某個欄位
    const all = [].concat(it.p, it.k || [], it.s || []);
    if (Q.toks.every(tk => all.some(f => tokIn(f, tk)) || (it.r && !!tk[2] && it.r.some(x => x.includes(tk[2])))))
      return it.x && Q.toks.every(tk => all.some(f => f[0] === tk[0] || (!!tk[1] && f[1] === tk[1]))) ? 24 : 15;
  }
  return 0;
}

/* ---------- 角色：中日英名＋圈內簡稱（主程式的 CHARA_ID／Q_CHAR 也併進來） ---------- */
const CH = {
  1: ['星乃一歌', 'ほしのいちか', 'Ichika Hoshino', 'ick|一歌|いっちゃん'], 2: ['天馬咲希', 'てんまさき', 'Saki Tenma', '咲希'], 3: ['望月穂波', 'もちづきほなみ', 'Honami Mochizuki', 'hnm|穗波'],
  4: ['日野森志歩', 'ひのもりしほ', 'Shiho Hinomori', 'shh|志步'], 5: ['花里みのり', 'はなさとみのり', 'Minori Hanasato', 'mnr|實乃理'], 6: ['桐谷遥', 'きりたにはるか', 'Haruka Kiritani', 'hrk|遙'],
  7: ['桃井愛莉', 'ももいあいり', 'Airi Momoi', '愛莉'], 8: ['日野森雫', 'ひのもりしずく', 'Shizuku Hinomori', 'szk|雫'], 9: ['小豆沢こはね', 'あずさわこはね', 'Kohane Azusawa', 'khn|心羽'],
  10: ['白石杏', 'しらいしあん', 'An Shiraishi', '杏'], 11: ['東雲彰人', 'しののめあきと', 'Akito Shinonome', 'akt|彰人'], 12: ['青柳冬弥', 'あおやぎとうや', 'Toya Aoyagi', 'touya|冬彌'],
  13: ['天馬司', 'てんまつかさ', 'Tsukasa Tenma', 'tks|司'], 14: ['鳳えむ', 'おおとりえむ', 'Emu Otori', '笑夢'], 15: ['草薙寧々', 'くさなぎねね', 'Nene Kusanagi', '寧寧'],
  16: ['神代類', 'かみしろるい', 'Rui Kamishiro', '類'], 17: ['宵崎奏', 'よいさきかなで', 'Kanade Yoisaki', 'knd|奏'], 18: ['朝比奈まふゆ', 'あさひなまふゆ', 'Mafuyu Asahina', 'mfy|真冬'],
  19: ['東雲絵名', 'しののめえな', 'Ena Shinonome', '繪名'], 20: ['暁山瑞希', 'あきやまみずき', 'Mizuki Akiyama', 'mzk|瑞希|amia'], 21: ['初音ミク', 'はつねみく', 'Hatsune Miku', '初音未來|未來|初音|miku|米庫'],
  22: ['鏡音リン', 'かがみねりん', 'Kagamine Rin', '鈴|rin'], 23: ['鏡音レン', 'かがみねれん', 'Kagamine Len', '連|len'], 24: ['巡音ルカ', 'めぐりねるか', 'Megurine Luka', '流歌|luka'],
  25: ['MEIKO', 'めいこ', 'MEIKO', ''], 26: ['KAITO', 'かいと', 'KAITO', '']
};
const ATTR_L = ['帥氣 藍 cool 酷', '快樂 橘 黃 happy', '神秘 紫 mysterious', '可愛 粉 紅 cute', '純真 純潔 綠 pure'];
const ATTR_N = ['帥氣', '快樂', '神秘', '可愛', '純真'];
const RAR_L = { 1: '★1 1星 一星', 2: '★2 2星 二星', 3: '★3 3星 三星', 4: '★4 4星 四星 4★', 9: '生日 生日卡 birthday bd' };
const RAR_N = { 1: '★1', 2: '★2', 3: '★3', 4: '★4', 9: '生日' };

/* ---------- 資料：第一次打字才載 ---------- */
const srvJp = () => !!(APP && APP.SRV === 'jp');
const dataUrl = f => (window.scData ? window.scData(f) : new URL('/data/' + f + '?v=' + (((self.SC_DATA_V || {})[f]) || 't'), location.origin).href);
/* 資料到了：受影響的索引標成過期，稍後（不在打字的那一次 render 裡）重建好再重畫；重建前照用舊的，沒有舊的才當場建 */
const STALE = new Set();
let pbT = 0;
const refresh = () => { try { if (APP && APP.state && APP.state.cmdk && String(APP.state.cmdq || '').trim()) APP.setState({ gsV: ++ver }); } catch (e) {} };
function bump(keys) {
  ver++;
  if (!keys) return refresh();
  (keys === '*' ? ['pg', 'ch', 'cd', 'sg', 'ev', 'st'] : keys.split(' ')).forEach(k => STALE.add(k));
  if (!pbT) pbT = setTimeout(prebuild, 16);
}
function prebuild() {
  pbT = 0;
  try {
    const t = performance.now();
    STALE.forEach(k => { delete IX[k]; }); STALE.clear(); IX.sgSrc = null;
    pageIx(); charIx(); cardIx(); songIx(); evIx(); stIx();
    // 歌曲的羅馬拼音與別名鍵（js/songsearch.js 的 prep 有快取）也先算好，第一次打字就不用等
    if (SS && AL) (APP.state.songs || []).forEach(x => SS.prep(x.id, x.title + ' ' + (x.composer || '')));
    perf.build = +(performance.now() - t).toFixed(1);
  } catch (e) {}
  ver++; refresh();
}
/* 每份資料各記各的（1＝載入中或已載好，失敗記時間）：以前只有一個 loading 旗標，第一次打字剛好斷線的話，
   別名、繁簡表、卡片、劇情這一整個分頁都不會再載（搜不到卡片與譯名，要重新整理才好）。現在失敗的那一份隔 30 秒、下次打字時再試 */
const LD = {};
function once(k, fn) {
  if (LD[k] === 1 || Date.now() - (LD[k] || 0) < 3e4) return;
  LD[k] = 1;
  try { fn().catch(() => { LD[k] = Date.now(); }); } catch (e) { LD[k] = Date.now(); }
}
function load() {
  once('ss', () => import(new URL(SS_URL, location.origin).href).then(m => { if (!SS) { SS = m; bump('ch cd sg'); } return m.ready(); }).then(al => { if (!al) throw new Error('alias'); AL = al; bump('sg'); }));
  once('ts', () => APP.loadT2s().then(m => { if (!m) throw new Error('t2s'); TS = m; bump('*'); }));   // 跟頁內搜尋共用同一份（js/app.js）
  once('cd', () => import(dataUrl(srvJp() ? 'cards-index-jp.js' : 'cards-index.js')).then(m => {
    CARDS = (m.CARDS || []).filter(c => c[8] && c[9] !== 0); CHARAS = m.CHARAS || []; bump('ch cd');
  }));
  if (!loading) { loading = true; try { if (APP.state && !(APP.state.songs || []).length && APP.loadSongs) APP.loadSongs(); } catch (e) {} }
  // 劇情目錄最大（約 95 KB gzip），晚一點、跟另一服的活動名一起抓
  if (stT || (LD.st === 1 && LD.ea === 1)) return;
  stT = setTimeout(() => {
    stT = 0;
    once('st', () => import(dataUrl(srvJp() ? 'stories-index-jp.js' : 'stories-index.js')).then(m => { ST = { events: m.ST_EVENTS || [], units: m.ST_UNITS || [], special: m.ST_SPECIAL || [] }; bump('ev st'); }));
    /* 另一服的活動名：榜線資料庫是設定 window.BORDERS_DB 的一般腳本，主程式自己會載本服那份 —— 這裡只當文字抓、挑出 events 那一段，不碰全域 */
    once('ea', () => fetch(dataUrl(srvJp() ? 'borders-db.js' : 'borders-db-jp.js'), typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(20000) } : {}).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); }).then(t => {
      const i = t.indexOf('"events":'), j = i < 0 ? -1 : t.indexOf('],"borders"', i);
      if (j < 0) return;
      let a = null; try { a = JSON.parse(t.slice(i + 9, j + 1)); } catch (e) {}   // 格式對不上：不是連線問題，不重抓
      if (!Array.isArray(a)) return;
      const m = new Map(); a.forEach(e => { if (e && e.id) m.set(+e.id, String(e.name || '')); });
      EVALT = m; bump('ev');
    }));
  }, 30);
}

/* ---------- 索引（資料一變就重建；打字時只做字串比對） ---------- */
let IX = {};
function charIx() {
  if (IX.ch) return IX.ch;
  const A = APP, names = {};
  const add = (cid, n) => { if (!n) return; (names[cid] = names[cid] || new Set()).add(String(n)); };
  Object.keys(CH).forEach(cid => { const c = CH[cid]; add(cid, c[0]); add(cid, c[1]); add(cid, c[2]); add(cid, c[2].split(' ').reverse().join(' ')); add(cid, c[2].split(' ')[0]); c[3].split('|').forEach(x => add(cid, x)); });
  (CHARAS || A.state.rateChars || []).forEach(c => add(c[0], c[1]));
  Object.keys(A.CHARA_ID || {}).forEach(n => add(A.CHARA_ID[n], n));
  Object.keys(A.Q_CHAR || {}).forEach(n => add(A.Q_CHAR[n], n));
  const out = [];
  for (let cid = 1; cid <= 26; cid++) {
    const set = names[cid] || new Set(), c = CH[cid];
    const full = ((CHARAS || A.state.rateChars || []).find(x => x[0] === cid) || [])[1] || (A.charShort && A.charShort(cid)) || c[0];
    const fs = [...set].map(F);
    out.push({ cid, full, jp: c[0], en: c[2], unit: ((CHARAS || []).find(x => x[0] === cid) || [])[2], p: fs, s: [], r: [loose(norm(c[2])), loose(norm(c[2].split(' ').reverse().join('')))] });
  }
  return (IX.ch = out);
}
function cardIx() {
  if (IX.cd || !CARDS) return IX.cd || null;
  const ch = {}; charIx().forEach(c => { ch[c.cid] = c; });
  const attr = ATTR_L.map(x => x.split(' ').map(F)), rar = {}; Object.keys(RAR_L).forEach(k => { rar[k] = RAR_L[k].split(' ').map(F); });
  return (IX.cd = CARDS.map(c => { const C = ch[c[1]]; return { c, ch: C, x: 1, p: [F(c[7])], s: (C ? C.p : []).concat(attr[c[3]] || [], rar[c[2]] || []), r: C ? C.r : null }; }));
}
function songIx() {
  const songs = APP.state.songs || [];
  if (IX.sg && IX.sgSrc === songs) return IX.sg;
  IX.sgSrc = songs;
  return (IX.sg = songs.map(x => {
    const a = (AL && AL[x.id]) || '', i = a.indexOf('|'), names = i < 0 ? [] : a.slice(i + 1).split('|');
    const p = [F(x.title)], s = names.map(F).concat(x.composer ? [F(x.composer)] : []);
    return { x, b: x.title + ' ' + (x.composer || ''), tp: { p }, ta: { p: [], s } };
  }));
}
function evIx() {
  if (IX.ev || !ST) return IX.ev || null;
  return (IX.ev = ST.events.map(e => { const alt = EVALT && EVALT.get(e[0]); return { e, alt: alt && alt !== e[1] ? alt : '', p: [F(e[1])].concat(alt ? [F(alt)] : []), s: [] }; }));
}
/* 劇情閱讀器裡不是「某一話」的入口：角色生日一覽、活動時間線，以及每位角色的個人劇情／卡片劇情／區域對話／主演活動
   （搜「雫」「Shizuku」也會出現劇情組；搜「生日」「時間線」找得到那兩個分頁）。不用等劇情目錄載完 */
const ST_TABS = [['bday', '角色生日一覽', '26 位角色的生日（依月份）、倒數，連到生日卡、生日卡劇情與生日池', '生日 生日一覽 生日月曆 月曆 birthday bday 誕生日 生日倒數'],
  ['line', '活動劇情時間線', '活動劇情由舊到新排好，可依團體篩選（箱活／混活）', '時間線 時間軸 時序 timeline 年表 舊到新 從第一期 活動順序 劇情順序']];
const CH_ST = [['self', '的個人劇情'], ['card', '的卡片劇情'], ['talk', '的區域對話'], ['ev', '主演的活動劇情']];
function stTabIx() {
  if (IX.stt) return IX.stt;
  const out = ST_TABS.map(([tab, n, sub, kw]) => ({ t: 'tab', tab, title: n, sub, p: [F(n)], s: kw.split(' ').map(F) }));
  charIx().forEach(C => { if (C.cid > 26) return; CH_ST.forEach(([w, t]) => out.push({ t: 'ch', w, cid: C.cid, title: C.full + ' ' + t, p: C.p, r: C.r })); });
  return (IX.stt = out);
}
function stIx() {
  if (IX.st || !ST) return IX.st || stTabIx();
  const out = stTabIx().slice(), U = { light_sound: 'ln', idol: 'mmj', street: 'vbs', theme_park: 'wxs', school_refusal: 'n25', piapro: 'vs' };
  ST.events.forEach(e => e[4].forEach(ep => out.push({ k: 'event', e, ep, title: ep[1], p: [F(ep[1])] })));
  ST.units.forEach(u => u[1].forEach(c => c[3].forEach(ep => out.push({ k: 'unit', unit: U[u[0]] || 'vs', c, ep, title: ep[1], p: [F(ep[1])] }))));
  ST.special.forEach(sp => sp[3].forEach(ep => out.push({ k: 'special', sp, ep, title: ep[1], p: [F(ep[1])] })));
  return (IX.st = out);
}
/* 頁面與功能：主程式的 PAGES、特別專案，加上不是分頁的功能（電台、推角專屬頁、回報問題、播放器） */
const EXTRA = [
  ['SEKAI 電台', '依團體、角色、推角或心情無限接歌，換歌之間有 DJ 串場', '電台 radio 推角電台 角色電台 心情電台 dj 串場 接歌', 'radio'],
  ['我的推角', '推角的卡池與活動倒數、生日、持有率、劇情進度、歌曲與語音，可設推角提醒與分享圖', '推角專屬頁 推角 推し oshi 本命 鬧鐘 計時器 語音 主題色 提醒 分享圖', 'oshi'],
  ['回報問題', '資料有誤、功能壞掉或想給建議：附上截圖與診斷資訊送出', '回報 問題 bug 錯誤 壞掉 反映 意見 建議 回饋 report feedback', 'report'],
  ['音樂播放器', '站內播放器的曲庫：播放清單、看封面選歌、全部歌曲隨機播放', '播放器 音樂 聽歌 曲庫 播放清單 player music playlist', 'lib']
];
/* 英文的頁名別名與常用說法（海外玩家用英文找功能：event points、gacha simulator、B30、border…）；用「|」分詞組，詞組內的空白比對時會拿掉。
   英日介面另外把頁名與說明的譯文（js/i18n.js 的 tr）也加進關鍵字 */
const EN_KW = {
  home: 'home|dashboard', event: 'event overview|current event|event|countdown', evinfo: 'event info|event details|rewards|event bonus', jpnow: 'jp now|japan server|jp server',
  sched: 'schedule forecast|prediction|future events|upcoming', twpend: 'not yet in tw|jp only|coming to tw|upcoming songs|upcoming cards', favs: 'favorites|favourites|to do|todo|bookmarks', calendar: 'calendar|schedule|timeline|gacha calendar',
  gacha: 'gacha list|banners|banner list|gacha', songs: 'songs|song list|music|charts|difficulty', rank: 'ranking|rankings|border|borders|tier|cutoff|leaderboard|t100|top 100|live ranking',
  calc: 'calculator|calculator hub|event points|ep|ep calculator|event point calculator|efficiency|energy|fire|pity calculator|spark', deckpro: 'advanced calculator|deck optimizer|deck builder|team builder|score calculator',
  teampower: 'team power|talent|team multiplier', plan: 'saving plan|crystal plan|gem plan|budget', shop: 'shop|top up|cash shop|value', b30: 'b30|best 30|best30|rating|b30 generator',
  tut: 'guides|guide|tutorial|faq|help|beginner|beginners guide', gachasim: 'gacha simulator|gacha sim|pull simulator|simulator|pity|spark|rate up', collect: 'collection|stickers|titles',
  rate: 'collection rate|completion', analysis: 'analysis|analysis hub|border prediction|prediction', borderdb: 'border database|border history|past borders', lookup: 'player lookup|lookup|player id|profile lookup',
  cards: 'cards|card list|card database', cardlib: 'skill list|card skills|skills', art: 'card art|artwork|download art', chars: 'characters|character|character profiles|birthdays',
  costumes: 'costumes|outfits', fixtures: 'mysekai|furniture|fixtures', materials: 'materials|items|material list', exchanges: 'exchange|exchanges|exchange shop',
  story: 'story|stories|story reader|event story', comics: 'comics|tips', news: 'news|notices|announcements', wl3: 'world link|wl3|wl', wl3pow: 'wl3 calculator|world link calculator',
  wlsup: 'world link support|support bonus|wl support', car: 'team rooms|rooms|car|runners|filling', settings: 'settings|language|options', account: 'account|login|sign in',
  profile: 'my profile|profile|account analysis', karaoke: 'karaoke|sing', chartsim: 'chart simulator|chart preview|autoplay|chart practice|note speed', wallpaper: 'wallpaper|wallpapers', sharezone: 'infographic|charts|cheat sheet|share charts', stickers: 'stickers|sticker maker', guesswho: 'guess who|quiz|mini games',
  status: 'status|system status', updates: 'changelog|updates|update log', whatsnew: 'features|what is new|whats new', assistant: 'ai assistant|assistant|ask ai', skillmult: 'skill multiplier|team multiplier table'
};
/* 日文頁名與俗稱（台服玩家常用的日文詞、別的說法）；格式同 EN_KW */
const JA_KW = {
  costumes: '衣装|皮膚|コスチューム', stickers: 'スタンプ', cardlib: 'スキル', rank: 'ボーダー|ランキング', news: 'お知らせ', fixtures: 'マイセカイ', mstalk: 'マイセカイ', bdayparty: 'マイセカイ',
  gacha: 'ガチャ|カラフェス|カラフルフェス|ブルフェス|ブルームフェス', wl3: '世界連結|ワールドリンク', account: '賬號|帳號|アカウント', songs: '楽曲', cards: 'カード', event: 'イベント', story: 'ストーリー', chars: 'キャラクター', shop: '課金'
};
function pageIx() {
  const A = APP, L = (A.state && A.state.lang) || '', I = /^(en|ja)$/.test(L) && A._i18n ? A._i18n : null;
  const hi = !!(A.state && A.state.me && A.state.me.is_admin);   // PRO SEK"AI" 只給有權限的人看到；登入狀態變了要重建
  if (IX.pg && IX.pgL === L && IX.hi === hi) return IX.pg;
  const out = [];
  const trs = t => { const x = I && t ? I.tr(t) : ''; return x && x !== t ? [F(x)] : []; };
  Object.keys(A.PAGES || {}).forEach(p => {
    if (p === 'hubCom') return;   // 舊的「社群」樞紐，已併進「我的」
    const [n, sub] = A.PAGES[p], fam = A.famLabel ? A.famLabel(p) : '';
    out.push({ kind: 'page', id: p, n, sub, p: [F(n)].concat(trs(n)), k: [F(p)].concat(fam && fam !== n ? [F(fam)].concat(trs(fam)) : [], ((EN_KW[p] || '') + '|' + (JA_KW[p] || '')).split('|').filter(Boolean).map(F)), s: [F(sub)].concat(trs(sub)) });
  });
  IX.pgL = L; IX.hi = hi;
  if (hi) out.push({ kind: 'act', id: 'hi', n: 'PRO SEK"AI"', sub: 'AI 聊天', p: ['PRO SEK"AI"', 'prosekai', 'pro sek ai'].map(F), k: ['ai', '聊天', 'chat', '問答', '機器人'].map(F), s: [] });
  (A.EXTRA_LINKS || []).forEach(([id, n]) => { if (id === 'x_standby') return; const d = (A.EXTRA_DESC || {})[id] || ''; out.push({ kind: 'extra', id, n, sub: d, p: [F(n)], k: [F(id.slice(2))], s: [F(d)] }); });
  EXTRA.forEach(([n, sub, kw, act]) => out.push({ kind: 'act', id: act, n, sub, p: [F(n)], k: kw.split(' ').map(F), s: [F(sub)] }));
  return (IX.pg = out);
}

/* ---------- 口語問題與音遊術語：直接給答案頁（永遠排第一） ---------- */
// 教學大全的「第一週新手」：打開那個分類（預設整篇展開），有指定題目就捲到那一題
function tutScroll(key, n) {
  setTimeout(() => {
    const b = document.querySelector('[data-i="' + (window.CSS && CSS.escape ? CSS.escape(key) : key) + '"]');
    if (b) { try { b.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { b.scrollIntoView(); } } else if ((n || 0) < 20) tutScroll(key, (n || 0) + 1);
  }, 150);
}
const NB = q => () => { APP.go('tut', { patch: { tcat: 'newbie', tq: '', tOpen: {}, tutMore: false } }); if (q) tutScroll('newbie::' + q); };
const TUT = (q, cat) => () => APP.go('tut', { patch: { tq: q, tcat: 'all', tOpen: { [cat + '::' + q]: 1 } } });
const GO = (p, patch) => () => APP.go(p, patch ? { patch: p === 'songs' || p === 'cards' ? fresh(p, patch) : patch } : undefined);
const SONGS_LV = ['歌曲清單（依難度排）', '依 MASTER 難度由高到低，點開歌曲看每個難度的定數', GO('songs', { ssort: 'master', sp: 1 })];
const B30 = ['B30 產生器', '用 AP（All Perfect）／FC（Full Combo）成績與譜面定數，算出 Best 30 實效值圖卡', GO('b30')];
const INTENT = [
  ['新手 新人 萌新 入坑 剛入坑 新玩家 怎麼玩 入門 新手入門 新手教學 新手指南 新手攻略 變強 怎麼變強 如何變強 要怎麼變強 提升綜合力 綜合力怎麼提升 beginner newbie', [
    ['新手入門', '第一週新手：遊戲在玩什麼、怎麼變強、每天該做什麼、火與水晶怎麼用', NB('')],
    ['怎麼變強（綜合力是什麼）', '新手入門：練卡片等級、特訓、讀卡面劇情、區域道具、專精與技能等級', NB('怎麼變強（綜合力是什麼）')]]],
  ['該抽哪個 抽哪個 抽哪池 該抽哪池 抽哪一池 抽哪個池 要不要抽 該不該抽 抽不抽 值不值得抽 卡池建議 抽卡建議 存石還是抽 水晶該存還是抽 哪個池', [
    ['該抽哪種池', '新手入門：限定、Fes、生日、常駐差在哪，喜歡的角色再抽', NB('該抽哪種池')],
    ['水晶該存還是抽', '新手入門：天井要幾抽、為什麼很多人存水晶等 Fes', NB('水晶該存還是抽')],
    ['存石規劃', '未來一年每一池的 PU 卡，水晶收支推算到每池能存幾抽', GO('plan')]]],
  ['每天該做什麼 每天要做什麼 每日 日常 每天做什麼', [['每天該做什麼', '新手入門：登入、挑戰 LIVE、把火用掉、參加活動', NB('每天該做什麼')]]],
  ['火怎麼用 體力怎麼用 火是什麼 體力是什麼 livebonus', [['體力（火）怎麼用', '新手入門：每 30 分鐘回 1 個、燒幾個火倍率多少', NB('體力（火）怎麼用')]]],
  ['名詞 術語 用語 黑話 名詞解釋 看不懂', [['名詞小辭典', '新手入門：PU、天井、火、綜合力、專精、榜線…一句話解釋', NB('名詞小辭典')]]],
  ['ap fc allperfect fullcombo 全p 全連', [B30,
    ['帳號分析', '填玩家 ID：各難度的 FC／AP 數、最容易補的下一首', GO('profile')],
    ['La. 的初心者練習清單', '教學大全・音遊練習：從 FC 到 AP 的練習曲', TUT('La. 的初心者練習清單', 'rhythm')]]],
  ['b30 best30 b39 實效值', [B30, SONGS_LV]],
  ['定數 難度定數 譜面定數 constant', [SONGS_LV, B30]],
  ['faq 常見問題 問題集 常見 客服 疑問 問答 q&a', [['常見問題', '教學大全・常見問題：天井、水晶、卡池日期、榜線、登入、備份、回報…約 20 題', () => APP.go('tut', { patch: { tcat: 'faq', tq: '', tOpen: {}, tutMore: false } })]]],
  ['mv 3dmv 2dmv', [['有 3D MV 的歌曲', '歌曲清單，已套用 3D MV 篩選', GO('songs', { sq: '', smv: '3d', sp: 1 })], ['有 2D MV 的歌曲', '歌曲清單，已套用 2D MV 篩選', GO('songs', { sq: '', smv: '2d', sp: 1 })]]],
  ['apd append 彩譜', [['什麼是彩譜（APD）', '教學大全：APPEND 難度是什麼、要幾指', TUT('什麼是彩譜（APD）', 'basic')], SONGS_LV, B30]],
];
/* 關鍵字同時存簡體版；繁簡表還沒載到時先用原文，載好（TS 變了）重建 */
const kws = keys => keys.split(' ').map(norm).filter(Boolean).map(k => [k, toS(k)]);
const kwHit = (Q, keys, ok) => keys.some(([k, ks]) => ok(k, Q.k) || (!!ks && !!Q.t && ok(ks, Q.t)));
/* 六團的正式名、縮寫、日文簡稱（完全符合才算）→ 該團歌曲、卡片、角色 */
const UNIT_KW = {
  ln: 'leo/need leoneed ln レオニ', mmj: 'moremorejump mmj モモジャン', vbs: 'vividbadsquad vbs ビビバス', wxs: 'ワンダーランズ×ショウタイム wonderlandsxshowtime wxs ws ワンダショ',
  n25: '25時、ナイトコードで。 nightcordat25 25ji 25時 25点 二五 n25 ニーゴ niigo nightcord', vs: 'virtualsinger vs v家 虛擬歌手 バチャシン'
};
let UNIT_IX = null, UNIT_TS = null;
function unitOfQ(Q) {
  if (!UNIT_IX || UNIT_TS !== TS) { UNIT_TS = TS; UNIT_IX = Object.keys(UNIT_KW).map(u => { const U = (APP.UNITS || {})[u] || {}; return [u, kws(UNIT_KW[u]).concat([U.n, U.full].filter(Boolean).map(x => { const k = norm(x); return [k, toS(k)]; }))]; }); }
  const h = UNIT_IX.find(([, keys]) => kwHit(Q, keys, (k, q) => k === q));
  return h ? h[0] : '';
}
let INTENT_IX = null, INTENT_TS = null;
function intents(Q) {
  if (!INTENT_IX || INTENT_TS !== TS) { INTENT_TS = TS; INTENT_IX = INTENT.map(([keys, rows]) => [kws(keys), rows]); }
  const out = [], seen = new Set();
  INTENT_IX.forEach(([keys, rows]) => {
    // 英數字只認完全符合；中文詞可以包在稍長的問句裡（「我該抽哪個」），但不吃長句（「新手限定池」不算「新手」）
    if (!kwHit(Q, keys, (k, q) => q === k || (HAN.test(k) && k.length >= 2 && q.includes(k) && q.length <= k.length + 2))) return;
    rows.forEach(r => { if (!seen.has(r[0])) { seen.add(r[0]); out.push(r); } });
  });
  return out;
}

/* ---------- 答案卡：問的是一個數字或一句話就答得完的事，直接把答案寫在第一列（點了再看詳細） ----------
   [關鍵字, 答案（列標題）, 補充（列說明）, 點了去哪]。關鍵字比對同 INTENT，但可以包在比較長的問句裡（「天井是幾抽」）。
   「現在的活動／卡池」用站上即時的資料回答，讀不到就不出這張卡（不猜） */
const FAQ_GO = q => () => APP.go('tut', { patch: { tcat: 'faq', tq: '', tOpen: { ['faq::' + q]: 1 }, tutMore: false } });
const ANSWER = [
  ['天井 保底 幾抽換 抽滿 pity spark', '天井：同一池抽滿 300 抽', '可直接換一張當期 PU 卡（或 200 抽＋10 張兌換券）；300 抽＝90,000 水晶', FAQ_GO('天井是幾抽（抽滿幾抽可以換卡）')],
  ['一抽 單抽 十連 一抽多少 幾顆水晶 多少水晶', '一抽 300 水晶，十連 3,000', '免費、有償水晶大多都能用；有償池與部分 Step-up 只能用有償水晶', FAQ_GO('一抽要多少水晶？免費和有償水晶差在哪')],
  ['火 體力 livebonus 火倍率 燒火 回火', '火：每 30 分鐘回 1 個，最多 10 個', '活動 P：1 火 ×5、5 火 ×25、10 火 ×35', NB('體力（火）怎麼用')],
  ['挑戰live 挑戰 重置 幾點重置 每日重置', '挑戰 LIVE：每天 1 次，凌晨 4:00 重置', '蓋章拿免費水晶，也是升角色等級的主要方法', NB('每天該做什麼')],
  ['fes 慶典 fes機率 bfes cfes', 'Fes：每 3 個月一次，★4 機率加倍', '★4 從 3% 變 6%，還有只在 Fes 出現的卡', FAQ_GO('限定、Fes、生日、復刻、常駐池差在哪')],
  ['專精 專精上限 幾級專精 練度 突破', '專精：最多 5 級', '重複抽到同一張卡就升一級，也可以用心願純結晶（音符）升', NB('怎麼變強（綜合力是什麼）')],
  ['技能等級 技能上限 技能升級', '技能等級：最高 Lv.4', '用技能升級譜升，技能（多半是提升分數）會變強', NB('怎麼變強（綜合力是什麼）')],
  ['活動幾天 活動多久 一期幾天', '活動一期約 8～9 天', '一期接著一期；打任何歌都能累積活動 P', NB('活動怎麼玩（要不要衝榜）')],
  ['ai次數 ai額度 ai幾次 助手次數', 'AI 助手：每天 20 次', '登入且帳號核准後可用，台灣時間 00:00 重置', FAQ_GO('AI 助手一天可以用幾次')],
  ['榜線更新 多久更新 更新頻率', '前 100 名每 15 秒更新，榜線每 5 分鐘一筆', '結算後以遊戲內公布的名次為準', FAQ_GO('榜線多久更新？為什麼跟遊戲裡差一點')],
  ['實效值 時效值', '實效值＝隊長技能％＋其他 4 張技能％合計÷5', '例：115＋440÷5＝203%，上限 288%', GO('teampower')],
];
let ANS_IX = null, ANS_TS = null;
function answers(Q) {
  if (!ANS_IX || ANS_TS !== TS) { ANS_TS = TS; ANS_IX = ANSWER.map(r => [kws(r[0]), r]); }
  const out = [];
  ANS_IX.forEach(([keys, r]) => { if (kwHit(Q, keys, (k, q) => q === k || (HAN.test(k) && k.length >= 1 && q.includes(k) && q.length <= k.length + 4 && (k.length >= 2 || q.length <= 3)))) out.push(r.slice(1)); });
  live(Q).forEach(r => out.unshift(r));
  return out.slice(0, 3);
}
// 現在的活動、開放中的卡池：用首頁已經載好的資料回答
function live(Q) {
  const A = APP, s = A.state || {}, out = [], now = Date.now(), D = 86400000;
  if (/^(現在|目前|這期|本期|當期)?(的)?活動(是什麼|是哪個)?$|^現在活動$|^當期$|^本期$/.test(Q.k) || /^(现在|目前|这期|本期|当期)?(的)?活动(是什么|是哪个)?$|^当期$/.test(Q.t || '')) {
    const nx = (s.evList || []).filter(x => x.start_at && new Date(x.start_at).getTime() > now).sort((a, b) => new Date(a.start_at) - new Date(b.start_at))[0], e = A.eventOf ? A.eventOf(s.live) : {}, end = e && (e.aggregate_at || e.closed_at || e.aggregated_at || e.end_at), st = e && (e.start_at || e.started_at), em = end ? new Date(end).getTime() : 0, sm = st ? new Date(st).getTime() : 0;
    if (e && e.id && e.name) out.push([sm > now ? '「' + e.name + '」' + Math.ceil((sm - now) / D) + ' 天後開始' : em > now ? '「' + e.name + '」進行中，剩 ' + A.dur(em - now) : '「' + e.name + '」已結算', em && em <= now && nx ? '下期「' + nx.name + '」' + Math.max(1, Math.ceil((new Date(nx.start_at).getTime() - now) / D)) + ' 天後開始・活動總覽有預告與加成卡' : '第 ' + e.id + ' 期・活動總覽有倒數、榜線與加成卡', GO('event')]);
  }
  if ((/^(現在|目前)?(的)?(卡池|池子|招募)(有哪些|有什麼)?$|^現在卡池$|^開放中的卡池$/.test(Q.k) || /^(现在|目前)?(的)?(卡池|池子|招募)(有哪些|有什么)?$|^开放中的卡池$/.test(Q.t || '')) && (s.gachas || []).length) {
    const open = s.gachas.map(g => ({ g, a: A.pd(g.s), b: A.pd(g.e) })).filter(x => x.a && x.b && x.a.getTime() <= now && x.b.getTime() + D > now && x.b.getFullYear() < 2090 && !/有償|禮物|常駐/.test(x.g.t));
    out.push([open.length ? '現在開放 ' + open.length + ' 個卡池' : '現在沒有限定卡池開放', open.slice(0, 3).map(x => x.g.n).join('、') || '先存水晶', GO('gacha')]);
  }
  return out;
}

/* ---------- 錯字容忍：一般比對完全沒有結果時，再找「差一個字」的（繪明 → 繪名、Ichiak → Ichika）---------- */
// 編輯距離（只算到 k，超過就早停）
function ed(a, b, k) {
  if (Math.abs(a.length - b.length) > k) return k + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let mn = i;
    for (let j = 1; j <= b.length; j++) { const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); cur.push(v); if (v < mn) mn = v; }
    if (mn > k) return k + 1;
    prev = cur;
  }
  return prev[b.length];
}
// 欄位 f 跟關鍵字 q 差 k 個字以內：整串比；關鍵字有 3 個字以上時，也在 f 裡找一段同長度、只錯 k 個字的（兩個字的關鍵字只比整串，免得一個字對上就算）
// 未滿 6 個字的英數關鍵字只比整個單字，不比中間片段（羅馬字名字太容易撞到：Amia → Ka「mia」…）。回傳差幾個字（>k＝不符合）
function nearF(f, q, k, raw) {
  if (!f || f.length < 2) return k + 1;
  let best = ed(q, f, k);
  if (best <= 1 || q.length < 3 || f.length <= q.length) return best;
  if (q.length < 6 && /^[a-z0-9]+$/.test(q)) {
    String(raw || '').toLowerCase().split(/[^a-z0-9]+/).forEach(w => { if (w.length > 1) best = Math.min(best, ed(q, w, k)); });
    return best;
  }
  for (let i = 0; i + q.length <= f.length; i++) {
    let d = 0; for (let j = 0; j < q.length && d <= k; j++) if (f[i + j] !== q[j]) d++;
    if (d < best) best = d;
  }
  return best;
}
function fuzzy(Q, put) {
  const q = Q.k, n = [...q].length;
  if (n < 2 || Q.one || Q.toks.length > 1) return 0;
  const k = n >= 6 ? 2 : 1, L = [];
  const dF = f => Math.min(nearF(f[0], q, k, f[2]), Q.t && f[1] ? nearF(f[1], Q.t, k) : k + 1);
  const dOf = fs => fs.reduce((m, f) => Math.min(m, dF(f)), k + 1);
  const add = (d, o, r, it) => { if (d <= k) L.push({ d, o, r, it, i: L.length }); };
  charIx().forEach(it => add(dOf(it.p), 0, ROW.char, it));
  pageIx().forEach(it => add(dOf(n > 2 ? it.p.concat(it.k || []) : it.p), 1, ROW.page, it));   // 兩個字的只比頁名，不比關鍵字（差一個字就是一半不同）
  songIx().forEach(it => add(dOf(it.tp.p.concat(it.ta.s || [])), 2, ROW.song, it.x));
  const ev = evIx(); if (ev) ev.forEach(it => add(dOf(it.p), 3, ROW.ev, it));
  const cd = cardIx(); if (cd && L.length < 5) cd.forEach(it => add(dF(it.p[0]), 4, ROW.card, it));
  // 差得最少的在前，最多 5 筆
  L.sort((a, b) => a.d - b.d || a.o - b.o || a.i - b.i);
  L.slice(0, CAP).forEach((x, i) => put('near', 9 - i / 10, x.r, x.it));
  return L.length;
}

/* ---------- 動作 ---------- */
function clickData(attr) {   // gx.js／report.js 用 document 層級的 click 委派接 data-oshi／data-report：造一顆隱形按鈕點下去
  const b = document.createElement('button'); b.type = 'button'; b.setAttribute(attr, attr === 'data-oshi' ? '1' : 'gsearch'); b.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(b); try { b.click(); } finally { b.remove(); }
}
function act(id) {
  const A = APP; A.setState({ cmdk: false });
  if (id === 'hi') { A.goHi(); return; }
  if (id === 'radio' || id === 'lib') { setTimeout(() => { try { window.dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: 'lib' } })); } catch (e) {} }, 60); return; }
  setTimeout(() => clickData(id === 'oshi' ? 'data-oshi' : 'data-report'), 60);
}
function openSong(id) {
  const A = APP;
  try { A.loadSongBpm && A.loadSongBpm(); A.loadSongMeta && A.loadSongMeta(); } catch (e) {}
  A.setState({ songId: id, cmdk: false });
}
function openStory(it) {
  const A = APP, ep = it.ep;
  if (it.t === 'tab') { A.go('story', { patch: { stTab: it.tab, stEvent: 0, dbq: '', stEp: '', stL: -1 } }); return; }
  if (it.t === 'ch') {
    const sh = (A.charShort && A.charShort(it.cid)) || '';
    if (it.w === 'self') { A.go('story', { patch: { stTab: 'self', stEvent: 0, dbq: '' } }); setTimeout(() => { const d = A.state.stories, sid = d && d.self[it.cid]; if (sid) A.stOpenRow({ kind: 'self', sid, abn: '', title: (it.title || '').replace(/ 的個人劇情$/, '') + ' 的個人劇情', sub: '個人劇情' }); }, 0); }
    else if (it.w === 'card') A.go('story', { patch: { stTab: 'card', stChar: it.cid, stEvent: 0, dbq: '' } });
    else if (it.w === 'talk') A.go('story', { patch: { stTab: 'talk', stTk: String(it.cid), stArea: 0, stEvent: 0, dbq: '' } });
    else A.go('story', { patch: { stTab: 'event', stEvent: 0, dbq: sh } });
    return;
  }
  if (it.k === 'event') { A.go('story', { patch: { stTab: 'event', stEvent: it.e[0] } }); setTimeout(() => A.stOpenRow({ kind: 'event', sid: ep[2], abn: it.e[2], title: ep[1], sub: it.e[1] + ' 第 ' + ep[0] + ' 話' }), 0); }
  else if (it.k === 'unit') { A.go('story', { patch: { stTab: 'unit', stEvent: 0 } }); setTimeout(() => A.stOpenRow({ kind: 'unit', sid: ep[2], abn: it.c[1], title: ep[1], sub: ((A.UNITS[it.unit] || {}).n || '') + ' ' + ep[0] }), 0); }
  else { A.go('story', { patch: { stTab: 'special', stEvent: 0 } }); setTimeout(() => A.stOpenRow({ kind: 'special', sid: ep[2], abn: it.sp[2], title: ep[1], sub: it.sp[1] || '特別劇情' }), 0); }
}

/* ---------- 最近搜尋 ---------- */
function recentGet() { try { const a = JSON.parse(localStorage.getItem(RK) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string' && x).slice(0, RMAX) : []; } catch (e) { return []; } }
function recentAdd(q) {
  q = String(q || '').trim().slice(0, 60); if (!q) return;
  const k = norm(q), a = [q].concat(recentGet().filter(x => norm(x) !== k)).slice(0, RMAX);
  try { localStorage.setItem(RK, JSON.stringify(a)); } catch (e) {}
}
function recentClear() { try { localStorage.removeItem(RK); } catch (e) {} }
function setQ(v) {
  const A = APP; A.setState({ cmdq: v, cmdi: 0 });
  const el = A._cmdEl; if (el) { el.value = v; try { el.focus(); } catch (e) {} }
}

/* ---------- 組結果 ---------- */
const G = {   // 組：[標題, 固定順序]
  answer: ['答案', -2], guide: ['建議', -1], near: ['你是不是要找', 12], cmd: ['指令', 0], song: ['歌曲', 1], char: ['角色', 2], card: ['卡片', 3], ev: ['活動', 4], story: ['劇情', 5], page: ['頁面與功能', 6],
  gacha: ['卡池', 7], epsong: ['選曲', 8], tut: ['教學', 9], preset: ['預設', 10], other: ['其他', 11]
};
const PAGE_TAGS = new Set(['開啟', '特別專案', '工具', '彩蛋', '展示', '動畫', '功能', '設定']);
const DROP_TAGS = new Set(['前往', '角色', '歌曲', '活動']);
const TAG_G = { '指令': 'cmd', '卡池': 'gacha', '選曲': 'epsong', '教學': 'tut', '預設': 'preset' };
/* 搜尋字認得出是哪位角色（日文名、簡體、簡稱）：帶台服正式名過去，圖鑑裡的卡名與角色名都是台服譯名 */
function charFull(q) { const Q = mkQ(q), c = Q.k && charIx().find(it => it.p.some(f => lv(f, Q) === 4)); return c ? c.full : q; }
function moreTarget(g, q, list, unit) {
  const A = APP;
  if (g === 'song' && lvQ(q)) return lvGo(lvQ(q));
  if (g === 'song') return () => A.go('songs', { patch: fresh('songs', { sq: q, sp: 1 }) });
  if (g === 'card') return () => A.go('cards', { patch: fresh('cards', { dbq: charFull(q) }) });
  if (g === 'char') return () => A.go('chars', { patch: { dbq: unit ? '' : charFull(q) } });
  if (g === 'ev') return () => A.go('evinfo', { patch: { eiQ: q } });
  if (g === 'gacha') return () => A.go('gacha', { patch: fresh('gacha', { gq: q, gp: 1 }) });
  if (g === 'tut') return () => A.go('tut', { patch: { tq: q, tcat: 'all' } });
  if (g === 'epsong') return () => A.go('calc', { patch: { ctab: 'ep', epq: q } });
  if (g === 'story') {
    // 主線／特別劇情的列表會用搜尋字篩標題；活動劇情的列表篩的是活動名與大綱，篩不到就直接打開第一筆那一期
    const top = list[0] && list[0].it, unit = list.filter(x => x.it.k === 'unit').length, sp = list.filter(x => x.it.k === 'special').length, ev = list.length - unit - sp;
    if (unit >= ev && unit >= sp) return () => A.go('story', { patch: { stTab: 'unit', stEvent: 0, dbq: q } });
    if (sp > ev) return () => A.go('story', { patch: { stTab: 'special', stEvent: 0, dbq: q } });
    const nq = A.zk(q);
    const evHit = (ST ? ST.events : []).some(e => A.zk(e[1] + ' ' + e[3]).includes(nq));
    return () => A.go('story', { patch: evHit || !top || top.k !== 'event' ? { stTab: 'event', stEvent: 0, stEU: '', dbq: q } : { stTab: 'event', stEvent: top.e[0], dbq: '' } });
  }
  return null;   // 沒有對應頁面：在面板裡展開
}
const MORE_DEST = { song: '歌曲清單', card: '卡片圖鑑', char: '角色圖鑑', ev: '活動資料', story: '劇情閱讀器', gacha: '卡池列表', tut: '教學大全', epsong: '計算中心' };

// 結果列左邊的 32px 縮圖：歌曲封面（同 app.songJacket，直接用手上的那首，不再整份清單找一次）、卡片縮圖、角色頭像
const jk = x => !x.jkt ? '' : /^(https?:|data:)/.test(x.jkt) ? x.jkt : APP.ASSET + '/thumbnail/music_jacket/' + x.jkt + '.webp';
const ROW = {
  page: it => ({ tag: it.kind === 'page' ? '前往' : it.kind === 'extra' ? '特別專案' : '功能', tagBg: it.kind === 'page' ? '#3f8cf3' : it.kind === 'extra' ? '#c9a24a' : '#16a3a3', main: it.n, sub: it.sub,
    run: it.kind === 'act' ? () => act(it.id) : () => APP.go(it.id) }),
  song: x => ({ tag: '歌曲', tagBg: '#8a5cd0', main: x.title, sub: (x.composer || '') + (x.jp ? '・日服' : ''), th: jk(x), run: () => openSong(x.id) }),
  char: it => { const A = APP, u = A.UNIT_OF && it.unit != null ? A.UNIT_OF[it.unit] : '', un = u && A.UNITS[u] ? A.UNITS[u].n : '';
    return { tag: '角色', tagBg: '#e2618f', th: A.charaSd ? A.charaSd(it.cid) : '', main: it.full, sub: [it.jp !== it.full ? it.jp : '', it.en, un, '角色圖鑑'].filter(Boolean).join('・'), run: () => A.go('chars', { patch: { dbPick: { kind: 'char', id: it.cid } } }) }; },
  card: it => { const c = it.c, rest = [it.ch ? it.ch.full : '', ATTR_N[c[3]] || ''].filter(Boolean).join('・'); return { tag: '卡片', tagBg: '#2a72c4', th: APP.cardImg ? APP.cardImg(c[8], c[2]) : '', main: c[7], sub: [RAR_N[c[2]] || '', rest].filter(Boolean).join('・'),
    rarBd: c[2] === 9 ? 'img/ui/rar-bday.svg' : '', subRest: rest,   /* 生日卡：結果列用生日標記取代「生日」兩字（sub 照舊留著給比對關鍵字） */ run: () => APP.go('cards', { patch: { dbPick: { kind: 'card', id: c[0] } } }) }; },
  ev: it => { const e = it.e; return { tag: '活動', tagBg: '#d9822b', main: e[1] || ('第 ' + e[0] + ' 期'), sub: ['第 ' + e[0] + ' 期', it.alt, '活動資料'].filter(Boolean).join('・'), run: () => { APP.setState({ eiId: e[0], eiQ: '' }); APP.go('evinfo'); } }; },
  story: it => ({ tag: '劇情', tagBg: '#5f63cc', main: it.title, run: () => openStory(it),
    sub: it.t === 'tab' ? '劇情閱讀器・' + it.sub : it.t === 'ch' ? '劇情閱讀器' : it.k === 'event' ? '活動劇情・' + it.e[1] + '・第 ' + it.ep[0] + ' 話' : it.k === 'unit' ? '主線劇情・' + ((APP.UNITS[it.unit] || {}).n || '') + '・' + it.ep[0] : '特別劇情' + (it.sp[1] ? '・' + it.sp[1] : '') })
};
let expanded = new Set(), expQ = '';
function compute(app, orig, q) {
  const t0 = performance.now();
  const A = app, s = A.state, Q = mkQ(q);
  if (expQ !== Q.k) { expanded = new Set(); expQ = Q.k; }
  const base = orig.call(A);
  const t1 = performance.now(); perf.base = +(t1 - t0).toFixed(2);
  pageIx(); charIx(); cardIx(); songIx(); evIx(); stIx(); perf.inl = +(performance.now() - t1).toFixed(2);   // 索引通常早就建好（prebuild），這裡幾乎是 0
  if (!Q.k) return base;   // 只打了標點或空白
  const groups = {}, PT = {}; let tl = performance.now();
  const lap = k => { const t = performance.now(); PT[k] = +(t - tl).toFixed(1); tl = t; };
  const put = (g, sc, r, it) => { const L = groups[g] || (groups[g] = []); L.push({ sc, r, it, i: L.length }); };   // r：現成的列，或 (it) => 列
  // 1) 主程式原本的結果：指令、卡池、選曲、教學、預設照舊；功能／設定／特別專案併進「頁面與功能」；頁面、角色、歌曲、活動改用這裡的
  const seenMain = new Set();
  // 0) 口語問題與音遊術語：答案頁排第一；也是頁面的（B30 產生器、存石規劃）下面就不再列一次
  intents(Q).forEach(([main, sub, run], i) => { seenMain.add(main); put('guide', 60 - i / 100, { tag: '建議', tagBg: '#2fbf8f', main, sub, run }); });
  answers(Q).forEach(([main, sub, run], i) => put('answer', 70 - i / 100, { tag: '答案', tagBg: '#0eb3c5', main, sub, run, _gk: 'answer' }));
  // 0.5) 團名與縮寫：該團歌曲、卡片（帶篩選）與角色；玩家用語表「團體（Unit）」那一列只到沒篩選的清單，不再列
  const U = unitOfQ(Q);
  if (U) {
    const un = tr((A.UNITS[U] || {}).n || ''), nm = x => A.fmt(tr(x), un);
    put('guide', 58, { tag: '建議', tagBg: '#2fbf8f', main: nm('{0}的歌曲'), sub: '歌曲清單，已套用團體篩選', run: GO('songs', { su: U, sq: '', sp: 1 }) });
    put('guide', 57, { tag: '建議', tagBg: '#2fbf8f', main: nm('{0}的卡片'), sub: '卡片圖鑑，已套用團體篩選', run: GO('cards', { cdUnit: U, cdChar: 0, dbq: '' }) });
  }
  const tutKw = {}; if (Q.sa) (s.tutQA || []).forEach(x => { tutKw[x.q] = x.q + ' ' + (x.kw || ''); });
  base.forEach((r, i) => {
    if (DROP_TAGS.has(r.tag) || (U && /^團體（Unit）/.test(r.main))) return;
    // 短英文縮寫：主程式是「包含」比對（AP 配到 Android App），這裡只留真的有這個字的
    if (Q.sa && r.tag !== '指令' && !wordIn(r.main + ' ' + (r.sub || '') + ' ' + (r.tag === '教學' ? tutKw[r.main] || '' : ''), Q)) return;
    if (PAGE_TAGS.has(r.tag)) {
      if (seenMain.has(r.main)) return; seenMain.add(r.main);
      const al = /符合「([^」]*)」/.exec(r.sub || ''), alk = al ? norm(al[1]) : '';
      // 玩家用語指到「首頁」的（活動型態、首頁區塊…）：搜「WL」時不該排在 WL 的頁面前面
      if (/^「首頁」/.test(r.sub || '')) { put('page', 11, r); return; }
      put('page', score({ p: [F(r.main)] }, Q) || (alk && (alk === Q.k || (Q.t && toS(alk) === Q.t)) ? 35 : 11), r); return;
    }
    put(TAG_G[r.tag] || 'other', TAG_G[r.tag] === 'cmd' ? 50 - i / 100 : 15 - i / 1000, r);
  });
  lap('b');
  // 2) 頁面與功能
  pageIx().forEach(it => {
    if (seenMain.has(it.n)) return;
    const sc = score(it, Q); if (!sc) return;
    seenMain.add(it.n);
    put('page', sc, ROW.page, it);
  });
  lap('p');
  // 2.5) 等級搜尋（「29+」「Lv31+」「Lv31」）：符合的譜面排在歌曲組最前面，另給一列「在歌曲清單看全部」
  const LQ = lvQ(q);
  if (LQ) {
    const olJ = A.SRV === 'jp'; if (olJ && A.olvOn) A.olvOn();   // 日服模式一律用日服等級
    const O = A._olv || null;
    if (LQ.plus && !O) {
      /* olvMod() 載入失敗時也是 resolve（主程式自己接住了）：以前這裡照樣 bump → 重畫 → 還是沒有資料 → 再載，離線時搜「29+」會無限重試；現在載到了才重畫，失敗隔 30 秒才再試 */
      if (!olvWait && A.olvMod && Date.now() - olvFail > 3e4) { olvWait = 1; const end = () => { olvWait = 0; if (A._olv) bump(''); else olvFail = Date.now(); }; Promise.resolve(A.olvMod()).then(end, end); }
      put('guide', 59, { tag: '建議', tagBg: '#2fbf8f', main: '載入官方等級（日服新制，含 +）…', sub: '找官方等級 ' + LQ.t + ' 的譜面', run: lvGo(LQ) });
    } else {
      const useO = !!(O && (LQ.plus || s.olv || olJ)), lvOf = (x, d) => useO ? O.key(O.get(x.id, d, x.lv[d])) : +x.lv[d], shown = (x, d) => useO ? O.get(x.id, d, x.lv[d]) : x.lv[d];
      let n = 0;
      (s.songs || []).forEach(x => {
        if (!x.lv) return;
        const hit = LV_D.filter(([d]) => x.lv[d] != null && lvOf(x, d) === LQ.v); if (!hit.length) return;
        n++;
        const sub = hit.map(([d, nm]) => nm + ' ' + shown(x, d)).join('・') + (x.composer ? ' · ' + x.composer : '') + (x.jp ? '・日服' : '');
        put('song', 46, { tag: '歌曲', tagBg: '#8a5cd0', main: x.title, sub, th: jk(x), run: () => openSong(x.id) });
      });
      put('guide', 59, { tag: '建議', tagBg: '#2fbf8f', main: '在歌曲清單看' + (useO ? '官方等級 ' : '等級 ') + LQ.t + ' 的全部譜面（' + n + ' 首）', sub: useO ? '官方等級：日服 v7.2.0 新制（含 +），跟定數不同' : '遊戲內等級（EXPERT／MASTER／APPEND）', run: lvGo(LQ) });
    }
  }
  // 3) 歌曲（js/songsearch.js 的比對：譯名、英文名、暱稱、羅馬拼音）
  const qq = SS ? SS.query(q) : null;
  const ids = new Set((s.songs || []).map(x => +x.id));
  songIx().forEach(it => {
    const x = it.x; if (SS && SS.sameIds && SS.sameIds(x.id).some(i => i < +x.id && ids.has(i))) return;   // 同一首歌有兩個編號（131／388）：只留前面那個
    let sc = score(it.tp, Q);
    if (!sc) sc = score(it.ta, Q) || (!Q.sa && SS && SS.hit(x.id, it.b, qq) ? 11 : 0);
    if (sc) put('song', sc, ROW.song, x);
  });
  lap('s');
  // 4) 角色
  charIx().forEach(it => { const sc = score(it, Q) || (U && (A.UNIT_OF || [])[it.unit] === U ? 20 : 0); if (sc) put('char', sc, ROW.char, it); });
  lap('c');
  // 5) 卡片：卡名、角色（含簡稱、英文名）、稀有度、屬性
  const cd = cardIx();
  if (cd) cd.forEach(it => { const sc = score(it, Q); if (sc) put('card', sc + it.c[0] / 1e6, ROW.card, it); });
  lap('d');
  // 6) 活動：期數、台服名、日服名
  const ev = evIx();
  if (ev) ev.forEach(it => { const sc = Q.ev && Q.ev === it.e[0] ? 45 : score(it, Q); if (sc) put('ev', sc + it.e[0] / 1e5, ROW.ev, it); });
  lap('e');
  // 7) 劇情：活動劇情每一話、主線、特別劇情的標題
  const st = stIx();
  if (st) st.forEach(it => { let sc = score(it, Q); if (sc && it.t === 'ch') sc = Math.min(sc, 29); if (sc) put('story', sc, ROW.story, it); });
  lap('t');
  // 7.5) 錯字容忍：歌曲、角色、卡片、活動、頁面一筆都沒中才找「差一個字」的
  if (!['song', 'char', 'card', 'ev', 'page', 'story'].some(g => groups[g] && groups[g].length)) { fuzzy(Q, put); lap('f'); }
  // 8) 排序、分組、截斷、看更多
  const keys = Object.keys(groups).filter(g => groups[g].length);
  keys.forEach(g => groups[g].sort((a, b) => b.sc - a.sc || a.i - b.i));
  const lvOf = g => Math.min(4, Math.floor(groups[g][0].sc / 10));
  const top = g => g === 'answer' ? 3 : g === 'guide' ? 2 : g === 'cmd' ? 1 : g === 'near' ? -1 : 0;
  keys.sort((a, b) => top(b) - top(a) || lvOf(b) - lvOf(a) || G[a][1] - G[b][1]);
  let out = [];
  keys.forEach(g => {
    const L = groups[g], n = L.length, open = expanded.has(g), lim = open ? 40 : CAP;
    L.slice(0, lim).forEach((x, j) => { const r = typeof x.r === 'function' ? x.r(x.it) : x.r; if (j === 0) { r._gh = g === 'near' ? '找不到「' + Q.raw.slice(0, 20) + '」，你是不是要找' : G[g][0]; r._gn = g === 'near' || g === 'answer' ? 0 : n; } r._g = g; out.push(r); });
    if (n > CAP) {
      const go = moreTarget(g, Q.raw, L, U);
      if (go) out.push({ tag: '看更多', tagBg: '#8b93ac', main: '看更多（共 ' + n + ' 筆）', sub: '到' + MORE_DEST[g] + '看全部', run: go, _g: g, _gm: 1 });
      else out.push({ tag: '看更多', tagBg: '#8b93ac', main: open ? '收起' : '看更多（共 ' + n + ' 筆）', sub: open ? '' : '在這裡展開', run: () => { if (open) expanded.delete(g); else expanded.add(g); bump(''); }, _g: g, _gm: 1, _keep: 1 });
    }
  });
  if (!out.length) out = notFound(Q);
  // 開了某一筆就記進最近搜尋（展開／收起不算）
  out.forEach(r => { if (r._keep || r._wrapped) return; const run = r.run; r._wrapped = 1; r.run = () => { recentAdd(Q.raw); return run(); }; });
  lap('o'); perf.parts = PT;   // 各段耗時（b 原本結果整理、p 頁面、s 歌曲、c 角色、d 卡片、e 活動、t 劇情、o 排序輸出）
  const t2 = performance.now(), ms = t2 - t0;
  perf.own = +(t2 - t1).toFixed(2); perf.rows = out.length; perf.q = Q.raw;
  perf.last = +ms.toFixed(2); perf.max = Math.max(perf.max, perf.last); perf.ownMax = Math.max(perf.ownMax || 0, perf.own);
  perf.avg = +((perf.avg * perf.n + ms) / (perf.n + 1)).toFixed(2); perf.n++;
  (perf.list = perf.list || []).push(perf.base + '+' + perf.own + (perf.inl > 1 ? '(ix ' + perf.inl + ')' : '')); if (perf.list.length > 40) perf.list.shift();   // 主程式原本那份＋這裡的比對（毫秒）
  return out;
}
/* 一筆都沒有：以前只剩一顆要登入的「問小幫手」。改列新手入門、教學大全搜這個字、熱門入口，問小幫手放在中間 */
function notFound(Q) {
  const A = APP, q = Q.raw.slice(0, 30), P = id => (A.PAGES || {})[id] || [id, ''];
  const out = [
    { tag: '新手', tagBg: '#2fbf8f', main: '新手入門', sub: '怎麼變強、該抽哪種池、每天該做什麼，用白話講一次', run: NB('') },
    { tag: '教學', tagBg: '#b8e561', main: '到教學大全搜「' + q + '」', sub: '教學大全', run: () => A.go('tut', { patch: { tq: q, tcat: 'all' } }) },
    { tag: '小幫手', tagBg: '#6b7894', main: '問小幫手「' + q + '」', sub: '登入後可以用', run: () => A._cmdAsk() }
  ].concat(['event', 'gacha', 'songs'].map(id => ({ tag: '熱門', tagBg: '#d9822b', main: P(id)[0], sub: P(id)[1], run: () => A.go(id) })));
  out[0]._gh = '找不到符合的結果，可以先看這些'; out[0]._gn = 0;
  return out;
}
function emptyView(base) {
  const rec = recentGet();
  if (!rec.length) return base;
  const out = rec.map((t, i) => ({ tag: '最近搜尋', tagBg: '#8b93ac', main: t, sub: '再搜一次', run: () => setQ(t), _gh: i === 0 ? '最近搜尋' : '', _gn: 0, _gk: 'recent' }));
  out.push({ tag: '清除', tagBg: '#8b93ac', main: '清除最近搜尋', sub: '', run: () => { recentClear(); bump(''); try { APP.setState({ gsV: ver }); } catch (e) {} }, _gm: 1, _gk: 'clear' });
  if (base[0]) base[0]._gh = base[0].tag === '最近' ? '最近前往' : '建議';
  return out.concat(base);
}

/* ---------- 包住主程式 ---------- */
let cur = { key: null, out: null, q: null }, seenQ = '', seenAt = 0, burst = false, pendT = 0;
const depsOf = (s, q) => [q, ver, s.songs, s.evList, s.gachas, s.epSongs, s.tutQA, s.aliasV, s.recent, s.rateChars];
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
function flush() {
  if (!pendT) return; clearTimeout(pendT); pendT = 0; burst = false;
  try { const out = APP.buildCmd(); APP._cmd = out.map(r => (r.tagFg = APP.fgOn(r.tagBg), r)); } catch (e) {}
}
function wrap(app) {
  const orig = app.buildCmd;
  app.buildCmd = function () {
    const s = this.state, q = String(s.cmdq || '').trim();
    if (!s.cmdk) return orig.call(this);
    if (!q) { const deps = depsOf(s, ''); if (cur.q === '' && same(cur.key, deps)) return cur.out; const o = emptyView(orig.call(this)); cur = { key: deps, out: o, q: '' }; attach(); return o; }
    load();
    const deps = depsOf(s, q);
    if (same(cur.key, deps)) return cur.out;
    const t = performance.now();
    if (q !== seenQ) { burst = t - seenAt < DEB; seenQ = q; seenAt = t; }
    if (burst && cur.out && cur.q && cur.q !== q) {   // 連續打字：先沿用上一份，停手 DEB 毫秒後再算
      clearTimeout(pendT); pendT = setTimeout(() => { pendT = 0; burst = false; try { this.setState({ gsV: ++ver }); } catch (e) {} }, DEB);
      return cur.out;
    }
    let out;
    try { out = compute(this, orig, q); } catch (e) { out = orig.call(this); }
    cur = { key: depsOf(s, q), out, q };
    attach();
    return out;
  };
  const oc = app.openCmd;
  if (typeof oc === 'function') app.openCmd = function () { const r = oc.apply(this, arguments); attach(); return r; };
  // Enter 時如果還在 debounce：立刻算好，原本的 Enter（onCmdKey 讀 this._cmd）就會開到正確的那一筆
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && pendT && e.target && e.target.closest && e.target.closest('.cmdk')) flush(); }, true);
}

/* ---------- 分組標題、看更多、鍵盤選取時捲動：只加屬性，不動節點 ---------- */
let mo = null, moEl = null, raf = 0, lastSel = -1;
const tr = x => { try { return APP && APP._introTr ? APP._introTr(x) : x; } catch (e) { return x; } };
function decorate() {
  raf = 0;
  const list = document.getElementById('cmdk-list'); if (!list) return;
  const rows = list.querySelectorAll('.cmdk-row'), C = APP._cmd || [];
  let sel = -1;
  rows.forEach(b => {
    const i = +b.getAttribute('data-i'), r = C[i];
    const gh = r && r._gh ? tr(r._gh) + (r._gn ? ' · ' + r._gn : '') : '';
    if (gh) { if (b.getAttribute('data-gh') !== gh) b.setAttribute('data-gh', gh); } else if (b.hasAttribute('data-gh')) b.removeAttribute('data-gh');
    const gk = r ? (r._gk || (r._gm ? 'more' : '')) : '';
    if (gk) { if (b.getAttribute('data-gk') !== gk) b.setAttribute('data-gk', gk); } else if (b.hasAttribute('data-gk')) b.removeAttribute('data-gk');
    if (b.getAttribute('aria-selected') === 'true') sel = i;
  });
  if (sel !== lastSel) {
    lastSel = sel;
    const el = sel >= 0 && document.getElementById('cmdk-o' + sel);
    if (el) { const lr = list.getBoundingClientRect(), r = el.getBoundingClientRect(), pad = el.hasAttribute('data-gh') ? 26 : 4;
      if (sel === 0) list.scrollTop = 0; else if (r.top - pad < lr.top) list.scrollTop -= lr.top - r.top + pad; else if (r.bottom > lr.bottom) list.scrollTop += r.bottom - lr.bottom + 4; }
  }
}
const sched = () => { if (!raf) raf = requestAnimationFrame(decorate); };
function attach() {
  requestAnimationFrame(() => {
    const list = document.getElementById('cmdk-list');
    if (list && list !== moEl) {
      if (mo) mo.disconnect();
      moEl = list; lastSel = -1;
      mo = new MutationObserver(sched);
      mo.observe(list, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-selected', 'data-i'] });
    }
    sched();
  });
}

const IC = (d, sw) => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="' + (sw || 2) + '" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>') + '")';
const CSS = `
.cmdk>div:not(#cmdk-list){flex-shrink:0}
.cmdk #cmdk-list{flex:1 1 auto;min-height:0}
#cmdk-list .cmdk-row[data-gh]{position:relative;margin-top:28px}
#cmdk-list .cmdk-row[data-gh]:first-child{margin-top:22px}
#cmdk-list .cmdk-row[data-gh]::before{content:attr(data-gh);position:absolute;left:18px;right:18px;top:-21px;font-size:11px;font-weight:800;letter-spacing:.06em;color:var(--text-3);pointer-events:none;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-bottom:1px solid var(--border);padding-bottom:3px}
#cmdk-list .cmdk-row[data-gk]>span:first-child{font-size:0!important;padding:0!important;width:16px;height:16px;border-radius:0!important;background:var(--text-3)!important;
  -webkit-mask:var(--gs-ic) center/contain no-repeat;mask:var(--gs-ic) center/contain no-repeat}
#cmdk-list .cmdk-row[data-gk=more]{padding-top:8px;padding-bottom:8px}
#cmdk-list .cmdk-row[data-gk=answer]{flex-wrap:wrap;row-gap:3px;margin:4px 10px;width:calc(100% - 20px);padding:12px 14px;border-radius:12px;border:1px solid color-mix(in oklab,var(--accent) 35%,var(--border));
  background:color-mix(in oklab,var(--accent) 8%,var(--card))!important}
#cmdk-list .cmdk-row[data-gk=answer][aria-selected=true]{border-color:var(--accent)}
#cmdk-list .cmdk-row[data-gk=answer] .cmdk-main{flex:1 1 0;white-space:normal;font-size:15px;font-weight:800;color:var(--ink,var(--text));line-height:1.45}
#cmdk-list .cmdk-row[data-gk=answer] .cmdk-sub{display:block;flex:1 0 100%;max-width:none;order:5;white-space:normal;font-family:inherit;font-size:12px;line-height:1.55;color:var(--text-2);padding-left:27px}
#cmdk-list .cmdk-row[data-gk=answer]>span:first-child{background:var(--accent-deep,var(--accent))!important;--gs-ic:${IC('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/>')}}
#cmdk-list .cmdk-row[data-gk=more] .cmdk-main{font-size:13px;color:var(--accent-deep,var(--accent))}
#cmdk-list .cmdk-row[data-gk=more]>span:first-child{background:var(--accent-deep,var(--accent))!important;--gs-ic:${IC('<path d="M5 12h14M13 6l6 6-6 6"/>')}}
#cmdk-list .cmdk-row[data-gk=recent]>span:first-child{--gs-ic:${IC('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>')}}
#cmdk-list .cmdk-row[data-gk=clear]>span:first-child{--gs-ic:${IC('<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>')}}
#cmdk-list .cmdk-row[data-gk=clear] .cmdk-main{font-size:13px;color:var(--text-2);font-weight:700}
@media (max-width:640px){
  #cmdk-list .cmdk-row{flex-wrap:wrap;row-gap:2px;padding:10px 14px;min-height:48px}
  #cmdk-list .cmdk-row .cmdk-main{flex:1 1 0}
  #cmdk-list .cmdk-row .cmdk-sub{display:block;flex:1 0 100%;max-width:none;order:5;padding-left:0}
  #cmdk-list .cmdk-row[data-gh]::before{left:14px;right:14px}
  #cmdk-list .cmdk-row[data-gk] .cmdk-sub:empty{display:none}
}`;

export function mount(app) {
  if (!app || app.__gsOn || typeof app.buildCmd !== 'function') return;
  app.__gsOn = true; APP = app;
  window.__gsPerf = perf;
  if (!document.getElementById('gs-css')) { const st = document.createElement('style'); st.id = 'gs-css'; st.textContent = CSS; document.head.appendChild(st); }
  wrap(app);
  if (app.state && app.state.cmdk) { try { app.setState({ gsV: ++ver }); } catch (e) {} }
}
