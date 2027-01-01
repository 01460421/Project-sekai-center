/* 私車排班頁：Worker 夾在前端與菜根機器人之間（合約第 2、4 節）。

   GET/POST /car/api/<rest>  → CAIBOT_API_BASE + /api/<rest>（保留 query）
     - 要已登入（sekai_session）,且身上至少有 Discord 或一個 QQ 身分;
       或帶 X-Car-Link（QQ /sch 私發的個人連結 token，carlink.js）：身分只有 token 裡那個 QQ 群成員、不看 Cookie、永遠不是擁有者;
       **不看站內核准狀態** —— 車隊頁的權限由機器人端的車隊角色決定。
     - 客戶端送來的 X-Caibot-* 與 Cookie 一律丟掉,只轉 Content-Type 與 body,
       再由 Worker 加上簽章標頭（身分放在 X-Caibot-Ident,機器人驗簽後才信）。
     - 非 GET 要求 Origin 是本站,擋 CSRF。
     - GET 也要擋跨站：Sec-Fetch-Site 是 cross-site、或 Origin 不是本站 → 403
       （機器人自己的 Sec-Fetch-Site 檢查在代理後面永遠看不到這個標頭,所以在這裡做）。
     - 機器人回應只收 JSON；不是 JSON 就改成我們自己的 JSON 錯誤,並加 nosniff 與 CSP,
       免得機器人哪天回了反射輸入的 HTML,變成 Worker 網域（同時服務 /api、/admin）上的 XSS。
   POST /car/qqbind          ← 機器人（QQ 使用者打 /网页 <碼>）,驗機器人簽章後依 purpose 執行。
     兩步確認：第一次送碼只回「你正在做什麼」的警告＋一組綁在這個 QQ 身分上的確認碼,
     同一個 QQ 再送確認碼才真正註冊／綁定／放行重設。詳見 qqBind 前的說明。 */

import { corsHeaders, originIsSite } from './cors.js';
import { currentUser } from './auth.js';
import { bridgeHeaders, bridgeVerify, b64urlJson, cleanSecret } from './bridge.js';
import { clientIp } from './accounts.js';
import { keepIds } from './hi-who.js';
import {
  qqOfUser, qqOwner, passwordByUsername, getUser, failCount, addFail, useBridgeNonce,
  qqCodeByCode, claimQQCode, awaitQQCode, swapQQCode, finishQQCode, deleteQQCode, createQQCode, createQQUser, linkQQ,
  unlinkQQMember, bumpSessionVer,
} from './db.js';
import { QQ_GID, cleanGroupName, groupNames, applyGroupNames, saveGroupName } from './carnames.js';
import { isBotOwner, validGid, auditStart, auditFinish } from './botadm-core.js';
import {
  verifyLink, linkIdent, rateOk as linkRateOk, LINK_PROXY_RATE, ERR as LINK_ERR, checkProxyBody, dcScopeOk, isNekoRest, DC_NO_ACCESS,
  rateKeyOk, bodyCharsetOk, pigBody, pigQueryOk, pigPostQueryOk, checkPig, PIG_RATES, PIG_TOO_MANY, PIG_BAD_ACT,
} from './carlink.js';

const MAX_PROXY_BODY = 256 * 1024;
const PROXY_TIMEOUT = 20000;
const REST_OK = /^[A-Za-z0-9_\-.~/]{0,200}$/;
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];

/* 代理回應一律加的安全標頭：就算內容被當成頁面打開也什麼都不能執行 */
export const HARDEN = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'; sandbox",
};
const JSON_CT = /^application\/([\w.+-]+\+)?json\s*(;|$)/i;

function json(req, env, obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...HARDEN, ...corsHeaders(req, env) },
  });
}

/* 跨站請求一律擋。Sec-Fetch-Site 由瀏覽器填、網頁改不了：
   same-origin／same-site（主站 fetch 過來）與 none（使用者自己打網址）放行,cross-site 擋掉。
   有 Origin 的話它也必須是本站（或 Worker 自己）。 */
