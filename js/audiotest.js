/* ---------- 播放診斷（app.html?audiotest=1）：iPad／iPhone 播不出聲時，直接在畫面上看 Safari 回報什麼 ----------
   js/gx.js 看到網址有 audiotest 才載這支。四個來源各一顆按鈕（各自新建 audio 播），再一顆用站內播放器播；
   每個事件（開始載入、拿到長度、可以播、開始出聲、時間前進、錯誤代碼、play() 被拒的原因）都列出來，截圖回報就好。 */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ERR = { 1: '1 中止', 2: '2 網路錯誤', 3: '3 解碼失敗', 4: '4 來源不支援／被拒（常見於 403）' };

export function run(app) {
  if (document.getElementById('atest')) return;
  const abn = 'vs_0616_01', p = 'music/long/' + abn + '/' + abn + '.mp3';
  const SRC = [['sekai.best 日服', 'https://storage.sekai.best/sekai-jp-assets/' + p], ['鏡像 日服', 'https://storage.pjsk.moe/sekai-jp-assets/' + p],
    ['sekai.best 台服', 'https://storage.sekai.best/sekai-tc-assets/' + p], ['鏡像 台服', 'https://storage.pjsk.moe/sekai-tw-assets/' + p]];
  const box = document.createElement('div'); box.id = 'atest';
  box.style.cssText = 'position:fixed;inset:12px;z-index:2147483000;overflow:auto;background:#fff;color:#111;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,.4);padding:16px;font:14px/1.6 system-ui,-apple-system,sans-serif';
  const de = document.documentElement;
  box.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><b style="font-size:18px;flex:1">播放診斷</b><button type="button" data-x style="padding:6px 14px;border-radius:var(--r-pill);border:1px solid #ccc;background:#f4f4f4">關閉</button></div>
    <div style="font-size:12px;color:#555;margin:6px 0 10px">依序按下面每顆按鈕，各等 5 秒，再把整頁截圖傳給我。測試曲：アイ（${abn}）</div>
    <div style="font-size:12px;background:#f6f6f6;border-radius:8px;padding:8px;word-break:break-all">${esc(navigator.userAgent)}<br>os-ios：${de.classList.contains('os-ios')}　standalone：${!!(navigator.standalone || matchMedia('(display-mode: standalone)').matches)}　referrer meta：${esc((document.querySelector('meta[name=referrer]') || {}).content || '無')}</div>
    <div data-btns style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">${SRC.map((s, i) => `<button type="button" data-i="${i}" style="padding:9px 14px;border-radius:10px;border:0;background:#0eb3c5;color:#fff;font-weight:700">${esc(s[0])}</button>`).join('')}
      <button type="button" data-seek style="padding:9px 14px;border-radius:10px;border:0;background:#7a5cd0;color:#fff;font-weight:700">鏡像＋跳到 10 秒</button>
      <button type="button" data-eng style="padding:9px 14px;border-radius:10px;border:0;background:#111;color:#fff;font-weight:700">用站內播放器播</button>
      <button type="button" data-stop style="padding:9px 14px;border-radius:10px;border:1px solid #ccc;background:#fff">全部停止</button></div>
    <div data-log style="font:12px/1.55 ui-monospace,Menlo,monospace;white-space:pre-wrap"></div>`;
  document.body.appendChild(box);
  const logEl = box.querySelector('[data-log]'), t0 = Date.now();
  const log = (tag, msg, bad) => { const d = document.createElement('div'); d.style.color = bad ? '#c00' : '#222'; d.textContent = `+${((Date.now() - t0) / 1000).toFixed(1)}s [${tag}] ${msg}`; logEl.prepend(d); };
  const els = [];
  const watch = (a, tag) => {
    let lastT = -1;
    ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'pause', 'waiting', 'stalled', 'ended'].forEach(ev => a.addEventListener(ev, () => log(tag, ev + (ev === 'loadedmetadata' ? ' 長度 ' + (a.duration || 0).toFixed(1) + 's' : ''))));
    a.addEventListener('timeupdate', () => { const t = Math.floor(a.currentTime || 0); if (t !== lastT && t % 2 === 0) { lastT = t; log(tag, '播放中 ' + t + 's　音量 ' + a.volume + (a.muted ? '（靜音）' : '')); } });
    a.addEventListener('error', () => log(tag, '錯誤 ' + (a.error ? (ERR[a.error.code] || a.error.code) + ' ' + (a.error.message || '') : '?') + '　' + (a.currentSrc || a.src).replace(/^https:\/\/([^/]+).*$/, '$1'), true));
  };
  const stopAll = () => { els.forEach(a => { try { a.pause(); } catch (e) {} }); try { app._audio && app._audio.pause(); } catch (e) {} };
  box.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-x')) { stopAll(); box.remove(); return; }
    if (b.hasAttribute('data-stop')) { stopAll(); log('全部', '已停止'); return; }
    if (b.hasAttribute('data-eng')) {
      stopAll();
      let s = ((app.state && app.state.songs) || []).find(x => x.abnV === abn || x.abn === abn || x.abnS === abn) || ((app.state && app.state.songs) || []).find(x => app.songAbn(x));
      if (!s) s = { id: 616, title: 'アイ', abn, abnV: abn };   // 曲庫還沒載好：直接給測試曲
      try { app._queueFrom([s], s); } catch (er) { log('播放器', '丟出例外 ' + er.message, true); return; }
      const a = app._audio; if (!a) { log('播放器', '沒有建立 audio', true); return; }
      log('播放器', '來源 ' + (a.src || '').replace(/^https:\/\/([^/]+).*$/, '$1') + '　共用 audio：' + (a === app._oneEl));
      if (!a.__atw) { a.__atw = 1; watch(a, '播放器'); }
      setTimeout(() => log('播放器', '5 秒後：' + (a.paused ? '停住' : '在播') + '　時間 ' + (a.currentTime || 0).toFixed(1) + 's　state.playAbn=' + (app.state.playAbn || '空')), 5000);
      return;
    }
    if (b.hasAttribute('data-seek')) {   // 站內播放器以前的做法：一載好就跳到第 10 秒（試聽起點）
      stopAll();
      const a = new Audio(); els.push(a); watch(a, '跳 10 秒');
      a.preload = 'auto'; a.src = SRC[1][1];
      a.addEventListener('loadedmetadata', () => { try { a.currentTime = 10; log('跳 10 秒', '已設定 currentTime=10'); } catch (er) { log('跳 10 秒', '設定失敗 ' + er.message, true); } }, { once: true });
      a.play().then(() => log('跳 10 秒', 'play() 成功')).catch(er => log('跳 10 秒', 'play() 被拒：' + (er && er.name), true));
      setTimeout(() => log('跳 10 秒', '5 秒後：' + (a.paused ? '停住' : '在播') + '　時間 ' + (a.currentTime || 0).toFixed(1) + 's　ended=' + a.ended), 5000);
      return;
    }
    const i = +b.dataset.i; if (isNaN(i)) return;
    stopAll();
    const a = new Audio(); els.push(a); watch(a, SRC[i][0]);
    a.preload = 'auto'; a.src = SRC[i][1];
    const pr = a.play();
    log(SRC[i][0], '按下播放');
    if (pr && pr.then) pr.then(() => log(SRC[i][0], 'play() 成功')).catch(er => log(SRC[i][0], 'play() 被拒：' + (er && er.name) + ' ' + ((er && er.message) || ''), true));
  });
}
