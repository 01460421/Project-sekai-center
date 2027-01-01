// 站上資料檔：網址要每小時換一次，不然節點會一直回舊檔（同一句查詢兩個地方答案不同）
import { readFileSync, readdirSync } from 'node:fs';
import { hourly } from '../src/fresh.js';
import { load, _resetData } from '../src/hi-data.js';
let fail = 0; const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n, c ? '' : x); if (!c) fail++; };
ok('同一小時網址相同，下一小時不同', hourly('https://a/b.js', 0) === hourly('https://a/b.js', 3599999) && hourly('https://a/b.js', 0) !== hourly('https://a/b.js', 3600000));
ok('原本有參數就接在後面', hourly('https://a/b.js?x=1', 0) === 'https://a/b.js?x=1&h=0');
{
  const seen = [], real = Date.now; let now = 1.8e12; Date.now = () => now; globalThis.fetch = async u => { seen.push(String(u)); return new Response('export const A = ' + seen.length + ';'); };
  _resetData(); const a = await load({}, 'data/x.js', 'A'); now += 3.7e6; const b = await load({}, 'data/x.js', 'A'); Date.now = real;
  ok('一小時後抓新網址、拿到新資料', a.A === 1 && b.A === 2 && seen.length === 2 && seen[0] !== seen[1] && seen.every(u => /\/data\/x\.js\?h=\d+$/.test(u)), seen);
}
{
  const dir = new URL('../src/', import.meta.url), bad = readdirSync(dir).filter(f => f.endsWith('.js')).flatMap(f => readFileSync(new URL(f, dir), 'utf8').split('\n').filter(l => /fetch(?:Impl)?\((?!hourly)[^{]*(?:\/data\/|GACHA_URL|EVINFO_URL)/.test(l)).map(l => f + '：' + l.trim().slice(0, 90)));
  ok('後端抓站上資料檔都帶小時', !bad.length, bad);
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過'); process.exit(fail ? 1 : 0);
