// AI 操作播放器與直接指令（js/aplay.js、js/hi.js、js/himusic.js）：整頁、小窗、播放器裡的「用說的點歌」。後端與音檔都用假的。
// 用法：node tests/aplay.mjs（自己開伺服器；CHROME＝瀏覽器路徑，SHOTS＝截圖資料夾）
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { extname } from 'node:path';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const ROOT = fileURLToPath(new URL('..', import.meta.url));
/* js/aplay.js 用站內的絕對網址 import，node 讀不到：複製一份、把網址換成檔案路徑再載 */
const tmp = mkdtempSync(tmpdir() + '/aplay-'); writeFileSync(tmp + '/a.mjs', readFileSync(ROOT + 'js/aplay.js', 'utf8').replace(/'\/js\/([\w-]+\.js)\?v=\w+'/g, (_, f) => JSON.stringify('file://' + ROOT + 'js/' + f)));
const { site, chat, direct } = await import('file://' + tmp + '/a.mjs'); rmSync(tmp, { recursive: true });
let bad = 0; const ok = (c, m, more) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : '\n     ' + JSON.stringify(more).slice(0, 700))); };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

/* 假後端：記下每個請求；/send 照 script 回 SSE，工具結果用 /result 收 */
let reqs = [], script = null, results = [], onResult = null, me = {}, blockT = null;
const ME = { id: 'u1', name: '測試', kind: 'user', max_text: 8000, left_pct: 50, default_grade: 2, files: true };
const body = q => new Promise(r => { let s = ''; q.on('data', d => { s += d; }); q.on('end', () => { try { r(JSON.parse(s || '{}')); } catch (e) { r({}); } }); });
/* 站上播放器的替身：照約定的介面，把收到的指令記下來 */
const PARENT = `<!doctype html><meta charset="utf-8"><title>假的母頁</title><body><button data-aplay id="ap">說</button><script>
window.calls=[];window.st={id:2,title:'ロキ',playing:true,volume:60,next:['テオ']};window.fail='';
window.__player={cmd:function(n,a){calls.push([n,a]);if(fail)return Promise.resolve({ok:false,code:fail,text:''});if(n==='pause')st.playing=false;if(n==='resume')st.playing=true;if(n==='volume')st.volume=a;if(n==='play'&&a.mode==='now'){st.id=a.ids[0];st.title='#'+a.ids[0];st.playing=true}return Promise.resolve({ok:true,text:'',now:Object.assign({},st)})}};
window.app={tl:function(s){return s},loadHelp:function(){return Promise.resolve()},hpToggle:function(v){calls.push(['hp',v])},dockMod:function(){return Promise.resolve({ask:function(t){calls.push(['ask',t])}})}};
</script>`;
const srv = createServer(async (q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]), J = o => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (p === '/parent') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PARENT); return; }
  if (p === '/blocked') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><body><div id="d"></div><script type="module">import * as a from '/js/aplay.js'; import * as m from '/js/himusic.js'; window.out = await a.chat(m.createMusic({ mount: d, getChar: () => 21, api: { incoming: false } })).run({ action: 'play', tracks: [${JSON.stringify(blockT)}] });</script>`); return; }
  if (p.startsWith('/hi/')) {
    const b = q.method === 'POST' ? await body(q) : null; reqs.push([q.method, p, b]);
    if (p === '/hi/me') return J(Object.assign({}, ME, me));
    if (p === '/hi/chats' && q.method === 'POST') return J({ id: 'c1' });
    if (p === '/hi/chats') return J({ chats: [] });
    if (p.endsWith('/result')) { results.push(b); J({ ok: true }); if (onResult) onResult(b); return; }
    if (p.endsWith('/send')) { r.writeHead(200, { 'content-type': 'text/event-stream' }); const got = [], ev = (n, d) => { if (n === 'music') got.push(d); r.write('event: ' + n + '\ndata: ' + JSON.stringify(d) + '\n\n'); }; ev('start', { msg_id: 'm1' }); await script(ev); ev('done', { id: 'm1', role: 'assistant', state: 'done', parts: got.concat([{ t: 'text', text: '好' }]), files: [], sources: [] }); r.end(); return; }
    return J({});
  }
  let f = ROOT + (p === '/prosekai' ? 'hi.html' : p.slice(1)); if (!existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + srv.address().port;
/* 25 秒的低音量方波 */
const SEC = 25, wav = Buffer.alloc(44 + 8000 * SEC, 128); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000 * SEC, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000 * SEC, 40);
for (let i = 44; i < wav.length; i++) wav[i] = 128 + (((i >> 4) & 1) ? 6 : -6);
const launch = { headless: true, args: ['--no-sandbox', '--autoplay-policy=document-user-activation-required'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch), errs = [];
/* 要支援分段下載：不支援的話瀏覽器不能跳秒數，「播到尾巴」的測試會變成從頭播、假裝通過 */
const sound = r => { const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || 'bytes=0-'), a = +m[1], z = Math.min(m[2] ? +m[2] : wav.length - 1, wav.length - 1); return r.fulfill({ status: 206, contentType: 'audio/wav', body: wav.subarray(a, z + 1), headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${wav.length}` } }); };
async function open(path) {
  const c = await browser.newContext({ viewport: { width: 420, height: 800 } }), p = await c.newPage();
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (/ロキ|下一首|音量/.test(m.text())) errs.push('console 出現使用者的話：' + m.text()); });
  await p.route(/\.mp3/, sound);
  await p.route(u => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname) && !/\.mp3/.test(u.pathname) && /^http/.test(u.protocol), r => r.abort());
  await p.goto(BASE + path); return p;
}
const API = '?api=' + encodeURIComponent(BASE), sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t = Date.now(); let v; while (Date.now() - t < ms) { v = await f(); if (v) return v; await sleep(60); } return v; };
const sends = () => reqs.filter(x => /\/send$/.test(x[1])), writes = () => reqs.filter(x => x[0] === 'POST');
const shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' }); };
/* 打字要用真的鍵盤事件：第一次輸入才載 js/aplay.js */
async function type(f, text) { await f.locator('#text').click(); await f.locator('#text').fill(text); await until(() => f.evaluate(() => performance.getEntriesByType('resource').some(x => /js\/playcmd\.js/.test(x.name)))); await sleep(250); }

