/* 聊天頁「/」查詢的介面：指令選單、最近用過、等圖時的骨架、多張圖的導覽、接續語法、分享。
   輸入「/」、送出「/」或訊息裡有圖才載（js/hi.js 的 view()）。樣式在 hi.html。清單來自 js/hicmd.js，跟後端同一份。
   ES5 風格、相容舊 iPad Safari。使用者打的字與圖名一律用 textContent。 */
import * as C from '/js/hicmd.js?v=b9c892a245';
/* 參數型態 → [列尾的名稱, 選好指令後的說明, 不填時看什麼（沒有＝一定要填）] */
var ARG = { who: ['名次', '名次 1～100 或玩家名字，不填＝自己', '看自己'], two: ['兩個名次', '兩個名次，例 83 90'], tier: ['段位', '段位，例 500', '不填'], page: ['頁數', '第幾頁，例 2', '第 1 頁'], unit: ['團體', '選一個團體'], song: ['歌曲', '歌名或編號'], card: ['卡片', '卡名或編號'], ev: ['期數', '期數或活動名稱', '看當期'], char: ['角色', '角色名字'], pool: ['卡池', '卡池名稱或編號', '不填'], lv: ['等級', '等級，例 32'], text: ['關鍵字', '關鍵字'], grow: ['稀有度', '稀有度，例 ★4'], month: ['月份', '月份，例 1月', '看這個月'] };
var UNITS = ['Leo/need', 'MORE MORE JUMP!', 'Vivid BAD SQUAD', 'Wonderlands×Showtime', '25時、Nightcord見。'];
var USUAL = ['活動', '榜線', '前百', '時速榜', '我的排名', '預測'], KEY = 'hi-recent';
var CMD = /^\/[^\n]{1,59}$/;
export var CONT = /^\s*[/／]\s*(下一頁|上一頁|只看\s*\S)/;

function norm(s) { s = String(s || ''); try { s = s.normalize('NFKC'); } catch (e) {} s = s.toLowerCase().replace(/\s+/g, ''); return C.simp ? C.simp(s) : s; }   // 簡體也認得
function slash(s) { return String(s || '').replace(/^\s*[/／]\s*/, '/').replace(/\s+$/, ''); }

/* 接續語法：把上一張圖的指令（spec.q、spec.next）跟新條件合併成完整指令；合不起來回原文 */
export function join(text, S) {
  var m = CONT.exec(text), q = S && slash(S.q), to = 0, jp = '', out = ''; if (!m || !S) return text;
  if (m[1].indexOf('只看') !== 0) {
    (S.next || []).forEach(function (n) { if (!out && n && String(n[0]).indexOf(m[1]) >= 0) out = n[1]; });
    if (!out && q) {
      var p = /\s*第\s*(\d{1,3})\s*頁/.exec(q), top = p ? null : /^\/前百\s+(\d)$/.exec(q), now = p ? +p[1] : top ? +top[1] : 1;
      to = now + (m[1] === '下一頁' ? 1 : -1); if (to < 1) return text;
      out = top ? '/前百 ' + to : p ? q.replace(p[0], ' 第' + to + '頁') : q + ' 第' + to + '頁';
    }
  } else if (q) {
    q = q.replace(/\s*第\s*\d{1,3}\s*頁/, '').replace(/\s+日服$/, function () { jp = ' 日服'; return ''; });
    out = q + ' ' + text.replace(/^\s*[/／]\s*只看\s*/, '').trim() + jp;
  }
  return CMD.test(out) ? out : text;
}

