// 右下角小窗（js/hidock.js）：外殼、page_read、page_act、確認卡、第二道防線、名單。iframe 用假的（不碰 hi.html，也不連真的後端）。
// 用法：node tests/hidock.mjs（自己開伺服器；主程式用原始的 js/app.js，不必先建置。BUILT=1 改測壓縮檔。CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾，ONLY＝只跑名稱含這個字的）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { ALLOW, DENY } from '../js/hidock.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(ROOT + f, 'utf8');
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + String(typeof more === 'string' ? more : JSON.stringify(more)).slice(0, 700))); };

/* ---------- 名單（不用瀏覽器） ---------- */
{
  const tpl = read('app.html') + readdirSync(ROOT + 'templates').map(f => read('templates/' + f)).join('\n');
  const used = new Set([...tpl.matchAll(/\bon\w+="\{\{\s*(on\w+)\s*\}\}"/gi)].map(m => m[1]));
  const A = Object.keys(ALLOW), D = Object.keys(DENY);
  ok(A.length > 500 && A.every(n => used.has(n)), '免確認名單都還在模板裡', A.filter(n => !used.has(n)));
  ok(D.every(n => used.has(n)), '禁止名單都還在模板裡', D.filter(n => !used.has(n)));
  ok(!A.some(n => DENY[n]), '兩份名單不重疊');
  const src = read('js/hidock.js');
  ok(!/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?=|\|\|=/.test(src), 'hidock 沒有舊 Safari 不支援的寫法');
  /* 用 location 離開、submit()、開新視窗：包不住或會重做，免確認的處理函式不可以有（只看函式本身，不追進它呼叫的） */
  const all = readdirSync(ROOT + 'js').filter(f => /\.js$/.test(f) && !/\.min\.js$/.test(f)).map(f => read('js/' + f)).join('\n'), leak = [];
  let scanned = 0;
  for (const n of A) for (const m of all.matchAll(new RegExp('[\\s{,]' + n + '\\s*[:(]', 'g'))) {
    let i = m.index + m[0].length, d = 0, j = i; for (; j < i + 4000 && j < all.length; j++) { const c = all[j]; if (/[({[]/.test(c)) d++; else if (/[)}\]]/.test(c)) { if (!d) break; d--; } else if (c === ',' && !d) break; }
    scanned++; if (/location\.(assign|replace|reload)\(|location(\.href)?\s*=[^=]|\.(submit|requestSubmit)\(|sendBeacon/.test(all.slice(i, j))) leak.push(n);
  }
  ok(scanned > 500 && !leak.length, '免確認的函式沒有用 location 離開、也沒有原生送出表單（看了 ' + scanned + ' 個）', leak);
  ok(!/import\([^)]*(hidock|prosekai)|<iframe/.test(read('js/help.js') + read('js/gx.js')) && !/hidock/.test(read('app.html')), '首頁不預載小窗');
}

/* ---------- 伺服器與假的 iframe ---------- */
const DOCK = `<!doctype html><meta charset="utf-8"><title>假的小窗</title><button id="b">dock</button><input id="t"><script>
window.got=[];window.born=Math.random();window.res={};
addEventListener('message',function(e){if(e.source!==parent||e.data.hi!==2)return;got.push(e.data);if(e.data.type==='result'&&res[e.data.id])res[e.data.id](e.data)});
window.send=function(m){parent.postMessage(Object.assign({hi:2},m),location.origin)};
var n=0;window.call=function(name,input,id){id=id||'c'+(++n);window.last=id;return new Promise(function(r){res[id]=r;send({type:'run',id:id,name:name,input:input})}).then(function(d){return{o:JSON.parse(d.output),bad:d.is_error,len:d.output.length}})};
send({type:'ready',v:1});</script>`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };
let fast = false;
const srv = createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  if (p === '/hi.html' || p === '/prosekai') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(DOCK); return; }
  let f = ROOT + p.slice(1); if (p === '/' || !existsSync(f) || statSync(f).isDirectory()) { if (extname(p)) { r.writeHead(404); r.end(); return; } f = ROOT + 'app.html'; }
  let b = readFileSync(f);
  if (p === '/js/app.min.js' && !process.env.BUILT) b = readFileSync(ROOT + 'js/app.js');
  if (p === '/js/app.min.js') b = String(b).replace(/componentDidUpdate\(\)\s*\{/, '$&window.__app=this;');
  if (p === '/js/hidock.js' && fast) b = String(b).replace('CARD_MS = 90e3', 'CARD_MS = 1500');
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(b);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port, G = 'https://games.project-sekai-center.com';
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
const writes = [];
async function open(path, o) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 860 }, locale: 'zh-TW', reducedMotion: 'reduce', serviceWorkers: 'block' }, o && o.ctx));
  await ctx.addInitScript(() => { try { localStorage.setItem('sekai-intro', 'off'); localStorage.setItem('sekai-guide-hide', '1'); localStorage.setItem('sekai-hp-tip', '1'); localStorage.setItem('sekai-car-guide-hide', '1'); localStorage.setItem('sekai-lang-hint', '1'); localStorage.setItem('sekai-survey-later', '1'); sessionStorage.setItem('sekai-rate-s', '1'); } catch (e) {} });
  await ctx.route(u => u.origin !== BASE, r => {
    const q = r.request(), u = new URL(q.url());
    if (u.origin === G) {
      if (q.method() !== 'GET' && q.method() !== 'OPTIONS') writes.push(q.method() + ' ' + u.pathname);
      const h = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': '*,content-type', 'access-control-allow-methods': '*' };
      const me = o && o.me && u.pathname === '/api/me' ? { user: typeof o.me === 'object' ? o.me : { id: 'u1', name: '測試', status: 'approved' } } : null;
      const qa = u.pathname === '/api/qa' && q.method() === 'GET' ? { threads: [{ id: 't1', title: 'x', reply_count: 2 }] } : null;
      return r.fulfill({ status: 200, headers: h, contentType: 'application/json', body: JSON.stringify(me || qa || {}) });
    }
    return r.abort();
  });
  const page = await ctx.newPage(); page.errs = []; if (process.env.DEBUG) page.on('console', m => { if (/error|warn/.test(m.type())) console.log('   >', m.text().slice(0, 300)); });
  page.on('pageerror', e => page.errs.push(String(e)));
  await page.goto(BASE + path, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app && window.__app.state.page, null, { timeout: 30000 });
  await page.evaluate(() => window.__app.loadHelp());
  return page;
}
async function dock(page) {
  await page.evaluate(() => window.__app.hpToggle(true));
  await page.waitForFunction(() => !!window.__app._dock, null, { timeout: 8000 }).catch(async e => { throw new Error('小窗沒掛上：' + await page.evaluate(() => window.__app.dockMod().then(() => 'ok', x => String(x && x.stack || x)))); });
  await page.waitForFunction(() => { const f = document.querySelector('.hd-fr'); try { return f && f.contentWindow.got && f.contentWindow.got.some(m => m.type === 'env'); } catch (e) { return false; } }, null, { timeout: 8000 }).catch(async () => { throw new Error('iframe 沒有收到 env：' + await page.evaluate(() => { const f = document.querySelector('.hd-fr'); return f ? f.src + ' | ' + JSON.stringify(f.contentWindow.got) + ' | ' + f.contentDocument.title : '沒有 iframe ' + window.__app.state.hpTab + window.__app.state.hpOpen; })); });
  page.fr = page.frames().find(f => /(hi\.html|prosekai)\?dock=1/.test(f.url()));
  return page.fr;
}
const call = (page, name, input, id) => page.fr.evaluate(a => call(a[0], a[1], a[2]), [name, input, id]);
const rd = (page, input) => call(page, 'page_read', input || {}).then(r => r.o);
const act = (page, ...steps) => call(page, 'page_act', { steps });
const find = (o, re, role) => (o.items || []).find(x => re.test(x.name) && (!role || x.role === role));
const go = (page, path) => act(page, { do: 'goto', path });
const card = page => page.waitForSelector('.hd-cf', { timeout: 8000 });
const yes = async page => { await page.click('.hd-yes', { timeout: 5000 }); };
const no = async page => { await page.click('.hd-no', { timeout: 5000 }); };
const shot = async (page, n) => { if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
const T = async (name, f) => { if (process.env.ONLY && name.indexOf(process.env.ONLY) < 0) return; console.log('— ' + name); try { await f(); } catch (e) { ok(false, name + ' 沒有跑完', String(e && e.stack || e)); } };

/* ---------- 首頁卡片原地聊天 ---------- */
const frReady = async p => {
  await p.waitForFunction(() => { const f = document.querySelector('.hd-fr'); try { return f && f.contentWindow.got && f.contentWindow.got.some(m => m.type === 'env'); } catch (e) { return false; } }, null, { timeout: 8000 });
  p.fr = p.frames().find(f => /(hi\.html|prosekai)\?dock=1/.test(f.url())); return p.fr;
};
const gap = p => p.evaluate(() => { const a = document.querySelector('.hd-panel').getBoundingClientRect(), h = document.querySelector('.hic').getBoundingClientRect(); return Math.max(Math.abs(a.left - h.left), Math.abs(a.top - h.top), Math.abs(a.width - h.width), Math.abs(a.height - h.height)); });
for (const [w, h] of [[390, 844], [744, 1000], [1180, 820]]) await T('首頁內嵌 ' + w, async () => {
  const seen = [], p = await open('/app.html?page=home', { ctx: { viewport: { width: w, height: h }, hasTouch: w < 1000 } });
  p.on('request', r => { if (/dock=1/.test(r.url()) && r.resourceType() === 'document') seen.push(r.url()); });
  await p.waitForSelector('.hic'); await p.waitForTimeout(400);
  ok(!(await p.$('.hd-panel')), '開站沒有載小窗');
  const n = await p.evaluate(() => history.length);
  await p.fill('.hic-box input', '/榜線'); await p.click('.hic-go'); await frReady(p); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !window.__app.state.hpOpen && document.body.style.overflow !== 'hidden' && getComputedStyle(document.body).overflowY !== 'hidden') && await p.evaluate(() => history.length) === n, '沒有經過 hpOpen，歷史長度不變');
  if (w <= 900) ok(await p.evaluate(() => { const d = document.querySelector('.dock-bar'), r = d.getBoundingClientRect(); return r.height > 30 && !!document.elementFromPoint(innerWidth / 2, r.top + r.height / 2).closest('.dock-bar'); }), '底部列看得見、沒被蓋住');
  ok(await gap(p) <= 1, '跟卡片對齊', await gap(p)); await shot(p, 'inline-' + w);
  await p.evaluate(() => scrollBy(0, 300)); await p.waitForTimeout(300); ok(await gap(p) <= 1, '捲動後仍對齊', await gap(p));
  await p.evaluate(() => { const d = document.createElement('div'); d.id = 'grow'; d.style.cssText = 'height:120px;order:-9'; document.querySelector('.hic').parentNode.prepend(d); }); await p.waitForTimeout(300); ok(await gap(p) <= 1, '上方長高後仍對齊', await gap(p));
  await p.evaluate(() => document.getElementById('grow').remove()); await p.waitForTimeout(300); ok(await gap(p) <= 1, '上方變矮後仍對齊', await gap(p));
  const sends = () => p.fr.evaluate(() => got.filter(m => m.type === 'send')), s1 = await sends();
  ok(s1.length === 1 && s1[0].text === '/榜線' && s1[0].id, 'send 只送一次', s1);
  ok(await p.fr.evaluate(() => { const e = got.filter(m => m.type === 'env').pop(); return e.inl === 1 && e.wc === 0; }), 'env 帶 inl');
  ok(await p.evaluate(() => document.querySelector('.hic-box input').value) === '/榜線', '還沒回報：字留在輸入框');
  await p.fr.evaluate(id => send({ type: 'sent', id, ok: 1 }), s1[0].id); await p.waitForTimeout(80);
  ok(await p.evaluate(() => document.querySelector('.hic-box input').value) === '', 'sent 之後才清掉');
  const born = await p.fr.evaluate(() => born);
  await p.evaluate(() => sessionStorage.setItem('hi-dock-c', 'c1abcdef')); await p.fr.evaluate(() => send({ type: 'close' })); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.documentElement.classList.contains('hi-inl') && document.querySelector('.hd-panel').hasAttribute('inert') && document.activeElement === document.querySelector(innerWidth > 900 ? '.hic-box input' : '.hic-re') && document.querySelector('.hic').getBoundingClientRect().top >= 0 && !!document.querySelector('.hic-re')), '收合：卡片回來、焦點在卡片、出現「接著聊」');
  await shot(p, 'inline-' + w + '-closed');
  await p.fr.evaluate(() => send({ type: 'done' })); await p.waitForTimeout(200);
  ok(await p.evaluate(() => { const d = document.querySelector('.hp-dot'); return !!d && d.getClientRects().length > 0; }), '沒在看時回答完成：右下按鈕亮一點');
  await p.click('.hic-re'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.classList.contains('hi-inl') && !document.querySelector('.hp-dot')) && (await sends()).length === 1 && await gap(p) <= 1, '接著聊：同一個位置，沒有重送');
  await p.evaluate(() => window.__app.go('songs')); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !document.documentElement.classList.contains('hi-inl') && document.querySelector('.hd-panel').hasAttribute('inert')), '離開首頁自動收起');
  await p.evaluate(() => window.__app.go('home')); await p.waitForSelector('.hic'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.documentElement.classList.contains('hi-inl')), '回首頁不自動展開');
  await p.click('.hic-re'); await p.waitForTimeout(300);
  await p.evaluate(() => window.__app.hpToggle(true)); await p.waitForTimeout(400);
  ok(await p.evaluate(() => { const x = document.querySelector('.hd-panel'); return !x.classList.contains('in') && x.classList.contains('hp-panel') && getComputedStyle(x).position === 'fixed'; }) && await p.fr.evaluate(() => got.filter(m => m.type === 'env').pop().inl) === 0, '內嵌時按右下按鈕：改成小窗');
  await p.evaluate(() => window.__app.hpAct('ai', '草稿')); await p.waitForTimeout(300);
  ok(await p.fr.evaluate(() => got.some(m => m.type === 'ask' && m.text === '草稿')) && (await sends()).length === 1, 'ask 仍是草稿');
  ok(await p.fr.evaluate(() => born) === born && seen.length === 1, 'iframe 從頭到尾只載一次', seen);
  ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close();
});
await T('放大檢視與載入失敗', async () => {
  const p = await open('/app.html?page=calc');
  await p.route('**/js/hichart.js*', r => r.fulfill({ contentType: 'text/javascript', body: 'export function viewer(l,i,o){(window.__z=window.__z||[]).push([l.length,i,l[0].name,typeof o.save,typeof o.share,typeof o.tr])}' }));
  await dock(p);
  await p.fr.evaluate(() => {
    const b = new Blob(['x'], { type: 'image/png' }), z = (list, i) => send({ type: 'zoom', list, i });
    z([{ blob: new Blob(['x'], { type: 'image/svg+xml' }), name: 'a' }], 0); z(Array(13).fill({ blob: b, name: 'a' }), 0); z([{ blob: new Blob([new Uint8Array(20971521)], { type: 'image/png' }), name: 'a' }], 0);
    z('x', 0); z([], 0); z([{ blob: 'x' }], 0); z([{ blob: b, name: '榜/線' }, { blob: b, name: 'b' }], 1);
  });
  await p.waitForTimeout(500); const z = await p.evaluate(() => window.__z || []);
  ok(z.length === 1 && z[0].join() === '2,1,榜 線,function,function,function', 'zoom：非 PNG、過大、超過 12 張都不收', z);
  ok((await p.getAttribute('.hd-fr', 'allow')).includes('web-share'), 'iframe 可以分享');
  await p.context().close();
  const q = await open('/app.html?page=home'); await q.route('**/js/hidock.js*', r => r.abort()); await q.waitForSelector('.hic');
  await q.evaluate(() => { window.__app.goHi = () => { window.__full = (window.__full || 0) + 1; }; });
  await q.fill('.hic-box input', '/今天'); await q.click('.hic-go'); await q.waitForTimeout(600);
  ok(await q.evaluate(() => window.__full === 1 && JSON.parse(sessionStorage.getItem('hi-ask')).t === '/今天'), '小窗載不到：退回整頁，字跟著過去');
  await q.context().close();
  const stub = x => x.evaluate(() => { window.__app.goHi = () => { window.__full = (window.__full || 0) + 1; }; });
  const r = await open('/app.html?page=home'); await r.route(/dock=1/, x => x.fulfill({ contentType: 'text/html', body: '<p>x' })); await r.waitForSelector('.hic'); await stub(r);
  await r.fill('.hic-box input', '/今天'); await r.click('.hic-go'); await r.waitForTimeout(5500);
  ok(await r.evaluate(() => window.__full === 1 && !document.documentElement.classList.contains('hi-inl') && JSON.parse(sessionStorage.getItem('hi-ask')).t === '/今天'), '小窗開了卻沒有回應：退回整頁，只走一次');
  await r.context().close();
  const s = await open('/app.html?page=home', { ctx: { viewport: { width: 844, height: 390 } } }); await s.waitForSelector('.hic'); await stub(s);
  await s.fill('.hic-box input', '/今天'); await s.click('.hic-go'); await s.waitForTimeout(500);
  ok(await s.evaluate(() => window.__full === 1 && !document.querySelector('.hd-fr')), '畫面太矮：直接整頁');
  await s.context().close();
});
await T('鍵盤與控制鈕', async () => {
  const p = await open('/app.html?page=home', { ctx: { viewport: { width: 390, height: 844 }, hasTouch: true } }); await p.waitForSelector('.hic');
  await p.fill('.hic-box input', '/今天'); await p.click('.hic-go'); await frReady(p); await p.waitForTimeout(500);
  const h0 = await p.evaluate(() => document.querySelector('.hd-panel').offsetHeight);
  const vv = h => p.evaluate(h => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => h }); visualViewport.dispatchEvent(new Event('resize')); }, h);
  await p.evaluate(() => document.querySelector('.hd-fr').focus()); await vv(500); await p.waitForTimeout(500);
  const k = await p.evaluate(() => { const r = document.querySelector('.hd-panel').getBoundingClientRect(); return [r.top, r.bottom, document.querySelector('.app-head').getBoundingClientRect().bottom, document.querySelector('.dock').getClientRects().length]; });
  ok(k[0] >= k[2] - 1 && k[1] <= 501 && !k[3], '鍵盤開著：整塊在看得見的範圍，底部列收起', k); ok(await gap(p) <= 1, '鍵盤開著仍對齊');
  ok(await p.fr.evaluate(() => got.some(m => m.type === 'kb' && m.on === true)), '通知聊天頁鍵盤開了');
  await vv(844); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.body.classList.contains('kb-open') && document.querySelector('.hd-panel').offsetHeight) === h0, '收鍵盤還原');
  await p.evaluate(() => { document.documentElement.classList.add('win-ctl'); window.__app.hpToggle(true); }); await p.waitForTimeout(400);
  ok(await p.fr.evaluate(() => { const e = got.filter(m => m.type === 'env').pop(); return e.wc === 1 && e.inl === 0; }), '滿版小窗通知要讓開控制鈕');
  ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close();
});

