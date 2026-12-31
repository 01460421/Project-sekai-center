/**
 * 逐局活動P 追蹤器（Cloudflare Worker + Durable Object）
 *
 * 為什麼是 Durable Object alarm 而不是 Cron Trigger：
 *   Cron 的表達式最小粒度是「分鐘」，做不到 15 秒。setAlarm() 吃的是距 epoch 的
 *   絕對毫秒數，setAlarm(Date.now()+15000) 完全合法——這是 Cloudflare 上官方唯一
 *   支援的 sub-minute 排程方式。
 *
 * 為什麼是 15 秒：
 *   一場協力最短約 150 秒（曲長＋結算＋房間），15 秒間隔絕不會把兩局併成一筆，
 *   時間戳誤差 ±15 秒。再密只是多打人家的 API，換不到更多資訊。
 *
 * 為什麼要看門狗：
 *   alarm 有 at-least-once 保證，但 handler 拋錯只會用指數退避重試 6 次；
 *   若遇上來源站較長的故障，重試耗盡後這條 alarm 鏈就永久斷掉、靜悄悄不再跑。
 *   所以另外掛一個每分鐘的 Cron Trigger，只做「沒排程就補排」這一件事。
 */

import { runWeeklyDigest } from './weekly.js';
import { handleAnnPublic } from './ann.js';
import { handlePubPublic } from './pub.js';
import { handleTr } from './tr.js';
import { goodBody, staleSave, staleLoad } from './stale.js';
import { handleAuth, currentUser } from './auth.js';
import { corsHeaders, allowOrigin } from './cors.js';
import { handleAccounts } from './accounts.js';
import { handleCar } from './car.js';
import { handleCarLink } from './carlink.js';
import { handleBotAdmin } from './botadmin.js';
import { handleApi } from './api.js';
import { handleAdmin } from './admin.js';
import { runWatches } from './watch.js';
import { flushMail, mailTransport } from './mail.js';
import { handleMailPublic } from './mailprefs.js';
import { flushPush, pushEnabled } from './push.js';
import { handleCal } from './cal.js';
import { handleWallpaper } from './wallpaper.js';
import { handleHaruki, handleHarukiBot, harukiLive } from './haruki.js';
import { dueTasks, finishTask, addEvent, claimTask, reclaimStaleTasks, promotePending } from './db.js';
import { runApplyReview } from './review.js';
import { handleTelemetry, teleMaintain, stateGet, stateSet } from './telemetry.js';
import { cfSync } from './traffic.js';
import { vercelSync } from './vercel.js';
import { handleTeleWeekly } from './teleweekly.js';
import { handleContrib } from './contrib.js';
import { handleStoryTr } from './story.js';
import { handleLyrics, handleAsr, handleAlign, handleAsrList, handleLyricsFix, handleParts } from './lyrics.js';
import { injectSecrets } from './secrets.js';
import { runAsrJob } from './asrjob.js';
import { handleSurvey } from './survey.js';
import { handleReport } from './report.js';
import { handleRate } from './rate.js';
import { handleSupportBot } from './supportbot.js';
import { handleYtInst, runYtInst } from './ytinst.js';
import { checkPipeline, pipelineStatus } from './pipeline.js';
import { handleHi, hiMaintain } from './hi.js';
import { handleNekoAi } from './nekoai.js';
export { HiChat } from './hi.js';   // hi 聊天頁：每個對話一個 Durable Object，見 hi.js
export { NekoAi } from './nekoai.js';   // 小幫手設定頁的智能助手：每次問答一個 Durable Object，見 nekoai.js
export { AiRelay } from './relay.js';   // AI 中繼（Durable Object，固定在美國西岸），見 relay.js

const API = 'https://api.hisekai.org/tw/event/live/top100';
const TOP_N = 100;   // API 就是回前 100 名,全收
const TICK_MS = 15_000;
const UA = 'project-sekai-center/1.0 (+https://project-sekai-center.vercel.app) per-game-tracker';
const GAP_FACTOR = 3;          // 超過 3 個週期沒成功 → 記一段缺口
/* 榜線快照：GitHub Actions 的排程實測 4～5 小時才跑一次（每次只取樣 55 分鐘），中間的空檔就是缺資料。
   追蹤器本來就每 15 秒醒一次，所以順便每 5 分鐘記一筆榜線段位＋前百＋WL 各章，存在 DO 的 SQL；
   網站與 tools/record-border.py 再用 /snaps?ev=&since= 把空檔補進 data/history。 */
const SNAP_MS = 5 * 60_000;
const SNAP_KEEP_S = 45 * 86400;  // 留 45 天，夠 record-border.py 補回 git 了
/* 換期那一刻 API 可能已經換成新期數、前百卻還是上一期的（2026-10-31 台服 #184 開跑第 1 秒：第 1 名 1.5 億）。
   開跑 t 小時的第 1 名不可能超過 STALE_BASE ＋ t × STALE_PER_H（實際最快約每小時 250 萬），超過就當過期資料整輪略過。 */
const STALE_BASE = 3_000_000;
const STALE_PER_H = 8_000_000;
const BORDER_API = 'https://api.hisekai.org/tw/event/live/border';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, OPTIONS',
};

