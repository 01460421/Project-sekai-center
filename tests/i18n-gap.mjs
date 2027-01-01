// 英日翻譯缺漏不能變多：tools/build-i18n.py --missing 列出站上有、詞典（tools/i18n/en.json ∩ ja.json）還沒有的字串。
// 以前新功能常忘了補翻譯，英日介面就冒出中文。現在基準是目前的數字，新字串沒補翻譯就紅；
// 補了翻譯讓數字變少時，請把 MAX 往下調（只能往下）。
// 用法：node tests/i18n-gap.mjs
import { spawnSync } from 'node:child_process';
const MAX = 0;   // 第二輪補齊英日翻譯後的實際缺口（多句段落逐句、模板 {{ }} 前後的片段、日期併成一個數字的句型都補了）
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'i18n-gap-')), haveF = join(dir, 'have.json');
const r = spawnSync('python3', ['tools/build-i18n.py', '--missing'], { encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, I18N_HAVE_OUT: haveF } });
let have = []; try { have = JSON.parse(readFileSync(haveF, 'utf8')); } catch (e) {}
rmSync(dir, { recursive: true, force: true });
if (r.status !== 0) { console.error(r.stderr || '--missing 失敗'); process.exit(1); }
let miss;
try { miss = JSON.parse(r.stdout); } catch (e) { console.error('--missing 的輸出不是 JSON：' + e.message); process.exit(1); }
// 多句的段落（更新紀錄的全文）執行時是逐句翻的（js/i18n.js），--missing 卻把整段也列一次：不算
miss = miss.filter(s => !/。.+/.test(s));
// 字串連接（'已回報 #' + n + '（' + ago + '）'）會被拆成一串累積片段，只有最長的那條是真的要翻的：是別條的前綴或後綴的不算
// 最長的那條已經翻好時（站上有、詞典也有），它拆出來的片段一樣不算：執行時翻的是整句（js/i18n.js 的句型比對），片段不會單獨出現
const all = miss.concat(have.filter(o => /\{\d\}/.test(o)));
miss = miss.filter(s => !all.some(o => o !== s && o.length > s.length && (o.startsWith(s) || o.endsWith(s))));
const n = miss.length, ok = n <= MAX;
console.log((ok ? 'ok   ' : 'FAIL ') + `i18n：缺 ${n} 條（基準 ${MAX}）`);
if (!ok) { console.log('最可能是新加的字串（補進 tools/i18n/en.json 與 ja.json 後跑 python3 tools/build-i18n.py）：'); miss.slice(-15).forEach(s => console.log('  ' + s)); }
else if (n < MAX) console.log(`缺漏變少了，可以把 tests/i18n-gap.mjs 的 MAX 調成 ${n}`);
// 填好值的實例：句中帶文字變數（卡名、曲名、伺服器）時也要翻得到；只看鍵存不存在抓不到這種
const I = await import('../js/i18n.js');
let bad = 0;
for (const l of ['en', 'ja']) {
  I.setDict(l, (await import('../data/i18n-' + l + '.js')).I18N);
  try { await I.applyLang(l); } catch (e) {}   // node 沒有 document：語言先設好、走訪頁面那步才丟例外，不影響 tr()
  for (const t of ['伺服器：台服 · 語言：English（點擊切換）', '標為已持有：未收錄的卡名甲', '結束前提醒：未收錄的卡池乙', '試聽 未收錄的歌名丙', '代表卡角色：初音未來', '約 2.5 小時（每場約 125 秒）', '約 45 分鐘（每場約 125 秒）']) {
    const r = I.tr(t); if (r === t) { bad++; console.log('  ' + l + ' 沒翻到：' + t); }
  }
}
console.log((bad ? 'FAIL ' : 'ok   ') + 'i18n：填好值的實例');
process.exit(ok && !bad ? 0 : 1);
