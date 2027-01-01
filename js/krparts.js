/* ---------- 練歌房：對唱分部（js/karaoke.js 在「這個演唱版本有 2 位以上歌手」時才載入） ----------
   每句歌詞依演唱角色上色（角色代表色；多人同唱的句子是分段的彩色直條），使用者選「我唱誰」之後：
   自己的句子高亮、其他人的句子變淡，唱歌評分（js/ktvscore.js）只算自己的句子（其他句不計分、也不算 Miss）。
   分部資料（遊戲歌詞本身沒有分部）：優先順序 自己標的 > Sekaipedia 的標註（js/krsp.js 對齊後每句帶 p）> AI 推測。
   - AI 推測：Worker 的 /lyrics/parts（worker/src/lyrics.js 的 handleParts）讓 Gemini 邊聽遊戲版音檔、依這個版本的歌手清單標每句是誰唱的，
     聽不出來或大家一起唱的句子回空陣列＝「全員」，不硬猜。打開歌只用 peek=1 查快取（不叫 AI），使用者按「AI 標分部」才真的叫，結果大家共用。
   - 自己標：「編輯分部」→ 選角色（可多選）→ 點歌詞套用；存在這台瀏覽器（localStorage），蓋過 AI 的結果，可以匯出成 JSON 或重設。
   - 兩者都沒有的句子＝「全員」：誰選了誰都算自己的句子（照常計分、不變淡）。
   用法：const m = await import(...); const p = m.createParts({ host, box, tr, api, names, onChange });
     p.set({ key, abn, chars, lines, title })（null＝收起來）；p.decorate()（歌詞重畫後再上色）；p.sub(i, 字幕元素)；
     p.mine(i)：第 i 句算不算我的；p.click(i)：編輯中點了第 i 句（回 true＝已處理，不要跳播放位置）；p.dispose() */

