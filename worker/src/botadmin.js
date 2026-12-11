/* 機器人管理：瀏覽器 → 站上 Worker 的 /api/botadmin/*（設計 1.3～1.5、2.1、2.2、4、5）。

   這支只做「第一層」：確認登入、擋跨站、限流、寫稽核，然後把請求轉給兩個機器人：
   - sekai（本站的 Discord 機器人 Worker）：POST /admin/<op>，body 帶 actor 並用 BOT_ADMIN_SECRET 簽章；
     真正的權限（是不是那個伺服器的管理員）每次都由機器人用 Bot token 即時重查，這裡判斷錯了也不會變成越權寫入。
   - caigen（菜根機器人）：經 car.js 的 carCall()；擁有者路由打 /owner/*（own:true），一般管理員路由不帶 own。

   閘門順序固定（設計 1.5）：OPTIONS → 跨站 → 非 GET 要本站 Origin 與 JSON → 登入 → 限流 → 路由。
   GET 一律沒有副作用（只讀機器人、只讀 D1）；所有寫入都「先寫稽核再做」：稽核寫不進去就 500 audit_failed、什麼都不送。
   錯誤回應只放我們自己的代碼與固定中文，不回顯例外訊息（e.message 可能含內部細節）。

   actor（誰在操作）只從伺服器端查到的 users 列組出來，瀏覽器送什麼都影響不到它 —— 機器人靠它判斷權限。 */

import { corsHeaders, preflight, originIsSite } from './cors.js';
import { currentUser } from './auth.js';
import { clientIp } from './accounts.js';
import { qqOfUser } from './db.js';
import { cleanSecret } from './bridge.js';
import { crossSite, carCall, carOwnerOn } from './car.js';
import {
  isBotOwner, validGid, confirmOk, rateTake, signAdmin, adminSecretOk,
  ensureBotAudit, auditStart, auditFinish, auditList,
} from './botadm-core.js';
import { readSnap } from './botadm-snap.js';

const BOT_TIMEOUT = 15000;              // 站台 → 機器人單次上限；機器人端每個 Discord 呼叫 8 秒、不重試，不會比這個久
const PRE_READ_TIMEOUT = 5000;          // 改狀態前先讀「改之前」：只為了稽核，讀不到就算了，不能拖慢主要動作
const SNAP_MAX_AGE = 30 * 86400;        // 快照（我管理的伺服器）超過 30 天就請他重新讀取
const MAX_BODY = 32 * 1024;             // 瀏覽器送來的 body 上限（最大的是 autoreact 30 筆）
const ACTIONS = ['leave', 'clear', 'restore', 'block', 'unblock'];
const OWNER_ACTIONS = ['block', 'unblock'];
const P_STATUS = ['online', 'idle', 'dnd'];
const P_TYPES = ['', 'playing', 'listening', 'watching', 'competing', 'custom'];
const CTRL = /[\u0000-\u001f\u007f-\u009f]/g;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JSON_CT = /^application\/json\s*(;|$)/i;
const RESP_JSON = /^application\/([\w.+-]+\+)?json\s*(;|$)/i;

/* SEKAI 機器人可能回的錯誤代碼（設計 2.1 的白名單）與它們的狀態碼。
   白名單以外的代碼一律變成 502 bot_bad_response —— 不讓機器人回的任意字串直接變成前端的分支條件。 */
const SEKAI_CODES = {
  admin_not_configured: 503, bot_not_configured: 409, already: 409, has_data: 409, too_large: 413,
  not_owner: 403, not_guild_admin: 403, need_discord: 403, need_full_admin: 403, policy_off: 403,
  bad_request: 400, bad_gid: 400, bad_key: 400, bad_value: 400, bad_confirm: 400,
  guild_unknown: 404, no_backup: 404, presence_rate: 429, discord_error: 502, internal: 500,
};
/* 固定的中文說明。機器人自己的 message 只在白名單代碼時才轉（那是機器人寫給人看的固定句子） */
const MSG = {
  need_login: '請先登入',
  bad_origin: '請從本站頁面操作',
  bad_request: '請求格式不正確',
  bad_bot: '沒有這個機器人',
  bad_gid: '伺服器 ID 不正確',
  bad_confirm: '確認文字不符',
  need_discord: '這個機器人在 Discord 上，請先綁定 Discord 帳號',
  need_identity: '請先綁定 Discord 或 QQ',
  not_owner: '此功能僅限站台管理員',
  not_guild_admin: '你不是這個伺服器的管理員，或機器人已不在這個伺服器',
  guild_unknown: '找不到這個伺服器',
  too_many: '操作太頻繁，請稍後再試',
  audit_failed: '無法寫入操作紀錄，這次操作沒有送出',
  bot_not_configured: '這個機器人的網頁管理尚未啟用',
  bot_timeout: '機器人沒有在時間內回應，結果不確定，請重新整理確認',
  bot_unreachable: '機器人目前連不上',
  bot_bad_response: '機器人回應格式不正確',
  bot_auth_failed: '網站與機器人之間的簽章驗證失敗',
  bot_not_updated: '機器人尚未更新，這部分功能暫時無法使用',
  has_data: '這個伺服器已經有新資料',
  already: '已經處理過了',
  method_not_allowed: '不支援這個方法',
  not_found: '沒有這個路徑',
  internal: '伺服器發生錯誤',
};

