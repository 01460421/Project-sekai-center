// 機器人管理頁（page=botadm）的瀏覽器測試：用 ?carmock= 本機假後端（tests/car-mock.js → tests/botadm-mock.js），只在 localhost／127.0.0.1 生效。
// 測：沒登入的卡、站長看得到兩個機器人與全部伺服器、機器人狀態卡與封鎖；一般管理員只看到自己的伺服器、沒有狀態卡與封鎖；
//     開關與文字設定存得進去（重新整理後還在）；確認按鈕要打對名稱或 ID 末 6 碼才能按；清除後可以復原；
//     沒權限、機器人沒更新、沒設定、連不上、操作太頻繁的畫面；菜根的「開啟車隊頁面的設定」網址；手機 360 px 進詳情再按返回；畫面上沒有彩色表情符號。
// 本機：python3 -m http.server 8765 之後 node tests/botadm.mjs（需要 playwright 或 playwright-core + Chromium）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765/app.html';
const launch = { headless: true, args: ['--no-sandbox'] };
if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
const T = 20000;
let fail = 0;

/* 每個案例開一個新分頁（sessionStorage 各自一份：假後端的資料、模式開關互不影響）。flag＝tests/botadm-mock.js 的狀況開關 */
async function run(name, fn, { mobile = false, flag = '' } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(f => { try { localStorage.setItem('sekai-guide-hide', '1'); if (!sessionStorage.getItem('ba-t')) { sessionStorage.setItem('ba-t', '1'); sessionStorage.removeItem('sekai-mockBAdb'); } globalThis.__mockBA = f; } catch (e) {} }, flag);
  await ctx.route(/cdn\.discordapp\.com/, r => r.abort());   // 伺服器圖示：測試不連外
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
  let why = '';
  try { why = (await fn(page)) || ''; } catch (e) { why = e.message.split('\n')[0].slice(0, 200); }
  if (!why && errors.length) why = 'JS 錯誤：' + errors[0];
  console.log((why ? 'FAIL' : 'ok  ') + ' botadm ' + name + (why ? ' — ' + why : ''));
  if (why) fail++;
  await ctx.close();
}
const open = (page, mode, extra = '') => page.goto(BASE + '?page=botadm&carmock=' + mode + extra, { waitUntil: 'domcontentloaded', timeout: 30000 });
const txt = page => page.evaluate(() => (document.querySelector('#baPg') || document.body).innerText);
const waitText = (page, re, timeout = T) => page.waitForFunction(r => new RegExp(r).test((document.querySelector('#baPg') || document.body).innerText), re.source, { timeout });
const rows = page => page.$$eval('#baPg .ba-row[data-g]', a => a.map(x => x.dataset.g));
const openGuild = async (page, gid) => { await page.click(`#baPg .ba-row[data-g="${gid}"]`); await waitText(page, /‹ 伺服器列表/); };
const tab = async (page, name) => { await page.click(`#baPg [role="tab"]:text-is("${name}")`); };
const toast = (page, re) => page.waitForFunction(r => [...document.querySelectorAll('.toast,[class*="toast"]')].some(x => new RegExp(r).test(x.innerText)) || new RegExp(r).test(document.body.innerText), re.source, { timeout: T });
// 彩色表情（★☆✓✕♪ 這類文字符號可以）
const EMO = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{2604}\u{2606}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{FE0F}]/u;

await run('沒登入顯示登入卡', async page => {
  await open(page, 'out');
  await waitText(page, /請先登入/);
  if (!(await page.$('#baPg button[data-p="account"]'))) return '沒有登入按鈕';
});

