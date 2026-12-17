// 先在專案根目錄執行 python3 -m http.server 8765，再跑 node tests/chartsim-combo.mjs。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      localStorage.setItem('sekai-guide-hide', '1');
      localStorage.setItem('sekai-intro', 'off');
      window.apFrames = 0;
      window.comboDigits = '';
      window.comboFrames = 0;
      const proto = CanvasRenderingContext2D.prototype;
      const draw = proto.drawImage;
      proto.drawImage = function (image, ...args) {
        if (image.src?.endsWith('/vendor/b30/AllPerfect.png')) window.apFrames++;
        if (image.src?.endsWith('/img/chartsim/combo.png')) {
          if (args[1] === 0) {
            window.comboDigits = '';
            window.comboFrames++;
          } else if (args[1] === 42) window.comboDigits += String(args[0] / 82);
        }
        return draw.call(this, image, ...args);
      };
    });
    await page.goto('http://127.0.0.1:8765/app.html?page=chartsim', { waitUntil: 'domcontentloaded' });
    await page.locator('.cs-demo').evaluate(button => button.click());
    await page.evaluate(() => {
      const sim = window.__chartsim;
      sim.apply({ auto: true, combo: true });
      sim.seek(sim.data().judged.at(-1) + .01);
    });
    await page.waitForFunction(() => window.comboFrames > 0);
    const stats = await page.evaluate(() => window.__chartsim.stats());
    assert.ok(stats.total > 0);
    assert.equal(stats.combo, stats.total);
    assert.equal(await page.evaluate(() => window.comboDigits), String(stats.combo));
    for (const combo of [false, true]) {
      await page.evaluate(show => {
        const sim = window.__chartsim;
        sim.apply({ combo: show });
        sim.seek(show ? sim.data().judged[0] - .1 : sim.data().judged[5]);
      }, combo);
      await page.waitForTimeout(150);
      const n = await page.evaluate(() => window.comboFrames);
      await page.waitForTimeout(180);
      assert.equal(await page.evaluate(() => window.comboFrames), n);
    }
    assert.equal(await page.evaluate(() => window.apFrames), 0);
    assert.deepEqual(errors, []);
    console.log('ok', width, 'px', stats.combo, 'combo');
    await page.close();
  }
} finally { await browser.close(); }
