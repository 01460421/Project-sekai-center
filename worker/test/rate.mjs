/* 全站滿意度評分（rate.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/rate.mjs */
import { DatabaseSync } from 'node:sqlite';
import { handleRate, rateStats, checkRating, cleanAreas, _resetRate, MAX_COMMENT, PER_DAY } from '../src/rate.js';
import { migrationState } from '../src/dashboard.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; } });
/* batch：D1 是一筆交易，其中一句失敗整批還原 */
const batch = async sts => { sq.exec('BEGIN'); try { const out = []; for (const s of sts) out.push(await s.run()); sq.exec('COMMIT'); return out; } catch (e) { sq.exec('ROLLBACK'); throw e; } };
const env = { DB: { prepare: sql => mk(sql), batch }, SITE_BASE: 'https://project-sekai-center.com', SESSION_SECRET: 'test-secret' };
_resetRate();
const SITE = 'https://project-sekai-center.com', W = 'https://games.project-sekai-center.com';
let who = null;
const call = async (path, o = {}) => {
  const headers = Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.origin === null ? {} : { Origin: o.origin || SITE });
  const method = o.method || (o.body !== undefined ? 'POST' : 'GET');
  const req = new Request(W + path, { method, headers, body: method === 'GET' || method === 'OPTIONS' ? undefined : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)) });
  const r = await handleRate(req, env, new URL(req.url), async () => who);
  let b = null; try { b = await r.json(); } catch (e) {}
  return { s: r.status, b, h: r.headers };
};
const post = (body, o = {}) => call('/rate', Object.assign({ body }, o));
const CID = n => ('cid' + n).padEnd(20, 'x');

/* ---- 驗證（純函式） ---- */
ok(JSON.stringify(cleanAreas(['music', 'ui', 'music'])) === '["music","ui"]' && cleanAreas(undefined).length === 0, '區塊代號去重；沒帶當空的');
ok(cleanAreas(['music', 'hack']) === null && cleanAreas('music') === null && cleanAreas([1]) === null, '不認得的代號、不是陣列都算錯');
ok(checkRating({ stars: 0 }).error === 'bad_stars' && checkRating({ stars: 6 }).error === 'bad_stars' && checkRating({ stars: 4.5 }).error === 'bad_stars' && checkRating({ stars: '5' }).error === 'bad_stars' && checkRating({}).error === 'bad_stars', '星數只收 1～5 的整數');
ok(checkRating({ stars: 5, comment: 'x'.repeat(MAX_COMMENT + 1) }).error === 'comment_too_long', '留言超過 ' + MAX_COMMENT + ' 字不收');
ok(checkRating({ stars: 5, comment: 'x'.repeat(MAX_COMMENT) }).row.comment.length === MAX_COMMENT, '剛好 ' + MAX_COMMENT + ' 字可以');
ok(checkRating({ stars: 5, comment: { a: 1 } }).error === 'bad_comment', '留言不是字串不收');
const cr = checkRating({ stars: 3, page: '<script>', lang: 'en', ver: 'abc123', plat: 'fridge', cid: 'short' }).row;
ok(cr && cr.page === null && cr.lang === 'en' && cr.ver === 'abc123' && cr.plat === null && cr.cid === null, '附帶資訊不合格就當沒帶，不擋評分', cr);

/* ---- 送出 ---- */
let r = await post({ stars: 4, likes: ['event', 'music'], improves: ['speed'], comment: '  很好用\u0001  ', page: 'home', lang: 'zh-TW', ver: '1a2b3c4d5e', plat: 'phone', cid: CID(1) });
ok(r.s === 200 && r.b.ok && r.b.replaced === false, '收一筆', r);
ok(r.h.get('access-control-allow-origin') === SITE && r.h.get('access-control-allow-credentials') === 'true', 'CORS 跟 /report 一樣');
let row = sq.prepare('SELECT * FROM site_rating ORDER BY id DESC LIMIT 1').get();
ok(row && row.stars === 4 && row.likes === 'event,music' && row.improves === 'speed' && row.comment === '很好用' && row.page === 'home' && row.plat === 'phone' && row.lang === 'zh-TW', '各欄位存對；留言去掉控制字元與空白', row);
ok(row && row.ip.length === 24 && !row.ip.includes('1.1.1.1') && row.uid.length === 24 && !row.uid.includes('cid1'), 'IP 與 cid 都只存雜湊', row);
ok(!Object.keys(row).some(k => /mail|name|ua|cookie/i.test(k)), '表上沒有個資欄位', Object.keys(row));

