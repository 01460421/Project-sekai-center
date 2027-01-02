// 「/」白話查詢的驗收：613 句題目＋73 句補測題，逐句跑 answer()，用命中的原始資料列判定。用法：node worker/test/hiquery.mjs [-v]
// 題目 worker/test/hiquery.json：[輸入, 想看什麼, 判定條件, 主題]。判定條件：// 任一、&& 同時；chart@名次或段位#期數、z:站上圖表、表!正規（每一列）、表~正規（前 3 列）、表^正規（第 1 列）、表>=N、AI、NEW:x
// 時間固定在 2026-12-28 09:20（台灣）：活動結算後「這期」會變，不固定就會全紅
import { readFileSync } from 'node:fs';
const root = new URL('../../', import.meta.url), src = f => readFileSync(new URL(f, root), 'utf8');
globalThis.fetch = async u => new Response(src(new URL(u.url || u).pathname.slice(1)));
const { answer } = await import('../src/hi-query.js'), { cleanSpec, cmdOk } = await import('../src/hi-chart.js');
export const NOW = Date.UTC(2026, 11, 28, 1, 20);
let fail = 0; const v = process.argv.includes('-v'), ok = (n, c, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x).slice(0, 900))); if (!c) fail++; };
const Q = (q, o) => answer({}, q, Object.assign({ now: NOW }, o));

