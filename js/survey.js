/* ---------- 首頁的二選一問卷（約 2～3 分鐘） ----------
   23 題，每題兩個選項。前半是「幫你調設定」（伺服器、外觀、首頁、常用功能…），後半是給我們的反饋。
   做完先列出「依你的回答可以幫你這樣調整」讓使用者勾選，按下才套用；答案匿名送到 Worker 的 /survey（後台看統計）。
   用法：const m = await import('./js/survey.js'); m.openSurvey({ tr, plan(a) → [{ k, t }], apply(a, keys), submit(payload) → Promise, onClose })
   這個檔只管畫面；題目怎麼對應到設定（plan／apply）寫在 js/app.js 的 _surveyPlan／_surveyApply。 */

export const SURVEY_V = 2;   // 2：加了 5 題「對最近更新的看法」
// k：'cfg' 會幫你調設定、'fb' 只是反饋。hint 顯示在題目下面
export const QUESTIONS = [
  { id: 'srv', k: 'cfg', q: '你主要玩哪一服？', a: ['台服', '日服'], hint: '首頁、活動與卡池都會顯示這一服的資料' },
  { id: 'dev', k: 'fb', q: '最常用什麼看本站？', a: ['手機', '電腦'] },
  { id: 'theme', k: 'cfg', q: '畫面喜歡哪一種？', a: ['亮色', '暗色'] },
  { id: 'skin', k: 'cfg', q: '版面風格偏好？', a: ['簡潔清爽', '有舞台氛圍'], hint: '之後在「設定」還有文青版、六個團體版可以換' },
  { id: 'run', k: 'cfg', q: '活動期間你通常？', a: ['認真衝榜', '隨緣玩玩'] },
  { id: 'collect', k: 'cfg', q: '你比較在意哪一邊？', a: ['收集卡片與服裝', '研究數值與組卡'] },
  { id: 'create', k: 'cfg', q: '會做名片、貼圖或豆森佈置來分享嗎？', a: ['會', '不太會'] },
  { id: 'home', k: 'cfg', q: '打開首頁，最想先看到？', a: ['活動倒數與榜線', '卡池與新卡'] },
  { id: 'moyu', k: 'cfg', q: '摸魚表（每首歌每小時能拿多少 P）用得到嗎？', a: ['用得到', '用不到'] },
  { id: 'intro', k: 'cfg', q: '每天第一次開站的開場動畫？', a: ['想看', '直接進站'] },
  { id: 'idle', k: 'cfg', q: '電腦閒置時，自動進入待機畫面（時鐘＋限定卡面）？', a: ['好', '不要'] },
  { id: 'kz', k: 'cfg', q: '練歌房的歌詞要附中文翻譯嗎？', a: ['要', '只看原文'] },
  { id: 'find', k: 'fb', q: '在站上找功能的時候？', a: ['很快就找到', '常常找不到'] },
  { id: 'speed', k: 'fb', q: '網站的速度？', a: ['很順', '有點慢'] },
  { id: 'dense', k: 'fb', q: '每一頁的資訊量？', a: ['剛剛好', '太多太雜'] },
  { id: 'next', k: 'fb', q: '最希望我們先加強哪一邊？', a: ['資料準確與修正', '更多新功能'] },
  { id: 'ai', k: 'fb', q: 'AI 功能（AI 助手、歌詞辨識）？', a: ['常用', '很少用'] },
  // 對最近更新的看法（只收反饋，不改設定）
  { id: 'upfreq', k: 'fb', q: '最近的更新頻率？', a: ['剛剛好，繼續', '太頻繁，跟不上'] },
  { id: 'upnote', k: 'fb', q: '更新紀錄想看多詳細？', a: ['兩句重點就好', '想看完整說明'] },
  { id: 'upnew', k: 'fb', q: '有新功能時，要在首頁提醒你嗎？', a: ['要提醒', '不用，自己會看'] },
  { id: 'upbeta', k: 'fb', q: 'Beta 功能（練歌房、3D 試衣間…）？', a: ['願意先試', '等穩定再用'] },
  { id: 'upbest', k: 'fb', q: '最近的改版，整體覺得？', a: ['變好用了', '還不習慣'] },
  { id: 'rec', k: 'fb', q: '會推薦本站給朋友嗎？', a: ['會', '還不會'] },
];

