/* ---------- 播放指令的解析（純函式） ----------
   「下一首」「音量 30」「30 分鐘後停」這種一看就懂的話，直接操作播放器，不送 AI、不花額度。
   parsePlay(整句) → { action, value?, song?, vocal?, weak? } 或 null。
   - 整句完全認得才回東西；多一個字看不懂就回 null，照常交給 AI。寧可少攔，不可把問題當成指令
     （「暫停活動是什麼意思」「播放次數怎麼算」都要能問得到 AI）。
   - 有 song 的只是「看起來像要播歌」，是不是真有這首歌、會不會有好幾首，由呼叫端（js/aplay.js）對過曲目才算數。
   - weak：這幾個字在聊天裡也有別的意思（「繼續」可能是要 AI 繼續寫），呼叫端要確定播放器正好用得上才做。
   簡繁、英文、日文都收；比對前先轉半形、小寫、簡體、去空白。欄位名稱跟 play_music 工具（js/hitools.js）一致。 */
/* 只列這支用得到的字；整張繁簡表 14 KB，為了幾個指令不值得載 */
const TR = '樂聲調環繞單曲隨機關開虛擬團電臺點這個幾鐘後時設現麼誰來還繼續復從頭暫靜為換過順話別間請幫麻煩聽給將歡轉響節級強場歷紀錄現清單處結束標準鬆熱傷輕區複緩潑氣離嗎譜難紹詞動薦閉啟亂兩隊',
  SI = '乐声调环绕单曲随机关开虚拟团电台点这个几钟后时设现么谁来还继续复从头暂静为换过顺话别间请帮麻烦听给将欢转响节级强场历纪录现清单处结束标准松热伤轻区复缓泼气离吗谱难绍词动荐闭启乱两队';
