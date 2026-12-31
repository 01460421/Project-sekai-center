// 環繞音效與 EQ（js/soundfx.js）：真的瀏覽器。一、用 OfflineAudioContext 跑同一個訊號圖量數字；二、在 app.html 用本機音檔實際播放。
// 自己起本機伺服器，不連外部網路。需要 playwright 或 playwright-core + Chromium。
// 用法：node tests/soundfx.mjs [offline|live]；SHOTS=資料夾 另存面板截圖；CHROME=執行檔
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), ROOT = fileURLToPath(new URL('..', import.meta.url)), ONLY = process.argv[2] || '', SHOTS = process.env.SHOTS || '';
let pw; for (const m of ['playwright', 'playwright-core', '/opt/node22/lib/node_modules/playwright']) { try { pw = require(m); break; } catch (e) {} }
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (x === undefined ? '' : '：' + (typeof x === 'string' ? x : JSON.stringify(x)))); if (!c) fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const MIME = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const srv = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]); if (p === '/blank') { r.setHeader('content-type', 'text/html'); r.end('<!doctype html><title>x</title>'); return; }
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT)) { r.statusCode = 403; r.end(); return; }
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; r.end(); return; } r.setHeader('content-type', MIME[f.split('.').pop()] || 'application/octet-stream'); r.end(b); });
}).listen(0);
await new Promise(r => srv.on('listening', r)); const BASE = 'http://127.0.0.1:' + srv.address().port;
/* 真的沒開 CORS 的另一個來源（不同埠號）；只有 song_x 走這裡 */
let NOX = null; const srv2 = http.createServer((q, r) => { const g = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), s = g ? +g[1] : 0, e = g && g[2] ? Math.min(+g[2], NOX.length - 1) : NOX.length - 1; r.writeHead(g ? 206 : 200, Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-length': e - s + 1 }, g ? { 'content-range': `bytes ${s}-${e}/${NOX.length}` } : {})); r.end(NOX.subarray(s, e + 1)); }).listen(0);
await new Promise(r => srv2.on('listening', r)); const BASE2 = 'http://127.0.0.1:' + srv2.address().port;
const b = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=user-gesture-required'] });

/* ================= 一、訊號圖 ================= */
if (ONLY !== 'live') {
  const pg = await b.newPage(); pg.on('pageerror', e => ok('頁面沒有錯誤', false, e.message)); await pg.goto(BASE + '/blank');
  const R = await pg.evaluate(async () => {
    const m = await import('/js/soundfx.js'), SR = 48000, out = {};
    let sd = 1; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296 * 2 - 1;
    const pink = () => { let a = 0, b = 0, c = 0; return () => { const w = rnd(); a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; return (a + b + c + w * .1848) * .05; }; };
    const music = (l, r) => { const q = pink(), s1 = pink(), s2 = pink(); for (let i = 0; i < l.length; i++) { const v = q(); l[i] = v * .8 + s1() * .5; r[i] = v * .8 + s2() * .5; } };   // 粉紅噪音，中央與兩側各半，近似音樂
    const sine = (f, a, sr) => (l, r) => { for (let i = 0; i < l.length; i++) l[i] = r[i] = a * Math.sin(2 * Math.PI * f * i / (sr || SR)); };
    const step = (x, a, z) => { let mx = 0; for (let i = Math.floor(a * SR); i < Math.floor(z * SR); i++) mx = Math.max(mx, Math.abs(x[i + 1] - x[i])); return mx; };
    const run = async (cfg, sec, fill, at, sr) => {
      sr = sr || SR; sd = 1; const n = Math.round(sr * sec), oc = new OfflineAudioContext(2, n, sr), bf = oc.createBuffer(2, n, sr), s = oc.createBufferSource(); fill(bf.getChannelData(0), bf.getChannelData(1)); s.buffer = bf; s.start();
      if (cfg) { const g = m.buildGraph(oc, m.norm(cfg)); s.connect(g.input); g.output.connect(oc.destination); (at || []).forEach(([t, f]) => oc.suspend(t).then(() => { f(g); oc.resume(); })); } else s.connect(oc.destination);
      const t = performance.now(), o = await oc.startRendering(); return { l: o.getChannelData(0), r: o.getChannelData(1), ms: performance.now() - t };
    };
    const pw = (x, a, z) => { let s = 0; for (let i = Math.floor(a * SR); i < Math.floor(z * SR); i++) s += x[i] * x[i]; return s / ((z - a) * SR); }, dB = x => 10 * Math.log10(x), r2 = x => Math.round(x * 100) / 100;
    /* 響度：ITU-R BS.1770 的 K 加權（高頻架＋高通），左右相加 */
    const kw = async o => { const n = o.l.length, oc = new OfflineAudioContext(2, n, SR), bf = oc.createBuffer(2, n, SR), s = oc.createBufferSource(); bf.copyToChannel(o.l, 0); bf.copyToChannel(o.r, 1); s.buffer = bf; const h = oc.createBiquadFilter(), p = oc.createBiquadFilter(); h.type = 'highshelf'; h.frequency.value = 1500; h.gain.value = 4; p.type = 'highpass'; p.frequency.value = 38; p.Q.value = -6; s.connect(h); h.connect(p); p.connect(oc.destination); s.start(); const x = await oc.startRendering(); return { l: x.getChannelData(0), r: x.getChannelData(1) }; };

    /* 四個固定方向：右耳－左耳（dB） */
    out.dir = {}; for (const a of [0, 90, 180, 270]) { const o = await run({ s: 1, fix: 1, a }, 3, music); out.dir[a] = r2(dB(pw(o.r, .5, 3) / pw(o.l, .5, 3))); }
    /* 旋轉：8 秒一圈轉 24 秒，每 50 毫秒量左右差，找由左往右穿過正面的時間 */
    const T = 8, o1 = await run({ s: 1, t: T }, 25, music), ild = []; for (let t = 0; t < 24.9; t += .05) ild.push(dB(pw(o1.r, t, t + .1) / pw(o1.l, t, t + .1)));
    const at = t => r2(ild.slice(Math.round((t - .4) / .05), Math.round((t + .4) / .05)).reduce((a, c) => a + c, 0) / 16); out.turn = [2, 4, 6, 8, 10, 14, 18, 22].map(t => [t, at(t)]);
    /* 週期：由左往右穿過正面的時刻（取 1.5 秒的直線擬合），第一圈末與第二圈末相減 */
    const cross = t0 => { let n = 0, sx = 0, sy = 0, xx = 0, xy = 0; ild.forEach((v, i) => { const t = i * .05 + .05; if (Math.abs(t - t0) < .75) { n++; sx += t; sy += v; xx += t * t; xy += t * v; } }); const k = (n * xy - sx * sy) / (n * xx - sx * sx); return (sx - sy / k) / n; }; out.period = r2(cross(16) - cross(8));
    /* 預設 16 秒：量 90 度在第 4 秒、270 度在第 12 秒 */
    const o16 = await run({ s: 1 }, 17, music); out.t16 = [4, 8, 12, 16].map(t => r2(dB(pw(o16.r, t - .5, t + .5) / pw(o16.l, t - .5, t + .5))));
    /* 沒有斷點：用 y[n]＝x[n+1]−2cos(w)x[n]＋x[n−1] 消掉純音，剩下的只有波形不連續。旋轉要跟停在固定方向一樣乾淨 */
    const nul = (x, f, sr) => { const c = 2 * Math.cos(2 * Math.PI * f / sr); let mx = 0, n = 0, la = -1e9; for (let i = sr; i < x.length - sr / 10; i++) { const v = Math.abs(x[i + 1] - c * x[i] + x[i - 1]); if (v > mx) mx = v; if (v > .0003 && i - la > .01 * sr) { n++; la = i; } } return [+mx.toExponential(1), n]; };
    out.click = {}; for (const sr of [44100, 48000]) for (const [n, c] of [['固定', { s: 1, fix: 1 }], ['8 秒', { s: 1, t: 8 }], ['16 秒', { s: 1 }], ['40 秒', { s: 1, t: 40 }]]) { const o = await run(c, 17, sine(500, .25, sr), null, sr); const l = nul(o.l, 500, sr), r = nul(o.r, 500, sr); out.click[sr + ' ' + n] = [Math.max(l[0], r[0]), l[1] + r[1]]; }
    /* 低頻：60 Hz 純音轉一圈，左右差與起伏 */
    const lo = await run({ s: 1, t: 8 }, 9, sine(60, .3)); let ml = 0, a0 = 1e9, a1 = 0; for (let t = .5; t < 8.5; t += .1) { const l = pw(lo.l, t, t + .1), r = pw(lo.r, t, t + .1); ml = Math.max(ml, Math.abs(dB(l / r))); a0 = Math.min(a0, l); a1 = Math.max(a1, l); } out.low = [r2(ml), r2(dB(a1 / a0))];
    /* 響度：關（直接輸出）比開；一圈裡每秒的起伏 */
    const k0 = await kw(await run(null, 16, music)), L0 = pw(k0.l, .5, 16) + pw(k0.r, .5, 16); out.loud = {}; out.wave = {};
    for (const w of [0, 30, 60, 100]) { const k = await kw(await run({ s: 1, w }, 16.5, music)); out.loud[w] = r2(dB((pw(k.l, .5, 16.5) + pw(k.r, .5, 16.5)) / L0)); const v = []; for (let t = .5; t < 15; t += 1) v.push(dB((pw(k.l, t, t + 1) + pw(k.r, t, t + 1)) / (pw(k0.l, t, t + 1) + pw(k0.r, t, t + 1)))); out.wave[w] = r2(Math.max(...v) - Math.min(...v)); }
    /* 本來就很大聲的歌：峰值接近滿刻度、RMS 約 -10 dBFS */
    out.hot = {}; for (const lv of [-9, -14, -20]) {
      const hot = (l, r) => { music(l, r); let s = 0; for (const v of l) s += v * v; const g = 10 ** (lv / 20) / Math.sqrt(s / l.length); for (const c of [l, r]) for (let i = 0; i < c.length; i++) c[i] = .98 * Math.tanh(c[i] * g / .98); };
      const h0 = await run(null, 16.5, hot), k = await kw(h0), j = await kw(await run({ s: 1 }, 16.5, hot)), v = []; for (let t = 1; t < 16; t++) v.push(dB((pw(j.l, t, t + .5) + pw(j.r, t, t + .5)) / (pw(k.l, t, t + .5) + pw(k.r, t, t + .5))));
      out.hot['RMS ' + r2(dB(pw(h0.l, .5, 16.5)))] = [r2(dB((pw(j.l, .5, 16.5) + pw(j.r, .5, 16.5)) / (pw(k.l, .5, 16.5) + pw(k.r, .5, 16.5)))), r2(Math.min(...v))];
    }
    /* 音色：左右同相的脈衝，十二個方向的平均頻率響應（三分之一八度，dB） */
    out.tone = {}; for (const sr of [44100, 48000]) {
      const F = []; for (let f = 80; f < 1050; f *= 2 ** (1 / 3)) F.push(f); const P = F.map(() => 0), n0 = Math.round(sr * .3);
      for (let a = 0; a < 360; a += 30) { const o = await run({ s: 1, fix: 1, a }, .9, (l, r) => { l[n0] = r[n0] = .2; }, null, sr); F.forEach((f0, i) => { for (const x of [o.l, o.r]) for (let k = -2; k <= 2; k++) { const w = 2 * Math.PI * f0 * 2 ** (k / 15) / sr; let re = 0, im = 0; for (let j = n0 - 20; j < x.length; j++) { re += x[j] * Math.cos(w * j); im += x[j] * Math.sin(w * j); } P[i] += (re * re + im * im) / .04 / 120; } }); }
      out.tone[sr] = F.map((f, i) => [Math.round(f), r2(dB(P[i]))]);
    }
    /* 全關的圖＝原音 */
    const f0 = await run({}, 4, music), d0 = await run(null, 4, music); out.flat = r2(dB(pw(f0.l, .5, 4) / pw(d0.l, .5, 4)));
    /* EQ：每一段推 +6、−6，量中心頻率的增益（扣掉自動餘裕） */
    out.eq = []; for (let i = 0; i < 10; i++) { const row = [m.BANDS[i]]; for (const x of [6, -6, 12]) { const g = m.BANDS.map((_, j) => j === i ? x : 0), f = m.BANDS[i], o = await run({ e: 1, p: 'my', g }, 1.5, sine(f, .05)); row.push(r2(dB(pw(o.l, .5, 1.5) / (.05 * .05 / 2)) - m.headroom(g, SR))); } out.eq.push(row); }
    /* 限幅：滿刻度方波、噪音、最大增益 */
    const sq = (l, r) => { for (let i = 0; i < l.length; i++) { const v = Math.sin(2 * Math.PI * 62 * i / SR) + .6 * rnd(); l[i] = r[i] = Math.max(-1, Math.min(1, v * 2)); } }; out.peak = {};
    for (const [n, c, f] of [['全部 +12、前級 +12', { e: 1, p: 'my', g: Array(10).fill(12), pre: 12 }, sq], ['低音增強', { e: 1, p: 'bass' }, sq], ['環繞', { s: 1 }, sq], ['環繞＋全部 +12', { s: 1, e: 1, p: 'my', g: Array(10).fill(12), pre: 12 }, sq], ['滿刻度正弦 1k +12', { e: 1, p: 'my', g: [0, 0, 0, 0, 0, 12, 0, 0, 0, 0] }, sine(1000, 1)]]) { const o = await run(c, 3, f); let mx = 0; for (const ch of [o.l, o.r]) for (let i = 0; i < ch.length; i++) mx = Math.max(mx, Math.abs(ch[i])); out.peak[n] = r2(20 * Math.log10(mx)); }
    /* 開關與換設定不喀：440 Hz 途中切換，相鄰取樣差不超過純音本身的 1.6 倍 */
    const c = m.norm({}), tog = await run({}, 4, sine(440, .2), [[1, g => g.apply(m.norm({ s: 1 }), .045)], [2, g => g.apply(m.norm({ s: 1, w: 100, t: 30 }), .045)], [2.5, g => g.apply(m.norm({ s: 1, fix: 1, a: 90 }), .045)], [3, g => g.apply(c, .045)], [3.5, g => g.compare(true)]]);
    out.tog = [r2(step(tog.l, .5, 3.9) / step(tog.l, .5, .95)), r2(step(tog.r, .5, 3.9) / step(tog.r, .5, .95))];
    let ang = 0; await run({ s: 1, t: 8 }, 6, music, [[2, g => g.apply(m.norm({ s: 1, t: 40 }), .045)], [5, g => { ang = g.angle(); }]]); out.ang = r2(ang);   // 90 度＋3 秒 × 9 度＋換速度過程
    const cpu = await run({ s: 1, e: 1, p: 'live' }, 30, music), cpe = await run({ e: 1, p: 'live' }, 30, music); out.cpu = [r2(cpu.ms / 300), r2(cpe.ms / 300)];
    return out;
  });
  const D = R.dir; ok('固定方向的右耳－左耳（dB）：0、90、180、270 度', Math.abs(D[0]) < 1 && D[90] > 3 && Math.abs(D[180]) < 1 && D[270] < -3, D);
  ok('8 秒一圈：第 2、10、18 秒在右，第 6、14、22 秒在左（順時針）', R.turn.every(([t, v]) => t % 8 === 2 ? v > 2.5 : t % 8 === 6 ? v < -2.5 : Math.abs(v) < 1.5), R.turn);
  ok('設定 8 秒一圈，量到的週期', Math.abs(R.period - 8) < .15, R.period + ' 秒');
  ok('預設 16 秒：第 4、8、12、16 秒的右－左（dB）', R.t16[0] > 2.5 && Math.abs(R.t16[1]) < 1.5 && R.t16[2] < -2.5 && Math.abs(R.t16[3]) < 1.5, R.t16);
  ok('旋轉沒有斷點：500 Hz 消掉純音後 [最大殘差, 超過 0.0003 的次數]，跟固定方向一樣', Object.values(R.click).every(v => v[0] < 5e-5 && v[1] === 0), R.click);
  ok('60 Hz：左右差、一圈的起伏（dB）', R.low[0] < .5 && R.low[1] < .5, R.low);
  ok('環繞開關的響度差（寬度 0、30、60、100；dB）', Object.values(R.loud).every(v => Math.abs(v) <= 1.5), R.loud);
  ok('大聲的歌開環繞 [整體差, 最低的半秒]（dB）', Object.values(R.hot).every(v => Math.abs(v[0]) <= 1.5 && v[1] > -2.75), R.hot);
  ok('80 Hz～1 kHz 的音色，轉一圈平均在 ±2 dB 內', Object.values(R.tone).every(l => l.every(v => Math.abs(v[1]) <= 2)), R.tone);
  ok('旋轉一圈的響度起伏（最大－最小，dB）', R.wave[60] < 2 && R.wave[100] < 2.5, R.wave);
  ok('全關時的訊號圖與原音差（dB）', Math.abs(R.flat) < .1, R.flat);
  ok('EQ 每段實際增益 [Hz, +6, −6, +12]', R.eq.every(r => Math.abs(r[1] - 6) < .3 && Math.abs(r[2] + 6) < .3 && Math.abs(r[3] - 12) < .6), R.eq);
  ok('限幅後峰值（dBFS）不超過 0', Object.values(R.peak).every(v => v < 0), R.peak);
  ok('途中開關、換寬度速度、固定、比較：取樣差是原音的幾倍', R.tog.every(v => v < 2), R.tog);
  ok('換速度角度連續（8 秒 → 40 秒，第 5 秒應約 117～125 度）', R.ang > 112 && R.ang < 130, R.ang);
  ok('處理 1 秒音訊的運算量（一個核心的 %）：環繞＋EQ、只開 EQ', R.cpu[0] < 40, R.cpu);
  await pg.close();
}

/* ================= 二、實際播放 ================= */
function wav(sec, f0) {
  const sr = 44100, n = sr * sec, bf = Buffer.alloc(44 + n * 4); bf.write('RIFF', 0); bf.writeUInt32LE(36 + n * 4, 4); bf.write('WAVEfmt ', 8); bf.writeUInt32LE(16, 16); bf.writeUInt16LE(1, 20); bf.writeUInt16LE(2, 22); bf.writeUInt32LE(sr, 24); bf.writeUInt32LE(sr * 4, 28); bf.writeUInt16LE(4, 32); bf.writeUInt16LE(16, 34); bf.write('data', 36); bf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const t = i / sr, e = .5 + .5 * Math.exp(-(t % .5) * 6), v = e * (Math.sin(6.2832 * f0 * t) * .3 + Math.sin(6.2832 * f0 * 3 * t) * .12 + Math.sin(6.2832 * 70 * t) * .25); bf.writeInt16LE(v * 26000 | 0, 44 + i * 4); bf.writeInt16LE((v + .06 * Math.sin(6.2832 * f0 * 5 * t)) * 26000 | 0, 46 + i * 4); }
  return bf;
}
if (ONLY !== 'offline') {
  const files = { song_a: wav(60, 330), song_b: wav(60, 440), song_c: wav(60, 550), song_x: wav(60, 392), song_s: wav(14, 300) }; NOX = files.song_x;
  const v = f => (new RegExp("import\\((?:new URL\\()?'(/js/" + f + "\\.js\\?v=[^']+)'").exec(fs.readFileSync(path.join(ROOT, 'js/amp.js'), 'utf8')) || [])[1];
  const open = async (o, saved) => {
    const c = await b.newContext(Object.assign({ serviceWorkers: 'block' }, o)); c._cors = [];
    await c.addInitScript(([s, ios]) => {
      try { ['sekai-guide-done', 'sekai-guide-hide', 'sekai-lang-ask'].forEach(k => localStorage.setItem(k, '1')); localStorage.setItem('sekai-amp-level', '0'); /* 每首音量拉平另有 tests/ampio.mjs，這裡驗的是音效本身的數值 */ if (s && !localStorage.getItem('sekai-sfx')) localStorage.setItem('sekai-sfx', JSON.stringify(s)); } catch (e) {}
      window.__ac = 0; const R = window.AudioContext; window.AudioContext = class extends R { constructor(...a) { super(...a); window.__ac++; } };
      window.__hid = false; Object.defineProperty(document, 'hidden', { get: () => window.__hid }); Object.defineProperty(document, 'visibilityState', { get: () => window.__hid ? 'hidden' : 'visible' });
      if (ios) { Object.defineProperty(HTMLMediaElement.prototype, 'volume', { configurable: true, get: () => 1, set() {} }); }   // iPhone：音量唯讀
    }, [saved || null, !!o.ios]);
    await c.route(u => u.origin !== BASE && u.origin !== BASE2, async r => {
      const q = r.request(), u = q.url(); if (c._down && q.method() === 'HEAD') return r.abort('connectionrefused'); const m = /\/(song_\w)\.(?:mp3)/.exec(u); if (!m || /HEAD/.test(q.method())) { if (m) return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' } }); return r.abort(); }
      if (q.headers()['sec-fetch-mode'] === 'cors') c._cors.push(u); const bf = files[m[1]], g = /bytes=(\d+)-(\d*)/.exec(q.headers().range || ''), s = g ? +g[1] : 0, e = Math.min(bf.length - 1, g && g[2] ? +g[2] : s + 2e6);
      r.fulfill({ status: 206, body: bf.subarray(s, e + 1), headers: Object.assign({ 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${e}/${bf.length}` }, { 'access-control-allow-origin': '*' }) });
    });
    const p = await c.newPage(); p._err = []; p.on('pageerror', e => p._err.push(e.message)); await p.goto(BASE + '/app.html?page=settings', { waitUntil: 'domcontentloaded' }); await p.waitForSelector('.amp-mini', { timeout: 40000, state: 'attached' }); await sleep(1500);
    await p.evaluate(async ([pg, nox]) => { window.PG = await import(pg); for (let i = 0; i < 50 && !PG._dbg().A; i++) await new Promise(r => setTimeout(r, 100)); window.APP = PG._dbg().A; APP.setState({ plFull: true }); const ca = APP._audioCands.bind(APP); APP._audioCands = u => /song_x/.test(u) ? [nox + '/song_x.mp3'] : ca(u); const S = 'abcxs'; window.SONGS = [...S].map((k, i) => ({ id: 9001 + i, title: '測試曲 ' + k.toUpperCase(), abn: 'song_' + k, abnV: 'song_' + k })); }, [v('playguard'), BASE2]);
    /* _only：照清單播。不標的話一兩首的佇列會自動接曲庫裡相近的歌，那些歌這裡沒有假音檔，連按下一首就變成載不到 */
    p.play = (ks, i) => p.evaluate(([k, j]) => { const l = [...k].map(x => SONGS['abcxs'.indexOf(x)]); l._only = 1; APP._queueFrom(l, l[j || 0]); }, [ks, i || 0]);
    p.fx = () => p.evaluate(async u => { const m = await import(u), s = m.stats(), a = APP._audio; let out = 0; const d = m._dbg(); if (d.ctx) { if (!window.__an) { window.__an = d.ctx.createAnalyser(); __an.fftSize = 8192; d.G.output.connect(__an); } const z = new Float32Array(8192); __an.getFloatTimeDomainData(z); out = Math.sqrt(z.reduce((x, y) => x + y * y, 0) / 8192); }
      const real = a ? Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume').get.call(a) : 0, r = s.rigs.find(x => x.cur) || null; return { ctx: s.ctx, why: s.why, wet: !!(r && r.wet), k: r ? r.k : 1, drift: r ? Math.round(r.drift * 1000) : null, src: r ? r.src : '', out: Math.round(out * 1e4) / 1e4, dry: a && !a.paused && !a.muted ? Math.round(real * 100) / 100 : 0, vol: a ? Math.round(a.volume * 100) / 100 : 0, t: a ? Math.round(a.currentTime * 10) / 10 : 0, paused: a ? a.paused : true, own: a ? Object.prototype.hasOwnProperty.call(a, 'volume') : false, abn: a && a._abn, n: s.rigs.length, angle: s.angle, ac: window.__ac }; }, v('soundfx'));
    p.until = async (f, ms) => { let s; const t0 = Date.now(); do { s = await p.fx(); if (f(s)) return s; await sleep(100); } while (Date.now() - t0 < (ms || 8000)); return s; };
    p.set = x => p.evaluate(async ([u, y]) => (await import(u)).set(y), [v('soundfx'), x]);
    p.hide = h => p.evaluate(x => { window.__hid = x; document.dispatchEvent(new Event('visibilitychange')); }, h);
    p.c = c; return p;
  };
  const audible = s => s.dry > .05 || (s.wet && s.out > .002 && s.ctx === 'running');

  /* 電腦 */
  let p = await open({ viewport: { width: 1280, height: 860 }, colorScheme: 'light' });
  const loaded = () => p.evaluate(() => performance.getEntriesByType('resource').some(e => /\/js\/soundfx\.js/.test(e.name)));
  await p.mouse.click(5, 400); await p.play('ab'); await sleep(2500);
  let q = await p.evaluate(() => { const a = APP._audio; return { ac: window.__ac, own: Object.prototype.hasOwnProperty.call(a, 'volume'), src: a.src, t: a.currentTime, paused: a.paused, vol: a.volume }; });
  ok('關閉時：沒有載入 soundfx.js、沒有建立 AudioContext、網址與音量不動', !(await loaded()) && q.ac === 0 && !q.own && !/sfx/.test(q.src) && q.t > 1 && !q.paused && q.vol > .8, q);
  await p.click('.amp-mini .am-fx'); await p.waitForSelector('.sfx'); ok('迷你播放列打開面板；還沒開啟效果時仍沒有 AudioContext', (await p.evaluate(() => window.__ac)) === 0);
  await sleep(300); if (SHOTS) await p.screenshot({ path: SHOTS + '/desk-light-off.png' });
  const low = []; const probe = setInterval(async () => { try { low.push(await p.fx()); } catch (e) {} }, 60);
  await p.click('.sfx .sw >> nth=0'); let s = await p.until(x => x.wet && x.k === 0); await sleep(600); s = await p.fx(); clearInterval(probe);
  ok('開環繞：分身接手、原本的元素降到 0、同一秒', s.wet && s.dry === 0 && s.out > .01 && Math.abs(s.drift) < 200 && s.vol > .8, s);
  ok('切換過程每次取樣都有聲音', low.length > 3 && low.every(x => x.dry > .3 || x.wet), low.length + ' 次');
  await sleep(1200); const a1 = (await p.fx()).angle; await sleep(2000); const a2 = (await p.fx()).angle; ok('實際播放時的轉速（預設每秒 22.5 度）', Math.abs(((a2 - a1 + 360) % 360) / 2 - 22.5) < 3, Math.round((a2 - a1) / 2 * 10) / 10 + ' 度／秒');
  await p.click('.sfx .sfx-ps button >> nth=1'); if (SHOTS) { await sleep(300); await p.screenshot({ path: SHOTS + '/desk-light-on.png' }); }
  const c0 = await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-sfx') || '{}')); await sleep(300);
  ok('設定存進 localStorage', (await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('sekai-sfx')); return c.s === 1 && c.e === 1 && c.p === 'bass'; })), c0.p);
  await p.focus('.sfx-b >> nth=5'); for (let i = 0; i < 4; i++) await p.keyboard.press('ArrowUp'); const t0 = (await p.fx()).t; await p.keyboard.press('ArrowRight'); ok('鍵盤調 EQ，不會變成快轉', (await p.getAttribute('.sfx-b >> nth=5', 'aria-valuenow')) === '5' && Math.abs((await p.fx()).t - t0) < 1);
  await p.dispatchEvent('.sfx .cmp', 'pointerdown', { button: 0, pointerId: 1 }); ok('按住聽原音', (await p.getAttribute('.sfx .cmp', 'aria-pressed')) === 'true'); await p.dispatchEvent('.sfx .cmp', 'pointerup', { button: 0, pointerId: 1 }); ok('放開恢復', (await p.getAttribute('.sfx .cmp', 'aria-pressed')) === 'false');
  await p.keyboard.press('Escape'); ok('Esc 關面板、焦點還給按鈕', !(await p.$('.sfx')) && await p.evaluate(() => document.activeElement.classList.contains('am-fx')));
  /* 音量、進度、暫停、下一首 */
  await p.evaluate(() => { APP._audio.volume = .4; }); await sleep(300); s = await p.fx(); ok('音量：引擎讀到 0.4、原本的元素仍是 0', s.vol === .4 && s.dry === 0, [s.vol, s.dry]); await p.evaluate(() => { APP._audio.volume = .88; });
  await p.evaluate(() => { APP._audio.currentTime = 30; }); await sleep(900); s = await p.until(x => x.wet && Math.abs(x.drift) < 200); ok('拖曳進度：分身跟到同一秒、有聲音', s.t > 30 && s.wet && s.out > .005, [s.t, s.drift, s.out]);
  await p.evaluate(() => APP._plCtl('toggle')); await sleep(2300); s = await p.fx(); ok('暫停 1.5 秒後 AudioContext 停下', s.paused && s.ctx === 'suspended', s.ctx);
  await p.evaluate(() => APP._plCtl('toggle')); s = await p.until(x => x.wet && x.ctx === 'running' && x.out > .005); ok('繼續播放', s.wet && !s.paused && s.out > .005, [s.ctx, s.out]);
  await p.evaluate(() => { APP._audio.playbackRate = 1.25; }); await sleep(1500); s = await p.fx(); ok('變速 1.25 倍時分身同步', Math.abs(s.drift) < 300 && audible(s), s.drift); await p.evaluate(() => { APP._audio.playbackRate = 1; });
  await p.evaluate(() => APP._plCtl('next')); await sleep(300); s = await p.until(x => x.abn === 'song_b' && x.wet && x.out > .002); ok('下一首：換到新元素、效果接著、AudioContext 仍只有一個', s.abn === 'song_b' && s.wet && s.ac === 1, [s.abn, s.wet, s.out, s.ac]);
  for (let i = 0; i < 6; i++) { await p.evaluate(() => APP._plCtl('next')); await sleep(120); } s = await p.until(x => x.wet && x.out > .002); ok('連按 6 次下一首後仍有聲音', audible(s) && !s.paused, [s.abn, s.wet, s.n]);
  /* 交叉淡入：短曲播到尾 */
  await p.play('sab'); await p.until(x => x.wet); await p.evaluate(() => { APP._audio.currentTime = 9.5; }); let two = 0, silent = 0; for (let i = 0; i < 45; i++) { const x = await p.fx(); if (x.n === 2) two++; if (!audible(x) && x.vol > .1) silent++; await sleep(80); } s = await p.until(x => x.abn === 'song_a' && x.wet);
  ok('播到尾交叉淡入下一首：兩個分身同時出聲、沒有斷音', s.abn === 'song_a' && s.wet && two > 3 && silent <= 1, { 重疊取樣: two, 無聲取樣: silent });
  /* 沒有 CORS 的音源 */
  await p.play('xa'); await sleep(2500); s = await p.until(x => /原音/.test(x.why) && x.dry > .3, 12000); ok('音源沒開 CORS：自動用原音、有說明', s.abn === 'song_x' && s.dry > .3 && !s.wet && /原音/.test(s.why) && !s.paused, [s.dry, s.t, s.why]);
  await p.evaluate(() => APP._plCtl('next')); s = await p.until(x => x.abn === 'song_a' && x.wet); ok('下一首可以處理的又接回效果', s.wet && !s.why);
  /* 暫時載不到：說明不同，連線恢復後會再試 */
  const down = x => { p.c._down = x; return p.evaluate(async ([u, y]) => { window.__down = y; const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); (await import(u))._dbg().twins.forEach(t => { if (!Object.prototype.hasOwnProperty.call(t.a, 'src')) Object.defineProperty(t.a, 'src', { configurable: true, get: () => d.get.call(t.a), set: v => d.set.call(t.a, window.__down ? 'http://127.0.0.1:1/x.mp3' : v) }); }); }, [v('soundfx'), x]); };   // 只讓分身連不上（瀏覽器可能有快取，擋請求不夠）
  await down(true); await p.play('ca'); s = await p.until(x => /暫時載不到/.test(x.why) && x.dry > .3, 12000); ok('分身暫時載不到：放原音，說明是暫時的', s.abn === 'song_c' && !s.wet && s.dry > .3 && /暫時載不到/.test(s.why), [s.dry, s.why]);
  await down(false); await p.evaluate(() => dispatchEvent(new Event('online'))); s = await p.until(x => x.wet && x.k === 0); ok('連線恢復：同一首直接接回效果、說明消失', s.abn === 'song_c' && s.wet && !s.why, [s.wet, s.why]);
  await down(true); await p.play('ba'); s = await p.until(x => /暫時載不到/.test(x.why), 12000); const w0 = s.why; await down(false); await p.set({ s: 0, e: 0 }); await sleep(700); await p.set({ s: 1 }); s = await p.until(x => x.wet && x.k === 0); ok('載不到之後關掉再開效果：會重試', w0 && s.abn === 'song_b' && s.wet && !s.why, [w0, s.wet, s.why]);
  /* waiting 之後沒有 playing：不可以一直無聲 */
  await p.evaluate(() => APP._audio.dispatchEvent(new Event('waiting'))); await sleep(900); s = await p.until(x => x.wet && x.out > .002, 2000); ok('收到 waiting 但沒有 playing：1 秒內恢復出聲', audible(s), [s.dry, s.wet, s.out]);
  /* 波紋。測試音的整體音量剛好在 energy 的起算點附近上下跳，固定看 1.2 秒會時好時壞（改版前的程式也一樣），所以最多等 8 秒 */
  await p.evaluate(() => document.querySelector('.amp-mini .am-t').click()); await sleep(1500); const vz = () => p.evaluate(async u => (await import(u)).stats(), v('viz')); let z = await vz(); let zm = 0; for (let i = 0; i < 80 && (i < 12 || zm <= .02); i++) { await sleep(100); z = await vz(); zm = Math.max(zm, z.energy); } z.energy = zm; s = await p.fx(); ok('波紋同時開：讀得到頻譜、效果照常', z.mode === 'fft' && z.energy > .02 && s.wet && s.out > .005, z);
  await p.click('.amp-more'); await sleep(200); if (SHOTS) await p.screenshot({ path: SHOTS + '/desk-full-menu.png' }); await p.click('.amp-menu [data-m=fx]'); await sleep(500); if (SHOTS) await p.screenshot({ path: SHOTS + '/desk-full.png' }); ok('全螢幕播放器的選單打得開面板', await p.evaluate(() => !!document.querySelector('.amp-full .sfx')));
  await p.keyboard.press('Escape'); ok('Esc 只關面板、播放器還在', !(await p.$('.sfx')) && !!(await p.$('.amp-full')));
  await p.set({ s: 0, e: 0 }); await sleep(1300); z = await vz(); s = await p.fx(); ok('全部關掉：元素還原、AudioContext 停下、波紋改讀原本的元素', !s.own && s.dry > .3 && s.n === 0 && s.ctx === 'suspended' && z.mode === 'fft', [s, z.mode]);
  await p.set({ s: 1 }); s = await p.until(x => x.wet && x.k === 0); await sleep(300); z = await vz(); ok('波紋接過的元素再開效果：不疊兩份聲音（剩下那個是預載的下一首）', s.wet && s.dry === 0 && z.mode === 'fft' && z.wired <= 1, z);
  await p.evaluate(async u => { await (await import(u))._dbg().ctx.suspend(); }, v('soundfx')); s = await p.fx(); ok('AudioContext 被系統停掉：立刻改放原音', audible(s), [s.dry, s.wet]); s = await p.until(x => x.wet); ok('之後自己恢復效果', s.wet);
  ok('電腦版沒有 JS 錯誤', !p._err.length, p._err); await p.c.close();

  /* 已存設定、深色 */
  p = await open({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' }, { s: 1, e: 1, p: 'live' }); await p.mouse.click(5, 400); await p.play('ab'); s = await p.until(x => x.wet && x.out > .005); ok('重新開頁：存過的設定直接生效', s.wet, [s.ctx, s.out]);
  await p.click('.amp-mini .am-fx'); await sleep(500); if (SHOTS) await p.screenshot({ path: SHOTS + '/desk-dark.png' });
  const cdp = await p.c.newCDPSession(p); await p.keyboard.press('Escape'); await cdp.send('Performance.enable'); const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); const m0 = await met(); await sleep(5000); const m1 = await met(); console.log('     主執行緒佔用（面板關著、效果開著、播放中）：' + ((m1.TaskDuration - m0.TaskDuration) / (m1.Timestamp - m0.Timestamp) * 100).toFixed(1) + '%'); await p.c.close();

  /* 手機：Android 與模擬 iPhone（音量唯讀） */
  for (const [n, o] of [['Android', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36', colorScheme: 'light' }], ['iPhone', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', colorScheme: 'dark', ios: true }]]) {
    p = await open(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, o)); await p.touchscreen.tap(195, 300); await p.play('ab'); await sleep(1200);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/' + n + '-mini.png' }); await p.tap('.amp-mini .am-fx'); await p.waitForSelector('.sfx'); await sleep(200); await p.tap('.sfx .sw >> nth=0'); s = await p.until(x => x.wet && x.k === 0); await sleep(300); s = await p.fx(); ok(n + '：開啟環繞', s.wet && s.dry === 0 && s.out > .005, s);
    if (o.ios) { q = await p.evaluate(async u => { const d = (await import(u))._dbg(), a = [...d.rigs.values()][0].tw.a; let n = 0, was = a.playbackRate; const iv = setInterval(() => { if (a.playbackRate !== was) { was = a.playbackRate; n++; } }, 20); const el = [...d.rigs.keys()][0], T = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime'); Object.defineProperty(el, 'currentTime', { configurable: true, get: () => T.get.call(el) + (Math.random() - .5) * .1, set: x => T.set.call(el, x) }); await new Promise(r => setTimeout(r, 4000)); clearInterval(iv); delete el.currentTime; return { buf: !!a.buf, n }; }, v('soundfx')); ok(n + '：用解碼好的整首播；時間讀數抖動時不會一直改速度（Safari 改一次就斷一下）', q.buf && q.n <= 2, q); }
    q = await p.evaluate(() => { const e = document.querySelector('.sfx'), w = [...e.querySelectorAll('.sfx-b')].map(x => x.getBoundingClientRect()); return { page: document.documentElement.scrollWidth, pan: [e.scrollWidth, e.clientWidth], left: Math.min(...w.map(r => r.left)), right: Math.max(...w.map(r => r.right)), min: Math.min(...w.map(r => r.width)), over: [...e.querySelectorAll('*')].filter(x => x.getBoundingClientRect().right > 390).map(x => x.tagName + '.' + (x.getAttribute('class') || '') + x.getBoundingClientRect().right) }; }); ok(n + '：390 寬不橫向捲動、滑桿都在畫面內', q.page <= 390 && q.pan[0] <= q.pan[1] && q.left >= 0 && q.right <= 390 && q.min >= 32, q);
    const bb = await p.locator('.sfx-b .t >> nth=2').boundingBox(); if (bb) { await p.evaluate(() => document.querySelector('.sfx').scrollTo(0, 999)); const b2 = await p.locator('.sfx-b .t >> nth=2').boundingBox(); await p.mouse.move(b2.x + b2.width / 2, b2.y + 68); await p.mouse.down(); await p.mouse.move(b2.x + b2.width / 2, b2.y + 34, { steps: 4 }); await p.mouse.up(); ok(n + '：拖滑桿到上半一半＝+6 dB', (await p.getAttribute('.sfx-b >> nth=2', 'aria-valuenow')) === '6'); }
    if (SHOTS) { await p.screenshot({ path: SHOTS + '/' + n + '-panel-bottom.png' }); await p.evaluate(() => document.querySelector('.sfx').scrollTo(0, 0)); await p.screenshot({ path: SHOTS + '/' + n + '-panel.png' }); }
    await p.evaluate(() => { window.__el = APP._audio; window.__pl = 0; const r = __el.play.bind(__el); __el.play = () => { window.__pl++; return r(); }; }); const tb = (await p.fx()).t; await p.hide(true); s = await p.fx(); ok(n + '：切到背景當下就是原音、沒有重新 play()', s.dry > .3 && !s.wet && !s.paused && s.t - tb < 1 && (await p.evaluate(() => window.__pl)) === 0, [s.dry, s.t - tb]); await sleep(1500); s = await p.fx(); ok(n + '：背景中繼續播原音、AudioContext 停著', s.dry > .3 && s.t > tb + 1 && s.ctx === 'suspended', [s.t, s.ctx]);
    await p.evaluate(() => APP._onEnded()); await sleep(1500); s = await p.fx(); ok(n + '：背景換下一首是原音', s.abn === 'song_b' && s.dry > .3 && !s.paused, [s.abn, s.dry]);
    await p.hide(false); s = await p.until(x => x.wet && x.k === 0); await sleep(300); s = await p.fx(); ok(n + '：回到前景接回效果', s.wet && s.out > .003 && Math.abs(s.drift) < 200, [s.wet, s.drift, s.out]); 
    await p.evaluate(() => document.querySelector('.sfx') && document.querySelector('.sfx-h .x').click()); await p.evaluate(() => document.querySelector('.amp-mini .am-t').click()); await sleep(900); await p.tap('.amp-more'); await sleep(200); await p.tap('.amp-menu [data-m=fx]'); await p.waitForSelector('.amp-full .sfx'); await sleep(300); await p.touchscreen.tap(30, 40); await sleep(500);
    q = await p.evaluate(() => ({ sfx: !!document.querySelector('.sfx,.sfx-bk'), full: !!document.querySelector('.amp-full:not(.closing)') })); ok(n + '：全螢幕播放器裡點遮罩只關面板', !q.sfx && q.full, q);
    await p.evaluate(() => document.querySelector('.amp-close').click()); await sleep(700); await p.evaluate(() => { window.__hit = []; document.addEventListener('click', e => __hit.push(e.target.className), true); }); await p.tap('.amp-mini .am-fx'); await p.waitForSelector('.sfx'); await p.touchscreen.tap(300, 60); await sleep(400); q = await p.evaluate(() => ({ sfx: !!document.querySelector('.sfx'), hit: __hit.slice(-1)[0] })); ok(n + '：從迷你播放列開，點遮罩不會點到底下', !q.sfx && q.hit === 'sfx-bk', q);
    await p.setViewportSize({ width: 360, height: 740 }); await sleep(300); q = await p.evaluate(() => [document.querySelector('.am-t').getBoundingClientRect().width, getComputedStyle(document.querySelector('.am-fx')).display]); ok(n + '：360 寬時歌名留得下、按鈕收進全螢幕選單', q[0] > 110 && q[1] === 'none', q); await p.setViewportSize({ width: 390, height: 844 });
    ok(n + '：沒有 JS 錯誤', !p._err.length, p._err); await p.c.close();
  }

  /* PRO SEK“AI” 的音樂（js/himusic.js）：同一份設定、同一套分身 */
  const hc = await b.newContext({ viewport: { width: 390, height: 780 }, colorScheme: 'light', serviceWorkers: 'block' }); await hc.addInitScript(() => localStorage.setItem('sekai-sfx', '{"s":1,"t":10}'));
  await hc.route(u => u.origin !== BASE, r => { const u = r.request().url(); if (!/\.mp3/.test(u)) return r.abort(); const bf = /_short/.test(u) ? files.song_s : files.song_a, g = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || ''), s = g ? +g[1] : 0; r.fulfill({ status: 206, body: bf.subarray(s), headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${bf.length - 1}/${bf.length}`, 'access-control-allow-origin': '*' } }); });
  p = await hc.newPage(); const he = []; p.on('pageerror', e => he.push(e.message)); await p.goto(BASE + '/hi.html', { waitUntil: 'domcontentloaded' }); await sleep(2500);
  const hv = (/import\('(\/js\/soundfx\.js\?v=[^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'js/himusic.js'), 'utf8')) || [])[1], mv = (/import\('(\/js\/himusic\.js\?v=[^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'js/hi.js'), 'utf8')) || [])[1];
  await p.evaluate(async u => { const m = await import(u), d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:50'; document.body.appendChild(d); window.M = m.createMusic({ mount: d, getChar: () => 21, api: { incoming: false } }); d.appendChild(M.button); await m.loadTable(); }, mv);
  const hs = () => p.evaluate(async u => { const s = (await import(u)).stats(), a = M._e._audio, r = s.rigs.find(x => x.cur); return { abn: M.state.abn, playing: M.state.playing, ctx: s.ctx, wet: !!(r && r.wet), k: r && r.k, drift: r && Math.round(r.drift * 1000), vol: a && a.volume }; }, hv), hu = async f => { let x; for (let i = 0; i < 80; i++) { x = await hs(); if (f(x)) return x; await sleep(100); } return x; };
  await p.mouse.click(5, 300); await p.evaluate(() => M.play([{ vocal_id: 'vs_0001_01', title: 'A' }, { vocal_id: 'vs_0002_01', title: 'B' }])); q = await hu(x => x.wet && x.k === 0); ok('PRO SEK“AI” 的音樂：同一份設定直接生效', q.wet && q.playing && q.vol > .8, q);
  await p.evaluate(() => M.next()); q = await hu(x => x.abn === 'vs_0002_01' && x.wet && x.k === 0); ok('PRO SEK“AI” 的音樂：下一首', q.wet && q.playing, q);
  await p.evaluate(() => M.openPanel()); await p.click('.mu-pan [aria-haspopup=dialog]'); await p.waitForSelector('.sfx'); await sleep(300); if (SHOTS) await p.screenshot({ path: SHOTS + '/hi-panel.png' }); await p.click('.sfx .sw >> nth=0'); await sleep(900); ok('PRO SEK“AI” 的音樂面板：打得開、關掉後還原', (await hs()).ctx === 'suspended' && await p.evaluate(() => !!document.querySelector('.mu-pan'))); ok('聊天頁沒有 JS 錯誤', !he.length, he); await hc.close();

  /* iPhone 開聊天頁：無聲檔不能被 CSP 擋，兩個分身都要解鎖 */
  for (const [n, sv] of [['設定已開', '{"s":1}'], ['播放中才開', '']]) {
    const ic = await b.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
    await ic.addInitScript(x => { if (x) localStorage.setItem('sekai-sfx', x); window.__csp = []; addEventListener('securitypolicyviolation', e => __csp.push(e.violatedDirective + ' ' + e.blockedURI)); }, sv);
    await ic.route(u => u.origin !== BASE, r => { const g = /bytes=(\d+)-/.exec(r.request().headers().range || ''), s = g ? +g[1] : 0, bf = files.song_a; if (!/\.mp3/.test(r.request().url())) return r.abort(); r.fulfill({ status: 206, body: bf.subarray(s), headers: { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-range': `bytes ${s}-${bf.length - 1}/${bf.length}`, 'access-control-allow-origin': '*' } }); });
    p = await ic.newPage(); await p.goto(BASE + '/hi.html', { waitUntil: 'domcontentloaded' }); await sleep(2000);
    await p.evaluate(async u => { const m = await import(u), d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:50'; document.body.appendChild(d); window.M = m.createMusic({ mount: d, getChar: () => 21, api: { incoming: false } }); d.appendChild(M.button); await m.loadTable(); }, mv);
    await p.evaluate(() => { const b = document.createElement('button'); b.id = 'zz'; b.style.cssText = 'position:fixed;left:0;top:0;width:60px;height:60px;z-index:99999'; b.onclick = () => M.play([{ vocal_id: 'vs_0001_01', title: 'A' }]); document.body.appendChild(b); }); await p.tap('#zz'); await sleep(1500);
    if (!sv) { await p.evaluate(async u => { const m = await import(u); m.bind(M._e, {}); document.getElementById('zz').onclick = () => m.set({ s: 1 }); }, hv); }
    await p.tap('#zz'); await sleep(1500);
    q = await p.evaluate(async u => { const m = await import(u); return { csp: __csp.filter(x => /media/.test(x)), ul: m._dbg().twins.map(t => t.ul), wet: m.stats().rigs.map(r => r.wet) }; }, hv); ok('iPhone 聊天頁（' + n + '）：點一下兩個分身都解鎖、沒有 CSP 違規', !q.csp.length && q.ul.length === 2 && q.ul.every(x => x === true) && q.wet.includes(true), q); await ic.close();
  }

  /* 舊 Safari：沒有 positionX、只有 setPosition */
  p = await b.newPage(); await p.goto(BASE + '/blank'); q = await p.evaluate(async () => { const m = await import('/js/soundfx.js'), oc = new OfflineAudioContext(2, 48000, 48000), mk = oc.createPanner.bind(oc), at = []; oc.createPanner = () => { const r = mk(), px = r.setPosition.bind(r); Object.defineProperty(r, 'positionX', { value: undefined }); r.setPosition = (x, y, z) => { at.push([+x.toFixed(2), +z.toFixed(2)]); px(x, y, z); }; return r; }; const bf = oc.createBuffer(1, 48000, 48000), d = bf.getChannelData(0); for (let i = 0; i < 48000; i++) d[i] = Math.random() * .2 - .1; const src = oc.createBufferSource(); src.buffer = bf; src.start(); const g = m.buildGraph(oc, m.norm({ s: 1, fix: 1, a: 90 })); src.connect(g.input); g.output.connect(oc.destination); const o = await oc.startRendering(), e = c => o.getChannelData(c).reduce((a, x) => a + x * x, 0); return { n: at.length, d: 10 * Math.log10(e(1) / e(0)) }; }); ok('沒有 positionX 時改用 setPosition（90 度，右耳較大聲）', q.n === 12 && q.d > 2, q); await p.close();
}
await b.close(); srv.close(); srv2.close(); console.log(fail ? fail + ' 項失敗' : '全部通過'); process.exit(fail ? 1 : 0);
