// 聊天頁的音樂：曲目表、網址規則、play_music 的比對。加 --net 會實際連素材站，確認 26 位角色各有一首載得到。
// 用法：node tests/himusic.mjs [--net]
import { readFileSync } from 'node:fs';
import { HI_VOCALS, HI_OUTSIDE } from '../data/hi-vocals.js';
import { SONG_ALIAS } from '../data/song-alias.js';
import { SONG_META } from '../data/song-meta.js';
import { table, listFor, sources, audioPath, track } from '../js/himusic.js';
import { readConst } from '../worker/src/hi-data.js';
import { musicDb, pickMusic, musicPart, musicText, findSongs, MUSIC_TOOL, PICK, CTRL } from '../worker/src/hi-music.js';

let fail = 0;
const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); if (!c) fail++; };
const src = readFileSync(new URL('../data/hi-vocals.js', import.meta.url), 'utf8');

/* ---------- 曲目表 ---------- */
const T = table(HI_VOCALS, HI_OUTSIDE), all26 = Array.from({ length: 26 }, (_, i) => i + 1);
ok('Worker 的解析器讀得出同一份', JSON.stringify(readConst(src, 'HI_VOCALS')) === JSON.stringify(HI_VOCALS) && JSON.stringify(readConst(src, 'HI_OUTSIDE')) === JSON.stringify(HI_OUTSIDE));
ok('音源名不重複、格式安全', new Set(T.list.map(t => t.abn)).size === T.list.length && T.list.every(t => /^[\w-]+$/.test(t.abn)));
const few = all26.map(c => [c, listFor(T, c, 'a').length]);
ok('26 位角色的 Another Vocal 都有 15 首以上', few.every(x => x[1] >= 15), few.filter(x => x[1] < 15));
ok('四個分頁都有歌', all26.every(c => ['a', 'all', 's', 'v'].every(t => listFor(T, c, t).length)));
ok('面板不列還沒上線的', all26.every(c => listFor(T, c, 'all').every(t => t.at <= Date.now())));
const nameless = T.list.filter(t => t.type !== 'i' && t.type !== 'l' && t.singers.length !== t.chars.length).map(t => t.abn);
ok('演唱者都有名字', !nameless.length, nameless);

/* ---------- 網址 ---------- */
const s = sources(audioPath('an_0002_01'), 0, false), m = sources(audioPath('vs_11011_01'), 1, true);
ok('來源順序：sekai.best 日服 → 鏡像日服 → 台服', s[0] === 'https://storage.sekai.best/sekai-jp-assets/music/short/an_0002_01/an_0002_01_short.mp3' && s[1] === 'https://storage.pjsk.moe/sekai-jp-assets/music/short/an_0002_01/an_0002_01_short.mp3' && /sekai-tc-assets/.test(s[2]) && /pjsk\.moe\/sekai-tw-assets/.test(s[3]), s);
ok('台服獨佔曲先走台服目錄、iOS 先走鏡像', m[0] === 'https://storage.pjsk.moe/sekai-tw-assets/music/short/vs_11011_01/vs_11011_01_short.mp3', m);
ok('外來曲目：網址不採用、怪音源名不收', !track({ vocal_id: '../x' }) && !track({ vocal_id: 'a/b' }) && !track(null) && track({ vocal_id: 'an_0002_01', cover: 'https://evil.example/a.png' }).jkt === '');

