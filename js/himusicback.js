/* 聊天頁 → 本站播放器：把聊天頁正在播的完整版接回來（另一半是 js/himusic.js 的 give／take）。
   js/hientry.js 掛上時呼叫 mount(app)，app 是 js/app.js 的 Component。
   - 從返回快取回來（多數情況）：頁面還是離開時的樣子，播放器停在舊的秒數；js/playguard.js 會在 300 毫秒後自動續播舊的那首，
     所以要在 pageshow 當下就換掉。聊天頁最後播的是精華時，本站的先暫停，不自動出聲。
   - 重新載入回來：曲目與秒數已由 _snapRestore 照 sekai-snap 接好（停著），這裡只補「離開時在播就繼續播」。
   sessionStorage 的 hi-music：{ t, pl:{ q 歌單, i 第幾首, pos 秒, on 在播, abn 音源名, full } }；pl 是 null 表示不接。 */
/* 在聊天頁設的循環與睡眠定時帶回來。播放器可能還沒掛上，等一下再試，等不到就算了 */
function keep(pl, n) {
  const P = window.__player; if (!pl.rep && !pl.end) return;
  if (!P) { if (n) setTimeout(() => keep(pl, n - 1), 500); return; }
  const go = (k, v) => { try { Promise.resolve(P.cmd(k, v)).catch(() => {}); } catch (e) {} };
  if (/^(one|all)$/.test(pl.rep)) go('repeat', pl.rep);
  if (pl.end === 'song') go('sleep', 'song'); else if (pl.end > Date.now()) go('sleep', Math.max(1, Math.round((pl.end - Date.now()) / 6e4)));
}
let done = false;
function read() {
  let d = null; try { d = JSON.parse(sessionStorage.getItem('hi-music') || 'null'); sessionStorage.removeItem('hi-music'); } catch (e) {}
  return d && Date.now() - d.t < 60000 ? d : null;
}
function start(A) {
  const a = A._audio; if (!a) return;
  A.setState({ playAbn: a._abn });
  const p = a.play(); if (p && p.catch) p.catch(() => { if (A._audio === a) A.setState({ playAbn: '' }); });   // 被瀏覽器擋：停在原位等使用者按
}
export function apply(A, d, fresh) {
  const pl = d && d.pl; if (!d) return;
  if (!pl) { if (A._audio && !fresh) stopOnly(A); return; }
  if (!fresh) {
    const q = (pl.q || []).filter(x => x && (x.abn || x.abnV || x.abnS)); if (!q.length) return;
    const i = Math.min(Math.max(0, pl.i | 0), q.length - 1), s = q[i];
    A._killAudio(); A._queue = q; A._queueOrig = q.slice(); A._qIdx = i; A._cur = s;
    const a = A._audio = A._newAudio(pl.abn || A.songAbn(s)); a._resume = Math.max(0, +pl.pos || 0); A._wire(a);
    A.setState({ playerOn: true, plFull: true, playAbn: '', playerCur: s.title || '', playerJkt: s.jkt || '', plPos: a._resume, plDur: 0 }); A._msSoon();
  }
  keep(pl, 20); if (pl.on) start(A);
}
/* 換一個停著的同曲元素：playguard 認的是離開時的那個，換掉它就不會自動續播 */
function stopOnly(A) {
  const o = A._audio, at = o.currentTime || o._lastT || 0, abn = o._abn; A._killAudio();
  const a = A._audio = A._newAudio(abn); a._resume = at; A._wire(a); A.setState({ playAbn: '' }); A._msSoon();
}
export function mount(A) {
  if (done || !A || typeof A._newAudio !== 'function') return; done = true;
  const d = read(); if (d) apply(A, d, true);
  addEventListener('pageshow', e => { if (e.persisted) apply(A, read(), false); });
}
