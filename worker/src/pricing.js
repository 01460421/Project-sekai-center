/* 官方定價(USD／百萬 token),2026-09 查自 docs.claude.com/en/docs/about-claude/pricing。
   欄位:[輸入, 輸出, 快取寫入(5 分鐘), 快取讀取]。
   要調整不必改程式:設 env.AI_PRICES 為 JSON 物件,例如
   AI_PRICES = '{"claude-opus-5":[5,25,6.25,0.5]}',同名鍵覆蓋這裡的預設。
   模型 id 用前綴比對,帶日期尾碼的版本(claude-haiku-4-5-20251001)也對得到。 */
const DEFAULT_PRICES = {
  'claude-fable-5-1': [10, 50, 12.5, 0.25],
  'claude-fable-5':   [10, 50, 12.5, 1],
  'claude-opus-5-6':  [4, 20, 5, 0.2],
  'claude-opus-5-5':  [4, 20, 5, 0.2],
  'claude-opus-5':    [5, 25, 6.25, 0.5],
  'claude-sonnet-5-6': [2, 10, 2.5, 0.1],
  'claude-sonnet-5-5': [2, 10, 2.5, 0.1],
  'claude-sonnet-5':  [2, 10, 2.5, 0.2],
  'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.01],   // 輸入 10 萬 token 以內的價；超過的在 hi.js 的 usageCost 加乘
  'claude-haiku-4-5': [1, 5, 1.25, 0.1],
  'claude-opus-4':    [5, 25, 6.25, 0.5],
  'claude-sonnet-4':  [3, 15, 3.75, 0.3],
  /* Gemini。Google 的價目分層(超過約 200k token 換一個價),四元組表達不了,
     這裡一律填「高階層」的數字 —— 帳面寧可高估也不要低估。
     實際數字請用 env.AI_PRICES 覆蓋,不必改程式。 */
  'gemini-2.5-pro':   [2.5, 15, 0, 0.625],
  'gemini-2.5-flash': [0.3, 2.5, 0, 0.075],
  'gemini-3-pro':     [2.5, 15, 0, 0.625],
  'gemini-3-flash':   [0.3, 2.5, 0, 0.075],
  'gemini':           [2.5, 15, 0, 0.625],
};

function table(env) {
  /* 只收「四個數字」的項目：以前 AI_PRICES 裡某一項寫錯（寫成單一數字、少一欄、字串）就照單全收，
     那個模型的花費整個算成 NaN，連帶把總額也變成 NaN。寫錯的那一項改用預設價。
     表不帶原型：模型 id 叫 'constructor' 之類的才不會對到繼承來的函式 */
  const T = Object.assign(Object.create(null), DEFAULT_PRICES);
  try {
    const j = JSON.parse(String((env && env.AI_PRICES) || ''));
    if (j && typeof j === 'object' && !Array.isArray(j)) {
      for (const k of Object.keys(j)) if (Array.isArray(j[k]) && j[k].length >= 4 && j[k].slice(0, 4).every(x => typeof x === 'number' && Number.isFinite(x) && x >= 0)) T[k] = j[k];
    }
  } catch (e) {}
  return T;
}

export function priceOf(model, env) {
  const T = table(env);
  const m = String(model || (env && env.AI_MODEL) || '');
  if (T[m]) return T[m];
  // 前綴比對:先長後短,免得 claude-opus-4 搶走 claude-opus-4-5
  const keys = Object.keys(T).sort((a, b) => b.length - a.length);
  const k = keys.find(k => m.startsWith(k));
  if (k) return T[k];
  /* 認不得的 id 不要拿 Opus 的價去套 —— 那會讓一筆便宜的呼叫在帳上變成
     最貴的那一種,而且沒有任何跡象。認不得就記 0,帳面上看得出「沒定價」。 */
  return T[String((env && env.AI_MODEL) || '')] || [0, 0, 0, 0];
}

/* 一筆或一組彙總列 → 美元。列的欄位:tokens_in / tokens_out / cache_read / cache_write。 */
export function costUsd(row, env) {
  const p = priceOf(row.model, env);
  const n = x => +x || 0;
  return (n(row.tokens_in) * p[0] + n(row.tokens_out) * p[1] + n(row.cache_write) * p[2] + n(row.cache_read) * p[3]) / 1e6;
}

/* 把 GROUP BY model 的彙總列合成一份摘要。 */
export function summarize(rows, env) {
  const s = { calls: 0, tokens_in: 0, tokens_out: 0, cache_read: 0, cache_write: 0, cost_usd: 0, by_model: [] };
  for (const r of rows || []) {
    const c = costUsd(r, env);
    s.calls += +r.calls || 0;
    s.tokens_in += +r.tokens_in || 0; s.tokens_out += +r.tokens_out || 0;
    s.cache_read += +r.cache_read || 0; s.cache_write += +r.cache_write || 0;
    s.cost_usd += c;
    s.by_model.push({ model: r.model || '', calls: +r.calls || 0, cost_usd: round(c) });
  }
  s.cost_usd = round(s.cost_usd);
  s.by_model.sort((a, b) => b.cost_usd - a.cost_usd);
  return s;
}
const round = x => Math.round(x * 10000) / 10000;
