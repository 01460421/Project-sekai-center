/* ---------- SEKAI 電台：js/amp.js 在使用者第一次按電台時才載入（曲庫面板最上面的「SEKAI 電台」） ----------
   選一個主題（團體／角色／推角／心情／速度，或從一首歌延伸），從符合的歌裡一首一首接下去，不用自己排清單：
   · 無限接歌、不重複：這次電台排過的歌記在 R.used，整個歌池都排過一輪才重洗（重洗時避開佇列裡還沒播到的）
   · 不一次塞滿佇列：一開始放 5 首，每換一首檢查一次，佇列只剩 2 首（含以下）就再補 5 首；佇列太長就把前面播過的剪掉
   · DJ 串場：換歌之間由角色講一句（遊戲 Live 過關時的語音），畫面同時出現「DJ ○○」與一句串場文字，講完再接下一首；
     找不到語音就只顯示文字、照常換歌。可在電台設定關掉（localStorage 'sekai-radio-dj' = '0'）
   · 背景（document.hidden）不串場只換歌：iPhone／iPad 在背景不讓「新建的」audio 出聲，而且背景換歌要交給 amp.js 的 bgReuse
   跟引擎（js/app.js）的接點：
   · 包住 _preloadNext：引擎每換一首（_playAbnDirect、交叉淡入 _crossfade）都會呼叫它，在這裡記已播、補歌、預抓下一段語音。
     包在最外層、先做自己的事再交回原本的，背景換歌（bgReuse）也照樣補得到歌
   · 包住 _crossfade（只有電腦、Android 會走交叉淡入）：要串場時改成「淡出 → DJ → 硬切下一首」
   · A.__rEnd：amp.js 的 guardEnded（誤報防護）判斷「真的播完」之後才交給這裡決定要不要先串場，誤報不會插進 DJ
   · 電台佇列裡的歌都是複本，帶 _radio＝這次電台的代號；目前這首不是電台的歌（使用者改播別的清單、清空佇列）就自動結束電台 */

/* 選歌：每次從分數最高的 12 首裡依分數抽一首（score、choose，純函式）。加分：收藏；從一首歌延伸時再看團體、作曲、演唱角色、速度、年代。
   扣分：最近 30 首聽過、常被跳過（js/amphist.js 的本機紀錄）。同一位作曲家盡量不連兩首、前後兩首速度盡量接近。
   「播完之後接相似的歌」也用這裡的 similar()，登記在 js/ampext.js 的 groupRadio */
import { show as errShow, isOnline } from '/js/errmsg.min.js?v=b4612f56ce';   // 錯誤提示：講清楚原因＋重試／回報
const HUMAN = ['ln', 'mmj', 'vbs', 'wxs', 'n25'];
const UNIT_CH = { ln: [1, 2, 3, 4], mmj: [5, 6, 7, 8], vbs: [9, 10, 11, 12], wxs: [13, 14, 15, 16], n25: [17, 18, 19, 20], vs: [21, 22, 23, 24, 25, 26] };
const CH_UNIT = c => c <= 4 ? 'ln' : c <= 8 ? 'mmj' : c <= 12 ? 'vbs' : c <= 16 ? 'wxs' : c <= 20 ? 'n25' : 'vs';
/* 語音素材：sound/system/voice/{兩位數角色 id}{羅馬拼音}/system_result_clear_{三位數 id}_{001～010}.mp3（Live 過關時的一句話，每人 10 句）。
   虛擬歌手（21～26）每一團各有一組：system_result_clear_021_{light_sound|idol|street|theme_park|school_refusal|piapro}_001.mp3。
   2026-12 用 S3 列目錄（?list-type=2&prefix=sound/system/voice/）確認過 26 人都齊；鏡像 storage.pjsk.moe 不擋外站、有開 CORS，先走它 */
