/* PRO SEK"AI"（hi.html，網址 /prosekai）：獨立的 AI 聊天頁。後端是自架 Worker 的 /hi/*（worker/src/hi.js），回答在那邊跑完並存檔，
   這頁只是「看著它長出來」：斷線、重新整理、換到別的對話都不影響回答，回來用 /stream 接續。
   - 送出後的回應是 SSE：start、text、step、think、source、file、team、music、call、title、done、error；沒收到 done／error 就斷了 → 自動接續。
   - call：要用站上計算引擎與本機持卡的工具，在這頁的隱藏 iframe（js/hibridge.js）跑完再 POST 回去。
   - 回答一律經 js/himd.js 跳脫後才進 innerHTML；其他文字都用 textContent。
   - 角色與年級（年級＝模型）：主題、頭像、選擇器在 js/hichar.js；招呼與範例由 GET /hi/chars 給。換角色＝開新對話，換年級留在原對話。
   - 播歌：音符面板、播放列、歌曲卡片都在 js/himusic.js，這裡只接上。
   - page_read、page_act、open_feedback 不進橋接：只有送出這則訊息的分頁（TAB）會收到。前兩支在小窗裡轉給母頁（js/hipage.js），全頁回說明；後一支打開「給站長」（js/hifb.js）。
   - 小窗（dk）：本站右下角把這頁放進 iframe（/prosekai?dock=1）。清單一律用抽屜、換對話不加歷史、登入由母頁整頁導走，其餘跟全頁同一份。
   - 介面字串的翻譯沿用 js/i18n.js（DOM 上換字）；使用者與 AI 的內容掛 translate="no"，裡面的介面字（複製鈕、步驟）先用 T() 翻好再放。
   相容舊 iPad Safari：不用 .at()、??=、lookbehind、<dialog> 之類；沒有 ReadableStream 就等整段收完再畫。 */
