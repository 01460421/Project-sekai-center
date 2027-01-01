// hi 的工具與頁面對照（js/hitools.js）跟站上對帳：頁面、網址、參數、工具名稱與參數都要真的存在，唯讀工具以外的不能放進來。
// 用法：node tests/hitools.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { HI_TOOLS, HI_PAGES, HI_HIDDEN, HI_SRV, pageUrl } from '../js/hitools.js';
import { aiMembers } from '../js/ai.js';
import * as data from '../worker/src/hi-data.js';

let fail = 0;
const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); if (!c) fail++; };

/* 主程式（沒有畫面）：只拿頁面表與網址規則 */
const nul = { getItem: () => null, setItem() {}, removeItem() {} };
Object.assign(globalThis, { window: globalThis, localStorage: nul, sessionStorage: nul, location: { search: '', pathname: '/', hash: '', protocol: 'https:', hostname: 'x', origin: 'https://x' } });
const App = new Function('DCLogic', readFileSync(new URL('../js/app.js', import.meta.url), 'utf8') + '\nreturn Component')(class { constructor() { this.props = {}; this.state = {}; } setState() {} });
const A = new App({});

/* ---------- 頁面 ---------- */
const ids = HI_PAGES.map(p => p[0]), html = readdirSync(new URL('..', import.meta.url)).filter(f => f.endsWith('.html'));
ok('頁面 id 不重複', new Set(ids).size === ids.length);
const all = Object.keys(A.PAGES).concat(html), miss = all.filter(p => !ids.includes(p) && !HI_HIDDEN.includes(p));
ok('站上每一頁都到得了（新頁面要在 HI_PAGES 加一列）', !miss.length, miss);
ok('沒有不存在的頁', ids.concat(HI_HIDDEN).every(p => all.includes(p)), ids.concat(HI_HIDDEN).filter(p => !all.includes(p)));
ok('後台不在裡面', !ids.includes('admin'));
const path = HI_PAGES.filter(p => A.PAGES[p[0]] && A.pathOf(p[0]) !== p[1]);
ok('網址跟主程式的 pathOf 一致', !path.length, path.map(p => [p[0], p[1], A.pathOf(p[0])]));
const extra = { pick: () => true, song: p => ['chart', 'b30', 'calc'].includes(p), diff: p => ['chart', 'calc'].includes(p) };
const keys = HI_PAGES.filter(p => A.PAGES[p[0]]).flatMap(p => Object.keys(p[4] || {}).filter(k => !(A.URL_KEYS[p[0]] || []).includes(k) && !(extra[k] && extra[k](p[0]))).map(k => p[0] + '.' + k));
ok('參數都在 URL_KEYS', !keys.length, keys);
ok('日服頁清單跟 SRV_JP 一致', HI_SRV.slice().sort().join() === A.SRV_JP.slice().sort().join());
ok('組網址', pageUrl('https://s', 'cards', { cdChar: 17, cdRar: 4 }, 'jp').url === 'https://s/db/cards?cdChar=17&cdRar=4&srv=jp');
ok('組網址：值會編碼', pageUrl('https://s', 'songs', { sq: 'a&b=c#d' }).url === 'https://s/db/songs?sq=a%26b%3Dc%23d');
ok('組網址：不認得的參數與頁面回錯誤', /可用的有/.test(pageUrl('', 'cards', { x: 1 }).error) && !!pageUrl('', 'admin').error && !!pageUrl('', '__proto__').error);

/* ---------- 工具 ---------- */
const names = HI_TOOLS.map(t => t.name), AI = {}; aiMembers.call({}).AI_TOOLS.forEach(t => { AI[t.name] = t; });
ok('工具名稱不重複', new Set(names).size === names.length);
ok('會寫入或排程的不在裡面', !['set_my_uid', 'create_watch', 'schedule_task'].some(n => names.includes(n)));
ok('格式', HI_TOOLS.every(t => /^[a-z0-9_]{1,64}$/.test(t.name) && t.description.length > 5 && ['browser', 'worker', 'page'].includes(t.where) && t.input_schema.type === 'object' && t.input_schema.additionalProperties === false));
ok('操作頁面與開表單的只在送出的那個聊天頁跑，其他都是唯讀', HI_TOOLS.filter(t => t.where === 'page').map(t => t.name).join() === 'page_read,page_act,open_feedback');
ok('pages 都是有的頁', HI_TOOLS.every(t => t.pages.every(p => ids.includes(p))), HI_TOOLS.flatMap(t => t.pages.filter(p => !ids.includes(p)).map(p => t.name + ':' + p)));
/* 橋接多接的參數：server 由 js/hibridge.js 換實例；wl_support_bonus 的 event_id 也是它處理的 */
const OWN = { server: 1, 'wl_support_bonus.event_id': 1 }, bad = [];
for (const t of HI_TOOLS.filter(x => x.where === 'browser' && x.name !== 'car_read' && x.name !== 'draw_chart')) {   // 這兩支不走 aiRun（js/hicar.js、js/hichart-build.js，各有自己的測試）
  const o = AI[t.name]; if (!o) { bad.push(t.name + ' 不在 AI_TOOLS'); continue; }
  const P = o.input_schema.properties;
  for (const k of Object.keys(t.input_schema.properties)) {
    if (!P[k]) { if (!OWN[k] && !OWN[t.name + '.' + k]) bad.push(t.name + '.' + k + ' 工具沒有'); continue; }
    if (P[k].type !== t.input_schema.properties[k].type) bad.push(t.name + '.' + k + ' 型別不同');
    const e = t.input_schema.properties[k].enum, oe = P[k].enum; if (e && oe && e.some(v => !oe.includes(v))) bad.push(t.name + '.' + k + ' 的值不同');
  }
  (o.input_schema.required || []).forEach(k => { if (!(t.input_schema.required || []).includes(k)) bad.push(t.name + ' 少寫必填 ' + k); });
}
ok('瀏覽器工具的名稱與參數跟 js/ai.js 一致', !bad.length, bad);
const prop = (n, k) => HI_TOOLS.find(t => t.name === n).input_schema.properties[k].enum;
ok('site_data 的表跟 Worker 一致', prop('site_data', 'table').slice(1).sort().join() === data.TABLE_NAMES.slice().sort().join(), [prop('site_data', 'table'), data.TABLE_NAMES]);
ok('site_files 的種類跟 Worker 一致', prop('site_files', 'kind').slice().sort().join() === data.KIND_NAMES.slice().sort().join(), data.KIND_NAMES);
const size = JSON.stringify(HI_TOOLS.map(t => ({ name: t.name, description: t.description, input_schema: t.input_schema }))).length;
/* 40,000 → 40,900：play_music 從 5 個動作變成能操作整個播放器（同一支工具，舊對話凍結的定義才能繼續用）。它每輪都載入，再加參數前先縮別的說明 */
ok('定義總長不超過 40,900 字（每則訊息都會帶）：' + size, size <= 40900);

console.log(fail ? fail + ' 項沒過' : '全部通過');
process.exit(fail ? 1 : 0);
