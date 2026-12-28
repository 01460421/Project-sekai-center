/* hi 的站上資料：site_data（查表）、site_files（素材與檔案網址）、詞彙比對（lookup_term 先查這裡）。

   資料來源是網站自己的 data/*.js。這裡只「讀」，不執行：檔案當文字抓回來，找到「名稱 =」後面的字面值自己解析
   （多數是合法 JSON，其餘用 literal() 逐字讀），所以檔案內容就算被改壞或混進程式也不會被跑到。
   解析結果在記憶體放一小時；總量有上限，Durable Object 只有 128 MB。

   要加一張表：在 TABLES 加一列（說明、欄位、rows）。要加一種素材：在 KINDS 加一列。 */
import { norm, romaji, loose, sim, FUZZ_MIN } from '../../js/songsearch.js';
import { musicDb } from './hi-music.js';

const TZ = 8 * 3600e3, HOUR = 3600e3;
const MAX_SRC = 3e6;             // 快取的原始檔總字數；解析後大約是它的數倍
const MAX_ROWS = 100, MAX_OUT = 24000;   // 一次最多回幾列、幾個字：再多就請模型縮小範圍或翻頁
const MAX_LINKS = 24;            // 一次最多附幾個素材

/* ---------- 讀字面值（不執行） ---------- */
/* 從 s[i] 開始讀一個值，回 [值, 結束位置]。支援 JSON 加上：不加引號的鍵、單引號、註解、結尾逗號 */
export function literal(s, i) {
  const bad = () => { throw new Error('literal'); };
  const ws = () => {
    for (;;) {
      while (/\s/.test(s[i] || '')) i++;
      if (s[i] === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; }
      else if (s[i] === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); if (e < 0) bad(); i = e + 2; }
      else return;
    }
  };
  const str = q => {
    let o = '';
    for (i++; s[i] !== q; i++) {
      if (i >= s.length || s[i] === '\n') bad();
      if (s[i] !== '\\') { o += s[i]; continue; }
      const c = s[++i];
      if (c === 'u') { o += String.fromCharCode(parseInt(s.substr(i + 1, 4), 16)); i += 4; }
      else if (c === 'x') { o += String.fromCharCode(parseInt(s.substr(i + 1, 2), 16)); i += 2; }
      else o += { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[c] || c;
    }
    i++; return o;
  };
  const word = re => { re.lastIndex = i; const m = re.exec(s); if (!m) bad(); i = re.lastIndex; return m[0]; };
  const val = d => {
    if (d > 40) bad();
    ws();
    const c = s[i];
    if (c === '"' || c === "'") return str(c);
    if (c === '[') {
      const a = [];
      for (i++; ;) { ws(); if (s[i] === ']') { i++; return a; } a.push(val(d + 1)); ws(); if (s[i] === ',') i++; else if (s[i] !== ']') bad(); }
    }
    if (c === '{') {
      const o = {};
      for (i++; ;) {
        ws(); if (s[i] === '}') { i++; return o; }
        const k = s[i] === '"' || s[i] === "'" ? str(s[i]) : word(/[\w$]+/y);
        ws(); if (s[i++] !== ':') bad();
        const v = val(d + 1); if (k !== '__proto__') o[k] = v;
        ws(); if (s[i] === ',') i++; else if (s[i] !== '}') bad();
      }
    }
    const w = word(/[-+.\w]+/y);
    if (w === 'true' || w === 'false') return w === 'true';
    if (w === 'null' || w === 'undefined') return null;
    const n = Number(w); if (!Number.isFinite(n)) bad();
    return n;
  };
  return [val(0), i];
}
/* 括號對應的那一段（字串裡的括號不算）：先整段交給 JSON.parse，比逐字讀快很多 */
function span(s, i) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    const c = s.charCodeAt(j);
    if (c === 34) { for (j++; s.charCodeAt(j) !== 34; j++) { if (j >= s.length) return ''; if (s.charCodeAt(j) === 92) j++; } }
    else if (c === 91 || c === 123) d++;
    else if ((c === 93 || c === 125) && !--d) return s.slice(i, j + 1);
  }
  return '';
}
export function readConst(src, name) {
  const m = new RegExp('(?:^|[\\n;])\\s*(?:export\\s+)?(?:const\\s+|window\\.)' + name + '\\s*=\\s*').exec(src);
  if (!m) throw new Error('no ' + name);
  const i = m.index + m[0].length;
  if (src[i] === '[' || src[i] === '{') { try { return JSON.parse(span(src, i)); } catch (e) {} }
  return literal(src, i)[0];
}

