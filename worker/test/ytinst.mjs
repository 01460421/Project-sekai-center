/* 完整版伴奏搜尋（ytinst.js）的回歸測試：假 YouTube API＋node:sqlite。用法：node worker/test/ytinst.mjs */
import { DatabaseSync } from 'node:sqlite';
import { runYtInst, ytInstMap, isoDur, _resetYtInst } from '../src/ytinst.js';
let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x === undefined ? '' : x).slice(0, 400))); if (!c) fail++; };
const sq = new DatabaseSync(':memory:');
const norm = a => a.map(v => (v === undefined ? null : v));
const mk = (sql, args = []) => ({ bind: (...a) => mk(sql, a), first: async () => sq.prepare(sql).get(...norm(args)) ?? null,
  all: async () => ({ results: sq.prepare(sql).all(...norm(args)) }), run: async () => { sq.prepare(sql).run(...norm(args)); return {}; } });
const DB = { prepare: sql => mk(sql) };
_resetYtInst();

ok(isoDur('PT3M1S') === 181 && isoDur('PT1H2S') === 3602 && isoDur('PT45S') === 45, 'ISO 8601 長度');
const KYT = 'export const YT = {\n18:{"m":["MV18aaaaaaa",177]},\n19:{"m":["MV19aaaaaaa",200],"i":["HASINSTaaaa",200]},\n20:{"v":{"0020_01":["V20aaaaaaaa",150]}}\n};\n';
const SI = 'const R = [\n[18,"アスノヨゾラ哨戒班","Orangestar",1],\n[19,"Has Inst","x",1],\n[20,"ロキ","みきとP",1],\n];';
let searches = 0, quotaAfter = 99;
const vids = {
  MV18aaaaaaa: { t: 'アスノヨゾラ哨戒班 MV', d: 'PT2M57S', ch: 'C_ORANGE', e: true },
  A1aaaaaaaaa: { t: '【off vocal】アスノヨゾラ哨戒班', d: 'PT2M58S', ch: 'C_ORANGE', e: true },        // 同頻道、off vocal → 最好
  A2aaaaaaaaa: { t: 'アスノヨゾラ哨戒班 Instrumental', d: 'PT2M57S', ch: 'C_OTHER', e: true },
  A3aaaaaaaaa: { t: 'アスノヨゾラ哨戒班 piano cover', d: 'PT2M57S', ch: 'C_X', e: true },             // 翻奏不要
  A4aaaaaaaaa: { t: 'アスノヨゾラ哨戒班 off vocal', d: 'PT2M10S', ch: 'C_X', e: true },               // 長度差太多
  A5aaaaaaaaa: { t: 'アスノヨゾラ哨戒班 カラオケ', d: 'PT2M57S', ch: 'C_X', e: false },               // 不能嵌入
  R1aaaaaaaaa: { t: 'ロキ 歌ってみた', d: 'PT2M30S', ch: 'C_Y', e: true },
};
const f = async (u) => { u = String(u);
  if (u.endsWith('/data/karaoke-yt.js')) return new Response(KYT); if (u.endsWith('/data/songs-index.js')) return new Response(SI);
  const q = new URL(u).searchParams;
  if (u.includes('/youtube/v3/search')) { searches++; if (searches > quotaAfter) return new Response(JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } }), { status: 403 });
    const ids = q.get('q').startsWith('アスノ') ? ['A1aaaaaaaaa', 'A2aaaaaaaaa', 'A3aaaaaaaaa', 'A4aaaaaaaaa', 'A5aaaaaaaaa'] : ['R1aaaaaaaaa'];
    return new Response(JSON.stringify({ items: ids.map(videoId => ({ id: { videoId } })) })); }
  if (u.includes('/youtube/v3/videos')) return new Response(JSON.stringify({ items: q.get('id').split(',').filter(id => vids[id]).map(id => ({ id, snippet: { title: vids[id].t, channelId: vids[id].ch, channelTitle: vids[id].ch }, contentDetails: { duration: vids[id].d }, status: { embeddable: vids[id].e } })) }));
  throw new Error('unexpected ' + u); };
const env = { DB, YOUTUBE_API_KEY: 'k', SITE_BASE: 'https://site' };
ok((await runYtInst({ DB }, 1, f)).skipped === 'no_key', '沒有金鑰就不跑');
let r = await runYtInst(env, 5, f);
ok(r.done === 2 && r.found === 1 && searches === 2, '已有伴奏的歌不搜；兩首都搜過、找到一首', r);
const map = await ytInstMap(env);
ok(JSON.stringify(map) === JSON.stringify({ 18: ['A1aaaaaaaaa', 178] }), '挑到同頻道的 off vocal；翻奏、長度不對、不能嵌入、歌ってみた都不收', map);
r = await runYtInst(env, 5, f); ok(r.done === 0 && searches === 2, '找過的不重搜（沒找到的 30 天後才再搜）', r);
sq.prepare('DELETE FROM yt_inst').run(); quotaAfter = 2;
r = await runYtInst(env, 5, f); ok(r.quota === true && r.done === 0, '額度用完回 quota（排程會停到隔天）', r);
{ let msg = ''; try { await runYtInst(env, 5, async u => String(u).includes('/data/') ? new Response('<html>502</html>', { status: 502 }) : f(u)); } catch (e) { msg = e.message; }
  ok(msg === 'site_502', '網站清單抓不到（5xx）要報錯，不是當成 0 首待找', msg); }
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
