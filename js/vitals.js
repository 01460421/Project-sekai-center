/* ---------- Web Vitals：真實使用者的 LCP／CLS／INP（js/gx.js 開站後載） ----------
   用瀏覽器內建的 PerformanceObserver 量，不載 web-vitals 套件；結果跟頁面次數一起匿名送到 Worker 的 /t（k='wv'），
   所以尊重同一個開關：設定頁關掉統計、瀏覽器開了「不要追蹤」／GPC、自動化瀏覽器、本機開發一律不送（主程式的 _teleOn）。
   · LCP（最大內容繪製）：開站那一頁最大的圖或字塊畫出來的時間。SPA 換頁不會再有 LCP，所以一次開站一筆，算在開站那一頁
   · CLS（版面位移）：跟 Chrome 一樣用「工作階段視窗」（相鄰位移間隔 < 1 秒、整段 ≤ 5 秒），取最大的一段；使用者剛操作後 0.5 秒內的不算
   · INP（互動到下一次繪製）：每次點擊／按鍵（interactionId 相同的算一次）的最長耗時；互動超過 50 次時取第 98 百分位（跟 Chrome 一樣忽略少數極端值）
   · 什麼時候送：分頁第一次轉到背景（切分頁、關分頁、鎖螢幕）時送一次，之後不再送。
     LCP 在第一次互動後就定了；分頁一開就在背景（沒看過畫面）的不量 LCP
   · Safari 不支援 LCP／layout-shift／event timing：量不到就不送，不猜
   後台儀表板「流量與錯誤」看中位數與 p75；說明頁（教學大全的「網站速度」）公開近 28 天的數字（Worker 的 GET /t/vitals）。 */
let sent = false;
export function mount(app) {
  if (!app || typeof PerformanceObserver !== 'function' || window.__vitals) return;
  window.__vitals = 1;
  const types = PerformanceObserver.supportedEntryTypes || [];
  const page0 = (app.state && app.state.page) || '';
  const out = {};
  const obs = (type, cb, opt) => { if (!types.includes(type)) return; try { new PerformanceObserver(l => cb(l.getEntries())).observe(Object.assign({ type, buffered: true }, opt || {})); } catch (e) {} };
  // LCP：分頁開的時候就在背景的不算（畫面沒人看，數字沒有意義）
  const hidden0 = document.visibilityState === 'hidden';
  obs('largest-contentful-paint', es => { if (!hidden0 && es.length) out.LCP = es[es.length - 1].renderTime || es[es.length - 1].startTime; });
  // CLS：工作階段視窗
  let cls = 0, sv = 0, s0 = 0, sl = 0;
  obs('layout-shift', es => {
    for (const e of es) {
      if (e.hadRecentInput) continue;
      if (sv && e.startTime - sl < 1000 && e.startTime - s0 < 5000) { sv += e.value; sl = e.startTime; }
      else { sv = e.value; s0 = sl = e.startTime; }
      if (sv > cls) cls = sv;
    }
    out.CLS = cls;
  });
  // INP：每次互動取最長的那一筆
  const inter = new Map();
  const onEv = es => { for (const e of es) if (e.interactionId) inter.set(e.interactionId, Math.max(inter.get(e.interactionId) || 0, e.duration)); };
  obs('event', onEv, { durationThreshold: 40 });
  obs('first-input', onEv);
  const inp = () => {
    if (!inter.size) return null;
    const xs = [...inter.values()].sort((a, b) => b - a);
    return xs[Math.min(xs.length - 1, Math.floor(xs.length / 50))];
  };
  const send = () => {
    if (sent) return;
    sent = true;
    const x = inp(); if (x != null) out.INP = x;
    const dev = app.state && app.state.mobile ? 'm' : 'd';
    let n = 0;
    for (const k of ['LCP', 'CLS', 'INP']) {
      if (out[k] == null || !Number.isFinite(out[k])) continue;
      try { app.teleTrack('wv', { n: k, x: k === 'CLS' ? Math.round(out[k] * 10000) / 10000 : Math.round(out[k]), p: page0 || (app.state && app.state.page) || '', d: dev }); n++; } catch (e) {}
    }
    if (n) try { app._teleFlush(); } catch (e) {}   // 分頁要進背景了：直接送出（sendBeacon），不等 4 秒的批次
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });
  addEventListener('pagehide', send);
}
/* 測試用：tests/smoke.mjs 讀目前量到的值 */
export const _sent = () => sent;