function json(req, env, obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
      'x-content-type-options': 'nosniff', ...corsHeaders(req, env),
    },
  });
}
const errObj = (code, extra) => ({ error: code, message: MSG[code] || '發生錯誤', ...(extra || {}) });
const fail = (req, env, status, code, extra) => json(req, env, errObj(code, extra), status);

/* ---------- 誰在操作 ----------
   鍵的順序固定 uid、name、dc、own（跟設計 2.1 的測試向量一致，機器人端對照除錯比較容易）。
   own 只由 isBotOwner() 決定（botadm-core 裡唯一的一份），不看請求裡任何欄位。 */
const actorOf = (env, user) => ({
  uid: String(user.id), name: String(user.name || ''), dc: user.discord_id ? String(user.discord_id) : null,
  own: isBotOwner(env, user) ? 1 : 0,
});
const roleOf = (env, user) => (isBotOwner(env, user) ? 'owner' : 'admin');

/* ---------- SEKAI 機器人：設定是否齊全 ----------
   有 SEKAI_BOT service binding 就走它（同一個 Cloudflare 帳號，不經公網）；否則用 BOT_API_BASE。
   密鑰太短等於沒設（機器人那邊也會把短密鑰當成「功能關閉」）。 */
function sekaiConf(env) {
  const secret = cleanSecret(env.BOT_ADMIN_SECRET);
  if (!adminSecretOk(secret)) return null;
  const bind = env.SEKAI_BOT && typeof env.SEKAI_BOT.fetch === 'function' ? env.SEKAI_BOT : null;
  const base = String(env.BOT_API_BASE || '').trim().replace(/\/+$/, '');
  if (!bind && !/^https?:\/\/[^/]+/.test(base)) return null;
  return { secret, bind, base };
}
const caigenConfigured = env => !!cleanSecret(env.CAIBOT_BRIDGE_SECRET) && !!String(env.CAIBOT_API_BASE || '').trim();

const isTimeout = e => !!e && (e.name === 'TimeoutError' || e.name === 'AbortError');

/* 呼叫 SEKAI 機器人的 /admin/<op>。回 { ok, status, json, end }：
   - ok：機器人回 2xx 的 JSON 物件；json 就是它的回應；
   - 否則 json 是我們要回給瀏覽器的錯誤物件、status 是狀態碼；
   - end：給稽核用的結果 ok／fail（確定沒做）／unknown（可能做了也可能沒做：逾時、5xx、看不懂的回應）。
   args 由各路由自己挑欄位組成（絕不把瀏覽器的 body 整包轉過去）；就算裡面有 actor 也會被忽略。
   簽章在 why:'stale'（機器人剛重開，ts 早於它開機的時間）時重簽重送一次；其他簽章錯誤不重試。 */
