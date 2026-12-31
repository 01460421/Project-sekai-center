/* 車隊個人連結（QQ 群裡打 /sch → 機器人私發一條專屬網址 → 獨立網頁 /sch.html 報班、查班表）。
   不用站內登入：身分來自機器人簽的 token，Worker 驗過之後照代理（car.js）的方式簽 ident 轉給菜根機器人。

   token（請求標頭 X-Car-Link）＝ "<p>.<s>"
     p = base64url(JSON)，無 padding；JSON = {"v":1,"g":<group_openid>,"m":<member_openid>,"c":<車 1..10>,"e":<到期 unix 秒>,"n":<顯示名，可空>}
     s = base64url(HMAC-SHA256(key = cleanSecret(CAIBOT_BRIDGE_SECRET), msg = "carlink.v1." + p))，無 padding
         Discord 小幫手的設定頁連結（/helper.html）多一個 "k":"dc"：g＝伺服器 ID、m＝使用者 ID，都是 5～25 位數字。
         這種 token 只能經 /car/api/neko（car.js 代理）用在 g 那一個伺服器，下面的 /car/link/* 與其他代理路徑一律 403。
         沒有 k ＝ QQ（格式與行為不變）。
   擋掉：格式不對、簽章不對（常數時間比較）、v≠1、g/m 不符 /^[A-Za-z0-9_\-]{1,100}$/、e 缺／已過、
         e 超過現在＋7 天、c 不是 1..10 的整數。

   只有下面這幾條路由（其他一律 404 JSON）：
     GET  /car/link/car/me                  → 機器人 /api/car/me（跟代理一樣補上 QQ 群名）
     GET  /car/link/state?gid=<gid>&car=<n> → 機器人 /api/state（query 原樣轉；只准 gid、car，各最多一次）
     POST /car/link/signup  JSON 物件        → 機器人 /api/signup（刪掉 body.uid 後重新序列化）
     POST /car/link/cmd     JSON 物件        → 機器人 /api/cmd（{gid,car,cmd}；同 signup 刪 uid）
     POST /car/link/borrow  JSON 物件        → 機器人 /api/borrow（借用群：{gid, action, ...}；同 signup 刪 uid，不用帶 car）
   送給機器人的 ident：{v:1, uid:0, name:n, dc:null, dn:null, qq:[{g, m, n}]}
   —— 機器人據此把人認成車隊 qq_gid(g) 裡的 "qq_"+m，所有規則（只能報自己、開放報班、鎖定、截止、上限）都由機器人判斷，
      Worker 不加任何業務邏輯。
   body 先在 Worker 擋一次明顯不對的形狀（機器人那邊照樣會再判斷；這裡只看型別／格式，不看任何排班規則）：
     signup：gid 字串（同 ID 格式）、car 整數 1..10（跟 token 的 c 同範圍）、date YYYY-MM-DD（真的有這天）、
             hours 1..24 個、不重複，每個是整數 0..23 或 "HH:MM"（HH 00..24、MM 00..59，機器人的格式是 "20:00"，跨日列有 "24:00"）、
             action 'add'｜'cancel'（'remove' 視同 'cancel'，轉給機器人前改成 'cancel'）、role 可省略或 'pusher'｜'s6'｜'runner'。
     cmd：gid、car 同上；cmd 字串 1..200 字、不能有控制字元／換行／零寬或方向控制字元，
          第一個字（去掉開頭的 / 或 ／）要在機器人的白名單 CMD_ALLOW 裡。不合 → 400 {error:'bad_signup'|'bad_cmd', message}。
     borrow：action 只能是 info／apply／cancel／list／revoke，各動作只留自己的欄位（其他鍵直接丟掉），字串不能有控制字元，
          apply 的欄位型別／長度照合約（checkBorrow），不合 → 400 {error:'bad_borrow', message}。名額、先來後到、管理員都由機器人判斷。
   安全：非 GET 要 originIsSite；所有請求都過 crossSite()；body 上限 16 KB；回應一律 JSON＋HARDEN；
         每個人（g+m）每分鐘 60 次（沿用 login_fail 表，kind 'clk'；D1 暫時壞掉時不擋，照常轉送）。 */