export function crossSite(req, env, url) {
  const sfs = (req.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  if (sfs && sfs !== 'same-origin' && sfs !== 'same-site' && sfs !== 'none') return true;
  const o = req.headers.get('Origin');
  if (o && o !== url.origin && !originIsSite(req, env)) return true;
  return false;
}

/* 身分 JSON（Worker → 機器人）。鍵的順序照合約,方便兩邊對照除錯。 */
export async function identityOf(env, user) {
  const qq = (await qqOfUser(env.DB, user.id)).map(r => ({ g: r.group_openid, m: r.member_openid, n: r.name || '' }));
  return {
    v: 1,
    uid: user.id,
    name: user.name || '',
    dc: user.discord_id || null,
    dn: user.discord_id ? (user.discord_name || '') : null,
    qq,
  };
}

/* 機器人那端出錯時分清楚是哪一種,前端照 error 顯示對應說明（js/car.js 的 BOT_ERR）：
   - bot_timeout       連得上但 20 秒沒回（機器人卡住、通道很慢）→ 504
   - bot_unreachable   連線失敗（DNS、拒絕連線、TLS）→ 502
   - bot_gateway_error 通道（Cloudflare Tunnel 等）或主機回了錯誤頁（502／530／503…）→ 502,附 upstream 狀態碼
   - bot_not_updated   機器人回純文字 404：還沒更新到有這條路由的版本 → 404
   - bot_bad_response  回 2xx 但不是 JSON（少見）→ 502,附 upstream
   一律不回顯上游內容（見檔頭：避免反射 HTML 變成 XSS）。 */
export function isTimeout(e) { return !!e && (e.name === 'TimeoutError' || e.name === 'AbortError'); }
export function fetchFail(e) {
  return isTimeout(e)
    ? { error: 'bot_timeout', message: '車隊機器人沒有在時間內回應（逾時）' }
    : { error: 'bot_unreachable', message: '車隊機器人目前連不上（連線失敗）' };
}
function badUpstream(st) {
  const s = Number(st) || 0;
  if (s >= 400) return { error: 'bot_gateway_error', message: '車隊機器人的主機或通道回了錯誤頁（' + s + '）', upstream: s };
  return { error: 'bot_bad_response', message: '車隊機器人回應格式不正確', upstream: s };
}

/* ---------- 機器人擁有者（ident 的 own:1）與 as=<gid> 模式（機器人管理，設計 1.4／2.3） ----------
   own:1 等於叫菜根「這個人是機器人擁有者」，所以只能在三個條件同時成立時加：
     1. isBotOwner()（已核准的站台管理員，且在 BOT_OWNER_UIDS 名單內〔有設的話〕）—— 擁有者只在 botadm-core 決定一次；
     2. 變數 CAIBOT_OWNER 正好是字串 "1"（菜根更新、釘好 CAIBOT_OWNER_UIDS 之後才打開）；
     3. 這次呼叫明確要求：botadmin.js 走 carCall(..., {own:true})，或一般代理請求帶了 as=<gid>。
   一般的車隊頁請求（就算是站台管理員發的）一律不帶 own —— 站台管理員平常逛車隊頁不該順便擁有擁有者權限。
   CAIBOT_OWNER 不是 "1" 時，送出的 ident 跟加這段之前逐位元組相同（own 這個鍵根本不會出現）。
   own 一定放在 ident 的最後一個鍵：前面的鍵順序照合約不動，機器人端對照除錯時才不會亂。 */
export function carOwnerOn(env, user) {
  return !!env && env.CAIBOT_OWNER === '1' && isBotOwner(env, user);
}
const ownIdent = ident => ({ ...ident, own: 1 });
/* /owner* 是擁有者專用的 API：一般代理一律不轉（大小寫都擋，機器人那邊的路由比對可能不分大小寫），
   只有 botadmin.js 檢查過擁有者、寫好稽核之後經 carCall 呼叫。 */
const isOwnerRest = rest => String(rest || '').toLowerCase().startsWith('/owner');

/* query 自己拆，不用 URLSearchParams 重組：沒有 as 的請求，轉出去的 query 必須跟瀏覽器送來的一字不差（簽章簽的就是它）。
   鍵與值的 %XX 逐位元組還原（壞掉的 % 保留原樣），as、gid 都是 ASCII，比對結果跟機器人那邊解碼的一樣。 */
const qSplit = search => (search && search.length > 1 ? search.slice(1).split('&') : []);
const qDec = s => s.replace(/\+/g, ' ').replace(/%([0-9A-Fa-f]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
const qKey = pair => qDec(pair.split('=')[0]);
const qVal = pair => { const i = pair.indexOf('='); return i < 0 ? '' : qDec(pair.slice(i + 1)); };
const qJoin = pairs => (pairs.length ? '?' + pairs.join('&') : '');
const BAD_AS = { error: 'bad_as', message: 'as 參數不正確，或請求裡的伺服器 id 跟 as 不一致' };

/* 處理 query 裡的 as：
   - 不是「已啟用的擁有者」：把 as 拿掉，其餘照舊（等於沒帶）—— 回 { search, asGid:null }；
   - 已啟用的擁有者：as 只能有一個、要是合法的 gid；query 裡的 gid 都必須等於它，否則回 { err }。
     as 本身照樣轉給機器人（合約第 2 點：機器人靠它知道擁有者這次只代管哪一個伺服器）。 */
function asQuery(search, ownerOn) {
  const pairs = qSplit(search);
  if (!pairs.some(p => qKey(p) === 'as')) return { search, asGid: null };
  if (!ownerOn) return { search: qJoin(pairs.filter(p => qKey(p) !== 'as')), asGid: null };
  const vals = pairs.filter(p => qKey(p) === 'as').map(qVal);
  if (vals.length !== 1 || !validGid('caigen', vals[0])) return { err: BAD_AS };
  const asGid = vals[0];
  if (pairs.filter(p => qKey(p) === 'gid').map(qVal).some(g => g !== asGid)) return { err: BAD_AS };
  return { search, asGid };
}
/* as 模式下 body 裡頂層的 gid 也必須等於 as；body 不是 JSON 就不轉（看不懂內容就無法確認它只動這個伺服器） */
function asBodyOk(body, asGid) {
  if (!body || !body.byteLength) return true;
  let b;
  try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); } catch (e) { return false; }
  // target_gid（合約 C2：指定另一隊的頻道）也算目標伺服器：站長在 as 模式只能動那一個伺服器，不能借它寫到別隊
  if (!b || typeof b !== 'object' || Array.isArray(b)) return true;
  for (const k of ['gid', 'target_gid']) if (Object.prototype.hasOwnProperty.call(b, k) && String(b[k]) !== asGid) return false;
  return true;
}

/* 簽章並送出（代理與 carCall 共用）。標頭全新組：只有簽章、Content-Type（有 body 時）與 Accept。 */
export async function sendSigned(secret, base, { method, pathq, ident, ip, body, ct, timeout }) {
  const sigH = await bridgeHeaders(secret, { method, pathq, ident: b64urlJson(ident), ip, body });
  const h = new Headers(sigH);
  if (ct && body) h.set('Content-Type', ct);
  h.set('Accept', 'application/json');
  return fetch(base + pathq, {
    method, headers: h, body: body && body.byteLength ? body : (body ? new Uint8Array(0) : undefined),
    redirect: 'manual', signal: AbortSignal.timeout(timeout || PROXY_TIMEOUT),
  });
}
/* 上游回應不能照轉的情況（轉址、非 JSON）→ { obj, status }，上游 body 丟掉不回顯；可以照轉回 null */
export async function upstreamProblem(up, method) {
  const drop = async () => { try { if (up.body) await up.body.cancel(); } catch (e) {} };
  if (up.status >= 300 && up.status < 400) { await drop(); return { obj: { error: 'bot_redirect' }, status: 502 }; }
  const empty = method === 'HEAD' || up.status === 204 || up.status === 205;
  if (!empty && !JSON_CT.test(up.headers.get('content-type') || '')) {
    await drop();
    /* 最常見的情況：機器人還沒更新到驗簽模式,/api/car/me 之類的新路由不存在,aiohttp 回純文字 404。
       保留狀態碼讓前端判斷,內容換成我們自己的 JSON（不回顯機器人給的任何字）。 */
    if (up.status === 404) return { obj: { error: 'bot_not_updated', message: '車隊機器人尚未更新或不支援這個功能', upstream: 404 }, status: 404 };
    return { obj: badUpstream(up.status), status: 502 };
  }
  return null;
}

/* 機器人自己出狀況時回的 JSON，不能原樣轉給頁面的兩種 → { obj, status }；其餘回 null（照原本的路走，body 沒被讀掉）。
   - 401：機器人拒絕了 Worker 的簽章（時鐘差太多、密鑰不一致…）。這是網站與機器人之間的問題，
     轉 401 的話頁面會當成「連結失效／沒登入」，叫人重拿連結也沒用 → 502 bot_auth_failed。
   - 500 而且 error 是 Python 例外的樣子（"AttributeError: ..."）：換成固定代碼，原文只進 log 不回給頁面。
     缺屬性／缺模組那幾種多半是「只上傳了一部分檔案」→ bot_files_mismatch。
   機器人自己寫給人看的中文句子（500／503 都有）不是例外的樣子，照轉。
   代理（car.js proxy）、個人連結（carlink.js）、設定頁助手（nekoai.js）三處在 upstreamProblem 之前各呼叫一次。 */
const PY_EXC = /^[A-Z][A-Za-z]*(?:Error|Exception)\b/, PY_FILES = /^(?:AttributeError|ImportError|ModuleNotFoundError|NameError)\b/;
export async function botFault(up) {
  if ((up.status !== 401 && up.status !== 500) || !JSON_CT.test(up.headers.get('content-type') || '')) return null;
  let er = '';
  // 500 讀的是複本：不是例外的話原本的 body 還要照轉
  try { const j = JSON.parse(await (up.status === 401 ? up : up.clone()).text()); if (j && typeof j.error === 'string') er = j.error; } catch (e) {}
  if (up.status === 401) {
    console.error('bot auth', er.slice(0, 60));
    return { obj: { error: 'bot_auth_failed', message: '網站與機器人之間的驗證失敗，請通知管理員', upstream: /^[a-z_]{1,40}$/.test(er) ? er : 401 }, status: 502 };
  }
  if (!PY_EXC.test(er)) return null;
  console.error('bot exception', er.slice(0, 200));
  try { if (up.body) await up.body.cancel(); } catch (e) {}
  return PY_FILES.test(er)
    ? { obj: { error: 'bot_files_mismatch', message: '機器人的檔案版本不一致，請把這次更新的檔案全部重新上傳' }, status: 500 }
    : { obj: { error: 'bot_error', message: '機器人的程式出錯了，請通知管理員' }, status: 500 };
}

/* ---------- carCall：Worker 內部（botadmin.js）呼叫菜根 ----------
   carCall(env, { method, rest, query, user, ip, body, own, contentType, timeout })
   carCall(env, user, rest, { method, query, ip, body, own, contentType, timeout })   ← 同一支，兩種寫法
   - rest：'/owner/guilds' 這種，不含 /api；字元規則同代理（p2rest）。
   - query：'a=1&b=2'／'?a=1'／URLSearchParams／普通物件。
   - body：null、字串、物件（自動 JSON）、ArrayBuffer／Uint8Array；物件預設 Content-Type application/json。
   - own:true：只有 carOwnerOn() 成立才會加 own:1；不成立就不送出，直接回錯（不會默默降成一般請求去打 /owner）。
   回 { status, json, text, from }：
     from:'bot'    機器人回的 JSON，status／json 原樣（機器人自己的錯誤在 json.error）；
     from:'worker' Worker 自己產生的結果，json.error 是下面其中之一（同代理）：
       car_not_configured 503、method_not_allowed 405、bad_path 400、need_login 401、need_identity 403、
       not_owner 403、bot_not_configured 503（要 own 但 CAIBOT_OWNER 不是 "1"）、bad_as 400、too_large 413、
       bot_timeout 504、bot_unreachable 502、bot_redirect 502、bot_gateway_error 502（+upstream）、
       bot_not_updated 404、bot_bad_response 502（+upstream；也包括 2xx 但 JSON 解析失敗）。
     HEAD／204／205：json null、text ''。GET /car/me 成功時跟代理一樣補上 QQ 群名。
   不寫稽核、不限流：那是呼叫端（botadmin.js）的責任，必須在呼叫之前做。 */
export async function carCall(env, a, b, c) {
  const o = typeof b === 'string' ? { ...(c || {}), user: a, rest: b } : (a || {});
  const W = (status, obj) => ({ status, json: obj, text: JSON.stringify(obj), from: 'worker' });
  const method = String(o.method || 'GET').toUpperCase();
  if (METHODS.indexOf(method) < 0) return W(405, { error: 'method_not_allowed' });
  const secret = cleanSecret(env.CAIBOT_BRIDGE_SECRET);
  const base = String(env.CAIBOT_API_BASE || '').replace(/\/+$/, '');
  if (!secret || !base) return W(503, { error: 'car_not_configured' });
  const rest = p2rest('/car/api' + String(o.rest || ''));
  if (rest == null) return W(400, { error: 'bad_path' });
  const user = o.user;
  if (!user || !user.id) return W(401, { error: 'need_login' });
  let own = false;
  if (o.own) {
    if (env.CAIBOT_OWNER !== '1') return W(503, { error: 'bot_not_configured', message: '菜根機器人的擁有者功能尚未啟用（CAIBOT_OWNER）' });
    if (!isBotOwner(env, user)) return W(403, { error: 'not_owner', message: '此功能僅限機器人擁有者' });
    own = true;
  }
  if (!own && isOwnerRest(rest)) return W(403, { error: 'not_owner', message: '此功能僅限機器人擁有者' });

  let q = o.query;
  if (q == null) q = '';
  else if (typeof q === 'string') q = q.replace(/^\?/, '');
  else q = (q instanceof URLSearchParams ? q : new URLSearchParams(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]))).toString();
  const aq = asQuery(q ? '?' + q : '', own);
  if (aq.err) return W(400, aq.err);

  const plain = await identityOf(env, user);
  if (!own && !plain.dc && !plain.qq.length) return W(403, { error: 'need_identity' });
  const ident = own ? ownIdent(plain) : plain;

  let body = null, ct = o.contentType || null;
  if (o.body != null && method !== 'GET' && method !== 'HEAD') {
    if (typeof o.body === 'string') body = new TextEncoder().encode(o.body);
    else if (o.body instanceof ArrayBuffer) body = new Uint8Array(o.body);
    else if (ArrayBuffer.isView(o.body)) body = new Uint8Array(o.body.buffer, o.body.byteOffset, o.body.byteLength);
    else { body = new TextEncoder().encode(JSON.stringify(o.body)); ct = ct || 'application/json'; }
    if (body.byteLength > MAX_PROXY_BODY) return W(413, { error: 'too_large' });
    if (aq.asGid && !asBodyOk(body, aq.asGid)) return W(400, BAD_AS);
  }

  const pathq = '/api' + rest + aq.search;
  let up;
  try {
    up = await sendSigned(secret, base, { method, pathq, ident, ip: o.ip == null ? '' : String(o.ip), body, ct, timeout: o.timeout });
  } catch (e) {
    console.error('car call upstream', e && e.message);
    return W(isTimeout(e) ? 504 : 502, fetchFail(e));
  }
  const bad = await upstreamProblem(up, method);
  if (bad) return W(bad.status, bad.obj);
  if (method === 'HEAD' || up.status === 204 || up.status === 205) {
    try { if (up.body) await up.body.cancel(); } catch (e) {}
    return { status: up.status, json: null, text: '', from: 'bot' };
  }
  let txt, d;
  try { txt = await up.text(); } catch (e) { return W(isTimeout(e) ? 504 : 502, fetchFail(e)); }
  try { d = JSON.parse(txt); } catch (e) { return W(502, badUpstream(up.status)); }
  if (method === 'GET' && rest === '/car/me' && up.ok) {
    try {
      const names = await groupNames(env.DB, (d && Array.isArray(d.guilds) ? d.guilds : []).map(g => String(g && g.gid)));
      d = applyGroupNames(d, names);
      txt = JSON.stringify(d);
    } catch (e) {}
  }
  return { status: up.status, json: d, text: txt, from: 'bot' };
}

