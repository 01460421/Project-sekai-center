// 小幫手設定頁的操作流程：真的瀏覽器＋假的機器人（攔截 games.project-sekai-center.com，用 js/helper-demo.js 的假資料回答），不連正式站。
// 本機：python3 -m http.server 8765 之後 node tests/helper-page.mjs（BASE 可改網址、CHROME 指定瀏覽器）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import zlib from 'node:zlib';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765';
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), G = '123456789012345678', tok = e => Buffer.from(JSON.stringify({ v: 1, k: 'dc', g: G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: '小海' })).toString('base64url') + '.' + 'A'.repeat(43);

const PIX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
async function open(o = {}) {
  const ctx = await br.newContext({ viewport: o.vp || { width: 390, height: 844 }, hasTouch: true }), p = await ctx.newPage(), log = [], errs = [];
  const bot = globalThis.HelperDemo(o.who || 'admin'); p.on('pageerror', e => errs.push(e.message));
  await ctx.route('https://fonts.g*/**', r => r.abort());
  await ctx.route('https://games.project-sekai-center.com/**', async r => {
    const q = r.request(), H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const b = q.method() === 'POST' ? q.postDataJSON() : null, U = new URL(q.url());
    if (U.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    if (b && b.action === 'preview') { st.shots.push(b.kind); return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ ok: true, preview: PIX }) }); }
    if (U.searchParams.get('part') === 'attend') return r.fulfill({ status: 200, headers: H, body: JSON.stringify(await bot({ get: 'attend', q: Object.fromEntries(U.searchParams) })) });
    log.push({ url: q.url(), link: q.headers()['x-car-link'], b });
    const f = st.hook && st.hook(b, q); if (f === 'abort') return r.abort(); if (f) return r.fulfill({ status: f[0], headers: H, body: JSON.stringify(f[1]) });
    try { return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(await bot(b)) }); } catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify(Object.assign({ error: e.msg }, e.body)) }); }
  });
  const st = { shots: [], p, ctx, log, errs, hook: o.hook, bar: () => p.$eval('#bar', e => e.hidden ? '' : e.innerText), pill: () => p.$eval('#pill', e => e.innerText), sec: async s => { await p.evaluate(h => { location.hash = '#/' + h; }, s); await p.waitForTimeout(80); }, toast: () => p.$eval('#toast', e => e.hidden ? '' : e.innerText) };
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800))); return st;
}
const wait = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);

