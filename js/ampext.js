/* ---------- 播放器新功能的登記處（js/amp.js 掛上播放器時載入） ----------
   畫面上的位置、選單項目、給打字／語音／AI 用的指令都在這裡登記；功能本體放各自的檔，用到才載。
   三種登記，都回一個取消函式：
   slot(位置, { id, order, when(ctx), paint(el, ctx) })  在播放器裡加一塊；el 是空的 div，自己用 DOM 填（外來文字用 textContent）
     位置：now（進度條下方）、lib-top（曲庫最上面）、lib-radio（電台頁下面）、lib-hist（紀錄頁）、lib-pls（清單格子下面）、lib-mid（再下面：智慧清單）、
           lib-end（曲庫最後）、pl（某個清單的按鈕列下面，ctx.pl）、queue-top（佇列標題下面）、queue-end（佇列最後）、fx（音效面板最下面）、menu、menu2（⋯ 選單，用 item）
   item({ id, at, order, icon, label(), long(), pressed(), when(), act(anchor, H) })  「⋯」選單的一項
   command(名稱, (參數, 工具) => 結果)  __player.cmd 找不到內建指令時來這裡找；結果用 工具.say／工具.fail 組
   status(o => { o.xx = … })  把自己的狀態加進 __player.cmd('now') 的 now
   H（paint、act、指令的 工具.H）是播放器給的工具：A、mix（js/ampmix.js）、tr、toast、esc、fmt、songs、loadPls… 見 js/amp.js 的 extMod */
let H = null;
const S = [], CMD = {}, ST = [];
const byOrder = (a, b) => (a.order || 50) - (b.order || 50);
export function slot(at, o) { const x = Object.assign({ at }, o); S.push(x); S.sort(byOrder); repaint(at); return () => { const i = S.indexOf(x); if (i >= 0) S.splice(i, 1); repaint(at); }; }
/* at：'menu'＝最上面那排常用的（位置只有兩格，不要再加）；'menu2'＝這首歌的事 */
export function item(o) {
  return slot(o.at || 'menu', Object.assign({}, o, { paint(el, ctx) {
    const b = document.createElement('button'), p = o.pressed ? !!o.pressed(H) : null; b.type = 'button'; b.dataset.xi = o.id; b.innerHTML = o.icon || H.IC.note || '';   // icon 只能是寫在程式裡的 SVG
    const t = document.createElement('span'); t.textContent = o.label(H); if (o.long) { b.title = o.long(H); b.setAttribute('aria-label', b.title); } b.appendChild(t); if (p !== null) b.setAttribute('aria-pressed', String(p));
    b.addEventListener('click', () => { o.act(ctx.anchor, H); }); el.appendChild(b);
  } }));
}
export function command(name, fn) { CMD[name] = fn; return () => { if (CMD[name] === fn) delete CMD[name]; }; }
export function status(fn) { ST.push(fn); return () => { const i = ST.indexOf(fn); if (i >= 0) ST.splice(i, 1); }; }
/* 功能檔用到才載：const ver = lazy(() => import(new URL('/js/ampver.js?v=0820d8dd50', location.origin).href)); ver().then(m => m.open(…))。
   檔案有 init(H) 的話載好先叫一次；載不到會出提示，下次再試 */
export function lazy(f) { let p = null; return () => p || (p = f().then(m => { if (m.init) m.init(H); return m; }).catch(e => { p = null; H.toast(H.tr('這個功能載不到，請再試一次')); throw e; })); }

