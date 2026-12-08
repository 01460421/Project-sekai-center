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