{ // 開頁、存一項設定
  const s = await open(), { p } = s; await p.waitForSelector('.tile');
  ok(!/t=/.test(p.url()) && s.log[0].link && s.log[0].url.includes('gid=' + G), '讀到連結後從網址拿掉，帶 X-Car-Link', p.url());
  ok(await p.$$eval('.tile', e => e.length) === 15 && await s.pill() === '都正常' && (await p.$$eval('.st b', e => e.map(x => x.innerText).join())) === '1,24,1', '首頁 15 張小卡、狀態三格、都正常');
  await s.sec('sign'); await p.click('#m-close .mo'); await p.selectOption('[aria-label="開始前多久停止報班"]', '3');
  ok(/1 項還沒儲存/.test(await s.bar()) && await s.pill() === '還沒儲存', '改了 → 顯示還沒儲存', await s.bar());
  p.once('dialog', d => { s.dlg = d.type(); d.dismiss(); }); await p.evaluate(() => { setTimeout(() => location.reload(), 0); }); await new Promise(r => setTimeout(r, 400));   // 不用 p.close：CI 的 Playwright 1.48 之後就不再轉接請求
  ok(s.dlg === 'beforeunload', '還沒存就離開 → 跳提醒', s.dlg);
  await p.click('#save'); ok(await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)), '按儲存 → 已儲存');
  const m = s.log.filter(x => x.b); ok(m.length === 1 && m[0].b.action === 'set_many' && m[0].b.gid === G && JSON.stringify(m[0].b.values) === '{"signup_close_hours":"3"}', '只送有改的那一項', m.map(x => x.b));
  // 衝突擋下
  await s.sec('seat'); await p.click('#m-chain .mo'); await p.fill('[aria-label="一段至少（小時）"]', '6'); await p.fill('[aria-label="一段最多（小時）"]', '2'); await p.click('#save');
  ok(/最少比最多還長/.test(await s.bar()) && await p.$('#m-chain.err') && s.log.filter(x => x.b).length === 1, '互相衝突 → 擋下、說明、不送', await s.bar());
  await p.click('#bar .btn >> text=還原'); await p.click('.dlg .btn.pri'); ok(await s.bar() === '', '還原 → 沒有未儲存');
  // 順序、套用現成設定
  await p.focus('[data-fk="f-priofirstg"]'); await p.keyboard.press('ArrowUp'); ok(await p.$$eval('.ord li:not(.off) .nm', e => e.map(x => x.innerText).join()) === '倍率高的先排,先報先排,同倍率連班優先', '鍵盤換順序', await p.$$eval('.ord .nm', e => e.map(x => x.innerText)));
  const g = await (await p.$('.ord li:nth-child(3) .g')).boundingBox(); await p.mouse.move(g.x + 10, g.y + 20); await p.mouse.down(); await p.mouse.move(g.x + 10, g.y - 40, { steps: 5 }); await p.mouse.move(g.x + 10, g.y - 95, { steps: 5 }); await p.mouse.up();
  ok(await p.$eval('.ord li .nm', e => e.innerText) === '同倍率連班優先', '拖曳換順序', await p.$$eval('.ord .nm', e => e.map(x => x.innerText)));
  await p.click('[data-fk=pre-strict]'); ok(await p.$eval('[data-fk=pre-strict]', e => e.getAttribute('aria-pressed')) === 'true', '套用嚴格');
  await p.click('#save'); await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText));
  // 試排 → 套用 → 復原
  const n0 = s.log.length; await p.click('#dry'); await p.waitForSelector('.dr'); ok(await p.$$eval('.dr .ch', e => e.length) === 2 && s.log.slice(n0).length === 1, '試排列出跟現在不同的位子，還沒套用'); await p.click('.dlg .btn.pri'); await p.waitForSelector('#toast button'); await p.click('#toast button'); ok(await wait(p, () => /復原好了/.test(document.getElementById('toast').innerText)), '試排套用後可以復原');
  // 紀錄
  await s.sec('log'); await p.waitForSelector('.lg'); ok(await p.$$eval('.lg', e => e.length) >= 3, '紀錄列出改動'); { const t = await p.$$eval('.lg .a', e => e.map(x => x.innerText).join('|')); ok(/開始前多久停止報班：1 小時 → 3 小時/.test(t) && !/改了 \d+ 項設定/.test(t) && /還有 \d+ 項/.test(t), '紀錄寫出欄位和前後值', t.slice(0, 300)); }
  // 跑者：換人、只有一位時說明跟著變
  await s.sec('runner'); ok((await p.$$eval('.crew b', e => e.map(x => x.innerText).join())) === '小海,阿月', '兩位固定跑者'); await p.click('[data-fk=crew1]'); await p.click('.dlg .seg >> text=柚子'); ok((await p.$$eval('.crew b', e => e.map(x => x.innerText).join())) === '小海,柚子', '換 P2 跑者');
  await p.click('#m-runners .mo'); await p.click('[data-fk=f-rules_runners_n0]'); ok((await p.$$('.crew button')).length === 1, '改成一位跑者 → 只剩 P1'); ok(!/兩位的時候/.test(await p.$eval('#app', e => e.innerText)), '一位跑者時收起「兩位的時候」'); await s.sec('call'); ok((await p.$$eval('.pc-s u', e => e.map(x => x.innerText).join())) === 'P1 跑者,P2,P3,P4,P5', '喊班預覽只剩一位跑者'); await s.sec('lock'); await p.click('#m-full .sw'); ok(/四個推手位/.test(await p.$eval('#m-full .say', e => e.innerText)), '推手位數跟著變', await p.$eval('#m-full', e => e.innerText));
  await p.click('#save'); await wait(p, () => /已儲存/.test(document.getElementById('pill').innerText)); const rv = s.log.filter(x => x.b && x.b.action === 'set_many').pop().b.values; ok(rv['rules.runners_n'] === '1' && rv['rules.runners'].join() === 'p1,p6' && rv.auto_lock_full === false, '跑者設定送出', rv);
  // 出勤：待確認 → 晚到
  await s.sec('attend'); await p.waitForSelector('.at-b'); await p.click('[aria-label="柚子：晚到"]'); await p.click('.dlg .btn.pri'); ok(await wait(p, () => !document.querySelector('[aria-label="柚子：晚到"]')) && s.log.some(x => x.b && x.b.action === 'attend_decide' && x.b.verdict === 'late' && x.b.minutes === 10 && x.b.rev === 1), '出勤：記成晚到馬上生效'); await p.click('[data-fk=att2]'); await p.waitForSelector('.at-s'); ok((await p.$$('.at-s')).length === 7, '出勤統計每人一列'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 自動鎖班、相框輪換、放大看、試算表、倍率門檻
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); await s.sec('lock');
  ok(await p.$eval('#m-auto .sw', e => e.getAttribute('aria-checked')) === 'true' && /開始前 6 小時/.test(await p.$eval('#m-auto', e => e.innerText)), '開始前 6 小時鎖 → 開關是開的、寫出 6 小時');
  await p.click('#m-auto .sw'); ok(/不自動鎖/.test(await p.$eval('#m-auto', e => e.innerText)), '關掉 → 不自動鎖'); await p.click('#save'); await wait(p, () => /已儲存/.test(document.getElementById('pill').innerText)); ok(s.log.filter(x => x.b).pop().b.values['rules.lock_before'] === 0, '關掉時開始前幾小時也停'); await p.click('#m-auto .sw'); await p.click('#m-auto .mo'); await p.click('#m-auto >> text=每天固定時間'); ok(!!await p.$('#m-auto input[type=time]') && !await p.$('[aria-label="開始前多久鎖（小時）"]'), '改成每天固定時間 → 換成選時間'); await p.click('#bar .btn >> text=還原'); await p.click('.dlg .btn.pri');
  await s.sec('look'); const img = () => p.$$eval('.pv .pc-ph .im', e => e.map(x => x.style.backgroundImage).join()); s.hook = null; await p.waitForSelector('.nxt'); await p.click('.nxt'); const a = await img(); await p.click('.nxt'); const b = await img(); ok(a && b && a !== b && await s.bar() === '', '看下一張 → 相框換圖，不算改設定', [a, b]);
  await p.click('#m-frleft .mo'); ok(await p.$eval('#m-frleft .seg [aria-pressed=true]', e => e.innerText) === '輪流換', '相框預設輪流換'); await p.click('#m-frleft >> text=選卡片'); ok(await p.$$eval('.multi [aria-pressed=true]', e => e.length) === 16, '預設全部參加'); await p.click('.multi button:nth-child(1)'); await p.click('.multi button:nth-child(2)'); await p.click('.dlg .btn.pri'); ok(/14 張參加（共 16 張）/.test(await p.$eval('#m-frleft', e => e.innerText)), '拿掉兩張', await p.$eval('#m-frleft', e => e.innerText));
  await p.click('[data-fk=lberry]').catch(() => {}); await p.click('[data-fk=looks]'); await p.click('[data-fk=lberry]'); ok(await p.$eval('#m-deco', e => e.querySelectorAll('.dz span').length) === 3 && !!await p.$('[data-fk=ldeco][aria-checked=false]'), '換風格不會拿掉角色和裝飾');
  await p.click('.pvb'); const z = await p.$eval('.zm', e => [e.firstChild.offsetWidth, e.clientWidth]); ok(z[0] > z[1] * 2, '手機看整張圖會放大', z); await p.click('.dlg .ft >> text=縮小'); ok(await p.$eval('.zm', e => e.firstChild.offsetWidth) < z[0], '可以縮小'); await p.click('.dlg .btn.pri');
  await s.sec('sheet'); ok(await p.$eval('.box .btn.pri', e => e.innerText + e.disabled) === '更換true', '已連接、沒改連結 → 「更換」停用'); await p.fill('[data-fk=sh]', 'https://docs.google.com/spreadsheets/d/' + 'x'.repeat(30) + '/edit'); await p.click('.box .btn.pri'); ok(await wait(p, () => /好了/.test(document.getElementById('toast').innerText)), '換成別的試算表');
  await s.sec('rate'); ok(!!await p.$('#m-gate') && /3.80/.test(await p.$eval('#m-gate', e => e.innerText)), '倍率頁有門檻'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 句子
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); await s.sec('text'); ok(await p.$$eval('.ti', e => e.length) === 3 && await p.$$eval('.mod', e => e.length) > 8, '文字頁一開始只列改過的和分類'); await p.click('[data-fk=cD]'); ok(await p.$$eval('.ti', e => e.length > 3 && e.every(x => /^t-D/.test(x.id))), '點分類才展開'); await p.click('[data-fk="c*"]'); await p.click('#t-A02 button');
  const T = '[data-fk="xA02body"]'; await p.fill(T, '座位 {座位} {亂寫}'); ok(await p.$$eval('#t-A02 .warnl', e => e.map(x => x.innerText).join()).then(x => /亂寫/.test(x) && /一定要留著 \{時段\}/.test(x)), '變數寫錯、少必要變數 → 當場說明');
  await p.click('#save'); ok(!s.log.some(x => x.b) && /不認得/.test(await s.bar()), '寫錯不能存');
  await p.fill(T, '排好了 <img src=x onerror=alert(1)> '); await p.click('.vars button:nth-child(2)'); ok(/20:00–24:00/.test(await p.$eval('#t-A02 .msg p', e => e.innerText)) && !await p.$('.msg img'), '插入變數、即時預覽、不當成 HTML');
  await p.click('#save'); await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)); const b = s.log.filter(x => x.b).map(x => x.b)[0]; ok(b.action === 'text' && b.key === 'A02' && /\{時段\}$/.test(b.text.body) && !Object.keys(b.text.labels).length, '存句子', b);
  await p.click('#t-A02 .lnk'); await p.click('#save'); await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)); ok(s.log.some(x => x.b && x.b.action === 'text_reset' && x.b.key === 'A02'), '恢復預設'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 圖片：風格、單張、上傳裁切、GIF 原檔分段
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); await s.sec('look'); await p.click('[data-fk=ltaro]'); await p.click('[data-fk=kroom]'); await p.click('[data-fk=looks]'); await p.click('[data-fk=lmilk]'); await p.click('#save'); await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText));
  const a = s.log.filter(x => x.b).map(x => x.b); ok(a.length === 2 && a[0].action === 'style' && a[0].kind === null && a[0].data.deco === 'duo' && a[0].data.accent === '#75539f' && a[1].kind === 'room' && a[1].replace && a[1].batch === a[0].batch && a[1].data.accent === '#9a4f2c', '全部與單張分開存', a.map(x => [x.action, x.kind]));
  await p.click('text=套用到全部'); ok(await p.$eval('[data-fk=k]', e => e.getAttribute('aria-pressed')) === 'true' && /1 項/.test(await s.bar()), '套用到全部'); ok(await p.waitForSelector('.pv .real').then(() => true, () => false) && s.shots.length > 0, '預覽自動換成機器人畫的圖', s.shots);
  const png = (() => { const w = 600, h = 900, raw = Buffer.alloc((w * 3 + 1) * h, 140), ch = (t, d) => { const x = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8 + x.length); o.writeUInt32BE(d.length, 0); x.copy(o, 4); o.writeUInt32BE(zlib.crc32 ? zlib.crc32(x) : 0, 4 + x.length); return o; }; for (let y = 0; y < h; y++) raw[y * (w * 3 + 1)] = 0; const i = Buffer.alloc(13); i.writeUInt32BE(w, 0); i.writeUInt32BE(h, 4); i[8] = 8; i[9] = 2; return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', i), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); })();
  await p.click('#m-pics .mo'); const pick = async (sel, f) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), p.click(sel)]); await c.setFiles(f); };
  await pick('#m-pics .up:nth-of-type(3) .btn', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('<svg/>') }); ok(await wait(p, () => /要 JPG/.test(document.getElementById('toast').innerText)), '內容不是圖 → 擋');
  await pick('#m-pics .up:nth-of-type(3) .btn', { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(8000001) }); ok(await wait(p, () => /太大/.test(document.getElementById('toast').innerText)), '超過 8 MB → 擋');
  await pick('#m-pics .up:nth-of-type(3) .btn', { name: 'a.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('.crop'); { await p.evaluate(() => { const o = CanvasRenderingContext2D.prototype.drawImage; window.dys = []; CanvasRenderingContext2D.prototype.drawImage = function (...a) { window.dys.push(a[2]); return o.apply(this, a); }; }); await p.focus('.crop'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); const y = await p.evaluate(() => window.dys); ok(y.length === 3 && y[1] > y[0] && y[2] > y[1] && /方向鍵/.test(await p.$eval('.crop', e => e.getAttribute('aria-label'))), '裁切可以用方向鍵移動', y); await p.keyboard.press('ArrowUp'); } const box = await p.$eval('.crop', e => e.width / e.height); ok(Math.abs(box - 1) < 0.02, '標誌用正方形裁切', box); await p.click('.dlg .btn.pri'); await wait(p, () => /傳好了/.test(document.getElementById('toast').innerText));
  const c1 = s.log.filter(x => x.b && x.b.action === 'chunk').map(x => x.b); ok(c1.length === 1 && c1[0].slot === 'logo' && /^iVBO/.test(c1[0].data) && await p.$('#m-pics .up:nth-of-type(3) img'), '上傳後預覽馬上看到', c1.length);
  await p.click('#m-anim .mo'); const gif = Buffer.concat([Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), Buffer.alloc(300000)]);
  await pick('#m-anim .up >> nth=0 >> .btn', { name: 'b.gif', mimeType: 'image/gif', buffer: gif }); await wait(p, () => /傳好了/.test(document.getElementById('toast').innerText) && !document.querySelector('.dlg')); for (let i = 0; i < 40 && s.log.filter(x => x.b && x.b.action === 'chunk' && x.b.slot === 'ask').length < 3; i++) await p.waitForTimeout(250);   // 上一張圖的「傳好了」可能還在畫面上，所以再等到三段真的都送出
  await p.waitForTimeout(300);
  const c2 = s.log.filter(x => x.b && x.b.action === 'chunk' && x.b.slot === 'ask').map(x => x.b); ok(c2.length === 3 && c2.every(x => x.data.length <= 180000) && Buffer.concat(c2.map(x => Buffer.from(x.data, 'base64'))).equals(gif), 'GIF 原檔分 3 段送，內容一樣', c2.length); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 失敗、過期、草稿
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); await s.sec('room'); await p.click('#m-roomani .sw'); s.hook = b => b ? 'abort' : null; await p.click('#save'); await wait(p, () => /沒存好/.test(document.getElementById('pill').innerText)); ok(/網路連不上/.test(await s.bar()) && /1 項還沒儲存/.test(await s.bar()), '斷線 → 改動留著、說明原因', await s.bar());
  s.hook = b => b && b.action === 'set_many' ? [400, { error: 'bad_action' }] : null; await p.click('#save'); ok(await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)) && s.log.some(x => x.b && x.b.action === 'set' && x.b.key === 'room_anim'), '機器人不支援一次存多項 → 改成一項一項');
  await p.click('#m-roomani .sw'); s.hook = b => b ? [401, { error: 'link_expired', message: 'x' }] : null; await p.click('#save'); await wait(p, () => /連結過期/.test(document.getElementById('bar').innerText)); ok(/先幫你留著/.test(await s.bar()) && /\/小幫手 設定/.test(await s.bar()), '存到一半連結過期 → 說怎麼拿新的', await s.bar());
  s.hook = null; await p.evaluate(h => { location.hash = h; }, '#t=' + tok(1000)); await p.waitForSelector('text=上次有改到一半'); await p.click('text=繼續改'); ok(/1 項還沒儲存/.test(await s.bar()), '用新連結打開 → 接著改', await s.bar()); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
