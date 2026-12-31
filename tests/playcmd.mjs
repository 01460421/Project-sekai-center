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
1.5 倍速=speed 1.5|速度調到 0.8=speed 0.8|恢復正常速度=speed 1|循環 0:30 到 1:00=loop 30-60|取消段落循環=loop off|照節拍接歌=beat on|關掉節拍接歌=beat off|音量自動拉平=level on|復原清單=undo`.split(/[|\n]/);
YES.forEach(l => { const i = l.lastIndexOf('='), t = l.slice(0, i), w = l.slice(i + 1), r = parsePlay(t), g = r && r.action + (r.value === undefined ? '' : ' ' + r.value) + (r.weak ? '~' : ''); ok(t + ' 要是 ' + w, g === w, r); });
const SONG = [['播放 ロキ', 'play', 'ロキ'], ['播放《Tell Your World》', 'play', 'Tell Your World'], ['我想聽 群青讚歌', 'play', '群青讚歌'], ['play Tell Your World', 'play', 'Tell Your World'], ['ロキを流して', 'play', 'ロキ'], ['ロキ接下來播', 'next_up', 'ロキ'], ['下一首播 ロキ', 'next_up', 'ロキ'], ['插播ロキ', 'next_up', 'ロキ'],
  ['把 ロキ 加入清單', 'queue', 'ロキ'], ['add ロキ to queue', 'queue', 'ロキ'], ['播放 ロキ 的虛擬歌手版', 'play', 'ロキ', 'virtual'], ['來一首 Hand in Hand', 'play', 'Hand in Hand']];
SONG.forEach(x => { const r = parsePlay(x[0]); ok(x[0], r && r.action === x[1] && r.song === x[2] && (r.vocal || '') === (x[3] || ''), r); });
const NO = `播放次數怎麼算|暫停活動是什麼意思|下一首新歌什麼時候出|下一首是誰唱的|推薦幾首歌|播放清單怎麼做|放你的歌|播放奏的歌|放一首適合下雨天的歌|為什麼沒有聲音|音量 200|音量多少比較好|200 分鐘後停|30 分鐘可以打幾場|這首歌的作曲是誰|這首歌的歌詞|隨機抽卡|單曲循環怎麼開|停止活動|繼續說|繼續上一題|可以暫停嗎|暫停？|下一首？|播放ロキ然後幫我算活動 P 怎麼算|聽歌推薦|夜間模式|高音|5 倍速|3 倍體力|關於 n25 電台的由來|跳過劇情|切換日服|幫我組卡|你好|/下一首||播放\nロキ|放棄這期活動好嗎|大一點|開大一點|速度|播什麼好|聽說新活動要來了嗎|play the event guide, how|next event|stop being mean|1:30 到 2:00|循環 2:00 到 1:00|回到首頁`.split('|');
NO.forEach(t => ok('不該攔：' + t, parsePlay(t.replace(/\\n/, '\n')) === null, parsePlay(t)));
ok('空的、奇怪的輸入不出錯', [null, undefined, '', '   ', 'a'.repeat(500), '((((', '播放', '《》', '播放《》'].every(x => { parsePlay(x); return true; }));
ok('舊 Safari 相容', !/\(\?<[=!]|\.at\(|findLast|structuredClone|\?\?=|\|\|=/.test(readFileSync(new URL('../js/playcmd.js', import.meta.url), 'utf8')));
console.log(fail ? fail + ' 項失敗' : '全部通過（' + (YES.length + SONG.length + NO.length) + ' 句）'); process.exit(fail ? 1 : 0);
