/* 站內「回報問題」（report.js）的回歸測試。D1 用 node:sqlite 模擬。用法：node worker/test/report.mjs */
import { DatabaseSync } from 'node:sqlite';
import { handleReport, checkImage, cleanInfo, _resetReport, MAX_DESC, PER_HOUR } from '../src/report.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { const r = sq.prepare(sql).run(...norm(args)); return { meta: { changes: Number(r.changes) } }; } });
const env = { DB: { prepare: sql => mk(sql) }, SITE_BASE: 'https://project-sekai-center.com', SESSION_SECRET: 'test-secret' };
_resetReport();
const SITE = 'https://project-sekai-center.com', W = 'https://games.project-sekai-center.com';
let who = null;   // 目前登入的人（null＝沒登入）
const call = async (path, o = {}) => {
  const headers = Object.assign({ 'content-type': 'application/json', 'cf-connecting-ip': o.ip || '1.1.1.1' }, o.origin === null ? {} : { Origin: o.origin || SITE });
  const method = o.method || (o.body !== undefined ? 'POST' : 'GET');
  const req = new Request(W + path, { method, headers, body: method === 'GET' || method === 'OPTIONS' ? undefined : (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)) });
  const r = await handleReport(req, env, new URL(req.url), async () => who);
  let b = null; try { b = await r.json(); } catch (e) {}
  return { s: r.status, b, h: r.headers };
};
const post = (body, o = {}) => call('/report', Object.assign({ body }, o));

// 合法的小圖：1x1 webp／jpeg／png 的檔頭就夠了（伺服器只看檔頭與大小）
const webpHead = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(40, 1)]);
const WEBP = 'data:image/webp;base64,' + webpHead.toString('base64');
const PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(30, 2)]).toString('base64');

/* ---- 小工具 ---- */
ok(checkImage('').none && checkImage(null).none, '沒附圖');
ok(checkImage(WEBP).mime === 'image/webp' && checkImage(PNG).mime === 'image/png', '收 webp／png', [checkImage(WEBP), checkImage(PNG)]);
ok(checkImage('data:image/webp;base64,' + Buffer.from('<svg onload=alert(1)>xxxxxxxxxxxxxxxx').toString('base64')).error === 'bad_image', '檔頭不是圖片的不收');
ok(checkImage('data:image/svg+xml;base64,PHN2Zz4=').error === 'bad_image', 'SVG 不收（只收 webp／jpeg／png）');
ok(checkImage('data:image/webp;base64,' + Buffer.concat([webpHead, Buffer.alloc(310 * 1024)]).toString('base64')).error === 'image_too_big', '超過 300 KB 不收');
ok(JSON.stringify(cleanInfo({ page: 'home', cookie: 'x', ls: { a: 1 }, ua: 'UA' })) === '{"page":"home","ua":"UA"}', '自動資訊只留白名單的鍵（cookie、localStorage 之類的一律丟掉）');

/* ---- 送出 ---- */
let r = await post({ d: '  iPad 按播放沒有聲音\u0001  ', page: 'songs', contact: 'me@example.com', img: WEBP,
  info: { page: 'songs', q: { page: 'songs' }, srv: 'tw', lang: 'zh-TW', theme: 'dark', dev: 'iPad · Safari 18', ua: 'Mozilla/5.0 (iPad)', errs: [[1, 'x']], audio: [[0, 'loadstart']], cookie: 'SHOULD_DROP' } });
ok(r.s === 200 && r.b.ok && /^[A-Z2-9]{6}$/.test(r.b.id), '收一筆、回 6 碼短編號', r);
const id1 = r.b && r.b.id;
ok(r.h.get('access-control-allow-origin') === SITE && r.h.get('access-control-allow-credentials') === 'true', 'CORS 跟既有端點一樣（具名來源＋credentials）');
const row = sq.prepare('SELECT * FROM reports WHERE id = ?').get(id1);
ok(row && row.descr === 'iPad 按播放沒有聲音' && row.page === 'songs' && row.dev === 'iPad · Safari 18' && row.status === 'new', '描述去掉控制字元與空白；頁面、裝置分開存', row);
ok(row && row.ip && !row.ip.includes('1.1.1.1') && row.ip.length === 24, 'IP 只存雜湊', row && row.ip);
ok(row && !row.info.includes('SHOULD_DROP') && JSON.parse(row.info).srv === 'tw', '白名單外的鍵沒有寫進 D1', row && row.info);
ok(row && row.img === WEBP && row.img_bytes > 0, '圖片以 data URL 存起來');