await run('站長：兩個機器人、全部伺服器、狀態卡、封鎖', async page => {
  await open(page, 'owner');
  await waitText(page, /機器人狀態/);
  await page.waitForSelector('#baPg .ba-row[data-g="444444"]', { timeout: T });
  const t = await txt(page);
  if (!/SEKAI 伺服器機器人/.test(t) || !/菜根機器人/.test(t)) return '少了機器人切換';
  const g = await rows(page);
  for (const x of ['111111', '222222', '333333', '444444']) if (!g.includes(x)) return '清單少了 ' + x + '（' + g.join(',') + '）';
  if (!/封鎖名單/.test(t) || !/已清除的資料/.test(t)) return '少了封鎖名單或已清除的資料';
  if (EMO.test(t)) return '畫面上有彩色表情：' + (t.match(EMO) || [])[0];
  await openGuild(page, '111111'); await tab(page, '管理');
  await page.waitForSelector('#baPg [data-a="block"]', { timeout: T });
  // 菜根：站長看得到全部（含 QQ 群）
  await page.click('#baPg button:text-is("‹ 伺服器列表")'); await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
  await page.click('#baPg [role="tab"][data-v="caigen"]');
  await page.waitForSelector('#baPg .ba-row[data-g="qqg_MOCKQQ01"]', { timeout: T });
});

await run('一般管理員：只有 111、沒有狀態卡、沒有封鎖', async page => {
  await open(page, 'admin');
  await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
  const g = await rows(page);
  if (g.join(',') !== '111111') return '清單應該只有 111111：' + g.join(',');
  if (/機器人狀態/.test(await txt(page))) return '一般管理員看到機器人狀態卡';
  await openGuild(page, '111111'); await tab(page, '管理');
  await page.waitForSelector('#baPg [data-a="clear"]', { timeout: T });
  if (await page.$('#baPg [data-a="block"]')) return '一般管理員看到封鎖按鈕';
  if (!(await page.$('#baPg [data-a="leave"]'))) return '少了「讓機器人離開」';
});

await run('開關與文字設定存得進去（重新整理後還在）', async page => {
  await open(page, 'admin', '&bb=sekai&bg=111111&bt=set');
  const sw = '#baPg .ui-sw[data-k="xp"]';
  await page.waitForSelector(sw, { timeout: T });
  if (await page.getAttribute(sw, 'aria-checked') !== 'true') return '聊天經驗值一開始應該是開';
  await page.click(sw);
  await page.waitForFunction(s => document.querySelector(s).getAttribute('aria-checked') === 'false', sw, { timeout: T });
  await toast(page, /已儲存「聊天經驗值」/);
  const inp = '#baPg input.car-in[data-k="currency"]';
  await page.fill(inp, '金幣');
  await page.click('#baPg button.car-mini[data-k="currency"]');
  await toast(page, /已儲存「貨幣名稱」/);
  // 重新開一次同一頁（不用 reload：本機的 ?page= 網址在第一次同步後會被換成路徑形式，靜態伺服器重新整理會 404）；假後端的資料在 sessionStorage
  await open(page, 'admin', '&bb=sekai&bg=111111&bt=set');
  await page.waitForSelector(sw, { timeout: T });
  if (await page.getAttribute(sw, 'aria-checked') !== 'false') return '重新整理後開關又變回開';
  if (await page.inputValue(inp) !== '金幣') return '重新整理後貨幣名稱不是「金幣」：' + await page.inputValue(inp);
});

await run('確認：打對名稱或末 6 碼才能按；清除後可以復原', async page => {
  await open(page, 'admin', '&bb=sekai&bg=111111&bt=mng');
  await page.waitForSelector('#baPg [data-a="clear"]', { timeout: T });
  await page.click('#baPg [data-a="clear"]');
  await page.waitForSelector('#ba-cf-in', { timeout: T });
  const go = '#baPg [role="alertdialog"] button.ui-p';
  if (!(await page.$eval(go, b => b.disabled))) return '還沒輸入就能按確認';
  if ((await page.evaluate(() => document.activeElement && document.activeElement.id)) !== 'ba-cf-in') return '打開確認面板後焦點不在輸入框';
  await page.fill('#ba-cf-in', '不對的名字');
  if (!(await page.$eval(go, b => b.disabled))) return '打錯也能按確認';
  await page.fill('#ba-cf-in', '111111');
  await page.waitForFunction(s => !document.querySelector(s).disabled, go, { timeout: T });
  await page.fill('#ba-cf-in', '測試伺服器');
  await page.waitForFunction(s => !document.querySelector(s).disabled, go, { timeout: T });
  // Esc 取消、焦點回到按鈕
  await page.press('#ba-cf-in', 'Escape');
  await page.waitForFunction(() => !document.querySelector('#ba-cf-in'), null, { timeout: T });
  await page.waitForFunction(() => document.activeElement && document.activeElement.dataset.a === 'clear', null, { timeout: T });
  // 真的清除，再按提示上的「復原」
  await page.click('#baPg [data-a="clear"]'); await page.fill('#ba-cf-in', '111111'); await page.click(go);
  await toast(page, /已清除「測試伺服器」的資料/);
  await page.waitForSelector('#baPg [data-a="restore"]', { timeout: T });
  await page.getByRole('button', { name: '復原', exact: true }).first().click();
  await toast(page, /已復原「測試伺服器」的資料/);
  await page.waitForFunction(() => !document.querySelector('#baPg [data-a="restore"]'), null, { timeout: T });
});

