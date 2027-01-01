/* 歌曲比對（播歌指令與 play_music 共用）。純函式：不抓檔、不碰畫面，資料由呼叫端給。
   Worker（worker/src/hi-music.js）與瀏覽器（js/aplay.js）用同一份，不然「前端直接播」跟「AI 選的」會對到不同首歌。
   make(SS) 的 SS 是 js/songsearch.js 的 { norm, romaji, loose, sim }：由呼叫端傳進來，因為瀏覽器的 import 要帶版本戳記、Worker 打包不能帶。
   const { musicDb, pickMusic, findSongs, readChars } = make(SS)
   musicDb(HI_VOCALS, HI_OUTSIDE, SONG_ALIAS, SONG_META)   最後一個可省；沒有就不能用作曲者、團體曲、心情挑
   pickMusic(db, input, { self, now, rand })               回傳格式見 worker/src/hi-music.js 開頭 */
export const PICK = ['play', 'queue', 'next_up', 'make_list'];   // 要選歌的動作；其他都是控制播放器
export const CTRL = ['next', 'pause', 'stop', 'prev', 'resume', 'status', 'volume', 'sleep', 'repeat', 'shuffle', 'version', 'fx', 'radio', 'undo', 'mix', 'speed', 'loop', 'level', 'after', 'smart', 'history'];
export const MOODS = ['hype', 'genki', 'chill', 'cry'];
/* 心情只能從 BPM、團體與歌名推估（資料裡沒有心情），回傳的 note 要講明。數值取自 js/radio.js 的 MOODS，少了 MASTER 等級那一條 */
const SAD = /涙|泣|さよなら|サヨナラ|さようなら|別れ|バイバイ|グッバイ|追憶|思い出|記憶|手紙|祈|雨|ひとり|独り|孤独|goodbye|tears|ending|letter|memory/i;
const MOOD = {
  hype: x => x.bpm >= 170,
  genki: x => x.bpm >= 130 && x.bpm < 185 && x.units.some(u => u === 'mmj' || u === 'wxs'),
  chill: x => x.bpm > 0 && x.bpm <= 125,
  cry: x => x.bpm > 0 && x.bpm <= 150 && (SAD.test(x.title) || (x.bpm <= 125 && x.units.some(u => u === 'n25' || u === 'ln')))
};
const UCODE = ['ln', 'mmj', 'vbs', 'wxs', 'n25', 'vs'];
/* 作曲欄可能是好幾位：全名與拆開的每一位都認 */
const people = c => { c = String(c || '').trim(); return !c || /^[-－—―?？]+$/.test(c) ? [] : [c].concat(c.split(/\s*(?:&|＆|\/|／|、|,|，|×)\s*/)).map(x => x.trim()).filter((x, i, a) => x && a.indexOf(x) === i); };
export function make({ norm, romaji, loose, sim }) {
const HOUR = 3600e3, MAX = 20, LIST = 50, SAME = .95;   // SAME：到這個分數才算就是那首歌；只對到一部分（WITH → With a One Two）是猜的，要講清楚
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

function musicDb(vocals, outside, alias, meta) {
  const name = c => (WHO[c] && WHO[c][1]) || (outside || {})[c] || '';
  const songs = vocals.map(r => {
    const al = String((alias || {})[r[0]] || '').split('|'), names = [r[1]].concat(al.slice(1)).filter(Boolean), mt = (meta || {})[r[0]] || [], by = people(mt[3]).concat(people(mt[9]));
    return { id: r[0], title: r[1], keys: names.map(key).filter(Boolean), raw: names, rom: [al[0], r[1]].map(x => loose(romaji(x))).filter(x => x.length > 2), jkt: r[2] || 'jacket_s_' + String(r[0]).padStart(3, '0'), bpm: r[3] || 0, fil: r[4] || 0, by, byKeys: by.map(key).filter(Boolean), units: String(mt[1] || '').split(',').filter(Boolean),
      vocals: r[5].map(v => ({ abn: v[0], type: v[1], chars: v[2] || [], singers: (v[2] || []).map(name).filter(Boolean), at: (v[3] || 0) * HOUR, tw: v[4] === 1 ? 1 : 0, jp: v[4] === 2 ? 1 : 0 })) };
  });
  const out = {}; Object.keys(outside || {}).forEach(k => { out[key(outside[k])] = +k; });
  return { songs, out, name, meta: !!meta };
}

/* 角色字串 → { ids, unit, bad } */
function readChars(db, v, self) {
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

/* 歌名 → 最像的幾首（分數高到低）。完全相同 > 羅馬拼音或編號相同 > 開頭 > 包含 > 羅馬拼音包含 > 打錯字 */
function findSongs(db, q) {
  const s = String(q == null ? '' : q).trim().replace(/^[《「『]|[》」』]$/g, ''), k = key(s); if (!k) return [];
  const m = /^(?:#|id[:：]?\s*)?(\d{1,5})$/i.exec(s), r = /^[a-z0-9 .,'!?-]+$/i.test(s) ? loose(s.toLowerCase()) : loose(romaji(s)), out = [];
  db.songs.forEach(x => {
    let p = 0;
    if (x.keys.includes(k)) p = 1;
    else if (k.length > 1 && x.keys.some(n => n.startsWith(k))) p = .9;
    else if (k.length > 1 && x.keys.some(n => n.includes(k))) p = .85;
    else if (r.length > 3 && x.rom.includes(r)) p = SAME;   // 用羅馬拼音打整首歌名（roki＝ロキ）
    else if (r.length > 3 && x.rom.some(n => n.includes(r))) p = .8;
    else if (m && x.id === +m[1]) p = SAME;
    if (p) out.push({ x, p });
  });
  if (!out.length && k.length > 2) db.songs.forEach(x => { const p = Math.max(...x.raw.map(n => sim(s, n).s)); if (p >= .62) out.push({ x, p: p * .8 }); });
  return out.sort((a, b) => b.p - a.p || a.x.title.length - b.x.title.length || a.x.id - b.x.id);
}

const toTrack = (x, v) => ({ id: x.id, vocal_id: v.abn, title: x.title, singers: v.singers, type: v.type, chars: v.chars, bpm: x.bpm, fil: x.fil, tw: v.tw, jp: v.jp,   // jp＝日服先行：台服還沒有這個版本
  cover: 'https://storage.pjsk.moe/sekai-' + (v.tw ? 'tw' : 'jp') + '-assets/thumbnail/music_jacket/' + x.jkt + '.webp' });
const say = v => (v.singers.length ? v.singers.join('、') + '（' + TNAME[v.type] + '）' : TNAME[v.type]) + (v.jp ? '（日服先行）' : '');
const day = ms => { const d = new Date(ms + 8 * HOUR); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };

function pickMusic(db, input, ctx) {
  const a = input || {}, c = ctx || {}, now = c.now || Date.now(), rand = c.rand || Math.random, action = a.action || 'play', make1 = action === 'make_list', self = +c.self || 21;
  const done = (l, exact, note) => ({ ok: l.length > 0, action, tracks: l.map(z => toTrack(z[0], z[1])), full: a.full === true, exact, note: note || '' });
  const err = note => ({ ok: false, error: true, action, tracks: [], full: false, exact: false, note });
  if (!PICK.includes(action) && !CTRL.includes(action)) return err('action 只能是 ' + PICK.concat(CTRL).join('、'));
  if (CTRL.includes(action)) return { ok: true, action, tracks: [], full: false, exact: true, note: '' };   // 控制播放器的動作：值由執行的那一端檢查
  const type = a.vocal && a.vocal !== 'any' ? TYPE[a.vocal] : ''; if (type === undefined) return err('vocal 只能是 another、sekai、virtual、any');
  const w = readChars(db, a.char, self); if (w.bad.length) return err('不認得角色「' + w.bad.join('、') + '」，請用代稱，例如 akito');
  const live = v => !v.at || v.at <= now, names = w.ids.map(db.name).join('、'), want = w.ids;
  /* 演唱者剛好就是這些人 > 包含這些人；同分照 Another Vocal、SEKAI、VIRTUAL SINGER */
  const rank = (v, ids) => (v.chars.length === ids.length ? 0 : 10) + ({ a: 0, s: 1, v: 2, f: 3 }[v.type] || 4);
  const has = (v, ids) => ids.every(i => v.chars.includes(i));
  const best = (l, ids) => l.slice().sort((x, y) => rank(x, ids) - rank(y, ids))[0];

  /* ---- 條件：作曲者、心情、BPM、指定編號 ---- */
  let by = a.composer == null ? '' : String(a.composer).trim(), song = a.song == null ? '' : String(a.song).trim(), unit = w.unit;
  const mood = a.mood || '', br = a.bpm == null || a.bpm === '' ? null : /^\s*(\d{2,3})?\s*[-～~]\s*(\d{2,3})?\s*$/.exec(String(a.bpm)), tell = [];
  if (mood && !MOOD[mood]) return err('mood 只能是 ' + MOODS.join('、'));
  if (a.bpm != null && a.bpm !== '' && (!br || !(br[1] || br[2]))) return err('bpm 要像 120-150、170- 或 -125');
  const first = song && !by ? findSongs(db, song) : [];
  /* 把團名、角色或作曲者放在歌名欄：沒有同名的歌時才當成條件，不然「ニーゴ」會猜成別首歌 */
  if (song && !want.length && !unit && !(first.length && first[0].p >= SAME)) {
    const x = readChars(db, song.replace(/(?:的|の)(?:歌曲?|曲)$/, ''), self);
    if (!x.bad.length && (x.ids.length || x.unit)) { want.push(...x.ids); unit = x.unit; song = ''; tell.push('沒有叫「' + a.song + '」的歌，當成' + (unit ? unit.name : x.ids.map(db.name).join('、')) + '的歌'); }
    else if (composer(song.replace(/(?:的|の)(?:歌曲?|曲)$/, '')).length) { by = song.replace(/(?:的|の)(?:歌曲?|曲)$/, ''); song = ''; tell.push('沒有叫「' + a.song + '」的歌，當成作曲者'); }
  }
  function composer(n) { const k = key(n); return !k ? [] : (l => l.length ? l : k.length > 2 ? db.songs.filter(x => x.byKeys.some(b => b.includes(k))) : [])(db.songs.filter(x => x.byKeys.includes(k))); }
  const ids0 = Array.isArray(a.ids) ? a.ids.filter((v, i, l) => l.indexOf(v) === i) : null, cond = !!(by || mood || br || ids0);
  if ((by || mood) && !db.meta) return err('現在讀不到作曲者與團體資料，請改用歌名或角色');
  let only1 = null;
  if (cond) {
    let l = by ? composer(by) : db.songs;
    if (by && !l.length) return done([], false, '站上的歌曲資料裡沒有作曲者「' + by + '」');
    if (ids0) { const miss = ids0.filter(i => !db.songs.some(x => x.id === i)); l = ids0.map(i => l.find(x => x.id === i)).filter(Boolean); if (miss.length) tell.push('沒有這些編號，已略過 ' + miss.length + ' 首'); }
    if (mood) { l = l.filter(MOOD[mood]); tell.push('心情是照 BPM、團體與歌名推估的'); }
    if (br) l = l.filter(x => x.bpm > 0 && x.bpm >= +(br[1] || 0) && x.bpm <= +(br[2] || 999));
    only1 = l;
  }

  /* ---- 指定歌名 ---- */
  if (song) {
    const hit = first.length || !by ? first : findSongs(db, song).filter(h => only1.includes(h.x)); if (!hit.length) return done([], false, '台服與日服的歌單裡都找不到「' + a.song + '」');
    const same = hit.filter(h => h.p === hit[0].p), ids = want.length ? want : unit ? [] : null;
    const fits = v => live(v) && (!type || v.type === type) && (!ids || (unit && !want.length ? v.chars.some(i => unit.ids.includes(i)) : has(v, want)));
    const x = (same.find(h => h.x.vocals.some(fits)) || same.find(h => h.x.vocals.some(live)) || same[0]).x;   // 同名的歌：挑有要的版本的那首
    const all = x.vocals.filter(live), ok = all.filter(fits), more = hit.filter(h => h.x !== x && h.p >= .8).slice(0, 3).map(h => '《' + h.x.title + '》');
    const guess = (hit[0].p < SAME ? '沒有完全同名的歌，選了最像的《' + x.title + '》。' : '') + (more.length && hit[0].p < 1 ? '也可能是' + more.join('、') + '。' : '');
    if (!all.length) { const t = Math.min(...x.vocals.map(v => v.at)); return done([], false, '《' + x.title + '》還沒上線' + (isFinite(t) ? '（' + day(t) + '）' : '')); }
    if (ok.length) {
      const mine = !ids && ok.filter(v => v.chars.includes(self) && v.type !== 'f'), v = mine && mine.length ? best(mine, [self]) : ids && want.length ? best(ok, want) : ok.find(z => z.type === (type || 's')) || ok[0];
      return done([[x, v]], hit[0].p >= SAME, guess);
    }
    /* 沒有要的版本：先放寬版本、再放寬到其中一位、同團，最後才是 SEKAI／VIRTUAL SINGER */
    const soon = x.vocals.filter(v => !live(v) && (!type || v.type === type) && want.length && has(v, want))[0], us = want.map(unitOf);
    const v = best(all.filter(z => want.length && has(z, want)), want) || all.find(z => z.type !== 'f' && z.chars.some(i => want.includes(i))) || all.find(z => z.type === 's' && z.chars.some(i => us.includes(unitOf(i)) && i <= 20)) || all.find(z => z.type === 's') || all[0];
    const lack = '《' + x.title + '》' + (soon ? names + '的版本' + (soon.jp ? '日服 ' : '台服 ') + day(soon.at) + ' 才上線' : '沒有' + (names || (unit ? unit.name : '')) + (want.length > 1 ? '合唱' : '') + '的' + (type ? TNAME[type] : '版本'));
    return done([[x, v]], false, guess + lack + '，改放' + say(v) + '。現有版本：' + all.filter(z => z.type !== 'i').map(say).join('；'));
  }

  /* ---- 沒指定歌名：從這些人的版本裡隨機 ---- */
  const n = Math.max(1, Math.min(make1 ? LIST : MAX, Math.floor(+a.count) || (ids0 ? ids0.length : make1 ? 20 : 1))), ids = want.length || unit ? want : [self];
  const pool = test => { const o = []; (only1 || db.songs).forEach(x => x.vocals.forEach(v => { if (live(v) && v.type !== 'i' && test(v)) o.push([x, v]); })); return o; };
  const draw = l => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } const used = {}; return l.filter(z => (used[z[0].id] ? false : (used[z[0].id] = 1))).slice(0, n); };
  const plus = (r, x) => { r.note = [r.note].concat(x || []).filter(Boolean).join('；'); return r; };
  /* 有條件但沒說誰唱、或指定團體的歌：每首挑一個版本。團體看歌屬於誰，不看誰唱 */
  if (cond && !want.length) {
    const l0 = only1.filter(x => !unit || x.units.includes(UCODE[UNITS.indexOf(UNITS.find(u => u[0] === unit.name))])).map(x => { const v = x.vocals.filter(z => live(z) && z.type !== 'i' && (!type || z.type === type)); return v.length ? [x, v.find(z => z.type === 's') || v.find(z => z.type === 'v') || v[0]] : null; }).filter(Boolean);
    const l = ids0 ? l0.slice(0, n) : draw(l0);
    return plus(done(l, l.length > 0, !l.length ? '沒有符合這些條件的歌' : l.length < n && !ids0 ? '符合的只有 ' + l.length + ' 首' : ''), tell);
  }
  if (cond) {
    const fit = pool(v => has(v, want) && v.type !== 'f' && (!type || v.type === type)).sort((p, q) => rank(p[1], want) - rank(q[1], want)), seen = {}, l = fit.filter(z => (seen[z[0].id] ? false : (seen[z[0].id] = 1))), out = ids0 ? l.slice(0, n) : draw(l);
    return plus(done(out, out.length > 0, !out.length ? '沒有符合這些條件、又是' + want.map(db.name).join('、') + '唱的歌' : out.length < n && !ids0 ? '符合的只有 ' + out.length + ' 首' : ''), tell);
  }
  return plus(sung(), tell);
  function sung() {
  if (unit && !want.length) {
    const t = type || (unit.ids[0] === 21 ? 'v' : 's'), l = draw(pool(v => v.type === t && v.chars.some(i => unit.ids.includes(i))));
    return done(l, l.length > 0, l.length ? '' : '沒有' + unit.name + '的' + TNAME[t]);
  }
  const label = ids.map(db.name).join('、'), t = type || 'a', only = pool(v => v.type === t && has(v, ids) && (t !== 'a' || ids.length === 1 || v.chars.length === ids.length));
  if (only.length) { const l = draw(only); return done(l, true, l.length < n ? '只有 ' + l.length + ' 首' : ''); }
  const wide = pool(v => v.type !== 'f' && has(v, ids)).sort((p, q) => rank(p[1], ids) - rank(q[1], ids)), top = wide.length ? wide.filter(z => rank(z[1], ids) === rank(wide[0][1], ids)) : [];
  if (top.length) { const l = draw(top); return done(l, false, '沒有' + label + (ids.length > 1 ? '合唱' : '') + '的' + TNAME[t] + '，改放' + TNAME[l[0][1].type]); }
  const near = draw(pool(v => v.type === 'a' && v.chars.some(i => ids.includes(i))));
  return done(near, false, '沒有' + label + (ids.length > 1 ? '一起唱的歌' : '唱的歌') + (near.length ? '，改放其中一位的 Another Vocal' : ''));
  }
}

return { musicDb, readChars, findSongs, pickMusic, TNAME };
}
