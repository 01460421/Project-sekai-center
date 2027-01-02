// 譜面定數的查詢工具（js/ai.js 的 get_chart_consts）：const_eq 新舊記號都要收、給人看的標籤照難易度表的寫法、出處帶製作者。
// 資料用站上的 data/b30-consts.js（tools/build-b30.py 產生），不連網路。用法：node tests/b30-consts.mjs
import { readFileSync } from 'node:fs';
const root = new URL('../', import.meta.url), src = readFileSync(new URL('data/b30-consts.js', root), 'utf8');
const D = JSON.parse(src.slice(src.indexOf('{')).replace(/;\s*$/, ''));
globalThis.window = globalThis; globalThis.B30_CONSTS = D;
const { aiMembers } = await import('../js/ai.js');
const A = Object.assign({ n: v => String(v), state: {} }, aiMembers());
const run = a => A.aiRun('get_chart_consts', Object.assign({ pool: 'all', limit: 500 }, a));
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 400))); if (!c) fail++; };
const rows = r => r.charts || r.results || r.rows || [], labs = r => rows(r).map(x => x.const_label);
const M = D.marks, one = M[0], two = M[1], PL = [0, 0.05, 0.09999999];
const cnt = f => D.charts.filter(f).length, band = (b, f) => cnt(c => Math.abs(c.c - b) < 1e-6 && (!f || f(c)));

let r = await run({ const_eq: '33.9' });
ok('const_eq "33.9"：整帶（不論記號、不論寫法）', rows(r).length === band(33.9) && rows(r).length > 0, [rows(r).length, band(33.9), r.error]);
ok('回傳帶表名、製作者、連結', /難易度表/.test(r.data_source) && r.data_author === D.author && r.data_url === D.url && r.note.includes(D.author), [r.data_source, r.data_author, r.data_url]);
ok('說明文字用資料的記號，不寫死', r.note.includes(one + '＝+0.05') && !/EMERALD V34|24\.9～38\.0/.test(r.note), r.note.slice(0, 200));
const want2 = band(33.9, c => c.p === 2);
for (const q of ['33.9' + two, '33.9++', '33.9##', '３３．９＋＋', '33.9♯♯']) { r = await run({ const_eq: q }); ok('const_eq ' + JSON.stringify(q) + '：只要兩個記號的（' + want2 + ' 張）', !r.error && rows(r).length === want2 && labs(r).every(l => l === '33.9' + two), [r.error, labs(r)]); }
const want1 = band(37.9, c => c.p === 1);
for (const q of ['37.9' + one, '37.9+', '37.9#', '37.9 ♯', '３７．９＃']) { r = await run({ const_eq: q }); ok('const_eq ' + JSON.stringify(q) + '：只要一個記號的（' + want1 + ' 張）', !r.error && rows(r).length === want1 && want1 > 0 && labs(r).every(l => l === '37.9' + one), [r.error, labs(r)]); }
// 官方 n+ 等級的寫法：羅馬數字 N ＝ .N，只挑那種寫法的列
const rom = D.charts.filter(c => c.l && /^37\+ Ⅱ/.test(c.l));
for (const q of ['37+ Ⅱ', "37+ 'Ⅱ'", '37+II', '37+ ii', '３７＋Ⅱ']) { r = await run({ const_eq: q }); ok('const_eq ' + JSON.stringify(q) + '：表上寫成 37+ Ⅱ 的（' + rom.length + ' 張）', !r.error && rows(r).length === rom.length && rom.length > 0 && labs(r).every(l => /^37\+ Ⅱ/.test(l)) && rows(r).every(x => Math.abs(x.const_value - 37.2) < 0.11), [r.error, labs(r)]); }
r = await run({ const_eq: '37.2' });
ok('const_eq "37.2"：整帶，含寫成 37+ Ⅱ 的與寫成 37.2 的', rows(r).length === band(37.2) && labs(r).some(l => /^37\+ Ⅱ/.test(l)), [labs(r), band(37.2)]);
const x10 = D.charts.filter(c => c.l && /Ⅹ/.test(c.l))[0];
if (x10) { const n = +x10.l.split('+')[0]; r = await run({ const_eq: n + '+ Ⅹ' }); ok('const_eq "' + n + '+ Ⅹ"：數值是下一個整數的 .0', !r.error && rows(r).length > 0 && rows(r).every(x => Math.floor(x.const_value) === n + 1 && /Ⅹ/.test(x.const_label)), [r.error, rows(r).map(x => [x.const_label, x.const_value])]); }
// 整數加新記號（「33♯」）不會跟官方等級「33+」混淆：照 33.0♯ 讀；只有「+」的才擋
const i1 = D.charts.filter(c => c.p === 1 && Math.abs(c.c - Math.round(c.c)) < 1e-6)[0];
if (i1) { const n = Math.round(i1.c), w = band(n, c => c.p === 1); for (const q of [n + one, n + '#', n + ' ♯', n + '.0' + one]) { r = await run({ const_eq: q }); ok('const_eq ' + JSON.stringify(q) + '：' + n + '.0 帶一個記號的（' + w + ' 張）', !r.error && rows(r).length === w && rows(r).every(x => Math.abs(x.const_value - n - 0.05) < 0.006), [r.error, labs(r)]); } } else ok('資料裡有整數帶一個記號的譜面可以測', false);
for (const q of ['32+', '32＋', '32++', '32.5+++', 'abc', '32+ ⅩⅩ', '32+XI']) { r = await run({ const_eq: q }); ok('const_eq ' + JSON.stringify(q) + '：回錯誤，不亂猜', !!r.error, r); }
// 標籤與數值：作者的寫法照放，數值含記號
r = await run({ const_min: 30 });
const by = new Map(D.charts.map(c => [c.id + ':' + c.d, c])), bad = rows(r).filter(x => { const c = by.get(x.song_id + ':' + String(x.difficulty).toLowerCase()); if (!c || x.const_value_source) return false; return x.const_label !== (c.l || c.c.toFixed(1) + (c.p ? M[c.p - 1] : '')) || Math.abs(x.const_value - (c.c + PL[c.p || 0])) > 0.006; });
ok('const_label 是表上的寫法、const_value 是含記號的數值（' + rows(r).length + ' 張）', rows(r).length >= 100 && rows(r).some(x => /\+ [Ⅰ-Ⅹ]/.test(x.const_label)) && !bad.length, bad.slice(0, 3));
ok('排序用含記號的數值（由高到低）', rows(r).every((x, i, l) => !i || l[i - 1].const_value >= x.const_value - 1e-9), rows(r).slice(0, 5).map(x => x.const_value));
console.log(fail ? '\n' + fail + ' 項失敗' : '\n全部通過'); process.exit(fail ? 1 : 0);
