// 設定頁智能助手的整套流程：畫面是真的 js/nekoai.js，後端是真的 worker/src/nekoai.js，機器人與模型是假的，不連外。
// 用法：node tests/nekoai-page.mjs（CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
import { handleNekoAi, _resetNeko } from '../worker/src/nekoai.js';
import { _resetHi } from '../worker/src/hi.js';
import { world, mint, GID, SITE, DAYS, NOW, EVIL } from '../worker/test/nekoai-fake.mjs';
import { bridgeHeaders, b64urlJson } from '../worker/src/bridge.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('/opt/node22/lib/node_modules/playwright'); }
const ROOT = fileURLToPath(new URL('../', import.meta.url)), SHOTS = process.env.SHOTS || '', MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };
let w;
const PAGE = '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#fdf3e6"><h1 style="padding:20px;font-weight:400">設定</h1><div id="bar" class="bar" hidden></div><script src="/js/nekoai.js"></script>';
/* 假的正式後端：/nekoai 走真的 worker 程式；/car/api/neko 照代理的做法簽章轉給假機器人 */
const srv = createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), chunks = []; for await (const c of q) chunks.push(c); const body = Buffer.concat(chunks);
  if (u.pathname === '/t') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(PAGE); }
  if (u.pathname === '/nekoai') {
    const h = { Origin: SITE, 'cf-connecting-ip': '203.0.113.9' }; if (q.headers['x-car-link'] != null) h['X-Car-Link'] = q.headers['x-car-link'];
    const url = new URL('https://games.test' + q.url), x = await handleNekoAi(new Request(url, { method: q.method, headers: h, body: body.length ? body : undefined }), w.env, url, async () => null);
    r.writeHead(x.status, { 'content-type': x.headers.get('content-type') }); const rd = x.body.getReader(); q.on('close', () => {}); r.on('close', () => rd.cancel().catch(() => {}));
    for (;;) { const { done, value } = await rd.read().catch(() => ({ done: true })); if (done) break; r.write(value); } return r.end();
  }
  if (u.pathname === '/car/api/neko') {
    const p = '/api/neko' + u.search, who = JSON.parse(Buffer.from(q.headers['x-car-link'].split('.')[0], 'base64url')).m;
    const x = await w.bot.fetch('https://bot.test' + p, { method: q.method, body, headers: await bridgeHeaders('test-secret', { method: q.method, pathq: p, ident: b64urlJson({ v: 1, qq: [{ g: GID, m: who }] }), ip: '', body: new Uint8Array(body) }) });
    r.writeHead(x.status, { 'content-type': 'application/json' }); return r.end(await x.text());
  }
  const f = ROOT + decodeURIComponent(u.pathname.slice(1)); if (!existsSync(f) || !extname(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port;
const exe = process.env.CHROME || ['/opt/pw-browsers/chromium/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find(f => existsSync(f) && !existsSync(f + '/.')) || undefined;
const browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox'], executablePath: exe }); let page;
const seq = (...a) => (B, n) => { const s = a[Math.min(n, a.length) - 1]; return typeof s === 'function' ? s(B) : s; };
const errs = [];
async function open(o = {}) {
  _resetNeko(); _resetHi(); w = world(); Object.assign(w.env, o.env);
  if (page) await page.context().close();
  const c = await browser.newContext({ viewport: { width: o.wide || 390, height: o.wide ? 860 : 844 }, locale: 'zh-TW', reducedMotion: 'reduce', hasTouch: !o.wide });
  page = await c.newPage(); page.setDefaultTimeout(6000); page.on('pageerror', e => errs.push(e.message));
  await page.route(u => !String(u).startsWith(BASE), r => r.abort());
  await page.goto(BASE + (o.url || '/t')); if (o.wait) await page.waitForSelector(o.wait);
  if (!(await page.evaluate(() => !!window.NekoAI))) await page.addScriptTag({ url: '/js/nekoai.js' });
  await page.evaluate(() => { document.querySelectorAll('.nka').forEach(e => e.remove()); document.body.classList.remove('nka-on'); });   // 設定頁自己掛的那一個拿掉，這裡只測自己掛的
  await page.evaluate(([gid, link, dock]) => { window.applied = []; window.CAR = 1; window.GIDX = gid; window.ai = NekoAI.mount({ gid: () => window.GIDX, car: () => window.CAR, link, dock, onApplied: (c, u) => window.applied.push([c.title, !!u]) }); }, [GID, o.tok || mint(o.who || 'A', o.link), !!o.dock]);
  if (!o.closed) { if (await page.locator('.nka-fab').isVisible()) await page.click('.nka-fab button'); await page.waitForSelector('.nka-ok:not([hidden])'); }
}
const say = async q => { w.claude.calls.length = 0; await page.fill('.nka-in textarea', q); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.querySelector('.nka-in button').getAttribute('aria-label') === '送出'); };
const last = s => page.locator('.nka-re').last().locator(s), txt = s => last(s).allInnerTexts(), press = async n => { await last('.nka-act button').filter({ hasText: n }).click(); };
const shot = async n => { if (SHOTS) await page.screenshot({ path: SHOTS + '/ai-' + n + '.png' }); };
const setCard = seq({ blocks: [{ tool: 'propose_settings', input: { changes: [{ key: 'lock_before', value: 3 }], reason: '明天起會晚一點鎖' } }] }, { blocks: [{ text: '可以喔，改之前先給你看，沒問題再按「套用」。' }] });

try {
  await open({ closed: true }); ok(await page.locator('.nka-box').isHidden() && (await page.locator('.nka-fab button').boundingBox()).width >= 44, '一開始只有按鈕'); await shot('390-0');
  await page.evaluate(() => { document.getElementById('bar').hidden = false; }); ok((await page.locator('.nka-fab').boundingBox()).y < 760, '有儲存列時按鈕往上讓');
  await page.click('.nka-fab button'); await page.waitForSelector('.nka-ok:not([hidden])'); ok(await page.locator('.nka-ok').innerText() === '讀得到班表' && await page.locator('.nka-ask').count() === 4 && await page.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', '打開：狀態、範例問題、可以直接打字'); await shot('390-1');
  await open({ closed: true }); w.bot.blind = 1; await page.click('.nka-fab button'); await page.waitForFunction(() => /班表/.test(document.querySelector('.nka-ok').textContent)); ok(await page.locator('.nka-ok.no').innerText() === '讀不到班表', '讀不到就不說讀得到'); await open();
  ok(!/%|額度|剩/.test(await page.locator('.nka-box').innerText()), '畫面不寫額度');

  w.claude.script = seq({ blocks: [{ tool: 'read_person', input: { date: DAYS[0], name: '小海' } }] }, { blocks: [{ text: '小海 12/31 **20-21** 是候補第 1 位。\n- 三個推手位都坐滿了\n- 目前是倍率高的先，小海 3.00' }] });
  await say('為什麼小海今天 20 點沒排上'); ok(await last('b').innerText() === '20-21' && await last('li').count() === 2, '問班表：粗體與清單', await txt('p')); await shot('390-2');

  w.claude.script = setCard; await say('幫我改成開跑前 3 小時鎖班');
  ok(await last('del').innerText() === '不限' && await last('ins').innerText() === '3 小時' && w.bot.v.lock_before === 0, '改動卡片：還沒套用就沒有改'); await shot('390-3');
  await press('套用'); await last('.nka-act span').filter({ hasText: '已套用' }).waitFor(); ok(w.bot.v.lock_before === 3 && w.bot.writes.length === 1, '按套用才寫入', w.bot.writes);
  await press('復原'); await last('.nka-act span').filter({ hasText: '已復原' }).waitFor(); ok(w.bot.v.lock_before === 0 && JSON.stringify(await page.evaluate(() => window.applied)) === '[["改設定",false],["改設定",true]]', '復原，頁面收到通知');
  w.claude.script = () => ({ blocks: [{ text: '好' }] }); await say('謝謝'); ok(/（我按了套用：改設定，1 項成功）[\s\S]*（我按了復原/.test(w.claude.calls[0].messages.slice(-1)[0].content[1].text), '接下來的問題知道按過什麼');

  w.claude.script = setCard; await say('再改一次'); w.bot.v.lock_before = 9; await press('套用'); await last('.nka-card .nka-err').waitFor(); ok(/有人改過/.test(await last('.nka-card .nka-err').innerText()) && w.bot.v.lock_before === 9, '別人剛改過就不蓋掉');
  await press('先不要'); ok(/沒有套用/.test(await last('.nka-act').innerText()), '先不要');

  w.claude.script = seq({ blocks: [{ tool: 'propose_shift', input: { action: 'add', name: '小滿', slots: [{ date: DAYS[0], hours: ['21:00', '22:00'] }, { date: DAYS[1], hours: ['00:00'] }] } }] }, { blocks: [{ text: '準備好了，兩天各一格。' }] });
  await say('幫小滿報今天 21 到 1 點'); ok((await txt('dt')).join() === '12/31 21-22,1/1 00-01' && /12\/31 22-23 不會動：還沒開班/.test((await txt('.note')).join()), '跨日報班的卡片', await txt('.nka-card')); await shot('390-4');
  w.bot.refuse = '21:00'; await press('套用'); await last('.nka-act span').filter({ hasText: '套用了 1 項' }).waitFor(); ok(/12\/31 21:00：剛剛截止了/.test(await last('.nka-card .nka-err').innerText()) && w.bot.seats[DAYS[1]]['00:00'].includes('Y'), '部分成功寫清楚哪一格');
  w.bot.refuse = ''; await press('復原'); await last('.nka-act span').filter({ hasText: '已復原' }).waitFor(); ok(JSON.stringify(w.bot.writes.slice(-1)[0].body.by_date) === JSON.stringify({ [DAYS[1]]: ['00:00'] }) && !w.bot.seats[DAYS[1]]['00:00'].includes('Y'), '只復原成功的那一格', w.bot.writes.slice(-1));

  w.claude.script = () => ({ blocks: [{ text: '<img src=x onerror="window.pwn=1"> [點我](https://evil.test) <b>x</b>' }] }); await say('x'); ok(await page.evaluate(() => !window.pwn && !document.querySelector('.nka-log img,.nka-log a')), '回答裡的 HTML 與連結只當文字');
  w.claude.delay = 15; w.claude.script = () => ({ blocks: [{ text: '很長的回答'.repeat(300) }] }); await page.fill('.nka-in textarea', '講很多'); await page.keyboard.press('Enter'); await last('p').filter({ hasText: '很長' }).first().waitFor(); await page.click('.nka-in button'); await page.waitForTimeout(150); w.claude.delay = 0; ok(w.claude.aborted === 1 && await page.locator('.nka-in button').getAttribute('aria-label') === '送出', '可以停止');
  w.claude.script = () => ({ status: 529, type: 'overloaded_error' }); await say('忙線'); ok(/比較忙/.test(await last('.nka-err').innerText()), '忙線有說明'); w.claude.script = () => ({ blocks: [{ text: '這次好了' }] }); await last('button').click(); await last('p').filter({ hasText: '這次好了' }).waitFor(); ok(true, '再試一次');
  await page.click('.nka-top button[aria-label=清除對話]'); ok(await page.locator('.nka-ask').count() === 4 && await page.locator('.nka-me').count() === 0, '清除對話');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.nka *')].every(e => !e.childNodes.length || parseFloat(getComputedStyle(e).fontSize) >= 16)), '手機不會橫向捲動，字都有 16px');
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); ok(await page.evaluate(() => !!document.activeElement.closest('.nka-box')), '手機面板打開時 Tab 留在裡面');
  await page.keyboard.press('Escape'); ok(await page.locator('.nka-box').isHidden() && await page.evaluate(() => document.activeElement.getAttribute('aria-label')) === '問小幫手', 'Esc 關閉，焦點回到按鈕');
  ok(await page.evaluate(() => Object.keys(localStorage).every(k => k === 'helper-ai-off')), '對話沒有存在裝置裡');

  // 審查補的
  await open();
  w.claude.script = seq({ blocks: [{ tool: 'propose_shift', input: { action: 'add', name: EVIL, slots: [{ date: DAYS[0], hours: ['21:00'] }] } }] }, { blocks: [{ text: '準備好了。' }] }); await say('幫他報'); await press('先不要');
  w.claude.script = () => ({ blocks: [{ text: '好' }] }); await say('下一題'); ok(!JSON.stringify(w.claude.calls[0].messages).includes(EVIL.slice(0, 8)) && /先不要：報班/.test(JSON.stringify(w.claude.calls[0].messages)), '別人取的名字不會變成使用者說的話', w.claude.calls[0].messages);
  await open({ car: true }); w.claude.script = seq({ blocks: [{ tool: 'propose_shift', input: { action: 'add', slots: [{ date: DAYS[1], hours: ['00:00'] }] } }] }, { blocks: [{ text: '準備好了。' }] }); await say('報班');
  await page.evaluate(() => { window.CAR = 2; window.GIDX = '900000000000000009'; }); await press('套用'); await last('.nka-act span').filter({ hasText: '已套用' }).waitFor().catch(() => {}); let q = w.bot.writes.slice(-1)[0] || {};
  ok(q.body && q.body.car === 1 && q.q.car === '1' && q.q.gid === GID && q.body.gid === GID, '出卡片之後切到別台車或別的伺服器，套用仍送到原本那裡', q);
  await page.evaluate(() => { window.CAR = 1; }); w.claude.calls.length = 0; await page.fill('.nka-in textarea', '換伺服器了'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); ok(await page.locator('.nka-me').count() === 1 && !w.claude.calls.length, '換伺服器後不帶舊對話');

  await open({ who: 'M' }); ok((await page.locator('.nka-ask').allInnerTexts()).includes('我為什麼沒排上') && !(await page.locator('.nka-ask').allInnerTexts()).join().includes('鎖班'), '成員看到自己用得到的範例');
  w.claude.script = seq({ blocks: [{ tool: 'read_attendance', input: { name: '小滿' } }] }, { blocks: [{ text: '別人的出勤要請管理員看喔。' }] }); await say('小滿鴿過幾次'); ok(!JSON.stringify(w.claude.calls).includes('noshow'), '成員問別人的出勤被擋'); await shot('390-5');
  await open({ link: { e: NOW() - 9 } }); ok(/過期/.test(await page.locator('.nka-log').innerText()) && await page.locator('.nka-in textarea').isDisabled(), '連結過期：說明並停用'); await shot('390-6');
  await open({ env: { HI_MONTH_SITE: '0' } }); ok(/恢復/.test(await page.locator('.nka-log').innerText()) && await page.locator('.nka-ok').innerText() === '額度用完', '每月上限到了：說何時恢復'); await shot('390-7');

  const real = existsSync(ROOT + 'helper.html');   // 有設定頁就疊在上面看，沒有就用空白頁
  await open({ wide: 1280, dock: true, ...(real ? { url: '/helper.html?demo=1', wait: '#app:not([aria-busy])' } : {}) }); ok(await page.locator('.nka-box').isVisible() && await page.evaluate(() => getComputedStyle(document.body).paddingRight === '390px' && !document.activeElement.closest('.nka')), '桌面固定在右側、預設打開、不搶焦點');
  w.claude.script = setCard; await say('幫我改成開跑前 3 小時鎖班'); await shot('1280-1'); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '桌面沒有橫向捲動');
  await page.click('.nka-top button[aria-label=關閉]'); await shot('1280-2'); ok(await page.evaluate(() => getComputedStyle(document.body).paddingRight) !== '390px' && await page.locator('.nka-fab').isVisible(), '可以收起來');
  ok(!errs.length, '沒有程式錯誤', errs);
} catch (e) { ok(false, '流程中斷：' + e.message.split('\n').slice(0, 3).join(' ')); await shot('fail'); }
await browser.close(); srv.close(); console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
