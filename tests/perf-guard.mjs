// 守門：載入速度的幾個修正不要退回去（2026/12 效能檢查的 s-perf-2、3、7、9）。不需要瀏覽器。
// 用法：node tests/perf-guard.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
let fail = 0;
const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fail++; };
const read = p => readFileSync(p, 'utf8');
const sha = buf => createHash('sha256').update(buf).digest('hex').slice(0, 10);

// ---- 一、js/overlay.js 的 markToast：不是 toast 的 role=status 只問一次樣式 ----
// 以前 DOM 每動一下就對全頁每個 [role=status] 再問一次 getComputedStyle（開站時每一格都問），是開站頭幾秒主執行緒最大的一筆。
{
  const src = read('js/overlay.js'), a = src.indexOf('let notToast'), b = src.indexOf('function vis(');
  const body = a > 0 && b > a ? src.slice(a, src.lastIndexOf('/*', b)) : '';
  let asked = 0;
  const mk = (pos, o) => Object.assign({ pos, attrs: {}, matches: () => false, closest: () => null, setAttribute(k, v) { this.attrs[k] = v; } }, o);
  const els = [mk('static'), mk('relative'), mk('fixed'), mk('fixed', { matches: () => true }), mk('fixed', { closest: () => ({}) })];
  const doc = { querySelectorAll: () => els.filter(e => !e.attrs['data-ov']) };
  const gcs = el => { asked++; return { position: el.pos }; };
  let api = null;
  try { api = new Function('document', 'getComputedStyle', body + '\nreturn { markToast, toastRecheck };')(doc, gcs); } catch (e) { console.log('     （取不出 markToast：' + e.message + '）'); }
  if (!api) ok(false, 'js/overlay.js 的 markToast／toastRecheck 取得出來');
  else {
    api.markToast();
    ok(els[2].attrs['data-ov'] === 'toast' && !els[0].attrs['data-ov'] && !els[3].attrs['data-ov'] && !els[4].attrs['data-ov'], 'markToast：固定在畫面上的 role=status 標成 toast，語言提示與模組內部的不標');
    const first = asked; for (let i = 0; i < 50; i++) api.markToast();
    ok(first > 0 && asked === first, 'markToast：看過的元素之後 50 次都不再問樣式（第一次 ' + first + ' 次，之後 ' + (asked - first) + ' 次）');
    const late = mk('fixed'); els.push(late); api.markToast();
    ok(late.attrs['data-ov'] === 'toast' && asked === first + 1, 'markToast：新插入的元素照常檢查一次');
    els[0].pos = 'fixed'; api.markToast();
    const before = !els[0].attrs['data-ov']; api.toastRecheck(); api.markToast();
    ok(before && els[0].attrs['data-ov'] === 'toast', 'markToast：事後才變 fixed 的，整批重看（toastRecheck）後會標到');
    ok(/setInterval\(\(\) => \{ if \(!document\.hidden\) \{ toastRecheck\(\);/.test(src) && /new MutationObserver\(\(\) => \{ toastRecheck\(\);/.test(src), 'js/overlay.js：每秒輪詢與 <html> class 變動時會整批重看');
  }
}

// ---- 二、css/polish.css：上線的是去註解的 css/polish.min.css ----
{
  const htmls = readdirSync('.').filter(f => f.endsWith('.html')).concat(existsSync('templates') ? readdirSync('templates').filter(f => f.endsWith('.html')).map(f => 'templates/' + f) : []);
  const direct = htmls.filter(f => /<link[^>]+href="[^"]*css\/polish\.css/.test(read(f)));
  const used = htmls.filter(f => /<link[^>]+href="[^"]*css\/polish\.min\.css\?v=[0-9a-f]+"/.test(read(f)));
  ok(!direct.length, '沒有頁面直接 <link> 帶註解的 css/polish.css' + (direct.length ? '：' + direct.join('、') + '（改成 css/polish.min.css）' : ''));
  ok(used.length >= 14 && used.includes('app.html'), 'css/polish.min.css 掛在 ' + used.length + ' 個頁面上（含 app.html）');
  if (!existsSync('css/polish.min.css')) ok(false, 'css/polish.min.css 存在（python3 tools/build-css.py 產生）');
  else {
    const src = readFileSync('css/polish.css'), min = read('css/polish.min.css');
    const m = /^\/\*! src=([0-9a-f]+) \*\/\n/.exec(min);
    ok(!!m && m[1] === sha(src), 'css/polish.min.css 是由目前的 css/polish.css 產生的（檔頭雜湊相符；不符請跑 python3 tools/build-css.py）');
    // 去掉註解（字串裡的不算）與所有空白後，兩份要一模一樣：產出的檔只少了註解與空白
    const flat = s => s.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\/\*[\s\S]*?\*\//g, (x, q) => q || '').replace(/\s+/g, '');
    ok(flat(src.toString('utf8')) === flat(min), 'css/polish.min.css 的內容＝原始檔去掉註解與空白（規則、順序一個字都沒少）');
    ok(!/\/\*(?!! src=)/.test(min), 'css/polish.min.css 裡沒有註解');
  }
}

// ---- 三、省流量模式／2G：開站閒置時不預載小幫手、更新紀錄、成員、教學資料 ----
{
  const s = read('js/app.js'), a = s.indexOf('const idle0 = window.requestIdleCallback'), seg = a > 0 ? s.slice(a, a + 6000) : '';
  ok(/lite = !!\(nc && \(nc\.saveData \|\| \/2g\/\.test\(nc\.effectiveType \|\| ''\)\)\)/.test(seg), 'js/app.js：開站預載會看 navigator.connection 的 saveData 與 2g');
  ok(/const idle = fn => \{ if \(lite\) liteQ\.push\(fn\); else idle0\(fn\); \};/.test(seg) && /liteEv\.forEach\(e => addEventListener\(e, liteGo/.test(seg), 'js/app.js：省流量時四個預載排到第一次碰畫面或按鍵之後');
  for (const w of ['this.loadHelp()', 'this.loadSyslog()', 'this.loadDisc()', 'tutLoad']) ok(new RegExp('idle\\((\\(\\) => (setTimeout\\(\\(\\) => )?)?' + w.replace(/[().]/g, '\\$&')).test(seg), 'js/app.js：' + w + ' 走 idle()（會被省流量模式延後），沒有另外直接呼叫');
  ok(/if \(p === 'tut' && this\._tutLoad\) this\._tutLoad\(\);/.test(s) && /lite && this\._readUrl\(\)\.page === 'tut'/.test(seg), 'js/app.js：省流量模式進教學頁（或直接開教學頁）會補載教學資料');
  const g = read('js/gx.js'), t = g.indexOf('function tplBoot'), tb = g.slice(t, g.indexOf('function modalWarm', t));
  ok(tb.indexOf("c.saveData || /2g/.test(c.effectiveType || '')") > 0 && tb.indexOf('c.saveData') < tb.indexOf('idle(modalWarm'), 'js/gx.js：省流量模式不閒置預抓頁面模板與彈窗模板');
}

// ---- 四、首頁賀圖：不要拿大圖縮著顯示 ----
{
  const m = /<figure class="pk-art">\s*<img src="\/(img\/[^"?]+)(?:\?v=([0-9a-f]+))?" width="(\d+)"/.exec(read('app.html'));
  if (!m) ok(false, 'app.html 的首頁賀圖（.pk-art img）找得到');
  else {
    const kb = existsSync(m[1]) ? statSync(m[1]).size / 1024 : -1;
    ok(kb > 0 && kb <= 30, '首頁賀圖 ' + m[1] + ' ' + kb.toFixed(1) + ' KB（上限 30；顯示最大 180px，兩倍螢幕 360px 就夠）');
    ok(+m[3] <= 400, '首頁賀圖的寬度屬性 ' + m[3] + '（不超過 400）');
    ok(!!m[2] && kb > 0 && m[2] === sha(readFileSync(m[1])), '首頁賀圖的 ?v= 戳記跟檔案內容相符（走長快取；換圖要一起換戳記）');
  }
}

// ---- 五、數字字型 Num Mono：本站自己發的子集，不再向外站抓整份字型 ----
{
  const css = read('css/polish.css'), m = /@font-face\{font-family:'Num Mono';[^}]*\}/.exec(css), f = m ? m[0] : '';
  const u = /src:url\(([^)]+)\) format\('woff2'\)/.exec(f);
  ok(!!u && !/^https?:|^\/\//.test(u[1]), 'Num Mono 的字型檔在本站（' + (u ? u[1] : '找不到 @font-face') + '）');
  const file = u ? 'css/' + u[1].split('?')[0] : '', kb = file && existsSync(file) ? statSync(file).size / 1024 : -1;
  ok(kb > 3 && kb <= 8, 'Num Mono 子集 ' + file + ' ' + kb.toFixed(1) + ' KB（3～8 KB；整份拉丁字型是 31 KB，太小則可能掉了可變字重）');
  ok(/font-weight:400 800/.test(f) && /unicode-range:U\+0025,U\+002B-002F,U\+0030-003A,U\+2212\}/.test(f), 'Num Mono 的字重範圍與 unicode-range 沒變（子集就是照這個範圍切的，改了要重切：tools/build-fonts.py --num-mono）');
  ok(existsSync('css/num-mono-OFL.txt') && /SIL Open Font License/i.test(read('css/num-mono-OFL.txt')), '字型授權全文跟著字型檔一起放（css/num-mono-OFL.txt）');
}

// ---- 六、js/gx.js：閒置預抓的模板沒抓到要能再試 ----
{
  const g = read('js/gx.js'), a = g.indexOf('function modalWarm()'), b = g.indexOf('\n}\n', a);
  const want = ['templates/m-a.html?v=1', 'templates/m-b.html?v=2'], tplGot = new Set(), calls = [];
  let down = true;
  const win = { __dcRootName: () => 'Root', __dcTemplateSource: () => want.map(u => '<sc-tpl src="' + u + '">').join(''), __dcTpl: {} };
  const fetchFake = u => { calls.push(u); return u === want[1] && down ? Promise.reject(new Error('offline')) : Promise.resolve({ ok: true, text: () => Promise.resolve('<b>' + u + '</b>') }); };
  let fn = null; try { fn = new Function('window', 'fetch', 'tplGot', g.slice(a, b + 2) + '\nreturn modalWarm;')(win, fetchFake, tplGot); } catch (e) {}
  if (!fn) ok(false, 'js/gx.js 的 modalWarm 取得出來');
  else {
    fn(); await new Promise(r => setTimeout(r, 20));
    const first = calls.length; down = false; fn(); await new Promise(r => setTimeout(r, 20));
    ok(first === 2 && calls.length === 3 && calls[2] === want[1] && win.__dcTpl[want[0]] && win.__dcTpl[want[1]], 'modalWarm：沒抓到的那個下一輪會再抓，抓到的不重抓（共 ' + calls.length + ' 次請求）');
    fn(); ok(calls.length === 3, 'modalWarm：都抓到之後再叫不會多發請求');
  }
  ok(/tplGot\.delete\(src\)/.test(g.slice(g.indexOf('function tplWarm'), g.indexOf('function tplBoot'))), 'tplWarm：頁面模板預抓失敗也會從記錄拿掉');
}

console.log(fail ? '\n' + fail + ' 項沒過' : '\n全部通過');
process.exit(fail ? 1 : 0);
