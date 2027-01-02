// 設定頁「班表」「時數」的資料整理（js/helper-board.js，純函式）：兩種來源轉成同一個形狀、動作轉成要送的請求、結果的統計、排序、日期。
// node tests/helper-board.mjs。名字都是編的。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo', 'helper-board']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
const B = globalThis.HelperBoard; let fail = 0;
const S = x => JSON.stringify(x), ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + S(x === undefined ? '' : x).slice(0, 600))); if (!c) fail++; };

/* ---- Discord：機器人的 board ---- */
const raw = { date: '2031-05-06', today: '2031-05-06', two: false, can_edit: true, hidden: false, pend_word: '待確認', runners: 1, seat_api: 1,
  days: [{ date: '2031-05-06', open: 2, miss: 3, gap: 2, pending: 1 }, { date: '2031-05-07', open: 1, miss: 0, gap: 0, pending: 0 }],
  rows: [{ date: '2031-05-06', hour: 20, span: '20-21', car_type: '蝦', locked: true, need: 1, past: false, cells: [{ uid: '1', name: 'Aoi', bonus: null, role: 'runner', pending: false }, { uid: '2', name: 'Mio', bonus: 3.9, role: 's6', pending: false }, { uid: '3', name: 'Ren', bonus: 3.8, role: 'pusher', pending: false }, null, { uid: '4', name: 'Yui', bonus: 3.7, role: 'pusher', pending: false }],
    wait: [{ uid: '5', name: 'Kai', bonus: 3.6, role: 'pusher', pending: false }, { uid: '6', name: 'Sora', bonus: 3.5, role: 'pusher', pending: true }] },
  { date: '2031-05-06', hour: 21, span: '21-22', car_type: '蝦', locked: false, need: 2, past: false, cells: [{ uid: '1', name: 'Aoi', role: 'runner' }, null, null, { uid: '3', name: 'Ren', role: 'pusher' }, { uid: '4', name: 'Yui', role: 'pusher' }], wait: [] }],
  members: [{ uid: '1', name: 'Aoi' }, { uid: '2', name: 'Mio' }], undo: [{ id: 'u1', at: '剛剛', who: 'Aoi', what: '鎖班' }] };
const b = B.fromNeko(raw);
ok(b.src === 'neko' && b.date === '2031-05-06' && b.edit && !b.two && b.pendWord === '待確認' && b.rows.length === 2 && b.members.length === 2, 'Discord：基本欄位', b);
ok(S(b.rows[0].seats.map(s => s.pos + ':' + (s.empty ? '-' : s.name))) === S(['p1:Aoi', 'p2:Mio', 'p3:Ren', 'p4:-', 'p5:Yui']) && b.rows[0].key === '20:00' && b.rows[0].locked && b.rows[0].need === 1, 'Discord：五個位子照 P1–P5，空位標出來', b.rows[0].seats);
ok(S(b.rows[0].wait.map(w => w.name)) === S(['Kai']) && S(b.rows[0].pend.map(w => w.name)) === S(['Sora']) && b.rows[0].pendN === 1 && b.rows[1].pendN === 0, 'Discord：候補與待確認分開', b.rows[0]);
ok(B.fromNeko(null) === null && B.fromNeko({}) === null && B.fromNeko(undefined) === null, '回應裡沒有班表（舊版機器人）→ null');
{ const r = JSON.parse(S(raw)); r.two = true; r.can_edit = false; r.pend_word = '等排班'; const t = B.fromNeko(r); ok(t.two && !t.edit && t.pendWord === '等排班', '接了對方的班表：two、不能改、叫等排班'); }
{ const r = JSON.parse(S(raw)); r.hidden = true; r.can_edit = false; delete r.members; delete r.undo; r.rows[0].cells[2] = { uid: '', name: '已報名', bonus: null, role: 'pusher', pending: false }; const t = B.fromNeko(r);
  ok(t.hidden && t.rows[0].seats[2].name === '已報名' && !t.rows[0].seats[2].uid && S(t.members) === '[]', '成員＋隱藏名字：別人是「已報名」、沒有名冊'); }
