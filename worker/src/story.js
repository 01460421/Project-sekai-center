/* 劇情閱讀器的 AI 翻譯：GET /story/tr?path=<劇本路徑>
   台服還沒有的劇情（日服先行、台服文本暫缺）閱讀器只能顯示日文原文；按「AI 翻譯成中文」就叫這裡。
   - path 只收閱讀器 stPaths() 產生的六種劇本路徑（活動、主線、卡片、區域對話、個人、特別），不能有「..」；
     日文劇本由這裡自己去素材站抓（sekai.best，抓不到換 pjsk.moe 的 .json）：不能被拿來翻任意文字。
   - 抽出每一句台詞（TalkData.Body）、字幕（SpecialEffectData 的字幕類）與說話者名字（WindowDisplayName），
     名字先翻（全話統一譯名），台詞分批同時翻，回 { ok, cached, map: {原文: 中文}, names: {日文名: 中文名} }。
   - 同一話只翻一次：存在 D1 的 story_tr（鍵是 path），之後誰來都直接回（可被 CDN 快取一天）。
   - 新翻譯的上限跟歌詞翻譯同一套：預設不限；有設 STORY_CAP_DAY（全站每天）／STORY_CAP_IP（每個 IP 每天）才擋，
     台灣時間 00:00 重置，IP 只存雜湊，快取命中不算。每次叫 AI 都記進 lyrics_ai_log（kind = 'story'）。
   - 模型：env.AI_STORY_MODEL，沒設沿用 AI_LYRICS_MODEL，再沒有用 claude-sonnet-5。
   表格第一次用到時才建（CREATE TABLE IF NOT EXISTS），不用另外跑遷移。 */
import { allowOrigin } from './cors.js';
import { aiFetch } from './relay.js';
import { aiLog } from './lyrics.js';

const MODEL = 'claude-sonnet-5';
const SRC = [p => 'https://storage.sekai.best/sekai-jp-assets/' + p, p => 'https://storage.pjsk.moe/sekai-jp-assets/' + p.replace(/\.asset$/, '.json')];
const W = '[A-Za-z0-9_-]{1,80}';
export const STORY_PATH = new RegExp('^(?:event_story/' + W + '/scenario/' + W + '|scenario/unitstory/' + W + '/' + W
  + '|character/member/' + W + '/' + W + '|scenario/actionset/group\\d{1,6}/' + W + '|scenario/profile/' + W
  + '|scenario/special/' + W + '/' + W + ')\\.asset$');
const BATCH_LINES = 80, BATCH_CHARS = 4000, MAX_LINES = 800, MAX_CHARS = 40000, TELOP = [8, 18, 24, 38];

let _schema = null;
export function _resetStorySchema() { _schema = null; }
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS story_tr (
      path TEXT PRIMARY KEY, map TEXT NOT NULL, names TEXT, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS story_tr_at ON story_tr(created_at)').run())
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}

function dayStart(now) {   // 台灣時間（UTC+8）今天 00:00 的毫秒數
  const t = now + 8 * 3600e3;
  return t - (t % 86400e3) - 8 * 3600e3;
}
async function ipHash(req) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('story:' + ip));
  return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function overCap(env, since, ip) {
  const capDay = +env.STORY_CAP_DAY || 0, capIp = +env.STORY_CAP_IP || 0;
  if (capDay) { const a = await env.DB.prepare('SELECT COUNT(*) AS n FROM story_tr WHERE created_at >= ?').bind(since).first(); if (a && a.n >= capDay) return 'cap_day'; }
  if (capIp) { const m = await env.DB.prepare('SELECT COUNT(*) AS n FROM story_tr WHERE created_at >= ? AND ip = ?').bind(since, ip).first(); if (m && m.n >= capIp) return 'cap_ip'; }
  return '';
}

/* 劇本 → 要翻的台詞／字幕（去重、照出現順序）與說話者名字。台詞的鍵跟前端 stParse 一樣（去掉 \r） */
export function storyTexts(data) {
  const lines = [], names = [], seenL = new Set(), seenN = new Set();
  const add = t => { t = String(t == null ? '' : t).replace(/\r/g, ''); if (t.trim() && !seenL.has(t)) { seenL.add(t); lines.push(t); } };
  ((data && data.TalkData) || []).forEach(td => {
    add(td.Body);
    const n = String(td.WindowDisplayName || '').trim();
    if (n && !seenN.has(n)) { seenN.add(n); names.push(n); }
  });
  ((data && data.SpecialEffectData) || []).forEach(se => { if (TELOP.indexOf(se.EffectType) >= 0) add(se.StringVal); });
  return { lines, names };
}

const SYSTEM = `你是手機音樂遊戲「Project SEKAI（プロジェクトセカイ カラフルステージ！ feat. 初音ミク）」的劇情翻譯，把日服的劇情劇本翻成繁體中文（台灣用語），給台灣玩家閱讀。
規則：
- 自然通順的台灣口語，保留每個角色的說話個性與語氣（活潑、冷淡、中二、敬語、關西腔等用中文的語感表現），不要加註解或括號說明。
- 稱謂的親疏要翻得自然：「〇〇さん」視情況譯成名字或「〇〇小姐／先生」，「〇〇くん／ちゃん」通常直接叫名字或用暱稱語感，「先輩」譯「學長／學姊」，不要硬留日文敬稱。
- 角色名用台服官方譯名（例如 星乃一歌、天馬司、宵崎奏、初音未來、鏡音鈴、巡音流歌）；不是官方角色、沒有通用譯名的片假名名字，照讀音取自然的中文音譯；「？？？」這類符號照原樣。
- 地名、團名、歌名有台服官方譯名就用官方的，沒有就保留原文（英文照原文）。
- 換行照原文的位置保留（用 \\n），一句不要拆成兩句、也不要把兩句合起來。
只輸出一個 JSON 陣列，長度必須等於輸入的行數，第 n 個元素是第 n 行的繁體中文字串。不要輸出任何其他文字。`;