import { corsHeaders, originIsSite } from './cors.js';
import { cleanSecret, ctEq } from './bridge.js';
import { clientIp } from './accounts.js';
import { HARDEN, crossSite, sendSigned, botFault, upstreamProblem, fetchFail, isTimeout } from './car.js';
import { groupNames, applyGroupNames } from './carnames.js';

export const LINK_MAX_BODY = 16 * 1024;
export const LINK_MAX_AHEAD = 7 * 86400;
export const LINK_RATE = { kind: 'clk', max: 60, win: 60 };
const ID_OK = /^[A-Za-z0-9_\-]{1,100}$/;
const DC_ID = /^[0-9]{5,25}$/;
const TOKEN_OK = /^[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/;   // s 是 32 位元組 → 43 字元
const enc = new TextEncoder();

const ROUTES = {
  '/car/link/car/me': { method: 'GET', rest: '/car/me' },
  '/car/link/state': { method: 'GET', rest: '/state' },
  '/car/link/signup': { method: 'POST', rest: '/signup' },
  // 網頁上的各種排班功能：一條 QQ 文字指令 {gid, car, cmd}，機器人用同一套 qq_router 執行（白名單、管理員判斷都在機器人）
  '/car/link/cmd': { method: 'POST', rest: '/cmd' },
  // 借用群（一期＝一個活動，每期最多兩組，先來先核准、滿了排候補）：申請、查名額、我的申請、取消；管理員看名單、撤銷
  '/car/link/borrow': { method: 'POST', rest: '/borrow' },
  // 唯讀：自己的身分（名字）與成員倍率名冊（機器人給一般成員的精簡版：沒有 uid、綜合力）
  '/car/link/me': { method: 'GET', rest: '/me' },
  '/car/link/members': { method: 'GET', rest: '/members' },
};

/* 機器人 /api/cmd 的白名單（成員＋管理員；管理員判斷仍在機器人） */
export const CMD_ALLOW = ['h', 's', 'd', '外援', '砍', 'x', 'r', '缺', '班表', '我的班表', '时数', '排班规则', '登记', '砍跑',
  '开班', '关班', '确认', '锁班', '解锁', '代报', '报跑', '锁报班', '开放报班', '不锁班', '恢复锁班'];
export const CMD_MAX = 200;
export const SIGNUP_ROLES = ['pusher', 's6', 'runner'];
// C0／DEL／C1 控制字元、零寬字元、方向控制、行／段分隔、BOM
const CMD_BAD_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]/;
const DATE_OK = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_OK = /^(\d{2}):(\d{2})$/;

function dateOk(v) {
  if (typeof v !== 'string') return false;
  const m = DATE_OK.exec(v);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}
function hourOk(h) {
  if (typeof h === 'number') return Number.isInteger(h) && h >= 0 && h <= 23;
  if (typeof h !== 'string') return false;
  const m = HHMM_OK.exec(h);
  return !!m && +m[1] <= 24 && +m[2] <= 59 && !(+m[1] === 24 && +m[2] !== 0);
}
const carOk = c => Number.isInteger(c) && c >= 1 && c <= 10;
const gidOk = g => typeof g === 'string' && ID_OK.test(g);

