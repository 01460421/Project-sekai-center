/* 小幫手設定頁的「班表」「時數」兩頁用的純函式（不碰畫面；tests/helper-board.mjs 直接測）。
   班表有兩種來源，轉成同一種形狀給畫面用：
     Discord（含豬圈版）：機器人回的 board（每列 cells 是 P1–P5、wait 是候補與還沒排上的報名）
     QQ 群：班表 API 回的 days（每列 seats 是 P2–P5、p1 另外放；過去的日期另外一支，形狀相同）
   動作也在這裡轉成各自要送的請求：Discord 一次送一段時段；QQ 一格一格送。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var WEEK = '日一二三四五六', POS = ['p1', 'p2', 'p3', 'p4', 'p5'];
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(n) { return pad(n % 24) + ':00'; }
  function span(a, b) { return pad(a % 24) + '–' + pad(b % 24 || 24); }
  function ymd(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function dateOf(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s || '')); if (!m) return null; var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return ymd(d) === m[0] ? d : null; }
  function addDays(s, n) { var d = dateOf(s); return d ? ymd(new Date(d.getTime() + n * 86400000)) : ''; }
  /* 「1/3（日）」；今天、明天前面多兩個字 */
  function day(s, today) { var d = dateOf(s); if (!d) return String(s || ''); return (s === today ? '今天 ' : today && s === addDays(today, 1) ? '明天 ' : '') + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + WEEK.charAt(d.getUTCDay()) + '）'; }
  function num(x) { x = +x; return isFinite(x) ? x : 0; }

  /* ---- Discord：機器人的 board → 頁面形狀 ---- */
  function person(c) { return { uid: String(c.uid || ''), name: String(c.name || ''), role: c.role || 'pusher', bonus: c.bonus == null ? null : c.bonus }; }
  function fromNeko(b) {
    if (!b || typeof b !== 'object' || !Array.isArray(b.rows)) return null;
    var rows = b.rows.map(function (r) {
      var n = +r.hour || 0, w = r.wait || [];
      return { date: r.date, hour: n, key: hm(n), car: r.car_type || '', locked: !!r.locked, need: num(r.need), past: !!r.past,
        seats: POS.map(function (p, i) { var c = (r.cells || [])[i], o = c && (i || c.uid || c.name !== 'P1') ? person(c) : { empty: true }; o.pos = p; if (!i && !o.empty && !o.uid) o.dflt = true; return o; }),   // 還沒指定跑者時機器人的 P1 是名字「P1」、沒有 uid
        wait: w.filter(function (x) { return !x.pending; }).map(person), pend: w.filter(function (x) { return x.pending; }).map(person), pendN: w.filter(function (x) { return x.pending; }).length };
    });
    return { src: 'neko', date: b.date, today: b.today || '', two: !!b.two, edit: !!b.can_edit, hidden: !!b.hidden, pendWord: b.pend_word || '待確認', seatApi: !!b.seat_api, runners: num(b.runners) || 1, car: num(b.car) || 1, cars: (b.cars || []).map(function (c) { return { no: num(c.no), name: String(c.name || c.no) }; }),
      days: (b.days || []).map(function (d) { return { date: d.date, open: num(d.open), miss: num(d.miss), gap: num(d.gap), pending: num(d.pending) }; }),
      rows: rows, members: (b.members || []).map(function (m) { return { uid: String(m.uid), name: String(m.name || '') }; }), undo: b.undo || [] };
  }

  /* ---- QQ 群：班表 API 的一列 → 頁面形狀。applicants 只有人數（含已經排上的），還沒排上的＝人數－坐著的－候補 ---- */
  function qqRow(date, r, past) {
    var n = parseInt(r.hour, 10) || 0, seats = [], sat = 0, need = 0, p1 = r.p1 || {}, W = r.waitlist || [];
    seats.push(p1.name && (p1.custom || p1.name !== 'P1') ? { pos: 'p1', uid: '', name: String(p1.name), role: 'runner', bonus: p1.bonus == null ? null : p1.bonus, dflt: !p1.custom, mine: !!p1.mine } : { pos: 'p1', empty: true });   // dflt＝沒有另外指定，顯示的是車隊預設的跑者
    (r.seats || []).forEach(function (s) {
      if (!s || POS.indexOf(s.pos) < 1) return;
      if (s.name) { seats.push({ pos: s.pos, uid: '', name: String(s.name), role: s.hold ? 'hold' : s.role || 'pusher', bonus: s.bonus == null ? null : s.bonus }); if (s.role !== 'runner' && !s.hold) sat++; }
      else { seats.push({ pos: s.pos, empty: true }); need++; }
    });
    return { date: date, hour: n, key: String(r.hour), car: r.car_type || '', locked: !!r.locked, need: past ? 0 : need, past: !!past, seats: seats,
      wait: W.map(function (x) { return { uid: '', name: String(x && x.name || x || ''), role: 'pusher', bonus: null }; }), pend: [], pendN: Math.max(0, num(r.applicants) - sat - W.length) };
  }
  function qqDay(d, today) {
    var o = { date: d.date, open: 0, miss: 0, gap: 0, pending: 0 };
    (d.rows || []).forEach(function (r) { var x = qqRow(d.date, r, d.date < today); o.open++; o.miss += x.need; if (x.need) o.gap++; if (!x.past) o.pending += x.pendN; });
    return o;
  }
  /* st＝今天起幾天的班表；hist＝某一天過去的班表（只有要看的那天不在 st 裡才需要）。edit＝這個人能不能排班（頁面依身分決定） */
  function fromState(st, date, edit, hist) {
    if (!st || typeof st !== 'object' || !Array.isArray(st.days)) return null;
    var today = st.today || '', D = st.days.filter(function (d) { return d && d.date === date; })[0], past = !D || date < today;
    if (!D && hist && hist.date === date) D = hist;
    var days = st.days.filter(function (d) { return d && d.date >= today && (d.rows || []).length; }).map(function (d) { return qqDay(d, today); });
    if (!days.some(function (d) { return d.date === today; })) days.unshift({ date: today, open: 0, miss: 0, gap: 0, pending: 0 });
    return { src: 'qq', date: date, today: today, two: false, edit: !!edit, hidden: false, pendWord: '還沒排上', seatApi: true, runners: 1, selfRun: !!st.runner_self_signup, meRunner: !!st.me_runner, car: 1, cars: (st.cars || []).map(function (c) { return { no: num(c.no), name: String(c.name || c.no) }; }), days: days,
      rows: (D && D.rows || []).map(function (r) { return qqRow(date, r, past); }), members: [], undo: [] };
  }

  /* ---- 動作 → 要送的請求。Discord：{post: body}；QQ：{path, body}（一格一次的會拆成好幾筆） ----
     a＝{date, hours:['20:00'…], hour, pos, from, uid, name, old, on, reason, role} */
  function one(a) { var o = {}; o[a.date] = a.hours || [a.hour]; return o; }
  function reqs(src, act, a) {
    var L = reqs0(src, act, a); if (src === 'neko' && a.car > 1) L.forEach(function (r) { r.post.car = a.car; });   // 第 2 車以後才帶車號
    return L;
  }
  function reqs0(src, act, a) {
    var hs = a.hours || [a.hour];
    if (src === 'neko') {
      if (act === 'open' || act === 'close') return [{ post: { action: act === 'open' ? 'run_open' : 'run_close', by_date: one(a) } }];
      if (act === 'add') return [{ post: { action: 'shift_add', by_date: one(a), uid: a.uid, role: a.role === 's6' ? 's6' : 'pusher' } }];
      if (act === 'remove') return [{ post: { action: 'shift_cancel', by_date: one(a), uid: a.uid } }];
      if (act === 'lock') { var l = { action: 'lock', date: a.date, hours: hs, on: !!a.on }; if (a.reason) l.reason = a.reason; return [{ post: l }]; }
      if (act === 'put' || act === 'swap') return [{ post: { action: 'seat_put', date: a.date, hour: a.hour, pos: a.pos, uid: a.uid } }];   // 已經坐在別格的人排過來＝兩格對調
      if (act === 'change') return [{ post: { action: 'seat_swap', date: a.date, hour: a.hour, old: a.old, uid: a.uid } }];
      if (act === 'confirm') { var c = { action: 'seat_ok', date: a.date }; if (a.hour) c.hours = [a.hour]; return [{ post: c }]; }
      if (act === 'runner' || act === 'runadd') { var r = { action: 'runner_put', date: a.date, hours: hs, uid: a.uid || '' }; if (act === 'runadd') r.add = true; return [{ post: r }]; }   // uid 空的＝取消跑者（恢復成沒有指定）
      if (act === 'runme') { var m = { action: 'runner_me', date: a.date, hours: hs, on: a.on !== false }; if (a.mode) m.mode = a.mode; return [{ post: m }]; }
      return [];
    }
    function q(path, b) { b.date = a.date; return { path: path, body: b }; }
    if (act === 'open' || act === 'close') return hs.map(function (h) { return q('/run', { hour: h, action: act === 'open' ? 'mark' : 'unmark' }); });
    if (act === 'add' || act === 'remove') return [q('/signup', { hours: hs, uid: a.uid, action: act === 'add' ? 'add' : 'cancel', role: a.role === 's6' ? 's6' : 'pusher' })];
    if (act === 'lock') return [q('/batch', { action: 'lock', hours: hs, value: !!a.on })];
    if (act === 'put' || act === 'change') return [q('/swap', { hour: a.hour, pos: a.pos, 'new': a.name })];
    if (act === 'swap') return [q('/swap', { hour: a.hour, pos: a.pos, 'new': a.name, swap_from: a.from })];
    if (act === 'bench') return [q('/swap', { hour: a.hour, pos: a.pos, 'new': '' })];
    if (act === 'runner') return [q('/runner', { hours: hs, runner: a.uid || '' })];
    if (act === 'runme') { var o = { hours: hs, action: a.on === false ? 'cancel' : 'open' }; if (a.mode) o.mode = a.mode; return [q('/runself', o)]; }
    if (act === 'confirm') { var m = /^\d{4}-(\d\d)-(\d\d)$/.exec(a.date) || []; return [q('/cmd', { cmd: '/确认 ' + (+m[1]) + '/' + (+m[2]) })]; }   // QQ 群沒有確認的接口，走管理指令
    return [];
  }
  /* 一串回應（成功的物件或 {err: 原因}）→ {ok 幾筆成功, bad: [原因…], undo 復原代號, all 送了幾筆} */
  function tally(L) {
    var o = { ok: 0, bad: [], undo: '', all: L.length };
    L.forEach(function (r) {
      if (!r || r.err) { var e = r && r.err || '沒有成功'; if (o.bad.indexOf(e) < 0) o.bad.push(e); return; }   // 同一句原因只說一次
      (r.skip || []).forEach(function (s) { if (typeof s === 'string') s = { slot: s, why: '還沒開班' }; var t = String(s.slot || '').replace(/^\d{4}-\d\d-\d\d /, ''); o.bad.push((t ? t + ' ' : '') + (s.why || '沒有成功')); });   // QQ 群指定跑者時跳過的只給時段
      if (r.ok === false && !(r.skip || []).length) { o.bad.push(r.msg || r.error || '沒有成功'); return; }
      if (r.ok !== false || (r.done || []).length) o.ok++;
      if (r.undo && typeof r.undo === 'string') o.undo = r.undo;
    });
    return o;
  }
  /* 一串時段 ['20:00','21:00','23:00'] → 「20–22、23–24」 */
  function spans(hs) {
    var L = hs.map(function (h) { return parseInt(h, 10); }).sort(function (a, b) { return a - b; }), out = [], a = null, b = null;
    L.forEach(function (n) { if (a !== null && n === b) { b = n + 1; return; } if (a !== null) out.push(span(a, b)); a = n; b = n + 1; });
    if (a !== null) out.push(span(a, b)); return out.join('、');
  }
  function range(a, b) { var o = [], i; a = +a; b = +b; if (b <= a) b += 24; for (i = a; i < b && o.length < 24; i++) o.push(hm(i)); return o; }

  /* ---- 首頁「要看的事」：接下來缺人的時段、還沒排上的報名 ---- */
  function todo(b) {
    var o = { gap: 0, miss: 0, gapDate: '', pend: 0, pendDate: '' };
    (b && b.days || []).forEach(function (d) { if (d.date < b.today) return; if (d.gap) { o.gap += d.gap; o.miss += d.miss; if (!o.gapDate) o.gapDate = d.date; } if (d.pending) { o.pend += d.pending; if (!o.pendDate) o.pendDate = d.date; } });
    return o;
  }
  /* 這一天第一個缺人（或有報名還沒排上）的時段，給首頁點進來時捲過去 */
  function firstOf(b, what) { var r = (b.rows || []).filter(function (x) { return !x.past && (what === 'pend' ? x.pendN : x.need); })[0]; return !r ? -1 : r.date !== b.date ? 'n' + r.hour : r.hour; }   // 隔天的列前面多一個 n（跟畫面的 id 一樣）

  /* ---- 時數 ---- */
  function hoursOf(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.rows)) return null;
    return { from: raw.from || '', to: raw.to || '', weight: String(raw.weight || ''), all: !!raw.all, first: raw.first || '', last: raw.last || '', uid: raw.uid || '', cars: num(raw.cars) || 1,
      rows: raw.rows.map(function (r) { return { uid: String(r.uid), name: String(r.name || ''), done: { push: num(r.push), s6: num(r.s6), run: num(r.run), weighted: num(r.weighted) }, plan: { push: num(r.plan_push), s6: num(r.plan_s6), run: num(r.plan_run), weighted: num(r.plan_weighted) } }; }),
      shifts: Array.isArray(raw.shifts) ? raw.shifts.map(function (s) { return { date: s.date, hour: +s.hour || 0, seat: String(s.seat || ''), kind: s.kind || 'push', done: !!s.done, car: num(s.car) || 1 }; }) : null };
  }
  /* 排序：key＝name｜push｜s6｜run｜weighted；mode＝done（已完成）｜plan（含預計）。數字欄大的在前，一樣的照名字 */
  function sortHours(rows, key, mode, up) {
    var L = rows.slice();
    L.sort(function (a, b) {
      var x = key === 'name' ? 0 : a[mode][key] - b[mode][key], n = a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
      if (key === 'name') return up ? -n : n;
      return x ? (up ? x : -x) : n;
    });
    return L;
  }
  /* 他的班：同一天連著、同一個位子的合成一段 → [{date, from, to, seat, kind, done}] */
  function joinShifts(L) {
    var out = [];
    (L || []).forEach(function (s) {
      var l = out[out.length - 1];
      if (l && l.date === s.date && l.to === s.hour && l.seat === s.seat && l.kind === s.kind && l.done === s.done && l.car === (s.car || 1)) l.to = s.hour + 1;
      else out.push({ date: s.date, from: s.hour, to: s.hour + 1, seat: s.seat, kind: s.kind, done: s.done, car: s.car || 1 });
    });
    return out;
  }
  function okRange(a, b) { return !!dateOf(a) && !!dateOf(b) && a <= b; }

  root.HelperBoard = { fromNeko: fromNeko, fromState: fromState, reqs: reqs, tally: tally, spans: spans, range: range, todo: todo, firstOf: firstOf, hoursOf: hoursOf, sortHours: sortHours, joinShifts: joinShifts,
    okRange: okRange, day: day, span: span, hm: hm, addDays: addDays, dateOf: dateOf, POS: POS };
})(typeof window !== 'undefined' ? window : globalThis);
