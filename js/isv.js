/* ---------- 隊伍技能值（ISV）：隊長% ／ 總和% ＋ 每張卡怎麼算 ----------
   理論技能倍率表（page=skillmult）的詳情面板與進階計算（index.html?embed=calc 的跑榜工作室）共用這一支：
   app.js 用 import() 載入後 Object.assign(this, isvMembers.call(this))；js/core.js 只用 isvTeam 這個純函式。
   規則照官方 master 的 skills.json 逐效果讀（計算方式參考 SYSbuga 的 ISV 說明，程式自己寫）：
     score_up                         → 直接加
     score_up_keep                    → 取最高一級（假設全程沒斷 combo）
     score_up_condition_life          → 取最高一級（假設血量全滿）
     score_up_character_rank          → 取「角色等級達到門檻」的最高一級
     score_up_unit_count              → 取「隊上跟自己不同的團體種類數達到門檻」的最高一級
     skillEnhance sub_unit_score_up   → 除自己外每一位同團成員 +e，全隊五人都算這一團再 +e
     other_member_score_up_reference_rate（吸技）
                                      → 遊戲隨機挑一位隊友，取「該隊友技能最大值 × rate%」（不超過上限）；
                                        隨機所以取其他成員的平均：avg(min(上限, rate% × 隊友最大值))
                                        隊友最大值＝隊友自己的值，隊友也是吸技卡時再加上它自己的上限
                                        全部隊友都已經吃到上限時才是「保證值」，否則標 *
   隊伍加成% ＝ 隊長 ＋（總和 − 隊長）÷ 5。
   這支只放純函式與畫面資料整理，不碰 DOM；畫面字串都在這裡組好，tools/i18n-strings.mjs 有收這支。 */

const BAND = ch => (ch <= 4 ? 'light_sound' : ch <= 8 ? 'idol' : ch <= 12 ? 'street' : ch <= 16 ? 'theme_park' : ch <= 20 ? 'school_refusal' : 'piapro');
/* 卡在隊伍裡算哪些團：人類角色只有本團，VS 卡是 piapro 加上支援團 */
export const isvUnits = (ch, sup) => (ch <= 20 ? [BAND(ch)] : ['piapro'].concat(sup && sup !== 'none' ? [sup] : []));
const r1 = x => Math.round(x * 10) / 10;
export const isvFmt = x => String(r1(x));

function detailAt(e, sl) {
  const d = e.skillEffectDetails || [];
  for (let i = 0; i < d.length; i++) if (d[i].level === sl) return d[i];
  return d.length ? d[d.length - 1] : null;
}

/* members：[{ sid, ch, sup, sl, rank }]（照隊伍順序，第 0 張是隊長）；skills：{ id: master skill }
   回傳 { per:[{ v, base, max, star, enc, parts }], leader, total, pct, star, missing } */
export function isvTeam(members, skills, leaderIdx) {
  const units = members.map(m => isvUnits(m.ch, m.sup));
  const n = members.length;
  let missing = 0;
  const rows = members.map((m, i) => {
    const sk = skills[m.sid];
    const parts = [];
    if (!sk) { missing++; return { base: 0, parts, enc: null }; }
    const sl = Math.max(1, Math.min(4, m.sl || 4)), rank = m.rank == null ? 100 : m.rank;
    const own = m.ch <= 20 ? BAND(m.ch) : 'piapro';
    const others = {};
    units.forEach(us => us.forEach(u => { if (u !== own) others[u] = 1; }));
    const nOther = Object.keys(others).length;
    let flat = 0, keep = null, life = null, rk = null, uc = null, enh = null, enc = null;
    (sk.skillEffects || []).forEach(e => {
      const det = detailAt(e, sl), v = det ? (det.activateEffectValue || 0) : 0, t = e.skillEffectType;
      if (t === 'score_up') flat += v;
      else if (t === 'score_up_keep') keep = Math.max(keep || 0, v);
      else if (t === 'score_up_condition_life') life = Math.max(life || 0, v);
      else if (t === 'score_up_character_rank') { const need = e.activateCharacterRank || 0; if (rank >= need && (!rk || v > rk.v)) rk = { v, need }; }
      else if (t === 'score_up_unit_count') { const need = e.activateUnitCount || 0; if (nOther >= need && (!uc || v > uc.v)) uc = { v, need }; }
      else if (t === 'other_member_score_up_reference_rate') enc = { rate: v, cap: det ? (det.activateEffectValue2 || 0) : 0 };
      const se = e.skillEnhance;
      if (se && se.skillEnhanceType === 'sub_unit_score_up' && (se.skillEnhanceCondition || {}).unit) enh = { unit: se.skillEnhanceCondition.unit, per: se.activateEffectValue || 0 };
    });
    let base = 0;
    if (flat) { base += flat; parts.push({ k: 'flat', v: flat }); }
    if (keep != null) { base += keep; parts.push({ k: 'keep', v: keep }); }
    if (life != null) { base += life; parts.push({ k: 'life', v: life }); }
    if (rk) { base += rk.v; parts.push({ k: 'rank', v: rk.v, n: rank }); }
    if (uc) { base += uc.v; parts.push({ k: 'mix', v: uc.v, n: nOther }); }
    else if ((sk.skillEffects || []).some(e => e.skillEffectType === 'score_up_unit_count')) parts.push({ k: 'mix', v: 0, n: nOther });
    if (enh) {
      let mates = 0, all = n === 5;
      units.forEach((us, j) => { const has = us.indexOf(enh.unit) >= 0; if (!has) all = false; else if (j !== i) mates++; });
      base += enh.per * mates + (all ? enh.per : 0);
      parts.push({ k: 'unit', v: enh.per * mates, n: mates, e: enh.per, u: enh.unit });
      if (all) parts.push({ k: 'unitAll', v: enh.per });
    }
    return { base, parts, enc };
  });
  // 每張卡的「最大值」：吸技卡被別人吸時，算它自己吃滿上限的值
  const maxOf = rows.map(r => r.base + (r.enc ? r.enc.cap : 0));
  const per = rows.map((r, i) => {
    let v = r.base, star = false;
    if (r.enc) {
      const refs = [];
      for (let j = 0; j < n; j++) if (j !== i) refs.push(Math.min(r.enc.cap, r.enc.rate / 100 * maxOf[j]));
      const avg = refs.length ? refs.reduce((a, b) => a + b, 0) / refs.length : 0;
      star = refs.length > 0 && refs.some(x => x < r.enc.cap);
      v += avg;
      r.parts.push({ k: 'enc', v: avg, rate: r.enc.rate, cap: r.enc.cap, star });
    }
    return { v, base: r.base, max: maxOf[i], star, parts: r.parts };
  });
  let li = leaderIdx;
  if (li == null || li < 0 || li >= n) { li = 0; per.forEach((p, i) => { if (p.v > per[li].v) li = i; }); }
  const total = per.reduce((a, p) => a + p.v, 0), leader = n ? per[li].v : 0;
  return { per, leader, leaderIdx: li, total, pct: leader + (total - leader) / 5, star: per.some(p => p.star), missing };
}

