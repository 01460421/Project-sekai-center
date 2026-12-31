/* 服務工作者：只做兩件事。
   1. 頁面（app.html 等）網路優先，斷線時退回快取，所以離線也開得起殼層。
   2. 帶 ?v= 戳記的本站資產（js/css/data/vendor/icons）快取優先：戳記變了就是新網址，不會拿到舊檔。
   跨網域（素材站、API）與沒戳記、需要 revalidate 的資料檔一律不碰。
   v2：頁面改用「路徑」當快取鍵（以前每個 ?page=…&id=… 都存一份 1 MB 的 app.html）；
       資產換了新戳記就刪掉同路徑的舊版本（以前 v1 每個舊 ?v= 都留著，只會越長越大）。
       升版時 activate 會把 v1 的兩個快取整個清掉。
   v2 補：頁面不只快取鍵用路徑，「去抓」也改用路徑（快取鍵格式沒變，不用升版）。
       以前 fetch(req) 帶著完整查詢字串，瀏覽器的 HTTP 快取是以完整網址當鍵，
       所以 ?page=home 回訪是 0 KB，換到 ?page=calendar 就又是一次完整的 app.html；
       改抓 /app.html 之後每個 ?page= 都共用同一個 HTTP 快取項，之後只剩 304。
       /、/app 在線上都是 app.html（vercel.json），一併併進 /app.html 這個鍵。
   v2 再補：網址改成路徑形式（/songs、/recap）之後，這些路徑也併進 /app.html 這個鍵；
       不然每個分頁又會各存一份、離線也只有看過的那幾頁開得起來。
   音檔預抓（js/prefetch.js 整首抓進 AUDIO，鍵與音檔站無關）：只有頁面送來的清單（pf）裡有的歌，才接手兩個音檔站的 music/long/*.mp3、
       依 Range 回 206；清單沒有就不碰。出錯退回原本的網路請求。頁面關掉預抓（sekai-pf=0）時送空清單並刪掉 AUDIO。
   v3：音檔先查離線下載（OFFLINE，js/offline.js）再查 AUDIO；v2 快取搬進 v3。 */
const VER = 'v3';
/* 殼層雜湊（tools/stamp-assets.py 寫入）：程式一換 sw.js 就變 → 裝新 SW → 頁面提示有新版本（js/swup.js） */
const BUILD = '95010db49c';
self.SEKAI_BUILD = BUILD;
const STATIC_MAX = 160;   // 保險絲：同時最多留這麼多個資產
const PAGES = 'pages-' + VER, STATIC = 'static-' + VER;
const STATIC_RE = /^\/(js|css|data|vendor|icons|tut-img|templates)\/|^\/support(\.min)?\.js$/;   // templates/：每一頁的模板（app.html 進頁才抓），帶 ?v= 戳記
/* 殼層：/、/app、/app.html 與 vercel.json 會回 app.html 的路徑（/db/cards、舊的 /songs）。以前任意一段英數都算，
   伺服器回 404 的網址裝了 SW 卻拿到首頁殼；改成白名單（tests/routes.mjs 對照），沒列到的照原網址抓。
   NAV：空間>家族[=入口頁 id],子頁,… */
