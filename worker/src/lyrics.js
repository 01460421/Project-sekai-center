/* 練歌房的歌詞翻譯＋羅馬拼音：GET /lyrics/tr?id=<LRCLIB 歌詞 id>
   - 只收 LRCLIB 的 id，歌詞由這裡自己去 lrclib.net 抓：不能被拿來翻任意文字。
   - 同一份歌詞只翻一次：結果（{原文那一行: [繁中翻譯, 羅馬拼音]}）存在 D1 的 lyrics_tr，之後誰來都直接回。
   - 新翻譯有上限：全站每天 LYRICS_CAP_DAY 份（預設 300）、每個來源 IP 每天 LYRICS_CAP_IP 份（預設 30），台灣時間 00:00 重置。
     IP 只存雜湊。快取命中不算額度。
   - 模型：env.AI_LYRICS_MODEL，沒設用 claude-sonnet-5（一首約 2 千 tokens 進、3 千 tokens 出，約 US$0.03）。
   表格第一次用到時才建（CREATE TABLE IF NOT EXISTS），不用另外跑遷移。 */
import { allowOrigin } from './cors.js';
import { aiFetch } from './relay.js';
import { hourly } from './fresh.js';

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

/* IP 雜湊加 SESSION_SECRET 當鹽（跟 tr.js／report.js／rate.js 一致）：以前沒加鹽，IPv4 只有 43 億種，拿到資料庫的人可以整個窮舉還原。
   回 [加鹽的, 舊的沒加鹽的]：新資料只存加鹽的；算每日上限時兩個都認，換版當天已經存的舊列才不會漏算（上限每天重置，隔天起舊的就對不到任何列）。 */
export async function ipHashes(req, env, tag = 'lyrics') {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || '';
  const hx = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
  return [await hx(tag + ':' + String((env && env.SESSION_SECRET) || '') + ':' + ip), await hx(tag + ':' + ip)];
}
/* LRCLIB 抓歌詞：以前沒設逾時、也沒包 try，LRCLIB 卡住或回的不是 JSON 時整個請求變成沒有 CORS 標頭的 500，前端只看得到「連不上」。
   回 { rec } 或 { error, status } */
async function fetchLrc(id, fetchImpl) {
  let lr;
  try { lr = await fetchImpl(LRCLIB + id, { headers: { 'user-agent': 'project-sekai-center/1.0 (+https://project-sekai-center.com) karaoke' }, signal: AbortSignal.timeout(15_000) }); }
  catch (e) { return { error: 'lrclib_fetch', status: 502 }; }
  if (lr.status === 404) return { error: 'not_found', status: 404 };
  if (!lr.ok) return { error: 'lrclib_' + lr.status, status: 502 };
  try { return { rec: await lr.json() }; } catch (e) { return { error: 'lrclib_bad', status: 502 }; }
}

const SYSTEM = `你是日文歌詞的翻譯與注音助手，服務台灣的音樂遊戲玩家（Project SEKAI）。
使用者會給你編號的歌詞行。對每一行輸出兩個字串：
1. 繁體中文（台灣用語）翻譯：自然、保留意境與語氣，可以意譯但不要加註解；英文或已經是中文的行可以照原文。
2. 平文式（Hepburn）羅馬拼音：全小寫、詞與詞之間空一格；助詞「は」寫 wa、「へ」寫 e、「を」寫 o；長音用重複母音（ou、uu）；英文單字照原樣。
只輸出一個 JSON 陣列，長度必須等於輸入的行數，第 n 個元素是第 n 行的 [翻譯, 羅馬拼音]。不要輸出任何其他文字。`;

export async function translateLines(env, texts, fetchImpl = fetch) {
  const user = texts.map((t, i) => (i + 1) + '. ' + t).join('\n');
  const r = await aiFetch(env, fetchImpl)('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.AI_LYRICS_MODEL || MODEL, max_tokens: 12000, system: SYSTEM,
      messages: [{ role: 'user', content: '共 ' + texts.length + ' 行：\n' + user }] }),
    signal: AbortSignal.timeout(110_000),
  });
  const raw = await r.text();
  let d = null; try { d = JSON.parse(raw); } catch (e) {}
  if (!r.ok) throw new Error('ai_http_' + r.status + ((d && d.error && d.error.type) ? '_' + d.error.type : '') + ((d && d.error && d.error.message) ? ':' + String(d.error.message).slice(0, 80) : ''));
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
  const now = Date.now(), since = dayStart(now), ips = await ipHashes(req, env), ip = ips[0];
  // 上限：預設全站每天 300 份、每個 IP 30 份（LYRICS_CAP_DAY／LYRICS_CAP_IP 可改，設 0 才不限）。每次叫 AI 都記進 lyrics_ai_log
  const cap = await overCap(env, 'lyrics_tr', since, ips, 'LYRICS_CAP_DAY', 'LYRICS_CAP_IP', ['tr']);
  if (cap) return json({ error: cap }, 429, h);

  const lr = await fetchLrc(id, fetchImpl);
  if (lr.error) return json({ error: lr.error }, lr.status, h);
  const texts = [...new Set(lyricLines(lr.rec).filter(Boolean))];
  if (!texts.length) return json({ error: 'empty' }, 422, h);
  if (texts.length > MAX_LINES || texts.join('').length > MAX_CHARS) return json({ error: 'too_long' }, 422, h);

  const t0 = Date.now(), model = env.AI_LYRICS_MODEL || MODEL;
  let map;
  try { map = await once('tr|' + id, () => translateLines(env, texts, fetchImpl)); }
  catch (e) {
    const detail = String((e && e.message) || e).slice(0, 80);
    await aiLog(env, { kind: 'tr', src: id, ok: false, detail, model, ms: Date.now() - t0, ip });
    return json({ error: 'ai', detail }, 502, h);
  }
  await env.DB.prepare('INSERT OR REPLACE INTO lyrics_tr (id, map, model, ip, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(+id, JSON.stringify(map), model, ip, now).run();
  await aiLog(env, { kind: 'tr', src: id, ok: true, lines: texts.length, model, ms: Date.now() - t0, ip });
  return json({ ok: true, cached: false, map }, 200, h);
}

/* ---------- 沒有歌詞的歌：AI 聽遊戲版音檔即時辨識（GET /lyrics/asr?abn=<音檔名>） ----------
   LRCLIB 找不到歌詞時，練歌房改叫這裡：抓遊戲版音檔（music/long，約 2 分鐘）交給 Gemini 聽，
   回「實際唱到的每一句＋開始秒數」，再用上面的 translateLines 一起做好繁中翻譯與羅馬拼音。
   - 只收遊戲音檔名（英數與底線），音檔由這裡自己去素材站抓：不能拿來辨識任意檔案。
   - 每個音檔只辨識一次，存 D1 的 lyrics_asr，之後誰來都直接回（可被 CDN 快取一天）。
   - 新辨識有上限：全站每天 LYRICS_ASR_CAP_DAY（預設 150）、每個 IP 每天 LYRICS_ASR_CAP_IP（預設 15）。
   - 模型：env.AI_ASR_MODEL，沒設用 gemini-2.5-flash（一首約 2 分鐘音訊，成本約 US$0.01）。沒設 GEMINI_API_KEY 回 503 no_ai。 */
const ASR_MODEL = 'gemini-3.8-flash';
/* 問不到模型清單（ListModels 失敗）時依序試這幾個 flash；不用 pro（太慢會逾時，2.5-pro 還不開放給新金鑰），也不沿用助手的 AI_GEMINI_MODEL */
const ASR_FALLBACK = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3-flash', 'gemini-2.5-flash'];
/* 模型名稱不寫死：Google 換代很快，舊名字一下架就 404。
   有設 env.AI_ASR_MODEL 就用它；沒設就問這把金鑰看得到哪些模型（ListModels），挑版本最新的 flash
   （排除 lite／image／tts／live／embedding 這些不適合聽歌的），結果在執行個體裡記 6 小時。 */
