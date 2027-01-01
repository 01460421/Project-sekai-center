// 設定頁新增的三塊：兩張試算表（自己的表＋對方的班表）、時數加權（S6 倍率＋時段）、功能開關。
// 真的瀏覽器＋假的機器人（攔截 games.project-sekai-center.com，用示範資料回答），不連正式站。名字、連結都是編的。
// 本機：python3 -m http.server 8765 之後 node tests/helper-more-page.mjs [段落…]（不給就全部跑；段落：sheet old weight mods fix qq demo）
// BASE 可改網址、CHROME 指定瀏覽器、SHOT＝截圖資料夾（結尾要有 /）
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765', SHOT = process.env.SHOT || '', ONLY = process.argv.slice(2), on = k => !ONLY.length || ONLY.includes(k);
for (const f of ['helper-mods', 'helper-demo-texts', 'helper-demo']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let fail = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 600))); if (!c) fail++; };
const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const br = await pw.chromium.launch(launch), G = '123456789012345678', K = 'rules.hours_slot_weights', U2 = 'https://docs.google.com/spreadsheets/d/' + 'y'.repeat(30) + '/edit';
const tok = e => Buffer.from(JSON.stringify({ v: 1, k: 'dc', g: G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + e, n: 'Aoi' })).toString('base64url') + '.' + 'A'.repeat(43);
const wait = (p, f, a) => p.waitForFunction(f, a, { timeout: 6000 }).then(() => true, () => false);
const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: SHOT + n + '.png', fullPage: true }); };
const over = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const low = (p, sel) => p.evaluate(s => Array.prototype.filter.call(document.querySelectorAll(s), e => e.offsetHeight && (e.offsetHeight < 44 || (e.tagName === 'BUTTON' && e.offsetWidth < 44))).map(e => (e.innerText || e.getAttribute('aria-label') || e.tagName) + ' ' + e.offsetWidth + 'x' + e.offsetHeight), sel);
/* who：示範資料的身分（admin／pig／qq…）。hook(body, 網址) → undefined 照常由假機器人回答｜[狀態碼, 物件]；edit(回應, body) 可以改回應；path 有給就是示範網址（不該連出去） */
async function open(o = {}) {
  const ctx = await br.newContext({ viewport: { width: o.w || 390, height: 844 }, hasTouch: true, locale: 'zh-TW', serviceWorkers: 'block' }), p = await ctx.newPage(), bot = globalThis.HelperDemo(o.who || 'admin');
  const st = { p, ctx, errs: [], log: [], net: [], hook: o.hook, edit: o.edit }; p.on('pageerror', e => st.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) st.errs.push(m.text()); });
  await ctx.route(u => !u.href.startsWith(BASE), async r => {
    const q = r.request(), Ux = new URL(q.url()); if (Ux.hostname !== 'games.project-sekai-center.com') { if (!/^(fonts\.|storage\.)/.test(Ux.hostname) && Ux.protocol !== 'data:' && Ux.protocol !== 'blob:') st.net.push(q.url()); return r.abort(); }
    st.net.push(q.url()); const H = { 'access-control-allow-origin': new URL(BASE).origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'content-type': 'application/json' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    let b = null; try { b = q.method() === 'POST' ? q.postDataJSON() : null; } catch (e) {} if (b) st.log.push(b);
    if (st.slow && b) await new Promise(z => setTimeout(z, st.slow));   // slow：每個 POST 慢幾毫秒（測送出中）
    if (Ux.pathname === '/nekoai') return r.fulfill({ status: 200, headers: H, body: '{"ok":true,"role":"admin"}' });
    const f = st.hook && st.hook(b, Ux); if (f) return r.fulfill({ status: f[0], headers: H, body: JSON.stringify(f[1]) });
    try { const part = Ux.searchParams.get('part'); let d = part && part !== 'all' && !b ? await bot({ get: part, q: Object.fromEntries(Ux.searchParams) }) : await bot(b); if (st.edit) d = st.edit(d, b) || d; return await r.fulfill({ status: 200, headers: H, body: JSON.stringify(d) }); }
    catch (e) { return r.fulfill({ status: e.status || 500, headers: H, body: JSON.stringify(Object.assign({ error: e.msg }, e.body)) }); }
  });
  await p.goto(BASE + (o.path || '/helper.html#t=' + tok(1800))); await p.waitForSelector(o.sel || '.tile, [data-fk=akskip]'); if (await p.$('[data-fk=akskip]')) { await p.click('[data-fk=akskip]'); await p.waitForSelector('.tile'); }
  st.sec = async x => { await p.evaluate(h => { location.hash = '#/' + h; }, x); await p.waitForTimeout(120); }; st.posts = a => st.log.filter(b => b.action === a).map(b => { const c = Object.assign({}, b); delete c.gid; delete c.car; delete c.batch; return c; });
  st.again = async () => { await p.goto('about:blank'); await p.goto(BASE + '/helper.html#t=' + tok(1800)); await p.waitForSelector('.tile, [data-fk=akskip]'); if (await p.$('[data-fk=akskip]')) { await p.click('[data-fk=akskip]'); await p.waitForSelector('.tile'); } };   // 連結的代碼開頁後就從網址拿掉了，重新整理要再帶一次
  st.card = () => p.evaluate(() => { const c = document.getElementById('m-weight').cloneNode(true); c.querySelectorAll('option').forEach(e => e.remove()); document.body.appendChild(c); const t = c.innerText; c.remove(); return t; });
  st.warn = () => p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#m-weight .warnl'), e => e.innerText).join('｜'));
  st.txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText : null; }, sel);
  return st;
}
const rows = p => p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#m-weight .slt'), r => { const s = r.querySelectorAll('select'), i = r.querySelector('input'), n = r.querySelector('small'); return [s[0].value, s[1].value, i.value, n ? n.innerText : ''].join(' '); }));
const weight = async s => { await s.sec('sign'); await s.p.waitForSelector('#m-weight'); if (!await s.p.$('#m-weight .slts')) await s.p.click('#m-weight .mo'); await s.p.waitForSelector('#m-weight .slts'); };
const pick = async (p, n, a, b, q) => { await p.selectOption('[aria-label="第 ' + n + (q ? ' 段从几点' : ' 段從幾點') + '"]', String(a)); await p.selectOption('[aria-label="第 ' + n + (q ? ' 段到几点' : ' 段到幾點') + '"]', String(b)); };   // q：QQ 版連念給螢幕閱讀器的字也是簡體
const save = async s => { const n = s.posts('set_many').length; await s.p.click('#save'); await wait(s.p, () => !/儲存中/.test(document.getElementById('bar').innerText) && !/還沒儲存/.test(document.getElementById('pill').innerText) || /沒存好|沒有存好/.test(document.body.innerText)); await s.p.waitForTimeout(150); return s.posts('set_many').length - n; };

