/* 小幫手設定頁的三塊：試算表（自己的表＋對方的班表）、時段加權的編輯器、功能開關。畫面的小工具由 js/helper.js 傳進來（X）。
   試算表與功能開關按了就生效，不走「儲存」；時段加權跟其他設定一樣先留在畫面上，按「儲存」才送出。
   機器人那邊：試算表 action=sheet（do=config 可以帶 sheet_id、src_id，兩格一起檢查，任何一格不過兩張都不改）；
   功能開關 action=mod（豬圈負責的伺服器才有，GET 有回 mods 才顯示這一頁）。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  root.HelperMore = function (X) {
    var h = X.h, btn = X.btn, S = X.S, M = root.HelperMods;
    function cp(x) { return JSON.parse(JSON.stringify(x === undefined ? null : x)); }
    function p2(n) { return (n < 10 ? '0' : '') + n; }

    /* ---------- 時段加權：[{from, to, w}]，起 0–23、迄 1–24，迄比起小就是跨過午夜 ---------- */
    function slots(x, v, id) {
      var L = Array.isArray(v) ? v : [], max = x.maxN || 8;
      function put(i, k, q, redraw) { var a = cp(L); a[i][k] = q; L = a; X.set(x.k, a, redraw); }
      function hours(a, b, now, label, fk, fn) {
        var s = h('select', { cls: 'in', 'aria-label': label, 'data-fk': fk, on: { change: function () { fn(+this.value); } } }, []), i;
        for (i = a; i <= b; i++) s.appendChild(h('option', { value: i, text: p2(i) + ' 點' }));
        s.value = String(now); return s;
      }
      function free() { var used = {}, i; L.forEach(function (q) { var a = +q.from, b = +q.to, n = b > a ? b - a : b + 24 - a, j; for (j = 0; j < n && j < 24; j++) used[(a + j) % 24] = 1; }); for (i = 0; i < 24; i++) if (!used[i]) return i; return 0; }
      var rows = L.map(function (q, i) {
        var n = i + 1, f = +q.from, t = +q.to, note = f === 0 && t === 24 ? '整天' : f === t ? '' : t < f ? '跨過午夜，到隔天 ' + p2(t) + ' 點' : '';
        var w = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', cls: 'in', 'aria-label': '第 ' + n + ' 段的倍率', value: q.w == null ? '' : q.w, 'data-fk': id + 'w' + i, on: {
          input: function () { var z = parseFloat(this.value); put(i, 'w', isFinite(z) ? +z.toFixed(2) : 0); },
          blur: function () { this.value = L[i].w; } } });   // 離開時只整理顯示的數字，不重畫（重畫會吃掉正要按的那一下）
        return h('div', { cls: 'slt', role: 'group', 'aria-label': '第 ' + n + ' 段' }, [
          hours(0, 23, f, '第 ' + n + ' 段從幾點', id + 'f' + i, function (z) { put(i, 'from', z, true); }), h('span', { text: '到' }),
          hours(1, 24, t, '第 ' + n + ' 段到幾點', id + 't' + i, function (z) { put(i, 'to', z, true); }), h('span', { text: '×' }), w,
          h('button', { cls: 'btn', type: 'button', text: '刪除', 'aria-label': '刪掉第 ' + n + ' 段', 'data-fk': id + 'd' + i, on: { click: function () { var a = cp(L); a.splice(i, 1); X.set(x.k, a, true); } } }),
          note ? h('small', { text: note }) : null]);
      });
      return h('div', { cls: 'slts' }, rows.concat([
        L.length ? null : h('p', { cls: 'tail', text: '還沒有加權的時段，每個時段都是 ×1' }),
        h('div', { cls: 'row' }, [btn('新增一段', function () { var a = cp(L), f = free(); a.push({ from: f, to: f + 1, w: 1.5 }); X.set(x.k, a, true); }, '', { disabled: L.length >= max, 'data-fk': id + 'add' }),
          h('span', { cls: 'sltn', text: L.length + ' / ' + max + ' 段' })]),
        h('p', { cls: 'tail', text: '倍率 ' + x.min + ' 到 ' + x.max + '。跨過午夜可以直接選，像 22 點到 02 點；整天選 00 點到 24 點。兩段不能重疊，倍率 1 的段存了會自動拿掉' })]));
    }

    /* ---------- 試算表 ---------- */
    function url(id) { return !id ? '' : /^https?:/.test(id) ? id : 'https://docs.google.com/spreadsheets/d/' + id + '/edit'; }
    function idIn(x) { return (/\/d\/([\w-]+)/.exec(x) || ['', x])[1]; }
    /* 首頁小卡的一句話 */
    function sheetSum() { var s = S.d.sheet; return s.err ? '連不上' : s.two && s.src_err ? '對方的表讀不到' : s.two && s.adopted !== true ? (s.adopted === false ? '還沒接手' : '讀不到狀態') : s.sheet_id || s.two ? (s.last ? s.last + '同步' : '已連接') : '還沒連接'; }
    /* 功能開關裡的「試算表同步」跟這一頁是同一件事：這一頁接了表、關了自動同步、中斷之後，那一列跟著變（機器人也是這樣算的） */
    function modSheet() {
      var s = S.d.sheet, has = !!(s.sheet_id || s.two);
      (S.d.mods || []).forEach(function (m) { if (m.id === 'sheet') { m.on = !!(s.two || (s.sheet_id && s.auto)); m.can = has; m.note = has ? '' : '還沒接試算表'; } });
    }
    function sheetView(el) {
      var s = S.d.sheet, two = !!s.two, can = !!s.two_ok, was = url(s.sheet_id), was2 = two ? s.src_url || url(s.src_id) : '', val = was, val2 = was2, go2 = null, in1, in2, sending = false, any = !!s.sheet_id || two;
      var out = h('p', { cls: 'warnl bad', role: 'alert', id: 'sh-out', hidden: true });
      function same() { return idIn(val) === idIn(was) && idIn(val2) === idIn(was2); }
      function took(r, o) { if (r.sheet) { if (can) r.sheet.two_ok = true; S.d.sheet = r.sheet; } else if (o.sheet_id !== undefined) s.sheet_id = o.sheet_id; modSheet(); }
      /* 動作沒成功時，機器人那邊的狀態可能已經變了（像讀對方的表失敗會記下原因與修法）：重讀一次試算表的狀態再重畫。
         msg＝這次失敗的原因；重讀後畫面上看不到任何一張表的錯誤（或根本重讀不到）就把它留在頁面上，不只是一則提示 */
      function reload(msg) {
        return X.get('sheet').then(function (r) { if (r && r.sheet) { took(r, {}); X.draw(); return r.sheet; } }, function () {}).then(function (n) {
          var p = document.getElementById('sh-out'); if (msg && p && !(n && (n.err || n.src_err))) { p.textContent = msg; p.hidden = false; } return n; });
      }
      function act(q, b) { var o = { action: 'sheet' }, k; for (k in q) o[k] = q[k]; out.hidden = true; return X.busy(b, X.api(o).then(function (r) { took(r, o); X.draw(); X.toast(r.msg || '好了'); }, function (e) { reload(X.errLine(e)); throw e; })); }
      function fail(e, both) { out.textContent = X.errLine(e) + (both ? '。兩張表的設定都沒有變' : ''); out.hidden = false; }
      /* 送出：只帶有改的那一格（機器人看到鍵才會動那一張）；兩格是一起檢查的，任何一格不過就兩張都不改 */
      function link(e) {
        var o = { action: 'sheet', 'do': 'config' }, b = e.currentTarget, t = b.textContent;
        if (!val && !val2) { X.toast('先貼上連結'); return; }
        if (idIn(val) !== idIn(was)) o.sheet_id = val; if (can && idIn(val2) !== idIn(was2)) o.src_id = val2;
        out.hidden = true; sending = true; b.disabled = in1.disabled = in2.disabled = true; b.textContent = '等一下…';   // 送出中兩格也鎖住：不會送第二次，打到一半的字也不會被重畫洗掉
        X.api(o).then(function (r) {
          took(r, o);
          if (o.src_id && !(r.sheet && r.sheet.two)) { X.draw(); var p = document.getElementById('sh-out'); if (p) { p.textContent = '這隻機器人還不認得「對方的班表」，沒有接上。要先更新機器人'; p.hidden = false; } return; }
          X.draw(); X.toast(r.msg || '好了');
        }, function (e) { sending = false; in1.disabled = false; in2.disabled = !can; b.disabled = same(); b.textContent = t; fail(e, true); });
      }
      function inp(v, label, fk, fn, off) { return h('input', { cls: 'in', type: 'url', 'aria-label': label, placeholder: 'https://docs.google.com/spreadsheets/…', value: v, 'data-fk': fk, disabled: off ? true : null, on: { input: function () { fn(this.value.trim()); if (!sending) go2.disabled = same(); } } }); }

      el.appendChild(h('section', { cls: 'box' }, [h('h2', { text: '1　把試算表共用給小幫手' }),
        h('p', { text: can ? '在試算表按「共用」，貼上這個信箱。自己的表權限選「編輯者」；對方的班表請對方共用給同一個信箱，選「檢視者」就可以' : '在試算表按「共用」，貼上這個信箱，權限選「編輯者」' }),
        h('div', { cls: 'row' }, [h('input', { cls: 'in', readonly: true, style: 'flex:1 1 200px;width:auto', 'aria-label': '小幫手的信箱', value: s.service_email || '' }), btn('複製', function () { var i = this.parentNode.querySelector('input'); i.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} X.toast(ok ? '複製好了' : '長按信箱就能複製'); })])]));

      el.appendChild(h('section', { cls: 'box', id: 'sh-link' }, [h('h2', { text: '2　貼上試算表的連結' }), h('p', { text: '只填自己的表，就跟以前一樣' }),
        h('div', { cls: 'shf', id: 'sh-own' }, [h('h3', { text: '自己的表（小幫手會寫）' }),
          h('p', { cls: 'shs', text: s.sheet_id ? '已連接' + (s.name ? '「' + s.name + '」' : '') + (s.last ? '，上次同步 ' + s.last : '') : two ? '還沒填：對方看不到誰報了名' : '還沒連接' }),
          s.err ? h('p', { cls: 'warnl bad', text: (two ? '自己的表：' : '') + s.err }) : null,
          in1 = inp(val, '自己的表的連結', 'sh', function (q) { val = q; })]),
        h('div', { cls: 'shf', id: 'sh-src' }, [h('h3', { text: '對方的班表（只讀，沒有就留空）' }),
          !can ? h('p', { cls: 'warnl', text: '要先更新機器人，才能接對方的班表' })
            : h('p', { cls: 'shs', text: two ? '已連接' + (s.src_last ? '，上次讀取 ' + s.src_last : '，還沒讀過') : '沒有填：報班、查班都用自己的表' }),
          can && s.src_err ? h('p', { cls: 'warnl bad', text: '對方的班表：' + s.src_err + (s.src_hint ? '。' + s.src_hint : '') }) : null,
          in2 = inp(val2, '對方的班表的連結', 'sh2', function (q) { val2 = q; }, !can),
          can ? h('p', { cls: 'tail', text: '兩格都填：報班只記在自己的表，查班和喊班照對方的班表。對方的表小幫手一格都不寫，只需要檢視者權限' + (two ? '。要回到只有一張表，把這格清空再按「更換」' : '') }) : null]),
        out,
        h('div', { cls: 'row', style: 'margin-top:8px' }, [go2 = btn(any ? '更換' : '連接', link, 'pri', { disabled: same() }),
          any ? btn('檢查', function (e) { act({ 'do': 'check' }, e.currentTarget); }) : null, any ? btn('現在同步', function (e) { act({ 'do': 'sync' }, e.currentTarget); }) : null,
          any ? btn('中斷連接', function () {
            X.ask('要中斷連接嗎', (two ? '自己的表和對方的班表都會中斷。' : '') + '試算表裡的內容會留著，只是不再同步', '中斷', function () {
              var o = { action: 'sheet', 'do': 'config', sheet_id: '' }; if (two) o.src_id = '';
              X.api(o).then(function (r) { took(r, o); if (!r.sheet) { s.sheet_id = ''; s.name = ''; modSheet(); } X.draw(); X.toast('已經中斷'); }, function (e) { fail(e, two); X.toast(X.errText(e)); });
            });
          }, 'bad') : null])]));

      /* 接手了沒有三種：true 已經以對方的班表為準、false 還沒、其他＝機器人這次沒回狀態（不知道，不能當成已經接手） */
      if (two) el.appendChild(h('section', { cls: 'box', id: 'sh-two' }, [h('h2', { text: '以哪一張為準' }),
        s.adopted === true ? h('p', { text: '已經以對方的班表為準：查班、喊班照對方的班表，報班只記在自己的表' })
          : h('p', { cls: 'warnl', text: s.adopted === false ? '還沒接手對方的班表，小幫手照原本方式運作' : '現在讀不到對方班表的狀態，還不確定有沒有以它為準。等一下再看' }),
        s.adopted === false ? h('div', { cls: 'row' }, btn('以對方的班表為準', function (e) {
          var b = e.currentTarget;
          X.ask('要以對方的班表為準嗎', '今天以後的班表會換成對方表上的內容。原本排上、自己報班的人會變成「已報名、等排班」；對方表上沒有的班會收掉，報名會留著。之後查班和喊班都照對方的班表', '以對方的班表為準', function () { act({ 'do': 'sync', mode: 'sheet' }, b); });
        }, 'pri', { id: 'sh-adopt' })) : s.adopted === true ? null : h('div', { cls: 'row' }, btn('重新讀取', function (e) {
          X.busy(e.currentTarget, reload().then(function (n) { if (!n || typeof n.adopted !== 'boolean') X.toast('還是讀不到，等一下再試'); }));
        }, '', { id: 'sh-again' })),
        s.perm ? h('p', { cls: 'tail', text: s.perm }) : null]));

      el.appendChild(h('section', { cls: 'box' }, h('div', { cls: 'fd', style: 'padding:0' }, [h('span', { cls: 'lb' }, ['自動同步', h('small', { text: two ? '接了對方的班表時一定會自動同步，大約一分鐘一次' : '兩邊改了都會更新，大約一分鐘內' })]),
        two ? h('em', { text: '一定會' }) : X.sw(!!s.auto, '自動同步', function (v) { X.api({ action: 'sheet', 'do': 'config', auto: v }).then(function () { S.d.sheet.auto = v; modSheet(); X.draw(); X.toast(v ? '開好了' : '關掉了'); }, function (e) { X.toast(X.errText(e)); }); }, 'sa')])));
      el.appendChild(h('p', { cls: 'tail', text: '這一頁的動作按了就生效' }));
    }

    /* ---------- 功能開關：一列一個，按了就送；沒成功就把開關放回去並寫出原因 ---------- */
    var why = {}, pend = '';
    var SAME = { 'short': 'short_enabled', thanks: 'thanks_enabled' };   // 跟設定頁其他地方是同一個開關的：兩邊一起更新
    function sync() {
      (S.d.mods || []).forEach(function (m) {
        var k = SAME[m.id], mv = S.d.main && S.d.main.values; if (k && mv && k in mv) { if (M.same(S.v[k], mv[k])) S.v[k] = !!m.on; mv[k] = !!m.on; }   // 機器人現在的值一定更新；畫面上那一格只有沒被改過才跟著動
        if (m.id === 'sheet' && S.d.sheet && !S.d.sheet.two) S.d.sheet.auto = !!m.on;
      });
    }
    /* 反過來：設定頁存了缺人通知、下班感謝之後，這一頁的開關跟著變 */
    function sync2() { (S.d.mods || []).forEach(function (m) { var k = SAME[m.id], mv = S.d.main && S.d.main.values; if (k && mv && typeof mv[k] === 'boolean') m.on = mv[k]; }); }
    function flip(m, v) {
      if (pend) return; var was = !!m.on; pend = m.id; why[m.id] = ''; m.on = v; X.draw();
      X.api({ action: 'mod', key: m.id, value: v }).then(function (r) {
        var sk = (r.skipped || []).filter(function (q) { return q && q.id === m.id; })[0], now;
        pend = ''; if (Array.isArray(r.mods)) { S.d.mods = r.mods; why = {}; } else if (r.ok === false) m.on = was; if (r.features) S.d.features = r.features;   // 拿到新的清單：之前別列的「沒有改成」可能已經不成立，一起收掉
        now = (S.d.mods || []).filter(function (q) { return q.id === m.id; })[0];
        if (r.ok === false || (now && !!now.on !== v)) { why[m.id] = '沒有改成：' + (sk && sk.why || r.error || '這個功能現在不能改'); X.toast(why[m.id]); }
        else X.toast('「' + m.name + '」' + (v ? '打開了' : '關掉了'));
        sync(); X.draw();
      }, function (e) { pend = ''; m.on = was; why[m.id] = '沒有改成：' + X.errLine(e); X.draw(); X.toast(why[m.id]); });
    }
    function modsView(el) {
      var L = S.d.mods || [];
      el.appendChild(h('p', { cls: 'tail', text: '關掉的功能，指令和說明圖都不會出現。按了就生效，選單大約幾秒後更新' }));
      el.appendChild(h('section', { cls: 'bx', id: 'fmods' }, L.map(function (m) {
        var off = !m.on && m.can === false, cmd = (m.commands || []).slice(0, 12).join('、'), b = X.sw(!!m.on, m.name, function (v) { flip(m, v); }, 'fm-' + m.id);
        if (off || (pend && pend !== m.id)) b.disabled = true; if (pend === m.id) { b.setAttribute('aria-busy', 'true'); b.setAttribute('aria-disabled', 'true'); }   // 正在送的那一顆不停用（停用會丟掉鍵盤焦點），重複按由 flip 擋
        return h('div', { cls: 'fd fm', id: 'fm-' + m.id }, [h('div', { cls: 'lb' }, [m.name, m.desc ? h('small', { text: m.desc }) : null,
          h('small', { text: cmd ? '關掉後不會出現：' + cmd : '關掉後這個功能就停用' }), m.note ? h('small', { cls: 'fmn', text: m.note }) : null]), b,
          why[m.id] ? h('p', { cls: 'warnl bad', role: 'alert', text: why[m.id] }) : null]);
      })));
    }
    function modsSum() { var L = S.d.mods || [], n = L.filter(function (m) { return m.on; }).length; return '開著 ' + n + ' 個，共 ' + L.length + ' 個'; }
    return { slots: slots, sheetView: sheetView, sheetSum: sheetSum, modsView: modsView, modsSum: modsSum, sync: sync, sync2: sync2, leave: function () { why = {}; }, reset: function () { why = {}; pend = ''; } };
  };
})(typeof window !== 'undefined' ? window : globalThis);