let _audioModel = { at: 0, name: '' };
const _badAudio = new Set();   // 這個執行個體裡 404 過的型號（例如不開放給這把金鑰），重挑時跳過
export function _resetAudioModel() { _audioModel = { at: 0, name: '' }; }
const verOf = n => (String(n).match(/(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;
export async function pickAudioModel(env, fetchImpl = fetch, force) {
  if (env.AI_ASR_MODEL) return env.AI_ASR_MODEL;
  if (!force && _audioModel.name && Date.now() - _audioModel.at < 6 * 3600e3) return _audioModel.name;
  // 分段辨識會同時送好幾段：還沒挑好模型時，每一段各問一次 ListModels（同一份清單問 3～5 次）。正在問的就共用同一個結果
  if (!force && _pickP) return _pickP;
  const p = listAudioModel(env, fetchImpl);
  if (!force) { _pickP = p; p.then(() => { if (_pickP === p) _pickP = null; }); }
  return p;
}
let _pickP = null;
async function listAudioModel(env, fetchImpl) {
  try {
    const r = await aiFetch(env, fetchImpl)('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { headers: { 'x-goog-api-key': env.GEMINI_API_KEY }, signal: AbortSignal.timeout(20_000) });
    const d = await r.json();
    const names = ((d && d.models) || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(n => /^gemini-/.test(n) && /flash/.test(n) && !/lite|image|tts|live|embed|audio-dialog|thinking-exp|computer|robotics/.test(n));   // 只用 flash
    // flash 優先：pro 聽一段 36 秒的片段就要 2 分鐘以上（實測逾時）；分段之後 flash 也不會漏句。同類版本新的優先；stable 優先、名字短的優先
    names.sort((a, b) => (/flash/.test(b) - /flash/.test(a)) || verOf(b) - verOf(a) || (/preview|exp/.test(a) - /preview|exp/.test(b)) || a.length - b.length);
    const best = names.find(n => !_badAudio.has(n));
    if (best) { _audioModel = { at: Date.now(), name: best }; return best; }
  } catch (e) {}
  return ASR_FALLBACK.find(n => !_badAudio.has(n)) || ASR_MODEL;
}
/* 打 Gemini 的 generateContent；模型 404（下架、改名）就重新挑一次再試一次 */
const _sleep = ms => new Promise(r => setTimeout(r, ms));
async function geminiAudio(env, body, fetchImpl) {
  let picked = 0;
  for (let i = 0; i < 4; i++) {
    const model = await pickAudioModel(env, fetchImpl, picked > 0);
    let r;
    try {
      r = await aiFetch(env, fetchImpl)('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(body), signal: AbortSignal.timeout(150_000),
      });
    } catch (e) { if (i < 3) { await _sleep(1500); continue; } throw e; }   // 連線中斷／逾時：等一下再試
    const raw = await r.text();
    let d = null; try { d = JSON.parse(raw); } catch (e) {}
    if ((r.status === 404 || r.status === 403) && picked < 3 && !env.AI_ASR_MODEL) { picked++; _badAudio.add(model); _resetAudioModel(); continue; }   // 下架／不開放（404），或這把金鑰沒有這個型號的權限（403，例如預覽版限付費方案）：換下一個（最多換 3 次）
    // 同時送好幾段常被限流（429）或遇到暫時錯誤（5xx）：退避後重試
    if ((r.status === 429 || r.status >= 500) && i < 3) { await _sleep(2000 * (i + 1) + Math.random() * 1000); continue; }
    if (!r.ok) throw new Error('gemini_http_' + r.status + ':' + model + ((d && d.error && d.error.message) ? ':' + String(d.error.message).slice(0, 80) : ''));   // 附上 Google 的錯誤訊息，後台才看得出是哪種 400
    const c = (((d && d.candidates) || [])[0] || {}).content;
    return { text: ((c && c.parts) || []).map(p => p.text || '').join(''), model };
  }
  throw new Error('gemini_no_model');
}
const AUDIO = [
  ['https://storage.sekai.best/sekai-jp-assets/', 'jp'], ['https://storage.pjsk.moe/sekai-jp-assets/', 'jp'],
  ['https://storage.sekai.best/sekai-tc-assets/', 'tc'], ['https://storage.pjsk.moe/sekai-tw-assets/', 'tc'],
  // 兩個素材站都沒有音檔的歌（例：アサガオの散る頃に），網站自己存了一份（js/sb-fallback.js 的 LOCAL_AUDIO）：最後試本站
  ['https://project-sekai-center.com/audio/', 'site'],
];
let _asrSchema = null;
export function _resetAsrSchema() { _asrSchema = null; }
function asrSchema(db) {
  if (!_asrSchema) {
    _asrSchema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_asr (
      abn TEXT PRIMARY KEY, lines TEXT NOT NULL, map TEXT, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_asr_at ON lyrics_asr(created_at)').run())
      .catch(e => { _asrSchema = null; throw e; });
  }
  return _asrSchema;
}

function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

/* MP3 長度（秒）：跳過 ID3v2，讀第一個音框的標頭；有 Xing／Info 表頭就用總音框數（VBR），沒有就用位元率估（CBR）。讀不出來回 0 */
export function mp3Duration(buf) {
  const u = new Uint8Array(buf); let p = 0;
  if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) p = 10 + ((u[6] & 0x7f) << 21 | (u[7] & 0x7f) << 14 | (u[8] & 0x7f) << 7 | (u[9] & 0x7f));
  for (let n = 0; p < u.length - 4 && n < 65536; p++, n++) if (u[p] === 0xff && (u[p + 1] & 0xe0) === 0xe0) break;
  if (p >= u.length - 4) return 0;
  const ver = (u[p + 1] >> 3) & 3, layer = (u[p + 1] >> 1) & 3, bi = u[p + 2] >> 4, si = (u[p + 2] >> 2) & 3, mono = (u[p + 3] >> 6) === 3;
  if (layer !== 1 || bi === 0 || bi === 15 || si === 3) return 0;   // 只處理 Layer III
  const v1 = ver === 3;
  const BR = v1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  const SR = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]][ver];
  if (!SR) return 0;
  const sr = SR[si], spf = v1 ? 1152 : 576;
  const xo = p + 4 + (v1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
  const tag = String.fromCharCode(u[xo], u[xo + 1], u[xo + 2], u[xo + 3]);
  if ((tag === 'Xing' || tag === 'Info') && (u[xo + 7] & 1)) {
    const frames = (u[xo + 8] << 24 | u[xo + 9] << 16 | u[xo + 10] << 8 | u[xo + 11]) >>> 0;
    if (frames) return frames * spf / sr;
  }
  return (u.length - p) * 8 / (BR[bi] * 1000);
}

/* 把 MP3 切成音框（frame），回 [{ off, len, t }]（t＝這個音框開始的秒數）。只處理 MPEG Layer III；遇到壞掉的位置往後找下一個同步字。 */
export function mp3Frames(buf) {
  const u = new Uint8Array(buf), out = []; let p = 0, t = 0;
  if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) p = 10 + ((u[6] & 0x7f) << 21 | (u[7] & 0x7f) << 14 | (u[8] & 0x7f) << 7 | (u[9] & 0x7f));
  while (p < u.length - 4) {
    if (!(u[p] === 0xff && (u[p + 1] & 0xe0) === 0xe0)) { p++; continue; }
    const ver = (u[p + 1] >> 3) & 3, layer = (u[p + 1] >> 1) & 3, bi = u[p + 2] >> 4, si = (u[p + 2] >> 2) & 3, pad = (u[p + 2] >> 1) & 1;
    if (layer !== 1 || bi === 0 || bi === 15 || si === 3 || ver === 1) { p++; continue; }
    const v1 = ver === 3;
    const BR = v1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    const sr = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]][ver][si];
    const len = Math.floor((v1 ? 144 : 72) * BR[bi] * 1000 / sr) + pad;
    if (len < 24 || p + len > u.length) break;
    out.push({ off: p, len, t }); t += (v1 ? 1152 : 576) / sr; p += len;
  }
  return out;
}
/* 切成重疊的片段：每段 WIN 秒、每 STEP 秒開一段（重疊 WIN−STEP 秒）。每段只「擁有」[start, start+STEP) 開口的句子，
   重疊的部分讓跨段的句子在擁有它的那段裡能完整聽到。回 [{ start, end, bytes }] */
export function mp3Chunks(buf, WIN = 36, STEP = 28) {
  const fr = mp3Frames(buf); if (fr.length < 50) return [];
  const total = fr[fr.length - 1].t, u = new Uint8Array(buf), out = [];
  for (let st = 0; st < total - 1; st += STEP) {
    const a = fr.findIndex(f => f.t >= st), b0 = fr.findIndex(f => f.t >= st + WIN), b = b0 < 0 ? fr.length : b0;
    if (a < 0 || b <= a) break;
    const bytes = u.slice(fr[a].off, fr[b - 1].off + fr[b - 1].len);
    out.push({ start: fr[a].t, end: b < fr.length ? fr[b].t : total, own: st + STEP, bytes });
    if (b >= fr.length) break;
  }
  return out;
}
const ENG_RULE = `英文的部分：這些是日本歌手用日式腔調唱的英文（片假名式發音：子音後面會多一個母音、r 和 l 不分、th 唱成 s 或 z、v 唱成 b，例如「ふぁいと」「どりーむ」「らぶ」）。請照日式英文的發音規則，還原成歌詞原本要唱的英文單字與句子，用正確拼寫的英文寫出來（例：聽到「ゆー あー まい どりーむ」寫成 "you are my dream"、「ふぁいと」寫成 "fight"、「えぶりばでぃ」寫成 "everybody"）。不要寫成片假名、不要硬湊成發音相近但意思不通的英文、也不要寫成羅馬拼音。挑不出是哪個字時，選最符合上下文、日本流行歌詞裡最常見的寫法。聽起來像英文、其實是日文的句子照日文寫。`;
const chunkPrompt = (c, dur) => `這是手機音樂遊戲「Project SEKAI」一首歌（遊戲版，全長 ${Math.round(dur)} 秒）從第 ${c.start.toFixed(1)} 秒到第 ${c.end.toFixed(1)} 秒的片段，片段長 ${(c.end - c.start).toFixed(1)} 秒。
請聽寫這個片段裡實際「唱出來」的歌詞，用原本的語言（多半是日文，照一般日文歌詞的寫法使用漢字與假名；英文照英文），不要翻譯、不要加註解。
${ENG_RULE}
每一句（一口氣唱完的一個樂句，約 2～8 秒）一個元素：
- t：這句開口的時間、e：這句唱完的時間，都是從「片段開頭」算起的秒數（0 ～ ${(c.end - c.start).toFixed(1)}），到小數點後兩位，請對準實際的聲音。
- w：把這句切成詞（日文照文節／詞，英文照單字），每個詞一組 [開口秒數, "詞"]，秒數同樣從片段開頭算；所有詞依序接起來要等於 text。
片段一開始就已經唱到一半的句子不要輸出；片段結尾被切到的句子照聽到的輸出。沒有人聲的片段輸出 []。
只輸出 JSON 陣列：[{"t": 秒數, "e": 秒數, "text": "這一句歌詞", "w": [[秒數, "詞"], …]}, …]，依時間排序，不要其他文字。`;

