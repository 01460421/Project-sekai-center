/* 「我的小豬」頁（pig.html）：名片、小豬、小遊戲、排行。QQ 群與 Discord 的豬圈版成員共用，身分來自機器人簽的個人連結（X-Car-Link）或主站登入。
   資料全部向機器人要（/car/api/neko 的 part／action），誰能做什麼由機器人判斷，這頁只呈現與送出；錯誤一律寫出原因與下一步。
   純函式在 js/pigkit.js。外來文字一律 textContent。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var K = root.PigKit, doc = root.document;
  if (!K || !doc || !doc.getElementById('nav')) return;

  /* ================= 連線與身分 ================= */
  var API = 'https://games.project-sekai-center.com', QS = location.search || '', LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  if (LOCAL) { var qa = /[?&]api=([^&#]*)/.exec(QS); if (qa) { try { var au = decodeURIComponent(qa[1]); if (/^https?:\/\/[^\/?#]+$/.test(au)) API = au; } catch (e) {} } }
  var DEMO = /[?&]demo=1(?:&|$)/.test(QS), KEY = 'sch-link', TIMEOUT = 20000, POLL = 60000;
  var $ = function (id) { return doc.getElementById(id); };
  function store(kind) { return { get: function (k) { try { return root[kind].getItem(k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { if (v) root[kind].setItem(k, v); else root[kind].removeItem(k); } catch (e) {} } }; }
  var SS = store('sessionStorage'), LS = store('localStorage');
  /* 連結裡的 token 讀完立刻從網址拿掉，只留在這個分頁的 sessionStorage */
  function readToken() {
    var x = K.readHash(location.hash);
    if (location.hash) { try { history.replaceState(null, '', location.pathname + QS); } catch (e) { location.hash = ''; } }
    if (x.p) SS.set('pig-tab', x.p);
    if (DEMO) return '';
    if (x.t) SS.set(KEY, x.t);
    return x.t || SS.get(KEY);
  }
  var token = readToken(), demoFn = null;
  var RM = false; try { RM = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  var NAMES = { card: '名片', pig: '小豬', play: '小遊戲', top: '排行' };
  var S;
  function fresh() {
    S = { qq: false, gid: '', tab: K.tabOf(SS.get('pig-tab')), feat: null, me: null, model: null, draft: '', farm: null, top: null, game: null, hours: null, err: {}, note: {}, busy: '', skew: 0, play: null, pend: {}, ics: null, gate: false,
      still: LS.get('pig-still') ? LS.get('pig-still') === '1' : RM };
  }
  fresh();
  function nowS() { return Date.now() / 1000 + S.skew; }
  function seen(j) { if (j && typeof j.now === 'number' && isFinite(j.now)) S.skew = j.now - Date.now() / 1000; return j; }

  /* 一次請求。成功回 JSON；失敗回 { status, code, msg, next_at }（PigKit.fail 的形狀） */
  function send(url, body, wait, plain) {
    return new Promise(function (ok, no) {
      var done = false, ctl = null; try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) {}
      var end = function (f, v) { if (done) return; done = true; clearTimeout(tm); f(v); }, tm = setTimeout(function () { end(no, { status: 0, code: 'timeout', msg: '' }); try { if (ctl) ctl.abort(); } catch (e) {} }, wait || TIMEOUT);
      var hd = { Accept: 'application/json' }, p = { method: body ? 'POST' : 'GET', headers: hd, mode: 'cors', credentials: token ? 'omit' : 'include', cache: 'no-store' };
      if (token) hd['X-Car-Link'] = token; if (body) { hd['Content-Type'] = 'application/json'; p.body = JSON.stringify(body); } if (ctl) p.signal = ctl.signal;
      fetch(url, p).then(function (r) { return r.text().then(function (x) { var j = null; try { j = x ? JSON.parse(x) : null; } catch (e) {} settle(r.status, j, plain, ok, function (e) { end(no, e); }, function (v) { end(ok, v); }); }); })['catch'](function () { end(no, { status: 0, code: 'network', msg: '' }); });
    });
  }
  function settle(status, j, plain, _ok, no, ok) {
    if (plain && status >= 200 && status < 300 && j && typeof j === 'object') return ok(j);
    var e = K.fail(status, j); if (e) no(e); else ok(seen(j));
  }
  function qs(o) { var a = []; for (var k in o) if (o[k] != null && o[k] !== '') a.push(encodeURIComponent(k) + '=' + encodeURIComponent('' + o[k])); return a.join('&'); }
  function get(part, more, wait) {
    var q = { gid: S.gid, part: part }, k; for (k in more || {}) q[k] = more[k];
    if (DEMO) return fake(q, null);
    return send(API + '/car/api/neko?' + qs(q), null, wait);
  }
  /* 寫入的網址也要帶 gid：後端對個人連結的檢查是「網址與內容的 gid 都等於連結的那個群」，少了網址那個會被擋成 403 */
  function post(body, wait) { body.gid = S.gid; return DEMO ? fake(null, body) : send(API + '/car/api/neko?' + qs({ gid: S.gid }), body, wait); }
  function fake(q, body) { return new Promise(function (ok, no) { setTimeout(function () { var r = demoFn(q, body ? JSON.parse(JSON.stringify(body)) : null); settle(r.status, r.json, false, ok, no, ok); }, 140); }); }

  /* ================= 小工具 ================= */
  function h(tag, o, kids) {
    var e = doc.createElement(tag), k, c; o = typeof o === 'string' ? { cls: o } : o || {};
    for (k in o) if (o[k] === false && /^aria-(checked|pressed)$/.test(k)) e.setAttribute(k, 'false'); else if (o[k] != null && o[k] !== false) { if (k === 'cls') e.className = o[k]; else if (k === 'text') e.textContent = o[k]; else if (k === 'on') e.onclick = o[k]; else if (/^on/.test(k)) e[k] = o[k]; else if (k === 'value' || k === 'disabled' || k === 'hidden') e[k] = o[k]; else if (k === 'css') { for (c in o.css) e.style.setProperty(c, o.css[c]); } else e.setAttribute(k, o[k] === true ? 'true' : o[k]); }
    (Array.isArray(kids) ? kids : kids != null ? [kids] : []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'object' ? x : doc.createTextNode('' + x)); });
    return e;
  }
  /* 機器人給的值只收字串與數字；物件、陣列、null 當空字串（版本對不上時不會印出 [object Object]） */
  function tx(v) { return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? '' + v : ''; }
  /* 清單只留物件那幾筆，最多 n 筆 */
  function objs(a, n) { return (Array.isArray(a) ? a : []).filter(function (x) { return x && typeof x === 'object' && !Array.isArray(x); }).slice(0, n || 100); }
  var WORD = /^[a-z][a-z0-9_]{0,23}$/;   // 動作與遊戲的代號：跟後端收的格式一樣，不合的不顯示
  function T(tag, cls, text) { return h(tag, { cls: cls, text: text }); }
  /* 使用者自己打的字（名字、群名、小豬名）：標 data-raw，QQ 身分轉簡體時不動它 */
  function R(tag, cls, text) { return h(tag, { cls: cls, text: text, 'data-raw': '1' }); }
  function B(text, fn, cls, more) { var o = { cls: cls == null ? 'pill' : cls, type: 'button', on: fn }, k; for (k in more || {}) o[k] = more[k]; if (!o['data-k']) o['data-k'] = 'b-' + text; var b = h('button', o); b.textContent = text; return b; }
  function pigEl(look, cls, size) { return h('img', { src: K.pigImg(look), alt: '', cls: cls, width: size || 120, height: size || 120, onerror: function () { this.style.visibility = 'hidden'; } }); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function card(title, kids, cls) { return h('div', 'card' + (cls ? ' ' + cls : ''), [title ? T('h2', '', title) : null].concat(kids)); }
  function cols(a, b) { return h('div', 'cols', [h('div', '', a), h('div', '', b)]); }
  function zh(s) { return S.qq && root.HelperQQ ? root.HelperQQ.tr('' + s) : '' + s; }
  var tT = 0;
  function toast(text) { var t = $('toast'); clearTimeout(tT); clear(t); t.hidden = !text; if (!text) return; t.appendChild(T('span', '', text)); tT = setTimeout(function () { t.hidden = true; }, 5000); }
  var dlgBack = null;
  function close() { var v = doc.querySelector('.veil'); if (v) v.parentNode.removeChild(v); if (dlgBack && doc.contains(dlgBack)) { try { dlgBack.focus(); } catch (e) {} } dlgBack = null; }
  function dlg(title, body, btns) {
    var a = doc.activeElement; close(); dlgBack = a;
    var d = h('div', { cls: 'dlg', role: 'dialog', 'aria-modal': true, 'aria-label': title, tabindex: '-1' }, [T('h2', '', title)].concat(body, [h('div', 'two', btns || [B('關閉', close, 'go alt')])]));
    doc.body.appendChild(h('div', { cls: 'veil', on: function (e) { if (e.target === this) close(); } }, d)); d.focus();
  }
  doc.addEventListener('keydown', function (e) {
    var v = doc.querySelector('.veil'); if (!v) return; if (e.key === 'Escape' || e.key === 'Esc') return close();
    if (e.key === 'Tab') { var f = v.querySelectorAll('button:not(:disabled),input,a[href]'); if (!f.length) return; var a = f[0], z = f[f.length - 1], c = doc.activeElement; if (e.shiftKey && (c === a || c === v.firstChild)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && c === z) { e.preventDefault(); a.focus(); } }
  });
  /* 錯誤：原因一行、下一步一行，可以再試就給按鈕。絕不只寫「出了點問題」 */
  function errBox(e, retry, write) {
    var x = K.errInfo(e, { write: write, now: nowS(), cn: S.qq });
    return h('div', { cls: 'res err', role: 'alert', 'data-err': x.code }, [T('p', 'why', x.why), x.how ? T('p', 's', x.how) : null, retry ? B('再試一次', retry, 'pill p') : null, x.show ? R('p', 's code', (S.qq ? '代码：' : '代碼：') + x.note) : null]);
  }
  function noteBox(n) { return n ? (n.err ? errBox(n.err, null, true) : h('div', { cls: 'res', role: 'status' }, T('p', '', n.text))) : null; }
  function bar(value, max, label) {
    var v = Math.max(0, +value || 0), m = Math.max(0, +max || 0), pct = m ? Math.min(100, Math.round(v / m * 100)) : 0;
    return h('div', 'pb', [h('div', 'row', [T('span', 'sp', label), T('span', 's', m ? v + '／' + m : tx(v))]), m ? h('div', { cls: 'pb-t', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': m, 'aria-valuenow': Math.min(v, m), 'aria-label': label }, h('u', { css: { width: pct + '%' } })) : null]);
  }
  function dead(e) { return e && (e.code === 'link_expired' || e.code === 'link_bad' || (e.status === 401 && e.code !== 'need_login' && e.code !== 'need_identity')); }

  /* ================= 入口與整頁的狀態 ================= */
  function setTitle(t) { doc.title = zh(t); }
  function gate(img, title, lines, btns) {
    S.gate = true; var a = $('app'); clear(a); a.removeAttribute('aria-busy'); $('nav').hidden = true; setTitle('我的小豬');
    a.appendChild(h('div', 'card gate', [pigEl(img, '', 150), T('h1', '', title)].concat((lines || []).map(function (x) { return T('p', 's', x); }), btns || [])));
  }
  var HOW = ['QQ 群：打 /名片，機器人會私下給你一條連結', 'Discord：打 /豬圈 名片，按回覆裡的連結'];
  function demoBtn() { return B('先看示範', function () { location.href = './pig.html?demo=1'; }, 'go alt'); }
  function entry() {
    gate('pig', '我的小豬', ['這一頁要從群裡的連結打開，才知道你是誰。'].concat(HOW, ['拿到連結後直接點開就好，不用登入。']),
      [demoBtn(), h('a', { cls: 'go alt', href: './' }, '已經在主站綁定過：到主站登入')]);
  }
  function failGate(e, retry) {
    var x = K.errInfo(e, { now: nowS(), cn: S.qq }), img = { not_pig: 'homebody-pig', host_old: 'pigsleep', host_mixed: 'stuck-pig', bot_not_updated: 'pigsleep' }[x.code] || (dead(e) ? 'pigsleep' : 'stuck-pig');
    if (dead(e)) SS.set(KEY, '');
    gate(img, x.why, [x.how].filter(Boolean), [retry && !dead(e) ? B('再試一次', retry, 'go') : null, DEMO ? null : demoBtn(), x.show ? R('p', 's code', (S.qq ? '代码：' : '代碼：') + x.note) : null]);
    var c = doc.querySelector('.gate'); if (c) { c.setAttribute('role', 'alert'); c.setAttribute('data-err', x.code); }
  }
  function pickGuild(G) {
    gate('pig', '要看哪一個群', ['你的帳號在好幾個群裡，選一個'], G.map(function (x) { var b = B('', function () { use(tx(x.gid)); }, 'go alt'); b.setAttribute('data-raw', '1'); b.textContent = (tx(x.name) || '沒有名字的群'); return b; }));
  }
  function use(gid) { S.gid = gid; S.qq = /^qqg_/.test(gid); S.gate = false; boot(); }
  function start() {
    close(); stopGame(); fresh(); toast('');
    if (DEMO) {
      S.gid = 'demo'; S.qq = /[?&]qq=1(?:&|$)/.test(QS);
      if (demoFn) return boot();
      var s = doc.createElement('script'); s.src = './js/pig-demo.js?v=00ea936e5e'; s.onload = function () { var m = /[?&]err=([a-z_]{1,20})(?:&|$)/.exec(QS); demoFn = root.PigDemo({ member: /[?&]member=1(?:&|$)/.test(QS), err: m ? m[1] : '' }); boot(); };
      s.onerror = function () { failGate({ code: 'network' }, start); }; doc.head.appendChild(s); return;
    }
    if (token) {
      var w = K.who(token);
      if (!w || !w.gid) { SS.set(KEY, ''); token = ''; return failGate({ code: 'link_bad' }); }
      if (w.expired) { SS.set(KEY, ''); token = ''; return failGate({ code: 'link_expired' }); }
      S.gid = w.gid; S.qq = w.qq; return boot();
    }
    /* 沒有連結：看主站有沒有登入、綁了哪些群 */
    send(API + '/car/api/car/me', null, TIMEOUT, true).then(function (r) {
      var G = (r && Array.isArray(r.guilds) ? r.guilds : []).filter(function (x) { return x && /^[A-Za-z0-9_-]{1,100}$/.test(tx(x.gid)); });
      if (!G.length) return failGate({ code: 'need_identity' });
      if (G.length === 1) return use(tx(G[0].gid));
      pickGuild(G);
    }, function (e) { if (e.code === 'need_login' || e.code === 'link_missing' || e.status === 401) entry(); else if (e.code === 'need_identity') failGate(e); else failGate(e, start); });
  }
  var qqReady = null;
  function boot() {
    if (qqReady && !S.qq) { location.reload(); return; }   // 同一個分頁先開過 QQ 的連結再換成 Discord 的：簡體轉換關不掉，整頁重來才會是繁體
    var a = $('app'); S.gate = false; clear(a); a.setAttribute('aria-busy', 'true'); a.appendChild(T('p', 'load', '載入中…'));
    if (S.qq && root.HelperQQ && !qqReady) qqReady = root.HelperQQ.start(function () { return []; });
    (S.qq && qqReady ? qqReady : Promise.resolve()).then(function () { return get('card'); }).then(function (j) { takeCard(j); S.tab = K.tabOf(S.tab, S.feat); draw(); loadTab(S.tab); poll(); }, function (e) { failGate(e, boot); });
  }
  function takeCard(j) {
    S.me = j; S.feat = j.feat && typeof j.feat === 'object' ? j.feat : {}; S.err.card = null;
    S.model = j.registered === false || !j.card || typeof j.card !== 'object' ? null : K.cardModel(j.card);
  }
  var pT = 0;
  function poll() { clearInterval(pT); pT = setInterval(function () { if (doc.hidden || S.gate || S.busy || S.play || S.draft || doc.querySelector('.veil')) return; var a = doc.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return; loadTab(S.tab, true); }, POLL); }

  /* ================= 讀資料 ================= */
  function loadTab(tab, quiet) {
    var s0 = S, done = function () { if (s0 === S && S.tab === tab && !S.gate && !S.play) draw(); }, bad = function (e) { if (s0 !== S) return; if (dead(e)) return failGate(e); if (!quiet || !has(tab)) S.err[tab] = e; done(); };
    if (tab === 'card') { if (!quiet && S.me) return; return get('card').then(function (j) { if (s0 !== S) return; takeCard(j); if (K.tabOf(S.tab, S.feat) !== S.tab) S.tab = 'card'; done(); }, bad); }
    if (tab === 'pig') { get('farm').then(function (j) { if (s0 !== S) return; S.farm = j; S.err.pig = null; done(); }, bad); if (!S.top || !quiet) loadTop(1); return; }
    if (tab === 'play') return get('game').then(function (j) { if (s0 !== S) return; S.game = j; S.err.play = null; done(); }, bad);
    if (tab === 'top') return get('hours').then(function (j) { if (s0 !== S) return; S.hours = j; S.err.top = null; done(); }, bad);
  }
  function has(tab) { return !!{ card: S.me, pig: S.farm, play: S.game, top: S.hours }[tab]; }
  function loadTop(page) {
    var s0 = S, t = S.top || (S.top = { rows: [], page: 0, pages: 0, me: null, err: null, busy: false }); t.busy = true; t.err = null;
    get('farm_top', { page: page }).then(function (j) {
      if (s0 !== S) return; t.busy = false; var rows = objs(j.rows, 20);
      t.rows = page === 1 ? rows : t.rows.concat(rows); t.page = page; t.pages = +j.pages || 0; t.me = j.me && typeof j.me === 'object' ? j.me : null; if (S.tab === 'pig' && !S.gate) draw();
    }, function (e) { if (s0 !== S) return; t.busy = false; t.err = e; if (S.tab === 'pig' && !S.gate) draw(); });
  }
  /* 寫入：同一時間只送一個；key 用來記是哪一顆按鈕在轉 */
  function write(key, body, okFn, tab, failFn) {
    if (S.busy) return; var s0 = S; S.busy = key; S.note[tab] = null; draw();
    post(body).then(function (j) { if (s0 !== S) return; S.busy = ''; okFn(j); if (!S.gate) draw(); }, function (e) {
      if (s0 !== S) return; S.busy = ''; if (dead(e)) return failGate(e);
      S.note[tab] = { err: e, key: key }; if (failFn) failFn(e); draw();
    });
  }
  /* 逾時、斷線、5xx：不確定機器人收到了沒，下一次按要用同一個 rid；確定被拒絕的才換新的 */
  function keepRid(key) { return function (e) { if (!unsure(e)) delete S.pend[key]; }; }
  function unsure(e) { return !e.status || e.status >= 500 || e.code === 'timeout' || e.code === 'network'; }

  /* ================= 畫面 ================= */
  function nav2(tab) { if (S.tab === tab) return; if (S.play && S.play.state === 'run') { stopGame(); toast('這一局作廢了，沒有扣次數'); } else stopGame(); S.tab = tab; SS.set('pig-tab', tab); S.draft = ''; draw(); root.scrollTo(0, 0); loadTab(tab, has(tab)); }
  function drawNav() {
    var n = $('nav'), L = K.tabs(S.feat); clear(n); n.hidden = false;
    L.forEach(function (t) { n.appendChild(B(NAMES[t], function () { nav2(t); }, S.tab === t ? 'on' : '', { 'aria-current': S.tab === t ? 'page' : null, 'data-k': 'n' + t })); });
  }
  function head(title) {
    var m = S.model, g = m && m.guild;
    return h('div', 'top', [pigEl(m && m.pig ? pigLook() : 'pig', '', 46), T('h1', '', title), DEMO ? T('span', 'badge', '示範') : g ? R('span', 'badge', g) : null]);
  }
  function pigLook() { var c = S.me && S.me.card, f = S.farm && S.farm.farm; return (f && f.pig && f.pig.look) || (c && c.pig && c.pig.look) || 'pig'; }
  function keepFocus(fn) {
    var a = doc.activeElement, k = a && a.getAttribute ? a.getAttribute('data-k') : '', v = a && a.tagName === 'INPUT' ? [a.selectionStart, a.selectionEnd] : null; fn();
    if (k) { var L = doc.querySelectorAll('[data-k]'), b = null, i; for (i = 0; i < L.length && !b; i++) if (L[i].getAttribute('data-k') === k) b = L[i];   // 代號是機器人給的，不拿來組選擇器
      if (b && b !== doc.activeElement) { try { b.focus(); if (v && b.setSelectionRange) b.setSelectionRange(v[0], v[1]); } catch (e) {} } }
  }
  function draw() {
    if (S.gate) return; var a = $('app');
    keepFocus(function () {
      clear(a); a.removeAttribute('aria-busy'); setTitle(NAMES[S.tab] + '｜我的小豬');
      if (DEMO) a.appendChild(h('div', 'demo', [T('span', '', '示範：資料是假的，不會送到任何地方'), B(/[?&]member=1/.test(QS) ? '看管理員的' : '看成員的', function () { location.href = './pig.html?demo=1' + (/[?&]member=1/.test(QS) ? '' : '&member=1') + (S.qq ? '&qq=1' : ''); }, 'lnk')]));
      var v;
      try { v = S.tab === 'pig' ? viewPig() : S.tab === 'play' ? viewPlay() : S.tab === 'top' ? viewTop() : viewCard(); }
      catch (e) { stopGame(); v = [T('h1', 'odd', NAMES[S.tab]), h('div', 'card', errBox(e, function () { boot(); }))]; }   // 資料的形狀對不上（機器人與網站版本不一致）：寫原因，不留一片空白
      v.forEach(function (x) { if (x) a.appendChild(x); });
      drawNav();
    });
    if (S.play && S.play.state === 'run') mountGame();
  }
  function waiting(tab, title) { var e = S.err[tab]; return [head(title), e ? card('', errBox(e, function () { S.err[tab] = null; draw(); loadTab(tab); })) : T('p', 'load2', '載入中…')]; }
  function unreg() { var x = K.ERR.not_registered; return h('div', { cls: 'card empty', 'data-err': 'not_registered' }, [pigEl('study-pig', '', 120), T('h2', '', x[0]), T('p', 's', x[1]), B('登記好了，重新整理', function () { S.me = null; S.farm = null; boot(); }, 'go alt p')]); }
  function offBox(what) { var x = K.ERR.off; return h('div', { cls: 'card empty', 'data-err': 'off' }, [pigEl('pigsleep', '', 120), T('h2', '', '管理員把' + what + '關掉了'), T('p', 's', x[1])]); }

  /* ---- 名片 ---- */
  function bgNow() { var m = S.model; return S.draft || (m && m.bg) || ''; }
  function themeNow() {
    var c = S.me.card, L = K.bgList(c.bgs, c.theme), id = S.draft, i;
    if (id) for (i = 0; i < L.length; i++) if (L[i].id === id) return L[i].vars;
    return K.themeVars(c.theme);
  }
  function cardEl() {
    var m = S.model, v = themeNow(), css = {}, k; for (k in v) css['--k-' + k] = v[k];
    var who = h('div', 'pc-who', [m.pig ? h('img', { cls: 'pc-pig', src: m.pig.img, alt: '', width: 84, height: 84, onerror: function () { this.style.visibility = 'hidden'; } }) : null,
      h('div', 'sp', [R('h2', 'pc-n ' + m.size, m.name), m.pig ? h('p', 'pc-p', [R('span', '', m.pig.name), m.pig.level ? T('span', 'pc-lv', '第 ' + m.pig.level + ' 階' + (m.pig.title ? '・' + m.pig.title : '')) : null]) : null, m.multi ? T('p', 'pc-p', m.multi) : null])]);
    var grid = h('div', 'pc-grid', m.cells.map(function (x) { return h('div', 'pc-c' + (x.empty ? ' no' : ''), [T('i', '', x.label), h('b', '', [x.v, x.unit ? T('small', '', x.unit) : null])]); }));
    var at = m.attend ? h('div', 'pc-at', [h('div', 'row', [T('span', 'sp', '出勤'), T('b', '', m.attend.rate + '%')]), T('p', '', '準時 ' + m.attend.ontime + '・遲到 ' + m.attend.late + '・沒到 ' + m.attend.noshow + '（共 ' + m.attend.total + ' 班）')]) : null;
    var bd = m.badges.length ? h('div', 'pc-bd', m.badges.map(function (x) { return T('span', '', x); })) : null;
    var foot = [m.range ? '本期 ' + m.range : '', m.upcoming ? '接下來還有 ' + m.upcoming + ' 小時的班' : '', m.updated ? '倍率更新 ' + m.updated + '（UTC+8）' : ''].filter(Boolean);
    return h('div', { cls: 'pc', css: css, 'data-bg': bgNow() }, h('div', 'pc-in', [m.guild ? R('p', 'pc-g', m.guild) : null, who, grid, at, bd, foot.length ? h('div', 'pc-f', foot.map(function (x) { return T('span', '', x); })) : null]));
  }
  function bgCard() {
    var c = S.me.card, L = K.bgList(c.bgs, c.theme), cur = bgNow(), n = S.note.bg; if (!L.length) return null;
    var sw = h('div', { cls: 'sw2', role: 'group', 'aria-label': '名片底色' }, L.map(function (b) {
      return h('button', { type: 'button', cls: b.id === cur ? 'on' : '', 'aria-pressed': b.id === cur, disabled: !!S.busy, 'data-k': 'bg' + b.id, on: function () { S.draft = b.id === S.model.bg ? '' : b.id; S.note.bg = null; draw(); } },
        [h('u', { css: { background: 'linear-gradient(135deg,' + b.vars.c1 + ',' + b.vars.c2 + ' 50%,' + b.vars.c3 + ')', 'border-color': b.vars.accent } }), T('span', '', b.name)]);
    }));
    return card('換底色', [T('p', 's', '點一個先看看，按「存起來」才會換；群裡那張圖也會跟著換。'), sw,
      S.draft ? h('div', 'two p', [B('還原', function () { S.draft = ''; S.note.bg = null; draw(); }, 'go alt', { disabled: !!S.busy, 'data-k': 'bgundo' }), B(S.busy === 'bg' ? '存檔中…' : '存起來', saveBg, 'go', { disabled: !!S.busy, 'data-k': 'bgsave' })]) : null,
      n ? noteBox(n) : null]);
  }
  function saveBg() {
    var id = S.draft, c = S.me.card; if (!id) return;
    write('bg', { action: 'me', card_bg: id }, function () {
      var L = Array.isArray(c.bgs) ? c.bgs : [], i; for (i = 0; i < L.length; i++) if (L[i] && L[i].id === id && Array.isArray(L[i].colors)) c.theme = L[i];
      c.bg = id; S.model = K.cardModel(c); S.draft = ''; S.note.bg = { text: '存好了，下次在群裡叫名片就是這個底色' };
      if (!c.theme || c.theme.id !== id) loadTab('card', true);   // 跟推角的那一格：顏色要問機器人
    }, 'bg', function () { S.draft = ''; });   // 存失敗：預覽還原成原本的底色，原因留在畫面上
  }
  var IOSLIKE = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && 'ontouchend' in doc) || /\bQQ\/|MicroMessenger|QQBrowser/i.test(navigator.userAgent);
  function showPic() {
    var box = h('div', { 'aria-live': 'polite' }, T('p', 's', '跟機器人要圖片中，大概要幾秒…')), s0 = S;
    dlg('名片圖片', box);
    get('card', { img: 1 }, 45000).then(function (j) {
      if (s0 !== S || !doc.contains(box)) return; clear(box);
      if (j.demo) return box.appendChild(T('p', '', '示範沒有這張圖。真的頁面會拿到跟群裡一模一樣的那張，可以存到手機。'));
      if (!K.imgOk(j.image)) return box.appendChild(errBox({ status: 200, code: 'bot_bad_response', msg: '' }));
      box.appendChild(h('img', { src: j.image, alt: '名片圖片', cls: 'shot' }));
      if (IOSLIKE || !('download' in doc.createElement('a'))) box.appendChild(T('p', 's p', '長按圖片就能保存'));
      else box.appendChild(h('a', { cls: 'go p', href: j.image, download: 'card.' + (/^data:image\/png/.test(j.image) ? 'png' : 'jpg') }, '下載'));
    }, function (e) { if (s0 !== S || !doc.contains(box)) return; clear(box); if (dead(e)) { close(); return failGate(e); } box.appendChild(errBox(e, function () { showPic(); })); });
  }
  function toRank() { SS.set('qq-tab', 'rank'); location.href = DEMO ? './qq.html?demo=1' : './qq.html'; }
  function adminCard() {
    var ad = S.me.admin; if (!ad || typeof ad !== 'object') return null; var n = S.note.cfg;
    var rows = [['farm', '小豬', '關掉後大家看不到小豬分頁，群裡的養成指令也停用；資料會留著'], ['game', '小遊戲', '關掉後不能玩接飼料和每日運勢'], ['card', '名片指令', '只管群裡的名片指令；這一頁的名片不受影響']].map(function (x) {
      var on = ad[x[0]] !== false;
      return h('div', 'tg-row', [h('div', 'sp', [T('b', '', x[1]), T('i', '', x[2])]), h('button', { type: 'button', cls: 'tg' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on, 'aria-label': x[1], disabled: !!S.busy, 'data-k': 'cfg' + x[0], on: function () {
        var b = { action: 'farm_cfg' }; b[x[0]] = !on;
        write('cfg', b, function (j) { if (j.admin && typeof j.admin === 'object') { S.me.admin = j.admin; S.feat.farm = j.admin.farm !== false; S.feat.game = S.feat.farm && j.admin.game !== false; S.feat.card = j.admin.card !== false; } S.farm = null; S.game = null; S.top = null; S.note.cfg = { text: x[1] + (!on ? '打開了' : '關掉了') }; loadTab('card', true); }, 'cfg');   // 名片上的小豬那一行跟著開關走，重讀一次
      } }, [h('u'), T('span', '', on ? '開' : '關')])]);
    });
    return card('管理員：這個群要開哪些', rows.concat([n ? noteBox(n) : null]), 'adm');
  }
  function viewCard() {
    if (!S.me || S.err.card) return waiting('card', '我的名片');
    if (!S.model) return [head('我的名片'), unreg(), adminCard() ? h('div', 'narrow', adminCard()) : null];   // 管理員自己沒登記倍率也要切得到開關
    var m = S.model, acts = [B('下載圖片', showPic, 'go alt', { 'data-k': 'pic' }), S.qq && m.ids.length ? B('看我的排名', toRank, 'go alt', { 'data-k': 'rank' }) : null, S.qq ? h('a', { cls: 'go alt', href: DEMO ? './qq.html?demo=1' : './qq.html' }, '回班表') : null];
    return [head('我的名片'), cols([cardEl(), T('p', 's note', '只有你自己和同一個群的人看得到')], [bgCard(), card('', acts, 'acts'), adminCard()])];
  }

  /* ---- 小豬 ---- */
  function actRow(x) {
    var id = tx(x.id || ''), wait = K.left(x.next_at, nowS()), can = x.can !== false && !wait, key = 'act' + id, n = S.note.pig;
    var info = [+x.cost > 0 ? '花 ' + +x.cost + ' 份飼料' : '', +x.max > 0 ? '還剩 ' + Math.max(0, +x.left || 0) + '／' + +x.max + ' 次' : ''].filter(Boolean).join('・'), why = can ? '' : tx(x.why || '') || (wait ? '' : '現在不能做');
    if (!can && wait) why = (why ? why + '，' : '') + K.leftText(wait);
    return h('div', 'act2', [h('div', 'row', [h('div', 'sp', [T('b', '', (tx(x.label) || id)), info ? T('i', '', info) : null]), B(S.busy === key ? '送出中…' : (tx(x.label) || id), function () { doAct(id); }, 'go thin', { disabled: !can || !!S.busy, 'data-k': key })]), why ? T('p', 'warn s', why) : null, n && n.key === key ? noteBox(n) : null]);
  }
  /* 逾時或斷線之後再按，用同一個 rid：機器人已經收到的話不會重複算 */
  function doAct(id) {
    var key = 'act' + id, rid = S.pend[key] || (S.pend[key] = K.rid());
    write(key, { action: 'farm_act', act: id, rid: rid }, function (j) { delete S.pend[key]; if (j.farm) S.farm = { farm: j.farm, registered: true }; S.note.pig = { text: (tx(j.text) || '好了'), key: key }; if (S.top) loadTop(1); }, 'pig', keepRid(key));
  }
  function renameBox(f) {
    var max = Math.max(1, Math.min(24, +f.name_max || 8)), n = S.note.name;
    var inp = h('input', { cls: 'in', type: 'text', maxlength: max, value: S.nameT == null ? tx((f.pig && f.pig.name) || '') : S.nameT, placeholder: '最多 ' + max + ' 個字', 'aria-label': '小豬的名字', autocomplete: 'off', 'data-k': 'name', 'data-raw': '1', oninput: function () { S.nameT = this.value; } });
    return h('details', { open: S.nameOpen || !!n, ontoggle: function () { S.nameOpen = this.open; } }, [T('summary', '', '幫小豬改名字'), h('div', 'row p', [h('div', 'sp', inp), B(S.busy === 'name' ? '送出中…' : '改名', function () {
      var v = tx(inp.value || '').trim(); if (!v) { S.note.name = { err: { status: 400, code: 'bad_input', msg: '名字不能是空的' } }; return draw(); }
      write('name', { action: 'farm_name', name: v }, function (j) { if (j.farm) S.farm = { farm: j.farm, registered: true }; S.nameT = null; S.note.name = { text: '改好了' }; if (S.top) loadTop(1); loadTab('card', true); }, 'name');
    }, 'go thin', { disabled: !!S.busy, 'data-k': 'rename' })]), n ? noteBox(n) : null]);
  }
  function topCard() {
    var t = S.top; if (!t) return null; var rows = t.rows.map(function (r) {
      var own = tx(r.owner || ''), pn = tx(r.pig || '');
      return h('div', 'rk' + (r.me ? ' me' : ''), [T('em', '', tx(r.rank || '')), h('img', { cls: 'mini', src: K.pigImg(r.look), alt: '', width: 40, height: 40, loading: 'lazy' }), h('span', 'n', [own ? R('span', '', own) : T('span', 'hid', '（隱藏）'), r.me ? T('span', 'you', '我') : null, pn ? R('i', '', pn) : null]), T('span', 'v', '第 ' + (+r.level || 1) + ' 階')]);
    });
    return card('圈裡的大家', [t.me && +t.me.rank ? T('p', 's', '你現在第 ' + +t.me.rank + ' 名') : null].concat(rows.length ? rows : [t.busy ? T('p', 's', '載入中…') : t.err ? null : T('p', 's', '還沒有人養小豬')], [t.err ? errBox(t.err, function () { loadTop(t.page ? t.page + (t.rows.length ? 1 : 0) || 1 : 1); draw(); }) : null,
      !t.err && t.page < Math.min(50, t.pages) ? B(t.busy ? '載入中…' : '再看 20 筆', function () { loadTop(t.page + 1); draw(); }, 'fold', { disabled: t.busy, 'data-k': 'more' }) : null]));
  }
  function viewPig() {
    if (!S.farm || S.err.pig) return waiting('pig', '我的小豬');
    if (S.farm.registered === false) return [head('我的小豬'), unreg()];
    var f = S.farm.farm; if (!f || f.off) return [head('我的小豬'), offBox('小豬')];
    var p = f.pig && typeof f.pig === 'object' ? f.pig : {}, pr = p.progress && typeof p.progress === 'object' ? p.progress : null;
    var hero = h('div', 'card hero ph', [pigEl(p.look, 'ph-img', 150), h('div', 'ph-t', [R('h2', 'big', tx(p.name || '').trim() || '小豬'), T('p', '', '第 ' + (+p.level || 1) + ' 階' + (tx(p.title) ? '・' + tx(p.title) : '')), p.thin ? T('p', 'thin2', '餓瘦了，餵一餐就會好') : null,
      pr ? (+pr.max > 0 ? bar(pr.value, pr.max, (tx(pr.label) || '成長')) : T('p', 's', tx(pr.label || ''))) : null])]);
    var bars = Array.isArray(f.bars) ? objs(f.bars, 8).map(function (b) { return bar(b.value, b.max, tx(b.label || '')); }) : [];
    var acts = objs(f.acts, 20).filter(function (x) { return WORD.test(tx(x.id)); }).slice(0, 8).map(actRow);
    var left = [hero, card('今天', [h('div', 'feed', [T('span', 'sp', '手上的飼料'), h('b', '', [tx(+f.feed || 0), T('small', '', ' 份')])])].concat(bars)), card('照顧牠', acts.length ? acts.concat([f.can_rename ? renameBox(f) : null]) : [T('p', 's', '現在沒有可以做的事'), f.can_rename ? renameBox(f) : null])];
    var src = objs(f.sources, 12).length ? card('飼料怎麼來', objs(f.sources, 12).map(function (x) { return h('div', 'kv', [T('span', '', tx(x.label || '')), T('span', '', tx(x.note || ''))]); })) : null;
    var log = objs(f.log, 10).length ? card('最近', objs(f.log, 10).map(function (x) { return h('div', 'kv', [T('span', '', K.when(x.at)), T('span', '', tx(x.text || ''))]); })) : null;
    return [head('我的小豬'), cols(left, [topCard(), src, log])];
  }

  /* ---- 小遊戲 ---- */
  function tierText(g) {
    var t = Array.isArray(g.tiers) ? g.tiers : [], pz = Array.isArray(g.prize) ? g.prize : [], a = [];
    t.forEach(function (s, i) { if (+pz[i + 1] > 0 && +s > 0) a.push(+s + ' 分拿 ' + +pz[i + 1] + ' 份'); });
    return a.join('、');
  }
  function gameCard(g) {
    var id = tx(g.id || ''), wait = K.left(g.next_at, nowS()), none = !(+g.left > 0), n = S.note.play, key = 'g' + id, kids = [T('p', 's', tx(g.note || ''))];
    kids.push(h('div', 'kv', [T('span', '', '今天還剩'), T('span', '', Math.max(0, +g.left || 0) + '／' + (+g.max || 0) + ' 次')]));
    if (g.kind === 'catch') {
      if (+g.best > 0) kids.push(h('div', 'kv', [T('span', '', '你的最高紀錄'), T('span', '', +g.best + ' 分')]));
      if (tierText(g)) kids.push(h('div', 'kv', [T('span', '', '獎勵'), T('span', '', tierText(g))]));
      kids.push(h('div', 'tg-row', [h('div', 'sp', [T('b', '', '靜態玩法'), T('i', '', '東西不會掉下來，出現在哪一格就點哪一格')]), h('button', { type: 'button', cls: 'tg' + (S.still ? ' on' : ''), role: 'switch', 'aria-checked': S.still, 'aria-label': '靜態玩法', 'data-k': 'still', on: function () { S.still = !S.still; LS.set('pig-still', S.still ? '1' : '0'); draw(); } }, [h('u'), T('span', '', S.still ? '開' : '關')])]));
    }
    if (none) kids.push(T('p', 'warn s', '今天的次數用完了' + (wait ? '，' + K.leftText(wait) : '')));
    kids.push(B(S.busy === key ? '準備中…' : g.kind === 'catch' ? '開始' : '抽一次', function () { if (g.kind === 'catch') startGame(g); else drawLuck(g); }, 'go p', { disabled: none || !!S.busy, 'data-k': key }));
    if (n && n.key === key) kids.push(n.res ? h('div', { cls: 'res', role: 'status' }, [T('b', 'big', tx(n.res.title || '')), T('p', '', tx(n.res.text || '')), T('p', 's', +n.res.feed > 0 ? '拿到 ' + +n.res.feed + ' 份飼料' : '這次沒有拿到飼料')]) : noteBox(n));
    return card((tx(g.name) || id), kids);
  }
  function drawLuck(g) {
    var key = 'g' + g.id, rid = S.pend[key] || (S.pend[key] = K.rid());
    write(key, { action: 'game_draw', game: tx(g.id), rid: rid }, function (j) { delete S.pend[key]; if (Array.isArray(j.games)) S.game.games = j.games; if (j.today) S.game.today = j.today; S.farm = null; S.note.play = { key: key, res: j.result && typeof j.result === 'object' ? j.result : {} }; }, 'play', keepRid(key));
  }
  function viewPlay() {
    if (S.play) return [head('接飼料'), h('div', 'narrow', playEl())];
    if (!S.game || S.err.play) return waiting('play', '小遊戲');
    if (S.game.registered === false) return [head('小遊戲'), unreg()];
    var all = objs(S.game.games, 20), L = all.filter(function (g) { return (g.kind === 'catch' || g.kind === 'draw') && WORD.test(tx(g.id)); }), td = S.game.today && typeof S.game.today === 'object' ? S.game.today : null;
    if (!L.length) return [head('小遊戲'), all.length && !S.game.off ? h('div', 'card empty', [pigEl('pigsleep', '', 120), T('h2', '', '現在沒有這一頁能玩的小遊戲'), T('p', 's', '機器人開的小遊戲這個版本的網頁還不認得，重新整理看看')]) : offBox('小遊戲')];
    return [head('小遊戲'), h('div', 'narrow', [td ? card('', [bar(td.got, td.max, '今天從小遊戲拿到的飼料'), +td.max > 0 && +td.got >= +td.max ? T('p', 's', '今天拿滿了，還是可以玩，只是不會再多給') : null]) : null].concat(L.map(gameCard)))];
  }

  /* 接飼料：先跟機器人拿到 round 才開始；結束只送一次分數（沒送到可以再送同一筆） */
  function startGame(g) {
    var key = 'g' + g.id, rid = S.pend[key] || (S.pend[key] = K.rid()), sec = Math.max(5, Math.min(120, +g.seconds || 30));
    write(key, { action: 'game_start', game: tx(g.id), rid: rid }, function (j) {
      delete S.pend[key]; var round = tx(j.round || '');
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(round)) { S.note.play = { key: key, err: { status: 200, code: 'bot_bad_response', msg: '' } }; return; }
      S.play = { g: K.catchGame.make({ seconds: +j.seconds || sec, still: S.still }), info: g, round: round, state: 'run', paused: false, began: Date.now(), last: 0, raf: 0, res: null, err: null, sending: false, flash: 0, img: null };
      root.scrollTo(0, 0);
    }, 'play', keepRid(key));
  }
  function stopGame() { var p = S && S.play; if (!p) return; if (p.raf) { if (root.cancelAnimationFrame) root.cancelAnimationFrame(p.raf); else clearTimeout(p.raf); } p.raf = 0; S.play = null; }
  function pause(on) { var p = S.play; if (!p || p.state !== 'run') return; p.paused = on == null ? !p.paused : on; p.last = 0; hud(); }
  function playEl() {
    var p = S.play, g = p.g, kids = [];
    if (p.state === 'run') {
      kids.push(h('div', 'card gm', [h('div', 'gm-hud', [h('span', { id: 'gm-t' }), h('span', { id: 'gm-s' }), B('暫停', function () { pause(); }, 'pill', { id: 'gm-p', 'data-k': 'gpause' })]),
        g.still ? h('div', { cls: 'lanes', id: 'gm-l', role: 'group', 'aria-label': '五格，哪一格有飼料就點哪一格' }, [0, 1, 2, 3, 4].map(function (i) { return h('button', { type: 'button', cls: 'ln', 'data-k': 'ln' + i, 'data-i': i, on: function () { tapLane(i); } }, [h('u'), T('span', '', '')]); }))
          : h('canvas', { id: 'gm-c', cls: 'gm-c', tabindex: '0', role: 'img', 'aria-label': '接飼料：左右移動小豬去接掉下來的飼料，避開泥巴' }),
        g.still ? null : h('div', 'two p', [B('往左', function () { K.catchGame.move(g, g.lane - 1); }, 'go alt', { 'data-k': 'gl' }), B('往右', function () { K.catchGame.move(g, g.lane + 1); }, 'go alt', { 'data-k': 'gr' })]),
        h('p', 'legend', [h('u', 'k1'), T('span', '', '飼料 +1'), h('u', 'k2'), T('span', '', '金飼料 +3'), h('u', 'k3'), T('span', '', '泥巴 −2')]),
        T('p', 's', g.still ? '東西會在格子裡停一下再消失。泥巴不要點。' : '用手指或滑鼠左右拖，也可以按鍵盤的左右鍵。'),
        B('不玩了（這局不算，不扣次數）', function () { stopGame(); draw(); }, 'lnk', { 'data-k': 'gquit' })]));
    } else if (p.state === 'send') kids.push(card('時間到', [T('p', 'big', g.score + ' 分'), T('p', 's', '把分數交給機器人中…')]));
    else if (p.state === 'fail') {
      var gone = p.err && (p.err.code === 'no_round' || p.err.status === 409);
      kids.push(card('分數還沒有交出去', [T('p', 'big', g.score + ' 分'), errBox(p.err, null, true), h('div', 'two p', [B('回小遊戲', function () { stopGame(); S.game = null; draw(); loadTab('play'); }, 'go alt'), gone ? null : B('再送一次', endGame, 'go', { 'data-k': 'gresend' })])]));
    } else {
      var r = p.res || {}, pz = Array.isArray(p.info.prize) ? p.info.prize : [], due = +pz[+r.tier || 0] || 0, cur = null;
      objs(S.game && S.game.games, 20).forEach(function (x) { if (x.id === p.info.id) cur = x; });
      kids.push(card('這一局', [h('div', 'k gd', [h('span', '', [T('b', '', tx(+r.score || 0)), T('i', '', '分')]), h('span', '', [T('b', '', tx(+r.feed || 0)), T('i', '', '份飼料')]), h('span', '', [T('b', '', tx(+r.best || 0)), T('i', '', '最高紀錄')])]),
        +r.feed < due ? T('p', 's', '今天從小遊戲拿的飼料已經到上限，所以這次少給了') : null, cur ? T('p', 's', '今天還剩 ' + Math.max(0, +cur.left || 0) + ' 局') : null,
        h('div', 'two p', [B('去餵豬', function () { stopGame(); nav2('pig'); }, 'go alt', { 'data-k': 'gfeed' }), cur && +cur.left > 0 ? B('再玩一次', function () { stopGame(); startGame(cur); }, 'go', { 'data-k': 'gagain' }) : B('回小遊戲', function () { stopGame(); draw(); }, 'go')])]));
    }
    return kids;
  }
  function endGame() {
    var p = S.play, s0 = S; if (!p || p.sending) return; p.sending = true; p.state = 'send'; draw();
    post({ action: 'game_end', round: p.round, score: p.g.score }).then(function (j) {
      if (s0 !== S || S.play !== p) return; p.sending = false; p.state = 'done'; p.res = j.result && typeof j.result === 'object' ? j.result : {};
      if (!S.game) S.game = {}; if (Array.isArray(j.games)) S.game.games = j.games; if (j.today) S.game.today = j.today; S.farm = null; draw();
    }, function (e) { if (s0 !== S || S.play !== p) return; p.sending = false; if (dead(e)) return failGate(e); p.state = 'fail'; p.err = e; draw(); });
  }
  var KN = ['', '飼料', '金飼料', '泥巴'];
  function hud() {
    var p = S.play; if (!p) return; var g = p.g, a = $('gm-t'), b = $('gm-s'), c = $('gm-p'), t = '剩 ' + Math.ceil(g.seconds - g.t) + ' 秒', s = g.score + ' 分';
    if (a && a.textContent !== zh(t)) a.textContent = t; if (b && b.textContent !== zh(s)) b.textContent = s;
    if (c) { var w = p.paused ? '繼續' : '暫停'; if (c.textContent !== zh(w)) c.textContent = w; c.setAttribute('aria-pressed', p.paused ? 'true' : 'false'); }
    var cv = $('gm-c'); if (cv) cv.className = 'gm-c' + (p.paused ? ' zz' : ''); var ln = $('gm-l'); if (ln) ln.className = 'lanes' + (p.paused ? ' zz' : '');
  }
  function tapLane(i) { var p = S.play; if (!p || p.paused || p.state !== 'run') return; var it = K.catchGame.tap(p.g, i); if (it && it.kind === 3 && !RM && navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} } lanes(); hud(); }
  function lanes() {
    var p = S.play, box = $('gm-l'); if (!p || !box) return; var v = K.catchGame.view(p.g), by = {}, i, b, k;
    v.forEach(function (x) { by[x.lane] = x.kind; });
    for (i = 0; i < box.childNodes.length; i++) { b = box.childNodes[i]; k = by[i] || 0; if (b.getAttribute('data-kind') !== tx(k)) { b.setAttribute('data-kind', tx(k)); b.lastChild.textContent = KN[k]; b.firstChild.className = k ? 'k' + k : ''; b.setAttribute('aria-label', '第 ' + (i + 1) + ' 格' + (k ? '：' + KN[k] : '：空的')); } }
  }
  function gameW(cv) { var b = cv.parentNode, cs = root.getComputedStyle(b); return Math.max(200, Math.min(520, Math.floor(b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)))); }
  function mountGame() {
    var p = S.play, g = p.g, cv = $('gm-c');
    if (cv) {
      var W = gameW(cv), H = Math.round(Math.min(W * 1.05, Math.max(260, root.innerHeight - 330))), dpr = Math.min(2, root.devicePixelRatio || 1);
      cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); p.W = W; p.H = H; p.dpr = dpr;
      var at = function (x) { var r = cv.getBoundingClientRect(); K.catchGame.move(g, Math.floor((x - r.left) / r.width * K.catchGame.LANES)); };
      cv.addEventListener('touchstart', function (e) { if (e.touches[0]) at(e.touches[0].clientX); e.preventDefault(); }, { passive: false });
      cv.addEventListener('touchmove', function (e) { if (e.touches[0]) at(e.touches[0].clientX); e.preventDefault(); }, { passive: false });
      cv.onmousemove = function (e) { at(e.clientX); }; cv.onmousedown = function (e) { at(e.clientX); };
      if (!p.img) { p.img = new Image(); p.img.src = K.pigImg(pigLook()); }
    }
    hud(); lanes(); paintGame();
    if (!p.raf) loop();
  }
  doc.addEventListener('keydown', function (e) {
    var p = S.play; if (!p || p.state !== 'run' || doc.querySelector('.veil')) return; var k = e.key, g = p.g;
    if (k === 'ArrowLeft' || k === 'Left' || k === 'a' || k === 'A') { if (g.still) return; K.catchGame.move(g, g.lane - 1); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'Right' || k === 'd' || k === 'D') { if (g.still) return; K.catchGame.move(g, g.lane + 1); e.preventDefault(); }
    else if (g.still && /^[1-5]$/.test(k)) { tapLane(+k - 1); e.preventDefault(); }
    else if (k === 'p' || k === 'P') { pause(); e.preventDefault(); }
  });
  doc.addEventListener('visibilitychange', function () { if (doc.hidden) pause(true); });
  function loop() {
    var p = S.play; if (!p || p.state !== 'run') return;
    var raf = root.requestAnimationFrame || function (f) { return setTimeout(function () { f(Date.now()); }, 33); };
    p.raf = raf(function () {
      if (S.play !== p || p.state !== 'run') return; p.raf = 0; var now = Date.now(), dt = p.last ? (now - p.last) / 1000 : 0, hit = p.g.hit; p.last = now;
      if (now - p.began > 54e4) { stopGame(); S.note.play = { key: 'g' + p.info.id, err: { status: 409, code: 'no_round', msg: '' } }; return draw(); }   // 機器人只留 10 分鐘
      if (!p.paused) { K.catchGame.tick(p.g, dt); if (p.g.hit !== hit && p.g.last) { p.flash = now; if (p.g.last.kind === 3 && !RM && navigator.vibrate) { try { navigator.vibrate(20); } catch (e) {} } } }
      hud(); if (p.g.still) lanes(); else paintGame();
      if (p.g.over) return endGame();
      loop();
    });
  }
  function shape(c, kind, x, y, r) {
    c.beginPath();
    if (kind === 1) { c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = '#e0a45c'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#8a5a22'; c.stroke(); c.beginPath(); c.arc(x - r * .3, y - r * .3, r * .22, 0, Math.PI * 2); c.fillStyle = '#fff3d6'; c.fill(); }
    else if (kind === 2) { c.moveTo(x, y - r * 1.25); c.lineTo(x + r * 1.1, y); c.lineTo(x, y + r * 1.25); c.lineTo(x - r * 1.1, y); c.closePath(); c.fillStyle = '#ffd23f'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#8a6200'; c.stroke(); }
    else { c.rect(x - r, y - r, r * 2, r * 2); c.fillStyle = '#5b463d'; c.fill(); c.lineWidth = 2.5; c.strokeStyle = '#ffffff'; c.beginPath(); c.moveTo(x - r * .5, y - r * .5); c.lineTo(x + r * .5, y + r * .5); c.moveTo(x + r * .5, y - r * .5); c.lineTo(x - r * .5, y + r * .5); c.stroke(); }
  }
  function paintGame() {
    var p = S.play, cv = $('gm-c'); if (!p || !cv || !cv.getContext) return; var c = cv.getContext('2d'), W = p.W, H = p.H, g = p.g, n = K.catchGame.LANES, lw = W / n, i, r = Math.min(lw * .26, 20), base = H - lw * .5 - 6, ps = Math.min(lw * .98, 84);
    c.setTransform(p.dpr, 0, 0, p.dpr, 0, 0); c.clearRect(0, 0, W, H);
    for (i = 0; i < n; i++) { c.fillStyle = i % 2 ? '#fff8ee' : '#fdf0e2'; c.fillRect(i * lw, 0, lw, H); }
    c.fillStyle = '#f0dcc4'; c.fillRect(0, H - 8, W, 8);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(g.lane * lw, 0, lw, H - 8);
    K.catchGame.view(g).forEach(function (it) { shape(c, it.kind, (it.lane + .5) * lw, Math.max(r, it.y * (base - ps * .2)), r); });
    var px = (g.lane + .5) * lw;
    if (!RM && p.flash && Date.now() - p.flash < 180 && g.last) { c.beginPath(); c.arc(px, base, ps * .62, 0, Math.PI * 2); c.lineWidth = 4; c.strokeStyle = g.last.kind === 3 ? '#a02f5e' : '#d08a2c'; c.stroke(); }
    if (p.img && p.img.complete && p.img.naturalWidth) c.drawImage(p.img, px - ps / 2, base - ps / 2, ps, ps); else { c.beginPath(); c.arc(px, base, ps * .4, 0, Math.PI * 2); c.fillStyle = '#f6a9bd'; c.fill(); }
    if (p.paused) { c.fillStyle = 'rgba(75,58,78,.55)'; c.fillRect(0, 0, W, H); c.fillStyle = '#ffffff'; c.font = '28px NekoHand, sans-serif'; c.textAlign = 'center'; c.fillText(zh('暫停中，按「繼續」'), W / 2, H / 2); }
  }
  var rz = 0; root.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (S.play && S.play.state === 'run' && $('gm-c')) { var p = S.play, cv = $('gm-c'), W = gameW(cv); if (W !== p.W) { draw(); } } }, 150); });

  /* ---- 排行 ---- */
  function table(title, rows, unit) {
    rows = objs(rows, 100);
    return card(title, rows.length ? rows.map(function (r) { var nm = tx(r.name || ''); return h('div', 'rk' + (r.me ? ' me' : ''), [T('em', '', tx(r.rank || '')), h('span', 'n', [nm ? R('span', '', nm) : T('span', 'hid', '（隱藏）'), r.me ? T('span', 'you', '我') : null]), T('span', 'v', (+r.hours || 0) + ' ' + unit)]); }) : T('p', 's', '這一期還沒有紀錄'));
  }
  function icsCard() {
    var x = S.ics, kids = [T('p', 's', '把接下來自己的班放進手機或電腦的行事曆。只有你的班，下載的是一個檔案，之後班有變要再下載一次。')];
    if (x && x.err) kids.push(errBox(x.err, getIcs));
    else if (x && x.none) kids.push(h('div', { cls: 'res', role: 'status' }, T('p', '', '接下來沒有班')));
    else if (x && x.href) { kids.push(h('a', { cls: 'go p', href: x.href, download: 'shifts.ics', type: 'text/calendar', 'data-k': 'icsdl' }, '下載 shifts.ics（' + x.count + ' 個班）')); kids.push(T('p', 's p', IOSLIKE ? '點了沒有反應的話，請用 Safari、系統瀏覽器或電腦打開這一頁再下載' : '下載後點開檔案，就會問你要不要加進行事曆')); }
    if (!x || x.err || x.none) kids.push(B(x && x.busy ? '準備中…' : '把我的班加進行事曆', getIcs, 'go alt p', { disabled: !!(x && x.busy), 'data-k': 'ics' })); else if (x.busy) kids.push(T('p', 's', '準備中…'));
    return card('行事曆', kids);
  }
  function getIcs() {
    var s0 = S; S.ics = { busy: true }; draw();
    get('ics').then(function (j) {
      if (s0 !== S) return; var n = Math.max(0, Math.round(+j.count || 0)), href = '';
      if (!n) S.ics = { none: true };
      else if (!K.icsOk(j.ics)) S.ics = { err: { status: 200, code: 'bot_bad_response', msg: '' } };
      else {
        try { if (!IOSLIKE && root.Blob && root.URL && URL.createObjectURL && 'download' in doc.createElement('a')) href = URL.createObjectURL(new Blob([j.ics], { type: 'text/calendar;charset=utf-8' })); } catch (e) { href = ''; }
        S.ics = { href: href || K.icsHref(j.ics), count: n };
      }
      if (S.tab === 'top') draw();
    }, function (e) { if (s0 !== S) return; if (dead(e)) return failGate(e); S.ics = { err: e }; if (S.tab === 'top') draw(); });
  }
  function viewTop() {
    if (!S.hours || S.err.top) return waiting('top', '時數排行');
    if (S.hours.registered === false) return [head('時數排行'), unreg()];
    var d = S.hours, me = d.me && typeof d.me === 'object' ? d.me : null;
    var mine = me ? h('div', 'k bl', [['push', '推車'], ['s6', 'S6'], ['run', '跑者']].map(function (x) { return h('span', '', [T('b', '', tx(+me[x[0]] || 0)), T('i', '', x[1] + ' 小時')]); })) : null;
    return [head('時數排行'), cols([card(tx(d.range) ? '本期 ' + tx(d.range).slice(0, 24) : '本期', [mine, me && +me.upcoming > 0 ? T('p', 's', '接下來還有 ' + +me.upcoming + ' 小時的班') : null]), table('推車', d.push, '小時')], [table('跑者', d.run, '小時'), icsCard()])];
  }

  root.addEventListener('hashchange', function () { if (/(?:^#|&)t=/.test(location.hash || '')) { token = readToken(); start(); } else if (location.hash) { var x = K.readHash(location.hash); try { history.replaceState(null, '', location.pathname + QS); } catch (e) {} if (x.p && !S.gate && S.feat) nav2(K.tabOf(x.p, S.feat)); } });
  start();
})(typeof window !== 'undefined' ? window : globalThis);
