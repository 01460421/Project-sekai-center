// 暫時的診斷（PR 用，合併前會拿掉）：手機首頁截圖印成 base64、主視覺高度、生日派對 280px 誰撐寬
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8765';
const browser = await chromium.launch();
const shot = async (page, tag) => {
  const b = await page.screenshot({ fullPage: true, type: 'jpeg', quality: 38 });
  console.log(`===SHOT ${tag} ${b.length}===`);
  const s = b.toString('base64');
  for (let i = 0; i < s.length; i += 4000) console.log(s.slice(i, i + 4000));
  console.log(`===END ${tag}===`);
};
for (const w of [390, 500]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 860 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(BASE + '/app.html?page=home', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  const m = await page.evaluate(() => {
    const h = document.querySelector('.se-hero'); if (!h) return 'no hero';
    const r = h.getBoundingClientRect(); let bottom = 0;
    for (const c of h.children) { const cs = getComputedStyle(c); if (cs.position === 'absolute') continue; bottom = Math.max(bottom, c.getBoundingClientRect().bottom); }
    return { cls: document.documentElement.className.slice(0, 120), hero: Math.round(r.height), contentBottom: Math.round(bottom - r.top), minH: getComputedStyle(h).minHeight, logo: !!h.querySelector('img.hx-logo') };
  });
  console.log('HERO', w, JSON.stringify(m));
  await shot(page, 'home-' + w);
  await ctx.close();
}
const ctx = await browser.newContext({ viewport: { width: 280, height: 720 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto(BASE + '/app.html?page=bdayparty', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
console.log('BDAY', JSON.stringify(await page.evaluate(() => {
  const W = document.documentElement.clientWidth, out = [];
  const clipped = el => { for (let q = el.parentElement; q && q !== document.documentElement; q = q.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(q).overflowX)) return true; return false; };
  for (const el of document.querySelectorAll('body *')) { const b = el.getBoundingClientRect(); if (b.right > W - 1 && b.width && !clipped(el)) out.push([Math.round(b.right * 100) / 100, el.tagName.toLowerCase() + '.' + String(el.className).trim().split(/\s+/).slice(0, 2).join('.'), getComputedStyle(el).position, getComputedStyle(el).marginRight]); }
  out.sort((a, b) => b[0] - a[0]);
  return { W, sw: document.documentElement.scrollWidth, bsw: document.body.scrollWidth, top: out.slice(0, 12) };
})));
await browser.close();
