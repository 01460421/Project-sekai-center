/* Cloudflare Workers 版（HTTP 互動）端對端：用假的 Durable Object storage 與假的 Discord REST，
   真的產 Ed25519 金鑰簽請求，走完整條 fetch → 驗簽 → DO → 核心 → 互動回應。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { BotDO, DOStore } from '../src/worker.js';
import { verifyDiscordRequest, parseInteraction, hexToBytes } from '../src/core/discord-http.js';
import { BLOCKED_MSG } from '../src/core/bot.js';
// 網站那邊真正用的簽章器：用它簽、讓機器人驗，證明兩邊的演算法對得上（不是各自跟自己對）
import { signAdmin } from '../../worker/src/botadm-core.js';

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const PUBLIC_KEY = hex(await crypto.subtle.exportKey('raw', keys.publicKey));
const USER = { id: '100000000000000001', username: 'alice', global_name: 'Alice', avatar: null };
const GUILD = '900000000000000001', CHANNEL = '800000000000000001';

/* 假的 DO storage（Map） */
function fakeStorage(map = new Map()) {
  return { map, async list() { return new Map(map); }, async put(k, v) { if (typeof k === 'object') for (const [kk, vv] of Object.entries(k)) map.set(kk, structuredClone(vv)); else map.set(k, structuredClone(v)); }, async get(k) { return map.get(k); }, async delete(k) { for (const kk of Array.isArray(k) ? k : [k]) map.delete(kk); } };
}
const ADMIN_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const byId = (a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
const jres = (v, status = 200) => new Response(JSON.stringify(v), { status });
/* 假的環境：一個 DO 實例、記錄所有 REST 呼叫。
   env.dc：假 Discord 的狀態（機器人所在的伺服器、伺服器物件、成員、頻道），網站管理的測試會改它 */
function makeEnv({ storage = fakeStorage(), deferMs = 2200, noSecrets = false, adminSecret = ADMIN_SECRET } = {}) {
  const calls = [];
  const dc = { guilds: [{ id: GUILD, name: '測試伺服器' }], info: {}, members: {}, channels: {} };
  const FETCH = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null, auth: init.headers.Authorization });
    const path = url.replace(/^https:\/\/discord\.com\/api\/v10/, '');
    let m;
    if (url.includes('/commands')) return new Response(JSON.stringify(Array(100).fill({})), { status: 200 });
    // 具體的路徑要排在下面籠統的 '/members'、'/users/@me/guilds' 之前：那兩個是用 includes 比對，會把這些也吃掉
    if (init.method === 'DELETE' && (m = /^\/users\/@me\/guilds\/(\d+)$/.exec(path))) {
      const i = dc.guilds.findIndex(g => g.id === m[1]);
      if (i < 0) return jres({ message: 'Unknown Guild', code: 10004 }, 404);
      dc.guilds.splice(i, 1); return new Response(null, { status: 204 });
    }
    if (init.method === 'GET' && (m = /^\/users\/@me\/guilds\?(.*)$/.exec(path))) {
      const q = new URLSearchParams(m[1]), limit = Number(q.get('limit')) || 200, after = q.get('after');
      const list = [...dc.guilds].sort(byId).filter(g => !after || BigInt(g.id) > BigInt(after)).slice(0, limit);
      return jres(list);
    }
    if ((m = /^\/guilds\/(\d+)\/members\/(\d+)$/.exec(path))) {
      const mem = dc.members[`${m[1]}:${m[2]}`];
      return mem ? jres({ user: { id: m[2] }, roles: [], ...mem }) : jres({ message: 'Unknown Member', code: 10007 }, 404);
    }
    if ((m = /^\/guilds\/(\d+)\/channels$/.exec(path))) return jres(dc.channels[m[1]] || []);
    if ((m = /^\/guilds\/(\d+)(\?.*)?$/.exec(path))) return dc.info[m[1]] ? jres(dc.info[m[1]]) : jres({ message: 'Unknown Guild', code: 10004 }, 404);
    if (url.includes('/members')) return new Response(JSON.stringify([{ user: USER }, { user: { id: '2', username: 'bob' } }]), { status: 200 });
    if (url.includes('/users/@me/guilds')) return new Response(JSON.stringify([{ id: GUILD }]), { status: 200 });
    if (url.endsWith('/applications/@me') && init.method === 'GET') {
      if (init.headers.Authorization === 'Bot other-app') return new Response(JSON.stringify({ id: '999', name: 'Other', verify_key: PUBLIC_KEY }), { status: 200 });
      if (init.headers.Authorization !== 'Bot good-token') return new Response('{"message":"401: Unauthorized"}', { status: 401 });
      return new Response(JSON.stringify({ id: '123', name: 'SEKAI Bot', verify_key: PUBLIC_KEY, interactions_endpoint_url: null }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  };
  const env = noSecrets ? { REGISTER_SECRET: 'sekret', DEFER_MS: String(deferMs), FETCH, PRESENCE: '0' } : { DISCORD_PUBLIC_KEY: PUBLIC_KEY, DISCORD_TOKEN: 'tok', APP_ID: '123', REGISTER_SECRET: 'sekret', DEFER_MS: String(deferMs), FETCH, PRESENCE: '0' };
  if (adminSecret) env.BOT_ADMIN_SECRET = adminSecret;
  let instance = null;
  const waits = [];
  // 只建 DO 實例、不送請求（不會載入資料）：管理 API 的測試要讓「DO 開機時間」早於簽章時間
  env.boot = () => { if (!instance) instance = new BotDO({ storage, waitUntil: p => waits.push(p) }, env); return instance; };
  env.BOT = { idFromName: n => n, get: () => ({ fetch: (url, init) => env.boot().fetch(new Request(url, init)) }) };
  env.calls = calls; env.storage = storage; env.instance = () => instance; env.dc = dc; env.waits = waits;
  return env;
}
async function signed(body, { badSig = false } = {}) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = badSig ? '00'.repeat(64) : hex(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(ts + body)));
  return new Request('https://bot.example/', { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-signature-ed25519': sig, 'x-signature-timestamp': ts } });
}
const base = extra => ({ id: String(Date.now()), token: 'itoken', application_id: '123', guild_id: GUILD, channel_id: CHANNEL, member: { user: USER, nick: null, permissions: '32', roles: [] }, ...extra });
const command = (name, options = [], sub) => base({ type: 2, data: { name, options: sub ? [{ type: 1, name: sub, options }] : options } });
const button = custom_id => base({ type: 3, data: { custom_id, component_type: 2 }, message: { content: '', embeds: [], components: [] } });
const modal = (custom_id, fields) => base({ type: 5, data: { custom_id, components: Object.entries(fields).map(([k, v]) => ({ type: 1, components: [{ type: 4, custom_id: k, value: v }] })) }, message: { content: '', embeds: [], components: [] } });
async function send(env, payload, opts) { const res = await worker.fetch(await signed(JSON.stringify(payload), opts), env); return { status: res.status, body: res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text() }; }
const buttonsOf = data => (data.components || []).flatMap(r => r.components).filter(c => c.type === 2).map(c => c.custom_id);

test('驗簽：正確金鑰通過、錯誤簽章拒絕、PING 回 type 1', async () => {
  const env = makeEnv();
  assert.equal((await send(env, { type: 1 }, { badSig: true })).status, 401);
  const ping = await send(env, { type: 1 }); assert.equal(ping.status, 200); assert.deepEqual(ping.body, { type: 1 });
  assert.equal(await verifyDiscordRequest('zz', '1', 'x', 'yy'), false);
  assert.equal(hexToBytes('0aff').length, 2);
});

test('斜線指令 → type 4；同一天同一問題塔羅相同', async () => {
  const env = makeEnv();
  const r = await send(env, command('coin')); assert.equal(r.status, 200); assert.equal(r.body.type, 4); assert.match(r.body.data.content, /🪙/);
  const a = await send(env, command('tarot', [{ type: 3, name: 'spread', value: 'three' }, { type: 3, name: 'question', value: '工作' }]));
  const b = await send(env, command('tarot', [{ type: 3, name: 'spread', value: 'three' }, { type: 3, name: 'question', value: '工作' }]));
  assert.equal(a.body.data.embeds[0].description, b.body.data.embeds[0].description);
  const sub = await send(env, command('bank', [], 'info')); assert.match(sub.body.data.content, /銀行/);
});

test('按鈕 → type 7、表單 → type 9 再 type 7、自動完成 → type 8', async () => {
  const env = makeEnv();
  const t = await send(env, command('tictactoe')); const [cell] = buttonsOf(t.body.data);
  const p = await send(env, button(cell)); assert.equal(p.body.type, 7); assert.match(p.body.data.content, /井字/);
  const w = await send(env, command('wordle')); const [open] = buttonsOf(w.body.data);
  const m = await send(env, button(open)); assert.equal(m.body.type, 9); assert.match(m.body.data.custom_id, /^wordle:guess:/);
  const g = await send(env, modal(m.body.data.custom_id, { g: 'crane' })); assert.equal(g.body.type, 7); assert.match(g.body.data.content, /🟩|🟨|⬛/);
  const ac = await send(env, base({ type: 4, data: { name: 'song', options: [{ type: 3, name: 'title', value: 'tell', focused: true }] } }));
  assert.equal(ac.body.type, 8); assert.ok(ac.body.data.choices.some(c => /Tell Your World/i.test(c.name)));
});

test('狀態寫進 storage，重新建立 DO 後還在', async () => {
  const storage = fakeStorage();
  const env1 = makeEnv({ storage });
  const d = await send(env1, command('daily')); assert.match(d.body.data.embeds[0].title, /簽到成功/);
  await new Promise(r => setTimeout(r, 20));   // flush 在回應後才完成
  assert.ok(storage.map.has(`u:${GUILD}:${USER.id}`), '玩家鍵要寫回'); assert.ok(storage.map.has(`g:${GUILD}`), '伺服器鍵要寫回');
  const env2 = makeEnv({ storage });
  const b = await send(env2, command('balance')); assert.match(b.body.data.content, /1[1-9]\d/);
  const again = await send(env2, command('daily')); assert.match(again.body.data.content, /簽過了/);
});

test('cron tick：到期的提醒用 REST 送到頻道；health 有統計', async () => {
  const env = makeEnv();
  await send(env, command('remind', [{ type: 4, name: 'minutes', value: 1 }, { type: 3, name: 'text', value: '喝水' }], 'set'));
  await new Promise(r => setTimeout(r, 20));
  env.instance().store.global('reminders')[0].at = Date.now() - 1;
  await worker.scheduled({}, env, { waitUntil: p => p });
  await new Promise(r => setTimeout(r, 20));
  const sent = env.calls.find(c => c.method === 'POST' && c.url.includes(`/channels/${CHANNEL}/messages`));
  assert.ok(sent, '應該送出提醒'); assert.match(sent.body.content, /喝水/);
  const h = await worker.fetch(new Request('https://bot.example/health'), env); const hb = await h.json(); assert.equal(hb.features, 100); assert.ok(hb.users >= 1);
});

test('/register 需要密鑰，成功時 PUT 100 個指令', async () => {
  const env = makeEnv();
  assert.equal((await worker.fetch(new Request('https://bot.example/register', { method: 'POST' }), env)).status, 401);
  const r = await worker.fetch(new Request('https://bot.example/register?guild=' + GUILD, { method: 'POST', headers: { authorization: 'Bearer sekret' } }), env);
  assert.deepEqual(await r.json(), { registered: 100, guild: GUILD });
  const put = env.calls.find(c => c.method === 'PUT'); assert.ok(put.url.endsWith(`/guilds/${GUILD}/commands`)); assert.equal(put.body.length, 100); assert.ok(put.body.every(c => Array.isArray(c.contexts)));
  const tarot = put.body.find(c => c.name === '塔羅'); assert.ok(tarot, '註冊的是中文名'); assert.equal(tarot.name_localizations['en-US'], 'tarot');
});

test('功能跑太久：先回延遲（type 5），結果之後 PATCH @original', async () => {
  const env = makeEnv({ deferMs: 150 });
  await send(env, { type: 1 });
  env.BOT.get().fetch('https://bot/health');   // 讓 DO 實例存在
  await new Promise(r => setTimeout(r, 20));
  env.instance().bot.registry.add({ name: 'slowtest', description: 'slow', category: 'fun', guildOnly: false, async run(ctx) { await new Promise(r => setTimeout(r, 300)); await ctx.reply({ content: '晚到的結果' }); } });
  const t0 = Date.now(); const r = await send(env, command('slowtest')); const dt = Date.now() - t0;
  assert.equal(r.body.type, 5); assert.ok(dt < 290, `應在逾時後立刻回延遲（${dt}ms）`);
  await new Promise(r => setTimeout(r, 400));
  const patch = env.calls.find(c => c.method === 'PATCH' && c.url.endsWith('/webhooks/123/itoken/messages/@original'));
  assert.ok(patch, '要用 REST 補上結果'); assert.equal(patch.body.content, '晚到的結果');
});

test('/bootstrap：只憑 Bot token 完成設定，之後互動可驗簽；壞 token 拒絕；不接受別的應用程式', async () => {
  const storage = fakeStorage();
  const env = makeEnv({ storage, noSecrets: true });
  const before = await send(env, { type: 1 }); assert.equal(before.status, 401); assert.match(before.body, /bootstrap/);
  const bad = await worker.fetch(new Request('https://pjsk-bot.example.workers.dev/bootstrap', { method: 'POST', body: JSON.stringify({ token: 'nope' }) }), env); assert.equal(bad.status, 401);
  const r = await worker.fetch(new Request('https://pjsk-bot.example.workers.dev/bootstrap', { method: 'POST', body: JSON.stringify({ token: 'good-token' }) }), env);
  const rb = await r.json(); assert.equal(r.status, 200, JSON.stringify(rb));
  assert.deepEqual(rb.app, { id: '123', name: 'SEKAI Bot' }); assert.equal(rb.commands, 100); assert.deepEqual(rb.endpoint, { url: 'https://pjsk-bot.example.workers.dev/', changed: true }); assert.match(rb.invite, /client_id=123/);
  const patch = env.calls.find(c => c.method === 'PATCH' && c.url.endsWith('/applications/@me')); assert.equal(patch.body.interactions_endpoint_url, 'https://pjsk-bot.example.workers.dev/'); assert.equal(patch.auth, 'Bot good-token');
  assert.equal(storage.map.get('cfg').appId, '123');
  const ping = await send(env, { type: 1 }); assert.deepEqual(ping.body, { type: 1 });
  const coin = await send(env, command('coin')); assert.equal(coin.body.type, 4);
  const other = await worker.fetch(new Request('https://pjsk-bot.example.workers.dev/bootstrap', { method: 'POST', body: JSON.stringify({ token: 'other-app' }) }), env); assert.equal(other.status, 403);
  // 重新建立 DO：設定從 storage 讀回
  const env2 = makeEnv({ storage, noSecrets: true });
  const h = await (await worker.fetch(new Request('https://bot.example/health'), env2)).json(); assert.equal(h.configured, true); assert.equal(h.app.id, '123');
  const again = await send(env2, command('coin')); assert.equal(again.body.type, 4);
});

test('/setup 是一個可以貼 token 的網頁', async () => {
  const env = makeEnv({ noSecrets: true });
  const r = await worker.fetch(new Request('https://bot.example/setup'), env);
  assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /text\/html/);
  const html = await r.text(); assert.match(html, /Bot token/); assert.match(html, /\/bootstrap/);
});