/* 一段說明文字（數字分開放，英日介面的句型比對才對得上） */
export function isvPartText(p) {
  const f = isvFmt;
  switch (p.k) {
    case 'flat': return '基本 ' + f(p.v) + '%';
    case 'keep': return '不斷 combo 時 ' + f(p.v) + '%';
    case 'life': return '血量全滿時 ' + f(p.v) + '%';
    case 'rank': return '角色等級 ' + p.n + ' 達標 +' + f(p.v) + '%';
    case 'mix': return '異團 ' + p.n + ' 種 +' + f(p.v) + '%';
    case 'unit': return '同團隊友 ' + p.n + ' 人 × ' + f(p.e) + '%';
    case 'unitAll': return '全員同團 +' + f(p.v) + '%';
    case 'enc': return '吸技：隊友最大值 × ' + f(p.rate) + '%（上限 ' + f(p.cap) + '%）平均 +' + f(p.v) + '%';
    default: return '';
  }
}

/* ---------- 理論技能倍率表用（掛到 App 上，this ＝ App） ---------- */
export function isvMembers() {
  return {
    /* skills.json：台服 master 為主，日服有、台服還沒有的技能 id 用日服補（日服那排會有台服未實裝的卡） */
    isvLoad() {
      if (this._isvP) return this._isvP;
      const jp = () => this.fetchT(this.JP_MASTER + '/skills.json', {}, 30000).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
      this._isvP = Promise.all([this.tdbJson('skills.json').catch(() => []), jp().catch(() => [])]).then(([tw, j]) => {
        const m = {};
        (j || []).forEach(s => { m[s.id] = s; });
        (tw || []).forEach(s => { m[s.id] = s; });
        if (!Object.keys(m).length) throw new Error('skills');
        this._isvSk = m;
        this.setState(s => ({ isvV: (s.isvV || 0) + 1 }));
        return m;
      }).catch(() => { this._isvP = null; this.setState({ isvErr: 1 }); return null; });
      return this._isvP;
    },
    /* deck：skill-table 的五張（{ ch, sk, su }，第一張是隊長）→ 模板用的資料 */
    isvView(deck, sl) {
      if (!deck || !deck.length) return null;
      if (!this._isvSk) return { loading: true };
      const res = isvTeam(deck.map(d => ({ sid: d.sk, ch: d.ch, sup: d.su, sl, rank: 100 })), this._isvSk, 0);
      if (res.missing === deck.length) return null;
      return {
        leader: isvFmt(res.leader), total: isvFmt(res.total), pct: isvFmt(res.pct), m: 1 + res.pct / 100, star: res.star,
        rows: res.per.map((p, i) => ({ idx: i + 1, v: isvFmt(p.v) + '%', star: p.star, lead: i === res.leaderIdx,
          parts: p.parts.map(x => ({ t: isvPartText(x), star: !!x.star })).filter(x => x.t) }))
      };
    }
  };
}