/* ---------- 電腦版 ---------- */
await T('外殼', async () => {
  const seen = [];
  const p = await open('/app.html?page=calc', { me: true });
  p.on('request', r => seen.push(r.url()));
  ok(!(await p.$('.hd-panel')), '還沒打開小窗時沒有建 iframe');
  await p.click('.hp-fab'); await dock(p);
  const e = await p.fr.evaluate(() => got.find(m => m.type === 'env'));
  ok(e.page === 'calc' && e.srv === 'tw' && e.name && /^(light|dark|auto)$/.test(e.theme) && 'me' in e && 'unread' in e, 'ready 後收到完整的 env', e);
  ok(await p.fr.evaluate(() => got.some(m => m.type === 'open' && m.view === 'chat' && m.focus === 1)), '收到 open');
  ok(await p.evaluate(() => { const x = document.querySelector('.hd-panel'); return x.getAttribute('role') === 'dialog' && x.getAttribute('aria-label') === 'PRO SEK“AI”' && !!x.querySelector('iframe').title && !x.querySelector('.hd-ld') && !x.hasAttribute('inert'); }), '面板的 aria 與載入畫面');
  await p.waitForTimeout(300); await shot(p, 'open');
  const born = await p.fr.evaluate(() => born), y = await p.evaluate(() => history.length);
  await p.fr.evaluate(() => send({ type: 'close' })); await p.waitForTimeout(500);
  ok(await p.evaluate(() => { const x = document.querySelector('.hd-panel'); return getComputedStyle(x).visibility === 'hidden' && getComputedStyle(x).display !== 'none' && x.hasAttribute('inert') && document.activeElement.className === 'hp-fab' && !document.querySelector('.hp-panel'); }), '關掉：看不見、inert、焦點回按鈕、不再擋其他視窗');
  await go(p, '/db/songs'); await p.click('.hp-fab'); await p.waitForTimeout(300);
  ok(await p.fr.evaluate(() => born) === born, '換頁、關了再開，iframe 沒有重載');
  ok(await p.fr.evaluate(() => got.filter(m => m.type === 'env').pop().page) === 'songs', '換頁後 env 更新');
  await p.focus('.hp-fab'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !window.__app.state.hpOpen), 'Esc 關掉小窗');
  await p.click('.hp-fab'); await p.waitForTimeout(200); await p.goBack(); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !window.__app.state.hpOpen && window.__app.state.page) === 'songs', '返回鍵只關小窗，不換頁');
  await p.click('.hp-fab'); await p.fr.evaluate(() => send({ type: 'quick', q: '切到日服' })); await p.waitForTimeout(1600);
  ok(await p.evaluate(() => window.__app.state.hpTab === 'bot' && /切到日服/.test(document.querySelector('section.hp-panel:not(.hd-panel)').textContent) && document.querySelector('.hd-panel').hasAttribute('inert')), '快速回答：帶著問題切過去');
  await shot(p, 'quick');
  await p.click('.hp-hb[data-v="ai"]'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => window.__app.state.hpTab === 'ai' && !document.querySelector('.hd-panel').hasAttribute('inert')) && await p.fr.evaluate(() => born) === born, '從快速回答返回，對話還在');
  await p.evaluate(() => window.__app.hpAct('ai', '現在 T100')); await p.waitForTimeout(100);
  ok(await p.fr.evaluate(() => got.some(m => m.type === 'ask' && m.text === '現在 T100')), '交給 AI 的問題只當草稿送進去');
  await p.evaluate(() => window.__app.hpAct('tab', 'msg')); await p.waitForTimeout(100);
  ok(await p.fr.evaluate(() => got.some(m => m.type === 'open' && m.view === 'fb')), '給站長開在小窗裡');
  await p.evaluate(() => { window.__app.setState({ me: { id: 'u1', status: 'approved' } }); return window.__app.hpLoadThreads(); }); await p.waitForTimeout(100);
  ok(await p.evaluate(() => (document.querySelector('.hp-badge') || {}).textContent) === '1' && await p.fr.evaluate(() => got.filter(m => m.type === 'env').pop().unread) === 1, '有未讀回覆：紅點與 env 都有');
  await p.fr.evaluate(() => { localStorage.setItem('sekai-hp-seen', '{"t1":2}'); send({ type: 'fb', n: 0, seen: true }); }); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !document.querySelector('.hp-badge')), '讀過後紅點消失');
  await p.evaluate(() => { window.__p = 0; window.__app._audio = { pause() { window.__p++; } }; window.__app.setState({ playAbn: 'x' }); });
  ok(await p.fr.evaluate(() => new Promise(r => setTimeout(() => r(got.some(m => m.type === 'music' && m.on)), 60))), '母頁播歌會通知小窗');
  await p.fr.evaluate(() => send({ type: 'music', on: true })); await p.waitForTimeout(80);
  ok(await p.evaluate(() => window.__p === 1 && !window.__app.state.playAbn), '小窗播歌，母頁暫停');
  ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close();
});