export async function handleCar(req, env, url) {
  const p = url.pathname;
  /* index.js 對 /car/ 沒有包 try：D1 暫時讀不到（查 session、查 QQ 身分、限流計數）或 body 讀到一半斷線時,
     例外會直接變成平台的錯誤頁 —— 沒有 CORS 標頭,前端只看到「連線失敗」,機器人則收到一頁 HTML。
     在這裡接住,回各自看得懂的 JSON。 */
  try {
    if (p === '/car/qqbind') return await qqBind(req, env, url);
    if (p === '/car/api' || p.startsWith('/car/api/')) return await proxy(req, env, url);
  } catch (e) {
    console.error('car error', e && (e.stack || e.message));
    if (p === '/car/qqbind') {
      return new Response(JSON.stringify({ ok: false, error: 'server_error' }), { status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    }
    return json(req, env, { error: 'server_error' }, 500);
  }
  return null;
}

/* ---------- 代理 ---------- */

async function proxy(req, env, url) {
  const out = (o, s) => json(req, env, o, s);
  if (req.method === 'OPTIONS') {
    const h = corsHeaders(req, env);
    h['access-control-allow-methods'] = METHODS.join(', ') + ', OPTIONS';
    h['access-control-allow-headers'] = 'Content-Type, X-Car-Link';   // X-Car-Link：QQ 個人連結開完整車隊頁（見下面 link）
    h['access-control-max-age'] = '86400';
    return new Response(null, { status: 204, headers: h });
  }
  if (METHODS.indexOf(req.method) < 0) return out({ error: 'method_not_allowed' }, 405);
  const secret = cleanSecret(env.CAIBOT_BRIDGE_SECRET);
  const base = String(env.CAIBOT_API_BASE || '').replace(/\/+$/, '');
  if (!secret || !base) return out({ error: 'car_not_configured' }, 503);

  const rest = p2rest(url.pathname);
  if (rest == null) return out({ error: 'bad_path' }, 400);
  // 擁有者 API 不經一般代理（只走 botadmin.js → carCall），簽章之前就擋，連機器人都碰不到
  if (isOwnerRest(rest)) return out({ error: 'not_owner', message: '此功能僅限機器人擁有者' }, 403);

  if (req.method !== 'GET' && req.method !== 'HEAD' && !originIsSite(req, env)) return out({ error: 'bad_origin' }, 403);
  if (crossSite(req, env, url)) return out({ error: 'bad_origin' }, 403);

  /* X-Car-Link：QQ 機器人私發的個人連結 token（carlink.js），不用站內帳號也能開完整車隊頁。
     有這個標頭就只認 token：身分＝linkIdent（只有那一個 QQ 群的那一個人，車隊角色仍由機器人判斷），
     不看 Cookie、永遠不是擁有者（as 一律拿掉），其餘 Origin／跨站／body 檢查照舊；token 壞掉或過期 → 401，不退回登入身分。
     沒有這個標頭：跟以前逐位元組相同。 */
  const linkTok = req.headers.get('X-Car-Link');
  let user = null, plain, setBy, dcLink = null, pigLink = null;
  if (linkTok != null) {
    const l = await verifyLink(secret, linkTok);
    pigLink = l;
    if (!l.ok) return out({ error: l.error, message: LINK_ERR[l.error] }, 401);
    if (!(await linkRateOk(env, l, LINK_PROXY_RATE))) return out({ error: 'too_many', message: '操作太頻繁，請等一分鐘再試' }, 429);
    plain = linkIdent(l);
    setBy = (l.k === 'dc' ? 'dc:' : 'qq:') + l.m;
    if (l.k === 'dc') dcLink = l;   // 小幫手設定頁：只准 /neko、只准 token 裡那個伺服器（讀完 body 後檢查）
    if (dcLink && rest !== '/neko') return out(DC_NO_ACCESS, 403);
    if (!dcLink && isNekoRest(rest)) dcLink = l;   // QQ 連結開設定頁：一樣只准 /neko、只准發出連結的那個群；車隊頁的其他路徑照舊
  } else {
    user = await currentUser(req, env);
    if (!user) return out({ error: 'need_login' }, 401);
  }
  /* as=<gid>：擁有者代管某個伺服器（車隊頁 carAs）。不是已啟用的擁有者就把 as 拿掉、照一般請求處理；
     是的話 ident 加 own:1，而且不要求綁 Discord／QQ（擁有者不一定是那個伺服器的成員）。個人連結：user 是 null → 一定不是擁有者。 */
  /* 名片／小豬／小遊戲那組（pig.html；carlink.js 的 pigKind）：對象永遠是本人，擁有者也不能代管，as 一律當成沒帶。
     GET 看 query 就知道；POST 要看 body —— 只有「已啟用的擁有者＋POST /neko＋帶了 as」才需要在這裡先讀，
     其他請求讀 body 的時機與順序照舊。太大的 body 留到下面原本的位置才回 413。 */
  const nekoRest = isNekoRest(rest), ownerOn = !!user && carOwnerOn(env, user);
  let pig = null, held = null;
  if (nekoRest && (req.method === 'GET' || req.method === 'HEAD')) pig = pigBody(req.method, url.search, null);
  else if (nekoRest && req.method === 'POST' && ownerOn && qSplit(url.search).some(p => qKey(p) === 'as')) {
    held = await readBody(req);
    if (!held.big) pig = pigBody('POST', url.search, held.buf);
  }
  const aq = asQuery(url.search, ownerOn && !(pig && pig.kind));
  if (aq.err) return out(aq.err, 400);
  const asGid = aq.asGid;
  if (user) { plain = await identityOf(env, user); setBy = user.id; }
  // 群名路由是 Worker 自己做的寫入，跟 as 無關：照舊要求身分、用一般 ident 問機器人
  if ((!asGid || rest === '/car/gname') && !plain.dc && !plain.qq.length) return out({ error: 'need_identity' }, 403);
  /* QQ 車隊的群名由 Worker 自己存（QQ 機器人拿不到群名稱），不轉給機器人（carnames.js）。
     個人連結也走這條：管理員身分一樣問機器人（/api/car/me 用 token 的 QQ 身分），只有機器人說是那個群的 admin 才寫得進去。 */
  if (rest === '/car/gname') return groupNameRoute(req, env, { ident: plain, setBy, secret, base, out });
  const ident = asGid ? ownIdent(plain) : plain;

  let body = null;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const got = held || await readBody(req);
    if (got.big) return out({ error: 'too_large' }, 413);
    body = got.buf;
    /* charset 不是 utf-8 的 body 不送：機器人會照宣告的 charset 解碼，跟這裡檢查時讀到的內容不一樣（carlink.js 的 bodyCharsetOk） */
    if (body.byteLength && !bodyCharsetOk(req.headers.get('Content-Type'))) return out({ error: 'bad_content_type', message: '資料格式不正確' }, 400);
  }
  if (asGid && !asBodyOk(body, asGid)) return out(BAD_AS, 400);
  if (dcLink && !dcScopeOk(dcLink, rest, req.method, url.search, body)) return out(DC_NO_ACCESS, 403);
  /* 名片／小豬／小遊戲那組：白名單、形狀檢查、限流（三種身分都過；別群的 gid 上面已經 403）。
     沒登記的動作、形狀不對、超過上限都在這裡回掉，不打到機器人；通過的寫入只留該動作的鍵、重新序列化再送。
     不是這組的 /neko 請求（pk 是 null）完全不經過這一段。 */
  if (nekoRest && !pig && req.method === 'POST') pig = pigBody('POST', url.search, body);
  const pk = pig ? pig.kind : null;
  if (pk) {
    if (rest !== '/neko') return out({ error: 'bad_path' }, 400);
    const who = user ? 'u:' + user.id : null;   // 個人連結已經過上面的 clkp；登入身分原本沒有任何上限
    if (who && !(await rateKeyOk(env, who, PIG_RATES.user))) return out(PIG_TOO_MANY, 429);
    if (pk === 'bad') return out({ error: 'bad_pig', message: PIG_BAD_ACT }, 400);
    if (req.method !== 'POST') {
      if (!pigQueryOk(url.search)) return out({ error: 'bad_query', message: '查詢參數不正確' }, 400);
    } else {
      const why = checkPig(pig.b) || (pigPostQueryOk(url.search, pig.b.gid) ? null : '查詢參數不正確');
      if (why) return out({ error: 'bad_pig', message: why }, 400);
      body = new TextEncoder().encode(JSON.stringify(pig.b)).buffer;
    }
    const lim = pk === 'write' ? PIG_RATES.write : pk === 'pic' ? PIG_RATES.pic : null;
    if (lim && !(await (who ? rateKeyOk(env, who, lim) : linkRateOk(env, pigLink, lim)))) return out(PIG_TOO_MANY, 429);
  }
  /* 個人連結經這條代理寫 /cmd、/signup：跟 /car/link/cmd、/car/link/signup 同一套檢查（換行、控制字元、白名單、時段格式），
     不然拿同一個 token 走 /car/api/* 就能繞過。檢查過的 body 重新序列化再送（signup 的 remove 會改成 cancel）。 */
  if (linkTok != null && body && (rest === '/cmd' || rest === '/signup')) {
    let b;
    try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); } catch (e) { return out({ error: 'bad_json', message: '資料格式不正確' }, 400); }
    const why = checkProxyBody(rest, b);
    if (why) return out({ error: rest === '/cmd' ? 'bad_cmd' : 'bad_signup', message: why }, 400);
    body = new TextEncoder().encode(JSON.stringify(b)).buffer;
  }

  /* as 模式的寫入：先寫稽核（started）再送；稽核寫不進去就整個不送（設計 0「先寫再做」）。
     讀取（GET／HEAD）不記，免得車隊頁每次輪詢都留一列。 */
  let auditId = null;
  const fin = async (status, error) => { if (auditId) await auditFinish(env.DB, auditId, { status, error }); };
  if (asGid && req.method !== 'GET' && req.method !== 'HEAD') {
    try {
      auditId = await auditStart(env.DB, {
        user_id: user.id, user_name: user.name, dc_id: user.discord_id, as_role: 'owner', bot: 'caigen', gid: asGid,
        action: 'car', key: req.method + ' ' + rest,
        after: body && body.byteLength ? new TextDecoder().decode(body) : undefined, ip: clientIp(req),
      });
    } catch (e) {
      console.error('car as audit', e && e.message);
      return out({ error: 'audit_failed', message: '操作紀錄寫不進去，這次沒有送出，請稍後再試' }, 500);
    }
  }

  const pathq = '/api' + rest + aq.search;
  // 全新的標頭：客戶端的 Cookie、X-Caibot-*、Authorization 一個都不帶過去（sendSigned 只放簽章與 Content-Type）
  let up;
  try {
    up = await sendSigned(secret, base, { method: req.method, pathq, ident, ip: clientIp(req), body, ct: req.headers.get('Content-Type') });
  } catch (e) {
    console.error('car proxy upstream', e && e.message);
    // 逾時：機器人可能已經做了，結果不確定；連不上：確定沒送到
    await fin(isTimeout(e) ? 'unknown' : 'fail', fetchFail(e).error);
    return out(fetchFail(e), isTimeout(e) ? 504 : 502);
  }
  // 機器人的回應原樣回給前端（狀態碼＋JSON body）,但不讓它的 Set-Cookie／轉址／非 JSON 內容穿過來
  // 機器人拒絕簽章／程式例外：確定沒做完，記 fail
  const bf = await botFault(up);
  if (bf) { await fin('fail', bf.obj.error); return out(bf.obj, bf.status); }
  const bad = await upstreamProblem(up, req.method);
  if (bad) {
    // 純文字 404＝機器人沒有這條路由，確定沒做；其他（轉址、通道錯誤頁）不知道機器人有沒有收到
    await fin(bad.status === 404 ? 'fail' : 'unknown', bad.obj.error);
    return out(bad.obj, bad.status);
  }
  const empty = req.method === 'HEAD' || up.status === 204 || up.status === 205;
  await fin(up.status < 400 ? 'ok' : 'fail', up.status < 400 ? null : 'http ' + up.status);
  const rh = new Headers(corsHeaders(req, env));
  for (const [k, v] of Object.entries(HARDEN)) rh.set(k, v);
  rh.set('content-type', 'application/json; charset=utf-8');
  rh.set('cache-control', 'no-store');
  // 車隊清單：把 QQ 車隊的群名填進去（管理員在網頁取的名字；沒取過的自動編號），其他欄位原樣
  if (req.method === 'GET' && rest === '/car/me' && up.ok) {
    // 讀 body 也在逾時範圍內：機器人送到一半卡住時這裡會拋錯,要照「逾時／連不上」回,不是漏成 500
    let txt;
    try { txt = await up.text(); } catch (e) { return out(fetchFail(e), isTimeout(e) ? 504 : 502); }
    try {
      const d = JSON.parse(txt);
      const names = await groupNames(env.DB, (d && Array.isArray(d.guilds) ? d.guilds : []).map(g => String(g && g.gid)));
      return new Response(JSON.stringify(applyGroupNames(d, names)), { status: up.status, headers: rh });
    } catch (e) { return new Response(txt, { status: up.status, headers: rh }); }
  }
  return new Response(empty ? null : up.body, { status: up.status, headers: rh });
}

