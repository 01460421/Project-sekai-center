/* 播放器各功能同時開著的時候：單曲循環、睡眠定時、段落循環、變速、對拍、版本對切、電台、播完之後、音效；以及「⋯」選單與返回鍵。
   node tests/ampall.mjs [--src] [--only=字] [--v] */
import { kit, wav, ok, sleep, IPHONE } from './ampkit.mjs';
const T = [], t = (name, opt, fn) => T.push({ name, opt, fn }), files = { v1: wav(30, 0, 440), s1: wav(30, 0, 520), v2: wav(30, 0, 600), v3: wav(30, 0, 700), v4: wav(30, 0, 800) };
const edge = {}; Object.keys(files).forEach(k => { edge[k] = [9, 39, -9]; });
const songs = [{ id: 9001, title: '一', abnV: 'v1', abnS: 's1' }, { id: 9002, title: '二', abnV: 'v2' }, { id: 9003, title: '三', abnV: 'v3' }, { id: 9004, title: '四', abnV: 'v4' }];
const ab = '14-16', inAB = async p => { const l = []; for (let i = 0; i < 12; i++) { await sleep(250); l.push((await p.st()).t); } return l; }, within = l => l.slice(4).every(x => x >= 13.7 && x <= 16.4);

t('段落循環＋單曲循環', {}, async p => {
  await p.play([9001, 9002]); await p.cmd('repeat', 'one'); await p.cmd('loop', ab); let l = await inAB(p); ok(within(l) && (await p.st()).abn === 'v1', '兩個同時開：照段落循環', l);
  await p.cmd('loop', 'off'); await p.seek(37.5); ok(await p.yes("APP._audio._abn === 'v1' && APP._audio.currentTime < 20 && !APP._audio.paused", 9000), '取消段落後，單曲循環接回開頭', await p.st());
});
t('段落循環＋睡眠定時', {}, async p => {
  await p.play([9001, 9002]); await p.cmd('loop', ab); await sleep(300); const r = await p.cmd('sleep', 'song'); ok(r.ok, '這首播完就停', r); await p.seek(37); ok(await p.yes('APP._audio.paused || !APP.state.playAbn', 9000) && !(await p.evaluate(() => EV.join())).includes('song:v2'), '播到底就停，不被段落循環卡住、不接下一首', await p.st());
});
t('變速＋對拍＋接歌', {}, async p => {
  await p.play([9001, 9002, 9003]); await p.cmd('mix', 'beat'); await p.cmd('speed', 1.5); await p.seek(33); ok(await p.yes("APP._audio._abn === 'v2' && APP._audio._live", 9000), '變速時照樣接得上'); ok((await p.st()).rate === 1 && await p.evaluate(() => MIX.lastMix().how) === 'fade', '變速時不對拍、改淡入淡出，下一首回原速', await p.evaluate(() => MIX.lastMix()));
});
t('版本對切＋段落循環＋變速＋音效', { raw: true }, async p => {
  await p.evaluate(() => { window.VOC1 = 1; }); await p.play([9001, 9002]); const f = await p.cmd('sfx', { surround: true }); ok(f.ok, '環繞開', f); await p.cmd('sfx', { preset: 'bass' }); ok(await p.yes("(() => { const c = JSON.parse(localStorage.getItem('sekai-sfx') || '{}'); return c.s && c.e; })()"), '環繞與等化器同時開', await p.evaluate(() => localStorage.getItem('sekai-sfx')));
  await p.cmd('loop', ab); await p.cmd('speed', .75); const r = await p.cmd('ver', 'sekai'); ok(r.ok, '換版本', r); const s = await p.st(); ok(s.abn === 's1' && s.rate === .75 && !s.paused, '換過去後速度照舊、沒停', s); const l = await inAB(p); ok(within(l), '循環留著', l);
  await p.cmd('loop', 'off'); await p.cmd('speed', 1); await p.seek(34); ok(await p.yes("APP._audio._abn === 'v2' && APP._audio._live && !APP._audio.paused", 9000), '取消後接下一首');
});
t('電台與播完之後', {}, async p => {
  await p.play([9001, 9002]); await p.cmd('after', 'like'); ok((await p.cmd('now')).now.after === 'like', '接相似的歌'); await p.cmd('repeat', 'one'); await sleep(600); const n = (await p.cmd('now')).now; ok(n.after === 'one', '改成單曲循環：照單曲循環', n); await p.cmd('repeat', 'off'); await sleep(600); ok((await p.cmd('now')).now.after === 'stop', '不會偷偷變回接相似的歌');
});
for (const [n, o] of [['手機 360', { vp: { width: 360, height: 640 }, touch: true }], ['iPhone 360', IPHONE], ['平板', { vp: { width: 820, height: 1180 }, touch: true }], ['桌機', { vp: { width: 1440, height: 900 } }]]) t('選單與返回：' + n, o, async p => {
  await p.play([9001, 9002, 9003]); await p.full(); ok((await p.fits()).ok, '播放畫面放得下', await p.fits()); await p.click('.amp-more');
  const m = await p.evaluate(() => { const e = document.querySelector('.amp-menu'), r = e.getBoundingClientRect(), q = [...e.querySelectorAll('.amp-mq button')]; return { n: q.length, one: new Set(q.map(b => Math.round(b.getBoundingClientRect().top))).size, in: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, small: [...e.querySelectorAll('button')].filter(b => b.offsetHeight < 44 || b.offsetWidth < 44).length, over: q.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => [b.textContent, b.scrollWidth, b.clientWidth]) }; });
  ok(m.n === 4 && m.one === 1 && m.in && !m.small && !m.over.length, '選單：常用四顆排一列、不出畫面、44px', m);
  await p.click('.amp-menu [data-m=add]'); await p.waitForSelector('.amp-xpop [data-v="+"]'); await p.keyboard.press('Escape'); ok(await p.$('.amp-full') && !(await p.$('.amp-xpop')), 'Esc 只關加入清單的選單');
  await p.evaluate(() => { const f = document.querySelector('.amp-full'); f.scrollTop = 200; f.scrollLeft = 200; }); ok(await p.yes("(() => { const f = document.querySelector('.amp-full'), r = document.querySelector('.amp-in').getBoundingClientRect(); return !f.scrollTop && !f.scrollLeft && r.top >= 0; })()"), '整層不會被捲走'); await p.click('.amp-bot [data-p=lib]'); await p.click('.amp-lt [data-v=hist]'); await p.waitForSelector('[data-k=recap]'); await p.click('[data-k=recap]'); await p.waitForSelector('.amp-sh'); await p.evaluate(() => history.back()); ok(await p.yes("!document.querySelector('.amp-sh')") && await p.$('.amp-full'), '返回鍵先關回顧，播放器還在'); await p.evaluate(() => history.back()); ok(await p.yes("!document.querySelector('.amp-full')"), '再按一次才關播放器'); ok(!(await p.st()).paused, '音樂沒停');
});
const PHONE = { vp: { width: 360, height: 640 }, touch: true }, lsSet = (p, o) => p.evaluate(x => Object.keys(x).forEach(k => localStorage.setItem(k, typeof x[k] === 'string' ? x[k] : JSON.stringify(x[k]))), o), pls = p => p.evaluate(() => JSON.parse(localStorage.getItem('sekai-amp-pls') || '[]'));
const openLib = async p => { await p.evaluate(() => window.dispatchEvent(new CustomEvent('sc-amp-open', { detail: { p: 'pl' } }))); await p.waitForSelector('.amp-plg'); await sleep(300); }, undo = p => p.click('.amp-full .amp-toast button');
t('AI 播聆聽紀錄的歌：沒允許就不給歌名', {}, async p => {
  const n = Math.floor(Date.now() / 1000), d = new Date(), k = '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2), m = { t: [300, 6], h: Array(24).fill(0), s: { v1: [9001, 60, 1], v2: [9002, 90, 2], v3: [9003, 150, 3] } };
  await lsSet(p, { 'sekai-amp-hist': { v: 1, on: 1, ai: 0, l: [[n - 900, 9001, 'v1', 60, 1], [n - 600, 9003, 'v3', 60, 1], [n - 300, 9002, 'v2', 60, 1]], d: {}, m: { [k]: m }, g: { 9001: [1, n - 900, 0], 9002: [2, n - 300, 0], 9003: [3, n - 600, 0] } } });
  await p.evaluate(async () => { window.AI = (await import('/js/aplay.js?t')).forHi({ dock: true, music: () => Promise.resolve(null), self: () => 0 }); const S = (await import('/js/aplay.js?t')).site(window.__player); window.ASK = (a, v) => S.run({ action: a, value: v, ai: 1 }); });
  const names = r => /[一二三四]"|《|"id"/.test(JSON.stringify(Object.assign({}, r, { note: '' }))) || /《/.test(r.note);
  for (const [a, v, q] of [['history', 'recent', '9002,9003,9001'], ['smart', 'top', '9003,9002,9001'], ['smart', 'unheard', '9004']]) { const r = await p.evaluate(x => ASK(x[0], x[1]), [a, v]); ok(r.ok && !names(r) && r.now.playing && (await p.evaluate(() => APP._queue.map(s => s.id).join())) === q, a + ' ' + v + '：照播，不給歌名與順序', r); }
  await p.evaluate(() => ASK('history', 'recent')); let r = await p.evaluate(() => ASK('next')); ok(r.ok && !names(r), '下一首：不說是哪首', r); r = await p.evaluate(() => ASK('status')); ok(r.now.title === '三' && !r.now.next, '問現在播什麼：只給這一首', r); ok(await p.evaluate(() => APP._snapOf().pl.q.every(x => x._h)), '重新整理後照樣不給');
  await p.evaluate(() => PLAY([9001, 9002])); await sleep(500); r = await p.evaluate(() => ASK('status')); ok(r.now.title === '一' && r.now.next[0] === '二', '自己挑的歌照常', r);
  await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('sekai-amp-hist')); o.ai = 1; localStorage.setItem('sekai-amp-hist', JSON.stringify(o)); }); r = await p.evaluate(() => ASK('history', 'recent')); ok(r.now.title && r.now.next.length === 2, '允許後才給', r);
});
t('下載清單：照指定的演唱版本', {}, async p => {
  await lsSet(p, { 'sekai-amp-pls': [{ id: 'pa', name: '甲', ids: [9001, 9003], vo: { 9001: 's001x' } }] });
  await p.evaluate(async () => {
    const f = window.fetch; window.GOT = []; window.fetch = (u, o) => { const m = /\/aud\/.*\/([^/]+)\.mp3/.exec(String(u)); if (!m) return f(u, o); GOT.push(m[1]); const b = new Uint8Array(70000); b.set([0x49, 0x44, 0x33]); return Promise.resolve(new Response(b, { headers: { 'content-type': 'audio/mpeg' } })); };
    SG.find(s => s.id === 9001).abnS = 's001x'; await caches.delete('sekai-audio-v1'); const n = performance.getEntriesByType('resource').map(e => e.name).find(x => /\/js\/offline\.js/.test(x)); window.OFF = await import(n);
  });
  await openLib(p); await p.click('[data-act=plopen]'); await p.click('[data-off=dl]'); ok(await p.yes("OFF.stats().have.length === 2 && !OFF.stats().jobs.length", 9000), '下載完'); let h = await p.evaluate(() => OFF.stats().have.map(x => x.split('/')[2]).sort().join()); ok(h === 's001x,v3', '抓的是指定的那一版', [h, await p.evaluate(() => GOT)]);
  ok(/已可離線播放/.test(await p.textContent('.amp-off')) && (await p.$$('.amp-side .amp-row .amp-offb')).length === 2, '畫面說可離線播放，兩首都有標記');
  await p.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })); await p.click('[data-act=plplay]'); await sleep(500); const s = await p.evaluate(() => [APP._qIdx, APP.songAbn(APP._queue[0]), APP._audio && APP._audio._abn]); ok(s.join() === '0,s001x,s001x', '離線按播放：從第一首開始，沒有跳過', s); await p.evaluate(() => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }));
  await p.click('[data-act=plmore]'); await p.click('.amp-xpop [data-v=vo]'); await sleep(300); ok(/1 \/ 2/.test(await p.textContent('.amp-off')), '取消指定版本：狀態照新的版本重算', await p.textContent('.amp-off')); await undo(p); await sleep(300); ok(/已可離線播放/.test(await p.textContent('.amp-off')), '復原後又是可離線播放');
  await lsSet(p, { 'sekai-amp-pls': [{ id: 'pb', name: '乙', ids: [9001] }] }); await p.evaluate(() => { SG.find(s => s.id === 9001).abnS = 's1'; }); await p.click('[data-act=plback]'); await sleep(600); await p.click('[data-act=plopen]'); await p.click('[data-off=dl]'); ok(await p.yes("/已可離線播放/.test(document.querySelector('.amp-off').textContent)", 6000), '沒指定版本：照偏好'); await p.evaluate(() => APP.renderVals().onVocalPref({ currentTarget: { dataset: { v: 'sekai' } } })); ok(await p.yes("/下載其餘 1 首/.test(document.querySelector('.amp-off').textContent)", 3000), '換平常聽的版本：變成還沒下載，不說成被清掉', await p.textContent('.amp-off'));
});
t('刪除清單的復原、改名', {}, async p => {
  p.on('dialog', d => d.accept()); await lsSet(p, { 'sekai-amp-pls': [{ id: 'pa', name: '甲', ids: [9001] }, { id: 'pb', name: '乙', ids: [9002] }] }); await openLib(p); const del = async () => { await p.click('[data-act=plopen][data-id=pa]'); await p.click('[data-act=plmore]'); await p.click('.amp-xpop [data-v=pldel]'); await p.waitForSelector('.amp-toast.u button'); };
  await del(); await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('sekai-amp-pls')); l.push({ id: 'pn', name: '新的', ids: [9003] }); localStorage.setItem('sekai-amp-pls', JSON.stringify(l)); }); await undo(p); await sleep(200); ok((await pls(p)).map(x => x.name).join() === '甲,乙,新的', '復原：放回原位，新的還在', await pls(p));
  await p.click('[data-act=plback]'); await del(); await p.evaluate(() => { const l = JSON.parse(localStorage.getItem('sekai-amp-pls')); while (l.length < 10) l.push({ id: 'x' + l.length, name: 'x', ids: [] }); localStorage.setItem('sekai-amp-pls', JSON.stringify(l)); }); await undo(p); await sleep(200); ok((await pls(p)).length === 10 && !(await pls(p)).some(x => x.id === 'pa') && /最多 10 個/.test(await p.textContent('.amp-toast')), '已滿 10 個：不蓋掉別的，並說明');
  await lsSet(p, { 'sekai-amp-pls': [{ id: 'pa', name: '甲', ids: [9001, 9002] }, { id: 'pb', name: '乙', ids: [] }] }); await p.evaluate(() => document.querySelector('.amp-bot [data-p=lib]').click()); await openLib(p); await p.click('[data-act=plopen][data-id=pa]'); const ren = async () => { await p.click('[data-act=plren]'); await p.fill('.amp-side .amp-menu input', '改名'); };
  await ren(); await lsSet(p, { 'sekai-amp-pls': [{ id: 'pa', name: '甲', ids: [9001, 9002, 9004] }, { id: 'pb', name: '乙', ids: [] }, { id: 'pc', name: '丙', ids: [9003] }] }); await p.click('.amp-side [data-ok]'); const l = await pls(p); ok(l.map(x => x.name).join() === '改名,乙,丙' && l[0].ids.length === 3, '改名只改名字，期間的變更都在', l);
  await ren(); await lsSet(p, { 'sekai-amp-pls': [{ id: 'pb', name: '乙', ids: [] }] }); await p.click('.amp-side [data-ok]'); await sleep(200); ok((await pls(p)).length === 1 && /已經不在/.test(await p.textContent('.amp-toast')), '清單已經被刪：不會寫回來，並說明');
});
t('智慧清單的復原', {}, async p => {
  const r = { all: [], sort: 'new', limit: 5 }; await lsSet(p, { 'sekai-amp-smart': [{ id: 'sa', name: '甲', rule: r }, { id: 'sb', name: '乙', rule: r }] }); await openLib(p); await p.click('[data-sm=sa]'); await p.click('[data-k=del]'); await p.click('[data-k=del]'); await p.waitForSelector('.amp-toast.u button');
  await p.evaluate(x => { const l = JSON.parse(localStorage.getItem('sekai-amp-smart')); l.push({ id: 'sn', name: '新的', rule: x }); localStorage.setItem('sekai-amp-smart', JSON.stringify(l)); }, r); await undo(p); await sleep(200); const l = await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-amp-smart')).map(x => x.name).join()); ok(l === '甲,乙,新的', '放回原位，新的還在', l);
});
t('暫停後換版本：紀錄接續', {}, async p => {
  await p.play([9001, 9002]); ok(await p.yes('APP._hist', 5000), '開始記錄'); await sleep(7000); await p.evaluate(() => APP._plCtl('pause')); await sleep(300); await p.cmd('ver', 'sekai'); await sleep(300); const HI = () => p.evaluate(() => JSON.parse(localStorage.getItem('sekai-amp-hist'))); let h = await HI(); ok(h.l.length === 1 && h.l[0][4] === 0 && !(h.g[9001] && h.g[9001][2]), '不算跳過', h.l);
  await p.evaluate(() => APP._plCtl('play')); await sleep(14500); await p.evaluate(() => APP._plCtl('pause')); await sleep(300); h = await HI(); ok(h.g[9001] && h.g[9001][0] === 1 && !h.g[9001][2] && h.l.length === 2, '前後合計超過一半：算一次播放', [h.l, h.g]); ok(await p.evaluate(() => EV.join(' ').includes('leave:v1:version song:s1')), '離開的原因是換版本', await p.evaluate(() => EV));
  await p.evaluate(() => APP._plCtl('next')); await sleep(2500); await p.evaluate(() => { APP._plCtl('play'); }); await sleep(2500); await p.evaluate(() => { PLAY([9003]); }); await sleep(500); h = await HI(); ok(h.g[9002] && h.g[9002][2] === 1, '真的跳過還是記成跳過', h.g);
});
t('清除紀錄再復原：正在播的接著記', {}, async p => {
  await p.play([9001, 9002]); await p.yes('APP._hist', 5000); await sleep(6500); await p.evaluate(() => { const n = performance.getEntriesByType('resource').map(e => e.name).find(x => /\/js\/amphist\.js/.test(x)); return import(n).then(m => { window.HM = m; }); }); await p.evaluate(() => APP._plCtl('pause')); await sleep(200); await p.evaluate(() => APP._plCtl('play'));
  const row = () => p.evaluate(() => { const l = JSON.parse(localStorage.getItem('sekai-amp-hist')).l; return [l.length, l[0] && l[0][3]]; }), a = await row(); await p.evaluate(() => { window.UN = HM.clear(); }); await sleep(1500); ok((await row())[0] === 0, '清掉了'); await p.evaluate(() => { HM.setAi(1); HM.setAi(0); UN(); }); await sleep(5000); await p.evaluate(() => APP._plCtl('pause')); await sleep(300); const b = await row(); ok(a[0] === 1 && b[0] === 1 && b[1] >= a[1] + 5 && b[1] < a[1] + 10, '復原後同一筆繼續累計', [a, b]);
  await p.evaluate(() => { APP._plCtl('play'); window.UN = HM.clear(); APP._plCtl('next'); }); await sleep(7000); await p.evaluate(() => APP._plCtl('pause')); await sleep(300); await p.evaluate(() => { HM.setAi(1); UN(); }); const l = await p.evaluate(() => JSON.parse(localStorage.getItem('sekai-amp-hist'))); ok(l.l.length === 2 && l.l[1][1] === 9002 && l.ai === 1 && Object.values(l.d)[0][0] === l.l[0][3] + l.l[1][3], '清除後新聽的也留著、合計對得上、開關不倒退', l.l); await p.evaluate(() => { const r = HM.recent(9, true).pop(); window.UN = HM.del(r.t, r.id); UN(); }); ok((await row())[0] === 2, '單筆刪除的復原');
});
t('手機開著練習再開清單、佇列', PHONE, async p => {
  await lsSet(p, { 'sekai-amp-pls': [{ id: 'pa', name: '甲', ids: [9001] }] }); await p.play([9001, 9002]); await p.full(); const H = () => p.evaluate(() => Math.round(document.querySelector('.amp-side').getBoundingClientRect().height)), pr = () => p.evaluate(() => { const e = document.querySelector('.lpf'); return !!e && e.getClientRects().length > 0; });
  await p.click('.amp-bot [data-p=lib]'); await sleep(300); const h0 = await H(); await p.click('.amp-bot [data-p=lib]'); await p.click('.amp-more'); await p.click('[data-xi=loop]'); await p.waitForSelector('.lpf'); ok(await pr() && (await p.fits()).ok, '練習打開');
  for (const k of ['lib', 'queue', 'lyr']) { await p.click('.amp-bot [data-p=' + k + ']'); await sleep(300); const h = await H(); ok(h >= h0 - 2 && !(await pr()) && (await p.fits()).ok, k + '：高度跟沒開練習一樣', [h0, h]); }
  await p.cmd('loop', '14-30'); await sleep(300); let h = await H(); ok(h >= h0 - 56 && await p.isVisible('.lpc') && /循環/.test(await p.textContent('.lpc')), '循環中：只留一條提示', [h0, h]); await p.click('.lpc button'); await sleep(300); ok(await pr() && !(await p.evaluate(() => document.querySelector('.amp-full').classList.contains('panel'))), '按提示：回到整塊練習'); ok((await p.fits()).ok, '回來也放得下');
  await p.click('.amp-bot [data-p=lib]'); await p.click('.amp-bot [data-p=lib]'); await sleep(200); ok(await pr(), '關掉面板就恢復');
});
t('320 寬的練習', { vp: { width: 320, height: 568 }, touch: true }, async p => {
  await p.play([9001, 9002]); await p.full(); await p.click('.amp-more'); await p.click('[data-xi=loop]'); await p.waitForSelector('.lpf'); await p.cmd('loop', '14.5-30.5'); await sleep(200); const f = await p.fits(); ok(f.ok, '沒有按鈕被切掉或互相蓋住', f); ok(await p.evaluate(() => [...document.querySelectorAll('.lpf button')].every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44)), '按鈕至少 44px');
});
for (const vp of [{ width: 360, height: 640 }, { width: 740, height: 360 }]) t('新功能提示不蓋住「⋯」選單 ' + vp.width, { vp, touch: true }, async p => {
  await p.play([9001, 9002]); await p.evaluate(() => window.dispatchEvent(new CustomEvent('sc-amp-open'))); await p.waitForSelector('.amp-full'); const has = await p.yes("document.querySelector('.tw-tip')", 9000); ok(has, '第一次會出現提示'); await p.click('.amp-more'); ok(await p.yes("!document.querySelector('.tw-tip')", 1000), '打開選單就收掉'); await p.click('[data-xi=loop]', { timeout: 3000 }); ok(await p.yes("document.querySelector('.lpf')", 4000), '點得到「練習」');
});
await (await kit({ files, songs, edge, data: { 'karaoke-index.js': "export const VOC = { 9001: [['v1','o','',[21]],['s1','s','',[1]]] };" } })).run('ampall', T);
