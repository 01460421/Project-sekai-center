// PRO SEK"AI" 的角色主題（js/hichar.js、css/hichar.css）
// 1. 26 色：文字版在深淺色每種底色上 4.5:1 以上、按鈕字對角色色 4.5:1 以上  2. css 的 26 行跟 colors() 算的一致  3. 角色資料與圖檔齊全、setCharData 合併
// 用法：node tests/hichar.mjs；改了角色色或算法用 node tests/hichar.mjs --css 重寫 css 裡那一段
import fs from 'node:fs';
import { CHARS, UNITS, GRADES, colors, contrast, getChar, setCharData, WORST } from '../js/hichar.js';
const F = new URL('../css/hichar.css', import.meta.url), RE = /\/\*CHARS\*\/[\s\S]*?\/\*END\*\//;
const CH = '一咲穗志實遙愛雫心杏彰冬司笑寧類奏真繪瑞未鈴連流MK';   // 圖載不到時的字
const line = c => { const k = colors(c.color); return `[data-char="${c.code}"]{--c:${k.c};--ct:${k.ct};--cd:${k.cd};--on:${k.on};--u:var(--unit-${c.unit});--sd:url(/img/gx/sd_${c.id}.webp);--ch:"${CH[c.id - 1]}"}`; };
const want = '/*CHARS*/\n' + CHARS.map(line).join('\n') + '\n/*END*/';
let css = fs.readFileSync(F, 'utf8');
if (process.argv.includes('--css')) { css = css.replace(RE, () => want); fs.writeFileSync(F, css); }
let bad = 0, low = { light: 99, dark: 99, on: 99 };
const ok = (v, m) => { if (!v) { bad++; console.log('FAIL ' + m); } };
const BG = { light: ['#ffffff', '#f6f8fb', '#f2f3f7', WORST.light], dark: ['#030819', '#060d1f', '#131c31', '#1c263b', WORST.dark] };
ok(CHARS.length === 26 && new Set(CHARS.map(c => c.code)).size === 26, '要有 26 個不同的代稱');
for (const c of CHARS) {
  const k = colors(c.color);
  for (const m of ['light', 'dark']) for (const b of BG[m]) { const r = contrast(m === 'light' ? k.ct : k.cd, b); low[m] = Math.min(low[m], r); ok(r >= 4.5, `${c.code} ${m} ${b} 只有 ${r.toFixed(2)}`); }
  const r = contrast(k.c, k.on); low.on = Math.min(low.on, r); ok(r >= 4.5, `${c.code} 按鈕字只有 ${r.toFixed(2)}`);
  ok(UNITS[c.unit] && c.hello && c.asks.length === 4, c.code + ' 欄位不齊');
  ok(fs.existsSync(new URL(`../img/gx/sd_${c.id}.webp`, import.meta.url)), c.code + ' 沒有 Q 版圖');
}
for (const u in UNITS) ok(fs.existsSync(new URL(`../img/unit/${u}.webp`, import.meta.url)), u + ' 沒有團徽');
ok((css.match(RE) || [])[0] === want, 'css/hichar.css 的角色色過期，跑 node tests/hichar.mjs --css');
ok(GRADES.length === 3 && getChar('nobody').code === 'miku' && getChar('11').code === 'akito' && getChar(undefined).code === 'miku', 'getChar');
setCharData([{ key: 'akito', hello: '甲', asks: ['1', '2', '3', '4', '5'] }, { key: 'nobody', hello: 'x' }, null]); setCharData({ toya: { hello: '乙', asks: [] } });
ok(getChar('akito').hello === '甲' && getChar('akito').asks.length === 4 && getChar('toya').hello === '乙' && getChar('toya').asks.length === 4, 'setCharData');
ok(!/\(\?<[=!]|\.at\(|\?\?=|\|\|=|&&=|findLast|structuredClone/.test(fs.readFileSync(new URL('../js/hichar.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')), '用了舊 Safari 沒有的語法');
console.log(bad ? bad + ' 項不過' : `hichar OK（最低對比：淺色 ${low.light.toFixed(2)}、深色 ${low.dark.toFixed(2)}、按鈕字 ${low.on.toFixed(2)}）`);
process.exit(bad ? 1 : 0);