const ROMA = ['', 'ichika', 'saki', 'honami', 'shiho', 'minori', 'haruka', 'airi', 'shizuku', 'kohane', 'an', 'akito', 'touya', 'tsukasa', 'emu', 'nene', 'rui', 'kanade', 'mafuyu', 'ena', 'mizuki', 'miku', 'rin', 'len', 'luka', 'meiko', 'kaito'];
const VPACK = { ln: 'light_sound', mmj: 'idol', vbs: 'street', wxs: 'theme_park', n25: 'school_refusal', vs: 'piapro' };
const HOSTS = ['https://storage.pjsk.moe/sekai-jp-assets/', 'https://storage.sekai.best/sekai-jp-assets/'];
const DJK = 'sekai-radio-dj';
const FIRST = 5, LOW = 2, ADD = 5, KEEP = 12;

/* 心情電台的規則。資料：data/song-bpm.js 的主 BPM（b）、歌曲的 MASTER 等級（m）、歌名（t）、團體（u）。
   沒有 BPM 的歌（多半是剛上的台服獨佔曲）不進心情電台。只看這幾個欄位猜心情一定有誤差，目標是「大致對味」：
   · 熱血：主 BPM ≥ 185，或 BPM ≥ 170 且 MASTER ≥ 31（又快、譜面又密）
   · 元氣：MORE MORE JUMP! 或 ワンダーランズ×ショウタイム 的歌，BPM 130～184（明亮的團＋中快板）
   · 放鬆：BPM ≤ 125 且 MASTER ≤ 28（慢、譜面也不兇）
   · 哭歌：BPM ≤ 150、MASTER ≤ 31，而且歌名有感傷的字（涙、泣、さよなら、ありがとう、別れ、花、雨、夜、星、君、あなた…），
           或是 25時、ナイトコードで。／Leo/need 的慢歌（BPM ≤ 125） */
const SAD = /涙|泣|さよなら|サヨナラ|さようなら|ありがとう|別れ|バイバイ|グッバイ|最後|ラスト|追憶|思い出|記憶|手紙|夢|祈|願|花|雨|空|星|夜|未来|明日|約束|ひとり|独り|孤独|僕ら|君|あなた|goodbye|tears|ending|letter|memory/i;
export const MOODS = {
  hype: r => r.b >= 185 || (r.b >= 170 && r.m >= 31),
  genki: r => r.b >= 130 && r.b < 185 && r.u.some(u => u === 'mmj' || u === 'wxs'),
  chill: r => r.b <= 125 && r.m <= 28,
  cry: r => r.b <= 150 && r.m <= 31 && (SAD.test(r.t) || (r.b <= 125 && r.u.some(u => u === 'n25' || u === 'ln'))),
};

/* 速度電台：只看主 BPM，不換算一半或兩倍，跟畫面上標的數字一致；沒有 BPM 的歌不進來 */
export const TEMPO = { slow: { n: '慢', d: '120 以下', lo: 0, hi: 120 }, mid: { n: '中等', d: '120～149', lo: 120, hi: 150 }, fast: { n: '快', d: '150～179', lo: 150, hi: 180 }, top: { n: '超快', d: '180 以上', lo: 180, hi: 1e4 } };

/* ---- 選歌的分數（純函式） ----
   c＝{ bpm, meta, attr, stat:{id:[次數,最後,跳過]}, fav(id), recent:{id:1} } */