const pre = await call('/report', { method: 'OPTIONS' });
ok(pre.s === 204, 'preflight 回 204');
ok((await post({ d: 'x' }, { origin: 'https://evil.example' })).s === 403, '別的網站送來的不收');
ok((await post({ d: 'x' }, { origin: null })).s === 403, '沒有 Origin（非瀏覽器）不收');
ok((await call('/report')).s === 405, 'GET /report 不行');
ok((await post({ d: '   ' })).s === 400, '描述必填');
ok((await post({ d: 'x'.repeat(MAX_DESC + 1) })).s === 400, '描述最多 ' + MAX_DESC + ' 字');
ok((await post('{bad')).s === 400, 'JSON 壞掉回 400');
ok((await post({ d: 'x', info: { errs: ['y'.repeat(40 * 1024)] } })).s === 413, '自動資訊超過 32 KB 回 413');
ok((await post({ d: 'x', img: 'data:image/gif;base64,R0lGODlh' })).s === 400, '圖片格式不對回 400');
ok((await post('x'.repeat(500 * 1024))).s === 413, '整個請求太大回 413');

/* ---- 限流：同一個 IP 每小時 10 筆 ---- */
for (let i = 0; i < PER_HOUR - 1; i++) await post({ d: '第 ' + i + ' 筆' }, { ip: '3.3.3.3' });
r = await post({ d: '第 10 筆' }, { ip: '3.3.3.3' }); ok(r.s === 200, '同一個 IP 第 10 筆還收', r);
r = await post({ d: '第 11 筆' }, { ip: '3.3.3.3' }); ok(r.s === 429 && r.b.error === 'too_many', '第 11 筆回 429', r);
r = await post({ d: '別人' }, { ip: '4.4.4.4' }); ok(r.s === 200, '換 IP 不受影響', r);
sq.prepare("UPDATE reports SET created_at = created_at - 3700000 WHERE ip = (SELECT ip FROM reports WHERE descr = '第 10 筆')").run();
r = await post({ d: '一小時後' }, { ip: '3.3.3.3' }); ok(r.s === 200, '過了一小時又可以送', r);

/* ---- 管理用：權限 ---- */
who = null;
r = await call('/report/list'); ok(r.s === 403 && r.b.error === 'not_signed_in', '沒登入看不到列表', r);
who = { id: 'u1', is_admin: 0 };
r = await call('/report/list'); ok(r.s === 403 && r.b.error === 'not_admin', '不是管理員看不到列表', r);
r = await call('/report/' + id1); ok(r.s === 403, '不是管理員看不到單筆', r);
who = { id: 'adm', is_admin: 1 };
r = await call('/report/list');
ok(r.s === 200 && r.b.items.length >= 10 && r.b.items[0].at >= r.b.items[r.b.items.length - 1].at, '管理員看得到列表（新的在前）', r.b && r.b.counts);
const it = r.b.items.find(x => x.id === id1);
ok(it && it.page === 'songs' && it.dev === 'iPad · Safari 18' && it.img > 0 && it.contact === true && !('info' in it), '列表有頁面、描述開頭、裝置，不帶圖片與完整資訊', it);
r = await call('/report/list?limit=3'); ok(r.b.items.length === 3 && r.b.more === true, 'limit 與還有更多');
r = await call('/report/' + id1.toLowerCase());
ok(r.s === 200 && r.b.descr === 'iPad 按播放沒有聲音' && r.b.img === WEBP && r.b.info.srv === 'tw' && r.b.contact === 'me@example.com', '單筆有完整描述、聯絡方式、資訊與圖片', r.b && Object.keys(r.b));
ok((await call('/report/ZZZZZZ')).s === 404, '沒有這筆回 404');
ok((await call('/report/../../x')).s === 404, '亂打的路徑回 404');

/* ---- 標記已處理 ---- */
r = await call('/report/' + id1 + '/done', { body: { done: true }, origin: 'https://evil.example' }); ok(r.s === 403, '標記要本站 Origin', r);
r = await call('/report/' + id1 + '/done', { body: { done: true } }); ok(r.s === 200 && r.b.status === 'done', '標記已處理', r);
ok(sq.prepare('SELECT status, done_by FROM reports WHERE id = ?').get(id1).done_by === 'adm', '記下誰處理的');
r = await call('/report/list'); ok(!r.b.items.some(x => x.id === id1) && r.b.counts.done === 1, '預設列表只列未處理', r.b.counts);
r = await call('/report/list?status=done'); ok(r.b.items.length === 1 && r.b.items[0].id === id1, '已處理分頁');
r = await call('/report/list?status=all'); ok(r.b.items.some(x => x.id === id1), '全部分頁');
r = await call('/report/' + id1 + '/done', { body: { done: false } }); ok(r.s === 200 && r.b.status === 'new', '改回未處理', r);
r = await call('/report/ZZZZZZ/done', { body: { done: true } }); ok(r.s === 404, '標記不存在的回 404', r);

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
