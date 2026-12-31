/* 小幫手設定頁的智能助手：右下角一顆按鈕，點開是聊天框（手機是底部面板，桌面可固定在右側）。後端：worker/src/nekoai.js。

   NekoAI.mount({
     gid, car,                  // 哪個伺服器、第幾車（都可以給函式）
     base,                      // 後端網址，例如 GAMES_API；沒給就同網域
     link,                      // 連結代碼（可給函式）；有給就帶 X-Car-Link，不看登入
     api: function (path, o),   // 選填：頁面自己的 API（o.body，裡面已有 gid 與 car，照它送、不要換成頁面現在的），要回 Promise，失敗要 reject Error。沒給就用內建的
     dock: true,                // 選填：桌面版固定在右側並預設打開；收起來會記住（只記在這台裝置）
     onApplied: function (card, undone)   // 選填：套用或復原後，讓頁面重讀資料
   }) → { open, close, ask(text), destroy }

   - 對話只留在這一頁的記憶體，不寫 localStorage，重新整理就沒有。
   - 模型不能寫入：卡片按「套用」才由這裡送原本的 API，送之前先確認沒有人剛改過；成功的項目可以復原。
   - 所有文字用 textContent 放進畫面。相容舊 iPad Safari，所以用舊語法。 */
(function (root) {
  'use strict';
  var ASKS = ['明天還缺誰', '為什麼有人沒排上', '改成開始前 3 小時鎖班', '怎麼連試算表'], ASKS_M = ['明天還缺誰', '我為什麼沒排上', '我接下來有哪些班', '跨日的班怎麼報'];
  var MAX = 800, OFF = 'helper-ai-off', css = false;
  var CSS = '.nka,.nka *{box-sizing:border-box}' +
    '.nka{--n-ink:#70493f;--n-dim:#80675e;--n-bg:#fffaf0;--n-tan:#fbf3e6;--n-vio:#7a4fa3;--n-bad:#a8322a;color:var(--n-ink);font-size:17px;line-height:1.55;text-align:left}' +
    '.nka button{font:inherit;color:inherit;background:none;border:0;margin:0;padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    '.nka button:disabled{cursor:default;opacity:.55}' +
    '.nka :focus-visible{outline:3px solid var(--n-vio);outline-offset:2px}' +
    '.nka [hidden],.nka[hidden]{display:none!important}' +
    '.nka svg{display:block;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '.nka-fab{position:fixed;z-index:20;right:18px;right:calc(18px + env(safe-area-inset-right));bottom:18px;bottom:calc(18px + env(safe-area-inset-bottom))}' +
    '.bar:not([hidden])~.nka .nka-fab{bottom:92px;bottom:calc(92px + env(safe-area-inset-bottom))}' +   // 有「儲存」列時往上讓
    '.nka .nka-fab button{display:flex;align-items:center;justify-content:center;width:60px;height:60px;border-radius:50%;background:#9470c2;color:#fff;box-shadow:0 6px 16px rgba(107,74,144,.33)}' +
    '.nka-fab svg{width:32px;height:32px}' +
    '.nka-box{position:fixed;z-index:51;right:18px;bottom:18px;width:390px;height:640px;max-height:calc(100vh - 36px);display:flex;flex-direction:column;background:var(--n-bg);border-radius:24px;box-shadow:0 10px 34px rgba(138,106,58,.28);overflow:hidden}' +
    '.nka-dimmer{display:none}' +
    '.nka-top{display:flex;align-items:center;flex:none;padding:12px 10px 8px 20px}' +
    '.nka-top h2{margin:0 10px 0 0;font-size:22px;line-height:1.4;font-weight:inherit}' +
    '.nka-ok{font-size:16px;line-height:1.4;padding:3px 12px;border-radius:99px;background:#dfeedd;color:#3f6b45}.nka-ok.no{background:#f6e3cf;color:#8a5220}' +
    '.nka-top i{flex:1}.nka .nka-top button{min-width:44px;height:44px;padding:0 10px;border-radius:12px;font-size:16px;color:var(--n-dim)}' +
    '.nka-top svg{width:22px;height:22px;margin:auto}' +
    '.nka-log{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:8px 18px 16px}' +
    '.nka-me{margin:0 0 12px 44px;display:flex;justify-content:flex-end}.nka-me div{background:#e3d6f3;border-radius:20px 20px 6px 20px;padding:9px 16px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;min-width:0}' +
    '.nka-re{margin:0 14px 14px 0;background:#fff;border-radius:20px 20px 20px 6px;box-shadow:0 3px 0 #f0e2cd;padding:12px 16px;overflow-wrap:anywhere;word-break:break-word}' +
    '.nka-re p{margin:0 0 8px}.nka-re ul{margin:0 0 8px;padding-left:20px}.nka-re li{margin:2px 0}.nka-re b{font-weight:600}.nka-re>:last-child,.nka-re>div>:last-child{margin-bottom:0}' +
    '.nka-re .nka-step{color:var(--n-dim)}.nka-re .nka-err{color:var(--n-bad);white-space:pre-line}' +
    '.nka-asks{display:flex;flex-wrap:wrap}.nka .nka-ask{min-height:44px;padding:8px 16px;margin:0 8px 8px 0;text-align:left;border:1.5px solid #cbb3e4;border-radius:22px}' +
    '.nka-card{background:var(--n-tan);border-radius:16px;padding:12px 14px;margin:10px 0 0}' +
    '.nka-card h3{margin:0;font-size:17px;line-height:1.5;font-weight:inherit}.nka-card .why,.nka-card .note{margin:0 0 6px;font-size:16px;color:var(--n-dim)}' +
    '.nka-card dl{margin:4px 0 8px}.nka-card dt{font-size:16px;color:var(--n-dim);margin-top:6px}.nka-card dd{margin:0}.nka-card del{color:var(--n-dim)}.nka-card ins{text-decoration:none;color:var(--n-vio)}.nka-card .ar{margin:0 8px}' +
    '.nka-act{display:flex;align-items:center;flex-wrap:wrap;margin-top:8px}.nka .nka-act button,.nka .nka-re>button{min-height:44px;padding:0 20px;border-radius:14px;background:#eadfce;margin:0 8px 0 0}.nka .nka-act .go{background:#d3bfeb;color:#55327c}.nka-act span{margin-right:14px}' +
    '.nka-in{flex:none;display:flex;align-items:flex-end;margin:0 16px 16px;margin-bottom:calc(16px + env(safe-area-inset-bottom));padding:6px;background:#fff;border-radius:29px;box-shadow:0 3px 14px rgba(138,106,58,.2)}.nka-in:focus-within{box-shadow:0 0 0 3px #b99ad9}' +
    '.nka .nka-in textarea{flex:1;min-width:0;height:46px;max-height:118px;padding:11px 8px 11px 16px;margin:0;font:inherit;line-height:24px;color:inherit;background:none;border:0;outline:0;border-radius:0;resize:none;-webkit-appearance:none}' +
    '.nka-in textarea::placeholder{color:var(--n-dim);opacity:1}' +
    '.nka .nka-in button{flex:none;display:flex;align-items:center;justify-content:center;width:46px;height:46px;border-radius:50%;background:#9470c2;color:#fff}.nka-in svg{width:24px;height:24px}' +
    '@media(max-width:640px){.nka-dimmer{display:block;position:fixed;z-index:50;left:0;right:0;top:0;bottom:0;background:rgba(112,73,63,.4)}' +
    '.nka-box{left:0;right:0;bottom:0;width:auto;height:84%;max-height:none;border-radius:24px 24px 0 0}}' +
    '@media(min-width:1100px){.nka-dock .nka-box{top:0;right:0;bottom:0;height:auto;max-height:none;border-radius:0;box-shadow:-1px 0 0 #eadfce}body.nka-on{padding-right:390px}}';
  function svg(d, b) { return '<svg viewBox="0 0 ' + b + ' ' + b + '" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var ICON = svg('M5 7h22v15H14l-5 5v-5H5zM12 13v2M20 13v2', 32), CLOSE = svg('M6 6l12 12M18 6L6 18', 24), SEND = svg('M16 25V8M9 15l7-7 7 7', 32), STOP = svg('M10 10h12v12H10z', 32);
  var DEAD = /^(link_|need_|no_access|ai_off|bot_not_updated)/;   // 這些錯誤再試也沒用

  function val(x) { return typeof x === 'function' ? x() : x; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(text, cls, fn) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  /* 只認段落、「- 」清單與 **粗體**，其他原樣當文字 */
  function rich(box, text) {
    box.textContent = '';
    var ul = null, p = null;
    String(text).split('\n').forEach(function (line) {
      var m = /^\s*(?:[-*•]|\d+[.)、])\s+(.*)$/.exec(line), to;
      if (m) { p = null; if (!ul) box.appendChild(ul = el('ul')); ul.appendChild(to = el('li')); line = m[1]; }
      else { ul = null; if (!line.trim()) { p = null; return; } if (p) p.appendChild(el('br')); else box.appendChild(p = el('p')); to = p; }
      line.split('**').forEach(function (s, i, a) { if (!s) return; if (i % 2 && i < a.length - 1) to.appendChild(el('b', '', s)); else to.appendChild(document.createTextNode((i % 2 ? '**' : '') + s)); });
    });
  }
  /* SSE → on(名稱, 資料)。舊瀏覽器沒有串流就整包讀完再拆 */
  function sse(r, on, keep) {
    var buf = '';
    function eat(s) {
      buf += s; var a = buf.split(/\r?\n\r?\n/); buf = a.pop();
      a.forEach(function (x) {
        var ev = '', d = '';
        x.split(/\r?\n/).forEach(function (l) { if (l.indexOf('event:') === 0) ev = l.slice(6).trim(); else if (l.indexOf('data:') === 0) d += l.slice(5).trim(); });
        if (!ev) return; try { d = JSON.parse(d); } catch (e) { return; } on(ev, d);
      });
    }
    if (!r.body || !r.body.getReader || typeof TextDecoder === 'undefined') return r.text().then(function (t) { eat(t + '\n\n'); });
    var rd = r.body.getReader(), dec = new TextDecoder(); keep(rd);
    return (function next() { return rd.read().then(function (x) { if (x.done) return; eat(dec.decode(x.value, { stream: true })); return next(); }); })();
  }
  function kind(c) { return c.kind || '改動'; }   // 標題可能有別人取的名字，不能變成使用者或助手說過的話
  function norm(v) { return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); }

  function mount(o) {
    if (!css) { var s = el('style'); s.textContent = CSS; document.head.appendChild(s); css = true; }
    var base = String(o.base || '').replace(/\/+$/, ''), hist = [], busy = null, dead = false, me = null, gone = false, seq = 0, from = '';
    var w = el('div', 'nka' + (o.dock ? ' nka-dock' : '')), fab = el('div', 'nka-fab'), fb = btn('', '', function () { open(); }), box = el('div', 'nka-box'), dim = el('div', 'nka-dimmer');
    fb.innerHTML = ICON; fb.setAttribute('aria-label', '問小幫手'); fb.setAttribute('aria-haspopup', 'dialog'); fab.appendChild(fb);
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '小幫手'); box.hidden = dim.hidden = true;
    var top = el('div', 'nka-top'), tag = el('span', 'nka-ok'), clr = btn('清除', '', reset), x = btn('', '', function () { close(); });
    x.innerHTML = CLOSE; x.setAttribute('aria-label', '關閉'); clr.setAttribute('aria-label', '清除對話'); clr.hidden = tag.hidden = true;
    [el('h2', '', '小幫手'), tag, el('i'), clr, x].forEach(function (e) { top.appendChild(e); });
    var log = el('div', 'nka-log'), form = el('form', 'nka-in'), ta = el('textarea'), send = el('button'), live = el('div');
    ta.rows = 1; ta.placeholder = '問設定或班表'; ta.setAttribute('aria-label', '輸入問題'); ta.maxLength = MAX; send.type = 'submit'; label();
    live.setAttribute('aria-live', 'polite'); live.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)';
    form.appendChild(ta); form.appendChild(send); [top, log, form, live].forEach(function (e) { box.appendChild(e); });
    [fab, dim, box].forEach(function (e) { w.appendChild(e); }); document.body.appendChild(w);

    /* ---------- 連線 ---------- */
    function headers(j) { var H = {}, l = val(o.link); if (l) H['X-Car-Link'] = l; if (j) H['Content-Type'] = 'application/json'; return H; }
    function here() { return { gid: String(val(o.gid)), car: +val(o.car) || 1 }; }
    function where(a) { return '?gid=' + encodeURIComponent(a.gid) + '&car=' + a.car; }
    function fail(status, d) { var e = new Error(d && (d.message || d.error) || '連不上，請再試一次'); e.status = status; e.code = d && d.error || ''; return e; }
    function call(path, body, q, at) {   // at：哪個伺服器、第幾車；卡片用出卡片當時的，不是按套用當下頁面停在哪
      at = at || here();
      var i = { method: body ? 'POST' : 'GET', credentials: 'include', headers: headers(!!body) }, k, b = {};
      if (body) { for (k in body) b[k] = body[k]; b.gid = at.gid; b.car = at.car; i.body = JSON.stringify(b); }
      return fetch(base + path + where(at) + (q || ''), i).then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { if (!r.ok) throw fail(r.status, d); return d || {}; }); });
    }
    function api(path, body, at) {
      if (!o.api) return call('/car/api' + path, body, '', at);
      var b = {}, k; for (k in body) b[k] = body[k]; b.gid = at.gid; b.car = at.car;
      return o.api(path, { body: b, gid: at.gid, car: at.car });
    }

    /* ---------- 畫面 ---------- */
    function down() { log.scrollTop = log.scrollHeight; }
    function near() { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; }
    function mood(ok, s) { tag.hidden = false; tag.className = 'nka-ok' + (ok ? '' : ' no'); tag.textContent = s; }
    function label() { send.innerHTML = busy ? STOP : SEND; send.setAttribute('aria-label', busy ? '停止' : '送出'); }
    function hello(msg) {
      var d = el('div', 'nka-re'), a = el('div', 'nka-asks');
      d.appendChild(el('p', '', msg || '設定怎麼改、誰還缺班、為什麼沒排上，都可以問我喔。'));
      log.textContent = ''; log.appendChild(d); log.appendChild(a); clr.hidden = true;
      if (!dead && !msg) (me && me.role !== 'admin' ? ASKS_M : o.asks || ASKS).forEach(function (q) { a.appendChild(btn(q, 'nka-ask', function () { ask(q); })); });
    }
    function stopped(e) { dead = true; ta.disabled = send.disabled = true; mood(false, '不能用'); return e.message; }   // 聊天框還在，但不能再送
    function status() {
      return call('/nekoai').then(function (d) { if (gone) return; me = d; var no = d.read === false; mood(!d.block && !no, d.block ? '額度用完' : no ? '讀不到班表' : '讀得到班表'); if (!hist.length && !busy) hello(d.block ? d.block.message : ''); },
        function (e) { if (gone || hist.length || busy) return; if (DEAD.test(e.code || '')) hello(stopped(e)); else { mood(false, '連不上'); if (e.code) hello(e.message); } });
    }
    function reset() { stop(); hist = []; seq++; hello(); ta.focus(); }
    function stop() { if (busy) { var b = busy; busy = null; b.off = true; if (b.ac) b.ac.abort(); if (b.rd) try { b.rd.cancel().catch(function () {}); } catch (e) {} b.end(); } }

    /* ---------- 一問一答 ---------- */
    function ask(q) {
      q = String(q || '').trim();
      if (!q || dead) return;
      stop();
      if (from !== here().gid) { if (from) { hist = []; seq++; log.textContent = ''; } from = here().gid; }   // 換了伺服器：舊對話不帶過去
      if (!hist.length) log.textContent = '';
      clr.hidden = false;
      var mine = el('div', 'nka-me'); mine.appendChild(el('div', '', q)); log.appendChild(mine);
      hist.push({ role: 'user', text: q }); run();
    }
    function run() {
      var re = el('div', 'nka-re'), out = el('div'), step = el('p', 'nka-step', '想一下'), text = '', cards = [], t = { ac: typeof AbortController === 'undefined' ? null : new AbortController(), off: false }, err = null, fin = false, id = seq, at = here();
      re.appendChild(out); re.appendChild(step); log.appendChild(re); down(); busy = t; label();
      t.end = function () {   // 停止、完成、失敗都走這裡一次
        if (fin) return; fin = true; if (busy === t) busy = null; label();
        if (step.parentNode) re.removeChild(step);
        if (id !== seq) return;
        var n = near(), note = cards.map(function (c) { return '（給了建議卡片：' + kind(c) + '）'; }).join('');
        if (text || note) hist.push({ role: 'assistant', text: text + note });
        if (t.off && !err) { if (!text && !cards.length) re.appendChild(el('p', 'nka-step', '停下來了')); return; }
        if (err) {
          re.appendChild(el('p', 'nka-err', err.message)); live.textContent = err.message;
          if (DEAD.test(err.code || '')) stopped(err);
          else if (err.code !== 'cap_month') re.appendChild(btn('再試一次', '', function () { if (busy) return; if (hist.length && hist[hist.length - 1].role === 'assistant') hist.pop(); log.removeChild(re); run(); }));
        } else live.textContent = text;
        if (n) down();
      };
      function on(ev, d) {
        if (t.off) return;
        var n = near();
        if (ev === 'text') { text += d.d; rich(out, text); if (step.parentNode) re.removeChild(step); }
        else if (ev === 'step') { step.textContent = d.text; re.appendChild(step); }
        else if (ev === 'card') { cards.push(d); re.insertBefore(card(d, at), step.parentNode ? step : null); }
        else if (ev === 'clear') { text = ''; out.textContent = ''; }
        else if (ev === 'done') t.ok = true;
        else if (ev === 'error') { err = fail(0, d); if (d.error === 'cap_month') mood(false, '額度用完'); }
        if (n) down();
      }
      var i = { method: 'POST', credentials: 'include', headers: headers(true), body: JSON.stringify({ gid: at.gid, car: at.car, skin: val(o.skin) || undefined, messages: hist.slice(-12) }) };
      if (t.ac) i.signal = t.ac.signal;
      fetch(base + '/nekoai', i).then(function (r) {
        if (!r.ok) return r.json().catch(function () { return null; }).then(function (d) { throw fail(r.status, d); });
        return sse(r, on, function (rd) { t.rd = rd; });
      }).then(function () { if (!t.ok && !err && !t.off) err = new Error('連線中斷了，請再問一次。'); }, function (e) { if (!t.off) err = e.code || e.status ? e : new Error('連不上，請檢查網路再試一次。'); }).then(function () { t.end(); });
    }

    /* ---------- 改動建議：等待 → 套用中 → 已套用（可復原）→ 已復原 ---------- */
    function card(c, at) {
      var b = el('div', 'nka-card'), dl = el('dl'), act = el('div', 'nka-act'), msg = el('p', 'nka-err'), okd = [];   // okd：成功的項目要怎麼復原
      b.appendChild(el('h3', '', c.title)); if (c.reason) b.appendChild(el('p', 'why', c.reason));
      (c.rows || []).forEach(function (r) { var dd = el('dd'); dl.appendChild(el('dt', '', r.label)); dd.appendChild(el('del', '', r.from)); dd.appendChild(el('span', 'ar', '→')); dd.appendChild(el('ins', '', r.to)); dl.appendChild(dd); });
      b.appendChild(dl); (c.notes || []).forEach(function (n) { b.appendChild(el('p', 'note', n)); });
      msg.hidden = true; msg.setAttribute('role', 'alert'); b.appendChild(msg); b.appendChild(act);
      function tell(s) { msg.hidden = !s; msg.textContent = s || ''; }
      function set(txt, list) { act.textContent = ''; if (txt) act.appendChild(el('span', '', txt)); (list || []).forEach(function (q) { act.appendChild(q); }); }
      function first() { set('', [btn('套用', 'go', function () { go(false); }), btn('先不要', '', function () { set('沒有套用'); hist.push({ role: 'user', text: '（我按了先不要：' + kind(c) + '）' }); })]); }
      function undoable(txt) { set(txt, [btn('復原', '', function () { go(true); })]); }
      /* 送出前先問目前的值：有人剛改過就不蓋掉 */
      function check(undo, keys) {
        if (!c.check) return Promise.resolve();
        return call('/nekoai', null, '&keys=' + keys.join(','), at).then(function (d) {
          var want = undo ? c.check.after : c.check.before;
          keys.forEach(function (k) { if (norm(d.values && d.values[k]) !== norm(want[k])) throw new Error(undo ? '後來又有人改過，先不復原，請到設定頁看看' : '剛剛有人改過這個設定，請再問我一次'); });
        });
      }
      /* 送一項。報班、開班會回 done＝真的成功的時段，復原時只送這些 */
      function one(q, bad) {
        return api(q.path, q.body, at).then(function (d) {
          if (!q.body.by_date) return { n: 1, key: q.key, undo: q.undo };
          (d.skip || []).forEach(function (s) { bad.push(s.slot.slice(5).replace('-', '/') + '：' + s.why); });
          var by = {}, u = { by_date: by }, k, l = d.done || [];
          if (!l.length) return null;
          l.forEach(function (s) { var a = s.split(' '); (by[a[0]] = by[a[0]] || []).push(a[1]); });
          if (q.undo) for (k in q.undo.body) u[k] = q.undo.body[k];
          return { n: l.length, undo: q.undo && { path: q.undo.path, body: u } };
        });
      }
      function go(undo) {
        tell(''); set(undo ? '復原中' : '套用中');
        var list = undo ? okd.map(function (r) { return r.undo; }) : c.items, keep = [], good = [], n = 0, bad = [];
        check(undo, (undo ? okd : c.items).map(function (q) { return q.key; })).then(function () {
          return list.reduce(function (p, q, i) {   // 一項一項送，不要同時改
            return p.then(function () { return one(q, bad); }).then(function (r) { if (r) { good.push(r); n += r.n; } else keep.push(okd[i]); }, function (e) { bad.push(e.message); keep.push(okd[i]); });
          }, Promise.resolve());
        }).then(function () { return undo && !keep.length && c.after_undo ? one(c.after_undo[0], bad) : null; }).then(function () {
          okd = undo ? keep : good;
          tell(bad.join('\n'));
          if (undo && !okd.length) set('已復原'); else if (okd.length) undoable(undo ? '有幾項沒復原' : bad.length ? '套用了 ' + n + ' 項' : '已套用'); else first();
          if (n) { hist.push({ role: 'user', text: '（我按了' + (undo ? '復原' : '套用') + '：' + kind(c) + '，' + n + ' 項成功）' }); if (o.onApplied) o.onApplied(c, undo); }
        }, function (e) { tell(e.message); if (undo) undoable('已套用'); else first(); }).then(function () {
          var q = act.querySelector('button'); if (q && !box.hidden && !box.contains(document.activeElement)) q.focus();   // 按鈕換掉了，焦點不要掉到頁面最上面
        });
      }
      first(); return b;
    }

    /* ---------- 開關 ---------- */
    function open(quiet) {
      box.hidden = dim.hidden = false; fab.hidden = true; document.body.classList[o.dock ? 'add' : 'remove']('nka-on');
      if (!quiet) try { localStorage.removeItem(OFF); } catch (e) {}
      if (!log.firstChild) hello(); if (!me && !dead) status(); down(); if (!quiet) (dead ? x : ta).focus();
    }
    function close() { box.hidden = dim.hidden = true; fab.hidden = false; document.body.classList.remove('nka-on'); try { localStorage.setItem(OFF, '1'); } catch (e) {} fb.focus(); }
    function key(e) {
      if (e.key === 'Escape' || e.keyCode === 27) { e.stopPropagation(); close(); return; }
      if ((e.key !== 'Tab' && e.keyCode !== 9) || window.innerWidth > 640) return;   // 手機是蓋住整頁的面板，Tab 留在裡面
      var a = [].slice.call(box.querySelectorAll('button,textarea')).filter(function (q) { return !q.disabled && q.offsetParent; }), i = a.indexOf(document.activeElement);
      if (e.shiftKey ? i === 0 : i === a.length - 1) { e.preventDefault(); a[e.shiftKey ? a.length - 1 : 0].focus(); }
    }
    function size() { ta.style.height = '46px'; ta.style.height = Math.min(118, ta.scrollHeight) + 'px'; }
    function submit() { var q = ta.value; if (!q.trim()) return; ta.value = ''; size(); ask(q); }
    dim.addEventListener('click', close); box.addEventListener('keydown', key); ta.addEventListener('input', size);
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); if (!busy) submit(); } });
    form.addEventListener('submit', function (e) { e.preventDefault(); if (busy) stop(); else submit(); });
    var off = false; try { off = localStorage.getItem(OFF) === '1'; } catch (e) {}
    if (o.dock && !off && window.innerWidth >= 1100) open(true);
    return { open: function () { open(); }, close: close, ask: function (q) { open(); ask(q); }, destroy: function () { gone = true; stop(); document.body.classList.remove('nka-on'); if (w.parentNode) w.parentNode.removeChild(w); } };
  }
  root.NekoAI = { mount: mount, rich: rich };
})(window);
