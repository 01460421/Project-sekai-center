/* 車隊個人連結（QQ 群裡打 /sch → 機器人私發一條專屬網址 → 獨立網頁 /sch.html 報班、查班表）。
   不用站內登入：身分來自機器人簽的 token，Worker 驗過之後照代理（car.js）的方式簽 ident 轉給菜根機器人。

   token（請求標頭 X-Car-Link）＝ "<p>.<s>"
     p = base64url(JSON)，無 padding；JSON = {"v":1,"g":<group_openid>,"m":<member_openid>,"c":<車 1..10>,"e":<到期 unix 秒>,"n":<顯示名，可空>}
     s = base64url(HMAC-SHA256(key = cleanSecret(CAIBOT_BRIDGE_SECRET), msg = "carlink.v1." + p))，無 padding
   擋掉：格式不對、簽章不對（常數時間比較）、v≠1、g/m 不符 /^[A-Za-z0-9_\-]{1,100}$/、e 缺／已過、
         e 超過現在＋7 天、c 不是 1..10 的整數。

   只有下面這幾條路由（其他一律 404 JSON）：
     GET  /car/link/car/me                  → 機器人 /api/car/me（跟代理一樣補上 QQ 群名）
     GET  /car/link/state?gid=<gid>&car=<n> → 機器人 /api/state（query 原樣轉；只准 gid、car，各最多一次）
     POST /car/link/signup  JSON 物件        → 機器人 /api/signup（刪掉 body.uid 後重新序列化）
     POST /car/link/cmd     JSON 物件        → 機器人 /api/cmd（{gid,car,cmd}；同 signup 刪 uid）
   送給機器人的 ident：{v:1, uid:0, name:n, dc:null, dn:null, qq:[{g, m, n}]}
   —— 機器人據此把人認成車隊 qq_gid(g) 裡的 "qq_"+m，所有規則（只能報自己、開放報班、鎖定、截止、上限）都由機器人判斷，
      Worker 不加任何業務邏輯。
   安全：非 GET 要 originIsSite；所有請求都過 crossSite()；body 上限 16 KB；回應一律 JSON＋HARDEN；
         每個人（g+m）每分鐘 60 次（沿用 login_fail 表，kind 'clk'；D1 暫時壞掉時不擋，照常轉送）。 */

import { corsHeaders, originIsSite } from './cors.js';
import { cleanSecret, ctEq } from './bridge.js';
import { clientIp } from './accounts.js';
import { failCount, addFail } from './db.js';
import { HARDEN, crossSite, sendSigned, upstreamProblem, fetchFail, isTimeout } from './car.js';
import { groupNames, applyGroupNames } from './carnames.js';

export const LINK_MAX_BODY = 16 * 1024;
export const LINK_MAX_AHEAD = 7 * 86400;
export const LINK_RATE = { kind: 'clk', max: 60, win: 60 };
const ID_OK = /^[A-Za-z0-9_\-]{1,100}$/;
const TOKEN_OK = /^[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/;   // s 是 32 位元組 → 43 字元
const enc = new TextEncoder();

const ROUTES = {
  '/car/link/car/me': { method: 'GET', rest: '/car/me' },
  '/car/link/state': { method: 'GET', rest: '/state' },
  '/car/link/signup': { method: 'POST', rest: '/signup' },
  // 網頁上的各種排班功能：一條 QQ 文字指令 {gid, car, cmd}，機器人用同一套 qq_router 執行（白名單、管理員判斷都在機器人）
  '/car/link/cmd': { method: 'POST', rest: '/cmd' },
  // 唯讀：自己的身分（名字）與成員倍率名冊（機器人給一般成員的精簡版：沒有 uid、綜合力）
  '/car/link/me': { method: 'GET', rest: '/me' },
  '/car/link/members': { method: 'GET', rest: '/members' },
};

export const ERR = {
  link_missing: '缺少個人連結，請在 QQ 群裡打 /sch，按「網頁報班」取得你的專屬連結',
  link_bad: '個人連結無效，請在 QQ 群裡打 /sch 重新取得',
  link_expired: '個人連結已過期，請在 QQ 群裡打 /sch 重新取得',
};

function json(req, env, obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...HARDEN, ...corsHeaders(req, env) },
  });
}