async function askAi(env, head, texts, fetchImpl) {
  const user = texts.map((t, i) => (i + 1) + '. ' + JSON.stringify(t)).join('\n');
  const r = await aiFetch(env, fetchImpl)('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.AI_STORY_MODEL || env.AI_LYRICS_MODEL || MODEL, max_tokens: 12000, system: SYSTEM,
      messages: [{ role: 'user', content: head + '\n共 ' + texts.length + ' 行（每行是 JSON 字串）：\n' + user }] }),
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
  return arr.map((v, k) => (typeof v === 'string' && v.trim() ? v : texts[k]).slice(0, 1200));
}

/* 名字先翻一次（全話統一），台詞照順序切批、同時翻；每批都附上譯名表 */
export async function translateStory(env, { lines, names }, fetchImpl = fetch) {
  const nm = {};
  if (names.length) {
    const out = await askAi(env, '以下是劇情裡說話者的名字（角色名、路人稱呼如「女子生徒」「店員」也算），請翻成台服用的中文名字或自然的中文稱呼。', names, fetchImpl);
    names.forEach((n, k) => { nm[n] = out[k].slice(0, 40); });
  }
  const gloss = names.length ? '\n譯名對照（台詞裡出現這些名字時照這個譯）：' + names.map(n => n + '＝' + nm[n]).join('、') : '';
  const batches = []; let cur = [], len = 0;
  lines.forEach(t => {
    if (cur.length && (cur.length >= BATCH_LINES || len + t.length > BATCH_CHARS)) { batches.push(cur); cur = []; len = 0; }
    cur.push(t); len += t.length;
  });
  if (cur.length) batches.push(cur);
  const outs = await Promise.all(batches.map((b, k) => askAi(env, '以下是一話劇情的台詞（第 ' + (k + 1) + '／' + batches.length + ' 段，照劇中順序）。' + gloss, b, fetchImpl)));
  const map = {};
  batches.forEach((b, k) => b.forEach((t, i) => { map[t] = outs[k][i]; }));
  return { map, names: nm };
}

async function fetchScript(path, fetchImpl) {
  let last = 'not_found';
  for (const u of SRC) {
    try {
      const r = await fetchImpl(u(path), { cf: { cacheTtl: 86400 } });
      if (r.ok) { try { return JSON.parse(await r.text()); } catch (e) { last = 'bad_script'; continue; } }
      if (r.status !== 404 && r.status !== 403) last = 'src_' + r.status;
    } catch (e) { last = 'src_fetch'; }
  }
  throw new Error(last);
}

function json(obj, status, h) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json; charset=utf-8' }, h || {}) });
}
const _inflight = new Map();
const once = (k, fn) => { if (!_inflight.has(k)) _inflight.set(k, fn().finally(() => _inflight.delete(k))); return _inflight.get(k); };

export async function handleStoryTr(req, env, url, fetchImpl = fetch) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.headers.get('Origin') && !origin) return json({ error: 'origin' }, 403, h);
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  const path = url.searchParams.get('path') || '';
  if (path.indexOf('..') >= 0 || !STORY_PATH.test(path)) return json({ error: 'bad_path' }, 400, h);
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await schema(env.DB);

  const hit = await env.DB.prepare('SELECT map, names FROM story_tr WHERE path = ?').bind(path).first();
  if (hit) return json({ ok: true, cached: true, map: JSON.parse(hit.map), names: hit.names ? JSON.parse(hit.names) : {} }, 200, Object.assign({ 'cache-control': 'public, max-age=86400' }, h));

  if (!env.ANTHROPIC_API_KEY) return json({ error: 'no_ai' }, 503, h);
  const now = Date.now(), ip = await ipHash(req);
  const cap = await overCap(env, dayStart(now), ip);
  if (cap) return json({ error: cap }, 429, h);

  let data;
  try { data = await fetchScript(path, fetchImpl); }
  catch (e) { const m = String((e && e.message) || e); return json({ error: m }, m === 'not_found' ? 404 : 502, h); }
  const tx = storyTexts(data);
  if (!tx.lines.length) return json({ error: 'empty' }, 422, h);
  if (tx.lines.length > MAX_LINES || tx.lines.join('').length > MAX_CHARS) return json({ error: 'too_long' }, 422, h);

  const t0 = Date.now(), model = env.AI_STORY_MODEL || env.AI_LYRICS_MODEL || MODEL;
  let res;
  try { res = await once(path, () => translateStory(env, tx, fetchImpl)); }
  catch (e) {
    const detail = String((e && e.message) || e).slice(0, 80);
    await aiLog(env, { kind: 'story', src: path, ok: false, detail, model, ms: Date.now() - t0, ip });
    return json({ error: 'ai', detail }, 502, h);
  }
  await env.DB.prepare('INSERT OR REPLACE INTO story_tr (path, map, names, model, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(path, JSON.stringify(res.map), JSON.stringify(res.names), model, ip, now).run();
  await aiLog(env, { kind: 'story', src: path, ok: true, lines: tx.lines.length, model, ms: Date.now() - t0, ip });
  return json({ ok: true, cached: false, map: res.map, names: res.names }, 200, h);
}