const nameSet = v => String(v || '').toLowerCase().split(/[\/、,，&×]| feat\.? /).map(x => x.trim()).filter(x => x && x !== '-');
const both = (a, b) => a.some(x => b.indexOf(x) >= 0);
/* 速度差幾個八度（一半與兩倍當作一樣）；不知道就 null */
export function gapOf(a, b) { if (!(a > 0 && b > 0)) return null; const l = Math.log(a / b) / Math.LN2; return Math.abs(l - Math.max(-1, Math.min(1, Math.round(l)))); }
const bpmOf = (s, c) => ((c.bpm || {})[s.id] || [0])[0] || 0;
const group = s => { const h = (s.units || []).filter(u => HUMAN.includes(u)); return h.length ? h : ['vs']; };
/* 個人口味：收藏、最近聽過、常跳過 */
export function taste(s, c) { const h = (c.stat || {})[s.id]; return (c.fav && c.fav(s.id) ? 1 : 0) - ((c.recent || {})[s.id] ? 4 : 0) - (h && h[2] > 0 && h[2] >= h[0] ? 2 : 0); }
/* 跟種子歌 a 有多像：{ s 分數, why 最主要的原因 } */
export function score(a, b, c) {
  const m = c.meta || {}, x = m[a.id] || [], y = m[b.id] || [], p = [], add = (v, w) => { if (v > 0) p.push([v, w]); };
  if (both(nameSet(a.composer).concat(nameSet(x[5])), nameSet(b.composer).concat(nameSet(y[5])))) add(3, '同一位作曲家');
  if (both(group(a), group(b))) add(3, '同團體');
  const g = gapOf(bpmOf(a, c), bpmOf(b, c)); if (g !== null) add(3 * Math.max(0, 1 - g / .26), '速度相近');
  const sa = String((c.attr || {})[a.id] || '').slice(3), sb = String((c.attr || {})[b.id] || '').slice(3); let n = 0; for (let i = 0; i < sa.length; i++) if (sb.indexOf(sa[i]) >= 0) n++;
  if (n) add(2 * n / Math.max(sa.length, sb.length), '演唱角色相同');
  if (a.published && b.published && Math.abs(a.published - b.published) < 1.5 * 31557600000) add(1, '同時期的歌');
  /* 原因挑最有特色的：作曲＞很接近的速度＞演唱角色＞團體＞其他 */
  const has = (w, v) => p.some(q => q[1] === w && q[0] >= v), why = has('同一位作曲家', 1) ? '同一位作曲家' : has('速度相近', 2.4) ? '速度相近' : has('演唱角色相同', 1.2) ? '演唱角色相同' : has('同團體', 1) ? '同團體' : p.length ? p.sort((q, w) => w[0] - q[0])[0][1] : '';
  return { s: p.reduce((q, w) => q + w[0], 0) + taste(b, c), why };
}
/* 從候選裡挑一首：prev 是前一首，seeds 空的就只看口味與前後順不順。rand() 回 0～1 */
export function choose(cands, seeds, prev, c, rand) {
  const pb = prev ? bpmOf(prev, c) : 0, pc = prev ? nameSet(prev.composer) : [];
  const l = cands.map(b => {
    let v = 0, why = ''; if (seeds.length) { const q = seeds.map(a => score(a, b, c)); v = q.reduce((t, x) => t + x.s, 0) / q.length; why = q.sort((x, y) => y.s - x.s)[0].why; } else v = taste(b, c);
    if (prev) { if (both(pc, nameSet(b.composer))) v -= 6; const g = gapOf(pb, bpmOf(b, c)); if (g !== null && g < .165) v += 1; }   // .165＝差 12% 以內
    return { b, v, why, r: rand() };
  }).sort((x, y) => y.v - x.v || x.r - y.r).slice(0, 12);
  if (!l.length) return null; const lo = l[l.length - 1].v; let t = l.reduce((q, x) => q + x.v - lo + .5, 0) * rand();
  for (const x of l) { t -= x.v - lo + .5; if (t <= 0) return x; } return l[l.length - 1];
}

let X = null, A = null, R = null, D = {}, tokN = 0, pass = false, dj = null, djTok = 0, VOC = null;
const tr = x => X.tr(x);
const rnd = n => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); } };
const cname = c => tr((A.charShort && A.charShort(c)) || '#' + c);
export const djOn = () => { try { return localStorage.getItem(DJK) !== '0'; } catch (e) { return true; } };
export function setDj(on) { try { localStorage.setItem(DJK, on ? '1' : '0'); } catch (e) {} if (!on) djFinish(); }

