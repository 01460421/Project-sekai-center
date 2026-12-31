/* QQ 群猪圈版的成員網頁（qq.html）：报班、班表、排名、我的，管理員另外能換整組顏色。只有 qq_bot_style 是 neko 的群會用；原版群開的是 sch.html。
   身分只看機器人簽的連結（X-Car-Link），跟 sch.html 走同一組 /car/link API；誰能做什麼由機器人判斷，這頁只呈現與送出。
   前半 QQKit 是純函式（tests/qq-page.mjs 直接測），後半是畫面。外來文字一律 textContent。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  /* ================= 純函式 ================= */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(String(h).substr(i, 2), 16); }); }
  function hex(a) { return '#' + a.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function mix(a, b, t) { a = rgb(a); b = rgb(b); return hex(a.map(function (v, i) { return v + (b[i] - v) * t; })); }
  function hsl(h, s, l) {
    h = ((h % 360) + 360) % 360; var c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(h / 60 % 2 - 1)), m = l - c / 2, k = Math.floor(h / 60);
    return hex([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][k].map(function (v) { return (v + m) * 255; }));
  }
  function toHsl(c) {
    var a = rgb(c).map(function (v) { return v / 255; }), M = Math.max(a[0], a[1], a[2]), m = Math.min(a[0], a[1], a[2]), d = M - m, l = (M + m) / 2, h = 0;
    if (d) h = M === a[0] ? (a[1] - a[2]) / d : M === a[1] ? 2 + (a[2] - a[0]) / d : 4 + (a[0] - a[1]) / d;
    return [Math.round((h * 60 + 360) % 360), d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
  }
  function lum(c) { var a = rgb(c).map(function (v) { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
  function contrast(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); }
  function worst(ink, bgs) { return Math.min.apply(null, bgs.map(function (b) { return contrast(ink, b); })); }
  function darker(ink, bgs) { for (var i = 0; i < 40 && worst(ink, bgs) < 4.6; i++) ink = mix(ink, '#2f2338', .08); return ink; }

  /* 一組顏色：bg 背景 3 色、hero 主卡 3 色、hues 四個分區的色相（時速、周回、場分、前後名次）。
     形狀、代號、上下限都跟機器人的 neko_qq_draw.theme()／THEMES 一樣，預覽到的就是存進去的 */
  var INK = '#4b3a4e', HEX = /^#[0-9a-f]{6}$/;
  var PRE = [
    { id: 'candy', name: '糖果', bg: ['#fde8ee', '#fff4e4', '#e4f0fb'], hero: ['#a8d0ff', '#cdbcff', '#ffb8d4'], hues: [214, 338, 42, 155], re: /糖果|默认|預設|原本|彩色|缤纷|活泼|可爱/ },
    { id: 'sea', name: '海边', bg: ['#fde9d2', '#dff3f8', '#cfe6fb'], hero: ['#9fe0f0', '#a9ccff', '#ffd2b8'], hues: [200, 175, 35, 215], re: /海|沙滩|沙灘|夏|清爽|天空|蓝|藍|水/ },
    { id: 'berry', name: '草莓牛奶', bg: ['#ffe6ec', '#fff3ee', '#ffe9f3'], hero: ['#ffc2d1', '#ffd3dc', '#ffe3c9'], hues: [345, 330, 20, 5], re: /草莓|牛奶|粉|少女|甜|樱|櫻|桃|红|紅/ },
    { id: 'dusk', name: '晚霞', bg: ['#ffe0cf', '#f6dcf0', '#dcd8fb'], hero: ['#ffc59a', '#ffabb9', '#c9b2ff'], hues: [265, 340, 25, 300], re: /晚霞|夕|黄昏|黃昏|傍晚|日落|橘|橙|秋/ },
    { id: 'mint', name: '薄荷', bg: ['#e6f7ee', '#f7fbef', '#dff3f0'], hero: ['#a9ead0', '#c9f0b8', '#a8e2ec'], hues: [160, 95, 45, 190], re: /薄荷|绿|綠|森林|草地|春|抹茶|自然/ },
    { id: 'grape', name: '葡萄', bg: ['#ece4fb', '#f8effb', '#dfe2fc'], hero: ['#c9b4ff', '#e6b8fa', '#b5c4ff'], hues: [268, 300, 235, 330], re: /葡萄|紫|梦|夢|星空|夜|芋/ },
    { id: 'lemon', name: '柠檬', bg: ['#fff6d6', '#fffbee', '#ffecd6'], hero: ['#ffe48a', '#ffd4a3', '#d9ee9e'], hues: [48, 28, 85, 15], re: /柠檬|檸檬|黄|黃|阳光|陽光|布丁|焦糖|奶油|蜂蜜|暖/ }
  ];
  var CHAR = '一歌 ichika 33aaee|咲希 saki ffdd44|穗波 honami ee6666|志步 shiho bbdd22|实乃理 實乃理 minori ffccaa|遥 遙 haruka 99ccff|爱莉 愛莉 airi ffaacc|雫 shizuku 99eedd|心羽 kohane ff6699|杏 an 00bbdd|彰人 akito ff7722|冬弥 冬彌 toya 0077dd|司 tsukasa ffbb00|笑梦 笑夢 emu ff66bb|宁宁 寧寧 nene 33dd99|类 類 rui bb88ee|奏 kanade bb6688|真冬 mafuyu 8888cc|绘名 繪名 ena ccaa88|瑞希 mizuki ddaacc|初音 未来 未來 miku 33ccbb|铃 鈴 rin ffcc11|连 連 len ffee11|流歌 luka ffbbcc|meiko dd4444|kaito 3366cc'
    .split('|').map(function (x) { var a = x.split(' '), c = a.pop(); return { n: a, c: '#' + c }; });
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fit(c, lo, hi, sat) { var h = toHsl(c), S1 = h[1] > .04 ? clamp(h[1], sat, 1) : h[1]; return h[2] >= lo && h[2] <= hi && S1 === h[1] ? c : hsl(h[0], S1, clamp(h[2], lo, hi)); }
  function name(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF<>@]/g, '').trim().slice(0, 10); }
  /* 外來的一組顏色 → 檢查格式、夾住深淺、字不夠清楚就把底調亮；形狀不對回 null */
  function fix(t) {
    if (typeof t === 'string') { for (var i = 0; i < PRE.length; i++) if (PRE[i].id === t) return fix(PRE[i]); return HEX.test(t.toLowerCase()) ? ofHue(toHsl(t)[0], toHsl(t)[1]) : null; }
    if (!t || typeof t !== 'object') return null;
    var three = function (a) { return Array.isArray(a) && a.length === 3 && a.every(function (c) { return typeof c === 'string' && HEX.test(c.toLowerCase()); }); }, bg = t.bg == null ? PRE[0].bg : t.bg, hu = t.hues;
    if (!three(bg) || !three(t.hero) || !Array.isArray(hu) || hu.length !== 4 || !hu.every(function (h) { return typeof h === 'number' && isFinite(h); })) return null;
    for (var j = 0; j < PRE.length; j++) if (same(PRE[j], { bg: bg, hero: t.hero, hues: hu })) return { name: PRE[j].name, bg: bg.slice(), hero: t.hero.slice(), hues: hu.slice() };   // 內建的不夾
    var o = { name: name(t.name) || '自己配的', bg: bg.map(function (c) { return fit(c.toLowerCase(), .87, .975, .25); }), hero: t.hero.map(function (c) { return fit(c.toLowerCase(), .78, .91, .45); }), hues: hu.map(function (h) { return ((Math.round(h) % 360) + 360) % 360; }) };
    o.hero = o.hero.map(function (c) { for (var q = toHsl(c), l = q[2]; contrast(INK, c) < 4.7 && l < .91;) c = hsl(q[0], q[1], l = Math.min(.91, l + .01)); return c; });
    return o;
  }
  function idOf(t) { for (var i = 0; i < PRE.length; i++) if (same(fix(PRE[i]), t)) return PRE[i].id; return ''; }
  function same(a, b) { return JSON.stringify([a.bg, a.hero, a.hues]) === JSON.stringify([b.bg, b.hero, b.hues]); }
  function vars(t) {
    var h = t.hero, all = h.concat([mix(h[0], h[1], .5), mix(h[1], h[2], .5)]), candy = same(t, fix(PRE[0])), v = {}, soft = candy ? '#f4eefb' : hsl(t.hues[0], .5, .955);
    v.ink = INK; v.b1 = t.bg[0]; v.b2 = t.bg[1]; v.b3 = t.bg[2]; v.h1 = h[0]; v.h2 = h[1]; v.h3 = h[2];
    v.m1 = mix(h[0], '#ffffff', .22); v.m2 = mix(h[1], '#ffffff', .22); v.soft = soft;
    v.g1 = candy ? '#ffd0a8' : h[0]; v.g2 = candy ? '#ffb1cd' : h[1];
    v.hsub = darker('#5d4a72', all); v.line = candy ? '#f283ad' : hsl(t.hues[1], .7, .62);
    t.hues.forEach(function (q, i) {
      var n = 'z' + (i + 1), a = hsl(q, .9, .96), b = hsl(q, .85, .915);
      v[n + 'a'] = a; v[n + 'b'] = b; v[n + 'i'] = darker(hsl(q, .55, .36), [a, b, '#ffffff']);
    });
    v.sub = darker('#735f70', ['#ffffff', soft].concat(t.bg, [v.z1a, v.z1b, v.z2a, v.z2b, v.z3a, v.z3b, v.z4a, v.z4b, v.m1, v.m2]));
    return v;
  }
  function ofHue(h, s, n) { s = s == null ? .85 : s; return fix({ name: n, bg: [hsl(h, s * .85, .94), hsl(h + 40, s * .7, .965), hsl(h - 40, s * .75, .945)], hero: [hsl(h, s, .82), hsl(h + 32, s * .9, .85), hsl(h - 45, s * .85, .87)], hues: [h, h + 32, h - 45, h + 70] }); }
  function pale(t) { return fix({ name: t.name, bg: t.bg.map(function (c) { return mix(c, '#ffffff', .3); }), hero: t.hero.map(function (c) { return mix(c, '#ffffff', .3); }), hues: t.hues }); }
  function turn(t, d) { var q = function (c) { var h = toHsl(c); return hsl(h[0] + d, h[1], h[2]); }; return fix({ name: '换一组', bg: t.bg.map(q), hero: t.hero.map(q), hues: t.hues.map(function (h) { return h + d; }) }); }
  /* 不靠 AI 的判斷：角色名、關鍵字；都沒有回 null */
  function guess(text) {
    var s = String(text || '').toLowerCase(), i, j, h;
    for (i = 0; i < CHAR.length; i++) for (j = 0; j < CHAR[i].n.length; j++) {
      var w = CHAR[i].n[j], hit = /^[a-z]+$/.test(w) ? new RegExp('(^|[^a-z])' + w + '($|[^a-z])').test(s) : w.length > 1 ? s.indexOf(w) >= 0 : s === w || s.indexOf(w + '色') === 0 || s.indexOf(w + '的') === 0;
      if (hit) { h = toHsl(CHAR[i].c); return ofHue(h[0], clamp(h[1], .45, .9), CHAR[i].n[0]); }
    }
    for (i = 0; i < PRE.length; i++) if (PRE[i].re.test(s)) return /淡|浅|淺/.test(s) ? pale(PRE[i]) : fix(PRE[i]);
    return null;
  }
  /* 後端回的東西 → 一組顏色：有 theme 用 theme；只有舊的色系代號就對到最接近的一組 */
  function fromAi(set) {
    if (!set || set.unsure) return null;
    var t = fix(set.theme); if (t) return t;
    var i = { cream: 6, taro: 5, blue: 1, pink: 2, mint: 4 }[set.color]; if (i == null) return null;
    return set.tone === 'light' ? pale(PRE[i]) : fix(PRE[i]);
  }

  /* ---- 時段 ---- */
  function hourNum(h) { var m = /^(\d{1,2}):/.exec(String(h || '')); return m ? +m[1] : -1; }
  function span(a, b) { return pad(a % 24) + '-' + (b % 24 === 0 ? '24' : pad(b % 24)); }
  function ranges(hours) {   // ["20:00","21:00","23:00"] → [[20,22],[23,24]]
    var ns = [], out = []; hours.forEach(function (h) { var n = hourNum(h); if (n >= 0 && ns.indexOf(n) < 0) ns.push(n); }); ns.sort(function (a, b) { return a - b; });
    ns.forEach(function (n) { var l = out[out.length - 1]; if (l && l[1] === n) l[1] = n + 1; else out.push([n, n + 1]); }); return out;
  }
  function slotMs(date, hour) { var a = String(date).split('-'); return Date.UTC(+a[0], +a[1] - 1, +a[2], hourNum(hour)) - 288e5; }   // 班表一律 UTC+8
  function stat(r, run) {   // run＝每台車幾位跑者（1～5）；跑者還沒來齊的空位留給跑者，不算缺
    var n = 0, co = 0, ss = r.seats || []; ss.forEach(function (s) { if (s && (s.name || s.hold)) n++; if (s && s.role === 'runner') co++; });
    if (run == null) run = parseInt(S.st && S.st.settings && S.st.settings.qq_bot_runners, 10) || 1;
    var t = ss.length || 4, k = Math.max(0, t - n - Math.max(0, run - 1 - co)); return { need: k, full: k === 0 };
  }

  /* ---- 周回：算法跟機器人 rank_sources.py 的 analyze() 一樣，網頁和群裡的圖數字才會相同（tests/qq-page.mjs 有對照值） ----
     分數每上升一次算一場；兩次取樣間打了好幾場會併成一次，照分數與隔的時間拆開。隔 30 分鐘以上又一次多出三場的分數＝紀錄斷了，那段寫不知道。
     最後一筆離現在超過 40 分鐘也是不知道，不可以當成休息。 */
  function points(tr) {
    if (!tr || !Array.isArray(tr.dt) || !Array.isArray(tr.ds) || tr.dt.length !== tr.ds.length || !isFinite(tr.t0) || !isFinite(tr.s0)) return [];
    var k = tr.t0 > 1e11 ? 1000 : 1, t = +tr.t0, s = +tr.s0, o = [[t / k, s]]; for (var i = 0; i < tr.dt.length; i++) { if (!isFinite(tr.dt[i]) || !isFinite(tr.ds[i])) return []; t += +tr.dt[i]; s += +tr.ds[i]; var l = o[o.length - 1]; if (t / k >= l[0] && s >= l[1]) o.push([t / k, s]); } return o;
  }
  function med(a) { a = a.slice().sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor((a.length - 1) / 2)] : 0; }
  function loops(pts, now, start) {
    var H = 3600, o = { ok: false, late: 0, h0: new Date((now - 12 * H) * 1000 + 288e5).getUTCHours() }, i; pts = pts.filter(function (p) { return p[0] <= now + 60; }); if (pts.length < 2) return o;
    var ups = [], games = [], holes = []; for (i = 1; i < pts.length; i++) if (pts[i][1] > pts[i - 1][1]) ups.push([pts[i - 1][0], pts[i][0], pts[i][1] - pts[i - 1][1]]);
    var short = ups.filter(function (u) { return u[1] - u[0] <= 900; }); if (short.length < 3) return o;
    var lead = short.reduce(function (m, u) { return Math.max(m, u[2]); }, 0), D = function (u) { return u[2]; }, pool = short.filter(function (u) { return u[1] > now - 24 * H && u[2] > lead * .01; }); if (pool.length < 8) pool = short.filter(function (u) { return u[2] > lead * .01; });
    var m = med(pool.map(D)); m = med(pool.filter(function (u) { return u[2] >= m * .1; }).map(D)) || m;
    var pace = Math.max(75, med(pool.filter(function (u) { return u[2] >= m * .1; }).map(function (u) { return u[1] - u[0]; }))), big = pool.map(D).sort(function (x, y) { return x - y; })[Math.floor(pool.length * .9)];
    ups.forEach(function (u) {
      var d = u[2], gap = u[1] - u[0], one = gap > 900 ? big : m, n = 1; if (d < m * .1) return;
      if (d >= one * 1.7) n = Math.max(1, Math.min(Math.floor(d / one + .5), Math.floor(gap / pace + .35))); if (gap > 1800 && d >= big * 2.5) { holes.push([u[0], u[1]]); return; }
      var step = Math.min(gap / n, 300); for (var k = n - 1; k >= 0; k--) games.push([u[1] - step * k, d / n, n > 1 || gap > 900]);
    });
    var end = pts[pts.length - 1], first = pts[0][0], known = end[0]; if (start && first - start < 900) first = start; if (now - known <= 2400) known = now; else o.late = end[0]; if (games.length < 3) return o;
    var dark = function (x, y) { return Math.max(0, Math.min(y, first) - x) + Math.max(0, y - Math.max(x, known)) + holes.reduce(function (t, h) { return t + Math.max(0, Math.min(y, h[1]) - Math.max(x, h[0])); }, 0); };
    var at = function (t) { var v = pts[0][1]; for (var k = 0; k < pts.length && pts[k][0] <= t; k++) v = pts[k][1]; return v; }, count = function (x, y) { return games.filter(function (g) { return g[0] > x && g[0] <= y; }).length; };
    var win = function (h) {
      var x = now - h * H, young = !!start && start > x, w; if (young) x = start; w = now - x;   // 活動開始不到這麼久：場數照算，時速沒有意義
      return { n: w > 0 && dark(x, now) <= w * .1 ? count(x, now) : null, sp: !young && first <= x && now - known <= w * .1 && !holes.some(function (q) { return q[0] < x && x < q[1]; }) ? Math.floor((end[1] - at(x)) / h) : null };
    };
    o.ok = true; o.h1 = win(1); o.h3 = win(3); o.h24 = win(24); o.bars = []; for (i = 0; i < 12; i++) { var x0 = now - (12 - i) * H, x1 = x0 + H; o.bars.push(dark(x0, x1) > 600 ? null : count(x0, x1)); }
    var g = games[games.length - 1], z = ups.filter(function (u) { return u[2] >= m * .1; }).pop(), sure = games.filter(function (q) { return !q[2]; });
    o.last = (z[1] - z[0] > 900 && z[2] > big * 1.2) || (holes.length && holes[holes.length - 1][1] > g[0]) ? null : Math.floor(g[1]);   // 看不出單場就不寫
    o.max = Math.floor((sure.length ? sure : games).reduce(function (t, q) { return Math.max(t, q[1]); }, 0)); o.avg = o.h1.sp && o.h1.n ? Math.floor(o.h1.sp / o.h1.n) : null; return o;
  }
  /* /haruki/event/live/user 的一個人：{rankData:{rank,score,userId}, userData:{name}} */
  function person(x) { var a = (x && x.rankData) || {}, b = (x && x.userData) || {}; return { rank: +a.rank || 0, score: +a.score || 0, uid: String(a.userId || b.userId || ''), name: String(b.name || '') }; }
  function comma(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function wan(n) { return n >= 1e8 ? (n / 1e8).toFixed(2) + '亿' : n >= 1e4 ? (n / 1e4).toFixed(n < 1e7 ? 1 : 0) + '万' : String(Math.round(n)); }

  root.QQKit = { fix: fix, idOf: idOf, same: same, vars: vars, contrast: contrast, PRE: PRE, guess: guess, fromAi: fromAi, pale: pale, turn: turn, ofHue: ofHue, toHsl: toHsl, hsl: hsl, ranges: ranges, span: span, points: points, loops: loops, person: person, wan: wan, comma: comma, stat: stat };
  if (!root.document || !root.document.getElementById('nav')) return;

  /* ================= 連線與身分 ================= */
  var API = 'https://games.project-sekai-center.com', LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), EXTRA = '';
  if (LOCAL) { var qa = /[?&]api=([^&#]*)/.exec(location.search); if (qa) { try { var au = decodeURIComponent(qa[1]); if (/^https?:\/\/[^\/?#]+$/.test(au)) { API = au; EXTRA = 'api=' + encodeURIComponent(au); } } catch (e) {} } }
  var DEMO = /[?&]demo=1(?:&|$)/.test(location.search), DEMO_M = /[?&]member=1(?:&|$)/.test(location.search);
  var KEY = 'sch-link', LIVE = 3000, SLOW = 15000, MAXB = 30000, IDLE = 300000, TIMEOUT = 20000;
  var $ = function (id) { return document.getElementById(id); };
  function store(kind) { return { get: function (k) { try { return root[kind].getItem(k) || ''; } catch (e) { return ''; } }, set: function (k, v) { try { if (v) root[kind].setItem(k, v); else root[kind].removeItem(k); } catch (e) {} } }; }
  var SS = store('sessionStorage'), LS = store('localStorage');
  function readToken() {
    var m = /(?:^#|&)t=([^&]+)/.exec(location.hash || ''), t = '';
    if (m) { try { t = decodeURIComponent(m[1]); } catch (e) { t = m[1]; } SS.set(KEY, t); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; } }
    return t || SS.get(KEY);
  }
  function peek(tok) {   // 只給畫面用；真正驗證在 Worker
    var p = String(tok || '').split('.'); if (p.length !== 2 || !p[0] || !p[1]) return null;
    try { var s = p[0].replace(/-/g, '+').replace(/_/g, '/'), o = ''; while (s.length % 4) s += '='; s = atob(s); for (var i = 0; i < s.length; i++) o += '%' + ('0' + s.charCodeAt(i).toString(16)).slice(-2); var j = JSON.parse(decodeURIComponent(o)); return j && typeof j === 'object' ? j : null; } catch (e) { return null; }
  }
  var token = readToken(), info = peek(token) || {};
  var TABS = [['sign', '报班'], ['board', '班表'], ['rank', '排名'], ['me', '我的']];
  var S;
  function fresh() {
    S = { gid: '', guild: '', role: '', cars: [], car: info.c >= 1 && info.c <= 10 ? +info.c : 1, st: null, txt: '', date: '', sel: {}, busy: false, name: String(info.n || ''), meName: '', members: null, memErr: '', dead: false, fails: 0, lastOk: 0, note: '',
      tab: TABS.some(function (t) { return t[0] === SS.get('qq-tab'); }) ? SS.get('qq-tab') : 'sign', role2: 'pusher', filter: 'all', past: false, res: null, reg: null, sheet: {}, hub: false, theme: fix(PRE[0]), draft: null, R: { list: null, border: null, err: '', page: 0, who: '', d: {}, view: 'top' }, pid: LS.get('qq-pid') };
  }
  fresh();

  var MSG = {
    link_missing: '没有带到你的专属链接', link_bad: '这个链接不能用，可能没复制完整', link_expired: '链接过期了', rate_limited: '按太快了，等一分钟再试', too_many: '按太快了，等一分钟再试', too_large: '送出的数据太大了',
    bot_timeout: '机器人太久没回应，等一下再试', bot_unreachable: '机器人暂时连不上，等一下再试', bot_gateway_error: '机器人暂时连不上，等一下再试', bot_bad_response: '机器人回了看不懂的内容，等一下再试', bot_redirect: '机器人回应异常，等一下再试',
    bot_not_updated: '机器人还没更新到支持网页的版本，请告诉管理员', car_not_configured: '网页报班还没设置好，请告诉管理员', bridge_unavailable: '机器人暂时没办法验证网页，请告诉管理员', bad_signature: '机器人没有通过这次验证，请告诉管理员',
    need_identity: '机器人认不出你，回 QQ 群再打 /sch', no_access: '你不在这个群的名单里，回 QQ 群再打 /sch', need_gid: '找不到要看的群，重新打开再试', bad_gid: '群的代号不对，回 QQ 群再打 /sch', not_found: '找不到这个功能',
    network: '网络连不上，检查一下再试', timeout: '等了 20 秒都没有回应，等一下再试', bad_json: '服务器回了看不懂的内容，等一下再试', cmd_not_allowed: '机器人还不支持这个，可能还没更新'
  };
  var DEAD = { link_missing: 1, link_bad: 1, link_expired: 1 };
  /* 機器人與後端的話多半是正體，換成簡體；名字不動 */
  function zh(s) { return root.HelperQQ ? root.HelperQQ.tr(String(s == null ? '' : s)) : String(s == null ? '' : s); }
  /* 錯誤拆成：t 白話的一句、files 要補傳的檔、note 小字的代碼（截圖看得出原因）、show 一般提示要不要帶代碼。拆解與共用的句子在 js/helper-boot.js */
  function errOf(e) {
    e = e || {}; var c0 = e.code ? String(e.code) : '', r = root.HelperErr ? root.HelperErr.read(e, true) : { c: c0, files: '', zh: /[^\x00-\x7f]/.test(c0), st: e.status || 0, note: c0 || String(e.status || '') }, c = r.c,
      t = r.hi || MSG[c] || (e.msg ? zh(e.msg) : '') || (r.zh ? zh(c) : '') || r.lo || (e.status === 429 ? MSG.too_many : '');
    return { t: t || '出了点问题', files: r.files, note: r.note, show: !t || !!(r.k || r.lo || r.up) };
  }
  function errMain(e, o) { o = o || errOf(e); return o.t.replace(/[。.]$/, '') + (o.files ? '。' + o.files : ''); }   // 整頁的錯誤畫面用：代碼另外放小字
  function errText(e) {
    var o = errOf(e), t = errMain(e, o) + (o.note && o.show ? '（' + o.note + '）' : '');
    if (/找不到成[员員]/.test(t)) t += '。先到「我的」登记倍率';
    return t;
  }
  function errNote(e) { return errOf(e).note; }
  function raw(url, body, o) {
    o = o || {};
    return new Promise(function (ok, no) {
      var done = false, ctl = null; try { ctl = typeof AbortController === 'function' ? new AbortController() : null; } catch (e) {}
      var end = function (f, v) { if (done) return; done = true; clearTimeout(tm); f(v); }, tm = setTimeout(function () { end(no, { code: 'timeout', status: 0 }); try { if (ctl) ctl.abort(); } catch (e) {} }, o.wait || TIMEOUT);
      var h = { Accept: o.sse ? 'text/event-stream' : 'application/json' }, p = { method: body ? 'POST' : 'GET', headers: h, mode: 'cors', credentials: 'omit', cache: 'no-store' };
      if (!o.open) h['X-Car-Link'] = token; if (body) { h['Content-Type'] = 'application/json'; p.body = JSON.stringify(body); } if (ctl) p.signal = ctl.signal;
      fetch(url, p).then(function (r) { return r.text().then(function (x) {
        if (o.sse && r.ok) return end(ok, x); var j = null; try { j = x ? JSON.parse(x) : null; } catch (e) {}
        if (r.ok && j && typeof j === 'object') return end(ok, j); j = j && typeof j === 'object' ? j : null;
        end(no, { code: j && j.error ? String(j.error) : r.ok ? 'bad_json' : '', msg: j && j.message ? String(j.message) : '', status: r.status, body: j });
      }); })['catch'](function () { end(no, { code: 'network', status: 0 }); });
    });
  }
  function api(path, body) { return DEMO ? demo(path, body) : raw(API + path, body); }
  function q(car) { return '?gid=' + encodeURIComponent(S.gid) + '&car=' + encodeURIComponent(String(car || S.car)); }

  /* ================= 換頁 ================= */
  function go(page, query, hash) { var x = [query, EXTRA].filter(Boolean).join('&'); location.replace(page + (x ? '?' + x : '') + (hash || '#t=' + encodeURIComponent(token))); }
  /* 群換回原版 → 回原本的網頁。stay=1 讓那一頁這次不再轉過來，兩邊看法不同也不會來回跳 */
  function toClassic() { S.dead = true; go('./sch.html', 'stay=1'); }
  /* 原本網頁才有的管理功能：先記好要開哪一頁再過去。manage=1＝不要轉回猪圈版 */
  function manage(tab, av) { if (DEMO) return go2('./sch.html?demo=1'); SS.set('sch-tab', tab); SS.set('sch-av', av || ''); go2('./sch.html?manage=1' + (EXTRA ? '&' + EXTRA : '') + '#t=' + encodeURIComponent(token)); }
  function go2(u) { location.href = u; }
  function isNeko(st) { return !!(st && st.settings && st.settings.qq_bot_style === 'neko'); }
  function isAdmin() { return S.role === 'admin' || !!(S.st && S.st.role === 'admin'); }

  /* ================= 小工具 ================= */
  function h(tag, o, kids) {
    var e = document.createElement(tag), k; o = typeof o === 'string' ? { cls: o } : o || {};
    for (k in o) if (o[k] != null && o[k] !== false) { if (k === 'cls') e.className = o[k]; else if (k === 'text') e.textContent = o[k]; else if (k === 'on') e.onclick = o[k]; else if (/^on/.test(k)) e[k] = o[k]; else if (k === 'value' || k === 'disabled' || k === 'hidden' || k === 'checked') e[k] = o[k]; else if (k === 'css') for (var c in o.css) e.style.setProperty(c, o.css[c]); else e.setAttribute(k, o[k] === true ? 'true' : o[k]); }
    (Array.isArray(kids) ? kids : kids != null ? [kids] : []).forEach(function (x) { if (x != null && x !== false) e.appendChild(typeof x === 'object' ? x : document.createTextNode(String(x))); });
    return e;
  }
  function T(tag, cls, text) { return h(tag, { cls: cls, text: text }); }
  function B(text, fn, cls, more) { var o = { cls: cls == null ? 'pill' : cls, type: 'button', on: fn }; for (var k in more || {}) o[k] = more[k]; if (!o['data-k']) o['data-k'] = 'b-' + text; var b = h('button', o); b.textContent = text; return b; }
  function pig(n, cls) { return h('img', { src: './img/pig/' + n + '.webp', alt: '', cls: cls, width: 120, height: 120, onerror: function () { this.style.visibility = 'hidden'; } }); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function md(d) { var a = String(d).split('-'); return +a[1] + '/' + +a[2]; }
  function dayName(d, today) { var x = (Date.parse(d) - Date.parse(today)) / 864e5; return x === 0 ? '今天' : x === 1 ? '明天' : x === 2 ? '后天' : '周' + '日一二三四五六'.charAt(new Date(Date.parse(d)).getUTCDay()); }
  function fmtB(v) { return +v ? String(Math.round(v * 100) / 100) : ''; }
  function hms(t) { var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function when(ms) { var d = new Date(ms + 288e5); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); }
  function dur(ms) { var m = Math.max(0, Math.round(ms / 6e4)), d = Math.floor(m / 1440), x = Math.floor(m % 1440 / 60); return d ? d + ' 天 ' + x + ' 小时' : x ? x + ' 小时' + (m % 60 ? ' ' + m % 60 + ' 分钟' : '') : m + ' 分钟'; }
  var tT = 0;
  function toast(text, undo) {
    var t = $('toast'); clearTimeout(tT); clear(t); t.hidden = !text; if (!text) return; t.appendChild(T('span', '', text));
    if (undo) t.appendChild(B('撤回', function () { toast(''); undo(); }, '', { 'data-k': 'undo' })); tT = setTimeout(function () { t.hidden = true; }, undo ? 9000 : 4500);
  }
  var dlgBack = null;
  function close() { var v = document.querySelector('.veil'); if (v) v.parentNode.removeChild(v); if (dlgBack && document.contains(dlgBack)) try { dlgBack.focus(); } catch (e) {} dlgBack = null; }
  function dlg(title, body, btns) {
    var a = document.activeElement; close(); dlgBack = a;
    var d = h('div', { cls: 'dlg', role: 'dialog', 'aria-modal': true, 'aria-label': title, tabindex: '-1' }, [T('h2', '', title)].concat(body, [h('div', 'two', btns || [B('关闭', close, 'go alt')])]));
    document.body.appendChild(h('div', { cls: 'veil', on: function (e) { if (e.target === this) close(); } }, d)); d.focus();
  }
  document.addEventListener('keydown', function (e) {
    var v = document.querySelector('.veil'); if (!v) return; if (e.key === 'Escape' || e.key === 'Esc') return close();
    if (e.key === 'Tab') { var f = v.querySelectorAll('button:not(:disabled),input,select,a[href]'); if (!f.length) return; var a = f[0], z = f[f.length - 1], c = document.activeElement; if (e.shiftKey && (c === a || c === v.firstChild)) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && c === z) { e.preventDefault(); a.focus(); } }
  });
  function sure(title, text, yes, fn) { dlg(title, T('p', '', text), [B('先不要', close, 'go alt'), B(yes, function () { close(); fn(); }, 'go cut')]); }
  function paint(t) { var v = vars(t), s = document.documentElement.style, m = document.querySelector('meta[name=theme-color]'); for (var k in v) s.setProperty('--' + k, v[k]); if (m) m.setAttribute('content', v.b1); }

  /* ================= 班表資料 ================= */
  function days() { return (S.st && S.st.days) || []; }
  function dkey(d) { return (d.xday ? 'x:' : '') + d.date; }
  function day() { var l = days(); for (var i = 0; i < l.length; i++) if (dkey(l[i]) === S.date) return l[i]; return null; }
  function rowOf(date, hour) { var l = days(); for (var i = 0; i < l.length; i++) if (l[i].date === date && !l[i].xday) for (var j = 0; j < (l[i].rows || []).length; j++) if (l[i].rows[j].hour === hour) return l[i].rows[j]; return null; }
  function myOf(date, hour) { var a = ((S.st && S.st.me) || {})[date] || []; for (var i = 0; i < a.length; i++) if (a[i] && a[i].hour === hour) return a[i]; return null; }
  function runs(r) { return !!(r && r.p1 && r.p1.mine); }
  function over(date, hour) { return slotMs(date, hour) + 36e5 <= Date.now(); }
  function selKeys() { return Object.keys(S.sel).sort(); }
  function part(k) { var i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; }
  function group(keys) { var o = {}, l = []; keys.forEach(function (k) { var p = part(k); if (!o[p[0]]) { o[p[0]] = []; l.push(p[0]); } o[p[0]].push(p[1]); }); return l.map(function (d) { return { date: d, hours: o[d] }; }); }
  function spans(hours) { return ranges(hours).map(function (r) { return span(r[0], r[1]); }).join('、'); }
  function brief(keys, near) {   // near：按鈕上，只勾了眼前這天就不寫日期
    var g = group(keys), t = [], n = 0; if (near && g.length === 1 && g[0].date === S.date) return ranges(g[0].hours).length > 3 ? ranges(g[0].hours).length + ' 段' : spans(g[0].hours); g.forEach(function (x) { var r = ranges(x.hours); n += r.length; t.push((g.length > 1 || x.date !== S.st.today ? md(x.date) + ' ' : '') + spans(x.hours)); });
    return n > 3 ? n + ' 段' : t.join('、');
  }
  function where(date, hours) { return md(date) + ' ' + spans(hours); }
  function title() { var c = (S.st && S.st.settings) || {}, t = c.qq_bot_name || c.qq_bot_title || (S.st && S.st.guild) || S.guild || ''; return !t || /^qqg_|^\d{5,}$|^QQ 車隊$/.test(t) ? '班表' : String(t); }
  function me() { var n = S.meName || S.name, l = S.members || []; for (var i = 0; i < l.length; i++) if (String(l[i].name) === n) return l[i]; return null; }
  function carName(n) { var l = (S.st && S.st.cars) || S.cars || []; for (var i = 0; i < l.length; i++) if (+l[i].no === +n) return zh(l[i].name || n + ' 车'); return n + ' 车'; }
  /* 我的班：同一天連續、同一個位置的併成一段 */
  function mySegs() {
    var out = [], st = S.st || {}, L = [];
    days().forEach(function (d) { (d.rows || []).forEach(function (r) { var m = d.xday ? null : myOf(d.date, r.hour), run = runs(r); if (m || run) L.push({ date: d.date, hour: r.hour, run: run, seat: run ? 'p1' : m.seat || '', wait: !run && !!m.waitlist, app: !run && !m.seat && !!m.applied, row: r, x: !!d.xday, role: run ? 'run' : roleOf(d.date, r.hour) }); }); });
    Object.keys(st.me || {}).forEach(function (d) { (st.me[d] || []).forEach(function (m) { if (m && !rowOf(d, m.hour)) L.push({ date: d, hour: m.hour, seat: m.seat || '', wait: !!m.waitlist, app: !m.seat && !!m.applied, row: null }); }); });
    L.sort(function (a, b) { return slotMs(a.date, a.hour) - slotMs(b.date, b.hour); });
    L.forEach(function (x) { var l = out[out.length - 1]; if (l && l.date === x.date && l.end === hourNum(x.hour) && l.seat === x.seat && l.wait === x.wait && l.app === x.app && l.role === x.role) { l.end++; l.hours.push(x.hour); } else { x.from = hourNum(x.hour); x.end = x.from + 1; x.hours = [x.hour]; out.push(x); } });
    return out;
  }
  function segTime(x) { return dayName(x.date, S.st.today) + (x.from >= 24 ? '深夜 ' : ' ') + span(x.from, x.end); }
  function segState(x) { return x.run ? '开车' : x.wait ? '候补' : x.app ? '待确认' : x.seat ? x.seat.toUpperCase() + (x.role === 's6' ? ' S6' : '') : '已报名'; }

  /* ================= 載入與即時更新 ================= */
  function dead(e) { if (e && (DEAD[e.code] || e.status === 401)) { if (e.code !== 'link_missing') SS.set(KEY, ''); S.dead = true; close(); gate(MSG[e.code] || errMain(e), '回 QQ 群打 /sch，用新的链接再打开就好', 'prison-break-pig', true, false, errNote(e)); return true; } return false; }
  function gate(t, sub, img, demoBtn, retry, note) {
    $('nav').hidden = true; toast(''); var a = $('app'); clear(a); a.removeAttribute('aria-busy');
    a.appendChild(h('div', 'card gate', [pig(img || 'pig'), T('h1', '', t), sub ? T('p', 's', sub) : null, retry ? B('再试一次', boot, 'go') : null, retry ? B('用原本的网页', toClassic, 'go alt') : null, demoBtn ? B('先看示范', function () { go2('./qq.html?demo=1'); }, 'go alt') : null, note ? T('p', 's code', '代码：' + note) : null]));
  }
  function loadMe() {
    return api('/car/link/car/me').then(function (j) {
      var gs = (j && j.guilds) || [], g = null; gs.forEach(function (x) { if (!g && (x.cars || []).some(function (c) { return +c.no === +S.car; })) g = x; }); g = g || gs[0];
      if (!g) { gate('找不到你的群', '回 QQ 群再打 /sch，用新的链接打开', 'stuck-pig', true); return false; }
      S.gid = String(g.gid); S.guild = String(g.name || ''); S.role = String(g.role || ''); S.cars = g.cars || []; if (S.cars.length && !S.cars.some(function (c) { return +c.no === +S.car; })) S.car = +S.cars[0].no || 1; return true;
    }, function (e) { if (!dead(e)) gate('打不开班表', errMain(e), 'stuck-pig', false, true, errNote(e)); return false; });
  }
  var loadP = null, again = false;
  function load(user) {
    if (!S.gid || S.dead) return Promise.resolve(); if (loadP) { again = true; return loadP; }
    var car = S.car, s0 = S;
    loadP = api('/car/link/state' + q(car)).then(function (j) { if (s0 !== S || car !== S.car) { again = s0 === S; return; } S.fails = 0; S.note = ''; apply(j); }, function (e) {
      if (s0 !== S) return; S.fails = Math.min(S.fails + 1, 4); if (dead(e)) return;
      if (!S.st) { gate('班表没加载出来', errMain(e), 'stuck-pig', false, true, errNote(e)); return; }
      S.note = '更新没成功：' + errText(e) + '。' + Math.round(delay() / 1000) + ' 秒后再试'; if (user) toast(errText(e)); live();
    }).then(null, function () { S.note = '机器人给的班表看不懂，等一下再试'; if (!S.st || !document.querySelector('#app .card')) gate('班表没加载出来', S.note, 'stuck-pig', false, true); else live(); }).then(function () { loadP = null; if (again && !S.dead) { again = false; return load(user); } });
    return loadP;
  }
  function apply(j) {
    if (!DEMO && !isNeko(j) && !S.busy) return toClassic();
    j.days = (Array.isArray(j.days) ? j.days : []).filter(function (d) { return d && typeof d === 'object' && d.date; }); j.days.forEach(function (d) { d.rows = (Array.isArray(d.rows) ? d.rows : []).filter(function (r) { return r && typeof r === 'object' && hourNum(r.hour) >= 0; }); });
    var txt = JSON.stringify(j); S.lastOk = Date.now(); if (S.st && txt === S.txt) return live();
    S.st = j; S.txt = txt; var l = days(); if (!l.some(function (d) { return dkey(d) === S.date; })) { var f = l.filter(function (d) { return !d.xday; })[0] || l[0]; S.date = f ? dkey(f) : ''; }
    var th = themeOf(j) || fix(PRE[0]); S.theme = th; if (!S.draft) paint(th);
    var m = checkSel(); draw(); if (m) toast(m);
  }
  function themeOf(j) { return j && j.settings && fix(j.settings.qq_bot_theme); }
  /* 選了還沒送，卻被別人報滿、鎖住或關掉的，自動拿掉並說一聲 */
  function checkSel() {
    var w = { full: [], lock: [], gone: [] }; selKeys().forEach(function (k) { var p = part(k), r = rowOf(p[0], p[1]), o = S.sel[k], x = !r ? 'gone' : r.locked ? 'lock' : stat(r).full && !o.full && !myOf(p[0], p[1]) && !runs(r) ? 'full' : ''; if (x) { delete S.sel[k]; w[x].push(p[1]); } });
    var t = [['full', '刚被报满'], ['lock', '刚被锁住'], ['gone', '刚关掉']].filter(function (x) { return w[x[0]].length; }).map(function (x) { return spans(w[x[0]]) + ' ' + x[1]; }); return t.length ? t.join('，') + '，先帮你取消勾选' : '';
  }
  var pollT = 0, lastAct = Date.now();
  function delay() { return S.fails ? Math.min(MAXB, LIVE * Math.pow(2, S.fails)) : Date.now() - lastAct > IDLE ? SLOW : LIVE; }
  function poll() { clearTimeout(pollT); if (document.hidden || S.dead) return; pollT = setTimeout(function () { if (S.dead) return; if (S.busy || !S.st) return poll(); if (S.tab === 'rank' && !S.draft) rankTick(); load().then(poll, poll); }, delay()); }
  ['touchstart', 'mousedown', 'keydown'].forEach(function (k) { document.addEventListener(k, function () { var was = Date.now() - lastAct > IDLE; lastAct = Date.now(); if (k !== 'keydown' && typing && this.activeElement !== arguments[0].target) typing = false; if (was && S.st && !S.busy) { load(); poll(); } }, true); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) return clearTimeout(pollT); if (S.st && !S.busy && !S.dead) load(); poll(); });
  window.addEventListener('hashchange', function () { if (/(?:^#|&)t=/.test(location.hash || '')) { token = readToken(); info = peek(token) || {}; DEMO = false; start(); } });
  function loadMembers() {
    var s0 = S; return Promise.all([api('/car/link/me' + q()).then(function (j) { if (j && j.name) s0.meName = String(j.name); if (j && /^\d{6,20}$/.test(String(j.player_id || ''))) s0.pid = String(j.player_id); }, function () {}),
      api('/car/link/members' + q()).then(function (j) { s0.members = (j && j.members) || []; s0.memErr = ''; }, function (e) { s0.memErr = errText(e); })]).then(function () { if (s0 === S && S.st && !S.dead) draw(); });
  }
  function sheet() {
    var c = S.car, s0 = S; if (S.sheet[c]) return; S.sheet[c] = { url: '' };
    api('/car/api/sheet' + q(), { action: 'info', gid: S.gid, car: c }).then(function (j) { var u = j && j.sheet_id && /^https:\/\/docs\.google\.com\/[^\s"'<>]*$/.test(String(j.url || '')) ? String(j.url) : ''; s0.sheet[c] = { url: u }; if (u && s0 === S && S.tab === 'board') draw(); }, function () {});   // 機器人不給看就什麼都不顯示
  }
  function hubProbe() { if (!/^qqg_/.test(S.gid)) return; var s0 = S; api('/car/link/borrow', { gid: S.gid, action: 'info' }).then(function (j) { if (j && j.hub === true && s0 === S) { S.hub = true; if (S.st) draw(); } }, function () {}); }

  /* ================= 送出 ================= */
  function busy(v) { S.busy = v; draw(); }
  function finish(lines, good, bad) { S.res = lines.length && bad ? { ok: good, lines: lines } : null; }
  /* 身分記憶：待確認的班機器人不會說是推手還是 S6，撤回時才知道怎麼報回去。跟 sch.html 共用 */
  var mem = {}; try { mem = JSON.parse(SS.get('sch-roles') || '{}') || {}; } catch (e) { mem = {}; }
  function rk(date, hour, car) { return S.gid + '|' + (car || S.car) + '|' + date + '|' + hour; }
  function roleOf(date, hour) { var m = myOf(date, hour), r = rowOf(date, hour), v = ''; if (m && m.seat && r) (r.seats || []).forEach(function (s) { if (s.pos === m.seat) v = s.role === 's6' ? 's6' : 'pusher'; }); return v || (m && /^(s6|pusher)$/.test(m.role) ? m.role : '') || mem[rk(date, hour)] || ''; }
  function steps(list, fn) { return list.reduce(function (p, x) { return p.then(function () { return S.dead ? null : fn(x); }); }, Promise.resolve()); }
  /* sets＝[[身分, 時段…]]：撤回時推手和 S6 可能混在一起，要在同一趟送完 */
  function signup(action, sets, isUndo) {
    if (S.busy || !sets.length) return; busy(true); toast('');
    var car = S.car, lines = [], done = [], bad = false, undo = {}, unk = 0;
    /* 報之前先拿最新的班表比一次 */
    (action === 'add' && !isUndo ? load() : Promise.resolve()).then(function () {
      if (S.dead) return; var jobs = []; sets.forEach(function (x) { group(action === 'add' && !isUndo ? x[1].filter(function (k) { return S.sel[k]; }) : x[1]).forEach(function (g) { g.role = x[0]; jobs.push(g); }); });
      return steps(jobs, function (g) {
        var role = g.role;
        var was = {}; g.hours.forEach(function (x) { was[x] = roleOf(g.date, x); });
        return api('/car/link/signup', { gid: S.gid, car: car, date: g.date, hours: g.hours, action: action, role: role }).then(function (j) {
          var ok = j.done || [], skip = j.skip || [], why = j.why || [];
          ok.forEach(function (x) { done.push(g.date + '|' + x); var ro = action === 'cancel' ? was[x] : role; if (action === 'cancel') delete mem[rk(g.date, x, car)]; else mem[rk(g.date, x, car)] = role; if (!ro) { unk++; return; } (undo[ro] = undo[ro] || []).push(g.date + '|' + x); });
          SS.set('sch-roles', JSON.stringify(mem));
          if (skip.length) {
            bad = true; var L = [], H = [], O = []; skip.forEach(function (x) { var r = rowOf(g.date, x); (r && r.locked ? L : action === 'add' && myOf(g.date, x) ? H : O).push(x); });
            if (L.length) lines.push(where(g.date, L) + ' 锁住了，' + (action === 'cancel' ? '不能取消' : '报不进去')); if (H.length) lines.push(where(g.date, H) + ' 你已经在这班'); if (O.length) lines.push(where(g.date, O) + (action === 'cancel' ? ' 本来就没有你的班' : ' 没报进去'));
          }
          why.forEach(function (w) { if (w) { bad = true; lines.push(zh(w)); } }); if (!ok.length && !skip.length) { bad = true; lines.push(where(g.date, g.hours) + ' 没有变动'); }
        }, function (e) { if (dead(e)) return; bad = true; if (e.status === 429) S.fails = Math.max(S.fails, 2); lines.push(where(g.date, g.hours) + '：' + errText(e) + (e.code === 'network' || e.code === 'timeout' ? '。不确定有没有送到，到「我的」看一下' : '')); });
      });
    }).then(function () {
      if (S.dead) return; done.forEach(function (k) { delete S.sel[k]; }); finish(lines, done.length > 0, bad); S.busy = false;
      return load().then(function () {
        if (S.dead) return; if (S.car !== car) { draw(); return; } draw(); if (!done.length) { if (!lines.length) toast('选的时段刚刚变了，再看一下'); return; }
        var wait = 0, pend = 0; done.forEach(function (k) { var p = part(k), m = myOf(p[0], p[1]); if (m && !m.seat) { if (m.waitlist) wait++; else if (m.applied) pend++; } });
        var t = isUndo ? (bad ? '有几段没撤回，看一下结果' : '撤回好了') : action === 'cancel' ? '取消好了 ' + brief(done) : '报好了 ' + brief(done) + (wait ? '，' + wait + ' 个小时先候补' : '') + (pend ? '，' + pend + ' 个小时等确认' : '');
        var rs = Object.keys(undo); toast(t + (unk && !isUndo ? '，' + unk + ' 个小时不能撤回' : ''), !isUndo && rs.length ? function () { signup(action === 'cancel' ? 'add' : 'cancel', rs.map(function (r) { return [r, undo[r]]; }), true); } : null);
      });
    });
    return loadP || Promise.resolve();
  }

  var NOCAR = { '登记': 1, '时数': 1 }, BADCH = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/, NO = /只有群主|只有管理|沒有權限|没有权限|不能|无法|無法|失败|失敗|错误|錯誤|格式不对|格式不對|已截止|找不到|不存在/;
  /* 一條一條送文字指令，跟在群裡打字同一套規則。o：title、write、members、after(好的條數) */
  function cmds(list, o) {
    if (S.busy || !list.length) return; if (list.length > 12) { S.res = { ok: false, lines: ['选的时段断成太多段了，分两次选会比较好'] }; draw(); return; }
    busy(true); toast(''); var car = S.car, out = [], good = 0, slow = false, img = '';
    steps(list, function (c) {
      if (slow) { out.push('没有送出：按太快了，等一分钟再试'); return; } if (c.split(' ').some(function (x) { return /^[\d,]+-[\d,-]+$/.test(x) && !/^\d{4}-/.test(x) && x.split(',').some(function (y) { return +y.split('-')[1] > 24; }); })) { out.push('过了半夜的时段不能在这里改，回群里打指令'); return; } if (c.length > 200 || BADCH.test(c)) { out.push('里面有不能用的字，没有送出'); return; }
      return api('/car/link/cmd', { gid: S.gid, car: NOCAR[c.slice(1).split(' ')[0]] ? 1 : car, cmd: c }).then(function (j) { var t = zh(j.text || ''); if (j.ok !== false && !NO.test(t)) good++; if (t) out.push(t); if (j.image) img = String(j.image); }, function (e) { if (dead(e)) return; if (e.status === 429) { slow = true; S.fails = Math.max(S.fails, 2); } out.push(errText(e) + (e.code === 'network' || e.code === 'timeout' ? '。不确定有没有送到，更新后再看一下' : '')); });
    }).then(function () {
      if (S.dead) return; S.busy = false; if (o.write && good) S.sel = {}; if (o.done) o.done(good);
      var kids = out.length || img ? [T('pre', '', out.join('\n\n'))] : [T('p', 's', '机器人没有回话')]; if (/^[A-Za-z0-9+\/=]+$/.test(img)) kids.push(h('img', { src: 'data:image/png;base64,' + img, alt: o.title }));
      if (o.write) { S.res = null; (o.members ? loadMembers() : Promise.resolve()); return load().then(function () { if (S.dead) return; draw(); if (good === list.length && o.toast) { var u = S.car === car && o.undo ? o.undo() : null; toast(o.toast, u); } else dlg(good ? o.title : '没有成功', kids); }); }
      draw(); dlg(o.title, kids);
    });
  }
  function info2(date, hour) { var r = rowOf(date, hour), n = 0; if (!r) return null; (r.seats || []).forEach(function (s) { if (s && (s.name || s.hold)) n++; }); return { run: runs(r), p1: r.p1 && r.p1.name ? String(r.p1.name) : '', plain: !!r.p1 && !r.p1.custom && !r.p1.bonus, alone: !n && !(+r.applicants) && !(r.waitlist || []).length, locked: !!r.locked }; }
  function line(keys, fmt) { var l = []; group(keys).forEach(function (g) { ranges(g.hours).forEach(function (r) { l.push(fmt(r[0] + '-' + r[1], g.date)); }); }); return l; }
  /* 開車的取消會把整班清空，所以只有「除了我沒有別人」的時段才給撤回，按的時候再查一次 */
  function guarded(keys, test, fmt, t) { return function () { var car = S.car; load().then(function () { var ok = S.car === car && keys.every(function (k) { var p = part(k), x = info2(p[0], p[1]); return x && x.alone && !x.locked && test(x); }); if (!ok) return toast('那几班已经有别人了，没有自动撤回'); cmds(line(keys, fmt), { title: t, toast: '撤回好了', write: true }); }); }; }
  function drive(keys, mode) {
    var free = keys.filter(function (k) { var p = part(k), x = info2(p[0], p[1]); return x && !x.p1 && x.alone; }), l = group(keys).map(function (g) { return '/r ' + ranges(g.hours).map(function (r) { return r[0] + '-' + r[1]; }).join(',') + ' ' + g.date + (mode ? ' ' + mode : ''); });
    cmds(l, { title: '报开车', write: true, toast: '好，' + brief(keys) + ' 你开车', undo: function () { return free.length === keys.length && free.every(function (k) { var p = part(k), x = info2(p[0], p[1]); return x && x.run && x.alone; }) ? guarded(free, function (x) { return x.run; }, function (r, d) { return '/砍 ' + r + ' ' + d; }, '取消开车') : null; } });
  }
  function undrive(keys) {
    var was = keys.every(function (k) { var p = part(k), x = info2(p[0], p[1]); return x && x.run && x.plain && x.alone; });
    sure('取消开车吗', brief(keys) + ' 会整班清空，已经报进来的人也会一起取消。', '取消开车', function () { cmds(line(keys, function (r, d) { return '/砍 ' + r + ' ' + d; }), { title: '取消开车', write: true, toast: '取消好了 ' + brief(keys), undo: function () { return was ? guarded(keys, function (x) { return !x.p1; }, function (r, d) { return '/r ' + r + ' ' + d; }, '报开车') : null; } }); });
  }
  function support(keys) { var free = keys.every(function (k) { var p = part(k); return !myOf(p[0], p[1]); }); cmds(line(keys, function (r, d) { return '/外援 ' + r + ' ' + d; }), { title: '报外援', write: true, toast: '外援报好了 ' + brief(keys), undo: function () { return free ? function () { cmds(line(keys, function (r, d) { return '/x ' + r + ' ' + d; }), { title: '取消外援', write: true, toast: '撤回好了' }); } : null; } }); }

  /* ================= 畫面 ================= */
  function cols(a, b) { return h('div', 'cols', [h('div', '', a), h('div', '', b)]); }
  function card(title, kids, cls) { return h('div', 'card' + (cls ? ' ' + cls : ''), (title ? [T('h2', '', title)] : []).concat(kids)); }
  function head(img, t, badge, fn) { var x = badge ? (fn ? B(badge, fn, 'badge') : T('span', 'badge', badge)) : null; return h('header', 'top', [pig(img), T('h1', '', t), x]); }
  var IMG = { sign: 'pig', board: 'pig-souffle', rank: 'piggy-bank', me: 'study-pig' };
  /* 用輸入法選字到一半先不重畫，不然字會被打斷；選完再補。晚一點補，免得正要按的按鈕被換掉 */
  var typing = false, owed = false;
  document.addEventListener('compositionstart', function () { typing = true; }, true);
  document.addEventListener('compositionend', function () { typing = false; if (owed) setTimeout(draw, 350); }, true);
  function draw() {
    if (!S.st || S.dead) return; var a = $('app'), f = document.activeElement; if (typing && f && f.tagName === 'INPUT' && a.contains(f)) { owed = true; return; } typing = owed = false; var k = f && a.contains(f) ? f.getAttribute('data-k') : '', pos = null, strip = {}; try { pos = k && f.setSelectionRange ? [f.selectionStart, f.selectionEnd] : null; } catch (e) {}
    Array.prototype.forEach.call(a.querySelectorAll('.chips'), function (c) { strip[c.getAttribute('data-c')] = c.scrollLeft; });
    a.removeAttribute('aria-busy'); clear(a); document.title = /班表$/.test(title()) ? title() : title() + '班表';
    if (DEMO) a.appendChild(h('div', 'demo', [T('span', '', '示范：数据是假的，不会送出'), B(DEMO_M ? '看管理员的' : '看成员的', function () { go2('./qq.html?demo=1' + (DEMO_M ? '' : '&member=1')); }, 'lnk')]));
    var L = S.draft ? viewTheme() : { sign: viewSign, board: viewBoard, rank: viewRank, me: viewMe }[S.tab](); L.forEach(function (x) { if (x) a.appendChild(x); });
    if (!S.draft && S.tab !== 'rank') a.appendChild(h('p', { cls: 'live', id: 'live' })); live(); nav();
    Array.prototype.forEach.call(a.querySelectorAll('.chips'), function (c) { var v = strip[c.getAttribute('data-c')]; if (v != null) c.scrollLeft = v; else { var o = c.querySelector('.on'); if (o && o.offsetLeft + o.offsetWidth > c.clientWidth) c.scrollLeft = o.offsetLeft - 20; } });
    if (k) { var n = Array.prototype.filter.call(a.querySelectorAll('[data-k]'), function (x) { return x.getAttribute('data-k') === k; })[0]; if (n) { try { n.focus({ preventScroll: true }); if (pos && pos[0] != null) n.setSelectionRange(pos[0], pos[1]); } catch (e) {} } }
  }
  function live() { var l = $('live'); if (l) l.textContent = S.note || (Date.now() - lastAct > IDLE ? '更新放慢了，点一下恢复' : '自动更新中，' + hms(S.lastOk || Date.now())); }
  function nav() {
    var n = $('nav'); n.hidden = !!S.draft; if (!n.firstChild) TABS.forEach(function (t) { n.appendChild(B(t[1], function () { S.tab = t[0]; SS.set('qq-tab', t[0]); S.res = null; window.scrollTo(0, 0); draw(); if (t[0] === 'rank') rankTick(); }, '', { 'data-k': 'n-' + t[0], 'data-t': t[0] })); });
    Array.prototype.forEach.call(n.children, function (b) { var on = b.getAttribute('data-t') === S.tab; b.className = on ? 'on' : ''; if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }
  function carChips() {
    var l = (S.st.cars && S.st.cars.length ? S.st.cars : S.cars) || []; if (l.length < 2) return null;
    return h('div', { cls: 'chips', 'data-c': 'car', css: { 'margin-bottom': '8px' }, role: 'group', 'aria-label': '选车' }, l.map(function (c) { var on = +c.no === +S.car; return B(carName(c.no), function () { if (S.busy || on) return; var f = function () { toast(''); S.car = +c.no; S.sel = {}; S.date = ''; S.res = null; S.txt = ''; $('app').setAttribute('aria-busy', 'true'); load(true).then(loadMembers); }; if (selKeys().length) sure('换到' + carName(c.no) + '吗', '勾好的时段还没报，换车会清掉。', '换车', f); else f(); }, 'pill ' + (on ? 'on' : 'lone'), { 'aria-pressed': on, 'data-k': 'car' + c.no }); }));
  }
  function dayChips() {
    return h('div', { cls: 'chips', 'data-c': 'day', role: 'group', 'aria-label': '选日期' }, days().map(function (d) {
      var k = dkey(d), on = k === S.date, n = d.xday ? 0 : selKeys().filter(function (x) { return x.indexOf(d.date + '|') === 0; }).length, w = d.xday ? '深夜' : dayName(d.date, S.st.today), b = B(md(d.date) + (on || d.xday || w === '今天' ? ' ' + w : ''), function () { S.date = k; S.past = false; draw(); }, 'pill' + (on ? ' on' : ''), { 'aria-pressed': on, 'data-k': 'd' + k, 'aria-label': md(d.date) + ' ' + w }); if (n) b.appendChild(T('i', '', '勾 ' + n)); return b;
    }));
  }
  function badge() { var m = me(), n = S.meName || S.name || ''; return n ? n + (m && +m.bonus ? ' ' + fmtB(m.bonus) : '') : ''; }
  /* 群裡班表圖現在用的卡面小圖；沒有或抓不到就不放 */
  function cardPic() {
    var l = (S.st.settings && S.st.settings.qq_bot_cards) || [], c = l[0]; if (!c || !/^res\d{3}_no\d{3}$/.test(String(c.res || ''))) return null;
    return h('img', { cls: 'cpic', alt: '', width: 128, height: 72, src: 'https://storage.sekai.best/sekai-jp-assets/character/member_small/' + c.res + '/card_' + (c.trained ? 'after_training' : 'normal') + '.webp', onerror: function () { this.style.display = 'none'; } });
  }
  function nextCard() {
    var now = Date.now(), x = mySegs().filter(function (s) { return slotMs(s.date, s.hours[0]) + s.hours.length * 36e5 > now; })[0];
    if (!x) return h('div', 'card hero row', [pig('homebody-pig', 'npig'), h('div', 'sp', [T('div', 'big', '还没有班'), T('div', 's', '勾下面的时段就能报')])]);
    var st = slotMs(x.date, x.hours[0]), going = st <= now, room = x.row && /^\d{4,7}$/.test(String(x.row.room || '')) ? '房号 ' + x.row.room : '';
    return h('div', 'card hero row', [h('div', 'sp', [T('div', 's', going ? '正在这一班' : '下一班'), T('div', 'big', segTime(x)), T('div', 's', [going ? '到 ' + pad(x.end % 24) + ' 点，还有 ' + dur(st + x.hours.length * 36e5 - now) : '还有 ' + dur(st - now), room].filter(Boolean).join('，'))]), h('div', 'nx', [cardPic(), T('span', 'white', segState(x) + (x.row && x.row.car_type ? ' ' + zh(x.row.car_type) : ''))])]);
  }
  function openLine() { var s = S.st; return s.signup_admin_only && !isAdmin() ? '这台车现在由管理员排班，要报或取消请找管理员' : !s.schedule_open ? '报班还没开放，已经报的可以先取消' : ''; }
  function canRun() { return !!S.st.me_runner && (!!S.st.runner_self_signup || isAdmin()); }
  function resBox() { var r = S.res; return r ? h('div', { cls: 'res' + (r.ok ? '' : ' err'), role: 'alert' }, [h('div', 'row', [T('b', 'sp', r.ok ? '有几段没成功' : '没有成功'), B('知道了', function () { S.res = null; draw(); }, 'lnk')])].concat(r.lines.map(function (t) { return T('p', '', t); }))) : null; }
  function viewSign() {
    var d = day(), kids = [dayChips()], ol = openLine(), T0 = [head(IMG.sign, title(), badge(), function () { nav2('me'); }), hubCard(), carChips()];
    if (!days().length) return T0.concat([cols([nextCard(), empty('pigsleep', '还没开班', '管理员开班后，时段会出现在这里')], [boardCard()])]);
    if (ol) kids.push(T('p', 'warn p', ol));
    if (d && d.xday) kids.push(T('p', 's p', '这是昨天排到半夜的班，只能看'));
    kids.push(h('div', { cls: 'chips p', 'data-c': 'f', role: 'group', 'aria-label': '看哪些时段' }, [['all', '全部'], ['short', '还缺人'], ['mine', '我的']].map(function (x) { return B(x[1], function () { S.filter = x[0]; draw(); }, 'pill' + (S.filter === x[0] ? ' on' : ''), { 'aria-pressed': S.filter === x[0], 'data-k': 'f' + x[0] }); })));
    var by = {}, hs = [], past = 0, shown = 0, g = h('div', 'grid'); ((d && d.rows) || []).forEach(function (r) { var n = hourNum(r.hour); if (n >= 0) { by[n] = r; hs.push(n); } }); hs.sort(function (a, b) { return a - b; });
    for (var n = hs[0]; hs.length && n <= hs[hs.length - 1]; n++) {
      var r = by[n]; if (!r) { if (S.filter === 'all' && (!past || S.past || shown)) { g.appendChild(h('div', { cls: 't x', 'aria-label': span(n, n + 1) + '，没开' }, [span(n, n + 1), T('i', '', '没开')])); } continue; }
      var gone = !d.xday && over(d.date, r.hour), mine = !!myOf(d.date, r.hour) || runs(r), key = d.date + '|' + r.hour; if ((S.filter === 'short' && (r.locked || stat(r).full)) || (S.filter === 'mine' && !mine)) if (!S.sel[key]) continue;
      if (gone && !S.sel[key]) { past++; if (!S.past) continue; } g.appendChild(tile(d, r, gone)); shown++;
    }
    if (past) kids.push(B(S.past ? '收起已经过的' : '前面 ' + past + ' 个时段过了，点开看', function () { S.past = !S.past; draw(); }, 'fold', { 'data-k': 'past', 'aria-expanded': S.past }));
    kids.push(shown ? g : T('p', 's p', S.filter === 'short' ? '这天都满了' : S.filter === 'mine' ? '这天你没有班' : '接下来没有时段了')); kids.push(resBox(), actions());
    return T0.concat([cols([nextCard(), h('div', 'card', kids)], [boardCard(), needCard()])]);
  }
  function tile(d, r, gone) {
    var m = myOf(d.date, r.hour), run = runs(r), s = stat(r), k = d.date + '|' + r.hour, on = !!S.sel[k], n = hourNum(r.hour), t, c, lock = r.locked && !m && !run;
    if (run) t = '我开车'; else if (m) t = m.waitlist ? '候补' : m.seat ? '我的' : '等确认'; else if (r.locked) t = '锁了'; else if (s.full) t = '满了'; else t = '缺 ' + s.need;
    if ((m || run) && r.locked) t += ' 锁'; if (n >= 24) t = '深夜 ' + t; c = m || run ? 'm' : lock || s.full ? 'f' : ''; var off = d.xday || gone || r.locked;
    return h('button', { cls: 't ' + c + (on ? ' on' : ''), type: 'button', 'data-k': k, 'aria-pressed': on, disabled: off, 'aria-label': md(d.date) + ' ' + span(n, n + 1) + '，' + t, on: function () { if (S.busy) return; if (on) delete S.sel[k]; else S.sel[k] = { full: s.full }; S.res = null; draw(); } }, [span(n, n + 1), T('i', '', t)]);
  }
  function actions() {
    var ks = selKeys(), run = [], mine = [], add = [], b = []; if (S.busy) return h('div', 'act stick', B('处理中…', null, 'go', { disabled: true }));
    if (!ks.length) return h('div', 'act', T('p', 's', '点时段来勾，可以一次勾好几段'));
    var clr = B('清掉', function () { S.sel = {}; draw(); }, 'go alt thin', { 'data-k': 'clr', 'aria-label': '清掉勾选' });
    ks.forEach(function (k) { var p = part(k); if (runs(rowOf(p[0], p[1]))) run.push(k); else if (myOf(p[0], p[1])) mine.push(k); else add.push(k); });
    var ask = canRun(), R = [['pusher', '推手'], ['s6', 'S6'], ['sup', '外援']].concat(ask ? [['run', '开车']] : []); if (!R.some(function (x) { return x[0] === S.role2; })) S.role2 = 'pusher';
    if (add.length || (S.role2 === 'run' && mine.length)) b.push(h('div', { cls: 'seg', role: 'group', 'aria-label': '用什么身份报' }, R.map(function (x) { return B(x[1], function () { S.role2 = x[0]; draw(); }, S.role2 === x[0] ? 'on' : '', { 'aria-pressed': S.role2 === x[0], 'data-k': 'r' + x[0] }); })));
    var use = S.role2 === 'run' ? add.concat(mine).sort() : add;
    if (use.length) {
      if (S.role2 === 'run' && S.st.runner_same_slot === 'ask') b.push(h('label', 'fld', [T('span', '', '那段已经有人开车的话'), h('select', { cls: 'in', 'data-k': 'mode', onchange: function () { S.mode = this.value; } }, [['', '照群里的设置'], ['同车', '跟他同一台车'], ['多开', '另外开一台车']].map(function (x) { var o = h('option', { value: x[0], text: x[1] }); o.selected = (S.mode || '') === x[0]; return o; }))]));
      var full = S.role2 !== 'run' && use.every(function (k) { return S.sel[k].full; }), txt = (S.role2 === 'run' ? '开 ' : full ? '排候补 ' : '报 ') + brief(use, 1) + '，' + use.length + ' 小时';
      b.push(h('div', 'two p', [B(txt, function () { if (S.role2 === 'run') drive(use, S.st.runner_same_slot === 'ask' ? S.mode : ''); else if (S.role2 === 'sup') support(use); else signup('add', [[S.role2, use]]); }, 'go', { 'data-k': 'go' }), clr]));
    }
    var two = []; if (mine.length) two.push(B('取消 ' + brief(mine, 1), function () { signup('cancel', [['pusher', mine]]); }, 'go cut', { 'data-k': 'cut' })); if (run.length) two.push(B('不开 ' + brief(run, 1), function () { undrive(run); }, 'go cut', { 'data-k': 'cutrun' }));
    if (!use.length) two.push(clr); if (two.length) b.push(h('div', 'two p', two));
    return h('div', 'act' + (S.res ? '' : ' stick'), b);
  }
  function nav2(t) { S.tab = t; SS.set('qq-tab', t); S.res = null; window.scrollTo(0, 0); draw(); if (t === 'rank') rankTick(); }
  /* 名片与小猪在另一页（pig.html），用同一个链接；token 已经在 sessionStorage，网址不带 */
  function toPig(tab) { go2('./pig.html' + (DEMO ? '?demo=1&qq=1' : EXTRA ? '?' + EXTRA : '') + '#p=' + tab); }
  function pigCard() { return h('div', 'card row', [pig('pig', 'mini'), T('span', 'sp', '我的小猪'), B('名片', function () { toPig('card'); }, 'pill', { 'data-k': 'pg-card' }), B('小猪', function () { toPig('pig'); }, 'pill', { 'data-k': 'pg-pig' })]); }
  function hubCard() { return S.hub ? h('div', 'card row', [T('span', 'sp', '借用机器人：看名额、申请'), B('打开', function () { manage('borrow'); }, 'pill')]) : null; }
  function empty(img, a, b) { return h('div', 'card empty', [pig(img), T('h2', '', a), T('p', 's', b)]); }
  function dayWord() { var d = day(); return d ? (d.xday ? '深夜' : dayName(d.date, S.st.today) === '今天' ? '今天' : md(d.date)) : '今天'; }
  function boardCard() { return h('div', 'card row', [pig('salmon-sushi-pig', 'mini'), T('span', 'sp', dayWord() + '的班表'), B('看图', showPic, 'pill', { disabled: !day() })]); }
  function needCard() {
    var d = day(); if (!d || d.xday) return null; var L = (d.rows || []).filter(function (r) { return !r.locked && !stat(r).full && !over(d.date, r.hour); }); if (!L.length) return card('还缺人', T('p', 's', '这天都满了，辛苦大家'));
    var g = []; L.forEach(function (r) { var n = hourNum(r.hour), l = g[g.length - 1], k = stat(r).need; if (l && l.b === n && l.k === k) { l.b++; l.h.push(r.hour); } else g.push({ a: n, b: n + 1, k: k, h: [r.hour] }); });
    return card('还缺人', h('div', 'chips wrap', g.map(function (x) { return B(span(x.a, x.b) + ' 缺 ' + x.k, function () { x.h.forEach(function (o) { if (!myOf(d.date, o) && !runs(rowOf(d.date, o))) S.sel[d.date + '|' + o] = { full: false }; }); if (S.tab !== 'sign') nav2('sign'); else draw(); }, 'pill', { 'data-k': 'need' + x.a }); })));
  }

  /* ---- 班表 ---- */
  function viewBoard() {
    sheet(); var d = day(), T0 = [head(IMG.board, '班表', carsN() > 1 ? carName(S.car) : ''), carChips()], u = (S.sheet[S.car] || {}).url;
    var tools = card('查一下', h('div', 'menu', [['还缺谁', '机器人整理好的', function () { cmds(['/缺 ' + d.date], { title: md(d.date) + ' 还缺谁' }); }, !d], ['我的班表', '接下来 7 天', function () { cmds(['/我的班表 文字'], { title: '我的班表' }); }], ['我的时数', '推了几小时', function () { cmds(['/时数 我的'], { title: '我的时数' }); }], ['排班规则', '这个群怎么排', function () { cmds(['/排班规则'], { title: '排班规则' }); }]].map(function (x) { return h('button', { type: 'button', on: x[2], disabled: S.busy || !!x[3], 'data-k': 'q' + x[0] }, [T('b', '', x[0]), T('i', '', x[1])]); })));
    var side = [boardCard(), tools, u ? card('班表表格', [T('p', 's', '班表也会同步到 Google 表格，能不能改看管理员怎么分享'), h('a', { cls: 'go p', href: DEMO ? '#' : u, target: DEMO ? null : '_blank', rel: 'noopener noreferrer', text: '打开表格', on: DEMO ? function (e) { e.preventDefault(); toast('示范的表格是假的，打不开'); } : null }), howSheet()]) : null, roster()];
    if (!days().length) return T0.concat([cols([empty('pigsleep', '还没开班', '开班后就能在这里看谁在哪一班')], side)]);
    var rows = (d && d.rows) || [], past = 0, L = []; rows.forEach(function (r) { if (!d.xday && over(d.date, r.hour)) { past++; if (!S.past) return; } L.push(slot(d, r)); });
    return T0.concat([cols([h('div', 'card', [dayChips(), past ? B(S.past ? '收起已经过的' : '前面 ' + past + ' 个时段过了，点开看', function () { S.past = !S.past; draw(); }, 'fold', { 'data-k': 'past' }) : null].concat(L.length ? L : [T('p', 's p', '接下来没有时段了')]))], side)]);
  }
  function carsN() { return ((S.st.cars && S.st.cars.length ? S.st.cars : S.cars) || []).length; }
  function seatsOf(r) {
    var l = [{ pos: 'P1', run: true, name: r.p1 && r.p1.name ? String(r.p1.name) : '', bonus: r.p1 && r.p1.bonus }]; (r.seats || []).forEach(function (s, i) { s = s || {}; l.push({ pos: String(s.pos || 'p' + (i + 2)).toUpperCase(), s6: s.role === 's6', name: s.hold ? '占位' : s.name ? String(s.name) : '', bonus: s.hold ? 0 : s.bonus, hold: !!s.hold }); }); return l;
  }
  function slot(d, r) {
    var n = hourNum(r.hour), s = stat(r), m = d.xday ? null : myOf(d.date, r.hour), run = runs(r), ex = [];
    if (r.applicants) ex.push(r.applicants + ' 人等确认'); if (r.waitlist && r.waitlist.length) ex.push('候补：' + r.waitlist.join('、')); if (m && !m.seat) ex.push(m.waitlist ? '你在候补' : '你报了，等确认');
    return h('div', 'slot' + (m || run ? ' me' : s.full ? ' full' : ''), [h('div', 'hd', [T('b', '', span(n, n + 1)), n >= 24 ? T('span', 's', '深夜') : null, r.car_type ? T('span', 's', zh(r.car_type)) : null, r.locked ? T('span', 's', '锁了') : null, T('span', 'need' + (s.full ? ' ok' : ''), s.full ? '满了' : '缺 ' + s.need)]),
      h('div', 'seats', seatsOf(r).map(function (x) { return h('div', 'seat' + (x.run ? ' run' : '') + (x.name ? '' : ' no'), [T('small', '', x.run ? '跑者' : x.pos + (x.s6 ? ' S6' : '')), T('span', '', x.name || (x.run ? '未定' : '空位')), +x.bonus ? T('small', '', fmtB(x.bonus)) : null]); }))].concat(ex.map(function (t) { return T('p', '', t); })));
  }
  function howSheet() { return fold('表格怎么填', ['每天一个分页，名字是日期。栏位有时段、车种、跑者、P2 到 P5、替补、状态。', '填名单上的名字就好，倍率可以不写；S6 写成「S6 Aoi」。', '名单外的人直接写名字，倍率写在括号里，例如「外援 (2.3)」。', '写「車隊」是帮车队占位。', '大约一分钟同步一次。看不懂的那列不会用，原因写在状态栏。', '改错了请管理员在表格设置里恢复。'].map(function (t) { return T('p', 's p', t); }), 'how'); }
  function fold(t, kids, k) { S.open = S.open || {}; var o = h('details', { ontoggle: function () { S.open[k] = this.open; } }, [h('summary', { 'data-k': 'o' + k }, t)].concat(kids)); if (S.open[k]) o.open = true; return o; }
  function roster() {
    var l = S.members || [], n = S.meName || S.name, kids = !S.members ? [T('p', 's', S.memErr ? '名单没加载出来：' + S.memErr : '加载中…')] : !l.length ? [T('p', 's', '还没有人登记')] : [h('div', 'rr s', [T('span', '', '名字'), T('span', '', '推手'), T('span', '', 'S6')])].concat(l.map(function (m) { return h('div', 'rr' + (String(m.name) === n ? ' me' : ''), [T('span', '', String(m.name || '')), T('span', '', fmtB(m.bonus) || '—'), T('span', '', fmtB(m.s6_bonus) || '—')]); }));
    return h('div', 'card', fold('大家的倍率' + (l.length ? '，' + l.length + ' 人' : ''), kids, 'ros'));
  }

  /* 班表圖：在這台裝置上畫，顏色跟著群 */
  var pics = {};
  function getPig(n) { return pics[n] || (pics[n] = new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = './img/pig/' + n + '.webp'; })); }
  function showPic() {
    var d = day(); if (!d) return; var st = S.st, th = S.theme, ti = title(), car = carsN() > 1 ? carName(S.car) : ''; dlg(dayWord() + '的班表', T('p', 's', '正在画…'));
    var all = ti + car + (d.rows || []).map(function (r) { return seatsOf(r).map(function (x) { return x.name; }).join('') + zh(r.car_type || '') + (r.waitlist || []).join(''); }).join('') + '班表今天明后周一二三四五六日跑者空位占未定缺满了锁候补：，左边是倍率更新0123456789.-/S6P';
    var font = document.fonts && document.fonts.load ? Promise.race([document.fonts.load('40px NekoHand', all), new Promise(function (ok) { setTimeout(ok, 6000); })]) : Promise.resolve();
    Promise.all([font['catch'](function () {}), getPig('pig-souffle'), getPig('big-lazy-pig'), getPig('pigsleep')]).then(function (a) {
      if (!document.querySelector('.veil')) return; var cv = picture(st, d, th, ti, car, a.slice(1)), u = ''; try { u = cv.toDataURL('image/jpeg', .92); } catch (e) {} if (!u) return dlg('没画出来', T('p', '', '这个浏览器画不了图，直接截图就好'));
      var f = 'schedule-' + d.date + '.jpg', ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), hand = ios || /QQ\/|MicroMessenger/.test(navigator.userAgent);
      dlg(dayWord() + '的班表', [h('img', { src: u, alt: dayWord() + '的班表图' }), T('p', 's p', '长按图片就能保存')], [B('关闭', close, 'go alt'), hand ? null : h('a', { cls: 'go', href: u, download: f, text: '保存图片' })]);
    });
  }
  function picture(st, d, th, ti, car, pg) {
    var v = vars(th), W = 1080, M = 40, rows = d.rows || [], RH = 118, y = 250, H = y + Math.max(1, rows.length) * RH + 110, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H;
    function grad(cs, x0, y0, x1, y1) { var g = x.createLinearGradient(x0, y0, x1, y1); cs.forEach(function (k, i) { g.addColorStop(i / (cs.length - 1), k); }); return g; }
    function box(a, b, w, k, r, f) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + k, r); x.arcTo(a + w, b + k, a, b + k, r); x.arcTo(a, b + k, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); x.fillStyle = f; x.fill(); }
    function txt(s, a, b, size, col, max, al) { s = String(s); do { x.font = size + 'px NekoHand, sans-serif'; } while (max && x.measureText(s).width > max && --size > 21); while (max && s.length > 1 && x.measureText(s).width > max) s = s.slice(0, -2) + '…'; x.fillStyle = col; x.textAlign = al || 'center'; x.textBaseline = 'middle'; x.fillText(s, a, b); }
    x.fillStyle = grad(th.bg, 0, 0, W * .5, H); x.fillRect(0, 0, W, H);
    if (pg[0]) x.drawImage(pg[0], 44, 34, 150, 150 * pg[0].height / pg[0].width); if (pg[1]) x.drawImage(pg[1], W - 194, 34, 150, 150 * pg[1].height / pg[1].width);
    x.font = '34px NekoHand, sans-serif'; for (var base = ti === '班表' ? ti : ti.replace(/班表$/, ''), nm = Array.from ? Array.from(base) : base.split(''), full = nm.join(''); nm.length > 1 && x.measureText(full + '班表').width > 640;) { nm.pop(); full = nm.join('') + '…'; }   // 太長先縮到 34，再截群名，「班表」一定留著
    txt(ti === '班表' ? '班表' : full + '班表', W / 2, 88, 60, INK, 640); txt([md(d.date) + ' ' + (d.xday ? '深夜' : dayName(d.date, st.today)), car].filter(Boolean).join('　'), W / 2, 158, 34, v.sub, 640);
    var cw = (W - M * 2 - 200) / 5; box(M - 12, 208, W - M * 2 + 24, H - 208 - 70, 36, '#ffffff'); if (!rows.length) txt('还没开班', W / 2, y + 40, 40, v.sub);
    rows.forEach(function (r, i) {
      var t = y - 24 + i * RH, n = hourNum(r.hour), s = stat(r); box(M, t + 6, 190, RH - 12, 26, r.locked ? '#f1eff4' : grad([v.m1, v.m2], M, 0, M + 190, 0)); txt(span(n, n + 1), M + 95, t + 45, 42, INK, 176); txt([zh(r.car_type || ''), r.locked ? '锁了' : s.full ? '满了' : '缺 ' + s.need].filter(Boolean).join(' '), M + 95, t + 84, 25, v.sub, 176);
      seatsOf(r).forEach(function (p, j) { var a = M + 200 + j * cw, w = cw - 8, mid = a + w / 2; box(a, t + 6, w, RH - 12, 24, p.run ? grad([v.z4a, v.z4b], a, 0, a + w, 0) : p.name ? (p.s6 ? v.z3b : v.z1a) : v.z2a); var b = +p.bonus ? fmtB(p.bonus) : ''; txt((p.run ? '跑 ' : p.s6 ? 'S6 ' : '') + (p.name || (p.run ? '未定' : '空位')), mid, b ? t + 43 : t + 59, 34, p.name ? INK : v.z2i, w - 12); if (b) txt(b, mid, t + 85, 30, v.sub, w - 12); });
    });
    txt('数字是倍率　更新 ' + when(Date.now()), W / 2, H - 36, 26, v.sub); return c;
  }

  /* ---- 排名：公開的活動榜，不用登入，也不經過機器人 ---- */
  function rankTick(force) {
    var R = S.R, s0 = S; if (R.busy || (!force && Date.now() - (R.at || 0) < 6e4)) { if (R.who && R.who !== R.last) detail(R.who); return; } R.busy = true; R.at = Date.now(); if (force) draw();
    var get = function (p) { return DEMO ? demo('/haruki/event/live/' + p) : raw(API + '/haruki/event/live/' + p, null, { open: true, wait: 25000 }); };
    Promise.all([get('top100').then(function (j) { if (j && Array.isArray(j.player_top_100_rankings) && j.player_top_100_rankings.length) { R.list = j; R.err = ''; } else R.err = '现在没有榜'; }, function (e) { R.err = errText(e); }), get('border').then(function (j) { R.border = j; }, function () {})]).then(function () { R.busy = false; if (s0 === S && S.tab === 'rank') draw(); });
    if (S.pid) detail(S.pid, true); if (R.who && R.who !== S.pid) detail(R.who, true);
  }
  function detail(id, again) {
    var R = S.R, s0 = S, c = R.d[id]; if (c && (c.busy || (!again && Date.now() - c.at < 6e4))) return; c = R.d[id] = c || {}; c.busy = true; c.at = Date.now();
    (DEMO ? demo('/haruki/event/live/user/' + id) : raw(API + '/haruki/event/live/user/' + encodeURIComponent(id), null, { open: true, wait: 25000 })).then(function (j) { c.j = j; c.err = ''; }, function (e) { c.err = e.code === 'not_tracked' ? '榜上找不到这个 ID，前 100 名和各档位线上的人才查得到' : errText(e); if (e.code === 'not_tracked') c.j = null; }).then(function () { c.busy = false; if (s0 === S && S.tab === 'rank') draw(); });
  }
  function viewRank() {
    var R = S.R, L = R.list, id = R.who || S.pid, end = L ? Date.parse(L.aggregate_at) : 0, left = end - Date.now(), T0 = [head(IMG.rank, R.who ? '排名详细' : S.pid ? '我的排名' : '活动排名', L && end ? (left > 0 ? '剩 ' + dur(left) : '已经结算') : '')];
    var A = []; if (R.who) A.push(B('回到我的排名', function () { R.who = ''; draw(); }, 'pill lone', { css: { 'margin-bottom': '12px' } })); A = A.concat(id ? who(id, end) : [bind()]);
    var list; if (!L) list = [h('div', 'card empty', R.err ? [pig('stuck-pig'), T('h2', '', '排名没加载出来'), T('p', 's', R.err), B('再试一次', function () { rankTick(true); }, 'go p')] : [pig('repeater-pig'), T('p', 's', '加载中…')])];
    else {
      var top = L.player_top_100_rankings, sw = h('div', 'seg', [['top', '前 100'], ['line', '榜线']].map(function (x) { return B(x[1], function () { R.view = x[0]; draw(); }, R.view === x[0] ? 'on' : '', { 'aria-pressed': R.view === x[0], 'data-k': 'v' + x[0] }); })), body;
      if (R.view === 'top') { var n = Math.ceil(top.length / 10); R.page = Math.min(R.page, n - 1); body = top.slice(R.page * 10, R.page * 10 + 10).map(function (p) { return rk1(p, function () { R.who = String(p.user_id || ''); window.scrollTo(0, 0); detail(R.who); draw(); }); }); body.push(h('div', 'two p', [B('上一页', function () { R.page--; draw(); }, 'go alt', { disabled: !R.page }), B((R.page + 1) + ' / ' + n, null, 'go alt', { disabled: true, 'data-k': 'pg' }), B('下一页', function () { R.page++; draw(); }, 'go alt', { disabled: R.page >= n - 1 })])); }
      else { var b = [10, 20, 30, 40, 50, 100].map(function (k) { return top.filter(function (p) { return p.rank === k; })[0]; }).filter(Boolean).concat((R.border && R.border.player_border_rankings) || []); body = b.length ? b.map(function (p) { return rk1(p); }) : [T('p', 's p', '榜线没加载出来，等一下会再试')]; }
      list = [card(zh(L.name || '这一期活动'), [sw, h('div', { css: { 'margin-top': '10px' } }, body)]), T('p', 'live', (R.err ? '更新没成功，这是旧的。' : '') + '更新 ' + when(R.at))];
    }
    return T0.concat([cols(A, list)]);
  }
  function rk1(p, fn) { var k = [T('em', '', 'T' + (p.rank >= 1e4 ? p.rank / 1e4 + '万' : p.rank)), T('span', 'n', cleanName(p.name)), T('span', 'v', comma(p.score))]; return fn && p.user_id ? h('button', { cls: 'rk' + (S.meUid && S.meUid === p.user_id ? ' me' : ''), type: 'button', on: fn, 'data-k': 'k' + p.rank, 'aria-label': '第 ' + p.rank + ' 名，看详细' }, k) : h('div', 'rk', k); }
  function cleanName(s) { return String(s || '').replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/g, '').replace(/\[[0-9a-fA-F]{6}\]|\[\/?-?\w?\]/g, '') || '—'; }
  function bind() {
    var v = ''; return card('看我的排名', [T('p', 's', '填游戏里的玩家 ID，就能看时速和周回。只记在这台手机，不会送到群里。'), h('input', { cls: 'in p', type: 'text', inputmode: 'numeric', maxlength: 20, placeholder: '一串数字', 'aria-label': '玩家 ID', autocomplete: 'off', 'data-k': 'pid', value: S.pidT || '', oninput: function () { S.pidT = this.value; } }),
      B('看排名', function () { v = String(S.pidT || '').replace(/\D/g, ''); if (!/^\d{6,20}$/.test(v)) return toast('玩家 ID 是 6 到 20 位的数字'); S.pid = v; LS.set('qq-pid', v); detail(v, true); draw(); }, 'go p')]);
  }
  function who(id, end) {
    var c = S.R.d[id] || {}, j = c.j, mine = id === S.pid && !S.R.who, chg = mine ? B('换一个 ID', function () { S.pidT = S.pid; S.pid = ''; LS.set('qq-pid', ''); draw(); }, 'lnk') : null; if (!S.R.d[id]) detail(id);
    if (!j) return [h('div', 'card empty', [pig(c.err ? 'stuck-pig' : 'repeater-pig'), T('p', '', c.err || '加载中…'), chg])];
    var cur = person(j.current), sc = cur.score, pts = points(j.trace), stop = Date.parse(j.aggregate_at) || end || Infinity, over_ = stop <= Date.now(), top = (S.R.list && S.R.list.player_top_100_rankings) || [], nm = cur.name || (j.profile && j.profile.name) || ''; if (mine && cur.uid) S.meUid = cur.uid;
    if (!sc && pts.length) sc = pts[pts.length - 1][1]; if (cur.uid && pts.length && sc > pts[pts.length - 1][1] && j.current.rankData.timestamp > pts[pts.length - 1][0]) pts.push([+j.current.rankData.timestamp, sc]);
    var L = loops(pts, Math.min(+j.fetched_at || Infinity, Date.now() / 1000), Date.parse(j.start_at) / 1000 || 0);
    var tri = function (cls, a) { return h('div', 'k ' + cls, a.map(function (x) { return h('span', '', [T('b', '', x[0]), T('i', '', x[1])]); })); }, sp = function (w) { return w.sp == null ? '—' : wan(w.sp); }, ct = function (w) { return w.n == null ? '—' : String(w.n); }, one = function (v) { return v ? comma(v) : '—'; };
    var o = [h('div', 'card hero', [h('div', 'row', [T('span', 'white', cur.rank ? 'T' + cur.rank : '榜外'), T('span', 'sp n1', cleanName(nm)), T('span', 'big', comma(sc))])])], near = [];
    /* 前後名次照榜單；榜單還沒來就用這位自己帶的下一名 */
    [cur.rank - 1, cur.rank + 1].forEach(function (k, i) { var p = cur.rank ? top.filter(function (x) { return x.rank === k; })[0] : null, nx = person(j.next); if (!p && cur.rank && nx.rank === k) p = nx; if (p && +p.score) near.push([wan(Math.abs(sc - p.score)), (i ? '领先 T' : '离 T') + k]); });
    var nb = near.length ? [T('h3', '', '前后名次'), h('div', { cls: 'k mt', css: { 'grid-template-columns': 'repeat(' + near.length + ',1fr)' } }, near.map(function (x) { return h('span', '', [T('b', '', x[0]), T('i', '', x[1])]); }))] : [];
    if (over_) { if (nb.length) o.push(h('div', 'card', nb)); if (chg) o.push(h('div', { css: { 'text-align': 'center' } }, chg)); return o; }   // 結算後只留分數與前後名次
    if (L.ok) {
      var mx = Math.max.apply(null, L.bars.map(function (v) { return v || 0; })) || 1, h0 = L.h0;
      o.push(h('div', 'card', [L.late ? T('p', 'warn', '这位玩家的记录停在 ' + when(L.late * 1000) + '，之后的算不出来') : null, T('h3', '', '时速'), tri('bl', [[sp(L.h1), '1 小时'], [sp(L.h3), '3 小时'], [sp(L.h24), '24 小时']]), T('h3', '', '周回'), tri('pk', [[ct(L.h1), '1 小时'], [ct(L.h3), '3 小时'], [ct(L.h24), '24 小时']]), T('h3', '', '场分'), tri('gd', [[one(L.last), '上一场'], [one(L.avg), '场均'], [one(L.max), '最高']])].concat(nb, L.bars.some(function (v) { return v != null; }) ? [
        T('h3', '', '近 12 小时周回'), h('div', { cls: 'bars', role: 'img', 'aria-label': '近 12 小时每小时的场数，从旧到新：' + L.bars.map(function (v) { return v == null ? '没有资料' : v; }).join('、') }, L.bars.map(function (v, i) { return h('div', '', [v == null ? '—' : v || '休', h('u', { css: { height: (v ? Math.max(6, v / mx * 60) : 4) + 'px' } }), pad((h0 + i) % 24)]); }))] : [])));
    } else o.push(card('时速和周回', [T('p', 's', L.late ? '这位玩家的记录停在 ' + when(L.late * 1000) + '，算不出来' : '这位玩家的记录还不够，算不出来')].concat(nb))); if (chg) o.push(h('div', { css: { 'text-align': 'center' } }, chg)); return o;
  }

  /* ---- 我的 ---- */
  function viewMe() {
    var segs = mySegs().filter(function (x) { return !over(x.date, x.hours[x.hours.length - 1]); }), m = me(), a = [];
    a.push(card('我的班', segs.length ? segs.map(function (x) {
      var lk = x.hours.some(function (o) { var r = rowOf(x.date, o); return r && r.locked; }), b = '', keys = x.hours.map(function (o) { return x.date + '|' + o; }); if (x.seat && x.row && !x.run) (x.row.seats || []).forEach(function (s) { if (s.pos === x.seat) b = fmtB(s.bonus); });
      return h('div', 'mine', [h('div', 'sp', [T('b', '', segTime(x)), T('span', 's', [md(x.date), segState(x), b, lk ? '锁了' : ''].filter(Boolean).join('　'))]), lk || x.x ? null : B(x.run ? '不开了' : '取消', function () { if (x.run) undrive(keys); else sure('要取消吗', where(x.date, x.hours) + ' 这段会空出来，管理员和队友会看到缺人。', '取消这段', function () { signup('cancel', [['pusher', keys]]); }); }, 'pill', { disabled: S.busy, 'data-k': 'c' + keys[0] })]);
    }).concat([resBox()]) : [resBox(), h('div', 'empty', [pig('homebody-pig'), T('p', '', '最近没有班噗'), B('去报班', function () { nav2('sign'); }, 'go p')])]));
    var kv = m ? [['名字', m.name], ['推手', fmtB(m.bonus) || '还没登记'], ['S6', fmtB(m.s6_bonus) || '还没登记'], +m.bonus_2 ? ['双开', fmtB(m.bonus_2)] : null, +m.bonus_3 ? ['三开', fmtB(m.bonus_3)] : null, m.multi ? ['平常', zh(m.multi)] : null, m.identity ? ['身份', zh(m.identity)] : null].filter(Boolean) : null;
    a.push(card('我的倍率', [kv ? h('div', '', kv.map(function (x) { return h('div', 'kv', [T('span', '', x[0]), T('span', '', String(x[1]))]); })) : T('p', 's', !S.members ? (S.memErr ? '名单没加载出来：' + S.memErr : '加载中…') : '还没登记，登记后就能报班'), S.reg ? regForm() : B(m ? '改倍率和综合力' : '登记倍率', function () { S.reg = { n: (m && m.name) || S.meName || S.name || '', h: m ? fmtB(m.bonus) : '', s: m ? fmtB(m.s6_bonus) : '', d: m ? fmtB(m.bonus_2) : '', r: '', p: '' }; draw(); }, 'go alt p', { disabled: S.busy })]));
    var b = []; if (isAdmin()) b.push(card('设置', h('div', 'menu', [['换颜色', '说一句话，整个群一起换', openTheme, 'hot'], ['图片与文字', '班表图、句子、相框、换版本', function () { go2(DEMO ? './helper.html?demo=qq' : './helper.html#t=' + encodeURIComponent(token)); }, 'hot']].concat([['排座位', '换人、占位、重排', 'seat'], ['时段操作', '锁班、帮跑者报', 'slot'], ['代报', '帮不在群里的人', 'proxy'], ['报班开关', '开班、关班', 'sw'], ['群功能', '哪些指令能用', 'feat'], ['车队设置', '排位和锁班规则', 'set'], ['表格', '连 Google 表格', 'sheet']].map(function (x) { return [x[0], x[1], function () { manage('admin', x[2]); }]; })).map(function (x) { return h('button', { cls: x[3], type: 'button', on: x[2], 'data-k': 's' + x[0] }, [T('b', '', x[0]), T('i', '', x[1])]); }))));
    b.push(card('其他', h('div', 'menu', [h('a', { href: DEMO ? '#' : '/app.html?page=car#carlink', on: DEMO ? function (e) { e.preventDefault(); toast('示范没有这一页'); } : null }, [T('b', '', '完整车队页'), T('i', '', '更多统计和标记')]), h('button', { type: 'button', on: function () { nav2('board'); }, 'data-k': 'mb' }, [T('b', '', '大家的倍率'), T('i', '', '在班表那一页')])])));
    return [head(IMG.me, S.meName || S.name || '我的', isAdmin() ? '管理员' : '')].concat([pigCard(), hubCard(), cols(a, b)]);
  }
  var FD = [['h', '推手', '例 3.88'], ['s', 'S6', '例 3.70'], ['d', '双开', '没有就空着'], ['r', '跑者', '没有就空着']];
  var LIKE = /^(s6|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}|[\d０-９,，.．\-－]+|[+＋][\d０-９]+|[hsdrp][\d０-９.．]+万?|今天|明天|后天|後天|大后天|大後天|[单單双雙三][开開]|推手|外援|跑者)$/i;
  function regCmd() {
    var R = S.reg, n = String(R.n).replace(/[\s\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '').replace(/^[\/／]+/, ''), p = [], bad = '', num = /^\d+(\.\d+)?$/;
    if (!n) return { bad: '先填名字' }; if (n.length > 20) return { bad: '名字最多 20 个字' }; if (/[\/／]/.test(n)) return { bad: '名字不能有斜线' }; if (LIKE.test(n) || /[0-9一二三四五六七八九十]+[车車]$/.test(n)) return { bad: '这个名字会被当成指令，换一个' };
    FD.forEach(function (f) { var v = String(R[f[0]]).trim(); if (!v) return; if (!num.test(v) || (+v !== 0 && (+v < 1.18 || +v > 3.88))) bad = bad || f[1] + '倍率是 1.18 到 3.88 的数字'; else p.push(f[0] + v); });
    var w = String(R.p).trim().replace(/[万萬wW]$/, ''); if (w) { if (!num.test(w) || +w <= 0) bad = bad || '综合力填几万，例 40'; else p.push('p' + w + '万'); }
    if (!bad && !p.length) bad = '倍率或综合力至少填一个'; return { bad: bad, cmd: '/登记 ' + n + ' ' + p.join('/') };
  }
  function regForm() {
    var msg = T('p', 'warn p', ''), send, R = S.reg, chk = function () { var c = regCmd(); msg.textContent = c.bad || ''; send.disabled = !!c.bad || S.busy; }, F = function (k, t, ph, num) { return h('label', 'fld', [T('span', '', t), h('input', { cls: 'in', type: 'text', maxlength: 20, autocomplete: 'off', inputmode: num ? 'decimal' : null, placeholder: ph, value: R[k], 'data-k': 'g' + k, oninput: function () { R[k] = this.value; chk(); } })]); };
    send = B('存起来', function () { var c = regCmd(); if (c.bad) return chk(); cmds([c.cmd], { title: '登记', write: true, members: true, toast: '登记好了', done: function (n) { if (n) S.reg = null; } }); }, 'go');
    var f = h('div', 'p', [T('p', 's', '只改有填的，之后照新的排。'), F('n', '名字', 'Aoi'), h('div', 'f2', FD.map(function (x) { return F(x[0], x[1] + '倍率', x[2], 1); })), F('p', '综合力，几万', '例 40', 1), msg, h('div', 'two p', [B('收起', function () { S.reg = null; draw(); }, 'go alt'), send])]); chk(); return f;
  }

  /* ---- 換顏色（管理員） ---- */
  function openTheme() { S.draft = { t: S.theme, log: [['q', '想要什么感觉？随便说，我来配噗']], n: 0, text: '' }; window.scrollTo(0, 0); draw(); }
  function shut() { S.draft = null; paint(S.theme); window.scrollTo(0, 0); draw(); }
  function use(t, say) { var D = S.draft; D.t = t; paint(t); if (say) D.log.push(['q', say]); D.log = D.log.slice(-4); draw(); }
  function viewTheme() {
    var D = S.draft, t = D.t, ch = !same(t, S.theme), ps = h('div', { cls: 'chips', 'data-c': 'pre', role: 'group', 'aria-label': '现成的颜色' }, PRE.map(function (p) { return B(p.name, function () { use(fix(p)); }, 'pill ' + (same(fix(p), t) ? 'on' : 'lone'), { 'data-k': 'p' + p.name }); }));
    var name3 = ['背景上', '背景中', '背景下'], hero3 = ['主卡左', '主卡中', '主卡右'], zone = ['时速', '周回', '场分', '名次'];
    var sw = h('div', 'sw', t.hero.map(function (c, i) { return sq(c, hero3[i], 'hero', i); }).concat(t.bg.map(function (c, i) { return sq(c, name3[i], 'bg', i); }), t.hues.map(function (q, i) { return sq(hsl(q, .8, .84), zone[i], 'hue', i); })));
    var log = D.log.map(function (x) { return T('div', x[0] === 'q' ? 'q' : 'say', x[1]); }); log.push(h('div', 'q', [D.busy ? '正在配…' : '每一块颜色都能点来改', sw]));
    var acts = h('div', 'chips wrap', [B('再淡一点', function () { use(pale(t)); }, 'pill lone', { disabled: D.busy }), B('换一组', function () { D.n++; use(turn(t, 47)); }, 'pill lone', { disabled: D.busy }), B('还原', function () { D.log = D.log.slice(0, 1); use(S.theme); }, 'pill lone', { disabled: D.busy || !ch })]);
    var ask = h('form', { cls: 'ask', onsubmit: function (e) { e.preventDefault(); askAi(); } }, [h('input', { cls: 'in', type: 'text', maxlength: 100, 'aria-label': '想要的颜色', placeholder: '例：推角色、晚霞、薄荷', autocomplete: 'off', value: D.text, 'data-k': 'ask', oninput: function () { D.text = this.value; } }), h('button', { type: 'submit', text: '配配看', disabled: D.busy, 'data-k': 'send' })]);
    return [head('magic-pig', '换颜色', '完成', function () { if (ch) sure('这组还没存', '离开的话会回到原本的颜色。', '不存了', shut); else shut(); }), cols([h('div', '', log), ps, h('div', 'p', acts)], [sample(), D.err ? h('div', { cls: 'res err', role: 'alert' }, T('p', '', D.err)) : null, B(D.saving ? '存起来…' : '就用这组', save, 'go', { disabled: !ch || D.busy || D.saving, 'data-k': 'use' }), T('p', 'live', '按了才会存，群里的图和网页一起换')]), ask];
  }
  function sq(c, n, k, i) { return h('button', { type: 'button', css: { 'background': c }, 'aria-label': '改' + n + '的颜色', title: n, 'data-k': 'sw' + k + i, on: function () { edit(n, k, i, c); } }); }
  function sample() {
    var g = [['20-21', '我的', 'm'], ['21-22', '满了', 'f'], ['22-23', '缺 1', ''], ['23-24', '缺 2', '']], k = function (cls, a) { return h('div', 'k ' + cls, a.map(function (x) { return h('span', '', [T('b', '', x[0]), T('i', '', x[1])]); })); };
    return h('div', { cls: 'card', 'aria-label': '预览' }, [h('div', 'card hero row', [T('span', 'white', 'T1'), T('span', 'sp', 'Aoi'), T('span', 'big', '12,345,678')]), k('bl', [['88.8万', '1 小时'], ['86.6万', '3 小时'], ['85.5万', '24 小时']]), k('pk', [['28', '1 小时'], ['80', '3 小时'], ['600', '24 小时']]), k('gd', [['3.88', '倍率'], ['40万', '综合力'], ['P3', '座位']]), h('div', 'grid', g.map(function (x) { return h('div', 't ' + x[2], [x[0], T('i', '', x[1])]); }))]);
  }
  function edit(n, k, i, c) {
    var a = toHsl(c), v = [a[0], Math.round(a[1] * 100), Math.round(a[2] * 100)], sm = h('div', 'smp'), R = [], now = function () { var o = JSON.parse(JSON.stringify(S.draft.t)); if (k === 'hue') o.hues[i] = v[0]; else o[k][i] = hsl(v[0], v[1] / 100, v[2] / 100); o.name = '自己配的'; return fix(o); };
    var up = function () { var t = now(); sm.style.background = k === 'hue' ? hsl(v[0], .8, .84) : t[k][i]; R.forEach(function (r, j) { r.style.setProperty('--trk', 'linear-gradient(90deg,' + (j === 0 ? [0, 60, 120, 180, 240, 300, 360].map(function (q) { return hsl(q, .8, .78); }) : j === 1 ? [hsl(v[0], 0, .85), hsl(v[0], 1, .8)] : [hsl(v[0], v[1] / 100, k === 'bg' ? .87 : .78), '#ffffff']).join(',') + ')'); }); };
    var row = function (t, j, lo, hi) { var r = h('input', { cls: 'rng', type: 'range', min: String(lo), max: String(hi), step: '1', 'aria-label': t, oninput: function () { v[j] = +this.value; up(); } }); r.value = String(v[j]); R[j] = r; return h('label', 'fld', [T('span', '', t), r]); };
    var kids = [sm, row('颜色', 0, 0, 359)]; if (k !== 'hue') kids.push(row('鲜艳', 1, 0, 100), row('深浅', 2, k === 'bg' ? 87 : 78, k === 'bg' ? 97 : 91)); dlg('改' + n, kids, [B('先不要', close, 'go alt'), B('用这个', function () { var t = now(); close(); use(t); }, 'go')]); up();
  }
  function askAi() {
    var D = S.draft, x = String(D.text || '').replace(BADCH, ' ').trim(); if (!x || D.busy) return; D.busy = true; D.err = ''; D.log.push(['me', x]); D.text = ''; draw();
    var got = null, why = '', t = D.t; (DEMO ? demoAi(x) : raw(API + '/nekoai', { gid: S.gid, car: S.car, look: { step: 'theme', text: x, now: { theme: { bg: t.bg, hero: t.hero, hues: t.hues } } } }, { sse: true, wait: 60000 }).then(function (s) {
      s.split(/\r?\n\r?\n/).forEach(function (b) { var ev = '', d = ''; b.split(/\r?\n/).forEach(function (l) { if (!l.indexOf('event:')) ev = l.slice(6).trim(); else if (!l.indexOf('data:')) d += l.slice(5).trim(); }); try { d = JSON.parse(d); } catch (e) { return; } if (ev === 'look') got = d.set; else if (ev === 'error') why = d.error || 'x'; }); return got;
    })).then(function (set) { return fromAi(set); }, function (e) { if (dead(e)) return null; why = e.code || 'x'; return null; }).then(function (r) {
      if (S.dead || S.draft !== D) return; D.busy = false; if (r) return use(r, '配好了，' + (r.name === '自己配的' ? '看看喜不喜欢' : r.name + '的感觉')); r = guess(x);
      if (r) return use(r, why ? '现在连不上 AI，先用最接近的「' + r.name + '」' : '配好了，' + r.name + '的感觉'); use(t, why ? '现在连不上 AI，先从下面挑一组，或点色块自己改' : '没听懂，换个说法，或从下面挑一组');
    });
  }
  function save() {
    var D = S.draft, t = D.t, v = idOf(t) || { bg: t.bg, hero: t.hero, hues: t.hues }; D.saving = true; D.err = ''; draw();
    /* 存在圖片外觀的 color（整組配色），跟設定頁同一份，群裡的圖一起換 */
    api('/car/api/neko?gid=' + encodeURIComponent(S.gid), { action: 'style', gid: S.gid, data: { color: v } }).then(function (j) { if (S.draft !== D) return; S.theme = fix(j && j.style && j.style.base && j.style.base.color) || t; if (S.st.settings) S.st.settings.qq_bot_theme = v; S.txt = ''; shut(); toast('换好了，群里的图也会一起换'); load(); }, function (e) { if (dead(e) || S.draft !== D) return; D.saving = false; D.err = '没有存成功：' + (e.status === 404 || e.code === 'bad_action' || /没有「color|沒有「color/.test(e.msg || '') ? '机器人还没更新到能换颜色的版本' : e.status === 403 ? '只有管理员能换' : errText(e)); draw(); });
  }

  /* ================= 示範：假資料，不連網 ================= */
  var D0 = null;
  function ymd(t) { var d = new Date(t + 288e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function demoMake() {
    var now = Date.now(), d = [0, 1, 2].map(function (i) { return ymd(now + i * 864e5); }), s = { 1: {}, 2: {} }, nh = new Date(now + 288e5).getUTCHours(), fill = [3, 4, 2, 4, 1, 3, 0, 2];
    var row = function (i, n) { var a = []; for (var j = 0; j < 4; j++) a.push(j < n ? { pos: 'p' + (j + 2), name: 'Aoi ' + ((i + j) % 6 + 2), role: j === 0 && i % 3 === 0 ? 's6' : 'pusher', bonus: 3.88 } : { pos: 'p' + (j + 2), name: null }); return { locked: false, car_type: i % 4 ? '蝦' : '龍', seats: a, applicants: 0, waitlist: n > 3 && i % 2 ? ['Aoi 9'] : [], p1: { name: 'Aoi 1', custom: false, bonus: null } }; };
    d.forEach(function (x, i) { s[1][x] = {}; for (var k = i ? 18 : Math.max(0, Math.min(16, nh - 2)); k < 24; k++) if (k !== 19 || !i) s[1][x][pad(k) + ':00'] = row(k, fill[(k + i) % 8]); if (i < 2) { s[2][x] = {}; for (k = 20; k < 24; k++) s[2][x][pad(k) + ':00'] = row(k, fill[k % 5]); } });
    ['20:00', '21:00'].forEach(function (x) { s[1][d[1]][x].seats[1] = { pos: 'p3', name: 'Aoi', role: 'pusher', bonus: 3.88, me: 1 }; }); s[1][d[2]]['23:00'].locked = true; if (s[1][d[0]]['22:00']) s[1][d[0]]['22:00'].room = '54321';
    return { today: d[0], s: s, w: {}, theme: null, m: [{ name: 'Aoi', bonus: 3.88, s6_bonus: 3.7, bonus_2: 0, bonus_3: 0, multi: '單開', identity: '推手、跑者' }].concat([1, 2, 3, 4, 5, 6, 7, 9].map(function (n) { return { name: 'Aoi ' + n, bonus: 3.88, s6_bonus: n % 2 ? 3.7 : 0 }; })) };
  }
  function demoState(car) {
    var D = D0, my = {}, ds = Object.keys(D.s[car]).sort().map(function (d) { return { date: d, rows: Object.keys(D.s[car][d]).sort().map(function (x) { var r = JSON.parse(JSON.stringify(D.s[car][d][x])), m = null; r.hour = x; r.seats.forEach(function (s) { if (s.me) { m = { hour: x, seat: s.pos, applied: false, waitlist: false, locked: r.locked }; delete s.me; } }); if (D.w[car + d + x]) { m = { hour: x, seat: null, applied: true, waitlist: true }; r.waitlist.push('Aoi'); } if (m) (my[d] = my[d] || []).push(m); return r; }) }; });
    return { guild: '猪窝', today: D.today, role: DEMO_M ? 'member' : 'admin', days: ds, me: my, cars: [{ no: 1, name: '一車' }, { no: 2, name: '二車' }], car: car, schedule_open: true, signup_admin_only: false, runner_self_signup: true, runner_same_slot: 'ask', me_runner: true, settings: { qq_bot_style: 'neko', qq_bot_title: '', qq_bot_theme: D.theme } };
  }
  function demoCmd(b) {
    var t = b.cmd.slice(1).split(' '), hs = [], date = D0.today; t.slice(1).forEach(function (x) { if (/^\d{4}-/.test(x)) date = x; else if (/^\d+-\d+/.test(x)) x.split(',').forEach(function (r) { r = r.split('-'); for (var i = +r[0]; i < +r[1]; i++) hs.push(pad(i) + ':00'); }); });
    var rows = D0.s[b.car][date] || {}, each = function (f) { hs.forEach(function (x) { if (rows[x]) f(rows[x], x); }); }; if (t[0] === 'r') each(function (r) { r.p1 = { name: 'Aoi', custom: false, bonus: null, mine: true }; });
    if (t[0] === '砍') each(function (r) { if (r.p1.mine) { r.p1 = { name: '' }; r.seats = r.seats.map(function (s) { return { pos: s.pos, name: null }; }); r.waitlist = []; } }); if (t[0] === '外援') demoSign({ car: b.car, date: date, hours: hs, action: 'add', role: 'pusher' }); if (t[0] === 'x') demoSign({ car: b.car, date: date, hours: hs, action: 'cancel' });
    if (t[0] === '登记') { D0.m[0].name = 'Aoi'; t[2].split('/').forEach(function (x) { var k = { h: 'bonus', s: 's6_bonus', d: 'bonus_2' }[x[0]]; if (k) D0.m[0][k] = +x.slice(1); }); return '登记好了'; }
    return { '缺': '示范：打开这一页就能看到还缺谁', '我的班表': '示范：明天 20-22 P3 虾', '时数': '示范：这期推了 12 小时', '排班规则': '示范：倍率高的先上，同倍率先报先上' }[t[0]] || '好了';
  }
  function demoSign(b) {
    var rows = D0.s[b.car][b.date] || {}, o = { ok: true, done: [], skip: [], name: 'Aoi' }; b.hours.forEach(function (x) {
      var r = rows[x], k = b.car + b.date + x, at = -1; if (!r || r.locked) return o.skip.push(x); r.seats.forEach(function (s, i) { if (s.me) at = i; });
      if (b.action === 'cancel') { if (at >= 0) r.seats[at] = { pos: r.seats[at].pos, name: null }; else if (D0.w[k]) delete D0.w[k]; else return o.skip.push(x); return o.done.push(x); }
      if (at >= 0 || D0.w[k]) return o.skip.push(x); var f = -1; r.seats.forEach(function (s, i) { if (f < 0 && !s.name) f = i; }); if (f < 0) D0.w[k] = 1; else r.seats[f] = { pos: r.seats[f].pos, name: 'Aoi', role: b.role === 's6' ? 's6' : 'pusher', bonus: b.role === 's6' ? 3.7 : 3.88, me: 1 }; o.done.push(x);
    }); return o;
  }
  function demoScore(i) { return Math.round(98765432 * Math.pow(.995, i - 1)); }
  function demo(path, b) {
    return new Promise(function (ok, no) { setTimeout(function () {
      var p = path.split('?')[0], m = /[?&]car=(\d+)/.exec(path), car = m ? +m[1] : 1, o, i, now = Date.now(); D0 = D0 || demoMake(); if (b) b = JSON.parse(JSON.stringify(b));
      if (p === '/car/link/car/me') o = { guilds: [{ gid: 'demo', name: '猪窝', role: DEMO_M ? 'member' : 'admin', cars: [{ no: 1 }, { no: 2 }] }] }; else if (p === '/car/link/state') o = demoState(car); else if (p === '/car/link/me') o = { name: 'Aoi', player_id: '1234567890' }; else if (p === '/car/link/members') o = { members: D0.m };
      else if (p === '/car/link/signup') o = demoSign(b); else if (p === '/car/link/cmd') o = { ok: true, text: demoCmd(b) }; else if (p === '/car/api/sheet') { if (DEMO_M) return no({ code: 'forbidden', status: 403 }); o = { sheet_id: 'demo', url: 'https://docs.google.com/spreadsheets/d/demo' }; }
      else if (p === '/car/api/neko') { D0.theme = b.data.color; o = { ok: true, style: { base: { color: b.data.color } } }; } else if (/top100$/.test(p)) { o = { name: '示范活动', aggregate_at: new Date(now + 28 * 36e5).toISOString(), player_top_100_rankings: [] }; for (i = 1; i <= 100; i++) o.player_top_100_rankings.push({ rank: i, score: demoScore(i), name: i === 3 ? 'Aoi' : 'Aoi ' + i, user_id: i === 3 ? '1234567890' : 'demo' + i }); }
      else if (/border$/.test(p)) o = { player_border_rankings: [200, 500, 1000, 5000, 10000].map(function (r, i) { return { rank: r, score: 500000 / (i + 1), name: 'Aoi' }; }) }; else if (/\/user\//.test(p)) { var dt = [], ds = []; for (i = 0; i < 780; i++) { dt.push(120); ds.push(i % 29 === 0 || (i > 480 && i < 540) ? 0 : 69000 + i % 7 * 300); } var mi = /user\/(.*)$/.exec(p)[1], rn = mi === '1234567890' ? 3 : +mi.slice(4) || 3, ss = demoScore(rn); o = { tracked: true, start_at: new Date(now - 90 * 36e5).toISOString(), aggregate_at: new Date(now + 28 * 36e5).toISOString(), fetched_at: Math.round(now / 1000), current: { rankData: { rank: rn, score: ss, userId: mi }, userData: { name: rn === 3 ? 'Aoi' : 'Aoi ' + rn } }, next: null, trace: { t0: Math.round(now / 1000) - 780 * 120, s0: ss - ds.reduce(function (a, c) { return a + c; }, 0), dt: dt, ds: ds } }; }
      else return no({ code: 'not_found', status: 404 }); ok(JSON.parse(JSON.stringify(o)));
    }, 60); });
  }
  function demoAi(x) { return new Promise(function (ok) { setTimeout(function () { var t = guess(x); ok(t ? { theme: t } : { unsure: true }); }, 500); }); }

  /* ================= 開始 ================= */
  function boot() {
    var tab = S.tab; fresh(); S.tab = tab; clear($('app')); $('app').appendChild(T('p', 'load', '加载中…')); loadP = null; again = false;
    loadMe().then(function (ok) { if (ok) return load().then(function () { if (!S.st || S.dead) return; poll(); loadMembers(); hubProbe(); if (S.tab === 'rank') rankTick(); }); });
  }
  function start() {
    if (DEMO) { info = { n: 'Aoi', c: 1 }; token = ''; } fresh(); paint(S.theme);
    if (!DEMO) { if (!token) return gate(MSG.link_missing, '回 QQ 群打 /sch，从那里给你的链接打开', 'pig', true); if (!peek(token)) { SS.set(KEY, ''); return gate(MSG.link_bad, '回 QQ 群打 /sch，用新的链接再打开就好', 'stuck-pig', true); } if (info.e && +info.e * 1000 < Date.now()) { SS.set(KEY, ''); return gate(MSG.link_expired, '回 QQ 群打 /sch，用新的链接再打开就好', 'pigsleep', true); } }
    boot();
  }
  if (root.HelperQQ) { root.HelperQQ.names(function () { return (S.members || []).map(function (m) { return String(m.name || ''); }).concat([S.meName, S.name]); }); fetch('./data/t2s-chars.js').then(function (r) { return r.ok ? r.text() : ''; }).then(function (x) { if (x) root.HelperQQ.table(x); if (S.st) draw(); })['catch'](function () {}); }
  start();
})(typeof window !== 'undefined' ? window : globalThis);
