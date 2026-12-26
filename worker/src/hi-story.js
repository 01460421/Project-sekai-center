/* PRO SEK"AI" 的 read_story：找台服劇情目錄、讀一話的台詞（壓成短摘錄）。

   對外介面：
   - STORY_TOOL：工具定義，格式同 js/hitools.js 的 HI_TOOLS。
   - readStory(env, input)：回可以直接 JSON.stringify 給模型的物件。參數不對或讀不到丟 Say（訊息給模型看），站上目錄讀不到丟一般錯誤。
   - _resetStory()：測試用，清快取。

   用法：沒給 ref＝找目錄，回傳每筆的 ref；給 ref＝讀。ref 是「種類:編號:第幾話」，如 event:188:3、card:1174:1、unit:vbs:5、self:11、talk:2900。
   模型只能給 ref，劇本網址由程式從目錄組出；路徑再過一次 story.js 的 STORY_PATH，主機只有 HOSTS 兩台，不跟轉址。

   來源順序同 js/app.js 的 stUrls（劇情閱讀器）：台服劇本 storage.pjsk.moe → 台服舊桶 → 日服原文。
   台服桶裡也可能放著還沒翻譯的日文，所以語言看內文判斷，不看來源。

   劇透：台服還沒開放的（日服先行、活動未開始、卡片未上線、解鎖條件是未開放活動的對話、還沒到的愚人節）
   一律只回名稱，不回大綱、話名與台詞；使用者同意後帶 spoiler_ok 才給。規則同 js/pg-db.js 的 stFutEv／stFutTalk。

   快取都在記憶體：目錄一小時（整理過才留，不留原始檔），劇本六小時、最多 40 話；另外靠 Cloudflare 的邊緣快取。 */
import { readConst, Say } from './hi-data.js';
import { STORY_PATH } from './story.js';
import { CHARS } from './hi-chars.js';
import { norm } from '../../js/songsearch.js';

const HOUR = 3600e3, DAY = 24 * HOUR, TZ = 8 * HOUR;
const HOSTS = ['storage.pjsk.moe', 'storage.sekai.best'];
const MAX_TEXT = 2600;             // 一次最多回幾個字的台詞；一話大多 1000～3000 字
const MAX_OUTLINE = 160, MAX_FOUND = 10, WITH_EPS = 2;   // 前幾筆才列出話名，其餘只給話數
const MAX_FILE = 1.5e6, MAX_SCRIPTS = 40, TIMEOUT = 8e3;
const JP = -1;                     // at 的特別值：只有日服有
const KIND = { event: '活動劇情', unit: '主線劇情', card: '卡片劇情', talk: '區域對話', self: '個人劇情', special: '特別劇情' };
const UNIT = { light_sound: ['ln', 'Leo/need', '雷歐'], idol: ['mmj', 'MORE MORE JUMP！', 'モモジャン 桃跳'], street: ['vbs', 'Vivid BAD SQUAD', 'ビビバス'], theme_park: ['wxs', 'Wonderlands×Showtime', 'ws ワンダショ 奇幻'],
  school_refusal: ['n25', '25點，Nightcord見。', '25時 niigo ニーゴ'], piapro: ['vs', '虛擬歌手', 'virtual singer'] };

