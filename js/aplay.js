/* ---------- 用說的點歌、AI 操作播放器：共用的執行端 ----------
   三個地方用同一份，按需載入：
   · 聊天頁與小窗 js/hi.js：AI 的 play_music 工具（run）、一看就懂的指令直接做（direct，不送 AI、不花額度）
   · 站上播放器的「用說的點歌」按鈕（open）：標記 data-aplay，js/amp.js 或整合處在按下時叫 open(按鈕, app)
   操作的對象有兩種：
   · 站上播放器：window.__player.cmd(名稱, 參數)。小窗跟母頁同源，直接叫 parent.__player，
     不走 postMessage：要在使用者按下的當下就動作，iPhone／iPad 才放得出聲音
   · 整頁聊天的 js/himusic.js（M）：沒有電台、清單、變速、段落循環這些，叫到就老實回做不到
   結果一律 { ok, code?, note, now? }。有做到才 ok:true；被瀏覽器擋住是 code:'blocked'，不可以說成已經在播。
   歌名、清單名只當文字用（textContent），不當 HTML，也不寫進 console。 */
import { parsePlay } from '/js/playcmd.js?v=305e2fc7c6';
import { make, PICK } from '/js/musicpick.js?v=f89868369f';
const SEARCH = () => import('/js/songsearch.js?v=860456b68e');
const wait = ms => new Promise(r => setTimeout(r, ms));
const stamp = f => (window.SC_DATA_V || {})[f] || 't' + Math.floor(Date.now() / 36e5);
const data = f => import('/data/' + f + '?v=' + stamp(f));
const SLOW = 13000;   // 播放器自己最多等 6 秒出聲，第一次還要先載曲庫
const SAY = { blocked: '準備好了，瀏覽器要你按一下播放才會出聲', soon: '播放器目前沒有這個功能', only_site: '這個功能要在站上的播放器用（右下角小窗或任一頁），這裡做不到', bad: '這個值看不懂', none: '現在沒有在播的歌', time: '等不到結果，請看一下播放器', no: '這個動作沒有完成' };
const bad = (code, note) => ({ ok: false, code, note: note || SAY[code] || SAY.no });

/* ---------- 曲目（第一次要用歌名才載，約 50 KB） ---------- */
let DB = null, PK = null, dbP = null;
export function songs() {
  return dbP || (dbP = Promise.all([SEARCH(), data('hi-vocals.js'), data('song-alias.js')]).then(g => { PK = make(g[0]); DB = PK.musicDb(g[1].HI_VOCALS, g[1].HI_OUTSIDE, g[2].SONG_ALIAS); return DB; }, e => { dbP = null; throw e; }));
}
/* 剛好對到一首才算；同名的、只對到一部分的都不猜 */
function sure(o, self) {
  const h = PK.findSongs(DB, o.song), p = h.length ? h[0].p : 0;
  if (p < .95 || (p < 1 && /^\d+$/.test(o.song)) || h.filter(x => x.p === p).length > 1) return null;
  const r = PK.pickMusic(DB, { action: o.action, song: o.song, vocal: o.vocal, full: true }, { self: self || -1 }); return r.ok && r.exact ? r : null;
}