const asrPrompt = dur => `這是手機音樂遊戲「Project SEKAI」的歌曲音檔（遊戲版${dur ? '，全長 ' + Math.round(dur) + ' 秒' : '，約 2 分鐘'}）。請聽寫實際「唱出來」的歌詞，用原本的語言（多半是日文，照一般日文歌詞的寫法使用漢字與假名；英文照英文），不要翻譯、不要加註解。
${ENG_RULE}
每一句（通常是一口氣唱完的一個樂句，約 2～8 秒）一個元素，t 是這句開始唱的秒數（從音檔開頭算，到小數點後一位，請對準實際開口的時間）。前奏、間奏、純樂器的段落不要輸出。重複的段落（副歌等）照實際唱的次數重複輸出。
${dur ? '請一路聽到最後（' + Math.round(dur) + ' 秒），最後一段副歌、結尾的句子都要輸出，不要提早停。' : '請一路聽到最後，最後一段副歌、結尾的句子都要輸出。'}
只輸出 JSON 陣列：[{"t": 秒數, "text": "這一句歌詞"}, …]，依時間排序。如果整首都是純音樂、沒有人聲，輸出 []。`;

function parseAsr(s) {
  const i = s.indexOf('['), j = s.lastIndexOf(']');
  if (i < 0 || j < i) throw new Error('asr_no_json');
  let arr; try { arr = JSON.parse(s.slice(i, j + 1)); } catch (e) { throw new Error('asr_bad_json'); }
  if (!Array.isArray(arr)) throw new Error('asr_bad_json');
  const r2 = v => Math.round(+v * 100) / 100;
  return arr
    .map(x => {
      const o = { t: r2(x && x.t), text: String((x && x.text) || '').replace(/\s+/g, ' ').trim().slice(0, 120) };
      const e = r2(x && x.e); if (isFinite(e) && e > o.t && e - o.t < 20) o.e = e;
      // 逐詞時間：每個詞 [開口秒數, 詞]；要照時間遞增、在這句的範圍內、接起來大致等於整句，不然就不要（前端退回整句平均）
      if (Array.isArray(x && x.w)) {
        const w = x.w.filter(p => Array.isArray(p) && isFinite(+p[0]) && p[1] != null).map(p => [r2(p[0]), String(p[1])]);
        const joined = w.map(p => p[1]).join('').replace(/\s+/g, ''), want = o.text.replace(/\s+/g, '');
        const mono = w.every((p, i) => !i || p[0] >= w[i - 1][0]);
        if (w.length >= 1 && mono && joined === want && w[0][0] >= o.t - 0.6 && (!o.e || w[w.length - 1][0] <= o.e + 0.3)) o.w = w;
      }
      return o;
    })
    .filter(x => isFinite(x.t) && x.t >= 0 && x.t < 900 && x.text)
    .sort((a, b) => a.t - b.t);
}

/* 分段辨識的共用流程：chunks＝[{start, end, own}]，media(c) 回這段要送的媒體 part（MP3 片段或 YouTube 影片區段）。
   每段最多問 2 次；有段落失敗時，只要成功的段落佔 6 成以上就照樣採用（少幾句總比整首失敗好）。 */
async function transcribeChunks(env, chunks, dur, media, fetchImpl, extraCfg) {
  let model = '', ok = 0, lastErr = null;
  const parts = await Promise.all(chunks.map(async (c, k) => {
    let got = null;
    for (let i = 0; i < 2 && !got; i++) {
      try {
        const r = await geminiAudio(env, {
          contents: [{ role: 'user', parts: [media(c), { text: chunkPrompt(c, dur) }] }],
          generationConfig: Object.assign({ temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 32000 }, extraCfg || {}),
        }, fetchImpl);
        got = parseAsr(r.text); model = r.model;
      } catch (e) { lastErr = e; }
    }
    if (!got) return [];
    ok++;
    // 影片區段有時回「從影片開頭算」的秒數：全部都落在區段內、又超出區段長度，就當成絕對秒數
    const len = c.end - c.start;
    const abs = c.start > 5 && got.length && got.every(x => x.t >= c.start - 1.5) && got.some(x => x.t > len + 2);
    const base = abs ? 0 : c.start;
    const lo = k === 0 ? -1 : c.start, hi = k === chunks.length - 1 ? 1e9 : c.own;
    const sh = v => Math.round((base + v) * 100) / 100;
    return got.map(x => Object.assign({ t: sh(x.t), text: x.text }, x.e ? { e: sh(x.e) } : {}, x.w ? { w: x.w.map(p => [sh(p[0]), p[1]]) } : {}))
      .filter(x => x.t >= lo && x.t < hi && x.t <= dur + 0.5 && x.t - c.start <= len + 0.5);
  }));
  if (ok < Math.ceil(chunks.length * 0.6)) throw lastErr || new Error('asr_chunks_failed');
  const lines = [].concat(...parts).sort((a, b) => a.t - b.t)
    .filter((x, i, a) => !(i && a[i - 1].text === x.text && x.t - a[i - 1].t < 1.5));   // 接縫處重複的同一句去掉
  return { lines: lines.slice(0, MAX_LINES), model, dur };
}
/* 不切檔案、只算時間區段（YouTube 用）：每段 WIN 秒、每 STEP 秒一段 */
export function timeWindows(dur, WIN = 36, STEP = 28) {
  const out = [];
  for (let st = 0; st < dur - 1; st += STEP) { out.push({ start: st, end: Math.min(dur, st + WIN), own: st + STEP }); if (st + WIN >= dur) break; }
  return out;
}

export async function transcribeAudio(env, audioBuf, fetchImpl = fetch) {
  const dur = mp3Duration(audioBuf);
  /* 主要做法：切成約 36 秒的片段（重疊 8 秒）同時問，各段的秒數只在 36 秒內，不會像整首一起聽那樣越到後面越漂（實測整首聽會差到 10 秒以上） */
  const chunks = dur ? mp3Chunks(audioBuf) : [];
  if (chunks.length >= 2) return transcribeChunks(env, chunks, dur, c => ({ inline_data: { mime_type: 'audio/mpeg', data: b64(c.bytes) } }), fetchImpl);
  const data = b64(audioBuf);
  const ask = text => geminiAudio(env, {
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'audio/mpeg', data } }, { text }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 8000 },
  }, fetchImpl);
  const first = await ask(asrPrompt(dur));
  let lines = parseAsr(first.text);
  // 最後一句離結尾還有 20 秒以上（常見：漏掉最後一段副歌）→ 再問一次「這個秒數之後唱的」，接在後面
  const last = lines.length ? lines[lines.length - 1].t : 0;
  if (dur && lines.length && last < dur - 20) {
    try {
      const more = await ask(asrPrompt(dur) + `\n\n上一次只聽寫到 ${last.toFixed(1)} 秒「${lines[lines.length - 1].text}」為止，但後面還有唱。這次只輸出 ${last.toFixed(1)} 秒之後（不含這句）一直到 ${Math.round(dur)} 秒結尾實際唱的句子，格式一樣。`);
      const add = parseAsr(more.text).filter(x => x.t > last + 0.5 && x.t < dur);
      lines = lines.concat(add);
    } catch (e) {}
  }
  return { lines: lines.slice(0, MAX_LINES), model: first.model, dur };
}

