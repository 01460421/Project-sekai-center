/* PRO SEK"AI" 的身分：訪客編號、網路位址雜湊、同一個人的多個帳號。額度的算法在 hi.js。

   - 訪客：第一次開對話時發一個簽過章的隨機編號，放 HttpOnly cookie（只送回這個 Worker，前端讀不到）。
     使用者鍵是 'guest:<uuid>'；真帳號的 id 是純 uuid，兩邊不會相撞。
     清掉 cookie 就會拿到新編號，所以額度另外照網路位址的雜湊算一份。
   - 網路位址：只存加了 SESSION_SECRET 當鹽的雜湊；IPv6 取 /64（同 accounts.js 的登入限流）。
   - 同一個人的多個帳號：解除 Discord／QQ 綁定再用它登入，會變成新帳號。hi_ids 記「哪個登入身分（雜湊）用過哪些帳號」，
     只要共用過任何一個身分，額度就合在一起算。站上沒有刪帳號的功能；帳號就算從資料庫移除，這張表與用量也還在。 */
import { signToken, verifyToken, readCookie } from './auth.js';
import { ipKey, clientIp } from './accounts.js';
import { qqOfUser, getUser } from './db.js';

export const GUEST = 'guest:';
const COOKIE = 'hi_guest', UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/* 另一把衍生金鑰：訪客的 token 不能拿去當登入的 cookie，反過來也不行（同 accounts.js 的 resetKey） */
const guestKey = env => env.SESSION_SECRET + '|higuest';
/* off：這個瀏覽器的帳號被停權，登出後也不能改當訪客 */
export async function readGuest(req, env) {
  if (!env.SESSION_SECRET) return null;
  const o = await verifyToken(guestKey(env), readCookie(req, COOKIE));
  return o && typeof o.g === 'string' && UUID.test(o.g) ? { id: GUEST + o.g, off: !!o.off } : null;
}
export async function guestCookie(env, id, off) {
  const tok = await signToken(guestKey(env), Object.assign({ g: id.slice(GUEST.length) }, off ? { off: 1 } : {}));
  return `${COOKIE}=${tok}; Path=/hi; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Lax`;
}

async function hash(env, kind, v) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`hi-${kind}:${env.SESSION_SECRET}:${v}`));
  return [...new Uint8Array(d)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
export const ipHash = (req, env) => hash(env, 'ip', ipKey(clientIp(req)));

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare('CREATE TABLE IF NOT EXISTS hi_ids (k TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (k, user_id))').run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS hi_ids_user ON hi_ids(user_id)').run())
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetWho() { _schema = null; }

/* 記下這個帳號目前有哪些登入身分。hi 用之前記一次；解除或更換綁定之前也要記，不然先解綁再用就對不起來 */
export async function noteIds(env, userId) {
  await schema(env.DB);
  const u = await getUser(env.DB, userId);
  if (!u) return;
  const ids = [['google', u.google_sub], ['discord', u.discord_id], ...(await qqOfUser(env.DB, userId)).map(q => ['qq', q.group_openid + ':' + q.member_openid])].filter(x => x[1]);
  const ks = await Promise.all(ids.map(x => hash(env, x[0], x[1])));
  if (ks.length) await env.DB.batch(ks.map(k => env.DB.prepare('INSERT OR IGNORE INTO hi_ids (k, user_id) VALUES (?, ?)').bind(k, userId)));
}
/* 解綁流程用的：記不下來也不能擋住解綁 */
export const keepIds = (env, userId) => noteIds(env, userId).catch(e => console.error('hi ids', e && e.name));

/* 同一個人的所有帳號（要綁兩次使用者 id） */
export const SAME_USER = 'SELECT ? UNION SELECT b.user_id FROM hi_ids a JOIN hi_ids b ON b.k = a.k WHERE a.user_id = ?';
