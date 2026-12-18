/* 匿名使用統計與前端錯誤回報（/t）。

   為什麼自己做而不接 Google Analytics：這站的問題是「不知道誰在用哪一頁、壞在哪」，
   要的只是頁面次數、裝置、來源、語言與錯誤訊息，不需要跨站追蹤。自己收：
   - 不用 cookie、不存 IP。訪客只用「當天 + IP + UA + 站方密鑰」的雜湊前 12 碼辨識，
     隔天雜湊就換，無法跨日串起同一個人；資料 90 天後刪。
   - 前端尊重「不要追蹤」（DNT／GPC）與設定頁的開關；爬蟲 UA 直接丟掉。
   - 只收白名單欄位：頁面 id、裝置（m/d）、來源主機名、介面語言、伺服器（tw/jp）、
     錯誤訊息（截 200 字）、程式版本戳。其他任何欄位一律忽略。
   - 瀏覽器類別（ua 欄，例如 ios17-safari、android-chrome130）由 Worker 從 User-Agent 推，前端不必多送；
     只留作業系統、瀏覽器與主版本號，完整 UA 不存。錯誤週報（teleweekly.js）拿來看哪種瀏覽器在壞。
   - POST 用 text/plain（sendBeacon 的 Blob）：不觸發 preflight，關分頁那一刻也送得出去。
   - Web Vitals（k='wv'，js/vitals.js）：每次開站一組 LCP／CLS／INP，msg 存指標名、val 存數值（毫秒；CLS 無單位）。
     管理員儀表板看中位數與 p75（可分手機／桌機）；GET /t/vitals 公開近 28 天的彙總（說明頁顯示），每 IP 每分鐘最多 20 次、
     Worker 快取 30 分鐘。只收白名單指標與合理範圍內的數字（LCP／INP 0～60 秒、CLS 0～10）。

   表結構由 Worker 自己確保（跟 push.js 一樣，部署用的 token 不一定能跑 D1 遷移），
   sql/019_telemetry.sql 是同一份結構的紀錄。 */

import { allowOrigin, corsHeaders } from './cors.js';

const KEEP_DAYS = 90;
const MAX_EVENTS = 20;          // 一次最多幾筆
const MAX_BODY = 8 * 1024;      // 一次最多幾 bytes
const RATE_N = 30, RATE_MS = 60_000;   // 每個 IP 每分鐘最多幾次 POST
const PAGE_RE = /^[a-z][a-z0-9_]{0,23}$/;
const KINDS = new Set(['pv', 'err', 'dat', 'wv', 'ck']);   // ck：宣傳卡等按鈕的點擊（m＝按鈕代號）
/* Web Vitals：指標 → 合理範圍（超出的多半是分頁在背景、量錯，不收） */
export const VITALS = { LCP: 60000, INP: 60000, CLS: 10 };
const VITAL_DAYS = 28, VITAL_CAP = 20000, VRATE_N = 20;
const LANGS = new Set(['zh-TW', 'zh-CN', 'en', 'ja']);
const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|discordbot|telegrambot|whatsapp|line-poker|playwright|puppeteer|phantom/i;