if (on('sheet')) { // 兩格試算表：只填自己的、接上對方的、還沒接手、接手、各自的錯誤、清掉
  const s = await open(), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-own');
  let t = await s.txt('.main');
  ok(/自己的表（小幫手會寫）/.test(await s.txt('#sh-own h3')) && /對方的班表（只讀，沒有就留空）/.test(await s.txt('#sh-src h3')) && /只填自己的表，就跟以前一樣/.test(t) && /報班只記在自己的表/.test(t) && /查班和喊班照對方的班表/.test(t) && /一格都不寫/.test(t) && /檢視者/.test(t), '兩格都在，說明寫清楚', t);
  ok(/已連接「示範班表」/.test(await s.txt('#sh-own .shs')) && /沒有填/.test(await s.txt('#sh-src .shs')) && !await p.$('#sh-two') && await p.$eval('[data-fk=sh2]', e => !e.disabled && e.value === '') && await p.$eval('#sh-link .btn.pri', e => e.disabled) && !!await p.$('[data-fk=sa]'), '只填自己的：跟以前一樣（沒有「以哪一張為準」、自動同步照舊能關）', await s.txt('#sh-link'));
  ok(await over(p) <= 0 && !(await low(p, '.main button, .main input')).length, '390：不溢出、按鈕與輸入框至少 44', [await over(p), await low(p, '.main button, .main input')]); await shot(p, 'sheet-one');
  // 對方的表格式不對 → 400，兩張都沒變
  await p.fill('[data-fk=sh2]', 'abc'); await p.click('#sh-link .btn.pri'); await wait(p, () => !document.getElementById('sh-out').hidden); t = await s.txt('#sh-out');
  ok(/^對方的表：連結開頭應該是/.test(t) && /兩張表的設定都沒有變/.test(t) && JSON.stringify(s.posts('sheet').slice(-1)[0]) === JSON.stringify({ action: 'sheet', 'do': 'config', src_id: 'abc' }) && /已連接「示範班表」/.test(await s.txt('#sh-own .shs')) && !await p.$('#sh-two'), '對方的表不合格 → 顯示機器人的原因＋兩張表都沒變；只送有改的那一格', [t, s.posts('sheet').slice(-1)]); await shot(p, 'sheet-400');
  // 接上對方的班表 → 還沒接手
  await p.fill('[data-fk=sh2]', U2); await p.click('#sh-link .btn.pri'); await p.waitForSelector('#sh-two'); t = await s.txt('#sh-two');
  ok(/還沒接手對方的班表，小幫手照原本方式運作/.test(t) && !!await p.$('#sh-adopt') && /以對方的班表為準/.test(await s.txt('#sh-adopt')) && /檢視者/.test(t) && /已連接，還沒讀過/.test(await s.txt('#sh-src .shs')) && /已連接「示範班表」/.test(await s.txt('#sh-own .shs')), '兩格都填 → 還沒接手，有「以對方的班表為準」；兩張各自的狀態', [t, await s.txt('#sh-link')]);
  ok(!await p.$('[data-fk=sa]') && /一定會/.test(t = await s.txt('.main')) && await p.$eval('#sh-out', e => e.hidden), '兩張表時自動同步是「一定會」，不給關；上一次的錯誤收掉了', t); ok(await over(p) <= 0 && !(await low(p, '.main button, .main input')).length, '390（兩張表）：不溢出、按鈕至少 44', [await over(p), await low(p, '.main button, .main input')]); await shot(p, 'sheet-two-wait');
  await s.sec(''); t = await s.txt('.main'); ok(/還沒接手/.test(t), '首頁的試算表小卡寫「還沒接手」', t);
  await s.sec('lock'); await p.click('#m-lsheet .mo'); t = await s.txt('#m-lsheet'); ok(/報班寫回 D1、D2/.test(t) && /不適用/.test(t) && /對方的表只讀/.test(t) && !await p.$('#m-lsheet [data-fk="gsheet_dp_write"]'), '兩張表時「報班寫回 D1、D2… 班表」標示不適用、沒有開關', t); await shot(p, 'sheet-two-dpwrite');
  // 二次確認：先不要 → 不送；確認 → mode=sheet
  await s.sec('sheet'); await p.waitForSelector('#sh-adopt'); let n = s.posts('sheet').length; await p.click('#sh-adopt'); await p.waitForSelector('.dlg'); t = await s.txt('.dlg'); ok(/以對方的班表為準/.test(t) && /先不要/.test(t), '按「以對方的班表為準」先問一次', t); await shot(p, 'sheet-two-ask');
  await p.click('.dlg button:has-text("先不要")'); await p.waitForTimeout(200); ok(s.posts('sheet').length === n && !!await p.$('#sh-adopt'), '按「先不要」→ 什麼都沒送');
  await p.click('#sh-adopt'); await p.click('.dlg .btn.pri'); await wait(p, () => !document.getElementById('sh-adopt')); t = await s.txt('#sh-two');
  ok(JSON.stringify(s.posts('sheet').slice(-1)[0]) === JSON.stringify({ action: 'sheet', 'do': 'sync', mode: 'sheet' }) && /已經以對方的班表為準/.test(t) && !/還沒接手/.test(t), '確認 → 送 sync mode=sheet，畫面改成已經以對方的班表為準', [s.posts('sheet').slice(-1), t]); await shot(p, 'sheet-two-adopted');
  // 兩張表各自的錯誤分開顯示（重新載入，機器人回兩邊都有錯）
  s.edit = d => { if (d && d.sheet && d.sheet.two) { d.sheet.err = '自己的表寫不進去：小幫手沒有編輯權限'; d.sheet.src_err = '對方的班表讀不到'; d.sheet.src_hint = '請對方把表共用給上面那個信箱'; } return d; };
  await s.again(); t = await s.txt('.main'); ok(/試算表：自己的表寫不進去/.test(t) && /對方的班表：對方的班表讀不到/.test(t), '首頁「要看的事」把兩張表的問題分開列', t); await s.sec('sheet'); await p.waitForSelector('#sh-src');
  const eo = await s.txt('#sh-own'), es = await s.txt('#sh-src'); ok(/自己的表寫不進去/.test(eo) && !/對方的班表讀不到/.test(eo) && /對方的班表讀不到/.test(es) && /請對方把表共用給上面那個信箱/.test(es) && !/自己的表寫不進去/.test(es), '兩張表的錯誤各寫在各自那一格', [eo, es]); ok(await over(p) <= 0, '390（兩邊都有錯）：不溢出', await over(p)); await shot(p, 'sheet-two-errs'); s.edit = null;
  // 同步時機器人回 two_mode → 顯示原因
  s.hook = b => b && b.action === 'sheet' && b['do'] === 'sync' ? [400, { error: '接了對方的班表時，班表以對方的表為準', code: 'two_mode' }] : undefined; await p.click('.main button:has-text("現在同步")'); ok(await wait(p, () => !document.getElementById('toast').hidden && /以對方的表為準/.test(document.getElementById('toast').innerText)), '同步被擋 → 說原因', await s.txt('#toast')); s.hook = null;
  // 清空對方那一格 → 回到一張表
  await p.fill('[data-fk=sh2]', ''); await p.click('#sh-link .btn.pri'); await wait(p, () => !document.getElementById('sh-two'));
  ok(JSON.stringify(s.posts('sheet').slice(-1)[0]) === JSON.stringify({ action: 'sheet', 'do': 'config', src_id: '' }) && !await p.$('#sh-two') && !!await p.$('[data-fk=sa]') && /已連接「示範班表」/.test(await s.txt('#sh-own .shs')), '清空對方那一格再按更換 → 回到只有一張表', s.posts('sheet').slice(-1));
  ok(!s.errs.length, '試算表頁沒有程式錯誤', s.errs); await s.ctx.close();
  // 兩格一起填（原本沒接表）：一次送兩個鍵；中斷連接兩張一起清
  const s2 = await open(), p2 = s2.p; await s2.sec('sheet'); await p2.waitForSelector('#sh-own');
  await p2.fill('[data-fk=sh]', 'https://docs.google.com/spreadsheets/d/' + 'z'.repeat(30) + '/edit'); await p2.fill('[data-fk=sh2]', U2); await p2.click('#sh-link .btn.pri'); await p2.waitForSelector('#sh-two'); const b2 = s2.posts('sheet').slice(-1)[0];
  ok(b2['do'] === 'config' && /z{30}/.test(b2.sheet_id) && b2.src_id === U2, '兩格都改 → 一次送兩個鍵（機器人一起檢查）', b2);
  await p2.click('.main button:has-text("中斷連接")'); if (await p2.$('.dlg .btn.pri')) await p2.click('.dlg .btn.pri'); await wait(p2, () => !document.getElementById('sh-two')); const b3 = s2.posts('sheet').slice(-1)[0];
  ok(b3['do'] === 'config' && b3.sheet_id === '' && b3.src_id === '', '兩張表時中斷連接 → 兩張一起清', b3); ok(!s2.errs.length, '沒有程式錯誤', s2.errs); await s2.ctx.close();
}

