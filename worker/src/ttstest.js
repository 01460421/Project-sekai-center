/* 後台「測試」Google 語音金鑰（GOOGLE_TTS_KEY，見 secrets.js）：真的請 Google 唸一句固定的話，把聲音回給管理員聽。
   句子寫死、只有管理員能呼叫（admin.js），不能拿來唸別的內容。金鑰只放標頭，不進網址與錯誤訊息。 */
export const TTS_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const VOICE = 'cmn-TW-Wavenet-A', LINE = '你好，語音設定好了。';

/* Google 的錯誤 → 站長看得懂、知道下一步的話 */
export function ttsWhy(status, err) {
  const list = (err && Array.isArray(err.details) ? err.details : []).map(d => (d && d.reason) || '').join(' '), msg = String((err && err.message) || '');
  if (/API_KEY_INVALID/.test(list)) return '金鑰不對，請重新複製整串再貼一次';
  if (/SERVICE_DISABLED/.test(list)) return '這個專案還沒啟用 Cloud Text-to-Speech API，啟用後等幾分鐘再試';
  if (/BILLING_DISABLED/.test(list) || /billing/i.test(msg)) return '這個專案還沒綁定付款帳戶';
  if (/API_KEY_SERVICE_BLOCKED/.test(list)) return '金鑰的「API 限制」沒有勾 Cloud Text-to-Speech API';
  if (/API_KEY_(HTTP_REFERRER|IP_ADDRESS|ANDROID_APP|IOS_APP)_BLOCKED/.test(list)) return '金鑰的「應用程式限制」擋住了，請改成「無」';
  if (status === 429) return 'Google 說用量到上限了，晚點再試';
  if (status >= 500) return 'Google 暫時沒有回應，晚點再試';
  return 'Google 拒絕了（' + status + '）';
}

export async function ttsTest(env, f = fetch) {
  if (!env.GOOGLE_TTS_KEY) return { ok: false, error: '還沒設定 GOOGLE_TTS_KEY' };
  let r, d;
  try {
    r = await f(TTS_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GOOGLE_TTS_KEY }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ input: { text: LINE }, voice: { languageCode: 'cmn-TW', name: VOICE }, audioConfig: { audioEncoding: 'MP3' } }) });
    d = await r.json().catch(() => null);
  } catch (e) { return { ok: false, error: '連不到 Google，晚點再試' }; }
  if (!r.ok) return { ok: false, error: ttsWhy(r.status, d && d.error) };
  if (!d || typeof d.audioContent !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(d.audioContent)) return { ok: false, error: 'Google 沒有回傳聲音' };
  return { ok: true, voice: VOICE, audio: d.audioContent };
}
