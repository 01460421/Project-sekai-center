/* D1 存取層。其他模組一律走這裡，不自己拼 SQL。
   時間統一用「秒」（Date.now()/1000），因為 D1 存整數比存毫秒省事，
   而且這些欄位的精度需求都在分鐘等級。 */

import { dropSnap } from './botadm-snap.js';

export const now = () => Math.floor(Date.now() / 1000);
export const newId = () => crypto.randomUUID();

const one = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).first()) || null;
const all = async (db, sql, ...a) => ((await db.prepare(sql).bind(...a).all()).results || []);
const run = (db, sql, ...a) => db.prepare(sql).bind(...a).run();

/* ---------- 使用者 ---------- */

/* Google 登入後建檔或更新。用 sub 當識別鍵而不是 email —— email 可以改，sub 不會。
   ADMIN_EMAIL 指定的信箱直接給管理員。
   新帳號（這裡、createDiscordUser、createQQUser）一建立就是 approved，不需要申請或審核；
   reviewed_by 記 'system:auto'，AI 額度照「沒有人工核准過」的帳號算（api.js 的 opsCapOf）。 */
export async function upsertGoogleUser(db, p, adminEmail, ip) {
  const t = now();
  const isAdmin = !!(adminEmail && p.email && p.email.toLowerCase() === String(adminEmail).toLowerCase());
  const found = await one(db, 'SELECT * FROM users WHERE google_sub = ?', p.sub);
  if (found) {
    await run(db,
      `UPDATE users SET email=?, name=?, picture=?, updated_at=?${isAdmin ? ", is_admin=1, status='approved'" : ''} WHERE id=?`,
      p.email || found.email, p.name || found.name, p.picture || found.picture, t, found.id);
    return await one(db, 'SELECT * FROM users WHERE id = ?', found.id);
  }
  if (!isAdmin && !(await claimSignup(db, ip))) return { limited: true };
  const id = newId();
  try {
    await run(db,
      `INSERT INTO users (id, google_sub, email, name, picture, is_admin, status, reviewed_at, reviewed_by, created_at, updated_at)
       VALUES (?,?,?,?,?,?,'approved',?,'system:auto',?,?)`,
      id, p.sub, p.email || '', p.name || '', p.picture || '',
      isAdmin ? 1 : 0, t, t, t);
  } catch (e) {
    /* 第一次登入時兩個分頁同時走完授權：後到的 INSERT 會撞 google_sub 的 UNIQUE,
       原本直接變成 500。改撈先建好的那一筆（跟 createDiscordUser 同一招）。 */
    if (!isAdmin) await releaseSignup(db, ip);
    if (!/UNIQUE|constraint/i.test(String((e && e.message) || e))) throw e;
  }
  return await one(db, 'SELECT * FROM users WHERE google_sub = ?', p.sub);
}

export const getUser = (db, id) => one(db, 'SELECT * FROM users WHERE id = ?', id);

/* 工作階段版本（017_session_ver.sql）。session cookie 裡帶 v,currentUser 比對 users.session_ver,
   改密碼／重設密碼／解綁身分時 +1,舊 cookie 就全部失效。 */
export const bumpSessionVerStmt = (db, userId) =>
  db.prepare('UPDATE users SET session_ver = COALESCE(session_ver, 0) + 1, updated_at = ? WHERE id = ?').bind(now(), userId);
export async function bumpSessionVer(db, userId) {
  await bumpSessionVerStmt(db, userId).run();
  return getUser(db, userId);
}

/* Discord 綁定改用 linkDiscordSafe（見檔尾）：舊版會把別人身上的同一個 discord_id 清成 NULL,
   在可以只靠 Discord 登入之後,那會製造登不進去的孤兒帳號。 */
/* 解綁時一併刪掉「我管理的伺服器」快照（botadm-snap.js）。快照刪不掉也不擋解綁：
   讀的一方在快照的 dc 跟 users.discord_id 對不上時本來就會忽略它。 */
export async function unlinkDiscord(db, userId) {
  const r = await run(db, 'UPDATE users SET discord_id=NULL, discord_name=NULL, updated_at=? WHERE id=?', now(), userId);
  try { await dropSnap(db, userId); } catch (e) { console.error('drop discord snapshot failed', e && e.message); }
  return r;
}

export const listUsers = (db, status) => status
  ? all(db, 'SELECT * FROM users WHERE status=? ORDER BY created_at DESC LIMIT 200', status)
  : all(db, 'SELECT * FROM users ORDER BY created_at DESC LIMIT 200');

export const reviewUser = (db, id, status, by) =>
  run(db, 'UPDATE users SET status=?, reviewed_at=?, reviewed_by=?, updated_at=? WHERE id=?', status, now(), by, now(), id);

export const setAdmin = (db, id, on) =>
  run(db, 'UPDATE users SET is_admin=?, updated_at=? WHERE id=?', on ? 1 : 0, now(), id);

/* ---------- 站上設定 ---------- */
/* 值一律是前端丟來的 JSON 字串，後端不解讀。前端要加欄位不必動 schema。 */

export async function getPrefs(db, userId) {
  const rows = await all(db, 'SELECT k, v, updated_at FROM prefs WHERE user_id=?', userId);
  const out = {};
  rows.forEach(r => { try { out[r.k] = JSON.parse(r.v); } catch (e) { out[r.k] = r.v; } });
  return out;
}
export async function setPrefs(db, userId, obj) {
  const t = now();
  const st = db.prepare('INSERT INTO prefs (user_id,k,v,updated_at) VALUES (?,?,?,?) ' +
                        'ON CONFLICT(user_id,k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at');
  const batch = Object.keys(obj || {}).map(k => st.bind(userId, k, JSON.stringify(obj[k]), t));
  if (batch.length) await db.batch(batch);
  return batch.length;
}

/* 跨裝置自動同步（/api/prefs/sync）：每個鍵帶「在裝置上最後改動的時間」，以較新的為準。
   at 是秒；值跟 setPrefs 一樣存 JSON 字串。回傳最後實際寫進去的鍵。
   伺服器這邊也比一次時間，兩台裝置同時送的時候，舊的那份不會蓋掉新的。 */
export async function getPrefsAt(db, userId) {
  const rows = await all(db, 'SELECT k, v, updated_at FROM prefs WHERE user_id=?', userId);
  const prefs = {}, at = {};
  rows.forEach(r => { try { prefs[r.k] = JSON.parse(r.v); } catch (e) { prefs[r.k] = r.v; } at[r.k] = Number(r.updated_at) || 0; });
  return { prefs, at };
}
export async function setPrefsNewer(db, userId, obj, at) {
  const t = now(), keys = Object.keys(obj || {});
  if (!keys.length) return [];
  const cur = {};
  (await all(db, 'SELECT k, updated_at FROM prefs WHERE user_id=?', userId)).forEach(r => { cur[r.k] = Number(r.updated_at) || 0; });
  const st = db.prepare('INSERT INTO prefs (user_id,k,v,updated_at) VALUES (?,?,?,?) ' +
                        'ON CONFLICT(user_id,k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at WHERE excluded.updated_at >= prefs.updated_at');
  const wrote = [], batch = [];
  for (const k of keys) {
    // 裝置時鐘可能快：不收未來的時間（最多當作現在）
    const ts = Math.min(t, Math.floor(Number((at || {})[k]) || t));
    if (cur[k] != null && ts < cur[k]) continue;   // 雲端那份比較新，不蓋
    batch.push(st.bind(userId, k, JSON.stringify(obj[k]), ts));
    wrote.push(k);
  }
  if (batch.length) await db.batch(batch);
  return wrote;
}

