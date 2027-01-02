// 設定頁的「成員」頁與班表上的指定跑者：每個動作的成功與失敗、權限（成員、排班身分、管理員；Discord 與 QQ 群）、接了對方的班表、舊版機器人、奇怪的名字、示範模式、三種寬度。
// 真的瀏覽器＋假的機器人（攔截 games.project-sekai-center.com，用示範資料回答），不連正式站。名字都是編的。
// 本機：python3 -m http.server 8765 之後 node tests/helper-roster-page.mjs [段落…]（不給就全部跑；段落：list edit del perm two old run self qq name wide demo fix）
// BASE 可改網址、CHROME 指定瀏覽器、SHOT＝截圖資料夾（結尾要有 /）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765', SHOT = process.env.SHOT || '', ONLY = process.argv.slice(2), on = k => !ONLY.length || ONLY.includes(k);
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 700))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), G = '123456789012345678';
const tok = (e, qq) => Buffer.from(JSON.stringify(Object.assign({ v: 1, g: qq ? '987654' : G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: 'Aoi' }, qq ? {} : { k: 'dc' }))).toString('base64url') + '.' + 'A'.repeat(43);
const z2 = n => (n < 10 ? '0' : '') + n, dAdd = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }, TD = dAdd(0), TM = dAdd(1), YD = dAdd(-1);
const wait = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + n + '.png', fullPage: true }); };
const over = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const low = (p, sel) => p.evaluate(s => Array.prototype.filter.call(document.querySelectorAll(s), e => e.offsetHeight && (e.offsetHeight < 44 || (e.tagName === 'BUTTON' && e.offsetWidth < 44))).map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName) + ' ' + e.offsetWidth + 'x' + e.offsetHeight), sel);
const TAP = '.main button, .main input, .main select, .dlg button, .dlg input, .dlg select';
/* who：示範資料的身分（admin／member／pig／qq）。hook(body, 網址) → undefined 照常由假機器人回答｜[狀態碼, 物件]；edit(回應, body, 網址) 可以改回應；path 有給就是示範網址（不該連出去） */
async function open(o = {}) {
  const ctx = await br.newContext({ viewport: { width: o.w || 390, height: 844 }, hasTouch: true, locale: 'zh-TW', serviceWorkers: 'block' }), p = await ctx.newPage(), bot = globalThis.HelperDemo(o.who || 'admin');
  const st = { p, ctx, errs: [], log: [], gets: [], net: [], hook: o.hook, edit: o.edit }; p.on('pageerror', e => st.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) st.errs.push(m.text()); });
  await ctx.route(u => !u.href.startsWith(BASE), async r => {
    const q = r.request(), Ux = new URL(q.url()); if (Ux.hostname !== 'games.project-sekai-center.com') { if (!/^(fonts\.|storage\.)/.test(Ux.hostname) && Ux.protocol !== 'data:' && Ux.protocol !== 'blob:') st.net.push(q.url()); return r.abort(); }
    st.net.push(q.url()); const H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    const path = Ux.pathname.replace(/^\/car\/api/, ''); let b = null; try { b = q.method() === 'POST' ? q.postDataJSON() : null; } catch (e) {}
    if (b) st.log.push(Object.assign({ _p: path }, b)); else st.gets.push(path + Ux.search);
    if (Ux.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    const f = st.hook && await st.hook(b, Ux, path); if (f) return r.fulfill({ status: f[0], headers: H, body: JSON.stringify(f[1]) });
    try {
      const part = Ux.searchParams.get('part'); let d = path !== '/neko' ? await bot({ path, body: b, q: Ux.search }) : part && part !== 'all' && !b ? await bot({ get: part, q: Object.fromEntries(Ux.searchParams) }) : await bot(b);
      if (st.edit) d = st.edit(d, b, Ux) || d; return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(d) });
    } catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify(Object.assign({ error: e.msg }, e.body)) }); }
  });
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800, o.who === 'qq'))); await p.waitForSelector(o.sel || '.tile, [data-fk=akskip]'); if (await p.$('[data-fk=akskip]')) { await p.click('[data-fk=akskip]'); await p.waitForSelector('.tile'); }
  if (!o.noboot) await p.waitForSelector(o.ready || '[data-sec=roster], .sf-tabs', { timeout: 6000 }).catch(() => {});
  st.sec = async x => { await p.evaluate(h => { location.hash = '#/' + h; }, x); await p.waitForTimeout(150); };
  st.posts = a => st.log.filter(b => (b.action === a && b._p === '/neko') || b._p === a).map(b => { const c = Object.assign({}, b); delete c.gid; delete c.car; delete c.batch; delete c._p; return c; });
  st.txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel);
  st.toast = re => wait(p, s => { const t = document.getElementById('toast'); return !t.hidden && new RegExp(s).test(t.innerText); }, re.source);
  st.opt = async t => { await p.locator('.dlg .sf-o', { hasText: t }).first().click(); await p.waitForTimeout(120); };   // 對話框裡的一個選項
  st.yes = async () => { await p.evaluate(() => { document.getElementById('toast').hidden = true; }); await p.locator('.dlg .ft .btn.pri, .dlg .ft .btn.bad').last().click(); await p.waitForTimeout(120); };   // 對話框的主要按鈕
  st.shift = async d => { await st.sec(d ? 'shift/' + d : 'shift'); await p.waitForSelector('.sf-d'); };
  return st;
}
const names = (p, h) => p.evaluate(x => Array.prototype.map.call(document.querySelectorAll('#sf-' + x + ' .sf-c'), c => { const n = c.querySelector('.n'); return n ? n.innerText : ''; }), h);
const S = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, q) => { o[q] = v[q]; return o; }, {}) : v);   // 比內容，不管鍵的順序

const hush = p => p.evaluate(() => { document.getElementById('toast').hidden = true; }), save = async p => { await hush(p); await p.click('#ro-save'); };   // 先收掉上一則提示，才不會把舊的當成新的
const line = (p, sel) => p.evaluate(x => { const e = document.querySelector(x); if (!e) return null; return Array.prototype.map.call(e.querySelectorAll('.ro-n .b, .ro-n em, .ro-v span, .ro-a'), c => c.innerText.replace(/\s+/g, ' ')).join(' | '); }, sel);
const rows = p => p.$$eval('#ro-list .ro-r .ro-n .b', L => L.map(e => e.innerText));
const setv = async (p, label, v) => { await p.fill('.dlg [aria-label="' + label + '"]', String(v)); };
const roster = async s => { await s.sec('roster'); await s.p.waitForSelector('#ro-list'); };
const p1 = (p, h) => p.evaluate(x => { const c = document.querySelector('#sf-' + x + ' .sf-c'); return c ? [c.tagName, (c.querySelector('.n, .e') || {}).innerText || ''] : null; }, h);

