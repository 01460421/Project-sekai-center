/* 錯誤週報（GET /tele/weekly?days=7&top=15）：把 /t 收到的前端錯誤（tele_raw 的 err／dat 列）正規化後分組，
   列出最常發生的前幾名，讓維護者每週主動修最多人踩到的問題。

   - 正規化（normMsg）：去掉數字（接在英文單字後面的像 top100 保留）、十六進位 id、UUID、網址參數、檔名雜湊與瀏覽器加的「Uncaught」前綴，
     同一個問題不會因為行號、播放秒數、版本戳不同而拆成幾十組。HTTP 狀態碼保留（404 和 500 是不同問題）。
   - 每組給：次數、受影響人次（當天不重複訪客的加總，跨日無法辨識同一人）、手機／桌機與瀏覽器分布、
     頁面、程式版本、期間內首次與最後出現時間、跟上一期（同樣天數）比的增減、3 則原始訊息當範例。
   - 只讀：不寫任何資料表。原始列 90 天後由 telemetry.js 的 teleMaintain 每小時清掉，所以 days 最多 30（還要留上一期比較）。

   權限兩種，任一即可：
   - 管理員登入（跟 /admin/* 一樣看 session cookie 的 is_admin；未登入與非管理員都回 403，body 分辨）。後台「錯誤週報」區塊用這個。
   - 機器金鑰：請求帶 x-weekly-token: <ERROR_WEEKLY_TOKEN>（Cloudflare secret 或後台「金鑰」都能設，24 字以上；沒設＝這條路關閉）。
     GitHub Actions 的 .github/workflows/error-weekly.yml 用這個，同一串存成 repo secret ERROR_WEEKLY_TOKEN。 */

import { corsHeaders, preflight } from './cors.js';
import { ensureTeleSchema } from './telemetry.js';

const DAY = 86400;
const MAX_ROWS = 20000;   // 一期最多讀幾列原始錯誤（前端同一則訊息一分鐘只送一次，正常一週遠低於此）

