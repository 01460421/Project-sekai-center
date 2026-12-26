// hi（hi.html）的 Markdown 渲染器（js/himd.js）與頁面的 CSP：回答與網頁內容都不可信，跳脫壞掉就是 XSS。
// 1. 惡意輸入不能長出標籤、事件屬性、javascript: 連結或外部圖片  2. 常用語法的輸出  3. 串流切塊：前面的塊不會因為後面多了字而變
// 4. hi.html 的 CSP 要放行那一段內嵌的深淺色 script（改了內容忘記換雜湊，深色會先閃白）
// 用法：node tests/himd.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
const box = {}; box.self = box;
vm.runInNewContext(fs.readFileSync('js/himd.js', 'utf8'), box);
const M = box.HiMd, md = s => M.split(s).map(b => M.html(b)).join('');
let bad = 0;
const is = (name, got, want) => { const ok = want instanceof RegExp ? want.test(got) : got === want; if (!ok) { bad++; console.log('FAIL ' + name + '\n  得到 ' + got + '\n  應為 ' + want); } };

const EVIL = ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x](data:text/html,<script>1</script>)', '![x](https://evil.example/a.png)',
  '[x](https://a.b/"onmouseover="alert(1))', '`<b>`', '```js"><img src=x onerror=1>\n</code><script>1</script>\n```', '| <i>a</i> | b |\n|---|---|\n| <svg onload=1> | `<u>` |', '$\\text{<img src=x>}$', '$$<script>1</script>$$',
  '\u00000\u0000<b>', '`a` \u00000\u0000', '> <iframe src=x>', '- <a href="javascript:1">x</a>', '# <style>*{}</style>', '<https://a.b/"onx=1>', '**<b onclick=1>**', '[<img src=x onerror=1>](https://a.b)', "https://a.b/'onclick='1", '$a_{<img src=x onerror=1>}$', '\\<img src=x>'];