console.log('執行端（不用瀏覽器）');
{
  globalThis.window = globalThis; const calls = [], P = { cmd: (n, a) => { calls.push([n, a]); return Promise.resolve({ ok: true, now: { title: 'x', volume: 60, evil: 1, next: [{ title: 'n', html: '<b>' }] } }); } }, S = site(P);
  const run = async a => { calls.length = 0; const r = await S.run(a); return [r, calls.slice()]; };
  const t = { id: 2, vocal_id: '0002_02', type: 's' }, av = { id: 5, vocal_id: 'an_0005_01', type: 'a' };
  ok(JSON.stringify((await run({ action: 'play', tracks: [t] }))[1]) === '[["play",{"ids":[2],"mode":"now"}]]', '沒指定版本：照播放器的偏好，不帶音源名');
  ok((await run({ action: 'next_up', tracks: [t, av] }))[1][0][1].abns.join() === '0002_02,an_0005_01' && calls[0][1].mode === 'next', '有 Another Vocal：帶音源名，插到下一首');
  ok((await run({ action: 'volume', value: '+99' }))[1].slice(-1)[0][1] === 90, '音量一次最多加 30', calls);
  ok((await run({ action: 'volume', value: '999' }))[0].code === 'bad' && !calls.length && (await run({ action: 'sleep', value: '181' }))[0].code === 'bad' && (await run({ action: 'dance' }))[0].ok === false && !calls.length, '值不對：不動播放器');
  const m = [['pause'], ['resume'], ['next'], ['prev'], ['undo'], ['stop', , 'pause'], ['status', , 'now'], ['sleep', '30', 'sleep', 30], ['sleep', 'song', 'sleep', 'song'], ['repeat', 'one', 'repeat', 'one'], ['shuffle', 'off', 'shuffle', false], ['version', 'virtual', 'source', 'virtual'],
    ['fx', 'bass', 'sfx', { preset: 'bass' }], ['fx', 'surround', 'sfx', { surround: true }], ['radio', 'n25', 'radio', 'u:n25'], ['radio', 'chill', 'radio', 'm:chill'], ['radio', 'off', 'radio', false], ['radio', 'song', 'radio', 'song'], ['radio', 'fast', 'radio', 't:fast'], ['radio', 'max', 'radio', 't:top'],
    ['mix', 'cut', 'mix', 'cut'], ['beat', 'on', 'mix', 'beat'], ['beat', 'off', 'mix', 'fade'], ['speed', '0.75', 'speed', .75], ['speed', '-', 'speed', '-'], ['loop', 'line', 'loop', 'line'], ['loop', '60-90', 'loop', '60-90'], ['level', 'off', 'level', false], ['after', 'similar', 'after', 'like'], ['after', 'repeat', 'after', 'replay'], ['smart', 'top', 'smart', 'most'], ['smart', 'unheard', 'smart', 'never'], ['history', 'recent', 'history', { act: 'play' }], ['history', 'month', 'history', { act: 'open', range: 'month' }], ['list_io', 'export', 'io', 'export']], miss = [];
  for (const x of m) { const r = await run({ action: x[0], value: x[1] }), w = [x[2] || x[0]].concat(x[3] === undefined ? [] : [x[3]]); if (!r[0].ok || JSON.stringify(calls[0].filter(y => y !== undefined)) !== JSON.stringify(w)) miss.push([x, calls]); }
  ok(!miss.length, '每個動作都對到播放器的指令', miss);
  ok(!('evil' in S.last) && S.last.next[0] === 'n', '狀態只留固定欄位', S.last);
  ok(JSON.stringify((await run({ action: 'loop', value: '0:20-0:24' }))[1]) === '[["loop","0:20-0:24"]]' && JSON.stringify((await run({ action: 'loop', value: '1:05.5-70' }))[1]) === '[["loop","1:05.5-70"]]', '循環區間收「分:秒」（播放器回報的格式；換算在 js/amploop.js）', calls);
  { /* 只說「取消循環」：正在段落循環就取消那個，清單的重複不動；沒在段落循環才是關掉重複。講明是清單／單曲、或 AI 自己選 repeat off 的不改 */
    const c2 = [], st = { title: 'x', playing: true, repeat: 'all', loop: '0:20-0:24' }, S2 = site({ cmd: (n, a) => { c2.push(n + (a === undefined ? '' : ' ' + a)); if (n === 'loop' && a === 'off') delete st.loop; if (n === 'repeat') st.repeat = a; return Promise.resolve({ ok: true, text: n, now: Object.assign({}, st) }); } });
    const say = async w => { c2.length = 0; const r = await direct(w, S2); return [c2.join(), st.repeat, st.loop || '', r && r.ok].join('|'); }, got = [];
    for (const w of ['取消循環', '取消循環', '關掉循環']) got.push(await say(w)); st.loop = '0:20-0:24'; st.repeat = 'all'; got.push(await say('取消清單循環')); st.repeat = 'all'; got.push(await say('repeat off')); st.repeat = 'all'; c2.length = 0; await S2.run({ action: 'repeat', value: 'off', ai: 1 }); got.push(c2.join() + '|' + st.repeat + '|' + st.loop);
    ok(got.join(' / ') === 'now,loop off|all||true / now,repeat off|off||true / now,repeat off|off||true / repeat off|off|0:20-0:24|true / repeat off|off|0:20-0:24|true / repeat off|off|0:20-0:24', '「取消循環」先取消段落循環', got);
  }
  const wrong = [['speed', '9'], ['loop', '90-60'], ['loop', 'x'], ['loop', '0:30-0:10'], ['loop', '1:2:3-40'], ['loop', '20-'], ['level', '1'], ['after', ''], ['smart', 'constructor'], ['history', '<b>'], ['mix', 'x'], ['list_io', '']], hit = []; for (const x of wrong) { const r = await run({ action: x[0], value: x[1] }); if (r[0].ok || calls.length) hit.push(x); } ok(!hit.length, '新功能的值不對：不動播放器', hit);
  { calls.length = 0; await S.run({ action: 'history', value: 'week', ai: 1 }); ok(JSON.stringify(calls[0]) === '["history",{"act":"info","range":"week"}]', 'AI 問聽歌紀錄：走要使用者同意的摘要', calls); }
  ok((await site({ cmd: () => Promise.resolve({ ok: false, code: 'unknown', text: 'x' }) }).run({ action: 'speed', value: '1.5' })).note === '播放器目前沒有這個功能', '播放器還沒有的功能：照實說');
  const B = site({ cmd: () => Promise.resolve({ ok: false, code: 'blocked', text: '按一下播放' }) }), D = site({ cmd: () => { throw new Error('x'); } });
  ok((await B.run({ action: 'play', tracks: [t] })).code === 'blocked' && (await D.run({ action: 'next' })).ok === false, '被擋、丟例外：回沒做到');
  const C = chat({ state: { cur: null, next: [] } }); ok((await Promise.all(['radio', 'make_list', 'version', 'undo', 'mix', 'speed', 'loop', 'level', 'after', 'smart', 'history'].map(a => C.run({ action: a, value: 'on', tracks: [t] })))).every(r => !r.ok && r.code === 'only_site'), '整頁做不到的功能老實說');
  /* 從聆聽紀錄挑的歌：沒允許時照播，但不把歌名和順序交給 AI */
  {
    const H = {}; globalThis.localStorage = { getItem: k => (k in H ? H[k] : null) }; const V = site({ cmd: n => Promise.resolve({ ok: true, text: n === 'next' ? '播放《秘密曲》' : '好', now: { id: 7, title: '秘密曲', playing: true, volume: 50, radio: '秘密曲 電台', hid: true, hidn: true, next: [{ id: 8, title: '秘密二' }, { id: 9, title: '秘密三' }] } }) });
    const l = []; for (const x of [['history', 'recent'], ['smart', 'top'], ['next'], ['volume', '30']]) l.push(await V.run({ action: x[0], value: x[1], ai: 1 })); ok(l.every(r => r.ok && r.now.playing && !/秘密|hid|"id"/.test(JSON.stringify(r)) && /沒有允許/.test(r.note)), 'AI 播聆聽紀錄的歌：做了，但沒有歌名、編號、順序', l);
    let r = await V.run({ action: 'status', ai: 1 }); ok(r.now.title === '秘密曲' && !r.now.next, 'AI 問現在播什麼：只給這一首', r); r = await V.run({ action: 'history', value: 'recent' }); ok(r.now.title === '秘密曲' && r.now.next.length === 2, '使用者自己操作：照樣看得到', r);
    H['sekai-amp-hist'] = '{"ai":1}'; r = await V.run({ action: 'smart', value: 'top', ai: 1 }); ok(r.now.title === '秘密曲' && r.now.next.length === 2 && !('hid' in r.now), '允許後照常回', r); H['sekai-amp-hist'] = 'x{'; r = await V.run({ action: 'smart', value: 'top', ai: 1 }); ok(!r.now.title, '設定壞掉：當成沒允許'); delete globalThis.localStorage;
  }
  /* 沒在播歌時，「慢一點」是在跟 AI 說話 */
  {
    let c = []; const mk = playing => ({ on: playing, held: !playing, run: a => { c.push(a.action + (a.value || '')); return Promise.resolve({ ok: true }); } }), W = ['慢一點', '慢點', 'faster', 'slower', '調快', '快一點', '1.5倍速', '循環這句', '設a']; const D0 = mk(false), D1 = mk(true);
    ok(W.every(w => direct(w, D0, {}) === null) && !c.length, '沒在播：交給 AI', c); ok(W.every(w => direct(w, D1, {})) && c.length === W.length, '正在播：直接做', c); c = []; ok(direct('播放速度 1.5', D0, {}) && direct('速度慢一點', D0, {}) && c.length === 2, '講明是播放速度的：照舊直接做', c); ok(W.every(w => direct(w, Object.assign(mk(true), { lite: true }), {}) === null), '整頁聊天的播放器不能變速：交給 AI');
    c = []; ok(direct('停', D1, {}) && !direct('停', D0, {}) && direct('繼續', D0, {}) && !direct('繼續', D1, {}), '停、繼續照舊');
  }
  delete globalThis.window;
}