const td = B.todo(b); ok(td.miss === 3 && td.gap === 2 && td.pend === 1 && td.gapDate === '2031-05-06' && td.pendDate === '2031-05-06', '首頁要看的事：缺幾位、幾個時段、幾筆待確認、最近是哪天', td);
ok(B.firstOf(b, 'gap') === 20 && B.firstOf(b, 'pend') === 20, '缺人、待確認的第一個時段', [B.firstOf(b, 'gap'), B.firstOf(b, 'pend')]);
ok(B.todo(null).miss === 0 && B.todo(null).gap === 0, '沒有班表時不會壞');

/* ---- QQ 群：原本的 /state 與 /history ---- */
const st = { today: '2031-05-06', role: 'admin', days: [{ date: '2031-05-06', rows: [{ hour: '20:00', car_type: '蝦', locked: false, manual: false, seats: [{ pos: 'p2', name: 'Mio', role: 's6', bonus: 3.9 }, { pos: 'p3', name: 'Ren', role: 'pusher', bonus: 3.8 }, { pos: 'p4', name: null }, { pos: 'p5', name: null }], applicants: 4, waitlist: ['Kai'], p1: { name: 'Aoi' } }] }, { date: '2031-05-07', rows: [] }] };
const q = B.fromState(st, '2031-05-06', true);
ok(q.src === 'qq' && q.edit && q.rows.length === 1 && S(q.rows[0].seats.map(s => s.pos + ':' + (s.empty ? '-' : s.name))) === S(['p1:Aoi', 'p2:Mio', 'p3:Ren', 'p4:-', 'p5:-']) && q.rows[0].need === 2 && q.rows[0].hour === 20, 'QQ 群：P1 從 p1 欄來，位子照 P1–P5', q.rows[0]);
ok(S(q.rows[0].wait.map(w => w.name)) === S(['Kai']) && q.rows[0].pendN === 1 && q.rows[0].pend.length === 0, 'QQ 群：還沒排上的只有人數（報名數 − 坐著的 − 候補）', q.rows[0]);
ok(q.days.length === 1 && q.days[0].miss === 2 && q.days[0].gap === 1 && q.days[0].pending === 1 && q.days[0].open === 1, 'QQ 群：每天的摘要自己算，沒開班的日子不列', q.days);
ok(!B.fromState(st, '2031-05-06', false).edit && B.fromState(null, '2031-05-06', true) === null && B.fromState({ error: 'x' }, '', true) === null, 'QQ 群：成員不能改；沒有資料 → null');
{ const h = B.fromState(st, '2031-05-01', true, { date: '2031-05-01', rows: st.days[0].rows }); ok(h.date === '2031-05-01' && h.rows.length === 1 && h.rows[0].past && h.rows[0].need === 0, 'QQ 群：過去的日期用 /history，整天標成已結束', h.rows[0]); }

