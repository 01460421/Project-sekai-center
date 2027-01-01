// 播放指令的解析（js/playcmd.js）：該直接做的認得、該問 AI 的不攔。純函式，不用瀏覽器。
// 用法：node tests/playcmd.mjs
import { readFileSync } from 'node:fs';
import { parsePlay } from '../js/playcmd.js';
let fail = 0;
const ok = (n, c, x) => { if (!c) { fail++; console.log('FAIL ' + n + (x === undefined ? '' : ' → ' + JSON.stringify(x))); } };
const YES = `下一首=next|下一首！=next|下一曲=next|切歌=next|跳過這首=next|幫我切到下一首=next|next=next|Next song please=next|skip=next|次の曲=next|次の曲にして=next|スキップ=next
上一首=prev|前一首歌=prev|previous=prev|前の曲に戻して=prev
暫停=pause|暂停=pause|暫停一下=pause|請暫停音樂=pause|停止播放=pause|停=pause~|停一下=pause~|pause=pause|stop the music=pause|一時停止=pause|音楽を止めて=pause
繼續播放=resume|继续播放=resume|繼續=resume~|播放=resume~|play=resume~|resume=resume|再開=resume~|音楽を再開=resume
音量 30=volume 30|音量調到50%=volume 50|声音调到 20=volume 20|volume 80=volume 80|音量を40に=volume 40|音量一百=volume 100|大聲一點=volume +10|音量大一點=volume +10|louder=volume +10|音量を上げて=volume +10|小聲一點=volume -10|小声点=volume -10|靜音=volume 0|音量 0=volume 0
30 分鐘後停=sleep 30|三十分鐘後停止播放=sleep 30|半小時後停=sleep 30|一個小時後關掉音樂=sleep 60|十五分鐘後停=sleep 15|睡眠定時 45 分鐘=sleep 45|睡眠 30 分鐘=sleep 30|sleep 20=sleep 20|stop in 10 minutes=sleep 10|30分後に止めて=sleep 30|這首播完停=sleep song|播完這首就停=sleep song|這首歌播完就停止播放=sleep song|取消定時=sleep 0|取消睡眠定時=sleep 0
單曲循環=repeat one|重複這首=repeat one|repeat one=repeat one|1曲リピート=repeat one|清單循環=repeat all|全部循環=repeat all|不循環=repeat off|取消循環=repeat off|repeat off=repeat off
隨機播放=shuffle on|打開隨機=shuffle on|關閉隨機播放=shuffle off|隨機關=shuffle off|照順序播放=shuffle off|shuffle=shuffle on|shuffle off=shuffle off|シャッフルオフ=shuffle off
切虛擬歌手版=version virtual|換成 SEKAI 版=version sekai|切到 Another Vocal=version another
打開環繞音效=fx surround|環繞關=fx surround-off|低音增強=fx bass|人聲清晰=fx vocal|現場感=fx live|夜間音效=fx night|關掉等化器=fx off
現在播什麼=status|現在在播哪首歌？=status|這首歌叫什麼=status|接下來是什麼=status|what's playing?=status|この曲は何？=status
熱血電台=radio hype|播放放鬆電台=radio chill|n25 電台=radio n25|開 25時 的電台=radio n25|關掉電台=radio off
1.5 倍速=speed 1.5~|速度調到 0.8=speed 0.8|恢復正常速度=speed 1|循環 0:30 到 1:00=loop 30-60|取消段落循環=loop off|照節拍接歌=beat on|關掉節拍接歌=beat off|音量自動拉平=level on|復原清單=undo
打開音量拉平=level on|關掉音量拉平=level off|不要音量拉平=level off|對拍接歌=beat on|照拍子接歌=beat on|關掉對拍接歌=beat off|緊接接歌=mix cut|接歌方式改成淡入淡出=mix fade|接歌用對拍=mix beat
慢一點=speed -~|慢點=speed -~|放慢一點=speed -~|播慢一點=speed -|調慢=speed -~|調慢速度=speed -|速度慢一點=speed -|slower=speed -~|faster=speed +~|ゆっくり=speed -~|播快一點=speed +|調快一點=speed +~|調快=speed +~|速度快一點=speed +|播放速度 1.5=speed 1.5|快一點=speed +~|0.75 倍速=speed 0.75~|恢復原速=speed 1
循環這一句=loop line~|重複這句=loop line~|這句循環=loop line~|循環這段=loop line~|loop this line=loop line~|このフレーズをリピート=loop line~|取消循環這一句=loop off~|停止循環這句=loop off~|設 A 點=loop a~|這裡是 B 點=loop b~
從這首開始電台=radio song|從這首歌開始電台=radio song|用這首開電台=radio song|放跟這首類似的歌=radio song|播像這首歌一樣的歌=radio song|この曲からラジオ=radio song|快歌電台=radio fast|慢歌電台=radio slow|超快電台=radio max|播放中速電台=radio mid
播完接相似的歌=after similar|播完自動接相似的歌=after similar|清單播完就停=after stop|清單播完重播=after repeat
播最常聽的=smart top|播我最常聽的歌=smart top|播放最近新增的歌=smart new|播好久沒聽的=smart old|播我的收藏=smart fav|放推角唱的歌=smart oshi|播還沒聽過的歌=smart unheard|play my favorites=smart fav
播最近聽過的歌=history recent|播放最近播放的=history recent|我這週聽了多少歌=history week|這個月聽了多少=history month|我今年聽了哪些歌=history year|聽歌紀錄=history month|聆聽回顧=history month
匯出播放清單=list_io export|匯入清單=list_io import|導出歌單=list_io export|导入歌单=list_io import`.split(/[|\n]/);
YES.forEach(l => { const i = l.lastIndexOf('='), t = l.slice(0, i), w = l.slice(i + 1), r = parsePlay(t), g = r && r.action + (r.value === undefined ? '' : ' ' + r.value) + (r.weak ? '~' : ''); ok(t + ' 要是 ' + w, g === w, r); });
const SONG = [['播放 ロキ', 'play', 'ロキ'], ['播放《Tell Your World》', 'play', 'Tell Your World'], ['我想聽 群青讚歌', 'play', '群青讚歌'], ['play Tell Your World', 'play', 'Tell Your World'], ['ロキを流して', 'play', 'ロキ'], ['ロキ接下來播', 'next_up', 'ロキ'], ['下一首播 ロキ', 'next_up', 'ロキ'], ['插播ロキ', 'next_up', 'ロキ'],
  ['把 ロキ 加入清單', 'queue', 'ロキ'], ['add ロキ to queue', 'queue', 'ロキ'], ['播放 ロキ 的虛擬歌手版', 'play', 'ロキ', 'virtual'], ['來一首 Hand in Hand', 'play', 'Hand in Hand']];
