// 煙霧測試：桌機與手機各開幾頁，不能有 JS 錯誤、頁面要長出關鍵字。
// 本機：python3 -m http.server 8765 之後 node tests/smoke.mjs（需要 playwright 或 playwright-core + Chromium）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765/app.html';
const launch = { headless: true, args: ['--no-sandbox'] };
if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
// 本機沙盒連不到 GitHub 時，用 MDB_DIR 指一個放 master JSON 的資料夾（檔名同 raw.githubusercontent 的路徑尾端）
const fs = await import('node:fs');
const MDB = process.env.MDB_DIR ? process.env.MDB_DIR.replace(/\/?$/, '/') : '';
const routeMdb = async ctx => { if (!MDB) return; await ctx.route(/raw\.githubusercontent\.com\/Sekai-World\/(sekai-master-db-tc-diff|sekai-master-db-diff)\/main\/([A-Za-z0-9]+)\.json/, (r, req) => { const m = /Sekai-World\/(sekai-master-db-tc-diff|sekai-master-db-diff)\/main\/([A-Za-z0-9]+)\.json/.exec(req.url()); const name = m[1] === 'sekai-master-db-diff' ? (m[2] === 'musics' ? 'musics_jp' : 'jp_' + m[2]) : m[2]; const f = MDB + name + '.json'; if (fs.existsSync(f)) r.fulfill({ status: 200, contentType: 'application/json', body: fs.readFileSync(f) }); else r.abort(); }); };
const CASES = [
  ['home', /首頁|近期卡池/], ['calendar', /活動日曆/], ['gacha', /卡池/], ['songs', /共 \d+ 首/], ['calc', /共用設定|活動 P/],
  ['cards', /共 [\d,]+ 張/], ['chars', /角色圖鑑/], ['fixtures', /共 [\d,]+ 項/], ['mstalk', /已看過 \d/], ['story', /活動劇情/], ['news', /遊戲公告/], ['b30', /B30/], ['account', /登入|我的帳號/], ['event', /活動總覽/], ['favs', /收藏與待辦/], ['car', /私車排班/],
  ['skillmult', /同團同色/], ['wl3pow', /336,000/], ['wlsup', /WL 後排加成/], ['rank', /活動排名|排名與榜線/], ['haruki', /Haruki 專區/],
  ['dolls', /本月角色|台服月份/], ['bonuscards', /加成屬性|活動加成怎麼算/], ['distrib', /期卡池/],
  ['lookup', /玩家 ID|Player ID/], ['cardlib', /共 [\d,]+ 張/], ['gachasim', /招募點數保底|天井期望/], ['teampower', /隊伍綜合力/], ['wallpaper', /桌布|設計/], ['sharezone', /共 \d+ 張/],
  ['songcard', /片假名轉換器|樂曲追加圖/], ['chart', /譜面預覽|每欄小節數/], ['chartsim', /範例譜面|音符速度/],
  ['evinfo', /活動資料|排名獎勵|時程/],
  ['sched', /排程預測|逐期回測|未來活動/],
  ['twpend', /日服有、台服還沒有|歌曲 \d+ 首/],
  ['settings', /遊戲與資料|顯示版本|側欄功能/],
  ['status', /即時來源|資料管線/],
  ['recap', /活動回顧/], ['accuracy', /預測準確度/],
];
let fail = 0;
for (const mobile of [false, true]) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
  await ctx.addInitScript(() => { try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} });
  await routeMdb(ctx);
  for (const [p, re] of CASES) {
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(BASE + '?page=' + p, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(r => new RegExp(r).test(document.body.innerText), re.source, { timeout: 45000 });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      let detail = '';
      if (mobile && overflow) {
        // 印出沒被任何捲動容器夾住、卻超出視窗的元素，CI 上直接看得出是誰
        detail = await page.evaluate(() => {
          const w = document.documentElement.clientWidth;
          const clipped = el => { let e = el.parentElement; while (e && e !== document.body) { const o = getComputedStyle(e).overflowX; if (o === 'auto' || o === 'hidden' || o === 'scroll' || o === 'clip') return true; e = e.parentElement; } return false; };
          const bad = [];
          for (const el of document.querySelectorAll('body *')) { const b = el.getBoundingClientRect(); if (b.right > w + 1 && b.width > 0 && !clipped(el)) bad.push(el.tagName + (el.className ? '.' + String(el.className).split(' ')[0] : '') + ' w=' + Math.round(b.width) + ' right=' + Math.round(b.right) + ' "' + (el.textContent || '').trim().slice(0, 24).replace(/\s+/g, ' ') + '" style=' + (el.getAttribute('style') || '').slice(0, 100)); }
          // 再往下挖：第一個超出的元素裡，最深的哪些葉節點也超出（通常就是撐爆 min-content 的那一個）
          let leaf = '';
          const first = [...document.querySelectorAll('body *')].find(el => { const b = el.getBoundingClientRect(); return b.right > w + 1 && b.width > 0 && !clipped(el); });
          if (first) leaf = ' | leaves: ' + [...first.querySelectorAll('*')].filter(el => !el.children.length && el.getBoundingClientRect().right > w + 1).slice(0, 5).map(el => el.tagName + ' w=' + Math.round(el.getBoundingClientRect().width) + ' "' + (el.textContent || el.getAttribute('src') || '').trim().slice(0, 30) + '" style=' + (el.getAttribute('style') || '').slice(0, 80)).join(' || ');
          return ' scrollWidth=' + document.documentElement.scrollWidth + ' | ' + bad.slice(0, 4).join(' || ') + leaf;
        });
      }
      ok = !errors.length && !(mobile && overflow); why = errors[0] || (overflow ? '橫向溢出' + detail : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' ' + p + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await page.close();
  }
  await ctx.close();
}

// 獨立頁：星圖（starmap.html）桌機與手機各開一次，要長出星星數、不能有 JS 錯誤、手機不能橫向溢出
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/starmap.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => +((document.querySelector('#stN') || {}).textContent || 0) > 500, null, { timeout: 45000 });
      await page.fill('#q', 'Tell Your World'); await page.press('#q', 'Enter'); await page.waitForTimeout(600);
      const sel = await page.evaluate(() => (document.querySelector('#panel.on h2') || {}).textContent || '');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && /Tell Your World/.test(sel) && !(mobile && overflow);
      why = errors[0] || (!/Tell Your World/.test(sel) ? '搜尋後沒選到星（' + sel + '）' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' starmap' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：豆森工作室（mystudio.html）。桌機與手機各開一次：範例愛心要算出格子與材料、文字看板要有格子、
// 內部設計要能放家具、不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/mystudio.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__mystudio && document.querySelectorAll('#pal .sw').length >= 20, null, { timeout: 30000 });
      await page.click('#btnSample'); await page.waitForTimeout(700);
      const r = await page.evaluate(() => { const S = window.__mystudio; return { n: S.P.grid ? Array.from(S.P.grid).filter(v => v >= 0).length : 0, steps: S.P.steps.length, mats: document.querySelectorAll('#matBody tr').length }; });
      await page.evaluate(() => window.__mystudio.textToImage('HBD', 10, '#33aaee')); await page.waitForTimeout(900);
      const t = await page.evaluate(() => Array.from(window.__mystudio.P.grid).filter(v => v >= 0).length);
      await page.click('.tab[data-m="layout"]'); await page.waitForTimeout(300);
      await page.click('#cat .fx'); const bb = await (await page.$('#lay')).boundingBox(); await page.mouse.click(bb.x + 100, bb.y + 100); await page.waitForTimeout(200);
      const items = await page.evaluate(() => window.__mystudio.L.items.length);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && r.n > 100 && r.steps > 5 && r.mats >= 3 && t > 20 && items === 1 && !(mobile && overflow);
      why = errors[0] || (r.n <= 100 ? '愛心只有 ' + r.n + ' 格' : r.mats < 3 ? '材料表 ' + r.mats + ' 列' : t <= 20 ? '文字看板只有 ' + t + ' 格' : items !== 1 ? '放家具後清單 ' + items + ' 件' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' mystudio' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 帳號分析（app 內的 page=profile，js/pg-profile.js；舊的 profile.html?id= 要轉進來）。桌機與手機各開一次：用範例 ID 查，HiSekai 或 Haruki 任一來源有資料就要長出總覽格子；
// 兩個來源都連不上時要顯示「讀不到資料」而不是白頁；不能有 iframe、不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/profile.html?id=7268542269496662785', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('.pfa #pfa-pid', { timeout: 60000 });
      await page.waitForFunction(() => { const r = document.querySelector('#pfa-res'), e = document.querySelector('#pfa-err'); return (r && !r.hidden) || (e && !e.hidden); }, null, { timeout: 90000 });
      const r = await page.evaluate(() => ({ tiles: document.querySelectorAll('#pfa-p-ov .pfa-tile').length, err: document.querySelector('#pfa-err').textContent, hidden: document.querySelector('#pfa-res').hidden, frames: document.querySelectorAll('iframe#profileFrame').length }));
      const tab = async v => { const bar = page.locator('.pfa-tabs'); if (await bar.evaluate(el => el.hasAttribute('data-tb-c') && !el.hasAttribute('data-tb-open'))) await bar.click(); await page.click('.pfa-tabs [data-v="' + v + '"]'); await page.waitForTimeout(300); };
      if (!r.hidden) { await tab('sg'); await tab('vs'); }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && !r.frames && (r.tiles >= 3 || /讀不到資料/.test(r.err)) && !(mobile && overflow);
      why = errors[0] || (r.frames ? '還是 iframe' : r.tiles < 3 && !/讀不到資料/.test(r.err) ? '總覽只有 ' + r.tiles + ' 格' : overflow ? '橫向溢出' : '');
      if (ok && r.tiles < 3) why = '（外部資料源連不上，只驗了錯誤畫面）';
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' profile' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：存石規劃（plan.html）。桌機與手機各開一次：要長出卡池列表與總結格子，勾一池天井後總結要反映、走勢圖要有點；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/plan.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__plan && document.querySelectorAll('#list .g').length > 5, null, { timeout: 30000 });
      // 手機的快速抽數是一個下拉（10／50／100／天井／不抽），桌機是一排按鈕；天井（值 c）只有有天井的池才有
      await page.fill('#free', '30000');
      if (mobile) await page.selectOption('#list .g .qsel:has(option[value="c"]) >> nth=0', 'c'); else await page.click('#list .g .btn[data-v="c"] >> nth=0');
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => ({ rows: document.querySelectorAll('#list .g').length, picks: Object.keys(window.__plan.S.picks).length, circles: document.querySelectorAll('#chart circle').length, tiles: document.querySelectorAll('#tiles .tile').length }));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && r.rows > 5 && r.picks === 1 && r.circles === 1 && r.tiles >= 4 && !(mobile && overflow);
      why = errors[0] || (r.rows <= 5 ? '卡池只有 ' + r.rows + ' 池' : r.picks !== 1 ? '勾選沒生效' : r.circles !== 1 ? '走勢圖沒有點' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' plan' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：名片拼圖（namecard.html）。桌機與手機各開一次：餵一張程式畫的平塗測試圖（底色＋矩形＋圓＋三角形），快速品質拆，
// 要拆完、色塊分得出來、圖形都不透明、相似度夠高（平塗圖應該幾乎貼滿）、步驟表與播放器長出來、文字步驟第一行是底色；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/namecard.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.evaluate(() => { try { localStorage.removeItem('sekai-namecard-v1'); } catch (e) {} });
      const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 450; c.height = 200; const x = c.getContext('2d');
        x.fillStyle = '#f2d7e0'; x.fillRect(0, 0, 450, 200); x.fillStyle = '#3f8cff'; x.fillRect(30, 30, 160, 90); x.fillStyle = '#ffd94d'; x.beginPath(); x.arc(320, 110, 60, 0, 7); x.fill();
        x.fillStyle = '#c43d50'; x.beginPath(); x.moveTo(230, 190); x.lineTo(300, 20); x.lineTo(370, 190); x.fill(); return c.toDataURL('image/png').split(',')[1]; });
      await page.setInputFiles('#file', { name: 't.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await page.waitForSelector('#setCard:not([hidden])', { timeout: 10000 });
      await page.selectOption('#q', '1'); await page.fill('#n', '40'); await page.dispatchEvent('#n', 'input');
      // 線稿優先＋畫一筆重點區域（桌機用滑鼠拖）；都在「進階設定」裡，先展開
      await page.click('.nc-adv > summary');
      await page.check('#lineP');
      if (!mobile) { await page.click('#impOpen'); const ic = await page.$('#impCv'); await ic.scrollIntoViewIfNeeded(); const bb = await ic.boundingBox(); await page.mouse.move(bb.x + bb.width * 0.2, bb.y + bb.height * 0.5); await page.mouse.down(); await page.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height * 0.5, { steps: 6 }); await page.mouse.up(); }
      const impTag = await page.textContent('#impTag');
      await page.click('#go');
      await page.waitForFunction(() => window.__namecard && !document.querySelector('#go').disabled && window.__namecard.S.res && window.__namecard.S.res.shapes.length >= 2, null, { timeout: 60000 });
      const r = await page.evaluate(() => { const R = window.__namecard.S.res; return { n: R.shapes.length, sim: R.sim, regions: R.regions, opaque: R.shapes.every(s => s.al === 1), rows: document.querySelectorAll('#tb tr').length, det: document.querySelector('#det').textContent, first: window.__namecard.lines()[1] || '' }; });
      await page.click('#first'); await page.click('#next');
      const k = await page.evaluate(() => window.__namecard.S.k);
      // 文字代碼產生器：半透明 50% → 色碼後面接 80（手機預設收成一列標題，先點開）
      if (mobile) await page.click('#tcCard summary');
      await page.fill('#tcText', 'AB'); await page.fill('#tcAlpha', '50'); await page.dispatchEvent('#tcAlpha', 'input');
      const tc = await page.textContent('#tcOut');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && r.n >= 4 && r.n <= 40 && r.regions >= 4 && r.opaque && r.sim > 93 && r.rows === r.n && /第 \d+ 步/.test(r.det) && /底色/.test(r.first) && k === 2 && /^<#[0-9a-f]{6}80>AB$/.test(tc) && (mobile || impTag === '已畫重點') && !(mobile && overflow);
      why = errors[0] || (r.n < 4 || r.n > 40 ? '圖形數 ' + r.n : r.regions < 4 ? '色塊只分出 ' + r.regions : !r.opaque ? '有半透明圖形' : r.sim <= 93 ? '相似度只有 ' + r.sim : r.rows !== r.n ? '步驟表 ' + r.rows + ' 列' : k !== 2 ? '下一步沒反應' : !mobile && impTag !== '已畫重點' ? '重點區域沒畫上' : !/^<#[0-9a-f]{6}80>AB$/.test(tc) ? '文字代碼是 ' + tc : !/底色/.test(r.first) ? '第一步不是底色' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' namecard' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：摸魚表（ep-calc.html，網址 /ep-calc）。桌機與手機各開一次：曲庫要從 data/ep-songs.js 載進來、排行長出 50 列且每列有難度標籤，
// 第 1 名的差距欄寫「最高」；摸魚優先有結果；單曲查詢 Sage 六個難度、恰好一列粗體最佳；切單人模式數字要變；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/ep-calc.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.evaluate(() => { try { localStorage.removeItem('moyu-state'); } catch (e) {} });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => document.querySelectorAll('#rankBody tr').length >= 50, null, { timeout: 20000 });
      const r = await page.evaluate(() => { const rows = [...document.querySelectorAll('#rankBody tr')];
        return { n: rows.length, badges: rows.every(tr => tr.querySelector('.bd')), top: rows[0].lastElementChild.textContent.trim(), songs: document.querySelector('#docCount').textContent }; });
      await page.click('[data-tab="moyu"]');
      const moyu = await page.evaluate(() => document.querySelectorAll('#moyuBody tr .bd').length);
      await page.click('[data-tab="song"]'); await page.fill('#sq', 'Sage'); await page.waitForTimeout(200);
      const song = await page.evaluate(() => ({ n: document.querySelectorAll('#songBody tr').length, best: document.querySelectorAll('#songBody tr.best').length, ep: document.querySelector('#songBody tr.best td:nth-child(4)').textContent }));
      await page.selectOption('#mode', 'solo'); await page.waitForTimeout(400);
      const solo = await page.evaluate(() => document.querySelector('#songBody tr.best td:nth-child(4)').textContent);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && r.n === 50 && r.badges && r.top === '最高' && +r.songs > 700 && moyu > 0 && song.n >= 5 && song.best === 1 && solo !== song.ep && !(mobile && overflow);
      why = errors[0] || (r.n !== 50 ? '排行 ' + r.n + ' 列' : !r.badges ? '有列沒有難度標籤' : r.top !== '最高' ? '第 1 名差距是 ' + r.top : +r.songs <= 700 ? '曲庫只有 ' + r.songs + ' 首' : !moyu ? '摸魚優先沒結果' : song.n < 5 || song.best !== 1 ? '單曲 ' + song.n + ' 列、最佳 ' + song.best : solo === song.ep ? '切單人數字沒變' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' ep-calc' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：AI 聊天（hi.html）。後端用假的回應：只開放給登入者時要出登入鈕；訪客不用登入就能問，看到剩幾成；串流的回答要畫成表格、回答裡的 HTML 只能是字；
// 平板開著清單轉橫不能鎖死；試用額度用完要出登入鈕、不能再送；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  const cors = { 'access-control-allow-origin': ORIGIN, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };
  const text = '結論 <img src=x onerror=alert(1)>\n\n| a | b |\n|---|---|\n| 1 | 2 |\n', msg = { id: 'm', role: 'assistant', at: 0, parts: [{ t: 'text', text }], files: [], sources: [], state: 'done', cost: 0.01 };
  const sse = [['start', { msg_id: 'm' }], ['step', { i: 0, k: 'search', label: 'x', done: true }], ['text', { d: text }], ['done', msg]].map(([n, d]) => `event: ${n}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    let open = false, me = { ok: true, kind: 'guest', name: '', admin: false, upload: false, max_text: 8000, default_grade: 1, left_pct: 80, reset_at: null, block: null, fit: [1, 2] };
    await ctx.route(/games\.project-sekai-center\.com\/hi\//, (r, req) => {
      const u = new URL(req.url()).pathname, J = (o, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(o) });
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      if (!open) return J({ error: 'not_signed_in', message: '請先登入。' }, 401);
      if (u === '/hi/me') return J(me);
      if (u === '/hi/chars') return J({ chars: [{ key: 'miku', hello: '嗨', asks: ['一', '二', '三', '四'] }] });
      if (u === '/hi/chats') return J(req.method() === 'POST' ? { id: 'c1' } : { chats: [] });
      return r.fulfill({ status: 200, headers: cors, contentType: 'text/event-stream', body: sse });
    });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/hi.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('.login a[href*="/auth/discord?r=%2Fhi"]', { timeout: 15000 });
      open = true; await page.reload(); await page.waitForSelector('.eg button', { timeout: 15000 });
      await page.fill('#text', '測試'); await page.click('#send'); await page.waitForSelector('.a .end', { timeout: 15000 });
      const r = await page.evaluate(() => ({ table: document.querySelectorAll('.a td').length, img: document.querySelectorAll('.a img').length, use: document.querySelector('#use').textContent, hello: document.querySelector('#hello').textContent, over: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }));
      if (mobile) { await page.setViewportSize({ width: 820, height: 1100 }); await page.click('#menu'); await page.setViewportSize({ width: 1180, height: 820 }); await page.waitForTimeout(300); }
      const stuck = await page.evaluate(() => document.querySelector('#main').hasAttribute('inert'));
      if (mobile) await page.setViewportSize({ width: 390, height: 844 });
      me = { ...me, left_pct: 0, block: 'cap_guest', block_message: 'x', block_reset: null }; await page.reload(); await page.waitForSelector('#limB', { timeout: 15000 });
      await page.fill('#text', '再問'); const off = await page.isDisabled('#send');
      why = errors[0] || (stuck ? '轉橫後主畫面按不動' : !off ? '額度用完還能送' : r.table !== 2 ? '表格沒畫出來' : r.img ? '回答裡的 HTML 變成標籤' : r.hello !== '嗨' ? '招呼沒換成角色的' : r.use !== '剩約 80%' ? '用量顯示 ' + r.use : r.over ? '橫向溢出' : ''); ok = !why;
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' hi' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：菜根機器人展示（botdemo.html）。帶 ?t=20 開：開場畫面要寫「從 0:20 開始」；按播放後時間要往前走、從 20 秒附近開始；
// 暫停後點章節「共跑」要跳到那一段；分享按鈕要出「已複製」提示、連結帶 t=；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/botdemo.html?t=20', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__demo, null, { timeout: 15000 });
      const hint = await page.textContent('#startHint');
      await page.click('#bigPlay'); await page.waitForTimeout(1200);
      const t1 = await page.evaluate(() => window.__demo.t);
      await page.click('#pp');
      const coop = await page.$$eval('.chb', bs => bs.findIndex(b => b.textContent === '共跑'));
      await page.click('.chb >> nth=' + coop); await page.waitForTimeout(300);
      const t2 = await page.evaluate(() => window.__demo.t), cap = await page.evaluate(() => document.querySelector('.tag .t').textContent);
      await page.click('#pp'); await page.waitForTimeout(400); await page.click('#pp');
      await page.click('#sh'); await page.waitForTimeout(300);
      const toast = await page.textContent('#toast');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && /0:20/.test(hint) && t1 > 20.5 && t1 < 23 && t2 > 55 && t2 < 60 && cap === '共跑' && /已複製/.test(toast) && !(mobile && overflow);
      why = errors[0] || (!/0:20/.test(hint) ? '開場沒寫起始時間：' + hint : !(t1 > 20.5 && t1 < 23) ? '播放時間不對：' + t1 : !(t2 > 55 && t2 < 60) ? '章節沒跳到共跑：' + t2 : cap !== '共跑' ? '章節標題是 ' + cap : !/已複製/.test(toast) ? '分享沒反應：' + toast : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' botdemo' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：SEKAI 二選一（pick.html）。桌機與手機各跑一次快速版：上一題要退回一步；六關都要選出冠軍、進結果頁；
// 結果頁有六列、紀念卡畫得出來；分享連結（?r=）打開要看得到朋友的結果；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ reducedMotion: 'reduce', ...(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }) });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/pick.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.evaluate(() => { try { localStorage.removeItem('sekai-pick-v1'); } catch (e) {} });
      await page.waitForSelector('#go', { timeout: 15000 }); await page.click('#go');
      await page.waitForSelector('.hit[data-side]');
      await page.click('.hit[data-side="0"]'); await page.waitForTimeout(150);
      await page.click('.hit[data-side="1"]'); await page.waitForTimeout(150);
      const d1 = await page.evaluate(() => window.__pick.S.b.done);
      await page.click('#undo'); await page.waitForTimeout(150);
      const d2 = await page.evaluate(() => window.__pick.S.b.done);
      let n = 0;
      for (let k = 0; k < 300; k++) {
        const v = await page.evaluate(() => window.__pick.S && window.__pick.S.view);
        if (v === 'result') break;
        if (v === 'inter') { await page.click('#next'); await page.waitForTimeout(120); continue; }
        if (v !== 'play' || !(await page.$('.hit[data-side]'))) { await page.waitForTimeout(200); continue; }
        await page.click('.hit[data-side="' + (n % 2) + '"]'); n++; await page.waitForTimeout(90);
      }
      const res = await page.evaluate(() => Object.keys((window.__pick.S || {}).res || {}).length);
      await page.waitForSelector('#cats .cat', { timeout: 10000 });
      const rows = await page.$$eval('#cats .cat', x => x.length);
      await page.waitForFunction(() => document.querySelector('#wait') && document.querySelector('#wait').hidden, null, { timeout: 30000 });
      await page.click('#share'); await page.waitForTimeout(300);
      const toast = await page.textContent('#toast');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      const share = await page.evaluate(() => { const v = document.querySelector('#toast').textContent; return /pick\?r=/.test(v) ? v : null; }) || await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
      let shared = 0;
      const code = String(share || '').split('r=')[1];
      if (code) { await page.goto(ORIGIN + '/pick.html?r=' + code, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('#cats .cat', { timeout: 20000 }); shared = await page.$$eval('#cats .cat', x => x.length); }
      ok = !errors.length && d1 === 2 && d2 === 1 && res === 6 && rows === 6 && /已複製|pick\?r=/.test(toast) && (!code || shared >= 3) && !(mobile && overflow);
      why = errors[0] || (d1 !== 2 || d2 !== 1 ? '上一題沒退回：' + d1 + '→' + d2 : res !== 6 ? '只完成 ' + res + ' 關' : rows !== 6 ? '結果頁列數 ' + rows : !/已複製|pick\?r=/.test(toast) ? '分享沒反應：' + toast : code && shared < 3 ? '分享頁只有 ' + shared + ' 列' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.replace(/\s*\n\s*/g, ' ｜ ').slice(0, 600); }   // Playwright 的呼叫紀錄（被誰擋住、不穩定、被移除）要整段留著才查得到原因
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' pick' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：說明書閱讀器（manual.html）。桌機與手機各開一次：四份文件（三份說明書＋排班論文）都在、#sched-s4-6 直達那一節且目次亮對、
// 章節交互參照與站內頁面連結存在、搜尋有標記且 Esc 清掉、跨文件連結會切換說明書；不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/manual.html#sched-s4-6', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__manual && window.__manual.cur === 'sched', null, { timeout: 30000 });
      await page.waitForTimeout(500);
      const r = await page.evaluate(() => ({
        docs: document.querySelectorAll('article.paper').length,
        roster: !!document.getElementById('roster-s5-4') && document.querySelectorAll('#doc-roster .fig svg').length >= 7,
        top: Math.round(document.getElementById('sched-s4-6').getBoundingClientRect().top),
        toc: ((document.querySelector('.toc-list a.on') || {}).textContent || ''),
        xref: document.querySelectorAll('a.xref').length, xpage: document.querySelectorAll('a.xpage').length,
      }));
      await page.evaluate(() => window.__manual.search('鎖定'));
      const marks = await page.evaluate(() => document.querySelectorAll('#doc-sched mark').length);
      await page.evaluate(() => window.__manual.search(''));
      const left = await page.evaluate(() => document.querySelectorAll('mark').length);
      await page.evaluate(() => { location.hash = 'site'; });
      await page.waitForFunction(() => window.__manual.cur === 'site', null, { timeout: 5000 });
      await page.evaluate(() => document.querySelector('#doc-site a.xdoc').click());
      await page.waitForFunction(() => window.__manual.cur === 'sched', null, { timeout: 5000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && r.docs === 4 && r.roster && r.top >= 0 && r.top < 200 && r.toc.indexOf('4.6') === 0 && r.xref > 5 && r.xpage > 50 && marks > 3 && left === 0 && !overflow;
      why = errors[0] || (r.docs !== 4 ? '說明書只有 ' + r.docs + ' 份' : !r.roster ? '排班論文缺章節或圖' : !(r.top >= 0 && r.top < 200) ? '#sched-s4-6 沒有捲到（top ' + r.top + '）' : r.toc.indexOf('4.6') !== 0 ? '目次亮的是「' + r.toc + '」' : r.xref <= 5 || r.xpage <= 50 ? '自動連結太少（' + r.xref + '／' + r.xpage + '）' : marks <= 3 ? '搜尋沒有標記' : left ? '清除搜尋後還有標記' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' manual' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 主站內嵌的獨立頁（?page=mystudio／plan／namecard → iframe ?embed=1）：高度要收斂。
// 帳號分析（page=profile）已搬進主站、不再用 iframe（#409），改由上面「帳號分析」那段測。
// 以前 html{height:100%} + 回報 documentElement.scrollHeight（永遠 ≥ 視窗高）+ 外層 +8px，回報一次長一次，幾秒就長到幾萬 px。
// 桌機開一次。等的是「條件」不是固定秒數：iframe 一開始是模板給的佔位高度（86vh≈774px／帳號分析 420px），
// 裡面的頁面載完資料、第一次回報高度（外層掛上 data-sized）之前量到的只是佔位，CI 機器慢時第一次量到佔位、
// 第二次量到真高度就誤判成「不收斂」。所以先等到收過回報、而且連續 2 秒高度不變（最多 45 秒，一直長就逾時＝不收斂），
// 再隔 2.5 秒量一次，兩次差不能超過 40px（存石規劃本來就七千多 px，所以只看有沒有繼續長）。
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} });
  await routeMdb(ctx);
  for (const pg of ['mystudio', 'plan', 'namecard']) {
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(BASE + '?page=' + pg, { waitUntil: 'domcontentloaded', timeout: 30000 });
      const id = pg + 'Frame';
      await page.waitForFunction(([id, min]) => {
        const f = document.getElementById(id), w = window.__embedSettle || (window.__embedSettle = { h: -1, t: 0 });
        if (!f || !f.dataset.sized || f.offsetHeight <= min) return false;
        const now = performance.now();
        if (f.offsetHeight !== w.h) { w.h = f.offsetHeight; w.t = now; return false; }
        return now - w.t >= 2000;
      }, [id, 540], { timeout: 45000, polling: 250 });
      const h1 = await page.evaluate(id => document.getElementById(id).offsetHeight, id);
      await page.waitForTimeout(2500);
      const h2 = await page.evaluate(id => document.getElementById(id).offsetHeight, id);
      ok = !errors.length && Math.abs(h2 - h1) <= 40; why = errors[0] || (ok ? '' : 'iframe 高度不收斂：' + h1 + ' → ' + h2);
    } catch (e) { why = /Timeout/.test(e.message) ? '45 秒內高度沒有穩定 2 秒（一直在長，或裡面的頁面沒回報高度）' : e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' desktop embed-' + pg + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await page.close();
  }
  await ctx.close();
}

// 獨立頁：衝榜劇場（theater.html）。資料來自 games.project-sekai-center.com 的逐局追蹤器；
// 桌機＋手機各開一次，要載到局數、面板要長出統計、不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/theater.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__theater && window.__theater.G.n > 0 && document.querySelector('#loading').hidden, null, { timeout: 90000 });
      // 手機的此刻面板預設收起（開著會蓋住脈動牆），先按面板鈕打開再看統計
      if (mobile && await page.getAttribute('#panelBtn', 'aria-pressed') === 'false') await page.click('#panelBtn');
      await page.waitForTimeout(600);
      const txt = await page.evaluate(() => document.querySelector('#panel').innerText);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && /局數/.test(txt) && !(mobile && overflow);
      why = errors[0] || (!/局數/.test(txt) ? '面板沒有統計' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' theater' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：SEKAI 聲紋（soundprint.html）。指定一首歌（?s=1），音源來自 sekai.best 鏡像、全曲 FFT 在瀏覽器的 Worker 裡算；
// 桌機＋手機各開一次，要算完（S.cur 長出來）、分析卡要有調性、不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/soundprint.html?s=1', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__soundprint && window.__soundprint.S.cur && !window.__soundprint.S.loading, null, { timeout: 120000 });
      await page.waitForTimeout(600);
      const txt = await page.evaluate(() => document.querySelector('#panel').textContent);   // 手機版分析卡預設收起（visibility:hidden），innerText 會是空的
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      ok = !errors.length && /調性/.test(txt) && !(mobile && overflow);
      why = errors[0] || (!/調性/.test(txt) ? '分析卡沒有讀數' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' soundprint' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 獨立頁：迴響之境（echoes.html）。純前端小遊戲，不連任何外部資料；開場輸入名字後要長出 HUD，
// 再開一趟遠征、踩幾步、把每一頁都切過一次，不能有 JS 錯誤、手機不能橫向溢出。
{
  const ORIGIN = new URL(BASE).origin;
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let ok = false, why = '';
    try {
      await page.goto(ORIGIN + '/echoes.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#intro-go', { timeout: 15000 });
      await page.click('#intro-go');
      await page.waitForFunction(() => window.__echoes && /LV 1/.test(document.querySelector('#hud').innerText), null, { timeout: 15000 });
      await page.evaluate(() => { const S = window.__echoes.S(); S.loc = 'ln'; S.set.calm = true; window.__echoes.go('exp'); });
      await page.waitForSelector('[data-act=runStart]', { timeout: 10000 });
      await page.click('[data-act=runStart]');
      await page.waitForSelector('#tunnel', { timeout: 10000 });
      for (let i = 0; i < 6; i++) { await page.evaluate(() => { const E = window.__echoes.Exp; if (!E.battle && !document.querySelector('#modal.on')) E.fwd(); }); await page.waitForTimeout(150); }
      let overflow = false;
      for (const v of ['core', 'map', 'gather', 'work', 'bag', 'market', 'press', 'rec', 'sys']) {
        await page.evaluate(v => { document.querySelector('#modal').classList.remove('on'); window.__echoes.go(v); }, v); await page.waitForTimeout(350);
        overflow = overflow || await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      }
      const st = await page.evaluate(() => window.__echoes.S().st.steps);
      ok = !errors.length && st > 0 && !(mobile && overflow);
      why = errors[0] || (!(st > 0) ? '沒有走出任何一步' : overflow ? '橫向溢出' : '');
    } catch (e) { why = e.message.slice(0, 120); }
    console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' echoes' + (why ? ' — ' + why : ''));
    if (!ok) fail++;
    await ctx.close();
  }
}

// 站內製作工具：追加圖（?page=songcard）與譜面預覽（?page=chart），程式在 js/maker.js 進頁才載。
// 追加圖按「填入範例」後曲名那一列要出現白字；譜面按「看範例譜面」要畫出點擊（藍）、長條（綠）、滑鍵（粉）三種顏色；
// 重畫走 requestAnimationFrame、字型載完還會再畫，所以直接等像素，不數重畫次數。不能有 JS 錯誤、手機不能橫向溢出。
{
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: mobile, hasTouch: mobile });
    await ctx.addInitScript(() => { try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} });
    await routeMdb(ctx);
    for (const which of ['songcard', 'chart']) {
      const page = await ctx.newPage(); const errors = [];
      page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
      let ok = false, why = '';
      try {
        await page.goto(BASE + '?page=' + which, { waitUntil: 'domcontentloaded', timeout: 30000 });
        if (which === 'songcard') {
          await page.waitForSelector('#mk-sc-sample', { timeout: 30000 });
          await page.click('#mk-sc-sample');
          const litPx = () => { const c = document.getElementById('mk-sc-cv'); if (!c) return 0; const d = c.getContext('2d').getImageData(812, 237, 520, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 225 && d[i + 1] > 225 && d[i + 2] > 225) n++; return n; };
          await page.waitForFunction(fn => (0, eval)(fn)() > 20, litPx.toString(), { timeout: 20000 }).catch(() => {});
          const lit = await page.evaluate(fn => (0, eval)(fn)(), litPx.toString());
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
          ok = !errors.length && lit > 20 && !(mobile && overflow);
          why = errors[0] || (!(lit > 20) ? '預覽圖沒畫出曲名' : overflow ? '橫向溢出' : '');
        } else {
          await page.waitForSelector('#mk-cp-demo', { timeout: 30000 });
          await page.click('#mk-cp-demo');
          const countPx = () => { const c = document.getElementById('mk-cp-cv'); if (!c) return { tap: 0, slide: 0, flick: 0 }; const img = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let tap = 0, slide = 0, flick = 0; for (let i = 0; i < img.length; i += 16) { const r = img[i], g = img[i + 1], b = img[i + 2]; if (Math.abs(r - 63) < 25 && Math.abs(g - 200) < 25 && Math.abs(b - 255) < 25) tap++; if (Math.abs(r - 91) < 25 && Math.abs(g - 227) < 25 && Math.abs(b - 139) < 25) slide++; if (Math.abs(r - 255) < 20 && Math.abs(g - 107) < 25 && Math.abs(b - 157) < 25) flick++; } return { tap, slide, flick }; };
          await page.waitForFunction(fn => { const d = (0, eval)(fn)(); return d.tap > 30 && d.slide > 30 && d.flick > 10; }, countPx.toString(), { timeout: 20000 }).catch(() => {});
          const d = await page.evaluate(fn => (0, eval)(fn)(), countPx.toString());
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
          const painted = d.tap > 30 && d.slide > 30 && d.flick > 10;
          ok = !errors.length && painted && !(mobile && overflow);
          why = errors[0] || (!painted ? '範例譜面沒畫出三種音符 ' + JSON.stringify(d) : overflow ? '橫向溢出' : '');
        }
      } catch (e) { why = e.message.slice(0, 120); }
      console.log((ok ? 'ok  ' : 'FAIL') + ' ' + (mobile ? 'mobile ' : 'desktop') + ' ' + which + ' (in-app)' + (why ? ' — ' + why : ''));
      if (!ok) fail++;
      await page.close();
    }
    await ctx.close();
  }
}

// 私車／登入回歸（用 ?carmock= 本機假後端；只在 localhost／127.0.0.1 生效）
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} });
  const txt = page => page.evaluate(() => document.body.innerText);
  const run = async (name, fn) => {
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
    let why = '';
    try { why = (await fn(page)) || ''; } catch (e) { why = e.message.slice(0, 160); }
    if (!why && errors.length) why = errors[0];
    console.log((why ? 'FAIL' : 'ok  ') + ' car-auth ' + name + (why ? ' — ' + why : ''));
    if (why) fail++;
    await page.close();
  };
  // 1) 已登入但機器人拒絕簽章（401 bad_signature）：不能叫人再登入一次，要顯示驗證失敗
  await run('401 非 need_login 不顯示登入卡', async page => {
    await page.goto(BASE + '?page=car&carmock=badsig', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /驗證失敗/.test(document.body.innerText), null, { timeout: 30000 });
    const t = await txt(page);
    if (/登入以使用私車排班/.test(t)) return '出現登入卡';
  });
  // 1b) 真的沒登入（need_login）仍然要顯示登入卡
  await run('need_login 顯示登入卡', async page => {
    await page.goto(BASE + '?page=car&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /登入以使用私車排班/.test(document.body.innerText), null, { timeout: 30000 });
  });
  // 2) Discord 綁定失敗帶回 ?auth_error=discord_taken：要有提示，網址參數要拿掉
  await run('auth_error=discord_taken 顯示提示', async page => {
    await page.goto(BASE + '?page=account&carmock=member&auth_error=discord_taken', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /這個 Discord 已綁在另一個網站帳號上/.test(document.body.innerText), null, { timeout: 30000 });
    if (/auth_error/.test(page.url())) return '網址還留著 auth_error：' + page.url();
  });
  // 3) 登入卡不能宣稱 Discord 可以重設密碼（Worker 沒有這條路）
  await run('忘記密碼說明只提 QQ', async page => {
    await page.goto(BASE + '?page=account&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /忘記密碼/.test(document.body.innerText), null, { timeout: 30000 });
    if (/QQ 或 Discord 重新證明/.test(await txt(page))) return '仍寫著可用 Discord 重設';
  });
  // 4) QQ 重設密碼成功後 Worker 已經發了登入 cookie：頁面要直接變成已登入，不能再叫人登入
  await run('重設密碼後直接登入', async page => {
    await page.goto(BASE + '?page=car&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /登入以使用私車排班/.test(document.body.innerText), null, { timeout: 30000 });
    await page.getByRole('button', { name: '忘記密碼' }).first().click();
    await page.fill('input[data-k="lgUser"]', 'demo');
    await page.getByRole('button', { name: '用 QQ 驗證身分' }).click();
    await page.waitForSelector('input[data-k="lgNewPass"]', { timeout: 20000 });
    await page.fill('input[data-k="lgNewPass"]', 'newpassword1');
    await page.getByRole('button', { name: '設定新密碼' }).click();
    await page.waitForFunction(() => /密碼已重設，已登入/.test(document.body.innerText), null, { timeout: 20000 });
    await page.waitForFunction(() => !/登入以使用私車排班/.test(document.body.innerText), null, { timeout: 20000 });
  });
  // 5) QQ 驗證碼兩段式：畫面要說明確認碼；QQ 送出碼後顯示「QQ「n」已送出碼」
  await run('QQ 兩段式確認碼提示', async page => {
    await page.goto(BASE + '?page=car&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /登入以使用私車排班/.test(document.body.innerText), null, { timeout: 30000 });
    await page.getByRole('button', { name: '忘記密碼' }).first().click();
    await page.fill('input[data-k="lgUser"]', 'demo');
    await page.getByRole('button', { name: '用 QQ 驗證身分' }).click();
    await page.waitForFunction(() => /再傳一次「\/网页 確認碼」/.test(document.body.innerText), null, { timeout: 20000 });
    await page.waitForFunction(() => /QQ「測試 QQ」已送出碼，請在 QQ 送出/.test(document.body.innerText), null, { timeout: 20000 });
    await page.waitForSelector('input[data-k="lgNewPass"]', { timeout: 20000 });
  });
  // 6) 驗證碼作廢（status:'fail'）：顯示 Worker 的 message，一鍵重新拿碼
  await run('QQ 作廢顯示原因並可重拿', async page => {
    await page.goto(BASE + '?page=car&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /登入以使用私車排班/.test(document.body.innerText), null, { timeout: 30000 });
    await page.getByRole('button', { name: '忘記密碼' }).first().click();
    await page.fill('input[data-k="lgUser"]', 'contested');
    await page.getByRole('button', { name: '用 QQ 驗證身分' }).click();
    await page.waitForFunction(() => /這組碼已作廢/.test(document.body.innerText), null, { timeout: 20000 });
    await page.getByRole('button', { name: '重新取得驗證碼' }).click();
    await page.waitForFunction(() => /再傳一次「\/网页 確認碼」/.test(document.body.innerText) && !/這組碼已作廢/.test(document.body.innerText), null, { timeout: 20000 });
  });
  // 7) 註冊碼作廢（帳號名被搶）：重拿時回到登入卡、密碼放回去、顯示原因
  await run('QQ 註冊帳號名被搶', async page => {
    await page.goto(BASE + '?page=car&carmock=out', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /登入以使用私車排班/.test(document.body.innerText), null, { timeout: 30000 });
    await page.getByRole('button', { name: 'QQ 車隊？用 QQ 註冊' }).first().click();
    await page.fill('input[data-k="lgUser"]', 'taken');
    await page.fill('input[data-k="lgPass"]', 'password123');
    await page.getByRole('button', { name: '取得 QQ 驗證碼' }).click();
    await page.waitForFunction(() => /帳號名剛剛被別人註冊了/.test(document.body.innerText), null, { timeout: 20000 });
    await page.getByRole('button', { name: '重新取得驗證碼' }).click();
    await page.waitForFunction(() => !/再傳一次「\/网页 確認碼」/.test(document.body.innerText), null, { timeout: 20000 });
    if ((await page.inputValue('input[data-k="lgPass"]')) !== 'password123') return '密碼沒有放回欄位';
    if (!/帳號名剛剛被別人註冊了/.test(await txt(page))) return '登入卡沒有顯示原因';
  });
  // 8) 機器人還沒更新（bot_not_updated）：顯示說明文字，不顯示錯誤代碼
  await run('bot_not_updated 顯示說明', async page => {
    await page.goto(BASE + '?page=car&carmock=botold', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /車隊機器人還沒更新到支援這個功能的版本/.test(document.body.innerText), null, { timeout: 30000 });
    if (/bot_not_updated/.test(await txt(page))) return '畫面出現錯誤代碼';
    if (!/請站長確認機器人與通道/.test(await txt(page))) return '沒有說明是機器人主機那邊的問題';
  });
  // 機器人前面的通道回錯誤頁（Cloudflare 530）、機器人逾時：分開說明、附狀態碼、留重試，不出現錯誤代碼
  await run('bot_gateway_error／bot_timeout 分開說明', async page => {
    await page.goto(BASE + '?page=car&carmock=gw530', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /通道或主機回了錯誤頁（HTTP 530）/.test(document.body.innerText), null, { timeout: 30000 });
    let t = await txt(page);
    if (/bot_gateway_error|格式不正確/.test(t)) return '530 被說成格式不正確或出現代碼';
    if (!/請站長確認機器人與通道/.test(t)) return '沒有說明是機器人主機那邊的問題';
    if (!(await page.$('button:has-text("重試")'))) return '沒有重試按鈕';
    await page.evaluate(() => sessionStorage.setItem('sekai-carmock', 'timeout'));
    await page.goto(BASE + '?page=car&carmock=timeout', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => /超過 20 秒沒有回應（逾時）/.test(document.body.innerText), null, { timeout: 30000 });
    t = await txt(page);
    if (/bot_timeout/.test(t)) return '畫面出現錯誤代碼';
  });
  // QQ 車隊群名：沒取名的自動編號（分得出兩隊）、不外露 qqg_ 代碼；管理員取名後切換清單立刻變新名字
  await run('QQ 車隊群名', async page => {
    await page.addInitScript(() => { try { localStorage.setItem('sekai-car-guide-hide', '1'); } catch (e) {} });
    await page.goto(BASE + '?page=car&carmock=qqadmin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('button:has-text("設定群名")', { timeout: 30000 });
    const opts = async () => { await page.click('button:has-text("切換車隊")'); const n = await page.$$eval('[role=listbox][aria-label="切換車隊"] [role=option]', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())); await page.click('button:has-text("切換車隊")'); return n; };
    const before = await opts();
    if (before.length !== 2 || before[0] === before[1]) return '兩個 QQ 車隊名字一樣：' + before.join(' / ');
    if (/qqg_/.test(await txt(page))) return '畫面出現 qqg_ 代碼';
    await page.click('button:has-text("設定群名")');
    await page.fill('#carGNameIn', '台服一車');
    await page.click('button:has-text("儲存")');
    await page.waitForFunction(() => /台服一車/.test(document.body.innerText), null, { timeout: 10000 });
    const after = await opts();
    if (!after.some(n => n.startsWith('台服一車'))) return '取名後切換清單沒有新名字：' + after.join(' / ');
    if (!(await page.$('button:has-text("改群名")'))) return '取過名字後按鈕沒變成「改群名」';
  });
  // 設定引導：以前只有程式沒有模板（按鈕與遮罩都不存在，state 卻偷偷被設起來）。按鈕要在、打開要有卡片、Esc 關掉後焦點回到按鈕
  await run('設定引導開得起來', async page => {
    await page.addInitScript(() => { try { localStorage.setItem('sekai-car-guide-hide', '1'); } catch (e) {} });
    await page.goto(BASE + '?page=car&carmock=admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('[data-car-guide="btn"]', { timeout: 30000 });
    await page.click('[data-car-guide="btn"]');
    await page.waitForSelector('#carGuideCard', { timeout: 10000 });
    await page.click('#carGuideCard button.pri');
    await page.waitForFunction(() => { const c = document.querySelector('#carGuideCard'); return c && c.dataset.step === '1' && c.dataset.pending === '0'; }, null, { timeout: 10000 });
    // 洞從上一步的位置用 0.45 秒動畫移過來（第一步沒有目標＝0x0），剛切步時量到的可能還是 0：等動畫跑完再判斷
    const hole = await page.waitForFunction(() => { const b = document.querySelector('#carGuideCard').previousElementSibling.getBoundingClientRect(); return b.width * b.height > 0; }, null, { timeout: 3000 }).then(() => true, () => false);
    if (!hole) return '第二步沒有框住分頁籤（找不到目標）';
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#carGuideCard'), null, { timeout: 5000 });
  });
  // 座位彈窗：主要按鈕不能超出彈窗（以前下拉不肯縮，「排入」被切掉一半）；游標直接在名字欄；排完焦點回到那個座位
  await run('座位彈窗排人', async page => {
    await page.addInitScript(() => { try { localStorage.setItem('sekai-car-guide-hide', '1'); } catch (e) {} });
    await page.goto(BASE + '?page=car&carmock=admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('.car-empty', { timeout: 30000 });
    if (/點此/.test(await page.$eval('.car-empty', e => e.textContent))) return '空位的字太長，桌機會折成兩行';
    await page.click('.car-empty');
    await page.waitForSelector('.car-pop .car-mini.pri', { timeout: 10000 });
    const over = await page.evaluate(() => document.querySelector('.car-pop .car-mini.pri').getBoundingClientRect().right - document.querySelector('.car-pop').getBoundingClientRect().right);
    if (over > 0) return '「排入」超出彈窗 ' + Math.round(over) + 'px';
    await page.waitForFunction(() => document.activeElement && document.activeElement.matches('.car-pop input.car-in'), null, { timeout: 5000 });
    await page.keyboard.type('胖虎'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.car-pop') && document.activeElement && document.activeElement.matches('.car-name') && /胖虎/.test(document.activeElement.textContent), null, { timeout: 10000 });
  });
  // 手機：設定的開關維持 46×28（以前被觸控 44px 規則撐成圓球）、座位上的標記不被撐成 44px 方塊
  {
    const mctx = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    await mctx.addInitScript(() => { try { localStorage.setItem('sekai-guide-hide', '1'); localStorage.setItem('sekai-car-guide-hide', '1'); } catch (e) {} });
    const page = await mctx.newPage(); let why = '';
    try {
      await page.goto(BASE + '?page=car&carmock=admin&carTab=settings', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('[data-sec="settings"] button[aria-expanded]', { timeout: 30000 });
      await page.evaluate(() => document.querySelectorAll('[data-sec="settings"] button[aria-expanded="false"]').forEach(b => b.click()));
      await page.waitForSelector('button.ui-sw', { timeout: 10000 });
      const sw = await page.$eval('button.ui-sw', e => { const b = e.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height); });
      if (sw !== '46x28') why = '開關被撐成 ' + sw;
      await page.goto(BASE + '?page=car&carmock=admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForSelector('#carPg button.car-tag', { timeout: 30000 });
      const tg = await page.$eval('#carPg button.car-tag', e => Math.round(e.getBoundingClientRect().height));
      if (!why && tg > 30) why = '座位標記高 ' + tg + 'px';
    } catch (e) { why = e.message.slice(0, 160); }
    console.log((why ? 'FAIL' : 'ok  ') + ' car-auth 手機開關與標記大小' + (why ? ' — ' + why : ''));
    if (why) fail++;
    await mctx.close();
  }
  await ctx.close();
}
await browser.close();
process.exit(fail ? 1 : 0);
