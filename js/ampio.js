/* ---------- 播放清單的匯入、匯出、分享（按了「匯入清單」「匯出」或打開附版本的分享連結才載） ----------
   檔案：{ app:'sekai-playlist', v:1, pls:[{ name, items:[[歌曲 id, 音源名?]] }] }
   文字歌單：一行一首「歌名 - 作曲」；有好幾個清單時，每個清單前面一行「# 清單名」
   連結：app.html?pln=名稱&pli=36 進位 id…（跟舊的一樣），附演唱版本多一個 &plv=（verCode／verDecode），舊連結照樣能開
   外來內容只當資料：名稱用 textContent／input.value、截 30 字；id 要在曲庫裡、音源要真的是那首歌的；檔案裡的其他欄位與網址一律不看。
   上限 256 KB、每個清單 200 首、清單總數照播放器的上限（10 個）。同名自動加編號，不覆蓋；匯入後可以復原。
   前半是純函式（tests/ampio.mjs 用 node 測），後半是畫面；H 是 js/amp.js 給的工具。 */
export const MAX_KB = 256, MAX_N = 200, NAME_N = 30, SURE = .95, MAYBE = .62;
const SEARCH = () => import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href), QR = () => import(new URL('/js/qrcode.js?v=f41578f225', location.origin).href);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), wait = ms => new Promise(r => setTimeout(r, ms));
const flat = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();
export const cleanName = s => Array.from(flat(s)).slice(0, NAME_N).join('');

/* ---- 演唱版本的短碼：0002_01 → 01、an_0002_01 → an01；編號跟歌曲對不上的照原樣寫 ---- */
const ABN = /^\w{4,24}$/, pad = id => String(id).padStart(4, '0');
export function verCode(id, abn) { if (!abn || !ABN.test(abn)) return ''; const m = /^(?:([a-z]{1,3})_)?(\d+)_(\d{1,3})$/.exec(abn); return m && m[2] === pad(id) ? (m[1] || '') + m[3] : abn; }
export function verDecode(id, c) { c = String(c || ''); const m = /^([a-z]{0,3})(\d{1,3})$/.exec(c); return m ? (m[1] ? m[1] + '_' : '') + pad(id) + '_' + m[2] : ABN.test(c) ? c : ''; }

/* ---- 匯出 ---- */
/* pls：[{ name, ids, vo }]；verOf(id, 清單) 回要附的音源名，沒有就空字串 */
export const toFile = (pls, verOf) => ({ app: 'sekai-playlist', v: 1, pls: pls.map(p => ({ name: cleanName(p.name), items: p.ids.slice(0, MAX_N).map(id => { const v = verOf ? verOf(id, p) : ''; return v ? [+id, v] : [+id]; }) })) });
export const toText = (pls, songOf) => pls.map(p => (pls.length > 1 ? '# ' + cleanName(p.name) + '\n' : '') + p.ids.map(songOf).filter(Boolean).map(s => flat(s.title) + (s.composer && s.composer !== '-' ? ' - ' + flat(s.composer) : '')).join('\n')).join('\n\n');
export function toUrl(origin, p, verOf) {
  const ids = p.ids.filter(id => +id > 0).slice(0, MAX_N), q = new URLSearchParams(); q.set('pln', cleanName(p.name)); q.set('pli', ids.map(id => (+id).toString(36)).join('.'));
  if (verOf) { const v = ids.map(id => verCode(id, verOf(id, p))); if (v.some(Boolean)) q.set('plv', v.join('.')); } return origin + '/app.html?' + q.toString();
}