/* ---------- 站上播放器 ---------- */
const pick = (o, ks) => { const r = {}; ks.forEach(k => { if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') r[k] = o[k]; }); return r; };
/* 播放器回的狀態只留固定欄位，字串截短：之後會給 AI 看 */
function tidy(n) {
  if (!n || typeof n !== 'object') return undefined;
  const cut = v => (typeof v === 'string' ? v.slice(0, 80) : typeof v === 'number' || typeof v === 'boolean' ? v : Array.isArray(v) ? v.slice(0, 5).map(x => cut(x && typeof x === 'object' ? x.title : x)) : undefined), r = {};
  ['id', 'title', 'singers', 'version', 'vocal', 'playing', 'pos', 'dur', 'next', 'left', 'total', 'volume', 'repeat', 'shuffle', 'sleep', 'radio', 'speed', 'mix', 'loop', 'level', 'after', 'smart', 'source'].forEach(k => { const v = cut(n[k]); if (v !== undefined) r[k] = v; });
  r.after = { replay: 'repeat', like: 'similar' }[r.after] || r.after; if (!r.after) delete r.after;   // 跟工具說明用同一組字
  if (n.hid) r.hid = true; if (n.hidn) r.hidn = true;
  if (n.last && n.last.title) r.back = cut(n.last.title);   // 上次聽到的那首：說「繼續」時接得回來
  return r;
}
/* 從聆聽紀錄挑出來的歌（播最近的、最常聽的…）：使用者沒打開「讓 AI 看我的回顧」時，照樣播，但不把歌名交給 AI。
   接下來的歌一律不給；現在這首只有 AI 問「現在播什麼」（status）時才給 */
const seen = () => { try { return !!JSON.parse(localStorage.getItem('sekai-amp-hist') || '{}').ai; } catch (e) { return false; } };
function veil(r, act) {
  const n = r.now; if (!n) return r; const o = Object.assign({}, n), no = (n.hid || n.hidn) && !seen(); delete o.hid; delete o.hidn; if (!no) return Object.assign({}, r, { now: o });
  if (n.hidn) delete o.next; if (n.hid && act !== 'status') { ['id', 'title', 'singers', 'back', 'radio'].forEach(k => { delete o[k]; }); r = Object.assign({}, r, r.ok && { note: '已照做。這些歌來自聆聽紀錄，使用者沒有允許提供歌名' }); }
  return Object.assign({}, r, { now: o });
}
const forAi = run => a => run(a).then(r => (a.ai ? veil(r, a.action) : r));
export function site(P) {
  let last = {};
  const cmd = (name, args) => {
    let p; try { p = Promise.resolve(P.cmd(name, args)); } catch (e) { p = Promise.reject(e); }
    return Promise.race([p, wait(SLOW).then(() => bad('time'))]).then(r => {
      r = r && typeof r === 'object' ? r : bad('no'); const now = tidy(r.now); if (now) last = now;
      return Object.assign({ ok: r.ok === true, note: r.code === 'unknown' ? SAY.soon : String(r.text || r.note || '').slice(0, 300) }, r.history && { info: JSON.stringify(r.history).slice(0, 1200) }, r.ok === true ? null : { code: String(r.code || 'no').slice(0, 30) }, now && { now });
    }, () => bad('no'));
  };
  async function run(a) {
    const v = a.value == null ? '' : String(a.value).trim().toLowerCase(), t = a.tracks || [], on = v === 'on' ? true : v === 'off' ? false : null;
    const ids = t.map(x => +x.id), abns = t.map(x => x.vocal_id || x.abn || '');
    /* 有指定誰唱、哪一版時才帶音源名；沒指定就照使用者在播放器選的版本 */
    const vocal = a.vocal && a.vocal !== 'any' ? a.vocal : undefined, own = vocal || a.who || t.some(x => x.type === 'a');
    switch (a.action) {
      case 'play': case 'next_up': case 'queue': return cmd('play', Object.assign({ ids, mode: { play: 'now', next_up: 'next', queue: 'end' }[a.action] }, vocal && { vocal }, own && { abns }));
      case 'make_list': return cmd('list', Object.assign({ name: String(a.name || 'AI 歌單').slice(0, 30), ids }));
      case 'next': case 'prev': case 'pause': case 'resume': case 'undo': return cmd(a.action);
      case 'stop': return cmd('pause');   // 清單留著，之後還接得回來
      case 'status': return cmd('now');
      case 'volume': {
        let n = +v; if (!/^[+-]?\d{1,3}$/.test(v)) return bad('bad');
        if (/^[+-]/.test(v)) { const r = await cmd('now'), c = r.now && r.now.volume; if (typeof c !== 'number') return bad('no', r.note || SAY.none); n = c + Math.max(-30, Math.min(30, n)); }   // 一次最多加 30：不要突然變大聲
        else if (n > 100) return bad('bad');
        return cmd('volume', Math.max(0, Math.min(100, n)));
      }
      case 'sleep': return v === 'song' ? cmd('sleep', 'song') : /^\d{1,3}$/.test(v) && +v <= 180 ? cmd('sleep', +v) : bad('bad', '睡眠定時是 1～180 分鐘');
      case 'repeat': {
        if (!/^(off|one|all)$/.test(v)) return bad('bad');
        if (v === 'off' && a.any) { const r = await cmd('now'); if (r.now && r.now.loop) return cmd('loop', 'off'); }   // 只說「取消循環」而正在段落循環：取消的是段落循環，清單的重複設定不動
        return cmd('repeat', v);
      }
      case 'shuffle': return on === null ? bad('bad') : cmd('shuffle', on);
      case 'version': return /^(another|sekai|virtual)$/.test(v) ? cmd('source', v) : bad('bad');
      case 'beat': return on === null ? bad('bad') : cmd('mix', on ? 'beat' : 'fade');
      case 'mix': return /^(cut|fade|beat)$/.test(v) ? cmd('mix', v) : bad('bad');
      case 'speed': return /^[+-]$/.test(v) ? cmd('speed', v) : +v >= .5 && +v <= 2 ? cmd('speed', +v) : bad('bad', '速度是 0.5～2 倍');
      case 'loop': {   // 開始-結束：秒數，或播放器自己回報的「分:秒」（now.loop 是 0:20-0:24），一律換成秒再送
        if (/^(line|off|a|b)$/.test(v)) return cmd('loop', v);
        const sec = x => { const k = /^(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/.exec(x); return k ? +k[1] * 60 + +k[2] : /^\d+(\.\d+)?$/.test(x) ? +x : NaN; }, p = v.split('-'), x = sec(p[0]), y = sec(p[1] || '');
        return p.length === 2 && y > x ? cmd('loop', x + '-' + y) : bad('bad');
      }
      case 'level': return on === null ? bad('bad') : cmd('level', on);
      case 'after': return /^(stop|repeat|similar)$/.test(v) ? cmd('after', { stop: 'stop', repeat: 'replay', similar: 'like' }[v]) : bad('bad');
      case 'smart': return /^(new|top|old|fav|oshi|unheard)$/.test(v) ? cmd('smart', { new: 'new', top: 'most', old: 'idle', fav: 'fav', oshi: 'oshi', unheard: 'never' }[v]) : bad('bad');
      /* 自己打字、說話：打開回顧；AI 問：拿摘要，使用者沒在回顧裡允許就拿不到（code 是 consent） */
      case 'history': return /^(recent|week|month|year|all)$/.test(v) ? cmd('history', v === 'recent' ? { act: 'play' } : { act: a.ai ? 'info' : 'open', range: v }) : bad('bad');
      case 'list_io': return /^(import|export)$/.test(v) ? cmd('io', v) : bad('bad');
      case 'fx': return v === 'surround' ? cmd('sfx', { surround: true }) : v === 'surround-off' ? cmd('sfx', { surround: false }) : v === 'off' ? cmd('sfx', { surround: false, preset: 'flat' }) : /^(flat|bass|vocal|treble|live|night)$/.test(v) ? cmd('sfx', { preset: v }) : bad('bad');
      case 'radio': {
        if (v === 'off') return cmd('radio', false);
        if (/^(hype|genki|chill|cry)$/.test(v)) return cmd('radio', 'm:' + v);
        if (v === 'song') return cmd('radio', 'song');
        if (/^(slow|mid|fast|max)$/.test(v)) return cmd('radio', 't:' + (v === 'max' ? 'top' : v));
        if (/^(ln|mmj|vbs|wxs|n25|vs)$/.test(v)) return cmd('radio', 'u:' + v);
        await songs(); const c = PK.readChars(DB, v, 0).ids[0]; return c ? cmd('radio', 'c:' + c) : bad('bad', '電台要給心情、速度、團體或角色');
      }
    }
    return bad('no');
  }
  return { run: forAi(run), warm: () => cmd('now'), get last() { return last; }, get on() { return !!last.playing; }, get held() { return !!(last.title || last.back) && !last.playing; } };
}

/* ---------- 整頁聊天的播放器（js/himusic.js） ---------- */
export function chat(M) {
  const T = { a: 'Another Vocal', s: 'SEKAI ver.', v: 'VIRTUAL SINGER ver.' }, S = () => M.state;
  const now = () => { const s = S(); return s.cur ? tidy({ id: s.cur.id, title: s.cur.title, singers: s.cur.singers.join('、'), version: T[s.cur.type], playing: s.playing, pos: Math.round(s.time), next: s.next, hid: !!s.cur._h, hidn: s.next.some(x => x && x._h), left: s.next.length, volume: s.vol, repeat: s.rep, shuffle: s.shuf, sleep: s.sleep || undefined }) : undefined; };
  const done = (note, more) => Object.assign({ ok: true, note: note || '' }, now() && { now: now() }, more);
  /* 等到真的出聲：播放位置有在動才算 */
  async function sound() {
    const t0 = Date.now(); let p = -1;
    while (Date.now() - t0 < 5000) { const s = S(); if (!s.playing) return s.msg ? bad('no', s.msg) : bad('blocked'); if (p >= 0 && s.time > p + .05) return done(s.mode === 'full' ? '完整版' : '精華約 30 秒'); p = s.time; await wait(200); }
    return done('還在載入，網路可能比較慢');
  }
  async function run(a) {
    const v = a.value == null ? '' : String(a.value).trim().toLowerCase(), s = S(), o = { full: !!a.full, quiet: true };
    switch (a.action) {
      case 'play': return M.play(a.tracks, o) ? sound() : bad('no');
      case 'queue': case 'next_up': { const was = s.playing; if (!M[a.action === 'queue' ? 'queue' : 'insert'](a.tracks, o)) return bad('no'); return was ? done(a.action === 'queue' ? '接在最後' : '下一首播') : sound(); }
      case 'status': return s.cur ? done() : Object.assign(bad('none'), { ok: true });
      case 'next': M.next(); await wait(300); return S().cur ? sound() : bad('none');
      case 'pause': if (s.cur) M.pause(); return s.cur ? done('已暫停') : bad('none');
      case 'stop': M.stop(); return { ok: true, note: '已停止' };
      case 'make_list': case 'radio': case 'version': case 'undo': case 'beat': case 'mix': case 'speed': case 'loop': case 'level': case 'after': case 'smart': case 'history': case 'list_io': return bad('only_site');
    }
    if (a.action === 'fx') return bad('only_site', '音效請按輸入框旁的音符，再按音效鈕調整');
    if (a.action !== 'volume' && a.action !== 'repeat' && !s.cur) return bad('none');
    switch (a.action) {
      case 'prev': M.prev(); return sound();
      case 'resume': if (s.playing) return done('正在播'); M.resume(); return sound();
      case 'volume': { const n = +v; if (!/^[+-]?\d{1,3}$/.test(v) || n > 100) return bad('bad'); const to = Math.max(0, Math.min(100, /^[+-]/.test(v) ? s.vol + Math.max(-30, Math.min(30, n)) : n)); return M.set({ vol: to }) ? done('音量 ' + to) : bad('ios_volume', 'iPhone／iPad 請用機身的音量鍵'); }
      case 'sleep': if (v !== 'song' && !(/^\d{1,3}$/.test(v) && +v <= 180)) return bad('bad', '睡眠定時是 1～180 分鐘'); M.set({ sleep: v === 'song' ? v : +v }); return done(v === 'song' ? '播完這首就停' : +v ? v + ' 分鐘後停' : '已取消定時');
      case 'repeat': if (!/^(off|one|all)$/.test(v)) return bad('bad'); M.set({ rep: v }); return done({ off: '不循環', one: '單曲循環', all: '清單循環' }[v]);
      case 'shuffle': if (!/^(on|off)$/.test(v)) return bad('bad'); M.set({ shuf: v === 'on' }); return done(v === 'on' ? '隨機播放' : '照順序播');
    }
    return bad('no');
  }
  return { run: forAi(run), lite: true, warm() {}, get last() { return now() || {}; }, get on() { return S().playing; }, get held() { return !!S().cur && !S().playing; } };
}

/* ---------- 直接指令 ----------
   direct(整句, 目標, { self 角色 id, live 正在回答 }) → null（交給 AI）或 Promise<{ ok, note, now, action } | null>。
   控制類與曲目已載好的點歌都在呼叫當下同步執行 */
export function direct(text, to, o) {
  o = o || {}; const c = parsePlay(text); if (!c || (o.live && (c.weak || c.song))) return null;
  if (c.weak && !(c.action === 'resume' ? to.held : to.on && (c.action === 'pause' || !to.lite))) return null;   // 變速、循環：正在播、而且這個播放器做得到才算
  const go = a => to.run(a).then(r => Object.assign(r, { action: c.action, value: c.value, title: a.tracks && a.tracks[0].title }));
  if (!c.song) return go(c);
  const play = () => { const r = sure(c, o.self); return r ? go({ action: c.action, tracks: r.tracks, vocal: c.vocal, full: true }) : null; };
  return DB ? play() : Promise.race([songs(), wait(4000).then(() => { throw 0; })]).then(play).catch(() => null);
}
/* 打字時先準備：曲目表與目前狀態。按下送出才開始載的話，iPhone／iPad 會認不得是使用者按的 */
export function warm(text, to) { const c = parsePlay(text); if (!c) return false; if (c.song) songs().catch(() => {}); if (to) to.warm(); return true; }
/* 給人看的一句話。先用播放器自己回的，沒有才用這裡的 */
export function say(r, tr) {
  const t = s => { try { return tr ? tr(s) : s; } catch (e) { return s; } }, n = r.now || {}, F = (s, ...a) => a.reduce((x, y, i) => x.replace('{' + i + '}', y), t(s)), name = r.title || n.title;
  if (!r.ok) return t(r.note || SAY.no);
  if (/^(play|next|prev|resume)$/.test(r.action) && name) return F('播放《{0}》', r.action === 'play' ? name : n.title || name);
  if (r.action === 'next_up' && name) return F('下一首播《{0}》', name);
  if (r.action === 'queue' && name) return F('《{0}》已接在最後', name);
  if (r.action === 'status') return n.title ? F(n.playing === false ? '暫停在《{0}》' : '正在播《{0}》', n.title) + (n.next && n.next[0] ? '，' + F('下一首是《{0}》', n.next[0]) : '') : t(SAY.none);
  const m = /^(音量 )?(\d+)( 分鐘後停)?$/.exec(r.note || ''); if (m && (m[1] || m[3])) return F(m[1] ? '音量 {0}' : '{0} 分鐘後停', m[2]);
  return t(r.note || '好了');
}

/* ---------- 給聊天頁（js/hi.js） ----------
   o：{ dock 在小窗裡, music() → Promise<M>, self() 角色 id, tr } */
export function forHi(o) {
  let S = null, C = null, M = null;
  const P = () => { try { return o.dock && window.parent !== window && window.parent.__player || null; } catch (e) { return null; } };
  const to = () => { const p = P(); return p ? S || (S = site(p)) : C; };
  o.music().then(m => {
    if (!m) return; M = m; C = chat(m);
    /* 小窗裡的歌曲卡片與面板：交給站上播放器放完整版。小窗自己放的話會把站上的佇列停掉 */
    const own = m.play; m.play = (x, p) => {
      const s = P() && to(); if (!s) return own(x, p);
      const l = (Array.isArray(x) ? x : [x]).filter(t => t && t.id), n = s.last; if (!l.length) return false;
      if (l.length === 1 && n.id === l[0].id && n.title) s.run({ action: n.playing ? 'pause' : 'resume' }); else s.run({ action: 'play', tracks: l, who: 1 });
      return true;
    };
  }, () => {});
  /* 停在同一個地方還沒載好 M 時（極少）：等它 */
  const ready = () => { const t = to(); return t ? Promise.resolve(t) : o.music().then(() => to()); };
  return {
    has: s => !!parsePlay(s),
    warm(s) { const t = to(); return warm(s, t); },
    direct(s, live) { const t = to(); return t ? direct(s, t, { self: o.self(), live }) : null; },
    say: r => say(r, o.tr),
    /* 播放器現在是哪首（只有編號），附在送給 AI 的訊息裡 */
    async now() { const t = to(); if (!t) return null; if (P()) await Promise.race([t.warm(), wait(400)]); const n = t.last; return n.id && (!n.hid || seen()) ? { id: n.id, on: n.playing ? 1 : 0 } : null; },
    /* AI 的工具。input 由 Worker 組好：{ action, tracks, value, vocal, name, full } */
    async run(d) {
      let r; const a = d.input || {};
      try { const t = await ready(); r = !t ? bad('no', '播放器載不到，請重新整理') : PICK.indexOf(a.action) >= 0 && !(a.tracks || []).length ? bad('no', '沒有選到歌') : await t.run(Object.assign({}, a, { ai: 1 })); } catch (e) { r = bad('no'); }
      return { output: JSON.stringify(r), is_error: false };
    }
  };
}

/* ---------- 播放器裡的「用說的點歌」 ---------- */
const CSS = `.apl{position:fixed;left:0;right:0;bottom:0;z-index:9500;box-sizing:border-box;max-width:560px;margin:0 auto;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px));border-radius:18px 18px 0 0;background:var(--card,#fff);color:var(--text,#223);box-shadow:0 -8px 32px rgba(0,0,0,.3);font-size:14px;line-height:1.6}
.apl-h{display:flex;align-items:center;margin:0 0 8px}.apl-h b{flex:1;font-size:16px;color:var(--ink,inherit)}
.apl button{min-height:44px;min-width:44px;padding:0 14px;border:1px solid var(--border,#ccd);border-radius:12px;background:none;color:inherit;font:inherit;font-weight:600;cursor:pointer}
.apl button:disabled{opacity:.5}.apl .apl-x{border:0;padding:0}.apl svg{width:20px;height:20px;display:block;margin:auto;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.apl form{display:flex;gap:8px}.apl input{flex:1;min-width:0;height:44px;box-sizing:border-box;padding:0 12px;border:1px solid var(--border,#ccd);border-radius:12px;background:var(--card-2,#f4f5fa);color:inherit;font:inherit;font-size:16px}
.apl .apl-go{border-color:transparent;background:var(--cta,#3a5bd9);color:#fff}.apl .apl-mic[aria-pressed="true"]{background:var(--cta,#3a5bd9);color:#fff}
.apl-m{min-height:22px;margin:10px 0 0}.apl-l{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.apl-l:empty{display:none}.apl-l button{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.apl small{display:block;margin-top:8px;font-size:12px;color:var(--text-2,#667)}.apl :focus-visible{outline:2px solid var(--accent,#3a5bd9);outline-offset:2px}`;
const E = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
const svg = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';   // d 只有下面兩個寫死的圖形
let sheet = null;
export function close() { if (sheet) sheet.end(); }
export function open(from, app) {
  if (sheet) { const on = sheet.box.isConnected; sheet.end(); if (on) return; }   // 播放器被返回鍵收掉時，裡面的這層也跟著不見
  if (!document.getElementById('apl-css')) { const s = E('style'); s.id = 'apl-css'; s.textContent = CSS; document.head.appendChild(s); }
  const t = s => { try { return app && app.tl ? app.tl(s) : s; } catch (e) { return s; } }, to = site(window.__player || { cmd: () => bad('no') });
  const box = E('div', 'apl'), h = E('div', 'apl-h'), x = E('button', 'apl-x'), f = E('form'), i = E('input'), go = E('button', 'apl-go', t('送出')), msg = E('p', 'apl-m'), list = E('div', 'apl-l'), tip = E('small', '', t('直接操作播放器，不會用到 AI 額度'));
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', t('用說的點歌')); h.appendChild(E('b', '', t('用說的點歌'))); x.innerHTML = svg('M6 6l12 12M18 6L6 18'); x.setAttribute('aria-label', t('關閉')); h.appendChild(x);
  i.type = 'text'; i.maxLength = 200; i.autocomplete = 'off'; i.enterKeyHint = 'send'; i.placeholder = t('例如：播放 Tell Your World'); i.setAttribute('aria-label', t('要播什麼、或要播放器做什麼')); go.type = 'submit'; msg.setAttribute('role', 'status');
  f.appendChild(i);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null, mic = null, busy = false, seq = 0;
  if (SR) { mic = E('button', 'apl-mic'); mic.innerHTML = svg('M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4'); mic.setAttribute('aria-label', t('用說的')); mic.setAttribute('aria-pressed', 'false'); mic.onclick = talk; f.appendChild(mic); }
  f.appendChild(go); [h, f, msg, list, tip].forEach(e => box.appendChild(e));
  if (SR) box.appendChild(E('small', '', t('按麥克風會用瀏覽器的語音辨識，聲音可能傳到瀏覽器廠商；說話時音樂先暫停，說完接著播')));
  const chip = (text, fn, raw) => { const b = E('button', '', text); if (raw) b.setAttribute('translate', 'no'); b.onclick = fn; list.appendChild(b); };
  const samples = () => { list.textContent = ''; ['下一首', '30 分鐘後停', '單曲循環', '放鬆電台'].forEach(s => chip(t(s), () => ask(s))); };
  async function ask(s) {
    s = String(s || '').trim(); if (!s || busy) return; const n = ++seq; list.textContent = ''; msg.textContent = ''; busy = go.disabled = true;
    const done = () => { busy = go.disabled = false; };
    let r = null; const p = direct(s, to, {});   // 同步執行，中間不可以先 await
    if (p) { msg.textContent = t('處理中…'); try { r = await p; } catch (e) {} }
    if (n !== seq || !sheet) return; done();
    if (r) { msg.textContent = say(r, t); if (r.ok) i.value = ''; return; }
    msg.textContent = t('這句要請 AI 幫忙，會用到 AI 額度');
    let near = []; try { await songs(); const c = parsePlay(s); near = PK.findSongs(DB, c && c.song || s).slice(0, 3); } catch (e) {}
    if (n !== seq || !sheet) return;
    near.forEach(z => chip('《' + z.x.title + '》', () => { to.run({ action: 'play', tracks: [{ id: z.x.id }] }).then(q => { if (sheet) { list.textContent = ''; msg.textContent = say(Object.assign(q, { action: 'play', title: z.x.title }), t); } }); }, true));
    if (near.length) msg.textContent = t('要播的是這幾首嗎？都不是就交給 AI，會用到 AI 額度');
    chip(t('交給 AI'), () => toAi(app, s));
  }
  function talk() {
    if (rec) { try { rec.stop(); } catch (e) {} return; }
    const was = to.on; let heard = '', why = '';
    rec = new SR(); rec.lang = { en: 'en-US', ja: 'ja-JP', 'zh-CN': 'zh-CN' }[document.documentElement.lang] || 'zh-TW'; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = e => { heard = ''; for (let k = 0; k < e.results.length; k++) heard += e.results[k][0].transcript; i.value = heard; };
    rec.onerror = e => { why = /not-allowed|service/.test(e.error) ? '沒有麥克風權限，請用打字的' : '沒有聽清楚，再說一次或用打字的'; };
    rec.onend = async () => {
      rec = null; mic.setAttribute('aria-pressed', 'false'); if (was) await to.run({ action: 'resume' });   // 先把音樂接回來，再做他說的事
      if (!sheet) return; msg.textContent = ''; if (heard && !why) { to.warm(); ask(heard); } else msg.textContent = t(why || '沒有聽清楚，再說一次或用打字的');
    };
    if (was) to.run({ action: 'pause' });
    try { rec.start(); mic.setAttribute('aria-pressed', 'true'); msg.textContent = t('請說…'); } catch (e) { rec = null; if (was) to.run({ action: 'resume' }); }
  }
  f.onsubmit = e => { e.preventDefault(); ask(i.value); }; i.oninput = () => warm(i.value, to); x.onclick = () => sheet.end();
  /* 播放器在 document 的捕獲階段收 Esc；這裡要更早，不然會把整個播放器關掉 */
  const key = e => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); sheet.end(); } };
  window.addEventListener('keydown', key, true);
  ['click', 'touchstart', 'touchmove', 'touchend'].forEach(k => box.addEventListener(k, e => e.stopPropagation(), { passive: true }));   // 不要被全螢幕播放器當成點擊或下滑收合
  sheet = { box, end() { sheet = null; seq++; window.removeEventListener('keydown', key, true); if (rec) { try { rec.abort(); } catch (e) {} } box.remove(); if (from && from.focus && from.isConnected) from.focus({ preventScroll: true }); } };
  /* 全螢幕播放器開著時 body 其他子元素都是 inert，要放在它裡面 */
  const full = document.querySelector('.amp-full:not(.closing)'); (full || document.body).appendChild(box);
  samples(); to.warm(); songs().catch(() => {}); i.focus({ preventScroll: true });
}
/* 交給 AI：關掉全螢幕播放器（音樂照播）、打開小窗、把這句放進輸入框。要不要送由使用者決定，額度才不會不知不覺用掉 */
async function toAi(app, text) {
  close(); const b = document.querySelector('.amp-full .amp-close'); if (b && b.getClientRects().length) { b.click(); await wait(450); }
  try { await app.loadHelp(); app.hpToggle(true); (await app.dockMod()).ask(text); } catch (e) { if (app && app._toast) app._toast('載入失敗，請稍後再試'); }
}