export const STORY_TOOL = {
  name: 'read_story', where: 'worker', pages: ['story'],
  description: '查遊戲劇情與台詞：活動、主線、卡片、個人、特別劇情與區域對話。聊自己的經歷、和別人的關係、某段劇情之前先用這支。不給 ref＝找目錄（關鍵字、角色），結果的 ref 再拿來讀那一話的台詞。只問劇情大綱時，找目錄就有，不必讀台詞。標示未開放的要先問使用者能不能劇透。',
  input_schema: {
    type: 'object', additionalProperties: false,
    properties: {
      q: { type: 'string', description: '關鍵字：活動名、卡名、話名、大綱用詞，空白分開要全部符合。省略＝最新的在前' },
      char: { type: 'string', description: '只看有這位角色的，代稱或中文名，如 akito；多位用空白分開' },
      kind: { type: 'string', enum: Object.keys(KIND), description: 'event 活動、unit 主線、card 卡片、talk 區域對話、self 個人、special 特別；省略＝talk 以外都找' },
      ref: { type: 'string', description: '要讀的那一話，用目錄給的，如 event:188:3；只給 event:188 會列出全部話名' },
      find: { type: 'string', description: '搭配 ref：只要含這個詞或這位說話者的台詞與前後一句' },
      from: { type: 'integer', description: '搭配 ref：從第幾句開始，接著讀用 next_from' },
      spoiler_ok: { type: 'boolean', description: '使用者已經同意看台服還沒開放的劇情才給 true' },
    },
  },
};

/* ---------- 目錄 ---------- */
let idx = null, idxP = null;
const scripts = new Map();   // 路徑 → { at, ttl, v }
export function _resetStory() { idx = null; idxP = null; scripts.clear(); }

