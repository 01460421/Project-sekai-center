/* PRO SEK"AI" 的「自己的金鑰」：設定面板與保管（ES module；樣式 css/hikeys.css 由這支自己掛，用到才下載）。
   供應商資料只有一份：data/ai-providers.js。申請教學在 api-keys.html（js/hikeys-guide.js）。

   createKeys({api, t, guide, onChange})
     api(path, method, body)  hi.js 的 api()。測試連線是 POST /hi/byok/test {provider, key, model?}，一律回 200：{ok:true} 或 {ok:false, error:代碼}
                              （金鑰錯不能回 401：hi.js 看到 401 會切到登入畫面）。代碼見下面的 ERRORS
     t                        翻譯函式（整句進整句出）；guide＝教學頁網址，預設 /prosekai/keys
     onChange(state)          換供應商、加入、刪除、別的分頁改了都會叫
   回傳 {open(id?), close, state, wire(grade), use(id), any, leak(s), destroy}
     state()      {provider, name, vendor, mask}；用本站額度時是 null。沒有完整金鑰，可以放心拿去顯示。
                  選著某家、但金鑰讀不出來時是 {provider, name, lost: true}，這時 wire() 是 null：要擋下來請使用者選，不可以當成本站額度
     use(id)      換成哪一家，空字串＝本站額度；any() 這台裝置有沒有存金鑰；leak(s) 這段字裡有沒有存著的任何一把（只在瀏覽器裡比對）
     wire(grade)  送出問題時放進請求本體的 byok 欄位 {provider, key, model?}；用本站額度時是 null。model 只有使用者自己填過才有，沒有就由後端照年級取預設
   ERRORS   [{code, title, text}]，教學頁的「常見錯誤」也用這份；explain(code, t) 回一句話（提問失敗時聊天頁也用它）
   region(p)         這家在台灣、香港的官方說法，一句話
   notes(byok, t)    回答下面的小字，字串陣列。byok 是後端 Byok.info() 的 {usd, off}：估算花費（usd 是 null 就不寫）、這次不能用的功能
   attach(file)      附檔直接跟著請求走（站上的上傳會存進站方帳號，使用者的金鑰讀不到）：回 {name, type, data}，不能附的丟 Error（message 是原文，顯示前先翻）

   金鑰的規矩
   - 只存在這台裝置：勾「記在這台裝置」放 localStorage，沒勾放 sessionStorage（關掉分頁就沒了）。鍵名都是 hi-byok。
   - 只從 wire() 與測試連線送出去，兩者都只到本站 Worker。不寫進網址、console、屬性；畫面只顯示遮罩。
   - 後端與供應商的原始錯誤不顯示（有些供應商會把金鑰放回錯誤裡），只照代碼顯示自己的句子。
   相容舊 iPad Safari：不用 ?.、??、inset、:has、<dialog>。 */
import { AI_PROVIDERS, KEY_LIKE, aiProvider, sharesKey } from '/data/ai-providers.js?v=d57b273e73';

const CSS = '/css/hikeys.css?v=394a71cdef', KEY = 'hi-byok';
export const GRADES = ['一年生', '二年生', '三年生'];

