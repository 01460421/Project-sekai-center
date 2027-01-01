/* 小幫手設定頁（helper.html）。機器人發的專屬連結 /helper.html#t=<token>，或登入本站後開 /helper.html?g=<伺服器>。
   只跟 games.project-sekai-center.com/car/api/neko 講話；誰能改什麼由機器人判斷，這頁只負責呈現與送出。
   改動先留在畫面上，按「儲存」才送出；上傳圖片例外（要先傳上去才能預覽真圖，但套用仍要儲存）。
   相容舊 iPad Safari：ES5 寫法，不用 lookbehind、.at()、??=、structuredClone；localStorage／sessionStorage 都包 try。 */
(function () {
  'use strict';
  var M = window.HelperMods, ART = window.HelperArt, PIC = window.HelperPic, I = ART.icon;
  var API = 'https://games.project-sekai-center.com', KEY = 'helper-link', TIMEOUT = 25000;
  var LOCAL = location.hostname === 'localhost' || location.hostname === '127.0.0.1', QS = location.search;
  if (LOCAL) { var qa = /[?&]api=([^&#]*)/.exec(QS); if (qa) { try { var au = decodeURIComponent(qa[1]); if (/^https?:\/\/[^\/?#]+$/.test(au)) API = au; } catch (e) {} } }
  var DEMO = /[?&]demo=(1|member|qq|pig)(?:&|$)/.exec(QS); DEMO = DEMO ? DEMO[1] : '';
  var app = document.getElementById('app'), bar = document.getElementById('bar'), toastEl = document.getElementById('toast');
  var NAMES = ['一歌', '咲希', '穗波', '志步', '實乃理', '遙', '愛莉', '雫', '心羽', '杏', '彰人', '冬彌', '司', '笑夢', '寧寧', '類', '奏', '真冬', '繪名', '瑞希', '初音未來', '鏡音鈴', '鏡音連', '巡音流歌', 'MEIKO', 'KAITO'];
  var PAL = PIC.PAL.concat(PIC.RUN);
  var ACC = ['#a4503a', '#b8452f', '#b83e5c', '#75539f', '#2f629f', '#23756b', '#5a7030', '#8a5a10'];
  var S = { d: null, v: {}, tx: {}, sty: null, route: '', open: {}, tq: '', tc: '*', topen: '', kind: '', err: '', saving: false, watch: [], local: {}, log: null, gid: '', stale: false, real: {}, noReal: false, was: {}, nx: 0, deck: {} };
  var token = '', gate = null;

  var QQ = null, LOOK = null, ready = null;   // QQ＝這條連結是 QQ 群的（window.HelperQQ）；LOOK＝佈置班表的問答
  var PG = null, PIG = false;   // PG＝小豬那套外觀（QQ 群或豬圈）；PIG＝這個 Discord 伺服器是豬圈的（API 的 skin，沒有就是原本的）
  function gname() { return (QQ && S.v && S.v.qq_bot_title) || (S.d && S.d.guild) || ''; }   // 群名：自己填的優先
  function kinds() { var K = PG ? (S.d.style.kinds || PG.KINDS).filter(function (k) { return PG.KINDS.indexOf(k) >= 0; }) : null; return K ? M.KINDS.filter(function (x) { return K.indexOf(x[0]) >= 0; }) : M.KINDS; }

  /* ---------- 小工具 ---------- */
  function cp(x) { return JSON.parse(JSON.stringify(x === undefined ? null : x)); }
  function h(tag, a, kids) {
    var e = document.createElement(tag), k;
    a = a || {};
    for (k in a) {
      if (a[k] == null || a[k] === false) continue;
      if (k === 'cls') e.className = a[k]; else if (k === 'text') e.textContent = a[k]; else if (k === 'svg') e.innerHTML = a[k];   // svg 只收本頁寫死的圖
      else if (k === 'on') for (var ev in a.on) e.addEventListener(ev, a.on[ev]);
      else if (k === 'style') e.style.cssText = a[k]; else if (k === 'value') e.value = a[k]; else if (k === 'checked' || k === 'disabled' || k === 'selected') e[k] = !!a[k];
      else e.setAttribute(k, a[k] === true ? 'true' : a[k]);
    }
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) { if (c != null && c !== false) e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); });
    return e;
  }
  function ic(n) { return h('span', { cls: 'i', svg: I[n], 'aria-hidden': 'true' }); }
  function btn(t, fn, cls, extra) { var a = { cls: 'btn ' + (cls || ''), type: 'button', text: t, on: { click: fn } }; for (var k in extra || {}) a[k] = extra[k]; return h('button', a); }
  function pressed(on) { return on ? 'true' : 'false'; }
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function ssGet(k) { try { return sessionStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function ssSet(k, v) { try { if (v) sessionStorage.setItem(k, v); else sessionStorage.removeItem(k); } catch (e) {} }
  var toastT = null;
  function toast(t, act, fn) {
    toastEl.textContent = t; if (act) toastEl.appendChild(h('button', { type: 'button', text: act, on: { click: function () { toastEl.hidden = true; fn(); } } }));
    toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.hidden = true; }, act ? 9000 : 3600);
  }

  /* ---------- 連結 ---------- */
  function readToken() {
    var m = /(?:^#|&)t=([^&]+)/.exec(location.hash || ''), t = '';
    if (m) { try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; } ssSet(KEY, t); try { history.replaceState(null, '', location.pathname + QS); } catch (e) { location.hash = ''; } }
    return t || ssGet(KEY);
  }
  function peek(t) {   // 只讀到期時間與伺服器代號；真正驗證在 Worker
    try { var s = String(t).split('.')[0].replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var j = JSON.parse(decodeURIComponent(escape(atob(s)))); return j && typeof j === 'object' ? j : null; } catch (e) { return null; }
  }
  var HOW0 = '回到 Discord，打「/小幫手 設定」，按新的「設定頁」按鈕就好', HOW = HOW0;
  var GATE = {
    link_expired: ['這個連結過期了', HOW], link_bad: ['這個連結不能用', '可能沒有複製完整。' + HOW], link_missing: ['要從 Discord 打開', HOW], need_login: ['要從 Discord 打開', HOW], need_identity: ['認不出你是誰', HOW],
    no_access: ['這個連結不是給這個伺服器的', HOW], bot_not_updated: ['機器人還沒更新', '更新好之後再打開這一頁就可以用了', 1], car_not_configured: ['網站還沒設定好', '請告訴管理員', 1]
  };
  /* 換成豬圈版或換回原本的：文字、外觀、兩位跑者的預設、問答、聊天框一起換。記在這台裝置，下次連結過期時說得出對的指令 */
  function useSkin(pig) {
    if (QQ || pig === PIG) return; PIG = pig; PG = pig ? window.HelperPig : null; M.ONE = pig; LOOK = null; HOW = pig ? PG.HOW : HOW0; for (var k in GATE) GATE[k][1] = GATE[k][1].replace(pig ? HOW0 : window.HelperPig.HOW, HOW);
    [document.documentElement, document.body].forEach(function (e) { e.classList[pig ? 'add' : 'remove']('pig'); }); window.HelperPig.on(pig, names); if (window.HelperAI) { window.HelperAI.destroy(); window.HelperAI = null; setTimeout(mountAi, 0); }
  }
  function skinKey(g) { return 'helper-skin:' + g; }
  function tw(s) { return PIG ? PG.tr(s) : s; }
  function useQQ() { if (QQ) return; QQ = PG = window.HelperQQ; M.ONE = true; ready = QQ.start(names); HOW = QQ.HOW; ssSet('helper-qq', '1'); for (var k in GATE) if (GATE[k].length < 3) { GATE[k][1] = QQ.HOW; if (/從 Discord/.test(GATE[k][0])) GATE[k][0] = '要从 QQ 群打开'; } GATE.no_access[0] = '这个链接不是给这个群的'; }
  var MSG = { network: '網路連不上，檢查一下再試', timeout: '等太久了，再試一次', too_many: '太快了，等一分鐘再試', bot_timeout: '機器人太久沒回應，再試一次', bot_unreachable: '機器人現在連不上，等一下再試', bot_gateway_error: '機器人現在連不上，等一下再試', bot_bad_response: '機器人的回應看不懂，再試一次', bad_signature: '網站和機器人對不上，請告訴管理員', too_large: '檔案太大了' };
  var QUIET = { too_many: 1, too_large: 1 };
  /* 錯誤拆成：t 白話的一句（含下一步）、files 要補傳的檔、note 小字的代碼（截圖看得出原因）。拆解與共用的句子在 js/helper-boot.js */
  var ER = window.HelperErr ? window.HelperErr.read : function (e) { var c = String(e.code || ''); return { c: c, files: '', zh: /[^\x00-\x7f]/.test(c), st: e.status || 0, note: c }; };
  function errOf(e) {
    e = e || {}; var r = ER(e), c = r.c;
    return { t: GATE[c] ? c === 'no_access' && e.msg ? e.msg : GATE[c][0] : r.hi || MSG[c] || e.msg || (r.zh ? c : '') || r.lo || (e.status === 403 ? '沒有權限' : '出了點問題，再試一次'), files: r.files, note: r.note,
      quiet: !(e instanceof Error) && !r.k && !r.files && !!(GATE[c] || !r.st || QUIET[c] || (r.zh && r.st < 500)) };
  }
  function errLine(o) { return o.t.replace(/[。.]$/, '') + (o.files ? '。' + o.files : ''); }
  function errText(e) { var o = errOf(e); return errLine(o) + (o.note && !o.quiet ? '（' + o.note + '）' : ''); }
  function net(path, body, q) {
    return new Promise(function (ok, no) {
      var done = false, ctl = null, t;
      try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) {}
      t = setTimeout(function () { if (done) return; done = true; try { if (ctl) ctl.abort(); } catch (e) {} no({ code: 'timeout', status: 0 }); }, TIMEOUT);
      var hd = { Accept: 'application/json' }, o = { method: body ? 'POST' : 'GET', headers: hd, mode: 'cors', credentials: token ? 'omit' : 'include', cache: 'no-store' };
      if (token) hd['X-Car-Link'] = token;
      if (body) { hd['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
      if (ctl) o.signal = ctl.signal;
      fetch(API + '/car/api' + path + (q || ''), o).then(function (r) {
        return r.text().then(function (x) {
          if (done) return; done = true; clearTimeout(t);
          var j = null; try { j = x ? JSON.parse(x) : null; } catch (e) {}
          if (r.ok && j && typeof j === 'object') return ok(j);
          no({ status: r.status, code: j && j.error ? String(j.error) : r.ok ? 'bot_bad_response' : r.status === 404 ? 'bot_not_updated' : '', msg: j && j.message ? String(j.message) : '', body: j || {} });
        });
      })['catch'](function () { if (done) return; done = true; clearTimeout(t); no({ code: 'network', status: 0 }); });
    });
  }
  var demoFn = null;
  var LINK = window.HelperLink({ get: rawGet, post: rawPost });   // 機器人的資料形狀 ↔ 這頁的形狀
  function getPart(part, q) { return DEMO ? demoFn({ get: part, q: q }) : LINK.get(part, q); }
  function rawGet(part, q) {
    var s = '?gid=' + encodeURIComponent(S.gid) + '&car=1&part=' + part; for (var k in q || {}) if (q[k] !== '' && q[k] != null) s += '&' + k + '=' + encodeURIComponent(q[k]);
    return net('/neko', null, s);
  }
  function api(body) {
    var p = DEMO ? demoFn(body) : body ? LINK.post(body) : LINK.get('all');
    return PIG && body ? p.then(function (r) { if (r && r.style && r.style.base) PG.dress(r.style); return r; }) : p;
  }
  function rawPost(body) {
    var g = '?gid=' + encodeURIComponent(S.gid) + '&car=1', b = { gid: S.gid, car: 1 }; for (var k in body) b[k] = body[k];
    return net('/neko', b, g)['catch'](function (e) { if (/^link_|^need_/.test(e.code || '')) { S.stale = true; keepDraft(); } throw e; });
  }

  /* ---------- 改動 ---------- */
  function has(k) { return S.d.main && k in S.d.main.values; }
  function dirtyV() { return M.keys().filter(function (k) { return has(k) && !M.same(S.v[k], S.d.main.values[k]); }); }
  function txOf(t) { return t.key in S.tx ? S.tx[t.key] : t.custom; }
  function dirtyT() { return (S.d.texts || []).filter(function (t) { return t.key in S.tx && !M.same(S.tx[t.key], t.custom); }); }
  function styDirty() { return !!(S.sty && (!M.same(S.sty.base, S.d.style.base) || !M.same(S.sty.per, S.d.style.per))); }
  function meDirty() { return !!(S.me && !M.same(S.me, meOf())); }
  function meOf() { var m = S.d.style && S.d.style.me || {}; return { color: m.color || '', avatar: m.avatar || '', remind: m.remind || { lead: 10, how: 'ping' } }; }
  function count() { return S.d ? (S.d.role === 'admin' ? dirtyV().length + dirtyT().length + (styDirty() ? 1 : 0) : 0) + (meDirty() ? 1 : 0) : 0; }
  function secDirty(s) {
    if (s === 'text') return dirtyT().length > 0; if (s === 'look') return styDirty(); if (s === 'me') return meDirty();
    var d = dirtyV(); return M.MODS.some(function (m) { return inSec(m, s) && M.fields(m).some(function (k) { return d.indexOf(k) >= 0; }); });
  }
  function set(k, v, redraw) { S.v[k] = v; S.err = ''; touched(redraw); }
  function touched(redraw) { if (redraw) draw(); else { S.watch.forEach(function (f) { f(); }); drawBar(); } keepSoon(); }
  var keepT = null;
  function keepSoon() { clearTimeout(keepT); keepT = setTimeout(keepDraft, 500); }
  function draftKey() { return 'helper-draft:' + S.gid; }
  function keepDraft() {   // 連結過期、不小心關掉時，改到一半的還在（只存在這台裝置；示範模式不存）
    if (DEMO || !S.d || S.d.role !== 'admin') return;
    var v = {}, t = {}; dirtyV().forEach(function (k) { v[k] = S.v[k]; }); dirtyT().forEach(function (x) { t[x.key] = S.tx[x.key]; });
    var o = { v: v, t: t, s: styDirty() ? { base: S.sty.base, per: S.sty.per } : null, at: Date.now() }; if (PIG) o.pig = 1;
    lsSet(draftKey(), Object.keys(v).length || Object.keys(t).length || o.s ? JSON.stringify(o) : '');
  }
  /* 句子和圖片每隻機器人各自一份：換過負責的，只留共用的設定 */
  function readDraft() { try { var o = JSON.parse(lsGet(draftKey()) || 'null'); if (!o || !(o.at > Date.now() - 3 * 86400000)) return null; if (!!o.pig === PIG) return o; o.t = {}; o.s = null; return Object.keys(o.v || {}).length ? o : null; } catch (e) { return null; } }
  function useDraft(o) {
    for (var k in o.v || {}) if (has(k)) S.v[k] = o.v[k];
    (S.d.texts || []).forEach(function (t) { if (o.t && t.key in o.t) S.tx[t.key] = o.t[t.key]; });
    if (o.s && o.s.base) S.sty = { base: o.s.base, per: o.s.per || {} };
  }
  function adopt(d) {
    if (QQ) QQ.cut(d, M.MODS); else { useSkin(d.skin === 'pig'); if (!DEMO && S.gid) lsSet(skinKey(S.gid), PIG ? 'pig' : ''); if (PIG && d.style && d.style.base) PG.dress(d.style); }
    if (d.main && d.main.presets) M.PRE = d.main.presets;
    S.d = d; S.v = d.main ? cp(d.main.values) : {}; S.tx = {}; S.sty = d.style && d.style.base ? { base: cp(d.style.base), per: cp(d.style.per || {}) } : null; S.me = d.style ? cp(meOf()) : null; S.err = '';
  }
  function revert() { adopt(S.d); lsSet(draftKey(), ''); draw(); toast('已經還原成上次儲存的樣子'); }
  function blockers() {
    var a = S.d.role === 'admin' && dirtyV().length ? M.conflicts(S.v).filter(function (c) { return c.bad; }) : [];
    if (a.length) { var m = M.find(a[0].m); return { t: m.name + '：' + a[0].t, go: function () { S.open[m.id] = 1; go(m.sec); } }; }
    var t = dirtyT().filter(function (x) { return S.tx[x.key] && M.checkText(S.tx[x.key], x.vars, x.required).length; })[0];
    if (t) return { t: '「' + t.when + '」這句：' + M.checkText(S.tx[t.key], t.vars, t.required)[0], go: function () { S.tq = ''; S.tc = QQ ? QQ.catOf(t.key) : t.key.charAt(0); S.topen = t.key; go('text'); } };
    return null;
  }
  function save() {
    if (S.saving) return;
    var bt = Math.random().toString(36).slice(2, 12) + '0000', call = api, api2 = function (o) { o.batch = bt; return call(o); };   // 這次存的都帶同一個編號，紀錄裡是一筆
    var b = blockers(); if (b) { S.err = b.t; b.go(); return; }
    S.saving = true; S.err = ''; drawBar(); drawPill();
    var vals = {}, jobs = [], fail = [], ks = S.d.role === 'admin' ? dirtyV() : [];
    ks.forEach(function (k) { vals[k] = S.v[k]; });
    function took(k) { S.d.main.values[k] = cp(vals[k]); }
    function one(ks2) {   // 還不支援一次存多項的機器人：一項一項送
      return ks2.reduce(function (p, k) { return p.then(function () { return api2({ action: 'set', key: k, value: vals[k] }).then(function () { took(k); }, function (e) { if (/^link_|^need_/.test(e.code || '')) throw e; fail.push(errText(e)); }); }); }, Promise.resolve());
    }
    if (ks.length) jobs.push(function () {
      return api2({ action: 'set_many', values: vals }).then(function (r) {
        var rej = r.rejected || {}; ks.forEach(function (k) { if (k in rej) fail.push(rej[k]); else took(k); });
        if (r.values) for (var k in r.values) if (k in S.d.main.values && ks.indexOf(k) < 0 && M.same(S.v[k], S.d.main.values[k])) { S.d.main.values[k] = r.values[k]; S.v[k] = cp(r.values[k]); }
      }, function (e) { if ((e.body && e.body.error === 'bad_action') || e.code === 'bad_action') return one(ks); throw e; });
    });
    if (S.d.role === 'admin') dirtyT().forEach(function (t) {
      jobs.push(function () { var x = S.tx[t.key]; return api(x ? { action: 'text', key: t.key, text: x } : { action: 'text_reset', key: t.key }).then(function () { t.custom = x ? cp(x) : null; if (M.same(S.tx[t.key], t.custom)) delete S.tx[t.key]; }); });
    });
    if (S.d.role === 'admin' && styDirty()) {
      var ns = cp(S.sty), os = S.d.style;
      var first = PIG && asked() === false;   // 豬圈還沒佈置過：連底一起存，不然存完就變成連小豬都沒有的空白版
      if (first || !M.same(ns.base, os.base)) jobs.push(function () { return api2({ action: 'style', kind: null, data: ns.base }).then(function () { os.base = cp(ns.base); if (first && os.look) os.look.done = true; }); });
      M.KINDS.forEach(function (x) {
        var k = x[0]; if (M.same(ns.per[k], (os.per || {})[k])) return;
        jobs.push(function () { return api2(ns.per[k] ? { action: 'style', kind: k, data: ns.per[k], replace: true } : { action: 'style_reset', kind: k, field: null }).then(function () { if (ns.per[k]) os.per[k] = cp(ns.per[k]); else delete os.per[k]; }); });
      });
    }
    if (meDirty()) jobs.push(function () { var m = cp(S.me); return api2({ action: 'me', color: m.color, avatar: m.avatar, remind: m.remind }).then(function () { S.d.style.me = m; }); });
    jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve()).then(null, function (e) { fail.push(errText(e)); if (e.status === 409) S.err = '409'; }).then(function () {
      S.saving = false; S.log = null; keepDraft();
      if (fail.length) S.err = '有些還沒存好：' + fail[0]; else { S.err = ''; toast('存好了'); }
      draw();
    });
  }
  window.addEventListener('beforeunload', function (e) { if (count() && !S.saving) { keepDraft(); e.preventDefault(); e.returnValue = ''; } });

  /* ---------- 畫面骨架 ---------- */
  function go(r) { if (location.hash.replace(/^#\/?/, '') === r) { S.route = r; draw(); } else location.hash = r ? '#/' + r : '#/'; }
  window.addEventListener('hashchange', function () {
    if (/(?:^#|&)t=/.test(location.hash)) { keepDraft(); start(); return; }
    var r = location.hash.replace(/^#\/?/, ''); if (!S.d || r === S.route) return; S.route = r; draw(); window.scrollTo(0, 0);
  });
  function secs() { return S.d.role === 'admin' ? M.SECS.filter(function (s) { return visible(s[0]); }) : M.SECS.filter(function (s) { return s[0] === 'me'; }); }
  function visible(s) { return s === 'text' ? !!(S.d.texts && S.d.texts.length) : s === 'look' ? !!S.sty : s === 'sheet' ? !!S.d.sheet : s === 'log' || s === 'me' || s === 'perm' ? true : s === 'attend' ? S.d.attend !== false : mods(s).length > 0; }
  function inSec(m, s) { return m.sec === s || (M.ALSO[s] || []).indexOf(m.id) >= 0; }
  function mods(s) { return M.MODS.filter(function (m) { return inSec(m, s) && (!m.show || m.show(S.v)) && (!m.oldOnly || (S.d.old_in && !S.d.bot)) && (M.fields(m).some(has) || (m.always && S.d.main && !QQ)); }); }
  var LK = {
    ch: function (id) { var x = (S.d.main.channels || []).filter(function (c) { return String(c.id) === String(id); })[0]; return x ? '#' + x.name : ''; },
    who: function (id) { var x = (S.d.main.people || []).filter(function (c) { return String(c.uid) === String(id); })[0]; return x ? x.name : ''; },
    role: function (id) { var x = (S.d.main.roles || []).filter(function (c) { return String(c.id) === String(id); })[0]; return x ? x.name : ''; }
  };
  function sumOf(m) { try { return m.sum(S.v, LK); } catch (e) { return ''; } }
  function lookOf(b) { return M.LOOKS.filter(function (x) { return M.same(x.bg.colors, b.bg.colors) && b.bg.type !== 'image' && b.accent === x.accent; })[0]; }
  function presetOf() { return Object.keys(M.PRE).filter(function (id) { var p = M.PRE[id].v, n = 0; return Object.keys(p).every(function (k) { if (!has(k)) return true; n++; return M.same(S.v[k], p[k]); }) && n > 4; })[0] || ''; }
  /* 首頁小卡下面那一行：一眼看懂的目前值，越短越好 */
  function secSum(s) {
    var v = S.v, st = S.d.main && S.d.main.stats || {}, l;
    if (s === 'sign') return v.schedule_open === false ? '現在不收' : v.signup_days_ahead ? (+v.signup_days_ahead ? '開放 ' + v.signup_days_ahead + ' 天' : '只收今天') : '開放中';
    if (s === 'call') return v.reminder_enabled === false ? '不喊' : '提前 ' + (v.reminder_lead_min || 10) + ' 分';
    if (s === 'room') return has('main_car_channel') && !v.main_car_channel ? '還沒選頻道' : '先問再換';
    if (s === 'rate') return +v.min_bonus_pusher ? '門檻 ' + (+v.min_bonus_pusher).toFixed(2) : '沒有門檻';
    if (s === 'attend') return st.attend ? st.attend + ' 筆待確認' : '到班紀錄';
    if (s === 'sheet') return S.d.sheet.err ? '連不上' : S.d.sheet.sheet_id ? (S.d.sheet.last ? S.d.sheet.last + '同步' : '已連接') : '還沒連接';
    if (s === 'runner') return M.NUM[M.runs(v)] + '位';
    if (s === 'seat') { l = presetOf(); return l ? M.PRE[l].name : '自己調的'; }
    if (s === 'lock') return v.schedule_never_lock === true ? '完全不鎖' : +v['rules.lock_before'] ? '開始前 ' + v['rules.lock_before'] + ' 小時' : v.signup_lock_enabled === true ? '每天 ' + (v.signup_lock_trigger_time || '23:00') : v.auto_lock_full ? '坐滿就鎖' : '不自動鎖';
    if (s === 'look') { l = lookOf(S.sty.base); return l ? l.name : '自己搭的'; }
    if (s === 'text') { l = S.d.texts.filter(function (t) { return txOf(t); }).length; return l ? '改了 ' + l + ' 句' : '都用預設的'; }
    if (s === 'perm') { l = S.d.main && S.d.main.admins; return l && l.length ? '管理員 ' + l.length + ' 位' : '誰能改設定'; }
    if (s === 'base') return (+v.cars_enabled || 1) + ' 台車';
    return s === 'log' ? '誰改了什麼' : QQ ? '顏色和頭像' : '顏色和提醒';
  }
  /* 首頁右上角：沒事就「都正常」，有事就說幾件 */
  function issues() {
    var a = []; if (!S.d.online) a.push(['小幫手現在離線。設定可以照改，連上線後就會生效', '']);
    if (S.d.main && (S.d.main.perm || []).length) a.push(['小幫手還缺這些權限：' + S.d.main.perm.join('、') + '。到伺服器設定打開就可以', 'perm']);
    if (S.d.sheet && S.d.sheet.err) a.push(['試算表：' + S.d.sheet.err, 'sheet']); return a;
  }
  function h5(t, extra) { return h('div', { cls: 'h5' }, [h('h2', { text: t }), extra || null]); }
  function none(t, s) { return h('div', { cls: 'none' }, [PG ? h('span', { 'aria-hidden': 'true' }, h('img', { src: PG.pig('pigsleep'), alt: '' })) : h('span', { svg: ART.pudding, 'aria-hidden': 'true' }), h('b', { text: t }), s ? h('p', { text: s }) : null]); }
  function draw() {
    if (!S.d) return;
    var fk = document.activeElement && document.activeElement.getAttribute && document.activeElement.getAttribute('data-fk'), y = window.pageYOffset;
    var keepY = {}; Array.prototype.forEach.call(document.querySelectorAll('[data-sc]'), function (e) { keepY[e.getAttribute('data-sc')] = [e.scrollTop, e.scrollLeft]; });
    S.watch = []; var adm = S.d.role === 'admin'; if (!adm) S.route = 'me';
    var list = secs(), cur = list.filter(function (s) { return s[0] === S.route; })[0], homeN = gname() || (QQ ? '班表佈置' : '小幫手設定');
    if (!cur) S.route = ''; if (S.ask && adm && S.sty) { drawAsk(fk, y); return; } document.body.classList.remove('on-ask');
    var main = h('main', { cls: 'main r-' + (S.route || 'home') });
    main.appendChild(h('header', { cls: 'top' }, [
      cur && adm ? h('button', { cls: 'back', type: 'button', 'aria-label': '回到設定首頁', on: { click: function () { go(''); } } }, ic('back')) : null,
      h('h1', { text: cur ? cur[1] : homeN, 'data-raw': !cur && gname() ? '1' : null }), h('span', { id: 'pill', cls: 'pill', role: 'status' })]));
    if (!cur) issues().forEach(function (x) { main.appendChild(x[1] ? h('button', { cls: 'note', type: 'button', text: x[0], on: { click: function () { go(x[1]); } } }) : h('p', { cls: 'note', text: x[0] })); });
    if (S.draft) main.appendChild(h('div', { cls: 'note' }, ['上次有改到一半、還沒儲存的設定', h('br'), btn('繼續改', function () { useDraft(S.draft); S.draft = null; draw(); }, 'pri'), btn('不要了', function () { S.draft = null; lsSet(draftKey(), ''); draw(); })]));
    (cur ? VIEW[S.route] || modView : home)(main);
    if (DEMO && S.route !== 'seat') main.appendChild(h('p', { cls: 'demo', text: '這是示範，按了不會改到真的設定' }));
    function sb(s) {
      var b = h('button', { type: 'button', 'aria-current': S.route === s[0] ? 'page' : null, on: { click: function () { go(s[0]); } } }, [h('span', { cls: 'pic ' + s[2] }, ic(s[0] || 'home')), h('span', { cls: 'n', text: s[1] }), h('span', { cls: 'dt' })]);
      S.watch.push(function () { b.lastChild.hidden = !s[0] || !secDirty(s[0]); }); return b;
    }
    var side = adm ? h('nav', { cls: 'side', 'aria-label': '設定分類', 'data-sc': 'side' }, [sb(['', '首頁', 'd'])].concat(M.NAV.map(function (g) { return h('div', {}, [h('p', { text: g[0] })].concat(g[1].filter(function (x) { return visible(x[0]); }).map(sb))); }))) : null;
    document.body.classList[S.route === 'seat' ? 'add' : 'remove']('on-seat'); app.innerHTML = ''; app.appendChild(h('div', { cls: 'wrap' + (adm ? '' : ' solo') }, [side, main])); app.removeAttribute('aria-busy');
    S.watch.forEach(function (f) { f(); }); drawBar();
    document.title = (cur && adm ? cur[1] + '｜' : '') + tw('小幫手設定');
    Array.prototype.forEach.call(document.querySelectorAll('[data-sc]'), function (e) { var k = keepY[e.getAttribute('data-sc')]; if (k) { e.scrollTop = k[0]; e.scrollLeft = k[1]; } });
    if (fk) { var f = app.querySelector('[data-fk="' + fk + '"]'); if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } } }
    window.scrollTo(0, y);
  }
  function drawPill() {
    var p = document.getElementById('pill'); if (!p) return;
    var n = count(); p.className = 'pill' + (S.err ? ' bad' : n || S.saving ? ' dirty' : ''); p.textContent = S.saving ? '儲存中…' : S.err ? '沒存好' : n ? '還沒儲存' : '已儲存';
    if (!S.saving && !S.err && !n) { var w = S.route ? 0 : issues().length; if (!S.route) p.textContent = w ? w + ' 件事要看' : '都正常'; if (w) p.className = 'pill dirty'; if (/^(attend|sheet|log)$/.test(S.route)) p.textContent = S.route === 'log' ? '自動記錄' : '馬上生效'; }
  }
  function staleText() {   // 「我的」那一頁沒有存草稿，不能說幫你留著
    var kept = S.d && S.d.role === 'admin' && dirtyV().length + dirtyT().length + (styDirty() ? 1 : 0) > 0; return (kept ? '連結過期了，改的東西先幫你留著' + (meDirty() ? '（「我的」那一頁要重新選一次）' : '') : '連結過期了，這一頁改的要重新選一次') + '。' + HOW; }
  function barH() { document.documentElement.style.setProperty('--barh', (bar.hidden ? 0 : bar.offsetHeight) + 'px'); }   // 固定在底部的東西往上讓多少
  function drawBar() {
    drawPill(); var n = count(); setTimeout(barH, 0); bar.innerHTML = ''; bar.hidden = !n && !S.err && !S.saving; document.body.classList[bar.hidden ? 'remove' : 'add']('has-bar');
    if (bar.hidden) return;
    bar.appendChild(h('div', { cls: 'in2' }, [S.err ? h('p', { cls: 'm bad', role: 'alert', text: S.stale ? staleText() : S.err === '409' ? '剛才有別人改過' : S.err }) : null,
      h('p', { cls: 'm', text: S.saving ? '儲存中…' : n ? n + ' 項還沒儲存' : '' }),
      n ? btn('還原', function () { ask('要還原嗎', '會回到上次儲存的樣子，' + n + ' 項改動都不見', '還原', revert); }, '', { disabled: S.saving }) : null,
      n ? btn(S.saving ? '儲存中…' : '儲存', save, 'pri', { disabled: S.saving, id: 'save' }) : btn('知道了', function () { S.err = ''; drawBar(); })]));
  }

  /* ---------- 首頁、模組 ---------- */
  function home(el) {
    var st = S.d.main && S.d.main.stats || {}, n = function (x) { return x == null ? '—' : x; };
    el.appendChild(h('div', { cls: 'st' }, [h('div', {}, [h('b', { text: n(st.miss) }), h('small', { text: '今天缺幾格' })]), h('div', {}, [h('b', { text: n(st.booked) }), h('small', { text: '已報班' })]),
      QQ ? h('button', { type: 'button', on: { click: function () { S.open.cars = 1; go('base'); } } }, [h('b', { text: +S.v.cars_enabled || 1 }), h('small', { text: '台車' })]) : h('button', { type: 'button', on: { click: function () { go('attend'); } } }, [h('b', { text: n(st.confirm) }), h('small', { text: '等你確認' })])]));
    if (has('qq_bot_style')) verBox(el);
    if (PIG && S.d.bot) el.appendChild(h('button', { cls: 'now', type: 'button', 'data-fk': 'now', on: { click: function () { go('base'); } } }, [h('img', { src: PG.pig('pig'), alt: '' }), h('span', { text: PG.state(S.d.bot), 'data-raw': '1' }), h('em', { text: '換' })]));
    if (asked() === false) el.appendChild(h('button', { cls: 'cta2 ak-go', type: 'button', id: 'askon', text: '圖片還是空白的，回答幾題就畫好', on: { click: function () { S.ask = true; draw(); window.scrollTo(0, 0); } } }));
    M.NAV.forEach(function (g) {
      var L = g[1].filter(function (x) { return visible(x[0]); }); if (!L.length) return;
      el.appendChild(h5(g[0])); el.appendChild(h('div', { cls: 'gd' }, L.map(function (s) {
        return h('button', { cls: 'tile', type: 'button', 'data-sec': s[0], on: { click: function () { go(s[0]); } } }, [h('span', { cls: 'pic ' + s[2] }, ic(s[0])), h('b', { text: s[1] }), h('small', { text: secSum(s[0]) })]);
      })));
    });
  }
  /* QQ 群：原版、豬圈版二選一。跟其他設定一樣，按「儲存」才換 */
  function verBox(el) {
    var now = S.v.qq_bot_style === 'neko' ? 'neko' : 'classic', was = S.d.main.values.qq_bot_style === 'neko' ? 'neko' : 'classic';
    el.appendChild(h5('這個群的機器人')); el.appendChild(h('div', { cls: 'ver', role: 'group', 'aria-label': '機器人版本' }, [['classic', '原版', '照原本的樣子回'], ['neko', '豬圈版', '有圖片、有按鈕']].map(function (x) {
      return h('button', { type: 'button', 'aria-pressed': pressed(now === x[0]), 'data-fk': 'ver' + x[0], on: { click: function () { set('qq_bot_style', x[0], true); } } }, [h('b', { text: x[1] }), h('small', { text: x[2] })]); })));
    el.appendChild(h('p', { cls: 'tail', text: now !== was ? '按下面的「儲存」就換成' + (now === 'neko' ? '豬圈版' : '原版') + '。報過的班都會留著' : now === 'neko' ? '班表和登記過的倍率兩版共用，隨時可以換回來' : '圖片和文字的設定，換成豬圈版之後才看得到' }));
  }
  /* 佈置班表的問答：機器人說有沒有做過；沒有這個欄位（舊版機器人）就回 undefined，整個不出現 */
  function asked() { var l = S.sty && S.d.role === 'admin' && S.d.style.look; return l ? l.done !== false : undefined; }
  function askKey() { return 'helper-ask:' + S.gid + (PIG ? ':pig' : ''); }
  function lookUi() {
    return LOOK || (LOOK = window.HelperLook({ qq: !!PG, pig: PIG, h: h, btn: btn, dlg: dlg, S: S, toast: toast, busy: busy, draw: draw, upload: upload, pickCard: pickCard, asset: asset, fit: fit, empty: '班表佈置',
      base: function () { return S.d.style.base; }, cards: function () { return S.d.cards || []; }, guild: gname, needTitle: function () { return !!QQ && has('qq_bot_title') && !gname(); },
      sketch: function (s, t) { return sketch('schedule', s, t); }, save: function (o) { S.askD = o; if (!DEMO) lsSet(askKey(), o ? JSON.stringify(o) : ''); },
      load: function () { if (DEMO) return S.askD; try { return JSON.parse(lsGet(askKey()) || 'null'); } catch (e) { return null; } },
      zoom: function (s, t) { zoomDlg('schedule', '班表', { s: s, t: t }); }, real: askReal, ask: askAi,
      apply: function (s, t) {   // 群名先存，再存外觀；其中一步沒成就停在這裡，可以再按一次
        var p = t == null || t === (S.d.main.values.qq_bot_title || '') ? Promise.resolve() : api({ action: 'set', key: 'qq_bot_title', value: t }).then(function () { S.d.main.values.qq_bot_title = t; S.v.qq_bot_title = t; });
        return p.then(function () { return api({ action: 'look_apply', data: s }); }).then(function (r) { S.d.style = r.style; if (S.d.style.look) S.d.style.look.done = true; S.sty = { base: cp(r.style.base), per: cp(r.style.per || {}) }; S.me = cp(meOf()); S.log = null; keepDraft(); });
      },
      leave: function (ok) { S.ask = false; S.kind = ''; if (ok) { S.route = 'look'; history.replaceState(null, '', location.pathname + QS + '#/look'); } draw(); window.scrollTo(0, 0); if (ok) toast(QQ && S.d.main.values.qq_bot_style !== 'neko' ? '畫好了。換成豬圈版之後，群裡就會用這個樣子' : '套用好了，下一張班表就會用這個樣子'); }
    }));
  }
  /* 真的圖：把還沒存的樣子送去畫一張，不會存 */
  function askReal(s, t) {
    if (DEMO || S.noReal) return null; var b = cp(s); if (t && t !== gname()) b.title = (t + '班表').slice(-24);
    return api({ action: 'preview', kind: 'schedule', draft: { base: b, per: {} } }).then(function (r) { if (!/^data:image\/(png|webp|jpeg|gif);base64,/.test(r.preview || '')) throw {}; return r.preview; });
  }
  /* 關鍵字認不出來的句子才問 Claude；回來的只有選項代號（helper-look.js 會再檢查一次） */
  function askAi(step, text, now) {
    if (DEMO) return Promise.resolve({ set: null });
    var hd = { 'Content-Type': 'application/json' }, ctl = null, t; if (token) hd['X-Car-Link'] = token; try { ctl = new AbortController(); } catch (e) {}
    var o = { method: 'POST', credentials: token ? 'omit' : 'include', headers: hd, body: JSON.stringify({ gid: S.gid, car: 1, skin: PIG ? 'pig' : undefined, look: { step: step, text: text, now: now } }) }; if (ctl) o.signal = ctl.signal;
    return new Promise(function (ok) {
      var RETRY = { retry: true, off: true, msg: '這次沒連上，直接點下面的選項也可以喔。' }; t = setTimeout(function () { if (ctl) ctl.abort(); ok(RETRY); }, 30000);
      fetch(API + '/nekoai', o).then(function (r) { return r.text().then(function (x) {
        if (!r.ok) { ok(r.status === 429 || r.status >= 500 ? RETRY : { off: true }); return; }
        var m = /event: ?look\r?\ndata: ?(.*)/.exec(x), e = /event: ?error\r?\ndata: ?(.*)/.exec(x), j = JSON.parse((m || e || ['', 'null'])[1]);
        ok(m ? j : /^(cap_|ai_off)/.test(j && j.error || '') ? { off: true } : RETRY);
      }); })['catch'](function () { ok(RETRY); }).then(function () { clearTimeout(t); });
    });
  }
  function drawAsk(fk, y) {
    var w = h('main', { cls: 'ak' }); document.body.classList.remove('on-seat'); document.body.classList.add('on-ask'); lookUi().view(w);
    if (DEMO) w.appendChild(h('p', { cls: 'demo', text: '這是示範，按了不會改到真的設定' }));
    app.innerHTML = ''; app.appendChild(w); app.removeAttribute('aria-busy'); S.watch.forEach(function (f) { f(); }); drawBar(); document.title = QQ ? '班表布置' : '班表佈置';
    if (fk) { var f = app.querySelector('[data-fk="' + fk + '"]'); if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } } } window.scrollTo(0, y);
  }
  function modView(el) {
    var L = mods(S.route), done = {};
    if (S.route === 'seat') { presets(el); var pm = M.find('prio'); if (has('rules.priority')) { done.prio = 1; el.appendChild(h5(pm.name)); el.appendChild(h('section', { cls: 'bx', id: 'm-prio' }, orderBox(pm.f[0], S.v['rules.priority'] || [], 'f-prio'))); } }
    if (S.route === 'runner' && has('rules.runners')) { done.crew = 1; el.appendChild(crewBox()); }
    if (S.route === 'perm') permBox(el);
    if (S.route === 'base' && S.d.bot && !QQ) el.appendChild(ownBox());
    (M.GROUPS[S.route] || []).concat([['其他', null]]).forEach(function (g) {
      var a = L.filter(function (m) { return !done[m.id] && (!g[1] || g[1].indexOf(m.id) >= 0); }); if (g[1]) a.sort(function (x, y) { return g[1].indexOf(x.id) - g[1].indexOf(y.id); });
      a.forEach(function (m) { done[m.id] = 1; }); if (!a.length) return;
      el.appendChild(h5(g[0])); el.appendChild(h('section', { cls: 'bx' }, a.map(modCard)));
    });
    if (S.route === 'room' && has('room_anim')) el.appendChild(h('button', { cls: 'lnk', type: 'button', text: PIG ? '換圖上的字' : '換動畫的角色', on: { click: function () { S.open.anim = 1; S.kind = 'room'; go('look'); } } }));
    if (S.route === 'call' && !QQ) { el.appendChild(h5('看看樣子')); el.appendChild(picBox('callout')); el.appendChild(h('button', { cls: 'cta2', type: 'button', text: '發一則試試', on: { click: function (e) { busy(e.target, api({ action: 'test', what: 'remind' }).then(function () { toast('發好了，去喊班頻道看看。不會標記任何人'); })); } } })); }
    if (S.route !== 'perm') el.appendChild(h('button', { cls: 'lnk', type: 'button', text: '這一頁恢復預設', on: { click: function () {
      ask('這一頁要恢復預設嗎', QQ ? '名單會留著。按「儲存」才會真的改' : '頻道、身分組和名單會留著。按「儲存」才會真的改', '恢復預設', function () { var D = S.d.main.defaults || M.DEF; mods(S.route).forEach(function (m) { M.fields(m).forEach(function (k) { if (k in D && has(k) && !isPick(k)) S.v[k] = cp(D[k]); }); }); touched(true); });
    } } }));
    if (S.route === 'seat' && !QQ) el.appendChild(h('div', { cls: 'ctaw' }, h('button', { cls: 'cta', id: 'dry', type: 'button', text: '試排看看', title: '用現在畫面上的設定排一次，先看結果，不會動到班表', on: { click: dry } })));
  }
  /* 由誰負責（API 有給 bot 的伺服器）：按了馬上生效，換完整份重讀，畫面跟著換成那一隻的 */
  function ownBox() {
    return window.HelperPig.box({ h: h, bot: S.d.bot, api: api, ask: ask, toast: toast, busy: busy, dirty: count, done: function (r, name) {
      if (r.bot) S.d.bot = r.bot; return api().then(function (d) { adopt(d); S.route = 'base'; S.kind = ''; S.log = null; S.real = {}; S.noReal = false; S.askD = null; AT.reset(); draw(); toast('現在改由「' + name + '」負責'); });
    } });
  }
  /* 固定跑者：兩個座位，按一下換人 */
  function crewBox() {
    var a = (S.v['rules.runners'] || []).slice(), n = M.runs(S.v), F = document.createDocumentFragment(), box = h('div', { cls: 'crew' });
    for (var i = 0; i < n; i++) (function (i) {
      var u = a[i], nm = u ? LK.who(u) || '找不到了' : '選人', c = PIC.RUN[i] || PIC.PAL[i];
      box.appendChild(h('button', { type: 'button', 'data-fk': 'crew' + i, 'aria-label': 'P' + (i + 1) + ' 跑者：' + nm + '，按一下換人', on: { click: function () { pickRunner(i); } } }, [h('small', { text: 'P' + (i + 1) + ' 跑者' }),
        h('span', { cls: 'crewc' + (u ? ' flat' : ' no'), style: u ? 'background-color:' + c : '' }, h('b', { text: nm }))]));
    })(i);
    F.appendChild(h5('固定是哪' + M.NUM[n] + '位')); F.appendChild(box); F.appendChild(h('p', { cls: 'tail', text: n > 1 ? '開班時自動排上。P1 取消會由下一位接手；都不在才算沒車' : '開班時自動排上' })); return F;
  }
  function pickRunner(i) {
    var a = (S.v['rules.runners'] || []).slice(), P = S.d.main.people || [], close;
    function done(u) { close(); if (u) { var j = a.indexOf(u); if (j >= 0 && j !== i) a[j] = a[i] || ''; a[i] = u; } else a.splice(i, 1); set('rules.runners', a.filter(Boolean), true); }
    close = dlg('P' + (i + 1) + ' 跑者', [P.length ? h('div', { cls: 'seg' }, P.map(function (p) { return h('button', { type: 'button', 'aria-pressed': pressed(a[i] === p.uid), text: p.name, on: { click: function () { done(p.uid); } } }); })) : h('p', { text: '還沒有成員登記過' }), a[i] ? h('button', { cls: 'lnk', type: 'button', text: '先不固定', on: { click: function () { done(''); } } }) : null]);
  }
  function permBox(el) {
    var A = S.d.main && S.d.main.admins || [], P = S.d.main && S.d.main.perm || [];
    el.appendChild(h5('誰能改設定')); el.appendChild(h('section', { cls: 'bx' }, A.map(function (x, i) { return h('div', { cls: 'fd' }, [h('span', { cls: 'av', style: 'background:' + (x.color || PAL[i % PAL.length]), text: String(x.name || '').charAt(0) }), h('div', { cls: 'lb' }, [x.name, x.owner ? h('small', { text: QQ ? '群主' : '伺服器擁有者' }) : null]), h('em', { text: '管理員' })]); })
      .concat([h('p', { cls: 'tail in3', text: QQ ? '跟群裡用管理員指令的是同一批人。每個人的連結只認自己，轉給別人也一樣' : 'Discord 裡有「管理伺服器」權限的人都可以改。要加人或拿掉，到伺服器設定調整' })])));
    if (QQ) { el.appendChild(h5('大家看得到什麼')); el.appendChild(h('section', { cls: 'bx' }, [['管理員', '全部的設定、排班'], ['成員', '只有自己的顏色和頭像']].map(function (x) { return h('div', { cls: 'fd' }, h('div', { cls: 'lb' }, [x[0], h('small', { text: x[1] })])); }))); return; }
    el.appendChild(h5('大家看得到什麼')); el.appendChild(h('section', { cls: 'bx' }, [['管理員', '全部的設定、排班、出勤'], ['排班身分', '可以排班，不能改設定'], ['成員', '只有自己的班、顏色、提醒和出勤']].map(function (x) { return h('div', { cls: 'fd' }, h('div', { cls: 'lb' }, [x[0], h('small', { text: x[1] })])); })));
    el.appendChild(h5('小幫手自己的權限')); el.appendChild(h('section', { cls: 'bx' }, h('div', { cls: 'fd' }, [h('div', { cls: 'lb' }, P.length ? ['還缺：' + P.join('、'), h('small', { text: '到伺服器設定的身分組裡打開' })] : '需要的都開好了'), h('span', { cls: 'at-tag ' + (P.length ? 'y' : 'g'), text: P.length ? '要處理' : '正常' })])));
  }
  function isPick(k) { return /^qq_bot_|channel|role|rules\.(blocked|fixed|host_pick|car_min)|^enabled$|^cars_enabled$/.test(k); }
  function presets(el) {
    var is = presetOf(), box = h('div', { cls: 'sg', role: 'group', 'aria-label': '現成的設定' });
    if (!Object.keys(M.PRE).length) return;
    Object.keys(M.PRE).forEach(function (id) {
      var p = M.PRE[id];
      box.appendChild(h('button', { type: 'button', 'aria-pressed': pressed(is === id), 'data-fk': 'pre-' + id, title: p.say, text: p.name, on: { click: function () { for (var k in p.v) if (has(k)) S.v[k] = cp(p.v[k]); touched(true); toast(p.name + '：' + p.say + '。報班和鎖班也一起換了'); } } }));
    });
    el.appendChild(box); if (!is) el.appendChild(h('p', { cls: 'tail', style: 'text-align:center;margin:8px 0 0', text: '現在是自己調的' }));
  }
  function sw(on, label, fn, fk) { return h('button', { cls: 'sw', type: 'button', role: 'switch', 'aria-checked': pressed(on), 'aria-label': label, 'data-fk': fk, on: { click: function () { fn(!on); } } }, h('i')); }
  function say(x) { return typeof x === 'function' ? x(S.v) : x; }
  function modCard(m) {
    var fs = m.f.filter(function (x) { return has(x.k) && M.shown(x.k, S.v); }), more = fs.length || (m.mode ? 1 : 0), open = !!S.open[m.id] && more, val = h('em'), warn = h('div'), sub = h('span', { cls: 'say' }), tog = m.sw && has(m.sw), on = function () { return m.on ? m.on(S.v) : S.v[m.sw] === true; };
    if (m.on && on()) S.was[m.id] = { by: M.lockBy(S.v)[0], h: +S.v['rules.lock_before'] || 0 };
    var head = [h('b', {}, [m.name, tog && more ? h('span', { cls: 'i arr' + (open ? ' on' : ''), svg: I.down, 'aria-hidden': 'true' }) : null]), sub];
    if (more && !tog) head = [h('span', { cls: 'a' }, head), val];
    var card = h('div', { cls: 'mod', id: 'm-' + m.id }, [
      h('div', { cls: 'mh' }, [
        more ? h('button', { cls: 'mo' + (tog ? '' : ' v'), type: 'button', 'aria-expanded': pressed(open), 'data-fk': 'o-' + m.id, on: { click: function () { S.open[m.id] = !open; draw(); } } }, head) : h('div', { cls: 'mo' }, head),
        tog ? sw(on(), m.name, function (v) { if (m.flip) { m.flip(S.v, v, S.was[m.id]); touched(true); } else set(m.sw, v, true); }, 's-' + m.id) : m.sw && !more ? h('em', { text: m.always || '' }) : null]),
      warn, open ? h('div', { cls: 'mb' }, [m.mode ? modeRow(m) : null].concat(fs.map(field))) : null]);
    S.watch.push(function () {
      var c = M.conflicts(S.v).filter(function (x) { return x.m === m.id; }), b = c.some(function (x) { return x.bad; });
      val.textContent = sumOf(m); sub.textContent = tog && more && on() && sumOf(m) !== m.name ? sumOf(m) : say(m.say); sub.hidden = !sub.textContent; card.className = 'mod' + (open ? ' open' : '') + (b ? ' err' : c.length ? ' warned' : ''); warn.innerHTML = '';
      c.forEach(function (x) { warn.appendChild(h('p', { cls: 'warnl' + (x.bad ? ' bad' : ''), text: x.t })); });
    });
    return card;
  }
  function modeRow(m) {
    var g = m.mode, now = g.get(S.v), e = seg(g.o.filter(function (q) { return q[0] !== 'before' || has('rules.lock_before'); }), '', function (n) { g.set(S.v, n, S.was[m.id]); touched(true); }, 'md-' + m.id, g.l);
    Array.prototype.forEach.call(e.children, function (b, i) { var o = g.o.filter(function (q) { return q[0] !== 'before' || has('rules.lock_before'); })[i]; b.setAttribute('aria-pressed', pressed(now.indexOf(o[0]) >= 0)); });
    return h('div', { cls: 'fd wide' }, [h('div', { cls: 'lb', text: g.l }), h('div', { cls: 'ct' }, e)]);
  }
  function field(x) {
    var id = 'f-' + x.k.replace(/\W/g, '_'), v = S.v[x.k], ct, wide = false, lab = [say(x.l), x.h ? h('small', { text: x.h }) : null];
    if (x.t === 'bool') ct = sw(v === true, say(x.l), function (n) { set(x.k, n, true); }, id);
    else if (x.t === 'num') ct = numBox(x, v, id, function (n) { set(x.k, n); });
    else if (x.t === 'pick') { wide = x.o.length > 3 || x.o.map(function (o) { return o[1]; }).join('').length > 14; ct = seg(x.o, v, function (n) { set(x.k, n, true); }, id, x.l); }
    else if (x.t === 'sel') { ct = h('select', { cls: 'in', 'aria-label': x.l, 'data-fk': id, on: { change: function () { set(x.k, this.value); } } }, x.o.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); ct.value = v == null ? '' : String(v); if (ct.selectedIndex < 0) { ct.appendChild(h('option', { value: v, text: String(v) })); ct.value = String(v); } }
    else if (x.t === 'time') ct = h('input', { cls: 'in', type: 'time', 'aria-label': x.l, value: v || '', 'data-fk': id, on: { change: function () { if (this.value) set(x.k, this.value); } } });
    else if (x.t === 'text') ct = h('input', { cls: 'in', type: 'text', maxlength: x.max || 40, 'aria-label': x.l, value: v == null ? '' : v, 'data-fk': id, on: { input: function () { set(x.k, this.value); } } });
    else if (x.t === 'ch' || x.t === 'role') {
      var L = (x.t === 'ch' ? S.d.main.channels : S.d.main.roles) || [], known = !v || L.some(function (c) { return String(c.id) === String(v); });
      ct = h('select', { cls: 'in', 'aria-label': x.l, 'data-fk': id, on: { change: function () { set(x.k, this.value || null); } } }, [h('option', { value: '', text: '還沒選' })].concat(known ? [] : [h('option', { value: v, text: '找不到了，請重選' })], L.map(function (c) { return h('option', { value: c.id, text: (x.t === 'ch' ? '#' : '') + c.name }); })));
      ct.value = v ? String(v) : ''; wide = true;
    } else if (x.t === 'chs' || x.t === 'roles' || x.t === 'people') {
      wide = true; var P = (x.t === 'chs' ? S.d.main.channels : x.t === 'roles' ? S.d.main.roles : S.d.main.people) || [], dict = v && !Array.isArray(v) && typeof v === 'object', arr = (dict ? Object.keys(v) : v || []).map(String);
      ct = h('div', { cls: 'seg', role: 'group', 'aria-label': x.l }, P.map(function (c) {
        var cid = String(c.id || c.uid), is = arr.indexOf(cid) >= 0;
        return h('button', { type: 'button', 'aria-pressed': pressed(is), 'data-fk': id + cid, text: (x.t === 'chs' ? '#' : '') + c.name, on: { click: function () { var o; if (dict) { o = cp(v); if (is) delete o[cid]; else o[cid] = { why: '', until: '' }; } else o = is ? arr.filter(function (q) { return q !== cid; }) : arr.concat([cid]); set(x.k, o, true); } } });
      })); if (!P.length) ct = h('p', { cls: 'tail', text: '還沒有可以選的' });
    } else if (x.t === 'week') {
      wide = true; var W = v || []; ct = h('div', { cls: 'seg', role: 'group', 'aria-label': x.l }, [0, 1, 2, 3, 4, 5, 6].map(function (d) { var is = W.indexOf(d) >= 0; return h('button', { type: 'button', 'aria-pressed': pressed(is), 'aria-label': '星期' + '一二三四五六日'.charAt(d), 'data-fk': id + d, text: '一二三四五六日'.charAt(d), on: { click: function () { set(x.k, (is ? W.filter(function (q) { return q !== d; }) : W.concat([d])).sort(), true); } } }); }));
    } else if (x.t === 'order') { wide = true; ct = orderBox(x, v || [], id); }
    else if (x.t === 'map') {
      wide = true; var mp = v || {}, ks = Object.keys(mp); (S.d.main.car_types || []).forEach(function (q) { if (ks.indexOf(q) < 0) ks.push(q); });
      ct = h('div', {}, ks.map(function (q, i) { return h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: q }), numBox({ l: q, u: '', min: x.min, max: x.max, step: x.step, z: '一般門檻' }, mp[q] || 0, id + i, function (n) { var o = cp(S.v[x.k] || {}); o[q] = n; set(x.k, o); })]); }));
      if (!ks.length) ct = h('p', { cls: 'tail', text: '還沒有車種' });
    }
    return h('div', { cls: 'fd' + (wide ? ' wide' : '') }, [h('div', { cls: 'lb' }, lab), h('div', { cls: 'ct' }, ct)]);
  }
  function seg(o, v, fn, id, label) { return h('div', { cls: 'seg', role: 'group', 'aria-label': label }, o.map(function (q, i) { return h('button', { type: 'button', 'aria-pressed': pressed(String(q[0]) === String(v)), 'data-fk': id + i, text: q[1], on: { click: function () { fn(q[0]); } } }); })); }
  function sg(o, v, fn, id, label) { var e = seg(o, v, fn, id, label); e.className = 'sg'; return e; }
  function numBox(x, v, id, fn) {
    var dec = (String(x.step).split('.')[1] || '').length, z = h('em');
    var inp = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': x.l + (x.u ? '（' + x.u + '）' : ''), value: v == null ? 0 : v, 'data-fk': id, on: {
      input: function () { var q = parseFloat(this.value); if (isFinite(q)) put(q, true); }, blur: function () { inp.value = cur; } } });
    var cur = +v || 0;
    function put(q, typing) { q = Math.max(x.min, Math.min(x.max, q)); q = +q.toFixed(Math.max(dec, 2)); cur = q; if (!typing) inp.value = q; zz(); fn(q); }
    function zz() { var q = cur === 0 && x.z; z.textContent = q ? x.z : x.u || ''; z.className = q ? 'z' : ''; }
    function b(t, d, l) { return h('button', { type: 'button', text: t, 'aria-label': x.l + l, on: { click: function () { put(cur + d * x.step * (x.step <= 0.01 ? 5 : 1)); } } }); }
    zz(); return h('div', { cls: 'numw' }, [h('div', { cls: 'num' }, [b('−', -1, '減少'), inp, b('＋', 1, '增加')]), z]);
  }
  /* 可拖曳的順序：把手用指標事件拖；鍵盤在把手上按上下鍵；舊 iPad 沒有指標事件時按把手往上一格 */
  function orderBox(x, arr, id) {
    var all = arr.concat(Object.keys(x.o).filter(function (k) { return arr.indexOf(k) < 0; })), ul = h('ol', { cls: 'ord' });
    function mv(i, j) { var a = arr.slice(), q = a.splice(i, 1)[0]; a.splice(j, 0, q); set(x.k, a, true); }
    var cutN = 5, more = !S.open.prio && all.slice(cutN).every(function (k) { return arr.indexOf(k) < 0; }) && all.length > cutN;
    all.forEach(function (k, i) {
      if (more && i >= cutN) return;
      var on = arr.indexOf(k) >= 0, g = h('button', { cls: 'g', type: 'button', disabled: !on, svg: I.grip, 'data-fk': id + k + 'g', 'aria-label': x.o[k] + '，第 ' + (i + 1) + ' 順位，按上下鍵換順序', on: { keydown: function (e) {
        var j = e.key === 'ArrowUp' || e.key === 'Up' ? i - 1 : e.key === 'ArrowDown' || e.key === 'Down' ? i + 1 : -1; if (j < 0 || j >= arr.length) return; e.preventDefault(); mv(i, j); } } });
      if (on && !window.PointerEvent) g.addEventListener('click', function () { if (i) mv(i, i - 1); });
      var li = h('li', { cls: on ? '' : 'off' }, [h('span', { cls: 'no', text: i + 1 }), h('span', { cls: 'nm', text: x.o[k] }),
        sw(on, x.o[k], function (n) { set(x.k, n ? arr.concat([k]) : arr.filter(function (q) { return q !== k; }), true); }, id + k), g]);
      if (on && window.PointerEvent) g.addEventListener('pointerdown', function (e) {
        e.preventDefault(); var y0 = e.clientY, hgt = li.offsetHeight, to = i; li.classList.add('drag');
        try { g.setPointerCapture(e.pointerId); } catch (er) {}
        function move(ev) { var dy = ev.clientY - y0; to = Math.max(0, Math.min(arr.length - 1, i + Math.round(dy / hgt))); li.style.transform = 'translateY(' + dy + 'px)'; Array.prototype.forEach.call(ul.children, function (c, n) { if (c !== li && n < arr.length) c.style.transform = n > i && n <= to ? 'translateY(-' + hgt + 'px)' : n < i && n >= to ? 'translateY(' + hgt + 'px)' : ''; }); }
        function end(ev) { g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end); if (ev.type === 'pointerup' && to !== i) mv(i, to); else draw(); }
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
      });
      ul.appendChild(li);
    });
    if (more) ul.appendChild(h('li', { cls: 'mr' }, h('button', { cls: 'lnk', type: 'button', text: '還有 ' + (all.length - cutN) + ' 條可以用', on: { click: function () { S.open.prio = 1; draw(); } } })));
    return ul;
  }
  function busy(b, p) { var t = b.textContent; b.disabled = true; b.textContent = '等一下…'; return p.then(function (r) { b.disabled = false; b.textContent = t; return r; }, function (e) { b.disabled = false; b.textContent = t; toast(errText(e), '知道了', function () {}); if (S.stale) { S.err = errText(e); drawBar(); } }); }

  /* ---------- 對話框 ---------- */
  function dlg(title, kids, foot, onClose, cls) {
    var last = document.activeElement, box, bg;
    function close() { document.removeEventListener('keydown', key, true); if (bg.parentNode) bg.parentNode.removeChild(bg); document.body.style.overflow = ''; if (onClose) onClose(); if (last && last.focus && document.contains(last)) last.focus(); }
    function key(e) {
      if (e.key === 'Escape' || e.key === 'Esc') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return; var f = box.querySelectorAll('button:not([disabled]),input,select,textarea,[tabindex="0"]'); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
    box = h('div', { cls: cls || '', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [h('button', { cls: 'x', type: 'button', 'aria-label': '關閉', on: { click: close } }, ic('x')), h('h2', { text: title })].concat(kids, foot ? [h('div', { cls: 'ft' }, foot(close))] : []));
    bg = h('div', { cls: 'dlg', on: { click: function (e) { if (e.target === bg) close(); } } }, box);
    document.body.appendChild(bg); document.body.style.overflow = 'hidden'; document.addEventListener('keydown', key, true); box.querySelector('.x').focus();
    return close;
  }
  function ask(title, say, yes, fn) { dlg(title, [h('p', { text: say })], function (c) { return [btn('先不要', c), btn(yes, function () { c(); fn(); }, 'pri')]; }); }

  /* ---------- 試排 ---------- */
  function dry(e) {
    var bad = M.conflicts(S.v).filter(function (c) { return c.bad; })[0]; if (bad) { toast(bad.t); return; }
    busy(e.target, api({ action: 'dry', values: cp(S.v) }).then(function (r) {
      var kids = [h('p', { cls: 'tail', text: (r.moved ? '跟現在的班表比，有 ' + r.moved + ' 個位子不同' : '跟現在的班表一樣') + '。' + (r.notes || []).join('。') })];
      (r.rows || []).forEach(function (w) {
        kids.push(h('div', { cls: 'dr' }, [h('p', { cls: 'h', text: w.date + '　' + w.hour })].concat((w.seats || []).map(function (s) { return h('p', { cls: s[3] !== undefined ? 'ch' : '' }, [h('i', { text: s[0] }), s[1] || '空著', h('em', { text: (s[3] !== undefined ? '原本是' + (s[3] || '空的') + '，' : '') + (s[2] || '') })]); }), (w.wait || []).length ? [h('p', {}, [h('i', { text: '候補' }), w.wait.join('、')])] : [])));
      });
      dlg('試排結果', kids, function (c) {
        return [btn('先不要', c), btn('照這樣排', function (ev) {
          busy(ev.target, api({ action: 'dry_apply', token: r.token }).then(function (q) {
            c(); if (q.values) { var keep = {}; dirtyV().forEach(function (k) { if (!M.same(S.v[k], q.values[k])) keep[k] = S.v[k]; }); for (var k in q.values) if (has(k)) { S.d.main.values[k] = q.values[k]; S.v[k] = cp(k in keep ? keep[k] : q.values[k]); } }
            S.log = null; draw(); toast('排好了', q.undo ? '復原' : '', function () { undo(q.undo); });
          }));
        }, 'pri')];
      });
    }));
  }
  function undo(id) { return api({ action: 'undo', id: id }).then(function () { return api().then(function (d) { var r = S.route; adopt(d); S.route = r; S.log = null; draw(); toast('復原好了'); }); })['catch'](function (e) { toast(errText(e)); }); }

  /* ---------- 句子 ---------- */
  var CAT = { A: '報班', B: '取消', C: '喊班', D: '房號', E: '倍率', F: '查班表', G: '排班管理', H: '試算表', R: '沒成功的原因', Y: '第一次設定', Z: '其他' };
  function fill(s) { var P = S.d.sample || {}; return String(s || '').replace(/\{([^{}\n]+)\}/g, function (a, k) { return P[k] !== undefined ? P[k] : a; }); }
  function now(t) { var c = txOf(t) || {}, d = t['default'], L = c.labels || {}; return { title: c.title != null ? c.title : d.title, body: c.body != null ? c.body : d.body, labels: d.buttons.reduce(function (o, b) { o[b.id] = L[b.id] != null ? L[b.id] : b.label; return o; }, {}) }; }
  /* 一次只打開一個分類，不把一百多句全攤開；找字時直接列出找到的 */
  function textView(el) {
    var body = h('div'), T = S.d.texts;
    el.appendChild(h('div', { cls: 'find' }, h('input', { cls: 'in', type: 'search', placeholder: '找句子，像「候補」', 'aria-label': '找句子', value: S.tq, 'data-fk': 'tq', on: { input: function () { S.tq = this.value; fillList(); } } })));
    function isCh(t) { return !!txOf(t) || (S.tc === '*' && S.topen === t.key); }   // 正在改的那句先留在原地
    function fillList() {
      body.innerHTML = ''; var q = S.tq.trim().toLowerCase(), L;
      if (q) { L = T.filter(function (t) { var x = now(t); return t.key === S.topen || (t.key + ' ' + t.when + ' ' + x.title + ' ' + x.body).toLowerCase().indexOf(q) >= 0; }); body.appendChild(L.length ? h('div', { cls: 'tl' }, L.map(textItem)) : h('p', { cls: 'tail', text: '找不到，換個字試試' })); return; }
      body.appendChild(h('div', { cls: 'bx' }, [['*', '改過的', T.filter(isCh)]].concat(QQ ? QQ.CATS.map(function (c) { return [c, c, T.filter(function (t) { return QQ.catOf(t.key) === c; })]; }) : Object.keys(CAT).map(function (c) { return [c, CAT[c], T.filter(function (t) { return t.key.charAt(0) === c; })]; })).filter(function (g) { return g[2].length; }).map(function (g) {
        var on = S.tc === g[0]; return h('div', { cls: 'mod' + (on ? ' open' : ''), id: 'tc-' + (g[0] === '*' ? 'mine' : g[0]) }, [h('div', { cls: 'mh' }, h('button', { cls: 'mo v', type: 'button', 'aria-expanded': pressed(on), 'data-fk': 'c' + g[0], on: { click: function () { S.tc = on ? '' : g[0]; S.topen = ''; draw(); } } }, [h('span', { cls: 'a' }, h('b', { text: g[1] })), h('em', { text: g[2].length + ' 句' }), h('span', { cls: 'i arr' + (on ? ' on' : ''), svg: I.down, 'aria-hidden': 'true' })])), on ? h('div', { cls: 'tg' }, g[2].map(textItem)) : null]);
      })));
    }
    fillList(); el.appendChild(body);
    el.appendChild(h('button', { cls: 'lnk', type: 'button', text: '全部恢復預設', on: { click: function () { ask('所有句子都要恢復預設嗎', '按「儲存」才會真的改', '恢復預設', function () { S.d.texts.forEach(function (t) { S.tx[t.key] = null; }); touched(true); }); } } }));
  }
  function textItem(t) {
    var open = S.topen === t.key, tt = h('b'), tg = h('span', { cls: 'tag' });
    var box = h('div', { cls: 'ti', id: 't-' + t.key }, h('button', { type: 'button', 'aria-expanded': pressed(open), 'data-fk': 't' + t.key, on: { click: function () { S.topen = open ? '' : t.key; draw(); } } }, [h('span', { cls: 'a' }, [tt, h('span', { text: t.when })]), tg, h('span', { cls: 'i arr' + (open ? ' on' : ''), svg: I.down, 'aria-hidden': 'true' })]));
    function up() { var c = txOf(t); tt.textContent = now(t).title || '（沒有標題）'; tg.hidden = !c; tg.textContent = '改過'; }
    up(); if (!open) return box;
    var x = now(t), er = h('div', { role: 'alert' }), pv = h('div', { cls: 'msg', 'data-raw': '1' }), last = null, d = t['default'];
    function change() {
      var o = { title: x.title, body: x.body, labels: {} }; d.buttons.forEach(function (b) { if (x.labels[b.id] !== b.label) o.labels[b.id] = x.labels[b.id]; });
      S.tx[t.key] = o.title === d.title && o.body === d.body && !Object.keys(o.labels).length ? null : o; S.err = ''; show(); up(); touched();
    }
    function show() {
      er.innerHTML = ''; M.checkText(x, t.vars, t.required).forEach(function (m) { er.appendChild(h('p', { cls: 'warnl bad', text: m })); });
      pv.innerHTML = ''; pv.appendChild(h('b', { text: fill(x.title) })); pv.appendChild(h('p', { text: fill(x.body) }));
      if (d.buttons.length) pv.appendChild(h('div', { cls: 'bs' }, d.buttons.map(function (b) { return h('span', { cls: b.style, text: x.labels[b.id] }); })));
    }
    function inp(tag, k, l, n) { var e = h(tag, { cls: 'in', 'aria-label': l, 'data-fk': 'x' + t.key + k, maxlength: n, value: x[k], on: { input: function () { x[k] = this.value; change(); }, focus: function () { last = [this, k]; } } }); return e; }
    var ti = inp('input', 'title', '標題', 120), bo = inp('textarea', 'body', '內文', 1000); last = [bo, 'body'];
    var kids = [h('label', { text: '標題' }), ti, h('label', { text: '內文' }), bo];
    if (t.vars.length) kids.push(h('div', { cls: 'vars', role: 'group', 'aria-label': '插入會自動換掉的字' }, t.vars.map(function (v) {
      return h('button', { type: 'button', text: '{' + v + '}', title: '例如 ' + ((S.d.sample || {})[v] || ''), on: { click: function () { var e = last[0], k = last[1], a = e.selectionStart == null ? e.value.length : e.selectionStart, b = e.selectionEnd == null ? a : e.selectionEnd, s = '{' + v + '}'; e.value = e.value.slice(0, a) + s + e.value.slice(b); x[k] = e.value; change(); e.focus(); try { e.setSelectionRange(a + s.length, a + s.length); } catch (er2) {} } } });
    })));
    if (d.buttons.length) { kids.push(h('label', { text: '按鈕' })); kids.push(h('div', { cls: 'row' }, d.buttons.map(function (b) { return h('input', { cls: 'in', style: 'width:150px', maxlength: 80, 'aria-label': '按鈕「' + b.label + '」', value: x.labels[b.id], 'data-fk': 'b' + t.key + b.id, on: { input: function () { x.labels[b.id] = this.value; change(); } } }); }))); }
    kids.push(er, h('label', { text: '大家看到的樣子（' + t.who + '）' }), pv);
    kids.push(h('button', { cls: 'lnk', type: 'button', text: '這句恢復預設', on: { click: function () { S.tx[t.key] = null; touched(true); } } }));
    show(); box.appendChild(h('div', { cls: 'te' }, kids)); return box;
  }

  /* ---------- 圖片 ---------- */
  function mix(o, d) { for (var k in d || {}) { if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k]) && o[k] && typeof o[k] === 'object') mix(o[k], d[k]); else o[k] = cp(d[k]); } return o; }
  function eff(k) { return mix(cp(S.sty.base), k ? S.sty.per[k] : null); }
  function put(f, v, soft) {   // S.kind 空＝套用全部；整欄一起存（背景的類型和顏色不能拆開混用）
    if (S.kind) { S.sty.per[S.kind] = S.sty.per[S.kind] || {}; S.sty.per[S.kind][f] = v; } else { S.sty.base[f] = v; }
    S.err = ''; touched(!soft);
  }
  function asset(id) { var a = id && S.d.style.assets && S.d.style.assets[id]; return id ? S.local[id] || (a && (a.preview || a.thumb)) || '' : ''; }
  /* 畫好的示意縮到容器寬；接得到機器人時換成真圖 */
  function fit(pv, node) {
    var w = pv.clientWidth || 340, k = w / PIC.width(node), box = h('div', { cls: 'pcw' }, node); pv.innerHTML = ''; pv.appendChild(box);
    node.style.transform = node.style.webkitTransform = 'scale(' + k + ')'; box.style.height = Math.floor(node.offsetHeight * k) + 'px';
    Array.prototype.forEach.call(node.querySelectorAll('img'), function (m) { m.addEventListener('error', function () { m.style.visibility = 'hidden'; }); });
  }
  function sketch(kind, s, t) { return PIC.draw(kind, s, { asset: asset, card: cardOf, names: NAMES, two: !S.v || M.two(S.v), guild: t == null ? gname() : t, qq: !!QQ, pig: PIG }); }
  /* 相框現在輪到哪張：第一張是設定裡的那張，之後照洗好的順序，一輪內不重複 */
  function poolOf(f) { var a = (S.d.cards || []).filter(function (c) { return c.chara === f.chara; }), p = f.pick || [], b = a.filter(function (c) { return p.indexOf(c.id) >= 0; }); return b.length ? b : a; }
  function cardNow(f, q) {
    var P = poolOf(f).map(function (c) { return c.id; }), k = P.join() + ':' + f.card, d = S.deck[q], i, j, t; if (f.mode === 'fixed' || !P.length) return f.card;
    if (!d || d.k !== k) { d = S.deck[q] = { k: k, a: P.slice() }; for (i = d.a.length - 1; i > 0; i--) { j = Math.floor(Math.random() * (i + 1)); t = d.a[i]; d.a[i] = d.a[j]; d.a[j] = t; } i = d.a.indexOf(f.card); if (i > 0) { d.a.splice(i, 1); d.a.unshift(f.card); } }
    return d.a[S.nx % d.a.length];
  }
  /* 預覽用的樣式：按過「看下一張」就把那一張固定下來畫，不會動到設定 */
  function effPv(kind) { var e = eff(kind); if (kind === 'schedule' && e.frames && e.frames.on) ['left', 'right'].forEach(function (q) { var f = e.frames[q]; if (f.mode === 'fixed') return; f.card = cardNow(f, q); f.asset = ''; if (S.nx) f.mode = 'fixed'; if (q === 'right' && f.card === e.frames.left.card && !e.frames.left.asset) { var o = poolOf(f).filter(function (c) { return c.id !== f.card; }); if (o.length) f.card = o[S.nx % o.length].id; } }); return e; }
  function canNext() { var f = S.sty && eff('schedule').frames; return !!(f && f.on && (S.d.cards || []).length && (f.left.mode !== 'fixed' || f.right.mode !== 'fixed')); }
  /* 看整張圖：手機一打開就放大，可以拖、雙指縮放或按加減 */
  function zoomDlg(kind, title, own) {
    var got = document.querySelector(own ? '.ak-pv .real' : '.pv .real'), real = got && (own || S.real[kind]) ? got.src : '', st = real ? null : own ? own.s : effPv(kind), pan = h('div', { cls: 'zm', tabindex: '0', role: 'group', 'aria-label': title + '，可以拖著看，方向鍵也能移動' }), inn = h('div'), w = 0, d0 = 0, w0 = 0, tm = null;
    function lay(nw, cx, cy) {
      var o = w || nw, x = (pan.scrollLeft + cx) / o, y = (pan.scrollTop + cy) / o, b = pan.clientWidth; w = Math.max(b, Math.min(b * 4, 2800, nw)); inn.style.width = w + 'px';
      if (st) { if (!inn.firstChild) { var n = sketch(kind, st, own && own.t), k0 = h('div', { cls: 'pcw' }, n); inn.appendChild(k0); } var nd = inn.querySelector('.pc'), k = w / PIC.width(nd); nd.style.transform = nd.style.webkitTransform = 'scale(' + k + ')'; nd.parentNode.style.height = Math.floor(nd.offsetHeight * k) + 'px'; }
      pan.scrollLeft = x * w - cx; pan.scrollTop = y * w - cy;
    }
    function by(f) { lay(w * f, pan.clientWidth / 2, pan.clientHeight / 2); }
    function dist(e) { return Math.sqrt(Math.pow(e.touches[0].clientX - e.touches[1].clientX, 2) + Math.pow(e.touches[0].clientY - e.touches[1].clientY, 2)); }
    if (real) inn.appendChild(h('img', { cls: 'real', src: real, alt: title })); pan.appendChild(inn);
    dlg(title, [pan], function (c) { return [btn('縮小', function () { by(1 / 1.4); }), btn('放大', function () { by(1.4); }), btn('關閉', c, 'pri')]; }, null, 'wide');
    lay(pan.clientWidth < 700 ? pan.clientWidth * 2.3 : pan.clientWidth, 0, 0);
    pan.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { d0 = dist(e); w0 = w; } });
    pan.addEventListener('touchmove', function (e) { if (e.touches.length !== 2 || !d0) return; e.preventDefault(); var r = pan.getBoundingClientRect(), x = (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, y = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top, nw = w0 * dist(e) / d0; if (tm) return; tm = setTimeout(function () { tm = null; lay(nw, x, y); }, 16); }, { passive: false });
    pan.addEventListener('touchend', function (e) { if (e.touches.length < 2) d0 = 0; });
    var m = null; pan.addEventListener('mousedown', function (e) { m = [e.clientX, e.clientY, pan.scrollLeft, pan.scrollTop]; e.preventDefault(); pan.focus(); }); pan.addEventListener('mousemove', function (e) { if (!m || !e.buttons) return; pan.scrollLeft = m[2] - (e.clientX - m[0]); pan.scrollTop = m[3] - (e.clientY - m[1]); });
  }
  function picBox(kind) {
    var pv = h('div', { cls: 'pv full' }), seq = 0, tm = null, note = h('span', { cls: 'pvn' });
    function paint() {
      if (!S.sty) return; var e = effPv(kind), per = cp(S.sty.per); if (kind === 'schedule' && S.nx) { per.schedule = per.schedule || {}; per.schedule.frames = e.frames; } fit(pv, sketch(kind, e)); low(); if (DEMO || S.noReal || !document.body.contains(pv)) return;
      var key = kind + JSON.stringify([e, S.sty, M.two(S.v)]), my = ++seq; if (S.real[kind] && S.real[kind].key === key) { show(S.real[kind].src); return; }
      note.textContent = '先看大概，真的圖正在畫…'; pv.appendChild(note); clearTimeout(tm);
      tm = setTimeout(function () {
        if (!document.body.contains(pv)) return;
        api({ action: 'preview', kind: kind, draft: { base: S.sty.base, per: per } }).then(function (r) {
          if (!/^data:image\/(png|webp|jpeg|gif);base64,/.test(r.preview || '')) throw {}; S.real[kind] = { key: key, src: r.preview }; if (my === seq) show(r.preview);
        })['catch'](function (e2) { if (e2 && e2.body && e2.body.error === 'bad_action') S.noReal = true; if (my === seq) note.textContent = '這是大概的樣子，真的圖這次沒有畫出來'; });
      }, 700);
    }
    function show(src) { pv.innerHTML = ''; pv.appendChild(h('img', { src: src, alt: '機器人畫的圖', cls: 'real', on: { load: low } })); low(); }
    function low() { pv.scrollTop = S.low && kind === 'schedule' ? pv.scrollHeight : 0; }   // 按過「看下一張」就把下面的相框露出來
    pv.paint = paint; S.watch.push(paint); return pv;
  }
  var MAIN0 = [['schedule', '班表'], ['callout', '喊班'], ['room', '房號']];
  function lookView(el) {
    var MAIN = MAIN0.filter(function (x) { return kinds().some(function (y) { return y[0] === x[0]; }); });
    if (asked() !== undefined) el.appendChild(h('button', { cls: 'cta2 ak-go', type: 'button', id: 'askon', text: asked() ? '重新問我' : '回答幾題，馬上畫好', on: { click: function () { lookUi().open(asked()); S.ask = true; draw(); window.scrollTo(0, 0); } } }));
    var k = S.kind, s = eff(k), show = k || 'schedule';
    function kb(x, cls) { return h('button', { cls: cls || '', type: 'button', 'aria-pressed': pressed(k === x[0]), 'data-fk': 'k' + x[0], on: { click: function () { S.kind = x[0]; S.low = false; draw(); } } }, [x[1], x[0] && S.sty.per[x[0]] ? h('i', { cls: 'pt', title: '單獨調過' }) : null]); }
    var pic = picBox(show), big = h('button', { cls: 'pvb', type: 'button', 'aria-label': '看整張圖', on: { click: function () { zoomDlg(show, (M.KINDS.filter(function (x) { return x[0] === show; })[0] || ['', '班表'])[1]); } } });
    pic.className = 'pv' + (show === 'schedule' ? '' : ' all');
    var pw = h('div', { cls: 'pvw' }, [h('div', { cls: 'pvo' }, [pic, big]), show === 'schedule' && canNext() ? h('button', { cls: 'nxt', type: 'button', 'data-fk': 'nxt', text: '看下一張相框圖', on: { click: function () { S.nx++; S.low = true; pic.paint(); } } }) : null, h('div', { cls: 'sg', role: 'group', 'aria-label': '要改哪一張圖' }, MAIN.concat([['', '全部']]).map(function (x) { return kb(x); }))]);
    var ed = h('div', { cls: 'ed' });
    if (k && !MAIN.some(function (x) { return x[0] === k; })) pw.appendChild(h('p', { cls: 'tail', style: 'text-align:center', text: '正在改「' + M.KINDS.filter(function (x) { return x[0] === k; })[0][1] + '」' }));
    if (k) ed.appendChild(S.sty.per[k] ? h('div', { cls: 'row', style: 'margin-bottom:4px' }, [btn('跟全部一樣', function () { delete S.sty.per[k]; touched(true); }), btn('套用到全部', function () { S.sty.base = eff(k); S.sty.per = {}; S.kind = ''; touched(true); toast('每一張都用這個樣子了，記得儲存'); })]) : h('p', { cls: 'tail', text: '現在跟全部一樣，改了就只有這張不同' }));
    var LS = M.LOOKS.slice(), onL = LS.filter(function (l) { return M.same(l.bg.colors, s.bg.colors) && s.bg.type !== 'image' && s.accent === l.accent; })[0]; if (!S.open.looks) { LS = LS.slice(0, 3); if (onL && LS.indexOf(onL) < 0) LS[2] = onL; }
    ed.appendChild(h5('風格', h('button', { cls: 'lnk', type: 'button', 'data-fk': 'looks', text: S.open.looks ? '收起來' : '看全部', on: { click: function () { S.open.looks = !S.open.looks; draw(); } } })));
    if (PG) {   // 整組配色；機器人有 color 時不看單項的顏色
      var tm = PG.theme(s.color), setT = function (t, soft) { var o = { color: t, bg: s.bg.type === 'image' && !t.nobg ? s.bg : { type: 'gradient', colors: t.bg.slice(), angle: 160, asset: '', blur: 0, dim: 0 }, accent: PG.cells(t).accent, runner_colors: PG.cells(t).runner }, q = k ? (S.sty.per[k] = S.sty.per[k] || {}) : S.sty.base; for (var f in o) q[f] = o[f]; touched(!soft); };
      ed.appendChild(h('div', { cls: 'ths' }, PG.THEMES.slice(0, S.open.looks ? 9 : 3).map(function (x) { var t = PG.theme(x[0]); return h('button', { cls: 'th', type: 'button', 'aria-pressed': pressed(!!tm && M.same(tm, t)), 'data-fk': 't' + x[0], style: 'background:linear-gradient(135deg,' + t.bg.join(',') + ')', on: { click: function () { setT(t); } } }, [h('span', { cls: 's' }, t.hero.map(function (c) { return h('i', { style: 'background:' + c }); })), h('small', { text: x[1] })]); })));
    } else ed.appendChild(h('div', { cls: 'ths' }, LS.map(function (l) {
      return h('button', { cls: 'th', type: 'button', 'aria-pressed': pressed(onL === l), 'data-fk': 'l' + l.id, style: 'background:' + bgCss(l.bg), on: { click: function () {
        var o = { bg: { type: l.bg.type, colors: l.bg.colors.slice(), angle: l.bg.angle, asset: '', blur: 0, dim: 0 }, accent: l.accent, radius: l.radius }; if (S.open.ldeco) o.deco = l.deco;
        var t = k ? (S.sty.per[k] = S.sty.per[k] || {}) : S.sty.base; for (var f in o) t[f] = o[f]; touched(true); } } }, [h('span', { cls: 's' }, l.sam.map(function (c) { return h('i', { style: 'background:' + c }); })), h('small', { text: l.name })]);
    })));
    if (!PG) ed.appendChild(h('div', { cls: 'fd ld' }, [h('div', { cls: 'lb' }, ['裝飾也一起換', h('small', { text: '關著時，角色和甜點都會留著' })]), sw(!!S.open.ldeco, '裝飾也一起換', function (v) { S.open.ldeco = v; draw(); }, 'ldeco')]));
    var bx = h('section', { cls: 'bx', style: 'margin-top:12px' }), top = ed; ed.appendChild(bx); ed = bx;
    ed.appendChild(fold('bg', '背景', s.bg.type === 'image' ? '自己的圖' : s.bg.type === 'color' ? '一種顏色' : (onL || {}).id === 'pudding' ? '粉橘漸層' : '漸層', function (b) {
      b.appendChild(seg(PG ? [['gradient', '漸層'], ['image', '自己的圖']] : [['color', '一種顏色'], ['gradient', '漸層'], ['image', '自己的圖']], s.bg.type, function (v) { var g = cp(s.bg); g.type = v; if (v === 'gradient' && g.colors.length < 2) g.colors.push('#f3dcbc'); if (v === 'image' && !g.asset) { upload('bg', function (id) { g.asset = id; put('bg', g); }); return; } put('bg', g); }, 'bgt', '背景種類'));
      if (s.bg.type !== 'image') b.appendChild(h('div', { cls: 'swt', style: 'margin-top:10px' }, s.bg.colors.slice(0, s.bg.type === 'color' ? 1 : 3).map(function (c, i) { return color(c, '背景顏色 ' + (i + 1), function (v) { if (PG) { var tb = PG.theme(eff(k).color) || PG.theme('candy'); tb.bg[i] = v; setT(tb, true); return; } var g = cp(eff(k).bg); g.colors[i] = v; put('bg', g, true); }); })));
      else { b.appendChild(upRow('bg', s.bg.asset, function (id) { var g = cp(eff(k).bg); g.asset = id; if (!id) g.type = 'gradient'; put('bg', g); })); b.appendChild(range('模糊', s.bg.blur, 0, 20, 1, function (v) { var g = cp(eff(k).bg); g.blur = v; put('bg', g, true); })); b.appendChild(range('調淡', Math.round((s.bg.dim || 0) * 100), 0, 80, 5, function (v) { var g = cp(eff(k).bg); g.dim = v / 100; put('bg', g, true); })); b.appendChild(h('p', { cls: 'tail', text: '字的下面一定會墊一層底色，不用怕看不清楚' })); }
    }));
    ed.appendChild(fold('deco', '裝飾', s.deco === 'none' ? '不放' : h('span', { cls: 'dz' }, decoSam(s.deco, s)), function (b) {
      b.appendChild(h('div', { cls: 'tiles' }, (PG ? M.DECOS.filter(function (x) { return /^(pudding|cake|none)$/.test(x[0]); }) : M.DECOS).concat(asked() !== undefined ? [['custom', '自己選']] : []).map(function (x) { return h('button', { cls: 'dk', type: 'button', 'aria-pressed': pressed(s.deco === x[0]), 'data-fk': 'd' + x[0], on: { click: function () { put('deco', x[0]); } } }, [h('span', { cls: 's' }, x[0] === 'duo' ? [h('img', { src: './img/gx/sd_26.webp', alt: '' }), h('img', { src: './img/gx/sd_12.webp', alt: '' })] : decoSam(x[0], s)), x[1]]); })));
      if (s.deco === 'custom') b.appendChild(h('div', { cls: 'ak-o sm', style: 'margin-top:12px', role: 'group', 'aria-label': '要放哪些' }, window.HelperLook.DECO.filter(function (d) { return !PG || (d[0] !== 'flower' && !(PIG && d[0] === 'cat')); }).map(function (d) { var L = s.deco_set || [], is = L.indexOf(d[0]) >= 0; return h('button', { cls: 'ak-c', type: 'button', 'aria-pressed': pressed(is), 'data-fk': 'ds' + d[0], on: { click: function () { if (!is && L.length > 5) { toast('最多選六種'); return; } put('deco_set', is ? L.filter(function (q) { return q !== d[0]; }) : L.concat([d[0]])); } } }, h('span', { text: d[1] })); })));
      if (PG && s.deco === 'custom' && (s.deco_set || []).indexOf('pig') >= 0) {
        b.appendChild(h('div', { cls: 'fd wide' }, [h('div', { cls: 'lb', text: '小豬的數量' }), seg([[1, '少'], [2, '剛好'], [3, '很多']], s.pig_amt || 3, function (v) { put('pig_amt', +v); }, 'pig', '小豬的數量')]));
        if (s.pigs) b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, ['用哪些小豬', h('small', { text: s.pigs.length ? '只用挑的 ' + s.pigs.length + ' 種' : '沒挑就用內建的一組輪流換' })]), btn('挑小豬', function () { pigDlg(s.pigs, function (a) { put('pigs', a); }); })]));
      }
      b.appendChild(h('p', { style: 'margin:14px 0 4px', text: '自己的貼圖' })); (s.deco_items || []).concat(['']).slice(0, 4).forEach(function (id, i) { b.appendChild(upRow('sticker', id, function (n) { var a = (eff(k).deco_items || []).slice(); if (n) a[i] = n; else a.splice(i, 1); put('deco_items', a); }, id ? '貼圖 ' + (i + 1) : '再放一張')); });
    }));
    if (s.frames && (!k || k === 'schedule')) ['left', 'right'].forEach(function (q) {
      var f = s.frames[q], u = f.asset ? asset(f.asset) : PIC.cardUrl(cardOf(f.card), f.after);
      ed.appendChild(fold('fr' + q, q === 'left' ? '左邊相框' : '右邊相框', !s.frames.on ? '不放' : f.mode === 'rotate' ? '輪流換' : f.mode === 'daily' ? '每天換' : f.mode === 'random' ? '每次隨機' : u ? h('span', { cls: 'cz' }, h('img', { src: u, alt: '', loading: 'lazy' })) : '還沒選', function (b) { frameEd(b, s.frames, q); }));
    });
    var ce = PG ? null : s.cell || { frame: 'petal', weight: 1, depth: 1 };
    if (ce) ed.appendChild(fold('cell', '格子邊框', (M.RIMS.filter(function (x) { return x[0] === ce.frame; })[0] || M.RIMS[0])[1], function (b) {
      function cg(o, soft) { var c = cp(eff(k).cell || ce); for (var f in o) c[f] = o[f]; put('cell', c, soft); }
      b.appendChild(h('div', { cls: 'rims' }, M.RIMS.map(function (x) { var c = PIC.PAL[1]; return h('button', { type: 'button', 'aria-pressed': pressed(ce.frame === x[0]), 'data-fk': 'rim' + x[0], on: { click: function () { cg({ frame: x[0] }); } } }, [h('span', { cls: 'crewc', style: 'background-color:' + c + ';border-color:' + PIC.edge(c, 0.66, 0.5) }, h('span', { cls: 'rim', svg: PIC.rim(c, 120, 66, { frame: x[0], weight: ce.weight }) })), x[1]]); })));
      if (ce.frame !== 'none') b.appendChild(range('線的粗細', ce.weight, 0.5, 2, 0.1, function (v) { cg({ weight: v }, true); }));
      b.appendChild(range('立體感', ce.depth, 0, 1.5, 0.1, function (v) { cg({ depth: v }, true); }));
    }));
    ed.appendChild(fold('color', '顏色、圓角和字', h('span', { cls: 'dot sm', style: 'background:' + s.accent }), function (b) {
      if (PG) [['格子（第一個是跑者）', 'hues'], ['排名主卡', 'hero']].forEach(function (z) {
        b.appendChild(h('p', { text: z[0] })); b.appendChild(h('div', { cls: 'swt', style: 'margin:4px -4px 10px' }, (tm || PG.theme('candy'))[z[1]].map(function (c, i) { return color(z[1] === 'hues' ? PG.hls(c, 0.8, 0.74) : c, z[0] + ' ' + (i + 1), function (v) { var t = PG.theme(eff(k).color) || PG.theme('candy'); t[z[1]][i] = z[1] === 'hues' ? Math.round(PG.hue(v)) % 360 : v; setT(t, true); }); })));
      });
      if (!PG) b.appendChild(h('p', { text: '主色' })); if (!PG) b.appendChild(h('div', { cls: 'swt', style: 'margin:4px -4px 10px' }, ACC.map(function (c) { return h('button', { cls: 'dot', type: 'button', style: 'background:' + c, 'aria-label': '主色 ' + c, 'aria-pressed': pressed(c === s.accent), 'data-fk': 'a' + c, on: { click: function () { put('accent', c); } } }); }).concat([color(s.accent, '自己選主色', function (v) { put('accent', v, true); })])));
      var lo = h('p', { cls: 'warnl', text: '這個顏色太淺，寫字時會自動加深' }); b.appendChild(lo); S.watch.push(function () { lo.hidden = !!PG || M.contrast(eff(k).accent, '#fffaf2') >= 4.5; });
      b.appendChild(range('圓角', s.radius, 0, 40, 1, function (v) { put('radius', v, true); }));
      if (k && k !== 'room' && s.title != null) b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, ['圖上的標題', h('small', { text: k === 'schedule' ? '空著就是「伺服器名稱＋班表」' : '空著就用原本的' })]), h('input', { cls: 'in', style: 'width:180px', maxlength: 24, 'aria-label': '圖上的標題', value: s.title, 'data-fk': 'ti', on: { input: function () { put('title', this.value, true); } } })]));
      b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: '空位寫什麼' }), h('input', { cls: 'in', style: 'width:150px', maxlength: 8, 'aria-label': '空位寫什麼', value: s.empty_text, 'data-fk': 'et', on: { input: function () { put('empty_text', this.value, true); } } })]));
      if (!k && S.d.main && (S.d.main.people || []).length) { b.appendChild(h('p', { style: 'margin-top:8px', text: '每個人的顏色' })); S.d.main.people.forEach(function (p) { b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: p.name }), color(p.color || autoCol(p.uid), p.name + '的顏色', null, function (v) { api({ action: 'member', uid: p.uid, color: v }).then(function () { p.color = v; toast(p.name + '的顏色存好了'); draw(); }, function (e) { toast(errText(e)); }); })])); }); }
    }));
    ed.appendChild(fold('pics', '放自己的圖', ['banner', 'footer', 'logo', 'empty'].filter(function (f) { return s[f]; }).length ? '放了 ' + ['banner', 'footer', 'logo', 'empty'].filter(function (f) { return s[f]; }).length + ' 張' : '還沒放', function (b) { ['banner', 'footer', 'logo', 'empty'].forEach(function (f) { b.appendChild(upRow(f, s[f], function (id) { put(f, id); })); }); }));
    if (s.anim && PIG && (!k || k === 'room')) ed.appendChild(fold('anim', '房號圖的字', s.anim.ask_text, function (b) { animText(b, cp(s.anim)); }));
    if (s.anim && !PG && (!k || k === 'room')) ed.appendChild(fold('anim', '換房動畫', s.anim.on ? '開' : '關', function (b) { animEd(b, s.anim); }));
    var as = Object.keys(S.d.style.assets || {}); if (as.length) ed.appendChild(fold('assets', '上傳過的圖', as.length + ' 張', function (b) {
      as.forEach(function (id) { var a = S.d.style.assets[id], used = JSON.stringify(S.sty).indexOf('"' + id + '"') >= 0; b.appendChild(h('div', { cls: 'up' }, [asset(id) ? h('img', { cls: 'thu', src: asset(id), alt: '' }) : h('span', { cls: 'thu' }), h('div', { cls: 'nm' }, [(M.SLOTS[a.slot] || {}).name || '圖', h('small', { text: used ? '使用中' : '沒有在用' })]), used ? null : btn('刪掉', function () { ask('要刪掉這張圖嗎', '刪掉就找不回來了', '刪掉', function () { api({ action: 'asset_del', id: id }).then(function (r) { S.d.style.assets = r.style.assets; draw(); }, function (e) { toast(errText(e)); }); }); }, 'bad')])); });
    }));
    ed = top; ed.appendChild(h5('其他的圖')); ed.appendChild(h('div', { cls: 'seg' }, kinds().filter(function (x) { return !MAIN.some(function (y) { return y[0] === x[0]; }); }).map(function (x) { return kb(x); })));
    if (PIG && PG.more(S.d.style).length) { ed.appendChild(h('p', { cls: 'tail', text: '下面這幾張跟著「全部」的樣子，按一下就能看' })); ed.appendChild(h('div', { cls: 'seg' }, PG.more(S.d.style).map(function (x) { return h('button', { type: 'button', 'data-fk': 'see' + x[0], text: x[1], on: { click: function () { var pv = picBox(x[0]); pv.className = 'pv all'; dlg(x[1], [pv], null, function () { S.watch = S.watch.filter(function (f) { return f !== pv.paint; }); }, 'wide'); pv.paint(); } } }); }))); }
    ed.appendChild(h('button', { cls: 'lnk', type: 'button', text: k ? '這張恢復預設' : '圖片全部恢復預設', on: { click: function () { ask('要恢復預設嗎', '上傳過的圖會留著。會馬上改', '恢復預設', function () { api({ action: 'style_reset', kind: k || null, field: null }).then(function (r) { S.d.style = r.style; S.sty = { base: cp(r.style.base), per: cp(r.style.per || {}) }; draw(); toast('恢復好了'); }, function (e) { toast(errText(e)); }); }); } } }));
    el.appendChild(h('div', { cls: 'look' }, [pw, top]));
  }
  function fold(id, name, val, fn) {
    var open = !!S.open[id], b = open ? h('div', { cls: 'mb' }) : null; if (open) fn(b);
    return h('div', { cls: 'mod' + (open ? ' open' : ''), id: 'm-' + id }, [h('div', { cls: 'mh' }, h('button', { cls: 'mo v', type: 'button', 'aria-expanded': pressed(open), 'data-fk': 'o-' + id, on: { click: function () { S.open[id] = !open; draw(); } } }, [h('span', { cls: 'a' }, h('b', { text: name })), val ? h('em', {}, val) : null])), b]);
  }
  function color(v, l, live, done) { return h('input', { type: 'color', value: v, 'aria-label': l, 'data-fk': 'col' + l, on: { input: function () { if (live) live(this.value); }, change: function () { if (done) done(this.value); } } }); }
  function range(l, v, a, b, st, fn) { var o = h('span', { text: v }); return h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, [l + ' ', o]), h('div', { style: 'flex:1 1 180px' }, h('input', { type: 'range', min: a, max: b, step: st, value: v, 'aria-label': l, 'data-fk': 'r' + l, on: { input: function () { o.textContent = this.value; fn(+this.value); } } }))]); }
  function pigDlg(now, fn) {
    var on = now.slice(), g = h('div', { cls: 'ak-g' }, PG.PIGS.map(function (p) { return h('button', { cls: 'ak-f', type: 'button', 'aria-pressed': pressed(on.indexOf(p[0]) >= 0), 'data-fk': 'pg' + p[0], on: { click: function () { var i = on.indexOf(p[0]); if (i < 0 && on.length > 39) { toast('最多挑 40 種'); return; } if (i >= 0) on.splice(i, 1); else on.push(p[0]); this.setAttribute('aria-pressed', pressed(i < 0)); } } }, [h('span', { cls: 'im pg' }, h('img', { src: PG.pig(p[0]), alt: '', loading: 'lazy' })), h('span', { cls: 'n', text: p[1] })]); }));
    dlg('挑小豬', [h('p', { cls: 'tail', text: '都不挑就用內建的一組' }), g], function (cl) { return [btn('全部不挑', function () { cl(); fn([]); }), btn('好了', function () { cl(); fn(on); }, 'pri')]; });
  }
  function decoSam(d, s) { if (PG && d === 'custom') return (s && s.deco_set || []).filter(function (x) { return x !== 'flower'; }).slice(0, 3).map(function (x) { return x === 'pig' ? h('span', {}, h('img', { src: PG.pig('pig'), alt: '' })) : h('span', { svg: ART[x] }); }); var a = d === 'custom' ? (s && s.deco_set || []).slice(0, 3).map(function (x) { return x === 'flower' ? 'pink' : x; }) : { duo: ['pudding', 'cake', 'pink'], mix: ['pudding', 'cake', 'white'], pudding: ['pudding'], cake: ['cake'], flower: ['pink', 'blue', 'white'], none: [] }[d] || []; return a.length ? a.map(function (x) { return typeof x === 'string' ? h('span', { svg: ART[x] }) : x; }) : ['—']; }
  function bgCss(b) { var c = b.colors || ['#fffaf0']; return b.type === 'color' || c.length < 2 ? c[0] : 'linear-gradient(' + (b.angle || 180) + 'deg,' + c.join(',') + ')'; }
  function autoCol(u) { var ri = S.v ? (S.v['rules.runners'] || []).indexOf(u) : -1; if (ri >= 0 && ri < 2) return PIC.RUN[ri]; var n = 0, s = String(u); for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) % 9973; return PIC.PAL[n % PIC.PAL.length]; }
  function cardOf(id) { return (S.d.cards || []).filter(function (c) { return c.id === id; })[0]; }
  function frameEd(b, f, side) {
    var F = cp(f); function up(soft) { put('frames', cp(F), soft); }
    b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: '放相框' }), sw(F.on, '放相框', function (v) { F.on = v; up(); }, 'fron')])); if (!F.on) return;
    var q = F[side];
    var c = cardOf(q.card);
    if (asked() !== undefined) b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, ['放誰', h('small', { text: NAMES[q.chara - 1] || '' })]), btn('換人', function () { var close = dlg('相框放誰', [h('div', { cls: 'ak-g' }, NAMES.map(function (n, i) { return h('button', { cls: 'ak-f', type: 'button', 'aria-pressed': pressed(q.chara === i + 1), on: { click: function () { var o = F[side === 'left' ? 'right' : 'left'], P = (S.d.cards || []).filter(function (x) { return x.chara === i + 1; }).sort(function (x, y) { return y.id - x.id; }), g = P.filter(function (x) { return x.id !== o.card; })[0] || P[0]; q.chara = i + 1; q.name = n; q.pick = []; q.asset = ''; q.card = g ? g.id : 0; q.after = !g || g.both !== false; close(); up(); } } }, [h('span', { cls: 'im' }, h('img', { src: './img/gx/sd_' + (i + 1) + '.webp', alt: '', loading: 'lazy' })), h('span', { cls: 'n', text: n })]); }))]); })]));
    b.appendChild(h('div', { cls: 'fd wide' }, [h('div', { cls: 'lb', text: '放哪張卡' }), seg([['rotate', '輪流換'], ['daily', '每天換'], ['random', '每次隨機'], ['fixed', '固定一張']], q.mode, function (v) { q.mode = v; up(); }, 'fm', '放哪張卡')]));
    if (q.mode !== 'fixed') { var A = (S.d.cards || []).filter(function (x) { return x.chara === q.chara; }).length, U = poolOf(q).length; b.appendChild(h('div', { cls: 'fd' }, [h('div', { cls: 'lb' }, [A ? U === A ? '全部 ' + A + ' 張都參加' : U + ' 張參加（共 ' + A + ' 張）' : '卡片清單還沒抓到', h('small', { text: q.mode === 'rotate' ? '每發一張新班表就換下一張，輪完才重複' : q.mode === 'daily' ? '每天換一張' : '每次隨便挑一張' })]), A ? btn('選卡片', function () { pickCards(q, function (ids) { q.pick = ids; up(); }); }) : null])); }
    if (q.mode === 'fixed') b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, q.asset ? '自己的圖' : c ? [c.kind, h('small', { text: '#' + c.id })] : '還沒選'), btn('挑一張', function () { pickCard(q.chara, q.card, function (id) { q.card = id; q.asset = ''; if (!cardOf(id).both) q.after = false; up(); }); })]));
    if (q.mode === 'fixed') b.appendChild(upRow('frame', q.asset, function (id) { q.asset = id; up(); }, '或用自己的圖'));
    if (!q.asset) { var both = q.mode !== 'fixed' || !c || c.both; b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: both ? '用特訓後的圖' : '這張只有特訓前' }), both ? sw(q.after, '用特訓後的圖', function (v) { q.after = v; up(); }, 'fa') : null])); }
    b.appendChild(range('左右位置', q.x, 0, 100, 1, function (v) { q.x = v; up(true); })); b.appendChild(range('上下位置', q.y, 0, 100, 1, function (v) { q.y = v; up(true); }));
    b.appendChild(h('div', { cls: 'fd wide' }, [h('div', { cls: 'lb' }, ['相框下面', PG ? h('small', { text: '彰人、冬彌、司、類的簽名是遊戲素材，其他是自製的，不是官方簽名' }) : q.sign === 'image' && q.chara === 26 ? h('small', { text: 'KAITO 的簽名是自製的，不是官方的' }) : null]), seg([['image', '簽名'], ['text', '寫字'], ['asset', '自己的圖'], ['none', '空白']], q.sign, function (v) { if (v === 'asset' && !q.sign_asset) { upload('sign', function (id) { q.sign = 'asset'; q.sign_asset = id; up(); }); return; } q.sign = v; up(); }, 'fg', '相框下面')]));
    if (q.sign === 'text') b.appendChild(h('input', { cls: 'in', maxlength: 24, 'aria-label': '相框下面的字', placeholder: '想寫什麼', value: q.text, 'data-fk': 'ftx', on: { input: function () { q.text = this.value; up(true); } } }));
    if (q.sign === 'asset') b.appendChild(upRow('sign', q.sign_asset, function (id) { q.sign_asset = id; if (!id) q.sign = 'image'; up(); }));
  }
  function pickCard(ch, cur, fn) {
    var L = (S.d.cards || []).filter(function (c) { return c.chara === ch; }).sort(function (a, b) { return b.id - a.id; }), close;
    close = dlg('挑一張卡', [L.length ? h('div', { cls: 'cards' }, L.map(function (c) { return cardBtn(c, c.id === cur, function () { close(); fn(c.id); }); })) : h('p', { text: '卡片清單還沒抓到，晚一點再來' })]);
  }
  function cardBtn(c, on, fn) { var u = PIC.cardUrl(c, true), t = /^(https:\/\/|data:image\/)/.test(u) ? h('img', { cls: 'th', src: u, alt: '', loading: 'lazy' }) : h('span', { cls: 'th', svg: c.id % 2 ? ART.pink : ART.blue }); return h('button', { type: 'button', 'aria-pressed': pressed(on), on: { click: fn } }, [t, '#' + c.id, h('small', { text: c.kind + (c.both ? '' : '，只有特訓前') })]); }
  /* 哪些卡參加輪換：空陣列＝全部，以後的新卡也會自動加入 */
  function pickCards(f, fn) {
    var L = (S.d.cards || []).filter(function (c) { return c.chara === f.chara; }).sort(function (a, b) { return b.id - a.id; }), on = poolOf(f).map(function (c) { return c.id; }), n = h('p', { cls: 'tail', role: 'status' }), all = btn('', function () { on = on.length === L.length ? [] : L.map(function (c) { return c.id; }); up(); }), ok = null, bs;
    function up() { bs.forEach(function (b, i) { b.setAttribute('aria-pressed', pressed(on.indexOf(L[i].id) >= 0)); }); n.textContent = on.length === L.length ? '全部都參加，以後的新卡也會自動加入' : on.length ? '選了 ' + on.length + ' 張' : '至少選一張'; all.textContent = on.length === L.length ? '全部不選' : '全選'; if (ok) ok.disabled = !on.length; }
    bs = L.map(function (c) { return cardBtn(c, true, function () { var i = on.indexOf(c.id); if (i >= 0) on.splice(i, 1); else on.push(c.id); up(); }); });
    dlg('哪些卡參加', [n, h('div', { cls: 'cards multi' }, bs)], function (close) { ok = btn('選好了', function () { close(); fn(on.length === L.length ? [] : L.map(function (c) { return c.id; }).filter(function (i) { return on.indexOf(i) >= 0; })); }, 'pri'); return [all, ok]; }); up();
  }
  function animEd(b, a0) {
    var a = cp(a0); function up() { put('anim', cp(a)); }
    b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb' }, ['會動的圖', h('small', { text: '關掉就用不會動的' })]), sw(a.on, '會動的圖', function (v) { a.on = v; up(); }, 'anon')])); if (!a.on) return;
    b.appendChild(h('p', { style: 'margin:6px 0', text: '出現的角色，最多兩位' })); b.appendChild(h('div', { cls: 'seg',  role: 'group', 'aria-label': '出現的角色' }, NAMES.map(function (n, i) { var id = i + 1, on = a.chara.indexOf(id) >= 0; return h('button', { type: 'button', 'aria-pressed': pressed(on), 'data-fk': 'ch' + id, cls: 'cha', on: { click: function () { if (on && a.chara.length === 1) { toast('至少留一位'); return; } a.chara = on ? a.chara.filter(function (q) { return q !== id; }) : a.chara.slice(-1).concat([id]); up(); } } }, [h('img', { src: './img/gx/sd_' + id + '.webp', alt: '', loading: 'lazy' }), n]); })));
    animText(b, a);
    b.appendChild(h('p', { style: 'margin:14px 0 4px', text: '或放自己的動圖' })); b.appendChild(upRow('ask', a.ask, function (id) { a.ask = id; up(); })); b.appendChild(upRow('done', a.done, function (id) { a.done = id; up(); }));
  }
  function animText(b, a) { [['ask_text', '要換房時寫'], ['open_text', '要開房時寫'], ['done_text', '換好時寫'], ['opened_text', '開好時寫']].forEach(function (x) { if (a[x[0]] == null) return; b.appendChild(h('div', { cls: 'fd' }, [h('span', { cls: 'lb', text: x[1] }), h('input', { cls: 'in', style: 'width:150px', maxlength: 14, 'aria-label': x[1], value: a[x[0]], 'data-fk': 'an' + x[0], on: { input: function () { a[x[0]] = this.value; put('anim', cp(a), true); } } })])); }); }
  function upRow(slot, id, fn, name) {
    var u = asset(id); return h('div', { cls: 'up' }, [u ? h('img', { cls: 'thu', src: u, alt: '' }) : h('span', { cls: 'thu' }, ic('look')), h('div', { cls: 'nm' }, [name || M.SLOTS[slot].name, h('small', { text: id ? '已經放了' : slot === 'ask' || slot === 'done' ? 'GIF 或 WebP' : 'JPG、PNG、WebP' })]),
      h('div', { cls: 'row' }, [btn(id ? '換一張' : '選圖', function () { upload(slot, fn); }), id ? btn('拿掉', function () { fn(''); }, 'bad') : null])]);
  }

  /* ---------- 上傳 ---------- */
  function upload(slot, fn) {
    var raw = slot === 'ask' || slot === 'done', f = h('input', { type: 'file', accept: raw ? 'image/gif,image/webp' : 'image/png,image/jpeg,image/webp', style: 'display:none' }); document.body.appendChild(f);
    f.addEventListener('change', function () { var x = f.files && f.files[0]; if (f.parentNode) f.parentNode.removeChild(f); if (x) take(x, slot, raw, fn); }); f.click();
  }
  function take(x, slot, raw, fn) {
    if (x.size > M.MAX_FILE) { toast('這張圖太大了，最多 8 MB'); return; }
    var r = new FileReader(); r.onerror = function () { toast('讀不到這個檔案，換一張試試'); };
    r.onload = function () {
      var a = new Uint8Array(r.result), t = M.sniff(a); if (!t || (!raw && t === 'image/gif') || (raw && t !== 'image/gif' && t !== 'image/webp')) { toast(raw ? '要 GIF 或 WebP' : '要 JPG、PNG 或 WebP'); return; }
      var url = 'data:' + t + ';base64,' + b64(a), im = new Image();
      im.onerror = function () { toast('這張圖打不開，換一張試試'); };
      im.onload = function () { var w = im.naturalWidth, g = im.naturalHeight; if (w > 8000 || g > 8000 || w * g > 24e6) { toast('這張圖的尺寸太大了，縮小一點再傳'); return; } if (raw) send(a, url, slot, x.name, fn); else crop(im, slot, x.name, fn); }; im.src = url;
    }; r.readAsArrayBuffer(x);
  }
  function b64(a) { var s = '', i; for (i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
  function crop(im, slot, name, fn) {
    var sl = M.SLOTS[slot], ra = sl.r || im.naturalWidth / im.naturalHeight, W = Math.min(480, window.innerWidth - 36), H = W / ra, mh = window.innerHeight * 0.5; if (H > mh) { H = mh; W = H * ra; }
    var c = h('canvas', { cls: 'crop', role: 'group', tabindex: sl.r ? '0' : null, 'aria-label': sl.r ? '裁切範圍，用方向鍵或拖曳移動' : '要放的圖' }), z = 1, base = Math.max(W / im.naturalWidth, H / im.naturalHeight), ox = 0, oy = 0, dp = Math.min(2, window.devicePixelRatio || 1), alpha = /logo|empty|sign|sticker/.test(slot);
    c.width = W * dp; c.height = H * dp; c.style.width = W + 'px'; c.style.height = H + 'px';
    function lim() { var w = im.naturalWidth * base * z, g = im.naturalHeight * base * z; ox = Math.max(-(w - W) / 2, Math.min((w - W) / 2, ox)); oy = Math.max(-(g - H) / 2, Math.min((g - H) / 2, oy)); }
    function paint(cv, k) { lim(); var x = cv.getContext('2d'), w = im.naturalWidth * base * z * k, g = im.naturalHeight * base * z * k; if (!alpha) { x.fillStyle = '#fffaf0'; x.fillRect(0, 0, cv.width, cv.height); } else x.clearRect(0, 0, cv.width, cv.height); x.drawImage(im, cv.width / 2 - w / 2 + ox * k, cv.height / 2 - g / 2 + oy * k, w, g); }
    var d = null; function pt(e) { var q = e.touches ? e.touches[0] : e; return [q.clientX, q.clientY]; }
    function dn(e) { d = pt(e); } function mv(e) { if (!d) return; var q = pt(e); ox += q[0] - d[0]; oy += q[1] - d[1]; d = q; paint(c, dp); if (e.cancelable) e.preventDefault(); } function up() { d = null; }
    if (window.PointerEvent) { c.addEventListener('pointerdown', function (e) { dn(e); try { c.setPointerCapture(e.pointerId); } catch (er) {} }); c.addEventListener('pointermove', mv); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); }
    else { c.addEventListener('touchstart', dn); c.addEventListener('touchmove', mv); c.addEventListener('touchend', up); }
    c.addEventListener('keydown', function (e) { var s = e.shiftKey ? 40 : 10, k = String(e.key).replace('Arrow', ''), x = { Left: -s, Right: s }[k] || 0, y = { Up: -s, Down: s }[k] || 0; if (!x && !y) return; e.preventDefault(); ox += x; oy += y; paint(c, dp); });
    paint(c, dp);
    dlg(sl.name, [h('p', { cls: 'tail', text: sl.r ? '拖一下，或按方向鍵，選要露出的地方' : '會整張放上去' }), c, sl.r ? range('放大', 1, 1, 4, 0.05, function (v) { z = v; paint(c, dp); }) : null], function (close) {
      return [btn('先不要', close), btn('用這張', function () {
        var o = document.createElement('canvas'), k = Math.min(sl.w || 1200, Math.round(im.naturalWidth / (im.naturalWidth * base * z) * W)) / W; k = Math.max(k, 0.2); o.width = Math.round(W * k); o.height = Math.round(H * k); paint(o, k);
        var u = o.toDataURL(alpha ? 'image/png' : 'image/jpeg', 0.9), bin = atob(u.split(',')[1]), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); close(); send(a, u, slot, name, fn);
      }, 'pri')];
    });
  }
  function send(a, url, slot, name, fn) {
    if (a.length > M.MAX_FILE) { toast('這張圖太大了，最多 8 MB'); return; }
    var n = Math.ceil(a.length / M.CHUNK), id = 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), i = 0, stop = false, fillb = h('i'), last = null, tries = 0;
    var close = dlg('正在上傳', [h('p', { text: '等一下就好，先不要關掉' }), h('div', { cls: 'prg' }, fillb)], null, function () { stop = true; });
    function step() {
      if (stop) return; if (i >= n) { stop = true; close(); if (last && last.asset) { var id2 = typeof last.asset === 'object' ? last.asset.id : last.asset; S.local[id2] = url; if (last.style) { S.d.style.assets = last.style.assets || S.d.style.assets; } fn(id2); toast('傳好了，記得儲存'); } else toast('沒有傳成功，再試一次'); return; }
      api({ action: 'chunk', up: id, i: i, n: n, data: b64(a.subarray(i * M.CHUNK, (i + 1) * M.CHUNK)), slot: slot, name: String(name || '').slice(0, 60) }).then(function (r) { last = r; i++; tries = 0; fillb.style.width = i / n * 100 + '%'; step(); }, function (e) { if ((e.status === 0 || e.status >= 500) && tries++ < 2) { setTimeout(step, 800); return; } if (!stop) { stop = true; close(); } toast(errText(e), '知道了', function () {}); });
    } step();
  }

  /* ---------- 試算表、紀錄、我的 ---------- */
  function sheetView(el) {
    var s = S.d.sheet, was = !s.sheet_id ? '' : /^https?:/.test(s.sheet_id) ? s.sheet_id : 'https://docs.google.com/spreadsheets/d/' + s.sheet_id + '/edit', val = was, go2 = null, idIn = function (x) { return (/\/d\/([\w-]+)/.exec(x) || ['', x])[1]; }, out = h('p', { cls: 'warnl', role: 'status', hidden: true });
    function call(o, e) { o.action = 'sheet'; out.hidden = true; return busy(e.target, api(o).then(function (r) { if (r.sheet) for (var k in r.sheet) s[k] = r.sheet[k]; else if (o.sheet_id !== undefined) s.sheet_id = o.sheet_id; draw(); toast(r.msg || '好了'); })); }
    el.appendChild(h('section', { cls: 'box' }, [h('h2', { text: '1　把試算表共用給小幫手' }), h('p', { text: '在試算表按「共用」，貼上這個信箱，權限選「編輯者」' }), h('div', { cls: 'row' }, [h('input', { cls: 'in', readonly: true, style: 'flex:1 1 200px;width:auto', 'aria-label': '小幫手的信箱', value: s.service_email || '' }), btn('複製', function () { var i = this.parentNode.querySelector('input'); i.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} toast(ok ? '複製好了' : '長按信箱就能複製'); })])]));
    el.appendChild(h('section', { cls: 'box' }, [h('h2', { text: '2　貼上試算表的連結' }), h('p', { text: s.sheet_id ? '已連接' + (s.name ? '「' + s.name + '」' : '') + (s.last ? '，上次同步 ' + s.last : '') : '還沒連接' }), s.err ? h('p', { cls: 'warnl bad', text: s.err }) : null,
      h('input', { cls: 'in', type: 'url', 'aria-label': '試算表的連結', placeholder: 'https://docs.google.com/spreadsheets/…', value: val, 'data-fk': 'sh', on: { input: function () { val = this.value.trim(); go2.disabled = !!was && idIn(val) === idIn(was); } } }), h('div', { cls: 'row', style: 'margin-top:8px' }, [go2 = btn(was ? '更換' : '連接', function (e) { if (!val) { toast('先貼上連結'); return; } call({ 'do': 'config', sheet_id: val }, e); }, 'pri', { disabled: !!was }), s.sheet_id ? btn('檢查', function (e) { call({ 'do': 'check' }, e); }) : null, s.sheet_id ? btn('現在同步', function (e) { call({ 'do': 'sync' }, e); }) : null, s.sheet_id ? btn('中斷連接', function () { ask('要中斷連接嗎', '試算表裡的內容會留著，只是不再同步', '中斷', function () { api({ action: 'sheet', 'do': 'config', sheet_id: '' }).then(function () { s.sheet_id = ''; s.name = ''; draw(); toast('已經中斷'); }, function (e) { toast(errText(e)); }); }); }, 'bad') : null]), out]));
    el.appendChild(h('section', { cls: 'box' }, h('div', { cls: 'fd', style: 'padding:0' }, [h('span', { cls: 'lb' }, ['自動同步', h('small', { text: '兩邊改了都會更新，大約一分鐘內' })]), sw(!!s.auto, '自動同步', function (v) { api({ action: 'sheet', 'do': 'config', auto: v }).then(function () { s.auto = v; draw(); toast(v ? '開好了' : '關掉了'); }, function (e) { toast(errText(e)); }); }, 'sa')])));
    el.appendChild(h('p', { cls: 'tail', text: '這一頁的動作按了就生效' }));
  }
  function logAt(a) { var s = /^\d{4}-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(a), z = function (n) { return (n < 10 ? '0' : '') + n; }, t; if (s) return +s[1] + '/' + +s[2] + ' ' + s[3]; t = new Date(a); return (t.getMonth() + 1) + '/' + t.getDate() + ' ' + z(t.getHours()) + ':' + z(t.getMinutes()); }
  /* 一筆紀錄寫什麼：機器人可以給 items[{name,from,to}]，或一筆一項的 what／old／new */
  function logWhat(x) {
    var L = x.items && x.items.length ? x.items : x.what && (x.old || x['new']) ? [{ name: x.what, from: x.old || '沒寫', to: x['new'] || '沒寫' }] : [], head = L.length && !(x.items && x.items.length) ? '' : x.what, k = 'lg' + x.id, more = L.length > 2 && !S.open[k];
    return (head ? [h('div', { text: head })] : []).concat((more ? L.slice(0, 2) : L).map(function (q) { return h('div', {}, [q.name + '：' + q.from, ' → ', h('span', { cls: 'to', text: q.to })]); }), L.length > 2 ? [h('button', { cls: 'lnk', type: 'button', 'aria-expanded': pressed(!more), 'data-fk': k, text: more ? '還有 ' + (L.length - 2) + ' 項' : '收起來', on: { click: function () { S.open[k] = more; draw(); } } })] : []);
  }
  function logView(el) {
    var box = h('section', { cls: 'box' }, [h('h2', { text: '最近的改動' })]);
    if (!S.log) { box.appendChild(h('p', { text: '載入中…' })); api({ action: 'log' }).then(function (r) { S.log = r.items || []; if (S.route === 'log') draw(); }, function (e) { var old = e.body && e.body.error === 'bad_action'; box.lastChild.textContent = old ? '機器人還沒更新到有紀錄的版本' : errText(e); box.lastChild.setAttribute('role', 'alert'); if (!old) box.appendChild(h('div', { cls: 'row', style: 'margin-top:10px' }, btn('再試一次', function () { S.log = null; draw(); }, '', { 'data-fk': 'lgretry' }))); }); }
    else if (!S.log.length) box.appendChild(h('p', { text: '還沒有人改過' }));
    else S.log.slice(0, S.logN || 10).forEach(function (x) { box.appendChild(h('div', { cls: 'lg' }, [h('div', { cls: 'a' }, logWhat(x).concat([h('small', { text: x.who + '　' + logAt(x.at) })])), x.undo ? btn('復原', function (e) { if (count()) { toast('先儲存或還原手上的改動，再來復原'); return; } busy(e.target, undo(x.id)); }) : null])); });
    if (S.log && S.log.length > (S.logN || 10)) box.appendChild(h('div', { cls: 'row', style: 'justify-content:center;margin-top:10px' }, btn('看更多（還有 ' + (S.log.length - (S.logN || 10)) + ' 筆）', function () { S.logN = (S.logN || 10) + 20; draw(); }, '', { 'data-fk': 'lgmore' })));
    el.appendChild(box);
    el.appendChild(h('section', { cls: 'box' }, [h('h2', { text: '備份設定' }), h('p', { text: '存成檔案，之後可以拿回來用。圖片、頻道和身分組不包含在匯入裡' }), h('div', { cls: 'row' }, [btn('匯出', function () {
      var t = {}; S.d.texts.forEach(function (x) { if (x.custom) t[x.key] = x.custom; }); var u = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'helper-settings', v: 1, values: S.d.main.values, texts: t }, null, 1)], { type: 'application/json' })), a = h('a', { href: u, download: 'helper-settings.json' }); document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
    }), btn('匯入', function () {
      var f = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', id: 'imp' }); document.body.appendChild(f);
      f.addEventListener('change', function () { var x = f.files[0]; document.body.removeChild(f); if (!x) return; if (x.size > 500000) { toast('這不是設定檔'); return; } var r = new FileReader(); r.onload = function () { imp(String(r.result)); }; r.readAsText(x); }); f.click();
    })])]));
  }
  function imp(s) {
    var d = null; try { d = JSON.parse(s); } catch (e) {} var r = M.importOf(d, S.d.main.values); if (!r) { toast('這不是設定檔'); return; }
    for (var k in r.values) S.v[k] = r.values[k];
    S.d.texts.forEach(function (t) { var x = d.texts && Object.prototype.hasOwnProperty.call(d.texts, t.key) && d.texts[t.key]; if (x && typeof x.title === 'string' && typeof x.body === 'string') { var L = {}; t['default'].buttons.forEach(function (b) { if (x.labels && typeof x.labels[b.id] === 'string') L[b.id] = x.labels[b.id]; }); var o = { title: x.title, body: x.body, labels: L }; if (!M.checkText(o, t.vars, t.required).length) S.tx[t.key] = o; } });
    touched(true); toast('讀好了，看過沒問題再按儲存');
  }
  function meView(el) {
    if (!S.me) { el.appendChild(none('還沒登記過', QQ ? '先在群裡打 /登记 登記倍率，就可以設定自己的' : '先在 Discord 登記倍率，就可以設定自己的')); return; }
    var m = S.me, c = m.color || autoCol(S.d.uid), av = asset(m.avatar);
    el.appendChild(h('div', { cls: 'mec' }, h('span', { cls: 'crewc flat', style: 'background-color:' + c }, [av ? h('img', { src: av, alt: '' }) : null, h('b', { text: S.d.name || '你的名字' })])));
    el.appendChild(h5('我的顏色')); el.appendChild(h('section', { cls: 'bx pad' }, [h('div', { cls: 'swt' }, PAL.map(function (x) { return h('button', { cls: 'dot', type: 'button', style: 'background:' + x, 'aria-label': '顏色 ' + x, 'aria-pressed': pressed(x === m.color), 'data-fk': 'mc' + x, on: { click: function () { m.color = x; touched(true); } } }); }).concat([color(c, '自己選顏色', null, function (v) { m.color = v; touched(true); })])), h('p', { cls: 'tail', text: QQ ? '班表上你那一格的顏色。當跑者時會用整組配色裡跑者的顏色' : '班表上你那一格的顏色。當跑者時會用 P1、P2 的藍色' })]));
    el.appendChild(h5('我的頭像')); el.appendChild(h('section', { cls: 'bx' }, upRow('avatar', m.avatar, function (id) { m.avatar = id; touched(true); })));
    if (!QQ) el.appendChild(h5('上班前怎麼叫我')); if (!QQ) el.appendChild(h('section', { cls: 'bx pad' }, [seg([['ping', '在頻道標記'], ['dm', '私訊'], ['both', '兩個都要'], ['off', '不用叫我']], m.remind.how, function (v) { m.remind.how = v; touched(true); }, 'mh', '提醒方式'), m.remind.how === 'off' ? null : h('div', { cls: 'fd', style: 'margin-top:8px' }, [h('span', { cls: 'lb', text: '提前幾分鐘' }), numBox({ l: '提前幾分鐘', u: '分', min: 5, max: 60, step: 5 }, m.remind.lead, 'ml', function (v) { m.remind.lead = v; touched(); })])]));
    if (S.d.attend !== false) AT.mine(el);
    if (PIG && S.d.bot && S.d.role !== 'admin') el.appendChild(h('p', { cls: 'tail', 'data-raw': '1', style: 'text-align:center;margin-top:18px', text: PG.state(S.d.bot) }));
  }
  function saveFile(name, text, type) { var u = URL.createObjectURL(new Blob([(type === 'text/csv' ? '\ufeff' : '') + String(text || '').replace(/^\ufeff/, '')], { type: type })), a = h('a', { href: u, download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); }
  var AT = window.HelperAttend({ h: h, btn: btn, sw: sw, seg: seg, sg: sg, numBox: numBox, S: S, h5: h5, none: none, api: api, get: getPart, draw: draw, toast: toast, busy: busy, dlg: dlg, ask: ask, errText: errText, save: saveFile, attendCount: function (n) { if (S.d && S.d.main && n != null) { S.d.main.stats = S.d.main.stats || {}; S.d.main.stats.attend = n; } } });
  var VIEW = { attend: function (el) { AT.view(el); }, text: textView, look: lookView, sheet: sheetView, log: logView, me: meView };

  /* ---------- 開始 ---------- */
  function gateView(t, s, retry, note, again) {
    S.d = null; bar.hidden = true; app.innerHTML = ''; app.removeAttribute('aria-busy');
    app.appendChild(h('div', { cls: 'gate' }, [PG ? h('span', { cls: 'deco', 'aria-hidden': 'true', style: 'display:block' }, h('img', { src: PG.pig('pig'), alt: '', style: 'width:100%' })) : h('span', { cls: 'deco', svg: ART.cake, 'aria-hidden': 'true', style: 'display:block' }), h('h1', { text: t }), h('p', { text: s }), retry ? btn(again ? '重新整理' : '再試一次', again || start, 'pri') : btn('貼上新的連結', function () { platGate(QQ ? 'qq' : 'dc'); }, 'pri'), btn('先看示範', function () { location.href = location.pathname + '?demo=' + (QQ ? 'qq' : PIG ? 'pig' : '1'); }),
      note ? h('p', { cls: 'gate-code', text: '代碼：' + note }) : null]));
  }
  function fail(e) {
    var g = GATE[e && e.code], o = errOf(e), byId = !token && /[?&]g=/.test(QS), miss = e instanceof Error && typeof window.HelperMiss === 'string' && window.HelperMiss;   // 有程式檔沒載到
    if (miss) { gateView('打不開設定', '有檔案沒載到（' + miss + '），可能是網路斷了。連上網路後重新整理一次', true, o.note, function () { location.reload(); }); return; }
    if (g && e.code === 'no_access' && e.msg) gateView(byId ? '你不在這個伺服器的名單裡' : '這個連結打不開這個伺服器的設定', e.msg.replace(/[。.]$/, '') + '。' + (byId ? '請伺服器的管理員確認你在名單裡' : HOW), false, o.note);
    else if (g) gateView(g[0], g[1], g[2], o.note);
    else gateView('打不開設定', errLine(o), true, o.note);
  }
  /* 小幫手套用改動後重讀：還沒儲存的改動留著，只換掉沒動過的 */
  function refresh() {
    return api().then(function (d) {
      if (!S.d) return; var dv = {}, tx = S.tx, sd = styDirty() ? S.sty : null, me = meDirty() ? S.me : null, r = S.route; dirtyV().forEach(function (k) { dv[k] = S.v[k]; });
      adopt(d); for (var k in dv) if (has(k)) S.v[k] = dv[k]; S.tx = tx; if (sd) S.sty = sd; if (me) S.me = me; S.route = r; S.log = null; AT.reset(); draw();
    })['catch'](function (e) { toast(errText(e), '知道了', function () {}); });
  }
  function mountAi() {
    if (window.HelperAI || !window.NekoAI) return;
    var demo = DEMO && window.HelperDemo.ai; if (DEMO && !demo) return; if (demo) demo(demoFn, who() === 'member' || who() === 'pig-member' ? 'member' : 'admin', QQ, PIG);
    window.HelperAI = window.NekoAI.mount({ base: DEMO ? '/helper-demo' : API, gid: function () { return S.gid; }, car: 1, skin: PIG ? 'pig' : '', link: function () { return token; }, dock: true, asks: QQ ? ['明天還缺誰', '為什麼有人沒排上', '跨日的班怎麼報', '圖片怎麼換顏色'] : null, api: DEMO ? function (p, q) { return demoFn(q.body); } : null, onApplied: refresh });
  }
  function load() {
    return api().then(function (d) {
      setTimeout(mountAi, 0); adopt(d); S.stale = false; S.route = location.hash.replace(/^#\/?/, ''); S.draft = d.role === 'admin' && !DEMO ? readDraft() : null; S.ask = asked() === false && !S.route; draw();
    });
  }
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no({ code: 'network' }); }; document.head.appendChild(s); }); }
  function names() { var a = [S.d && S.d.guild, S.d && S.d.name, S.v && S.v.qq_bot_title].concat(PIG && S.d && S.d.bot ? PG.held(S.d.bot) : []), m = S.d && S.d.main || {}, l = LOOK && LOOK.state(); if (l) a.push(l.ans.title, window.HelperLook.cleanTitle(l.step === 'title' ? l.q : '')); (m.people || []).concat(m.admins || [], PIG ? (m.channels || []).concat(m.roles || [], S.d.sheet || []) : []).forEach(function (p) { a.push(p.name); }); return a.filter(Boolean).map(String); }   // 這些字不轉簡體
  function who() { return DEMO === 'pig' ? /[?&]member=1(?:&|$)/.test(QS) ? 'pig-member' : 'pig' : DEMO === '1' ? 'admin' : DEMO; }
  function start() {
    if (DEMO === 'qq') useQQ();
    if (DEMO === 'pig') useSkin(true);
    if (DEMO) { script('./js/helper-demo-texts.js').then(function () { return script('./js/helper-demo.js'); }).then(function () { demoFn = window.HelperDemo(who()); S.gid = 'demo'; return ready; }).then(load)['catch'](fail); return; }
    token = readToken(); var j = token ? peek(token) : null, g = /[?&]g=([A-Za-z0-9_-]{1,100})(?:&|$)/.exec(QS);
    if (!token && !g) { pickPlat(); return; }
    if (j ? j.k !== 'dc' : ssGet('helper-qq') && !g) useQQ(); else { ssSet('helper-qq', ''); if (/[?&]skin=pig(?:&|$)/.test(QS) || (j || g) && lsGet(skinKey(j ? j.g : g[1])) === 'pig') useSkin(true); }
    if (token && !j) { ssSet(KEY, ''); fail({ code: 'link_bad' }); return; }
    if (j && j.e && +j.e * 1000 < Date.now()) { ssSet(KEY, ''); fail({ code: 'link_expired' }); return; }
    S.gid = j ? (QQ && j.g ? 'qqg_' : '') + String(j.g || '') : g ? g[1] : '';   // QQ 的連結只帶群代號，機器人那邊認的是 qqg_ 開頭
    if (S.gid && QQ) { ready.then(load)['catch'](fail); return; }
    if (S.gid) { load()['catch'](fail); return; }
    myGuilds();
  }
  /* 沒帶連結：先選 QQ 或 Discord。Discord 登入回來（?plat=dc）就直接找伺服器，還是沒登入才停在這頁，不會一直轉圈 */
  function pickPlat() {
    var m = /[?&]plat=(qq|dc)(?:&|$)/.exec(QS), back = m && m[1] === 'dc' && /[?&]in=1(?:&|$)/.test(QS);
    if (back) { myGuilds(function () { platGate('dc', '沒有登入成功，再按一次試試'); }); return; }
    platGate(m ? m[1] : '');
  }
  function platGate(at, note) {
    S.d = null; bar.hidden = true;
    window.HelperGate.show(app, { at: at, note: note, pig: function (n) { return './img/pig/' + n + '.webp'; }, go: function (t) { ssSet(KEY, t); start(); },
      dc: function () { myGuilds(function () { location.href = API + '/auth/discord?r=' + encodeURIComponent('/helper.html?plat=dc&in=1'); }); } });
  }
  function myGuilds(login) {
    net('/car/me').then(function (r) {
      var G = (r.guilds || []).filter(function (x) { return x && !/^qqg_/.test(String(x.gid)); }); if (!G.length) { fail({ code: 'link_missing' }); return; }
      if (G.length === 1) { S.gid = String(G[0].gid); return load(); }
      app.innerHTML = ''; app.appendChild(h('div', { cls: 'gate' }, [h('h1', { text: '要設定哪一個' }), h('p', { text: '選一個伺服器' })].concat(G.map(function (x) { return h('p', {}, btn(x.name || '沒有名字的伺服器', function () { S.gid = String(x.gid); load()['catch'](fail); })); }))));
    })['catch'](function (e) { if (login && e && (e.code === 'need_login' || e.status === 401)) login(); else fail(e); });
  }
  if (window.MutationObserver) { var wide = ''; new MutationObserver(function () { var w = document.body.classList.contains('nka-on') ? '1' : ''; if (w !== wide) { wide = w; S.watch.forEach(function (f) { f(); }); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }   // 小幫手打開後版面變窄，預覽圖重新縮放
  var rz = null; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (S.ask || /^(look|call)$/.test(S.route)) S.watch.forEach(function (f) { f(); }); }, 150); });
  start();
})();