await run('不是管理員的伺服器：提示並回清單', async page => {
  await open(page, 'admin', '&bb=sekai&bg=222222');
  await toast(page, /你不是這個伺服器的管理員/);
  await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
});

await run('機器人尚未更新', async page => { await open(page, 'admin'); await waitText(page, /機器人尚未更新，這部分功能暫時無法使用/); await waitText(page, /尚未更新/); }, { flag: 'old' });
await run('尚未設定', async page => {
  await open(page, 'owner'); await waitText(page, /這個機器人的網頁管理尚未啟用/);
  if (!/BOT_ADMIN_SECRET/.test(await txt(page))) return '站長應該看到要設定哪些名稱';
}, { flag: 'off' });
await run('連不上：錯誤與重試', async page => {
  await open(page, 'admin'); await waitText(page, /機器人暫時連不上/);
  if (!(await page.$('#baPg button:text-is("重試")'))) return '沒有重試按鈕';
}, { flag: 'down' });
await run('沒綁 Discord：請他綁定', async page => {
  await open(page, 'admin'); await waitText(page, /請先綁定 Discord 帳號/);
  const href = await page.getAttribute('#baPg a.car-btn', 'href');
  if (!/\/auth\/discord\?r=%2Fme%2Faccount%2Fbotadm/.test(href || '')) return '綁定連結不對：' + href;
}, { flag: 'nodc' });
await run('操作太頻繁', async page => {
  await open(page, 'admin', '&bb=sekai&bg=111111&bt=set');
  const sw = '#baPg .ui-sw[data-k="xp"]';
  await page.waitForSelector(sw, { timeout: T });
  await page.click(sw);
  await toast(page, /操作太頻繁，請稍後再試/);
  await page.waitForFunction(s => document.querySelector(s).getAttribute('aria-checked') === 'true', sw, { timeout: T });   // 失敗要退回
}, { flag: 'rate' });

await run('菜根：開啟車隊頁面的設定（管理員／站長）', async page => {
  await open(page, 'admin', '&bb=caigen');
  await page.waitForSelector('#baPg .ba-row[data-g="111"]', { timeout: T });
  await openGuild(page, '111');
  const a = '#baPg a:text-is("開啟車隊頁面的設定")';
  await page.waitForSelector(a, { timeout: T });
  const h = await page.getAttribute(a, 'href');
  if (h !== '/event/car?g=111&carTab=settings') return '管理員的連結不對：' + h;
  await open(page, 'owner', '&bb=caigen&bg=qqg_MOCKQQ01&bt=set');
  await page.waitForSelector(a, { timeout: T });
  const h2 = await page.getAttribute(a, 'href');
  if (h2 !== '/event/car?g=qqg_MOCKQQ01&carTab=settings&carAs=qqg_MOCKQQ01') return '站長的連結不對：' + h2;
});

await run('手機 360 px：進詳情、按返回回清單', async page => {
  await open(page, 'admin');
  await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
  await openGuild(page, '111111');
  if (!/bg=111111/.test(page.url())) return '網址沒有記下伺服器：' + page.url();
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  if (over > 1) return '詳情頁橫向超出 ' + over + 'px';
  await page.goBack();
  await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
  if (/‹ 伺服器列表/.test(await txt(page))) return '返回後還在詳情';
  // 按頁內的「‹ 伺服器列表」也一樣回清單
  await openGuild(page, '111111');
  await page.click('#baPg button:text-is("‹ 伺服器列表")');
  await page.waitForSelector('#baPg .ba-row[data-g="111111"]', { timeout: T });
}, { mobile: true });

await browser.close();
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
