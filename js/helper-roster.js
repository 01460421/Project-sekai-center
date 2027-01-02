/* 小幫手設定頁的「成員」頁，以及班表上的指定跑者（P1）。畫面的小工具由 js/helper.js 傳進來（X），班表那一頁的東西由 js/helper-shift.js 傳進來（K）。
   成員：列出每位登記的成員（名字、推手／S6／二開／三開／跑者倍率、綜合力、別名、最後更新、是不是跑者），可以找名字、排序。
     管理員可以改倍率、多開、綜合力、別名（Discord 另外可以改名、填跑者倍率、刪除）；排班身分只能看；成員看不到這一頁（機器人也只給他自己那一列）。
     接了對方的班表時，表上對不到成員名字的格子會列在最上面，可以直接補成某位成員的別名。
   跑者：管理員與排班身分點班表的 P1 可以指定、換、取消跑者（可以一次指定好幾個時段）、再加一位同車的跑者；登記過跑者倍率的成員在機器人開放時可以「我來跑」與取消。
     接了對方的班表（兩表模式）時跑者以對方的表為準，這些都停用。機器人還沒更新（讀不到名冊）就不顯示成員頁、P1 也不能點。
   前半段是純函式（HelperRoll，tests/helper-board.mjs 直接測）。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var MULTI = ['單開', '雙開', '三開'], RUNID = ['runner', '跑者', '跑推兼任', '跑推+s6'];
  var KEYS = { name: 'name', bonus: 'bonus', s6: 's6_bonus', b2: 'bonus_2', b3: 'bonus_3', run: 'runner_bonus', multi: 'multi', power: 'power', aliases: 'aliases' };
  function num(x) { x = +x; return isFinite(x) ? x : 0; }
  function one(m, full) {
    return { uid: String(m.uid || ''), name: String(m.name || ''), bonus: num(m.bonus), s6: num(full ? m.s6 : m.s6_bonus), b2: num(full ? m.b2 : m.bonus_2), b3: num(full ? m.b3 : m.bonus_3), multi: MULTI.indexOf(m.multi) < 0 ? '單開' : m.multi,
      run: full ? num(m.run) : null, power: num(m.power), manual: !!m.power_manual, runner: full ? !!m.runner : RUNID.indexOf(m.identity) >= 0, aliases: (m.aliases || []).map(String), at: String(m.at || '') };
  }
  /* 對方表上對不到的格子「5/7 20:00 P4：外援 (2.3)」→ 哪一格、表上寫的名字（去掉 S6 前綴與倍率尾巴） */
  function missOf(t) { t = String(t || ''); var i = t.lastIndexOf('：'); return { text: t, name: (i < 0 ? t : t.slice(i + 1)).replace(/^S6\s+/i, '').replace(/\s*[（(][\d.]+[)）]\s*$/, '').trim().slice(0, 30) }; }
  /* Discord：機器人的名冊 → 頁面形狀。full＝名字、跑者倍率、刪除都能在這裡改 */
  function fromNeko(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.rows)) return null;
    return { src: 'neko', full: true, edit: !!r.can_edit, all: !!r.all, two: !!r.two, selfRun: !!r.self_run, mode: r.mode || 'ask', runners: num(r.runners) || 1, rows: r.rows.map(function (m) { return one(m, true); }), miss: (r.miss || []).map(missOf) };
  }
  /* QQ 群：成員 API（管理員、排班身分才有 uid；成員拿到的沒有，這一頁就不給） */
  function fromQQ(j, role) {
    if (!j || typeof j !== 'object' || !Array.isArray(j.members)) return null;
    var rows = j.members.filter(function (m) { return m && m.uid; }).map(function (m) { return one(m, false); });
    return { src: 'qq', full: false, edit: role === 'admin', all: role === 'admin' || role === 'scheduler', two: false, selfRun: false, mode: 'ask', runners: 1, rows: rows, miss: [] };
  }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  /* key＝name｜bonus｜s6｜run｜power｜at。名字由小到大，其餘大的（新的）在前；up 反過來。一樣的照名字 */
  function sort(rows, key, up) {
    var L = rows.slice();
    L.sort(function (a, b) { var x = key === 'name' ? cmp(a.name, b.name) : key === 'at' ? cmp(b.at, a.at) : num(b[key]) - num(a[key]); return (up ? -x : x) || cmp(a.name, b.name); });
    return L;
  }
  function find(rows, q, run) {
    q = String(q || '').trim().toLowerCase();
    return rows.filter(function (m) { return (!run || m.runner) && (!q || m.name.toLowerCase().indexOf(q) >= 0 || m.aliases.some(function (a) { return a.toLowerCase().indexOf(q) >= 0; })); });
  }
  function okB(v) { return v === 0 || (v >= 1.18 && v <= 3.88); }
  /* f＝表單上的值（跟一列同樣的鍵）；cur＝原本那一列。回第一個不合格的原因，都合格回空字串。只檢查有改到的欄位：原本的值就算超出這裡的範圍（以前在別處填的）也照樣放行，
     不然這位成員什麼都改不了。規則跟機器人的一樣，機器人還會再檢查一次 */
  function check(f, cur, full) {
    var L = [['bonus', '推手倍率'], ['s6', 'S6 倍率'], ['b2', '二開倍率'], ['b3', '三開倍率']], i, k, mc = f.multi !== cur.multi || f.b2 !== cur.b2 || f.b3 !== cur.b3;
    for (i = 0; i < L.length; i++) { k = L[i][0]; if (f[k] !== cur[k] && !(typeof f[k] === 'number' && okB(f[k]))) return L[i][1] + '要填 0 或 1.18 到 3.88 的數字'; }
    if (MULTI.indexOf(f.multi) < 0) return '多開只能是單開、雙開或三開';
    if (mc && f.multi !== '單開' && !(f.b2 > 0)) return f.multi + '要先填二開倍率（或改回單開）';
    if (mc && f.multi === '三開' && !(f.b3 > 0)) return '三開要先填三開倍率（或改成單開、雙開）';
    if (f.power !== cur.power && !(typeof f.power === 'number' && f.power % 1 === 0 && (f.power === 0 || (f.power >= 10000 && f.power <= 999999)))) return '綜合力要填 10000 到 999999 的整數；填 0＝讓機器人自己抓';
    if (f.aliases.join('\n') !== cur.aliases.join('\n')) {
      if (f.aliases.length > 10) return '別名最多 10 個';
      if (f.aliases.some(function (a, k) { return !a || a.length > 30 || f.aliases.indexOf(a) !== k; })) return '別名不能重複，每個最多 30 個字';
    }
    if (full) {
      if (f.name !== cur.name && (!f.name || f.name.length > 24)) return '名字要 1 到 24 個字';
      if (f.run !== cur.run && !(f.run >= 1.18 && f.run <= 3.88)) return cur.run ? '跑者倍率要填 1.18 到 3.88（登記過就不能清成 0）' : '跑者倍率要填 1.18 到 3.88；不是跑者就留 0';
    }
    return '';
  }
  /* 數字欄位上的字 → 數字。只收「12」「3.4」這種寫法；空的、0x2、1e3 都算沒填好（NaN），不會被當成 0 存進去 */
  function numOf(t) { t = String(t == null ? '' : t).trim(); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; }
  /* 表單跟原本那一列不一樣的欄位 → 機器人認得的鍵。QQ 群沒有改名、跑者倍率 */
  function diff(f, cur, full) {
    var o = {}, k;
    for (k in KEYS) { if ((k === 'name' || k === 'run') && !full) continue; if (k === 'aliases' ? f[k].join('\n') !== cur[k].join('\n') : f[k] !== cur[k]) o[KEYS[k]] = k === 'aliases' ? f[k].slice() : f[k]; }
    return o;
  }
  /* 復原用：這次改到的欄位原本的值。原本沒有跑者倍率的不能清回 0，那一欄不放。
     綜合力原本是機器人自己抓的：Discord 多帶 power_auto（數字放回去、照樣讓機器人繼續抓）；QQ 群沒有這個，送 0＝改回讓機器人抓 */
  function back(ch, cur, full) {
    var o = {}, k;
    for (k in KEYS) if (KEYS[k] in ch && !(k === 'run' && !cur.run)) o[KEYS[k]] = k === 'aliases' ? cur[k].slice() : cur[k];
    if ('power' in o && !cur.manual) { if (full) o.power_auto = true; else o.power = 0; }
    return o;
  }
  function editReq(src, uid, ch) { var b = { uid: uid }, k; for (k in ch) b[k] = ch[k]; if (src === 'neko') { b.action = 'roster_set'; return { post: b }; } return { path: '/member', body: b }; }
  function pw(n) { return n ? (Math.round(n / 1000) / 10) + ' 萬' : '—'; }
  function bn(v) { return v ? (+v).toFixed(2) : '—'; }
  function when(at) { var m = /^\d{4}-(\d\d)-(\d\d)/.exec(at || ''); return m ? (+m[1]) + '/' + (+m[2]) : '—'; }
  /* 跑者人選：skip＝這一班已經在位子上的人（uid 或名字）。登記過跑者倍率的排前面；only＝只留跑者（加同車跑者用） */
  function cands(rows, skip, only) {
    return rows.filter(function (m) { return m.name && !skip[m.uid] && !skip[m.name] && (!only || m.runner); }).sort(function (a, b) { return (b.runner ? 1 : 0) - (a.runner ? 1 : 0) || num(b.run) - num(a.run) || cmp(a.name, b.name); });
  }
  root.HelperRoll = { fromNeko: fromNeko, fromQQ: fromQQ, missOf: missOf, sort: sort, find: find, check: check, numOf: numOf, diff: diff, back: back, editReq: editReq, cands: cands, pw: pw, bn: bn, when: when, MULTI: MULTI };
  if (!root.document) return;

  var ART = root.HelperArt;
  if (ART && ART.icon) ART.icon.roster = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="11" r="4.5"/><path d="M3.5 26c0-4.7 3.8-8 8.5-8s8.5 3.3 8.5 8M21 7a4.5 4.5 0 0 1 0 8.6M24 18.6c2.7 1.2 4.5 3.8 4.5 7.4"/></svg>';
  root.HelperRoster = function (X, K) {
    var h = X.h, btn = X.btn, S = X.S, HB = root.HelperBoard, RL = root.HelperRoll;
    var R = null, Q = { q: '', sort: 'bonus', up: false, run: false }, err = null, busy = false;
    var SORT = [['bonus', '推手倍率'], ['s6', 'S6 倍率'], ['run', '跑者倍率'], ['power', '綜合力'], ['at', '最後更新'], ['name', '名字']];
    function qq() { return !!X.qq(); }
    function raw(t, cls) { return h('span', { cls: cls || '', text: t, 'data-raw': '1' }); }
    function say(e) { X.toast(X.errText(e), '知道了', function () {}); }
    function no(c) { return [btn('先不要', c)]; }

    /* ---------- 讀資料 ---------- */
    function load() {
      return (qq() ? X.car('/members').then(function (j) { return RL.fromQQ(j, S.d.role); }) : X.get('roster').then(function (d) { return RL.fromNeko(d && d.roster); }))
        .then(function (r) { R = r; err = null; }, function (e) { err = e; });
    }
    function boot() { R = null; err = null; return load().then(function () { if (R) X.redo(); }); }
    function on() { return !!(R && R.all); }
    function sum() { return R ? R.rows.length + ' 位' : ''; }
    function me() { return R && !qq() ? R.rows.filter(function (m) { return m.uid === String(S.d.uid); })[0] : null; }
    /* 這個人現在能不能自己報跑：登記過跑者倍率，而且機器人有開放（管理員不受開關限制）——照機器人給的資料判斷，機器人自己還會再擋一次 */
    function selfOk(b) { var adm = S.d.role === 'admin', m = me(); return b.src === 'qq' ? !!b.meRunner && (b.selfRun || adm) : !!(m && m.runner && (R.selfRun || adm)); }
    function post(r) { return r.post ? X.api(r.post) : X.car(r.path, r.body); }

    /* ---------- 成員頁 ---------- */
    function cellv(l, v) { return h('span', {}, [h('i', { text: l }), v]); }
    function line(m) {
      var kids = [h('span', { cls: 'ro-n' }, [raw(m.name, 'b'), m.runner ? h('em', { text: '跑者' }) : null, m.multi !== '單開' ? h('em', { cls: 'm', text: m.multi }) : null]),
        h('span', { cls: 'ro-v' }, [cellv('推手', RL.bn(m.bonus)), cellv('S6', RL.bn(m.s6)), cellv('二開', RL.bn(m.b2)), cellv('三開', RL.bn(m.b3)), R.full ? cellv('跑者', RL.bn(m.run)) : null, cellv('綜合力', RL.pw(m.power)), R.full ? cellv('更新', RL.when(m.at)) : null]),
        m.aliases.length ? h('span', { cls: 'ro-a' }, [h('i', { text: '別名' })].concat(m.aliases.map(function (a) { return raw(a); }))) : null];
      return R.edit ? h('button', { cls: 'ro-r', type: 'button', 'data-fk': 'ro' + m.uid, 'aria-label': '改 ' + m.name + ' 的資料', on: { click: function () { editDlg(m); } } }, kids) : h('div', { cls: 'ro-r' }, kids);
    }
    function refresh() { K.stale(); return load().then(function () { X.draw(); }); }
    function send(m, ch, done, undo) {
      return post(RL.editReq(R.src, m.uid, ch)).then(function (r) {
        var n = r && +r.synced_days || 0, pv = undo ? null : RL.back(ch, m, R.full), has = false, k; for (k in pv || {}) has = true;
        X.toast(done + (n ? '。今天以後 ' + n + ' 天的班表已經跟著更新' : ''), has ? '復原' : '', function () { send(m, pv, '復原好了', true)['catch'](say); });
        return refresh();
      });
    }
    /* 欄位上顯示兩位小數；沒有動過就用原本的值（3.125 不會因為顯示成 3.13 而被改掉） */
    function numIn(v, label, dec) { var t = v ? (dec ? (+v).toFixed(2) : String(v)) : '0', el = h('input', { cls: 'in', type: 'text', inputmode: dec ? 'decimal' : 'numeric', autocomplete: 'off', value: t, 'aria-label': label }); el.v0 = v; el.t0 = t; return el; }
    function nv(el) { return el.value.trim() === el.t0 ? el.v0 : RL.numOf(el.value); }
    function foc(k) { var L = document.querySelectorAll('[data-fk]'), i; for (i = 0; i < L.length; i++) if (L[i].getAttribute('data-fk') === k) { L[i].focus(); return; } }
    function fld(label, el, tip) { return h('label', { cls: 'sf-f' }, [h('span', { text: label }), el, tip ? h('small', { text: tip }) : null]); }
    function editDlg(m) {
      var al = m.aliases.slice(), out = h('p', { cls: 'tail ro-e', role: 'alert' }), gone = false;
      var name = h('input', { cls: 'in', type: 'text', maxlength: '24', autocomplete: 'off', value: m.name, 'aria-label': '名字', 'data-raw': '1' });
      var bo = numIn(m.bonus, '推手倍率', 1), s6 = numIn(m.s6, 'S6 倍率', 1), b2 = numIn(m.b2, '二開倍率', 1), b3 = numIn(m.b3, '三開倍率', 1), run = numIn(m.run, '跑者倍率', 1), pwr = numIn(m.power, '綜合力', 0);
      var mu = h('select', { cls: 'in', 'aria-label': '多開' }, RL.MULTI.map(function (x) { var o = h('option', { value: x, text: x }); if (x === m.multi) o.selected = true; return o; }));
      var chips = h('div', { cls: 'ro-al' }), add = h('input', { cls: 'in', type: 'text', maxlength: '30', autocomplete: 'off', placeholder: '表上寫的另一個名字', 'aria-label': '新的別名', 'data-raw': '1' });
      function drawAl() {
        chips.innerHTML = ''; if (!al.length) chips.appendChild(h('span', { cls: 'tail', text: '還沒有別名' }));
        al.forEach(function (a, i) { chips.appendChild(h('button', { cls: 'chip', type: 'button', 'aria-label': '拿掉別名 ' + a, on: { click: function () { al.splice(i, 1); drawAl(); } } }, [raw(a), h('b', { text: '×', 'aria-hidden': 'true' })])); });
      }
      function addAl() { var v = add.value.trim(); if (!v) return; if (al.indexOf(v) < 0) al.push(v); add.value = ''; drawAl(); }
      function form() { return { name: name.value.replace(/[<>`]/g, '').trim(), bonus: nv(bo), s6: nv(s6), b2: nv(b2), b3: nv(b3), run: R.full ? nv(run) : m.run, multi: mu.value, power: nv(pwr), aliases: al }; }
      drawAl();
      X.dlg('改成員資料', [h('p', { cls: 'sf-who' }, raw(m.name)),
        R.full ? fld('名字', name, '改了之後，今天以後班表上的名字一起換') : null,
        h('div', { cls: 'sf-2' }, [fld('推手倍率', bo), fld('S6 倍率', s6)]), h('div', { cls: 'sf-2' }, [fld('多開', mu), fld('二開倍率', b2), fld('三開倍率', b3)]),
        h('div', { cls: 'sf-2' }, [R.full ? fld('跑者倍率', run) : null, fld('綜合力', pwr)]),
        h('p', { cls: 'tail', text: '倍率填 0＝沒有；綜合力填 0＝讓機器人自己抓。' + (R.full ? '填了跑者倍率他就算跑者，之後不能清成 0。' : '改名、跑者倍率、刪除請在群裡用指令。') }),
        h('div', { cls: 'sf-f' }, [h('span', { text: '別名（兩張試算表比對名字用）' }), chips, h('div', { cls: 'ro-ad' }, [add, btn('加', addAl, '', { 'aria-label': '加這個別名' })])]),
        h('p', { cls: 'tail', text: '存了之後，今天以後班表上他的倍率會一起換，並照新倍率重排（手動排過的位子不動）；過去的班表不變。' })], function (c) {
        return [out, btn('先不要', c), R.full ? btn('刪除成員', function () { c(); delDlg(m); }, 'bad', { id: 'ro-del' }) : null, btn('存起來', function (e) {
          addAl(); var f = form(), bad = RL.check(f, m, R.full), ch = bad ? null : RL.diff(f, m, R.full), any = false, k; for (k in ch || {}) any = true;
          if (bad || !any) { out.textContent = bad || '沒有改到任何東西'; return; }
          if (busy) { out.textContent = '上一個還在存，等它存完再按一次'; return; } busy = true; e.target.disabled = true; out.textContent = '';
          /* 存的時候對話框可能已經被關掉：失敗的原因改用提示說，不然看起來像存好了 */
          send(m, ch, '改好了').then(function () { busy = false; if (!gone) { c(); foc('ro' + m.uid); } }, function (x) {
            busy = false; e.target.disabled = false; x = '沒有存成功：' + X.errText(x); if (gone) X.toast(m.name + ' ' + x, '知道了', function () {}); else out.textContent = x; });
        }, 'pri', { id: 'ro-save' })].filter(Boolean);
      }, function () { gone = true; });
      out.parentNode.className += ' ro-ft';   // 原因放在固定的按鈕列裡：不用捲就看得到
    }
    function delDlg(m) {
      X.api({ action: 'roster_del', uid: m.uid, dry: true }).then(function (r) {
        var t = '名冊會拿掉 ' + m.name + '。' + (r.slots ? '今天以後的班表上，他的座位、報名和候補會清掉（' + r.days + ' 天、' + r.slots + ' 個時段），空出來的位子照規則重排。' : '今天以後的班表上沒有他的班。') + '過去的班表和時數紀錄會留著。'
          + (r.runs ? '他還是 ' + r.runs + ' 個時段的跑者：刪除之後那些時段還會留著他的名字，請先到班表換跑者。' : '') + '刪除之後不能復原，他要回來得重新登記。';
        X.ask('要刪除這位成員嗎', t, '刪除', function () { X.api({ action: 'roster_del', uid: m.uid }).then(function (x) { X.toast('刪除了' + (x.slots ? '，清掉 ' + x.slots + ' 個時段的班' : '')); return refresh(); })['catch'](say); });
      })['catch'](say);
    }
    /* 選一位成員（補別名、挑跑者共用）。L＝要列的人；sub(m)＝名字下面那一行 */
    function pick(title, L, sub, fn, note) {
      var box = h('div', { cls: 'sf-l', 'data-sc': 'pick' }), close;
      function fill(q) {
        box.innerHTML = ''; var n = 0;
        RL.find(L, q).forEach(function (m) { n++; box.appendChild(K.opt(raw(m.name, 'b'), sub(m), function () { close(); fn(m); })); });
        if (!n) box.appendChild(h('p', { cls: 'tail', text: L.length ? '找不到這個名字' : '沒有可以選的人' }));
      }
      fill('');
      close = X.dlg(title, [h('input', { cls: 'in', type: 'search', placeholder: '找名字', 'aria-label': '找名字', autocomplete: 'off', on: { input: function () { fill(this.value); } } }), box, note ? h('p', { cls: 'tail', text: note }) : null], no);
    }
    function missBox() {
      var seen = {}, L = R.miss.filter(function (x) { if (!x.name || seen[x.name]) return false; seen[x.name] = 1; return true; });
      return h('section', { cls: 'bx ro-m', id: 'ro-miss', 'aria-label': '對不到名字的格子' }, [h('b', { text: '對方的班表上有 ' + L.length + ' 個名字對不到成員' }),
        h('p', { cls: 'tail', text: '這些格子先照表上的字排上去，算不到他的時數、也提醒不到他。把表上的名字補成那位成員的別名，下次讀表就對得上。' + (R.edit ? '' : '補別名要請管理員') })].concat(L.map(function (x) {
        return h('div', { cls: 'ro-mi' }, [h('span', {}, [raw(x.name, 'b'), h('small', {}, raw(x.text))]), R.edit ? btn('補成別名', function () {
          pick('「' + x.name + '」是誰', RL.sort(R.rows, 'name'), function (m) { return m.aliases.join('、'); }, function (m) {
            X.ask('要補成別名嗎', '把「' + x.name + '」加到 ' + m.name + ' 的別名。之後表上寫這個名字就算是他。', '加別名', function () { send(m, { aliases: m.aliases.concat(m.aliases.indexOf(x.name) < 0 ? [x.name] : []) }, '加好了，下次讀對方的表就會對上')['catch'](say); });
          });
        }, '', { 'data-fk': 'mi' + x.name }) : null]);
      })));
    }
    function view(el) {
      if (!R) { el.appendChild(X.none('名冊讀不出來', err ? X.errText(err) : '')); el.appendChild(h('p', { cls: 'sf-a' }, btn('再試一次', function (e) { X.busy(e.target, refresh()); }, 'pri'))); return; }
      if (!R.edit) el.appendChild(h('p', { cls: 'tail', id: 'ro-ro', text: '這一頁只能看。要改成員的資料請找管理員' }));
      if (R.miss.length) el.appendChild(missBox());
      var so = h('select', { cls: 'in', 'data-fk': 'rs', on: { change: function () { Q.sort = this.value; Q.up = false; X.draw(); } } }, SORT.filter(function (c) { return R.full || (c[0] !== 'run' && c[0] !== 'at'); }).map(function (c) { var o = h('option', { value: c[0], text: c[1] }); if (c[0] === Q.sort) o.selected = true; return o; }));
      el.appendChild(h('div', { cls: 'sf-bar' }, [h('label', { cls: 'sf-f' }, [h('span', { text: '找名字或別名' }), h('input', { cls: 'in', type: 'search', value: Q.q, autocomplete: 'off', 'data-fk': 'rq', 'data-raw': '1', on: { input: function () { Q.q = this.value; fill(); } } })]),
        h('label', { cls: 'sf-f' }, [h('span', { text: '排序' }), so]), btn(Q.up ? '反過來排' : '照順序排', function () { Q.up = !Q.up; X.draw(); }, '', { 'aria-pressed': Q.up ? 'true' : 'false', 'data-fk': 'ru' }),
        btn('只看跑者', function () { Q.run = !Q.run; X.draw(); }, '', { 'aria-pressed': Q.run ? 'true' : 'false', 'data-fk': 'rr' }), btn('重新整理', function (e) { X.busy(e.target, refresh()); }, '', { id: 'ro-re' })]));
      var box = h('div', { cls: 'bx ro-t', id: 'ro-list' }), cnt = h('p', { cls: 'tail', role: 'status' });
      function fill() {
        var L = RL.sort(RL.find(R.rows, Q.q, Q.run), Q.sort, Q.up); box.innerHTML = '';
        cnt.textContent = L.length === R.rows.length ? '共 ' + L.length + ' 位' : '共 ' + R.rows.length + ' 位，符合的有 ' + L.length + ' 位';
        if (!L.length) box.appendChild(h('p', { cls: 'tail', text: R.rows.length ? '沒有符合的成員' : '名冊還沒有人。成員在聊天室登記倍率之後就會出現在這裡' }));
        L.forEach(function (m) { box.appendChild(line(m)); });
      }
      fill(); el.appendChild(cnt); el.appendChild(box);
      if (R.edit) el.appendChild(h('p', { cls: 'tail', text: '點成員可以改倍率、多開、綜合力和別名' + (R.full ? '，也可以改名、填跑者倍率或刪除' : '') + '。改了倍率，今天以後班表上他的倍率會跟著換、並照新倍率重排；過去的班表不變。存完可以復原' }));
    }

    /* ---------- 班表上的跑者 ---------- */
    function mine(b, s) { return b.src === 'qq' ? !!s.mine : !!s.uid && s.uid === String(S.d.uid); }
    /* 班表頁畫每一格時來問：這一格點了要做什麼（null＝照原本的，不能點）。can＝這個人能排班、不是兩表、這一班還沒結束 */
    function cell(row, s, can) {
      var b = K.b(); if (!R || !b || row.past || K.two()) return null;
      if (s.pos === 'p1') return can ? function () { p1Dlg(row, s); } : selfOk(b) ? function () { meDlg(row, s); } : null;
      if (s.empty || s.role !== 'runner') return null;
      if (can && b.src === 'neko' && s.uid) return function () { coDlg(row, s); };
      return !can && mine(b, s) && selfOk(b) ? function () { meDlg(row, s); } : null;
    }
    function assigned(s) { return !s.empty && !s.dflt; }
    function pickRun(title, row, only, fn) {
      var skip = K.seated(row), n = 0;   // 候補、報名名單裡的人機器人也算「已經在這一班」，選了一定退回，所以不列
      row.wait.concat(row.pend).forEach(function (w) { skip[w.uid || w.name] = 1; skip[w.name] = 1; n++; });
      pick(title, RL.cands(R.rows, skip, only), function (m) { return m.runner ? '跑者' + (m.run ? ' ' + RL.bn(m.run) : '') : '沒登記跑者倍率，用推手倍率'; }, fn, n ? '這一班候補或報名名單裡的人不在這裡：要他當跑者，先到班表把他的報名取消' : '');
    }
    /* 指定給哪幾個時段：這一頁上還沒結束的班都可以一起選，預設只有點的那一班 */
    function hoursDlg(row, m) {
      var b = K.b(), L = b.rows.filter(function (r) { return !r.past; }), onn = {}, box = h('div', { cls: 'ro-al', role: 'group', 'aria-label': '哪幾個時段' }), out = h('p', { cls: 'tail ro-e', role: 'alert' });
      function id(r) { return r.date + ' ' + r.key; }
      function go() {
        var by = {}, A = [], d, n = 0; L.forEach(function (r) { if (onn[id(r)]) { (by[r.date] = by[r.date] || []).push(r.key); n++; } });
        for (d in by) A.push({ date: d, hours: by[d], uid: m.uid, name: m.name });
        if (!n) return false; K.sure('要指定跑者嗎', '把 ' + m.name + ' 設成這 ' + n + ' 個時段的跑者（P1）。原本的跑者會被換掉，推手不動。', '指定', function () { K.run('runner', A, '指定好了'); });
      }
      onn[id(row)] = 1; if (L.length < 2) { go(); return; }
      L.forEach(function (r) {
        var c = h('button', { cls: 'chip', type: 'button', 'aria-pressed': onn[id(r)] ? 'true' : 'false', text: (r.date !== b.date ? '隔天 ' : '') + HB.span(r.hour, r.hour + 1), on: { click: function () { onn[id(r)] = !onn[id(r)]; c.setAttribute('aria-pressed', onn[id(r)] ? 'true' : 'false'); } } });
        box.appendChild(c);
      });
      X.dlg('要指定哪幾個時段', [h('p', { cls: 'sf-who' }, raw(m.name)), h('p', { cls: 'tail', text: '可以一次選好幾個時段。只會改已經開班、還沒結束的' }), box, out], function (c) {
        return [btn('先不要', c), btn('全部選', function () { L.forEach(function (r) { onn[id(r)] = 1; }); Array.prototype.forEach.call(box.children, function (x) { x.setAttribute('aria-pressed', 'true'); }); }), btn('下一步', function () { if (go() === false) out.textContent = '至少選一個時段'; else c(); }, 'pri')];
      });
    }
    function p1Dlg(row, s) {
      var b = K.b(), when = K.when(row), has = assigned(s), so = selfOk(b), my = mine(b, s), close;
      function choose() { pickRun((has ? '換成哪一位跑者' : '指定跑者') + '｜' + when, row, false, function (m) { hoursDlg(row, m); }); }
      if (!has && !so) { choose(); return; }
      close = X.dlg('跑者（P1）｜' + when, [h('p', { cls: 'sf-who' }, s.empty ? h('span', { text: '還沒有指定跑者' }) : [raw(s.name), s.dflt ? h('small', { text: '（預設的跑者）' }) : null]), K.list([
        K.opt(has ? '換跑者' : '指定跑者', has ? '他不再是這一班的跑者，推手不動' : '從名冊挑一位', function () { close(); choose(); }),
        has && b.src === 'neko' ? K.opt('再加一位跑者', '跟他同車，佔一個 P 位', function () { close(); pickRun('加哪一位跑者｜' + when, row, true, function (m) { K.sure('要加這位跑者嗎', when + '：' + m.name + ' 跟 ' + s.name + ' 同車，佔一個 P 位。', '加進來', function () { K.run('runadd', K.arg(row, { hours: [row.key], uid: m.uid }), '加好了'); }); }); }) : null,
        so && !my ? K.opt('我來跑', has ? '已經有跑者，會再問你要同車還是另開一台' : '這一班由你開車', function () { close(); meGo(row, s); }) : null,
        my ? K.opt('取消我的報跑', '', function () { close(); meOff(row); }, 'bad') : null,
        has ? K.opt('取消跑者', '變回沒有指定；班和推手都留著', function () { close(); K.sure('要取消跑者嗎', when + ' 的跑者 ' + s.name + ' 會拿掉，變回沒有指定。班還開著，推手不動。', '取消跑者', function () { K.run('runner', K.arg(row, { hours: [row.key], uid: '' }), '取消了'); }); }, 'bad') : null])], no);
    }
    function coDlg(row, s) {
      var when = K.when(row), close;
      close = X.dlg(s.pos.toUpperCase() + ' 跑者｜' + when, [h('p', { cls: 'sf-who' }, raw(s.name)), K.list([K.opt('移除這位跑者', '他不再跟車，位子空出來', function () { close(); K.sure('要移除嗎', s.name + ' 不再是 ' + when + ' 的跑者，位子空出來。', '移除', function () { K.run('remove', K.arg(row, { uid: s.uid }), '移除了'); }); }, 'bad')])], no);
    }
    /* 跑者本人：我來跑、取消。結果照機器人回的字說；已經有跑者而且設定是「先問」時，給同車／另開一台兩顆 */
    function meSend(a) {
      var b = K.b(); if (busy) { X.toast('上一個動作還在處理，等它做完再按一次', '知道了', function () {}); return; }
      busy = true; X.toast('處理中…'); if (b.car > 1) a.car = b.car;
      /* hs＝已經有別的跑者、還沒報到的時段：問同車還是另開一台，只再送這幾個 */
      function ask2(hs, pre) {
        var te = document.getElementById('toast'); if (te) te.hidden = true;   // 提示會蓋住對話框，要說的都寫在對話框裡
        function again(mode) { var n = { date: a.date, hours: hs, on: true, mode: mode }; meSend(n); }
        X.dlg('這個時段已經有跑者了', [pre ? h('p', { cls: 'tail', text: pre }) : null, h('p', { text: HB.spans(hs) + ' 已經有跑者。要跟他同一台車（你佔一個 P 位），還是另外開一台車？' })], function (c) { return [btn('先不要', c), btn('另開一台', function () { c(); again('multi'); }), btn('同車', function () { c(); again('same'); }, 'pri')]; });
      }
      post(HB.reqs(b.src, 'runme', a)[0]).then(function (r) {
        r = r || {}; busy = false; var t = HB.tally([r]), dn = (r.done || []).map(function (x) { return String(x).slice(-5); }), hs = a.hours || [a.hour];
        var rest = hs.filter(function (x) { return dn.indexOf(x) < 0; }), why = t.bad.join('；') || (rest.length && String(r.msg || '').replace(/；?按[^；]*工具列[^；]*$/, '')) || '', say2;
        if (a.on === false) say2 = t.ok ? '取消了' + (r.cleared ? '，這一班的 ' + r.cleared + ' 位推手也一起清掉了' : '') + (why ? '。有些沒有取消：' + why : '') : '沒有成功：' + (why || '這些時段都沒有動');
        else say2 = t.ok ? (why ? '只報到 ' + HB.spans(dn) + '。其餘的沒有報到：' + why : '報好了') : '沒有成功：' + (why || '這些時段都沒有動');   // 只報到一部分要講清楚哪幾個、為什麼
        if (r.choose && !a.mode && (r.ask || rest).length) ask2(r.ask || rest, t.ok ? say2 : '');
        else if (t.ok && !why) X.toast(say2); else X.toast(say2, '知道了', function () {});
        return K.reload();
      }, function (e) { busy = false; var bd = e && e.body || {}; if (bd.code === 'two_sheet') K.twoOn(); if (bd.choose && !a.mode) { ask2(a.hours || [a.hour]); } else say(e); return K.reload(); });
    }
    function meGo(row, s) { K.sure('要報跑嗎', K.when(row) + ' 由你當跑者' + (assigned(s) ? '（已經有跑者 ' + s.name + '，等一下再選同車或另開一台）' : '') + '。', '我來跑', function () { meSend(K.arg(row, { hours: [row.key], on: true })); }); }
    function meOff(row) { X.ask('要取消報跑嗎', K.when(row) + '：你是主跑的話，這一班會整個取消，已經報名的推手也會一起清掉；有另一位同車的跑者就由他接手。你是同車的第 2 位跑者的話，只有你離開。', '取消報跑', function () { meSend(K.arg(row, { hours: [row.key], on: false })); }); }
    function meDlg(row, s) { if (mine(K.b(), s)) meOff(row); else meGo(row, s); }
    /* 我來跑：選一段時間（還沒開的時段會順便開班） */
    function meRange() {
      var b = K.b(), far = HB.addDays(b.today, 14), d = h('input', { cls: 'in', type: 'date', value: b.date < b.today ? b.today : b.date, min: b.today, max: far, 'aria-label': '日期' }), i;   // 機器人只收今天起 14 天
      var a = h('select', { cls: 'in', 'aria-label': '從幾點' }, []), z = h('select', { cls: 'in', 'aria-label': '到幾點' }, []), out = h('p', { cls: 'tail', role: 'status', text: '還沒開的時段會順便開班，推手就可以報名' });
      for (i = 0; i < 24; i++) a.appendChild(h('option', { value: i, text: (i < 10 ? '0' : '') + i + ' 點' })); for (i = 1; i <= 24; i++) z.appendChild(h('option', { value: i, text: (i < 10 ? '0' : '') + i + ' 點' }));
      a.value = '20'; z.value = '24';
      X.dlg('我來跑', [h('label', { cls: 'sf-f' }, [h('span', { text: '哪一天' }), d]), h('div', { cls: 'sf-2' }, [h('label', { cls: 'sf-f' }, [h('span', { text: '從' }), a]), h('label', { cls: 'sf-f' }, [h('span', { text: '到' }), z])]), out], function (c) {
        return [btn('先不要', c), btn('我來跑', function () {
          if (!HB.dateOf(d.value) || d.value < b.today || d.value > far) { out.textContent = '日期要在今天到 ' + HB.day(far) + ' 之間'; return; } if (+z.value <= +a.value) { out.textContent = '結束要比開始晚；跨過午夜請分兩次報'; return; }
          c(); meSend({ date: d.value, hours: HB.range(+a.value, +z.value), on: true });
        }, 'pri')];
      });
    }
    /* 班表頁上面那一排多的按鈕 */
    function bar(b) { return R && !(b.date < b.today) && selfOk(b) ? btn('我來跑', meRange, '', { id: 'sf-runme', disabled: K.two() }) : null; }
    return { boot: boot, on: on, sum: sum, view: view, cell: cell, bar: bar, tip: function () { return R ? '點 P1 可以指定、換或取消跑者。' : ''; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