/* ---- 匯入：認格式 → { pls:[{ name, items:[[id, 音源]] }] } 或 { pls:[{ name, lines:[…] }] }；看不懂回 { error } ---- */
export function read(text) {
  let t = String(text == null ? '' : text).replace(/^\ufeff/, '').trim(); if (!t) return { error: '沒有內容' }; if (t.length > MAX_KB * 1024) return { error: '內容太大，最多 256 KB' };
  if (/^[{[]/.test(t) && /[}\]]$/.test(t)) {
    let j = null; try { j = JSON.parse(t); } catch (e) {}
    if (j) {
      /* 認得自己匯出的格式；整站備份檔裡也有播放清單，一起收 */
      let l = Array.isArray(j.pls) ? j.pls : null; if (!l && j.data && typeof j.data === 'object' && typeof j.data['sekai-amp-pls'] === 'string') { try { l = JSON.parse(j.data['sekai-amp-pls']); } catch (e) {} }
      if (!Array.isArray(l)) return { error: '這不是播放清單的檔案' };
      const pls = l.slice(0, 50).filter(p => p && typeof p === 'object').map(p => ({ name: cleanName(typeof p.name === 'string' ? p.name : ''), items: (Array.isArray(p.items) ? p.items : Array.isArray(p.ids) ? p.ids.map(id => [id, p.vo && typeof p.vo === 'object' && own(p.vo, id) ? p.vo[id] : '']) : []).slice(0, 2000).map(x => { x = Array.isArray(x) ? x : [x]; const id = typeof x[0] === 'number' || /^\d{1,6}$/.test(x[0]) ? +x[0] : 0; return [id, typeof x[1] === 'string' && ABN.test(x[1]) ? x[1] : '']; }) })).filter(p => p.items.length);
      return pls.length ? { pls } : { error: '檔案裡沒有播放清單' };
    }
  }
  if (/^https?:\/\/\S+$/i.test(t)) { const p = link(t); return p ? { pls: [p] } : { error: '這個連結不是播放清單的分享連結' }; }
  const pls = []; let cur = null, n = 0;
  t.split(/\r\n|\r|\n/).forEach(x => {
    x = flat(x); if (!x || n >= 2000) return; const h = /^#\s+(.+)$/.exec(x); if (h) { pls.push(cur = { name: cleanName(h[1]), lines: [] }); return; }
    if (!cur) pls.push(cur = { name: '', lines: [] }); cur.lines.push(x.slice(0, 200)); n++;
  });
  const l = pls.filter(p => p.lines.length); return l.length ? { pls: l } : { error: '沒有內容' };
}
/* 分享連結：只讀參數，不管是哪個網站的、也不會去開它 */
export function link(u) {
  let q; try { q = new URL(u).searchParams; } catch (e) { return null; } if (!q.get('pli')) return null; return shared(q.get('pln'), q.get('pli'), q.get('plv'));
}
export function shared(n, i, v) {
  const vs = String(v || '').split('.'), seen = {}, items = []; String(i || '').split('.').slice(0, 2000).forEach((x, k) => { const id = /^[0-9a-z]{1,5}$/i.test(x) ? parseInt(x, 36) : 0; if (id > 0 && id < 1e6 && !own(seen, id)) { seen[id] = 1; items.push([id, verDecode(id, vs[k])]); } });
  return items.length ? { name: cleanName(n), items } : null;
}

/* ---- 歌名比對。SS＝js/songsearch.js，alias＝SONG_ALIAS（可以沒有） ----
   line(一行) → { how:'ok', id }、{ how:'ask', ids:[候選…] }、{ how:'no' }。先整行比，再拿掉行首編號、行尾的作曲與括號 */
