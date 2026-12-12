/* 容器版（src/index.js）的純函式：訊息轉換、開機狀態換算、封鎖離開節流。不需要 discord.js 也不需要 token */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toDiscord, mentionsToDiscordJs, startupPresence, leaveThrottle, EPHEMERAL_FLAG } from '../src/container-util.js';

test('toDiscord：allowed_mentions 轉成 discord.js 讀的 allowedMentions', () => {
  const out = toDiscord({ content: 'hi <@1>', allowed_mentions: { parse: ['users'] } });
  assert.deepEqual(out, { content: 'hi <@1>', allowedMentions: { parse: ['users'] } });
  assert.equal('allowed_mentions' in out, false);
  assert.deepEqual(mentionsToDiscordJs({ parse: [], users: ['1'], roles: ['2'], replied_user: false, junk: 1 }), { parse: [], users: ['1'], roles: ['2'], repliedUser: false });
  // 已經是 camelCase 的就保留
  assert.deepEqual(toDiscord({ content: 'x', allowedMentions: { users: [] }, allowed_mentions: { parse: ['users'] } }).allowedMentions, { users: [] });
});

test('toDiscord：ephemeral → flags、空內容補零寬字元、不改原物件', () => {
  const msg = { content: 'a', ephemeral: true };
  assert.deepEqual(toDiscord(msg), { content: 'a', flags: EPHEMERAL_FLAG });
  assert.deepEqual(msg, { content: 'a', ephemeral: true });
  assert.equal(toDiscord({ ephemeral: true }, 999).flags, 999);
  assert.equal(toDiscord({}).content, '​');
  assert.equal(toDiscord({ embeds: [] }).content, undefined);
});

test('歡迎訊息（features/10-server.js 的形狀）經過轉換後限制 @ 的範圍', async () => {
  const welcome = { content: '歡迎 <@123> 加入 @everyone', allowed_mentions: { parse: ['users'] } };
  assert.deepEqual(toDiscord(welcome).allowedMentions, { parse: ['users'] });
});

test('startupPresence：存下來的狀態優先、只有 {at,by} 用環境變數、都沒有就不動', () => {
  assert.deepEqual(startupPresence({ status: 'dnd', type: 'watching', text: '演唱會', at: 1, by: 'x' }, { PRESENCE_TEXT: 'env' }),
    { status: 'dnd', afk: false, activities: [{ name: '演唱會', type: 3 }] });
  assert.deepEqual(startupPresence({ status: 'idle', type: 'custom', text: '休息中' }, {}),
    { status: 'idle', afk: false, activities: [{ name: 'Custom Status', type: 4, state: '休息中' }] });
  assert.deepEqual(startupPresence({ status: 'online', type: '', text: 'ignored' }, {}), { status: 'online', afk: false, activities: [] });
  assert.equal(startupPresence({ status: 'online', type: 'playing', text: 'x'.repeat(200) }, {}).activities[0].name.length, 128);
  // 恢復預設（沒有 status）→ 環境變數
  assert.deepEqual(startupPresence({ at: 1, by: 'x' }, { PRESENCE_TEXT: '/說明', PRESENCE_TYPE: '2' }),
    { status: 'online', afk: false, activities: [{ name: '/說明', type: 2 }] });
  // 不合法的 status 視同沒設定
  assert.equal(startupPresence({ status: 'invisible', type: 'playing', text: 'x' }, {}), null);
  assert.equal(startupPresence(null, {}), null);
  assert.equal(startupPresence(undefined, { PRESENCE_TYPE: '3' }), null);
});

test('leaveThrottle：同一伺服器 10 分鐘內只試一次，不同伺服器互不影響', () => {
  let t = 0;
  const may = leaveThrottle({ now: () => t });
  assert.equal(may('1'), true);
  assert.equal(may(1), false);
  assert.equal(may('2'), true);
  t = 10 * 60e3 - 1; assert.equal(may('1'), false);
  t = 10 * 60e3; assert.equal(may('1'), true);
});
