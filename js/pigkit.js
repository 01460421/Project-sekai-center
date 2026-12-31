/* 「我的小豬」頁（pig.html）的純函式：不碰畫面、不連網，tests/pig-page.mjs 直接測。
   外來的字只會被當成字串回傳，色碼與造型代號在這裡過白名單。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var TABS = ['card', 'pig', 'play', 'top'], HEX = /^#[0-9a-f]{6}$/i;
  function str(v) { return typeof v === 'string' ? v : typeof v === 'number' && isFinite(v) ? String(v) : ''; }   // 物件、陣列、null 一律當空字串，不會印出 [object Object]
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- 連結 ---------- */
  /* '#t=<token>&p=card' → { t, p }；p 不在四個分頁裡就是空字串 */
  function readHash(hash) {
    var o = { t: '', p: '' }, s = str(hash).replace(/^#/, '');
    s.split('&').forEach(function (kv) {
      var i = kv.indexOf('='), k = i < 0 ? kv : kv.slice(0, i), v = i < 0 ? '' : kv.slice(i + 1);
      try { v = decodeURIComponent(v); } catch (e) {}
      if (k === 't' && !o.t) o.t = v; else if (k === 'p' && !o.p && TABS.indexOf(v) >= 0) o.p = v;
    });
    return o;
  }
  /* 連結前半段的內容（只給畫面用；真正的驗證在後端） */
  function peek(tok) {
    var p = str(tok).split('.'); if (p.length !== 2 || !p[0] || !p[1]) return null;
    try {
      var s = p[0].replace(/-/g, '+').replace(/_/g, '/'), o = '', i; while (s.length % 4) s += '=';
      s = (root.atob || function (x) { return Buffer.from(x, 'base64').toString('binary'); })(s);
      for (i = 0; i < s.length; i++) o += '%' + ('0' + s.charCodeAt(i).toString(16)).slice(-2);
      var j = JSON.parse(decodeURIComponent(o)); return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
    } catch (e) { return null; }
  }
  /* 連結 → { qq, gid, expired, name }；連結壞掉回 null。QQ 的連結只帶群代號，機器人認的是 qqg_ 開頭 */
  function who(tok, nowMs) {
    var j = peek(tok); if (!j) return null; var qq = j.k !== 'dc', g = str(j.g);
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(g)) g = '';
    return { qq: qq, gid: g ? (qq && !/^qqg_/.test(g) ? 'qqg_' : '') + g : '', expired: !!(j.e && +j.e * 1000 < (nowMs == null ? Date.now() : nowMs)), name: str(j.n).slice(0, 40) };
  }
  /* 看得到哪幾個分頁：管理員關掉的不出現 */
  function tabs(feat) { feat = feat || {}; return TABS.filter(function (t) { return t === 'pig' ? feat.farm !== false : t === 'play' ? feat.game !== false && feat.farm !== false : true; }); }
  function tabOf(p, feat) { var l = tabs(feat); return l.indexOf(p) >= 0 ? p : 'card'; }

  /* ---------- 顏色 ---------- */
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function hex(a) { return '#' + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function mix(a, b, t) { a = rgb(a); b = rgb(b); return hex(a.map(function (v, i) { return v + (b[i] - v) * t; })); }
  function lum(c) { var a = rgb(c).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
  function contrast(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  function okHex(c) { return typeof c === 'string' && HEX.test(c) ? c.toLowerCase() : ''; }
  function worst(ink, bgs) { return Math.min.apply(null, bgs.map(function (b) { return contrast(ink, b); })); }
  /* 字色在這幾個底上都要 ≥ need；不夠就往黑或白靠，哪邊比較清楚走哪邊 */
  function readable(ink, bgs, need) {
    var k, c, best = ink, bw = worst(ink, bgs), ends = ['#000000', '#ffffff'], e, t;
    if (bw >= need) return ink;
    for (e = 0; e < 2; e++) for (k = 1; k <= 20; k++) { c = mix(ink, ends[e], k / 20); t = worst(c, bgs); if (t >= need) return c; if (t > bw) { bw = t; best = c; } }
    return best;
  }
  var DEF = { colors: ['#fbe6dc', '#f9efd9', '#dfeaf4'], panel: '#fffaf2', ink: '#70493f', sub: '#85706a', accent: '#e79a7f' };
  /* 機器人給的一組底色 → 可以直接寫進 style 的 CSS 變數（值全部是檢查過的 #rrggbb）。
     名片上的字只放在 panel 與 cell 兩種底上：ink、sub 對這兩個底的對比 ≥ 4.5；onAccent 是放在 accent 上的字。
     壞掉的色碼整個丟掉，換成預設那一格。 */
  function themeVars(t) {
    t = t && typeof t === 'object' ? t : {};
    var cs = (Array.isArray(t.colors) ? t.colors : []).map(okHex).filter(Boolean).slice(0, 3), v = {}, on;
    if (!cs.length) cs = DEF.colors.slice(); while (cs.length < 3) cs.push(cs[cs.length - 1]);
    v.c1 = cs[0]; v.c2 = cs[1]; v.c3 = cs[2];
    v.panel = okHex(t.panel) || DEF.panel;
    v.ink = okHex(t.ink) || DEF.ink; v.sub = okHex(t.sub) || DEF.sub; v.accent = okHex(t.accent) || DEF.accent;
    v.cell = mix(v.panel, lum(v.panel) > .4 ? '#000000' : '#ffffff', .05);
    var ink = readable(v.ink, [v.panel, v.cell], 4.6), sub = readable(v.sub, [v.panel, v.cell], 4.6);
    if (worst(ink, [v.panel, v.cell]) < 4.5 || worst(sub, [v.panel, v.cell]) < 4.5) { v.cell = v.panel; ink = readable(v.ink, [v.panel], 4.5); sub = readable(v.sub, [v.panel], 4.5); }   // 不深不淺的底：格子不另外上色
    v.ink = ink; v.sub = sub;
    on = contrast('#ffffff', v.accent) >= contrast('#2f2338', v.accent) ? '#ffffff' : '#2f2338';
    v.onAccent = readable(on, [v.accent], 4.5);
    v.line = mix(v.panel, v.ink, .16);
    return v;
  }
  /* 底色清單：代號要是小寫英文、名字截短；顏色照 themeVars 檢查 */
  function bgList(bgs, theme) {
    return (Array.isArray(bgs) ? bgs : []).filter(function (b) { return b && typeof b === 'object' && /^[a-z]{1,12}$/.test(str(b.id)); }).slice(0, 16).map(function (b) {
      var own = Array.isArray(b.colors) && b.colors.some(okHex);
      return { id: b.id, name: str(b.name).slice(0, 12) || b.id, vars: themeVars(own ? b : theme) };
    });
  }

  /* ---------- 小豬圖 ---------- */
  var LOOKS = ('abstract-pig alien-pig apple-of-eye-pig bamboo-pig big-lazy-pig black-pig black-white-pig burger-pig chef-pig chocolate-pig clean-pig coder-pig computer-pig crystal-pig curator-pig delivery-pig doll-pig early-class-pig everest-pig goblin-pig heaven-pig homebody-pig jewelry-pig juliet-pig lao_zhu_li leek-pig lemon-pig magic-pig mechanical-pig muscle-pig pearl-pig pig-ball pig-bun pig-cat pig-die pig-skin-milk pig-souffle pig-stamp pig-turtle pig pig_god piggy-bank pigsleep pork-floss prison-break-pig protagonist-pig rainbow-pig repeater-pig salmon-sushi-pig snow-pig soul-pig stuck-pig study-pig suckling-pig tangyuan_pig taxi-pig teammate-pig tiramisu-pig upper-class-pig watermelon-pig wild-boar world-ruler-pig').split(' ');
  function pigImg(look) { return './img/pig/' + (LOOKS.indexOf(str(look)) >= 0 ? look : 'pig') + '.webp'; }

  /* ---------- 時間 ---------- */
  /* 還要幾秒：只用機器人給的 now 算，不看裝置的鐘 */
  function left(nextAt, now) { nextAt = num(nextAt); now = num(now); return nextAt == null || now == null ? 0 : Math.max(0, Math.ceil(nextAt - now)); }
  function leftText(sec) {
    sec = Math.max(0, Math.round(+sec || 0)); if (!sec) return '';
    var m = Math.ceil(sec / 60), h = Math.floor(m / 60);
    return '還要 ' + (sec < 60 ? sec + ' 秒' : h ? h + ' 小時' + (m % 60 ? ' ' + m % 60 + ' 分鐘' : '') : m + ' 分鐘');
  }
  /* epoch 秒 → 台北時間「12/31 18:05」 */
  function when(sec) { sec = num(sec); if (sec == null || sec <= 0) return ''; var d = new Date(sec * 1000 + 288e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }

  /* ---------- 名片 ---------- */
  function fmt(v, digits) { v = num(v); if (v == null || v <= 0) return ''; var p = Math.pow(10, digits || 0); return String(Math.round(v * p) / p); }
  function comma(v) { v = num(v); return v == null || v <= 0 ? '' : String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ','); }
  /* 機器人的名片資料 → 畫面要的樣子。缺欄位、null 都不炸；倍率與綜合力沒登記是空字串（畫面寫「還沒登記」），時數 0 就是 0 */
  function cardModel(c) {
    c = c && typeof c === 'object' ? c : {};
    var b = c.bonus && typeof c.bonus === 'object' ? c.bonus : {}, p = c.power && typeof c.power === 'object' ? c.power : {}, h = c.hours && typeof c.hours === 'object' ? c.hours : null,
      a = c.attend && typeof c.attend === 'object' ? c.attend : null, g = c.pig && typeof c.pig === 'object' ? c.pig : null, rb = c.rank_bind && typeof c.rank_bind === 'object' ? c.rank_bind : {}, name = str(c.name).trim(), n = name.length;
    var hr = function (k) { var v = h ? num(h[k]) : null; return v == null ? '' : String(Math.round(v * 10) / 10); };
    var cells = [
      { k: 'push', label: '本期推車', v: hr('push'), unit: '小時' }, { k: 's6', label: '本期 S6', v: hr('s6'), unit: '小時' }, { k: 'run', label: '本期跑者', v: hr('run'), unit: '小時' },
      { k: 'rank', label: '時數名次', v: h && num(h.rank) > 0 ? '第 ' + Math.round(h.rank) + (num(h.of) > 0 ? '／' + Math.round(h.of) : '') : '', unit: '' },
      { k: 'b1', label: '推手倍率', v: fmt(b.pusher, 2), unit: '' }, { k: 'b2', label: 'S6 倍率', v: fmt(b.s6, 2), unit: '' },
      { k: 'pw', label: '綜合力', v: comma(p.pusher) || comma(p.s6) || comma(p.runner), unit: '' }
    ];
    if (fmt(b.second, 2)) cells.push({ k: 'b3', label: '雙開倍率', v: fmt(b.second, 2), unit: '' });
    if (fmt(b.runner, 2)) cells.push({ k: 'b4', label: '跑者倍率', v: fmt(b.runner, 2), unit: '' });
    cells.forEach(function (x) { x.empty = x.v === ''; if (x.empty) { x.v = x.k === 'push' || x.k === 's6' || x.k === 'run' || x.k === 'rank' ? '還沒有' : '還沒登記'; x.unit = ''; } });
    return {
      name: name.length > 24 ? name.slice(0, 23) + '…' : name || '還沒有名字', size: n <= 6 ? 'l' : n <= 12 ? 'm' : 's',
      guild: str(c.guild).trim().slice(0, 40), range: h ? str(h.range).slice(0, 24) : '', upcoming: h && num(h.upcoming) > 0 ? Math.round(h.upcoming) : 0,
      pig: g ? { img: pigImg(g.look), name: str(g.name).trim().slice(0, 16) || '小豬', level: num(g.level) > 0 ? Math.round(g.level) : 0, title: str(g.title).slice(0, 12) } : null,
      cells: cells, multi: str(c.multi).slice(0, 12),
      attend: a && num(a.total) > 0 ? { rate: Math.max(0, Math.min(100, Math.round(num(a.rate) || 0))), ontime: Math.round(num(a.ontime) || 0), late: Math.round(num(a.late) || 0), noshow: Math.round(num(a.noshow) || 0), total: Math.round(a.total) } : null,
      badges: (Array.isArray(c.badges) ? c.badges : []).map(function (x) { return str(x && typeof x === 'object' ? x.name || x.label : x).slice(0, 12); }).filter(Boolean).slice(0, 12),
      updated: when(b.updated), since: when(c.since).split(' ')[0],
      bg: /^[a-z]{1,12}$/.test(str(c.bg)) ? c.bg : '',
      ids: rb.bound && Array.isArray(rb.ids) ? rb.ids.map(str).filter(function (x) { return /^\d{6,20}$/.test(x); }) : []
    };
  }

  /* ---------- 錯誤 ---------- */
  /* 後端的回應 → 沒事回 null，有事回 { status, code, msg, next_at }。機器人的形狀是 {error:一句話, code}，後端代理的是 {error:代號, message}。
     200 但沒有 pig_api：主機是還不認得這個功能的舊版 */
  function fail(status, j) {
    j = j && typeof j === 'object' && !Array.isArray(j) ? j : null; status = +status || 0;
    if (status >= 200 && status < 300) { if (j && j.pig_api >= 1) return null; return { status: status, code: j ? 'host_old' : 'bad_json', msg: '', next_at: null }; }
    var e = j ? str(j.error) : '', word = /^[a-z][a-z0-9_]{1,40}$/.test(e), code = j && /^[a-z][a-z0-9_]{1,40}$/.test(str(j.code)) ? j.code : word ? e : '';
    return { status: status, code: code, msg: (j ? str(j.message) : '') || (word ? '' : e), next_at: j ? num(j.next_at) : null, raw: e.slice(0, 300), body: j };
  }
  var HOW_LINK = '回群裡再打一次指令，用新的連結打開';
  /* 代號 → [原因, 下一步]。$ 會換成機器人或後端自己給的那句話 */
  var ERR = {
    host_old: ['機器人還沒更新到有這個功能的版本', '請告訴管理員：機器人要更新'],
    not_pig: ['這個群還沒有開豬圈版', '請管理員在群裡切到豬圈版之後再打開這一頁'],
    not_registered: ['你還沒有登記', '先在群裡登記倍率，再回來這一頁'],
    off: ['管理員把這個功能關掉了', '想用的話請管理員到名片頁最下面打開'],
    limit: ['$', ''], cooldown: ['$', ''],
    no_round: ['這一局已經失效了', '再開一局就好，次數沒有被扣'],
    bad_input: ['$', '改一下再送一次'], bad_pig: ['$', '改一下再送一次'], bad_query: ['$', '重新整理這一頁再試'],
    need_admin: ['只有管理員能改這個', ''],
    no_image: ['名片圖片畫不出來', '等一下再試一次；一直這樣請告訴管理員'], host_error: ['$', '把這句話告訴管理員'],
    too_many: ['操作太頻繁', '等一下再試'],
    link_missing: ['沒有帶到你的專屬連結', HOW_LINK], link_bad: ['這個連結不能用，可能沒有複製完整', HOW_LINK], link_expired: ['連結過期了', HOW_LINK],
    no_access: ['這個連結只能看發出連結的那個群', '要看別的群，到那個群裡打指令拿連結'],
    need_login: ['還沒有登入', '用群裡拿到的連結打開，或先到主站登入'],
    need_identity: ['認不出你是哪個群的成員', '先到主站把帳號綁定，或用群裡拿到的連結打開'],
    need_gid: ['不知道要看哪個群', HOW_LINK], bad_gid: ['群的代號不對', HOW_LINK],
    bot_timeout: ['機器人太久沒有回應', '稍後再試'], bot_unreachable: ['連不上機器人', '稍後再試；一直這樣請告訴管理員機器人可能沒開'],
    bot_bad_response: ['機器人回了看不懂的內容', '稍後再試；一直這樣請告訴管理員'], bad_json: ['伺服器回了看不懂的內容', '稍後再試；一直這樣請告訴管理員'],
    bad_signature: ['機器人沒有通過這次驗證', '請告訴管理員檢查機器人與網站的金鑰'], car_not_configured: ['網頁功能還沒設定好', '請告訴管理員'],
    network: ['網路連不上', '檢查一下網路再試'], timeout: ['等了很久都沒有回應', '稍後再試'], too_large: ['送出的內容太大了', '']
  };
  ERR.bot_not_updated = ERR.host_old; ERR.busy = ERR.rate_limited = ERR.too_many; ERR.bot_gateway_error = ERR.bot_unreachable;
  var BY_STATUS = { 401: 'link_expired', 429: 'too_many', 502: 'bot_unreachable', 503: 'bot_unreachable', 504: 'bot_timeout' };
  var MAYBE = '可能已經送出了，重新整理看看';
  /* 你自己的狀態，不是哪裡壞了：不印小字代碼 */
  var QUIET = {}; 'not_pig not_registered off limit cooldown no_round bad_input bad_pig need_admin busy too_many rate_limited link_missing link_bad link_expired no_access need_login need_identity need_gid network timeout too_large'.split(' ').forEach(function (k) { QUIET[k] = 1; });
  var PYEXC = /^[A-Za-z_]*(?:Error|Exception)\b/;
  /* → { code, why 原因, how 下一步, wait 還要幾秒, note 小字的代碼, show 要不要印 note }。o.write＝寫入；o.now＝機器人的現在時間；o.cn＝要簡體。
     共用的句子與代碼的拆法在 js/helper-boot.js 的 HelperErr（跟設定頁、班表頁同一套），ERR 只放這一頁自己的狀態。e 也可以是頁面自己丟的 Error */
  function errInfo(e, o) {
    o = o || {}; var H = root.HelperErr, hr = null;
    if (e && typeof e.stack === 'string') {
      hr = H ? H.read(e instanceof Error ? e : new Error(str(e.message)), o.cn) : null;
      return { code: 'page', why: (hr && hr.hi) || '機器人回的資料這一頁讀不懂', how: '', wait: 0, note: hr ? str(hr.note).slice(0, 120) : 'Error', show: true };
    }
    e = e && typeof e === 'object' ? e : {};
    var st = +e.status || 0, code = str(e.code), msg = str(e.msg).slice(0, 200), r = ERR[code], why, how, wait, note, b = e.body && typeof e.body === 'object' && !Array.isArray(e.body) ? e.body : {};
    if (code && typeof b.code !== 'string') b = { code: code, files: b.files, upstream: b.upstream };
    hr = H ? H.read({ code: str(e.raw) || code, status: st, body: b }, o.cn) : null;
    if (PYEXC.test(msg)) msg = '';   // 機器人沒接住的例外原文不照登
    if (!r && st === 403) r = ERR.no_access; if (!r && BY_STATUS[st] && !(hr && (hr.hi || hr.lo)) && !msg) r = ERR[BY_STATUS[st]];
    if (st === 401 && code !== 'need_login' && code !== 'need_identity' && code !== 'link_missing' && code !== 'link_bad') r = ERR.link_expired;
    if (hr && hr.hi && !(st === 401)) { why = hr.hi; how = ''; }
    else if (r) { why = r[0] === '$' ? msg || (code === 'limit' ? '今天的次數用完了' : code === 'cooldown' ? '還在冷卻' : code === 'host_error' ? '機器人那邊出了沒料到的錯' : '送出的內容不對') : r[0]; how = r[1]; }
    else if (msg) { why = msg; how = ''; }
    else if (hr && hr.lo) { why = hr.lo; how = ''; }
    else { why = '出了沒有預期到的狀況'; how = '請把下面的代碼告訴管理員'; }
    if (hr && hr.files) how = (how ? how + '。' : '') + hr.files;
    wait = left(e.next_at, o.now == null ? e.now : o.now);
    if (wait) how = leftText(wait) + (code === 'limit' ? '才會重新算' : '') + (how ? '。' + how : '');
    if (o.write && (code === 'timeout' || code === 'network' || code === 'bot_timeout' || st === 504)) how = MAYBE;
    note = (hr ? str(hr.note) : [/^[\x21-\x7e]+$/.test(code) ? code : '', st || ''].filter(Boolean).join(' ')).slice(0, 120); if (/^\d+$/.test(note)) note = 'HTTP ' + note;
    return { code: code || (st ? 'http_' + st : 'unknown'), why: why, how: how, wait: wait, note: note, show: !!note && !QUIET[code] && r !== ERR.link_expired && r !== ERR.no_access && r !== ERR.too_many };
  }
  /* 一句話版：「原因。下一步（代碼）」 */
  function errText(e, o) { var x = errInfo(e, o); return x.why.replace(/[。.]$/, '') + (x.how ? '。' + x.how : '') + (x.show ? '（' + x.note + '）' : ''); }

  /* ---------- 下載 ---------- */
  function imgOk(s) { return typeof s === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/]+=*$/.test(s.length > 4096 ? s.slice(0, 4096).replace(/=+$/, '') : s) && s.length < 3e6; }
  function icsOk(s) { return typeof s === 'string' && /^BEGIN:VCALENDAR\r?\n/.test(s) && s.length < 4e5; }
  function icsHref(s) { return icsOk(s) ? 'data:text/calendar;charset=utf-8,' + encodeURIComponent(s) : ''; }
  /* 防重送用的代號：16 個字，符合 [A-Za-z0-9_-]{8,24} */
  function rid(rnd) {
    var A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-', s = '', i, b = null;
    if (!rnd) { try { b = new Uint8Array(16); (root.crypto || root.msCrypto).getRandomValues(b); } catch (e) { b = null; } }
    for (i = 0; i < 16; i++) s += A.charAt(b ? b[i] & 63 : Math.floor((rnd || Math.random)() * 64) & 63);
    return s;
  }

  /* ---------- 接飼料 ---------- */
  /* 狀態機：五條路，東西每半秒掉一個。會動的玩法＝豬移到那條路接；靜態玩法＝東西出現在某條路上，點那條路就拿到。
     kind：1 飼料 +1、2 金飼料 +3、3 泥巴 −2（不會扣到 0 以下）。分數上限＝秒數 × 4，跟機器人夾的一樣。 */
  var LANES = 5, GAP = .5, FALL = 1.6, SHOW = 1, PTS = [0, 1, 3, -2];
  function rng(seed) { var a = (seed >>> 0) || 1; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function make(o) {
    o = o || {}; var sec = Math.max(5, Math.min(120, Math.round(+o.seconds || 30))), r = rng(o.seed == null ? Math.floor(Math.random() * 4294967296) : o.seed), items = [], t, lane = 2, k, d;
    for (t = FALL; t <= sec - .2; t += GAP) {
      d = [-2, -1, 1, 2][Math.floor(r() * 4)]; lane = lane + d < 0 || lane + d >= LANES ? lane - d : lane + d; k = r();   // 連續兩個不會在同一條路
      items.push({ at: Math.round(t * 100) / 100, lane: lane, kind: k < .7 ? 1 : k < .82 ? 2 : 3, got: 0 });
    }
    return { seconds: sec, still: !!o.still, t: 0, score: 0, cap: sec * 4, lane: 2, items: items, over: false, hit: 0, miss: 0, last: null };
  }
  function add(g, it, got) { it.got = got; if (got === 1) { g.score = Math.max(0, Math.min(g.cap, g.score + PTS[it.kind])); g.hit++; g.last = { kind: it.kind, at: g.t, lane: it.lane }; } else if (it.kind !== 3) g.miss++; }
  function move(g, lane) { if (!g.over) g.lane = Math.max(0, Math.min(LANES - 1, Math.round(+lane || 0))); return g; }
  /* 往前走 dt 秒（一次最多算 0.25 秒，分頁卡住回來不會一口氣跳完） */
  function tick(g, dt) {
    if (g.over) return g; g.t = Math.min(g.seconds, g.t + Math.max(0, Math.min(.25, +dt || 0)));
    g.items.forEach(function (it) { if (it.got || it.at > g.t) return; add(g, it, !g.still && it.lane === g.lane ? 1 : -1); });
    if (g.t >= g.seconds) g.over = true;
    return g;
  }
  /* 靜態玩法：點某一條路。那條路上現在有東西就拿（泥巴也算拿到，會扣分）；回拿到的那一個或 null */
  function tap(g, lane) {
    if (g.over || !g.still) return null; move(g, lane);
    for (var i = 0; i < g.items.length; i++) { var it = g.items[i]; if (!it.got && it.lane === g.lane && it.at - SHOW <= g.t && it.at > g.t) { add(g, it, 1); return it; } }
    return null;
  }
  /* 現在畫面上有哪些：y 0（頂）→ 1（豬的位置）；靜態玩法 y 一律 0.5 */
  function view(g) {
    var span = g.still ? SHOW : FALL;
    return g.items.filter(function (it) { return !it.got && it.at - span <= g.t && it.at > g.t; }).map(function (it) { return { lane: it.lane, kind: it.kind, y: g.still ? .5 : 1 - (it.at - g.t) / FALL, left: it.at - g.t }; });
  }
  function best(g) { var s = 0; g.items.forEach(function (it) { if (it.kind !== 3) s += PTS[it.kind]; }); return Math.min(g.cap, s); }
  /* 幾分算第幾檔：tiers 裡 ≤ score 的個數（跟機器人的算法一樣，只用來在畫面上預告） */
  function tier(score, tiers) { return (Array.isArray(tiers) ? tiers : []).filter(function (t) { return num(t) != null && t <= score; }).length; }
  var catchGame = { LANES: LANES, FALL: FALL, SHOW: SHOW, PTS: PTS, make: make, move: move, tick: tick, tap: tap, view: view, best: best, tier: tier, rng: rng };

  root.PigKit = { TABS: TABS, readHash: readHash, peek: peek, who: who, tabs: tabs, tabOf: tabOf, contrast: contrast, mix: mix, themeVars: themeVars, bgList: bgList, LOOKS: LOOKS, pigImg: pigImg, left: left, leftText: leftText, when: when,
    cardModel: cardModel, fail: fail, errInfo: errInfo, errText: errText, ERR: ERR, imgOk: imgOk, icsOk: icsOk, icsHref: icsHref, rid: rid, catchGame: catchGame };
})(typeof window !== 'undefined' ? window : globalThis);
