/* 英日介面的「翻譯這段」：POST /tr  { to: 'en'|'ja', texts: [中文段落…] } → { ok, out: [譯文…], cached: 命中快取的段數 }
   英文、日文介面上翻不到的整段中文（劇情摘要、卡片台詞、遊戲公告這類台服遊戲文字，js/i18n.js 標「TW text」的段落），
   使用者按了才翻（js/i18n.js 的 trPara）。
   - 只收本站 Origin（本機開發的 localhost 也放行）；不看 cookie、不需登入。
   - 一次最多 MAX_TEXTS 段、每段最多 MAX_CHARS 字、合計 MAX_TOTAL 字；沒有中文的段落原樣回、不算額度。
   - 同一段同一語言只翻一次：結果存 D1 的 text_tr（鍵是「語言＋原文」的雜湊），之後誰來都直接回，不算額度。
   - 速率限制（只算真的叫 AI 的請求）：同一個來源（IP 雜湊）每小時 TR_CAP_IP_HOUR 次（預設 30）、
     全站每天 TR_CAP_DAY 次（預設 2000，台灣時間 00:00 重置）。IP 只存加鹽雜湊。
   - 模型：有 GEMINI_API_KEY 用 Gemini flash（env.AI_TR_GEMINI_MODEL，預設 gemini-3.8-flash），否則用 Claude（env.AI_TR_MODEL，預設 claude-haiku-4-5）。
     兩把都沒有回 503 no_ai。
   表格第一次用到時才建（CREATE TABLE IF NOT EXISTS），不用另外跑遷移。 */
import { allowOrigin } from './cors.js';
import { aiFetch } from './relay.js';

export const MAX_TEXTS = 8, MAX_CHARS = 1500, MAX_TOTAL = 4000, MAX_BODY = 24 * 1024;
const GEM_MODEL = 'gemini-3.8-flash', CLAUDE_MODEL = 'claude-haiku-4-5';
const HAN = /[㐀-鿿]/;
const LANG = { en: 'English', ja: 'Japanese (日本語)' };

let _schema = null;
export function _resetTr() { _schema = null; }
function schema(db) {
  if (!_schema) {
    _schema = db.prepare('CREATE TABLE IF NOT EXISTS text_tr (h TEXT PRIMARY KEY, lang TEXT NOT NULL, out TEXT NOT NULL, model TEXT, created_at INTEGER NOT NULL)').run()
      .then(() => db.prepare('CREATE TABLE IF NOT EXISTS text_tr_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, n INTEGER NOT NULL, ok INTEGER NOT NULL, created_at INTEGER NOT NULL)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS text_tr_log_ip_at ON text_tr_log(ip, created_at)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS text_tr_log_at ON text_tr_log(created_at)').run())
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}

async function hex(s, n = 16) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, n).map(b => b.toString(16).padStart(2, '0')).join('');
}
const dayStart = now => { const t = now + 8 * 3600e3; return t - (t % 86400e3) - 8 * 3600e3; };   // 台灣時間今天 00:00
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

/* 驗證請求內容：回 { error } 或 { to, texts } */
export function checkTr(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'bad_json' };
  if (!LANG[b.to]) return { error: 'bad_lang' };
  if (!Array.isArray(b.texts) || !b.texts.length || b.texts.length > MAX_TEXTS) return { error: 'bad_texts' };
  const texts = b.texts.map(clean);
  if (texts.some(t => typeof t !== 'string' || t.length > MAX_CHARS)) return { error: 'too_long' };
  if (texts.reduce((a, t) => a + t.length, 0) > MAX_TOTAL) return { error: 'too_long' };
  return { to: b.to, texts };
}

const SYSTEM = to => `You translate text from a Taiwanese fan site about the rhythm game Project SEKAI COLORFUL STAGE! (Traditional Chinese, Taiwan server) into ${LANG[to]}.
The text is usually a story summary, a card quote or an in-game notice. Translate faithfully and naturally; do not add notes or explanations.
Character, unit, song, card and event names: use the official ${to === 'ja' ? 'Japanese' : 'English (Global server) or Japanese'} names when you know them (e.g. 一歌 → ${to === 'ja' ? '一歌' : 'Ichika'}, 25點，Nightcord見。 → ${to === 'ja' ? '25時、ナイトコードで。' : '25-ji, Nightcord de.'}).
You get a JSON array of strings. Reply with ONLY a JSON array of the same length, where item n is the translation of item n.`;

function parseArr(txt, n) {
  const i = txt.indexOf('['), j = txt.lastIndexOf(']');
  if (i < 0 || j <= i) throw new Error('ai_no_json');
  let arr; try { arr = JSON.parse(txt.slice(i, j + 1)); } catch (e) { throw new Error('ai_bad_json'); }
  if (!Array.isArray(arr) || arr.length !== n || arr.some(x => typeof x !== 'string')) throw new Error('ai_len');
  return arr.map(x => x.slice(0, MAX_CHARS * 3));
}