/* POST /car/api/car/gname {gid, name}：車隊管理員幫 QQ 車隊取名（name 空字串＝清掉，回到自動編號）。
   管理員身分照樣問機器人（/api/car/me 的 role），Worker 不自己認定誰是管理員。 */
async function groupNameRoute(req, env, { ident, setBy, secret, base, out }) {
  if (req.method !== 'POST') return out({ error: 'method_not_allowed' }, 405);
  let b;
  try {
    if (Number(req.headers.get('Content-Length') || 0) > 4096) return out({ error: 'too_large' }, 413);
    const t = await req.text();
    if (t.length > 4096) return out({ error: 'too_large' }, 413);
    b = JSON.parse(t);
  } catch (e) { return out({ error: 'bad_json' }, 400); }
  const gid = String((b && b.gid) || '');
  if (!QQ_GID.test(gid)) return out({ error: 'not_qq', message: '只有 QQ 車隊需要在這裡設定群名' }, 400);
  const name = cleanGroupName(b && b.name);
  const pathq = '/api/car/me';
  const sigH = await bridgeHeaders(secret, { method: 'GET', pathq, ident: b64urlJson(ident), ip: clientIp(req), body: null });
  const h = new Headers(sigH);
  h.set('Accept', 'application/json');
  let me = null;
  try {
    const r = await fetch(base + pathq, { method: 'GET', headers: h, redirect: 'manual', signal: AbortSignal.timeout(PROXY_TIMEOUT) });
    if (!r.ok || !JSON_CT.test(r.headers.get('content-type') || '')) {
      try { if (r.body) await r.body.cancel(); } catch (e) {}
      if (r.status === 404) return out({ error: 'bot_not_updated', message: '車隊機器人尚未更新或不支援這個功能', upstream: 404 }, 404);
      return out(badUpstream(r.status), 502);
    }
    // JSON 壞掉是「回應格式不正確」,不要落到下面的 catch 被說成「連不上」
    const txt = await r.text();
    try { me = JSON.parse(txt); } catch (e) { return out(badUpstream(r.status), 502); }
  } catch (e) { return out(fetchFail(e), isTimeout(e) ? 504 : 502); }
  const g = (me && Array.isArray(me.guilds) ? me.guilds : []).find(x => x && String(x.gid) === gid);
  if (!g) return out({ error: 'not_member', message: '你不在這個車隊' }, 403);
  if (g.role !== 'admin') return out({ error: 'not_admin', message: '只有車隊管理員可以設定群名' }, 403);
  try { return out({ ok: true, name: await saveGroupName(env.DB, gid, name, setBy) }); }
  catch (e) { console.error('car gname save', e && e.message); return out({ error: 'save_failed', message: '群名存不進去，請稍後再試' }, 500); }
}

