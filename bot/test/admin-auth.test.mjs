/* 網站 → 機器人的簽章：設計文件的測試向量（網站那邊的測試也要算出同一組）、時間差、開機前、重放、簽錯、密鑰太短、太大 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdminVerifier, signAdminRequest, sha256Hex, parseAdminAuth, ADMIN_MAX_BODY } from '../src/core/admin-auth.js';

const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const BODY = '{"actor":{"uid":"u1","name":"A","dc":"111111111111111111","own":0},"gid":"222222222222222222"}';
const TS = 1700000000000, NONCE = '00112233445566778899aabbccddeeff';
const SIG = 'eca00322607b8219733effc14eb418ad21a7e957a477464dd7c792a58880465c';

test('測試向量：body hash 與簽章', async () => {
  assert.equal(await sha256Hex(BODY), '0a78619af17ee0916f2927d7ff7cdbf07f38711740ffde984fe69a88487d48d8');
  const h = await signAdminRequest(SECRET, '/admin/guild', BODY, { ts: TS, nonce: NONCE });
  assert.equal(h, `SekaiAdmin ts=${TS},nonce=${NONCE},sig=${SIG}`);
  const v = createAdminVerifier({ secret: SECRET, bootMs: TS - 1000, now: () => TS + 500 });
  assert.deepEqual(await v.verify({ path: '/admin/guild', authorization: h, body: BODY }), { ok: true });
});

test('時間差超過 60 秒、DO 開機前簽的、重放、簽錯都回 401 bad_signature 並說明原因', async () => {
  let now = TS;
  const v = createAdminVerifier({ secret: SECRET, bootMs: TS - 10_000, now: () => now });
  const sign = (o = {}) => signAdminRequest(SECRET, '/admin/guild', BODY, { ts: now, ...o });
  const check = async (auth, why, extra = {}) => { const r = await v.verify({ path: '/admin/guild', authorization: auth, body: BODY, ...extra }); assert.equal(r.ok, false); assert.equal(r.status, 401); assert.equal(r.error, 'bad_signature'); assert.equal(r.why, why); };
  await check(await sign({ ts: now - 60_001 }), 'skew');
  await check(await sign({ ts: now + 60_001 }), 'skew');
  await check(await sign({ ts: TS - 10_000 }), 'stale');
  const good = await sign({ nonce: 'ffeeddccbbaa99887766554433221100' });
  assert.equal((await v.verify({ path: '/admin/guild', authorization: good, body: BODY })).ok, true);
  await check(good, 'replay');
  await check(await sign(), 'sig', { body: BODY + ' ' });                    // body 被改
  await check(await sign(), 'sig', { path: '/admin/setting' });               // 換 op
  await check(await signAdminRequest('x'.repeat(40), '/admin/guild', BODY, { ts: now }), 'sig');
  await check('Bearer abc', 'format'); await check('', 'format');
  await check(`SekaiAdmin ts=${now},nonce=xyz,sig=${SIG}`, 'format');
  // 簽錯的請求不會占掉 nonce：同一個 nonce 用正確的簽章還是收
  const n2 = '0123456789abcdef0123456789abcdef';
  const forged = (await sign({ nonce: n2 })).replace(/sig=[0-9a-f]{64}/, 'sig=' + '0'.repeat(64));
  await check(forged, 'sig');
  assert.equal((await v.verify({ path: '/admin/guild', authorization: await sign({ nonce: n2 }), body: BODY })).ok, true);
  // 120 秒後 nonce 記錄就清掉（那時 ts 也早就超過 60 秒，照樣進不來）
  now += 130_000;
  assert.equal((await v.verify({ path: '/admin/guild', authorization: await sign({ nonce: n2 }), body: BODY })).ok, true);
});

test('密鑰沒設或太短 → 503 admin_not_configured；body 太大 → 413', async () => {
  for (const secret of [undefined, '', 'short-secret']) {
    const v = createAdminVerifier({ secret, bootMs: 0, now: () => TS });
    const r = await v.verify({ path: '/admin/info', authorization: await signAdminRequest(secret || 'placeholder', '/admin/info', '{}', { ts: TS }), body: '{}' });
    assert.deepEqual([r.status, r.error], [503, 'admin_not_configured']); assert.equal(v.configured, false);
  }
  const v = createAdminVerifier({ secret: SECRET, bootMs: 0, now: () => TS });
  const big = JSON.stringify({ x: 'x'.repeat(ADMIN_MAX_BODY) });
  const r = await v.verify({ path: '/admin/info', authorization: await signAdminRequest(SECRET, '/admin/info', big, { ts: TS }), body: big });
  assert.deepEqual([r.status, r.error], [413, 'too_large']);
  // 多位元組字元：字數沒超過、位元組超過也要擋
  const cjk = '中'.repeat(30000);
  assert.equal((await v.verify({ path: '/admin/info', authorization: '', body: cjk })).status, 413);
});

test('標頭解析', () => {
  assert.deepEqual(parseAdminAuth(`SekaiAdmin ts=${TS},nonce=${NONCE},sig=${SIG}`), { ts: TS, tsRaw: String(TS), nonce: NONCE, sig: SIG });
  assert.equal(parseAdminAuth(`SekaiAdmin ts=${TS},nonce=${NONCE.toUpperCase()},sig=${SIG}`), null);
  assert.equal(parseAdminAuth(null), null);
});
