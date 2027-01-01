/* 即時對話（Gemini Live）的轉接：瀏覽器 ←WebSocket→ 這裡 ←WebSocket→ Google。跟瀏覽器的訊息見 fromBrowser、fromGoogle。

   為什麼不讓瀏覽器直接連 Google：直連時用量只有瀏覽器看得到，後端擋不住每月上限，也關不掉已經開著的連線。

   - Worker 側（liveInfo、liveOpen）只看身分、地區、有沒有額度，再把連線交給 AiRelay 的一個實例（relay.js，名字 live1:<本人>，在美國西岸）。
   - 實例側（Room）：同一個人一定進同一個實例，新的連線取代舊的。
   - 時間與錢都先扣一小段（voice_use），快用完再扣下一段；扣不到、資料庫讀不到都當成沒額度，用到已經扣好的那一刻就由這裡關掉兩端。
     結束時退回沒用到的。Google 改價或用量多到超過預留時，差額直接補記。
   - 用掉的時間取大的：連線開著的時間（不含確認卡）、送出去的聲音、收到的回答。一輪產生得比播放快，所以只看經過時間會少算。
     每人每天另外有金額上限，跟全站的一起扣（livecost.js 的 personCap）。
   - 給 Google 的設定只由這裡產生；瀏覽器只能送 fromBrowser 認得的幾種訊息。
   - 聲音、字幕、對話只經過記憶體。紀錄只有代號、秒數、微美元、則數；例外的訊息可能含網址或內容，一律不記。 */
import { claim, refund, remain, days, within, b64 } from './voiceuse.js';
import { Meter, WORST, START, STEP, personCap, MAX_OUT, CTX_MAX, CTX_KEEP, toks } from './livecost.js';
import { liveCfg, liveModel, hardOff } from './liveset.js';
import { declare, checkCall, runSite, wrap } from './livetools.js';
import { liveText, isChar, DEFAULT_CHAR } from './hi-persona.js';
import { SAME_USER, noteIds } from './hi-who.js';
import { injectSecrets } from './secrets.js';
import { toTrad } from './s2t.js';
import { pageLang } from '../../js/saytext.js';
import { HI_PAGES } from '../../js/hitools.js';

export const LIVE_URL = 'https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const SLICE = 15, EARLY = 5, MIN_SEC = 5, OPENS = 40;      // 每次扣幾秒、剩幾秒時補扣、一次最少算幾秒、一天最多開幾次
const IDLE = 25e3, GONE = 15e3, CARD = 180e3, TURN_SEC = 65, GATE = 15e3, BLIND = 45e3;   // 沒人說話、瀏覽器沒聲音、確認卡合計、一輪最多講幾秒、多久重看一次開關、多久看不到就關
const WAIT = { start: 5e3, dial: 10e3, setup: 10e3, db: 4e3, site: 10e3, browser: 30e3, act: 100e3, test: 15e3 };
const MAX_BIN = 8192, MAX_TXT = 16384, SAYS = 10, BADS = 5, CALLS = 60, ACTS = 60;   // 不設步驟上限（2027/1 站長要求）：只擋一直叫工具停不下來

/* 結束原因：[關閉碼, 給使用者看的話, 可不可以自動重連] */
const WHY = {
  stop: [4000, '即時對話已結束。'], idle: [4000, '一段時間沒有說話，已自動結束。'], gone: [4000, '連線中斷了。', 1],
  day: [4001, '今天的即時對話時間用完了。'], month: [4002, '全站本月的即時對話用完了。'], one: [4003, '這次的即時對話到時間了。'],
  other: [4004, '已在另一個分頁開始即時對話。'], google: [4005, '即時對話暫時不能用，請稍後再試。'], drop: [4005, '連線需要重新開始。', 1],
  abuse: [4006, '連線不正常，已結束。'], card: [4007, '確認畫面開太久，已結束。'],
  off: [4008, '即時對話目前沒有開放。'], login: [4008, '登入後才能使用即時對話。'], qq: [4008, '請先綁定 Discord 或 Google 帳號，才能使用即時對話。'],
  region: [4008, '你目前的地區不能使用即時對話。'], many: [4008, '今天開始太多次了，請明天再試。'], down: [4008, '暫時讀不到使用時間，請稍後再試。'],
};
const monthKey = () => 'live:m:' + days().month;
const dayRows = (kind, ids, cap) => ids.map(id => [`live:${kind}:${id}:${days().tw}`, cap]);
const moneyRows = (cfg, ids) => [[monthKey(), cfg.month]].concat(dayRows('c', ids, personCap(cfg.day)));   // 全站這個月、這個人今天，一起扣