/* ---- 動作 → 要送的請求 ---- */
const D = '2031-05-06', R = (s, a, x) => B.reqs(s, a, x);
ok(S(R('neko', 'open', { date: D, hours: ['20:00', '21:00'] })) === S([{ post: { action: 'run_open', by_date: { [D]: ['20:00', '21:00'] } } }]), 'Discord 開班：一次送整段');
ok(S(R('neko', 'close', { date: D, hour: '20:00' })) === S([{ post: { action: 'run_close', by_date: { [D]: ['20:00'] } } }]), 'Discord 砍一班');
ok(S(R('neko', 'add', { date: D, hour: '20:00', uid: '5', role: 's6' })) === S([{ post: { action: 'shift_add', by_date: { [D]: ['20:00'] }, uid: '5', role: 's6' } }]) && R('neko', 'add', { date: D, hour: '20:00', uid: '5' })[0].post.role === 'pusher', 'Discord 代報：帶那個人，預設推手');
ok(S(R('neko', 'remove', { date: D, hour: '20:00', uid: '5' })) === S([{ post: { action: 'shift_cancel', by_date: { [D]: ['20:00'] }, uid: '5' } }]), 'Discord 移除＝取消他的報名');
ok(S(R('neko', 'lock', { date: D, hour: '20:00', on: true })) === S([{ post: { action: 'lock', date: D, hours: ['20:00'], on: true } }]) && S(R('neko', 'lock', { date: D, hour: '20:00', on: false, reason: '換人' })[0].post) === S({ action: 'lock', date: D, hours: ['20:00'], on: false, reason: '換人' }), 'Discord 鎖、解鎖（有原因才帶）');
ok(S(R('neko', 'put', { date: D, hour: '20:00', pos: 'p4', uid: '5', name: 'Kai' })) === S([{ post: { action: 'seat_put', date: D, hour: '20:00', pos: 'p4', uid: '5' } }]) && S(R('neko', 'swap', { date: D, hour: '20:00', pos: 'p4', from: 'p3', uid: '3', name: 'Ren' })) === S([{ post: { action: 'seat_put', date: D, hour: '20:00', pos: 'p4', uid: '3' } }]), 'Discord 排位與對調都是 seat_put');
ok(S(R('neko', 'change', { date: D, hour: '20:00', pos: 'p3', old: '3', uid: '5', name: 'Kai' })) === S([{ post: { action: 'seat_swap', date: D, hour: '20:00', old: '3', uid: '5' } }]), 'Discord 換人是 seat_swap');
ok(S(R('neko', 'bench', { date: D, hour: '20:00', pos: 'p3' })) === '[]', 'Discord 沒有「移到候補」');
ok(S(R('neko', 'confirm', { date: D, hour: '22:00' })) === S([{ post: { action: 'seat_ok', date: D, hours: ['22:00'] } }]) && S(R('neko', 'confirm', { date: D })) === S([{ post: { action: 'seat_ok', date: D } }]), 'Discord 確認報名：seat_ok，可以只確認一個時段');
ok(S(R('qq', 'open', { date: D, hours: ['20:00', '21:00'] })) === S([{ path: '/run', body: { hour: '20:00', action: 'mark', date: D } }, { path: '/run', body: { hour: '21:00', action: 'mark', date: D } }]) && R('qq', 'close', { date: D, hour: '20:00' })[0].body.action === 'unmark', 'QQ 群開班、砍班：一格一次');
ok(S(R('qq', 'put', { date: D, hour: '20:00', pos: 'p4', uid: '5', name: 'Kai' })) === S([{ path: '/swap', body: { hour: '20:00', pos: 'p4', new: 'Kai', date: D } }]) && S(R('qq', 'swap', { date: D, hour: '20:00', pos: 'p4', from: 'p3', name: 'Ren' })[0].body) === S({ hour: '20:00', pos: 'p4', new: 'Ren', swap_from: 'p3', date: D }) && R('qq', 'bench', { date: D, hour: '20:00', pos: 'p3' })[0].body.new === '', 'QQ 群排位、對調、移到候補：/swap 帶名字');
ok(S(R('qq', 'add', { date: D, hour: '20:00', uid: '5' })) === S([{ path: '/signup', body: { hours: ['20:00'], uid: '5', action: 'add', role: 'pusher', date: D } }]) && R('qq', 'remove', { date: D, hour: '20:00', uid: '5' })[0].body.action === 'cancel', 'QQ 群代報、取消：/signup 帶那個人');
ok(S(R('qq', 'lock', { date: D, hour: '20:00', on: false })) === S([{ path: '/batch', body: { action: 'lock', hours: ['20:00'], value: false, date: D } }]) && S(R('qq', 'confirm', { date: D })) === S([{ path: '/cmd', body: { cmd: '/确认 5/6', date: D } }]), 'QQ 群鎖班；確認報名走管理指令');
ok(!S([R('neko', 'open', { date: D, hours: ['20:00'] }), R('qq', 'put', { date: D, hour: '20:00', pos: 'p4', name: 'Kai' })]).match(/room|token|"t"/), '送出去的內容沒有房號、沒有連結');