const CSS = `
.sv{position:fixed;inset:0;z-index:2147482000;display:grid;place-items:center;padding:16px;background:rgba(8,10,20,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:svIn .25s ease}
@keyframes svIn{from{opacity:0}to{opacity:1}}
.sv-card{width:min(540px,100%);max-height:calc(100vh - 32px);overflow:auto;padding:22px 22px 18px;border-radius:20px;background:var(--card,#fff);color:var(--text,#222);border:1px solid var(--border,#e3e6ef);box-shadow:0 24px 60px rgba(0,0,0,.25)}
.sv-top{display:flex;align-items:center;gap:10px;margin-bottom:16px}
.sv-bar{flex:1;height:6px;border-radius:999px;background:var(--bg-soft,#eef1f7);overflow:hidden}
.sv-bar i{display:block;height:100%;border-radius:999px;background:var(--accent-solid,#0b8fa3);transition:width .25s}
.sv-n{font:600 12px var(--font-mono,ui-monospace,monospace);color:var(--text-3,#778);white-space:nowrap}
.sv-x{width:32px;height:32px;border:0;border-radius:10px;background:transparent;color:var(--text-3,#778);font-size:16px;cursor:pointer}
.sv-tag{display:inline-block;margin-bottom:8px;padding:2px 9px;border-radius:var(--r-pill);font-size:11px;font-weight:800;background:color-mix(in oklab,var(--accent,#0b8fa3) 14%,transparent);color:var(--accent-deep,#0b6f7f)}
.sv-tag.fb{background:color-mix(in oklab,#f59e0b 16%,transparent);color:var(--ink,#222)}
.sv-q{font-size:20px;font-weight:800;line-height:1.45;color:var(--ink,#111);margin:0 0 6px}
.sv-hint{font-size:12px;color:var(--text-3,#778);margin-bottom:4px;min-height:16px}
.sv-opts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:16px 0 14px}
@media (max-width:480px){.sv-opts{grid-template-columns:1fr}}
.sv-opt{min-height:64px;padding:12px 14px;border:1.5px solid var(--border,#dfe3ec);border-radius:14px;background:var(--card-2,#f7f8fb);color:var(--ink,#111);font:700 16px inherit;cursor:pointer;transition:transform .12s,border-color .15s,background .15s}
.sv-opt:hover{border-color:var(--accent-solid,#0b8fa3)}
.sv-opt:active{transform:scale(.97)}
.sv-opt.on{border-color:var(--accent-solid,#0b8fa3);background:color-mix(in oklab,var(--accent,#0b8fa3) 14%,var(--card,#fff))}
.sv-opt small{display:block;margin-top:3px;font:600 11px var(--font-mono,ui-monospace,monospace);color:var(--text-3,#778)}
.sv-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;color:var(--text-3,#778)}
.sv-btn{min-height:38px;padding:0 16px;border:1px solid var(--border,#dfe3ec);border-radius:var(--r-pill);background:var(--card,#fff);color:var(--text-2,#445);font:700 13px inherit;cursor:pointer}
.sv-btn:disabled{opacity:.4;cursor:default}
.sv-btn.p{border-color:transparent;background:var(--accent-solid,#0b8fa3);color:#fff}
.sv-h{font-size:18px;font-weight:800;color:var(--ink,#111);margin:0 0 6px}
.sv-p{font-size:13px;line-height:1.7;color:var(--text-2,#445);margin:0 0 12px}
.sv-list{display:grid;gap:8px;margin:0 0 14px}
.sv-list label{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1px solid var(--border,#dfe3ec);border-radius:12px;background:var(--card-2,#f7f8fb);font-size:13px;line-height:1.5;cursor:pointer}
.sv-list input{margin-top:3px;accent-color:var(--accent-solid,#0b8fa3)}
.sv-note{width:100%;min-height:70px;padding:10px 12px;border:1px solid var(--border,#dfe3ec);border-radius:12px;background:var(--bg,transparent);color:var(--text,#222);font:inherit;font-size:13px;resize:vertical;box-sizing:border-box;margin-bottom:12px}
.sv-acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
`;

