// 2.0 網址（/<空間>/<家族>/<頁>）：每一頁都有唯一的新路徑、vercel.json 有對應的分享預覽與舊網址導向，
// 而且在瀏覽器裡直接開新路徑會開到那一頁、開舊的 /songs 會被換成新路徑。
// 用法：先在 repo 根目錄開 python3 -m http.server 8765，再 node tests/routes.mjs
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let fail = 0;
const bad = m => { console.log('FAIL ' + m); fail++; };

// 1. 對照表
const r = spawnSync('python3', ['tools/build-routes.py', '--print'], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
const map = {};
r.stdout.trim().split('\n').forEach(l => { const [path, id] = l.trim().split(/\s+/); map[id] = path; });
const paths = Object.values(map);
if (new Set(paths).size !== paths.length) bad('有兩頁用同一個路徑');
const src = readFileSync('js/app.js', 'utf8');
const pages = [...src.slice(src.indexOf('  PAGES = {')).split('\n  };')[0].matchAll(/^\s{4}(\w+):\s*\[/gm)].map(m => m[1]).filter(p => p !== 'hubCom');
const missing = pages.filter(p => !map[p]);
if (missing.length) bad('這些頁沒有新路徑：' + missing.join('、'));

// 2. vercel.json
const routes = JSON.parse(readFileSync('vercel.json', 'utf8')).routes;
const srcs = new Set(routes.filter(x => x.has).map(x => x.src));
const redir = {}; routes.filter(x => x.status === 308).forEach(x => { redir[x.src] = x.headers.Location; });
for (const [id, path] of Object.entries(map)) {
  if (path === '/') continue;
  if (!srcs.has(path) && !['admin', 'hubCom'].includes(id)) bad(`${path} 沒有分享預覽路由`);   // 後台不做分享預覽（tools/build-og.mjs 的 NO_SHARE）
  if (redir['/' + id] && redir['/' + id] !== path) bad(`/${id} 導到 ${redir['/' + id]}，應該是 ${path}`);
}

// 2b. 部署清單：vercel.json 用 builds 列出要上線的檔案，沒列到的資料夾在正式站全部 404
//     （2026/12 拆出 templates/ 時漏列，每一頁都顯示「內容沒有載到」）
{
  const builds = (JSON.parse(readFileSync('vercel.json', 'utf8')).builds || []).map(b => b.src);
  for (const dir of ['templates', 'js', 'css', 'data', 'vendor', 'icons', 'og', 'share', 'download']) {
    if (existsSync(dir) && !builds.includes(dir + '/**')) bad(`vercel.json 的 builds 沒有 ${dir}/**：正式站上 ${dir}/ 底下的檔案會全部 404`);
  }
}

// 3. 瀏覽器：新路徑開得到、舊路徑會換成新路徑
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const BASE = process.env.BASE || 'http://127.0.0.1:8765';
const html = readFileSync('app.html');
const b = await pw.chromium.launch();
const ctx = await b.newContext();
await ctx.route(u => /^\/(?:today|event|db|tool|me)(?:\/|$)|^\/(?:songs|borderdb|costumes)$/.test(new URL(u).pathname), rt => rt.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await ctx.addInitScript(() => { try { localStorage.setItem('sekai-intro', 'off'); localStorage.setItem('sekai-lang-hint', '1'); localStorage.setItem('sekai-guide-hide', '1'); } catch (e) {} });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e)));
const name = id => (src.match(new RegExp('^\\s{4}' + id + ':\\s*\\[\'([^\']*)\'', 'm')) || [])[1];
const sample = ['songs', 'borderdb', 'hubDb', 'calendar', 'exchanges', 'profile', 'tut', 'deckpro', 'favs', 'whatsnew', 'updates'];
for (const id of sample) {
  await p.goto(BASE + map[id], { waitUntil: 'load' }); await p.waitForTimeout(2500);
  const t = await p.title(), path = new URL(p.url()).pathname;
  if (path !== map[id]) bad(`開 ${map[id]} 之後網址變成 ${path}`);
  if (!t.includes(name(id) || id)) bad(`開 ${map[id]} 的標題是「${t}」，應該有「${name(id)}」`);
}
for (const [old, id] of [['/songs', 'songs'], ['/borderdb', 'borderdb'], ['/costumes', 'costumes']]) {
  await p.goto(BASE + old, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  const path = new URL(p.url()).pathname;
  if (path !== map[id]) bad(`舊網址 ${old} 載入後是 ${path}，應該換成 ${map[id]}`);
}
// 更新紀錄以前在功能介紹頁的下半部：舊連結（#log、?tab=log）要開到新的更新紀錄頁
for (const old of ['/me/help/whatsnew#log', '/app.html?page=whatsnew&tab=log']) {
  await p.goto(BASE + old, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  const t = await p.title(), u = new URL(p.url());
  if (!t.includes(name('updates'))) bad(`舊網址 ${old} 的標題是「${t}」，應該開到「${name('updates')}」`);
  if (u.pathname.startsWith('/me/') && u.pathname !== map.updates) bad(`舊網址 ${old} 載入後是 ${u.pathname}，應該換成 ${map.updates}`);
}
if (errs.length) bad('JS 錯誤：' + errs.slice(0, 3).join(' | '));
await b.close();
console.log((fail ? 'FAIL' : 'ok  ') + ` 網址：${Object.keys(map).length} 頁、${Object.keys(redir).length} 條舊網址導向、瀏覽器抽測 ${sample.length + 5} 個路徑`);
process.exit(fail ? 1 : 0);
