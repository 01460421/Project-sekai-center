// 暫時的診斷（合併前拿掉）：生日派對 280px 誰撐寬
import { chromium } from 'playwright';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 280, height: 720 }, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:8765/app.html?page=bdayparty', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
console.log('BDAY', JSON.stringify(await page.evaluate(() => {
  const W = document.documentElement.clientWidth, out = [];
  const nm = el => el.tagName.toLowerCase() + '.' + String(el.className).trim().split(/\s+/).slice(0, 3).join('.') + (el.id ? '#' + el.id : '');
  const clipped = el => { for (let q = el.parentElement; q && q !== document.documentElement; q = q.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(q).overflowX)) return true; return false; };
  for (const el of document.querySelectorAll('body *')) {
    if (clipped(el)) continue;
    const b = el.getBoundingClientRect(), ext = b.left + el.scrollWidth;
    for (const ps of ['::before', '::after']) { const p = getComputedStyle(el, ps); if (p.content !== 'none' && p.position === 'absolute') { const r = parseFloat(p.right); if (!isNaN(r) && b.right - r > W) out.push(['ps', nm(el) + ps, b.right - r]); } }
    if (b.right > W || ext > W + 0.5) out.push(['el', nm(el), Math.round(b.right * 100) / 100, Math.round(ext * 100) / 100, getComputedStyle(el).position]);
  }
  return { W, sw: document.documentElement.scrollWidth, n: out.length, list: out.slice(0, 40) };
})));
await browser.close();