if (on('old')) { // 舊版機器人：API 沒回新的鍵 → 第二格寫要先更新、時數加權與功能開關不出現，不壞掉
  const strip = d => { if (d && d.sheet) { delete d.sheet.two_ok; delete d.sheet.two; } if (d && d.main && d.main.values) { delete d.main.values[K]; delete d.main.values['rules.hours_s6_weight']; } if (d) { delete d.mods; delete d.features; } return d; };
  for (const who of ['admin', 'pig']) {
    const s = await open({ who, edit: strip }), { p } = s; let t = await s.txt('.main'); ok(!/功能開關/.test(t), who + '：舊版機器人 → 首頁沒有功能開關', t);
    await s.sec('sheet'); await p.waitForSelector('#sh-src'); t = await s.txt('#sh-src'); ok(/要先更新機器人/.test(t) && await p.$eval('[data-fk=sh2]', e => e.disabled) && !!await p.$('[data-fk=sh]') && /已連接/.test(await s.txt('#sh-own .shs')), who + '：舊版機器人 → 第二格寫「要先更新機器人」、不能填；自己的表照舊', t); if (who === 'admin') await shot(p, 'old-sheet');
    const n = s.posts('sheet').length; await p.click('.main button:has-text("檢查")'); await wait(p, () => !document.getElementById('toast').hidden); ok(s.posts('sheet').length === n + 1 && !('src_id' in s.posts('sheet').slice(-1)[0]), who + '：舊版機器人 → 原本的按鈕照常能用，不會送新的鍵', s.posts('sheet').slice(-1));
    await s.sec('sign'); await p.waitForSelector('#m-hours'); ok(!await p.$('#m-weight') && !/時數加權/.test(await s.txt('.main')), who + '：舊版機器人 → 沒有時數加權這張卡', await s.txt('.main'));
    await s.sec('mods'); await p.waitForTimeout(250); ok(!await p.$('#fmods .sw') && !s.errs.length, who + '：舊版機器人 → 直接開功能開關的網址也不會壞', [s.errs, await s.txt('.main')]);
    await s.sec('lock'); await p.click('#m-lsheet .mo'); ok(!/不適用/.test(await s.txt('#m-lsheet')), who + '：一張表時「報班寫回 D1、D2… 班表」照舊'); await s.ctx.close();
  }
  // 介於中間的版本：認得時數加權、也回了 two_ok，但存對方的表時沒回 two → 說沒有接上
  { const s = await open({ edit: (d, b) => { if (b && b.action === 'sheet' && d.sheet) { ['two', 'src_id', 'src_url', 'src_last', 'src_err', 'src_hint', 'perm', 'adopted', 'status'].forEach(k => delete d.sheet[k]); } return d; } }), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-src'); await p.fill('[data-fk=sh2]', U2); await p.click('#sh-link .btn.pri'); await wait(p, () => !document.getElementById('sh-out').hidden);
    ok(/還不認得「對方的班表」，沒有接上。要先更新機器人/.test(await s.txt('#sh-out')) && !await p.$('#sh-two'), '送了對方的表但機器人沒接 → 明講沒有接上', await s.txt('#sh-out')); await s.ctx.close(); }
}

