/* 設定 schema：跟 GUILD_DEFAULTS 對得上、每個邊界都擋得住、讀取不建立紀錄 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS, EXCLUDED, SECTIONS, SETTINGS_VERSION, validateSetting, readSettings, applySetting, settingsMeta } from '../src/core/settings-schema.js';
import { GUILD_DEFAULTS, MemoryStore } from '../src/core/store.js';
import { STYLES } from '../src/features/11-ai.js';

const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
const ok = (key, value, opts) => { const r = validateSetting(key, value, opts); assert.equal(r.ok, true, `${key}=${JSON.stringify(value)} 應該接受：${r.message}`); return r.value; };
const no = (key, value, opts) => { const r = validateSetting(key, value, opts); assert.equal(r.ok, false, `${key}=${JSON.stringify(value)} 應該拒絕`); assert.equal(r.error, 'bad_value'); assert.ok(r.message); };

test('GUILD_DEFAULTS 的每個設定鍵都在 SETTINGS 或 EXCLUDED 裡，預設值一致', () => {
  const d = GUILD_DEFAULTS();
  const covered = new Set(SETTINGS.map(s => s.key.split('.')[0]));
  for (const k of Object.keys(d.settings)) assert.ok(covered.has(k) || EXCLUDED.has(k), `settings.${k} 沒有 schema`);
  for (const s of SETTINGS) assert.deepEqual(get(d, s.path), s.default, `${s.key} 預設值不一致`);
  // ai 底下的每個欄位也要有
  for (const k of Object.keys(d.settings.ai)) assert.ok(SETTINGS.some(s => s.key === `ai.${k}`), `ai.${k} 沒有 schema`);
  assert.equal(SETTINGS_VERSION, 1);
  for (const s of SETTINGS) assert.ok(SECTIONS.some(x => x.id === s.section), `${s.key} 的 section 不存在`);
});

test('邊界：bool、文字長度、整數範圍', () => {
  ok('xp', false); no('xp', 'true'); no('xp', 1);
  assert.equal(ok('currency', '  金幣 '), '金幣'); ok('currency', '一二三四五六七八'); no('currency', '一二三四五六七八九'); no('currency', '   '); no('currency', 5);
  assert.equal(ok('quizReward', 0), 0); ok('quizReward', 1000); assert.equal(ok('quizReward', '25'), 25);
  no('quizReward', -1); no('quizReward', 1001); no('quizReward', 1.5); no('quizReward', '1e3'); no('quizReward', null);
  ok('welcomeText', 'x'.repeat(300)); no('welcomeText', 'x'.repeat(301)); assert.equal(ok('welcomeText', ' 歡迎 {user}\n'), ' 歡迎 {user}\n', '歡迎訊息保留排版');
  assert.equal(ok('ai.name', ' 阿世 '), '阿世'); ok('ai.name', ''); ok('ai.name', 'x'.repeat(12)); no('ai.name', 'x'.repeat(13));
  ok('ai.persona', 'x'.repeat(300)); no('ai.persona', 'x'.repeat(301)); no('ai.persona', 'a\u0000b');
  ok('ai.enabled', true); no('ai.enabled', 'yes');
  const bad = validateSetting('starboard', {}); assert.equal(bad.ok, false); assert.equal(bad.error, 'bad_key');
  assert.equal(validateSetting('nope', 1).error, 'bad_key');
});

test('ai.style 的選項就是 STYLES 的鍵', () => {
  for (const k of Object.keys(STYLES)) ok('ai.style', k);
  no('ai.style', 'evil'); no('ai.style', '');
  const meta = settingsMeta().find(m => m.key === 'ai.style');
  assert.deepEqual(meta.options.map(o => o.value), Object.keys(STYLES));
  assert.equal(meta.options[0].label, STYLES.lively[0]);
  for (const m of settingsMeta()) { assert.ok(m.label && m.section && m.type && m.effect); assert.equal(m.path, undefined); }
});

test('頻道：有帶 channelIds 時外來的 id 一律拒絕；channels 上限 25、去重', () => {
  const channelIds = ['800000000000000001', '800000000000000002'];
  ok('welcomeChannel', '', { channelIds }); ok('welcomeChannel', '800000000000000001', { channelIds });
  no('welcomeChannel', '800000000000000009', { channelIds }); no('welcomeChannel', '../x', {}); no('welcomeChannel', 123, {});
  ok('welcomeChannel', '800000000000000009');   // 斜線指令（頻道由 Discord 給）不帶清單
  assert.deepEqual(ok('channels', [], { channelIds }), []);
  assert.deepEqual(ok('channels', ['800000000000000001', '800000000000000001'], { channelIds }), ['800000000000000001']);
  no('channels', ['800000000000000003'], { channelIds }); no('channels', 'x');
  const many = Array.from({ length: 26 }, (_, i) => String(800000000000000000n + BigInt(i)));
  ok('channels', many.slice(0, 25)); no('channels', many);
});

test('autoreact：最多 30 個、關鍵字轉小寫且 ≤ 30、表情 ≤ 60', () => {
  assert.deepEqual(ok('autoreact', { HeLLo: '☀️' }), { hello: '☀️' });
  ok('autoreact', {});
  no('autoreact', { ['k'.repeat(31)]: 'x' }); no('autoreact', { a: 'x'.repeat(61) }); no('autoreact', { a: '' }); no('autoreact', { '  ': 'x' });
  no('autoreact', []); no('autoreact', null); no('autoreact', { a: 1 });
  const m = {}; for (let i = 0; i < 30; i++) m['k' + i] = 'x';
  ok('autoreact', m); no('autoreact', { ...m, k30: 'x' });
});

test('readSettings 補預設值、不改動也不建立紀錄；applySetting 回傳舊值', () => {
  const store = new MemoryStore();
  const r = readSettings(store.peekGuild('900000000000000001'));
  assert.equal(r.currency, '水晶'); assert.equal(r['ai.style'], 'lively'); assert.deepEqual(r.channels, []);
  assert.equal(store.peekGuild('900000000000000001'), null);
  // 舊紀錄缺 ai 欄位
  const g = { settings: { xp: false, ai: { enabled: false } } };
  const r2 = readSettings(g);
  assert.equal(r2.xp, false); assert.equal(r2['ai.enabled'], false); assert.equal(r2['ai.style'], 'lively');
  r2.channels.push('x'); assert.equal(g.settings.channels, undefined, '回傳的是副本');
  assert.equal(applySetting(g, 'ai.style', 'calm'), 'lively');
  assert.deepEqual(g.settings.ai, { enabled: false, style: 'calm', persona: '', name: '' }, 'ai 先補齊再寫');
  assert.equal(applySetting(g, 'xp', true), false);
  const arr = ['800000000000000001']; applySetting(g, 'channels', arr); arr.push('y'); assert.equal(g.settings.channels.length, 1, '寫入的是副本');
  assert.throws(() => applySetting(g, 'nope', 1));
});
