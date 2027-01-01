/* 自備金鑰的申請教學（api-keys.html，網址 /prosekai/keys）：各家步驟由 data/ai-providers.js 畫出來，跟設定面板、後端同一份資料。
   共通的常見錯誤用 js/hikeys.js 的 ERRORS，跟面板顯示的字一樣，照著畫面上的字就找得到。
   #<供應商 id> 直接展開那一家（面板的「怎麼申請」連過來）。 */
import { AI_PROVIDERS, AI_CHECKED } from '/data/ai-providers.js?v=d57b273e73';
import { ERRORS, GRADES, adult, payLabel, region } from '/js/hikeys.js?v=2cbc09f149';

/* 各家特有的狀況。依據是官方錯誤說明頁（data 的 src 與查證紀錄），已經寫在 notes 的不重複 */
const STUCK = {
  anthropic: ['顯示地區不支援：連線所在地不在官方支援清單內，例如香港。請改用其他供應商。', '每一次提問都失敗，但測試有過：檢查有沒有買點數，以及 Spend limits 的上限。'],
  openai: ['顯示地區不支援：官方寫明，在支援清單以外的國家或地區使用，帳號可能被停用。請改用其他供應商。'],
  gemini: ['AI Studio 打不開或顯示地區不支援：所在地可能不在官方支援清單內，請改用其他供應商。', '剛建立的金鑰測試失敗：最多等一分鐘再試。', '付費模型顯示餘額不足：到 Billing 頁買點數。'],
  grok: ['顯示餘額不足：到 Billing 頁買點數；月結上限是 0 美元時，點數用完就會停。'],
  deepseek: ['顯示餘額不足：到儲值頁加值。'],
  mistral: ['顯示餘額不足或還沒開通：先確認買了點數，而且開啟了 pay-as-you-go。免費模式不能用 API。', '顯示到了你設的上限：到 Limits 頁調高。'],
  openrouter: ['顯示地區不支援：預設的三個模型都是 Claude，不開放香港等地區。可以改填你的地區有開放的模型，或換一家。', '顯示還沒開通：可能是金鑰到了額度上限，或內容被擋下。', '免費模型顯示用量太快：可能是當天的免費次數用完。'],
  groq: ['免費層提問失敗：每分鐘只有約 8,000 token，本站查一次資料就會超過。升級 Developer，或換一家。'],
  qwen: ['顯示金鑰無效：確認金鑰是在新加坡區建立的。', '開了「Free Quota Only」還是被扣款：二年生的模型沒有免費額度，一用就計費。只想用免費額度請選一年生或三年生。', '顯示到了你設的上限：到 Budget Management 調高。', '免費額度用完後停住：這是「Free Quota Only」的作用。要繼續用就關掉它，之後會開始計費。'],
  kimi: ['常常顯示用量太快：只儲值 1 美元的帳號，每分鐘只能請求 3 次，查一次資料就可能超過。官方寫累計儲值 10 美元後會放寬。', '顯示金鑰無效：確認是在 platform.kimi.ai 建立的。']
};

