/* 網站的即時與歷史資料（跟排名頁同一套來源）：
     榜線／前百：HiSekai 直連 → 自家 Worker 代理（games.project-sekai-center.com/proxy/hisekai）→ 自家 Worker 的 Haruki 備援
     走勢：      網站每小時記的榜線快照 data/history/<期數>.json（project-sekai-center.com/data/history/）
     歷史榜線：  data/borders-db.js（good果汁的台服全榜線紀錄，網站每日重建）
   都是純 fetch，Node 與 Cloudflare Workers 通用；結果在記憶體快取一小段時間，別把來源打爆。
   測試用 useFetch() 換成假的 fetch。 */

export const HISEKAI = 'https://api.hisekai.org/tw';
export const GAMES_API = 'https://games.project-sekai-center.com';
export const SITE = 'https://project-sekai-center.com';

let _fetch = (...a) => globalThis.fetch(...a);
export function useFetch(fn) { _fetch = fn || ((...a) => globalThis.fetch(...a)); clearCache(); }
const cache = new Map(), inflight = new Map();
export function clearCache() { cache.clear(); inflight.clear(); }
/* 同一個鍵同時只打一次：以前快取過期的瞬間，幾個人同時下指令就各自把三段來源都打一輪。
   staleMs：重新抓失敗時，上一份成功的資料在這段時間內照用（只給每天才重建的靜態檔；即時榜線不用，過期的分數不能當現在的）。 */
function cached(key, ttlMs, load, staleMs = 0) {
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.value);
  let p = inflight.get(key);
  if (!p) {
    p = (async () => {
      try { const value = await load(); cache.set(key, { value, exp: Date.now() + ttlMs }); return value; }
      catch (e) { if (hit && hit.exp + staleMs > Date.now()) return hit.value; throw e; }
    })();
    inflight.set(key, p);
    const done = () => { if (inflight.get(key) === p) inflight.delete(key); };   // 成功失敗都要清，失敗的才能再試
    p.then(done, done);
  }
  return p;
}