/* 畫面：js/amp.js 每次畫完面板、選單就叫 */
export function fill(root, ctx) {
  const l = root.querySelectorAll('[data-x]');
  for (let i = 0; i < l.length; i++) {
    const box = l[i]; if (ctx && Object.keys(ctx).length || !box._ctx) box._ctx = ctx || {}; box.textContent = '';
    for (const o of S) {
      if (o.at !== box.dataset.x) continue;
      const el = document.createElement('div'); el.className = 'amp-x1'; el.dataset.id = o.id || '';
      try { if (o.when && !o.when(box._ctx, H)) continue; box.appendChild(el); o.paint(el, box._ctx, H); } catch (e) { el.remove(); }
    }
  }
}
/* 重畫某個位置（狀態變了自己叫）；播放器沒開就什麼都不做 */
export function repaint(at) {
  const f = H && H.full(); if (!f) return;
  const l = f.querySelectorAll('[data-x="' + at + '"]'); for (let i = 0; i < l.length; i++) { const w = { querySelectorAll: () => [l[i]] }; fill(w); }
}
/* 從按鈕旁邊跳出的選單（樣子跟睡眠定時器一樣）：items＝[{ v, label, on, note }]，選了叫 pick(v) */
let popEl = null;
const out = e => { if (popEl && !popEl.contains(e.target)) close(); };
const giveBack = a => { try { a.focus({ preventScroll: true }); } catch (e) {} };
/* 選單開著時鍵盤只給選單用；掛在 window 才會比播放器的快捷鍵先收到 */
const key = e => {
  if (!popEl || e.isComposing) return; const k = e.key, a = popEl._a, l = [].slice.call(popEl.querySelectorAll('button')), i = l.indexOf(document.activeElement);
  if (k === 'Tab') { close(); giveBack(a); return; }   // 收起來，再從「⋯」往下一個走
  const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? l.length - 1 : i - 1, Home: 0, End: l.length - 1 }[k];
  if (k !== 'Escape' && to === undefined && !/^(ArrowLeft|ArrowRight| )$/.test(k)) return;
  e.stopPropagation(); if (k !== ' ' || i < 0) e.preventDefault();
  if (k === 'Escape') { close(); giveBack(a); } else if (to !== undefined && l.length) l[(to + l.length) % l.length].focus();
};
export function close() { if (!popEl) return false; popEl.remove(); popEl = null; document.removeEventListener('pointerdown', out, true); window.removeEventListener('keydown', key, true); return true; }
export function pop(anchor, o) {
  close(); const r = anchor.getBoundingClientRect(), m = popEl = document.createElement('div'); m._a = anchor;
  m.className = 'amp-slpm amp-xpop'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', o.title);
  const t = (c, s) => { const d = document.createElement('div'); d.className = c; d.textContent = s; m.appendChild(d); }; t('lbl', o.title);
  (o.items || []).forEach(x => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.v = x.v; if (x.on === undefined) b.setAttribute('role', 'menuitem'); else { b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(!!x.on)); } b.textContent = x.label;
    if (x.note) { const s = document.createElement('small'); s.textContent = x.note; b.appendChild(s); }
    b.addEventListener('click', e => { e.stopPropagation(); close(); giveBack(anchor); o.pick(x.v); }); m.appendChild(b);
  });
  if (o.note) t('lbl', o.note);
  (anchor.closest('.amp-full') || document.body).appendChild(m);
  const w = m.offsetWidth, h = m.offsetHeight; m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px'; m.style.top = (r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
  window.addEventListener('keydown', key, true);   // 馬上接手：晚一拍的話，忙的時候按鍵會跑去快轉
  setTimeout(() => { if (popEl === m) document.addEventListener('pointerdown', out, true); }, 0);
  const f = m.querySelector('[aria-checked="true"]') || m.querySelector('button'); if (f) f.focus(); return m;
}

/* js/playerapi.js 用：沒有這個指令回 undefined */
export function run(name, args, T) { const f = Object.prototype.hasOwnProperty.call(CMD, name) ? CMD[name] : null; return f ? f(args, Object.assign({ H, mix: H.mix }, T)) : undefined; }

export function init(h) {
  if (H) return; H = h;
  H.A._extNow = o => { ST.forEach(f => { try { f(o, H); } catch (e) {} }); };
  if (!document.getElementById('amp-ext-css')) { const s = document.createElement('style'); s.id = 'amp-ext-css'; s.textContent = '.amp-xs:empty{display:none}.amp-xpop{max-width:min(320px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow-y:auto}.amp-xpop button{min-height:44px}.amp-xpop small{display:block;font-size:12px;font-weight:400;opacity:.7}'; document.head.appendChild(s); }
  core(); groupVersion(); groupRadio(); groupLibrary(); groupIO();
}

