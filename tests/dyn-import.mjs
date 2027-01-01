// 守門：動態 import('…') 的目標檔要存在。
// 2026/12 劇情閱讀器的台詞搜尋壞掉：js/pg-db.js 寫 import('./js/story-find.js')，可是 pg-db 是真正的 ES module，
// 相對路徑從它自己的網址（/js/）算，請求變成 /js/js/story-find.js → 404。
// 規則：js/app.js（與壓縮版）是 support.js 用 new Function 跑的，相對路徑從 <base href="/"> 站根算；
// 其他 js/*.js 都是一般 module，相對路徑從檔案自己的資料夾算。寫成 new URL('/js/x.js', location.origin) 的一律從站根算。
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { posix } from 'node:path';
const ROOT_CTX = new Set(['js/app.js', 'js/app.min.js']);
const files = readdirSync('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f);
const bad = []; let n = 0;
for (const f of files) {
  // 註解裡的「用法：import('./js/x.js')」不算（換成等長空白，行號不變）
  const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, c => c.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, c => c.replace(/./g, ' '));
  const dir = ROOT_CTX.has(f) ? '' : posix.dirname(f);
  const chk = (spec, abs, at) => {
    const path = spec.split(/[?#]/)[0];
    if (!/\.m?js$/.test(path)) return;
    const target = abs ? path.replace(/^\//, '') : posix.normalize(posix.join(dir, path));
    n++;
    if (!existsSync(target)) bad.push(`${f}:${src.slice(0, at).split('\n').length}  import('${spec}') → /${target} 不存在`);
  };
  // import('./x.js?v=…')、import("../x.js")、import('/js/x.js')
  let m; const re1 = /\bimport\(\s*(['"])([^'"]+)\1\s*\)/g;
  while ((m = re1.exec(src))) { const sp = m[2]; if (/^(https?:)?\/\//.test(sp)) continue; chk(sp, sp.startsWith('/'), m.index); }
  // import(new URL('/js/x.js?v=…', location.origin).href)
  const re2 = /\bimport\(\s*new URL\(\s*(['"])([^'"]+)\1\s*,\s*location\.origin\s*\)/g;
  while ((m = re2.exec(src))) chk(m[2], true, m.index);
}
if (bad.length) { console.error('動態 import 的目標檔不存在（' + bad.length + ' 個）：\n' + bad.join('\n')); process.exit(1); }
console.log('動態 import 目標都存在（' + n + ' 個，' + files.length + ' 個檔）');

// gx.js 每個模組只能載入一次：合併時戳記不同，曾把同一行留了好幾份，模組會重複掛載
{
  const { readFileSync: rf } = await import('node:fs');
  const c = {}; for (const m of rf('js/gx.js', 'utf8').matchAll(/import\(new URL\('([^'?]+)[^)]*\)\.href\)\.then\(m => \{?[^;]*mount\(app\)/g)) c[m[1]] = (c[m[1]] || 0) + 1;
  const d = Object.keys(c).filter(k => c[k] > 1);
  if (!Object.keys(c).length || d.length) { console.log('FAIL gx.js 重複載入：' + (d.join('、') || '（沒有比對到任何模組）')); process.exitCode = 1; } else console.log('ok   gx.js：' + Object.keys(c).length + ' 個模組各載入一次');
}

// 有壓縮版的模組（tools/build-min.py 的 TARGETS）只能用 .min.js 這一個網址載入。
// ES module 以完整網址當身分：同一支同時被 x.js 與 x.min.js 載入就會有兩份實例（兩套彈窗排隊、_toast 被包兩層、兩個播放器），
// 而且那一處還會把沒壓縮的原始檔送給使用者。2026/12 把首頁必載的那批改成壓縮版時加的守門。
{
  const { readFileSync: rf, readdirSync: rd, existsSync: ex } = await import('node:fs');
  const bm = rf('tools/build-min.py', 'utf8');
  const names = [...bm.matchAll(/\(ROOT \/ (?:'js' \/ )?'([\w-]+)\.js', ROOT \/ (?:'js' \/ )?'\1\.min\.js'/g)].map(m => m[1]).filter(n => n !== 'app');   // app.js：tools/split-app.py 與除錯時會直接載原始檔，另有 stamp-assets 把關
  for (const f of rd('js')) { const m = /^(pg-[\w-]+)\.js$/.exec(f); if (m && !f.endsWith('.min.js')) names.push(m[1]); }
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const srcs = rd('js').filter(f => f.endsWith('.js') && !f.endsWith('.min.js')).map(f => 'js/' + f)
    .concat(rd('.').filter(f => f.endsWith('.html')), ex('templates') ? rd('templates').filter(f => f.endsWith('.html')).map(f => 'templates/' + f) : [], ['support.js', 'sw.js']);
  const bad = [];
  for (const f of srcs) {
    const s = strip(rf(f, 'utf8'));
    for (const n of names) if (new RegExp('[/\'"`]' + n.replace(/[-.]/g, '\\$&') + '\\.js(?=[?\'"`])').test(s)) bad.push(f + ' 載了 ' + n + '.js（要改成 ' + n + '.min.js）');
  }
  // 自我測試：這條規則真的抓得到
  const self = new RegExp('[/\'"`]gx\\.js(?=[?\'"`])');
  if (!self.test("import('./js/gx.js?v=abc')") || self.test("import('./js/gx.min.js?v=abc')") || self.test('樣式在 js/gx.js）')) bad.push('自我測試失敗');
  if (names.length < 20 || bad.length) { console.log('FAIL 有壓縮版的模組被用原始檔網址載入：\n  ' + (bad.join('\n  ') || '（沒有從 tools/build-min.py 讀到清單）')); process.exitCode = 1; }
  else console.log('ok   有壓縮版的 ' + names.length + ' 支模組都只用 .min.js 載入（' + srcs.length + ' 個檔）');
}
