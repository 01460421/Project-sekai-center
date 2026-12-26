/* hi-story.js（read_story）的測試：目錄用 repo 裡真的 data/*.js，劇本是假的，不碰網路。
   跑法：node worker/test/hi-story.mjs　　加 --live 會另外到素材站讀幾話真的劇本 */
import { readFileSync } from 'node:fs';
import { readStory, condense, STORY_TOOL, _resetStory } from '../src/hi-story.js';
import { Say, readConst } from '../src/hi-data.js';

let fail = 0;
const ok = (c, name, extra) => { if (c) console.log('  ✓ ' + name); else { fail++; console.log('  ✕ ' + name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 700)); } };
const real = globalThis.fetch, clock = Date.now, env = { SITE_BASE: 'https://project-sekai-center.com' };
const file = (f, n) => readConst(readFileSync(new URL('../../data/' + f, import.meta.url), 'utf8'), n);
/* 資料每天更新，期數不寫死：FUT＝台服目錄最新一期（時間設在它開始前一天），JPO＝只有日服有的一期 */
const twEv = file('stories-index.js', 'ST_EVENTS'), start = {}; file('event-info.js', 'EVENT_INFO').ev.forEach(e => { start[e[0]] = e[5]; });
const FUT = twEv.filter(e => start[e[0]] && e[3]).sort((a, b) => b[0] - a[0])[0], JPO = file('stories-index-jp.js', 'ST_EVENTS').find(e => !twEv.some(t => t[0] === e[0]));
const NOW = start[FUT[0]] - 864e5, fut = 'event:' + FUT[0], jpo = 'event:' + JPO[0];
let seen = [], serve = () => null, now = NOW, live = false;
Date.now = () => now;
globalThis.fetch = async (u, o) => {
  u = String(u); seen.push(u);
  const m = /^https:\/\/project-sekai-center\.com\/(data\/[\w-]+\.js)$/.exec(u);
  if (m) return new Response(readFileSync(new URL('../../' + m[1], import.meta.url)));
  if (live) return real(u, o);
  const r = serve(u, o); if (r instanceof Error) throw r;
  return r instanceof Response ? r : new Response(r ? JSON.stringify(r) : 'x', { status: r ? 200 : 404 });
};
const src = () => seen.filter(u => !/project-sekai-center/.test(u));
const make = rows => ({ Snippets: rows.map((r, i) => ({ Action: r[0] ? 1 : 6, ReferenceIndex: i })), TalkData: rows.map(r => ({ WindowDisplayName: r[0], Body: r[1] })), SpecialEffectData: rows.map(r => ({ EffectType: 8, StringVal: r[1] })) });
const err = async p => { try { await p; return null; } catch (e) { return e; } };
const go = a => { seen = []; return readStory(env, a); };
const DEMO = make([['', '神山高中'], ['彰人', '喂，冬彌。\n走了。'], ['彰人', '別發呆。'], ['冬彌', '……'], ['冬彌', '嗯，抱歉。'], ['杏', '等等我！']]);

console.log('壓縮');
ok(JSON.stringify(condense(DEMO)) === JSON.stringify([['', '神山高中'], ['彰人', '喂，冬彌。走了。別發呆。'], ['冬彌', '嗯，抱歉。'], ['杏', '等等我！']]), '字幕保留、同一人併句、去換行、略過只有標點的', condense(DEMO));
ok(condense({}).length === 0 && condense({ Snippets: [{ Action: 1, ReferenceIndex: 9 }] }).length === 0, '缺欄位不會壞');

