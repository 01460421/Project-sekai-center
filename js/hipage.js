/* 聊天頁在本站小窗裡（/prosekai?dock=1）時，跟母頁（js/hidock.js）講話的那一端。全頁不載這支。
   信封 { hi: 2, type, … }；只收同源、來源是母頁的；認不得的 type 或型別不對的欄位直接略過。另一端是 js/hidock.js 的 onMsg。
   page_read、page_act 在這裡只是轉手：母頁執行、畫確認卡，這裡等結果。 */
const RUN_MS = 140000, s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
export function connect(on) {   // on：{ env(e), open(view, focus), hide(), ask(text)：只當草稿, send(text, ok, vo)：使用者在首頁按了送出（vo：語音助手送的），同一個 id 只給一次，處理完叫 ok(1 或 0), kb(布林), music() }
  const wait = {}, took = {}, O = location.origin; let env = null;
  const post = (type, d) => { parent.postMessage(Object.assign({ hi: 2, type }, d), O); };
  addEventListener('message', e => {
    const d = e.data; if (e.origin !== O || e.source !== parent || !d || typeof d !== 'object' || d.hi !== 2) return;
    if (d.type === 'env') {
      const was = env;
      env = { page: s(d.page, 40), name: s(d.name, 40), srv: d.srv === 'jp' ? 'jp' : 'tw', theme: /^(light|dark)$/.test(d.theme) ? d.theme : 'auto', lang: /^(zh-CN|en|ja)$/.test(d.lang) ? d.lang : 'zh-TW', me: d.me ? 1 : 0, unread: Math.max(0, Math.min(999, Math.floor(+d.unread) || 0)), inl: d.inl ? 1 : 0, wc: d.wc ? 1 : 0, zoom: d.wc !== undefined ? 1 : 0 };   // zoom：母頁夠新，會開全螢幕看圖
      on.env(env, was);
    } else if (d.type === 'open') on.open(d.view === 'fb' ? 'fb' : 'chat', !!d.focus);
    else if (d.type === 'hide') on.hide();
    else if (d.type === 'ask') { const t = s(d.text, 2000); if (/\S/.test(t)) on.ask(t); }
    else if (d.type === 'send') { const t = s(d.text, 2000), id = typeof d.id === 'number' ? String(d.id) : s(d.id, 60); if (id && /\S/.test(t) && !took[id]) { took[id] = 1; on.send(t, ok => post('sent', { id: d.id, ok }), d.vo ? String(d.id) : ''); } }
    else if (d.type === 'stop') on.stop();   // 語音助手：停止回答、音樂先停一下
    else if (d.type === 'hold') on.hold(d.on === true);
    else if (d.type === 'kb') on.kb(!!d.on);
    else if (d.type === 'music') { if (d.on === true) on.music(); }
    else if (d.type === 'result' && typeof d.id === 'string' && typeof d.output === 'string' && Object.prototype.hasOwnProperty.call(wait, d.id)) wait[d.id]({ output: d.output, is_error: d.is_error === true });
  });
  return {
    post, get env() { return env; },
    run(c) {
      return new Promise(ok => {
        const end = r => { clearTimeout(t); delete wait[c.id]; ok(r); }, t = setTimeout(() => { post('cancel', { id: c.id }); end({ output: JSON.stringify({ error: '等太久沒有結果，不確定有沒有做完。不要說做好了，請使用者看畫面確認', code: 'time' }), is_error: true }); }, RUN_MS);
        wait[c.id] = end; post('run', { id: c.id, name: c.name, input: c.input || {} });
      });
    },
    cancel() { Object.keys(wait).forEach(id => post('cancel', { id })); }   // 母頁會回 result（cancelled），由 run 收尾
  };
}
