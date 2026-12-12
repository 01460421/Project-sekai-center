/* ---------- 後台「站內公告」分頁（js/siteann.js 在 #ann-adm 出現時才載） ----------
   新增／修改／刪除公告（Worker 的 /admin/ann、/admin/ann/del，見 worker/src/ann.js）。
   每則可以只給某個伺服器、某些介面語言看；不勾＝全部。起訖時間留空＝不限。文字最多 200 字，純文字。 */

const SRV = [['tw', '台服'], ['jp', '日服']];
const LANG = [['zh-TW', '繁體中文'], ['en', 'English'], ['ja', '日本語']];
let APP = null, HOST = null, BASE = '', ROWS = null, EDIT = null, MSG = '', BUSY = false, FAIL = false;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const z = n => String(n).padStart(2, '0');
const toLocal = ms => { if (!ms) return ''; const d = new Date(ms); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); };
const fmt = ms => (ms ? toLocal(ms).replace('T', ' ') : '不限');
async function call(path, body) {
  if (APP && APP.api) return APP.api(path, body ? { method: 'POST', body } : undefined);
  const o = body ? { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' };
  if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) o.signal = AbortSignal.timeout(20000);   // 沒有 APP.api 可用時自己加逾時，連線卡住才不會一直「儲存中…」
  const r = await fetch(BASE + path, o);
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.message || j.error)) || 'HTTP ' + r.status);
  return j;
}
async function load() {
  // 讀失敗時留著上次讀到的清單（以前清成空的，畫面寫「還沒有公告」，剛存好的那則也跟著不見）；一次都沒讀到就給「重試」
  try { const d = await call('/admin/ann'); ROWS = (d && Array.isArray(d.ann)) ? d.ann : []; FAIL = false; }
  catch (e) { FAIL = true; MSG = '讀不到公告：' + (e.message || ''); }
  draw();
}
const blank = () => ({ id: 0, text: '', link: '', level: 'info', srv: [], langs: [], start: 0, end: 0, enabled: true });