/* 選歌用的資料：先載好，之後補歌才能同步做（iPhone 背景也來得及）。載不到就少看那幾項，不擋播放 */
const imp = f => import(new URL('/data/' + f + '?v=' + ((self.SC_DATA_V || {})[f] || new Date().toISOString().slice(0, 10)), location.origin).href);
export function warm() {
  return Promise.all([D.bpm ? 0 : X.loadBpm().then(m => { if (Object.keys(m).length) D.bpm = m; }), D.meta ? 0 : imp('song-meta.js').then(m => { D.meta = m.SONG_META; }).catch(() => {}), D.attr ? 0 : imp('song-attr.js').then(m => { D.attr = m.SONG_ATTR; }).catch(() => {})]);
}
function ctx() {
  const h = A._hist, recent = {}; let stat = {}; try { if (h) { stat = h.stats(); h.recent(30, true).forEach(x => { recent[x.id] = 1; }); } } catch (e) {}
  return { bpm: D.bpm, meta: D.meta, attr: D.attr, stat, recent, fav: id => { try { return !!A.isFav('song', id); } catch (e) { return false; } } };
}
const rand = () => rnd(1e6) / 1e6;
/* 跟這幾首像的 n 首（帶 _why），skip＝不要的 id。資料要先 warm()；同步 */
export function similar(seeds, n, skip) {
  seeds = (seeds || []).filter(Boolean); if (!seeds.length) return []; const no = {}, c = ctx(), out = []; (skip || []).forEach(i => { no[i] = 1; }); seeds.forEach(s => { no[s.id] = 1; });
  const names = {}; seeds.forEach(s => { names[String(s.title).toLowerCase()] = 1; });
  let l = dedupe(X.songs().filter(X.playable)).filter(s => !no[s.id] && !names[String(s.title).toLowerCase()]), prev = seeds[seeds.length - 1];
  while (out.length < n && l.length) { const x = choose(l, seeds, prev, c, rand); out.push(Object.assign({}, x.b, { _why: x.why ? tr(x.why) : '' })); prev = x.b; l = l.filter(s => s !== x.b); } return out;
}

/* ---- 歌池 ---- */
/* 台服、日服各一筆的同一首（同名）只留一筆，留台服那筆 */
function dedupe(list) {
  const m = new Map();
  list.forEach(s => { const k = String(s.title || s.id).toLowerCase(); const o = m.get(k); if (!o || (o.jp && !s.jp)) m.set(k, s); });
  return [...m.values()];
}
async function loadVoc() {
  if (VOC) return VOC;
  const v = (self.SC_DATA_V || {})['karaoke-index.js'];
  const m = await import(new URL('/data/karaoke-index.js?v=' + (v || new Date().toISOString().slice(0, 10)), location.origin).href);
  return (VOC = m.VOC || {});
}
/* 某角色有唱的版本：「世界」ver.＞Another Vocal＞虛擬歌手 ver.＞原曲，同類型挑人數最少的（該角色的聲音最清楚）；
   伴奏（i）、連線演唱會（l）、愚人節（f）不算 */