/* 叫 AI 翻一批：回 { out: [譯文…], model } */
export async function translateTexts(env, to, texts, fetchImpl = fetch) {
  const f = aiFetch(env, fetchImpl), user = JSON.stringify(texts);
  if (env.GEMINI_API_KEY) {
    const model = env.AI_TR_GEMINI_MODEL || GEM_MODEL;
    const r = await f('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM(to) }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: 8000, temperature: 0.2, responseMimeType: 'application/json' } }),
      signal: AbortSignal.timeout(60_000),
    });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error('ai_http_' + r.status);
    const parts = (d && d.candidates && d.candidates[0] && d.candidates[0].content && d.candidates[0].content.parts) || [];
    return { out: parseArr(parts.map(p => p.text || '').join(''), texts.length), model };
  }
  const model = env.AI_TR_MODEL || CLAUDE_MODEL;
  const r = await f('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 8000, system: SYSTEM(to), messages: [{ role: 'user', content: user }] }),
    signal: AbortSignal.timeout(60_000),
  });
  const d = await r.json().catch(() => null);
  if (!r.ok) throw new Error('ai_http_' + r.status);
  return { out: parseArr(((d && d.content) || []).filter(b => b.type === 'text').map(b => b.text).join(''), texts.length), model };
}

export async function handleTr(req, env, fetchImpl = fetch, now = Date.now()) {
  const origin = allowOrigin(req, env);
  const h = { 'content-type': 'application/json; charset=utf-8', vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'POST, OPTIONS'; h['access-control-allow-headers'] = 'content-type'; }
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: h });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!origin) return json({ error: 'origin' }, 403);
  if (!env.DB) return json({ error: 'no_db' }, 503);
  let body;
  try { const t = await req.text(); if (t.length > MAX_BODY) return json({ error: 'too_big' }, 413); body = JSON.parse(t); } catch (e) { return json({ error: 'bad_json' }, 400); }
  const v = checkTr(body);
  if (v.error) return json({ error: v.error }, 400);
  await schema(env.DB);
  const { to, texts } = v;
  const out = texts.map(t => (HAN.test(t) ? null : t));
  const keys = await Promise.all(texts.map(t => hex(to + '\n' + t)));
  let cached = 0;
  for (let i = 0; i < texts.length; i++) {
    if (out[i] != null) continue;
    const hit = await env.DB.prepare('SELECT out FROM text_tr WHERE h = ?').bind(keys[i]).first();
    if (hit) { out[i] = hit.out; cached++; }
  }
  const miss = [...new Set(texts.filter((t, i) => out[i] == null))];
  if (!miss.length) return json({ ok: true, out, cached });

  if (!env.GEMINI_API_KEY && !env.ANTHROPIC_API_KEY) return json({ error: 'no_ai' }, 503);
  const ip = await hex('tr:' + (env.SESSION_SECRET || '') + ':' + (req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || ''), 12);
  const capIp = +env.TR_CAP_IP_HOUR || 30, capDay = +env.TR_CAP_DAY || 2000;
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM text_tr_log WHERE ip = ? AND created_at >= ?').bind(ip, now - 3600e3).first();
  if (mine && mine.n >= capIp) return json({ error: 'rate_ip', retry: 3600 }, 429);
  const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM text_tr_log WHERE created_at >= ?').bind(dayStart(now)).first();
  if (all && all.n >= capDay) return json({ error: 'rate_day' }, 429);

  let res;
  try { res = await translateTexts(env, to, miss, fetchImpl); }
  catch (e) {
    await env.DB.prepare('INSERT INTO text_tr_log (ip, n, ok, created_at) VALUES (?, ?, 0, ?)').bind(ip, miss.length, now).run();
    return json({ error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }, 502);
  }
  await env.DB.prepare('INSERT INTO text_tr_log (ip, n, ok, created_at) VALUES (?, ?, 1, ?)').bind(ip, miss.length, now).run();
  const got = new Map(miss.map((t, i) => [t, res.out[i]]));
  for (let i = 0; i < texts.length; i++) {
    if (out[i] != null) continue;
    out[i] = got.get(texts[i]);
    await env.DB.prepare('INSERT OR REPLACE INTO text_tr (h, lang, out, model, created_at) VALUES (?, ?, ?, ?, ?)').bind(keys[i], to, out[i], res.model, now).run();
  }
  /* 舊的紀錄（兩天前）順手清掉，表不會一直長 */
  if (Math.random() < 0.05) await env.DB.prepare('DELETE FROM text_tr_log WHERE created_at < ?').bind(now - 2 * 86400e3).run().catch(() => {});
  return json({ ok: true, out, cached });
}