/* 錯誤訊息 → 分組用的簽名 */
export function normMsg(m) {
  let s = String(m || '');
  s = s.replace(/^\s*Uncaught (?:\(in promise\) )?/, '');
  s = s.replace(/\b(https?:\/\/[^\s?#'"()<>：，]+)[?#][^\s'"()<>：，]*/g, '$1');      // 網址的 ?參數 與 #錨點
  s = s.replace(/([\w.\/-]*[\w-])\?(?=[\w-]+=)[^\s'"()<>：，]*/g, '$1');                // 路徑或檔名後面的 ?參數（/api/x?id=1、app.js?v=abc）
  s = s.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '*');  // UUID
  s = s.replace(/([\w])[.-](?=[0-9a-z_-]*\d)[0-9a-z_-]{6,}(?=\.(?:m?js|css|json|png|webp|jpe?g|svg|woff2?|mp3|m4a|ogg)\b)/gi, '$1-*');  // 檔名雜湊 chunk-3f9a2b1c.js
  s = s.replace(/\b(?=[0-9a-z_-]*\d)(?=[0-9a-z_-]*[a-z])[0-9a-z_-]{24,}\b/gi, '*');    // 長 token
  s = s.replace(/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{6,}\b/gi, '*');           // 十六進位 id／雜湊
  // 數字 → N；接在 3 個以上英文字母後面的是名稱的一部分（top100、utf8），保留
  s = s.replace(/(HTTP[\s/]?)?(?<![A-Za-z]{3}|\d)\d+(?:\.\d+)*/gi, (all, http) => (http && /^\d{3}$/.test(all.slice(http.length)) ? all : (http || '') + 'N'));
  return s.replace(/\s+/g, ' ').trim().slice(0, 160);
}

/* 分組 id：簽名的 FNV-1a 32 位雜湊（36 進位），每週固定，Issue 裡可以拿來追同一個問題 */
export function sigId(k, sig) {
  let h = 0x811c9dc5;
  const s = k + '|' + sig;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/* 計數用的表不能帶原型：頁面 id、版本戳是使用者送來的，'constructor' 這種字合格，
   用 {} 會讀到繼承來的函式，「函式 + 1」變成一串字，那一組的分布就壞了 */
const M = () => Object.create(null);
const topOf = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n).map(([v, c]) => ({ v, n: c }));

/* 純函式（測試直接餵假資料）。cur：這一期的原始列 { t, day, k, page, dev, ua, msg, ver, vh }；
   prev：上一期依 k+msg 分組的 { k, msg, n, first }。回傳依次數排序的分組。 */
export function aggregate(cur, prev, top) {
  const g = new Map();
  for (const r of cur) {
    const sig = normMsg(r.msg) || '(空白)';
    const key = r.k + '|' + sig;
    let x = g.get(key);
    if (!x) g.set(key, x = { id: sigId(r.k, sig), kind: r.k, sig, n: 0, prev: 0, users: new Set(), dev: M(), ua: M(), pages: M(), vers: M(), first: Infinity, last: 0, samples: [] });
    x.n++;
    if (r.vh) x.users.add(r.day + r.vh);
    const d = r.dev === 'm' || r.dev === 'd' ? r.dev : '?';
    x.dev[d] = (x.dev[d] || 0) + 1;
    x.ua[r.ua || '?'] = (x.ua[r.ua || '?'] || 0) + 1;
    x.pages[r.page || '?'] = (x.pages[r.page || '?'] || 0) + 1;
    if (r.ver) x.vers[r.ver] = (x.vers[r.ver] || 0) + 1;
    const t = Number(r.t) || 0;
    if (t < x.first) x.first = t;
    if (t > x.last) x.last = t;
    if (x.samples.length < 3 && !x.samples.includes(r.msg)) x.samples.push(r.msg);
  }
  const prevBy = new Map();
  for (const r of prev) {
    const key = r.k + '|' + (normMsg(r.msg) || '(空白)');
    const p = prevBy.get(key) || { n: 0, first: Infinity };
    p.n += Number(r.n) || 0;
    p.first = Math.min(p.first, Number(r.first) || Infinity);
    prevBy.set(key, p);
  }
  const out = [];
  for (const [key, x] of g) {
    const p = prevBy.get(key);
    const pn = p ? p.n : 0;
    const change = !pn ? 'new' : (x.n >= pn * 1.5 && x.n - pn >= 3) ? 'up' : (x.n <= pn / 1.5 && pn - x.n >= 3) ? 'down' : 'flat';
    out.push({
      id: x.id, kind: x.kind, sig: x.sig, n: x.n, prev: pn, delta: x.n - pn, change,
      users: x.users.size,
      dev: { m: x.dev.m || 0, d: x.dev.d || 0, other: x.dev['?'] || 0 },
      ua: topOf(x.ua, 5), pages: topOf(x.pages, 3), vers: topOf(x.vers, 3),
      first: x.first === Infinity ? 0 : x.first, firstSeen: Math.min(x.first, p && p.first !== Infinity ? p.first : Infinity),
      last: x.last, samples: x.samples,
    });
  }
  out.sort((a, b) => b.n - a.n || b.users - a.users || (a.sig < b.sig ? -1 : 1));
  // 上一期有、這一期完全沒出現的（可能修好了）：只給數量與前幾名，週報裡當「消失的問題」
  const gone = [];
  for (const [key, p] of prevBy) if (!g.has(key)) { const i = key.indexOf('|'); gone.push({ kind: key.slice(0, i), sig: key.slice(i + 1), prev: p.n }); }
  gone.sort((a, b) => b.prev - a.prev);
  return { groups: out.slice(0, top), sigs: out.length, gone: gone.slice(0, 5), goneN: gone.length };
}

export async function weeklyReport(db, opts = {}) {
  await ensureTeleSchema(db);
  const days = Math.max(1, Math.min(30, parseInt(opts.days, 10) || 7));
  const top = Math.max(1, Math.min(50, parseInt(opts.top, 10) || 15));
  const now = Math.floor((opts.now == null ? Date.now() : opts.now) / 1000);
  const from = now - days * DAY, pfrom = from - days * DAY;
  const all = async (sql, ...a) => ((await db.prepare(sql).bind(...a).all()).results || []);
  const cur = await all(`SELECT t, day, k, page, dev, ua, msg, ver, vh FROM tele_raw
      WHERE k IN ('err','dat') AND t >= ? AND t < ? ORDER BY t DESC LIMIT ?`, from, now + 1, MAX_ROWS + 1);
  const truncated = cur.length > MAX_ROWS;
  if (truncated) cur.length = MAX_ROWS;
  const prev = await all(`SELECT k, msg, COUNT(*) AS n, MIN(t) AS first FROM tele_raw
      WHERE k IN ('err','dat') AND t >= ? AND t < ? GROUP BY k, msg ORDER BY n DESC LIMIT ?`, pfrom, from, MAX_ROWS);
  const pv = await all(`SELECT SUM(t >= ?) AS cur, SUM(t < ?) AS prev, COUNT(DISTINCT CASE WHEN t >= ? THEN day || vh END) AS users
      FROM tele_raw WHERE k = 'pv' AND t >= ? AND t < ?`, from, from, from, pfrom, now + 1);
  const n = v => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const agg = aggregate(cur, prev, top);
  const errN = cur.length, prevN = prev.reduce((a, r) => a + n(r.n), 0);
  const pvCur = n(pv[0] && pv[0].cur), pvPrev = n(pv[0] && pv[0].prev);
  const rate = (e, v) => (v > 0 ? Math.round(e / v * 10000) / 10 : null);   // 每千次頁面的錯誤數
  const errUsers = new Set(cur.filter(r => r.vh).map(r => r.day + r.vh)).size;
  return {
    ok: true, days, top, from, to: now, generatedAt: now, truncated,
    totals: {
      n: errN, prev: prevN, js: cur.filter(r => r.k === 'err').length, dat: cur.filter(r => r.k === 'dat').length,
      sigs: agg.sigs, users: errUsers, pv: pvCur, pvPrev, pvUsers: n(pv[0] && pv[0].users),
      rate: rate(errN, pvCur), ratePrev: rate(prevN, pvPrev),
    },
    groups: agg.groups, gone: agg.gone, goneN: agg.goneN,
  };
}

function tokenOk(req, env) {
  const want = String(env.ERROR_WEEKLY_TOKEN || ''), got = String(req.headers.get('x-weekly-token') || '');
  if (want.length < 24 || got.length !== want.length) return false;
  let d = 0; for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ got.charCodeAt(i);   // 定時比較
  return d === 0;
}

/* getUser：() => Promise<user|null>（index.js 傳 currentUser 進來；測試換假的） */
export async function handleTeleWeekly(req, env, url, getUser) {
  if (req.method === 'OPTIONS') return preflight(req, env);
  const json = (o, status) => new Response(JSON.stringify(o), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...corsHeaders(req, env) },
  });
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);
  if (req.headers.get('x-weekly-token')) {
    if (!env.ERROR_WEEKLY_TOKEN) return json({ error: 'token_disabled', message: 'Worker 沒有設定 ERROR_WEEKLY_TOKEN' }, 401);
    if (!tokenOk(req, env)) return json({ error: 'unauthorized', message: '金鑰不對' }, 401);
  } else {
    const user = getUser ? await getUser() : null;
    if (!user) return json({ error: 'not_signed_in', message: '請先登入' }, 403);
    if (!user.is_admin) return json({ error: 'not_admin', message: '沒有管理員權限' }, 403);
  }
  if (!env.DB) return json({ error: 'no_db', message: 'Worker 沒有綁 D1' }, 503);
  try {
    return json(await weeklyReport(env.DB, { days: url.searchParams.get('days'), top: url.searchParams.get('top') }));
  } catch (e) {
    console.error('teleweekly', e && e.message);
    return json({ error: 'server_error', message: String((e && e.message) || e).slice(0, 200) }, 500);
  }
}