test('parseInteraction：使用者、權限、選項、resolved 使用者與頻道', () => {
  const p = parseInteraction(base({ type: 2, data: { name: 'pay', options: [{ type: 6, name: 'user', value: '2' }, { type: 4, name: 'amount', value: 5 }, { type: 7, name: 'ch', value: '77' }], resolved: { users: { 2: { id: '2', username: 'bob', avatar: 'abc' } }, members: { 2: { nick: 'Bobby' } }, channels: { 77: { name: 'general' } } } } }));
  assert.equal(p.kind, 'command'); assert.equal(p.input.user.name, 'Alice'); assert.equal(p.input.member.admin, true);
  assert.equal(p.input.options.user.name, 'Bobby'); assert.match(p.input.options.user.avatar, /avatars\/2\/abc\.png/); assert.equal(p.input.options.amount, 5); assert.equal(p.input.options.ch.name, 'general');
  const dm = parseInteraction({ type: 2, id: '1', user: USER, data: { name: 'help' } }); assert.equal(dm.input.guildId, 'dm'); assert.equal(dm.input.member.admin, false);
  assert.equal(parseInteraction({ type: 99, user: USER }), null);
});

test('DOStore 只寫回碰到的鍵', async () => {
  const storage = fakeStorage(); const s = new DOStore(storage); await s.load();
  s.user('g', 'a').crystals = 5; s.guild('g'); await s.flush();
  assert.deepEqual([...storage.map.keys()].sort(), ['g:g', 'u:g:a']);
  s.data.users['g:zzz'] = { crystals: 1 }; await s.flush(); assert.ok(!storage.map.has('u:g:zzz'), '沒透過 user() 碰到的不寫');
});

