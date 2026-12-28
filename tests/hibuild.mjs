// 即時圖與主資料圖的計算（js/hichart-build.js、js/hichart-more.js）：固定假資料、固定時鐘，逐題核對數字。
// 用法：node tests/hibuild.mjs；主資料那一段要連得到遊戲主資料，或用 MASTER=資料夾（裡面有 <表名>.json）；都沒有就略過那一段
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os'; import { join } from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { execFileSync } from 'node:child_process';
import { cleanSpec } from '../worker/src/hi-chart.js';
const root = fileURLToPath(new URL('../', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'hibuild-')), url = p => pathToFileURL(p).href;
/* 瀏覽器用的絕對路徑換成檔案位址再載入 */
for (const f of ['hicmd', 'hichart-more', 'hichart-build']) writeFileSync(join(tmp, f + '.mjs'), readFileSync(root + 'js/' + f + '.js', 'utf8').replace(/'\/js\/([\w-]+)\.js\?v=\w+'/g, (_, n) => "'" + url(join(tmp, n + '.mjs')) + "'"));
globalThis.self = globalThis; self.scData = n => url(root + 'data/' + n);
const { build, link } = await import(url(join(tmp, 'hichart-build.mjs')));
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 500))); if (!c) fail++; };
const H = 3600, real = Date.now, NOW = 1798420800; let clock = NOW; Date.now = () => clock * 1000;   // 2026-12-28 09:20 台灣時間
const iso = t => new Date(t * 1000).toISOString(), J = o => ({ ok: true, status: 200, json: async () => o }), no = s => ({ ok: false, status: s, json: async () => ({}) });
/* 一位玩家：games 是 [秒, 得分, 名次]，num 是名單以外的 ID */
const trace = (t0, s0, r0, games) => { const T = { t0, s0, r0, dt: [], ds: [], dr: [], n: games.length + 1 }; let t = t0, r = r0; games.forEach(g => { T.dt.push(g[0] - t); T.ds.push(g[1]); T.dr.push(g[2] - r); t = g[0]; r = g[2]; }); return T; };
const total = T => T.s0 + T.ds.reduce((a, b) => a + b, 0), run = (a, b, step, pt, rank) => { const o = []; for (let t = a; t <= b; t += step) o.push([t, typeof pt === 'function' ? pt(o.length) : pt, rank]); return o; };
/* W：{ s, e, list:[[名次, 分數, 名字, 紀錄]], snaps, border }；past：各期 */
function app(W, o = {}) {
  const get = (jp, ev, what) => { const w = ev === 'live' ? (jp ? W.jp : W) : (W.past || {})[ev]; if (!w) return no(502); const base = { id: w.id || 190, name: w.name || '測試活動', event_type: 'marathon', start_at: iso(w.s), aggregate_at: iso(w.e) };
    if (what === 'top100') return J({ ...base, player_top_100_rankings: w.list.map(x => ({ rank: x[0], score: x[1], name: x[2] || '玩家' + x[0], user_id: 'u' + x[0], last_1h_stats: x[4] ? { speed: x[4] } : null })) });
    if (what === 'border') return w.border ? J({ ...base, player_border_rankings: w.border.map(x => ({ rank: x[0], score: x[1] })) }) : no(502);
    const id = decodeURIComponent(what.slice(5)), x = w.list.find(y => 'u' + y[0] === id) || (w.extra || []).find(y => y[5] === id); if (!x || !x[3]) return no(404); return J({ ...base, tracked: true, trace: x[3], fetched_at: clock, current: { rankData: { score: total(x[3]), rank: x[0] }, userData: { name: x[2] || '玩家' + x[0], cardId: 1300 } } }); };
  return { SRV: o.jp ? 'jp' : 'tw', GAMES_API: 'G', TDB: 'TW', TDB_SW: 'SW', state: { pid: o.pid || '' }, apiFetch: async () => o.profile || null, loadBorderDB: async () => { const w = {}; new Function('window', readFileSync(root + 'data/borders-db' + (o.jp ? '-jp' : '') + '.js', 'utf8'))(w); globalThis.BORDERS_DB = w.BORDERS_DB; },
    fetchT: async u => { let m = /^G\/snaps\?since=(\d+)/.exec(u); if (m) return J({ snaps: (W.snaps || []).filter(s => s[0] >= +m[1]).map(s => s.slice()) }); m = /^G\/haruki\/(jp\/)?event\/(\w+)\/(.+)$/.exec(u); if (m) return get(!!m[1], m[2], m[3]); return master(u); } };
}
const go = async (kind, input, W, o, tool) => { const r = await build(kind, Object.assign({ chart: kind }, input), app(W || {}, o), async (n, i) => (tool && tool[n] ? tool[n](i) : { error: '沒有' })); if (r.why) console.log('      ' + r.why); const s = r.spec; ok('  ' + kind + ' 格式', !!s && !!cleanSpec(s) && !/NaN|undefined|Infinity/.test(JSON.stringify(s)) && JSON.stringify(s).length < 9e4, s); (s.next || []).concat(s.q ? [['', s.q]] : []).forEach(x => { if (!/^\/[^\n]{1,59}$/.test(x[1]) || Array.from(x[0]).length > 16) ok('  指令格式', false, x); }); return r; };
const stat = (r, t) => { for (const b of r.spec.blocks) if (b.t === 'stats') { const x = b.v.find(y => y[0] === t); if (x) return x[1]; } }, block = (r, t) => r.spec.blocks.find(b => b.t === t), cmds = r => JSON.stringify([r.spec.next, r.spec.q]);
const S0 = NOW - 6 * 86400, E0 = NOW + 36 * H, ev = { s: S0, e: E0 }, rest = (n, a = 9e6) => Array.from({ length: n }, (_, i) => [i + 1, a - i * 1e4]);
const world = (x, more = []) => { const l = rest(100).map(y => more.find(z => z[0] === y[0]) || y); l[x[0] - 1] = x; return { ...ev, list: l, snaps: [] }; };

