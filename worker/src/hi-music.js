/* 聊天頁播歌的曲目比對（play_music 工具）。純函式：不抓檔、不碰資料庫，資料由呼叫端給。
   const db = musicDb(HI_VOCALS, HI_OUTSIDE, SONG_ALIAS)          data/hi-vocals.js 與 data/song-alias.js 的內容
   const r = pickMusic(db, input, { self, now, rand })            self：這個對話的角色 id
     → { ok, action, tracks, full, exact, note, error }
       exact=false：找不到完全符合的，tracks 是最接近的，note 說明差在哪；ok=false：連接近的都沒有，note 是原因；
       error：參數看不懂（讓模型改參數再叫一次）
   musicPart(r) → 訊息裡的 PART { t:'music', action, full, tracks:[{ id, vocal_id, title, singers, type, chars, cover, bpm, fil, tw }] }
                  前端 js/himusic.js：剛收到用 run(part)，畫卡片用 renderCard(part)
   musicText(r) → 給模型的 tool_result 文字（只有歌名、演唱者、版本與說明，沒有網址）
   MUSIC_TOOL   → 工具定義 */
import { norm, romaji, loose, sim } from '../../js/songsearch.js';

export const MUSIC_TOOL = {
  name: 'play_music',
  description: '在聊天室播放遊戲歌曲。預設播官方精華約 30 秒，使用者說「整首」「完整版」才給 full。只說「放你的歌」時不必給 song 和 char，會從你自己的 Another Vocal 選。要某人唱的給 char；合唱給多位。回傳實際選到的曲目，exact 是 false 代表不是使用者要的那個版本，要照 note 說清楚。next、pause、stop 控制正在播的。',
  input_schema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['play', 'queue', 'next', 'pause', 'stop'], description: 'play 立刻播；queue 接在後面' },
      song: { type: 'string', description: '歌名、譯名、暱稱或歌曲 id' },
      char: { type: 'array', items: { type: 'string' }, description: '演唱角色的代稱或名字，例如 ["akito","an"]' },
      vocal: { type: 'string', enum: ['another', 'sekai', 'virtual', 'any'], description: '版本；沒指定就不要給' },
      count: { type: 'integer', minimum: 1, maximum: 20, description: '沒指定歌名時要幾首，預設 1' },
      full: { type: 'boolean', description: '播完整版' }
    },
    required: ['action']
  }
};

const HOUR = 3600e3, MAX = 20;
/* 代稱、台服名、日文名、常見叫法（第一個是代稱） */
const WHO = ['', 'ichika|星乃一歌|一歌|星乃', 'saki|天馬咲希|咲希', 'honami|望月穗波|望月穂波|穗波|穂波', 'shiho|日野森志步|日野森志歩|志步|志歩', 'minori|花里實乃理|花里みのり|實乃理|みのり|实乃理', 'haruka|桐谷遙|桐谷遥|遙|遥',
  'airi|桃井愛莉|愛莉|爱莉', 'shizuku|日野森雫|雫', 'kohane|小豆澤心羽|小豆沢こはね|心羽|こはね', 'an|白石杏|杏', 'akito|東雲彰人|彰人|东云彰人', 'toya|青柳冬彌|青柳冬弥|冬彌|冬弥|touya', 'tsukasa|天馬司|司|天马司',
  'emu|鳳笑夢|鳳えむ|笑夢|えむ|笑梦|凤笑梦', 'nene|草薙寧寧|草薙寧々|寧寧|寧々|宁宁', 'rui|神代類|類|类|神代类', 'kanade|宵崎奏|奏', 'mafuyu|朝比奈真冬|朝比奈まふゆ|真冬|まふゆ', 'ena|東雲繪名|東雲絵名|繪名|絵名|绘名',
  'mizuki|曉山瑞希|暁山瑞希|瑞希|晓山瑞希', 'miku|初音未來|初音ミク|初音|未來|ミク|初音未来|未来', 'rin|鏡音鈴|鏡音リン|鈴|リン|铃|镜音铃', 'len|鏡音連|鏡音レン|連|レン|连|镜音连', 'luka|巡音流歌|巡音ルカ|流歌|ルカ', 'meiko|MEIKO|大姐', 'kaito|KAITO|大哥'].map(s => s.split('|'));