/* ---------- 偵測訂閱 ---------- */

export const listWatches = (db, userId) =>
  all(db, 'SELECT * FROM watches WHERE user_id=? ORDER BY created_at DESC', userId);

/* max 有給時把「每人上限」寫進同一句 INSERT,超過就不寫、回 null。
   原本是呼叫端先數再開：同時送出的幾個請求都數到同一個數字,上限就被穿過去了。 */
export async function createWatch(db, userId, w, max) {
  const id = newId();
  const r = await run(db, 'INSERT INTO watches (id,user_id,kind,name,params,enabled,cooldown_s,created_at) SELECT ?,?,?,?,?,?,?,?' +
    ' WHERE (SELECT COUNT(*) FROM watches WHERE user_id=?) < ?',
    id, userId, w.kind, String(w.name || '').slice(0, 80), JSON.stringify(w.params || {}),
    w.enabled === false ? 0 : 1, Math.max(60, +w.cooldown_s || 3600), now(), userId, max > 0 ? max : 1e9);
  if (!(r && r.meta && r.meta.changes)) return null;
  return one(db, 'SELECT * FROM watches WHERE id=?', id);
}

export async function updateWatch(db, userId, id, patch) {
  const w = await one(db, 'SELECT * FROM watches WHERE id=? AND user_id=?', id, userId);
  if (!w) return null;
  await run(db, 'UPDATE watches SET name=?, params=?, enabled=?, cooldown_s=? WHERE id=?',
    patch.name != null ? String(patch.name).slice(0, 80) : w.name,
    patch.params != null ? JSON.stringify(patch.params) : w.params,
    patch.enabled != null ? (patch.enabled ? 1 : 0) : w.enabled,
    patch.cooldown_s != null ? Math.max(60, +patch.cooldown_s) : w.cooldown_s, id);
  return one(db, 'SELECT * FROM watches WHERE id=?', id);
}

export const deleteWatch = (db, userId, id) =>
  run(db, 'DELETE FROM watches WHERE id=? AND user_id=?', id, userId);

/* 掃描用：只撈啟用中、且擁有者沒被停權的。停權的人不該收到通知。 */
export const activeWatches = (db) =>
  all(db, `SELECT w.*, u.email, u.name AS user_name, u.discord_id
           FROM watches w JOIN users u ON u.id = w.user_id
           WHERE w.enabled = 1 AND u.status = 'approved'`);

export const markFired = (db, id, state, t) =>
  run(db, 'UPDATE watches SET last_fired=?, last_state=? WHERE id=?', t || now(), JSON.stringify(state || null), id);

/* 只更新比對狀態、不算觸發（用於「記住上次看到的值」但這次沒達成條件） */
export const markState = (db, id, state) =>
  run(db, 'UPDATE watches SET last_state=? WHERE id=?', JSON.stringify(state || null), id);

/* ---------- 事件 ---------- */

export async function addEvent(db, ev) {
  const id = newId();
  /* no_mail:純站內通知,不進寄信佇列。站務通知屬於這一類 ——
     量大、只需要在站上看到,不該吃掉 Resend 給偵測訂閱用的每日額度。 */
  await run(db, 'INSERT INTO events (id,watch_id,user_id,title,body,created_at,no_mail) VALUES (?,?,?,?,?,?,?)',
    id, ev.watch_id, ev.user_id, String(ev.title || '').slice(0, 200), String(ev.body || '').slice(0, 4000),
    now(), ev.no_mail ? 1 : 0);
  return id;
}
export const pendingEvents = (db, limit) =>
  all(db, `SELECT e.*, u.email, u.name AS user_name FROM events e JOIN users u ON u.id = e.user_id
           WHERE e.mailed_at IS NULL AND e.no_mail = 0 ORDER BY e.created_at LIMIT ?`, Math.min(50, limit || 20));
export const markMailed = (db, id, err) =>
  run(db, 'UPDATE events SET mailed_at=?, mail_error=? WHERE id=?', now(), err || null, id);
export const listEvents = (db, userId, limit) =>
  all(db, 'SELECT * FROM events WHERE user_id=? ORDER BY created_at DESC LIMIT ?', userId, Math.min(100, limit || 30));

/* ---------- 管理員稽核 ---------- */
/* x:{ model, cache_read, cache_write, kind }。kind 分 chat（站內助手）／admin（管理員提問）／review（舊的申請審核，已停用）。 */
export const logAdmin = (db, userId, prompt, reply, ti, to, x) =>
  run(db, 'INSERT INTO admin_log (id,user_id,prompt,reply,tokens_in,tokens_out,created_at,model,cache_read,cache_write,kind,op_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
    newId(), userId, String(prompt || '').slice(0, 4000), String(reply || '').slice(0, 8000), ti || 0, to || 0, now(),
    String((x && x.model) || ''), (x && +x.cache_read) || 0, (x && +x.cache_write) || 0, String((x && x.kind) || 'chat'), (x && x.op_id) || null);

/* 用量彙總。以 model 分組是為了算錢:不同模型單價差五倍,合在一起就算不出來。
   since=0 就是累計。userId 不給就是全站。 */
export const aiUsageRows = (db, { userId, since }) => userId
  ? all(db, `SELECT model, COUNT(*) AS calls, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out,
       SUM(cache_read) AS cache_read, SUM(cache_write) AS cache_write
       FROM admin_log WHERE user_id=? AND created_at>=? GROUP BY model`, userId, since || 0)
  : all(db, `SELECT model, COUNT(*) AS calls, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out,
       SUM(cache_read) AS cache_read, SUM(cache_write) AS cache_write
       FROM admin_log WHERE created_at>=? GROUP BY model`, since || 0);
/* 每人每模型一列,費用在外面算完再合併成每人一列。 */
export const aiUsageByUser = (db, since) =>
  all(db, `SELECT a.user_id, u.name, u.email, u.is_admin, a.model, COUNT(*) AS calls,
       SUM(a.tokens_in) AS tokens_in, SUM(a.tokens_out) AS tokens_out,
       SUM(a.cache_read) AS cache_read, SUM(a.cache_write) AS cache_write, MAX(a.created_at) AS last_at
       FROM admin_log a LEFT JOIN users u ON u.id=a.user_id
       WHERE a.created_at>=? GROUP BY a.user_id, a.model`, since || 0);
export const aiUsageDaily = (db, since) =>
  all(db, `SELECT date(created_at,'unixepoch') AS d, model, COUNT(*) AS calls,
       SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out,
       SUM(cache_read) AS cache_read, SUM(cache_write) AS cache_write
       FROM admin_log WHERE created_at>=? GROUP BY d, model ORDER BY d`, since || 0);
export const listAdminLog = (db, limit) =>
  // 下限夾到 1：負數傳進 LIMIT 在 SQLite 是「不限筆數」，NaN 則退回預設
  all(db, 'SELECT * FROM admin_log ORDER BY created_at DESC LIMIT ?', Math.min(100, Math.max(1, Math.floor(+limit) || 30)));

/* ---------- 多步驟排程 ---------- */
/* action 一律是程式裡寫死的白名單代號,不存也不執行任何程式碼字串。 */

export async function createTask(db, userId, t) {
  const id = newId(), ts = now();
  await run(db, `INSERT INTO tasks (id,user_id,title,action,params,run_at,repeat_s,created_at,updated_at)
                 VALUES (?,?,?,?,?,?,?,?,?)`,
    id, userId, String(t.title || '').slice(0, 120), t.action, JSON.stringify(t.params || {}),
    Math.max(now(), +t.run_at || now()), t.repeat_s ? Math.max(300, +t.repeat_s) : null, ts, ts);
  return one(db, 'SELECT * FROM tasks WHERE id=?', id);
}
export const dueTasks = (db, limit) =>
  all(db, `SELECT * FROM tasks WHERE status='pending' AND run_at <= ? ORDER BY run_at LIMIT ?`, now(), Math.min(20, limit || 10));