const siteBase = env => String(env.SITE_BASE || 'https://project-sekai-center.com').replace(/\/+$/, '');
async function constants(env, file, ...names) {
  const r = await fetch(siteBase(env) + '/data/' + file, { headers: { 'user-agent': 'project-sekai-center/1.0 hi' }, signal: AbortSignal.timeout(15e3), cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('site ' + r.status);
  const src = await r.text();
  return names.map(n => readConst(src, n));
}
const ALL = Object.keys(CHARS).map(k => CHARS[k]), byId = {};
ALL.forEach(c => { byId[c.id] = c; });
const shorts = ids => ids.map(i => byId[i] && byId[i].short).filter(Boolean);
const epNo = (label, i) => { const m = /\d+/.exec(label); return m ? +m[0] : i ? i + 1 : 0; };   // 主線：序幕是 0，第 N 章是 N

/* 一筆＝一個活動、一章主線、一張卡…：{ ref, kind, name, out, ids:[角色], at:開放時間(ms；0＝已開放), eps:[[第幾話, 話名, scenarioId, 路徑…]], key } */
async function build(env) {
  const S = ['ST_EVENTS', 'ST_UNITS', 'ST_CARDS', 'ST_AREAS', 'ST_TALKS', 'ST_SPECIAL', 'ST_SELF', 'ST_TALK_COND'];
  const read = async f => { const v = await constants(env, f, ...S); return { events: v[0], units: v[1], cards: v[2], areas: v[3], talks: v[4], special: v[5], self: v[6], cond: v[7] }; };
  const [tw, jp, info, cardTw, cardJp, extra] = await Promise.all([read('stories-index.js'), read('stories-index-jp.js'), constants(env, 'event-info.js', 'EVENT_INFO'),
    constants(env, 'cards-index.js', 'CARDS'), constants(env, 'cards-index-jp.js', 'CARDS'), constants(env, 'cards-extra.js', 'CARD_EXTRA')]);
  const now = Date.now(), out = [], ev = {};
  let last = 0;
  info[0].ev.forEach(r => {
    ev[r[0]] = { at: r[5], ids: (r[12] || []).map(x => x[0]).concat((r[13] || []).map(c => c[1])).filter((x, i, a) => x <= 26 && a.indexOf(x) === i) };
    if (r[5] <= now && r[0] > last) last = r[0];
  });
  const evAt = id => (ev[id] ? ev[id].at : id > last ? Infinity : 0);
  /* 台服與日服併在一起：台服有的用台服，其餘標成日服先行 */
  const both = (a, b, key, make) => { const seen = new Set(a.map(key)); a.forEach(x => make(x, false)); b.forEach(x => { if (!seen.has(key(x))) make(x, true); }); };
  const add = g => { g.key = norm([g.name, g.more || '', ...g.eps.map(e => e[1])].join(' ')); g.text = norm(g.out || ''); delete g.more; out.push(g); };

  both(tw.events, jp.events, x => x[0], (e, j) => add({ ref: 'event:' + e[0], kind: 'event', name: e[1], out: e[3], ids: (ev[e[0]] || { ids: [] }).ids, at: j ? JP : evAt(e[0]),
    eps: e[4].map(x => [x[0], x[1], x[2], `event_story/${e[2]}/scenario/${x[2]}`]) }));
  const chapters = d => d.units.flatMap(u => u[1].map(c => ({ u: u[0], c })));
  both(chapters(tw), chapters(jp), x => x.u + x.c[0], ({ u, c }, j) => {
    const U = UNIT[u] || [u, u, ''], n = c[0] > 1 ? '第' + c[0] + '部' : '';
    add({ ref: 'unit:' + U[0] + (c[0] > 1 ? '-' + c[0] : ''), kind: 'unit', name: U[1] + ' 主線劇情' + n, more: U[0] + ' ' + U[2], out: '', ids: ALL.filter(x => x.team === U[0]).map(x => x.id), at: j ? JP : 0,
      eps: c[3].map((x, i) => [epNo(x[0], i), x[1], x[2], `scenario/unitstory/${c[1]}/${x[2]}`]) });
  });
  const card = {}, rel = extra[0];
  cardJp[0].concat(cardTw[0]).forEach(r => { card[r[0]] = r; });   // 台服的蓋過日服的
  both(Object.keys(tw.cards).map(k => [k, tw.cards[k]]), Object.keys(jp.cards).map(k => [k, jp.cards[k]]), x => x[0], ([id, eps], j) => {
    const r = card[id]; if (!r) return;
    add({ ref: 'card:' + id, kind: 'card', name: `${r[2] === 9 ? '生日' : '★' + r[2]}[${r[7]}] ${byId[r[1]] ? byId[r[1]].name : ''}`, out: '', ids: [r[1]], at: j ? JP : rel[id] ? rel[id][1] * 1000 : Infinity,
      eps: eps.map((x, i) => [i + 1, x[0] || (x[2] === 's' ? '後篇' : '前篇'), x[1], `character/member/${r[8]}/${x[1]}`]) });
  });
  const april = s => { const m = /aprilfool_?(20\d\d)/.exec(s || ''); return m ? Date.UTC(+m[1] + 1, 2, 31, 16) : 0; };   // 愚人節：劇本名是日服年份，台服隔年 4/1 開
  both(tw.special, jp.special, x => x[0], (x, j) => add({ ref: 'special:' + x[0], kind: 'special', name: x[1] || x[3][0][1], out: '', ids: [], at: j ? JP : april(x[3][0][2]),
    eps: x[3].map(e => [e[0], e[1], e[2], `scenario/special/${e[3]}/${e[2]}`]) }));
  both(Object.keys(tw.self).map(k => [k, tw.self[k]]), Object.keys(jp.self).map(k => [k, jp.self[k]]), x => x[0], ([id, sid], j) => {
    if (byId[id]) add({ ref: 'self:' + id, kind: 'self', name: byId[id].name + ' 個人劇情', more: '自我介紹', out: '', ids: [+id], at: j ? JP : 0, eps: [[1, '自我介紹', sid, 'scenario/profile/' + sid]] });
  });
  const area = {}; jp.areas.concat(tw.areas).forEach(a => { area[a[0]] = a[1]; });
  both(tw.talks, jp.talks, x => x[0], (t, j) => {
    const c = +t[5], ids = t[2].filter(x => x <= 26), dir = 'scenario/actionset/group' + Math.floor(t[0] / 100) + '/';   // 26 以後是各團版的虛擬歌手與路人，目錄裡認不出來
    add({ ref: 'talk:' + t[0], kind: 'talk', name: (area[t[1]] || '區域') + ' 對話 #' + t[0], more: tw.cond[c] || jp.cond[c] || '', out: '', ids, at: j ? JP : april(t[4]) || (c >= 100000 && c < 200000 ? evAt(Math.floor((c - 100000) / 100) + 1) : 0),
      cond: tw.cond[c] || '', eps: [[1, '', t[3] || t[4], ...[t[3], t[4]].filter((x, i, a) => x && a.indexOf(x) === i).map(x => dir + x)]] });
  });
  return { at: Date.now(), list: out, map: new Map(out.map(g => [g.ref, g])) };
}
async function index(env) {
  if (idx && Date.now() - idx.at < HOUR) return idx;
  if (!idxP) idxP = build(env).then(v => { idx = v; return v; }).finally(() => { idxP = null; });
  try { return await idxP; } catch (e) { if (idx) return idx; throw e; }   // 舊的還能用就先用
}

/* ---------- 找 ---------- */
const locked = g => g.at === JP || g.at > Date.now();
const day = ms => new Date(ms + TZ).toISOString().slice(0, 10);
const statusOf = g => (g.at === JP ? '台服未開放（日服先行）' : g.at > Date.now() ? '台服未開放' + (Number.isFinite(g.at) ? '，預定 ' + day(g.at) : '') : '已開放');
const charBy = w => { const k = norm(w); return ALL.find(c => k && (c.key === k || norm(c.name) === k || norm(c.short) === k)); };

function brief(g, eps, spoil) {
  const o = { ref: g.ref, kind: KIND[g.kind], name: g.name, status: statusOf(g) };
  if (g.at > 0 && !locked(g)) o.date = day(g.at);
  if (locked(g) && !spoil) return o;
  if (g.ids.length && g.kind !== 'card' && g.kind !== 'self') o.chars = shorts(g.ids).join('、');
  if (g.out) o.outline = g.out.replace(/\s+/g, ' ').slice(0, MAX_OUTLINE);
  if (g.cond) o.unlock = g.cond;
  if (eps && g.eps.length > 1) o.episodes = g.eps.map(e => `${e[0]} ${e[1]}`); else o.episode_count = g.eps.length;
  return o;
}
function find(ix, a) {
  const names = String(a.char || '').split(/[\s、,，]+/).filter(Boolean), who = names.map(charBy), bad = names.filter((_, i) => !who[i]);
  if (bad.length) throw new Say('沒有這位角色：' + bad.join('、').slice(0, 40) + '。用代稱或中文名，如 akito、東雲彰人');
  const words = [];
  String(a.q || '').split(/\s+/).filter(Boolean).forEach(w => { const c = charBy(w); if (c) who.push(c); else if (norm(w)) words.push(norm(w)); });   // 關鍵字裡的角色名當成角色條件：「司」「連」拿去比文字會中一堆
  const has = (g, c) => g.ids.includes(c.id) || (c.short.length > 1 && g.text.includes(norm(c.short)));
  const look = kinds => ix.list.map((g, i) => {
    if (!kinds.includes(g.kind) || !who.every(c => has(g, c))) return null;
    let s = 0;
    for (const w of words) { const n = norm(g.name).includes(w) ? 4 : g.key.includes(w) ? 2 : g.text.includes(w) && (!locked(g) || a.spoiler_ok) ? 1 : 0; if (!n) return null; s += n; }
    return { g, s, i };
  }).filter(Boolean);
  let hits = look(a.kind ? [a.kind] : ['event', 'unit', 'card', 'self', 'special']);
  if (!hits.length && !a.kind) hits = look(['talk']);
  const num = g => +g.ref.replace(/\D/g, '') || 0;
  hits.sort((x, y) => y.s - x.s || locked(x.g) - locked(y.g) || (a.kind || words.length ? 0 : (y.g.kind === 'event') - (x.g.kind === 'event')) || (x.g.kind === y.g.kind ? num(y.g) - num(x.g) : x.i - y.i));
  const show = hits.slice(0, MAX_FOUND);
  return { total: hits.length, found: show.map(({ g }, i) => brief(g, i < WITH_EPS, a.spoiler_ok)),
    note: !hits.length ? '目錄裡找不到。換關鍵字再找，或直接說記不清楚，不要編造' : show.some(x => locked(x.g)) ? NOTE_LOCK : hits.length > show.length ? '只列前 ' + show.length + ' 筆，加關鍵字或角色縮小範圍' : undefined };
}
const NOTE_LOCK = '未開放的只能說名稱；要談內容先問使用者能不能劇透，同意後帶 spoiler_ok';

/* ---------- 讀 ---------- */
const flat = s => String(s == null ? '' : s).replace(/\s*[\r\n]+\s*/g, '').replace(/\s+/g, ' ').trim();
const spoken = s => /[^\s….。、，！!？?―ー〜～—-]/.test(s);   // 只有刪節號或標點的句子不佔字數
/* 劇本 → [[說話者（字幕是空字串）, 內容]]：照 Snippets 的順序，只留對話與字幕；同一人連續講的併成一句 */
export function condense(d) {
  const out = [], T = d.TalkData || [], E = d.SpecialEffectData || [];
  (d.Snippets || []).forEach(s => {
    const x = s.Action === 1 ? T[s.ReferenceIndex] : s.Action === 6 ? E[s.ReferenceIndex] : null; if (!x) return;
    if (s.Action === 6) { if ([8, 18, 24, 38].includes(x.EffectType) && flat(x.StringVal)) out.push(['', flat(x.StringVal)]); return; }
    const who = flat(x.WindowDisplayName) || '？？？', t = flat(x.Body), p = out[out.length - 1];
    if (!spoken(t)) return;
    if (p && p[0] === who && p[1].length + t.length <= 120) p[1] += t; else out.push([who, t]);
  });
  return out;
}
/* 收到上限就停，不先整包讀進記憶體 */
async function text(r) {
  if (+r.headers.get('content-length') > MAX_FILE) throw new Error('big');
  const rd = r.body.getReader(), dec = new TextDecoder(); let s = '', n = 0;
  for (;;) {
    const { done, value } = await rd.read(); if (done) return s + dec.decode();
    n += value.length; if (n > MAX_FILE) { rd.cancel().catch(() => {}); throw new Error('big'); }
    s += dec.decode(value, { stream: true });
  }
}
const urls = (path, jpOnly) => {
  const a = path + '.asset', j = path + '.json';
  return (jpOnly ? [] : ['https://storage.pjsk.moe/sekai-tw-assets/' + j, 'https://storage.sekai.best/sekai-tc-assets/' + a])
    .concat('https://storage.sekai.best/sekai-jp-assets/' + a, 'https://storage.pjsk.moe/sekai-jp-assets/' + j);
};
async function script(g, ep) {
  const k = ep[3], old = scripts.get(k);
  if (old && Date.now() - old.at < old.ttl) { scripts.delete(k); scripts.set(k, old); return old.v; }
  let v = null, trouble = false;
  for (const u of ep.slice(3).flatMap(p => (STORY_PATH.test(p + '.asset') ? urls(p, g.at === JP) : []))) {
    if (!HOSTS.includes(new URL(u).hostname)) continue;
    try {
      const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), cf: { cacheTtl: 86400 } });
      if (!r.ok) { if (r.status !== 404 && r.status !== 403) trouble = true; if (r.body) r.body.cancel().catch(() => {}); continue; }
      const lines = condense(JSON.parse(await text(r)) || {});
      if (!lines.length) continue;
      const all = lines.map(x => x[1]).join(''), kana = (all.match(/[\u3041-\u3096\u30a1-\u30fa]/g) || []).length;
      v = { lines, ja: kana > all.length * 0.1 }; break;
    } catch (e) { trouble = true; }
  }
  /* 台服還沒翻譯或台服來源暫時壞掉時讀到日文：短一點再試。連線問題造成的「讀不到」不記 */
  if (v || !trouble) {
    scripts.delete(k); scripts.set(k, { at: Date.now(), ttl: v && !(trouble && v.ja) ? DAY / 4 : HOUR / 6, v });
    if (scripts.size > MAX_SCRIPTS) scripts.delete(scripts.keys().next().value);
  }
  return v;
}
const link = (env, g, ep) => siteBase(env) + '/db/story?stTab=' + g.kind + '&' + (g.kind === 'event' ? 'stEvent=' + g.ref.slice(6) + (ep ? '&stEp=' + ep[0] : '') : ep ? 'stEp=' + encodeURIComponent(ep[2]) : '');