/* ---------- 比對 ---------- */
const db = musicDb(HI_VOCALS, HI_OUTSIDE, SONG_ALIAS), now = Date.now(), R = (a, self = 11) => pickMusic(db, Object.assign({ action: 'play' }, a), { self, now, rand: () => .3 });
let r = R({});
ok('「放你的歌」＝自己的 Another Vocal', r.ok && r.exact && r.tracks.length === 1 && r.tracks[0].type === 'a' && r.tracks[0].chars.includes(11), r);
ok('26 位都放得出來', all26.every(c => { const z = R({}, c); return z.exact && z.tracks[0].chars.includes(c); }));
r = R({ char: ['akito', 'toya'] }); ok('合唱：剛好這兩位', r.exact && r.tracks[0].type === 'a' && r.tracks[0].chars.slice().sort().join() === '11,12', r);
r = R({ char: '彰人和杏' }); ok('角色寫成一句也認得', r.ok && r.tracks[0].chars.includes(11), r);
ok('「和」「司」在名字裡不會被拆壞', R({ char: ['天馬司'] }).tracks[0].chars.includes(13) && R({ char: 'MEIKO' }).tracks[0].chars.includes(25));
r = R({ char: ['akito', 'kanade'] }); ok('沒有合唱過：給接近的並說明', r.ok && !r.exact && /沒有東雲彰人、宵崎奏/.test(r.note), r);
r = R({ song: 'ロキ', char: ['len', 'kaito'] }); ok('指定歌名＋合唱', r.exact && r.tracks[0].vocal_id === 'an_0002_01', r);
ok('別名：roki、譯名、讀音、打錯字、《》', ['ROKI', '《ロキ》', 'ろき'].every(q => R({ song: q }).tracks[0].id === 2) && R({ song: '告诉你的世界' }).tracks[0].id === 1 && R({ song: 'tell yuor world' }).tracks[0].id === 1, ['ROKI', '《ロキ》', 'ろき', '告诉你的世界', 'tell yuor world'].map(q => (R({ song: q }).tracks[0] || {}).title));
ok('只對到名稱的一部分：照播但說明不是同名的歌', ['WITH', 'アイドル', 'one'].every(song => { const z = R({ song }); return z.ok && !z.exact && /沒有完全同名/.test(z.note); }) && R({ song: 'roki' }).exact);
r = R({ song: 'Ready Steady' }); ok('《Ready Steady》你唱的版本：優先自己', r.ok && r.exact && r.tracks[0].chars.includes(11), r);
r = R({ song: 'ロキ', char: ['akito'] }); ok('這首他沒唱：說明＋最接近的＋列出現有版本', r.ok && !r.exact && /沒有東雲彰人的版本/.test(r.note) && /現有版本/.test(r.note), r);
r = R({ song: 'ロキ', vocal: 'virtual' }); ok('指定版本', r.exact && r.tracks[0].type === 'v', r);
r = R({ song: '這首歌不存在啦啦啦' }); ok('找不到歌', !r.ok && !r.tracks.length && /找不到/.test(r.note), r);
r = R({ char: ['皮卡丘'] }); ok('不認得的角色回錯誤', !r.ok && r.error && /皮卡丘/.test(r.note), r);
r = R({ char: ['VBS'], count: 3 }); ok('團名：SEKAI ver. 三首不重複', r.tracks.length === 3 && new Set(r.tracks.map(t => t.id)).size === 3 && r.tracks.every(t => t.type === 's' && t.chars.some(c => c >= 9 && c <= 12)), r);
r = R({ count: 99 }); ok('最多 20 首', r.tracks.length === 20 || (r.tracks.length < 20 && /只有/.test(r.note)), r.tracks.length);
/* 日服先行：台服還沒有的歌也找得到、播得到，並講明；音檔走日服目錄。用自己做的列，不受台服之後上線影響 */
{ const J = HI_VOCALS.concat([[99001, 'テスト先行曲', 0, 120, 0, [['vs_9901_01', 'v', [21], 0, 2]]], [99002, 'テスト未来曲', 0, 120, 0, [['vs_9902_01', 'v', [21], Math.ceil(now / 36e5) + 48, 2]]]]), jd = musicDb(J, HI_OUTSIDE, SONG_ALIAS);
  let z = pickMusic(jd, { song: 'テスト先行曲' }, { self: 21, now }), t = z.tracks[0];
  ok('日服先行曲播得到並標明', z.ok && z.exact && t.jp === 1 && t.tw === 0 && /sekai-jp-assets/.test(t.cover) && /日服先行/.test(musicText(z)), z);
  ok('前端也認得，不會跑去台服目錄', track(t).jp === 1 && track(t).tw === 0 && table(J, HI_OUTSIDE).by.vs_9901_01.jp === 1);
  z = pickMusic(jd, { song: 'テスト未来曲' }, { self: 21, now }); ok('日服也還沒上線的不播', !z.ok && /還沒上線/.test(z.note), z);
  ok('台服已有的歌不標日服先行', !/日服先行/.test(musicText(R({ song: 'ロキ' })))); }
