// 豬圈版設定頁的操作流程：真的瀏覽器＋示範資料或假的機器人，不連正式站。跑法同 tests/helper-page.mjs（先開 python3 -m http.server 8765；BASE、CHROME 可改）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765', G = '123456789012345678';
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), tok = e => Buffer.from(JSON.stringify({ v: 1, k: 'dc', g: G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: 'Aoi' })).toString('base64url') + '.' + 'A'.repeat(43);
const PIX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
/* path：示範網址；沒給就用假的機器人（bot 是 HelperDemo 的函式，edit 可以改回應） */
async function open(o = {}) {
  const ctx = o.ctx || await br.newContext({ viewport: { width: o.w || 390, height: 844 }, hasTouch: true }), p = await ctx.newPage(), s = { p, ctx, errs: [], net: [], log: [] }; p.on('pageerror', e => s.errs.push(e.message));
  if (!o.ctx) await ctx.route(u => !u.href.startsWith(BASE), async r => {
    const q = r.request(), U = new URL(q.url()); if (U.hostname !== 'games.project-sekai-center.com') { if (!/^(fonts\.|storage\.|data:|blob:)/.test(U.hostname) && U.protocol !== 'data:') s.net.push(q.url()); return r.abort(); }
    s.net.push(q.url()); const H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const b = q.method() === 'POST' ? q.postDataJSON() : null; if (b) s.log.push(b);
    if (U.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    if (b && b.action === 'preview') return r.fulfill({ status: 200, headers: H, body: JSON.stringify({ ok: true, preview: PIX }) });
    try { const d = await o.bot(b); return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(o.edit ? o.edit(d, b) : d) }); } catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify({ error: e.msg }) }); }
  });
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800))); await p.waitForSelector(o.sel || '.top,.ak-q,.gate h1'); s.sec = async x => { await p.evaluate(h => { location.hash = '#/' + h; }, x); await p.waitForTimeout(90); }; return s;
}
const SECS = [''].concat(globalThis.HelperMods.SECS.map(x => x[0]));   // 每一頁都看，新增的頁面會自動算進來
/* 畫面上看得到、念得到的字；標了 data-raw 的機器人名字不算 */
const words = p => p.evaluate(() => { const c = document.body.cloneNode(true), a = []; c.querySelectorAll('script,style,.own b').forEach(e => e.remove()); c.querySelectorAll('*').forEach(e => ['aria-label', 'placeholder', 'title', 'alt'].forEach(k => { if (e.getAttribute(k)) a.push(e.getAttribute(k)); })); document.querySelectorAll('input,textarea').forEach(e => a.push(e.value)); return document.title + '\n' + c.textContent + '\n' + a.join('\n'); });
const BADW = /.{0,8}(喵|貓|猫|小幫手|小海|阿月|星野|米糕|小滿|柚子|白川|CDN|[\u{1F300}-\u{1FAFF}]|[设报时频图机换权页]).{0,8}/u;

