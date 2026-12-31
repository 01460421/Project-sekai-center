/* 語音助手聽得懂的固定說法：停止、打開某一頁、喚醒詞。這裡的字是拿來「比對使用者說的話」的，四種語言都列，不顯示在畫面上，所以不進翻譯。 */
export const norm = s => String(s).normalize('NFKC').toLowerCase().replace(/[\s.,，。、!！?？~～・·:：;；'"“”「」『』《》()（）\-_/／]/g, '');
export const STOP = ['停止', '停', '停下來', '停下来', '安靜', '安静', '閉嘴', '闭嘴', '別唸了', '别念了', '不要唸了', '關閉', '关闭', '關掉', '关掉', '結束', '结束', '取消', '不用了', '沒事', '没事', '沒事了', '再見', '再见', 'stop', 'cancel', 'close', 'nevermind', 'bequiet', 'ストップ', '止めて', 'やめて', '閉じて', 'キャンセル', '終わり', 'おわり', 'もういい'];
/* 「打開 X」：回正規表示式的結果，[1] 是 X */
export function opens(t) {
  return /^(?:請|请)?(?:幫我|帮我|帶我|带我)?(?:打開|打开|開啟|开启|前往|切到|切換到|切换到|跳到|回到|開|开|去|到|回)(?:一下)?(.+?)(?:的)?(?:頁面|页面|那頁|那页|頁|页)?(?:吧|謝謝|谢谢)?$/.exec(t) || /^(?:please)?(?:open|goto|show|showme|takemeto)(?:the)?(.+?)(?:page)?(?:please)?$/.exec(t) || /^(.+?)(?:の?ページ)?(?:を|に|へ)?(?:開いて|ひらいて|開く|移動して|移動|行って)(?:ください)?$/.exec(t);
}
const HEY = { 'zh-TW': /(?:嘿|嗨|哈囉|hey|hi|hello)(?:sekai|世界|西凱|助手)|語音助手/, 'zh-CN': /(?:嘿|嗨|哈喽|哈啰|hey|hi|hello)(?:sekai|世界|西凯|助手)|语音助手/, ja: /(?:ねえ|ねぇ|ヘイ|へい|hey|オーケー|ok)(?:セカイ|せかい|世界|sekai)/, en: /(?:hey|hi|hello|ok|okay)(?:sekai|say?kai|psychi|secai)/ };
export const WORD = { 'zh-TW': '嘿 SEKAI', 'zh-CN': '嘿 SEKAI', ja: 'ねえ、セカイ', en: 'Hey SEKAI' };
const plain = s => String(s).toLowerCase().replace(/[\s,，。.、!！?？]/g, '');
/* 沒有喚醒詞回 null；有就回後面接著說的話 */
export function heard(s, l) { const k = plain(s), m = HEY[l].exec(k); if (!m) return null; let n = m.index + m[0].length, i = 0; for (; i < s.length && n > 0; i++) if (plain(s[i])) n--; return s.slice(i).replace(/^[\s,，。.、!！?？]+/, '').trim(); }