ok((await call('/rate', { method: 'OPTIONS' })).s === 204, 'preflight 回 204');
ok((await post({ stars: 5 }, { origin: 'https://evil.example' })).s === 403, '別的網站送來的不收');
ok((await post({ stars: 5 }, { origin: null })).s === 403, '沒有 Origin（非瀏覽器）不收');
ok((await call('/rate')).s === 405, 'GET /rate 不行');
ok((await post({ stars: 9 }, { ip: '9.9.9.1' })).s === 400, '星數錯回 400');
ok((await post({ stars: 5, likes: ['nope'] }, { ip: '9.9.9.1' })).s === 400, '區塊代號錯回 400');
ok((await post({ stars: 5, comment: 'x'.repeat(501) }, { ip: '9.9.9.1' })).s === 400, '留言太長回 400');
ok((await post('{bad', { ip: '9.9.9.1' })).s === 400, 'JSON 壞掉回 400');
ok((await post('x'.repeat(9000), { ip: '9.9.9.1' })).s === 413, '整個請求太大回 413');
ok(sq.prepare("SELECT COUNT(*) AS n FROM site_rating").get().n === 1, '被拒絕的都沒有寫進 D1');

/* ---- 30 天內同一個人：以新的為準 ---- */
r = await post({ stars: 2, improves: ['ui'], cid: CID(1) }, { ip: '1.1.1.2' });
ok(r.s === 200 && r.b.replaced === true, '同一個 cid 30 天內再評：覆蓋舊的（換了 IP 也認得）', r);
ok(sq.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE replaced = 0').get().n === 1 && sq.prepare('SELECT stars FROM site_rating WHERE replaced = 0').get().stars === 2, '統計只算最新那筆');
sq.prepare('UPDATE site_rating SET created_at = created_at - 31 * 86400000').run();
r = await post({ stars: 5, cid: CID(1) }, { ip: '1.1.1.3' });
ok(r.s === 200 && r.b.replaced === false && sq.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE replaced = 0').get().n === 2, '超過 30 天再評：算新的一筆', r);
r = await post({ stars: 3 }, { ip: '5.5.5.5' }); await post({ stars: 1 }, { ip: '5.5.5.5' });
ok(sq.prepare("SELECT COUNT(*) AS n FROM site_rating WHERE replaced = 0 AND uid LIKE 'ip-%'").get().n === 1, '沒有 cid：用 IP 雜湊認人');

/* ---- 限流：同一個 IP 24 小時 3 次 ---- */
for (let i = 0; i < PER_DAY; i++) { r = await post({ stars: 5, cid: CID('rl' + i) }, { ip: '7.7.7.7' }); ok(r.s === 200, '同一個 IP 第 ' + (i + 1) + ' 次還收', r); }
r = await post({ stars: 5, cid: CID('rl9') }, { ip: '7.7.7.7' }); ok(r.s === 429 && r.b.error === 'too_many', '第 ' + (PER_DAY + 1) + ' 次回 429（換 cid 也一樣）', r);
r = await post({ stars: 5 }, { ip: '8.8.8.8' }); ok(r.s === 200, '換 IP 不受影響', r);
sq.prepare("UPDATE site_rating SET created_at = created_at - 25 * 3600000 WHERE ip = (SELECT ip FROM site_rating ORDER BY id DESC LIMIT 1 OFFSET 1)").run();   // 倒數第二筆是 7.7.7.7 的
r = await post({ stars: 5, cid: CID('rl9') }, { ip: '7.7.7.7' }); ok(r.s === 200, '過了 24 小時又可以', r);

/* ---- 管理用：權限 ---- */
who = null;
r = await call('/rate/stats'); ok(r.s === 403 && r.b.error === 'not_signed_in', '沒登入看不到統計', r);
who = { id: 'u1', is_admin: 0 };
r = await call('/rate/stats'); ok(r.s === 403 && r.b.error === 'not_admin', '不是管理員看不到統計（403）', r);
who = { id: 'adm', is_admin: 1 };
ok((await call('/rate/nope')).s === 404, '亂打的路徑回 404');
ok((await call('/rate/stats', { body: {} })).s === 405, '統計只能 GET');

/* ---- 統計的數學：另開一個乾淨的資料庫，自己塞已知的資料 ---- */
sq.exec('DELETE FROM site_rating');
const NOW = Date.UTC(2026, 11, 2, 4, 0, 0);   // 台灣 2026/12/02（週三）12:00
const ins = (daysAgo, stars, o = {}) => sq.prepare('INSERT INTO site_rating (created_at, uid, ip, stars, likes, improves, comment, plat, replaced) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  .run(NOW - daysAgo * 86400e3, 'u' + Math.random(), 'ip', stars, o.likes || null, o.improves || null, o.comment || null, o.plat || null, o.rep ? 1 : 0);
// 照時間先後塞（id 越大越新，跟正式環境一樣）
ins(100, 5, { likes: 'db', comment: 'D' });
ins(40, 2, { likes: 'gacha', plat: 'twa' });
ins(10, 1, { improves: 'speed', comment: 'C', plat: 'pwa' });
ins(3, 3, { improves: 'speed,ui', comment: 'B', plat: 'phone' });
ins(2, 1, { rep: 1, comment: 'replaced' });   // 被覆蓋的不算
ins(1, 4, { likes: 'music', improves: 'speed', plat: 'desktop' });
ins(0, 5, { likes: 'event,music', comment: 'A', plat: 'phone' });
let st = await rateStats(env.DB, { now: NOW, limit: 2, weeks: 4 });
ok(st.d30.n === 4 && st.d30.avg === 3.25 && JSON.stringify(st.d30.dist) === '[1,0,1,1,1]', '近 30 天：份數、平均、分布', st.d30);
ok(st.d90.n === 5 && st.d90.avg === 3 && JSON.stringify(st.d90.dist) === '[1,1,1,1,1]', '近 90 天', st.d90);
ok(st.all.n === 6 && st.all.avg === 3.33, '全部（四捨五入到小數兩位）', st.all);
ok(st.weekly.length === 4 && st.weekly.every((w, i) => !i || w.start - st.weekly[i - 1].start === 7 * 86400e3), '每週：4 週、每格相隔 7 天', st.weekly);
const lastW = st.weekly[3], prevW = st.weekly[2];
ok(new Date(lastW.start + 8 * 3600e3).getUTCDay() === 1 && new Date(lastW.start + 8 * 3600e3).getUTCHours() === 0, '每週從台灣時間週一 00:00 開始', new Date(lastW.start).toISOString());
ok(lastW.n === 2 && lastW.avg === 4.5 && prevW.n === 1 && prevW.avg === 3 && st.weekly[1].n === 1 && st.weekly[1].avg === 1 && st.weekly[0].n === 0 && st.weekly[0].avg === null, '每週的份數與平均（沒人評的週是 null）', st.weekly);
ok(st.likes.music === 2 && st.likes.event === 1 && st.likes.gacha === 1 && st.likes.db === 0 && st.improves.speed === 3 && st.improves.ui === 1 && st.improves.calc === 0, '近 90 天「最喜歡」「最想改進」的次數（90 天前的不算）', [st.likes, st.improves]);
ok(st.plat.phone === 2 && st.plat.desktop === 1 && st.plat.pwa === 1 && st.plat.twa === 1, '平台分布', st.plat);
ok(st.comments.length === 2 && st.comments[0].comment === 'A' && st.comments[1].comment === 'B' && st.more === true && st.comments_total === 4, '留言：新的在前、分頁、被覆蓋的不列', st.comments);
ok(JSON.stringify(st.comments[0].likes) === '["event","music"]' && st.comments[0].stars === 5, '留言附星數與勾的區塊');
const st2 = await rateStats(env.DB, { now: NOW, limit: 2, before: st.comments[1].id });
ok(st2.comments.length === 2 && st2.comments[0].comment === 'C' && st2.comments[1].comment === 'D' && st2.more === false, '下一頁（before＝上一頁最後一筆的 id）', st2.comments);
r = await call('/rate/stats?limit=1');
ok(r.s === 200 && r.b.comments.length === 1 && r.b.more === true && Array.isArray(r.b.weekly) && r.b.weekly.length === 12, '管理員從 HTTP 拿得到統計（預設 12 週）', r.b && Object.keys(r.b));

/* ---- 後台「系統健康」不會把 site_rating 當成缺 migration ---- */
const ms = migrationState([{ name: 'site_rating', sql: 'CREATE TABLE site_rating (id INTEGER)' }]);
ok(!ms.some(m => /site_rating|rate/i.test(m.file + m.marker)), 'site_rating 不在 MIGRATIONS 裡（自己建的表）');

{ /* 覆蓋舊評分與寫新的一筆是同一筆交易：新的寫不進去，舊的不能被標成 replaced */
  const cid = CID('atom');
  await post({ stars: 4, cid }, { ip: '6.1.1.1' });
  const real = env.DB;
  env.DB = { prepare: sql => (/^INSERT INTO site_rating/.test(sql) ? mk('INSERT INTO no_such_table VALUES (?,?,?,?,?,?,?,?,?,?,?,?)') : mk(sql)), batch };
  const bad = await post({ stars: 1, cid }, { ip: '6.1.1.2' });
  env.DB = real;
  const uid = sq.prepare('SELECT uid FROM site_rating ORDER BY id DESC LIMIT 1').get().uid;
  ok(bad.s === 500 && bad.b.error === 'server_error' && bad.h.get('access-control-allow-origin') === SITE, 'D1 出錯回 500 JSON（帶 CORS）', bad);
  ok(sq.prepare('SELECT COUNT(*) AS n FROM site_rating WHERE uid = ? AND replaced = 0 AND stars = 4').get(uid).n === 1, '新的沒寫成：舊評分還在統計裡');
  who = { id: 'u1', is_admin: 1 };
  const fr = await call('/rate/stats?limit=1.5&weeks=2.5');
  ok(fr.s === 200 && fr.b.weekly.length === 2 && fr.b.comments.length <= 1, 'limit／weeks 帶小數：取整，不報錯', fr);
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
