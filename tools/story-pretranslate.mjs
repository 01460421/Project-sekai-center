/* 劇情 AI 翻譯的後台排期：把「日服有、台服目錄還沒有」的劇本一話一話送去 Worker 的 /story/tr 先翻好存起來，
   使用者打開時就直接是快取（不用等）。已經翻過的 Worker 會直接回 cached，不再花錢。
   用法：node tools/story-pretranslate.mjs [每輪上限，預設 25]（GitHub Actions：.github/workflows/story-pretranslate.yml）
   卡片劇情要卡片素材名（台服卡表沒有日服先行的卡），這裡不處理；其他五種都照 js/app.js 的 stPaths() 組路徑。 */
import { readFileSync } from 'node:fs';

const BASE = process.env.STORY_TR_BASE || 'https://games.project-sekai-center.com';
const LIMIT = Math.max(1, +(process.argv[2] || process.env.STORY_TR_LIMIT || 25));
const load = f => { const E = {}; new Function('E', readFileSync(f, 'utf8').replace(/export const (\w+)\s*=/g, 'E.$1=').replace(/^export .*$/gm, ''))(E); return E; };
const tw = load('data/stories-index.js'), jp = load('data/stories-index-jp.js');

const twSid = new Set();
(tw.ST_EVENTS || []).forEach(e => e[4].forEach(x => twSid.add(String(x[2]))));
(tw.ST_UNITS || []).forEach(u => u[1].forEach(c => c[3].forEach(x => twSid.add(String(x[2])))));
(tw.ST_SPECIAL || []).forEach(s => s[3].forEach(x => twSid.add(String(x[2]))));
(tw.ST_TALKS || []).forEach(t => twSid.add(String(t[3] || t[4])));
Object.values(tw.ST_SELF || {}).forEach(v => twSid.add(String(v)));

const paths = [];
const add = (sid, p) => { if (sid && !twSid.has(String(sid))) paths.push(p); };
// 新的先翻：活動由新到舊
(jp.ST_EVENTS || []).slice().sort((a, b) => b[0] - a[0]).forEach(e => e[4].forEach(x => add(x[2], 'event_story/' + e[2] + '/scenario/' + x[2] + '.asset')));
(jp.ST_UNITS || []).forEach(u => u[1].forEach(c => c[3].forEach(x => add(x[2], 'scenario/unitstory/' + c[1] + '/' + x[2] + '.asset'))));
(jp.ST_SPECIAL || []).forEach(s => s[3].forEach(x => add(x[2], 'scenario/special/' + s[2] + '/' + x[2] + '.asset')));
Object.entries(jp.ST_SELF || {}).forEach(([, v]) => add(v, 'scenario/profile/' + v + '.asset'));
(jp.ST_TALKS || []).forEach(t => {
  const g = 'scenario/actionset/group' + Math.floor(t[0] / 100) + '/';
  add(t[3] || t[4], g + (t[3] || t[4]) + '.asset');
  if (t[3] && t[4] && t[4] !== t[3]) add(t[3], g + t[4] + '.asset');
});

let fresh = 0, cached = 0, fail = 0, streak = 0;
console.log('日服先行劇本共 ' + paths.length + ' 話，這輪最多新翻 ' + LIMIT + ' 話');
for (const p of paths) {
  if (fresh >= LIMIT) break;
  try {
    const r = await fetch(BASE + '/story/tr?v=lore2&path=' + encodeURIComponent(p), { signal: AbortSignal.timeout(180000) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.ok) { streak = 0; if (d.cached) cached++; else { fresh++; console.log('翻好', p); } }
    else { fail++; streak++; console.log('失敗', p, r.status, d.error || ''); if (r.status === 429 || d.error === 'no_ai') break; }
  } catch (e) { fail++; streak++; console.log('失敗', p, (e && e.message) || e); }
  if (streak >= 5) { console.log('連續失敗 5 次，這輪先停'); break; }
}
console.log('本輪：新翻 ' + fresh + '、已有快取 ' + cached + '、失敗 ' + fail);
