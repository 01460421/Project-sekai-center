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
  if (!srcs.has(path) && !['admin', 'botadm', 'hubCom'].includes(id)) bad(`${path} 沒有分享預覽路由`);   // 後台不做分享預覽（tools/build-og.mjs 的 NO_SHARE）
  if (redir['/' + id] && redir['/' + id] !== path) bad(`/${id} 導到 ${redir['/' + id]}，應該是 ${path}`);
}

// 2a. 照 Vercel 的規則（由上往下、has／missing、308 跟著走）算出：瀏覽器開每個新路徑都拿 app.html；curl（UA 沒有 Mozilla）
//     與 Discord 拿各頁的 share/<頁>.html（有自己的 title／og）；不存在的網址回 404.html（以前一律 200 落回首頁）；舊網址照舊 308
{
  const UA = { browser: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', curl: 'curl/8.5.0', discord: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' };
  const cond = (c, u, ua) => {
    if (c.type === 'query') { if (!u.searchParams.has(c.key)) return null; const v = u.searchParams.get(c.key); if (!c.value) return {}; const m = new RegExp('^' + c.value + '$').exec(v); return m ? (m.groups || {}) : null; }
    if (c.type === 'header' && c.key === 'user-agent') { if (!c.value) return {}; const m = new RegExp('^' + c.value + '$').exec(ua); return m ? (m.groups || {}) : null; }
    return null;
  };
  const sim = (url, ua, depth = 0) => {
    const u = new URL(url, 'https://x.test');
    for (const rt of routes) {
      if (!rt.src) continue;
      const m = new RegExp('^' + rt.src + '$').exec(u.pathname); if (!m) continue;
      const g = Object.assign({}, m.groups || {}); let ok = true;
      for (const c of rt.has || []) { const r2 = cond(c, u, ua); if (!r2) { ok = false; break; } Object.assign(g, r2); }
      if (ok && (rt.missing || []).some(c => cond(c, u, ua))) ok = false;
      if (!ok) continue;
      if (rt.status === 308 && depth < 4) return sim(rt.headers.Location.replace(/\$(\d)/g, (_, i) => m[i] || ''), ua, depth + 1);
      const dest = (rt.dest || u.pathname).replace(/\$(\d)/g, (_, i) => m[i] || '').replace(/\$([A-Za-z]\w*)/g, (_, k) => g[k] || '');
      if (rt.check && dest.startsWith('/share/') && !existsSync(dest.slice(1))) continue;
      return { status: rt.status || 200, dest, path: u.pathname };
    }
    return { status: 200, dest: u.pathname, path: u.pathname };
  };
  for (const [id, path] of Object.entries(map)) {
    const b = sim(path, UA.browser);
    if (b.dest !== '/app.html' || b.status !== 200) bad(`瀏覽器開 ${path} 拿到 ${b.status} ${b.dest}，應該是 app.html`);
    if (path === '/' || ['admin', 'botadm', 'hubCom'].includes(id)) continue;
    for (const k of ['curl', 'discord']) { const c = sim(path, UA[k]); if (c.dest !== '/share/' + id + '.html') bad(`${k} 開 ${path} 拿到 ${c.dest}，應該是 share/${id}.html（每頁自己的 title／og）`); }
  }
  for (const p of ['/nonexistent-xyz', '/db/cards/99999', '/event/rank/foo/1', '/db/nope', '/foo-bar/baz']) {
    const r = sim(p, UA.browser);
    if (r.status !== 404 || r.dest !== '/404.html') bad(`不存在的 ${p} 拿到 ${r.status} ${r.dest}，應該是 404 404.html`);
  }
  for (const [p, want] of [['/songs', '/db/songs'], ['/borderdb', '/event/rank/borderdb'], ['/db/cards/', '/db/cards'], ['/rank/', '/event/rank']]) {
    const r = sim(p, UA.browser);
    if (r.path !== want || r.dest !== '/app.html') bad(`舊網址 ${p} 應該 308 到 ${want}（拿到 ${r.path} → ${r.dest}）`);
  }
  for (const p of ['/', '/app.html', '/starmap', '/profile', '/share/cards.html', '/js/app.min.js', '/404.html']) {
    const r = sim(p, UA.browser);
    if (r.status === 404 && p !== '/404.html') bad(`${p} 被當成不存在（404）`);
  }
  if (!existsSync('404.html')) bad('少了 404.html');
  // sw.js 的殼層白名單要跟上面的路由一致：SW 把「殼層」路徑直接換成 /app.html 去抓，不問伺服器，
  // 所以表裡多了（伺服器其實回 404）就會憑空長出首頁殼，少了（新分頁漏補）就每個網址各存一份 app.html、離線也開不起來
  {
    const sw = readFileSync('sw.js', 'utf8');
    const shell = new Function(sw.slice(sw.indexOf('const NAV = '), sw.indexOf('/* HTML 才進 PAGES')) + '; return SHELL;')();
    const isApp = p => { const r = sim(p, UA.browser); return r.status === 200 && r.dest === '/app.html'; };
    for (const p of shell) if (!isApp(p)) bad(`sw.js 把 ${p} 當殼層，但 vercel.json 不會回 app.html`);
    for (const p of [...paths, ...Object.keys(redir), '/app', '/today', '/home', '/hubCom']) if (!/\/$|\$/.test(p) && isApp(p) && !shell.has(p)) bad(`${p} 在 vercel.json 是 app.html，sw.js 的殼層白名單（NAV）卻沒有`);
    for (const p of ['/nonexistent-xyz', '/db/cards/99999', '/db/nope', '/starmap', '/profile', '/plan', '/mystudio', '/namecard', '/tutorial', '/songs/']) if (shell.has(p)) bad(`sw.js 不該把 ${p} 當殼層`);
  }
  // sitemap.xml 列的每個網址，瀏覽器直接開都要是 200（不能是 404，也不能是會被 308 轉走的舊網址）
  for (const [, loc] of readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>https:\/\/project-sekai-center\.com([^<]*)<\/loc>/g)) {
    const r = sim(loc || '/', UA.browser);
    if (r.status !== 200 || r.path !== (loc || '/')) bad(`sitemap.xml 的 ${loc || '/'} 拿到 ${r.status} ${r.path} → ${r.dest}`);
  }
}

// 2a-2. 正式站的「爬蟲打 /X → share/X.html」通則找不到檔案時直接 404，不會往下一條走（上面的模擬比較寬鬆）：
//       獨立頁的一段式短網址都要排在通則前面，不然貼到社群沒有標題與預覽圖
{
  const k = routes.findIndex(r => r.dest === '/share/$pg.html' && r.src.startsWith('/(?<pg>'));
  routes.forEach((r, i) => { if (i > k && /^\/[A-Za-z0-9_]+$/.test(r.src || '') && !existsSync('share' + r.src + '.html') && !Object.keys(redir).includes(r.src)) bad(`${r.src} 要排在分享預覽通則前面，否則社群爬蟲拿到 404`); });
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