const VRANK = { s: 0, a: 1, v: 2, o: 3 };
function verOf(list, c) {
  let best = null;
  (list || []).forEach(x => { if (!(x[1] in VRANK) || !(x[3] || []).includes(c)) return; if (!best || VRANK[x[1]] < VRANK[best[1]] || (VRANK[x[1]] === VRANK[best[1]] && x[3].length < best[3].length)) best = x; });
  return best;
}
async function poolOf(st, tok) {
  const all = dedupe(X.songs().filter(X.playable));
  const tag = (s, abn) => Object.assign({}, s, abn ? { abn, abnV: abn, abnS: abn, _rv: 1 } : {}, { _radio: tok });
  if (st.kind === 'u') return all.filter(s => st.v === 'vs' ? !(s.units || []).some(u => HUMAN.includes(u)) : (s.units || []).includes(st.v)).map(s => tag(s));
  if (st.kind === 's') return all.filter(s => s.id !== st.seed.id && String(s.title).toLowerCase() !== String(st.seed.title).toLowerCase()).map(s => tag(s));
  if (st.kind === 't') { const bpm = await X.loadBpm(), t = TEMPO[st.v]; return all.filter(s => { const b = (bpm[s.id] || [0])[0]; return b > 0 && b >= t.lo && b < t.hi; }).map(s => tag(s)); }
  if (st.kind === 'm') {
    const bpm = await X.loadBpm(), f = MOODS[st.v]; if (!f) return [];
    return all.filter(s => { const b = bpm[s.id]; return !!(b && b[0]) && f({ b: b[0], m: (s.lv && s.lv.master) || 0, t: String(s.title || ''), u: s.units || [] }); }).map(s => tag(s));
  }
  const voc = await loadVoc(), c = st.cid;
  return all.map(s => { const x = verOf(voc[s.id], c); return x ? tag(s, x[0]) : null; }).filter(Boolean);
}
/* 電台代號 → 名稱、顏色、DJ 人選：u:ln（團體）、c:17（角色）、o:17（推角）、m:hype（心情）、t:fast（速度）、s:123（從這首延伸） */
function station(key) {
  const [kind, v] = String(key || '').split(':');
  if (kind === 'u' && UNIT_CH[v]) return { kind, v, name: tr('{0} 電台').replace('{0}', X.UNIT_N[v]), color: X.UNIT_COL[v] };
  if ((kind === 'c' || kind === 'o') && +v >= 1 && +v <= 26) { const c = +v; return { kind: 'c', v, cid: c, oshi: kind === 'o', name: kind === 'o' ? tr('推角電台') + '・' + cname(c) : tr('{0} 電台').replace('{0}', cname(c)), color: (A.CHARA_COLOR || {})[c] || X.UNIT_COL[CH_UNIT(c)] }; }
  if (kind === 'm' && MOODS[v]) { const m = X.MOOD[v] || {}; return { kind, v, name: tr('{0} 電台').replace('{0}', tr(m.n || v)), color: m.c || '#5b6cff' }; }
  if (kind === 't' && Object.prototype.hasOwnProperty.call(TEMPO, v)) return { kind, v, name: tr('{0} 電台').replace('{0}', tr(TEMPO[v].n) + ' BPM ' + tr(TEMPO[v].d)), color: '#3f7fd6' };
  if (kind === 's') { const s = X.songs().find(x => x.id === +v); return s ? { kind, v, seed: s, name: tr('〈{0}〉延伸電台').replace('{0}', () => s.title), color: X.UNIT_COL[group(s)[0]] || '#5b6cff' } : null; }
  return null;
}

/* ---- 佇列 ---- */
const isRadioQ = () => { const q = A._queue, s = q && q[A._qIdx]; return !!(R && s && s._radio === R.tok); };
const nextSong = () => { const q = A._queue; return isRadioQ() && q[A._qIdx + 1] || null; };
/* 從歌池抽 n 首還沒排過的；全部排過就重洗（下一輪），重洗時避開佇列裡還沒播到的，免得同一首連著出現 */
function pickN(n, base) {
  const out = [], sc = ctx(), seeds = R.seed ? [R.seed] : []; let prev = base[base.length - 1] || R.seed || null;
  for (let i = 0; i < n; i++) {
    let c = R.pool.filter(s => !R.used.has(s.id));
    if (!c.length) {
      R.used = new Set(base.concat(out).map(s => s.id)); R.round++;
      c = R.pool.filter(s => !R.used.has(s.id)); if (!c.length) break;
    }
    const x = choose(c, seeds, prev, sc, rand), s = R.seed ? Object.assign({}, x.b, { _why: x.why ? tr(x.why) : '' }) : x.b; R.used.add(s.id); out.push(s); prev = s;
  }
  return out;
}
function tick() {
  if (!R) return;
  if (!isRadioQ()) { stop(true); return; }
  const q = A._queue;
  R.played.add(q[A._qIdx].id);
  if (A._qIdx > KEEP * 2) { const d = A._qIdx - KEEP; q.splice(0, d); A._qIdx -= d; }   // 前面播過的剪掉，佇列不無限長
  if (q.length - 1 - A._qIdx <= LOW) {
    const add = pickN(ADD, q.slice(A._qIdx));
    if (add.length) { q.push(...add); A._queueOrig = q.slice(); try { A._bumpQ && A._bumpQ(); } catch (e) {} }
  }
  setTimeout(prep, 1200);
  X.changed();
}

