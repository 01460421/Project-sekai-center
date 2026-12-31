/* 小幫手設定頁的「出勤」：待確認、紀錄、統計、設定，還有成員自己的出勤。資料與規則在機器人 neko_attend.py。
   機器人不會自己判定沒來，一律由管理員按。給本人看的字只寫「沒來」；統計照名字排，不做排行。這裡的動作按了就生效，不走「儲存」。 */
(function (root) {
  'use strict';
  root.HelperAttend = function (X) {
    var h = X.h, btn = X.btn, S = X.S, A = { tab: 'todo', range: 'period', state: '', q: '', d: null, key: '', open: '', mine: null, seq: 0, page: 1 };
    var COL = { ontime: 'g', late: 'y', noshow: 'r', pending: 'v', excused: 'b', relief: 'b', explained: 'b', void: '', expect: '' };
    var TABS = [['todo', '待確認'], ['list', '紀錄'], ['sum', '統計'], ['set', '設定']], RG = [['period', '本期'], ['30d', '近 30 天'], ['all', '全部']];
    function q2() { return A.tab === 'todo' ? { range: 'all', state: 'pending' } : A.tab === 'sum' ? { range: A.range } : { range: A.range, state: A.state, q: A.q, page: A.page }; }
    function when(t) { var d = new Date(t * (t < 1e11 ? 1000 : 1)), z = function (n) { return (n < 10 ? '0' : '') + n; }; return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
    function gone(e) { return e.code === 'bot_not_updated' || (e.body && e.body.error === 'bad_action') ? '機器人還沒更新到有出勤紀錄的版本' : X.errText(e); }
    function pull(el) {
      var k = JSON.stringify([A.tab, q2()]), my = ++A.seq; A.key = k;
      X.get('attend', q2()).then(function (d) { return A.tab === 'todo' && d.appeals && !d.appealRows ? X.get('attend', { range: 'all', appeal: 1 }).then(function (e) { d.appealRows = e.rows || []; return d; }) : d; }).then(function (d) { if (my !== A.seq) return; A.d = d; A.err = ''; X.attendCount(d.pending); if (S.route === 'attend') X.draw(); }, function (e) { if (my !== A.seq) return; A.err = gone(e); A.d = null; if (S.route === 'attend') X.draw(); });
    }
    function act(body, said, b) {
      var p = X.api(body).then(function (r) { A.key = ''; X.draw(); if (said) X.toast(said); return r; });
      return b ? X.busy(b, p) : p['catch'](function (e) { if (e.status === 409) A.key = ''; X.toast(X.errText(e)); X.draw(); });
    }
    function dot(r) { return h('span', { cls: 'at-tag ' + (COL[r.state] || ''), text: r.label + (r.min ? ' ' + r.min + ' 分' : '') }); }
    function line(r) { return [r.day || r.date, r.span, r.pos].filter(Boolean).join(' '); }

    /* 按「晚到」「鴿班」「有說明」先問一句；「有來」直接記 */
    function decide(r, v, b) {
      if (v === 'came') { act({ action: 'attend_decide', id: r.id, verdict: 'came', rev: r.rev }, r.name + '：有來', b); return; }
      var why = h('input', { cls: 'in', type: 'text', maxlength: 100, 'aria-label': '原因', placeholder: v === 'explained' ? '發生什麼事' : '不寫也可以' }), min = 10, T = { late: '晚到多久', noshow: '記成鴿班嗎', explained: '寫下說明' };
      X.dlg(T[v], [h('p', { cls: 'tail', text: r.name + '　' + line(r) }), v === 'late' ? h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: '晚到' }), X.numBox({ l: '晚到幾分鐘', u: '分', min: 1, max: 180, step: 5 }, 10, 'atm', function (n) { min = n; })]) : null,
        h('label', { cls: 'fl', text: '原因（本人看得到）' }), why], function (close) {
        return [btn('先不要', close), btn(v === 'noshow' ? '記成鴿班' : '記下來', function (e) { var o = { action: 'attend_decide', id: r.id, verdict: v, rev: r.rev, reason: why.value.trim() }; if (v === 'late') o.minutes = min; X.busy(e.target, X.api(o).then(function () { close(); A.key = ''; X.draw(); X.toast('記好了，之後還可以更正'); })); }, 'pri')];
      });
    }
    function todo(el, d) {
      var L = (d.rows || []).filter(function (r) { return r.state === 'pending'; });
      if (L.length) { el.appendChild(X.h5('等你確認')); L.forEach(function (r) {
        el.appendChild(h('section', { cls: 'bx at-c', id: 'at-' + r.id }, [h('div', { cls: 'at-h' }, [h('b', { text: r.name }), h('span', { text: line(r) })]), h('p', { cls: 'at-w', text: r.why || '時間到了還沒有回應' }),
          h('div', { cls: 'at-b' }, [['came', '有來', 'g'], ['late', '晚到', 'y'], ['noshow', '鴿班', 'r'], ['explained', '有說明', 'b']].map(function (v) { return h('button', { cls: 'btn ' + v[2], type: 'button', text: v[1], 'aria-label': r.name + '：' + v[1], on: { click: function (e) { decide(r, v[0], e.target); } } }); }))]));
      }); }
      var P = (d.appealRows || d.rows || []).filter(function (r) { return r.appeal && r.appeal.state === 'open'; });
      if (P.length) { el.appendChild(X.h5('有人補充說明')); P.forEach(function (r) {
        el.appendChild(h('section', { cls: 'bx at-c' }, [h('div', { cls: 'at-h' }, [h('b', { text: r.name }), dot(r), h('span', { text: line(r) })]), h('p', { cls: 'at-w', text: r.appeal.text }), h('div', { cls: 'row' }, [
          btn('接受，改成有說明', function (e) { act({ action: 'attend_answer', id: r.id, accept: true, verdict: 'explained' }, '改好了，會私訊本人', e.target); }, 'pri'), btn('維持原本', function (e) { act({ action: 'attend_answer', id: r.id, accept: false }, '會私訊本人', e.target); })])]));
      }); }
      var C = (d.acts || []).filter(function (a) { return a.state === 'ask'; });
      if (C.length) { el.appendChild(X.h5('要不要處理')); C.forEach(function (a) { el.appendChild(h('section', { cls: 'bx at-c' }, [h('div', { cls: 'at-h' }, [h('b', { text: a.name }), h('span', { text: '近 ' + a.days + ' 天累計 ' + a.count + ' 次' })]), h('p', { cls: 'at-w', text: '要「' + a.label + '」' + (a['for'] ? ' ' + a['for'] + ' 天' : '') + '嗎' }), h('div', { cls: 'row' }, [btn('好', function (e) { act({ action: 'attend_act', id: a.id, ok: true }, '好了', e.target); }, 'pri'), btn('先不要', function (e) { act({ action: 'attend_act', id: a.id, ok: false }, '', e.target); })])])); }); }
      if (!L.length && !P.length && !C.length) el.appendChild(X.none('都確認完了', '有人沒報到時會列在這裡，由你決定怎麼記'));
    }
    function rangeSeg() { return X.sg(RG, A.range, function (v) { A.range = v; A.page = 1; X.draw(); }, 'atr', '看哪段時間'); }
    function list(el, d) {
      var t = null, ST = [['', '全部結果'], ['ontime', '準時'], ['late', '晚到'], ['noshow', '沒來'], ['excused', '事先請假'], ['relief', '找到代班'], ['explained', '有說明'], ['pending', '待確認'], ['void', '不列入']];
      var se = h('select', { cls: 'in', 'aria-label': '看哪種結果', 'data-fk': 'ats', on: { change: function () { A.state = this.value; A.page = 1; X.draw(); } } }, ST.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); se.value = A.state;
      el.appendChild(rangeSeg());
      el.appendChild(h('div', { cls: 'at-f' }, [h('input', { cls: 'in', type: 'search', placeholder: '找名字', 'aria-label': '找名字', value: A.q, 'data-fk': 'atq', on: { input: function () { A.q = this.value.trim(); A.page = 1; clearTimeout(t); t = setTimeout(function () { X.draw(); }, 350); } } }), se]));
      var L = d.rows || [];
      if (!L.length) el.appendChild(X.none('沒有找到紀錄', '換個時間或名字看看'));
      else el.appendChild(h('section', { cls: 'bx' }, L.map(function (r) {
        var op = A.open === r.id, bd = null;
        if (op) bd = h('div', { cls: 'mb' }, [r.reason ? h('p', { text: '原因：' + r.reason }) : null, r.why ? h('p', { cls: 'tail', text: r.why }) : null].concat((r.log || []).map(function (g) { return h('p', { cls: 'tail', text: when(g.at) + '　' + g.who + '：' + g.from + ' → ' + g.to + (g.reason ? '（' + g.reason + '）' : '') }); }), [
          h('p', { cls: 'fl', text: '更正成' }), h('div', { cls: 'at-b' }, [['came', '有來', 'g'], ['late', '晚到', 'y'], ['noshow', '鴿班', 'r'], ['explained', '有說明', 'b']].map(function (v) { return h('button', { cls: 'btn ' + v[2], type: 'button', text: v[1], on: { click: function (e) { decide(r, v[0], e.target); } } }); })),
          h('div', { cls: 'row', style: 'margin-top:8px' }, [r.can_undo ? btn('復原上一次', function (e) { act({ action: 'attend_undo', id: r.id, rev: r.rev }, '復原好了', e.target); }) : null, btn('不列入', function (e) { act({ action: 'attend_revoke', id: r.id, rev: r.rev }, '這一筆不列入了', e.target); })])]));
        return h('div', { cls: 'mod' }, [h('div', { cls: 'mh' }, [h('button', { cls: 'mo', type: 'button', 'aria-expanded': op ? 'true' : 'false', 'data-fk': 'at' + r.id, on: { click: function () { A.open = op ? '' : r.id; X.draw(); } } }, [h('b', { text: r.name }), h('span', { cls: 'say', text: line(r) })]), dot(r)]), bd]);
      })));
      if (d.total > d.per) el.appendChild(h('div', { cls: 'row at-p' }, [btn('上一頁', function () { A.page--; X.draw(); }, '', { disabled: A.page < 2 }), h('span', { text: A.page + ' / ' + Math.ceil(d.total / d.per) }), btn('下一頁', function () { A.page++; X.draw(); }, '', { disabled: A.page * d.per >= d.total })]));
      if (L.length) el.appendChild(h('button', { cls: 'lnk', type: 'button', text: '匯出這些紀錄', on: { click: function (e) { X.busy(e.target, X.api({ action: 'attend_export', filter: q2() }).then(function (r) { X.save(r.name || 'attendance.csv', r.csv, 'text/csv'); })); } } }));
    }
    function pct(n) { return n == null ? '—' : n + '%'; }
    function sum(el, d) {
      el.appendChild(rangeSeg()); var L = d.stats || []; if (!L.length) { el.appendChild(X.none('這段時間還沒有紀錄', '')); return; }
      el.appendChild(h('section', { cls: 'bx' }, L.map(function (s) {
        var P = [['準時', s.ontime, 'g'], ['晚到', s.late, 'y'], ['沒來', s.noshow, 'r'], ['請假、代班、說明', (s.excused || 0) + (s.relief || 0) + (s.explained || 0), 'b'], ['待確認', s.pending, 'v']].filter(function (x) { return x[1]; });
        var all = P.reduce(function (a, x) { return a + x[1]; }, 0) || 1;
        return h('div', { cls: 'at-s' }, [h('div', { cls: 'at-h' }, [h('b', { text: s.name }), h('em', { text: '到班 ' + pct(s.rate) })]), h('div', { cls: 'at-bar', 'aria-hidden': 'true' }, P.map(function (x) { return h('i', { cls: x[2], style: 'width:' + x[1] / all * 100 + '%' }); })), h('p', { cls: 'at-w', text: P.map(function (x) { return x[0] + ' ' + x[1]; }).join('　') })]);
      })));
      el.appendChild(h('p', { cls: 'tail', text: '照名字排，不是排名。請假、代班和有說明的不影響到班率' }));
    }
    function setv(el, d) {
      var s = d.settings; if (!s) { el.appendChild(X.none('只有管理員能改這裡', '')); return; }
      function put(k, v) { act({ action: 'attend_set', key: k, value: v }, '存好了'); }
      function one(x) {
        var c, wide = false, id = 'as' + x.key, PP = S.d.main && S.d.main.people || [];
        if (x.type === 'bool') c = X.sw(!!x.value, x.label, function (v) { if (x.key === 'sheet' && v) X.ask('要寫進試算表嗎', '看得到試算表的人都會看到出勤。要公開給成員的表請不要開', '打開', function () { put(x.key, v); }); else put(x.key, v); }, id);
        else if (x.type === 'int') { var tm = null; c = X.numBox({ l: x.label, u: /分鐘|界線|寬限|上限/.test(x.label + x.hint) && !/天/.test(x.label) && !/次/.test(x.label) ? '分' : /次/.test(x.label) ? '次' : /天/.test(x.label + x.hint) ? '天' : '次', min: x.min, max: x.max, step: x.max > 60 && x.key !== 'late_weight' ? 5 : 1 }, x.value, id, function (n) { clearTimeout(tm); tm = setTimeout(function () { put(x.key, n); }, 900); }); }
        else if (x.type === 'choice') { wide = true; c = X.seg((x.options || []).map(function (o) { return [o.v, o.label]; }), x.value, function (v) { put(x.key, v); }, id, x.label); }
        else if (x.type === 'uids') { wide = true; var a = x.value || []; c = h('div', { cls: 'seg', role: 'group', 'aria-label': x.label }, PP.map(function (p) { var is = a.indexOf(p.uid) >= 0; return h('button', { type: 'button', 'aria-pressed': is ? 'true' : 'false', text: p.name, 'data-fk': id + p.uid, on: { click: function () { put(x.key, is ? a.filter(function (q) { return q !== p.uid; }) : a.concat([p.uid])); } } }); })); }
        else c = h('input', { cls: 'in', type: 'date', 'aria-label': x.label, value: x.value || '', 'data-fk': id, on: { change: function () { put(x.key, this.value); } } });
        return h('div', { cls: 'fd' + (wide ? ' wide' : '') }, [h('div', { cls: 'lb' }, [x.label, x.hint ? h('small', { text: x.hint }) : null]), h('div', { cls: 'ct' }, c)]);
      }
      var TOP = ['on', 'cutoff_min', 'grace_min', 'notify'], I = s.items || [];
      (s.warnings || []).forEach(function (w) { el.appendChild(h('p', { cls: 'warnl', text: typeof w === 'string' ? w : w.text || w.t || '' })); });
      el.appendChild(X.h5('常用')); el.appendChild(h('section', { cls: 'bx' }, I.filter(function (x) { return TOP.indexOf(x.key) >= 0; }).map(one)));
      el.appendChild(X.h5('累計到幾次時')); el.appendChild(h('section', { cls: 'bx' }, (s.gates || []).map(function (g) {
        var v = g.value || {}, k = g.key; function up(o) { var n = {}; for (var q in v) n[q] = v[q]; for (q in o) n[q] = o[q]; put(k, n); }
        return h('div', { cls: 'fd' + (v.on ? ' at-g' : '') }, [h('div', { cls: 'lb' }, [g.label, h('small', { text: v.on ? '近 ' + v.days + ' 天 ' + v.count + ' 次' + (v['for'] ? '，持續 ' + v['for'] + ' 天' : '') + '。會先問你' : g.hint })]), h('div', { cls: 'ct' }, X.sw(!!v.on, g.label, function (n) { up({ on: n }); }, 'ag' + k)),
          v.on ? h('div', { cls: 'at-gn' }, [['count', '幾次', 1, 50], ['days', '看幾天', 1, 365]].concat(v['for'] ? [['for', '持續幾天', 1, 90]] : []).map(function (q) { var tm = null; return h('label', {}, [q[1], h('input', { cls: 'in', type: 'text', inputmode: 'numeric', 'aria-label': g.label + '：' + q[1], value: v[q[0]], 'data-fk': 'agn' + k + q[0], on: { change: function () { var n = Math.round(+this.value); if (!(n >= q[2] && n <= q[3])) { X.toast('要在 ' + q[2] + ' 到 ' + q[3] + ' 之間'); this.value = v[q[0]]; return; } var o = {}; o[q[0]] = n; up(o); } } })]); })) : null]);
      })));
      el.appendChild(X.h5('更多')); el.appendChild(h('section', { cls: 'bx' }, I.filter(function (x) { return TOP.indexOf(x.key) < 0; }).map(one)));
      el.appendChild(h('p', { cls: 'tail', text: '這裡改了馬上生效，不用按儲存' }));
    }
    function view(el) {
      if (A.key !== JSON.stringify([A.tab, q2()])) pull();
      var d = A.d, n = d && d.pending;
      el.appendChild(X.sg(TABS.map(function (t) { return [t[0], t[1] + (t[0] === 'todo' && n ? ' ' + n : '')]; }), A.tab, function (v) { A.tab = v; A.page = 1; A.d = A.d && { pending: A.d.pending, wait: 1, settings: A.d.settings }; X.draw(); }, 'att', '出勤'));
      if (A.err) { el.appendChild(X.none('讀不到出勤紀錄', A.err)); el.appendChild(h('div', { cls: 'row', style: 'justify-content:center' }, btn('再試一次', function () { A.err = ''; A.key = ''; A.d = null; X.draw(); }, 'pri', { 'data-fk': 'atretry' }))); return; }
      if (!d || d.wait) { el.appendChild(h('p', { cls: 'tail', style: 'text-align:center;padding:40px 0', text: '載入中…' })); return; }
      if (d.on === false && A.tab !== 'set') el.appendChild(h('p', { cls: 'warnl', text: '出勤紀錄關著，新的班不會記。到「設定」可以打開' }));
      ({ todo: todo, list: list, sum: sum, set: setv })[A.tab](el, d);
    }
    /* 「我的」頁：自己的出勤，可以補充說明 */
    function mine(el) {
      if (!A.mine) { A.mine = { wait: 1 }; X.get('attend', { range: 'period' }).then(function (d) { A.mine = d.me || { none: 1 }; if (S.route === 'me') X.draw(); }, function () { A.mine = { none: 1 }; }); }
      var m = A.mine; if (!m.stats) return; var s = m.stats;
      el.appendChild(X.h5('我的出勤'));
      el.appendChild(h('div', { cls: 'st' }, [['準時', s.ontime], ['晚到', s.late], ['沒來', s.noshow]].map(function (x) { return h('div', {}, [h('b', { text: x[1] || 0 }), h('small', { text: x[0] })]); })));
      (m.acts || []).forEach(function (a) { el.appendChild(h('p', { cls: 'warnl', text: a.label + '到 ' + when(a.until) })); });
      if ((m.rows || []).length) el.appendChild(h('section', { cls: 'bx at-my', style: 'margin-top:12px' }, m.rows.slice(0, 20).map(function (r) {
        return h('div', { cls: 'fd' }, [h('div', { cls: 'lb' }, [line(r), r.reason ? h('small', { text: r.reason }) : null, r.appeal ? h('small', { text: '我的說明：' + r.appeal.text }) : null]), dot(r), r.can_appeal ? h('button', { cls: 'lnk', type: 'button', text: '補充說明', on: { click: function () {
          var t = h('textarea', { cls: 'in', maxlength: 300, 'aria-label': '補充說明' }); X.dlg('補充說明', [h('p', { cls: 'tail', text: line(r) + '。只有管理員看得到' }), t], function (close) { return [btn('先不要', close), btn('送出', function (e) { if (!t.value.trim()) { X.toast('先寫一點說明'); return; } X.busy(e.target, X.api({ action: 'attend_appeal', id: r.id, text: t.value.trim() }).then(function () { close(); A.mine = null; X.draw(); X.toast('送給管理員了'); })); }, 'pri')]; });
        } } }) : null]);
      })));
    }
    return { view: view, mine: mine, reset: function () { A.key = ''; A.mine = null; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