console.log('整頁：直接指令');
{
  const p = await open('/hi.html' + API); await until(() => reqs.some(x => x[1] === '/hi/me')); await p.waitForSelector('.mu-btn');
  reqs = []; await type(p, '播放 Tell Your World'); await p.keyboard.press('Enter');
  ok(await until(() => p.evaluate(() => { const n = document.querySelector('#msgs .note'); return n && n.textContent; })) === '播放《Tell Your World》直接執行，沒有用到 AI 額度', '播放＋歌名：直接播，並標明沒用額度', await p.textContent('#msgs'));
  ok(await p.evaluate(() => document.querySelector('.mu-bar b').textContent) === 'Tell Your World', '播放列是那一首'); await shot(p, 'full');
  const say = async t => { const n = await p.locator('#msgs .note').count(); await type(p, t); await p.keyboard.press('Enter'); await until(async () => (await p.locator('#msgs .note').count()) > n); return (await p.locator('#msgs .note span').last().textContent()); };
  ok(await say('音量 30') === '音量 30' && await say('大聲一點') === '音量 40', '音量、大聲一點');
  ok(await say('30 分鐘後停') === '30 分鐘後停' && await say('單曲循環') === '單曲循環' && await say('ロキ接下來播') === '下一首播《ロキ》', '睡眠、循環、插播');
  ok(/下一首是《ロキ》/.test(await say('現在播什麼？')), '現在播什麼'); ok(/站上的播放器/.test(await say('關掉電台')) && /站上的播放器/.test(await say('播放速度 1.5')), '整頁做不到的照實說');
  ok(await say('暫停') === '已暫停' && await say('暫停') === '已暫停', '暫停兩次不會變成播放'); ok(!(await p.evaluate(() => [...document.querySelectorAll('.mu-bar button')].some(b => b.getAttribute('aria-label') === '暫停'))), '真的停了');
  ok(/^播放《Tell/.test(await say('繼續')), '暫停中說繼續：接著播'); ok(/^播放《ロキ/.test(await say('下一首')), '下一首');
  ok(!writes().length, '以上全部沒有送任何請求到後端', writes());
  script = async ev => { ev('text', { d: '好' }); }; await type(p, '播放次數怎麼算'); await p.keyboard.press('Enter'); await until(() => sends().length);
  ok(sends().length === 1 && sends()[0][2].text === '播放次數怎麼算' && sends()[0][2].player === 1 && sends()[0][2].play && sends()[0][2].play.id === 2 && Object.keys(sends()[0][2].play).sort().join() === 'id,on', '看起來像、其實是問題：照常問 AI；附上現在是哪首（只有編號）', sends());
  await until(() => p.evaluate(() => !document.documentElement.classList.contains('busy')));
  await type(p, '播放 不存在的歌啦啦啦'); await p.keyboard.press('Enter'); await until(() => sends().length === 2); ok(sends().length === 2 && sends()[1][2].text === '播放 不存在的歌啦啦啦', '對不到歌名：交給 AI，字沒有不見', sends().map(x => x[2].text));
  await p.context().close();
}