/* 回 null（可以送）或錯誤訊息（繁中）；signup 的 action 'remove' 會就地改成 'cancel' */
export function checkSignup(b) {
  if (!gidOk(b.gid)) return '車隊代號（gid）格式不正確';
  if (!carOk(b.car)) return '車號（car）必須是 1 到 10 的整數';
  if (!dateOk(b.date)) return '日期（date）格式須為 YYYY-MM-DD';
  if (!Array.isArray(b.hours) || b.hours.length < 1 || b.hours.length > 24) return '時段（hours）必須是 1 到 24 個';
  const seen = {};
  for (const h of b.hours) {
    if (!hourOk(h)) return '時段（hours）格式不正確：只接受 0 到 23 的整數或「20:00」這種寫法';
    const k = typeof h + ':' + h;
    if (seen[k]) return '時段（hours）有重複';
    seen[k] = 1;
  }
  if (b.action === 'remove') b.action = 'cancel';
  if (b.action !== 'add' && b.action !== 'cancel') return '動作（action）只能是 add 或 remove';
  if (b.role !== undefined && SIGNUP_ROLES.indexOf(b.role) < 0) return '身分（role）只能是 ' + SIGNUP_ROLES.join('、');
  return null;
}
/* 完整車隊頁經 /car/api/* 代理、帶 X-Car-Link 的寫入（car.js proxy）：跟 /car/link/* 同一套檢查，不能繞過。
   /cmd 照 checkCmd；/signup 照 checkSignup，但車號可到 99（完整車隊頁最多 99 台），
   另外允許完整車隊頁會帶的 uid（管理員代報，是不是管理員由機器人判斷）與 multi（單開／雙開／三開）。
   回 null（可以送）或錯誤訊息（繁中）。其他路徑不檢查（回 null）。 */
const PROXY_MULTI = ['', '單開', '雙開', '三開', '单开', '双开', '三开'];
export function checkProxyBody(rest, b) {
  if (rest !== '/cmd' && rest !== '/signup') return null;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return '資料格式不正確';
  if (rest === '/cmd') return checkCmd(b);
  const car = b.car;
  const why = checkSignup(Object.assign({}, b, { car: Number.isInteger(car) && car >= 1 && car <= 99 ? 1 : car }));
  if (why) return why;
  if (b.action === 'remove') b.action = 'cancel';
  if (b.uid !== undefined && b.uid !== null) {
    const u = b.uid;
    if (!((typeof u === 'number' && Number.isInteger(u) && u >= 0) || (typeof u === 'string' && u.length <= 64 && !CMD_BAD_CHARS.test(u)))) return '成員（uid）格式不正確';
  }
  if (b.multi !== undefined && PROXY_MULTI.indexOf(b.multi) < 0) return '開數（multi）只能是 單開、雙開、三開';
  return null;
}
export function checkCmd(b) {
  if (!gidOk(b.gid)) return '車隊代號（gid）格式不正確';
  if (!carOk(b.car)) return '車號（car）必須是 1 到 10 的整數';
  const c = b.cmd;
  if (typeof c !== 'string' || !c.trim()) return '指令是空的';
  if (c.length > CMD_MAX) return '指令太長（最多 ' + CMD_MAX + ' 字）';
  if (CMD_BAD_CHARS.test(c)) return '指令裡不能有換行、定位字元或其他看不見的控制字元';
  const head = c.trim().replace(/^[\/／]/, '').split(/\s/)[0].toLowerCase();
  if (CMD_ALLOW.indexOf(head) < 0) return '網頁不能送這個指令：' + (head ? head.slice(0, 20) : '（空白）');
  return null;
}

/* 借用群 /car/link/borrow 的 body 檢查。回 null（可以送）或錯誤訊息（繁中、短）。
   會就地整理 b：只留該動作用得到的鍵、字串去頭尾空白。car 可省略（借用不分車；有帶就要是 1..10）。 */
