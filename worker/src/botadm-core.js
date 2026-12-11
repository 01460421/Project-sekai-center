/* 機器人管理（/api/botadmin/*、車隊代理的 as= 模式）共用的核心：誰算「機器人擁有者」、限流、
   站台 → SEKAI 機器人 Worker 的 /admin/<op> 簽章、稽核紀錄 bot_audit。
   路由與上游呼叫在 botadmin.js（以及 car.js 的 as= 模式），這裡只放兩邊都要用、而且必須只有一份的東西：
   - 擁有者判斷只能在 isBotOwner() 一個地方決定，別處不准自己看 is_admin 產生 own；
   - 被簽字串只在 adminSignString() 一個地方組，機器人端（bot/src/core/admin-auth.js）照同一份格式驗；
   - 稽核一律「先寫再做」：auditStart() 寫不進去就整個操作不做（呼叫端回 500 audit_failed）。 */
import { now, newId, failCount, addFail } from './db.js';
import { ipKey } from './accounts.js';
import { sha256Hex, hmacHex, randomHex, cleanSecret, ctEq } from './bridge.js';

export const BOTS = ['sekai', 'caigen'];
/* Discord 伺服器 id（雪花）；菜根的 QQ 群是 qqg_ 開頭（同 carnames.js 的 QQ_GID） */
export const GID_DC = /^\d{5,25}$/;
export const GID_QQ = /^qqg_[A-Za-z0-9_-]{4,120}$/;
export function validGid(bot, gid) {
  if (typeof gid !== 'string') return false;
  if (bot === 'sekai') return GID_DC.test(gid);
  if (bot === 'caigen') return GID_DC.test(gid) || GID_QQ.test(gid);
  return false;
}

/* ---------- 擁有者 ---------- */

/* BOT_OWNER_UIDS：逗號或空白分隔的站上使用者 id。沒設＝所有已核准的站台管理員都算擁有者
   （擁有者原本的定義就是站台管理員；任何管理員都能把別人設成管理員，所以上線後建議設這個把名單釘住）。 */
export function ownerUids(env) {
  const raw = String((env && env.BOT_OWNER_UIDS) || '').trim();
  if (!raw) return null;
  return new Set(raw.split(/[\s,]+/).filter(Boolean));
}
export function isBotOwner(env, user) {
  if (!user || Number(user.is_admin) !== 1 || user.status !== 'approved') return false;
  const pin = ownerUids(env);
  return !pin || pin.has(String(user.id));
}

/* ---------- 限流（沿用 login_fail 表；這兩種 kind 永遠不要傳給 clearFails，成功也不清） ---------- */

/* write：設定、狀態、動作都算；destructive：leave／clear／restore／block／unblock 另外再算一次。
   login_fail 每次寫入會順手刪掉一天前的列，最長的視窗是一小時，不受影響。 */
export const RATE = {
  write: { kind: 'baw', max: 60, win: 600 },
  destructive: { kind: 'bad', max: 10, win: 3600 },
};
/* 還有額度就記一筆並回 true；超過回 false（呼叫端回 429 too_many）。先數再記：被擋的那次不再加碼。 */
export async function rateTake(db, which, userId) {
  const r = RATE[which];
  if (!r) throw new Error('unknown rate kind: ' + which);
  if ((await failCount(db, r.kind, userId, r.win)) >= r.max) return false;
  await addFail(db, [[r.kind, userId]]);
  return true;
}

/* ---------- 站台 → SEKAI 機器人 Worker 的簽章 ----------
   Authorization: SekaiAdmin ts=<unix 毫秒>,nonce=<32 hex>,sig=<64 hex>
   sig = HMAC-SHA256-hex(BOT_ADMIN_SECRET, "sekai-admin-v1\nPOST\n/admin/<op>\n<ts>\n<nonce>\n<sha256hex(原始 body)>")
   簽章放在 Authorization 裡，是因為機器人 Worker 的 forward() 只轉送少數幾個標頭，不用改它的轉送清單。
   actor（誰在操作）放在被簽的 body 裡，瀏覽器改不到。body 要原封不動送出（簽的是位元組，不是物件）。 */