const UNITS = [['Leo/need', /^(?:leo\/?need|ln|l\/n|レオニ|雷歐)$/i, [1, 2, 3, 4]], ['MORE MORE JUMP!', /^(?:moremorejump|mmj|モモジャン|桃跳)$/i, [5, 6, 7, 8]], ['Vivid BAD SQUAD', /^(?:vividbadsquad|vbs|ビビバス)$/i, [9, 10, 11, 12]],
  ['Wonderlands×Showtime', /^(?:wonderlands[×x]?showtime|wxs|ws|ワンダショ)$/i, [13, 14, 15, 16]], ['25時、Nightcord見。', /^(?:25時.*|25点.*|25點.*|n25|niigo|nightcord.*|ニーゴ|25)$/i, [17, 18, 19, 20]], ['VIRTUAL SINGER', /^(?:virtualsinger|vs|piapro|虛擬歌手|バチャシン)$/i, [21, 22, 23, 24, 25, 26]]];
const TYPE = { another: 'a', sekai: 's', virtual: 'v' };
const TNAME = { a: 'Another Vocal', s: 'SEKAI ver.', v: 'VIRTUAL SINGER ver.', f: '愚人節 ver.', i: '伴奏', l: '演唱會版' };
const key = s => norm(s).replace(/\//g, '');
const who = {}; WHO.forEach((l, id) => l.forEach(n => { if (n) who[key(n)] = id; }));
const unitOf = c => (c <= 4 ? 0 : c <= 8 ? 1 : c <= 12 ? 2 : c <= 16 ? 3 : c <= 20 ? 4 : c <= 26 ? 5 : -1);

export function musicDb(vocals, outside, alias) {
  const name = c => (WHO[c] && WHO[c][1]) || (outside || {})[c] || '';
  const songs = vocals.map(r => {
    const al = String((alias || {})[r[0]] || '').split('|'), names = [r[1]].concat(al.slice(1)).filter(Boolean);
    return { id: r[0], title: r[1], keys: names.map(key).filter(Boolean), raw: names, rom: [al[0], r[1]].map(x => loose(romaji(x))).filter(x => x.length > 2), jkt: r[2] || 'jacket_s_' + String(r[0]).padStart(3, '0'), bpm: r[3] || 0, fil: r[4] || 0,
      vocals: r[5].map(v => ({ abn: v[0], type: v[1], chars: v[2] || [], singers: (v[2] || []).map(name).filter(Boolean), at: (v[3] || 0) * HOUR, tw: v[4] || 0 })) };
  });
  const out = {}; Object.keys(outside || {}).forEach(k => { out[key(outside[k])] = +k; });
  return { songs, out, name };
}

/* 角色字串 → { ids, unit, bad } */
export function readChars(db, v, self) {
  const list = (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).reduce((a, x) => a.concat(typeof x === 'number' ? [x] : find(x, db) ? [x] : String(x).split(/[,，、&＆+＋\/／]|\s+|(?:和|與|跟|と)/)), []);
  const ids = [], bad = []; let unit = null;
  list.forEach(x => {
    const s = String(x).trim(); if (!s) return;
    const id = /^(?:你|妳|自己|本人|self|me)$/i.test(s) ? self : find(s, db), u = id ? null : UNITS.find(z => z[1].test(s.replace(/\s/g, '')));
    if (id) { if (!ids.includes(id)) ids.push(id); } else if (u) unit = { name: u[0], ids: u[2] }; else bad.push(s);
  });
  return { ids, unit, bad };
}
function find(x, db) {
  const k = key(x); if (!k) return 0;
  if (/^\d+$/.test(k)) return +k >= 1 && +k <= 26 && k !== '25' ? +k : 0;   // 25 是團名（N25）
  return who[k] || db.out[k] || 0;
}

/* 歌名 → 最像的幾首（分數高到低）。完全相同 > 開頭 > 包含 > 羅馬拼音 > 打錯字 */
export function findSongs(db, q) {
  const s = String(q == null ? '' : q).trim().replace(/^[《「『]|[》」』]$/g, ''), k = key(s); if (!k) return [];
  const m = /^(?:#|id[:：]?\s*)?(\d{1,5})$/i.exec(s), r = /^[a-z0-9 .,'!?-]+$/i.test(s) ? loose(s.toLowerCase()) : loose(romaji(s)), out = [];
  db.songs.forEach(x => {
    let p = 0;
    if (x.keys.includes(k)) p = 1;
    else if (k.length > 1 && x.keys.some(n => n.startsWith(k))) p = .9;
    else if (k.length > 1 && x.keys.some(n => n.includes(k))) p = .85;
    else if (r.length > 3 && x.rom.includes(r)) p = .84;
    else if (r.length > 3 && x.rom.some(n => n.includes(r))) p = .8;
    else if (m && x.id === +m[1]) p = .95;
    if (p) out.push({ x, p });
  });
  if (!out.length && k.length > 2) db.songs.forEach(x => { const p = Math.max(...x.raw.map(n => sim(s, n).s)); if (p >= .62) out.push({ x, p: p * .8 }); });
  return out.sort((a, b) => b.p - a.p || a.x.title.length - b.x.title.length || a.x.id - b.x.id);
}

const toTrack = (x, v) => ({ id: x.id, vocal_id: v.abn, title: x.title, singers: v.singers, type: v.type, chars: v.chars, bpm: x.bpm, fil: x.fil, tw: v.tw,
  cover: 'https://storage.pjsk.moe/sekai-' + (v.tw ? 'tw' : 'jp') + '-assets/thumbnail/music_jacket/' + x.jkt + '.webp' });
const say = v => (v.singers.length ? v.singers.join('、') + '（' + TNAME[v.type] + '）' : TNAME[v.type]);
const day = ms => { const d = new Date(ms + 8 * HOUR); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };

export function pickMusic(db, input, ctx) {
  const a = input || {}, c = ctx || {}, now = c.now || Date.now(), rand = c.rand || Math.random, action = a.action || 'play', self = +c.self || 21;
  const done = (l, exact, note) => ({ ok: l.length > 0, action, tracks: l.map(z => toTrack(z[0], z[1])), full: a.full === true, exact, note: note || '' });
  const err = note => ({ ok: false, error: true, action, tracks: [], full: false, exact: false, note });
  if (['next', 'pause', 'stop'].includes(action)) return { ok: true, action, tracks: [], full: false, exact: true, note: '' };
  if (action !== 'play' && action !== 'queue') return err('action 只能是 play、queue、next、pause、stop');
  const type = a.vocal && a.vocal !== 'any' ? TYPE[a.vocal] : ''; if (type === undefined) return err('vocal 只能是 another、sekai、virtual、any');
  const w = readChars(db, a.char, self); if (w.bad.length) return err('不認得角色「' + w.bad.join('、') + '」，請用代稱，例如 akito');
  const live = v => !v.at || v.at <= now, names = w.ids.map(db.name).join('、'), want = w.ids;
  /* 演唱者剛好就是這些人 > 包含這些人；同分照 Another Vocal、SEKAI、VIRTUAL SINGER */
  const rank = (v, ids) => (v.chars.length === ids.length ? 0 : 10) + ({ a: 0, s: 1, v: 2, f: 3 }[v.type] || 4);
  const has = (v, ids) => ids.every(i => v.chars.includes(i));
  const best = (l, ids) => l.slice().sort((x, y) => rank(x, ids) - rank(y, ids))[0];

  /* ---- 指定歌名 ---- */
  if (a.song != null && String(a.song).trim()) {
    const hit = findSongs(db, a.song); if (!hit.length) return done([], false, '台服歌單裡找不到「' + a.song + '」');
    const same = hit.filter(h => h.p === hit[0].p), ids = want.length ? want : w.unit ? [] : null;
    const fits = v => live(v) && (!type || v.type === type) && (!ids || (w.unit && !want.length ? v.chars.some(i => w.unit.ids.includes(i)) : has(v, want)));
    const x = (same.find(h => h.x.vocals.some(fits)) || same.find(h => h.x.vocals.some(live)) || same[0]).x;   // 同名的歌：挑有要的版本的那首
    const all = x.vocals.filter(live), ok = all.filter(fits), more = hit.filter(h => h.x !== x && h.p >= .8).slice(0, 3).map(h => '《' + h.x.title + '》');
    const guess = (hit[0].p < .8 ? '沒有完全同名的歌，選了最像的《' + x.title + '》。' : '') + (more.length && hit[0].p < 1 ? '也可能是' + more.join('、') + '。' : '');
    if (!all.length) { const t = Math.min(...x.vocals.map(v => v.at)); return done([], false, '《' + x.title + '》台服還沒上線' + (isFinite(t) ? '（' + day(t) + '）' : '')); }
    if (ok.length) {
      const mine = !ids && ok.filter(v => v.chars.includes(self) && v.type !== 'f'), v = mine && mine.length ? best(mine, [self]) : ids && want.length ? best(ok, want) : ok.find(z => z.type === (type || 's')) || ok[0];
      return done([[x, v]], hit[0].p >= .8, guess);
    }
    /* 沒有要的版本：先放寬版本、再放寬到其中一位、同團，最後才是 SEKAI／VIRTUAL SINGER */
    const soon = x.vocals.filter(v => !live(v) && (!type || v.type === type) && want.length && has(v, want))[0], us = want.map(unitOf);
    const v = best(all.filter(z => want.length && has(z, want)), want) || all.find(z => z.type !== 'f' && z.chars.some(i => want.includes(i))) || all.find(z => z.type === 's' && z.chars.some(i => us.includes(unitOf(i)) && i <= 20)) || all.find(z => z.type === 's') || all[0];
    const lack = '《' + x.title + '》' + (soon ? names + '的版本台服 ' + day(soon.at) + ' 才上線' : '沒有' + (names || (w.unit ? w.unit.name : '')) + (want.length > 1 ? '合唱' : '') + '的' + (type ? TNAME[type] : '版本'));
    return done([[x, v]], false, guess + lack + '，改放' + say(v) + '。現有版本：' + all.filter(z => z.type !== 'i').map(say).join('；'));
  }

  /* ---- 沒指定歌名：從這些人的版本裡隨機 ---- */
  const n = Math.max(1, Math.min(MAX, Math.floor(+a.count) || 1)), ids = want.length || w.unit ? want : [self];
  const pool = test => { const o = []; db.songs.forEach(x => x.vocals.forEach(v => { if (live(v) && v.type !== 'i' && test(v)) o.push([x, v]); })); return o; };
  const draw = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } const used = {}; return l.filter(z => (used[z[0].id] ? false : (used[z[0].id] = 1))).slice(0, n); };
  if (w.unit && !want.length) {
    const t = type || (w.unit.ids[0] === 21 ? 'v' : 's'), l = draw(pool(v => v.type === t && v.chars.some(i => w.unit.ids.includes(i))));
    return done(l, l.length > 0, l.length ? '' : '沒有' + w.unit.name + '的' + TNAME[t]);
  }
  const label = ids.map(db.name).join('、'), t = type || 'a', only = pool(v => v.type === t && has(v, ids) && (t !== 'a' || ids.length === 1 || v.chars.length === ids.length));
  if (only.length) { const l = draw(only); return done(l, true, l.length < n ? '只有 ' + l.length + ' 首' : ''); }
  const wide = pool(v => v.type !== 'f' && has(v, ids)).sort((p, q) => rank(p[1], ids) - rank(q[1], ids)), top = wide.length ? wide.filter(z => rank(z[1], ids) === rank(wide[0][1], ids)) : [];
  if (top.length) { const l = draw(top); return done(l, false, '沒有' + label + (ids.length > 1 ? '合唱' : '') + '的' + TNAME[t] + '，改放' + TNAME[l[0][1].type]); }
  const near = draw(pool(v => v.type === 'a' && v.chars.some(i => ids.includes(i))));
  return done(near, false, '沒有' + label + (ids.length > 1 ? '一起唱的歌' : '唱的歌') + (near.length ? '，改放其中一位的 Another Vocal' : ''));
}

export const musicPart = r => ({ t: 'music', action: r.action, full: !!r.full, tracks: r.tracks });
export function musicText(r) {
  const o = { ok: r.ok, action: r.action };
  if (r.tracks.length) { o.exact = r.exact; o.playing = r.full ? '完整版' : '精華約 30 秒'; o.tracks = r.tracks.map(t => ({ title: t.title, singers: t.singers.join('、'), version: TNAME[t.type], id: t.id })); }
  if (r.note) o.note = r.note;
  return JSON.stringify(o);
}