/* 搶佔一筆到期任務。cron 每分鐘觸發,而任務可能跑超過一分鐘（AI 呼叫動輒十幾秒）,
   下一輪就會撈到同一批仍是 pending 的列 —— 於是同一則通知發兩次。
   這裡用條件式 UPDATE 當鎖:只有把 status 從 pending 改成 running 的那個實例算搶到。
   回傳 true 才可以執行。 */
export async function claimTask(db, id, leaseS) {
  const t = now();
  const r = await run(db,
    "UPDATE tasks SET status='running', lease_until=?, updated_at=? WHERE id=? AND status='pending'",
    t + (leaseS || 180), t, id);
  return !!(r && r.meta && r.meta.changes);
}

/* 租約過期的任務還原成 pending。會發生在 isolate 被回收、部署中斷、
   或執行到一半拋出未捕捉的例外 —— 沒有這一支,那些任務會永遠卡在 running。 */
export async function reclaimStaleTasks(db) {
  const r = await run(db,
    "UPDATE tasks SET status='pending', lease_until=NULL, attempts=attempts+1, updated_at=? " +
    "WHERE status='running' AND lease_until IS NOT NULL AND lease_until < ?", now(), now());
  return (r && r.meta && r.meta.changes) || 0;
}
export const listTasks = (db, userId, limit) => userId
  ? all(db, 'SELECT * FROM tasks WHERE user_id=? ORDER BY created_at DESC LIMIT ?', userId, Math.min(100, limit || 50))
  : all(db, 'SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?', Math.min(100, limit || 50));
/* 週期性任務跑完要排下一次,而不是標成 done */
export async function finishTask(db, t, ok, result, opts) {
  const ts = now();
  if (ok && t.repeat_s) {
    /* 週期任務要把 status 放回 pending 並清掉租約,否則加了租約機制之後
       它會永遠停在 running,dueTasks 再也撈不到 —— 排程等於默默死掉。 */
    await run(db, "UPDATE tasks SET status='pending', lease_until=NULL, run_at=?, attempts=attempts+1, " +
      'result=?, last_error=NULL, updated_at=? WHERE id=?',
      ts + t.repeat_s, String(result || '').slice(0, 2000), ts, t.id);
    return;
  }
  if (!ok && t.repeat_s && !(opts && opts.permanent)) {
    /* 週期任務失敗一次（來源站逾時、D1 暫時錯誤）不能就此標成 failed：failed 不會再被 dueTasks 撈到，
       一次暫時性錯誤就讓整個排程永久停掉。照常排到下一次，錯誤留在 last_error（成功後會清掉）；
       result 保留上一次成功的內容。不提早重試，維持原本的週期，免得壞掉的任務越跑越密。
       opts.permanent：重跑也不會好的錯誤（例如 action 不在白名單），照一次性任務標成 failed。 */
    await run(db, "UPDATE tasks SET status='pending', lease_until=NULL, run_at=?, attempts=attempts+1, " +
      'last_error=?, updated_at=? WHERE id=?',
      ts + t.repeat_s, String(result || '').slice(0, 500), ts, t.id);
    return;
  }
  await run(db, 'UPDATE tasks SET status=?, lease_until=NULL, attempts=attempts+1, result=?, last_error=?, updated_at=? WHERE id=?',
    ok ? 'done' : 'failed', ok ? String(result || '').slice(0, 2000) : null,
    ok ? null : String(result || '').slice(0, 500), ts, t.id);
}
export const cancelTask = (db, userId, id) =>
  run(db, "UPDATE tasks SET status='cancelled', updated_at=? WHERE id=? AND user_id=?", now(), id, userId);

/* Claude 每一次工具呼叫都留痕（它自己決定的參數也要記） */
export const logTool = (db, userId, tool, args, ok, result) =>
  run(db, 'INSERT INTO tool_log (id,user_id,tool,args,ok,result,created_at) VALUES (?,?,?,?,?,?,?)',
    newId(), userId, tool, JSON.stringify(args || {}).slice(0, 2000), ok ? 1 : 0,
    String(result == null ? '' : (typeof result === 'string' ? result : JSON.stringify(result))).slice(0, 2000), now());
export const listToolLog = (db, limit) =>
  all(db, 'SELECT * FROM tool_log ORDER BY created_at DESC LIMIT ?', Math.min(200, limit || 50));

/* 今日已用的 AI 次數。開放給一般使用者之後,沒有上限的話 API 費用會失控,
   而且一個人跑迴圈就能把額度吃光。用 admin_log 當計數來源,不另外開表。 */
export async function aiUsedToday(db, userId) {
  const since = now() - 86400;
  const r = await one(db, 'SELECT count(*) AS c FROM admin_log WHERE user_id=? AND created_at>=?', userId, since);
  return (r && r.c) || 0;
}

/* ---------- 站內通知 ---------- */
/* 改成站內通知之後,「送達」不再需要確認 —— 寫進 events 使用者就看得到。
   要追蹤的是看過沒有。 */

export const unreadCount = async (db, userId) => {
  const r = await one(db, 'SELECT COUNT(*) AS c FROM events WHERE user_id=? AND read_at IS NULL', userId);
  return (r && r.c) || 0;
};
export const markRead = (db, userId, id) => id
  ? run(db, 'UPDATE events SET read_at=? WHERE id=? AND user_id=? AND read_at IS NULL', now(), id, userId)
  : run(db, 'UPDATE events SET read_at=? WHERE user_id=? AND read_at IS NULL', now(), userId);

/* 今日全站的 AI 呼叫數。個人上限擋得住單一使用者,擋不住「十個人同時用滿」——
   帳戶餘額是全站共用的,所以需要一道總量保護。 */
/* 站台上限算的是「操作次數」,不是 admin_log 的列數。
   雙路並行之後一輪會寫兩列(Claude 一列、Gemini 一列),照列數算的話
   站台閘門會在一半的流量就跳掉。改成數不同的 op_id,跟 685c826 之後
   的每人上限(也是算操作)口徑一致;沒帶 op_id 的舊列各自算一次。 */
export async function aiUsedTodaySite(db) {
  const since = now() - 86400;
  const r = await one(db,
    'SELECT (SELECT count(DISTINCT op_id) FROM admin_log WHERE created_at>=?1 AND op_id IS NOT NULL)'
    + ' + (SELECT count(*) FROM admin_log WHERE created_at>=?1 AND op_id IS NULL) AS c', since);
  return (r && r.c) || 0;
}

/* ---------- 玩家 ID 綁定與帳號狀態 ---------- */

/* 管理員清單（收站內通知用）。被停權的管理員不該繼續收通知。 */
export const listAdmins = (db) =>
  all(db, "SELECT id, name, email FROM users WHERE is_admin=1 AND status='approved'");

/* 存玩家 ID（不影響帳號狀態）。冷卻與次數上限直接寫進 WHERE,用 changes 判斷有沒有真的收下 ——
   先 SELECT 再 UPDATE 會有競態,而這支端點會觸發外部抓取。 */
