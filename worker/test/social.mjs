/* 帳號、通知、社群這一批新端點的回歸測試。D1 用 node:sqlite 模擬，Gmail 用假 fetch。
   用法：node worker/test/social.mjs   任何一項失敗就 exit 1。
   涵蓋：每週摘要信（只寄勾選的人、時段、每日上限、每週一封、推角段落）、客服回覆 Email（要另外同意）、
   提醒設定的 opt_in、設定跨裝置同步（較新的為準）、公開個人頁（白名單、跳脫、取消公開）、
   站內公告（依伺服器與語言、連結白名單、後台增刪）、意見回饋的頁面狀態（白名單）、後台「沒人用」的每頁統計。 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { _resetMailSchema, ensureMailSchema, flushMail, catOf } from '../src/mail.js';
import { runWeeklyDigest, weekStart, inWindow, digestItems, renderWeekly, WEEKLY_CAP } from '../src/weekly.js';
import { handleApi } from '../src/api.js';
import { handleAdmin } from '../src/admin.js';
import { handlePubPublic, cleanPub, _resetPub } from '../src/pub.js';
import { handleAnnPublic, cleanLink, annFor, _resetAnn } from '../src/ann.js';
import { cleanState, checkRating } from '../src/rate.js';
import { handleTelemetry, teleReport, _resetTeleSchema, _resetRate } from '../src/telemetry.js';
import { handleSupportBot } from '../src/supportbot.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 500))); if (!c) fail++; };

/* ---------- 假 D1 ---------- */
const SCHEMA = readFileSync(new URL('../sql/schema.sql', import.meta.url), 'utf8');
let sq;
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mkStmt = (sql, args = []) => ({
  bind: (...a) => mkStmt(sql, a),
  first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }),
  run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
  _exec: () => sq.prepare(sql).run(...norm(args)),
});
const DB = { prepare: sql => mkStmt(sql), batch: async sts => sts.map(s => s._exec()) };
const fresh = () => { sq = new DatabaseSync(':memory:'); sq.exec(SCHEMA); _resetMailSchema(); _resetPub(); _resetAnn(); _resetTeleSchema(); _resetRate(); };
const nowS = () => Math.floor(Date.now() / 1000);