export function matcher(songs, SS, alias) {
  const map = {}, rom = {}, by = {}, put = (o, k, id) => { if (!k) return; if (!own(o, k)) o[k] = []; if (o[k].indexOf(id) < 0) o[k].push(id); }, key = s => SS.norm(s) || flat(s);
  songs.forEach(s => {
    by[s.id] = s; const a = String((alias || {})[s.id] || ''), i = a.indexOf('|'), kana = i < 0 ? a : a.slice(0, i); put(map, key(s.title), s.id); (i < 0 ? [] : a.slice(i + 1).split('|')).forEach(x => put(map, key(x), s.id)); if (kana) { put(map, key(kana), s.id); put(rom, SS.loose(SS.romaji(kana)), s.id); }
  });
  const people = s => String(s || '').split(/\s*(?:&|＆|\/|／|、|,|，|×|feat\.?)\s*/i).map(key).filter(Boolean);
  const exact = t => { const k = key(t); if (k && own(map, k)) { const o = map[k].filter(id => key(by[id].title) === k); return o.length ? o : map[k]; } const r = /^[a-z0-9 .,'!?&-]+$/i.test(t) ? SS.loose(t.toLowerCase()) : ''; return r.length > 3 && own(rom, r) ? rom[r] : []; };
  return {
    line(raw) {
      const base = flat(raw), num = base.replace(/^(?:[（(\[【]?\d{1,3}[)）\]】.、．:：]\s*|[-*•・]\s+|\d{1,3}\s+(?=\S))/, ''), forms = [];
      const add = (t, c) => { t = String(t || '').trim(); if (t && !forms.some(f => f.t === t && f.c === c)) forms.push({ t, c: c || '' }); };
      [base, num].forEach(x => { add(x); const q = /^[《「『"“](.+?)[》」』"”](.*)$/.exec(x); if (q) add(q[1], q[2].replace(/^\s*[-–—―\/／|｜]\s*/, '')); const re = /\s+[-–—―/／|｜]\s+|\t+|\s*[／｜|]\s*/g; let m; while ((m = re.exec(x))) { if (m.index > 0) { add(x.slice(0, m.index), x.slice(m.index + m[0].length)); add(x.slice(m.index + m[0].length), x.slice(0, m.index)); } } });
      forms.slice().forEach(f => { const x = f.t.replace(/\s*[（(\[【][^）)\]】]*[）)\]】]\s*$/, ''); if (x !== f.t) add(x, f.c); });
      for (const f of forms) {
        let ids = exact(f.t); if (!ids.length) continue; if (ids.length === 1) return { how: 'ok', id: ids[0] };
        const c = people(f.c), hit = c.length ? ids.filter(id => people(by[id].composer).some(p => c.indexOf(p) >= 0)) : []; return hit.length === 1 ? { how: 'ok', id: hit[0] } : { how: 'ask', ids: (hit.length ? hit : ids).slice(0, 5) };
      }
      const best = {}; forms.slice(0, 8).forEach(f => { SS.rank(f.t, songs, MAYBE).slice(0, 5).forEach(r => { if (!own(best, r.x.id) || best[r.x.id] < r.s) best[r.x.id] = r.s; }); });
      const l = Object.keys(best).sort((a, b) => best[b] - best[a]); if (!l.length) return { how: 'no' };
      return best[l[0]] >= SURE && !(l[1] && best[l[1]] >= SURE) ? { how: 'ok', id: +l[0] } : { how: 'ask', ids: l.slice(0, 5).map(Number) };
    }
  };
}
/* 同名：後面加編號 */
export function unique(name, used) { let n = name, i = 2; while (used.indexOf(n) >= 0) { const e = ' (' + i++ + ')'; n = Array.from(name).slice(0, NAME_N - e.length).join('') + e; } return n; }

