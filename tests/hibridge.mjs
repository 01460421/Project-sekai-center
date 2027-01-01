// hi 的工具橋接（/app.html?hibridge=1 ＋ js/hibridge.js）：唯讀、只收白名單、不跑主程式的開機，配隊只用已上線的卡。
// 本機：python3 -m http.server 8765 之後 node tests/hibridge.mjs（需要 playwright 與 Chromium；配隊要連得到 GitHub 的遊戲主資料）
import { createRequire } from 'node:module';
import { HI_TOOLS } from '../js/hitools.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ORIGIN = process.env.ORIGIN || 'http://127.0.0.1:8765', px = process.env.HTTPS_PROXY;
const b = await pw.chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), ...(px ? { proxy: { server: px, bypass: '127.0.0.1' } } : {}) });
const c = await b.newContext({ ignoreHTTPSErrors: !!px, serviceWorkers: 'block' }), p = await c.newPage(), reqs = [], errs = [];
p.on('request', q => reqs.push(q.method() + ' ' + q.url())); p.on('pageerror', e => errs.push(e.message));
let fail = 0; const ok = (n, v, x) => { console.log((v ? 'ok   ' : 'FAIL ') + n + (v || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 300))); if (!v) fail++; };

await c.route('**/hibridge-parent.html', r => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
await p.goto(ORIGIN + '/hibridge-parent.html');
/* 持卡：1218 實乃理…五張四星（bitmap→base64，同 js/app.js 的 ownCode），專精都記 0 */
await p.evaluate(() => { const ids = [1218, 938, 665, 483, 161], u = new Uint8Array((1218 >> 3) + 1); ids.forEach(i => { u[i >> 3] |= 1 << (i & 7); }); localStorage.setItem('sekai-cards-own', btoa(String.fromCharCode(...u))); localStorage.setItem('sekai-cards-lv', JSON.stringify(Object.fromEntries(ids.map(i => [i, [0, 1]])))); localStorage.setItem('sekai-srv-split', '1'); });
const before = await p.evaluate(() => JSON.stringify(localStorage));
const tools = await p.evaluate(() => new Promise((yes, no) => {
  const wait = {}; window.call = (name, input) => new Promise(done => { const id = 't' + Math.random(); wait[id] = done; f.contentWindow.postMessage({ hi: 1, type: 'run', id, name, input }, location.origin); });
  addEventListener('message', e => { const d = e.data; if (!d || d.hi !== 1) return; if (d.type === 'ready') yes(d.tools); else if (wait[d.id]) wait[d.id](d); });
  const f = document.createElement('iframe'); f.src = '/app.html?hibridge=1'; document.body.append(f); window.f = f; setTimeout(() => no(new Error('沒有就緒')), 20000);
}));
const call = async (n, i = {}) => { const r = await p.evaluate(([a, x]) => window.call(a, x), [n, i]); return Object.assign(r, { out: JSON.parse(r.output) }); };
ok('就緒，回報的就是 where:browser 的工具', tools.join() === HI_TOOLS.filter(t => t.where === 'browser').map(t => t.name).join());
for (const n of ['set_my_uid', 'create_watch', 'schedule_task', 'site_data', '__proto__', 'constructor']) ok('擋下 ' + n, (await call(n, { uid: '1' })).is_error === true);
ok('參數名稱打錯會說有哪些', /可用的有/.test((await call('get_songs', { title: 'x' })).out.error));
ok('型別與可用值會檢查', (await call('browse_cards', { rarity: 4 })).is_error && (await call('song_efficiency', { sort_by: 'x' })).is_error);
ok('歌名：譯名與羅馬拼音', (await call('get_songs', { q: 'senbonzakura' })).out.songs[0].id === 110);
ok('教學：整句問得到', (await call('search_tutorial', { q: '新手第一週要做什麼' })).out.count > 0);
const all = (await call('get_collection_rate')).out.overall;
ok('收集率分母不含未上線的卡', all.owned === 5 && all.total === (await call('browse_cards', { limit: 1 })).out.library_total, all);
ok('日服是另一份，不動使用者的伺服器設定', (await call('get_collection_rate', { server: 'jp' })).out.overall.total > all.total);
{ /* 只走「/」的圖、站上圖表、歷屆榜線的伺服器 */
  const D = (o) => call('draw_chart', o), first = r => (r.chart.blocks.find(b => b.t === 'bars') || { v: [{}] }).v[0].t, seq = []; for (const s of ['tw', 'jp', 'tw', 'jp']) { const r = await D({ chart: 'history', tier: 100, server: s }); seq.push(r.chart ? first(r) + r.chart.sub.slice(0, 2) : r.output); }
  ok('台、日、台、日問歷屆榜線，兩份不互相蓋掉', seq[0] === seq[2] && seq[1] === seq[3] && seq[0] !== seq[1] && /台服$/.test(seq[0]) && /日服$/.test(seq[1]), seq);
  ok('新代號的參數自己驗', [{ chart: 'grow', arg: 5 }, { chart: 'grow', rar: 5 }, { chart: 'crank', from: 1.5 }, { chart: 'grow', evil: 1 }, { chart: '__proto__' }, { chart: 'today' }, { chart: 'grow', arg: 'x'.repeat(41) }].length === (await Promise.all([{ chart: 'grow', arg: 5 }, { chart: 'grow', rar: 5 }, { chart: 'crank', from: 1.5 }, { chart: 'grow', evil: 1 }, { chart: '__proto__' }, { chart: 'today' }, { chart: 'grow', arg: 'x'.repeat(41) }].map(D))).filter(r => r.is_error).length);
  const z = await D({ chart: 'zone', zone: 'rewards' }), y = await D({ chart: 'zone', zone: 'rewards', event_id: 189 }); ok('站上圖表帶接續指令；指定期數不畫成本期', z.chart.q === '/活動排名獎勵' && z.chart.next.length > 0 && y.is_error && y.chart.kind !== 'zone' && y.out.next[0][1] === '/獎勵 189', [z.chart, y.out]);
  const m = await D({ chart: 'mycards', arg: '' }), l = await D({ chart: 'mycards', arg: '缺卡' }), i = await D({ chart: 'mine' }); ok('我的卡：有勾過就給收集率與缺卡；沒綁 ID 給說明圖', m.chart.blocks[0].v[0][1] === 5 && m.chart.blocks[1].rows[0][1] === '5' && l.chart.blocks[0].v.length === 12 && i.chart.blocks[0].t === 'empty', [m.chart && m.chart.blocks, l.output, i.chart]);
}
ok('沒綁 ID 說清楚並附連結', /綁定/.test((await call('get_my_status')).out.error));
{ /* 車隊：橋接裡用真的 carApi，機器人是假的 */
  let reply = { guilds: [] }, st = 200; const G = 'https://games.project-sekai-center.com', seen = [];
  await c.route(G + '/car/api/**', r => { const q = r.request(); seen.push(q.method() + ' ' + new URL(q.url()).pathname + new URL(q.url()).search); return r.fulfill({ status: st, headers: { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true' }, contentType: 'application/json', body: JSON.stringify(reply) }); });
  reply = { error: 'need_login' }; st = 401; const no = await call('car_read', { what: 'teams' }); ok('車隊：沒登入說清楚並附連結', no.is_error && no.out.code === 'need_login' && /\/me\/account$/.test(no.out.links[0].url), no.out);
  reply = { guilds: [{ gid: '123456789012345678', name: '菜根', role: 'admin', cars: [{ no: 1, name: '一車' }] }] }; st = 200; const yes = await call('car_read', { what: 'teams' });
  ok('車隊：列得出來、沒有編號、只有 GET', !yes.is_error && yes.out.teams[0].name === '菜根' && !/1234567/.test(yes.output) && seen.length === 2 && seen.every(x => x === 'GET /car/api/car/me'), [yes.out, seen]); await c.unroute(G + '/car/api/**'); }
const up = await p.evaluate(async () => { const w = document.querySelector('iframe').contentWindow, m = await w.eval("import(scData('cards-extra.js'))"); return Object.fromEntries(Object.entries(m.CARD_EXTRA).map(([k, v]) => [k, v[1] * 1000])); });
const ep = (await call('calc_event_points', { mode: 'solo', power: 300000, bonus: 300 })).out, ep3 = (await call('calc_event_points', { mode: 'solo', power: 300000, bonus: 300, energy: 3 })).out;
ok('沒指定火數用 5 火（25 倍），有指定照指定', ep.boost_energy === 5 && ep.boost_multiplier === 25 && ep3.boost_energy === 3 && ep3.boost_multiplier === 15, [ep, ep3]);
ok('效率排行也用 5 火', (await call('song_efficiency', { limit: 1 })).out.boost_energy === 5);
const deck = await call('optimize_deck');
if (deck.is_error) console.log('略過   配隊：' + deck.out.error);   // 連不到遊戲主資料
else {
  const end = Date.now() + 15 * 864e5;
  ok('配隊的活動 P 用 5 火', deck.out.settings.energy === 5 && deck.out.settings.boost_multiplier === 25, deck.out.settings);
  ok('最佳配隊：五張、都已上線、附隊伍卡片列', deck.team && deck.team.cards.length === 5 && deck.team.cards.every(x => up[x.id] <= end) && deck.team.cards.filter(x => x.leader).length === 1 && deck.team.total.ep > 0, deck.team);
  const mine = await call('optimize_deck', { only_my_cards: true });
  ok('只用持有的卡：專精照記錄算加成', mine.team.cards.map(x => x.id).sort().join() === '1218,161,483,665,938' && mine.team.cards.every(x => x.mr === 0) && mine.team.total.bonus < deck.team.total.bonus, mine.team);
}
ok('沒有寫入 localStorage', await p.evaluate(() => JSON.stringify(localStorage)) === before);
ok('沒有介面，也沒跑主程式的開機', await p.evaluate(() => !document.querySelector('iframe').contentDocument.querySelector('x-dc,#boot,main')));
ok('沒有任何 POST（遙測、心跳、榜線回報）', !reqs.some(q => /^POST/.test(q)), reqs.filter(q => /^POST/.test(q)));
ok('別的頁面直接開不會變成橋接', await (async () => { const q = await c.newPage(); await q.goto(ORIGIN + '/app.html?hibridge=1', { waitUntil: 'domcontentloaded' }); return q.evaluate(() => !!document.querySelector('#boot,main')); })());
ok('沒有程式錯誤', !errs.length, errs);
await b.close(); console.log(fail ? fail + ' 項沒過' : '全部通過'); process.exit(fail ? 1 : 0);