/* 介面字串集中在這裡，整句就是翻譯的鍵（tools/i18n/*.json）；{0} 是代入。不要用 + 接句子，接出來的對不上 */
const S = {
  title: '自己的金鑰', close: '關閉', back: '返回', done: '完成', guide: '申請教學',
  now: '現在使用', site: '本站額度', siteSub: '有用量上限', add: '加入金鑰', homeNote: '用自己的金鑰時，費用由供應商向你收取，不扣本站額度。金鑰出問題時不會自動改用本站額度。',
  settings: '{0} 設定', pick: '選擇供應商', pickNote: '先在供應商的網站申請金鑰，再貼回這裡。', adult: '18 歲以上', added: '已加入金鑰',
  tw: '官方支援清單有台灣，沒有香港', nil: '官方文件沒有寫台灣、香港能不能用', cost: '這則約 US${0}（估算，以供應商的收費為準）', costLow: '這則不到 US$0.0001（估算，以供應商的收費為準）',
  off: '這次不能用：{0}', web: '上網搜尋', code: '執行程式', image: '看圖片', history: '對話太長，較早的內容這次沒有送出。', big: '附檔太大。文字檔最多 10 萬字，圖片請縮小。', kind: '用自己的金鑰時，只能附圖片與文字檔。',
  how: '怎麼申請', official: '官方金鑰頁', key: '{0} 金鑰', paste: '貼上金鑰', show: '顯示', hide: '隱藏',
  keep: '記在這台裝置', keepSub: '共用的電腦請取消勾選，關掉分頁就會清除',
  sends: '對話和檔案會經過本站伺服器送到 {0}。本站不儲存金鑰。', ask: '這家要送出一句很短的話才能測試，費用由你的帳號支付。',
  orRegion: '預設的模型不支援你目前的連線地區。這是模型公司的規定。可以先存起來，再改填你的地區有開放的模型，或選其他供應商。',
  another: '選其他供應商', slow: '測試太多次，請等一分鐘再試。', test: '測試並使用', testing: '測試中', anyway: '先存起來',
  empty: '請先貼上金鑰。', chars: '金鑰只會有英文、數字與符號，請重新複製。', plan: '{0} 開頭的金鑰不能用在這裡。', other: '這看起來是 {0} 的金鑰。', useOther: '改用 {0}', noStore: '這個瀏覽器不能儲存資料，重新整理後要再貼一次。',
  ok: '金鑰有效，已開始使用。這個測試不檢查餘額。', kept: '已存起來並開始使用，還沒通過測試。', using: '使用中', use: '改用這把', session: '關掉分頁就會清除',
  models: '各年級的模型', price: '價格是每百萬 token 的輸入／輸出，{0} 查證。', custom: '自己填的模型要支援工具，才能查站上資料。', badModel: '模型名稱只能有英文、數字與 . _ - : / @', keyModel: '這裡要填模型名稱，不是金鑰。',
  lost: '找不到金鑰', lostNote: '找不到你選的金鑰，請重新加入或改用本站額度。', notYet: '目前暫時不能用自己的金鑰，請稍後再試。', effort: '思考程度 {0}',
  billing: '付款頁', payDoc: '付款說明', limit: '每月上限', change: '更換金鑰', del: '刪除金鑰', delAsk: '從這台裝置刪除 {0} 金鑰？', delNote: '供應商那邊的金鑰仍然有效，要停用請到官方金鑰頁撤銷。', yes: '刪除', no: '取消', deleted: '已刪除'
};
export const ERRORS = [
  { code: 'bad_key', title: '金鑰無效', text: '請重新複製整把金鑰，並確認選對供應商、金鑰沒有被停用。' },
  { code: 'bad_byok', title: '金鑰格式不正確', text: '請更換金鑰，重新貼一次。' },
  { code: 'no_credit', title: '餘額不足', text: '請到供應商的付款頁儲值。聊天訂閱通常和 API 分開計費。' },
  { code: 'spend_limit', title: '到了你設的上限', text: '請到供應商的上限頁調高，或等下一個週期。' },
  { code: 'no_permission', title: '帳號或金鑰還沒開通', text: '請確認帳號已完成驗證與付款設定，而且金鑰可以使用這個模型。' },
  { code: 'region', title: '地區不支援', text: '這家不支援你目前的連線地區。這是供應商的規定，請改用有支援的供應商。' },
  { code: 'rate_limited', title: '用量太快', text: '請等一分鐘再試。免費層與剛儲值的帳號，每分鐘的上限比較低。' },
  { code: 'too_big_tier', title: '超過每分鐘用量', text: '這則超過你的帳號每分鐘的上限，免費層特別低。請升級，或改用其他供應商。' },
  { code: 'no_model', title: '找不到模型', text: '請檢查自己填的模型名稱；清空就會用預設的模型。' },
  { code: 'too_long', title: '內容太長', text: '這個對話超過模型或帳號能處理的長度。請開新對話，或改用其他模型。' },
  { code: 'bad_file', title: '附圖讀不到', text: '請換一張圖片再試。' },
  { code: 'bad_request', title: '供應商無法處理這則訊息', text: '請換個說法再試。' },
  { code: 'overloaded', title: '供應商目前太忙', text: '請稍後再試。' },
  { code: 'ai_error', title: '供應商暫時出錯', text: '請稍後再試。' },
  { code: 'disconnected', title: '連線中斷了', text: '請再送出一次。' },
  { code: 'interrupted', title: '回答中斷了', text: '本站沒有保存你的金鑰，不能自動接著回答。請再送出一次。' },
  { code: 'network', title: '連不上', text: '請確認網路後再試。' }
];
const F = (s, a) => s.replace('{0}', a);
export function explain(code, t) {
  const e = ERRORS.filter(x => x.code === code)[0], T = t || (s => s);
  return e ? T(e.title) + (/^(en|ko)/.test(document.documentElement.lang) ? '. ' : '。') + T(e.text) : T('測試沒有完成，請稍後再試。');
}