/* ================= 畫面 ================= */
let H = null, box = null;
const tr = (s, ...v) => { let t = H.tr(s); v.forEach((x, i) => { t = t.replace('{' + i + '}', () => String(x)); }); return t; };
const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const btn = (text, fn, ghost) => { const b = E('button', 'amp-btn' + (ghost ? ' ghost' : ''), text); b.addEventListener('click', fn); return b; };
const CSS = `.amp-io{position:fixed;inset:0;z-index:2147482500;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(0,0,0,.5);color:#fff}
.amp-io *{box-sizing:border-box}.amp-io .bx{width:100%;max-width:520px;max-height:100%;overflow-y:auto;overscroll-behavior:contain;padding:8px 16px 16px;border-radius:16px;background:#23232a;box-shadow:0 12px 40px rgba(0,0,0,.45);font-size:14px;line-height:1.6}
.amp-io .hd{display:flex;align-items:center;gap:8px;min-height:44px}.amp-io .hd b{flex:1;min-width:0;font-size:17px;overflow-wrap:anywhere;outline:0}.amp-io .hd button{width:44px;height:44px;margin-right:-10px;border:0;background:none;color:inherit;cursor:pointer}.amp-io .hd svg{width:20px;height:20px;display:block;margin:auto}
.amp-io .amp-btn{margin:0}.amp-io .r{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.amp-io p{margin:4px 0}.amp-io .nt{font-size:13px;color:rgba(255,255,255,.72)}
.amp-io textarea,.amp-io input[type=text],.amp-io select{width:100%;min-height:44px;padding:10px 12px;border:1px solid rgba(255,255,255,.24);border-radius:12px;background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:16px}.amp-io select option{color:#111;background:#fff}
.amp-io textarea{min-height:120px;resize:vertical;display:block}.amp-io .pl{margin:12px 0;padding:12px;border:1px solid rgba(255,255,255,.16);border-radius:14px;background:rgba(255,255,255,.06)}
.amp-io label.ck{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}.amp-io label.ck input{width:22px;height:22px;flex:none;margin:0;accent-color:#8fb4ff}.amp-io .pl .top{display:flex;gap:10px;align-items:center}.amp-io .pl .top label.ck{flex:none;min-width:44px;justify-content:center}
.amp-io .q{margin:10px 0 0}.amp-io .q span{display:block;font-size:13px;overflow-wrap:anywhere;margin-bottom:4px}.amp-io summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:700}.amp-io ul{margin:0;padding-left:20px;font-size:13px;overflow-wrap:anywhere}
.amp-io .qr{margin:8px auto;max-width:300px}.amp-io .qr svg{display:block;width:100%;height:auto;border-radius:8px}.amp-io :focus-visible{outline:2px solid #8fb4ff;outline-offset:2px}.amp-full>.amp-toast{z-index:2147482600}`;
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export function close() { if (!box) return false; const b = box; box = null; window.removeEventListener('keydown', key, true); b.remove(); const f = b._from; if (f && f.isConnected) { try { f.focus({ preventScroll: true }); } catch (e) {} } return true; }
/* 比播放器早收鍵盤：Esc 只收這一層，方向鍵與空白鍵不會動到播放 */
function key(e) {
  if (!box) return; if (!box.isConnected) { box = null; window.removeEventListener('keydown', key, true); return; }
  if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
  if (e.key === 'Tab') { const l = [...box.querySelectorAll('button:not(:disabled),input:not([type=file]):not(:disabled),select,textarea,summary')].filter(x => x.getClientRects().length), a = document.activeElement; if (l.length && (!box.contains(a) || (e.shiftKey ? a === l[0] || a === box._h : a === l[l.length - 1]))) { e.preventDefault(); (e.shiftKey ? l[l.length - 1] : l[0]).focus(); } }
  if (box.contains(e.target)) e.stopPropagation();
}
function sheet(title, from) {
  close(); if (!document.getElementById('amp-io-css')) { const s = E('style'); s.id = 'amp-io-css'; s.textContent = CSS; document.head.appendChild(s); }
  const o = box = E('div', 'amp-io'), b = E('div', 'bx'), h = E('div', 'hd'), t = E('b', '', title), x = E('button'), c = E('div'); o._from = from; o._h = t; t.tabIndex = -1; x.innerHTML = X; x.setAttribute('aria-label', tr('關閉')); x.addEventListener('click', close); h.appendChild(t); h.appendChild(x);
  b.setAttribute('role', 'dialog'); b.setAttribute('aria-modal', 'true'); b.setAttribute('aria-label', title); b.appendChild(h); b.appendChild(c); o.appendChild(b);
  ['click', 'touchstart', 'touchmove', 'touchend'].forEach(k => o.addEventListener(k, e => { e.stopPropagation(); if (k === 'click' && e.target === o) close(); }, { passive: true }));
  (H.full() || document.body).appendChild(o); window.addEventListener('keydown', key, true); t.focus({ preventScroll: true }); return c;
}
/* 每首歌有哪些音源：匯入的版本要對得上才收 */
let vocP = null;
const voc = () => vocP || (vocP = import(new URL('/data/karaoke-index.js?v=' + ((window.SC_DATA_V || {})['karaoke-index.js'] || 't' + Math.floor(Date.now() / 36e5)), location.origin).href).then(m => m.VOC || {}).catch(() => { vocP = null; return {}; }));
/* items → { ids, vo, lost }：曲庫沒有的歌略過、音源不屬於那首歌的只丟掉版本 */
async function check(items) {
  const V = items.some(x => x[1]) ? await voc() : {}, ids = [], vo = {}; let lost = 0;
  items.forEach(([id, v]) => { const s = H.songById(id); if (!s) { lost++; return; } if (ids.indexOf(s.id) >= 0) return; if (ids.length >= MAX_N) { lost++; return; } ids.push(s.id); if (v && (v === s.abnV || v === s.abnS || (V[s.id] || []).some(r => r[0] === v))) vo[s.id] = v; });
  return { ids, vo, lost };
}
/* 存進「我的播放清單」；空位不夠就一個都不存。回存好的 id */
function store(list) {
  const pls = H.loadPls(), room = H.bars() - pls.length; if (list.length > room) return null; const used = pls.map(p => p.name), ids = [], t = Date.now().toString(36);
  list.forEach((x, i) => { const p = { id: 'p' + t + (i ? 'x' + i : ''), name: unique(cleanName(x.name) || tr('匯入的清單'), used), ids: x.ids.slice(0, MAX_N) }; if (x.vo && Object.keys(x.vo).length) p.vo = x.vo; used.push(p.name); pls.push(p); ids.push(p.id); });
  H.savePls(pls); const now = H.loadPls(); return ids.every(id => now.some(p => p.id === id)) ? ids : [];
}
function finish(list) {
  const got = store(list); if (!got) { H.toast(tr('播放清單最多 {0} 個，先刪掉一個再試', H.bars())); return false; } if (!got.length) return false;   // 存不進去：savePls 自己會說原因
  close(); H.openFull('pl'); const f = H.full(), at = f && f.querySelector('.amp-pl[data-id="' + got[0] + '"]'); if (at) { try { at.scrollIntoView({ block: 'center' }); at.focus({ preventScroll: true }); } catch (e) {} }
  H.toast(got.length > 1 ? tr('已匯入 {0} 個播放清單', got.length) : tr('已匯入，共 {0} 首', list[0].ids.length), 8000, () => { H.savePls(H.loadPls().filter(p => got.indexOf(p.id) < 0)); H.refresh(); }); return got;
}
/* js/musicx.js：分享有指定版本的清單 */
export const urlOf = p => toUrl(location.origin, p, (id, x) => (x.vo && own(x.vo, id) ? x.vo[id] : ''));
/* js/musicx.js：打開的分享連結有附演唱版本時，由這裡核對、存檔、給可以直接播的歌 */
export async function openShared(q) {
  const p = shared(q.n, q.i, q.v); if (!p) return null; const c = await check(p.items); if (!c.ids.length) return null;
  return { songs: c.ids.map(id => { const s = H.songById(id), v = c.vo[id]; return v ? Object.assign({}, s, { abn: v, abnV: v, abnS: v, _rv: 1 }) : s; }), save: name => finish([{ name, ids: c.ids, vo: c.vo }]) };
}
export function dropVo(id) {
  const pls = H.loadPls(), p = pls.find(x => x.id === id); if (!p || !p.vo) return; const was = p.vo; delete p.vo; H.savePls(pls); H.refresh();
  H.toast(tr('已改成照你平常選的版本播'), 8000, () => { const l = H.loadPls(), x = l.find(y => y.id === id); if (x) { x.vo = was; H.savePls(l); H.refresh(); } });
}