console.log('1 停 30 小時、名次不變'); {
  const T = trace(NOW - 60 * H, 1e6, 10, run(NOW - 60 * H + 120, NOW - 30 * H, 120, 20000, 10)), W = world([10, total(T), '甲', T]), r = await go('stops', { who: '10' }, W), p = await go('player', { who: '10' }, W);
  ok('停車 30 小時、在跑一半', stat(r, '停車總時長') === '1 天 6 小時' && stat(r, '停車') === '1 次' && stat(r, '在跑比例') === '50%' && r.info.all_stop_hours === 30, [r.spec.blocks[0], r.info]); ok('時間軸最後一段是停車到現在', block(r, 'pairs').v[0][0].endsWith('～現在') && block(r, 'gantt').rows.at(-1).s.at(-1)[2] === 'r', block(r, 'gantt').rows.at(-1));
  ok('近 3 小時沒得分收成一句', block(p, 'table').rows.length === 1 && /近 3 小時沒得分，停車 1 天 6 小時/.test(p.spec.foot), p.spec.foot);
}
console.log('2 離榜 20 小時後補回大跳分'); {
  const g = run(NOW - 40 * H, NOW - 22 * H, 150, 30000, 98).concat([[NOW - 2 * H, 9e6, 97]], run(NOW - 2 * H + 150, NOW, 150, 30000, 97)), T = trace(NOW - 40 * H - 150, 1e6, 98, g), W = world([97, total(T), '乙', T]);
  const r = await go('speed', { who: '97' }, W), d = await go('daily', { who: '97' }, W), c = await go('rounds', { who: '97' }, W), v24 = 48 * 30000 / 2;
  ok('24 小時時速不含補回', Math.abs(r.info.speed_24h - (win(g, 24) / 4)) < 9000 && stat(r, '近 1 小時') === '72.00萬', [r.info, v24]); ok('補回畫在另一欄', block(r, 'cols').v.reduce((a, x) => a + (x[2] || 0), 0) === 9e6 && /斜線/.test(r.spec.foot)); ok('每日也分開', block(d, 'bars').v.some(x => x.v2 === 9e6) && /離榜/.test(d.spec.foot)); ok('局數不含補回', c.info.rounds === g.length - 1 && /離榜期間約 \+900\.0萬/.test(c.spec.foot), c.spec.foot);
  function win(a, h) { return a.filter(x => x[0] > NOW - h * H && x[1] < 1e6).reduce((s, x) => s + x[1], 0); }
}
console.log('3 回榜 20 分鐘'); {
  const g = run(NOW - 30 * H, NOW - 4 * H, 120, 25000, 99).concat([[NOW - 1200, 3e6, 100]], run(NOW - 1080, NOW, 120, 25000, 100)), T = trace(NOW - 30 * H - 120, 1e6, 99, g), r = await go('player', { who: '100' }, world([100, total(T), '丙', T]));
  ok('時速只算有紀錄的 20 分鐘', block(r, 'table').rows[0][1] === '75.00萬' && block(r, 'table').rows[1][1] === '75.00萬', block(r, 'table').rows); ok('不推估結算並說明', stat(r, '推估結算') === '紀錄不足，不推估' && /只有 20 分紀錄/.test(r.spec.foot), r.spec.foot);
}
console.log('4 混打低倍與高倍'); {
  const g = run(NOW - 50 * H, NOW, 150, k => (k % 5 ? 900 : 24000), 95); g.splice(400, 24); g[400] = [g[400][0], 24000, 95]; const T = trace(NOW - 50 * H - 150, 1e6, 95, g), sc = 1e6 + g.slice(0, 400).reduce((a, x) => a + x[1], 0), snaps = Array.from({ length: 600 }, (_, k) => { const t = NOW - 50 * H + k * 300; let s = 1e6; g.forEach(x => { if (x[0] <= t) s += x[1]; }); return [t, [[1000, 5e5 + k]], [[9e6 + k, 'x'], [s, 'y']]]; });
  const W = world([95, total(T), '丁', T]); W.snaps = snaps; const r = await go('stops', { who: '95' }, W); ok('一小時沒打後的高倍局是停車，不是離榜', stat(r, '停車') === '1 次' && r.info.untracked === '0 分', [r.info, sc]);
}
console.log('5 快照 ID 中途換型'); {
  const n = 40, snaps = Array.from({ length: n }, (_, k) => [NOW - (n - 1 - k) * 300, [[200, 1e5 + k]], rest(100).map(x => [x[1] + (x[0] === 13 ? k * 9000 : 0) - (x[0] === 13 ? (n - 1) * 9000 : 0), k >= n - 2 ? 'u' + x[0] : '7' + String(x[0]).padStart(18, '0')]).sort((a, b) => b[0] - a[0])]), W = { ...ev, list: rest(100), snaps };
  const r = await go('speedtop', {}, W), o = await go('online', {}, W); ok('換型後時速仍算得出來', block(r, 'bars').v.length === 1 && block(r, 'bars').v[0].n.startsWith('T13') && Math.round(block(r, 'bars').v[0].v) === 108000, block(r, 'bars')); ok('在跑 1 人、其他休息', o.info.online === 1 && o.info.unknown === 0 && o.info.resting === 99, o.info);
  ok('link：整份換 ID 時用分數與名次接', link([[500, 'a'], [400, 'b'], [300, 'c']], [[500, 'x'], [420, 'y'], [300, 'z']], 300).r.join() === '0,1,2' && link([[500, 'a'], [400, 'b']], [[500, 'a'], [450, 'n'], [400, 'b']], 300).r.join() === '0,-1,1');
}
console.log('6 快照凍結'); {
  const n = 40, snaps = Array.from({ length: n }, (_, k) => [NOW - (n - 1 - k) * 300, [[200, 1e5], [1000, 5e4]], rest(100).map(x => [x[1] - (k < 10 ? 10 - k : 0), 'u' + x[0]])]), W = { ...ev, list: rest(100), snaps };
  for (const k of ['online', 'speedtop', 'heatup', 'borderspeed']) { const r = await go(k, {}, W); ok(k + ' 說停在哪裡，不畫成全員休息', r.spec.blocks.length === 1 && r.spec.blocks[0].t === 'empty' && r.spec.blocks[0].a === '全榜資料停在 12/28 06:55', r.spec.blocks); }
  const b = await go('borderline', { tier: 1000 }, W, 0, { get_borders: () => ({ rank_lines: [], tiers: [{ tier: 1000, projected_final: 9e4, range_p10_p90: [8e4, 1e5] }] }) }); ok('段位卡標出沒更新的時間', /停在 12\/28 06:55/.test(b.spec.foot) && stat(b, '近 1 小時') === '沒有更新' && block(b, 'line').brk.length === 1 && block(b, 'line').s[1].d === 1, b.spec.foot);
  const late = { ...W, snaps: snaps.map((s, k) => [s[0] - 1800, s[1], s[2].map(x => [x[0] + k, x[1]])]) }, z = await go('online', {}, late); ok('最新一筆超過 15 分鐘也要說', z.spec.blocks[0].t === 'empty' && /08:50/.test(z.spec.blocks[0].a), z.spec.blocks);
}
console.log('7 結算後 2 小時'); {
  const e = NOW - 2 * H, T = trace(e - 20 * H, 1e6, 5, run(e - 20 * H + 120, e, 120, 20000, 5)), W = { s: S0, e, border: [[200, 5e6], [500, 4e6], [1000, 3e6]], list: rest(100).map(x => (x[0] === 5 ? [5, total(T), '戊', T] : x)), snaps: [] };
  for (const k of ['online', 'speedtop', 'heatup', 'borderspeed']) { const r = await go(k, {}, W); ok(k + ' 說已結算並給前百', r.spec.blocks[0].t === 'empty' && /已經結算/.test(r.spec.blocks[0].a) && r.spec.next.some(x => x[1] === '/前百'), r.spec.blocks); }
  const f = await go('final', {}, W), p = await go('player', { who: '5' }, W); ok('預測改畫結算榜線', f.spec.title === '結算榜線' && block(f, 'table').rows.length === 7 && block(f, 'table').head.length === 2, f.spec); ok('標籤改成結算前', block(p, 'table').rows[0][0] === '結算前 1 小時' && p.spec.head.ago === '最終名次' && !stat(p, '推估結算'), p.spec.blocks);
}
console.log('8 過去期最後 11 小時沒打'); {
  const e = NOW - 9 * 86400, T = trace(e - 40 * H, 1e6, 4, run(e - 40 * H + 150, e - 11 * H, 150, 30000, 4).concat([[e + 1200, 5e5, 4]])), W = { ...ev, list: rest(100), past: { 189: { id: 189, s: e - 8 * 86400, e, list: rest(100).map(x => (x[0] === 4 ? [4, total(T) - 5e5, '己', T] : x)) } } }, r = await go('stops', { who: '4', event_id: 189 }, W), c = await go('chase', { who: '4', event_id: 189 }, W);
  ok('尾段算停車到結算', stat(r, '最長一次') === '11 小時' && block(r, 'pairs').v[0][0].endsWith('～結算'), block(r, 'pairs')); ok('指令帶著期數', r.spec.q === '/停車 4 第189期' && r.spec.next.every(x => /第189期$/.test(x[1])), r.spec.next); ok('追趕改成結算時的分差', c.spec.title === '結算時的前後名次' && block(c, 'table').head.length === 3, block(c, 'table').head);
  const o = await go('border', { event_id: 150 }, W), x = await go('top', { event_id: 150 }, W); ok('較早的期數改讀歷屆榜線', block(o, 'table').rows.length > 15 && /第 150 期/.test(o.spec.sub), o.spec.sub); ok('排名說查不到，不說沒有資料', /查不到第 150 期/.test(x.error), x.error);
}
console.log('9 台、日、台的歷屆榜線：在瀏覽器裡由橋接換資料，見 tests/hibridge.mjs');
console.log('三種作息的停車時數（合成資料）'); {
  // 每人：先打幾小時、停幾小時…最後打到現在；停車時數要等於設定的停留加總
  const plan = [[[10, 8], [12, 2.5]], [[6, 11], [9, 7], [8, 0.5]], [[20, 24], [4, 13]]], want = plan.map(p => p.reduce((a, x) => a + x[1], 0));
  const T = plan.map((p, n) => { let t = NOW - 90 * H, r = []; for (const [on, off] of p) { r = r.concat(run(t + 120, t + on * H, 120, 20000 + n * 500, n + 1)); t += (on + off) * H; } return trace(NOW - 90 * H, 1e6, n + 1, r.concat(run(t, NOW, 120, 20000 + n * 500, n + 1))); });
  const W = { s: NOW - 90 * H, e: NOW + 40 * H, list: rest(100, 5e7).map(x => (x[0] <= 3 ? [x[0], total(T[x[0] - 1]), '', T[x[0] - 1]] : x)), snaps: [] }, got = []; for (const k of [1, 2, 3]) got.push((await go('stops', { who: String(k) }, W)).info.all_stop_hours); ok('停車時數 ' + want.join('、') + ' 小時', got.every((g, n) => Math.abs(g - want[n]) < 0.15), got);
}
console.log('名字與指令'); {
  const T = trace(NOW - 5 * H, 1e6, 7, run(NOW - 5 * H + 120, NOW, 120, 20000, 7)), W = world([7, total(T), '<#36C>サフィ</color>', T], [[8, total(T) - 1, '<b></b>', T], [9, total(T) - 7, '1', T]]);
  const r = await go('player', { who: 'サフィ' }, W), t = await go('top', {}, W), m = await go('me', { who: '7' }, W), q = await go('player', { who: '"1"' }, W); ok('文字標記去掉、空的寫無名稱', r.spec.head.name === 'サフィ' && block(t, 'bars').v[7].n === '（無名稱）', block(t, 'bars').v.slice(6, 9)); ok('指令只有名次，沒有名字與 ID', !/サフィ|u7/.test(cmds(r)) && r.spec.q === '/玩家 7'); ok('分差寫落後與領先', stat(r, '領先下一名') === '1'); ok('自己在段位線上', !/超過 -|-0/.test(JSON.stringify(m.spec.blocks))); ok('名字是數字時加引號', q.spec.head.rank === 9, q.spec.head);
  const u = await go('me', {}, W); ok('沒綁 ID：說明圖與設定頁', /綁定/.test(u.error) && u.spec.blocks[0].t === 'empty' && u.spec.go[0][1] === '/me/account/settings'); ok('日服指令帶日服', (await go('top', { page: 2 }, { jp: W }, { jp: 1 })).spec.next.filter(x => !/日服$/.test(x[1])).length === 0);
}
console.log('我的檔案與持卡'); {
  const pf = { user: { userGamedata: { name: '測試', rank: 210 } }, totalPower: { totalPower: 321456 }, userDeck: { name: 'x', leader: 1300, member1: 1300, member2: 1301 }, userCards: [{ cardId: 1300, level: 60, masterRank: 3, specialTrainingStatus: 'done' }], userCharacters: [{ characterId: 6, characterRank: 88 }, { characterId: 17, characterRank: 45 }], userMusicDifficultyClearCount: [{ musicDifficultyType: 'master', liveClear: 300, fullCombo: 120, allPerfect: 9 }], userChallengeLiveSoloResult: { highScore: 2345678 } };
  const r = await go('mine', {}, {}, { pid: '7123456789012345678', profile: pf }), n = await go('mine', {}, {}); ok('隊伍、綜合力、角色等級、FC 與 AP', stat(r, '隊伍綜合力') === '321,456' && stat(r, '角色等級合計') === '133' && block(r, 'cards').v.length === 2 && block(r, 'cards').v[0].a === '堅定炙熱的心' && block(r, 'table').rows[0].join() === 'MASTER,300,120,9' && block(r, 'bars').v[0].t === '桐谷遙', r.spec.blocks); ok('圖上沒有玩家 ID，並說明沒有的項目', !/7123456789/.test(JSON.stringify(r)) && /水晶、推角/.test(r.spec.foot)); ok('沒綁定：說明圖', n.spec.blocks[0].t === 'empty' && n.spec.go.length === 1);
  const col = own => ({ get_collection_rate: () => ({ overall: { owned: own, total: 1284, missing: 1284 - own, pct: +(own / 12.84).toFixed(1) }, by_unit: [{ name: '25時', owned: own, total: 229, pct: 1 }], by_rarity: [{ rarity: '★4', owned: own, total: 649, pct: 1 }] }) }), z = await go('mycards', { arg: '' }, {}, {}, col(0)), y = await go('mycards', { arg: '' }, {}, {}, col(321)); ok('沒勾過卡不寫 0%', z.spec.blocks[0].t === 'empty' && /還沒有持卡紀錄/.test(z.spec.blocks[0].a) && !/0%/.test(JSON.stringify(z.spec))); ok('收集率', block(y, 'donut').mid === '25%', block(y, 'donut'));
}
/* ---------- 主資料：真的表，核對事先算過的值 ---------- */
const MS = {}; let net = true;
async function master(u) {
  const m = /^(?:TW|SW|https:\/\/raw\.githubusercontent\.com\/Sekai-World\/sekai-master-db-diff\/main)\/(\w+)\.json$/.exec(u); if (!m) return no(404); const jp = /^https/.test(u), dir = process.env.MASTER, f = dir && join(dir, (jp ? 'jp/' : 'tc/') + m[1] + '.json'), k = jp + m[1];
  if (!MS[k]) { if (f && existsSync(f)) MS[k] = JSON.parse(readFileSync(f, 'utf8')); else if (dir || !net) return no(404); else try { MS[k] = JSON.parse(execFileSync('curl', ['-sSf', '-m', '60', '--compressed', (jp ? 'https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main/' : 'https://raw.githubusercontent.com/Team-Haruki/haruki-sekai-tc-master/main/master/') + m[1] + '.json'], { maxBuffer: 1 << 28 })); } catch (e) { net = false; return no(503); } }
  return J(MS[k]);
}
if (!(await master('TW/eventItems.json')).ok) console.log('略過   主資料：連不到');
else {
  console.log('主資料'); let r;
  r = await go('evshop', { event_id: 190 }); ok('活動商店：190 期 19 項、換滿 304,000', stat(r, '全部換滿') === '304,000' && stat(r, '品項') === '19 項' && block(r, 'cards').v[0].q === '/卡 1304' && block(r, 'cards').v[0].c[0][1] === '5,000', r.spec.blocks);
  r = await go('evsong', { event_id: 190 }); ok('活動歌曲：190 期是 610', r.info.songs.join() === '610' && r.spec.next[0][1] === '/歌 610'); r = await go('evsong', { event_id: 999 }); ok('沒有的期數', /沒有第 999 期/.test(r.error)); r = await go('evshop', { event_id: 195 }); ok('還沒開始的期數不給內容', /還沒開始/.test(r.error), r.error);
  r = await go('odds', { arg: '872' }); if (/沒有這個/.test(JSON.stringify(r.spec))) console.log('略過   卡池 872 已不在主資料'); else { ok('機率：★4 3%、單張 0.4%、天井 300', stat(r, '單張 PU') === '0.4%' && stat(r, '★4 合計') === '3%' && stat(r, '天井') === '300 抽' && block(r, 'table').rows.at(-1).join() === '300 抽,70.0%,97.3%', r.spec.blocks); r = await go('odds', { arg: '873' }); ok('生日池：3%、天井 100', stat(r, '單張 PU') === '3%' && stat(r, '天井') === '100 抽', r.spec.blocks); }
  r = await go('odds', { arg: '1' }); ok('舊池沒有權重就說沒有', r.spec.blocks[0].t === 'empty');
  r = await go('grow', { arg: 'skill' }); ok('技能：★4 1,000／4,000／10,000、高級 40 本', block(r, 'table').rows[0].join() === '★4,1,000,4,000,10,000' && r.info.books === 40, r.info); r = await go('grow', { arg: 'level' }); ok('等級：60 級 930,400、19 本', r.info.exp60 === 930400 && r.info.books60 === 19, r.info);
  r = await go('grow', { arg: 'master' }); ok('專精：★4 +3,000、活動加成 10→25%、兩種素材分開列', r.info.star4_total_power === 3000 && block(r, 'table').rows[0].join() === '★4,10%,17.5%,25%' && r.info.star4_costs.join() === '心願碎片×2,000,心願純結晶×1' && /不加總/.test(r.spec.foot), r.info); r = await go('grow', { arg: 'episode', rar: 4 }); ok('劇情：後篇 4,000／1,200／120、+1,800', block(r, 'mats').rows[1][1].map(x => x[1]).join() === '×4,000,×1,200,×120' && block(r, 'mats').rows[1][2] === '+1,800', block(r, 'mats')); await go('grow', { arg: 'all' }); await go('grow', { arg: 'all', rar: 9 });
  r = await go('areaup', { arg: '星乃一歌' }); ok('區域道具：0→20 級總計', r.info.total.join() === '帥氣碎片×34400,帥氣寶石×9050,祈願水滴×55,夢想水晶球（藍）×10,金幣×5870000', r.info); r = await go('areaup', { arg: '星乃一歌', from: 15, to: 20 }); ok('只算 15→20 級', block(r, 'mats').rows.length === 5 && r.info.total[0] === '帥氣碎片×15000' && r.spec.q === '/區域道具 星乃一歌 15 20', r.info); await go('areaup', { arg: '初音未來' }); await go('areaup', { arg: '25時、Nightcord見。' }); await go('areaup', { arg: '帥氣' });
  r = await go('crank', {}); ok('角色等級：50 級封頂 5%、175 級 1,595', r.spec.blocks[0].v.startsWith('50 級封頂 5%') && r.info.exp_total === 1595 && r.info.cap_level === 50, r.info); r = await go('crank', { from: 1, to: 50 }); ok('1→50 級要 345', r.info.exp_range === 345);
  r = await go('chreward', {}); ok('挑戰獎勵：水晶 4,350、碎片 960', stat(r, '一位角色全拿水晶') === '4,350' && stat(r, '心願碎片') === '960' && /1,118,700/.test(r.spec.foot), r.spec.blocks[0]);
  r = await go('cmission', { arg: '宵崎奏' }); ok('角色任務：隊長 10～50,000、140 經驗', block(r, 'table').rows.some(x => x.join() === '當隊長通過 LIVE,10,50,000,140') && r.info.total_exp === 1320, r.info); r = await go('lmission', {}); ok('LIVE 任務：12,000 點、免費水晶 1,000', stat(r, '拿滿要') === '12,000 點' && stat(r, '免費水晶') === '1,000', r.spec.blocks[1]);
  r = await go('weather', {}); ok('天氣：滿月是月光石，沒寫機率數字', r.info.weathers.includes('滿月→月光石') && r.info.weathers.length === 9 && !/\d%/.test(JSON.stringify(r.spec)), r.info); r = await go('profile', { arg: '宵崎奏' }); ok('檔案：2月10日、154cm', block(r, 'hero').v.map(x => x[1]).join() === '2月10日,154cm,楠木ともり', block(r, 'hero')); r = await go('profile', { arg: '25時、Nightcord見。' }); ok('團體檔案四位', block(r, 'cards').v.length === 4);
  const eff = { song_efficiency: () => ({ interval_s: 50, inputs: { power: 25e4, bonus_pct: 250 }, songs: [{ id: 241, title: '日服先行', level: 26, length_s: 70, ep_per_hour: 7e5, event_points: 1 }, { id: 74, title: '独りんぼエンヴィー', level: 26, length_s: 74.8, ep_per_hour: 683654, event_points: 23700 }] }), get_boost_table: () => ({ overhead_s: 50, inputs: { power: 25e4, bonus_pct: 250 }, table: [0, 1, 5, 7].map(e => ({ boost_energy: e, ep_per_game: 4740 * e, ep_per_energy: e === 7 ? 3927 : e ? 4740 : null, ep_per_hour: 136731 * e, energy_per_hour: 29 * e })) }) };
  r = await go('songrank', { arg: 'MASTER' }, {}, {}, eff); ok('效率曲：不列台服沒有的歌', block(r, 'cards').v.length === 1 && block(r, 'cards').v[0].q === '/歌 74' && /固定開銷未計入/.test(r.spec.foot), r.spec.blocks); r = await go('fires', { arg: '74' }, {}, {}, eff); ok('吃火：每火 4,740', r.info.per_fire === 4740 && block(r, 'table').rows.length === 3);
  r = await go('gate', { unit: 'n25' }); ok('大門：40 級、+4.0%、按鈕分頁', r.info.max_level === 40 && /\+4\.0%/.test(r.spec.foot) && r.spec.next[0][1] === '/大門 25時 第1頁', r.spec.next); r = await go('gate', { unit: 'n25', page: 4 }); ok('大門第 4 頁是 31～40 級', block(r, 'mats').rows.map(x => x[0]).join().startsWith('Lv 31') && block(r, 'mats').rows.length === 10); r = await go('mats', {}); ok('素材：77 種', r.info.count === 77, r.info); { const c = r.spec.blocks.flatMap(b => b.v), f = n => c.find(x => x.a === n).b; ok('採集地點對得上', f('輕木材') === '★1 花田' && f('黏黏的樹液') === '★1 沙灘' && f('沉重木材') === '★1 草地', [f('輕木材'), f('黏黏的樹液')]); }
  r = await go('evshop', {}, {}, { jp: 1 }); ok('日服沒有獎勵檔時說明', /只有台服/.test(r.error)); r = await go('crank', {}, {}, { jp: 1 }); ok('日服角色等級上限 205', r.info.max === 205, r.info);
}
Date.now = real; rmSync(tmp, { recursive: true, force: true }); console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
