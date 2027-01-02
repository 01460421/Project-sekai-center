/* 小幫手設定頁的「班表」與「時數」兩頁。畫面的小工具由 js/helper.js 傳進來（X），資料的整理在 js/helper-board.js。
   班表：選日期看每個時段（跑者、P2–P5、候補、還沒排上的報名、鎖班、缺幾人）；管理員與排班身分可以開班、砍班、排位、對調、換人、移除、代報、鎖班、確認報名。
   每個會改到班表的動作都先問一次；做完馬上重讀，機器人給了復原代號就附「復原」。成員只能看；接了對方的班表（兩表模式）也只能看。
   時數：每個人的推車、S6、開車、加權合計，已完成與含預計，可以選日期、排序、點開看他的班。成員只拿得到自己那一列（機器人決定）。
   機器人還沒更新（回應裡沒有這兩塊）就不顯示這兩頁。相容舊 iPad Safari。成員頁與跑者：js/helper-roster.js */
(function (root) {
  'use strict';
  var ART = root.HelperArt, SVG = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">';
  if (ART && ART.icon) { ART.icon.shift = SVG + '<path d="M5 8h22v18H5zM5 13h22M11 5v5M21 5v5M10 18h4M18 18h4M10 22h4"/></svg>'; ART.icon.hours = SVG + '<path d="M4 26h25M8 26V15M14 26V8M20 26v-8M26 26V12"/></svg>'; }
  root.HelperShift = function (X) {
    var h = X.h, btn = X.btn, S = X.S, HB = root.HelperBoard;
    var P = null, hasH = false, seatOk = true, ST = null, MEM = null, going = false, fresh = false, TWO = false, CAR = 1;
    var V = { key: null, b: null, err: null, seen: '' };
    var H = { key: null, d: null, err: null, from: '', to: '', custom: false, mode: 'done', sort: 'weighted', up: false, open: '', sh: {}, msg: '', df: '', dt: '' };
    var ROLE = { runner: '跑者', s6: 'S6', hold: '車隊保留' }, KIND = { push: '推車', s6: 'S6', run: '開車' };
    function qq() { return !!X.qq(); }
    function editor() { return S.d.role === 'admin' || S.d.role === 'scheduler'; }
    function raw(t, cls) { return h('span', { cls: cls || '', text: t, 'data-raw': '1' }); }   // 名字：照原樣，不轉簡體
    function today() { return (V.b || P || {}).today || ''; }
    function dn(d) { return HB.day(d, today()); }
    function two() { var s = S.d.sheet; return !!(TWO || (V.b && V.b.two) || (s && s.two && s.adopted)); }
    function rid(row) { return (row.date !== V.b.date ? 'n' : '') + row.hour; }   // 同一張表可能有今天 00 點和隔天 00 點兩列
    function oldBot(e) { return e && (e.code === 'bad_action' || e.msg === 'bad_action'); }

    /* ---------- 讀資料 ---------- */
    function readBoard(date) {
      var q = date ? { date: date } : {}; if (CAR > 1) q.car = CAR;
      if (!qq()) return X.get('board', q).then(function (d) { var b = HB.fromNeko(d && d.board); if (!b) throw { code: 'old_bot', status: 0 }; return b; });
      return (ST ? Promise.resolve(ST) : X.car('/state')).then(function (st) {
        ST = st; var d = date || st.today || '', inn = (st.days || []).some(function (x) { return x && x.date === d; });
        return (inn || !(d < st.today) ? Promise.resolve(null) : X.car('/history', null, '&date=' + encodeURIComponent(d))['catch'](function () { return null; })).then(function (hist) {
          var b = HB.fromState(st, d, editor(), hist); if (!b) throw { code: 'old_bot', status: 0 }; return b; });
      });
    }
    function members() {
      if (!qq()) return Promise.resolve((V.b && V.b.members.length ? V.b.members : (S.d.main && S.d.main.people || [])).map(function (m) { return { uid: String(m.uid), name: m.name }; }));
      return MEM ? Promise.resolve(MEM) : X.car('/members').then(function (j) { MEM = (j.members || []).map(function (m) { return { uid: String(m.uid || ''), name: String(m.name || '') }; }); return MEM; });
    }
    /* 進設定頁時先讀一次今天的班表：首頁的卡、「要看的事」用；讀不到＝這隻機器人還沒有這兩頁 */
    function boot() {
      P = null; ST = null; MEM = null; V.key = null; H.key = null; hasH = false; TWO = false; CAR = 1;
      var a = readBoard('').then(function (b) { P = b; fresh = true; if (b.src === 'neko') hasH = true; }, function () { P = null; });
      var c = qq() ? X.get('hourlist', { from: '9999-01-01', to: '9999-01-01' }).then(function (d) { hasH = !!(d && d.hourlist); TWO = !!(hasH && d.hourlist.two); }, function () {}) : null;
      if (RO) RO.boot();
      return Promise.all([a, c]).then(function () { if (P || hasH) X.redo(); });
    }
    function on(s) { return s === 'shift' ? !!P : s === 'hours' ? hasH : s === 'roster' && !!RO && RO.on(); }
    function sum(s) {
      if (s === 'roster') return RO.sum();
      if (s === 'hours') return '推車、S6、開車';
      var t = HB.todo(P); return t.miss ? '還缺 ' + t.miss + ' 位' : P && P.days.some(function (d) { return d.open; }) ? '都排滿了' : '還沒開班';
    }
    function issues() {
      if (!P) return []; var t = HB.todo(P), a = [];
      if (t.gap) a.push(['接下來有 ' + t.gap + ' 個時段缺人，共缺 ' + t.miss + ' 位。最近的是 ' + HB.day(t.gapDate, P.today), 'shift/' + t.gapDate + '/gap']);
      if (t.pend && P.edit) a.push(['有 ' + t.pend + ' 筆報名還沒排上。最近的是 ' + HB.day(t.pendDate, P.today), 'shift/' + t.pendDate + '/pend']);
      return a;
    }
    /* 不是管理員的人沒有首頁：在最上面放幾顆切換 */
    function tabs(rt) {
      var L = [['me', '我的']]; if (on('shift')) L.push(['shift', '班表']); if (on('hours')) L.push(['hours', '時數']); if (on('roster')) L.push(['roster', '成員']); if (L.length < 2) return null;
      return h('div', { cls: 'sg sf-tabs', role: 'group', 'aria-label': '切換頁面' }, L.map(function (x) { return h('button', { type: 'button', text: x[1], 'aria-pressed': rt === x[0] ? 'true' : 'false', 'data-fk': 'tab' + x[0], on: { click: function () { X.go(x[0]); } } }); }));
    }

    /* ---------- 送出動作 ---------- */
    function fetchBoard(d) {
      return readBoard(d).then(function (b) {
        if (b.car === 1 && P) { P.days = b.days; P.today = b.today; }   // 首頁的卡與「要看的事」跟著最新的（每次回來的 days 都是今天起那幾天）
        if (V.key !== d || b.car !== CAR) { if (!S.route) X.draw(); return; }   // 已經離開班表頁：回到首頁的話把數字換成新的
        V.b = b; V.err = null; if (b.car === 1 && b.date === b.today) P = b; X.draw(); }, function (e) { if (V.key !== d) return; CAR = 1; V.err = e; V.b = null; X.draw(); });
    }
    function reload() { ST = null; return fetchBoard(V.key); }
    function undo(id) { X.api({ action: 'undo', id: id }).then(function () { X.toast('復原好了'); return reload(); })['catch'](function (e) { X.toast(X.errText(e), '知道了', function () {}); }); }
    function report(t, done) {
      var bad = t.bad.join('；');
      if (t.ok && !t.bad.length) X.toast(done, t.undo ? '復原' : '', function () { undo(t.undo); });
      else X.toast(t.ok ? done + '。有 ' + t.bad.length + ' 個沒有成功：' + bad : '沒有成功：' + bad, t.ok && t.undo ? '復原' : '知道了', function () { if (t.ok && t.undo) undo(t.undo); });   // 只成功一部分也能復原已經改掉的
    }
    /* 照順序送（QQ 群一格一次）；連結過期就停，其餘的失敗記下原因繼續 */
    function run(act, a, done) {
      if (going) { X.toast('上一個動作還在處理，等它做完再按一次', '知道了', function () {}); return Promise.resolve(); }
      going = true; X.toast('處理中…');
      var L = [], out = [], i = 0; [].concat(a).forEach(function (x) { if (V.b.car > 1) x.car = V.b.car; L = L.concat(HB.reqs(V.b.src, act, x)); });   // 跨午夜的開砍班分兩天送，結果合成一次說
      function next() {
        if (i >= L.length) return Promise.resolve(); var r = L[i++];
        return (r.post ? X.api(r.post) : X.car(r.path, r.body)).then(function (x) { out.push(x); }, function (e) {
          if (/^link_|^need_/.test(e && e.code || '')) throw e; if (e && (e.code === 'two_sheet' || (e.body && e.body.code === 'two_sheet'))) { TWO = true; i = L.length; }   // 接了對方的班表：這一頁改成只能看，剩下的不送
          if (oldBot(e) && r.post && r.post.action === 'seat_ok') { out.push({ err: '機器人還沒更新，還不能在這裡確認報名' }); return; } if (oldBot(e) && /^seat_/.test(r.post && r.post.action || '')) { seatOk = false; out.push({ err: '機器人還沒更新，還不能在這裡排位' }); return; } out.push({ err: X.errText(e) }); }).then(next);
      }
      return next().then(function () { going = false; report(HB.tally(out), done); return reload(); }, function (e) { going = false; X.toast(X.errText(e), '知道了', function () {}); });
    }
    function sure(title, say, yes, fn) { X.ask(title, say + (V.b.src === 'qq' ? '這個動作不能復原。' : ''), yes, fn); }
    function at(row) { return dn(row.date) + ' ' + HB.span(row.hour, row.hour + 1); }
    function arg(row, o) { o.date = row.date; o.hour = row.key; return o; }

    /* ---------- 對話框 ---------- */
    function list(items) { return h('div', { cls: 'sf-l' }, items.filter(Boolean)); }
    function opt(t, sub, fn, cls) { return h('button', { cls: 'sf-o ' + (cls || ''), type: 'button', on: { click: fn } }, [typeof t === 'string' ? h('b', { text: t }) : t, sub ? h('small', { text: sub }) : null]); }
    /* 選一位成員：這一班的候補與還沒排上的排前面 */
    function pick(title, row, skip, fn) {
      members().then(function (M0) {
        var tag = {}, box = h('div', { cls: 'sf-l', 'data-sc': 'pick' }), close;
        row.wait.forEach(function (w) { tag[w.uid || w.name] = '候補'; }); row.pend.forEach(function (w) { tag[w.uid || w.name] = V.b.pendWord; });
        var L = M0.filter(function (m) { return m.name && !skip[m.uid] && !skip[m.name]; }).sort(function (a, b) { var x = tag[a.uid] || tag[a.name] ? 0 : 1, y = tag[b.uid] || tag[b.name] ? 0 : 1; return x - y || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0); });
        function fill(q) {
          box.innerHTML = ''; var n = 0;
          L.forEach(function (m) { if (q && m.name.toLowerCase().indexOf(q) < 0) return; n++; box.appendChild(opt(raw(m.name, 'b'), tag[m.uid] || tag[m.name] || '', function () { close(); fn(m); })); });
          if (!n) box.appendChild(h('p', { cls: 'tail', text: L.length ? '找不到這個名字' : '名冊裡還沒有人可以選' }));
        }
        fill('');
        close = X.dlg(title, [h('input', { cls: 'in', type: 'search', placeholder: '找名字', 'aria-label': '找名字', autocomplete: 'off', on: { input: function () { fill(this.value.trim().toLowerCase()); } } }), box], function (c) { return [btn('先不要', c)]; });
      })['catch'](function (e) { X.toast(X.errText(e), '知道了', function () {}); });
    }
    function uidOf(p) {   // QQ 群的班表只有名字：到名冊對回是誰（同名或找不到就不動）
      if (p.uid) return Promise.resolve(p.uid);
      return members().then(function (M0) { var L = M0.filter(function (m) { return m.name === p.name; }); if (L.length !== 1 || !L[0].uid) throw { msg: L.length > 1 ? '名冊裡有兩位都叫這個名字，請到班表網頁處理' : '名冊裡找不到這個人', status: 400, code: '' }; return L[0].uid; });
    }
    function seated(row) { var o = {}; row.seats.forEach(function (s) { if (!s.empty) { o[s.uid || s.name] = 1; o[s.name] = 1; } }); return o; }
    function seatDlg(row, s) {
      var P0 = s.pos.toUpperCase(), when = at(row);
      if (s.empty) { pick('排進 ' + P0 + '｜' + when, row, seated(row), function (m) { sure('要排進去嗎', '把 ' + m.name + ' 排到 ' + when + ' 的 ' + P0 + '。', '排進去', function () { run('put', arg(row, { pos: s.pos, uid: m.uid, name: m.name }), '排好了'); }); }); return; }
      var others = row.seats.filter(function (o) { return o.pos !== 'p1' && o.pos !== s.pos && o.role !== 'runner' && o.role !== 'hold'; }), close;
      close = X.dlg(P0 + '｜' + when, [h('p', { cls: 'sf-who' }, raw(s.name)), list([
        opt('換成別人', '他會離開這個位子', function () { close(); var sk = seated(row); pick('換掉 ' + s.name, row, sk, function (m) { sure('要換人嗎', when + ' 的 ' + P0 + '：' + s.name + ' 換成 ' + m.name + '。', '換人', function () { run('change', arg(row, { pos: s.pos, old: s.uid || s.name, uid: m.uid, name: m.name }), '換好了'); }); }); }),
        opt('跟別格對調', '同一班的另一個位子', function () {
          close(); var c2 = X.dlg('跟哪一格對調', [list(others.map(function (o) { return opt(h('b', {}, [o.pos.toUpperCase() + '　', o.empty ? '空位' : raw(o.name)]), '', function () { c2(); sure('要對調嗎', when + '：' + s.name + ' 從 ' + P0 + ' 換到 ' + o.pos.toUpperCase() + (o.empty ? '' : '，' + o.name + ' 換到 ' + P0) + '。', '對調', function () { run('swap', arg(row, { pos: o.pos, from: s.pos, uid: s.uid, name: s.name }), '換好了'); }); }); }))], function (c) { return [btn('先不要', c)]; });
        }),
        V.b.src === 'qq' ? opt('清空位子', '位子空出來，不取消他的報名', function () { close(); sure('要清空這個位子嗎', when + ' 的 ' + P0 + ' 會空出來，' + s.name + ' 的報名不會取消。', '清空', function () { run('bench', arg(row, { pos: s.pos }), '位子空出來了'); }); }) : null,
        opt('移除', '取消他這一班的報名', function () { close(); sure('要移除嗎', s.name + ' 在 ' + when + ' 的報名會取消，位子空出來。', '移除', function () { drop(row, s); }); }, 'bad')])], function (c) { return [btn('先不要', c)]; });
    }
    function drop(row, p) { uidOf(p).then(function (u) { return run('remove', arg(row, { uid: u }), '移除了'); })['catch'](function (e) { X.toast(X.errText(e), '知道了', function () {}); }); }
    function waitDlg(row, p, pend) {
      var when = at(row), empty = row.seats.filter(function (o) { return o.empty && o.pos !== 'p1'; }), close;
      close = X.dlg((pend ? V.b.pendWord : '候補') + '｜' + when, [h('p', { cls: 'sf-who' }, raw(p.name)), list(empty.map(function (o) {
        return opt('排進 ' + o.pos.toUpperCase(), '', function () { close(); sure('要排進去嗎', '把 ' + p.name + ' 排到 ' + when + ' 的 ' + o.pos.toUpperCase() + '。', '排進去', function () { uidOf(p).then(function (u) { return run('put', arg(row, { pos: o.pos, uid: u, name: p.name }), '排好了'); })['catch'](function (e) { X.toast(X.errText(e), '知道了', function () {}); }); }); });
      }).concat([opt('取消他的報名', '', function () { close(); sure('要取消嗎', p.name + ' 在 ' + when + ' 的報名會取消。', '取消報名', function () { drop(row, p); }); }, 'bad')]))], function (c) { return [btn('先不要', c)]; });
    }
    function rowMenu(row) {
      var when = at(row), close;
      close = X.dlg(when, [list([
        opt(row.locked ? '解鎖' : '鎖起來', row.locked ? '解開之後成員可以再報班、取消' : '鎖住之後成員不能報班、取消', function () {
          close(); if (!row.locked) { sure('要鎖起來嗎', when + ' 鎖住之後，成員不能報班也不能取消。', '鎖起來', function () { run('lock', arg(row, { on: true }), '鎖好了'); }); return; }
          var why = h('input', { cls: 'in', type: 'text', maxlength: '100', placeholder: '原因（有設定要寫才需要）', 'aria-label': '解鎖的原因' });
          X.dlg('要解鎖嗎', [h('p', { text: when + ' 解開之後，成員可以再報班和取消。' + (V.b.src === 'qq' ? '這個動作不能復原。' : '') }), V.b.src === 'qq' ? null : why], function (c) { return [btn('先不要', c), btn('解鎖', function () { c(); run('lock', arg(row, { on: false, reason: why.value.trim() }), '解鎖了'); }, 'pri')]; });
        }),
        opt('代成員報班', '幫他報這一班', function () {
          close(); pick('幫誰報｜' + when, row, seated(row), function (m) {
            X.dlg('要幫他報班嗎', [h('p', { text: '幫 ' + m.name + ' 報 ' + when + '。要取消的話，點他的名字再按「移除」或「取消他的報名」。' })], function (c) { return [btn('先不要', c), btn('報成 S6', function () { c(); run('add', arg(row, { uid: m.uid, role: 's6' }), '報好了'); }), btn('報成推手', function () { c(); run('add', arg(row, { uid: m.uid }), '報好了'); }, 'pri')]; });
          });
        }),
        row.pendN && (V.b.src !== 'qq' || S.d.role === 'admin') ? opt('確認報名', '把' + V.b.pendWord + '的 ' + row.pendN + ' 筆排進去', function () { close(); confirmRow(row); }) : null,
        opt('砍掉這一班', '座位、報名和候補一起清掉', function () { close(); X.ask('要砍掉這一班嗎', when + ' 的座位、報名和候補會一起清掉，不能復原。', '砍班', function () { run('close', arg(row, {}), '砍掉了'); }); }, 'bad')])], function (c) { return [btn('先不要', c)]; });
    }
    /* 開班、砍班：選一段時間 */
    function rangeDlg(open) {
      var d = h('input', { cls: 'in', type: 'date', value: V.b.date, min: today(), 'aria-label': '日期' }), i;
      var a = h('select', { cls: 'in', 'aria-label': '從幾點' }, []), b = h('select', { cls: 'in', 'aria-label': '到幾點' }, []), out = h('p', { cls: 'tail', role: 'status' });
      for (i = 0; i < 24; i++) a.appendChild(h('option', { value: i, text: (i < 10 ? '0' : '') + i + ' 點' })); for (i = 1; i <= 24; i++) b.appendChild(h('option', { value: i, text: (i < 10 ? '0' : '') + i + ' 點' }));
      a.value = '20'; b.value = '24';
      function hs() { return HB.range(+a.value, +b.value); }
      function say() { var n = hs().length; out.textContent = (open ? '會開 ' : '會砍掉 ') + n + ' 個時段' + (+b.value <= +a.value ? '（跨過午夜，後半是隔天的）' : '') + (open ? '' : '。座位、報名和候補會一起清掉，不能復原'); }
      a.onchange = b.onchange = say; say();
      X.dlg(open ? '開班' : '砍班', [h('label', { cls: 'sf-f' }, [h('span', { text: '哪一天' }), d]), h('div', { cls: 'sf-2' }, [h('label', { cls: 'sf-f' }, [h('span', { text: '從' }), a]), h('label', { cls: 'sf-f' }, [h('span', { text: '到' }), b])]), out], function (c) {
        return [btn('先不要', c), btn(open ? '開班' : '砍班', function () {
          if (!HB.dateOf(d.value)) { out.textContent = '先選日期'; return; } var o = { date: d.value, hours: +b.value <= +a.value ? hs().filter(function (x) { return parseInt(x, 10) >= +a.value; }) : hs() }, more = +b.value <= +a.value ? hs().filter(function (x) { return parseInt(x, 10) < +a.value; }) : [];
          c(); var nx = HB.addDays(d.value, 1), go = function () { run(open ? 'open' : 'close', more.length ? [o, { date: nx, hours: more }] : o, open ? '開好了' : '砍掉了').then(function () { if (d.value !== V.b.date) X.go('shift/' + d.value); }); };
          if (open) go(); else X.ask('要砍班嗎', HB.day(d.value, today()) + ' ' + HB.spans(o.hours) + (more.length ? ' 和 ' + HB.day(nx, today()) + ' ' + HB.spans(more) : '') + ' 的座位、報名和候補會一起清掉，不能復原。', '砍班', go);
        }, open ? 'pri' : 'bad')];
      });
    }
    /* 確認還沒排上的報名：Discord 只確認這一個時段（確認完照平常有人報班時那樣排一次，手動排過的座位不動）；QQ 群照規則重排這一天，而且只有管理員能用 */
    function confirmRow(row) {
      if (V.b.src === 'qq') { X.ask('要確認報名嗎', '會把 ' + dn(row.date) + ' 整天還沒確認的報名都確認，再照規則重排一次（跟在群裡打確認指令一樣）。這個動作不能復原。', '確認', function () { run('confirm', { date: row.date }, '排好了'); }); return; }
      X.ask('要確認報名嗎', at(row) + ' ' + V.b.pendWord + '的 ' + row.pendN + ' 筆會確認，然後照規則排一次：有空位就坐進去，沒有就到候補。', '確認', function () { run('confirm', arg(row, {}), '確認好了'); });
    }

    /* ---------- 班表頁 ---------- */
    function cell(row, s, can) {
      var lab = s.pos.toUpperCase(), kids = [h('i', { text: lab }), s.empty ? h('span', { cls: 'e', text: s.pos === 'p1' ? '沒有跑者' : '空位' }) : raw(s.name, 'n'), !s.empty && ROLE[s.role] ? h('small', { text: ROLE[s.role] }) : null];
      var run = RO && RO.cell(row, s, can);
      if (run) return h('button', { cls: 'sf-c' + (s.empty ? ' emp' : ' run'), type: 'button', 'aria-label': lab + ' 跑者 ' + (s.empty ? '沒有跑者' : s.name), 'data-fk': 'c' + rid(row) + s.pos, on: { click: run } }, kids);
      var fixed = s.pos === 'p1' || s.role === 'runner' || s.role === 'hold' || (!s.empty && !s.uid && V.b.src === 'neko');
      if (!can || fixed || (!seatOk && V.b.src === 'neko')) return h('div', { cls: 'sf-c' + (s.empty ? ' emp' : '') + (s.role === 'runner' ? ' run' : '') }, kids);
      return h('button', { cls: 'sf-c' + (s.empty ? ' emp' : ''), type: 'button', 'aria-label': lab + ' ' + (s.empty ? '空位，排人進來' : s.name), 'data-fk': 'c' + rid(row) + s.pos, on: { click: function () { seatDlg(row, s); } } }, kids);
    }
    function chips(row, L, label, pend, can) {
      if (!L.length && !(pend && row.pendN)) return null;
      return h('div', { cls: 'sf-w' }, [h('i', { text: label })].concat(L.length ? L.map(function (p) {
        return can && (p.uid || V.b.src === 'qq') ? h('button', { cls: 'chip', type: 'button', 'data-fk': 'w' + rid(row) + (p.uid || p.name), on: { click: function () { waitDlg(row, p, pend); } } }, raw(p.name)) : h('span', { cls: 'chip ro' }, raw(p.name));
      }) : [h('span', { cls: 'sf-n', text: row.pendN + ' 人' })]));
    }
    function rowCard(row) {
      var b = V.b, can = b.edit && !two() && !row.past;
      return h('section', { cls: 'bx sf-r' + (row.past ? ' past' : ''), id: 'sf-' + rid(row), 'aria-label': at(row) }, [
        h('div', { cls: 'sf-h' }, [h('b', { text: HB.span(row.hour, row.hour + 1) }), row.date !== b.date ? h('span', { cls: 'sf-t', text: '隔天' }) : null, row.car ? h('span', { cls: 'sf-t', text: row.car }) : null,
          row.locked ? h('span', { cls: 'sf-t lk', text: '已鎖' }) : null, row.past ? h('span', { cls: 'sf-t', text: '已結束' }) : row.need ? h('span', { cls: 'sf-t warn', text: '缺 ' + row.need + ' 位' }) : h('span', { cls: 'sf-t ok', text: '滿了' }),
          can ? h('button', { cls: 'btn sf-m', type: 'button', text: '更多', 'aria-label': at(row) + ' 的更多動作', 'data-fk': 'm' + rid(row), on: { click: function () { rowMenu(row); } } }) : null]),
        h('div', { cls: 'sf-s' }, row.seats.map(function (s) { return cell(row, s, can); })),
        chips(row, row.wait, '候補', false, can), chips(row, row.pend, b.pendWord, true, can)]);
    }
    function view(el) {
      var a = S.route.split('/'), d = HB.dateOf(a[1]) ? a[1] : '';
      if (V.key !== d) { V.key = d; V.b = !d && P && CAR === 1 ? P : null; V.err = null; if (!V.b || !fresh) fetchBoard(d); fresh = false; }   // 剛進設定頁時讀過今天的，不用再讀一次
      var b = V.b;
      if (!b) {
        if (V.err) { el.appendChild(X.none('班表讀不出來', X.errText(V.err))); el.appendChild(h('p', { cls: 'sf-a' }, btn('再試一次', function () { V.key = null; X.draw(); }, 'pri'))); }
        else el.appendChild(h('p', { cls: 'gate-load', role: 'status', text: '載入中…' }));
        return;
      }
      var ro = two(), ed = b.edit || (ro && editor()), days = b.days.slice();
      if (!days.some(function (x) { return x.date === b.date; })) { days.push({ date: b.date, open: b.rows.length, miss: 0, gap: 0, pending: 0 }); days.sort(function (x, y) { return x.date < y.date ? -1 : 1; }); }
      if (ro) el.appendChild(h('p', { cls: 'note', id: 'sf-two', text: '接了對方的班表，這裡只能看。要開班、排位、換人、指定跑者，請到對方的班表改' }));
      else if (!ed) el.appendChild(h('p', { cls: 'tail', id: 'sf-ro', text: '這一頁只能看。要排班請找管理員或排班身分' + (b.hidden ? '。班表設定成隱藏名字，別人會顯示成「已報名」' : '') }));
      el.appendChild(h('div', { cls: 'sf-d', role: 'group', 'aria-label': '選日期', 'data-sc': 'days' }, days.map(function (x) {
        return h('button', { type: 'button', 'aria-pressed': x.date === b.date ? 'true' : 'false', 'data-fk': 'd' + x.date, on: { click: function () { X.go(x.date === b.today ? 'shift' : 'shift/' + x.date); } } }, [h('b', { text: HB.day(x.date, b.today) }), h('small', { cls: x.miss ? 'warn' : '', text: x.date < b.today ? '已經過了' : !x.open ? '沒開班' : x.miss ? '缺 ' + x.miss + ' 位' : '滿了' })]);
      })));
      if (b.cars.length > 1) el.appendChild(b.src === 'qq' ? h('p', { cls: 'tail', id: 'sf-car1', text: '這裡只顯示第 1 車。其他車的班表請到班表網頁看' }) : X.sg(b.cars.map(function (c) { return [String(c.no), c.name]; }), String(b.car), function (v) { CAR = +v || 1; V.key = null; X.draw(); }, 'sc', '哪一台車'));
      var other = h('input', { cls: 'in', type: 'date', value: b.date, 'aria-label': '看其他日期', 'data-fk': 'dx', on: { change: function () { if (HB.dateOf(this.value)) X.go('shift/' + this.value); } } });
      el.appendChild(h('div', { cls: 'sf-bar' }, [h('label', { cls: 'sf-f' }, [h('span', { text: '其他日期' }), other]),
        ed ? btn('開班', function () { rangeDlg(true); }, 'pri', { disabled: ro, id: 'sf-open' }) : null, ed ? btn('砍班', function () { rangeDlg(false); }, '', { disabled: ro, id: 'sf-close' }) : null,
        RO ? RO.bar(b) : null, btn('重新整理', function (e) { X.busy(e.target, reload()); }, '', { id: 'sf-re' })]));
      if (ed && !ro && !seatOk && b.src === 'neko') el.appendChild(h('p', { cls: 'tail', text: '機器人還沒更新，這裡還不能排位；開班、代報、鎖班可以用' }));
      if (!b.rows.length) el.appendChild(X.none(b.date < b.today ? '這一天沒有班表紀錄' : '這一天還沒有開班', ed && !ro && !(b.date < b.today) ? '按上面的「開班」選時段' : ''));
      b.rows.forEach(function (r) { el.appendChild(rowCard(r)); });
      if (b.rows.length && ed && !ro) el.appendChild(h('p', { cls: 'tail', text: '點位子可以排人、對調、換人或移除；點候補的名字可以排進空位。' + (RO ? RO.tip() : '') + (b.src === 'qq' ? 'QQ 群的動作沒有復原，做之前會再問一次' : '排位、鎖班、確認報名做完可以復原') }));
      if (a[2] && V.seen !== S.route) {
        V.seen = S.route; var n = a[2] === 'gap' || a[2] === 'pend' ? HB.firstOf(b, a[2]) : +a[2];
        setTimeout(function () { var t = document.getElementById('sf-' + n); if (!t) return; t.className += ' hit'; try { t.scrollIntoView({ block: 'center' }); } catch (e) { t.scrollIntoView(); } }, 60);
      }
    }

    /* ---------- 時數頁 ---------- */
    var COLS = [['name', '名字'], ['push', '推車'], ['s6', 'S6'], ['run', '開車'], ['weighted', '加權合計']];
    function hkey() { return H.custom && H.from && H.to ? H.from + '~' + H.to : ''; }
    function fetchHours() {
      var k = H.key, q = H.custom && H.from && H.to ? { from: H.from, to: H.to } : null; H.sh = {};   // 他的班跟著重讀，不留舊的
      X.get('hourlist', q).then(function (d) { if (H.key !== k) return; H.d = HB.hoursOf(d && d.hourlist); H.err = H.d ? null : { code: 'old_bot', status: 0 }; X.draw(); }, function (e) { if (H.key !== k) return; H.err = e; H.d = null; X.draw(); });
    }
    function openMan(uid) {
      if (H.open === uid) { H.open = ''; X.draw(); return; } H.open = uid; var k = H.key + '|' + uid; X.draw(); if (H.sh[k]) return;
      var q = { uid: uid }; if (H.custom && H.from && H.to) { q.from = H.from; q.to = H.to; }
      X.get('hourlist', q).then(function (d) { var o = HB.hoursOf(d && d.hourlist); H.sh[k] = o && o.shifts ? HB.joinShifts(o.shifts) : []; X.draw(); }, function (e) { H.sh[k] = { err: X.errText(e) }; X.draw(); });
    }
    function manBox(uid) {
      var L = H.sh[H.key + '|' + uid];
      if (!L) return h('p', { cls: 'tail', role: 'status', text: '載入中…' }); if (L.err) return h('p', { cls: 'tail', text: L.err }); if (!L.length) return h('p', { cls: 'tail', text: '這段時間沒有排上的班' });
      L = L.filter(function (s) { return H.mode === 'plan' || s.done; }); if (!L.length) return h('p', { cls: 'tail', text: '還沒有跑完的班。切到「含預計」可以看已經排上的班' });
      return h('ul', { cls: 'hr-s' }, L.map(function (s) { return h('li', {}, [h('b', { text: HB.day(s.date, '') + ' ' + HB.span(s.from, s.to) }), h('span', { text: (H.d && H.d.cars > 1 ? '第 ' + s.car + ' 車 ' : '') + s.seat + ' ' + (KIND[s.kind] || '') + '　' + (s.to - s.from) + ' 小時' }), h('em', { cls: s.done ? 'ok' : '', text: s.done ? '已完成' : '預計' })]); }));
    }
    function hoursView(el) {
      var k = hkey(); if (H.key !== k) { H.key = k; H.d = null; H.err = null; H.open = ''; fetchHours(); }
      var d = H.d, a = h('input', { cls: 'in', type: 'date', value: H.df, 'aria-label': '從哪一天', 'data-fk': 'hf', on: { change: function () { H.df = this.value; } } }), b = h('input', { cls: 'in', type: 'date', value: H.dt, 'aria-label': '到哪一天', 'data-fk': 'ht', on: { change: function () { H.dt = this.value; } } }), bad = h('p', { cls: 'tail', role: 'status', text: H.msg || '' });
      el.appendChild(X.sg([['all', '整期'], ['pick', '選日期']], H.custom ? 'pick' : 'all', function (v) { H.custom = v === 'pick'; if (H.custom && !H.df && d) { H.df = H.from = d.first || ''; H.dt = H.to = d.last || ''; } X.draw(); }, 'hr', '範圍'));
      if (H.custom) el.appendChild(h('div', { cls: 'sf-bar' }, [h('label', { cls: 'sf-f' }, [h('span', { text: '從' }), a]), h('label', { cls: 'sf-f' }, [h('span', { text: '到' }), b]), btn('套用', function () { H.df = a.value; H.dt = b.value; H.msg = HB.okRange(H.df, H.dt) ? '' : '日期沒有選好，或是起迄顛倒了'; if (!H.msg) { H.from = H.df; H.to = H.dt; } X.draw(); }, 'pri', { id: 'hr-go' }), bad]));
      el.appendChild(X.sg([['done', '已完成'], ['plan', '含預計']], H.mode, function (v) { H.mode = v; X.draw(); }, 'hm', '算到哪裡'));
      if (!d) {
        if (H.err) { el.appendChild(X.none('時數讀不出來', X.errText(H.err))); el.appendChild(h('p', { cls: 'sf-a' }, btn('再試一次', function () { H.key = null; X.draw(); }, 'pri'))); }
        else el.appendChild(h('p', { cls: 'gate-load', role: 'status', text: '載入中…' }));
        return;
      }
      el.appendChild(h('p', { cls: 'tail', id: 'hr-w' }, ['加權合計＝推車＋S6 × 倍率，開車另外算。目前的倍率：', raw(d.weight || 'S6 ×2'), '。', H.mode === 'plan' ? '含預計＝連還沒跑的班一起算' : '跑完的班才算已完成', d.all ? '' : '。成員只看得到自己的時數']));
      if (!d.rows.length) { el.appendChild(X.none('這段時間還沒有時數', H.custom ? '換一段日期看看' : '有人排上班之後就會出現')); return; }
      var rows = HB.sortHours(d.rows, H.sort, H.mode, H.up);
      el.appendChild(h('label', { cls: 'sf-f hr-so' }, [h('span', { text: '排序' }), h('select', { cls: 'in', 'data-fk': 'hs', on: { change: function () { H.sort = this.value; H.up = false; X.draw(); } } }, COLS.map(function (c) { var o = h('option', { value: c[0], text: c[1] }); if (c[0] === H.sort) o.selected = true; return o; }))]));
      var t = h('div', { cls: 'bx hr-t', role: 'table', 'aria-label': '時數' }, [h('div', { cls: 'hr-r hr-h', role: 'row' }, COLS.map(function (c) {
        var asc = (c[0] === 'name') !== H.up;   // 名字預設由小到大，數字預設大的在前
        return h('span', { role: 'columnheader', 'aria-sort': H.sort === c[0] ? (asc ? 'ascending' : 'descending') : 'none' }, h('button', { type: 'button', text: c[1] + (H.sort === c[0] ? (asc ? ' ↑' : ' ↓') : ''), 'data-fk': 'hc' + c[0], on: { click: function () { if (H.sort === c[0]) H.up = !H.up; else { H.sort = c[0]; H.up = false; } X.draw(); } } }));
      }))]);
      rows.forEach(function (r) {
        var v = r[H.mode], op = H.open === r.uid;
        t.appendChild(h('div', { cls: 'hr-r' + (op ? ' on' : ''), role: 'row' }, [h('span', { role: 'cell', cls: 'nm' }, h('button', { type: 'button', 'aria-expanded': op ? 'true' : 'false', 'data-fk': 'hu' + r.uid, on: { click: function () { openMan(r.uid); } } }, raw(r.name))),
          h('span', { role: 'cell', 'data-l': '推車', text: v.push }), h('span', { role: 'cell', 'data-l': 'S6', text: v.s6 }), h('span', { role: 'cell', 'data-l': '開車', text: v.run }), h('span', { role: 'cell', cls: 'w', 'data-l': '加權合計', text: v.weighted })]));
        if (op) t.appendChild(h('div', { cls: 'hr-x' }, manBox(r.uid)));
      });
      el.appendChild(t);
    }
    root.addEventListener('hashchange', function () { var r = String(location.hash).replace(/^#\/?/, '').split('/')[0]; if (r !== 'shift') { V.key = null; V.seen = ''; } if (r !== 'hours') H.key = null; });   // 離開再回來就重讀一次
    var RO = root.HelperRoster ? root.HelperRoster(X, { b: function () { return V.b; }, two: two, when: at, arg: arg, sure: sure, run: run, list: list, opt: opt, seated: seated, reload: reload, twoOn: function () { TWO = true; }, stale: function () { V.key = null; ST = null; MEM = null; fresh = false; readBoard('').then(function (b) { P = b; }, function () {}); } }) : null;
    return { boot: boot, on: on, sum: sum, issues: issues, tabs: tabs, view: view, hoursView: hoursView, rosterView: RO && RO.view };
  };
})(window);