const NAV = 'db>cards,art,bonuscards,cardlib,skillmult;chars,collect,cos3d,costumes;items=materials,exchanges;mysekai=fixtures,bdayparty,dolls,mstalk;songs,karaoke,ost;story,comics|event>car,bot;event,evinfo,jpnow,recap;rank,accuracy,analysis,borderdb,lookup;schedule=calendar,distrib,gacha,lives,news,sched,twpend;wl=wl3,wl3pow,wlsup|me>account,admin,botadm,settings;help=tut,android,assistant,credits,mac,qa,res,status,updates,whatsnew,windows;profile,haruki,rate|today>favs,notices|tool>calc,deckpro,teampower;gacha=gachasim,plan,shop;make=b30,chart,chartsim,sharezone,mystudio,namecard,songcard,stickers,wallpaper;play=guesswho,guessjacket,guessmusic';
const SHELL = new Set(['/', '/app', '/home', '/hubCom', '/hubDb', '/hubEvent', '/hubMe', '/hubTool']);
for (const sp of NAV.split('|')) {
  const [s, fams] = sp.split('>');
  SHELL.add('/' + s);
  for (const f of fams.split(';')) {
    const [h, ...kids] = f.split(','), [slug, id] = h.split('='), base = '/' + s + '/' + slug;
    SHELL.add(base); SHELL.add('/' + (id || slug));
    for (const k of kids) { SHELL.add(base + '/' + k); SHELL.add('/' + k); }
  }
}
for (const p of ['profile', 'plan', 'mystudio', 'namecard']) SHELL.delete('/' + p);   // 同名的獨立頁
/* HTML 才進 PAGES（以前只看 r.ok） */
const isPage = r => r.ok && /^text\/html/i.test(r.headers.get('Content-Type') || '');
const hit = key => caches.open(PAGES).then(x => x.match(key)).catch(() => {});
const AUDIO = 'sekai-audio-v1', AKEY = 'https://sekai-audio/', AUDIO_RE = /^https:\/\/(?:storage\.(?:sekai\.best|pjsk\.moe)\/[^/?#]+|[^/?#]+\/audio)\/(music\/long\/([^/?#]+)\/\2\.mp3)(?:[?#]|$)/;
let pf = new Set();   // 快取裡有的音檔鍵：SW 每次被叫醒都從快取補一次，頁面建 audio 前也會送來（訊息比音檔請求先到）
caches.has(AUDIO).then(h => h && caches.open(AUDIO).then(c => c.keys())).then(ks => { if (ks) for (const k of ks) pf.add(k.url.slice(AKEY.length)); }).catch(() => {});
const OFFLINE = 'sekai-audio-offline-v1';
let off = new Set(), offOk = false;
const offInit = caches.open(OFFLINE).then(c => c.keys()).then(ks => { if (!offOk) for (const k of ks) off.add(k.url.slice(AKEY.length)); }).catch(() => {}).then(() => { offOk = true; });
self.addEventListener('message', e => { const d = e.data || {}; if (Array.isArray(d.sekaiPf)) pf = new Set(d.sekaiPf); if (Array.isArray(d.sekaiOff)) { off = new Set(d.sekaiOff); offOk = true; } });
const NO_CACHE_RE = /^\/data\/(billing|billing-jp|b30-consts|borders-db|borders-db-jp)\.js$|^\/data\/border-(model|accuracy)\.json$|^\/data\/billing-check\.json$|^\/data\/history\//;
/* 離線圖鑑（js/offdex.js「下載整個圖鑑」）：頁面請 SW 進「錄製」（sekaiDexRec），期間開的圖鑑頁抓到的本站資產與
   台服／日服 master（raw.githubusercontent.com）都另存一份到 DEX；DEX 不跟 STATIC 一起修剪，斷網時這些請求從 DEX 拿。
   已經在 DEX 裡的 master 每次連網抓到新版就順手更新。圖片（外站 CDN）不存：太大，而且跨網域的不透明回應會被瀏覽器灌水算空間 */
const DEX = 'sekai-dex-v1', DEX_X = /^https:\/\/raw\.githubusercontent\.com\/(Team-Haruki|Sekai-World)\/[^?#]+\.json$/;
let dexRec = 0, dexStat = { n: 0, bytes: 0 }, dex = new Set();
const dexInit = caches.open(DEX).then(c => c.keys()).then(ks => { for (const k of ks) dex.add(k.url); }).catch(() => {});
function dexPut(req, res, cached) {   // cached：從 STATIC 拿到的，只有錄製中才需要另存
  if (Date.now() > dexRec && (cached || !dex.has(req.url))) return;
  if (!res || !res.ok || (res.type !== 'basic' && res.type !== 'cors')) return;
  const c = res.clone(), fresh = !dex.has(req.url);
  dex.add(req.url);
  c.blob().then(b => { if (fresh && Date.now() <= dexRec) { dexStat.n++; dexStat.bytes += b.size; } return caches.open(DEX).then(x => x.put(req.url, new Response(b, { headers: { 'Content-Type': res.headers.get('Content-Type') || '' } }))); }).catch(() => {});
}
const dexGet = req => dexInit.then(() => caches.open(DEX)).then(x => x.match(req.url)).then(r => r || Response.error());
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.sekaiDexRec != null) { dexRec = d.sekaiDexRec ? Date.now() + Math.min(+d.sekaiDexRec || 0, 15 * 60e3) : 0; if (d.sekaiDexRec) dexStat = { n: 0, bytes: 0 }; }
  if (d.sekaiDexClear) { dex = new Set(); e.waitUntil(caches.delete(DEX)); }
  if ((d.sekaiDexStat || d.sekaiDexRec != null) && e.source) e.source.postMessage({ sekaiDex: Object.assign({ rec: Date.now() <= dexRec, have: dex.size }, dexStat) });
});