/* ---------- 假 fetch：Gmail ---------- */
let sentMails = [];
globalThis.fetch = async (u, init = {}) => {
  const url = String(u);
  if (url.startsWith('https://oauth2')) return new Response(JSON.stringify({ access_token: 'tok', expires_in: 3599 }));
  if (url.includes('gmail')) {
    const raw = Buffer.from(JSON.parse(init.body).raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    sentMails.push(raw);
    return new Response(JSON.stringify({ id: 'gm' + sentMails.length }));
  }
  throw new Error('unexpected fetch ' + url);
};
const GM = { GMAIL_CLIENT_ID: 'cid', GMAIL_CLIENT_SECRET: 'sec', GMAIL_REFRESH_TOKEN: 'rt', GMAIL_SENDER: 'sekai.notify@gmail.com' };
const baseEnv = () => ({ DB, SESSION_SECRET: 'unit-secret', SITE_BASE: 'https://project-sekai-center.com', OAUTH_BASE: 'https://games.test', ...GM });
const addUser = (id, o = {}) => sq.prepare("INSERT INTO users (id, google_sub, email, name, status, is_admin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, 1)")
  .run(id, o.g || null, o.email || '', o.name || id, o.status || 'approved', o.admin ? 1 : 0);
const U = id => sq.prepare('SELECT * FROM users WHERE id = ?').get(id);
const mailOn = (uid, opt) => sq.prepare("INSERT INTO mail_prefs (user_id, email, verified_at, enabled, since, updated_at, opt_in) VALUES (?, ?, 1, 1, 0, 1, ?)").run(uid, uid + '@example.com', opt || '');
const api = async (env, user, path, body) => {
  const init = body === undefined ? {} : { method: 'POST', headers: { Origin: 'https://games.test', 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const req = new Request('https://games.test' + path, init);
  const res = await handleApi(req, env, new URL(req.url), user);
  return { status: res.status, j: await res.json() };
};

/* ===== 1. 每週摘要：時段與內容 ===== */
{
  // 2026-12-07 是週一。台灣時間週一 10:00 ＝ 02:00Z
  const mon10 = Date.UTC(2026, 11, 7, 2, 0, 0) / 1000;
  ok(weekStart(mon10) === Date.UTC(2026, 11, 6, 16, 0, 0) / 1000, '週的起點是台灣時間週一 00:00');
  ok(weekStart(mon10 + 5 * 86400) === weekStart(mon10), '同一週的週六算同一週');
  ok(inWindow(mon10) && !inWindow(mon10 - 60) && inWindow(mon10 + 2 * 86400) && !inWindow(mon10 + 3 * 86400), '寄送時段：週一 10:00 ～ 週三結束');
  const ws = weekStart(mon10);
  const events = [
    { id: 190, name: '本週活動', start_at: '2026-12-05T07:00:00Z', aggregate_at: '2026-12-13T12:00:00Z' },
    { id: 191, name: '下週活動', start_at: '2026-12-14T07:00:00Z', aggregate_at: '2026-12-22T12:00:00Z', chapters: [{ character: 6, chapter: 1 }] },
    { id: 180, name: '很久以前', start_at: '2026-10-01T07:00:00Z', aggregate_at: '2026-10-09T12:00:00Z' },
  ];
  const gachas = [
    { id: '1', n: '本週卡池', t: '普通限定池', s: '2026/12/05', e: '2026/12/09', ch: '杏, 遙' },
    { id: '2', n: '下下週卡池', t: 'FES池', s: '2026/12/20', e: '2026/12/24', ch: '遙' },
    { id: '3', n: '去年', t: '常駐池', s: '2025/12/05', e: '2025/12/09', ch: '' },
  ];
  const it = digestItems(events, gachas, 6, ws);
  ok(it.events.length === 1 && /本週活動/.test(it.events[0].t), '本週活動只列這週有重疊的', it.events);
  ok(it.gachas.length === 1 && /UP 杏、遙/.test(it.gachas[0].d), '本週卡池附 UP 角色', it.gachas);
  ok(it.oshi && it.oshi.name === '桐谷遙' && it.oshi.items.length === 3, '推角（遙）：四週內的卡池 2 個＋World Link 章節 1 個', it.oshi);
  ok(digestItems(events, gachas, 0, ws).oshi === null, '沒有推角就不放推角段落');
  const m = renderWeekly(baseEnv(), it, { name: '<b>小明</b>' }, ws, 'https://games.test/mail/unsub?t=x');
  ok(/本週摘要 12\/7–12\/13/.test(m.subject), '主旨含本週日期', m.subject);
  ok(m.html.includes('&lt;b&gt;小明&lt;/b&gt;') && !m.html.includes('<b>小明'), 'HTML 跳脫使用者名稱');
  ok(m.text.includes('mail/unsub') && m.text.includes('卡池時間多為預測'), '純文字版有退訂連結與預測說明');
}

/* ===== 2. 每週摘要：誰收得到、上限、一週一封 ===== */
fresh();
{
  const env = baseEnv();
  await ensureMailSchema(DB);
  const mon10 = Date.UTC(2026, 11, 7, 2, 5, 0) / 1000;
  const snap = { events: async () => [{ id: 190, name: '本週活動', start_at: '2026-12-05T07:00:00Z', aggregate_at: '2026-12-13T12:00:00Z' }],
    gachas: async () => [{ id: '1', n: '本週卡池', t: 'FES池', s: '2026/12/05', e: '2026/12/09', ch: '遙' }] };
  addUser('a'); mailOn('a', 'weekly');
  addUser('b'); mailOn('b', '');                 // 沒勾每週摘要
  addUser('c'); mailOn('c', 'support,weekly');
  addUser('d'); sq.prepare("INSERT INTO mail_prefs (user_id, email, verified_at, enabled, since, updated_at, opt_in) VALUES ('d', 'd@example.com', NULL, 1, 0, 1, 'weekly')").run();   // 沒驗證
  sq.prepare("INSERT INTO prefs (user_id, k, v, updated_at) VALUES ('a', 'sekai-oshi', '\"6\"', 1)").run();
  sentMails = [];
  let r = await runWeeklyDigest(env, { now: mon10 - 3 * 3600, snap });
  ok(r.stopped === 'window' && !sentMails.length, '週一 10:00 之前不寄', r);
  r = await runWeeklyDigest(env, { now: mon10, snap });
  ok(r.sent === 2 && sentMails.length === 2, '只寄給勾了每週摘要、信箱驗證過的人', r);
  ok(sentMails.some(x => x.includes('To: a@example.com')) && sentMails.some(x => x.includes('To: c@example.com')), '收件人是 a 與 c');
  const aMail = sentMails.find(x => x.includes('To: a@example.com'));
  const aBody = Buffer.from(aMail.split('Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString('utf8');
  ok(aBody.includes('你的推角：桐谷遙'), '有同步推角的人：信裡有推角段落', aBody.slice(0, 300));
  ok(aMail.includes('List-Unsubscribe-Post: List-Unsubscribe=One-Click'), '摘要信也有一鍵退訂標頭');
  r = await runWeeklyDigest(env, { now: mon10 + 60, snap });
  ok(r.sent === 0 && sentMails.length === 2, '同一週不重寄', r);
  r = await runWeeklyDigest(env, { now: mon10 + 7 * 86400, snap });
  ok(r.sent === 2, '下一週再寄一次', r);

  // 每日上限：摘要自己的上限
  sentMails = [];
  for (let i = 0; i < 12; i++) { addUser('u' + i); mailOn('u' + i, 'weekly'); }
  const env2 = { ...env, MAIL_WEEKLY_CAP: '3' };
  const nextMon = mon10 + 14 * 86400;
  r = await runWeeklyDigest(env2, { now: nextMon, snap });
  ok(r.sent === 3 && r.stopped === null, '一輪最多寄到當日上限', r);
  r = await runWeeklyDigest(env2, { now: nextMon + 60, snap });
  ok(r.sent === 0 && r.stopped === 'daily_cap', '當天的摘要額度用完就停', r);
  r = await runWeeklyDigest(env2, { now: nextMon + 86400, snap });
  ok(r.sent === 3, '隔天（週二）接著寄', r);
  // 全站額度要留給偵測通知：dailyCap − 預留 已經滿了就不寄摘要
  const env3 = { ...env, MAIL_DAILY_CAP: '61' };
  r = await runWeeklyDigest(env3, { now: nextMon + 2 * 86400, snap });
  ok(r.stopped === 'daily_cap', '全站額度只剩預留給偵測通知的量：摘要不寄', r);
  ok(WEEKLY_CAP > 0, '預設的每日上限存在');
  // 資料抓不到：不認領任何人、30 分鐘後再試
  const bad = { events: async () => { throw new Error('down'); }, gachas: async () => [] };
  addUser('late'); mailOn('late', 'weekly');
  r = await runWeeklyDigest(env, { now: nextMon + 2 * 86400 + 600, snap: bad });
  ok(r.stopped === 'data_error' && sq.prepare("SELECT weekly_at FROM mail_prefs WHERE user_id = 'late'").get().weekly_at == null, '資料抓不到：不算寄過', r);
}

/* ===== 3. 客服回覆 Email：要本人同意 ===== */
fresh();
{
  const env = { ...baseEnv(), SUPPORT_BOT_TOKEN: 'x'.repeat(32) };
  await ensureMailSchema(DB);
  addUser('adm', { admin: true, name: '站長' }); addUser('fan', { name: '小明' }); addUser('fan2', { name: '小華' });
  mailOn('fan', 'support'); mailOn('fan2', '');
  ok(catOf({ watch_id: 'qa:abc' }) === 'support', '客服／討論串的通知歸在「客服回覆」類別');
  let r = await api(env, U('fan'), '/api/qa', { kind: 'support', title: '登不進去', body: '一直轉圈' });
  const tid = r.j.id;
  r = await api(env, U('fan2'), '/api/qa', { kind: 'support', title: '另一個問題', body: '請幫忙' });
  const tid2 = r.j.id;
  ok(tid && tid2, '建立兩則客服留言', r);
  sq.prepare('UPDATE posts SET created_at = 0').run(); sq.prepare('UPDATE threads SET created_at = 0').run();
  r = await api(env, U('adm'), '/api/qa/' + tid + '/reply', { body: '請清除快取後再試' });
  ok(r.j.ok, '管理員回覆', r);
  sq.prepare('UPDATE posts SET created_at = 0').run();
  r = await api(env, U('adm'), '/api/qa/' + tid2 + '/reply', { body: '收到了' });
  const evFan = sq.prepare("SELECT * FROM events WHERE user_id = 'fan'").get();
  const evFan2 = sq.prepare("SELECT * FROM events WHERE user_id = 'fan2'").get();
  ok(evFan && evFan.no_mail === 0, '同意了客服回覆：這則通知進寄信佇列', evFan);
  ok(evFan2 && evFan2.no_mail === 1, '沒同意：純站內', evFan2);
  const adminEv = sq.prepare("SELECT no_mail FROM events WHERE user_id = 'adm'").all();
  ok(adminEv.every(e => e.no_mail === 1), '管理員收到的「新的客服留言」仍是純站內');
  sentMails = [];
  const f = await flushMail(env);
  ok(f.sent === 1 && sentMails.length === 1 && sentMails[0].includes('To: fan@example.com'), 'flushMail 只寄給同意的人', f);
  // 同意之後又取消：還在佇列裡的也不寄
  sq.prepare("UPDATE mail_prefs SET opt_in = '' WHERE user_id = 'fan'").run();
  sq.prepare("INSERT INTO events (id, watch_id, user_id, title, body, created_at, no_mail) VALUES ('q2', 'qa:' || ?, 'fan', 't', 'b', ?, 0)").run(tid, nowS());
  await flushMail(env);
  ok(sq.prepare("SELECT mail_error FROM events WHERE id = 'q2'").get().mail_error === 'skip:optin', '取消同意後：佇列裡的客服通知標成 skip:optin');
  // 客服機器人的回覆也一樣看同意
  sq.prepare("UPDATE mail_prefs SET opt_in = 'support' WHERE user_id = 'fan'").run();
  const req = new Request('https://games.test/api/bot/support/reply', { method: 'POST', headers: { 'x-support-token': 'x'.repeat(32) }, body: JSON.stringify({ id: tid, body: '機器人回覆' }) });
  const res = await handleSupportBot(req, env, new URL(req.url));
  ok(res.status === 200, '客服機器人回覆', await res.clone().text());
  const evBot = sq.prepare("SELECT no_mail FROM events WHERE user_id = 'fan' ORDER BY created_at DESC, rowid DESC").get();
  ok(evBot.no_mail === 0, '客服機器人的回覆：同意的人也會寄 Email');

  // 提醒設定：opt_in 只收認得的類別
  r = await api(env, U('fan2'), '/api/mail/settings', { opt_in: ['weekly', 'support', 'evil'] });
  ok(r.j.ok && r.j.mail.opt_in.join(',') === 'support,weekly', 'opt_in 只收認得的類別', r.j);
  ok(r.j.mail.optins.length === 2 && !r.j.mail.cats.some(c => c.k === 'weekly' || c.k === 'support'), '同意類別跟一般類別分開列', r.j.mail);
  r = await api(env, U('fan2'), '/api/mail/settings', { opt_in: [] });
  ok(r.j.mail.opt_in.length === 0, '取消全部同意', r.j);
}

/* ===== 4. 設定跨裝置同步：較新的為準 ===== */
fresh();
{
  const env = baseEnv();
  addUser('s');
  const t = nowS();
  let r = await api(env, U('s'), '/api/prefs/sync', { set: { 'sekai-fav': [1, 2], 'sekai-app-pid': '1234567890123456789' }, at: { 'sekai-fav': t - 100, 'sekai-app-pid': t - 100 } });
  ok(r.j.ok && r.j.wrote.length === 2 && r.j.prefs['sekai-app-pid'] === '1234567890123456789' && r.j.at['sekai-fav'] === t - 100, '第一次同步：全部寫入、回傳每個鍵的時間', r.j);
  r = await api(env, U('s'), '/api/prefs/sync', { set: { 'sekai-fav': [9] }, at: { 'sekai-fav': t - 200 } });
  ok(r.j.wrote.length === 0 && JSON.stringify(r.j.prefs['sekai-fav']) === '[1,2]', '比雲端舊的不會蓋掉雲端', r.j);
  r = await api(env, U('s'), '/api/prefs/sync', { set: { 'sekai-fav': [3] }, at: { 'sekai-fav': t - 10 } });
  ok(r.j.wrote[0] === 'sekai-fav' && JSON.stringify(r.j.prefs['sekai-fav']) === '[3]', '比雲端新的蓋過去', r.j);
  r = await api(env, U('s'), '/api/prefs/sync', { set: { 'sekai-b30-name': 'x' }, at: { 'sekai-b30-name': t + 99999 } });
  ok(r.j.at['sekai-b30-name'] <= nowS(), '裝置時鐘跑太快：時間當作現在', r.j.at);
  r = await api(env, U('s'), '/api/prefs/sync');
  ok(r.status === 200 && r.j.prefs && r.j.at, 'GET 回 prefs 與 at');
  r = await api(env, U('s'), '/api/prefs/sync', { set: [1] });
  ok(r.status === 400, '格式不對回 400', r);
  addUser('p', { status: 'pending' });
  r = await api(env, U('p'), '/api/prefs/sync');
  ok(r.status === 403, '還沒核准的帳號不能同步', r);
}

/* ===== 5. 公開個人頁 ===== */
fresh();
{
  const env = baseEnv();
  addUser('pp');
  ok(cleanPub({ name: 'x', parts: {} }).error === 'empty', '什麼都沒選：不能公開');
  const data = { name: '<script>alert(1)</script>', srv: 'tw', extra: 'drop', parts: {
    cards: { own: 120, total: 1000, by: [{ k: '★4', own: 20, total: 300 }], secret: 1 },
    b30: { rating: 33.456, list: [{ t: '<img src=x onerror=alert(1)>', d: 'master', c: 32.5, m: 'AP' }, { t: 'bad', d: 'evil', c: 999 }] },
    oshi: { id: 6, name: '遙' }, uid: '1234567890' } };
  let r = await api(env, U('pp'), '/api/pub');
  ok(r.j.pub === null, '預設不公開', r.j);
  r = await api(env, U('pp'), '/api/pub', { data });
  ok(r.j.ok && /^https:\/\/games\.test\/u\/[a-z0-9]{10}$/.test(r.j.pub.url) && r.j.pub.parts.join() === 'cards,b30,oshi', '公開：產生亂數網址', r.j);
  const slug = r.j.pub.slug;
  const stored = JSON.parse(sq.prepare('SELECT data FROM pub_profiles').get().data);
  ok(!('extra' in stored) && !('uid' in stored.parts) && !('secret' in stored.parts.cards) && stored.parts.b30.list.length === 1, '只存白名單欄位', stored);
  let res = await handlePubPublic(new Request('https://games.test/u/' + slug), env, new URL('https://games.test/u/' + slug));
  let html = await res.text();
  ok(res.status === 200 && html.includes('&lt;script&gt;') && !html.includes('<script>alert') && !html.includes('<img src=x'), '公開頁：名稱與曲名都有跳脫');
  ok(/content-security-policy/i.test([...res.headers.keys()].join()) && html.includes('og:title'), '公開頁有 CSP 與連結預覽標籤');
  ok(html.includes('33.46') && html.includes('120') && html.includes('遙'), '公開頁顯示持卡、B30、推角');
  res = await handlePubPublic(new Request('https://games.test/u/' + slug + '.json'), env, new URL('https://games.test/u/' + slug + '.json'));
  ok(res.status === 200 && (await res.json()).parts.oshi.id === 6, 'JSON 版本');
  r = await api(env, U('pp'), '/api/pub', { data });
  ok(r.status === 429, '10 秒內不能重複更新', r);
  sq.prepare('UPDATE pub_profiles SET updated_at = updated_at - 60').run();
  r = await api(env, U('pp'), '/api/pub', { data: { ...data, parts: { oshi: data.parts.oshi } } });
  ok(r.j.ok && r.j.pub.slug === slug && r.j.pub.parts.join() === 'oshi', '更新內容沿用同一個網址', r.j);
  r = await api(env, U('pp'), '/api/pub/off', {});
  ok(r.j.ok && r.j.pub === null && !sq.prepare('SELECT COUNT(*) AS n FROM pub_profiles').get().n, '取消公開：整筆刪掉');
  res = await handlePubPublic(new Request('https://games.test/u/' + slug), env, new URL('https://games.test/u/' + slug));
  ok(res.status === 404, '取消公開後網址失效');
  res = await handlePubPublic(new Request('https://games.test/u/../etc'), env, new URL('https://games.test/u/x'));
  ok(res.status === 404, '不合格的網址回 404');
}

/* ===== 6. 站內公告 ===== */
fresh();
{
  const env = baseEnv();
  addUser('ad', { admin: true }); addUser('nb');
  ok(cleanLink('javascript:alert(1)') === '' && cleanLink('data:text/html,x') === '' && cleanLink('//evil.com') === '', '連結：擋 javascript:、data:、//');
  ok(cleanLink('https://x.com/a?b=1') && cleanLink('/event/rank') && cleanLink('app.html?page=gacha'), '連結：https 與本站相對路徑可以');
  const adm = async (user, path, body) => {
    const init = body === undefined ? {} : { method: 'POST', headers: { Origin: 'https://games.test', 'content-type': 'application/json' }, body: JSON.stringify(body) };
    const req = new Request('https://games.test' + path, init);
    const res = await handleAdmin(req, env, new URL(req.url), user);
    return { status: res.status, j: await res.json() };
  };
  let r = await adm(U('nb'), '/admin/ann');
  ok(r.status === 403, '非管理員看不到公告後台');
  r = await adm(U('ad'), '/admin/ann', { text: '台服維護公告', srv: ['tw'], langs: ['zh-TW'], link: 'javascript:x', level: 'warn' });
  ok(r.j.ok && r.j.id, '新增公告', r.j);
  const id1 = r.j.id;
  r = await adm(U('ad'), '/admin/ann', { text: 'JP news for everyone', srv: ['jp'], langs: [] });
  r = await adm(U('ad'), '/admin/ann', { text: '已結束', end: Date.now() - 1000 });
  r = await adm(U('ad'), '/admin/ann', { text: '停用中', enabled: false });
  r = await adm(U('ad'), '/admin/ann', { text: 'x' });
  ok(r.status === 400, '太短的公告不收');
  r = await adm(U('ad'), '/admin/ann', { text: '時間顛倒', start: 2000, end: 1000 });
  ok(r.status === 400, '結束早於開始不收');
  r = await adm(U('ad'), '/admin/ann');
  ok(r.j.ann.length === 4 && r.j.ann.find(a => a.id === id1).link === '' && r.j.ann.find(a => a.id === id1).level === 'warn', '後台看得到全部；危險連結被清掉', r.j.ann);
  const res = await handleAnnPublic(new Request('https://games.test/ann'), env);
  const pub = (await res.json()).ann;
  ok(pub.length === 2 && !pub.some(a => a.text === '已結束' || a.text === '停用中'), '公開端點只給生效中的', pub);
  ok(annFor(pub, 'tw', 'zh-TW').length === 1 && annFor(pub, 'tw', 'en').length === 0 && annFor(pub, 'jp', 'en').length === 1, '依伺服器與語言篩選');
  r = await adm(U('ad'), '/admin/ann', { id: id1, text: '台服維護公告（改）', srv: [], langs: [] });
  ok(r.j.ok, '修改公告');
  r = await adm(U('ad'), '/admin/ann/del', { id: id1 });
  ok(r.j.ok && !sq.prepare('SELECT COUNT(*) AS n FROM site_ann WHERE id = ?').get(id1).n, '刪除公告');
  const req = new Request('https://games.test/admin/ann', { method: 'POST', headers: { Origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{"text":"hack"}' });
  const rr = await handleAdmin(req, env, new URL(req.url), U('ad'));
  ok(rr.status === 403, '別站送來的 POST 擋掉');

  /* 後台回應的 CORS 標頭要跟著「自己那個請求」走（以前 req 存在模組變數，同時進來的請求會互相蓋掉） */
  const get = (origin) => { const q = new Request('https://games.test/admin/log', { headers: { Origin: origin } }); return handleAdmin(q, env, new URL(q.url), U('ad')); };
  const [ra, rb] = await Promise.all([get('https://project-sekai-center.com'), get('http://localhost:5173')]);
  ok(ra.headers.get('access-control-allow-origin') === 'https://project-sekai-center.com' && rb.headers.get('access-control-allow-origin') === 'http://localhost:5173',
    '同時進來的兩個後台請求各拿到自己的 Allow-Origin', [ra.headers.get('access-control-allow-origin'), rb.headers.get('access-control-allow-origin')]);
  r = await adm(U('ad'), '/admin/users/review', null);
  ok(r.status === 400, 'POST 內容是 null：回 400 而不是 500', r);
  for (let i = 0; i < 3; i++) sq.prepare('INSERT INTO admin_log (id, user_id, prompt, reply, created_at) VALUES (?, ?, ?, ?, ?)').run('lg' + i, 'ad', 'p', 'r', i + 1);
  r = await adm(U('ad'), '/admin/log?limit=-1');
  ok(r.status === 200 && r.j.log.length === 1, '稽核紀錄 limit=-1 不會變成不限筆數', r.j.log && r.j.log.length);
}

/* ===== 7. 意見回饋的頁面狀態 ===== */
{
  const st = cleanState({ path: '/event/rank', q: { rankTab: 'border', token: 'abc', email: 'a@b.c', pid: '123', songId: '5' }, srv: 'tw', lang: 'zh-TW', theme: 'dark', vw: 390, vh: 844, dpr: 3, pwa: true, name: '小明', cookie: 'x' });
  ok(st && st.q.rankTab === 'border' && st.q.songId === '5' && !('token' in st.q) && !('email' in st.q) && !('pid' in st.q), '網址參數：敏感名稱整個丟掉', st);
  ok(!('name' in st) && !('cookie' in st) && st.vw === 390 && st.pwa === true, '只留白名單欄位', st);
  ok(cleanState({ path: 'javascript:1' }) === null && cleanState('x') === null, '不合格的整包當沒帶');
  const c = checkRating({ stars: 4, st: { path: '/songs', vw: 1440, vh: 900 } });
  ok(c.row && c.row.st && c.row.st.path === '/songs', '評分帶得進頁面狀態', c);
}

/* ===== 8. 後台「沒人用」：每頁統計 ===== */
fresh();
{
  const env = { ...baseEnv(), SITE_BASE: 'https://project-sekai-center.com' };
  const send = async (pages) => {
    const req = new Request('https://games.test/t', { method: 'POST', headers: { Origin: 'https://project-sekai-center.com', 'User-Agent': 'Mozilla/5.0 Chrome/130', 'CF-Connecting-IP': '1.2.3.' + pages.length, 'content-type': 'text/plain' },
      body: JSON.stringify({ e: pages.map(p => ({ k: 'pv', p, d: 'm' })) }) });
    return handleTelemetry(req, env, new URL(req.url));
  };
  await send(['home', 'home', 'songs']);
  await send(['home']);
  const rep = await teleReport(DB, 30);
  const u = Object.fromEntries(rep.usage.map(x => [x.v, x]));
  ok(rep.usage.length === 2 && u.home.n === 3 && u.songs.n === 1 && u.home.last > 0, 'usage：每一頁的次數與最後時間，不設筆數上限', rep.usage);
  ok(rep.since > 0, '回傳統計起點');
}

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