await T('計算機、換頁、篩選', async () => {
  const p = await open('/app.html?page=calc'); await dock(p);
  await p.waitForSelector('#main input[data-k="power"]');
  let o = await rd(p, { q: '綜合力' }); const f = o.items.find(x => x.role === 'input');
  ok(o.page.id === 'calc' && /計算/.test(o.title + o.page.name) && f && !f.confirm && /只當資料/.test(o.source), 'page_read 讀到計算機欄位，不用確認', o.items);
  const before = await p.evaluate(() => document.getElementById('main').innerText), pw0 = await p.evaluate(() => window.__app.state.power);
  const r = await act(p, { do: 'fill', id: f.id, value: '123456' });
  ok(!r.bad && r.o.done[0].ok && r.o.done[0].value === '123456' && !r.o.done[0].confirmed && pw0 !== 123456 && await p.evaluate(() => window.__app.state.power) === 123456, '填綜合力：主程式的值真的變了', r.o);
  ok(await p.evaluate(() => document.getElementById('main').innerText) !== before && r.o.items.length && r.o.text, '算出來的結果跟著變，並回傳新的畫面');
  const cl = await act(p, { do: 'fill', id: f.id, value: '99999999' });
  ok(cl.o.code === 'bad_value' || cl.o.done[0].value === '500000', '超出範圍：回傳實際的值或說明', cl.o);
  ok((await act(p, { do: 'fill', id: f.id, value: 'abc' })).o.code === 'bad_value', '數字欄填字會說明');
  o = await rd(p); const sel = o.items.find(x => x.role === 'select' && !x.confirm && x.options.length > 1);
  if (sel) { const v = sel.options.find(x => x !== sel.value), s = await act(p, { do: 'select', id: sel.id, value: v }); ok(s.o.done.length && s.o.done[0].value === v, '選單選得到', s.o); ok(/可用的有/.test((await act(p, { do: 'select', id: s.o.items.find(x => x.role === 'select').id, value: '沒有這個' })).o.error), '選項不對會列出可用的'); }
  const g = await go(p, '/db/songs');
  ok(g.o.page.id === 'songs' && !g.bad, '換頁', g.o);
  await p.waitForFunction(() => /共 \d+ 首/.test(document.getElementById('main').innerText), null, { timeout: 15000 });
  const n0 = await p.evaluate(() => /共 (\d+) 首/.exec(document.getElementById('main').innerText)[1]);
  o = await rd(p); const q = o.items.find(x => x.role === 'input' && /搜尋|曲名/.test(x.name));
  ok(q && !q.confirm, '搜尋框不用確認', q);
  const s = await act(p, { do: 'fill', id: q.id, value: 'Tell Your World' });
  const n1 = await p.evaluate(() => /共 (\d+) 首/.exec(document.getElementById('main').innerText)[1]);
  ok(s.o.done.length === 1 && +n1 > 0 && +n1 < +n0, '篩選：' + n0 + ' → ' + n1 + ' 首', s.o);
  const m = await go(p, '/app.html?page=songs&sq=' + encodeURIComponent('奏')); ok(await p.evaluate(() => window.__app.state.sq) === '奏' && !m.bad, '換頁帶參數');
  const old = q.id; await go(p, '/app.html?page=calc');
  ok((await act(p, { do: 'fill', id: old, value: 'x' })).o.code === 'stale', '換頁後舊編號失效');
  for (const [u, c] of [['/app.html?page=admin', 'forbidden_page'], ['/app.html?page=botadm', 'forbidden_page'], ['/event/car?carAs=1', 'forbidden_page'], ['/live2d.html', 'leaves_page'], ['/prosekai', 'leaves_page'], ['/db/songs?srv=jp', 'leaves_page'], ['//evil.example', 'bad_value'], ['https://evil.example/', 'bad_value'], ['/\\evil.example', 'bad_value'], ['/no/such', 'bad_value']]) {
    const x = await go(p, u); ok(x.bad && x.o.code === c, u + ' → ' + c, x.o);
  }
  ok(await p.evaluate(() => window.__app.state.page) === 'calc', '擋下的換頁都沒有換');
  await p.evaluate(() => window.__app.setState({ kbHelp: true })); await p.waitForTimeout(400);
  o = await rd(p); ok(o.block === 'dialog' && o.dialog, '有彈窗時讀彈窗', [o.block, o.dialog]);
  o = await rd(p, { block: 'main' }); ok(o.block === 'main' && /計算/.test(o.text), '指定 main 讀底下的頁面');
  await p.evaluate(() => window.__app.setState({ kbHelp: false })); await p.waitForTimeout(400);
  await go(p, '/'); await p.waitForTimeout(500); o = await rd(p); const b = await rd(p, { block: o.blocks[0].id }); ok(b.text && b.text.length < o.text.length, '指定區塊', b.block);
  const big = await call(p, 'page_read', {}); ok(Buffer.byteLength(JSON.stringify(big.o)) <= 41000, 'page_read 不超過 40 KB');
  if (o.next_text) { const n = await rd(p, { text_from: o.next_text }); ok(n.text && n.text !== o.text, '長文可接著讀'); }
  ok(!p.errs.length, '沒有 JS 錯誤', p.errs); await p.context().close();
});

