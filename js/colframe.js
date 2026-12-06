/* ---------- 收集室「邊框」分頁：一個活動一張卡，附預覽圖 ----------
   以前每個邊框一張純文字卡：WL 終章「Wishes in Bloom！」每位角色有 TOP 100、TOP 500 兩款，就列成 52 張說明幾乎一樣的卡，也看不到邊框長怎樣。
   現在依邊框組（同一個活動）分組：卡片上方是目前角色的各款預覽（TOP 100／TOP 500 並排），旁邊是名稱與取得條件，
   底下用小頭像列出各角色，點了切換預覽。
   預覽圖：thumbnail/player_frame/player_frame_<邊框 id>.webp（128×128，storage.sekai.best 與兩個鏡像都有）。
   js/gx.js 開站後載（主程式沒有預算）：包住 js/app.js 的 colFiltered（邊框分頁回傳分組後的卡）與 renderVals（數量文字、切換預覽的處理函式）。
   角色篩選與搜尋照舊：先用原本的規則篩出符合的邊框，再把它們所屬的活動列出來，預覽預設顯示篩選的那位角色。 */

const pick = {};   // 邊框組 → [選的角色, 選的當下的角色篩選, 搜尋字]：篩選條件變了就回到預設預覽

export function mount(app) {
  if (!app || app.__cfOn || typeof app.colFiltered !== 'function' || typeof app.renderVals !== 'function') return;
  app.__cfOn = true;
  const cf = app.colFiltered, rv = app.renderVals;
  const gkey = f => f.abn || f.group || '';
  const gname = f => String(f.group || f.name || '').replace(/^\[(?:邊框|フレーム|frame)\]\s*/i, '');
  const thumb = id => app.ASSET + '/thumbnail/player_frame/player_frame_' + id + '.webp';
  const cname = cid => (app.charShort && app.charShort(cid)) || '#' + cid;
  const tier = f => { const m = /TOP\s*([\d,]+)/i.exec(f.desc || ''); return m ? 'TOP ' + m[1] : ''; };
  let last = null;

  app.colFiltered = function () {
    const r = cf.apply(this, arguments), s = this.state;
    if (s.colTab !== 'frame') return r;
    if (last && last.r === r && last.s === s) return last.out;   // 同一次重繪會呼叫好幾次
    const all = s.frames || [], gs = new Map();
    r.forEach(f => { const k = gkey(f); if (!gs.has(k)) gs.set(k, []); gs.get(k).push(f); });
    const out = [...gs.entries()].map(([k, hit]) => {
      const mem = all.filter(f => gkey(f) === k).sort((a, b) => a.id - b.id), p = pick[k];
      const cids = [...new Set(mem.map(f => f.cid || 0))];
      const cid = (p && p[1] === (s.colChar || 0) && p[2] === (s.cq || '') && cids.includes(p[0])) ? p[0]
        : (s.colChar && cids.includes(s.colChar)) ? s.colChar : (hit[0].cid || 0);
      const mine = mem.filter(f => (f.cid || 0) === cid), first = mine[0] || hit[0], name = gname(first);
      return {
        id: k, name, group: name, desc: first.desc, cid,
        pvs: mine.map(f => ({ src: thumb(f.id), alt: name + (f.cid ? ' · ' + cname(f.cid) : '') + (tier(f) ? ' · ' + tier(f) : ''), tier: tier(f) })),
        hasAvs: cids.length > 1, hitN: hit.length, cnt: cids.length > 1 ? cids.length + ' 位角色 · ' + mem.length + ' 款' : mem.length > 1 ? mem.length + ' 款' : '',
        avs: cids.length > 1 ? cids.map(c => ({ g: k, c, img: c ? app.charaSd(c) : thumb(mem.find(f => !f.cid).id), who: c ? cname(c) : name,
          on: c === cid ? 'true' : 'false', bd: c === cid ? ((app.CHARA_COLOR || {})[c] || 'var(--cta)') : 'transparent' })) : []
      };
    });
    last = { r, s, out };
    return out;
  };

  app.renderVals = function () {
    const o = rv.apply(this, arguments), s = this.state;
    o.onColFrame = e => {
      const d = e.currentTarget.dataset;
      pick[d.g] = [+d.c || 0, this.state.colChar || 0, this.state.cq || ''];
      this.setState({ cfV: (this.state.cfV || 0) + 1 });
    };
    if (s.colTab === 'frame' && o && o.colRows) {
      const g = this.colFiltered(), n = g.reduce((a, x) => a + x.hitN, 0);
      if (g.length) o.colCount = '共 ' + g.length + ' 個活動 · ' + n + ' 款邊框';
    }
    return o;
  };
  try { if (app.state && app.state.page === 'collect') app.setState({ cfV: 1 }); } catch (e) {}
}