export async function saveApplication(db, userId, a, cooldownS, maxCount) {
  const t = now();
  const r = await run(db,
    `UPDATE users SET apply_uid=?, apply_level=?, apply_note=?, apply_note_dropped=?,
            last_apply_at=?, apply_count=apply_count+1, updated_at=?
      WHERE id=? AND status<>'rejected'
        AND (last_apply_at IS NULL OR last_apply_at <= ?)
        AND apply_count < ?`,
    a.uid || null, a.level == null ? null : +a.level, String(a.note || '').slice(0, 200),
    Math.max(0, +a.dropped || 0),
    t, t, userId, t - (cooldownS || 600), maxCount || 10);
  return !!(r && r.meta && r.meta.changes);
}

/* 發驗證碼。用「距離上次發碼不足 60 秒就不發」當節流:每張碼都允許幾次重試,
   若能無限換新碼,重試次數的上限就形同虛設(換一張就歸零)。
   條件寫進 WHERE,用 changes 判斷有沒有真的發出去。 */
export async function issueNonce(db, userId, nonce, ttlS) {
  const t = now();
  const r = await run(db,
    `UPDATE users SET verify_nonce=?, verify_expire=?, verify_tries=0, updated_at=?
      WHERE id=? AND (verify_expire IS NULL OR verify_expire < ?)`,
    nonce, t + ttlS, t, userId, t + ttlS - 60);
  return !!(r && r.meta && r.meta.changes);
}

/* 累加驗證嘗試次數。每次比對都要打一次外部 API(164KB),不設上限就是個放大器。
   同樣用條件式 UPDATE,回 false 代表已達上限。 */
export async function bumpVerifyTry(db, userId, maxTries, maxTotal) {
  /* 兩道上限:每張碼 maxTries 次,以及不會被換碼歸零的累計 maxTotal 次。
     只有前者的話,換一張新碼就把次數清掉了,上限形同虛設 —— 而每一次比對
     都是一次 164KB 的外部抓取。 */
  const r = await run(db,
    `UPDATE users SET verify_tries=verify_tries+1, verify_total=verify_total+1, updated_at=?
      WHERE id=? AND verify_tries < ? AND verify_total < ?`,
    now(), userId, maxTries || 5, maxTotal || 40);
  return !!(r && r.meta && r.meta.changes);
}

/* 綁定「已證明擁有」的遊戲 id。唯一性交給 partial unique index 擋,
   不先 SELECT 再寫 —— D1 沒有跨 await 的交易,先查後寫必然有競態。
   撞到約束就代表這個遊戲帳號已經被別的網站帳號綁走了。 */
export async function bindGameUid(db, userId, uid) {
  try {
    const r = await run(db,
      'UPDATE users SET game_uid=?, verify_nonce=NULL, verify_expire=NULL, updated_at=? WHERE id=?',
      uid, now(), userId);
    return { ok: !!(r && r.meta && r.meta.changes) };
  } catch (e) {
    const m = String((e && e.message) || e);
    if (/UNIQUE|constraint/i.test(m)) return { ok: false, taken: true };
    throw e;
  }
}

/* 舊帳號（改成免審核之前建立的）從 pending 升為 approved。一定要帶 status='pending' 前提：
   管理員停權的帳號（rejected）不能被這裡復活。changes=0 代表狀態早就不是 pending。 */
export async function autoApprove(db, userId) {
  const t = now();
  const r = await run(db,
    `UPDATE users SET status='approved', reviewed_at=?, reviewed_by='system:auto', updated_at=?
      WHERE id=? AND status='pending'`, t, t, userId);
  return !!(r && r.meta && r.meta.changes);
}

/* 整批版本，cron 每分鐘跑一次：沒再登入過的舊帳號也會升級，後台不會留著待審核的人。走 idx_users_status，平常是 0 列。 */
export async function promotePending(db) {
  const t = now();
  const r = await run(db, "UPDATE users SET status='approved', reviewed_at=?, reviewed_by='system:auto', updated_at=? WHERE status='pending'", t, t);
  return (r && r.meta && r.meta.changes) || 0;
}

/* ---------- AI 點數（beta） ---------- */

export const getCredits = (db, userId) =>
  one(db, 'SELECT * FROM ai_credits WHERE user_id=?', userId);

/* 扣一點。條件寫進 WHERE,回 false 就是餘額不足 —— 先查後扣會有競態,
   而競態在這裡等於「同時開兩個分頁就能多用一次」。 */
export async function spendCredit(db, userId) {
  const r = await run(db,
    'UPDATE ai_credits SET balance=balance-1, spent=spent+1, updated_at=? WHERE user_id=? AND balance>0',
    now(), userId);
  return !!(r && r.meta && r.meta.changes);
}

/* 對帳碼。使用者匯款時附註這組,管理員靠它把款項對到訂單。
   不用容易看錯的字元,長度取 6 —— 撞號由 UNIQUE index 擋,撞到就重產。 */
const REF_A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function makeRef() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  let s = '';
  for (let i = 0; i < 6; i++) s += REF_A[b[i] % REF_A.length];
  return s;
}

/* 「同時只能有一張未付款訂單」寫進 INSERT 的條件,已有就不寫、回 null。
   原本只靠呼叫端先查再建：連點兩下就會同時開出兩張對帳碼不同的訂單。 */
export async function createOrder(db, userId, plan) {
  const t = now();
  for (let i = 0; i < 5; i++) {          // 撞號重試
    const id = newId(), ref = makeRef();
    try {
      const r = await run(db,
        `INSERT INTO ai_orders (id,user_id,plan,points,price,currency,ref,status,created_at,updated_at)
         SELECT ?,?,?,?,?,?,?,'pending',?,?
          WHERE NOT EXISTS (SELECT 1 FROM ai_orders WHERE user_id=? AND status='pending')`,
        id, userId, plan.id, plan.points, plan.price, plan.currency || 'TWD', ref, t, t, userId);
      if (!(r && r.meta && r.meta.changes)) return null;
      return one(db, 'SELECT * FROM ai_orders WHERE id=?', id);
    } catch (e) {
      if (!/UNIQUE|constraint/i.test(String((e && e.message) || e))) throw e;
    }
  }
  throw new Error('無法產生不重複的對帳碼，請稍後再試');
}

export const listOrders = (db, userId, limit) =>
  all(db, 'SELECT * FROM ai_orders WHERE user_id=? ORDER BY created_at DESC LIMIT ?',
      userId, Math.min(50, limit || 20));

export const pendingOrders = (db, limit) =>
  all(db, `SELECT o.*, u.name AS user_name, u.email AS user_email
             FROM ai_orders o JOIN users u ON u.id = o.user_id
            WHERE o.status='pending' ORDER BY o.created_at LIMIT ?`, Math.min(100, limit || 50));

/* 未付款的訂單使用者可以自己取消。已入帳的不能動 —— 那要走退款,不是取消。 */
export async function cancelOrder(db, userId, id) {
  const r = await run(db,
    "UPDATE ai_orders SET status='cancelled', updated_at=? WHERE id=? AND user_id=? AND status='pending'",
    now(), id, userId);
  return !!(r && r.meta && r.meta.changes);
}

/* 入帳。兩句放同一個 batch（D1 的 batch 是一個交易）,第二句只認這次產生的 token:
   狀態沒真的從 pending 翻過去的那次,沒有任何一列帶著它的 token,所以加不到點。
   重複按、兩個管理員同時按,都只會入帳一次。 */
