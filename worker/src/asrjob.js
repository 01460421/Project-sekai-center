import { asrOne, asrKey, ASR_V } from './lyrics.js';
/* 練歌房 AI 歌詞預先辨識（排程）：讓 AI 把每一首的「原版（完整版 MV，YouTube）」和「遊戲版（預設的演唱版本）」都先聽一遍，
   結果存進 D1 的 lyrics_asr（跟使用者在練歌房按「AI 即時辨識」是同一個快取），之後大家打開就是秒出。
   - YouTube：不下載也不轉存，影片網址直接交給 Gemini 讀（Google 官方支援的方式），跟 lyrics.js 的 runAsr 一樣。
   - 歌單：站上的 data/karaoke-yt.js（原版 MV 的影片 id）＋ data/karaoke-index.js（遊戲版的演唱版本），新歌先做。
     遊戲版挑法跟前端預設一樣：SEKAI ver. 優先，沒有就第一個不是伴奏的版本。
   - 每分鐘的 cron 叫一次 runAsrJob：一次只辨識一個（完整版約 2～3 分鐘），用租約避免兩輪疊在一起。
   - 失敗：影片不在清單／沒有音檔／辨識出來太少句（多半是純音樂）→ 不再試；其他錯誤最多試 3 次，間隔越拉越長；
     Gemini 限流（429）→ 整個排程停 30 分鐘。後台可以暫停／繼續（lyrics_asr_job 的 #off 列）。 */

const TYPE_ORDER = { i: 0, s: 1, v: 2, o: 2, a: 3, l: 4, f: 5, x: 6 };
const LEASE = 6 * 60e3, RETRY = 6 * 3600e3, MAX_TRIES = 3, GIVE_UP = 99;

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_asr_job (
      key TEXT PRIMARY KEY, song INTEGER, tries INTEGER NOT NULL DEFAULT 0, err TEXT, at INTEGER NOT NULL)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetAsrJob() { _schema = null; _list = { at: 0, items: null }; }

const getV = async (db, k) => { const r = await db.prepare('SELECT err, at FROM lyrics_asr_job WHERE key = ?').bind(k).first(); return r ? +r.at || 0 : 0; };
const setV = (db, k, v) => db.prepare('INSERT OR REPLACE INTO lyrics_asr_job (key, song, tries, err, at) VALUES (?, NULL, 0, NULL, ?)').bind(k, v).run();

/* 站上的兩份清單 → [{ song, key, yt?, abn? }]（新歌在前；同一首先遊戲版再原版，遊戲版短、比較快有結果） */
let _list = { at: 0, items: null };
export async function asrTargets(env, fetchImpl = fetch) {
  if (_list.items && Date.now() - _list.at < 3600e3) return _list.items;
  const base = env.SITE_BASE || 'https://project-sekai-center.com';
  const [yt, ki] = await Promise.all(['/data/karaoke-yt.js', '/data/karaoke-index.js'].map(p =>
    fetchImpl(base + p, { signal: AbortSignal.timeout(20_000) }).then(r => { if (!r.ok) throw new Error('site_' + r.status); return r.text(); })));
  const rows = (text, re) => { const o = {}; for (const m of text.matchAll(re)) { try { o[+m[1]] = JSON.parse(m[2]); } catch (e) {} } return o; };
  const YT = rows(yt, /^(\d+):(\{.*\}),?$/gm), VOC = rows(ki, /^(\d+):(\[\[.*\]\]),?$/gm);
  const ids = [...new Set([...Object.keys(YT), ...Object.keys(VOC)].map(Number))].sort((a, b) => b - a);
  const items = [];
  for (const id of ids) {
    const vocs = (VOC[id] || []).filter(v => Array.isArray(v) && v[0] && v[1] !== 'i').sort((a, b) => (TYPE_ORDER[a[1]] ?? 9) - (TYPE_ORDER[b[1]] ?? 9));
    const g = vocs.find(v => v[1] === 's') || vocs[0];
    if (g && /^[a-z0-9_]{3,40}$/i.test(g[0])) items.push({ song: id, key: asrKey('', g[0]), abn: g[0] });
    const m = YT[id] && YT[id].m;
    if (m && /^[A-Za-z0-9_-]{11}$/.test(m[0])) items.push({ song: id, key: asrKey(m[0], ''), yt: m[0] });
  }
  _list = { at: Date.now(), items };
  return items;
}

