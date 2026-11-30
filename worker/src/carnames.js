/* QQ 車隊的群名。

   QQ 官方機器人拿不到群名稱，只有 group_openid，所以菜根機器人回給網頁的 QQ 車隊名稱不是空的、就是一樣的預設字，
   同一個人加了好幾個 QQ 車隊時，「切換車隊」清單分不出誰是誰。
   這裡讓車隊管理員在網頁上幫 QQ 車隊取名字，存在 D1（car_group_names），
   Worker 轉送 /car/me 時把名字填進去，所以同車隊的每個人看到的都是同一個名字。
   還沒取名的 QQ 車隊自動編號：「QQ 車隊（未命名 1）」「QQ 車隊（未命名 2）」。
   表格第一次用到時才建（CREATE TABLE IF NOT EXISTS），不用另外跑遷移。 */

export const QQ_GID = /^qqg_[A-Za-z0-9_-]{4,120}$/;
export const NAME_MAX = 24;

let _schema = null;
export function ensureCarNameSchema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS car_group_names (
        gid TEXT PRIMARY KEY, name TEXT NOT NULL, set_by TEXT, updated_at INTEGER NOT NULL)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetCarNameSchema() { _schema = null; }

/* 群名清洗：去掉控制字元、零寬字元與文字方向覆寫（免得名字把別的欄位倒過來顯示），空白收成一個，最多 24 個字 */
export function cleanGroupName(v) {
  let s = String(v == null ? '' : v);
  try { s = s.normalize('NFC'); } catch (e) {}
  s = s.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, NAME_MAX).join('');
}

/* 機器人給的名字能不能直接用：空的、或其實是 qqg_ 代碼，就當沒有名字 */
const usable = n => { const s = cleanGroupName(n); return s && !/qqg_/i.test(s) ? s : ''; };

export async function groupNames(db, gids) {
  const m = new Map();
  const list = [...new Set(gids.filter(g => QQ_GID.test(g)))];
  if (!db || !list.length) return m;
  try {
    await ensureCarNameSchema(db);
    const ph = list.map(() => '?').join(',');
    const r = await db.prepare('SELECT gid, name FROM car_group_names WHERE gid IN (' + ph + ')').bind(...list).all();
    for (const row of (r && r.results) || []) if (row && row.gid && row.name) m.set(String(row.gid), String(row.name));
  } catch (e) { /* 表格壞了也不能讓車隊頁打不開：照機器人給的名字顯示 */ }
  return m;
}

/* /car/me 的回應：把 QQ 車隊的名字填好。不改其他欄位、不改 Discord 車隊。
   name_set：管理員有沒有自己取過名字（前端用來決定要不要提示「設定群名」） */
export function applyGroupNames(me, names) {
  if (!me || !Array.isArray(me.guilds)) return me;
  const base = new Map();
  me.guilds.forEach(g => { if (g && QQ_GID.test(String(g.gid))) base.set(String(g.gid), usable(g.name)); });
  // 機器人給的名字在 QQ 車隊之間重複（或根本沒有）的，要編號才分得出來
  const cnt = {};
  for (const [gid, n] of base) if (!names.get(gid)) cnt[n || ''] = (cnt[n || ''] || 0) + 1;
  const seen = {};
  const guilds = me.guilds.map(g => {
    if (!g || !QQ_GID.test(String(g.gid))) return g;
    const gid = String(g.gid), custom = names.get(gid);
    if (custom) return Object.assign({}, g, { name: custom, name_set: true, qq: true });
    const n = base.get(gid) || '';
    let name = n;
    if (!n || cnt[n] > 1) { seen[n] = (seen[n] || 0) + 1; name = (n || 'QQ 車隊') + '（未命名 ' + seen[n] + '）'; }
    return Object.assign({}, g, { name, name_set: false, qq: true });
  });
  return Object.assign({}, me, { guilds });
}

export async function saveGroupName(db, gid, name, userId) {
  await ensureCarNameSchema(db);
  if (!name) { await db.prepare('DELETE FROM car_group_names WHERE gid = ?').bind(gid).run(); return ''; }
  await db.prepare('INSERT INTO car_group_names (gid, name, set_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(gid) DO UPDATE SET name = excluded.name, set_by = excluded.set_by, updated_at = excluded.updated_at')
    .bind(gid, name, String(userId || ''), Date.now()).run();
  return name;
}