export function openSurvey(o) {
  const tr = o.tr || (x => x);
  const T = (s, ...a) => tr(s).replace(/\{(\d)\}/g, (_, i) => a[+i]);
  if (!document.getElementById('sv-css')) { const st = document.createElement('style'); st.id = 'sv-css'; st.textContent = CSS; document.head.appendChild(st); }
  const Q = QUESTIONS, ans = {};
  let i = 0, closed = false, busy = false, finished = false;
  const prev = document.activeElement;   // 關掉後焦點回到原本按的「開始問卷」
  const fine = (() => { try { return matchMedia('(hover:hover) and (pointer:fine)').matches; } catch (e) { return true; } })();   // 鍵盤提示只給有滑鼠鍵盤的裝置
  const root = document.createElement('div');
  root.className = 'sv'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', tr('二選一問卷'));
  root.innerHTML = '<div class="sv-card"></div>';
  const card = root.firstChild;
  document.body.appendChild(root);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const top = (frac, label) => {
    const t = el('div', 'sv-top'); const bar = el('div', 'sv-bar'); const fill = el('i'); fill.style.width = Math.round(frac * 100) + '%'; bar.appendChild(fill);
    t.appendChild(bar); if (label) t.appendChild(el('span', 'sv-n', label));
    const x = el('button', 'sv-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', tr('關閉')); x.onclick = tryClose; t.appendChild(x);
    return t;
  };
  function close() {
    if (closed) return; closed = true;
    document.removeEventListener('keydown', onKey, true);
    root.remove(); if (o.onClose) o.onClose(Object.keys(ans).length >= Q.length);
    try { if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true }); } catch (e) {}
  }
  /* ✕、Esc、點遮罩：作答到一半先確認，免得一個手滑就丟掉所有答案 */
  function tryClose() {
    const n = Object.keys(ans).length;
    if (!finished && n > 0 && !window.confirm(T('離開會遺失已作答的 {0} 題，確定要離開嗎？', n))) return;
    close();
  }
  const pick = v => {
    if (busy) return; ans[Q[i].id] = v; busy = true;
    [...card.querySelectorAll('.sv-opt')].forEach((b, k) => b.classList.toggle('on', k === v));
    setTimeout(() => { busy = false; if (closed) return; if (i < Q.length - 1) { i++; step(); } else summary(); }, 170);
  };
  function step() {
    const q = Q[i];
    card.innerHTML = '';
    card.appendChild(top(i / Q.length, T('{0} / {1}', i + 1, Q.length)));
    card.appendChild(el('span', 'sv-tag' + (q.k === 'fb' ? ' fb' : ''), q.k === 'fb' ? tr('給我們的反饋') : tr('幫你調設定')));
    const h = el('h3', 'sv-q', tr(q.q)); h.id = 'sv-q'; card.appendChild(h);
    card.appendChild(el('div', 'sv-hint', q.hint ? tr(q.hint) : ''));
    const opts = el('div', 'sv-opts'); opts.setAttribute('role', 'group'); opts.setAttribute('aria-labelledby', 'sv-q');
    q.a.forEach((label, v) => {
      const b = el('button', 'sv-opt' + (ans[q.id] === v ? ' on' : ''), tr(label)); b.type = 'button';
      if (fine) b.appendChild(el('small', '', v ? '→ / 2' : '← / 1'));
      b.onclick = () => pick(v); opts.appendChild(b);
    });
    card.appendChild(opts);
    const f = el('div', 'sv-foot');
    const back = el('button', 'sv-btn', tr('上一題')); back.type = 'button'; back.disabled = i === 0; back.onclick = () => { if (i > 0) { i--; step(); } };
    f.appendChild(back);
    f.appendChild(el('span', '', tr('匿名，不會記錄你的帳號或玩家 ID')));
    card.appendChild(f);
    const first = opts.querySelector('.sv-opt'); if (first) first.focus({ preventScroll: true });
  }
  function summary() {
    const plan = (o.plan && o.plan(ans)) || [];
    card.innerHTML = '';
    card.appendChild(top(1, tr('完成')));
    card.appendChild(el('h3', 'sv-h', tr('謝謝！依你的回答')));
    const list = el('div', 'sv-list');
    if (plan.length) {
      card.appendChild(el('p', 'sv-p', tr('可以幫你這樣調整（不想要的取消勾選）：')));
      plan.forEach(c => {
        const lb = el('label'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = true; cb.value = c.k;
        lb.appendChild(cb); lb.appendChild(el('span', '', c.t)); list.appendChild(lb);
      });
      card.appendChild(list);
    } else card.appendChild(el('p', 'sv-p', tr('你目前的設定已經跟回答一致，不需要調整。')));
    card.appendChild(el('p', 'sv-p', tr('還有什麼想跟我們說的嗎？（選填，最多 300 字）')));
    const ta = el('textarea', 'sv-note'); ta.maxLength = 300; ta.placeholder = tr('例如：對最近更新的想法、想要的功能、哪裡不好用…'); card.appendChild(ta);
    const acts = el('div', 'sv-acts');
    const status = el('span', 'sv-n', ''); status.style.marginRight = 'auto'; status.setAttribute('role', 'status'); acts.appendChild(status);
    const fbOnly = el('button', 'sv-btn', tr('只送出反饋')); fbOnly.type = 'button';
    const go = el('button', 'sv-btn p', plan.length ? tr('套用並送出') : tr('送出')); go.type = 'button';
    const send = async keys => {
      fbOnly.disabled = go.disabled = true; status.textContent = tr('送出中…');
      // 送出失敗不能假裝成功：留在這一頁、按鈕恢復，讓使用者再按一次
      try { await o.submit({ v: SURVEY_V, a: ans, note: ta.value.trim(), dev: ans.dev ? 'd' : 'm' }); }
      catch (e) { if (closed) return; status.textContent = tr('送出失敗，請稍後再試'); fbOnly.disabled = go.disabled = false; return; }
      done(keys);
    };
    fbOnly.onclick = () => send([]);
    go.onclick = () => send([...list.querySelectorAll('input:checked')].map(x => x.value));
    if (plan.length) acts.appendChild(fbOnly);
    acts.appendChild(go);
    card.appendChild(acts);
  }
  function done(keys) {
    finished = true;
    card.innerHTML = '';
    card.appendChild(top(1, ''));
    card.appendChild(el('h3', 'sv-h', tr('已送出，謝謝你的回饋！')));
    card.appendChild(el('p', 'sv-p', keys.length ? T('已幫你調整 {0} 項設定。之後在「設定」頁都可以再改，也可以在設定頁重新做一次問卷。', keys.length) : tr('設定沒有變動。之後在「設定」頁可以重新做一次問卷。')));
    const acts = el('div', 'sv-acts'); const ok = el('button', 'sv-btn p', tr('完成')); ok.type = 'button';
    ok.onclick = () => { close(); if (o.apply) o.apply(ans, keys); };
    acts.appendChild(ok); card.appendChild(acts); ok.focus({ preventScroll: true });
  }
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tryClose(); return; }
    if (e.key === 'Tab') {   // 焦點留在問卷裡循環，不會跑到後面的頁面
      const f = [...card.querySelectorAll('button:not([disabled]),textarea,input')]; if (!f.length) return;
      const a = f.indexOf(document.activeElement);
      if (e.shiftKey && a <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (a < 0 || a === f.length - 1)) { e.preventDefault(); f[0].focus(); }
      return;
    }
    if (!card.querySelector('.sv-opt') || (e.target && /^(TEXTAREA|INPUT)$/.test(e.target.tagName))) return;
    if (e.key === '1' || e.key === 'ArrowLeft') { e.preventDefault(); pick(0); }
    else if (e.key === '2' || e.key === 'ArrowRight') { e.preventDefault(); pick(1); }
  };
  document.addEventListener('keydown', onKey, true);
  root.addEventListener('click', e => { if (e.target === root) tryClose(); });
  step();
  return { close };
}
