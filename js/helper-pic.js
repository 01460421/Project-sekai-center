/* 小幫手設定頁的圖片示意：照機器人圖片的版面用網頁畫一份（每格藝術邊框、兩人探頭、相框與簽名），改設定時馬上看到；真圖由機器人畫。
   名字都是編出來的。角色與卡面只用本站既有的圖片來源（/img/gx/sd_*.webp、sekai.best），不另外放檔案。
   人名、時段、字句跟機器人的範例圖同一份（js/helper-sample.js，由機器人的程式產生），真圖載入後內容不會變。
   HelperPic.draw(圖種, 樣式, {asset(id), card(id), names, two: 是不是兩位跑者, guild: 伺服器名稱}) → <div class="pc">，班表與房號 1400 寬、其他 1060 寬，由頁面縮放。 */
(function (root) {
  'use strict';
  var ART = root.HelperArt, M = root.HelperMods, SRC = 'https://storage.sekai.best/sekai-jp-assets';
  var RUN = ['#b4c5f3', '#b3e0f5'], PAL = ['#f8cdbd', '#ddcff0', '#f8e0a4', '#c9e8d0', '#f7ccdb', '#f5d3ac'];   // P1、P2 跑者固定兩種藍；推手自動配色避開藍
  var HUE = { 3: 0, 4: 1, 5: 2, 6: 4 };   // 範例裡每個人固定的顏色

  function hls(h, l, s) {   // 同色相換亮度與飽和度，邊框顏色由格子底色推出
    var x = parseInt(h.slice(1), 16), r = (x >> 16 & 255) / 255, g = (x >> 8 & 255) / 255, b = (x & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, a = 0;
    if (d) a = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    if (d < 0.02) s = 0.06;
    var c = (1 - Math.abs(2 * l - 1)) * s, m = l - c / 2, k = c * (1 - Math.abs(a % 2 - 1)), t = [[c, k, 0], [k, c, 0], [0, c, k], [0, k, c], [k, 0, c], [c, 0, k]][Math.floor(a) % 6];
    return '#' + t.map(function (q) { q = Math.round((q + m) * 255).toString(16); return q.length < 2 ? '0' + q : q; }).join('');
  }
  /* 每格的藝術邊框：依實際寬高畫，不拉伸。kind：petal 花角、lace 蕾絲、double 雙線、none */
  function rim(h, W, H, cell) {
    var k = cell && cell.frame || 'petal', w = cell && +cell.weight || 1, c = hls(h, 0.56, 0.42), p = '', cs = '', i, n, st;
    if (k === 'none') return '';
    if (k === 'double') {
      p = 'M20 6H' + (W - 20) + 'Q' + (W - 6) + ' 6 ' + (W - 6) + ' 20V' + (H - 20) + 'Q' + (W - 6) + ' ' + (H - 6) + ' ' + (W - 20) + ' ' + (H - 6) + 'H20Q6 ' + (H - 6) + ' 6 ' + (H - 20) + 'V20Q6 6 20 6Z';
      cs = '<path d="M21 11H' + (W - 21) + 'Q' + (W - 11) + ' 11 ' + (W - 11) + ' 21V' + (H - 21) + 'Q' + (W - 11) + ' ' + (H - 11) + ' ' + (W - 21) + ' ' + (H - 11) + 'H21Q11 ' + (H - 11) + ' 11 ' + (H - 21) + 'V21Q11 11 21 11Z" stroke-width="' + 0.9 * w + '"/>';
    } else if (k === 'lace') {
      n = Math.round((W - 32) / 11); st = (W - 32) / n; p = 'M16 8'; for (i = 0; i < n; i++) p += 'q' + st / 2 + ' 9 ' + st + ' 0'; p += 'Q' + (W - 8) + ' 8 ' + (W - 8) + ' 16';
      n = Math.round((H - 32) / 11); var sv = (H - 32) / n; for (i = 0; i < n; i++) p += 'q-9 ' + sv / 2 + ' 0 ' + sv; p += 'Q' + (W - 8) + ' ' + (H - 8) + ' ' + (W - 16) + ' ' + (H - 8);
      n = Math.round((W - 32) / 11); for (i = 0; i < n; i++) p += 'q' + -st / 2 + ' -9 ' + -st + ' 0'; p += 'Q8 ' + (H - 8) + ' 8 ' + (H - 16);
      n = Math.round((H - 32) / 11); for (i = 0; i < n; i++) p += 'q9 ' + -sv / 2 + ' 0 ' + -sv; p += 'Q8 8 16 8Z';
    } else {
      p = 'M22 7H' + (W - 22) + 'Q' + (W - 20) + ' 19 ' + (W - 7) + ' 21V' + (H - 21) + 'Q' + (W - 20) + ' ' + (H - 19) + ' ' + (W - 22) + ' ' + (H - 7) + 'H22Q20 ' + (H - 19) + ' 7 ' + (H - 21) + 'V21Q20 19 22 7Z';
      [[6, 6, 1, 1], [W - 6, 6, -1, 1], [6, H - 6, 1, -1], [W - 6, H - 6, -1, -1]].forEach(function (q) { cs += '<g transform="translate(' + q[0] + ' ' + q[1] + ') scale(' + q[2] + ' ' + q[3] + ')"><path d="M0 11Q1 1 11 0"/><circle cx="3.4" cy="3.4" r="2.1" fill="' + c + '" stroke="none"/></g>'; });
    }
    return '<svg class="pc-rim" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><path d="' + p + '" fill="none" stroke="#fff" stroke-width="1.6" transform="translate(0 1.3)" opacity=".85"/><g fill="none" stroke="' + c + '" stroke-width="' + 1.35 * w + '" stroke-linecap="round" opacity=".78"><path d="' + p + '"/>' + cs + '</g></svg>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function draw(kind, s, o) {
    var cell = s.cell || {}, dep = cell.depth == null ? 1 : +cell.depth, rad = s.radius, hot = M.contrast(s.accent, '#fffaf2') >= 4.5 ? s.accent : '#b8452f', RC = s.runner_colors || RUN;
    var SM = root.HelperSample, N = o.two === false ? 1 : 2, X = (N === 2 ? SM.two : SM.one)[kind] || {}, slim = kind !== 'schedule' && kind !== 'room';
    function url(id) { return id ? o.asset(id) : ''; }
    function img(u, cls, st) { return u ? '<img class="' + (cls || '') + '" style="' + (st || '') + '" src="' + esc(u) + '" alt="">' : ''; }
    function tile(h, W, H, big, small, st) {
      var e = hls(h, 0.66, 0.5), sh = dep ? 'box-shadow:inset 0 2px 1px rgba(255,255,255,.94),inset 0 -3px 3px rgba(255,255,255,.35),0 0 0 1px ' + e + ',0 ' + 4 * dep + 'px 0 ' + e + ',0 ' + 9 * dep + 'px 12px rgba(122,90,58,.22)' : 'box-shadow:0 0 0 1px ' + e;
      return '<div class="pc-c" style="height:' + H + 'px;border-radius:' + rad + 'px;background:linear-gradient(172deg,rgba(255,255,255,' + 0.65 * Math.min(1, dep) + '),rgba(255,255,255,0) 46%),' + h + ';' + sh + ';' + (st || '') + '">' + rim(h, W, H, cell) + '<b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</div>';
    }
    function tag(t) { return t === '跑' ? '<i class="ru">跑</i>' : t ? '<i>' + t + '</i>' : ''; }
    function empty(H, big, small) { var u = url(s.empty); return '<div class="pc-c no" style="height:' + H + 'px;border-radius:' + rad + 'px;border-color:' + hot + ';color:' + hot + '">' + (big ? '<b style="color:' + hot + '">' + big + '</b><small>' + small + '</small>' : (u ? img(u, 'em') : '<span class="fl">' + ART.pink + '</span>') + esc(s.empty_text || '徵貓中')) + '</div>'; }
    function hue(q, i) { return q.role === 'runner' ? RC[i > 0 ? 1 : 0] : PAL[HUE[q.uid] || 0]; }
    function dt(q) { return esc(q.date) + (q.weekday ? '（' + esc(q.weekday) + '）' : ''); }
    function sp(t) { return String(t).replace(/(\d\d):00–(\d\d):00/, '$1-$2'); }
    function hrs(t) { var m = /(\d+):00–(\d+)/.exec(t); return m ? (+m[2] - +m[1] + 24) % 24 || 24 : 0; }
    function who(q, i, W, H, st) { return tile(hue(q, i), W, H, esc(q.name), tag({ runner: '跑', s6: 'S6' }[q.role]) + (+q.bonus).toFixed(2), st); }
    function chara(c, side, st) { return '<div class="pc-ch" style="' + side + (slim ? ':104px;' : ':176px;') + (st || '') + '"><img src="./img/gx/sd_' + (+c || 26) + '.webp" alt=""></div>'; }
    function put(svg, side, x, v, y, w, r) { if (slim) { x *= 0.7; y *= 0.7; w *= 0.7; } return '<div class="pc-d" style="' + side + ':' + x + 'px;' + v + ':' + y + 'px;width:' + w + 'px;transform:rotate(' + (r || 0) + 'deg)">' + svg + '</div>'; }
    function corner(sd) { var m = sd === 'left' ? 1 : -1; return put(ART.leaf, sd, 118, 'top', 20, 96, 12 * m) + put(ART.leaf, sd, 22, 'top', 120, 88, 75 * m) + put(ART.pink, sd, 14, 'top', 12, 122, 8) + put(ART.blue, sd, 104, 'top', 70, 70, 20) + put(ART.white, sd, 66, 'top', 118, 52) + put(ART.blue, sd, 190, 'top', 14, 50, 30); }

    var D = s.deco, any = D !== 'none', duo = D === 'duo', ch = s.chara && s.chara.length ? s.chara : [26, 12], L = D === 'cake' ? ART.cake : D === 'flower' ? ART.pink : ART.pudding, Rt = D === 'pudding' ? ART.pudding : D === 'flower' ? ART.blue : ART.cake, sm = D === 'flower' ? 0.7 : 1;
    var HEAD = '', sb = '', note = SM.notes[kind] || '';
    if (kind === 'schedule') { HEAD = (o.guild || X.guild) + '班表'; sb = dt(X) + '　20:00–04:00　<b style="color:' + hot + '">缺 ' + X.miss + ' 格</b>'; note += '　・　更新 ' + X.updated; }
    else if (kind === 'signup') sb = dt(X.days[0]) + '～' + dt(X.days[X.days.length - 1]);
    else if (kind === 'mine') sb = '排上 ' + (X.rows.length - X.waits) + ' 段　<b style="color:' + hot + '">候補 ' + X.waits + ' 段</b>';
    else if (kind === 'shortage') { HEAD = s.empty_text || '徵貓中'; sb = dt(X) + '　還有 ' + X.rows.length + ' 個時段缺人'; }
    else if (kind === 'hours') sb = esc(X.range);
    else if (kind !== 'room') sb = dt(X) + '　' + esc(X.span) + (X.car_type ? '　' + esc(X.car_type) : '');
    HEAD = esc(s.title || HEAD || SM.titles[kind]);
    var im = s.bg.type === 'image', bu = im && url(s.bg.asset), cs = s.bg.colors || ['#fffaf0'], ink = im ? { ink: '#70493f', ok: false } : M.inkOn(cs), veil = ink.ok ? 'color:' + ink.ink : 'color:#70493f;background:rgba(255,250,242,.94)', paint = s.bg.type === 'color' || cs.length < 2 ? cs[0] : 'linear-gradient(' + (s.bg.angle || 180) + 'deg,' + cs.join(',') + ')';
    var bg = '<div class="pc-bg" style="background:' + paint + '"></div>' + (bu ? '<div class="pc-bg im" style="background-image:url(\'' + esc(bu).replace(/'/g, '%27') + '\');filter:blur(' + (s.bg.blur || 0) * 1.4 + 'px);opacity:' + (1 - (s.bg.dim || 0)) + '"></div>' : any ? '<div class="pc-bg dots"></div>' : '');
    var stick = (s.deco_items || []).map(function (id, i) { return img(url(id), 'pc-st', ['left:250px;bottom:20px', 'right:250px;bottom:20px', 'left:420px;top:16px', 'right:420px;top:16px'][i]); }).join('');

    if (kind === 'room') return node('<div class="pc-room">' + bg + (any ? put(ART.pink, 'left', 60, 'top', 80, 62, 20) + put(ART.white, 'left', 168, 'top', 60, 56) + put(ART.pink, 'right', 210, 'top', 190, 58, -10) + put(ART.blue, 'right', 110, 'top', 90, 50) : '') +
      '<h1 style="' + veil + '">' + esc(s.title || s.anim && s.anim.ask_text || SM.room.ask_text) + '</h1><div class="pc-num"><b>5</b><b>4</b><b>3</b><b>2</b><b>1</b></div><p style="' + veil + '">現在是 12345</p>' + (duo ? '<div class="pc-big l"><img src="./img/gx/sd_' + (s.anim && s.anim.chara[0] || ch[0]) + '.webp" alt=""></div><div class="pc-big r"><img src="./img/gx/sd_' + (s.anim && (s.anim.chara[1] || s.anim.chara[0]) || ch[1]) + '.webp" alt=""></div>' : '') +
      '<div class="pc-hill"></div>' + (any ? put(L, 'left', 520, 'bottom', 42, 170) + put(Rt, 'right', 512, 'bottom', 42, 180) : '') + stick + '</div>');

    var b = '';
    if (kind === 'schedule') {
      b = '<table><colgroup><col class="a"><col class="b"><col><col><col><col><col></colgroup><tr><th>時段</th><th>車種</th><th>P1 <q>跑者</q></th><th>P2' + (N === 2 ? ' <q>跑者</q>' : '') + '</th><th>P3</th><th>P4</th><th>P5</th></tr>';
      X.rows.forEach(function (r, i) {
        if (r.next && !(X.rows[i - 1] || {}).next) b += '<tr><td colspan="7" class="nx"><span>隔天 ' + esc(r.next) + '</span></td></tr>';
        b += '<tr><td class="t">' + esc(r.span) + '</td><td class="k">' + esc(r.car_type) + '</td>' + r.cells.map(function (q, j) { return '<td>' + (q ? who(q, j, 182, 104) : empty(102)) + '</td>'; }).join('') + '</tr>';
      });
      b += '</table>';
    } else if (kind === 'callout') {
      b = '<div class="pc-rm"><span>房號</span><b>' + esc(X.room) + '</b><em style="color:' + hot + '">20:00 開始</em></div><div class="pc-g5">' + X.cells.map(function (q, j) { return '<div class="pc-s"><u>P' + (j + 1) + (q.role === 'runner' ? ' 跑者' : '') + '</u>' + who(q, j, 176, 136, 'font-size:48px') + (q.state === 'here' ? '<span class="ok"><svg viewBox="0 0 30 30"><circle cx="15" cy="15" r="14" fill="#fff"/><path d="M8.5 15.5l4.500 4.500 8.500-9.500" fill="none" stroke="#5a9a68" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/></svg>到了</span>' : q.state === 'late' ? '<span class="lt">晚 ' + q.late + ' 分</span>' : '<span class="wt" style="border-color:' + hot + ';color:' + hot + '">等你喔</span>') + '</div>'; }).join('') + '</div>';
    } else if (kind === 'thanks') b = '<div class="pc-g5" style="padding:4px 0">' + X.names.map(function (q, j) { return '<div class="pc-s"><u>P' + (j + 1) + (q.role === 'runner' ? ' 跑者' : '') + '</u>' + tile(hue(q, j), 176, 126, esc(q.name), '', 'font-size:48px') + '<span class="hr2">' + (q.role === 'runner' ? '開車' : '推了') + ' ' + X.hours + ' 小時</span></div>'; }).join('') + '</div>';
    else if (kind === 'signup' || kind === 'mine') {
      var c4 = PAL[HUE[X.uid]], sum = 0, day = function (q, x) { return '<div class="pc-dy"><div class="dl"><b>' + esc(q.date) + '</b><span>週' + esc(q.weekday) + '</span></div>' + x + '</div>'; }, wa = function (t, m) { return '<div class="pc-c wa" style="border-radius:' + rad + 'px"><b>' + t + '</b><small>' + m + '</small></div>'; };
      if (kind === 'signup') b = X.days.map(function (q) { return day(q, '<div class="hr">' + q.items.map(function (x) { if (x.wait) return wa(sp(x.span), '候補第 ' + x.wait + ' 位'); sum += hrs(x.span); return tile(c4, 352, 122, sp(x.span), esc(x.seat), 'font-size:44px'); }).join('') + '</div>'); }).join('');
      else b = X.rows.map(function (r) { var w = r.state === 'wait', m = esc(r.seat) + '・' + esc(r.car_type); return day(r, '<div style="flex:1">' + (w ? wa(sp(r.span), m) : tile(c4, 558, 112, sp(r.span), m, 'font-size:44px')) + '</div><div class="hh"' + (w ? ' style="font-size:32px;color:#7d6862"' : '') + '>' + (w ? '還沒排上' : hrs(r.span) + ' 小時') + '</div>'); }).join('');
      b = '<div class="pc-me"><b>' + esc(X.name) + '</b><span>推手</span><span>倍率 ' + X.bonus.toFixed(2) + '</span>' + (kind === 'signup' ? '<em class="g">排上 ' + sum + ' 小時</em>' : '<em>接下來 ' + X.hours + ' 小時</em>') + '</div>' + b;
    } else if (kind === 'shortage') b = '<div class="pc-g3">' + X.rows.map(function (r) { return '<div>' + empty(150, sp(r.span), esc(r.car_type)) + '<strong>缺 ' + r.need + ' 位</strong><span>倍率 ' + r.min_bonus.toFixed(2) + ' 以上</span></div>'; }).join('') + '</div>';
    else b = [['開車', X.run, X.run_total], ['推車', X.push, X.push_total]].map(function (z) { return '<div class="pc-hs"><b>' + z[0] + '</b><i></i><em style="color:' + hot + '">共 ' + z[2] + ' 小時</em></div>' + z[1].map(function (q, j) { var c = hue(q, j); return '<div class="pc-h"><u>' + (any && j < 3 ? [ART.pudding, ART.cake, ART.pink][j] : j + 1) + '</u><div style="width:260px">' + tile(c, 260, 92, esc(q.name), q.role === 'runner' ? tag('跑') : '', 'font-size:42px') + '</div><div class="ln"><i style="width:' + q.hours / z[1][0].hours * 100 + '%;background:' + hls(c, 0.76, 0.6) + '"></i></div><span>' + q.hours + ' 小時' + (q.s6 ? '<small>S6 ' + q.s6 + '</small>' : '') + '</span></div>'; }).join(''); }).join('');

    var fr = '', sch = kind === 'schedule';
    if (sch && s.frames && s.frames.on) fr = '<div class="pc-fr">' + ['left', 'right'].map(function (q) {
      var f = s.frames[q], c = o.card(f.card), u = f.asset ? url(f.asset) : cardUrl(c, f.after), sg = f.sign === 'text' ? '<p>' + esc(f.text) + '</p>' : f.sign === 'asset' ? img(url(f.sign_asset), 'sg') : f.sign === 'none' ? '' : f.chara === 26 ? '<div class="sg k">' + ART.ksign + '</div>' : f.chara === 12 ? '<div class="sg t"><img src="' + SRC + '/custom_profile/collection/collab001/collab_es_div_toya_sign.png" alt=""></div>' : '<p>' + esc(o.names[f.chara - 1]) + '</p>';
      return '<div class="pc-ph ' + q + '"><div class="im" style="' + (u ? 'background-image:url(\'' + esc(u).replace(/'/g, '%27') + '\');background-position:' + f.x + '% ' + f.y + '%' : '') + '">' + (u ? '' : ART[q === 'left' ? 'pink' : 'blue']) + '</div>' + sg + '</div>';
    }).join('') + (any ? put(ART.pink, 'left', 92, 'top', -12, 84, -8) + put(ART.white, 'left', 60, 'top', 58, 44) + put(ART.blue, 'right', 92, 'top', -12, 84, 8) + put(ART.white, 'right', 60, 'top', 58, 44) + put(ART.blue, 'left', 668, 'bottom', -10, 64, 10) : '') + '</div>';
    var low = sch && fr ? 28 : slim ? 34 : 40;
    return node('<div class="pc-in' + (fr ? ' tall' : '') + '">' + bg + (any ? corner('left') + corner('right') : '') + '<div class="pc-hd">' + img(url(s.logo), 'lg') + '<div style="' + veil + '"><h1>' + HEAD + '</h1><p style="' + (ink.ok && ink.ink === '#70493f' ? '' : 'color:inherit') + '">' + sb + '</p></div></div>' +
      (duo ? chara(ch[0], 'left') + chara(ch[1] || ch[0], 'right') : '') + '<div class="pc-im" style="border-radius:' + (rad * 1.5 + 9) + 'px">' + '<div class="ds" style="border-radius:' + rad * 1.5 + 'px"></div>' + img(url(s.banner), 'bn') + b + '</div>' + fr + img(url(s.footer), 'fo') +
      (any ? put(L, 'left', low, 'bottom', fr ? 50 : 18, 176 * sm, -5) + put(Rt, 'right', low, 'bottom', fr ? 50 : 18, 184 * sm, 5) + (fr ? '' : put(ART.pink, 'left', 226, 'bottom', 24, 54, 10) + put(ART.blue, 'right', 236, 'bottom', 24, 54, 10)) : '') + stick + '<div class="pc-ft"><span style="' + (ink.ok ? '' : veil) + '">' + note + '</span></div></div>', slim);
  }
  function node(h, slim) { var d = document.createElement('div'); d.className = slim ? 'pc n' : 'pc'; d.innerHTML = h; return d; }   // 使用者填的字都先經過 esc
  function cardUrl(c, after) { if (!c) return ''; var n = c.abn || c.res; return n ? SRC + '/character/member_small/' + n + '/card_' + (after && c.both !== false ? 'after_training' : 'normal') + '.webp' : c.thumb || ''; }
  root.HelperPic = { draw: draw, width: function (n) { return / n$/.test(n.className) ? 1060 : 1400; }, cardUrl: cardUrl, rim: rim, edge: hls, PAL: PAL, RUN: RUN };
})(typeof window !== 'undefined' ? window : globalThis);