/* o：{ $, h, T, F, ic, store, touch, run(指令), edited(), jump(圖的元素), save(url, 檔名), charts() 載 js/hichart.js, big(清單, 第幾張) 交給母頁開全螢幕、沒有母頁回 false } */
export function createView(o) {
  var $ = o.$, h = o.h, T = o.T, F = o.F, box = $('cmdm'), txt = $('text');

  /* ---------- 清單 ---------- */
  function catOf(code, zone, own) {
    for (var l = C.CATS || [], i = 0; i < l.length; i++) if (l[i][2].split(' ').indexOf((zone ? 'z:' : '') + code) >= 0) return l[i][0];
    return own || '其他';
  }
  var ITEMS = [{ c: 'e83', d: '第 83 名的周回與走勢', a: 'e', k: '', g: catOf('rounds'), n: '第 83 名' }, { c: 'e83-90', d: '一段名次的比較', a: 'e', k: '', g: catOf('rounds'), n: '第 83～90 名' }];
  function add(x, zone, own) {
    var c = zone ? x[1] : String(x[1]).split(/[、,|]/)[0].replace(/^\//, '');
    ITEMS.push({ code: x[0], zone: zone, c: c, n: zone ? x[1] : x[2], d: zone ? '' : x[3], a: zone ? '' : x[0] === 'unit' ? 'unit' : x[4], k: zone ? x[2] : x[5], g: catOf(x[0], zone, own), ex: x[8] });
  }
  C.HI_CHARTS.forEach(function (x) { if (x[4] !== 'ranks') add(x); });
  (C.MORE_CHARTS || []).forEach(function (x) { add(x, false, x[7]); });
  C.ZONE_CHARTS.forEach(function (x) { add(x, true); });
  ITEMS.forEach(function (x) { x.cn = norm(x.c); x.kn = String(x.k || '').split('|').map(norm); x.dn = norm(x.n + ' ' + x.d); });
  var GROUPS = []; (C.CATS || []).forEach(function (x) { GROUPS.push(x[0]); }); ITEMS.forEach(function (x) { if (GROUPS.indexOf(x.g) < 0) GROUPS.push(x.g); });
  GROUPS = GROUPS.filter(function (g) { return ITEMS.some(function (x) { return x.g === g; }); });

  function find(q) {
    var k = norm(q), l = []; if (!k) return l;
    ITEMS.forEach(function (x, i) {
      var s = x.cn.indexOf(k) === 0 ? 4 : x.cn.indexOf(k) > 0 ? 3 : x.kn.some(function (w) { return w && (w.indexOf(k) >= 0 || (w.length > 1 && k.indexOf(w) === 0)); }) ? 2 : x.dn.indexOf(k) >= 0 ? 1 : 0;
      if (s) l.push([s + (x.cn === k ? 1 : 0), i, x]);
    });
    l.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; }); return l.map(function (x) { return x[2]; });
  }
  /* 指令名稱打完整、後面有空白：參數模式。名稱本身可以有空白，取最長的那個 */
  function param(s) {
    var best = null, low = s.toLowerCase();
    ITEMS.forEach(function (x) { if (x.a && x.a !== 'e' && low.indexOf(x.c.toLowerCase() + ' ') === 0 && (!best || x.c.length > best.c.length)) best = x; });
    return best;
  }

  /* ---------- 最近用過：只存在這台裝置 ---------- */
  function recent() { try { var l = JSON.parse(o.store('localStorage', KEY) || '[]'); return Array.isArray(l) ? l.filter(function (x) { return typeof x === 'string' && CMD.test(x); }).slice(0, 8) : []; } catch (e) { return []; } }
  function remember(v) {   // 一則回答結束：是「/」查詢、而且真的有圖才記
    var q = v.el.previousElementSibling, specs = (v.m.parts || []).filter(function (p) { return p.t === 'chart'; }).map(function (p) { return p.spec; });
    var c = v.m.state === 'done' && q && q._m ? slash((q._m.parts || []).map(function (p) { return p.text || ''; }).join('')) : ''; if (!CMD.test(c) || !specs.some(function (S) { return S && S.kind !== 'note' && S.kind !== 'help'; })) return;
    o.store('localStorage', KEY, JSON.stringify([c].concat(recent().filter(function (x) { return x !== c; })).slice(0, 8)));
  }

  /* ---------- 選單 ---------- */
  var sel = -1, rows = [], cat = '', raw = '', shut = '', list = null;
  txt.setAttribute('role', 'combobox'); txt.setAttribute('aria-autocomplete', 'list'); txt.setAttribute('aria-controls', 'cml'); txt.setAttribute('aria-expanded', 'false');
  function hide() { if (box.hidden) return; box.hidden = true; sel = -1; txt.setAttribute('aria-expanded', 'false'); txt.removeAttribute('aria-activedescendant'); }
  function put(s, a, b) { txt.value = s; o.edited(); txt.focus(); try { txt.setSelectionRange(a === undefined ? s.length : a, b === undefined ? s.length : b); } catch (e) {} }
  function send(c) { hide(); if (txt.value === raw) { txt.value = ''; o.edited(); } o.run(c); if (o.touch) txt.blur(); }
  function pick(r) {
    var x = r.x; if (r.go) { send(r.go); return; }
    if (x.a === 'e') { shut = '/' + x.c; put(shut, 2); hide(); return; }
    put('/' + x.c + ' '); menu(txt.value);
  }
  function row(b, d, end, r) {
    var i = rows.length, e = h('button', { type: 'button', role: 'option', id: 'cmo' + i, tabindex: '-1', 'aria-selected': 'false', on: { click: function () { pick(r); } } }, h('b', { translate: 'no' }, b), h('span', null, d || ''), end ? h('small', null, '＋' + T(end)) : o.ic('go'));
    r.el = e; rows.push(r); return e;
  }
  function item(x) { return row('/' + x.c, T(x.d || (x.zone ? '站上圖表' : '')), x.a && (x.a === 'e' ? '名次' : (ARG[x.a] || ['條件'])[0]), x.a ? { x: x } : { x: x, go: '/' + x.c }); }
  function head(t, more) { return h('p', { role: 'presentation' }, h('span', null, T(t)), more); }
  function mark(i) {
    if (rows[sel]) rows[sel].el.setAttribute('aria-selected', 'false'); sel = i;
    if (!rows[i]) { txt.removeAttribute('aria-activedescendant'); return; }
    var e = rows[i].el, a = e.getBoundingClientRect(), b = list.getBoundingClientRect(); e.setAttribute('aria-selected', 'true'); txt.setAttribute('aria-activedescendant', e.id);
    if (a.top < b.top) list.scrollTop -= b.top - a.top; else if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom;
  }
  function tabs() {
    var E = h('div', { 'class': 'cmt', role: 'group', 'aria-label': T('分類') });
    ['全部'].concat(GROUPS).forEach(function (g, i) { E.appendChild(h('button', { type: 'button', tabindex: '-1', 'aria-pressed': String((i ? g : '') === cat), on: { click: function () { var x = E.scrollLeft; cat = i ? g : ''; raw = null; menu(txt.value); box.firstChild.scrollLeft = x; } } }, T(g))); });
    return E;
  }
  function place() {   // 高度由可用空間決定：vh 不含鍵盤，不可靠。上面放不下、下面比較寬時往下開
    var B = box.parentNode.getBoundingClientRect(), up = B.top - document.querySelector('header').getBoundingClientRect().bottom - 16, down = $('app').getBoundingClientRect().bottom - B.bottom - 16, under = up < 260 && down > up;
    box.classList.toggle('dn', under); box.style.maxHeight = Math.max(140, Math.min(420, under ? down : up)) + 'px';
  }
  function menu(v) {
    var m = /^\s*[/／]\s*([^\n]*)$/.exec(v); if (!m) { hide(); return; }
    if (v === shut) return; shut = ''; if (v === raw && !box.hidden) return; raw = v;
    var s = m[1].replace(/^\s+/, ''), p = param(s), l = p ? [] : find(s), old = recent();
    while (box.firstChild) box.removeChild(box.firstChild); rows = []; sel = -1; txt.removeAttribute('aria-activedescendant');
    list = h('div', { 'class': 'cml', id: 'cml', role: 'listbox', 'aria-label': T('指令') });
    if (p) {
      var A = ARG[p.a] || ['', p.d], none = !s.slice(p.c.length).trim();
      list.appendChild(h('p', { 'class': 'cmp', role: 'presentation' }, h('b', { translate: 'no' }, '/' + p.c), h('span', null, T(A[1]))));
      if (none && p.a === 'unit') UNITS.forEach(function (u) { list.appendChild(row('/' + p.c + ' ' + u, '', '', { go: '/' + p.c + ' ' + u })); });
      else if (none) { if (A[2]) list.appendChild(row('/' + p.c, T(A[2]), '', { go: '/' + p.c })); if (p.ex && p.ex !== '/' + p.c) list.appendChild(row(p.ex, T('範例'), '', { go: p.ex })); }
    } else if (s.trim()) {
      l.forEach(function (x) { list.appendChild(item(x)); });
      if (!l.length) { var c = v; list.appendChild(row(F(T('用白話查：{0}'), s.trim()), '', '', { go: slash(c) })); }
    } else {
      box.appendChild(tabs());
      if (!cat && old.length) {
        list.appendChild(head('最近', h('button', { type: 'button', tabindex: '-1', on: { click: function () { o.store('localStorage', KEY, ''); raw = null; menu(txt.value); } } }, T('清除'))));
        old.slice(0, 5).forEach(function (c) { list.appendChild(row(c, '', '', { go: c })); });
      }
      if (!cat) {
        list.appendChild(head('常用'));
        USUAL.forEach(function (c) { var x = ITEMS.filter(function (y) { return y.c === c; })[0]; if (old.slice(0, 5).indexOf('/' + c) < 0) list.appendChild(row('/' + c, T(x ? x.d || x.n : ''), '', { go: '/' + c })); });
      }
      GROUPS.forEach(function (g) { if (cat && g !== cat) return; if (!cat) list.appendChild(head(g)); ITEMS.forEach(function (x) { if (x.g === g) list.appendChild(item(x)); }); });
    }
    box.appendChild(list); box.hidden = false; txt.setAttribute('aria-expanded', 'true'); place();
  }
  function key(e) {   // 回 true＝這一下由選單處理
    if (box.hidden) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!rows.length || e.shiftKey) return false; mark(sel < 0 ? (e.key === 'ArrowDown' ? 0 : rows.length - 1) : (sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length); }
    else if (e.key === 'Enter' && sel >= 0 && !e.shiftKey) pick(rows[sel]);   // 沒用方向鍵選過：照原文送出
    else if (e.key === 'Tab' && !e.shiftKey && rows.length) { var r = rows[Math.max(0, sel)]; put(r.x ? '/' + r.x.c + (r.x.a && r.x.a !== 'e' ? ' ' : '') : r.go); menu(txt.value); }
    else if (e.key === 'Escape') { shut = txt.value; hide(); }
    else return false;
    e.preventDefault(); e.stopPropagation(); return true;
  }
  box.addEventListener('mousedown', function (e) { e.preventDefault(); });   // 點選單不讓輸入框失焦，鍵盤才不會收起
  txt.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== txt) hide(); }, 200); });
  document.addEventListener('click', function (e) { if (!box.hidden && e.target.isConnected !== false && !box.parentNode.contains(e.target)) hide(); });
  window.addEventListener('resize', function () { if (!box.hidden) place(); }); if (window.visualViewport) visualViewport.addEventListener('resize', function () { if (!box.hidden) setTimeout(place, 0); });

  /* ---------- 等圖時的骨架 ---------- */
  function names(text) {   // 會畫哪幾張：跟後端同一份解析
    var p = null, l; try { p = C.parseCommand(text); } catch (e) {}
    if (!p || p.help || p.error) return [T(p && p.help ? '指令一覽' : '圖表')];
    l = (p.jobs || []).map(function (j) {
      var x = ITEMS.filter(function (y) { return y.code === (j.chart === 'zone' ? j.zone : j.chart) && !!y.zone === (j.chart === 'zone'); })[0], n = x ? T(x.n) : j.chart === 'ranks' ? T('名次範圍比較') : T('圖表');
      return n + (/^\d{1,3}$/.test(j.who || '') && !j.who2 ? ' ' + F(T('第 {0} 名'), j.who) : '');
    });
    return l.length ? l.slice(0, 12) : [T('圖表')];
  }
  function wait(v, text) {
    if (!v.live || v.ske) return;
    var l = names(text), E = h('div', { 'class': 'skw' }); v.ske = { l: l, el: E }; v.all = l.length; v.el.insertBefore(E, v.tail);
    v.ske.t = setTimeout(function () { if (v.ske) v.ske.el.appendChild(h('p', null, T('即時資料較慢，仍在查詢'))); }, 8000);
    sync(v, []);
  }
  function bones(t) {
    var E = h('div', { 'class': 'ske', 'aria-hidden': 'true', translate: 'no' }, h('b', null, t), h('div', null, h('i'), h('i')));
    for (var i = 0; i < 5; i++) E.appendChild(h('i')); return E;
  }
  /* 每次重畫後叫一次：收到幾張就少幾個骨架；兩張以上才有導覽 */
  function sync(v, specs) {
    var k = v.ske, left = k && v.live ? k.l.slice(specs.length) : [];
    if (k && !left.length) { clearTimeout(k.t); if (k.el.parentNode) k.el.parentNode.removeChild(k.el); if (!v.live) v.ske = null; }
    else if (k && k.n !== left.length) {
      k.n = left.length; Array.prototype.slice.call(k.el.querySelectorAll('.ske,.more')).forEach(function (x) { k.el.removeChild(x); }); var slow = k.el.firstChild;
      left.slice(0, 3).forEach(function (t) { k.el.insertBefore(bones(t), slow); }); if (left.length > 3) k.el.insertBefore(h('p', { 'class': 'more' }, F(T('共 {0} 張'), k.l.length)), slow);
    }
    var l = specs.map(function (S) { return T(S.title || '圖表') + (S.head && S.head.rank ? ' ' + F(T('第 {0} 名'), S.head.rank) : ''); }).concat(left), id = specs.length + '|' + l.join('|');
    if (l.length < 2) { if (v.nav) { v.el.removeChild(v.nav); v.nav = null; } return; }
    if (v.nav && v.nav._id === id) return;
    var N = h('nav', { 'class': 'chn', 'aria-label': T('這則的圖'), translate: 'no' }), x = v.nav ? v.nav.scrollLeft : 0; N._id = id;
    l.forEach(function (t, i) { N.appendChild(h('button', { type: 'button', disabled: i >= specs.length, on: { click: function () { var f = v.body.querySelectorAll('.chw')[i]; if (f) o.jump(f); } } }, h('b', null, i + 1), t)); });
    if (v.nav) v.el.replaceChild(N, v.nav); else v.el.insertBefore(N, v.body); v.nav = N; N.scrollLeft = x; spot();
  }
  /* 最後一則還沒看到的下一張圖；沒有回 null。「還有 N 張」按了就去那張 */
  function next() {
    var N = [].slice.call(document.querySelectorAll('.chn')).pop(), L = $('log').getBoundingClientRect(), f, i; if (!N || N.parentNode.nextElementSibling) return null;
    for (f = N.parentNode.querySelectorAll('.chw'), i = 0; i < f.length; i++) if (f[i].getBoundingClientRect().top - L.top > L.height - 60) return f[i];
    return null;
  }
  /* 導覽標出正在看的那張；「回到最新」寫還有幾張 */
  var due = 0;
  function spot() {
    if (due) return; due = requestAnimationFrame(function () {
      due = 0; var L = $('log').getBoundingClientRect(), D = $('down'), rest = 0;
      Array.prototype.forEach.call(document.querySelectorAll('.chn'), function (N) {
        var f = N.parentNode.querySelectorAll('.chw'), on = 0, i; rest = 0;
        for (i = 0; i < f.length; i++) { var t = f[i].getBoundingClientRect().top - L.top; if (t < 120) on = i; if (t > L.height - 60) rest++; }
        if (N.parentNode.nextElementSibling) rest = 0;
        if (N._on === on) return; N._on = on;
        for (i = 0; i < N.children.length; i++) if (i === on) N.children[i].setAttribute('aria-current', 'true'); else N.children[i].removeAttribute('aria-current');
        var c = N.children[on]; if (c.offsetLeft < N.scrollLeft || c.offsetLeft + c.offsetWidth > N.scrollLeft + N.clientWidth) N.scrollLeft = c.offsetLeft - 16;
      });
      var s = D.querySelector('span'), t = rest ? F(T('還有 {0} 張'), rest) : ''; if ((s ? s.textContent : '') === t) return;
      if (!s) D.insertBefore(s = h('span', { translate: 'no' }), D.firstChild); s.textContent = t; D.classList.toggle('n', !!t);
    });
  }

  function last() {   // 這個對話最近一張能重畫的圖
    var l = $('msgs').children, i, k, p; for (i = l.length - 1; i >= 0; i--) for (p = (l[i]._m && l[i]._m.parts) || [], k = p.length - 1; k >= 0; k--) if (p[k].t === 'chart' && p[k].spec && (p[k].spec.q || p[k].spec.next) && !/^(note|help)$/.test(p[k].spec.kind)) return p[k].spec;
    return null;
  }
  function zoom(el) {   // 同一則的圖可以左右換：最多 12 張、每張 20 MB
    var a = el; while (a && a.tagName !== 'ARTICLE') a = a.parentNode;
    var l = Array.prototype.filter.call((a || el.parentNode).querySelectorAll('.cht'), function (x) { return x._blob && x._blob.size <= 20971520; }), i = l.indexOf(el); if (i < 0) return;
    if (i > 11) { l = l.slice(i - 11); i = 11; } l = l.slice(0, 12).map(function (x) { return { blob: x._blob, name: x._name || '' }; });
    if (!o.big(l, i)) o.charts().then(function (m) { m.viewer(l, i, { tr: T, save: o.save, share: share }); });
  }

  /* ---------- 分享圖片：要在按下的當下同步呼叫 ---------- */
  function tip(t) { var e = h('div', { 'class': 'tip', role: 'status' }, T(t)); $('dock').appendChild(e); setTimeout(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 2200); }
  function share(blob, name) {
    name = String(name || 'chart').replace(/\.png$/, '').replace(/[\\/:*?"<>|\s]+/g, '_') + '.png';
    var keep = function () { var u = URL.createObjectURL(blob); o.save(u, name); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }, f = null;
    try { f = new File([blob], name, { type: 'image/png' }); } catch (e) {}
    try { if (f && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function (e) { if (e && e.name !== 'AbortError') keep(); }); return; } } catch (e) {}
    try { navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]).then(function () { tip('已複製圖片'); }, keep); } catch (e) { keep(); }
  }
  return { menu: menu, hide: hide, key: key, wait: wait, sync: sync, spot: spot, next: next, share: share, remember: remember, join: function (t) { return CONT.test(t) ? join(t, last()) : t; }, zoom: zoom };
}