/* ---- 結果的統計 ---- */
ok(S(B.tally([{ ok: true, done: ['x'], skip: [], undo: 'u9' }])) === S({ ok: 1, bad: [], undo: 'u9', all: 1 }), '成功一筆、帶復原代號');
ok(S(B.tally([{ ok: true, done: ['a'], skip: [{ slot: D + ' 23:00', why: '本來就沒有' }] }]).bad) === S(['23:00 本來就沒有']), '部分成功：沒成功的帶時段與原因');
{ const t = B.tally([{ ok: false, done: [], skip: [{ slot: D + ' 23:00', why: '倍率沒有到門檻' }] }, { err: '這一班已經結束了' }, { ok: false, msg: '沒有可以改的' }, null]); ok(t.ok === 0 && S(t.bad) === S(['23:00 倍率沒有到門檻', '這一班已經結束了', '沒有可以改的', '沒有成功']) && t.all === 4, '全部失敗：每筆的原因都留著', t); }
ok(B.tally([{ ok: true, undo: [1, 2] }]).undo === '', '復原代號不是字串就不當真');

/* ---- 時數 ---- */
const hl = { from: '', to: '', weight: 'S6 ×2', all: true, first: '2031-05-01', last: '2031-05-07', rows: [
  { uid: '1', name: 'Aoi', push: 0, s6: 0, run: 9, weighted: 0, plan_push: 0, plan_s6: 0, plan_run: 12, plan_weighted: 0 },
  { uid: '2', name: 'Mio', push: 2, s6: 3, run: 0, weighted: 8, plan_push: 2, plan_s6: 5, plan_run: 0, plan_weighted: 12 },
  { uid: '3', name: 'Ren', push: 7.5, s6: 0, run: 0, weighted: 7.5, plan_push: 14, plan_s6: 0, plan_run: 0, plan_weighted: 14 }] };
const H = B.hoursOf(hl);
ok(H.weight === 'S6 ×2' && H.all && H.rows.length === 3 && S(H.rows[1].done) === S({ push: 2, s6: 3, run: 0, weighted: 8 }) && S(H.rows[1].plan) === S({ push: 2, s6: 5, run: 0, weighted: 12 }), '時數：已完成與含預計各一組', H.rows[1]);
ok(B.hoursOf(null) === null && B.hoursOf({}) === null, '回應裡沒有時數（舊版機器人）→ null');
const names = (k, m, up) => B.sortHours(H.rows, k, m, up).map(r => r.name).join('');
ok(names('weighted', 'done') === 'MioRenAoi' && names('weighted', 'plan') === 'RenMioAoi' && names('weighted', 'done', true) === 'AoiRenMio', '照加權合計排：已完成與含預計順序不同，可以反過來', [names('weighted', 'done'), names('weighted', 'plan')]);
ok(names('run', 'done') === 'AoiMioRen' && names('name', 'done') === 'AoiMioRen' && names('name', 'done', true) === 'RenMioAoi' && names('s6', 'plan') === 'MioAoiRen' && H.rows.map(r => r.name).join('') === 'AoiMioRen', '照開車、名字、S6 排；原本的順序不會被動到');
const J = B.joinShifts([{ date: D, hour: 20, seat: 'P3', kind: 'push', done: true }, { date: D, hour: 21, seat: 'P3', kind: 'push', done: true }, { date: D, hour: 22, seat: 'P2', kind: 's6', done: true }, { date: D, hour: 23, seat: 'P2', kind: 's6', done: false }, { date: '2031-05-07', hour: 0, seat: 'P2', kind: 's6', done: false }]);
ok(S(J.map(x => [x.date, x.from, x.to, x.seat, x.done])) === S([[D, 20, 22, 'P3', true], [D, 22, 23, 'P2', true], [D, 23, 24, 'P2', false], ['2031-05-07', 0, 1, 'P2', false]]), '他的班：連著、同位子、同狀態的併成一段', J);