import * as H from '/js/hichar.js?v=e6ca4041f8';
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

  var ROOT = document.documentElement, DK = ROOT.classList.contains('dk'), WIDE = DK ? { matches: false } : window.matchMedia ? matchMedia('(min-width:860px)') : { matches: true };
  var SITE = 'https://project-sekai-center.com', ASSET = /^https:\/\/storage\.(?:sekai\.best|pjsk\.moe)$/;   // 檔案與圖片只認本站與站上素材頁在用的兩個主機（跟 hi.html 的 CSP 一致）
  var BRAND = 'PRO SEK"AI"';
  var me = null, chats = [], cur = '', live = null, files = [], sending = false, booting = true, queued = false, stick = true, blobs = {}, openSeq = 0;

  /* 這次開頁的代號，只放記憶體（放 sessionStorage 的話，複製分頁會拿到同一個）：後端靠它只叫送出的那個分頁操作頁面 */
  var TAB = ''; try { crypto.getRandomValues(new Uint8Array(16)).forEach(function (b) { TAB += (b + 256).toString(16).slice(1); }); } catch (e) {}
  var dock = null, dockP = null, shown = !DK, later = '', V = null, viewP = null, showP = null;   // dock：跟母頁講話（js/hipage.js）；shown：小窗開著；later：母頁帶來、還沒放進輸入框的字；V：js/hiview.js

  /* iPad 主畫面 App 的視窗比螢幕小：左上角有系統的控制鈕，讓位。鍵盤會改變高度，打字時不重判 */
  function winCtl() {
    var a = document.activeElement; if (DK || (a && /^(INPUT|TEXTAREA)$/.test(a.tagName))) return;
    var st = navigator.standalone === true || (!!window.matchMedia && matchMedia('(display-mode: standalone)').matches), S = screen, lo = Math.min(S.width, S.height), hi = Math.max(S.width, S.height), w = innerWidth, t = innerHeight;
    ROOT.classList.toggle('win-ctl', st && navigator.maxTouchPoints > 1 && /iPad|Macintosh/.test(navigator.userAgent) && !((w === lo && t > hi - 60) || (w === hi && t > lo - 60)));
  }
  winCtl(); window.addEventListener('resize', winCtl);

  /* ---------- 小工具 ---------- */
  var I18 = null;
  function T(s) { try { return I18 ? I18.tr(s) : s; } catch (e) { return s; } }
  function latin() { return /^(en|ja)$/.test(I18 ? I18.currentLang() : ''); }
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
    if (k === 'stop') { ['x', 'y'].forEach(function (a) { p.setAttribute(a, 7); }); ['width', 'height'].forEach(function (a) { p.setAttribute(a, 10); }); p.setAttribute('rx', 2); p.setAttribute('class', 'fill'); } else p.setAttribute('d', ICON[k] || k);
    if (k === 'more') p.setAttribute('stroke-width', 3);
    s.appendChild(p); return s;
  }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB'; }
  function extOf(name) { var m = /\.([A-Za-z0-9]{1,8})$/.exec(name || ''); return m ? m[1].toLowerCase() : ''; }
  function store(area, k, v) { try { var s = window[area]; if (v === undefined) return s.getItem(k) || ''; if (v) s.setItem(k, v); else s.removeItem(k); } catch (e) {} return ''; }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function warn(t, label, fn) {   // label、fn：能一鍵解決的（登入、改用一年生）附一顆鈕
    var W = $('warn'), b = W.querySelector('.btn'); if (b) W.removeChild(b);
    $('warnT').textContent = t || ''; W.hidden = !t;
    if (label) W.insertBefore(h('button', { type: 'button', 'class': 'btn sm', on: { click: function () { warn(''); fn(); } } }, label), $('warnX'));
  }
  function flag(k, on) { ROOT.classList.toggle(k, on); }
  function tri() { return h('span', { 'class': 'tri', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')); }
  function say(t) { $('say').textContent = ''; setTimeout(function () { $('say').textContent = t; }, 60); }

  /* ---------- 後端 ---------- */
  function fail(status, d) {
    var code = (d && d.error) || 'http_' + status;
    var m = (d && d.message) || (status === 429 ? '目前使用人數較多，請稍後再試。' : status >= 500 ? '非常抱歉，伺服器目前發生問題。請稍後再試。' : F('非常抱歉，發生錯誤（{0}）。請稍後再試。', status));
    return Object.assign(new Error(m), { status: status, code: code, reset: (d && d.reset_at) || null });
  }
  function netErr() { return Object.assign(new Error(navigator.onLine === false ? '目前沒有網路連線。請確認網路後再試。' : '非常抱歉，目前無法連線到伺服器。請稍後再試。'), { status: 0, code: 'network' }); }
  async function raw(path, o) {
    o = Object.assign({ credentials: 'include' }, o);
    try { return await fetch(API + path, o); } catch (e) { if (e && e.name === 'AbortError') throw e; throw netErr(); }
  }
  async function bad(r, path) { var d = null; try { d = await r.json(); } catch (e) {} var er = fail(r.status, d); if ((path || '/hi/').indexOf('/hi/') === 0 && (r.status === 401 || er.code === 'no_access')) gate(er); return er; }
  async function api(path, method, body, headers) {
    var o = { method: method || 'GET', headers: headers || {} }, tm = 0;
    if (window.AbortController) { var c = new AbortController(); o.signal = c.signal; tm = setTimeout(function () { c.abort(); }, headers ? 180000 : 25000); }
    if (body !== undefined) { if (headers) o.body = body; else { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); } }
    try {
      var r = await raw(path, o);
      if (!r.ok) throw await bad(r, path);
      return r.status === 204 ? null : await r.json();
    } catch (e) { throw e && e.status !== undefined ? e : netErr(); } finally { clearTimeout(tm); }
  }

  /* ---------- 自己的金鑰（js/hikeys.js，用到才載） ----------
     有沒有在用只看瀏覽器裡的 hi-byok。在用而模組載不到時一律擋下，不可以默默改用本站額度。 */
  var HK = null, KEYS = null, keysP = null;
  function own() { return KEYS ? !!KEYS.state() : ['sessionStorage', 'localStorage'].some(function (a) { var s = store(a, 'hi-byok'); return s && !/"on":""/.test(s); }); }   // 看不懂的內容也算有在用：載了模組再說，寧可擋下
  function kept1() { return KEYS ? KEYS.any() : !!(store('sessionStorage', 'hi-byok') || store('localStorage', 'hi-byok')); }
  function oops(code, m) { return Object.assign(new Error(m), { status: 0, code: code }); }
  var OFF = '目前暫時不能用自己的金鑰，請稍後再試。';
  function loadKeys() {
    return keysP || (keysP = import('/js/hikeys.js?v=2cbc09f149').then(function (m) { HK = m; KEYS = m.createKeys({ api: api, t: T, onChange: ownDraw }); ownDraw(); return KEYS; }, function () { keysP = null; throw oops('keys', '金鑰設定載入失敗，請重新整理'); }));
  }
  async function openKeys(id) {   // 後端不支援時不開放加入；已經有的還是能打開，才能刪除或換回本站額度
    drawer(false);
    try { if (me && !await able() && !kept1() && !own()) throw oops('keys_off', OFF); (await loadKeys()).open(typeof id === 'string' ? id : ''); } catch (e) { warn(e.message); }
  }
  /* 後端認不認得自備金鑰（/hi/me 的 byok）。前後端各自部署，舊後端會忽略金鑰、照樣用本站額度回答。沒看到就再問一次：可能剛更新好 */
  async function able() { if (me && me.byok !== 1) await loadMe().catch(function () {}); return !!me && me.byok === 1; }
  var ownWas = null;
  function ownDraw() {
    var k = KEYS && KEYS.state(), id = k ? k.provider : ''; $('ownS').textContent = k ? k.name : '';
    if (ownWas !== null && !ownWas !== !id && files.length) { files = []; drawFiles(); warn('換了額度來源，請重新附加檔案'); }   // 兩邊的附檔方式不同：本站額度先上傳，自己的金鑰跟著問題送
    ownWas = id;
    $('seen').textContent = F(T('對話會送到 {0} 處理，請勿輸入個人資料'), k && !k.lost ? T(k.vendor) : 'Anthropic');
    if (me) usage(); else button();
  }
  async function myKey() {   // 這次要帶的金鑰；用本站額度時是 null。在用卻拿不到、或後端不支援就丟錯
    if (!own()) return null;
    await loadKeys(); if (!own()) return null;
    var w = KEYS.wire(who.grade); if (!w) throw oops('keys_lost', '找不到你選的金鑰，請重新加入或改用本站額度。');
    if (!await able()) throw oops('keys_off', OFF);
    return w;
  }
  async function withKey(b, v) {   // 每次送出都重新取：換了供應商或年級，重做時用新的
    var w = await myKey(); if (w) { b.byok = w; v.paid = true; }
    return pack(b);
  }
  /* 要送出的字裡有存在這台裝置的金鑰（哪一家都算，正在用本站額度也算）：擋下。後端只知道這次帶的那一把，所以在這裡比對 */
  async function noKey(list) {
    if (!kept1()) return;
    await loadKeys(); if (list.some(function (s) { return KEYS.leak(s); })) throw oops('key_in_text', '訊息或附檔裡有你的金鑰，已經擋下來沒有送出。請刪掉再送。');
  }
  /* 重試沒有用、要改設定才會好的錯誤：[按鈕, 動作] */
  function fixKey(code, id) {
    return code === 'region' ? ['選其他供應商', function () { openKeys(''); }] : /^(bad_key|bad_byok|no_credit|spend_limit|no_permission|no_model)$/.test(code) ? ['檢查金鑰', function () { openKeys(id); }] : null;
  }
  function keyMsg(code) { return HK && HK.ERRORS.some(function (x) { return x.code === code; }) ? HK.explain(code, T) : ''; }

  /* ---------- 登入、沒權限、連不上 ---------- */
  function login() { gate({ status: 401, guest: true }); }   // 訪客自己要登入：還能回去繼續用
  function authUrl(p, back) { return API + '/auth/' + p + '?r=' + encodeURIComponent(back || location.pathname + (LOCAL ? location.search : '') + location.hash); }
  function auth(p, back) {   // Discord、Google 不給內嵌：小窗由母頁整頁導走
    if (DK) { store('sessionStorage', 'hi-dock-open', '1'); toDock('auth', { p: p }); } else location.href = authUrl(p, back);
  }
  function authBtn(p, cls, t) { return DK ? h('button', { type: 'button', 'class': cls, on: { click: function () { auth(p); } } }, t) : h('a', { 'class': cls, href: authUrl(p) }, t); }
  function quick(cls) { return DK && h('button', { type: 'button', 'class': cls, on: { click: function () { toDock('quick', { q: $('text').value.trim().slice(0, 300) }); } } }, '快速回答（不用 AI）'); }
  function gate(er) {
    stopView(); me = null; flag('at', true); flag('gate', true); drawer(false);
    var box = h('div', { 'class': 'mid' });
    if (er.status === 401) {
      var msg = h('p', { 'class': 'err', role: 'alert' });
      var u = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: 20, placeholder: '帳號', 'aria-label': '帳號' });
      var p = h('input', { type: 'password', autocomplete: 'current-password', maxlength: 64, placeholder: '密碼', 'aria-label': '密碼' });
      box.appendChild(h('h2', null, er.guest ? '登入' : '登入後開始'));
      box.appendChild(h('div', { 'class': 'login' },
        authBtn('discord', 'btn pri', '用 Discord 登入'), authBtn('google', 'btn', '用 Google 登入'),
        h('details', null, h('summary', null, '用帳號密碼'), h('form', { on: { submit: async function (e) {
          e.preventDefault(); msg.textContent = '';
          try {
            var r = await raw('/auth/password/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u.value.trim().toLowerCase(), password: p.value }) }), d = null;
            if (!r.ok) { try { d = await r.json(); } catch (x) {} throw r.status === 429 ? new Error('嘗試次數太多，請 15 分鐘後再試') : fail(r.status, d); }
            p.value = ''; toDock('me'); boot();
          } catch (x) { msg.textContent = x.message; }
        } } }, u, p, h('button', { type: 'submit', 'class': 'btn' }, '登入'), msg)), er.guest && h('button', { type: 'button', 'class': 'more1', on: { click: boot } }, '先不登入')));
    } else if (er.code === 'no_access') box.appendChild(h('h2', null, '這個帳號目前無法使用'));
    else { box.appendChild(h('h2', null, er.message)); box.appendChild(h('button', { type: 'button', 'class': 'btn', on: { click: boot } }, '重試')); }
    if (DK) box.appendChild(quick('more1'));
    clear($('msgs')).appendChild(box); title(''); clear($('list'));
  }
  /* 額度：訪客與登入者只看剩幾成，管理員沒有上限、看花費。用完了就在輸入框上方說明何時恢復，舊對話照樣能看 */
  function day(t) { var d = new Date(t + 288e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); }   // 台灣時間
  function usage() {
    var guest = me.kind === 'guest', k = KEYS && KEYS.state(), b = own() ? '' : me.block, at = me.block_reset ? day(me.block_reset) : '';
    $('name').setAttribute('translate', guest ? 'yes' : 'no'); $('name').textContent = guest ? '訪客' : me.name || '';
    $('use').textContent = k ? k.lost ? k.name : F(T('使用你的 {0} 金鑰'), k.name) : me.kind === 'admin' ? F('本月 US${0}・全站 US${1}', (+me.spent_month || 0).toFixed(2), (+me.site_month || 0).toFixed(2)) : me.reset_at ? F('剩約 {0}%・{1} 重置', me.left_pct, day(me.reset_at)) : F('剩約 {0}%', me.left_pct);
    $('join').hidden = !guest; $('lim').hidden = !b;
    $('limT').textContent = !b ? '' : b === 'cap_guest' ? (store('localStorage', 'hi-seen') ? '試用額度用完了，登入後每月都有額度' : '這個網路的試用額度用完了，登入後每月都有額度') : b === 'cap_guest_day' ? '今天的試用額度用完了，登入後每月都有額度' : b === 'cap_qq' ? 'QQ 帳號的試用額度用完了，綁定 Discord 後每月都有額度' : at ? F(b === 'cap_user' ? '這個月的額度用完了，{0} 恢復' : '全站這個月的額度用完了，{0} 恢復', at) : me.block_message || '';
    // 同一個網路共用一份試用額度：沒問過的人一來就被擋，要說清楚原因
    $('limB').hidden = !/^cap_(guest|qq)/.test(b || ''); $('limB').textContent = b === 'cap_qq' ? '綁定 Discord' : '登入';   // 全站用完時登入也沒用
    button();
  }
  async function loadMe() { me = await api('/hi/me'); usage(); }
  /* 送出前被擋下：額度用完畫在輸入框上方；放不下就給一顆改用一年生重送的鈕；其他照原句顯示 */
  function refuse(e, again, text) {
    if (e.code === 'keys_lost') { warn(e.message, '檢查金鑰', openKeys); return; }
    if (e.code === 'keys_off') { warn(e.message, own() && KEYS && '改用本站額度', function () { KEYS.use(''); }); return; }
    var km = own() && keyMsg(e.code); if (km) { var fx = fixKey(e.code, KEYS.state() && KEYS.state().provider) || []; warn(km, fx[0], fx[1]); return; }
    if (me && /^cap_(guest|guest_day|qq|user|month)$/.test(e.code)) { me.block = e.code; me.block_reset = e.reset; me.block_message = e.message; if (/^cap_(guest|qq|user)$/.test(e.code)) me.left_pct = 0; usage(); return; }
    if (e.code === 'grade_too_big' && again) warn(e.message, '改用一年生', function () { first(); again(); });
    else if (e.code === 'cap_chat') warn(e.message, '開新對話', function () { carry($('text').value || text); go(''); });
    else if (e.code === 'login_files' || (e.code === 'too_many' && me && !me.upload)) warn(e.message, '登入', login);
    else warn(e.message);
  }
  function carry(t) { if (t && !store('sessionStorage', 'hi-draft:new')) { store('sessionStorage', 'hi-draft:new', t); store('sessionStorage', draftKey(), ''); } }   // 還沒送的字帶到新對話；附檔本來就留在輸入框
  function first() { pref.grade = who.grade = 1; chats.forEach(function (c) { if (c.id === cur) c.grade = 1; }); pick.set(who); }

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
    var L = clear($('list')), day = new Date(), q = $('find').value.trim().toLowerCase(), sec = ''; day.setHours(0, 0, 0, 0);
    var t0 = day.getTime();
    chats.forEach(function (c) {
      if (q && (c.title || T('新對話')).toLowerCase().indexOf(q) < 0) return;
      var t = ms(c.updated_at), s = t >= t0 || !t ? '今天' : t >= t0 - 864e5 ? '昨天' : '更早';
      if (s !== sec) { sec = s; L.appendChild(h('h2', null, s)); }
      L.appendChild(row(c));
    });
    if (q && !L.firstChild) L.appendChild(h('p', null, '沒有符合的對話'));
  }
  function row(c) {
    var on = c.id === cur, name = c.title || T('新對話');
    var r = h('div', { 'class': 'row' + (on ? ' on' : '') });
    function normal() {
      clear(r); r.className = 'row' + (on ? ' on' : '');
      r.appendChild(h('span', { 'class': 'hc-ava', 'data-char': H.getChar(c.char).code, 'data-s': 'still', 'aria-hidden': 'true' }, h('i')));
      r.appendChild(h('button', { type: 'button', 'class': 'go', translate: 'no', title: name, 'aria-current': on ? 'page' : null, on: { click: function () { drawer(false); if (fbUp) fbUp.close(true); if (c.id !== cur) go(c.id); } } }, name));
      if (c.busy || (live && live.chat === c.id)) r.appendChild(h('span', { role: 'img', 'aria-label': '回答中' }, tri()));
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
  function title(t) { $('title').textContent = t || BRAND; document.title = t ? t + ' – ' + BRAND : BRAND; }
  function drawer(on) {   // 手機的滑出面板
    var a = $('app'), was = a.classList.contains('open'); if (on === was) return;
    a.classList.toggle('open', on); $('menu').setAttribute('aria-expanded', on);
    if (on) { $('main').setAttribute('inert', ''); $('close').focus(); } else { $('main').removeAttribute('inert'); if (was) $('menu').focus(); }
  }
  // 平板開著面板轉橫：變成固定側欄，要把主畫面的 inert 解開，不然整頁按不動（舊 Safari 只有 addListener）
  if (WIDE.addListener) WIDE.addListener(function () { drawer(false); });
  function side(on) {   // 清單鈕：手機開關面板，電腦收合側欄（記在本機）
    if (!WIDE.matches) { drawer(on); return; }
    flag('slim', !on); store('localStorage', 'hi-side', on ? '' : '0'); $(on ? 'close' : 'menu').focus();
  }

  /* ---------- 換對話 ---------- */
  function idOf() { var m = /^#c=([\w-]{1,64})$/.exec(location.hash); return m ? m[1] : ''; }
  var depth = (history.state && history.state.n) || 0;   // 這頁自己往歷史裡加了幾筆，返回本站時要一次跳過
  function go(id) {   // 小窗不加歷史：iframe 的歷史會混進整個分頁，返回手勢就關不掉小窗
    if (idOf() !== id) history[DK ? 'replaceState' : 'pushState']({ n: DK ? 0 : ++depth }, '', id ? '#c=' + id : location.pathname + location.search); show(id);
  }
  function aim() { if (!TOUCH && shown && !(fbUp && fbUp.isOpen)) $('text').focus(); }   // 小窗關著時不搶焦點
  function keepId() { if (DK) store('sessionStorage', 'hi-dock-c', cur); }   // 母頁換頁重開小窗時接著看這個對話
  function draftKey() { return 'hi-draft:' + (cur || 'new'); }
  function stopView() {   // 只是不看了，後端照樣跑完
    if (VO) VO.off(live);
    if (live) { var id = live.chat; live.off = true; if (live.ctrl) live.ctrl.abort(); live = null; chats.forEach(function (c) { if (c.id === id) c.busy = true; }); poll(); }
    button();
  }
  async function show(id) {
    var seq = ++openSeq, box = $('msgs');
    stopView(); warn(''); cur = id; keepId(); stick = true; pin = padded = null; $('down').hidden = true;
    $('text').value = store('sessionStorage', draftKey()); grow();
    var c = chats.filter(function (x) { return x.id === id; })[0];
    if (!id) cast({ char: who.char, grade: pref.grade }); else if (c) cast(c);
    title(c && c.title); drawList(); clear(box);
    if (!id) { at(false); runs(); wake(hero); aim(); return; }
    at(true);
    var w = h('div', { 'class': 'st' }, tri(), h('span', null, '載入中')), tm = setTimeout(function () { box.appendChild(w); }, 250);
    try {
      var d = await api('/hi/chats/' + id);
      if (seq !== openSeq) return;
      clearTimeout(tm); clear(box); title(d.title); cast(d); draw(d);
      if (d.busy) follow(); else { button(); if (!box.firstChild) { at(false); wake(hero); } }   // 建了對話但第一句沒送成
      aim();
    } catch (e) {
      clearTimeout(tm); if (seq !== openSeq || !me) return;
      if (e.status === 404) { go(''); warn('找不到這個對話'); return; }
      clear(box).appendChild(note(e.message, true, '重試', function () { show(id); }));
    }
  }
  function draw(d, hold) {
    var v = null;
    (d.msgs || []).forEach(function (m) { if (m.role === 'user') $('msgs').appendChild(userEl(m)); else { v = ansEl(m); $('msgs').appendChild(v.el); } });
    if (v) { wake(v.ava); if (v.m.state === 'error') v.ava.setState('error'); }
    if (v && v.el === $('msgs').lastChild && (hold || (v.m.parts || []).some(function (p) { return p.t === 'chart'; }))) pinTo(v); else { pin = null; stick = true; bottom(); }   // 有圖：從那則問題開始看
  }
  /* 空白 ↔ 對話中：版面由 html.at 決定，輸入框從舊位置滑到新位置 */
  function at(on) {
    if (ROOT.classList.contains('at') === on) return;
    var D = $('dock'), was = D.offsetHeight, y = D.getBoundingClientRect().top;
    flag('at', on); y -= D.getBoundingClientRect().top;
    if (was && y && D.animate && !STILL.matches) D.animate([{ transform: 'translateY(' + y + 'px)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  /* ---------- 角色與年級 ----------
     who：畫面上這個對話的角色與年級；pref：使用者上次選的（記在本機），開新對話用。沒選過就用站上的推角，再沒有就是 miku */
  var GRADE = 2, pref = { char: ROOT.getAttribute('data-char'), grade: +store('localStorage', 'hi-grade') || GRADE }, who = { char: pref.char, grade: pref.grade };
  var hero = H.createAvatar($('ava'), { id: who.char }), awake = hero;
  var pick = H.createCharPicker({ mount: $('pick'), value: who, t: T, onChange: function (v) {
    pref = { char: v.char, grade: v.grade }; store('localStorage', 'hi-char', v.char); store('localStorage', 'hi-grade', String(v.grade));
    if (!v.charChanged) { who.grade = v.grade; chats.forEach(function (c) { if (c.id === cur) c.grade = v.grade; }); return; }
    if (!cur) { cast(v); return; }
    carry($('text').value); who.char = v.char; go('');   // 設定卡在系統提示裡，換人就是另一個對話
  } });
  function cast(c) {   // 沒有角色的是最早期的對話：當作 miku、三年生
    var x = H.getChar(c.char || 'miku'), moved = x.code !== hero.el.getAttribute('data-char') || !$('hello').firstChild;
    who = { char: x.code, grade: +c.grade || (c.char ? GRADE : 3) }; pick.set(who);
    store('sessionStorage', 'hi-now', cur ? cur + '|' + x.code : '');   // 重新整理時 hi.html 開頭先套對的顏色
    H.applyTheme(x.code); hero.setChar(x.code); if (M) M.setChar();
    if (moved) scene();
  }
  function scene() {   // 空白畫面：這位角色的招呼與話題
    var x = H.getChar(who.char), E = clear($('eg'));
    $('hello').textContent = T(x.hello); here(); x.asks.forEach(function (q) { E.appendChild(h('button', { type: 'button' }, T(q))); }); runs();
    $('text').placeholder = F(T('問 {0} 任何世界計畫的事'), latin() ? x.code[0].toUpperCase() + x.code.slice(1) : x.code);   // 「Ask an anything」看起來像文法錯
    if (!STILL.matches && E.animate) [$('hello'), E].forEach(function (e) { e.animate([{ opacity: 0 }, { opacity: 1 }], 250); });
  }
  /* 不經過 AI 的查詢，按了直接送出；有最近用過的就換成最近三個 */
  function runs() {
    var l = []; try { l = JSON.parse(store('localStorage', 'hi-recent') || '[]').filter(function (x) { return typeof x === 'string' && x[0] === '/'; }).slice(0, 3); } catch (e) {}
    Array.prototype.slice.call($('eg').querySelectorAll('.run')).forEach(function (b) { $('eg').removeChild(b); });
    $('eg').appendChild(h('i', { 'class': 'run' })); (l.length ? l : ['/今天', '/榜線', '/我的排名']).forEach(function (c) { $('eg').appendChild(h('button', { type: 'button', 'class': 'run', translate: 'no' }, c)); });
  }
  /* 小窗：最前面放跟目前這一頁有關的範例，看得出它能讀、能操作這一頁。按了只放進輸入框 */
  function here() {
    if (!DK) return;
    var E = $('eg'), p = dock && dock.env ? dock.env.page : '', l = ['這一頁怎麼用']; if (p === 'car') l.unshift('我接下來的班'); else if (/^(songs|cards|cardlib|art|gacha|rate|bonuscards|borderdb|fixtures|costumes|materials|tut|qa|calendar)$/.test(p)) l.push('幫我在這一頁篩選'); else if (p === 'calc') l.push('幫我在這一頁計算');
    Array.prototype.slice.call(E.querySelectorAll('.here')).forEach(function (b) { E.removeChild(b); });
    l.reverse().forEach(function (q) { E.insertBefore(h('button', { type: 'button', 'class': 'here' }, T(q)), E.firstChild); });
  }
  /* 招呼與話題。記一份在本機：下次一開就有，不必等。這些只有中文，英日介面用 js/hichar.js 通用的那組（詞典有） */
  function useChars(d) { if (d && d.chars && !latin()) { H.setCharData(d.chars); scene(); } }
  function loadChars() {
    var old = store('localStorage', 'hi-chars'), got = api('/hi/chars').then(function (d) { var s = JSON.stringify(d); if (s !== old) { useChars(d); store('localStorage', 'hi-chars', s); } }, function () {});
    try { if (old) { useChars(JSON.parse(old)); return null; } } catch (e) {}
    return got;
  }

  /* 頭像的動作：只有最新一則（空白時是中間那個大的）會動，其餘靜止 */
  var STILL = window.matchMedia ? matchMedia('(prefers-reduced-motion:reduce)') : { matches: false }, beat = null;
  var eye = window.IntersectionObserver ? new IntersectionObserver(function (l) { l.forEach(function (e) { if (awake.el === e.target) awake.pause(!e.isIntersecting); }); }) : null;   // 捲出畫面就停
  function rest(a) { if (beat) a.setState('nod', beat); else a.setState('idle'); }   // 正在播這位角色的歌就跟著點頭
  function wake(a) {
    if (awake !== a) { if (awake !== hero) awake.setState('still'); if (eye) eye.unobserve(awake.el); }
    awake = a; a.pause(false); rest(a); if (eye) eye.observe(a.el);
  }
  $('ava').addEventListener('click', function () { hero.hop(); });

  /* ---------- 播歌 ---------- */
  var M = null, music = null;
  function loadMusic() {
    return music || (music = Promise.all([import('/js/himusic.js?v=d0146c3cd5'), stamps()]).then(function (got) {
      M = got[0].createMusic({ mount: $('mu'), getChar: function () { return H.getChar(who.char).id; }, api: { tr: T, say: say, incoming: !DK, onPlay: function (on) { if (VO) VO.music(on); if (DK) toDock('music', { on: on }); } }, onBeat: function (b) { beat = b; var s = awake.el.getAttribute('data-s'); if (s === 'idle' || s === 'nod') rest(awake); } });
      $('add').parentNode.insertBefore(M.button, $('file').nextSibling);
      if (window.MutationObserver) new MutationObserver(keep).observe($('mu'), { childList: true });   // 播放列出現會把訊息往上推
      if (DK) ap();   // 小窗：卡片上的播放交給站上播放器
      return M;
    }, function () { music = null; return null; }));
  }
  /* js/aplay.js：AI 操作播放器，與「下一首」這種直接做、不送 AI 的指令。開始打字才載 */
  var A = null, apP = null, skip = '';
  function ap() { return apP || (apP = import('/js/aplay.js?v=e669eaff5a').then(function (m) { return (A = m.forHi({ dock: DK, music: loadMusic, self: function () { return H.getChar(who.char).id; }, tr: T })); }, function () { apP = null; return null; })); }
  function direct(t) {   // 認得就當場做掉，回 true。這則只在畫面上，不進對話紀錄、不送出去
    var z = $('msgs').lastChild; if (M) M.unlock();
    var p = A && t !== skip && !files.length && !sending && A.direct(t, !!live || !!(z && z._m && z._m.state === 'max')); if (!p) return false;   // 回答寫到一半的「繼續」是要 AI 接著寫
    if ($('text').value === t) { $('text').value = ''; edited(); }
    p.then(function (r) {
      if (!r) { skip = t; if (!$('text').value) { $('text').value = t; edited(); submit(); } return; }
      at(true); $('msgs').appendChild(h('div', { 'class': 'm new' }, h('div', { 'class': 'u' }, h('div', { 'class': 'q', translate: 'no' }, t)), h('div', { 'class': 'note', role: 'status' }, h('span', { translate: 'no' }, A.say(r)), h('small', null, '直接執行，沒有用到 AI 額度')))); pin = null; bottom(); button();
    });
    return true;
  }
  /* ---------- 語音（js/hivoice.js）：唸回答、用說的輸入 ---------- */
  var VO = null, voP = null;
  function loadVoice() {
    return voP || (voP = import('/js/hivoice.js?v=8a11fbcca3').then(function (m) {
      return (VO = m.mount({ T: T, h: h, ic: ic, raw: raw, DK: DK, dock: toDock, warn: warn, edited: edited, drawer: drawer, text: $('text'), sw: $('sw'), side: $('own'), cur: function () { return cur; }, music: function () { return M; }, lang: function () { return I18 ? I18.currentLang() : 'zh-TW'; }, shown: function () { return shown && !document.hidden; } }));
    }, function () { voP = null; return null; }));
  }
  function musicEl(p) { var e = h('div', { 'class': 'mus' }); loadMusic().then(function (m) { if (!m) return; e.appendChild(m.renderCard(p)); keep(); }); return e; }

  /* ---------- 訊息 ---------- */
  function fileUrl(id) { return API + '/hi/files/' + encodeURIComponent(id); }
  function card(f) {
    var a = h('a', { 'class': 'fc', href: fileUrl(f.id), target: '_blank', rel: 'noopener', download: f.name, translate: 'no', title: f.name });
    a.appendChild(h('span', { 'class': 'ex', 'aria-hidden': 'true' }, extOf(f.name).slice(0, 4) || 'file')); a.appendChild(h('span', { 'class': 'n' }, h('b', null, f.name), h('small', null, size(f.size)))); a.appendChild(ic('down'));
    return a;
  }
  // mine：使用者自己附的檔。後端不能再下載（Anthropic 只給下載它產生的檔案），所以卡片不是連結；圖片只有這次開著頁面時有本機那份可以預覽
  function fileEl(f, mine) {
    var c = mine ? h('div', { 'class': 'fc', translate: 'no', title: f.name }, h('span', { 'class': 'ex', 'aria-hidden': 'true' }, extOf(f.name).slice(0, 4) || 'file'), h('span', { 'class': 'n' }, h('b', null, f.name), h('small', null, size(f.size)))) : card(f);
    if ((!EXT_IMG.test(extOf(f.name)) && !/^image\/(png|jpeg|webp|gif)$/.test(f.type || '')) || (mine && !blobs[f.id])) return c;
    var img = h('img', { src: mine ? blobs[f.id] : fileUrl(f.id), alt: f.name }), box = mine ? h('div', { 'class': 'fi' }, img) : h('div', null, h('a', { 'class': 'fi', href: fileUrl(f.id), target: '_blank', rel: 'noopener' }, img), c);
    if (!mine) c.style.marginTop = '8px';
    img.addEventListener('error', function () { if (box.parentNode) box.parentNode.replaceChild(c, box); });
    img.addEventListener('load', keep);
    return box;
  }
  /* 站上的資源（FILE 帶 url）：只認白名單主機；素材站載不到就換鏡像（同 js/app.js 的 _audioCands） */
  function safe(u) {
    try { var x = new URL(String(u || ''), location.origin); if (x.origin === SITE) x = new URL(x.pathname + x.search, location.origin); return x.origin === location.origin || ASSET.test(x.origin) ? x.href : ''; } catch (e) { return ''; }
  }
  function spare(u) { var m = /^https:\/\/storage\.sekai\.best\/sekai-(jp|tc)-assets\/(.+)$/.exec(u); return m ? 'https://storage.pjsk.moe/sekai-' + (m[1] === 'tc' ? 'tw' : 'jp') + '-assets/' + m[2] : ''; }
  function pic(u, alt, none) {
    var i = h('img', { src: u, alt: alt, loading: 'lazy', draggable: 'false' }), next = spare(u);
    i.addEventListener('error', function () { if (next) { i.src = next; next = ''; } else if (i.parentNode) { if (none) i.parentNode.replaceChild(none, i); else i.parentNode.removeChild(i); } });
    return i;
  }
  function saveAs(href, name) { var a = h('a', { href: href, download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a); }
  async function grab(f) {
    var l = [f.href, spare(f.href)], i;
    if (f.href.indexOf(location.origin + '/') === 0) { saveAs(f.href, f.name); return true; }   // 同源的直接交給瀏覽器，安裝檔不用先整包進記憶體
    for (i = 0; i < 2 && l[i]; i++) {
      try {
        var r = await fetch(l[i], { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) continue;
        var u = URL.createObjectURL(await r.blob()); saveAs(u, f.name); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); return true;
      } catch (e) {}
    }
    return false;
  }
  async function one(f, b) { b.disabled = true; warn(''); if (!await grab(f)) { window.open(f.href, '_blank', 'noopener,noreferrer'); warn(F('「{0}」無法直接下載，已改開原檔。', f.name)); } b.disabled = false; }
  function resEl(list) {
    var isPic = function (f) { return f.thumb || EXT_IMG.test(extOf(f.name)); }, pics = list.filter(isPic), rest = list.filter(function (f) { return !isPic(f); }), out = h('div', { 'class': 'res' });
    if (list.length > 1) {
      var lab = h('span', null, '全部下載'), all = h('button', { type: 'button', on: { click: async function () {
        var miss = 0; all.disabled = true; warn('');
        for (var i = 0; i < list.length; i++) { lab.textContent = F('下載中 {0}／{1}', i + 1, list.length); if (!await grab(list[i])) miss++; await wait(350); }   // 一次全丟，瀏覽器會吃掉後面幾個
        lab.textContent = '全部下載'; all.disabled = false; if (miss) warn(F('{0} 個檔案無法直接下載，請點圖開啟原檔。', miss));
      } } }, ic('down'), lab);
      out.appendChild(h('div', { 'class': 'sh' }, h('span', null, F('{0} 個檔案', list.length)), all));
    }
    if (pics.length) {
      var G = h('div', { 'class': 'gr' }), cell = function (f) {
        G.appendChild(h('div', { 'class': 'gi', translate: 'no' }, h('a', { 'class': 'p', href: f.href, target: '_blank', rel: 'noopener noreferrer', title: f.name }, pic(safe(f.thumb) || f.href, f.name, h('span', { 'class': 'ex' }, extOf(f.name) || 'file'))),
          h('div', { 'class': 'r' }, h('span', { title: f.name }, f.name.replace(/\.\w{1,5}$/, '')), h('button', { type: 'button', 'class': 'ib', 'aria-label': T('下載') + ' ' + f.name, on: { click: function (e) { one(f, e.currentTarget); } } }, ic('down')))));
      };
      pics.slice(0, 12).forEach(cell); out.appendChild(G);
      if (pics.length > 12) out.appendChild(more(pics.length - 12, function () { pics.slice(12).forEach(cell); G.children[12].querySelector('a').focus(); }));
    }
    if (rest.length) out.appendChild(h.apply(null, ['div', { 'class': 'fs' }].concat(rest.map(function (f) {
      return h('button', { type: 'button', 'class': 'fc', translate: 'no', title: f.name, on: { click: function (e) { one(f, e.currentTarget); } } }, h('span', { 'class': 'ex', 'aria-hidden': 'true' }, extOf(f.name).slice(0, 4) || 'file'), h('span', { 'class': 'n' }, h('b', null, f.name), f.size > 0 && h('small', null, size(f.size))), ic('down'));
    }))));
    if (list.some(function (f) { return ASSET.test(new URL(f.href).origin); })) out.appendChild(h('p', { 'class': 'cr' }, '素材版權屬 SEGA／Colorful Palette／Crypton，供個人使用'));
    return out;
  }
  function more(n, fn) { return h('button', { type: 'button', 'class': 'more1', on: { click: function (e) { var b = e.currentTarget; b.parentNode.removeChild(b); fn(); } } }, F('還有 {0} 個', n)); }
  function attach(E, list) {   // 產生的檔案與站上的資源分開排
    var own = [], res = [];
    (list || []).forEach(function (f) { if (f.url === undefined) own.push(f); else if ((f = Object.assign({}, f, { href: safe(f.url), name: String(f.name || 'file') })).href) res.push(f); });
    if (own.length) E.appendChild(filesEl(own)); if (res.length) E.appendChild(resEl(res));
  }

  /* 隊伍：一排五張，內容全部來自工具結果 */
  function num(n) { return typeof n === 'number' ? n.toLocaleString('en-US') : String(n); }
  function pct(n) { return typeof n === 'number' ? n + '%' : String(n); }
  function kv(k, v) { return h('span', { 'class': 'kv' }, h('span', { 'class': 't' }, T(k)), h('span', null, v)); }   // 放不下時縮的是名稱，數字一定看得到
  /* 圖表：js/hichart.js 捲到才畫。現成圖表（zone）由橋接頁用最新資料重畫 */
  var drawn = {}, drawN = 0, chartP = null;
  function isDark() { var c = document.documentElement.classList; return c.contains('theme-dark') || (!c.contains('theme-light') && !!window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches); }
  function zoneDraw(s, dark) { return bridge().then(function (b) { return new Promise(function (ok, no) { var id = 'z' + (++drawN); drawn[id] = [ok, no]; setTimeout(function () { if (drawn[id]) { delete drawn[id]; no(new Error('timeout')); } }, 55000); b.win.postMessage({ hi: 1, type: 'draw', id: id, zone: s.zone, srv: s.srv, dark: dark }, location.origin); }); }); }
  /* 圖從畫面拿掉（換對話、重做）就放掉它的圖片；只看真的離開的節點，搬位置的不算 */
  new MutationObserver(function (l) { l.forEach(function (r) { [].forEach.call(r.removedNodes, function (n) { if (n.nodeType !== 1 || document.documentElement.contains(n)) return; [].forEach.call(n.querySelectorAll('.cht'), function (c) { if (c._free) c._free(); }); if (n._free) n._free(); }); }); }).observe($('msgs'), { childList: true, subtree: true });
  function chartEl(p) {
    var e = h('div', { 'class': 'chw' + (p.spec && p.spec.kind === 'zone' ? ' z' : '') }); view();
    var go = function () { charts().then(function (m) { clear(e).appendChild(m.chartEl(p, { tr: T, dark: isDark, zone: zoneDraw, save: saveAs, settle: keep, run: run, share: function (b, n) { if (V) V.share(b, n); }, zoom: function (el) { if (V) V.zoom(el); } })); keep(); }, function () { clear(e).appendChild(note(T('資料沒載入完，請重試'), true, '重試', function () { clear(e); go(); })); keep(); }); };
    go(); return e;
  }
  /* 載不到就隔一秒換個查詢字串再試一次（有些瀏覽器會記住失敗的結果）；還是不行才讓使用者按重試 */
  function charts() { return chartP || (chartP = again('/js/hichart.js?v=1310abd423').catch(function (e) { chartP = null; throw e; })); }
  function again(u) { return import(u).catch(function () { return wait(1000).then(function () { return import(u + '&r=' + Date.now()); }); }); }
  /* 直接送出的指令（圖下的按鈕、選單、範例）。不能送就放進輸入框，不蓋掉已經打的字 */
  function run(c) {
    if (me && !live && !sending && !(me.block && !own())) { send(c, []); return true; }
    if (/\S/.test($('text').value)) warn(live || sending ? '回答完成後再按一次' : '輸入框裡還有字，先送出或刪掉再按一次'); else { $('text').value = c; edited(); }
    return false;
  }
  /* 「/」查詢的介面（js/hiview.js）：輸入「/」、送出「/」或有圖才載 */
  var SLASH = /^\s*[/／]/;
  function view() {
    return viewP || (viewP = again('/js/hiview.js?v=9bd09be163').then(function (m) { return (V = m.createView({ $: $, h: h, T: T, F: F, ic: ic, store: store, touch: TOUCH, run: run, edited: edited, save: saveAs, charts: charts, big: function (l, i) { if (!dock || !dock.env || !dock.env.zoom) return false; toDock('zoom', { list: l, i: i }); return true; }, jump: function (e) { pin = { to: e }; stick = false; top1(); } })); }, function () { viewP = null; return null; }));
  }
  function slashMenu() {
    if (live || !SLASH.test($('text').value)) { if (V) V.hide(); return; }
    view().then(function (x) { if (x && !live) x.menu($('text').value); });
  }
  function teamEl(p) {
    var t = p.total || {}, dl = h('dl'), L = h('ol', { 'class': 'five' });
    [['加成', t.bonus, pct], ['綜合力', t.power, num], ['技能', t.skill, function (n) { return n < 10 ? '×' + n : pct(n); }], ['活動 P', t.ep, num]].forEach(function (x) { if (x[1] != null && x[1] !== '') dl.appendChild(h('div', null, h('dt', null, T(x[0])), h('dd', null, x[2](x[1])))); });
    (p.cards || []).slice(0, 5).forEach(function (c) {
      var im = safe(c.img), sd = c.ch_id > 0 && c.ch_id < 27 ? pic('/img/gx/sd_' + +c.ch_id + '.webp', '') : null, bday = !(c.rarity > 0), st = h('span', { 'class': 'rr', role: 'img', 'aria-label': bday ? T('生日卡') : '★' + c.rarity });
      for (var i = 0; i < (bday ? 1 : Math.min(4, c.rarity)); i++) st.appendChild(h('img', { src: '/img/gx/rar_' + (bday ? 'bday' : c.trained && c.rarity > 2 ? 'star_t' : 'star') + '.webp', alt: '' }));
      L.appendChild(h('li', { 'class': c.leader ? 'ld' : null }, h('a', { href: '/db/cards?pick=card:' + encodeURIComponent(c.id), target: '_blank', rel: 'noopener', title: (c.ch || '') + (c.name ? '［' + c.name + '］' : '') },
        h('span', { 'class': 'p' }, im ? pic(im, '', sd) : sd, /^(cool|cute|happy|mysterious|pure)$/.test(c.attr) && h('img', { 'class': 'at-i', src: '/img/attr/' + c.attr + '.webp', alt: c.attr }), st, c.leader && h('em', { title: T('隊長') }, latin() ? 'L' : T('隊長'))),
        h('b', null, c.ch || ''), h('span', { 'class': 't' }, c.name || ''), c.bonus != null && h('span', { 'class': 't bo' }, (c.bonus >= 0 ? '+' : '') + pct(c.bonus)), c.skill != null && kv('技能', pct(c.skill)), c.mr != null && kv(latin() ? 'MR' : '專精', c.mr))));
    });
    return h('section', { 'class': 'team', translate: 'no', 'aria-label': T(p.title || '隊伍') }, p.title && h('h3', null, T(p.title)), dl.firstChild && dl, L, p.note && h('p', { 'class': 'nt' }, T(p.note)));
  }
  function filesEl(list, mine) { return h.apply(null, ['div', { 'class': 'fs' }].concat(list.map(function (f) { return fileEl(f, mine); }))); }
  function plain(m) { return (m.parts || []).filter(function (p) { return p.t === 'text'; }).map(function (p) { return p.text; }).join('\n\n').trim(); }
  function userEl(m) {
    var t = plain(m), e = h('div', { 'class': 'm u' + (m.at ? '' : ' new') }, m.files && m.files.length ? filesEl(m.files, true) : null, t && h('div', { 'class': 'q', translate: 'no' }, t));
    e._m = m; return e;
  }
  function note(text, isBad, label, fn) { return h('div', { 'class': 'note' + (isBad ? ' bad' : '') }, h('span', null, text), label && h('button', { type: 'button', 'class': 'btn sm', on: { click: fn } }, label)); }

  /* 一則回答的畫面。paint() 可以一直重複叫：parts 只會往後長，照順序比對，沒變的塊不動（選取的文字、捲到一半的表格都不會跳掉） */
  function ansEl(m, isLive) {
    var v = { m: m, live: !!isLive, wait: !!isLive, el: h('article', { 'class': 'm a' + (isLive ? ' new' : ''), 'aria-label': '回答', 'aria-busy': isLive ? 'true' : null }), ava: H.createAvatar(h('span'), { id: who.char, state: 'still' }), slot: h('div', { 'class': 'steps' }), body: h('div'), tail: h('div', { 'class': 'tail' }) };
    v.el.appendChild(h('div', { 'class': 'top' }, v.ava.el, v.slot)); v.el.appendChild(v.body); v.el.appendChild(v.tail); v.el._m = m; v.ava.el.addEventListener('click', function () { v.ava.hop(); }); paint(v); return v;
  }
  function groups(parts) {   // 步驟不夾在內文裡，統一收在頭像旁邊；只用來斷開前後兩段字
    var g = [], cutHere = false;
    (parts || []).forEach(function (p) {
      var z = g[g.length - 1];
      if (p.t === 'step') { cutHere = true; return; }
      if (p.t === 'music' && !(p.tracks || []).length) return;   // 下一首、暫停：只有動作，沒有卡片
      if (p.t === 'team' || p.t === 'music' || p.t === 'chart') g.push({ t: p.t, p: p }); else if (!p.text) return; else if (z && z.t === 'text' && !cutHere) z.text += p.text; else g.push({ t: 'text', text: p.text });
      cutHere = false;
    });
    return g;
  }
  var STEP = { search: '搜尋', fetch: '讀網頁', code: '執行程式', site: '查站上資料' }, DOING = { search: '搜尋中', fetch: '讀取網頁中', code: '計算中', site: '查詢站上資料中' };
  var SELF = { '讀目前頁面': 1, '操作頁面': 1, '讀車隊資料': 1, '打開給站長的表單': 1 };   // 本身就說得清楚的步驟，前面不加「查站上資料」（worker/src/hi.js 的 stepOf）
  function stepText(s, on) { if (/^畫圖：/.test(s.label || '')) return T('畫圖') + '：' + T(s.label.slice(3)); if (Object.prototype.hasOwnProperty.call(SELF, s.label)) return T(s.label); var n = T((on ? DOING : STEP)[s.k] || '處理中'); return s.label && s.label !== STEP[s.k] ? n + '：' + T(s.label) : n; }
  function sig(p) { return JSON.stringify(p.t === 'chart' ? p.spec : Object.keys(p).sort().map(function (k) { return [k, p[k]]; })); }
  function paint(v) {
    var g = groups(v.m.parts), B = v.body, i;
    for (i = 0; i < g.length; i++) {
      var el = B.children[i];
      if (el && el._t !== g[i].t) { while (B.children[i]) B.removeChild(B.children[i]); el = null; }
      if (g[i].t !== 'text') {   // done 帶回來的是另一份、鍵順序也不同：比內容，圖才不會重畫
        if (el && el._p === g[i].p) continue;
        var k = sig(g[i].p); if (!el || el._k !== k) { var n = (g[i].t === 'team' ? teamEl : g[i].t === 'chart' ? chartEl : musicEl)(g[i].p); n._t = g[i].t; n._k = k; if (el) B.replaceChild(n, el); else B.appendChild(n); el = n; }
        el._p = g[i].p; continue;
      }
      if (!el) { el = h('div', { 'class': 'md', translate: 'no' }); el._t = 'text'; B.appendChild(el); }
      paintMd(el, g[i].text, v.live && i === g.length - 1);
    }
    while (B.children.length > g.length) B.removeChild(B.lastChild);
    var ch = g.filter(function (x) { return x.t === 'chart'; }).map(function (x) { return x.p.spec || {}; });
    if (ch.length || v.ske) view().then(function (x) { if (x) x.sync(v, ch); });
    var steps = (v.m.parts || []).filter(function (p) { return p.t === 'step'; }), run = v.live && steps.filter(function (p) { return !p.done; }).pop();
    var doing = !v.live ? '' : v.again ? T('重新連線中') : run ? stepText(run, true) + (v.all > 1 ? '　' + Math.min(v.all, ch.length + 1) + '／' + v.all : '') : v.wait ? T('回答準備中') : '';
    if (v.live) { var act = run ? 'search' : v.wait ? 'think' : 'talk'; if (v.act !== act) v.ava.setState(v.act = act); }
    paintSteps(v, steps, g.length ? '' : doing);
    // 每次重畫都換掉的話，三角形的動畫會一直從頭開始：內容沒變就不動
    if (v.live) { var key = (g.length ? doing : '') + '|' + (v.m.files || []).length; if (v.key !== key) { v.key = key; clear(v.tail); if (g.length && doing) v.tail.appendChild(status(doing)); attach(v.tail, v.m.files); } return; }
    clear(v.tail); finish(v);
  }
  function status(t) { return h('div', { 'class': 'st', translate: 'no' }, tri(), h('span', null, t)); }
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
  function paintSteps(v, list, doing) {   // 頭像旁邊那一行：還沒開始回答時是進度，之後是收合的步驟
    var S = v.slot, key = doing || (list.length ? 'list' : ''), D = S.firstChild;
    if (S._k !== key) {
      S._k = key; clear(S); D = doing ? status(doing) : list.length ? h('details', { translate: 'no' }, h('summary', null, h('span'), ic('go')), h('ul')) : h('div', { 'class': 'st', translate: 'no', title: v.m.grade ? T(H.GRADES[v.m.grade - 1].name) : null }, who.char); S.appendChild(D);
    }
    if (key !== 'list') return;
    D.firstChild.firstChild.textContent = list.length === 1 ? stepText(list[0]) : T(F('{0} 個步驟', list.length));
    list.forEach(function (x, i) { var li = D.lastChild.children[i] || D.lastChild.appendChild(h('li')), t = stepText(x); if (li.textContent !== t) li.textContent = t; });
  }
  function host(u) { return u.replace(/^https?:\/\/(?:www\.)?/i, '').split(/[/?#]/)[0]; }
  function finish(v) {
    var m = v.m, E = v.tail, seen = {}, t = plain(m);
    var src = (m.sources || []).filter(function (s) { return s && /^https?:\/\//i.test(s.url || '') && !seen[s.url] && (seen[s.url] = 1); });
    if (src.length) {
      var box = h('div', { 'class': 'src', role: 'group', 'aria-label': '來源' }, h('div', { 'class': 'sh' }, h('span', null, '來源'))), add = function (s, i) {
        box.appendChild(h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', translate: 'no', title: (s.title || '') + '\n' + s.url }, h('b', null, i + 1), h('span', null, s.title || host(s.url)), h('small', null, h('i', { style: 'font-style:normal' }, host(s.url) + (s.date ? '　' : '')), s.date ? String(s.date).slice(0, 10).replace(/-/g, '/') : '')));
      };
      src.slice(0, 4).forEach(add);
      if (src.length > 4) box.appendChild(more(src.length - 4, function () { src.slice(4).forEach(function (s, i) { add(s, i + 4); }); box.children[5].focus(); }));
    }
    attach(E, m.files); if (box) E.appendChild(box);
    if (m.byok && !(/^(error|stopped)$/.test(m.state) && !(m.byok.usd > 0))) { var by = h('div', { 'class': 'cr' }); E.appendChild(by); loadKeys().then(function () { HK.notes(m.byok, T).forEach(function (x) { by.appendChild(h('p', null, x)); }); keep(); }, function () {}); }
    if (m.state === 'error') {
      var ec = m.code || (m.byok && m.byok.err) || '', fx = m.byok && fixKey(ec, m.byok.provider), nt = note((m.byok && keyMsg(ec)) || m.note || m.error || '非常抱歉，回答中途中斷了。', true, '重試', function () { redo(v); });
      if (fx) nt.insertBefore(h('button', { type: 'button', 'class': 'btn sm', on: { click: fx[1] } }, fx[0]), nt.lastChild);   // 改好設定後還是要按「重試」，所以兩顆都留
      E.appendChild(nt);
    }
    else if (m.state === 'stopped') E.appendChild(note('已停止'));
    else if (m.state === 'refused') E.appendChild(note(m.note || '非常抱歉，這個問題無法回答。請換個方式詢問。'));
    else if (m.state === 'max' && m.cap) E.appendChild(m.cap === 'grade_too_big' ? note(m.note, false, '改用一年生繼續', function () { if (live || sending) return; first(); send(T('繼續'), []); }) : note(m.note));   // 寫到一半額度用完
    else if (m.state === 'max') E.appendChild(note(m.note || '回答較長，先顯示到這裡。', false, '繼續', function () { send(T('繼續'), []); }));
    var end = h('div', { 'class': 'end' }), tool = function (label, icon, fn) { end.appendChild(h('button', { type: 'button', 'class': 'ib', 'aria-label': label, title: label, on: { click: fn } }, ic(icon))); };
    if (t) tool('複製', 'copy', function (e) { copy(t, e.currentTarget); });
    if (m.state !== 'error' && (t || !(m.parts || []).some(function (p) { return p.t === 'chart'; }))) tool('重做', 'redo', function () { redo(v); });
    if (t) loadVoice().then(function (x) { if (x) x.tool(v, end, end.firstChild); });   // 語音在 js/hivoice.js
    if (end.firstChild) E.appendChild(end);
  }
  async function copy(t, b) {
    var ok = true;
    try { await navigator.clipboard.writeText(t); } catch (e) {
      var a = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0' }); a.value = t; document.body.appendChild(a); a.select();
      try { ok = document.execCommand('copy'); } catch (x) { ok = false; } document.body.removeChild(a); b.focus();
    }
    clearTimeout(b._t); say(ok ? '已複製' : '複製失敗');
    if (b.hasAttribute('data-copy')) { b.textContent = T(ok ? '已複製' : '複製失敗'); b._t = setTimeout(function () { b.textContent = T('複製'); }, 1600); } else { clear(b).appendChild(ic(ok ? 'ok' : 'x')); b._t = setTimeout(function () { clear(b).appendChild(ic('copy')); }, 1600); }
  }

  /* ---------- 送出與串流 ---------- */
  function button() {
    flag('busy', !!live); var b = $('send'), on = !!live, ready = files.every(function (f) { return f.id; }) && (/\S/.test($('text').value) || files.length > 0);
    if (b._on !== on) { b._on = on; clear(b).appendChild(ic(on ? 'stop' : 'up')); b.setAttribute('aria-label', on ? '停止' : '送出'); b.title = on ? '停止' : '送出'; }
    b.disabled = on ? !!live.stopping : !(A && !files.length && A.has($('text').value)) && (me ? !!me.block && !own() : !booting) || sending || !ready;
  }
  function newLive(q) {
    var v = ansEl({ id: '', role: 'assistant', parts: [], files: [], sources: [] }, true);
    v.chat = cur; v.last = Date.now(); live = v; if (VO) VO.take(v); $('msgs').appendChild(v.el); wake(v.ava); v.ava.setState(v.act = 'think'); button(); stick = false; pinTo(v);
    if (SLASH.test(q || '')) view().then(function (x) { if (x && !v.off) x.wait(v, q); });   // 等圖的骨架
    return v;
  }
  async function send(text, ids, keep) {   // keep：從輸入框送的，失敗要把字和檔案放回去
    if (live || sending) return;
    if (VO) VO.fresh();
    if (M) M.unlock();   // iOS 只有在按下去的當下能解鎖聲音，等 AI 決定要播歌時就來不及了
    sending = true; warn(''); button();
    var put = files, uEl = null, v = null, from = cur, seq = openSeq;
    var back = function (e) {   // 還沒開始回答就失敗：收回那則訊息，已打的字與檔案放回輸入框
      if (VO) VO.fail(v, e);
      if (live === v) live = null;
      if (uEl && uEl.parentNode) uEl.parentNode.removeChild(uEl);
      if (v && v.el.parentNode) v.el.parentNode.removeChild(v.el);
      if (keep && seq === openSeq) { files = put.concat(files.filter(function (f) { return put.indexOf(f) < 0; })); if (!$('text').value) $('text').value = text; edited(); drawFiles(); }
      if (seq === openSeq && !$('msgs').firstChild) { at(false); wake(hero); }
      drawList(); button(); refuse(e, keep ? submit : function () { send(text, ids); }, text);
    };
    try {   // 還沒建對話、還沒畫出來之前先擋
      await myKey(); await noKey([text].concat(ids.map(function (f) { return f.own && !/^image/.test(f.own.type) ? f.own.data : ''; })));
      if (seq !== openSeq) { sending = false; button(); return; }
      if (!cur) {
        var c = await api('/hi/chats', 'POST', who);
        if (seq !== openSeq) { sending = false; button(); return; }
        cur = c.id; keepId(); chats.unshift({ id: cur, title: '', updated_at: Date.now(), busy: false, char: who.char, grade: who.grade }); store('sessionStorage', 'hi-now', cur + '|' + who.char);
        history.replaceState({ n: depth }, '', '#c=' + cur);
      }
    } catch (e) { sending = false; if (me) back(e); else if (VO) VO.fail(null, e); return; }
    if (keep) { files = []; drawFiles(); $('text').value = ''; store('sessionStorage', 'hi-draft:' + (from || 'new'), from ? '' : kept); if (!from) kept = ''; grow(); }
    at(true); H.burst($('sw')); store('localStorage', 'hi-seen', '1'); $('seen').hidden = true;
    uEl = userEl({ role: 'user', parts: [{ t: 'text', text: text }], files: ids }); $('msgs').appendChild(uEl);
    v = newLive(ids.length ? '' : text); sending = false; drawList(); button();
    var id = cur, up = ids.filter(function (f) { return f.own; }), msg = { text: text, files: ids.filter(function (f) { return !f.own; }).map(function (f) { return f.id; }), grade: who.grade };
    if (up.length) msg.attach = up.map(function (f) { return f.own; });
    await stream(v, async function (sig) { if (A) msg.play = await A.now(); return raw('/hi/chats/' + id + '/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await withKey(msg, v), signal: sig }); }, async function (e) {
      if (e.code === 'network' || e.status >= 502) {   // 不知道後端收到沒：去看一眼，收到了就接著看，沒收到才放回去
        for (var k = 0; k < 3; k++) {
          try { var d = await api('/hi/chats/' + id); if (v.off) return; var q = (d.msgs || []).filter(function (m) { return m.role === 'user'; }).pop(); if (d.busy || (q && plain(q) === text.trim() && Date.now() - ms(q.at) < 180000)) { reload(d); return; } break; } catch (x) { if (v.off) return; await wait(1500); }
        }
      }
      back(e);
    });
  }
  function pack(b) { b.tab = TAB; b.player = 1; var e = dock && dock.env; if (e && e.page) b.page = { id: e.page, srv: e.srv }; return JSON.stringify(b); }   // 哪個分頁送的、小窗下面是哪一頁
  function reload(d) { var hold = !!pin; stopView(); clear($('msgs')); padded = null; title(d.title); draw(d, hold); if (d.busy) follow(); else button(); loadMe().catch(function () {}); }
  function follow() { var v = newLive(), id = cur; v.late = true; drawList(); resume(v, id); }

  /* ---------- 站上工具的橋接 ----------
     計算引擎、持卡、玩家 ID 都在瀏覽器：後端送 call 來，這裡交給隱藏的同源 iframe（js/hibridge.js）跑，再 POST 結果。
     iframe 第一次用到才建，之後留著。同一個 call 重連時會補發，照 id 認，不重跑。 */
  var MAX_OUT = 60 * 1024, calls = {}, frame = null;
  function bridge() {
    return frame || (frame = new Promise(function (ok, no) {
      var f = h('iframe', { 'class': 'br', src: '/app.html?hibridge=1', title: '站上工具', tabindex: '-1', 'aria-hidden': 'true' });
      var t = setTimeout(function () { window.removeEventListener('message', on); document.body.removeChild(f); frame = null; no(new Error('站上工具載入逾時，請再試一次')); }, 25000);
      function on(e) {
        var d = e.data;
        if (e.origin !== location.origin || e.source !== f.contentWindow || !d || d.hi !== 1) return;
        if (d.type === 'ready') { clearTimeout(t); ok({ win: f.contentWindow, tools: d.tools || [] }); }
        else if (d.type === 'result' && calls[d.id] && calls[d.id].done) calls[d.id].done(d);
        else if (d.type === 'drawn' && drawn[d.id]) { var x = drawn[d.id]; delete drawn[d.id]; if (d.blob) x[0](d.blob); else x[1](new Error(d.error || '')); }
      }
      window.addEventListener('message', on); document.body.appendChild(f);
    }));
  }
  /* 不進橋接的三支：操作頁面的交給母頁，全頁沒有母頁；給站長只打開表單、放草稿 */
  var HERE = {
    open_feedback: async function (d) { var x = await fb(); drawer(false); x = await x.draft(d.input, shown); return { output: JSON.stringify(x), is_error: !!x.error }; },
    page_read: async function (d) { if (!DK) return { output: JSON.stringify({ error: '要在本站右下角的小窗裡用。請使用者回到本站任一頁，打開小窗再問一次', code: 'not_dock' }), is_error: true }; return (await dockP).run(d); }
  };
  HERE.page_act = HERE.page_read;
  HERE.play_music = async function (d) { var a = await ap(); if (!a) throw new Error('播放器載不到，請重新整理'); return a.run(d); };
  async function runCall(chat, d) {
    var c = calls[d.id], out;
    if (c) { if (c.body) post(c); return; }
    c = calls[d.id] = { chat: chat };
    try {
      var own = HERE.hasOwnProperty(d.name) && HERE[d.name], b = own ? null : await bridge();
      if (b && b.tools.indexOf(d.name) < 0) throw new Error('沒有這個工具');   // 清單來自 js/hitools.js，跟後端同一份
      out = own ? await own(d) : await new Promise(function (ok, no) {
        c.done = ok; setTimeout(function () { no(new Error('計算逾時，請縮小範圍再試')); }, 58000);
        b.win.postMessage({ hi: 1, type: 'run', id: d.id, name: d.name, input: d.input || {} }, location.origin);
      });
      if (typeof out.output !== 'string' || new Blob([out.output]).size > MAX_OUT) throw new Error('結果太長，請縮小範圍再試');
    } catch (e) { out = { output: JSON.stringify({ error: e.message }), is_error: true }; }
    c.done = null; c.body = { id: d.id, output: out.output, is_error: !!out.is_error }; if (out.team) c.body.team = out.team; if (out.chart) c.body.chart = out.chart;
    post(c);
  }
  async function post(c) {
    if (c.busy) return; c.busy = true;
    for (var k = 0; k < 4; k++) {
      try { await api('/hi/chats/' + c.chat + '/result', 'POST', c.body); break; } catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) break; await wait(800 * (k + 1)); }   // 4xx：別的分頁先回了，或那一輪已經結束
    }
    c.busy = false;
  }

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
  function resume(v, id) { return stream(v, function (sig) { return raw('/hi/chats/' + id + '/stream?tab=' + TAB, { signal: sig }); }); }
  // 已經沒有進行中的回答：以存檔為準重畫
  async function settle(v) {
    v.over = true;   // 舊的那條連線到此為止
    for (;;) {
      try {
        var d = await api('/hi/chats/' + v.chat); if (v.off) return;
        if (!d.busy) { if (VO) VO.settled(v, d); reload(d); loadChats().catch(function () {}); return; }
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
    if (n === 'start') { v.at = Date.now(); v.k = 0; m.id = d.msg_id; m.parts = []; m.files = []; m.sources = []; v.wait = true; }   // 接續時後端會從頭補一次
    else if (n === 'text') { z = m.parts[m.parts.length - 1]; if (z && z.t === 'text') z.text += d.d; else m.parts.push({ t: 'text', text: d.d }); v.wait = false; }
    else if (n === 'step') { z = m.parts.filter(function (p) { return p.t === 'step' && p.i === d.i; })[0]; if (z) Object.assign(z, d); else m.parts.push({ t: 'step', i: d.i, k: d.k, label: d.label, done: d.done }); v.wait = !!d.done; }
    else if (n === 'think') v.wait = !m.parts.some(function (p) { return p.t === 'step' && !p.done; });
    else if (n === 'source') m.sources.push(d);
    else if (n === 'file') m.files.push(d);
    else if (n === 'team') { m.parts.push(Object.assign({}, d, { t: 'team' })); v.wait = true; }
    else if (n === 'chart') { m.parts.push(Object.assign({}, d, { t: 'chart' })); v.wait = true; }
    else if (n === 'music') {
      m.parts.push(Object.assign({}, d, { t: 'music' })); v.wait = true;
      /* 接續時後端會從頭補一次：這頁放過的不再放；重新整理後補來的（v.late，剛接上那一下）也不放，只留卡片 */
      if (!d.ran && ++v.k > (v.sung || 0)) { v.sung = v.k; if (!v.late || Date.now() - v.at > 1500) loadMusic().then(function (x) { if (x && !v.off) x.run(d); }); }
    }
    else if (n === 'call') { runCall(v.chat, d); return; }
    else if (n === 'title') { chats.forEach(function (c) { if (c.id === v.chat) c.title = d.title; }); title(d.title); drawList(); return; }
    else if (n === 'done') { if (m.error && !d.note) d.note = m.error; d.code = m.code; over(v, d); if (v.paid && !d.byok) warn('這則沒有用到你的金鑰，用的是本站額度。請重新整理後再試。'); return; }   // 開著頁面時後端退版才會這樣
    else if (n === 'error') { m.state = 'error'; m.error = d.message; m.code = d.error; return; }   // 後面還有一個 done 帶完整內容；沒等到就斷線時用手上的收尾
    tick(v);
  }
  function over(v, m) {
    v.over = true; v.live = false; if (live === v) live = null;
    if (v.ctrl) v.ctrl.abort();
    v.m = v.el._m = m; v.el.removeAttribute('aria-busy'); v.ava.setState(m.state === 'error' ? 'error' : m.state === 'done' ? 'done' : 'idle'); if (beat && m.state !== 'error') setTimeout(function () { if (awake === v.ava) rest(v.ava); }, 700); paint(v); keep(); button(); toDock('done');
    if (V) V.remember(v); if (VO) VO.tick(v, 1);
    say(m.state === 'error' ? '非常抱歉，回答中途中斷了。' : '回答完成');
    loadMe().catch(function () {}); loadChats().catch(function () {});
  }
  function tick(v) {   // 一秒最多畫十幾次：每個字都重畫，長回答在手機上會卡
    if (v.t) return;
    v.t = setTimeout(function () { v.t = 0; if (v.off || v.over) return; paint(v); keep(); if (VO) VO.tick(v); }, 70);
  }
  async function stop() {
    var v = live; if (!v) return; v.stopping = true; button();
    var p = api('/hi/chats/' + v.chat + '/stop', 'POST', {}); if (dock) dock.cancel();   // 確認卡一起收掉
    try { await p; } catch (e) { v.stopping = false; warn(e.message); button(); return; }
    setTimeout(function () { if (v.off || v.over) return; settle(v); if (v.ctrl) v.ctrl.abort(); }, 6000);   // 正常會收到 done；沒收到就看存檔
  }
  /* 重做時這個附檔還在不在。自備金鑰：圖片只在這一頁的記憶體，文字檔會存進歷史。本站上傳的都在歷史裡，但使用者的金鑰讀不到 */
  function lostFile(f) { return f.own || f.gone ? !(f.own && own()) && /^image/.test(f.type) : own(); }
  function redo(v) {
    if (live || sending) return;
    var q = v.el.previousElementSibling, last = !v.el.nextElementSibling, id = cur, st = v.m.state, had = (q && q._m && q._m.role === 'user' && q._m.files) || [];
    if (had.some(lostFile)) {   // 不可以默默少帶一張圖再問一次
      if (!/\S/.test($('text').value)) { $('text').value = plain(q._m); edited(); }
      warn('這則的附檔已經讀不到，請重新附加後再送出。'); $('text').focus(); return;
    }
    if (VO) VO.fresh();
    if (M) M.unlock();
    if (last && (st === 'error' || st === 'stopped' || st === 'max' || st === 'refused')) {
      warn(''); v.el.parentNode.removeChild(v.el);
      var n = newLive(q && q._m && !had.length ? plain(q._m) : ''), att = had.filter(function (f) { return f.own; }).map(function (f) { return f.own; }); drawList();   // 後端不留附圖，這一頁還有就再帶一次
      stream(n, async function (sig) { return raw('/hi/chats/' + id + '/retry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: await withKey(att.length && own() ? { grade: who.grade, attach: att } : { grade: who.grade }, n), signal: sig }); }, function (e) {
        if (live === n) live = null; if (n.el.parentNode) n.el.parentNode.replaceChild(v.el, n.el); button(); drawList(); refuse(e, function () { redo(v); }, q && q._m ? plain(q._m) : '');
      });
      return;
    }
    // 已經答完的：歷史只能往後加，所以是把同一個問題再問一次
    // 本站上傳的附檔已經在歷史裡，不用（後端也不收）再附一次；自備金鑰的圖片後端不留，要再帶
    if (q && q._m && q._m.role === 'user') { var again = own() ? had.filter(function (f) { return f.own; }) : []; send(plain(q._m) || (again.length ? '' : T('再回答一次')), again); }
  }

  /* ---------- 附檔 ---------- */
  function shrink(f) {   // 手機照片超過模型看得到的解析度（長邊 2576），圖一多還會整個對話送不出去：先在本機縮小；縮不了就照原檔送
    return new Promise(function (ok) {
      if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { ok(f); return; }
      var u = URL.createObjectURL(f), im = new Image(), end = function (x) { URL.revokeObjectURL(u); ok(x); };
      im.onerror = function () { end(f); };
      im.onload = function () {
        var W = im.naturalWidth, H = im.naturalHeight, k = Math.min(1, (own() ? 1600 : 2576) / Math.max(W, H));
        if (f.size < (own() ? 5e5 : 4.5e6) && k === 1) { end(f); return; }
        try {
          var c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
          var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
          c.toBlob(function (b) { end(b ? Object.assign(b, { _name: f.name.replace(/\.\w+$/, '') + '.jpg' }) : f); }, 'image/jpeg', 0.9);
        } catch (e) { end(f); }
      };
      im.src = u;
    });
  }
  function canFile() { if (me && own()) return true; if (me && !me.upload) warn('登入後可以附加檔案', '登入', login); return !!me && me.upload; }
  function addFiles(list) {
    if (!canFile()) return;
    warn('');
    Array.prototype.forEach.call(list, function (f) {
      var name = f.name || 'image.' + (f.type.split('/')[1] || 'png'), x = extOf(name);
      var most = own() ? 4 : MAX_FILES; if (files.length >= most) { warn(F('一次最多 {0} 個檔案', most)); return; }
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
      if (kept1()) await noKey([it.name, EXT_TXT.test(extOf(it.name)) ? await new Response(b).text() : '']);   // 本站額度的附檔一選就上傳，要在這裡擋
      if (own()) {   // 不經過站上的上傳：那會存進站方帳號，使用者的金鑰讀不到
        await loadKeys(); var at = await HK.attach(b); at.name = it.name;
        if (files.reduce(function (n, x) { return n + (x.own ? new Blob([x.own.data]).size : 0); }, new Blob([at.data]).size) > 2.8e6) throw new Error('附檔加起來太大，請移除一個。');   // 整個請求上限 3 MB
        it.own = at; if (EXT_IMG.test(extOf(it.name)) && !it.url) it.url = URL.createObjectURL(b);
        if (it.gone) return; Object.assign(it, { id: 'own-' + (++ownN), size: b.size, type: it.own.type, src: null }); if (it.url) blobs[it.id] = it.url; drawFiles(); return;
      }
      var ty = EXT_TXT.test(extOf(it.name)) ? 'text/plain' : b.type || 'application/octet-stream';
      if (!it.url && EXT_IMG.test(extOf(it.name))) it.url = URL.createObjectURL(b);
      drawFiles();
      var d = await api('/hi/files', 'POST', b, { 'Content-Type': ty, 'X-File-Name': encodeURIComponent(it.name) });
      if (it.gone) { api('/hi/files/' + d.id, 'DELETE').catch(function () {}); return; }   // 上傳途中按了移除
      Object.assign(it, { id: d.id, name: d.name || it.name, size: d.size || b.size, type: d.type || b.type, src: null });
      if (it.url) blobs[it.id] = it.url;
    } catch (e) { it.err = e.message; say(e.message); }
    drawFiles();
  }
  var ownN = 0;
  function drawFiles() {
    var U = clear($('up')); U.hidden = !files.length;
    files.forEach(function (it) {
      U.appendChild(h('div', { 'class': 'fc' + (it.err ? ' bad' : ''), 'aria-busy': it.id || it.err ? null : 'true' },
        it.url ? h('img', { src: it.url, alt: '' }) : h('span', { 'class': 'ex', 'aria-hidden': 'true', translate: 'no' }, extOf(it.name).slice(0, 4) || 'file'),
        h('span', { 'class': 'n' }, h('b', { translate: 'no', title: it.name }, it.name), h('small', null, it.err || (it.id ? size(it.size) : '上傳中'))),
        h('button', { type: 'button', 'class': 'ib', 'aria-label': '移除', on: { click: function () { it.gone = true; if (it.id && !it.own) api('/hi/files/' + it.id, 'DELETE').catch(function () {}); files = files.filter(function (x) { return x !== it; }); drawFiles(); $('text').focus(); } } }, ic('x'))));
    });
    button(); keep();
  }

  /* ---------- 輸入框、捲動、鍵盤 ---------- */
  function grow() { var t = $('text'); t.style.height = 'auto'; t.style.height = Math.min(200, t.scrollHeight) + 'px'; button(); }
  function edited() { grow(); store('sessionStorage', draftKey(), $('text').value); }
  /* 頁面剛開、身分還沒查回來就按送出：先記著，好了自動送（字留在輸入框，要登入或連不上時不會不見） */
  function flush(yes) { booting = false; var q = queued; queued = false; button(); if (!q) return; warn(''); if (yes) (showP || Promise.resolve()).then(submit, submit); }
  function submit() {
    var t = $('text').value; if (direct(t)) return;
    if ($('send').disabled || live) return;
    if (V) V.hide();
    if (me ? me.block && !own() : !booting) { button(); $('send').disabled = true; return; }   // 看起來像指令才亮著的送出鈕，實際上做不到：額度用完時不送
    if (!me) { queued = true; warn(T('連線中，好了會自動送出')); return; }
    if (t.length > me.max_text) { warn(F('一次最多 {0} 個字', me.max_text)); return; }
    var go2 = function () { send((V ? V.join(t) : t).replace(/\s+$/, ''), files.slice(), true); if (TOUCH) $('text').blur(); };
    if (!V && SLASH.test(t)) view().then(function () { if ($('text').value === t && !live) go2(); }); else go2();
  }
  var lastTop = 0;
  function bottom() { var L = $('log'); L.scrollTop = L.scrollHeight; lastTop = L.scrollTop; $('down').hidden = true; if (V) V.spot(); }
  /* 送出後問題釘在頂端，回答往下長。pin：{ q 問題, v 回答 } 或導覽選的圖 { to }；padded：下方補了空白的那一則，下次送出才清 */
  var pin = null, padded = null;
  function pinTo(v) {
    var q = v.el.previousElementSibling; if (padded && padded !== v) padded.el.style.minHeight = '';
    pin = { q: q && q._m && q._m.role === 'user' ? q : v.el, v: padded = v }; stick = false; top1();
  }
  function top1() {
    var L = $('log'), H = L.clientHeight, e = pin.to || pin.v.el; if (!e.parentNode) { pin = null; return; }   // 已經不在畫面上
    if (pin.to) { L.scrollTop = e.offsetTop - 52; lastTop = L.scrollTop; edge(); return; }
    var q = pin.q, own1 = q === e, gap = own1 ? 0 : e.offsetTop - q.offsetTop - q.offsetHeight, n = own1 ? 0 : Math.min(q.offsetHeight, Math.round(H * .4));   // 很長的問題只留尾巴
    e.style.minHeight = Math.max(0, H - n - gap - 40) + 'px';   // 40：上緣 8、底部留白 32
    L.scrollTop = q.offsetTop + (own1 ? 0 : q.offsetHeight - n) - 8; lastTop = L.scrollTop; edge();
  }
  function keep() { if (pin) top1(); else if (stick) bottom(); else edge(); }   // 內容變高之後
  function edge() { var L = $('log'); $('down').hidden = stick || !!(pin && !(V && V.next())) || L.scrollHeight - L.clientHeight - L.scrollTop < 160; if (V) V.spot(); }
  $('log').addEventListener('scroll', function () {
    var L = $('log'), top = L.scrollTop, gap = L.scrollHeight - L.clientHeight - top;
    if (pin) { if (Math.abs(top - lastTop) > 2) pin = null; }
    // 往上捲才算「不想被拉回去」：內容變長也會觸發 scroll，不能只看離底多遠
    else if (gap < 40 && live) stick = true; else if (top < lastTop - 2) stick = false;
    if (!pin) lastTop = top; edge();
  }, { passive: true });
  function fit() {
    if (DK) { keep(); return; }   // 小窗的高度由母頁決定
    var v = window.visualViewport; if (!v || v.scale > 1.01) return;
    var a = $('app'); a.style.setProperty('--h', v.height + 'px'); a.style.top = v.offsetTop + 'px'; a.classList.toggle('kb', window.innerHeight - v.height > 120);
    keep();
  }
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); }
  if (DK) window.addEventListener('resize', fit);
  $('text').addEventListener('input', edited); $('text').addEventListener('input', slashMenu); $('text').addEventListener('input', function () { if (A) A.warm($('text').value); else ap().then(function () { if (A) { A.warm($('text').value); button(); } }); });
  $('cmdB').addEventListener('click', function () { var t = $('text'); if (!SLASH.test(t.value)) t.value = '/' + t.value; edited(); t.focus(); slashMenu(); });
  $('text').addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229 || (V && V.key(e)) || e.key !== 'Enter' || e.shiftKey) return;   // 229：輸入法選字的 Enter（Safari 的 isComposing 已經是 false）
    if (TOUCH && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); submit();
  });
  $('text').addEventListener('paste', function (e) {
    var c = e.clipboardData; if (!c || !c.files || !c.files.length) return;
    if (/\S/.test(c.getData('text/plain'))) return;   // 從 Excel、Word 複製會同時帶一張圖：要的是字
    e.preventDefault(); addFiles(c.files);
  });
  $('send').addEventListener('click', function () { if (live) stop(); else submit(); });
  $('add').addEventListener('click', function () { if (canFile()) $('file').click(); });
  $('joinB').addEventListener('click', login); $('limB').addEventListener('click', function () { if (me && me.block === 'cap_qq') auth('discord', '/prosekai'); else login(); });   // 已登入時走 Discord 授權就是綁定
  $('own').addEventListener('click', openKeys); $('limO').addEventListener('click', openKeys);
  $('seen').hidden = !!store('localStorage', 'hi-seen');
  $('file').addEventListener('change', function (e) { addFiles(e.target.files); e.target.value = ''; if (!TOUCH) $('text').focus(); });
  $('down').addEventListener('click', function () { var f = V && V.next(); if (f) { pin = { to: f }; stick = false; top1(); return; } pin = null; stick = !!live; bottom(); if (!TOUCH) $('text').focus({ preventScroll: true }); });   // 觸控聚焦會叫出鍵盤，蓋住剛要看的回答
  $('warnX').addEventListener('click', function () { warn(''); });
  ['new1', 'new2'].forEach(function (k) { $(k).addEventListener('click', function () { drawer(false); if (fbUp) fbUp.close(true); if (!me) return; if (cur || $('msgs').firstChild) go(''); $('text').focus(); }); });
  $('menu').addEventListener('click', function () { side(true); if (me) loadChats().catch(function () {}); });
  $('close').addEventListener('click', function () { side(false); }); $('scrim').addEventListener('click', function () { drawer(false); });
  document.addEventListener('keydown', function (e) {   // 從最上面那層開始關，都沒有才關小窗
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
    if ($('app').classList.contains('open')) drawer(false); else if (fbUp && fbUp.isOpen) fbUp.back(); else if (DK && document.querySelector('.mu-pan')) M.closePanel(true); else if (DK) toDock('esc');
  });
  $('fbB').addEventListener('click', function () { openFb(true); }); $('fbS').addEventListener('click', function () { openFb(true); });
  if (DK) {
    $('x').addEventListener('click', function () { toDock('close'); }); $('big').addEventListener('click', function () { toDock('expand', { chat: cur }); });
    $('lim').insertBefore(quick('btn sm'), $('limB')); $('eg').parentNode.insertBefore(quick('more1 qk'), $('eg').nextSibling); var qk = quick(''); qk.insertBefore(ic('M13 3L5 13h6l-1 8 8-10h-6z'), qk.firstChild); $('new1').parentNode.insertBefore(qk, $('new1').nextSibling);
  }
  $('find').addEventListener('input', drawList);
  $('eg').addEventListener('click', function (e) { if (e.target.tagName !== 'BUTTON') return; if (e.target.className === 'run') { run(e.target.textContent); return; } $('text').value = e.target.textContent; edited(); $('text').focus(); });
  /* 回資源中心：回到進來前的那一頁與捲動位置，不是重開首頁；找不到（直接開這一頁）才照連結走 */
  Array.prototype.forEach.call(document.querySelectorAll('.home,.home2'), function (a) {
    a.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
      var n = window.navigation, l = n && n.entries ? n.entries() : [], i;
      for (i = n && n.currentEntry ? n.currentEntry.index - 1 : -1; i >= 0; i--) if (!l[i].sameDocument) { e.preventDefault(); n.traverseTo(l[i].key); return; }
      if (!l.length && store('sessionStorage', 'hi-from')) { e.preventDefault(); history.go(-(depth + 1)); }   // 沒有 Navigation API：本站入口會先記一筆
    });
  });
  $('msgs').addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-copy]'); if (b) copy(b.parentNode.nextSibling.textContent, b); });
  var hasFiles = function (e) { return me && e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; }, dropT = 0;
  document.addEventListener('dragover', function (e) { if (!hasFiles(e)) return; e.preventDefault(); $('drop').hidden = false; clearTimeout(dropT); dropT = setTimeout(function () { $('drop').hidden = true; }, 250); });   // dragleave 在子元素之間亂跳，改用「一陣子沒有 dragover」判斷離開
  document.addEventListener('drop', function (e) { if (!hasFiles(e)) return; e.preventDefault(); $('drop').hidden = true; addFiles(e.dataTransfer.files); });
  window.addEventListener('popstate', function () { depth = (history.state && history.state.n) || 0; if (me && idOf() !== cur) show(idOf()); });
  // 手機切到背景時連線常被系統掐掉卻不報錯；也可能卡住不動。太久沒收到任何東西（後端有心跳）就重接
  function alive() { if (live && !live.again && live.ctrl && !document.hidden && Date.now() - live.last > STALL) { live.last = Date.now(); live.ctrl.abort(); } }
  setInterval(alive, 5000);
  document.addEventListener('visibilitychange', function () { away(); if (document.hidden) return; if (live && Date.now() - live.last > 20000) live.last = 0; alive(); if (me) loadChats().catch(function () {}); });

  /* ---------- 給站長（js/hifb.js）：不經過 AI，不送 /hi ---------- */
  var fbP = null, fbUp = null;
  function fb() {
    return fbP || (fbP = import('/js/hifb.js?v=d888984fe0').then(function (m) {
      return (fbUp = m.create({
        mount: $('main'), h: h, T: T, api: api, icon: ic, dock: DK, touch: TOUCH, say: say, login: function (p) { auth(p, location.pathname + (LOCAL ? location.search : '') + location.hash); }, password: function () { fbUp.close(true); login(); },
        where: function () { return (dock && dock.env && dock.env.name) || BRAND; }, jp: function () { return !!(dock && dock.env && dock.env.srv === 'jp'); }, onClose: function () { $($('fbB').offsetWidth ? 'fbB' : 'fbS').focus(); }, quit: function () { toDock('close'); },
        onUnread: function (n, seen) { news(n); if (seen || (dock && dock.env && dock.env.unread !== n)) toDock('fb', { n: n, seen: seen }); }
      }));
    }, function (e) { fbP = null; throw e; }));
  }
  function openFb(focus) { fb().then(function (x) { drawer(false); x.open(focus); }, function () { warn('「給站長」載入失敗，請重新整理'); }); }
  function news(n) { flag('news', n > 0); $('fbB').setAttribute('aria-label', n > 0 ? '給站長（有新回覆）' : '給站長'); }
  function fbPoll() { if (!DK && !document.hidden && me && me.kind !== 'guest') fb().then(function (x) { if (!x.isOpen) x.refresh(); }, function () {}); }   // 小窗的紅點由母頁給

  /* ---------- 小窗 ---------- */
  function toDock(type, d) { if (dockP) dockP.then(function (x) { x.post(type, d); }, function () {}); }
  function away() { flag('away', document.hidden || !shown); }   // 看不到時頭像停下來；回答照常收
  function put(t) { if (fbUp) fbUp.close(true); if (!/\S/.test($('text').value)) { $('text').value = t; edited(); } $('text').focus(); }
  /* 首頁卡片按了送出：等開頁與舊對話載完才送；現在不能送就改成草稿。ok(1) 已送出、ok(0) 變草稿 */
  var upR, upP = new Promise(function (ok) { upR = ok; });
  async function fromHome(t, ok, vo) {   // vo：語音助手送的，回答要一路報回母頁
    if (vo) await loadVoice();
    upP.then(function () { return showP; }).then(ap).then(function () {
      if (!vo && direct(t)) { ok(1); return; }   // 語音助手要等回答再唸，照舊送 AI
      if (me && !live && !sending && !(me.block && !own()) && !files.length && !/\S/.test($('text').value)) { if (VO) VO.want = vo; send(t, [], true); ok(1); return; }
      var d = me ? $('text').value : store('sessionStorage', draftKey()); if (/\S/.test(d)) t = d + '\n' + t;   // 母頁收到回報會清掉它那一份
      if (me) $('text').value = t; store('sessionStorage', draftKey(), t); grow(); ok(0);
    });
  }
  if (DK) dockP = import('/js/hipage.js?v=a6756af6aa').then(function (m) {
    dock = m.connect({
      env: function (e, was) {
        flag('inl', e.inl); flag('wc', e.wc); flag('theme-dark', e.theme === 'dark'); flag('theme-light', e.theme === 'light'); news(e.unread); if (!was || was.page !== e.page) here();
        ready = ready.then(function () { if (e.lang !== (I18 ? I18.currentLang() : 'zh-TW')) return lang(e.lang).then(function () { scene(); drawList(); }); });
        if (was && was.me !== e.me) { if (fbUp) fbUp.refresh(); if (e.me !== (me && me.kind !== 'guest' ? 1 : 0)) boot(); }   // 在母頁登入或登出
      },
      open: function (view, focus) { shown = true; away(); if (view === 'fb') openFb(focus); else if (focus) { if (fbUp && fbUp.isOpen) fbUp.open(true); else $('text').focus(); } keep(); },
      hide: function () { shown = false; away(); if (VO) VO.stop(); },
      stop: stop, hold: function (on) { if (VO) VO.hold(on); else if (on && M) M.pause(); },
      send: fromHome,
      ask: function (t) { if (me) put(t); else later = t; },
      kb: function (on) { $('app').classList.toggle('kb', on); keep(); },
      music: function () { if (M) M.pause(); }
    });
    dock.post('ready', { v: 1 }); return dock;
  });

  /* ---------- 開始 ---------- */
  var stampsP = null;
  function stamps() { return stampsP || (stampsP = new Promise(function (ok) { var s = h('script', { src: './data/stamps.js' }); s.onload = s.onerror = ok; document.head.appendChild(s); })); }   // 資料檔的版本表
  async function lang(to) {   // 語言跟主站同一個設定（?lang= 或 sekai-lang）；繁中不用載任何東西。to：母頁換了語言
    var l = to || ''; if (!l) try { l = new URLSearchParams(location.search).get('lang') || ''; } catch (e) {} l = l || store('localStorage', 'sekai-lang');
    var f = { en: 'i18n-en.js', ja: 'i18n-ja.js', 'zh-CN': 'i18n-zh-hans.js' }[l]; if (!f) { if (I18) await I18.applyLang('zh-TW'); return; }
    try {
      var got = await Promise.all([import('/js/i18n.js?v=b6e3140e7d'), stamps()
        .then(function () { return import('/data/' + f + '?v=' + ((window.SC_DATA_V || {})[f] || 't' + Math.floor(Date.now() / 36e5))); })]);
      await got[0].applyLang(l, got[1].I18N); I18 = got[0];
    } catch (e) {}   // 翻譯載不到就用繁中，不擋聊天
  }
  /* 首頁介紹卡問的那一句（js/app.js 的 hiAsk）：只認 30 秒內寫的，讀了就刪，重新整理與返回都不會再送一次。
     先當成草稿放進輸入框：額度用完、連不上、要登入時字都還在 */
  var asked = '', kept = '', t0 = Date.now();   // kept：原本就有還沒送的新對話草稿，等這句送出再放回去，不蓋掉
  if (!DK) try { var qs = JSON.parse(store('sessionStorage', 'hi-ask') || 'null'), age = qs ? Date.now() - qs.at : -1; store('sessionStorage', 'hi-ask', ''); if (qs && typeof qs.t === 'string' && age >= 0 && age < 30000 && !idOf()) asked = qs.t.slice(0, 2000); } catch (e) {}
  if (asked) { kept = store('sessionStorage', 'hi-draft:new') || ''; store('sessionStorage', 'hi-draft:new', asked); $('text').value = asked; }
  var ready = lang(); ready.then(function () { if (own()) loadKeys().catch(function () {}); });   // 等語言：帶供應商名稱的句子要用 T() 先翻，事後翻不到
  async function boot() {
    try { await Promise.all([loadMe(), ready.then(loadChars)]); } catch (e) { await ready; flush(); if (e.status !== 401 && e.code !== 'no_access') gate(e); upR(); return; }
    if (!me) { flush(); upR(); return; }
    if (!store('localStorage', 'hi-grade')) pref.grade = me.default_grade || GRADE;   // 訪客預設一年生：同樣的額度能問比較多題
    flag('gate', false); fit(); grow();
    loadChats().catch(function (e) { if (me) warn(e.message); });
    showP = show(idOf()); upR(); if (later) { put(later); later = ''; }
    if (asked && !cur) { asked = ''; setTimeout(function () { if (!cur) submit(); }, STILL.matches ? 0 : Math.max(0, 500 - (Date.now() - t0))); booting = queued = false; button(); } else flush(true);   // 等進場的放大（0.36 秒）播完再送：送出會把輸入框移到底部，兩個動作疊在一起會先往上再往下跳
    loadVoice(); loadMusic();   // 本站正在播的歌要接著播，所以不等第一次按音符鈕
  }
  if (store('sessionStorage', 'hi-fb-open')) { store('sessionStorage', 'hi-fb-open', ''); openFb(false); }   // 為了送出去登入，回來接著寫
  setTimeout(fbPoll, 3000); setInterval(fbPoll, 90000);
  boot();
})();
