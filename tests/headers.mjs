// vercel.json 的回應標頭不能擋到網站自己要用的功能。
// 起因：正式站的 Permissions-Policy 寫了 microphone=()，練歌房唱歌評分要不到麥克風；本機用 python http.server 測沒有這些標頭，所以沒抓到。
// 這支不開瀏覽器、不起伺服器，直接照 Vercel 的規則（routes 由上往下比、continue 累加標頭、308 跟著轉址）算出幾個代表網址最後拿到的標頭，再檢查：
//   1. Permissions-Policy：程式碼裡用到的功能（getUserMedia → microphone、requestFullscreen → fullscreen、clipboard、wakeLock、share…）
//      在用到它的頁面上必須允許 self；YouTube 內嵌（練歌房）要用的 autoplay／encrypted-media 等不能把 YouTube 排除在外
//   2. X-Frame-Options／CSP frame-ancestors：站上有同源 iframe（index.html?embed=…、mystudio.html…），不能是 DENY／'none'
//   3. Content-Security-Policy（目前沒設；有設就檢查）：站上實際用到的外部網域（RESOURCES 表）要被對應的 connect-src／img-src／media-src／frame-src… 放行；
//      表裡的網域如果程式碼已經找不到，或程式碼出現表裡沒有的外部網域，印警告提醒更新表
// 開頭會先跑內建自我測試（假的 microphone=() 與缺網域的 CSP 一定要被抓到），確保檢查本身沒壞。
// 用法：node tests/headers.mjs（VERCEL=路徑 可換設定檔，給自我驗證用）
import fs from 'node:fs';
import path from 'node:path';