/* 角色代表色（跟 js/app.js 的 CHARA_COLOR 同一套） */
export const COLOR = { 1: '#33aaee', 2: '#ffdd44', 3: '#ee6666', 4: '#bbdd22', 5: '#ffccaa', 6: '#99ccff', 7: '#ffaacc', 8: '#99eedd', 9: '#ff6699', 10: '#00bbdd', 11: '#ff7722', 12: '#0077dd', 13: '#ffbb00', 14: '#ff66bb', 15: '#33dd99', 16: '#bb88ee', 17: '#bb6688', 18: '#8888cc', 19: '#ccaa88', 20: '#ddaacc', 21: '#33ccbb', 22: '#ffcc11', 23: '#ffee11', 24: '#ffbbcc', 25: '#dd4444', 26: '#3366cc' };
const KEY = 'sekai-kr-parts', MAXK = 60;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/* 歌詞內容的雜湊（FNV-1a，跟 worker 的 textHash 同一套） */
export const textHash = texts => { let h = 0x811c9dc5; const s = texts.join('\n'); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
/* 一句的直條顏色：一位＝單色；多位＝由上往下分段 */
export const barOf = ids => ids.length === 1 ? COLOR[ids[0]] || '#888'
  : 'linear-gradient(180deg,' + ids.map((id, k) => `${COLOR[id] || '#888'} ${(k * 100 / ids.length).toFixed(1)}% ${((k + 1) * 100 / ids.length).toFixed(1)}%`).join(',') + ')';
/* AI 的結果（每句附時間與原文）對回目前的歌詞：同一句原文、時間差 2 秒內的取最近的；對不上的句子沒有分部（＝全員） */
export function mapAi(parts, lines) {
  return lines.map(l => {
    let best = null, bd = 2.01;
    for (const p of parts || []) if (p && p.text === l.text) { const d = Math.abs((+p.t || 0) - (+l.t || 0)); if (d < bd) { bd = d; best = p; } }
    return best && Array.isArray(best.s) ? best.s.slice() : null;
  });
}
const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const SPARK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8Z"/><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z"/></svg>';

const CSS = `
.kr-parts[hidden]{display:none}
/* 外框不能叫 .kp：karaoke.js 的逐字填色用 .kp 標在字幕上（撞名會把字幕變成 grid） */
.kp-box{display:grid;gap:8px;padding:10px 12px;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);font-size:12px;color:var(--text-2)}
.kp-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kp-l{font-weight:800;color:var(--text-2);min-width:36px}
.kp-chip,.kp-btn{display:inline-flex;align-items:center;gap:6px;min-height:34px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font-weight:700;font-size:12px;font-family:inherit;cursor:pointer;max-width:100%}
.kp-chip i{width:10px;height:10px;border-radius:50%;flex:none;background:var(--c,#888);box-shadow:0 0 0 1px rgba(0,0,0,.12)}
.kp-chip.on{border-color:var(--c,#888);background:color-mix(in oklab,var(--c,#888) 22%,var(--card));color:var(--ink)}
.kp-chip.all i{background:conic-gradient(#33aaee,#ff6699,#33dd99,#ffbb00,#33aaee)}
.kp-btn svg{width:14px;height:14px;flex:none}
.kp-btn.on{background:color-mix(in oklab,var(--accent,#0b8fa3) 16%,var(--card));border-color:color-mix(in oklab,var(--accent,#0b8fa3) 50%,var(--border));color:var(--ink)}
.kp-btn:disabled{opacity:.5;cursor:default}
.kp-info{line-height:1.6;color:var(--text-3)}
.kp-edit{display:grid;gap:6px;padding:8px 10px;border:1px dashed var(--border);border-radius:var(--r-md,12px)}
.kr-lyrics.kp-on .kr-ln:not(.gap){position:relative;padding-left:18px}
.kr-lyrics.kp-on .kr-ln.kp-has::before{content:"";position:absolute;left:5px;top:7px;bottom:7px;width:4px;border-radius:2px;background:var(--kp-c)}
.kr-lyrics.kp-on .kr-ln.kp-me::before{width:6px;left:4px}
.kr-lyrics.kp-on .kr-ln.kp-me{background:color-mix(in oklab,var(--kp-t,var(--accent,#0b8fa3)) 9%,transparent)}
.kr-lyrics.kp-on .kr-ln.kp-other{opacity:.32}
.kr-lyrics.kp-on .kr-ln.kp-other.cur{opacity:.6}
.kr-lyrics.kp-ed .kr-ln:not(.gap){outline:1px dashed color-mix(in oklab,var(--accent,#0b8fa3) 45%,transparent);outline-offset:-2px;cursor:copy}
.kr-sub .kp-s{order:0;display:flex;flex-wrap:wrap;justify-content:inherit;gap:4px 10px;font-size:calc(clamp(10px,1.4vw,14px) * var(--kr-sfs,1));font-weight:700;margin-bottom:4px;opacity:.9}
.kr-sub .kp-s span{display:inline-flex;align-items:center;gap:4px}
.kr-sub .kp-s i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.kr-sub.kp-other .o,.kr-sub.kp-other .r{opacity:.45}
/* 手機：分部面板精簡（角色自動換行、不用左右滑），放在歌詞框下面（karaoke.js）；說明平常只寫來源，按「編輯分部」才展開 */
@media (max-width:860px){
  .kp-box{gap:6px;padding:8px 10px}
  .kp-box>.kp-row:first-child{flex-wrap:wrap;gap:6px}
  .kp-box>.kp-row:first-child>*{flex:none}
}`;

export function createParts(o) {
  const tr = o.tr || (x => x), host = o.host;
  if (!document.getElementById('kp-css')) { const st = document.createElement('style'); st.id = 'kp-css'; st.textContent = CSS; document.head.appendChild(st); }
  let cx = null, sig = '', ai = null, spP = null, man = {}, sel = new Set(), edit = false, brush = new Set(), busy = false, note = '', tok = 0, disposed = false;
  const name = id => (o.names && o.names[id]) || ('#' + id);
  const lk = i => i + '|' + ((cx && cx.lines[i] && cx.lines[i].text) || '');
  /* ---- localStorage：{ m: { 歌詞來源鍵: { at, p: { "行號|原文": [角色…] } } }, s: { 歌詞來源鍵: [我唱的角色…] } } ---- */
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } };
  const save = () => {
    if (!cx) return;
    try {
      const d = load(); d.m = d.m || {}; d.s = d.s || {};
      if (Object.keys(man).length) d.m[cx.key] = { at: Date.now(), p: man }; else delete d.m[cx.key];
      if (sel.size) d.s[cx.key] = [...sel]; else delete d.s[cx.key];
      const ks = Object.keys(d.m).sort((a, b) => (d.m[b].at || 0) - (d.m[a].at || 0)); ks.slice(MAXK).forEach(k => delete d.m[k]);
      const ss = Object.keys(d.s); if (ss.length > MAXK * 2) ss.slice(0, ss.length - MAXK * 2).forEach(k => delete d.s[k]);
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch (e) {}
  };
  /* 第 i 句是誰唱的：自己標的 > AI 推測；null 或 []＝全員 */
  const partOf = i => { const k = lk(i); if (Object.prototype.hasOwnProperty.call(man, k)) return man[k]; if (spP) return spP[i] || null; return ai ? ai[i] : null; };
  const solo = ids => !!(ids && ids.length && cx && ids.length < cx.chars.length);
  const mine = i => { if (!cx || !sel.size) return true; const ids = partOf(i); return !solo(ids) || ids.some(x => sel.has(x)); };

  /* ---- 面板 ---- */
  const chip = (id, on, attr) => `<button type="button" class="kp-chip${on ? ' on' : ''}" ${attr}="${id}" aria-pressed="${on ? 'true' : 'false'}" style="--c:${COLOR[id] || '#888'}"><i></i>${esc(name(id))}</button>`;
  const info = () => {
    if (note) return esc(note);
    const n = cx.lines.length, mk = cx.lines.filter((l, i) => l.text && Object.prototype.hasOwnProperty.call(man, lk(i))).length;
    const known = cx.lines.filter((l, i) => l.text && solo(partOf(i))).length;
    let s;
    if (!edit) return esc(spP ? tr('分部：Sekaipedia') : ai ? tr('分部：AI 推測') : mk ? tr('分部：自己標的') : tr('還沒有分部資料'));
    if (spP) s = tr('分部：Sekaipedia 的標註；有錯可以按「編輯分部」改') + (mk ? '・' + tr('你自己改了 {0} 句').replace('{0}', mk) : '');
    else if (ai && mk) s = tr('分部：AI 推測，加上你自己改的 {0} 句').replace('{0}', mk);
    else if (ai) s = tr('分部：AI 聽歌推測，可能有誤；有錯可以按「編輯分部」改');
    else if (mk) s = tr('分部：你自己標的 {0} 句（存在這台瀏覽器）').replace('{0}', mk);
    else s = tr('還沒有分部資料，每句都當作全員；可以按「編輯分部」自己標');
    if (spP || ai || mk) s += '・' + tr('沒標到的 {0} 句當作全員').replace('{0}', n - known);
    return esc(s);
  };
  const render = () => {
    if (!cx) { host.hidden = true; host.innerHTML = ''; return; }
    const canAi = !!(o.api && cx.abn && !ai && !spP);   // 有 Sekaipedia 的分部就不必叫 AI
    host.innerHTML = `<div class="kp-box" role="group" aria-label="${esc(tr('對唱分部'))}">
      <div class="kp-row"><span class="kp-l">${esc(tr('我唱'))}</span>${cx.chars.map(id => chip(id, sel.has(id), 'data-me')).join('')}
        <button type="button" class="kp-chip all${sel.size ? '' : ' on'}" data-me="0" aria-pressed="${sel.size ? 'false' : 'true'}"><i></i>${esc(tr('全部都唱'))}</button>
        <button type="button" class="kp-btn${edit ? ' on' : ''}" data-a="edit" aria-pressed="${edit ? 'true' : 'false'}">${PEN}${esc(tr('編輯分部'))}</button>
        ${canAi ? `<button type="button" class="kp-btn" data-a="ai"${busy ? ' disabled' : ''}>${SPARK}${esc(tr('AI 標分部'))}</button>` : ''}</div>
      <div class="kp-info" role="status" aria-live="polite">${info()}</div>
      ${edit ? `<div class="kp-edit"><div class="kp-row"><span class="kp-l">${esc(tr('標成'))}</span>${cx.chars.map(id => chip(id, brush.has(id), 'data-br')).join('')}
          <button type="button" class="kp-chip all${brush.size ? '' : ' on'}" data-br="0" aria-pressed="${brush.size ? 'false' : 'true'}"><i></i>${esc(tr('全員'))}</button></div>
        <div class="kp-info">${esc(tr('先選角色（可以多選＝合唱），再點歌詞套用；選「全員」再點＝清掉這句的分部。'))}</div>
        <div class="kp-row"><button type="button" class="kp-btn" data-a="export">${esc(tr('匯出分部'))}</button><button type="button" class="kp-btn" data-a="reset">${esc(tr('重設我標的'))}</button><button type="button" class="kp-btn" data-a="done">${esc(tr('完成'))}</button></div></div>` : ''}
    </div>`;
    host.hidden = false;
  };
  const changed = () => { render(); api.decorate(); if (o.onChange) o.onChange(); };
  host.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || !cx) return;
    if (b.dataset.me != null) { const id = +b.dataset.me; if (!id) sel.clear(); else if (sel.has(id)) sel.delete(id); else sel.add(id); note = ''; save(); changed(); return; }
    if (b.dataset.br != null) { const id = +b.dataset.br; if (!id) brush.clear(); else if (brush.has(id)) brush.delete(id); else brush.add(id); render(); return; }
    const a = b.dataset.a;
    if (a === 'edit' || a === 'done') { edit = a === 'edit' ? !edit : false; note = ''; changed(); }
    else if (a === 'reset') { man = {}; note = tr('已重設，換回 AI 推測（沒有的話就是全員）'); save(); changed(); }
    else if (a === 'export') exportJson();
    else if (a === 'ai') askAi();
  });
  const exportJson = () => {
    const singers = i => { const ids = partOf(i); return solo(ids) ? ids.map(name) : [tr('全員')]; };
    const data = { title: cx.title || '', source: cx.key, singers: cx.chars.map(id => ({ id, name: name(id) })),
      lines: cx.lines.map((l, i) => l.text ? { t: l.t, text: l.text, singers: singers(i), by: Object.prototype.hasOwnProperty.call(man, lk(i)) ? 'me' : spP && spP[i] ? 'sekaipedia' : ai && ai[i] ? 'ai' : '' } : null).filter(Boolean) };
    try {
      const u = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), el = document.createElement('a');
      el.href = u; el.download = 'sekai-parts-' + String(cx.key).replace(/[^\w-]+/g, '_').slice(0, 40) + '.json'; document.body.appendChild(el); el.click(); el.remove();
      setTimeout(() => URL.revokeObjectURL(u), 4000);
    } catch (e) {}
  };
  /* fetch 的逾時：以前連線卡住時 busy 一直是 true，「AI 標分部」按鈕到換歌前都不能再按 */
  const tmo = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
  const url = peek => o.api + '/lyrics/parts?abn=' + encodeURIComponent(cx.abn) + '&who=' + cx.chars.join(',') + (peek ? '&peek=1' : '');
  const useAi = d => { if (d && Array.isArray(d.parts) && d.parts.length) { ai = mapAi(d.parts, cx.lines); return true; } return false; };
  /* 打開歌：只查快取（peek），沒有就顯示「AI 標分部」按鈕，不會自己叫 AI */
  const peek = async () => {
    if (!o.api || !cx.abn) return;
    const my = tok;
    try { const r = await fetch(url(true), tmo(15000)); const d = r.ok ? await r.json() : null; if (my !== tok || disposed) return; if (useAi(d)) changed(); } catch (e) {}
  };
  const askAi = async () => {
    if (busy || !cx.abn) return;
    const my = tok; busy = true; note = tr('AI 正在聽歌標分部…（第一次約 30～90 秒，之後大家共用）'); render();
    let d = {}, r = null;
    try { r = await fetch(url(false), tmo(210000)); d = (await r.json().catch(() => null)) || {}; } catch (e) { r = null; }
    if (my !== tok || disposed) return;
    busy = false;
    if (r && r.ok && useAi(d)) note = '';
    else note = d.error === 'cap_day' || d.error === 'cap_ip' ? tr('今天的 AI 標分部額度用完了，可以先自己標') : d.error === 'no_lyrics' ? tr('要先有 AI 辨識的歌詞才能標分部') : tr('AI 標分部沒成功，等一下再試，或自己標');
    changed();
  };

  const api = {
    /* 換歌詞／換版本：同一份（來源鍵＋歌詞內容一樣）就不重來 */
    set(c) {
      if (disposed) return;
      if (!c || !c.chars || c.chars.length < 2 || !c.lines || !c.lines.length) { if (cx) { cx = null; sig = ''; tok++; edit = false; render(); api.decorate(); } return; }
      const s = c.key + '|' + textHash(c.lines.map(l => l.text));
      if (s === sig) { cx.lines = c.lines; return; }
      sig = s; tok++; cx = Object.assign({}, c, { chars: c.chars.slice().sort((a, b) => a - b) });
      const d = load(); man = (d.m && d.m[cx.key] && d.m[cx.key].p) || {};
      sel = new Set(((d.s && d.s[cx.key]) || []).filter(id => cx.chars.includes(id)));
      ai = null; note = ''; busy = false; brush = new Set();
      spP = c.sp && c.sp.some(x => x && x.length) ? c.sp.map(x => (x && x.length ? x : null)) : null;
      render(); api.decorate(); if (!spP && !c.noPeek) peek();
    },
    decorate() {
      const box = o.box; if (!box) return;
      box.classList.toggle('kp-on', !!cx); box.classList.toggle('kp-ed', !!(cx && edit));
      box.querySelectorAll('.kr-ln[data-i]').forEach(el => {
        el.classList.remove('kp-has', 'kp-me', 'kp-other'); el.style.removeProperty('--kp-c'); el.style.removeProperty('--kp-t'); el.removeAttribute('title');
        if (!cx || el.classList.contains('gap')) return;
        const i = +el.dataset.i, ids = partOf(i);
        if (solo(ids)) { el.classList.add('kp-has'); el.style.setProperty('--kp-c', barOf(ids)); el.style.setProperty('--kp-t', COLOR[ids[0]] || '#888'); el.title = ids.map(name).join('、'); }
        if (sel.size) el.classList.add(mine(i) ? 'kp-me' : 'kp-other');
      });
    },
    /* 畫面字幕：這句是誰唱的（色點＋名字）；不是我的句子變淡 */
    sub(i, el) {
      if (!el) return;
      let p = el.querySelector('.kp-s');
      const ids = cx && i >= 0 ? partOf(i) : null;
      if (!solo(ids)) { if (p) p.textContent = ''; el.classList.remove('kp-other'); return; }
      if (!p) { p = document.createElement('div'); p.className = 'kp-s'; el.insertBefore(p, el.firstChild); }
      p.innerHTML = ids.map(id => `<span style="--c:${COLOR[id] || '#888'}"><i></i>${esc(name(id))}</span>`).join('');
      el.classList.toggle('kp-other', !mine(i));
    },
    mine,
    click(i) {
      if (!cx || !edit || !cx.lines[i] || !cx.lines[i].text) return false;
      man[lk(i)] = [...brush].sort((a, b) => a - b); note = ''; save(); changed();
      return true;
    },
    get active() { return !!cx; },
    dispose() { disposed = true; tok++; cx = null; host.hidden = true; host.innerHTML = ''; api.decorate(); },
  };
  return api;
}