/* ---- 匯入 ---- */
export function openImport(from) {
  const c = sheet(tr('匯入播放清單'), from), ta = E('textarea'), f = E('input'), msg = E('p'), r = E('div', 'r'); let seq = 0;
  c.appendChild(E('p', 'nt', tr('選檔案，或貼上分享連結、歌名（一行一首）'))); ta.placeholder = tr('例如：') + '\nTell Your World - kz'; ta.setAttribute('aria-label', tr('分享連結或歌名')); ta.spellcheck = false;
  f.type = 'file'; f.accept = '.json,.txt,application/json,text/plain'; f.hidden = true; msg.setAttribute('role', 'status');
  const go = async (text, name) => {
    const n = ++seq, me = box, live = () => n === seq && box === me; msg.textContent = ''; const o = read(text); if (o.error) { msg.textContent = tr(o.error); return; }
    if (!H.songs().length) { msg.textContent = tr('曲庫載入中…'); try { await (H.A.loadSongs && H.A.loadSongs()); } catch (e) {} for (let i = 0; i < 40 && !H.songs().length; i++) await wait(250); if (!live()) return; if (!H.songs().length) { msg.textContent = tr('歌曲資料載入失敗'); return; } }
    ok.disabled = true; msg.textContent = tr('比對中…');
    try {
      const out = []; let M = null, done = 0, all = o.pls.reduce((a, p) => a + (p.lines ? p.lines.length : 0), 0), at = Date.now();
      for (const p of o.pls) {
        const x = { name: p.name || (name || '').slice(0, NAME_N), on: true, ask: [], no: [], lost: 0 };
        if (p.items) { const k = await check(p.items); x.ids = k.ids; x.vo = k.vo; x.lost = k.lost; if (!live()) return; }
        else {
          if (!M) { const SS = await SEARCH(), al = await SS.ready(); if (!live()) return; M = matcher(H.songs().map(s => ({ id: s.id, title: s.title, composer: s.composer })), SS, al || {}); }
          x.rows = []; for (const l of p.lines) { const g = M.line(l); x.rows.push(g.how === 'ok' ? g.id : 0); if (g.how === 'ask') x.ask.push({ at: x.rows.length - 1, l, ids: g.ids }); else if (g.how === 'no') x.no.push(l); done++; if (Date.now() - at > 40) { msg.textContent = tr('比對中…') + ' ' + done + '/' + all; await wait(0); if (!live()) return; at = Date.now(); } }
        }
        out.push(x);
      }
      preview(out, from, ta.value);
    } catch (e) { if (live()) { msg.textContent = tr('載入失敗，請稍後再試'); } }
    if (live()) ok.disabled = false;
  };
  f.addEventListener('change', async () => {
    const x = f.files && f.files[0]; f.value = ''; if (!x) return; if (x.size > MAX_KB * 1024) { msg.textContent = tr('檔案太大，最多 {0} KB', MAX_KB); return; }
    let t = ''; try { t = await new Promise((ok2, no) => { const fr = new FileReader(); fr.onload = () => ok2(fr.result); fr.onerror = no; fr.readAsText(x); }); } catch (e) { msg.textContent = tr('檔案讀不到'); return; } go(t, cleanName(x.name.replace(/\.\w+$/, '')));
  });
  const ok = btn(tr('看看對到哪些歌'), () => go(ta.value)); r.appendChild(ok); r.appendChild(btn(tr('選擇檔案'), () => f.click(), true)); [ta, f, r, msg].forEach(e => c.appendChild(e)); if (typeof from === 'string') ta.value = from;
}
/* 先看結果再存：找到幾首、哪幾行不確定要自己選、哪幾行找不到 */
function preview(l, from, text) {
  const c = sheet(tr('匯入前先看一下'), from && from.nodeType ? from : null), room = H.bars() - H.loadPls().length, msg = E('p', 'nt'), r = E('div', 'r'); msg.setAttribute('role', 'status'); l.forEach((x, i) => { if (i >= room) x.on = false; });
  const idsOf = x => { if (!x.rows) return x.ids; const o = []; x.rows.forEach(id => { if (id && o.indexOf(id) < 0) o.push(id); }); return o; };
  const upd = () => { l.forEach(x => { const n = idsOf(x).length; x.cnt.textContent = tr('{0} 首', Math.min(n, MAX_N)) + (n > MAX_N ? ' · ' + tr('一個清單最多 {0} 首，後面的不收', MAX_N) : '') + (x.lost ? ' · ' + tr('有 {0} 首這裡找不到，已略過', x.lost) : ''); }); const n = l.filter(x => x.on && idsOf(x).length).length; ok.disabled = !n || n > room; msg.textContent = n > room ? (room > 0 ? tr('只能再加 {0} 個清單，請先取消勾選幾個', room) : tr('播放清單最多 {0} 個，先刪掉一個再試', H.bars())) : l.every(x => !idsOf(x).length && !x.ask.length) ? tr('沒有對到任何歌') : room < 1 ? tr('播放清單最多 {0} 個，先刪掉一個再試', H.bars()) : l.length > room ? tr('只能再加 {0} 個清單，先勾選了前面的', room) : ''; };
  const ok = btn(tr('匯入'), () => { finish(l.filter(x => x.on && idsOf(x).length).map(x => ({ name: x.name, ids: idsOf(x), vo: x.vo }))); });
  l.forEach((x, i) => {
    const p = E('div', 'pl'), top = E('div', 'top'), nm = E('input'); nm.type = 'text'; nm.maxLength = NAME_N; nm.value = x.name || (x.name = tr('匯入的清單')); nm.setAttribute('aria-label', tr('播放清單名稱')); nm.addEventListener('input', () => { x.name = nm.value; });
    if (l.length > 1) { const lb = E('label', 'ck'), ck = E('input'); ck.type = 'checkbox'; ck.checked = x.on; ck.setAttribute('aria-label', tr('匯入第 {0} 個清單', i + 1)); ck.addEventListener('change', () => { x.on = ck.checked; upd(); }); lb.appendChild(ck); top.appendChild(lb); }
    top.appendChild(nm); p.appendChild(top); x.cnt = E('p', 'nt'); p.appendChild(x.cnt);
    if (x.vo && Object.keys(x.vo).length) p.appendChild(E('p', 'nt', tr('其中 {0} 首有指定演唱版本', Object.keys(x.vo).length)));
    if (x.ask.length) { p.appendChild(E('p', '', tr('這 {0} 行不確定是哪一首，請選：', x.ask.length))); x.ask.forEach(a => { const q = E('label', 'q'), s = E('select'); q.appendChild(E('span', '', a.l)); s.appendChild(E('option', '', tr('不要這首'))).value = '0'; a.ids.forEach(id => { const y = H.songById(id); if (y) s.appendChild(E('option', '', y.title + (y.composer && y.composer !== '-' ? ' - ' + y.composer : ''))).value = String(id); }); s.addEventListener('change', () => { x.rows[a.at] = +s.value; upd(); }); q.appendChild(s); p.appendChild(q); }); }
    if (x.no.length) { const d = E('details'), u = E('ul'); d.appendChild(E('summary', '', tr('{0} 行找不到', x.no.length))); x.no.forEach(t => u.appendChild(E('li', '', t))); d.appendChild(u); p.appendChild(d); }
    c.appendChild(p);
  });
  r.appendChild(ok); r.appendChild(btn(tr('上一步'), () => openImport(text || null), true)); c.appendChild(msg); c.appendChild(r); upd();
}

