// Lighthouse 自動量測（CI 的 .github/workflows/lighthouse.yml 用；本機也能跑）：對本機伺服器上的幾個代表頁跑 Lighthouse，
// 分數印成表（GitHub Actions 會另外寫進這次執行的摘要），低於門檻只出警告（::warning::），永遠 exit 0，不擋合併。
// 為什麼不擋：分數受 CI 機器負載、外站 API（排名、素材 CDN）當下快慢影響，同一份程式差 10 分很常見；
// 這支是讓每個 PR 都看得到「有沒有明顯變慢」，真正的使用者數字看後台／系統狀態頁的 Web Vitals（js/vitals.js）。
// 用法：python3 -m http.server 8790 之後 BASE=http://127.0.0.1:8790 node tools/lighthouse.mjs
//   PAGES=home,cards 只跑部分頁；LH_OUT=資料夾 存每頁的 JSON 報告（預設 /tmp/lighthouse）；CHROME_PATH 指定 Chrome
//   BASE 也可以是 Vercel 預覽網址（workflow 的 deployment_status 觸發時用）；預覽有「Vercel 驗證」保護時，
//   設 VERCEL_BYPASS（Vercel 的 Protection Bypass for Automation 密鑰）會帶 x-vercel-protection-bypass 標頭，沒設就照常跑
//   LH_BASELINE=上一次 main 的 scores.json：同頁同裝置的分數比它低 LH_DROP 分（預設 5）以上就警告「分數下降」
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:8790').replace(/\/$/, '');
const OUT = process.env.LH_OUT || '/tmp/lighthouse';
const LH = process.env.LH_PKG || 'lighthouse@12.2.1';
// [頁, 裝置]：首頁（手機與桌機各一，首屏最重要）、卡片列表（1,300 張以上，分段渲染）、歌曲、計算中心
const RUNS = [['home', 'mobile'], ['home', 'desktop'], ['cards', 'mobile'], ['songs', 'mobile'], ['calc', 'mobile']]
  .filter(([p]) => !process.env.PAGES || process.env.PAGES.split(',').includes(p));
// 門檻（0～100）：低於就警告。效能看的是 CI 機器上的模擬節流，數字本來就偏低，門檻放寬
const MIN = { performance: 45, accessibility: 90, 'best-practices': 85, seo: 90 };
const CATS = Object.keys(MIN);
const DROP = Number(process.env.LH_DROP) || 5;
let BASELINE = null;
try { if (process.env.LH_BASELINE) BASELINE = JSON.parse(fs.readFileSync(process.env.LH_BASELINE, 'utf8')); } catch (e) {}
const scores = {};