/* AI 歌詞紀錄：每一次真的叫 AI（辨識／對齊）都記一筆，成功失敗都記（快取命中不記）。不限次數，但留下紀錄給後台看。 */
let _logSchema = null;
function logSchema(db) {
  if (!_logSchema) {
    _logSchema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_ai_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, src TEXT, ok INTEGER, detail TEXT, lines INTEGER, model TEXT, ms INTEGER, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_ai_log_at ON lyrics_ai_log(created_at)').run())
      .catch(e => { _logSchema = null; throw e; });
  }
  return _logSchema;
}
export function _resetLogSchema() { _logSchema = null; }
export async function aiLog(env, x) {
  try {
    await logSchema(env.DB);
    await env.DB.prepare('INSERT INTO lyrics_ai_log (kind, src, ok, detail, lines, model, ms, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(x.kind, x.src, x.ok ? 1 : 0, String(x.detail || '').slice(0, 120), x.lines || 0, x.model || '', x.ms || 0, x.ip || '', Date.now()).run();
  } catch (e) {}
}
/* 後台：最近的紀錄＋今天／近 7 天統計 */
export async function aiLogReport(env, limit = 50) {
  await logSchema(env.DB);
  const rows = await env.DB.prepare('SELECT kind, src, ok, detail, lines, model, ms, ip, created_at FROM lyrics_ai_log ORDER BY id DESC LIMIT ?').bind(Math.min(200, limit)).all();
  const since = dayStart(Date.now());
  const agg = await env.DB.prepare(`SELECT kind, SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS today, SUM(CASE WHEN created_at >= ? AND ok = 1 THEN 1 ELSE 0 END) AS today_ok,
    COUNT(*) AS week, SUM(ok) AS week_ok, COUNT(DISTINCT ip) AS users FROM lyrics_ai_log WHERE created_at >= ? GROUP BY kind`).bind(since, since, since - 6 * 86400e3).all();
  return { rows: rows.results || [], stats: agg.results || [] };
}
/* 同一首正在辨識中又有人來要：等同一個結果，不重複叫 AI（每個執行個體內） */
const _inflight = new Map();
const once = (k, fn) => { if (!_inflight.has(k)) _inflight.set(k, fn().finally(() => _inflight.delete(k))); return _inflight.get(k); };
/* 上限：沒設環境變數時用檔頭寫的預設值（翻譯 300／30、辨識 150／15、對齊 200／20；修正歌詞沒有預設＝不限，那條要登入）。
   這些端點不用登入、不帶 Origin 的請求也會通過來源檢查，預設不限的話任何人寫支腳本換著 id 打就能一直花 AI 額度。
   要放寬就設大一點的數字；設成 "0" 或 "off" 才是不限。 */
const CAP_DEF = { LYRICS_CAP_DAY: 300, LYRICS_CAP_IP: 30, LYRICS_ASR_CAP_DAY: 150, LYRICS_ASR_CAP_IP: 15, LYRICS_ALIGN_CAP_DAY: 200, LYRICS_ALIGN_CAP_IP: 20 };
export const capOf = (env, name, defs = CAP_DEF) => { const v = env[name]; if (v == null || v === '') return defs[name] || 0; if (/^(0|off|none)$/i.test(String(v).trim())) return 0; const n = +v; return n > 0 ? n : defs[name] || 0; };
/* 今天「叫了 AI 但失敗」的次數（lyrics_ai_log 的 ok = 0）。以前上限只數成功存進去的列，失敗的永遠不算：
   拿一份 AI 一定做不好的內容（純音樂、回的行數對不上）反覆打，每次都花錢卻永遠碰不到上限。
   - 沒叫到 AI 的失敗（沒有音檔、影片不在清單）與排程自己跑的（ip = 'cron'）不算。
   - 上游直接拒絕的（*_http_*：限流、過載，沒計費）也不算：AI 服務中斷時才不會把全站當天的額度耗光，也不會讓剛好在那段時間開了幾首歌的人被擋到隔天。
   - ips 有給＝只算這個來源（新舊兩種雜湊都認）；沒給＝全站。
   紀錄表讀不到就當 0（跟以前一樣只數成功的）。 */
export async function aiFails(env, kinds, since, ips) {
  try {
    await logSchema(env.DB);
    const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM lyrics_ai_log WHERE created_at >= ? AND ok = 0 AND ip <> 'cron' AND detail NOT IN ('no_audio', 'unknown_yt') AND kind IN (" + kinds.map(() => '?').join(',') + ')'
      + " AND detail NOT LIKE 'ai_http_%' AND detail NOT LIKE 'gemini_http_%'" + (ips ? ' AND ip IN (?, ?)' : '')).bind(since, ...kinds, ...(ips || [])).first();
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}
async function overCap(env, table, since, ips, dayVar, ipVar, kinds, capDay = capOf(env, dayVar), capIp = capOf(env, ipVar)) {
  if (capDay) { const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE created_at >= ?').bind(since).first(); if (((all && all.n) || 0) + await aiFails(env, kinds, since) >= capDay) return 'cap_day'; }
  if (capIp) { const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE created_at >= ? AND ip IN (?, ?)').bind(since, ips[0], ips[1]).first(); if (((mine && mine.n) || 0) + await aiFails(env, kinds, since, ips) >= capIp) return 'cap_ip'; }
  return '';
}

/* 站上的完整版清單：影片 id → 秒數（清單格式 ["影片id",秒數,…]），每個執行個體記 1 小時 */
let _ytList = { at: 0, text: '' };
export function _resetYtList() { _ytList = { at: 0, text: '' }; }
async function ytLenFromSite(env, id, fetchImpl) {
  if (!_ytList.text || Date.now() - _ytList.at > 3600e3) {
    try { const r = await fetchImpl(hourly((env.SITE_BASE || 'https://project-sekai-center.com') + '/data/karaoke-yt.js'), { signal: AbortSignal.timeout(15_000) });
      if (r.ok) _ytList = { at: Date.now(), text: await r.text() }; } catch (e) {}
  }
  const m = _ytList.text.match(new RegExp('"' + id.replace(/[^A-Za-z0-9_-]/g, '') + '",(\\d+)'));
  const len = m ? +m[1] : 0;
  return len >= 60 && len <= 900 ? len : 0;
}

/* 快取鍵：v<版本>:<遊戲音檔名>／yt<版本>:<YouTube id>。改辨識方式就升版本，排程會照新版本全部重做一次 */
export const ASR_V = 5;
export const asrKey = (yt, abn, v = ASR_V) => yt ? 'yt' + v + ':' + yt : 'v' + v + ':' + abn;

export async function handleAsr(req, env, url, fetchImpl = fetch) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.headers.get('Origin') && !origin) return json({ error: 'origin' }, 403, h);
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  const abn = url.searchParams.get('abn') || '', yt = url.searchParams.get('yt') || '';
  if (yt ? !/^[A-Za-z0-9_-]{11}$/.test(yt) : !/^[a-z0-9_]{3,40}$/i.test(abn)) return json({ error: yt ? 'bad_yt' : 'bad_abn' }, 400, h);
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await asrSchema(env.DB);

  // v5：英文照日式英文的發音還原成正確英文（ENG_RULE）。v4（分段辨識＋逐詞時間，但英文常被聽成怪字）在排程重做完之前先頂著用；
  // v1 漏最後一段副歌、v2 時間越漂越遠、v3 沒有逐詞時間，都不再使用
  const key = asrKey(yt, abn);
  const hit = await env.DB.prepare('SELECT lines, map, model FROM lyrics_asr WHERE abn = ?').bind(key).first()
    || await env.DB.prepare('SELECT lines, map, model FROM lyrics_asr WHERE abn = ?').bind(asrKey(yt, abn, 4)).first();
  if (hit) {
    // 手動修正過（管理員套用或採用了會員的修正）：回修正者的名字，練歌房顯示感謝；快取短一點，修正後很快看得到
    let fixBy = '';
    if (/^manual:/.test(hit.model || '')) {
      try { const f = await env.DB.prepare("SELECT user_name FROM lyrics_fix WHERE src = ? AND status IN ('approved', 'applied') ORDER BY reviewed_at DESC, id DESC LIMIT 1").bind(key).first(); fixBy = (f && f.user_name) || ''; } catch (e) {}
    }
    return json(Object.assign({ ok: true, cached: true, lines: JSON.parse(hit.lines), map: hit.map ? JSON.parse(hit.map) : null }, fixBy ? { fixBy } : {}),
      200, Object.assign({ 'cache-control': 'public, max-age=' + (/^manual:/.test(hit.model || '') ? 600 : 3600) }, h));   // 一小時：採用的修正最晚一小時大家都看得到
  }

  if (!env.GEMINI_API_KEY) return json({ error: 'no_ai' }, 503, h);
  const now = Date.now(), since = dayStart(now), ips = await ipHashes(req, env), ip = ips[0];
  const cap = await overCap(env, 'lyrics_asr', since, ips, 'LYRICS_ASR_CAP_DAY', 'LYRICS_ASR_CAP_IP', ['asr', 'asr-yt']);
  if (cap) return json({ error: cap }, 429, h);
  const out = await once('asr|' + key, async () => {
    const t0 = Date.now();
    const r = await runAsr(env, { yt, abn, key, ip, now }, fetchImpl);
    await aiLog(env, { kind: yt ? 'asr-yt' : 'asr', src: yt || abn, ok: r.status === 200, detail: r.body.detail || r.body.error, lines: (r.body.lines || []).length, model: r.model, ms: Date.now() - t0, ip });
    return r;
  });
  return json(out.body, out.status, h);
}

/* GET /lyrics/asr-list：已經辨識好的清單（練歌房的「已辨識」篩選與「AI 歌詞」標籤用）。
   回 { abn: [遊戲音檔名…], yt: [YouTube 影片 id…] }，只有鍵、不含歌詞內容；CDN 快取 5 分鐘 */
export async function handleAsrList(req, env) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin', 'cache-control': 'public, max-age=300' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  if (!env.DB) return json({ abn: [], yt: [] }, 200, h);
  await asrSchema(env.DB);
  const rows = (await env.DB.prepare("SELECT abn FROM lyrics_asr WHERE abn LIKE 'v4:%' OR abn LIKE 'yt4:%' OR abn LIKE 'v5:%' OR abn LIKE 'yt5:%'").all()).results || [];
  const abn = new Set(), yt = new Set();
  for (const r of rows) { const k = String(r.abn), i = k.indexOf(':'); (k[0] === 'v' ? abn : yt).add(k.slice(i + 1)); }
  return json({ abn: [...abn], yt: [...yt] }, 200, h);
}

/* 排程預先辨識用（見 asrjob.js）：跟使用者叫的同一套、存同一個快取鍵；已經有就不再叫 AI。回 { ok, cached, error, lines } */
export async function asrOne(env, { yt, abn }, fetchImpl = fetch) {
  await asrSchema(env.DB);
  const key = asrKey(yt, abn);
  const hit = await env.DB.prepare('SELECT abn FROM lyrics_asr WHERE abn = ?').bind(key).first();
  if (hit) return { ok: true, cached: true };
  const t0 = Date.now(), ip = 'cron';
  const r = await once('asr|' + key, () => runAsr(env, { yt, abn, key, ip, now: t0 }, fetchImpl));
  await aiLog(env, { kind: yt ? 'asr-yt' : 'asr', src: yt || abn, ok: r.status === 200, detail: r.body.detail || r.body.error, lines: (r.body.lines || []).length, model: r.model, ms: Date.now() - t0, ip });
  return { ok: r.status === 200, error: r.body.error, detail: r.body.detail, status: r.status, lines: (r.body.lines || []).length };
}

async function runAsr(env, { yt, abn, key, ip, now }, fetchImpl) {
  const fail = (status, body) => ({ status, body });
  let res;
  if (yt) {
    // 完整版（YouTube）：只收站上完整版清單（data/karaoke-yt.js）裡的影片，長度也從清單拿；Gemini 直接讀 YouTube 影片的指定區段
    const len = await ytLenFromSite(env, yt, fetchImpl);
    if (!len) return fail(404, { error: 'unknown_yt' });
    try {
      res = await transcribeChunks(env, timeWindows(len), len, c => ({
        file_data: { file_uri: 'https://www.youtube.com/watch?v=' + yt },
        video_metadata: { start_offset: Math.floor(c.start) + 's', end_offset: Math.ceil(c.end) + 's' },
      }), fetchImpl, { mediaResolution: 'MEDIA_RESOLUTION_LOW' });
    } catch (e) { return fail(502, { error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }); }
  } else {
    // 遊戲版音檔：sekai.best 日服 → 鏡像日服 → 台服兩個（台服獨有的歌）
    const buf = await fetchGameAudio(abn, fetchImpl);
    if (!buf) return fail(404, { error: 'no_audio' });
    try { res = await transcribeAudio(env, buf, fetchImpl); }
    catch (e) { return fail(502, { error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }); }
  }
  if (res.lines.length < 4) return Object.assign(fail(502, { error: 'ai', detail: 'too_few_' + res.lines.length }), { model: res.model });

  // 翻譯＋拼音（跟 LRCLIB 歌詞同一套）；失敗就只存原文，前端照常顯示
  // 重新辨識（v4 → v5）時，同一句歌詞沿用舊的翻譯，只翻新出現的句子，省一半以上的翻譯費
  let map = null;
  if (env.ANTHROPIC_API_KEY) {
    const texts = [...new Set(res.lines.map(l => l.text))];
    let old = {};
    try { const o = await env.DB.prepare('SELECT map FROM lyrics_asr WHERE abn = ?').bind(asrKey(yt, abn, 4)).first(); if (o && o.map) old = JSON.parse(o.map) || {}; } catch (e) {}
    const need = texts.filter(t => !old[t]);
    try {
      const fresh = need.length ? await translateLines(env, need, fetchImpl) : {};
      map = {}; for (const t of texts) if (fresh[t] || old[t]) map[t] = fresh[t] || old[t];
    } catch (e) { const keep = texts.filter(t => old[t]); if (keep.length) { map = {}; for (const t of keep) map[t] = old[t]; } }
  }
  await env.DB.prepare('INSERT OR REPLACE INTO lyrics_asr (abn, lines, map, model, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(key, JSON.stringify(res.lines), map ? JSON.stringify(map) : null, res.model, ip, now).run();
  return { status: 200, body: { ok: true, cached: false, lines: res.lines, map }, model: res.model };
}


/* ---------- 自動對齊：LRCLIB 的完整版歌詞 → 遊戲版（GET /lyrics/align?id=<LRCLIB id>&abn=<音檔名>） ----------
   遊戲版只唱完整版的一部分（常常是第一段＋副歌，中間會剪），LRCLIB 的時間軸只有開頭對得上。
   這裡把編號過的歌詞行和遊戲版音檔一起交給 Gemini，問「實際唱了哪幾行、各從幾秒開始」，
   回傳的就是遊戲版的時間軸（同一行唱兩次就出現兩次）。每份歌詞＋音檔只做一次，存 D1 的 lyrics_align。
   上限：全站每天 LYRICS_ALIGN_CAP_DAY（預設 200）、每個 IP 每天 LYRICS_ALIGN_CAP_IP（預設 20）；模型 env.AI_ASR_MODEL。 */
let _alignSchema = null;
export function _resetAlignSchema() { _alignSchema = null; }
function alignSchema(db) {
  if (!_alignSchema) {
    _alignSchema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_align (
      k TEXT PRIMARY KEY, lines TEXT NOT NULL, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_align_at ON lyrics_align(created_at)').run())
      .catch(e => { _alignSchema = null; throw e; });
  }
  return _alignSchema;
}

async function fetchGameAudio(abn, fetchImpl) {
  for (const [base] of AUDIO) {
    try {
      const r = await fetchImpl(base + 'music/long/' + abn + '/' + abn + '.mp3', { signal: AbortSignal.timeout(30_000) });
      if (!r.ok) continue;
      const b = await r.arrayBuffer();
      if (b.byteLength > 50_000 && b.byteLength < 15_000_000) return b;
    } catch (e) {}
  }
  return null;
}

export async function alignLines(env, audioBuf, texts, fetchImpl = fetch) {
  const dur = mp3Duration(audioBuf);
  const prompt = `這是手機音樂遊戲「Project SEKAI」的歌曲音檔（遊戲版，${dur ? '全長 ' + Math.round(dur) + ' 秒' : '約 2 分鐘'}，是完整版剪短的版本，請一路聽到最後）。下面是這首歌「完整版」的歌詞，每行有編號。
請邊聽邊對：遊戲版實際唱了哪幾行、每一行從第幾秒開始唱（從音檔開頭算，到小數點後一位）。沒唱到的行不要輸出；同一行唱了兩次就輸出兩次。
只輸出 JSON 陣列：[{"n": 行號, "t": 秒數}, …]，依時間排序，不要其他文字。

` + texts.map((t, i) => (i + 1) + '. ' + t).join('\n');
  const { text: s, model } = await geminiAudio(env, {
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'audio/mpeg', data: b64(audioBuf) } }, { text: prompt }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 6000 },
  }, fetchImpl);
  const i = s.indexOf('['), j = s.lastIndexOf(']');
  if (i < 0 || j < i) throw new Error('align_no_json');
  let arr; try { arr = JSON.parse(s.slice(i, j + 1)); } catch (e) { throw new Error('align_bad_json'); }
  if (!Array.isArray(arr)) throw new Error('align_bad_json');
  const lines = arr
    .map(x => ({ n: Math.round(+(x && x.n)), t: Math.round(+(x && x.t) * 100) / 100 }))
    .filter(x => x.n >= 1 && x.n <= texts.length && isFinite(x.t) && x.t >= 0 && x.t < 900)
    .sort((a, b) => a.t - b.t)
    .map(x => ({ t: x.t, text: texts[x.n - 1] }));
  return { lines, model };
}