/* ---------- Worker 側 ---------- */
/* 同一個人的所有帳號算同一份：每個帳號的鍵都一起扣，之後才綁在一起的也躲不掉 */
async function idsOf(env, user) {
  await noteIds(env, user);
  const r = (await env.DB.prepare(`WITH p(id) AS (${SAME_USER}) SELECT id FROM p ORDER BY id LIMIT 20`).bind(user, user).all()).results || [];
  return r.length ? r.map(x => x.id) : [user];
}
async function look(env, u, closed) {
  const cfg = await liveCfg(env);
  if (!cfg.on || !env.GEMINI_API_KEY || !env.AI_RELAY) return { why: 'off', cfg };
  if (u.kind === 'guest') return { why: 'login', cfg };
  if (u.qq && u.kind !== 'admin') return { why: 'qq', cfg };
  if (closed) return { why: 'region', cfg };
  const ids = await idsOf(env, u.id);
  const [left, opens, money, own] = await Promise.all([remain(env.DB, dayRows('u', ids, cfg.day)), remain(env.DB, dayRows('n', ids, OPENS)), remain(env.DB, [[monthKey(), cfg.month]]), remain(env.DB, dayRows('c', ids, personCap(cfg.day)))]);
  return { why: left < 1 || own < START ? 'day' : !opens ? 'many' : money < START ? 'month' : '', cfg, ids, left: own < START ? 0 : left };
}
export async function liveInfo(env, u, closed) {
  const r = await look(env, u, closed), on = r.why !== 'off';
  return { v: 1, on, ok: !r.why, why: r.why, message: r.why ? WHY[r.why][1] : '', left: r.left == null ? (on ? r.cfg.day : 0) : r.left, day: r.cfg.day, one: r.cfg.one };
}

function pair() {
  const [client, server] = Object.values(new WebSocketPair());
  server.binaryType = 'arraybuffer';   // 預設是 Blob（compatibility_date 2026-03-17 起），要在 accept 之前設
  server.accept();
  return [new Response(null, { status: 101, webSocket: client }), server];
}
const post = (ws, o) => { try { ws.send(JSON.stringify(o)); } catch (e) {} };
const shut = (ws, code, why) => { try { ws.close(code, why); } catch (e) {} };
const bye = (ws, why, left) => { post(ws, { t: 'bye', why, message: WHY[why][1], retry: !!WHY[why][2], left }); shut(ws, WHY[why][0], why); };

const room = (env, name) => env.AI_RELAY.get(env.AI_RELAY.idFromName('live1:' + name), { locationHint: 'wnam' });
export async function liveOpen(env, u, closed) {
  let r; try { r = await look(env, u, closed); } catch (e) { r = { why: 'down' }; }
  if (r.why) { const [res, ws] = pair(); bye(ws, r.why, r.left || 0); return res; }   // 瀏覽器看不到狀態碼，所以先接起來再說原因
  return room(env, r.ids[0]).fetch(new Request('https://live/open', { headers: { upgrade: 'websocket', 'x-live': JSON.stringify({ user: u.id, ids: r.ids }) } }));
}

/* 後台：目前的設定與本月用量 */
export async function liveAdmin(env) {
  const c = await liveCfg(env), r = await env.DB.prepare('SELECT name FROM sqlite_master WHERE name = ?').bind('voice_use').first(), k = monthKey();
  const used = r ? await env.DB.prepare('SELECT n FROM voice_use WHERE k = ?').bind(k).first() : null;
  return { ...c.raw, hard_off: hardOff(env), key: !!env.GEMINI_API_KEY, model: liveModel(env), used_usd: Math.round(((used && used.n) || 0) / 1e4) / 100, month: k.slice(-7) };
}
/* 後台「測試」：走跟正式一樣的地點與設定，送一句寫死的話 */
export async function liveDiag(env) {
  const model = liveModel(env), no = error => ({ ok: false, model, error });
  if (!env.GEMINI_API_KEY) return no('還沒設定 GEMINI_API_KEY');
  if (!env.AI_RELAY) return no('這個環境沒有轉接的設定');
  try { return await (await room(env, 'test').fetch(new Request('https://live/test', { method: 'POST' }))).json(); } catch (e) { return no('連不上，晚點再試'); }
}

