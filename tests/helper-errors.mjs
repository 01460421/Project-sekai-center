// 設定頁（helper.html）、成員頁（qq.html）、聊天頁（hi.html）的錯誤狀態：每一種後端回應都要有白話原因、下一步，和小字的代碼（截圖看得出原因）。
// 真的瀏覽器＋假的機器人（攔截 games.project-sekai-center.com），不連正式站。名字、檔名都是編的。
// 本機：python3 -m http.server 8765 之後 node tests/helper-errors.mjs [段落…]（不給就全部跑；段落：gate save sub qq load size）
// BASE 可改網址、CHROME 指定瀏覽器、SHOT＝截圖資料夾（結尾要有 /）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765', SHOT = process.env.SHOT || '', ONLY = process.argv.slice(2), on = k => !ONLY.length || ONLY.includes(k);
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), G = '123456789012345678';
const tok = (e, o) => Buffer.from(JSON.stringify(Object.assign({ v: 1, k: 'dc', g: G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: '小海' }, o))).toString('base64url') + '.' + 'A'.repeat(43);
const qtok = e => Buffer.from(JSON.stringify({ v: 1, g: 'ABCDEF0123456789ABCDEF0123456789', m: 'FEDCBA9876543210FEDCBA9876543210', c: 1, e: Math.floor(Date.now() / 1000) + e, n: '小海' })).toString('base64url') + '.' + 'A'.repeat(43);
const wait = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + n + '.png' }); };
/* hook(body, 網址) → undefined 照常由假機器人回答｜'abort'｜[狀態碼, 物件或字串, content-type] */
async function open(o = {}) {
  const ctx = await br.newContext({ viewport: o.vp || { width: 390, height: 780 }, hasTouch: true, locale: 'zh-TW', serviceWorkers: 'block' }), p = await ctx.newPage(), errs = [];
  const bot = globalThis.HelperDemo(o.who || 'admin'), st = { p, ctx, errs, hook: o.hook, n: 0 }; p.on('pageerror', e => errs.push(e.message));
  await ctx.route('https://fonts.g*/**', r => r.abort());
  for (const f of o.block || []) await ctx.route('**/js/' + f + '*', r => r.abort());
  await ctx.route('https://games.project-sekai-center.com/**', async r => {
    const q = r.request(), H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    let b = null; try { b = q.method() === 'POST' ? q.postDataJSON() : null; } catch (e) {} const U = new URL(q.url()); st.n++;
    if (U.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    const f = st.hook && st.hook(b, U); if (f === 'abort') return r.abort();
    if (f) { const h = Object.assign({}, H); if (f[2]) h['content-type'] = f[2]; return r.fulfill({ status: f[0], headers: h, body: typeof f[1] === 'string' ? f[1] : JSON.stringify(f[1]) }); }
    try { const part = U.searchParams.get('part'); return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(part && part !== 'all' && !b ? await bot({ get: part, q: Object.fromEntries(U.searchParams) }) : await bot(b)) }); }
    catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify(Object.assign({ error: e.msg }, e.body)) }); }
  });
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800))); return st;
}
const gate = p => p.evaluate(() => { const g = document.querySelector('.gate'), c = g && g.querySelector('.gate-code, .code'); return g ? { h1: (g.querySelector('h1') || {}).innerText || '', p: (g.querySelector('p') || {}).innerText || '', code: c ? c.innerText : '', btn: Array.prototype.map.call(g.querySelectorAll('button'), x => x.innerText).join('|'), html: g.innerHTML } : null; });
const MIX = "AttributeError: module 'neko_hub' has no attribute 'PIG'";

