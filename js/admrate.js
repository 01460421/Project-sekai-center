/* ---------- 後台「滿意度」分頁（js/rate.js 看到 #rt-adm 才載這支） ----------
   資料來自 Worker 的 GET /rate/stats（worker/src/rate.js，權限同後台其他分頁）。畫在 templates/admin-page.html 的 #rt-adm 裡：
     · 近 30 天／近 90 天／全部：平均星數與份數
     · 1～5 星分布（近 90 天）：橫條，數字與比例直接標在旁邊
     · 每週平均（最近 12 週）：折線（縱軸固定 1～5 星，沒人評的週斷開），每點有提示；下面附表格檢視
     · 最喜歡／最想改進（近 90 天）：各區塊被勾的次數，多的在上
     · 平台分布、留言（新的在前，「載入更多」往前翻）
   只用 CSS 變數上色（--accent-solid、--text…），淺色／深色主題與各版本外觀都跟著站上走。 */

let APP = null, BOX = null, LABELS = {};
const S = { data: null, comments: [], more: false, busy: false, err: '' };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fill = (s, ...a) => String(s).replace(/\{(\d)\}/g, (m, i) => (a[+i] != null ? a[+i] : m));
const z = n => String(n).padStart(2, '0');
const md = ms => { const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
const fmt = ms => { const d = new Date(ms); return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); };
const avgS = v => (v == null ? '—' : Number(v).toFixed(2));
/* 畫面上的字（樣板字串裡只放 ${T.x}，tools/i18n-strings.mjs 才抓得到一條一條的原文） */
const T = {
  h: '網站滿意度', reload: '重新整理', note: '使用者在網站上按「給網站評分」或自動詢問的小卡送來的。同一個人 30 天內再評只算最新那一次。',
  loading: '載入中…', none: '還沒有資料。', noWeek: '最近幾週還沒有評分。', chart: '每週平均星數折線圖（下排數字是份數）', table: '表格檢視',
  wk: '週（週一起）', avg: '平均', n: '份數', d30: '近 30 天', d90: '近 90 天', all: '全部', dist: '星數分布', trend: '每週平均',
  lk: '最喜歡', im: '最想改進', multi: '近 90 天，可複選', plat: '平台', cm: '留言', noCm: '還沒有留言。', more: '載入更多',
};
const PLAT = { phone: '手機', tablet: '平板', desktop: '電腦', pwa: '主畫面 App', twa: 'Android App', unknown: '未知' };
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.9l2.75 5.72 6.3.78-4.62 4.36 1.16 6.24L12 16.95 6.41 20l1.16-6.24L2.95 9.4l6.3-.78z"/></svg>';