test('進行中的遊戲、測驗、猜數字與冷卻在 DO 重建（休眠醒來）後都還在；玩完的從 storage 刪掉', async () => {
  const storage = fakeStorage();
  const env1 = makeEnv({ storage });
  const t = await send(env1, command('tictactoe'));
  const p1 = await send(env1, button(buttonsOf(t.body.data)[0])); assert.equal(p1.body.type, 7);
  const m = await send(env1, command('mbti', [], 'test'));
  const a1 = await send(env1, button(buttonsOf(m.body.data)[0])); assert.match(a1.body.data.embeds[0].title, /2\/16/);
  await send(env1, command('guess', [{ type: 4, name: 'max', value: 10 }], 'start'));
  const c1 = await send(env1, command('confess', [{ type: 3, name: 'text', value: '嗨' }])); assert.match(c1.body.data.content, /已匿名送出/);
  await new Promise(r => setTimeout(r, 30));   // persist 在回應後才完成
  const skeys = [...storage.map.keys()].filter(k => k.startsWith('s:'));
  assert.ok(skeys.some(k => k.startsWith('s:tictactoe:')) && skeys.some(k => k.startsWith('s:mbti:')), `進行中的 session 要寫進 storage：${skeys}`);
  assert.ok(storage.map.has('cd'), '冷卻要寫進 storage');
  assert.ok(storage.map.get(`u:${GUILD}:${USER.id}`).guess, '猜數字的那一局要在玩家紀錄裡');

  // 模擬 DO 休眠後醒來：全新的實例、同一份 storage
  const env2 = makeEnv({ storage });
  const enabled = p1.body.data.components.flatMap(r => r.components).filter(c => c.type === 2 && !c.disabled).map(c => c.custom_id);
  const p2 = await send(env2, button(enabled[0])); assert.equal(p2.body.type, 7); assert.match(p2.body.data.content, /井字/); assert.doesNotMatch(p2.body.data.content, /過期/);
  const a2 = await send(env2, button(buttonsOf(a1.body.data)[0])); assert.match(a2.body.data.embeds[0].title, /3\/16/);
  const g = await send(env2, command('guess', [{ type: 4, name: 'number', value: 5 }], 'try')); assert.match(g.body.data.content, /再大|再小|答對/);
  const c2 = await send(env2, command('confess', [{ type: 3, name: 'text', value: '嗨' }])); assert.match(c2.body.data.content, /冷卻中/);

  // 井字玩到結束：session 從 storage 移除
  let msg = p2.body.data, guard = 0;
  while (guard++ < 10) { const btns = msg.components.flatMap(r => r.components).filter(c => c.type === 2 && !c.disabled); if (!btns.length) break; msg = (await send(env2, button(btns[0].custom_id))).body.data; }
  assert.match(msg.content, /獲勝|平手/); assert.doesNotMatch(msg.content, /<@bot>/);
  await new Promise(r => setTimeout(r, 30));
  assert.ok(![...storage.map.keys()].some(k => k.startsWith('s:tictactoe:')), '結束的遊戲要從 storage 刪掉');
  assert.ok([...storage.map.keys()].some(k => k.startsWith('s:mbti:')), '還沒答完的測驗要留著');
  const h = await (await worker.fetch(new Request('https://bot.example/health'), env2)).json(); assert.ok(h.sessions >= 1);
});