if (on('list')) { // 首頁的卡、清單、找人、排序
  const s = await open(), { p } = s;
  ok(/7 位/.test(await s.txt('[data-sec=roster]')) && /成員/.test(await s.txt('[data-sec=roster]')), '首頁有「成員」卡，寫有幾位', await s.txt('[data-sec=roster]'));
  ok(s.gets.filter(u => /part=roster/.test(u)).length === 1, '進設定頁只多讀一次名冊', s.gets);
  await p.click('[data-sec=roster]'); await p.waitForSelector('#ro-list'); const a = await rows(p), t = await line(p, '#ro-list .ro-r');
  ok(a.length === 7 && a[0] === '小海' && /推手 3\.90/.test(t) && /S6 3\.20/.test(t) && /二開 —/.test(t) && /三開 —/.test(t) && /跑者 3\.40/.test(t) && /綜合力 25 萬/.test(t) && /更新 \d+\/\d+/.test(t) && /\| 跑者 \|/.test(t), '清單：每位的名字、推手／S6／二開／三開／跑者倍率、綜合力、最後更新、跑者標記；預設推手倍率高的在前', [a, t]);
  ok(/雙開/.test(await line(p, '[data-fk=rop3]')) && /二開 3\.00/.test(await line(p, '[data-fk=rop3]')) && /別名 ?Hoshi/.test(await line(p, '[data-fk=rop3]')) && /綜合力 —/.test(await line(p, '[data-fk=rop4]')), '多開、別名、沒有綜合力的都照實顯示', await line(p, '[data-fk=rop3]'));
  await p.fill('[data-fk=rq]', '月'); ok(S(await rows(p)) === S(['阿月']) && /共 7 位，符合的有 1 位/.test(await s.txt('.main')), '找名字', await rows(p));
  await p.fill('[data-fk=rq]', 'hoshi'); ok(S(await rows(p)) === S(['星野']), '找別名（不分大小寫）', await rows(p));
  await p.fill('[data-fk=rq]', 'zzz'); ok(/沒有符合的成員/.test(await s.txt('#ro-list')), '找不到時說明'); await p.fill('[data-fk=rq]', '');
  await p.selectOption('[data-fk=rs]', 'power'); const b = await rows(p); ok(b[0] === '白川' && b[b.length - 1] === '米糕', '照綜合力排：大的在前，沒有的在最後', b);
  await p.click('[data-fk=ru]'); ok((await rows(p))[0] === '米糕' && await p.$eval('[data-fk=ru]', e => e.getAttribute('aria-pressed')) === 'true', '反過來排', await rows(p));
  await p.selectOption('[data-fk=rs]', 'at'); ok((await rows(p))[0] === '小海', '照最後更新排：新的在前', await rows(p));
  await p.click('[data-fk=rr]'); ok(S((await rows(p)).sort()) === S(['小海', '白川', '阿月'].sort()), '只看跑者', await rows(p));
  ok(await over(p) <= 0 && !(await low(p, TAP)).length && !s.errs.length && !s.log.length, '390：不溢出、可以點的至少 44、沒有錯誤、光看不會送任何東西', [await over(p), await low(p, TAP), s.errs, s.log]); await p.click('[data-fk=rr]'); await shot(p, 'roster-390'); await s.ctx.close();
}

if (on('edit')) { // 改成員：每一種欄位、復原、頁面先擋、機器人退回
  const s = await open(), { p } = s; await roster(s);
  await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); const d0 = await s.txt('.dlg');
  ok(/今天以後班表上他的倍率會一起換/.test(d0) && /過去的班表不變/.test(d0) && await p.$eval('.dlg [aria-label="推手倍率"]', e => e.value) === '3.86' && await p.$eval('.dlg [aria-label="多開"]', e => e.value) === '雙開' && await p.$eval('.dlg [aria-label="名字"]', e => e.value) === '星野', '對話框帶出現在的值，並說明改倍率後班表會跟著更新', d0); await shot(p, 'roster-edit-390');
  ok(await over(p) <= 0 && !(await low(p, TAP)).length, '390（改成員）：不溢出、至少 44', [await over(p), await low(p, TAP)]);
  await setv(p, '推手倍率', '5'); await save(p); ok(/推手倍率要填 0 或 1\.18 到 3\.88/.test(await s.txt('.ro-e')) && !s.posts('roster_set').length && !!await p.$('#ro-save'), '倍率超出範圍：頁面先擋、不送出、對話框留著', await s.txt('.ro-e'));
  await setv(p, '推手倍率', '3.86'); await save(p); ok(/沒有改到任何東西/.test(await s.txt('.ro-e')) && !s.posts('roster_set').length, '沒改就按存：說明、不送出');
  await setv(p, '推手倍率', '3.5'); await save(p); await s.toast(/改好了/);
  ok(S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p3', bonus: 3.5 }]) && /今天以後 2 天的班表已經跟著更新/.test(await s.txt('#toast')) && await wait(p, () => /3\.50/.test(document.querySelector('[data-fk=rop3] .ro-v span').innerText)) && !await p.$('#ro-save'), '改倍率：只送改到的那一欄；說明幾天的班表跟著更新；清單馬上換', [s.posts('roster_set'), await s.txt('#toast')]);
  await s.shift(); ok(/星野/.test(await s.txt('#sf-20')) && s.gets.filter(u => /part=board/.test(u)).length >= 2, '改完回班表：重新讀一次（倍率跟著新的）', s.gets.filter(u => /part=board/.test(u)).length); await roster(s);
  await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); await setv(p, 'S6 倍率', '3.3'); await save(p); await s.toast(/改好了/); await p.click('#toast button'); await s.toast(/復原好了/);
  ok(S(s.posts('roster_set').slice(1)) === S([{ action: 'roster_set', uid: 'p3', s6_bonus: 3.3 }, { action: 'roster_set', uid: 'p3', s6_bonus: 3.2 }]) && await wait(p, () => /3\.20/.test(document.querySelector('[data-fk=rop3] .ro-v span:nth-child(2)').innerText)) && await p.$eval('#toast', e => !e.querySelector('button')), '復原：把原本的值送回去，復原完不再給復原', s.posts('roster_set').slice(1));
  s.log.length = 0; await p.click('[data-fk=rop4]'); await p.waitForSelector('#ro-save'); await setv(p, '名字', 'Kome'); await setv(p, '跑者倍率', '3.2'); await setv(p, '綜合力', '261000'); await p.selectOption('.dlg [aria-label="多開"]', '三開'); await setv(p, '二開倍率', '3'); await setv(p, '三開倍率', '2.9');
  await p.fill('.dlg [aria-label="新的別名"]', 'Mi-chan'); await p.click('.dlg [aria-label="加這個別名"]'); await p.fill('.dlg [aria-label="新的別名"]', 'Rice'); await save(p); await s.toast(/改好了/);
  ok(S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p4', name: 'Kome', bonus_2: 3, bonus_3: 2.9, runner_bonus: 3.2, multi: '三開', power: 261000, aliases: ['Mi-chan', 'Rice'] }]) && await wait(p, () => /Kome/.test(document.querySelector('[data-fk=rop4]').innerText)), '一次改名字、多開與倍率、跑者倍率、綜合力、別名（欄位裡還沒按「加」的別名也算）', s.posts('roster_set'));
  const t4 = await line(p, '[data-fk=rop4]'); ok(/Kome \| 跑者 \| 三開/.test(t4) && /跑者 3\.20/.test(t4) && /三開 2\.90/.test(t4) && /別名 ?Mi-chan ?Rice/.test(t4) && /26\.1 萬/.test(t4), '改完清單上看得到', t4);
  await p.click('[data-fk=rop4]'); await p.waitForSelector('#ro-save'); await p.click('.dlg [aria-label="拿掉別名 Mi-chan"]'); await setv(p, '跑者倍率', '0'); await save(p);
  ok(/登記過就不能清成 0/.test(await s.txt('.ro-e')), '跑者倍率登記過不能清成 0（機器人沒有這個做法），頁面說明', await s.txt('.ro-e')); await setv(p, '跑者倍率', '3.2'); await save(p); await s.toast(/改好了/);
  ok(S(s.posts('roster_set')[1]) === S({ action: 'roster_set', uid: 'p4', aliases: ['Rice'] }), '拿掉一個別名', s.posts('roster_set')[1]);
  await p.click('[data-fk=rop5]'); await p.waitForSelector('#ro-save'); await setv(p, '名字', '阿月'); await save(p); await wait(p, () => /沒有存成功/.test(document.querySelector('.ro-e').innerText));
  ok(/沒有存成功：已經有人叫這個名字了/.test(await s.txt('.ro-e')) && !!await p.$('#ro-save') && await p.$eval('#ro-save', e => !e.disabled), '機器人退回（撞名）：原因寫在對話框裡，可以改了再存', await s.txt('.ro-e'));
  s.hook = b => b && b.action === 'roster_set' ? [400, { error: '倍率須為 0 或 1.18~3.88' }] : undefined; await setv(p, '名字', '小滿'); await setv(p, 'S6 倍率', '3.1'); await save(p); await wait(p, () => /倍率須為/.test(document.querySelector('.ro-e').innerText));
  ok(/沒有存成功：倍率須為 0 或 1\.18~3\.88/.test(await s.txt('.ro-e')) && /S6 3\.20/.test(await line(p, '[data-fk=rop5]')), '機器人退回：顯示機器人給的原因，清單不變', await s.txt('.ro-e'));
  s.hook = b => b && b.action === 'roster_set' ? [403, { error: '只有管理員能改成員資料' }] : undefined; await save(p); await wait(p, () => /只有管理員/.test(document.querySelector('.ro-e').innerText)); ok(/只有管理員能改成員資料/.test(await s.txt('.ro-e')), '權限不夠：照機器人說的顯示', await s.txt('.ro-e'));
  ok(!s.errs.length, '改成員：沒有錯誤', s.errs); await s.ctx.close();
}

