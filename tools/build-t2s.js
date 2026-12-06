// 用法：node tools/build-t2s.js vendor/opencc-t2cn.js data/t2s-chars.js
// 用 vendor/opencc-t2cn.js（台灣正體→大陸簡體）逐字掃 CJK 統一表意文字，產生「正體字→簡體字」單字對照
const OpenCC = require(require('path').resolve(process.argv[2]));
const conv = OpenCC.Converter({ from: 'tw', to: 'cn' });
const m = {};
for (let c = 0x3400; c <= 0x9FFF; c++) { const ch = String.fromCodePoint(c), o = conv(ch); if (o !== ch && [...o].length === 1) m[ch] = o; }
let t = '', s = ''; for (const k of Object.keys(m)) { t += k; s += m[k]; }
console.log(Object.keys(m).length);
require('fs').writeFileSync(process.argv[3], `/* 由 tools/build-t2s.js 產生，勿手改。歌曲搜尋（js/songsearch.js）用的「正體→簡體」單字對照，讓繁體輸入也找得到只有簡體譯名的歌（反之亦然：兩邊都轉成簡體再比）。
   來源：opencc-js 1.4.2 t2cn 詞典（Apache-2.0，https://github.com/BYVoid/OpenCC）。T 與 S 逐字對應。 */
export const T = ${JSON.stringify(t)};
export const S = ${JSON.stringify(s)};
`);
