/* 演唱版本即時對切（js/ampver.js）：錄音量拍點有沒有斷、失敗時不停、連按、暫停、iPhone、更多版本、指令、等化器。
   node tests/ampver.mjs [--src] [--only=字] [--v]，說明見 tests/ampkit.mjs */
import { kit, wav, ok, sleep, IPHONE } from './ampkit.mjs';
const B = 150, files = { v1: wav(60, B, 400), s1: wav(60, B, 600), a1: wav(60, B, 800), a2: wav(60, B, 900), sh: wav(20, B, 700), v2: wav(30, B, 500) };
const edge = {}; Object.keys(files).forEach(k => { edge[k] = [9, { sh: 29, v2: 39 }[k] || 69, -8]; });
const VOC = { 9001: [['v1', 'o', '', [21]], ['s1', 's', '', [1, 2]], ['a1', 'a', '', [17]], ['a2', 'a', '', [18]], ['cl', 'l', '', [21]], ['in', 'i', '', []]], 9003: [['v1', 'o', '', [21]], ['sh', 's', '', [1]]] };
const K = await kit({ files, edge, songs: [{ id: 9001, title: '<b>甲', abnV: 'v1', abnS: 's1' }, { id: 9002, title: '乙', abnV: 'v2' }, { id: 9003, title: '丙', abnV: 'v1', abnS: 'sh' }], data: { 'karaoke-index.js': 'export const VOC=' + JSON.stringify(VOC) + ';export const MV_O=[],MV_S=[];' } });
const T = [], t = (name, opt, fn) => T.push({ name, opt, fn });
/* 每一聲都該在 0.4 秒的格子上：回最大的偏差（毫秒） */
const off = h => { const d = h.slice(1).map((x, i) => (x - h[i]) - Math.round((x - h[i]) / .4) * .4); return Math.max(...d.map(Math.abs)) * 1000; };
/* 慢的機器對齊超過 2 秒、4 秒時，js/ampver.js 會刻意放寬容許的差（35、100 毫秒），免得一直等；快的時候照 base */
const lim = async (p, base) => { const d = await p.evaluate(async () => { const u = performance.getEntriesByType('resource').map(r => r.name).filter(n => /\/js\/ampver\.js/.test(n))[0]; return (await import(u)).dbg; }); return d.al > 4000 ? Math.max(base, 130) : d.al > 2000 ? Math.max(base, 65) : base; };
const press = (p, v) => p.click(`.amp-ver [data-ver=${v}]`);
/* 以下都在頁面裡量，不靠時鐘推算播放位置（機器忙的時候 evaluate 來回一趟就好幾百毫秒，聲音自己也會落後時鐘幾百毫秒）：
   watch＝換過去的那一瞬間，新舊兩個 audio 的位置差幾秒（兩個都還在播，直接相減）；played＝等歌真的再播 sec 秒；
   swapped＝等換版本整個做完，回播放器自己量的毫秒（沒換成是 -1） */
const DBG = `(async () => (await import(performance.getEntriesByType('resource').map(r => r.name).filter(n => /\\/js\\/ampver\\.js/.test(n))[0])).dbg)()`;
const watch = p => p.evaluate(() => { window.SW0 = APP._audio; window.SW = null; if (!window.SWon) { window.SWon = 1; MIX.on('leave', o => { if (o.why === 'version' && !SW) SW = { d: +(APP._audio.currentTime - SW0.currentTime).toFixed(3), at: SW0.currentTime, both: !SW0.paused && !APP._audio.paused && APP._audio !== SW0 }; }); } });
const played = (p, sec) => p.evaluate(x => new Promise(r => { const a = APP._audio, t = a.currentTime, z = performance.now(), iv = setInterval(() => { if (APP._audio !== a || a.currentTime > t + x || performance.now() - z > 15000) { clearInterval(iv); r(); } }, 50); }), sec);
const arm = p => p.evaluate(`${DBG}.then(d => { d.ms = -1; })`);
const swapped = async (p, abn) => ((await p.until(`ST().abn === "${abn}" && !APP._verTo`, 20000)) < 0 ? -1 : p.evaluate(`${DBG}.then(d => d.ms)`));