console.log('整頁：AI 的 play_music');
{
  reqs = []; results = []; const p = await open('/hi.html' + API); await p.waitForSelector('.mu-btn');
  const tr = { id: 2, vocal_id: '0002_02', title: 'ロキ', singers: ['初音未來'], type: 's', chars: [21], cover: '' }, call = (ev, id, input) => new Promise(r => { onResult = b => { if (b.id === id) r(JSON.parse(b.output)); }; ev('call', { id, name: 'play_music', input }); });
  const out = {}; script = async ev => { ev('music', { t: 'music', action: 'play', full: false, tracks: [tr], ran: 1 }); out.a = await call(ev, 'x1', { action: 'play', tracks: [tr], full: false }); out.b = await call(ev, 'x2', { action: 'repeat', value: 'all' }); out.c = await call(ev, 'x3', { action: 'radio', value: 'chill' }); out.d = await call(ev, 'x4', { action: 'play', tracks: [] }); };
  await type(p, '想聽點搖滾的'); await p.keyboard.press('Enter'); await until(() => out.d, 20000);
  ok(out.a && out.a.ok && out.a.now.title === 'ロキ' && out.a.now.playing === true, '真的出聲了才回做好，並附狀態', out.a); ok(out.b.ok && out.b.now.repeat === 'all' && !out.c.ok && out.c.code === 'only_site' && !out.d.ok, '循環做了；電台、沒有歌：照實回沒做到', out);
  ok(await p.locator('.mu-card').count() === 1, '卡片只有一張'); await p.context().close();
  /* 沒有按過任何東西就要播：瀏覽器會擋。evaluate 會被當成使用者按過，所以整段在頁面自己的程式裡跑完才去讀 */
  const z = await browser.newPage(); await z.route(/\.mp3/, sound);
  blockT = tr; await z.goto(BASE + '/blocked'); await sleep(4000); const r = await z.evaluate(() => window.out);
  ok(r && !r.ok && r.code === 'blocked', '瀏覽器擋住：回 blocked，不說成已播放', r); await z.context().close();
}