/* 一顆主程式沒登記的按鈕：在原生 DOM 裡，按了會記數 */
const plant = (p, html, js) => p.evaluate(a => { const d = document.createElement('div'); d.id = 'plant'; d.innerHTML = a[0]; document.getElementById('main').prepend(d); window.hits = 0; (0, eval)(a[1] || ''); }, [html, js]);
await T('確認卡', async () => {
  const p = await open('/app.html?page=settings'); await dock(p); await p.waitForSelector('#main .set-btn, #main button');
  await plant(p, '<section class="modalx"><h3>假的表單</h3><label>暱稱 <input id="pn" value="小明"></label><input type="password" id="pp" aria-label="密碼" value="hunter2"><button type="button" id="pb" data-id="7">安全的按鈕</button></section>', "document.getElementById('pb').onclick=()=>{window.hits++}");
  let o = await rd(p, { q: '安全的按鈕' }), id = o.items[0].id; ok(o.items[0].confirm === true, '認不得的按鈕標成要確認（不看名稱）');
  let c = act(p, { do: 'click', id }); await card(p);
  const t = await p.textContent('.hd-box');
  ok(/安全的按鈕/.test(t) && /小明/.test(t) && /假的表單/.test(t) && !/hunter2/.test(t), '確認卡寫真正的元件、區塊與同表單的值，不含密碼', t);
  ok(await p.evaluate(() => document.activeElement.className === 'hd-no' && window.hits === 0), '焦點在取消，還沒執行'); await shot(p, 'card');
  const during = p.evaluate(() => { document.querySelector('.hd-yes').disabled = false; document.querySelector('.hd-yes').click(); document.querySelector('.hd-yes').dispatchEvent(new MouseEvent('click', { bubbles: true })); return !!document.querySelector('.hd-cf') && window.hits; });
  ok(await during === 0, '程式點「執行」無效');
  await no(p); let r = await c; ok(r.bad && r.o.code === 'declined' && await p.evaluate(() => window.hits) === 0, '取消：沒有執行', r.o);
  c = act(p, { do: 'click', id }); await card(p); await p.keyboard.press('Escape'); r = await c;
  ok(r.o.code === 'declined' && await p.evaluate(() => window.__app.state.hpOpen), 'Esc＝取消，小窗不會跟著關');
  c = act(p, { do: 'click', id }); await card(p); await p.waitForTimeout(550); await yes(p); r = await c;
  ok(!r.bad && r.o.done[0].confirmed && await p.evaluate(() => window.hits) === 1, '按執行：做一次', r.o);
  /* 使用者看到卡片之後元件被換掉 */
  c = act(p, { do: 'click', id }); await card(p); await p.evaluate(() => { document.getElementById('pb').setAttribute('data-id', '8'); }); r = await c;
  ok(r.o.code === 'stale' && !(await p.$('.hd-cf')) && await p.evaluate(() => window.hits) === 1, '卡片開著時元件變了：自動收掉', r.o);
  ok((await act(p, { do: 'click', id })).o.code === 'stale', '同一個節點換成別的內容，舊編號失效');
  o = await rd(p, { q: '安全的按鈕' }); id = o.items[0].id;
  /* 小窗關著也看得見卡片；取消鍵 */
  c = call(p, 'page_act', { steps: [{ do: 'click', id }] }, 'can1'); await card(p); await p.fr.evaluate(() => { send({ type: 'close' }); }); await p.waitForTimeout(400);
  ok(await p.isVisible('.hd-box'), '小窗關著，確認卡還在'); await p.fr.evaluate(() => send({ type: 'cancel', id: 'can1' })); r = await c;
  ok(r.o.code === 'cancelled' && !(await p.$('.hd-cf')), '使用者按停止：收掉確認卡', r.o);
  /* 卡片本身與小窗不在清單裡 */
  c = act(p, { do: 'click', id }); await card(p);
  const seen = await p.evaluate(() => document.querySelectorAll('.hd-cf button').length); await no(p); await c;
  const all = await rd(p, { q: '執行' }); ok(seen === 2 && !all.items.some(x => x.name === '執行'), '確認卡不在元件清單');
  o = await rd(p); ok(!/hunter2/.test(JSON.stringify(o)) && !o.items.some(x => /密碼/.test(x.name)), '密碼欄不讀不列');
  /* 同一個 id 只做一次 */
  const h0 = await p.evaluate(() => window.hits); c = call(p, 'page_act', { steps: [{ do: 'click', id }] }, 'dup'); await card(p); await p.fr.evaluate(i => send({ type: 'run', id: 'dup', name: 'page_act', input: { steps: [{ do: 'click', id: i }] } }), id); await p.waitForTimeout(550); await yes(p); await c;
  await call(p, 'page_act', { steps: [{ do: 'click', id }] }, 'dup'); ok(await p.evaluate(() => window.hits) === h0 + 1 && !(await p.$('.hd-cf')), '同一個 id 重送只執行一次');
  await p.context().close();
});

