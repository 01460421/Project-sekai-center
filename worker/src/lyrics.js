/* 練歌房的歌詞翻譯＋羅馬拼音：GET /lyrics/tr?id=<LRCLIB 歌詞 id>
   - 只收 LRCLIB 的 id，歌詞由這裡自己去 lrclib.net 抓：不能被拿來翻任意文字。
   - 同一份歌詞只翻一次：結果（{原文那一行: [繁中翻譯, 羅馬拼音]}）存在 D1 的 lyrics_tr，之後誰來都直接回。
   - 新翻譯有上限：全站每天 LYRICS_CAP_DAY 份（預設 300）、每個來源 IP 每天 LYRICS_CAP_IP 份（預設 30），台灣時間 00:00 重置。
     IP 只存雜湊。快取命中不算額度。
   - 模型：env.AI_LYRICS_MODEL，沒設用 claude-sonnet-5（一首約 2 千 tokens 進、3 千 tokens 出，約 US$0.03）。
   表格第一次用到時才建（CREATE TABLE IF NOT EXISTS），不用另外跑遷移。 */
import { allowOrigin } from './cors.js';

const LRCLIB = 'https://lrclib.net/api/get/';
const MODEL = 'claude-sonnet-5';
const MAX_LINES = 160, MAX_CHARS = 8000;

let _schema = null;
export function _resetLyricsSchema() { _schema = null; }
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_tr (
      id INTEGER PRIMARY KEY, map TEXT NOT NULL, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_tr_at ON lyrics_tr(created_at)').run())
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}

/* LRC／純文字 → 一行一個字串（時間標記拿掉，空行留著）。前端（js/karaoke.js）用同一套規則切行，翻譯用「原文那一行」對回去 */
export function lyricLines(rec) {
  const src = (rec && (rec.syncedLyrics || rec.plainLyrics)) || '';
  return String(src).replace(/\r/g, '').split('\n')
    .map(l => l.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').trim());
}

function dayStart(now) {   // 台灣時間（UTC+8）今天 00:00 的毫秒數
  const t = now + 8 * 3600e3;
  return t - (t % 86400e3) - 8 * 3600e3;
}

async function ipHash(req) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lyrics:' + ip));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

const SYSTEM = `你是日文歌詞的翻譯與注音助手，服務台灣的音樂遊戲玩家（Project SEKAI）。
使用者會給你編號的歌詞行。對每一行輸出兩個字串：
1. 繁體中文（台灣用語）翻譯：自然、保留意境與語氣，可以意譯但不要加註解；英文或已經是中文的行可以照原文。
2. 平文式（Hepburn）羅馬拼音：全小寫、詞與詞之間空一格；助詞「は」寫 wa、「へ」寫 e、「を」寫 o；長音用重複母音（ou、uu）；英文單字照原樣。
只輸出一個 JSON 陣列，長度必須等於輸入的行數，第 n 個元素是第 n 行的 [翻譯, 羅馬拼音]。不要輸出任何其他文字。`;

export async function translateLines(env, texts, fetchImpl = fetch) {
  const user = texts.map((t, i) => (i + 1) + '. ' + t).join('\n');
  const r = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.AI_LYRICS_MODEL || MODEL, max_tokens: 12000, system: SYSTEM,
      messages: [{ role: 'user', content: '共 ' + texts.length + ' 行：\n' + user }] }),
    signal: AbortSignal.timeout(110_000),
  });
  const raw = await r.text();
  let d = null; try { d = JSON.parse(raw); } catch (e) {}
  if (!r.ok) throw new Error('ai_http_' + r.status + ((d && d.error && d.error.type) ? '_' + d.error.type : ''));
  const txt = ((d && d.content) || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const i = txt.indexOf('['), j = txt.lastIndexOf(']');
  if (i < 0 || j <= i) throw new Error('ai_no_json');
  let arr; try { arr = JSON.parse(txt.slice(i, j + 1)); } catch (e) { throw new Error('ai_bad_json'); }
  if (!Array.isArray(arr) || arr.length !== texts.length) throw new Error('ai_len_' + (Array.isArray(arr) ? arr.length : 'x') + '_' + texts.length);
  const out = {};
  texts.forEach((t, k) => {
    const v = arr[k];
    const zh = Array.isArray(v) ? String(v[0] || '') : '', ro = Array.isArray(v) ? String(v[1] || '') : '';
    out[t] = [zh.slice(0, 400), ro.slice(0, 400)];
  });
  return out;
}

function json(obj, status, h) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, h || {}) });
}

export async function handleLyrics(req, env, url, fetchImpl = fetch) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.headers.get('Origin') && !origin) return json({ error: 'origin' }, 403, h);
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  const id = url.searchParams.get('id') || '';
  if (!/^\d{1,10}$/.test(id)) return json({ error: 'bad_id' }, 400, h);
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await schema(env.DB);

  const hit = await env.DB.prepare('SELECT map FROM lyrics_tr WHERE id = ?').bind(+id).first();
  if (hit) return json({ ok: true, cached: true, map: JSON.parse(hit.map) }, 200, Object.assign({ 'cache-control': 'public, max-age=86400' }, h));

  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_ai' }, 503, h);
  const now = Date.now(), since = dayStart(now), ip = await ipHash(req);
  const capDay = +env.LYRICS_CAP_DAY || 300, capIp = +env.LYRICS_CAP_IP || 30;
  const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM lyrics_tr WHERE created_at >= ?').bind(since).first();
  if (all && all.n >= capDay) return json({ error: 'cap_day' }, 429, h);
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM lyrics_tr WHERE created_at >= ? AND ip = ?').bind(since, ip).first();
  if (mine && mine.n >= capIp) return json({ error: 'cap_ip' }, 429, h);

  const lr = await fetchImpl(LRCLIB + id, { headers: { 'user-agent': 'project-sekai-center/1.0 (+https://project-sekai-center.com) karaoke' } });
  if (lr.status === 404) return json({ error: 'not_found' }, 404, h);
  if (!lr.ok) return json({ error: 'lrclib_' + lr.status }, 502, h);
  const rec = await lr.json();
  const texts = [...new Set(lyricLines(rec).filter(Boolean))];
  if (!texts.length) return json({ error: 'empty' }, 422, h);
  if (texts.length > MAX_LINES || texts.join('').length > MAX_CHARS) return json({ error: 'too_long' }, 422, h);

  let map;
  try { map = await translateLines(env, texts, fetchImpl); }
  catch (e) { return json({ error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }, 502, h); }
  await env.DB.prepare('INSERT OR REPLACE INTO lyrics_tr (id, map, model, ip, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(+id, JSON.stringify(map), env.AI_LYRICS_MODEL || MODEL, ip, now).run();
  return json({ ok: true, cached: false, map }, 200, h);
}