export async function handleAlign(req, env, url, fetchImpl = fetch) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.headers.get('Origin') && !origin) return json({ error: 'origin' }, 403, h);
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  const id = url.searchParams.get('id') || '', abn = url.searchParams.get('abn') || '';
  if (!/^\d{1,10}$/.test(id)) return json({ error: 'bad_id' }, 400, h);
  if (!/^[a-z0-9_]{3,40}$/i.test(abn)) return json({ error: 'bad_abn' }, 400, h);
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await alignSchema(env.DB);
  const k = id + '|' + abn;
  const hit = await env.DB.prepare('SELECT lines FROM lyrics_align WHERE k = ?').bind(k).first();
  if (hit) return json({ ok: true, cached: true, lines: JSON.parse(hit.lines) }, 200, Object.assign({ 'cache-control': 'public, max-age=86400' }, h));

  if (!env.GEMINI_API_KEY) return json({ error: 'no_ai' }, 503, h);
  const now = Date.now(), since = dayStart(now), ips = await ipHashes(req, env), ip = ips[0];
  const cap = await overCap(env, 'lyrics_align', since, ips, 'LYRICS_ALIGN_CAP_DAY', 'LYRICS_ALIGN_CAP_IP', ['align']);
  if (cap) return json({ error: cap }, 429, h);
  const t0 = Date.now();
  const done = async (status, body, model) => { await aiLog(env, { kind: 'align', src: id + '|' + abn, ok: status === 200, detail: body.detail || body.error, lines: (body.lines || []).length, model, ms: Date.now() - t0, ip }); return json(body, status, h); };

  const lr = await fetchLrc(id, fetchImpl);
  if (lr.error) return json({ error: lr.error }, lr.status, h);
  const texts = lyricLines(lr.rec).filter(Boolean);
  if (!texts.length) return json({ error: 'empty' }, 422, h);
  if (texts.length > MAX_LINES || texts.join('').length > MAX_CHARS) return json({ error: 'too_long' }, 422, h);
  const buf = await fetchGameAudio(abn, fetchImpl);
  if (!buf) return json({ error: 'no_audio' }, 404, h);

  let res;
  try { res = await alignLines(env, buf, texts, fetchImpl); }
  catch (e) { return done(502, { error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }); }
  if (res.lines.length < 3) return done(502, { error: 'ai', detail: 'too_few_' + res.lines.length }, res.model);
  await env.DB.prepare('INSERT OR REPLACE INTO lyrics_align (k, lines, model, ip, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(k, JSON.stringify(res.lines), res.model, ip, now).run();
  return done(200, { ok: true, cached: false, lines: res.lines }, res.model);
}