/* ---------- 抓檔與快取 ---------- */
const cache = new Map();   // 檔名 → { at, size, v: {名稱: 值} }
export function _resetData() { cache.clear(); }
const siteBase = env => String(env.SITE_BASE || 'https://project-sekai-center.com').replace(/\/+$/, '');
async function load(env, file, ...names) {
  const old = cache.get(file);
  if (old && Date.now() - old.at < HOUR && names.every(n => n in old.v)) return old.v;
  let v;
  try {
    const r = await fetch(siteBase(env) + '/' + file, { headers: { 'user-agent': 'project-sekai-center/1.0 hi' }, signal: AbortSignal.timeout(15e3), cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!r.ok) throw new Error('site ' + r.status);
    const src = await r.text();
    v = Object.assign({}, old && old.v);
    for (const n of names) v[n] = readConst(src, n);
    cache.delete(file); cache.set(file, { at: Date.now(), size: src.length, v });
  } catch (e) {
    if (old && names.every(n => n in old.v)) return old.v;   // 舊的還能用就先用
    throw e;
  }
  let sum = 0; cache.forEach(c => { sum += c.size; });
  for (const [k, c] of cache) { if (sum <= MAX_SRC || k === file) break; cache.delete(k); sum -= c.size; }
  return v;
}

/* 播歌用的曲目（play_music）。整理一次要算每首歌名的羅馬拼音，資料沒換就沿用 */
let music = null;
export async function musicData(env) {
  const [a, b] = await Promise.all([load(env, 'data/hi-vocals.js', 'HI_VOCALS', 'HI_OUTSIDE'), load(env, 'data/song-alias.js', 'SONG_ALIAS')]);
  if (!music || music.v !== a.HI_VOCALS || music.al !== b.SONG_ALIAS) music = { v: a.HI_VOCALS, al: b.SONG_ALIAS, db: musicDb(a.HI_VOCALS, a.HI_OUTSIDE, b.SONG_ALIAS) };
  return music.db;
}

/* ---------- 名稱對照 ---------- */
const UNIT = { light_sound: 'Leo/need', idol: 'MORE MORE JUMP!', street: 'Vivid BAD SQUAD', theme_park: 'Wonderlands×Showtime', school_refusal: '25時、Nightcord見。', piapro: '虛擬歌手',
  ln: 'Leo/need', mmj: 'MORE MORE JUMP!', vbs: 'Vivid BAD SQUAD', wxs: 'Wonderlands×Showtime', n25: '25時、Nightcord見。', vs: '虛擬歌手', other: '其他', none: '混團', '': '混團' };
const UNIT_SAY = { 'Leo/need': 'ln leoneed 雷歐 樂團', 'MORE MORE JUMP!': 'mmj 偶像 桃跳', 'Vivid BAD SQUAD': 'vbs 街頭', 'Wonderlands×Showtime': 'wxs ws 劇團 遊樂園', '25時、Nightcord見。': 'n25 niigo 25時 25 二五 夜可', '虛擬歌手': 'vs v家 piapro 虛擬歌手 v' };
const ATTR = { cute: '可愛（粉）', cool: '帥氣（藍）', pure: '純真（綠）', happy: '快樂（橘）', mysterious: '神秘（紫）' };
const SUPPLY = { normal: '常駐', birthday: '生日', term_limited: '期間限定', colorful_festival_limited: '七彩慶典限定（CFes）', bloom_festival_limited: '絢爛慶典限定（BFes）', unit_event_limited: 'World Link 限定', collaboration_limited: '聯動限定' };
const EVTYPE = { marathon: '馬拉松', cheerful_carnival: '嘉年華', world_bloom: 'World Link' };
const LIVETYPE = { normal: '一般', cheerful_carnival: '嘉年華', beginner: '新手', archive: '重播', streaming: '直播', connect_live: '連線 Live' };
const RAR = r => (r === 9 ? '生日' : '★' + r);
const DIFF = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const FAR = 3786912000000;       // 2090 年：遊戲拿更晚的日期當「沒有期限」的佔位
const tw = ms => (!ms ? '' : ms > FAR ? '常駐' : new Date(ms + TZ).toISOString().slice(0, 16).replace('T', ' '));
const day = s => String(s || '').replace(/\//g, '-');
const span2 = (s, e, now) => (now < s ? '未開始' : now < e ? '進行中' : '已結束');
const sfx = jp => (jp ? '-jp' : '');

async function base(env, jp) {
  const c = await load(env, `data/cards-index${sfx(jp)}.js`, 'UNITS', 'ATTRS', 'SUPPLY', 'CARDS', 'CHARAS');
  const ch = {}; c.CHARAS.forEach(x => { ch[x[0]] = x[1]; });
  return { c, ch, names: ids => (ids || []).map(i => ch[i] || '#' + i) };
}
/* 技能敘述樣板 → 文字（同 js/app.js 的 skillText）；算不出來的（依角色等級而定）留「…」 */
function skillText(k, lv) {
  if (!k) return '';
  const eff = k[1] || {}, row = id => ((eff[id] || {}).lv || [])[lv - 1] || {};
  return String(k[0] || '').replace(/\{\{([\d,]+);(\w+)\}\}/g, (m, ids, t) => {
    const a = ids.split(',');
    if (t === 'c') return '角色';
    if (t === 'o' && row(a[0]).v != null && row(a[1]).c2 != null) return String(row(a[0]).v + row(a[1]).c2);
    if (t === 'u' || (t === 'v' && a[1])) return a.every(i => row(i).v != null) ? String(a.reduce((s, i) => s + row(i).v, 0)) : '…';
    const e = eff[a[0]] || {}, v = t === 'd' || t === 'v' ? row(a[0])[t] : t === 'e' || t === 'm' ? e[t] : null;
    return v == null ? '…' : String(v);
  }).replace(/\n/g, ' ');
}

/* ---------- 表 ----------
   rows(env, {jp, now, a}) 回物件陣列。時間一律台灣時間文字，篩選與排序直接比字串；有還沒上線、預測的資料一定帶 status。
   say(列) 是只給關鍵字比對、不輸出的同義詞。 */
async function cards(env, { jp, now }) {
  const [{ c, ch }, x] = await Promise.all([base(env, jp), load(env, `data/cards-extra${sfx(jp)}.js`, 'CARD_EXTRA', 'SKILLS')]);
  return c.CARDS.map(r => {
    const e = x.CARD_EXTRA[r[0]] || [], at = (e[1] || 0) * 1000;
    return { id: r[0], name: r[7], char: ch[r[1]], rarity: RAR(r[2]), attr: ATTR[c.ATTRS[r[3]]], supply: SUPPLY[c.SUPPLY[r[4]]], support_unit: r[5] >= 0 ? UNIT[c.UNITS[r[5]]] : '',
      power: (e[2] || 0) + (e[3] || 0) + (e[4] || 0) + (e[5] || 0) + (e[6] || 0) + (e[7] || 0), skill: skillText(x.SKILLS[e[0]], 4), skill_name: e[9] || '', skill_trained: e[10] ? skillText(x.SKILLS[e[10]], 4) : '',
      quote: e[8] && e[8] !== '-' ? e[8] : '', release: tw(at), status: at && at <= now ? '已上線' : '未上線', url: '/db/cards?pick=card:' + r[0],
      _abn: r[8], _art: r[9] !== 0 && r[10] !== 0, _done: r[10] === 1, _r: r[2] };
  });
}
const MV = ['3D', '2D', '原曲 MV', '靜態圖'], UNLOCK = { i: '一開始就有', s: '唱片行交換', g: '領取禮物', t: '看主線劇情', x: '無法取得', o: '其他' };
async function songs(env, { jp, now }) {
  const [s, at, bpm, al, me, { ch }] = await Promise.all([load(env, 'data/songs-index.js', 'R'), load(env, 'data/song-attr.js', 'SONG_ATTR'), load(env, 'data/song-bpm.js', 'SONG_BPM'),
    load(env, 'data/song-alias.js', 'SONG_ALIAS'), load(env, 'data/song-meta.js', 'SONG_META'), base(env, false)]);
  return s.R.filter(r => !(jp && r[0] >= 11000)).map(r => {
    const a = String(at.SONG_ATTR[r[0]] || ''), b = bpm.SONG_BPM[r[0]] || [], m = me.SONG_META[r[0]] || [], mv = parseInt(a[0] || '0', 16), names = String(al.SONG_ALIAS[r[0]] || '').split('|');
    const o = { id: r[0], title: r[1], title_tw: m[0] || '', aliases: names.slice(1), composer: r[2], lyricist: m[4] || '', arranger: m[5] || '', units: String(r[4] || '').split(',').filter(Boolean).map(u => UNIT[u] || u),
      singers: [...a.slice(3)].map(c => ch[c.charCodeAt(0) - 96]).filter(Boolean), published: jp && !r[11] ? '' : tw(r[3]), status: jp && !r[11] ? '已上線' : r[3] > now ? '未上線' : r[11] && !jp ? '日服先行' : '已上線' };
    if (jp && !r[11]) o.tw_date = tw(r[3]);   // 索引裡只有台服日期；查日服時不能當成日服日期拿去排「最新」
    DIFF.forEach((d, i) => { const v = (r[5] || [])[i]; if (v != null) { o['lv_' + d] = v; o['notes_' + d] = (r[6] || [])[i]; } });
    return Object.assign(o, { bpm: b[0] || null, len: b[3] || null, mv: MV.filter((_, i) => mv & (1 << i)), original: a[1] === '1', unlock: UNLOCK[a[2]] || '', url: '/db/songs?pick=song:' + r[0],
      _kana: names[0], _jkt: r[10] === null ? '' : r[10] || 'jacket_s_' + String(r[0]).padStart(3, '0') });
  });
}
async function events(env, { jp, now }) {
  const [e, b] = await Promise.all([load(env, `data/event-info${sfx(jp)}.js`, 'EVENT_INFO'), base(env, jp)]);
  const out = e.EVENT_INFO.ev.map(r => ({ id: r[0], name: r[1], type: EVTYPE[r[2]] || r[2], unit: UNIT[r[3]] || r[3], attr: ATTR[r[11]] || '', bonus_chars: b.names([...new Set((r[12] || []).map(x => x[0]))]),
    start: tw(r[5]), end: tw(r[6]), result: tw(r[8]), status: span2(r[5], r[6], now), cards: (r[13] || []).map(c => ({ id: c[0], char: b.ch[c[1]], rarity: RAR(c[2]), name: c[5], from: c[8] ? '活動商店' : '抽卡' })),
    chapters: (r[15] || []).map(c => ({ no: c[0], char: b.ch[c[1]] || '終章', start: tw(c[2]), end: tw(c[3]) })), url: '/event/event/evinfo?eiId=' + r[0], _abn: r[4], _rw: r[14] }));
  if (jp) return out;
  /* 還沒進主資料的未來活動：排程預測（日服同一天加一年） */
  const f = (await load(env, 'data/schedule-forecast.js', 'SCHED_FORECAST')).SCHED_FORECAST;
  f.evFuture.forEach(r => {
    const i = f.evInfo[r[0]] || [], st = r[5] === 'tw' ? '未開始（已公布）' : '預測';
    const old = out.find(x => x.id === r[0]); if (old) { if (old.status === '未開始') old.status = st; return; }
    out.push({ id: r[0], name: r[1], type: EVTYPE[r[2]] || r[2], unit: '', attr: ATTR[i[0]] || '', bonus_chars: b.names((i[1] || []).map(x => x[0])), start: tw(r[3]), end: tw(r[4]), result: '', status: st,
      cards: (i[2] || []).map(c => ({ id: c[0], char: b.ch[c[1]], rarity: RAR(c[2]) })), chapters: [], url: '/event/schedule/sched' });
  });
  return out;
}
async function rewards(env, { jp, a }) {
  const id = +(a.where && a.where.event_id), E = (await load(env, `data/event-info${sfx(jp)}.js`, 'EVENT_INFO')).EVENT_INFO, ev = E.ev.find(r => r[0] === id);
  if (!ev) throw new Say('event_rewards 要在 where 給 event_id（活動期數）');
  const NAME = { jewel: () => '水晶', coin: () => '虛擬硬幣', material: i => E.mn[i] || '素材 #' + i, skill_practice_ticket: i => E.tk[i], practice_ticket: i => ['', '練習譜（初級）', '練習譜（中級）', '練習譜（高級）'][i],
    honor: i => '稱號「' + ((E.hg[(E.hn[i] || [])[1]] || [])[0] || '') + ' ' + ((E.hn[i] || [])[0] || '') + '」', player_frame: i => (E.pf[i] || [])[0] };
  return (E.rw[ev[14]] || []).map(r => ({ event_id: id, event: ev[1], rank_from: r[0], rank_to: r[1], rewards: r[2].map(i => { const t = E.it[i]; return ((NAME[t[0]] || (() => ''))(t[1]) || t[0] + ' #' + t[1]) + ' ×' + t[2]; }) }));
}
async function borders(env, { jp }) {
  const B = (await load(env, `data/borders-db${sfx(jp)}.js`, 'BORDERS_DB')).BORDERS_DB, t = {};
  B.events.forEach(e => { t[e.id] = e; });
  const row = (r, tiers) => { const o = { event_id: Math.floor(+r.id), chapter: r.round ? r.name : '', name: r.round ? (t[Math.floor(+r.id)] || {}).name || r.round : r.name, type: r.round || r.type, days: r.days, end: day((t[Math.floor(+r.id)] || {}).end) }; tiers.forEach((n, i) => { if (r.t[i] != null) o['t' + n] = r.t[i]; }); return Object.assign(o, { url: '/event/rank/borderdb' }); };
  return B.borders.map(r => row(r, B.tiers)).concat(B.wl.map(r => row(r, B.wlTiers)));
}
const GACAT = { pickup: 'PU 池', rerun: '復刻', birthday: '生日', newyear: '新春', pass: '通行證', select: '自選', beginner: '新手', normal: '一般' };
async function gachas(env, { jp, now }) {
  const list = (await load(env, jp ? 'data/gachas-jp.js' : 'data/sekai-data.js', 'GACHAS')).GACHAS, out = [], have = new Set(), b = await base(env, jp);
  const add = o => { if (!o.id) delete o.id; else if (have.has(o.id)) return; else have.add(o.id); out.push(o); };   // 編號 0＝日服還沒公布、只有推估的池
  if (!jp) {
    /* 排程檔有精確到分鐘的時間與 PU 卡，優先用；整理表補更早的 */
    const f = (await load(env, 'data/schedule-forecast.js', 'SCHED_FORECAST')).SCHED_FORECAST;
    f.gaNow.concat(f.gaFuture).forEach(r => add({ id: r[0], name: r[1], type: GACAT[r[3]] || r[3], start: tw(r[4]), end: tw(r[5]), status: span2(r[4], r[5], now) + (r[9] === 'tw' ? '' : '（預測）'),
      pickup: (r[6] || []).map(c => ({ card_id: c[0], char: b.ch[c[1]], rarity: RAR(c[2]) })), event_id: r[7] || null, url: '/event/schedule/gacha' + (r[0] ? '?pick=gacha:' + r[0] : '') }));
  }
  const pk = (await load(env, `data/gacha-pickups${sfx(jp)}.js`, 'GACHA_PICKUPS')).GACHA_PICKUPS;
  list.forEach(g => {
    const s = Date.parse(day(g.s) + 'T00:00:00Z') - TZ, e = Date.parse(day(g.e) + 'T23:59:00Z') - TZ;
    add({ id: +g.id, name: g.mn || g.n, type: g.t, start: day(g.s), end: day(g.e), status: span2(s, e, now), pickup: ((pk[g.id] || {}).cards || []).map(c => ({ card_id: c[0], char: b.ch[c[1]], rarity: RAR(c[2]), name: c[5] })),
      event_id: +g.eid || null, url: '/event/schedule/gacha?pick=gacha:' + g.id });
  });
  return out;
}
async function pending(env, { now }) {
  const [p, { ch }] = await Promise.all([load(env, 'data/tw-pending.js', 'TW_PENDING'), base(env, true)]), P = p.TW_PENDING, st = (s, at) => (s === 'tw' ? '台服已公布' : at < now ? '推估的日期已過，還沒上線' : '依日服推估');
  return [].concat(
    P.songs.map(r => ({ kind: '歌曲', id: r[0], name: r[1], by: r[2], jp_date: tw(r[3]), tw_date: tw(r[4]), status: st(r[5], r[4]) })),
    P.cards.map(r => ({ kind: '卡片', id: r[0], name: r[4], by: ch[r[1]] + ' ' + RAR(r[2]), jp_date: tw(r[6]), tw_date: tw(r[7]), status: st(r[8], r[7]) })),
    P.events.map(r => ({ kind: '活動', id: r[0], name: r[1], by: EVTYPE[r[2]] || r[2], jp_date: tw(r[4]), tw_date: tw(r[5]), status: st(r[6], r[5]) })),
  ).map(o => Object.assign(o, { url: '/event/schedule/twpend' }));
}
async function lives(env, { jp, now }) {
  const [l, b] = await Promise.all([load(env, `data/lives-index${sfx(jp)}.js`, 'LIVES'), base(env, jp)]);
  return l.LIVES.map(r => {
    const s = r.sch || [], all = (s[2] || []).map(m => s[0] + m * 60e3), next = all.find(x => x > now);
    return { id: r.id, name: r.n, type: LIVETYPE[r.ty] || r.ty, start: tw(r.s), end: tw(r.e), status: span2(r.s, r.e, now), shows: all.length, first_show: tw(all[0]), next_show: tw(next), minutes: s[1] || null,
      setlist: (r.set || []).map(x => x[1]), chars: b.names(r.ch), url: '/event/schedule/lives' };
  });
}
async function costumes(env, { now }) {
  const [c, { ch }] = await Promise.all([load(env, 'data/costumes.js', 'COSTUMES'), base(env, false)]), PART = { body: '服裝', head: '頭飾', hair: '髮型' };
  return c.COSTUMES.map(r => ({ id: r[0], name: r[1], rare: !!r[2], from: ['卡片', '服裝店', '其他'][r[4]] || '', designer: r[5] || '', date: r[6] * 1000 < FAR ? tw(r[6] * 1000) : '', status: r[6] * 1000 > now && r[6] * 1000 < FAR ? '未上線' : '已上線',
    chars: r[7].length > 25 ? ['全角色'] : r[7].map(i => ch[i]), parts: Object.keys(r[8]).map(k => PART[k] || k), colors: Math.max(0, ...Object.values(r[8]).map(x => x.length)), card_ids: r[9] || [], url: '/db/chars/costumes?pick=cos:' + r[0], _parts: r[8] }));
}
async function fixtures(env, { jp }) {
  const f = await load(env, `data/fixtures-index${sfx(jp)}.js`, 'FIX_GENRES', 'FIX_SUBS', 'FIX_TAGS', 'FIX_MATS', 'FIXTURES'), G = Object.fromEntries(f.FIX_GENRES), S = Object.fromEntries(f.FIX_SUBS);
  return f.FIXTURES.map(r => ({ id: r[0], name: r[1], genre: G[r[2]] || '', sub: S[r[3]] || '', tags: r[4].map(t => (f.FIX_TAGS[t] || [])[0]).filter(Boolean), size: (r[5] || []).join('×'), desc: r[8] || '',
    materials: (r[10] || []).map(m => ((f.FIX_MATS[m[0]] || [])[0] || '#' + m[0]) + ' ×' + m[1]), craftable: !!r[12], free_blueprint: !!r[14], url: '/db/mysekai?pick=fix:' + r[0], _abn: r[6], _g: r[2] }));
}
async function exchanges(env, { now }) {
  const x = await load(env, 'data/exchanges.js', 'EX_SHOPS', 'EX_NAMES'), out = [], N = x.EX_NAMES;
  const it = a => ((N[a[0]] || {})[a[1]] || { jewel: '水晶', coin: '虛擬硬幣' }[a[0]] || a[0] + ' #' + a[1]) + ' ×' + a[2];
  x.EX_SHOPS.forEach(s => s[6].forEach(r => {
    const g = {}; (r[1] || []).forEach(c => { (g[c[3] || 0] = g[c[3] || 0] || []).push(it(c)); });
    const S = (r[5] || s[3] || 0) * 1000, E = (r[6] || s[4] || 0) * 1000;
    out.push({ shop_id: s[0], shop: s[2], get: r[7] || (r[2] || []).map(it).join('、') || '（內容未知）', cost: Object.values(g).map(a => a.join('＋')).join(' 或 '), limit: r[3] || null, refresh: r[4] === 'none' ? '' : r[4], start: tw(S), end: E ? tw(E) : '常駐', status: E ? span2(S, E, now) : '進行中', url: '/db/items/exchanges?pick=ex:' + s[0] });
  }));
  return out;
}
/* 台服還沒開放的（日服先行也算）只給名稱，跟 read_story 一樣；要看內容走 read_story 的 spoiler_ok */
async function stories(env, { jp, now }) {
  const [s, i] = await Promise.all([load(env, `data/stories-index${sfx(jp)}.js`, 'ST_EVENTS'), load(env, 'data/event-info.js', 'EVENT_INFO')]), at = {}; let last = 0;
  i.EVENT_INFO.ev.forEach(r => { at[r[0]] = r[5]; if (r[5] <= now && r[0] > last) last = r[0]; });
  return s.ST_EVENTS.map(r => {
    const open = r[0] in at ? at[r[0]] <= now : r[0] <= last;
    return Object.assign({ event_id: r[0], name: r[1], status: open ? '已開放' : '台服未開放，內容用 read_story 並先問要不要劇透' }, open ? { outline: r[3], episodes: (r[4] || []).map(e => e[0] + '. ' + e[1]) } : {}, { url: '/db/story?stTab=event&stEvent=' + r[0] });
  });
}
async function wl3(env, { now }) {
  const [w, { ch }] = await Promise.all([load(env, 'data/wl3-zone.js', 'WL3Z'), base(env, false)]), W = w.WL3Z;
  return W.events.flatMap(e => e.ch.map(c => {
    const o = { event_id: e.id, event: e.tw || e.jp, chapter: c[0], char: ch[c[1]] || '終章', jp_start: tw(c[2]), jp_end: tw(c[3]), tw_start: tw(c[4]), tw_end: tw(c[5]), status: (e.twOff ? '台服已公布' : '台服時間為推估') + '，' + span2(c[4], c[5], now) };
    (c[6] || []).forEach((v, i) => { o['jp_t' + W.tiers[i]] = v; });
    return Object.assign(o, { limited_cards: W.cards.filter(x => x[7] === e.id && x[1] === c[1]).map(x => x[0] + ' ' + (x[6] || x[5])), url: '/event/wl' });
  }));
}
const plain = h => String(h || '').replace(/<(figure|svg|style|script)[\s\S]*?<\/\1>/g, ' ').replace(/<\/(p|li|div|tr|h\d)>|<br[^>]*>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
async function tutorials(env) {
  const t = await load(env, 'data/tutorial-data.js', 'TUT_CATS', 'TUT_QA'), C = Object.fromEntries(t.TUT_CATS.map(c => [c.id, c.name]));
  return t.TUT_QA.map(q => ({ category: C[q.cat] || q.cat, question: q.q, answer: plain(q.a).slice(0, 1500), url: '/me/help' }));
}
async function updates(env) {
  return (await load(env, 'data/syslog.js', 'SYSLOG')).SYSLOG.map(r => ({ date: day(r.d), title: r.t, text: r.s, url: '/me/help/updates' }));
}
/* 某段期間的全部事項：活動、卡池、虛擬 Live、豆森活動、應援活動 */
async function agenda(env, o) {
  const jp = o.jp, now = o.now, [e, g, l, m, s, b] = await Promise.all([events(env, o), gachas(env, o), lives(env, o), load(env, `data/mysekai-events${sfx(jp)}.js`, 'MS_EVENTS'), load(env, `data/support-events${sfx(jp)}.js`, 'SUPPORT_EVENTS'), base(env, jp)]);
  const row = kind => x => ({ kind, name: x.name, start: x.start, end: x.end, status: x.status, url: x.url });
  return [].concat(e.map(row('活動')), g.map(row('卡池')), l.map(row('虛擬 Live')),
    m.MS_EVENTS.map(x => ({ kind: x.k === 'bday' ? '豆森生日派對' : '豆森百景', name: x.n || (b.ch[x.ch] || '') + '生日派對', start: tw(x.s), end: tw(x.e), status: span2(x.s, x.e, now), url: '/db/mysekai/bdayparty' })),
    s.SUPPORT_EVENTS.map(x => ({ kind: '應援活動', name: '第 ' + x.n + ' 回應援活動', start: tw(x.s), end: tw(x.agg), status: span2(x.s, x.agg, now), url: '/tool/calc' })));
}

const cardSay = r => r.rarity.replace('★', '') + '星 ' + ['', '一', '二', '三', '四'][+r.rarity.slice(1) || 0] + '星 ' + (UNIT_SAY[r.support_unit] || '');
const unitSay = r => [].concat(r.units || r.unit || []).map(u => UNIT_SAY[u] || '').join(' ');
/* 說明與欄位也會給模型看（table:"list"），所以寫短。q：關鍵字比對哪些欄；who：角色欄；
   future：上線日欄位——沒指定要未上線的，就先不列還沒上線的，免得「最新的四星」答成明年才出的卡；sort：沒指定排序時的順序；brief：沒指定 fields 時給哪些欄 */
const TABLES = {
  cards: { rows: cards, about: '卡片：滿等綜合力 power、Lv4 技能、取得類別、上線日', q: ['name', 'char', 'attr', 'rarity', 'supply', 'support_unit', 'skill_name', 'quote'], say: cardSay, who: 'char', future: 'release', sort: '-release', brief: ['id', 'name', 'char', 'rarity', 'attr', 'supply', 'power', 'skill', 'release', 'status', 'url'] },
  songs: { rows: songs, about: '歌曲：各難度等級 lv_* 與音符數 notes_*、BPM、秒數 len、MV、原創 original、演唱角色 singers', q: ['title', 'title_tw', 'aliases', 'composer', 'units', 'singers'], say: unitSay, future: 'published', sort: '-published', brief: ['id', 'title', 'title_tw', 'composer', 'units', 'published', 'status', 'lv_expert', 'lv_master', 'lv_append', 'bpm', 'len', 'url'] },
  events: { rows: events, about: '歷代與未來活動：類型、團體、加成角色 bonus_chars 與屬性、時間、活動卡 cards、WL 章節 chapters', q: ['name', 'type', 'unit', 'attr', 'bonus_chars'], say: unitSay, who: 'bonus_chars', sort: '-start', brief: ['id', 'name', 'type', 'unit', 'attr', 'bonus_chars', 'start', 'end', 'status', 'url'] },
  event_rewards: { rows: rewards, about: '某一期的排名獎勵（where 必填 event_id；可加 rank 查某名次）', q: ['rewards'], sort: 'rank_from' },
  borders: { rows: borders, about: '歷代最終榜線 t1～t100000（WL 每章一列，看 chapter 與 type）', q: ['name', 'chapter', 'type'], sort: '-event_id' },
  gachas: { rows: gachas, about: '卡池：類型、時間、PU 卡 pickup、對應活動', q: ['name', 'type', 'pickup'], sort: '-start', brief: ['id', 'name', 'type', 'start', 'end', 'status', 'pickup', 'event_id', 'url'] },
  tw_pending: { rows: pending, about: '日服有、台服還沒有的歌曲、卡片、活動，與台服上線日', q: ['kind', 'name', 'by'], sort: 'tw_date' },
  agenda: { rows: agenda, about: '某段期間的所有事項：活動、卡池、虛擬 Live、豆森、應援（用 start、end 篩期間；沒篩就只給還沒結束的）', q: ['kind', 'name'], sort: 'start' },
  lives: { rows: lives, about: '虛擬 Live：場次、下一場 next_show、歌單、出演角色', q: ['name', 'type', 'setlist', 'chars'], who: 'chars', sort: '-start' },
  costumes: { rows: costumes, about: '台服 3D 服裝：來源、可穿角色、部位、相關卡', q: ['name', 'from', 'chars', 'parts', 'designer'], who: 'chars', sort: '-date' },
  fixtures: { rows: fixtures, about: '豆森家具：分類、標籤、尺寸、製作素材', q: ['name', 'genre', 'sub', 'tags', 'materials', 'desc'], sort: 'id' },
  exchanges: { rows: exchanges, about: '台服兌換所的每個項目：得到 get、花費 cost、上限、期間', q: ['shop', 'get', 'cost'], sort: '-start' },
  stories: { rows: stories, about: '活動劇情的大綱與各話標題（沒有全文）', q: ['name', 'outline', 'episodes'], sort: '-event_id', brief: ['event_id', 'name', 'status', 'outline', 'episodes', 'url'] },
  wl3: { rows: wl3, about: 'World Link 3 每一章：角色、日服與台服時間、日服終線、限定卡', q: ['event', 'char', 'limited_cards'], sort: 'event_id' },
  tutorials: { rows: tutorials, about: '教學問答：名詞、養成、車隊、衝榜、練習', q: ['question', 'answer', 'category'] },
  updates: { rows: updates, about: '本站更新紀錄', q: ['title', 'text'], sort: '-date' },
};
export const TABLE_NAMES = Object.keys(TABLES);

/* 使用者（模型）給錯參數：訊息直接回給模型看 */
export class Say extends Error {}

const flat = v => (v == null ? '' : Array.isArray(v) ? v.map(flat).join(' ') : typeof v === 'object' ? Object.values(v).map(flat).join(' ') : String(v));
const has = (v, want) => {
  if (Array.isArray(want)) return want.some(w => has(v, w));
  if (want && typeof want === 'object') {
    if (v == null || v === '') return false;
    if (want.min != null && (typeof v === 'number' ? v < +want.min : String(v) < String(want.min))) return false;
    if (want.max != null && (typeof v === 'number' ? v > +want.max : String(v).slice(0, String(want.max).length) > String(want.max))) return false;   // 只給日期時，當天整天都算
    return true;
  }
  if (typeof v === 'number') return v === +want;
  if (typeof v === 'boolean') return v === (want === true || want === 'true');
  if (Array.isArray(v)) return v.some(x => has(x, want));
  return norm(flat(v)).includes(norm(want));
};
function search(rows, T, q) {
  const words = String(q).trim().split(/[\s,，、]+/).filter(Boolean).slice(0, 8), w = words.map(norm).filter(Boolean);
  if (!w.length) return rows;
  /* 「奏」這種單名會出現在卡名與台詞裡：對得上角色名的字只比角色欄 */
  const who = {}, same = (n, x) => norm(n) === x || norm(n).endsWith(x);
  if (T.who) w.forEach(x => { if (rows.some(r => [].concat(r[T.who] || []).some(n => same(n, x)))) who[x] = 1; });
  const hay = rows.map(r => norm(T.q.map(k => flat(r[k])).join(' ') + ' ' + (T.say ? T.say(r) : '')));
  let hit = rows.filter((r, i) => w.every(x => (who[x] ? [].concat(r[T.who] || []).some(n => same(n, x)) : hay[i].includes(x))));
  if (hit.length || !rows[0] || rows[0]._kana === undefined) return hit;
  /* 歌曲：曲名對不到時比羅馬拼音，再不行才比相似度（打錯字） */
  const k = norm(q), rq = /^[a-z0-9]+$/.test(k) ? loose(k) : '';
  if (rq.length > 2) hit = rows.filter(r => r._kana && loose(romaji(r._kana)).includes(rq));
  if (hit.length) return hit;
  return rows.map(r => [Math.max(...[r.title, r.title_tw, ...r.aliases].filter(Boolean).map(n => sim(q, n).s)), r]).filter(x => x[0] >= FUZZ_MIN).sort((x, y) => y[0] - x[0]).slice(0, 5).map(x => x[1]);
}
const cmp = (a, b) => (a == null || a === '' ? 1 : b == null || b === '' ? -1 : typeof a === 'number' && typeof b === 'number' ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);
const pub = r => { const o = {}; Object.keys(r).forEach(k => { if (k[0] !== '_') o[k] = r[k]; }); return o; };

/* 篩選＋排序，回完整的列（含內部欄）；site_files 的卡面也用它 */
async function select(env, table, a) {
  const T = Object.prototype.hasOwnProperty.call(TABLES, table) && TABLES[table];
  if (!T) throw new Say('沒有這張表。可用：' + TABLE_NAMES.join('、'));
  let rows = await T.rows(env, { jp: a.server === 'jp', now: Date.now(), a });
  const cols = [...new Set(rows.slice(0, 400).concat(rows.slice(-50)).flatMap(r => Object.keys(r)))].filter(k => k[0] !== '_'), W = Object.assign({}, a.where);
  if (table === 'event_rewards' && W.rank != null) { const n = +W.rank; rows = rows.filter(r => r.rank_from <= n && n <= r.rank_to); delete W.rank; }
  const need = (k, w) => { if (!cols.includes(k)) throw new Say(`${table} 沒有「${k}」欄（${w}）。可用：${cols.join('、')}`); };
  for (const k of Object.keys(W)) { need(k, 'where'); rows = rows.filter(r => has(r[k], W[k])); }
  let hidden = 0;
  if (table === 'agenda' && !W.start && !W.end && !W.status) rows = rows.filter(r => r.status !== '已結束');
  if (a.q) rows = search(rows, T, a.q);
  if (T.future && a.server !== 'jp' && !['id', 'status', T.future].some(k => k in W)) { const all = rows.length; rows = rows.filter(r => r.status === '已上線' || (a.q && r.status === '日服先行')); hidden = all - rows.length; }
  const sort = a.sort || (a.q && T === TABLES.songs ? '' : T.sort) || '', key = sort.replace(/^-/, '');
  if (key) { need(key, 'sort'); const s = sort[0] === '-' ? -1 : 1, blank = v => v == null || v === ''; rows = rows.slice().sort((x, y) => (blank(x[key]) || blank(y[key]) ? cmp(x[key], y[key]) : s * cmp(x[key], y[key]))); }
  return { rows, cols, T, hidden };
}

export async function siteData(env, a) {
  if (a.table === 'list') return { tables: Object.fromEntries(TABLE_NAMES.map(k => [k, TABLES[k].about])) };
  const { rows, cols, T, hidden } = await select(env, a.table, a), limit = Math.min(MAX_ROWS, Math.max(1, a.limit || 20)), off = Math.max(0, a.offset || 0), link = siteBase(env);
  const want = a.fields && a.fields.length ? a.fields : T.brief || cols, no = want.filter(k => !cols.includes(k));
  if (no.length) throw new Say(`${a.table} 沒有欄位 ${no.join('、')}。可用：${cols.join('、')}`);
  const out = []; let size = 0;
  for (const r of rows.slice(off, off + limit)) {
    const o = {}; want.forEach(k => { const v = r[k]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) o[k] = k === 'url' ? link + v : v; });
    size += JSON.stringify(o).length; if (size > MAX_OUT && out.length) break;
    out.push(o);
  }
  const next = off + out.length < rows.length ? off + out.length : undefined;
  return { table: a.table, server: a.server === 'jp' ? 'jp' : 'tw', total: rows.length, returned: out.length, next_offset: next, unreleased_hidden: hidden ? `另有 ${hidden} 筆台服還沒上線的沒列出；要看就在 where 加 status` : undefined, more_fields: a.fields || want.length === cols.length ? undefined : cols.filter(k => !want.includes(k)), rows: out };
}

/* ---------- 素材與檔案 ----------
   網址一律由這裡從固定主機組出來；模型只能給關鍵字與編號。路徑規則跟 js/app.js（artMeta、cosImg…）相同。 */
const ART = 'https://storage.sekai.best/sekai-jp-assets', ART_TC = 'https://storage.sekai.best/sekai-tc-assets';
const TYPE = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', pdf: 'application/pdf', apk: 'application/vnd.android.package-archive', dmg: 'application/x-apple-diskimage', exe: 'application/vnd.microsoft.portable-executable' };
const fname = p => p.filter(Boolean).join('-').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 100);
const file = (name, url, thumb) => { const ext = /\.(\w+)$/.exec(url)[1]; return { name: name + '.' + ext, type: TYPE[ext], url, thumb: thumb || (/^(png|webp|jpg)$/.test(ext) ? url : undefined) }; };
const own = (rows, a) => rows.filter(r => !a.q || norm(a.q).length === 0 || String(a.q).split(/\s+/).every(w => norm(r.name).includes(norm(w))));
/* 查表的素材：先篩選排序，再把每一列變成一個或多個檔案 */
const from = (table, make, mod) => async (env, a) => (await select(env, table, Object.assign({}, a, { where: Object.assign({}, a.where, a.ids && a.ids.length ? { id: a.ids } : {}) }, mod))).rows.flatMap(r => make(r, a));
const KINDS = {
  card_art: { about: '卡面高清原圖（variant：normal 特訓前、trained 特訓後、cutout 去背、cutout_trained；省略＝特訓前後都給）', get: from('cards', (r, a) => {
    if (!r._art) return [];
    const T = r._r === 3 || r._r === 4 || r._done, dir = ART + '/character/member/' + r._abn, cut = ART + '/character/member_cutout/' + r._abn, th = ART + '/thumbnail/chara/' + r._abn;
    const V = { normal: ['特訓前', dir + '/card_normal.png', '_normal'], trained: ['特訓後', dir + '/card_after_training.png', '_after_training'], cutout: ['去背', cut + '/normal.png', '_normal'], cutout_trained: ['去背特訓後', cut + '/after_training.png', '_after_training'] };
    return (a.variant ? [a.variant] : ['normal', 'trained']).filter(v => (/trained/.test(v) ? T : !r._done)).map(v => file(fname([r.char, r.name, T ? V[v][0] : V[v][0].replace('特訓前', ''), r.id]), V[v][1], th + V[v][2] + '.webp'));
  }) },
  jacket: { about: '歌曲封面', get: from('songs', r => { const A = r.id >= 11000 ? ART_TC : ART; return /^\w+$/.test(r._jkt) ? [file(fname([r.title, '封面']), `${A}/music/jacket/${r._jkt}/${r._jkt}.png`, `${A}/thumbnail/music_jacket/${r._jkt}.webp`)] : []; }) },
  event: { about: '活動標誌與橫幅', get: from('events', r => (r._abn ? [file(fname(['第' + r.id + '期', r.name, '標誌']), `${ART}/event/${r._abn}/logo/logo.webp`), file(fname(['第' + r.id + '期', r.name, '橫幅']), `${ART}/home/banner/${r._abn}/${r._abn}.webp`)] : [])) },
  costume: { about: '服裝縮圖（每個部位與配色一張）', get: from('costumes', r => Object.keys(r._parts).flatMap(p => r._parts[p].map(c => file(fname([r.name, { body: '服裝', head: '頭飾', hair: '髮型' }[p], '配色' + (c[0] + 1)]), `${ART_TC}/thumbnail/costume/${c[1]}.webp`)))) },
  fixture: { about: '豆森家具圖', get: from('fixtures', r => (r._g === 7 || r._g === 8 ? [] : [file(fname([r.name, r.id]), `${ART}/mysekai/thumbnail/fixture/${r._abn}_1.webp`)])) },   // 牆壁與地板的圖在別的目錄、也不是完整的圖
  stamp: { about: '貼圖（用角色名或日文台詞找，例「瑞希」「ありがとう」）', get: async (env, a) => {
    const [s, k, { c }] = await Promise.all([load(env, 'data/sticker-ja.js', 'STICKER_JA'), load(env, 'data/collection-assets.js', 'STAMP_OK'), base(env, false)]), okId = new Set(k.STAMP_OK);
    /* 台詞寫成「瑞希：…」，名字是日文。查角色時比冒號前的名字（日文全名的結尾），其他的字比台詞 */
    const jp = (await base(env, true)).ch, test = String(a.q || '').split(/\s+/).filter(Boolean).map(w => {
      const x = c.CHARAS.find(n => n[1] === w || (w !== '虛擬歌手' && n[1].endsWith(w)) || jp[n[0]].endsWith(w));
      return t => (x && t.split('：')[0].split(/[・＆&、]/).some(n => n && jp[x[0]].endsWith(n))) || norm(t).includes(norm(w));
    });
    return Object.keys(s.STICKER_JA).map(n => ({ id: +n.slice(5), abn: n, t: s.STICKER_JA[n] })).filter(r => okId.has(r.id) && (!a.ids || !a.ids.length || a.ids.includes(r.id)) && test.every(f => f(r.t)))
      .map(r => file(fname(['貼圖', r.t, r.id]), `${ART}/stamp/${r.abn}/${r.abn}.webp`));
  } },
  guide: { about: 'WL3 與豆森生日派對攻略圖', get: async (env, a) => own([1, 2].flatMap(n => [{ name: `WL3 攻略圖 ${n}`, p: `img/wl3/guide-${n}` }, { name: `豆森生日派對攻略圖 ${n}`, p: `img/bdayparty/guide-${n}` }]), a).map(r => file(r.name, `${siteBase(env)}/${r.p}.png`, `${siteBase(env)}/${r.p}-thumb.webp`)) },
  bot_sheet: { about: '菜根機器人指令圖', get: async env => [1, 2, 3, 4, 5, 6, 7, 8].map(n => file(`菜根機器人指令圖 ${n}`, `${siteBase(env)}/bot-img/cmd-${n}.webp`, `${siteBase(env)}/bot-img/cmd-${n}-thumb.webp`)) },
  manual: { about: '使用手冊 PDF：網站、排班、語音、名冊', get: async (env, a) => own([['網站使用手冊', 'site'], ['排班使用手冊', 'sched'], ['語音使用手冊', 'voice'], ['名冊使用手冊', 'roster']].map(x => ({ name: x[0], p: x[1] })), a).map(r => file(r.name, `${siteBase(env)}/manual/${r.p}.pdf`)) },
  app: { about: 'Android、Mac、Windows App 安裝檔', get: async (env, a) => own([['SEKAI 資源中心 Android App 安卓', 'sekai-center.apk'], ['SEKAI 資源中心 Mac App', 'SEKAI-Center-mac.dmg'], ['SEKAI 資源中心 Windows App', 'SEKAI-Center-windows-setup.exe']].map(x => ({ name: x[0], p: x[1] })), a).map(r => file(r.name.replace(/ App.*/, ''), `${siteBase(env)}/download/${r.p}`)) },
};
export const KIND_NAMES = Object.keys(KINDS);
const HOSTS = new Set(['storage.sekai.best', 'project-sekai-center.com']);

export async function siteFiles(env, a) {
  const K = Object.prototype.hasOwnProperty.call(KINDS, a.kind) && KINDS[a.kind];
  if (!K) throw new Say('沒有這種素材。可用：' + KIND_NAMES.map(k => k + '＝' + KINDS[k].about).join('；'));
  /* 名稱與素材代號來自資料檔：組好之後再確認一次主機，代號被改成怪東西也連不到別的地方 */
  const all = (await K.get(env, a)).filter(f => [f.url, f.thumb].every(u => { try { return !u || (new URL(u).protocol === 'https:' && HOSTS.has(new URL(u).hostname)); } catch (e) { return false; } }));
  const off = Math.max(0, a.offset || 0), files = all.slice(off, off + Math.min(MAX_LINKS, Math.max(1, a.limit || 12)));
  return { total: all.length, next_offset: off + files.length < all.length ? off + files.length : undefined, files };
}

/* ---------- 詞彙 ----------
   玩家說的俗稱 → 站上資料裡的正式名稱。有任何一種對得上就不必上網。 */
export async function siteTerm(env, term) {
  const k = norm(term), out = [], add = (what, name, id, sure) => { if (out.length < 8 && !out.some(x => x.what === what && x.name === name)) out.push({ what, name, ...(id ? { id } : {}), sure }); };
  if (!k) return out;
  const got = await Promise.allSettled([load(env, 'data/aliases.js', 'ALIASES'), songs(env, { now: Date.now() }), base(env, false), load(env, 'js/gloss.js', 'TERMS'), events(env, { now: Date.now() })]);
  if (got.every(r => r.status === 'rejected')) throw new Error('site data');
  const [al, so, ba, gl, ev] = got.map(r => r.value), part = k.length >= (/^[\x20-\x7e]+$/.test(k) ? 3 : 2);
  if (ba) ba.c.CHARAS.forEach(c => { if (norm(c[1]) === k || (part && norm(c[1]).includes(k)) || (k.length === 1 && norm(c[1]).endsWith(k))) add('角色', c[1], c[0], '高'); });
  Object.keys(UNIT_SAY).forEach(u => { if (norm(u) === k || UNIT_SAY[u].split(' ').some(x => norm(x) === k)) add('團體', u, 0, '高'); });
  if (gl) gl.TERMS.forEach(t => { try { if (new RegExp('^(?:' + t[0] + ')$', 'i').test(String(term).trim())) add('名詞：' + t[3], t[1], 0, '高'); } catch (e) {} });
  if (al) al.ALIASES.forEach(a => { if ([a[0], a[0].split(/[（(]/)[0], ...String(a[3] || '').split('|')].some(x => norm(x) === k)) add('站上功能或名詞', a[0] + (a[2] ? '（' + a[2] + '）' : ''), 0, '高'); });
  if (so) {
    const names = r => [r.title, r.title_tw, ...r.aliases].filter(Boolean).map(norm), rk = /^[a-z0-9]+$/.test(k) ? loose(k) : '';
    so.forEach(r => { if (names(r).includes(k)) add('歌曲', r.title, r.id, '高'); });
    if (part) so.forEach(r => { if (names(r).some(n => n.includes(k)) || (rk.length > 3 && r._kana && loose(romaji(r._kana)).includes(rk))) add('歌曲', r.title, r.id, '中'); });
  }
  if (ev && part) ev.forEach(r => { if (norm(r.name).includes(k)) add('活動', r.name, r.id, norm(r.name) === k ? '高' : '中'); });
  if (!out.length && part) {
    const [c, t] = await Promise.all([cards(env, { now: Date.now() }).catch(() => []), tutorials(env).catch(() => [])]);
    c.forEach(r => { if (norm(r.name).includes(k)) add('卡片', `${r.rarity}[${r.name}] ${r.char}`, r.id, norm(r.name) === k ? '高' : '中'); });
    t.forEach(r => { if (norm(r.question).includes(k)) add('教學', r.question, 0, '中'); });
  }
  return out;
}

/* ---------- 白話 → 查表出圖（「/」指令，不經過 AI） ----------
   text 裡有哪張表的關鍵字、哪些條件（難度等級、月份、期數、排序、張數）；剩下的字當關鍵字比對。
   對不到任何一筆就回空陣列，由呼叫端交給 AI。回 [spec 的材料]，一次最多 4 張。 */
const PIC_COLS = {
  cards: ['卡片', r => (r._art === false ? '' : 'thumbnail/chara/' + r._abn + (r._r === 3 || r._r === 4 || r._done ? '_after_training' : '_normal') + '.webp'), r => r.char, r => r.rarity + ' ' + num(r.power)],
  songs: ['歌曲', r => 'thumbnail/music_jacket/' + r._jkt + '.webp', r => r.title, r => ['lv_master', 'lv_append'].map((k, i) => (r[k] ? 'MA'[i] + r[k] : '')).filter(Boolean).join(' ')],
  costumes: ['服裝', r => { const p = r._parts && (r._parts.body || r._parts.head || r._parts.hair); return p && p[0] ? 'thumbnail/costume/' + p[0][1] + '.webp' : ''; }, r => r.name, r => r.from],
  fixtures: ['豆森家具', r => (r._g === 7 || r._g === 8 ? '' : 'mysekai/thumbnail/fixture/' + r._abn + '_1.webp'), r => r.name, r => r.genre],
};
const num = v => (v == null ? '—' : v >= 1e8 ? (v / 1e8).toFixed(2) + '億' : v >= 1e6 ? Math.round(v / 1e4) + '萬' : v.toLocaleString('en-US')), short = v => String(v || '').replace(/^20\d\d-/, '').replace(/ 00:00$/, '').replace(/^0/, '').replace('-0', '/').replace('-', '/'), list = v => [].concat(v || []).join('、');
const COLS = {
  cards: [['卡片', r => r.name], ['角色', r => r.char], ['屬性', r => r.attr.replace(/（.*/, '')], ['綜合力', r => num(r.power)], ['取得', r => r.supply.replace(/（.*/, '')], ['上線', r => r.release.slice(0, 10)]],
  songs: [['歌曲', r => r.title], ['作曲', r => r.composer], ['EX', r => String(r.lv_expert || '—')], ['MA', r => String(r.lv_master || '—')], ['AP', r => String(r.lv_append || '—')], ['BPM', r => String(r.bpm || '—')], ['秒', r => String(r.len ? Math.round(r.len) : '—')]],
  events: [['期', r => '#' + r.id], ['活動', r => r.name || '（預測）'], ['型態', r => r.type], ['屬性', r => (r.attr || '—').replace(/（.*/, '')], ['開始', r => r.start.slice(0, 10)], ['狀態', r => r.status]],
  borders: [['期', r => '#' + r.event_id], ['活動', r => r.name], ['T100', r => num(r.t100)], ['T500', r => num(r.t500)], ['T1000', r => num(r.t1000)], ['T5000', r => num(r.t5000)]],
  gachas: [['卡池', r => r.name], ['類型', r => r.type], ['期間', r => short(r.start) + '～' + short(r.end)], ['狀態', r => r.status]],
  tw_pending: [['項目', r => r.name], ['類別', r => r.kind], ['日服', r => r.jp_date.slice(0, 10)], ['台服', r => String(r.tw_date || '—').slice(0, 10)]],
  agenda: [['事項', r => r.name], ['類別', r => r.kind], ['期間', r => short(r.start) + '～' + short(r.end)], ['狀態', r => r.status]],
  lives: [['虛擬 Live', r => r.name], ['開始', r => r.start.slice(0, 10)], ['場次', r => String(r.shows || '—')], ['出演', r => list(r.chars)]],
  costumes: [['服裝', r => r.name], ['來源', r => r.from], ['部位', r => list(r.parts)], ['上線', r => String(r.date || '').slice(0, 10)]],
  fixtures: [['家具', r => r.name], ['分類', r => r.genre + (r.sub ? '・' + r.sub : '')], ['製作素材', r => list(r.materials)]],
  exchanges: [['得到', r => r.get], ['花費', r => r.cost], ['上限', r => String(r.limit || '不限')], ['兌換所', r => r.shop]],
  stories: [['期', r => '#' + r.event_id], ['活動劇情', r => r.name], ['狀態', r => r.status]],
  wl3: [['活動', r => r.event], ['章', r => String(r.chapter)], ['角色', r => r.char], ['台服開始', r => String(r.tw_start || '—').slice(0, 10)], ['日服 T100', r => num(r.jp_t100)], ['日服 T1000', r => num(r.jp_t1000)]],
  event_rewards: [['名次', r => (r.rank_from === r.rank_to ? 'T' + r.rank_from : 'T' + r.rank_from + '～' + r.rank_to)], ['獎勵', r => list(r.rewards)]],
};
const TITLES = { events: '活動', borders: '歷屆榜線', gachas: '卡池', tw_pending: '台服尚未實裝', agenda: '行程', lives: '虛擬 Live', exchanges: '兌換所', stories: '活動劇情', wl3: 'World Link 3', event_rewards: '排名獎勵', tutorials: '教學', updates: '更新紀錄' };
const WORDS = [['tw_pending', /未實裝|還沒實裝|日服先行|台服沒有/], ['wl3', /wl3|world ?link ?3/i], ['event_rewards', /排名獎勵|獎勵/], ['borders', /歷屆榜線|榜線/], ['gachas', /卡池|招募|轉蛋/], ['lives', /虛擬 ?live|演唱會|虛擬演唱會/i], ['costumes', /服裝|衣服|髮型|頭飾/], ['fixtures', /家具|傢俱/], ['exchanges', /兌換所?|交換所?/], ['stories', /劇情/], ['updates', /更新紀錄|網站更新/], ['stamp', /貼圖|表情/], ['tutorials', /教學|攻略|新手/], ['agenda', /行程|日程|行事曆|有什麼活動|有哪些活動/], ['cards', /卡片|卡面|卡牌|卡/], ['songs', /歌曲|歌單|歌|曲子|樂曲|譜面|曲/], ['events', /活動/]];
const DAY = { cards: 'release', songs: 'published', events: 'start', gachas: 'start', agenda: 'start', lives: 'start', costumes: 'date', tw_pending: 'tw_date' }, ZH = '零一二三四五六七八九十';
export async function tableSpecs(env, text, jp) {
  let s = ' ' + String(text || '').normalize('NFKC').replace(/^\s*\/\s*/, '').replace(/日服|台服|臺服/g, ' ').trim() + ' '; const where = {}, tags = [], now = new Date(Date.now() + TZ); let sort = '', want = 0, span = null, table = '';
  const take = (re, f) => { const m = re.exec(s); if (m) { s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); f(m); } return !!m; };
  for (const [k, re] of WORDS) if (take(re, () => { table = k; })) break;
  take(/第?\s*(\d{1,3})\s*期|#(\d{1,3})/, m => { const n = +(m[1] || m[2]); where[/^(borders|event_rewards|stories|wl3)$/.test(table) ? 'event_id' : 'id'] = n; if (!table) table = 'events'; tags.push('第 ' + n + ' 期'); });
  take(/(easy|normal|hard|expert|master|append|紅譜|紫譜|彩譜|ex|ma|ap)?\s*(\d{1,2})\s*(?:級|等)/i, m => { const d = { 紅譜: 'expert', ex: 'expert', 紫譜: 'master', ma: 'master', 彩譜: 'append', ap: 'append' }[String(m[1] || '').toLowerCase()] || String(m[1] || 'master').toLowerCase(); where['lv_' + d] = +m[2]; if (!table) table = 'songs'; tags.push(d.toUpperCase() + ' ' + m[2]); });
  take(/(?:(20\d\d)\s*年)?\s*(\d{1,2}|十[一二]?|[一二三四五六七八九])\s*月(?:份)?(?:\s*(\d{1,2})\s*日)?/, m => { const mo = /\d/.test(m[2]) ? +m[2] : m[2][0] === '十' ? 10 + (m[2][1] ? ZH.indexOf(m[2][1]) : 0) : ZH.indexOf(m[2]); if (mo < 1 || mo > 12) return; const y = m[1] ? +m[1] : now.getUTCFullYear() + (mo < now.getUTCMonth() + 1 - 6 ? 1 : 0), a = y + '-' + String(mo).padStart(2, '0'); span = m[3] ? [a + '-' + m[3].padStart(2, '0'), a + '-' + m[3].padStart(2, '0')] : [a + '-01', a + '-31']; tags.push(y + ' 年 ' + mo + ' 月' + (m[3] ? m[3] + ' 日' : '')); if (!table) table = 'agenda'; });
  if (!span) take(/今天|明天|本週|這週|下週|今年|明年/, m => { const d = n => new Date(now.getTime() + n * 864e5).toISOString().slice(0, 10), y = now.getUTCFullYear(), w = (now.getUTCDay() + 6) % 7; span = { 今天: [d(0), d(0)], 明天: [d(1), d(1)], 本週: [d(-w), d(6 - w)], 這週: [d(-w), d(6 - w)], 下週: [d(7 - w), d(13 - w)], 今年: [y + '-01-01', y + '-12-31'], 明年: [y + 1 + '-01-01', y + 1 + '-12-31'] }[m[0]]; tags.push(m[0]); if (!table) table = 'agenda'; });
  [[/綜合力(?:最高|排行|由高到低)|最強/, '-power', 'cards'], [/音符(?:最多|排行)|note ?最多/i, '-notes_master', 'songs'], [/bpm ?(?:最高|最快|排行)|最快/i, '-bpm', 'songs'], [/bpm ?最低|最慢/i, 'bpm', 'songs'], [/最長/, '-len', 'songs'], [/最短/, 'len', 'songs'], [/最難/, '-lv_master', 'songs'], [/最簡單/, 'lv_master', 'songs']].some(x => (!table || table === x[2]) && take(x[0], m => { sort = x[1]; table = x[2]; tags.push(m[0]); }));
  take(/最新|最近/, () => { tags.push('最新'); }); if (take(/最舊|最早|最老/, () => { tags.push('最早'); }) && DAY[table]) sort = DAY[table];
  take(/前\s*(\d{1,3})|(\d{1,3})\s*(?:張|首|個|筆|件)/, m => { want = Math.min(60, +(m[1] || m[2])); });
  s = s.replace(/([一二三四1-4])\s*星(?:卡)?/g, (_, n) => ' ' + (ZH.indexOf(n) > 0 ? ZH.indexOf(n) : n) + '星 ').replace(/[的和跟與及有]|幫我|請|給我|我要|我想|想看|看看|看|列出|顯示|畫成?|所有|全部|哪些|哪幾|什麼|清單|列表|一覽|圖片|圖表|圖|表|目前|現在|一下|嗎|呢|[?？!！，,。、]/g, ' ');
  s = s.replace(/([粉藍綠橘紫])(?:色|屬性?)/g, ' $1 ');
  const q = s.split(/\s+/).filter(Boolean).join(' '), test = async t => {
    if (t === 'stamp') { const r = await KINDS.stamp.get(env, { q }); return { rows: r }; }
    const w = Object.assign({}, where); if (span && DAY[t]) w[DAY[t]] = { min: span[0], max: span[1] };
    if (t === 'event_rewards' && w.event_id == null) return { rows: [] };
    try { const r = await select(env, t, { q, where: w, sort: sort || undefined, server: jp ? 'jp' : 'tw' }); if (t === 'songs' && q && r.rows.length && r.rows.length <= 5) { const k = norm(q.split(' ')[0]); if (!r.rows.some(x => [x.title, x.title_tw, x._kana, ...(x.aliases || [])].some(n => norm(n || '').includes(k))) && !r.rows.some(x => norm([x.composer, list(x.units), list(x.singers)].join(' ')).includes(k))) return { rows: [] }; } return r; } catch (e) { return { rows: [] }; }
  };
  const go = table ? [table] : q && q.length <= 30 ? ['cards', 'songs', 'events', 'costumes', 'gachas', 'fixtures', 'lives', 'exchanges', 'tutorials'] : [], out = [];
  if (table && !q && !tags.length && !want && !/^(gachas|events|agenda|lives|songs|cards|tw_pending|wl3|borders|updates|costumes|fixtures)$/.test(table)) return [];
  for (const t of go) { if (out.length >= 4) break; const r = await test(t); if (!r.rows.length) continue; const o = shape(t, r.rows, [q, ...tags].filter(Boolean).join('・'), want); if (o) out.push(o); }
  return out;
}
function shape(t, rows, what, want) {
  const total = rows.length, P = PIC_COLS[t];
  if (t === 'stamp') { const l = rows.slice(0, want || 36); return { title: '貼圖', sub: (what ? what + '・' : '') + '共 ' + total + ' 張' + (total > l.length ? '，列出 ' + l.length + ' 張' : ''), blocks: [{ t: 'pics', n: 6, v: l.map(r => { const m = /stamp\/[\w/]+\.webp$/.exec(r.url), x = r.name.replace(/^貼圖-|-\d+\.webp$/g, ''); return [m ? m[0] : '', x, '']; }) }] }; }
  if (t === 'tutorials' || t === 'updates') { const l = rows.slice(0, Math.min(8, want || 6)); return { title: TITLES[t], sub: (what ? what + '・' : '') + '共 ' + total + ' 則', blocks: [{ t: 'steps', v: l.map(r => (t === 'updates' ? [r.date + ' ' + r.title, r.text] : [r.question, String(r.answer).replace(/\n+/g, ' ').slice(0, 240)])) }] }; }
  const C = COLS[t]; if (!C) return null; const blocks = [], n = want || (P ? 24 : 30);
  if (P) blocks.push({ t: 'pics', n: rows.length > 12 ? 6 : 0, v: rows.slice(0, n).map(r => [P[1](r) || '', P[2](r) || '', P[3](r) || '']) });
  const l = rows.slice(0, P ? Math.min(n, 14) : n); blocks.push({ t: 'table', head: C.map(c => c[0]), al: C.map((c, i) => (i && /^(綜合力|T\d+|日服 T\d+|EX|MA|AP|BPM|秒|上限|場次)$/.test(c[0]) ? 'r' : 'l')).join(''), rows: l.map(r => C.map(c => String(c[1](r) || '—').slice(0, 60))) });
  if (blocks[0].n === 0) delete blocks[0].n;
  return { title: P ? P[0] : TITLES[t], sub: (what ? what + '・' : '') + '共 ' + total + ' 筆' + (total > n ? '，列出前 ' + n + ' 筆' : ''), blocks };
}
/* make_chart 的圖片格：編號 → [圖片路徑, 名稱, 副標] */
export async function picMaker(env, jp) {
  const [c, s, b] = await Promise.all([select(env, 'cards', { server: jp ? 'jp' : 'tw', where: { status: ['已上線', '未上線'] } }), select(env, 'songs', { server: 'jp', where: { status: ['已上線', '未上線'] } }), base(env, false)]), C = new Map(c.rows.map(r => [r.id, r])), S = new Map(s.rows.map(r => [r.id, r]));
  return (k, id) => { if (k === 'char') return b.ch[id] ? ['/img/gx/sd_' + id + '.webp', b.ch[id], ''] : null; const t = k === 'song' ? 'songs' : 'cards', r = (k === 'song' ? S : C).get(id), P = PIC_COLS[t]; return r ? [P[1](r), P[2](r), P[3](r)] : null; };
}