console.log('找目錄');
let r = await go({ char: 'akito' });
ok(r.found.length && r.found.every(x => x.ref) && src().length === 0, '只給角色也找得到，不去抓劇本', r.found[0]);
r = await go({ kind: 'event', char: 'akito 冬彌' });
ok(r.total > 5 && r.found.filter(x => x.chars).every(x => /彰人/.test(x.chars) && /冬彌/.test(x.chars)), '兩位角色要都在', r.found.slice(0, 3));
r = await go({ q: FUT[1], kind: 'event' });
const wl = r.found[0];
ok(wl && wl.ref === fut && !wl.outline && !wl.episodes && /未開放/.test(wl.status) && /劇透/.test(r.note), '活動還沒開始：只給名稱與狀態', r);
ok((await go({ q: FUT[1], kind: 'event', spoiler_ok: true })).found[0].outline, '同意劇透後才給大綱');
r = await go({ q: JPO[1], kind: 'event' });
ok(/日服先行/.test(r.found[0].status) && !r.found[0].outline, '日服才有的標示日服先行', r);
const af = file('stories-index.js', 'ST_SPECIAL').filter(x => /^aprilfool_20\d\d/.test(x[3][0][2])).pop(), afY = +af[3][0][2].slice(10, 14) + 1, keep = now;
now = Date.parse(afY + '-03-31T23:00:00+08:00'); ok((await go({ ref: 'special:' + af[0] })).spoiler, '還沒到的愚人節算未開放', af);
now = Date.parse(afY + '-04-01T00:01:00+08:00'); ok(!((await err(go({ ref: 'special:' + af[0] }))) || {}).spoiler, '4/1 當天開放'); now = keep; _resetStory();
r = await go({ kind: 'talk', char: 'mizuki 繪名' });
ok(r.total > 3 && r.found[0].kind === '區域對話', '區域對話', r.found[0]);
ok((await go({ kind: 'unit', q: 'vbs' })).found[0].ref === 'unit:vbs', '主線可用團名縮寫');
r = await go({ q: '司', kind: 'event' });
ok(r.total && r.found.filter(x => x.chars).every(x => /司/.test(x.chars)), '單字角色名當角色條件，不拿去比文字');
r = await go({ q: 'zzqqxx' });
ok(r.total === 0 && /不要編造/.test(r.note), '找不到會說');
ok(JSON.stringify(await go({ kind: 'talk' })).length < 6000 && JSON.stringify(await go({ kind: 'event' })).length < 6000, '目錄結果長度有限');
ok((await err(go({ char: 'nobody' }))) instanceof Say, '不認得的角色會回錯');

console.log('讀一話');
serve = u => (u === 'https://storage.pjsk.moe/sekai-tw-assets/scenario/unitstory/street-story-chapter/street_01_05.json' ? DEMO : null);
r = await go({ ref: 'unit:vbs:5' });
ok(r.lines.length === 4 && r.lines[1] === '2 彰人：喂，冬彌。走了。別發呆。' && r.lines[0] === '1 【神山高中】' && src().length === 1, '台服來源優先，網址由程式組', r);
ok(/stTab=unit&stEp=street_01_05$/.test(r.url) && /兩句/.test(r.note) && r.speakers.join() === '彰人,冬彌,杏', '附閱讀器連結、說話者與引用提醒', r.url);
await go({ ref: 'unit:vbs:5' }); ok(seen.length === 0, '第二次讀走快取');
r = await go({ ref: 'unit:vbs:5', find: 'akito' });
ok(r.lines.length === 3, 'find 可給角色，附前後一句', r.lines);
ok(/沒有符合/.test((await go({ ref: 'unit:vbs:5', find: '鬆餅' })).note), 'find 沒中會說');
r = await go({ ref: 'event:21' });
ok(r.episodes.length === 8 && r.outline && src().length === 0 && /stEvent=21$/.test(r.url), '沒給第幾話就列話名', r);
ok(/第 99 話/.test((await err(go({ ref: 'event:21:99' }))).message), '沒有的話數會列出可用的');
for (const x of ['event:21:1/../../x', 'https://evil.test/a', '../x', 'event:99999:1', 'unit:__proto__:1']) ok((await err(go({ ref: x }))) instanceof Say && src().length === 0, '擋下 ref：' + x);

console.log('劇透');
serve = () => DEMO;
r = await go({ ref: fut + ':1' });
ok(r.spoiler && !r.lines && !r.outline && !r.episode && src().length === 0, '沒同意就不讀', r);
ok((await go({ ref: fut + ':1', spoiler_ok: true })).lines.length === 4, '同意後才讀');
r = await go({ ref: jpo + ':1', spoiler_ok: true });
ok(src().every(u => u.includes('/sekai-jp-assets/')), '日服先行只找日服來源', src());

