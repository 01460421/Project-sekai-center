/* 名片＋我的小豬（pig.html）。
   node tests/pig-page.mjs             純函式（js/pigkit.js）與原始碼檢查：不用 innerHTML、舊 iPad 相容、沒有 emoji、noindex（CI 跑這個）
   node tests/pig-page.mjs --web       另外開瀏覽器，機器人是假的（攔 /car/api/*，不連正式站）
   node tests/pig-page.mjs --web=a,b   只跑其中幾段：token xss errors card pig play top layout demo lang login hard shape hard2
   環境變數 CHROME＝瀏覽器執行檔；PIG_SHOT＝截圖資料夾（結尾要有 /）；PIG_ROOT＝改測另一份網站檔案（驗證這支測試抓得到錯用）
   名字全部是編的（Aoi、Aoi 2、示範車隊）。 */
import fs from 'node:fs'; import vm from 'node:vm'; import http from 'node:http'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const ROOT = process.env.PIG_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), rd = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), J = JSON.stringify;
let bad = 0, n = 0; const ok = (v, t, x) => { n++; if (!v) { bad++; console.log('FAIL ' + t + (x === undefined ? '' : '  ' + J(x).slice(0, 600))); } };
const TODO = [], todo = (v, t, x) => { if (!v) TODO.push(t + (x === undefined ? '' : '  ' + J(x).slice(0, 300))); };   // 頁面（別組的檔）還沒做到的：印出來、不算失敗
const FILES = ['pig.html', 'js/pigkit.js', 'js/pig.js', 'js/pig-demo.js', 'css/pig.css'], lost = FILES.filter(f => !fs.existsSync(path.join(ROOT, f))), opt = f => lost.includes(f) ? '' : rd(f);
for (const f of lost) ok(false, '檔案不存在：' + f); if (lost.includes('js/pigkit.js')) { console.log('pig-page：js/pigkit.js 不在，沒辦法測'); process.exit(1); }
const kit = rd('js/pigkit.js'), js = opt('js/pig.js'), demo = opt('js/pig-demo.js'), css = opt('css/pig.css'), html = opt('pig.html');
const box = { console, atob, crypto: globalThis.crypto }; box.globalThis = box; box.window = box; box.self = box; vm.runInNewContext(rd('js/helper-boot.js'), box); vm.runInNewContext(kit, box); const K = box.PigKit;   // 錯誤的句子與代碼的拆法跟設定頁、班表頁共用（HelperErr）

/* 假機器人與示範共用的資料形狀（SPEC-WEB §2.2）；底色代號與色碼照機器人的 BGS */
const BGS = [['oshi', '推角的顏色', ['#e9defa', '#f3e9fb', '#dfeaf4'], '#fffaf2', '#70493f', '#85706a', '#b48be0'], ['cream', '奶油', ['#fbe6dc', '#f9efd9', '#dfeaf4'], '#fffaf2', '#70493f', '#85706a', '#e79a7f'],
  ['taro', '芋泥紫', ['#ece3f8', '#f7eef5', '#e4e6fa'], '#fdfaff', '#5c4480', '#75639a', '#b79be0'], ['blue', '藍', ['#d8ebfb', '#e9f1fb', '#f2f4fd'], '#fbfdff', '#4a5a86', '#5f6f92', '#7fb0e6'],
  ['pink', '粉', ['#ffe3ea', '#fff0ee', '#ffdbe5'], '#fffafb', '#7d4258', '#8f5f70', '#f08ca6'], ['mint', '薄荷綠', ['#dcf1e6', '#f3f7ea', '#e2f0f2'], '#fbfffc', '#456353', '#5d7568', '#86c7a6'],
  ['yellow', '奶黃', ['#fdf0c9', '#fff8e6', '#fbe5c4'], '#fffdf4', '#6b4c23', '#80683f', '#e8b24b'], ['plain', '素色', ['#f6f3ee', '#f6f3ee', '#f6f3ee'], '#ffffff', '#5f5049', '#80726b', '#cdbfb3']]
  .map(x => ({ id: x[0], name: x[1], colors: x[2], panel: x[3], ink: x[4], sub: x[5], accent: x[6] }));
const themeOf = id => { const b = BGS.find(x => x.id === id) || BGS[1]; return { colors: b.colors, panel: b.panel, ink: b.ink, sub: b.sub, accent: b.accent }; };
const NOW = 1798700000, PIGS = fs.readdirSync(path.join(ROOT, 'img/pig')).filter(f => /\.webp$/.test(f)).map(f => f.slice(0, -5));
const CARD = () => ({ name: 'Aoi', guild: '示範車隊', avatar: null, color: '#f29fb2', bg: 'taro', bgs: BGS, theme: themeOf('taro'), identity: 'pusher+s6', multi: '單開',
  bonus: { pusher: 2.35, s6: 2.1, second: null, third: null, runner: null, updated: 1798000000 }, power: { pusher: 295000, s6: 310000, runner: null },
  hours: { range: '12/20–12/31', push: 18, s6: 4, run: 0, upcoming: 3, rank: 5, of: 23 }, attend: null, rank_bind: { bound: true, ids: ['1234567890'] },
  pig: { look: 'snow-pig', name: '雪球', level: 3, title: '少年豬' }, badges: [], since: 1790000000 });

/* ── 純函式 ─────────────────────────────────────────── */
const HEXC = /^#[0-9a-f]{6}$/, CJK = /[\u4e00-\u9fff]/, RAW = /undefined|\[object|NaN|null/;
/* 連結與分頁 */
{ const h = K.readHash('#t=abc.def&p=pig'); ok(h.t === 'abc.def' && h.p === 'pig', 'readHash 基本', h); ok(K.readHash('#p=top&t=a%2Eb').t === 'a.b' && K.readHash('#p=top&t=a.b').p === 'top', 'readHash 順序與解碼');
  for (const x of ['', '#', null, undefined, 3, '#t', '#t=&p=', '#p=__proto__&t=x.y', '#t=%E0%A4%A&p=card', '#' + 'a=1&'.repeat(500)]) { let r; try { r = K.readHash(x); } catch (e) { r = null; } ok(r && typeof r.t === 'string' && (r.p === '' || K.TABS.includes(r.p)), 'readHash 亂輸入不炸：' + String(x).slice(0, 20), r); }
  ok(K.readHash('#t=x.y&p=nope').p === '' && K.tabOf(K.readHash('#t=x.y&p=nope').p) === 'card' && K.tabOf('constructor') === 'card' && K.tabOf(null) === 'card', 'p 不在四個值裡就當 card'); ok(J(K.TABS) === '["card","pig","play","top"]' && K.TABS.every(t => K.tabOf(t) === t), '四個分頁');
  ok(J(K.tabs({ farm: false, game: true })) === '["card","top"]' && J(K.tabs({ farm: true, game: false })) === '["card","pig","top"]' && K.tabOf('play', { farm: true, game: false }) === 'card' && K.tabOf('pig', { farm: false }) === 'card', 'feat 關掉的分頁不出現、指到關掉的分頁回名片', [K.tabs({ farm: false, game: true }), K.tabs({ farm: true, game: false })]);
  const b64 = o => Buffer.from(J(o)).toString('base64url') + '.' + 'A'.repeat(43), now = 1.8e12, dc = K.who(b64({ v: 1, k: 'dc', g: '123456789012345678', m: '2234567890', c: 1, e: 1.8e9 + 60, n: 'Aoi' }), now), qq = K.who(b64({ v: 1, g: 'AbCd0123', m: 'x', c: 1, e: 1.8e9 - 60, n: 'Aoi 示範' }), now);
  ok(dc && !dc.qq && dc.gid === '123456789012345678' && !dc.expired && dc.name === 'Aoi', 'Discord 連結的 gid 是伺服器編號', dc); ok(qq && qq.qq && qq.gid === 'qqg_AbCd0123' && qq.expired && qq.name === 'Aoi 示範', 'QQ 連結的 gid 是 qqg_＋群、過期看得出來', qq);
  for (const x of ['', 'a', 'a.b', '.', 'a.b.c', null, 7, b64([1, 2]), b64('x'), Buffer.from('{bad').toString('base64url') + '.x']) { let r = 1; try { r = K.who(x, now); } catch (e) { r = 'throw'; } ok(r === null, '壞連結回 null：' + String(x).slice(0, 12), r); }
  ok(K.who(b64({ g: '../x?y=1', k: 'dc', e: 1.8e9 + 60 }), now).gid === '' && K.who(b64({ g: 'a b', e: 1 }), now).gid === '', 'gid 有怪字就不用'); }