export const BORROW_ACTIONS = ['info', 'apply', 'cancel', 'list', 'revoke'];
export const BORROW_TYPES = ['run', 'private', 'support'];
export const BORROW_PLATFORMS = ['qq', 'discord'];
export const BORROW_FEATURES = ['signup', 'schedule', 'call', 'room', 'sheet'];
const BORROW_KEYS = {
  info: [], list: ['event_id'], cancel: ['id'], revoke: ['id', 'reason'],
  apply: ['event_id', 'team', 'type', 'platform', 'group_no', 'cars', 'people', 'features', 'note', 'agree'],
};
const BID_OK = /^[A-Za-z0-9_\-]{1,40}$/;
const bidOk = v => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1e12) || (typeof v === 'string' && BID_OK.test(v));
const intIn = (v, a, z) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= z;
function textOk(v, min, max) {
  return typeof v === 'string' && v.trim().length >= min && v.length <= max && !CMD_BAD_CHARS.test(v);
}
export function checkBorrow(b) {
  if (!gidOk(b.gid)) return '車隊代號（gid）格式不正確';
  if (b.car !== undefined && !carOk(b.car)) return '車號（car）必須是 1 到 10 的整數';
  const a = b.action;
  if (typeof a !== 'string' || BORROW_ACTIONS.indexOf(a) < 0) return '動作（action）不正確';
  const keep = ['gid', 'action'].concat(b.car !== undefined ? ['car'] : [], BORROW_KEYS[a]);
  for (const k of Object.keys(b)) if (keep.indexOf(k) < 0) delete b[k];
  for (const k of Object.keys(b)) if (typeof b[k] === 'string' && k !== 'gid' && k !== 'action') b[k] = b[k].trim();
  if (a === 'list') {
    if (b.event_id !== undefined && b.event_id !== null && b.event_id !== '' && !bidOk(b.event_id)) return '活動代號格式不正確';
    return null;
  }
  if (a === 'cancel' || a === 'revoke') {
    if (!bidOk(b.id)) return '申請編號格式不正確';
    if (a === 'revoke' && !textOk(b.reason, 1, 100)) return '撤銷原因要填 1 到 100 字，不能有換行或控制字元';
    return null;
  }
  if (a === 'apply') {
    if (!bidOk(b.event_id)) return '請選擇活動';
    if (!textOk(b.team, 1, 30)) return '車隊名稱要填 1 到 30 字，不能有換行或控制字元';
    if (BORROW_TYPES.indexOf(b.type) < 0) return '類型只能是共跑群、私車或外援';
    if (BORROW_PLATFORMS.indexOf(b.platform) < 0) return '平台只能是 QQ 群或 Discord';
    if (b.platform === 'qq') { if (typeof b.group_no !== 'string' || !/^\d{5,12}$/.test(b.group_no)) return 'QQ 群號要是 5 到 12 位數字'; }
    else if (!textOk(b.group_no, 1, 40)) return 'Discord 伺服器 ID 要填 1 到 40 字';
    if (!intIn(b.cars, 1, 9)) return '車數要是 1 到 9';
    if (!intIn(b.people, 1, 200)) return '人數要是 1 到 200';
    const f = b.features === undefined ? [] : b.features;
    if (!Array.isArray(f) || f.length > BORROW_FEATURES.length) return '功能（features）格式不正確';
    const seen = {};
    for (const x of f) {
      if (typeof x !== 'string' || BORROW_FEATURES.indexOf(x) < 0) return '功能只能選報班、排班、喊班、改房號、試算表同步';
      if (seen[x]) return '功能有重複';
      seen[x] = 1;
    }
    b.features = f;
    if (b.note === undefined || b.note === null) b.note = '';
    if (typeof b.note !== 'string' || b.note.length > 200 || CMD_BAD_CHARS.test(b.note)) return '備註最多 200 字，不能有換行或控制字元';
    if (b.agree !== true) return '要先勾選同意借用規範';
    return null;
  }
  return null;   // info：只剩 gid、action（、car）
}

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

