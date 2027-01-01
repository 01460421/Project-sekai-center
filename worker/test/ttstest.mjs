/* 後台測試 Google 語音金鑰（ttstest.js）。假的 Google，不連網。用法：node worker/test/ttstest.mjs */
import { ttsTest, TTS_URL } from '../src/ttstest.js';
import { SECRET_NAMES } from '../src/secrets.js';

let fail = 0;
const ok = (c, name, x) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (c ? '' : '  ' + JSON.stringify(x))); if (!c) fail++; };
const env = { GOOGLE_TTS_KEY: 'AIzaTEST-secret-9876' };
const g = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const err = (status, reason, message = '') => g(status, { error: { code: status, message, details: [{ reason }] } });
let seen = null, r;

ok(SECRET_NAMES.includes('GOOGLE_TTS_KEY'), '後台可以存 GOOGLE_TTS_KEY');
r = await ttsTest({}, () => { throw new Error('不該連網'); }); ok(!r.ok && /還沒設定/.test(r.error), '沒金鑰不連網', r);
r = await ttsTest(env, async (u, o) => { seen = { u, o }; return g(200, { audioContent: 'SUQz' })(); });
ok(r.ok && r.audio === 'SUQz', '成功回傳聲音', r);
ok(seen.u === TTS_URL && !seen.u.includes('AIza') && !seen.o.body.includes('AIza') && seen.o.headers['x-goog-api-key'] === env.GOOGLE_TTS_KEY, '金鑰只在標頭', seen);
for (const [f, re, n] of [[err(400, 'API_KEY_INVALID'), /金鑰不對/, '金鑰錯'], [err(403, 'SERVICE_DISABLED'), /還沒啟用/, '沒啟用 API'], [err(403, 'BILLING_DISABLED'), /付款/, '沒綁付款'],
  [err(403, 'API_KEY_SERVICE_BLOCKED'), /API 限制/, 'API 限制沒勾'], [err(403, 'API_KEY_HTTP_REFERRER_BLOCKED'), /應用程式限制/, '應用程式限制'], [err(429, ''), /上限/, '用量到頂'], [g(503, '<html>'), /暫時/, 'Google 故障'],
  [err(403, '', 'odd AIzaTEST-secret-9876'), /拒絕了（403）/, '不明原因'], [g(200, {}), /沒有回傳/, '沒聲音'], [g(200, { audioContent: '"><script>' }), /沒有回傳/, '聲音格式不對'], [async () => { throw new Error('x AIzaTEST-secret-9876'); }, /連不到/, '連不上']]) {
  r = await ttsTest(env, f); ok(!r.ok && re.test(r.error) && !JSON.stringify(r).includes('9876'), n + '：說得清楚、不帶金鑰', r);
}
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