let _schema = null;
export function ensureTeleSchema(db) {
  if (!_schema) {
    _schema = (async () => {
      await db.batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS tele_raw (
          t INTEGER NOT NULL, day TEXT NOT NULL, k TEXT NOT NULL, page TEXT NOT NULL DEFAULT '',
          dev TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '',
          srv TEXT NOT NULL DEFAULT '', vh TEXT NOT NULL DEFAULT '', msg TEXT NOT NULL DEFAULT '', ver TEXT NOT NULL DEFAULT '')`),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_tele_t ON tele_raw(t)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_tele_day_k ON tele_raw(day, k)'),
        db.prepare('CREATE TABLE IF NOT EXISTS ops_state (key TEXT PRIMARY KEY, val TEXT NOT NULL, t INTEGER NOT NULL)'),
        db.prepare('CREATE TABLE IF NOT EXISTS tele_online (vh TEXT PRIMARY KEY, t INTEGER NOT NULL)'),   // 即時在線：每個訪客最後一次心跳（只留 1 小時）
      ]);
      // 瀏覽器類別欄是後來加的：舊表補一欄（已經有了會報 duplicate column，忽略）
      try { await db.prepare("ALTER TABLE tele_raw ADD COLUMN ua TEXT NOT NULL DEFAULT ''").run(); }
      catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
      // Web Vitals 的數值欄也是後來加的（k='wv' 才有值）
      try { await db.prepare('ALTER TABLE tele_raw ADD COLUMN val REAL').run(); }
      catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    })().catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
/* 測試會換一個資料庫再跑一次 */
export function _resetTeleSchema() { _schema = null; }

/* 台北的「今天」：台服玩家的一天，跟儀表板其他統計一致 */
export const dayKey = (ms) => new Date((ms == null ? Date.now() : ms) + 8 * 3600 * 1000).toISOString().slice(0, 10);

async function visitorHash(secret, ip, ua, day) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(secret || '') + '|' + day + '|' + ip + '|' + ua));
  return [...new Uint8Array(buf)].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
}

const _rate = new Map(), _vrate = new Map();
function rateOk(ip, now, map = _rate, max = RATE_N) {
  if (map.size > 5000) map.clear();
  const r = map.get(ip);
  if (!r || now - r.t0 > RATE_MS) { map.set(ip, { t0: now, n: 1 }); return true; }
  r.n++;
  return r.n <= max;
}
export function _resetRate() { _rate.clear(); _vrate.clear(); _vcache = null; }

/* 瀏覽器類別：作業系統＋瀏覽器＋主版本號，例如 ios17-safari、android-chrome130、win-edge131、mac-app。
   iOS 上每個瀏覽器都是 WebKit，真正決定行為的是 iOS 版本，所以 iOS 記系統版本、其他記瀏覽器版本。
   App 內建瀏覽器（LINE、Facebook／Instagram、微信）與 WebView 常有自己的毛病，另外分出來。 */
export function uaClass(ua) {
  const s = String(ua || '');
  if (!s) return '';
  const mm = re => { const m = re.exec(s); return m ? m[1] : ''; };
  let os = /iPhone|iPad|iPod/.test(s) ? 'ios' : /Android/.test(s) ? 'android' : /Windows/.test(s) ? 'win'
    : /CrOS/.test(s) ? 'cros' : /Macintosh|Mac OS X/.test(s) ? 'mac' : /Linux/.test(s) ? 'linux' : 'other';
  let b = '', v = '';
  if (/SEKAICenterMac\//.test(s)) b = 'app';
  else if (/\bLine\//.test(s)) b = 'line';
  else if (/FBAN|FBAV|Instagram/.test(s)) b = 'meta';
  else if (/MicroMessenger/.test(s)) b = 'wechat';
  else if (/EdgA?\/|EdgiOS\//.test(s)) { b = 'edge'; v = mm(/Edg(?:A|iOS)?\/(\d+)/); }
  else if (/SamsungBrowser\//.test(s)) { b = 'samsung'; v = mm(/SamsungBrowser\/(\d+)/); }
  else if (/OPR\/|OPiOS\//.test(s)) { b = 'opera'; v = mm(/(?:OPR|OPiOS)\/(\d+)/); }
  else if (/Firefox\/|FxiOS\//.test(s)) { b = 'firefox'; v = mm(/(?:Firefox|FxiOS)\/(\d+)/); }
  else if (os === 'android' && /; wv\)/.test(s)) b = 'webview';
  else if (/CriOS\/|Chrome\//.test(s)) { b = 'chrome'; v = mm(/(?:CriOS|Chrome)\/(\d+)/); }
  else if (/Safari\//.test(s)) { b = 'safari'; v = mm(/Version\/(\d+)/); }
  else if (os === 'ios' && /AppleWebKit/.test(s)) b = 'webview';
  else b = 'other';
  if (os === 'ios') { os += mm(/OS (\d+)_/); v = ''; }
  return (os + '-' + b + v).slice(0, 24);
}

/* 來源主機名：只留主機、去掉 www、本站自己的不算來源 */
function refHost(v, env) {
  const s = String(v || '').trim().toLowerCase().slice(0, 120);
  if (!s) return '';
  let h = s;
  try { if (/^[a-z]+:\/\//.test(s)) h = new URL(s).hostname; } catch (e) { return ''; }
  h = h.replace(/^www\./, '');
  if (!/^[a-z0-9.-]{1,60}$/.test(h)) return '';
  let site = '';
  try { site = new URL(String(env.SITE_BASE || 'https://project-sekai-center.com')).hostname.replace(/^www\./, ''); } catch (e) {}
  if (h === site || h.endsWith('.' + site)) return '';
  return h;
}

function cleanEvent(e, env) {
  if (!e || typeof e !== 'object') return null;
  const k = String(e.k || '');
  if (!KINDS.has(k)) return null;
  const page = PAGE_RE.test(String(e.p || '')) ? String(e.p) : '';
  const dev = e.d === 'm' ? 'm' : e.d === 'd' ? 'd' : '';
  const lang = LANGS.has(e.l) ? e.l : '';
  const srv = e.s === 'jp' ? 'jp' : e.s === 'tw' ? 'tw' : '';
  const ver = /^[a-z0-9]{1,12}$/i.test(String(e.v || '')) ? String(e.v) : '';
  if (k === 'wv') {   // Web Vitals：指標名＋數值，數值要在合理範圍
    const n = String(e.n || ''), x = Number(e.x);
    if (!Object.prototype.hasOwnProperty.call(VITALS, n) || !Number.isFinite(x) || x < 0 || x > VITALS[n]) return null;
    return { k, page, dev, ref: '', lang, srv, msg: n, ver, val: n === 'CLS' ? Math.round(x * 10000) / 10000 : Math.round(x) };
  }
  let msg = '';
  if (k !== 'pv') {
    msg = String(e.m || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 200);
    if (!msg) return null;
  }
  return { k, page, dev, ref: k === 'pv' ? refHost(e.r, env) : '', lang, srv, msg, ver };
}

/* 百分位數（最近排名法：p 落在哪一筆就取那一筆，不內插）。xs 要先排好 */
export function pct(xs, p) {
  if (!xs.length) return null;
  return xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(p * xs.length) - 1))];
}
/* Web Vitals 彙總：{ LCP: { n, p50, p75, good, m: {n,p50,p75}, d: {...} }, CLS: …, INP: … }。
   good＝達到 Google 的「良好」門檻（LCP ≤ 2.5 秒、CLS ≤ 0.1、INP ≤ 200 毫秒）的比例。每個指標最多看最近 2 萬筆 */
const GOOD = { LCP: 2500, CLS: 0.1, INP: 200 };
export async function vitalsReport(db, days) {
  await ensureTeleSchema(db);
  const since = Math.floor(Date.now() / 1000) - Math.max(1, Math.min(90, Number(days) || VITAL_DAYS)) * 86400;
  const out = {};
  for (const n of Object.keys(VITALS)) {
    const rows = (await db.prepare("SELECT dev, val FROM tele_raw WHERE k='wv' AND msg=? AND t >= ? AND val IS NOT NULL ORDER BY t DESC LIMIT ?").bind(n, since, VITAL_CAP).all()).results || [];
    const sum = list => { const xs = list.map(r => Number(r.val)).filter(Number.isFinite).sort((a, b) => a - b); return { n: xs.length, p50: pct(xs, 0.5), p75: pct(xs, 0.75), good: xs.length ? Math.round(xs.filter(x => x <= GOOD[n]).length / xs.length * 1000) / 10 : null }; };
    out[n] = Object.assign(sum(rows), { m: sum(rows.filter(r => r.dev === 'm')), d: sum(rows.filter(r => r.dev === 'd')) });
  }
  return out;
}
let _vcache = null;   // 公開彙總：Worker 實例內快取 30 分鐘（另外交給 Cloudflare 邊緣快取）
async function publicVitals(req, env, h) {
  const ip = req.headers.get('CF-Connecting-IP') || '0.0.0.0', now = Date.now();
  if (!rateOk(ip, now, _vrate, VRATE_N)) return new Response(JSON.stringify({ error: 'rate' }), { status: 429, headers: { ...h, 'content-type': 'application/json', 'retry-after': '60' } });
  if (!env.DB) return new Response(JSON.stringify({ days: VITAL_DAYS, metrics: null }), { status: 200, headers: { ...h, 'content-type': 'application/json' } });
  if (!_vcache || now - _vcache.at > 30 * 60e3) {
    try { _vcache = { at: now, body: JSON.stringify({ days: VITAL_DAYS, at: Math.floor(now / 1000), good: GOOD, metrics: await vitalsReport(env.DB, VITAL_DAYS) }) }; }
    catch (e) {
      /* 以前 D1 一時查不到就回 503，手上明明有 30 分鐘前算好的那份；改成繼續給舊的，一分鐘後再重算 */
      if (!_vcache) return new Response(JSON.stringify({ error: 'db' }), { status: 503, headers: { ...h, 'content-type': 'application/json' } });
      _vcache.at = now - 29 * 60e3;
    }
  }
  return new Response(_vcache.body, { status: 200, headers: { ...h, 'content-type': 'application/json', 'cache-control': 'public, max-age=1800' } });
}

/* GET /t/total：開站到今天的累積瀏覽數（公開；90 天前已刪的列加回 ops_state 的累積），每個執行個體記 10 分鐘 */
let _tcache = { at: 0, body: '' };
export function _resetTotal() { _tcache = { at: 0, body: '' }; }
async function totals(env) {
  const now = Date.now();
  if (!_tcache.body || now - _tcache.at > 600e3) {
    await ensureTeleSchema(env.DB);
    const r = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(day) AS d FROM tele_raw WHERE k = 'pv'").first();
    const a = await stateGet(env.DB, 'tele:pvArchived'), arc = a ? JSON.parse(a.val) : { n: 0, since: '' };
    /* 累積流量（Cloudflare 網域每日總請求數，worker/src/traffic.js 每天補）：有設 CF_ANALYTICS_TOKEN、補到資料才有 */
    /* 兩個來源（Cloudflare cf:sync、Vercel vc:sync）都有時，用數字比較大的那個 */
    const src = async k => { try { const c = await stateGet(env.DB, k); const j = c ? JSON.parse(c.val) : null; return j && j.total > 0 && j.since ? { requests: Math.round(j.total), since: j.since } : null; } catch (e) { return null; } };
    const cf = await src('cf:sync'), vc = await src('vc:sync');
    /* 不設權杖也有的累積流量：2025-12-18～2026-12-16 從主機帳單逐日加總（被截斷的日子用前後推估、最近 30 天用網域後台的總請求）＝ TRAFFIC_BASE，
       之後每多一次頁面瀏覽約等於 TRAFFIC_PER_VIEW 個請求（最近 30 天兩邊對照算出來的）往上加。設 TRAFFIC_BASE=0 關掉 */
    const base = env.TRAFFIC_BASE != null ? Number(env.TRAFFIC_BASE) : 1344700;
    let est = null;
    if (base > 0) {
      const after = await env.DB.prepare("SELECT COUNT(*) AS n FROM tele_raw WHERE k = 'pv' AND day >= ?").bind(env.TRAFFIC_BASE_DAY || '2026-12-17').first();
      est = { requests: Math.round(base + (Number(after && after.n) || 0) * (Number(env.TRAFFIC_PER_VIEW) || 26)), since: env.TRAFFIC_SINCE || '2025-12-18' };
    }
    const traffic = [cf, vc, est].filter(Boolean).sort((x, y) => y.requests - x.requests)[0] || null;   // 幾個來源裡數字最大的那個
    _tcache = { at: now, body: JSON.stringify(Object.assign({ views: (Number(arc.n) || 0) + (Number(r && r.n) || 0), since: arc.since || (r && r.d) || '' }, traffic ? { traffic } : {})) };
  }
  return JSON.parse(_tcache.body);
}
/* POST /t/ping：頁面開著時每分鐘一次心跳，記下這個訪客（每日雜湊，不存 IP）最後出現的時間；回目前在線人數（近 ONLINE_S 秒有心跳）＋累積瀏覽 */
const ONLINE_S = 150;
const _prate = new Map();
let _ocache = { at: 0, n: 0 };
export function _resetOnline() { _ocache = { at: 0, n: 0 }; _prate.clear(); }
async function publicPing(req, env, h) {
  const jh = { ...h, 'content-type': 'application/json' };
  if (!allowOrigin(req, env)) return new Response(null, { status: 403, headers: h });
  if (!env.DB) return new Response('{}', { status: 503, headers: jh });
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua)) return new Response(null, { status: 204, headers: h });
  const ip = req.headers.get('CF-Connecting-IP') || '0.0.0.0', now = Date.now();
  if (!rateOk(ip, now, _prate, 60)) return new Response(null, { status: 429, headers: h });
  try {
    await ensureTeleSchema(env.DB);
    const t = Math.floor(now / 1000), vh = await visitorHash(env.SESSION_SECRET, ip, ua, dayKey(now));
    await env.DB.prepare('INSERT INTO tele_online (vh, t) VALUES (?, ?) ON CONFLICT(vh) DO UPDATE SET t = excluded.t').bind(vh, t).run();
    if (now - _ocache.at > 15e3) {
      const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM tele_online WHERE t >= ?').bind(t - ONLINE_S).first();
      _ocache = { at: now, n: Math.max(1, Number(r && r.n) || 0) };
    }
    const tot = await totals(env);
    return new Response(JSON.stringify(Object.assign({ online: _ocache.n }, tot)), { status: 200, headers: jh });
  } catch (e) {
    return new Response('{}', { status: 503, headers: jh });
  }
}
async function publicTotal(env, h) {
  const jh = { ...h, 'content-type': 'application/json' };
  if (!env.DB) return new Response('{}', { status: 503, headers: jh });
  try { const tot = await totals(env); return new Response(JSON.stringify(tot), { status: 200, headers: { ...jh, 'cache-control': 'public, max-age=600' } }); }
  catch (e) { return new Response(_tcache.body || '{}', { status: _tcache.body ? 200 : 503, headers: jh }); }
}

export async function handleTelemetry(req, env, url) {
  const h = { ...corsHeaders(req, env), 'cache-control': 'no-store' };
  if (url && url.pathname === '/t/ping') {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'Content-Type', 'access-control-max-age': '86400' } });
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: h });
    return publicPing(req, env, h);
  }
  if (url && url.pathname === '/t/total') {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400' } });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: h });
    return publicTotal(env, h);
  }
  if (url && url.pathname === '/t/vitals') {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'access-control-allow-methods': 'GET, OPTIONS', 'access-control-max-age': '86400' } });
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: h });
    return publicVitals(req, env, h);
  }
  if (req.method === 'OPTIONS') {
    h['access-control-allow-methods'] = 'POST, OPTIONS';
    h['access-control-allow-headers'] = 'Content-Type';
    h['access-control-max-age'] = '86400';
    return new Response(null, { status: 204, headers: h });
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: h });
  // 只收本站（含 www、本機開發）送來的；沒有 Origin 的不是瀏覽器
  if (!allowOrigin(req, env)) return new Response(null, { status: 403, headers: h });
  if (!env.DB) return new Response(null, { status: 204, headers: h });
  const ua = req.headers.get('User-Agent') || '';
  if (!ua || BOT_RE.test(ua)) return new Response(null, { status: 204, headers: h });
  const ip = req.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const now = Date.now();
  if (!rateOk(ip, now)) return new Response(null, { status: 429, headers: h });
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_BODY) return new Response(null, { status: 413, headers: h });
  let text = '';
  try { text = await req.text(); } catch (e) { return new Response(null, { status: 400, headers: h }); }
  if (text.length > MAX_BODY) return new Response(null, { status: 413, headers: h });
  let body = null;
  try { body = JSON.parse(text); } catch (e) { return new Response(null, { status: 400, headers: h }); }
  const list = Array.isArray(body && body.e) ? body.e.slice(0, MAX_EVENTS) : [];
  const rows = list.map(e => cleanEvent(e, env)).filter(Boolean);
  if (!rows.length) return new Response(null, { status: 204, headers: h });
  const day = dayKey(now);
  const vh = await visitorHash(env.SESSION_SECRET, ip, ua, day);
  const uc = uaClass(ua);
  try {
    await ensureTeleSchema(env.DB);
    const t = Math.floor(now / 1000);
    await env.DB.batch(rows.map(r => env.DB.prepare(
      'INSERT INTO tele_raw (t, day, k, page, dev, ref, lang, srv, vh, msg, ver, ua, val) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(t, day, r.k, r.page, r.dev, r.ref, r.lang, r.srv, vh, r.msg, r.ver, uc, r.val == null ? null : r.val)));
  } catch (e) {
    console.error('telemetry insert', e && e.message);
  }
  return new Response(null, { status: 204, headers: h });
}

/* 管理員儀表板用的彙總（admin.js 已驗過身分）。days 1～90，預設 30。 */
export async function teleReport(db, days, ver) {
  await ensureTeleSchema(db);
  const d = Math.max(1, Math.min(90, Number(days) || 30));
  const vf = /^[a-z0-9]{1,12}$/i.test(String(ver || '')) ? String(ver) : '';   // 錯誤清單只看某一版（版本戳）
  const since = Math.floor(Date.now() / 1000) - d * 86400;
  const all = async (sql, ...a) => ((await db.prepare(sql).bind(...a).all()).results || []);
  const n = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const daily = (await all(`SELECT day, SUM(k='pv') AS views, COUNT(DISTINCT CASE WHEN k='pv' THEN vh END) AS uniq,
      SUM(k='err') AS errs, SUM(k='dat') AS dats FROM tele_raw WHERE t >= ? GROUP BY day ORDER BY day`, since))
    .map(r => ({ day: r.day, views: n(r.views), uniq: n(r.uniq), errs: n(r.errs), dats: n(r.dats) }));
  const dim = async (col, lim) => (await all(`SELECT ${col} AS v, COUNT(*) AS n, COUNT(DISTINCT vh) AS u FROM tele_raw
      WHERE k='pv' AND t >= ? AND ${col} <> '' GROUP BY ${col} ORDER BY n DESC LIMIT ?`, since, lim || 20))
    .map(r => ({ v: r.v, n: n(r.n), u: n(r.u) }));
  const errors = (await all(`SELECT k, msg, page, ver, COUNT(*) AS n, MAX(t) AS last, GROUP_CONCAT(DISTINCT ua) AS uas FROM tele_raw
      WHERE k IN ('err','dat') AND t >= ? ${vf ? 'AND ver = ?' : ''} GROUP BY k, msg, page, ver ORDER BY n DESC LIMIT 60`, ...(vf ? [since, vf] : [since])))
    .map(r => ({ k: r.k, msg: r.msg, page: r.page, ver: r.ver, n: n(r.n), last: n(r.last), ua: String(r.uas || '').split(',').filter(Boolean).slice(0, 4) }));
  // 有哪些版本出過錯（新的在前）：後台的版本篩選
  const vers = (await all(`SELECT ver AS v, COUNT(*) AS n, MIN(t) AS first, MAX(t) AS last FROM tele_raw
      WHERE k IN ('err','dat') AND t >= ? AND ver <> '' GROUP BY ver ORDER BY last DESC LIMIT 30`, since))
    .map(r => ({ v: r.v, n: n(r.n), first: n(r.first), last: n(r.last) }));
  /* 每一頁的次數、人次、最後一次被看的時間（不設筆數上限）：後台「哪些功能沒人用」拿去跟網站的頁面清單比，
     清單裡有、這裡沒有的就是這段期間 0 次 */
  const usage = (await all(`SELECT page, COUNT(*) AS n, COUNT(DISTINCT day || vh) AS u, MAX(t) AS last FROM tele_raw
      WHERE k='pv' AND t >= ? AND page <> '' GROUP BY page`, since))
    .map(r => ({ v: r.page, n: n(r.n), u: n(r.u), last: n(r.last) }));
  /* 點擊（k='ck'）：按鈕代號 → 次數、人次（每日不重複） */
  const clicks = (await all(`SELECT msg, COUNT(*) AS n, COUNT(DISTINCT day || vh) AS u FROM tele_raw
      WHERE k='ck' AND t >= ? GROUP BY msg ORDER BY n DESC LIMIT 30`, since))
    .map(r => ({ v: r.msg, n: n(r.n), u: n(r.u) }));
  const today = dayKey();
  const tot = daily.reduce((a, r) => ({ views: a.views + r.views, errs: a.errs + r.errs, dats: a.dats + r.dats }), { views: 0, errs: 0, dats: 0 });
  const uniq = n(((await all('SELECT COUNT(DISTINCT day || vh) AS u FROM tele_raw WHERE k=\'pv\' AND t >= ?', since))[0] || {}).u);
  const td = daily.find(r => r.day === today) || { views: 0, uniq: 0, errs: 0, dats: 0 };
  return {
    days: d, today: td, totals: { ...tot, uniq },   // uniq 是「每日不重複訪客」的加總（跨日無法辨識同一人）
    daily, pages: await dim('page', 60), devices: await dim('dev', 3), refs: await dim('ref', 25), langs: await dim('lang', 4), srv: await dim('srv', 2),
    errors, usage, clicks, since, ver: vf, vers, vitals: await vitalsReport(db, d),
  };
}

/* 每小時：刪 90 天前的原始列 */
export async function teleMaintain(db) {
  await ensureTeleSchema(db);
  const cut = Math.floor(Date.now() / 1000) - KEEP_DAYS * 86400;
  /* 刪之前把要刪的瀏覽數記進累積（站上「累積瀏覽」從開站算起，原始列只留 90 天） */
  const old = await db.prepare("SELECT COUNT(*) AS n, MIN(day) AS d FROM tele_raw WHERE t < ? AND k = 'pv'").bind(cut).first();
  if (old && Number(old.n) > 0) {
    const a = await stateGet(db, 'tele:pvArchived'), prev = a ? JSON.parse(a.val) : { n: 0, since: '' };
    await stateSet(db, 'tele:pvArchived', JSON.stringify({ n: (Number(prev.n) || 0) + Number(old.n), since: prev.since || old.d || '' }));
  }
  await db.prepare('DELETE FROM tele_raw WHERE t < ?').bind(cut).run();
  await db.prepare('DELETE FROM tele_online WHERE t < ?').bind(Math.floor(Date.now() / 1000) - 3600).run();
}

/* ops_state：給資料管線檢查等雜項存狀態用（key → 字串） */
export async function stateGet(db, key) {
  await ensureTeleSchema(db);
  const r = await db.prepare('SELECT val, t FROM ops_state WHERE key = ?').bind(key).first();
  return r ? { val: r.val, t: Number(r.t) } : null;
}
export async function stateSet(db, key, val) {
  await ensureTeleSchema(db);
  await db.prepare('INSERT INTO ops_state (key, val, t) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET val = excluded.val, t = excluded.t')
    .bind(key, String(val), Math.floor(Date.now() / 1000)).run();
}
