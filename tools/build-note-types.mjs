#!/usr/bin/env node
/* 重建 data/note-types.js：每首歌各難度的音符種類分布（歌曲詳情的「音符組成」長條用）。

   做法：照 data/songs-index.js 的曲目與難度，抓官方譜面（SUS，跟全模擬譜面預覽同一個素材路徑 music/music_score/{4 位 id}_01/{難度}.txt），
   用站上同一套解析 js/sus.js 的 parseSus＋buildChart 算出判定點，再分五類：
     一般（單點、非關鍵非軌跡非滑鍵）、關鍵（關鍵單點，不含滑鍵）、滑鍵（單點或長條終點帶方向）、軌跡（軌跡單點，不含滑鍵）、長條（起點、中繼、附著與每半拍的隱藏判定點）。
   五類加起來＝Notes 數；跟 songs-index.js 記的官方 Notes 數不同時照樣寫（歌曲詳情只畫比例），但印出來方便查。
   輸出：export const NOTE_TYPES = { id: "一般.關鍵.滑鍵.軌跡.長條|…"（六個難度依 easy…append，用 | 分開，抓不到的難度留空字串）}
   已有的資料會沿用（譜面幾乎不會改），只補新曲與缺的難度；加 --all 全部重抓。抓不到的難度留空，網頁那邊就不畫。
   重跑：node tools/build-note-types.mjs [--all] [--only=master,append,expert] && python3 tools/stamp-assets.py */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'note-types.js');
const D = ['easy', 'normal', 'hard', 'expert', 'master', 'append'];
const BASES = ['https://storage.pjsk.moe/sekai-jp-assets', 'https://storage.sekai.best/sekai-jp-assets'];
const args = process.argv.slice(2);
const ALL = args.includes('--all');
const onlyArg = args.find(a => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice(7).split(',') : D;
const CONC = 16;

/* 套件沒標 type: module，舊版 node 不會把 .js 當 ES 模組：讀成文字再用 data: 網址載入 */
const esm = f => import('data:text/javascript;charset=utf-8,' + encodeURIComponent(readFileSync(path.join(ROOT, f), 'utf8')));
const { parseSus, buildChart } = await esm('js/sus.js');
const { SONGS } = await esm('data/songs-index.js');

let prev = {};
if (existsSync(OUT) && !ALL) {
  const m = readFileSync(OUT, 'utf8').match(/NOTE_TYPES = (\{.*\});/s);
  if (m) prev = JSON.parse(m[1]);
}

function classify(text) {
  const ch = buildChart(parseSus(text));
  const c = [0, 0, 0, 0, 0];
  for (const s of ch.singles) {
    if (s.flick) c[2]++;
    else if (s.trace) c[3]++;
    else if (s.critical) c[1]++;
    else c[0]++;
  }
  for (const o of ch.slides) {
    for (const k of o.conns) {
      if (k.type === 'end' && k.flick) c[2]++;
      else if (k.type === 'start' || k.type === 'end' || k.type === 'tick' || k.type === 'attach') c[4]++;
    }
    c[4] += o.hidden.length;
  }
  return c;
}

async function fetchText(url) {
  for (let t = 0; t < 2; t++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'pjsk-center-build/1.0' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 404 || r.status === 403) return null;
      if (r.ok) { const s = await r.text(); return s.includes('#') ? s : null; }
    } catch (e) { /* 重試一次 */ }
  }
  return null;
}

async function chart(id, diff) {
  const p = '/music/music_score/' + String(id).padStart(4, '0') + '_01/' + diff + '.txt';
  for (const b of BASES) { const s = await fetchText(b + p); if (s) return s; }
  return null;
}

const jobs = [];
const res = {};
for (const s of SONGS) {
  const old = (prev[s.id] || '').split('|');
  res[s.id] = D.map((d, i) => old[i] || '');
  D.forEach((d, i) => { if (s.lv && s.lv[d] && !res[s.id][i] && ONLY.includes(d)) jobs.push([s, d, i]); });
}
console.log('要抓 ' + jobs.length + ' 張譜面');
let done = 0, miss = 0, off = 0;
async function worker() {
  for (;;) {
    const j = jobs.shift(); if (!j) return;
    const [s, d, i] = j;
    const txt = await chart(s.id, d);
    if (!txt) miss++;
    else {
      try {
        const c = classify(txt);
        const tot = c.reduce((a, b) => a + b, 0);
        if (s.nt && s.nt[d] && s.nt[d] !== tot) { off++; console.log('Notes 數不同 #' + s.id + ' ' + d + '：官方 ' + s.nt[d] + '／算出 ' + tot); }
        res[s.id][i] = c.join('.');
      } catch (e) { miss++; }
    }
    if (++done % 200 === 0) console.log(done + ' 張…');
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
const out = {};
for (const id of Object.keys(res).sort((a, b) => a - b)) { const v = res[id].join('|'); if (v.replace(/\|/g, '')) out[id] = v.replace(/\|+$/, ''); }
const n = Object.keys(out).length;
if (n < 300) { console.error('只湊到 ' + n + ' 首，可能抓不到素材，不寫檔'); process.exit(1); }
const text = '// 各難度音符種類分布（由 tools/build-note-types.mjs 產生，勿手改）。歌曲詳情的「音符組成」用。\n' +
  '// NOTE_TYPES[id] = "一般.關鍵.滑鍵.軌跡.長條|…"：依 easy, normal, hard, expert, master, append，用 | 分開；空字串＝沒有資料\n' +
  'export const NOTE_TYPES = ' + JSON.stringify(out) + ';\n';
if (existsSync(OUT) && readFileSync(OUT, 'utf8') === text) console.log('內容無變化（' + n + ' 首）');
else { writeFileSync(OUT, text); console.log('寫入 note-types.js：' + n + ' 首，' + Math.round(text.length / 1024) + ' KB；抓不到 ' + miss + ' 張，Notes 數不同 ' + off + ' 張'); }