/* ===== 地基：接歌方式（js/ampmix.js） ===== */
function core() {
  const mix = H.mix, tr = H.tr, IC = H.SV('<path d="M3 7h4c5 0 5 10 10 10h4M3 17h4c2 0 3.200-1.600 4.200-3.500M13.500 9.500C14.400 8 15.400 7 17 7h4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>');
  const NOTE = { cut: '一首唱完馬上接下一首', fade: '前後兩首重疊 3 秒', beat: '速度相近的歌照拍子接，其他用淡入淡出' }, ios = () => !!(H.A._one && H.A._one());
  const name = () => tr(mix.MODES[mix.getMode()]);
  item({ id: 'mix', order: 10, icon: IC, label: () => tr('接歌方式：{0}').replace('{0}', name()), act: a => pop(a, {
    title: tr('接歌方式'), note: ios() ? tr('iPhone 會直接緊接下一首') : '',
    items: Object.keys(mix.MODES).filter(k => !ios() || k === 'cut').map(k => ({ v: k, label: tr(mix.MODES[k]), note: ios() ? '' : tr(NOTE[k]), on: mix.getMode() === k })),
    pick: v => { mix.setMode(v); H.toast(tr('接歌方式：{0}').replace('{0}', name())); }
  }) });
  command('mix', (v, T) => {
    if (v && typeof v === 'object') v = v.mode || v.value; if (!v) return T.say(T.tr('接歌方式：{0}', name()));
    if (!Object.prototype.hasOwnProperty.call(mix.MODES, v)) return T.fail(T.tr('接歌方式只有緊接、淡入淡出、對拍'), 'bad');
    if (ios() && v !== 'cut') return T.fail(T.tr('iPhone 會直接緊接下一首'), 'ios');
    mix.setMode(v); return T.say(T.tr('接歌方式：{0}', name()));
  });
  status(o => { o.mix = mix.getMode(); if (mix.getSpeed() !== 1) o.speed = mix.getSpeed(); });
}

/* ===== 版本對切、段落循環與速度、音量拉平：只有這一組改這一段 ===== */
function groupVersion() {
  let V = null, L = null; const A = H.A, js = f => import(new URL(f, location.origin).href), verJs = () => js('/js/ampver.js?v=0820d8dd50').then(m => (V = m));
  H.pop = pop; H.repaint = repaint;
  const ver = lazy(verJs), loop = lazy(() => js('/js/amploop.js?v=399270634a').then(m => (L = m)));
  /* 換演唱版本（引擎的 _reVer 叫）：載好了就同步做，iPhone 才算在使用者按下的當下 */
  A._ver = (abn, fail) => { if (V) V.go(abn, { fail }); else ver().then(m => m.go(abn, { fail }), () => { if (fail) fail(); }); };
  slot('now', { id: 'ver', when: () => { if (V) V.mark(); else if (H.curSong()) verJs().then(m => m.init(H), () => {}); return false; } });   // 打開播放器就先載，按下去才來得及；「更多」由它自己加
  command('ver', async (v, T) => (await ver()).cmd(v, T));
  item({ id: 'loop', order: 20, icon: H.SV('<path d="M5 8.5h11l-3-3M19 15.5H8l3 3M4 13v3M20 11V8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'), label: () => H.tr('練習'), long: () => H.tr('練習（段落循環、速度）'), pressed: () => !!(L && L.shown()), when: () => !!H.mix.now(), act: () => { loop().then(m => m.toggle()).catch(() => {}); } });
  slot('now', { id: 'loop', order: 20, when: () => !!(L && L.when()), paint: el => L.paint(el) });
  document.addEventListener('pointerdown', e => { const l = H.full() && e.target.closest && e.target.closest('.amp-ln:not(.gap)'); if (l) loop().then(m => m.press(e, l)).catch(() => {}); }, true);   // 長按一句歌詞：循環那一句
  command('loop', async (v, T) => (await loop()).cmd(v, T)); command('speed', async (v, T) => (await loop()).speedCmd(v, T));
  status(o => { if (V) o.version = V.name() || o.version; if (L) L.status(o); });
}