for (const [n, o, re] of [['過期的連結', { path: '/helper.html#t=' + tok(-5) }, /過期了[\s\S]*\/小幫手 設定/], ['壞掉的連結', { path: '/helper.html#t=abc' }, /不能用/], ['沒帶連結也沒登入', { path: '/helper.html', hook: () => [401, { error: 'need_login' }] }, /你在哪裡用機器人[\s\S]*QQ[\s\S]*Discord/], ['機器人沒更新', { hook: () => [404, { error: 'bot_not_updated' }] }, /機器人還沒更新/], ['沒權限', { hook: () => [403, { error: 'no_access' }] }, /不是給這個伺服器/]]) {
  const s = await open(o); await s.p.waitForSelector('.gate h1, .hg h1'); const t = await s.p.$eval('#app', e => e.innerText); ok(re.test(t), n + ' → 看得懂的說明', t); await s.ctx.close();
}
{ // 成員只看得到自己的
  const s = await open({ who: 'member' }), { p } = s; await p.waitForSelector('.dot'); await p.waitForSelector('.st'); ok(!await p.$('.tile') && !await p.$('.side') && /我的顏色/.test(await p.$eval('#app', e => e.innerText)), '成員只有「我的」'); await s.sec('text'); ok(!await p.$('.tl'), '改網址也進不去別頁'); await p.click('.dot:nth-child(3)'); await p.click('#save'); await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)); const b = s.log.filter(x => x.b).map(x => x.b); ok(b.length === 1 && b[0].action === 'me' && !('uid' in b[0]), '只送自己的，沒有指定別人', b); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
