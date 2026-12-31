/* 語音的說明視窗與聲音設定。主站的設定頁（js/voice.js）與聊天頁（js/hivoice.js）共用同一份畫面與同一份設定。
   文字一律用 textContent；會改變「聲音送去哪裡」的選擇只認使用者親手按的（e.isTrusted），AI 代按不算。 */
import { prefs, setPrefs, voices, voicesFor, TRY } from './speak.js?v=a1df10abcc';

const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };

/* 問一件事：回按下的值；關掉回 null */
export function ask(T, o) {
  return new Promise(ok => {
    const from = document.activeElement, box = el('div', 'vq'), a = el('div', 'vq-in'), h = el('h2', '', T(o.title)), row = el('div', 'vq-b'); h.id = 'vqT';
    a.setAttribute('role', 'dialog'); a.setAttribute('aria-modal', 'true'); a.setAttribute('aria-labelledby', 'vqT'); a.appendChild(h);
    o.body.forEach(t => a.appendChild(el('p', '', T(t)))); a.appendChild(row); box.appendChild(a);
    let over = false; const end = v => { if (over) return; over = true; document.removeEventListener('keydown', key, true); if (box.parentNode) box.parentNode.removeChild(box); try { if (from && from.focus) from.focus(); } catch (e) {} ok(v); };
    const btns = o.opts.map(x => { const b = el('button', 'vs-btn' + (x[2] ? ' pri' : ''), T(x[1])); b.type = 'button'; b.addEventListener('click', e => { if (e.isTrusted) end(x[0]); }); row.appendChild(b); return b; });
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(null); } else if (e.key === 'Tab') { if (e.defaultPrevented) return; e.preventDefault(); const i = btns.indexOf(document.activeElement); btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length].focus(); } };
    box.addEventListener('click', e => { if (e.target === box) end(null); });
    if (o.off) o.off(() => end(null));   // 呼叫的人要收掉視窗時用（小窗關了）
    document.addEventListener('keydown', key, true); document.body.appendChild(box); btns[0].focus();
  });
}

/* 第一次要唸之前問一次用哪種聲音。沒啟用自然語音就不問，直接用裝置的 */
export async function pickVoice(T, info) {
  const p = prefs(); if (p.src) return p.src;
  const z = await info(); if (!z.tts) return 'device';
  const v = await ask(T, { title: '要用哪種聲音唸？', body: ['自然語音比較好聽：回答的文字會送到 Google 轉成聲音。', '裝置語音在你的裝置上處理，好不好聽看裝置。之後可以在聲音設定改。'], opts: [['google', '自然語音', 1], ['device', '裝置語音']] });
  if (v) setPrefs({ src: v }); return v;
}

export const NOTE = {
  tts_day: '今天的自然語音用完了，先改用裝置語音', tts_month: '這個月的自然語音用完了，先改用裝置語音', tap: '瀏覽器擋下了聲音，再按一次就會唸', mute: '這個裝置沒有出聲，回答都在畫面上',
  'none:zh-TW': '這個裝置沒有中文的聲音，回答都在畫面上', 'none:zh-CN': '這個裝置沒有中文的聲音，回答都在畫面上', 'none:ja': '這個裝置沒有日文的聲音，日文的部分請看畫面', 'none:en': '這個裝置沒有英文的聲音，英文的部分請看畫面',
};
const NAMES = [['zh-TW', '繁體中文的聲音'], ['zh-CN', '簡體中文的聲音'], ['ja', '日文的聲音'], ['en', '英文的聲音']], SEX = { f: '女聲', m: '男聲' };

