/* ---------- 台詞整理：劇情閱讀器標題列與搜尋面板的「整理台詞」（模板上的 data-stlog）→ js/gx.js 點了才載這支 ----------
   範圍：讀著某一話＝那一話；「台詞搜尋」分頁＝選的範圍；其他分頁＝目前列出的那幾話。
   · 台詞：挑說話的人（可多位）＋關鍵字，勾選要的句子（沒勾＝全部符合的），複製、存成文字檔或 CSV；點一句打開那一話
   · 角色出場：每一話誰說了幾句；選了多位就只留他們都有出場的話；存成 CSV
   劇本跟「台詞搜尋」共用同一份快取（App 的 _st2C：[第幾句, 角色 id（字幕 -1、路人 0）, 名字, 內容]）。
   出場只算有說話的：劇本裡只站著、沒台詞的角色不算（畫面上有寫）。 */
let APP = null, box = null, S = null;
const AUTO = 150, SHOW = 200, OUT = 3000;      // 150 話以內自動讀；清單先列 200 句；一次最多匯出 3000 句
const tr = s => { try { return APP && APP._introTr ? APP._introTr(s) : s; } catch (e) { return s; } };
const F = (s, ...a) => tr(s).replace(/\{(\d)\}/g, (_, i) => a[i]);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const one = s => String(s == null ? '' : s).replace(/\s*\n\s*/g, ' ').trim();
const ck = r => r.kind + ':' + r.abn + ':' + r.sid;
const pack = ls => ls.map((l, i) => l.t === 'talk' ? [i, l.cid || 0, l.name, l.body] : l.t === 'telop' ? [i, -1, '旁白', l.text] : null).filter(Boolean);
/* 一句是誰說的（可能不只一位）：齊聲的「穗波、志步」拆開，每一段都認得出是角色或本來就有的名字才拆 */
let SHORT = null;
function whos(l) {
  if (l[1] < 0) return ['telop'];
  const own = l[1] > 0 ? 'c' + l[1] : 'n' + l[2], nm = String(l[2] || '');
  if (!/[、＆&・]/.test(nm)) return [own];
  if (!SHORT) { SHORT = {}; for (let i = 1; i <= 26; i++) { const n = APP.charShort(i); if (n) SHORT[n] = 'c' + i; } }
  const p = nm.split(/[、＆&・]/).map(x => x.trim()).filter(Boolean), k = p.map(x => SHORT[x]);
  return p.length > 1 && k.every(Boolean) ? k.filter((x, i) => k.indexOf(x) === i) : [own];
}
const nameOf = k => k === 'telop' ? tr('旁白・字幕') : k[0] === 'c' ? (APP.charShort(+k.slice(1)) || '#' + k.slice(1)) : k.slice(1);
const ep = r => [r.sub || r.label, r.title].filter(Boolean).join('｜');

