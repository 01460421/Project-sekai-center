/* ---------- 劇情廣播劇模式：劇情閱讀器標題列的「廣播劇」按鈕（模板上的 data-drama）→ js/gx.js 點了才載這支 ----------
   主程式沒有預算，這支畫面全部自己畫（原生 DOM），台詞、語音、背景、字幕直接用閱讀器解析好的 state.rd.lines。
   · 全螢幕播放層：背景跟著劇本的換景交叉淡入；說話者名字（角色色）＋Q 版小頭像＋打字機本文；字幕（telop）置中大字
   · 逐句自動演出：有語音播語音、播完接下一句；沒語音依字數停留（每字 90ms、最少 1.4 秒）；速度 0.75×／1×／1.5×
   · 背景音樂與音效：閱讀器的解析把 SoundData 丟掉了，這裡把原始劇本（rd.got）再抓一次，照 Snippets 的順序
     把 Action 7（聲音）對到它後面那一句：BGM 循環、換曲淡入淡出、音量比語音小；SE 單次播放，PlayMode 2 循環開始、
     3 停掉那個循環；PlayMode 4（沒有 BGM 也沒有 SE）是調 BGM 音量；bgm00000 是無聲（停歌）。素材路徑（日服桶）：
       BGM  sound/scenario/bgm/<名>/<名>.mp3
       SE   sound/scenario/se/se_pack00001/<名>.mp3；活動專用的 se_event_<活動素材名>_NNN 在 event_story/event_<…>/scenario_se/
     找不到的音檔安靜略過（js/sb-fallback.js 會先換鏡像再試）
   · 角色小頭像：character/character_sd_l/chr_sp_<遊戲角色 id>.webp（1～26 都有）；角色 id 用 character2ds 從原始劇本重算
   · 控制：播放／暫停、上一句／下一句、速度、自動／手動（手動＝點畫面才下一句）、進度條跳轉、關閉；
     鍵盤：空白鍵暫停、←／→ 上下句、Esc 關閉；手機點畫面下半部＝下一句、上半部＝收起控制列
   · 播完顯示「本話完」，有下一話就能直接接著播
   iPhone／iPad 的 audio.volume 是唯讀：那裡的 BGM 與音效改走 Web Audio 的 GainNode 調音量（素材站有開 CORS）。 */