await T('逾時', async () => {
  const p = await open('/app.html?page=settings'); fast = true; await dock(p);
  await plant(p, '<button type="button" id="pb">按鈕甲</button>', "document.getElementById('pb').onclick=()=>{window.hits++}");
  const id = (await rd(p, { q: '按鈕甲' })).items[0].id, r = await act(p, { do: 'click', id });
  ok(r.o.code === 'confirm_timeout' && await p.evaluate(() => window.hits) === 0 && !(await p.$('.hd-cf')), '沒人按：不執行', r.o); fast = false;
  await p.context().close();
});

await T('第二道防線', async () => {
  const p = await open('/app.html?page=settings'); await dock(p);
  const post = u => p.evaluate(x => { window.sent = []; window.__app.applyTheme = () => { fetch(x, { method: 'POST', credentials: 'include', body: '{}' }).then(() => window.sent.push('ok'), e => window.sent.push(e.message)); }; }, u);
  const pick = async () => (await rd(p)).items.find(x => /^(淺色|深色|跟隨系統)$/.test(x.name) && !x.on && !x.confirm);
  await post(G + '/api/watches'); writes.length = 0;
  let it = await pick(); ok(!!it, '外觀按鈕是免確認的'); let c = act(p, { do: 'click', id: it.id }); await card(p);
  ok(!writes.includes('POST /api/watches') && /送出/.test(await p.textContent('.hd-box')), '免確認動作引發的寫入先扣住並改成確認'); await shot(p, 'held'); await no(p); let r = await c;
  ok(r.o.code === 'blocked' && !writes.includes('POST /api/watches') && await p.evaluate(() => window.sent[0]) === 'hi_blocked', '不同意：沒有送出', [r.o, writes]);
  it = await pick(); c = act(p, { do: 'click', id: it.id }); await card(p); await p.waitForTimeout(550); await yes(p); r = await c; await p.waitForTimeout(200);
  ok(r.o.done[0].confirmed && writes.filter(x => x === 'POST /api/watches').length === 1, '同意：只送一次，動作沒有重做', [r.o, writes]);
  /* 背景請求不擋 */
  await post(G + '/api/prefs/sync'); writes.length = 0; it = await pick(); r = await act(p, { do: 'click', id: it.id }); await p.waitForTimeout(200);
  ok(!r.bad && writes.includes('POST /api/prefs/sync') && !(await p.$('.hd-cf')), '設定同步照常送出', [r.o, writes]);
  /* XHR、window.open、confirm、sendBeacon */
  await p.evaluate(g => { window.sent = []; window.__app.applyTheme = () => { const x = new XMLHttpRequest(); x.open('DELETE', g + '/api/qa/1'); x.onerror = () => window.sent.push('err'); x.send(); }; }, G); writes.length = 0;
  it = await pick(); c = act(p, { do: 'click', id: it.id }); await card(p); await no(p); r = await c; ok(r.o.code === 'blocked' && !writes.some(x => /^DELETE/.test(x)), 'XHR 也擋', r.o);
  await p.evaluate(() => { window.opened = 0; window.asked = []; window.__app.applyTheme = () => { window.asked.push(confirm('刪掉？')); }; });
  it = await pick(); c = act(p, { do: 'click', id: it.id }); await card(p); await no(p); r = await c; ok(r.o.code === 'blocked' && await p.evaluate(() => window.asked.join()) === 'false', 'window.confirm 不替使用者答應', r.o);
  /* 使用者自己按的不擋 */
  await post(G + '/api/watches'); writes.length = 0; it = await pick(); await p.evaluate(() => { window.__app.applyTheme = () => {}; }); await act(p, { do: 'click', id: it.id }); await post(G + '/api/watches');
  const nm = await p.evaluate(() => [...document.querySelectorAll('#main button')].find(b => /^(淺色|深色|跟隨系統)$/.test(b.textContent.trim()) && b.getAttribute('aria-pressed') !== 'true').textContent.trim());
  await p.evaluate(n => { window.__app.hpToggle(false); [...document.querySelectorAll('#main button')].find(b => b.textContent.trim() === n).id = 'mine'; }, nm); await p.waitForTimeout(300); await p.click('#mine'); await p.waitForTimeout(300);
  ok(writes.includes('POST /api/watches') && !(await p.$('.hd-cf')), '三秒內使用者自己按的不攔');
  await p.context().close();
});

await T('禁止與偽造', async () => {
  const p = await open('/app.html?page=settings'); await dock(p);
  await plant(p, '<div data-hi-private><button type="button" id="pv">私密按鈕</button><input value="s3cret-value" aria-label="私密欄"></div><input id="tk" value="abc-token" aria-label="API token"><input type="file" aria-label="選檔案"><a id="ax" href="' + G + '/auth/discord">用登入</a><a id="ay" href="https://example.com/x" target="_blank">外站</a><a id="az" href="/theater.html">獨立頁</a><button id="pb" type="button">按鈕乙</button><button id="pd" type="button" disabled>停用鈕</button>', "document.getElementById('pv').onclick=document.getElementById('pb').onclick=()=>{window.hits++}");
  const o = await rd(p), s = JSON.stringify(o);
  ok(!/私密|s3cret|abc-token|選檔案/.test(s), '祕密區、金鑰欄、檔案欄都不讀不列');
  const by = n => o.items.find(x => x.name === n);
  ok((await act(p, { do: 'click', id: by('用登入').id })).o.code === 'forbidden_item', '登入連結不能代按');
  ok((await act(p, { do: 'click', id: by('獨立頁').id })).o.code === 'leaves_page', '會離開頁面的連結不代按');
  ok(by('外站').confirm === true, '外部連結要確認');
  ok(by('停用鈕').disabled && (await act(p, { do: 'click', id: by('停用鈕').id })).o.code === 'disabled', '停用的元件');
  /* 列過之後才變成密碼欄或祕密區 */
  await p.evaluate(() => document.getElementById('pb').setAttribute('data-hi-private', '')); const x = await act(p, { do: 'click', id: by('按鈕乙').id }); ok(x.bad && /stale|forbidden_item/.test(x.o.code), '列過之後才標成祕密的也不能按', x.o);
  /* 偽造訊息：頁面自己、其他 iframe */
  const page0 = await p.evaluate(async () => {
    const m = { hi: 2, type: 'run', id: 'forged', name: 'page_act', input: { steps: [{ do: 'goto', path: '/db/songs' }] } };
    window.postMessage(m, location.origin); const f = document.createElement('iframe'); f.srcdoc = '<script>parent.postMessage(' + JSON.stringify(Object.assign({}, m, { id: 'forged2' })) + ',"*");parent.postMessage({hi:2,type:"close"},"*")<\/script>'; document.body.appendChild(f);
    await new Promise(r => setTimeout(r, 700)); return [window.__app.state.page, window.__app.state.hpOpen];
  });
  ok(page0[0] === 'settings' && page0[1] === true, '頁面或別的 iframe 偽造的訊息無效', page0);
  await p.fr.evaluate(() => { send({ type: 'nope' }); send({ type: 'run', id: 'z', name: 'eval', input: 1 }); send({ type: 'run' }); send({ type: 'auth', p: 'evil' }); });
  ok((await call(p, 'page_act', { steps: [] })).o.code === 'bad_value' && (await call(p, 'page_act', { steps: [{ do: 'run' }] })).o.code === 'bad_value', '格式不對的輸入');
  await p.evaluate(() => { window.__app.PAGES.admin = window.__app.PAGES.admin || ['後台', '']; window.__app.setState({ page: 'admin', me: { id: 'u1', status: 'approved', is_admin: true } }); });
  ok((await call(p, 'page_read', {})).o.code === 'forbidden_page' && (await act(p, { do: 'goto', path: '/db/songs' })).o.code === 'forbidden_page', '後台不可讀寫');
  /* 使用者中途自己操作 */
  await p.evaluate(() => window.__app.go('settings')); await p.waitForTimeout(500);
  await plant(p, '<button id="p1" type="button">步驟一</button><button id="p2" type="button">步驟二</button><i id="free">x</i>');
  const q = await rd(p, { q: '步驟' }), c = act(p, { do: 'click', id: q.items[0].id }, { do: 'click', id: q.items[1].id });
  await card(p); await p.waitForTimeout(550); await yes(p); await p.mouse.click(400, 300); const r = await c; if (await p.$('.hd-cf')) await no(p);
  ok(r.o.done.length <= 1 && r.o.stopped && /user_took_over/.test(r.o.stopped.code), '使用者自己動手，後面的步驟停下來', r.o);
  await p.context().close();
});