for (const w of [360, 820, 1280]) { // 示範（管理員）：每一頁的字、寬度、按鈕大小、不連網
  const s = await open({ path: '/helper.html?demo=pig', w }), { p } = s; ok(await p.evaluate(() => document.body.classList.contains('pig')) && await p.$('.ak-q'), w + '：先問幾題'); if (w === 360) ok(SECS.length > 14, '每一頁都有看到', SECS); const dirty = [], wide = [], small = [];
  await p.click('[data-fk=akskip]');
  for (const x of SECS) { await s.sec(x); const t = (await words(p)).match(BADW); if (t) dirty.push(x + '：' + t[0]); const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, low: [...document.querySelectorAll('.own button,.now,.ths .th,.seg button')].filter(e => e.offsetHeight && e.offsetHeight < 44).map(e => e.innerText + e.offsetHeight) })); if (o.over > 0) wide.push(x + o.over); small.push(...o.low); }
  await s.sec('sign'); await p.evaluate(() => document.querySelectorAll('.mo').forEach(e => e.click())); await s.sec('text'); await p.evaluate(() => [...document.querySelectorAll('.main button')].filter(e => /句/.test(e.innerText)).forEach(e => e.click())); { const t = (await words(p)).match(BADW); if (t) dirty.push('展開：' + t[0]); }
  if (w === 1280) { await p.evaluate(() => window.HelperAI.ask('明天還缺誰')); await p.waitForTimeout(900); const t = await words(p); if (BADW.test(t) || !/都到齊了噗/.test(t)) dirty.push('聊天：' + (t.match(BADW) || [''])[0]); }
  ok(!dirty.length, w + '：沒有原本的說法、簡體、別的名字', dirty); ok(!wide.length, w + '：沒有橫向捲軸', wide); ok(!small.length, w + '：新按鈕至少 44 高', small); ok(!s.net.length && !s.errs.length, w + '：不連網、沒有錯誤', [s.net, s.errs]); await s.ctx.close();
}
{ // 示範：問答 → 套用 → 圖片頁；換一隻
  const s = await open({ path: '/helper.html?demo=pig' }), { p } = s;
  ok(!(await p.$eval('.ak-pv .pc', e => /徵貓|小海/.test(e.textContent))) && await p.$$eval('.ak-pv .pp-d img', e => e.length) >= 4 && !await p.$('.ak-pv .pp-f') && !await p.$('.ak-pv .pp-fr'), '空白版：有小豬，沒有角色和相框');
  await p.click('[data-fk=akf21]'); await p.click('[data-fk=akf24], [data-fk=akall]'); if (!await p.$('[data-fk=akf24][aria-pressed=true]')) await p.click('[data-fk=akf24]'); await p.click('#askgo');
  const deco = await p.$$eval('.ak-c', e => e.map(x => x.innerText).join()); ok(/^小豬/.test(deco) && !/貓|花/.test(deco), '裝飾先列小豬', deco); await p.click('#askgo'); await p.click('#askgo');
  ok(await p.$$eval('.ak-pv .pp-f', e => e.length) === 2 && await p.$$eval('.ak-pv .pp-ph', e => e.length) === 2, '成品：兩位角色、兩個相框'); await p.click('#askok'); await p.waitForSelector('.tile, .ths');
  await s.sec('look'); ok(await p.$('.pv .pp-f') || await p.$('.pvw .pp-f'), '套用後圖片頁是同一份'); await p.click('[data-fk=seerank]'); ok(/241,421,005/.test(await p.$eval('.dlg', e => e.innerText)) && /活動排名/.test(await p.$eval('.dlg', e => e.textContent)), '排名圖可以看'); await p.keyboard.press('Escape'); await p.evaluate(() => { const b = document.querySelector('.dlg [aria-label=關閉]'); if (b) b.click(); });
  await s.sec('base'); ok(await p.$eval('[data-fk=ownold]', e => e.disabled && /還沒進來/.test(e.innerText)) && /邀請/.test(await p.$eval('#owner', e => e.innerText)) && !await p.$('#owner a'), '沒進伺服器的不能選，附說明、沒有連結'); ok(await p.$eval('[data-fk=ownpig]', e => e.getAttribute('aria-pressed') === 'true'), '標出現在是誰');
  await p.click('[data-fk=owncat]'); ok(/改由「小幫手」負責嗎[\s\S]*班表和成員都一樣，只換誰回話/.test(await p.$eval('.dlg', e => e.innerText)), '換之前說清楚', await p.$eval('.dlg', e => e.innerText)); await p.click('.dlg .btn.pri'); await p.waitForFunction(() => !document.body.classList.contains('pig'));
  ok(await p.$('[data-fk=owncat][aria-pressed=true]') && await p.title() === '基本｜小幫手設定', '換成小幫手，畫面跟著換', await p.title()); ok((await p.$$('.nka')).length <= 1, '聊天框只有一個');
  await p.click('[data-fk=ownpig]'); await p.click('.dlg .btn.pri'); await p.waitForFunction(() => document.body.classList.contains('pig')); ok(await p.title() === '基本｜豬圈設定', '再換回來', await p.title()); ok(!s.errs.length, '沒有錯誤', s.errs); await s.ctx.close();
}
{ // 示範（成員）
  const s = await open({ path: '/helper.html?demo=pig&member=1' }), t = await words(s.p); ok(!BADW.test(t) && /現在由「豬圈」回話/.test(t) && !await s.p.$('.own') && !await s.p.$('.tile'), '成員：看得到是誰負責，不能換', (t.match(BADW) || [t.slice(0, 200)])[0]); ok(!s.net.length && !s.errs.length, '成員：不連網', s.net); await s.ctx.close();
}
{ // 真的連結：送出的內容、預覽圖種、過期時的指令
  const bot = globalThis.HelperDemo('pig'), s = await open({ bot }), { p } = s; await p.click('[data-fk=akskip]'); await s.sec('look'); await p.waitForTimeout(900); await p.click('[data-fk=kroom], .seg button:has-text("房號")'); await p.waitForTimeout(1200);
  const pv = s.log.filter(b => b.action === 'preview').map(b => b.kind); ok(pv.length && !pv.includes('anim_ask') && pv.includes('room'), '房號圖送 room', pv);
  await s.sec('base'); await p.click('[data-fk=owncat]'); await p.click('.dlg .btn.pri'); await p.waitForFunction(() => !document.body.classList.contains('pig')); const o = s.log.filter(b => b.action === 'owner'); ok(o.length === 1 && o[0].value === 'cat' && o[0].gid === G, '換一隻送的內容', o); await p.click('[data-fk=ownpig]'); await p.click('.dlg .btn.pri'); await p.waitForFunction(() => document.body.classList.contains('pig'));
  const e = await open({ ctx: s.ctx, path: '/helper.html#t=' + tok(-5), sel: '.gate h1' }); ok(/豬圈 設定/.test(await e.p.$eval('.gate', x => x.innerText)), '過期的連結說 /豬圈 設定', await e.p.$eval('.gate', x => x.innerText)); await s.ctx.close();
}
{ // 有改動還沒存就不能換；機器人回絕時說原因、留在原地
  const bot = globalThis.HelperDemo('pig'), s = await open({ bot: async b => { if (b && b.action === 'owner') throw { status: 409, msg: '小幫手不在這個伺服器，先把牠邀進來' }; return bot(b); } }), { p } = s; await p.click('[data-fk=akskip]'); await s.sec('sign'); await p.click('#m-close .mo'); await p.selectOption('[aria-label="開始前多久停止報班"]', '3'); await s.sec('base'); await p.click('[data-fk=owncat]'); ok(!await p.$('.dlg') && !s.log.some(b => b.action === 'owner'), '沒存就先擋');
  await p.click('#save'); await p.waitForFunction(() => document.getElementById('bar').hidden); await p.click('[data-fk=owncat]'); await p.click('.dlg .btn.pri'); await p.waitForTimeout(500); ok(/小幫手不在這個伺服器，先把牠邀進來/.test(await p.$eval('#toast', e => e.innerText)) && await p.$('body.pig'), '回絕時說原因', await p.$eval('#toast', e => e.innerText)); await s.ctx.close();
}
{ // 設定頁的樣子跟小幫手同一套：底色、卡片、小卡圖示、按鈕、聊天鈕量出來都一樣
  const look = async path => { const s = await open({ path }), { p } = s; if (await p.$('[data-fk=akskip]')) await p.click('[data-fk=akskip]'); await s.sec(''); const a = await p.evaluate(() => ['body', '.st', '.tile', '.tile .pic', '.tile b', '.tile small', '.top h1', '.nka-fab button'].map(q => { const c = getComputedStyle(document.querySelector(q)); return [q, c.backgroundColor, c.backgroundImage, c.boxShadow, c.borderRadius, c.color, c.fontSize, c.padding].join(); })); await s.sec('sign'); a.push(...await p.evaluate(() => ['.bx', '.mo b', '.lnk'].map(q => { const c = getComputedStyle(document.querySelector(q)); return [q, c.backgroundColor, c.boxShadow, c.borderRadius, c.color, c.fontSize, c.padding].join(); }))); await s.ctx.close(); return a; };
  const [a, b] = [await look('/helper.html?demo=1'), await look('/helper.html?demo=pig')]; ok(JSON.stringify(a) === JSON.stringify(b), '版面配色跟小幫手同一套', b.filter((x, i) => x !== a[i]));
}
{ // 還沒佈置過、只改單張圖：連底一起存（不然會變成沒有小豬的空白版），存完不再催；機器人沒給 pigs 也能挑小豬
  const bot = globalThis.HelperDemo('pig'), edit = d => { if (d.style && d.style.base) { d = JSON.parse(JSON.stringify(d)); delete d.style.base.pigs; delete d.style.base.color; } return d; };
  const s = await open({ bot, edit }), { p } = s; await p.click('[data-fk=akskip]'); await s.sec('look'); ok(await p.evaluate(() => document.getElementById('bar').hidden), '只是打開不算有改動'); await p.click('[data-fk=kroom]'); await p.click('[data-fk=o-color]'); await p.fill('[data-fk=et]', '缺豬'); await p.click('#save'); await p.waitForFunction(() => document.getElementById('bar').hidden);
  const w = s.log.filter(b => b.action === 'style'); ok(w.length === 2 && !w[0].kind && w[0].data.deco === 'custom' && w[0].data.deco_set.join() === 'pig' && w[1].kind === 'room' && w[1].data.empty_text === '缺豬', '第一次存連底一起', w); await s.sec(''); ok(!await p.$('#askon'), '存完首頁不再說圖片是空白的');
  s.log.length = 0; await s.sec('look'); await p.click('[data-fk=k]'); await p.click('[data-fk=o-deco]'); await p.click('text=挑小豬'); await p.click('[data-fk=pgsnow-pig]'); await p.click('.dlg .btn.pri'); await p.click('#save'); await p.waitForFunction(() => document.getElementById('bar').hidden); const g = s.log.filter(b => b.action === 'style'); ok(g.length === 1 && g[0].data.pigs.join() === 'snow-pig', '挑小豬存得進去', g); await s.ctx.close();
}
{ // 改到一半被換成另一隻：圖片和句子不能帶過去，共用的設定留著
  const bot = globalThis.HelperDemo('pig'), s = await open({ bot }), { p } = s; await p.click('[data-fk=akskip]'); await s.sec('look'); await p.click('[data-fk=tberry]'); await p.waitForTimeout(650); await bot({ action: 'owner', value: 'cat' }); p.on('dialog', d => d.accept());
  const again = async () => { await p.goto('about:blank'); await p.goto(BASE + '/helper.html#t=' + tok(1800)); await p.waitForSelector('.top,.ak-q'); };
  await again(); ok(!await p.$('.pig') && !await p.$('.note'), '只改了圖片：換一隻後不提草稿'); await s.sec('sign'); await p.click('#m-close .mo'); await p.selectOption('[aria-label="開始前多久停止報班"]', '3'); await p.waitForTimeout(650); await bot({ action: 'owner', value: 'pig' });
  await again(); if (await p.$('[data-fk=akskip]')) await p.click('[data-fk=akskip]'); ok(await p.$('.pig') && await p.$('.note'), '共用的設定還是問要不要繼續改'); await p.click('.note .btn.pri'); ok(/1 項還沒儲存/.test(await p.$eval('#bar', e => e.innerText)), '只帶回那一項'); await s.ctx.close();
}
{ // 原本的：沒有 skin、bot 時跟以前一樣；只給 bot 時多一塊「由誰負責」
  const s = await open({ bot: globalThis.HelperDemo('admin') }), { p } = s; await s.sec('base'); ok(!await p.$('.pig') && !await p.$('.own') && !await p.$('.now'), '沒有 skin＝原本的，什麼都不多'); await s.ctx.close();
  const opt = [['old', '原有機器人', true, true], ['cat', '小幫手', true, true], ['pig', '豬圈', false, false]].map(x => ({ id: x[0], name: x[1], in_guild: x[2], online: x[3] }));
  const t = await open({ bot: globalThis.HelperDemo('admin'), edit: (d, b) => b ? d : Object.assign({}, d, { skin: 'cat', bot: { owner: 'cat', want: 'any', options: opt } }) }); await t.sec('base'); ok(!await t.p.$('.pig') && await t.p.$('[data-fk=ownpig]:disabled') && await t.p.$('[data-fk=owncat][aria-pressed=true]'), '小幫手的伺服器也看得到由誰負責'); ok(!t.errs.length, '沒有錯誤', t.errs); await t.ctx.close();
}
await br.close(); if (fail) { console.log(fail + ' 項沒過'); process.exit(1); } console.log('豬圈版設定頁流程：全部通過');