if (on('del')) { // 刪除：先問影響、二次確認、失敗
  const s = await open(), { p } = s; await roster(s);
  await p.click('[data-fk=rop4]'); await p.waitForSelector('#ro-del'); await p.click('#ro-del'); await p.waitForSelector('.dlg p'); const t = await s.txt('.dlg');
  ok(S(s.posts('roster_del')) === S([{ action: 'roster_del', uid: 'p4', dry: true }]) && /要刪除這位成員嗎/.test(t) && /名冊會拿掉 米糕/.test(t) && /2 天、\d+ 個時段/.test(t) && /過去的班表和時數紀錄會留著/.test(t) && /不能復原/.test(t) && (await rows(p)).length === 7, '刪除：先問機器人會影響什麼（這一步不會刪），對話框寫清楚、寫明不能復原', t); await shot(p, 'roster-del-390');
  await p.click('.dlg .ft .btn:not(.pri)'); ok(s.posts('roster_del').length === 1 && (await rows(p)).length === 7, '按「先不要」：沒有刪');
  await p.click('[data-fk=rop4]'); await p.waitForSelector('#ro-del'); await p.click('#ro-del'); await p.waitForSelector('.dlg p'); await s.yes(); await s.toast(/刪除了/);
  ok(S(s.posts('roster_del')[2]) === S({ action: 'roster_del', uid: 'p4' }) && await wait(p, () => document.querySelectorAll('#ro-list .ro-r').length === 6) && !(await rows(p)).includes('米糕') && await p.$eval('#toast', e => !e.querySelector('button')), '確認之後才真的刪；清單少一位；沒有復原', s.posts('roster_del'));
  await s.shift(); ok(await wait(p, () => !/米糕/.test(document.querySelector('.main').innerText)), '刪除後班表上沒有他', await s.txt('.main')); await roster(s);
  s.hook = b => b && b.action === 'roster_del' && !b.dry ? [400, { error: '找不到這位成員' }] : undefined; await p.click('[data-fk=rop5]'); await p.waitForSelector('#ro-del'); await p.click('#ro-del'); await p.waitForSelector('.dlg p'); await s.yes();
  ok(await s.toast(/找不到這位成員/) && (await rows(p)).length === 6, '刪除失敗：顯示機器人給的原因，清單不變', await s.txt('#toast'));
  s.hook = b => b && b.action === 'roster_del' ? [403, { error: '只有管理員能刪除成員' }] : undefined; await p.click('#toast button'); await p.click('[data-fk=rop5]'); await p.waitForSelector('#ro-del'); await p.click('#ro-del');
  ok(await s.toast(/只有管理員能刪除成員/) && !await p.$('.dlg'), '連影響都問不到：顯示原因、不出確認框', await s.txt('#toast')); ok(!s.errs.length, '刪除：沒有錯誤', s.errs); await s.ctx.close();
}

if (on('perm')) { // 權限：成員看不到、排班身分只能看
  { const s = await open({ who: 'member', sel: '.sf-tabs' }), { p } = s; await p.waitForSelector('.sf-tabs');
    ok(S(await p.$$eval('.sf-tabs button', L => L.map(e => e.innerText))) === S(['我的', '班表', '時數']), '成員：沒有「成員」那一頁', await s.txt('.sf-tabs'));
    await s.sec('roster'); await p.waitForTimeout(200); ok(!await p.$('#ro-list') && !/星野|米糕|阿月|白川/.test(await s.txt('.main')), '成員：直接打網址也進不去，看不到別人的資料', await s.txt('.main'));
    ok(!s.log.length && !s.errs.length, '成員：什麼都沒送出去、沒有錯誤', [s.log, s.errs]); await s.ctx.close(); }
  { const s = await open({ sel: '.sf-tabs, .tile', edit: (d, b) => { if (d && d.role === 'admin' && !b) d.role = 'scheduler'; if (d && d.roster) d.roster.can_edit = false; } }), { p } = s; await p.waitForSelector('[data-fk=tabroster]');
    await p.click('[data-fk=tabroster]'); await p.waitForSelector('#ro-list');
    ok(/這一頁只能看。要改成員的資料請找管理員/.test(await s.txt('#ro-ro')) && (await rows(p)).length === 7 && !await p.$('button.ro-r') && !/點成員可以改/.test(await s.txt('.main')), '排班身分：看得到名冊，不能改（機器人只讓管理員改）', await s.txt('.main')); await shot(p, 'roster-sched-390');
    await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r'); ok((await p1(p, 20))[0] === 'BUTTON' && !!await p.$('#sf-open'), '排班身分：班表上可以指定跑者');
    ok(!s.log.length && !s.errs.length && await over(p) <= 0, '排班身分：沒有送出東西、沒有錯誤、不溢出', [s.log, s.errs]); await s.ctx.close(); }
}