export const ADMIN_SIG_V = 'sekai-admin-v1';
export const ADMIN_SECRET_MIN = 32;
export const ADMIN_MAX_SKEW_MS = 60000;
export const adminSecretOk = s => cleanSecret(s).length >= ADMIN_SECRET_MIN;

export function adminSignString({ method = 'POST', path, ts, nonce, bodyHash }) {
  return [ADMIN_SIG_V, String(method).toUpperCase(), path, String(ts), nonce, bodyHash].join('\n');
}

/* op：'guild' 之類（不含 /admin/）；body：要送出的 JSON 字串。ts／nonce 只有測試會指定。
   回 { authorization, ts, nonce, sig, bodyHash, path } */
export async function signAdmin(secret, op, body, { ts, nonce } = {}) {
  if (!adminSecretOk(secret)) throw new Error('admin_not_configured');
  if (typeof body !== 'string') throw new Error('body must be the exact JSON string being sent');
  const path = '/admin/' + op;
  const t = ts == null ? Date.now() : ts;
  const n = nonce || randomHex(16);
  const bodyHash = await sha256Hex(body);
  const sig = await hmacHex(secret, adminSignString({ method: 'POST', path, ts: t, nonce: n, bodyHash }));
  return { authorization: 'SekaiAdmin ts=' + t + ',nonce=' + n + ',sig=' + sig, ts: t, nonce: n, sig, bodyHash, path };
}

/* 解析 Authorization；格式不對回 null */
export function parseAdminAuth(h) {
  const m = /^SekaiAdmin ts=(\d{1,16}),nonce=([0-9a-f]{32}),sig=([0-9a-f]{64})$/.exec(String(h || '').trim());
  return m ? { ts: Number(m[1]), nonce: m[2], sig: m[3] } : null;
}

/* 驗證（站台這邊沒有入口要驗它；給測試的假機器人與對照用。真正的驗證在機器人端，另外還有重放與開機時間檢查）。
   回 { ok:true, ts, nonce } 或 { ok:false, why:'no_secret'|'format'|'skew'|'sig' } */
export async function verifyAdmin(secret, authorization, path, body, nowMs = Date.now()) {
  if (!adminSecretOk(secret)) return { ok: false, why: 'no_secret' };
  const a = parseAdminAuth(authorization);
  if (!a) return { ok: false, why: 'format' };
  if (Math.abs(nowMs - a.ts) > ADMIN_MAX_SKEW_MS) return { ok: false, why: 'skew' };
  const want = await hmacHex(secret, adminSignString({ method: 'POST', path, ts: a.ts, nonce: a.nonce, bodyHash: await sha256Hex(body) }));
  return ctEq(want, a.sig) ? { ok: true, ts: a.ts, nonce: a.nonce } : { ok: false, why: 'sig' };
}

/* ---------- 危險動作的確認文字（防手滑，不是安全機制；同一條規則前端、Worker〔菜根〕、機器人〔sekai〕各做一次） ----------
   接受：伺服器名稱（NFC、去頭尾空白、完全相同）或 gid 的最後 6 個字元。 */
const nfc = s => String(s == null ? '' : s).normalize('NFC').trim();
export function confirmOk(confirm, { name, gid }) {
  const c = nfc(confirm);
  if (!c) return false;
  if (gid && c === String(gid).slice(-6)) return true;
  const n = nfc(name);
  return !!n && c === n;
}
/* 名稱 ≤ 32 字且只有字母、數字、中日韓文字與空白時要求輸入名稱，否則要求 gid 末 6 碼（名稱有表情符號之類的很難打） */
export function confirmMode(name) {
  const n = nfc(name);
  return n && [...n].length <= 32 && /^[\p{L}\p{N} ]+$/u.test(n) ? 'name' : 'last6';
}