async function read(env, ix, a) {
  const m = /^(event|unit|card|talk|self|special):([a-z0-9-]{1,12})(?::(\d{1,3}))?$/.exec(String(a.ref).trim().toLowerCase()), g = m && ix.map.get(m[1] + ':' + m[2]);
  if (!g) throw new Say('沒有這個 ref。先不帶 ref 找目錄，用結果裡的 ref');
  if (locked(g) && !a.spoiler_ok) return Object.assign(brief(g, false, false), { spoiler: true, note: NOTE_LOCK });
  if (m[3] == null && g.eps.length > 1) return Object.assign(brief(g, true, true), { url: link(env, g).replace(/&$/, ''), note: '要讀台詞就在 ref 後面加 :第幾話' });
  const ep = m[3] == null ? g.eps[0] : g.eps.find(e => e[0] === +m[3]);
  if (!ep) throw new Say(`${g.name} 沒有第 ${m[3]} 話。可用：${g.eps.map(e => e[0]).join('、')}`);
  const s = await script(g, ep);
  if (!s) throw new Say(`「${g.name}」這一話的劇本現在讀不到。照實說，不要憑印象編台詞`);

  const L = s.lines, say = i => `${i + 1} ${L[i][0] ? L[i][0] + '：' + L[i][1] : '【' + L[i][1] + '】'}`;
  let pick = L.map((_, i) => i);
  if (a.find) {
    const c = charBy(a.find), w = norm(a.find), keep = new Set();
    if (!w) throw new Say('find 是空的');
    L.forEach((x, i) => { if (norm(x[1]).includes(w) || norm(x[0]).includes(c ? norm(c.short) : w)) [i - 1, i, i + 1].forEach(k => { if (L[k]) keep.add(k); }); });
    pick = pick.filter(i => keep.has(i));
  }
  const from = Math.max(1, a.from || 1), lines = []; let size = 0, next;
  for (const i of pick) {
    if (i + 1 < from) continue;
    const t = say(i); size += t.length;
    if (size > MAX_TEXT && lines.length) { next = i + 1; break; }
    lines.push(t.slice(0, MAX_TEXT));
  }
  return {
    ref: g.ref + (g.eps.length > 1 ? ':' + ep[0] : ''), kind: KIND[g.kind], name: g.name, episode: g.eps.length > 1 ? `${ep[0]} ${ep[1]}` : undefined, status: statusOf(g), unlock: g.cond || undefined,
    speakers: L.map(x => x[0]).filter((x, i, l) => x && l.indexOf(x) === i).slice(0, 16), total_lines: L.length, lines, next_from: next, url: link(env, g, ep),
    note: (lines.length ? '' : '沒有符合的台詞。') + (s.ja ? '這一話目前只有日文原文，引用時自己翻成中文並說明是自譯。' : '') + '引用最多兩句短句並附劇情名稱，不要整段貼出。',
  };
}

export async function readStory(env, input) {
  const a = input || {};
  if (!a.ref && (a.find || a.from)) throw new Say('find 與 from 要搭配 ref');
  const ix = await index(env);
  return a.ref ? read(env, ix, a) : find(ix, a);
}
