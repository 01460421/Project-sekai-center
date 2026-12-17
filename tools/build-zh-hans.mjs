// 簡中介面詞典：把 tools/i18n/en.json 的每一條繁中原文轉成簡中，寫進 tools/i18n/zh-hans.json（{繁中原文: 簡中}，一行一條，可以手改）。
// 轉換用的是網站執行時同一套 OpenCC（vendor/opencc-t2cn.js，twp → cn），再套 js/i18n.js 的 CN_FIX（執行時也會套），
// 最後套下面的 TERMS：只有逐句審過才安全的世界計畫用語（支援隊伍、啟用、預設值…），不放進執行時的全站替換。
// tools/build-i18n.py 只把「zh-hans.json 跟執行時自動轉換不一樣」的那幾條編進 data/i18n-zh-hans.js，所以簡中使用者只多下載幾 KB。
//
// 用法：
//   node tools/build-zh-hans.mjs          # 補上 en.json 新增的原文、刪掉已不存在的；手改過的條目保留
//   node tools/build-zh-hans.mjs --all    # 全部重新轉換（改了 TERMS 或 CN_FIX 之後用；手改的會被蓋掉）
//   node tools/build-zh-hans.mjs --auto <out.json> < keys.json   # 給 build-i18n.py：輸出每條原文的執行時自動轉換結果
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OpenCC = createRequire(import.meta.url)(path.join(ROOT, 'vendor', 'opencc-t2cn.js'));
const conv = OpenCC.Converter({ from: 'twp', to: 'cn' });

// 執行時的修正表就是 js/i18n.js 的 CN_FIX，從原始碼讀出來，兩邊永遠一致
const js = readFileSync(path.join(ROOT, 'js', 'i18n.js'), 'utf8');
const m = /const CN_FIX = (\[[^;]*\]);/.exec(js);
if (!m) throw new Error('js/i18n.js 找不到 CN_FIX');
const CN_FIX = JSON.parse(m[1].replace(/'/g, '"'));

// 世界計畫用語（逐句套用；寫在這裡而不是 CN_FIX，是因為一般句子裡同樣的字可能是別的意思，例如「也支持团体筛选」）
// （活動→活动、卡池、卡組→卡组、榜線→榜线、抽卡 OpenCC 本身就轉得對，不用列）
const TERMS = [
  [/支持(队|团(?!体)|池|成员|角色|卡)/g, '支援$1'],   // World Link 等的支援隊伍／支援團／支援卡池
  [/激活/g, '启用'],                                 // 啟用監控、已啟用：簡中介面慣用「启用」
  [/(恢复|改回|回到|还原|照|维持)预设/g, '$1默认'],                  // 預設＝default 的意思；「一鍵預設」這種「預先設好」的不動
  [/预设(值|浏览器|关闭|打开|开|收起|不|用|改为|跑者|玩家|维持|：|（| \d)/g, '默认$1'],
];

export function auto(s) {
  let t = conv(s);
  for (const [a, b] of CN_FIX) if (t.includes(a)) t = t.split(a).join(b);
  return t;
}
function curated(s) {
  let t = auto(s);
  for (const [re, to] of TERMS) t = t.replace(re, to);
  return t;
}
function writeJson(file, obj) {
  const body = Object.keys(obj).map(k => JSON.stringify(k) + ': ' + JSON.stringify(obj[k])).join(',\n');
  writeFileSync(file, '{\n' + body + '\n}\n');
}

const args = process.argv.slice(2);
if (args[0] === '--auto') {
  const keys = JSON.parse(readFileSync(0, 'utf8'));
  const out = {};
  for (const k of keys) out[k] = auto(k);
  writeFileSync(args[1], JSON.stringify(out));
} else {
  const src = JSON.parse(readFileSync(path.join(ROOT, 'tools', 'i18n', 'en.json'), 'utf8'));
  const file = path.join(ROOT, 'tools', 'i18n', 'zh-hans.json');
  const old = !args.includes('--all') && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const out = {};
  let added = 0, kept = 0;
  for (const zh of Object.keys(src)) {
    if (Object.prototype.hasOwnProperty.call(old, zh) && old[zh]) { out[zh] = old[zh]; kept++; } else { out[zh] = curated(zh); added++; }
  }
  writeJson(file, out);
  const diff = Object.keys(out).filter(k => out[k] !== auto(k)).length;
  console.log(`zh-hans.json：${Object.keys(out).length} 條（新轉換 ${added}、保留 ${kept}；跟執行時自動轉換不同的 ${diff} 條）`);
}