function draw() {
  if (!HOST || !HOST.isConnected) return;
  const e = EDIT || blank();
  const box = (name, list, cur) => list.map(([v, n]) => `<label class="aa-ck"><input type="checkbox" name="${name}" value="${v}"${cur.includes(v) ? ' checked' : ''}> ${n}</label>`).join('');
  const who = a => { const sv = a.srv || [], lg = a.langs || []; return [(sv.length ? sv.map(v => (SRV.find(x => x[0] === v) || [v, v])[1]).join('、') : '全部伺服器'), (lg.length ? lg.map(v => (LANG.find(x => x[0] === v) || [v, v])[1]).join('、') : '全部語言')].join(' · '); };
  const now = Date.now();
  const state = a => !a.enabled ? '停用' : a.end && a.end <= now ? '已結束' : a.start && a.start > now ? '未開始' : '顯示中';
  HOST.innerHTML = `<style>
.aa{display:flex;flex-direction:column;gap:12px;font-size:13px}.aa h3{margin:0;font-size:15px;color:var(--ink)}.aa p.n{margin:0;color:var(--text-3);font-size:12px;line-height:1.7}
.aa form{display:flex;flex-direction:column;gap:9px;padding:12px;border:1px dashed var(--border-2,var(--border));border-radius:var(--r-md);background:var(--card-2)}
.aa textarea,.aa input[type=text],.aa input[type=datetime-local],.aa select{font:inherit;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:var(--card);color:var(--text);min-height:38px;max-width:100%;box-sizing:border-box}
.aa textarea{min-height:64px;resize:vertical}.aa .row{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}.aa .row b{font-size:12px;color:var(--text-2);min-width:4em}
.aa-ck{display:inline-flex;align-items:center;gap:5px;min-height:36px;cursor:pointer}.aa button{font:inherit;font-size:12px;font-weight:800;padding:8px 14px;border-radius:var(--r-pill);border:1px solid var(--border);background:var(--card);color:var(--text-2);cursor:pointer;min-height:36px}
.aa button.p{background:var(--cta);border:0;color:#fff}.aa button.d{color:var(--bad)}
.aa ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}.aa li{padding:10px 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card)}
.aa li .t{font-weight:700;color:var(--ink);overflow-wrap:anywhere}.aa li .m{font-size:12px;color:var(--text-3);margin:3px 0 7px}.aa li .st{font-size:11px;font-weight:800;padding:1px 8px;border-radius:var(--r-pill);background:var(--card-2);margin-right:6px}
</style><div class="aa">
<h3>站內公告</h3>
<p class="n">網站頁首下方會浮一條公告。可以只給某個伺服器、某些介面語言的人看（都不勾＝全部）；訪客按 × 收起後，那台裝置不再顯示同一則。前台最多 60 秒後更新。</p>
<form>
<textarea name="text" maxlength="200" placeholder="公告內容（純文字，最多 200 字）" aria-label="公告內容">${esc(e.text)}</textarea>
<div class="row"><b>連結</b><input type="text" name="link" value="${esc(e.link)}" placeholder="https://… 或 /event/rank（選填）" aria-label="連結" style="flex:1 1 240px"></div>
<div class="row"><b>伺服器</b>${box('srv', SRV, e.srv || [])}</div>
<div class="row"><b>語言</b>${box('langs', LANG, e.langs || [])}</div>
<div class="row"><b>期間</b><input type="datetime-local" name="start" value="${toLocal(e.start)}" aria-label="開始時間">～<input type="datetime-local" name="end" value="${toLocal(e.end)}" aria-label="結束時間"></div>
<div class="row"><b>樣式</b><select name="level" aria-label="樣式"><option value="info"${e.level !== 'warn' ? ' selected' : ''}>一般</option><option value="warn"${e.level === 'warn' ? ' selected' : ''}>注意（橘色）</option></select>
<label class="aa-ck"><input type="checkbox" name="enabled"${e.enabled ? ' checked' : ''}> 啟用</label></div>
<div class="row"><button type="submit" class="p"${BUSY ? ' disabled' : ''}>${e.id ? '儲存修改' : '新增公告'}</button>${e.id ? '<button type="button" data-a="cancel">取消編輯</button>' : ''}<span role="status" style="color:var(--accent-deep);font-size:12px">${esc(MSG)}</span></div>
</form>
${ROWS == null ? (FAIL ? '<p class="n">讀不到公告。 <button type="button" data-a="reload">重試</button></p>' : '<p class="n">讀取中…</p>') : ROWS.length ? '<ul>' + ROWS.map(a => `<li><div class="t"><span class="st">${state(a)}</span>${esc(a.text)}</div><div class="m">${esc(who(a))} · ${esc(fmt(a.start))} ～ ${esc(fmt(a.end))}${a.link ? ' · 連結 ' + esc(a.link) : ''}${a.level === 'warn' ? ' · 注意' : ''}</div><div class="row"><button type="button" data-a="edit" data-id="${a.id}">編輯</button><button type="button" data-a="toggle" data-id="${a.id}">${a.enabled ? '停用' : '啟用'}</button><button type="button" class="d" data-a="del" data-id="${a.id}">刪除</button></div></li>`).join('') + '</ul>' : '<p class="n">還沒有公告。</p>'}
</div>`;
  const f = HOST.querySelector('form');
  f.addEventListener('submit', ev => {
    ev.preventDefault();
    const vals = n => [...f.querySelectorAll('input[name="' + n + '"]:checked')].map(x => x.value);
    const t = n => { const v = f.elements[n].value; return v ? new Date(v).getTime() : 0; };
    save({ id: e.id || undefined, text: f.elements.text.value, link: f.elements.link.value, level: f.elements.level.value, srv: vals('srv'), langs: vals('langs'),
      start: t('start'), end: t('end'), enabled: f.elements.enabled.checked });
  });
  HOST.querySelectorAll('button[data-a]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.a, row = (ROWS || []).find(x => x.id === +b.dataset.id);
    if (a === 'reload') { FAIL = false; MSG = ''; draw(); load(); }
    else if (a === 'cancel') { EDIT = null; MSG = ''; draw(); }
    else if (a === 'edit' && row) { EDIT = Object.assign({}, row); MSG = ''; draw(); HOST.querySelector('textarea').focus(); }
    else if (a === 'toggle' && row) save(Object.assign({}, row, { enabled: !row.enabled }), true);
    else if (a === 'del' && row && !BUSY && confirm('刪除這則公告？')) { BUSY = true; call('/admin/ann/del', { id: row.id }).then(() => { MSG = '已刪除。'; if (EDIT && EDIT.id === row.id) EDIT = null; }).catch(er => { MSG = '刪除失敗：' + (er.message || ''); }).finally(() => { BUSY = false; load(); }); }
  }));
}
function save(b, keepEdit) {
  if (BUSY) return;
  BUSY = true; MSG = '儲存中…'; draw();
  call('/admin/ann', b).then(() => { MSG = b.id ? '已儲存。' : '已新增。'; if (!keepEdit) EDIT = null; })
    .catch(er => { MSG = '儲存失敗：' + ((er && er.data && er.data.message) || er.message || ''); })
    .finally(() => { BUSY = false; load(); });
}

export function mount(app, host, base) {
  APP = app; HOST = host; BASE = base || 'https://games.project-sekai-center.com';
  draw(); load();
}
