/* 累積流量（另一個來源）：Vercel 帳單明細（FOCUS）裡本專案每天的請求數，一天一天加總。頁尾會跟 Cloudflare 的數字比，哪個數字大就顯示哪個（traffic.js）。
   - 需要 VERCEL_API_TOKEN（站長在後台「金鑰」貼上）。沒設就整個略過。
   - 第一次從一年前（帳單 API 最多查一年）補，每輪最多 maxDays 天；補完之後每天補前一天。
   - 一天的區間是 [UTC 00:00, 隔天 00:00) 查回來的那一份（Vercel 以太平洋時間切日），連續查不重複也不漏。
   - 進度存在 ops_state 的 vc:sync：{ next, total, since }。 */
import { stateGet, stateSet } from './telemetry.js';

const TEAM = 'team_eisByh8jXBwfuZyE4uiXelUe', PROJECT = 'prj_5pZdHsh8W4tYR4tkydWl8nufhHCt';
const DAY = 86400e3;
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const SVC = 'CDN Requests';   // Vercel 帳單裡「請求數」那一項的服務名稱

/* 帳單回應可能是 JSONL、JSON 陣列或 { data: [...] }：都攤成一列一筆 */
export function chargeRows(txt) {
  const t = String(txt || '').trim();
  if (!t) return [];
  if (t[0] === '[' || t[0] === '{') {
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j)) return j;
      for (const k of ['data', 'charges', 'records', 'items']) if (j && Array.isArray(j[k])) return j[k];
      if (j && typeof j === 'object' && j.ServiceName) return [j];
    } catch (e) { /* 不是單一份 JSON：當成 JSONL */ }
  }
  const out = [];
  for (const line of t.split('\n')) { const l = line.trim(); if (!l) continue; try { out.push(JSON.parse(l)); } catch (e) {} }
  return out;
}

export function requestsOf(rows, project = PROJECT) {
  let n = 0;
  for (const r of rows) {
    if (!r || r.ServiceName !== SVC) continue;
    const pid = r.Tags && r.Tags.ProjectId;
    if (pid && pid !== project) continue;   // 同一個 team 底下的其他專案不算
    const q = Number(r.ConsumedQuantity);
    if (Number.isFinite(q) && q > 0) n += q;
  }
  return Math.round(n);
}

export async function vercelSync(env, fetchImpl = fetch, maxDays = 20, now = Date.now()) {
  const tok = env.VERCEL_API_TOKEN;
  if (!tok || !env.DB) return { skipped: true };
  const st = await stateGet(env.DB, 'vc:sync');
  const s = st ? JSON.parse(st.val) : { next: ymd(Math.floor(now / DAY) * DAY - 364 * DAY), total: 0, since: '' };
  const stop = Math.floor(now / DAY) * DAY - DAY;   // 今天、昨天的帳單可能還沒結完，晚一天才算
  let d = Date.parse(s.next + 'T00:00:00Z'), n = 0;
  const team = env.VERCEL_TEAM_ID || TEAM, project = env.VERCEL_PROJECT_ID || PROJECT;
  while (d + DAY <= stop && n < maxDays) {
    const url = 'https://api.vercel.com/v1/billing/charges?from=' + ymd(d) + 'T00:00:00.000Z&to=' + ymd(d + DAY) + 'T00:00:00.000Z&teamId=' + encodeURIComponent(team);
    const r = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
    if (r.status === 401 || r.status === 403) throw new Error('vercel_auth_' + r.status);
    if (r.status === 429 || r.status >= 500) break;   // 限流或暫時錯誤：這輪先停，下次從同一天接著補
    const q = r.ok ? requestsOf(chargeRows(await r.text()), project) : 0;   // 其他 4xx（例如超過一年前）當成那天沒資料
    if (q > 0 && !s.since) s.since = ymd(d);
    s.total = (Number(s.total) || 0) + q;
    d += DAY; n++;
    s.next = ymd(d);
  }
  if (n) await stateSet(env.DB, 'vc:sync', JSON.stringify(s));
  return { days: n, total: s.total, next: s.next, behind: d + DAY <= stop };
}
