/* 排名代理的「最後一份好資料」：HiSekai 掛掉時不要讓排名頁整頁空白。

   /proxy/hisekai/* 每次上游成功（200、內容像 JSON 物件或陣列、不是 {error}）就在邊緣快取存一份，最多留 2 天；
   上游連不上或回 5xx／4xx 時改回這份，JSON 物件最前面加 "_stale_at":<存下的時間毫秒>，前端看到就標「N 分鐘前的資料」。
   ⚠ 不 JSON.parse 再 stringify：回應裡有 19 位數的 userId，過一次 Number 就失精（前端比對「我的排名」會比不到），
     所以 _stale_at 用字串接在最前面。 */

export const STALE_TTL = 2 * 86400;          // 秒

/* 上游回應能不能存成「好資料」 */
export function goodBody(text) {
  if (typeof text !== 'string') return false;
  const t = text.trimStart();
  if (!t || (t[0] !== '{' && t[0] !== '[')) return false;           // HTML 錯誤頁、空回應
  if (t[0] === '{' && /^\{\s*"(error|detail|message)"\s*:/.test(t) && !/"(id|rankings|player_|borderRankings|events)/.test(t.slice(0, 4000))) return false;
  return true;
}

/* 在 JSON 物件最前面加 _stale_at；陣列或看不懂的原樣回傳 */
export function withStale(text, at) {
  const t = String(text || '');
  const i = t.search(/\S/);
  if (i < 0 || t[i] !== '{') return t;
  const rest = t.slice(i + 1);
  const empty = /^\s*\}/.test(rest);
  return t.slice(0, i) + '{"_stale_at":' + Number(at || 0) + (empty ? '' : ',') + rest;
}

export function staleKey(url) {
  return new Request('https://stale.pjsk.invalid/hisekai' + url.pathname + url.search);
}

/* 存一份（失敗就算了，不影響這次回應） */
export async function staleSave(cache, url, text, now = Date.now()) {
  if (!cache || !goodBody(text)) return false;
  try {
    await cache.put(staleKey(url), new Response(text, {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=' + STALE_TTL, 'x-saved-at': String(now) },
    }));
    return true;
  } catch (e) { return false; }
}

/* 拿最後一份好資料：回 { text, at } 或 null */
export async function staleLoad(cache, url) {
  if (!cache) return null;
  try {
    const r = await cache.match(staleKey(url));
    if (!r) return null;
    const at = Number(r.headers.get('x-saved-at')) || 0;
    return { text: withStale(await r.text(), at), at };
  } catch (e) { return null; }
}