test('元件逾時：先回 type 6，之後的 reply 另開訊息（followUp），不蓋掉按鈕所在的訊息', async () => {
  const env = makeEnv({ deferMs: 150 });
  await send(env, { type: 1 });
  await new Promise(r => setTimeout(r, 20));
  env.instance().bot.registry.add({
    name: 'slowbtn', description: 'slow', category: 'fun', guildOnly: false,
    async run(ctx) { await ctx.reply({ content: 'x', components: [{ type: 1, components: [{ type: 2, style: 1, label: 'go', custom_id: 'slowbtn:go' }] }] }); },
    buttons: { async go(ctx) { await new Promise(r => setTimeout(r, 300)); await ctx.reply({ content: '這不是你的按鈕', ephemeral: true }); } },
  });
  const r = await send(env, button('slowbtn:go')); assert.equal(r.body.type, 6);
  await new Promise(r => setTimeout(r, 400));
  const fu = env.calls.find(c => c.method === 'POST' && c.url.endsWith('/webhooks/123/itoken'));
  assert.ok(fu, '要用 followUp 另開訊息'); assert.equal(fu.body.content, '這不是你的按鈕'); assert.equal(fu.body.flags, 64);
  assert.ok(!env.calls.some(c => c.method === 'PATCH' && c.url.includes('@original')), '不能改掉按鈕所在的原訊息');
});

test('Workers 版 /chat：先回 type 5，Claude 回完再 PATCH @original；記憶寫進 storage', async () => {
  const { createAI } = await import('../src/core/ai.js');
  const storage = fakeStorage(); const env = makeEnv({ storage, deferMs: 150 });
  await send(env, { type: 1 });
  await new Promise(r => setTimeout(r, 20));
  const inst = env.instance();
  const client = { calls: [], beta: { messages: { create: async p => { client.calls.push(p); await new Promise(r => setTimeout(r, 250)); return { stop_reason: 'end_turn', content: [{ type: 'text', text: '嗨嗨' }] }; } } } };
  inst.bot.ai = createAI({ ANTHROPIC_API_KEY: 'x' }, { store: inst.store, client });
  const r = await send(env, command('chat', [{ type: 3, name: 'text', value: '哈囉' }]));
  assert.equal(r.body.type, 5, '要先延遲');
  await new Promise(r => setTimeout(r, 500));
  const patch = env.calls.find(c => c.method === 'PATCH' && c.url.endsWith('/messages/@original'));
  assert.ok(patch, '結果要 PATCH @original'); assert.match(patch.body.content, /> 哈囉\n嗨嗨/); assert.equal(patch.body.components.length, 1);
  assert.equal(storage.map.get(`u:${GUILD}:${USER.id}`).chat.log.length, 2, '記憶要落地');
});

test('在線保持器：設定好 token 後 DO 會連 Gateway 並 identify；/health 回報狀態；/bootstrap 後也會啟動', async () => {
  const sockets = [];
  const WS_CONNECT = async url => { const ws = { url, sent: [], h: {}, addEventListener(e, f) { this.h[e] = f; }, send(s) { this.sent.push(JSON.parse(s)); }, close() {} }; sockets.push(ws); return ws; };
  const env = makeEnv(); env.PRESENCE = '1'; env.WS_CONNECT = WS_CONNECT; env.PRESENCE_TEXT = '測試中';
  const h1 = await (await worker.fetch(new Request('https://bot.example/health'), env)).json();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(h1.presence.enabled, true); assert.equal(sockets.length, 1, '有 token 就開 Gateway 連線');
  sockets[0].h.message({ data: JSON.stringify({ op: 10, d: { heartbeat_interval: 41250 } }) });
  const idf = sockets[0].sent.find(p => p.op === 2); assert.equal(idf.d.token, 'tok'); assert.equal(idf.d.intents, 0); assert.equal(idf.d.presence.activities[0].name, '測試中');
  sockets[0].h.message({ data: JSON.stringify({ op: 0, t: 'READY', s: 1, d: { session_id: 's1', resume_gateway_url: 'wss://r.example' } }) });
  const h2 = await (await worker.fetch(new Request('https://bot.example/health'), env)).json(); assert.equal(h2.presence.connected, true);
  await worker.scheduled({}, env, { waitUntil: p => p }); await new Promise(r => setTimeout(r, 10)); assert.equal(sockets.length, 1, 'tick 不會重複連');
  // 沒 token 的 DO：/bootstrap 之後才連
  const sockets2 = []; const env2 = makeEnv({ noSecrets: true }); env2.PRESENCE = '1'; env2.WS_CONNECT = async url => { const ws = { url, sent: [], h: {}, addEventListener(e, f) { this.h[e] = f; }, send() {}, close() {} }; sockets2.push(ws); return ws; };
  await worker.fetch(new Request('https://bot.example/health'), env2); await new Promise(r => setTimeout(r, 10)); assert.equal(sockets2.length, 0);
  await worker.fetch(new Request('https://pjsk-bot.example.workers.dev/bootstrap', { method: 'POST', body: JSON.stringify({ token: 'good-token' }) }), env2); await new Promise(r => setTimeout(r, 10));
  assert.equal(sockets2.length, 1, 'bootstrap 後啟動在線保持器');
});

test('自動延遲（公開）之後的私人回覆：刪掉佔位訊息、改發只有本人看得到的 followUp，不會公開洩漏', async () => {
  const env = makeEnv({ deferMs: 100 });
  await send(env, { type: 1 }); await new Promise(r => setTimeout(r, 20));
  env.instance().bot.registry.add({ name: 'slowpriv', description: 'slow', category: 'fun', guildOnly: false,
    async run(ctx) { await new Promise(r => setTimeout(r, 200)); await ctx.reply({ content: '只有你看得到', ephemeral: true }); } });
  const r = await send(env, command('slowpriv')); assert.equal(r.body.type, 5); assert.equal(r.body.data, undefined, '自動延遲是公開的');
  await new Promise(r => setTimeout(r, 350));
  assert.ok(env.calls.some(c => c.method === 'DELETE' && c.url.endsWith('/messages/@original')), '要刪掉公開的佔位');
  const fu = env.calls.find(c => c.method === 'POST' && c.url.endsWith('/webhooks/123/itoken'));
  assert.ok(fu && fu.body.flags === 64 && fu.body.content === '只有你看得到', '改發私人 followUp');
  assert.ok(!env.calls.some(c => c.method === 'PATCH' && c.url.includes('@original')), '不能把私人內容 PATCH 到公開訊息');
});

test('冷啟動讀資料太久：期限從請求抵達算，先回延遲（type 5），讀完再用 REST 補結果', async () => {
  const slow = fakeStorage();
  const list = slow.list.bind(slow); slow.list = async () => { await new Promise(r => setTimeout(r, 300)); return list(); };
  const env = makeEnv({ storage: slow, deferMs: 100 });
  const r = await send(env, command('coin'));
  assert.equal(r.body.type, 5, '還沒載完就先延遲');
  await new Promise(r => setTimeout(r, 500));
  assert.ok(env.calls.some(c => c.method === 'PATCH' && c.url.endsWith('/messages/@original')), '載完後補上結果');
});