/* ---- DJ 串場 ---- */
/* DJ 人選：團體電台＝該團隨機一位（虛擬歌手電台就是 6 位 VS 之一）；角色／推角電台＝那位角色；心情電台＝下一首所屬團體隨機一位 */
function djFor(nx) {
  if (R.cid) return R.cid;
  const u = R.kind === 'u' ? R.v : ((nx && nx.units) || []).find(x => HUMAN.includes(x)) || 'vs';
  const l = UNIT_CH[u] || UNIT_CH.vs; return l[rnd(l.length)];
}
function voicePath(c, nx) {
  const p3 = String(c).padStart(3, '0'), k = String(1 + rnd(10)).padStart(3, '0');
  const pack = c > 20 ? '_' + VPACK[R.kind === 'u' ? R.v : ((nx && nx.units) || []).find(x => HUMAN.includes(x)) || 'vs'] : '';
  return 'sound/system/voice/' + String(c).padStart(2, '0') + ROMA[c] + '/system_result_clear_' + p3 + pack + '_' + k + '.mp3';
}
/* 下一段語音先抓成 blob（每段 15～55 KB）：換歌時馬上能播，不必等新的 audio 去連線（iPhone 不預載 audio） */
async function prep() {
  if (!R || !djOn() || document.hidden) return;
  const nx = nextSong(); if (!nx || (R.next && R.next.id === nx.id)) return;
  if (R.next && R.next.url) { try { URL.revokeObjectURL(R.next.url); } catch (e) {} }
  const c = djFor(nx), me = R.next = { id: nx.id, cid: c, url: '' }, path = voicePath(c, nx);
  for (const h of HOSTS) {
    try {
      // 加逾時：素材站卡住不回時這支會一直掛著，輪不到下一個鏡像，這首的串場就沒有語音
      const r = await (A.fetchT ? A.fetchT(h + path, { referrerPolicy: 'no-referrer' }, 8000) : fetch(h + path, { referrerPolicy: 'no-referrer' }));
      if (!R || R.next !== me) return;   // 等的時候已經換歌／換台：不必再抓
      if (!r.ok) continue;
      const b = await r.blob();
      if (R && R.next === me && b.size > 1000) me.url = URL.createObjectURL(b);
      return;
    } catch (e) {}
  }
}
/* 串場文字：自己寫的幾組模板，{0}／{1} 填曲名、作曲、電台名、角色名 */
function line(nx) {
  const t = nx.title || '', cp = String(nx.composer || '').trim();
  const L = [
    () => cp && tr('接下來是 {0} 的〈{1}〉').replace('{0}', cp).replace('{1}', t),
    () => tr('下一首，〈{0}〉！').replace('{0}', t),
    () => tr('這裡是 {0}，繼續為你播放〈{1}〉').replace('{0}', R.name).replace('{1}', t),
    () => tr('來聽聽這首吧——〈{0}〉').replace('{0}', t),
    () => tr('別轉台喔，下一首是〈{0}〉').replace('{0}', t),
    () => R.cid && nx._rv && tr('{0} 唱的〈{1}〉，請聽！').replace('{0}', cname(R.cid)).replace('{1}', t),
  ];
  for (let i = 0; i < 8; i++) { const s = L[rnd(L.length)](); if (s) return s; }
  return tr('下一首，〈{0}〉！').replace('{0}', t);
}
const card = (c, text, ms, voice) => X.dj({ voice: !!voice, cid: c, name: cname(c), text, color: (A.CHARA_COLOR || {})[c] || R.color, img: A.charaSd ? A.charaSd(c) : A.ASSET + '/character/character_sd_l/chr_sp_' + c + '.webp' }, ms);
const want = () => !!(R && !A._stopEnd && djOn() && !document.hidden && A.state.plRepeat !== 'one' && isRadioQ() && nextSong());
/* 開始串場：顯示 DJ 卡片；有預抓好的語音就播，播完（而且淡出結束）才呼叫 cont 換歌，回 true；沒有語音回 false（呼叫的人照常換歌）。
   cur：正在淡出／已經停下的這首，串場中 A._audio 換掉了（使用者改播別的）就不再接歌 */
