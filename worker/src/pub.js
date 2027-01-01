/* 公開個人頁：持卡、B30、推角，本人按「公開」才有，預設不公開。

   - 登入且沒被停權的人：
       GET  /api/pub        自己的狀態 { pub: { slug, url, parts, updated_at } | null }
       POST /api/pub        { data } 公開或更新內容（第一次公開時產生一個亂數網址，之後更新沿用同一個）
       POST /api/pub/off    取消公開：整筆刪掉，網址立刻失效；之後再公開會是新的網址
   - 任何人：
       GET /u/<slug>        給人看的頁面（伺服器端產生，含連結預覽用的 og 標籤）
       GET /u/<slug>.json   同一份資料

   內容由網站前端整理好送上來（持卡數、各稀有度、B30 的 30 首與 rating、推角），這裡只做白名單檢查：
   不認得的欄位一律丟掉、字串截長度、數字限範圍，輸出時一律跳脫。不存玩家 ID、帳號、信箱，
   名字只用本人在表單上填的顯示名稱。D1 表第一次用到時才建（同 site_rating）。 */

const MAX_BODY = 24 * 1024;
const MIN_GAP = 10;            // 兩次更新至少隔 10 秒
const DIFFS = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const nowS = () => Math.floor(Date.now() / 1000);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const int = (v, lo, hi) => { const x = Math.floor(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : null; };
const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x * 100) / 100 : null; };

let _schema = null;
function schema(db) {
  if (!_schema) {
    _schema = db.prepare(`CREATE TABLE IF NOT EXISTS pub_profiles (
      user_id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, data TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`).run()
      .catch(e => { _schema = null; throw e; });
  }
  return _schema;
}
export function _resetPub() { _schema = null; }

/* 白名單檢查。回 { data } 或 { error } */
export function cleanPub(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { error: 'bad_data' };
  const P = b.parts && typeof b.parts === 'object' ? b.parts : {};
  const out = { name: str(b.name, 24) || '玩家', srv: b.srv === 'jp' ? 'jp' : 'tw', parts: {} };
  if (P.cards && typeof P.cards === 'object') {
    const c = P.cards, by = Array.isArray(c.by) ? c.by.slice(0, 6) : [];
    const own = int(c.own, 0, 20000), total = int(c.total, 0, 20000);
    if (own != null && total) out.parts.cards = { own: Math.min(own, total), total,
      by: by.map(x => ({ k: str(x && x.k, 12), own: int(x && x.own, 0, 20000) || 0, total: int(x && x.total, 0, 20000) || 0 })).filter(x => x.k && x.total) };
  }
  if (P.b30 && typeof P.b30 === 'object') {
    const list = (Array.isArray(P.b30.list) ? P.b30.list.slice(0, 30) : []).map(x => ({
      t: str(x && x.t, 60), d: DIFFS.includes(x && x.d) ? x.d : '', c: num(x && x.c, 0, 50), m: x && x.m === 'AP' ? 'AP' : 'FC',
    })).filter(x => x.t && x.c != null);
    const rating = num(P.b30.rating, 0, 100);
    if (list.length && rating != null) out.parts.b30 = { rating, list };
  }
  if (P.oshi && typeof P.oshi === 'object') {
    const id = int(P.oshi.id, 1, 26), name = str(P.oshi.name, 20);
    if (id && name) out.parts.oshi = { id, name };
  }
  if (!Object.keys(out.parts).length) return { error: 'empty', message: '至少要選一項公開的內容（持卡、B30 或推角）。' };
  return { data: out };
}

function slugNew() {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(10));
  return [...b].map(x => A[x % A.length]).join('');
}
const pubUrl = (env, slug) => String((env && env.OAUTH_BASE) || 'https://games.project-sekai-center.com').replace(/\/+$/, '') + '/u/' + slug;