console.log('整頁的播放器：循環、隨機、睡眠');
{
  const p = await open('/hi.html' + API); await p.locator('#text').click();
  const r = await p.evaluate(async () => {
    const m = await import('/js/himusic.js'), d = document.createElement('div'), w = ms => new Promise(r => setTimeout(r, ms)), o = {}; document.body.appendChild(d); await m.loadTable();
    const M = m.createMusic({ mount: d, getChar: () => 21, api: { incoming: false } }), L = [1, 2, 3, 6, 8].map(i => ({ id: i, abn: String(i).padStart(4, '0') + '_01', title: 'T' + i })), ids = () => M._e._queue.map(x => x.t.id).join(), end = async () => { const a = M._e._audio; for (let i = 0; i < 40 && !(a.duration && a._live); i++) await w(50); a.currentTime = a.duration - 1.2; await w(300); o.seek = (o.seek !== false) && a.currentTime > a.duration - 1.2; await w(2000); };
    M.play(L); await w(600); M.set({ shuf: true }); o.shufHead = M.state.cur.id === 1 && ids().split(',').sort().join() === '1,2,3,6,8'; M.set({ shuf: false }); o.back = ids() === '1,2,3,6,8';
    M.insert([{ id: 10, abn: '0010_01' }]); o.ins = ids() === '1,10,2,3,6,8'; await w(600); o.pre = M._els.some(a => a !== M._e._audio && a._it === M._e._queue[1]);
    M.set({ rep: 'one' }); await end(); o.one = M.state.cur.id === 1 && M.state.playing && M._e._audio.currentTime < 5; o.vol0 = M._e._audio.volume > .5;
    M.set({ rep: 'off', sleep: 'song' }); await end(); o.stop = M.state.cur.id === 1 && !M.state.playing;
    M.set({ rep: 'all', sleep: 0 }); M.play(L.slice(0, 2)); await w(500); M.next(); await w(500); await end(); o.all = M.state.cur.id === 1 && M.state.playing;
    M.set({ vol: 50 }); await w(500); o.vol = Math.abs(M._e._audio.volume - .44) < .02; M.next(); await w(900); o.volNext = Math.abs(M._e._audio.volume - .44) < .02; M.set({ vol: 0 }); await w(400); M.next(); await w(700); o.mute = M._e._audio.volume === 0 && M.state.vol === 0;
    M.set({ sleep: 1 }); M._e; o.left = M.state.sleep === 1; M.set({ sleep: .001 }); await w(4500); o.slept = !M.state.playing && M.state.sleep === 0; return o;
  });
  Object.keys(r).forEach(k => ok(r[k], { shufHead: '隨機：現在這首不動，歌沒少', back: '關隨機：回原本順序', ins: '插到下一首', pre: '插播後預載換成新的下一首', one: '單曲循環從頭', vol0: '循環後音量回得來', stop: '播完這首就停', all: '清單循環回第一首', vol: '音量', volNext: '換歌後音量不變', mute: '音量 0 是靜音', left: '睡眠剩餘時間', seek: '（測試真的有跳到尾巴）', slept: '時間到淡出後停' }[k]));
  await p.context().close();
}