async function sekaiCall(env, user, op, args, { timeout = BOT_TIMEOUT } = {}) {
  const cfg = sekaiConf(env);
  if (!cfg) return { ok: false, status: 503, json: errObj('bot_not_configured'), end: 'fail' };
  const o = { actor: actorOf(env, user) };
  for (const [k, v] of Object.entries(args || {})) if (k !== 'actor' && v !== undefined) o[k] = v;
  const body = JSON.stringify(o);
  for (let attempt = 0; attempt < 2; attempt++) {
    const sig = await signAdmin(cfg.secret, op, body);   // 每次都重簽：新的 ts 與 nonce（重送同一個 nonce 會被當成重放）
    const init = {
      method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(timeout),
      headers: { 'Authorization': sig.authorization, 'Content-Type': 'application/json', 'Accept': 'application/json' },
    };
    let r, txt;
    try {
      r = cfg.bind ? await cfg.bind.fetch('https://bot' + sig.path, init) : await fetch(cfg.base + sig.path, init);
      txt = await r.text();
    } catch (e) {
      console.error('sekai admin call', op, e && e.name);
      return isTimeout(e)
        ? { ok: false, status: 504, json: errObj('bot_timeout'), end: 'unknown' }
        : { ok: false, status: 502, json: errObj('bot_unreachable'), end: 'fail' };
    }
    /* 不是 JSON：舊版機器人對不認得的路徑回純文字 200／404 —— 當成「機器人尚未更新」。內容一律不回顯。 */
    let j = null;
    if (RESP_JSON.test(r.headers.get('content-type') || '')) { try { j = JSON.parse(txt); } catch (e) { j = null; } }
    if (r.status >= 300 && r.status < 400) return { ok: false, status: 502, json: errObj('bot_bad_response'), end: 'unknown' };
    if (!j || typeof j !== 'object' || Array.isArray(j)) {
      return r.ok || r.status === 404
        ? { ok: false, status: 404, json: errObj('bot_not_updated'), end: 'fail' }
        : { ok: false, status: 502, json: errObj('bot_bad_response'), end: 'unknown' };
    }
    if (r.ok && !j.error) return { ok: true, status: 200, json: j, end: 'ok' };
    const code = typeof j.error === 'string' ? j.error : '';
    if (code === 'bad_signature') {
      if (j.why === 'stale' && attempt === 0) continue;
      /* 不能把 401 轉給瀏覽器：前端會以為是「沒登入」。這是站台與機器人之間的設定問題。 */
      return { ok: false, status: 502, json: errObj('bot_auth_failed'), end: 'fail' };
    }
    if (code === 'unknown_op') return { ok: false, status: 404, json: errObj('bot_not_updated'), end: 'fail' };
    if (!Object.prototype.hasOwnProperty.call(SEKAI_CODES, code)) {
      return { ok: false, status: 502, json: errObj('bot_bad_response'), end: r.status >= 500 || r.ok ? 'unknown' : 'fail' };
    }
    const st = SEKAI_CODES[code];
    const out = { error: code, message: typeof j.message === 'string' && j.message ? j.message.slice(0, 300) : (MSG[code] || '發生錯誤') };
    if (code === 'bad_value' && typeof j.key === 'string') out.key = j.key.slice(0, 64);
    if (code === 'discord_error' && Number.isFinite(Number(j.upstream))) out.upstream = Number(j.upstream);
    return { ok: false, status: st, json: out, end: st >= 500 ? 'unknown' : 'fail' };
  }
  return { ok: false, status: 502, json: errObj('bot_auth_failed'), end: 'fail' };   // 走不到；保險
}

/* ---------- 菜根：carCall 的結果 → 同一套 { ok, status, json, end } ----------
   carCall 自己產生的錯誤（from:'worker'）換成本模組的代碼；機器人回的錯誤是中文自由文字（{error:'…'}），
   狀態碼與句子照轉（見下方），另附歸類後的 code（那是機器人寫給人看的句子，前端會再跳脫、去表情符號）。 */
function carOut(r, ctx = {}) {
  const j = r && r.json;
  if (r && r.from === 'bot' && r.status >= 200 && r.status < 300) {
    if (j && typeof j === 'object' && !Array.isArray(j)) return { ok: true, status: 200, json: j, end: 'ok' };
    return { ok: false, status: 502, json: errObj('bot_bad_response'), end: 'unknown' };
  }
  if (!r || r.from !== 'bot') {
    const e = j && j.error;
    const W = (status, code, end, extra) => ({ ok: false, status, json: errObj(code, extra), end });
    switch (e) {
      case 'car_not_configured': case 'bot_not_configured': return W(503, 'bot_not_configured', 'fail');
      case 'not_owner': return W(403, 'not_owner', 'fail');
      case 'need_identity': return W(403, 'need_identity', 'fail');
      case 'need_login': return W(401, 'need_login', 'fail');
      case 'bot_timeout': return W(504, 'bot_timeout', 'unknown');
      case 'bot_unreachable': return W(502, 'bot_unreachable', 'fail');
      case 'bot_gateway_error': return W(502, 'bot_unreachable', 'unknown');   // 通道回錯誤頁：機器人可能收到也可能沒收到
      case 'bot_not_updated': return W(404, 'bot_not_updated', 'fail');
      case 'bad_as': case 'bad_path': case 'too_large': case 'method_not_allowed': return W(400, 'bad_request', 'fail');
      default: return W(502, 'bot_bad_response', 'unknown');
    }
  }
  /* 菜根自己回的錯誤：狀態碼與 error 句子原樣轉給瀏覽器（合約 4.7；菜根的 error 是給操作者看的繁中句子，
     不是代碼，所以不套 sekai 的白名單）。另外附 code（我們歸類出的代碼）與 message（同一句），
     already／has_data／unsupported／need 這幾個旗標也照轉，前端可以靠它們分支。
     唯一例外是 401：那是站台與菜根之間的簽章問題，轉 401 會讓前端以為「沒登入」，改成 502 bot_auth_failed。 */
  const st = r.status;
  if (st === 401) return { ok: false, status: 502, json: errObj('bot_auth_failed'), end: 'fail' };
  const text = j && typeof j.error === 'string' && j.error ? j.error.slice(0, 200) : '';
  let code;
  if (st === 400) code = j && j.unsupported ? 'unsupported' : /確認/.test(text) ? 'bad_confirm' : 'bad_request';
  else if (st === 403) code = j && j.need === 'owner' ? 'not_owner' : 'not_guild_admin';
  else if (st === 404) code = ctx.action === 'restore' && !/找不到/.test(text) ? 'no_backup' : 'guild_unknown';
  else if (st === 409) code = j && j.has_data ? 'has_data' : 'already';
  else if (st === 429) code = 'too_many';
  else code = 'bot_error';
  const out = { error: text || code, message: text || MSG[code] || '發生錯誤', code };
  for (const f of ['already', 'has_data', 'unsupported']) if (j && j[f] === true) out[f] = true;
  if (j && (j.need === 'owner' || j.need === 'admin')) out.need = j.need;
  const status = st >= 400 && st <= 599 ? st : 502;
  return { ok: false, status, json: out, end: st >= 500 ? 'unknown' : 'fail' };
}
const carReq = (env, user, req, o) => carCall(env, { user, ip: clientIp(req), timeout: BOT_TIMEOUT, ...o });