/* ---------- 跟 Google 的連線 ---------- */
const CODE = { 'zh-TW': 'zh-Hant', 'zh-CN': 'zh-Hans', ja: 'ja', en: 'en-US' };
const WORDS = ['世界計畫', '初音未來', '榜線', '活動P', '周回', '烤森', '豆森', '倍率', '卡池', '復刻', '專精', '綜合力', 'World Link', 'Leo/need', 'MORE MORE JUMP!', 'Vivid BAD SQUAD', 'Wonderlands×Showtime', '25時、Nightcord見。'];
export function setupOf(env, o) {
  const pg = o.page && typeof o.page === 'object' ? HI_PAGES.find(x => x[0] === o.page.id) : null, code = CODE[o.lang];
  const now = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  return { setup: {
    model: 'models/' + liveModel(env),
    generationConfig: { responseModalities: ['AUDIO'], maxOutputTokens: MAX_OUT, speechConfig: { languageCode: code, voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } },
    systemInstruction: { parts: [{ text: liveText(o.char, o.lang) + `\n\n現在是台灣時間 ${now}。` + (pg ? `使用者正在看「${pg[2]}」（${o.page.srv === 'jp' ? '日服' : '台服'}）。` : '') }] },
    tools: [{ functionDeclarations: declare() }],
    realtimeInputConfig: { automaticActivityDetection: { startOfSpeechSensitivity: 'START_SENSITIVITY_LOW', prefixPaddingMs: 300, silenceDurationMs: 600 }, activityHandling: 'START_OF_ACTIVITY_INTERRUPTS' },
    contextWindowCompression: { triggerTokens: String(CTX_MAX), slidingWindow: { targetTokens: String(CTX_KEEP) } },
    inputAudioTranscription: { languageCodes: [code], customVocabulary: WORDS },
    outputAudioTranscription: {},
  } };
}
class UpErr extends Error { constructor(kind) { super(kind); this.kind = kind; } }
/* Google 的狀態碼與關閉理由 → 代號。理由原文只在這裡比對，不留下來 */
function kindOf(status, reason) {
  const s = String(reason || '');
  if (/api key|api_key|unauthenticated|permission|credential/i.test(s) || status === 401 || status === 403) return 'key';
  if (/quota|exhausted|billing|prepay|spend/i.test(s) || status === 429) return 'quota';
  if (/not found|not supported for|is not available/i.test(s) || status === 404) return 'model';
  if (/location|region/i.test(s)) return 'place';
  return status === 1007 || status === 400 ? 'setup' : 'net';
}
/* 金鑰放標頭，不進網址（官方的 google-genai 套件對這個端點也是這樣送）。
   quit：這條連線已經不要了；之後才連上的要立刻關掉。回傳開好的 WebSocket，或 null（quit 先到） */