export const region = p => (p.taiwan && p.hongkong === false ? S.tw : S.nil);   // 目前只有這兩種情形；資料多出別種時 tests/hikeys.mjs 會抓
export function notes(b, t) {
  const T = t || (x => x), out = [], u = b && b.usd, off = (b && b.off) || [], l = ['web', 'code', 'image'].filter(k => off.indexOf(k) >= 0).map(k => T(S[k]));
  if (typeof u === 'number' && u >= 0) out.push(u < 1e-4 ? T(S.costLow) : T(S.cost).replace('{0}', u.toFixed(u < 0.01 ? 4 : u < 1 ? 3 : 2)));   // 自己填的模型沒有價格：不寫，比寫 0 元好
  if (l.length) out.push(T(S.off).replace('{0}', l.join(/^en/.test(document.documentElement.lang) ? ', ' : '、')));
  if (off.indexOf('history') >= 0) out.push(T(S.history));
  return out;
}
/* 上限跟 worker/src/hi-byok.js 的 attachBlocks 一致 */
export function attach(f) {
  return new Promise((ok, no) => {
    const pic = /^image\/(png|jpeg|webp|gif)$/.test(f.type), rd = new FileReader(), bad = s => no(new Error(s));
    if (!pic && !/^text\/|^application\/(json|xml)$/.test(f.type) && !/\.(txt|md|csv|tsv|json|xml|ya?ml|log|srt|ini|toml|js|ts|tsx|jsx|py|java|c|cpp|h|cs|go|rs|rb|php|swift|kt|sh|sql|tex|html?|css)$/i.test(f.name || '')) return bad(S.kind);
    if (f.size > (pic ? 2.1e6 : 4e5)) return bad(S.big);   // 整個請求上限 3 MB，base64 會變大三分之一；聊天頁附之前先縮圖。中文一個字最多佔 4 bytes
    rd.onerror = () => bad(S.kind);
    rd.onload = () => { const s = String(rd.result), data = pic ? s.slice(s.indexOf(',') + 1) : s; if (!data) return bad(S.kind); if (!pic && data.length > 1e5) return bad(S.big); ok({ name: f.name || '', type: pic ? f.type : 'text/plain', data: data }); };
    if (pic) rd.readAsDataURL(f); else rd.readAsText(f);
  });
}