const CSS = `
.sl-bg{position:fixed;inset:0;z-index:96;background:rgba(10,14,28,.45)}
.sl{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:97;display:flex;flex-direction:column;width:min(820px,calc(100vw - 20px));height:min(88vh,900px);
  border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);color:var(--text);box-shadow:var(--sh-lg,0 20px 50px -20px rgba(0,0,0,.5));font-size:13.5px;line-height:1.6}
.sl h2{flex:1;min-width:0;margin:0;font-size:16px;font-weight:800;color:var(--ink)}
.sl button{font:inherit;cursor:pointer}
.sl-h{display:flex;align-items:center;gap:8px;padding:14px 16px 8px}
.sl-x{width:40px;height:40px;display:grid;place-items:center;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);color:var(--text-2)}
.sl-n{font-size:12px;color:var(--text-3)}
.sl-t{display:flex;gap:6px;padding:0 16px 8px}
.sl-b{min-height:40px;padding:0 14px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card-2);color:var(--ink);font-weight:700}
.sl-b[aria-pressed=true],.sl-b.pri{background:var(--accent-solid);border-color:transparent;color:var(--on-accent)}
.sl-b:disabled{opacity:.5;cursor:default}
.sl-f{padding:0 16px 8px;border-bottom:1px solid var(--border)}
.sl-f input[type=search]{width:100%;box-sizing:border-box;min-height:40px;padding:0 12px;border:1px solid var(--border-2);border-radius:var(--r-md);background:var(--card);color:var(--text);font:inherit;font-size:16px}
.sl-c{display:flex;flex-wrap:wrap;gap:6px;max-height:92px;overflow:auto;margin-top:8px}
.sl-c button{min-height:36px;padding:0 11px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font-size:12.5px;font-weight:700}
.sl-c button[aria-pressed=true]{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);background:color-mix(in oklab,var(--accent) 14%,var(--card))}
.sl-c i{font-style:normal;color:var(--text-3);font-weight:600}
.sl-l{flex:1;min-height:0;overflow:auto;padding:0 16px;-webkit-overflow-scrolling:touch}
.sl-e{position:sticky;top:0;margin:0;padding:8px 0 4px;background:var(--card);font-size:12px;font-weight:800;color:var(--text-2)}
.sl-r{display:flex;gap:6px;align-items:flex-start;border-bottom:1px solid var(--border)}
.sl-r label{flex:none;display:grid;place-items:center;width:40px;min-height:44px;cursor:pointer}
.sl-r input{width:18px;height:18px;accent-color:var(--accent-solid)}
.sl-r button{flex:1;min-width:0;padding:9px 0;border:0;background:none;color:var(--text);text-align:left}
.sl-r b,.sl-a b{color:var(--ink)}
.sl-a{display:block;width:100%;padding:10px 0;border:0;border-bottom:1px solid var(--border);background:none;color:var(--text);text-align:left}
.sl-a span{display:inline-block;margin:4px 10px 0 0;font-size:12.5px}
.sl-o{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));border-top:1px solid var(--border)}
.sl-o .sl-n{flex:1 1 160px}
@media (max-width:520px){.sl{width:100vw;height:100%;border:0;border-radius:0}.sl-h{padding-top:calc(12px + env(safe-area-inset-top))}}
`;

/* 目前要整理哪幾話 */
function scope() {
  const s = APP.state, rd = s.rd;
  if (rd && rd.lines) {
    const L = pack((APP.stxTrLines && APP.stxTrLines(s, rd)) || rd.lines);
    return { rows: [{ kind: rd.kind, sid: rd.sid, abn: rd.abn, sid2: rd.sid2, title: rd.title, sub: rd.sub }], own: L, name: [rd.sub, rd.title].filter(Boolean).join(' ') };
  }
  const rows = (s.stTab === 'find' && APP.st2Rows ? APP.st2Rows(s.st2Sc || '') : APP._stFindRows) || [];
  return { rows, name: '' };
}

/* 讀劇本：同時 6 個，抓不到的記下來；關掉面板就停 */
async function load(j) {
  j.run = true; j.stop = false; draw();
  const C = APP._st2C || (APP._st2C = new Map());
  const c2d = APP._c2d || await APP.dbGet('character2ds').then(x => (APP._c2d = x), () => []);
  const mobs = APP._mobs || await APP.dbGet('mobCharacters').then(x => (APP._mobs = x), () => []);
  const get = async i => {
    const r = j.rows[i], k = ck(r);
    let L = C.get(k);
    if (!L) {
      const urls = [].concat.apply([], APP.stPaths(r.kind, r).map(x => APP.stUrls(x)));
      for (const u of urls) {
        try {
          const res = await APP.fetchT(u, {}, 20000); if (!res.ok) continue;
          L = pack(APP.stParse(JSON.parse(await res.text()), { voiceBase: '' }, c2d || [], mobs || []));
          L.jp = APP.SRV !== 'jp' && /sekai-jp-assets/.test(u); break;
        } catch (e) {}
      }
      if (L && C.size < 3000) C.set(k, L);
    }
    if (L) j.got[i] = L; else j.fail.push(i);
    j.done++;
  };
  let last = 0;
  await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
    while (j.queue.length && !j.stop && S === j) {
      await get(j.queue.shift());
      if (S === j && Date.now() - last > 500) { last = Date.now(); draw(); }
    }
  }));
  j.run = false;
  if (S === j) draw();
}