/** 19 位 uid 超過 IEEE754 安全整數，JSON.parse 前先把它們轉成字串（站上踩過的老雷）。 */
function parseSafe(text) {
  return JSON.parse(text.replace(/([[:,]\s*)(\d{16,})/g, '$1"$2"'));
}

async function fetchHisekaiTop100() {
  const r = await fetch(API, {
    headers: { 'user-agent': UA, 'accept-encoding': 'br, gzip' },
    cf: { cacheTtl: 0, cacheEverything: false },   // 這支要的是「此刻」，不能吃快取
    /* 以前沒有逾時：HiSekai 接了連線卻不回時整個 alarm 卡住，Haruki 備援輪不到、下一棒也被拖住。
       10 秒比一個週期短，留時間給備援。 */
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = parseSafe(await r.text());
  // 200 但內容是 null／陣列／字串：當失敗換備援，不然後面讀欄位會直接拋錯
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('bad body');
  return d;
}
/* HiSekai 失敗就改讀 Haruki（已轉成同樣的形狀）；兩邊都失敗才算這一輪失敗。
   回傳 [資料, 來源]，來源寫進 /status 方便看目前吃哪一家。 */
async function fetchTop100(env) {
  try { return [await fetchHisekaiTop100(), 'hisekai']; }
  catch (e) {
    try { return [await harukiLive(env, 'top100'), 'haruki']; }
    catch (e2) { throw new Error(String(e) + '；Haruki 備援：' + String(e2)); }
  }
}

export class GameTracker {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS games (
        ev INTEGER NOT NULL, uidx INTEGER NOT NULL, t INTEGER NOT NULL,
        delta INTEGER NOT NULL, rank INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS games_ev_t ON games(ev, t);
      CREATE INDEX IF NOT EXISTS games_ev_uidx ON games(ev, uidx);
      CREATE TABLE IF NOT EXISTS users (
        ev INTEGER NOT NULL, uidx INTEGER NOT NULL, uid TEXT NOT NULL,
        name TEXT, PRIMARY KEY (ev, uidx)
      );
      CREATE TABLE IF NOT EXISTS gaps (
        ev INTEGER NOT NULL, fromT INTEGER NOT NULL, toT INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS snaps (
        ev INTEGER NOT NULL, ts INTEGER NOT NULL, rows TEXT NOT NULL, tops TEXT, wl TEXT,
        PRIMARY KEY (ev, ts)
      );
    `);
  }

  get(k, d = null) {
    const r = [...this.sql.exec('SELECT v FROM state WHERE k = ?', k)];
    return r.length ? JSON.parse(r[0].v) : d;
  }

  put(k, v) {
    this.sql.exec('INSERT OR REPLACE INTO state (k, v) VALUES (?, ?)', k, JSON.stringify(v));
  }

  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });

    // 看門狗與手動啟動都走這裡：沒排程就補排
    if (p === '/ensure') {
      const cur = await this.ctx.storage.getAlarm();
      if (cur === null) {
        await this.ctx.storage.setAlarm(Date.now() + 1000);
        return this.json({ ok: true, action: 'rearmed' });
      }
      return this.json({ ok: true, action: 'already-armed', nextAlarm: cur });
    }

    if (p === '/stop') {                       // 需要時可以手動停（維護用）
      await this.ctx.storage.deleteAlarm();
      return this.json({ ok: true, action: 'stopped' });
    }

    if (p === '/status') {
      const ev = this.get('event');
      const n = [...this.sql.exec('SELECT COUNT(*) AS n FROM games')][0].n;
      return this.json({
        event: ev,
        games: n,
        users: [...this.sql.exec('SELECT COUNT(*) AS n FROM users')][0].n,
        gaps: [...this.sql.exec('SELECT COUNT(*) AS n FROM gaps')][0].n,
        lastOk: this.get('lastOk'),
        fails: this.get('fails', 0),
        src: this.get('src', 'hisekai'),
        nextAlarm: await this.ctx.storage.getAlarm(),
        topN: TOP_N, intervalMs: TICK_MS,
        snaps: [...this.sql.exec('SELECT COUNT(*) AS n FROM snaps')][0].n,
        lastSnap: this.get('lastSnap'), snapError: this.get('snapError'),
      });
    }

    // 前端：某一期的所有局（可用 since 增量拉、uidx 只拉單一玩家）
    if (p === '/games') {
      const ev = Number(url.searchParams.get('ev') || (this.get('event') || {}).id || 0);
      const since = Number(url.searchParams.get('since') || 0);
      // 前端手上只有 uid（19 位字串），讓它直接用 uid 查，不必先抓一次對照表
      let uidx = url.searchParams.get('uidx');
      const uid = url.searchParams.get('uid');
      if (uidx === null && uid) {
        const hit = [...this.sql.exec('SELECT uidx FROM users WHERE ev = ? AND uid = ?', ev, uid)];
        uidx = hit.length ? String(hit[0].uidx) : '-1';   // 查無此人 → 回空集合而不是全部
      }
      const rows = uidx === null
        ? [...this.sql.exec('SELECT uidx,t,delta,rank FROM games WHERE ev = ? AND t >= ? AND delta > 0 ORDER BY t', ev, since)]
        : [...this.sql.exec('SELECT uidx,t,delta,rank FROM games WHERE ev = ? AND uidx = ? AND t >= ? AND delta > 0 ORDER BY t', ev, Number(uidx), since)];
      // delta > 0：舊版會把換期瞬間的過期分數當基準，記下「-1310 萬」這種局；分數只會增加，負的一律不給
      return this.json({
        ev,
        // 精簡成陣列，1.6MB 級別的資料不該用物件鍵名把體積灌大
        games: rows.map(r => [r.uidx, r.t, r.delta, r.rank]),
        users: [...this.sql.exec('SELECT uidx,uid,name FROM users WHERE ev = ? ORDER BY uidx', ev)]
          .map(r => [r.uidx, r.uid, r.name]),
        gaps: [...this.sql.exec('SELECT fromT,toT FROM gaps WHERE ev = ? ORDER BY fromT', ev)]
          .map(r => [r.fromT, r.toT]),
        event: this.get('event'),
      });
    }

    /* 榜線快照：since（unix 秒）之後的每一筆。lite=1 不帶前百的玩家 ID（網站畫曲線用不到，體積小很多）。
       回傳 { ev, meta, snaps: [[秒, [[名次,分數]…], [[分數,uid]…] 或 [分數…], [[章,角色,開始,結算,[[名次,分數]…]]…]]…] } */
    if (p === '/snaps') {
      const ev = Number(url.searchParams.get('ev') || (this.get('event') || {}).id || 0);
      const since = Number(url.searchParams.get('since') || 0);
      const lite = url.searchParams.get('lite') === '1';
      let rows = [...this.sql.exec('SELECT ts, rows, tops, wl FROM snaps WHERE ev = ? AND ts > ? ORDER BY ts LIMIT 4000', ev, since)];
      // 第 1 名只會增加：比之後任何一筆還高的是換期瞬間的上一期資料（寫入時也會刪，這裡防還沒刪到的）
      let lo = Infinity;
      rows = rows.reverse().filter(r => {
        const m = /^\[\[(-?\d+)/.exec(r.tops || ''), v = m ? Number(m[1]) : NaN;
        if (!Number.isFinite(v)) return true;
        if (v > lo) return false;
        lo = v; return true;
      }).reverse();
      const snaps = rows.map(r => {
        const tops = JSON.parse(r.tops || '[]');
        return [r.ts, JSON.parse(r.rows), lite ? tops.map(t => t[0]) : tops, JSON.parse(r.wl || '[]')];
      });
      return new Response(JSON.stringify({ ev, meta: this.get('snapMeta:' + ev), snaps }), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60', ...CORS },
      });
    }

    return new Response('not found', { status: 404, headers: CORS });
  }

  /* 每 5 分鐘一筆榜線快照（alarm 裡呼叫；top 是這一輪剛抓到的前百）。段位端點壞掉時跟 record-border.py 一樣，
     只用前百第 100 名當 T100。任何錯誤都只記在 state，不影響逐局追蹤。 */
  async snapshot(ev, top, now) {
    if (now - (this.get('lastSnap', 0) || 0) < SNAP_MS - 5000) return;
    this.put('lastSnap', now);
    let brd = null;
    try {
      const r = await fetch(BORDER_API, { headers: { 'user-agent': UA, accept: 'application/json' }, cf: { cacheTtl: 0, cacheEverything: false }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      brd = parseSafe(await r.text());
    } catch (e) {
      try { brd = await harukiLive(this.env, 'border'); } catch (e2) { brd = null; }
    }
    const pair = r => [Number(r.rank), r.score == null ? null : Number(r.score)];
    let rows = ((brd && brd.player_border_rankings) || []).filter(r => r && r.rank != null).map(pair);
    const tops = (top.player_top_100_rankings || []).filter(t => t && t.rank != null).sort((a, b) => a.rank - b.rank)
      .map(t => [t.score, String((t.last_player_info && t.last_player_info.profile && t.last_player_info.profile.id) || t.userId || t.user_id || '')]);
    if (!rows.length) { const t100 = (top.player_top_100_rankings || []).find(t => t && t.rank === 100); if (t100) rows = [[100, t100.score]]; }
    if (!rows.length && !tops.length) return;
    const wl = ((brd && brd.world_link_border_rankings) || []).map(c => {
      const pb = (c.player_border_rankings || c.player_borders || []).filter(r => r && r.rank != null).map(pair);
      return pb.length ? [c.chapter, c.character, c.start_at || '', c.aggregate_at || c.ranking_announce_at || c.closed_at || '', pb] : null;
    }).filter(Boolean);
    if (!this.get('snapMeta:' + ev.id)) {
      const m = brd || top;
      this.put('snapMeta:' + ev.id, { name: m.name || ev.name || '', startAt: m.start_at || '', aggregateAt: m.aggregate_at || m.closed_at || '' });
    }
    const ts = Math.floor(now / 1000);
    this.sql.exec('INSERT OR REPLACE INTO snaps (ev, ts, rows, tops, wl) VALUES (?, ?, ?, ?, ?)',
      ev.id, ts, JSON.stringify(rows), JSON.stringify(tops), wl.length ? JSON.stringify(wl) : null);
    // 同一期第 1 名只會增加：比這筆還高的舊快照是換期瞬間抓到的上一期前百，刪掉
    if (tops.length && tops[0][0] != null) {
      this.sql.exec("DELETE FROM snaps WHERE ev = ? AND ts < ? AND json_extract(tops, '$[0][0]') > ?", ev.id, ts, Number(tops[0][0]));
    }
    this.sql.exec('DELETE FROM snaps WHERE ts < ?', ts - SNAP_KEEP_S);
  }

  json(o) {
    return new Response(JSON.stringify(o), {
      headers: { 'content-type': 'application/json; charset=utf-8', ...CORS },
    });
  }

  /** 每 15 秒跑一次：抓一輪、差分、寫入，然後把下一次排好。 */
  async alarm() {
    // 先把下一棒排好再做事——這樣即使本輪拋錯，鏈也不會斷
    await this.ctx.storage.setAlarm(Date.now() + TICK_MS);
    /* 本輪任何沒料到的錯（上游形狀不對、SQL 寫入失敗）都吞在這裡、記到 /status：
       以前直接拋出去，alarm 改走指數退避重試，重試耗盡就只剩每分鐘的看門狗救。 */
    try { await this.tick(); }
    catch (e) {
      try { this.put('lastError', { at: Date.now(), msg: String((e && e.message) || e).slice(0, 200) }); } catch (e2) {}
    }
  }

  async tick() {
    let d, srcKey;
    try {
      let src;
      [d, src] = await fetchTop100(this.env);
      this.put('fails', 0);
      this.put('src', src);
      // Haruki 備援底下還有三個來源（Event Tracker／Moesekai／公開 API），一起記進來才分得出換了哪一家
      srcKey = src === 'haruki' ? 'haruki:' + (d.via || d.source || '') : src;
    } catch (e) {
      // 失敗退避：不改排程間隔（下一棒已排），只記錄失敗次數供 /status 觀察
      const fails = (this.get('fails', 0) || 0) + 1;
      this.put('fails', fails);
      this.put('lastError', { at: Date.now(), msg: String(e) });
      return;
    }

    const startAt = Date.parse(d.start_at ?? d.startAt);
    const endAt = Date.parse(d.aggregate_at ?? d.closed_at ?? d.aggregateAt);
    const now = Date.now();

    // 非活動期間就把 alarm 停掉，交給每分鐘的看門狗在活動開始後重新喚醒。
    // 不必空轉打人家的 API。
    if (!Number.isFinite(startAt) || now < startAt || now > endAt) {
      await this.ctx.storage.deleteAlarm();
      this.put('idle', { at: now, reason: 'no-live-event' });
      return;
    }

    const top1 = Math.max(0, ...(d.player_top_100_rankings || []).map(r => Number(r && r.score) || 0));
    if (top1 > STALE_BASE + (now - startAt) / 3600_000 * STALE_PER_H) {
      this.put('stale', { at: now, ev: d.id, top1 });   // 不當基準、不寫快照，下一輪再抓
      return;
    }

    const ev = { id: d.id, name: d.name, startAt, aggregateAt: endAt };
    const prevEv = this.get('event');
    const srcWas = this.get('srcKey');
    if (srcWas !== srcKey) this.put('srcKey', srcKey);
    if (!prevEv || prevEv.id !== ev.id) {
      this.put('event', ev);
      this.put('prev', {});          // 換期：基準重來，第一輪不算增量
    } else if (srcWas && srcWas !== srcKey) {
      /* 換來源：基準重來。各家的新舊程度不同（Moesekai 有 15 秒快取），來回切換時較舊的那家會把基準拉低，
         切回來同一局就被記第二次；Event Tracker 的玩家 ID 又是每期匿名的，跟 HiSekai 的對不上。 */
      this.put('prev', {});
    }

    const t = Math.floor((now - startAt) / 1000);
    const lastOk = this.get('lastOk');
    if (lastOk && now - lastOk > TICK_MS * GAP_FACTOR) {
      // 中斷過久：這段的增量會是多局合併，記成缺口讓前端誠實標示
      this.sql.exec('INSERT INTO gaps (ev, fromT, toT) VALUES (?, ?, ?)',
        ev.id, Math.floor((lastOk - startAt) / 1000), t);
    }

    // 上一輪分數放在 SQL（DO 可能被驅逐，記憶體留不住）
    const prev = this.get('prev', {}) || {};
    const idxMap = new Map(
      [...this.sql.exec('SELECT uidx, uid FROM users WHERE ev = ?', ev.id)].map(r => [r.uid, r.uidx]));
    let nextIdx = idxMap.size;
    const cur = {};

    for (const r of (d.player_top_100_rankings || []).slice(0, TOP_N)) {
      /* uid 一律當字串：users.uid 是 TEXT，不到 16 位的 ID parseSafe 不會轉字串，
         數字去查 idxMap 永遠查不到，每 15 秒就多插一列 users。分數不是數字的列不當基準（null 會讓下一輪整個分數被記成一局）。 */
      const uid = r && String(r.last_player_info?.profile?.id ?? '');
      const score = r && r.score != null ? Number(r.score) : NaN;
      if (!uid || !Number.isFinite(score)) continue;
      cur[uid] = score;
      let ui = idxMap.get(uid);
      if (ui === undefined) {
        ui = nextIdx++;
        idxMap.set(uid, ui);
        this.sql.exec('INSERT OR REPLACE INTO users (ev, uidx, uid, name) VALUES (?, ?, ?, ?)',
          ev.id, ui, uid, r.name ?? null);
      }
      const old = prev[uid];
      // 第一輪、或玩家剛進榜：沒有基準值，這筆不能當成一局。
      // 同一期分數只會增加；變少代表上一輪是過期資料（換期瞬間），不算一局，直接換基準
      if (old !== undefined && score > old) {
        this.sql.exec('INSERT INTO games (ev, uidx, t, delta, rank) VALUES (?, ?, ?, ?, ?)',
          ev.id, ui, t, score - old, Number(r.rank) || 0);
      }
    }

    this.put('prev', cur);
    this.put('lastOk', now);

    try { await this.snapshot(ev, d, now); }
    catch (e) { this.put('snapError', { at: now, msg: String((e && e.message) || e).slice(0, 200) }); }
  }
}

const PROXY_OK = /^\/proxy\/hisekai\/(event\/[A-Za-z0-9_\/-]{1,80}|user\/\d{15,20}\/profile)$/;
async function proxyHisekai(req, url, ctx) {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'GET') return new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: { ...CORS, 'content-type': 'application/json' } });
  if (!PROXY_OK.test(url.pathname)) return new Response(JSON.stringify({ error: 'not_allowed' }), { status: 403, headers: { ...CORS, 'content-type': 'application/json' } });
  /* 查詢字串整個不轉送、也不進快取鍵：網站打的這幾條路徑都不帶參數，以前原樣接上去，
     任何人加亂數參數就能每次繞過 30 秒邊緣快取直打 HiSekai，還各存一份「最後好資料」。 */
  url = new URL(url.pathname, url.origin);
  const upstream = 'https://api.hisekai.org/tw/' + url.pathname.slice('/proxy/hisekai/'.length);
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  const h = new Headers(CORS);
  h.set('content-type', 'application/json; charset=utf-8');
  let up = null, why = '', text = null;
  try {
    up = await fetch(upstream, { headers: { 'user-agent': 'pjsk-center/1.0 (+https://project-sekai-center.com)', accept: 'application/json' },
      cf: { cacheTtl: 30, cacheEverything: true }, signal: AbortSignal.timeout(15000) });
    // 本體也在 try 裡讀：傳到一半逾時或斷線以前會直接變 500，輪不到下面的「最後一份好資料」
    if (up.ok) text = await up.text();
  } catch (e) {
    why = String((e && e.message) || e).slice(0, 120);
  }
  if (up && up.ok && text != null) {
    if (goodBody(text)) {
      // 存一份「最後一份好資料」（stale.js）：HiSekai 之後掛掉時改回這份
      const save = staleSave(cache, url, text);
      if (ctx && ctx.waitUntil) ctx.waitUntil(save); else await save;
      h.set('cache-control', 'public, max-age=30');
      return new Response(text, { status: 200, headers: h });
    }
    why = 'bad_body';
  } else if (up && !up.ok) {
    why = 'HTTP ' + up.status;
  }
  // 上游連不上、回錯誤、或內容不對 → 最後一份好資料（帶 _stale_at）；沒有才回錯誤，前端會再換 Haruki 備援
  const old = await staleLoad(cache, url);
  if (old) {
    h.set('cache-control', 'public, max-age=15');
    h.set('x-pjsk-stale', String(old.at));
    h.set('access-control-expose-headers', 'x-pjsk-stale');
    return new Response(old.text, { status: 200, headers: h });
  }
  return new Response(JSON.stringify({ error: 'upstream', message: why }), { status: up && up.status >= 400 ? up.status : 502, headers: h });
}

/* 路由分派。本體原本直接寫在 fetch() 裡；搬出來是為了讓 fetch() 能用一個 try/catch 包住全部（見下面）。 */
async function dispatch(req, env, ctx) {
  await injectSecrets(env);   // 後台設定的金鑰（Cloudflare 沒設的才補），見 secrets.js
  const url = new URL(req.url);
  const p = url.pathname;

  /* 帳號與 API 走 D1，跟逐局追蹤的 DO 無關，所以要在轉給 DO 之前先攔下來。
     這些路由自己處理 CORS（要帶 cookie，Allow-Origin 不能用萬用字元），
     所以不要套用下面那組給 /games 用的寬鬆 CORS。 */
  if (p.startsWith('/auth/')) {
    // 帳密與 QQ 綁定回 JSON（前端 fetch 呼叫）,OAuth 那幾支回 HTML 跳轉頁,分開兩個模組
    /* OAuth 那幾支是瀏覽器整頁導過來的：D1 出錯時回一頁看得懂的 HTML，而不是平台錯誤頁或一段 JSON。
       handleAccounts 自己有 catch（回 JSON），會走到這裡的是 handleAuth。 */
    let r;
    try {
      r = (await handleAccounts(req, env, url)) || (await handleAuth(req, env, url));
    } catch (e) {
      console.error('auth', e && (e.stack || e.message) || e);
      return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        + '<title>登入暫時無法使用</title><p>登入服務暫時發生錯誤，請稍後再試一次。</p>',
        { status: 500, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (r) return r;
  }
  /* 車隊個人連結（QQ /sch 發的專屬網址 → /sch.html）：不用站內登入，身分來自機器人簽的 token（carlink.js） */
  if (p === '/car/link' || p.startsWith('/car/link/')) return handleCarLink(req, env, url);
  /* 私車排班頁：/car/api/* 代理到菜根機器人（加簽章）,/car/qqbind 收機器人回呼。 */
  if (p.startsWith('/car/')) {
    const r = await handleCar(req, env, url);
    if (r) return r;
  }
  /* 匿名使用統計與前端錯誤回報：不帶 cookie、text/plain、只收本站 Origin（telemetry.js） */
  if (p === '/t' || p === '/t/vitals' || p === '/t/total' || p === '/t/ping') return handleTelemetry(req, env, url);   // /t/total：開站以來累積瀏覽（頁尾）   // /t/vitals：公開的 Web Vitals 彙總（說明頁）
  /* 錯誤週報：/t 收到的前端錯誤正規化後分組（管理員登入或 x-weekly-token 機器金鑰，見 teleweekly.js） */
  if (p === '/tele/weekly') return handleTeleWeekly(req, env, url, () => currentUser(req, env));
  /* 玩家榜線回報（群眾榜線）：POST 收一筆、GET 給這一期每個人最新的點（contrib.js） */
  if (p === '/contrib') return handleContrib(req, env, url);
  /* 通知信裡的免登入連結：確認信箱、一鍵取消 Email 通知（含 Gmail 的 List-Unsubscribe-Post，見 mailprefs.js） */
  if (p === '/mail/verify' || p === '/mail/unsub') return handleMailPublic(req, env, url);
  /* 練歌房：歌詞的繁中翻譯＋羅馬拼音（LRCLIB 的歌詞 id → AI 翻一次、存 D1，見 lyrics.js） */
  if (p === '/lyrics/tr') return handleLyrics(req, env, url);
  /* 劇情閱讀器：台服還沒有的劇情，日文劇本 AI 翻成繁中（劇本路徑 → 抓日文原文 → 翻一次、存 D1，見 story.js） */
  if (p === '/story/tr') return handleStoryTr(req, env, url);
  /* 練歌房：LRCLIB 沒有歌詞的歌，AI 聽遊戲版音檔辨識歌詞＋時間軸（見 lyrics.js 的 handleAsr） */
  if (p === '/lyrics/asr') return handleAsr(req, env, url);
  /* 首頁的二選一問卷：匿名收答案（survey.js） */
  if (p === '/survey') return handleSurvey(req, env);
  /* 站內公告：公開、只讀、邊緣快取 60 秒；前端依伺服器與語言篩選（ann.js） */
  if (p === '/ann') return handleAnnPublic(req, env);
  /* 公開個人頁：本人按「公開」才有的快照（持卡、B30、推角），見 pub.js */
  if (p.startsWith('/u/')) return handlePubPublic(req, env, url);
  /* 英日介面的「翻譯這段」：翻不到的整段中文（台服遊戲文字）按了才交給 AI 翻，結果存 D1、有速率限制（tr.js） */
  if (p === '/tr') return handleTr(req, env);
  /* 站內「回報問題」：POST 收一筆（匿名、IP 只存雜湊、限流）；/report/list、/report/<id> 是管理員看的（report.js） */
  if (p === '/report' || p.startsWith('/report/')) return handleReport(req, env, url, () => currentUser(req, env));
  /* 全站滿意度評分：POST 收一筆（匿名、cid／IP 只存雜湊、限流、30 天內以新的為準）；/rate/stats 是管理員看的統計（rate.js） */
  if (p === '/rate' || p.startsWith('/rate/')) return handleRate(req, env, url, () => currentUser(req, env));
  /* hi：獨立的 AI 聊天頁（對話、檔案、串流回答），見 hi.js */
  if (p.startsWith('/hi/')) return handleHi(req, env, url, () => currentUser(req, env));
  /* 小幫手設定頁的智能助手，見 nekoai.js */
  if (p === '/nekoai') return handleNekoAi(req, env, url, () => currentUser(req, env));
  /* 練歌房：已經辨識好的清單（只有音檔名／影片 id，給「已辨識」篩選用） */
  if (p === '/lyrics/asr-list') return handleAsrList(req, env);
  /* 練歌房：完整版伴奏影片（YouTube Data API 搜到的，見 ytinst.js） */
  if (p === '/lyrics/yt-inst') return handleYtInst(req, env);
  /* 練歌房：完整版歌詞自動對齊到遊戲版（AI 聽音檔找出唱了哪幾行、各從幾秒開始） */
  if (p === '/lyrics/align') return handleAlign(req, env, url);
  /* 練歌房：對唱分部（AI 依演唱者清單標每句是誰唱的；peek=1 只查快取，見 lyrics.js 的 handleParts） */
  if (p === '/lyrics/parts') return handleParts(req, env, url);
  /* 練歌房：手動修正 AI 歌詞（只改字／改字後自動對齊）；管理員直接套用，其他人送審（見 lyrics.js 的 handleLyricsFix） */
  if (p === '/lyrics/fix' || p === '/lyrics/fix/review' || p === '/lyrics/fix/mine') return handleLyricsFix(req, env, url);
  /* 系統狀態（公開、只讀）：資料管線最近一次檢查 + 逐局追蹤器自己的狀態。給網站的「系統狀態」頁。 */
  if (p === '/ops/status') {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    let tracker = null;
    try {
      const stub = env.TRACKER.get(env.TRACKER.idFromName('main'));
      tracker = await (await stub.fetch(new Request('https://do/status'))).json();
    } catch (e) { console.error('ops tracker', e && e.message); tracker = { error: '暫時讀不到' }; }   // 這頁是公開的：原文只進 log
    const pipe = env.DB ? await pipelineStatus(env).catch(e => { console.error('ops pipeline', e && e.message); return { error: '暫時讀不到', items: [] }; }) : { items: [] };
    return new Response(JSON.stringify({ now: Date.now(), pipeline: pipe, tracker }), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=120', ...CORS },
    });
  }
  /* 前端排名 API 的代理：直連 api.hisekai.org 被 CORS 或網路擋下時，先走這裡再退到公共代理。
     只放行固定幾條路徑、只讀、邊緣快取 30 秒，不帶 cookie。 */
  if (p.startsWith('/proxy/hisekai/')) return proxyHisekai(req, url, ctx);
  /* Haruki：HiSekai 的備援排名（轉成同樣的形狀）與 OAuth 設定。公開、只讀、邊緣快取 30 秒。 */
  if (p.startsWith('/haruki/')) return handleHaruki(req, env, url);
  /* 行事曆訂閱源：公開、只讀、邊緣快取一小時 */
  if (p.startsWith('/cal/')) return handleCal(req, env, url);
  /* 桌布專區「每天換一張」：今天的卡面原圖（302）與 JSON，公開、只讀、快取到台北午夜（見 wallpaper.js） */
  if (p.startsWith('/wallpaper/')) return handleWallpaper(req, env, url);
  /* 機器人管理（/me/account/botadm 頁）：登入、跨站、限流、稽核都在 botadmin.js 裡；必須排在 /api/* 之前 */
  if (p.startsWith('/api/botadmin/')) return handleBotAdmin(req, env, url);
  /* 菜根機器人讀玩家授權過的 Haruki 存檔：橋接簽章，不看 cookie */
  if (p.startsWith('/api/bot/haruki/')) return handleHarukiBot(req, env, url);
  /* 每日客服排程：讀客服留言、回覆（只認 x-support-token 金鑰，不看 cookie），見 supportbot.js */
  if (p === '/api/bot/support' || p === '/api/bot/support/reply') return handleSupportBot(req, env, url);
  if (p.startsWith('/api/') || p === '/api') {
    const user = await currentUser(req, env);
    const r = await handleApi(req, env, url, user);
    if (r) return r;
  }
  if (p.startsWith('/admin')) {
    const user = await currentUser(req, env);
    const r = await handleAdmin(req, env, url, user);
    if (r) return r;
  }

  /* /stop 會直接刪掉 alarm,等於把逐局追蹤整個停掉;/ensure 則會把它重新排起來。
     這兩個是維護用的控制面,不該對外開放 —— cron 是透過 DO stub 直接呼叫,
     不經過這裡,所以擋掉外部 HTTP 不影響看門狗。 */
  if (p === '/stop' || p === '/ensure') {
    const user = await currentUser(req, env);
    if (!user || !user.is_admin) {
      return new Response(JSON.stringify({ error: 'not_admin' }), {
        status: 403, headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
  }

  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  // 單例：整個追蹤器只有一個 DO 實例
  const stub = env.TRACKER.get(env.TRACKER.idFromName('main'));
  return stub.fetch(new Request(new URL(url.pathname + url.search, 'https://do'), req));
}

/* 分派時漏接的例外的最後一道。沒有這層的話任何一支 handler 拋錯都會變成 Cloudflare 的錯誤頁，
   上面沒有 CORS 標頭，瀏覽器只會報「連不上」，前端分不出是斷線還是伺服器壞了。
   帶 cookie 的路由（/api、/admin、/auth、/car、/hi）與本站來源的請求照 cors.js 的規則回具體來源
   （帶 cookie 的請求讀不到萬用字元的回應；具體來源則帶不帶 cookie 都讀得到），其餘用公開路由那組萬用字元。
   例外訊息只進 log，不回給前端。 */
function crashResponse(req, env, e) {
  console.error('fetch', e && (e.stack || e.message) || e);
  let h = CORS;
  try {
    const p = new URL(req.url).pathname;
    if (/^\/(?:api|admin|auth|car|hi)(?:\/|$)/.test(p) || allowOrigin(req, env || {})) h = corsHeaders(req, env || {});
  } catch (e2) { /* 網址壞了就用公開那組 */ }
  return new Response(JSON.stringify({ error: 'server_error' }), {
    status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h },
  });
}

export default {
  async fetch(req, env, ctx) {
    try { return await dispatch(req, env, ctx); }
    catch (e) { return crashResponse(req, env, e); }
  },

  /** 每分鐘一次。原本只有看門狗，現在順便帶動偵測、寄信與排程 ——
      這三件事都是分鐘等級的需求，共用同一個 cron 不必另外開。
      各自包 try/catch：偵測掛掉不能連帶讓 alarm 看門狗失效，那是整個追蹤器的命脈。 */
  async scheduled(_evt, env, ctx) {
    /* 看門狗自己也包起來：以前 stub 拿不到或 /ensure 失敗會直接拋出去，下面整串跟著不跑 */
    try {
      const stub = env.TRACKER.get(env.TRACKER.idFromName('main'));
      ctx.waitUntil(stub.fetch(new Request('https://do/ensure')).catch(e => console.error('ensure', e && e.message)));
    } catch (e) { console.error('ensure', e && e.message); }

    if (!env.DB) return;                 // D1 還沒綁上就只做看門狗
    // 後台設定的金鑰（排程也要用得到，例如 YOUTUBE_API_KEY）。讀不到就用 Cloudflare 上原有的繼續跑，不能讓整輪排程停擺
    try { await injectSecrets(env); } catch (e) { console.error('injectSecrets', e && e.message); }
    /* 練歌房 AI 歌詞預先辨識：每一首的原版（完整版 MV）與遊戲版都先讓 AI 聽一遍存進 D1（見 asrjob.js）。
       一次要 1～3 分鐘，所以單獨一個 waitUntil，不拖慢下面每分鐘的工作；租約保證同時只跑一個 */
    ctx.waitUntil(runAsrJob(env).catch(e => console.error('asrjob', e && e.message)));
    ctx.waitUntil((async () => {
      /* 完整版伴奏搜尋：每 15 分鐘 10 首（YouTube 免費額度每天約 95 首，所以通常幾個小時就用完）；額度用完就停到隔天（UTC） */
      if (env.YOUTUBE_API_KEY) {
        try {
          const st = await stateGet(env.DB, 'ytinst:next');
          if (!st || Date.now() >= +st.val) {
            const r = await runYtInst(env, 10);
            const next = r.quota ? (Math.floor(Date.now() / 86400e3) + 1) * 86400e3 + 600e3 : Date.now() + (r.left ? 15 * 60e3 : 6 * 3600e3);
            await stateSet(env.DB, 'ytinst:next', next);
          }
        } catch (e) {
          console.error('ytinst', e && e.message);
          /* 拋錯（非額度的 YouTube 錯誤、主站歌單抓不到）時也要往後排：以前 ytinst:next 沒更新，
             等於每分鐘重試一次，壞在最新那首歌上就是每分鐘燒 100 點 YouTube 額度。10 分鐘後再試。 */
          try { await stateSet(env.DB, 'ytinst:next', Date.now() + 10 * 60e3); } catch (e2) { console.error('ytinst backoff', e2 && e2.message); }
        }
      }
      /* 累積流量（Cloudflare 網域的每日總請求數，見 traffic.js）：還在補一年份時每 5 分鐘補 30 天，補完之後每小時看一次有沒有新的一天；沒設 CF_ANALYTICS_TOKEN 就不跑 */
      if (env.CF_ANALYTICS_TOKEN) {
        try {
          const g = await stateGet(env.DB, 'cf:gate'), nowMs = Date.now();
          if (!g || nowMs >= +g.val) {
            let r = null;
            try { r = await cfSync(env); } catch (e) { console.error('cfSync', e && e.message); }
            await stateSet(env.DB, 'cf:gate', nowMs + (r && r.behind ? 5 * 60e3 : 3600e3));
          }
        } catch (e) { console.error('cf gate', e && e.message); }
      }
      if (env.VERCEL_API_TOKEN) {   // 另一個來源（Vercel 帳單的每日請求數，見 vercel.js），頁尾挑記得比較久的那個
        try {
          const g = await stateGet(env.DB, 'vc:gate'), nowMs = Date.now();
          if (!g || nowMs >= +g.val) {
            let r = null;
            try { r = await vercelSync(env); } catch (e) { console.error('vercelSync', e && e.message); }
            await stateSet(env.DB, 'vc:gate', nowMs + (r && r.behind ? 5 * 60e3 : 3600e3));
          }
        } catch (e) { console.error('vc gate', e && e.message); }
      }
      try { await runWatches(env); } catch (e) { console.error('runWatches', e && e.message); }
      try { await promotePending(env.DB); } catch (e) { console.error('promotePending', e && e.message); }
      try { await runDueTasks(env); } catch (e) { console.error('runDueTasks', e && e.message); }
      /* 通知改成站內為主:沒設定寄信服務（Gmail 或 Resend）就不必每分鐘撈一次待寄清單。
         事件寫進 events 的當下使用者在網站上就看得到了,寄信是額外的（見 mail.js）。 */
      /* mailTransport／pushEnabled 的判斷也放進 try：它們拋錯的話後面的推播與每小時檢查會整串被跳過 */
      let mail = false, push = false;
      try { mail = !!mailTransport(env); } catch (e) { console.error('mailTransport', e && e.message); }
      if (mail) {
        try { await flushMail(env); } catch (e) { console.error('flushMail', e && e.message); }
        /* 每週摘要信：只有勾了的人、週一 10:00 起寄、每日有上限（見 weekly.js） */
        try { await runWeeklyDigest(env); } catch (e) { console.error('weekly', e && e.message); }
      }
      /* 瀏覽器推播：有設 VAPID 金鑰才跑；一人一輪只叮一次 */
      try { push = !!pushEnabled(env); } catch (e) { console.error('pushEnabled', e && e.message); }
      if (push) {
        try { await flushPush(env); } catch (e) { console.error('flushPush', e && e.message); }
      }
      /* 每小時一次（看上次檢查距今多久，而不是看分鐘數：cron 偶爾會漏一分鐘）：
         資料管線檢查（GitHub Actions 的排程工作有沒有失敗或太久沒成功）與統計原始列的清理 */
      try {
        const last = await stateGet(env.DB, 'pipeline:summary');
        /* GitHub 拿不到時 checkPipeline 只寫 pipeline:error、不動 summary：以前這樣會變成每分鐘重打一次
           （沒 token 時每小時才 60 次額度，越打越拿不到），統計清理也跟著每分鐘跑。失敗後隔 10 分鐘再試。 */
        const err = await stateGet(env.DB, 'pipeline:error');
        const nowS = Date.now() / 1000;
        if ((!last || nowS - last.t >= 3600 - 30) && !(err && err.val && nowS - err.t < 600)) {
          try { await checkPipeline(env); } catch (e) {
            console.error('checkPipeline', e && e.message);
            /* GitHub 抓到了、後面才拋錯（多半是 D1）：summary 與 error 都沒寫，上面的 10 分鐘間隔就不成立，
               又變回每分鐘打一次 GitHub。這裡補寫 pipeline:error；連這筆都寫不進去就只能下一分鐘再說。
               /ops/status 會把這欄公開，所以只寫固定文字，例外訊息留在 log。 */
            try { await stateSet(env.DB, 'pipeline:error', '檢查中斷（內部錯誤，詳見 Worker log）'); } catch (e2) { console.error('pipeline:error', e2 && e2.message); }
          }
          try { await teleMaintain(env.DB); } catch (e) { console.error('teleMaintain', e && e.message); }
          try { await hiMaintain(env); } catch (e) { console.error('hiMaintain', e && e.name); }
        }
      } catch (e) { console.error('hourly', e && e.message); }
    })());
  },
};

/* 到期的排程任務。action 是白名單，不執行任何字串化的程式碼。
   每筆都要先搶到租約才執行：cron 每分鐘觸發一次，沒有租約，一輪跑超過六十秒時
   下一輪就會撈到同一批仍是 pending 的列，同一則通知發兩次。 */
async function runDueTasks(env) {
  // 租約過期的（isolate 被回收、部署中斷、未捕捉的例外）先放回 pending
  try { await reclaimStaleTasks(env.DB); } catch (e) { console.error('reclaimStale', e && e.message); }

  const tasks = await dueTasks(env.DB, 10);
  let ran = 0;
  for (const t of tasks) {
    if (!(await claimTask(env.DB, t.id, 300))) continue;   // 別人搶走了
    ran++;
    try {
      const params = JSON.parse(t.params || '{}');
      if (t.action === 'notify') {
        await addEvent(env.DB, {
          watch_id: 'task:' + t.id, user_id: t.user_id,
          title: t.title || '排程提醒', body: params.message || t.title || '',
        });
        await finishTask(env.DB, t, true, 'queued');
      } else if (t.action === 'review_apply') {
        const r = await runApplyReview(env, params.user_id || t.user_id);
        await finishTask(env.DB, t, true, r);
      } else {
        // 重跑也不會好，週期任務也直接標 failed（其餘失敗見 db.js finishTask：週期任務照常排下一次）
        await finishTask(env.DB, t, false, '未知的 action：' + t.action, { permanent: true });
      }
    } catch (e) {
      await finishTask(env.DB, t, false, (e && e.message) || String(e));
    }
  }
  return ran;
}