const SV = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const IC = {
  play: SV('<path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.6-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z" fill="currentColor"/>'),
  pause: SV('<rect x="6" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3" fill="currentColor"/>'),
  prev: SV('<path d="M6 5v14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19 5.9v12.2a.9.9 0 0 1-1.4.75L9.2 12.75a.9.9 0 0 1 0-1.5l8.4-5.9a.9.9 0 0 1 1.4.75z" fill="currentColor"/>'),
  next: SV('<path d="M18 5v14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M5 5.9v12.2a.9.9 0 0 0 1.4.75l8.4-6.1a.9.9 0 0 0 0-1.5L6.4 5.35A.9.9 0 0 0 5 5.9z" fill="currentColor"/>'),
  x: SV('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  more: SV('<path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  again: SV('<path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4M4.5 4.5v4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
};

const CSS = `
.dr{position:fixed;inset:0;z-index:9500;background:#05060a;color:#fff;font-family:inherit;overflow:hidden;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;animation:drIn .3s ease-out}
.dr.closing{animation:drOut .22s ease-in forwards}
@keyframes drIn{from{opacity:0}}@keyframes drOut{to{opacity:0}}
.dr-bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .7s ease;pointer-events:none}
.dr-bg.on{opacity:1}
.dr-shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(0,0,0,.55) 0,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 46%,rgba(0,0,0,.72) 100%)}
.dr button{font-family:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}
.dr svg{width:22px;height:22px;display:block}
.dr-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:10px;padding:calc(10px + env(safe-area-inset-top,0px)) calc(12px + env(safe-area-inset-right,0px)) 10px calc(16px + env(safe-area-inset-left,0px));transition:opacity .25s,transform .25s}
.dr-ttl{flex:1;min-width:0;line-height:1.3;text-shadow:0 1px 6px rgba(0,0,0,.6)}
.dr-ttl b{display:block;font-size:14.5px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dr-ttl span{display:block;font-size:11.5px;opacity:.78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dr-ib{flex:none;width:42px;height:42px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.14);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.dr-ib:hover{background:rgba(255,255,255,.24)}
.dr-ib:focus-visible,.dr-pill:focus-visible,.dr-eb:focus-visible,.dr-rg:focus-visible{outline:2px solid #fff;outline-offset:2px}
.dr-tel{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);width:min(88vw,760px);text-align:center;font-size:clamp(20px,4.6vw,34px);font-weight:800;letter-spacing:2px;line-height:1.5;white-space:pre-line;
  padding:18px 22px;border-top:1px solid rgba(255,255,255,.45);border-bottom:1px solid rgba(255,255,255,.45);background:rgba(0,0,0,.42);text-shadow:0 2px 12px rgba(0,0,0,.7);pointer-events:none;opacity:0;transition:opacity .45s}
.dr-tel.on{opacity:1}
.dr-box{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(112px + env(safe-area-inset-bottom,0px));width:min(calc(100% - 24px),900px);box-sizing:border-box;padding:12px 18px 16px;border-radius:18px;
  background:rgba(12,14,24,.74);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 40px -16px rgba(0,0,0,.6);-webkit-backdrop-filter:blur(14px) saturate(1.3);backdrop-filter:blur(14px) saturate(1.3);transition:opacity .25s,bottom .25s;cursor:pointer}
.dr-box.off{opacity:0;pointer-events:none}
.dr-who{display:flex;align-items:center;gap:9px;min-height:30px;margin-bottom:6px}
.dr-av{flex:none;width:40px;height:40px;margin:-14px 0 -4px -4px;border-radius:50%;background:rgba(255,255,255,.92);box-shadow:0 0 0 2px var(--dr-c,#8b93ac);overflow:hidden;display:grid;place-items:end center}
.dr-av[hidden]{display:none}
.dr-av img{width:118%;height:118%;object-fit:cover;object-position:50% 12%;display:block}
.dr-nm{font-size:15px;font-weight:800;color:var(--dr-c,#fff);padding-left:9px;border-left:4px solid var(--dr-c,#8b93ac);line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;filter:brightness(1.25)}
.dr-txt{font-size:clamp(15px,2.3vw,19px);line-height:1.8;min-height:calc(1.8em * 3);white-space:pre-line;overflow-wrap:anywhere;text-shadow:0 1px 3px rgba(0,0,0,.5)}
.dr-txt i{font-style:normal;visibility:hidden}
.dr-go{position:absolute;right:14px;bottom:8px;opacity:0;transition:opacity .2s;pointer-events:none}
.dr-go svg{width:18px;height:18px}
.dr-box.wait .dr-go{opacity:.85;animation:drBob 1s ease-in-out infinite}
@keyframes drBob{50%{transform:translateY(3px)}}
.dr-ctl{position:absolute;left:0;right:0;bottom:0;padding:8px calc(14px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(14px + env(safe-area-inset-left,0px));
  background:linear-gradient(0deg,rgba(0,0,0,.6),rgba(0,0,0,0));transition:opacity .25s,transform .25s}
.dr-prog{display:flex;align-items:center;gap:10px;max-width:900px;margin:0 auto 4px}
.dr-rg{flex:1;min-width:0;height:24px;margin:0;accent-color:#fff;cursor:pointer;background:transparent}
.dr-cnt{flex:none;font-size:12px;font-variant-numeric:tabular-nums;opacity:.85;min-width:62px;text-align:right}
.dr-btns{display:flex;align-items:center;justify-content:center;gap:6px;max-width:900px;margin:0 auto}
.dr-btns .dr-ib{background:none;-webkit-backdrop-filter:none;backdrop-filter:none}
.dr-btns .dr-ib:hover{background:rgba(255,255,255,.14)}
.dr-btns .dr-pp{width:52px;height:52px;background:#fff;color:#111}
.dr-btns .dr-pp:hover{background:#e8e8ee}
.dr-btns .dr-pp svg{width:24px;height:24px}
.dr-pill{flex:none;min-width:52px;height:34px;padding:0 12px;border:1px solid rgba(255,255,255,.35);border-radius:var(--r-pill);background:rgba(255,255,255,.08);font-size:12.5px;font-weight:700;white-space:nowrap}
.dr-pill[aria-pressed="true"]{background:#fff;color:#111;border-color:#fff}
.dr-sp1{margin-left:auto}.dr-sp2{margin-right:auto}
.dr.zen .dr-top{opacity:0;transform:translateY(-12px);pointer-events:none}
.dr.zen .dr-ctl{opacity:0;transform:translateY(12px);pointer-events:none}
.dr.zen .dr-box{bottom:calc(16px + env(safe-area-inset-bottom,0px))}
.dr-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.dr-hint{position:absolute;left:50%;top:calc(64px + env(safe-area-inset-top,0px));transform:translateX(-50%);max-width:calc(100% - 32px);padding:8px 14px;border-radius:var(--r-pill);background:rgba(0,0,0,.66);font-size:12.5px;line-height:1.4;text-align:center;pointer-events:none;transition:opacity .4s}
.dr-end{position:absolute;inset:0;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.5);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);animation:drIn .4s ease-out}
.dr-end[hidden]{display:none}
.dr-card{width:min(100%,420px);box-sizing:border-box;text-align:center;padding:26px 20px 20px;border-radius:22px;background:rgba(14,16,26,.86);border:1px solid rgba(255,255,255,.16)}
.dr-card h2{margin:0 0 4px;font-size:24px;font-weight:800;letter-spacing:4px}
.dr-card p{margin:0 0 18px;font-size:13px;opacity:.8;line-height:1.6;overflow-wrap:anywhere}
.dr-eb{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;margin-top:8px;padding:9px 14px;border:1px solid rgba(255,255,255,.3);border-radius:14px;background:rgba(255,255,255,.08);font-size:14px;font-weight:700;overflow:hidden}
.dr-eb span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dr-eb svg{width:18px;height:18px;flex:none}
.dr-eb.pri{background:#fff;color:#111;border-color:#fff}
@media (max-width:520px){.dr-box{bottom:calc(104px + env(safe-area-inset-bottom,0px));padding:10px 14px 14px}.dr-btns{gap:2px}.dr-pill{min-width:46px;padding:0 9px}.dr-btns .dr-ib{width:40px;height:40px}.dr-btns .dr-pp{width:48px;height:48px}}
@media (max-width:330px){.dr-pill{min-width:40px;padding:0 7px;font-size:11.5px}.dr-btns .dr-ib{width:36px;height:36px}.dr-cnt{min-width:52px}}
@media (max-height:460px){.dr-box{bottom:calc(92px + env(safe-area-inset-bottom,0px));padding:8px 14px 10px}.dr-txt{min-height:calc(1.7em * 2);line-height:1.7}.dr-tel{top:40%}}
@media (prefers-reduced-motion:reduce){.dr,.dr.closing,.dr-end{animation:none}.dr-bg,.dr-tel{transition:none}.dr-box.wait .dr-go{animation:none}}
`;

import { describe } from '/js/errmsg.min.js?v=ea1659a194';   // 錯誤提示：講清楚原因（js/errmsg.js）
const BGM_VOL = 0.3, SE_VOL = 0.7, GAP = 450, PK = 'sekai-drama', SPEEDS = [0.75, 1, 1.5];
let A = null, ui = null, S = null, ac = null, volOK = null, lastFocus = null, watchT = 0;
// 聲音（BGM、循環音效、單次音效、淡入淡出）跨話保留：接下一話時 BGM 不必斷
const snd = { bgm: null, name: '', vol: 1, loops: new Map(), ses: new Set(), fades: [], fadeT: 0 };
const tr = x => { try { return A && A._introTr ? A._introTr(x) : x; } catch (e) { return x; } };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = s => ui && ui.querySelector(s);
const now = () => (window.performance && performance.now) ? performance.now() : Date.now();
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
const pref = () => { try { return JSON.parse(localStorage.getItem(PK) || '{}') || {}; } catch (e) { return {}; } };
const savePref = o => { try { localStorage.setItem(PK, JSON.stringify(Object.assign(pref(), o))); } catch (e) {} };

/* ---- 音訊小工具 ---- */
function canVol() {
  if (volOK == null) { try { const t = document.createElement('audio'); t.volume = 0.5; volOK = Math.abs(t.volume - 0.5) < 0.01; } catch (e) { volOK = true; } }
  return volOK;
}
const AC = () => window.AudioContext || window.webkitAudioContext;
const useGain = () => !!AC() && (!!window.__dramaGain || !canVol());
function mkAudio(src, loop, gain) {
  const a = new Audio(src); a.preload = 'auto'; a.loop = !!loop;
  if (gain && useGain()) {
    try {
      if (!ac) ac = new (AC())();
      a.crossOrigin = 'anonymous';
      const g = ac.createGain(); ac.createMediaElementSource(a).connect(g); g.connect(ac.destination); a._g = g;
    } catch (e) {}
  }
  return a;
}
function setVol(a, v) {
  v = Math.max(0, Math.min(1, v)); a._v = v;
  if (a._g) { try { a._g.gain.value = v; } catch (e) {} } else { try { a.volume = v; } catch (e) {} }
}
function kill(a) {
  if (!a) return; a._dead = 1;
  snd.fades = snd.fades.filter(f => f.a !== a);
  try { a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {}
  if (a._g) { try { a._g.disconnect(); } catch (e) {} }
}
function fade(a, to, ms, done) {
  snd.fades = snd.fades.filter(f => f.a !== a);
  if (!ms || ms < 30) { setVol(a, to); if (done) done(); return; }
  snd.fades.push({ a, from: a._v != null ? a._v : 0, to, t0: now(), ms, done });
  if (!snd.fadeT) snd.fadeT = setInterval(fadeTick, 40);
}
function fadeTick() {
  const t = now();
  snd.fades = snd.fades.filter(f => {
    const k = Math.min(1, (t - f.t0) / f.ms); setVol(f.a, f.from + (f.to - f.from) * k);
    if (k < 1) return true; if (f.done) f.done(); return false;
  });
  if (!snd.fades.length) { clearInterval(snd.fadeT); snd.fadeT = 0; }
}
const play = a => { if (a && !a._dead) { const p = a.play(); if (p && p.catch) p.catch(() => {}); } };
const bgmUrl = n => A.ASSET + '/sound/scenario/bgm/' + n + '/' + n + '.mp3';
function seUrl(n) {
  const m = /^se_(event_.+)_\d+$/.exec(n);   // 活動專用音效放在該活動的素材夾
  return m ? A.ASSET + '/event_story/' + m[1] + '/scenario_se/' + n + '.mp3' : A.ASSET + '/sound/scenario/se/se_pack00001/' + n + '.mp3';
}
/* 換 BGM：同一首只調音量；換曲時舊的淡出、新的從 0 淡入；空字串＝停歌 */
function bgmTo(name, vol, ms) {
  name = name === 'bgm00000' ? '' : (name || '');
  const cur = snd.bgm;
  snd.vol = vol;
  if (cur && snd.name === name) { fade(cur, vol * BGM_VOL, ms || 500); if (S && !S.paused && cur.paused) play(cur); return; }
  snd.name = name; snd.bgm = null;
  if (cur) fade(cur, 0, ms || 800, () => kill(cur));
  if (!name) return;
  const a = mkAudio(bgmUrl(name), true, true); setVol(a, 0); snd.bgm = a;
  if (S && !S.paused) play(a);
  fade(a, vol * BGM_VOL, ms || 800);
}
function sePlay(c) {
  const a = mkAudio(seUrl(c.Se), c.PlayMode === 2, true); setVol(a, SE_VOL * (c.Volume || 1));
  if (c.PlayMode === 2) { kill(snd.loops.get(c.Se)); snd.loops.set(c.Se, a); }
  else { snd.ses.add(a); a.addEventListener('ended', () => { snd.ses.delete(a); kill(a); }); }
  if (S && !S.paused) play(a);
}
function stopSe() { snd.loops.forEach(kill); snd.loops.clear(); snd.ses.forEach(kill); snd.ses.clear(); }
function stopAll() { stopSe(); kill(snd.bgm); snd.bgm = null; snd.name = ''; snd.fades.forEach(f => kill(f.a)); snd.fades = []; }

/* ---- 從原始劇本找 BGM／音效與角色 id，對到 rd.lines 的每一行（走法跟 js/app.js 的 stParse 一樣） ---- */
async function loadCues(rd) {
  const out = { first: '', cues: {}, gid: {} };
  const u = rd.got || (rd.urls || [])[0]; if (!u) return out;
  const [data, c2d] = await Promise.all([
    (A.fetchT ? A.fetchT(u, {}, 8000) : fetch(u)).then(r => r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))).then(t => JSON.parse(t)),
    Array.isArray(A._c2d) ? A._c2d : Promise.resolve(A.dbGet ? A.dbGet('character2ds') : []).catch(() => []),
  ]);
  const byId = {}; (Array.isArray(c2d) ? c2d : []).forEach(c => { byId[c.id] = c; });
  const talks = data.TalkData || [], ses = data.SpecialEffectData || [], sounds = data.SoundData || [];
  const cues = {}, gid = {}; let k = data.FirstBackground ? 1 : 0, pend = [];
  const take = () => { if (pend.length) { cues[k] = (cues[k] || []).concat(pend); pend = []; } };
  (data.Snippets || []).forEach(sn => {
    if (sn.Action === 1) {
      const td = talks[sn.ReferenceIndex]; if (!td) return;
      const c = byId[(td.TalkCharacters && td.TalkCharacters[0] && td.TalkCharacters[0].Character2dId) || 0];
      if (c && c.characterType === 'game_character' && c.characterId >= 1 && c.characterId <= 26) gid[k] = c.characterId;
      take(); k++;
    } else if (sn.Action === 6) {
      const se = ses[sn.ReferenceIndex]; if (!se) return;
      if (se.EffectType === 7 || se.EffectType === 17 || ((se.EffectType === 8 || se.EffectType === 18 || se.EffectType === 24 || se.EffectType === 38) && se.StringVal)) { take(); k++; }
    } else if (sn.Action === 7) {
      const s = sounds[sn.ReferenceIndex]; if (s) pend.push(s);
    }
  });
  take();
  out.first = data.FirstBgm || '';
  // 對不上（閱讀器的解析改過）就只放開場 BGM，不要把音效與頭像放錯句
  if (k === (rd.lines || []).length) { out.cues = cues; out.gid = gid; }
  return out;
}

/* ---- 一話的演出狀態 ---- */
function build(rd) {
  const steps = []; let bg = '', from = 0;
  rd.lines.forEach((l, i) => {
    if (l.t === 'bg') { bg = l.img; return; }
    if (l.t === 'talk' || l.t === 'telop') { steps.push({ li: i, from, l, bg }); from = i + 1; }
  });
  return { rd, steps, i: -1, tok: 0, paused: false, manual: !!pref().man, speed: SPEEDS.indexOf(pref().sp) >= 0 ? pref().sp : 1,
    typed: true, full: '', shown: 0, typeT: 0, va: null, pre: null, wT: 0, wLeft: null, wT0: 0, need: '', ended: false, cue: null };
}
function applyCues(cue) {
  // 每一句當下該有的 BGM（跳句時直接切過去用）
  let name = cue.first, vol = 1;
  S.steps.forEach(st => {
    st.cues = [];
    for (let i = st.from; i <= st.li; i++) if (cue.cues[i]) st.cues = st.cues.concat(cue.cues[i]);
    st.cues.forEach(c => { if (c.Bgm) { name = c.Bgm; vol = c.Volume || 1; } else if (c.PlayMode === 4 && !c.Se) vol = c.Volume || 1; });
    st.bgm = name; st.bgmVol = vol; st.gid = cue.gid[st.li] || 0;
  });
}
function fireCues(st) {
  (st.cues || []).forEach(c => {
    const ms = (c.Duration || 0) * 1000;
    if (c.Bgm) bgmTo(c.Bgm, c.Volume || 1, ms);
    else if (c.Se) { if (c.PlayMode === 3) { kill(snd.loops.get(c.Se)); snd.loops.delete(c.Se); } else sePlay(c); }
    else if (c.PlayMode === 4) { snd.vol = c.Volume || 1; if (snd.bgm) fade(snd.bgm, snd.vol * BGM_VOL, ms || 500); }
  });
}

/* ---- 畫面 ---- */
function mountUi() {
  if (!document.getElementById('dr-css')) { const st = document.createElement('style'); st.id = 'dr-css'; st.textContent = CSS; document.head.appendChild(st); }
  const f = document.createElement('div');
  f.className = 'dr'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', tr('廣播劇'));
  f.innerHTML = `
    <img class="dr-bg" alt="" referrerpolicy="no-referrer" decoding="async"><img class="dr-bg" alt="" referrerpolicy="no-referrer" decoding="async">
    <div class="dr-shade"></div>
    <div class="dr-tel"></div><div class="dr-sr" aria-live="polite"></div>
    <div class="dr-box off">
      <div class="dr-who"><span class="dr-av" hidden><img alt="" referrerpolicy="no-referrer" decoding="async"></span><span class="dr-nm"></span></div>
      <div class="dr-txt"></div>
      <span class="dr-go">${IC.more}</span>
    </div>
    <div class="dr-top">
      <div class="dr-ttl"><b></b><span></span></div>
      <button type="button" class="dr-ib" data-a="close" aria-label="${esc(tr('關閉'))}" title="${esc(tr('關閉'))}">${IC.x}</button>
    </div>
    <div class="dr-ctl">
      <div class="dr-prog"><input type="range" class="dr-rg" min="0" max="0" step="1" value="0" aria-label="${esc(tr('播放進度'))}"><span class="dr-cnt"></span></div>
      <div class="dr-btns">
        <button type="button" class="dr-pill dr-sp1" data-a="speed"></button>
        <button type="button" class="dr-ib" data-a="prev" aria-label="${esc(tr('上一句'))}" title="${esc(tr('上一句'))}">${IC.prev}</button>
        <button type="button" class="dr-ib dr-pp" data-a="toggle"></button>
        <button type="button" class="dr-ib" data-a="next" aria-label="${esc(tr('下一句'))}" title="${esc(tr('下一句'))}">${IC.next}</button>
        <button type="button" class="dr-pill dr-sp2" data-a="mode"></button>
      </div>
    </div>
    <div class="dr-end" hidden><div class="dr-card"></div></div>`;
  document.body.appendChild(f); ui = f;
  const rg = $('.dr-rg');
  rg.addEventListener('input', () => { if (S) $('.dr-cnt').textContent = (+rg.value + 1) + ' / ' + S.steps.length; });
  rg.addEventListener('change', () => { if (S && S.steps.length && !S.loading) go(+rg.value, true); });
  f.addEventListener('click', onClick);
  const av = $('.dr-av img');
  av.addEventListener('load', () => { av.parentNode.hidden = false; });
  av.addEventListener('error', () => setTimeout(() => { if (av.classList.contains('sb-miss') || !av.complete || !av.naturalWidth) av.parentNode.hidden = true; }, 60));
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  addEventListener('popstate', onPop);
  try { lastFocus = document.activeElement; } catch (e) {}
  ui._ovf = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
}
function setBg(url) {
  if (!ui || !url || S.bg === url) return;
  S.bg = url; const imgs = ui.querySelectorAll('.dr-bg'), on = imgs[0].classList.contains('on') ? 0 : 1, nx = imgs[1 - on];
  nx.onload = () => { if (S && S.bg === url) { nx.classList.add('on'); imgs[on].classList.remove('on'); } };
  nx.src = url;
}
function setAvatar(gid, color) {
  const box = $('.dr-av'), im = $('.dr-av img'); box.style.setProperty('--dr-c', color || '#8b93ac');
  if (!gid) { box.hidden = true; im.removeAttribute('data-g'); return; }
  if (im.getAttribute('data-g') === String(gid)) return;
  box.hidden = true; im.setAttribute('data-g', gid); im.src = A.ASSET + '/character/character_sd_l/chr_sp_' + gid + '.webp';
}
function drawText() {
  const t = $('.dr-txt'), s = S.full, n = S.shown;
  t.innerHTML = esc(s.slice(0, n)) + (n < s.length ? '<i>' + esc(s.slice(n)) + '</i>' : '');
}
function typeStart(text) {
  clearInterval(S.typeT); S.full = text; S.shown = reduced() ? text.length : 0; S.typed = S.shown >= text.length; drawText();
  if (!S.typed && !S.paused) typeRun();
}
function typeRun() {
  clearInterval(S.typeT);
  const tok = S.tok;
  S.typeT = setInterval(() => {
    if (!S || S.tok !== tok) return;
    S.shown = Math.min(S.full.length, S.shown + 1); drawText();
    if (S.shown >= S.full.length) { clearInterval(S.typeT); S.typed = true; waitMark(); }
  }, 34 / S.speed);
}
function typeDone() { clearInterval(S.typeT); S.shown = S.full.length; S.typed = true; drawText(); waitMark(); }
function waitMark() { const b = $('.dr-box'); if (b) b.classList.toggle('wait', !!(S && S.typed && S.manual && !S.ended)); }
function updCtl() {
  if (!ui || !S) return;
  const n = S.steps.length, rg = $('.dr-rg');
  rg.max = Math.max(0, n - 1); rg.value = Math.max(0, S.i);
  $('.dr-cnt').textContent = Math.max(1, S.i + 1) + ' / ' + n;
  const pp = $('.dr-pp'); pp.innerHTML = S.paused ? IC.play : IC.pause;
  pp.setAttribute('aria-label', tr(S.paused ? '播放' : '暫停')); pp.title = tr(S.paused ? '播放' : '暫停');
  const sp = $('[data-a="speed"]'); sp.textContent = S.speed + '×'; sp.setAttribute('aria-label', tr('播放速度') + ' ' + S.speed + '×'); sp.title = tr('播放速度');
  const md = $('[data-a="mode"]'); md.textContent = tr(S.manual ? '手動' : '自動'); md.setAttribute('aria-pressed', String(!S.manual));
  md.title = tr(S.manual ? '手動：點畫面才換下一句' : '自動：一句播完自動接下一句');
  waitMark();
}
function hint() {
  if (pref().h) return; savePref({ h: 1 });
  const h = document.createElement('div'); h.className = 'dr-hint'; h.textContent = tr('點畫面下半部換下一句，點上半部收起控制列');
  ui.appendChild(h); setTimeout(() => { h.style.opacity = '0'; setTimeout(() => h.remove(), 500); }, 4200);
}

/* ---- 演出流程 ---- */
function clearLine() {
  clearInterval(S.typeT); clearTimeout(S.wT); S.wT = 0; S.wLeft = null; S.need = '';
  const a = S.va; S.va = null; if (a) { a.onended = null; kill(a); }
}
function go(i, jump) {
  if (!S || !ui) return;
  if (i >= S.steps.length) { finish(); return; }
  i = Math.max(0, i);
  clearLine(); S.ended = false; $('.dr-end').hidden = true;
  S.i = i; const tok = ++S.tok, st = S.steps[i], l = st.l;
  if (jump) { stopSe(); bgmTo(st.bgm || '', st.bgmVol || 1, 600); } else fireCues(st);
  setBg(st.bg);
  $('.dr-sr').textContent = l.t === 'talk' ? (l.name ? l.name + '：' : '') + (l.body || '') : (l.text || '');
  const box = $('.dr-box'), tel = $('.dr-tel');
  if (l.t === 'talk') {
    tel.classList.remove('on'); box.classList.remove('off');
    $('.dr-nm').textContent = l.name || ''; $('.dr-nm').style.setProperty('--dr-c', l.color || '#8b93ac');
    setAvatar(st.gid, l.color);
    typeStart(l.body || '');
  } else {
    box.classList.add('off'); tel.textContent = l.text || ''; tel.classList.add('on'); S.full = ''; S.typed = true;
  }
  S.need = 'start';
  if (!S.paused) startLine(tok);
  preload(i + 1);
  updCtl();
}
/* 這一句開始「動」：有語音就播，沒有就依字數計時（暫停中進來的句子等按播放才開始） */
function startLine(tok) {
  const st = S.steps[S.i]; S.need = '';
  if (st.l.t === 'talk' && st.l.voice) voice(st, tok);
  else lineWait(st, tok);
}
function lineWait(st, tok) {
  if (tok !== S.tok) return;
  const n = st.l.t === 'talk' ? (st.l.body || '').replace(/\s/g, '').length : (st.l.text || '').length + 8;
  wait(Math.max(1400, n * 90) / S.speed, tok);
}
function wait(ms, tok) {
  clearTimeout(S.wT); S.wLeft = ms; S.wT0 = now();
  if (S.manual || S.paused) return;
  S.wT = setTimeout(() => { if (S && S.tok === tok) { S.wLeft = null; go(S.i + 1); } }, ms);
}
function voice(st, tok) {
  let a = S.pre && S.pre.src === st.l.voice ? S.pre.a : null; S.pre = null;
  if (!a) a = new Audio(st.l.voice);
  S.va = a; let tried = 0, fell = false;
  try { a.defaultPlaybackRate = a.playbackRate = S.speed; } catch (e) {}
  const fallback = () => { if (fell || S.va !== a || tok !== S.tok) return; fell = true; S.va = null; kill(a); lineWait(st, tok); };
  a.onended = () => { if (S && S.va === a && tok === S.tok) { S.va = null; kill(a); wait(GAP / S.speed, tok); } };
  // 載入失敗：js/sb-fallback.js 會先換鏡像重載；過一下還是錯就改成依字數停留
  a.addEventListener('error', () => setTimeout(() => { if (a.error && a.networkState === 3) fallback(); }, 900));
  const go2 = () => {
    if (S.va !== a || tok !== S.tok || S.paused) return;
    const p = a.play();
    if (p && p.catch) p.catch(e => {
      if (S.va !== a || tok !== S.tok || S.paused) return;
      if (e && e.name === 'NotAllowedError') { fallback(); return; }   // 瀏覽器不准自動播放：照字數走
      if (tried++ < 1) setTimeout(go2, 500); else fallback();
    });
  };
  go2();
}
function preload(i) {
  const st = S.steps[i]; if (!st) return;
  if (st.l.t === 'talk' && st.l.voice && !(S.pre && S.pre.src === st.l.voice)) { if (S.pre) kill(S.pre.a); const a = new Audio(st.l.voice); a.preload = 'auto'; S.pre = { src: st.l.voice, a }; }
  if (st.bg && st.bg !== S.bg) { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.src = st.bg; }
}
function pause() {
  if (!S || S.paused) return; S.paused = true;
  clearInterval(S.typeT);
  if (S.wT) { clearTimeout(S.wT); S.wT = 0; S.wLeft = Math.max(0, S.wLeft - (now() - S.wT0)); }
  if (S.va) { try { S.va.pause(); } catch (e) {} }
  if (snd.bgm) { try { snd.bgm.pause(); } catch (e) {} }
  snd.loops.forEach(a => { try { a.pause(); } catch (e) {} });
  snd.ses.forEach(kill); snd.ses.clear();
  updCtl();
}
function resume() {
  if (!S || !S.paused) return; S.paused = false;
  if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
  if (S.ended) { go(0, true); return; }
  play(snd.bgm); snd.loops.forEach(play);
  if (!S.typed) typeRun();
  if (S.need === 'start') startLine(S.tok);
  else if (S.va) { const a = S.va, tok = S.tok; const p = a.play(); if (p && p.catch) p.catch(() => { if (S.va === a && tok === S.tok) { S.va = null; kill(a); lineWait(S.steps[S.i], tok); } }); }
  else if (S.wLeft != null) wait(S.wLeft, S.tok);
  else if (!S.manual) wait(GAP / S.speed, S.tok);
  updCtl();
}
function finish() {
  if (!S) return;
  clearLine(); S.ended = true; S.paused = true;
  stopSe(); if (snd.bgm) { const a = snd.bgm; snd.bgm = null; snd.name = ''; fade(a, 0, 2500, () => kill(a)); }
  const rd = S.rd, nav = rd.nav, nx = nav && nav.rows[nav.i + 1];
  card(`<h2>${esc(tr('本話完'))}</h2><p>${esc(rd.title || '')}</p>`
    + (nx ? `<button type="button" class="dr-eb pri" data-a="nextep">${IC.next}<span>${esc(tr('下一話'))}${nx.label ? '：' + esc(nx.label) : ''}</span></button>` : '')
    + `<button type="button" class="dr-eb" data-a="again">${IC.again}<span>${esc(tr('重新播放'))}</span></button>`
    + `<button type="button" class="dr-eb" data-a="close">${IC.x}<span>${esc(tr('關閉'))}</span></button>`);
  updCtl();
}
function card(html) {
  const e = $('.dr-end'); e.querySelector('.dr-card').innerHTML = html; e.hidden = false;
  const b = e.querySelector('button'); if (b) { try { b.focus({ preventScroll: true }); } catch (er) {} }
}
/* 接下一話：交給閱讀器打開（同一份已讀紀錄、上下話清單），等劇本載好再從頭播 */
let retryEp = null;   // 下一話載入失敗時記住是哪一話：「再試一次」重開同一話（不能再叫 nextEp，失敗那話已經變成目前這話，會跳過一話）
function nextEp(again) {
  const rd = A.state.rd, nav = rd && rd.nav, r = again ? again.r : nav && nav.rows[nav.i + 1], rows = again ? again.rows : nav && nav.rows; if (!r) return;
  clearLine(); stopAll(); S.loading = true; retryEp = null;
  card(`<h2 style="font-size:17px;letter-spacing:1px">${esc(tr('載入下一話…'))}</h2>`);
  const old = rd, t0 = now();
  try { A.stOpenRow(r, null, rows); } catch (e) {}
  const poll = () => {
    if (!ui || !S || !S.loading) return;
    const x = A.state.rd;
    if (x && x !== old && x.lines && x.lines.length) { start(x); return; }
    const err = x && x !== old && x.err;
    if (err || now() - t0 > 25000) {
      S.loading = false; retryEp = { r, rows };
      // 閱讀器的錯誤是「劇本載入失敗（HTTP 404）」這種字串：分出離線／找不到／伺服器故障／逾時，講清楚再給重試
      const m = /（([^（）]*)）\s*$/.exec(err || ''), info = describe(err ? (m ? m[1] : err) : { name: 'TimeoutError' }, { what: '下一話的劇本', src: '劇本來源' });
      card(`<h2 style="font-size:17px;letter-spacing:1px">${esc(info.title)}</h2><p>${esc(info.hint)}</p>`
        + (info.retry || info.reload ? `<button type="button" class="dr-eb pri" data-a="retryep">${IC.again}<span>${esc(tr('再試一次'))}</span></button>` : '')
        + `<button type="button" class="dr-eb" data-a="close">${IC.x}<span>${esc(tr('關閉'))}</span></button>`);
      return;
    }
    setTimeout(poll, 150);
  };
  poll();
}
async function start(rd) {
  if (S) clearLine();
  S = build(rd);
  if (!S.steps.length) { close(); return; }
  $('.dr-ttl b').textContent = rd.title || ''; $('.dr-ttl span').textContent = [A.ST_KIND && A.ST_KIND[rd.kind], rd.sub].filter(Boolean).join(' · ');
  $('.dr-end').hidden = true;
  const first = S.steps[0]; setBg(first.bg);
  $('.dr-box').classList.remove('off'); $('.dr-nm').textContent = ''; $('.dr-txt').textContent = tr('準備中…');
  /* 準備中（抓音效表、等 AI 翻譯，最長 90 秒）標成 loading：以前這時按播放鍵或空白鍵會 resume()，
     過一下就自己從第一句開演（沒翻譯、沒音效），等準備好又被拉回第一句重來 */
  S.paused = true; S.loading = true; updCtl();
  const me = S;
  let cue = { first: '', cues: {}, gid: {} };
  /* 台服模式、這一話只有日文原文（日服先行等）：先拿 AI 中文翻譯（後台多半已預先翻好，直接是快取）；台服有翻譯的照舊 */
  const trP = (async () => {
    try {
      if (!A.stxTrCan || !A.stxTrCan(rd)) return null;
      let t = A.stxTrOf(A.state, rd);
      if (!t || !t.map) { $('.dr-txt').textContent = tr('AI 翻譯中…'); t = await Promise.race([A.stxTr(true), new Promise(r => setTimeout(() => r(null), 90000))]); }
      return t && t.map ? t : null;
    } catch (e) { return null; }
  })();
  try { cue = await Promise.race([loadCues(rd), new Promise(r => setTimeout(() => r(null), 6000))]) || cue; } catch (e) {}
  const trT = await trP;
  if (S !== me || !ui) return;
  S.loading = false;
  if (trT) { const L = A.stxTrApply(rd.lines, trT); S.steps.forEach(st => { st.l = L[st.li] || st.l; }); }
  S.cue = cue; applyCues(cue); S.paused = false;
  bgmTo(cue.first || '', 1, 800);
  go(0);
  try { $('.dr-pp').focus({ preventScroll: true }); } catch (e) {}
}

/* ---- 操作 ---- */
function act(a) {
  if (!S || (S.loading && a !== 'close')) return;
  if (a === 'close') close();
  else if (a === 'toggle') S.paused ? resume() : pause();
  else if (a === 'prev') go(Math.max(0, S.i - 1), true);
  else if (a === 'next') { if (S.i < S.steps.length - 1) go(S.i + 1); else finish(); }
  else if (a === 'speed') {
    S.speed = SPEEDS[(SPEEDS.indexOf(S.speed) + 1) % SPEEDS.length]; savePref({ sp: S.speed });
    if (S.va) { try { S.va.playbackRate = S.speed; } catch (e) {} }
    if (!S.typed && !S.paused) typeRun();
    updCtl();
  } else if (a === 'mode') {
    S.manual = !S.manual; savePref({ man: S.manual ? 1 : 0 });
    if (S.manual) { clearTimeout(S.wT); S.wT = 0; }
    else if (!S.paused && !S.ended && !S.va && S.need !== 'start') wait(S.wLeft != null ? S.wLeft : GAP / S.speed, S.tok);
    updCtl();
  } else if (a === 'again') { S.paused = false; go(0, true); }
  else if (a === 'nextep') nextEp();
  else if (a === 'retryep' && retryEp) nextEp(retryEp);
}
/* 點畫面：還在打字就先把這句顯示完，再點才下一句；上半部收起／叫回控制列 */
function tapNext() {
  if (S.ended || S.loading) return;
  if (!S.typed) { typeDone(); return; }
  if (S.i < S.steps.length - 1) go(S.i + 1); else finish();
}
function onClick(e) {
  const t = e.target, b = t.closest && t.closest('button');
  if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (er) {} }
  if (b && ui.contains(b)) { act(b.getAttribute('data-a')); return; }
  if (!S || t.closest('.dr-ctl,.dr-top,.dr-end,input')) return;
  const r = ui.getBoundingClientRect();
  if (t.closest('.dr-box') || e.clientY > r.top + r.height * 0.45) tapNext();
  else ui.classList.toggle('zen');
}
function onKey(e) {
  if (!ui) return;
  const k = e.key;
  if (k === 'Tab') {   // 焦點留在播放層裡
    const fs = [...ui.querySelectorAll('button,input')].filter(x => x.offsetParent !== null && !x.closest('[hidden]'));
    if (!fs.length) return;
    const i = fs.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === fs.length - 1 || i < 0) { e.preventDefault(); fs[e.shiftKey ? fs.length - 1 : 0].focus(); }
    return;
  }
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  else if (k === ' ' || k === 'Spacebar') { e.preventDefault(); e.stopPropagation(); if (S && !S.loading) act('toggle'); }
  else if (k === 'ArrowRight' || k === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); if (S && !S.loading) act(k === 'ArrowRight' ? 'next' : 'prev'); }
}
// 空白鍵在按鈕上放開時瀏覽器會再按一次那顆按鈕：已經在 keydown 處理過了，這裡擋掉
function onKeyUp(e) { if (ui && (e.key === ' ' || e.key === 'Spacebar')) { e.preventDefault(); e.stopPropagation(); } }
function onPop() { close(); }