/* ---- 保管 ---- */
const mem = { localStorage: '', sessionStorage: '' };   // 瀏覽器不給存（部分無痕模式、封鎖網站資料）時，至少這一頁能用
function parse(area) {
  let s = ''; try { s = window[area].getItem(KEY); } catch (e) {}
  try { return JSON.parse(s || mem[area] || 'null'); } catch (e) { return { on: '?' }; }   // 內容壞了：看不出選了誰，當成「找不到金鑰」
}
/* 存著的每一把，包括清單上已經沒有的供應商 */
function allKeys() { const l = []; AREAS.forEach(a => { const o = parse(a), k = o && o.keys; if (k && typeof k === 'object') Object.keys(k).forEach(i => { if (k[i] && typeof k[i].k === 'string') l.push(k[i].k); }); }); return l; }
function load(area) {
  const out = { on: '', keys: {} }, o = parse(area);
  if (o && o.on) out.on = String(o.on);   // 清單上沒有的、沒有金鑰的也留著：清掉就等於默默改用本站額度，要讓使用者自己選
  if (o && o.keys && typeof o.keys === 'object') {
    AI_PROVIDERS.forEach(p => { const k = o.keys[p.id]; if (k && typeof k.k === 'string' && k.k) out.keys[p.id] = { k: k.k, m: k.m && typeof k.m === 'object' ? k.m : {} }; });
  }
  return out;
}
function save(area, o) {
  const empty = !Object.keys(o.keys).length, s = empty ? '' : JSON.stringify(o);
  mem[area] = '';
  try { if (empty) window[area].removeItem(KEY); else window[area].setItem(KEY, s); return true; } catch (e) { mem[area] = s; return empty; }
}
const AREAS = ['sessionStorage', 'localStorage'];
function find(id) { for (let i = 0; i < 2; i++) { const o = load(AREAS[i]); if (o.keys[id]) return { area: AREAS[i], k: o.keys[id].k, m: o.keys[id].m }; } return null; }
function current() { return load('sessionStorage').on || load('localStorage').on; }
function use(id) { AREAS.forEach(a => { const o = load(a), on = o.keys[id] ? id : ''; if (o.on !== on) { o.on = on; save(a, o); } }); }
function drop(id) { AREAS.forEach(a => { const o = load(a); if (!o.keys[id]) return; delete o.keys[id]; if (o.on === id) o.on = ''; save(a, o); }); }
function put(id, k, keep) { const was = find(id), m = was ? was.m : {}; drop(id); const a = keep ? 'localStorage' : 'sessionStorage', o = load(a); o.keys[id] = { k: k, m: m }; const ok = save(a, o); use(id); return ok; }
function setModel(id, g, v) { const f = find(id); if (!f) return; const o = load(f.area); if (v) o.keys[id].m[g] = v; else delete o.keys[id].m[g]; save(f.area, o); }

