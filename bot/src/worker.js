/* Cloudflare Workers 介接層：Discord「HTTP 互動」模式，不用 Gateway、不用常駐程序。

   請求流程：Discord → POST / → 轉給單例 Durable Object（BotDO）→ 驗 Ed25519 簽章 → 核心跑功能 →
   第一個 reply/update/showModal 直接當 HTTP 回應（Discord 要求 3 秒內），之後的 followUp/edit 走 REST。
   功能跑太久（例如 AI 解讀）會先回「延遲」，結果稍後用 REST 補上。

   狀態存在 Durable Object 的 SQLite storage：每個玩家、每個伺服器各一個鍵，只寫回這次有碰到的鍵。
   進行中的遊戲／測驗（sessions）與指令冷卻也一樣落地（s:… 與 cd 鍵）：DO 閒置 10 秒就會休眠、記憶體全部清空，
   若只放記憶體，玩家在兩次按鈕之間停 10 秒以上這局就會「過期」。
   單例 DO 表示所有互動都排隊處理，經濟系統不會有競態。
   Cron（每分鐘）打 /tick 做提醒、倒數、抽獎開獎。

   Discord 設定有兩種來源，擇一即可：
     1. wrangler secret put DISCORD_TOKEN / DISCORD_PUBLIC_KEY / APP_ID
     2. 部署後 POST /bootstrap {"token":"<Bot token>"}：Worker 拿 token 向 Discord 驗明正身，把 token、App ID、Public Key
        存進自己的 storage，順手把 Interactions Endpoint URL 設回 Discord 並註冊 100 個指令。不需要任何 Cloudflare 金鑰。
        綁定後只接受同一個應用程式的 token（換 token 用同一支重打一次即可）。
   選用：ANTHROPIC_API_KEY（AI 解讀）、REGISTER_SECRET（POST /register 用）、
        BOOTSTRAP_SECRET（有設的話 POST /bootstrap 要帶 Authorization: Bearer <密鑰>；網頁版開 /setup#<密鑰>）。
        沒設 BOOTSTRAP_SECRET 時，還沒綁定的 Worker 會接受第一個送來的有效 Bot token（誰先打誰綁定）。

   限制（沒有 Gateway 事件）：聊天經驗值改由使用指令累積；/afk 的自動回覆、/autoreact、/welcome 這三個被動功能
   與 /team 的語音頻道名單在這個版本不會動作。要完整功能請用容器版（src/index.js）。
   「在線」狀態：core/gateway-presence.js 在 DO 內維持一條 Gateway 連線（intents 0，只為了顯示上線與狀態文字），
   每 30 秒的 alarm 與每分鐘的 cron 當看門狗；DO 會因此常駐（Workers 付費方案每月內含的 GB-s 大致夠用）。PRESENCE=0 關閉。

   網站「機器人管理」：POST /admin/<op>（只收 POST），網站用 BOT_ADMIN_SECRET 簽章（core/admin-auth.js），驗過才交給 core/admin.js。
   沒設 BOT_ADMIN_SECRET（或少於 32 字）＝功能關閉，一律回 503；刪掉這個 secret 就是緊急開關。
   ADMIN_GUILD_DESTRUCTIVE（none｜leave｜leave+clear）決定伺服器管理員能不能自己讓機器人離開／清資料；
   BOT_OWNER_UIDS（選用）把「站台管理員」再限縮到列出的網站帳號 id。 */

import { Bot } from './core/bot.js';
import { MemoryStore } from './core/store.js';
import { Timers } from './core/sessions.js';
import { createAI } from './core/ai.js';
import { registrationJSON } from './core/registry.js';
import { verifyDiscordRequest, createRest, parseInteraction, toApi } from './core/discord-http.js';
import { GatewayPresence } from './core/gateway-presence.js';
import { createAdminVerifier, ADMIN_MAX_BODY, ADMIN_MIN_SECRET } from './core/admin-auth.js';
import { createAdmin, restPlatform, adminErrorResponse } from './core/admin.js';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const stub = env => env.BOT.get(env.BOT.idFromName('main'));
/* 密鑰比對不提早跳出：以前用 !== 逐字比，回應時間會洩漏猜對了前幾個字 */
/* 管理 API 的錯誤回應：一律經過 adminErrorResponse，格式（{error, message}）與 core/admin.js 一致，網站只認名單裡的碼 */
const adminErr = (code, extra) => { const r = adminErrorResponse(code, extra); return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); };
/* 網站那邊（worker/src/bridge.js cleanSecret）會去頭尾空白：這裡也一樣，`echo … | wrangler secret put` 多出的換行才不會讓兩邊對不上 */
const adminSecret = env => String((env && env.BOT_ADMIN_SECRET) || '').trim();
const BLOCK_LEAVE_MS = 10 * 60e3;   // 被封鎖的伺服器又有人用：最多每 10 分鐘試著離開一次，免得每個互動都打一次 Discord
const safeEq = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return d === 0; };