if (on('weight')) { // 時數加權：摘要、新增刪除、驗證、跨午夜、整天、存回來的比較少、機器人退回
  const s = await open(), { p } = s; await s.sec('sign'); await p.waitForSelector('#m-weight'); let t = await s.card();
  ok(/時數加權/.test(t) && /S6 ×2｜00–08 ×1\.5/.test(t), '卡片摘要：S6 ×2｜00–08 ×1.5', t); await weight(s); t = await s.card();
  ok(/S6 倍率/.test(t) && /時段加權/.test(t) && /一小時 × 時段倍率，坐 S6 再 × S6 倍率/.test(t) && /開車只乘時段倍率，不算進加權合計/.test(t) && /整個車隊共用一份，不分車/.test(t) && /1 \/ 8 段/.test(t), '展開：兩個設定、算法一句話、整個車隊共用', t);
  ok(JSON.stringify(await rows(p)) === JSON.stringify(['0 8 1.5 ']), '示範的那一段畫出來', await rows(p));
  // 新增 → 預設不重疊；跨午夜；起迄一樣被擋
  await p.click('[data-fk$=add]'); let r = await rows(p); ok(r.length === 2 && /2 \/ 8 段/.test(await s.txt('#m-weight .sltn')) && !(await s.warn()), '新增一段（預設挑沒人用的整點，不會一加就重疊）', r);
  await pick(p, 2, 22, 2); r = await rows(p); t = await s.card(); ok(/^22 2 1\.5 跨過午夜，到隔天 02 點$/.test(r[1]) && /重疊了（00 點兩邊都有）/.test(t) && /00–08 ×1\.5｜22–02 ×1\.5/.test(t), '22 到 02 → 標「跨過午夜」；跟 00–08 重疊 → 當場說哪兩段、哪個整點', [r, t]);
  let n = s.posts('set_many').length; await p.click('#save'); await p.waitForTimeout(400); ok(s.posts('set_many').length === n && /1 項還沒儲存/.test(await s.txt('#bar')), '有不合格的時段時按儲存 → 不送出、改動留著', await s.txt('#bar'));
  await pick(p, 2, 3, 3); t = await s.card(); ok(/第 2 段的開始和結束一樣，是空的；整天請選 0 點到 24 點/.test(t), '起迄一樣 → 擋下來，提示整天怎麼選', t); await shot(p, 'weight-bad');
  await pick(p, 1, 8, 12); await pick(p, 2, 22, 2); t = await s.card(); ok(!(await s.warn()) && /08–12 ×1\.5｜22–02 ×1\.5/.test(t), '改開之後警告消失、摘要跟著變', t);
  // 倍率：超出範圍被擋
  await p.fill('[aria-label="第 2 段的倍率"]', '3.5'); await p.locator('[aria-label="第 2 段的倍率"]').blur(); t = await s.card(); ok(/0\.5 到 3/.test(t) && /倍率/.test(t), '倍率 3.5 → 說要在 0.5 到 3', t);
  await p.fill('[aria-label="第 2 段的倍率"]', '2'); await p.locator('[aria-label="第 2 段的倍率"]').blur(); await p.waitForTimeout(100);
  ok(await over(p) <= 0 && !(await low(p, '#m-weight .slts button, #m-weight .slts select, #m-weight .slts input')).length, '390：編輯器不溢出，選單、輸入框、按鈕至少 44', [await over(p), await low(p, '#m-weight .slts button, #m-weight .slts select, #m-weight .slts input')]); await shot(p, 'weight-edit');
  // 存：送出三段（其中一段 ×1），機器人只留兩段 → 畫面照回來的重畫
  await p.click('[data-fk$=add]'); await pick(p, 3, 14, 16); await p.fill('[aria-label="第 3 段的倍率"]', '1'); await p.locator('[aria-label="第 3 段的倍率"]').blur(); ok((await rows(p)).length === 3, '加到三段', await rows(p));
  ok(await save(s) === 1, '按儲存 → 送一次'); const sent = s.posts('set_many').slice(-1)[0].values[K]; r = await rows(p);
  ok(JSON.stringify(sent) === JSON.stringify([{ from: 8, to: 12, w: 1.5 }, { from: 22, to: 2, w: 2 }, { from: 14, to: 16, w: 1 }]) && JSON.stringify(r) === JSON.stringify(['8 12 1.5 ', '22 2 2 跨過午夜，到隔天 02 點']) && /2 \/ 8 段/.test(await s.txt('#m-weight .sltn')) && /已儲存|都存好了|存好/.test(await s.txt('#pill')), '送出三段、機器人只留兩段（×1 的丟掉）→ 以回來的為準重畫，不算沒存好', [sent, r, await s.txt('#pill')]); await shot(p, 'weight-saved');
  // 整天
  await p.click('[aria-label="刪掉第 2 段"]'); await pick(p, 1, 0, 24); r = await rows(p); ok(JSON.stringify(r) === JSON.stringify(['0 24 1.5 整天']) && /00–24 ×1\.5/.test(await s.card()), '刪掉一段；0 到 24 → 標「整天」', r);
  // 加滿 8 段 → 不能再加
  await p.click('[aria-label="刪掉第 1 段"]'); ok((await rows(p)).length === 0 && /0 \/ 8 段/.test(await s.txt('#m-weight .sltn')) && /S6 ×2$/m.test(await s.txt('#m-weight .mo')), '全部刪掉 → 0 段、摘要只剩 S6', await s.txt('#m-weight .mo'));
  for (let i = 0; i < 8; i++) await p.click('[data-fk$=add]'); r = await rows(p); ok(r.length === 8 && await p.$eval('[data-fk$=add]', e => e.disabled) && /8 \/ 8 段/.test(await s.txt('#m-weight .sltn')) && !(await s.warn()), '最多 8 段，加滿後「新增一段」不能按；自動挑的時段互不重疊', r);
  ok(await over(p) <= 0, '390（8 段）：不溢出', await over(p));
  // S6 倍率
  for (let i = 0; i < 7; i++) await p.click('[aria-label="刪掉第 1 段"]'); await p.click('#m-weight .num button:last-of-type'); ok(/S6 ×2\.1/.test(await s.txt('#m-weight .mo')), 'S6 倍率按 + → 2.1', await s.txt('#m-weight .mo'));
  // 機器人退回（400 的中文原因經轉換後放在 rejected）→ 直接顯示在卡片上，改動留著
  s.hook = b => b && b.action === 'set_many' ? [200, { ok: true, values: {}, rejected: { [K]: '時段 00–01 和 00–08 重疊了（00 點兩邊都有），請分開寫' } }] : undefined; await p.click('#save'); await wait(p, () => /沒有存好/.test(document.getElementById('m-weight').innerText)); t = await s.card();
  ok(/沒有存好：時段 00–01 和 00–08 重疊了（00 點兩邊都有），請分開寫/.test(t) && /還沒儲存|沒存好/.test(await s.txt('#pill')), '機器人退回 → 原因原樣寫在卡片上，改動留著', [t, await s.txt('#pill')]); await shot(p, 'weight-rejected'); s.hook = null;
  await pick(p, 1, 5, 6); ok(!/沒有存好/.test(await s.card()), '改了那一欄 → 退回的原因收掉'); ok(await save(s) === 1 && !/沒有存好/.test(await s.card()), '再存一次 → 存好');
  ok(!s.errs.length, '時數加權沒有程式錯誤', s.errs); await s.ctx.close();
  for (const w of [360, 1280]) { const s3 = await open({ w }); await weight(s3); await s3.p.click('[data-fk$=add]'); await pick(s3.p, 2, 22, 2); ok(await over(s3.p) <= 0 && !(await low(s3.p, '#m-weight .slts button, #m-weight .slts select, #m-weight .slts input')).length && !s3.errs.length, w + '：時數加權不溢出、觸控目標至少 44、沒有錯誤', [await over(s3.p), s3.errs]); await shot(s3.p, 'weight-' + w); await s3.ctx.close(); }
}