/* ---------- 手動修正歌詞（＋自動對齊）：POST /lyrics/fix、GET /lyrics/fix?src=、POST /lyrics/fix/review ----------
   練歌房的 AI 歌詞（lyrics_asr）可以由使用者改字：
   - 只改字（行數不變）：照原本的時間，前端把每行的 t／e 一起送來。
   - 改字後自動對齊（行數可以變）：把改好的歌詞（照演唱順序、重複的句子也列出來）和音檔一起交給 Gemini，
     問每一行從幾秒唱到幾秒；遊戲版用音檔、完整版直接讓 Gemini 讀 YouTube 影片。
   要登入才能送（防洗版）。存哪裡：
   - 管理員送的直接蓋掉 lyrics_asr（大家馬上看到，舊版本留在 lyrics_fix 當紀錄）。
   - 一般會員送的：馬上套用在他自己的帳號（GET 回 mine，換裝置也一樣），同時進 lyrics_fix 等管理員審核
     （審核在練歌房裡：管理員打開那首歌會看到「N 份修正建議」）；採用後公開，/lyrics/asr 回 fixBy，練歌房顯示「感謝 ○○ 修正」。
   - 會員可以把自己的修正收回（POST /lyrics/fix/mine {act:'revert'}），回到公開版。
   翻譯：沒改到的句子沿用原本的翻譯，只翻新句子。
   上限：預設不限；LYRICS_FIX_CAP_DAY／LYRICS_FIX_CAP_IP 可以設。同一個帳號每天最多送 FIX_PENDING_DAY 份待審。 */
const FIX_PENDING_DAY = 20, FIX_LINE_MAX = 200, FIX_MAX_LINES = 400, FIX_MAX_CHARS = 20000;   // 手動修正不限次數；只有要叫 AI 的「自動對齊」每天 20 次
let _fixSchema = null;
export function _resetFixSchema() { _fixSchema = null; }
function fixSchema(db) {
  if (!_fixSchema) {
    _fixSchema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_fix (
      id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT NOT NULL, lines TEXT NOT NULL, map TEXT, prev TEXT, aligned INTEGER,
      user_id TEXT, user_name TEXT, status TEXT NOT NULL, hidden INTEGER, ip TEXT, created_at INTEGER NOT NULL, reviewed_at INTEGER)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_fix_src ON lyrics_fix(src, status)').run())
      .catch(e => { _fixSchema = null; throw e; });
  }
  return _fixSchema;
}
/* 'abn:0030_02' / 'yt:XXXXXXXXXXX' → { abn, yt, key（目前版本的 lyrics_asr 鍵） } */
export function parseFixSrc(s) {
  const m = /^(abn|yt):(.+)$/.exec(String(s || ''));
  if (!m) return null;
  if (m[1] === 'yt') return /^[A-Za-z0-9_-]{11}$/.test(m[2]) ? { yt: m[2], abn: '', key: asrKey(m[2], '') } : null;
  return /^[a-z0-9_]{3,40}$/i.test(m[2]) ? { yt: '', abn: m[2], key: asrKey('', m[2]) } : null;
}
const cleanText = t => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, FIX_LINE_MAX);
const num2 = v => Math.round(+v * 100) / 100;

/* 對齊：歌詞已經照演唱順序排好（第 n 行就是第 n 句），只問每一行的開始／結束秒數 */
export async function alignFixed(env, media, dur, texts, fetchImpl = fetch, extraCfg) {
  const prompt = `這是手機音樂遊戲「Project SEKAI」的歌曲${dur ? '（全長 ' + Math.round(dur) + ' 秒，請一路聽到最後）' : '（請一路聽到最後）'}。下面是這首歌「實際唱出來」的歌詞，已經照演唱順序排好、每行有編號（同一句唱兩次就會出現兩次）。
請邊聽邊對：每一行從第幾秒開始唱（t）、唱到第幾秒結束（e），都從音檔開頭算、到小數點後一位，請對準實際的聲音。每一行都要輸出，順序跟編號一樣。
${ENG_RULE.replace('英文的部分：', '歌詞裡的英文：').split('。')[0]}。
只輸出 JSON 陣列：[{"n": 行號, "t": 秒數, "e": 秒數}, …]，不要其他文字。

` + texts.map((t, i) => (i + 1) + '. ' + t).join('\n');
  const { text: s, model } = await geminiAudio(env, {
    contents: [{ role: 'user', parts: [media, { text: prompt }] }],
    generationConfig: Object.assign({ temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 12000 }, extraCfg || {}),
  }, fetchImpl);
  const i = s.indexOf('['), j = s.lastIndexOf(']');
  if (i < 0 || j < i) throw new Error('fix_no_json');
  let arr; try { arr = JSON.parse(s.slice(i, j + 1)); } catch (e) { throw new Error('fix_bad_json'); }
  if (!Array.isArray(arr)) throw new Error('fix_bad_json');
  const T = new Array(texts.length).fill(null), E = new Array(texts.length).fill(null);
  for (const x of arr) {
    const n = Math.round(+(x && x.n)), t = +(x && x.t), e = +(x && x.e);
    if (!(n >= 1 && n <= texts.length) || !isFinite(t) || t < 0 || t > 1200 || T[n - 1] != null) continue;
    T[n - 1] = t; if (isFinite(e) && e > t) E[n - 1] = e;
  }
  const got = T.filter(v => v != null).length;
  if (got < Math.max(2, Math.ceil(texts.length * 0.5))) throw new Error('fix_too_few_' + got);
  // 沒對到的行：前後兩個有對到的行之間平均分；時間要跟著行號往後走（AI 偶爾會倒退）
  const end = dur || Math.max(...T.filter(v => v != null)) + 5;
  for (let k = 0; k < T.length; k++) {
    if (T[k] != null) continue;
    let a = k - 1; while (a >= 0 && T[a] == null) a--;
    let b = k + 1; while (b < T.length && T[b] == null) b++;
    const ta = a >= 0 ? T[a] : 0, tb = b < T.length ? T[b] : end;
    for (let q = a + 1; q < b; q++) T[q] = ta + (tb - ta) * (q - a) / (b - a);
    k = b - 1;
  }
  for (let k = 1; k < T.length; k++) if (T[k] < T[k - 1] + 0.3) T[k] = T[k - 1] + 0.3;
  const lines = texts.map((text, k) => {
    const t = num2(T[k]), nx = k + 1 < T.length ? T[k + 1] : end;
    const e = E[k] != null && E[k] > T[k] && E[k] <= nx + 0.5 ? num2(E[k]) : null;
    return Object.assign({ t, text }, e ? { e } : {});
  });
  return { lines, model };
}