/* 瀏覽器版的 /bootstrap：開 https://<worker>/setup，貼 Bot token，按一下就設定完成 */
const SETUP_PAGE = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>機器人設定</title>
<style>body{font:16px/1.6 system-ui,-apple-system,"Noto Sans TC",sans-serif;max-width:640px;margin:40px auto;padding:0 16px;color:#222;background:#fafafa}h1{font-size:22px}label{display:block;margin:16px 0 4px;font-weight:600}input{width:100%;box-sizing:border-box;padding:10px;font-size:15px;border:1px solid #bbb;border-radius:8px}button{margin-top:16px;padding:10px 18px;font-size:16px;border:0;border-radius:8px;background:#33ccbb;color:#fff;cursor:pointer}button:disabled{opacity:.5}pre{white-space:pre-wrap;background:#fff;border:1px solid #ddd;border-radius:8px;padding:12px}small{color:#666}a{color:#0077dd}</style>
<h1>SEKAI 資源中心 機器人・第一次設定</h1>
<p>貼上 Discord 開發者後台 <b>Bot → Token</b>。Worker 會用它向 Discord 驗明正身，把設定存起來、把 Interactions Endpoint URL 設成這個網址、註冊 100 個斜線指令。token 只會送到這個 Worker 與 Discord，不會出現在其他地方。</p>
<label for="t">Bot token</label><input id="t" type="password" autocomplete="off" placeholder="MTU1…">
<label for="g">只註冊到某個伺服器（選填，伺服器 ID；留空＝全域，最多一小時生效）</label><input id="g" placeholder="123456789012345678">
<button id="b">開始設定</button>
<pre id="o" hidden></pre>
<p><small>已經設定過想換 token？同樣在這裡重貼即可（只接受同一個應用程式的 token）。狀態：<a href="/health">/health</a></small></p>
<script>
const $=s=>document.querySelector(s);$('#b').onclick=async()=>{const token=$('#t').value.trim();if(!token)return alert('請貼上 token');$('#b').disabled=true;$('#o').hidden=false;$('#o').textContent='設定中…';
try{let k=location.hash.slice(1);try{k=decodeURIComponent(k)}catch(e){}const r=await fetch('/bootstrap',{method:'POST',headers:Object.assign({'content-type':'application/json'},k?{authorization:'Bearer '+k}:{}),body:JSON.stringify({token,guild:$('#g').value.trim()})});const j=await r.json();
if(j.ok){$('#o').textContent='✓ 完成！應用程式 '+j.app.name+'（'+j.app.id+'）\\nInteractions Endpoint：'+(j.endpoint?j.endpoint.url:'未設定')+'\\n已註冊指令：'+j.commands+' 個\\n\\n邀請機器人進伺服器：\\n'+j.invite;$('#o').innerHTML+='\\n\\n<a href="'+j.invite+'" target="_blank" rel="noopener">開啟邀請連結</a>';}
else $('#o').textContent='✕ 設定失敗\\n'+JSON.stringify(j,null,2);}catch(e){$('#o').textContent='✕ '+e.message}$('#b').disabled=false;};
</script></html>`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const forward = async path => stub(env).fetch('https://bot' + path, {
      method: 'POST', body: await req.text(),
      headers: { 'content-type': 'application/json', 'x-signature-ed25519': req.headers.get('x-signature-ed25519') || '', 'x-signature-timestamp': req.headers.get('x-signature-timestamp') || '', 'x-origin': url.origin, 'authorization': req.headers.get('authorization') || '', 'x-query': url.search },
    });
    if (req.method === 'POST' && url.pathname === '/') return forward('/interaction');
    if (req.method === 'POST' && url.pathname === '/bootstrap') return forward('/bootstrap');
    if (req.method === 'POST' && url.pathname === '/register') return forward('/register');
    if (url.pathname.startsWith('/admin/')) {
      // 只收 POST：GET 之類一律不處理，管理操作不會因為有人點了連結就被觸發
      if (req.method !== 'POST') return new Response(JSON.stringify(adminErrorResponse('bad_request').body), { status: 405, headers: { 'content-type': 'application/json', allow: 'POST', 'cache-control': 'no-store' } });
      // 沒設密鑰＝功能關閉：直接回 503，不必叫醒 DO、也不必把整個資料庫讀進來
      if (adminSecret(env).length < ADMIN_MIN_SECRET) return adminErr('admin_not_configured');
      // 先看 content-length 擋掉明顯過大的請求（DO 裡的驗證器還會再量一次實際長度，沒帶 content-length 的也擋得住）
      if (Number(req.headers.get('content-length') || 0) > ADMIN_MAX_BODY) return adminErr('too_large');
      // forward() 原封不動轉 body（同一份字串）與 Authorization，DO 才能用原始內容驗簽
      return forward(url.pathname);
    }
    if (url.pathname === '/health') return stub(env).fetch('https://bot/health');
    if (url.pathname === '/setup') return new Response(SETUP_PAGE, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    return new Response('SEKAI 資源中心 機器人：這是 Discord Interactions Endpoint。第一次設定請開 /setup；說明見 bot/README.md。', { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(stub(env).fetch('https://bot/tick', { method: 'POST' }));
  },
};

/* Durable Object storage 版的 store：全部讀進記憶體，只寫回這次互動碰到的鍵。
   鍵：u:gid:uid 玩家、g:gid 伺服器、x:key 跨伺服器、s:feature:id 進行中的遊戲、cd 指令冷卻、cfg /bootstrap 的設定、
       t:gid:g／t:gid:u:uid 網站「清除」後放進回收區的資料（7 天內可復原）。
   load() 不認得 t: 開頭，所以回收區不會被讀進記憶體：被清掉的伺服器不會因為 DO 重啟又「活回來」，也不佔記憶體 */
export class DOStore extends MemoryStore {
  constructor(storage) { super(); this.storage = storage; this.touched = new Set(); this.sessions = []; this.cooldowns = null; }
  async load() {
    const all = await this.storage.list();
    for (const [k, v] of all) {
      if (k.startsWith('u:')) this.data.users[k.slice(2)] = v;
      else if (k.startsWith('g:')) this.data.guilds[k.slice(2)] = v;
      else if (k.startsWith('x:')) this.data.global[k.slice(2)] = v;
      else if (k.startsWith('s:')) this.sessions.push([k.slice(2), v]);
      else if (k === 'cd') this.cooldowns = v;
    }
  }
  /* 進行中的遊戲與冷卻：寫回這次動到的、刪掉結束或過期的 */
  async saveTransient(bot) {
    const { put, del } = bot.sessions.drain();
    const keys = Object.keys(put);
    const cd = bot.cooldowns.drain();
    try {
      for (let i = 0; i < keys.length; i += 100) { const batch = {}; for (const k of keys.slice(i, i + 100)) batch['s:' + k] = put[k]; await this.storage.put(batch); }
      for (let i = 0; i < del.length; i += 100) await this.storage.delete(del.slice(i, i + 100).map(k => 's:' + k));
      if (cd) await this.storage.put('cd', cd);
    } catch (e) {
      // drain() 已經把「待寫」清空了：寫失敗要記回去，不然這些遊戲／冷卻永遠不會再落地，DO 一休眠就消失
      for (const k of keys) bot.sessions.touched.add(k);
      for (const k of del) bot.sessions.removed.add(k);
      if (cd) bot.cooldowns.changed = true;
      throw e;
    }
  }
  /* 回收區用自己的 t: 鍵，不塞進一個 x: 全域鍵：大伺服器的玩家紀錄加起來可能超過單一值 128 KiB 的上限 */
  async trashKeys(gid) {
    const prefix = `t:${gid}:`;
    const all = await this.storage.list({ prefix });
    return [...all].filter(([k]) => k.startsWith(prefix));   // 有些 storage（測試用的）不認 prefix 參數，自己再濾一次
  }
  async deleteKeys(keys) { for (let i = 0; i < keys.length; i += 100) await this.storage.delete(keys.slice(i, i + 100)); }
  async putEntries(entries) { for (let i = 0; i < entries.length; i += 100) await this.storage.put(Object.fromEntries(entries.slice(i, i + 100))); }
  /* 清除一個伺服器。順序刻意是「先寫回收區 → 再刪正式鍵 → 最後才改記憶體」：中途 storage 出錯就丟出去，
     記憶體跟正式資料都還在，不會出現「刪了但回收區沒有」的狀況 */
  async removeGuild(gid, { trash = true } = {}) {
    const pre = `${gid}:`;
    const users = {};
    for (const k of Object.keys(this.data.users)) if (k.startsWith(pre)) users[k.slice(pre.length)] = this.data.users[k];
    const guild = this.data.guilds[gid] || null;
    if (!guild && !Object.keys(users).length) return null;
    const snap = { guild, users };
    if (trash) {
      await this.deleteKeys((await this.trashKeys(gid)).map(([k]) => k));   // 同一個伺服器舊的回收區先清掉，免得新舊玩家混在一起
      const entries = Object.entries(users).map(([uid, rec]) => [`t:${gid}:u:${uid}`, rec]);
      if (guild) entries.push([`t:${gid}:g`, guild]);
      await this.putEntries(entries);
    }
    const live = Object.keys(users).map(uid => `u:${gid}:${uid}`);
    if (guild) live.push(`g:${gid}`);
    await this.deleteKeys(live);
    // 記憶體也拿掉，並從「待寫」移除：不然下一次 flush 會把（已不存在的）鍵略過，但 restore 前若有人又碰到就會寫出半套資料
    for (const k of live) this.touched.delete(k);
    for (const uid of Object.keys(users)) delete this.data.users[`${gid}:${uid}`];
    delete this.data.guilds[gid];
    return snap;
  }
  async trashSnapshot(gid) {
    const rows = await this.trashKeys(gid);
    if (!rows.length) return null;
    const snap = { guild: null, users: {} }, up = `t:${gid}:u:`;
    for (const [k, v] of rows) {
      if (k === `t:${gid}:g`) snap.guild = v;
      else if (k.startsWith(up)) snap.users[k.slice(up.length)] = v;
    }
    return snap;
  }
  async dropTrash(gid) { await this.deleteKeys((await this.trashKeys(gid)).map(([k]) => k)); }
  /* 復原：跟 MemoryStore 一樣放回記憶體，但先把正式鍵寫進 storage 才丟掉回收區（基底版本是先丟回收區、persist 時才寫，
     中間 DO 被回收就兩邊都沒了） */
  async restoreGuild(gid, snapshot) {
    const snap = snapshot || await this.trashSnapshot(gid);
    if (!snap) return false;
    if (snap.guild) { this.data.guilds[gid] = snap.guild; this.guild(gid); }
    for (const [uid, rec] of Object.entries(snap.users || {})) { this.data.users[`${gid}:${uid}`] = rec; this.user(gid, uid); }
    await this.flush();
    await this.dropTrash(gid);
    return true;
  }
  user(gid, uid) { const u = super.user(gid, uid); this.touched.add(`u:${gid}:${uid}`); return u; }
  guild(gid) { const g = super.guild(gid); this.touched.add(`g:${gid}`); return g; }
  global(k, init) { const v = super.global(k, init); this.touched.add(`x:${k}`); return v; }
  async save() { await this.flush(); }
  async flush() {
    if (!this.touched.size) return;
    const keys = [...this.touched]; this.touched.clear(); this.dirty = false;
    try {
      for (let i = 0; i < keys.length; i += 100) {
        const batch = {};
        for (const k of keys.slice(i, i + 100)) {
          const v = k.startsWith('u:') ? this.data.users[k.slice(2)] : k.startsWith('g:') ? this.data.guilds[k.slice(2)] : this.data.global[k.slice(2)];
          if (v !== undefined) batch[k] = v;
        }
        if (Object.keys(batch).length) await this.storage.put(batch);
      }
    } catch (e) {
      // 寫失敗：把鍵記回去，下一次互動／tick 再寫（以前清掉就不管了，這次的水晶、抽卡結果只留在記憶體）
      for (const k of keys) this.touched.add(k); this.dirty = true;
      throw e;
    }
  }
}

export class BotDO {
  constructor(state, env) {
    this.state = state; this.env = env; this.ready = null; this.cfgReady = null; this.ticks = 0; this.deferMs = Number(env.DEFER_MS) || 2200;
    /* 管理 API 的驗簽器：nonce 只記在記憶體，所以「DO 開機（建構）之前簽的」一律當作過期（why:'stale'），網站會重簽再送一次。
       放在建構子而不是 init()：驗簽不需要資料，沒簽對的請求不該讓 DO 把整個資料庫讀進來 */
    this.adminAuth = createAdminVerifier({ secret: adminSecret(env), bootMs: Date.now() });
    this.blockLeaveAt = new Map();   // gid → 上次為了封鎖而試著離開的時間
  }
  /* 只讀設定（一個鍵，很快）：驗簽只需要 publicKey，不必等整個資料庫載完 */
  initCfg() {
    // 讀取失敗不能把壞掉的 promise 留著：以前 storage 一次暫時性錯誤，之後每個互動都拿到同一個 rejection，要等 DO 被回收才會好
    if (!this.cfgReady) this.cfgReady = (async () => {
      this.cfg = (await this.state.storage.get('cfg')) || {};
      this.applyConfig();
    })().catch(e => { this.cfgReady = null; throw e; });
    return this.cfgReady;
  }
  init() {
    if (!this.ready) this.ready = (async () => {
      await this.initCfg();
      this.store = new DOStore(this.state.storage);
      await this.store.load();
      this.bot = await Bot.create({
        store: this.store, timers: new Timers(), ai: createAI(this.env, { store: this.store }),
        send: (channelId, msg) => this.rest.send(channelId, msg), log: (...a) => console.error('[bot]', ...a),
      });
      // DO 重建（休眠後醒來）：把進行中的遊戲與冷卻讀回來
      this.bot.sessions.load(this.store.sessions); this.store.sessions = [];
      this.bot.cooldowns.load(this.store.cooldowns);
      // 在線保持器：讓成員列表顯示上線。PRESENCE=0 關閉；PRESENCE_TEXT 改狀態文字。
      // 網站設定過的狀態存在 global['presence']，優先於環境變數；「恢復預設」存成只有 at／by、沒有 status，就當作沒設定。
      // 直接讀 data.global（不呼叫 store.global()）：那會把鍵標成要寫回，每次 DO 醒來都白寫一次
      const stored = this.store.data.global.presence;
      this.presence = new GatewayPresence({
        token: this.token, storage: this.state.storage, connect: this.env.WS_CONNECT || undefined, log: (...a) => console.error('[presence]', ...a),
        enabled: this.env.PRESENCE !== '0', activity: this.env.PRESENCE_TEXT ?? '/說明 看 100 個功能', activityType: Number(this.env.PRESENCE_TYPE) || 0,
        presence: stored && stored.status ? stored : null,
      });
      // 網站管理：rest／presence 用函式傳，/bootstrap 換掉 this.rest 之後拿到的才是新的
      this.adminApi = createAdmin({
        store: this.store, bot: this.bot,
        platform: restPlatform({ rest: () => this.rest, presence: () => this.presence }),
        policy: this.env.ADMIN_GUILD_DESTRUCTIVE, ownerUids: this.env.BOT_OWNER_UIDS,
        app: () => (this.appId ? { id: this.appId, name: (this.cfg && this.cfg.name) || '' } : null),
        build: 'worker', log: (...a) => console.error('[admin]', ...a),
      });
      // 被封鎖的伺服器又有人用：核心已經回了一句「停止服務」，這裡在背景再試一次離開（同一個伺服器 10 分鐘最多一次；404＝早就不在）
      this.bot.onBlocked = gid => this.leaveBlocked(gid);
      this.keepAlive();
    })().catch(e => { this.ready = null; throw e; });   // 同上：失敗就讓下一個請求重新載入
    return this.ready;
  }
  /* 看門狗：確認 Gateway 連線還在，並排下一次 alarm（DO 被回收後 alarm 會把它叫醒重連） */
  keepAlive() {
    if (!this.presence || !this.presence.enabled || !this.token) return;
    try { this.presence.ensure(); } catch (e) { console.error('[presence]', e); }
    if (this.state.storage.setAlarm) this.state.storage.setAlarm(Date.now() + 30000).catch(() => {});
  }
  async alarm() { await this.init(); this.keepAlive(); }
  leaveBlocked(gid) {
    const t = Date.now(), last = this.blockLeaveAt.get(gid);
    if (last && t - last < BLOCK_LEAVE_MS) return;
    this.blockLeaveAt.set(gid, t);
    if (this.blockLeaveAt.size > 500) this.blockLeaveAt.delete(this.blockLeaveAt.keys().next().value);
    if (!this.configured) return;
    const p = this.rest.leaveGuild(gid, { noRetry: true }).catch(e => { if (!(e && e.status === 404)) console.error('[admin] 離開封鎖的伺服器失敗:', e); });
    // waitUntil：互動已經回應了，離開的請求還是要跑完
    if (this.state && typeof this.state.waitUntil === 'function') this.state.waitUntil(p);
    return p;
  }
  /* 每次互動／tick 結束後：玩家與伺服器資料、進行中的遊戲、冷卻全部落地 */
  async persist() {
    // 兩段各自 try：玩家資料寫失敗時，進行中的遊戲與冷卻還是要試著落地
    try { await this.store.flush(); } catch (e) { console.error('[do] 寫入 storage 失敗:', e); }
    try { await this.store.saveTransient(this.bot); } catch (e) { console.error('[do] 寫入 storage 失敗:', e); }
  }
  /* 環境變數優先，其次是 /bootstrap 存下來的設定 */
  applyConfig() {
    const e = this.env, c = this.cfg;
    this.token = (e.DISCORD_TOKEN || c.token || '').trim();
    this.publicKey = (e.DISCORD_PUBLIC_KEY || c.publicKey || '').trim();
    this.appId = (e.APP_ID || c.appId || '').trim();
    this.rest = createRest({ token: this.token, appId: this.appId, fetchImpl: this.env.FETCH });
    if (this.presence) { this.presence.setToken(this.token); this.keepAlive(); }
  }
  get configured() { return !!(this.token && this.publicKey && this.appId); }

  async fetch(req) {
    const t0 = Date.now();   // Discord 的 3 秒從請求送出就開始算，延遲的期限也從這裡算（不是從資料載完才算）
    const url = new URL(req.url);
    if (url.pathname === '/interaction') {
      try { return await this.interaction(req, t0); }
      catch (e) { console.error('[do]', e); return json({ error: String((e && e.message) || e) }, 500); }
    }
    if (url.pathname.startsWith('/admin/')) return this.adminRequest(req, url.pathname);
    try {
      await this.init();   // 放進 try：載入失敗回 JSON 的 500（/setup 頁面才顯示得出原因），不是讓例外直接衝出 DO
      if (url.pathname === '/bootstrap') return await this.bootstrap(req);
      if (url.pathname === '/register') {
        if (!this.env.REGISTER_SECRET || !safeEq(req.headers.get('authorization') || '', `Bearer ${this.env.REGISTER_SECRET}`)) return new Response('unauthorized', { status: 401 });
        if (!this.configured) return json({ error: '尚未設定 Discord（POST /bootstrap 或 wrangler secret put）' }, 409);
        const guild = new URLSearchParams(req.headers.get('x-query') || '').get('guild') || '';
        const list = await this.rest.registerCommands(registrationJSON(this.bot.registry, { lang: this.env.COMMAND_LANG === 'en' ? 'en' : 'zh' }), guild);
        return json({ registered: (list || []).length, guild: guild || 'global' });
      }
      if (url.pathname === '/tick') {
        await this.bot.tick();
        if (this.configured && this.ticks++ % 30 === 0) {
          // 翻頁數伺服器（最多 10 頁＝2000 個，再多就標 capped，/botstats 顯示「2000+」），順手把又被邀進封鎖伺服器的機器人請出去
          // （intents 0 收不到 GUILD_CREATE，只能靠這裡定期掃）。Discord 不通就沿用上次的數字
          await this.adminApi.tickGuilds().catch(e => console.error('[tick] 伺服器列表:', e));
        }
        // 回收區（清除的伺服器資料）超過 7 天就丟掉
        await this.adminApi.purgeTrash().catch(e => console.error('[tick] 回收區:', e));
        this.keepAlive();
        await this.persist();
        return json({ ok: true, ticks: this.ticks });
      }
      if (url.pathname === '/health') return json({ ok: true, configured: this.configured, app: this.appId ? { id: this.appId, name: this.cfg.name || '' } : null, presence: this.presence ? this.presence.status() : null, features: this.bot.registry.size, stats: this.bot.stats, users: Object.keys(this.store.data.users).length, guilds: Object.keys(this.store.data.guilds).length, sessions: this.bot.sessions.size, ai: !!this.bot.ai });
      return new Response('not found', { status: 404 });
    } catch (e) { console.error('[do]', e); return json({ error: String((e && e.message) || e) }, 500); }
  }

  /* 網站管理 API：先驗簽（JSON.parse 之前、資料載入之前），再載資料、確認 Discord 已設定，才交給 core/admin.js。
     自己的 try／catch：出錯只回 {error:'internal'}，不把 e.message 往外送（可能帶 storage／Discord 的內部細節） */
  async adminRequest(req, path) {
    try {
      const body = await req.text();
      const v = await this.adminAuth.verify({ path, authorization: req.headers.get('authorization') || '', body });
      if (!v.ok) return adminErr(v.error, v.why ? { why: v.why } : undefined);
      await this.init();
      if (!this.configured) return adminErr('bot_not_configured');
      const r = await this.adminApi.handle(path.slice('/admin/'.length), body);
      await this.persist();
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
    } catch (e) {
      console.error('[admin]', e);
      return adminErr('internal');
    }
  }

  async interaction(req, t0 = Date.now()) {
    const body = await req.text();
    await this.initCfg();
    if (!this.publicKey) return new Response('not configured: POST /bootstrap with the bot token first', { status: 401 });
    if (!(await verifyDiscordRequest(this.publicKey, req.headers.get('x-signature-timestamp'), body, req.headers.get('x-signature-ed25519')))) return new Response('invalid request signature', { status: 401 });
    let i; try { i = JSON.parse(body); } catch { return new Response('bad json', { status: 400 }); }
    if (i.type === 1) { this.init().catch(e => console.error('[do] init', e)); return json({ type: 1 }); }   // Discord 驗證端點用的 PING；順便在背景把資料載好
    /* 冷啟動（部署後、休眠醒來）要把整個資料庫讀進來；讀太久就先回「延遲」，讀完再用 REST 補結果。
       自動完成（type 4）不能延遲，只能等。 */
    const ready = this.init();
    if (i.type !== 4) {
      let timer;
      const loaded = await Promise.race([ready.then(() => true), new Promise(r => { timer = setTimeout(() => r(false), Math.max(0, t0 + this.deferMs - Date.now())); })]);
      clearTimeout(timer);
      if (!loaded) {
        const pre = i.type === 2 ? 5 : 6;
        // 已經先回了延遲：之後沒補結果，使用者就一直看著「思考中…」。資料載入失敗或不支援的互動也要補一句
        const late = msg => (pre === 5 ? this.rest.editOriginal(i.token, msg) : this.rest.followUp(i.token, msg)).catch(e => console.error('[handle]', e));
        ready.then(() => this.handle(i, { t0, pre })).then(r => r && r.data && late(r.data), e => { console.error('[handle]', e); return late({ content: '出了點問題，請稍後再試一次。', flags: 64 }); });
        return json({ type: pre });
      }
    } else await ready;
    return json(await this.handle(i, { t0 }));
  }

  /* 只憑 Bot token 完成設定：驗證 token → 存設定 → 設 Interactions Endpoint → 註冊指令 */
  async bootstrap(req) {
    /* 還沒綁定的 Worker 會接受任何有效的 Bot token：剛部署、還沒設定的那段時間，知道網址的人都能搶先綁上自己的應用程式。
       有設 BOOTSTRAP_SECRET 就要先對上密鑰；沒設維持原本行為。 */
    const secret = String(this.env.BOOTSTRAP_SECRET || '').trim();
    if (secret && !safeEq(req.headers.get('authorization') || '', `Bearer ${secret}`)) return json({ error: '這個 Worker 設了 BOOTSTRAP_SECRET：請帶 Authorization: Bearer <密鑰>（網頁版請開 /setup#<密鑰>）' }, 401);
    let body = {}; try { body = JSON.parse(await req.text()) || {}; } catch {}
    const token = String(body.token || '').trim();
    if (!token) return json({ error: '請帶 {"token": "<Bot token>"}' }, 400);
    const probe = createRest({ token, appId: '', fetchImpl: this.env.FETCH });
    let app;
    try { app = await probe.call('GET', '/applications/@me'); } catch (e) { return json({ error: 'token 無效或 Discord 拒絕：' + e.message.slice(0, 200) }, 401); }
    if (!app || !app.id || !app.verify_key) return json({ error: 'Discord 回應不完整' }, 502);
    const bound = this.env.APP_ID || this.cfg.appId;
    if (bound && bound !== app.id) return json({ error: `這個 Worker 已綁定應用程式 ${bound}，不接受其他應用程式的 token` }, 403);
    this.cfg = { token, appId: app.id, publicKey: app.verify_key, name: app.name, at: Date.now() };
    await this.state.storage.put('cfg', this.cfg);
    this.applyConfig();
    const origin = String(body.url || req.headers.get('x-origin') || '').replace(/\/+$/, '');
    const result = { ok: true, app: { id: app.id, name: app.name }, endpoint: null, commands: 0 };
    if (origin) {
      const endpoint = origin + '/';
      if (app.interactions_endpoint_url === endpoint) result.endpoint = { url: endpoint, changed: false };
      else {
        try { await this.rest.call('PATCH', '/applications/@me', { interactions_endpoint_url: endpoint }); result.endpoint = { url: endpoint, changed: true }; }
        catch (e) { result.endpoint = { url: endpoint, error: e.message.slice(0, 300) }; result.ok = false; }
      }
    }
    try {
      const list = await this.rest.registerCommands(registrationJSON(this.bot.registry, { lang: this.env.COMMAND_LANG === 'en' ? 'en' : 'zh' }), String(body.guild || ''));
      result.commands = (list || []).length;
    } catch (e) { result.commandsError = e.message.slice(0, 300); result.ok = false; }
    result.invite = `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot%20applications.commands&permissions=277025508416`;
    return json(result, result.ok ? 200 : 502);
  }

  /* 回傳要給 Discord 的互動回應物件（type 4/5/6/7/8/9） */
  /* opts.t0：請求抵達的時間（延遲期限從這裡算）；opts.pre：冷啟動時已經先回了的延遲型別（5／6），結果全部走 REST */
  async handle(i, { t0 = Date.now(), pre = 0 } = {}) {
    const parsed = parseInteraction(i);
    if (!parsed) return { type: 4, data: { content: '不支援的互動型別。', flags: 64 } };
    const { kind, input } = parsed;
    if (kind === 'autocomplete') return { type: 8, data: { choices: await this.bot.runAutocomplete(input) } };
    const token = i.token, rest = this.rest, isComponent = kind !== 'command';
    let responded = !!pre, deferType = pre, deferredEphemeral = false, editedOriginal = false, resolveResp;
    const respP = new Promise(r => { resolveResp = r; });
    const first = (type, data) => { if (responded) return false; responded = true; resolveResp(data === undefined ? { type } : { type, data }); return true; };
    const defer = ephemeral => { const t = isComponent ? 6 : 5; if (first(t, ephemeral ? { flags: 64 } : undefined)) { deferType = t; deferredEphemeral = !!ephemeral; } };
    const io = {
      reply: async msg => {
        if (first(4, toApi(msg))) return;
        // 指令先回了「延遲」（type 5）：第一次 reply 就是把那則佔位訊息改成結果。
        // 元件先回了「延遲更新」（type 6）：reply 要另開一則訊息，不能蓋掉按鈕所在的那則（例如「這不是你的按鈕」）。
        if (deferType === 5 && !editedOriginal) {
          editedOriginal = true;
          // 自動延遲的佔位訊息是公開的，改內容改不成「只有你看得到」：私下的回覆就把佔位刪掉，改發一則私人的後續訊息
          if (msg && typeof msg === 'object' && msg.ephemeral && !deferredEphemeral) {
            await rest.deleteOriginal(token).catch(() => {});
            return rest.followUp(token, msg);
          }
          return rest.editOriginal(token, msg);
        }
        return rest.followUp(token, msg);
      },
      update: async msg => { if (first(7, toApi(msg))) return; editedOriginal = true; return rest.editOriginal(token, msg); },
      followUp: async msg => rest.followUp(token, msg),
      edit: async msg => { editedOriginal = true; return rest.editOriginal(token, msg); },
      defer: async ephemeral => defer(ephemeral),
      showModal: async m => { first(9, m); },
      members: async () => input.guildId === 'dm' ? [] : rest.members(input.guildId).catch(() => []),
    };
    const run = (kind === 'command' ? this.bot.runCommand({ ...input, io }) : this.bot.runComponent(kind, { ...input, io }))
      .catch(e => console.error('[handle]', e))
      .then(() => this.persist());
    if (pre) { await run; return null; }
    let timer;
    const timeout = new Promise(r => { timer = setTimeout(() => r('timeout'), Math.max(0, t0 + this.deferMs - Date.now())); });
    await Promise.race([respP, run, timeout]);
    clearTimeout(timer);
    if (!responded) defer(false);   // 逾時：先回延遲，功能跑完再用 REST 補結果
    return respP;
  }
}
