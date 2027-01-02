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


/* ---- 成員名冊與指定跑者（js/helper-roster.js 前半的純函式） ---- */
vm.runInThisContext(readFileSync(new URL('../js/helper-roster.js', import.meta.url), 'utf8'));
{ const R = globalThis.HelperRoll, row = (uid, name, o) => Object.assign({ uid, name, bonus: 0, s6: 0, b2: 0, b3: 0, multi: '單開', run: 0, power: 0, power_manual: false, runner: false, aliases: [], at: '' }, o);
  ok(!globalThis.HelperRoster && R.fromNeko(null) === null && R.fromNeko({ ok: true }) === null && R.fromQQ({}, 'admin') === null, '沒有瀏覽器時只有純函式；機器人沒給名冊（舊版）回 null');
  const ro = R.fromNeko({ api: 1, all: true, can_edit: true, two: false, self_run: false, mode: 'same', runners: 3, total: 4, miss: [], rows: [row('a', 'Aoi', { bonus: 3.8, s6: 3, power: 250000, aliases: ['葵'], at: '2031-05-01T10:00:00' }), row('b', 'Mio', { bonus: 3.5, b2: 3, multi: '雙開' }), row('c', 'Ren', { bonus: 3.2, run: 3.4, runner: true, at: '2031-05-03T10:00:00' }), row('d', 'Yui', { bonus: 3.1, multi: '怪怪的', power_manual: true })] });
  ok(ro.rows.length === 4 && ro.mode === 'same' && ro.runners === 3 && !ro.selfRun && ro.rows[3].multi === '單開' && ro.rows[3].manual && ro.rows[1].multi === '雙開', 'Discord 名冊：設定與每一列；不認得的多開當成單開', ro.rows[3]);
  ok(S(R.sort(ro.rows, 'bonus').map(m => m.name)) === S(['Aoi', 'Mio', 'Ren', 'Yui']) && S(R.sort(ro.rows, 'bonus', true).map(m => m.name)) === S(['Yui', 'Ren', 'Mio', 'Aoi']) && S(R.sort(ro.rows, 'name', true).map(m => m.name)) === S(['Yui', 'Ren', 'Mio', 'Aoi']) && R.sort(ro.rows, 'run')[0].name === 'Ren' && R.sort(ro.rows, 'power')[0].name === 'Aoi' && S(R.sort(ro.rows, 'at').map(m => m.name).slice(0, 2)) === S(['Ren', 'Aoi']) && ro.rows[0].name === 'Aoi', '排序：倍率、綜合力大的在前，最後更新新的在前，名字由小到大；可以反過來；不動到原本的陣列');
  ok(S(R.find(ro.rows, 'a').map(m => m.name)) === S(['Aoi']) && R.find(ro.rows, '葵')[0].name === 'Aoi' && R.find(ro.rows, ' MIO ')[0].name === 'Mio' && R.find(ro.rows, '', true).length === 1 && R.find(ro.rows, 'zz').length === 0 && R.find(ro.rows, '').length === 4, '找人：名字或別名、不分大小寫；只看跑者');
  const cur = ro.rows[0], f = o => Object.assign({ name: 'Aoi', bonus: 3.8, s6: 3, b2: 0, b3: 0, run: 0, multi: '單開', power: 250000, aliases: ['葵'] }, o);
  ok(R.check(f({}), cur, true) === '' && S(R.diff(f({}), cur, true)) === '{}', '表單沒動：合格、沒有要送的欄位');
  const bad = [[{ bonus: 1 }, /推手倍率/], [{ bonus: 3.89 }, /推手倍率/], [{ s6: NaN }, /S6 倍率/], [{ b2: -1 }, /二開倍率/], [{ multi: '雙開' }, /先填二開倍率/], [{ multi: '三開', b2: 3 }, /先填三開倍率/], [{ multi: '四開' }, /多開只能是/], [{ power: 9999 }, /綜合力/], [{ power: 1000000 }, /綜合力/], [{ power: 25000.5 }, /綜合力/], [{ aliases: ['a', 'a'] }, /別名不能重複/], [{ aliases: ['x'.repeat(31)] }, /最多 30 個字/], [{ aliases: Array.from({ length: 11 }, (_, i) => 'n' + i) }, /最多 10 個/], [{ name: '' }, /名字要 1 到 24/], [{ name: 'x'.repeat(25) }, /名字要 1 到 24/], [{ run: 1 }, /跑者倍率/], [{ run: 4 }, /跑者倍率/]];
  const miss = bad.filter(([o, re]) => !re.test(R.check(f(o), cur, true))); ok(!miss.length, '檢查：倍率範圍、多開要有對應的倍率、綜合力、別名、名字、跑者倍率，每一種都說得出原因', miss.map(x => [x[0], R.check(f(x[0]), cur, true)]));
  ok(R.check(f({ bonus: 0, s6: 1.18, b2: 3.88, multi: '雙開', power: 0, run: 3.4 }), cur, true) === '' && R.check(f({ run: 0 }), ro.rows[2], true) !== '' && R.check(f({ run: 3.4 }), ro.rows[2], true) === '' && R.check(f({ name: '', run: 99 }), cur, false) === '', '檢查：邊界值合格；登記過的跑者倍率不能清成 0；QQ 群不檢查名字與跑者倍率');
  const ch = R.diff(f({ name: 'Aoi2', bonus: 3.6, run: 3.3, aliases: ['葵', 'Aoi'], power: 0 }), cur, true);
  ok(S(ch) === S({ name: 'Aoi2', bonus: 3.6, runner_bonus: 3.3, power: 0, aliases: ['葵', 'Aoi'] }) && S(R.diff(f({ name: 'Aoi2', run: 3.3, s6: 3.1 }), cur, false)) === S({ s6_bonus: 3.1 }), '只送改到的欄位，用機器人認得的鍵；QQ 群不送名字與跑者倍率', ch);
  ok(S(R.back(ch, cur, true)) === S({ name: 'Aoi', bonus: 3.8, power: 250000, aliases: ['葵'], power_auto: true }) && S(R.back({ power: 260000 }, cur, false)) === S({ power: 0 }) && S(R.back({ power: 260000 }, ro.rows[3], true)) === S({ power: 0 }) && S(R.back({ power: 260000 }, Object.assign({}, cur, { manual: true }), true)) === S({ power: 250000 }) && S(R.back({ bonus: 3 }, cur, true)) === S({ bonus: 3.8 }) && S(R.back({ runner_bonus: 3.5 }, ro.rows[2])) === S({ runner_bonus: 3.4 }), '復原：送回原本的值；原本沒有跑者倍率的那一欄不送（清不回 0）；綜合力原本是機器人自己抓的，復原後還是自己抓（Discord 帶 power_auto、QQ 群送 0）', R.back(ch, cur, true));
  /* 審查後：原本的值超出頁面範圍（三位小數、很大的綜合力、太多別名）不擋別的欄位；有改到的那一欄才檢查 */
  const odd = { uid: 'z', name: 'Kai', bonus: 3.125, s6: 0.5, b2: 0, b3: 0, run: 0, multi: '雙開', power: 1200000, manual: true, aliases: 'abcdefghijkl'.split(''), runner: false, at: '' }, g = o => Object.assign({}, odd, { aliases: odd.aliases.slice() }, o);
  ok(R.check(g({}), odd, true) === '' && R.check(g({ aliases: odd.aliases.slice(0, 3) }), odd, true) === '' && R.check(g({ name: 'Kai2' }), odd, true) === '' && S(R.diff(g({ name: 'Kai2' }), odd, true)) === S({ name: 'Kai2' })
    && /綜合力/.test(R.check(g({ power: 1300000 }), odd, true)) && /S6/.test(R.check(g({ s6: 0.6 }), odd, true)) && /二開/.test(R.check(g({ b2: 0, multi: '三開' }), odd, true)) && /最多 10/.test(R.check(g({ aliases: odd.aliases.concat('m') }), odd, true)) && R.check(g({ bonus: 3.13 }), odd, true) === '',
    '檢查：只看有改到的欄位——原本的值超出範圍也能改別的欄位；那一欄自己被改才檢查');
  { const t = B.tally([{ ok: true, done: ['2031-05-09 23:00'], skip: [{ slot: '', why: '22-23 已經有跑者 Kai，沒有動' }, { slot: '', why: '21-22 你已經報了推手班，要開車先 x 掉推手班' }], msg: '5/9 23-00 由你開車', choose: true, ask: ['22:00'] }]);
    ok(t.ok === 1 && S(t.bad) === S(['22-23 已經有跑者 Kai，沒有動', '21-22 你已經報了推手班，要開車先 x 掉推手班']), '我來跑只報到一部分（機器人的原始形狀）：算成功一筆，沒報到的原因都留著', t); }
  ok(R.numOf('3.5') === 3.5 && R.numOf(' 0 ') === 0 && R.numOf('250000') === 250000 && ['', ' ', '0x2', '1e3', '-1', '3.', '.5', '３', 'abc', null, undefined].every(x => isNaN(R.numOf(x))) && /推手倍率/.test(R.check(f({ bonus: R.numOf('') }), cur, true)) && /綜合力/.test(R.check(f({ power: R.numOf('') }), cur, true)) && /跑者倍率/.test(R.check(f({ run: R.numOf('') }), cur, true)),
    '數字欄位：空的、0x2、1e3 都算沒填好，不會被當成 0 送出去');

  ok(S(R.editReq('neko', 'a', { bonus: 3.6 })) === S({ post: { uid: 'a', bonus: 3.6, action: 'roster_set' } }) && S(R.editReq('qq', 'qq_A', { bonus: 3.6, aliases: ['x'] })) === S({ path: '/member', body: { uid: 'qq_A', bonus: 3.6, aliases: ['x'] } }), '改成員：Discord 送 roster_set，QQ 群送原本的成員 API');
  ok(S(R.cands(ro.rows, { a: 1, Mio: 1 }).map(m => m.name)) === S(['Ren', 'Yui']) && S(R.cands(ro.rows, {}, true).map(m => m.name)) === S(['Ren']) && R.cands(ro.rows, {})[0].name === 'Ren', '跑者人選：已經在這一班的不列；登記過跑者倍率的排前面；加同車跑者只列跑者');
  ok(R.missOf('5/7 20:00 P4：外援 (2.3)').name === '外援' && R.missOf('05-07 21:00 替補：S6 Hoshi（3.1）').name === 'Hoshi' && R.missOf('沒有冒號').name === '沒有冒號' && R.missOf('x：' + 'n'.repeat(40)).name.length === 30 && R.missOf(null).name === '', '對不到的格子：取出表上寫的名字');
  ok(R.pw(250000) === '25 萬' && R.pw(258400) === '25.8 萬' && R.pw(0) === '—' && R.bn(3.8) === '3.80' && R.bn(0) === '—' && R.when('2031-05-01T10:00:00') === '5/1' && R.when('') === '—', '顯示：綜合力用萬、倍率兩位小數、日期只到月日');
  /* 跑者的請求與班表上的 P1 */
  ok(S(B.reqs('neko', 'runner', { date: 'D', hours: ['20:00'], uid: '' })) === S([{ post: { action: 'runner_put', date: 'D', hours: ['20:00'], uid: '' } }]) && S(B.reqs('neko', 'runadd', { date: 'D', hours: ['20:00'], uid: 'c', car: 2 })[0].post) === S({ action: 'runner_put', date: 'D', hours: ['20:00'], uid: 'c', add: true, car: 2 }) && S(B.reqs('neko', 'runme', { date: 'D', hours: ['20:00'], on: false })[0].post) === S({ action: 'runner_me', date: 'D', hours: ['20:00'], on: false }) && B.reqs('neko', 'runme', { date: 'D', hours: ['20:00'], on: true, mode: 'same' })[0].post.mode === 'same', 'Discord：指定／取消跑者、加同車跑者、我來跑與取消', B.reqs('neko', 'runadd', { date: 'D', hours: ['20:00'], uid: 'c', car: 2 }));
  ok(S(B.reqs('qq', 'runner', { date: 'D', hours: ['20:00', '21:00'], uid: 'qq_C' })) === S([{ path: '/runner', body: { hours: ['20:00', '21:00'], runner: 'qq_C', date: 'D' } }]) && S(B.reqs('qq', 'runner', { date: 'D', hours: ['20:00'], uid: '' })[0].body) === S({ hours: ['20:00'], runner: '', date: 'D' }) && S(B.reqs('qq', 'runme', { date: 'D', hours: ['23:00'], on: true })[0]) === S({ path: '/runself', body: { hours: ['23:00'], action: 'open', date: 'D' } }) && B.reqs('qq', 'runme', { date: 'D', hours: ['23:00'], on: false })[0].body.action === 'cancel', 'QQ 群：指定跑者與自己報跑走原本的 API', B.reqs('qq', 'runner', { date: 'D', hours: ['20:00'], uid: '' }));
  const nb = B.fromNeko({ date: 'D', today: 'D', runners: 2, rows: [{ date: 'D', hour: 20, cells: [{ uid: 'k', name: 'Kai', role: 'runner' }, null, null, null, null] }, { date: 'D', hour: 21, cells: [{ uid: '', name: 'P1', role: 'runner' }, null, null, null, null] }, { date: 'D', hour: 22, cells: [{ uid: '', name: 'Sora', role: 'runner' }, null, null, null, null] }] });
  ok(nb.runners === 2 && !nb.rows[0].seats[0].dflt && nb.rows[0].seats[0].uid === 'k' && nb.rows[1].seats[0].empty && nb.rows[2].seats[0].dflt && nb.rows[2].seats[0].name === 'Sora', 'Discord 的 P1：指定的有 uid；名字是 P1＝沒有跑者；有名字沒 uid＝預設的跑者', nb.rows.map(r => r.seats[0]));
  const qrow = p1 => ({ hour: '20:00', car_type: '蝦', seats: [], applicants: 0, waitlist: [], p1 }), qb = B.fromState({ today: 'D', role: 'member', runner_self_signup: true, me_runner: true, days: [{ date: 'D', rows: [qrow({ name: 'Ren', custom: true, bonus: 3.4, mine: true }), Object.assign(qrow({ name: 'P1', custom: false, bonus: null }), { hour: '21:00' }), Object.assign(qrow({ name: 'Sora', custom: false }), { hour: '22:00' })] }] }, 'D', false);
  ok(qb.selfRun && qb.meRunner && qb.rows[0].seats[0].mine && !qb.rows[0].seats[0].dflt && qb.rows[1].seats[0].empty && qb.rows[2].seats[0].dflt && !qb.rows[2].seats[0].mine && !B.fromState({ today: 'D', days: [] }, 'D', true).selfRun, 'QQ 群的 P1：哪一格是我在跑、有沒有另外指定、能不能自己報跑', qb.rows.map(r => r.seats[0]));
  ok(S(B.tally([{ ok: true, done: ['20:00'], skip: ['05:00'], name: 'Ren', custom: true }])) === S({ ok: 1, bad: ['05:00 還沒開班'], undo: '', all: 1 }) && B.tally([{ ok: false, done: [], skip: [{ slot: '', why: '23-00 已經有跑者 Kai，沒有動' }], choose: true }]).ok === 0, '結果：QQ 群跳過的時段只有字串也讀得懂；都沒動算沒成功'); }

console.log(fail ? '\n' + fail + ' 項失敗' : '\n班表與時數的資料整理：全部通過'); process.exit(fail ? 1 : 0);
