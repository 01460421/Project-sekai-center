/* 即時對話的費用。單位一律是微美元（百萬分之一美元），所以「每百萬 token 幾美元」剛好等於「每個 token 幾微美元」。
   價格：gemini-live-1 付費方案，https://ai.google.dev/gemini-api/docs/models/gemini-live-1 （2026-12-31 讀）。
   官方寫明每一輪都把整段上下文重新計價（live-api/best-practices），所以只算「說了幾秒」會少算很多，要照 usageMetadata 加總。
   拿不準的一律多算：認不得的類別、沒有細項的，都用最貴的價。 */
const PRICE = { tin: 0.75, ain: 3, ctin: 0.0375, cain: 0.15, tout: 4.5, aout: 12 };   // 文字入、聲音入、快取的文字、快取的聲音、文字出（含思考）、聲音出
const TPS = 25;                       // 聲音每秒約 25 個 token（官方）
const IN_SEC = 5000 / 60, OUT_SEC = 18000 / 60;   // 官方的每分鐘價：聽 0.005、說 0.018 美元；拿來當下限
export const MAX_OUT = 1536;          // 一輪最多產生幾個 token（送給 Google 的上限）
export const CTX_MAX = 12000, CTX_KEEP = 6000;    // 上下文超過這麼多就請 Google 壓縮到剩這麼多
/* 一輪最壞的花費：整段上下文都當聲音＋講滿＋字幕＋一份工具結果 */
export const WORST = CTX_MAX * PRICE.ain + MAX_OUT * PRICE.aout + 1000 * PRICE.tout + 2000 * PRICE.tin;
export const START = 130000, STEP = 50000;        // 開始前先扣、之後每次補扣
/* 每人每天的金額上限（微美元），day 是每人每天幾秒。每輪都重算整段上下文，只限時間的話，一直問短句很快就花掉很多：5 分鐘 1 美元，照比例，最少半美元 */
export const personCap = day => Math.max(500000, Math.round(day / 300 * 1e6));

/* LIVE_PRICES（JSON，只寫要改的）。格式錯或不是正數就用預設：不可以變成 0 */
export function pricesOf(env) {
  let o = {}; try { o = JSON.parse(env.LIVE_PRICES || '{}') || {}; } catch (e) {}
  const p = {}; for (const k of Object.keys(PRICE)) p[k] = typeof o[k] === 'number' && o[k] > 0 && Number.isFinite(o[k]) ? o[k] : PRICE[k];
  return p;
}
/* 大約幾個 token，寧可多算（同 hi.js） */
export const toks = s => { let n = 0; for (let i = 0; i < s.length; i++) n += s.charCodeAt(i) < 128 ? 0.34 : 1.3; return Math.ceil(n); };

const n0 = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
/* [{modality, tokenCount}] → { t: 文字, a: 聲音, x: 其他 } */
function split(list, total) {
  const o = { t: 0, a: 0, x: 0 };
  (Array.isArray(list) ? list : []).forEach(d => { if (d) o[d.modality === 'TEXT' ? 't' : d.modality === 'AUDIO' ? 'a' : 'x'] += n0(d.tokenCount); });
  o.x += Math.max(0, n0(total) - o.t - o.a - o.x);   // 總數比細項多：多出來的不知道是什麼
  return o;
}
/* 一則 usageMetadata 多少錢。回 { usd: 這一則, ctx: 同一段上下文下一輪再算一次多少（不算快取折扣） } */
export function costOf(u, p) {
  const i = split(u.promptTokensDetails, u.promptTokenCount), c = split(u.cacheTokensDetails, 0), o = split(u.responseTokensDetails, u.responseTokenCount), k = split(u.toolUsePromptTokensDetails, u.toolUsePromptTokenCount);
  const hi = Math.max(p.tin, p.ain), full = i.t * p.tin + i.a * p.ain + i.x * hi;
  const off = Math.min(i.t, c.t) * Math.max(0, p.tin - p.ctin) + Math.min(i.a, c.a) * Math.max(0, p.ain - p.cain);   // 折扣只認有寫類別的
  return { usd: full - off + k.t * p.tin + (k.a + k.x) * hi + o.t * p.tout + (o.a + o.x) * Math.max(p.tout, p.aout) + n0(u.thoughtsTokenCount) * p.tout, ctx: full + o.t * p.tin + (o.a + o.x) * hi };
}

/* 一條連線的花費。hold 是已經從本月額度扣走的；free() 是還沒動用的部分 */
export class Meter {
  constructor(env, fixed) {
    this.p = pricesOf(env); this.hold = 0; this.spent = 0; this.ctx = fixed * this.p.tin;   // fixed：提示詞與工具定義的 token
    this.inS = 0; this.outS = 0; this.msgs = 0; this.clear();
  }
  clear() { this.fresh = false; this.pq = 0; this.pi = 0; this.po = 0; this.pt = 0; this.live = false; this.ended = false; }   // 還沒收到用量的：聽了幾秒、說了幾秒、文字 token、這一輪開始了沒；pq：送出去的文字 token；fresh：送出後還沒看到回應
  /* 新的一輪開始。上一輪說完了卻一直沒收到用量：把估計值記成已花，不然下一輪會蓋掉 */
  turn() { if (this.live && this.ended) { this.spent += this.est(); this.clear(); } this.live = true; }
  end() { if (this.live) this.ended = true; }
  heard(s) { this.inS += s; this.pi += s; }
  /* 送出一句字或工具結果：Google 會開始下一輪，整段上下文再算一次 */
  ask(s) { this.turn(); this.pq += toks(s); this.fresh = true; }
  said(s) { this.turn(); this.fresh = false; this.outS += s; this.po += s; }
  text(s) { this.turn(); this.fresh = false; this.pt += toks(s); }
  /* text：這一輪的字幕。官方寫字幕另外按文字輸出計價，沒寫有沒有包在用量裡，所以另外加 */
  usage(u) { const c = costOf(u, this.p); this.msgs++; this.spent += c.usd + this.pt * this.p.tout; this.ctx = c.ctx; const q = this.fresh ? this.pq : -1; this.clear(); if (q >= 0) { this.live = this.fresh = true; this.pq = q; } }   // 剛送出就到的是上一輪的用量：新的一輪照樣先記著
  /* 送出去的聲音還沒收到用量也算一次上下文：這時斷線，Google 收不收費不知道，寧可多算 */
  est() { return this.pi * TPS * this.p.ain + this.pq * this.p.tin + this.po * TPS * this.p.aout + this.pt * this.p.tout + (this.live || this.pi ? this.ctx : 0); }
  free() { return this.hold - this.spent - this.est(); }
  total() { return Math.ceil(Math.max(this.spent + this.est(), this.inS * IN_SEC + this.outS * OUT_SEC)); }
}