fs.mkdirSync(OUT, { recursive: true });
const rows = [], warns = [];
for (const [page, dev] of RUNS) {
  const url = `${BASE}/app.html?page=${page}`, file = path.join(OUT, `${page}-${dev}.json`);
  const args = ['--yes', LH, url, '--quiet', '--output=json', `--output-path=${file}`, `--only-categories=${CATS.join(',')}`,
    '--chrome-flags=--headless=new --no-sandbox --disable-gpu', '--max-wait-for-load=45000'];
  if (dev === 'desktop') args.push('--preset=desktop');
  if (process.env.VERCEL_BYPASS) args.push('--extra-headers=' + JSON.stringify({ 'x-vercel-protection-bypass': process.env.VERCEL_BYPASS }));
  const t0 = Date.now();
  const r = spawnSync('npx', args, { encoding: 'utf8', timeout: 240000, env: process.env });
  let rep = null;
  try { rep = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {}
  if (!rep || !rep.categories) {
    const why = ((r.stderr || '') + (r.stdout || '')).trim().split('\n').slice(-3).join(' ').slice(0, 200) || ('exit ' + r.status);
    warns.push(`Lighthouse 沒跑成 ${page}（${dev}）：${why}`);
    rows.push([page, dev, ...CATS.map(() => '—'), '—', '—', '—']);
    continue;
  }
  const sc = CATS.map(c => Math.round(((rep.categories[c] || {}).score || 0) * 100));
  const au = k => (rep.audits[k] || {}).numericValue;
  const lcp = au('largest-contentful-paint'), cls = au('cumulative-layout-shift'), tbt = au('total-blocking-time');
  rows.push([page, dev, ...sc, lcp != null ? (lcp / 1000).toFixed(1) + ' s' : '—', cls != null ? cls.toFixed(3) : '—', tbt != null ? Math.round(tbt) + ' ms' : '—']);
  CATS.forEach((c, i) => { if (sc[i] < MIN[c]) warns.push(`${page}（${dev}）${c} ${sc[i]} 分，低於門檻 ${MIN[c]}`); });
  scores[page + '-' + dev] = Object.fromEntries(CATS.map((c, i) => [c, sc[i]]));
  const b = BASELINE && BASELINE[page + '-' + dev];
  if (b) CATS.forEach((c, i) => { if (b[c] != null && b[c] - sc[i] >= DROP) warns.push(`${page}（${dev}）${c} 分數下降：${b[c]} → ${sc[i]}（比 main 低 ${b[c] - sc[i]} 分）`); });
  console.log(`${page}（${dev}）${CATS.map((c, i) => c + ' ' + sc[i]).join('，')}；${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  // 診斷：誰是 LCP、誰造成版面位移、哪幾支腳本吃主執行緒、哪幾項省最多——報告 JSON 在 artifact 裡，這裡先印重點，不用下載也看得到
  try {
    const items = k => (((rep.audits[k] || {}).details || {}).items) || [];
    const sel = n => n ? ((n.selector || '') + (n.nodeLabel ? ' 「' + String(n.nodeLabel).slice(0, 40) + '」' : '')) : '';
    const lcpEl = items('largest-contentful-paint-element')[0];
    const lcpNode = lcpEl && (lcpEl.node || (lcpEl.items && lcpEl.items[0] && lcpEl.items[0].node));
    if (lcpNode) console.log('  LCP 元素：' + sel(lcpNode));
    items('layout-shifts').slice(0, 5).forEach(x => console.log('  位移 ' + (x.score != null ? x.score.toFixed(3) : '?') + '：' + sel(x.node)));
    items('bootup-time').slice(0, 4).forEach(x => console.log('  主執行緒 ' + Math.round(x.total || 0) + ' ms（解析 ' + Math.round(x.scriptParseCompile || 0) + '）：' + String(x.url || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 80)));
    Object.values(rep.audits).filter(a => a.details && a.details.type === 'opportunity' && (a.details.overallSavingsMs || 0) >= 150)
      .sort((a, b) => b.details.overallSavingsMs - a.details.overallSavingsMs).slice(0, 4)
      .forEach(a => console.log('  可省 ' + Math.round(a.details.overallSavingsMs) + ' ms：' + a.id));
  } catch (e) {}
}
const head = ['頁面', '裝置', '效能', '無障礙', '最佳做法', 'SEO', 'LCP', 'CLS', 'TBT'];
const md = ['| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map(r => '| ' + r.join(' | ') + ' |')].join('\n');
console.log('\n' + md);
try { fs.writeFileSync(path.join(OUT, 'scores.json'), JSON.stringify(scores)); } catch (e) {}   // 下一次比較用（main 上的這份存進 Actions 快取）
const sum = '### Lighthouse（' + BASE + '，模擬手機節流；只警告不擋）\n\n' + md + '\n\n門檻：' + CATS.map(c => c + ' ≥ ' + MIN[c]).join('、') + '\n' + (warns.length ? '\n' + warns.map(w => '- ' + w).join('\n') + '\n' : '\n全部在門檻以上。\n');
if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, sum); } catch (e) {} }
for (const w of warns) console.log((process.env.GITHUB_ACTIONS ? '::warning title=Lighthouse::' : 'warn ') + w);
process.exit(0);
