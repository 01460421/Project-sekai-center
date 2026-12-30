// 豬圈版設定頁的純函式：由誰負責、文字轉換、空白版、示意圖、示範資料。node tests/helper-pig.mjs（畫面在 tests/helper-pig-page.mjs）
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
for (const f of ['helper-art', 'helper-mods', 'helper-sample', 'helper-pic', 'helper-look', 'helper-qq', 'helper-pigpic', 'helper-pig', 'helper-demo-texts', 'helper-demo', 'helper-link']) vm.runInThisContext(readFileSync(new URL('../js/' + f + '.js', import.meta.url), 'utf8'));
let bad = 0; const eq = (a, b, n) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL ' + n, JSON.stringify(a), '≠', JSON.stringify(b)); } }, ok = (c, n) => eq(!!c, true, n);
const { HelperPig: P, HelperQQ: Q, HelperLook: L, HelperMods: M, HelperDemo: D, HelperLink: K } = globalThis;

/* 小豬：代號跟 QQ 版同一份，名字是繁體、不重複，圖都在，授權檔有留 */
eq(P.PIGS.map(p => p[0]), Q.PIGS.map(p => p[0]), '小豬代號'); ok(P.PIGS.every(p => p[1]) && new Set(P.PIGS.map(p => p[1])).size === P.PIGS.length, '小豬名字'); ok(!/[猪复读长钱]/.test(P.PIGS.join()), '名字是繁體');
ok(P.PIGS.every(p => existsSync(new URL('../img/pig/' + p[0] + '.webp', import.meta.url))) && existsSync(new URL('../img/pig/LICENSE.txt', import.meta.url)), '圖與授權檔');
/* 轉字：沒開不動；開了只換原本的說法，名字不動 */
eq(P.tr('小幫手喵'), '小幫手喵', '沒開不轉');
P.on(true, () => ['喵喵隊', '小幫手研究室']); eq([P.tr('問小幫手'), P.tr('都到齊了喵。'), P.tr('喵嗚，徵貓中'), P.tr('喵喵隊的小幫手'), P.tr('小幫手研究室'), P.tr('頻道')], ['問豬圈', '都到齊了噗。', '噗，徵豬中', '喵喵隊的豬圈', '小幫手研究室', '頻道'], '轉字'); P.on(false); eq(P.tr('喵'), '喵', '關掉就不轉');
/* 由誰負責的一句話 */
const bot = (owner, want, o = {}) => ({ owner, want, options: [['old', '原有機器人'], ['cat', '小幫手'], ['pig', '豬圈']].map(x => ({ id: x[0], name: x[1], in_guild: true, online: true, ...o[x[0]] })) });
eq(P.state(bot('pig', 'pig')), '現在由「豬圈」回話', '一般'); eq(P.state(bot('cat', 'pig', { pig: { online: false } })), '現在由「小幫手」回話。設定的「豬圈」沒有連線，先由牠代班', '代班'); ok(/不在這個伺服器/.test(P.state(bot('cat', 'pig', { pig: { in_guild: false } }))), '沒進來');
eq(P.state(bot('', 'pig')), '現在沒有機器人在回話', '沒人'); eq(P.state(bot('cat', 'any')), '現在由「小幫手」回話', 'want=any');
/* 空白版與外觀 */
const pig = await D('pig')(), cat = await D('admin')(), st = JSON.parse(JSON.stringify(pig.style)); P.dress(st);
eq([st.base.deco, st.base.deco_set, st.base.pig_amt, st.base.bg.type, st.base.chara, st.base.frames.on, st.base.empty_text, st.base.anim.ask_text], ['custom', ['pig'], 3, 'color', [], false, '徵豬中', '換房嗎'], '還沒問過＝空白版加小豬');
{ const s = { look: { done: true }, base: { deco: 'custom', deco_set: ['cat', 'pig', 'star'], anim: { ask_text: '自己寫的' } }, per: { room: { deco_set: ['cat'] } } }; P.dress(s); eq([s.base.deco_set, s.per.room.deco_set, s.base.anim.ask_text], [['pig', 'star'], ['pig'], '自己寫的'], '貓的裝飾一律是小豬，改過的字留著'); }
eq(P.more({ kinds: ['schedule', 'room'], preview_kinds: ['schedule', 'rank', 'room', 'help'] }).map(x => x[0]), ['rank', 'help'], '只能看的圖'); eq(P.more({}), [], '沒給就沒有');
/* 接口的形狀：有給才帶；豬圈的房號圖不送動圖 */
const raw = { ok: true, role: 'member', uid: '1', guild: { name: 'g' }, me: {} }; ok(!('skin' in K.page(raw)) && !('bot' in K.page(raw)), '原本的不多欄位'); eq([K.page({ ...raw, skin: 'pig', bot: bot('pig', 'pig') }).skin, K.page({ ...raw, skin: 'pig', bot: bot('pig', 'pig') }).bot.owner], ['pig', 'pig'], '帶過來');
/* 示範：名字一律 Aoi、沒有原本的說法 */
const text = JSON.stringify({ ...pig, bot: 0 }); ok(!/喵|貓|小幫手|小海|阿月|星野|米糕|小滿|柚子|白川/.test(text), '示範資料乾淨 ' + (text.match(/.{6}(喵|貓|小幫手|小海|阿月|星野|米糕|小滿|柚子|白川).{6}/) || [''])[0]);
eq([pig.skin, pig.role, pig.main.people.every(p => p.name === 'Aoi'), pig.main.values['rules.runners_n'], pig.style.look.done], ['pig', 'admin', true, '1', false], '示範管理員'); ok(!('skin' in cat) && !('bot' in cat) && /小海/.test(JSON.stringify(cat)), '原本的示範不變');
{ const m = D('pig-member'), d = await m(); eq([d.role, d.skin, d.name, d.main], ['member', 'pig', 'Aoi', undefined], '示範成員'); eq((await m({ action: 'owner', value: 'cat' }).catch(e => e)).status, 403, '成員不能換'); }
{ const a = D('pig'); eq((await a({ action: 'owner', value: 'old' }).catch(e => e)).status, 409, '沒進伺服器不能選'); eq((await a({ action: 'owner', value: 'x' }).catch(e => e)).status, 400, '沒有這隻'); const r = await a({ action: 'owner', value: 'cat' }); eq([r.skin, r.bot.owner], ['cat', 'cat'], '換成小幫手'); eq((await a()).skin, 'cat', '重讀'); await a({ action: 'owner', value: 'pig' }); eq((await a()).style.look.done, false, '換回來外觀還在'); }
/* 示意圖用到的字與顏色（畫面另測） */
eq(M.LOOKS.length > 0 && globalThis.HelperPigPic.KINDS.length, 14, '圖種'); const src = readFileSync(new URL('../js/helper-pigpic.js', import.meta.url), 'utf8'); ok(!/喵|徵貓/.test(src), '示意圖沒有原本的的字');
/* 沒挑過小豬：機器人不給 pigs，要補上才有「挑小豬」；挑過的不動 */
{ const s = { look: { done: true }, base: {}, per: {} }, t = { look: { done: true }, base: { pigs: ['pig'] }, per: {} }; P.dress(s); P.dress(t); eq([s.base.pigs, t.base.pigs], [[], ['pig']], '挑小豬'); }
/* 顏色：跟小幫手共用一份色票，豬圈版自己不另設；頁面的字都看得清楚（ink2 在 tan 上是原本就有的 4.31，小幫手的畫面不能動，先守住不再變淡） */
ok(!/--[a-z0-9-]+:|body\.pig|html\.pig/.test(readFileSync(new URL('../css/helper-pig.css', import.meta.url), 'utf8').split('.pp')[0]), '不另設色票和底色');
const css = readFileSync(new URL('../css/helper.css', import.meta.url), 'utf8'), v = n => (css.match(new RegExp('--' + n + ':(#[0-9a-f]{6})')) || [])[1];
for (const [a, b, min] of [['ink', 'bg'], ['ink2', 'bg'], ['ink2', 'soft'], ['acc', 'bg'], ['acc', 'acc-bg'], ['btn-ink', 'btn'], ['ink2', 'tan', 4.3]]) ok(M.contrast(v(a), v(b)) >= (min || 4.5), a + ' 在 ' + b + ' 上 ' + M.contrast(v(a), v(b)).toFixed(2));
/* 舊 iPad Safari 與站上規矩 */
for (const f of ['js/helper-pig.js', 'js/helper-pigpic.js', 'css/helper-pig.css']) { const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); ok(!/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?=|\|\|=|=>|`|\binset:|aspect-ratio:|[^-]gap:/.test(s), f + ' 舊 Safari'); ok(!/CDN/i.test(s) && !/[\u{1F300}-\u{1FAFF}]/u.test(s), f + ' 沒有 emoji、CDN'); }
if (bad) { console.log(bad + ' 項沒過'); process.exit(1); } console.log('豬圈版設定頁：全部通過');