/* 驗 token：回 { ok:true, g, m, c, e, n, k }（k：'' ＝ QQ、'dc' ＝ Discord 設定頁）或 { ok:false, error } */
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
  if (d.k !== undefined && d.k !== 'dc') return { ok: false, error: 'link_bad' };
  if (d.k === 'dc' && !(DC_ID.test(d.g) && DC_ID.test(d.m))) return { ok: false, error: 'link_bad' };
  if (!Number.isInteger(d.c) || d.c < 1 || d.c > 10) return { ok: false, error: 'link_bad' };
  if (typeof d.e !== 'number' || !Number.isFinite(d.e)) return { ok: false, error: 'link_bad' };
  const now = nowS == null ? Math.floor(Date.now() / 1000) : nowS;
  if (d.e <= now) return { ok: false, error: 'link_expired' };
  if (d.e > now + LINK_MAX_AHEAD) return { ok: false, error: 'link_bad' };
  return { ok: true, g: d.g, m: d.m, c: d.c, e: d.e, n: typeof d.n === 'string' ? d.n : '', k: d.k || '' };
}

export const linkIdent = l => (l.k === 'dc'
  ? { v: 1, uid: 0, name: l.n, dc: l.m, dn: l.n, qq: [], dcg: l.g }   // dcg＝這條連結只能用在這個伺服器
  : { v: 1, uid: 0, name: l.n, dc: null, dn: null, qq: [{ g: l.g, m: l.m, n: l.n }] });

/* 這條連結在機器人那邊是哪個車隊：Discord 就是伺服器編號，QQ 群是 qqg_＋群 openid */
export const linkGid = l => (l.k === 'dc' ? l.g : 'qqg_' + l.g);
/* 代理路徑是不是小幫手設定頁那一支（含 /neko/…、大小寫與 %6eko 這種寫法）：QQ 連結走這支時一定要過下面的範圍檢查 */
export const isNekoRest = rest => /^\/+neko(?![\w-])/i.test(decodeURIComponentSafe(rest));
/* 設定頁連結的範圍：只有 /neko，而且 query 與 body 的 gid 都必須就是 token 裡的伺服器（QQ 是那個群）。
   鍵名解碼後再比（%67id 也算 gid）；gid 重複帶、沒帶、body 看不懂都不放行。回 true（可以送）。 */