function h(tag, at) {
  const e = document.createElement(tag);
  Object.keys(at || {}).forEach(k => { if (at[k] != null && at[k] !== false) e.setAttribute(k, at[k]); });
  for (let i = 2; i < arguments.length; i++) { const c = arguments[i]; if (c) e.appendChild(typeof c === 'object' ? c : document.createTextNode(c)); }
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
function icon(d) { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('class', 'hk-i'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.appendChild(p); return s; }
const out = (text, href, cls) => h('a', { 'class': 'btn' + (cls || ''), href: href, target: '_blank', rel: 'noopener noreferrer' }, text, icon('M9 6H5v13h13v-4M13 5h6v6M19 5l-9 9'));
const F = (t, ...a) => t.replace(/\{(\d)\}/g, (_, i) => a[+i]);   // 句型寫成整句：js/i18n.js 會把數字與「」裡的名稱換回 {n} 再查
const kv = list => { const d = h('dl', { 'class': 'kv' }); list.forEach(x => { if (!x) return; const v = h('dd', null, x[1]); x.slice(2).forEach(t => { if (t) v.appendChild(h('small', null, t)); }); d.appendChild(h('div', null, h('dt', null, x[0]), v)); }); return d; };
const dots = list => { const u = h('ul', { 'class': 'dot' }); list.forEach(x => u.appendChild(h('li', null, x))); return u; };
const date = AI_CHECKED.replace(/-/g, '/');
const place = v => (v ? '在官方支援清單內' : v === false ? '官方支援清單沒有列出' : '官方文件沒有寫');

function provider(p) {
  const bd = h('div', { 'class': 'bd' }), sum = h('small');
  [p.vendor !== p.name && p.vendor, p.freeTag, adult(p) && '18 歲以上'].filter(Boolean).forEach((x, i) => { if (i) sum.appendChild(document.createTextNode('・')); sum.appendChild(h('span', null, x)); });   // 分開放，各自查得到翻譯
  let n = 0;   // 步驟編號從頭數到尾，不在每一段重來
  const steps = (title, list) => { const o = h('ol'); list.forEach(x => o.appendChild(h('li', null, h('b', null, String(++n)), h('span', null, x)))); bd.appendChild(h('h3', null, title)); bd.appendChild(o); };
  const add = (title, el) => { bd.appendChild(h('h3', null, title)); bd.appendChild(el); };
  bd.appendChild(kv([['費用', p.pay], ['免費額度', p.free || '沒查到固定的免費額度'], ['年齡', p.age || '沒查到規定，以註冊時的條款為準'], ['台灣', place(p.taiwan)], ['香港', place(p.hongkong)]]));
  const go = h('div', { 'class': 'go' }, out('開啟金鑰頁', p.urls.key, ' pri'), out(payLabel(p), p.urls.billing), p.urls.limit && p.urls.limit !== p.urls.key && p.urls.limit !== p.urls.billing && out('上限頁', p.urls.limit), out('官方說明', p.urls.help), p.urls.region && out('支援地區', p.urls.region));
  add('官方網站', go);
  steps('申請金鑰', p.steps);
  // 先貼再設上限：多數金鑰只顯示一次，中間插別的步驟容易弄丟；測試連線幾乎不花錢
  steps('貼回本站', [F('回到 PRO SEK“AI”，開啟「自己的金鑰」，選「{0}」', p.name), '貼上金鑰，按「測試並使用」', '看到「金鑰有效」就可以用了']);
  steps('設定上限（提問前先做）', p.limitSteps);
  add('常見狀況', dots(STUCK[p.id] || []));
  add('撤銷金鑰', h('p', null, h('span', null, p.revoke), h('span', null, '本站的「刪除金鑰」只會從你的裝置移除，不會停用它。')));
  add('模型與價格', kv(GRADES.map((g, i) => { const m = p.models[i + 1], l = m.long; return [g, h('code', { translate: 'no' }, m.id), F('輸入 {0}／輸出 {1}', m.price[0], m.price[1]), l && F('提示超過 {0}K token 時：輸入 {1}／輸出 {2}', l.over / 1000, l.price[0], l.price[1]), !m.image && '看不到圖片']; })));
  bd.appendChild(h('p', { 'class': 'nt', style: 'margin-top:8px' }, '單位是美元，每百萬 token，未稅。'));
  add('注意', dots(p.notes));
  const src = h('ul'); p.src.forEach(u => src.appendChild(h('li', null, h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', translate: 'no' }, u.replace(/^https:\/\//, '')))));
  bd.appendChild(h('details', { 'class': 'src' }, h('summary', null, h('span', null, F('參考來源，{0} 查證', date)), icon('M9 6l6 6-6 6')), src));
  return h('details', { 'class': 'pv', id: p.id }, h('summary', null, h('span', null, h('b', { translate: 'no' }, p.name), sum.firstChild && sum, h('small', null, region(p))), icon('M9 6l6 6-6 6')), bd);
}

const all = document.getElementById('all'), er = document.getElementById('er');
AI_PROVIDERS.forEach(p => all.appendChild(provider(p)));
ERRORS.forEach(x => er.appendChild(h('div', null, h('dt', null, x.title), h('dd', null, x.text))));
document.getElementById('date').textContent = F('內容取自各家官方文件，{0} 查證。畫面和價格可能會變，以官方網站為準。', date);
function jump() { const e = document.getElementById(location.hash.slice(1)); if (!e || !e.classList.contains('pv')) return; e.open = true; e.scrollIntoView(); }
window.addEventListener('hashchange', jump);

/* 語言跟主站同一個設定（?lang= 或 sekai-lang，同 js/hi.js 的 lang()）；繁中不用載任何東西。載不到就用繁中，不擋說明 */
async function lang() {
  let l = ''; try { l = new URLSearchParams(location.search).get('lang') || localStorage.getItem('sekai-lang') || ''; } catch (e) {}
  const f = { en: 'i18n-en.js', ja: 'i18n-ja.js', 'zh-CN': 'i18n-zh-hans.js' }[l]; if (!f) return;
  const stamps = new Promise(ok => { const s = h('script', { src: '/data/stamps.js' }); s.onload = s.onerror = ok; document.head.appendChild(s); });   // 詞典的版本表
  const got = await Promise.all([import('/js/i18n.js?v=b6e3140e7d'), stamps.then(() => import('/data/' + f + '?v=' + ((window.SC_DATA_V || {})[f] || 't' + Math.floor(Date.now() / 36e5))))]);
  await got[0].applyLang(l, got[1].I18N); document.title = got[0].tr(document.title);
}
const show = () => { document.documentElement.classList.remove('hk-wait'); jump(); };
lang().then(show, show);