/* 聲音設定。o：{ T, lang（站上語言，排最前）, speaker, reply（要不要放「用說的問」那一列）, stop() 試聽前先停掉別的 } */
export async function panel(host, o) {
  const T = o.T, box = el('div', 'vs'), my = host._vs = (host._vs || 0) + 1;
  const [z, list] = await Promise.all([o.speaker.info(), voices()]); if (host._vs !== my) return;
  const note = el('p', 'vs-n'); note.setAttribute('role', 'status');
  const row = (k, d, c) => { const r = el('div', 'vs-r' + (c || '')), n = el('div', 'vs-k', T(k)); if (d) n.appendChild(el('small', '', T(d))); r.appendChild(n); box.appendChild(r); return r; };
  const sw = (k, d, key) => { const r = row(k, d), b = el('button', 'vs-sw'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', T(k)); b.setAttribute('aria-checked', String(!!prefs()[key])); b.addEventListener('click', e => { if (!e.isTrusted) return; const v = prefs()[key] ? 0 : 1; setPrefs({ [key]: v }); b.setAttribute('aria-checked', String(!!v)); o.speaker.unlock(); if (key === 'auto' && v) pickVoice(T, o.speaker.info).then(() => panel(host, o)); }); r.appendChild(b); };
  if (o.reply) sw('用說的問時，把回答唸出來', '關掉就只顯示文字', 'reply');
  sw('打字聊天時，自動唸回答', '右下角小窗與聊天頁都適用；每則回答也有「唸出來」按鈕', 'auto');
  const src = z.tts && prefs().src !== 'device' ? (prefs().src || 'google') : 'device';
  const r = row('聲音來源', z.tts ? '自然語音會把回答的文字送到 Google 轉成聲音；裝置語音在你的裝置上處理' : '自然語音目前沒有啟用，先用裝置語音', ' wrap'), seg = el('div', 'vs-seg'); seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', T('聲音來源'));
  [['google', '自然語音'], ['device', '裝置語音']].forEach(([v, t]) => { const b = el('button', '', T(t)); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(v === src)); if (v === 'google' && !z.tts) b.disabled = true; b.addEventListener('click', e => { if (!e.isTrusted) return; setPrefs({ src: v }); panel(host, o); }); seg.appendChild(b); });
  r.appendChild(seg);
  NAMES.slice().sort((a, b) => (b[0] === o.lang) - (a[0] === o.lang)).forEach(([l, name]) => {
    const g = src === 'google', dev = voicesFor(list, l), n = g ? z.tts[l].length : dev.length, w = row(name, n ? '' : '這個裝置沒有這種語言的聲音，可以到系統設定加裝', ' wrap'); if (!n) return;
    const v = el('div', 'vs-v'), s = el('select'), b = el('button', 'vs-btn', T('試聽')), k = g ? 'g' : 'd'; s.setAttribute('aria-label', T(name)); b.type = 'button'; b.setAttribute('aria-label', T(name) + ' ' + T('試聽'));
    if (g) z.tts[l].forEach((x, i) => { const p = el('option', '', T(SEX[x[1]] || '') + ' ' + (i + 1)); p.value = x[0]; s.appendChild(p); });
    else dev.forEach(x => { const p = el('option', '', x.name); p.value = x.voiceURI; p.setAttribute('translate', 'no'); s.appendChild(p); });
    const now = prefs()[k][l]; if (now) s.value = now; if (s.selectedIndex < 0) s.selectedIndex = 0;
    s.addEventListener('change', () => { setPrefs({ [k]: Object.assign({}, prefs()[k], { [l]: s.value }) }); });
    b.addEventListener('click', () => { if (o.stop) o.stop(); o.speaker.stop(); o.speaker.unlock(); note.textContent = ''; o.speaker.start({ path: '/hi/voice', lang: l, src }); o.speaker.feed([{ t: TRY[l], d: '', l, h: '' }], true); });
    v.appendChild(s); v.appendChild(b); w.appendChild(v);
  });
  const range = (k, d, key, a, z2, st, f) => { const w = row(k, d, ' wrap'), i = el('input'), u = el('output', '', f(prefs()[key])), v = el('div', 'vs-v'); i.type = 'range'; i.min = a; i.max = z2; i.step = st; i.value = prefs()[key]; i.setAttribute('aria-label', T(k)); i.addEventListener('input', () => { setPrefs({ [key]: +i.value }); u.textContent = f(+i.value); }); v.appendChild(i); v.appendChild(u); w.appendChild(v); };
  range('語速', '', 'rate', 0.6, 1.8, 0.1, x => x.toFixed(1) + '×'); range('音量', 'iPhone／iPad 請用側邊的音量鍵', 'vol', 0, 1, 0.05, x => Math.round(x * 100) + '%');
  box.appendChild(note); box.appendChild(el('p', 'vs-n', T('這是一般的合成語音，不是角色本人的聲音。')));
  host.textContent = ''; host.appendChild(box); host._note = c => { note.textContent = T(NOTE[c] || ''); };
}