/* 安裝時先把殼層抓一份：PAGES 裡立刻有離線可用的 app.html，HTTP 快取也先有 /app.html 這個項目，
   SW 第一次接手的那次導覽才是 304 而不是再抓一次完整的檔；抓不到（離線安裝）也不擋安裝 */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(PAGES).then(c => fetch(shellReq(self.location.origin + '/app.html', 'default')).then(r => { if (isPage(r)) return c.put(self.location.origin + '/app.html', r); }).catch(() => {})));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(Promise.all([move('pages-v2', PAGES), move('static-v2', STATIC)]).catch(() => {}).then(() => caches.keys()).then(ks => Promise.all(ks.filter(k => k !== PAGES && k !== STATIC && k !== AUDIO && k !== OFFLINE && k !== DEX).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const am = AUDIO_RE.exec(req.url);
  const k = am && am[1];
  if (k && (off.has(k) || pf.has(k) || !offOk)) {   // !offOk：剛被叫醒、清單還沒補好先等
    e.respondWith(offInit.then(() => off.has(k) && audio(req, k, OFFLINE)).then(r => r || (pf.has(k) && audio(req, k))).then(r => r || fetch(req), () => fetch(req)));
    return;
  }
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (DEX_X.test(req.url) && (Date.now() <= dexRec || dex.has(req.url))) e.respondWith(fetch(req).then(r => { dexPut(req, r); return r; }, () => dexGet(req)));
    return;
  }
  /* 導覽到非 .html 的檔（安裝檔、PDF）不接手：以前整個檔進了 PAGES */
  if ((/\.html$/.test(url.pathname) && !url.pathname.startsWith('/templates/')) || url.pathname === '/' || (req.mode === 'navigate' && !/\.[A-Za-z0-9]+$/.test(url.pathname))) {
    const path = SHELL.has(url.pathname) ? '/app.html' : url.pathname;
    const key = url.origin + path;   // 查詢字串不進鍵：同一個殼層只存一份，去抓也只抓這個路徑
    /* redirect:'manual' 不能省：導覽請求本來就是 manual，自建的 Request 預設是 follow，
       /songcard、/chart 這種 308（vercel.json）會被跟到底再交回瀏覽器，瀏覽器對導覽拒收跟過轉址的回應 → ERR_FAILED。
       manual 拿到的是 opaqueredirect（status 0、ok 為 false）：不進快取，瀏覽器自己跟 308 再進一次這裡。
       cache 沿用原請求：重新整理（F5）時瀏覽器要求略過 HTTP 快取，這裡照辦。
       5xx 有快取就用快取；8 秒沒回應且有快取就先給快取（以前等到瀏覽器逾時）。 */
    const net = fetch(shellReq(key, req.cache)).then(r => { keep(e, key, r, isPage(r)); return r.status >= 500 ? hit(key).then(c => c || r) : r; });
    e.respondWith(new Promise(ok => {
      const tm = setTimeout(() => hit(key).then(c => c && ok(c)), 8000);
      net.then(r => { clearTimeout(tm); ok(r); }, () => { clearTimeout(tm); ok(offline(url.origin, path)); });
    }));
    return;
  }
  /* data/stamps.js（資料檔戳記表）也是網路優先：離線時拿上次那份，資料檔網址才對得上快取裡的版本 */
  if (url.pathname === '/data/stamps.js') {
    const key = url.origin + url.pathname;
    e.respondWith(fetch(req).then(r => { keep(e, key, r, r.ok); return r.status >= 500 ? hit(key).then(c => c || r) : r; })
      .catch(() => hit(key).then(r => r || Response.error())));
    return;
  }
  if (STATIC_RE.test(url.pathname) && url.searchParams.has('v') && !NO_CACHE_RE.test(url.pathname)) {
    e.respondWith(caches.open(STATIC).then(c => c.match(req).then(r => { if (r) { dexPut(req, r, true); return r; } return fetch(req).then(res => {
      if (res.ok) { const p = c.put(req, res.clone()).then(() => prune(c, url)).catch(() => {}); try { e.waitUntil(p); } catch (err) {} }
      dexPut(req, res);
      return res;
    }, () => dexGet(req)); })));
  }
});
function keep(e, key, r, ok) {
  if (!ok) return;
  const c = r.clone(), p = caches.open(PAGES).then(x => x.put(key, c)).catch(() => {});
  try { e.waitUntil(p); } catch (err) {}
}
/* 快取裡的整首音檔：沒有 Range 回 200 全檔；bytes=a-、a-b、-n 回 206 片段；看不懂的 Range 回 null（交給網路） */
async function audio(req, k, cn) {
  const r = await caches.open(cn || AUDIO).then(c => c.match(AKEY + k, { ignoreSearch: true, ignoreVary: true }));
  if (!r) return null;
  const b = await r.blob(), n = b.size, rg = req.headers.get('range'), h = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' };
  if (!rg) return new Response(b, { headers: Object.assign(h, { 'Content-Length': '' + n }) });
  const m = /^bytes=(\d*)-(\d*)$/.exec(rg.trim());
  if (!m || !(m[1] || m[2])) return null;
  const s = m[1] ? +m[1] : Math.max(0, n - m[2]), t = m[1] && m[2] ? Math.min(+m[2], n - 1) : n - 1;
  if (s >= n || s > t) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + n } });
  return new Response(b.slice(s, t + 1), { status: 206, headers: Object.assign(h, { 'Content-Range': 'bytes ' + s + '-' + t + '/' + n, 'Content-Length': '' + (t - s + 1) }) });
}
async function move(from, to) {
  const a = await caches.open(from), b = await caches.open(to);
  for (const k of await a.keys()) if (!(await b.match(k))) await b.put(k, await a.match(k));
}
/* 殼層請求：只帶路徑、同源 cookie、不跟轉址（理由見 fetch 裡的註解） */
function shellReq(key, cache) { return new Request(key, { mode: 'same-origin', credentials: 'same-origin', redirect: 'manual', cache: cache || 'default' }); }
/* 離線退回：殼層（/app.html）拿快取裡那份（舊鍵 /、/app 也找一下，v2 初期存過）；
   其他 .html（starmap、theater…）沒快取就回一頁簡單的離線頁，不退回首頁殼——網址列還是 starmap 卻長出首頁，比直說離線更糊塗 */
