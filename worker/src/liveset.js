/* 即時對話（Gemini Live）的開關與數值：後台可改，存在 ops_state 的 live:cfg（JSON），不必重新部署。
   - on 沒設過就是關。wrangler.toml 的 LIVE_OFF = "1" 是緊急關閉，後台開了也沒用。
   - 其他數值沒設過就用 wrangler.toml 的 LIVE_DAY_MIN、LIVE_ONE_MIN、LIVE_MONTH_USD。
   讀不到資料庫時直接拋錯：呼叫端要當成「不能用」，不可以當成沒有上限。 */
import { stateGet, stateSet } from './telemetry.js';

const KEY = 'live:cfg';
/* 名稱：[wrangler.toml 的變數, 預設, 最小, 最大]。one_min 早於 Google 的 15 分鐘 */
const F = { day_min: ['LIVE_DAY_MIN', 5, 1, 60], one_min: ['LIVE_ONE_MIN', 14, 1, 14], month_usd: ['LIVE_MONTH_USD', 20, 0, 200] };
const LABEL = { day_min: '每人每天的分鐘數', one_min: '單次最長的分鐘數', month_usd: '全站每月的美元上限' };
const num = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? +v : NaN);
const fit = (k, v) => { const n = num(v); return Number.isFinite(n) && n >= F[k][2] && n <= F[k][3]; };

export const liveModel = env => (/^[\w.-]{1,80}$/.test(String(env.LIVE_MODEL || '')) ? env.LIVE_MODEL : 'gemini-live-1');
export const hardOff = env => String(env.LIVE_OFF || '') === '1' || String(env.HI_OFF || '') === '1';

/* 目前生效的設定；day、one 是整數秒，month 是微美元（百萬分之一美元） */
export async function liveCfg(env) {
  const row = await stateGet(env.DB, KEY); let s = {};
  try { s = (row && JSON.parse(row.val)) || {}; } catch (e) {}   // 壞掉就當沒設過：on 會是關
  const raw = { on: s.on === true };
  for (const k of Object.keys(F)) raw[k] = [s[k], env[F[k][0]], F[k][1]].filter(v => fit(k, v)).map(Number)[0];
  return { raw, on: raw.on && !hardOff(env), day: Math.floor(raw.day_min * 60), one: Math.floor(raw.one_min * 60), month: Math.floor(raw.month_usd * 1e6) };
}

/* 只改有送來的欄位；有一個不對就全部不改。回錯誤句子或空字串 */
export async function setLive(env, b) {
  const next = Object.assign({}, (await liveCfg(env)).raw); let any = false;
  if (b.on !== undefined) { if (typeof b.on !== 'boolean') return '開關的值不對'; next.on = b.on; any = true; }
  for (const k of Object.keys(F)) {
    if (b[k] === undefined) continue;
    if (!fit(k, b[k])) return `${LABEL[k]}要在 ${F[k][2]} 到 ${F[k][3]} 之間`;
    next[k] = Number(b[k]); any = true;
  }
  if (!any) return '沒有要改的項目';
  await stateSet(env.DB, KEY, JSON.stringify(next));
  return '';
}