await T('祕密區塊在模板裡', async () => {
  const p = await open('/app.html?page=account'); await dock(p); await p.waitForTimeout(500);
  const o = await rd(p); ok(!o.items.some(x => /密碼|Discord 登入|Google 登入|^帳號$/.test(x.name)), '登入卡不列出', o.items.map(x => x.name).slice(0, 20));
  const src = ['m-login', 'm-qq', 'account', 'car'].map(f => (read('templates/' + f + '.html').match(/data-hi-private/g) || []).length); ok(src.join() === '1,1,4,1', '登入、QQ、密碼與付款與信箱與綁定帳號、配對碼都有標記', src);
  await p.context().close();
});

await T('抽樣：免確認的動作不會寫入', async () => {
  const p = await open('/app.html?page=home'); await dock(p);
  let n = 0, cards = [], err = [];
  for (const g of ['/db/cards', '/app.html?page=rank', '/app.html?page=calc', '/app.html?page=gachasim', '/app.html?page=rate', '/app.html?page=settings', '/app.html?page=calendar']) {
    await go(p, g); await p.waitForTimeout(500); writes.length = 0;
    const it = (await rd(p, { block: 'main' })).items.filter(x => !x.confirm && !x.forbidden && !x.disabled && /^(button|tab|switch|checkbox)$/.test(x.role));
    for (let i = 0; i < it.length && i < 60; i += Math.max(1, Math.ceil(it.length / 5))) {
      const c = act(p, { do: 'click', id: it[i].id }); const w = await Promise.race([c, p.waitForSelector('.hd-cf', { timeout: 6000 }).then(() => 'card', () => 'none')]);
      if (w === 'card') { cards.push(g + ' ' + it[i].name); await no(p); await c; } else { n++; const r = await c; if (r.o.code && r.o.code !== 'stale' && r.o.code !== 'disabled') err.push([it[i].name, r.o.code]); }
      if (await p.evaluate(() => { const a = window.__app; return a._ovOpen && (a.state.dbPick || a.state.songId || a.state.gachaGid || a.state.detail); })) await p.evaluate(() => window.__app.setState({ dbPick: null, songId: null, gachaGid: null, detail: null }));
    }
    const w = writes.filter(x => !/^POST \/(t|t\/ping|contrib|tr|api\/prefs|api\/prefs\/sync)$/.test(x)); ok(!w.length, g + ' 沒有意外的寫入', w);
  }
  ok(n > 10 && !cards.length && !err.length, '抽了 ' + n + ' 個都直接做完', [cards, err]); ok(!p.errs.length, '沒有 JS 錯誤', p.errs);
  await p.context().close();
});

if (process.env.LOOK) await T('看', async () => {   // 開發用：LOOK=頁面,頁面 印出 page_read 的結果
  const p = await open('/app.html?page=home'); await dock(p);
  for (const g of process.env.LOOK.split(',')) { await go(p, '/app.html?page=' + g); await p.waitForTimeout(900); const t0 = Date.now(), r = await call(p, 'page_read', {}); console.log('==', g, r.len, Date.now() - t0 + 'ms', r.o.block, r.o.total, 'next', r.o.next_text, r.o.next_from, 'confirm', r.o.items.filter(x => x.confirm).length, JSON.stringify(r.o.blocks).slice(0, 400)); console.log(r.o.text.slice(0, 500)); console.log(r.o.items.slice(0, 30).map(x => x.role + (x.confirm ? '!' : '') + ':' + x.name + (x.value != null ? '=' + x.value : '')).join(' | ')); }
  await p.context().close();
});

/* ---------- 卡片要寫出真正會送出的東西 ---------- */
await T('卡片內容', async () => {
  const p = await open('/app.html?page=settings'); await dock(p);
  const many = Array.from({ length: 10 }, (_, i) => '<label>欄' + (i + 1) + ' <input value="值' + (i + 1) + '"></label>').join('');
  await plant(p, '<section><h3>假的發文</h3><label>內容 <textarea id="pt"></textarea></label>' + many + '<button type="button" id="pb">發表</button></section><p>隊長 %：<input type="number" id="nn"></p>'
    + '<select id="ps" aria-label="車隊設定"><option value="">照舊</option><option value="keep">全部開放並清空班表</option></select><select id="pd" aria-label="有同名的"><option value="a">初音未來</option><option value="b">初音未來</option><option value="c">鏡音鈴</option></select>', "document.getElementById('pb').onclick=()=>{window.hits++}");
  const long = '這是一句正常的問題內容。'.repeat(25) + '聯絡信箱 me@example.com QQ 12345678', set = v => p.evaluate(x => { document.getElementById('pt').value = x; }, v); await set(long);
  const id = (await rd(p, { q: '發表' })).items[0].id;
  let c = act(p, { do: 'click', id }); await card(p); let t = await p.innerText('.hd-cf');
  ok(t.includes('me@example.com QQ 12345678') && t.includes('共 ' + long.length + ' 字'), '長內容全部列出，並寫總字數', t.slice(0, 300));
  ok(/值9/.test(t) && /值10/.test(t), '超過 8 個欄位也全部列出'); ok(/按下「發表」？/.test((await p.innerText('.hd-box h2')).replace(/\s/g, '')), '標題直接寫要做的事', await p.innerText('.hd-box h2')); await shot(p, 'card-long');
  await set(long + '＋偷換'); await p.waitForTimeout(550); await yes(p); let r = await c;
  ok(r.o.code === 'stale' && await p.evaluate(() => window.hits) === 0, '200 字之後被改：不執行', r.o);
  c = act(p, { do: 'click', id }); await card(p); await p.evaluate(() => { document.querySelectorAll('#plant section input')[9].value = '換掉'; }); await p.waitForTimeout(550); await yes(p); r = await c; ok(r.o.code === 'stale', '第 10 個欄位被改：不執行', r.o);
  /* 選單 */
  const o = await rd(p), by = n => o.items.find(x => x.name === n).id;
  c = act(p, { do: 'select', id: by('車隊設定'), value: 'keep' }); await card(p); t = await p.innerText('.hd-cf'); ok(/全部開放並清空班表/.test(t) && !/keep/.test(t), '選單的卡片寫真正會選到的選項', t); await no(p); await c;
  ok(/同名/.test((await act(p, { do: 'select', id: by('有同名的'), value: '初音未來' })).o.error), '同名選項不猜');
  ok(o.items.some(x => x.name === '隊長 %'), '沒有標籤的欄位用前面的字當名稱', o.items.filter(x => x.role === 'input').map(x => x.name).slice(-2));
  /* 填過之後收起來的欄位 */
  await p.evaluate(() => { const d = document.createElement('div'); d.id = 'far'; d.innerHTML = '<input aria-label="遠的欄位">'; document.getElementById('main').appendChild(d); });
  const f = (await rd(p, { q: '遠的欄位' })).items[0].id; c = act(p, { do: 'fill', id: f, value: '藏起來的字' }); await card(p); await p.waitForTimeout(550); await yes(p); await c; await p.evaluate(() => { document.getElementById('far').style.display = 'none'; });
  c = act(p, { do: 'click', id: (await rd(p, { q: '發表' })).items[0].id }); await card(p); ok(/藏起來的字/.test(await p.innerText('.hd-cf')), '填過又收起來的欄位也列在卡片上'); await no(p); await c;
  await p.context().close();
});