/* ---- 日期與時段 ---- */
ok(S(B.range(20, 24)) === S(['20:00', '21:00', '22:00', '23:00']) && S(B.range(23, 2)) === S(['23:00', '00:00', '01:00']) && B.range(5, 5).length === 24, '時段範圍：可以跨過午夜；起迄一樣＝整天', [B.range(23, 2), B.range(5, 5).length]);
ok(B.spans(['20:00', '21:00', '23:00']) === '20–22、23–24' && B.span(20, 21) === '20–21', '時段寫成 20–22', B.spans(['20:00', '21:00', '23:00']));
ok(B.day('2031-05-06', '2031-05-06') === '今天 5/6（二）' && B.day('2031-05-07', '2031-05-06') === '明天 5/7（三）' && B.day('2031-05-09', '2031-05-06') === '5/9（五）', '日期的寫法', [B.day('2031-05-06', '2031-05-06'), B.day('2031-05-09', '2031-05-06')]);
ok(B.addDays('2031-12-31', 1) === '2032-01-01' && B.addDays('2032-03-01', -1) === '2032-02-29' && B.addDays('x', 1) === '', '加減天數跨年、閏年');
ok(B.okRange('2031-05-01', '2031-05-01') && !B.okRange('2031-05-02', '2031-05-01') && !B.okRange('', '2031-05-01') && !B.okRange('2031-02-30', '2031-03-01') && !B.dateOf('2031-5-1') && !B.dateOf('<b>'), '日期範圍：顛倒、空的、不存在的日子都擋');

/* ---- 示範資料（也是瀏覽器測試裡的假機器人）形狀對得上 ---- */
{ const bot = globalThis.HelperDemo('admin'), d = await bot({ get: 'board', q: {} }), x = B.fromNeko(d.board), h2 = B.hoursOf((await bot({ get: 'hourlist', q: {} })).hourlist);
  ok(x && x.rows.length === 4 && x.rows.every(r => r.seats.length === 5) && x.days.length >= 2 && B.todo(x).gap > 0 && B.todo(x).pend > 0 && h2.rows.length >= 6 && h2.rows.every(r => r.done.weighted <= r.plan.weighted), '示範：班表與時數讀得進來', [x && x.rows.length, h2 && h2.rows.length]);
  const all = S([d, await bot({ get: 'hourlist', q: { uid: 'p3' } })]); ok(!/\d{17,}|docs\.google|room/i.test(all), '示範資料沒有真的代號、試算表、房號');
  const m = globalThis.HelperDemo('member'), hm = (await m({ get: 'hourlist', q: {} })).hourlist; ok(hm.rows.length === 1 && hm.all === false && !(await m({ get: 'board', q: {} })).board.members, '示範（成員）：時數只有自己、班表沒有名冊');
  let e1 = null; try { await m({ get: 'hourlist', q: { uid: 'p3' } }); } catch (e) { e1 = e; } ok(e1 && e1.status === 403, '示範（成員）：看別人的班 → 403', e1);
  let e2 = null; try { await m({ action: 'seat_put', date: x.date, hour: '21:00', pos: 'p5', uid: 'p7' }); } catch (e) { e2 = e; } ok(e2 && e2.status === 403, '示範（成員）：排位 → 403', e2);
  const qb = globalThis.HelperDemo('qq'), qs = await qb({ path: '/state' }), qx = B.fromState(qs, qs.today, true); ok(qx && qx.rows.length === 4 && qx.rows[2].pendN === 1 && !/[\u4e00-\u9fff]/.test(qx.rows[0].seats.map(s => s.name || '').join('')), '示範（QQ 群）：/state 讀得進來，名字是英文假名', qx && qx.rows[2]); }

