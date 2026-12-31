/* 收音或唸回答時，讓站上的音樂先停下來，結束後接回去。語音助手與「小窗在唸」都用這支（js/hidock.js 收到小窗的 hush 才載）。
   用暫停不用調音量：iPhone／iPad 的音量不能用程式改，而且會跟換歌的淡入淡出互相蓋掉。
   key：是誰要安靜（voice 語音助手、dock 小窗），全部都結束才接回去。 */
let held = null; const who = {};
export function hold(app, key) {
  who[key] = 1; if (held) return; const s = held = {}, P = window.__player, b = window.__bgm, st = b && b.state && b.state();
  /* 播放器那條線提供了暫停與恢復就用它的 */
  if (P && typeof P.hold === 'function' && typeof P.release === 'function') { s.p = P; try { P.hold('voice'); } catch (e) { s.p = null; } }
  if (!s.p && app._audio && app.state.playAbn) { s.a = app._audio; app._plCtl('toggle'); }
  if (st && st.on && st.playing && st.el) { s.bgm = 1; st.el.pause(); }
  s.was = window.__bgmBusy; s.busy = () => true; window.__bgmBusy = s.busy;   // 這段時間背景音樂不可以自己接回來
  if (key === 'voice' && app._dock && app._dock.voice) app._dock.voice.hold(true);
}
export function release(app, key) {
  delete who[key]; const s = held; if (!s) return;
  if (key === 'voice' && app._dock && app._dock.voice) app._dock.voice.hold(false);
  if (Object.keys(who).length) return; held = null;
  if (window.__bgmBusy === s.busy) window.__bgmBusy = s.was;
  if (s.p) { try { s.p.release('voice'); } catch (e) {} } else if (s.a && app._audio === s.a && !app.state.playAbn && s.a.paused) app._plCtl('toggle');   // 途中使用者自己換歌、關掉播放器就不動
  else if (s.bgm && window.__bgm && window.__bgm.state().on) window.__bgm.set(true);
}
