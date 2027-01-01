/* 給站長：寫、看回覆、未讀。小窗（/prosekai?dock=1）與 /prosekai 全頁共用這一份，打開（或全頁要看有沒有新回覆）時才載。
   走提問所現有的 /api/qa kind=support（worker/src/api.js）：只有本人與站長看得到。完全不經過 AI，不送 /hi，不計額度。
   - 有沒有登入看清單的回應（沒登入時沒有 is_admin），不看聊天那邊的狀態：這裡不受 AI 權限影響。
   - 草稿存 sessionStorage hi-fb：登入導走、換頁回來都在，送出成功才清。讀過幾則存 localStorage sekai-hp-seen，跟本站小幫手同一份。
   - AI 只能打開這裡並放草稿（draft），送出一定是使用者自己按。 */
const CATS = [['idea', '功能建議'], ['bug', '問題回報'], ['data', '資料有誤'], ['other', '其他']], SEEN = 'sekai-hp-seen', DRAFT = 'hi-fb', AGAIN = 'hi-fb-open';
const CSS = `.fb{position:absolute;top:0;left:0;right:0;bottom:0;z-index:20;display:flex;flex-direction:column;background:var(--bg)}
.fb-h{display:flex;align-items:center;gap:4px;height:calc(56px + env(safe-area-inset-top));padding:env(safe-area-inset-top) 6px 0;flex:none}.fb-h h2{flex:1;min-width:0;font-size:16px;line-height:24px;color:var(--text-strong);outline:0}
.fb-b{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:4px 16px calc(24px + env(safe-area-inset-bottom))}.fb-b>*{max-width:720px;margin-left:auto;margin-right:auto}
.fb-n{font-size:14px;line-height:22px;color:var(--text-muted)}.fb-c{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.fb-c button{min-height:40px;padding:0 14px;border:1px solid var(--line);border-radius:12px;font-size:14px;color:var(--text)}.fb-c button[aria-pressed=true]{border-color:var(--ac);color:var(--ac);font-weight:600}
.fb textarea{display:block;width:100%;min-height:120px;margin-top:12px;padding:12px 14px;border:1px solid var(--line-strong);border-radius:12px;background:var(--bg);color:var(--text-strong);font-size:16px;line-height:26px;resize:vertical;outline:0}.fb textarea:focus{border-color:var(--ac);outline:2px solid var(--ac);outline-offset:-1px}
.fb-s{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-top:12px}.fb-s span{font-size:12px;line-height:16px;color:var(--text-subtle)}.fb-e{margin-top:10px;font-size:14px;line-height:22px;color:var(--danger-text)}.fb-e:empty{display:none}
.fb h3{margin-top:32px;font-size:12px;line-height:16px;font-weight:600;color:var(--text-subtle)}
.fb-t{display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:8px 0;border-bottom:1px solid var(--line);text-align:left}.fb-t span{flex:1;min-width:0}.fb-t b,.fb-t small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.fb-t b{font-size:14px;line-height:20px;font-weight:600;color:var(--text-strong)}.fb-t small{font-size:12px;line-height:16px;color:var(--text-subtle)}
.fb-p{padding:12px 0;border-bottom:1px solid var(--line)}.fb-p small{font-size:12px;line-height:16px;color:var(--text-subtle)}.fb-p small b{color:var(--text-strong)}.fb-p p{margin-top:4px;color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word}
@media (hover:hover){.fb-c button:hover,.fb-t:hover b{color:var(--ac)}}`;
const get = (a, k) => { try { return window[a].getItem(k) || ''; } catch (e) { return ''; } }, put = (a, k, v) => { try { if (v) window[a].setItem(k, v); else window[a].removeItem(k); } catch (e) {} };
const json = (s, d) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } };
const when = s => { const d = new Date(s * 1000), n = x => String(x).padStart(2, '0'); return d.getMonth() + 1 + '/' + d.getDate() + ' ' + n(d.getHours()) + ':' + n(d.getMinutes()); };

