#!/usr/bin/env node
/* App 圖示（設計系統 2.0「App icon」群組）：從 icons/*.svg 輸出站上要用的 PNG 與 favicon.ico，不要手畫。
   造型是音遊譜面的一個瞬間——一條長押音符、兩個點擊音符落向判定線；原版＋八個顯示版本各一份 SVG，同一個造型只換色。

   輸出（每個版本 v = '' 或 -literary、-stage…）：
     icons/icon{v}-48.png、-180.png、-192.png、-512.png   （原版沒有 -48，favicon 用 favicon.ico）
     icons/icon{v}-maskable-512.png   Android／PWA 用：滿版底色（拿掉外框圓角），內容本來就在中央 80% 安全區
     favicon.ico                      原版 16／32／48 三個尺寸（PNG 內嵌）
   原版的 maskable 讀 icons/icon-maskable.svg；其他版本把第一個底色方塊的圓角拿掉自動產生。

   用法：node tools/build-icons.mjs   （用站上測試同一套 Playwright；不需要開本機伺服器） */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const ICONS = path.join(ROOT, 'icons');
const VERSIONS = ['', 'literary', 'stage', 'notebook', 'idol', 'street', 'park', 'void', 'track'];

let pw; try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }
const launch = { headless: true, args: ['--no-sandbox'] };
if (process.env.CHROME) launch.executablePath = process.env.CHROME;
const browser = await pw.chromium.launch(launch);
const page = await browser.newPage({ deviceScaleFactor: 1 });

async function render(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  const html = '<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:' + size + 'px;height:' + size + 'px}</style></head><body>' + svg + '</body></html>';
  await page.setContent(html);
  return page.screenshot({ type: 'png', omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
const maskable = svg => svg.replace(/(<rect\b[^>]*?)\s+rx="[^"]*"/, '$1');   // 只拿掉第一個 rect（底色）的圓角

let n = 0;
for (const v of VERSIONS) {
  const tag = v ? '-' + v : '';
  const src = path.join(ICONS, 'icon' + tag + '.svg');
  if (!fs.existsSync(src)) { console.error('找不到 ' + path.relative(ROOT, src)); process.exitCode = 1; continue; }
  const svg = fs.readFileSync(src, 'utf8');
  for (const s of v ? [48, 180, 192, 512] : [180, 192, 512]) { fs.writeFileSync(path.join(ICONS, `icon${tag}-${s}.png`), await render(svg, s)); n++; }
  const mSrc = path.join(ICONS, 'icon' + tag + '-maskable.svg');
  const mSvg = fs.existsSync(mSrc) ? fs.readFileSync(mSrc, 'utf8') : maskable(svg);
  fs.writeFileSync(path.join(ICONS, `icon${tag}-maskable-512.png`), await render(mSvg, 512)); n++;
}

// favicon.ico：ICO 標頭＋三張內嵌 PNG
const base = fs.readFileSync(path.join(ICONS, 'icon.svg'), 'utf8');
const pngs = [];
for (const s of [16, 32, 48]) pngs.push([s, await render(base, s)]);
const head = Buffer.alloc(6 + 16 * pngs.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
let off = head.length;
pngs.forEach(([s, buf], i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o); head.writeUInt8(s, o + 1); head.writeUInt8(0, o + 2); head.writeUInt8(0, o + 3);
  head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(buf.length, o + 8); head.writeUInt32LE(off, o + 12);
  off += buf.length;
});
fs.writeFileSync(path.join(ROOT, 'favicon.ico'), Buffer.concat([head, ...pngs.map(x => x[1])]));
await browser.close();
console.log(`輸出 ${n} 張 PNG ＋ favicon.ico（${VERSIONS.length} 個版本）`);
