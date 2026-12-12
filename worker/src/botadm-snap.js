/* 機器人管理：「我管理的 Discord 伺服器」快照。

   為什麼要快照：網站的 session 不保存 Discord 的 access token（OAuth 回呼用完就丟），
   之後就沒辦法再問 Discord「這個人管理哪些伺服器」。所以只在 OAuth 回呼（登入／綁定）那一刻
   用手上的 token 問一次 GET /users/@me/guilds，把「擁有者，或有 ADMINISTRATOR(0x8)／
   MANAGE_GUILD(0x20) 權限」的伺服器 id 記下來，token 本身照舊丟掉、不落地。

   這份快照只是「提示」，不是授權：
   - 存的時候連同當時的 Discord id（dc）一起存；讀的一方（botadmin.js）在 dc 跟
     users.discord_id 對不上時必須忽略它。
   - 真正開啟或修改某個伺服器時，一律由機器人用 Bot token 即時重新查權限（設計 1.2）。
   - 只存 id，不存名稱、圖示或權限值，最多 200 筆。

   存放位置：既有的 ops_state 表（telemetry.js 的 stateGet／stateSet），key = dcg:<網站使用者 id>，
   值是 JSON {dc, at, g:[id…]}，at 是秒（跟 db.js 的時間單位一致）。不另開新表。 */

import { stateGet, stateSet, ensureTeleSchema } from './telemetry.js';

const GUILDS_URL = 'https://discord.com/api/users/@me/guilds';
const FETCH_TIMEOUT = 10000;           // 跟 auth.js 的 OAUTH_TIMEOUT 一致：最多讓登入多等 10 秒
const MAX_GUILDS = 200;                // Discord 一頁最多 200，也是我們存的上限
const ADMIN_BITS = 0x28n;              // ADMINISTRATOR(0x8) | MANAGE_GUILD(0x20)
const ID_RE = /^\d{5,25}$/;
const DC_RE = /^\d{5,25}$/;

export const snapKey = userId => 'dcg:' + String(userId);

/* 讀快照。格式不對（舊資料、手動改壞）就當作沒有，絕不丟例外給呼叫端。 */
export async function readSnap(db, userId) {
  if (!db || !userId) return null;
  let row;
  try { row = await stateGet(db, snapKey(userId)); } catch (e) { return null; }
  if (!row || !row.val) return null;
  let v;
  try { v = JSON.parse(row.val); } catch (e) { return null; }
  if (!v || typeof v !== 'object' || typeof v.dc !== 'string' || !Array.isArray(v.g)) return null;
  const g = v.g.filter(x => typeof x === 'string' && ID_RE.test(x)).slice(0, MAX_GUILDS);
  const at = Number(v.at);
  return { dc: v.dc, at: Number.isFinite(at) ? at : 0, g };
}

/* 寫快照。ids 再過濾一次（只收數字 id、去重、最多 200），dc 不合法就不寫。 */
export async function writeSnap(db, userId, dc, ids) {
  if (!db || !userId || typeof dc !== 'string' || !DC_RE.test(dc)) return false;
  const g = [];
  for (const x of Array.isArray(ids) ? ids : []) {
    const s = String(x);
    if (ID_RE.test(s) && g.indexOf(s) < 0) g.push(s);
    if (g.length >= MAX_GUILDS) break;
  }
  await stateSet(db, snapKey(userId), JSON.stringify({ dc, at: Math.floor(Date.now() / 1000), g }));
  return true;
}

/* 刪快照。telemetry.js 只有 get／set，刪除直接下 SQL（先確保表存在，否則全新資料庫會報 no such table）。 */
export async function dropSnap(db, userId) {
  if (!db || !userId) return;
  await ensureTeleSchema(db);
  await db.prepare('DELETE FROM ops_state WHERE key = ?').bind(snapKey(userId)).run();
}

/* 從 /users/@me/guilds 的回應挑出「我管理的」伺服器 id。
   permissions 是字串形式的位元欄位，可能超過 2^53，所以一律用 BigInt 算；
   單筆格式錯誤只略過那一筆。回應不是陣列（錯誤物件、限流訊息）→ 回 null 代表「這次沒拿到」。 */
export function pickAdminGuilds(list) {
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const id = typeof it.id === 'string' ? it.id : '';
    if (!ID_RE.test(id) || out.indexOf(id) >= 0) continue;
    let admin = it.owner === true;
    if (!admin) {
      try { admin = (BigInt(String(it.permissions == null ? '0' : it.permissions)) & ADMIN_BITS) !== 0n; }
      catch (e) { admin = false; }
    }
    if (admin) out.push(id);
    if (out.length >= MAX_GUILDS) break;
  }
  return out;
}

/* OAuth 回呼（登入與綁定兩種模式）在 discordExchange 成功之後呼叫。
   d = discordExchange 的回傳（只用 d.id 與 d.access_token；token 只拿來發這一個請求，不存）。
   這個函式永遠不丟例外、最多花 10 秒：快照失敗絕不能讓登入失敗。
   拿不到清單時：舊快照屬於同一個 Discord 帳號就留著（仍是有用的提示），
   屬於別的 Discord 帳號（剛換綁）就刪掉，避免拿前一個帳號的伺服器清單當候選。 */
export async function snapAfterOAuth(db, userId, d) {
  try {
    if (!db || !userId || !d || typeof d.id !== 'string' || !d.access_token) return;
    let ids = null;
    try {
      const r = await fetch(GUILDS_URL, {
        headers: { Authorization: 'Bearer ' + d.access_token },
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
      if (r.ok) ids = pickAdminGuilds(await r.json());
    } catch (e) { ids = null; }
    if (ids) { await writeSnap(db, userId, d.id, ids); return; }
    const old = await readSnap(db, userId);
    if (old && old.dc !== d.id) await dropSnap(db, userId);
    else if (!old) {
      // 讀不出來但列可能存在（格式壞掉）：一併清掉，免得留下無法解讀的舊值
      const raw = await stateGet(db, snapKey(userId)).catch(() => null);
      if (raw) await dropSnap(db, userId);
    }
  } catch (e) {
    // 只記 log；訊息不含 token
    console.error('discord guild snapshot failed', e && e.message);
  }
}