/* 菜根的「我管理的伺服器」：/api/car/me 裡 role === 'admin' 的那些（菜根自己判斷誰是管理員） */
async function caigenAdminGuilds(env, user, req) {
  const r = carOut(await carReq(env, user, req, { method: 'GET', rest: '/car/me' }));
  if (!r.ok) return r;
  const list = Array.isArray(r.json.guilds) ? r.json.guilds : [];
  const guilds = list.filter(g => g && g.role === 'admin' && validGid('caigen', String(g.gid))).map(g => {
    const gid = String(g.gid);
    const o = { gid, name: String(g.name || ''), kind: gid.startsWith('qqg_') ? 'qq' : 'dc', role: 'admin' };
    if (typeof g.icon === 'string' && g.icon) o.icon = g.icon;
    if (Number.isFinite(Number(g.members)) && g.members != null) o.members = Number(g.members);
    return o;
  });
  return { ok: true, guilds };
}
const carUrl = (gid, asOwner) => '/event/car?g=' + encodeURIComponent(gid) + '&carTab=settings' + (asOwner ? '&carAs=' + encodeURIComponent(gid) : '');

/* 快照只是「候選清單」的提示：dc 對不上現在綁的 Discord、沒有、或超過 30 天 → 請他重新讀取 */
async function snapState(env, user) {
  if (!user.discord_id) return { need: 'discord', snap: null };
  const s = await readSnap(env.DB, user.id);
  if (!s || s.dc !== String(user.discord_id) || Math.floor(Date.now() / 1000) - s.at > SNAP_MAX_AGE) return { need: 'refresh', snap: null };
  return { need: '', snap: s };
}

/* 稽核列的 before：botadm-core 的 auditFinish 只能補 after，改之前的值要等機器人回了才知道（setting 的 before），
   所以這裡自己補一欄。規則跟 botadm-core 一樣：存 JSON，太長就改存截短後的文字。失敗不影響結果。 */
async function auditBefore(db, id, v) {
  if (!id || v === undefined) return;
  try {
    let s = JSON.stringify(v);
    if (s === undefined) return;
    if (s.length > 2000) s = JSON.stringify(s.slice(0, 1900) + '…');
    await db.prepare("UPDATE bot_audit SET before_json = ? WHERE id = ? AND before_json IS NULL").bind(s, String(id)).run();
  } catch (e) { /* 只是補資訊 */ }
}

/* 寫入共用流程：先寫稽核（失敗就整個不做）→ 呼叫 → 結束稽核。call(auditId) 回 { ok, status, json, end }。 */
async function audited(req, env, user, row, call, finishAfter) {
  let id;
  try {
    id = await auditStart(env.DB, {
      user_id: user.id, user_name: user.name || '', dc_id: user.discord_id || null, as_role: roleOf(env, user),
      ip: clientIp(req), ...row,
    });
  } catch (e) {
    console.error('bot audit start failed', e && e.name);
    return fail(req, env, 500, 'audit_failed');
  }
  let r;
  try { r = await call(id); } catch (e) {
    console.error('bot admin call failed', e && e.name);
    r = { ok: false, status: 500, json: errObj('internal'), end: 'unknown' };
  }
  const fin = { status: r.end || (r.ok ? 'ok' : 'fail') };
  if (!r.ok) fin.error = String((r.json && r.json.error) || 'error');
  else if (finishAfter) fin.after = finishAfter(r.json);
  await auditFinish(env.DB, id, fin);
  if (r.ok && r.before !== undefined) await auditBefore(env.DB, id, r.before);
  if (!r.ok) return json(req, env, { ...r.json, audit_id: id }, r.status);
  return json(req, env, { ...r.json, audit_id: id }, 200);
}

/* ---------- 讀 body：JSON 物件，否則 null ---------- */
async function readBody(req) {
  let t;
  try { t = await req.text(); } catch (e) { return null; }
  if (!t || t.length > MAX_BODY) return null;
  try { const b = JSON.parse(t); return b && typeof b === 'object' && !Array.isArray(b) ? b : null; } catch (e) { return null; }
}