export async function confirmOrder(db, id, adminId) {
  const t = now(), tok = newId();
  await db.batch([
    db.prepare(`UPDATE ai_orders SET status='paid', confirmed_at=?, confirmed_by=?, confirm_token=?, updated_at=?
                 WHERE id=? AND status='pending'`).bind(t, adminId, tok, t, id),
    db.prepare(`INSERT INTO ai_credits (user_id, balance, lifetime, spent, updated_at)
                SELECT user_id, points, points, 0, ? FROM ai_orders WHERE confirm_token=?
                ON CONFLICT(user_id) DO UPDATE SET
                  balance = balance + excluded.balance,
                  lifetime = lifetime + excluded.lifetime,
                  updated_at = excluded.updated_at`).bind(t, tok),
  ]);
  return one(db, 'SELECT * FROM ai_orders WHERE id=? AND confirm_token=?', id, tok);
}


/* ---------- 提問所／討論串 ---------- */
/* 作者名稱一律從 users 表 JOIN 出來，不存進 threads/posts:改暱稱時舊文才會跟著變。
   沒有暱稱的人用固定字樣：提問所不登入也看得到,原本拿信箱前 3 個字當名字等於把信箱開頭公開出去。 */
const AUTHOR = `COALESCE(NULLIF(u.name,''), '（未命名）') AS author, u.is_admin AS author_admin`;
export const listThreads = (db, kind, limit, before) =>
  all(db, `SELECT t.id,t.kind,t.title,t.user_id,t.created_at,t.updated_at,t.reply_count,t.last_reply_at,t.solved,t.locked,
                  substr(t.body,1,140) AS preview, ${AUTHOR}
           FROM threads t JOIN users u ON u.id=t.user_id
           WHERE t.deleted=0 AND t.kind=? AND t.updated_at < ?
           ORDER BY t.updated_at DESC LIMIT ?`, kind, before || 2147483647, Math.min(50, limit || 30));
/* 客服留言（kind='support'）是私訊：一般使用者只列自己的，管理員列全部（listThreads 照舊）。 */
export const listMyThreads = (db, userId, kind, limit, before) =>
  all(db, `SELECT t.id,t.kind,t.title,t.user_id,t.created_at,t.updated_at,t.reply_count,t.last_reply_at,t.solved,t.locked,
                  substr(t.body,1,140) AS preview, ${AUTHOR}
           FROM threads t JOIN users u ON u.id=t.user_id
           WHERE t.deleted=0 AND t.kind=? AND t.user_id=? AND t.updated_at < ?
           ORDER BY t.updated_at DESC LIMIT ?`, kind, userId, before || 2147483647, Math.min(50, limit || 30));
export const getThread = (db, id) =>
  one(db, `SELECT t.*, ${AUTHOR} FROM threads t JOIN users u ON u.id=t.user_id WHERE t.id=? AND t.deleted=0`, id);
export const listPosts = (db, threadId) =>
  all(db, `SELECT p.id,p.user_id,p.body,p.created_at,p.deleted,p.via_ai,p.reply_to, ${AUTHOR}
           FROM posts p JOIN users u ON u.id=p.user_id WHERE p.thread_id=? ORDER BY p.created_at LIMIT 500`, threadId);
/* cooldownS 有給時，發文間隔寫進 INSERT 的條件：先查再寫的話，同時送出的一批會全部過關。
   還在間隔內就不寫入、回 null。 */
const QUIET = 'NOT EXISTS (SELECT 1 FROM threads WHERE user_id=? AND created_at>?) AND NOT EXISTS (SELECT 1 FROM posts WHERE user_id=? AND created_at>?)';
const quietArgs = (userId, t, cooldownS) => { const since = cooldownS ? t - cooldownS : t + 1e9; return [userId, since, userId, since]; };
export async function createThread(db, userId, kind, title, body, cooldownS) {
  const id = newId(), t = now();
  const r = await run(db, 'INSERT INTO threads (id,kind,title,body,user_id,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ' + QUIET,
    id, kind, title, body, userId, t, t, ...quietArgs(userId, t, cooldownS));
  return r && r.meta && r.meta.changes === 0 ? null : id;
}
export async function addPost(db, userId, threadId, body, viaAi, replyTo, cooldownS) {
  const id = newId(), t = now();
  /* 兩句要一起成立:回覆寫進去、主題的計數與時間更新。D1 的 batch 是一個交易。 */
  const r = await db.batch([
    db.prepare('INSERT INTO posts (id,thread_id,user_id,body,created_at,via_ai,reply_to) SELECT ?,?,?,?,?,?,? WHERE ' + QUIET)
      .bind(id, threadId, userId, body, t, viaAi ? 1 : 0, replyTo || null, ...quietArgs(userId, t, cooldownS)),
    db.prepare('UPDATE threads SET reply_count=reply_count+1, last_reply_at=?, updated_at=? WHERE id=? AND EXISTS (SELECT 1 FROM posts WHERE id=?)').bind(t, t, threadId, id),
  ]);
  return r && r[0] && r[0].meta && r[0].meta.changes === 0 ? null : id;
}
/* 冷卻:同一個人上一篇（主題或回覆）距今幾秒。防連發，不是防弊。 */
export async function lastPostedAt(db, userId) {
  const a = await one(db, 'SELECT MAX(created_at) AS t FROM threads WHERE user_id=?', userId);
  const b = await one(db, 'SELECT MAX(created_at) AS t FROM posts WHERE user_id=?', userId);
  return Math.max((a && a.t) || 0, (b && b.t) || 0);
}
export const setThreadFlag = (db, id, col, v) => {
  if (['solved', 'locked', 'deleted'].indexOf(col) < 0) throw new Error('bad flag');   // 欄位名不吃外部輸入
  return run(db, `UPDATE threads SET ${col}=?, updated_at=? WHERE id=?`, v ? 1 : 0, now(), id);
};
export const deletePost = (db, id) => run(db, 'UPDATE posts SET deleted=1 WHERE id=?', id);
export const getPost = (db, id) => one(db, 'SELECT * FROM posts WHERE id=?', id);

/* 一串裡所有發過言的人（作者＋回覆者），通知用。上限 30 位，再多就不像討論串了。 */
export const threadParticipants = (db, threadId) =>
  all(db, `SELECT DISTINCT user_id FROM posts WHERE thread_id=? AND deleted=0 LIMIT 30`, threadId).then(r => r.map(x => x.user_id));

/* ---------- AI 操作(額度單位) ----------
   一次提問／一次截圖辨識算一次操作;中間跑幾輪工具都算同一次,做到完為止。
   額度以台灣時間的日曆日計(00:00 重置),不是 24 小時滾動 —— 使用者看得懂「今天還剩幾次」。 */
export const twDayStart = () => Math.floor((now() + 8 * 3600) / 86400) * 86400 - 8 * 3600;
export const aiOpsToday = async (db, userId) => {
  const r = await one(db, 'SELECT COUNT(*) AS c FROM ai_ops WHERE user_id=? AND created_at>=?', userId, twDayStart());
  return (r && r.c) || 0;
};
/* freeCap 有給（免費額度）時,「今天還沒滿」直接寫進 INSERT 的條件,滿了就不寫、回 null。
   原本是先 COUNT 再 INSERT：同時送出的請求都數到同一個數字,每人每日上限就被穿過去了
   （跟 saveApplication／spendCredit 同一個理由）。算法與 aiOpsToday 相同：今天所有的操作,含扣點的。 */