const TAGS = /^(?:p|h[2-5]|hr|br|a|strong|em|del|code|pre|div|span|button|blockquote|table|thead|tbody|tr|th|td|ul|ol|li|input|sup|sub)$/;
for (const e of EVIL) {
  const h = md(e);
  for (const m of h.matchAll(/<\/?([a-zA-Z][\w-]*)((?:"[^"]*"|[^">])*)>/g)) {
    if (!TAGS.test(m[1])) { bad++; console.log('FAIL 長出 <' + m[1] + '>：' + e); }
    if (/\s(?:on\w+|src|style)\s*=/i.test(m[2].replace(/"[^"]*"/g, '""'))) { bad++; console.log('FAIL 長出屬性' + m[2] + '：' + e); }
    const href = /href="([^"]*)"/.exec(m[2]); if (href && !/^(?:https?:\/\/|mailto:)/i.test(href[1])) { bad++; console.log('FAIL 連結 ' + href[1]); }
    if (href && !/rel="noopener noreferrer"/.test(m[2])) { bad++; console.log('FAIL 連結少了 rel：' + e); }
  }
}
is('粗斜體', md('**重點：**文字 *斜* ***都*** ~~刪~~'), '<p><strong>重點：</strong>文字 <em>斜</em> <strong><em>都</em></strong> <del>刪</del></p>');
is('乘號不是斜體', md('2*3*4 a_b_c'), '<p>2*3*4 a_b_c</p>');
is('錢不是數學', md('從 $5 到 $10'), '<p>從 $5 到 $10</p>');
is('行內數學', md('$x^2$'), '<p><span class="tex">x<sup>2</sup></span></p>');
is('分數', md('$$\n\\frac{a+b}{2} \\times \\pi\n$$'), '<div class="math" tabindex="0">(a+b)/2 × π</div>');
is('公告小標與點', md('結論。\n■活動期間\n・開始：12/21 15:00\n　・日服\n・結束\n12/29\n**■注意事項**\n內文'), '<p>結論。</p><h3>活動期間</h3><ul><li>開始：12/21 15:00</li><li class="in">日服</li><li>結束<br>12/29</li></ul><h3>注意事項</h3><p>內文</p>');
is('太長的 ■ 是段落', md('■' + '字'.repeat(41)), '<p>■' + '字'.repeat(41) + '</p>');
is('名字裡的・不是清單', md('初音・未來'), '<p>初音・未來</p>');
is('沒包起來的 LaTeX', md('P = \\lfloor S/2 \\rfloor \\times \\frac{a}{b} \\le 3 \\cdot 2 \\approx 6'), '<p>P = ⌊ S/2 ⌋ × a/b ≤ 3 · 2 ≈ 6</p>');
is('$ 裡的 LaTeX', md('$1 + \\frac{B}{100}$'), '<p><span class="tex">1 + B/100</span></p>');
is('巢狀清單', md('1. 一\n   - 甲\n   - 乙\n2. 二'), '<ol><li>一<ul><li>甲</li><li>乙</li></ul></li><li>二</li></ol>');
is('有序清單隔空行', md('1. 一\n\n2. 二'), '<ol><li>一</li><li>二</li></ol>');
is('待辦', md('- [x] 好\n- [ ] 未'), '<ul><li class="task"><input type="checkbox" disabled checked>好</li><li class="task"><input type="checkbox" disabled>未</li></ul>');
is('表格', md('| a | b |\n|:--|--:|\n| `x|y` | 2 |'), '<div class="tbl" tabindex="0"><table><thead><tr><th>a</th><th class="al-r">b</th></tr></thead><tbody><tr><td><code>x|y</code></td><td class="al-r">2</td></tr></tbody></table></div>');
is('網址結尾的標點', md('見 https://a.b/c_(d)。'), /href="https:\/\/a\.b\/c_\(d\)"[^>]*>https:\/\/a\.b\/c_\(d\)<\/a>。<\/p>$/);
is('網址後面直接接中文', md('詳見 https://project-sekai-center.com/db/cards查看'), /href="https:\/\/project-sekai-center\.com\/db\/cards"[^>]*>https:\/\/project-sekai-center\.com\/db\/cards<\/a>查看<\/p>$/);
is('網址後面直接接★', md('https://a.com/x★4'), /href="https:\/\/a\.com\/x"[^>]*>https:\/\/a\.com\/x<\/a>★4<\/p>$/);
is('小標裡的粗體', md('■**標題**'), '<h3>標題</h3>');
is('整行粗體的小標', md('**■標題**'), '<h3>標題</h3>');
// 網址裡的數學與反引號要留在網址裡：變成標籤的話 href 會提早結束，後面的字就成了屬性
is('網址裡有 $…$', md('[a](https://x.com/$a_b$)'), /^<p><a href="https:\/\/x\.com\/\$a_b\$"[^<>]*>a<\/a><\/p>$/);
is('網址裡有數學', md('[x](https://a.com/$x_1$)'), /^<p><a href="https:\/\/a\.com\/\$x_1\$"[^<>]*>x<\/a><\/p>$/);
for (const e of ['[x](https://a.com/\\frac{^`p`4`q`}{1}) [y](https://b/onmouseover=window.PWN=1//)', '[a](https://x.com/`"onmouseover=1`)']) {
  const h = md(e), at = [...h.matchAll(/="([^"]*)"/g)].map(m => m[1]).join('\n');
  if (/</.test(at) || /<a [^>]*>(?:(?!<\/a>)[\s\S])*<a /.test(h) || /<[^>]*\sonmouseover\s*=/i.test(h.replace(/"[^"]*"/g, '""'))) { bad++; console.log('FAIL 屬性被截斷：' + h); }
}
is('連結文字是網址', md('[https://a.b](https://a.b)'), /^<p><a [^>]*>https:\/\/a\.b<\/a><\/p>$/);
is('沒收尾的程式碼', md('```py\nx=1'), /<span>py<\/span>.*<code>x=1<\/code>/);
is('清單裡的程式碼', md('- 甲\n  ```\n  a\n    b\n  ```\n- 乙'), /<li>甲<div class="code">.*<code>a\n {2}b<\/code>.*<li>乙<\/li>/s);
is('串流中的粗體', M.html(M.tail(M.split('前 **重')[0])), '<p>前 <strong>重</strong></p>');

// 逐字餵：除了最後兩塊（正在長的那塊），前面的塊不能再變，不然每次都要重畫整篇
const doc = '# 標題\n\n■小標\n・一\n・二\n續\n■再一個\n\n\n段落 **粗** 與 `碼`。\n\n1. 一\n   續\n2. 二\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst a = 1;\n\nb\n```\n\n> 引用\n\n結尾 https://a.b/c。\n';
let prev = [];
for (let n = 1; n <= doc.length; n++) { const cur = M.split(doc.slice(0, n)).map(b => b.raw); for (let i = 0; i < prev.length - 2; i++) if (prev[i] !== cur[i]) { bad++; console.log('FAIL 第 ' + i + ' 塊在第 ' + n + ' 字時變了'); } prev = cur; }
// 惡意長輸入不能卡住畫面
for (const s of ['*'.repeat(20000), '['.repeat(20000), '> '.repeat(5000) + 'x', '`a'.repeat(8000), '$\\frac'.repeat(3000) + '$', '- '.repeat(3000) + 'x', '| '.repeat(8000) + '\n' + '|-'.repeat(8000), '**a '.repeat(5000), '(https://a.b/' + '('.repeat(9000), '~~~'.repeat(5000), ' '.repeat(20000) + 'x', '- '.repeat(20000), '・'.repeat(20000) + 'a', '■'.repeat(20000), '・a\n'.repeat(6000), ' '.repeat(20000) + '■', '_'.repeat(20000) + 'a']) {
  const t = Date.now(); md(s); const ms = Date.now() - t; if (ms > 1500) { bad++; console.log('FAIL 太慢 ' + ms + 'ms：' + JSON.stringify(s.slice(0, 12))); }
}

const page = fs.readFileSync('hi.html', 'utf8');
const csp = (/http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(page) || [])[1] || '';
const inl = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => "'sha256-" + crypto.createHash('sha256').update(m[1]).digest('base64') + "'");
for (const h of inl) if (!csp.includes(h)) { bad++; console.log('FAIL hi.html 的 CSP script-src 要放 ' + h); }
if (/script-src[^;]*unsafe-inline/.test(csp) || !/script-src/.test(csp)) { bad++; console.log('FAIL hi.html 的 CSP script-src 不能放行任意內嵌程式'); }
if (!/<meta name="robots" content="noindex/.test(page) || /\/(?:hi(?:\.html)?|prosekai)</.test(fs.readFileSync('sitemap.xml', 'utf8'))) { bad++; console.log('FAIL hi 不能被收錄'); }
console.log((bad ? 'FAIL ' : 'ok   ') + 'hi：Markdown 渲染與 CSP');
process.exit(bad ? 1 : 0);