/* /car/api/<rest> → '/<rest>'（或 ''）。URL 解析時已經把 ../ 正規化掉了；
   這裡再擋百分比編碼（%2e%2e 之類）與其他奇怪字元,只放行固定字元集。 */
/* 讀 body：{ buf } 或 { big:true }（宣告或實際超過上限；宣告超過就不讀） */
async function readBody(req) {
  if (Number(req.headers.get('Content-Length') || 0) > MAX_PROXY_BODY) return { big: true };
  const buf = await req.arrayBuffer();
  return buf.byteLength > MAX_PROXY_BODY ? { big: true } : { buf };
}

function p2rest(pathname) {
  const rest = pathname.slice('/car/api'.length);
  if (!REST_OK.test(rest)) return null;
  if (rest && rest[0] !== '/') return null;
  if (/(^|\/)\.\.?(\/|$)/.test(rest) || rest.indexOf('//') >= 0) return null;
  return rest;
}

/* ---------- QQ 綁定（機器人 → Worker） ----------

   碼是使用者自己打在 QQ 群裡的（/网页 123456）,群裡每個人都看得到。所以：
   1. 碼一旦被機器人搶下就**絕不放回未使用**。任何失敗（含例外）都把碼作廢（failed）,
      網頁輪詢拿到 status:'fail' 後重新取碼。以前失敗會放回去讓本人重打 —— 同群旁觀者就能接手,
      把自己的 QQ 綁到受害者帳號,再用那個 QQ 重設受害者的密碼。
   2. 兩步確認。第一次送碼：先做完所有能先做的檢查,失敗就作廢；通過的話回一段**寫明要做什麼**
      的警告（註冊新帳號／綁到哪個網頁帳號／重設哪個帳號的密碼）＋一組新的 6 位確認碼。
      確認碼綁死在這個 QQ 身分 (g,m) 上,別人送了也沒用。同一個 QQ 再送確認碼才真正執行。
      → 攻擊者自己在網頁發碼、騙受害者在群裡打（釣魚）時,受害者會先看到「你正在重設帳號 X 的密碼,
        不是你本人操作請忽略」,而不是一步就把帳號交出去。
   3. 等確認期間如果有**另一個** QQ 也送了同一個主碼（旁觀者照抄）,整張碼作廢。
   4. 回覆一律不帶帳號名（帳號名是登入用的,貼在群裡等於幫人挑目標）；重設時只給遮罩過的提示。
   機器人那端不用改：一樣是 {code,g,m,name} 進、{ok,text} 出,確認碼也是 6 位數字。 */