async function state(env) {
  // 只算目前版本（ASR_V）做好的：升版本後舊版本的結果照樣給練歌房用，但排程會用新的辨識方式重做一遍
  const done = new Set((((await env.DB.prepare("SELECT abn FROM lyrics_asr WHERE abn LIKE ? OR abn LIKE ?").bind('v' + ASR_V + ':%', 'yt' + ASR_V + ':%').all()) || {}).results || []).map(r => r.abn));
  const jobs = new Map((((await env.DB.prepare("SELECT key, tries, err, at FROM lyrics_asr_job WHERE key NOT LIKE '#%'").all()) || {}).results || []).map(r => [r.key, r]));
  return { done, jobs };
}

/* 排程每分鐘叫一次：輪到就辨識一個。回 { skipped } 或 { key, ok, … } */
export async function runAsrJob(env, fetchImpl = fetch, now = Date.now()) {
  if (!env.DB) return { skipped: 'no_db' };
  if (!env.GEMINI_API_KEY) return { skipped: 'no_ai' };
  await schema(env.DB);
  // lyrics_asr 由 lyrics.js 建；第一次排程時可能還沒有人用過練歌房
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS lyrics_asr (
      abn TEXT PRIMARY KEY, lines TEXT NOT NULL, map TEXT, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run();
  if (await getV(env.DB, '#off')) return { skipped: 'paused' };
  if (now < await getV(env.DB, '#next')) return { skipped: 'wait' };
  if (now < await getV(env.DB, '#lock')) return { skipped: 'busy' };
  await setV(env.DB, '#lock', now + LEASE);
  try {
    const items = await asrTargets(env, fetchImpl);
    const { done, jobs } = await state(env);
    const t = items.find(x => {
      if (done.has(x.key)) return false;
      const j = jobs.get(x.key);
      return !j || (j.tries < MAX_TRIES && now - j.at >= RETRY * j.tries);
    });
    if (!t) { await setV(env.DB, '#next', now + RETRY); return { idle: true }; }
    let r;
    try { r = await asrOne(env, t.yt ? { yt: t.yt } : { abn: t.abn }, fetchImpl); }
    catch (e) { r = { ok: false, error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }; }
    if (r.ok) { await env.DB.prepare('DELETE FROM lyrics_asr_job WHERE key = ?').bind(t.key).run(); return { key: t.key, ok: true, cached: !!r.cached, lines: r.lines || 0 }; }
    const err = (r.error || 'err') + (r.detail ? ':' + r.detail : '');
    if (/gemini_http_429/.test(err)) { await setV(env.DB, '#next', now + 30 * 60e3); return { key: t.key, ok: false, err, limited: true }; }
    const final = r.error === 'unknown_yt' || r.error === 'no_audio' || /too_few/.test(err);
    const prev = jobs.get(t.key);
    await env.DB.prepare('INSERT OR REPLACE INTO lyrics_asr_job (key, song, tries, err, at) VALUES (?, ?, ?, ?, ?)')
      .bind(t.key, t.song, final ? GIVE_UP : ((prev && prev.tries) || 0) + 1, err.slice(0, 120), now).run();
    return { key: t.key, ok: false, err, final };
  } finally {
    await setV(env.DB, '#lock', 0);
  }
}

/* 後台：進度（原版、遊戲版各做了幾首）、放棄的、是否暫停 */
export async function asrJobReport(env, fetchImpl = fetch) {
  await schema(env.DB);
  let items = [];
  try { items = await asrTargets(env, fetchImpl); } catch (e) {}
  let done = new Set(), jobs = new Map();
  try { ({ done, jobs } = await state(env)); } catch (e) {}
  const c = { game: [0, 0], yt: [0, 0] };
  let failed = 0;
  const fails = [];
  for (const x of items) {
    const k = x.yt ? 'yt' : 'game'; c[k][1]++;
    if (done.has(x.key)) c[k][0]++;
    else { const j = jobs.get(x.key); if (j && j.tries >= MAX_TRIES) { failed++; if (fails.length < 8) fails.push({ song: x.song, key: x.key, err: j.err, at: j.at }); } }
  }
  return { hasKey: !!env.GEMINI_API_KEY, paused: !!(await getV(env.DB, '#off')), next: await getV(env.DB, '#next'),
    game: { done: c.game[0], total: c.game[1] }, yt: { done: c.yt[0], total: c.yt[1] }, failed, fails };
}

export async function setAsrJobPaused(env, off) {
  await schema(env.DB);
  await setV(env.DB, '#off', off ? Date.now() : 0);
  if (!off) await setV(env.DB, '#next', 0);
}