SONG.forEach(x => { const r = parsePlay(x[0]); ok(x[0], r && r.action === x[1] && r.song === x[2] && (r.vocal || '') === (x[3] || ''), r); });
const NO = `播放次數怎麼算|暫停活動是什麼意思|下一首新歌什麼時候出|下一首是誰唱的|推薦幾首歌|播放清單怎麼做|放你的歌|播放奏的歌|放一首適合下雨天的歌|為什麼沒有聲音|音量 200|音量多少比較好|200 分鐘後停|30 分鐘可以打幾場|這首歌的作曲是誰|這首歌的歌詞|隨機抽卡|單曲循環怎麼開|停止活動|繼續說|繼續上一題|可以暫停嗎|暫停？|下一首？|播放ロキ然後幫我算活動 P 怎麼算|聽歌推薦|夜間模式|高音|5 倍速|3 倍體力|關於 n25 電台的由來|跳過劇情|切換日服|幫我組卡|你好|/下一首||播放\nロキ|放棄這期活動好嗎|大一點|開大一點|速度|播什麼好|聽說新活動要來了嗎|play the event guide, how|next event|stop being mean|1:30 到 2:00|循環 2:00 到 1:00|回到首頁|不要慢一點|別放慢一點|慢一點說|可以慢一點嗎|播慢一點？|不要循環這一句，換下一首|循環這一句是什麼意思|這句話是什麼意思|這句歌詞是什麼意思|不要從這首開始電台|從這首開始電台嗎|怎麼從這首開始電台|不要換成 SEKAI 版|SEKAI 版|換成 SEKAI 版好嗎|SEKAI 版是誰唱的|不要播最常聽的|我最常聽的是什麼|最常聽的歌是哪首|不要對拍接歌好嗎|對拍接歌是什麼|對拍|淡入淡出|不要播我的收藏|怎麼匯出播放清單|不要匯出清單|不要播完接相似的歌|播完會怎樣|最近新增|好久沒聽|打歌快一點|推角是誰|我的收藏|活動快一點結束|跟這首類似的歌有哪些|今年活動聽說很多`.split('|');
NO.forEach(t => ok('不該攔：' + t, parsePlay(t.replace(/\\n/, '\n')) === null, parsePlay(t)));
{ /* 沒說是哪一種循環的才標 any（js/aplay.js 正在段落循環時會改成取消段落循環）；講明清單／單曲的不標 */
  const any = t => { const r = parsePlay(t); return r && r.action === 'repeat' && r.value === 'off' ? (r.any ? 1 : 0) : -1; }, got = ['取消循環', '關掉循環', '關閉重複', '不循環', '不要循環播放', '取消清單循環', '取消單曲循環', '關掉全部重複', 'repeat off', 'リピートオフ'].map(any);
  ok('取消循環：沒指定種類才標 any', got.join('') === '1111100000', got); ok('其他循環指令不標 any', !parsePlay('單曲循環').any && !parsePlay('清單循環').any && !parsePlay('取消段落循環').any);
}
ok('空的、奇怪的輸入不出錯', [null, undefined, '', '   ', 'a'.repeat(500), '((((', '播放', '《》', '播放《》'].every(x => { parsePlay(x); return true; }));
ok('舊 Safari 相容', !/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?=|\|\|=/.test(readFileSync(new URL('../js/playcmd.js', import.meta.url), 'utf8')));
console.log(fail ? fail + ' 項失敗' : '全部通過（' + (YES.length + SONG.length + NO.length) + ' 句）'); process.exit(fail ? 1 : 0);
