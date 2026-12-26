/* PRO SEK"AI" 的角色選擇器、Q 版頭像與角色主題（ES module，沒有相依；樣式在 css/hichar.css，一定要一起掛）。
   CHARS            26 位角色 [{id, code, name, unit, color, hello, asks[4]}]，順序＝選單順序。hello／asks 先放通用句，拿到正式資料後用 setCharData 蓋掉
   UNITS／GRADES     團體 {ln:{name}…}；年級 [{v:1|2|3, name, note}]（年級＝模型，對應放在 worker，前端只送數字）
   getChar(x)       用代稱或 id 找角色，找不到回 miku
   setCharData(d)   d＝陣列或 {代稱: {...}}，每筆 {key 或 code, name?, hello?, asks?}（GET /hi/chars 或 all.json 都能直接丟）；不認得的代稱與空欄位略過
   applyTheme(x, {el, animate})  把 el（預設 <html>）換成該角色的主題：設 data-char，顏色 250ms 漸變（關閉動畫或頁面在背景時直接換）
     之後頁面用這些變數：--c 角色色（只當底色與圖形）、--on 疊在 --c 上的字與圖示、--ac 角色色的文字版（深淺色自動換，對背景 4.5:1 以上）、
     --u 團體色（三角形點綴）、--sd Q 版圖、--ch 圖載不到時的字。首屏不閃：在 <head> 的小段 script 先 setAttribute('data-char', 代稱)，不必等這支
   colors(hex)      算出 {c, ct, cd, on}；css/hichar.css 的 26 行由它產生（node tests/hichar.mjs --css），測試會比對兩邊一致
   createAvatar(el, {id, state})  把 el 變成頭像，大小用 CSS --s（預設 32px）；回傳 {el, setState, setChar, hop, pause, destroy}
     setState：idle 呼吸／think 歪頭／search 左右看／talk 說話／done 跳一下後回 idle／error 低頭；播歌另有 nod，setState('nod', {bpm})；still 不動
   createCharPicker({mount, value:{char, grade}, onChange, t, trigger})  在 mount 放「akito 二年生」按鈕，點了開面板（手機底部、600px 以上貼著按鈕）
     面板裡只是預選，按下面那顆才算數；onChange({char, grade, charChanged, gradeChanged})。關閉、點外面、Esc＝不改。
     charChanged 時呼叫端開新對話並 applyTheme；只換年級就留在同一個對話。t＝翻譯函式（整句進整句出）；trigger＝改用自己的按鈕
     回傳 {el, open, close, value(), set({char, grade}), destroy}；set 不會觸發 onChange
   triangles(n)     回傳三角形點綴的元素；burst(el) 從 el 中心散開幾個三角形（el 要有定位）
   相容舊 iPad Safari：不用 lookbehind、.at()、??=、inset、:has。 */

const ASKS = ['說說你印象最深的活動', '最近過得怎麼樣？', '現在的活動是什麼？', '幫我看隊伍怎麼組'];
const HELLO = '想聊什麼？';
export const UNITS = { ln: { name: 'Leo/need' }, mmj: { name: 'MORE MORE JUMP!' }, vbs: { name: 'Vivid BAD SQUAD' }, wxs: { name: 'Wonderlands×Showtime' }, n25: { name: '25點，Nightcord見。' }, vs: { name: '虛擬歌手' } };
export const GRADES = [{ v: 1, name: '一年生', note: '快速省額度' }, { v: 2, name: '二年生', note: '均衡' }, { v: 3, name: '三年生', note: '最仔細' }];
// 顏色同 js/app.js 的 CHARA_COLOR
export const CHARS = [
  ['ichika', '星乃一歌', 'ln', '#33aaee'], ['saki', '天馬咲希', 'ln', '#ffdd44'], ['honami', '望月穗波', 'ln', '#ee6666'], ['shiho', '日野森志步', 'ln', '#bbdd22'],
  ['minori', '花里實乃理', 'mmj', '#ffccaa'], ['haruka', '桐谷遙', 'mmj', '#99ccff'], ['airi', '桃井愛莉', 'mmj', '#ffaacc'], ['shizuku', '日野森雫', 'mmj', '#99eedd'],
  ['kohane', '小豆澤心羽', 'vbs', '#ff6699'], ['an', '白石杏', 'vbs', '#00bbdd'], ['akito', '東雲彰人', 'vbs', '#ff7722'], ['toya', '青柳冬彌', 'vbs', '#0077dd'],
  ['tsukasa', '天馬司', 'wxs', '#ffbb00'], ['emu', '鳳笑夢', 'wxs', '#ff66bb'], ['nene', '草薙寧寧', 'wxs', '#33dd99'], ['rui', '神代類', 'wxs', '#bb88ee'],
  ['kanade', '宵崎奏', 'n25', '#bb6688'], ['mafuyu', '朝比奈真冬', 'n25', '#8888cc'], ['ena', '東雲繪名', 'n25', '#ccaa88'], ['mizuki', '曉山瑞希', 'n25', '#ddaacc'],
  ['miku', '初音未來', 'vs', '#33ccbb'], ['rin', '鏡音鈴', 'vs', '#ffcc11'], ['len', '鏡音連', 'vs', '#ffee11'], ['luka', '巡音流歌', 'vs', '#ffbbcc'], ['meiko', 'MEIKO', 'vs', '#dd4444'], ['kaito', 'KAITO', 'vs', '#3366cc']
].map((r, i) => ({ id: i + 1, code: r[0], name: r[1], unit: r[2], color: r[3], hello: HELLO, asks: ASKS.slice() }));