const b64urlBytes = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const b64urlDecode = s => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/* s 的計算（測試與機器人對照用） */
export async function linkSig(secret, p) {
  const key = await crypto.subtle.importKey('raw', enc.encode(cleanSecret(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64urlBytes(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode('carlink.v1.' + p))));
}

/* 驗 token：回 { ok:true, g, m, c, e, n } 或 { ok:false, error } */
export async function verifyLink(secret, token, nowS) {
  const t = String(token == null ? '' : token).trim();
  if (!t) return { ok: false, error: 'link_missing' };
  if (!TOKEN_OK.test(t)) return { ok: false, error: 'link_bad' };
  const [p, s] = t.split('.');
  if (!ctEq(s, await linkSig(secret, p))) return { ok: false, error: 'link_bad' };
  let d;
  try { d = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b64urlDecode(p))); } catch (e) { return { ok: false, error: 'link_bad' }; }
  if (!d || typeof d !== 'object' || Array.isArray(d) || d.v !== 1) return { ok: false, error: 'link_bad' };
  if (typeof d.g !== 'string' || !ID_OK.test(d.g) || typeof d.m !== 'string' || !ID_OK.test(d.m)) return { ok: false, error: 'link_bad' };
  if (!Number.isInteger(d.c) || d.c < 1 || d.c > 10) return { ok: false, error: 'link_bad' };
  if (typeof d.e !== 'number' || !Number.isFinite(d.e)) return { ok: false, error: 'link_bad' };
  const now = nowS == null ? Math.floor(Date.now() / 1000) : nowS;
  if (d.e <= now) return { ok: false, error: 'link_expired' };
  if (d.e > now + LINK_MAX_AHEAD) return { ok: false, error: 'link_bad' };
  return { ok: true, g: d.g, m: d.m, c: d.c, e: d.e, n: typeof d.n === 'string' ? d.n : '' };
}

export const linkIdent = l => ({ v: 1, uid: 0, name: l.n, dc: null, dn: null, qq: [{ g: l.g, m: l.m, n: l.n }] });

/* state 的 query：只准 gid、car，各最多一次（同時出現兩個 gid 時，Worker 與機器人可能各取一個，乾脆擋掉） */
function stateQueryOk(search) {
  const pairs = search && search.length > 1 ? search.slice(1).split('&') : [];
  const seen = {};
  for (const pair of pairs) {
    const k = decodeURIComponentSafe(pair.split('=')[0]);
    if (k !== 'gid' && k !== 'car') return false;
    if (seen[k]) return false;
    seen[k] = 1;
  }
  return true;
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch (e) { return s; } }