export async function createOp(db, userId, kind, ttl, paid, freeCap) {
  const id = newId(), t = now(), exp = t + (ttl || 1800), k = String(kind || 'chat').slice(0, 16);
  if (freeCap != null) {
    const r = await run(db, 'INSERT INTO ai_ops (id,user_id,kind,created_at,expires_at,rounds,paid,last_at) SELECT ?,?,?,?,?,0,0,?' +
      ' WHERE (SELECT COUNT(*) FROM ai_ops WHERE user_id=? AND created_at>=?) < ?',
      id, userId, k, t, exp, t, userId, twDayStart(), freeCap);
    if (!(r && r.meta && r.meta.changes)) return null;
    return { id, created_at: t, expires_at: exp };
  }
  await run(db, 'INSERT INTO ai_ops (id,user_id,kind,created_at,expires_at,rounds,paid,last_at) VALUES (?,?,?,?,?,0,?,?)',
    id, userId, k, t, exp, paid ? 1 : 0, t);
  return { id, created_at: t, expires_at: exp };
}
/* 記一輪。條件式 UPDATE:逾時或輪數用完就不加,changes=0 再查原因。 */
export async function touchOp(db, id, userId, maxRounds) {
  const t = now();
  const r = await run(db, 'UPDATE ai_ops SET rounds=rounds+1, last_at=? WHERE id=? AND user_id=? AND expires_at>=? AND rounds<?',
    t, id, userId, t, maxRounds || 60);
  if (r && r.meta && r.meta.changes > 0) {
    const o = await one(db, 'SELECT rounds FROM ai_ops WHERE id=?', id);
    return { ok: true, rounds: (o && o.rounds) || 1 };
  }
  const o = await one(db, 'SELECT * FROM ai_ops WHERE id=? AND user_id=?', id, userId);
  if (!o) return { ok: false, reason: 'not_found' };
  if (o.expires_at < t) return { ok: false, reason: 'expired' };
  return { ok: false, reason: 'exhausted', rounds: o.rounds };
}
export const aiOpsByUser = (db, since) =>
  all(db, 'SELECT user_id, COUNT(*) AS ops FROM ai_ops WHERE created_at>=? GROUP BY user_id', since || 0);

/* ---------- 申請的 IP 頻率 ---------- */
/* 存玩家 ID 會打外部 API：同一個 IP 一天最多幾次。表沒建（還沒跑 014 遷移）時回 0、不擋。 */
export async function applyIpCount(db, ip, since) {
  try {
    const r = await one(db, 'SELECT COUNT(*) AS n FROM apply_ip WHERE ip=? AND at>=?', ip, since);
    return (r && r.n) || 0;
  } catch (e) { return 0; }
}
export async function logApplyIp(db, ip) {
  try { await run(db, 'INSERT INTO apply_ip (ip, at) VALUES (?, ?)', ip, now()); } catch (e) {}
}

/* ---------- Web Push 訂閱 ---------- */
/* 同一個端點重新登記：本人隨時可以；換人（同一台瀏覽器換帳號登入）要帶得出跟原本一樣的金鑰。
   原本誰送上來就歸誰 —— 只要知道別人的端點網址,就能把那筆訂閱搶到自己名下,對方從此收不到通知。
   金鑰是空的不算對得上（沒帶金鑰登記的那筆,別人也不帶金鑰就能接走）。
   回 false 代表端點在別人名下而且金鑰對不上,沒有寫入。 */
export async function addPushSub(db, userId, s) {
  const r = await run(db, `INSERT INTO push_subs (id,user_id,endpoint,p256dh,auth,ua,created_at) VALUES (?,?,?,?,?,?,?)
                 ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, ua=excluded.ua, fail_n=0
                 WHERE push_subs.user_id=excluded.user_id
                    OR (excluded.p256dh<>'' AND excluded.auth<>''
                        AND IFNULL(push_subs.p256dh,'')=excluded.p256dh AND IFNULL(push_subs.auth,'')=excluded.auth)`,
    newId(), userId, s.endpoint, s.p256dh || '', s.auth || '', String(s.ua || '').slice(0, 200), now());
  return !!(r && r.meta && r.meta.changes);
}
export const deletePushSub = (db, userId, endpoint) => run(db, 'DELETE FROM push_subs WHERE user_id=? AND endpoint=?', userId, endpoint);
export const dropPushSub = (db, id) => run(db, 'DELETE FROM push_subs WHERE id=?', id);
export const bumpPushFail = (db, id) => run(db, 'UPDATE push_subs SET fail_n=fail_n+1 WHERE id=?', id);
export const countPushSubs = async (db, userId) => { const r = await one(db, 'SELECT COUNT(*) AS n FROM push_subs WHERE user_id=?', userId); return r ? (r.n || 0) : 0; };
export const pushSubsByUsers = (db, ids) => ids.length
  ? all(db, `SELECT * FROM push_subs WHERE fail_n < 5 AND user_id IN (${ids.map(() => '?').join(',')})`, ...ids)
  : Promise.resolve([]);
/* 一天內還沒叮過的事件；再舊的就算了（cron 停過一陣子回來不該一次叮爆） */
export const pendingPushEvents = (db, limit) =>
  all(db, 'SELECT id, user_id FROM events WHERE pushed_at IS NULL AND created_at > ? ORDER BY created_at LIMIT ?', now() - 86400, Math.min(100, limit || 50));
export const markPushed = (db, ids) => ids.length
  ? run(db, `UPDATE events SET pushed_at=? WHERE id IN (${ids.map(() => '?').join(',')})`, now(), ...ids)
  : Promise.resolve();

/* ---------- 車隊頁帳號：Discord 直接登入、帳密、QQ 綁定（016_car_accounts.sql） ---------- */

export const userByDiscord = (db, discordId) => one(db, 'SELECT * FROM users WHERE discord_id = ?', discordId);

/* 用 Discord 直接建帳號。google_sub 留 NULL、email 留空字串（寄信那邊會自己跳過沒 email 的人）。
   discord_id 是 UNIQUE —— 兩個分頁同時完成授權時,後到的那個 INSERT 會撞約束,
   這時改撈先建好的那一筆,不要回錯誤。同一個網路今天建太多帳號時回 { limited:true }。 */
export async function createDiscordUser(db, d, ip) {
  if (!(await claimSignup(db, ip))) return { limited: true };
  const t = now(), id = newId();
  try {
    await run(db,
      `INSERT INTO users (id, google_sub, email, name, picture, discord_id, discord_name, is_admin, status, reviewed_at, reviewed_by, created_at, updated_at)
       VALUES (?, NULL, '', ?, ?, ?, ?, 0, 'approved', ?, 'system:auto', ?, ?)`,
      id, String(d.username || '').slice(0, 80), d.avatar || '', d.id, String(d.username || '').slice(0, 80), t, t, t);
  } catch (e) {
    await releaseSignup(db, ip);
    if (!/UNIQUE|constraint/i.test(String((e && e.message) || e))) throw e;
  }
  return userByDiscord(db, d.id);
}

/* 綁定 Discord（已登入的帳號）。不再把別人身上的同一個 discord_id 清掉 ——
   那會讓只靠 Discord 登入的帳號變成孤兒(再也登不進去)。
   回 { ok } / { taken:true }（被別的帳號綁走了,呼叫端提示使用者）。 */
export async function linkDiscordSafe(db, userId, d) {
  const owner = await userByDiscord(db, d.id);
  if (owner && owner.id !== userId) return { taken: true };
  try {
    await run(db, 'UPDATE users SET discord_id=?, discord_name=?, updated_at=? WHERE id=?',
      d.id, String(d.username || '').slice(0, 80), now(), userId);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return { taken: true };
    throw e;
  }
  return { ok: true };
}

export const passwordOfUser = (db, userId) =>
  one(db, 'SELECT * FROM user_passwords WHERE user_id = ?', userId).catch(() => null);
export const passwordByUsername = (db, username) =>
  one(db, 'SELECT * FROM user_passwords WHERE username = ?', username);

