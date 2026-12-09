/* 每週摘要信：本週的活動、卡池，以及你的推角相關的卡池與活動。

   誰會收到：在「我的帳號 → 提醒設定」開了 Email 通知、信箱驗證過，而且另外勾了「每週摘要」的人
   （mail_prefs.opt_in 含 weekly；預設不勾）。每封信頁尾都有一鍵取消 Email 的連結。

   什麼時候寄：cron 每分鐘都會叫 runWeeklyDigest，但只有台灣時間週一 10:00 到週三 23:59 這段會動，
   每人每週最多一封（mail_prefs.weekly_at 記上次寄出的時間，寄之前先「認領」，兩輪 cron 重疊也不會重寄）。
   週一寄不完（額度不夠）就隔天接著寄；過了週三還沒寄到的人這週就跳過，摘要講的是「這一週」。

   上限（每日）：
   - 摘要自己一天最多 WEEKLY_CAP 封（MAIL_WEEKLY_CAP 可覆寫）；
   - 而且要留 RESERVE 封給偵測通知與驗證信：全站當天已寄的數字加上去超過 dailyCap − RESERVE 就停。
   - 一輪最多 BATCH 封，每封都要打一次寄信 API。
   寄信服務在退避中（額度、5xx、金鑰失效）就整輪不動；資料抓不到就 30 分鐘後再試。

   推角：讀這個人同步到雲端的設定（prefs 表的 sekai-oshi，網站的推角設定、雲端同步打開才有）。
   沒有就不放推角那一段，不猜。 */

import {
  mailTransport, ensureMailSchema, sendMail, dailyCap, sentToday, unsubUrl, layout, flink, esc, clean,
  siteBase, mailBackoffUntil, mailStateGet, mailStateSet, twDay, optInList,
} from './mail.js';
import { watchSnapshot, daySec, iso2sec, CHARA } from './watch.js';

export const WEEKLY_CAP = 100;
export const RESERVE = 60;
const BATCH = 5;
const DAY = 86400, TW = 8 * 3600;
const nowS = () => Math.floor(Date.now() / 1000);

/* 卡池排程的「UP 角色」用的是短名（遙、杏、初音…），跟 watch.js 的全名不同 */
export const SHORT = {
  1: '一歌', 2: '咲希', 3: '穗波', 4: '志步', 5: '實乃理', 6: '遙', 7: '愛莉', 8: '雫', 9: '心羽', 10: '杏',
  11: '彰人', 12: '冬彌', 13: '司', 14: '笑夢', 15: '寧寧', 16: '類', 17: '奏', 18: '真冬', 19: '繪名', 20: '瑞希',
  21: '初音', 22: '鈴', 23: '連', 24: '流歌', 25: 'MEIKO', 26: 'KAITO',
};