const QQ_MEMBER_MAX = 5;      // 同一個 QQ 身分 15 分鐘內送錯碼的上限
const QQ_GROUP_MAX = 30;      // 同一個群 15 分鐘內送錯碼的上限
/* 全站送錯碼超過 QQ_ALL_HIGH 時不再全面封鎖（那等於 60 個 QQ 號就能關掉全站的 QQ 註冊）,
   只把「每群上限」收緊到 QQ_GROUP_MAX_HIGH —— 正在被拿來猜碼的群會先被擋,沒出事的群照常。 */
const QQ_ALL_HIGH = 300;
const QQ_GROUP_MAX_HIGH = 5;
const CONFIRM_TTL = 120;
const WIN = 15 * 60;

const cleanName = v => String(v || '').replace(/[ -​-‏‪-‮⁦-⁩]/g, '').trim().slice(0, 20);
const maskUser = u => {
  u = String(u || '');
  if (u.length <= 3) return (u[0] || '') + '**';
  return u.slice(0, 2) + '*'.repeat(Math.min(6, u.length - 3)) + u.slice(-1);
};

function confirmText(purpose, cc, extra) {
  const tail = '\n确认请在 2 分钟内由你本人发送：/网页 ' + cc;
  if (purpose === 'register') {
    return '【注意】你正在用这个 QQ 注册一个新的网页账号，注册后该账号会绑定这个 QQ（可用来进入车队页、重置密码）。'
      + '\n只有你本人刚在网页上点了「用 QQ 注册」才继续；如果是别人叫你发的，请忽略，不要发送下面的确认码。' + tail;
  }
  if (purpose === 'link') {
    return '【注意】你正在把这个 QQ 绑定到网页账号「' + (extra || '未命名') + '」。绑定后该网页账号可以用你的 QQ 身分进入车队，也能用这个 QQ 重置密码。'
      + '\n只有那是你本人的网页账号才继续；如果是别人叫你发的，请忽略，不要发送下面的确认码。' + tail;
  }
  return '【注意】你正在重置网页账号「' + (extra || '') + '」的密码。'
    + '\n只有你本人刚在网页上点了「忘记密码」才继续；如果是别人叫你发的，请忽略，对方就无法改你的密码。' + tail;
}