const CSS = `
#rt-adm .ra-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px}
#rt-adm .ra-h b{font-size:14px;font-weight:800;color:var(--ink);margin-right:auto}
#rt-adm .ra-note{font-size:12px;color:var(--text-3);line-height:1.7;margin-bottom:10px}
#rt-adm .ra-bad{color:var(--bad,#d33);font-size:12px;margin:6px 0}
#rt-adm .ra-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:9px;margin-bottom:14px}
#rt-adm .ra-tile{border:1px solid var(--border);border-radius:var(--r-md,12px);padding:10px 12px;background:var(--card-2)}
#rt-adm .ra-tile small{display:block;font-size:11.5px;color:var(--text-3);font-weight:700}
#rt-adm .ra-tile .v{display:flex;align-items:center;gap:6px;font:800 24px/1.2 var(--font-num,inherit);color:var(--ink);margin:3px 0 1px;font-variant-numeric:tabular-nums}
#rt-adm .ra-tile .v svg{width:20px;height:20px;fill:var(--accent-solid,#0b8fa3)}
#rt-adm .ra-tile span{font-size:12px;color:var(--text-2)}
#rt-adm .ra-sec{font-size:13px;font-weight:800;color:var(--ink);margin:16px 0 8px}
#rt-adm .ra-sec small{font-weight:600;color:var(--text-3);margin-left:6px;font-size:11.5px}
#rt-adm .ra-bars{display:grid;grid-template-columns:max-content 1fr max-content;gap:6px 10px;align-items:center;font-size:12px}
#rt-adm .ra-bars .k{color:var(--text-2);font-weight:700;white-space:nowrap}
#rt-adm .ra-bars .t{height:12px;border-radius:0 4px 4px 0;background:var(--bg-soft,var(--card-2));overflow:hidden}
#rt-adm .ra-bars .t i{display:block;height:100%;min-width:2px;border-radius:0 4px 4px 0;background:var(--accent-solid,#0b8fa3)}
#rt-adm .ra-bars .t i.z{min-width:0}
#rt-adm .ra-bars .n{color:var(--text);font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
#rt-adm .ra-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:4px 24px}
#rt-adm .ra-chart{width:100%;height:auto;display:block;overflow:hidden}
#rt-adm .ra-chart .g{stroke:var(--border);stroke-width:1}
#rt-adm .ra-chart .ax{fill:var(--text-3);font-size:11px}
#rt-adm .ra-chart .ln{fill:none;stroke:var(--accent-solid,#0b8fa3);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
#rt-adm .ra-chart .dot{fill:var(--accent-solid,#0b8fa3);stroke:var(--card);stroke-width:2}
#rt-adm .ra-chart .hit{fill:transparent;cursor:default}
#rt-adm .ra-chart .hit:hover+.dot,#rt-adm .ra-chart .hit:focus+.dot{r:6}
#rt-adm .ra-chart .cnt{fill:var(--text-3);font-size:10px}
#rt-adm details{margin-top:6px;font-size:12px}
#rt-adm summary{cursor:pointer;color:var(--accent-deep,var(--accent));font-weight:700;min-height:32px;display:flex;align-items:center}
#rt-adm table{border-collapse:collapse;font-size:12px;margin-top:4px}
#rt-adm th,#rt-adm td{padding:4px 10px;border-bottom:1px solid var(--border);text-align:right;font-variant-numeric:tabular-nums}
#rt-adm th:first-child,#rt-adm td:first-child{text-align:left}
#rt-adm .ra-plat{display:flex;flex-wrap:wrap;gap:6px}
#rt-adm .ra-tag{display:inline-block;padding:1px 8px;border-radius:var(--r-pill);background:var(--card-2);border:1px solid var(--border);color:var(--text-2);font-size:11.5px;font-weight:700}
#rt-adm .ra-tag.lk{border-color:color-mix(in oklab,var(--accent-solid,#0b8fa3) 45%,var(--border))}
#rt-adm .ra-c{padding:10px 2px;border-top:1px solid var(--border)}
#rt-adm .ra-cm{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;font-size:11.5px;color:var(--text-3)}
#rt-adm .ra-st{display:inline-flex;align-items:center;gap:3px;font-weight:800;color:var(--ink);font-variant-numeric:tabular-nums}
#rt-adm .ra-st svg{width:13px;height:13px;fill:var(--accent-solid,#0b8fa3)}
#rt-adm .ra-ct{white-space:pre-wrap;word-break:break-word;font-size:13.5px;line-height:1.7;color:var(--text);margin:4px 0}
#rt-adm .ra-tags{display:flex;flex-wrap:wrap;gap:4px}
#rt-adm .ra-empty{padding:10px 2px;font-size:13px;color:var(--text-3)}
`;

async function get(path) {
  if (APP && APP.api) return APP.api(path);
  const r = await fetch('https://games.project-sekai-center.com' + path, { credentials: 'include' });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j && (j.message || j.error)) || 'HTTP ' + r.status);
  return j;
}
async function load(more) {
  if (!BOX || S.busy) return;
  const keep = more ? null : [S.data, S.comments, S.more];
  S.busy = true; S.err = ''; if (!more) { S.data = null; S.comments = []; } render();
  try {
    const last = more && S.comments.length ? S.comments[S.comments.length - 1].id : 0;
    const j = await get('/rate/stats?limit=20' + (last ? '&before=' + last : ''));
    if (!j || !j.d30 || !j.d90 || !j.all) throw new Error('格式不對');   // render 會讀 d90.dist、all.avg：缺了要當成讀取失敗，不能讓畫面丟錯
    if (!more) S.data = j;
    S.comments = (more ? S.comments : []).concat(j.comments || []); S.more = !!j.more;
  } catch (e) {
    S.err = (e && e.message) || '載入失敗';
    if (keep && keep[0]) { S.data = keep[0]; S.comments = keep[1]; S.more = keep[2]; }   // 重新整理失敗：放回上一次的結果（以前整頁只剩一行錯誤訊息）
  }
  S.busy = false; render();
}