async function fixUser(req, env) {
  try { const { currentUser } = await import('./auth.js'); return await currentUser(req, env); } catch (e) { return null; }
}
function fixCors(req, env) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-credentials'] = 'true'; h['access-control-allow-methods'] = 'GET, POST, OPTIONS'; h['access-control-allow-headers'] = 'content-type'; }
  return { origin, h };
}
async function currentMap(env, src) {
  for (const k of [src.key, asrKey(src.yt, src.abn, 4)]) {
    const r = await env.DB.prepare('SELECT lines, map FROM lyrics_asr WHERE abn = ?').bind(k).first();
    if (r) { let m = {}; try { m = JSON.parse(r.map || '{}') || {}; } catch (e) {} return { lines: r.lines, map: m }; }
  }
  return { lines: null, map: {} };
}
async function writeShared(env, src, lines, map, who, now) {
  await asrSchema(env.DB);
  await env.DB.prepare('INSERT OR REPLACE INTO lyrics_asr (abn, lines, map, model, ip, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(src.key, JSON.stringify(lines), map && Object.keys(map).length ? JSON.stringify(map) : null, 'manual:' + who, 'fix', now).run();
}

export async function handleLyricsFix(req, env, url, fetchImpl = fetch, getUser = fixUser) {
  const { origin, h } = fixCors(req, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await fixSchema(env.DB);
  const review = url.pathname.endsWith('/review'), mineOp = url.pathname.endsWith('/mine');

  if (req.method === 'GET' && !review && !mineOp) {
    const src = parseFixSrc(url.searchParams.get('src'));
    if (!src) return json({ error: 'bad_src' }, 400, h);
    const user = await getUser(req, env);
    if (!user) return json({ login: false, admin: false }, 200, h);
    const out = { login: true, admin: !!user.is_admin };
    // 自己最新的一份（還沒收回的）：套用在他的帳號上，不管審核結果
    const m = await env.DB.prepare('SELECT id, lines, map, status, created_at FROM lyrics_fix WHERE src = ? AND user_id = ? AND (hidden IS NULL OR hidden = 0) ORDER BY id DESC LIMIT 1').bind(src.key, String(user.id)).first();
    if (m) out.mine = { id: m.id, lines: JSON.parse(m.lines), map: m.map ? JSON.parse(m.map) : null, status: m.status, at: m.created_at };
    if (user.is_admin) {
      const rows = (await env.DB.prepare("SELECT id, lines, map, aligned, user_name, created_at FROM lyrics_fix WHERE src = ? AND status = 'pending' ORDER BY id DESC LIMIT 5").bind(src.key).all()).results || [];
      out.pending = rows.map(r => ({ id: r.id, lines: JSON.parse(r.lines), map: r.map ? JSON.parse(r.map) : null, aligned: !!r.aligned, by: r.user_name || '', at: r.created_at }));
    }
    return json(out, 200, h);
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405, h);
  if (!origin) return json({ error: 'origin' }, 403, h);
  let body = null;
  try { const t = await req.text(); if (t.length > 60000) return json({ error: 'too_big' }, 413, h); body = JSON.parse(t); } catch (e) { return json({ error: 'bad_json' }, 400, h); }
  const user = await getUser(req, env), now = Date.now(), ips = await ipHashes(req, env), ip = ips[0];
  if (!user) return json({ error: 'login', message: '登入後才能存到帳號並送審' }, 401, h);

  if (mineOp) {
    const src = parseFixSrc(body && body.src);
    if (!src || (body && body.act) !== 'revert') return json({ error: 'bad_req' }, 400, h);
    await env.DB.prepare('UPDATE lyrics_fix SET hidden = 1 WHERE src = ? AND user_id = ?').bind(src.key, String(user.id)).run();
    return json({ ok: true }, 200, h);
  }

  if (review) {
    if (!user || !user.is_admin) return json({ error: 'not_admin' }, 403, h);
    const id = Math.round(+(body && body.id)), act = body && body.act;
    if (!(id > 0) || (act !== 'approve' && act !== 'reject')) return json({ error: 'bad_req' }, 400, h);
    const row = await env.DB.prepare('SELECT id, src, lines, map, status FROM lyrics_fix WHERE id = ?').bind(id).first();
    if (!row || row.status !== 'pending') return json({ error: 'not_found' }, 404, h);
    if (act === 'approve') {
      const src = parseFixSrc(row.src.replace(/^v\d+:/, 'abn:').replace(/^yt\d+:/, 'yt:'));
      if (!src) return json({ error: 'bad_src' }, 400, h);
      const cur = await currentMap(env, src);
      await writeShared(env, src, JSON.parse(row.lines), row.map ? JSON.parse(row.map) : null, user.id, now);
      await env.DB.prepare("UPDATE lyrics_fix SET status = 'approved', prev = ?, reviewed_at = ? WHERE id = ?").bind(cur.lines, now, id).run();
    } else {
      await env.DB.prepare("UPDATE lyrics_fix SET status = 'rejected', reviewed_at = ? WHERE id = ?").bind(now, id).run();
    }
    return json({ ok: true }, 200, h);
  }

  const src = parseFixSrc(body && body.src);
  if (!src) return json({ error: 'bad_src' }, 400, h);
  const raw = Array.isArray(body && body.lines) ? body.lines : [];
  const items = raw.map(x => (typeof x === 'string' ? { text: x } : (x || {}))).map(x => Object.assign({}, x, { text: cleanText(x.text) })).filter(x => x.text);
  if (items.length < 2) return json({ error: 'empty' }, 400, h);
  if (items.length > FIX_MAX_LINES || items.reduce((n, x) => n + x.text.length, 0) > FIX_MAX_CHARS) return json({ error: 'too_long' }, 422, h);
  const align = !!(body && body.align);
  /* 手動改（不叫 AI）不設次數上限；要叫 AI 的自動對齊才算站上／IP 上限和每個帳號每天 FIX_PENDING_DAY 次 */
  if (align) {
    const cap = await overCap(env, 'lyrics_fix', dayStart(now), ips, 'LYRICS_FIX_CAP_DAY', 'LYRICS_FIX_CAP_IP', ['fix-align']);
    if (cap) return json({ error: cap }, 429, h);
  }
  if (align && !user.is_admin) {
    const mine = await env.DB.prepare("SELECT COUNT(*) AS n FROM lyrics_fix WHERE user_id = ? AND created_at >= ? AND aligned = 1").bind(String(user.id), dayStart(now)).first();
    if (mine && mine.n >= FIX_PENDING_DAY) return json({ error: 'too_many' }, 429, h);
  }

  let lines, model = '';
  const t0 = Date.now(), texts = items.map(x => x.text);
  if (align) {
    if (!env.GEMINI_API_KEY) return json({ error: 'no_ai' }, 503, h);
    try {
      if (src.yt) {
        const len = await ytLenFromSite(env, src.yt, fetchImpl);
        if (!len) return json({ error: 'unknown_yt' }, 404, h);
        ({ lines, model } = await alignFixed(env, { file_data: { file_uri: 'https://www.youtube.com/watch?v=' + src.yt } }, len, texts, fetchImpl, { mediaResolution: 'MEDIA_RESOLUTION_LOW' }));
      } else {
        const buf = await fetchGameAudio(src.abn, fetchImpl);
        if (!buf) return json({ error: 'no_audio' }, 404, h);
        ({ lines, model } = await alignFixed(env, { inline_data: { mime_type: 'audio/mpeg', data: b64(buf) } }, mp3Duration(buf), texts, fetchImpl));
      }
    } catch (e) {
      const detail = String((e && e.message) || e).slice(0, 80);
      await aiLog(env, { kind: 'fix-align', src: src.key, ok: false, detail, lines: 0, model, ms: Date.now() - t0, ip });
      return json({ error: 'ai', detail }, 502, h);
    }
    await aiLog(env, { kind: 'fix-align', src: src.key, ok: true, lines: lines.length, model, ms: Date.now() - t0, ip });
  } else {
    // 只改字：每行要有時間，而且照順序往後走
    let last = -1;
    lines = [];
    for (const x of items) {
      const t = +x.t, e = +x.e;
      if (!isFinite(t) || t < 0 || t > 1200 || t + 0.01 < last) return json({ error: 'bad_times' }, 400, h);   // 前端增刪行時會自己補時間（內插），一樣要照順序
      last = t;
      lines.push(Object.assign({ t: num2(t), text: x.text }, isFinite(e) && e > t && e <= 1200 ? { e: num2(e) } : {}));
    }
  }

  // 翻譯：沿用原本那份的句子，只翻新出現的
  const cur = await currentMap(env, src), old = cur.map || {};
  const uniq = [...new Set(lines.map(l => l.text))], need = uniq.filter(t => !old[t]);
  let map = {};
  for (const t of uniq) if (old[t]) map[t] = old[t];
  if (need.length && env.ANTHROPIC_API_KEY) { try { Object.assign(map, await translateLines(env, need, fetchImpl)); } catch (e) {} }

  const shared = !!user.is_admin;
  const name = String(user.name || user.discord_name || '會員').slice(0, 40);   // 不存 email
  // 新的一份取代自己同一首舊的待審（審核的人只要看最新那份）
  await env.DB.prepare("UPDATE lyrics_fix SET status = 'replaced' WHERE src = ? AND user_id = ? AND status = 'pending'").bind(src.key, String(user.id)).run();
  await env.DB.prepare('INSERT INTO lyrics_fix (src, lines, map, prev, aligned, user_id, user_name, status, ip, created_at, reviewed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(src.key, JSON.stringify(lines), Object.keys(map).length ? JSON.stringify(map) : null, shared ? cur.lines : null, align ? 1 : 0,
      String(user.id), name, shared ? 'applied' : 'pending', ip, now, shared ? now : null).run();
  if (shared) await writeShared(env, src, lines, map, user.id, now);
  return json({ ok: true, lines, map, shared, pending: !shared }, 200, h);
}


/* ---------- 對唱分部：AI 依演唱者清單幫每句歌詞標「誰唱的」（GET /lyrics/parts?abn=<音檔名>&who=<角色 id,…>[&peek=1]） ----------
   遊戲裡的歌詞沒有分部資料。這裡拿已經辨識好的 AI 歌詞（lyrics_asr，同一個音檔）＋遊戲版音檔＋這個演唱版本的角色清單，
   問 Gemini「每一句是誰唱的」；聽不出來、或是大家一起唱的句子回空陣列（前端當成「全員」），不硬猜。
   - 只收音檔名＋角色 id（1–26、2～6 位），歌詞由這裡自己從 D1 拿：不能被拿來標任意文字。
   - peek=1：只查快取、絕不叫 AI（練歌房打開歌就先問一次，沒有就顯示「AI 標分部」按鈕，使用者按了才真的叫）。
   - 每份（音檔＋角色＋歌詞內容）只做一次，存 D1 的 lyrics_parts；歌詞被修正過（內容雜湊變了）才會再做。
   - 費用：一次 Gemini flash 聽約 2 分鐘的音檔（跟自動對齊同級），快取命中不花錢。
   上限：全站每天 LYRICS_PARTS_CAP_DAY（預設 300）、每個 IP 每天 LYRICS_PARTS_CAP_IP（預設 30）。 */
const PART_NAMES = ['', '星乃一歌', '天馬咲希', '望月穂波', '日野森志歩', '花里みのり', '桐谷遥', '桃井愛莉', '日野森雫', '小豆沢こはね', '白石杏', '東雲彰人', '青柳冬弥', '天馬司', '鳳えむ', '草薙寧々', '神代類', '宵崎奏', '朝比奈まふゆ', '東雲絵名', '暁山瑞希', '初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', 'MEIKO', 'KAITO'];
const PART_MALE = new Set([11, 12, 13, 16, 23, 26]);
let _partsSchema = null;
export function _resetPartsSchema() { _partsSchema = null; }
function partsSchema(db) {
  if (!_partsSchema) {
    _partsSchema = db.prepare(`CREATE TABLE IF NOT EXISTS lyrics_parts (
      k TEXT PRIMARY KEY, parts TEXT NOT NULL, model TEXT, ip TEXT, created_at INTEGER NOT NULL)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS lyrics_parts_at ON lyrics_parts(created_at)').run())
      .catch(e => { _partsSchema = null; throw e; });
  }
  return _partsSchema;
}
/* 歌詞內容的雜湊（FNV-1a）：歌詞改過就是另一份分部 */
export function textHash(texts) {
  let h = 0x811c9dc5; const s = texts.join('\n');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
export function partsPrompt(lines, who, dur) {
  const desc = id => PART_NAMES[id] + (id >= 21 ? '（虛擬歌手：VOCALOID 合成的歌聲）' : PART_MALE.has(id) ? '（男聲）' : '（女聲）');
  return `這是手機音樂遊戲「Project SEKAI」的歌曲音檔（遊戲版，${dur ? '全長 ' + Math.round(dur) + ' 秒' : '約 2 分鐘'}）。這個版本的演唱者有：${who.map(desc).join('、')}。
下面是這首歌的歌詞，每行有編號和開始秒數。請邊聽邊判斷：每一行是誰唱的（可以是一位或多位）。
規則：
- 只有在聽得很確定時才寫名字。聲音分不出來、或是所有人一起唱，就輸出空陣列 []（代表全員）。不要猜。
- 名字只能用上面列的這幾位，照原樣寫。
只輸出 JSON 陣列：[{"n": 行號, "s": ["名字", …]}, …]，每一行都要有，不要其他文字。

` + lines.map((l, i) => (i + 1) + '. [' + (+l.t).toFixed(1) + 's] ' + l.text).join('\n');
}
/* AI 的回答 → 跟歌詞一樣長的陣列，每項是角色 id 陣列（[]＝全員）。名字對不上的丟掉；全部人都列出來也當成全員 */
export function parseParts(s, n, who) {
  const i = s.indexOf('['), j = s.lastIndexOf(']');
  if (i < 0 || j < i) throw new Error('parts_no_json');
  let arr; try { arr = JSON.parse(s.slice(i, j + 1)); } catch (e) { throw new Error('parts_bad_json'); }
  if (!Array.isArray(arr)) throw new Error('parts_bad_json');
  const byName = new Map(who.map(id => [PART_NAMES[id], id]));
  const out = Array.from({ length: n }, () => []);
  let got = 0;
  for (const x of arr) {
    const k = Math.round(+(x && x.n)) - 1;
    if (!(k >= 0 && k < n) || !Array.isArray(x.s)) continue;
    const ids = [...new Set(x.s.map(v => byName.get(String(v).trim())).filter(Boolean))].sort((a, b) => a - b);
    out[k] = ids.length >= who.length ? [] : ids;
    got++;
  }
  if (got < Math.ceil(n * 0.5)) throw new Error('parts_too_few_' + got);
  return out;
}
export async function handleParts(req, env, url, fetchImpl = fetch) {
  const origin = allowOrigin(req, env);
  const h = { vary: 'Origin' };
  if (origin) { h['access-control-allow-origin'] = origin; h['access-control-allow-methods'] = 'GET, OPTIONS'; }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.headers.get('Origin') && !origin) return json({ error: 'origin' }, 403, h);
  if (req.method !== 'GET') return json({ error: 'method' }, 405, h);
  const abn = url.searchParams.get('abn') || '', peek = url.searchParams.get('peek') === '1';
  if (!/^[a-z0-9_]{3,40}$/i.test(abn)) return json({ error: 'bad_abn' }, 400, h);
  const who = [...new Set(String(url.searchParams.get('who') || '').split(',').map(Number))].filter(n => Number.isInteger(n) && n >= 1 && n <= 26).sort((a, b) => a - b);
  if (who.length < 2 || who.length > 6) return json({ error: 'bad_who' }, 400, h);
  if (!env.DB) return json({ error: 'no_db' }, 503, h);
  await asrSchema(env.DB); await partsSchema(env.DB);
  const row = await env.DB.prepare('SELECT lines FROM lyrics_asr WHERE abn = ?').bind(asrKey('', abn)).first()
    || await env.DB.prepare('SELECT lines FROM lyrics_asr WHERE abn = ?').bind(asrKey('', abn, 4)).first();
  if (!row) return json({ ok: true, parts: null, error: 'no_lyrics' }, 200, h);
  const lines = JSON.parse(row.lines || '[]').filter(l => l && l.text);
  if (lines.length < 2 || lines.length > MAX_LINES) return json({ ok: true, parts: null, error: 'no_lyrics' }, 200, h);
  const hash = textHash(lines.map(l => l.text)), k = abn + '|' + who.join(',') + '|' + hash;
  const pack = parts => lines.map((l, i) => ({ t: l.t, text: l.text, s: parts[i] || [] }));
  const hit = await env.DB.prepare('SELECT parts FROM lyrics_parts WHERE k = ?').bind(k).first();
  if (hit) return json({ ok: true, cached: true, h: hash, parts: pack(JSON.parse(hit.parts)) }, 200, Object.assign({ 'cache-control': 'public, max-age=3600' }, h));
  if (peek) return json({ ok: true, parts: null, h: hash }, 200, Object.assign({ 'cache-control': 'public, max-age=300' }, h));   // 只查快取：沒有就說沒有，不叫 AI

  if (!env.GEMINI_API_KEY) return json({ error: 'no_ai' }, 503, h);
  const now = Date.now(), since = dayStart(now), ips = await ipHashes(req, env), ip = ips[0];
  const cap = await overCap(env, 'lyrics_parts', since, ips, '', '', ['parts'], +env.LYRICS_PARTS_CAP_DAY || 300, +env.LYRICS_PARTS_CAP_IP || 30);
  if (cap) return json({ error: cap }, 429, h);
  const out = await once('parts|' + k, async () => {
    const t0 = Date.now();
    const done = (status, body, model) => aiLog(env, { kind: 'parts', src: abn + '|' + who.join(','), ok: status === 200, detail: body.detail || body.error, lines: lines.length, model, ms: Date.now() - t0, ip }).then(() => ({ status, body }));
    const buf = await fetchGameAudio(abn, fetchImpl);
    if (!buf) return { status: 404, body: { error: 'no_audio' } };
    let parts, model = '';
    try {
      const r = await geminiAudio(env, {
        contents: [{ role: 'user', parts: [{ inline_data: { mime_type: 'audio/mpeg', data: b64(buf) } }, { text: partsPrompt(lines, who, mp3Duration(buf)) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', maxOutputTokens: 8000 },
      }, fetchImpl);
      model = r.model; parts = parseParts(r.text, lines.length, who);
    } catch (e) { return done(502, { error: 'ai', detail: String((e && e.message) || e).slice(0, 80) }, model); }
    await env.DB.prepare('INSERT OR REPLACE INTO lyrics_parts (k, parts, model, ip, created_at) VALUES (?, ?, ?, ?, ?)').bind(k, JSON.stringify(parts), model, ip, now).run();
    return done(200, { ok: true, cached: false, h: hash, parts: pack(parts) }, model);
  });
  return json(out.body, out.status, h);
}