test('Discord REST：429 照 retry_after 等了再試、5xx 重試一次、400 直接失敗', async () => {
  const { createRest } = await import('../src/core/discord-http.js');
  const seq = [new Response('{"retry_after":0.2}', { status: 429 }), new Response('oops', { status: 502 }), new Response('{"id":"1"}', { status: 200 })];
  const waits = [];
  const rest = createRest({ token: 't', appId: '1', fetchImpl: async () => seq.shift(), wait: async ms => { waits.push(ms); } });
  assert.deepEqual(await rest.call('GET', '/x'), { id: '1' });
  assert.deepEqual(waits, [250, 500], '429 等 retry_after（最少 250ms），502 等 500ms');
  const bad = createRest({ token: 't', appId: '1', fetchImpl: async () => new Response('{"message":"bad"}', { status: 400 }), wait: async () => {} });
  await assert.rejects(bad.call('POST', '/x', {}), /400/);
});

test('/bootstrap：有設 BOOTSTRAP_SECRET 就要帶對密鑰，沒帶或帶錯都不會去問 Discord、也不會綁定', async () => {
  const storage = fakeStorage();
  const env = makeEnv({ storage, noSecrets: true }); env.BOOTSTRAP_SECRET = 'deploy-key';
  const post = headers => worker.fetch(new Request('https://pjsk-bot.example.workers.dev/bootstrap', { method: 'POST', headers, body: JSON.stringify({ token: 'good-token' }) }), env);
  const none = await post({}); assert.equal(none.status, 401); assert.match((await none.json()).error, /BOOTSTRAP_SECRET/);
  assert.equal((await post({ authorization: 'Bearer nope' })).status, 401);
  assert.equal((await post({ authorization: 'Bearer deploy-key-x' })).status, 401);
  assert.equal(env.calls.length, 0, '密鑰不對就不碰 Discord'); assert.equal(storage.map.has('cfg'), false);
  const ok = await post({ authorization: 'Bearer deploy-key' }); assert.equal(ok.status, 200); assert.equal(storage.map.get('cfg').appId, '123');
  const html = await (await worker.fetch(new Request('https://bot.example/setup'), env)).text(); assert.match(html, /location\.hash/, '/setup 從網址 # 帶密鑰');
});

test('storage 寫入失敗：碰過的鍵留著，下一次再寫；載入失敗不會卡死之後的請求', async () => {
  const storage = fakeStorage(); const put = storage.put.bind(storage); let fail = true;
  storage.put = async (k, v) => { if (fail) throw new Error('storage down'); return put(k, v); };
  const store = new DOStore(storage); store.user('g', 'u').crystals = 7;
  await assert.rejects(store.flush(), /storage down/); assert.equal(store.touched.has('u:g:u'), true);
  fail = false; await store.flush(); assert.equal(storage.map.get('u:g:u').crystals, 7); assert.equal(store.touched.size, 0);
  // 第一次 list() 失敗 → 500；第二次請求要能重新載入
  const flaky = fakeStorage(); const list = flaky.list.bind(flaky); let n = 0; flaky.list = async () => { if (n++ === 0) throw new Error('list down'); return list(); };
  const env = makeEnv({ storage: flaky });
  assert.equal((await worker.fetch(new Request('https://bot.example/health'), env)).status, 500);
  const h = await worker.fetch(new Request('https://bot.example/health'), env); assert.equal(h.status, 200); assert.equal((await h.json()).ok, true);
});

test('registerCommands：伺服器 ID 不是純數字就拒絕，不會拼進 Discord 路徑', async () => {
  const { createRest } = await import('../src/core/discord-http.js');
  const urls = []; const rest = createRest({ token: 't', appId: '1', fetchImpl: async url => { urls.push(url); return new Response('[]', { status: 200 }); } });
  await assert.rejects(rest.registerCommands([], '123/../../channels/9'), /伺服器 ID/); assert.equal(urls.length, 0);
  await rest.registerCommands([], '900000000000000001'); assert.match(urls[0], /\/applications\/1\/guilds\/900000000000000001\/commands$/);
  await rest.registerCommands([], ''); assert.match(urls[1], /\/applications\/1\/commands$/);
});

test('計數器名稱叫 __proto__：寫進 DO storage、DO 重建後讀回還是自己的屬性', async () => {
  const storage = fakeStorage(); const s = new DOStore(storage); await s.load();
  const g = s.guild('g');
  Object.defineProperty(g.counters, '__proto__', { value: { v: 7, by: {} }, enumerable: true, writable: true, configurable: true });
  await s.flush();
  const s2 = new DOStore(storage); await s2.load(); const c = s2.guild('g').counters;
  assert.equal(Object.hasOwn(c, '__proto__'), true); assert.equal(c['__proto__'].v, 7); assert.equal(Object.getPrototypeOf(c), Object.prototype);
  // 伺服器 ID、玩家鍵本身也不能掉進原型：鍵是 Discord 給的數字 ID，這裡確認就算不是也只會是自己的屬性
  assert.equal(Object.hasOwn(s2.data.guilds, 'g'), true); assert.equal(Object.hasOwn(s2.data.guilds, '__proto__'), false);
});

test('/tick：伺服器數用翻頁數（每頁 200、最多 10 頁），超過 2000 才標記「至少這麼多」', async () => {
  const env = makeEnv();
  const ids = n => Array.from({ length: n }, (_, i) => ({ id: String(700000000000000000n + BigInt(i)), name: 'g' + i }));
  const tick = async () => { const jobs = []; await worker.scheduled({}, env, { waitUntil: p => jobs.push(p) }); await Promise.all(jobs); };
  env.dc.guilds = ids(450);
  await tick();
  const bot = env.instance().bot; assert.equal(bot.guildCount, 450); assert.equal(bot.guildCountCapped, false);
  const pages = env.calls.filter(c => c.method === 'GET' && c.url.includes('/users/@me/guilds?'));
  assert.equal(pages.length, 3, '200＋200＋50 三頁'); assert.match(pages[1].url, /after=700000000000000199/); assert.match(pages[0].url, /with_counts=true/);
  env.dc.guilds = ids(2001); env.instance().ticks = 30;
  await tick();
  assert.equal(bot.guildCount, 2000); assert.equal(bot.guildCountCapped, true);
  env.dc.guilds = ids(3); env.instance().ticks = 31;   // 不是第 30 次：不重數
  await tick(); assert.equal(bot.guildCount, 2000);
  env.instance().ticks = 60; await tick(); assert.equal(bot.guildCount, 3); assert.equal(bot.guildCountCapped, false);
});

