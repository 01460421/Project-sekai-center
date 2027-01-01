import { allowOrigin } from './cors.js';
import { hourly } from './fresh.js';
/* 完整版伴奏（off vocal／Instrumental／カラオケ）搜尋：練歌房「去人聲」在完整版（YouTube）時要播的影片。
   網頁碰不到 YouTube iframe 的聲音，完整版只能換播「完整版伴奏影片」才能去人聲；VocaDB 只登了 59 首，
   其餘用 YouTube Data API v3 逐首搜（金鑰 YOUTUBE_API_KEY，後台「AI 金鑰」可設）。
   - 歌單：站上的 data/karaoke-yt.js（有完整版的歌與長度）＋ data/songs-index.js（曲名）。已經有 i（伴奏）的不搜。
   - 每首：search.list（100 單位）找「曲名 off vocal | instrumental | inst | カラオケ」，再 videos.list（1 單位）
     拿長度、能不能嵌入、頻道 → 標題要含曲名與伴奏字樣、不是翻奏／鋼琴版／remix、長度跟完整版差 8 秒內、可嵌入；
     跟原曲 MV 同一個頻道的優先。結果存 D1 的 yt_inst（找不到也記，30 天後再找）。
   - 額度：免費每天 10,000 單位 ≈ 每天 95 首。排程每 15 分鐘做 10 首；額度用完（403 quotaExceeded）就停到隔天。
   - 前端：GET /lyrics/yt-inst 拿 { 歌曲 id: [影片 id, 秒數] }，補進沒有 i 的歌。 */
const API = 'https://www.googleapis.com/youtube/v3';
const INST = /off\s*-?\s*vocal|instrumental|\binst\.?\b|カラオケ|karaoke|オフボーカル|オフボ|伴奏/i;
const BAD = /piano|ピアノ|cover|カバー|弾いてみた|歌ってみた|オルゴール|music\s*box|8\s*bit|remix|nightcore|sped\s*up|slowed|reverb|\bmmd\b|game\s*size|ゲームサイズ|short|guitar|ギター|drum|ドラム|bass\s*cover|orchestra|arrange/i;

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS yt_inst (
      id INTEGER PRIMARY KEY, vid TEXT, len INTEGER, title TEXT, ch TEXT, found INTEGER NOT NULL, checked_at INTEGER NOT NULL)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetYtInst() { _schema = null; }

