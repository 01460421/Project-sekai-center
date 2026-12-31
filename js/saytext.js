/* 把 AI 回答切成「一句一句能唸的話」。瀏覽器（js/hivoice.js）與後端（worker/src/tts.js）用同一支：
   瀏覽器只送「第幾句＋指紋」，後端從資料庫拿回答自己切，兩邊切法一樣才對得上，也就不必收任意文字。
   - 邊產生邊唸：文字只會越來越長，已經切出來的句子不可以再變。所以還沒完的那一行，凡是要看後面才能決定的都先不切。
   - 不唸：Markdown 符號、網址、程式碼、表格格線。長表格只唸前三列，再說「畫面上有完整內容」。
   純函式、不用 lookbehind（舊 iPad Safari 會整支解析失敗）。 */

const MAX = 120, CAP = 200;   // 沒有句號的長句在逗號切開；CAP 是單句最長
const SAY = {
  'zh-TW': { code: '這裡有一段程式碼，畫面上有完整內容。', more: n => `表格還有 ${n} 列，畫面上有完整內容。`, wide: '表格的其他欄位，畫面上有完整內容。', chart: t => `圖表${t ? '「' + t + '」' : ''}，畫面上有完整內容。`, team: '隊伍的完整內容在畫面上。' },
  'zh-CN': { code: '这里有一段代码，画面上有完整内容。', more: n => `表格还有 ${n} 行，画面上有完整内容。`, wide: '表格的其他栏位，画面上有完整内容。', chart: t => `图表${t ? '“' + t + '”' : ''}，画面上有完整内容。`, team: '队伍的完整内容在画面上。' },
  ja: { code: 'ここにコードがあります。全文は画面に表示しています。', more: n => `表はあと${n}行あります。全体は画面に表示しています。`, wide: '表のほかの列は、画面に表示しています。', chart: t => `グラフ${t ? '「' + t + '」' : ''}は、画面に表示しています。`, team: '編成の詳しい内容は、画面に表示しています。' },
  en: { code: 'There is a block of code here. The full content is on screen.', more: n => `The table has ${n} more rows. The full content is on screen.`, wide: 'The other columns are on screen.', chart: t => `Chart${t ? ': ' + t : ''}. The full content is on screen.`, team: 'The full team is on screen.' },
};
export const pageLang = l => (/^ja/i.test(l) ? 'ja' : /^en/i.test(l) ? 'en' : /^zh-?(cn|hans|sg)/i.test(l) ? 'zh-CN' : 'zh-TW');