if (on('mods')) { // 功能開關：只有豬圈負責的伺服器有；成功、機器人說不行、連不上 → 還原並說原因
  { const s = await open(), { p } = s; ok(!/功能開關/.test(await s.txt('.main')), '機器人沒回功能開關 → 首頁沒有這一頁'); await s.sec('mods'); await p.waitForTimeout(200); ok(!await p.$('#fmods .sw') && !s.errs.length, '沒有功能開關時直接開網址不會壞', s.errs); await s.ctx.close(); }
  const s = await open({ who: 'pig' }), { p } = s; let t = await s.txt('.main'); ok(/功能開關/.test(t), '首頁有功能開關', t); await s.sec('mods'); await p.waitForSelector('#fmods .sw'); t = await s.txt('.main');
  const st = () => p.evaluate(() => Array.prototype.map.call(document.querySelectorAll('#fmods .fm'), r => r.id.slice(3) + (r.querySelector('.sw').getAttribute('aria-checked') === 'true' ? '+' : '-')).join(' '));
  ok(await st() === 'signup+ room+ callout+ short+ rank+ farm- games- card+ sheet+ thanks-' && /關掉的功能，指令和說明圖都不會出現/.test(t) && /關掉後不會出現：\/報班/.test(t) && /要先開小豬養成/.test(await s.txt('#fm-games')), '10 個功能各一列：開關、一句說明、關掉後哪些指令不會出現', [await st(), t]);
  ok(await over(p) <= 0 && !(await low(p, '#fmods .sw')).length && /馬上生效/.test(await s.txt('#pill')), '390：不溢出、開關至少 44、標示按了就生效', [await over(p), await low(p, '#fmods .sw'), await s.txt('#pill')]); await shot(p, 'mods');
  await p.click('[data-fk=fm-signup]'); await wait(p, () => document.querySelector('[data-fk=fm-signup]').getAttribute('aria-checked') === 'false' && !document.querySelector('[data-fk=fm-signup]').disabled);
  ok(JSON.stringify(s.posts('mod').slice(-1)[0]) === JSON.stringify({ action: 'mod', key: 'signup', value: false }) && /^signup- /.test(await st()) && !await p.$('#fm-signup .warnl'), '關掉報班排班 → 送 action=mod，開關變成關', [s.posts('mod').slice(-1), await st()]);
  await p.click('[data-fk=fm-signup]'); await wait(p, () => document.querySelector('[data-fk=fm-signup]').getAttribute('aria-checked') === 'true'); ok(s.posts('mod').slice(-1)[0].value === true && /^signup\+ /.test(await st()), '再按一次 → 打開');
  // 機器人回 ok:false（要先開別的）→ 開關還原、寫原因
  await p.click('[data-fk=fm-games]'); await p.waitForSelector('#fm-games .warnl.bad'); t = await s.txt('#fm-games');
  ok(/ games- /.test(await st()) && /沒有改成：要先開小豬養成/.test(t) && await p.$eval('#fm-games .warnl.bad', e => e.getAttribute('role') === 'alert'), '開小遊戲但還沒開小豬養成 → 開關還原、原因寫在那一列', [await st(), t]); await shot(p, 'mods-skipped');
  await p.click('[data-fk=fm-farm]'); await wait(p, () => document.querySelector('[data-fk=fm-farm]').getAttribute('aria-checked') === 'true'); await p.click('[data-fk=fm-games]'); await wait(p, () => document.querySelector('[data-fk=fm-games]').getAttribute('aria-checked') === 'true'); ok(/farm\+ games\+/.test(await st()) && !await p.$('#fm-games .warnl.bad'), '先開小豬養成再開小遊戲 → 成功、原因收掉', await st());
  // 各種失敗：403／400／404 host_old／409／斷線 → 還原＋原因
  for (const [name, code, body, re] of [['403', 403, { error: '只有管理員能改喔' }, /只有管理員能改/], ['400', 400, { error: '沒有這個功能，或開關不是開／關' }, /沒有這個功能/], ['404 host_old', 404, { error: '主機還沒更新這個功能', code: 'host_old' }, /主機還沒更新這個功能|host_old/], ['409', 409, { error: '功能開關只有豬圈負責的伺服器能用' }, /只有豬圈負責的伺服器能用/], ['500', 500, { error: 'x' }, /沒有改成/]]) {
    s.hook = b => b && b.action === 'mod' ? [code, body] : undefined; const b0 = await st(); await p.click('[data-fk=fm-room]'); await p.waitForSelector('#fm-room .warnl.bad'); t = await s.txt('#fm-room'); await wait(p, () => !document.querySelector('[data-fk=fm-room]').disabled);
    ok(await st() === b0 && /沒有改成：/.test(t) && re.test(t), name + ' → 開關還原、寫原因', [await st(), t]); if (code === 404) await shot(p, 'mods-host-old'); }
  s.hook = null; await p.click('[data-fk=fm-room]'); await wait(p, () => document.querySelector('[data-fk=fm-room]').getAttribute('aria-checked') === 'false'); ok(/ room- /.test(' ' + await st()) && !await p.$('#fm-room .warnl.bad'), '之後成功 → 原因收掉', await st());
  // 跟設定裡的是同一個開關：這裡開了下班感謝，喊班那邊也是開的
  await p.click('[data-fk=fm-thanks]'); await wait(p, () => document.querySelector('[data-fk=fm-thanks]').getAttribute('aria-checked') === 'true'); await s.sec(''); ok(!/還沒儲存/.test(await s.txt('#pill')), '功能開關按了就生效，不會留下「還沒儲存」', await s.txt('#pill'));
  await s.again(); await s.sec('mods'); await p.waitForSelector('#fmods .sw'); ok(/room- .*thanks\+/.test(await st()), '重新載入後還在（真的有存到）', await st());
  ok(!s.errs.length, '功能開關沒有程式錯誤', s.errs); await s.ctx.close();
  for (const w of [360, 1280]) { const s3 = await open({ who: 'pig', w }); await s3.sec('mods'); await s3.p.waitForSelector('#fmods .sw'); ok(await over(s3.p) <= 0 && !(await low(s3.p, '#fmods .sw')).length && !s3.errs.length, w + '：功能開關不溢出、沒有錯誤', [await over(s3.p), s3.errs]); await shot(s3.p, 'mods-' + w); await s3.ctx.close(); }
  // 成員：拿不到開關清單 → 沒有這一頁
  { const sm = await open({ who: 'pig-member', sel: '.top' }); await sm.p.waitForTimeout(400); const tm = await sm.txt('body'); await sm.sec('mods'); await sm.p.waitForTimeout(200); ok(!/功能開關/.test(tm) && !await sm.p.$('#fmods .sw') && !sm.errs.length, '成員看不到功能開關，直接開網址也沒有', [tm, sm.errs]); await sm.ctx.close(); }
}