/* ---------- 稽核紀錄 bot_audit ----------
   不用 admin_log：那張的每一列都會被 AI 每日額度與費用報表算進去。
   表第一次用到時自己建（同 rate.js），所以忘了跑 sql/021 也不會讓功能壞掉；021 只是同一份結構的紀錄。 */
export const AUDIT_ACTIONS = ['setting', 'presence', 'leave', 'clear', 'restore', 'block', 'unblock', 'car'];
export const AUDIT_ROLES = ['owner', 'admin'];
export const AUDIT_KEEP_DAYS = 400;
const JSON_MAX = 2000, REASON_MAX = 200, ERROR_MAX = 300, NAME_MAX = 100;
const PRUNE_ODDS = 50;   // 平均每 50 次寫入順手清一次舊列

let _schema = null;
export function ensureBotAudit(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS bot_audit (
      id TEXT PRIMARY KEY, at INTEGER NOT NULL, user_id TEXT NOT NULL, user_name TEXT, dc_id TEXT,
      as_role TEXT NOT NULL, bot TEXT NOT NULL, gid TEXT, guild_name TEXT, action TEXT NOT NULL, key TEXT,
      before_json TEXT, after_json TEXT, reason TEXT, ip TEXT, status TEXT NOT NULL, error TEXT)`).run()
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS idx_bot_audit_at ON bot_audit(at)').run())
      .then(() => db.prepare('CREATE INDEX IF NOT EXISTS idx_bot_audit_g ON bot_audit(bot, gid, at)').run())
      .catch(e => { _schema = null; throw e; });   // 失敗不記住，下一個請求再試
  }
  return _schema;
}
export function _resetBotAudit() { _schema = null; }

const cut = (s, n) => (s == null ? null : String(s).slice(0, n));
/* 值一律存 JSON（字串也是，讀回來型別不變）。太長就改存「截短後的文字」這個 JSON 字串，仍然讀得回來。 */
function jsonCut(v) {
  if (v === undefined) return null;
  let s;
  try { s = JSON.stringify(v); } catch (e) { s = JSON.stringify(String(v)); }
  if (s === undefined) return null;
  if (s.length <= JSON_MAX) return s;
  let t = (typeof v === 'string' ? v : s).slice(0, JSON_MAX - 10);
  while (JSON.stringify(t + '…').length > JSON_MAX) t = t.slice(0, Math.floor(t.length * 0.8));
  return JSON.stringify(t + '…');
}
const unjson = s => { if (s == null) return null; try { return JSON.parse(s); } catch (e) { return s; } };

export async function pruneBotAudit(db, nowS = now()) {
  await db.prepare('DELETE FROM bot_audit WHERE at < ?').bind(nowS - AUDIT_KEEP_DAYS * 86400).run();
}

/* 寫一筆 status='started'，回 id。任何失敗（欄位不合法、表建不起來、寫入失敗）都直接丟錯 ——
   呼叫端要接住並回 500 audit_failed，而且不能去呼叫機器人。
   row：{ user_id, user_name?, dc_id?, as_role:'owner'|'admin', bot:'sekai'|'caigen', gid?, guild_name?,
          action, key?, before?, after?, reason?, ip?（原始 IP，存 ipKey 之後的值） }
   opts.prune：true 一定清、false 不清；沒給就 1/50 機率。清舊列失敗不影響這次寫入。 */
export async function auditStart(db, row, opts = {}) {
  const r = row || {};
  if (!r.user_id || !AUDIT_ROLES.includes(r.as_role) || !BOTS.includes(r.bot) || !AUDIT_ACTIONS.includes(r.action)) {
    throw new Error('bad_audit_row');
  }
  await ensureBotAudit(db);
  const id = newId(), t = now();
  await db.prepare(`INSERT INTO bot_audit (id, at, user_id, user_name, dc_id, as_role, bot, gid, guild_name, action, key,
      before_json, after_json, reason, ip, status, error) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'started',NULL)`)
    .bind(id, t, String(r.user_id), cut(r.user_name, NAME_MAX), r.dc_id ? String(r.dc_id) : null, r.as_role, r.bot,
      r.gid ? String(r.gid) : null, cut(r.guild_name, NAME_MAX), r.action, cut(r.key, 200),
      jsonCut(r.before), jsonCut(r.after), cut(r.reason, REASON_MAX), r.ip ? ipKey(r.ip) : null)
    .run();
  const doPrune = opts.prune === undefined ? Math.random() * PRUNE_ODDS < 1 : !!opts.prune;
  if (doPrune) await pruneBotAudit(db, t).catch(() => {});
  return id;
}

/* started → ok／fail／unknown，只轉一次（已經結束的列不會被改寫）。after 沒給就保留開始時寫的值。
   這一步發生在機器人已經做完之後，所以不丟錯：寫不進去回 false，列就留在 started（後台看得出「結果沒記到」）。 */
export const AUDIT_END = ['ok', 'fail', 'unknown'];
export async function auditFinish(db, id, { status, error, after } = {}) {
  if (!id || !AUDIT_END.includes(status)) return false;
  try {
    const aj = after === undefined ? null : jsonCut(after);
    const res = await db.prepare(`UPDATE bot_audit SET status = ?, error = ?, after_json = COALESCE(?, after_json)
        WHERE id = ? AND status = 'started'`).bind(status, cut(error, ERROR_MAX), aj, String(id)).run();
    return !!(res && res.meta && res.meta.changes);
  } catch (e) { return false; }
}

/* 列表（新的在前）。before：上一頁最後一筆的 id；limit 1～100，預設 50。回 { log:[…], more }
   - owner：bot、gid 都是選填的篩選；看得到 ip、user_id、dc_id。
   - 其他人（呼叫端已經確認他是這個伺服器的管理員）：bot 與 gid 都必填，嚴格 gid = ?（presence 那種 gid 為 NULL 的列永遠不會出現）；
     不給 ip／站上 id／Discord id；block／unblock 的理由清空（封鎖理由是站方內部的判斷）。
   缺參數丟 Error，code='bad_request'。 */
export async function auditList(db, { bot, gid, before, limit, owner } = {}) {
  if (!owner && (!BOTS.includes(bot) || !gid)) throw Object.assign(new Error('bad_request'), { code: 'bad_request' });
  if (bot != null && bot !== '' && !BOTS.includes(bot)) throw Object.assign(new Error('bad_request'), { code: 'bad_request' });
  const n = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
  await ensureBotAudit(db);
  const where = [], args = [];
  if (bot) { where.push('bot = ?'); args.push(bot); }
  if (gid) { where.push('gid = ?'); args.push(String(gid)); }
  if (before) {
    const b = await db.prepare('SELECT at, id FROM bot_audit WHERE id = ?').bind(String(before)).first();
    if (!b) return { log: [], more: false };
    where.push('(at < ? OR (at = ? AND id < ?))'); args.push(b.at, b.at, b.id);
  }
  const sql = 'SELECT * FROM bot_audit' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY at DESC, id DESC LIMIT ?';
  const res = await db.prepare(sql).bind(...args, n + 1).all();
  const rows = (res && res.results) || [];
  const log = rows.slice(0, n).map(r => {
    const o = {
      id: r.id, at: r.at, who: r.user_name || '', as_role: r.as_role, bot: r.bot, gid: r.gid, guild_name: r.guild_name,
      action: r.action, key: r.key, before: unjson(r.before_json), after: unjson(r.after_json),
      reason: r.reason, status: r.status, error: r.error,
    };
    if (owner) { o.user_id = r.user_id; o.dc_id = r.dc_id; o.ip = r.ip; }
    else if (r.action === 'block' || r.action === 'unblock') o.reason = null;
    return o;
  });
  return { log, more: rows.length > n };
}