async function connect(env, setup, on, quit) {
  const wait = Object.assign({}, WAIT, env._liveWait), late = Promise.resolve().then(async () => {
    const r = await (env._liveDial || fetch)(LIVE_URL, { headers: { Upgrade: 'websocket', 'x-goog-api-key': env.GEMINI_API_KEY } });
    if (!r.webSocket) throw new UpErr(kindOf(r.status, ''));
    return r.webSocket;
  });
  const drop = () => late.then(w => { w.accept(); shut(w, 1000, ''); }).catch(() => {});
  let ws; try { ws = await within(Promise.race([late, quit]), wait.dial, () => new UpErr('net')); } catch (e) { drop(); throw e instanceof UpErr ? e : new UpErr('net'); }
  if (!ws) { drop(); return null; }
  let go, stop; const ready = new Promise((a, b) => { go = a; stop = b; });
  ws.binaryType = 'arraybuffer';
  ws.addEventListener('message', e => {
    let m; try { m = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data)); } catch (x) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.setupComplete) go(ws);
    on.message(m);
  });
  const end = e => { const k = kindOf(e && e.code, e && e.reason); stop(new UpErr(k)); on.close(k); };
  ws.addEventListener('close', end); ws.addEventListener('error', () => end());
  ws.accept();
  try { ws.send(JSON.stringify(setup)); return await within(Promise.race([ready, quit]), wait.setup, () => new UpErr('net')) || (shut(ws, 1000, ''), null); }
  catch (e) { shut(ws, 1000, ''); throw e instanceof UpErr ? e : new UpErr('net'); }
}
const bytesOf = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const audioOf = m => { const p = m.serverContent && m.serverContent.modelTurn && m.serverContent.modelTurn.parts; return (Array.isArray(p) ? p : []).map(x => x && x.inlineData).filter(d => d && typeof d.data === 'string' && /^audio\//.test(d.mimeType || 'audio/')).map(d => bytesOf(d.data)); };
const fixedOf = setup => toks(JSON.stringify(setup.setup.systemInstruction) + JSON.stringify(setup.setup.tools));
/* 把一段一段預扣的退回 back 那麼多：從最後扣的開始，退回當初扣的那個鍵 */
async function giveBack(db, segs, back) {
  for (let i = segs.length - 1; i >= 0 && back > 0; i--) { const n = Math.min(back, segs[i][1]); await refund(db, segs[i][0], n); back -= n; }
}
/* 錢的結算：退回沒用到的；真的超過預留就補記，不看上限（錢已經花了） */
async function payUp(db, segs, meter, rows) {
  const cost = meter.total(), back = meter.hold - cost;
  if (back > 0) await giveBack(db, segs, back);
  else if (back < 0) await claim(db, rows.map(r => [r[0], Number.MAX_SAFE_INTEGER]), -back).catch(() => {});
  return cost;
}

/* ---------- 實例側 ---------- */
export async function liveRelay(host, req) {
  if (new URL(req.url).pathname === '/test') return new Response(JSON.stringify(await test(host.env)));
  let who; try { who = JSON.parse(req.headers.get('x-live')); } catch (e) {}
  if (!who || !who.user || !Array.isArray(who.ids) || !who.ids.length) return new Response('bad request', { status: 400 });
  const [res, ws] = pair(), old = host._live;
  if (old) old.end('other');            // 先同步關掉舊的（正在開的也算），新的才開始；新的會等舊的退完額度
  host._live = new Room(host, who, ws, old ? old.done : null);
  return res;
}

class Room {
  constructor(host, who, ws, prev) {
    Object.assign(this, { host, env: host.env, db: host.env.DB, who, ws, prev, wait: Object.assign({}, WAIT, host.env._liveWait) });
    const now = Date.now();
    Object.assign(this, { born: now, t0: 0, lastIn: now, lastAct: now, playEnd: 0, cardAt: 0, paused: 0, over: false, settled: false, up: null, lang: 'zh-TW',
      tseg: [], tsum: 0, rest: 0, full: '', mseg: [], meter: new Meter(this.env, 0), msgs: 0, bads: 0, says: 0, fast: 0, asked: false,
      me: '', ai: '', answered: false, outTurn: 0, calls: new Map(), seq: 0, nCall: 0, nAct: 0, lastLeft: 0, warned: 0, gated: now, seen: now });
    this.quit = new Promise(r => { this.leave = r; });
    this.done = new Promise(r => { this.finish = r; });
    const safe = f => e => { if (this.over) return; try { f(e); } catch (x) { console.error('live', x && x.name); this.end('google'); } };
    ws.addEventListener('message', safe(e => this.fromBrowser(e.data)));
    ws.addEventListener('close', () => this.end('gone')); ws.addEventListener('error', () => this.end('gone'));
    this.beat = setInterval(safe(() => this.check()), 1000);
  }

  /* ----- 開始 ----- */
  async begin(m) {
    const lang = pageLang(String(m.lang || '')), char = isChar(m.char) ? m.char : DEFAULT_CHAR; this.lang = lang;
    if (this.prev) await this.soon(this.prev);
    let no = await this.db4(this.gate()); if (this.over) return; if (no) return this.end(no);
    const r = await Promise.allSettled([this.db4(claim(this.db, dayRows('n', this.who.ids, OPENS), 1)), this.db4(this.addTime(SLICE)), this.db4(this.addMoney(START))]);
    if (this.over) return;
    if (r.some(x => x.status === 'rejected')) return this.end('down');
    no = !r[0].value.ok ? 'many' : !r[1].value ? 'day' : r[2].value; if (no) return this.end(no);
    const setup = setupOf(this.env, { lang, char, page: m.page }), hold = this.meter.hold;
    this.key = this.env.GEMINI_API_KEY; this.meter = new Meter(this.env, fixedOf(setup)); this.meter.hold = hold;
    const on = { message: x => { if (!this.over && this.t0) try { this.fromGoogle(x); } catch (e) { console.error('live', e && e.name); this.end('google'); } }, close: () => this.end('google') };
    let up; try { up = await connect(this.env, setup, on, this.quit); } catch (e) { if (!this.over) this.end('google'); return; }
    if (!up) return;
    if (this.over) return shut(up, 1000, '');
    this.up = up; this.t0 = this.lastIn = this.lastAct = this.lastLeft = Date.now();
    post(this.ws, { t: 'ready', left: this.left(this.t0), max: this.cfg.one });
  }
  db4(p) { return within(p, this.wait.db, () => new Error('slow')); }
  soon(p) { return this.db4(Promise.resolve(p)).catch(() => {}); }
  /* 開始與每次續扣時都重看：後台關掉、改了上限、換了金鑰、帳號被停權，已經開著的也要跟著變 */
  async gate() {
    this.gated = Date.now();
    await injectSecrets(this.env);
    const [cfg, u] = await Promise.all([liveCfg(this.env), this.db.prepare('SELECT status FROM users WHERE id = ?').bind(this.who.user).first()]);
    if (!cfg.on || !this.env.GEMINI_API_KEY || !u || u.status === 'rejected') return 'off';
    this.cfg = cfg; this.seen = Date.now();
    return this.key && this.key !== this.env.GEMINI_API_KEY ? 'drop' : '';
  }

  /* ----- 預扣 ----- */
  async addTime(n) {
    const rows = dayRows('u', this.who.ids, this.cfg.day);
    let ok = (await claim(this.db, rows, n)).ok;
    if (!ok) { const r = await remain(this.db, rows); if (r > 0 && r < n) { n = r; ok = (await claim(this.db, rows, n)).ok; } }   // 只剩零頭就扣零頭
    if (ok && this.settled) { await refund(this.db, rows, n); return false; }   // 資料庫太慢，已經結束了才扣到
    if (ok) { this.tseg.push([rows, n]); this.tsum += n; }
    this.rest = await remain(this.db, rows);
    return ok;
  }
  /* 回空字串，或不夠的是哪一個：month 全站這個月、day 這個人今天 */
  async addMoney(n) {
    const rows = moneyRows(this.cfg, this.who.ids), r = await claim(this.db, rows, n);
    if (!r.ok) return r.k === rows[0][0] ? 'month' : 'day';
    if (this.settled) { await refund(this.db, rows, n); return 'month'; }
    this.mseg.push([rows, n]); this.meter.hold += n;
    return '';
  }
  moreTime(n) {
    const day = days().tw; if (this.tOp || this.full === day) return;
    this.tOp = this.db4((async () => {
      const no = await this.gate(); if (this.over) return; if (no) return this.end(no);
      if (!(await this.addTime(n)) || this.rest < 1) { this.full = day; this.fullWhy = 'day'; }
    })()).catch(() => { this.full = day; this.fullWhy = 'down'; }).then(() => { this.tOp = null; });
  }
  moreMoney() {
    if (this.mOp) return;
    this.mOp = this.db4(this.addMoney(Math.max(STEP, Math.ceil(2 * WORST - this.meter.free())))).then(no => { if (no && !this.over) this.end(no); }, () => this.end('down')).then(() => { this.mOp = null; });
  }

  /* 確認卡開著、今天的時間已經扣滿時不會續扣，所以照時鐘也要重看。看不到太久就關 */
  regate() {
    if (this.gOp) return; this.gated = Date.now();
    this.gOp = this.db4(this.gate()).then(no => { if (no && !this.over) this.end(no); }, () => { if (!this.over && Date.now() - this.seen > BLIND) this.end('down'); }).then(() => { this.gOp = null; });
  }

  /* ----- 每一則訊息、每一秒都看一次。計時器沒跑也擋得住 ----- */
  /* 連線開著的秒數，不含確認卡開著的時候 */
  open(now) { return this.t0 ? (now - this.t0 - this.paused - (this.cardAt ? now - this.cardAt : 0)) / 1000 : 0; }
  /* 用掉的秒數：送出去的聲音不會算得比它少。回答要播出來才算進來；還沒播的由 owe() 擋住下一句 */
  used(now) { return Math.max(this.open(now), this.meter.inS, this.meter.outS - Math.max(0, this.playEnd - now) / 1000); }
  /* 收到的回答比已經扣的時間還長：先不收下一句，補扣到了再收 */
  owe() { return this.meter.outS >= this.tsum; }
  left(now = Date.now()) {
    const last = this.owe() && this.full === days().tw ? (this.playEnd - now) / 1000 : Infinity;   // 正在播最後一句
    return this.t0 ? Math.max(0, Math.floor(Math.min(last, this.tsum - this.used(now) + this.rest, this.cfg.one - (now - this.t0) / 1000))) : 0;
  }
  check() {
    const now = Date.now();
    if (this.over) return;
    if (!this.t0) { if (!this.opening && now - this.born >= this.wait.start) this.end('abuse'); else if (now - this.born > 60e3) this.end('google'); return; }
    const open = Math.max(this.open(now), this.meter.inS), most = Math.max(open, this.meter.outS), today = days().tw;
    if ((now - this.t0) / 1000 >= this.cfg.one) return this.end('one');
    if (open >= this.tsum) return this.end(this.full === today ? this.fullWhy : 'down');
    if (this.owe() && this.full === today && ((now >= this.playEnd && !this.calls.size) || this.meter.outS - this.tsum > TURN_SEC)) return this.end(this.fullWhy);   // 沒有時間付下一句了：讓最後這句播完就結束
    if (this.cardAt && this.paused + now - this.cardAt > CARD) return this.end('card');
    if (now - this.lastIn > GONE) return this.end('gone');
    if (!this.calls.size && now - Math.max(this.lastAct, this.playEnd) > IDLE) return this.end(this.asked ? 'google' : 'idle');
    if (this.tsum - most <= EARLY) this.moreTime(Math.max(SLICE, Math.ceil(most - this.tsum) + EARLY));
    if (now - this.gated >= GATE) this.regate();
    if (this.meter.free() < 2 * WORST) this.moreMoney();
    for (const [k, c] of this.calls) if (c.till && now > c.till) { this.answer(k, false, '等太久沒有結果，沒有做'); post(this.ws, { t: 'uncall', ids: [k] }); }
    const left = this.left(now), mark = left <= 15 ? 2 : left <= 60 ? 1 : 0;
    if (mark > this.warned || now - this.lastLeft >= 10e3) {   // 確認卡開著也送：瀏覽器靠這個知道線還在
      this.warned = Math.max(this.warned, mark); this.lastLeft = now; post(this.ws, { t: 'left', s: left }); }
  }

  /* ----- 瀏覽器 → 這裡 ----- */
  bad() { if (++this.bads >= BADS) this.end('abuse'); }
  fromBrowser(d) {
    const now = Date.now();
    if (++this.msgs > 300 + (now - this.born) / 1000 * 60) return this.end('abuse');
    if (typeof d !== 'string') { if (this.t0) this.lastIn = now; return this.voice(d, now); }
    let m = null; try { m = d.length <= MAX_TXT ? JSON.parse(d) : null; } catch (e) {}
    if (!m || typeof m !== 'object' || Array.isArray(m)) return this.bad();
    if (m.t === 'bye') return this.end('stop');
    if (m.t === 'start' && !this.opening) { if (m.v !== 1) return this.bad(); this.opening = this.begin(m).catch(e => { if (!this.over) this.end('down'); }); return; }
    if (!['hi', 'say', 'card', 'result'].includes(m.t)) return this.bad();
    if (!this.t0) return;
    this.lastIn = now; this.check(); if (this.over) return;
    if (m.t === 'card') return this.card(m.on === true, now);
    if (m.t === 'result') { const c = typeof m.id === 'string' && this.calls.get(m.id); if (c && c.till) this.answer(m.id, m.ok === true, m.out); return; }   // 找不到＝已經取消或逾時，不算錯
    if (m.t !== 'say' || this.cardAt) return;
    const text = typeof m.text === 'string' ? m.text.trim() : '';
    if (!text || text.length > 500 || ++this.says > SAYS) return this.bad();
    if (this.asked || this.owe() || this.meter.free() < WORST) return;   // 上一句還沒開始回答就不收下一句，不然可以一次排很多句
    this.lastAct = now; this.asked = true; this.meter.ask(text);
    post(this.up, { realtimeInput: { text } });
  }
  voice(buf, now) {
    if (!this.t0 || this.cardAt) return;
    const n = buf && buf.byteLength, s = n / 32000;
    if (!n || n > MAX_BIN || n % 2) return this.bad();
    this.check(); if (this.over) return;
    if (this.meter.inS + s > this.open(now) + 2) { this.fast += s; if (this.fast > 3) this.end('abuse'); return; }   // 比真實時間快。確認卡開著的時間不算，不然收卡後可以一次補灌
    if (this.owe() || this.meter.free() < WORST) return;   // 錢還沒補扣到，先不送
    this.meter.heard(s);
    post(this.up, { realtimeInput: { audio: { data: b64(new Uint8Array(buf)), mimeType: 'audio/pcm;rate=16000' } } });
  }
  /* 確認卡開著：不送聲音、不扣時間。只有真的在等 page_act 才算，不然可以拿來讓時間停住 */
  card(on, now = Date.now()) {
    if (on) { if (!this.cardAt && [...this.calls.values()].some(c => c.name === 'page_act')) this.cardAt = now; }
    else if (this.cardAt) { this.paused += now - this.cardAt; this.cardAt = 0; this.lastAct = now; }
  }

  /* ----- Google → 瀏覽器 ----- */
  fromGoogle(m) {
    const now = Date.now(), sc = m.serverContent, tr = s => (this.lang === 'zh-TW' ? toTrad(s) : s), text = o => (o && typeof o.text === 'string' ? o.text : '');
    if (sc) {
      const a = text(sc.inputTranscription), b = text(sc.interimInputTranscription), c = text(sc.outputTranscription);
      if (a || b) {
        if (this.answered) { this.me = ''; this.answered = false; }
        this.me = (this.me + a).slice(-4000); this.lastAct = now; this.asked = false; if (a) this.meter.text(a);
        post(this.ws, { t: 'me', s: tr(this.me + b) });
      }
      for (const u of audioOf(m)) {
        const s = u.length / 48000; this.meter.said(s); this.outTurn += s; this.answered = true; this.asked = false; this.lastAct = now;
        this.playEnd = Math.max(this.playEnd, now) + s * 1000;
        if (this.outTurn > TURN_SEC) return this.end('google');   // maxOutputTokens 沒有作用時的保險
        try { this.ws.send(u.buffer); } catch (e) {}
      }
      if (c) { this.ai = (this.ai + c).slice(-4000); this.answered = true; this.lastAct = now; this.meter.text(c); post(this.ws, { t: 'ai', s: tr(this.ai) }); }
      if (sc.interrupted) { this.playEnd = now; this.ai = ''; post(this.ws, { t: 'cut' }); }
      if (sc.turnComplete) { this.ai = ''; this.outTurn = 0; this.nCall = this.nAct = 0; this.asked = false; this.lastAct = now; this.meter.end(); post(this.ws, { t: 'end' }); }
    }
    if (m.usageMetadata && typeof m.usageMetadata === 'object') this.meter.usage(m.usageMetadata);
    if (m.toolCallCancellation) {
      const ids = [].concat(m.toolCallCancellation.ids || []), ks = [...this.calls].filter(([, c]) => ids.includes(c.id)).map(x => x[0]);
      ks.forEach(k => this.forget(k)); if (ks.length) post(this.ws, { t: 'uncall', ids: ks });
    }
    if (m.toolCall) for (const f of [].concat(m.toolCall.functionCalls || [])) { if (this.over) return; this.tool(f || {}, now); }
    if (m.goAway) return this.end('drop');
    this.check();
  }
  tool(f, now) {
    const name = String(f.name || '').slice(0, 64), input = f.args && typeof f.args === 'object' ? f.args : {}, k = 'c' + (++this.seq), c = { id: f.id, name, till: 0 };
    this.lastAct = now; this.asked = false; this.calls.set(k, c); this.meter.turn();
    if (++this.nCall > CALLS * 3) return this.end('google');   // 一直叫、不理會回覆
    if (this.nCall > CALLS || (name === 'page_act' && ++this.nAct > ACTS)) return this.answer(k, false, '這一輪用太多次工具了，先用手上的資料回答');
    const r = checkCall(name, input); if (r.error) return this.answer(k, false, r.error);
    if (r.where === 'worker') { within(runSite(this.env, name, input), this.wait.site, () => new Error('slow')).catch(() => ({ ok: false, out: '站上資料暫時讀不到' })).then(x => this.answer(k, x.ok, x.out)); return; }
    c.till = now + (name === 'page_act' ? this.wait.act : this.wait.browser);
    post(this.ws, { t: 'call', id: k, name, input });
  }
  forget(k) { const c = this.calls.get(k); this.calls.delete(k); if (c && c.name === 'page_act') this.card(false); return c; }
  answer(k, ok, out) {
    if (this.over || !this.calls.has(k)) return;
    const c = this.forget(k); this.lastAct = Date.now(); this.asked = true;
    const response = wrap(ok, out); this.meter.ask(JSON.stringify(response));
    post(this.up, { toolResponse: { functionResponses: [{ id: c.id, name: c.name, response }] } });
  }

  /* ----- 結束。先關 Google（不關會繼續計費），再告訴瀏覽器，最後結算 ----- */
  end(why) {
    if (this.over) return;
    this.over = true; clearInterval(this.beat);
    const now = Date.now(), left = this.left(now); this.spentSec = this.t0 ? Math.max(MIN_SEC, Math.ceil(Math.max(this.open(now), this.meter.inS, this.meter.outS))) : 0;
    if (this.up) shut(this.up, 1000, '');
    this.leave(null); this.calls.clear(); bye(this.ws, why, left);
    if (this.host._live === this) this.host._live = null;
    const p = this.settle(why).catch(e => console.error('live', e && e.name)).then(this.finish);
    try { this.host.ctx.waitUntil(p); } catch (e) {}
  }
  async settle(why) {
    await this.soon(this.opening); await Promise.all([this.soon(this.tOp), this.soon(this.mOp)]);
    const more = Math.ceil(Math.max(this.meter.inS, this.meter.outS)) - this.tsum;
    if (this.t0 && more > 0) await this.soon(this.addTime(more));   // 最後一句比已經扣的長：補扣，今天不夠就扣到滿
    this.settled = true;
    await giveBack(this.db, this.tseg, this.tsum - this.spentSec);
    const cost = await payUp(this.db, this.mseg, this.meter, this.cfg ? moneyRows(this.cfg, this.who.ids) : [[monthKey(), 0]]), r = x => Math.round(x);
    if (this.opening) console.log('live', JSON.stringify({ why, sec: this.spentSec, uusd: cost, usage: this.meter.msgs, in: r(this.meter.inS), out: r(this.meter.outS), over: cost > this.meter.hold }));
  }
}

/* ---------- 測試連線 ---------- */
const SAID = { key: '金鑰不對，或這把金鑰不能用即時對話', quota: 'Google 說用量到上限了，或專案沒有綁付款', model: '這把金鑰不能用這個型號', setup: 'Google 不收目前的設定', place: 'Google 說轉接的地點不能用', net: '連不上 Google，或等太久沒有回應' };
async function test(env) {
  const model = liveModel(env), no = error => ({ ok: false, model, error }), wait = Object.assign({}, WAIT, env._liveWait), segs = []; let ws = null, meter = null, out;
  try {
    await injectSecrets(env); if (!env.GEMINI_API_KEY) return no('還沒設定 GEMINI_API_KEY');
    const cfg = await liveCfg(env), rows = [[monthKey(), cfg.month]];
    if (!(await claim(env.DB, [['live:t:' + Math.floor(Date.now() / 60e3), 1]], 1)).ok) return no('一分鐘只能測一次，等一下再按');
    if (!(await claim(env.DB, rows, START)).ok) return no('本月的上限用完了，不能測試');
    const setup = setupOf(env, { lang: 'zh-TW', char: DEFAULT_CHAR }); segs.push([rows, START]); meter = new Meter(env, fixedOf(setup)); meter.hold = START;
    let first, last, fail; const heard = new Promise((a, b) => { first = a; fail = b; }), done = new Promise(r => { last = r; }), t = Date.now(); heard.catch(() => {});
    ws = await connect(env, setup, {
      message: m => {
        for (const u of audioOf(m)) { meter.said(u.length / 48000); first(Date.now() - t); }
        const sc = m.serverContent || {}; if (sc.outputTranscription && typeof sc.outputTranscription.text === 'string') meter.text(sc.outputTranscription.text);
        if (sc.turnComplete) meter.end();
        if (m.usageMetadata) meter.usage(m.usageMetadata);
        if (sc.turnComplete) setTimeout(last, Math.min(500, wait.test));   // 用量可能晚一點才到
      }, close: k => { fail(new UpErr(k)); last(); } }, new Promise(() => {}));
    meter.ask('請只說：好'); ws.send(JSON.stringify({ realtimeInput: { text: '請只說：好' } }));
    const ms = await within(heard, wait.test, () => new UpErr('net'));
    await within(done, wait.test, () => new Error('slow')).catch(() => {});
    out = { ok: true, model, ms };
  } catch (e) { out = no(e instanceof UpErr ? SAID[e.kind] || SAID.net : '測試時發生問題，晚點再試'); }
  finally {
    if (ws) shut(ws, 1000, '');
    if (meter) { const uusd = await payUp(env.DB, segs, meter, [[monthKey(), 0]]).catch(() => -1); console.log('live test', JSON.stringify({ ok: !!(out && out.ok), uusd, usage: meter.msgs })); }
  }
  return out;
}