if (on('fix')) { // 審查後補的：兩頁之間的狀態同步、失敗後的狀態、讀不到狀態、送出中、鍵盤焦點、很長的錯誤
  const LINK1 = 'https://docs.google.com/spreadsheets/d/' + 'z'.repeat(30) + '/edit', fm = (p, id) => p.evaluate(i => { const r = document.getElementById('fm-' + i), b = r.querySelector('.sw'), n = r.querySelector('.fmn'); return (b.getAttribute('aria-checked') === 'true' ? '+' : '-') + (b.disabled ? 'D' : '') + (n ? ' ' + n.innerText : ''); }, id);
  { // 試算表頁接上、關自動同步、中斷之後，功能開關頁的「試算表同步」不用重新整理就要跟上
    const s = await open({ who: 'pig' }), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-two');
    await p.click('.main button:has-text("中斷連接")'); await p.click('.dlg .btn.pri'); await wait(p, () => !document.getElementById('sh-two') && /還沒連接/.test(document.querySelector('#sh-own .shs').innerText));
    await s.sec('mods'); await p.waitForSelector('#fmods .sw'); let t = await fm(p, 'sheet'); ok(/^-D 還沒接試算表/.test(t), '中斷連接後（不重新整理）：功能開關的「試算表同步」變成不能開、寫還沒接試算表', t);
    await s.sec(''); const h0 = await s.txt('.main');
    await s.sec('sheet'); await p.waitForSelector('#sh-own'); await p.fill('[data-fk=sh]', LINK1); await p.click('#sh-link .btn.pri'); await wait(p, () => /已連接/.test(document.querySelector('#sh-own .shs').innerText));
    await s.sec('mods'); await p.waitForSelector('#fmods .sw'); t = await fm(p, 'sheet'); ok(t === '+', '接上自己的表後（不重新整理）：「試算表同步」是開的、可以按、備註收掉', t);
    await s.sec(''); ok(/開著 \d+ 個/.test(h0) && /開著 \d+ 個/.exec(await s.txt('.main'))[0] !== /開著 \d+ 個/.exec(h0)[0], '首頁「開著 n 個」跟著變', [/開著 \d+ 個/.exec(h0), /開著 \d+ 個/.exec(await s.txt('.main'))]);
    await s.sec('sheet'); await p.waitForSelector('[data-fk=sa]'); await p.click('[data-fk=sa]'); await wait(p, () => document.querySelector('[data-fk=sa]').getAttribute('aria-checked') === 'false');
    await s.sec('mods'); await p.waitForSelector('#fmods .sw'); t = await fm(p, 'sheet'); ok(t === '-', '試算表頁關掉自動同步（不重新整理）：「試算表同步」變成關、還能按', t);
    await p.click('[data-fk=fm-sheet]'); await wait(p, () => document.querySelector('[data-fk=fm-sheet]').getAttribute('aria-checked') === 'true'); ok(await fm(p, 'sheet') === '+' && s.posts('mod').slice(-1)[0].key === 'sheet', '那一列按得動');
    const now = await fm(p, 'sheet'); await s.again(); await s.sec('mods'); await p.waitForSelector('#fmods .sw'); ok(await fm(p, 'sheet') === now, '重新載入後跟剛才畫面上的一樣', [now, await fm(p, 'sheet')]); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close(); }
  { // 「以對方的班表為準」、同步、檢查失敗：不重新整理，對方那一格就要寫出錯誤與修法
    const s = await open(), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-own'); await p.fill('[data-fk=sh2]', U2); await p.click('#sh-link .btn.pri'); await p.waitForSelector('#sh-adopt');
    let broke = false; s.hook = b => b && b.action === 'sheet' && b['do'] !== 'config' ? (broke = true, [400, { error: '對方的表：對方的表裡找不到 D1、D2… 這種分頁', code: 'src_format' }]) : undefined;
    s.edit = d => { if (broke && d && d.sheet && d.sheet.two) { d.sheet.src_err = '對方的表裡找不到 D1、D2… 這種分頁'; d.sheet.src_hint = '對方的表要是每天一頁'; } return d; };
    await p.click('#sh-adopt'); await p.click('.dlg .btn.pri'); const got = await wait(p, () => /找不到 D1/.test(document.getElementById('sh-src').innerText)); let t = await s.txt('#sh-src');
    ok(got && /對方的班表：對方的表裡找不到 D1、D2… 這種分頁。對方的表要是每天一頁/.test(t) && !!await p.$('#sh-adopt') && /還沒接手/.test(await s.txt('#sh-two')), '接手失敗（不重新整理）：對方那一格寫出錯誤與修法，接手按鈕還在', t);
    await s.sec(''); ok(/對方的班表：對方的表裡找不到/.test(await s.txt('.main')) && /對方的表讀不到/.test(await s.txt('.main')), '首頁「要看的事」與小卡也跟上', await s.txt('.main'));
    // 狀態重讀不到（或重讀後看不出問題）時，原因留在頁面上，不只是一則提示
    await s.sec('sheet'); await p.waitForSelector('#sh-src'); s.edit = null; broke = false; const h1 = s.hook; s.hook = (b, u) => !b && u.searchParams.get('part') === 'sheet' ? [500, { error: 'x' }] : h1(b, u);
    await p.click('.main button:has-text("檢查")'); const got2 = await wait(p, () => !document.getElementById('sh-out').hidden); ok(got2 && /找不到 D1、D2… 這種分頁/.test(await s.txt('#sh-out')), '檢查失敗、狀態也重讀不到：原因寫在頁面上', await s.txt('#sh-out'));
    s.hook = null; await p.click('.main button:has-text("檢查")'); await wait(p, () => document.getElementById('sh-out').hidden); ok(await p.$eval('#sh-out', e => e.hidden), '之後成功：原因收掉'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close(); }
  { // 機器人沒回接手狀態：不能寫「已經以對方的班表為準」
    const s = await open({ who: 'pig', edit: d => { if (d && d.sheet && d.sheet.two) { delete d.sheet.adopted; delete d.sheet.status; } return d; } }), { p } = s; let t = await s.txt('.main');
    ok(/讀不到狀態/.test(t) && !/還沒接手/.test(t), '讀不到接手狀態：首頁小卡寫「讀不到狀態」，不寫已連接', t); await s.sec('sheet'); await p.waitForSelector('#sh-two'); t = await s.txt('#sh-two');
    ok(!/已經以對方的班表為準/.test(t) && /現在讀不到對方班表的狀態/.test(t) && !await p.$('#sh-adopt') && !!await p.$('#sh-again'), '讀不到接手狀態：不寫「已經以對方的班表為準」，給「重新讀取」', t); await shot(p, 'sheet-two-unknown');
    s.edit = null; await p.click('#sh-again'); ok(await wait(p, () => !!document.getElementById('sh-adopt')) && /還沒接手/.test(await s.txt('#sh-two')), '按「重新讀取」讀到了 → 顯示還沒接手與接手按鈕', await s.txt('#sh-two')); ok(await over(p) <= 0 && !s.errs.length, '390 不溢出、沒有程式錯誤', s.errs); await s.ctx.close(); }
  { // 送出中：再打字按鈕不解鎖，不會送第二次
    const s = await open(), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-own'); s.slow = 1200; const n = s.posts('sheet').length;
    await p.fill('[data-fk=sh2]', U2); await p.click('#sh-link .btn.pri'); await p.waitForTimeout(150);
    await p.evaluate(() => { const i = document.querySelector('[data-fk=sh2]'); i.value = 'https://docs.google.com/spreadsheets/d/' + 'w'.repeat(30) + '/edit'; i.dispatchEvent(new Event('input', { bubbles: true })); });
    const mid = await p.evaluate(() => [document.querySelector('#sh-link .btn.pri').disabled, document.querySelector('[data-fk=sh]').disabled, document.querySelector('[data-fk=sh2]').disabled]);
    await p.click('#sh-link .btn.pri', { force: true, timeout: 500 }).catch(() => {}); await p.waitForSelector('#sh-two'); s.slow = 0; await p.waitForTimeout(300);
    ok(mid.join() === 'true,true,true' && s.posts('sheet').length === n + 1 && s.posts('sheet').slice(-1)[0].src_id === U2, '送出中：按鈕與兩格都鎖住，再打字、再按也只送一次', [mid, s.posts('sheet').slice(n)]);
    ok(await p.$eval('[data-fk=sh2]', e => !e.disabled) && await p.$eval('[data-fk=sh]', e => !e.disabled), '回來之後兩格可以再填');
    // 失敗也要解鎖
    s.slow = 300; await p.fill('[data-fk=sh2]', 'abc'); await p.click('#sh-link .btn.pri'); await wait(p, () => !document.getElementById('sh-out').hidden); s.slow = 0;
    ok(await p.$eval('[data-fk=sh2]', e => !e.disabled && e.value === 'abc') && await p.$eval('#sh-link .btn.pri', e => !e.disabled && e.textContent === '更換'), '送出失敗：兩格與按鈕解鎖，打的字留著'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close(); }
  { // 功能開關：鍵盤切換後焦點留在那一顆；失敗原因在條件解除後收掉；別頁還沒儲存的同一個開關
    const s = await open({ who: 'pig', w: 1280 }), { p } = s, act = () => p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-fk') || document.activeElement.tagName); await s.sec('mods'); await p.waitForSelector('#fmods .sw');
    await p.focus('[data-fk=fm-room]'); await p.keyboard.press('Space'); await wait(p, () => document.querySelector('[data-fk=fm-room]').getAttribute('aria-checked') === 'false' && !document.querySelector('[data-fk=fm-room]').getAttribute('aria-busy')); ok(await act() === 'fm-room', '鍵盤按空白鍵切換後，焦點還在那一顆開關', await act());
    s.slow = 900; const n = s.posts('mod').length; await p.keyboard.press('Enter'); await p.waitForTimeout(200); const mid = [await act(), await p.$eval('[data-fk=fm-room]', e => e.getAttribute('aria-busy') + ',' + e.disabled), await p.$eval('[data-fk=fm-rank]', e => e.disabled)];
    await p.keyboard.press('Enter'); await wait(p, () => !document.querySelector('[data-fk=fm-room]').getAttribute('aria-busy')); s.slow = 0; await p.waitForTimeout(200);
    ok(mid[0] === 'fm-room' && mid[1] === 'true,false' && mid[2] === true && s.posts('mod').length === n + 1 && await act() === 'fm-room', '送出中焦點也留著（標示處理中、其他開關先鎖），連按不會送第二次', [mid, s.posts('mod').length - n, await act()]);
    await p.click('[data-fk=fm-games]'); await p.waitForSelector('#fm-games .warnl.bad'); await p.click('[data-fk=fm-farm]'); await wait(p, () => document.querySelector('[data-fk=fm-farm]').getAttribute('aria-checked') === 'true' && !document.querySelector('[data-fk=fm-farm]').getAttribute('aria-busy'));
    ok(!await p.$('#fm-games .warnl') && !/要先開小豬養成/.test(await s.txt('#fm-games')), '照提示開了小豬養成 → 小遊戲那一列的「沒有改成」自己收掉', await s.txt('#fm-games'));
    s.hook = b => b && b.action === 'mod' ? [409, { error: '現在不能改' }] : undefined; await p.click('[data-fk=fm-card]'); await p.waitForSelector('#fm-card .warnl.bad'); s.hook = null; await s.sec(''); await s.sec('mods'); await p.waitForSelector('#fmods .sw'); ok(!await p.$('#fmods .warnl'), '離開這一頁再回來 → 舊的失敗原因不留著');
    await s.sec('call'); await p.waitForSelector('#m-short .sw'); await p.click('#m-short .sw'); ok(/1 項還沒儲存/.test(await s.txt('#bar')), '喊班頁關掉缺人通知（先不儲存）', await s.txt('#bar'));
    await s.sec('mods'); await p.waitForSelector('#fmods .sw'); await p.click('[data-fk=fm-short]'); await wait(p, () => document.querySelector('[data-fk=fm-short]').getAttribute('aria-checked') === 'false' && !document.querySelector('[data-fk=fm-short]').getAttribute('aria-busy')); await p.waitForTimeout(150);
    ok(s.posts('mod').slice(-1)[0].key === 'short' && !/還沒儲存/.test(await s.txt('#bar') || '') && !/還沒儲存/.test(await s.txt('#pill')), '功能開關頁關掉同一個開關 → 機器人已經是關的，不再說「1 項還沒儲存」', [await s.txt('#bar'), await s.txt('#pill')]);
    await s.sec('call'); await p.waitForSelector('#m-short .sw'); ok(await p.$eval('#m-short .sw', e => e.getAttribute('aria-checked')) === 'false', '喊班頁的缺人通知也是關的'); ok(!s.errs.length, '沒有程式錯誤', s.errs); await s.ctx.close(); }
  { // 錯誤、修法、權限說明裡有很長、沒有空白的字串（像網址）：360 不能把整頁撐寬
    const LONG = '讀不到：https://sheets.googleapis.com/v4/spreadsheets/' + 'Q'.repeat(44) + '/values/D1!A1:Z40?alt=json';
    for (const k of ['err', 'src_err', 'src_hint', 'perm']) { const s = await open({ who: 'pig', w: 360, edit: d => { if (d && d.sheet && d.sheet.two) { d.sheet[k] = LONG; if (k === 'src_hint') d.sheet.src_err = '讀不到'; } return d; } }), { p } = s;
      const o0 = await over(p); if (k === 'src_err') await shot(p, 'home-long-360'); await s.sec('sheet'); await p.waitForSelector('#sh-two'); const o1 = await over(p); ok(o0 <= 0 && o1 <= 0 && !s.errs.length, '360：' + k + ' 很長也不溢出（首頁、試算表頁）', [o0, o1]); if (k === 'src_err') await shot(p, 'sheet-long-360'); await s.ctx.close(); } }
}

if (on('qq')) { // QQ 版：字要對應（簡體、群的說法），時數加權照樣能用
  const s = await open({ path: '/helper.html?demo=qq' }), { p } = s; await weight(s); let t = await s.card();
  ok(/时数加权/.test(t) && /时段加权/.test(t) && /S6 倍率/.test(t) && /一小时 × 时段倍率，坐 S6 再 × S6 倍率/.test(t) && /开车只乘时段倍率，不算进加权合计/.test(t) && /整个车队共用一份，不分车/.test(t) && /新增一段/.test(t) && !/[時數權倍車隊這個開]/.test(t.replace(/倍/g, '')), 'QQ 版：時數加權整張卡是簡體', t);
  await p.click('[data-fk$=add]'); await pick(p, 2, 22, 2, 1); t = await s.card(); ok(/跨过午夜，到隔天 02 点/.test(t) && /重叠了（00 点两边都有）/.test(t) && await p.$eval('[aria-label="第 2 段的倍率"]', e => !!e) , 'QQ 版：跨午夜與重疊的提示也是簡體', t);
  await pick(p, 2, 3, 3, 1); t = await s.card(); ok(/第 2 段的开始和结束一样/.test(t), 'QQ 版：起迄一樣的提示', t); await pick(p, 2, 10, 12, 1); await p.click('#save'); const sv = await wait(p, () => /已保存/.test(document.getElementById('pill').innerText)); ok(sv && (await rows(p)).length === 2 && !/没有存好/.test(await s.card()), 'QQ 版：存得進去', [await s.txt('#pill'), await rows(p)]);
  ok(await over(p) <= 0 && !s.errs.length && !s.net.length, 'QQ 版 390：不溢出、沒有錯誤、不連網', [await over(p), s.errs, s.net]); await shot(p, 'qq-weight');
  await s.sec(''); t = await s.txt('.main'); ok(!/功能开关|功能開關/.test(t), 'QQ 版沒有功能開關（那是 Discord 豬圈才有）', t); await s.ctx.close();
}

if (on('demo')) { // 示範模式：沒有連結的人也看得到三樣，而且不連網
  { const s = await open({ path: '/helper.html?demo=1' }), { p } = s; await s.sec('sheet'); await p.waitForSelector('#sh-src'); ok(await p.$eval('[data-fk=sh2]', e => !e.disabled) && !await p.$('#sh-two'), '示範：試算表有兩格，一開始只填自己的');
    await p.fill('[data-fk=sh2]', U2); await p.click('#sh-link .btn.pri'); await p.waitForSelector('#sh-adopt'); await p.click('#sh-adopt'); await p.click('.dlg .btn.pri'); ok(await wait(p, () => !document.getElementById('sh-adopt') && /已經以對方的班表為準/.test(document.getElementById('sh-two').innerText)), '示範：接上對方的班表 → 接手，整段走得完');
    await weight(s); ok(/S6 ×2｜00–08 ×1\.5/.test(await s.txt('#m-weight .mo')) && (await rows(p)).length === 1, '示範：時數加權有一段 00–08 ×1.5', await s.txt('#m-weight .mo')); await p.click('[data-fk$=add]'); await pick(p, 2, 12, 14); await p.fill('[aria-label="第 2 段的倍率"]', '1'); await p.locator('[aria-label="第 2 段的倍率"]').blur(); await save(s); ok(JSON.stringify(await rows(p)) === JSON.stringify(['0 8 1.5 ']), '示範：×1 的段存了會被拿掉（跟真的機器人一樣）', await rows(p));
    ok(!s.net.length && !s.errs.length && await over(p) <= 0, '示範：不連網、沒有錯誤、390 不溢出', [s.net, s.errs]); await s.ctx.close(); }
  { const s = await open({ path: '/helper.html?demo=pig' }), { p } = s; ok(/功能開關/.test(await s.txt('.main')), '示範（豬圈）：首頁有功能開關'); await s.sec('mods'); await p.waitForSelector('#fmods .sw'); ok((await p.$$('#fmods .fm')).length === 10, '示範（豬圈）：10 個功能');
    await p.click('[data-fk=fm-callout]'); ok(await wait(p, () => document.querySelector('[data-fk=fm-callout]').getAttribute('aria-checked') === 'false'), '示範（豬圈）：開關按得動'); await p.click('[data-fk=fm-games]'); await p.waitForSelector('#fm-games .warnl.bad'); ok(/沒有改成：要先開小豬養成/.test(await s.txt('#fm-games')), '示範（豬圈）：失敗會還原並說原因', await s.txt('#fm-games'));
    await s.sec('sheet'); await p.waitForSelector('#sh-two'); const t = await s.txt('.main'); ok(/還沒接手對方的班表，豬圈照原本方式運作/.test(t) && !!await p.$('#sh-adopt') && !/小幫手|example\.com/.test(t), '示範（豬圈）：一開始就是接了對方的班表、還沒接手；字換成豬圈', t);
    ok(!s.net.length && !s.errs.length && await over(p) <= 0, '示範（豬圈）：不連網、沒有錯誤、390 不溢出', [s.net, s.errs]); await s.ctx.close(); }
}

await br.close();
console.log(fail ? '\n' + fail + ' 項失敗' : '\n兩張試算表、時數加權、功能開關：全部通過'); process.exit(fail ? 1 : 0);