console.log('來源與長度');
_resetStory();
const long = make(Array.from({ length: 300 }, (_, i) => [i % 2 ? '彰人' : '冬彌', `第${i}句` + '字'.repeat(30)]));
serve = () => long;
r = await go({ ref: 'event:21:1' });
ok(r.lines.join('').length <= 2600 && r.next_from === r.lines.length + 1 && JSON.stringify(r).length < 4500, '一次最多 2600 字，附 next_from', [r.lines.length, r.next_from]);
const r2 = await go({ ref: 'event:21:1', from: r.next_from });
ok(r2.lines[0].startsWith(r.next_from + ' '), '接著讀');
_resetStory();
serve = u => (/storage\.sekai\.best\/sekai-jp-assets/.test(u) ? make([['彰人', 'おい、行くぞ。ぼーっとするな。']]) : null);
r = await go({ ref: 'event:21:2' });
ok(/日文原文/.test(r.note) && src().length === 3 && src()[2].endsWith('.asset'), '台服沒有就退回日服，標明是日文', src());
ok(src().every(u => /^https:\/\/storage\.(pjsk\.moe|sekai\.best)\//.test(u)), '只連兩台素材主機');
_resetStory();
let opt; serve = (u, o) => { opt = o; return new Response(null, { status: 302, headers: { location: 'https://evil.test/' } }); };
ok((await err(go({ ref: 'event:21:3' }))) instanceof Say && opt.redirect === 'manual' && src().every(u => !/evil/.test(u)), '不跟轉址');
serve = () => new Response('{"a":"' + 'x'.repeat(1.6e6) + '"}');
ok((await err(go({ ref: 'event:21:3' }))) instanceof Say, '太大的檔案不收');
serve = () => new Error('net');
ok((await err(go({ ref: 'event:21:3' }))) instanceof Say, '連不上會說讀不到');
serve = () => DEMO;
ok((await go({ ref: 'event:21:3' })).lines.length === 4, '連線問題不會被記成沒有');
serve = () => null; await err(go({ ref: 'event:21:4' })); await err(go({ ref: 'event:21:4' }));
ok(src().length === 0, '確定沒有的十分鐘內不重抓');
serve = () => new Response('null');
ok((await err(go({ ref: 'event:21:5' }))) instanceof Say, '內容不是劇本');

console.log('目錄快取');
serve = () => null;
now += 2 * 3600e3; await go({ q: 'zz' }); ok(seen.length === 6, '一小時後重抓目錄', seen.length);
now += 2 * 3600e3; env.SITE_BASE = 'https://down.test'; r = await go({ kind: 'unit' }); ok(r.total >= 6, '重抓失敗先用舊的');
_resetStory(); const e = await err(go({ kind: 'unit' })); ok(e && !(e instanceof Say), '完全讀不到丟一般錯誤');
env.SITE_BASE = 'https://project-sekai-center.com';
now = NOW + 2 * 864e5; _resetStory();
ok((await go({ q: FUT[1], kind: 'event' })).found[0].outline, '開放時間到了就不再鎖');
ok(STORY_TOOL.input_schema.additionalProperties === false && STORY_TOOL.where === 'worker', '工具定義格式');

if (process.argv.includes('--live')) {
  console.log('真的素材站'); now = NOW; live = true; _resetStory();
  for (const a of [{ ref: 'unit:vbs:1' }, { ref: 'event:21:8' }, { ref: 'card:1:1' }, { ref: 'self:11' }, { ref: 'talk:1000' }, { ref: 'talk:2900', spoiler_ok: true }, { ref: 'special:60' }, { ref: 'special:3' }, { ref: fut + ':1', spoiler_ok: true }, { ref: jpo + ':1', spoiler_ok: true }]) {
    const t = clock(), x = await go(a).catch(z => z); ok(!(x instanceof Error), `${a.ref} ${clock() - t}ms ${src().length} 次`, String(x)); console.log('    ', x.name, x.episode || '', x.status, x.total_lines, JSON.stringify(x).length, (x.lines || []).slice(0, 2).join(' / ') || x.message, x.next_from || '', /日文/.test(x.note || '') ? '日文' : '');
  }
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
