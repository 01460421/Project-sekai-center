/* 劇情閱讀器的台詞搜尋（js/app.js 的 stFindRun 第一次按搜尋才 import，用 call 綁定元件當 this） */
/* 台詞搜尋：把目前列出的這幾話（一期活動、主線、卡片／區域對話的篩選結果、個人與特別劇情）的劇本全抓下來，找有這個字的台詞。
   最多 150 話（主線 125 話一次搜完）、同時 6 個請求；抓過的劇本留在記憶體，換關鍵字不用重抓。抓不到的話數另外算，摘要裡講。
   每個請求 20 秒逾時：以前有一個連線卡住，進度就停在「搜尋中…」不會結束。 */
export async function stFindRun(rows, q) {
  q = String(q || '').trim(); if (!q || !rows.length) { this.setState({ stFindRes: null, stFindBusy: '' }); return; }
  const key = rows.map(r => r.kind + ':' + r.abn + ':' + r.sid).join('|') + '#' + q, cache = this._stScripts || (this._stScripts = new Map());
  this._stFindKey = key;
  // 抓失敗只這一次用空表，不寫回 this._c2d／_mobs（以前寫了空陣列，之後閱讀器整個工作階段都認不出角色）
  const c2d = this._c2d || await this.dbGet('character2ds').then(x => (this._c2d = x), () => []);
  const mobs = this._mobs || await this.dbGet('mobCharacters').then(x => (this._mobs = x), () => []);
  const list = rows.slice(0, 150), hits = [], bad = new Set(); let done = 0;
  await this.loadT2s();   // 繁簡互通
  const norm = t => this.zk(t), nq = norm(q);
  const one = async r => {
    const ck = r.kind + ':' + r.abn + ':' + r.sid;
    let lines = cache.get(ck);
    if (!lines) {
      for (const u of [].concat.apply([], this.stPaths(r.kind, r).map(x => this.stUrls(x)))) {
        try { const res = await this.fetchT(u, {}, 20000); if (!res.ok) continue; lines = this.stParse(JSON.parse(await res.text()), { voiceBase: '' }, c2d || [], mobs || []); lines.jp = this.SRV !== 'jp' && /sekai-jp-assets/.test(u); break; } catch (e) {}
      }
      if (!lines) { bad.add(ck); return void (done++); }   // 抓不到不進快取，下次再試
      cache.set(ck, lines);
    }
    lines.forEach((l, i) => { const t = l.t === 'talk' ? l.body : l.t === 'telop' ? l.text : ''; if (t && norm(t).includes(nq)) hits.push({ row: r, i, name: l.t === 'talk' ? l.name : '旁白', body: t.replace(/\n/g, ' ') }); });
    done++; if (this._stFindKey === key) this.setState({ stFindBusy: '搜尋中… ' + done + ' / ' + list.length + ' 話' });
  };
  this.setState({ stFindBusy: '搜尋中… 0 / ' + list.length + ' 話', stFindRes: null });
  const queue = list.slice(); await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (queue.length) await one(queue.shift()); }));
  if (this._stFindKey !== key) return;
  const ord = new Map(list.map((r, i) => [r, i])); hits.sort((a, b) => ord.get(a.row) - ord.get(b.row) || a.i - b.i);
  // 台服缺文本、退回日文原文的話數：摘要裡註明（中文關鍵字搜不到它們）
  const jp = list.filter(r => { const l = cache.get(r.kind + ':' + r.abn + ':' + r.sid); return l && l.jp; }).length;
  // 一話都抓不到：分清楚是斷線還是素材站的問題，給「重試」
  if (bad.size && bad.size === list.length) { this.setState({ stFindRes: null, stFindRetry: true, stFindBusy: navigator.onLine === false ? '目前沒有網路連線（離線），連上網路後按「重試」。' : '劇本都抓不到（素材站可能暫時連不上），稍後按「重試」。' }); return; }
  this.setState({ stFindBusy: '', stFindRes: { q, n: list.length, more: rows.length > list.length, fail: bad.size, hits: hits.slice(0, 200), total: hits.length, jp } });
}