/* 前綴有官方文件的才顯示，其餘只露最後四碼；太短的整把遮住 */
export function mask(p, k) { const a = p.keyPrefix && k.indexOf(p.keyPrefix) === 0 ? p.keyPrefix : ''; return a + '••••' + (k.length >= a.length + 12 ? k.slice(-4) : ''); }
/* 從文件或 .env 複製常會多帶東西 */
export function clean(s) { return String(s).replace(/[\s\u200b-\u200d\u2060\ufeff]+/g, ' ').trim().replace(/^(?:export )?[A-Za-z_]+ ?[=:] ?(?=\S{8})/, '').replace(/^["'\x60]+|["'\x60;,]+$/g, '').replace(/^Bearer /i, '').replace(/ /g, ''); }
/* 回 null＝可以送去測試。keyPrefix 只能提醒，不能擋（各家會改格式） */
export function check(p, k) {
  if (!k) return { s: S.empty };
  if (!/^[\x21-\x7e]{8,512}$/.test(k)) return { s: S.chars };
  const bad = p.keyReject.filter(x => k.indexOf(x) === 0)[0]; if (bad) return { s: S.plan, a: bad };
  const q = AI_PROVIDERS.filter(x => x !== p && x.keyPrefix && x.keyPrefix.length > 3 && k.indexOf(x.keyPrefix) === 0)[0];   // sk- 太多家在用，不能當成是誰的
  return q ? { s: S.other, a: q.name, to: q.id } : null;
}
export const MODEL = /^[A-Za-z0-9][\w.:\/@-]{0,99}$/;
/* 金鑰貼到模型欄：模型名稱會存進對話紀錄，跟 worker/src/hi-byok.js 一樣要擋 */
export const keyish = (v, keys) => KEY_LIKE.test(v) || keys.some(k => sharesKey(v, k, 6, 1));
const goodModel = v => MODEL.test(v) && !keyish(v, allKeys());
/* Kimi 的儲值頁沒有公開網址，連到的是說明文件，按鈕不能寫成付款頁 */
export const payLabel = p => (p.urls.billing.indexOf('/docs/') > 0 ? S.payDoc : S.billing);
export const adult = p => /(?:要滿|至少) ?18 ?歲/.test(p.age || '');

/* ---- 畫面 ---- */
function h(tag, at) {
  const e = document.createElement(tag);
  Object.keys(at || {}).forEach(k => { const v = at[k]; if (v == null || v === false) return; if (k === 'on') Object.keys(v).forEach(n => e.addEventListener(n, v[n])); else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); });
  for (let i = 2; i < arguments.length; i++) if (arguments[i]) e.appendChild(arguments[i]);
  return e;
}
const NS = 'http://www.w3.org/2000/svg', ICON = { x: 'M6 6l12 12M18 6L6 18', back: 'M15 6l-6 6 6 6', go: 'M9 6l6 6-6 6', add: 'M12 5v14M5 12h14', out: 'M9 6H5v13h13v-4M13 5h6v6M19 5l-9 9' };
function icon(k) { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('class', 'hk-i'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[k]); s.appendChild(p); return s; }
let cssP = null;
function css() {   // 等樣式到了才顯示，不然會閃一下沒排版的樣子；載不到也照樣能操作
  if (!cssP) cssP = new Promise(ok => { if (document.querySelector('link[href*="hikeys.css"]')) return ok(); const l = h('link', { rel: 'stylesheet', href: CSS }); l.onload = l.onerror = () => ok(); document.head.appendChild(l); });
  return cssP;
}

export function createKeys(o) {
  const T = o.t || (s => s), guide = o.guide || '/prosekai/keys', vv = window.visualViewport;
  let box = null, sheet = null, isOpen = false, from = null, seq = 0;
  const btn = (cls, text, fn, more) => h('button', Object.assign({ type: 'button', 'class': cls, text: text, on: { click: fn } }, more || {}));
  const link = (text, href) => { const a = h('a', { 'class': 'hk-a', href: href, target: '_blank', rel: 'noopener noreferrer' }, h('span', { text: text })); a.appendChild(icon('out')); return a; };

  function state() { const id = current(), f = id && find(id), p = f && aiProvider(id); return p ? { provider: id, name: p.name, vendor: p.vendor, mask: mask(p, f.k) } : id ? { provider: id, name: T(S.lost), lost: true } : null; }
  function wire(grade) {
    const id = current(), f = id && find(id); if (!f) return null;
    const out = { provider: id, key: f.k }, m = f.m[grade]; if (typeof m === 'string' && goodModel(m)) out.model = m;
    return out;
  }
  function changed() { if (o.onChange) o.onChange(state()); }

  /* 每一頁：標題列、內容、最下面一顆主要按鈕。換頁時焦點移到標題，讀屏才知道換了 */
  function view(title, back, body, foot, focus) {
    seq++; sheet.textContent = '';
    const hd = h('h2', { id: 'hk-t', tabindex: '-1', text: title });
    sheet.appendChild(h('div', { 'class': 'hk-h' }, back && h('button', { type: 'button', 'class': 'hk-ib', 'aria-label': T(S.back), on: { click: back } }, icon('back')), hd, h('button', { type: 'button', 'class': 'hk-ib', 'aria-label': T(S.close), on: { click: close } }, icon('x'))));
    const b = h('div', { 'class': 'hk-b' }); body.forEach(x => { if (x) b.appendChild(x); }); sheet.appendChild(b);
    if (foot) sheet.appendChild(h('div', { 'class': 'hk-f' }, foot));
    (focus || hd).focus({ preventScroll: true });
  }

  function home() {
    const on = current(), lost = (state() || {}).lost, list = h('div', { role: 'radiogroup', 'aria-label': T(S.now) }), saved = AI_PROVIDERS.filter(p => find(p.id));
    const pick = id => { use(id); changed(); home(); const a = sheet.querySelector('[aria-checked=true]'); if (a) a.focus(); };
    const row = (id, name, sub) => h('button', { type: 'button', role: 'radio', 'class': 'hk-o', 'aria-checked': String(on === id), tabindex: on === id || (lost && !id) ? '0' : '-1', on: { click: () => pick(id), keydown: e => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault();
      const ids = [''].concat(saved.map(p => p.id)); pick(ids[(ids.indexOf(id) + d + ids.length) % ids.length]);
    } } }, h('i'), h('span', null, h('b', { text: name }), h('small', { text: sub, translate: id ? 'no' : null })));
    list.appendChild(h('div', { 'class': 'hk-r' }, row('', T(S.site), T(S.siteSub))));
    saved.forEach(p => { const f = find(p.id); list.appendChild(h('div', { 'class': 'hk-r' }, row(p.id, p.name, mask(p, f.k)), h('button', { type: 'button', 'class': 'hk-ib', 'aria-label': F(T(S.settings), p.name), on: { click: () => detail(p) } }, icon('go')))); });
    const add = btn('hk-add', '', () => providers(home)); add.appendChild(icon('add')); add.appendChild(h('span', { text: T(S.add) }));
    view(T(S.title), null, [lost && h('p', { 'class': 'hk-err', role: 'alert', text: T(S.lostNote) }), h('h3', { text: T(S.now) }), list, add, h('p', { text: T(S.homeNote) }), h('p', null, link(T(S.guide), guide))], btn('hk-go', T(S.done), close));
  }

  function providers(back) {
    const list = h('ul', { 'class': 'hk-l' });
    AI_PROVIDERS.forEach(p => {
      const f = find(p.id), tag = s => h('em', { text: T(s) });
      list.appendChild(h('li', null, h('button', { type: 'button', 'class': 'hk-p', 'data-id': p.id, on: { click: () => f ? detail(p) : form(p) } },
        h('span', null, h('b', { translate: 'no', text: p.name }), p.vendor !== p.name && h('small', { text: T(p.vendor) }), h('small', { text: T(region(p)) })), f ? tag(S.added) : null, !f && p.freeTag && tag(p.freeTag), !f && adult(p) && tag(S.adult), icon('go'))));
    });
    view(T(S.pick), back, [h('p', { text: T(S.pickNote) }), h('p', null, link(T(S.guide), guide)), list]);
  }

  function form(p) {
    const was = find(p.id), err = h('p', { 'class': 'hk-err', role: 'alert' }), more = h('p');
    /* 不用 type=password：瀏覽器會問要不要存成密碼，還會同步到雲端。遮蔽靠 css 的 text-security，不支援的瀏覽器會看得到字 */
    const inp = h('input', { id: 'hk-k', 'class': 'hk-in hk-dot', type: 'text', maxlength: 600, placeholder: T(S.paste), autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', translate: 'no', 'data-1p-ignore': true, 'data-lpignore': 'true', 'data-bwignore': true, 'aria-describedby': 'hk-e' });
    err.id = 'hk-e';
    const eye = btn('hk-eye', T(S.show), () => { const on = inp.classList.toggle('hk-dot'); eye.textContent = T(on ? S.show : S.hide); eye.setAttribute('aria-pressed', String(!on)); }, { 'aria-pressed': 'false' });
    const keep = h('input', { type: 'checkbox', id: 'hk-s' }); keep.checked = !was || was.area === 'localStorage';
    const go = btn('hk-go', T(S.test), run);
    const say = (s, extra) => { err.textContent = s || ''; more.textContent = ''; if (extra) more.appendChild(extra); inp.setAttribute('aria-invalid', String(!!s)); };
    const store = (k, msg) => { const ok = put(p.id, k, keep.checked); inp.value = ''; changed(); detail(p, ok ? msg : S.noStore); };
    async function run() {
      const k = clean(inp.value), c = check(p, k); if (go.disabled) return;
      if (c) { say(T(c.s).replace('{0}', c.a || ''), c.to && btn('hk-s', F(T(S.useOther), c.a), () => { const q = aiProvider(c.to); form(q); sheet.querySelector('#hk-k').value = k; })); inp.focus(); return; }
      say(''); go.disabled = true; go.textContent = T(S.testing); const n = seq; let r = null, code = '';
      const body = { provider: p.id, key: k }, m = was && was.m[1]; if (m && goodModel(m)) body.model = m;
      try { r = await o.api('/hi/byok/test', 'POST', body); } catch (e) { code = e && e.status === 429 ? 'slow' : e && e.status === 404 ? 'old' : e && e.code === 'network' ? 'network' : 'other'; }
      if (n !== seq || !isOpen) return;   // 等的時候離開了這一頁：當作沒測過，不要默默存起來
      go.disabled = false; go.textContent = T(S.test); if (!sheet.contains(document.activeElement)) go.focus();   // 停用時會失去焦點，Esc 與 Tab 就到不了面板
      if (r && r.ok) { store(k, S.ok); return; }
      if (r) code = r.error;
      if (code === 'old') { say(T(S.notYet)); return; }   // 後端還是舊版，不認得自備金鑰：不給「先存起來」，存了也不能用
      if (code === 'region' && p.id === 'openrouter') {   // 不支援的是預設的模型，不是這把金鑰：要先存起來才填得到別的模型
        const w = h('span', null, btn('hk-s', T(S.anyway), () => store(k, S.kept)), btn('hk-s', T(S.another), () => providers(anyKey() ? home : null))); say(T(S.orRegion), w); return;
      }
      if (code === 'region') { say(explain(code, T), btn('hk-s', T(S.another), () => providers(anyKey() ? home : null))); return; }   // 換金鑰、換網路設定都沒用，只給「換一家」；不存這把
      say(code === 'slow' ? T(S.slow) : explain(code, T), code !== 'bad_key' && btn('hk-s', T(S.anyway), () => store(k, S.kept)));   // 餘額不足、太忙這類和金鑰對不對無關，不必逼人重貼
      inp.focus();
    }
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); run(); } });
    inp.addEventListener('input', () => { if (err.textContent) say(''); });
    view(p.name, () => was ? detail(p) : providers(anyKey() ? home : null), [
      h('p', { 'class': 'hk-as' }, link(T(S.how), guide + '#' + p.id), link(T(S.official), p.urls.key)),
      h('label', { 'class': 'hk-lb', 'for': 'hk-k', text: F(T(S.key), p.name) }), h('div', { 'class': 'hk-kw' }, inp, eye), err, more,
      h('label', { 'class': 'hk-ck', 'for': 'hk-s' }, keep, h('span', null, h('b', { text: T(S.keep) }), h('small', { text: T(S.keepSub) }))),
      h('p', { text: T(region(p)) }), h('p', { text: F(T(S.sends), T(p.vendor)) }), p.age && h('p', { text: T(p.age) }), !p.test && h('p', { text: T(S.ask) })
    ], go, inp);
  }
  function anyKey() { return AI_PROVIDERS.some(p => find(p.id)); }

  function detail(p, msg) {
    const f = find(p.id); if (!f) return home();
    const on = current() === p.id, price = v => 'US$' + v[0] + (/^en/.test(document.documentElement.lang) ? ' / ' : '／') + v[1], same = p.models[1].id === p.models[2].id || p.models[2].id === p.models[3].id;
    const rows = GRADES.map((name, i) => {
      const g = i + 1, d = p.models[g], sub = h('small'), inp = h('input', { id: 'hk-m' + g, 'class': 'hk-in', type: 'text', maxlength: 100, placeholder: d.id, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', translate: 'no', 'aria-describedby': 'hk-n' + g });
      sub.id = 'hk-n' + g; inp.value = f.m[g] || '';
      const draw = () => { const v = inp.value.trim(), bad = v && !goodModel(v); inp.setAttribute('aria-invalid', String(!!bad)); sub.className = bad ? 'hk-bad' : ''; sub.textContent = bad ? T(MODEL.test(v) ? S.keyModel : S.badModel) : v && v !== d.id ? T(S.custom) : price(d.price) + (same && d.effort ? '・' + F(T(S.effort), d.effort) : ''); return !bad; };
      inp.addEventListener('input', () => { if (draw()) { const v = inp.value.trim(); setModel(p.id, g, v === d.id ? '' : v); } }); draw();
      return h('div', { 'class': 'hk-m' }, h('label', { 'for': 'hk-m' + g, text: T(name) }), h('div', null, inp, sub));
    });
    const end = h('div', { 'class': 'hk-e' });
    const tools = () => { end.textContent = ''; end.appendChild(btn('hk-s', T(S.change), () => form(p))); const d = btn('hk-s hk-bad', T(S.del), ask); end.appendChild(d); return d; };
    const ask = () => {   // 就地再問一次；預設焦點放「取消」
      end.textContent = ''; const no = btn('hk-s', T(S.no), () => tools().focus());
      end.appendChild(h('p', null, h('b', { text: F(T(S.delAsk), p.name) }), h('span', { text: T(S.delNote) })));
      end.appendChild(btn('hk-s hk-bad', T(S.yes), () => { drop(p.id); changed(); if (anyKey()) home(); else providers(null); sheet.appendChild(h('div', { 'class': 'hk-sr', role: 'status', text: T(S.deleted) })); })); end.appendChild(no);
      no.focus(); if (end.scrollIntoView) end.scrollIntoView({ block: 'nearest' });
    };
    tools();
    view(p.name, home, [
      msg && h('p', { 'class': 'hk-ok', role: 'status', text: T(msg) }),
      h('div', { 'class': 'hk-k' }, h('span', null, h('b', { translate: 'no', text: mask(p, f.k) }), f.area === 'sessionStorage' && h('small', { text: T(S.session) })), on ? h('em', { text: T(S.using) }) : btn('hk-s', T(S.use), () => { use(p.id); changed(); detail(p); })),
      h('p', { 'class': 'hk-as' }, p.urls.limit && link(T(S.limit), p.urls.limit), link(T(payLabel(p)), p.urls.billing), link(T(S.official), p.urls.key)),
      h('h3', { text: T(S.models) })].concat(rows, [h('p', { text: F(T(S.price), p.checked.replace(/-/g, '/')) }), end]), btn('hk-go', T(S.done), close));
  }

  function key(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
    if (e.key !== 'Tab') return;   // 焦點留在面板裡
    const l = [].filter.call(sheet.querySelectorAll('button,a[href],input'), b => b.tabIndex >= 0 && !b.disabled), a = document.activeElement, end = e.shiftKey ? l[0] : l[l.length - 1];
    if (a === end || l.indexOf(a) < 0 && e.shiftKey) { e.preventDefault(); (e.shiftKey ? l[l.length - 1] : l[0]).focus(); }
  }
  function fit() { if (!box) return; const on = vv && vv.scale < 1.01; box.style.height = on ? vv.height + 'px' : ''; box.style.top = on ? vv.offsetTop + 'px' : ''; }   // iOS 的鍵盤不會改變 fixed 的高度，按鈕會被蓋住
  async function open(id) {   // id：直接開那一家（例如送出失敗時的「檢查金鑰」）
    if (isOpen) return; isOpen = true; from = document.activeElement; await css(); if (!isOpen) return;
    if (!box) { sheet = h('div', { 'class': 'hk-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'hk-t' }); box = h('div', { 'class': 'hk-box', on: { keydown: key, mousedown: e => { if (e.target === box) close(); } } }, sheet); }
    document.body.appendChild(box); fit(); if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
    const p = id && aiProvider(id); if (p) { if (find(id)) detail(p); else form(p); } else if (anyKey() || current()) home(); else providers(null);
  }
  function close() {
    if (!isOpen) return; isOpen = false; seq++;
    if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); }
    if (box && box.parentNode) { sheet.textContent = ''; box.parentNode.removeChild(box); }   // 連同輸入框裡還沒存的金鑰一起丟掉
    if (from && from.focus) from.focus({ preventScroll: true });
  }
  function other(e) { if (e.key === KEY || e.key === null) changed(); }   // 別的分頁加入或刪除了；面板開著就等下次換頁再更新，免得打到一半被洗掉
  window.addEventListener('storage', other);
  return { open: open, close: close, state: state, wire: wire, any: () => allKeys().length > 0, leak: s => allKeys().some(k => sharesKey(s, k)), use(id) { use(id); changed(); }, destroy() { close(); window.removeEventListener('storage', other); } };
}