/* 機器人狀態的輸入檢查（設計 4）：status 三選一、activity.type 六選一、text ≤ 128 字、去掉控制字元 */
function presenceInput(b) {
  if (b.reset === true) return { reset: true };
  if (!P_STATUS.includes(b.status)) return null;
  const a = b.activity == null ? {} : b.activity;
  if (typeof a !== 'object' || Array.isArray(a)) return null;
  const type = a.type == null ? '' : a.type;
  if (!P_TYPES.includes(type)) return null;
  if (a.text != null && typeof a.text !== 'string') return null;
  const text = type ? String(a.text || '').replace(CTRL, '').trim() : '';
  if ([...text].length > 128) return null;
  return { status: b.status, activity: { type, text } };
}
const presencePick = d => (d && typeof d === 'object' ? { status: d.status, activity: d.activity } : null);

/* ---------- 路由 ---------- */

export async function handleBotAdmin(req, env, url) {
  try {
    return await route(req, env, url);
  } catch (e) {
    console.error('botadmin', e && (e.stack || e.message));
    return fail(req, env, 500, 'internal');
  }
}

async function route(req, env, url) {
  // 1. 預檢
  if (req.method === 'OPTIONS') return preflight(req, env);
  // 2. 跨站（Sec-Fetch-Site: cross-site，或 Origin 不是本站）—— GET 也擋，免得別站讀到誰管理哪些伺服器
  if (crossSite(req, env, url)) return fail(req, env, 403, 'bad_origin');
  // 3. 會改東西的方法：Origin 必須是本站（沒有 Origin 也擋），而且是 JSON（表單 POST 做不出這個 Content-Type，擋 CSRF）
  if (req.method !== 'GET') {
    if (!originIsSite(req, env)) return fail(req, env, 403, 'bad_origin');
    if (!JSON_CT.test(req.headers.get('Content-Type') || '')) return fail(req, env, 400, 'bad_request');
  }
  // 4. 登入
  const user = await currentUser(req, env);
  if (!user) return fail(req, env, 401, 'need_login');
  // 5. 限流：每個寫入都算一次（形狀不對的也算，不讓人用錯誤請求白白試探）；危險動作在路由裡再多算一次
  if (req.method === 'POST' && !(await rateTake(env.DB, 'write', user.id))) return fail(req, env, 429, 'too_many');
  if (req.method !== 'GET' && req.method !== 'POST') return fail(req, env, 405, 'method_not_allowed');

  // 6. 路由
  const parts = url.pathname.slice('/api/botadmin/'.length).split('/');
  const GET = req.method === 'GET';
  if (parts.length === 1 && parts[0] === 'me') return GET ? me(req, env, user) : fail(req, env, 405, 'method_not_allowed');
  if (parts.length === 1 && parts[0] === 'log') return GET ? logRoute(req, env, url, user) : fail(req, env, 405, 'method_not_allowed');
  const bot = parts[0];
  if (bot !== 'sekai' && bot !== 'caigen') return fail(req, env, 400, 'bad_bot');
  if (parts.length === 2 && parts[1] === 'guilds') return GET ? guildsRoute(req, env, user, bot) : fail(req, env, 405, 'method_not_allowed');
  if (parts.length === 2 && parts[1] === 'presence') return presenceRoute(req, env, user, bot);
  if (parts.length >= 3 && parts.length <= 4 && parts[1] === 'guild') {
    let gid;
    try { gid = decodeURIComponent(parts[2]); } catch (e) { gid = ''; }
    if (!validGid(bot, gid)) return fail(req, env, 400, 'bad_gid');
    if (parts.length === 3) return GET ? guildRoute(req, env, user, bot, gid) : fail(req, env, 405, 'method_not_allowed');
    if (parts[3] === 'setting' && bot === 'sekai') return GET ? fail(req, env, 405, 'method_not_allowed') : settingRoute(req, env, user, gid);
    if (parts[3] === 'action') return GET ? fail(req, env, 405, 'method_not_allowed') : actionRoute(req, env, user, bot, gid);
  }
  return fail(req, env, 404, 'not_found');
}

/* GET /api/botadmin/me：我是誰、兩個機器人能不能用、還缺什麼（不呼叫任何機器人） */
async function me(req, env, user) {
  const owner = isBotOwner(env, user);
  let qq = [];
  try { qq = await qqOfUser(env.DB, user.id); } catch (e) { qq = []; }
  const sekai = { configured: !!sekaiConf(env), need: '' };
  if (!owner) sekai.need = (await snapState(env, user)).need;
  const ownerApi = carOwnerOn(env, user);
  const caigen = { configured: caigenConfigured(env), owner_api: ownerApi, need: '' };
  if (!ownerApi && !user.discord_id && !qq.length) caigen.need = 'identity';
  return json(req, env, { owner, discord: !!user.discord_id, qq: qq.length > 0, bots: { sekai, caigen } });
}