export const DC_NO_ACCESS = { error: 'no_access', message: '這個連結只能用來設定發出連結的伺服器' };
export function dcScopeOk(l, rest, method, search, bodyBuf) {
  if (rest !== '/neko' || (method !== 'GET' && method !== 'POST')) return false;
  const vals = [];
  for (const pair of (search && search.length > 1 ? search.slice(1).split('&') : [])) {
    const i = pair.indexOf('='), k = decodeURIComponentSafe(i < 0 ? pair : pair.slice(0, i));
    if (k === 'target_gid') return false;
    if (k === 'gid') vals.push(i < 0 ? '' : decodeURIComponentSafe(pair.slice(i + 1)));
  }
  const own = linkGid(l);
  if (vals.length !== 1 || vals[0] !== own) return false;
  if (method === 'GET') return true;
  let b;
  try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bodyBuf)); } catch (e) { return false; }
  return !!b && typeof b === 'object' && !Array.isArray(b) && b.gid === own && !Object.prototype.hasOwnProperty.call(b, 'target_gid');
}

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
export async function rateOk(env, l, rate) { return rateKeyOk(env, l.g + '\n' + l.m, rate); }
/* 直接給鍵的版本（登入身分用 'u:<站內帳號 id>'）；D1 壞掉時一樣不擋 */
export async function rateKeyOk(env, key, rate) {
  const R = rate || LINK_RATE;
  if (!env.DB) return true;
  try {
    const d = await crypto.subtle.digest('SHA-256', enc.encode(String(key)));
    const k = [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
    /* 數與寫是同一句：分成兩句的話，同時送出的請求都在別人寫入之前數到 0，上限形同沒有。
       只有確定「沒寫進去」（changes 是 0）才擋；D1 出錯照檔頭的設計放行。 */
    const t = Math.floor(Date.now() / 1000);
    const w = await env.DB.prepare('INSERT INTO login_fail (kind, k, at) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM login_fail WHERE kind=? AND k=? AND at>=?) < ?')
      .bind(R.kind, k, t, R.kind, k, t - R.win, R.max).run();
    if (w && w.meta && w.meta.changes === 0) return false;
    // 舊列偶爾清一次就夠（登入那條路的 addFail 每次都會清），不必每個請求多兩句寫入
    if (Math.random() < 0.05) await env.DB.prepare("DELETE FROM login_fail WHERE at < ? AND kind <> 'okip'").bind(t - 86400).run();
  } catch (e) { console.error('carlink rate', e && e.message); }
  return true;
}

/* ---------- 名片／小豬／小遊戲（pig.html）：/car/api/neko 上這次新增的 part 與 action ----------
   只有 car.js 的代理用；/car/link/* 不收這組。這裡只看「是不是登記過的動作、形狀對不對」，
   誰能做、次數、冷卻、飼料上限全部在機器人。其他 /neko 請求（設定頁）不經過這幾支。 */
export const PIG_PARTS = ['card', 'farm', 'farm_top', 'game', 'hours', 'ics'];
export const PIG_ACTS = ['farm_act', 'farm_name', 'game_start', 'game_end', 'game_draw', 'farm_cfg'];
export const PIG_RATES = {
  write: { kind: 'pgw', max: 20, win: 60 },    // 寫入：每人每分鐘
  pic: { kind: 'pgc', max: 6, win: 600 },      // 名片圖：每人每 10 分鐘
  user: { kind: 'pgu', max: 120, win: 60 },    // 登入身分這組請求的總量（個人連結已有 clkp）
};
export const PIG_TOO_MANY = { error: 'too_many', message: '操作太頻繁，請等一下再試' };
export const PIG_BAD_ACT = '網頁不能送這個動作';
const PIG_PREFIX = /^(farm|game|card)_/;
const PIG_GID = /^(?:\d{5,25}|qqg_[A-Za-z0-9_-]{4,120})$/;   // 同 botadm-core 的 GID_DC／GID_QQ
const PIG_WORD = /^[a-z][a-z0-9_]{0,23}$/;
const PIG_RID = /^[A-Za-z0-9_-]{8,24}$/;
const PIG_ROUND = /^[A-Za-z0-9_-]{8,64}$/;
const PIG_BG = /^[a-z]{0,12}$/;
const PIG_NAME_BAD = /[<>@`]/;
const PIG_KEYS = {
  farm_act: ['act', 'rid'], farm_name: ['name'], game_start: ['game', 'rid'], game_draw: ['game', 'rid'],
  game_end: ['round', 'score'], farm_cfg: ['farm', 'game', 'card'],
};
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/* 比對用：去頭尾空白與看不見的字、轉小寫。只拿來「認出這是小豬那組」，放不放行另外用原字串嚴格比 */
const pigNorm = v => String(v).replace(/[\s\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u2064\uFEFF]+/g, '').toLowerCase();
function pigPairs(search) {
  const out = [];
  for (const pair of (search && search.length > 1 ? search.slice(1).split('&') : [])) {
    const i = pair.indexOf('=');
    out.push([decodeURIComponentSafe(i < 0 ? pair : pair.slice(0, i)), i < 0 ? '' : decodeURIComponentSafe(pair.slice(i + 1))]);
  }
  return out;
}

/* 這個請求歸不歸這組：'read'｜'pic'｜'write'｜'bad'｜null（null＝照舊，不碰）。
   GET（HEAD 視同 GET）：query 有 part（鍵名解碼後再比，%70art 也算）而且值在 PIG_PARTS；part=card 又帶 img → 'pic'。
   POST：action 在 PIG_ACTS、或 action 是 me 而且帶了 card_bg → 'write'；
         action 長得像這組（farm_／game_／card_ 開頭）但沒登記 → 'bad'（白名單：不轉給機器人）。 */
export function pigKind(method, search, bodyObj) {
  if (method === 'GET' || method === 'HEAD') {
    /* 認的時候把 ; 也當分隔（舊版的 Python／yarl 會把 a=1;part=card 拆成兩個鍵）；放行用的 pigQueryOk 只拆 &，
       所以帶 ; 的一律過不了檢查、回 400，不會原樣送到機器人。 */
    const pairs = pigPairs(String(search || '').replace(/;/g, '&'));
    const parts = pairs.filter(p => pigNorm(p[0]) === 'part').map(p => pigNorm(p[1]));
    if (!parts.some(v => PIG_PARTS.indexOf(v) >= 0)) return null;
    return parts.indexOf('card') >= 0 && pairs.some(p => pigNorm(p[0]) === 'img') ? 'pic' : 'read';
  }
  if (method !== 'POST') return null;
  const b = bodyObj;
  if (!b || typeof b !== 'object' || Array.isArray(b) || typeof b.action !== 'string') return null;
  const a = pigNorm(b.action);
  if (PIG_ACTS.indexOf(a) >= 0) return b.action === a ? 'write' : 'bad';
  if (a === 'me' && own(b, 'card_bg')) return b.action === a ? 'write' : 'bad';
  if (PIG_PREFIX.test(a)) return 'bad';
  return null;
}
/* car.js 用：把 POST 的 body 讀成物件再問 pigKind。回 { kind, b }。
   JS 讀不懂、但 Python 的 json 可能讀得懂的 body（NaN、Infinity 這類）只要出現這組的字就當 'bad'，
   不然同一個動作換個寫法就能跳過下面的檢查直接送到機器人。 */
export function pigBody(method, search, bodyBuf) {
  if (method !== 'POST') return { kind: pigKind(method, search, null), b: null };
  if (!bodyBuf || !bodyBuf.byteLength) return { kind: null, b: null };
  let b = null, ok = false;
  try { b = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bodyBuf)); ok = true; } catch (e) {}
  if (ok) return { kind: pigKind('POST', search, b), b };
  const raw = new TextDecoder('utf-8').decode(bodyBuf);
  return { kind: /farm_|game_|card_|\\u[0-9a-f]{4}/i.test(raw) ? 'bad' : null, b: null };
}

/* 帶 body 的請求：Content-Type 宣告的 charset 只准 utf-8（或不寫）。
   Worker 一律當 UTF-8 讀 body 來檢查，機器人（aiohttp 的 request.json()）卻照 charset 解碼；
   宣告 utf-16／utf-7 之類，同一串位元組兩邊會讀成不同的內容，這裡所有檢查（白名單、形狀、gid 範圍、指令白名單）就全部繞過了。 */
export function bodyCharsetOk(ct) {
  const s = String(ct == null ? '' : ct).toLowerCase();
  if (s.indexOf('charset') < 0) return true;
  return /^[^;,]*;\s*charset\s*=\s*(?:utf-?8|"utf-?8")\s*$/.test(s);
}

/* GET 的 query：gid、part 各一次；img 只有 part=card 可帶、值只能是 1；page 只有 part=farm_top 可帶（1..50）。
   其他鍵（as、uid、member、target_gid…）、重複的鍵、編碼過的鍵名、大小寫不同的值一律不放行。 */
export function pigQueryOk(search) {
  const seen = {};
  for (const [k, v] of pigPairs(search)) {
    if (k !== 'gid' && k !== 'part' && k !== 'img' && k !== 'page') return false;
    if (own(seen, k)) return false;
    seen[k] = v;
  }
  if (!own(seen, 'gid') || !own(seen, 'part')) return false;
  if (!PIG_GID.test(seen.gid) || PIG_PARTS.indexOf(seen.part) < 0) return false;
  if (own(seen, 'img') && !(seen.part === 'card' && seen.img === '1')) return false;
  if (own(seen, 'page') && !(seen.part === 'farm_top' && /^[1-9]\d?$/.test(seen.page) && +seen.page <= 50)) return false;
  return true;
}
/* POST 的 query：只准 gid（最多一次，而且就是 body 的 gid）。as 由 car.js 先拿掉，這裡看到也不算錯。 */
export function pigPostQueryOk(search, gid) {
  let n = 0;
  for (const [k, v] of pigPairs(search)) {
    if (k === 'as') continue;
    if (k !== 'gid' || v !== gid || ++n > 1) return false;
  }
  return true;
}

/* POST 的 body 檢查（個人連結、Discord 連結、登入身分都要過）。回 null（可以送）或錯誤訊息（繁中、短）。
   會就地整理 b：先刪 uid／member／target_gid（對象永遠是自己），每個動作只留自己的鍵；farm_name 的名字去頭尾空白。 */
export function checkPig(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return '資料格式不正確';
  delete b.uid; delete b.member; delete b.target_gid;
  if (typeof b.gid !== 'string' || !PIG_GID.test(b.gid)) return '車隊代號（gid）格式不正確';
  const a = b.action;
  if (a === 'me') {
    if (!own(b, 'card_bg')) return PIG_BAD_ACT;
    if (typeof b.card_bg !== 'string' || !PIG_BG.test(b.card_bg)) return '名片底色的代號不正確';
    return null;
  }
  if (typeof a !== 'string' || PIG_ACTS.indexOf(a) < 0) return PIG_BAD_ACT;
  const keep = ['gid', 'action'].concat(PIG_KEYS[a]);
  for (const k of Object.keys(b)) if (keep.indexOf(k) < 0) delete b[k];
  if (a === 'farm_act') {
    if (typeof b.act !== 'string' || !PIG_WORD.test(b.act)) return '動作代號（act）格式不正確';
    if (typeof b.rid !== 'string' || !PIG_RID.test(b.rid)) return '請求編號（rid）格式不正確';
    return null;
  }
  if (a === 'farm_name') {
    const n = b.name;
    if (typeof n !== 'string' || n.length > 200 || CMD_BAD_CHARS.test(n) || PIG_NAME_BAD.test(n)) return '名字不能有換行、看不見的字元或 < > @ `';
    const t = n.trim(), len = Array.from(t).length;
    if (len < 1 || len > 24) return '名字要填 1 到 24 字';
    b.name = t;
    return null;
  }
  if (a === 'game_start' || a === 'game_draw') {
    if (typeof b.game !== 'string' || !PIG_WORD.test(b.game)) return '遊戲代號（game）格式不正確';
    if (typeof b.rid !== 'string' || !PIG_RID.test(b.rid)) return '請求編號（rid）格式不正確';
    return null;
  }
  if (a === 'game_end') {
    if (typeof b.round !== 'string' || !PIG_ROUND.test(b.round)) return '這一局的編號（round）格式不正確';
    if (!Number.isInteger(b.score) || b.score < 0 || b.score > 100000) return '分數（score）必須是 0 到 100000 的整數';
    return null;
  }
  // farm_cfg
  let n = 0;
  for (const k of PIG_KEYS.farm_cfg) if (own(b, k)) { if (typeof b[k] !== 'boolean') return '開關只能是開或關'; n++; }
  return n ? null : '沒有要改的開關';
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
  if (l.k === 'dc') return out(DC_NO_ACCESS, 403);   // 設定頁連結不能拿來報班或下指令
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
    if (r.rest === '/signup') { const why = checkSignup(b); if (why) return out({ error: 'bad_signup', message: why }, 400); }
    if (r.rest === '/cmd') { const why = checkCmd(b); if (why) return out({ error: 'bad_cmd', message: why }, 400); }
    if (r.rest === '/borrow') { const why = checkBorrow(b); if (why) return out({ error: 'bad_borrow', message: why }, 400); }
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
  const bf = await botFault(up);
  if (bf) return out(bf.obj, bf.status);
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

