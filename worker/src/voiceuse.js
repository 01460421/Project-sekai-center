/* 語音的用量（tts.js 唸出來、stt.js 聽寫、live.js 即時對話共用）。一列一個計數：k＝哪種額度＋誰＋哪一天（月），n＝用掉多少。
   先扣再打外面的服務，失敗才退回；同時來很多個請求也不會超過，因為「檢查」與「加上去」是同一句 SQL。 */
export class VoiceErr extends Error {
  constructor(status, code, message) { super(code); this.status = status; this.code = code; this.text = message; }
}
export const cap = (v, d) => (v != null && String(v).trim() !== '' && Number.isFinite(+v) && +v >= 0 ? +v : d);
/* 供應商免費額度的重置時間：Google 是太平洋時間的月初，Workers AI 是 UTC 的 0 點；個人額度照站上慣例用台灣時間 */
export const days = (now = Date.now()) => { const d = h => new Date(now + h * 3600e3).toISOString(); return { tw: d(8).slice(0, 10), utc: d(0).slice(0, 10), month: d(-8).slice(0, 7) }; };
/* 這個人的計數鍵。訪客清掉 cookie 就會換編號，所以同一個來源位址另外有一個寬一點的上限 */
export const mine = (kind, u, day, lim, guest) => (u.kind === 'guest' ? [[`${kind}:u:${u.id || 'ip:' + u.ip}:${day}`, guest], [`${kind}:i:${u.ip || ''}:${day}`, guest * 4]] : [[`${kind}:u:${u.id}:${day}`, lim]]);

const TABLE = 'CREATE TABLE IF NOT EXISTS voice_use (k TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL)';
async function safe(db, f) { try { return await f(); } catch (e) { if (!/no such table/i.test(String(e && e.message))) throw e; await db.prepare(TABLE).run(); return f(); } }

/* rows＝[[鍵, 上限]…]。全部都還夠才一起加，回 { ok } 或 { ok: false, k: 不夠的那個鍵 } */
export async function claim(db, rows, n) {
  const q = rows.map((_, i) => `(?${i * 2 + 3}, ?${i * 2 + 4})`).join(', '), v = [n, Date.now()].concat(...rows);
  const r = await safe(db, () => db.prepare(`WITH c(k, cap) AS (VALUES ${q}) INSERT INTO voice_use (k, n, at) SELECT k, ?1, ?2 FROM c
    WHERE NOT EXISTS (SELECT 1 FROM c c2 LEFT JOIN voice_use v ON v.k = c2.k WHERE COALESCE(v.n, 0) + ?1 > c2.cap)
    ON CONFLICT(k) DO UPDATE SET n = n + excluded.n, at = excluded.at`).bind(...v).run());
  if (r.meta.changes) return { ok: true };
  const have = (await db.prepare(`SELECT k, n FROM voice_use WHERE k IN (${rows.map(() => '?').join(', ')})`).bind(...rows.map(x => x[0])).all()).results || [];
  const full = rows.find(([k, c]) => ((have.find(h => h.k === k) || {}).n || 0) + n > c) || rows[0];
  return { ok: false, k: full[0] };
}
/* 還剩多少（好幾列取最少的），不扣 */
export async function remain(db, rows) {
  const have = (await safe(db, () => db.prepare(`SELECT k, n FROM voice_use WHERE k IN (${rows.map(() => '?').join(', ')})`).bind(...rows.map(x => x[0])).all())).results || [];
  return Math.max(0, Math.min(...rows.map(([k, c]) => c - ((have.find(h => h.k === k) || {}).n || 0))));
}
export const refund = (db, rows, n) => db.prepare(`UPDATE voice_use SET n = MAX(0, n - ?) WHERE k IN (${rows.map(() => '?').join(', ')})`).bind(n, ...rows.map(x => x[0])).run().catch(() => {});
export const sweep = db => safe(db, () => db.prepare('DELETE FROM voice_use WHERE at < ?').bind(Date.now() - 62 * 86400e3).run());   // hiMaintain 每小時
/* 等太久就當失敗 */
export function within(p, ms, err) { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(err()), ms); })]).finally(() => clearTimeout(t)); }
export function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