/* rate 預設 LINK_RATE；車隊頁代理（car.js 的 X-Car-Link）用自己的桶 LINK_PROXY_RATE —— 完整車隊頁一次會打好幾個請求（多車 /state、標籤、成員、輪詢） */
export const LINK_PROXY_RATE = { kind: 'clkp', max: 120, win: 60 };
export async function rateOk(env, l, rate) {
  const R = rate || LINK_RATE;
  if (!env.DB) return true;
  try {
    const d = await crypto.subtle.digest('SHA-256', enc.encode(l.g + '\n' + l.m));
    const k = [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
    if ((await failCount(env.DB, R.kind, k, R.win)) >= R.max) return false;
    await addFail(env.DB, [[R.kind, k]]);
  } catch (e) { console.error('carlink rate', e && e.message); }
  return true;
}

export async function handleCarLink(req, env, url) {
  try { return await route(req, env, url); }
  catch (e) {
    console.error('carlink error', e && (e.stack || e.message));
    return json(req, env, { error: 'server_error', message: '伺服器發生錯誤，請稍後再試' }, 500);
  }
}

async function route(req, env, url) {
  const out = (o, s) => json(req, env, o, s);
  if (req.method === 'OPTIONS') {
    const h = corsHeaders(req, env);
    h['access-control-allow-methods'] = 'GET, POST, OPTIONS';
    h['access-control-allow-headers'] = 'Content-Type, X-Car-Link';
    h['access-control-max-age'] = '86400';
    return new Response(null, { status: 204, headers: h });
  }
  const r = ROUTES[url.pathname];
  if (!r || r.method !== req.method) return out({ error: 'not_found', message: '找不到這個功能' }, 404);
  if (req.method !== 'GET' && !originIsSite(req, env)) return out({ error: 'bad_origin', message: '請從本站的報班網頁操作' }, 403);
  if (crossSite(req, env, url)) return out({ error: 'bad_origin', message: '請從本站的報班網頁操作' }, 403);

  const secret = cleanSecret(env.CAIBOT_BRIDGE_SECRET);
  const base = String(env.CAIBOT_API_BASE || '').replace(/\/+$/, '');
  if (!secret || !base) return out({ error: 'car_not_configured', message: '車隊功能尚未設定' }, 503);

  const l = await verifyLink(secret, req.headers.get('X-Car-Link'));
  if (!l.ok) return out({ error: l.error, message: ERR[l.error] }, 401);
  if (!(await rateOk(env, l))) return out({ error: 'too_many', message: '操作太頻繁，請等一分鐘再試' }, 429);

  let search = '';
  if (r.rest === '/state' || r.rest === '/me' || r.rest === '/members') {
    if (!stateQueryOk(url.search)) return out({ error: 'bad_query', message: '查詢參數不正確（只接受 gid 與 car）' }, 400);
    search = url.search && url.search.length > 1 ? url.search : '';
  }

  let body = null, ct = null;
  if (req.method === 'POST') {
    if (Number(req.headers.get('Content-Length') || 0) > LINK_MAX_BODY) return out({ error: 'too_large', message: '資料太大' }, 413);
    const buf = await req.arrayBuffer();
    if (buf.byteLength > LINK_MAX_BODY) return out({ error: 'too_large', message: '資料太大' }, 413);
    let b;
    try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf)); } catch (e) { return out({ error: 'bad_json', message: '資料格式不正確' }, 400); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return out({ error: 'bad_json', message: '資料格式不正確' }, 400);
    delete b.uid;   // 身分只看 token，客戶端不能指定別人
    body = enc.encode(JSON.stringify(b));
    ct = 'application/json';
  }

  const pathq = '/api' + r.rest + search;
  let up;
  try {
    up = await sendSigned(secret, base, { method: req.method, pathq, ident: linkIdent(l), ip: clientIp(req), body, ct });
  } catch (e) {
    console.error('carlink upstream', e && e.message);
    return out(fetchFail(e), isTimeout(e) ? 504 : 502);
  }
  const bad = await upstreamProblem(up, req.method);
  if (bad) return out(bad.obj, bad.status);
  const rh = new Headers(corsHeaders(req, env));
  for (const [k, v] of Object.entries(HARDEN)) rh.set(k, v);
  rh.set('content-type', 'application/json; charset=utf-8');
  rh.set('cache-control', 'no-store');
  if (up.status === 204 || up.status === 205) {
    try { if (up.body) await up.body.cancel(); } catch (e) {}
    return new Response(null, { status: up.status, headers: rh });
  }
  // 車隊清單補上 QQ 群名（同代理 /car/api/car/me：QQ 機器人拿不到群名，名字存在 Worker 的 D1）
  if (r.rest === '/car/me' && up.ok) {
    let txt;
    try { txt = await up.text(); } catch (e) { return out(fetchFail(e), isTimeout(e) ? 504 : 502); }
    try {
      const d = JSON.parse(txt);
      const names = await groupNames(env.DB, (d && Array.isArray(d.guilds) ? d.guilds : []).map(g => String(g && g.gid)));
      return new Response(JSON.stringify(applyGroupNames(d, names)), { status: up.status, headers: rh });
    } catch (e) { return new Response(txt, { status: up.status, headers: rh }); }
  }
  return new Response(up.body, { status: up.status, headers: rh });
}