function offline(origin, path) {
  return caches.open(PAGES).then(x => x.match(origin + path).then(r => {
    if (r) return r;
    if (path !== '/app.html') return offlinePage();
    return x.match(origin + '/').then(r => r || x.match(origin + '/app')).then(r => r || offlinePage());
  }));
}
function offlinePage() {
  const html = '<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>目前離線 · SEKAI 中心</title>'
    + '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:16px/1.6 system-ui,-apple-system,"Noto Sans TC",sans-serif;background:#0f1117;color:#e6e8ef}main{max-width:28em;padding:24px}h1{font-size:1.4em;margin:0 0 .4em}p{margin:.4em 0;color:#aab0c0}button,a{display:inline-block;margin:12px 8px 0 0;padding:8px 18px;border-radius:8px;border:1px solid #3b4260;background:#1b1f2e;color:#e6e8ef;font:inherit;text-decoration:none;cursor:pointer}</style></head>'
    + '<body><main><h1>目前離線</h1><p>這一頁還沒有存在這台裝置裡，連上網路之後再試一次。</p><p>已經看過的主站頁面離線也開得起來。</p>'
    + '<button onclick="location.reload()">重試</button><a href="/app.html">回主站</a></main></body></html>';
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
/* 新戳記進來：刪掉同一個檔案的舊戳記；總數超過上限就從最舊的刪 */
async function prune(cache, url) {
  const keys = await cache.keys();
  for (const k of keys) { const u = new URL(k.url); if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(k); }
  const left = await cache.keys();
  for (let i = 0; i < left.length - STATIC_MAX; i++) await cache.delete(left[i]);
}

/* ===== Web Push =====
   後端只送「叮一下」（沒有內容），這裡去 games 子網域拿最新通知來顯示；
   兩個網域同站（cookie Domain=.project-sekai-center.com），帶 credentials 就有登入狀態。
   拿不到（離線、逾時）就顯示通用文案，點開一樣進通知頁。 */
const API = 'https://games.project-sekai-center.com';
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let title = 'SEKAI 中心', body = '有新的通知，點開查看。', n = 1;
    /* 逾時包到讀完本體（以前拿到標頭就停）；非 2xx 不解析 */
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 5000);
    try {
      const r = await fetch(API + '/api/events?limit=3', { credentials: 'include', signal: ctl.signal });
      const d = r.ok ? await r.json() : null, ev = d && Array.isArray(d.events) ? d.events : [], un = (d && +d.unread) || 0;
      const s = v => typeof v === 'string' ? v : '';   // 不是字串就不用（String(物件) 會是 [object Object]）
      if (ev[0]) { title = s(ev[0].title) || title; body = ev.length > 1 && un > 1 ? ('還有 ' + (un - 1) + ' 則未讀') : s(ev[0].body).slice(0, 120); n = un || ev.length; }
    } catch (err) {}
    clearTimeout(tm);
    await self.registration.showNotification(title, { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'sekai-notice', renotify: true, data: { url: '/app.html?page=notices' } });
    try { if (navigator.setAppBadge) await navigator.setAppBadge(n); } catch (err) {}
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/app.html?page=notices';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { if ('focus' in c) { if (c.navigate) c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