if (on('gate')) { // 開頁時後端的每一種回應：[名稱, 狀態碼, 內容, 說明要有, 小字代碼要有, 按鈕要有, content-type]
  const C = [
    ['新舊檔混用（機器人沒接住的例外）', 500, { error: MIX }, /機器人的程式出錯了[\s\S]*整包重新上傳[\s\S]*可能要補傳：neko_hub\.py/, /AttributeError neko_hub\.PIG 500/, /再試一次/],
    ['少了一個檔', 500, { error: "ModuleNotFoundError: No module named 'pig_rank'" }, /程式出錯了[\s\S]*可能要補傳：pig_rank\.py/, /ModuleNotFoundError pig_rank 500/, /再試一次/],
    ['別的例外', 500, { error: "KeyError: 'style'" }, /機器人的程式出錯了/, /KeyError style 500/, /再試一次/],
    ['機器人帶固定代碼與要補傳的檔', 500, { error: '設定頁讀不出來，主機上的檔案新舊不一致', code: 'host_mixed', files: ['neko_hub.py', 'neko_rules.py'] }, /設定頁讀不出來，主機上的檔案新舊不一致。要補傳的檔：neko_hub\.py、neko_rules\.py/, /host_mixed 500/, /再試一次/],
    ['只有固定代碼（寫在 error）', 500, { error: 'host_mixed' }, /檔案新舊混在一起[\s\S]*整包重新上傳/, /host_mixed 500/, /再試一次/],
    ['只有固定代碼（寫在 code）', 500, { error: 'x', code: 'part_failed', files: 'neko_board.py' }, /有一部分機器人沒讀出來[\s\S]*要補傳的檔：neko_board\.py/, /part_failed 500/, /再試一次/],
    ['檔名欄位放了怪東西', 500, { error: 'host_mixed', files: ['<img src=x onerror=alert(1)>', '../../etc/passwd', 7, 'neko_hub.py'] }, /要補傳的檔：neko_hub\.py$/, /host_mixed 500/, /再試一次/],
    ['沒帶新欄位照舊', 503, { error: '主機忙不過來，等一下再試一次' }, /^主機忙不過來，等一下再試一次$/, /503/, /再試一次/],
    ['主機回了 500 的錯誤頁', 502, { error: 'bot_gateway_error', message: '主機或通道回了錯誤頁（500）', upstream: 500 }, /機器人有回應但出錯了（500），請告訴機器人管理員/, /bot_gateway_error 500/, /再試一次/],
    ['通道斷了', 502, { error: 'bot_gateway_error', message: '主機或通道回了錯誤頁（530）', upstream: 530 }, /機器人現在連不上/, /bot_gateway_error 530/, /再試一次/],
    ['不是從本站送的', 403, { error: 'bad_origin' }, /請從 project-sekai-center\.com 打開這一頁/, /bad_origin 403/, /再試一次/],
    ['403 但代碼不認得', 403, { error: 'invalid token', need_login: true }, /^沒有權限$/, /invalid token 403/, /再試一次/],
    ['不認得的代碼', 400, { error: 'bad_gid' }, /出了點問題/, /bad_gid 400/, /再試一次/],
    ['錯誤頁不是 JSON', 520, '<html><body>error code: 520</body></html>', /出了點問題/, /520/, /再試一次/, 'text/html'],
    ['網站自己出錯', 500, { error: 'server_error' }, /網站出了點問題/, /server_error 500/, /再試一次/],
    ['回 200 但資料缺欄位', 200, { ok: true, role: 'admin', uid: '1', rules: { modules: [] }, main: {}, me: {} }, /這一頁讀不懂[\s\S]*版本可能不一致/, /Error/, /再試一次/],
    ['不在這個車隊', 403, { error: 'no_access', message: '你沒有這個車隊的權限' }, /你沒有這個車隊的權限[\s\S]*\/小幫手 設定/, /no_access 403/, /貼上新的連結/],
    ['連結過期', 401, { error: 'link_expired' }, /\/小幫手 設定/, /link_expired 401/, /貼上新的連結/],
    ['斷線', 0, 'abort', /網路連不上/, /^network$/, /再試一次/]
  ];
  for (const [i, c] of C.entries()) {
    const s = await open({ hook: (b, U) => U.pathname === '/car/api/neko' ? (c[2] === 'abort' ? 'abort' : [c[1], c[2], c[6]]) : undefined }); await s.p.waitForSelector('.gate h1'); const g = await gate(s.p);
    ok(c[3].test(g.p) && c[4].test(g.code.replace(/^代碼：/, '')) && c[5].test(g.btn) && !/<img|onerror|passwd/.test(g.html) && (c[1] === 200 || !s.errs.length), '開頁 ' + c[0] + ' → 原因、下一步、代碼', g);
    if (i === 0) ok(!/出了點問題/.test(g.p) && !/module '|has no attribute/.test(g.p + g.code), '例外原文不整句照登，也不再只說「出了點問題」', g);
    if (c[0] === '不在這個車隊') ok(!/不是給這個伺服器/.test(g.h1), '不在車隊 ≠ 連結給錯伺服器', g.h1);
    if (c[0] === '連結過期') { await s.p.click('.gate button:has-text("貼上新的連結")'); ok(await wait(s.p, () => !!document.querySelector('.hg-paste input')), '過期畫面按「貼上新的連結」→ 出現貼上框'); }
    await shot(s.p, 'gate-' + String(i + 1).padStart(2, '0')); await s.ctx.close();
  }
  { const s = await open({ path: '/helper.html?g=' + G, hook: (b, U) => U.pathname === '/car/api/neko' ? [403, { error: 'no_access', message: '你沒有這個車隊的權限' }] : undefined }); await s.p.waitForSelector('.gate h1'); const g = await gate(s.p); ok(/你不在這個伺服器的名單裡/.test(g.h1) && /請伺服器的管理員確認/.test(g.p), '登入方式打開、不在名單 → 不叫人重拿連結', g); await s.ctx.close(); }
}

if (on('save')) { // 存到一半連結過期：留得住才說留著
  for (const who of ['admin', 'member']) {
    const s = await open({ who }), { p } = s; await p.waitForSelector('.top h1'); await p.evaluate(() => { location.hash = '#/me'; }); await p.click('button:has-text("私訊")'); await p.waitForSelector('#save');
    s.hook = b => b && b.action !== 'preview' ? [401, { error: 'link_expired' }] : undefined; await p.click('#save'); await wait(p, () => /連結過期/.test(document.getElementById('bar').innerText)); const t = await p.$eval('#bar', e => e.innerText);
    ok(/這一頁改的要重新選一次/.test(t) && !/幫你留著/.test(t) && /\/小幫手 設定/.test(t) && await p.evaluate(g => localStorage.getItem('helper-draft:' + g), G) === null, who + '：只改「我的」時連結過期 → 不說幫你留著', t); await shot(p, 'save-stale-' + who); await s.ctx.close();
  }
  { const s = await open(), { p } = s; await p.waitForSelector('.tile'); await p.evaluate(() => { location.hash = '#/room'; }); await p.click('#m-roomani .sw'); s.hook = b => b ? [401, { error: 'link_expired' }] : undefined; await p.click('#save'); await wait(p, () => /連結過期/.test(document.getElementById('bar').innerText)); const t = await p.$eval('#bar', e => e.innerText);
    ok(/先幫你留著/.test(t) && !!await p.evaluate(g => localStorage.getItem('helper-draft:' + g), G), '改一般設定時連結過期 → 真的有留，才說留著', t); await s.ctx.close(); }
  { const s = await open(), { p } = s; await p.waitForSelector('.tile'); await p.evaluate(() => { location.hash = '#/room'; }); await p.click('#m-roomani .sw'); s.hook = b => b ? [500, { error: MIX }] : undefined; await p.click('#save'); await wait(p, () => /沒存好/.test(document.getElementById('pill').innerText)); const t = await p.$eval('#bar', e => e.innerText);
    ok(/機器人的程式出錯了[\s\S]*neko_hub\.py[\s\S]*AttributeError neko_hub\.PIG 500/.test(t) && /1 項還沒儲存/.test(t), '儲存時機器人出錯 → 底欄有原因與代碼，改動留著', t); await shot(p, 'save-500'); await s.ctx.close(); }
}

if (on('sub')) { // 分頁自己的讀取失敗要有「再試一次」；按鈕動作的錯誤不能 3.6 秒就不見
  for (const [r, sel] of [['log', '.lg'], ['attend', '.at-tag, .none b, .tail']]) {
    const s = await open(), { p } = s; await p.waitForSelector('.tile'); s.hook = () => [500, { error: MIX }]; await p.evaluate(h => { location.hash = '#/' + h; }, r);
    const seen = await wait(p, () => Array.prototype.some.call(document.querySelectorAll('.main button'), x => x.innerText === '再試一次')), t = await p.$eval('.main', e => e.innerText); ok(seen && /機器人的程式出錯了/.test(t) && /AttributeError neko_hub\.PIG 500/.test(t), '#/' + r + ' 讀取失敗 → 原因、代碼、再試一次', t); await shot(p, 'sub-' + r);
    for (let q = -1; q !== s.n;) { q = s.n; await p.waitForTimeout(700); } // 等開頁時的背景讀取都回來：晚到的重畫會自己重抓一次，那時 hook 已拿掉就抓成功、按鈕不見
    s.hook = null; const n0 = s.n; await p.click('.main button:has-text("再試一次")'); ok(await wait(p, () => !/機器人的程式出錯了/.test(document.querySelector('.main').innerText) && !/載入中/.test(document.querySelector('.main').innerText)) && s.n > n0 && !!await p.$(sel), '#/' + r + ' 按再試一次 → 重抓、畫出來', await p.$eval('.main', e => e.innerText.slice(0, 200))); ok(!s.errs.length, '#/' + r + ' 沒有程式錯誤', s.errs); await s.ctx.close();
  }
  { const s = await open(), { p } = s; await p.waitForSelector('.tile'); await p.evaluate(() => { location.hash = '#/sheet'; }); await p.waitForSelector('button:has-text("檢查")'); s.hook = b => b ? [500, { error: 'x', code: 'part_failed' }] : undefined; await p.click('button:has-text("檢查")'); await wait(p, () => !document.getElementById('toast').hidden);
    await p.waitForTimeout(4500); const t = await p.$eval('#toast', e => e.hidden ? '' : e.innerText); ok(/part_failed 500/.test(t) && /知道了/.test(t), '按鈕動作失敗 → 提示 4.5 秒後還在，帶代碼與「知道了」', t); await shot(p, 'sub-toast'); await p.click('#toast button'); ok(await p.$eval('#toast', e => e.hidden), '按「知道了」收起來'); await s.ctx.close(); }
}

if (on('qq')) { // qq.html：簡體、代碼、按鈕
  const me = { guilds: [{ gid: 'qqg_x', name: '測試群', role: 'member', cars: [{ no: 1 }] }] };
  const C = [
    ['網站自己出錯', 500, { error: 'server_error', message: '伺服器發生錯誤，請稍後再試' }, /^网站出错了，等一下再试$/, /server_error 500/],
    ['不是從本站送的', 403, { error: 'bad_origin', message: '請從本站的報班網頁操作' }, /^请从本站的网页操作$/, /bad_origin 403/],
    ['新舊檔混用', 500, { error: MIX }, /^机器人的程序出错了[\s\S]*可能要补传：neko_hub\.py$/, /AttributeError neko_hub\.PIG 500/],
    ['固定代碼與檔名', 500, { error: 'host_mixed', files: ['neko_hub.py'] }, /文件新旧混在一起[\s\S]*要补传的文件：neko_hub\.py/, /host_mixed 500/],
    ['主機回了 500 的錯誤頁', 502, { error: 'bot_gateway_error', upstream: 500 }, /机器人有回应但出错了（500）/, /bot_gateway_error 500/],
    ['通道斷了', 502, { error: 'bot_gateway_error', upstream: 530 }, /^机器人暂时连不上，等一下再试$/, /bot_gateway_error 530/],
    ['不認得的代碼', 400, { error: 'weird_thing' }, /^出了点问题$/, /weird_thing 400/]
  ];
  for (const where of ['me', 'state']) for (const [i, c] of C.entries()) {
    const s = await open({ path: '/qq.html#t=' + qtok(1800), hook: (b, U) => /\/car\/link\/car\/me$/.test(U.pathname) ? (where === 'me' ? [c[1], c[2]] : [200, me]) : /\/car\/link\/state$/.test(U.pathname) ? [c[1], c[2]] : [404, { error: 'not_found' }] }); await s.p.waitForSelector('.gate h1'); await s.p.waitForTimeout(where === 'me' && i < 2 ? 1200 : 0); const g = await gate(s.p);
    ok(c[3].test(g.p) && c[4].test(g.code.replace(/^代码：/, '')) && /再试一次/.test(g.btn) && !/[伺務發錯請從報頁]/.test(g.p) && !s.errs.length, 'qq ' + (where === 'me' ? '找群' : '讀班表') + '：' + c[0] + ' → 簡體的原因與代碼', g); if (where === 'me') await shot(s.p, 'qq-' + String(i + 1).padStart(2, '0')); await s.ctx.close();
  }
  { const s = await open({ path: '/qq.html#t=' + qtok(1800), hook: (b, U) => /\/car\/link\/car\/me$/.test(U.pathname) ? [200, { guilds: [] }] : undefined }); await s.p.waitForSelector('.gate h1'); const g = await gate(s.p); ok(/找不到你的群/.test(g.h1) && /先看示范/.test(g.btn), 'qq 找不到群 → 至少有一顆按鈕', g); await shot(s.p, 'qq-nogroup'); await s.ctx.close(); }
}

if (on('load')) { // 有一個程式檔沒載到：不能永遠停在「載入中」
  for (const [path, file, re, btn] of [['/helper.html?demo=1', 'helper.js', /有檔案沒載到（helper\.js）[\s\S]*重新整理/, '重新整理'], ['/helper.html?demo=1', 'helper-mods.js', /有檔案沒載到（helper-mods\.js）/, '重新整理'], ['/qq.html?demo=1', 'qq.js', /有文件没加载到（qq\.js）[\s\S]*刷新/, '刷新'], ['/hi.html', 'hi.js', /有檔案沒載到（hi\.js）[\s\S]*重新整理/, '重新整理'], ['/hi.html', 'himd.js', /有檔案沒載到（himd\.js）/, '重新整理']]) {
    const s = await open({ path, block: [file] }), { p } = s, csp = []; p.on('console', m => { if (/Content Security Policy/.test(m.text())) csp.push(m.text()); });
    const seen = await wait(p, b => Array.prototype.some.call(document.querySelectorAll('button'), x => x.innerText === b && x.offsetParent), btn), t = await p.evaluate(() => document.body.innerText); ok(seen && re.test(t) && !/載入中…|加载中…/.test(t) && !csp.length, path + ' 少了 ' + file + ' → 說哪個檔、給重新整理', [t.replace(/\s+/g, ' ').slice(0, 200), csp]); await shot(p, 'load-' + file.replace('.js', '') + (path.includes('qq') ? '-qq' : ''));
    const nav = p.waitForNavigation({ timeout: 6000 }).then(() => true, () => false); await p.click('button:has-text("' + btn + '")'); ok(await nav, path + ' 少了 ' + file + ' → 按鈕會重新整理'); await s.ctx.close();
  }
  for (const path of ['/helper.html?demo=1', '/qq.html?demo=1']) { const s = await open({ path }), { p } = s; ok(await wait(p, () => !document.getElementById('app').hasAttribute('aria-busy')) && !/沒載到|没加载到/.test(await p.evaluate(() => document.body.innerText)) && !s.errs.length, path + ' 檔案都在 → 不會出現提示', s.errs); await s.ctx.close(); }
  // 這頁的後端不是機器人：給它最單純的回應，不要拿機器人的假資料餵它
  { const s = await open({ path: '/hi.html', hook: () => [200, { ok: true }] }), { p } = s; ok(await p.waitForFunction(() => !!document.getElementById('hello').textContent, null, { timeout: 25000 }).then(() => true, () => false) && !/沒載到/.test(await p.evaluate(() => document.body.innerText)), 'hi.html 檔案都在 → 不會出現提示', await p.evaluate(() => document.body.innerText.slice(0, 200))); await s.ctx.close(); }
}

if (on('size')) { // 360 寬：可以點的東西至少 44px，而且不左右溢出
  const scan = () => { const out = [], W = window.innerWidth; Array.prototype.forEach.call(document.querySelectorAll('.num button, .num input, .sg button, .seg button, .swt .dot, .h5 .lnk, .ord .g'), e => { const r = e.getBoundingClientRect(); if (r.width && r.height && (r.width < 43.5 || r.height < 43.5)) out.push(String(e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }); return { small: out.slice(0, 6), over: document.documentElement.scrollWidth - W }; };
  for (const w of [360, 320]) { const s = await open({ path: '/helper.html?demo=1', vp: { width: w, height: 740 } }), { p } = s, bad = []; await p.waitForSelector('.top h1');
    for (const r of ['sign', 'call', 'rate', 'seat', 'lock', 'me', 'look', 'attend', 'text']) { await p.evaluate(h => { location.hash = '#/' + h; }, r); await p.waitForTimeout(300); const o = await p.evaluate(scan); if (o.small.length || o.over > 0) bad.push([r, o]); if (w === 360 && r === 'me') await shot(p, 'size-me'); }
    ok(!bad.length, w + ' 寬：加減鈕、分頁鈕、顏色、看全部、拖曳把手都有 44px，不溢出', bad); await s.ctx.close(); }
}
await br.close(); console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