/* 第一次設定帳密。username UNIQUE 撞到 → taken。 */
export async function insertPassword(db, userId, username, hash) {
  const t = now();
  try {
    await run(db, 'INSERT INTO user_passwords (user_id, username, hash, created_at, updated_at) VALUES (?,?,?,?,?)',
      userId, username, hash, t, t);
    return { ok: true };
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return { taken: true };
    throw e;
  }
}
/* 換密碼一定連同工作階段版本一起 +1（同一個交易）：密碼被人改過的帳號,
   本人重設之後攻擊者手上的舊 cookie 要跟著失效,反之亦然。 */
export async function updatePasswordHash(db, userId, hash) {
  await db.batch([
    db.prepare('UPDATE user_passwords SET hash=?, updated_at=? WHERE user_id=?').bind(hash, now(), userId),
    bumpSessionVerStmt(db, userId),
  ]);
  return getUser(db, userId);
}

export const qqOfUser = (db, userId) =>
  all(db, 'SELECT group_openid, member_openid, name, created_at FROM user_qq WHERE user_id = ? ORDER BY created_at', userId)
    .catch(() => []);
export const qqOwner = (db, g, m) =>
  one(db, 'SELECT * FROM user_qq WHERE group_openid = ? AND member_openid = ?', g, m);
export const unlinkQQ = (db, userId, g) =>
  run(db, 'DELETE FROM user_qq WHERE user_id = ? AND group_openid = ?', userId, g);
export const unlinkQQMember = (db, g, m) =>
  run(db, 'DELETE FROM user_qq WHERE group_openid = ? AND member_openid = ?', g, m);

/* ---- 失敗計數（限流） ----
   kind:ip（登入 IP 前綴）/ userip（帳號名|IP 前綴）/ user（帳號名總數）/ okip（帳號名|曾成功登入的 IP 前綴,留 30 天）
        / qqm（QQ 成員送錯碼）/ qqg（同群送錯碼）/ qqall（全站送錯碼）/ qqstart（發碼次數）/ signup（新帳號,見 claimSignup）。
   只記「時間點」,查的時候數視窗內的筆數,不必另外維護計數器的過期。 */
export async function failCount(db, kind, k, windowS) {
  const r = await one(db, 'SELECT COUNT(*) AS n FROM login_fail WHERE kind=? AND k=? AND at>=?', kind, String(k).slice(0, 200), now() - windowS);
  return (r && r.n) || 0;
}
export async function addFail(db, pairs) {
  const t = now();
  const st = db.prepare('INSERT INTO login_fail (kind, k, at) VALUES (?,?,?)');
  const batch = pairs.map(([kind, k]) => st.bind(kind, String(k).slice(0, 200), t));
  /* 順手清掉舊列,表才不會無限長大。okip（曾成功登入的 IP 前綴）要留 30 天,其他一天。 */
  batch.push(db.prepare("DELETE FROM login_fail WHERE at < ? AND kind <> 'okip'").bind(t - 86400));
  batch.push(db.prepare("DELETE FROM login_fail WHERE at < ? AND kind = 'okip'").bind(t - 30 * 86400));
  await db.batch(batch);
}
export const clearFails = (db, kind, k) => run(db, 'DELETE FROM login_fail WHERE kind=? AND k=?', kind, String(k).slice(0, 200));
/* ---- 建立帳號的 IP 上限 ----
   帳號一建立就能用（每個都帶一份 AI 額度、也能發文），所以門檻放在「建立」這一步：同一個 IP 前綴 24 小時最多 SIGNUP_IP_MAX 個新帳號，
   跟以前「同一個 IP 一天最多送出幾次申請」同一個數字。只在真的要新增 users 時才呼叫；已有帳號的人重新登入不算、也不受影響。
   一句條件式 INSERT 就是檢查＋佔位，同時送出很多個也不會超過。沒建成（撞約束）就 releaseSignup 還回去。
   ip 要是 accounts.js 的 ipKey() 之後的值。拿不到 IP 或這張表暫時寫不進去時不擋。 */
export const SIGNUP_IP_MAX = 8;
const noIp = ip => !ip || ip === '0.0.0.0';
export async function claimSignup(db, ip) {
  if (noIp(ip)) return true;
  const t = now();
  try {
    const r = await run(db, `INSERT INTO login_fail (kind, k, at) SELECT 'signup', ?, ?
      WHERE (SELECT COUNT(*) FROM login_fail WHERE kind='signup' AND k=? AND at>?) < ?`, ip, t, ip, t - 86400, SIGNUP_IP_MAX);
    return !!(r && r.meta && r.meta.changes);
  } catch (e) { console.error('claimSignup', e && e.message); return true; }
}
export async function releaseSignup(db, ip) {
  if (noIp(ip)) return;
  try {
    await run(db, "DELETE FROM login_fail WHERE rowid = (SELECT rowid FROM login_fail WHERE kind='signup' AND k=? ORDER BY at DESC LIMIT 1)", ip);
  } catch (e) { console.error('releaseSignup', e && e.message); }
}
/* 記一筆「這個帳號從這個 IP 前綴成功登入過」（同一組只留最新一筆） */
export async function markGoodIp(db, k) {
  const t = now(), key = String(k).slice(0, 200);
  await db.batch([
    db.prepare("DELETE FROM login_fail WHERE kind='okip' AND k=?").bind(key),
    db.prepare("INSERT INTO login_fail (kind, k, at) VALUES ('okip', ?, ?)").bind(key, t),
  ]);
}

/* ---- QQ 綁定碼 ----
   主碼（purpose register/link/reset）的 done_json 狀態：
     NULL                                   未使用
     {"status":"processing"}                機器人那端正在處理（搶碼用的暫態）
     {"status":"await",g,m,n,cc}            第一步完成：(g,m) 送了碼,Worker 回了確認碼 cc,等同一個 QQ 再送 cc
     {"status":"done",...}                  完成（register/link 輪詢兌換後刪列；reset 留著給 resetToken 一次性用）
     {"status":"failed",reason}             作廢。**碼一旦被機器人搶下就絕不放回未使用** ——
                                            碼是公開打在群裡的,放回去等於讓旁觀者接手。
   確認碼是 purpose='confirm' 的另一列（payload {parent,g,m}）,同樣 6 位數、同一個主鍵空間,
   browser_key 用不是 32 位 hex 的值,輪詢永遠對不到它。 */
export async function createQQCode(db, purpose, payload, ip, ttlS, browserKey) {
  const t = now();
  /* 過期很久的碼順手清掉（reset 完成後的 resetToken 要用到該列 10 分鐘,所以留一小時） */
  await run(db, 'DELETE FROM qq_codes WHERE exp < ?', t - 3600);
  for (let i = 0; i < 8; i++) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
    const code = String(n).padStart(6, '0');
    // browserKey 有給（確認碼那種列）就用「前綴:uuid」—— 不是 32 位 hex,輪詢永遠對不到
    const k = browserKey ? browserKey + ':' + crypto.randomUUID()
      : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    try {
      await run(db, 'INSERT INTO qq_codes (code, purpose, payload_json, browser_key, exp, ip, done_json) VALUES (?,?,?,?,?,?,NULL)',
        code, purpose, JSON.stringify(payload || {}), k, t + ttlS, ip || '');
      return { code, k, exp: t + ttlS };
    } catch (e) {
      if (!/UNIQUE|constraint/i.test(String((e && e.message) || e))) throw e;
    }
  }
  throw new Error('無法產生不重複的綁定碼，請稍後再試');
}
export const qqCodeByKey = (db, k) => one(db, 'SELECT * FROM qq_codes WHERE browser_key = ?', k);
export const qqCodeByCode = (db, code) => one(db, 'SELECT * FROM qq_codes WHERE code = ?', code);