/* 台灣時間的週一 00:00（秒） */
export function weekStart(t) {
  const tw = t + TW, d = new Date(tw * 1000);
  const dow = (d.getUTCDay() + 6) % 7;                 // 週一＝0
  return Math.floor(tw / DAY) * DAY - dow * DAY - TW;
}
/* 寄送時段：週一 10:00 ～ 週三 24:00（台灣時間） */
export function inWindow(t) {
  const off = t - weekStart(t);
  return off >= 10 * 3600 && off < 3 * DAY;
}
const md = (sec) => { const d = new Date((sec + TW) * 1000); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
const span = (a, b) => (a != null ? md(a) : '?') + '–' + (b != null ? md(b) : '?');

/* 本週（ws ～ ws+7 天）有重疊的活動與卡池；推角另外往後看 4 週 */
export function digestItems(events, gachas, oshi, ws) {
  const we = ws + 7 * DAY, far = ws + 28 * DAY;
  const ov = (a, b, s, e) => a != null && b != null && a < e && b > s;
  const evs = (events || []).map(e => ({ id: e.id, name: clean(e.name), s: iso2sec(e.start_at), e: iso2sec(e.aggregate_at || e.closed_at),
    chars: [].concat((e.chapters || []).map(c => +c.character)) }))
    .filter(e => e.name && e.s != null).sort((a, b) => a.s - b.s);
  const gs = (gachas || []).map(g => ({ id: g.id, name: clean(g.n), type: clean(g.t), s: daySec(g.s, 7), e: daySec(g.e, 7) != null ? daySec(g.e, 7) + DAY - 1 : null,
    ch: String(g.ch || '').split(',').map(x => x.trim()).filter(Boolean), ech: clean(g.ech), eid: String(g.eid || ''),
    /* 卡池排程只有日期：顯示照原本的日期，不經過秒數換算（結束日那天整天都還開著） */
    ds: String(g.s || '').replace(/^\d{4}\//, '').replace(/^0/, '').replace(/\/0/, '/') + '–' + String(g.e || '').replace(/^\d{4}\//, '').replace(/^0/, '').replace(/\/0/, '/') }))
    .filter(g => g.name && g.s != null).sort((a, b) => a.s - b.s);
  const out = {
    events: evs.filter(e => ov(e.s, e.e, ws, we)).slice(0, 6).map(e => ({ t: `${e.name}（第 ${e.id} 期）`, d: span(e.s, e.e) })),
    gachas: gs.filter(g => ov(g.s, g.e, ws, we)).slice(0, 10).map(g => ({ t: g.name, d: g.ds + (g.type ? ' · ' + g.type : '') + (g.ch.length ? ' · UP ' + g.ch.join('、') : '') })),
    oshi: null,
  };
  const sn = SHORT[oshi];
  if (sn) {
    const og = gs.filter(g => ov(g.s, g.e, ws, far) && (g.ch.includes(sn) || g.ech === sn)).slice(0, 6)
      .map(g => ({ t: g.name, d: g.ds + (g.ch.includes(sn) ? ' · UP' : ' · 伴生活動加成') }));
    const oe = evs.filter(e => ov(e.s, e.e, ws, far) && e.chars.includes(+oshi)).slice(0, 3).map(e => ({ t: `${e.name}（第 ${e.id} 期）`, d: span(e.s, e.e) + ' · World Link 章節' }));
    out.oshi = { name: CHARA[oshi] || sn, items: og.concat(oe) };
  }
  return out;
}

/* 信件內容 */
export function renderWeekly(env, items, user, ws, unsub) {
  const base = siteBase(env), manage = `${base}/app.html?page=account#ac-mail`, home = `${base}/app.html`;
  const who = clean(user && user.name);
  const range = md(ws) + '–' + md(ws + 6 * DAY);
  const subject = `[SEKAI 資源中心] 本週摘要 ${range}`;
  const sec = (title, list, empty) => [title].concat(list.length ? list.map(x => `· ${x.t}\n  ${x.d}`) : [empty]).join('\n');
  const parts = [
    sec('本週活動', items.events, '這週沒有進行中的活動。'),
    sec('本週卡池', items.gachas, '這週沒有開放中的卡池資料。'),
  ];
  if (items.oshi) parts.push(sec(`你的推角：${items.oshi.name}（接下來四週）`, items.oshi.items, '接下來四週沒有看到推角的卡池或活動。'));
  const foot = '卡池時間多為預測，官方公告為準。';
  const why = '你在 SEKAI 資源中心開啟了 Email 通知，並勾選了「每週摘要」。';
  const text = [who ? `${who} 你好，` : '', '', `本週摘要（${range}，台灣時間）`, '', parts.join('\n\n'), '', foot, '', `打開資源中心：${home}`, '', '--',
    `為什麼會收到這封信：${why}`, `調整提醒設定或取消每週摘要：${manage}`, unsub ? `不想再收到任何 Email（一鍵取消，不必登入）：${unsub}` : '']
    .join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  const html = layout({
    title: '本週摘要', greet: who ? `${who} 你好，` : '', meta: `${range}（台灣時間）`,
    paras: parts.concat([foot]),
    button: { href: home, label: '打開資源中心' },
    footer: [esc(why), flink(manage, '調整提醒設定') + (unsub ? '　·　' + flink(unsub, '不再收到 Email 通知') : '')],
  });
  return { subject, html, text };
}

const capOf = (env) => { const v = Math.floor(Number(env && env.MAIL_WEEKLY_CAP)); return v > 0 ? v : WEEKLY_CAP; };
async function wkSentToday(db, t) { return Number(await mailStateGet(db, 'mail:wk:' + twDay(t))) || 0; }
async function bumpWk(db, t) {
  await db.prepare(`INSERT INTO ops_state (key, val, t) VALUES (?, '1', ?)
    ON CONFLICT(key) DO UPDATE SET val = CAST(CAST(val AS INTEGER) + 1 AS TEXT), t = excluded.t`).bind('mail:wk:' + twDay(t), nowS()).run();
}
async function oshiOf(db, uid) {
  try {
    const r = await db.prepare("SELECT v FROM prefs WHERE user_id = ? AND k = 'sekai-oshi'").bind(uid).first();
    if (!r) return 0;
    let v = r.v; try { v = JSON.parse(v); } catch (e) { /* 舊資料可能是原字串 */ }
    const n = Math.floor(Number(v));
    return n >= 1 && n <= 26 ? n : 0;
  } catch (e) { return 0; }
}

/**
 * 給 cron 呼叫。回 { sent, stopped }。opts.now（秒）、opts.snap（測試用的假資料來源）。
 */
export async function runWeeklyDigest(env, opts) {
  const o = opts || {}, db = env.DB, t = o.now || nowS();
  if (!mailTransport(env)) return { sent: 0, stopped: 'not_configured' };
  if (!inWindow(t)) return { sent: 0, stopped: 'window' };
  await ensureMailSchema(db);
  if (await mailBackoffUntil(db)) return { sent: 0, stopped: 'backoff' };
  const errUntil = Number(await mailStateGet(db, 'mail:wk:err')) || 0;
  if (errUntil > t) return { sent: 0, stopped: 'data_backoff' };
  const left = Math.min(capOf(env) - await wkSentToday(db, t), dailyCap(env) - RESERVE - await sentToday(db));
  if (left <= 0) return { sent: 0, stopped: 'daily_cap' };
  const ws = weekStart(t);
  const rows = (await db.prepare(`SELECT m.user_id, m.email, m.opt_in, m.weekly_at, u.name FROM mail_prefs m JOIN users u ON u.id = m.user_id
    WHERE m.enabled = 1 AND m.email <> '' AND m.verified_at IS NOT NULL AND (',' || m.opt_in || ',') LIKE '%,weekly,%'
      AND COALESCE(m.weekly_at, 0) < ? ORDER BY m.user_id LIMIT ?`).bind(ws, Math.min(BATCH, left)).all()).results || [];
  if (!rows.length) return { sent: 0, stopped: null };

  let events, gachas;
  try {
    const snap = o.snap || watchSnapshot();
    [events, gachas] = await Promise.all([snap.events(), snap.gachas()]);
  } catch (e) {
    await mailStateSet(db, 'mail:wk:err', t + 1800);
    return { sent: 0, stopped: 'data_error' };
  }

  let sent = 0, stopped = null;
  for (const r of rows) {
    if (!optInList(r).includes('weekly')) continue;
    const claim = await db.prepare('UPDATE mail_prefs SET weekly_at = ? WHERE user_id = ? AND COALESCE(weekly_at, 0) < ?').bind(t, r.user_id, ws).run();
    if (claim && claim.meta && claim.meta.changes === 0) continue;
    const items = digestItems(events, gachas, await oshiOf(db, r.user_id), ws);
    let unsub = '';
    try { unsub = await unsubUrl(env, r.user_id); } catch (e) { unsub = ''; }
    const mail = renderWeekly(env, items, { name: r.name }, ws, unsub);
    const headers = unsub ? { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
    const res = await sendMail(env, { to: r.email, subject: mail.subject, html: mail.html, text: mail.text, idempotencyKey: 'wk:' + r.user_id + ':' + ws, headers });
    if (res.ok) { await bumpWk(db, t); sent++; continue; }
    if (res.transient || res.config) {
      /* 額度、5xx、金鑰失效：放回去（這週還會再試），整輪收手 */
      await db.prepare('UPDATE mail_prefs SET weekly_at = ? WHERE user_id = ?').bind(r.weekly_at == null ? null : r.weekly_at, r.user_id).run();
      stopped = res.code || 'error';
      break;
    }
    /* 這一封本身寄不出去（地址被拒…）：這週就不再試 */
  }
  return { sent, stopped };
}
