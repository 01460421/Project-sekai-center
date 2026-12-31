/* 正式站巡查修掉的幾件事，各留一個擋住再發生的檢查（不連網、不開瀏覽器）。走勢圖 NaN 的那一項在 tests/border-order.mjs。
   用法：node tests/live-fixes.mjs   任何一項失敗就 exit 1。 */
import { readFileSync, existsSync } from 'node:fs';
const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
let fail = 0;
const ok = (c, m, x) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || x === undefined ? '' : '：' + JSON.stringify(x).slice(0, 400))); if (!c) fail++; };
const ORIGIN = 'https://site.test', SB = 'https://storage.sekai.best/sekai-jp-assets';
globalThis.location = { origin: ORIGIN, href: ORIGIN + '/tool/make/sharezone' };
globalThis.document = globalThis.document || { documentElement: { classList: { add() {}, remove() {}, toggle() {} }, style: {} }, addEventListener() {}, querySelector: () => null };
try { if (!globalThis.navigator) globalThis.navigator = { onLine: true }; } catch (e) {}
const appSrc = rd('js/app.js');
const grab = name => { const m = new RegExp('\\n  ' + name + '\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n').exec(appSrc); if (!m) throw new Error('找不到 ' + name); return m[0]; };

/* ---- 分享專區：Q 版頭像用本站的圖（素材站的兩個鏡像都沒有 chr_sp，以前每位角色先等一次 404）；縮圖畫好前有「繪製中…」 ---- */
{
  /* js/sharecharts.js 開頭 import 的是網站絕對路徑（/js/…），node 載不了：只取 makeData 裡組圖片網址的那三行來跑 */
  const sc = rd('js/sharecharts.js'), ln = k => { const m = new RegExp('\\n    ' + k + ': [^\\n]*').exec(sc); if (!m) throw new Error('找不到 ' + k); return m[0].replace(/\s*\/\/.*$/, ''); };
  const D = new Function('app', 'return {' + ln('sd') + ln('card') + ln('jkt') + '\n}')({ ASSET: SB });
  const miss = [];
  for (let id = 1; id <= 26; id++) { const u = D.sd(id); if (u.length !== 1 || u[0] !== ORIGIN + '/img/gx/sd_' + id + '.webp' || !existsSync(new URL('../img/gx/sd_' + id + '.webp', import.meta.url))) miss.push([id, u]); }
  ok(!miss.length, '26 位角色的 Q 版頭像都指到本站 img/gx/sd_<id>.webp，而且檔案存在', miss.slice(0, 3));
  ok(!/chr_sp_/.test(sc), 'js/sharecharts.js 不再組 chr_sp 的素材站網址');
  ok(/^https:\/\/storage\.sekai\.best\//.test(D.card('res001_no001')[0]) && /^https:\/\/storage\.sekai\.best\//.test(D.jkt('jacket_s_001')[0]), '卡面與封面照舊走素材站（鏡像在前的退路沒動）', [D.card('x'), D.jkt('y')]);
  const tpl = rd('templates/sharezone.html'), pg = rd('js/pg-sharezone.js');
  ok(/<canvas ref="\{\{ x\.ref \}\}"[^>]*><\/canvas><i class="sz-ph" aria-hidden="true">繪製中…<\/i>/.test(tpl), '縮圖卡片：canvas 後面有「繪製中…」的佔位字');
  ok(/canvas\[data-st="ok"\]\+\.sz-ph[^{]*\{display:none\}/.test(tpl) && /\.sz-ph\{[^}]*pointer-events:none/.test(tpl) && !/:has\(/.test(tpl), '畫好（data-st=ok）就收起佔位字；不擋點擊、不用舊 iPad 沒有的 :has()');
  ok(/el\.dataset\.st = 'ok'/.test(pg) && /if \(el\.dataset\.st !== 'ok'\) el\.dataset\.st = 'load'/.test(pg), '重畫（換配色、換伺服器）時不把已畫好的縮圖退回「繪製中…」');
}

/* ---- 全模擬譜面預覽：音符貼圖與預設背景不打沒有檔的鏡像（iPhone／iPad 的候選清單一律鏡像在前，以前 31 張各先 404 兩次） ---- */
{
  const cs = rd('js/chartsim.js');
  const m = /\n    const skinCands = path => \{[^\n]*\};\n/.exec(cs);
  ok(!!m && /const load = \(k, path\) => \{ const list = skinCands\(path\);/.test(cs), 'gameSkin 的 load 用過濾後的候選清單');
  if (m) {
    const Cands = new Function('return class {' + grab('_audioCands') + '}')();
    const mk = (one, cands) => { const a = Object.assign(new Cands(), { _one: () => one }); globalThis.window = globalThis.window || {}; const ctx = { asset: SB, cands: cands === undefined ? u => a._audioCands(u) : cands };
      return { a, f: new Function('ctx', m[0] + 'return skinCands;')(ctx) }; };
    const P = '/live/note/custom01/textures/notes.png';
    for (const [n, one] of [['iPhone／iPad（鏡像在前）', true], ['桌機／Android', false]]) {
      const { a, f } = mk(one), l = f(P), au = a._audioCands(SB + '/music/long/x/x.mp3');
      ok(l.length === 2 && l.every(u => /^https:\/\/storage\.sekai\.best\/sekai-(jp|tc)-assets\/live\/note\//.test(u)), n + '：音符貼圖只剩有檔的來源（日服、台服各一）', l);
      ok(au.length === 4 && au.filter(u => /storage\.pjsk\.moe/.test(u)).length === 2 && /storage\.pjsk\.moe/.test(au[0]) === one, n + '：音檔的候選清單沒有被動到', au);
    }
    ok(mk(false, null).f(P).join() === SB + P, '沒有候選函式：直接用素材站網址');
    ok(mk(false, u => ['https://storage.pjsk.moe/x.png']).f(P).join() === 'https://storage.pjsk.moe/x.png', '過濾後一個都不剩：保留原清單，不會變成什麼都不載');
  }
}

/* ---- 活動排名頁：排名改用備援來源時，說明放在名單上方（以前只在整頁最後，手機要滑過 100 列才看得到） ---- */
{
  const t = rd('templates/rank.html'), note = '<sc-if value="{{ liveSrcNote }}">';
  const tab = t.indexOf('<sc-if value="{{ isBoardTab }}">'), rows = t.indexOf('<sc-for list="{{ boardRows }}"'), first = t.indexOf(note), last = t.lastIndexOf(note);
  ok(tab > 0 && rows > tab && first > tab && first < rows, '備援說明在即時排名分頁內、名單（boardRows）之前', { tab, first, rows });
  ok(last > rows && last !== first && t.split(note).length === 3, '頁尾原本那一行還在（共兩處）', t.split(note).length - 1);
  ok(/liveSrcNote: s\.liveSrc === 'stale' \?/.test(appSrc) && /「我的排名」暫時比對不到/.test(appSrc), '說明的內容仍由 js/app.js 的 liveSrcNote 提供');
}

/* ---- 本站的模板回 403（主機的安全驗證擋下背景抓檔）：講清楚原因、給重新整理，不再寫成「可能是網路不穩」 ---- */
{
  const E = await import('../js/errmsg.js'), es = rd('js/errmsg.js');
  const fn = /\nfunction tplHtml\(e\) \{[\s\S]*?\n\}\n/.exec(es);
  ok(!!fn, '找得到 tplHtml');
  if (fn) {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const tplHtml = new Function('kindOf', 'statusOf', 'tr', 'fill', 'esc', fn[0] + 'return tplHtml;')(E.kindOf, E.statusOf, s => s, (s, ...a) => a.reduce((t, v, i) => t.replace('{' + i + '}', v), s), esc);
    const h = tplHtml(E.httpError({ status: 403 }));
    ok(/安全驗證擋下了（HTTP 403）/.test(h) && /重新整理一次讓瀏覽器通過驗證/.test(h) && !/網路不穩/.test(h), '403：說是安全驗證、請重新整理', h);
    ok(/data-em-reload="1" class="set-btn set-btn-p"/.test(h) && !/data-em-tpl/.test(h) && /data-report="err"/.test(h), '403：主要按鈕是重新整理（原地再抓過不了驗證），並可回報', h);
    const n = tplHtml(E.httpError({ status: 404 })), s5 = tplHtml(E.httpError({ status: 502 })), net = tplHtml(new TypeError('Failed to fetch'));
    ok(/網站剛更新過/.test(n) && /伺服器暫時有問題（HTTP 502）/.test(s5) && /這一頁的內容沒有載到/.test(net) && /data-em-tpl/.test(net), '404／5xx／連不上的說法照舊');
    /* 第一次進站就被擋時 js/errmsg.js 還沒接手，用的是主程式自己的說明：同樣要分得出 403 */
    const A = new Function('return class { TPL_ERR = ' + /\n  TPL_ERR = ('[^\n]*');/.exec(appSrc)[1] + ';' + /\n  tplErr\(e\) \{[^\n]*\}\n  TPL_403 = '[^\n]*';\n/.exec(appSrc)[0] + '}')(), a = new A();
    const a403 = a.tplErr(new Error('HTTP 403')), txt = (/<div class="empty">([^<]+)</.exec(a403) || [])[1] || '';
    ok(/安全驗證擋下了/.test(txt) && /重新整理一次讓瀏覽器通過驗證/.test(txt) && /data-em-reload="1"/.test(a403) && !/網路斷了/.test(a403), '主程式的說明：403 講安全驗證、保留重新整理鈕', a403);
    ok(a.tplErr(new Error('HTTP 404')) === a.TPL_ERR && a.tplErr(new TypeError('Failed to fetch')) === a.TPL_ERR && a.tplErr() === a.TPL_ERR, '主程式的說明：其他情況照舊');
    ok(/reg\[src\] = this\.tplErr\(e\)/.test(appSrc), 'loadTpl 抓不到時走 tplErr');
    ok(['en', 'ja'].every(l => JSON.parse(rd('tools/i18n/' + l + '.json'))[txt]), '主程式那一句有英、日翻譯', txt);
    const dict = l => JSON.parse(rd('tools/i18n/' + l + '.json')), keys = [...fn[0].matchAll(/(?:tr|fill)\('([^']*安全驗證[^']*|短時間內[^']*)'/g)].map(x => x[1]);
    ok(keys.length === 2 && ['en', 'ja'].every(l => keys.every(k => dict(l)[k] && (!/\{0\}/.test(k) || /\{0\}/.test(dict(l)[k])))), '新的兩句有英、日翻譯（{0} 有留著）', keys);
  }
}
process.exit(fail ? 1 : 0);