t('同一秒對切', {}, async p => {
  await p.play([9001, 9002]); await p.full(); await p.seek(20); await sleep(800); await arm(p); await watch(p); const m = await p.mark(); await press(p, 'sekai');
  ok(await p.evaluate(() => document.querySelector('[data-ver=sekai]').getAttribute('aria-pressed') === 'true' && ST().abn === 'v1'), '按了馬上亮，舊的還在播'); const ms = await swapped(p, 's1'); ok(ms >= 0 && ms <= 11000, '換過去（毫秒，播放器自己量的）', ms); await played(p, 1.5);
  const s = await p.st(), r = await p.evaluate(x => ({ g: GAP(x), h: HITS(x) }), m), w = await p.evaluate(() => SW); ok(w && w.both && Math.abs(w.d) < .3 && s.t > w.at + 1.4 && s.vol > .6 && s.ui === 's1' && s.pref === 'sekai' && s.i === 0, '接在同一秒（換的那一瞬間新舊位置差幾秒）', [w, s]); ok(r.g < 380 && r.h.length > 5, '一拍都沒少（空白毫秒，一拍 400）', r.g); ok(off(r.h) < await lim(p, 30), '拍點最大偏差（毫秒）', Math.round(off(r.h)));
  ok(await p.evaluate(() => EV.join(' ').includes('leave:v1:version song:s1')), '事件', await p.evaluate(() => EV)); await arm(p); await press(p, 'virtual'); const b = await swapped(p, 'v1'); ok(b >= 0 && b <= 11000, '換回來（毫秒，播放器自己量的）', b);
  await p.evaluate(() => { APP._plCtl('next'); }); ok(await p.yes('ST().abn === "v2" && ST().t < 12'), '下一首照常');
});
t('連按只算最後一次', {}, async p => {
  await p.play([9001, 9002]); await p.full(); await p.seek(20); for (const v of ['sekai', 'virtual', 'sekai', 'virtual', 'sekai']) { await press(p, v); await sleep(120); } ok(await p.yes('ST().abn === "s1"', 11000), '停在最後按的'); await sleep(2500); const s = await p.st(); ok(s.abn === 's1' && s.t > 20 && await p.evaluate(() => ENV.filter(x => !x.a.paused).length === 1), '只有一個在播', s);
});
t('載不到就不動', {}, async p => {
  await p.play([9001, 9002]); await p.full(); await p.seek(20); K.hold.s1 = 1; const m = await p.mark(); await press(p, 'sekai'); ok(await p.yes('/先維持原本的/.test((document.querySelector(".amp-toast") || {}).textContent)', 9000), '有說明'); await p.yes('ST().vol > .6', 2000); /* 剛跳秒的淡入可能還沒完 */ let s = await p.st(); ok(s.abn === 'v1' && !s.paused && s.vol > .6 && s.pref === 'virtual', '原本的繼續播、偏好還原', s); ok(await p.evaluate(x => GAP(x), m) < 380, '聲音沒斷'); ok(await p.evaluate(() => document.querySelector('[data-ver=virtual]').getAttribute('aria-pressed') === 'true'), '按鈕回到原本的版本');
  K.hold.a1 = 'hang'; const [r, z] = await p.evaluate(async () => { const z = performance.now(), r = await __player.cmd('ver', 'a1'); return [r, Math.round(performance.now() - z)]; }); ok(!r.ok && z < 8000, '一直沒回應：6 秒放棄（頁面裡量的毫秒）', [r, z]); s = await p.st(); ok(s.abn === 'v1' && !s.paused, '還在播', s);
});
t('換到一半換歌、暫停', {}, async p => {
  await p.play([9001, 9002]); await p.full(); await p.seek(20); await press(p, 'sekai'); await p.evaluate(() => APP._plCtl('next')); await sleep(3000); let s = await p.st(); ok(s.abn === 'v2' && s.i === 1 && !s.paused, '換歌優先', s); await p.evaluate(() => APP._plCtl('prev')); await p.evaluate(() => APP._qIdx === 1 && APP._plCtl('prev')); ok(await p.yes('ST().abn === "s1" && !ST().paused'), '回到上一首用新的版本', await p.st());
  await p.seek(30); await sleep(500); await press(p, 'virtual'); await p.evaluate(() => APP._plCtl('pause')); ok(await p.yes('ST().abn === "v1"'), '按了暫停：換好停著'); await sleep(900); s = await p.st(); ok(s.paused && s.t >= 29.9 && s.t < 32, '停在同一秒', s);
  await press(p, 'sekai'); ok(await p.yes('ST().abn === "s1" && !ST().paused && ST().t > 29.9 && ST().t < 34', 8000), '暫停中按版本：從同一秒播', await p.st());
});
t('比較短的版本、變速中', {}, async p => {
  await p.play([9003, 9002]); await p.evaluate(() => { APP.setState({ plRepeat: 'off' }); MIX.setSpeed(1.25); }); await p.seek(20); await sleep(400); const m = await p.mark(); const r = await p.cmd('ver', 'sekai'); let s = await p.st(); ok(r.ok && s.abn === 'sh' && s.rate === 1.25, '速度留著', [r.text, s]); await p.until(`HITS(${m}).length >= 5`, 8000); /* 錄到 4 個間隔才量；一個都沒錄到不能算過 */ const h = await p.evaluate(x => HITS(x), m), d = h.slice(1).map((x, i) => x - h[i]); ok(d.length >= 4 && d.every(x => Math.abs(x - Math.round(x / .32) * .32) < .04), '變速中也對得上', d.map(x => Math.round(x * 1000)));
  await p.cmd('ver', 'virtual'); await p.evaluate(() => { MIX.setSpeed(1); APP._audio.currentTime = 50; }); await sleep(500); await p.cmd('ver', 'sh'); ok(await p.evaluate(() => EV.includes('song:sh') && !/undefined/.test(EV.join())), '超過長度也不出錯'); ok(await p.yes('ST().abn === "v2"', 8000), '在短版本的結尾接下一首', await p.st());
});
t('更多版本與指令', { vp: { width: 360, height: 640 }, touch: true }, async p => {
  await p.play([9001, 9002]); await p.full(); await p.waitForSelector('.amp-vm'); ok((await p.fits()).ok, '360 寬放得下', await p.fits()); await p.click('.amp-vm');
  const l = await p.evaluate(() => [...document.querySelectorAll('.amp-xpop button')].map(b => [b.textContent, b.offsetHeight, b.getAttribute('aria-checked')])); ok(l.length === 4 && l.every(x => x[1] >= 44) && l.filter(x => x[2] === 'true').length === 1 && !/ver\./.test(l.join()), '四個版本，沒有伴奏與演唱會', l);
  await p.click('.amp-xpop button:nth-of-type(3)'); ok(await p.yes('ST().abn === "a1"', 11000), '換成指定的歌手'); await sleep(200); let s = await p.st(); ok(s.pref === 'virtual' && await p.evaluate(() => APP._queue[0]._va === 'a1' && !SG[0]._va && document.querySelector('.amp-vm').getAttribute('aria-pressed') === 'true' && ![...document.querySelectorAll('[data-ver]')].some(b => b.getAttribute('aria-pressed') === 'true')), '只換這一首', s);
  let r = await p.cmd('now'); ok(/Another Vocal/.test(r.now.version), '狀態說得出版本', r.now.version); ok(await p.evaluate(() => APP._snapOf().pl.q[0]._va === 'a1'), '重新整理也記得'); r = await p.cmd('ver'); ok(r.ok && r.list.length === 4, '列出版本', r.text); r = await p.cmd('ver', 18); ok(r.ok && (await p.st()).abn === 'a2', '用角色指定', r.text); r = await p.cmd('ver', 'sekai'); s = await p.st(); ok(r.ok && s.abn === 's1' && s.pref === 'sekai' && !await p.evaluate(() => APP._cur._va), '回到一般版本', [r.text, s]); r = await p.cmd('ver', 'anvo'); ok(r.ok && /^a/.test((await p.st()).abn), 'Another Vocal', r.text); r = await p.cmd('ver', 'xx'); ok(!r.ok, '沒有的版本', r); r = await p.cmd('source', 'virtual'); ok(r.ok && (await p.st()).abn === 'v1', '原本的指令也走對切', r.text);
  await p.evaluate(() => { APP._plCtl('next'); }); await sleep(600); ok(await p.evaluate(() => getComputedStyle(document.querySelector('.amp-vm')).display === 'none'), '下一首沒有更多版本就收起來'); r = await p.cmd('ver', 'sekai'); ok(r.ok && /下一首/.test(r.text) && (await p.st()).abn === 'v2', '這首沒有就說清楚', r.text);
});
t('iPhone 靜音對齊再換', IPHONE, async p => {
  await p.play([9001, 9002]); await p.full(); await p.waitForSelector('.amp-vm'); await p.seek(20); await sleep(600); const m = await p.mark(); await press(p, 'sekai'); ok(await p.yes('ST().abn === "s1"', 11000), '換過去'); await sleep(1200); const s = await p.st(), h = await p.evaluate(x => HITS(x), m); ok(!s.muted && s.t > 20, '有聲音、接同一秒', s); ok(h.length > 4 && off(h) < await lim(p, 80) /* 這裡是 Chromium 假裝 iPhone：它解除靜音的瞬間位置會自己跳 30～60 毫秒，再加對齊容許的 20 */, '拍點最大偏差（毫秒）', Math.round(off(h)));
  await p.evaluate(() => { const o = HTMLMediaElement.prototype.play; let n = 0; HTMLMediaElement.prototype.play = function () { if (this.muted && !n++) return Promise.reject(new DOMException('x', 'NotAllowedError')); return o.call(this); }; }); const t0 = (await p.st()).t; await press(p, 'virtual'); ok(await p.yes(`ST().abn === "v1" && !ST().paused && ST().t >= ${t0 - .5}`), '不讓第二個出聲：從同一秒重播', await p.st());
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); }); const r = await p.cmd('ver', 'sekai'); ok(!r.ok && (await p.st()).abn === 'v1' && !(await p.st()).paused && /畫面關著/.test(r.text), '畫面關著不換、照播，原因說對', r.text);
});
t('等化器開著', { raw: 1 }, async p => {
  await p.play([9001, 9002]); await p.cmd('sfx', { preset: 'bass' }); await p.evaluate(async () => { const m = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/js\/soundfx\.js/.test(n)); window.FX = await import(m); }); ok(await p.yes('FX.stats().rigs.some(r => r.cur && r.wet)', 9000), '音效接上'); await p.seek(20); await sleep(500); const r = await p.cmd('ver', 'sekai'); ok(r.ok, '換版本', r.text); ok(await p.yes('FX.stats().rigs.some(r => r.cur && r.wet && Math.abs(r.drift) < .5 && r.v > .6)', 9000), '新版本也接上音效', await p.evaluate(() => FX.stats().rigs));
});
t('英文、日文在 360 寬', { vp: { width: 360, height: 640 }, touch: true }, async p => {
  await p.play([9001]); await p.full(); await p.waitForSelector('.amp-vm'); await p.cmd('loop', '20-30');
  for (const [l, x] of Object.entries({ en: ['Virtual Singer ver.', 'SEKAI ver.', 'More'], ja: ['バーチャル・シンガーver.', 'セカイver.', 'もっと見る'] })) { await p.evaluate(async t => { document.querySelectorAll('.amp-ver button').forEach((b, i) => { b.textContent = t[i]; }); const u = performance.getEntriesByType('resource').map(e => e.name).find(n => /ampver\.js/.test(n)); (await import(u)).mark(); }, x); const f = await p.fits(), w = await p.evaluate(() => { const m = document.querySelector('.amp-prog .tm'); return [m.scrollWidth, m.clientWidth]; }); ok(f.ok && w[0] <= w[1], l + ' 不破版', [f, w]); }
});
await K.run('ampver', T);