for (const w of [280, 390, 820, 1280]) { // 每一區都不左右溢出、按得到
  const s = await open({ vp: { width: w, height: 900 }, path: '/helper.html?demo=1' }), { p } = s; await p.waitForSelector('.tile'); const bad = [], small = [];
  for (const x of ['', 'base', 'sign', 'seat', 'lock', 'call', 'room', 'rate', 'text', 'look', 'sheet', 'log', 'me', 'runner', 'attend', 'perm']) {
    await s.sec(x); for (const m of await p.$$('.mo[aria-expanded=false]')) { const k = await m.getAttribute('data-fk'); await p.click(`[data-fk="${k}"]`); }
    if (x === 'text') { await p.click('[data-fk="c*"]'); await p.click('#t-A02 button'); } if (x === 'look') await p.click('[data-fk=looks]'); if (x === 'attend') await p.waitForSelector('.at-b'); const o = await p.evaluate(() => document.documentElement.scrollWidth); if (o > w) bad.push([x, o]);
    small.push(...await p.$$eval('button,select,input:not([type=color])', e => e.filter(b => b.offsetWidth && (b.offsetHeight < 38 || b.offsetWidth < 36) && b.type !== 'range').map(b => (b.getAttribute('aria-label') || b.innerText) + ' ' + b.offsetWidth + 'x' + b.offsetHeight)));
  }
  ok(!bad.length, `寬 ${w}：每一區全部展開都不溢出`, bad); ok(!small.length, `寬 ${w}：按鈕都夠大`, [...new Set(small)].slice(0, 8)); ok(!s.log.length && !s.errs.length, `寬 ${w}：示範模式沒有連網、沒有錯誤`, [s.log.length, s.errs]); await s.ctx.close();
}
/* ---- QQ 群：連結沒有 k，群代號前面要補 qqg_ ---- */
const QG = 'A1B2_test-group', qtok = e => Buffer.from(JSON.stringify({ v: 1, g: QG, m: 'M1', c: 1, e: Math.floor(Date.now() / 1000) + e, n: '小海' })).toString('base64url') + '.' + 'A'.repeat(43), text = (p, q = 'body') => p.$eval(q, e => e.innerText);
{ // 第一次打開就問；打字或點選都行；套用才存；版本切換
  const s = await open({ who: 'qq', path: '/helper.html#t=' + qtok(1800) }), { p } = s; await p.waitForSelector('.ak-q');
  ok(s.log[0].url.includes('gid=qqg_' + QG + '&') && s.log[0].link && !/t=/.test(p.url()), 'QQ：gid 是自己的群、帶同一條連結', s.log[0].url);
  ok(/群叫什么名字/.test(await text(p)) && (await p.$$('.ak-d i')).length === 5 && /班表布置/.test(await text(p, '.ak-top h1')), 'QQ：沒有群名 → 第一題先問，五段進度', await text(p));
  ok((await p.$$eval('.ak-pv .ef div', e => e.map(x => x.innerText).join())) === '选推角,选推角', '空白預覽有兩個虛線相框');
  await p.fill('.ak-in input', '陽臺'); ok(await text(p, '.pc h1') === '陽臺班表' && await text(p, '.ak-top h1') === '陽臺', '群名邊打邊反映，照原樣不轉簡體', await text(p, '.pc h1')); await p.click('#askgo');
  await p.click('[data-fk=akall]'); ok((await p.$$('.ak-f')).length === 26, '看得到全部 26 位'); await p.fill('.ak-in input', '瑞希'); ok((await p.$$('.ak-f')).length === 1, '打名字就會找'); await p.fill('.ak-in input', '');
  await p.click('[data-fk=akf17]'); await p.click('#askgo'); ok(/收到，奏/.test(await text(p, '.ak-q')), '選一位推角'); ok(!await p.$('[data-fk=akflower]') && await p.$eval('[data-fk=akpig]', e => e.getAttribute('aria-pressed')) === 'true', 'QQ 沒有花，預設勾選小豬'); await p.fill('.ak-in input', '花'); await p.click('#askgo'); ok(/没有花/.test(await text(p)), '打「花」→ 說這裡沒有'); await p.fill('.ak-in input', '小豬和星星'); await p.click('#askgo');
  ok(/另一格想放别人/.test(await text(p)), '只選一位 → 問另一格放誰'); await p.click('[data-fk=akfr1]'); await p.click('[data-fk=akp20]'); ok(/瑞希/.test(await text(p, '.ak-fr')), '相框右邊換成別人');
  await p.reload(); await p.waitForSelector('.ak-q'); ok(/喜欢什么颜色/.test(await text(p)), '中途離開 → 下次接著問', await text(p, '.ak-m'));
  await p.click('#askgo'); ok(await wait(p, () => !!document.querySelector('.ak-pv .real')) && !s.log.some(x => x.b), '成品換成機器人畫的圖，還沒存任何東西', s.log.filter(x => x.b));
  await p.fill('.ak-in input', '猪少一点'); await p.click('#askgo'); await p.click('#askok'); await p.waitForSelector('#askon'); const w = s.log.filter(x => x.b).map(x => x.b), d = (w[1] || {}).data || {};
  ok(w.length === 2 && w[0].action === 'set' && w[0].key === 'qq_bot_title' && w[0].value === '陽臺' && w[1].action === 'look_apply' && w.every(x => x.gid === 'qqg_' + QG), '套用 → 存群名與外觀', w.map(x => x.action));
  ok(d.deco === 'custom' && d.deco_set.slice().sort().join() === 'pig,star' && d.pig_amt === 2 && d.deco_amt === 2 && d.chara.join() === '17' && d.frames.left.chara === 17 && d.frames.right.chara === 20, '存的是選出來的樣子', d);
  await p.click('[data-fk=o-deco]'); await p.click('text=挑小猪'); await p.click('[data-fk=pgtaxi-pig]'); await p.click('.dlg .btn.pri'); ok(/只用挑的 1 种/.test(await text(p, '#m-deco')) && /1 项还没保存/.test(await s.bar()), '挑小豬', await text(p, '#m-deco')); await p.click('#bar .btn >> text=还原'); await p.click('.dlg .btn.pri');
  await s.sec(''); await p.waitForSelector('.tile'); const secs = await p.$$eval('.tile', e => e.map(x => x.dataset.sec).join()); ok(!/room|attend/.test(secs) && /look/.test(secs) && /text/.test(secs) && /seat/.test(secs), 'QQ 首頁沒有房號頻道、出勤；有圖片、文字、排班', secs);
  await p.click('[data-fk=verclassic]'); await p.click('#save'); await wait(p, () => /^(已保存|都正常)$/.test(document.getElementById('pill').innerText)); const v = s.log.filter(x => x.b).pop().b; ok(v.action === 'set_many' && JSON.stringify(v.values) === '{"qq_bot_style":"classic"}', '頁上可以選原版／新版', v);
  const all = []; for (const x of ['', 'base', 'sign', 'seat', 'lock', 'call', 'rate', 'text', 'look', 'sheet', 'log', 'me', 'runner', 'perm']) { await s.sec(x); for (const m of await p.$$('.main .mo[aria-expanded=false]')) { const k = await m.getAttribute('data-fk'); await p.click(`[data-fk="${k}"]`); } all.push(await p.evaluate(() => document.body.innerText + [].map.call(document.querySelectorAll('[aria-label]'), e => e.getAttribute('aria-label')).join())); }
  const bad = all.join('\n').replace(/已绑定的 Discord 也会一起换/g, '').match(/.{0,8}(Discord|伺服器|频道|身分组|身份组|h20|x20|qqg_|设定|聯|標|時|個|這|頭|頁).{0,8}/g); ok(!bad, 'QQ 每一頁都沒有 Discord 用語（切版本會連動的那一句除外）、代號與正體字', bad); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // AI 不能用、跳過、重新問、惡意群名
  let n = 0; const s = await open({ who: 'qq', path: '/helper.html#t=' + qtok(1800) }), { p } = s; await p.waitForSelector('.ak-q');
  await p.fill('.ak-in input', '<img src=x onerror=window.bad=1>'); await p.click('#askgo'); ok(!await p.evaluate(() => window.bad) && !await p.$('.ak img[src=x]'), '群名不會變成標籤');
  await s.ctx.route('https://games.project-sekai-center.com/nekoai', r => { n++; return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link' }, body: n === 1 ? 'event: look\ndata: {"set":{"chara":[21,12],"color":"壞的"}}\n\nevent: done\ndata: {}\n\n' : 'event: error\ndata: {"error":"cap_month"}\n\n' }); });
  await p.fill('.ak-in input', '綠色雙馬尾那位跟藍白頭髮的帥哥'); await p.click('#askgo'); await p.waitForSelector('[data-fk=akpig]'); ok(/左边初音未来、右边冬弥/.test(await text(p, '.ak-m')), '關鍵字認不出來 → 問 Claude，拿回代號', await text(p, '.ak-m'));
  await p.fill('.ak-in input', '隨便你覺得好看的就可以了謝謝你'); await p.click('#askgo'); await wait(p, () => /直接点下面/.test(document.body.innerText)); ok(/直接点下面/.test(await text(p)), 'Claude 額度用完 → 請他點選', await text(p, '.ak-m'));
  await p.click('[data-fk=akstar]'); await p.click('#askgo'); await p.click('#askgo'); ok(!!await p.waitForSelector('#askok'), '不用 Claude 也能走到最後');
  await p.click('[data-fk=akskip]'); await p.waitForSelector('#askon'); ok(!s.log.some(x => x.b), '跳過 → 沒有存任何東西'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // QQ 示範：只列 QQ 真的有的設定；沒選推角不能直接過；我的預覽沒有雕花；名字一律 Aoi
  const s = await open({ path: '/helper.html?demo=qq' }), { p } = s; await p.waitForSelector('.ak-q'); await p.click('#askgo'); await p.waitForSelector('[data-fk=akall]');
  await p.click('#askgo'); ok(await p.$('[data-fk=akall]') && /先点一位/.test(await text(p)), '沒點角色就按選好了 → 請他先點，不會記成不放角色', await text(p, '.ak-m'));
  await p.click('[data-fk=aknone]').catch(() => {}); ok(await p.waitForSelector('[data-fk=akpig]', { timeout: 3000 }).then(() => true, () => false), '明確選不放角色 → 往下走'); await p.click('[data-fk=akskip]'); const all = [];
  for (const x of ['', 'sign', 'seat', 'lock', 'call', 'rate', 'look', 'log', 'me']) { await s.sec(x); for (const m of await p.$$('.main .mo[aria-expanded=false]')) await p.click(`[data-fk="${await m.getAttribute('data-fk')}"]`); all.push(await text(p)); }
  const t = all.join('\n'); ok(!/跨日|太久没更新|一期活动最多|小海|阿月|星野|米糕|小满|柚子|白川/.test(t) && /Aoi/.test(t), 'QQ 示範沒有 QQ 群沒有的設定，名字一律 Aoi', t.match(/.{0,8}(跨日|太久没更新|一期活动最多|小海|阿月|星野|米糕|小满|柚子|白川).{0,8}/g));
  ok(await p.$('.mec .crewc.flat') && !await p.$('.mec .rim') && /跑者的颜色/.test(await text(p)), '我的：新樣式的格子、跑者顏色的說明', await text(p, '#app')); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 成員、過期
  let s = await open({ who: 'qq', path: '/helper.html#t=' + qtok(-5) }); await s.p.waitForSelector('.gate h1'); let t = await text(s.p, '#app'); ok(/过期/.test(t) && /\/布置/.test(t) && !/Discord/.test(t), 'QQ 過期的連結 → 說在群裡怎麼拿新的', t); await s.ctx.close();
  s = await open({ who: 'member', path: '/helper.html#t=' + qtok(1800) }); await s.p.waitForSelector('.dot'); ok(!await s.p.$('.ak') && !await s.p.$('.tile') && !await s.p.$('.ver') && !/上班前/.test(await text(s.p)), 'QQ 一般成員只有自己的顏色和頭像', await text(s.p, '#app')); await s.ctx.close();
}
{ // Discord：沒有版本選項；設定過的不會自己跳問答；圖片頁可以重新問
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); ok(!await p.$('.ver') && !await p.$('.ak') && /伺服器/.test(await text(p, 'h1')), 'Discord 首頁跟原本一樣'); await s.sec('look'); await p.click('#askon'); await p.waitForSelector('.ak-q'); ok((await p.$$('.ak-d i')).length === 4 && /你們的推角是誰/.test(await text(p)), 'Discord 重新問 → 四題、正體字'); await p.click('[data-fk=akskip]'); ok(!s.log.some(x => x.b), '跳過不會改到'); await s.ctx.close();
}
for (const w of [280, 390, 820, 1280]) { // 問答與 QQ 首頁
  const s = await open({ vp: { width: w, height: 844 }, path: '/helper.html?demo=qq' }), { p } = s, bad = [], small = []; await p.waitForSelector('.ak-q');
  const chk = async n => { const o = await p.evaluate(() => [document.documentElement.scrollWidth, [].filter.call(document.querySelectorAll('.ak-f .n,.ak-c,.ak-fr b'), e => e.scrollWidth > e.clientWidth + 1).map(e => e.innerText)]); if (o[0] > w || o[1].length) bad.push([n, o]); small.push(...await p.$$eval('button', e => e.filter(b => b.offsetWidth && (b.offsetHeight < 38 || b.offsetWidth < 36)).map(b => b.innerText + ' ' + b.offsetWidth + 'x' + b.offsetHeight))); };
  await chk('title'); await p.fill('.ak-in input', '小豬窩'); await p.click('#askgo'); await p.click('[data-fk=akall]'); await chk('chara'); await p.fill('.ak-in input', '初音跟KAITO'); await p.click('#askgo'); await p.click('[data-fk=akcake]'); await chk('deco'); await p.click('#askgo'); await chk('color'); await p.click('#askgo'); await p.click('[data-fk=akre]'); await chk('done'); await p.click('#askok'); await p.waitForSelector('#askon'); await s.sec(''); await p.waitForSelector('.ver'); await chk('home');
  ok(!bad.length, `QQ 寬 ${w}：問答每一題都不溢出、角色名不擠`, bad); ok(!small.length, `QQ 寬 ${w}：按鈕都夠大`, [...new Set(small)].slice(0, 8)); ok(!s.log.length && !s.errs.length, `QQ 寬 ${w}：示範不連網、沒有錯誤`, s.errs); await s.ctx.close();
}
{ // sch.html 的設定列表有版本選項
  const s = await open({ path: '/sch.html?demo=1' }), { p } = s; await p.waitForTimeout(800); await p.click('#tAdmin'); await p.click('button:visible >> text=車隊設定'); ok(await p.waitForSelector('[data-set=qq_bot_style]', { state: 'attached', timeout: 8000 }).then(() => true, () => false), 'sch.html：設定列表有機器人版本'); const o = await p.$eval('[data-set=qq_bot_style]', e => [].map.call(e.options, x => x.value).join()).catch(() => ''); ok(o === 'classic,neko' && !(await p.$('[data-set=qq_bot_title]')) && await p.$eval('#stNeko', e => e.hidden), 'sch.html：原版只多出版本那一欄', o); await p.selectOption('[data-set=qq_bot_style]', 'neko', { force: true }); ok(await wait(p, () => !document.getElementById('stNeko').hidden && !!document.querySelector('[data-set=qq_bot_title]')), 'sch.html：選新版才出現群名與設定圖片的按鈕'); await p.evaluate(() => document.getElementById('stNekoB').click()); await p.waitForURL(/helper\.html\?demo=qq/, { timeout: 5000 }).catch(() => {}); ok(/helper\.html\?demo=qq/.test(p.url()), 'sch.html：按鈕開到設定頁', p.url()); await s.ctx.close();
}
await br.close(); console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