console.log('小窗：操作母頁的站上播放器');
{
  reqs = []; results = []; const p = await open('/parent'); await p.evaluate(s => { const f = document.createElement('iframe'); f.id = 'f'; f.style.cssText = 'width:400px;height:640px'; f.allow = 'autoplay'; f.src = s; document.body.appendChild(f); }, '/prosekai' + API + '&dock=1');
  const f = await (await p.waitForSelector('#f')).contentFrame(); await f.waitForSelector('.mu-btn', { timeout: 10000 }); await until(() => f.evaluate(() => performance.getEntriesByType('resource').some(x => /aplay/.test(x.name)))); reqs = [];
  const take = async () => { const c = await p.evaluate(() => window.calls.splice(0)); return c.filter(x => x[0] !== 'now'); };
  await type(f, '下一首'); await p.keyboard.press('Enter'); ok(JSON.stringify(await until(async () => { const c = await take(); return c.length && c; })).startsWith(`[["next"`), "下一首：母頁的播放器收到");
  await type(f, '播放 ロキ'); await p.keyboard.press('Enter'); let c = await until(async () => { const x = await take(); return x.length && x; }); ok(c && c[0][0] === 'play' && c[0][1].ids[0] === 2 && c[0][1].mode === 'now', '播放＋歌名：站上播放器播，小窗自己不出聲', c);
  ok(await f.evaluate(() => !document.querySelector('.mu-bar')) && !writes().length, '小窗沒有自己的播放列，也沒有送請求', writes()); await shot(p, 'dock');
  const tr = { id: 3, vocal_id: '0003_02', title: 'テオ', singers: [], type: 's', chars: [21] }, out = {}; script = async ev => { ev('music', { t: 'music', action: 'play', tracks: [tr], ran: 1 }); await new Promise(r => { onResult = b => { out.r = JSON.parse(b.output); r(); }; ev('call', { id: 'y1', name: 'play_music', input: { action: 'play', tracks: [tr] } }); }); };
  await type(f, '放點輕快的'); await p.keyboard.press('Enter'); await until(() => out.r); c = await take(); ok(out.r.ok && c.length === 1 && c[0][0] === 'play' && c[0][1].ids[0] === 3, 'AI 播歌：只叫站上播放器一次', [out, c]);
  await f.locator('.mu-card .mu-row').first().click(); c = await until(async () => { const x = await take(); return x.length && x; }); ok(c && c[0][0] === 'pause', '卡片：正在播的那首再按是暫停', c);
  me = { block: 'cap_guest', kind: 'guest', left_pct: 0 }; await f.evaluate(() => location.reload()).catch(() => {}); await sleep(800); const g = await (await p.waitForSelector('#f')).contentFrame(); await g.waitForSelector('.mu-btn'); await sleep(400); reqs = []; await take();
  await type(g, '暫停播放'); ok(!(await g.locator('#send').isDisabled()), '額度用完：打的是播放指令時送出鈕可以按'); await g.locator('#send').click(); c = await until(async () => { const x = await take(); return x.length && x; }); ok(c && c[0][0] === 'pause' && !writes().length, '額度用完還是能控制播放器', [c, writes()]);
  await type(g, '幫我寫一篇攻略'); ok(await g.locator('#send').isDisabled(), '其他問題照樣擋'); await type(g, '播放 不存在的歌啦啦啦'); await p.keyboard.press('Enter'); await sleep(1200); ok(!writes().length, '用「播放…」開頭也繞不過額度', writes()); me = {};
  await p.context().close();
}