ok('曲目表收得到日服先行的歌', HI_VOCALS.some(r => r[5].every(v => v[4] === 2)) && HI_VOCALS.every(r => { const f = r[5].map(v => v[4] === 2 ? 1 : 0); return f.every((x, i) => !i || x >= f[i - 1]); }));
ok('控制動作不帶曲目', ['next', 'pause', 'stop'].every(x => { const z = R({ action: x }); return z.ok && !z.tracks.length && z.action === x; }) && R({ action: 'dance' }).error);
/* 用自己做的時間：把一個版本改成明天才上線 */
const V = JSON.parse(JSON.stringify(HI_VOCALS)), row = V.find(x => x[0] === 2)[5].find(v => v[0] === 'an_0002_01'); row[3] = Math.ceil(now / 36e5) + 24;
r = pickMusic(musicDb(V, HI_OUTSIDE, SONG_ALIAS), { action: 'play', song: 'ロキ', char: ['len', 'kaito'] }, { self: 11, now });
ok('還沒上線的版本不給，並說日期', r.ok && !r.exact && r.tracks[0].vocal_id !== 'an_0002_01' && /才上線/.test(r.note), r);
ok('那天到了就給', pickMusic(musicDb(V, HI_OUTSIDE, SONG_ALIAS), { song: 'ロキ', char: ['len', 'kaito'] }, { self: 11, now: now + 3 * 864e5 }).tracks[0].vocal_id === 'an_0002_01');
r = R({ song: 'ロキ', full: true }); const p = musicPart(r);
ok('PART 與給模型的文字', p.t === 'music' && p.full && track(p.tracks[0]).abn === p.tracks[0].vocal_id && /完整版/.test(musicText(r)) && !/https?:/.test(musicText(r)));
ok('封面網址在白名單主機', p.tracks.every(t => /^https:\/\/storage\.pjsk\.moe\/sekai-(jp|tw)-assets\/thumbnail\/music_jacket\/jacket_s_\w+\.webp$/.test(t.cover)));
ok('每首歌用自己的歌名找得到自己（或同名曲）', HI_VOCALS.every(x => { const h = findSongs(db, x[1])[0]; return h && (h.x.id === x[0] || h.p === 1); }), HI_VOCALS.filter(x => { const h = findSongs(db, x[1])[0]; return !h || (h.x.id !== x[0] && h.p !== 1); }).map(x => x[1]).slice(0, 5));
const PR = MUSIC_TOOL.input_schema.properties, acts = PR.action.enum;
ok('工具定義：動作跟程式認得的一致', MUSIC_TOOL.name === 'play_music' && acts.slice().sort().join() === PICK.concat(CTRL).sort().join(), acts);
ok('舊對話凍結的定義照樣能用：舊的動作與參數都還在', ['play', 'queue', 'next', 'pause', 'stop'].every(x => acts.includes(x)) && ['song', 'char', 'vocal', 'count', 'full'].every(k => PR[k]) && PR.vocal.enum.join() === 'another,sekai,virtual,any' && MUSIC_TOOL.input_schema.required.join() === 'action');

/* ---------- 用條件挑歌（多了 data/song-meta.js） ---------- */
const dm = musicDb(HI_VOCALS, HI_OUTSIDE, SONG_ALIAS, SONG_META), Q = (i, o) => pickMusic(dm, i, Object.assign({ self: 11 }, o)), comp = t => SONG_META[t.id][3] + '|' + (SONG_META[t.id][9] || '');
r = Q({ composer: 'DECO*27', count: 5 }); ok('作曲者：5 首都是他的，不重複', r.ok && r.tracks.length === 5 && r.tracks.every(t => comp(t).includes('DECO*27')) && new Set(r.tracks.map(t => t.id)).size === 5, r);
r = Q({ song: 'みきとP' }); ok('作曲者放在歌名欄也認得，並說明', r.ok && comp(r.tracks[0]).includes('みきとP') && /當成作曲者/.test(r.note), r);
r = Q({ composer: '不存在P' }); ok('找不到的作曲者：說沒有，不拿別人的頂', !r.ok && !r.error && !r.tracks.length && /沒有作曲者/.test(r.note), r);
r = Q({ song: 'ニーゴ' }); ok('團名放在歌名欄：放那一團的歌，不猜成別首', r.ok && r.tracks[0].title !== '1925' && r.tracks[0].chars.some(c => c >= 17 && c <= 20), r);
r = Q({ action: 'make_list', mood: 'chill', char: ['n25'], count: 8 }); ok('清單：心情＋團體，並說明是推估的', r.tracks.length > 3 && r.tracks.length <= 8 && r.tracks.every(t => t.bpm <= 125 && SONG_META[t.id][1].includes('n25')) && /推估/.test(r.note), r);
r = Q({ action: 'make_list', bpm: '170-200' }); ok('清單：BPM 範圍，沒給首數是 20 首', r.tracks.length === 20 && r.tracks.every(t => t.bpm >= 170 && t.bpm <= 200));
r = Q({ action: 'make_list', count: 999, bpm: '60-300' }); ok('清單最多 50 首', r.tracks.length === 50);
r = Q({ ids: [2, 1, 99999999, 2] }); ok('指定編號：照順序、去重複，不在表裡的略過並說幾首', r.tracks.map(t => t.id).join() === '2,1' && /略過 1 首/.test(r.note), r);
ok('條件看不懂回錯誤', Q({ mood: 'x' }).error && Q({ bpm: 'abc' }).error && R({ composer: 'kz' }).error);
ok('前端做完的結果蓋過「選到了」', (x => x.ok === false && x.code === 'blocked' && /當成作曲者；被擋/.test(x.note) && !x.playing)(JSON.parse(musicText(Q({ song: 'みきとP' }), { ok: false, code: 'blocked', note: '被擋' }))));


if (process.argv.includes('--net')) {
  const bad = [];
  await Promise.all(all26.map(async c => { const t = listFor(T, c, 'a')[0], z = await fetch(sources(audioPath(t.abn), t.tw, true)[0], { headers: { range: 'bytes=0-1' } }).catch(() => null); if (!z || !z.ok) bad.push(c + ':' + t.abn); }));
  ok('26 位角色的第一首載得到音檔', !bad.length, bad);
}
console.log(fail ? fail + ' 項失敗' : '全部通過'); process.exit(fail ? 1 : 0);