const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
export function isoDur(s) { const m = String(s || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; }

/* 站上的兩份資料：完整版清單（id → { len, mvId, inst }）＋曲名 */
async function siteSongs(env, fetchImpl) {
  // 以前不看狀態碼：網站回 404／5xx 的錯誤頁時解不出任何一首，回報成「0 首待找」，後台看起來像全部找完了
  const text = r => { if (!r.ok) throw new Error('site_' + r.status); return r.text(); };
  const base = env.SITE_BASE || 'https://project-sekai-center.com';
  const [yt, si] = await Promise.all([
    fetchImpl(hourly(base + '/data/karaoke-yt.js'), { signal: AbortSignal.timeout(20_000) }).then(text),
    fetchImpl(hourly(base + '/data/songs-index.js'), { signal: AbortSignal.timeout(20_000) }).then(text),
  ]);
  const titles = {};
  for (const m of si.matchAll(/^\[(\d+),"((?:[^"\\]|\\.)*)"/gm)) { try { titles[+m[1]] = JSON.parse('"' + m[2] + '"'); } catch (e) {} }   // 一個曲名解不開不要讓整批停掉
  const out = [];
  for (const m of yt.matchAll(/^(\d+):(\{.*\}),?$/gm)) {
    let e; try { e = JSON.parse(m[2]); } catch (x) { continue; }
    const id = +m[1];
    if (e.i || !titles[id]) continue;
    const v0 = e.v && Object.values(e.v)[0];
    const len = (e.m && e.m[1]) || (v0 && v0[1]) || 0;
    if (len) out.push({ id, title: titles[id], len, mvId: e.m ? e.m[0] : (v0 ? v0[0] : '') });
  }
  return out;
}

async function yt(env, path, q, fetchImpl) {
  const r = await fetchImpl(API + path + '?' + new URLSearchParams(Object.assign({}, q, { key: env.YOUTUBE_API_KEY })), { signal: AbortSignal.timeout(20_000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const reason = (((d.error || {}).errors || [])[0] || {}).reason || '';
    const e = new Error('yt_' + r.status + (reason ? '_' + reason : '')); e.quota = /quota/i.test(reason); throw e;
  }
  return d;
}

/* 一首：搜尋 → 篩選 → 存 */
export async function searchOne(env, song, fetchImpl = fetch) {
  const s = await yt(env, '/search', { part: 'snippet', type: 'video', maxResults: '15', videoEmbeddable: 'true',
    q: song.title + ' off vocal|instrumental|inst|カラオケ' }, fetchImpl);
  const ids = ((s.items || []).map(x => x.id && x.id.videoId).filter(Boolean));
  let best = null;
  if (ids.length) {
    const v = await yt(env, '/videos', { part: 'snippet,contentDetails,status', id: ids.concat(song.mvId ? [song.mvId] : []).join(',') }, fetchImpl);
    const items = v.items || [];
    const mvCh = (items.find(x => x.id === song.mvId) || { snippet: {} }).snippet.channelId || '';
    const want = norm(song.title);
    for (const x of items) {
      if (x.id === song.mvId) continue;
      const t = (x.snippet && x.snippet.title) || '', len = isoDur(x.contentDetails && x.contentDetails.duration);
      if (!INST.test(t) || BAD.test(t) || !norm(t).includes(want)) continue;
      if (!(x.status && x.status.embeddable) || Math.abs(len - song.len) > 8) continue;
      const sc = (x.snippet.channelId === mvCh ? 50 : 0) + (/off\s*-?\s*vocal|オフボーカル/i.test(t) ? 10 : 0) - Math.abs(len - song.len);
      if (!best || sc > best.sc) best = { sc, vid: x.id, len, title: t.slice(0, 120), ch: x.snippet.channelTitle || '' };
    }
  }
  await schema(env.DB);
  await env.DB.prepare('INSERT OR REPLACE INTO yt_inst (id, vid, len, title, ch, found, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(song.id, best ? best.vid : null, best ? best.len : null, best ? best.title : null, best ? best.ch : null, best ? 1 : 0, Date.now()).run();
  return best;
}

/* 跑 n 首（排程每 15 分鐘 10 首；後台可以手動多跑幾首）。回 { done, found, left, quota } */
export async function runYtInst(env, n = 1, fetchImpl = fetch) {
  if (!env.YOUTUBE_API_KEY || !env.DB) return { skipped: 'no_key' };
  await schema(env.DB);
  const songs = await siteSongs(env, fetchImpl);
  const rows = (await env.DB.prepare('SELECT id, found, checked_at FROM yt_inst').all()).results || [];
  const seen = new Map(rows.map(r => [r.id, r]));
  const stale = Date.now() - 30 * 86400e3;
  const todo = songs.filter(s => { const r = seen.get(s.id); return !r || (!r.found && r.checked_at < stale); })
    .sort((a, b) => b.id - a.id);   // 新歌先
  let done = 0, found = 0;
  for (const s of todo.slice(0, n)) {
    try { if (await searchOne(env, s, fetchImpl)) found++; done++; }
    catch (e) { if (e.quota) return { done, found, left: todo.length - done, quota: true }; throw e; }
  }
  return { done, found, left: todo.length - done };
}

/* GET /lyrics/yt-inst：前端用的 { 歌曲 id: [影片 id, 秒數] }（可快取 1 小時） */
export async function ytInstMap(env) {
  await schema(env.DB);
  const rows = (await env.DB.prepare('SELECT id, vid, len FROM yt_inst WHERE found = 1').all()).results || [];
  const map = {}; rows.forEach(r => { map[r.id] = [r.vid, r.len]; });
  return map;
}

/* 後台：進度與最近找到的 */
export async function ytInstReport(env) {
  await schema(env.DB);
  const agg = await env.DB.prepare('SELECT COUNT(*) AS checked, SUM(found) AS found FROM yt_inst').first();
  const recent = (await env.DB.prepare('SELECT id, vid, len, title, ch, found, checked_at FROM yt_inst ORDER BY checked_at DESC LIMIT 20').all()).results || [];
  return { hasKey: !!env.YOUTUBE_API_KEY, checked: (agg && agg.checked) || 0, found: (agg && agg.found) || 0, recent };
}

export async function handleYtInst(req, env) {
  const origin = allowOrigin(req, env);
  const h = { 'content-type': 'application/json; charset=utf-8', vary: 'Origin', 'cache-control': 'public, max-age=3600' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (!env.DB) return new Response('{"map":{}}', { headers: h });
  return new Response(JSON.stringify({ map: await ytInstMap(env) }), { headers: h });
}