/* ===== 電台、智慧清單、播完之後：只有這一組改這一段 ===== */
function groupRadio() {
  const tr = H.tr, A = H.A, mix = H.mix, url = f => new URL(f, location.origin).href, AK = 'sekai-amp-after', f1 = (s, x) => tr(s).replace('{0}', () => x);
  /* 聆聽紀錄（js/amphist.js）：第一首出聲後才載，載不到就算了 */
  let hp = null; const hist = () => hp || (hp = import(url('/js/amphist.js?v=fd3e1fb97a')).then(m => { m.init(H); return m; }).catch(e => { hp = null; throw e; }));
  const off = mix.on('live', () => { off(); hist().catch(() => {}); });
  const recap = lazy(() => Promise.all([import(url('/js/amprecap.js?v=5231d03e10')), hist()]).then(g => { g[0].init(H, g[1]); g[1].onChange(redo); return { strip: g[0].strip, r: g[0], h: g[1] }; }));
  const smart = lazy(() => Promise.all([import(url('/js/ampsmart.js?v=cd4477bc96')), hist(), import(url('/js/ampsheet.js?v=2bb7533bfa'))]).then(g => { g[0].init(H, g[1], g[2]); return { shelf: g[0].shelf, s: g[0] }; }));
  function redo() { const f = H.full(); if (f && H.panel() === 'lib' && !f.querySelector('.amp-sh') && !(document.activeElement && document.activeElement.closest('[data-x=lib-mid],[data-x=lib-hist]'))) { repaint('lib-mid'); repaint('lib-hist'); } }
  const shelf = (at, id, order, get, fn) => { let m = null, w = 0; slot(at, { id, order, paint(el) { if (m) return m[fn](el); if (!w) { w = 1; get().then(x => { m = x; w = 0; repaint(at); }, () => { w = 0; }); } } }); };
  shelf('lib-hist', 'hist', 10, recap, 'strip'); shelf('lib-mid', 'smart', 20, smart, 'shelf');
  /* 速度電台、從這首延伸 */
  const rs = () => { try { return A._rad ? A._rad.state() : null; } catch (e) { return null; } }, start = k => H.radioMod().then(m => m.start(k)).catch(() => H.toast(tr('電台載不到，請再試一次')));
  slot('lib-radio', { id: 'tempo', order: 10, paint(el) {
    const T = [['slow', '慢', '120 以下', '#3d7f9e'], ['mid', '中等', '120～149', '#3f7fd6'], ['fast', '快', '150～179', '#8a5cc9'], ['top', '超快', '180 以上', '#c9506a']], n = rs(), t = document.createElement('div'), g = document.createElement('div'); t.className = 'amp-sub'; t.textContent = tr('依速度（BPM）'); g.className = 'amp-rdg';
    T.forEach(x => { const b = document.createElement('button'), k = 't:' + x[0], on = !!n && n.key === k, c = document.createElement('b'), d = document.createElement('span'); b.type = 'button'; b.className = 'amp-rd' + (on ? ' on' : ''); b.dataset.tk = k; b.style.setProperty('--c', x[3]); b.setAttribute('aria-pressed', String(on)); b.innerHTML = H.IC.radio; c.textContent = tr(x[1]); d.textContent = tr(x[2]); b.appendChild(c); b.appendChild(d); b.addEventListener('click', () => { b.classList.add('busy'); start(k).then(() => b.classList.remove('busy')); }); g.appendChild(b); }); el.appendChild(t); el.appendChild(g);
  } });
  const seed = () => { const s = H.curSong(); return s && H.songById(s.id) ? s : null; };
  item({ id: 'seed', at: 'menu2', order: 40, icon: H.IC.radio, when: () => !!seed(), label: () => tr('從這首開始電台'), act: () => { const s = seed(); if (s) start('s:' + s.id); } });
  /* 播完之後：停止、重播、接相似的歌。接相似的歌＝不循環，剩 2 首時補 5 首 */
  let like = false, told = false; try { like = localStorage.getItem(AK) === 'like'; } catch (e) {}
  const save = v => { like = v; try { if (v) localStorage.setItem(AK, 'like'); else localStorage.removeItem(AK); } catch (e) {} }, rep = () => A.state.plRepeat || 'all', on = () => like && rep() === 'off' && !rs();
  const after = () => (rep() === 'all' ? 'replay' : rep() === 'one' ? 'one' : like ? 'like' : 'stop'), NM = { stop: '停止', replay: '從頭重播', like: '接相似的歌' };
  const add = () => { const q = A._queue; if (!on() || !A._rad || !q || !q.length || !H.songs().length) return 0; const n = mix.append(A._rad.similar(q.slice(Math.max(0, A._qIdx - 2)), 5, q.map(s => s.id))); if (n && !told) { told = true; H.toast(tr('清單快播完了，接著放相似的歌')); } return n; }, left = () => (A._queue ? A._queue.length - 1 - (A._qIdx || 0) : 99);
  const ready = () => H.radioMod().then(m => m.warm()).then(() => { if (left() <= 2) add(); }).catch(() => {});
  const setAfter = v => new Promise(r => { save(v === 'like'); told = false; A.setState({ plRepeat: v === 'replay' ? 'all' : 'off' }, () => { A._preloadNext(); r(); }); if (v === 'like') setTimeout(ready, 0); });
  A._after = () => (on() ? '播完會接相似的歌' : '');
  mix.on('song', () => { if (on()) ready(); }); mix.on('tick', () => { if (like && rep() !== 'off') save(false); });   // 自己按了循環鈕：照循環的
  mix.onNeed(o => o.left <= 2 && add() > 0); mix.onListEnd(() => { if (!add()) return false; A._plCtl('next'); return true; });
  const afterTxt = () => f1('播完之後：{0}', tr(NM[after()]));
  slot('queue-top', { id: 'after', order: 10, when: () => !rs() && rep() !== 'one' && !!(A._queue && A._queue.length), paint(el) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'amp-btn ghost amp-af'; b.dataset.af = after(); b.setAttribute('aria-haspopup', 'menu'); b.textContent = afterTxt(); el.appendChild(b);
    b.addEventListener('click', e => { e.stopPropagation(); pop(b, { title: tr('播完之後'), items: Object.keys(NM).map(k => ({ v: k, label: tr(NM[k]), on: after() === k })), pick: v => setAfter(v).then(() => { H.refresh(); const f = H.full(), n = f && f.querySelector('[data-af]'); if (n) n.focus({ preventScroll: true }); }) }); });
  } });
  /* 指令：after（stop／replay／like）、similar（歌曲 id，不給就是現在這首）、smart（名稱、代號或 { rule, name, save, shuffle }）、history */
  const arg = (v, k) => (v && typeof v === 'object' && !Array.isArray(v) ? v[k] : v);
  command('after', async (v, T) => { v = arg(v, 'value'); if (v == null || v === '') return T.say(f1('播完之後：{0}', tr(NM[after()] || '單曲循環'))); if (!Object.prototype.hasOwnProperty.call(NM, v)) return T.fail(tr('播完之後只有停止、從頭重播、接相似的歌'), 'bad'); await setAfter(v); return T.say(f1('播完之後：{0}', tr(NM[v]))); });
  command('similar', async (v, T) => { const s = arg(v, 'id') ? H.songById(+arg(v, 'id')) : seed(); if (!s) return T.fail(tr('現在沒有在播的歌'), 'none'); const m = await H.radioMod(); return await m.start('s:' + s.id) ? T.sound(f1('正在收聽 {0}', m.state() ? m.state().name : '')) : T.fail(tr('沒有這個電台，或歌太少')); });
  command('smart', async (v, T) => {
    const o = v && typeof v === 'object' ? v : { name: v }, m = (await smart()).s; if (!o.name && !o.rule) return T.say(f1('智慧清單有：{0}', m.names().map(x => x.name).join('、')), { lists: m.names() });
    let x = o.rule ? { name: String(o.name || '').slice(0, 30) || tr('智慧清單'), rule: o.rule } : m.find(o.name); if (!x) return T.fail(tr('沒有這個智慧清單'), 'none');
    if (o.rule && o.save) { x = m.put(x); if (!x) return T.fail(tr('最多 10 個智慧清單'), 'full'); H.refresh(); }
    const l = (await m.resolve(x.rule)).list; if (!l.length) return T.fail(f1('「{0}」目前沒有歌', x.name), 'empty'); if (o.play === false) return T.say(f1('「{0}」', x.name) + ' ' + f1('共 {0} 首', l.length), { songs: l.slice(0, 20).map(s => ({ id: s.id, title: s.title })) });
    H.playList(l, 0, !!o.shuffle); return T.sound(f1('播放「{0}」', x.name));
  });
  /* history：play 再聽一次最近的、top 播最常聽的、open 打開回顧；info 把彙總交給呼叫的人——要使用者先在回顧裡打開「讓 AI 看我的回顧」，沒開就回 code 'consent' */
  command('history', async (v, T) => {
    const o = v && typeof v === 'object' ? v : { act: v }, a = o.act || 'open', g = await recap(), r = g.r;
    if (a === 'play' || a === 'top') { const l = a === 'play' ? r.recentSongs(40) : await r.topSongs(o.range, 10); if (!l.length) return T.fail(tr('還沒有聆聽紀錄'), 'empty'); H.playList(l, 0); return T.sound(tr(a === 'play' ? '再聽一次最近播放的歌' : '播放最常聽的歌')); }
    if (a === 'info') { if (!g.h.aiOk()) return T.fail(tr('要先在「我的聆聽回顧」打開「讓 AI 看我的回顧」'), 'consent'); const s = await r.summary(o.range); return T.say(f1('聽了 {0} 分鐘', s.minutes), { history: s }); }
    if (a !== 'open') return T.fail(tr('沒有這個動作'), 'bad'); H.openFull('hist'); r.openRecap(o.range); return T.say(tr('已打開聆聽回顧'));
  });
  status(o => { o.after = after(); const s = rs(); if (s) o.radio = s.name; });
}

