/* helper.html 與 qq.html 最先載的一小支（要放在其他程式檔之前）：
   1. 後面有程式檔沒載到（網路斷、部署到一半、舊快取）時，不要永遠停在「載入中」：說是哪個檔、給一顆重新整理。
      只認 script 的載入失敗事件，而且畫面還沒畫出來才蓋；檔名記在 HelperMiss，頁面自己出錯時拿來說原因。
   2. HelperErr.read(e, cn)：把後端的錯誤回應拆成兩頁共用的幾塊（白話的句子、要補傳的檔、小字的代碼）。cn＝要簡體。
      機器人的錯誤回應可以多帶 code（固定的英文代碼，例如 host_mixed、part_failed）與 files（要補傳的檔名）；沒帶就照舊。
      機器人多了新的固定代碼時，句子加在下面的 SAY，兩頁一起生效 */
(function (root) {
  'use strict';
  var doc = root.document;
  if (doc && root.addEventListener) root.addEventListener('error', function (e) {
    var t = e && e.target, a, old, n, p, b, cn;
    if (!t || t.tagName !== 'SCRIPT' || !t.src) return;
    n = String(t.src).split('?')[0].split('/').pop(); root.HelperMiss = n;
    a = doc.getElementById('app'); old = a && a.hasAttribute('aria-busy') && a.children.length === 1 && a.firstElementChild; if (!old || old.tagName !== 'P') return;
    cn = /Hans/.test(doc.documentElement.lang || ''); p = doc.createElement('p'); b = doc.createElement('button');
    p.className = old.className; p.setAttribute('role', 'alert'); p.textContent = cn ? '有文件没加载到（' + n + '），可能是网络断了。连上网络后刷新一次' : '有檔案沒載到（' + n + '），可能是網路斷了。連上網路後重新整理一次';
    b.type = 'button'; b.className = cn ? 'go' : 'btn pri'; b.textContent = cn ? '刷新' : '重新整理'; b.onclick = function () { root.location.reload(); };
    a.textContent = ''; a.appendChild(p); p.appendChild(doc.createElement('br')); p.appendChild(doc.createElement('br')); p.appendChild(b);
  }, true);

  function fileList(a) { return (typeof a === 'string' ? [a] : Array.isArray(a) ? a : []).filter(function (x) { return typeof x === 'string' && /^[\w.\-]{1,60}$/.test(x); }).slice(0, 8); }
  /* 機器人沒接住的例外原文（AttributeError: module 'x' has no attribute 'Y'）：只留類別、模組與名字，不整句照登 */
  function pyErr(c) {
    var m = /^([A-Za-z_]*(?:Error|Exception))\b/.exec(c), q; if (!m) return null;
    q = /module '([\w.]{1,40})' has no attribute '(\w{1,40})'/.exec(c); if (q) return { n: m[1] + ' ' + q[1] + '.' + q[2], f: q[1] };
    q = /cannot import name '(\w{1,40})' from '([\w.]{1,40})'/.exec(c); if (q) return { n: m[1] + ' ' + q[2] + '.' + q[1], f: q[2] };
    q = /No module named '([\w.]{1,40})'/.exec(c); if (q) return { n: m[1] + ' ' + q[1], f: q[1] };
    q = /^\w+: '?([\w.]{1,40})'?$/.exec(c); return { n: m[1] + (q ? ' ' + q[1] : ''), f: '' };
  }
  var SAY = [{
    bot_redirect: '機器人回應異常，等一下再試', bridge_unavailable: '機器人暫時沒辦法驗證網頁，請告訴機器人管理員', server_error: '網站出了點問題，等一下再試', bad_origin: '請從 project-sekai-center.com 打開這一頁',
    host_mixed: '機器人主機上的檔案新舊混在一起，請機器人管理員把整包重新上傳', part_failed: '這一頁有一部分機器人沒讀出來，請機器人管理員看一下機器人的記錄',
    _500: '機器人有回應但出錯了（500），請告訴機器人管理員', _py: '機器人的程式出錯了，可能有檔案沒傳齊，請機器人管理員把整包重新上傳', _page: '機器人回的資料這一頁讀不懂，機器人和網站的版本可能不一致。重新整理一次；還是一樣的話請告訴機器人管理員', _sure: '要補傳的檔：', _maybe: '可能要補傳：'
  }, {
    server_error: '网站出错了，等一下再试', bad_origin: '请从本站的网页操作', host_mixed: '机器人主机上的文件新旧混在一起，请告诉管理员把整包重新上传', part_failed: '有一部分数据机器人没读出来，请告诉管理员',
    _500: '机器人有回应但出错了（500），请告诉管理员', _py: '机器人的程序出错了，可能有文件没传齐，请告诉管理员', _page: '机器人回的数据这一页读不懂，机器人和网页的版本可能不一致。刷新一次；还是一样的话请告诉管理员', _sure: '要补传的文件：', _maybe: '可能要补传：'
  }];
  function own(o, k) { return k.charAt(0) !== '_' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : ''; }
  /* e＝{ code, status, msg, body }，或頁面自己丟的 Error。
     回 c 代碼原文、k 固定代碼、hi 比後端附的說明優先的句子、lo 後端沒附說明時才用的句子、files 要補傳的檔（機器人自己說的，或從例外猜的）、
     zh 代碼本身是不是一句中文、up 機器人主機回的狀態碼、st 狀態碼、note 小字 */
  function read(e, cn) {
    e = e || {}; var T = SAY[cn ? 1 : 0];
    if (e instanceof Error) return { c: '', k: '', hi: T._page, lo: '', files: '', zh: false, up: 0, st: 0, note: String(e.name || 'Error') + ' ' + String(e.message || '').slice(0, 90) };
    var c = String(e.code || ''), b = e.body && typeof e.body === 'object' ? e.body : {}, k = typeof b.code === 'string' && /^[a-z][a-z0-9_]{1,39}$/.test(b.code) ? b.code : '', F = fileList(b.files || b.need || b.missing), sure = F.length > 0,
      py = pyErr(c), zh = /[^\x00-\x7f]/.test(c), up = +b.upstream || 0, st = up || e.status || 0;
    if (!sure && py && /^[a-z][a-z0-9]*_[a-z0-9_]+$/.test(py.f)) F = [py.f + '.py'];
    return { c: c, k: k, hi: c === 'bot_gateway_error' && up === 500 ? T._500 : own(T, c), lo: own(T, k) || (py ? T._py : ''), files: F.length ? (sure ? T._sure : T._maybe) + F.join('、') : '', zh: zh, up: up, st: st,
      note: [k || (py ? py.n : zh ? '' : c.slice(0, 40)), st || ''].filter(Boolean).join(' ') };
  }
  root.HelperErr = { read: read };
})(typeof window !== 'undefined' ? window : globalThis);