/* /api/pub*。呼叫端（api.js）已經確認登入、沒被停權、Origin。 */
export async function handlePubApi(req, env, url, user, out, readJson) {
  const db = env.DB, p = url.pathname, m = req.method;
  await schema(db);
  const cur = await db.prepare('SELECT * FROM pub_profiles WHERE user_id = ?').bind(user.id).first();
  const shape = r => r ? { slug: r.slug, url: pubUrl(env, r.slug), parts: Object.keys((JSON.parse(r.data || '{}').parts) || {}), updated_at: r.updated_at } : null;
  if (p === '/api/pub') {
    if (m === 'GET') return out({ pub: shape(cur) });
    if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
    const b = await readJson(req, MAX_BODY);
    if (b.tooBig) return out({ error: 'payload_too_large' }, 413);
    if (b.bad) return out({ error: 'bad_json' }, 400);
    const c = cleanPub((b.value || {}).data);
    if (c.error) return out(c, 400);
    const t = nowS();
    if (cur && t - cur.updated_at < MIN_GAP) return out({ error: 'too_soon', message: '剛更新過，請稍等幾秒再試。' }, 429);
    const data = JSON.stringify(c.data);
    if (cur) await db.prepare('UPDATE pub_profiles SET data = ?, updated_at = ? WHERE user_id = ?').bind(data, t, user.id).run();
    // ON CONFLICT：第一次公開時連按兩下，兩個請求都讀到「還沒有」，第二個 INSERT 撞主鍵會變 500；改成沿用先寫進去的那個網址
    else await db.prepare('INSERT INTO pub_profiles (user_id, slug, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').bind(user.id, slugNew(), data, t, t).run();
    return out({ ok: true, pub: shape(await db.prepare('SELECT * FROM pub_profiles WHERE user_id = ?').bind(user.id).first()) });
  }
  if (p === '/api/pub/off') {
    if (m !== 'POST') return out({ error: 'method_not_allowed' }, 405);
    await db.prepare('DELETE FROM pub_profiles WHERE user_id = ?').bind(user.id).run();
    return out({ ok: true, pub: null });
  }
  return out({ error: 'not_found' }, 404);
}

/* ---------- 公開頁 ---------- */
const DZ = { easy: 'EASY', normal: 'NORMAL', hard: 'HARD', expert: 'EXPERT', master: 'MASTER', append: 'APPEND' };
const DC = { easy: '#5fbf52', normal: '#3f9fe0', hard: '#e8a23b', expert: '#e0476b', master: '#a65ed8', append: '#d873b8' };

const siteOf = env => String((env && env.SITE_BASE) || 'https://project-sekai-center.com').replace(/\/+$/, '');
/* 稀有度：用主站的遊戲圖（跟主站 js/rar.js 同一組檔案）。k 是使用者送來的字串，只認得「★1～4」「生日」，其他照字面印；
   圖載不到時顯示 alt（★、生日），資訊不會不見 */
function rarCell(site, k) {
  const m = /^★([1-4])$/.exec(k), b = k === '生日';
  if (!m && !b) return esc(k);
  return `<img src="${esc(site)}/img/gx/rar_${b ? 'bday' : 'star'}.webp" alt="${b ? '' : '★'}" width="18" height="18" style="object-fit:contain;vertical-align:-4px;margin-right:3px">${b ? '生日' : m[1]}`;
}