/* GET /api/botadmin/<bot>/guilds */
async function guildsRoute(req, env, user, bot) {
  const owner = isBotOwner(env, user);
  if (bot === 'sekai') {
    if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
    if (owner) {
      const r = await sekaiCall(env, user, 'guilds', {});
      return json(req, env, r.json, r.status);
    }
    /* 非擁有者：候選＝OAuth 時記下的「我管理的伺服器」，交給機器人跟它實際所在的伺服器取交集。
       快照不能用就不問機器人（沒有候選就沒有結果），直接請他重新讀取。 */
    const ss = await snapState(env, user);
    if (ss.need === 'discord') return fail(req, env, 403, 'need_discord');
    if (ss.need) return json(req, env, { guilds: [], need: ss.need });
    if (!ss.snap.g.length) return json(req, env, { guilds: [] });
    const r = await sekaiCall(env, user, 'guilds', { candidates: ss.snap.g });
    if (!r.ok) return json(req, env, r.json, r.status);
    /* 非擁有者只給 gid／name／icon（機器人本來就只回這些；這裡再收一次，多一層保險） */
    const out = {
      guilds: (Array.isArray(r.json.guilds) ? r.json.guilds : []).filter(g => g && validGid('sekai', String(g.gid)))
        .map(g => ({ gid: String(g.gid), name: String(g.name || ''), icon: g.icon == null ? null : String(g.icon) })),
    };
    if (typeof r.json.invite === 'string' && /^https:\/\//.test(r.json.invite)) out.invite = r.json.invite;
    return json(req, env, out);
  }
  // 菜根
  if (!caigenConfigured(env)) return fail(req, env, 503, 'bot_not_configured');
  if (carOwnerOn(env, user)) {
    const r = carOut(await carReq(env, user, req, { method: 'GET', rest: '/owner/guilds', query: { limit: 200 }, own: true }));
    if (!r.ok) return json(req, env, r.json, r.status);
    const d = r.json;
    const guilds = (Array.isArray(d.guilds) ? d.guilds : []).filter(g => g && validGid('caigen', String(g.gid))).map(g => {
      const gid = String(g.gid);
      const o = { gid, name: String(g.name || ''), kind: g.kind === 'qq' || gid.startsWith('qqg_') ? 'qq' : 'dc', role: 'owner', blocked: !!g.blocked };
      if (typeof g.icon === 'string' && g.icon) o.icon = g.icon;
      if (g.members != null && Number.isFinite(Number(g.members))) o.members = Number(g.members);
      return o;
    });
    const out = { guilds, owner_api: true };
    if (Array.isArray(d.blocked)) out.blocked = d.blocked;
    if (Array.isArray(d.trash)) out.trash = d.trash;
    if (d.total != null) out.total = d.total;
    return json(req, env, out);
  }
  /* 一般管理員（以及 CAIBOT_OWNER 還沒開的站長）：/api/car/me 裡自己是管理員的伺服器 */
  const r = await caigenAdminGuilds(env, user, req);
  if (!r.ok) return json(req, env, r.json, r.status);
  return json(req, env, { guilds: r.guilds, owner_api: false });
}

/* GET /api/botadmin/<bot>/guild/<gid> */
async function guildRoute(req, env, user, bot, gid) {
  const owner = isBotOwner(env, user);
  if (bot === 'sekai') {
    if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
    if (!owner && !user.discord_id) return fail(req, env, 403, 'need_discord');
    const r = await sekaiCall(env, user, 'guild', { gid });
    return json(req, env, r.json, r.status);
  }
  if (!caigenConfigured(env)) return fail(req, env, 503, 'bot_not_configured');
  if (carOwnerOn(env, user)) {
    const r = carOut(await carReq(env, user, req, { method: 'GET', rest: '/owner/guild', query: { gid }, own: true }));
    if (!r.ok) return json(req, env, r.json, r.status);
    const d = r.json, g = d.guild && typeof d.guild === 'object' ? d.guild : {};
    const guild = { gid, name: String(g.name || ''), kind: g.kind === 'qq' || gid.startsWith('qqg_') ? 'qq' : 'dc' };
    if (typeof g.icon === 'string' && g.icon) guild.icon = g.icon;
    if (g.members != null && Number.isFinite(Number(g.members))) guild.members = Number(g.members);
    if (g.blocked != null) guild.blocked = !!g.blocked;
    const c = d.can && typeof d.can === 'object' ? d.can : {};
    return json(req, env, {
      guild, role: 'owner', data: d.data && typeof d.data === 'object' ? d.data : {},
      can: { leave: !!c.leave, clear: !!c.clear, restore: !!c.restore, block: !!c.block },
      car_url: carUrl(gid, true),
    });
  }
  const r = await caigenAdminGuilds(env, user, req);
  if (!r.ok) return json(req, env, r.json, r.status);
  const g = r.guilds.find(x => x.gid === gid);
  if (!g) return fail(req, env, 403, 'not_guild_admin');
  const guild = { gid, name: g.name, kind: g.kind };
  if (g.members != null) guild.members = g.members;
  /* 菜根沒有給一般管理員看的資料統計；能做的動作照合約第 7 點：只有 leave、clear */
  return json(req, env, { guild, role: 'admin', can: { leave: true, clear: true, restore: false, block: false }, car_url: carUrl(gid, false) });
}

/* POST /api/botadmin/sekai/guild/<gid>/setting  {key, value} */
async function settingRoute(req, env, user, gid) {
  const b = await readBody(req);
  if (!b || typeof b.key !== 'string' || !/^[A-Za-z][\w.]{0,63}$/.test(b.key) || !('value' in b)) return fail(req, env, 400, 'bad_request');
  if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
  if (!isBotOwner(env, user) && !user.discord_id) return fail(req, env, 403, 'need_discord');
  const key = b.key, value = b.value;
  return audited(req, env, user, { bot: 'sekai', gid, action: 'setting', key, after: value }, async () => {
    const r = await sekaiCall(env, user, 'setting', { gid, key, value });
    if (r.ok) r.before = r.json.before;
    return r;
  }, d => ('value' in d ? d.value : value));
}

/* GET／POST /api/botadmin/<bot>/presence（全域，只有擁有者） */
async function presenceRoute(req, env, user, bot) {
  if (req.method === 'POST') {
    const b = await readBody(req);
    const p = b && presenceInput(b);
    if (!p) return fail(req, env, 400, 'bad_request');
    if (!isBotOwner(env, user)) return fail(req, env, 403, 'not_owner');
    if (bot === 'sekai') {
      if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
      const pre = await sekaiCall(env, user, 'presence', {}, { timeout: PRE_READ_TIMEOUT });
      const before = pre.ok ? presencePick(pre.json) : null;
      return audited(req, env, user, { bot: 'sekai', gid: null, action: 'presence', before, after: p },
        () => sekaiCall(env, user, 'presence', p.reset ? { reset: true } : { set: p }), presencePick);
    }
    if (!caigenConfigured(env) || env.CAIBOT_OWNER !== '1') return fail(req, env, 503, 'bot_not_configured');
    const pre = carOut(await carReq(env, user, req, { method: 'GET', rest: '/owner/presence', own: true, timeout: PRE_READ_TIMEOUT }));
    const before = pre.ok ? presencePick(pre.json) : null;
    return audited(req, env, user, { bot: 'caigen', gid: null, action: 'presence', before, after: p },
      async () => carOut(await carReq(env, user, req, { method: 'POST', rest: '/owner/presence', own: true, body: p })), presencePick);
  }
  if (!isBotOwner(env, user)) return fail(req, env, 403, 'not_owner');
  if (bot === 'sekai') {
    const r = await sekaiCall(env, user, 'presence', {});
    return json(req, env, r.json, r.status);
  }
  if (!caigenConfigured(env) || env.CAIBOT_OWNER !== '1') return fail(req, env, 503, 'bot_not_configured');
  const r = carOut(await carReq(env, user, req, { method: 'GET', rest: '/owner/presence', own: true }));
  return json(req, env, r.json, r.status);
}

/* POST /api/botadmin/<bot>/guild/<gid>/action  {action, confirm, reason?, force?}（設計 5） */
async function actionRoute(req, env, user, bot, gid) {
  const b = await readBody(req);
  if (!b || !ACTIONS.includes(b.action)) return fail(req, env, 400, 'bad_request');
  if (b.reason != null && typeof b.reason !== 'string') return fail(req, env, 400, 'bad_request');
  if (b.force != null && typeof b.force !== 'boolean') return fail(req, env, 400, 'bad_request');
  const action = b.action;
  const confirm = typeof b.confirm === 'string' ? b.confirm.slice(0, 200) : '';
  const reason = String(b.reason || '').replace(CTRL, '').trim();
  if (reason.length > 200) return fail(req, env, 400, 'bad_request');
  if (!confirm.trim()) return fail(req, env, 400, 'bad_confirm');
  if (action === 'block' && !reason) return fail(req, env, 400, 'bad_request', { message: '請填寫封鎖原因（最多 200 字）' });
  const owner = isBotOwner(env, user);
  if (OWNER_ACTIONS.includes(action) && !owner) return fail(req, env, 403, 'not_owner');
  const force = b.force === true;
  const finishAfter = d => ({ msg: d.msg, already: d.already, pending: d.pending, undo_until: d.undo_until });

  if (bot === 'sekai') {
    if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
    if (!owner && !user.discord_id) return fail(req, env, 403, 'need_discord');
    // 確認文字由機器人比對（只有它知道伺服器名稱）；站台只確認不是空的
    if (!(await rateTake(env.DB, 'destructive', user.id))) return fail(req, env, 429, 'too_many');
    return audited(req, env, user, { bot: 'sekai', gid, action, reason: reason || null, after: force ? { force } : undefined },
      opId => sekaiCall(env, user, 'action', {
        gid, action, confirm, reason: reason || undefined, force: force || undefined, op_id: opId,
      }), finishAfter);
  }

  // 菜根：Worker 自己先比對確認文字（設計 2.2 最後一段）—— 名稱以機器人回報的為準
  if (!caigenConfigured(env)) return fail(req, env, 503, 'bot_not_configured');
  const ownerApi = carOwnerOn(env, user);
  if (!ownerApi && (action === 'restore' || OWNER_ACTIONS.includes(action))) {
    // 一般管理員層級（合約第 7 點）只有 leave／clear；擁有者層級還沒開（CAIBOT_OWNER）時站長也一樣
    return owner ? fail(req, env, 503, 'bot_not_configured') : fail(req, env, 403, 'not_owner');
  }
  let name = '';
  if (ownerApi) {
    const r = carOut(await carReq(env, user, req, { method: 'GET', rest: '/owner/guild', query: { gid }, own: true }));
    if (!r.ok) return json(req, env, r.json, r.status);
    name = String((r.json.guild && r.json.guild.name) || '');
  } else {
    const r = await caigenAdminGuilds(env, user, req);
    if (!r.ok) return json(req, env, r.json, r.status);
    const g = r.guilds.find(x => x.gid === gid);
    if (!g) return fail(req, env, 403, 'not_guild_admin');
    name = g.name;
  }
  if (!confirmOk(confirm, { name, gid })) return fail(req, env, 400, 'bad_confirm');
  if (!(await rateTake(env.DB, 'destructive', user.id))) return fail(req, env, 429, 'too_many');
  return audited(req, env, user, {
    bot: 'caigen', gid, guild_name: name || null, action, reason: reason || null, after: force ? { force } : undefined,
    as_role: ownerApi ? 'owner' : 'admin',
  }, async opId => {
    const body = ownerApi
      ? { action, gid, confirm, ...(reason ? { reason } : {}), ...(force ? { force: true } : {}), op_id: opId }
      : { action, gid, confirm, op_id: opId };
    /* 菜根回 {ok, pending} 代表「已接受、稍後處理」：稽核記 ok（設計 2.2） */
    return carOut(await carReq(env, user, req, { method: 'POST', rest: ownerApi ? '/owner/guild' : '/guild', own: ownerApi, body }), { action });
  }, finishAfter);
}

/* GET /api/botadmin/log?bot=&gid=&before=&limit=
   擁有者：篩選都是選填。其他人：bot 與 gid 必填，而且每次都重新確認他現在還是那個伺服器的管理員
   （sekai 問機器人 op check；菜根看 /api/car/me 的 role）。auditList 會替非擁有者拿掉 ip、站上 id 與封鎖理由。
   before：auditList 用「上一頁最後一筆的 id」翻頁；前端目前送的是那一筆的 at（秒），也接受：
   換成「at 早於它的第一筆」—— 同一秒內、上一頁沒列完的列會被跳過，所以前端應改送 id。 */
async function logRoute(req, env, url, user) {
  const q = url.searchParams;
  const bot = q.get('bot') || '', gid = q.get('gid') || '', limit = q.get('limit') || '';
  const owner = isBotOwner(env, user);
  if (bot && bot !== 'sekai' && bot !== 'caigen') return fail(req, env, 400, 'bad_bot');
  if (gid && !(bot ? validGid(bot, gid) : validGid('caigen', gid))) return fail(req, env, 400, 'bad_gid');
  if (!owner) {
    if (!bot || !gid) return fail(req, env, 400, 'bad_request');
    if (bot === 'sekai') {
      if (!sekaiConf(env)) return fail(req, env, 503, 'bot_not_configured');
      if (!user.discord_id) return fail(req, env, 403, 'need_discord');
      const r = await sekaiCall(env, user, 'check', { gid });
      if (!r.ok) return json(req, env, r.json, r.status);
    } else {
      if (!caigenConfigured(env)) return fail(req, env, 503, 'bot_not_configured');
      const r = await caigenAdminGuilds(env, user, req);
      if (!r.ok) return json(req, env, r.json, r.status);
      if (!r.guilds.some(x => x.gid === gid)) return fail(req, env, 403, 'not_guild_admin');
    }
  }
  let before = q.get('before') || '';
  if (before && !UUID_RE.test(before)) {
    if (!/^\d{1,13}$/.test(before)) return fail(req, env, 400, 'bad_request');
    let at = Number(before);
    if (at > 1e11) at = Math.floor(at / 1000);   // 毫秒也收
    await ensureBotAudit(env.DB);
    const where = ['at >= ?'], args = [at];
    if (bot) { where.push('bot = ?'); args.push(bot); }
    if (gid) { where.push('gid = ?'); args.push(gid); }
    const row = await env.DB.prepare('SELECT id FROM bot_audit WHERE ' + where.join(' AND ') + ' ORDER BY at ASC, id ASC LIMIT 1').bind(...args).first();
    before = row ? row.id : '';
  }
  const out = await auditList(env.DB, { bot: bot || undefined, gid: gid || undefined, before: before || undefined, limit, owner });
  return json(req, env, out);
}