/* ---- 審查後補的 ---- */
{ const r = JSON.parse(S(raw)); r.rows[0].cells[0] = { uid: '', name: 'P1', bonus: null, role: 'runner', pending: false }; r.rows[1].cells[0] = { uid: '', name: '跑者', bonus: null, role: 'runner', pending: false }; const t = B.fromNeko(r);
  ok(t.rows[0].seats[0].empty && t.rows[0].seats[0].pos === 'p1' && !t.rows[1].seats[0].empty && t.rows[1].seats[0].name === '跑者', '還沒指定跑者（名字 P1、沒有 uid）當成空位；隱藏名字時的「跑者」照樣顯示', [t.rows[0].seats[0], t.rows[1].seats[0]]); }
{ const r = JSON.parse(S(raw)); r.rows = [Object.assign({}, r.rows[0], { hour: 0, past: true, need: 0 }), Object.assign({}, r.rows[1], { date: '2031-05-07', hour: 0, need: 2 })]; const t = B.fromNeko(r);
  ok(B.firstOf(t, 'gap') === 'n0' && B.firstOf(b, 'gap') === 20 && B.firstOf(t, 'pend') === -1, '第一個缺人的時段在隔天：前面多一個 n，跟當天同一個小時分得開', B.firstOf(t, 'gap')); }
ok(b.car === 1 && S(b.cars) === '[]' && B.fromNeko(Object.assign({}, raw, { car: 2, cars: [{ no: 1, name: '1車' }, { no: 2, name: '2車' }] })).car === 2 && B.fromNeko(Object.assign({}, raw, { cars: [{ no: 1 }, { no: 2, name: '2車' }] })).cars[1].name === '2車', '車號與車清單：舊版機器人沒給就是第 1 車、清單是空的');
ok(S(B.reqs('neko', 'open', { date: 'D', hours: ['20:00'], car: 2 })) === S([{ post: { action: 'run_open', by_date: { D: ['20:00'] }, car: 2 } }]) && S(B.reqs('neko', 'put', { date: 'D', hour: '20:00', pos: 'p3', uid: '9', car: 2 })[0].post.car) === '2' && !('car' in B.reqs('neko', 'open', { date: 'D', hours: ['20:00'], car: 1 })[0].post) && !('car' in B.reqs('neko', 'lock', { date: 'D', hour: '20:00', on: true })[0].post) && !('car' in B.reqs('qq', 'open', { date: 'D', hours: ['20:00'], car: 2 })[0].body), '第 2 車以後的動作才帶車號；第 1 車送出去的跟以前一字不差');
{ const t = B.tally([{ err: '兩表模式' }, { err: '兩表模式' }, { err: '別的原因' }, { ok: true, done: ['x'] }]); ok(S(t.bad) === S(['兩表模式', '別的原因']) && t.ok === 1 && t.all === 4, '同一句失敗原因只說一次', t); }
{ const hh = B.hoursOf({ rows: [], cars: 2, shifts: [{ date: 'D', hour: 20, seat: 'P3', kind: 'push', done: false, car: 1 }, { date: 'D', hour: 21, seat: 'P3', kind: 'push', done: false, car: 2 }, { date: 'D', hour: 22, seat: 'P3', kind: 'push', done: false, car: 2 }] }), j = B.joinShifts(hh.shifts);
  ok(hh.cars === 2 && j.length === 2 && j[0].car === 1 && j[1].car === 2 && j[1].from === 21 && j[1].to === 23 && B.hoursOf({ rows: [] }).cars === 1 && B.joinShifts([{ date: 'D', hour: 1, seat: 'P2', kind: 's6', done: true }, { date: 'D', hour: 2, seat: 'P2', kind: 's6', done: true }]).length === 1, '他的班：不同車不會接成同一段；沒給車號照舊', j); }
{ const q2 = B.fromState(Object.assign({}, st, { cars: [{ no: 1, name: '1车' }, { no: 2, name: '2车' }] }), '2031-05-06', true); ok(q2.car === 1 && q2.cars.length === 2 && S(q.cars) === '[]', 'QQ 群：車清單帶得進來（頁面用來提醒只顯示第 1 車）'); }

console.log(fail ? '\n' + fail + ' 項失敗' : '\n班表與時數的資料整理：全部通過'); process.exit(fail ? 1 : 0);