/* ---------- 篩選 ---------- */
const norm = t => { try { return APP.zk(t); } catch (e) { return String(t).toLowerCase(); } };
function people(j) {
  const n = new Map();
  j.got.forEach(L => L && L.forEach(l => { whos(l).forEach(k => n.set(k, (n.get(k) || 0) + 1)); }));
  j.who.forEach(k => { if (!n.has(k)) n.set(k, 0); });
  return Array.from(n).sort((a, b) => b[1] - a[1]);
}
function lines(j) {
  const q = norm(j.q.trim()), out = [];
  j.got.forEach((L, ri) => L && L.forEach(l => {
    if (j.who.size && !whos(l).some(k => j.who.has(k))) return;
    if (q && !norm(l[3]).includes(q)) return;
    out.push({ ri, l, id: ri + ':' + l[0] });
  }));
  return out;
}
function stage(j) {
  const out = [];
  j.got.forEach((L, ri) => {
    if (!L) return;
    const by = new Map();
    L.forEach(l => { if (l[1] < 0) return; whos(l).forEach(k => { const x = by.get(k); if (x) x.n++; else by.set(k, { k, n: 1 }); }); });
    const need = Array.from(j.who).filter(k => k !== 'telop');
    if (need.every(k => by.has(k))) out.push({ ri, p: Array.from(by.values()).sort((a, b) => b.n - a.n) });
  });
  return out;
}

