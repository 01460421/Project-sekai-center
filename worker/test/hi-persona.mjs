/* hi-persona.js（角色段、年級→模型）、hi-chars.js（設定卡）、tools/build-hi-chars.py 的測試。不碰網路。
   跑法：node worker/test/hi-persona.mjs */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../src/hi-persona.js';
import { CHARS } from '../src/hi-chars.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400)); } };
const KEYS = 'ichika saki honami shiho minori haruka airi shizuku kohane an akito toya tsukasa emu nene rui kanade mafuyu ena mizuki miku rin len luka meiko kaito'.split(' ');

console.log('設定卡');
ok(Object.keys(CHARS).join() === KEYS.join(), '26 位都在，順序＝編號', Object.keys(CHARS));
ok(KEYS.every((k, i) => CHARS[k].id === i + 1 && CHARS[k].key === k), '編號與代稱對得上');
ok(KEYS.every(k => /^#[0-9a-f]{6}$/.test(CHARS[k].color) && CHARS[k].asks.length === 4 && CHARS[k].hello), '介面要用的欄位齊全');
ok(!/"(src|evidence)"/.test(JSON.stringify(CHARS)), '出處沒有帶進輸出');

console.log('角色段');
const texts = KEYS.map(P.personaText);
ok(new Set(texts).size === 26 && KEYS.every((k, i) => P.personaText(k) === texts[i]), '每位不同，同一位每次都一樣');
ok(texts.every(t => t.length < 2300), '每位不到 2300 字', Math.max(...texts.map(t => t.length)));
ok(texts.every(t => !/undefined|null|\[object|\d{4}[/-]\d\d/.test(t)), '沒有漏值，也沒有會變的日期');
for (const [name, re] of [['不做戀愛或性相關互動', /未成年[^\n]*不做戀愛或性相關的互動，不扮演戀人，不描寫身體/], ['危險情況跳出角色並給求助專線', /自傷[^\n]*放下角色[^\n]*1925[^\n]*1995[^\n]*1980/], ['說明自己是 AI', /是不是真人[^\n]*AI/],
  ['不用聲優身分', /不以聲優的身分/], ['先查劇情、查不到不編', /先用 read_story[^\n]*不編造/], ['不寫性相關內容，不論包裝', /不寫、不翻譯、不續寫[^\n]*同人文/], ['受暴打 113、不在台灣用當地電話', /113；不在台灣/], ['引用上限', /最多兩句短句，附上劇情名稱/], ['先問劇透', /要不要被劇透/], ['範圍外照樣不做', /範圍外的事，照樣不做/]]) ok(texts.every(t => re.test(t)), '界線與規則：' + name);
ok(P.personaText('miku').includes('不要自稱幾年生') && !P.personaText('miku').includes('升級前'), '虛擬歌手沒有年級');

console.log('年級的時期');
ok(/升級前/.test(P.gradeNote('akito', 1)) && /目前/.test(P.gradeNote('akito', 2)) && /目前/.test(P.gradeNote('akito', 3)), '原一年級組：1 是升級前，2、3 是目前');
ok(/目前/.test(P.gradeNote('tsukasa', 1)) && /升級前/.test(P.gradeNote('tsukasa', 2)) && /目前/.test(P.gradeNote('tsukasa', 3)), '原二年級組：2 是升級前，1、3 是目前');
ok(/查資料、計算、讀劇情一律用最新資料/.test(P.gradeNote('ena', 2)) && /被問到再說/.test(P.personaText('ena')), '升級前只影響閒聊，不會因此說不知道');
ok([1, 2, 3].every(g => P.gradeNote('kaito', g) === ''), '虛擬歌手不附');

console.log('模型');
const R = [1, 2, 3].map(g => P.gradeRequest(g));
ok(R.map(r => r.model).join() === 'claude-sonnet-5-6,claude-sonnet-5-6,claude-sonnet-5-6' && R.map(r => r.output_config.effort).join() === 'low,medium,high', '三個年級都是 Sonnet 5.6，強度低／中／高');
const H = P.gradeRequest(1, { kind: 'guest' });
ok(H.model === 'claude-haiku-5-5' && H.output_config.effort === 'medium' && [2, 3].every(g => P.gradeOf(g, 'guest') === P.GRADES[g]) && ['user', 'admin', undefined].every(k => P.gradeOf(1, k) === P.GRADES[1]), '只有訪客的一年生是 Haiku');
ok(!('fallbacks' in H) && R.every(r => r.fallbacks === 'default'), 'Haiku 不送 fallbacks');
ok(R.concat(H).every(r => r.thinking.type === 'adaptive' && !('budget_tokens' in r.thinking) && !('temperature' in r) && !('tool_choice' in r)), '只送三個模型都收的 thinking，沒有取樣參數與強制工具');
ok(R.concat(H).every(r => r.max_tokens >= 16000 && r.max_tokens <= 128000), '輸出上限夠寫摘要、沒超過模型上限');
const at = r => r.context_management.edits[0].trigger.value;
ok(at(H) < P.LONG_PROMPT.over && R.every(r => at(r) === 150000), 'Haiku 在加價門檻前壓縮');
const low = P.gradeRequest(3, { out: 5000, unbind: true });
ok(low.max_tokens === 5000 && at(low) > 500000 && low.thinking.block_binding.prefix_mismatch_behavior === 'drop_block', '額度快用完時先不壓縮；unbind 會丟掉對不上的思考');
ok(P.gradeRequest(1, { out: 999999 }).max_tokens === P.GRADES[1].max, 'out 不會超過該年級上限');
ok(P.isChar('akito') && !P.isChar('constructor') && !P.isChar(1) && P.isGrade(1) && !P.isGrade('1') && !P.isGrade(4), '輸入檢查');
const pub = P.publicChars();
ok(pub.chars.length === 26 && !/tone|facts|decline|claude-/.test(JSON.stringify(pub)) && pub.grades.length === 3, 'GET /hi/chars 不含語氣、事實與模型 id', Object.keys(pub.chars[0]));

console.log('範例問題');
{
  const c = CHARS.akito, keep = c.ask_at, T = Date.UTC(2027, 0, 1), asks = now => P.publicChars(now).chars[10].asks;
  c.ask_at = { 0: T / 1000, 1: 0 };
  ok(!asks(T - 1).includes(c.asks[0]) && asks(T).includes(c.asks[0]) && !asks(T).includes(c.asks[1]) && asks(T - 1).length === 4 && new Set(asks(T - 1)).size === 4 && asks(T - 1).includes(c.asks[2]), '台服還沒開放的先不給，時間到才出現；不知道時間的不給；補滿四題', asks(T - 1));
  if (keep) c.ask_at = keep; else delete c.ask_at;
  ok(!/ask_at/.test(JSON.stringify(P.publicChars())), '開放時間不輸出');
}

console.log('產生器');
const TOOL = fileURLToPath(new URL('../../tools/build-hi-chars.py', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'hichars-')), out = join(dir, 'out.js');
const base = { id: 11, key: 'akito', name: '東雲彰人', unit: 'Vivid BAD SQUAD', self: '我', grades: ['一年級', '二年級'], tone: ['短句♪', 'b', 'c', 'd'], calls: { 冬彌: '冬彌' }, topics: ['a', 'b', 'c'], avoid: ['a', 'b'], view: 'v',
  facts: [{ text: '甲', src: 'street_01_05' }, { text: '乙', src: ['event_21_08'] }, { text: '丙', src: 'self_akito_2nd' }], hello: 'h', asks: ['1', '2', '3', '4'], decline: 'd', error: 'e', samples: ['a', 'b'], evidence: [] };
const gen = (o, ...args) => { writeFileSync(join(dir, 'akito.json'), JSON.stringify(Object.assign({}, base, o))); rmSync(out, { force: true }); const r = spawnSync('python3', [TOOL, dir, '--out', out, ...args], { encoding: 'utf8' }); return { code: r.status, log: r.stdout + r.stderr, js: existsSync(out) ? readFileSync(out, 'utf8') : '' }; };
let g = gen({}, '--partial');
ok(g.code === 0 && g.js.includes('"乙"') && !g.js.includes('event_21_08'), '合格的產生，出處不輸出（文字與清單都收）', g.log);
ok(gen({}).code === 1 && !gen({}).js, '沒湊齊 26 位不寫檔');
g = gen({ facts: base.facts.concat({ text: '未來的事', src: 'event_9999_01' }) }, '--partial');
ok(g.code === 0 && !g.js.includes('未來的事') && g.log.includes('未來的事'), '台服還沒開放的事實不收，並印出來', g.log);
g = gen({ asks: ['1', { text: '未來那次比賽怎麼樣？', src: 'event_9999_01' }, { text: '以前的事？', src: 'event_21_08' }, '4'] }, '--partial');
ok(g.code === 0 && g.js.includes('"ask_at": {"1": 0}') && g.js.includes('未來那次比賽') && !g.js.includes('event_'), '範例問題的出處還沒開放：記下是第幾題', g.log);
const names = f => [...readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8').split('export const ST_EVENTS')[1].split('\n')[0].matchAll(/\[(\d+), ?"([^"]{4,14})", ?"event_/g)], tw = new Set(names('stories-index.js').map(m => m[1])), jpOnly = names('stories-index-jp.js').find(m => !tw.has(m[1]))[2];
g = gen({ asks: ['聊聊「' + jpOnly + '」', '2', '3', '4'] }, '--partial');
ok(g.code === 0 && g.js.includes('"ask_at": {"0":'), '範例問題直接寫到還沒開放的活動名稱也抓得到', [jpOnly, g.log]);
for (const [n, o] of [['表情符號', { hello: '嗨\u{1F600}' }], ['太長', { hello: '字'.repeat(40) }], ['代稱不符', { id: 12 }], ['缺欄位', { decline: '' }], ['沒有出處', { facts: base.facts.concat({ text: '丁' }) }], ['網址', { view: 'https://x.test' }]]) { g = gen(o, '--partial'); ok(g.code === 1 && !g.js, '擋下：' + n, g.log); }
rmSync(dir, { recursive: true, force: true });

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