const HAN = /[\u3400-\u9fff]/g, KANA = /[\u3041-\u30fa\u30fc]/g, SIMP = /[这们对开时会发说过还没关个动爱变应实现战队组乐团丽韩为从来见让认话张长东车问间头买卖风飞马鸟鱼红绿级线总边远进连选达运给经结绝统继续页题类须预频颜飘马验职联听图园国圆场报护择换损据摄数敌断无样梦]/;
const count = (s, re) => (s.match(re) || []).length;
/* 這一句該用哪種聲音：引號裡的日文歌名不算，不然「《ワールドイズマイン》很好打」會整句換成日文聲音 */
export function langOf(s, page) {
  const bare = s.replace(/[「『《【“"][^」』》】”"]*[」』》】”"]/g, ' '), k = count(bare, KANA), h = count(bare, HAN), kAll = count(s, KANA), hAll = count(s, HAN);
  if (k >= 2 && k / (k + h) > 0.25) return 'ja';
  if (kAll && !hAll && !/[A-Za-z]{3}/.test(bare)) return 'ja';
  if (hAll) return page === 'ja' && !SIMP.test(s) ? 'ja' : page === 'zh-CN' || (page !== 'zh-TW' && SIMP.test(s)) ? 'zh-CN' : 'zh-TW';
  return (s.match(/[A-Za-z]{2,}/g) || []).length >= (page === 'en' ? 1 : 4) ? 'en' : page;
}

/* 指紋：只用來對「是不是同一句」，不是保密用途 */
export function hash(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const okMD = (m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31;
/* 讓數字、日期、T100、★4 唸對 */
export function speakable(s, l) {
  const zh = l === 'zh-TW' || l === 'zh-CN', ja = l === 'ja', cn = l === 'zh-CN', cjk = zh || ja;
  const md = (m, d) => (cjk ? `${+m}月${+d}日` : `${MON[m - 1]} ${+d}`), ymd = (y, m, d) => (cjk ? `${y}年${md(m, d)}` : `${md(m, d)}, ${y}`);
  let t = s.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  t = t.replace(/(^|[^\d/.-])(20\d\d)[/.-](\d{1,2})[/.-](\d{1,2})(?![\d/])/g, (a, p, y, m, d) => (okMD(m, d) ? p + ymd(y, m, d) : a));
  /* 「12/21」也可能是分數：後面有時間、星期、另一個日期或「開始、截止」這類字才當日期 */
  t = t.replace(/(^|[^\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])(?=\s*(?:\d{1,2}:\d\d|[（(]\s*[一二三四五六日月火水木金土週周]|[～~–—-]\s*\d{1,2}\/\d|開始|开始|結束|结束|起|止|截止|前|後|后|上線|上线|更新|維護|维护|に|の|から|まで))/g, (a, p, m, d) => (okMD(m, d) ? p + md(m, d) : a));
  t = t.replace(/([～~–—-]\s*)(\d{1,2})\/(\d{1,2})(?![\d/])/g, (a, p, m, d) => (okMD(m, d) ? p + md(m, d) : a));
  if (cjk) t = t.replace(/(^|[^\d:])(\d{1,2}):(\d\d)(?::(\d\d))?(?![\d:])/g, (a, p, H, M, S) => (+H > 24 || +M > 59 ? a : p + +H + (ja ? '時' : cn ? '点' : '點') + (+M ? +M + '分' : ja || S ? '' : '整') + (S && +S ? +S + '秒' : '')));
  t = t.replace(/[★☆]\s*(\d)|(\d)\s*[★☆]/g, (a, x, y) => { const n = x || y; return zh ? ('零一二三四五六七八九'[n]) + '星' : ja ? '星' + n : n + '-star'; });
  t = t.replace(/\bT(\d{1,6})(?!\d)/g, 'T $1').replace(/\bLv\.?\s*(\d+)/gi, zh ? (cn ? '等级$1' : '等級$1') : ja ? 'レベル$1' : 'level $1');
  t = t.replace(/(\d|日|點|点|分|時|整|[%％])\s*[～~–—]\s*(?=\d|T )/g, '$1' + (zh ? '到' : ja ? 'から' : ' to '));
  t = t.replace(/[×✕]\s*(?=\d)/g, zh ? '乘' : ja ? 'かける' : ' times ').replace(/≈|≒/g, zh ? (cn ? '约' : '約') : ja ? '約' : ' about ').replace(/(\d)\s*[=＝]\s*(?=\d)/g, '$1' + (zh ? '等於' : ja ? 'イコール' : ' equals '));
  t = t.replace(/\s*(?:→|➜|➔|⇒|=>|->)\s*/g, cjk ? '，' : ', ').replace(/[｜|]/g, cjk ? '，' : ', ');
  t = t.replace(/[\uD83C-\uD83E][\uDC00-\uDFFF]|[\u2600-\u27bf\u25a0-\u25ff\u200d\ufe0f★☆]/g, '').replace(/^[\s，、,:：・•‧]+/, '').replace(/([，,])[\s，,]+/g, '$1');
  return t.replace(/\s+/g, ' ').trim();
}

/* 行內 Markdown → 只剩看得到的字 */
export function bare(s) {
  return s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[\^?\d+\]/g, '').replace(/<https?:[^>]*>/g, '').replace(/<br\s*\/?>/gi, '，').replace(/<\/?[a-zA-Z][^>]*>/g, '')
    .replace(/https?:\/\/[^\s\u3000-\u9fff\uff00-\uffef]+/g, '').replace(/`+/g, '').replace(/(\*\*|__|~~|\|\|)/g, '').replace(/(^|[^\w*])\*([^*\s][^*]*)\*/g, '$1$2').replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/g, '$1$2').replace(/\\([\\`*_{}[\]()#+\-.!|~])/g, '$1').replace(/[（(]\s*[)）]/g, '').trim();
}

const END = '。！？!?…；', TAIL = '。！？!?…」』）)】》”"’*_~';
/* 從 s 切出句子，回 [句子們, 還不能決定的尾巴從哪開始]。whole＝這一行已經完整 */
function cut(s, whole) {
  const out = []; let a = 0, comma = 0, i = 0;
  const push = e => { out.push(s.slice(a, e)); a = e; comma = 0; };
  const need = i2 => !whole && i2 >= s.length;   // 後面還沒到，先不決定
  while (i < s.length) {
    const c = s[i];
    if (c === '`') { const e = s.indexOf('`', i + 1); if (e < 0) { if (!whole) break; i++; } else i = e + 1; continue; }
    if (c === '[') {
      const e = s.indexOf(']', i + 1); if (e < 0) { if (!whole) break; i++; continue; }
      if (need(e + 1)) break;
      if (s[e + 1] === '(') { const z = s.indexOf(')', e + 2); if (z < 0) { if (!whole) break; i = e + 1; } else i = z + 1; } else i = e + 1;
      continue;
    }
    if (c === '<') { const e = s.indexOf('>', i + 1); if (e < 0 && !whole && s.length - i < 200) break; if (e > 0) { i = e + 1; continue; } }
    if (c === 'h' && /^https?:\/\//.test(s.slice(i, i + 8))) { const m = /^[^\s\u3000-\u9fff\uff00-\uffef)>\]]+/.exec(s.slice(i)); if (need(i + m[0].length)) break; i += m[0].length; continue; }
    if (END.indexOf(c) >= 0 || c === '.') {
      let e = i + 1;
      if (need(e + (c === '.' ? 1 : 0))) break;
      let stop = true;
      if (c === '!' && s[e] === '[') stop = false;
      else if ('!?'.indexOf(c) >= 0) stop = e >= s.length || !/[A-Za-z0-9=&]/.test(s[e]);
      else if (c === '.') {
        /* 小數、縮寫（e.g.、vs.）、人名首字母與「1.」不是句點 */
        const w = /([A-Za-z0-9.]*)$/.exec(s.slice(a, i))[1];
        stop = e < s.length ? /\s/.test(s[e]) && !/[a-z,;]/.test(s[e + 1] || '') && !/^(\d+|[A-Za-z]|e\.g|i\.e|vs|etc|no|lv|mr|mrs|ms|dr|st|approx)$/i.test(w) : whole;
      }
      if (stop) { while (e < s.length && TAIL.indexOf(s[e]) >= 0) e++; if (need(e)) break; push(e); i = e; continue; }
    }
    if ('，、,;：:'.indexOf(c) >= 0 && i - a > 24 && !/\d/.test(s[i + 1] || '')) comma = i + 1;
    i++;
    if (i - a >= MAX && comma) push(comma); else if (i - a >= CAP) push(i);
  }
  if (whole && a < s.length) push(s.length);
  return out;
}

const cells = l => { const x = l.trim().replace(/^\||\|$/g, '').split('|').map(v => bare(v)); return x; };
/* parts＝回答的內容片段（文字、步驟、圖表…），done＝整則已經結束，lang＝站上語言。回 [{ t 唸的字, d 顯示的字, l 語言, h 指紋 }] */
export function sayParts(parts, done, lang) {
  const page = pageLang(lang), W = SAY[page], out = [];
  const add = (raw, l) => {
    const d = bare(raw); if (!d) return;
    const g = l || langOf(d, page), t = speakable(d, g).slice(0, CAP + 40);
    if (!/[A-Za-z0-9\u3041-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(t)) return;
    out.push({ t, d, l: g, h: hash(g + '|' + t) });
  };
  const text = (src, full) => {
    const lines = src.split('\n'); let fence = '', tb = null;
    const endTable = () => { if (!tb) return; if (tb.n > 3) add(W.more(tb.n - 3), page); else if (tb.head.length > 4) add(W.wide, page); tb = null; };
    for (let i = 0; i < lines.length; i++) {
      const whole = full || i < lines.length - 1, line = lines[i], s = line.trim();
      if (fence) { if (whole && s.indexOf(fence) === 0) fence = ''; continue; }
      if (!whole && /^[`~|\-*_=:\s]*$/.test(s)) return;   // 可能是程式碼框、表格、分隔線的開頭
      const f = /^(`{3,}|~{3,})/.exec(s);
      if (f) { endTable(); if (!whole) return; fence = f[1]; add(W.code, page); continue; }
      if (s[0] === '|') {
        if (!whole) return;
        const c = cells(s);
        if (!tb) { tb = { head: c, n: 0 }; continue; }
        if (c.every(x => /^:?-+:?$/.test(x) || !x)) continue;
        if (++tb.n <= 3) add(c.slice(0, 4).map((v, k) => (v ? (tb.head[k] && tb.head[k] !== v ? tb.head[k] + ' ' : '') + v : '')).filter(Boolean).join(page === 'en' ? ', ' : '，') + (page === 'en' ? '.' : '。'));
        continue;
      }
      endTable();
      if (!s || /^([-*_])(\s*\1){2,}$/.test(s) || /^\[[^\]]+\]:\s/.test(s)) continue;
      const body = line.replace(/^\s*(>\s*)*/, '').replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+(\[[ xX]\]\s*)?/, '').replace(/^(\d{1,3})[.)]\s+/, page === 'en' ? '$1, ' : '$1、');
      if (!whole && /^(#{1,6}|[-*+]|\d{1,3}[.)]?|>)$/.test(s)) return;
      cut(body, whole).forEach(x => add(x));
    }
    if (full) endTable();
  };
  /* 跟畫面一樣：相鄰的文字接在一起，中間夾了步驟或卡片才斷開 */
  let buf = '';
  const ps = parts || [];
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    if (p.t === 'text') { buf += p.text || ''; const n = ps[i + 1]; if (n && n.t === 'text') continue; text(buf, done || !!n); buf = ''; } else if (p.t === 'chart') add(W.chart(String((p.spec && p.spec.title) || '').slice(0, 40)), page);
    else if (p.t === 'team') add(W.team, page);
  }
  return out;
}
/* 依「第幾句＋指紋」找句子。串流途中前後端的片段可能差一點點，位置對不上就用指紋找 */
export function pick(list, i, h) { const x = list[i]; return x && x.h === h ? x : list.find(y => y.h === h) || null; }