export function close() {
  if (!ui) return;
  if (S) { clearLine(); if (S.pre) kill(S.pre.a); S.loading = false; }
  stopAll(); S = null;
  clearInterval(watchT); watchT = 0;
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('keyup', onKeyUp, true);
  removeEventListener('popstate', onPop);
  const f = ui; ui = null;
  document.documentElement.style.overflow = f._ovf || '';
  f.classList.add('closing'); setTimeout(() => f.remove(), reduced() ? 0 : 220);
  if (ac) { try { ac.suspend(); } catch (e) {} }
  try { if (lastFocus && lastFocus.focus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); } catch (e) {}
}
/* js/gx.js 呼叫：用閱讀器目前開著的那一話開播 */
export function open(app) {
  A = app;
  const rd = app && app.state && app.state.rd;
  if (!rd || !rd.lines || !rd.lines.some(l => l.t === 'talk' || l.t === 'telop')) { try { app._toast(tr('劇本還沒載入完成')); } catch (e) {} return; }
  if (ui) close();
  // 停掉主播放器的音樂與閱讀器自己的語音（同 js/app.js 的 stVoice）
  try { app.stStopVoice(); } catch (e) {}
  try { app._killAudio(); app.setState({ playAbn: '' }); } catch (e) {}
  if (useGain()) { try { if (!ac) ac = new (AC())(); if (ac.state === 'suspended') ac.resume(); } catch (e) {} }
  mountUi(); hint();
  start(rd);
  // 閱讀器被關掉或換頁了（rd 不見）：跟著收
  watchT = setInterval(() => { if (ui && S && !S.loading && !(A.state && A.state.rd)) close(); }, 600);
}