async function qqBind(req, env, url) {
  const res = (o, s) => new Response(JSON.stringify(o), {
    status: s || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
  if (req.method !== 'POST') return res({ ok: false, error: 'method_not_allowed' }, 405);
  const secret = cleanSecret(env.CAIBOT_BRIDGE_SECRET);
  if (!secret) return res({ ok: false, error: 'not_configured' }, 503);

  const declared = Number(req.headers.get('Content-Length') || 0);
  if (declared > 4096) return res({ ok: false, error: 'too_large' }, 413);
  const buf = await req.arrayBuffer();
  if (buf.byteLength > 4096) return res({ ok: false, error: 'too_large' }, 413);

  const v = await bridgeVerify(secret, req, url.pathname + url.search, buf);
  if (!v.ok) return res({ ok: false, error: 'bad_signature', why: v.why }, 401);
  if (v.ip !== 'bot' || v.ident !== '') return res({ ok: false, error: 'bad_signature', why: 'bad_direction' }, 401);
  if (!(await useBridgeNonce(env.DB, v.nonce))) return res({ ok: false, error: 'replay' }, 401);

  let b;
  try { b = JSON.parse(new TextDecoder().decode(buf)); } catch (e) { b = null; }
  if (!b || typeof b !== 'object') return res({ ok: false, error: 'bad_json' }, 400);
  const code = String(b.code == null ? '' : b.code).trim();
  const g = typeof b.g === 'string' ? b.g.trim() : '';
  const m = typeof b.m === 'string' ? b.m.trim() : '';
  const qqName = typeof b.name === 'string' ? cleanName(b.name.trim().slice(0, 64)) : '';
  if (!g || !m || g.length > 128 || m.length > 128) return res({ ok: false, error: 'bad_identity' }, 400);
  const mk = g + ':' + m;

  /* QQ 端自己解除綁定（例如 /网页 解绑）：只有這個 QQ 身分本人（機器人驗過發訊者）才能發動,
     把 (g,m) 從它綁著的網頁帳號拿掉,並讓該帳號所有 session 失效。
     被騙綁到別人帳號的受害者,不必登入那個帳號就能自己解開。 */
  if (b.action === 'unlink') {
    const owner = await qqOwner(env.DB, g, m);
    if (!owner) return res({ ok: true, text: '这个 QQ 目前没有绑定任何网页账号。' });
    await keepIds(env, owner.user_id);
    await unlinkQQMember(env.DB, g, m);
    try { await bumpSessionVer(env.DB, owner.user_id); } catch (e) { console.error('unlink bump', e && e.message); }
    return res({ ok: true, text: '已解除这个 QQ 与网页账号的绑定，该网页账号已在所有装置登出。' });
  }

  const fail = async (text) => {
    await addFail(env.DB, [['qqm', mk], ['qqg', g], ['qqall', '*']]);
    return res({ ok: false, text });
  };

  const [cm, cg, ca] = await Promise.all([
    failCount(env.DB, 'qqm', mk, WIN), failCount(env.DB, 'qqg', g, WIN), failCount(env.DB, 'qqall', '*', WIN)]);
  if (cm >= QQ_MEMBER_MAX || cg >= (ca >= QQ_ALL_HIGH ? QQ_GROUP_MAX_HIGH : QQ_GROUP_MAX)) {
    return res({ ok: false, text: '尝试次数过多，请 15 分钟后再试。' });
  }
  if (!/^\d{6}$/.test(code)) return fail('验证码格式不对，应为网页上显示的 6 位数字。');

  const nowS = Math.floor(Date.now() / 1000);
  const row = await qqCodeByCode(env.DB, code);
  if (!row || row.exp < nowS) return fail('验证码无效或已过期，请回到网页重新获取。');

  try {
    if (row.purpose === 'confirm') return await qqConfirm(env, row, g, m, qqName, res, fail);
    return await qqFirst(env, row, g, m, qqName, res, fail);
  } catch (e) {
    console.error('qqbind error', e && (e.stack || e.message));
    // 出錯也不放回：作廢,網頁輪詢會拿到 fail 重新取碼
    try {
      if (row.purpose === 'confirm') {
        let pl = {};
        try { pl = JSON.parse(row.payload_json || '{}'); } catch (e3) { pl = {}; }
        if (pl.parent) await finishQQCode(env.DB, pl.parent, { status: 'failed', reason: 'error' });
        await deleteQQCode(env.DB, row.code);
      } else {
        await finishQQCode(env.DB, row.code, { status: 'failed', reason: 'error' });
      }
    } catch (e2) { /* 盡力而為 */ }
    return res({ ok: false, text: '网站暂时出错，这组验证码已作废，请回到网页重新获取。' }, 500);
  }
}

/* 第一步：主碼 */
async function qqFirst(env, row, g, m, qqName, res, fail) {
  const code = row.code;
  let done = null;
  try { done = row.done_json ? JSON.parse(row.done_json) : null; } catch (e) { done = null; }

  if (done && done.status === 'await') {
    if (done.g === g && done.m === m) {
      // 同一個 QQ 重送（平台重推或本人多打一次）：把同一段確認訊息再回一次,不算失敗
      return res({ ok: true, text: confirmText(row.purpose, done.cc, done.x) });
    }
    // 別的 QQ 也送了同一個碼（群裡照抄）→ 整張作廢
    if (await swapQQCode(env.DB, code, row.done_json, { status: 'failed', reason: 'contested' })) {
      if (done.cc) await deleteQQCode(env.DB, done.cc);
    }
    return fail('这组验证码已被其他 QQ 使用，为了安全已作废。请本人回到网页重新获取。');
  }
  if (done) {
    if (done.status === 'done' && done.qq && done.qq.g === g && done.by === m) return res({ ok: true, text: '已经完成了，请回到网页查看。' });
    return fail('验证码无效或已过期，请回到网页重新获取。');
  }
  if (!(await claimQQCode(env.DB, code))) return fail('验证码无效或已过期，请回到网页重新获取。');

  const burn = async (reason, text) => {
    await finishQQCode(env.DB, code, { status: 'failed', reason });
    return fail(text);
  };
  let payload = {};
  try { payload = JSON.parse(row.payload_json || '{}'); } catch (e) { payload = {}; }

  let extra = '';
  if (row.purpose === 'register') {
    if (await qqOwner(env.DB, g, m)) {
      return burn('qq_taken', '这个 QQ 已经绑定了网站账号，请直接在网页登录；忘记密码可以用「忘记密码」。这组验证码已作废。');
    }
    if (!payload.username || await passwordByUsername(env.DB, payload.username)) {
      return burn('username_taken', '这个账号名刚刚被别人注册了，这组验证码已作废，请回网页换一个账号名。');
    }
  } else if (row.purpose === 'link') {
    const u = payload.uid ? await getUser(env.DB, payload.uid) : null;
    if (!u) return burn('no_user', '找不到要绑定的网站账号，这组验证码已作废，请回网页重新获取。');
    const owner = await qqOwner(env.DB, g, m);
    if (owner && owner.user_id !== u.id) {
      return burn('qq_taken', '这个 QQ 已经绑定了另一个网站账号，一个 QQ 只能绑一个账号。这组验证码已作废。');
    }
    if (owner) {
      // 已經綁在這個帳號上：只更新名字,沒有新增任何權限,不必再確認
      await linkQQ(env.DB, u.id, g, m, qqName);
      await finishQQCode(env.DB, code, { status: 'done', purpose: 'link', user_id: u.id, qq: { g, n: qqName }, by: m });
      return res({ ok: true, text: '这个 QQ 本来就绑定在这个网页账号上了。' });
    }
    extra = cleanName(u.name);
  } else if (row.purpose === 'reset') {
    const pw = payload.username ? await passwordByUsername(env.DB, payload.username) : null;
    const owner = await qqOwner(env.DB, g, m);
    /* 只接受「該帳號已綁定的 QQ 身分」—— 否則任何人都能拿自己的 QQ 重設別人的密碼。
       帳號不存在與沒綁這個 QQ 回同一句話,不透露帳號是否存在。 */
    if (!pw || !owner || owner.user_id !== pw.user_id) {
      return burn('not_linked', '这个 QQ 没有绑定该网站账号，无法重置密码。这组验证码已作废。');
    }
    extra = maskUser(pw.username);
  } else {
    return burn('error', '验证码无效或已过期，请回到网页重新获取。');
  }

  const c = await createQQCode(env.DB, 'confirm', { parent: code, g, m }, '', CONFIRM_TTL, 'cc');
  await awaitQQCode(env.DB, code, { status: 'await', g, m, n: qqName, cc: c.code, x: extra }, c.exp);
  return res({ ok: true, text: confirmText(row.purpose, c.code, extra) });
}

/* 第二步：確認碼（只認發給它的那個 QQ 身分） */
async function qqConfirm(env, crow, g, m, qqName, res, fail) {
  let pl = {};
  try { pl = JSON.parse(crow.payload_json || '{}'); } catch (e) { pl = {}; }
  // 不是發給你的確認碼：拒絕,但不作廢（別人照抄確認碼傷不到本人）
  if (pl.g !== g || pl.m !== m) return fail('这个确认码不是发给你的。');
  const prow = pl.parent ? await qqCodeByCode(env.DB, pl.parent) : null;
  let done = null;
  try { done = prow && prow.done_json ? JSON.parse(prow.done_json) : null; } catch (e) { done = null; }
  if (!prow || !done || done.status !== 'await' || done.cc !== crow.code || done.g !== g || done.m !== m) {
    await deleteQQCode(env.DB, crow.code);
    return fail('确认码无效或已过期，请回到网页重新获取验证码。');
  }
  // 搶下這一步（兩個確認請求同時到,只有一個會成功）
  if (!(await swapQQCode(env.DB, prow.code, prow.done_json, { status: 'processing' }))) {
    return fail('确认码无效或已过期，请回到网页重新获取验证码。');
  }
  await deleteQQCode(env.DB, crow.code);
  const code = prow.code;
  const burn = async (reason, text) => {
    await finishQQCode(env.DB, code, { status: 'failed', reason });
    return fail(text);
  };
  let payload = {};
  try { payload = JSON.parse(prow.payload_json || '{}'); } catch (e) { payload = {}; }
  const name = qqName || done.n || '';
  const qq = { g, n: name };

  if (prow.purpose === 'register') {
    const r = await createQQUser(env.DB, { username: payload.username, hash: payload.hash, name: name || payload.username, g, m, qqName: name, ip: prow.ip });
    if (r.limited) return burn('signup_limit', '这个网络今天建立的新账号太多，请明天再试或换一个网络。这组验证码已作废。');
    if (r.taken) {
      const again = await qqOwner(env.DB, g, m);
      return burn(again ? 'qq_taken' : 'username_taken', '注册没有完成（账号名或这个 QQ 刚被占用），这组验证码已作废，请回网页重新操作。');
    }
    await finishQQCode(env.DB, code, { status: 'done', purpose: 'register', user_id: r.id, username: payload.username, qq, by: m });
    return res({ ok: true, text: '注册完成！网页会自动登录。' });
  }
  if (prow.purpose === 'link') {
    const u = payload.uid ? await getUser(env.DB, payload.uid) : null;
    if (!u) return burn('no_user', '找不到要绑定的网站账号，这组验证码已作废。');
    const r = await linkQQ(env.DB, u.id, g, m, name);
    if (r.taken) return burn('qq_taken', '这个 QQ 已经绑定了另一个网站账号，一个 QQ 只能绑一个账号。');
    await finishQQCode(env.DB, code, { status: 'done', purpose: 'link', user_id: u.id, qq, by: m });
    return res({ ok: true, text: '绑定完成！' });
  }
  if (prow.purpose === 'reset') {
    const pw = payload.username ? await passwordByUsername(env.DB, payload.username) : null;
    const owner = await qqOwner(env.DB, g, m);
    if (!pw || !owner || owner.user_id !== pw.user_id) return burn('not_linked', '这个 QQ 没有绑定该网站账号，无法重置密码。');
    await finishQQCode(env.DB, code, { status: 'done', purpose: 'reset', user_id: pw.user_id, username: pw.username, rt_used: 0, qq, by: m });
    return res({ ok: true, text: '验证成功！请回到网页设置新密码（10 分钟内有效）。' });
  }
  return burn('error', '验证码无效或已过期，请回到网页重新获取。');
}