/* 圖的代號 → 題目用的表名：詳情圖算那張表的一列 */
const TBL = { char: 'cards', nextup: 'tw_pending', song: 'songs', card: 'cards', evinfo: 'events', pool: 'gachas', fix: 'fixtures', story: 'stories', today: 'agenda' };
const NEW = { char: ['char', 'j:profile', 'bday', 'roster', 'pick'], unit: ['unit', 'j:profile'], ms: ['tutorials'], unitstory: ['mainstory'], cardstory: ['cardstory'], area: ['area'], mycards: ['j:mycards'], me: ['j:mine'], cmp: ['cmp'], today: ['today'], eff: ['j:songrank'] };
const line = (t, r) => (t === 'tutorials' ? r.question : t === 'updates' ? r.date + ' ' + r.title : (t === 'events' ? '#' + r.id + ' ' : r.event_id ? '#' + r.event_id + ' ' : '') + (t === 'cards' ? r.char + ' ' + r.rarity + ' ' + r.name + ' ' : t === 'songs' ? r.title + ' ' : t === 'stamp' ? r.name + ' ' : '') + JSON.stringify(r, (k, x) => (k[0] === '_' ? undefined : x)));
const atom = (a, R) => {
  a = a.trim(); let m; const S = R.specs || [], jobs = R.jobs || [], s0 = S[0], t0 = s0 && (TBL[s0._t] || s0._t);
  if (a === 'AI') return !!R.ai; if (a === 'help') return !!R.help; if (a.startsWith('NEW:')) return (NEW[a.slice(4)] || []).some(x => (x.slice(0, 2) === 'j:' ? jobs.some(j => j.chart === x.slice(2)) : S.some(s => s._t === x)));
  if ((m = /^(\w+)>=(\d+)$/.exec(a))) return t0 === m[1] && s0._total >= +m[2];
  if ((m = /^z:(\w+)$/.exec(a))) return jobs.some(j => j.chart === 'zone' && j.zone === m[1]);
  if ((m = /^(\w+?)([!~^])([\s\S]*)$/.exec(a))) { if (t0 !== m[1] || !s0._rows.length) return false; const re = new RegExp(m[3], 'i'), l = s0._rows.map(r => line(t0, r)); return m[2] === '!' ? l.every(x => re.test(x)) : m[2] === '~' ? l.slice(0, 3).some(x => re.test(x)) : re.test(l[0]); }
  if ((m = /^(\w+)(?:@(\w+))?(?:#(\d+))?$/.exec(a))) return (!m[2] && !m[3] && t0 === a) || jobs.some(j => j.chart === m[1] && (!m[2] || [j.who, j.tier, j.unit].map(String).includes(m[2])) && (!m[3] || String(j.event_id) === m[3]));
  throw new Error('看不懂的條件 ' + a);
};
const show = R => (R.ai ? 'ai' : R.help ? 'help' : R.error ? 'error ' + R.error : (R.specs || []).map(s => s._t + '「' + s.title + '」' + s._total).concat((R.jobs || []).map(j => (j.zone ? 'z:' + j.zone : j.chart) + (j.who || j.tier || j.unit || j.arg ? '@' + (j.who || j.tier || j.unit || j.arg) : '') + (j.event_id ? '#' + j.event_id : ''))).join(' + '));
const D = JSON.parse(src('worker/test/hiquery.json')), out = {}, seen = []; let badSpec = [];
for (const [k, l] of Object.entries(D)) {
  const C = { right: 0, wrong: 0, 'ai-miss': 0, 'ai-ok': 0 }, bad = [];
  for (const [q, want, exp, topic] of l) {
    const R = await Q(q), good = exp.split('//').some(x => x.split('&&').every(y => atom(y, R))), empty = !R.ai && (R.specs || []).length && !(R.jobs || []).length && R.specs.every(s => s._t === 'none');
    const z = R.ai || empty ? (exp.split('//').includes('AI') ? 'ai-ok' : 'ai-miss') : good || (/(^|\/\/)AI$/.test(exp) && R.help) ? 'right' : 'wrong'; C[z]++; if (z === 'wrong' || z === 'ai-miss' || (v && z === 'ai-ok')) bad.push(z.padEnd(8) + topic + ' ' + q + ' → ' + show(R) + '  〔' + exp + '〕');
    (R.specs || []).forEach(s => { const c = cleanSpec(s); if (!c || c.blocks.length !== s.blocks.length || (s.next || []).length !== (c.next || []).length) badSpec.push(q + ' ' + s.title); else seen.push([q, c]); }); (R.jobs || []).forEach(j => { if (Object.values(j).some(x => x == null || Number.isNaN(x))) badSpec.push(q); });
  }
  out[k] = C; console.log(k, JSON.stringify(C)); if (v) bad.sort().forEach(x => console.log('  ' + x));
}
export { Q, ok, seen, show };
ok('613 句：不經過 AI 且圖對 ≥ 552', out.main.right >= 552, out.main); ok('613 句：答非所問 ≤ 6', out.main.wrong <= 6, out.main); ok('補測 73 句：對 ≥ 66、答非所問 ≤ 2', out.hold.right >= 66 && out.hold.wrong <= 2, out.hold); ok('每張圖都過得了格式把關，沒有被丟掉的區塊與按鈕', !badSpec.length, badSpec.slice(0, 12));

/* 閉環：每張圖的按鈕、點圖指令、目錄範例丟回去，都要有圖。B 組產生的指令樣式列在 LINKS */
const cmds = c => [...(c.next || []).map(x => x[1]), c.q, ...c.blocks.flatMap(b => b.t === 'table' ? b.rq || [] : b.t === 'cards' || b.t === 'bars' ? b.v.map(x => x.q) : b.t === 'pics' || b.t === 'tiles' ? b.v.map(x => x[3]) : b.t === 'tl' ? b.v.map(x => x[5]) : b.t === 'cal' ? b.v.map(x => x[4]) : b.t === 'wall' ? b.v.flatMap(g => g.p.map(x => x[2])) : [])].filter(Boolean);
const { HI_CHARTS, ZONE_CHARTS, MORE_CHARTS, CATS } = await import('../../js/hicmd.js'), { helpSpec, noteSpec, emptySpec } = await import('../src/hi-chart.js');
const LINKS = ['/玩家 83', '/走勢 83', '/周回 83', '/停車 83', '/時速 83', '/追趕 83', '/每日 83', '/單局 83', '/作息 83', '/最近 83', '/名次 83', '/我的排名', '/我的排名 50', '/玩家 4 第189期', '/走勢 2 第230期 日服', '/對比 10 11', '/e83-90', '/前百', '/前百 2', '/前百 第189期', '/在線', '/時速榜', '/加速', '/階梯', '/分差榜', '/榜線', '/榜線 第189期', '/榜線 第230期 日服', '/榜線走勢', '/榜線走勢 1000', '/榜線走勢 100 第188期', '/榜線走勢 1000 日服', '/榜線時速', '/預測', '/歷屆 100', '/歷屆 1000 日服', '/跨期', '/跨期 日服', '/活動', '/活動 189', '/活動 230 日服', '/獎勵 189', '/獎勵 231 日服', '/活動商店 190', '/活動歌曲 190', '/活動歌曲 231 日服', '/卡 1304', '/歌 610', '/卡池', '/卡池 872', '/機率 872', '/機率', '/角色 宵崎奏', '/角色 宵崎奏 日服', '/檔案 宵崎奏', '/檔案 25時、Nightcord見。', '/檔案 MORE MORE JUMP!', '/生日 宵崎奏', '/角色任務 宵崎奏', '/角色任務', '/區域道具 初音未來', '/區域道具 初音未來 15 20', '/區域道具 25時、Nightcord見。', '/區域道具 帥氣 0 5', '/角色等級', '/角色等級 1 50', '/挑戰獎勵', '/LIVE任務', '/天氣', '/天氣 日服', '/養成', '/養成 ★3', '/養成 生日', '/專精', '/專精 ★3', '/技能升級 ★3', '/卡片等級 ★3', '/劇情素材 生日', '/養成 日服', '/效率曲 MASTER', '/效率曲 APPEND 第2頁', '/吃火 74', '/大門 教室', '/大門 舞台', '/大門 25時 第4頁', '/素材', '/素材 第2頁', '/B30', '/我的檔案', '/我的卡', '/我的卡 缺卡', '/我的卡 缺卡 第2頁', '/定數分布', '/MASTER 32', '/活動排名獎勵', '/近 15 期榜線', '/T100 最高 30 期', '/挑戰 LIVE 最佳隊伍', '/區域道具每級加成', '/豆森素材採集地點', '/每日重置項目', '/通行證比較', '/中獎機率與抽數', '/存石時間表', '/體力倍率表', '/長度最短 30 首', '/活動 P 係數最高 30 首', '/榜線 1000', '/大門 VBS', '/我的收集率', '/我缺的卡', '/區域道具 Leo/need', '/奏的卡 限定', '/奏的卡 4星', '/瑞希的歌 MASTER 30', '/活動', '/卡池', '/行事曆'];
const todo = new Map(); const push = (c, from) => { if (!todo.has(c)) todo.set(c, from); };
seen.forEach(([q, c]) => (c.kind === 'note' && !c.q ? (c.next || []).map(x => x[1]) : cmds(c)).forEach(x => push(x, q))); LINKS.forEach(x => push(x, 'B')); [undefined, ...CATS.map(c => c[0])].forEach(c => cmds(helpSpec(c)).forEach(x => push(x, '目錄 ' + c))); MORE_CHARTS.forEach(m => push(m[8], '範例'));
const broken = []; let deep = 0; const run = async (list, last) => { for (const [c, from] of list) { const R = await Q(c); if (R.ai || R.error || (!R.help && !(R.jobs || []).length && !(R.specs || []).length) || (R.specs || []).some(s => s._t === 'none')) broken.push(c + ' ← ' + from + '：' + show(R)); if (!last) (R.specs || []).forEach(s => { const x = cleanSpec(s); if (!x) broken.push('格式 ' + c); else cmds(x).forEach(y => { if (!todo.has(y)) { todo.set(y, c); more.push([y, c]); } }); }); deep++; } };
const more = []; await run([...todo], false); const sample = more.filter((_, i) => i % Math.max(1, Math.floor(more.length / 1500)) === 0); await run(sample, true);
ok('閉環：' + deep + ' 個按鈕與點圖指令都有圖', !broken.length, broken.slice(0, 40)); if (v) broken.slice(0, 200).forEach(x => console.log('    ' + x));

/* 已查證過的數值（資料稽核與主題盤點的驗算值） */
const one = async (q, i = 0) => { const R = await Q(q); return (R.specs || [])[i] || {}; }, js = x => JSON.stringify(x), blk = (s, t) => (s.blocks || []).find(b => b.t === t) || {};
{
  let s = await one('/歌 6'); ok('歌 6：六個難度、音符、定數、BPM、長度、倍率', js(blk(s, 'table').rows.map(r => [r[1], r[2].split('（')[0], r[3]])) === js([['9', '198', '—'], ['14', '394', '—'], ['19', '568', '—'], ['28', '808', '28.0'], ['32', '1,060', '33.8'], ['34', '1,351', '33+ Ⅴ']]) && /"200"/.test(js(blk(s, 'hero').v)) && /1:35/.test(js(blk(s, 'hero').v)) && /105%/.test(js(blk(s, 'hero').v)), s.blocks);
  s = await one('/卡 1057'); ok('卡 1057：綜合力 31,742、快樂、活動 153、卡池 643、兩個技能', /31,742/.test(js(s.blocks)) && /快樂/.test(js(s.blocks)) && /活動 153/.test(js(s.blocks)) && /卡池 643/.test(js(s.blocks)) && blk(s, 'steps').v.length === 3 && js(blk(s, 'bars').v.map(x => x.v)) === '[10590,10590,10562]', s.blocks);
  s = await one('/活動 190'); ok('190 期：時間、帥氣、主角桐谷遙、五張卡分抽卡與商店、結算前不放 T 線', /12\/21 15:00～12\/29 20:59/.test(js(s.blocks)) && /帥氣/.test(js(s.blocks)) && /桐谷遙/.test(js(blk(s, 'hero').v)) && blk(s, 'cards').v.map(x => x.q).join() === '/卡 1300,/卡 1301,/卡 1302,/卡 1303,/卡 1304' && blk(s, 'cards').v.filter(x => /活動商店/.test(x.b)).length === 2 && !s.blocks.some(b => /結算/.test(b.h)), s.blocks);
  s = await one('/活動 189'); ok('189 期主角是朝比奈真冬（五個字的名字也對得到）、T100 1,152 萬', /朝比奈真冬/.test(js(blk(s, 'hero').v)) && /1152萬/.test(js(s.blocks)), s.blocks);
  ok('奏的 ★4 共 25 張；主角 8 次；下次加成 192 期', (await one('/奏的四星卡'))._total === 25 && /8 次/.test(js((await one('/角色 奏')).blocks)) && /第 192 期/.test(js((await one('/角色 奏')).blocks)));
  s = await one('/藍色 4星 VBS 卡'); ok('團體含原團成員：藍 ★4 VBS 23 張（團員 20＋虛擬歌手 3）', s._total === 23 && /團員 20/.test(s.sub) && /虛擬歌手 3/.test(s.sub), s.sub);
  s = await one('/MASTER 32'); ok('MASTER 32：依定數分組，每首等級都是 32', s._total === 31 && s._rows.every(r => r.lv_master === 32) && blk(s, 'wall').v[0].h === '33.9𝄪' && ['33.8', '32+ Ⅹ♯', '32.9', '32+ Ⅶ'].every((h, i, l) => blk(s, 'wall').v.findIndex(g => g.h === h) > (i ? blk(s, 'wall').v.findIndex(g => g.h === l[i - 1]) : 0)) && /腐食氏「EMERALD/.test(s.foot), blk(s, 'wall').v.map(g => g.h));
  s = await one('/MASTER 37'); ok('等級牆的標題是難易度表的寫法（37.9♯、37+ Ⅱ），不是換算後的 37.2', js(blk(s, 'wall').v.map(g => g.h)) === js(['37.9♯', '37+ Ⅱ', '37+ Ⅰ']), blk(s, 'wall').v.map(g => g.h));
  s = await one('/比較 ヤミナベ!!!! 人生'); ok('比較兩首歌：定數用表上的寫法、大小照數值比', js(blk(s, 'vs').v.find(r => r[0] === 'MASTER 定數')) === js(['MASTER 定數', '37+ Ⅱ', '37+ Ⅰ', -1]) && js(blk(s, 'vs').v.find(r => r[0] === 'APPEND 定數')) === js(['APPEND 定數', '—', '—', 0]), blk(s, 'vs').v);
  s = await one('/定數分布'); ok('定數分布：最高的幾張帶細分記號', blk(s, 'cards').v.some(x => js(x.c).includes('37.9♯')) && !blk(s, 'cards').v.some(x => /"37\.[1-9]"/.test(js(x.c)) && /37\+/.test(js(x.c))), blk(s, 'cards').v.map(x => x.c));
  s = await one('/本週行程'); ok('本週行程含進行中的 190 期與生日派對', s._rows.some(r => r._id === 190) && s._rows.some(r => r.kind === '豆森生日派對'), s.sub);
  s = await one('/12月31日有什麼活動'); ok('單日用重疊判斷，常駐不列', s._rows.every(r => r.start.slice(0, 10) <= '2026-12-31' && r.end.slice(0, 10) >= '2026-12-31' && r.end !== '常駐') && s._rows.length > 12, s._total);
  s = await one('/12月的活動'); ok('11/30 開始、12/8 結束的 188 期算在 12 月', s._rows.some(r => r._id === 188));
  s = await one('/卡池'); ok('/卡池：只給現在開放的，沒有 2028 年的預測', s._rows.every(r => /進行中/.test(r.status)) && s._total > 5, s.sub);
  s = await one('/最新服裝'); ok('最新只含已上線：服裝、劇情、活動', s._rows[0].date <= '2026-12-28 09:20' && (await one('/最新劇情'))._rows[0].event_id === 190 && (await one('/最近的活動'))._rows[0].id === 190);
  s = await one('/未實裝歌曲'); ok('推估日已過的寫「未定」而且排最後', s._rows.slice(-1)[0].tw_date === '' && s._rows[0].tw_date && /遊戲資料已有/.test(js(s.blocks)) && /以官方公告為準/.test(s.foot), s._rows.slice(-1));
  s = await one('/行事曆'); ok('跨年的日期寫年', /2027\//.test(js(s.blocks)), s.sub);
  s = await one('/比較 奏 真冬'); ok('兩者比較：數量較多的那邊有旗標，不下結論', js(blk(s, 'vs').v.find(x => x[0] === '演唱歌曲')) === js(['演唱歌曲', '65', '57', -1]) && !/強|較好|推薦/.test(js(s.blocks)), blk(s, 'vs').v);
  s = await one('/生日 鈴'); ok('鈴、連同一天，叫紀念日', /紀念日/.test(s.title) && /鏡音連/.test(s.sub));
  s = await one('/195期劇情'); ok('還沒開放的劇情不放大綱與各話', !/大綱/.test(js(s.blocks.map(b => b.h))) && !blk(s, 'table').rows, s.blocks);
  s = await one('/日服 MASTER 37'); ok('日服沿用同一句，接續指令都帶「日服」', s.next.every(n => /日服/.test(n[1])) && /日服/.test(s.q), s.next);
  s = await one('/奏的卡 第2頁'); ok('分頁：第 2 頁、上下頁、指令正確', /第 2／4 頁/.test(s.sub) && s.next[0][1] === '/奏的卡 第3頁' && s.next[1][1] === '/奏的卡', [s.sub, s.next]);
}
/* 「未來」是時間還是初音；日服的主角、卡池、等級、歌；單日卡池 */
{
  const bad = []; for (const q of ['/未來的限定四星卡都給我看', '/未來的限定卡', '/未來會有哪些限定四星', '/以後的限定卡', '/未來限定']) { const s = await one(q); if (s._total !== 18 || !s._rows.every(r => r.status === '未上線' && /限定/.test(r.supply))) bad.push(q + ' ' + s._total); }
  for (const q of ['/未來有哪些新卡', '/未來的四星', '/未來會出的卡', '/即將推出的四星卡']) { const s = await one(q); if (!s._total || !s._rows.every(r => r.status === '未上線')) bad.push(q); } for (const q of ['/未來會出的歌', '/未來的新歌', '/未來新歌', '/即將上線的歌', '/明年新歌']) if ((await one(q))._t !== 'tw_pending') bad.push(q); ok('「未來」後面接會、有、新、限定、幾星：找還沒上線的，不是初音', !bad.length, bad);
  ok('「未來」「未來的歌」「未來的卡」兩種意思都給', (await one('/未來'))._t === 'pick' && (await one('/未來的歌'))._t === 'pick' && (await one('/未來的卡'))._t === 'pick'); ok('寫全名就是初音', (await one('/初音未來的限定四星'))._rows.every(r => r.char === '初音未來' && r.status === '已上線'));
  /* 遊戲主資料的主角次數（不含 World Link），2026-12-28 核對過 */
  const E = (await (await import('../src/hi-data.js')).select({}, 'events', { server: 'jp', now: NOW })).rows, C = (await (await import('../src/hi-data.js')).base({}, true)).ch, n = Array.from({ length: 26 }, (_, i) => E.filter(e => e.lead === C[i + 1] && e.type !== 'World Link').length); ok('日服 26 位主角次數', js(n) === js([11, 10, 10, 9, 12, 10, 10, 10, 11, 10, 10, 10, 12, 10, 10, 10, 11, 9, 10, 10, 4, 0, 0, 1, 0, 0]), n);
  let R = await Q('/日服 接下來的活動'); ok('日服的「接下來」不畫台服資料', !R.jobs && (/日服還沒公布/.test(js(R.specs[0].blocks)) ? R.specs[0].next.some(x => x[1] === '/接下來的活動') : /^日服/.test(R.specs[0].sub)) && !(await Q('/日服下一期活動')).jobs && !(await Q('/日服 接下來的卡池')).jobs && !(await Q('/日服 存石')).jobs, R);
  ok('日服卡池用精確時刻：剩 1 小時 39 分，12:00 就是已結束', /剩 1 小時 39 分/.test(js((await one('/日服 卡池 4080')).blocks)) && /已結束/.test(js(((await Q('/日服 卡池 4080', { now: Date.UTC(2026, 11, 28, 4, 0) })).specs[0]).blocks)));
  ok('只知道日期的卡池不寫剩幾小時', /1\/1 截止（時間未提供）/.test(js((await one('/卡池 877')).blocks)));
  let s = await one('/1月1日的卡池'); ok('單日卡池：那天開著的都列，標題筆數就是列出的', s._t === 'gachas' && s._total >= 10 && [/絢爛慶典/, /福袋/, /新年免費/].every(x => s._rows.some(r => x.test(r.name))) && (await one('/跨年池'))._total === s._total, s._rows.map(r => r.name));
  ok('日服等級用日服的：MASTER 36 五首、EXPERT 32 五首、歌 6 是 33', (await one('/日服 MASTER 36'))._total === 5 && (await one('/日服 EXPERT 32'))._total === 5 && blk(await one('/日服 歌 6'), 'table').rows[4][1] === '33');
  s = await one('/日服新歌'); ok('日服歌曲：752 首、第一首已上線、不含台服獨有的', s._total === 752 && s._rows[0].published <= '2026-12-28 09:20' && /日服沒有/.test(js((await one('/日服 Remnath')).blocks)) && (await one('/日服 2024年的新歌'))._total > 90, [s._total, s._rows[0].title]);
  ok('日服認不得的字不會掉進兌換所；空圖的按鈕不會回到同一張', (await Q('/日服 推薦一張卡')).ai && (await Q('/日服卡池 妃英里')).ai && (await one('/日服 兌換所')).next[0][1] === '/兌換所');
  ok('日服時間：有時分的寫台灣時間，只寫日期的用日本日期', /12\/26 14:00～12\/30 19:59\\n（台灣時間）/.test(js((await one('/日服 活動 231')).blocks)) && /2024\/1\/8/.test(js((await one('/日服 生日 志步')).blocks)));
  s = await one('/歌 856'); ok('兩服都還沒上線的歌：寫日服上線日與台服未上線', /日服上線/.test(js(s.blocks)) && /台服未上線/.test(s.sub)); ok('午夜的場次寫 00:00', /2027\/1\/8 00:00/.test(js((await one('/生日live')).blocks)));
  const L = [['/瑞希的卡面全部排出來', 'cards'], ['/跨年live幾點', 'lives'], ['/12月生日的角色', 'bday'], ['/鈴連生日卡', 'cards'], ['/司跟類合唱的歌', 'songs'], ['/こはねの誕生日', 'bday'], ['/新年池PU是誰', 'gachas'], ['/現在幾期', 'j:event'], ['/活動幾天', 'j:event'], ['/MASTER 最高物量', 'z:masnote'], ['/難度最高的歌', 'z:mashard'], ['/水晶300抽要多少', 'z:pulls']], miss = [];
  for (const [q, w] of L) { const r = await Q(q), j = (r.jobs || [])[0] || {}; if (w[1] === ':' ? (w[0] === 'j' ? j.chart : j.zone) !== w.slice(2) : ((r.specs || [])[0] || {})._t !== w) miss.push(q + ' → ' + show(r)); } ok('審查點名的常見問法直接出圖', !miss.length, miss);
}
/* 站外調查整理的 26 題：除了最後一題都不進 AI */
{
  const L = ['/mnr', '/knd 限定', '/一歌的卡', '/MA 30-31', '/ex28以上', '/bpm>200', '/物量1000', '/3d mv', '/T1000', '/1w', '/第189期', '/上期', '/下期', '/ロキ', '/洛奇', '/瑞西', '/奏 vs 真冬', '/走势 83', '/预测', '/四星 判', '/奶卡', '/今天', '/卡 1000', '/歌 74', '/83'], bad = []; for (const q of L) if ((await Q(q)).ai) bad.push(q); ok('25 題常見寫法都直接出圖', !bad.length, bad);
  ok('不確定的說法只給候選，不直接當答案', (await one('/amia'))._t === 'pick' && (await one('/洛奇'))._t === 'pick'); ok('要判斷的交給 AI，並附上已認出的編號', (await Q('/哪張卡最適合衝榜')).ai && /角色 17 宵崎奏/.test((await Q('/奏跟彰人怎麼搭配比較好')).hint || ''), await Q('/奏跟彰人怎麼搭配比較好'));
  const wrong = []; for (const q of ['/你好', '/哈哈', '/asdfgh', '/笑死', '/唱首歌', '/推薦一首歌', '/我的水族館', '/股票', '/台灣天氣', '/現在幾點', '/抽卡模擬', '/幫我寫作文', '/台服日服差多少', '/國際服榜線', '/第一次約會去哪', '/銀杏', '/演奏會', '/公司', '/種類']) if (!(await Q(q)).ai) wrong.push(q + ' → ' + show(await Q(q))); ok('跟遊戲資料無關或要比較的句子不硬湊', !wrong.length, wrong);
}
/* 任何輸入都不丟例外；單一檔案讀不到就少一塊 */
{
  const junk = ['/', '/ ', '///', '/\u0000', '/\n', '/' + 'あ'.repeat(300), '/(((', '/[*+?', '/\\', '/$^', '/😀😀', '/%00', '/<img src=x onerror=alert(1)>', '/{{}}', "/' OR 1=1 --", '/第期', '/第0期', '/第999999期', '/T', '/T0', '/99999999999999999999', '/-1', '/1e9', '/０', '/2月30日', '/13月', '/2027/99/99', '/bpm>', '/>>>', '/級級級', '/奏奏奏奏奏奏', '/的的的', '/vs', '/比較', '/比較 奏', '/歌', '/卡 99999999', '/歌 0', '/活動 0', '/第99頁', '/奏的卡 第99頁', '/__proto__', '/constructor', null, undefined, 5, {}];
  const bad = []; for (const q of junk) { try { const R = await Q(q); if (!R || !(R.ai || R.help || R.error || R.jobs || R.specs)) bad.push([q, R]); (R.specs || []).forEach(s => { if (!cleanSpec(s)) bad.push([q, s.title]); }); } catch (e) { bad.push([q, e.message]); } } ok('怪輸入都有結果、不丟例外', !bad.length, bad);
  const { _resetData } = await import('../src/hi-data.js'), keep = globalThis.fetch, miss = async (re, q) => { _resetData(); globalThis.fetch = async u => (re.test(u.url || u) ? new Response('x', { status: 500 }) : keep(u)); const e = console.error; console.error = () => {}; const R = await Q(q); console.error = e; globalThis.fetch = keep; return R; };
  ok('少一個檔案只少一塊：定數、對話、音符種類', !(await miss(/b30-consts|note-types|ep-songs/, '/歌 6')).ai && !(await miss(/mysekai-talks/, '/家具 天文望遠鏡')).ai && !(await miss(/t2s-chars/, '/奏的四星卡')).ai && !(await miss(/borders-db/, '/活動 189')).ai);
  /* 讀不到不是看不懂：說明原因並給重試，不交給 AI 扣額度 */
  const down = R => !R.ai && R.specs[0]._t === 'down' && R.specs[0].next[0][1]; ok('站上資料讀不到：給說明圖與重試，不交給 AI', down(await miss(/data\//, '/奏的四星卡')) === '/奏的四星卡' && down(await miss(/songs-index/, '/歌 74')) === '/歌 74');
  ok('預測、別名、PU 檔讀不到：其他照常，圖下註明不完整', /可能不完整/.test((await miss(/schedule-forecast/, '/活動 189')).specs[0].foot) && !(await miss(/song-alias|song-meta|song-attr/, '/歌 74')).ai && (await miss(/gacha-pickups/, '/奏的四星卡')).specs[0]._total === 25);
  { _resetData(); globalThis.fetch = (u, i) => new Promise((_, no) => { i.signal.addEventListener('abort', () => no(new Error('timeout'))); }); const t = Date.now(), e = console.error; console.error = () => {}; const R = await Q('/今天', { limit: 400 }), a = Date.now() - t, t2 = Date.now(), R2 = await Q('/今天', { limit: 400 }); console.error = e; globalThis.fetch = keep; ok('檔案一直沒回應：到時間就給說明圖；卡住的檔下一句直接當失敗', down(R) === '/今天' && a < 1500 && down(R2) === '/今天', [a, Date.now() - t2]); }
  _resetData(); ok('恢復後照常', !(await Q('/奏的四星卡')).ai);
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