test('/setup 頁面是網頁：不放彩色 emoji', async () => {
  const html = await (await worker.fetch(new Request('https://bot.example/setup'), makeEnv())).text();
  assert.doesNotMatch(html, /[\u{1F000}-\u{1FFFF}\u{2600}-\u{26FF}\u{2700}-\u{2712}\u{2714}\u{2716}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/u);
  assert.match(html, /✓ 完成/); assert.match(html, /✕ /);
});

/* ---------------- 網站「機器人管理」：POST /admin/<op> ---------------- */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const DC = '300000000000000003';                          // 一般管理員的 Discord id
const ROLE_MANAGE = '700000000000000001', ROLE_ADMIN = '700000000000000002';
const CH1 = '810000000000000001', CH_FOREIGN = '819999999999999999';
const ownerActor = { uid: 'site-owner', name: '站長', dc: null, own: 1 };
const adminActor = { uid: 'site-u2', name: '管理員', dc: DC, own: 0 };
/* 用網站的 signAdmin 簽、走 worker.fetch 整條路。先建好 DO（不載資料）再簽：DO 開機前簽的會被當成過期 */
async function adminCall(env, op, body, { secret = ADMIN_SECRET, raw, auth, headers = {}, method = 'POST' } = {}) {
  env.boot(); await sleep(2);
  const text = raw != null ? raw : JSON.stringify(body);
  const s = await signAdmin(secret, op, text);
  const res = await worker.fetch(new Request('https://bot.example/admin/' + op, { method, body: method === 'POST' ? text : undefined, headers: { 'content-type': 'application/json', authorization: auth != null ? auth : s.authorization, ...headers } }), env);
  const t = await res.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: res.status, body: j, text: t };
}
/* 假 Discord：DC 在 GUILD 有「管理伺服器」角色；頻道一個 */
function seedGuild(env, { perms = '32' } = {}) {
  env.dc.guilds = [{ id: GUILD, name: '測試伺服器', icon: null, approximate_member_count: 42 }];
  env.dc.info[GUILD] = { id: GUILD, name: '測試伺服器', owner_id: '1', roles: [{ id: GUILD, permissions: '0' }, { id: ROLE_MANAGE, permissions: perms }, { id: ROLE_ADMIN, permissions: '8' }] };
  env.dc.members[`${GUILD}:${DC}`] = { roles: [ROLE_MANAGE] };
  env.dc.channels[GUILD] = [{ id: CH1, name: 'general', type: 0, position: 0 }, { id: '810000000000000002', name: 'voice', type: 2, position: 1 }];
}

test('網站管理：沒設 BOT_ADMIN_SECRET（或太短）一律 503，不叫醒 DO；只收 POST', async () => {
  for (const adminSecret of ['', 'short-secret']) {
    const env = makeEnv({ adminSecret });
    const r = await worker.fetch(new Request('https://bot.example/admin/info', { method: 'POST', body: '{}', headers: { authorization: 'SekaiAdmin ts=1,nonce=00,sig=00' } }), env);
    assert.equal(r.status, 503); const b = await r.json(); assert.equal(b.error, 'admin_not_configured'); assert.ok(b.message);
    assert.equal(env.instance(), null, '功能關閉時不建 DO');
  }
  const env = makeEnv();
  const g = await worker.fetch(new Request('https://bot.example/admin/info'), env);
  assert.equal(g.status, 405); assert.equal(g.headers.get('allow'), 'POST'); assert.equal((await g.json()).error, 'bad_request');
});

test('網站管理：用網站的簽章器簽的請求可以通過（設計的測試向量兩邊一致）', async () => {
  const body = '{"actor":{"uid":"u1","name":"A","dc":"111111111111111111","own":0},"gid":"222222222222222222"}';
  const v = await signAdmin(ADMIN_SECRET, 'guild', body, { ts: 1700000000000, nonce: '00112233445566778899aabbccddeeff' });
  assert.equal(v.bodyHash, '0a78619af17ee0916f2927d7ff7cdbf07f38711740ffde984fe69a88487d48d8');
  assert.equal(v.sig, 'eca00322607b8219733effc14eb418ad21a7e957a477464dd7c792a58880465c');
  const { createAdminVerifier } = await import('../src/core/admin-auth.js');
  const ver = createAdminVerifier({ secret: ADMIN_SECRET, bootMs: 0, now: () => 1700000000000 });
  assert.deepEqual(await ver.verify({ path: v.path, authorization: v.authorization, body }), { ok: true });
  const env = makeEnv();
  const info = await adminCall(env, 'info', {});
  assert.equal(info.status, 200, info.text);
  assert.equal(info.body.build, 'worker'); assert.deepEqual(info.body.app, { id: '123', name: '' }); assert.equal(info.body.schema_version, 1);
  assert.equal(info.body.guild_count, 1); assert.deepEqual(info.body.policy, { guild_destructive: 'leave+clear' });
});

test('網站管理：簽錯、改過內容、沒帶簽章、重放、DO 開機前簽的都回 401 bad_signature', async () => {
  const env = makeEnv();
  const wrong = await adminCall(env, 'info', {}, { secret: 'x'.repeat(40) });
  assert.equal(wrong.status, 401); assert.equal(wrong.body.error, 'bad_signature'); assert.equal(wrong.body.why, 'sig');
  const none = await adminCall(env, 'info', {}, { auth: '' }); assert.equal(none.status, 401); assert.equal(none.body.why, 'format');
  // 簽 A 送 B：body 原封不動到 DO 才驗得出來
  const s = await signAdmin(ADMIN_SECRET, 'info', '{}');
  const tamper = await worker.fetch(new Request('https://bot.example/admin/info', { method: 'POST', body: '{ }', headers: { authorization: s.authorization } }), env);
  assert.equal(tamper.status, 401); assert.equal((await tamper.json()).why, 'sig');
  // 簽的是 /admin/info、送到 /admin/guilds：路徑也在簽章裡
  const s2 = await signAdmin(ADMIN_SECRET, 'info', '{}');
  const path = await worker.fetch(new Request('https://bot.example/admin/guilds', { method: 'POST', body: '{}', headers: { authorization: s2.authorization } }), env);
  assert.equal(path.status, 401);
  // 重放：同一個請求送兩次
  const s3 = await signAdmin(ADMIN_SECRET, 'info', '{}');
  const mk = () => new Request('https://bot.example/admin/info', { method: 'POST', body: '{}', headers: { authorization: s3.authorization } });
  assert.equal((await worker.fetch(mk(), env)).status, 200);
  const again = await worker.fetch(mk(), env); assert.equal(again.status, 401); assert.equal((await again.json()).why, 'replay');
  // DO 開機前簽的：網站收到 stale 會重簽再送一次
  const env2 = makeEnv();
  const early = await signAdmin(ADMIN_SECRET, 'info', '{}'); await sleep(3);
  const st = await worker.fetch(new Request('https://bot.example/admin/info', { method: 'POST', body: '{}', headers: { authorization: early.authorization } }), env2);
  assert.equal(st.status, 401); assert.equal((await st.json()).why, 'stale');
  assert.equal((await adminCall(env2, 'info', {})).status, 200, '重簽之後就過');
});

test('網站管理：太大的 body 回 413（外層看 content-length，DO 裡再量實際長度）', async () => {
  const env = makeEnv();
  const big = JSON.stringify({ actor: ownerActor, pad: 'x'.repeat(70000) });
  const r = await worker.fetch(new Request('https://bot.example/admin/info', { method: 'POST', body: big, headers: { 'content-length': String(big.length), authorization: 'SekaiAdmin x' } }), env);
  assert.equal(r.status, 413); assert.equal((await r.json()).error, 'too_large'); assert.equal(env.instance(), null);
  env.boot(); await sleep(2);
  const s = await signAdmin(ADMIN_SECRET, 'info', big);
  const d = await env.BOT.get().fetch('https://bot/admin/info', { method: 'POST', body: big, headers: { authorization: s.authorization } });
  assert.equal(d.status, 413); assert.equal((await d.json()).error, 'too_large');
});

