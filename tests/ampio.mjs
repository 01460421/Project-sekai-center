/* 播放清單匯入、匯出、分享（js/ampio.js、js/qrcode.js）與音量自動拉平（js/amplevel.js）。
   node tests/ampio.mjs            純函式用真的曲目；畫面用 js/app.min.js（要先跑 tools/build-min.py）
   node tests/ampio.mjs --src      改用 js/app.js　　--node　只跑純函式　　--only=字　只跑那一段畫面　　SHOTS＝截圖資料夾
   音檔是這裡產生的低音量方波，不連外站。 */
import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import * as SS from '../js/songsearch.js'; import { SONG_ALIAS } from '../data/song-alias.js'; import { SONG_META } from '../data/song-meta.js'; import { HI_VOCALS } from '../data/hi-vocals.js'; import { EDGE } from '../data/song-edge.js';
import * as IO from '../js/ampio.js'; import { qr } from '../js/qrcode.js'; import { gainOf } from '../js/amplevel.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), SRC = process.argv.includes('--src'), sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + JSON.stringify(more).slice(0, 900))); };

console.log('格式');
{
  const songs = HI_VOCALS.map(r => ({ id: r[0], title: r[1], composer: (SONG_META[r[0]] || [])[3] || '' })), by = {}; songs.forEach(s => { by[s.id] = s; });
  const every = HI_VOCALS.reduce((a, r) => a.concat(r[5].map(v => [r[0], v[0]])), []), lost = every.filter(([id, v]) => IO.verDecode(id, IO.verCode(id, v)) !== v);
  ok(every.length > 1500 && !lost.length, '每個演唱版本的短碼都還原得回來（' + every.length + ' 個）', lost.slice(0, 5));
  ok(IO.verCode(2, '../x') === '' && IO.verDecode(2, '../../x') === '' && IO.verDecode(2, 'javascript:1') === '', '奇怪的版本碼不收');
  const pl = { name: '通勤', ids: [2, 1, 3], vo: { 2: 'an_0002_01' } }, u = IO.toUrl('https://a.test', pl, (id, p) => p.vo[id] || ''), back = IO.link(u);
  ok(back.name === '通勤' && JSON.stringify(back.items) === '[[2,"an_0002_01"],[1,""],[3,""]]', '連結來回，含演唱版本', [u, back]);
  ok(!/plv/.test(IO.toUrl('https://a.test', pl)) && IO.link('https://project-sekai-center.com/app.html?pln=a&pli=1.2.1a').items.map(x => x[0]).join() === '1,2,46', '沒附版本時跟以前的連結一樣，舊連結照樣能讀');
  const f = IO.read(JSON.stringify(IO.toFile([pl, { name: 'B', ids: [5] }], (id, p) => (p.vo || {})[id] || ''))); ok(f.pls.length === 2 && f.pls[0].items[0].join() === '2,an_0002_01' && f.pls[1].items[0][0] === 5, '檔案來回', f);
  const evil = IO.read('{"v":1,"url":"https://evil.test/x.mp3","pls":[{"name":"<img src=x onerror=1>\\u202e' + 'あ'.repeat(60) + '","items":[["2","https://evil.test/a.mp3"],["__proto__"],[{"a":1}],null,[-3],[1e99]]},null,5,{"name":{},"items":"x"}]}');
  ok(evil.pls.length === 1 && Array.from(evil.pls[0].name).length === 30 && !/\u202e/.test(evil.pls[0].name) && evil.pls[0].items.every(x => (x[0] === 0 || x[0] === 2 || x[0] < 0 || x[0] > 1e6) && x[1] === ''), '亂七八糟的檔案：只留編號，網址與控制字元丟掉、名稱截短', evil);
  ok(IO.read('{"app":"project-sekai-center","data":{"sekai-amp-pls":' + JSON.stringify(JSON.stringify([{ id: 'p1', name: '舊', ids: [1, 2] }])) + '}}').pls[0].items.length === 2, '整站備份檔裡的清單也收');
  ok(IO.read('').error && IO.read('{"a":1}').error && IO.read('https://example.com/?x=1').error && IO.read('a'.repeat(300 * 1024)).error, '空的、不是清單、別的連結、太大：說清楚，不出錯');

  const M = IO.matcher(songs, SS, SONG_ALIAS), t0 = Date.now(), miss = songs.filter(s => { const r = M.line(s.title + (s.composer && s.composer !== '-' ? ' - ' + s.composer : '')); return !(r.how === 'ok' && r.id === s.id) && !(r.how === 'ask' && r.ids.includes(s.id)); }), ask = songs.filter(s => M.line(s.title + ' - ' + s.composer).how === 'ask');
  ok(!miss.length && ask.length <= 12, '自己匯出的文字全部對得回來（' + songs.length + ' 首、' + (Date.now() - t0) + ' 毫秒，同名要選的 ' + ask.length + ' 首）', [miss.slice(0, 8).map(s => [s.title, s.composer, M.line(s.title + ' - ' + s.composer)]), ask.map(s => s.title + '|' + s.composer)]);
  const id = t => songs.find(s => s.title === t).id, is = (l, t) => { const r = M.line(l); return r.how === 'ok' && r.id === id(t); };
  const L = [['1. ロキ', 'ロキ'], ['2) ロキ / みきとP', 'ロキ'], ['・テオ', 'テオ'], ['《Tell Your World》', 'Tell Your World'], ['「Tell Your World」 - livetune', 'Tell Your World'], ['kz - Tell Your World', 'Tell Your World'], ['Tell Your World (SEKAI ver.)', 'Tell Your World'], ['tell your world', 'Tell Your World'], ['roki', 'ロキ'], ['12 ロキ', 'ロキ']];
  ok(L.every(x => is(x[0], x[1])), '編號、括號、作曲在前或在後、羅馬拼音', L.filter(x => !is(x[0], x[1])).map(x => [x, M.line(x[0])]));
  const typo = M.line('Tell Yuor Wrld'); ok(typo.how === 'ask' && typo.ids[0] === id('Tell Your World') || typo.how === 'ok' && typo.id === id('Tell Your World'), '打錯字：列候選讓人選', typo);
  ok(M.line('完全不存在的歌名啦啦啦').how === 'no' && M.line('<script>alert(1)</script>').how !== 'ok' && M.line('constructor').how !== 'ok' && M.line('__proto__').how !== 'ok', '找不到的照實說');
  ok(IO.read('# 甲\nロキ\nテオ\n\n# 乙\nロキ').pls.map(p => p.name + p.lines.length).join() === '甲2,乙1' && IO.read('ロキ\r\nテオ').pls[0].lines.length === 2, '文字裡分好幾個清單'); ok(IO.read(IO.toText([pl, { name: 'B', ids: [3] }], i => by[i])).pls.length === 2, '文字歌單來回');
  ok(IO.unique('a', ['a', 'a (2)']) === 'a (3)' && Array.from(IO.unique('あ'.repeat(30), ['あ'.repeat(30)])).length === 30, '同名加編號，不超過 30 字');
  /* 下面三個圖案已用獨立的解碼器讀過、內容相符；這裡只防之後改壞 */
  const h = s => createHash('sha1').update(qr(s).map(r => r.map(Number).join('')).join('\n')).digest('hex').slice(0, 12), Q = ['https://a.b/', 'https://project-sekai-center.com/app.html?pln=%E9%80%9A%E5%8B%A4&pli=1.2.3', 'https://a.b/?x=' + '0123456789'.repeat(60)].map(h);
  ok(Q.join() === 'fb669582fab8,0052cc14ce4b,fd23378225a0', 'QR 碼圖案沒有變', Q); ok(qr('x'.repeat(3000)) === null && qr('x'.repeat(1300), 25) === null, '太長：回放不下');

  const G = Object.keys(EDGE).map(k => gainOf(EDGE[k][2])), out = Object.keys(EDGE).map((k, i) => EDGE[k][2] + 20 * Math.log10(G[i])), sp = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / a.length); };
  ok(G.every(g => g > .3 && g <= 1) && Math.max(...out) <= -8.99 && sp(out) < sp(Object.keys(EDGE).map(k => EDGE[k][2])) * .6, '拉平：只降不升，最大聲的都降到 -9，差距變小', { max: Math.max(...out), 前: sp(Object.keys(EDGE).map(k => EDGE[k][2])).toFixed(2), 後: sp(out).toFixed(2) });
  ok(gainOf(NaN) === gainOf(-8.2) && gainOf(3) === gainOf(-8.2) && gainOf(-12) === 1, '沒有數值的當一般音量');
  ['js/ampio.js', 'js/qrcode.js', 'js/amplevel.js'].forEach(f => ok(!/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?=|\|\|=|replaceAll/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')), '舊 Safari 相容：' + f));
}
if (process.argv.includes('--node')) { console.log(bad ? bad + ' 項失敗' : '全部通過'); process.exit(bad ? 1 : 0); }

const { chromium } = createRequire(import.meta.url)('playwright');
const wav = (() => { const l = 8000 * 60, b = Buffer.alloc(44 + l, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + l, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(l, 40); for (let i = 44; i < b.length; i++) b[i] = 128 + ((i >> 4) & 1 ? 6 : -6); return b; })();
const TY = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const verOf = (m, f) => new RegExp("(/js/" + m + "\\.js\\?v=[^']+)'").exec(fs.readFileSync(path.join(ROOT, f || 'js/amp.js'), 'utf8'))[1], U = { pg: verOf('playguard'), mix: verOf('ampmix'), amp: verOf('amp', 'js/playerapi.js') };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]);
  if (/^\/aud\//.test(p)) { const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = g ? +g[1] : 0, e = g && g[2] ? +g[2] : wav.length - 1; r.writeHead(g ? 206 : 200, Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'content-length': e - s + 1 }, g && { 'content-range': `bytes ${s}-${e}/${wav.length}` })); return r.end(wav.subarray(s, e + 1)); }
  let f = p === '/' ? '/app.html' : p; if (SRC) f = f.replace('/js/app.min.js', '/js/app.js');
  fs.readFile(path.join(ROOT, f), (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TY[f.split('.').pop()] || 'application/octet-stream' }); r.end(b); });
});
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port;
const br = await chromium.launch(Object.assign({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }, process.env.CHROME && { executablePath: process.env.CHROME }));
async function open(o = {}) {
  const ctx = await br.newContext({ serviceWorkers: 'block', viewport: o.vp || { width: 360, height: 740 }, userAgent: o.ua, hasTouch: true, isMobile: true, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.route(u => u.hostname !== '127.0.0.1', r => r.abort());
  await ctx.addInitScript(pl => { try { ['sekai-guide-done', 'sekai-guide-hide', 'sekai-lang-ask', 'sekai-survey-done'].forEach(k => localStorage.setItem(k, '1')); if (pl && !localStorage.getItem('sekai-amp-pls')) localStorage.setItem('sekai-amp-pls', JSON.stringify(pl)); } catch (e) {} }, o.pls || null);
  if (o.ro) await ctx.addInitScript(() => Object.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, get: () => 1, set() {} }));
  const p = await ctx.newPage(); p.err = []; p.on('pageerror', e => p.err.push(e.message));
  const songs = [1, 2, 3, 6, 8, 10].map(id => { const r = HI_VOCALS.find(x => x[0] === id), v = r[5].find(x => x[1] === 'v'), s = r[5].find(x => x[1] === 's'); return { id, title: r[1], composer: (SONG_META[id] || [])[3] || '', units: ['vs'], abnV: v ? v[0] : '', abnS: s ? s[0] : '', jkt: '', lv: { master: 30 }, ac: {}, notes: {} }; });
  await p.goto(BASE + '/app.html?page=settings' + (o.q || ''), { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.amp-mini', { state: 'attached', timeout: 40000 });
  await p.evaluate(async ([U, SG, E]) => {
    const g = await import(U.pg); for (let i = 0; i < 100 && !(g._dbg().A && g._dbg().A._mix); i++) await new Promise(r => setTimeout(r, 100)); const A = window.APP = g._dbg().A; window.MIX = await import(U.mix); window.AMP = await import(U.amp); window.EXT = await AMP.extMod();
    A.loadSongs = () => Promise.resolve(); const ca = A._audioCands.bind(A); A._audioCands = u => ca(u).map(y => { const m = /^https:\/\/storage\.([^/]+)\/(.+)$/.exec(y); return m ? location.origin + '/aud/' + m[2] : y; });
    const ss = A.setState.bind(A); A.setState = (o, f) => ss(o && o.songs && o.songs !== SG ? Object.assign({}, o, { songs: SG }) : o, f); MIX.setData({ edge: E, fil: {} }); A.setState({ songs: SG, plFull: true }); await new Promise(r => setTimeout(r, 200));
    window.PLS = () => JSON.parse(localStorage.getItem('sekai-amp-pls') || '[]');
  }, [U, songs, { '0001_01': [2, 50, -6], '0002_01': [2, 50, -9.5], '0002_02': [2, 50, -7] }]);
  p.until = async (f, ms = 9000) => { const z = Date.now(); while (Date.now() - z < ms) { if (await p.evaluate(f)) return true; await sleep(60); } return false; };
  p.shot = async n => { if (process.env.SHOTS) { await sleep(400); await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); } };
  p.fit = () => p.evaluate(() => { const b = document.querySelector('.amp-io .bx'); return { over: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth, small: [...b.querySelectorAll('button,select,input[type=text],label.ck,summary')].filter(x => x.getClientRects().length && x.getBoundingClientRect().height < 43.5).map(x => x.textContent.slice(0, 20)) }; });
  return p;
}
const good = f => f.over <= 0 && f.page <= 0 && !f.small.length;

const ONLY = ((process.argv.find(a => a.startsWith('--only=')) || '').slice(7)), part = async (n, f) => { if (ONLY && n.indexOf(ONLY) < 0) return; console.log(n); await f(); };
await part('匯入', async () => {
  const p = await open(); await p.evaluate(() => AMP.openFull('lib')); await p.locator('.amp-xs button', { hasText: '匯入清單' }).click(); await p.waitForSelector('.amp-io textarea');
  await p.fill('.amp-io textarea', '# 我的 <b>歌</b>\n1. ロキ - みきとP\nTell Yuor Wrld\nテオ\n沒有這首歌喔\n<img src=x onerror=window.HACK=1>'); await p.shot('import'); ok(good(await p.fit()), '匯入視窗：360px 不破版、按鈕夠大', await p.fit());
  await p.locator('.amp-io button', { hasText: '看看對到哪些歌' }).click(); await p.waitForSelector('.amp-io .pl'); const s = await p.evaluate(() => ({ t: document.querySelector('.amp-io .pl').innerText, n: document.querySelector('.amp-io input[type=text]').value, sel: document.querySelectorAll('.amp-io select').length, img: document.querySelectorAll('.amp-io img, .amp-io .bx b b').length }));
  ok(/2 首/.test(s.t) && s.sel >= 1 && /行找不到/.test(s.t) && s.n === '我的 <b>歌</b>' && !s.img, '預覽：找到幾首、哪幾行要選、哪幾行找不到，外來文字不當網頁', s); await p.shot('preview'); ok(good(await p.fit()), '預覽：360px 不破版、按鈕夠大', await p.fit());
  ok(!(await p.evaluate(() => PLS().length)), '還沒按匯入：什麼都沒存'); await p.locator('.amp-io select').first().selectOption('1'); await p.locator('.amp-io .r button').first().click();
  ok(await p.until(() => PLS().length === 1) && await p.evaluate(() => PLS()[0].ids.join()) === '2,1,3', '匯入：順序照原本的行', await p.evaluate(() => PLS())); await p.shot('done');
  await p.locator('.amp-toast button').click(); ok(await p.until(() => PLS().length === 0), '復原');
  /* 檔案：假的歌、別首歌的音源不收；同名加編號 */
  await p.evaluate(() => localStorage.setItem('sekai-amp-pls', JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i, name: i ? '清單' + i : '通勤', ids: [1] }))))); await p.locator('.amp-xs button', { hasText: '匯入清單' }).click();
  const up = o => p.setInputFiles('.amp-io input[type=file]', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) });
  await up('x'.repeat(260 * 1024)); ok(await p.until(() => /太大/.test(document.querySelector('.amp-io [role=status]').textContent)), '檔案太大：說明原因');
  await up({ v: 1, pls: [{ name: '通勤', items: [[1, '0002_01'], [2, 'an_0002_01'], [999999], [3]] }, { name: '第二個', items: [[1]] }] }); await p.waitForSelector('.amp-io .pl');
  const two = await p.evaluate(() => ({ on: [...document.querySelectorAll('.amp-io .ck input')].map(x => x.checked).join(), t: document.querySelector('.amp-io').innerText })); ok(two.on === 'true,false' && /只能再加 1 個/.test(two.t) && /1 首這裡找不到/.test(two.t) && /1 首有指定演唱版本/.test(two.t), '只剩一格：先勾前面的，並說明', two);
  await p.locator('.amp-io .ck input').nth(1).check(); ok(await p.locator('.amp-io .r button').first().isDisabled(), '勾超過：不能按匯入'); await p.locator('.amp-io .ck input').nth(1).uncheck(); await p.locator('.amp-io .r button').first().click(); await p.until(() => PLS().length === 10);
  const last = await p.evaluate(() => PLS()[9]); ok(last && last.name === '通勤 (2)' && last.ids.join() === '1,2,3' && JSON.stringify(last.vo) === '{"2":"an_0002_01"}', '同名加編號；音源不是那首歌的只丟掉版本', last);
  /* 指定的版本真的拿來播 */
  await p.evaluate(() => { const b = [...document.querySelectorAll('.amp-pl')].filter(x => /通勤 \(2\)/.test(x.textContent))[0]; b.click(); }); await p.locator('[data-act="plfrom"][data-i="1"]').first().click(); ok(await p.until(() => APP._audio && APP._audio._abn === 'an_0002_01'), '播放：用清單指定的版本', await p.evaluate(() => APP._audio && APP._audio._abn));
  await p.locator('[data-act=plmore]').click(); await p.locator('.amp-xpop [data-v=vo]').click(); ok(await p.until(() => !PLS()[9].vo), '取消指定版本');
  ok(!(await p.evaluate(() => window.HACK)) && !p.err.length, '沒有程式錯誤', p.err); await p.context().close();
});
await part('匯出與分享連結', async () => {
  const pls = [{ id: 'a', name: '通勤 <i>', ids: [2, 1], vo: { 2: 'an_0002_01' } }, { id: 'b', name: 'B', ids: [3] }], p = await open({ pls });
  await p.evaluate(() => AMP.openFull('lib')); await p.locator('.amp-pl').first().click(); await p.locator('[data-act=plmore]').click(); await p.locator('.amp-xpop [data-v=io]').click(); await p.waitForSelector('.amp-io');
  ok(await p.locator('.amp-io .ck input').isChecked(), '清單有指定版本：預設附上'); await p.locator('.amp-io button', { hasText: '複製分享連結' }).click(); await sleep(200); const u = await p.evaluate(() => navigator.clipboard.readText());
  ok(IO.link(u).items[0].join() === '2,an_0002_01' && IO.link(u).items[1][0] === 1, '複製的連結含版本', u);
  await p.locator('.amp-io button', { hasText: 'QR' }).click(); await p.waitForSelector('.amp-io .qr svg'); await p.shot('qr'); ok(good(await p.fit()), '匯出視窗：360px 不破版', await p.fit());
  await p.locator('.amp-io button', { hasText: '複製文字歌單' }).click(); await sleep(200); ok(/^ロキ - .+\nTell Your World - /.test(await p.evaluate(() => navigator.clipboard.readText())), '文字歌單', await p.evaluate(() => navigator.clipboard.readText()));
  await p.keyboard.press('Escape'); ok(await p.evaluate(() => !document.querySelector('.amp-io') && !!document.querySelector('.amp-full')), 'Esc 只關這一層，播放器還在');
  const r = await p.evaluate(() => __player.cmd('io', 'export')); await p.waitForSelector('.amp-io'); ok(r.ok, '指令：匯出', r);
  await p.evaluate(() => { const m = window.matchMedia; window.matchMedia = q => (/coarse/.test(q) ? { matches: false } : m(q)); }); const [d] = await Promise.all([p.waitForEvent('download'), p.locator('.amp-io button', { hasText: '存成檔案' }).click()]), j = JSON.parse(fs.readFileSync(await d.path(), 'utf8')); ok(j.v === 1 && j.pls.length === 2 && j.pls[0].items[0].join() === '2,an_0002_01' && /^playlists-.*\.json$/.test(d.suggestedFilename()), '全部存成檔案', [j, d.suggestedFilename()]);
  ok(await p.evaluate(() => APP.BK_KEYS.some(k => k[0] === 'sekai-amp-pls') && APP.CLOUD_KEYS.indexOf('sekai-amp-pls') < 0), '備份帶得到清單；還不能逐個合併，先不同步到別台');
  ok(!p.err.length, '沒有程式錯誤', p.err); await p.context().close();
});
await part('打開分享連結', async () => {
  const p = await open({ q: '&pln=' + encodeURIComponent('朋友的') + '&pli=2.1&plv=an01.' }); await p.waitForSelector('.amp-shr', { timeout: 15000 }); await p.locator('.amp-shr [data-s=imp]').click();
  ok(await p.until(() => PLS().length === 1 && PLS()[0].vo && PLS()[0].vo[2] === 'an_0002_01') && await p.evaluate(() => PLS()[0].ids.join() === '2,1' && PLS()[0].name === '朋友的'), '打開附版本的分享連結再匯入', await p.evaluate(() => PLS())); await p.context().close();
  const q = await open({ q: '&pln=old&pli=2.1' }); await q.waitForSelector('.amp-shr', { timeout: 15000 }); await q.locator('.amp-shr [data-s=imp]').click(); ok(await q.until(() => PLS().length === 1 && PLS()[0].ids.join() === '2,1' && !PLS()[0].vo), '舊的分享連結照樣能用'); await q.context().close();
});
await part('打字指令真的叫得動每個功能', async () => {
  const p = await open(); await p.evaluate(() => { const l = [1, 2, 3].map(AMP.songById); l._only = 1; APP._queueFrom(l, l[0]); }); await p.until(() => APP._audio && APP._audio._live && APP._audio.duration > 1); await sleep(800);
  const say = async t => { const r = await p.evaluate(async t => { const c = await import('/js/playcmd.js'), a = await import('/js/aplay.js'); const x = c.parsePlay(t); return x ? Object.assign(await a.site(window.__player).run(x), { act: x.action }) : null; }, t); return r || {}; }, T = async (t, f, m) => { const r = await say(t); ok(f(r), '「' + t + '」' + (m || ''), r); };
  await T('慢一點', r => r.ok && r.now.speed === .9); await T('恢復正常速度', r => r.ok && (r.now.speed || 1) === 1); await T('循環 0:10 到 0:20', r => r.ok && /0:10-0:20/.test(r.now.loop)); await T('取消段落循環', r => r.ok && !r.now.loop);
  await T('對拍接歌', r => r.ok && r.now.mix === 'beat'); await T('音量自動拉平', r => r.ok && r.now.level === true); await T('播完接相似的歌', r => r.ok && r.now.after === 'similar'); await T('清單播完就停', r => r.ok && r.now.after === 'stop');
  await T('下一首', r => r.ok && r.now.id === 2); await p.until(() => APP._audio._live && !APP._fading && APP._audio.duration > 1); await sleep(2500); await T('換成 SEKAI 版', r => r.ok && /SEKAI/.test(r.note)); ok(await p.until(() => APP._cur.abnS && APP._audio._abn === APP._cur.abnS && !APP._audio.paused), '真的換成 SEKAI 版的音源', await p.evaluate(() => [APP._audio._abn, APP._cur.abnS]));
  await T('播還沒聽過的歌', r => r.ok || r.code === 'empty'); await T('播最常聽的', r => r.ok || r.code === 'empty', '：有紀錄就播，沒有就說沒有'); await T('播最近聽過的歌', r => r.ok || r.code === 'empty'); await T('從這首開始電台', r => r.ok || /太少|沒有這個電台/.test(r.note));
  await T('我這個月聽了多少', r => r.ok && r.act === 'history'); const ai = await p.evaluate(async () => (await import('/js/aplay.js')).site(window.__player).run({ action: 'history', value: 'month', ai: 1 })); ok(!ai.ok && ai.code === 'consent' && !ai.info, 'AI 要看紀錄：使用者沒允許就拿不到', ai);
  await T('匯入播放清單', r => r.ok); ok(await p.locator('.amp-io').count() === 1, '匯入視窗打開了'); ok(!p.err.length, '沒有程式錯誤', p.err); await p.context().close();
});
await part('音量拉平', async () => {
  const g = (l, v) => .88 * v * Math.min(1, Math.pow(10, (-9 - l) / 20)), near = (a, b) => Math.abs(a - b) < .015, p = await open(), vol = () => p.evaluate(() => APP._audio.volume);
  await p.evaluate(() => { const l = [1, 2, 3].map(AMP.songById); l._only = 1; APP._queueFrom(l, l[0]); }); await p.until(() => APP._audio && APP._audio._live); await sleep(2200); ok(near(await vol(), g(-6, 1)), '很大聲的歌調小', [await vol(), g(-6, 1)]);
  let r = await p.evaluate(() => __player.cmd('level', false)); await sleep(800); ok(r.ok && r.now.level === false && near(await vol(), .88), '關掉：半秒內回到原本音量', [r, await vol()]); r = await p.evaluate(() => __player.cmd('level', true)); await sleep(800); ok(r.now.level === true && near(await vol(), g(-6, 1)), '再打開');
  await p.evaluate(() => __player.cmd('volume', 50)); await sleep(500); ok(near(await vol(), g(-6, .5)), '跟使用者音量一起算', await vol());
  await p.evaluate(() => APP._plCtl('next')); await p.until(() => APP._qIdx === 1 && APP._audio._live); await sleep(2000); ok(near(await vol(), .44), '不大聲的歌不動', await vol());
  await p.evaluate(() => { APP._audio.currentTime = 46; }); await p.until(() => APP._qIdx === 2, 12000); await sleep(4000); ok(near(await vol(), g(-8.2, .5)), '自動接到沒量過的歌：當一般音量', [await vol(), g(-8.2, .5)]);
  await p.evaluate(() => { AMP.openFull(''); }); await p.locator('.amp-more').click(); await p.locator('[data-m=fx]').click(); await p.waitForSelector('.sfx .amp-xs [role=switch]'); const sw = p.locator('.sfx .amp-xs [role=switch]'); await sw.scrollIntoViewIfNeeded(); await p.shot('level'); ok(await sw.getAttribute('aria-checked') === 'true', '音效面板有開關'); await sw.click(); ok(await sw.getAttribute('aria-checked') === 'false' && await p.evaluate(() => localStorage.getItem('sekai-amp-level')) === '0', '按了就關，會記住');
  ok(!p.err.length, '沒有程式錯誤', p.err); await p.context().close();
  /* 真的 iPhone 音量唯讀：這裡把 volume 換成改不動的，音效的分身才會走同一條路 */
  const i = await open({ ro: 1, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }), db = Math.pow(10, -3 / 20);
  await i.evaluate(() => { const l = [1, 2].map(AMP.songById); l._only = 1; APP._queueFrom(l, l[0]); }); await i.until(() => APP._audio && APP._audio._live && APP._audio._gl); ok(near(await i.evaluate(() => APP._audio._gl), db), 'iPhone：倍率交給音效用');
  await i.evaluate(async () => { window.FX = await AMP.fxMod(); FX.set({ e: 1, p: 'bass' }); }); const tw = () => i.evaluate(() => { const r = [...FX._dbg().rigs.values()][0]; return r ? { wet: r.wet, g: +r.tw.g.gain.value.toFixed(3) } : null; }); await i.until(() => { const r = [...FX._dbg().rigs.values()][0]; return !!(r && r.wet); }, 15000); await sleep(600);
  let x = await tw(); ok(x && x.wet && near(x.g, db), 'iPhone 開著音效：分身照倍率變小聲', x); r = await i.evaluate(() => __player.cmd('level', false)); await sleep(600); x = await tw(); ok(r.ok && x && x.wet && near(x.g, 1), 'iPhone：關掉就回原本', x);
  r = await i.evaluate(() => __player.cmd('level', true)); ok(/開啟音效/.test(r.text), 'iPhone：說清楚什麼時候有用', r); ok(!i.err.length, '沒有程式錯誤', i.err); await i.context().close();
});
await br.close(); srv.close(); console.log(bad ? bad + ' 項失敗' : '全部通過'); process.exit(bad ? 1 : 0);