if (on('two')) { // 接了對方的班表：對不到名字的清單、補別名；指定跑者停用
  const s = await open({ who: 'pig' }), { p } = s; await roster(s); ok(!await p.$('#ro-miss'), '還沒接手對方的班表：沒有「對不到名字」那一塊');
  await s.sec('sheet'); await p.waitForSelector('#sh-adopt'); await p.click('#sh-adopt'); await p.click('.dlg .btn.pri'); await wait(p, () => !document.getElementById('sh-adopt')); await p.click('#ro-re').catch(() => {}); await roster(s); await p.click('#ro-re'); await p.waitForSelector('#ro-miss');
  const t = await s.txt('#ro-miss'); ok(/對方的班表上有 1 個名字對不到成員/.test(t) && /Hoshino/.test(t) && /20:00 P4/.test(t) && /補成那位成員的別名/.test(t) && (await p.$$('.ro-mi')).length === 1, '兩表模式：對不到名字的格子列出來（同一個名字只列一次），並說明補別名', t); await shot(p, 'roster-two-390');
  await p.click('.ro-mi .btn'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('Ren'); const q = await s.txt('.dlg'); await s.yes(); await s.toast(/加好了/);
  ok(/把「Hoshino」加到 Ren 的別名/.test(q) && S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p3', aliases: ['Hoshi', 'Hoshino'] }]) && await wait(p, () => /Hoshino/.test(document.querySelector('[data-fk=rop3]').innerText)), '補別名：選成員 → 確認 → 送出原本的別名加上這一個', [q, s.posts('roster_set')]);
  await s.shift(); await wait(p, () => !!document.getElementById('sf-two'));
  ok(/指定跑者，請到對方的班表改/.test(await s.txt('#sf-two')) && !await p.$('button.sf-c') && await p.$eval('#sf-runme', e => e.disabled), '兩表模式：P1 不能點、「我來跑」停用，說明去對方的班表改', await s.txt('#sf-two'));
  ok(!s.log.some(b => /^runner_/.test(b.action)) && !s.errs.length && await over(p) <= 0, '兩表模式：沒有送出跑者的動作、沒有錯誤', [s.log.map(b => b.action), s.errs]); await s.ctx.close();
}

if (on('old')) { // 舊版機器人：沒有名冊就整頁不顯示、P1 不能點
  for (const [n, hook] of [['回應裡沒有名冊', (b, U) => !b && /part=roster/.test(U.search) ? [200, { ok: true, role: 'admin', uid: '1' }] : undefined], ['不認得這個 part', (b, U) => !b && /part=roster/.test(U.search) ? [400, { error: 'bad_part' }] : undefined], ['404', (b, U) => !b && /part=roster/.test(U.search) ? [404, { error: 'not_found' }] : undefined]]) {
    const s = await open({ ready: '[data-sec=shift]', hook }), { p } = s; await p.waitForTimeout(300);
    ok(!await p.$('[data-sec=roster]') && !!await p.$('[data-sec=shift]') && !!await p.$('[data-sec=hours]'), '舊版機器人（' + n + '）：沒有「成員」卡，班表、時數照常', await s.txt('.main'));
    await s.sec('roster'); ok(!await p.$('#ro-list') && !!await p.$('.tile'), '舊版機器人（' + n + '）：直接打網址只會回到首頁');
    await s.shift(); ok((await p1(p, 20))[0] === 'DIV' && (await p1(p, 23))[0] === 'DIV' && !await p.$('#sf-runme') && !!await p.$('[data-fk=c21p5]') && !/點 P1/.test(await s.txt('.main')), '舊版機器人（' + n + '）：P1 不能點、沒有「我來跑」，排位照常', await p1(p, 20));
    ok(!s.errs.length && !s.log.length, '舊版機器人（' + n + '）：沒有錯誤、沒有送出東西', [s.errs, s.log]); await s.ctx.close();
  }
  { const s = await open({ who: 'qq', ready: '[data-sec=shift]', hook: (b, U, path) => path === '/members' ? [404, { error: 'not_found' }] : undefined }), { p } = s; await p.waitForTimeout(300);
    ok(!await p.$('[data-sec=roster]') && !!await p.$('[data-sec=shift]') && !s.errs.length, 'QQ 群讀不到成員 API：沒有「成員」卡，其他照常', s.errs); await s.ctx.close(); }
}

if (on('run')) { // 指定跑者：指定、一次好幾個時段、換、取消、加同車跑者、移除同車跑者、復原、失敗
  const s = await open(), { p } = s; await s.shift();
  ok((await p1(p, 20))[0] === 'BUTTON' && S(await p1(p, 23)) === S(['BUTTON', '沒有跑者']) && /點 P1 可以指定、換或取消跑者/.test(await s.txt('.main')) && await p.$eval('[data-fk=c23p1]', e => /P1 跑者 沒有跑者/.test(e.getAttribute('aria-label'))), '管理員：每一班的 P1 都可以點，沒有跑者的也可以', await p1(p, 23));
  await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg .sf-o'); const m0 = await s.txt('.dlg'); ok(/還沒有指定跑者/.test(m0) && /指定跑者/.test(m0) && /我來跑/.test(m0) && !/取消跑者|再加一位/.test(m0), '沒有跑者的時段：給「指定跑者」與「我來跑」，沒有取消', m0);
  await s.opt('指定跑者'); await p.waitForSelector('.dlg input[type=search]'); const L = await p.$$eval('.dlg .sf-o', X => X.map(e => e.innerText.replace(/\s+/g, ' ')));
  ok(/^小海 跑者 3\.40/.test(L[0]) && /^白川 跑者 3\.10/.test(L[1]) && L.some(x => /星野 沒登記跑者倍率，用推手倍率/.test(x)) && !L.some(x => /阿月|米糕/.test(x)), '人選：登記過跑者倍率的排前面；已經在這一班位子上的不列；沒登記跑者倍率的也能選（機器人允許）並標明', L); await shot(p, 'runner-pick-390');
  await s.opt('白川'); await p.waitForSelector('.dlg .ro-al .chip'); const ch = await p.$$eval('.dlg .ro-al .chip', X => X.map(e => [e.innerText, e.getAttribute('aria-pressed')]));
  ok(S(ch) === S([['20–21', 'false'], ['21–22', 'false'], ['22–23', 'false'], ['23–24', 'true']]) && await over(p) <= 0 && !(await low(p, TAP)).length, '選時段：這一頁還沒結束的班都能一起選，預設只有點的那一班', ch); await shot(p, 'runner-hours-390');
  await p.locator('.dlg .ro-al .chip', { hasText: '22–23' }).click(); await p.locator('.dlg .ft .btn.pri').click(); await p.waitForSelector('.dlg p'); const q = await s.txt('.dlg'); await s.yes(); await s.toast(/指定好了/);
  ok(/把 白川 設成這 2 個時段的跑者（P1）/.test(q) && /原本的跑者會被換掉，推手不動/.test(q) && S(s.posts('runner_put')) === S([{ action: 'runner_put', date: TD, hours: ['22:00', '23:00'], uid: 'p7' }]), '一次指定兩個時段：先問一次，一個請求送出', [q, s.posts('runner_put')]);
  ok(/指定好了。有 1 個沒有成功：22:00 他已經在這一班的位子上/.test(await s.txt('#toast')) && await wait(p, () => /白川/.test(document.querySelector('#sf-23 .sf-c').innerText)) && (await p1(p, 22))[1] === '小海', '有的成功有的沒有：成功的換好，沒成功的說原因', await s.txt('#toast'));
  ok(await p.$eval('#toast button', e => e.innerText) === '復原', '只成功一部分也給「復原」'); await hush(p); await p.click('[data-fk=c21p1]'); await p.waitForSelector('.dlg .sf-o'); const m1 = await s.txt('.dlg'); ok(/換跑者/.test(m1) && /再加一位跑者/.test(m1) && /取消跑者/.test(m1) && /取消我的報跑/.test(m1), '有跑者的時段：換、再加一位、取消', m1); await shot(p, 'runner-menu-390');
  await s.opt('換跑者'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await p.waitForSelector('.dlg .ro-al'); await p.locator('.dlg .ft .btn.pri').click(); await s.yes(); await s.toast(/指定好了/);
  ok(S(s.posts('runner_put')[1]) === S({ action: 'runner_put', date: TD, hours: ['21:00'], uid: 'p7' }) && await wait(p, () => /白川/.test(document.querySelector('#sf-21 .sf-c').innerText)) && await p.$eval('#toast button', e => e.innerText) === '復原', '換跑者：換好、給復原', s.posts('runner_put')[1]);
  await p.click('#toast button'); await s.toast(/復原好了/); ok(s.posts('undo').length === 1 && /^u\d+/.test(s.posts('undo')[0].id) && await wait(p, () => /小海/.test(document.querySelector('#sf-21 .sf-c').innerText)), '復原：用機器人給的代號，P1 變回原本的', s.posts('undo'));
  await p.click('[data-fk=c23p1]'); await s.opt('取消跑者'); const q2 = await s.txt('.dlg'); await s.yes(); await s.toast(/取消了/);
  ok(/跑者 白川 會拿掉，變回沒有指定。班還開著，推手不動/.test(q2) && S(s.posts('runner_put')[2]) === S({ action: 'runner_put', date: TD, hours: ['23:00'], uid: '' }) && await wait(p, () => /沒有跑者/.test(document.querySelector('#sf-23 .sf-c').innerText)), '取消跑者：uid 送空的，P1 變回沒有跑者，班還在', [q2, s.posts('runner_put')[2]]);
  await p.click('[data-fk=c21p1]'); await s.opt('再加一位跑者'); await p.waitForSelector('.dlg input[type=search]'); const L2 = await p.$$eval('.dlg .sf-o', X => X.map(e => e.innerText.replace(/\s+/g, ' ')));
  await s.opt('白川'); await s.yes(); await s.toast(/加好了/);
  ok(S(L2) === S(['白川 跑者 3.10']) && S(s.posts('runner_put')[3]) === S({ action: 'runner_put', date: TD, hours: ['21:00'], uid: 'p7', add: true }) && await wait(p, () => /P5\s*白川\s*跑者/.test(document.getElementById('sf-21').innerText)), '再加一位跑者：只列登記過跑者倍率、不在這一班的人；他佔一個 P 位', [L2, s.posts('runner_put')[3]]);
  await p.click('[data-fk=c21p5]'); await p.waitForSelector('.dlg .sf-o'); await s.opt('移除這位跑者'); await s.yes(); await s.toast(/移除了/);
  ok(S(s.posts('shift_cancel').slice(-1)[0]) === S({ action: 'shift_cancel', by_date: { [TD]: ['21:00'] }, uid: 'p7' }) && await wait(p, () => /P5\s*空位/.test(document.getElementById('sf-21').innerText)), '同車的跑者：點他的位子可以移除', s.posts('shift_cancel'));
  s.hook = b => b && b.action === 'runner_put' ? [400, { error: '這個人還沒有登記倍率，先請他登記', code: 'no_member' }] : undefined; await p.click('[data-fk=c20p1]'); await s.opt('換跑者'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('柚子'); await p.locator('.dlg .ft .btn.pri').click(); await s.yes();
  ok(await s.toast(/沒有成功：這個人還沒有登記倍率，先請他登記/) && (await p1(p, 20))[1] === '小海', '指定失敗：顯示機器人給的原因，班表不變', await s.txt('#toast'));
  s.hook = b => b && b.action === 'runner_put' ? [403, { error: '指定跑者要管理員或排班身分' }] : undefined; await p.click('#toast button'); await p.click('[data-fk=c20p1]'); await s.opt('取消跑者'); await s.yes(); ok(await s.toast(/指定跑者要管理員或排班身分/), '權限不夠：照機器人說的顯示', await s.txt('#toast'));
  s.hook = b => b && b.action === 'runner_put' ? [400, { error: '兩表模式：班表以對方的表為準，這裡不能改，請到對方的表改', code: 'two_sheet' }] : undefined; await p.click('#toast button'); await p.click('[data-fk=c20p1]'); await s.opt('取消跑者'); await s.yes();
  ok(await s.toast(/兩表模式：班表以對方的表為準/) && await wait(p, () => !!document.getElementById('sf-two') && !document.querySelector('button.sf-c')), '機器人說已經接了對方的班表：這一頁馬上變成只能看', await s.txt('#toast'));
  ok(!s.errs.length && await over(p) <= 0, '指定跑者：沒有錯誤、不溢出', s.errs); await s.ctx.close();
  { const s2 = await open(), p2 = s2.p; await s2.shift(YD); ok((await p1(p2, 20))[0] === 'DIV' && !await p2.$('#sf-runme'), '過去的日期：P1 不能點、沒有「我來跑」'); await s2.ctx.close(); }
}

if (on('self')) { // 跑者本人：我來跑、取消、已有跑者時選同車；沒登記或沒開放就沒有
  { const s = await open({ who: 'member', sel: '.sf-tabs' }), { p } = s; await p.waitForSelector('.sf-tabs'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r');
    ok(!!await p.$('#sf-runme') && (await p1(p, 23))[0] === 'BUTTON' && (await p1(p, 20))[0] === 'BUTTON' && !await p.$('button.sf-c:not(:first-child)') && !await p.$('#sf-open') && !await p.$('.sf-m'), '登記過跑者倍率的成員：有「我來跑」，P1 可以點；其他位子和排班的按鈕都沒有', await s.txt('.main')); await shot(p, 'runner-self-390');
    ok(await over(p) <= 0 && !(await low(p, TAP)).length, '成員 390：不溢出、至少 44', [await over(p), await low(p, TAP)]);
    await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg p'); const q = await s.txt('.dlg'); await s.yes(); await s.toast(/報好了/);
    ok(/要報跑嗎/.test(q) && /由你當跑者/.test(q) && S(s.posts('runner_me')) === S([{ action: 'runner_me', date: TD, hours: ['23:00'], on: true }]) && await wait(p, () => /小海/.test(document.querySelector('#sf-23 .sf-c').innerText)), '沒有跑者的時段點 P1：我來跑', [q, s.posts('runner_me')]);
    await p.click('[data-fk=c20p1]'); await p.waitForSelector('.dlg p'); const q2 = await s.txt('.dlg'); await s.yes(); await s.toast(/取消了/);
    ok(/這一班會整個取消，已經報名的推手也會一起清掉/.test(q2) && /由他接手/.test(q2) && S(s.posts('runner_me')[1]) === S({ action: 'runner_me', date: TD, hours: ['20:00'], on: false }) && await wait(p, () => /阿月/.test(document.querySelector('#sf-20 .sf-c').innerText)), '自己開的班點 P1：取消報跑，先說清楚後果', [q2, s.posts('runner_me')[1]]);
    await p.click('[data-fk=c20p1]'); await p.waitForSelector('.dlg p'); await s.yes(); await p.waitForSelector('.dlg .ft .btn.pri'); const q3 = await s.txt('.dlg');
    ok(/這個時段已經有跑者了/.test(q3) && /同車/.test(q3) && /另開一台/.test(q3) && S(s.posts('runner_me')[2]) === S({ action: 'runner_me', date: TD, hours: ['20:00'], on: true }), '已經有跑者：機器人說要先選，頁面給「同車／另開一台」', q3);
    await s.yes(); await s.toast(/報好了/); ok(S(s.posts('runner_me')[3]) === S({ action: 'runner_me', date: TD, hours: ['20:00'], on: true, mode: 'same' }) && await wait(p, () => /P2\s*小海\s*跑者/.test(document.getElementById('sf-20').innerText)), '選同車：帶 mode 再送一次，佔一個 P 位', s.posts('runner_me')[3]);
    await p.click('#sf-runme'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"]', '12'); await p.selectOption('.dlg [aria-label="到幾點"]', '10'); await p.locator('.dlg .ft .btn.pri').click();
    ok(/結束要比開始晚/.test(await s.txt('.dlg [role=status]')) && s.posts('runner_me').length === 4, '我來跑（選一段）：時間不對先擋'); await p.selectOption('.dlg [aria-label="從幾點"]', '10'); await p.selectOption('.dlg [aria-label="到幾點"]', '12'); await p.locator('.dlg .ft .btn.pri').click(); await s.toast(/報好了/);
    ok(S(s.posts('runner_me')[4]) === S({ action: 'runner_me', date: TD, hours: ['10:00', '11:00'], on: true }) && await wait(p, () => !!document.getElementById('sf-10') && !!document.getElementById('sf-11')), '我來跑（選一段）：還沒開的時段順便開班', s.posts('runner_me')[4]);
    s.hook = b => b && b.action === 'runner_me' ? [403, { error: '這裡沒有開放跑者自己報跑，請找管理員或排班的人指定', code: 'runner_off' }] : undefined; await p.click('[data-fk=c10p1]'); await p.waitForSelector('.dlg p'); await s.yes();
    ok(await s.toast(/這裡沒有開放跑者自己報跑/), '機器人不准：顯示它給的原因', await s.txt('#toast'));
    ok(!s.log.some(b => b.action !== 'runner_me') && !s.errs.length, '成員：只送出自己報跑的動作、沒有錯誤', [s.log.map(b => b.action), s.errs]); await s.ctx.close(); }
  for (const [n, edit] of [['沒登記跑者倍率', d => { if (d && d.roster) d.roster.rows.forEach(m => { m.run = 0; m.runner = false; }); }], ['機器人沒開放自己報跑', d => { if (d && d.roster) d.roster.self_run = false; }]]) {
    const s = await open({ who: 'member', sel: '.sf-tabs', edit }), { p } = s; await p.waitForSelector('.sf-tabs'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r');
    ok(!await p.$('#sf-runme') && !await p.$('button.sf-c') && !s.log.length && !s.errs.length, '成員（' + n + '）：沒有「我來跑」，P1 不能點', await s.txt('.main')); await s.ctx.close();
  }
  { const s = await open({ edit: d => { if (d && d.roster) d.roster.self_run = false; } }), { p } = s; await s.shift(); ok(!!await p.$('#sf-runme'), '管理員不受「開放自己報跑」的開關限制（機器人的規則）'); await s.ctx.close(); }
}

if (on('qq')) { // QQ 群：走原本的 API；沒有改名、跑者倍率、刪除；簡體字
  { const s = await open({ who: 'qq' }), { p } = s; ok(/成员/.test(await s.txt('[data-sec=roster]')) && /7 位/.test(await s.txt('[data-sec=roster]')), 'QQ 群：首頁有「成員」卡（簡體字）', await s.txt('[data-sec=roster]'));
    await roster(s); const t = await line(p, '#ro-list .ro-r'), all = await s.txt('.main');
    ok((await rows(p)).length === 7 && /推手 3\.90/.test(t) && /综合力 25 万/.test(t) && !/更新/.test(t) && !/3\.40/.test(t) && /点成员可以改倍率、多开、综合力和别名/.test(all) && !/也可以改名/.test(all) && await p.$$eval('[data-fk=rs] option', L => L.map(e => e.value).join()) === 'bonus,s6,power,name', 'QQ 群：清單沒有跑者倍率與更新時間（原本的 API 沒給），說明是簡體字', [t, all]); await shot(p, 'roster-qq-390');
    ok(s.gets.some(u => /^\/members/.test(u)) && !s.gets.some(u => /part=roster/.test(u)), 'QQ 群：名冊讀原本的成員 API', s.gets);
    await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); const d = await s.txt('.dlg');
    ok(!await p.$('.dlg [aria-label="名字"]') && !await p.$('.dlg [aria-label="跑者倍率"]') && !await p.$('#ro-del') && /改名、跑者倍率、删除请在群里用指令/.test(d), 'QQ 群：沒有名字、跑者倍率、刪除（原本的 API 不支援），寫明要用指令', d);
    await setv(p, '推手倍率', '3.5'); await p.fill('.dlg [aria-label="新的别名"], .dlg [aria-label="新的別名"]', 'Ren2'); await save(p); await s.toast(/改好了/);
    ok(S(s.posts('/member')) === S([{ uid: 'p3', bonus: 3.5, aliases: ['Hoshi', 'Ren2'] }]) && await wait(p, () => /3\.50/.test(document.querySelector('[data-fk=rop3]').innerText)), 'QQ 群：改倍率與別名送原本的成員 API', s.posts('/member'));
    await p.click('#toast button'); await s.toast(/复原好了/); ok(S(s.posts('/member')[1]) === S({ uid: 'p3', bonus: 3.86, aliases: ['Hoshi'] }), 'QQ 群：復原也是把原本的值送回去', s.posts('/member')[1]);
    s.hook = (b, U, path) => path === '/member' ? [400, { error: '倍率須為 0 或 1.18~3.88' }] : undefined; await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); await setv(p, 'S6 倍率', '3'); await save(p); await wait(p, () => /倍率/.test(document.querySelector('.ro-e').innerText));
    ok(/倍率須為 0 或 1\.18~3\.88|倍率须为/.test(await s.txt('.ro-e')), 'QQ 群：機器人退回的原因照樣顯示', await s.txt('.ro-e')); await p.click('.dlg .x'); s.hook = null;
    await s.shift(); await p.click('[data-fk=c21p1]'); await p.waitForSelector('.dlg .sf-o'); const m = await s.txt('.dlg'); ok(/默认的跑者/.test(m) && /指定跑者/.test(m) && !/再加一位/.test(m), 'QQ 群：沒另外指定時寫明是預設的跑者，可以指定；沒有「再加一位跑者」（原本的 API 不能替別人加）', m);
    await s.opt('指定跑者'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('Nana'); await p.waitForSelector('.dlg .ro-al'); await p.locator('.dlg .ft .btn.pri').click(); const q = await s.txt('.dlg'); await s.yes(); await s.toast(/指定好了/);
    ok(/这个动作不能复原/.test(q) && S(s.posts('/runner')) === S([{ hours: ['21:00'], runner: 'p7', date: TD }]) && await wait(p, () => /Nana/.test(document.querySelector('#sf-21 .sf-c').innerText)) && await p.$eval('#toast', e => !e.querySelector('button')), 'QQ 群：指定跑者送原本的 API；先說不能復原，做完沒有復原', [q, s.posts('/runner')]);
    await p.click('[data-fk=c21p1]'); await p.waitForSelector('.dlg .sf-o'); const m2 = await s.txt('.dlg'); await s.opt('取消跑者'); await s.yes(); await s.toast(/取消了/); ok(/换跑者/.test(m2) && S(s.posts('/runner')[1]) === S({ hours: ['21:00'], runner: '', date: TD }), 'QQ 群：取消跑者送空的', s.posts('/runner')[1]);
    s.hook = (b, U, path) => path === '/runner' ? [400, { error: '這些時段都還沒開班，先開班再指定跑者', skip: ['21:00'] }] : undefined; await p.click('[data-fk=c20p1]'); await s.opt('指定跑者'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('Mio'); await p.waitForSelector('.dlg .ro-al'); await p.locator('.dlg .ft .btn.pri').click(); await s.yes();
    ok(await s.toast(/没有成功|沒有成功/) && /先开班再指定跑者|先開班再指定跑者/.test(await s.txt('#toast')), 'QQ 群：指定失敗顯示機器人給的原因', await s.txt('#toast'));
    ok(!s.errs.length && await over(p) <= 0, 'QQ 群：沒有錯誤、不溢出', s.errs); await s.ctx.close(); }
  { const s = await open({ who: 'qq', sel: '.sf-tabs, .tile', edit: (d, b) => { if (d && d.role === 'admin' && !b) d.role = 'scheduler'; if (d && d.sheet) delete d.sheet; } }), { p } = s; await p.waitForSelector('[data-fk=tabroster]'); await p.click('[data-fk=tabroster]'); await p.waitForSelector('#ro-list');
    ok((await rows(p)).length === 7 && !await p.$('button.ro-r') && /只能看/.test(await s.txt('#ro-ro')), 'QQ 群排班身分：名冊只能看（原本的 API 只讓管理員改）', await s.txt('.main')); await s.shift(); ok((await p1(p, 20))[0] === 'BUTTON', 'QQ 群排班身分：可以指定跑者'); await s.ctx.close(); }
  { const s = await open({ who: 'member', path: '/helper.html#t=' + tok(1800, true), sel: '.sf-tabs, .main', ready: '.sf-tabs' }), { p } = s; await p.waitForSelector('[data-fk=tabshift]');
    ok(!await p.$('[data-fk=tabroster]'), 'QQ 群成員：沒有「成員」那一頁（拿到的名冊沒有 uid）'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r');
    ok((await p1(p, 23))[0] === 'BUTTON' && !!await p.$('#sf-runme') && !await p.$('button.sf-c:not(:first-child)'), 'QQ 群的跑者成員：有「我來跑」', await s.txt('.main'));
    await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg p'); await s.yes(); await s.toast(/报好了|報好了/);
    ok(S(s.posts('/runself')) === S([{ hours: ['23:00'], action: 'open', date: TD }]), 'QQ 群：自己報跑送原本的 API', s.posts('/runself'));
    await wait(p, () => document.querySelector('#sf-23 .sf-c').tagName === 'BUTTON' && !/没有跑者|沒有跑者/.test(document.querySelector('#sf-23 .sf-c').innerText)); await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg p'); const q = await s.txt('.dlg'); await s.yes(); await s.toast(/取消了/);
    ok(/取消报跑|取消報跑/.test(q) && S(s.posts('/runself')[1]) === S({ hours: ['23:00'], action: 'cancel', date: TD }) && !s.errs.length, 'QQ 群：自己開的班可以取消報跑', [q, s.posts('/runself')]); await s.ctx.close(); }
}

if (on('name')) { // 很長的名字、惡意的名字：只當成字
  const BAD = '<img src=x onerror="window.__x=1">', LONG = 'あ'.repeat(60);
  const s = await open({ w: 360, edit: d => { if (d && d.roster) { d.roster.rows[1].name = BAD; d.roster.rows[2].name = LONG; d.roster.rows[2].aliases = ['<b>x</b>', 'y'.repeat(30)]; d.roster.miss = ['1/2 20:00 P4：' + BAD]; d.roster.two = true; } } }), { p } = s; await roster(s);
  const a = await rows(p); ok(a.includes(BAD) && a.includes(LONG) && !await p.$('#ro-list img') && !await p.$('#ro-list b') && !await p.evaluate(() => window.__x) && await over(p) <= 0, '360：奇怪的名字、別名當成字顯示，很長的名字不撐破版面', [a, await over(p)]); await shot(p, 'roster-names-360');
  ok(/<img src=x/.test(await s.txt('#ro-miss')) && !await p.$('#ro-miss img'), '對不到名字的清單：表上的字也只當成字', await s.txt('#ro-miss'));
  await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); ok(await over(p) <= 0 && !(await low(p, TAP)).length && !await p.$('.dlg img') && await p.$eval('.dlg [aria-label="名字"]', e => e.value) === LONG, '360（改成員）：長名字、長別名不溢出，至少 44', [await over(p), await low(p, TAP)]); await shot(p, 'roster-edit-names-360');
  await setv(p, '名字', '<i>New</i>`'); await save(p); await s.toast(/改好了/); ok(s.posts('roster_set')[0].name === 'iNew/i', '改名：角括號與反引號先拿掉再送（機器人也會再清一次）', s.posts('roster_set')[0]);
  ok(!s.errs.length, '奇怪的名字：沒有錯誤', s.errs); await s.ctx.close();
}

if (on('wide')) { // 三種寬度
  for (const w of [390, 360, 1280]) {
    const s = await open({ w }), { p } = s; await roster(s); const o1 = await over(p), l1 = await low(p, TAP); await shot(p, 'roster-' + w + 'w');
    await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); const o2 = await over(p), l2 = await low(p, TAP); await p.click('.dlg .x');
    await s.shift(); await p.click('[data-fk=c21p1]'); await p.waitForSelector('.dlg .sf-o'); const o3 = await over(p), l3 = await low(p, TAP); await shot(p, 'runner-menu-' + w + 'w'); await p.click('.dlg .x'); const o4 = await over(p), l4 = await low(p, TAP);
    ok(o1 <= 0 && o2 <= 0 && o3 <= 0 && o4 <= 0 && !l1.length && !l2.length && !l3.length && !l4.length && !s.errs.length, w + '：成員頁、改成員、班表、跑者選單都不溢出，可以點的至少 44，沒有錯誤', [o1, o2, o3, o4, l1, l2, l3, l4, s.errs]); await s.ctx.close();
  }
}

if (on('fix')) { // 審查後補的：原因看得到、沒動的欄位不送、只報到一部分、部分成功也能復原、候補不列、焦點
  const seen = p => p.evaluate(() => { const e = document.querySelector('.dlg .ro-e'), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [!!t && (t === e || e.contains(t)), Math.round(r.top), Math.round(r.bottom), window.innerHeight, e.innerText]; });
  for (const [w, hgt] of [[390, 844], [360, 640], [1280, 800]]) {
    const s = await open({ w }), { p } = s; await p.setViewportSize({ width: w, height: hgt }); await roster(s);
    await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); await setv(p, '推手倍率', '9'); await save(p); const a = await seen(p); if (w !== 1280) await shot(p, 'roster-err-' + w);
    s.hook = b => b && b.action === 'roster_set' ? [400, { error: '已經有另一位成員用這個名字（或別名）了，換一個', code: 'dup' }] : undefined; await setv(p, '推手倍率', '3.86'); await setv(p, '名字', '小海'); await save(p); await wait(p, () => /沒有存成功/.test(document.querySelector('.ro-e').innerText)); const b = await seen(p); await shot(p, 'roster-err-bot-' + w);
    ok(a[0] && a[2] <= a[3] && /推手倍率要填/.test(a[4]) && b[0] && b[2] <= b[3] && /沒有存成功：已經有另一位成員/.test(b[4]) && await over(p) <= 0 && !(await low(p, TAP)).length, w + 'x' + hgt + '：存不成功的原因（頁面先擋的、機器人退回的）不用捲就看得到，沒有被按鈕列蓋住', [a, b, await low(p, TAP)]); await s.ctx.close();
  }
  { const s = await open({ edit: d => { if (d && d.roster) d.roster.rows.forEach(m => { if (m.uid === 'p3') { m.bonus = 3.125; m.power = 1200000; m.power_manual = true; } if (m.uid === 'p5') { m.power = 253712; m.power_manual = false; } }); } }), { p } = s; await roster(s);
    await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); const v = await p.$eval('.dlg [aria-label="推手倍率"]', e => e.value); await p.fill('.dlg [aria-label="新的別名"]', 'Star'); await save(p); await s.toast(/改好了/);
    ok(v === '3.13' && S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p3', aliases: ['Hoshi', 'Star'] }]), '三位小數的倍率、超出頁面範圍的綜合力：沒有動就不送也不擋，只補別名照樣存得了', [v, s.posts('roster_set')]);
    s.log.length = 0; await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); await setv(p, '推手倍率', ''); await save(p); const e1 = await s.txt('.ro-e'); await setv(p, '推手倍率', '0x2'); await save(p); const e2 = await s.txt('.ro-e'); await setv(p, '推手倍率', '3.13'); await setv(p, '綜合力', ''); await save(p); const e3 = await s.txt('.ro-e');
    ok(/推手倍率要填/.test(e1) && /推手倍率要填/.test(e2) && /綜合力要填/.test(e3) && !s.posts('roster_set').length, '欄位清空或寫成 0x2：算沒填好，不會當成 0 存進去', [e1, e2, e3, s.posts('roster_set')]);
    await setv(p, '綜合力', '1200000'); await setv(p, '推手倍率', '3.12'); await save(p); await s.toast(/改好了/); ok(S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p3', bonus: 3.12 }]), '真的改了倍率才送那一欄', s.posts('roster_set'));
    s.log.length = 0; await p.click('[data-fk=rop5]'); await p.waitForSelector('#ro-save'); await setv(p, '綜合力', '260000'); await save(p); await s.toast(/改好了/); await p.click('#toast button'); await s.toast(/復原好了/);
    ok(S(s.posts('roster_set')) === S([{ action: 'roster_set', uid: 'p5', power: 260000 }, { action: 'roster_set', uid: 'p5', power: 253712, power_auto: true }]), '綜合力原本是機器人自己抓的：復原時數字放回去並帶 power_auto（還是讓機器人繼續抓）', s.posts('roster_set'));
    await p.focus('[data-fk=rop5]'); await p.keyboard.press('Enter'); await p.waitForSelector('#ro-save'); await setv(p, 'S6 倍率', '3.3'); await p.focus('#ro-save'); await hush(p); await p.keyboard.press('Enter'); await s.toast(/改好了/); await wait(p, () => !document.querySelector('.dlg'));
    ok(await p.evaluate(() => document.activeElement.getAttribute('data-fk')) === 'rop5', '用鍵盤存完：焦點回到同一位成員那一列', await p.evaluate(() => document.activeElement.tagName + '|' + document.activeElement.getAttribute('data-fk')));
    s.hook = async b => { if (b && b.action === 'roster_set') { await new Promise(r => setTimeout(r, 900)); return [400, { error: '機器人說不行' }]; } }; await p.click('[data-fk=rop4]'); await p.waitForSelector('#ro-save'); await setv(p, '推手倍率', '2.5'); await save(p);
    await p.click('.dlg .x'); await p.click('[data-fk=rop5]'); await p.waitForSelector('#ro-save'); await setv(p, '推手倍率', '2.6'); await p.click('#ro-save'); const e4 = await s.txt('.ro-e'), dis = await p.$eval('#ro-save', e => e.disabled); await p.click('.dlg .x');
    ok(await s.toast(/米糕 沒有存成功：機器人說不行/) && /上一個還在存/.test(e4) && !dis, '存到一半關掉對話框、之後機器人退回：改用提示說原因；上一個還沒存完又按存：說明要等', [await s.txt('#toast'), e4]);
    ok(!s.errs.length, '（改成員的補測）沒有錯誤', s.errs); await s.ctx.close(); }
  { const s = await open(), { p } = s; await s.shift();
    await p.click('[data-fk=c20p1]'); await p.waitForSelector('.dlg .sf-o'); await s.opt('換跑者'); await p.waitForSelector('.dlg input[type=search]'); const L = await p.$$eval('.dlg .sf-l[data-sc=pick] .sf-o', X => X.map(e => e.innerText.replace(/\s+/g, ' '))), note = await s.txt('.dlg');
    ok(/候補\s*白川/.test(await s.txt('#sf-20')) && !L.some(x => /白川/.test(x)) && L.length > 0 && /候補或報名名單裡的人不在這裡/.test(note), '人選：這一班候補、報名名單裡的人不列（機器人一定退回），並說明要先取消他的報名', [L, note]); await shot(p, 'runner-pick-wait-390'); await p.click('.dlg .x');
    await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg .sf-o'); await s.opt('指定跑者'); await p.waitForSelector('.dlg input[type=search]'); await s.opt('白川'); await p.waitForSelector('.dlg .ro-al .chip');
    await p.click('.dlg .ro-al .chip[aria-pressed=true]'); await p.locator('.dlg .ft .btn.pri').click(); const z = await s.txt('.dlg .ro-e');
    ok(/至少選一個時段/.test(z) && !!await p.$('.dlg .ro-al') && !s.posts('runner_put').length, '一個時段都沒選按「下一步」：對話框留著並說明', z);
    s.hook = b => b && b.action === 'runner_put' ? [200, { ok: true, done: [TD + ' 21:00', TD + ' 23:00'], skip: [{ slot: TD + ' 20:00', why: '他已經在這一班的位子上或報名名單裡，先把他移開' }], name: '白川', custom: true, undo: 'u77' }] : undefined;
    await p.locator('.dlg .ft .btn', { hasText: '全部選' }).click(); await p.locator('.dlg .ft .btn.pri').click(); await s.yes(); await s.toast(/指定好了。有 1 個沒有成功/); const tb = await p.$$eval('#toast button', X => X.map(e => e.innerText)), tt = await s.txt('#toast'); await shot(p, 'runner-partial-390');
    s.hook = null; await p.click('#toast button'); await s.toast(/復原好了/);
    ok(S(tb) === S(['復原']) && /20:00 他已經在這一班的位子上或報名名單裡/.test(tt) && S(s.posts('undo')) === S([{ action: 'undo', id: 'u77' }]), '指定好幾個時段只成功一部分：原因照說，而且有「復原」（送機器人給的代號）', [tb, tt, s.posts('undo')]);
    ok(!s.errs.length, '（跑者的補測）沒有錯誤', s.errs); await s.ctx.close(); }
  { const s = await open({ who: 'member', sel: '.sf-tabs' }), { p } = s; await p.waitForSelector('.sf-tabs'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r');
    const far = dAdd(14); await p.click('#sf-runme'); await p.waitForSelector('.dlg select'); const mx = await p.$eval('.dlg input[type=date]', e => e.max);
    await p.fill('.dlg input[type=date]', '2099-12-31'); await p.locator('.dlg .ft .btn.pri').click(); const e0 = await s.txt('.dlg [role=status]');
    ok(mx === far && /日期要在今天到/.test(e0) && !s.posts('runner_me').length, '我來跑：日期最多到今天起 14 天（跟機器人一樣），再遠的先擋', [mx, e0]);
    s.hook = b => b && b.action === 'runner_me' && !b.mode ? [200, { ok: true, done: [TM + ' 23:00'], skip: [{ slot: '', why: '22-23 已經有跑者 Kai，沒有動' }, { slot: '', why: '21-22 你已經報了推手班，要開車先 x 掉推手班' }], msg: '1/3 23-00 由你開車', choose: true, ask: ['22:00'] }] : b && b.action === 'runner_me' ? [200, { ok: true, done: [TM + ' 22:00'], skip: [], msg: '', choose: false, ask: [] }] : undefined;
    await p.fill('.dlg input[type=date]', TM); await p.selectOption('.dlg [aria-label="從幾點"]', '21'); await p.selectOption('.dlg [aria-label="到幾點"]', '24'); await hush(p); await p.locator('.dlg .ft .btn.pri').click(); await p.waitForSelector('.dlg .ft .btn.pri'); await wait(p, () => /已經有跑者了/.test(document.querySelector('.dlg').innerText));
    const q = await s.txt('.dlg'), t = q, th = await p.$eval('#toast', e => e.hidden); await shot(p, 'runner-me-partial-390');
    ok(/只報到 23–24/.test(t) && /22-23 已經有跑者 Kai/.test(t) && /21-22 你已經報了推手班/.test(t) && /22–23 已經有跑者/.test(q) && /同車/.test(q) && /另開一台/.test(q) && th, '我來跑選一段、只報到一部分：對話框說明報到哪幾個、其餘為什麼沒報到，並問已經有跑者的時段要同車還是另開一台（提示收掉，不蓋住對話框）', [t, q, th]);
    await s.yes(); await s.toast(/報好了/); ok(S(s.posts('runner_me')) === S([{ action: 'runner_me', date: TM, hours: ['21:00', '22:00', '23:00'], on: true }, { action: 'runner_me', date: TM, hours: ['22:00'], on: true, mode: 'same' }]), '選同車：只再送還沒報到、已經有跑者的那幾個時段', s.posts('runner_me'));
    ok(!s.errs.length && await over(p) <= 0, '（我來跑的補測）沒有錯誤、不溢出', s.errs); await s.ctx.close(); }
  { const s = await open({ who: 'member', path: '/helper.html#t=' + tok(1800, true), sel: '.sf-tabs, .main', ready: '.sf-tabs' }), { p } = s; await p.waitForSelector('[data-fk=tabshift]'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r');
    s.hook = (b, u, path) => path === '/runself' && !b.mode ? [200, { ok: true, done: ['23:00'], opened: ['23:00'], took: [], moved: [], joined: [], mode: 'ask', choose: true, msg: TD + ' 23-00 由你开车；22-23 已经有跑者 Kai，没有动；按该时段旁的「同车」或「多开」，或在工具列先选好' }] : path === '/runself' ? [200, { ok: true, done: ['22:00'], choose: false, msg: '' }] : undefined;
    await p.click('#sf-runme'); await p.waitForSelector('.dlg select'); await p.selectOption('.dlg [aria-label="從幾點"], .dlg [aria-label="从几点"]', '22'); await hush(p); await p.locator('.dlg .ft .btn.pri').click(); await wait(p, () => { const d = document.querySelector('.dlg'); return !!d && /已经有跑者了|已經有跑者了/.test(d.innerText); });
    const q = await s.txt('.dlg'), t = q; await s.yes(); await s.toast(/报好了|報好了/);
    ok(/只报到 23–24|只報到 23–24/.test(t) && /22-23 已经有跑者 Kai/.test(t) && /22–23 已/.test(q) && S(s.posts('/runself')) === S([{ hours: ['22:00', '23:00'], action: 'open', date: TD }, { hours: ['22:00'], action: 'open', mode: 'same', date: TD }]) && !s.errs.length, 'QQ 群：自己報跑只報到一部分，照原本 API 給的字說明，並只對沒報到的時段再問', [t, q, s.posts('/runself')]); await s.ctx.close(); }
}

if (on('demo')) { // 示範模式：不連網
  for (const q of ['1', 'pig', 'qq']) {
    const s = await open({ path: '/helper.html?demo=' + q, who: q === '1' ? 'admin' : q }), { p } = s; await p.click('[data-sec=roster]'); await p.waitForSelector('#ro-list'); const n = (await rows(p)).length;
    await p.click('[data-fk=rop3]'); await p.waitForSelector('#ro-save'); await setv(p, '推手倍率', '3.4'); await save(p); const a = await s.toast(/改好了/) && await wait(p, () => /3\.40/.test(document.querySelector('[data-fk=rop3]').innerText));
    await s.shift(); await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg .sf-o'); await s.opt('指定跑者'); await p.waitForSelector('.dlg input[type=search]'); await p.locator('.dlg .sf-l[data-sc=pick] .sf-o').nth(1).click(); await p.waitForSelector('.dlg .ro-al'); await p.locator('.dlg .ft .btn.pri').click(); await s.yes();
    const b = await s.toast(/指定好了/) && await wait(p, () => !/沒有跑者|没有跑者/.test(document.querySelector('#sf-23 .sf-c').innerText));
    ok(n === 7 && a && b && !s.net.length && !s.errs.length && await over(p) <= 0, '示範（' + q + '）：成員頁改得動、跑者指定得了、不連網、沒有錯誤', [n, a, b, s.net, s.errs]); if (q === '1') await shot(p, 'runner-demo-390'); await s.ctx.close();
  }
  { const s = await open({ path: '/helper.html?demo=member', who: 'member', sel: '.sf-tabs' }), { p } = s; ok(!await p.$('[data-fk=tabroster]'), '示範（成員）：沒有成員頁'); await p.click('[data-fk=tabshift]'); await p.waitForSelector('.sf-r'); await p.click('[data-fk=c23p1]'); await p.waitForSelector('.dlg p'); await s.yes();
    ok(await s.toast(/報好了/) && !s.net.length && !s.errs.length, '示範（成員）：可以「我來跑」、不連網', [s.net, s.errs]); await s.ctx.close(); }
}

await br.close();
console.log(fail ? '\n' + fail + ' 項失敗' : '\n成員與指定跑者：全部通過'); process.exit(fail ? 1 : 0);