test('網站管理：出錯只回 internal，不洩漏 e.message；還沒設定 Discord 回 409', async () => {
  const storage = fakeStorage(); const list = storage.list.bind(storage); let n = 0;
  storage.list = async o => { if (n++ === 0) throw new Error('INTERNAL-DETAIL /var/secret'); return list(o); };
  const env = makeEnv({ storage });
  const r = await adminCall(env, 'info', {});
  assert.equal(r.status, 500); assert.equal(r.body.error, 'internal'); assert.doesNotMatch(r.text, /INTERNAL-DETAIL|secret/);
  assert.equal((await adminCall(env, 'info', {})).status, 200, '下一次請求重新載入');
  const bad = await adminCall(env, 'info', null, { raw: '{not json' }); assert.equal(bad.status, 400); assert.equal(bad.body.error, 'bad_request');
  const unk = await adminCall(env, 'nope', { actor: ownerActor }); assert.equal(unk.status, 400); assert.equal(unk.body.error, 'unknown_op');
  const fresh = makeEnv({ noSecrets: true });
  const nc = await adminCall(fresh, 'info', {}); assert.equal(nc.status, 409); assert.equal(nc.body.error, 'bot_not_configured');
});

test('網站管理端對端：伺服器管理員讀設定、改設定（頻道要是這個伺服器的）、權限不夠不能離開；寫進 storage', async () => {
  const env = makeEnv(); seedGuild(env);
  const list = await adminCall(env, 'guilds', { actor: adminActor, candidates: [GUILD, '123456789012'] });
  assert.equal(list.status, 200, list.text); assert.deepEqual(list.body.guilds, [{ gid: GUILD, name: '測試伺服器', icon: null }]);
  const g = await adminCall(env, 'guild', { actor: adminActor, gid: GUILD });
  assert.equal(g.status, 200, g.text); assert.equal(g.body.role, 'manage'); assert.deepEqual(g.body.channels, [{ id: CH1, name: 'general' }]);
  assert.equal(g.body.guild.members, 42); assert.equal(g.body.can.leave, false); assert.equal(g.body.settings.xp, true);
  assert.ok(env.calls.some(c => c.url.endsWith(`/guilds/${GUILD}/members/${DC}`)), '查成員走專用的端點');
  assert.ok(!env.storage.map.has(`g:${GUILD}`), '讀取不建立紀錄');
  const s1 = await adminCall(env, 'setting', { actor: adminActor, gid: GUILD, key: 'xp', value: false });
  assert.deepEqual(s1.body, { ok: true, key: 'xp', value: false, before: true });
  assert.equal(env.storage.map.get(`g:${GUILD}`).settings.xp, false, '回應前就已落地');
  const s2 = await adminCall(env, 'setting', { actor: adminActor, gid: GUILD, key: 'welcomeChannel', value: CH1 }); assert.equal(s2.status, 200, s2.text);
  const s3 = await adminCall(env, 'setting', { actor: adminActor, gid: GUILD, key: 'welcomeChannel', value: CH_FOREIGN });
  assert.equal(s3.status, 400); assert.equal(s3.body.error, 'bad_value'); assert.equal(s3.body.key, 'welcomeChannel');
  const lv = await adminCall(env, 'action', { actor: adminActor, gid: GUILD, action: 'leave', confirm: '測試伺服器', op_id: 'a1' });
  assert.equal(lv.status, 403); assert.equal(lv.body.error, 'need_full_admin');
  const stranger = await adminCall(env, 'guild', { actor: { ...adminActor, dc: '300000000000000099' }, gid: GUILD });
  assert.equal(stranger.status, 403); assert.equal(stranger.body.error, 'not_guild_admin');
  const pr = await adminCall(env, 'presence', { actor: adminActor }); assert.equal(pr.status, 403); assert.equal(pr.body.error, 'not_owner');
  // 有 ADMINISTRATOR 的成員可以讓機器人離開（ADMIN_GUILD_DESTRUCTIVE 預設 leave+clear）
  env.dc.members[`${GUILD}:${DC}`] = { roles: [ROLE_ADMIN] };
  const ok = await adminCall(env, 'action', { actor: adminActor, gid: GUILD, action: 'leave', confirm: GUILD.slice(-6), op_id: 'a2' });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.body.ok, true); assert.match(ok.body.invite, /client_id=123/);
  assert.ok(env.calls.some(c => c.method === 'DELETE' && c.url.endsWith(`/users/@me/guilds/${GUILD}`)));
  const rep = await adminCall(env, 'action', { actor: adminActor, gid: GUILD, action: 'leave', confirm: GUILD.slice(-6), op_id: 'a2' });
  assert.deepEqual(rep.body, ok.body, '同一個 op_id 回上次的結果');
});

test('網站管理：ADMIN_GUILD_DESTRUCTIVE=none 時伺服器管理員不能離開；BOT_OWNER_UIDS 限縮站台管理員', async () => {
  const env = makeEnv(); env.ADMIN_GUILD_DESTRUCTIVE = 'none'; env.BOT_OWNER_UIDS = 'site-owner'; seedGuild(env);
  env.dc.members[`${GUILD}:${DC}`] = { roles: [ROLE_ADMIN] };
  const info = await adminCall(env, 'info', {}); assert.deepEqual(info.body.policy, { guild_destructive: 'none' });
  const lv = await adminCall(env, 'action', { actor: adminActor, gid: GUILD, action: 'leave', confirm: '測試伺服器', op_id: 'p1' });
  assert.equal(lv.status, 403); assert.equal(lv.body.error, 'policy_off');
  const other = await adminCall(env, 'presence', { actor: { uid: 'another-admin', name: 'x', dc: null, own: 1 } });
  assert.equal(other.status, 403, '不在 BOT_OWNER_UIDS 的 own:1 不算站台管理員');
  assert.equal((await adminCall(env, 'presence', { actor: ownerActor })).status, 200);
});

