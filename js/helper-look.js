/* 小幫手設定頁的「佈置班表」問答：沒設定過外觀時第一次打開就問，圖片頁按「重新問我」也會來。
   群名（沒有才問）→ 推角 → 裝飾 → 顏色與相框 → 看成品，按「套用」才存；中途離開，下次接著問（只存在這台裝置）。
   打字先由 parse 認暱稱與關鍵字，認不出來才問 Claude（worker/src/nekoai.js 的 look）；兩邊都只產生選項代號，由 clean 檢查。
   Claude 不能用時照樣能點完。前半是純函式（tests/helper-look.mjs 直接測），後半 HelperLook(c) 是畫面。相容舊 iPad Safari。 */
(function (root) {
  'use strict';
  var ART = root.HelperArt, M = root.HelperMods, PIC = root.HelperPic;
  /* 角色代表色（遊戲資料的 colorCode）與常見叫法；第一個是頁面上寫的名字 */
  var ROS = [['#33aaee', '一歌 星乃 ichika いちか'], ['#ffdd44', '咲希 天馬咲希 天马咲希 saki'], ['#ee6666', '穗波 望月 穂波 honami'], ['#bbdd22', '志步 志歩 shiho しほ'], ['#ffccaa', '實乃理 实乃理 花里 minori みのり'], ['#99ccff', '遙 遥 桐谷 haruka 小遙 小遥'], ['#ffaacc', '愛莉 爱莉 桃井 airi'], ['#99eedd', '雫 shizuku 小雫'],
    ['#ff6699', '心羽 小豆澤 小豆泽 kohane こはね'], ['#00bbdd', '杏 白石 an酱 小杏'], ['#ff7722', '彰人 東雲彰人 东云彰人 akito'], ['#0077dd', '冬彌 冬弥 青柳 toya 弥子'], ['#ffbb00', '司 天馬司 天马司 tsukasa 司君 蛋糕司'], ['#ff66bb', '笑夢 笑梦 鳳 凤 emu えむ'], ['#33dd99', '寧寧 宁宁 寧々 nene'], ['#bb88ee', '類 类 神代 rui 類君'],
    ['#bb6688', '奏 宵崎 kanade 奏寶 奏宝 k酱'], ['#8888cc', '真冬 朝比奈 mafuyu 雪'], ['#ccaa88', '繪名 绘名 絵名 東雲繪名 东云绘名 ena えななん'], ['#ddaacc', '瑞希 曉山 晓山 mizuki amia'], ['#33ccbb', '初音未來 初音未来 初音 miku 未來 未来 ミク 葱'], ['#ffcc11', '鏡音鈴 镜音铃 鈴 铃 rin リン'], ['#ffee11', '鏡音連 镜音连 連 连 len レン'], ['#ffbbcc', '巡音流歌 流歌 巡音 luka ルカ'], ['#dd4444', 'MEIKO meiko 大姐'], ['#3366cc', 'KAITO kaito 大哥 k哥']]
    .map(function (x, i) { var a = x[1].split(' '); return { id: i + 1, color: x[0], name: a[0], nick: a.map(low) }; });
  var FIRST = [17, 21, 12, 26, 13, 20, 9, 5];   // 一開始先列這幾位，其他按「看全部」或打字找
  var DECO = [['flower', '花', /花|櫻|樱/], ['pudding', '布丁', /布丁/], ['cake', '蛋糕', /蛋糕/], ['star', '星星', /星/], ['note', '音符', /音符|音樂|音乐/], ['cat', '貓', /貓|猫|喵/], ['pig', '小豬', /豬|猪|噗/], ['bow', '蝴蝶結', /蝴蝶|緞帶|缎带/]];
  var CAKE = [['taro', '芋泥', /芋/], ['matcha', '抹茶', /抹茶/], ['berry', '草莓', /草莓|莓果/], ['choco', '巧克力', /巧克力|可可|朱古力/], ['lemon', '檸檬', /檸檬|柠檬/], ['soda', '蘇打', /蘇打|苏打|汽水/]];
  var COLOR = [['oshi', '照推角配', /推角|代表色|應援色|应援色|推色/], ['cream', '奶油', /奶油|米色|米黃|米黄|黃色|黄色/], ['taro', '芋泥紫', /紫|芋/], ['blue', '天空藍', /藍|蓝|天空/], ['pink', '莓果粉', /粉|莓|紅|红/], ['mint', '薄荷綠', /綠|绿|薄荷|抹茶/]];
  var LOOK = { cream: 'pudding', taro: 'taro', blue: 'sea', pink: 'berry', mint: 'soda' }, BLUE2 = ['#b4c5f3', '#b3e0f5'];
  function low(s) { return String(s).toLowerCase().replace(/\s+/g, ''); }
  function ids(L) { return L.map(function (x) { return x[0]; }); }
  function nameOf(id) { return ROS[id - 1] ? ROS[id - 1].name : ''; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  /* 群名：去掉控制字元與 @，最多 30 個字（跟機器人同一個上限） */
  function cleanTitle(s) { return String(s == null ? '' : s).replace(/[\t\r\n]+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff@＠]/g, '').replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 30); }
  /* 只留認得的代號；沒有的鍵＝沒回答 */
  function clean(x) {
    var o = {}, k; if (!x || typeof x !== 'object') return o;
    function pick(k, L) { if (L.indexOf(x[k]) >= 0) o[k] = x[k]; }
    function who(k, one) { if (Array.isArray(x[k])) { var a = x[k].map(Number).filter(function (n) { return n >= 1 && n <= 26 && n % 1 === 0; }); o[k] = (one ? uniq(a) : a).slice(0, 2); } }
    who('chara', true); who('frame_chara');
    if (Array.isArray(x.deco)) o.deco = uniq(x.deco.filter(function (d) { return ids(DECO).indexOf(d) >= 0; }));
    if (x.pig_amt === 1 || x.pig_amt === 2 || x.pig_amt === 3) o.pig_amt = x.pig_amt; pick('cake', ids(CAKE)); pick('color', ids(COLOR).concat(['own'], root.HelperQQ ? ids(root.HelperQQ.THEMES) : [])); if (root.HelperQQ && typeof x.color === 'object' && root.HelperQQ.theme(x.color)) o.color = root.HelperQQ.theme(x.color); pick('tone', ['light', 'deep', 'normal']); pick('amount', ['less', 'more', 'normal']); pick('frame', ['rotate', 'fixed', 'none']);
    if (typeof x.title === 'string') o.title = cleanTitle(x.title); if (typeof x.bg_asset === 'string') o.bg_asset = x.bg_asset;
    ['frame_asset', 'frame_card', 'stickers'].forEach(function (k) { if (Array.isArray(x[k])) o[k] = x[k].slice(0, 4); });
    if (o.color === 'own' && !o.bg_asset) delete o.color;
    for (k in o) if (o[k] === undefined) delete o[k];
    return o;
  }

  /* 句子裡提到哪幾位，照出現的順序。single＝連「司」「奏」這種一個字的也算 */
  function charas(text, single) {
    var t = low(text), hit = [];
    ROS.forEach(function (r) { r.nick.forEach(function (n) { if (n.length < 2 && !single) return; var i = t.indexOf(n); if (i >= 0) hit.push([i, n.length, r.id]); }); });
    hit.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    var end = -1, out = []; hit.forEach(function (x) { if (x[0] < end) return; end = x[0] + x[1]; if (out.indexOf(x[2]) < 0) out.push(x[2]); });
    return out;
  }
  function find(q) { var t = low(q); return !t ? [] : ROS.filter(function (r) { return r.nick.some(function (n) { return n.indexOf(t) >= 0; }); }).map(function (r) { return r.id; }); }
  /* 關鍵字版的理解：回 {欄位: 代號}，看不懂回 null */
  function parse(step, text, now) {
    var t = low(text), o = {}, no = /不要|不用|不放|不想|拿掉|去掉|別放|别放|移除|沒有|没有/.test(t), fr = /相框|框|照片/.test(t), who = charas(text, step === 'chara' || fr), n = now || {}, hits;
    if (/少一|少點|少点|再少|太多|太滿|太满|太花|清爽|簡單|简单/.test(t)) o.amount = 'less'; else if (/多一點|多一点|再多|多點|多点|豐富|丰富|熱鬧|热闹/.test(t)) o.amount = 'more';
    if (n.qq && o.amount && (/豬|猪/.test(t) || (n.deco || []).join() === 'pig')) { o.pig_amt = Math.max(1, Math.min(3, (n.pig_amt || 3) + (o.amount === 'less' ? -1 : 1))); var pg = /豬|猪/.test(t); if (pg) delete o.amount; }   // QQ：「豬少一點」調的是小豬的數量
    if (/淡|淺|浅/.test(t)) o.tone = 'light'; else if (/深一|再深|濃|浓|太淡/.test(t)) o.tone = 'deep';
    if (fr) { if (no) o.frame = 'none'; else if (/固定/.test(t)) o.frame = 'fixed'; else if (/輪|轮|隨機|随机|換著|换着/.test(t)) o.frame = 'rotate'; if (who.length && !no) { o.frame_chara = who.slice(0, 2); if (!o.frame) o.frame = n.frame === 'none' || !n.frame ? 'rotate' : n.frame; } }
    else if (who.length && !no && (step === 'chara' || step === 'done')) o.chara = who.slice(0, 2);
    if (no && !fr && (step === 'chara' ? !who.length : /角色|推角|人物/.test(t))) o.chara = [];
    var cake = /蛋糕/.test(t); if (cake) CAKE.forEach(function (c) { if (c[2].test(t)) o.cake = c[0]; });
    hits = o.amount || pg || /花俏/.test(t) ? [] : DECO.filter(function (d) { return d[2].test(t); }).map(function (d) { return d[0]; });
    if (step === 'chara' && who.length) hits = [];
    if (hits.length) o.deco = no ? (n.deco || []).filter(function (d) { return hits.indexOf(d) < 0; }) : step !== 'deco' || /再加|加上|加個|加个|也要|還要|还要|再放/.test(t) ? uniq((n.deco || []).concat(hits)) : hits;
    else if (no && !fr && (step === 'deco' || /裝飾|装饰|甜點|甜点/.test(t))) o.deco = [];
    if (!cake && step !== 'chara' && (step === 'color' || !hits.length)) (n.qq ? COLOR.slice(0, 1).concat(root.HelperQQ.THEMES.map(function (x) { return [x[0], x[1], x[5]]; })) : COLOR).forEach(function (c) { if (!o.color && c[2].test(t) && !(c[0] === 'oshi' && no)) o.color = c[0]; });
    if (!n.qq && /初音色|葱色|蔥色/.test(t)) o.color = 'mint';
    return Object.keys(o).length ? clean(o) : null;
  }

  function mixc(a, b, t) { function p(c) { var x = parseInt(c.slice(1), 16); return [x >> 16 & 255, x >> 8 & 255, x & 255]; } var x = p(a), y = p(b); return '#' + x.map(function (q, i) { q = Math.round(q + (y[i] - q) * t).toString(16); return q.length < 2 ? '0' + q : q; }).join(''); }
  /* 代表色 → 三種用法：格子的粉彩、背景的淡色、寫字夠深的主色 */
  function pastel(c) { return PIC.edge(c, 0.83, 0.58); }
  function deep(c) { for (var l = 0.42; l > 0.14; l -= 0.03) { var x = PIC.edge(c, l, 0.46); if (M.contrast(x, '#fffaf2') >= 5) return x; } return '#70493f'; }
  function paint(a) {
    var c = (a.chara || []).map(function (i) { return ROS[i - 1].color; }), k = a.color && a.color !== 'own' ? a.color : c.length ? 'oshi' : 'cream', L, o;
    if (k === 'oshi' && !c.length || k !== 'oshi' && !own(LOOK, k)) k = 'cream';
    if (k === 'oshi') o = { colors: [PIC.edge(c[0], 0.93, 0.6), '#fdf6ea', PIC.edge(c[1] || c[0], 0.91, 0.55)], angle: 160, accent: deep(c[0]), dash: PIC.edge(c[0], 0.72, 0.5) };
    else { L = M.LOOKS.filter(function (x) { return x.id === LOOK[k]; })[0]; o = { colors: L.bg.colors.slice(), angle: L.bg.angle, accent: L.accent, dash: PIC.edge(L.accent, 0.72, 0.5) }; }
    if (a.tone === 'light') o.colors = o.colors.map(function (x) { return mixc(x, '#fffdf9', 0.55); });
    if (a.tone === 'deep') o.colors = o.colors.map(function (x) { return mixc(x, PIC.edge(x, 0.78, 0.6), 0.5); });
    o.runner = c.length ? [pastel(c[0]), c[1] ? pastel(c[1]) : BLUE2[1]] : BLUE2.slice();
    return o;
  }
  /* 相框左右放誰：選過相框人物就照那個，沒有就跟推角；只有一位時兩格都是他（不同張卡） */
  function people(a) { var p = a.frame_chara && a.frame_chara.length ? a.frame_chara : a.chara || []; return p.length ? [p[0], p[1] || p[0]] : []; }
  /* 答案 → 整份樣式（頁面的形狀）。d＝機器人給的預設樣式，cards＝卡片清單 */
  /* QQ：顏色是整組配色（代號或自訂），沒選就照推角，沒有推角就用糖果 */
  function tint(a) { var Q = root.HelperQQ, t = Q.theme(a.color); if (!t && a.chara && a.chara.length) t = Q.themeOf(a.chara.map(function (i) { return ROS[i - 1].color; })); t = t || Q.theme('candy');
    if (a.tone === 'light') t.bg = t.bg.map(function (x) { return mixc(x, '#fffdf9', 0.5); }); if (a.tone === 'deep') t.bg = t.bg.map(function (x) { return mixc(x, PIC.edge(x, 0.84, 0.7), 0.5); }); return t; }
  function toStyle(a, d, cards, qq) {
    var s = JSON.parse(JSON.stringify(d || {})), p = paint(a), who = people(a), as = a.frame_asset || [], deco = a.deco || [], ch = (a.chara || []).slice(), F = s.frames || {}, used = {};
    s.bg = a.color === 'own' && a.bg_asset ? { type: 'image', colors: p.colors, angle: p.angle, asset: a.bg_asset, blur: 0, dim: { light: 0.45, deep: 0 }[a.tone] || 0.2 } : { type: 'gradient', colors: p.colors, angle: p.angle, asset: '', blur: 0, dim: 0 };
    if (qq) { var tq = tint(a), tc = root.HelperQQ.cells(tq); p = { colors: tq.bg, angle: 160, accent: tc.accent, dash: p.dash, runner: tc.runner }; s.bg.colors = tq.bg; s.color = tq; }
    s.accent = p.accent; s.dash = p.dash; s.radius = 22; s.runner_colors = p.runner; s.chara = ch;
    s.deco = deco.length || ch.length ? 'custom' : 'none'; s.deco_set = deco.slice(0, 6); s.deco_amt = { less: 1, more: 3 }[a.amount] || 2; s.deco_items = (a.stickers || []).slice();
    if (qq) s.pig_amt = a.pig_amt || 3;
    if (a.cake) { s.sweet = s.sweet || {}; s.sweet.cake = a.cake; }
    function side(i) {
      var f = F[i ? 'right' : 'left'] || {}, c = who[i] || who[0] || f.chara || 21, L = (cards || []).filter(function (x) { return x.chara === c; }).sort(function (x, y) { return y.id - x.id; }), want = a.frame === 'fixed' && a.frame_card && a.frame_card[i], got = null;
      L.forEach(function (x) { if (x.id === want && !used[x.id]) got = x; }); if (!got) got = L.filter(function (x) { return !used[x.id]; })[0]; if (got) used[got.id] = 1;
      var fixed = a.frame === 'fixed' || !!as[i];
      return { chara: c, mode: fixed ? 'fixed' : 'rotate', card: got ? got.id : 0, pick: [], after: !got || got.both !== false, x: f.x == null ? 50 : f.x, y: f.y == null ? 35 : f.y, zoom: 1, sign: as[i] ? 'none' : 'image', text: '', name: nameOf(c), asset: as[i] || '', sign_asset: '' };
    }
    s.frames = { on: a.frame !== 'none' && (who.length > 0 || !!as[0] || !!as[1]), left: side(0), right: side(1) };
    return s;
  }
  function blank(d) { var s = JSON.parse(JSON.stringify(d || {})); s.bg = { type: 'color', colors: ['#fffaf2'], angle: 180, asset: '', blur: 0, dim: 0 }; s.deco = 'none'; s.deco_set = []; s.deco_items = []; s.chara = []; if (s.frames) s.frames.on = false; s.radius = s.radius || 22; s.accent = s.accent || '#a4503a'; s.runner_colors = s.runner_colors || BLUE2.slice(); return s; }

  /* ---------- 畫面 ----------
     c：{h, btn, dlg, S, qq: 是不是 QQ 群, sketch(樣式, 群名), fit, upload, pickCard, ask(step, text, now) → Promise({set}|{off, msg}), apply(樣式, 群名) → Promise, real(樣式) → Promise(圖), leave(), save(草稿), load(), needTitle(), guild(), raw(名字)} */
  function HelperLook(c) {
    var h = c.h, A = null, NO = c.pig ? ['flower', 'cat'] : c.qq ? ['flower'] : [], DL = c.qq ? DECO.filter(function (d) { return d[0] === 'pig'; }).concat(DECO.filter(function (d) { return d[0] !== 'pig' && NO.indexOf(d[0]) < 0; })) : DECO;   // QQ 版不放花，小豬排第一個；豬圈版（pig，其他都跟 QQ 版一樣）再少一種
    function steps() { return (A.title ? ['title'] : []).concat(['chara', 'deco', 'color', 'done']); }
    function open(again) {
      var d = !again && c.load(); A = { ans: clean(d && d.ans), step: d && d.step || '', title: c.needTitle() || !!(d && d.title), all: false, q: '', me: '', said: '', busy: false, off: false, edit: false };
      if (!d) A.ans = first();
      if (steps().indexOf(A.step) < 0) A.step = steps()[0]; keep();
    }
    var CL = c.qq ? [COLOR.filter(function (k) { return k[0] === 'oshi'; })[0]].concat(root.HelperQQ.THEMES) : COLOR, C0 = c.qq ? 'candy' : 'cream';
    function first() { return c.qq ? { deco: ['pig'] } : {}; }   // QQ 預設勾選小豬
    function keep() { c.save({ step: A.step, ans: A.ans, title: A.title }); }
    function go(st) { A.step = st; A.q = ''; A.edit = false; keep(); c.draw(); try { root.scrollTo(0, 0); } catch (e) {} }
    function next() { var L = steps(), i = L.indexOf(A.step); go(L[Math.min(L.length - 1, i + 1)]); }
    function list(L, a) { return a.map(function (k) { return L.filter(function (x) { return x[0] === k; })[0][1]; }).join('、'); }
    function set(o) {
      var a = A.ans, k; o = clean(o); if (c.qq && o.deco) o.deco = o.deco.filter(function (d) { return NO.indexOf(d) < 0; });
      if (o.frame_chara && o.frame_chara.length === 1) o.frame_chara = [people(a)[0] || o.frame_chara[0], o.frame_chara[0]];
      if (c.qq && o.chara && !o.frame_chara) refr();
      if (o.frame_chara) a.frame_asset = a.frame_card = undefined;
      if (o.tone === 'light' && a.tone === 'deep' || o.tone === 'deep' && a.tone === 'light') o.tone = 'normal'; if (o.amount === 'less' && a.amount === 'more' || o.amount === 'more' && a.amount === 'less') o.amount = 'normal';
      for (k in o) a[k] = o[k]; A.ans = clean(a);
    }
    function sum() {   // 按鈕選好時，右邊那句話
      var a = A.ans; if (A.step === 'title') return a.title || ''; if (A.step === 'chara') return (a.chara || []).map(nameOf).join('和') || '不放角色'; if (A.step === 'deco') return list(DL, a.deco || []) + ((a.stickers || []).length ? (a.deco || []).length ? '、我的圖' : '我的圖' : '') || '都不要';
      return a.color === 'own' ? '用我的背景圖' : typeof a.color === 'object' ? '自己配的顏色' : list(CL, [a.color || (a.chara && a.chara.length ? 'oshi' : C0)]);
    }
    function heard(st) {   // 小幫手接的第一句
      var a = A.ans, p = a.chara || []; if (A.said) { var s = A.said; A.said = ''; return s; } if (!A.me) return '';
      if (st === 'chara' && A.title && a.title) return '好，標題就寫這個。'; if (st === 'deco') return p.length > 1 ? '收到，左邊' + nameOf(p[0]) + '、右邊' + nameOf(p[1]) + '。' : p.length ? '收到，' + nameOf(p[0]) + '。' : '好，不放角色。'; if (st === 'color') return (a.deco || []).length ? '都幫你記好了。' : ''; return '';
    }
    function submit() {
      var t = A.q.replace(/^\s+|\s+$/g, ''); if (A.busy) return;
      if (A.step === 'title') { A.ans.title = cleanTitle(t || A.ans.title || ''); A.me = A.ans.title; next(); return; }
      if (!t) { if (A.step === 'done') { c.toast('先寫一下想改哪裡'); return; } if (A.step === 'chara' && !A.ans.chara) { c.toast('先點一位，或選「不放角色」'); return; } A.me = sum(); if (A.step === 'deco' && !A.ans.deco) A.ans.deco = []; next(); return; }
      if (A.step === 'chara') { var one = find(t); if (one.length === 1 && charas(t, true).length < 2 && (A.ans.chara || []).length < 2 && low(t).length < 6) { toggle(one[0], true); A.q = ''; keep(); c.draw(); return; } }
      var say = t.slice(0, 200), st = A.step, NW = now(), L; NW.qq = !!c.qq; L = parse(st, say, NW);
      if ((L && say.length <= 12) || A.off) { took(L, say, st); return; }
      A.busy = true; A.me = say; c.draw();
      c.ask(c.qq && st === 'color' ? 'theme' : st, say, c.qq && st === 'color' ? { theme: tint(A.ans) } : now()).then(function (r) { A.busy = false; if (r && r.off) { A.off = !r.retry; took(L, say, st, r.msg); } else took(r && r.set && !r.set.unsure ? clean(fromAi(r.set)) : L, say, st); });
    }
    function fromAi(o) { if (c.qq) { if (o.theme) o.color = o.theme; else if (typeof o.color === 'string') o.color = { cream: 'lemon', taro: 'grape', blue: 'sea', pink: 'berry' }[o.color] || o.color; } return o; }
    function now() { var a = A.ans, o = {}; ['chara', 'deco', 'cake', 'color', 'tone', 'amount', 'pig_amt', 'frame', 'frame_chara'].forEach(function (k) { if (a[k] !== undefined && a[k] !== 'own') o[k] = a[k]; }); return o; }
    function took(o, say, st, msg) {
      if (A.step !== st) return; A.me = say; A.q = '';
      if (!o || !Object.keys(o).length) { A.said = msg || (A.off ? '這句我看不懂，直接點下面的選項也可以喔。' : '沒聽懂，換個說法，或直接點下面的選項。'); c.draw(); return; }
      if (c.qq && o.deco && o.deco.join() === 'flower') { A.said = '這裡沒有花，看看別的裝飾？'; c.draw(); return; }
      if (c.pig && o.deco && o.deco.length && o.deco.every(function (d) { return NO.indexOf(d) >= 0; })) { A.said = '這裡放的是小豬，看看別的裝飾？'; c.draw(); return; }
      set(o); if (st !== 'done' && (own(o, st) || (st === 'color' && (o.tone || o.frame || o.frame_chara) && A.ans.color))) { next(); return; }
      A.said = st === 'done' ? '改好了，再看看。' : '好，記下來了。'; keep(); c.draw();
    }
    function toggle(id, add) { var a = (A.ans.chara || []).slice(), i = a.indexOf(id); if (i >= 0 && !add) a.splice(i, 1); else if (i < 0) a = a.slice(-1).concat([id]); if (a.length) A.ans.chara = a; else delete A.ans.chara; if (c.qq) refr(); }
    function refr() { delete A.ans.frame_chara; delete A.ans.frame_asset; delete A.ans.frame_card; }   // 換推角時相框的人和卡一起換
    function chip(name, on, fn, pic, fk) { return h('button', { cls: 'ak-c', type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-fk': 'ak' + (fk || name), on: { click: fn } }, [pic || null, h('span', { text: name })]); }
    function dots(cs) { return h('span', { cls: 'ak-s', 'aria-hidden': 'true' }, cs.map(function (x) { return h('i', { style: 'background:' + x }); })); }
    function re() { keep(); c.draw(); }
    function face(id, on, fn, fk) { return h('button', { cls: 'ak-f', type: 'button', 'aria-pressed': on ? 'true' : 'false', 'data-fk': (fk || 'akf') + id, on: { click: fn } }, [h('span', { cls: 'im' }, h('img', { src: './img/gx/sd_' + id + '.webp', alt: '', loading: 'lazy' })), h('span', { cls: 'n', text: nameOf(id) })]); }
    function say(t, small) { return h('div', { cls: 'ak-q' }, [h('p', { text: t }), small ? h('small', { text: small }) : null]); }

    /* ---- 每一題 ---- */
    var Q = {
      title: function (el, hd) { el.appendChild(say(hd + '你們群叫什麼名字？', '會寫在班表最上面，之後也能改')); },
      chara: function (el, hd) {
        var on = A.ans.chara || [], box = h('div', { cls: 'ak-g', role: 'group', 'aria-label': '推角' }), more = h('div'), n = 26 - FIRST.length;
        el.appendChild(say(hd + '你們的推角是誰呀？', '最多選兩位，打暱稱也可以喔')); el.appendChild(box); el.appendChild(more);
        function fill() {
          var L = A.q ? find(A.q) : [], all = A.all || (A.q && !L.length); if (!L.length) L = all ? ROS.map(function (r) { return r.id; }) : uniq(on.concat(FIRST)).slice(0, 8);
          box.innerHTML = ''; L.forEach(function (id) { box.appendChild(face(id, on.indexOf(id) >= 0, function () { toggle(id); re(); })); });
          more.innerHTML = ''; more.appendChild(h('div', { cls: 'ak-o' }, [A.q ? null : chip(A.all ? '收起來' : '看其他 ' + n + ' 位', false, function () { A.all = !A.all; c.draw(); }, null, 'all'), chip('不放角色', !!A.ans.chara && !on.length, function () { A.ans.chara = []; A.me = '不放角色'; next(); }, null, 'none')]));
        }
        fill(); A.typing = fill;
      },
      deco: function (el, hd) {
        var on = A.ans.deco || [], st = A.ans.stickers || [];
        el.appendChild(say(hd + '想放什麼裝飾？', '可以選好幾個'));
        el.appendChild(h('div', { cls: 'ak-o', role: 'group', 'aria-label': '裝飾' }, DL.map(function (d) { return chip(d[1], on.indexOf(d[0]) >= 0, function () { var i = on.indexOf(d[0]); if (i < 0 && on.length > 5) { c.toast('最多選六種'); return; } A.ans.deco = i >= 0 ? on.filter(function (x) { return x !== d[0]; }) : on.concat([d[0]]); re(); }, d[0] === 'pig' && c.qq ? h('span', { cls: 'ak-i', 'aria-hidden': 'true' }, h('img', { src: './img/pig/pig.webp', alt: '' })) : h('span', { cls: 'ak-i', 'aria-hidden': 'true', svg: d[0] === 'flower' ? ART.pink : d[0] === 'cake' ? ART.cakeOf(A.ans.cake) : ART[d[0]] }), d[0]); })
          .concat([chip(st.length ? '我的圖（' + st.length + ' 張）' : '上傳我的圖', st.length > 0, function () { if (st.length > 3) { A.ans.stickers = []; re(); return; } c.upload('sticker', function (id) { A.ans.stickers = st.concat([id]); re(); }); }, null, 'up'), chip('都不要', !!A.ans.deco && !on.length && !st.length, function () { A.ans.deco = []; A.ans.stickers = []; A.me = '都不要'; next(); }, null, 'none')])));
        if (c.qq && on.indexOf('pig') >= 0) { el.appendChild(h('p', { cls: 'ak-t', text: '小豬的數量' })); el.appendChild(pigN()); }
        if (on.indexOf('cake') >= 0) { el.appendChild(h('p', { cls: 'ak-t', text: '蛋糕口味' })); el.appendChild(h('div', { cls: 'ak-o sm', role: 'group', 'aria-label': '蛋糕口味' }, CAKE.map(function (k) { return chip(k[1], (A.ans.cake || 'taro') === k[0], function () { A.ans.cake = k[0]; re(); }, null, 'c' + k[0]); }))); }
      },
      color: function (el, hd) {
        var a = A.ans, has = (a.chara || []).length > 0, cur = a.color || (has ? 'oshi' : C0);
        el.appendChild(say(hd + '喜歡什麼顏色？'));
        el.appendChild(h('div', { cls: 'ak-o', role: 'group', 'aria-label': '顏色' }, CL.filter(function (k) { return k[0] !== 'oshi' || has; }).map(function (k) { return chip(k[1], cur === k[0], function () { A.ans.color = k[0]; re(); }, dots(c.qq ? tint({ chara: a.chara, color: k[0] === 'oshi' ? '' : k[0] }).hero : paint({ chara: a.chara, color: k[0] }).colors.slice(0, 3).map(function (x) { return PIC.edge(x, 0.84, 0.55); })), k[0]); })
          .concat([chip('用我的背景圖', cur === 'own', function () { c.upload('bg', function (id) { A.ans.bg_asset = id; A.ans.color = 'own'; re(); }); }, null, 'own')])));
        el.appendChild(h('div', { cls: 'ak-o sm', role: 'group', 'aria-label': '深淺' }, [['light', '淡一點'], ['normal', '剛好'], ['deep', '深一點']].map(function (x) { return chip(x[1], (a.tone || 'normal') === x[0], function () { A.ans.tone = x[0]; re(); }, null, 't' + x[0]); })));
        frames(el);
      },
      done: function (el, hd) {
        el.appendChild(say(hd || '畫好了，就用這個嗎？'));
        el.appendChild(h('div', { cls: 'ak-y' }, [h('button', { cls: 'y', type: 'button', id: 'askok', text: '套用', 'data-fk': 'akok', on: { click: function (e) { c.busy(e.target, c.apply(toStyle(A.ans, c.base(), c.cards(), c.qq), A.title ? A.ans.title || '' : null).then(function () { c.save(null); A = null; c.leave(true); })); } } }), h('button', { type: 'button', text: A.edit ? '收起來' : '再改一下', 'data-fk': 'akre', 'aria-expanded': A.edit ? 'true' : 'false', on: { click: function () { A.edit = !A.edit; c.draw(); } } })]));
        if (A.edit) {
          el.appendChild(h('div', { cls: 'ak-o', style: 'margin-top:12px' }, (A.title ? [['title', '改群名']] : []).concat([['chara', '換推角'], ['deco', '換裝飾'], ['color', '換顏色']]).map(function (x) { return chip(x[1], false, function () { A.me = ''; go(x[0]); }, null, 'g' + x[0]); })));
          if (c.qq && (A.ans.deco || []).indexOf('pig') >= 0) { el.appendChild(h('p', { cls: 'ak-t', text: '小豬的數量' })); el.appendChild(pigN()); }
          el.appendChild(h('div', { cls: 'ak-o sm' }, [['amount', 'less', '裝飾少一點'], ['amount', 'more', '裝飾多一點'], ['tone', 'light', '淡一點'], ['tone', 'deep', '深一點']].map(function (x) { return chip(x[2], A.ans[x[0]] === x[1], function () { var o = {}; o[x[0]] = A.ans[x[0]] === x[1] ? 'normal' : x[1]; A.ans[x[0]] = o[x[0]]; re(); }, null, x[1]); })));
          frames(el);
        }
      }
    };
    function pigN() { return h('div', { cls: 'ak-o sm', role: 'group', 'aria-label': '小豬的數量' }, [[1, '少'], [2, '剛好'], [3, '很多']].map(function (x) { return chip(x[1], (A.ans.pig_amt || 3) === x[0], function () { A.ans.pig_amt = x[0]; re(); }, null, 'p' + x[0]); })); }
    function frames(el) {
      var a = A.ans, p = people(a), as = a.frame_asset || [], m = a.frame || 'rotate', one = (a.chara || []).length === 1 && !(a.frame_chara || []).length;
      el.appendChild(say(m === 'none' ? '那就不放相框。' : !p.length ? '下面的相框要放誰？' : m === 'fixed' ? '相框固定放這兩張。' : '相框會輪流換他們的卡。', m === 'none' ? '' : one ? '另一格想放別人也可以，不選就放他的另一張' : p.length ? '不想要再跟我說' : '不選就不放相框'));
      if (m !== 'none') el.appendChild(h('div', { cls: 'ak-fr' }, [0, 1].map(function (i) {
        var own = as[i]; return h('button', { type: 'button', 'data-fk': 'akfr' + i, 'aria-label': (i ? '右邊' : '左邊') + '相框：' + (own ? '我的圖' : nameOf(p[i]) || '還沒選') + '，按一下換', on: { click: function () { side(i); } } }, [own ? h('span', { cls: 'im' }, h('img', { src: c.asset(own), alt: '' })) : p[i] ? h('span', { cls: 'im' }, h('img', { src: './img/gx/sd_' + p[i] + '.webp', alt: '' })) : h('span', { cls: 'im no', text: '＋' }), h('span', {}, [h('small', { text: i ? '右邊' : '左邊' }), h('b', { text: own ? '我的圖' : nameOf(p[i]) || '選一位' })])]);
      })));
      el.appendChild(h('div', { cls: 'ak-o sm', role: 'group', 'aria-label': '相框' }, [['rotate', '輪流換'], ['fixed', '固定一張'], ['none', '不要相框']].map(function (x) { return chip(x[1], m === x[0], function () { A.ans.frame = x[0]; re(); }, null, 'm' + x[0]); })));
    }
    function side(i) {
      var a = A.ans, p = people(a), close;
      function put(id, as, card) { var q = p.length ? p.slice() : [id || 21, id || 21], s = (a.frame_asset || ['', '']).slice(), k = (a.frame_card || [0, 0]).slice(); if (id) q[i] = id; s[i] = as || ''; k[i] = card || 0; A.ans.frame_chara = q; A.ans.frame_asset = s; A.ans.frame_card = k; if (!A.ans.frame) A.ans.frame = 'rotate'; close(); re(); }
      close = c.dlg((i ? '右邊' : '左邊') + '相框放誰', [h('div', { cls: 'ak-o', style: 'margin-bottom:12px' }, [chip('放自己的圖', false, function () { c.upload('frame', function (id) { put(0, id); }); }, null, 'fup'), p[i] ? chip('挑一張固定的卡', false, function () { c.pickCard(p[i], 0, function (id) { A.ans.frame = 'fixed'; put(p[i], '', id); }); }, null, 'fpk') : null]),
        h('div', { cls: 'ak-g' }, ROS.map(function (r) { return face(r.id, p[i] === r.id && !(a.frame_asset || [])[i], function () { put(r.id); }, 'akp'); }))]);
    }

    function preview(el) {
      var a = A.ans, st = A.step, box = h('div', { cls: 'ak-pv' + (st === 'done' ? ' full' : '') }), inn = h('div', { cls: 'pvi' }), p = people(a), seq = c.seq = (c.seq || 0) + 1; box.appendChild(inn); el.appendChild(box);
      var ttl = function () { return A.title ? (st === 'title' ? cleanTitle(A.q) || a.title || '' : a.title || '') : c.guild(); };
      if (st !== 'done') {
        if (a.frame !== 'none') box.appendChild(h('div', { cls: 'ef', 'aria-hidden': 'true' }, [0, 1].map(function (i) { return h('div', { text: (a.frame_asset || [])[i] ? '我的圖' : nameOf(p[i]) || '選推角' }); }))); else box.className += ' nof';
        var draw1 = function () { if (document.body.contains(inn)) c.fit(inn, c.sketch(c.pig ? root.HelperPig.plain(blank(c.base())) : blank(c.base()), ttl())); }; c.S.watch.push(draw1); if (st === 'title') A.typing = function () { draw1(); hd.textContent = cleanTitle(A.q) || c.guild() || c.empty; };
        return;
      }
      var s = toStyle(a, c.base(), c.cards(), c.qq), note = h('span', { cls: 'pvn', role: 'status' });
      box.appendChild(h('button', { cls: 'pvb', type: 'button', 'aria-label': '看整張圖', on: { click: function () { c.zoom(s, ttl()); } } }));
      c.S.watch.push(function () { if (document.body.contains(inn) && !inn.querySelector('.real')) c.fit(inn, c.sketch(s, ttl())); });
      var pr = c.real(s, ttl()); if (!pr) return; note.textContent = '先看大概，真的圖正在畫…'; box.appendChild(note);
      pr.then(function (src) { if (seq !== c.seq || !document.body.contains(inn)) return; inn.innerHTML = ''; inn.appendChild(h('img', { cls: 'real', src: src, alt: '機器人畫的班表' })); if (note.parentNode) note.parentNode.removeChild(note); }, function () { note.textContent = '這是大概的樣子'; });
    }
    var hd = null;
    function view(root2) {
      if (!A) open(); A.typing = null;
      var L = steps(), i = L.indexOf(A.step), t = A.title ? A.ans.title || '' : c.guild(), q = h('div', { cls: 'ak-m' }), inp, ok;
      hd = h('h1', { text: t || c.empty, 'data-raw': t ? '1' : null });
      root2.appendChild(h('header', { cls: 'ak-top' }, [hd, h('span', { cls: 'ak-d' + (L.length > 4 ? ' five' : ''), role: 'img', 'aria-label': '第 ' + (i + 1) + ' 步，共 ' + L.length + ' 步' }, L.map(function (x, k) { return h('i', { cls: k <= i ? 'on' : '' }); })), h('button', { type: 'button', cls: 'lnk', text: '跳過', 'data-fk': 'akskip', on: { click: function () { keep(); c.leave(false); } } })]));
      var body = h('div', { cls: 'ak-b' }), pv = h('div', { cls: 'ak-l' + (A.step === 'done' ? ' end' : '') }); root2.appendChild(body); body.appendChild(pv); body.appendChild(q); preview(pv);
      var me = A.me ? h('p', { cls: 'ak-me', text: A.me, 'data-raw': '1' }) : null; if (me) q.appendChild(me);
      if (A.busy) q.appendChild(say('我看一下…')); else { var hh = heard(A.step); Q[A.step](q, hh); }
      if (i && !A.busy) q.appendChild(h('div', { cls: 'ak-n' }, [h('button', { cls: 'lnk', type: 'button', text: '回上一題', 'data-fk': 'akback', on: { click: function () { A.me = ''; go(L[i - 1]); } } }), A.step === 'done' ? null : h('button', { cls: 'lnk', type: 'button', text: '這題先不選', 'data-fk': 'akpass', on: { click: function () { A.me = ''; if (A.step !== 'title') delete A.ans[A.step]; next(); } } })]));
      else if (!A.busy) q.appendChild(h('div', { cls: 'ak-n' }, h('button', { cls: 'lnk', type: 'button', text: '這題先不選', 'data-fk': 'akpass', on: { click: function () { A.me = ''; if (A.step === 'title') A.ans.title = ''; else delete A.ans[A.step]; next(); } } })));
      var T = { title: ['群名', '好了'], chara: ['找其他人，或打暱稱', '選好了'], deco: ['想要別的也可以說', '選好了'], color: [c.qq ? '說說想要的感覺，例如海邊' : '也可以說「淡一點」', '畫出來'], done: [c.qq ? '例如：豬少一點、換成藍色' : '例如：花少一點、換成藍色', '送出'] }[A.step];
      inp = h('input', { type: 'text', maxlength: A.step === 'title' ? 30 : 200, autocomplete: 'off', enterkeyhint: 'send', 'aria-label': T[0], placeholder: T[0], value: A.step === 'title' && !A.q ? A.ans.title || '' : A.q, 'data-fk': 'akin', on: { input: function () { A.q = this.value; if (A.typing) A.typing(); } } });
      ok = h('button', { type: 'submit', id: 'askgo', text: T[1], disabled: A.busy, 'data-fk': 'akgo' });
      q.appendChild(h('form', { cls: 'ak-in', on: { submit: function (e) { e.preventDefault(); submit(); } } }, [inp, ok]));
    }
    return { view: view, open: open, on: function () { return !!A; }, state: function () { return A; } };
  }
  HelperLook.parse = parse; HelperLook.clean = clean; HelperLook.toStyle = toStyle; HelperLook.blank = blank; HelperLook.cleanTitle = cleanTitle; HelperLook.charas = charas; HelperLook.find = find; HelperLook.people = people; HelperLook.ROS = ROS; HelperLook.paint = paint; HelperLook.DECO = DECO;
  root.HelperLook = HelperLook;
})(typeof window !== 'undefined' ? window : globalThis);
