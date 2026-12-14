/* 全模擬譜面預覽的「趣味模式」：練習分頁裡按了才載（js/chartsim.js 的 loadFun）。
   都是這次瀏覽才有效的玩法變化，不存進設定、預設全關；關掉就跟原本完全一樣。
   ・音符變換：把整張譜的單點與長押頭尾換成 Flick／Trace／關鍵（音符數不變；判定窗照原本的規則，換成哪一種就照那一種判）
   ・音符速度：暫時用 1（很慢）或 16（比正常上限 12 還快）
   ・遮住半邊：左半或右半的軌道蓋起來，只剩判定線前一小段看得到
   ・2 倍速：就是練習分頁原本的播放速度設定，放在這裡方便一鍵切換
   構想參考 SYSbuga（github.com/Sbotga/sysbuga）的譜面彩蛋，程式是本站自己寫的。 */

const NOTE = [['', '不變'], ['flick', '全部 Flick'], ['trace', '全部 Trace'], ['crit', '全部關鍵']];
const SPD = [[0, '照設定'], [1, '1（很慢）'], [16, '16（超快）']];
const HALF = [['', '不遮'], ['left', '遮左半'], ['right', '遮右半']];

/* 譜面變換：直接改 buildChart() 剛產生的那份（每次重新產生，不會動到原始譜面） */
export function funChart(ch, mode) {
  if (!mode || !ch) return ch;
  const one = o => {
    if (mode === 'crit') o.critical = true;
    else if (mode === 'flick') { o.trace = false; o.flick = o.flick || 'up'; }   // 原本有方向的照舊，其他往上撥
    else if (mode === 'trace') { o.trace = true; o.flick = null; }
  };
  for (const s of ch.singles) one(s);
  for (const sl of ch.slides) {
    if (mode === 'crit') sl.critical = true;
    for (const c of sl.conns) {
      if (c.type === 'end') one(c);
      else if (c.type === 'start') { if (mode === 'flick') continue; one(c); }   // 長押頭沒有 Flick 這種音符：全部 Flick 時只換尾端
      else if (mode === 'crit' && (c.type === 'tick' || c.type === 'attach')) c.critical = true;
    }
  }
  return ch;
}

/* 面板：api = { fun: 目前狀態 {note, spd, half}, set(k, v), rate: 目前播放速度, setRate(v), mk } */
export function funPanel(api) {
  const mk = api.mk, box = mk('div', 'cs-fun'), syncs = [];
  const chipRow = (label, opts, cur, on) => {
    const r = mk('div', 'cs-row cs-row-chips'), t = mk('span', 'cs-l'), cb = mk('span', 'mk-chips cs-chips');
    const sync = () => cb.querySelectorAll('.mk-chip').forEach(x => x.classList.toggle('on', x.dataset.v === String(cur())));
    t.textContent = label;
    for (const [v, n] of opts) {
      const b = mk('button', 'mk-chip'); b.type = 'button'; b.textContent = n; b.dataset.v = String(v);
      b.addEventListener('click', () => { on(v); sync(); });
      cb.appendChild(b);
    }
    sync(); syncs.push(sync);
    r.append(t, cb); return r;
  };
  box.sync = () => syncs.forEach(f => f());   // 播放速度滑桿、暫停選單調速度之後，chartsim 的 syncPanel 會叫這個讓選取狀態跟上
  const F = api.fun;
  box.append(
    chipRow('音符變換', NOTE, () => F.note, v => api.set('note', v)),
    chipRow('音符速度', SPD, () => F.spd, v => api.set('spd', v)),
    chipRow('遮住半邊軌道', HALF, () => F.half, v => api.set('half', v)),
    chipRow('播放速度', [[1, '1×'], [2, '2×']], () => api.rate() === 2 ? 2 : api.rate() === 1 ? 1 : 0, v => api.setRate(v)));
  const n = mk('p', 'mk-note');
  n.textContent = '只在這次瀏覽有效，重新整理就回到一般模式；播放速度是練習設定，會記住。換音符種類後遊玩時照新的種類判定，判定時間窗不變。';
  const src = mk('p', 'mk-note'); src.textContent = '趣味模式構想參考 SYSbuga';
  box.append(n, src);
  return box;
}
