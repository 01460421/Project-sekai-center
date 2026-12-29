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
  p.once('dialog', d => { s.dlg = d.type(); d.dismiss(); }); await p.close({ runBeforeUnload: true }).catch(() => {}); await new Promise(r => setTimeout(r, 400));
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
  await p.click('#m-runners .mo'); await p.click('#m-runners .seg >> text=一位'); ok((await p.$$('.crew button')).length === 1, '改成一位跑者 → 只剩 P1'); ok(!/兩位的時候/.test(await p.$eval('#app', e => e.innerText)), '一位跑者時收起「兩位的時候」'); await s.sec('call'); ok((await p.$$eval('.pc-s u', e => e.map(x => x.innerText).join())) === 'P1 跑者,P2,P3,P4,P5', '喊班預覽只剩一位跑者'); await s.sec('lock'); await p.click('#m-full .sw'); ok(/四個推手位/.test(await p.$eval('#m-full .say', e => e.innerText)), '推手位數跟著變', await p.$eval('#m-full', e => e.innerText));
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
  await pick('#m-anim .up >> nth=0 >> .btn', { name: 'b.gif', mimeType: 'image/gif', buffer: gif }); await wait(p, () => /傳好了/.test(document.getElementById('toast').innerText) && !document.querySelector('.dlg')); await p.waitForTimeout(500);
  const c2 = s.log.filter(x => x.b && x.b.action === 'chunk' && x.b.slot === 'ask').map(x => x.b); ok(c2.length === 3 && c2.every(x => x.data.length <= 180000) && Buffer.concat(c2.map(x => Buffer.from(x.data, 'base64'))).equals(gif), 'GIF 原檔分 3 段送，內容一樣', c2.length); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
{ // 失敗、過期、草稿
  const s = await open(), { p } = s; await p.waitForSelector('.tile'); await s.sec('room'); await p.click('#m-roomani .sw'); s.hook = b => b ? 'abort' : null; await p.click('#save'); await wait(p, () => /沒存好/.test(document.getElementById('pill').innerText)); ok(/網路連不上/.test(await s.bar()) && /1 項還沒儲存/.test(await s.bar()), '斷線 → 改動留著、說明原因', await s.bar());
  s.hook = b => b && b.action === 'set_many' ? [400, { error: 'bad_action' }] : null; await p.click('#save'); ok(await wait(p, () => /^(已儲存|都正常)$/.test(document.getElementById('pill').innerText)) && s.log.some(x => x.b && x.b.action === 'set' && x.b.key === 'room_anim'), '機器人不支援一次存多項 → 改成一項一項');
  await p.click('#m-roomani .sw'); s.hook = b => b ? [401, { error: 'link_expired', message: 'x' }] : null; await p.click('#save'); await wait(p, () => /連結過期/.test(document.getElementById('bar').innerText)); ok(/先幫你留著/.test(await s.bar()) && /\/小幫手 設定/.test(await s.bar()), '存到一半連結過期 → 說怎麼拿新的', await s.bar());
  s.hook = null; await p.evaluate(h => { location.hash = h; }, '#t=' + tok(1000)); await p.waitForSelector('text=上次有改到一半'); await p.click('text=繼續改'); ok(/1 項還沒儲存/.test(await s.bar()), '用新連結打開 → 接著改', await s.bar()); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close();
}
for (const [n, o, re] of [['過期的連結', { path: '/helper.html#t=' + tok(-5) }, /過期了[\s\S]*\/小幫手 設定/], ['壞掉的連結', { path: '/helper.html#t=abc' }, /不能用/], ['沒帶連結也沒登入', { path: '/helper.html', hook: () => [401, { error: 'need_login' }] }, /要從 Discord 打開/], ['機器人沒更新', { hook: () => [404, { error: 'bot_not_updated' }] }, /機器人還沒更新/], ['沒權限', { hook: () => [403, { error: 'no_access' }] }, /不是給這個伺服器/]]) {
  const s = await open(o); await s.p.waitForSelector('.gate h1'); const t = await s.p.$eval('#app', e => e.innerText); ok(re.test(t), n + ' → 看得懂的說明', t); await s.ctx.close();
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
await br.close(); console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
