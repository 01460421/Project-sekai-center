/* 累積流量：網域在 Cloudflare 後台「Total Requests」的每日數字（project-sekai-center.com 整個網域，含所有頁面與檔案），從 Cloudflare 的 GraphQL Analytics API 每天加總。
   - 需要 CF_ANALYTICS_TOKEN（站長在後台「金鑰」貼上；權限：Zone → Analytics → Read，另加 Zone → Zone → Read 讓這裡自己查 zone id）。
     也可以另外設 CF_ZONE_ID（Cloudflare 網域總覽頁右下角的 Zone ID），就不必 Zone Read。沒設權杖就整個略過，頁尾只顯示瀏覽數。
   - 第一次從一年前開始補（免費方案查得到多早就補多早：太早的區間被拒絕時往後跳），一次查最多 30 天；補完之後每天補前一天（今天還沒結束不算）。
   - 進度與總數存在 ops_state 的 cf:sync：{ next: 下一個要查的日期, total: 請求數, pv: 頁面瀏覽數, since: 第一個有流量的日期 }。 */
import { stateGet, stateSet } from './telemetry.js';

const ZONE_NAME = 'project-sekai-center.com';
const DAY = 86400e3;
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const API = 'https://api.cloudflare.com/client/v4';
const Q = `query($z:String!,$a:Date!,$b:Date!){viewer{zones(filter:{zoneTag:$z}){httpRequests1dGroups(limit:100,filter:{date_geq:$a,date_leq:$b},orderBy:[date_ASC]){dimensions{date} sum{requests pageViews}}}}}`;

async function zoneId(env, f) {
  if (env.CF_ZONE_ID) return env.CF_ZONE_ID;
  const z = await stateGet(env.DB, 'cf:zone');
  if (z && z.val) return z.val;
  const r = await f(API + '/zones?name=' + encodeURIComponent(env.CF_ZONE_NAME || ZONE_NAME), { headers: { Authorization: 'Bearer ' + env.CF_ANALYTICS_TOKEN }, signal: AbortSignal.timeout(20000) });
  if (r.status === 401 || r.status === 403) throw new Error('cf_auth_' + r.status);
  const j = await r.json().catch(() => null);
  const id = j && j.result && j.result[0] && j.result[0].id;
  if (!id) throw new Error('cf_zone_not_found');
  await stateSet(env.DB, 'cf:zone', id);
  return id;
}

export async function cfSync(env, f = fetch, now = Date.now()) {
  if (!env.CF_ANALYTICS_TOKEN || !env.DB) return { skipped: true };
  const st = await stateGet(env.DB, 'cf:sync');
  const s = st ? JSON.parse(st.val) : { next: ymd(Math.floor(now / DAY) * DAY - 364 * DAY), total: 0, pv: 0, since: '' };
  const last = Math.floor(now / DAY) * DAY - DAY;   // 昨天（UTC）；今天還在累積，不算
  let a = Date.parse(s.next + 'T00:00:00Z');
  if (a > last) return { days: 0, behind: false, total: s.total };
  const b = Math.min(last, a + 29 * DAY);
  const z = await zoneId(env, f);
  const r = await f(API + '/graphql', { method: 'POST', headers: { Authorization: 'Bearer ' + env.CF_ANALYTICS_TOKEN, 'content-type': 'application/json' },
    body: JSON.stringify({ query: Q, variables: { z, a: ymd(a), b: ymd(b) } }), signal: AbortSignal.timeout(25000) });
  if (r.status === 401 || r.status === 403) throw new Error('cf_auth_' + r.status);
  if (r.status === 429 || r.status >= 500) return { days: 0, behind: true, total: s.total };   // 暫時錯誤：下次同一段再試
  const j = await r.json().catch(() => null);
  const errs = (j && j.errors) || [];
  if (errs.length) {
    const msg = errs.map(e => String(e && e.message || '')).join(' ');
    /* 免費方案查不到那麼早：這一段跳過、從下一段接著查（沒資料的日子本來就是 0） */
    if (/older than|too far|out of range|not allowed to access|exceeds|limit/i.test(msg) && b < last) { s.next = ymd(b + DAY); await stateSet(env.DB, 'cf:sync', JSON.stringify(s)); return { days: 0, behind: true, skipped: msg.slice(0, 80), total: s.total }; }
    throw new Error('cf_graphql: ' + msg.slice(0, 120));
  }
  const zs = j && j.data && j.data.viewer && j.data.viewer.zones;
  const rows = (zs && zs[0] && zs[0].httpRequests1dGroups) || [];
  for (const g of rows) {
    const q = Number(g && g.sum && g.sum.requests) || 0, pv = Number(g && g.sum && g.sum.pageViews) || 0;
    if (q > 0 && !s.since) s.since = g.dimensions && g.dimensions.date || ymd(a);
    s.total = (Number(s.total) || 0) + q; s.pv = (Number(s.pv) || 0) + pv;
  }
  s.next = ymd(b + DAY);
  await stateSet(env.DB, 'cf:sync', JSON.stringify(s));
  return { days: Math.round((b - a) / DAY) + 1, behind: b < last, total: s.total };
}
