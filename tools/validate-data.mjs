// 資料檔的結構驗證：每日排程產出的檔案在提交前、以及每個 PR 都跑一次。
// 為什麼：榜線模型曾因 WL 終章的 character: null 靜靜壞掉五週，卡面指紋停在 #1271 幾個月——
// 建置腳本「跑完」不代表「產出對」。這裡只檢查形狀與基本數量（不是內容對不對），壞了就非零結束。
// 用法：node tools/validate-data.mjs            全部檢查
//       node tools/validate-data.mjs history   只檢查某一組（stamps／songs／cards／events／borders／model／accuracy／history／syslog／changelog／i18n／jp／consts）
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const only = process.argv[2] || '';
let fail = 0, n = 0;
const ok = (cond, name, extra) => { n++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + String(extra == null ? '' : extra).slice(0, 200))); if (!cond) fail++; };
const want = g => !only || only === g;
const mod = async rel => import(pathToFileURL(path.join(ROOT, rel)).href);
const globalJs = (rel, name) => { const s = readFileSync(path.join(ROOT, rel), 'utf8'); const i = s.indexOf('{'); return JSON.parse(s.slice(i).replace(/;\s*$/, '')); };   // window.X = {...}; 形式
const json = rel => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8'));

if (want('stamps')) {
  const s = readFileSync(path.join(ROOT, 'data/stamps.js'), 'utf8');
  const V = JSON.parse(/self\.SC_DATA_V=(\{.*?\});/.exec(s)[1]), AT = JSON.parse((/self\.SC_DATA_AT=(\{.*?\});/.exec(s) || [, '{}'])[1]);
  const files = readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.js') && f !== 'stamps.js');
  const missing = files.filter(f => !V[f]);
  ok(!missing.length, 'stamps：每個 data/*.js 都有戳記', missing);
  ok(Object.values(V).every(v => /^[0-9a-f]{10}$/.test(v)), 'stamps：戳記是 10 碼十六進位');
  ok(files.every(f => /^\d{4}-\d\d-\d\d$/.test(AT[f] || '')), 'stamps：每個檔都有最近變動日（SC_DATA_AT）', files.filter(f => !AT[f]));
}
if (want('consts')) {
  // 定數表（tools/build-b30.py）：試算表改版、欄位搬家時解析會靜靜讀成空的或讀錯欄（v36 的定數欄搬到 G、變成陣列公式就發生過）。
  // 這裡擋「張數掉太多、定數不像定數、作者的寫法跟數值對不上、沒有出處」；內容對不對不在這裡看
  const B = globalJs('data/b30-consts.js', 'B30_CONSTS'), C = B.charts || [], tbl = C.filter(c => (c.d === 'master' || c.d === 'append') && !c.e);
  const nM = tbl.filter(c => c.d === 'master').length, nA = tbl.length - nM, nE = C.filter(c => c.e).length;
  ok(C.length >= 850 && nM >= 650 && nA >= 120, 'b30-consts：至少 850 張譜；難易度表收錄的 MASTER 至少 650 張、APPEND 至少 120 張（分開算：APPEND 分頁讀不到時 MASTER 再多也不能過）', C.length + ' / ' + nM + ' / ' + nA);
  ok(nE <= 60, 'b30-consts：表上沒有、以等級 .0 推估的譜面不超過 60 張（暴增＝某個分頁或某種寫法整批沒讀到）', nE);
  ok(!/V\d+\+\s/.test(B.source || '') && /EMERALD\S*\s*[vV]\d+|PENTATONIC/.test(B.source || ''), 'b30-consts：表名帶版號，而且不是「V33+」這種讀不到標題時的退回寫法', B.source);
  ok(typeof B.source === 'string' && /難易度表/.test(B.source) && /^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/$/.test(B.url || '') && typeof B.author === 'string' && B.author, 'b30-consts：有表名、連結、製作者（作者要求參照時標示）', [B.source, B.url, B.author]);
  ok(Array.isArray(B.marks) && B.marks.length === 2 && B.marks.every(x => typeof x === 'string' && x), 'b30-consts：marks 是兩個細分記號', JSON.stringify(B.marks));
  const badC = C.filter(c => !(typeof c.c === 'number' && c.c >= 15 && c.c <= 45 && Math.abs(c.c * 10 - Math.round(c.c * 10)) < 1e-6 && [undefined, 1, 2].includes(c.p) && Number.isInteger(c.lv) && ['master', 'append', 'expert'].includes(c.d)));
  ok(!badC.length, 'b30-consts：定數是 15～45 的一位小數、p 是 1 或 2、lv 是整數', badC.slice(0, 3).map(c => JSON.stringify(c)));
  const seen = new Set(), dup = C.filter(c => seen.has(c.id + c.d) || !seen.add(c.id + c.d));
  ok(!dup.length, 'b30-consts：同一張譜只有一列', dup.slice(0, 3).map(c => c.id + c.d));
  // l＝作者的寫法（官方 n+ 等級的「32+ Ⅶ♯」）：羅馬數字 N ＝ .N、Ⅹ ＝ 下一個整數的 .0；♯ 一個、𝄪 兩個。數值要跟 c／p 對得上
  const RM = 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ', badL = C.filter(c => c.l != null).filter(c => { const m = /^(\d{1,2})\+ ([Ⅰ-Ⅹ])(♯|𝄪)?$/u.exec(c.l); return !m || Math.abs(+m[1] + (RM.indexOf(m[2]) + 1) / 10 - c.c) > 1e-6 || (m[3] === '♯' ? 1 : m[3] ? 2 : 0) !== (c.p || 0); });
  ok(!badL.length, 'b30-consts：l（作者的寫法）是「32+ Ⅶ♯」這種形式，而且換算後等於 c、p', badL.slice(0, 3).map(c => c.l + ' ≠ ' + c.c + '/' + (c.p || 0)));
  if (existsSync(path.join(ROOT, 'data/ap-notes.js'))) {
    const N = (await mod('data/ap-notes.js')).AP_NOTES || {}, ks = Object.keys(N.n || {}), has = new Set(C.map(c => c.id + ':' + c.d));
    ok(ks.length >= 700, 'ap-notes：至少 700 張譜', ks.length);
    ok(N.source === B.source && N.url === B.url && N.author === B.author, 'ap-notes：出處跟 b30-consts 同一張表', [N.source, N.url, N.author]);
    ok(['master', 'append'].every(d => Array.isArray((N.P || {})[d]) && N.P[d].length === 6 && N.P[d].every(p => typeof p[0] === 'string' && p[0].length === 1 && p[1] > 0)), 'ap-notes：MASTER／APPEND 各六項參數（名稱＋滿分）', JSON.stringify(N.P));
    const badN = ks.filter(k => { const o = N.n[k]; return !has.has(k) || !Array.isArray(o.r) || o.r.length !== 6 || o.r.some(v => !(typeof v === 'number' || /^\d+/.test(v))) || (o.m != null && ![1, -1, 2, -2].includes(o.m)) || (o.k != null && typeof o.k !== 'string'); });
    ok(!badN.length, 'ap-notes：每列對得到 b30-consts 的譜面、六個參數開頭是數字、升降註記是 ±1／±2', badN.slice(0, 3).map(k => k + ' ' + JSON.stringify(N.n[k]).slice(0, 80)));
    ok(ks.filter(k => N.n[k].k).length >= ks.length * 0.9, 'ap-notes：九成以上有短評', ks.filter(k => N.n[k].k).length);
  }
}
if (want('sekaipedia') && existsSync(path.join(ROOT, 'data/sp-index.js'))) {
  // 練歌房的 Sekaipedia 歌詞（tools/build-sekaipedia.py）：索引的每一首都要有檔、雜湊對得上、格式對、有出處
  const m = await mod('data/sp-index.js');
  const ids = Object.keys(m.SP || {});
  ok(ids.length >= 300, 'sp-index：至少 300 首', ids.length);
  ok(m.SP_SRC && /CC BY-SA/.test(m.SP_SRC.license || '') && /^\d{4}-\d\d-\d\d$/.test(m.SP_SRC.date || ''), 'sp-index：有授權與資料日期', JSON.stringify(m.SP_SRC));
  const { createHash } = await import('node:crypto');
  const bad = [];
  for (const id of ids) {
    const f = path.join(ROOT, 'data/sp-lyrics', id + '.json');
    if (!existsSync(f)) { bad.push(id + ' 沒檔'); continue; }
    const raw = readFileSync(f), h = createHash('sha256').update(raw).digest('hex').slice(0, 8);
    if (h !== m.SP[id]) { bad.push(id + ' 雜湊'); continue; }
    let d; try { d = JSON.parse(raw); } catch (e) { bad.push(id + ' JSON'); continue; }
    if (!/Sekaipedia/.test(d.src || '') || !d.t || !Array.isArray(d.b) || !d.b.length || !d.b.every(b => Array.isArray(b.l) && b.l.length && b.l.every(l => typeof l[0] === 'string' && (l[3] == null || (Array.isArray(l[3]) && l[3].every(x => x >= 1 && x <= 26)))))) bad.push(id + ' 格式');
  }
  ok(!bad.length, 'sp-lyrics：每首都有檔、雜湊與索引一致、格式正確', bad.slice(0, 8).join('、'));
}
if (want('songs')) {
  const m = await mod('data/songs-index.js');
  const S = m.SONGS || [];
  ok(S.length >= 300, 'songs-index：至少 300 首', S.length);
  ok(S.every(x => x.id > 0 && x.title), 'songs-index：每首有 id 與曲名');
  ok(new Set(S.map(x => x.id)).size === S.length, 'songs-index：id 不重複');
  ok(S.every(x => x.lv && typeof x.lv === 'object'), 'songs-index：每首有難度表');
  const A = (await mod('data/song-alias.js')).SONG_ALIAS || {}, kanaOk = v => /^[^|㐀-鿿]*(\||$)/.test(v);   // 讀音是假名（偶爾夾ヴ、！），不該有漢字
  ok(Object.keys(A).length >= 600, 'song-alias：至少 600 首', Object.keys(A).length);
  ok(Object.entries(A).every(([k, v]) => /^\d+$/.test(k) && typeof v === 'string' && kanaOk(v)), 'song-alias：id 是數字、第一欄是假名讀音', Object.entries(A).find(([k, v]) => !(typeof v === 'string' && kanaOk(v))));
  // 日服官方等級新制（data/official-levels-jp.js，手整理）：每首都在曲庫、難度存在、值是「數字」或「數字+」，「+」只在 MASTER／APPEND，PREV 跟新等級數字不同
  const O = await mod('data/official-levels-jp.js'), OL = O.OFFICIAL_LV || {}, ids = new Set(S.map(x => x.id)), badO = [];
  for (const [id, o] of Object.entries(OL)) for (const [d, v] of Object.entries(o)) {
    if (!ids.has(+id) || !/^(expert|master|append)$/.test(d) || !/^\d{1,2}\+?$/.test(v) || (d === 'expert' && /\+/.test(v))) badO.push(id + ':' + d + '=' + v);
  }
  for (const [id, o] of Object.entries(O.PREV || {})) for (const [d, v] of Object.entries(o)) if (!OL[id] || OL[id][d] == null || parseInt(OL[id][d], 10) === v) badO.push('PREV ' + id + ':' + d);
  ok(Object.keys(OL).length >= 250 && !badO.length, 'official-levels-jp：曲目在曲庫、難度與格式正確', badO.slice(0, 8).join('、') || Object.keys(OL).length);
  ok(O.META && /^https:\/\/pjsekai\.sega\.jp\//.test(O.META.src || '') && /^\d{4}-\d\d-\d\dT/.test(O.META.announced || ''), 'official-levels-jp：有官方來源與公告時間');
}
if (want('cards')) {
  for (const f of ['data/cards-index.js', 'data/cards-index-jp.js']) {
    const m = await mod(f);
    const C = m.CARDS || m.default || [];
    ok(Array.isArray(C) && C.length >= 1000, f + '：至少 1000 張', C.length);
    ok(Array.isArray(m.UNITS) && m.UNITS.length === 6 && Array.isArray(m.ATTRS) && m.ATTRS.length === 5, f + '：UNITS 6 個、ATTRS 5 個');
  }
}
if (want('events')) {
  const m = await mod('data/event-info.js');
  const rows = (m.EVENT_INFO || {}).ev || [];
  ok(rows.length >= 150, 'event-info：至少 150 期', rows.length);
  ok(rows.every(r => Number.isInteger(r[0]) && r[0] > 0 && typeof r[1] === 'string'), 'event-info：每期有 id 與名稱');
  ok(rows.every(r => r[5] > 1.5e12 && r[6] > r[5]), 'event-info：開始與結算時間是毫秒且結算在開始之後', rows.filter(r => !(r[5] > 1.5e12 && r[6] > r[5])).map(r => r[0]).slice(0, 5));
  ok(new Set(rows.map(r => r[0])).size === rows.length, 'event-info：期數不重複');
}
if (want('borders')) {
  for (const f of ['data/borders-db.js', 'data/borders-db-jp.js']) {
    const D = globalJs(f);
    ok(Array.isArray(D.events) && D.events.length >= 150, f + '：events 至少 150 期', (D.events || []).length);
    ok(Array.isArray(D.tiers) && D.tiers.length >= 20 && D.tiers.includes(100) && D.tiers.includes(1000), f + '：tiers 含 T100、T1000');
    const bad = (D.borders || []).filter(b => !Array.isArray(b.t) || b.t.length !== D.tiers.length);
    ok(!bad.length, f + '：每期終線欄數＝tiers 數', bad.map(b => b.id).slice(0, 5));
    ok((D.borders || []).length >= 100, f + '：borders 至少 100 期', (D.borders || []).length);
  }
}
if (want('model')) {
  const M = json('data/border-model.json');
  ok(M.version && M.families && M.families.tier && M.families.tier.profile && M.families.tier.stack, 'border-model：有 version、families.tier 的 profile 與 stack');
  ok(((M.builtFrom || {}).events || []).length >= 5, 'border-model：訓練期至少 5 期', (M.builtFrom || {}).events);
  const q = (M.families.tier.stack || {}).q || {};
  ok(Object.keys(q).length >= 5, 'border-model：stack 的分位表有東西', Object.keys(q).length);
}
if (want('accuracy') && existsSync(path.join(ROOT, 'data/border-accuracy.json'))) {
  const A = json('data/border-accuracy.json');
  ok(Array.isArray(A.events) && A.events.length >= 3, 'border-accuracy：至少 3 期', (A.events || []).length);
  const all = (((A.summary || {}).tier || {})['0.5'] || {}).all || {};
  ok(all.n > 20 && all.medAPE > 0 && all.medAPE < 0.3, 'border-accuracy：50% 進度主榜中位誤差在 0～30% 之間（模型沒壞）', all);
  ok(A.events.every(e => Array.isArray(e.tiers) && e.tiers.every(t => t.final > 0 && t.at && Object.keys(t.at).length)), 'border-accuracy：每期每段位有終線與預測');
}
if (want('history')) {
  const dir = path.join(ROOT, 'data/history');
  const idx = json('data/history/index.json');
  const files = readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).map(f => +f.replace('.json', '')).sort((a, b) => a - b);
  ok(JSON.stringify(idx.slice().sort((a, b) => a - b)) === JSON.stringify(files), 'history：index.json 與檔案一致', { idx, files });
  for (const id of files) {
    const h = json('data/history/' + id + '.json');
    const probs = [];
    if (+h.eventId !== id) probs.push('eventId 不是 ' + id);
    if (!(Date.parse(h.startAt) > 0 && Date.parse(h.aggregateAt) > Date.parse(h.startAt))) probs.push('startAt／aggregateAt 不對');
    if (!Array.isArray(h.tiers) || !h.tiers.includes(100)) probs.push('tiers 沒有 T100');
    if (!Array.isArray(h.samples) || h.samples.length < 2) probs.push('samples 太少');
    else {
      for (let i = 1; i < h.samples.length; i++) if (!(h.samples[i][0] > h.samples[i - 1][0])) { probs.push('samples 時間不是遞增（第 ' + i + ' 筆）'); break; }
      if (h.samples.some(s => s.length - 1 > h.tiers.length)) probs.push('有 sample 的欄數多過 tiers');
    }
    if (Array.isArray(h.ranks) && h.ranks.some(r => r.length !== 101)) probs.push('ranks 有不是 101 欄的列');
    if (Array.isArray(h.roster) && h.roster.some(r => r.length !== 101)) probs.push('roster 有不是 101 欄的列');
    if (h.wl) for (const [k, c] of Object.entries(h.wl)) { if (!Array.isArray(c.samples) || !Array.isArray(c.tiers)) probs.push('wl.' + k + ' 缺 samples／tiers'); }
    ok(!probs.length, `history/${id}.json 結構（${(h.samples || []).length} 筆）`, probs);
  }
}
if (want('mysekai-studio')) {
  const m = await mod('data/mysekai-studio.js');
  const P = m.PALETTE || [], C = m.CHARS || [];
  ok(P.length >= 60 && P.every(p => /^#[0-9a-f]{6}$/.test(p[3]) && (p[4] === 1 || p[4] === 2) && Array.isArray(p[7]) && p[7].length), 'mysekai-studio：色塊有色碼、邊長與製作素材', P.length);
  ok(C.length === 26 && C.every(c => c[1] && c[4] >= 1 && c[4] <= 12 && c[5] >= 1 && c[5] <= 31), 'mysekai-studio：26 位角色都有名字與生日', C.length);
  const SI = m.SITES || [];
  ok(SI.length >= 15 && SI.every(r => r[5] >= 4 && r[6] >= 4 && r[7] >= 1) && SI.some(r => r[2] === 'home_site' && r[5] === 36) && SI.some(r => r[2] === 'first_floor' && r[5] === 10), 'mysekai-studio：場地格數（我的家 36、1F 10 起）', SI.length);
  const ST = m.CHAL_STAGES || {};
  ok(Object.keys(ST).length === 26 && Object.values(ST).every(v => v >= 100), 'mysekai-studio：26 位角色的挑戰 Live 關卡數', Object.keys(ST).length);
}
if (want('syslog')) {
  const m = await mod('data/syslog.js');
  const S = m.SYSLOG || [];
  ok(S.length >= 100, 'syslog：至少 100 則', S.length);
  ok(S.every(u => /^\d{4}\/\d\d\/\d\d$/.test(u.d) && u.t && u.s), 'syslog：每則有日期、標題、內容');
  ok(S.every((u, i) => !i || u.d <= S[i - 1].d), 'syslog：日期由新到舊');
}
if (want('changelog')) {
  // 功能介紹頁的功能卡（js/whatsnew.js 依 cat 分組）：每張都要有分類、標題、說明與要去的頁
  const C = (await mod('data/changelog.js')).CHANGELOG || [];
  const CATS = ['event', 'rank', 'db', 'song', 'karaoke', 'tool', 'me', 'help'];
  ok(C.length >= 40, 'changelog：至少 40 張功能卡', C.length);
  ok(C.every(c => CATS.includes(c.cat)), 'changelog：每張都有 cat（' + CATS.join('／') + '）', C.filter(c => !CATS.includes(c.cat)).map(c => c.title));
  ok(C.every(c => c.title && c.desc && c.to && c.cta), 'changelog：每張有標題、說明、to、cta', C.filter(c => !(c.title && c.desc && c.to && c.cta)).map(c => c.title));
  ok(C.every(c => !c.d || /^\d{4}\/\d\d\/\d\d$/.test(c.d)), 'changelog：上線日 d 是 YYYY/MM/DD');
}
if (want('i18n')) {
  for (const f of ['data/i18n-en.js', 'data/i18n-ja.js']) {   // data/i18n-zh-hans.js 只收逐句修正，條數少，不在此列
    const s = readFileSync(path.join(ROOT, f), 'utf8');
    const i = s.indexOf('{');
    let D = null; try { D = JSON.parse(s.slice(i).replace(/;\s*$/, '')); } catch (e) {}
    ok(D && Object.keys(D).length >= 10000, f + '：至少 10,000 條', D ? Object.keys(D).length : 'parse 失敗');
  }
}
if (want('jp')) {
  const m = await mod('data/jp-now.js');
  const J = m.JP_NOW || {};
  ok(J.built > 1.5e12 && J.ver && J.ver.app, 'jp-now：有 built 與版本', J.ver);
  ok(Array.isArray(J.events) && J.events.length >= 1, 'jp-now：有活動', (J.events || []).length);
  const f = await mod('data/schedule-forecast.js');
  const F = f.SCHED_FORECAST || {};
  ok(F.built > 1.5e12 && F.rule && F.rule.active, 'schedule-forecast：有 built 與規則', F.rule);
  const cg = (F.gaNow || []).concat(F.gaFuture || []).filter(g => g[2] === 'ceil');
  ok(cg.length && cg.every(g => ['L', 'N', 'B', '-', ''].includes(g[16])) && cg.filter(g => g[9] === 'tw').every(g => g[16]) && cg.some(g => g[16] === 'L') && cg.some(g => g[16] === 'N'), 'schedule-forecast：天井池都標了交換券種類，台服已公布的不能空著', cg.filter(g => g[9] === 'tw' && !g[16]).map(g => g[0]));
  const tx = (await mod('data/tw-extra.js')).TW_EXTRA;
  ok(Array.isArray(tx) && tx.every(x => x.id && x.n && /\+08:00$/.test(x.s) && /\+08:00$/.test(x.e) && Date.parse(x.e) > Date.parse(x.s) && (x.songs || []).every(z => z[0] > 0 && /\+08:00$/.test(z[1]))), 'tw-extra：每筆台服限定項目都有 id、名稱、+08:00 的起訖時間', tx);
  const tp = (await mod('data/tw-pending.js')).TW_PENDING || {};
  ok(tp.built > 1.5e12 && Array.isArray(tp.songs) && Array.isArray(tp.cards) && tp.cards.length >= 10 && Array.isArray(tp.events), 'tw-pending：有 built、歌曲、卡片與活動', Object.keys(tp));
  ok((tp.cards || []).every(c => (c.length === 9 || c.length === 10) && c[7] > 1.5e12 && ['tw', 'ga', 'ev', 'rule'].includes(c[8])), 'tw-pending：每張卡都有預測時間與來源');
}
if (want('winapp')) {
  // Windows App 下載頁（templates/windows.html）：data-ready 要跟 download/SEKAI-Center-windows-setup.exe 在不在一致——
  // 檔案還沒上架就顯示「即將推出」、不出下載連結；上架了就要把 data-ready 改成 1 並填版本與 SHA-256（見 windows/README.md）
  const t = readFileSync(path.join(ROOT, 'templates/windows.html'), 'utf8');
  const ready = (/class="set-page wdl" data-ready="([01])"/.exec(t) || [])[1];
  const has = existsSync(path.join(ROOT, 'download/SEKAI-Center-windows-setup.exe'));
  ok(ready === (has ? '1' : '0'), 'winapp：data-ready 跟安裝程式在不在一致', `data-ready=${ready}，安裝程式${has ? '在' : '不在'}`);
  if (has) ok(/class="wdl-sha"[^>]*>[0-9a-f]{64}</.test(t), 'winapp：已上架就要填 SHA-256');
  if (has) ok(/class="wdl-mb">\d+(\.\d)?</.test(t) && /class="wdl-v">v\d+\.\d+\.\d+</.test(t), 'winapp：已上架就要填版本與大小');
}
console.log(fail ? `\n${n} 項中 ${fail} 項失敗` : `\n${n} 項全部通過`);
process.exit(fail ? 1 : 0);