const find = x => { for (const c of CHARS) if (c.code === x || c.id === +x) return c; return null; };
export const getChar = x => find(x) || CHARS[20];
export function setCharData(d) {
  const l = Array.isArray(d) ? d : Object.keys(d || {}).map(k => Object.assign({ key: k }, d[k]));
  l.forEach(r => {
    const c = r && find(r.key || r.code); if (!c) return;
    if (r.name) c.name = String(r.name);
    if (r.hello) c.hello = String(r.hello);
    if (Array.isArray(r.asks) && r.asks.length) c.asks = r.asks.slice(0, 4).map(String);
  });
}

/* ---- 顏色 ---- */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = a => '#' + a.map(v => ('0' + Math.round(Math.max(0, Math.min(255, v))).toString(16)).slice(-2)).join('');
const lum = h => { const a = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
function hsl(h) {
  const a = rgb(h).map(v => v / 255), M = Math.max.apply(0, a), m = Math.min.apply(0, a), d = M - m, l = (M + m) / 2;
  let H = 0; if (d) H = M === a[0] ? ((a[1] - a[2]) / d + 6) % 6 : M === a[1] ? (a[2] - a[0]) / d + 2 : (a[0] - a[1]) / d + 4;
  return [H * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
function fromHsl(H, s, l) { const f = n => { const k = (n + H / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return hex([f(0), f(8), f(4)]); }
// 文字會落在的底色裡對比最差的那個：淺色 --navy-75、深色 --navy-850
export const WORST = { light: '#eceef1', dark: '#222b3f' };
export function colors(color) {
  const a = hsl(color), H = a[0], step = (s, l, d, ok) => { let v = color; while (!ok(v) && l > 0 && l < 1) { l += d; v = fromHsl(H, s, Math.max(0, Math.min(1, l))); } return v; };
  const sat = Math.min(a[1], a[2] > .72 ? .55 : .85);   // 粉彩色壓深時降一點飽和，不然都變成大紅
  let c = color, on = '#ffffff';
  if (contrast(c, on) >= 3.8) c = step(a[1], a[2], -.005, v => contrast(v, on) >= 4.5);   // 只差一點就把底色壓深一些用白字，紅色藍色上放黑字不好看
  else { let l = .14; do { on = fromHsl(H, .6, l); l -= .01; } while (contrast(c, on) < 4.5 && l > 0); if (contrast(c, on) < 4.5) on = '#000000'; }
  return { c: c, ct: step(sat, a[2], -.005, v => contrast(v, WORST.light) >= 4.5), cd: step(a[1], a[2], .005, v => contrast(v, WORST.dark) >= 4.5), on: on };
}

const calm = () => { try { return matchMedia('(prefers-reduced-motion:reduce)').matches; } catch (e) { return false; } };
const KEYS = ['c', 'ct', 'cd', 'on'];
export function applyTheme(x, o) {
  o = o || {}; const c = getChar(x), el = o.el || document.documentElement, was = el.getAttribute('data-char'), to = colors(c.color);
  const stop = () => { cancelAnimationFrame(el._hcR); clearTimeout(el._hcT); KEYS.forEach(k => el.style.removeProperty('--' + k)); };
  if (was === c.code) return c;
  let from = null;
  if (was && find(was) && o.animate !== false && !document.hidden && !calm()) from = el._hcNow || colors(find(was).color);   // 連點時從目前的中間色接著變
  stop(); el._hcNow = null; el.setAttribute('data-char', c.code);
  if (!from) return c;
  const t0 = performance.now(), a = {}, b = {}; KEYS.forEach(k => { a[k] = rgb(from[k]); b[k] = rgb(to[k]); });
  const draw = p => { const now = {}; KEYS.forEach(k => { now[k] = k === 'on' ? (p < .5 ? from.on : to.on) : hex(a[k].map((v, i) => v + (b[k][i] - v) * p)); el.style.setProperty('--' + k, now[k]); }); el._hcNow = now; };
  const end = () => { stop(); el._hcNow = null; };
  const tick = n => { const p = Math.max(0, Math.min(1, (n - t0) / 250)); if (p >= 1) return end(); draw(1 - (1 - p) * (1 - p)); el._hcR = requestAnimationFrame(tick); };
  draw(0); el._hcR = requestAnimationFrame(tick); el._hcT = setTimeout(end, 600);   // 中途切到背景時 rAF 不會跑，用計時器收尾
  return c;
}

/* ---- 小工具 ---- */
function h(tag, at) {
  const e = document.createElement(tag);
  Object.keys(at || {}).forEach(k => { const v = at[k]; if (v == null || v === false) return; if (k === 'on') Object.keys(v).forEach(n => e.addEventListener(n, v[n])); else if (k === 'text') e.textContent = v; else e.setAttribute(k, v); });
  for (let i = 2; i < arguments.length; i++) if (arguments[i]) e.appendChild(arguments[i]);
  return e;
}
const icon = d => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'hc-i'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.appendChild(p); return s; };
const logo = u => h('img', { 'class': 'hc-u', src: '/img/unit/' + u + '.webp', alt: '', width: 20, height: 20, decoding: 'async' });
export function triangles(n) { const s = h('span', { 'class': 'hc-tri', 'aria-hidden': 'true' }); for (let i = 0; i < (n || 3); i++) s.appendChild(h('i')); return s; }
export function burst(el) {
  if (calm()) return;
  for (let i = 0; i < 6; i++) { const t = h('i', { 'class': 'hc-pop', 'aria-hidden': 'true', style: '--r:' + (i * 60 + 15) + 'deg' }); el.appendChild(t); setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 450); }
}

/* ---- 頭像 ---- */
let probed = false;
function probe(id) {   // 舊系統不支援 webp 或圖載不到：全部改成一個字
  if (probed) return; probed = true;
  const im = new Image(); im.onerror = () => document.documentElement.classList.add('hc-nosd'); im.src = '/img/gx/sd_' + id + '.webp';
}
const STATES = /^(?:idle|think|search|talk|done|error|nod|still)$/;
export function createAvatar(el, o) {
  o = o || {}; let ch = getChar(o.id), tm = 0; probe(ch.id);
  const pic = h('i'); el.textContent = ''; el.appendChild(pic); el.classList.add('hc-ava'); el.setAttribute('aria-hidden', 'true'); el.setAttribute('data-char', ch.code);
  const api = {
    el: el,
    setState(s, p) {
      if (!STATES.test(s)) s = 'idle';
      clearTimeout(tm);
      if (s === 'nod') el.style.setProperty('--beat', (60 / Math.max(50, Math.min(140, half(+(p && p.bpm) || 100)))).toFixed(3) + 's');
      el.setAttribute('data-s', s);
      if (s === 'done') tm = setTimeout(() => el.setAttribute('data-s', 'idle'), 650);
    },
    setChar(x) { const c = getChar(x); if (c === ch) return; ch = c; el.setAttribute('data-char', c.code); restart('hc-in'); },
    hop() { restart('hc-hop'); },
    pause(v) { el.classList.toggle('hc-off', v !== false); },   // 捲出畫面時叫，省電
    destroy() { clearTimeout(tm); el.textContent = ''; el.classList.remove('hc-ava', 'hc-off', 'hc-in', 'hc-hop'); el.removeAttribute('data-char'); el.removeAttribute('data-s'); }
  };
  const half = b => b > 140 ? b / 2 : b;   // 快歌兩拍點一次頭
  function restart(k) { el.classList.remove('hc-in', 'hc-hop'); void el.offsetWidth; el.classList.add(k); }
  pic.addEventListener('animationend', () => el.classList.remove('hc-in', 'hc-hop'));
  api.setState(o.state || 'idle');
  return api;
}

/* ---- 選擇器 ---- */
export function createCharPicker(o) {
  const T = o.t || (s => s), norm = v => ({ char: getChar(v && v.char).code, grade: v && /^[123]$/.test(v.grade) ? +v.grade : 2 });
  let val = norm(o.value), draft = val, unit = '', box = null, isOpen = false, tm = 0, ui = {};
  const btn = o.trigger || h('button', { type: 'button', 'class': 'hc-btn' });
  btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false'); btn.addEventListener('click', toggle);
  if (!o.trigger) o.mount.appendChild(btn);

  function label() {
    if (o.trigger) return;
    const c = getChar(val.char); btn.textContent = '';
    btn.appendChild(logo(c.unit)); btn.appendChild(h('b', { translate: 'no', text: c.code })); btn.appendChild(h('span', { text: T(GRADES[val.grade - 1].name) })); btn.appendChild(icon('M7 10l5 5 5-5'));
    btn.setAttribute('aria-label', c.code + ' ' + T(GRADES[val.grade - 1].name) + ' ' + T('選擇角色與年級'));
  }
  const radio = (a, on) => Object.assign({ type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', tabindex: on ? '0' : '-1' }, a);

  function build() {
    ui.tiles = CHARS.map(c => {
      const av = h('span', { 'class': 'hc-ava', 'data-char': c.code, 'data-s': 'still', 'aria-hidden': 'true' }, h('i'));
      return h('button', radio({ 'class': 'hc-c', 'data-code': c.code, 'aria-label': c.code + ' ' + T(c.name), title: T(c.name), on: { click: () => pick(c.code, true) } }), av, h('b', { translate: 'no', text: c.code }), h('small', { text: T(c.name) }));
    });
    ui.tabs = [''].concat(Object.keys(UNITS)).map(u => h('button', { type: 'button', 'class': 'hc-f', 'data-u': u, title: u ? T(UNITS[u].name) : null, 'aria-label': u ? T(UNITS[u].name) : null, on: { click: () => { unit = u; paint(); } } }, u ? logo(u) : h('span', { text: T('全部') })));
    ui.grades = GRADES.map(g => h('button', radio({ 'class': 'hc-g', 'data-v': g.v, on: { click: () => { draft = { char: draft.char, grade: g.v }; paint(); } } }), h('b', { text: T(g.name) }), h('small', { text: T(g.note) })));
    ui.logo = h('span', { 'class': 'hc-l' }); ui.code = h('b', { translate: 'no' }); ui.name = h('span');
    ui.go = h('button', { type: 'button', 'class': 'hc-go', on: { click: commit } });
    ui.grid = h('div', { 'class': 'hc-grid', role: 'radiogroup', 'aria-label': T('角色') }); ui.tiles.forEach(t => ui.grid.appendChild(t));
    const tabs = h('div', { 'class': 'hc-fs', role: 'group', 'aria-label': T('團體') }), seg = h('div', { 'class': 'hc-gs', role: 'radiogroup', 'aria-label': T('年級') });
    ui.tabs.forEach(t => tabs.appendChild(t)); ui.grades.forEach(t => seg.appendChild(t));
    ui.sheet = h('div', { 'class': 'hc-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': T('選擇角色與年級'), tabindex: '-1' },
      h('div', { 'class': 'hc-h' }, ui.logo, h('p', { 'aria-live': 'polite' }, ui.code, ui.name), triangles(3), h('button', { type: 'button', 'class': 'hc-x', 'aria-label': T('關閉'), on: { click: close } }, icon('M6 6l12 12M18 6L6 18'))),
      tabs, ui.grid, seg, ui.go);
    box = h('div', { 'class': 'hc-box', on: { click: e => { if (e.target === box) close(); }, keydown: key } }, ui.sheet);
    box.hidden = true; document.body.appendChild(box); probe(getChar(val.char).id);
  }
  function paint() {
    const c = getChar(draft.char), list = CHARS.filter(x => !unit || x.unit === unit), inList = list.indexOf(c) >= 0;
    ui.tiles.forEach((t, i) => { const on = CHARS[i] === c; t.hidden = list.indexOf(CHARS[i]) < 0; t.setAttribute('aria-checked', String(on)); t.tabIndex = on || (!inList && CHARS[i] === list[0]) ? 0 : -1; });
    ui.tabs.forEach(t => t.setAttribute('aria-pressed', String(t.getAttribute('data-u') === unit)));
    ui.grades.forEach((g, i) => { const on = i + 1 === draft.grade; g.setAttribute('aria-checked', String(on)); g.tabIndex = on ? 0 : -1; });
    ui.grid.className = 'hc-grid' + (unit ? ' hc-one' : '') + (unit === 'vs' ? ' hc-six' : '');
    ui.logo.textContent = ''; ui.logo.appendChild(logo(c.unit)); ui.code.textContent = c.code; ui.name.textContent = T(c.name) === c.code.toUpperCase() ? '' : T(c.name);
    ui.go.textContent = draft.char === val.char ? T('完成') : T('開新對話');
    applyTheme(c.code, { el: ui.sheet });
  }
  function pick(code, hop) {
    const same = code === draft.char; draft = { char: code, grade: draft.grade }; paint();
    const t = ui.tiles[getChar(code).id - 1], a = t.firstChild; if (!hop) t.focus();
    a.classList.remove('hc-hop'); void a.offsetWidth; a.classList.add('hc-hop'); if (!same) burst(t);
  }
  function commit() {
    const was = val; val = draft; label(); close();
    const r = { char: val.char, grade: val.grade, charChanged: was.char !== val.char, gradeChanged: was.grade !== val.grade };
    if ((r.charChanged || r.gradeChanged) && o.onChange) o.onChange(r);
  }
  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (e.key === 'Tab') {   // 焦點留在面板裡
      const l = [].filter.call(ui.sheet.querySelectorAll('button'), b => b.tabIndex >= 0 && !b.hidden), a = document.activeElement, end = e.shiftKey ? l[0] : l[l.length - 1];
      if (a === end || a === ui.sheet) { e.preventDefault(); (e.shiftKey ? l[l.length - 1] : l[0]).focus(); } return;
    }
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[e.key], a = document.activeElement; if (!d) return;
    const go = (l, n) => { const i = l.indexOf(a) + n; return l[i < 0 || i >= l.length ? (Math.abs(n) > 1 ? l.indexOf(a) : (i + l.length) % l.length) : i]; };
    if (ui.grades.indexOf(a) >= 0) { e.preventDefault(); const g = go(ui.grades, d > 0 ? 1 : -1); g.click(); g.focus(); }
    else if (ui.tiles.indexOf(a) >= 0) { e.preventDefault(); const l = ui.tiles.filter(t => !t.hidden), col = unit ? (unit === 'vs' ? 3 : 2) : 6; pick(go(l, Math.abs(d) > 1 ? d / 2 * col : d).getAttribute('data-code')); }
  }
  function place() {
    if (!isOpen) return; const s = ui.sheet.style, w = window.innerWidth;
    if (w < 600) { s.left = s.top = s.maxHeight = ''; return; }
    const r = btn.getBoundingClientRect(), top = Math.max(8, Math.min(r.bottom + 6, window.innerHeight - ui.sheet.offsetHeight - 12));
    s.left = Math.max(12, Math.min(r.left, w - ui.sheet.offsetWidth - 12)) + 'px'; s.top = top + 'px'; s.maxHeight = window.innerHeight - top - 12 + 'px';
  }
  function open() {
    if (isOpen) return; if (!box) build();
    clearTimeout(tm); isOpen = true; draft = val; unit = ''; ui.sheet.removeAttribute('data-char'); paint();
    box.hidden = false; box.classList.remove('hc-out'); btn.setAttribute('aria-expanded', 'true'); place(); window.addEventListener('resize', place);
    ui.tiles[getChar(val.char).id - 1].focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return; isOpen = false; btn.setAttribute('aria-expanded', 'false'); window.removeEventListener('resize', place);
    box.classList.add('hc-out'); tm = setTimeout(() => { box.hidden = true; }, calm() ? 0 : 160); btn.focus({ preventScroll: true });
  }
  function toggle() { if (isOpen) close(); else open(); }
  label();
  return {
    el: btn, open: open, close: close, value: () => ({ char: val.char, grade: val.grade }),
    set(v) { val = norm(Object.assign({}, val, v)); label(); if (isOpen) { draft = val; paint(); } },
    destroy() { close(); clearTimeout(tm); btn.removeEventListener('click', toggle); if (!o.trigger && btn.parentNode) btn.parentNode.removeChild(btn); if (box && box.parentNode) box.parentNode.removeChild(box); }
  };
}