/* ---------- 匯出 ---------- */
const cell = v => { let s = one(v); if (/^[=+@\t]/.test(s)) s = "'" + s; return /[",]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csv = rows => '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n');
export function save(text, name, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
function picked(j) { const all = lines(j); return (j.pick.size ? all.filter(x => j.pick.has(x.id)) : all).slice(0, OUT); }
function asText(j, list) {
  let last = -1; const out = [];
  list.forEach(x => { if (x.ri !== last) { if (last >= 0) out.push(''); out.push('【' + one(ep(j.rows[x.ri])) + '】'); last = x.ri; } out.push((x.l[1] < 0 ? tr('旁白') : x.l[2]) + '：' + one(x.l[3])); });
  return out.concat('', tr('整理自 SEKAI 資源中心・劇情閱讀器')).join('\n');
}
const H = r => [tr((APP.ST_KIND || {})[r.kind] || r.kind), r.sub || r.label || '', r.title || ''];
function asCsv(j, list) {
  return csv([[tr('種類'), tr('出處'), tr('標題'), tr('第幾句'), tr('說話的人'), tr('台詞')]].concat(list.map(x => H(j.rows[x.ri]).concat([x.l[0] + 1, x.l[1] < 0 ? tr('旁白') : x.l[2], x.l[3]]))));
}
function stageCsv(j, list) {
  const n = new Map(); list.forEach(e => e.p.forEach(p => n.set(p.k, (n.get(p.k) || 0) + p.n)));
  const ks = Array.from(n).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  return csv([[tr('種類'), tr('出處'), tr('標題')].concat(ks.map(nameOf))].concat(
    list.map(e => { const m = {}; e.p.forEach(p => { m[p.k] = p.n; }); return H(j.rows[e.ri]).concat(ks.map(k => m[k] || '')); }), [[tr('合計'), '', ''].concat(ks.map(k => n.get(k)))]));
}
const toast = t => { try { APP._toast(t); } catch (e) {} };
async function copy(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
  const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; box.appendChild(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} a.remove(); return ok;
}

/* ---------- 畫面 ---------- */
const $ = q => box.querySelector(q);
function draw() {
  if (!box || !S) return;
  const j = S, line = j.tab === 'line';
  const st = [F('讀了 {0} / {1} 話', j.done, j.rows.length)];
  if (j.fail.length) st.push(F('{0} 話抓不到', j.fail.length));
  const jp = j.got.filter(L => L && L.jp).length; if (jp) st.push(F('{0} 話是日文原文', jp));
  $('.sl-s').textContent = st.join('・');
  const go = $('[data-a=go]'); go.hidden = !(j.run || j.queue.length || j.fail.length);
  go.textContent = j.run ? tr('停止') : j.queue.length ? (j.done ? tr('繼續讀') : F('讀這 {0} 話', j.rows.length)) : tr('重試抓不到的');
  box.querySelectorAll('.sl-t button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === j.tab)));
  $('.sl-q').hidden = !line;
  const ps = people(j).filter(p => line || p[0] !== 'telop'), c = $('.sl-c'), y = c.scrollTop;
  c.innerHTML = ps.map(([k, n]) => `<button type="button" data-w="${esc(k)}" aria-pressed="${j.who.has(k)}">${esc(nameOf(k))} <i>${n}</i></button>`).join('');
  c.scrollTop = y;
  const box2 = $('.sl-l'), y2 = box2.scrollTop; let html = '', sum = '';
  if (line) {
    const all = lines(j), show = all.slice(0, j.show); let last = -1;
    const ids = new Set(all.map(x => x.id)); Array.from(j.pick).forEach(i => { if (!ids.has(i)) j.pick.delete(i); });
    show.forEach(x => {
      if (x.ri !== last) { last = x.ri; html += `<p class="sl-e notranslate">${esc(ep(j.rows[x.ri]))}</p>`; }
      const nm = x.l[1] < 0 ? tr('旁白') : x.l[2], t = one(x.l[3]);
      html += `<div class="sl-r"><label><input type="checkbox" data-p="${x.id}"${j.pick.has(x.id) ? ' checked' : ''} aria-label="${esc(F('勾選這一句：{0}', t.slice(0, 40)))}"></label><button type="button" class="notranslate" data-o="${x.id}"><b>${esc(nm)}</b>：${esc(t)}</button></div>`;
    });
    if (all.length > show.length) html += `<p style="text-align:center"><button type="button" class="sl-b" data-a="more">${esc(F('再列 {0} 句', Math.min(SHOW, all.length - show.length)))}</button></p>`;
    j.n = all.length;
    sum = j.pick.size ? F('勾了 {0} 句', j.pick.size) : F('符合 {0} 句', all.length);
    if (!j.pick.size && all.length > OUT) sum += '・' + F('一次最多存 {0} 句', OUT);
  } else {
    const all = stage(j); j.n = all.length;
    html = all.slice(0, j.show).map(e => `<button type="button" class="sl-a notranslate" data-o="${e.ri}:"><b>${esc(ep(j.rows[e.ri]))}</b><br>` + e.p.map(p => `<span>${esc(nameOf(p.k))} ${p.n}</span>`).join('') + '</button>').join('');
    if (all.length > j.show) html += `<p style="text-align:center"><button type="button" class="sl-b" data-a="more">${esc(F('再列 {0} 話', Math.min(SHOW, all.length - j.show)))}</button></p>`;
    sum = F('{0} 話有出場', all.length) + '・' + tr('只算有說話的角色，數字是句數');
  }
  if (!html) html = `<p class="sl-n" style="padding:18px 0">${esc(j.run ? tr('讀取中…') : j.done ? tr('沒有符合的內容，換個角色或關鍵字試試') : tr('按上面的按鈕開始讀劇本'))}</p>`;
  box2.innerHTML = html; box2.scrollTop = y2;
  $('.sl-m').textContent = sum;
  box.querySelectorAll('[data-x]').forEach(b => { b.disabled = !j.n; b.hidden = !line && b.dataset.x !== 'csv'; });
}

function act(e) {
  const b = e.target.closest('button'); if (!b || !S) return;
  const j = S, d = b.dataset;
  if (d.a === 'x') return close();
  if (d.a === 'go') { if (j.run) j.stop = true; else { if (!j.queue.length) { j.queue = j.fail; j.done -= j.fail.length; j.fail = []; } load(j); } return; }
  if (d.a === 'more') { j.show += SHOW; return draw(); }
  if (d.t) { j.tab = d.t; j.show = SHOW; draw(); $('.sl-l').scrollTop = 0; return; }
  if (d.w) { if (j.who.has(d.w)) j.who.delete(d.w); else j.who.add(d.w); j.show = SHOW; draw(); const f = Array.from(box.querySelectorAll('.sl-c button')).find(x => x.dataset.w === d.w); if (f) f.focus(); return; }
  if (d.o) { const p = d.o.split(':'), r = j.rows[+p[0]]; close(); APP.stOpenRow(r, p[1] === '' ? null : +p[1], j.own ? null : j.rows); return; }
  if (d.x) {
    const day = new Date(), ymd = '' + day.getFullYear() + ('0' + (day.getMonth() + 1)).slice(-2) + ('0' + day.getDate()).slice(-2);
    if (j.tab === 'stage') return save(stageCsv(j, stage(j)), 'sekai-' + ymd + '-characters.csv', 'text/csv');
    const list = picked(j);
    if (d.x === 'csv') save(asCsv(j, list), 'sekai-' + ymd + '-lines.csv', 'text/csv');
    else if (d.x === 'txt') save(asText(j, list), 'sekai-' + ymd + '-lines.txt', 'text/plain');
    else copy(asText(j, list)).then(ok => toast(ok ? F('已複製 {0} 句', list.length) : tr('無法複製，請改用存檔')));
  }
}
function key(e) {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
  if (e.key !== 'Tab') return;
  const f = Array.from(box.querySelectorAll('button,input')).filter(x => !x.disabled && x.offsetParent), a = document.activeElement;
  if (e.shiftKey ? a === f[0] : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
}
function close() {
  if (!box) return;
  if (S) S.stop = true;
  const back = S && S.from; S = null; box.remove(); box = null;
  document.documentElement.style.overflow = '';
  if (back && back.isConnected) back.focus();
}

export async function open(app, from) {
  APP = app; close();
  const sc = scope();
  if (!sc.rows.length) return toast(tr('先選一期活動或縮小範圍，再整理台詞'));
  try { await APP.loadT2s(); } catch (e) {}      // 關鍵字繁簡互通
  if (box) return;
  if (!document.getElementById('sl-css')) { const st = document.createElement('style'); st.id = 'sl-css'; st.textContent = CSS; document.head.appendChild(st); }
  box = document.createElement('div');
  box.innerHTML = `<div class="sl-bg"></div><div class="sl" role="dialog" aria-modal="true" aria-labelledby="sl-ti">
<div class="sl-h"><h2 id="sl-ti">${esc(tr('整理台詞'))}</h2><button type="button" class="sl-x" data-a="x" aria-label="${esc(tr('關閉'))}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>
<div class="sl-t" style="align-items:center;flex-wrap:wrap"><button type="button" class="sl-b" data-t="line">${esc(tr('台詞'))}</button><button type="button" class="sl-b" data-t="stage">${esc(tr('角色出場'))}</button><span class="sl-n sl-s" role="status"></span><button type="button" class="sl-b" data-a="go"></button></div>
<div class="sl-f"><div class="sl-q"><input type="search" placeholder="${esc(tr('台詞裡有什麼字（可以不填）'))}" aria-label="${esc(tr('台詞裡有什麼字（可以不填）'))}"></div><div class="sl-c" role="group" aria-label="${esc(tr('說話的人'))}"></div></div>
<div class="sl-l" tabindex="-1"></div>
<div class="sl-o"><span class="sl-n sl-m" role="status"></span><button type="button" class="sl-b" data-x="copy">${esc(tr('複製'))}</button><button type="button" class="sl-b" data-x="txt">${esc(tr('存成文字檔'))}</button><button type="button" class="sl-b pri" data-x="csv">${esc(tr('存成表格（CSV）'))}</button></div></div>`;
  document.body.appendChild(box); document.documentElement.style.overflow = 'hidden';
  const j = S = { rows: sc.rows, own: !!sc.own, got: [], queue: sc.own ? [] : sc.rows.map((_, i) => i), done: 0, fail: [], run: false, stop: false, tab: 'line', q: '', who: new Set(), pick: new Set(), show: SHOW, n: 0, from };
  if (sc.own) { j.got[0] = sc.own; j.done = 1; }
  box.addEventListener('click', e => { if (e.target.className === 'sl-bg') close(); else act(e); });
  box.addEventListener('change', e => { const p = e.target.dataset && e.target.dataset.p; if (!p || !S) return; if (e.target.checked) S.pick.add(p); else S.pick.delete(p); $('.sl-m').textContent = S.pick.size ? F('勾了 {0} 句', S.pick.size) : F('符合 {0} 句', S.n); });
  let t = 0; $('input').addEventListener('input', e => { const v = e.target.value; clearTimeout(t); t = setTimeout(() => { if (S === j) { j.q = v; j.show = SHOW; draw(); } }, 180); });
  box.addEventListener('keydown', key);
  draw(); $('.sl-x').focus();
  if (!sc.own && j.rows.length <= AUTO) load(j);
}