console.log('播放器裡的「用說的點歌」');
{
  reqs = []; const p = await open('/parent'); await p.evaluate(async () => { const b = document.querySelector('#ap'), m = await import('/js/aplay.js'); b.onclick = () => m.open(b, window.app); }); await p.click('#ap');
  const calls = () => p.evaluate(() => window.calls.filter(x => x[0] !== 'now')); ok(await p.evaluate(() => document.activeElement && !!document.activeElement.closest('.apl')), '打開後焦點在輸入框'); await shot(p, 'sheet');
  ok(await p.evaluate(() => [...document.querySelectorAll('.apl button,.apl input')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44 && r.width >= 44; })), '觸控目標至少 44px');
  await p.fill('.apl input', '音量 25'); await p.keyboard.press('Enter'); await until(async () => (await calls()).length); ok(JSON.stringify(await calls()) === '[["volume",25]]', '音量', await calls());
  await p.fill('.apl input', '有沒有適合下雨天的歌'); await p.keyboard.press('Enter'); await p.waitForSelector('.apl-l button'); ok(/AI 額度/.test(await p.textContent('.apl-m')) && (await calls()).length === 1, '聽不懂的：先說會用到額度，不自己送');
  await p.fill('.apl input', '<img src=x onerror=alert(1)>'); await p.keyboard.press('Enter'); await sleep(500); ok(!(await p.$('.apl img')), '打的字不會變成 HTML');
  await p.fill('.apl input', '播放 テルユア'); await p.keyboard.press('Enter'); await p.waitForSelector('.apl-l button'); await sleep(300); await shot(p, 'near'); await p.locator('.apl-l button').last().click(); await until(async () => (await calls()).some(x => x[0] === 'ask'));
  ok((await calls()).slice(-2).map(x => x[0]).join() === 'hp,ask' && !(await p.$('.apl')) && !writes().length, '交給 AI：打開小窗、只放草稿', await calls());
  await p.click('#ap'); await p.keyboard.press('Escape'); ok(!(await p.$('.apl')) && await p.evaluate(() => document.activeElement.id === 'ap'), 'Esc 關掉，焦點回按鈕'); await p.context().close();
}
ok(!errs.length, '沒有執行錯誤，console 沒有使用者的話', errs);
await browser.close(); srv.close(); console.log(bad ? bad + ' 項失敗' : '全部通過'); process.exit(bad ? 1 : 0);
