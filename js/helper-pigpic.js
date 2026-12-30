/* 小幫手設定頁的圖片示意，豬圈版：照機器人的樣張（圓角、漸層、小豬、白卡）用網頁畫一份，改設定時馬上看到；真圖由機器人畫。
   名字一律 Aoi 3.88 40 萬。原本的與 QQ 群的示意在 js/helper-pic.js，這裡不會用到。HelperPic.draw 收到 o.pig 才轉過來。
   draw(圖種, 樣式, {asset(id), card(id), two, guild}) → <div class="pc pp">，班表 1500 寬、其他 1272 寬，由頁面縮放。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  /* 圖種：標題、最下面的字、下面兩隻大豬 */
  var K = {
    schedule: ['班表', '左邊是倍率，右邊是綜合力　・　更新 19:48', 'pig-souffle', 'pigsleep'], signup: ['報上囉', '臨時不能來，打 x 加時段就能取消', 'pig-bun', 'chef-pig'], shortage: ['徵豬中', '有空的話，打 h02-03 1/1 就能報噗', 'repeater-pig', 'teammate-pig'],
    mine: ['我的班', '臨時不能來，打 x20-24 12/31 就能取消', 'homebody-pig', 'study-pig'], room: ['換房嗎', '按下面的按鈕決定噗', 'prison-break-pig', 'taxi-pig'], callout: ['準備上車囉', '臨時不能來，先跟管理員說一聲', 'coder-pig', 'early-class-pig'],
    thanks: ['辛苦啦，下班囉', '喝口水、早點休息噗', 'big-lazy-pig', 'clean-pig'], hours: ['時數排行', '開車和推車分開算', 'clean-pig', 'muscle-pig'], rank: ['活動排名', '看其他名次，打 /排名', 'muscle-pig', 'piggy-bank'], myrank: ['我的排名', '更新 12/29 21:15', 'repeater-pig', 'upper-class-pig'],
    detail: ['排名詳細', '更新 21:15', 'muscle-pig', 'piggy-bank'], border: ['榜線', '看某一檔的走勢，打 /走勢　・　更新 21:15', 'world-ruler-pig', 'piggy-bank'], trend: ['T100 走勢', '灰虛線是照最近速度推算，僅供參考', 'muscle-pig', 'computer-pig'], help: ['怎麼用', '忘記了就打 /豬圈 說明', 'chef-pig', 'study-pig']
  };
  var CANDY = [['#c7dbfe', '#aeb6f5'], ['#e6dbfd', '#e1c5f6'], ['#fcecdc', '#f6efbe'], ['#e1f3e3', '#c7edd8'], ['#f4d8e4', '#f7c0ca'], ['#c4e4fb', '#aacdf6']], PLAIN = '#f5f1ec';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function gr(a, d) { return 'linear-gradient(' + (d || 100) + 'deg,' + a.join(',') + ')'; }

  function draw(kind, s, o) {
    var Q = root.HelperQQ, ART = root.HelperArt, k = K[kind] || K.schedule, sch = kind === 'schedule', th = Q.theme(s.color), candy = !th || JSON.stringify(th) === JSON.stringify(Q.theme('candy')), hot = '#b0402f', W = sch ? 1500 : 1272; th = th || Q.theme('candy');
    var acc = candy ? '#8453b0' : Q.cells(th).accent, lt = function (h, l) { h = (h % 360 + 360) % 360; return Q.hls(h, l, h > 60 && h < 160 ? 0.55 : 0.82); };
    /* 五格的顏色：第一格是跑者，兩位跑者時第二格用同色系 */
    var CC = candy ? CANDY : [0, 1, 2, 3, 4, 5].map(function (i) { var h = i < 4 ? th.hues[i] : th.hues[0] + (i < 5 ? 30 : 14); return [lt(h - 6, 0.93), lt(h + 9, 0.86)]; });
    var seat = o.two ? [0, 5, 2, 3, 4] : [0, 1, 2, 3, 4], cc = function (j) { return gr(CC[seat[j]]); }, soft = function (j) { return gr([CC[j][0], '#ffffff'], 90); }, soft2 = function (j) { return gr(CC[j]); };
    var rad = s.radius == null ? 22 : +s.radius, url = function (id) { return id ? o.asset(id) : ''; };

    /* 裝飾：小豬照順序輪、不重複；hog 0 沒有、1 少、2 剛好、3 很多 */
    var set = (s.deco === 'custom' ? s.deco_set || [] : s.deco === 'none' ? [] : s.deco === 'pudding' || s.deco === 'cake' ? [s.deco] : ['pig']).filter(function (d) { return d !== 'cat' && d !== 'flower'; }), amt = +s.deco_amt || 2;
    var hog = set.indexOf('pig') >= 0 ? +s.pig_amt || 3 : 0, etc = set.filter(function (d) { return d !== 'pig'; }), pool = s.pigs && s.pigs.length ? s.pigs : Q.PIGS.slice(0, 31).map(function (x) { return x[0]; }).filter(function (x) { return x !== 'pig-cat'; }), pn = kind.length * 3 % pool.length;
    function pig(id) { return '<img src="' + Q.pig(id || pool[pn++ % pool.length]) + '" alt="">'; }
    function art(i) { var d = etc[i % etc.length]; return d === 'cake' ? ART.cakeOf(s.sweet && s.sweet.cake) : ART[d] || ''; }
    function at(x, side, w, pos, y, r) { return x ? '<div class="pp-d" style="' + side + ':' + pos + 'px;' + y + ';width:' + w + 'px;transform:rotate(' + (r || 0) + 'deg)">' + x + '</div>' : ''; }
    function row(n) { var x = ''; while (n--) x += pig(); return x; }

    function cell(j, big, small, st) { return '<div class="pp-c" style="background:' + cc(j) + ';border-radius:' + Math.round(rad * 1.5) + 'px;' + (st || '') + '"><b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</div>'; }
    function tag(r) { return r === 'runner' ? '<i style="background:' + acc + ';color:#fff">跑</i>' : r === 's6' ? '<i>S6</i>' : ''; }
    function lack(big, small) { return '<div class="pp-c no" style="border-radius:' + Math.round(rad * 1.5) + 'px"><b>' + big + '</b>' + (small ? '<small>' + small + '</small>' : '') + '</div>'; }
    function empty() { var u = url(s.empty); return lack((u ? '<img src="' + esc(u) + '" alt="">' : hog > 1 ? pig() : etc.length && !hog ? '<u>' + art(0) + '</u>' : '') + esc(s.empty_text || '徵豬中')); }
    function roles() { return o.two ? ['runner', 'runner', 's6', '', ''] : ['runner', 's6', '', '', '']; }
    function heads(t) { return '<div class="pp-r pp-th">' + t + roles().map(function (r, i) { return '<span class="pp-x">P' + (i + 1) + (r === 'runner' ? ' <q>跑者</q>' : '') + '</span>'; }).join('') + '</div>'; }
    function dot(j, a, b) { return '<div class="pp-h"><i style="background:' + CC[j][1] + '"></i><b>' + a + '</b><span>' + (b || '') + '</span></div>'; }
    function bar(j, x, st) { return '<div class="pp-l" style="background:' + (typeof j === 'string' ? j : soft(j)) + ';' + (st || '') + '">' + x + '</div>'; }
    function sts(j, L) { return '<div class="pp-s" style="background:' + soft2(j) + '">' + L.map(function (x) { return '<div><b>' + x[0] + '</b><small>' + x[1] + '</small></div>'; }).join('') + '</div>'; }

    var sub = '', b = '', B = {
      schedule: function () {
        sub = '12/31（四）　20:00–04:00　<em>缺 2 格</em>';
        return heads('<span class="pp-t">時段</span>') + ['20-21', '21-22', '22-23', '23-24', '', '00-01', '01-02', '02-03', '03-04'].map(function (h, i) {
          if (!h) return '<div class="pp-nx"><hr>' + (hog > 2 ? pig() : '') + '<span>隔天 1/1（五）</span>' + (hog > 2 ? pig() : '') + '<hr></div>';
          return '<div class="pp-r"><span class="pp-t">' + h + '<small>' + (i < 4 ? '蝦' : '龍') + '</small></span>' + roles().map(function (r, j) { return '<div class="pp-x">' + (i > 6 && j === 4 ? empty() : cell(j, tag(r) + 'Aoi', '3.88 40萬')) + '</div>'; }).join('') + '</div>';
        }).join('');
      },
      callout: function () {
        sub = '12/31（四）　20:00–21:00　蝦';
        return '<div class="pp-rm">房號 ' + num('54321', 96) + ' <em>20:00 開始</em></div>' + heads('') + '<div class="pp-r">' + roles().map(function (r, j) { return '<div class="pp-x">' + cell(j, tag(r) + 'Aoi', '3.88 40萬', 'height:152px') + '<span class="pp-g ' + ['g', 'g', 'g', 'y', 'n'][j] + '">' + ['到了', '到了', '到了', '晚 5 分', '還沒到'][j] + '</span></div>'; }).join('') + '</div>';
      },
      room: function () { sub = 'Aoi　20:03'; return '<div class="pp-no">' + num('54321', 178) + '</div><p class="pp-p">現在是 12345</p>'; },
      signup: function () { sub = '12/31（四）～1/1（五）'; return me('排上 3 小時', 'g') + day('12/31', '四', slot('22-23', 'P3') + slot('23-24', 'P3')) + day('1/1', '五', slot('00-01', 'P3') + slot('01-02', '候補第 1 位', 1)); },
      mine: function () { sub = '排上 2 段　<em>候補 1 段</em>'; return me('接下來 6 小時', 'v') + day('12/31', '四', slot('20-24', 'P3・蝦') + '<span class="pp-e">4 小時</span>') + day('1/1', '五', slot('00-02', 'P3・龍') + '<span class="pp-e">2 小時</span>') + day('1/2', '六', slot('21-24', '候補第 1 位・蝦', 1) + '<span class="pp-e">還沒排上</span>'); },
      shortage: function () { sub = '1/1（五）　還有 3 個時段缺人'; return '<div class="pp-r">' + [['02-03', 1], ['03-04', 1], ['04-05', 2]].map(function (x) { return '<div class="pp-x pp-k">' + lack(x[0], '蝦') + '<b>缺 ' + x[1] + ' 位</b><span>倍率 3.20 以上</span></div>'; }).join('') + '</div>'; },
      thanks: function () { sub = '12/31（四）　20:00–24:00'; return heads('') + '<div class="pp-r">' + roles().map(function (r, j) { return '<div class="pp-x">' + cell(j, tag(r) + 'Aoi', '', 'height:132px') + '<span class="pp-g">' + (r === 'runner' ? '開車' : '推了') + ' 4 小時</span></div>'; }).join('') + '</div>'; },
      hours: function () { sub = '12/25–12/31'; return [[0, '開車', 36, [36]], [1, '推車', 71, [28, 24, 19]]].map(function (g) { return dot(g[0] ? 4 : 0, g[1], '共 ' + g[2] + ' 小時') + g[3].map(function (n, i) { return bar(0, no(i + 1) + '<b class="f">Aoi</b><s><u style="width:' + n / 36 * 100 + '%;background:' + soft2(g[0] ? i + 2 : 0) + '"></u></s><b>' + n + ' 小時</b>'); }).join(''); }).join(''); },
      rank: function () { sub = '第 190 期　<em>已結束</em>'; return cols(['名次', '玩家', '分數', '時速']) + ['241,421,005 1,206', '222,421,005 1,120', '203,421,005 1,034', '184,421,005 948.0', '165,421,005 862.0', '146,421,005 776.0', '127,421,005 690.0', '108,421,005 604.0', '89,421,005 518.0', '70,421,005 432.0'].map(function (x, i) { x = x.split(' '); return bar(['linear-gradient(90deg,#fbe3a0,#fff3d3)', 'linear-gradient(90deg,#dfe3f3,#f1f1fb)', 'linear-gradient(90deg,#fbd9c2,#fdeee2)'][i] || 0, no(i + 1) + '<b class="f">Aoi</b><b>' + x[0] + '</b><small>' + x[1] + '萬</small>'); }).join(''); },
      myrank: function () { sub = 'T50　<em>離上一名還差 930,452</em>'; return cols(['名次', '玩家', '分數', '時速']) + [['49', '16,234,484', '412.0'], ['50', '15,304,032', '405.0'], ['51', '14,373,580', '398.0']].map(function (x, i) { return bar(i === 1 ? gr(th.hero, 90) : 0, no(x[0], 1) + '<b class="f">Aoi</b><b>' + x[1] + '</b><small>' + x[2] + '萬</small>'); }).join(''); },
      border: function () { sub = '第 190 期'; return cols(['檔位', '', '分數', '每小時', '近 24 小時']) + [['T100', '8,356,000', '+11.0萬', '+142萬'], ['T200', '5,075,500', '+4.1萬', '+62萬'], ['T500', '3,860,000', '+3.6萬', '+50萬'], ['T1000', '3,108,800', '+2.0萬', '+39萬'], ['T5000', '1,654,800', '+1.3萬', '+22萬'], ['T10000', '1,019,000', '+9,800', '—']].map(function (x, i) { return bar(i < 3 ? 0 : i < 4 ? 1 : 2, no(x[0], 1) + '<b class="f r">' + x[1] + '</b><small>' + x[2] + '</small><small class="w">' + x[3] + '</small>'); }).join(''); },
      trend: function () {
        sub = '第 190 期　<em>剩 1 天</em>'; var c = acc, x = function (i) { return 150 + i * 160; };
        return sts(0, [['8,262,304', '現在'], ['+2.6 萬', '每小時'], ['937.6 萬', '預估結算']]) + '<svg class="pp-v" viewBox="0 0 1130 610" width="1130" height="610">' + [['0', 560], ['500萬', 380], ['1,000萬', 200], ['1,500萬', 20]].map(function (g) { return '<path d="M150 ' + g[1] + 'H1120" stroke="#ebe5ea" stroke-width="2"/><text x="132" y="' + (g[1] + 12) + '" text-anchor="end">' + g[0] + '</text>'; }).join('') + ['12/31', '1/2', '1/4', '1/6'].map(function (g, i) { return '<text x="' + (x(i * 1.55) + 10) + '" y="602" text-anchor="middle">' + g + '</text>'; }).join('') +
          '<path d="M150 560L960 262V560Z" fill="' + CC[3][0] + '"/><path d="M150 560L960 262" fill="none" stroke="' + c + '" stroke-width="7" stroke-linecap="round"/><path d="M960 262L1110 206" stroke="#9a8f95" stroke-width="5" stroke-dasharray="12 12"/><circle cx="960" cy="262" r="13" fill="' + c + '"/></svg>' + (hog ? '<div class="pp-on">' + pig() + '</div>' : '') +
          dot(2, '每天漲多少') + sts(2, [['+117萬', '1/1'], ['+115萬', '1/2'], ['+113萬', '1/3'], ['+112萬', '1/4'], ['+112萬', '1/5'], ['+111萬', '1/6']]);
      },
      detail: function () {
        sub = '第 190 期　<em>剩 1 天 4 小時</em>';
        return bar(gr(th.hero, 90), no('T50', 1) + '<b class="f">Aoi</b><b class="big">15,304,032<small>活動分數</small></b>', 'height:190px;border-radius:44px') + dot(0, '時速', '車開得很穩') + sts(0, [['151.2 萬', '瞬時'], ['148.6 萬', '1 小時'], ['139.1 萬', '3 小時'], ['90.2 萬', '24 小時']]) + dot(1, '周回', '平均每小時 20 場') + sts(1, [['22 場', '近 1 小時'], ['61 場', '近 3 小時'], ['388 場', '近 24 小時']]) + dot(2, '場分', '1 分鐘前打完') + sts(2, [['67,540', '上一場'], ['67,545', '場均'], ['71,330', '最高']]) +
          dot(4, '近 12 小時周回') + '<div class="pp-b">' + [18, 21, 20, 0, 0, 0, 12, 21, 22, 19, 20, 22].map(function (n, i) { return '<div><small>' + (n || '休') + '</small><s><u style="height:' + n / 22 * 100 + '%;background:' + gr(i > 10 ? [th.hero[0], th.hero[2]] : [th.hero[0], th.hero[1]], 0) + '"></u></s><small>' + ('0' + (9 + i)).slice(-2) + '</small></div>'; }).join('') + '</div>' + dot(3, '前後名次', '預估終分 4,056萬') + bar(3, '<b>T49</b><b class="f">　還差 930,452</b><small>每小時快 12.6萬，約 7 小時追上</small>') + bar(3, '<b>T51</b><b class="f">　領先 930,452</b><small>每小時少 5.8萬</small>');
      },
      help: function () {
        sub = '直接打字就可以　<em>也可以按按鈕</em>'; var L = [['報班', 'h20-24 報班', 's20-24 用&nbsp;S6&nbsp;報班', 'x20-24 取消', 'h20-24&nbsp;明天 報別天'], ['看班', 'sch 今天的班表', 'sch&nbsp;明天 明天的班表', 'sch&nbsp;my 只看自己', '/缺人 哪裡缺人'], ['開車', '%名字&nbsp;h3.88 登記倍率', '報跑20-24 跑者開班', '5&nbsp;位數房號 換房號', '000 關房'], ['排名', '/我的排名 看自己', '/排名 活動排名', '/榜線 各檔分數', '/走勢 分數走勢']], C = [0, 1, 2, 3];
        return bar(gr(th.hero, 90), no('h20-24', 1) + '<b class="f">在頻道直接打就可以，不用 @ 我</b>', 'height:148px;border-radius:44px') + '<div class="pp-q">' + L.map(function (g, i) { return '<div style="background:' + soft2(C[i]) + '">' + dot(C[i], g[0]) + g.slice(1).map(function (x) { x = x.split(' '); return '<p><b>' + x[0] + '</b><small>' + x[1] + '</small></p>'; }).join('') + '</div>'; }).join('') + '</div>';
      }
    };
    function num(n, z) { return '<span class="pp-n" style="background:' + gr(th.hero, 90) + '"><b style="font-size:' + z + 'px;color:' + acc + '">' + n + '</b></span>'; }
    function no(n, on) { return '<i class="pp-i" style="' + (on || +n > 3 ? 'color:' + acc : 'background:' + ['', '#f3cf78', '#d3d9ea', '#edb893'][n]) + '">' + n + '</i>'; }
    function cols(L) { return '<div class="pp-l pp-w">' + L.map(function (x, i) { return '<small class="' + (i === 1 ? 'f' : i > 3 ? 'w' : '') + (i ? '' : ' a') + '">' + x + '</small>'; }).join('') + '</div>'; }
    function me(t, c) { return '<div class="pp-m"><b>Aoi</b>推手　倍率 3.88・綜合力 40萬 <span class="pp-g ' + c + '">' + t + '</span></div>'; }
    function day(d, w, x) { return '<div class="pp-r pp-y"><span class="pp-t">' + d + '<small>週' + w + '</small></span>' + x + '</div>'; }
    function slot(a, c, w) { return '<div class="pp-x"><div class="pp-c' + (w ? ' wa' : '') + '" style="border-radius:' + Math.round(rad * 1.5) + 'px;' + (w ? '' : 'background:' + soft2(2)) + '"><b>' + a + '</b><small>' + c + '</small></div></div>'; }
    b = (B[kind] || B.schedule)();

    var g = o.guild || '', t = s.title || (sch ? g + '班表' : (g ? g + '・' : '') + (kind === 'shortage' && s.empty_text || kind === 'room' && s.anim && s.anim.ask_text || k[0])), hs = 96;
    if (t.length > 18) t = sch && /班表$/.test(t) ? t.slice(0, 15) + '…班表' : t.slice(0, 17) + '…'; hs = Math.min(96, Math.round((s.chara && s.chara.length ? sch ? 800 : 620 : 840) / t.replace(/[\x20-\x7e]{2}/g, '一').length));   // 名字太長：先縮小再截短，「班表」一定留著
    var im = s.bg && s.bg.type === 'image' && url(s.bg.asset), cs = s.bg && s.bg.colors || [PLAIN], bg = '<div class="pp-bg" style="background:' + (!s.bg || s.bg.type === 'color' || cs.length < 2 ? cs[0] : gr(cs, s.bg.angle || 160)) + '"></div>' + (im ? '<div class="pp-bg im" style="background-image:url(\'' + esc(im).replace(/'/g, '%27') + '\');filter:blur(' + (s.bg.blur || 0) * 1.4 + 'px);opacity:' + (1 - (s.bg.dim || 0)) + '"></div>' : s.bg && s.bg.type === 'gradient' ? '<div class="pp-bg dots"></div>' : '');
    var ch = s.chara || [], face = function (c, sd) { return '<img class="pp-f ' + sd + '" src="./img/gx/sd_' + (+c || 21) + '.webp" alt="">'; }, two = o.two;
    var fr = ''; if (sch && s.frames && s.frames.on) fr = '<div class="pp-fr">' + ['left', 'right'].map(function (q) {
      var f = s.frames[q], u = f.asset ? url(f.asset) : root.HelperPic.cardUrl(o.card(f.card), f.after), sg = f.sign === 'text' ? '<p>' + esc(f.text) + '</p>' : f.sign === 'asset' ? '<img src="' + esc(url(f.sign_asset)) + '" alt="">' : f.sign === 'none' ? '' : '<img src="' + Q.sign(+f.chara) + '" alt="">';
      return '<div class="pp-ph ' + q + '"><div class="im" style="' + (u ? 'background-image:url(\'' + esc(u).replace(/'/g, '%27') + '\');background-position:' + f.x + '% ' + f.y + '%' : '') + '"></div>' + sg + '</div>';
    }).join('') + (hog > 1 ? at(pig(), 'left', 116, -10, 'top:-34px') + at(pig(), 'right', 116, -10, 'top:-34px') : '') + (hog > 2 ? at(pig(), 'left', 96, 640, 'bottom:-20px') : '') + '</div>';
    var veil = im ? 'background:rgba(255,253,250,.9);border-radius:26px;' : '', c0 = hog ? pig() : amt > 0 && etc.length ? art(0) : '', c1 = hog ? pig() : etc.length ? art(1) : '', big = sch ? 210 : 170, e = document.createElement('div');
    e.className = 'pc pp' + (sch ? ' sch' : ''); e.ppw = W;
    e.innerHTML = bg + '<header><div style="' + veil + '">' + (url(s.logo) ? '<img class="lg" src="' + esc(url(s.logo)) + '" alt="">' : '') + '<h1 style="font-size:' + hs + 'px">' + esc(t) + '</h1><p>' + sub + '</p></div>' + at(c0, 'left', sch ? 150 : 122, sch ? 34 : 24, 'top:' + (sch ? 52 : 26) + 'px') + at(c1, 'right', sch ? 150 : 122, sch ? 34 : 24, 'top:' + (sch ? 52 : 26) + 'px') +
      (hog && etc.length ? at(art(0), 'left', 66, sch ? 40 : 28, 'top:' + (sch ? 200 : 170) + 'px', 8) + (amt > 1 ? at(art(1), 'right', 66, sch ? 40 : 28, 'top:' + (sch ? 200 : 170) + 'px', -8) : '') : '') + (ch.length ? face(ch[0], 'l') + face(ch[1] || ch[0], 'r') : '') + '</header><section>' + (url(s.banner) ? '<img class="bn" src="' + esc(url(s.banner)) + '" alt="">' : '') + b + '</section>' + fr + (url(s.footer) ? '<img class="fo" src="' + esc(url(s.footer)) + '" alt="">' : '') +
      '<footer>' + (sch ? '' : hog > 1 ? '<div class="p7">' + row(hog > 2 ? 7 : 3) + '</div>' : '') + '<p style="' + veil + '">' + (sch && hog > 2 ? '<span>' + row(2) + '</span>' : '') + k[1] + (sch && hog > 2 ? '<span>' + row(2) + '</span>' : '') + '</p>' + (hog ? at(pig(k[2]), 'left', big, 26, 'bottom:16px') + at(pig(k[3]), 'right', big, 26, 'bottom:16px') : etc.length ? at(art(0), 'left', big * 0.8, 30, 'bottom:20px') + at(art(1), 'right', big * 0.8, 30, 'bottom:20px') : '') +
      (s.deco_items || []).map(function (id, i) { var u = url(id); return u ? '<img class="st" style="' + ['left:230px;bottom:20px', 'right:230px;bottom:20px', 'left:360px;bottom:20px', 'right:360px;bottom:20px'][i] + '" src="' + esc(u) + '" alt="">' : ''; }).join('') + '</footer>';
    return e;
  }
  root.HelperPigPic = { draw: draw, KINDS: Object.keys(K), PLAIN: PLAIN };
})(typeof window !== 'undefined' ? window : globalThis);
