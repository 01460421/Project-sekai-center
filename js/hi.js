/* hi（hi.html）：獨立的 AI 聊天頁。後端是自架 Worker 的 /hi/*（worker/src/hi.js），回答在那邊跑完並存檔，
   這頁只是「看著它長出來」：斷線、重新整理、換到別的對話都不影響回答，回來用 /stream 接續。
   - 送出後的回應是 SSE：start、text、step、think、source、file、title、done、error；沒收到 done／error 就斷了 → 自動接續。
   - 回答一律經 js/himd.js 跳脫後才進 innerHTML；其他文字都用 textContent。
   - 介面字串的翻譯沿用 js/i18n.js（DOM 上換字）；使用者與 AI 的內容掛 translate="no"，裡面的介面字（複製鈕、步驟）先用 T() 翻好再放。
   相容舊 iPad Safari：不用 .at()、??=、lookbehind、<dialog> 之類；沒有 ReadableStream 就等整段收完再畫。 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  var API = 'https://games.project-sekai-center.com';
  // 本機測試：?api=http://127.0.0.1:<埠>。只在本機認，正式站上的連結不能把人導去別的後端
  try { var qa = new URLSearchParams(location.search).get('api'); if (LOCAL && /^http:\/\/127\.0\.0\.1:\d+$/.test(qa || '')) API = qa; } catch (e) {}
  var TOUCH = !!window.matchMedia && matchMedia('(hover:none) and (pointer:coarse)').matches;
  var MAX_SIZE = 20 * 1024 * 1024, MAX_FILES = 8, STALL = 45000;
  var EXT_IMG = /^(png|jpe?g|webp|gif)$/, EXT_DOC = /^(pdf|docx|xlsx|pptx)$/;
  var EXT_TXT = /^(csv|tsv|json|xml|txt|md|markdown|log|srt|ini|toml|ya?ml|py|js|mjs|cjs|ts|tsx|jsx|html?|css|scss|java|kt|c|h|cpp|hpp|cc|cs|go|rs|rb|php|swift|sql|sh|bash|ps1|bat|r|lua|dart|vue|svelte|tex)$/;   // 跟 worker/src/hi.js 的 EXT 一致
  $('file').accept = 'image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.log,.html,.css,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.swift,.kt,.sh,.sql,.tex,.srt';

  var me = null, chats = [], cur = '', live = null, files = [], sending = false, stick = true, blobs = {}, openSeq = 0;

  /* ---------- 小工具 ---------- */
  var I18 = null;
  function T(s) { try { return I18 ? I18.tr(s) : s; } catch (e) { return s; } }
  function F(s) { var a = arguments; return s.replace(/\{(\d)\}/g, function (_, i) { return a[+i + 1]; }); }   // 整句一個字串，js/i18n.js 才能整句翻
  function h(tag, at) {
    var e = document.createElement(tag), k;
    for (k in at || {}) if (at[k] != null && at[k] !== false) { if (k === 'on') { for (var ev in at.on) e.addEventListener(ev, at.on[ev]); } else e.setAttribute(k, at[k] === true ? '' : at[k]); }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c != null && c !== false) e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
    return e;
  }
  var ICON = { copy: 'M9 9h10v11H9zM5 15V4h10', ok: 'M5 12.5l4.500 4.500L19 7.500', redo: 'M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', more: 'M5 12h.01M12 12h.01M19 12h.01', x: 'M6 6l12 12M18 6L6 18', go: 'M9 6l6 6-6 6', up: 'M12 19V5M6 11l6-6 6 6', edit: 'M4 20h4L19 9l-4-4L4 16z', del: 'M5 7h14M10 4h4M7 7l1 13h8l1-13' };
  function ic(k) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', k === 'stop' ? 'rect' : 'path');
    s.setAttribute('class', 'i'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    if (k === 'stop') { ['x', 'y'].forEach(function (a) { p.setAttribute(a, 7); }); ['width', 'height'].forEach(function (a) { p.setAttribute(a, 10); }); p.setAttribute('rx', 2); p.setAttribute('class', 'fill'); } else p.setAttribute('d', ICON[k]);
    if (k === 'more') p.setAttribute('stroke-width', 3);
    s.appendChild(p); return s;
  }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  function btn(label, icon, fn, cls) { return h('button', { type: 'button', 'class': cls, on: { click: fn } }, icon && ic(icon), h('span', null, label)); }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB'; }
  function extOf(name) { var m = /\.([A-Za-z0-9]{1,8})$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
  function store(area, k, v) { try { var s = window[area]; if (v === undefined) return s.getItem(k) || ''; if (v) s.setItem(k, v); else s.removeItem(k); } catch (e) {} return ''; }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function warn(t) { $('warnT').textContent = t || ''; $('warn').hidden = !t; }
  function say(t) { $('say').textContent = ''; setTimeout(function () { $('say').textContent = t; }, 60); }

  /* ---------- 後端 ---------- */
  function fail(status, d) {
    var code = (d && d.error) || 'http_' + status;
    var m = (d && d.message) || (status === 429 ? '現在太多人在用，等一下再試' : status >= 500 ? '伺服器暫時有問題，等一下再試' : F('發生錯誤（{0}）', status));
    return Object.assign(new Error(m), { status: status, code: code });
  }
  function netErr() { return Object.assign(new Error(navigator.onLine === false ? '目前沒有網路' : '連不上伺服器，請再試一次'), { status: 0, code: 'network' }); }
  async function raw(path, o) {
    o = Object.assign({ credentials: 'include' }, o);
    try { return await fetch(API + path, o); } catch (e) { if (e && e.name === 'AbortError') throw e; throw netErr(); }
  }
  async function bad(r) { var d = null; try { d = await r.json(); } catch (e) {} var er = fail(r.status, d); if (r.status === 401 || er.code === 'no_access') gate(er); return er; }
  async function api(path, method, body, headers) {
    var o = { method: method || 'GET', headers: headers || {} }, tm = 0;
    if (window.AbortController) { var c = new AbortController(); o.signal = c.signal; tm = setTimeout(function () { c.abort(); }, headers ? 180000 : 25000); }
    if (body !== undefined) { if (headers) o.body = body; else { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); } }
    try {
      var r = await raw(path, o);
      if (!r.ok) throw await bad(r);
      return r.status === 204 ? null : await r.json();
    } catch (e) { throw e && e.status !== undefined ? e : netErr(); } finally { clearTimeout(tm); }
  }

  /* ---------- 登入、沒權限、連不上 ---------- */
  function gate(er) {
    stopView(); me = null; $('dock').hidden = true; $('app').classList.remove('open');
    var box = h('div', { 'class': 'mid' });
    if (er.status === 401) {
      var back = encodeURIComponent(location.pathname + (LOCAL ? location.search : '') + location.hash), msg = h('p', { 'class': 'err', role: 'alert' });
      var u = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 20, placeholder: '帳號', 'aria-label': '帳號' });
      var p = h('input', { type: 'password', autocomplete: 'current-password', maxlength: 64, placeholder: '密碼', 'aria-label': '密碼' });
      box.appendChild(h('h2', null, '登入後開始'));
      box.appendChild(h('div', { 'class': 'login' },
        h('a', { 'class': 'btn pri', href: API + '/auth/discord?r=' + back }, '用 Discord 登入'), h('a', { 'class': 'btn', href: API + '/auth/google?r=' + back }, '用 Google 登入'),
        h('details', null, h('summary', null, '用帳號密碼'), h('form', { on: { submit: async function (e) {
          e.preventDefault(); msg.textContent = '';
          try {
            var r = await raw('/auth/password/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u.value.trim().toLowerCase(), password: p.value }) }), d = null;
            if (!r.ok) { try { d = await r.json(); } catch (x) {} throw r.status === 429 ? new Error('嘗試次數太多，請 15 分鐘後再試') : fail(r.status, d); }
            p.value = ''; boot();
          } catch (x) { msg.textContent = x.message; }
        } } }, u, p, h('button', { type: 'submit', 'class': 'btn' }, '登入'), msg))));
    } else if (er.code === 'no_access') box.appendChild(h('h2', null, '這個帳號還不能使用 hi'));
    else { box.appendChild(h('h2', null, er.message)); box.appendChild(h('button', { type: 'button', 'class': 'btn', on: { click: boot } }, '重試')); }
    $('msgs').style.height = '100%'; clear($('msgs')).appendChild(box); $('title').textContent = 'hi'; clear($('list'));
  }
  function usage() {
    var n = me && +me.cap_today;
    $('use').textContent = me && me.spent_today != null ? 'US$' + (+me.spent_today).toFixed(2) + (n ? '／' + n : '') : '';
  }
  async function loadMe() { me = await api('/hi/me'); usage(); }

  /* ---------- 對話清單 ---------- */
  var pollT = 0;
  async function loadChats() {
    var d = await api('/hi/chats'); chats = d.chats || []; drawList();
    poll();
  }
  function poll() {   // 有別的對話還在回答時，隔一陣子看它好了沒
    clearTimeout(pollT);
    if (chats.some(function (c) { return c.busy && c.id !== cur; })) pollT = setTimeout(function () { if (!document.hidden) loadChats().catch(function () {}); }, 10000);
  }
  function ms(v) { return typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v) || 0; }
  function drawList() {
    var L = clear($('list')), day = new Date(); day.setHours(0, 0, 0, 0);
    var sec = '', t0 = day.getTime();
    chats.forEach(function (c) {
      var t = ms(c.updated_at), s = t >= t0 || !t ? '今天' : t >= t0 - 6 * 864e5 ? '這 7 天' : '更早';
      if (s !== sec) { sec = s; L.appendChild(h('h2', null, s)); }
      L.appendChild(row(c));
    });
  }
  function row(c) {
    var on = c.id === cur, name = c.title || T('新對話');
    var r = h('div', { 'class': 'row' + (on ? ' on' : '') });
    function normal() {
      clear(r); r.className = 'row' + (on ? ' on' : '');
      if (c.busy || (live && live.chat === c.id)) r.appendChild(h('span', { 'class': 'busy', role: 'img', 'aria-label': '回答中' }));
      r.appendChild(h('button', { type: 'button', 'class': 'go', translate: 'no', title: name, 'aria-current': on ? 'page' : null, on: { click: function () { drawer(false); if (c.id !== cur) go(c.id); } } }, name));
      r.appendChild(h('button', { type: 'button', 'class': 'ib more', 'aria-label': '改名或刪除', on: { click: menu } }, ic('more')));
    }
    function menu() {
      clear(r);
      var a = h('button', { type: 'button', 'class': 'btn sm', on: { click: rename } }, ic('edit'), '改名');
      r.className = 'row ask'; r.appendChild(h('span', { translate: 'no' }, name));
      r.appendChild(a); r.appendChild(h('button', { type: 'button', 'class': 'btn sm bad', on: { click: ask } }, ic('del'), '刪除'));
      r.appendChild(h('button', { type: 'button', 'class': 'ib', 'aria-label': '取消', on: { click: back } }, ic('x')));
      a.focus();
    }
    function back() { normal(); r.querySelector('.more').focus(); }
    function rename() {
      clear(r).className = 'row';
      var i = h('input', { type: 'text', maxlength: 80, 'aria-label': '對話名稱' }), over = false; i.value = c.title || '';
      var save = async function (ok) {
        if (over) return; over = true;
        var v = i.value.trim(), old = c.title;
        if (ok && v && v !== old) { c.title = name = v; if (c.id === cur) title(v); try { await api('/hi/chats/' + c.id, 'PATCH', { title: v }); } catch (e) { c.title = name = old; if (c.id === cur) title(old); warn(e.message); } }
        normal();
      };
      i.addEventListener('keydown', function (e) { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') save(true); if (e.key === 'Escape') { e.stopPropagation(); save(false); } });
      i.addEventListener('blur', function () { save(true); });
      r.appendChild(i); i.focus(); i.select();
    }
    function ask() {
      clear(r).className = 'row ask';
      var no = h('button', { type: 'button', 'class': 'btn sm', on: { click: back } }, '取消');
      r.appendChild(h('span', null, '刪除這個對話和裡面的檔案？'));
      r.appendChild(h('button', { type: 'button', 'class': 'btn sm bad', on: { click: async function (e) {
        e.currentTarget.disabled = true;
        try { await api('/hi/chats/' + c.id, 'DELETE'); chats = chats.filter(function (x) { return x !== c; }); if (c.id === cur) go(''); else drawList(); } catch (x) { warn(x.message); normal(); }
      } } }, '刪除'));
      r.appendChild(no); no.focus();
    }
    r.addEventListener('keydown', function (e) { if (e.key === 'Escape' && r.classList.contains('ask')) { e.stopPropagation(); back(); } });
    normal(); return r;
  }
  function title(t) { $('title').textContent = t || 'hi'; document.title = t ? t + ' – hi' : 'hi'; }
  function drawer(on) {
    var a = $('app'), was = a.classList.contains('open'); if (on === was) return;
    a.classList.toggle('open', on); $('menu').setAttribute('aria-expanded', on);
    if (on) { $('main').setAttribute('inert', ''); $('close').focus(); } else { $('main').removeAttribute('inert'); if (was) $('menu').focus(); }
  }

  /* ---------- 換對話 ---------- */
  function idOf() { var m = /^#c=([\w-]{1,64})$/.exec(location.hash); return m ? m[1] : ''; }
  function go(id) { if (idOf() !== id) history.pushState(null, '', id ? '#c=' + id : location.pathname + location.search); show(id); }
  function draftKey() { return 'hi-draft:' + (cur || 'new'); }
  function stopView() {   // 只是不看了，後端照樣跑完
    if (live) { var id = live.chat; live.off = true; if (live.ctrl) live.ctrl.abort(); live = null; chats.forEach(function (c) { if (c.id === id) c.busy = true; }); poll(); }
    button();
  }
  async function show(id) {
    var seq = ++openSeq, box = $('msgs');
    stopView(); warn(''); cur = id; stick = true; $('down').hidden = true;
    $('text').value = store('sessionStorage', draftKey()); grow();
    var c = chats.filter(function (x) { return x.id === id; })[0];
    title(c && c.title); drawList(); clear(box);
    if (!id) { empty(); if (!TOUCH) $('text').focus(); return; }
    box.style.height = '';
    var w = h('div', { 'class': 'wait' }, h('span', { 'class': 'dot' }), h('span', null, '載入中')), tm = setTimeout(function () { box.appendChild(w); }, 250);
    try {
      var d = await api('/hi/chats/' + id);
      if (seq !== openSeq) return;
      clearTimeout(tm); clear(box); title(d.title); draw(d);
      if (d.busy) follow(); else { button(); if (!box.firstChild) empty(); }   // 建了對話但第一句沒送成
      if (!TOUCH) $('text').focus();
    } catch (e) {
      clearTimeout(tm); if (seq !== openSeq || !me) return;
      if (e.status === 404) { go(''); warn('找不到這個對話'); return; }
      clear(box).appendChild(note(e.message, true, '重試', function () { show(id); }));
    }
  }
  function draw(d) { (d.msgs || []).forEach(function (m) { $('msgs').appendChild(m.role === 'user' ? userEl(m) : ansEl(m).el); }); bottom(); }
  function empty() {
    var eg = ['這期活動的榜線現在到哪了？', '怎麼排出活動加成最高的隊伍？', '體力怎麼用，活動 P 才划算？', '把這期活動的重點整理成 Excel'];
    $('msgs').style.height = '100%';
    $('msgs').appendChild(h('div', { 'class': 'mid' }, h('h2', null, '想問什麼？'), h.apply(null, ['div', { 'class': 'eg' }].concat(eg.map(function (q) {
      return h('button', { type: 'button', on: { click: function (e) { $('text').value = e.currentTarget.textContent; edited(); $('text').focus(); } } }, q);
    })))));
  }

  /* ---------- 訊息 ---------- */
  function fileUrl(id) { return API + '/hi/files/' + encodeURIComponent(id); }
  function card(f) {
    var a = h('a', { 'class': 'fc', href: fileUrl(f.id), target: '_blank', rel: 'noopener', download: f.name, translate: 'no', title: f.name });
    a.appendChild(h('span', { 'class': 'ex', 'aria-hidden': 'true' }, extOf(f.name).slice(0, 5) || 'file')); a.appendChild(h('span', { 'class': 'n' }, h('b', null, f.name), h('small', null, size(f.size)))); a.appendChild(ic('down'));
    return a;
  }
  // mine：使用者自己附的檔。後端不能再下載（Anthropic 只給下載它產生的檔案），所以卡片不是連結；圖片只有這次開著頁面時有本機那份可以預覽
  function fileEl(f, mine) {
    var c = mine ? h('div', { 'class': 'fc', translate: 'no', title: f.name }, h('span', { 'class': 'ex', 'aria-hidden': 'true' }, extOf(f.name).slice(0, 5) || 'file'), h('span', { 'class': 'n' }, h('b', null, f.name), h('small', null, size(f.size)))) : card(f);
    if ((!EXT_IMG.test(extOf(f.name)) && !/^image\/(png|jpeg|webp|gif)$/.test(f.type || '')) || (mine && !blobs[f.id])) return c;
    var img = h('img', { src: mine ? blobs[f.id] : fileUrl(f.id), alt: f.name }), box = mine ? h('div', { 'class': 'fi' }, img) : h('div', null, h('a', { 'class': 'fi', href: fileUrl(f.id), target: '_blank', rel: 'noopener' }, img), c);
    if (!mine) c.style.marginTop = '8px';
    img.addEventListener('error', function () { if (box.parentNode) box.parentNode.replaceChild(c, box); });
    img.addEventListener('load', function () { if (stick) bottom(); });
    return box;
  }
  function filesEl(list, mine) { return h.apply(null, ['div', { 'class': 'fs' }].concat(list.map(function (f) { return fileEl(f, mine); }))); }
  function plain(m) { return (m.parts || []).filter(function (p) { return p.t === 'text'; }).map(function (p) { return p.text; }).join('\n\n').trim(); }
  function userEl(m) {
    var t = plain(m), e = h('div', { 'class': 'm u' }, m.files && m.files.length ? filesEl(m.files, true) : null, t && h('div', { 'class': 'q', translate: 'no' }, t));
    e._m = m; return e;
  }
  function note(text, isBad, label, fn) { return h('div', { 'class': 'note' + (isBad ? ' bad' : '') }, h('span', null, text), label && h('button', { type: 'button', 'class': 'btn sm', on: { click: fn } }, label)); }

  /* 一則回答的畫面。paint() 可以一直重複叫：parts 只會往後長，照順序比對，沒變的塊不動（選取的文字、捲到一半的表格都不會跳掉） */
  function ansEl(m, isLive) {
    var v = { m: m, live: !!isLive, wait: !!isLive, el: h('article', { 'class': 'm a', 'aria-label': '回答', 'aria-busy': isLive ? 'true' : null }), body: h('div'), tail: h('div') };
    v.el.appendChild(v.body); v.el.appendChild(v.tail); v.el._m = m; paint(v); return v;
  }
  function groups(parts) {
    var g = [];
    (parts || []).forEach(function (p) {
      var z = g[g.length - 1];
      if (p.t === 'step') { if (z && z.t === 'steps') z.list.push(p); else g.push({ t: 'steps', list: [p] }); } else if (z && z.t === 'text') z.text += p.text; else if (p.text) g.push({ t: 'text', text: p.text });
    });
    return g;
  }
  var STEP = { search: '搜尋', fetch: '讀網頁', code: '執行程式', site: '查站上資料' };
  function stepText(s) { var n = T(STEP[s.k] || '處理中'); return s.label && s.label !== STEP[s.k] ? n + '：' + s.label : n; }
  function paint(v) {
    var g = groups(v.m.parts), B = v.body, i;
    for (i = 0; i < g.length; i++) {
      var el = B.children[i];
      if (el && el._t !== g[i].t) { while (B.children[i]) B.removeChild(B.children[i]); el = null; }
      if (!el) {
        el = g[i].t === 'text' ? h('div', { 'class': 'md', translate: 'no' }) : h('details', { 'class': 'steps', translate: 'no' }, h('summary', null, h('span', { 'class': 'dot' }), ic('go'), h('span')), h('ul'));
        el._t = g[i].t; B.appendChild(el);
      }
      if (g[i].t === 'text') paintMd(el, g[i].text, v.live && i === g.length - 1); else paintSteps(el, g[i].list, v.live && i === g.length - 1);
    }
    while (B.children.length > g.length) B.removeChild(B.lastChild);
    clear(v.tail);
    if (v.live) { if (v.wait) v.tail.appendChild(h('div', { 'class': 'wait' }, h('span', { 'class': 'dot' }), h('span', null, v.again ? '重新連線中' : '思考中'))); if ((v.m.files || []).length) v.tail.appendChild(filesEl(v.m.files)); return; }
    finish(v);
  }
  function paintMd(el, text, streaming) {
    var b = HiMd.split(text), i;
    for (i = 0; i < b.length; i++) {
      var old = el.children[i], last = streaming && i === b.length - 1, key = b[i].raw + (last ? '\u0001' : '');
      if (old && old._k === key) continue;
      if (old && b[i].t === 'code' && old._t === 'code' && old._l === b[i].lang) { old.querySelector('code').textContent = b[i].code; old._k = key; continue; }   // 長程式碼只換字，橫向捲動位置不會歸零
      var n = h('div', { 'class': 'b b-' + b[i].t }); n._k = key; n._t = b[i].t; n._l = b[i].lang;
      n.innerHTML = HiMd.html(last ? HiMd.tail(b[i]) : b[i], { copy: T('複製') });
      if (old) el.replaceChild(n, old); else el.appendChild(n);
    }
    while (el.children.length > b.length) el.removeChild(el.lastChild);
  }
  function paintSteps(el, list, on) {
    var s = el.firstChild, run = on && list.filter(function (x) { return !x.done; }).pop(), ul = el.lastChild;
    s.firstChild.style.display = run ? '' : 'none'; s.children[1].style.display = run ? 'none' : '';
    s.lastChild.textContent = run ? stepText(run) : list.length === 1 ? stepText(list[0]) : T(F('{0} 個步驟', list.length));
    list.forEach(function (x, i) { var li = ul.children[i] || ul.appendChild(h('li')), t = stepText(x); if (li.textContent !== t) li.textContent = t; });
  }
  function host(u) { return u.replace(/^https?:\/\/(?:www\.)?/i, '').split(/[/?#]/)[0]; }
  function finish(v) {
    var m = v.m, E = v.tail, seen = {}, t = plain(m);
    var src = (m.sources || []).filter(function (s) { return s && /^https?:\/\//i.test(s.url || '') && !seen[s.url] && (seen[s.url] = 1); });
    if (src.length) {
      var box = h('div', { 'class': 'src', role: 'group', 'aria-label': '來源' }), add = function (s, i) { box.appendChild(h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', translate: 'no', title: (s.title || '') + '\n' + s.url }, h('b', null, i + 1), h('span', null, s.title || host(s.url)))); };
      src.slice(0, 4).forEach(add);
      if (src.length > 4) box.appendChild(h('button', { type: 'button', on: { click: function (e) { var b = e.currentTarget; box.removeChild(b); src.slice(4).forEach(function (s, i) { add(s, i + 4); }); box.children[4].focus(); } } }, F('還有 {0} 個', src.length - 4)));
      E.appendChild(box);
    }
    if ((m.files || []).length) E.appendChild(filesEl(m.files));
    if (m.state === 'error') E.appendChild(note(m.note || m.error || '回答中斷了', true, '重試', function () { redo(v); }));
    else if (m.state === 'stopped') E.appendChild(note('已停止'));
    else if (m.state === 'refused') E.appendChild(note(m.note || '這題沒辦法回答，換個問法試試'));
    else if (m.state === 'max') E.appendChild(note(m.note || '回答太長，先停在這裡', false, '繼續', function () { send(T('繼續'), []); }));
    var end = h('div', { 'class': 'end' });
    if (t) end.appendChild(btn('複製', 'copy', function (e) { copy(t, e.currentTarget); }));
    if (m.state !== 'error') end.appendChild(btn('重做', 'redo', function () { redo(v); }));
    if (m.cost > 0) end.appendChild(h('span', { 'class': 'c', translate: 'no' }, 'US$' + (m.cost < 0.01 ? m.cost.toFixed(3) : m.cost.toFixed(2))));
    if (end.firstChild) E.appendChild(end);
  }
  async function copy(t, b) {
    var ok = true;
    try { await navigator.clipboard.writeText(t); } catch (e) {
      var a = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' }); a.value = t; document.body.appendChild(a); a.select();
      try { ok = document.execCommand('copy'); } catch (x) { ok = false; } document.body.removeChild(a); b.focus();
    }
    var s = b.querySelector('span') || b, was = b._was || (b._was = s.textContent), inMd = s === b; clearTimeout(b._t);
    s.textContent = inMd ? T(ok ? '已複製' : '複製失敗') : ok ? '已複製' : '複製失敗'; b._t = setTimeout(function () { s.textContent = was; }, 1600);
  }

  /* ---------- 送出與串流 ---------- */
  function button() {
    var b = $('send'), on = !!live, ready = files.every(function (f) { return f.id; }) && (/\S/.test($('text').value) || files.length > 0);
    if (b._on !== on) { b._on = on; clear(b).appendChild(ic(on ? 'stop' : 'up')); b.setAttribute('aria-label', on ? '停止' : '送出'); b.title = on ? '停止' : '送出'; }
    b.disabled = on ? !!live.stopping : sending || !ready;
  }
  function newLive() {
    var v = ansEl({ id: '', role: 'assistant', parts: [], files: [], sources: [] }, true);
    v.chat = cur; v.last = Date.now(); live = v; $('msgs').appendChild(v.el); button(); return v;
  }
  async function send(text, ids, keep) {   // keep：從輸入框送的，失敗要把字和檔案放回去
    if (live || sending) return;
    sending = true; warn(''); button();
    var put = files, uEl = null, v = null, from = cur, seq = openSeq;
    var back = function (msg) {   // 還沒開始回答就失敗：收回那則訊息，已打的字與檔案放回輸入框
      if (live === v) live = null;
      if (uEl && uEl.parentNode) uEl.parentNode.removeChild(uEl);
      if (v && v.el.parentNode) v.el.parentNode.removeChild(v.el);
      if (keep && seq === openSeq) { files = put.concat(files); if (!$('text').value) $('text').value = text; edited(); drawFiles(); }
      if (seq === openSeq && !$('msgs').firstChild) empty();
      warn(msg); drawList(); button();
    };
    try {
      if (!cur) {
        var c = await api('/hi/chats', 'POST', {});
        if (seq !== openSeq) { sending = false; button(); return; }
        cur = c.id; chats.unshift({ id: cur, title: '', updated_at: Date.now(), busy: false });
        history.replaceState(null, '', '#c=' + cur);
      }
    } catch (e) { sending = false; if (me) back(e.message); return; }
    if (keep) { files = []; drawFiles(); $('text').value = ''; store('sessionStorage', 'hi-draft:' + (from || 'new'), ''); grow(); }
    if ($('msgs').querySelector('.mid')) clear($('msgs')).style.height = '';   // 收掉空白狀態
    uEl = userEl({ role: 'user', parts: [{ t: 'text', text: text }], files: ids }); $('msgs').appendChild(uEl);
    v = newLive(); sending = false; stick = true; bottom(); drawList(); button();
    var id = cur, body = JSON.stringify({ text: text, files: ids.map(function (f) { return f.id; }), effort: $('effort').value });
    await stream(v, function (sig) { return raw('/hi/chats/' + id + '/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, signal: sig }); }, async function (e) {
      if (e.code === 'network' || e.status >= 502) {   // 不知道後端收到沒：去看一眼，收到了就接著看，沒收到才放回去
        for (var k = 0; k < 3; k++) {
          try { var d = await api('/hi/chats/' + id); if (v.off) return; var q = (d.msgs || []).filter(function (m) { return m.role === 'user'; }).pop(); if (d.busy || (q && plain(q) === text.trim() && Date.now() - ms(q.at) < 180000)) { reload(d); return; } break; } catch (x) { if (v.off) return; await wait(1500); }
        }
      }
      back(e.message);
    });
  }
  function reload(d) { stopView(); clear($('msgs')).style.height = ''; title(d.title); draw(d); if (d.busy) follow(); else button(); loadMe().catch(function () {}); }
  function follow() { var v = newLive(), id = cur; if (stick) bottom(); drawList(); resume(v, id); }

  /* 讀一條 SSE。onFail 只在「還沒開始就失敗」時叫；開始後斷線一律自己接續 */
  async function stream(v, open, onFail) {
    var got = false, r;
    v.ctrl = window.AbortController ? new AbortController() : null;
    try {
      r = await open(v.ctrl ? v.ctrl.signal : undefined);
      if (v.off) return;
      if (r.status === 204) { settle(v); return; }
      if (!r.ok) throw await bad(r);
      v.last = Date.now();
      var feed = sse(function (n, d) { got = true; onEvent(v, n, d); });
      if (r.body && r.body.getReader && window.TextDecoder) {
        var rd = r.body.getReader(), dec = new TextDecoder();
        for (;;) { var x = await rd.read(); if (v.off || v.over) return; if (x.done) break; v.last = Date.now(); feed(dec.decode(x.value, { stream: true })); if (v.over) return; }
      } else feed(await r.text() + '\n\n');
    } catch (e) {
      if (v.off || v.over) return;
      if (!got && onFail && !(e && e.name === 'AbortError')) { onFail(e.status !== undefined ? e : netErr()); return; }
      if (e && e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 408) { if (me) settle(v); return; }
    }
    if (v.off || v.over) return;
    if (v.m.state === 'error') { over(v, v.m); return; }
    v.again = v.wait = true; tick(v);
    v.tries = got ? 1 : (v.tries || 0) + 1;
    await wait(Math.min(15000, 400 * Math.pow(2, v.tries)));
    while (!v.off && (navigator.onLine === false || document.hidden)) await wait(500);   // 沒網路或在背景：等回來再接，不空打
    if (!v.off) resume(v, v.chat);
  }
  function resume(v, id) { return stream(v, function (sig) { return raw('/hi/chats/' + id + '/stream', { signal: sig }); }); }
  // 已經沒有進行中的回答：以存檔為準重畫
  async function settle(v) {
    v.over = true;   // 舊的那條連線到此為止
    for (;;) {
      try {
        var d = await api('/hi/chats/' + v.chat); if (v.off) return;
        if (!d.busy) { reload(d); loadChats().catch(function () {}); return; }
      } catch (e) { if (v.off || !me) return; if (e.status === 404) { go(''); return; } }
      await wait(2000); if (v.off) return;   // 後端正在收尾（或暫時連不上）：等一下再看
    }
  }
  function sse(fn) {
    var buf = '', name = '', data = [];
    return function (s) {
      buf += s; var p;
      while ((p = buf.search(/\r?\n/)) >= 0) {
        var l = buf.slice(0, p); buf = buf.slice(p + (buf[p] === '\r' ? 2 : 1));
        if (!l) { if (data.length) { var d = null; try { d = JSON.parse(data.join('\n')); } catch (e) {} if (d) fn(name || 'message', d); } name = ''; data = []; continue; }
        if (l[0] === ':') continue;
        var k = l.indexOf(':'), key = k < 0 ? l : l.slice(0, k), val = k < 0 ? '' : l.slice(k + 1).replace(/^ /, '');
        if (key === 'event') name = val; else if (key === 'data') data.push(val);
      }
    };
  }
  function onEvent(v, n, d) {
    if (v.off || v.over) return;
    var m = v.m, z;
    v.again = false;
    if (n === 'start') { m.id = d.msg_id; m.parts = []; m.files = []; m.sources = []; v.wait = true; }   // 接續時後端會從頭補一次
    else if (n === 'text') { z = m.parts[m.parts.length - 1]; if (z && z.t === 'text') z.text += d.d; else m.parts.push({ t: 'text', text: d.d }); v.wait = false; }
    else if (n === 'step') { z = m.parts.filter(function (p) { return p.t === 'step' && p.i === d.i; })[0]; if (z) Object.assign(z, d); else m.parts.push({ t: 'step', i: d.i, k: d.k, label: d.label, done: d.done }); v.wait = !!d.done; }
    else if (n === 'think') v.wait = !m.parts.some(function (p) { return p.t === 'step' && !p.done; });
    else if (n === 'source') m.sources.push(d);
    else if (n === 'file') m.files.push(d);
    else if (n === 'title') { chats.forEach(function (c) { if (c.id === v.chat) c.title = d.title; }); title(d.title); drawList(); return; }
    else if (n === 'done') { if (m.error && !d.note) d.note = m.error; over(v, d); return; }
    else if (n === 'error') { m.state = 'error'; m.error = d.message; return; }   // 後面還有一個 done 帶完整內容；沒等到就斷線時用手上的收尾
    tick(v);
  }
  function over(v, m) {
    v.over = true; v.live = false; if (live === v) live = null;
    if (v.ctrl) v.ctrl.abort();
    v.m = v.el._m = m; v.el.removeAttribute('aria-busy'); paint(v); if (stick) bottom(); button();
    say(m.state === 'error' ? '回答中斷了' : '回答完成');
    loadMe().catch(function () {}); loadChats().catch(function () {});
  }
  function tick(v) {   // 一秒最多畫十幾次：每個字都重畫，長回答在手機上會卡
    if (v.t) return;
    v.t = setTimeout(function () { v.t = 0; if (v.off || v.over) return; paint(v); if (stick) bottom(); }, 70);
  }
  async function stop() {
    var v = live; if (!v) return; v.stopping = true; button();
    try { await api('/hi/chats/' + v.chat + '/stop', 'POST', {}); } catch (e) { v.stopping = false; warn(e.message); button(); return; }
    setTimeout(function () { if (v.off || v.over) return; settle(v); if (v.ctrl) v.ctrl.abort(); }, 6000);   // 正常會收到 done；沒收到就看存檔
  }
  function redo(v) {
    if (live || sending) return;
    var q = v.el.previousElementSibling, last = !v.el.nextElementSibling, id = cur, st = v.m.state;
    if (last && (st === 'error' || st === 'stopped' || st === 'max' || st === 'refused')) {
      warn(''); v.el.parentNode.removeChild(v.el); stick = true;
      var n = newLive(); bottom(); drawList();
      stream(n, function (sig) { return raw('/hi/chats/' + id + '/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ effort: $('effort').value }), signal: sig }); }, function (e) {
        if (live === n) live = null; if (n.el.parentNode) n.el.parentNode.replaceChild(v.el, n.el); warn(e.message); button(); drawList();
      });
      return;
    }
    // 已經答完的：歷史只能往後加，所以是把同一個問題再問一次
    // 附檔已經在歷史裡，不用（後端也不收）再附一次
    if (q && q._m && q._m.role === 'user') send(plain(q._m) || T('再回答一次'), []);
  }

  /* ---------- 附檔 ---------- */
  function shrink(f) {   // 手機照片常超過模型收圖的上限，太大的先在本機縮小；縮不了就照原檔送
    return new Promise(function (ok) {
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { ok(f); return; }
      var u = URL.createObjectURL(f), im = new Image(), end = function (x) { URL.revokeObjectURL(u); ok(x); };
      im.onerror = function () { end(f); };
      im.onload = function () {
        var W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1, 2576 / Math.max(W, H));
        if (f.size < 4.5e6 && Math.max(W, H) < 7900) { end(f); return; }
        try {
          var c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          c.toBlob(function (b) { end(b ? Object.assign(b, { _name: f.name.replace(/\.\w+$/, '') + '.jpg' }) : f); }, 'image/jpeg', 0.9);
        } catch (e) { end(f); }
      };
      im.src = u;
    });
  }
  function addFiles(list) {
    warn('');
    Array.prototype.forEach.call(list, function (f) {
      var name = f.name || 'image.' + (f.type.split('/')[1] || 'png'), x = extOf(name);
      if (files.length >= MAX_FILES) { warn(F('一次最多 {0} 個檔案', MAX_FILES)); return; }
      if (!EXT_IMG.test(x) && !EXT_DOC.test(x) && !EXT_TXT.test(x)) { warn(F('不支援「{0}」這種檔案', x ? '.' + x : name)); return; }
      if (f.size > MAX_SIZE && !EXT_IMG.test(x)) { warn(F('「{0}」超過 20 MB', name)); return; }
      if (!f.size) { warn(F('「{0}」是空的', name)); return; }
      var it = { name: name, size: f.size, type: f.type, src: f }; files.push(it); upload(it);
    });
    drawFiles();
  }
  async function upload(it) {
    it.err = ''; drawFiles();
    try {
      var b = await shrink(it.src);
      if (b.size > MAX_SIZE) throw Object.assign(new Error('超過 20 MB'), { status: 413 });
      if (b._name) { it.name = b._name; }
      var ty = EXT_TXT.test(extOf(it.name)) ? 'text/plain' : b.type || 'application/octet-stream';
      if (!it.url && EXT_IMG.test(extOf(it.name))) it.url = URL.createObjectURL(b);
      drawFiles();
      var d = await api('/hi/files', 'POST', b, { 'Content-Type': ty, 'X-File-Name': encodeURIComponent(it.name) });
      if (it.gone) { api('/hi/files/' + d.id, 'DELETE').catch(function () {}); return; }   // 上傳途中按了移除
      Object.assign(it, { id: d.id, name: d.name || it.name, size: d.size || b.size, type: d.type || b.type, src: null });
      if (it.url) blobs[it.id] = it.url;
    } catch (e) { it.err = e.message; }
    drawFiles();
  }
  function drawFiles() {
    var U = clear($('up')); U.hidden = !files.length;
    files.forEach(function (it) {
      U.appendChild(h('div', { 'class': 'fc' + (it.err ? ' bad' : ''), 'aria-busy': it.id || it.err ? null : 'true' },
        it.url ? h('img', { src: it.url, alt: '' }) : h('span', { 'class': 'ex', 'aria-hidden': 'true', translate: 'no' }, extOf(it.name).slice(0, 5) || 'file'),
        h('span', { 'class': 'n' }, h('b', { translate: 'no', title: it.name }, it.name), h('small', null, it.err || (it.id ? size(it.size) : '上傳中'))),
        h('button', { type: 'button', 'class': 'ib', 'aria-label': '移除', on: { click: function () { it.gone = true; if (it.id) api('/hi/files/' + it.id, 'DELETE').catch(function () {}); files = files.filter(function (x) { return x !== it; }); drawFiles(); $('text').focus(); } } }, ic('x'))));
    });
    button(); if (stick) bottom();
  }

  /* ---------- 輸入框、捲動、鍵盤 ---------- */
  function grow() { var t = $('text'); t.style.height = 'auto'; t.style.height = Math.min(200, t.scrollHeight) + 'px'; button(); }
  function edited() { grow(); store('sessionStorage', draftKey(), $('text').value); }
  function submit() {
    var t = $('text').value; $('send').disabled || live || send(t.replace(/\s+$/, ''), files.slice(), true);
  }
  var lastTop = 0;
  function bottom() { var L = $('log'); L.scrollTop = L.scrollHeight; lastTop = L.scrollTop; $('down').hidden = true; }
  $('log').addEventListener('scroll', function () {
    var L = $('log'), top = L.scrollTop, gap = L.scrollHeight - L.clientHeight - top;
    // 往上捲才算「不想被拉回去」：內容變長也會觸發 scroll，不能只看離底多遠
    if (gap < 40) stick = true; else if (top < lastTop - 2) stick = false;
    lastTop = top; $('down').hidden = stick || gap < 160;
  }, { passive: true });
  function fit() {
    var v = window.visualViewport; if (!v || v.scale > 1.01) return;
    var a = $('app'); a.style.setProperty('--h', v.height + 'px'); a.style.top = v.offsetTop + 'px'; a.classList.toggle('kb', window.innerHeight - v.height > 120);
    if (stick) bottom();
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
  $('text').addEventListener('input', edited);
  $('text').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || e.shiftKey) return;   // 229：輸入法選字的 Enter（Safari 的 isComposing 已經是 false）
    if (TOUCH && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); submit();
  });
  $('text').addEventListener('paste', function (e) {
    var c = e.clipboardData; if (!c || !c.files || !c.files.length) return;
    if (/\S/.test(c.getData('text/plain'))) return;   // 從 Excel、Word 複製會同時帶一張圖：要的是字
    e.preventDefault(); addFiles(c.files);
  });
  $('send').addEventListener('click', function () { if (live) stop(); else submit(); });
  $('add').addEventListener('click', function () { $('file').click(); });
  $('file').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; if (!TOUCH) $('text').focus(); });
  $('effort').value = store('localStorage', 'hi-effort') || 'medium'; if (!$('effort').value) $('effort').value = 'medium';
  $('effort').addEventListener('change', function (e) { store('localStorage', 'hi-effort', e.target.value); });
  $('down').addEventListener('click', function () { stick = true; bottom(); $('text').focus({ preventScroll: true }); });
  $('warnX').addEventListener('click', function () { warn(''); });
  ['new1', 'new2'].forEach(function (k) { $(k).addEventListener('click', function () { drawer(false); if (!me) return; if (cur) go(''); $('text').focus(); }); });
  $('menu').addEventListener('click', function () { drawer(true); if (me) loadChats().catch(function () {}); });
  $('close').addEventListener('click', function () { drawer(false); }); $('scrim').addEventListener('click', function () { drawer(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') drawer(false); });
  $('msgs').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-copy]'); if (b) copy(b.parentNode.nextSibling.textContent, b); });
  var hasFiles = function (e) { return me && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }, dropT = 0;
  document.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); $('drop').hidden = false; clearTimeout(dropT); dropT = setTimeout(function () { $('drop').hidden = true; }, 250); });   // dragleave 在子元素之間亂跳，改用「一陣子沒有 dragover」判斷離開
  document.addEventListener('drop', function (e) { if (!hasFiles(e)) return; e.preventDefault(); $('drop').hidden = true; addFiles(e.dataTransfer.files); });
  window.addEventListener('popstate', function () { if (me && idOf() !== cur) show(idOf()); });
  // 手機切到背景時連線常被系統掐掉卻不報錯；也可能卡住不動。太久沒收到任何東西（後端有心跳）就重接
  function alive() { if (live && !live.again && live.ctrl && !document.hidden && Date.now() - live.last > STALL) { live.last = Date.now(); live.ctrl.abort(); } }
  setInterval(alive, 5000);
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; if (live && Date.now() - live.last > 20000) live.last = 0; alive(); if (me) loadChats().catch(function () {}); });

  /* ---------- 開始 ---------- */
  async function lang() {   // 語言跟主站同一個設定（?lang= 或 sekai-lang）；繁中不用載任何東西
    var l = ''; try { l = new URLSearchParams(location.search).get('lang') || ''; } catch (e) {} l = l || store('localStorage', 'sekai-lang');
    var f = { en: 'i18n-en.js', ja: 'i18n-ja.js', 'zh-CN': 'i18n-zh-hans.js' }[l]; if (!f) return;
    try {
      var got = await Promise.all([import('/js/i18n.js?v=3b6f6d4525'), new Promise(function (ok) { var s = h('script', { src: './data/stamps.js' }); s.onload = s.onerror = ok; document.head.appendChild(s); })
        .then(function () { return import('/data/' + f + '?v=' + ((window.SC_DATA_V || {})[f] || 't' + Math.floor(Date.now() / 36e5))); })]);
      await got[0].applyLang(l, got[1].I18N); I18 = got[0];
    } catch (e) {}   // 翻譯載不到就用繁中，不擋聊天
  }
  var ready = lang();
  async function boot() {
    try { await Promise.all([loadMe(), ready]); } catch (e) { await ready; if (e.status !== 401 && e.code !== 'no_access') gate(e); return; }
    $('dock').hidden = false; fit(); grow();
    loadChats().catch(function (e) { if (me) warn(e.message); });
    show(idOf());
  }
  boot();
})();