function djRun(cont, fadeMs, cur) {
  const nx = nextSong(); if (!nx) return false;
  const nd = R.next && R.next.id === nx.id ? R.next : null, c = nd ? nd.cid : djFor(nx), text = line(nx);
  if (!nd || !nd.url) { card(c, text, 5000); return false; }
  const tok = ++djTok, v = new Audio(nd.url), t0 = Date.now();
  card(c, text, 15000, true);
  const st = dj = { tok, v, cur, cont, done: false, iv: 0, to: 0 };
  const fin = paused => {
    if (dj !== st || st.done) return; st.done = true; dj = null;
    clearInterval(st.iv); clearTimeout(st.to); try { v.pause(); } catch (e) {}
    if (A._audio !== cur) { X.dj(null); return; }   // 串場中改播別的了：不接歌
    card(c, text, 3500);
    cont();
    if (paused) { const b = A._audio; try { b && b.pause(); } catch (e) {} A.setState({ playAbn: '' }); }   // 串場中按了暫停：換到下一首但先停著
  };
  st.fin = fin;
  v.onended = () => setTimeout(() => fin(false), Math.max(0, t0 + fadeMs - Date.now()) + 250);
  v.onerror = () => setTimeout(() => fin(false), Math.max(0, t0 + fadeMs - Date.now()));
  st.to = setTimeout(() => fin(false), fadeMs + 12000);   // 保險：語音卡住也不會一直不換歌
  st.iv = setInterval(() => {
    if (dj !== st) return;
    if (A._audio !== cur) { djCancel(); X.dj(null); return; }
    if (!A.state.playAbn) fin(true);
  }, 250);
  // 交叉淡出時讓 DJ 在尾奏最後一秒多開口，比較像電台
  setTimeout(() => { if (dj === st) { try { v.volume = Math.min(1, (A._AC.vol || .88) / .88); } catch (e) {} const p = v.play(); if (p && p.catch) p.catch(() => fin(false)); } }, Math.max(0, fadeMs - 1200));
  return true;
}
function djCancel() { const st = dj; if (!st) return; dj = null; st.done = true; clearInterval(st.iv); clearTimeout(st.to); try { st.v.pause(); } catch (e) {} }
function djFinish() { if (dj && dj.fin) dj.fin(false); }   // 串場中關掉 DJ／停止電台：馬上接下一首

function install() {
  if (A.__radioHook) return; A.__radioHook = 1;
  const pn = A._preloadNext.bind(A);
  A._preloadNext = function (...x) { try { tick(); } catch (e) {} return pn(...x); };
  const xf = A._crossfade.bind(A);
  A._crossfade = function (cur) {
    if (dj || !want()) return xf(cur);
    const fo = ((A._AC && A._AC.fout) || 3) * 1000;
    const go = () => { pass = true; try { A._onEnded(); } finally { pass = false; } };
    if (!djRun(go, fo, cur)) return xf(cur);
    A._fadeTo(cur, 0, fo / 1000, () => { try { cur.pause(); } catch (e) {} });
  };
  /* guardEnded 判定「真的播完／手動換歌」後才會到這裡；手動換歌（位置沒到尾、也不是淡出中）不串場 */
  A.__rEnd = cont => {
    if (pass) return cont();
    if (dj) { djCancel(); return cont(); }   // 串場中按了下一首：收掉串場直接換
    const a = A._audio;
    if (!a || !(a.ended || a._fo) || !want()) return cont();
    try { a.pause(); } catch (e) {}
    if (!djRun(cont, 0, a)) return cont();
  };
  /* 串場講到一半切到背景（鎖定畫面、換 App）：馬上接下一首。歌停著、只剩新建的語音在播，iPhone 可能把語音擋掉、整頁暫停，
     等到計時器才換歌就太晚了；在這裡同步換，背景換歌由 amp.js 的 bgReuse 接手（沿用剛剛那首的 audio） */
  document.addEventListener('visibilitychange', () => { if (document.hidden && dj) djFinish(); });
}