/* 19 位 userId 超過安全整數：parse 前把「"key": 16 位以上整數」轉成字串（與網站同一招） */
export const parseSafe = text => JSON.parse(String(text).replace(/("(?:[^"\\]|\\.)*")\s*:\s*(\d{16,})(?=\s*[,}\]])/g, '$1:"$2"'));

/* deadline（毫秒時間戳，選填）：整串備援共用的期限，剩多少就最多等多少 */
async function getText(url, timeoutMs = 8000, deadline = 0) {
  const wait = deadline ? Math.min(timeoutMs, deadline - Date.now()) : timeoutMs;
  if (!(wait > 0)) throw new Error('來源回應逾時');
  const r = await _fetch(url, { headers: { accept: 'application/json, text/plain, */*', 'user-agent': 'sekai-center-bot/1.0 (+https://project-sekai-center.com)' }, signal: AbortSignal.timeout(Math.ceil(wait)) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}
/* 整串備援合計最多等 TOTAL_MS：以前每個網址各等 8 秒，三個來源都卡住就是 24 秒，
   Workers 版的延遲回覆撐不到那時候，使用者只會一直看到「思考中…」。
   還有備援沒試時，這一個最多用掉剩餘時間的一半，後面的來源才有機會；最後一個把剩下的用完。 */
const TOTAL_MS = 12000;
export async function firstOk(urls, timeoutMs = 8000, totalMs = TOTAL_MS) {   // export 只為了測試能把期限調短
  let err; const deadline = Date.now() + totalMs;
  for (let n = 0; n < urls.length; n++) {
    const left = deadline - Date.now();
    if (left <= 0) { err = err || new Error('來源回應逾時'); break; }
    try {
      const d = parseSafe(await getText(urls[n], n < urls.length - 1 ? Math.min(timeoutMs, left / 2) : timeoutMs, deadline));
      // 200 但內容是 null／陣列／純字串（來源壞掉時會這樣）：以前當成功，正規化成「沒有資料」，備援來源根本沒機會試
      if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('回應格式非預期');
      return d;
    } catch (e) { err = e; }
  }
  throw err || new Error('fetch failed');
}

const toMs = v => { if (v == null || v === '') return 0; if (typeof v === 'number') return v < 1e12 ? v * 1000 : v; const t = Date.parse(v); return Number.isNaN(t) ? 0 : t; };
const eventOf = d => (d && (d.event || d.event_data)) || d || {};
const row = r => ({ rank: r.rank, score: Number(r.score) || 0, name: String(r.name || ''), userId: String(r.user_id || (r.last_player_info && r.last_player_info.profile && r.last_player_info.profile.id) || ''), speed: r.last_1h_stats && r.last_1h_stats.speed != null ? Number(r.last_1h_stats.speed) : null, cardId: r.last_player_info && r.last_player_info.card ? r.last_player_info.card.id : null });

/* kind = 'top100' | 'border' → { event:{id,name,start,end}, rows, wl:[{chapter,character,start,end,rows}], partial, source } */
export function normalizeLive(kind, d) {
  const ev = eventOf(d);
  const key = kind === 'top100' ? 'player_top_100_rankings' : 'player_border_rankings';
  // 來源偶爾把排名欄位給成物件或字串：不是陣列就當沒有資料，不要在 .map 丟例外把整份回應（活動名稱、其他章節）一起賠掉
  const list = v => (Array.isArray(v) ? v : []);
  const rowsOf = o => list(o && (o[key] || o.player_rankings || o.player_borders)).filter(r => r && typeof r === 'object').map(row).filter(r => r.rank);
  const wl = list(d && (kind === 'top100' ? d.world_link_top_100_rankings : d.world_link_border_rankings)).filter(c => c && typeof c === 'object').map(c => ({ chapter: c.chapter, character: c.character || c.game_character_id || null, start: toMs(c.start_at), end: toMs(c.aggregate_at || c.ranking_announce_at || c.closed_at), rows: rowsOf(c) })).filter(c => c.rows.length);
  return {
    event: { id: ev.id != null ? Number(ev.id) : null, name: String(ev.name || ''), start: toMs(ev.start_at || ev.startAt), end: toMs(ev.aggregate_at || ev.aggregateAt || ev.closed_at) },
    rows: rowsOf(d), wl, partial: !!(d && d.partial), source: (d && d.source) || 'hisekai',
  };
}
export function fetchLive(kind) {
  const path = `/event/live/${kind}`;
  return cached(`live:${kind}`, 60e3, async () => normalizeLive(kind, await firstOk([HISEKAI + path, `${GAMES_API}/proxy/hisekai${path}`, `${GAMES_API}/haruki${path}`])));
}

/* 榜線快照：samples[i] = [秒, T100, T200, …]（對齊 tiers），top1[i] = [秒, 分數]，wl[章] = { tiers, samples } */
export const fetchHistoryIndex = () => cached('hist:index', 5 * 60e3, async () => parseSafe(await getText(`${SITE}/data/history/index.json`)));
export const fetchHistory = id => cached(`hist:${id}`, 5 * 60e3, async () => parseSafe(await getText(`${SITE}/data/history/${Number(id)}.json`)));
/* 公用時序的 T100 欄對齊「前百第 100 名」（與網站 app.js histT100 同一招）：榜線端點的 T100 會凍住好幾個小時
   （T1000 同時還在漲），同一份檔的 ranks 是 [秒, 第1名…第100名]、與 samples 同一次取樣寫入，直接拿第 100 名蓋過去。
   那一筆沒有第 100 名（前百不足 100 人、或沒有對應的 ranks 列）就保留原值。回傳新陣列，不改動 h。 */
export function histT100(h) {
  const samples = (h && h.samples) || [];
  try {
    const ci = (h.tiers || []).findIndex(t => Number(t) === 100);
    if (ci < 0 || !Array.isArray(h.ranks) || !h.ranks.length) return samples;
    const at = {}; h.ranks.forEach(r => { if (Array.isArray(r)) at[r[0]] = r; });
    return samples.map(s => {
      const r = Array.isArray(s) ? at[s[0]] : null;
      if (!r || r.length <= 100 || r[100] == null || s.length <= ci + 1) return s;
      const c = s.slice(); c[ci + 1] = r[100]; return c;
    });
  } catch (e) { return samples; }
}
/* 最新一筆與約 hoursAgo 小時前那一筆，各段位的差（T100 先對齊前百第 100 名，不然 T100 凍住時增量會顯示 +0） */
export function trend(h, hoursAgo = 1) {
  const s = histT100(h); if (!s.length) return null;
  const last = s[s.length - 1]; const target = last[0] - hoursAgo * 3600;
  let prev = null; for (const x of s) { if (x[0] <= target) prev = x; else break; }
  const tiers = (h.tiers || []);
  const lines = tiers.map((t, i) => ({ tier: t, score: last[i + 1] ?? null, delta: prev && last[i + 1] != null && prev[i + 1] != null ? last[i + 1] - prev[i + 1] : null }));
  return { at: last[0] * 1000, prevAt: prev ? prev[0] * 1000 : null, lines, top1: (h.top1 || []).length ? h.top1[h.top1.length - 1][1] : null };
}

/* 歷史最終榜線（good果汁表）：{ events, borders:[{id,name,chara,unit,days,type,t[]}], tiers, wl:[{id:'112.1',name,round,bonus,t[]}], wlTiers } */
/* 日服現況：網站每天從日服 master 重建的 data/jp-now.js（版本、近期活動、卡池、新曲；欄位見 tools/build-jp-now.py），
   即時榜線走 Worker 的 Haruki 日服追蹤器（HiSekai 只有台服） */
/* 網站的靜態資料檔是「註解＋變數宣告＋一個大物件」：取第一個 { 到最後一個 } 之間解析，並確認形狀對得上。
   檔案被截斷、或換成別的東西（錯誤頁、null）時要當失敗（有上一份就沿用），不能把半套資料快取起來：
   以前缺 built 會讓 /event jp 顯示 <t:NaN:d>，缺 borders 則整個指令變成「來源沒回應」。 */
function staticObject(text, label, check) {
  const i = text.indexOf('{'); const j = text.lastIndexOf('}');
  if (i < 0 || j < i) throw new Error(`${label} 格式非預期`);
  let d; try { d = JSON.parse(text.slice(i, j + 1)); } catch { throw new Error(`${label} 格式非預期`); }
  if (!d || typeof d !== 'object' || Array.isArray(d) || !check(d)) throw new Error(`${label} 內容不完整`);
  return d;
}
const arrOrNone = v => v == null || Array.isArray(v);
export const fetchJpNow = () => cached('jp-now', 30 * 60e3, async () =>
  staticObject(await getText(`${SITE}/data/jp-now.js`, 15000), 'jp-now', d => Array.isArray(d.events) && arrOrNone(d.gachas) && arrOrNone(d.songs)), 24 * 3600e3);
export const fetchJpLive = kind => cached(`jplive:${kind}`, 60e3, async () => normalizeLive(kind, parseSafe(await getText(`${GAMES_API}/haruki/jp/event/live/${kind}`))));
export const fetchBordersDb = () => cached('borders-db', 6 * 3600e3, async () =>
  staticObject(await getText(`${SITE}/data/borders-db.js`, 15000), 'borders-db', d => Array.isArray(d.borders) && arrOrNone(d.tiers) && arrOrNone(d.wl)), 24 * 3600e3);
