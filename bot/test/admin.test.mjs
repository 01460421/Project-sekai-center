/* 網站管理的機器人端（core/admin.js）：用假的 platform（Discord）跑權限、設定、危險操作、封鎖、狀態 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAdmin, restPlatform, confirmMatches, parsePolicy, purgeTrash, TRASH_TTL_MS } from '../src/core/admin.js';
import { GatewayPresence } from '../src/core/gateway-presence.js';
import { FileStore } from '../src/core/store-file.js';
import { BLOCKED_MSG } from '../src/core/bot.js';
import { makeBot, runCmd, press, sendMessage, textOf, USERS, GUILD, CHANNEL } from './harness.js';

const G1 = GUILD;                       // 機器人在、各種角色都有
const G2 = '900000000000000002';        // 機器人在、@everyone 就有管理員權限
const G3 = '900000000000000003';        // 機器人不在
const OWNER_DC = '100000000000000010', ADMIN_DC = '100000000000000011', MANAGE_DC = '100000000000000012', MEMBER_DC = '100000000000000013', BIG_DC = '100000000000000014', HUGE_DC = '100000000000000015', STRANGER_DC = '100000000000000016';
const R_ADMIN = '700000000000000001', R_MANAGE = '700000000000000002', R_BIG = '700000000000000003', R_HUGE = '700000000000000004';
const C1 = CHANNEL, C2 = '800000000000000002';
const st = s => Object.assign(new Error('Discord ' + s), { status: s });

function fakePlatform() {
  const p = {
    calls: [],
    joined: [{ id: G1, name: '測試伺服器', icon: 'a'.repeat(32), approximate_member_count: 42 }, { id: G2, name: 'Beta', icon: null, approximate_member_count: 5 }],
    guilds: {
      [G1]: { id: G1, owner_id: OWNER_DC, roles: [{ id: G1, permissions: '0' }, { id: R_ADMIN, permissions: '8' }, { id: R_MANAGE, permissions: '32' }, { id: R_BIG, permissions: String((1n << 60n) | 0x20n) }, { id: R_HUGE, permissions: String(1n << 60n) }] },
      [G2]: { id: G2, owner_id: '1', roles: [{ id: G2, permissions: '8' }] },
    },
    members: {
      [`${G1}:${OWNER_DC}`]: { roles: [] }, [`${G1}:${ADMIN_DC}`]: { roles: [R_ADMIN] }, [`${G1}:${MANAGE_DC}`]: { roles: [R_MANAGE] },
      [`${G1}:${MEMBER_DC}`]: { roles: [] }, [`${G1}:${BIG_DC}`]: { roles: [R_BIG] }, [`${G1}:${HUGE_DC}`]: { roles: [R_HUGE] },
      [`${G2}:${MEMBER_DC}`]: { roles: [] },
    },
    channels: { [G1]: [{ id: C1, name: 'general' }, { id: C2, name: 'bot' }], [G2]: [] },
    pres: { status: 'online', type: 'playing', text: '/說明', applied: [] },
    fail: null,
  };
  const call = (k, fn) => async (...a) => { p.calls.push(k + (a.length ? ':' + a.join(':') : '')); if (p.fail) throw p.fail; return fn(...a); };
  return {
    p,
    listGuilds: call('list', () => ({ guilds: p.joined, capped: false })),
    guild: call('guild', gid => { if (!p.guilds[gid]) throw st(404); return p.guilds[gid]; }),
    member: call('member', (gid, uid) => { const m = p.members[`${gid}:${uid}`]; if (!m) throw st(404); return m; }),
    channels: call('channels', gid => p.channels[gid] || []),
    leave: call('leave', gid => { if (!p.joined.some(g => g.id === gid)) throw st(404); p.joined = p.joined.filter(g => g.id !== gid); return null; }),
  };
}

async function setup({ policy, ownerUids, t0 = 1_800_000_000_000 } = {}) {
  const bot = await makeBot();
  const platform = fakePlatform();
  const clock = { t: t0 };
  const admin = createAdmin({ store: bot.store, bot, platform, policy, ownerUids, now: () => clock.t, app: { id: '123456789012345678', name: 'Bot' } });
  const call = (op, body) => admin.handle(op, body);
  return { bot, platform, p: platform.p, admin, call, clock, store: bot.store };
}
const OWNER = { uid: 'site-owner', name: '站長', dc: null, own: 1 };
const A = dc => ({ uid: 'u-' + dc.slice(-2), name: 'x', dc, own: 0 });
const discordCalls = p => p.calls.filter(c => /^(guild|member):/.test(c));

test('角色：own 旗標、釘選名單、伺服器擁有者、@everyone 的管理員、角色的管理伺服器、普通成員、非成員、超過 2^53 的權限值', async () => {
  const { call, p } = await setup();
  const role = async (actor, gid = G1) => { const r = await call('check', { actor, gid }); return r.status === 200 ? r.body.role : r.body.error; };
  assert.equal(await role(OWNER), 'owner'); assert.deepEqual(discordCalls(p), [], '站台管理員不打 Discord');
  assert.equal(await role(A(OWNER_DC)), 'full');
  assert.equal(await role(A(ADMIN_DC)), 'full');
  assert.equal(await role(A(MANAGE_DC)), 'manage');
  assert.equal(await role(A(BIG_DC)), 'manage', 'BigInt：高位元加 0x20 仍是 manage');
  assert.equal(await role(A(HUGE_DC)), 'not_guild_admin', '只有高位元不算');
  assert.equal(await role(A(MEMBER_DC)), 'not_guild_admin');
  assert.equal(await role(A(STRANGER_DC)), 'not_guild_admin', 'Discord 404 = 非成員');
  assert.equal(await role(A(MEMBER_DC), G2), 'full', '@everyone 有 ADMINISTRATOR');
  assert.equal(await role({ uid: 'x', name: 'x', dc: null, own: 0 }), 'need_discord');
  assert.equal(await role(OWNER, 'abc'), 'bad_gid');
  assert.equal(await role(OWNER, '1234'), 'bad_gid');
  assert.equal((await call('check', { actor: { uid: 'x', dc: 'nope' }, gid: G1 })).body.error, 'bad_request');
  assert.equal((await call('check', { gid: G1 })).body.error, 'bad_request', '沒有 actor');
  // 機器人不在的伺服器：不打 Discord 的 guild／member
  p.calls.length = 0;
  assert.equal(await role(A(ADMIN_DC), G3), 'not_guild_admin');
  assert.deepEqual(discordCalls(p), []);
});

test('BOT_OWNER_UIDS 有設時，不在名單裡的 own:1 不算站台管理員（照一般管理員判斷）', async () => {
  const { call } = await setup({ ownerUids: 'site-owner, other' });
  assert.equal((await call('check', { actor: OWNER, gid: G1 })).body.role, 'owner');
  assert.equal((await call('check', { actor: { uid: 'intruder', name: 'x', dc: null, own: 1 }, gid: G1 })).body.error, 'need_discord');
  assert.equal((await call('check', { actor: { uid: 'intruder', name: 'x', dc: MANAGE_DC, own: 1 }, gid: G1 })).body.role, 'manage');
  assert.equal((await call('presence', { actor: { uid: 'intruder', name: 'x', dc: null, own: 1 } })).body.error, 'not_owner');
});

test('不是管理員的三種情況回同一個錯誤內容', async () => {
  const { call } = await setup();
  const a = await call('guild', { actor: A(MEMBER_DC), gid: G1 });
  const b = await call('guild', { actor: A(STRANGER_DC), gid: G1 });
  const c = await call('guild', { actor: A(ADMIN_DC), gid: G3 });
  assert.equal(a.status, 403); assert.deepEqual(a, b); assert.deepEqual(a, c);
  assert.equal(a.body.error, 'not_guild_admin'); assert.ok(a.body.message);
});

test('結論快取只給 guild／check：setting 現查成員、action 全部現查', async () => {
  const { call, p } = await setup();
  assert.equal((await call('guild', { actor: A(MANAGE_DC), gid: G1 })).body.role, 'manage');
  assert.equal((await call('guild', { actor: A(ADMIN_DC), gid: G1 })).body.role, 'full');
  p.members[`${G1}:${MANAGE_DC}`].roles = []; p.members[`${G1}:${ADMIN_DC}`].roles = [];   // 權限被拔掉
  assert.equal((await call('check', { actor: A(MANAGE_DC), gid: G1 })).body.role, 'manage', '60 秒內 check 用快取');
  const s = await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'xp', value: false });
  assert.equal(s.body.error, 'not_guild_admin', 'setting 不吃快取');
  const before = p.calls.filter(c => c.startsWith('guild:')).length;
  const act = await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'leave', confirm: G1.slice(-6), op_id: 'a1' });
  assert.equal(act.body.error, 'not_guild_admin', 'action 不吃快取');
  assert.equal(p.calls.filter(c => c.startsWith('guild:')).length, before + 1, 'action 連伺服器資料都重抓');
  assert.equal(p.joined.length, 2, '沒有離開');
});

test('guilds：一般管理員只拿到候選 ∩ 機器人所在的 gid／name／icon；站台管理員看到全部、包含已離開但有資料的', async () => {
  const { call, store } = await setup();
  const r = await call('guilds', { actor: A(MEMBER_DC), candidates: [G1, G3, 'junk'] });
  assert.deepEqual(r.body, { guilds: [{ gid: G1, name: '測試伺服器', icon: `https://cdn.discordapp.com/icons/${G1}/${'a'.repeat(32)}.png?size=64` }] });
  assert.equal((await call('guilds', { actor: { uid: 'x', name: 'x', dc: null, own: 0 } })).body.error, 'need_discord');
  assert.equal((await call('guilds', { actor: A(MEMBER_DC), candidates: 'x' })).body.error, 'bad_request');
  store.user(G3, USERS.alice.id).crystals = 5;   // 機器人已離開的伺服器還有玩家資料
  const o = await call('guilds', { actor: OWNER });
  assert.equal(o.status, 200);
  const byId = Object.fromEntries(o.body.guilds.map(g => [g.gid, g]));
  assert.deepEqual(byId[G1], { gid: G1, name: '測試伺服器', icon: byId[G1].icon, members: 42, players: 0, has_data: false, in_guild: true, blocked: false });
  assert.deepEqual(byId[G3], { gid: G3, name: '', icon: null, members: null, players: 1, has_data: true, in_guild: false, blocked: false });
  assert.deepEqual(o.body.blocked, []); assert.deepEqual(o.body.trash, []); assert.equal(o.body.capped, false);
});

test('guild：讀取不建立紀錄；帶 meta、頻道、資料數量、can；站台管理員查不存在的伺服器 → guild_unknown', async () => {
  const { call, store } = await setup();
  const r = await call('guild', { actor: A(MANAGE_DC), gid: G1 });
  assert.equal(r.status, 200);
  assert.equal(store.peekGuild(G1), null, '不能替它建一筆預設紀錄'); assert.deepEqual(Object.keys(store.data.guilds), []);
  const b = r.body;
  assert.equal(b.guild.name, '測試伺服器'); assert.equal(b.guild.members, 42); assert.equal(b.guild.in_guild, true); assert.equal(b.guild.blocked, false);
  assert.equal(b.settings.currency, '水晶'); assert.equal(b.settings['ai.style'], 'lively');
  assert.ok(b.meta.some(m => m.key === 'channels')); assert.ok(b.sections.length >= 5);
  assert.deepEqual(b.channels, [{ id: C1, name: 'general' }, { id: C2, name: 'bot' }]);
  assert.equal(b.data.players, 0);
  assert.deepEqual(b.can, { leave: false, clear: false, restore: false, block: false }, 'manage 不能做危險操作');
  assert.equal(b.trash, null); assert.match(b.invite, /guild_id=900000000000000001/); assert.equal(b.build, 'worker');
  const full = await call('guild', { actor: A(ADMIN_DC), gid: G1 });
  assert.deepEqual(full.body.can, { leave: true, clear: false, restore: false, block: false });
  const own = await call('guild', { actor: OWNER, gid: G1 });
  assert.deepEqual(own.body.can, { leave: true, clear: false, restore: false, block: true });
  for (const [op, extra] of [['guild', {}], ['setting', { key: 'xp', value: false }], ['action', { action: 'clear', confirm: G3.slice(-6) }]]) {
    const u = await call(op, { actor: OWNER, gid: G3, ...extra });
    assert.deepEqual([u.status, u.body.error], [404, 'guild_unknown'], op);
  }
  assert.equal(store.peekGuild(G3), null);
});

test('setting：驗證、回傳舊值、頻道要是這個伺服器的', async () => {
  const { call, store, p } = await setup();
  const r = await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'currency', value: ' 金幣 ' });
  assert.deepEqual(r.body, { ok: true, key: 'currency', value: '金幣', before: '水晶' });
  assert.equal(store.peekGuild(G1).settings.currency, '金幣');
  const again = await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'currency', value: '水晶' });
  assert.equal(again.body.before, '金幣');
  assert.deepEqual([(await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'starboard', value: {} })).body.error], ['bad_key']);
  const bv = await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'quizReward', value: 5000 });
  assert.deepEqual([bv.status, bv.body.error, bv.body.key], [400, 'bad_value', 'quizReward']); assert.ok(bv.body.message);
  assert.equal((await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'xp' })).body.error, 'bad_value', '沒帶 value');
  const foreign = await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'welcomeChannel', value: '800000000000000099' });
  assert.equal(foreign.body.error, 'bad_value');
  assert.equal((await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'channels', value: [C2] })).body.ok, true);
  assert.deepEqual(store.peekGuild(G1).settings.channels, [C2]);
  assert.deepEqual((await call('setting', { actor: A(MANAGE_DC), gid: G1, key: 'ai.style', value: 'calm' })).body.before, 'lively');
  assert.equal(store.peekGuild(G1).settings.ai.style, 'calm');
  assert.equal(p.calls.filter(c => c.startsWith('channels:')).length, 1, '頻道清單快取 60 秒');
  assert.equal((await call('setting', { actor: A(MEMBER_DC), gid: G1, key: 'xp', value: false })).body.error, 'not_guild_admin');
});

test('action：確認文字（名稱或 ID 末 6 碼）、leave 以 op_id 冪等、已離開回 already', async () => {
  const { call, p } = await setup();
  const leave = (o = {}) => call('action', { actor: A(ADMIN_DC), gid: G1, action: 'leave', confirm: '測試伺服器', op_id: 'op-1', ...o });
  const bad = await leave({ confirm: '測試' });
  assert.deepEqual([bad.status, bad.body.error], [400, 'bad_confirm']);
  assert.equal((await leave({ confirm: '' })).body.error, 'bad_confirm');
  const r1 = await leave();
  assert.equal(r1.status, 200); assert.equal(r1.body.ok, true); assert.match(r1.body.invite, /client_id=123456789012345678/);
  assert.equal(p.calls.filter(c => c.startsWith('leave:')).length, 1);
  const r2 = await leave();
  assert.deepEqual(r2, r1, '同一個 op_id 回同一份結果'); assert.equal(p.calls.filter(c => c.startsWith('leave:')).length, 1, '不再呼叫一次');
  // 機器人已不在：一般管理員連伺服器都查不到；站台管理員（有資料時）拿到 already
  assert.equal((await leave({ op_id: 'op-2' })).body.error, 'not_guild_admin');
  await call('setting', { actor: OWNER, gid: G2, key: 'xp', value: false });
  await call('action', { actor: OWNER, gid: G2, action: 'leave', confirm: G2.slice(-6), op_id: 'op-3' });
  const again = await call('action', { actor: OWNER, gid: G2, action: 'leave', confirm: G2.slice(-6), op_id: 'op-4' });
  assert.equal(again.body.already, true);
  assert.equal(confirmMatches(' 測試伺服器 ', '測試伺服器', G1), true); assert.equal(confirmMatches('000001', '', G1), true); assert.equal(confirmMatches('', '', G1), false);
});

test('action：manage → need_full_admin；政策 none → policy_off；政策 leave 不能 clear；伺服器管理員不能封鎖', async () => {
  const s1 = await setup();
  assert.equal((await s1.call('action', { actor: A(MANAGE_DC), gid: G1, action: 'leave', confirm: '測試伺服器' })).body.error, 'need_full_admin');
  assert.equal((await s1.call('action', { actor: A(ADMIN_DC), gid: G1, action: 'block', confirm: '測試伺服器', reason: 'x' })).body.error, 'not_owner');
  assert.equal((await s1.call('action', { actor: A(ADMIN_DC), gid: G1, action: 'unblock', confirm: '測試伺服器' })).body.error, 'not_owner');
  assert.equal((await s1.call('action', { actor: A(ADMIN_DC), gid: G1, action: 'explode', confirm: '測試伺服器' })).body.error, 'bad_request');
  const s2 = await setup({ policy: 'none' });
  assert.equal((await s2.call('action', { actor: A(ADMIN_DC), gid: G1, action: 'leave', confirm: '測試伺服器' })).body.error, 'policy_off');
  assert.equal((await s2.call('info', {})).body.policy.guild_destructive, 'none');
  const s3 = await setup({ policy: 'leave' });
  assert.equal((await s3.call('action', { actor: A(ADMIN_DC), gid: G1, action: 'clear', confirm: '測試伺服器' })).body.error, 'policy_off');
  assert.deepEqual(parsePolicy(undefined), { value: 'leave+clear', leave: true, clear: true });
  assert.equal(parsePolicy('typo').value, 'none');
});

test('封鎖：互動在 channelAllowed 之前就被擋下、不建立紀錄、機器人離開；解除封鎖', async () => {
  const { call, bot, store, p } = await setup();
  const hits = []; bot.onBlocked = gid => hits.push(gid);
  assert.equal((await call('action', { actor: OWNER, gid: G1, action: 'block', confirm: '測試伺服器' })).body.error, 'bad_value', '要填原因');
  const r = await call('action', { actor: OWNER, gid: G1, action: 'block', confirm: '測試伺服器', reason: '洗版', op_id: 'b1' });
  assert.equal(r.status, 200); assert.equal(r.body.ok, true);
  assert.ok(p.calls.includes(`leave:${G1}`)); assert.ok(bot.blocked.has(G1));
  assert.deepEqual(Object.keys(store.data.global.blocklist), [G1]);
  assert.equal(store.data.global.blocklist[G1].reason, '洗版'); assert.equal(store.data.global.blocklist[G1].name, '測試伺服器');
  // 互動：指令、按鈕、被動事件都不跑，也不建立伺服器紀錄
  const cmd = await runCmd(bot, 'daily');
  assert.equal(textOf(cmd.last), BLOCKED_MSG); assert.equal(cmd.last.ephemeral, true);
  const adm = await runCmd(bot, 'settings', { sub: 'show', admin: true }); assert.equal(textOf(adm.last), BLOCKED_MSG);
  const btn = await press(bot, 'help:cat'); assert.equal(textOf(btn.last), BLOCKED_MSG);
  const msg = await sendMessage(bot, { content: 'hi' }); assert.equal(msg.replies.length, 0);
  assert.equal(store.peekGuild(G1), null); assert.equal(store.playerCount(G1), 0);
  assert.ok(hits.length >= 2 && hits.every(g => g === G1), '介接層收到 onBlocked');
  // 其他伺服器照常
  assert.match(textOf((await runCmd(bot, 'daily', { guildId: G2 })).last), /簽到成功/);
  const list = await call('guilds', { actor: OWNER });
  assert.deepEqual(list.body.blocked.map(b => [b.gid, b.reason, b.by]), [[G1, '洗版', 'site-owner']]);
  // 解除
  const u = await call('action', { actor: OWNER, gid: G1, action: 'unblock', confirm: '測試伺服器', op_id: 'u1' });
  assert.equal(u.body.ok, true); assert.ok(u.body.invite); assert.equal(bot.blocked.has(G1), false);
  assert.deepEqual(store.data.global.blocklist, {});
  assert.equal((await call('action', { actor: OWNER, gid: G1, action: 'unblock', confirm: G1.slice(-6), op_id: 'u2' })).body.error, 'guild_unknown', '不在、沒資料、也不在名單：查無此伺服器');
  assert.match(textOf((await runCmd(bot, 'daily')).last), /簽到成功/);
});

test('封鎖名單在 Bot 建構時從 store 讀回；tick 時把又被邀回的封鎖伺服器請出去', async () => {
  const { bot, admin, store, p, call } = await setup();
  await call('action', { actor: OWNER, gid: G2, action: 'block', confirm: 'Beta', reason: 'spam' });
  p.joined.push({ id: G2, name: 'Beta', icon: null });   // 又被邀回來
  const r = await admin.tickGuilds();
  assert.deepEqual(r.left, [G2]); assert.equal(r.count, 1); assert.equal(bot.guildCount, 1); assert.equal(p.calls.filter(c => c === `leave:${G2}`).length, 2);
  const { Bot } = await import('../src/core/bot.js');
  const bot2 = new Bot({ registry: bot.registry, store, log: () => {} });
  assert.ok(bot2.blocked.has(G2));
});

test('clear → restore 來回；有新資料要 force；回收區 7 天後清掉', async () => {
  const { call, store, bot, clock } = await setup();
  await runCmd(bot, 'daily'); await runCmd(bot, 'daily', { user: USERS.bob });
  await call('setting', { actor: OWNER, gid: G1, key: 'currency', value: '金幣' });
  const crystals = store.user(G1, USERS.alice.id).crystals;
  assert.ok(bot.cooldowns.map.size >= 0);
  const g1 = await call('guild', { actor: A(ADMIN_DC), gid: G1 });
  assert.equal(g1.body.data.players, 2); assert.equal(g1.body.can.clear, true);
  const c = await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'clear', confirm: G1.slice(-6), op_id: 'c1' });
  assert.equal(c.status, 200); assert.equal(c.body.undo_until, clock.t + TRASH_TTL_MS);
  assert.equal(store.peekGuild(G1), null); assert.equal(store.playerCount(G1), 0);
  assert.equal(store.data.global.trash[G1].players, 2);
  assert.equal((await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'clear', confirm: G1.slice(-6), op_id: 'c2' })).body.error, 'already');
  const after = await call('guild', { actor: OWNER, gid: G1 });
  assert.equal(after.body.can.restore, true); assert.equal(after.body.trash.until, clock.t + TRASH_TTL_MS);
  // 清除後有人用了指令：有新資料
  await runCmd(bot, 'daily', { user: USERS.carol });
  const blocked = await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'restore', confirm: G1.slice(-6), op_id: 'r1' });
  assert.deepEqual([blocked.status, blocked.body.error], [409, 'has_data']);
  const forced = await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'restore', confirm: G1.slice(-6), force: true, op_id: 'r2' });
  assert.equal(forced.body.ok, true);
  assert.equal(store.peekGuild(G1).settings.currency, '金幣'); assert.equal(store.user(G1, USERS.alice.id).crystals, crystals);
  assert.equal(store.playerCount(G1), 2, 'carol 清除後的新紀錄被丟掉');
  assert.equal(store.data.global.trash[G1], undefined); assert.equal(await store.trashSnapshot(G1), null);
  assert.equal((await call('action', { actor: A(ADMIN_DC), gid: G1, action: 'restore', confirm: G1.slice(-6), op_id: 'r3' })).body.error, 'no_backup');
  // 只有指令統計（沒有其他資料）不算「有新資料」，不用 force
  await call('action', { actor: OWNER, gid: G1, action: 'clear', confirm: G1.slice(-6), op_id: 'c3' });
  store.guild(G1).stats.commands = 3;
  assert.equal((await call('action', { actor: OWNER, gid: G1, action: 'restore', confirm: G1.slice(-6), op_id: 'r4' })).body.ok, true);
  // 回收區過期
  await call('action', { actor: OWNER, gid: G1, action: 'clear', confirm: G1.slice(-6), op_id: 'c4' });
  assert.deepEqual(await purgeTrash(store, clock.t + 1000), []);
  clock.t += TRASH_TTL_MS + 1;
  assert.equal((await call('action', { actor: OWNER, gid: G1, action: 'restore', confirm: G1.slice(-6), op_id: 'r5' })).body.error, 'no_backup', '過期了就算還沒清也不能復原');
  assert.deepEqual(await purgeTrash(store, clock.t), [G1]);
  assert.deepEqual(store.data.global.trash, {}); assert.equal(await store.trashSnapshot(G1), null);
});

test('FileStore：回收區跟著 JSON 檔一起存，重開也能復原', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'botadm-'));
  const file = path.join(dir, 'state.json');
  const s = new FileStore(file, { debounceMs: 1 });
  s.user(G1, 'u1').crystals = 9; s.guild(G1).settings.currency = '金幣';
  const snap = await s.removeGuild(G1);
  assert.equal(snap.users.u1.crystals, 9); assert.equal(s.hasGuildData(G1), false);
  await s.close();
  const s2 = new FileStore(file);
  assert.equal(s2.hasGuildData(G1), false); assert.ok(await s2.trashSnapshot(G1));
  assert.equal(await s2.restoreGuild(G1), true);
  assert.equal(s2.user(G1, 'u1').crystals, 9); assert.equal(s2.guild(G1).settings.currency, '金幣');
  assert.equal(await s2.trashSnapshot(G1), null);
  await s2.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('presence：只限站台管理員；驗證；存進 global、交給 Gateway；恢復預設；頻率限制', async () => {
  const { bot, store, clock } = await setup();
  const gp = new GatewayPresence({ token: 't', enabled: false, activity: '/說明', activityType: 0 });
  const fakeRest = { listGuilds: async () => ({ guilds: [], capped: false }) };
  const admin = createAdmin({ store, bot, platform: restPlatform({ rest: () => fakeRest, presence: () => gp }), now: () => clock.t });
  const call = body => admin.handle('presence', body);
  assert.equal((await admin.handle('presence', { actor: A(ADMIN_DC) })).body.error, 'not_owner');
  const g = await call({ actor: OWNER });
  assert.deepEqual(g.body, { status: 'online', activity: { type: 'playing', text: '/說明' }, default: { status: 'online', activity: { type: 'playing', text: '/說明' } }, applied: false, gateway: { enabled: false, connected: false }, guild_count: 0 });
  assert.equal((await call({ actor: OWNER, set: { status: 'invisible', activity: { type: '', text: '' } } })).body.error, 'bad_value');
  assert.equal((await call({ actor: OWNER, set: { status: 'idle', activity: { type: 'streaming', text: 'x' } } })).body.error, 'bad_value');
  assert.equal((await call({ actor: OWNER, set: { status: 'idle', activity: { type: 'custom', text: '  ' } } })).body.error, 'bad_value');
  assert.equal((await call({ actor: OWNER, set: { status: 'idle', activity: { type: 'custom', text: 'x'.repeat(129) } } })).body.error, 'bad_value');
  const s = await call({ actor: OWNER, set: { status: 'dnd', activity: { type: 'custom', text: '維修\u0007中' } } });
  assert.equal(s.status, 200);
  assert.deepEqual([s.body.status, s.body.activity], ['dnd', { type: 'custom', text: '維修中' }], '控制字元拿掉');
  assert.equal(s.body.applied, false, 'PRESENCE=0（沒連線）：存下來但沒套用');
  assert.deepEqual(gp.presence(), { status: 'dnd', type: 'custom', text: '維修中' });
  assert.equal(store.data.global.presence.status, 'dnd'); assert.equal(store.data.global.presence.by, 'site-owner');
  const none = await call({ actor: OWNER, set: { status: 'idle', activity: { type: '', text: '會被忽略' } } });
  assert.deepEqual(none.body.activity, { type: '', text: '' });
  const r = await call({ actor: OWNER, reset: true });
  assert.deepEqual([r.body.status, r.body.activity], ['online', { type: 'playing', text: '/說明' }]);
  assert.equal(store.data.global.presence.status, undefined, '恢復預設＝沒有 status');
  for (let i = 0; i < 2; i++) await call({ actor: OWNER, reset: true });
  const limited = await call({ actor: OWNER, reset: true });
  assert.deepEqual([limited.status, limited.body.error], [429, 'presence_rate']);
  clock.t += 21000;
  assert.equal((await call({ actor: OWNER, reset: true })).status, 200);
});

test('錯誤：Discord 失敗 → 502 discord_error（帶 upstream），程式錯誤 → 500 internal 不洩漏訊息；unknown_op；壞 JSON', async () => {
  const { call, p, admin } = await setup();
  p.fail = st(503);
  const d = await call('guilds', { actor: OWNER });
  assert.deepEqual([d.status, d.body.error, d.body.upstream], [502, 'discord_error', 503]);
  p.fail = new TypeError('secret path /x/y leaked');
  const i = await call('guilds', { actor: OWNER });
  assert.deepEqual(i, { status: 500, body: { error: 'internal', message: '機器人內部錯誤。' } });
  assert.doesNotMatch(JSON.stringify(i), /leaked/);
  p.fail = null;
  assert.deepEqual([(await call('nope', { actor: OWNER })).body.error], ['unknown_op']);
  assert.deepEqual([(await call('__proto__', { actor: OWNER })).body.error], ['unknown_op']);
  assert.equal((await admin.handle('info', '{bad')).body.error, 'bad_request');
  const info = await admin.handle('info', '{}');
  assert.deepEqual(info.body, { ok: true, build: 'worker', app: { id: '123456789012345678', name: 'Bot' }, schema_version: 1, guild_count: 2, policy: { guild_destructive: 'leave+clear' } });
});

test('沒有彩色 emoji：所有回給網站的訊息', async () => {
  const { ADMIN_ERRORS } = await import('../src/core/admin.js');
  const { SETTINGS, SECTIONS } = await import('../src/core/settings-schema.js');
  const text = JSON.stringify([ADMIN_ERRORS, SETTINGS, SECTIONS]);
  assert.doesNotMatch(text, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
});
