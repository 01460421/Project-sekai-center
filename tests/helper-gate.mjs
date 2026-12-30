// 設定頁入口：先選 QQ 或 Discord。要先開本機伺服器；跑法 ORIGIN=http://127.0.0.1:8000 node tests/helper-gate.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const O = process.env.ORIGIN || 'http://127.0.0.1:8000';
let bad = 0; const ok = (c, m, x) => { console.log((c ? '  ok  ' : '  FAIL ') + m + (c ? '' : ' → ' + JSON.stringify(x))); if (!c) bad++; };
const tok = (k, e) => Buffer.from(JSON.stringify({ g: 'demo', k, e: Math.floor(Date.now() / 1000) + e })).toString('base64url') + '.' + 'x'.repeat(43);
const b = await chromium.launch();
async function open(path, me, w) {
  const c = await b.newContext({  viewport: { width: w || 1100, height: 800 } }), p = (c.setDefaultTimeout(5000), await c.newPage()), er = [], api = [];
  p.on('pageerror', e => er.push(e.message));
  await p.route(u => !u.href.startsWith(O), r => {
    const u = r.request().url();
    if (/\/car\//.test(u)) { api.push(u); return r.fulfill({ status: me ? me[0] : 401, contentType: 'application/json', headers: { 'access-control-allow-origin': O, 'access-control-allow-credentials': 'true' }, body: JSON.stringify(me ? me[1] : { error: 'need_login' }) }); }
    if (/\/auth\/discord/.test(u)) { api.push(u); return r.fulfill({ status: 200, contentType: 'text/html', body: 'login' }); }
    return r.abort();
  });
  await p.goto(O + path); await p.waitForTimeout(700); return { p, er, api, end: () => c.close() };
}
for (const w of [1100, 390]) {
  const { p, er, api, end } = await open('/helper.html', null, w);
  ok(await p.locator('.hg-one').count() === 2 && !api.length, w + '：沒帶連結先選平台，還沒選就不連後台', api);
  const l = await p.evaluate(() => [...document.querySelectorAll('.hg-one svg path')].map(x => x.getAttribute('d').length));
  ok(l.length === 2 && l.every(x => x > 500), w + '：兩個官方標誌', l);
  await p.click('.hg-one.qq'); ok(/网页/.test(await p.innerText('#app')) && await p.evaluate(() => document.documentElement.lang) === 'zh-Hans', w + '：QQ 版面是簡體');
  await p.click('.hg-swap'); ok(/\/小幫手 設定/.test(await p.innerText('#app')), w + '：可以換成 Discord');
  await p.click('.hd-bot:nth-of-type(2)'); ok(/\/我的 網頁/.test(await p.innerText('#app')), w + '：每隻機器人各自的指令');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + '：沒有左右捲動'); ok(!er.length, w + '：沒有錯誤', er);
  await p.reload(); await p.waitForTimeout(500); ok(/上次選的/.test(await p.innerText('.hg-one.dc')), w + '：記得上次選的'); await end();
}
{ const { p, api, end } = await open('/helper.html?plat=dc'); await p.click('.hd-login'); await p.waitForTimeout(500);
  ok(api.some(u => /\/auth\/discord\?r=%2Fhelper\.html%3Fplat%3Ddc%26in%3D1/.test(u)), '沒登入 → 去 Discord 登入，回來還在這頁', api); await end(); }
{ const { p, api, end } = await open('/helper.html?plat=dc&in=1'); ok(/沒有登入成功/.test(await p.innerText('#app')) && !api.some(u => /auth/.test(u)), '登入取消回來不會一直轉', api); await end(); }
{ const { p, end } = await open('/helper.html?plat=dc&in=1', [200, { guilds: [{ gid: '1', name: '甲' }, { gid: '2', name: '乙' }, { gid: 'qqg_9', name: '丙' }] }]); const t = await p.innerText('#app'); ok(/甲/.test(t) && /乙/.test(t) && !/丙/.test(t), '登入好 → 列出伺服器', t); await end(); }
{ const { p, end } = await open('/helper.html?plat=qq'); await p.fill('.hg-row input', 'https://example.com/'); await p.click('.hg-row button'); ok(/不是机器人给的/.test(await p.innerText('.hg-err')), '別的網址不收');
  await p.fill('.hg-row input', 'https://project-sekai-center.com/helper.html#t=' + tok('qq', -9)); await p.click('.hg-row button'); await p.waitForTimeout(500); ok(/过期/.test(await p.innerText('#app')), '貼過期的 QQ 連結會說過期', await p.innerText('#app')); await end(); }
{ const { p, end } = await open('/helper.html#t=' + tok('dc', 900)); ok(!await p.locator('.hg').count(), '帶連結進來不會出現選擇頁'); await end(); }
for (const d of ['1', 'qq']) { const { p, er, end } = await open('/helper.html?demo=' + d); await p.waitForTimeout(900); ok(!await p.locator('.hg').count() && !er.length, '示範 ' + d + ' 照舊', er); await end(); }
await b.close(); console.log(bad ? bad + ' 項失敗' : '全部通過'); process.exit(bad ? 1 : 0);