/* ---- 匯出 ---- */
async function copy(text, done) { try { await navigator.clipboard.writeText(text); H.toast(tr(done)); } catch (e) { const t = E('textarea'); t.value = text; t.readOnly = true; t.setAttribute('aria-label', tr('全選後複製')); const c = box && box.querySelector('.bx'); if (!c) return; c.appendChild(t); t.focus(); t.select(); H.toast(tr('這裡不能自動複製，已幫你選好文字')); } }
async function save(name, text) {
  const file = name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) + '.json', bl = new Blob([text], { type: 'application/json' });
  try { const f = new File([bl], file, { type: 'application/json' }); if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = E('a'); a.href = URL.createObjectURL(bl); a.download = file; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); H.toast(tr('已存成檔案'));
}
/* id 有給＝那一個清單（多了連結與 QR 碼），沒給＝全部 */
export function openExport(from, id) {
  const pls = H.loadPls().filter(p => !id || p.id === id); if (!pls.length) { H.toast(tr('還沒有播放清單可以匯出')); return; }
  const one = pls.length === 1 && !!pls[0].ids.length ? pls[0] : null, c = sheet(id || one ? tr('匯出「{0}」', pls[0].name) : tr('匯出全部清單（{0} 個）', pls.length), from), lb = E('label', 'ck'), ck = E('input'), r = E('div', 'r'), q = E('div', 'qr');
  ck.type = 'checkbox'; ck.checked = pls.some(p => p.vo); lb.appendChild(ck); lb.appendChild(E('span', '', tr('附上演唱版本（對方會聽到跟你一樣的版本）')));
  /* 清單原本就指定的版本優先，沒有的用現在會播的那一版 */
  const vOf = (i, p) => { if (p.vo && own(p.vo, i)) return p.vo[i]; const s = H.songById(i); let v = ''; try { v = s ? H.A.songAbn(s) : ''; } catch (e) {} return v && ABN.test(v) ? v : ''; }, ver = () => (ck.checked ? vOf : null), date = new Date().toISOString().slice(0, 10);
  if (one) {
    const url = () => toUrl(location.origin, one, ver());
    r.appendChild(btn(tr('複製分享連結'), () => copy(url(), '已複製分享連結，貼給朋友就能匯入')));
    r.appendChild(btn(tr('顯示 QR 碼'), async () => { try { const s = (await QR()).qrSvg(url(), tr('播放清單「{0}」', one.name), 25); q.textContent = ''; q.appendChild(s || E('p', 'nt', tr('歌太多，QR 碼放不下，請用連結或檔案'))); if (s) q.scrollIntoView({ block: 'nearest' }); } catch (e) { H.toast(tr('載入失敗，請稍後再試')); } }, true));
    ck.addEventListener('change', () => { q.textContent = ''; });
    if (one.ids.length > MAX_N) c.appendChild(E('p', 'nt', tr('一次最多 {0} 首，後面的不會帶到', MAX_N)));
  }
  r.appendChild(btn(tr('存成檔案'), () => save(one ? one.name + '-' + date : 'playlists-' + date, JSON.stringify(toFile(pls, ver()))), !!one));
  r.appendChild(btn(tr('複製文字歌單'), () => copy(toText(pls, H.songById), '已複製歌單文字'), true));
  c.appendChild(lb); c.appendChild(r); c.appendChild(q); c.appendChild(E('p', 'nt', tr('檔案和連結可以在別台裝置用「匯入清單」加回來')));
}
export function init(h) { H = h; }