test('網站管理：clear 把 g:／u: 鍵搬進 t: 回收區、t: 不會被載入；restore 搬回來', async () => {
  const storage = fakeStorage();
  const env = makeEnv({ storage }); seedGuild(env);
  await send(env, command('daily')); await sleep(20);
  assert.ok(storage.map.has(`u:${GUILD}:${USER.id}`) && storage.map.has(`g:${GUILD}`));
  const crystals = storage.map.get(`u:${GUILD}:${USER.id}`).crystals;
  const bad = await adminCall(env, 'action', { actor: ownerActor, gid: GUILD, action: 'clear', confirm: '別的名字', op_id: 'c0' });
  assert.equal(bad.status, 400); assert.equal(bad.body.error, 'bad_confirm');
  const c = await adminCall(env, 'action', { actor: ownerActor, gid: GUILD, action: 'clear', confirm: GUILD.slice(-6), op_id: 'c1' });
  assert.equal(c.status, 200, c.text); assert.ok(c.body.undo_until > Date.now());
  assert.ok(!storage.map.has(`u:${GUILD}:${USER.id}`) && !storage.map.has(`g:${GUILD}`), '正式鍵刪掉');
  assert.equal(storage.map.get(`t:${GUILD}:u:${USER.id}`).crystals, crystals); assert.ok(storage.map.has(`t:${GUILD}:g`), '回收區寫進 t: 鍵');
  assert.ok(storage.map.get('x:trash')[GUILD], '回收區索引在 x:trash');
  // 新的 DO（同一份 storage）：t: 鍵不會被讀成玩家或伺服器
  const env2 = makeEnv({ storage }); seedGuild(env2);
  const s2 = new DOStore(storage); await s2.load();
  assert.equal(Object.keys(s2.data.users).length, 0); assert.equal(Object.keys(s2.data.guilds).length, 0);
  assert.ok(!Object.keys(s2.data.global).some(k => k.startsWith('t') && k !== 'trash'), 't: 鍵不在全域資料裡');
  const g = await adminCall(env2, 'guild', { actor: ownerActor, gid: GUILD });
  assert.equal(g.body.data.players, 0); assert.equal(g.body.can.restore, true); assert.ok(g.body.trash.until > Date.now());
  const r = await adminCall(env2, 'action', { actor: ownerActor, gid: GUILD, action: 'restore', confirm: '測試伺服器', op_id: 'r1' });
  assert.equal(r.status, 200, r.text);
  assert.equal(storage.map.get(`u:${GUILD}:${USER.id}`).crystals, crystals, '玩家紀錄搬回來');
  assert.ok(storage.map.has(`g:${GUILD}`)); assert.ok(![...storage.map.keys()].some(k => k.startsWith('t:')), '回收區清空');
  assert.ok(!storage.map.get('x:trash')[GUILD]);
  const nb = await adminCall(env2, 'action', { actor: ownerActor, gid: GUILD, action: 'restore', confirm: '測試伺服器', op_id: 'r2' });
  assert.equal(nb.status, 404); assert.equal(nb.body.error, 'no_backup');
});

test('DOStore：removeGuild 分批刪 g:／u: 鍵、寫 t: 鍵，從待寫清單拿掉；trash:false 不寫回收區', async () => {
  const storage = fakeStorage(); const s = new DOStore(storage); await s.load();
  const dels = []; const del = storage.delete.bind(storage); storage.delete = async k => { dels.push([].concat(k).length); return del(k); };
  for (let i = 0; i < 150; i++) s.user('77777', 'u' + i).crystals = i;
  s.guild('77777'); s.user('88888', 'x'); await s.flush();
  s.user('77777', 'u1').crystals = 999;   // 碰過但還沒寫：清除後不能再被 flush 寫回來
  const snap = await s.removeGuild('77777');
  assert.equal(Object.keys(snap.users).length, 150);
  assert.ok(dels.every(n => n <= 100), '一次最多刪 100 個鍵');
  assert.equal([...storage.map.keys()].filter(k => k.startsWith('u:77777:')).length, 0);
  assert.equal([...storage.map.keys()].filter(k => k.startsWith('t:77777:u:')).length, 150); assert.ok(storage.map.has('t:77777:g'));
  assert.ok(storage.map.has('u:88888:x'), '別的伺服器不受影響');
  await s.flush(); assert.ok(!storage.map.has('u:77777:u1'));
  const t = await s.trashSnapshot('77777'); assert.equal(t.users.u1.crystals, 999); assert.ok(t.guild);
  assert.equal(await s.trashSnapshot('7777'), null, 'prefix 要帶冒號，不會吃到別的伺服器');
  s.user('88888', 'y'); await s.flush();
  await s.removeGuild('88888', { trash: false });
  assert.ok(![...storage.map.keys()].some(k => k.includes('88888')), 'trash:false 直接丟掉');
  await s.dropTrash('77777'); assert.ok(![...storage.map.keys()].some(k => k.startsWith('t:')));
});

test('網站管理：狀態與封鎖名單在新的 DO 實例還在；被封鎖的伺服器互動被擋、10 分鐘內只試著離開一次；tick 把它請出去', async () => {
  const storage = fakeStorage();
  const env = makeEnv({ storage }); seedGuild(env);
  const p = await adminCall(env, 'presence', { actor: ownerActor, set: { status: 'idle', activity: { type: 'watching', text: '網站設定的狀態' } } });
  assert.equal(p.status, 200, p.text); assert.equal(p.body.status, 'idle'); assert.equal(p.body.applied, false, 'PRESENCE=0：存起來但沒套用');
  assert.equal(storage.map.get('x:presence').status, 'idle');
  const b = await adminCall(env, 'action', { actor: ownerActor, gid: GUILD, action: 'block', confirm: '測試伺服器', reason: '測試', op_id: 'b1' });
  assert.equal(b.status, 200, b.text);
  assert.ok(env.calls.some(c => c.method === 'DELETE' && c.url.endsWith(`/users/@me/guilds/${GUILD}`)), '封鎖後離開');
  assert.ok(storage.map.get('x:blocklist')[GUILD]);
  // 新的 DO：讀回狀態與封鎖名單
  const env2 = makeEnv({ storage }); env2.dc.guilds = [];
  await worker.fetch(new Request('https://bot.example/health'), env2);
  const inst = env2.instance();
  assert.deepEqual(inst.presence.presence(), { status: 'idle', type: 'watching', text: '網站設定的狀態' }, '存下來的狀態優先於環境變數');
  assert.ok(inst.bot.blocked.has(GUILD));
  const leaves = () => env2.calls.filter(c => c.method === 'DELETE' && c.url.endsWith(`/users/@me/guilds/${GUILD}`)).length;
  env2.dc.guilds.push({ id: GUILD, name: '測試伺服器' });   // 有人把機器人邀回去
  const r1 = await send(env2, command('coin'));
  assert.equal(r1.body.data.content, BLOCKED_MSG); assert.equal(r1.body.data.flags, 64);
  await Promise.all(env2.waits);
  assert.equal(leaves(), 1, '在背景試著離開');
  await send(env2, command('coin')); await Promise.all(env2.waits);
  assert.equal(leaves(), 1, '10 分鐘內同一個伺服器不重試');
  assert.ok(!storage.map.has(`g:${GUILD}`), '被擋下的互動不建立伺服器紀錄');
  // tick：機器人又在封鎖的伺服器裡 → 離開，不算進伺服器數
  env2.dc.guilds.push({ id: GUILD, name: '測試伺服器' }, { id: '900000000000000002', name: '別的' });
  inst.ticks = 0; const jobs = []; await worker.scheduled({}, env2, { waitUntil: j => jobs.push(j) }); await Promise.all(jobs);
  assert.equal(leaves(), 2); assert.equal(inst.bot.guildCount, 1);
  assert.ok(!env2.dc.guilds.some(g => g.id === GUILD));
  // 恢復預設
  const reset = await adminCall(env2, 'presence', { actor: ownerActor, reset: true });
  assert.equal(reset.status, 200); assert.equal(reset.body.status, 'online'); assert.equal(storage.map.get('x:presence').status, undefined);
});