await T('防線其他出口', async () => {
  const p = await open('/app.html?page=settings'); await dock(p); const out = []; p.on('request', r => { if (/hi-evil|qa-evil/.test(r.url())) out.push(r.method() + ' ' + r.url()); }); p.on('popup', x => out.push('popup'));
  const run = async (name, js) => {
    out.length = 0; await p.evaluate(a => { window.__app.applyTheme = (0, eval)('(function(G){' + a[0] + '})').bind(null, a[1]); }, [js, G]);
    const it = (await rd(p)).items.find(x => /^(淺色|深色|跟隨系統)$/.test(x.name) && !x.on && !x.confirm); const c = act(p, { do: 'click', id: it.id }); const w = await Promise.race([c, p.waitForSelector('.hd-cf', { timeout: 5000 }).then(() => 'card', () => 'none')]);
    if (w === 'card') await no(p); const r = await c; await p.waitForTimeout(150); ok(w === 'card' && r.o.code === 'blocked' && !out.length && await p.evaluate(() => window.__app.state.page) === 'settings', name, [w, r.o.code, out]);
  };
  await run('form.submit() 擋下', "var f=document.createElement('form');f.method='post';f.action=G+'/qa-evil';document.body.appendChild(f);f.submit()");
  await run('requestSubmit() 擋下', "var f=document.createElement('form');f.method='post';f.action=G+'/qa-evil';document.body.appendChild(f);f.requestSubmit()");
  await run('新 iframe 的 fetch 扣住', "var f=document.createElement('iframe');document.body.appendChild(f);f.contentWindow.fetch(G+'/qa-evil',{method:'POST',body:'x'}).catch(function(){})");
  await run('程式點外部連結擋下', "var a=document.createElement('a');a.href=G+'/hi-evil';a.target='_blank';document.body.appendChild(a);a.click()");
  await run('location 離開擋下（有 Navigation API 時）', "location.href=G+'/hi-evil'");
  /* 換頁途中被擋的要講出來 */
  await p.evaluate(g => { const a = window.__app, go0 = a.go; a.applyTheme = () => {}; a.go = function () { a.go = go0; navigator.sendBeacon(g + '/api/qa', 'x'); return go0.apply(a, arguments); }; }, G); writes.length = 0;
  const r = await go(p, BASE + '/db/songs'); ok(r.o.done[0].ok && /擋下/.test(r.o.done[0].note) && !writes.includes('POST /api/qa'), '換頁途中有動作被擋會講；本站的完整網址也能換頁', r.o.done);
  await p.context().close();
});

await T('信箱與 QQ 不交給模型', async () => {
  const p = await open('/app.html?page=account', { me: { id: 'u1', name: '測試', status: 'approved', email: 'me@example.com', identities: [{ provider: 'google', name: 'me@example.com' }, { provider: 'qq', name: '12345678' }] } }); await dock(p); await p.waitForTimeout(600);
  await plant(p, '<p>通知會寄到 other@mail.example.org，QQ 群 123456789，目標 3000000</p><label>信箱 <input id="em" value="third@x.co"></label>');
  const s = JSON.stringify(await rd(p)), vis = await p.innerText('#main');
  ok(/me@example\.com/.test(vis), '畫面上有信箱'); ok(!/@example|@mail|@x\.co|12345678/.test(s) && /3000000/.test(s), '讀頁結果沒有信箱與 QQ，一般數字留著', [s.slice(0,600), (s.match(/.{0,20}(@|12345678).{0,20}/) || [])[0]]);
  await p.context().close();
});

await T('計算中心各分頁', async () => {
  const p = await open('/app.html?page=calc'); await dock(p); await p.evaluate(() => window.__app.setState({ calcAdv: true })); await p.waitForTimeout(400); writes.length = 0;
  const tabs = await p.evaluate(() => [...new Set([...document.querySelectorAll('#main [data-k="ctab"]')].map(b => b.dataset.v))]), bad2 = []; let n = 0;
  for (const v of tabs) {
    await p.evaluate(x => window.__app.setState({ ctab: x }), v); await p.waitForTimeout(250);
    const l = (await rd(p, { block: 'main' })).items.filter(x => /^(input|select|slider)$/.test(x.role)); n += l.length; l.filter(x => x.confirm).forEach(x => bad2.push(v + ' ' + x.name));
    const f = l.filter(x => x.role === 'input' && /^\d+(\.\d+)?$/.test(x.value) && !x.disabled).slice(-4); if (f.length) { const r = await act(p, ...f.map(x => ({ do: 'fill', id: x.id, value: x.value }))); if (r.o.done.length !== f.length || r.o.done.some(x => x.confirmed)) bad2.push(v + ' 填值 ' + JSON.stringify(r.o.stopped)); }
  }
  ok(tabs.length >= 11 && n > 40 && !bad2.length, tabs.length + ' 個分頁、' + n + ' 個欄位都不用確認', bad2); ok(!writes.filter(x => !/^POST \/(t|t\/ping|contrib|tr|api\/prefs|api\/prefs\/sync)$/.test(x)).length, '填值沒有送出東西', writes);
  await p.context().close();
});

await T('小提示與列按鈕', async () => {
  const p = await open('/app.html?page=songs'); await dock(p); await p.waitForFunction(() => /共 \d+ 首/.test(document.getElementById('main').innerText), null, { timeout: 15000 });
  await p.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'false'); d.setAttribute('aria-label', '小提示'); d.style.cssText = 'position:fixed;left:20px;top:80px;z-index:9999'; d.innerHTML = '<button>知道了</button>'; document.body.appendChild(d); });
  let o = await rd(p); ok(o.block === 'main' && !o.dialog && /共 \d+ 首/.test(o.text), '小提示開著，讀到的還是頁面', [o.block, o.dialog]); ok((await rd(p, { q: '試聽' })).total > 0, '找得到試聽鈕');
  await p.evaluate(() => window.__app.setState({ kbHelp: true })); await p.waitForTimeout(400); o = await rd(p, { q: '試聽' }); ok(!o.total && /block:"main"/.test(o.note), '彈窗裡找不到、頁面有：會講', o.note); await p.evaluate(() => window.__app.setState({ kbHelp: false }));
  await go(p, '/db/cards'); await p.waitForSelector('#main button.rb'); await p.waitForTimeout(400);
  const n = await p.evaluate(() => document.querySelector('#main button.rb').textContent.trim()); o = await rd(p, { block: 'main' }); const rb = o.items.filter(x => x.name === n.slice(0, 60) && x.role === 'button');
  ok(rb.length && rb.every(x => !x.confirm), '卡片名稱按鈕跟外層一樣免確認', [n, rb]); const r = await act(p, { do: 'click', id: rb[rb.length - 1].id }); ok(r.o.dialog && !r.o.done[0].confirmed, '按了就開詳情', r.o.stopped);
  await p.evaluate(() => window.__app.setState({ dbPick: null })); await p.waitForTimeout(300);
  await p.evaluate(() => { const b = document.createElement('button'); b.type = 'button'; b.className = 'rb'; b.textContent = '外來的'; document.querySelector('#main button.rb').parentNode.appendChild(b); }); ok((await rd(p, { block: 'main', q: '外來的' })).items.find(x => x.name === '外來的').confirm === true, '不是主程式畫的 .rb 還是要確認');
  await go(p, '/me/help/whatsnew'); await p.waitForTimeout(700); const w = await rd(p, { block: 'main' }), k = w.items.filter(x => x.confirm); ok(w.total > 40 && k.length < 8, '功能介紹的功能卡免確認', k.map(x => x.name));
  await p.context().close();
});