const tile = (t, w) => `<div class="ra-tile"><small>${esc(t)}</small><div class="v">${STAR}<span>${avgS(w.avg)}</span></div><span>${esc(fill('{0} 份', w.n))}</span></div>`;
function bars(rows, total) {
  if (!total) return `<div class="ra-empty">${T.none}</div>`;
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<div class="ra-bars">${rows.map(([k, n]) => {
    const p = Math.round(n / total * 100);
    return `<span class="k">${esc(k)}</span><span class="t" title="${esc(k)}：${n}（${p}%）"><i class="${n ? '' : 'z'}" style="width:${(n / max * 100).toFixed(1)}%"></i></span><span class="n">${n}（${p}%）</span>`;
  }).join('')}</div>`;
}
/* 每週平均：縱軸固定 1～5 星（不從 0 開始會誇大差距，但 0 星不存在；固定範圍讓各週可以比），沒人評的週斷開 */
function trend(weeks) {
  if (!weeks.some(w => w.n)) return `<div class="ra-empty">${T.noWeek}</div>`;
  // 寬度照容器實際寬度畫（不靠 viewBox 縮放），手機上的字才不會被縮到看不清楚
  const W = Math.max(280, Math.round((BOX && BOX.clientWidth) || 640)), H = 190, L = 30, R = 22, TP = 12, B = 34, n = weeks.length;
  const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
  const y = v => TP + (5 - v) / 4 * (H - TP - B);
  let path = '', pen = false;
  weeks.forEach((w, i) => { if (w.avg == null) { pen = false; return; } path += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(w.avg).toFixed(1); pen = true; });
  const grid = [1, 2, 3, 4, 5].map(v => `<line class="g" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const step = Math.ceil(n / Math.max(2, Math.floor((W - L - R) / 56)));   // 日期標籤至少隔 56px
  const xl = weeks.map((w, i) => (i % step === 0 || i === n - 1) ? `<text class="ax" x="${x(i)}" y="${H - 16}" text-anchor="middle">${md(w.start)}</text>` : '').join('');
  const cnt = weeks.map((w, i) => `<text class="cnt" x="${x(i)}" y="${H - 3}" text-anchor="middle">${w.n || ''}</text>`).join('');
  const dots = weeks.map((w, i) => w.avg == null ? '' : `<circle class="hit" cx="${x(i)}" cy="${y(w.avg)}" r="14" tabindex="0"><title>${esc(fill('{0} 那週：平均 {1}（{2} 份）', md(w.start), avgS(w.avg), w.n))}</title></circle><circle class="dot" cx="${x(i)}" cy="${y(w.avg)}" r="4.5"/>`).join('');
  const rows = weeks.slice().reverse().map(w => `<tr><td>${md(w.start)}</td><td>${avgS(w.avg)}</td><td>${w.n}</td></tr>`).join('');
  return `<svg class="ra-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T.chart}">${grid}${path ? `<path class="ln" d="${path}"/>` : ''}${dots}${xl}${cnt}</svg>
    <details><summary>${T.table}</summary><table><thead><tr><th>${T.wk}</th><th>${T.avg}</th><th>${T.n}</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}
function areaBars(obj, keys) {
  const rows = keys.map(k => [LABELS[k] || k, +obj[k] || 0]).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((a, r) => a + r[1], 0);
  return bars(rows, total);
}
/* 使用者勾了「附上目前頁面狀態」：網址（可以直接點開重現）、設定與畫面尺寸 */
function stLine(st) {
  if (!st || typeof st !== 'object') return '';
  const qs = st.q ? Object.keys(st.q).map(k => encodeURIComponent(k) + '=' + encodeURIComponent(st.q[k])).join('&') : '';
  const url = st.path ? location.origin + st.path + (qs ? '?' + qs : '') : '';
  const bits = [st.srv === 'jp' ? '日服' : st.srv ? '台服' : '', st.lang, st.theme, st.skin, st.vw ? st.vw + '×' + st.vh : '', st.dpr ? '@' + st.dpr + 'x' : '', st.sw ? fill('螢幕 {0}', st.sw + '×' + st.sh) : '', st.pwa ? 'PWA' : '', st.ver ? 'v' + st.ver : ''].filter(Boolean);
  return `<div class="ra-cm" style="margin-top:4px">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" translate="no" style="overflow-wrap:anywhere">${esc(st.path + (qs ? '?' + qs : ''))}</a>` : ''}<span translate="no">${esc(bits.join(' · '))}</span></div>`;
}
function comment(c) {
  const tag = (k, cls) => `<span class="ra-tag ${cls}">${esc(LABELS[k] || k)}</span>`;
  const lk = (c.likes || []).map(k => tag(k, 'lk')).join(''), im = (c.improves || []).map(k => tag(k, '')).join('');
  return `<div class="ra-c"><div class="ra-cm"><span class="ra-st" aria-label="${esc(fill('{0} 顆星', c.stars))}">${STAR}${c.stars}</span><span>${esc(fmt(c.at))}</span>${c.page ? `<span translate="no">${esc(c.page)}</span>` : ''}${c.plat ? `<span>${esc(PLAT[c.plat] || c.plat)}</span>` : ''}${c.lang ? `<span translate="no">${esc(c.lang)}</span>` : ''}</div>
    <div class="ra-ct" translate="no">${esc(c.comment)}</div>${stLine(c.st)}
    ${lk ? `<div class="ra-tags"><span class="ra-cm">${T.lk}</span>${lk}</div>` : ''}${im ? `<div class="ra-tags" style="margin-top:3px"><span class="ra-cm">${T.im}</span>${im}</div>` : ''}</div>`;
}
function render() {
  if (!BOX || !BOX.isConnected) return;
  const d = S.data;
  const head = `<div class="ra-h"><b>${T.h}</b><button type="button" class="set-btn adm-ghost" data-ra="reload">${T.reload}</button></div>
    <div class="ra-note">${T.note}</div>
    ${S.err ? `<div class="ra-bad">${esc(S.err)}</div>` : ''}`;
  if (!d) { BOX.innerHTML = head + (S.busy ? `<div class="ra-empty" role="status">${T.loading}</div>` : ''); return; }
  const keys = d.areas || Object.keys(d.likes || {});
  const platRows = Object.keys(d.plat || {}).sort((a, b) => d.plat[b] - d.plat[a]).map(k => `<span class="ra-tag">${esc(PLAT[k] || k)} ${d.plat[k]}</span>`).join('');
  BOX.innerHTML = head + `<div class="ra-tiles">${tile(T.d30, d.d30)}${tile(T.d90, d.d90)}${tile(T.all, d.all)}</div>
    <div class="ra-sec">${T.dist}<small>${T.d90}</small></div>${bars([5, 4, 3, 2, 1].map(s => [fill('{0} 星', s), (d.d90.dist || [])[s - 1] || 0]), d.d90.n)}
    <div class="ra-sec">${T.trend}<small>${esc(fill('最近 {0} 週', (d.weekly || []).length))}</small></div>${trend(d.weekly || [])}
    <div class="ra-two"><div><div class="ra-sec">${T.lk}<small>${T.multi}</small></div>${areaBars(d.likes || {}, keys)}</div>
      <div><div class="ra-sec">${T.im}<small>${T.multi}</small></div>${areaBars(d.improves || {}, keys)}</div></div>
    <div class="ra-sec">${T.plat}<small>${T.d90}</small></div>${platRows ? `<div class="ra-plat">${platRows}</div>` : `<div class="ra-empty">${T.none}</div>`}
    <div class="ra-sec">${T.cm}<small>${esc(fill('共 {0} 則', d.comments_total || 0))}</small></div>
    <div>${S.comments.length ? S.comments.map(comment).join('') : `<div class="ra-empty">${T.noCm}</div>`}</div>
    ${S.more ? `<div style="margin-top:10px"><button type="button" class="set-btn" data-ra="more"${S.busy ? ' disabled' : ''}>${T.more}</button></div>` : ''}`;
}
function onClick(e) {
  if (!BOX || !BOX.isConnected) return;
  const t = e.target;
  // 後台頁頂的「重新整理」（主程式的 onDashReload 在這個分頁沒有事做）
  if (t.closest && t.closest('.adm-ghost') && !BOX.contains(t)) { setTimeout(() => load(), 0); return; }
  const b = t.closest && t.closest('[data-ra]'); if (!b || !BOX.contains(b)) return;
  if (b.dataset.ra === 'reload') load();
  else if (b.dataset.ra === 'more') load(true);
}

/* js/rate.js 每次看到新的 #rt-adm（換回這個分頁）就呼叫：先畫上次的結果，沒有就載入 */
export function mount(box, app, areas) {
  APP = app || APP;
  if (Array.isArray(areas)) LABELS = Object.fromEntries(areas);
  if (!document.getElementById('ra-css')) {
    const st = document.createElement('style'); st.id = 'ra-css'; st.textContent = CSS; document.head.appendChild(st);
    document.addEventListener('click', onClick);
  }
  BOX = box;
  if (S.data && !S.busy) render(); else if (!S.busy) load(); else render();
}