// ---------- 功能 → 程式碼特徵 ----------
// feature 是 Permissions-Policy 的名稱；re 比對原始碼；why 是失敗時的說明
const FEATURES = [
  { feature: 'microphone', re: /getUserMedia\s*\(/, why: '練歌房唱歌評分（js/karaoke.js、js/ktvscore.js 的 getUserMedia）' },
  { feature: 'camera', re: /getUserMedia\s*\(\s*\{[^}]*video\s*:|facingMode/, why: '相機（getUserMedia 要 video）' },
  { feature: 'geolocation', re: /navigator\.geolocation/, why: '定位' },
  { feature: 'fullscreen', re: /requestFullscreen\s*\(/, why: '全螢幕（練歌房舞台、待機畫面、劇情廣播劇）' },
  { feature: 'clipboard-write', re: /clipboard\.write(Text)?\s*\(/, why: '複製連結／圖片到剪貼簿' },
  { feature: 'screen-wake-lock', re: /navigator\.wakeLock/, why: '待機畫面不讓螢幕關掉（js/standby.js）' },
  { feature: 'web-share', re: /navigator\.share\s*\(/, why: '系統分享面板' },
  { feature: 'autoplay', re: /\.play\s*\(\s*\)/, why: '播放器、練歌房（audio／video.play()）' },
  { feature: 'picture-in-picture', re: /requestPictureInPicture/, why: '子母畫面' },
  { feature: 'display-capture', re: /getDisplayMedia/, why: '螢幕擷取' },
  { feature: 'payment', re: /new\s+PaymentRequest/, why: '付款' },
];
// 內嵌第三方 iframe 會委派的功能：頁首的 allowlist 要是 * 或包含這些來源，不然 iframe 裡用不到
const EMBEDS = [
  { re: /youtube\.com\/iframe_api|youtube(-nocookie)?\.com\/embed/, origins: ['https://www.youtube.com', 'https://www.youtube-nocookie.com'], features: ['autoplay', 'encrypted-media', 'picture-in-picture', 'fullscreen'], why: '練歌房 YouTube 播放器（js/karaoke.js 用 iframe_api）' },
];

// ---------- 外部資源網域 → 會用到的 CSP 指令（有設 CSP 時檢查） ----------
const RESOURCES = [
  ['storage.sekai.best', ['img-src', 'media-src', 'connect-src'], '卡面、封面、歌曲音檔（播放器 audio、預抓 fetch、viz 的 crossOrigin 分析）'],
  ['storage.pjsk.moe', ['img-src', 'media-src', 'connect-src'], '素材備援站（圖、音檔）'],
  ['games.project-sekai-center.com', ['connect-src'], '自架 Worker：排名代理、逐局紀錄、榜線快照、翻譯…'],
  ['api.hisekai.org', ['connect-src'], 'HiSekai 台服排名 API'],
  ['raw.githubusercontent.com', ['connect-src'], 'master 資料（Sekai-World／Team-Haruki）'],
  ['api.github.com', ['connect-src'], '更新紀錄'],
  ['toolbox-api-direct.haruki.seiunx.com', ['connect-src'], 'Haruki OAuth／API'],
  ['sekai-assets-bdf29c81.seiunx.net', ['img-src', 'media-src', 'connect-src'], 'Haruki 素材節點（海外）'],
  ['sekai-assets.haruki.seiunx.com', ['img-src', 'media-src', 'connect-src'], 'Haruki 素材節點（中國）'],
  ['toolbox-sekai-assets.haruki.seiunx.com', ['img-src', 'media-src', 'connect-src'], 'Haruki 素材節點（CDN）'],
  ['production-web.sekai.colorfulpalette.org', ['img-src'], '官方公告圖'],
  ['www.youtube.com', ['frame-src', 'script-src', 'img-src'], '練歌房 YouTube（iframe_api 腳本＋iframe）'],
  ['www.youtube-nocookie.com', ['frame-src'], '練歌房 YouTube 備援網域'],
  ['fonts.googleapis.com', ['style-src'], 'Google Fonts 樣式'],
  ['fonts.gstatic.com', ['font-src'], 'Google Fonts 字型檔'],
  ['unpkg.com', ['script-src'], 'React／Babel 備援 CDN（support.js；本站 vendor 優先）'],
  ['cdn.jsdelivr.net', ['script-src', 'connect-src'], 'Live2D、組隊 worker 的套件'],
  ['cdnjs.cloudflare.com', ['script-src'], 'pixi.js（Live2D 桌寵）'],
  ['cubism.live2d.com', ['script-src'], 'Live2D Cubism Core（js/pet.js、live2d.html）'],
  ['lrclib.net', ['connect-src'], '練歌房歌詞搜尋（js/karaoke.js fetch）'],
  ['asset3.pjsekai.moe', ['img-src', 'media-src', 'connect-src'], 'storage.sekai.best 掛掉時的鏡像（js/sb-fallback.js）'],
  ['cdn.discordapp.com', ['img-src'], '機器人管理頁的 Discord 伺服器圖示（js/pg-botadm.js）'],
];
// 程式碼裡出現、但只是超連結（不會被頁面載入）的網域：不用進 CSP
const LINK_ONLY = /^(?:www\.w3\.org|(?:www\.)?piapro\.net|schema\.org|github\.com|docs\.google\.com|x\.com|twitter\.com|www\.facebook\.com|www\.reddit\.com|discord\.gg|www\.ptt\.cc|forum\.gamer\.com\.tw|.*\.fandom\.com|gamerch\.com|game8\.jp|pjsekai\.sega\.jp|sekai\.best|pjsk\.moe|(?:neo\.)?haruki\.seiunx\.com|calendar\.google\.com|gemini\.google\.com|forms\.gle|project-sekai-center\.vercel\.app|www\.tw-pjsekai\.com|www\.bilibili\.com|note\.com|project-sekai-center\.com|.*sekaipedia\.org|twy\.name|3-3\.dev|pjsekai\.com|spica\.wiki|proseka-trainer\.com|project-sekai\.com|pjsekai\.moe|keisan\.site|hisekai\.org|rilaksekai\.com|gamepay\.ariel\.com\.tw|sekai-audio)$/;

// ---------- Vercel 路由模擬 ----------
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
function resolve(routes, url, depth = 0) {
  const u = new URL(url, 'https://example.test');
  const headers = {};
  for (const r of routes) {
    if (r.handle || !r.src) continue;
    if (r.has && r.has.length) continue;   // 這幾條只給爬蟲（User-Agent 條件），一般瀏覽器不會中
    if (r.missing && r.missing.some(c => c.type === 'header' && c.key === 'user-agent' && new RegExp('^' + c.value + '$').test(BROWSER_UA))) continue;   // 「UA 沒有 Mozilla」才中的（curl 之類拿分享預覽頁）：瀏覽器不會中
    let m; try { m = new RegExp('^' + r.src + '$').exec(u.pathname); } catch (e) { continue; }
    if (!m) continue;
    if (r.missing && r.missing.some(c => c.type === 'query' && u.searchParams.has(c.key))) continue;
    for (const [k, v] of Object.entries(r.headers || {})) headers[k.toLowerCase()] = v;
    if (r.continue) continue;
    if (r.status >= 300 && r.status < 400 && headers.location && depth < 5) {
      const loc = headers.location.replace(/\$(\d+)/g, (_, i) => m[i] || '');
      const next = resolve(routes, loc, depth + 1);
      return { ...next, via: [url + ' →(' + r.status + ')', ...(next.via || [])] };
    }
    return { url, headers, dest: r.dest ? r.dest.replace(/\$(\d+)/g, (_, i) => m[i] || '').replace(/\$([A-Za-z]\w*)/g, (_, g) => (m.groups || {})[g] || '') : u.pathname, status: r.status || 200, src: r.src };
  }
  return { url, headers, dest: u.pathname, status: 200, src: '(filesystem)' };
}

// Permissions-Policy：feature=(allowlist)，allowlist 是 *、self、"https://…" 的組合；() 代表全擋
function parsePP(v) {
  const out = {};
  for (const part of String(v || '').split(',')) {
    const m = /^\s*([a-z-]+)\s*=\s*(.*)\s*$/i.exec(part); if (!m) continue;
    let list = m[2].trim();
    if (list === '*') out[m[1]] = ['*'];
    else out[m[1]] = list.replace(/^\(|\)$/g, '').split(/\s+/).filter(Boolean).map(x => x.replace(/^"|"$/g, ''));
  }
  return out;
}
const ppAllows = (pp, feature, origin) => {
  if (!(feature in pp)) return true;   // 沒寫就是預設（self 與委派的 iframe 可用）
  const l = pp[feature];
  return l.includes('*') || (origin === 'self' ? l.includes('self') : l.includes(origin));
};

// CSP
function parseCSP(v) {
  const out = {};
  for (const d of String(v || '').split(';')) { const p = d.trim().split(/\s+/); if (p[0]) out[p[0].toLowerCase()] = p.slice(1); }
  return out;
}
const FALLBACK = { 'connect-src': 'default-src', 'img-src': 'default-src', 'media-src': 'default-src', 'font-src': 'default-src', 'style-src': 'default-src', 'script-src': 'default-src', 'frame-src': 'child-src', 'child-src': 'default-src', 'worker-src': 'child-src' };
function cspAllows(csp, directive, host) {
  let d = directive;
  while (d && !csp[d]) d = FALLBACK[d];
  if (!d) return true;   // 這個指令跟 default-src 都沒寫：不限制
  const list = csp[d];
  if (list.includes("'none'")) return false;
  return list.some(s => {
    if (s === '*' || s === 'https:') return true;
    const h = s.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/:\d+$/, '');
    if (h.startsWith('*.')) return host.endsWith(h.slice(1));
    return h === host;
  });
}

// ---------- 原始碼 ----------
function readSources() {
  const files = [];
  const walk = d => { if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else if (/\.(js|html|css)$/.test(f) && !/\.min\.js$/.test(f)) files.push(p); } };
  ['js', 'templates', 'css'].forEach(walk);
  for (const f of fs.readdirSync('.')) if (/\.html$/.test(f) || f === 'sw.js' || f === 'support.js') files.push(f);
  return files.map(f => ({ f, s: fs.readFileSync(f, 'utf8') }));
}
// 某頁實際會載入的原始碼：app.html 是單頁應用，js/ 與 templates/ 全部算它的；獨立頁看自己＋它 <script src> 的本站 js
function sourcesFor(dest, all) {
  const name = dest.replace(/^\//, '');
  if (name === 'app.html') return all.filter(x => x.f === 'app.html' || x.f.startsWith('js' + path.sep) || x.f.startsWith('templates' + path.sep) || x.f === 'support.js');
  const me = all.find(x => x.f === name); if (!me) return [];
  const scripts = [...me.s.matchAll(/<script[^>]+src=["']\.?\/?(js\/[^"'?]+)/g)].map(m => m[1].replace('.min.js', '.js').split('/').join(path.sep));
  return [me, ...all.filter(x => scripts.includes(x.f))];
}

// ---------- 檢查 ----------
function check(vercel, all) {
  const routes = vercel.routes || [];
  // 新式 headers 區塊（目前沒用；有的話轉成 continue 路由一起算）
  for (const h of vercel.headers || []) routes.unshift({ src: h.source.replace(/:(\w+)\*/g, '(?<$1>.*)').replace(/:(\w+)/g, '(?<$1>[^/]+)'), headers: Object.fromEntries((h.headers || []).map(x => [x.key, x.value])), continue: true });
  const fails = [], warns = [], seen = [];
  const standalone = [...new Set(routes.map(r => r.dest).filter(d => /^\/[A-Za-z0-9_-]+\.html$/.test(d || '') && !d.startsWith('/share/')))];
  const urls = ['/', '/app.html', '/db/songs/karaoke', '/karaoke', '/event/rank', ...standalone.filter(d => d !== '/app.html')];
  const sameOriginFrames = all.some(x => /<iframe[^>]+(data-)?src=["'](\.\/|\/)?[a-z-]+\.html|<iframe[^>]+data-src=["']\{\{/.test(x.s));
  for (const url of urls) {
    const r = resolve(routes, url);
    if (!/\.html$/.test(r.dest)) continue;
    const src = sourcesFor(r.dest, all);
    const where = `${url}${r.via ? '（' + r.via.join(' ') + '）' : ''} → ${r.dest}［路由 ${r.src}］`;
    seen.push(where);
    const pp = parsePP(r.headers['permissions-policy']);
    for (const F of FEATURES) {
      const hit = src.find(x => F.re.test(x.s)); if (!hit) continue;
      if (!ppAllows(pp, F.feature, 'self')) fails.push(`${where}\n     Permissions-Policy 擋掉了 ${F.feature}（${F.feature}=(${(pp[F.feature] || []).join(' ')})），但 ${hit.f} 有用到：${F.why}。要改成 ${F.feature}=(self)`);
    }
    for (const E of EMBEDS) {
      const hit = src.find(x => E.re.test(x.s)); if (!hit) continue;
      for (const f of E.features) for (const o of E.origins) if (!ppAllows(pp, f, o)) fails.push(`${where}\n     Permissions-Policy 的 ${f}=(${(pp[f] || []).join(' ')}) 沒有包含 ${o}，${E.why} 會用不到 ${f}（${hit.f}）`);
    }
    const xfo = String(r.headers['x-frame-options'] || '').toUpperCase();
    const csp = parseCSP(r.headers['content-security-policy']);
    if (sameOriginFrames && xfo === 'DENY') fails.push(`${where}\n     X-Frame-Options: DENY，但站上有同源 iframe（app.html 內嵌 index.html?embed=…、templates/*.html 內嵌獨立頁）；要用 SAMEORIGIN`);
    if (sameOriginFrames && csp['frame-ancestors'] && !csp['frame-ancestors'].some(s => s === "'self'" || s === '*')) fails.push(`${where}\n     CSP frame-ancestors ${csp['frame-ancestors'].join(' ')} 沒有 'self'，站內 iframe 會被擋`);
    if (Object.keys(csp).length) {
      const text = src.map(x => x.s).join('\n');
      for (const [host, dirs, why] of RESOURCES) {
        if (!text.includes(host)) continue;
        for (const d of dirs) if (!cspAllows(csp, d, host)) fails.push(`${where}\n     CSP 的 ${d}${csp[d] ? '' : '（沿用 ' + (FALLBACK[d] || '') + '）'} 擋掉了 ${host}：${why}`);
      }
    }
  }
  // 程式碼裡的外部網域 vs RESOURCES 表（只在有設 CSP 時才重要，平常當提醒）
  const anyCSP = urls.some(u => resolve(routes, u).headers['content-security-policy']);
  const found = new Set();
  for (const x of all) for (const m of x.s.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(?=[/'"`\s:?]|$)/gi)) found.add(m[1].toLowerCase());
  const known = new Set(RESOURCES.map(r => r[0]));
  const unknown = [...found].filter(h => !known.has(h) && !LINK_ONLY.test(h) && !/^(localhost|127\.|example\.)/.test(h));
  const stale = [...known].filter(h => !found.has(h));
  if (stale.length) warns.push(`RESOURCES 表裡這些網域在程式碼裡已經找不到，可以拿掉：${stale.join('、')}`);
  if (unknown.length) (anyCSP ? fails : warns).push(`程式碼裡有 RESOURCES／LINK_ONLY 表沒列的外部網域（${anyCSP ? '有設 CSP，請確認要不要放行' : '目前沒設 CSP，只是提醒更新表'}）：${unknown.join('、')}`);
  return { fails, warns, seen, anyCSP };
}

// ---------- 自我測試：這些錯一定要被抓到 ----------
const all = readSources();
const VPATH = process.env.VERCEL || 'vercel.json';
const vercel = JSON.parse(fs.readFileSync(VPATH, 'utf8'));
let bad = 0;
{
  const clone = JSON.parse(JSON.stringify(vercel));
  for (const r of clone.routes) if (r.headers && r.headers['permissions-policy']) r.headers['permissions-policy'] = r.headers['permissions-policy'].replace(/microphone=\([^)]*\)/, 'microphone=()');
  const r1 = check(clone, all);
  if (!r1.fails.some(f => /擋掉了 microphone/.test(f) && /karaoke/.test(f))) { bad++; console.log('FAIL 自我測試：microphone=() 應該要被抓到（/db/songs/karaoke）卻沒有'); }
  const clone2 = JSON.parse(JSON.stringify(vercel));
  for (const r of clone2.routes) if (r.headers && r.headers['permissions-policy']) r.headers['content-security-policy'] = "default-src 'self'; img-src 'self' data: https://storage.pjsk.moe; frame-ancestors 'self'";
  const r2 = check(clone2, all);
  for (const want of [/connect-src.*擋掉了 storage\.sekai\.best/, /img-src 擋掉了 storage\.sekai\.best/, /frame-src.*擋掉了 www\.youtube\.com/, /connect-src.*擋掉了 games\.project-sekai-center\.com/])
    if (!r2.fails.some(f => want.test(f))) { bad++; console.log('FAIL 自我測試：缺網域的 CSP 應該抓到 ' + want.source); }
  if (r2.fails.some(f => /img-src 擋掉了 storage\.pjsk\.moe/.test(f))) { bad++; console.log('FAIL 自我測試：img-src 有列 storage.pjsk.moe 卻被判成擋掉'); }
  const clone3 = JSON.parse(JSON.stringify(vercel));
  for (const r of clone3.routes) if (r.headers && r.headers['x-frame-options']) r.headers['x-frame-options'] = 'DENY';
  if (!check(clone3, all).fails.some(f => /X-Frame-Options: DENY/.test(f))) { bad++; console.log('FAIL 自我測試：X-Frame-Options: DENY 應該要被抓到'); }
  if (!bad) console.log('ok   自我測試：假的 microphone=()、缺網域的 CSP、X-Frame-Options: DENY 都有抓到');
}

// ---------- 真的檢查 ----------
const res = check(vercel, all);
for (const w of res.warns) console.log('warn ' + w);
for (const f of res.fails) console.log('FAIL ' + f);
if (process.env.VERBOSE) for (const s of res.seen) console.log('     看過：' + s);
const n = res.fails.length + bad;
console.log(`${n ? 'FAIL' : 'ok  '} 回應標頭：${res.seen.length} 個網址（${res.anyCSP ? '有' : '沒有'}設 CSP），${res.fails.length} 個問題${bad ? '、自我測試 ' + bad + ' 項沒過' : ''}`);
process.exit(n ? 1 : 0);