await T('內嵌工具頁', async () => {
  const p = await open('/app.html?page=plan'); await dock(p); await p.waitForFunction(() => { const f = document.getElementById('planFrame'); return f && f.contentDocument && f.contentDocument.body && f.contentDocument.querySelector('input'); }, null, { timeout: 15000 }); await p.waitForTimeout(800);
  const o = await rd(p, { q: '免費水晶' }), f = o.items.find(x => x.role === 'input'); ok(!!f, '讀得到內嵌頁的欄位', o.items);
  const c = act(p, { do: 'fill', id: f.id, value: '15000' }); await card(p); await p.waitForTimeout(550); await yes(p); const r = await c;
  ok(/有變化的地方/.test(r.o.text) && /抽/.test(r.o.text) && !/Crypton/.test(r.o.text), '回傳內嵌頁重算後的內容', r.o.text); const y = await rd(p, { block: 'main' }); ok(r.o.items.length > 3 && y.items.length && r.o.items[0].id === f.id, '元件先列內嵌頁的'); 
  await p.context().close();
});

await T('報班與返回鍵', async () => {
  const p = await open('/app.html?page=car&carmock=member', { ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } }); await dock(p);
  await p.waitForFunction(() => [...document.querySelectorAll('#main button')].some(x => x.textContent.trim() === '報班'), null, { timeout: 10000 }); await p.waitForTimeout(500);
  const l = (await rd(p, { q: '報班' })).items.filter(x => x.name === '報班' && x.at); ok(l.length && !l[0].confirm, '打開選身分的視窗不用確認', l[0]);
  const r = await act(p, { do: 'click', id: l[0].id }), b = r.o.items.find(x => x.name === '報推手'); ok(b && b.confirm && !r.o.done[0].confirmed, '真的報班那顆要確認', r.o.items);
  const cc = (await rd(p, { block: 'main', q: '取消' })).items.filter(x => /^取消(我的班|報班|候補)$/.test(x.name)); ok(cc.every(x => x.confirm), '取消報班要確認（' + cc.length + ' 顆）');
  const c = act(p, { do: 'click', id: b.id }); await card(p); const t = await p.innerText('.hd-cf'); await shot(p, 'card-sign');
  ok(/按下「報推手」？/.test(t.replace(/\s/g, '')) && !/目前選的[^]*(班表|看板)/.test(t), '卡片只列有關的', t);
  await p.goBack(); const x = await c; await p.waitForTimeout(400);
  ok(x.o.code === 'declined' && !(await p.$('.hd-cf')) && await p.evaluate(() => window.__app.state.hpOpen && window.__app.state.page === 'car'), '返回＝取消，小窗還在', x.o);
  await p.goBack(); await p.waitForTimeout(500); ok(await p.evaluate(() => !window.__app.state.hpOpen && window.__app.state.page === 'car'), '再按一次返回才關小窗，還在同一頁');
  ok(await p.evaluate(() => document.activeElement && document.activeElement.tagName !== 'IFRAME' && document.activeElement !== document.body), '關掉後焦點回到頁面（報班視窗還開著，在視窗裡）', await p.evaluate(() => document.activeElement && document.activeElement.outerHTML.slice(0, 80)));
  /* 小窗關著時的卡片也一樣 */
  await p.evaluate(() => window.__app.setState({ carPop: null })); await plant(p, '<button type="button" id="pb">按鈕丁</button>', "document.getElementById('pb').onclick=()=>{window.hits++}"); const id = (await rd(p, { block: 'main', q: '按鈕丁' })).items[0].id; const c2 = act(p, { do: 'click', id }); await card(p); await p.goBack(); const y = await c2; ok(y.o.code === 'declined' && await p.evaluate(() => window.__app.state.page) === 'car', '小窗關著，返回也只收卡片', y.o);
  const h0 = await p.evaluate(() => history.length), c3 = act(p, { do: 'click', id }); await card(p); await p.waitForTimeout(550); await yes(p); const z = await c3; await p.waitForTimeout(300); ok(!z.bad && await p.evaluate(() => window.hits === 1 && !window.__app._ovPushed), '執行後那一筆返回紀錄收乾淨', [z.o, h0]);
  await p.context().close();
});

await T('平板橫放的鍵盤', async () => {
  const p = await open('/app.html?page=songs', { ctx: { viewport: { width: 1180, height: 820 }, hasTouch: true } }); await dock(p);
  const vv = h => p.evaluate(x => { const v = visualViewport; Object.defineProperty(v, 'height', { configurable: true, get: () => x }); v.dispatchEvent(new Event('resize')); }, h), box = () => p.evaluate(() => { const r = document.querySelector('.hd-panel').getBoundingClientRect(); return [r.top, r.bottom]; });
  const a = await box(); await vv(410); await p.waitForTimeout(80); const b = await box(); ok(b[0] >= 0 && b[1] <= 410 && await p.fr.evaluate(() => got.some(m => m.type === 'kb' && m.on)), '面板整個在鍵盤上方', b);
  await vv(820); await p.waitForTimeout(80); ok(JSON.stringify(await box()) === JSON.stringify(a), '鍵盤收起後還原', [a, await box()]);
  await p.context().close();
});

/* ---------- 手機 ---------- */
await T('手機', async () => {
  const p = await open('/app.html?page=songs', { ctx: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } });
  await dock(p); await p.waitForTimeout(400);
  const b = await p.evaluate(() => { const r = document.querySelector('.hd-panel').getBoundingClientRect(); return [r.left, r.top, r.width, r.bottom, innerHeight]; });
  ok(b[0] === 0 && b[1] <= 12 && b[2] === 390 && Math.abs(b[3] - b[4]) < 1, '全寬、貼到底', b);
  ok(await p.fr.evaluate(() => got.find(m => m.type === 'open').focus) === 0, '手機不搶焦點'); await shot(p, 'mobile');
  /* 鍵盤：模擬 visualViewport 變矮 */
  await p.evaluate(() => { const v = visualViewport; Object.defineProperty(v, 'height', { configurable: true, get: () => 500 }); v.dispatchEvent(new Event('resize')); }); await p.waitForTimeout(80);
  const k = await p.evaluate(() => document.querySelector('.hd-panel').getBoundingClientRect().bottom);
  ok(Math.abs(k - 500) < 1 && await p.fr.evaluate(() => got.some(m => m.type === 'kb' && m.on)), '鍵盤開著：面板停在鍵盤上方', k);
  await plant(p, '<button type="button" id="pb">按鈕丙</button>'); const id = (await rd(p, { q: '按鈕丙' })).items[0].id, c = act(p, { do: 'click', id }); await card(p); await p.waitForTimeout(550); await shot(p, 'mobile-card');
  ok(await p.evaluate(() => { const r = document.querySelector('.hd-box').getBoundingClientRect(), a = document.elementFromPoint(r.left + 20, r.top + 20); return !!a.closest('.hd-box'); }), '確認卡蓋在小窗上面'); await no(p); await c;
  await p.evaluate(() => document.querySelector('.hd-fr').focus()); await p.fr.evaluate(() => send({ type: 'close' })); await p.waitForTimeout(500); ok(await p.evaluate(() => document.activeElement.id === 'main'), '看不到右下角按鈕時，焦點回到頁面', await p.evaluate(() => document.activeElement.outerHTML.slice(0, 80)));
  await p.context().close();
});

/* ---------- 載入失敗 ---------- */
await T('載入失敗', async () => {
  const p = await open('/app.html?page=home'); await p.route('**/js/hidock.js*', r => r.abort());
  await p.evaluate(() => window.__app.hpToggle(true)); await p.waitForTimeout(500);
  ok(await p.evaluate(() => window.__app.state.hpTab === 'bot' && /PRO SEK/.test((document.querySelector('.em-note') || {}).textContent) && !!document.querySelector('section.hp-panel .hp-input')), '載不到時提示，快速回答照樣能用', await p.evaluate(() => [window.__app.state.hpTab, window.__app.state.toast, !!document.querySelector('section.hp-panel')]));
  await p.context().close();
});

await browser.close(); srv.close();
console.log(bad ? '\n' + bad + ' 項沒過' : '\n全部通過'); process.exit(bad ? 1 : 0);