/* 名片 */
{ const m = K.cardModel(CARD()), cell = (x, k) => x.cells.find(c => c.k === k) || {};
  ok(m.name === 'Aoi' && m.guild === '示範車隊' && m.pig && m.pig.name === '雪球' && m.pig.level === 3 && m.pig.title === '少年豬' && /img\/pig\/snow-pig\.webp$/.test(m.pig.img), '名片：名字、群、小豬', m);
  ok(cell(m, 'push').v === '18' && cell(m, 's6').v === '4' && cell(m, 'run').v === '0' && !cell(m, 'run').empty, '名片：時數；0 就是 0，不是「還沒有」', m.cells); ok(/5/.test(cell(m, 'rank').v) && /23/.test(cell(m, 'rank').v), '名片：名次 第 5／23', cell(m, 'rank'));
  ok(cell(m, 'b1').v === '2.35' && cell(m, 'b2').v === '2.1' && cell(m, 'pw').v === '295,000', '名片：倍率與綜合力', m.cells); ok(m.attend === null && J(m.badges) === '[]' && J(m.ids) === '["1234567890"]' && m.bg === 'taro', '名片：出勤 null、徽章空、綁定的 ID');
  const c2 = CARD(); c2.bonus = { pusher: null, s6: 0, second: null, third: null, runner: null, updated: null }; c2.power = { pusher: null, s6: null, runner: null }; c2.pig = null; c2.hours.rank = null; const m2 = K.cardModel(c2);
  ok(cell(m2, 'b1').empty && cell(m2, 'b1').v === '還沒登記' && cell(m2, 'b2').v === '還沒登記' && cell(m2, 'pw').v === '還沒登記', '沒登記的格子寫「還沒登記」不寫 0', m2.cells); ok(m2.pig === null && cell(m2, 'rank').empty && m2.updated === '', '沒有豬、沒有名次、沒有更新時間');
  const c3 = CARD(); c3.name = '很長的名字'.repeat(8); c3.attend = { rate: 96, ontime: 21, late: 2, noshow: 1, total: 24 }; c3.pig.name = ''; c3.pig.look = '../../etc'; c3.rank_bind = { bound: true, ids: ['1234567890', '12"><img>', 'abc', 123456789, '1'.repeat(30)] }; c3.badges = [{ name: '全勤' }, null, 3, { name: '' }]; c3.bg = 'Taro;x'; const m3 = K.cardModel(c3);
  ok(m3.name.length <= 24 && /…$/.test(m3.name) && m3.size === 's' && K.cardModel(Object.assign(CARD(), { name: 'Aoi' })).size === 'l', '超長暱稱先縮字再截斷', [m3.name, m3.size]); ok(m3.attend && m3.attend.rate === 96 && m3.attend.total === 24, '有出勤才有那一塊'); ok(m3.pig.name === '小豬' && /img\/pig\/pig\.webp$/.test(m3.pig.img), '豬名是空的顯示「小豬」、造型不認得用預設圖', m3.pig);
  ok(J(m3.ids) === '["1234567890","123456789"]' && m3.bg === '', '排名 ID 只留 6–20 位數字、底色代號不對就不用', [m3.ids, m3.bg]); ok(m3.badges.every(x => typeof x === 'string' && x) && m3.badges.includes('全勤'), '徽章只留有名字的', m3.badges);
  ok(K.cardModel(Object.assign(CARD(), { attend: { rate: 0, ontime: 0, late: 0, noshow: 0, total: 0 } })).attend === null, '出勤沒有紀錄不顯示 0');
  for (const x of [null, undefined, 0, 'x', [], {}, { name: null, bonus: 'x', power: 3, hours: [], attend: 'y', pig: 'z', rank_bind: null, badges: 'w' }, { name: 5, guild: {}, hours: { push: 'a', rank: 'b', of: null, range: 9 }, bonus: { pusher: '2.3', updated: 'x' }, pig: { look: {}, name: [], level: 'x', title: null }, rank_bind: { bound: 1, ids: 'x' }, since: -1 }]) {
    let r = null, err = ''; try { r = K.cardModel(x); } catch (e) { err = String(e); } const flat = r ? J([r.name, r.guild, r.range, r.pig, r.cells.map(c => [c.v, c.label, c.unit]), r.multi, r.badges, r.updated, r.since, r.ids]) : 'x';
    ok(r && r.name && r.cells.length >= 7 && r.cells.every(c => typeof c.v === 'string' && c.v && typeof c.label === 'string'), 'cardModel 缺欄位不炸：' + J(x === undefined ? 'undefined' : x).slice(0, 30), err || r); ok(!RAW.test(flat.replace(/"pig":null|,null,/g, ',')), 'cardModel 不會把 null、NaN 當字印出來：' + J(x === undefined ? 'undefined' : x).slice(0, 30), (flat.match(/.{0,20}(undefined|NaN|\[object).{0,10}/) || [flat.slice(0, 200)])[0]); }
  ok(K.when(1798700000) === '12/31 14:53' && K.when(0) === '' && K.when(null) === '' && K.when('x') === '', '時間用台北時間（UTC+8）', K.when(1798700000)); }

/* 底色：8 組＋400 組亂數對比 ≥ 4.5；壞色碼丟掉 */
{ let low = 99; const pairs = v => [['ink', 'panel'], ['ink', 'cell'], ['sub', 'panel'], ['sub', 'cell'], ['onAccent', 'accent']].map(([a, b]) => [K.contrast(v[a], v[b]), a, b]).sort((a, b) => a[0] - b[0])[0];
  const chk = (t, tag) => { const v = K.themeVars(t), bad = Object.keys(v).filter(k => !HEXC.test(v[k])); ok(!bad.length && ['c1', 'c2', 'c3', 'panel', 'ink', 'sub', 'accent'].every(k => k in v), tag + '：值都是 #rrggbb', bad.map(k => k + '=' + v[k])); const w = pairs(v); ok(w[0] >= 4.5, `${tag} 對比 ${w[0].toFixed(2)} ${w[1]}/${w[2]}`); low = Math.min(low, w[0]); return v; };
  for (const b of BGS) { const v = chk(b, '底色 ' + b.name); ok(v.c1 === b.colors[0] && v.panel === b.panel && v.accent === b.accent && v.ink === b.ink, '底色 ' + b.name + '：內建的不該被改動', [v.ink, b.ink]); }
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, rc = () => '#' + ('00000' + Math.floor(rnd() * 16777216).toString(16)).slice(-6);
  for (let i = 0; i < 400; i++) chk({ colors: [rc(), rc(), rc()], panel: rc(), ink: rc(), sub: rc(), accent: rc() }, '亂數 ' + i);
  for (const g of ['#000000', '#ffffff', '#777777', '#808080', '#7f7f7f']) chk({ colors: [g, g, g], panel: g, ink: g, sub: g, accent: g }, '同色 ' + g);
  for (const x of [null, undefined, 3, 'red', [], {}, { colors: 'x' }, { colors: ['red', 'url(x)', '#fff'], panel: 'expression(1)', ink: '#12345', sub: '#1234567', accent: 'javascript:1' }, { colors: [null, {}, 4], panel: ['#ffffff'], ink: { a: 1 } }, { colors: ['#FFAACC;background:url(//x)', '#ffaacc '], panel: ' #ffffff', ink: '#GGGGGG', sub: 'rgb(0,0,0)', accent: '#fff' }]) { let v = null; try { v = chk(x, '壞色碼 ' + J(x === undefined ? 'u' : x).slice(0, 24)); } catch (e) { ok(false, 'themeVars 炸了 ' + J(x), String(e)); } ok(v && !/url|expression|javascript|;|\(/.test(J(v)), '壞色碼被丟掉 ' + J(x === undefined ? 'u' : x).slice(0, 24), v); }
  ok(K.themeVars({ colors: ['#AABBCC'] }).c1 === '#aabbcc' && K.themeVars({ colors: ['#aabbcc'] }).c3 === '#aabbcc', '大寫色碼轉小寫、只給一色就三格同色');
  const L = K.bgList(BGS.concat([{ id: 'Bad Id', name: 'x', colors: ['#ffffff'] }, { id: 'ok', name: '<img src=x onerror=1>很長很長很長很長很長', colors: ['url(x)'] }, null, 'x', { id: '__proto__' }]), themeOf('taro'));
  ok(L.length === 9 && L.every(b => /^[a-z]{1,12}$/.test(b.id) && b.name && b.name.length <= 12 && Object.keys(b.vars).every(k => HEXC.test(b.vars[k]))), '底色清單：代號過白名單、色碼檢查過', L.map(b => b.id)); ok(K.bgList(null).length === 0 && K.bgList('x').length === 0 && K.bgList([{ id: 'oshi', name: '推角的顏色', colors: null }], themeOf('pink'))[0].vars.c1 === '#ffe3ea', '跟推角那一格用 theme 的顏色');
  console.log('最低對比 ' + low.toFixed(2)); }

/* 小豬圖：白名單跟 img/pig/ 一一對應 */
{ ok(PIGS.length === 62 && K.LOOKS.length === 62 && PIGS.every(x => K.LOOKS.includes(x)) && K.LOOKS.every(x => PIGS.includes(x)), '造型白名單跟 img/pig/ 的 62 個檔一樣', [PIGS.filter(x => !K.LOOKS.includes(x)), K.LOOKS.filter(x => !PIGS.includes(x))]);
  for (const x of PIGS) ok(fs.existsSync(path.join(ROOT, K.pigImg(x))) && K.pigImg(x).endsWith('/' + x + '.webp'), '小豬圖 ' + x);
  for (const x of ['', null, undefined, 3, {}, [], '../../x', 'snow-pig.webp', 'snow-pig/../x', 'SNOW-PIG', 'constructor', '__proto__', 'toString', 'https://evil.example/a', 'pig?x=1', ' pig', ['pig']]) ok(/(^|\/)img\/pig\/pig\.webp$/.test(K.pigImg(x)), '造型不在名單用 pig.webp：' + J(x === undefined ? 'u' : x), K.pigImg(x)); }

/* 倒數只用機器人的 now */
{ const D = Date.now; let used = 0; Date.now = () => { used++; return 4e12; };
  ok(K.left(NOW + 90, NOW) === 90 && K.left(NOW + 0.4, NOW) === 1 && K.left(NOW - 5, NOW) === 0 && K.left(NOW, NOW) === 0, 'left 基本'); ok(K.left(null, NOW) === 0 && K.left(NOW + 9, null) === 0 && K.left('x', NOW) === 0 && K.left(NOW + 9, undefined) === 0 && K.left(NaN, NOW) === 0 && K.left(Infinity, NOW) === 0 && K.left({}, []) === 0, 'left 缺值是 0');
  ok(/還要 12 分鐘/.test(K.errText({ status: 409, code: 'limit', msg: 'x', next_at: NOW + 720 }, { now: NOW })), '錯誤裡的倒數也用機器人的 now'); Date.now = D; ok(used === 0, 'left() 不看裝置的鐘', used);
  ok(K.leftText(0) === '' && K.leftText(45) === '還要 45 秒' && K.leftText(720) === '還要 12 分鐘' && K.leftText(3600) === '還要 1 小時' && K.leftText(5400) === '還要 1 小時 30 分鐘' && K.leftText(-3) === '' && K.leftText('x') === '', '還要多久的寫法', [K.leftText(45), K.leftText(720), K.leftText(3600), K.leftText(5400)]); }

/* 錯誤：每個代號都有句子（SPEC-WEB §4.5 那張表） */
{ const say = (st, body, o) => K.errText(K.fail(st, body), o), T = [
    ['200 沒有 pig_api', 200, { ok: true, role: 'member' }, /機器人還沒更新到有這個功能的版本/, /管理員/], ['host_old', 404, { error: '主機還沒更新這個功能', code: 'host_old' }, /機器人還沒更新到有這個功能的版本/, /管理員/], ['bot_not_updated', 404, { error: 'bot_not_updated' }, /機器人還沒更新到有這個功能的版本/, /管理員/],
    ['host_mixed', 503, { error: '主機的檔案版本不一致，請管理員把機器人的檔案整組更新', code: 'host_mixed' }, /檔案版本不一致/, /整組更新/], ['not_pig', 409, { error: '這個群還沒有開豬圈版', code: 'not_pig' }, /這個群還沒有開豬圈版/],
    ['not_registered', 409, { error: '還沒有登記，請先在群裡登記倍率', code: 'not_registered' }, /你還沒有登記/, /先在群裡登記倍率/], ['off', 409, { error: 'x', code: 'off' }, /管理員把這個功能關掉了/], ['limit', 409, { error: '今天已經餵滿三餐了', code: 'limit' }, /今天已經餵滿三餐了/], ['cooldown', 409, { error: '剛餵過', code: 'cooldown' }, /剛餵過/],
    ['no_round', 409, { error: 'x', code: 'no_round' }, /這一局已經失效了/, /再開一局/], ['bad_input', 400, { error: '名字太長了', code: 'bad_input' }, /名字太長了/], ['bad_pig', 400, { error: 'bad_pig', message: '網頁不能送這個動作' }, /網頁不能送這個動作/], ['bad_query', 400, { error: 'bad_query' }, /./],
    ['need_admin', 403, { error: 'x', code: 'need_admin' }, /只有管理員能改這個/], ['401 過期', 401, { error: 'link_expired', message: '個人連結已過期，請在 QQ 群裡打 /sch 重新取得' }, /連結過期了/, /回群裡再打一次指令/], ['401 沒內容', 401, null, /連結過期了/, /回群裡再打一次指令/], ['401 link_bad', 401, { error: 'link_bad' }, /連結/, /回群裡再打一次指令/],
    ['403 no_access', 403, { error: 'no_access', message: '這個連結只能用來設定發出連結的伺服器' }, /這個連結只能看發出連結的那個群/], ['429 too_many', 429, { error: 'too_many', message: '操作太頻繁，請等一下再試' }, /操作太頻繁/, /等一下再試/], ['429 busy', 429, { error: '太快了', code: 'busy' }, /操作太頻繁/, /等一下再試/], ['429 沒內容', 429, null, /操作太頻繁/],
    ['502', 502, { error: 'bot_unreachable' }, /連不上機器人/, /稍後再試/], ['502 沒內容', 502, null, /連不上機器人/, /稍後再試/], ['504', 504, { error: 'bot_timeout' }, /機器人/, /稍後再試/], ['need_login', 401, { error: 'need_login' }, /登入/], ['need_identity', 403, { error: 'need_identity' }, /綁定/]];
  for (const [name, st, body, why, how] of T) { const s = say(st, body); ok(why.test(s) && (!how || how.test(s)) && CJK.test(s), 'errText ' + name, s); ok(!/出了點問題|出了点问题|undefined|\[object|NaN/.test(s) && !/^[a-z_]+$/.test(s), 'errText ' + name + '：不是籠統的錯誤', s); }
  for (const c of ['host_old', 'host_mixed', 'not_pig', 'not_registered', 'off', 'bad_input', 'cooldown', 'limit', 'busy', 'no_round', 'need_admin']) { const s = K.errText({ status: 409, code: c, msg: '', next_at: null }); ok(CJK.test(s) && s.length >= 4 && !/沒有預期到|代號/.test(s), '機器人的代號 ' + c + ' 沒帶句子也有話說', s); }
  ok(K.fail(200, { ok: true, pig_api: 1 }) === null && K.fail(200, { ok: true }).code === 'host_old' && K.fail(200, null).code && K.fail(200, 'x').code && K.fail(200, [1]).code, '200：有 pig_api 才算成功');
  ok(/今天已經餵滿三餐了/.test(say(409, { error: '今天已經餵滿三餐了', code: 'limit', next_at: NOW + 720 }, { now: NOW })) && /還要 12 分鐘/.test(say(409, { error: '今天已經餵滿三餐了', code: 'limit', next_at: NOW + 720 }, { now: NOW })), 'limit＋next_at：機器人那句＋還要多久', say(409, { error: '今天已經餵滿三餐了', code: 'limit', next_at: NOW + 720 }, { now: NOW }));
 ok(/可能已經送出/.test(K.errText({ status: 0, code: 'timeout' }, { write: true })) && /可能已經送出/.test(K.errText({ status: 0, code: 'network' }, { write: true })) && /可能已經送出/.test(say(504, { error: 'bot_timeout' }, { write: true })) && !/可能已經送出/.test(K.errText({ status: 0, code: 'timeout' })), '寫入逾時要說可能已經送出，讀取不用');
  ok(!/可能已經送出/.test(say(409, { error: 'x', code: 'limit' }, { write: true })) && !/可能已經送出/.test(say(400, { error: 'y', code: 'bad_input' }, { write: true })), '機器人明確拒絕的寫入不說可能已經送出'); const odd = say(500, { error: 'weird_new_code' }); ok(CJK.test(odd) && /weird_new_code/.test(odd) && !/出了點問題/.test(odd), '不認得的代號：說得出是哪個代號', odd);
  /* 跟設定頁、班表頁同一套（js/helper-boot.js 的 HelperErr）：白話原因＋下一步＋小字代碼 */
  { const inf = (st, body, o) => K.errInfo(K.fail(st, body), o), py = inf(500, { error: "AttributeError: module 'neko_hub' has no attribute 'PIG'" });
    ok(/可能有檔案沒傳齊/.test(py.why) && /neko_hub\.py/.test(py.how) && py.note === 'AttributeError neko_hub.PIG 500' && py.show && !/has no attribute|module '/.test(py.why + py.how), '機器人沒接住的例外：白話＋可能要補傳的檔＋小字代碼，不照登原文', py);
    const mix = inf(503, { error: '主機的檔案版本不一致', code: 'host_mixed', files: ['pig_farm.py', '../x', 'neko_hub.py'] }); ok(/版本不一致/.test(mix.why) && /要補傳的檔：pig_farm\.py、neko_hub\.py/.test(mix.how) && !/\.\./.test(mix.how) && mix.note === 'host_mixed 503' && mix.show, 'host_mixed 帶 files：列出要補傳的檔（檔名過白名單）', mix);
    const bare = inf(409, { error: 'x', code: 'host_mixed' }); ok(K.errInfo({ status: 503, code: 'host_mixed', msg: '' }).why === '機器人主機上的檔案新舊混在一起，請機器人管理員把整包重新上傳', 'host_mixed 沒帶句子：用共用的那一句', bare);
    for (const [st, body, re, note] of [[500, { error: 'bot_files_mismatch', message: '機器人的檔案版本不一致，請把這次更新的檔案全部重新上傳' }, /全部重新上傳/, 'bot_files_mismatch 500'], [500, { error: 'bot_error', message: '機器人的程式出錯了，請通知管理員' }, /程式出錯/, 'bot_error 500'],
      [502, { error: 'bot_auth_failed', message: '網站與機器人之間的驗證失敗，請通知管理員', upstream: 'bad_ts' }, /驗證失敗/, 'bot_auth_failed 502'], [502, { error: 'bot_gateway_error', upstream: 500 }, /有回應但出錯了（500）/, 'bot_gateway_error 500'], [500, { error: 'server_error' }, /網站出了點問題/, 'server_error 500']]) {
      const x = inf(st, body); ok(re.test(x.why) && x.note === note && x.show && !/連不上機器人/.test(x.why), '後端的固定代碼 ' + note + '：說得出真正原因', x); }
    for (const [st, body] of [[409, { error: '今天已經餵滿三餐了', code: 'limit' }], [401, { error: 'link_expired' }], [409, { error: 'x', code: 'off' }], [429, null], [400, { error: '名字太長了', code: 'bad_input' }]]) ok(inf(st, body).show === false, '你自己的狀態不印小字代碼 ' + st + ' ' + J(body), inf(st, body));
    const pg = K.errInfo(new TypeError('boom')); ok(/這一頁讀不懂/.test(pg.why) && /boom/.test(pg.note) && pg.show, '頁面自己炸掉：說版本可能不一致，小字帶例外名稱', pg);
    const cn = K.errText(K.fail(500, { error: "ImportError: cannot import name 'API' from 'pig_farm'" }), { cn: true }); ok(/文件没传齐/.test(cn) && /pig_farm\.py/.test(cn) && /（ImportError pig_farm\.API 500）$/.test(cn), 'QQ 身分：簡體的句子，代碼放最後', cn);
    const noH = {}; noH.globalThis = noH; noH.window = noH; vm.runInNewContext(kit, noH); const x0 = noH.PigKit.errInfo(noH.PigKit.fail(500, { error: 'weird_new_code' })); ok(CJK.test(x0.why) && x0.note === 'weird_new_code 500' && x0.show, 'js/helper-boot.js 沒載到：照樣有句子與代碼', x0); ok(K.errInfo(K.fail(520, null)).note === 'HTTP 520', '只有狀態碼：小字寫 HTTP 520', K.errInfo(K.fail(520, null))); }
  const evil = say(400, { error: '<img src=x onerror=1>', code: 'bad_input' }); ok(typeof evil === 'string' && evil.includes('<img src=x'), '句子原樣當字串回（畫面用 textContent）'); ok(say(400, { error: 'x'.repeat(5000), code: 'bad_input' }).length < 400, '超長的句子截短');
  for (const x of [[0, null], [NaN, undefined], ['x', 'y'], [500, []], [409, { error: {}, code: [] }], [409, { error: null, code: 'limit', next_at: 'x' }], [200, { pig_api: 'x' }]]) { let s = ''; try { s = say(x[0], x[1]); } catch (e) { s = ''; } ok(typeof s === 'string' && CJK.test(s) && !/undefined|\[object|NaN/.test(s), 'errText 亂輸入不炸 ' + J(x), s); } }

/* 圖與行事曆 */
{ const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  ok(K.imgOk(PNG) && K.imgOk('data:image/jpeg;base64,/9j/4AAQSkZJRg==') && K.imgOk('data:image/jpeg;base64,' + 'A'.repeat(1400000)), '圖：只收 data:image/jpeg|png');
  for (const x of ['', null, undefined, 3, {}, ['data:image/png;base64,AAAA'], 'https://evil.example/a.jpg', 'javascript:alert(1)', 'data:text/html;base64,PGI+', 'data:image/svg+xml;base64,PHN2Zz4=', ' ' + PNG, 'DATA:image/png;base64,AAAA', 'data:image/png,AAAA', 'data:image/png;base64,AAAA"><img src=x>', 'data:image/png;base64,', 'data:image/gif;base64,AAAA', 'data:image/png;base64,AA AA', 'data:image/jpeg;base64,' + 'A'.repeat(3100000)]) ok(K.imgOk(x) === false, '圖：不收 ' + J(x === undefined ? 'u' : x).slice(0, 40), K.imgOk(x));
  const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:示範車隊 推車 #1&x=<b>\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n', h = K.icsHref(ICS);
  ok(/^data:text\/calendar;charset=utf-8,/.test(h) && decodeURIComponent(h.split(',').slice(1).join(',')) === ICS && !/[<>#\s"]/.test(h), '行事曆連結：整份編碼過', h.slice(0, 60)); for (const x of ['', null, 3, {}, '<html>', 'javascript:alert(1)', ' BEGIN:VCALENDAR\r\n', 'BEGIN:VCALENDAR', 'x'.repeat(10) + ICS]) ok(K.icsHref(x) === '', '行事曆：不是 ics 就不給連結 ' + J(x).slice(0, 24), K.icsHref(x)); }

/* 防重送代號 */
{ const S = new Set(); for (let i = 0; i < 2000; i++) S.add(K.rid()); ok(S.size === 2000 && [...S].every(x => /^[A-Za-z0-9_-]{8,24}$/.test(x)), 'rid：格式對、不重複', [...S].slice(0, 2)); let i = 0; ok(K.rid(() => (i++ % 64) / 64) === K.rid((() => { let k = 0; return () => (k++ % 64) / 64; })()) && /^[A-Za-z0-9_-]{16}$/.test(K.rid(() => 0.999999)), 'rid：給亂數函式就照它'); }

/* 接飼料：固定種子的計分、分數上限 */
{ const C = K.catchGame, play = (g, pick, dt) => { let guard = 0; while (!g.over && guard++ < 1e5) { const nx = g.items.filter(it => !it.got && it.at > g.t).sort((a, b) => a.at - b.at)[0]; if (nx) pick(g, nx); C.tick(g, dt || 0.05); } return g; }, perfect = (g, nx) => C.move(g, nx.kind === 3 ? (nx.lane + 1) % C.LANES : nx.lane);
  const a = C.make({ seed: 7, seconds: 30 }), b = C.make({ seed: 7, seconds: 30 }), c = C.make({ seed: 8, seconds: 30 }); ok(J(a.items) === J(b.items) && J(a.items) !== J(c.items) && a.cap === 120 && a.seconds === 30 && !a.over && a.score === 0, '同一個種子出同一局、上限＝秒數×4', [a.items.length, a.cap]);
  ok(a.items.length >= 40 && a.items.every((it, i) => Number.isInteger(it.lane) && it.lane >= 0 && it.lane < C.LANES && [1, 2, 3].includes(it.kind) && it.at > 0 && it.at <= 30 && (!i || it.lane !== a.items[i - 1].lane) && (!i || it.at > a.items[i - 1].at)), '掉下來的東西：五條路之內、連續兩個不同路、時間遞增', a.items.slice(0, 3));
  play(a, perfect); play(b, perfect, 0.016); ok(a.over && a.t === 30 && a.score === C.best(a) && a.score === b.score && a.score <= a.cap && a.score > 0, '全接到＝best()，每格 0.05 秒與 0.016 秒算出來一樣', [a.score, b.score, C.best(a)]);
  const s7 = a.score; ok(play(C.make({ seed: 7, seconds: 30 }), perfect).score === s7 && Number.isInteger(s7), '固定種子的分數每次一樣（種子 7：' + s7 + ' 分）');
  const idle = play(C.make({ seed: 7, seconds: 30 }), () => {}), idle2 = play(C.make({ seed: 7, seconds: 30 }), () => {}, 0.2); ok(idle.score === idle2.score && idle.score >= 0 && idle.score < s7 && idle.hit + idle.miss <= idle.items.length, '站著不動的分數固定、比全接到少', [idle.score, s7]);
  const mud = play(C.make({ seed: 7, seconds: 30 }), (g, nx) => C.move(g, nx.kind === 3 ? nx.lane : (nx.lane + 1) % C.LANES)); ok(mud.score === 0, '只接泥巴：分數不會扣到 0 以下', mud.score);
  let worst = 999, top = 0; for (let sd = 1; sd <= 300; sd++) { const g = play(C.make({ seed: sd, seconds: 30 }), perfect, 0.1); worst = Math.min(worst, g.score); top = Math.max(top, g.score); ok(g.score <= g.cap && g.score === C.best(g) && Number.isInteger(g.score), '種子 ' + sd + ' 的分數不超過上限', [g.score, g.cap]); } ok(worst >= 25, '每一局全接到都拿得到最高檔（25 分）', worst); console.log('接飼料 300 局全接到：最低 ' + worst + '、最高 ' + top + ' 分（上限 120）');
  const g5 = C.make({ seed: 3, seconds: 5 }); for (const it of g5.items) it.kind = 2; for (let i = 0; i < 40; i++) g5.items.push({ at: 4.5 + i / 1000, lane: 2, kind: 2, got: 0 }); C.move(g5, 2); for (const it of g5.items) it.lane = 2; play(g5, () => {}); ok(g5.score === g5.cap && g5.cap === 20, '分數被夾在上限', [g5.score, g5.cap]);
  ok(C.make({ seconds: 1 }).seconds >= 5 && C.make({ seconds: 99999 }).seconds <= 120 && C.make({ seconds: 'x' }).seconds === 30 && C.make().seconds === 30 && C.make(null).cap === 120, '秒數夾在合理範圍');
  const t = C.make({ seed: 1, seconds: 30 }); C.tick(t, 999); ok(t.t <= 0.25, '一次最多往前 0.25 秒（分頁卡住回來不會跳完）', t.t); C.tick(t, -5); C.tick(t, NaN); C.tick(t, 'x'); ok(t.t <= 0.25 && !t.over, '怪的 dt 不會倒退或壞掉', t.t);
  const o = play(C.make({ seed: 2, seconds: 30 }), perfect), fin = [o.score, o.t, o.hit]; C.tick(o, 0.25); C.move(o, 0); C.tap(o, 1); ok(o.over && J([o.score, o.t, o.hit]) === J(fin), '結束之後不再計分');
  C.move(t, 99); const hi = t.lane; C.move(t, -99); const lo = t.lane; C.move(t, 'x'); ok(hi === C.LANES - 1 && lo === 0 && Number.isInteger(t.lane), '豬不會跑出五條路', [hi, lo, t.lane]);
  ok(C.tier(27, [10, 25]) === 2 && C.tier(25, [10, 25]) === 2 && C.tier(24, [10, 25]) === 1 && C.tier(10, [10, 25]) === 1 && C.tier(9, [10, 25]) === 0 && C.tier(5, null) === 0 && C.tier(5, ['x', null, 3]) === 1, '分檔：tiers 裡 ≤ 分數的個數');
  const st = C.make({ seed: 7, seconds: 30, still: true }); let got = 0, guard = 0; while (!st.over && guard++ < 1e4) { for (const v of C.view(st)) if (v.kind !== 3 && C.tap(st, v.lane)) got++; C.tick(st, 0.1); } ok(st.over && got > 20 && st.score <= st.cap && st.score > 0 && C.tap(st, 2) === null, '靜態玩法（減少動態效果）：點得到、有上限', [got, st.score]);
  ok(C.view(C.make({ seed: 7 })).every(v => v.y >= 0 && v.y <= 1) && play(C.make({ seed: 9 }), (g) => { if (!C.view(g).every(v => v.y >= -0.01 && v.y <= 1.01 && v.lane >= 0 && v.lane < C.LANES)) g.bad = 1; }).bad !== 1, '畫面上的東西都在範圍裡'); }

/* 示範資料：形狀跟機器人一樣、名字只有編的那幾個 */
try { const db = { console, Date, Math }; db.globalThis = db; db.window = db; vm.runInNewContext(demo, db); const mk = db.PigDemo; ok(typeof mk === 'function', 'js/pig-demo.js 提供 PigDemo');
  if (typeof mk === 'function') { const bot = mk({}), names = [], walk = (o, k) => { if (Array.isArray(o)) o.forEach(x => walk(x, k)); else if (o && typeof o === 'object') for (const x in o) walk(o[x], x); else if (typeof o === 'string' && ['name', 'owner', 'guild'].includes(k)) names.push([k, o]); }, all = {};
    for (const q of [{ part: 'card' }, { part: 'farm' }, { part: 'farm_top', page: 1 }, { part: 'farm_top', page: 2 }, { part: 'game' }, { part: 'hours' }, { part: 'ics' }]) { const r = bot(q, null); all[q.part + (q.page || '')] = r.json; ok(r.status === 200 && K.fail(r.status, r.json) === null && Number.isInteger(r.json.now), '示範 ' + q.part + '：跟機器人一樣帶 pig_api 與 now', r.status); walk(r.json, ''); }
    const who = names.filter(([k, v]) => k === 'owner' || k === 'guild' ? !/^(|Aoi( \d{1,2})?|示範車隊)$/.test(v) : !/^(|Aoi( \d{1,2})?|示範車隊|shifts\.ics|[\u4e00-\u9fff]{1,6}|[\u4e00-\u9fff]{2,4} ?S?\d?)$/.test(v)); ok(!who.length && names.length > 30, '示範的名字只有 Aoi、Aoi N、示範車隊', who.slice(0, 5));
    const c = all.card.card, m = K.cardModel(c); ok(m.name === 'Aoi' && m.guild === '示範車隊' && m.pig && c.bgs.length === 8 && c.bgs.every(b => K.bgList([b], c.theme).length === 1) && J(Object.keys(all.card.feat).sort()) === J(['attend', 'card', 'farm', 'game', 'hours', 'ics']), '示範名片的形狀', Object.keys(c));
    const f = all.farm.farm; ok(f.pig && f.bars.length >= 3 && f.acts.some(a => a.id === 'feed') && f.acts.every(a => 'can' in a && 'left' in a && 'cost' in a && 'label' in a) && f.name_max === 8 && Array.isArray(f.sources) && f.log.length <= 10, '示範小豬的形狀'); ok(all.farm_top1.rows.length === 20 && all.farm_top2.rows.length === 3 && all.farm_top1.rows.every(r => !('uid' in r) && PIGS.includes(r.look)) && all.farm_top1.rows.filter(r => r.me).length === 1, '示範排行：20 筆一頁、沒有 uid、造型都有圖');
    ok(all.game.games.map(g => g.kind).sort().join() === 'catch,draw' && all.game.today.max === 30 && all.hours.push.every(r => !('uid' in r)) && K.icsHref(all.ics.ics) && all.ics.count === 3, '示範小遊戲、時數、行事曆的形狀');
    const r1 = bot({}, { action: 'farm_act', act: 'feed', rid: 'abcdefgh12345678', gid: 'demo' }), r2 = bot({}, { action: 'farm_act', act: 'feed', rid: 'abcdefgh12345678', gid: 'demo' }); ok(r1.status === 200 && J(r1.json.farm.bars) === J(r2.json.farm.bars), '示範：同一個 rid 重送只算一次', [r1.status, r2.status]);
    const mb = mk({ member: true }); ok(!('admin' in mb({ part: 'card' }, null).json) && mb({}, { action: 'farm_cfg', farm: false }).status === 403, '示範的成員身分沒有管理員區'); const e = mk({ err: 'not_pig' })({ part: 'card' }, null); ok(/還沒有開豬圈版/.test(K.errText(K.fail(e.status, e.json))), '示範的錯誤畫面用同一套句子'); } } catch (e) { ok(false, '示範資料跑不起來（只能用 Date、Math，不能碰畫面或連網）', String(e)); }

/* ── 原始碼檢查 ─────────────────────────────────────── */
const SRC = { 'js/pigkit.js': kit, 'js/pig.js': js, 'js/pig-demo.js': demo };
for (const f in SRC) {
  const s = SRC[f], code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\[[^\]\n]*`[^\]\n]*\]/g, '[]');   // 正規式字元組裡的反引號不算樣板字串
  ok(!/innerHTML|outerHTML|insertAdjacent|document\.write|\beval\(|new Function|srcdoc|createContextualFragment|DOMParser|parseFromString|setHTML|set(Timeout|Interval)\(\s*['"]/.test(s), f + '：不能用 innerHTML 類');
  const old = code.match(/\?\?=?|\|\|=|&&=|\?\.[a-zA-Z(\[]|\(\?<[=!]|\.at\(|findLast|structuredClone|replaceAll|roundRect|OffscreenCanvas|createImageBitmap|=>|\blet \b|\bconst \b|`|\basync\b|\bawait\b|\.flat(Map)?\(|Object\.fromEntries|\.matchAll\(/);
  ok(!old, f + '：舊 iPad 不認得的寫法', old && old[0]);
  ok(!/localStorage/.test(code) || !/(token|gid|name|guild)/i.test((code.match(/localStorage[^;]{0,120}/g) || []).join(' ')), f + '：token、gid、名字不能進 localStorage');
  ok(!/qqg_[A-Za-z0-9]{6}|sk-[A-Za-z0-9]{8}|\b\d{15,}\b/.test(code.replace(/123456789012345678/g, '')), f + '：沒有寫死群號或金鑰');
}
ok(!/\p{Extended_Pictographic}/u.test((kit + js + demo + html + css).replace(/[0-9#*©®™]/g, '')), '不能有 emoji', ((kit + js + demo + html + css).replace(/[0-9#*©®™]/g, '').match(/.{0,12}\p{Extended_Pictographic}.{0,6}/u) || [''])[0]);
ok(/name="robots" content="noindex, ?nofollow/.test(html) && /name="referrer" content="no-referrer"/.test(html), 'pig.html 要有 noindex 與 no-referrer');
ok(/name="color-scheme" content="light"/.test(html) && /id="app"/.test(html) && /id="nav"/.test(html) && /id="toast"/.test(html), 'pig.html 的骨架（#app、#nav、#toast、color-scheme）');
ok(!/<script(?![^>]*\bsrc=)/.test(html) && !/ on\w+=/.test(html) && !/javascript:/i.test(html), 'pig.html 沒有行內程式');
for (const m of html.matchAll(/(?:src|href)="([^"#?]+)[^"]*"/g)) if (!/^(https?:)?\/\//.test(m[1]) && !/^data:/.test(m[1])) ok(fs.existsSync(path.join(ROOT, m[1].replace(/^\//, ''))), 'pig.html 引用的檔案在：' + m[1]);
ok(!/https?:\/\/|\/\/[a-z0-9-]+\.[a-z]{2,}/i.test(demo), 'js/pig-demo.js 不能有網址'); ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|import\(/.test(demo), 'js/pig-demo.js 不連網');
{ /* 示範裡的人名、群名只能是編的那幾個（小豬名是另外一組編的，不檢查） */
  const who = [...demo.matchAll(/["']?(?:name|owner|guild)["']?\s*:\s*(["'])((?:(?!\1).)*)\1/g)].map(m => m[2]).filter(s => s && !/^(Aoi( \d)?|示範車隊|示范车队|[\u4e00-\u9fff]{1,6}|[a-z.]+\.ics)$/.test(s));
  ok(!who.length, '示範的名字只有編的那幾個', who); ok(!/\b\d{9,}\b/.test(demo.replace(/123456789012345678|1234567890|1[5-9]\d{8}(?:000)?/g, '')), '示範沒有像帳號的長數字');
}
{ /* vercel.json：/pig、/pig.html 的標頭照 /qq、/qq.html 那兩條 */
  const R = (JSON.parse(rd('vercel.json')).routes || []), of = x => R.filter(r => r.src === x), low = h => Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  for (const [a, b] of [['/pig', '/qq'], ['/pig.html', '/qq.html']]) { const r = of(a), q = of(b), h = low(r[0] && r[0].headers); ok(r.length === 1 && r[0].dest === '/pig.html', 'vercel.json 有 ' + a + ' 這一條', r.length);
    ok(/noindex/.test(h['x-robots-tag'] || '') && /nofollow/.test(h['x-robots-tag'] || '') && h['referrer-policy'] === 'no-referrer' && h['x-content-type-options'] === 'nosniff', 'vercel.json ' + a + ' 的標頭有 noindex 與 no-referrer', h); ok(q.length === 1 && J(low(q[0].headers)) === J(h), 'vercel.json ' + a + ' 的標頭跟 ' + b + ' 一樣', [h, q[0] && q[0].headers]);
    ok(R.findIndex(x => x.src === a) < R.findIndex(x => /^\/\(\.\*\)|^\/\.\*/.test(x.src || '')) || R.findIndex(x => /^\/\(\.\*\)|^\/\.\*/.test(x.src || '')) < 0, 'vercel.json ' + a + ' 排在通用規則前面'); } }

const WEB = process.argv.find(a => /^--web(=|$)/.test(a)); if (WEB) await web(WEB.slice(6).split(',').filter(Boolean));
for (const t of TODO) console.log('待頁面那組處理（不算失敗）：' + t);
console.log(bad ? `pig-page：${bad} 項沒過（共 ${n}）` : `pig-page：全部通過（${n}）`); process.exit(bad ? 1 : 0);

/* ── 瀏覽器 ─────────────────────────────────────────── */
async function web(only) {
  const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
  const TY = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png', json: 'application/json' }, SHOT = process.env.PIG_SHOT || '';
  const srv = http.createServer((q, r) => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname); try { if (p.includes('..')) throw 0; const b = fs.readFileSync(path.join(ROOT, p)); r.writeHead(200, { 'content-type': TY[p.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); } catch (e) { r.writeHead(404); r.end(''); } }).listen(0, '127.0.0.1');
  await new Promise(f => srv.once('listening', f)); const BASE = 'http://127.0.0.1:' + srv.address().port, API = 'games.project-sekai-center.com', G = '123456789012345678', QG = 'AbCdEf0123456789AbCdEf0123456789';
  const tok = (kind, e) => Buffer.from(J(kind === 'qq' ? { v: 1, g: QG, m: 'Mm0123456789Mm0123456789Mm012345', c: 1, e: Math.floor(Date.now() / 1000) + (e == null ? 1800 : e), n: 'Aoi' } : { v: 1, k: 'dc', g: G, m: '2234567890', c: 1, e: Math.floor(Date.now() / 1000) + (e == null ? 1800 : e), n: 'Aoi' })).toString('base64url') + '.' + 'A'.repeat(43);
  const PIX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', EVIL = '<img src=x onerror=window.__x=1>';
  const launch = { headless: true, args: ['--no-sandbox'] }; if (process.env.CHROME) launch.executablePath = process.env.CHROME; const br = await pw.chromium.launch(launch);

  /* 假機器人。F.fail[代號]＝[狀態, 回應]、'abort'（斷線）或函式；代號是 part、action 或 '*'。F.once 同樣的形狀但只用一次 */
  let F, log;
  const reset = o => { log = []; F = Object.assign({ role: 'member', platform: 'dc', registered: true, feat: { card: true, farm: true, game: true, hours: true, ics: true, attend: false }, admin: { farm: true, game: true, card: true }, card: CARD(), fail: {}, once: {}, meals: 2, feed: 42, pigName: '雪球', label: '餵一餐', left: { catch: 2, fortune: 1 }, got: 4, best: 31, image: PIX, ics: 3, tops: 23, seconds: 30, hide: false, guilds: null, rounds: 0, gid: G }, o || {}); };
  const farm = () => ({ pig: { look: 'snow-pig', name: F.pigName, level: 3, title: '少年豬', thin: !!F.thin, progress: { value: 40, max: 220, label: '離下一階' } },
    bars: [{ id: 'meals', label: '今天餵了', value: F.meals, max: 3 }, { id: 'shift', label: '今天排班飼料', value: 42, max: 80 }, { id: 'game', label: '今天小遊戲飼料', value: 16, max: 30 }], feed: F.feed,
    acts: [{ id: 'feed', label: F.label, cost: 30, left: 3 - F.meals, max: 3, next_at: F.meals >= 3 ? NOW + 720 : null, can: F.meals < 3 && F.feed >= 30, why: F.meals >= 3 ? '' : F.feed < 30 ? '飼料不夠' : '' }, { id: 'open', label: '開造型券', cost: 0, left: 1, max: 9, next_at: null, can: true, why: '' }],
    can_rename: true, name_max: 8, sources: [{ label: '跑完一小時', note: '+6，一天最多 8 小時' }], log: [{ at: NOW - 10000, text: '餵了一餐，長大 30' }] });
  const games = () => [{ id: 'catch', kind: 'catch', name: '接飼料', note: '30 秒，接越多越好', left: F.left.catch, max: 3, next_at: F.left.catch ? null : NOW + 3600, seconds: 30, tiers: [10, 25], prize: [0, 1, 2], best: F.best },
    { id: 'fortune', kind: 'draw', name: '每日運勢', note: '一天一次', left: F.left.fortune, max: 1, next_at: F.left.fortune ? null : NOW + 3600 }, { id: 'later', kind: 'someday', name: '以後才有的', note: '', left: 1, max: 1, next_at: null }];
  const get = q => {
    const part = q.get('part'), base = { ok: true, pig_api: 1, now: NOW }; if (!F.registered) return [200, { ok: true, pig_api: 1, registered: false }];
    if (part === 'card' && q.get('img') === '1') return [200, Object.assign({}, base, { image: F.image, w: 1060, h: 980 })];
    if (part === 'card') { const o = Object.assign({}, base, { role: F.role, platform: F.platform, registered: true, feat: F.feat, card: F.card }); if (F.role === 'admin') o.admin = F.admin; return [200, o]; }
    if (part === 'farm') return [200, Object.assign({}, base, { registered: true, farm: F.feat.farm ? farm() : { off: true } })];
    if (part === 'farm_top') { const pg = +q.get('page') || 1, rows = []; for (let i = (pg - 1) * 20; i < Math.min(F.tops, pg * 20); i++) rows.push({ rank: i + 1, owner: i === 4 ? 'Aoi' : F.hide ? '' : i === 0 ? F.owner || 'Aoi 2' : 'Aoi ' + (i + 2), pig: i === 0 ? F.topPig || '年糕' : '麻糬' + i, look: PIGS[i % PIGS.length], level: Math.max(1, 7 - (i >> 2)), me: i === 4 }); return [200, Object.assign({}, base, { page: pg, pages: Math.ceil(F.tops / 20), rows, me: { rank: 5, level: 3 } })]; }
    if (part === 'game') return [200, Object.assign({}, base, { today: { got: F.got, max: 30 }, games: F.feat.game ? games() : [] })];
    if (part === 'hours') return [200, Object.assign({}, base, { range: '12/20–12/31', push: [{ rank: 1, name: F.hide ? '' : F.owner || 'Aoi 2', hours: 31, me: false }, { rank: 2, name: 'Aoi', hours: 18, me: true }], run: [{ rank: 1, name: 'Aoi', hours: 12, me: true }], me: { push: 18, s6: 4, run: 12, upcoming: 3 } })];
    if (part === 'ics') return [200, Object.assign({}, base, { name: 'shifts.ics', ics: F.ics ? 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nSUMMARY:示範車隊 推車\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n' : '', count: F.ics })];
    return [200, { ok: true, role: F.role }];   // 舊主機：不認得的 part 回 200 但沒有 pig_api
  };
  const post = b => {
    const a = b.action;
    if (a === 'me') { if (b.card_bg !== undefined) { F.card.bg = b.card_bg || 'cream'; F.card.theme = themeOf(F.card.bg); } return [200, { ok: true, pig_api: 1, me: { card_bg: F.card.bg, color: F.card.color, avatar: null } }]; }
    if (a === 'farm_act') { if (b.act === 'feed') { if (F.meals >= 3) return [409, { error: '今天已經餵滿三餐了', code: 'limit', next_at: NOW + 720 }]; F.meals++; F.feed -= 30; } return [200, { ok: true, pig_api: 1, now: NOW, farm: farm(), text: '餵了一餐，長大 30' }]; }
    if (a === 'farm_name') { F.pigName = String(b.name); return [200, { ok: true, pig_api: 1, now: NOW, farm: farm() }]; }
    if (a === 'game_draw') { if (!F.left.fortune) return [409, { error: '今天抽過了', code: 'limit', next_at: NOW + 3600 }]; F.left.fortune--; F.got += 7; return [200, { ok: true, pig_api: 1, now: NOW, result: { title: '大吉', text: '今天適合多跑兩小時', feed: 7 }, games: games(), today: { got: F.got, max: 30 } }]; }
    if (a === 'game_start') { if (!F.left.catch) return [409, { error: '今天的次數用完了', code: 'limit', next_at: NOW + 3600 }]; F.rounds++; return [200, { ok: true, pig_api: 1, round: 'R' + String(F.rounds).padStart(21, '0'), seconds: F.seconds, now: NOW }]; }
    if (a === 'game_end') { const sc = Math.max(0, Math.min(120, b.score | 0)), tier = [10, 25].filter(t => t <= sc).length; F.left.catch--; F.got += tier; F.best = Math.max(F.best, sc); return [200, { ok: true, pig_api: 1, now: NOW, result: { score: sc, tier, feed: tier, best: F.best }, games: games(), today: { got: F.got, max: 30 } }]; }
    if (a === 'farm_cfg') { if (F.role !== 'admin') return [403, { error: '只有管理員能改', code: 'need_admin' }]; for (const k of ['farm', 'game', 'card']) if (typeof b[k] === 'boolean') F.admin[k] = b[k]; F.feat = Object.assign({}, F.feat, { farm: F.admin.farm !== false, game: F.admin.farm !== false && F.admin.game !== false, card: F.admin.card !== false }); /* 真的機器人的 feat 跟著開關走，頁面切完會重讀名片 */ return [200, { ok: true, pig_api: 1, admin: F.admin }]; }
    return [400, { error: 'bad_pig', message: '網頁不能送這個動作' }];
  };
  const answer = async (key, def) => { let f = F.once[key] || F.once['*']; if (f) { delete F.once[F.once[key] ? key : '*']; } else f = F.fail[key] || F.fail['*']; if (typeof f === 'function') f = await f(); f = f || def(); return F.wrap && Array.isArray(f) && f[2] !== 'raw' ? [f[0], F.wrap(f[1])] : f; };

  /* 開一頁：o.t＝'dc'｜'qq'｜null（不帶連結）｜完整 token；o.path 直接指定網址；o.tab 開哪個分頁；o.clock 用假時鐘 */
  const open = async (o = {}) => {
    const ctx = await br.newContext({ viewport: { width: o.w || 390, height: o.h || 844 }, hasTouch: o.touch !== false, reducedMotion: o.calm ? 'reduce' : 'no-preference' }), p = await ctx.newPage(), s = { p, ctx, errs: [], net: [], nav: [] };
    p.setDefaultTimeout(5000); p.on('pageerror', e => s.errs.push(e.message)); p.on('framenavigated', f => { if (f === p.mainFrame()) s.nav.push(f.url()); }); p.on('dialog', d => { s.errs.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });
    await ctx.addInitScript(() => { window.__f = []; const of = window.fetch; window.fetch = function (u, i) { try { const h = (i && i.headers) || {}; window.__f.push({ u: String(u && u.url || u), c: (i && i.credentials) || '', link: h['X-Car-Link'] || (h.get && h.get('X-Car-Link')) || '' }); } catch (e) {} return of.apply(this, arguments); }; const ox = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function () { window.__f.push({ u: 'xhr', c: this.withCredentials ? 'include' : 'omit', link: '' }); return ox.apply(this, arguments); }; });
    await ctx.route(u => !u.href.startsWith(BASE), async r => {
      const q = r.request(), U = new URL(q.url()); if (U.protocol === 'data:' || U.protocol === 'blob:') return r.continue();
      if (U.hostname !== API && U.hostname !== '127.0.0.1') { if (!/^(fonts\.|storage\.)/.test(U.hostname)) s.net.push(q.url()); return r.abort(); }
      s.net.push(q.url()); const H = { 'access-control-allow-origin': BASE, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'Content-Type, X-Car-Link', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'content-type': 'application/json' };
      if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
      const send = x => x === 'abort' ? r.abort('timedout') : x === 'text' ? r.fulfill({ status: 404, headers: Object.assign({}, H, { 'content-type': 'text/plain' }), body: '404: Not Found' }) : x[2] === 'raw' ? r.fulfill({ status: x[0], headers: Object.assign({}, H, { 'content-type': 'text/html; charset=utf-8' }), body: x[1] }) : r.fulfill({ status: x[0], headers: H, body: J(x[1]) });
      let b = null; try { b = q.method() === 'POST' ? q.postDataJSON() : null; } catch (e) {} const hd = q.headers(), e = { m: q.method(), path: U.pathname, q: Object.fromEntries(U.searchParams), dup: [...U.searchParams.keys()].length !== new Set(U.searchParams.keys()).size, part: U.searchParams.get('part') || '', b, act: b && b.action || '', link: hd['x-car-link'] || '', at: Date.now() }; log.push(e);
      try {
        if (U.pathname === '/car/api/car/me') return send(await answer('guilds', () => F.guilds ? [200, { guilds: F.guilds }] : [401, { error: 'need_login' }]));
        if (U.pathname !== '/car/api/neko') return send([404, { error: 'not_found' }]);
        /* 跟真的後端一樣：個人連結的請求，網址的 gid 要剛好一個，寫入時還要等於內容的 gid，不然 403（worker/src/carlink.js 的 dcScopeOk） */
        if (e.link && (U.searchParams.getAll('gid').length !== 1 || (e.m === 'POST' && (!b || b.gid !== U.searchParams.get('gid'))))) { s.errs.push('請求的網址沒有帶對 gid：' + e.m + ' ' + U.search + ' ' + J(b).slice(0, 80)); return send([403, { error: 'no_access', message: '這個連結只能用來設定發出連結的伺服器' }]); }
        return send(q.method() === 'POST' ? await answer(e.act, () => post(b)) : await answer(e.part + (e.q.img === '1' ? '_img' : ''), () => get(U.searchParams)));
      } catch (x) { s.errs.push('假機器人：' + String(x && x.stack || x).slice(0, 300)); return r.abort(); }
    });
    if (o.drop) await ctx.route(u => u.href.startsWith(BASE) && o.drop.test(u.pathname), r => r.abort());   // 假裝某個檔沒載到（部署到一半、快取是舊的）
    if (o.clock) await p.clock.install();
    const t = o.t === undefined ? 'dc' : o.t, T = t === 'dc' || t === 'qq' ? tok(t) : t; s.tok = T;
    await p.goto(BASE + (o.path || '/pig.html' + (T ? '#t=' + T + '&p=' + (o.tab || 'card') : o.tab ? '#p=' + o.tab : '')));
    if (o.wait !== false) await has(p, o.wait || /Aoi|雪球|接飼料|接饲料|12\/20/);
    return s;
  };
  const text = p => p.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('[aria-label],[title],[alt],[placeholder]')].map(e => ['aria-label', 'title', 'alt', 'placeholder'].map(k => e.getAttribute(k) || '').join(' ')).join(' '));
  const has = (p, t, ms) => p.waitForFunction(x => { const s = document.body.innerText; return x.re ? new RegExp(x.re).test(s) : s.includes(x.s); }, t instanceof RegExp ? { re: t.source } : { s: t }, { timeout: ms || 6000 }).then(() => true, () => false);
  const until = async (f, ms) => { for (let i = 0; i < (ms || 5000) / 50; i++) { if (await f()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
  const K_ = k => '[data-k="' + k + '"]', tab = async (p, k) => { await p.click('#nav ' + K_('n' + k)); await p.waitForTimeout(150); }, shut = async p => { if (await p.locator('.veil').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(80); } };
  const tabs = p => p.evaluate(() => [...document.querySelectorAll('#nav button, #nav a, #nav [role=tab]')].filter(e => e.offsetParent !== null || e.getClientRects().length).map(e => e.innerText.trim()));
  const posts = a => log.filter(x => x.m === 'POST' && (!a || x.act === a)), gets = k => log.filter(x => x.m === 'GET' && (!k || x.part === k));
  const clean = async (s, tag) => { ok(!s.errs.length, tag + '：沒有錯誤', s.errs); await s.ctx.close(); }, shot = (s, k) => SHOT ? s.p.screenshot({ path: SHOT + 'pig_' + k + '.png', fullPage: true }).catch(() => {}) : null;
  const GENERIC = /出了點問題|出了点问题|undefined|\[object|NaN/;

  const SEC = {
    /* 帶 token 開頁：網址與歷史紀錄裡沒有 token、存進 sessionStorage、請求帶連結不帶 Cookie */
    async token() {
      reset(); let s = await open({ tab: 'pig' }), p = s.p;
      ok(await p.evaluate(() => location.hash === '' || location.hash === '#') && !p.url().includes(s.tok.slice(0, 20)) && !/[#&?]t=/.test(p.url()), 'token 要從網址拿掉', p.url());
      ok(await p.evaluate(() => sessionStorage.getItem('sch-link')) === s.tok, 'token 存在 sessionStorage 的 sch-link'); ok(s.nav.filter(u => u.includes('t=')).length <= 1 && await p.evaluate(() => history.length) <= 2, '歷史紀錄沒有多一筆帶 token 的', s.nav.length);
      ok(await p.evaluate(t => !Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes(t.slice(0, 24))) && !document.cookie.includes(t.slice(0, 24)), s.tok), 'token 不進 localStorage 與 cookie');
      ok(await has(p, '雪球') && (await tabs(p)).length === 4, '照 p= 開到小豬分頁，底部四個分頁', await tabs(p)); const f = (await p.evaluate(() => window.__f)).filter(x => x.u.includes('/car/'));
      ok(log.length > 0 && log.every(x => x.link === s.tok) && f.length > 0 && f.every(x => x.c === 'omit' && x.link), '有連結：每個請求帶 X-Car-Link、不帶 Cookie', f.slice(0, 3)); ok(log.every(x => x.path === '/car/api/neko' && x.q.gid === G && !x.dup && !('uid' in x.q) && !('as' in x.q) && !('t' in x.q)), 'gid 從 token 讀，不帶多餘的參數', log.map(x => x.path + J(x.q)).slice(0, 4));
      ok(!s.net.some(u => !u.includes(API)) && !s.net.some(u => u.includes(s.tok.slice(0, 24)) || /[?&](t|token|uid|name)=/.test(u)), 'token 只放在標頭：沒有連到別的主機、網址裡沒有 token 或名字', s.net.filter(u => !u.includes(API)).slice(0, 3));
      await p.reload(); ok(await has(p, /Aoi|雪球/) && log.slice(-1)[0].link === s.tok, '重新整理後還認得（sessionStorage）'); await clean(s, 'token');
      reset(); s = await open({ path: '/pig.html#t=' + tok('dc') + '&p=nope' }); ok(await has(s.p, '示範車隊') || await has(s.p, 'Aoi'), 'p 不認得就開名片'); ok(gets('card').length >= 1, 'p 不認得：讀的是名片'); await clean(s, 'p 不認得');
      reset(); s = await open({ t: tok('dc', -9), wait: /過期/ }); ok(await has(s.p, /連結過期了/) && !log.length && await s.p.evaluate(() => !sessionStorage.getItem('sch-link')), '過期的連結要說過期、不送請求、不留著'); ok(!GENERIC.test(await text(s.p)), '過期：不是籠統的錯誤'); await clean(s, '過期');
      reset(); s = await open({ t: 'not-a-token', wait: /連結/ }); ok(await has(s.p, /連結不能用|連結過期了/) && !log.length, '壞掉的連結要有說明、不送請求', (await text(s.p)).slice(0, 80)); await clean(s, '壞連結');
    },

    /* 機器人回的字是標籤：只能當字顯示 */
    async xss() {
      reset(); F.card.name = EVIL + 'Aoi'; F.card.guild = EVIL + '示範車隊'; F.card.pig.name = EVIL; F.pigName = EVIL; F.label = EVIL + '餵'; F.owner = EVIL; F.topPig = '<svg onload=window.__x=1>'; F.card.bgs = BGS.map(b => Object.assign({}, b, { name: b.id === 'pink' ? EVIL : b.name })); F.card.multi = '<b>單開</b>'; F.card.hours.range = '<i>12/20</i>'; F.card.badges = [{ id: 'x', name: EVIL, text: EVIL }];
      const s = await open({ wait: '<img src=x' }), p = s.p, probe = () => p.evaluate(() => ({ x: window.__x, n: document.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload], script:not([src]), iframe, object, embed').length + [...document.querySelectorAll('b, i')].filter(e => /^(單開|12\/20)$/.test(e.textContent)).length }));
      ok(await has(p, '<img src=x'), '名片：標籤當成字顯示'); let r = await probe(); ok(r.x === undefined && r.n === 0, '名片：沒有多出元素', r);
      await tab(p, 'pig'); await has(p, '<img src=x'); r = await probe(); ok(r.x === undefined && r.n === 0 && (await text(p)).includes('<img src=x'), '小豬：豬名、動作名、排行的名字都只是字', r);
      F.once.farm_act = [409, { error: EVIL + '不行', code: 'limit' }]; await p.click(K_('actfeed')); ok(await has(p, '不行'), '錯誤句子裡的標籤也只是字'); r = await probe(); ok(r.x === undefined && r.n === 0, '錯誤句子：沒有多出元素', r);
      await tab(p, 'top'); await has(p, /12\/20/); r = await probe(); ok(r.x === undefined && r.n === 0, '排行：沒有多出元素', r); await tab(p, 'play'); await has(p, '接飼料'); r = await probe(); ok(r.x === undefined && r.n === 0, '小遊戲：沒有多出元素', r);
      ok(!s.net.some(u => !u.includes(API)), '沒有連到別的地方', s.net.filter(u => !u.includes(API))); await clean(s, '標籤');
      /* 壞色碼、壞造型代號：不能進 style 或圖片網址 */
      reset(); F.card.theme = { colors: ['red;background:url(https://evil.example/a)', '#fff', 'javascript:1'], panel: 'expression(1)', ink: '#70493f', sub: '#85706a', accent: 'url(x)' }; F.card.pig.look = '../../x'; F.card.color = 'url(https://evil.example/c)'; F.card.avatar = 'https://evil.example/a.png';
      const s2 = await open(), st = await s2.p.evaluate(() => [...document.querySelectorAll('[style]')].map(e => e.getAttribute('style')).join('|') + '|' + [...document.querySelectorAll('img')].map(e => e.getAttribute('src')).join('|'));
      ok(!/evil|expression|javascript|url\(x\)|\.\.\//.test(st), '壞色碼、壞造型代號不進畫面', st.slice(0, 300)); ok(!s2.net.some(u => /evil/.test(u)), '不會去抓外面的圖', s2.net.filter(u => /evil/.test(u))); ok(await s2.p.evaluate(() => [...document.querySelectorAll('#app img')].every(e => /(^|\/)img\/pig\/[a-z_-]+\.webp$/.test(e.getAttribute('src')) || /^data:image\//.test(e.getAttribute('src')))), '造型不認得就用預設的小豬圖'); await clean(s2, '壞色碼');
    },

    /* 每種錯誤都要說原因（SPEC-WEB §4.5） */
    async errors() {
      const READ = [['舊主機（200 沒有 pig_api）', { '*': [200, { ok: true, role: 'member' }] }, /還沒更新/], ['host_old', { '*': [404, { error: '主機還沒更新這個功能', code: 'host_old' }] }, /還沒更新/], ['Worker 的 bot_not_updated', { '*': [404, { error: 'bot_not_updated' }] }, /還沒更新/],
        ['host_mixed', { '*': [503, { error: '主機的檔案版本不一致，請管理員把機器人的檔案整組更新', code: 'host_mixed' }] }, /版本不一致/], ['not_pig', { '*': [409, { error: '這個群還沒有開豬圈版', code: 'not_pig' }] }, /還沒有開豬圈版/],
        ['not_registered', { '*': [409, { error: '還沒有登記，請先在群裡登記倍率', code: 'not_registered' }] }, /還沒有登記/], ['401', { '*': [401, { error: 'link_expired', message: '個人連結已過期' }] }, /連結過期了/], ['403 no_access', { '*': [403, { error: 'no_access', message: '這個連結只能用來設定發出連結的伺服器' }] }, /只能看發出連結的那個群/],
        ['429', { '*': [429, { error: 'too_many', message: '操作太頻繁，請等一下再試' }] }, /太頻繁/], ['502', { '*': [502, { error: 'bot_unreachable' }] }, /連不上機器人/], ['504', { '*': [504, { error: 'bot_timeout' }] }, /機器人太久沒有回應|連不上機器人/], ['斷線', { '*': 'abort' }, /連不上/], ['bad_query', { '*': [400, { error: 'bad_query' }] }, /重新整理/], ['不認得的代號', { '*': [500, { error: 'weird_new_code' }] }, /weird_new_code/]];
      for (const [name, fail, re] of READ) { reset({ fail }); const s = await open({ wait: re }), t = await text(s.p); ok(re.test(t), '讀取 ' + name + ' → ' + re.source, t.slice(0, 120)); ok(!GENERIC.test(t), '讀取 ' + name + '：不是籠統的錯誤', (t.match(GENERIC) || [''])[0]); await clean(s, name); }
      reset({ registered: false }); let s = await open({ wait: /還沒有登記/ }); ok(await has(s.p, /還沒有登記/), 'registered:false → 還沒有登記'); await clean(s, '沒登記');
      /* 一開始壞、之後好了：要能自己恢復或按一下重試 */
      reset({ fail: { '*': [502, { error: 'bot_unreachable' }] } }); s = await open({ wait: /連不上機器人/ }); F.fail = {}; await s.p.click(K_('b-再試一次')); ok(await has(s.p, '示範車隊'), '機器人回來之後能恢復'); await clean(s, '恢復');
      /* 寫入的錯誤：小豬分頁按餵一餐 */
      const WRITE = [['off', [409, { error: '管理員把這個功能關掉了', code: 'off' }], /關掉了/], ['limit＋next_at', [409, { error: '今天已經餵滿三餐了', code: 'limit', next_at: NOW + 720 }], /今天已經餵滿三餐了/], ['cooldown', [409, { error: '剛餵過，等一下', code: 'cooldown', next_at: NOW + 720 }], /剛餵過，等一下/], ['bad_input', [400, { error: '沒有這個動作', code: 'bad_input' }], /沒有這個動作/],
        ['Worker 的 bad_pig', [400, { error: 'bad_pig', message: '網頁不能送這個動作' }], /網頁不能送這個動作/], ['not_registered', [409, { error: '還沒有登記，請先在群裡登記倍率', code: 'not_registered' }], /還沒有登記/], ['429', [429, { error: 'too_many', message: '操作太頻繁，請等一下再試' }], /太頻繁/], ['busy', [429, { error: '太快了', code: 'busy' }], /太頻繁|太快了/],
        ['host_mixed', [503, { error: '主機的檔案版本不一致', code: 'host_mixed' }], /版本不一致/], ['502', [502, { error: 'bot_unreachable' }], /連不上機器人/], ['寫入逾時', 'abort', /可能已經送出/]];
      reset(); s = await open({ tab: 'pig', wait: '餵一餐' });
      for (const [name, f, re] of WRITE) { F.meals = 2; F.feed = 42; F.once = { farm_act: f }; const k = posts('farm_act').length; await s.p.click(K_('actfeed')); await until(() => posts('farm_act').length > k); await s.p.waitForFunction(() => { const b = document.querySelector('[data-k="actfeed"]'); return b && !b.disabled; }, 0, { timeout: 4000 }).catch(() => {}); const hit = await has(s.p, re, 3000), t = await s.p.evaluate(() => [...document.querySelectorAll('[data-err]')].map(e => e.innerText).join(' ')); ok(hit && re.test(t) && posts('farm_act').length === k + 1, '寫入 ' + name + ' → ' + re.source, t.slice(-160)); ok(!GENERIC.test(t), '寫入 ' + name + '：不是籠統的錯誤', (t.match(GENERIC) || [''])[0]); if (name === 'limit＋next_at' || name === 'cooldown') ok(/還要 12 分鐘/.test(t), name + '：有 next_at 要寫還要多久', t.slice(-160)); F.once = {}; }
      ok(await s.p.evaluate(() => !!document.querySelector('#app') && document.querySelector('#app').children.length > 0), '錯誤之後畫面還在'); await clean(s, '寫入錯誤');
    },

    /* 名片：內容、換底色、下載圖片、管理員開關 */
    async card() {
      reset(); let s = await open(), p = s.p, t = await text(p);
      ok(/示範車隊/.test(t) && /Aoi/.test(t) && /雪球/.test(t) && /少年豬/.test(t), '名片：群名、暱稱、小豬', t.slice(0, 200)); ok(/5\s*[\/／]\s*23/.test(t) && /2\.35/.test(t) && /2\.1/.test(t) && /18/.test(t), '名片：名次、倍率、時數', t.slice(0, 300)); ok(/295[,，]?000|29\.5\s*[万萬]/.test(t), '名片：綜合力'); ok(/只有你自己和同一個群的人看得到/.test(t), '名片：誰看得到那行字');
      ok(!/出勤|到班率/.test(t), 'attend 是 null：整塊不出現'); ok(!/徽章/.test(t), 'badges 是空的：整列不出現'); ok(!/管理員/.test(t.replace(/請告訴管理員|請管理員/g, '')) && !(await p.$$('input[type=checkbox], [role=switch]')).length, '成員看不到管理員區');
      for (const b of BGS) ok(t.includes(b.name), '底色有文字名稱：' + b.name); await shot(s, 'card_390');
      /* 換底色：點了預覽變、沒按存不送、存了送 me、失敗還原 */
      const look = () => p.evaluate(() => { const e = document.querySelector('.pc'), c = getComputedStyle(e); return [e.getAttribute('data-bg'), e.getAttribute('style'), c.backgroundImage, c.backgroundColor, c.color].join('|'); }), v0 = await look();
      ok(!(await p.locator(K_('bgsave')).count()), '還沒點底色：沒有「存起來」'); await p.click(K_('bgmint')); await p.waitForTimeout(200); const v1 = await look(); ok(v1 !== v0 && /^mint\|/.test(v1) && /#dcf1e6/.test(v1), '點底色：預覽馬上變', v1.slice(0, 120)); ok(!posts().length, '沒按存：不送請求', posts().map(x => x.act));
      F.once.me = [400, { error: '沒有這個底色', code: 'bad_input' }]; await p.click(K_('bgsave')); ok(await has(p, '沒有這個底色'), '存失敗：顯示原因'); await p.waitForTimeout(250); ok(await look() === v0, '存失敗：還原成原本的底色'); ok(posts('me').length === 1 && posts('me')[0].b.card_bg === 'mint' && posts('me')[0].b.gid === G, '存：送 me＋card_bg', posts('me').map(x => x.b));
      await p.click(K_('bgmint')); await p.click(K_('bgsave')); ok(await until(() => posts('me').length === 2) && F.card.bg === 'mint' && await has(p, '存好了'), '再存一次成功'); await p.waitForTimeout(300); ok(await look() === v1, '存成功：留在新的底色'); ok(Object.keys(posts('me')[1].b).every(k => ['gid', 'action', 'card_bg'].includes(k)), '存底色只送自己的鍵', Object.keys(posts('me')[1].b));
      /* 下載圖片：只收 data:image/jpeg|png */
      for (const [bad, why] of [['https://evil.example/a.jpg', '外面的網址'], ['javascript:alert(1)', 'javascript:'], ['data:text/html;base64,PGI+', 'data:text/html'], ['data:image/svg+xml;base64,PHN2Zz4=', 'svg'], [' data:image/png;base64,AAAA', '前面有空白'], [null, 'null'], [{ a: 1 }, '物件']]) {
        F.image = bad; const g0 = gets('card').length; await shut(p); await p.click(K_('pic')); await until(() => gets('card').length > g0, 3000); await p.waitForTimeout(250);
        const srcs = await p.evaluate(() => [...document.querySelectorAll('img, a[download], a[href^="data:"], iframe, object, embed')].map(e => e.getAttribute('src') || e.getAttribute('href') || '')); ok(!srcs.some(x => x && typeof bad === 'string' && x.trim() === bad.trim()) && !srcs.some(x => /evil|javascript:|text\/html|svg\+xml/.test(x)), '下載圖片：' + why + ' 不放進畫面', srcs); ok(!GENERIC.test(await text(p)) && await p.locator('.dlg [data-err]').count() === 1, '下載圖片：' + why + ' 有說明', (await text(p)).slice(-80));
      }
      F.image = PIX; await shut(p); await p.click(K_('pic')); ok(await until(() => p.evaluate(x => [...document.querySelectorAll('img, a')].some(e => (e.getAttribute('src') || e.getAttribute('href') || '') === x || /^blob:/.test(e.getAttribute('href') || '')), PIX)), '下載圖片：正常的圖有顯示或可下載'); ok(gets('card').filter(x => x.q.img === '1').every(x => Object.keys(x.q).sort().join() === 'gid,img,part'), '要圖的參數只有 gid、part、img');
      ok(!s.net.some(u => /evil/.test(u)), '下載圖片：沒有連到別處'); await shut(p); ok(!(await p.locator('.veil').count()), '圖片視窗可以用 Esc 關掉'); await clean(s, '名片');
      /* 沒有豬、沒登記的格子、有出勤、沒綁 ID */
      reset(); F.card.pig = null; F.card.bonus = { pusher: 2.35, s6: null, second: null, third: null, runner: null, updated: 1798000000 }; F.card.power = { pusher: null, s6: null, runner: null }; F.card.hours = { range: '12/20–12/31', push: 0, s6: 0, run: 0, upcoming: 0, rank: null, of: 23 }; F.card.rank_bind = { bound: false, ids: [] }; F.card.guild = ''; F.card.attend = { rate: 96, ontime: 21, late: 2, noshow: 1, total: 24 }; F.card.name = 'Aoi'.repeat(14);
      s = await open({ w: 360 }); t = await text(s.p); ok(/還沒登記/.test(t), '沒登記的格子寫「還沒登記」'); ok(!/雪球|少年豬/.test(t), '沒有豬：那塊不出現'); ok(/96/.test(t), '有出勤才顯示'); ok(!/看我的排名/.test(t), '沒綁 ID：沒有「看我的排名」'); ok(!GENERIC.test(t) && !/null/.test(t), '缺欄位不會印出 null', (t.match(/.{0,10}(null|undefined|NaN).{0,10}/) || [''])[0]);
      ok(await s.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '超長暱稱不撐破版面'); await clean(s, '名片缺欄位');
      /* 看我的排名：ID 不是數字就不給連結 */
      reset(); F.card.rank_bind = { bound: true, ids: ['12"><img src=x onerror=1>'] }; s = await open(); ok(!(await s.p.evaluate(() => [...document.querySelectorAll('a')].some(a => /img|%22|"/.test(a.getAttribute('href') || '')))), '排名連結：ID 不是數字就不用'); await clean(s, '排名連結');
      /* 管理員：三個開關，切了送 farm_cfg */
      reset({ role: 'admin' }); s = await open(); p = s.p; const sw = p.locator('#app [role=switch]'); ok(await sw.count() === 3, '管理員：三個開關', await sw.count());
      if (await sw.count() === 3) { await p.click(K_('cfggame')); ok(await until(() => posts('farm_cfg').length === 1), '切開關送 farm_cfg'); const b = (posts('farm_cfg')[0] || { b: {} }).b; ok(b.gid === G && Object.keys(b).every(k => ['gid', 'action', 'farm', 'game', 'card'].includes(k)) && ['farm', 'game', 'card'].filter(k => k in b).every(k => typeof b[k] === 'boolean') && b.game === false, 'farm_cfg 只帶布林', b); ok(await has(p, '小遊戲關掉了') && await until(async () => (await tabs(p)).join() === '名片,小豬,排行'), '關掉小遊戲：分頁跟著不見', await tabs(p));
        F.once.farm_cfg = [403, { error: '只有管理員能改', code: 'need_admin' }]; await p.click(K_('cfgcard')); ok(await has(p, /只有管理員能改這個/), 'need_admin 的說明'); }
      await clean(s, '管理員');
    },

    /* 小豬：內容、動作、防重送、改名、圈裡的大家 */
    async pig() {
      reset(); let s = await open({ tab: 'pig', wait: '餵一餐' }), p = s.p, t = await text(p);
      ok(/雪球/.test(t) && /少年豬/.test(t) && /離下一階/.test(t) && /今天餵了/.test(t) && /今天排班飼料/.test(t) && /今天小遊戲飼料/.test(t), '小豬：名字、階段、進度、三條', t.slice(0, 200)); ok(/跑完一小時/.test(t) && /餵了一餐，長大 30/.test(t) && /開造型券/.test(t), '小豬：飼料來源、最近紀錄、機器人給的動作'); ok(!/餓瘦了/.test(t), '沒餓瘦不寫');
      const g0 = gets('farm').length; await p.click(K_('actfeed')); ok(await until(() => posts('farm_act').length === 1), '餵一餐送 farm_act'); const b = posts('farm_act')[0].b; ok(b.act === 'feed' && b.gid === G && /^[A-Za-z0-9_-]{8,24}$/.test(b.rid || '') && Object.keys(b).sort().join() === 'act,action,gid,rid', 'farm_act 的鍵與 rid 格式', b);
      ok(await has(p, '3／3') && await has(p, '還要 12 分鐘') && await has(p, '餵了一餐，長大 30'), '餵完用回應重畫（餵滿、還要多久、機器人回的那句）'); await p.waitForTimeout(600); ok(gets('farm').length === g0, '寫入成功不另外再讀一次小豬', gets().map(x => x.part));
      ok(await p.isDisabled(K_('actfeed')) && !(await p.isDisabled(K_('actopen'))), 'can:false 的動作不能按，其他的照常'); await clean(s, '小豬');
      /* 逾時重試用同一個 rid；成功之後下一次是新的 rid */
      reset({ meals: 0, feed: 120 }); s = await open({ tab: 'pig', wait: '餵一餐' }); p = s.p; F.once.farm_act = 'abort'; await p.click(K_('actfeed')); ok(await has(p, /可能已經送出/), '寫入斷線：說可能已經送出'); await p.click(K_('actfeed'));
      ok(await until(() => posts('farm_act').length >= 2), '逾時後可以再送'); const r = posts('farm_act').map(x => x.b.rid); ok(r.length >= 2 && r[0] === r[1], '逾時重試用同一個 rid', r); await p.waitForTimeout(400); const k = posts('farm_act').length; await p.click(K_('actfeed')); await until(() => posts('farm_act').length > k); ok(posts('farm_act').slice(-1)[0].b.rid !== r[0], '成功之後換新的 rid', posts('farm_act').map(x => x.b.rid));
      /* 連點兩下只送一次 */
      reset({ meals: 0, feed: 120 }); await p.reload(); await has(p, '餵一餐'); F.fail.farm_act = async () => { await new Promise(f => setTimeout(f, 500)); return null; }; await p.dblclick(K_('actfeed')).catch(() => {}); await p.click(K_('actopen'), { timeout: 300 }).catch(() => {}); await p.waitForTimeout(900); ok(posts().length === 1, '連點兩下只送一次、送出中不能按別的', posts().map(x => x.act)); F.fail = {};
      /* 改名 */
      const inp = p.locator(K_('name')); await p.click('#app summary');
      ok(await inp.count() === 1 && await inp.getAttribute('maxlength') === '8', '改名的輸入框 maxlength＝name_max', await inp.count() && await inp.getAttribute('maxlength')); if (await inp.count()) { await inp.fill('年糕 '); await p.click(K_('rename')); ok(await until(() => posts('farm_name').length === 1) && Object.keys(posts('farm_name')[0].b).sort().join() === 'action,gid,name' && posts('farm_name')[0].b.name.trim() === '年糕', '改名送 farm_name', posts('farm_name').map(x => x.b)); ok(await has(p, '改好了') && await p.evaluate(() => [...document.querySelectorAll('#app h2')].some(e => e.textContent === '年糕')), '改名後用回應重畫'); await inp.fill('   '); const k2 = posts().length; await p.click(K_('rename')); ok(await has(p, '名字不能是空的') && posts().length === k2, '空白名字不送'); }
      await clean(s, '重送與改名');
      /* 餓瘦了、滿階、名字是空的、不能改名 */
      reset({ thin: true, pigName: '' }); F.fail.farm = () => { const d = get(new URLSearchParams('part=farm')); d[1].farm.pig.progress = { value: 0, max: 0, label: '已經是最高階' }; d[1].farm.can_rename = false; d[1].farm.log = []; d[1].farm.sources = []; return d; };
      s = await open({ tab: 'pig', wait: '餵一餐' }); t = await text(s.p); ok(/餓瘦了/.test(t), 'thin：多一行餓瘦了'); ok(/已經是最高階/.test(t) && !(await s.p.locator('[role=progressbar][aria-label="已經是最高階"]').count()) && await s.p.locator('[role=progressbar]').count() === 3, '滿階：只顯示 label、不畫進度條'); ok(await s.p.evaluate(() => [...document.querySelectorAll('#app h2')].some(e => e.textContent === '小豬')), '名字是空的顯示「小豬」'); ok(!(await s.p.locator('#app input').count()) && !/改名/.test(t), 'can_rename 是 false：沒有改名'); ok(!GENERIC.test(t), '空清單不會壞'); await clean(s, '小豬邊界');
      /* 圈裡的大家：一次 20 筆、再看 20 筆、自己那列、隱藏名字 */
      reset({ tops: 45 }); s = await open({ tab: 'pig', wait: '年糕' }); p = s.p; ok(gets('farm_top').length === 1 && gets('farm_top')[0].q.page === '1', '排行先讀第 1 頁', gets('farm_top').map(x => x.q)); ok(await has(p, '麻糬19') && !(await text(p)).includes('麻糬20'), '一次 20 筆');
      ok(await p.innerText(K_('more')) === '再看 20 筆', '有「再看 20 筆」'); await p.click(K_('more')); ok(await has(p, '麻糬39') && gets('farm_top').slice(-1)[0].q.page === '2', '再看 20 筆讀第 2 頁'); await p.click(K_('more')); ok(await has(p, '麻糬44') && await has(p, '麻糬1'), '第 3 頁，前面的還在'); await p.waitForTimeout(200); ok(!(await p.locator(K_('more')).count()), '最後一頁之後沒有「再看」');
      ok(gets('farm_top').every(x => Object.keys(x.q).sort().join() === 'gid,page,part'), 'farm_top 的參數只有 gid、part、page', gets('farm_top').map(x => x.q)); ok(await p.evaluate(() => { const a = [...document.querySelectorAll('#app .rk.me')]; return a.length === 1 && /麻糬4/.test(a[0].innerText) && /我/.test(a[0].innerText); }) && await has(p, '你現在第 5 名'), '自己那一列有標出來（不只靠顏色）'); ok(!/2234567890|uid/.test(await p.evaluate(() => document.querySelector('#app').outerHTML)), '排行的畫面沒有成員代號'); await clean(s, '圈裡的大家');
      reset({ hide: true }); s = await open({ tab: 'pig', wait: '年糕' }); ok(await has(s.p, '（隱藏）'), '隱藏名字的群顯示（隱藏）'); await tab(s.p, 'top'); ok(await has(s.p, '（隱藏）'), '時數排行也顯示（隱藏）'); await clean(s, '隱藏名字');
      /* 養成關掉：farm:{off:true} */
      reset(); F.fail.farm = [200, { ok: true, pig_api: 1, now: NOW, registered: true, farm: { off: true } }]; s = await open({ tab: 'pig', wait: /關掉了/ }); ok(await has(s.p, /管理員把.{0,6}關掉了/), '養成關掉：說是管理員關的'); await clean(s, '養成關掉');
    },

    /* 小遊戲：接飼料（假時鐘快轉）與每日運勢 */
    async play() {
      reset(); let s = await open({ tab: 'play', wait: '接飼料', clock: true }), p = s.p, t = await text(p);
      ok(/接飼料/.test(t) && /每日運勢/.test(t) && /30 秒，接越多越好/.test(t) && /31/.test(t) && /4\s*[\/／]\s*30/.test(t), '小遊戲：兩張卡、玩法、最高紀錄、今天拿了幾份', t.slice(0, 200)); ok(!/以後才有的/.test(t), '不認得的 kind 不顯示');
      /* 沒拿到 round 不開始 */
      const start = () => p.locator(K_('gcatch')); F.once.game_start = [502, { error: 'bot_unreachable' }]; await start().click(); ok(await has(p, /連不上機器人/), 'game_start 失敗：說原因'); await p.clock.runFor(35000); await p.waitForTimeout(200); ok(!posts('game_end').length && posts('game_start').length === 1, '沒拿到 round 不開始、不送 game_end', posts().map(x => x.act));
      /* 逾時重試用同一個 rid */
      F.once.game_start = 'abort'; await start().click(); await has(p, /可能已經送出/); await start().click(); ok(await until(() => posts('game_start').length === 3), '斷線後再開一次'); const rs = posts('game_start').map(x => x.b); ok(rs[0].rid === rs[1].rid && rs[1].rid === rs[2].rid && /^[A-Za-z0-9_-]{8,24}$/.test(rs[1].rid), 'game_start：502、斷線之後重試都用同一個 rid', rs.map(x => x.rid)); ok(Object.keys(rs[2]).sort().join() === 'action,game,gid,rid' && rs[2].game === 'catch', 'game_start 的鍵', rs[2]);
      ok(await until(() => p.evaluate(() => !!document.querySelector('canvas') && document.querySelector('canvas').offsetWidth > 100)), '拿到 round 才出現遊戲畫面'); const cv = await p.locator('canvas').first().boundingBox();
      for (let i = 0; i < 6; i++) { await p.clock.runFor(2500); if (cv) await p.mouse.move(cv.x + cv.width * (0.2 + 0.12 * i), cv.y + cv.height * 0.8); await p.keyboard.press(i % 2 ? 'ArrowLeft' : 'ArrowRight'); } ok(!posts('game_end').length, '還沒 30 秒不送 game_end', posts('game_end').length);
      await p.clock.runFor(17000); ok(await until(() => posts('game_end').length >= 1), '時間到送 game_end'); await p.clock.runFor(8000); await p.waitForTimeout(300); const e = posts('game_end'); ok(e.length === 1, 'game_end 只送一次', e.length);
      if (e.length) ok(e[0].b.round === 'R' + '0'.repeat(20) + '1' && Number.isInteger(e[0].b.score) && e[0].b.score >= 0 && e[0].b.score <= 120 && Object.keys(e[0].b).sort().join() === 'action,gid,round,score', 'game_end 的鍵、round、分數是整數', e[0].b);
      t = await text(p); ok(/再玩一次/.test(t) && /去餵豬/.test(t), '結算有「再玩一次」「去餵豬」', t.slice(-200)); ok(/1\s*[\/／]\s*3|剩\s*1|還有\s*1/.test(t), '結算後剩幾次用回應更新', t.slice(-200)); ok(!GENERIC.test(t), '結算沒有壞字'); await shot(s, 'play_end');
      /* game_end 的 no_round */
      F.once.game_end = [409, { error: '這一局不算', code: 'no_round' }]; F.seconds = 6; await p.click(K_('gagain')); await until(() => posts('game_start').length === 4); ok(posts('game_start')[3].b.rid !== rs[2].rid, '成功開過的局，下一局換新的 rid'); await until(() => p.locator('#gm-c').count()); ok(await has(p, /剩 [56] 秒/), '這一局幾秒照機器人給的'); await p.clock.runFor(8000); ok(await has(p, /這一局已經失效了/) && !(await p.locator(K_('gresend')).count()), 'no_round 的說明，而且不給「再送一次」'); await clean(s, '接飼料');
      /* 中途離開分頁＝這局作廢 */
      reset(); s = await open({ tab: 'play', wait: '接飼料', clock: true }); p = s.p; await p.click(K_('gcatch')); await until(() => p.locator('#gm-c').count()); await p.clock.runFor(5000); await tab(p, 'pig'); ok(await has(p, '這一局作廢了'), '中途離開：說這局作廢'); await p.clock.runFor(40000); await p.waitForTimeout(200); ok(!posts('game_end').length, '中途離開：這局作廢、不送 game_end', posts('game_end').length); await clean(s, '中途離開');
      /* 沒次數：不能開始，寫什麼時候再來 */
      reset({ left: { catch: 0, fortune: 0 } }); s = await open({ tab: 'play', wait: '接飼料' }); p = s.p; ok(await p.isDisabled(K_('gcatch')) && await p.isDisabled(K_('gfortune')) && await has(p, /今天的次數用完了，還要 1 小時/), '沒次數的按鈕不能按、寫還要多久', (await text(p)).slice(0, 200)); await clean(s, '沒次數');
      /* 每日運勢 */
      reset(); s = await open({ tab: 'play', wait: '每日運勢' }); p = s.p; await p.click(K_('gfortune')); ok(await has(p, '大吉') && await has(p, '今天適合多跑兩小時'), '運勢顯示機器人給的結果'); const d = posts('game_draw'); ok(d.length === 1 && d[0].b.game === 'fortune' && /^[A-Za-z0-9_-]{8,24}$/.test(d[0].b.rid || '') && Object.keys(d[0].b).sort().join() === 'action,game,gid,rid', 'game_draw 的鍵', d.map(x => x.b)); ok(await has(p, /11\s*[\/／]\s*30/), '抽完今天拿到的份數更新'); await clean(s, '運勢');
      reset(); F.once.game_draw = [409, { error: '今天抽過了', code: 'limit', next_at: NOW + 3600 }]; s = await open({ tab: 'play', wait: '每日運勢' }); await s.p.click(K_('gfortune')); ok(await has(s.p, '今天抽過了') && await has(s.p, '還要 1 小時'), '抽過了：用機器人那句＋還要多久'); await clean(s, '抽過了');
      /* 減少動態效果：遊戲照常能玩完 */
      reset({ seconds: 10 }); s = await open({ tab: 'play', wait: '接飼料', clock: true, calm: true }); await s.p.click(K_('gcatch')); ok(await until(() => s.p.locator('#gm-l button').count()) && !(await s.p.locator('canvas').count()), '減少動態效果：改成點格子的靜態玩法'); for (let i = 0; i < 24; i++) { await s.p.clock.runFor(500); await s.p.evaluate(() => { const b = [...document.querySelectorAll('#gm-l button')].find(e => /^[12]$/.test(e.getAttribute('data-kind'))); if (b) b.click(); }); } ok(await until(() => posts('game_end').length === 1) && posts('game_end')[0].b.score > 0, '靜態玩法也能玩完、點得到分數', posts('game_end').map(x => x.b)); await clean(s, '減少動態');
    },

    /* 排行與行事曆 */
    async top() {
      reset(); let s = await open({ tab: 'top', wait: /12\/20/ }), p = s.p, t = await text(p);
      ok(/12\/20–12\/31/.test(t) && /Aoi 2/.test(t) && /31/.test(t) && /推車/.test(t) && /跑者/.test(t), '排行：範圍、兩張表', t.slice(0, 200)); ok(gets('hours').length === 1 && Object.keys(gets('hours')[0].q).sort().join() === 'gid,part', 'hours 的參數');
      ok(await p.evaluate(() => document.querySelectorAll('#app .rk.me').length === 2), '自己那列標出來'); await p.click(K_('ics')); await p.waitForSelector(K_('icsdl'), { timeout: 4000 }).catch(() => {}); const href = await p.evaluate(() => { const a = document.querySelector('a[download]'); return a ? a.getAttribute('href') + ' ' + a.getAttribute('download') : ''; });
      ok(gets('ics').length === 1 && Object.keys(gets('ics')[0].q).sort().join() === 'gid,part' && /^(blob:|data:text\/calendar)\S* shifts\.ics$/.test(href), '行事曆：給 shifts.ics 的下載連結', href.slice(0, 60)); const dl = p.waitForEvent('download', { timeout: 4000 }).catch(() => null); await p.click(K_('icsdl')); const d = await dl; ok(d && d.suggestedFilename() === 'shifts.ics', '行事曆：點了真的下載 shifts.ics', d && d.suggestedFilename()); await clean(s, '排行');
      /* 輪詢：看得到頁面時每 60 秒重讀目前這一頁，只讀這一頁 */
      reset(); s = await open({ tab: 'top', wait: /12\/20/, clock: true }); await s.p.waitForTimeout(300); { const g = gets().length, hrs = gets('hours').length; await s.p.clock.runFor(50000); await s.p.waitForTimeout(150); const early = gets().length - g; await s.p.clock.runFor(15000); ok(await until(() => gets('hours').length === hrs + 1, 2000) && !early && gets().length === g + 1, '60 秒重讀一次目前的分頁，不多讀', [early, gets().slice(g).map(x => x.part)]);
        F.fail.hours = [502, { error: 'bot_unreachable' }]; await s.p.clock.runFor(61000); await s.p.waitForTimeout(200); ok(gets('hours').length === hrs + 2 && /Aoi 2/.test(await text(s.p)) && !/連不上機器人/.test(await text(s.p)), '背景重讀失敗：畫面留著原本的資料'); } await clean(s, '輪詢');
      reset({ ics: 0 }); s = await open({ tab: 'top', wait: /12\/20/ }); await s.p.click(K_('ics')); ok(await has(s.p, '接下來沒有班') && !(await s.p.locator('a[download]').count()), 'count 是 0：接下來沒有班'); await clean(s, '沒有班');
      reset(); F.fail.hours = [200, { ok: true, pig_api: 1, now: NOW, range: '', push: [], run: [], me: { push: 0, s6: 0, run: 0, upcoming: 0 } }]; s = await open({ tab: 'top', wait: /還沒有紀錄/ }); ok(await has(s.p, '這一期還沒有紀錄') && !GENERIC.test(await text(s.p)), '空的排行不會壞'); F.fail.ics = [200, { ok: true, pig_api: 1, now: NOW, name: 'shifts.ics', ics: '<html>', count: 2 }]; await s.p.click(K_('ics')); ok(await has(s.p, /看不懂/) && !(await s.p.locator('a[download]').count()), '行事曆內容不對就不給下載'); await clean(s, '空排行');
    },

    /* 三種寬度：沒有橫向捲軸、按鈕夠高；feat 關掉的分頁不出現 */
    async layout() {
      for (const w of [360, 820, 1280]) {
        reset({ role: 'admin', tops: 45 }); F.card.attend = { rate: 96, ontime: 21, late: 2, noshow: 1, total: 24 }; F.card.name = 'Aoi 很長的名字很長的名字很長的名字'; const s = await open({ w, h: w > 800 ? 900 : 760 }), p = s.p, wide = [], small = [];
        for (const k of ['card', 'pig', 'play', 'top']) { await tab(p, k); await p.waitForTimeout(250); const o = await p.evaluate(() => ({ over: document.documentElement.scrollWidth - document.documentElement.clientWidth, low: [...document.querySelectorAll('#nav button, #app button:not(.lnk), #app a.go, #app summary')].filter(e => e.offsetParent !== null && e.getBoundingClientRect().height < 43.5).map(e => (e.innerText || e.getAttribute('aria-label') || e.className).trim().slice(0, 12) + ' ' + Math.round(e.getBoundingClientRect().height)) })); if (o.over > 0) wide.push(k + ' +' + o.over); if (o.low.length) small.push(k + '：' + o.low.slice(0, 5).join('、')); await shot(s, k + '_' + w); }
        ok(!wide.length, w + '：沒有橫向捲軸', wide); ok(!small.length, w + '：按鈕至少 44 高', small); if (w >= 820) { await tab(p, 'card'); ok(await p.evaluate(() => { const c = document.querySelectorAll('#app .cols > div'); if (c.length !== 2) return false; const a = c[0].getBoundingClientRect(), b = c[1].getBoundingClientRect(); return b.left >= a.right - 2 && b.top < a.bottom; }), w + '：名片與設定並排'); } else { await tab(p, 'card'); ok(await p.evaluate(() => { const c = document.querySelectorAll('#app .cols > div'); return c.length === 2 && c[1].getBoundingClientRect().top >= c[0].getBoundingClientRect().bottom - 2; }), w + '：一欄'); } await clean(s, '寬度 ' + w);
      }
      reset({ feat: { card: true, farm: false, game: false, hours: true, ics: true, attend: false } }); let s = await open(), tb = await tabs(s.p); ok(tb.length === 2 && tb.join() === '名片,排行', 'feat 關掉的分頁不出現', tb); await clean(s, 'feat');
      reset({ feat: { card: true, farm: true, game: false, hours: true, ics: true, attend: false } }); s = await open({ tab: 'play', wait: /Aoi|雪球/ }); tb = await tabs(s.p); ok(tb.length === 3 && !tb.includes('小遊戲') && !/接飼料/.test(await text(s.p)), '網址指到關掉的分頁：不顯示那一頁', tb); await clean(s, 'feat 2');
    },

    /* 示範：完全不連網 */
    async demo() {
      for (const w of [360, 1280]) { reset(); const s = await open({ t: null, path: '/pig.html?demo=1', w, wait: /Aoi/ }), p = s.p, dirty = []; ok((await tabs(p)).length === 4, w + ' 示範：四個分頁', await tabs(p));
        for (const k of ['card', 'pig', 'play', 'top']) { await tab(p, k); await p.waitForTimeout(200); const t = await text(p); if (GENERIC.test(t) || /[设报时频图机换权页]/.test(t)) dirty.push(k + '：' + (t.match(GENERIC) || t.match(/.{0,6}[设报时频图机换权页].{0,6}/) || [''])[0]); if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) dirty.push(k + ' 橫向捲軸'); }
        await tab(p, 'pig'); await p.click(K_('actfeed')); const fed = await has(p, '3／3'); await tab(p, 'play'); await p.click(K_('gfortune')); const luck = await has(p, /拿到 \d 份飼料/); await tab(p, 'top'); await p.click(K_('ics')); const cal = await p.waitForSelector(K_('icsdl'), { timeout: 3000 }).then(() => 1, () => 0); await tab(p, 'card'); await p.click(K_('bgmint')); await p.click(K_('bgsave')); const saved = await has(p, '存好了'); await p.click(K_('pic')); const pic = await has(p, '示範沒有這張圖'); await shut(p); ok(fed && luck && cal && saved && pic, w + ' 示範：餵豬、抽運勢、行事曆、換底色、圖片都有反應', { fed, luck, cal, saved, pic });
        ok(!dirty.length, w + ' 示範：每一頁正常、繁體', dirty); ok(!s.net.length && !log.length, w + ' 示範：完全不連網', s.net.concat(log.map(x => x.path))); ok(/示範/.test(await text(p)), w + ' 示範：有標明是示範'); ok(await p.evaluate(() => !sessionStorage.getItem('sch-link')), w + ' 示範：不留 token'); await clean(s, '示範 ' + w); }
      /* 兩種身分都沒有：入口說明＋先看示範 */
      reset(); const s = await open({ t: null, wait: /示範/ }); ok(await has(s.p, /先看示範/) && /指令|連結/.test(await text(s.p)), '沒有連結也沒登入：入口說明與「先看示範」'); const f = await s.p.evaluate(() => window.__f.filter(x => x.u.includes('/car/'))); ok(f.length > 0 && f.every(x => x.c === 'include' && !x.link), '沒 token：改用登入身分（帶 Cookie、不帶 X-Car-Link）', f.slice(0, 3));
      await s.p.click(K_('b-先看示範')); ok(await has(s.p, 'Aoi') && /demo=1/.test(s.p.url()), '「先看示範」開到示範'); ok(log.every(x => x.path === '/car/api/car/me'), '沒登入：只問過一次身分，沒有讀別的', log.map(x => x.path)); await clean(s, '入口');
    },

    /* QQ 身分整頁簡體；其他身分繁體 */
    async lang() {
      const TW = /.{0,6}[設報時頻圖機換權頁還這個們說點關開餵飼數檔遊戲連結錄歷經過來隻階離車隊員綜豬].{0,6}/, CN = /.{0,6}[设报时频图机换权页还这们说点关开饲数档戏连结录历经过来阶离车队员综猪].{0,6}/;
      for (const kind of ['qq', 'dc']) { reset({ platform: kind, role: kind === 'qq' ? 'member' : 'admin', gid: kind === 'qq' ? 'qqg_' + QG : G }); F.card.guild = 'Demo'; F.card.pig.name = 'Mochi'; F.pigName = 'Mochi'; F.topPig = 'Nian'; F.card.multi = kind === 'qq' ? '' : '單開';
        const s = await open({ t: kind, wait: /Aoi/ }), p = s.p, dirty = []; ok(log.every(x => x.q.gid === (kind === 'qq' ? 'qqg_' + QG : G)), kind + '：gid 從 token 來' + (kind === 'qq' ? '（qqg_＋群）' : ''), log.map(x => x.q.gid).slice(0, 2)); ok(await p.evaluate(() => document.documentElement.lang) === (kind === 'qq' ? 'zh-Hans' : 'zh-Hant'), kind + '：html lang', await p.evaluate(() => document.documentElement.lang));
        for (const k of ['card', 'pig', 'play', 'top']) { await tab(p, k); await p.waitForTimeout(250); const t = (await text(p)).replace(/麻糬\d+|年糕/g, ''), m = t.match(kind === 'qq' ? TW : CN); if (m) dirty.push(k + '：' + m[0]); }
        F.once.farm_act = [409, { error: '這個動作還沒開，請聯絡管理員', code: 'limit', next_at: NOW + 720 }]; await tab(p, 'pig'); await p.click(K_('actfeed')); ok(await has(p, kind === 'qq' ? '这个动作还没开，请联络管理员' : '這個動作還沒開，請聯絡管理員', 3000) && await has(p, kind === 'qq' ? '还要 12 分钟' : '還要 12 分鐘', 2000), kind + '：機器人回的繁體句子' + (kind === 'qq' ? '轉成簡體' : '原樣顯示')); { const m = (await text(p)).replace(/麻糬\d+|年糕/g, '').match(kind === 'qq' ? TW : CN); if (m) dirty.push('錯誤句：' + m[0]); }
        ok(!dirty.length, kind === 'qq' ? 'QQ 身分：整頁沒有繁體字' : '其他身分：沒有簡體字', dirty); await clean(s, '語言 ' + kind); }
    },

    /* 登入身分（沒有連結）：need_login、need_identity、選群 */
    async login() {
      reset({ guilds: [{ gid: G, name: '示範車隊', role: 'member' }] }); let s = await open({ t: null }), p = s.p; ok(await has(p, 'Aoi'), '登入身分、只綁一個群：直接開'); const f = await p.evaluate(() => window.__f.filter(x => x.u.includes('/car/'))); ok(f.length >= 2 && f.every(x => x.c === 'include' && !x.link) && log.every(x => !x.link), '登入身分：帶 Cookie、不帶 X-Car-Link', f.slice(0, 3)); ok(gets('card').every(x => x.q.gid === G), '登入身分：gid 用選到的群'); await clean(s, '登入');
      reset({ guilds: [{ gid: G, name: EVIL + '示範車隊', role: 'member' }, { gid: '223456789012345678', name: '示範車隊二', role: 'admin' }] }); s = await open({ t: null, wait: '示範車隊二' }); p = s.p; ok(await has(p, '<img src=x') && await p.evaluate(() => window.__x === undefined && !document.querySelector('img[src="x"]')), '選群清單：群名只是字'); ok(!gets('card').length, '還沒選群不讀名片');
      await p.locator('#app button', { hasText: '示範車隊二' }).click(); ok(await has(p, 'Aoi') && gets('card').slice(-1)[0].q.gid === '223456789012345678', '選了群才讀，gid 是選的那個'); ok(await p.evaluate(() => !/223456789012345678/.test(location.href) && !Object.keys(localStorage).some(k => /223456789012345678/.test(k + localStorage.getItem(k)))), 'gid 不寫進網址與 localStorage', p.url()); await clean(s, '選群');
      reset({ fail: { guilds: [401, { error: 'need_login' }] } }); s = await open({ t: null, wait: /登入|示範/ }); ok(await has(s.p, /登入/) && await s.p.evaluate(() => [...document.querySelectorAll('a')].some(a => /^(\.?\/|https:\/\/project-sekai-center\.com)/.test(a.getAttribute('href') || ''))), 'need_login：說明＋回主站登入的連結'); await clean(s, 'need_login');
      reset({ fail: { guilds: [403, { error: 'need_identity' }] } }); s = await open({ t: null, wait: /綁定|示範/ }); ok(await has(s.p, /綁定/), 'need_identity：請他先綁定'); ok(!GENERIC.test(await text(s.p)), 'need_identity：不是籠統的錯誤'); await clean(s, 'need_identity');
    },

    /* 複查補的：整包回應都是標籤（hard）；真的等到逾時、輪詢不疊加、換連結、連點、分數重送、QQ 的錯誤畫面（hard2） */
    async hard() {
      const probe = p => p.evaluate(() => ({ x: window.__x, n: document.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload], script:not([src]), iframe, object, embed').length }));
      /* 1. 機器人回的每一個字串都是標籤（代號、色碼、圖以外） */
      { const KEEP = /^(id|kind|look|bg|colors|panel|ink|sub|accent|color|image|ics|round|code|role|platform|identity|avatar)$/, evil = o => Array.isArray(o) ? o.map(evil) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, KEEP.test(k) ? v : typeof v === 'string' ? EVIL + v : evil(v)])) : o;
        reset({ role: 'admin', wrap: evil, meals: 0, feed: 120 }); F.card.attend = { rate: 96, ontime: 21, late: 2, noshow: 1, total: 24 }; F.card.badges = [{ id: 'x', name: '全勤' }];
        const s = await open({ wait: '<img src=x' }), p = s.p, seen = []; let r;
        for (const k of ['card', 'pig', 'play', 'top']) { await tab(p, k); await has(p, '<img src=x', 3000); await p.waitForTimeout(250); r = await probe(p); ok(r.x === undefined && r.n === 0, '整包都是標籤・' + k + '：沒有多出元素', r); seen.push((await text(p)).split('<img src=x').length - 1); }
        ok(seen.every(c => c >= 3), '整包都是標籤：四個分頁都把它當字顯示', seen);
        await tab(p, 'pig'); await p.click(K_('actfeed')); await until(() => posts('farm_act').length === 1); await p.waitForTimeout(300); r = await probe(p); ok(r.x === undefined && r.n === 0, '整包都是標籤・餵完的那句：沒有多出元素', r);
        await tab(p, 'play'); await p.click(K_('gfortune')); await until(() => posts('game_draw').length === 1); await p.waitForTimeout(300); r = await probe(p); ok(r.x === undefined && r.n === 0 && (await text(p)).includes('<img src=x'), '整包都是標籤・運勢的結果：只是字', r);
        await tab(p, 'top'); await p.click(K_('ics')); await p.waitForTimeout(400); r = await probe(p); ok(r.x === undefined && r.n === 0, '整包都是標籤・行事曆：沒有多出元素', r); ok(!s.net.some(u => !u.includes(API)), '整包都是標籤：沒有連到別的地方', s.net.filter(u => !u.includes(API))); await clean(s, '整包都是標籤'); }
    },

    /* 複查補的：回應的形狀不對、不是 JSON、網站的檔少一個——都不能整頁壞掉 */
    async shape() {
      const alive = p => p.evaluate(() => { const a = document.querySelector('#app'); return !!a && a.children.length > 0 && a.innerText.trim().length > 0; });
      /* 2. 有 pig_api 但內容缺或型別不對（機器人的檔版本不一致時最容易出現）：不能整頁壞掉 */
      { reset(); const B0 = { ok: true, pig_api: 1, now: NOW }, mk = o => [200, Object.assign({}, B0, o)], full = () => get(new URLSearchParams('part=card'))[1];
        const CASES = [['card', 'card', [mk({}), mk({ registered: true }), mk({ card: 'x' }), mk({ card: [] }), mk({ card: null, feat: null }), [200, Object.assign(full(), { feat: 'x' })], [200, Object.assign(full(), { feat: null })], [200, Object.assign(full(), { card: { name: null, bgs: 'x', theme: 3, hours: 'y', bonus: [], power: 0, pig: 'z', rank_bind: 7, badges: {} } })], [200, Object.assign(full(), { now: 'x', role: 7, platform: {} })], [200, Object.assign(full(), { admin: 'x' })], [200, Object.assign(full(), { admin: { farm: 'yes' } })]]],
          ['pig', 'farm', [mk({}), mk({ farm: null }), mk({ farm: 'x' }), mk({ farm: [] }), mk({ farm: {} }), mk({ farm: { pig: null, bars: 'x', acts: {}, sources: 3, log: 'y' } }), mk({ farm: { pig: { look: 3, name: {}, level: 'x', title: [], progress: 'p' }, bars: [null, 3, 'x', {}, { label: {}, value: 'a', max: null }], acts: [null, 4, {}, { id: {}, label: null, cost: 'x', left: {}, next_at: 'y' }], can_rename: 'x', name_max: 'y', sources: [null, 3, {}], log: [null, 3, { at: 'x', text: {} }] } })]],
          ['pig', 'farm_top', [mk({}), mk({ rows: 'x', pages: 'y', me: 3 }), mk({ rows: [null, 3, 'x', {}, { rank: 'a', owner: {}, pig: [], look: 5, level: null, me: 'z' }], pages: 1, page: 1 })]],
          ['play', 'game', [mk({}), mk({ games: 'x', today: 3 }), mk({ games: {}, today: null }), mk({ games: [null, 3, 'x', {}, { id: {}, kind: 'catch' }, { id: 'catch', kind: 'catch', name: null, left: 'x', max: {}, seconds: 'y', tiers: 'z', prize: 4 }, { id: 'f', kind: 'draw' }], today: { got: 'x', max: null } })]],
          ['top', 'hours', [mk({}), mk({ push: 'x', run: 3, me: 'y', range: {} }), mk({ push: [null, 3, {}, { rank: 'x', name: {}, hours: null }], run: null, me: null })]]];
        let nn = 0; for (const [tb, part, list] of CASES) for (const body of list) { nn++; reset({ role: 'admin' }); F.fail[part] = body; const s = await open({ tab: tb, wait: false }), p = s.p; await p.waitForTimeout(350); const t = await text(p), tag = '形狀不對 ' + part + ' ' + J(body[1]).replace(/"ok":true,"pig_api":1,"now":\d+,?/, '').slice(0, 46);
          ok(await alive(p), tag + '：畫面還在', t.slice(0, 60)); ok(!GENERIC.test(t) && !/\bnull\b/.test(t), tag + '：沒有印出 undefined、NaN、null', (t.match(/.{0,12}(undefined|\[object|NaN|null|出了點問題).{0,8}/) || [''])[0]); ok((await tabs(p)).length >= 1 || !!(await p.locator('[data-err]').count()), tag + '：有分頁可以走或有說明'); await clean(s, tag); }
        ok(nn >= 25, '形狀不對的情況都跑到', nn); }
      /* 3. 回來的不是 JSON（Cloudflare 的錯誤頁、空的） */
      for (const [name, f, re] of [['200 的 HTML', [200, '<html><body>ok</body></html>', 'raw'], /還沒更新|看不懂|連不上/], ['200 空的', [200, '', 'raw'], /還沒更新|看不懂|連不上/], ['502 的 HTML', [502, '<html><h1>502 Bad Gateway</h1></html>', 'raw'], /連不上機器人/], ['404 純文字', 'text', /還沒更新|找不到|連不上|HTTP 404/], ['520 的 HTML', [520, '<html>error</html>', 'raw'], /機器人|稍後再試|HTTP 520/]]) {
        reset({ fail: { '*': f } }); const s = await open({ wait: re }), t = await text(s.p); ok(re.test(t) && !GENERIC.test(t) && !/<html|Bad Gateway/.test(t), '不是 JSON：' + name + ' 有說明', t.slice(0, 100)); await clean(s, '不是 JSON ' + name); }
      /* 4. 檔案少一個（只部署了一部分、快取是舊的）：要有說明或退成沒有那個功能，不能卡在載入中 */
      { reset(); let s = await open({ t: 'qq', drop: /helper-qq\.js$/, wait: /Aoi/ }); ok(await has(s.p, 'Aoi') && (await tabs(s.p)).length === 4, 'helper-qq.js 沒載到：QQ 身分照樣能用（只是沒轉簡體）', (await text(s.p)).slice(0, 60)); await clean(s, '少 helper-qq.js');
        reset(); s = await open({ t: null, path: '/pig.html?demo=1', drop: /pig-demo\.js$/, wait: /連不上|載不到|重新整理/ }); const t = await text(s.p); ok(/連不上|載不到|重新整理/.test(t) && !/^\s*載入中/.test(t) && !GENERIC.test(t), 'pig-demo.js 沒載到：示範有說明', t.slice(0, 80)); ok(!log.length, 'pig-demo.js 沒載到：也不會改去連機器人', log.map(x => x.path)); await clean(s, '少 pig-demo.js');
        reset(); s = await open({ drop: /pigkit\.js$/, wait: false }); await s.p.waitForTimeout(700); const t2 = await text(s.p); ok(!/載入中/.test(t2) && /有檔案沒載到（pigkit\.js）/.test(t2) && /重新整理/.test(t2), 'js/pigkit.js 沒載到：說是哪個檔沒載到，給重新整理（js/helper-boot.js）', t2.trim().slice(0, 60)); { const bb = await s.p.locator('#app button').first().boundingBox(); ok(bb && bb.height >= 44 && bb.width >= 44, '那顆重新整理按鈕夠大', bb); } ok(!log.length, 'pigkit.js 沒載到：不送任何請求', log.length); await clean(s, '少 pigkit.js'); }
    },

    async hard2() {
      const probe = p => p.evaluate(() => ({ x: window.__x, n: document.querySelectorAll('img[src="x"], svg[onload], [onerror], [onload], script:not([src]), iframe, object, embed').length }));
      /* 5. 真的等到逾時（假時鐘走 20 秒）：讀取說太久沒回應，寫入說可能已經送出，重試用同一個 rid */
      { const never = () => new Promise(() => {}); reset({ fail: { card: never } }); let s = await open({ wait: false, clock: true }), p = s.p; await until(() => gets('card').length >= 1); await p.clock.runFor(19000); await p.waitForTimeout(150); ok(!/等了很久|太久|連不上|逾時/.test(await text(p)), '還沒 20 秒不算逾時', (await text(p)).slice(0, 60)); await p.clock.runFor(2500);
        ok(await has(p, /等了很久|太久沒有回應|連不上機器人/), '讀取等 20 秒沒回應：說原因', (await text(p)).slice(0, 80)); ok(!GENERIC.test(await text(p)), '讀取逾時：不是籠統的錯誤'); await clean(s, '讀取逾時');
        reset({ meals: 0, feed: 120 }); s = await open({ tab: 'pig', wait: '餵一餐', clock: true }); p = s.p; F.once.farm_act = never; await p.click(K_('actfeed')); await until(() => posts('farm_act').length === 1); await p.clock.runFor(21000); ok(await has(p, /可能已經送出/), '寫入等 20 秒沒回應：說可能已經送出', (await text(p)).slice(-120));
        await p.waitForFunction(() => { const b = document.querySelector('[data-k="actfeed"]'); return b && !b.disabled; }, 0, { timeout: 3000 }).catch(() => {}); await p.click(K_('actfeed')); ok(await until(() => posts('farm_act').length === 2) && posts('farm_act')[0].b.rid === posts('farm_act')[1].b.rid, '真的逾時之後重試用同一個 rid', posts('farm_act').map(x => x.b.rid)); await clean(s, '寫入逾時'); }
      /* 6. 輪詢：來回切分頁不會疊出好幾個計時器；頁面看不到時不讀 */
      { reset(); const s = await open({ tab: 'top', wait: /12\/20/, clock: true }), p = s.p; for (let i = 0; i < 4; i++) for (const k of ['card', 'pig', 'play', 'top']) await tab(p, k); for (let i = 0; i < 3; i++) { await p.evaluate(t => { location.hash = 't=' + t + '&p=top'; }, s.tok); await p.waitForTimeout(300); } await has(p, /12\/20/); await p.waitForTimeout(400); const g = gets().length; await p.clock.runFor(61000); await p.waitForTimeout(250); const d = gets().slice(g).map(x => x.part);
        ok(d.length === 1 && d[0] === 'hours', '切了 16 次分頁、重貼三次連結之後，60 秒還是只重讀一次目前這一頁', d); const g2 = gets().length;
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.clock.runFor(185000); await p.waitForTimeout(200); ok(gets().length === g2, '頁面看不到時不輪詢', gets().slice(g2).map(x => x.part));
        await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => false, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.clock.runFor(61000); ok(await until(() => gets().length > g2, 2000) && gets().length - g2 <= 2, '回到頁面之後繼續輪詢（不會一次補讀一堆）', gets().slice(g2).map(x => x.part)); await clean(s, '輪詢 2'); }
      /* 7. 排行看了好幾頁之後輪詢：不重複、不越長越多；錯誤說明不會一直疊 */
      { reset({ tops: 45, meals: 0, feed: 120 }); const s = await open({ tab: 'pig', wait: '年糕', clock: true }), p = s.p; await p.click(K_('more')); await has(p, '麻糬39'); await p.click(K_('more')); await has(p, '麻糬44'); const rows = () => p.evaluate(() => [...document.querySelectorAll('#app .rk')].map(e => e.innerText.replace(/\s+/g, ' ').trim()));
        const r0 = await rows(); for (let i = 0; i < 3; i++) { await p.clock.runFor(61000); await p.waitForTimeout(250); } const r1 = await rows(); ok(r1.length <= 45 && new Set(r1).size === r1.length && r0.length === 45, '輪詢三次之後排行沒有重複的列、沒有變長', [r0.length, r1.length]);
        for (let i = 0; i < 6; i++) { F.once.farm_act = [409, { error: '現在不行 ' + i, code: 'limit' }]; const k = posts('farm_act').length; await p.click(K_('actfeed')); await until(() => posts('farm_act').length > k); await has(p, '現在不行 ' + i, 2000); } ok(await p.locator('[data-err]').count() <= 2 && !(await text(p)).includes('現在不行 3'), '同一個動作錯六次：畫面只留最後一次的說明', await p.locator('[data-err]').count()); await clean(s, '不會越長越多'); }
      /* 8. 開著頁面又貼一條新連結（hashchange）：新的 token 一樣從網址拿掉，之後用新的 */
      { reset(); const s = await open(), p = s.p, t2 = tok('dc', 900), g = log.length; await p.evaluate(t => { location.hash = 't=' + t + '&p=top'; }, t2); ok(await until(() => log.length > g && log.slice(-1)[0].link === t2) && await has(p, /12\/20–12\/31/), '貼新連結：之後的請求用新的 token，開到指定的分頁', log.slice(g).map(x => x.part));
        ok(await p.evaluate(() => !/[#&?]t=/.test(location.href) && (location.hash === '' || location.hash === '#')) && await p.evaluate(() => sessionStorage.getItem('sch-link')) === t2, '貼新連結：token 一樣從網址拿掉、sessionStorage 換成新的', p.url().slice(0, 60)); ok(log.slice(g).every(x => x.link === t2), '貼新連結：沒有請求還在用舊的', log.slice(g).filter(x => x.link !== t2).length);
        await p.goBack().catch(() => {}); await p.waitForTimeout(300); ok(!/[#&?]t=/.test(p.url()) && s.nav.filter(u => u.includes(t2)).length <= 1, '貼新連結：按上一頁也回不到帶 token 的網址', p.url().slice(0, 80)); await s.ctx.close();
        reset(); const s3 = await open({ tab: 'pig', wait: '餵一餐' }); await s3.p.evaluate(() => { location.hash = 'p=<img src=x onerror=window.__x=1>'; }); await s3.p.waitForTimeout(250); await s3.p.evaluate(() => { location.hash = 'p=top'; }); ok(await has(s3.p, /12\/20–12\/31/) && (await probe(s3.p)).x === undefined && await s3.p.evaluate(() => location.hash === '' || location.hash === '#'), '網址的 p= 是怪字不會壞，正常的 p= 會切分頁並拿掉'); await clean(s3, 'hash 的 p'); }
      /* 9. 連點：運勢、開局都只送一次（不能靠連點多拿） */
      { reset(); const slow = async () => { await new Promise(f => setTimeout(f, 400)); return null; }; F.fail.game_draw = slow; F.fail.game_start = slow; let s = await open({ tab: 'play', wait: '每日運勢' }), p = s.p; await p.dblclick(K_('gfortune')).catch(() => {}); await p.click(K_('gcatch'), { timeout: 300 }).catch(() => {}); await p.waitForTimeout(900); ok(posts('game_draw').length === 1 && posts().length === 1, '運勢連點兩下只送一次、送出中不能開別的', posts().map(x => x.act)); await clean(s, '運勢連點');
        reset(); F.fail.game_start = slow; s = await open({ tab: 'play', wait: '接飼料' }); await s.p.dblclick(K_('gcatch')).catch(() => {}); await s.p.waitForTimeout(900); ok(posts('game_start').length === 1, '開局連點兩下只送一次 game_start', posts().map(x => x.act)); await s.ctx.close(); }
      /* 10. 分數交不出去再送一次：同一個 round、同一個分數，成功之後不能再送 */
      { reset({ seconds: 6 }); const s = await open({ tab: 'play', wait: '接飼料', clock: true }), p = s.p; F.once.game_end = [502, { error: 'bot_unreachable' }]; await p.click(K_('gcatch')); await until(() => p.locator('#gm-c').count()); await p.clock.runFor(8000); ok(await until(() => posts('game_end').length === 1) && await until(() => p.locator(K_('gresend')).count(), 3000), '分數交不出去：有「再送一次」', (await text(p)).slice(-100));
        if (await p.locator(K_('gresend')).count()) { await p.click(K_('gresend')); ok(await until(() => posts('game_end').length === 2), '再送一次會送'); const e = posts('game_end').map(x => x.b); ok(e.length === 2 && e[0].round === e[1].round && e[0].score === e[1].score, '再送一次：同一個 round、同一個分數', e); await p.waitForTimeout(300); ok(!(await p.locator(K_('gresend')).count()) && /再玩一次|回小遊戲/.test(await text(p)), '交出去之後沒有「再送一次」'); await p.clock.runFor(20000); await p.waitForTimeout(200); ok(posts('game_end').length === 2 && posts('game_start').length === 1, '交出去之後不會自己再送', posts().map(x => x.act)); } await clean(s, '分數重送'); }
      /* 11. QQ 身分：錯誤畫面也是簡體；「看我的排名」回 qq.html，網址不帶 token */
      { const TW = /.{0,6}[設報時頻圖機換權頁還這個們說點關開餵飼數檔遊戲連結錄歷經過來隻階離車隊員綜豬].{0,6}/;
        for (const [name, f, re] of [['not_pig', [409, { error: '這個群還沒有開豬圈版', code: 'not_pig' }], /还没有开猪圈版/], ['host_mixed', [503, { error: '主機的檔案版本不一致', code: 'host_mixed' }], /版本不一致/], ['舊主機', [200, { ok: true, role: 'member' }], /还没更新/], ['502', [502, { error: 'bot_unreachable' }], /连不上机器人/]]) { reset({ platform: 'qq', gid: 'qqg_' + QG, fail: { '*': f } }); const s = await open({ t: 'qq', wait: re }), t = await text(s.p); ok(re.test(t), 'QQ 身分・' + name + '：錯誤畫面是簡體', t.slice(0, 80)); ok(!TW.test(t), 'QQ 身分・' + name + '：錯誤畫面沒有繁體字', (t.match(TW) || [''])[0]); await clean(s, 'QQ 錯誤 ' + name); }
        reset({ platform: 'qq', gid: 'qqg_' + QG }); const s = await open({ t: 'qq', wait: /Aoi/ }), p = s.p; ok(await p.locator(K_('rank')).count() === 1, 'QQ 身分＋有綁 ID：有「看我的排名」'); if (await p.locator(K_('rank')).count()) { await p.click(K_('rank')); await p.waitForURL(/qq\.html/, { timeout: 4000 }).catch(() => {}); ok(/\/qq\.html$/.test(p.url()) && !/[#?&]t=|1234567890/.test(p.url()), '看我的排名：開 qq.html，網址不帶 token 與遊戲 ID', p.url()); ok(await p.evaluate(() => sessionStorage.getItem('qq-tab')) === 'rank' && await p.evaluate(() => sessionStorage.getItem('sch-link')) === s.tok, '看我的排名：切到排名分頁、連結留在 sessionStorage'); } await s.ctx.close();
        reset(); const s2 = await open(); ok(!(await s2.p.locator(K_('rank')).count()) || await s2.p.evaluate(() => { const a = document.querySelector('[data-k="rank"]'); return !a.getAttribute('href') || /^(\.?\/|https:\/\/project-sekai-center\.com\/)/.test(a.getAttribute('href')); }), '其他身分：沒有這顆按鈕，或只連到本站'); await clean(s2, '排名按鈕'); }
      /* 12. 管理員自己沒登記：還是看得到開關（機器人會回 registered:false＋admin） */
      { reset({ role: 'admin' }); F.fail['*'] = [200, { ok: true, pig_api: 1, registered: false, role: 'admin', now: NOW, admin: { farm: true, game: true, card: true } }]; const s = await open({ wait: /還沒有登記/ }); ok(await has(s.p, /還沒有登記/), '管理員沒登記：說還沒有登記'); todo(await s.p.locator('[role=switch]').count() === 3, '管理員自己沒登記倍率時（機器人回 registered:false＋admin）畫面沒有三個開關，他關掉功能之後沒辦法從網頁再打開', await s.p.locator('[role=switch]').count()); await clean(s, '管理員沒登記'); }
    },
  };
  try { for (const k of Object.keys(SEC)) if (!only.length || only.includes(k)) { const b0 = bad, t0 = Date.now(); try { await SEC[k](); } catch (e) { ok(false, k + ' 中斷：' + String(e && e.stack || e).slice(0, 700)); } console.log(`  ${k}：${bad === b0 ? '過' : '沒過 ' + (bad - b0) + ' 項'}（${((Date.now() - t0) / 1000).toFixed(1)} 秒）`); await Promise.all(br.contexts().map(c => c.close().catch(() => {}))); } }
  finally { await br.close(); srv.close(); }
}