/* ===== 聆聽紀錄與回顧、清單匯入匯出：只有這一組改這一段 ===== */
function groupLibrary() {
}

/* 單一清單的「⋯」：不常用的都在這裡。more＝js/amp.js 給的 [動作, 名稱]，run(動作) 交回去做 */
export function plMenu(anchor, pl, more, run) {
  const l = more.filter(Boolean).concat(pl.ids.length ? [['io', '匯出、QR 碼']] : [], pl.vo ? [['vo', '取消指定版本']] : [], [['pldel', '刪除清單']]);
  pop(anchor, { title: pl.name, items: l.map(x => ({ v: x[0], label: H.tr(x[1]) })), pick: v => { if (v === 'io') io('openExport', anchor, pl.id).catch(() => {}); else if (v === 'vo') io('dropVo', pl.id).catch(() => {}); else run(v); } });
}
/* js/musicx.js 開分享連結時用：叫 js/ampio.js 的函式 */
export const io = (k, ...a) => ioM().then(m => m[k](...a));
let ioM = null;
/* ===== 清單匯入匯出（js/ampio.js）、音量拉平（js/amplevel.js） ===== */
function groupIO() {
  ioM = lazy(() => import(new URL('/js/ampio.js?v=42f3d78ffc', location.origin).href)); const lv = lazy(() => import(new URL('/js/amplevel.js?v=ee1d487771', location.origin).href)), tr = H.tr;
  let L = null; const level = () => lv().then(m => (L = m));
  const btns = (el, l) => { const d = document.createElement('div'); d.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 10px'; l.forEach(x => { const b = document.createElement('button'); b.type = 'button'; b.className = 'amp-btn ghost'; b.style.margin = '0'; b.textContent = tr(x[0]); b.addEventListener('click', () => { x[1](b); }); d.appendChild(b); }); el.appendChild(d); };
  const go = (k, ...a) => io(k, ...a).catch(() => {});
  slot('lib-pls', { id: 'io', order: 60, paint(el) { btns(el, [['匯入清單', b => go('openImport', b)]].concat(H.loadPls().length ? [['匯出全部清單', b => go('openExport', b)]] : [])); } });
  slot('pl', { id: 'io', order: 60, when: c => !!c.pl && !!c.pl.vo, paint(el) { const p = document.createElement('div'); p.className = 'amp-sub'; p.textContent = tr('這個清單有指定演唱版本，會照指定的播'); el.appendChild(p); } });
  command('io', async (v, T) => {
    if (v && typeof v === 'object') v = v.value; if (v !== 'export' && v !== 'import') return T.fail(T.tr('只能匯入或匯出'), 'bad');
    if (v === 'export' && !H.loadPls().length) return T.fail(T.tr('還沒有播放清單可以匯出'), 'none');
    const m = await ioM(); H.openFull('pl'); m[v === 'export' ? 'openExport' : 'openImport'](null); return T.say(T.tr(v === 'export' ? '已打開匯出清單' : '已打開匯入清單'));
  });
  /* 音量拉平：第一次有歌才載；數值還沒到之前是原本的音量 */
  slot('fx', { id: 'level', order: 10, paint(el) { if (L) L.paint(el); else level().then(m => { if (el.isConnected) m.paint(el); }).catch(() => {}); } });
  if (H.mix.now()) level().catch(() => {}); else { const off = H.mix.on('song', () => { off(); level().catch(() => {}); }); }
  command('level', async (v, T) => { const m = L || await level(); if (v && typeof v === 'object') v = 'on' in v ? v.on : v.value; if (v !== undefined && v !== null) { m.set(v !== false && v !== 'off' && v !== 0); repaint('fx'); } return T.say(T.tr(m.enabled() ? '音量自動拉平：開' : '音量自動拉平：關') + (H.A._one && H.A._one() && m.enabled() ? T.tr('（{0}）', m.note()) : '')); });
  status(o => { if (L) o.level = L.enabled(); });
}