/* ---- 對外 ---- */
export function init(x) { X = x; A = x.A; A._rad = { state, similar, warm }; install(); }
export async function start(key) {
  const st = station(key); if (!st) return false;
  const tok = 'r' + (++tokN) + '.' + Date.now().toString(36);
  let pool;
  try { pool = (await Promise.all([poolOf(st, tok), warm()]))[0]; } catch (e) { errShow(e, { what: '電台歌單', module: true }); return false; }   // 歌單資料（BPM、演唱版本）是 data/*.js 模組
  if (pool.length < 3) { if (!isOnline() && !X.songs().length) errShow(null, { what: '曲庫' }); else X.toast(tr('這個電台的歌太少，換一個試試')); return false; }
  djCancel();
  if (R && R.next && R.next.url) { try { URL.revokeObjectURL(R.next.url); } catch (e) {} }
  R = { key, tok, kind: st.kind, v: st.v, cid: st.cid || 0, name: st.name, color: st.color, seed: st.seed || null, pool, used: new Set(), played: new Set(), round: 1, next: null };
  /* 從這首延伸：這首正在播就接著播、不重來，後面換成像它的歌 */
  const q0 = A._queue, now = q0 && q0[A._qIdx], keep = !!(st.seed && now && now.id === st.seed.id && A._audio && A.state.playAbn), head = st.seed ? [Object.assign({}, keep ? now : st.seed, { _radio: tok, _why: '' })] : [];
  if (st.seed) R.used.add(st.seed.id);
  const first = head.concat(pickN(FIRST - head.length, head));
  const sn = isRadioQ() || !A._qSnap ? null : A._qSnap();   // 開電台會換掉整份佇列：可以復原
  A._queue = first; A._queueOrig = first.slice(); A._qIdx = 0;
  A.setState({ playerOn: true, playerMin: false, plShuffle: false });
  if (keep) { A._cur = first[0]; A._preloadNext(); } else A._playSong(first[0]);
  A._bumpQ(); if (sn && sn.q.length > 1) A._qUndo(sn, '已換成電台');
  if (!keep && djOn() && !document.hidden) card(djFor(first[0]), tr('歡迎收聽 {0}！第一首是〈{1}〉').replace('{0}', R.name).replace('{1}', first[0].title || ''), 5000);
  X.changed();
  return true;
}
export function stop(silent) {
  if (!R) return;
  djFinish();
  if (R.next && R.next.url) { try { URL.revokeObjectURL(R.next.url); } catch (e) {} }
  R = null; X.changed();
  if (!silent) X.toast(tr('已停止電台，佇列照常播放'));
}
/* 給畫面用：目前的電台（沒有就 null）。順便檢查目前這首還是不是電台的歌，不是就結束電台 */
export function state() {
  if (!R) return null;
  if (!isRadioQ()) { stop(true); return null; }
  return { key: R.key, name: R.name, color: R.color, kind: R.kind, cid: R.cid, played: R.played.size, pool: R.pool.length, round: R.round, used: R.used.size, dj: !!dj };
}
/* 測試用（Playwright 驗證歌池與已播集合） */
export const _dbg = () => ({ R, A });