/* o：{ mount, h, T, api, icon(路徑), dock, where()=>頁名, jp()=>布林, login(provider), password(), onUnread(n, 剛讀過), onClose(), quit() 關掉整個小窗, touch } */
export function create(o) {
  const h = o.h, T = o.T;
  let D = Object.assign({ cat: '', text: '', id: '', re: {} }, json(get('sessionStorage', DRAFT), {})), box = null, ui = {}, list = null, logged = null, admin = false, th = null, busy = false, over = [], tm = 0, seq = 0;
  if (!D.re || typeof D.re !== 'object') D.re = {};
  D.text = String(D.text || '');
  const save = () => put('sessionStorage', DRAFT, D.text || D.cat || D.id || Object.keys(D.re).length ? JSON.stringify(D) : '');
  const seen = () => json(get('localStorage', SEEN), {}), unread = t => (t.reply_count || 0) > (seen()[t.id] || 0);
  const tell = read => o.onUnread((list || []).filter(unread).length, !!read);
  const btn = (cls, text, fn, at) => h('button', Object.assign({ type: 'button', 'class': cls, on: { click: fn } }, at), text);
  const wipe = e => { while (e.firstChild) e.removeChild(e.firstChild); return e; };

  async function load() {
    const d = await o.api('/api/qa?kind=support');
    list = Array.isArray(d && d.threads) ? d.threads : []; logged = !!d && 'is_admin' in d; admin = !!(d && d.is_admin); tell();
    if (box && !D.id) drawList(); if (box) foot();
  }
  const quiet = () => load().catch(() => { if (box && !D.id && !list) drawList(true); });
  async function read(id, first) {
    const my = first ? ++seq : seq;
    try {
      const d = await o.api('/api/qa/' + encodeURIComponent(id)); if (my !== seq || D.id !== id || !box) return;
      th = d; const s = seen(), n = d.thread.reply_count || (d.posts || []).length; if (s[id] !== n) { s[id] = n; put('localStorage', SEEN, JSON.stringify(s)); tell(true); }
      drawPosts();
    } catch (e) { if (my !== seq || D.id !== id || !box) return; if (e.status === 404 || e.status === 401) { D.id = ''; save(); draw(); } else if (first) { th = null; drawPosts(e.message); } }
  }

  /* ---------- 畫面 ---------- */
  function foot(msg) {   // 送出鈕或登入鈕；字留在框裡
    if (msg !== undefined) ui.err.textContent = msg ? T(msg) : '';
    const can = !(D.id && th && th.can_post === false), key = [can, logged === false, busy].join(); if (ui.key === key && ui.foot.firstChild) return;   // 每 15 秒會重看一次：沒變就不重畫，焦點才不會跑掉
    const F = wipe(ui.foot); ui.key = key; ui.ta.hidden = !can; if (!can) return;
    if (logged === false) {
      F.appendChild(btn('btn pri', '用 Discord 登入', () => out('discord'))); F.appendChild(btn('btn', '用 Google 登入', () => out('google'))); F.appendChild(btn('btn', '用帳號密碼', () => { put('sessionStorage', AGAIN, '1'); o.password(); }));
      F.appendChild(h('span', null, '登入後才能送出，寫好的內容會留著')); return;
    }
    const b = btn('btn pri', busy ? '送出中' : '送出', send); b.disabled = busy || !/\S/.test(ui.ta.value); ui.go = b; F.appendChild(b); F.appendChild(h('span', null, '不使用 AI 額度'));
  }
  function out(p) { put('sessionStorage', AGAIN, '1'); o.login(p); }
  function area(ph, val, set) {
    const t = h('textarea', { maxlength: 3800, rows: 5, placeholder: T(ph), 'aria-label': T(ph) }); t.value = val;
    t.addEventListener('input', () => { set(t.value); save(); if (ui.go) ui.go.disabled = busy || !/\S/.test(t.value); });
    t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) { e.preventDefault(); if (logged !== false) send(); } });
    return t;
  }
  function draw() {
    const B = wipe(ui.body); ui.err = h('p', { 'class': 'fb-e', role: 'alert' }); ui.foot = h('div', { 'class': 'fb-s' }); ui.key = ''; ui.go = null; ui.back.setAttribute('aria-label', T(D.id ? '返回列表' : '返回對話')); ui.box = h('div');
    if (D.id) {
      const id = D.id; ui.ta = area('回覆站長', D.re[id] || '', v => { if (v) D.re[id] = v; else delete D.re[id]; });
      B.appendChild(ui.box); [ui.ta, ui.err, ui.foot].forEach(x => B.appendChild(x)); th = null; drawPosts(); read(id, true);
    } else {
      seq++; ui.ta = area('想跟站長說什麼', D.text, v => { D.text = v; });
      ui.cats = CATS.map(c => btn('', c[1], () => { D.cat = c[0]; save(); cats(); }));
      const C = h('div', { 'class': 'fb-c', role: 'group', 'aria-label': T('分類') }); ui.cats.forEach(x => C.appendChild(x));
      B.appendChild(h('p', { 'class': 'fb-n' }, '功能建議、問題回報、資料有誤都可以寫。只有你和站長看得到，不經過 AI。')); [C, ui.ta, ui.err, ui.foot, ui.box].forEach(x => B.appendChild(x)); cats(); drawList();
    }
    foot(); B.scrollTop = 0;
  }
  function cats() { ui.cats.forEach((b, i) => b.setAttribute('aria-pressed', String(CATS[i][0] === D.cat))); }
  function drawList(failed) {
    const B = wipe(ui.box);
    if (failed) { B.appendChild(h('p', { 'class': 'fb-e' }, '讀取失敗，請稍後再試')); B.appendChild(btn('btn sm', '重試', quiet)); return; }
    if (!list || !list.length) return;
    B.appendChild(h('h3', null, '先前的訊息'));
    list.forEach(t => B.appendChild(h('button', { type: 'button', 'class': 'fb-t', on: { click: () => { D.id = t.id; save(); draw(); ui.title.focus(); } } },
      h('span', null, h('b', { translate: 'no' }, t.title), h('small', null, (admin && t.author ? t.author + ' · ' : '') + when(t.last_reply_at || t.updated_at || t.created_at) + ' · ' + T(t.solved ? '已解決' : t.reply_count ? '有回覆' : '等待回覆'))), unread(t) && h('i', { 'class': 'dot', role: 'img', 'aria-label': T('有新回覆') }))));
  }
  function drawPosts(err) {
    const B = wipe(ui.box), t = th && th.thread;
    if (err) { B.appendChild(h('p', { 'class': 'fb-e' }, err)); B.appendChild(btn('btn sm', '重試', () => read(D.id, true))); return; }
    if (!t) { B.appendChild(h('p', { 'class': 'fb-n' }, '載入中')); return; }
    const one = p => h('div', { 'class': 'fb-p' }, h('small', { translate: 'no' }, h('b', null, p.mine ? T('你') : p.author_admin ? T('站長') : p.author || ''), ' ' + when(p.created_at)), h('p', { translate: 'no' }, p.body));
    [t].concat((th.posts || []).filter(p => !p.deleted)).forEach(p => B.appendChild(one(p)));
    if (!t.reply_count && !admin) B.appendChild(h('p', { 'class': 'fb-n', style: 'margin-top:12px' }, '已送達。有回覆時入口會出現紅點。'));
    foot();
  }

  async function send() {
    const text = ui.ta.value.trim(), id = D.id; if (busy) return;
    if (text.length < 2) return foot('至少寫 2 個字');
    if (!id && !D.cat) return foot('請先選分類');
    busy = true; foot('');
    try {
      let to = id;
      if (id) { await o.api('/api/qa/' + encodeURIComponent(id) + '/reply', 'POST', { body: text }); delete D.re[id]; }
      else {   // 標題與結尾的來源照本站小幫手原本的寫法，站長端看起來一樣
        const cat = CATS.filter(c => c[0] === D.cat)[0][1];
        const d = await o.api('/api/qa', 'POST', { kind: 'support', title: '【' + cat + '】' + text.replace(/\s+/g, ' ').slice(0, 40), body: text + '\n\n——\n來自：' + o.where() + (o.jp() ? '（日服模式）' : '') + ' · ' + (o.touch ? '手機' : '電腦') + ' · ' + (navigator.language || '') });
        to = (d && d.id) || ''; D.text = D.cat = '';
      }
      busy = false; if (D.id === id) D.id = to; save(); if (box) { draw(); if (o.say) o.say('已送出'); } quiet();
    } catch (e) {
      busy = false; if (e.status === 401) logged = false; if (!box || D.id !== id) return;
      foot(e.status === 401 ? '' : e.code === 'cooldown' ? '兩則至少間隔 60 秒，請稍後再送' : e.message);
    }
  }

  function build() {
    if (!document.getElementById('fb-css')) document.head.appendChild(h('style', { id: 'fb-css' }, CSS));
    ui = { title: h('h2', { tabindex: '-1' }, '給站長'), body: h('div', { 'class': 'fb-b' }) };
    ui.back = h('button', { type: 'button', 'class': 'ib', on: { click: () => { if (D.id) { D.id = ''; save(); draw(); quiet(); ui.title.focus(); } else close(); } } }, o.icon('M15 6l-6 6 6 6'));
    box = h('section', { 'class': 'fb', role: 'dialog', 'aria-label': T('給站長') }, h('div', { 'class': 'fb-h' }, ui.back, ui.title, o.dock && h('button', { type: 'button', 'class': 'ib', 'aria-label': T('關閉'), on: { click: o.quit } }, o.icon('M6 6l12 12M18 6L6 18'))), ui.body);
    over = [].filter.call(o.mount.children, e => !e.hasAttribute('inert')); over.forEach(e => e.setAttribute('inert', '')); o.mount.appendChild(box);
  }
  function open(focus) {
    if (!box) { if (!D.re[D.id]) D.id = ''; build(); draw();   // 回覆寫到一半的那一串才直接打開，不然從列表開始
      quiet(); clearInterval(tm); tm = setInterval(() => { if (!document.hidden && box && logged) { if (D.id) read(D.id); else quiet(); } }, 15000); }
    if (focus) (o.touch || D.id ? ui.title : ui.ta).focus();
  }
  function close(keep) {   // keep：不搶焦點（換到對話去了）
    if (!box) return; clearInterval(tm); box.parentNode.removeChild(box); box = null; seq++; over.forEach(e => e.removeAttribute('inert')); over = []; if (!keep) o.onClose();
  }
  return {
    open, close, get isOpen() { return !!box; },
    back() { if (D.id) ui.back.click(); else close(); },   // Esc：先回列表，再關
    refresh: quiet,                                        // 登入狀態變了、全頁定時看有沒有新回覆
    /* AI 帶來的草稿。使用者已經在寫就不動他的字 */
    async draft(input, shown) {
      const text = String((input && input.text) || '').trim().slice(0, 2000), kept = /\S/.test(D.text) && D.text.trim() !== text; if (!text) return { error: 'text 是空的', code: 'bad_value' };
      if (!kept) { D.text = text; D.cat = CATS.some(c => c[0] === input.category) ? input.category : 'other'; }
      D.id = ''; save(); if (box) draw(); open(shown);
      if (logged === null) await Promise.race([load().catch(() => {}), new Promise(ok => setTimeout(ok, 4000))]);
      const more = (logged === false ? '。使用者還沒登入，要先登入才能送出' : '') + (o.dock && !shown ? '。小窗現在關著，打開時會看到' : '');
      return kept ? { opened: true, kept: true, note: '使用者已經在寫，草稿沒有放進去' + more } : { opened: true, note: '表單已打開並放入草稿，由使用者自己按送出' + more };
    }
  };
}