/* 搶下這張碼（一次性）：只有把 done_json 從 NULL 改成 processing 的那一次算數。 */
export async function claimQQCode(db, code) {
  const r = await run(db,
    `UPDATE qq_codes SET done_json='{"status":"processing"}' WHERE code=? AND done_json IS NULL AND exp>=?`, code, now());
  return !!(r && r.meta && r.meta.changes);
}
/* 第一步完成：記下送碼的 QQ 身分與確認碼,並把期限延到確認碼的期限（輪詢才不會先喊過期）。 */
export const awaitQQCode = (db, code, done, exp) =>
  run(db, 'UPDATE qq_codes SET done_json=?, exp=? WHERE code=?', JSON.stringify(done), exp, code);
/* 條件式轉換：只有目前 done_json 等於 expect 時才寫入（防兩個請求同時處理同一張碼） */
export async function swapQQCode(db, code, expectJson, done) {
  const r = await run(db, 'UPDATE qq_codes SET done_json=? WHERE code=? AND done_json=?', JSON.stringify(done), code, expectJson);
  return !!(r && r.meta && r.meta.changes);
}
export const finishQQCode = (db, code, done) =>
  run(db, 'UPDATE qq_codes SET done_json=? WHERE code=?', JSON.stringify(done), code);
/* 瀏覽器兌換後就把 browser_key 換掉（兌換即焚）；reset 的列還要留著給 resetToken 用。 */
export const burnQQKey = (db, code) =>
  run(db, 'UPDATE qq_codes SET browser_key=? WHERE code=?',
    'burned:' + crypto.randomUUID(), code);
export const deleteQQCode = (db, code) => run(db, 'DELETE FROM qq_codes WHERE code=?', code);

/* resetToken 一次性：條件式 UPDATE,只有第一次會 changes=1 */
export async function useResetToken(db, code, userId) {
  const r = await run(db,
    `UPDATE qq_codes SET done_json=json_set(done_json, '$.rt_used', 1)
      WHERE code=? AND json_extract(done_json,'$.purpose')='reset'
        AND json_extract(done_json,'$.user_id')=? AND json_extract(done_json,'$.rt_used')=0`, code, userId);
  return !!(r && r.meta && r.meta.changes);
}

/* 橋接 nonce 去重（5 分鐘）。PRIMARY KEY 撞到 = 重放。 */
export async function useBridgeNonce(db, nonce) {
  const t = now();
  try {
    await db.batch([
      db.prepare('DELETE FROM bridge_nonce WHERE at < ?').bind(t - 300),
      db.prepare('INSERT INTO bridge_nonce (nonce, at) VALUES (?, ?)').bind(nonce, t),
    ]);
    return true;
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return false;
    throw e;
  }
}

/* QQ 註冊：建帳號＋帳密＋QQ 身分,三句放同一個 batch（D1 的 batch 是一個交易）,
   帳號名或 QQ 身分任一撞約束就整批不成立,不會留下半套帳號。 */
export async function createQQUser(db, { username, hash, name, g, m, qqName, ip }) {
  if (!(await claimSignup(db, ip))) return { limited: true };
  const t = now(), id = newId();
  try {
    await db.batch([
      db.prepare(`INSERT INTO users (id, google_sub, email, name, picture, is_admin, status, reviewed_at, reviewed_by, created_at, updated_at)
                  VALUES (?, NULL, '', ?, '', 0, 'approved', ?, 'system:auto', ?, ?)`).bind(id, String(name || username).slice(0, 80), t, t, t),
      db.prepare('INSERT INTO user_passwords (user_id, username, hash, created_at, updated_at) VALUES (?,?,?,?,?)')
        .bind(id, username, hash, t, t),
      db.prepare('INSERT INTO user_qq (group_openid, member_openid, user_id, name, created_at) VALUES (?,?,?,?,?)')
        .bind(g, m, id, String(qqName || '').slice(0, 80), t),
    ]);
    return { ok: true, id };
  } catch (e) {
    await releaseSignup(db, ip);
    if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return { taken: true };
    throw e;
  }
}

/* 加綁 QQ。(g,m) 是主鍵：已綁在自己身上就更新名字,綁在別人身上回 taken。 */
export async function linkQQ(db, userId, g, m, qqName) {
  const owner = await qqOwner(db, g, m);
  if (owner && owner.user_id !== userId) return { taken: true };
  if (owner) {
    await run(db, 'UPDATE user_qq SET name=? WHERE group_openid=? AND member_openid=?', String(qqName || '').slice(0, 80), g, m);
    return { ok: true };
  }
  try {
    await run(db, 'INSERT INTO user_qq (group_openid, member_openid, user_id, name, created_at) VALUES (?,?,?,?,?)',
      g, m, userId, String(qqName || '').slice(0, 80), now());
    return { ok: true };
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String((e && e.message) || e))) return { taken: true };
    throw e;
  }
}

/* ---------- Haruki 授權橋接（haruki_grants）：給菜根機器人讀玩家 Haruki 存檔 ----------
   token 由 haruki.js 加密後才進來，這裡只存字串；since 用 created_at（第一次允許的時間，重新允許不變）。 */
export const grantGet = (db, uid) => one(db, 'SELECT * FROM haruki_grants WHERE uid = ?', uid);
export async function grantUpsert(db, { uid, harukiUser, refreshEnc, accessEnc, accessExp, scope }) {
  const t = now();
  await run(db,
    `INSERT INTO haruki_grants (uid, haruki_user, refresh_enc, access_enc, access_exp, scope, created_at, updated_at, revoked_at, last_used_at, fail_n)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0)
     ON CONFLICT(uid) DO UPDATE SET
       haruki_user = COALESCE(excluded.haruki_user, haruki_grants.haruki_user),
       refresh_enc = excluded.refresh_enc, access_enc = excluded.access_enc, access_exp = excluded.access_exp,
       scope = COALESCE(excluded.scope, haruki_grants.scope), updated_at = excluded.updated_at, revoked_at = NULL, fail_n = 0`,
    uid, harukiUser == null ? null : String(harukiUser), refreshEnc, accessEnc == null ? null : accessEnc, accessExp == null ? null : accessExp, scope == null ? null : scope, t, t);
  return grantGet(db, uid);
}
export const grantRevoke = (db, uid) => run(db, 'UPDATE haruki_grants SET revoked_at = ?, updated_at = ? WHERE uid = ? AND revoked_at IS NULL', now(), now(), uid);
/* refresh 成功後寫回新的 access（與輪替後的 refresh），失敗計數歸零 */
export function grantTokens(db, uid, { refreshEnc, accessEnc, accessExp }) {
  const t = now();
  if (refreshEnc) return run(db, 'UPDATE haruki_grants SET refresh_enc = ?, access_enc = ?, access_exp = ?, updated_at = ?, fail_n = 0 WHERE uid = ?', refreshEnc, accessEnc, accessExp, t, uid);
  return run(db, 'UPDATE haruki_grants SET access_enc = ?, access_exp = ?, updated_at = ?, fail_n = 0 WHERE uid = ?', accessEnc, accessExp, t, uid);
}
export const grantFail = (db, uid) => run(db, 'UPDATE haruki_grants SET fail_n = fail_n + 1, updated_at = ? WHERE uid = ?', now(), uid);
export const grantUsed = (db, uid) => run(db, 'UPDATE haruki_grants SET last_used_at = ? WHERE uid = ?', now(), uid);