const M = {}; TR.split('').forEach((c, i) => { M[c] = SI[i]; }); M['妳'] = '你';
const simp = s => s.split('').map(c => M[c] || c).join('');
const CN = { 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
/* 0～199 的國字數字；認不得回 NaN */
function num(s) {
  if (/^\d+$/.test(s)) return +s;
  let m = /^(?:(一)?百)?零?(.*)$/.exec(s), n = /百/.test(s) ? 100 : 0; s = m[2];
  if (!s) return n || NaN;
  m = /^([一二两兩三四五六七八九])?十([一二三四五六七八九])?$/.exec(s); if (m) return n + (m[1] ? CN[m[1]] : 1) * 10 + (m[2] ? CN[m[2]] : 0);
  return s.length === 1 && s in CN ? n + CN[s] : NaN;
}
const N = '(\\d{1,3}|[零一二两三四五六七八九十百]{1,5})';
/* 前後的客氣話拿掉再比 */
const PRE = /^(?:(?:请|麻烦(?:你)?|拜托|帮(?:我|忙)|给我|我(?:想|要|想要)|please|ai)[,，、:：]?)+/, POST = /(?:一下|吧|啊|喔|哦|啦|好了|谢谢(?:你)?|拜托|please|thanks|ください|お願い(?:します)?|して)$/;
const A = (action, value) => (value === undefined ? { action } : { action, value: String(value) });
const on = s => (/关|闭|不要|别|取消|停|off|オフ|解除/.test(s) ? 'off' : 'on');
const VOC = [['another', '(?:another(?:vocal)?|アナザー(?:ボーカル)?|角色翻唱)'], ['virtual', '(?:虚拟歌手|v家|virtualsinger|バーチャルシンガー|バチャシン|バーチャル)'], ['sekai', '(?:sekai|世界|セカイ)']];
const V = VOC.map(x => x[1]).join('|'), vocOf = s => (VOC.filter(x => new RegExp('^' + x[1] + '$').test(s))[0] || [])[0];
const UNITS = [['ln', /^(?:ln|leo\/?need)$/], ['mmj', /^(?:mmj|moremorejump!?)$/], ['vbs', /^(?:vbs|vividbadsquad)$/], ['wxs', /^(?:wxs|ws|wonderlands[x×]showtime)$/], ['n25', /^(?:n25|25时?|ニーゴ)$/], ['vs', /^(?:vs|虚拟歌手)$/],
  ['hype', /^(?:热血|激昂|嗨)$/], ['genki', /^(?:活泼|元气|开心)$/], ['chill', /^(?:放松|轻松|睡前|舒缓)$/], ['cry', /^(?:感伤|伤心|悲伤|想哭)$/]];
const FX = [['bass', /^(?:重?低音)$/], ['vocal', /^(?:人声)$/], ['treble', /^(?:高音)$/], ['live', /^(?:现场|live)$/], ['night', /^(?:夜间|深夜)$/]];

/* 整句對規則；規則由上往下，第一條中的算數。函式回 null＝這條不算 */
const SW = '(打开|开启|开|关掉|关闭|关|取消|不要)';
const R = [
  [/^(?:(?:播|放|换|跳到?|切到?|听)?下一?[首曲](?:歌)?|切歌|跳过(?:这[首曲](?:歌)?)?|换一?首(?:歌)?|next(?:song|track|one)?|skip(?:this)?(?:song|track)?|次(?:の曲)?(?:へ|に)?|次の曲(?:を)?(?:流|再生)?|スキップ)$/, () => A('next')],
  [/^(?:(?:播|放|回到?|切到?|听)?[上前]一?[首曲](?:歌)?|prev(?:ious)?(?:song|track|one)?|前の曲(?:へ|に(?:戻|もど)?し?)?)$/, () => A('prev')],
  [/^(?:暂停(?:播放|音乐|这首(?:歌)?)?|(?:停止|先?停掉?|关掉?)(?:播放|音乐|播歌|放歌)|音乐(?:暂停|停)|pause(?:the)?(?:music|song|it)?|stop(?:the)?(?:music|song|playing)|(?:音楽|曲)(?:を)?(?:止め(?:て)?|一時停止)|一時停止)$/, () => A('pause')],
  [/^(?:停|停止|先停|stop|止めて|ストップ)$/, () => Object.assign(A('pause'), { weak: 1 })],
  [/^(?:(?:继续|恢复|接着)(?:播放|播歌?|放歌?|听|音乐)|resume(?:the)?(?:music|song|playing)?|(?:音楽|曲)(?:を)?再開|再生(?:を)?再開)$/, () => A('resume')],
  [/^(?:继续|播放|播|continue|play|再開|再生|続け(?:て)?)$/, () => Object.assign(A('resume'), { weak: 1 })],
  [new RegExp('^(?:音量|声音|volume|ボリューム)(?:调整?|设定?)?(?:到|成|为|to|を|は)?' + N + '%?(?:に)?$'), m => { const n = num(m[1]); return n >= 0 && n <= 100 ? A('volume', n) : null; }],
  [/^(?:(?:音乐|音量|声音)?(?:调|开|放)?(?:大|高)声?一?点|(?:音乐|音量|声音)?大声一?点|(?:音量|声音)(?:调|开)(?:大|高)(?:一?点)?|(?:turnup(?:the)?|)volumeup|turn(?:it|themusic)?up|louder|音量(?:を)?(?:上げ(?:て)?|大きく)|もっと大きく)$/, m => /^[大高]一?点$|^(?:开|放)/.test(m[0]) ? null : A('volume', '+10')],
  [/^(?:(?:音乐|音量|声音)?(?:调)?小声一?点|(?:音乐|音量|声音)(?:调|开)?(?:小|低)(?:一?点)?|调小声|volumedown|turn(?:it|themusic)?down|quieter|音量(?:を)?(?:下げ(?:て)?|小さく)|もっと小さく)$/, () => A('volume', '-10')],
  [/^(?:静音|mute|ミュート)$/, () => A('volume', 0)],
  [new RegExp('^(?:' + N + '|半)(个)?(小?时|分钟?|min(?:ute)?s?|hours?|時間)(?:以?后|之后|later)に?(?:自动)?(?:停(?:止|掉)?|暂停|关(?:掉|闭)?|止め(?:て)?|stop)(?:播放|音乐|播歌|放歌)?$'), m => mins(m[1], m[3], m[0])],
  [new RegExp('^(?:睡眠(?:定时)?(?:器)?|定时|sleep(?:timer)?|stopin|スリープ(?:タイマー)?)(?:设定?)?(?:为|到|成)?(?:' + N + '|半)(个)?(小?时|分钟?|min(?:ute)?s?|hours?|時間)?(?:后停(?:止)?)?$'), m => mins(m[1], m[3] || '分', m[0])],
  [/^(?:(?:(?:播|放|听)完这[首曲](?:歌)?|这[首曲](?:歌)?(?:播|放|听)完)(?:了)?(?:就|后|再)?(?:停(?:止|掉)?|暂停|关(?:掉)?)(?:播放)?|stopafterthis(?:song|track|one)?|この曲(?:が終わったら|で)(?:止め(?:て)?|停止))$/, () => A('sleep', 'song')],
  [/^(?:(?:取消|关掉|关闭|不要)(?:睡眠)?(?:定时(?:器)?|睡眠)|canceltimer|cancelsleep(?:timer)?|(?:スリープ)?タイマー(?:を)?(?:解除|オフ))$/, () => A('sleep', 0)],
  [/^(?:单曲(?:循环|重复)|(?:循环|重复|一直)(?:播放?|放)?(?:这[首曲](?:歌)?|单曲)|repeat(?:one|this|thissong)|(?:1|一)曲リピート)$/, () => A('repeat', 'one')],
  [/^(?:(?:取消|关掉?|关闭|不要)(?:单曲|清单|列表|全部)?(?:循环|重复)(?:播放)?|不循环|repeatoff|リピート(?:を)?(?:オフ|解除))$/, () => A('repeat', 'off')],
  [/^(?:(?:清单|列表|全部|整个清单)(?:循环|重复)(?:播放)?|(?:循环|重复)(?:播放)?(?:清单|列表|全部)|repeatall|全曲リピート)$/, () => A('repeat', 'all')],
  [new RegExp('^(?:' + SW + '(?:随机|乱序)(?:播放)?|(?:随机|乱序)(?:播放)?' + SW + '?|(?:照|按)?顺序播放|shuffle(on|off)?|シャッフル(オン|オフ|解除)?)$'), m => A('shuffle', /顺序/.test(m[0]) ? 'off' : on(m[0]))],
  [new RegExp('^(?:切换?|换|改|改播|改放|改听)(?:到|成|回|为)?(' + V + ')(?:的)?(?:版本?|ver\\.?|バージョン)?$'), m => A('version', vocOf(m[1]))],
  [new RegExp('^(' + V + ')(?:版|ver\\.?|バージョン)に(?:切り?替え|変え)(?:て)?$'), m => A('version', vocOf(m[1]))],
  [new RegExp('^(?:' + SW + '(?:环绕)(?:音效|声)?|环绕(?:音效|声)?' + SW + ')$'), m => A('fx', on(m[0]) === 'on' ? 'surround' : 'surround-off')],
  [new RegExp('^(?:' + SW + '(?:等化器|均衡器|音效)|(?:等化器|均衡器|音效)' + SW + ')$'), m => on(m[0]) === 'off' ? A('fx', 'off') : null],
  [/^(?:打开|开启?|切到?|换成?)?(重?低音|人声|高音|现场|夜间|深夜)(?:增强|加强|清晰|感)?(音效|模式)?$/, m => (m[0] === m[1] || (/夜/.test(m[1]) && m[2] !== '音效') ? null : A('fx', FX.filter(x => x[1].test(m[1]))[0][0]))],
  [/^(?:(?:现在|目前|正在)+(?:在)?(?:播|放|听)(?:放)?的?(?:是)?(?:什么|哪一?[首曲]|谁的)(?:歌|曲)?|这[首曲](?:歌)?(?:是|叫)(?:什么|哪一?[首曲])(?:歌|名字|歌名)?|(?:接下来|等等|下一?[首曲])(?:要|会)?(?:播|放|是)(?:放)?(?:的是)?(?:什么|哪一?[首曲])(?:歌)?|what(?:'s|s|is)(?:playing|thissong)(?:now)?|nowplaying|(?:今(?:の|流れてる)|この)曲(?:は|って)?(?:何|なに)?)$/, () => A('status')],
  [new RegExp('^(?:(?:播放?|放|开|打开|听)?(.{1,20}?)(?:的)?电台)$'), m => (/^(?:关|停|取消|不要|离开)/.test(m[1]) ? null : (u => u ? A('radio', u[0]) : null)(UNITS.filter(x => x[1].test(m[1]))[0]))],
  [/^(?:(?:关掉?|关闭|停止?|取消|离开)电台|radiooff)$/, () => A('radio', 'off')],
  [/^(?:(?:播放)?(?:速度|倍速)(?:调|设)?(?:到|成|为)?)?(\d(?:\.\d{1,2})?)(?:倍速|倍速播放|倍速度|x速)$/, m => rate(+m[1])],
  [/^(?:(?:播放)?速度|speed|playbackspeed)(?:调|设)?(?:到|成|为|to)?(\d(?:\.\d{1,2})?)倍?x?$/, m => rate(+m[1])],
  [/^(?:(?:恢复|回到|调回)?(?:正常|原本?|原来的?)(?:的)?(?:播放)?速度?|normalspeed|(?:恢复|回到)原速)$/, m => /速/.test(m[0]) || /speed/.test(m[0]) ? A('speed', 1) : null],
  [/^(?:循环|重复)?(?:从)?(\d{1,2}):(\d{2})(?:到|-|~|至)(\d{1,2}):(\d{2})(循环|重复|リピート)?$/, m => { const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4]; return /循环|重复|リピート/.test(m[0]) && b > a ? A('loop', a + '-' + b) : null; }],
  [/^(?:取消|关掉?|关闭|不要)(?:段落|ab|a-b|区间)(?:循环|重复)$/, () => A('loop', 'off')],
  [new RegExp('^(?:' + SW + '(?:照|按)?节拍接歌|(?:照|按)节拍接歌|节拍接歌' + SW + ')$'), m => A('beat', on(m[0]))],
  [new RegExp('^(?:' + SW + '音量(?:自动)?(?:拉平|平衡|标准化)|音量(?:自动)?(?:拉平|平衡|标准化)' + SW + '?)$'), m => A('level', on(m[0]))],
  [/^(?:复原|还原|恢复)(?:播放)?(?:清单|列表|队列)$/, () => A('undo')]
].map(r => [new RegExp(simp(r[0].source)), r[1]]);   // 規則裡的日文漢字（再開、時間）也跟著收斂，兩邊才對得上
function mins(n, unit, all) {
  let v = n ? num(n) : /半/.test(all) ? .5 : NaN; if (/^(?:小?时|h|時)/.test(unit)) v *= 60; else if (v === .5) return null;
  return v >= 1 && v <= 180 ? A('sleep', Math.round(v)) : null;
}
const rate = v => (v >= .5 && v <= 2 ? A('speed', v) : null);

/* 歌名裡不會出現、句子裡才有的詞：有就是在問事情，不是點歌 */
const ASK = /[?？]|(?:什么|怎么|如何|为什么|哪些|哪里|哪一|多少|几[首次个]|推荐|吗$|次数|清单|列表|历史|纪录|教学|攻略|技巧|难度|谱面|介绍|意思|歌词|作者|作曲|活动|卡池|卡片|的歌$|の曲$|一首$|首歌$|songs?by|how|why|what|which)/;
const strip = s => s.replace(/^[\s《「『"“]+|[\s》」』"”。!！~～、,，]+$/g, '').replace(/\s*(?:这首歌?|這首歌?)$/, '').replace(/[》」』]$/, '');

export function parsePlay(text) {
  const raw = String(text == null ? '' : text).normalize('NFKC').trim(); if (!raw || raw.length > 80 || /[\n\r]/.test(raw) || raw[0] === '/') return null;
  const low = simp(raw.toLowerCase()), flat0 = low.replace(/[\s。!！~～.…]+$/g, '').replace(/\s+/g, ''), q = /[?？]$/.test(flat0);
  let s = flat0.replace(/[?？]+$/, '').replace(PRE, ''), prev;
  const hit = x => { for (const r of R) { const m = r[0].exec(x); if (m) { const o = r[1](m); if (o) return q && o.action !== 'status' ? null : o; } } return null; };
  let o = hit(s); do { prev = s; s = s.replace(POST, ''); if (!o && s !== prev) o = hit(s); } while (!o && s !== prev);
  if (o || q) return o;

  /* 點歌：歌名要用原文（保留空白與大小寫），所以規則對原文跑；簡繁兩種字都列 */
  let t = raw.replace(/^(?:請|请|麻煩你?|麻烦你?|幫我|帮我|給我|给我|我想要?|我要|please\s+)+/i, '').replace(/\s*(?:吧|啊|喔|哦|啦|謝謝|谢谢|please)?\s*[。!！~～]*$/i, ''), m, act = 'play', song = '';
  if ((m = /^(?:把|將|将)?(.+?)(?:加入|加到|加進|加进|排進|排进|放進|放进)(?:播放)?(?:清單|清单|佇列|队列|隊列|待播|列表)$/.exec(t)) || (m = /^(?:queue|add)\s+(.+?)(?:\s+to\s+(?:the\s+)?queue)?$/i.exec(t))) { act = 'queue'; song = m[1]; }
  else if ((m = /^(?:下一首|接下來|接下来|等等)(?:播放|播|放|聽|听)(.+)$/.exec(t)) || (m = /^(.+?)(?:接下來|接下来|下一首)(?:播放|播|放|聽|听)$/.exec(t)) || (m = /^(?:插播)(.+)$/.exec(t)) || (m = /^play\s+(.+?)\s+next$/i.exec(t))) { act = 'next_up'; song = m[1]; }
  else if ((m = /^(?:播放|播|放|點播|点播|點|点|聽|听|來一首|来一首|來首|来首)(.+)$/.exec(t)) || (m = /^play\s+(.+)$/i.exec(t)) || (m = /^(.+?)(?:を)?(?:流して|かけて|再生して|再生)$/.exec(t))) song = m[1];
  else return null;
  let vocal = ''; song = strip(song);
  if ((m = /^(.+?)\s*(?:的)?\s*(sekai|世界|虛擬歌手|虚拟歌手|V家|virtual singer|another vocal|another)\s*(?:版本?|ver\.?|バージョン)?$/i.exec(song)) && /(?:版本?|ver\.?|バージョン|vocal|singer)$/i.test(song)) { vocal = vocOf(simp(m[2].toLowerCase()).replace(/\s/g, '')) || ''; song = strip(m[1]); }
  if (!song || song.length > 50 || ASK.test(simp(song.toLowerCase()).replace(/\s+/g, ''))) return null;
  o = { action: act, song }; if (vocal) o.vocal = vocal; return o;
}