export function renderPub(env, slug, d) {
  const site = siteOf(env);
  const P = d.parts || {}, name = d.name || '玩家';
  const bits = [];
  if (P.cards) bits.push(`持卡 ${P.cards.own}/${P.cards.total}`);
  if (P.b30) bits.push(`B30 ${P.b30.rating.toFixed(2)}`);
  if (P.oshi) bits.push(`推角 ${P.oshi.name}`);
  const desc = bits.join(' · ') + `（${d.srv === 'jp' ? '日服' : '台服'}）`;
  const bar = (a, b) => `<span class="bar"><i style="width:${b ? Math.round(a / b * 100) : 0}%"></i></span>`;
  let body = '';
  if (P.oshi) body += `<section><h2>推角</h2><p class="big">${esc(P.oshi.name)}</p></section>`;
  if (P.cards) {
    body += `<section><h2>持卡</h2><p class="big">${P.cards.own}<small> / ${P.cards.total} 張（${P.cards.total ? Math.round(P.cards.own / P.cards.total * 100) : 0}%）</small></p>${bar(P.cards.own, P.cards.total)}`;
    if (P.cards.by.length) body += '<table>' + P.cards.by.map(x => `<tr><td>${rarCell(site, x.k)}</td><td class="n">${x.own}/${x.total}</td><td class="w">${bar(x.own, x.total)}</td></tr>`).join('') + '</table>';
    body += '</section>';
  }
  if (P.b30) {
    body += `<section><h2>Best 30</h2><p class="big">${P.b30.rating.toFixed(2)}<small> rating</small></p><ol>` +
      P.b30.list.map(x => `<li><span class="d" style="background:${DC[x.d] || '#888'}">${esc(DZ[x.d] || '—')}</span><span class="t">${esc(x.t)}</span><span class="n">${x.c.toFixed(1)}</span><span class="m">${x.m}</span></li>`).join('') + '</ol></section>';
  }
  const title = `${name} 的 SEKAI 個人頁`;
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${esc(title)} · SEKAI 資源中心</title>
<meta name="description" content="${esc(desc)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:site_name" content="SEKAI 資源中心"><meta property="og:type" content="profile"><meta name="robots" content="noindex">
<style>
:root{--bg:#f2eee4;--card:#fffdf7;--ink:#2b2721;--mut:#857a68;--bd:#e2d9c7;--acc:#3f8cf3}
@media (prefers-color-scheme:dark){:root{--bg:#16130f;--card:#201c17;--ink:#e8e2d6;--mut:#a09789;--bd:#35302a;--acc:#7fb4f7}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif}
main{max-width:640px;margin:0 auto;padding:24px 16px 48px}.k{font-size:11px;letter-spacing:.16em;color:var(--mut)}
h1{font-size:22px;margin:4px 0 2px}.sub{color:var(--mut);font-size:13px;margin:0 0 16px}
section{background:var(--card);border:1px solid var(--bd);border-radius:8px;padding:16px 18px;margin-bottom:12px}
h2{font-size:13px;color:var(--mut);margin:0 0 6px;font-weight:700}.big{font-size:26px;font-weight:800;margin:0 0 6px}.big small{font-size:13px;font-weight:600;color:var(--mut)}
.bar{display:block;height:8px;border-radius:99px;background:color-mix(in oklab,var(--mut) 22%,transparent);overflow:hidden}.bar i{display:block;height:100%;background:var(--acc)}
table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px}td{padding:3px 0}td.n{text-align:right;padding:3px 10px;white-space:nowrap;font-variant-numeric:tabular-nums}td.w{width:45%}
ol{list-style:none;margin:6px 0 0;padding:0;font-size:13px}li{display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--bd)}li:first-child{border-top:0}
.d{flex:none;font-size:10px;font-weight:800;color:#fff;border-radius:4px;padding:1px 6px}.t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
li .n{font-variant-numeric:tabular-nums;color:var(--mut)}.m{flex:none;font-size:11px;font-weight:800;width:24px;text-align:right}
a{color:var(--acc)}.foot{font-size:12px;color:var(--mut);margin-top:18px}
</style></head><body><main><div class="k">PROJECT SEKAI 資源中心 · 公開個人頁</div><h1>${esc(name)}</h1><p class="sub">${esc(desc)}</p>${body}
<p class="foot">這一頁是本人在 SEKAI 資源中心按「公開」後產生的，內容是當時的快照；本人隨時可以取消公開。<br><a href="${esc(site)}/app.html">打開 SEKAI 資源中心</a></p></main></body></html>`;
}

export async function handlePubPublic(req, env, url) {
  const m = /^\/u\/([a-z0-9]{6,16})(\.json)?$/.exec(url.pathname);
  const h = { 'cache-control': 'public, max-age=60', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (!m) return new Response('not found', { status: 404, headers: h });
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405, headers: h });
  if (!env.DB) return new Response('unavailable', { status: 503, headers: h });
  await schema(env.DB);
  const r = await env.DB.prepare('SELECT data, updated_at FROM pub_profiles WHERE slug = ?').bind(m[1]).first();
  if (m[2]) {
    return new Response(JSON.stringify(r ? Object.assign(JSON.parse(r.data), { updated_at: r.updated_at }) : { error: 'not_found' }),
      { status: r ? 200 : 404, headers: { ...h, 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*' } });
  }
  const html = r ? renderPub(env, m[1], JSON.parse(r.data))
    : '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>找不到這個個人頁</title><body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:0 16px"><h1 style="font-size:19px">找不到這個個人頁</h1><p>這個網址可能已經取消公開了。</p></body></html>';
  return new Response(html, { status: r ? 200 : 404, headers: { ...h, 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'none'; img-src " + new URL(siteOf(env)).origin + "; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" } });
}
