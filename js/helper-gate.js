/* 沒帶連結打開設定頁時的入口：先選 QQ 或 Discord，兩邊各自的版面。
   圖樣是兩家的官方標誌（商標屬於騰訊與 Discord），只用來標示平台，不改形狀。
   HelperGate.show(el, { dc: 重新找伺服器, go: 打開貼上的連結, pig: 小豬圖網址 }) */
(function () {
  'use strict';
  var LOGO = {
    qq: 'M21.395 15.035a39.548 39.548 0 0 0-.803-2.264l-1.079-2.695c.001-.032.014-.562.014-.836C19.526 4.632 17.351 0 12 0S4.474 4.632 4.474 9.241c0 .274.013.804.014.836l-1.08 2.695a38.97 38.97 0 0 0-.802 2.264c-1.021 3.283-.69 4.643-.438 4.673.54.065 2.103-2.472 2.103-2.472 0 1.469.756 3.387 2.394 4.771-.612.188-1.363.479-1.845.835-.434.32-.379.646-.301.778.343.578 5.883.369 7.482.189 1.6.18 7.14.389 7.483-.189.078-.132.132-.458-.301-.778-.483-.356-1.233-.646-1.846-.836 1.637-1.384 2.393-3.302 2.393-4.771 0 0 1.563 2.537 2.103 2.472.251-.03.581-1.39-.438-4.673zM12.662 4.846c.039-1.052.659-1.878 1.385-1.846s1.281.912 1.242 1.964c-.039 1.051-.659 1.878-1.385 1.846s-1.282-.912-1.242-1.964zM9.954 3c.725-.033 1.345.794 1.384 1.846.04 1.052-.517 1.931-1.242 1.963-.726.033-1.346-.794-1.385-1.845C8.672 3.912 9.228 3.033 9.954 3zM7.421 8.294c.194-.43 2.147-.908 4.566-.908h.026c2.418 0 4.372.479 4.566.908a.14.14 0 0 1 .014.061c0 .031-.01.059-.026.083-.163.238-2.333 1.416-4.553 1.416h-.026c-2.221 0-4.39-1.178-4.553-1.416a.136.136 0 0 1-.014-.144zm10.422 8.622c-.22 3.676-2.403 5.987-5.774 6.021h-.137c-3.37-.033-5.554-2.345-5.773-6.021-.081-1.35.001-2.496.147-3.43.318.063.638.122.958.176v3.506s1.658.334 3.318.103v-3.225c.488.027.96.04 1.406.034h.025c1.678.021 3.714-.204 5.683-.594.146.934.227 2.08.147 3.43zM10.48 5.804c.313-.041.542-.409.508-.825-.033-.415-.314-.72-.629-.679-.313.04-.541.409-.508.824.034.417.315.72.629.68zM14.479 5.156c.078.037.221.042.289-.146.035-.095.025-.165-.009-.214-.023-.033-.133-.118-.371-.176-.904-.22-1.341.384-1.405.499-.04.072-.012.176.056.227.067.051.139.037.179-.006.58-.628 1.21-.208 1.261-.184z',
    dc: 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z'
  };
  var LAST = 'helper-plat';
  function get() { try { return localStorage.getItem(LAST) || ''; } catch (e) { return ''; } }
  function put(v) { try { localStorage.setItem(LAST, v); } catch (e) {} }
  function el(tag, cls, kids, at) {
    var e = document.createElement(tag); if (cls) e.className = cls;
    (kids == null ? [] : Array.isArray(kids) ? kids : [kids]).forEach(function (k) { if (k == null) return; e.appendChild(typeof k === 'object' ? k : document.createTextNode(String(k))); });
    for (var a in at || {}) if (a === 'on') e.addEventListener('click', at.on); else e.setAttribute(a, at[a]);
    return e;
  }
  function logo(k, cls) { var s = el('span', 'hg-logo ' + (cls || ''), null, { 'aria-hidden': 'true' }); s.innerHTML = '<svg viewBox="0 0 24 24" focusable="false"><path fill="currentColor" d="' + LOGO[k] + '"/></svg>'; return s; }
  function linkOf(t) {   // 只收本站的設定連結；其他網址不開
    var m = /#(?:.*&)?t=([A-Za-z0-9_.%~-]{20,4000})/.exec(String(t || '').trim()); return m ? m[1] : '';
  }
  function show(root, o) {
    o = o || {};
    var L = { qq: 'zh-Hans', dc: 'zh-Hant' };
    function draw(k) {
      root.innerHTML = ''; root.removeAttribute('aria-busy'); document.documentElement.lang = L[k] || 'zh-Hant';
      var v = k === 'qq' ? qq() : k === 'dc' ? dc() : pick(); root.appendChild(v);
      window.scrollTo(0, 0); var f = v.querySelector('h1'); if (f) { f.tabIndex = -1; try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
    }
    function choose(k) { put(k); draw(k); }
    function pig(n, cls) { return o.pig ? el('img', cls, null, { src: o.pig(n), alt: '', width: 96, height: 90 }) : null; }

    /* ---- 選平台 ---- */
    function pick() {
      var last = get();
      function one(k, name, sub) {
        return el('button', 'hg-one ' + k, [logo(k), el('b', '', name), el('span', 'hg-sub', sub), last === k ? el('em', '', k === 'qq' ? '上次选的' : '上次選的') : null], { type: 'button', on: function () { choose(k); } });
      }
      return el('div', 'hg', [el('div', 'hg-top', [pig('pig', 'hg-pig'), el('h1', '', '你在哪裡用機器人？'), el('p', '', '選一個，兩邊的班表是同一份')]),
        el('div', 'hg-two', [one('qq', 'QQ', 'QQ 群'), one('dc', 'Discord', 'Discord 伺服器')])]);
    }
    function other(k, t) { return el('button', 'hg-swap', [logo(k), t], { type: 'button', on: function () { choose(k); } }); }
    function paste(t, ph, bad, go) {
      var i = el('input', '', null, { type: 'text', inputmode: 'url', autocomplete: 'off', placeholder: ph, 'aria-label': t }), e = el('p', 'hg-err', '', { role: 'alert' });
      function run() { var x = linkOf(i.value); if (!x) { e.textContent = bad; i.focus(); return; } e.textContent = ''; if (o.go) o.go(x); }
      i.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.isComposing) run(); });
      return el('div', 'hg-paste', [el('b', '', t), el('div', 'hg-row', [i, el('button', '', go, { type: 'button', on: run })]), e]);
    }

    /* ---- QQ：簡體、上方藍條、步驟是聊天泡泡，下面兩張大卡 ---- */
    function qq() {
      function say(me, t) { return el('div', 'hq-msg' + (me ? ' me' : ''), [me ? null : pig('pig-ball', 'hq-av'), el('span', '', t)]); }
      function card(n, t, s, cmd) { return el('div', 'hq-card', [pig(n, ''), el('b', '', t), el('span', '', s), el('code', '', cmd)]); }
      return el('div', 'hq', [el('header', '', [logo('qq'), el('h1', '', 'QQ 群'), other('dc', '换成 Discord')]),
        el('main', '', [el('section', 'hq-chat', [say(true, '@菜根 /网页'), say(false, '点开就能报班、看班表、查排名'), say(true, '@菜根 /布置'), say(false, '设置链接私聊给你了')]),
          el('div', 'hq-cards', [card('magic-pig', '成员', '报班、班表、排名', '/网页'), card('chef-pig', '管理员', '推角、配色、报班规则', '/布置')]),
          paste('已经有链接了', '贴在这里', '这个不是机器人给的链接', '打开'), el('a', 'hq-demo', '先看示范', { href: '?demo=qq' })])]);
    }

    /* ---- Discord：深色側欄列出三隻機器人，右邊是登入與指令 ---- */
    function dc() {
      var bots = [['pig', '豬圈好多豬豬', '/豬圈 設定'], ['cat', '小幫手', '/小幫手 設定'], ['old', '菜根', '/我的 網頁']], sel = 'pig', side = el('nav', 'hd-side', null, { 'aria-label': '機器人' }), body = el('main', '');
      function fill() {
        side.innerHTML = ''; side.appendChild(el('div', 'hd-name', [logo('dc'), 'Discord']));
        bots.forEach(function (b) { side.appendChild(el('button', 'hd-bot' + (b[0] === sel ? ' on' : ''), [el('i', b[0], b[1].charAt(0)), b[1]], { type: 'button', 'aria-pressed': b[0] === sel ? 'true' : 'false', on: function () { sel = b[0]; fill(); } })); });
        side.appendChild(other('qq', '換成 QQ'));
        var b = bots.filter(function (x) { return x[0] === sel; })[0]; body.innerHTML = '';
        [el('h1', '', b[1]), el('div', 'hd-chat', [el('i', b[0], b[1].charAt(0)), el('div', '', [el('b', '', '在伺服器裡打'), el('code', '', b[2]), el('span', '', '' + (sel === 'old' ? '點跳出來的連結' : '按跳出來的「設定頁」') + '，只有你看得到')])]),
          el('button', 'hd-login', [logo('dc'), '找我的伺服器'], { type: 'button', on: function () { if (o.dc) o.dc(); } }), el('p', 'hd-note', o.note || '用 Discord 登入，直接列出你的伺服器', { role: 'status' }),
          paste('已經有連結了', '貼在這裡', '這個不是機器人給的連結', '打開'), el('a', 'hd-demo', '先看示範', { href: sel === 'pig' ? '?demo=pig' : '?demo=1' })].forEach(function (x) { body.appendChild(x); });
      }
      fill(); return el('div', 'hd', [side, body]);
    }
    draw(o.at || '');
  }
  window.HelperGate = { show: show, linkOf: linkOf };
})();
