/* 桌布專區「每天換一張」（wallpaper.js）的回歸測試。上游 master 用假的 get 注入，不連網。用法：node worker/test/wallpaper.mjs */
import { taipeiDate, toMidnight, fnv, eligible, pickDaily, artUrl, handleWallpaper } from '../src/wallpaper.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 300))); if (!c) fail++; };

/* 1. 台北日期與午夜 */
ok(taipeiDate(Date.UTC(2026, 11, 8, 15, 59)) === '2026-12-08', '台北 23:59 還是當天');
ok(taipeiDate(Date.UTC(2026, 11, 8, 16, 0)) === '2026-12-09', '台北 0:00 換日');
ok(toMidnight(Date.UTC(2026, 11, 8, 15, 30)) === 1800, '台北 23:30 到午夜 1800 秒', toMidnight(Date.UTC(2026, 11, 8, 15, 30)));
ok(toMidnight(Date.UTC(2026, 11, 8, 15, 59, 50)) === 60, '最少 60 秒');
ok(fnv('a') === 0xe40c292c, 'FNV-1a 32 位', fnv('a'));

/* 2. 候選與選卡 */
const now = Date.UTC(2026, 11, 9);
const cards = [
  { id: 5, characterId: 1, cardRarityType: 'rarity_4', assetbundleName: 'res001_no005', releaseAt: now - 10 * 86400000, prefix: 'A' },
  { id: 2, characterId: 2, cardRarityType: 'rarity_birthday', assetbundleName: 'res002_no002', releaseAt: now - 86400000, prefix: 'B' },
  { id: 3, characterId: 1, cardRarityType: 'rarity_3', assetbundleName: 'res001_no003', releaseAt: 0 },
  { id: 9, characterId: 1, cardRarityType: 'rarity_4', assetbundleName: 'res001_no009', releaseAt: now + 1e13 },
  { id: 7, characterId: 3, cardRarityType: 'rarity_4', assetbundleName: '', releaseAt: 0 },
  null,
];
const L = eligible(cards, now);
ok(L.map(c => c.id).join() === '2,5', '只要已上線、有素材名的 ★4／生日卡，依 id 排序', L.map(c => c.id));
ok(eligible(cards, now, { srv: 'jp' }).map(c => c.id).join() === '5', '日服：上線未滿 3 天的先不選');
ok(eligible(cards, now, { char: 1 }).map(c => c.id).join() === '5', 'char 只選那位角色');
ok(eligible(null, now).length === 0, '壞資料回空陣列');
const a = pickDaily(L, '2026-12-09'), b = pickDaily(L, '2026-12-09');
ok(a && a === b, '同一天選到同一張');
const seen = new Set(); for (let d = 1; d <= 28; d++) seen.add(pickDaily(L, '2026-02-' + String(d).padStart(2, '0')).id);
ok(seen.size === 2, '一個月內兩張都會輪到', [...seen]);
ok(pickDaily([], '2026-12-09') === null, '沒有候選回 null');
ok(artUrl(cards[0]) === 'https://storage.sekai.best/sekai-jp-assets/character/member/res001_no005/card_after_training.png', '★4 用特訓後');
ok(/card_normal\.png$/.test(artUrl(cards[0], false)), 'tr=0 用特訓前');
ok(/card_normal\.png$/.test(artUrl(cards[1])), '生日卡沒有特訓後，用特訓前');

/* 3. 端點 */
const W = 'https://games.project-sekai-center.com';
let asked = [];
const get = async srv => { asked.push(srv); return cards; };
const call = (path, method = 'GET', g = get) => handleWallpaper(new Request(W + path, { method }), {}, new URL(W + path), g);
let r = await call('/wallpaper/daily.png');
ok(r.status === 302 && /^https:\/\/storage\.sekai\.best\/.+\.png$/.test(r.headers.get('location') || ''), 'daily.png → 302 到原圖', [r.status, r.headers.get('location')]);
ok(/max-age=\d+/.test(r.headers.get('cache-control') || '') && +/max-age=(\d+)/.exec(r.headers.get('cache-control'))[1] <= 3600, '快取最多一小時', r.headers.get('cache-control'));
ok(r.headers.get('access-control-allow-origin') === '*', '允許跨站');
r = await call('/wallpaper/daily');
ok(r.status === 302, '不帶副檔名也可以');
r = await call('/wallpaper/daily.json?srv=jp&char=1');
const j = await r.json();
ok(r.status === 200 && j.id === 5 && j.srv === 'jp' && j.characterId === 1 && j.trained === true && /srv=jp/.test(j.page), 'daily.json 回今天的卡（日服、指定角色）', j);
ok(asked.includes('jp') && asked.includes('tw'), '照 srv 抓對的 master', asked);
r = await call('/wallpaper/daily.json?char=99&tr=0');
const j2 = await r.json();
ok(j2.trained === false && /card_normal/.test(j2.img), 'tr=0 → 特訓前；char 超出範圍當作不指定', j2);
r = await call('/wallpaper/daily.json?char=26');
ok(r.status === 404, '那位角色沒有候選 → 404');
r = await call('/wallpaper/daily.gif');
ok(r.status === 404, '其他路徑 404');
r = await call('/wallpaper/daily.png', 'POST');
ok(r.status === 405, '只收 GET／HEAD');
r = await call('/wallpaper/daily.png', 'OPTIONS');
ok(r.status === 200 && r.headers.get('access-control-allow-methods'), 'OPTIONS 預檢');
r = await call('/wallpaper/daily.png', 'GET', async () => { throw new Error('boom'); });
ok(r.status === 502, '上游壞掉回 502');

console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
