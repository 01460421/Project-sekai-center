/* hi（hi.html）的 Markdown 渲染器：純函式、不碰 DOM，tests/himd.mjs 直接測。
   對外 self.HiMd = { split, html, tail, esc }：
     split(文字) → [{ t: 種類, raw: 原文, … }]，一塊一塊；串流時 js/hi.js 比對 raw，只重畫有變的那一塊
     html(塊, { copy }) → 這一塊的 HTML
   安全：一律先跳脫（esc）再組標籤，回答裡的 HTML 只會變成看得到的字；連結只收 http／https／mailto；
   公告式寫法：「■小標」整行＝小標（跟 ## 同一級，用標題元素，讀屏能跳）；行首「・」＝清單，方塊與點由 CSS 畫，讀屏不會唸「黑方塊」。
   圖片語法只變成連結（載外部圖片會把讀者的 IP 與對話內容帶給對方）；不輸出 style 屬性（頁面有 CSP）。
   相容舊 iPad Safari：不用 lookbehind、.at() 之類。 */
(function (root) {
  'use strict';
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

  /* ---------- 區塊 ---------- */
  var FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/, HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/, HR = /^ {0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
  var QUOTE = /^ {0,3}> ?/, ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(?=\S)/, DELIM = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
  var MARK = /^\s*(\*\*)?\s*[■◆]\s*(\S.*)$/, DOT = /^([ \t\u3000]*)・\s*(?=\S)/;
  // 「**■標題**」「■**標題**」都有人寫：粗體記號成對拿掉，小標本來就是粗的。太長的是整段話剛好用 ■ 開頭，照段落排
  function marked(l) {
    var m = MARK.exec(l), t = m ? m[2].trim() : '';
    if (m) t = m[1] ? t.replace('**', '').trim() : t.replace(/^\*\*([^*]+)\*\*$/, '$1');
    return t.length <= 40 ? t : '';
  }
  var blank = function (l) { return !/\S/.test(l); };
  function mathOpen(l) { return /^\s*\$\$/.test(l) ? '$$' : /^\s*\\\[/.test(l) ? '\\]' : ''; }
  function isTable(a, i) { return i + 1 < a.length && a[i].indexOf('|') >= 0 && a[i + 1].indexOf('|') >= 0 && DELIM.test(a[i + 1]) && cells(a[i]).length === cells(a[i + 1]).length; }
  // 段落遇到這些就結束（清單在段落中途只認項目符號與 1.，免得「2026. 」開頭的句子被當成清單）
  function breaks(a, i) {
    var l = a[i], m;
    if (blank(l) || FENCE.test(l) || HEAD.test(l) || HR.test(l) || QUOTE.test(l) || mathOpen(l) || MARK.test(l) || DOT.test(l) || isTable(a, i)) return true;
    return !!(m = ITEM.exec(l)) && !/^\d/.test(m[2]) || !!m && /^1[.)]$/.test(m[2]);
  }
  function indent(l) { return /^\s*/.exec(l)[0].replace(/\t/g, '    ').length; }

  function split(src) {
    var a = String(src).replace(/\r\n?/g, '\n').replace(/\u0000/g, '').split('\n'), out = [], i = 0, n = a.length, m, j, end;
    function push(b, to) { b.raw = a.slice(i, to).join('\n'); out.push(b); i = to; }
    while (i < n) {
      var l = a[i];
      if (blank(l)) { i++; continue; }
      if ((m = FENCE.exec(l))) {
        var mark = m[1], pad = /^ */.exec(l)[0].length, close = new RegExp('^ {0,3}' + (mark[0] === '`' ? '`' : '~') + '{' + mark.length + ',}\\s*$');
        for (j = i + 1; j < n && !close.test(a[j]); j++);
        push({ t: 'code', lang: m[2], code: a.slice(i + 1, j).map(function (x) { return x.slice(Math.min(pad, /^ */.exec(x)[0].length)); }).join('\n') }, Math.min(j + 1, n));
        continue;
      }
      if ((end = mathOpen(l))) {
        var first = l.replace(/^\s*(?:\$\$|\\\[)/, ''), body = [], got = false;
        for (j = i; j < n; j++) {
          var x = j === i ? first : a[j], k = x.indexOf(end);
          if (k >= 0) { body.push(x.slice(0, k)); got = !blank(x.slice(k + 2)) ? 0 : true; break; }
          body.push(x);
        }
        if (got !== 0) { push({ t: 'math', tex: body.join('\n').trim() }, Math.min(j + 1, n)); continue; }   // 結尾後面還有字：是句子裡的 $$…$$，交給段落
      }
      if ((m = HEAD.exec(l))) { push({ t: 'head', n: m[1].length, text: m[2] }, i + 1); continue; }
      if ((m = marked(l))) { push({ t: 'head', n: 2, text: m }, i + 1); continue; }
      if (DOT.test(l)) {
        var dots = [];
        for (j = i; j < n; j++) {
          if ((m = DOT.exec(a[j]))) dots.push({ sub: m[1].length > 0, text: a[j].slice(m[0].length) });
          else if (breaks(a, j)) break; else dots[dots.length - 1].text += '\n' + a[j].trim();
        }
        push({ t: 'dots', items: dots }, j);
        continue;
      }
      if (HR.test(l)) { push({ t: 'hr' }, i + 1); continue; }
      if (QUOTE.test(l)) {
        for (j = i; j < n && QUOTE.test(a[j]); j++);
        push({ t: 'quote', text: a.slice(i, j).map(function (x) { return x.replace(QUOTE, ''); }).join('\n') }, j);
        continue;
      }
      if (isTable(a, i)) {
        for (j = i + 2; j < n && !blank(a[j]) && a[j].indexOf('|') >= 0; j++);
        push({ t: 'table', rows: a.slice(i, j) }, j);
        continue;
      }
      if ((m = ITEM.exec(l))) { j = listEnd(a, i, m); push({ t: 'list', items: items(a.slice(i, j), m), ol: /^\d/.test(m[2]) ? parseInt(m[2], 10) : null }, j); continue; }
      for (j = i + 1; j < n && !breaks(a, j); j++);
      push({ t: 'p', text: a.slice(i, j).join('\n') }, j);
    }
    return out;
  }
  // 同一份清單：同層、同類（有序／無序）的項目，加上縮排在底下的內容；空行後面接著縮排或下一項才算還沒結束
  function sameList(l, m) { var x = ITEM.exec(l); return !!x && indent(l) < indent(m[0]) + 2 && /^\d/.test(x[2]) === /^\d/.test(m[2]) && !HR.test(l); }
  function listEnd(a, i, m) {
    var base = indent(m[0]), j = i + 1;
    for (; j < a.length; j++) {
      if (blank(a[j])) {
        var k = j; while (k < a.length && blank(a[k])) k++;
        if (k < a.length && (indent(a[k]) >= base + 2 || sameList(a[k], m))) { j = k - 1; continue; }
        break;
      }
      if (indent(a[j]) >= base + 2 || sameList(a[j], m)) continue;
      if (breaks(a, j) || ITEM.test(a[j]) || blank(a[j - 1])) break;   // 沒縮排的續行（同一段斷行）算這一項
    }
    return j;
  }
  function items(a, m) {
    var out = [], cur = null, w = 0;
    a.forEach(function (l) {
      if (sameList(l, m)) { var x = ITEM.exec(l); w = x[0].length; cur = [l.slice(w)]; out.push(cur); return; }
      cur.push(l.slice(Math.min(w, /^\s*/.exec(l)[0].length)));
    });
    return out.map(function (x) { return x.join('\n').replace(/\s+$/, ''); });
  }
  function cells(l) {
    var s = l.trim().replace(/^\|/, ''), out = [], cur = '', code = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '\\' && s[i + 1] === '|') { cur += '|'; i++; continue; }
      if (c === '`') code = !code;
      if (c === '|' && !(code && s.indexOf('`', i) > 0)) { out.push(cur.trim()); cur = ''; code = false; } else cur += c;
    }
    if (cur.trim() || !out.length) out.push(cur.trim());
    return out;
  }

  /* ---------- 行內 ---------- */
  var URL_OK = /^(?:https?:\/\/[^\s\u0000]+|mailto:[^\s\u0000]+)$/i;
  function link(url, inner) { return '<a href="' + esc(url) + '" title="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + inner + '</a>'; }
  function inline(src) {
    var keep = [], was = [];   // 已經組好的片段先收起來，用 \0n\0 佔位，後面的規則就碰不到（split 已經把原文的 \0 拿掉）
    function put(h, text) { keep.push(h); was.push(text); return '\u0000' + (keep.length - 1) + '\u0000'; }
    // 網址裡的 $…$、反引號、\_ 會先被前面的規則收走：換回原文，不然標籤會跑進 href
    function back(u) { for (var g = 0; g < 4 && u.indexOf('\u0000') >= 0; g++) u = u.replace(/\u0000(\d+)\u0000/g, function (_, i) { return was[+i]; }); return u; }
    var s = String(src).replace(/\u0000/g, '');
    s = s.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, function (all, q, c) { return put('<code>' + esc(c.replace(/^ (.+) $/, '$1')) + '</code>', all); });
    s = s.replace(/\$\$([^$]+)\$\$|\\\((.+?)\\\)/g, function (all, a, b) { return put('<span class="tex">' + tex(a || b) + '</span>', all); });
    // 單個 $ 也可能是錢（$5 到 $10）：裡面要像算式才當數學
    s = s.replace(/\$([^\s$](?:[^$\n]*[^\s$])?)\$(?!\d)/g, function (all, a) { return /[\\^_=]/.test(a) || /^[A-Za-z]$/.test(a) ? put('<span class="tex">' + tex(a) + '</span>', all) : all; });
    // 沒包在 $ 裡的常見指令也換掉，不然讀者看到的是一串反斜線
    s = s.replace(/\\(?:[dt]?frac\{[^{}]*\}\{[^{}]*\}|(?:lfloor|rfloor|lceil|rceil|times|div|cdot|leq?|geq?|neq?|approx|pm|infty)(?![A-Za-z]))/g, function (c) { return put(tex(c), c); });
    s = s.replace(/\\([!-\/:-@\[-`{-~])/g, function (_, c) { return put(esc(c), c); });
    s = s.replace(/(!?)\[([^\[\]]*)\]\(\s*<?([^\s<>()]*(?:\([^\s<>()]*\)[^\s<>()]*)*)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, function (_, img, text, url) {
      url = back(url); text = emph(esc(text || url));
      return put(URL_OK.test(url) ? link(url, text) : text);
    });
    // 沒加記號的網址遇到中日文、★、全形符號就結束（「…/db/cards查看」）；真的含中文的要用 <網址> 或 [文字](網址)
    s = s.replace(/<(https?:\/\/[^\s<>"'`\u0000]+)>|https?:\/\/[!#-&(-;=?-_a-~]+/gi, function (all, url) {
      if (url) return put(link(url, esc(url)));
      url = all;
      var cut = /[.,;:!?*_~|\]]+$/.exec(url), tail = '';
      if (cut) { tail = cut[0]; url = url.slice(0, -tail.length); }
      while (/\)$/.test(url) && url.split(')').length > url.split('(').length) { url = url.slice(0, -1); tail = ')' + tail; }
      return URL_OK.test(url) ? put(link(url, esc(url))) + tail : all;
    });
    s = emph(esc(s)).replace(/&lt;br\s*\/?&gt;/gi, '<br>').replace(/\n/g, '<br>');
    for (var g = 0; g < 4 && s.indexOf('\u0000') >= 0; g++) s = s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return keep[+i]; });
    return s;
  }
  function emph(s) {
    return s.replace(/\*\*\*(?=\S)([\s\S]*?[^\s*])\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\W)__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>')
      .replace(/(^|[^*\w])\*([^\s*]|[^\s*][^*\n]*[^\s*])\*(?![\w*])/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_([^\s_]|[^\s_][^_\n]*[^\s_])_(?![\w_])/g, '$1<em>$2</em>')
      .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
  }

  /* ---------- 數學：不載排版套件，把常見的 LaTeX 換成讀得懂的符號與上下標；認不得的指令照原樣留著 ---------- */
  var SYM = { times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼', propto: '∝', infty: '∞', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', 'in': '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', forall: '∀', exists: '∃', emptyset: '∅', ldots: '…', cdots: '⋯', dots: '…', circ: '∘', degree: '°', angle: '∠', perp: '⊥', mid: '|', langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉', prime: '′', quad: '  ', qquad: '    ',
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω' };
  var PLAIN = /^(?:text|mathrm|mathbf|mathit|mathsf|mathbb|mathcal|operatorname|textbf|boxed|displaystyle)$/, SKIP = /^(?:left|right|big|Big|bigg|Bigg|displaystyle|limits|nolimits)$/;
  function tex(src) {
    var s = String(src), i = 0, deep = 0;
    if (/\\begin\b/.test(s)) return esc(s);   // 矩陣、對齊環境換不成一行：原樣
    function arg() {
      while (s[i] === ' ') i++;
      if (s[i] === '{') { i++; return run(true); }
      if (s[i] === '\\') return cmd();
      return esc(s[i++] || '');
    }
    function wrap(h) { return /^(?:[\w.\u0370-\u03ff]+|\(.*\))$/.test(h) ? h : '(' + h + ')'; }
    function cmd() {
      var m = /^\\([A-Za-z]+|[\s\S]?)/.exec(s.slice(i)), c = m[1]; i += m[0].length;
      if (c === 'frac' || c === 'dfrac' || c === 'tfrac') { var a = arg(), b = arg(); return wrap(a) + '/' + wrap(b); }
      if (c === 'sqrt') { var r = /^\[([^\]]*)\]/.exec(s.slice(i)); if (r) i += r[0].length; return (r ? '<sup>' + esc(r[1]) + '</sup>' : '') + '√' + wrap(arg()); }
      if (SKIP.test(c)) return '';
      if (PLAIN.test(c)) return arg();
      if (Object.prototype.hasOwnProperty.call(SYM, c)) return SYM[c];
      if (c === '\\') return '<br>';
      if (/^[,;: !]?$/.test(c)) return c === '!' ? '' : ' ';
      return /^[A-Za-z]/.test(c) ? (/^(?:sin|cos|tan|cot|sec|csc|log|ln|lg|exp|lim|max|min|gcd|det|mod|arg|sup|inf|arcsin|arccos|arctan)$/.test(c) ? c + ' ' : '\\' + c) : esc(c);
    }
    function run(inner) {
      var out = '';
      if (++deep > 40) { deep--; return ''; }   // 惡意的深層巢狀：不讓遞迴爆掉
      while (i < s.length) {
        var c = s[i];
        if (c === '}') { i++; if (inner) break; continue; }
        if (c === '{') { i++; out += run(true); } else if (c === '\\') out += cmd();
        else if (c === '^' || c === '_') { i++; var t = c === '^' ? 'sup' : 'sub'; out += '<' + t + '>' + arg() + '</' + t + '>'; } else { out += c === '\n' ? ' ' : esc(c); i++; }
      }
      deep--;
      return out;
    }
    return run(false).replace(/^\s+|\s+$/g, '').replace(/([⌊⌈⟨]) /g, '$1').replace(/ ([⌋⌉⟩])/g, '$1');
  }

  /* ---------- 組 HTML ---------- */
  function all(text, o, depth) { return split(text).map(function (b) { return html(b, o, depth); }).join(''); }
  function html(b, o, depth) {
    o = o || {}; depth = depth || 0;
    if (b.t === 'code') return '<div class="code"><div class="code-h"><span>' + esc(b.lang || '') + '</span><button type="button" data-copy>' + esc(o.copy || '複製') + '</button></div><pre tabindex="0"><code>' + esc(b.code) + '</code></pre></div>';
    if (b.t === 'math') return '<div class="math" tabindex="0">' + tex(b.tex) + '</div>';
    if (b.t === 'head') { var n = Math.min(b.n + 1, 5); return '<h' + n + '>' + inline(b.text) + '</h' + n + '>'; }   // h1 留給頁名
    if (b.t === 'hr') return '<hr>';
    if (depth > 12) return '<p>' + esc(b.raw) + '</p>';   // 巢狀太深（多半是惡意輸入）：當純文字
    if (b.t === 'dots') return '<ul>' + b.items.map(function (x) { return '<li' + (x.sub ? ' class="in"' : '') + '>' + inline(x.text) + '</li>'; }).join('') + '</ul>';
    if (b.t === 'quote') return '<blockquote>' + all(b.text, o, depth + 1) + '</blockquote>';
    if (b.t === 'table') {
      var al = cells(b.rows[1]).map(function (c) { return /^:-+:$/.test(c) ? ' class="al-c"' : /-:$/.test(c) ? ' class="al-r"' : ''; });
      var row = function (l, tag) { var c = cells(l); return '<tr>' + al.map(function (k, i) { return '<' + tag + k + '>' + inline(c[i] || '') + '</' + tag + '>'; }).join('') + '</tr>'; };
      return '<div class="tbl" tabindex="0"><table><thead>' + row(b.rows[0], 'th') + '</thead><tbody>' + b.rows.slice(2).map(function (l) { return row(l, 'td'); }).join('') + '</tbody></table></div>';
    }
    if (b.t === 'list') {
      var tag = b.ol === null ? 'ul' : 'ol';
      return '<' + tag + (b.ol !== null && b.ol !== 1 ? ' start="' + b.ol + '"' : '') + '>' + b.items.map(function (x) {
        var k = /^\[([ xX])\]\s+/.exec(x), bs = split(k ? x.slice(k[0].length) : x), one = bs.filter(function (y) { return y.t === 'p'; }).length < 2;
        // 只有一段文字的項目不包 <p>，清單才不會撐得很鬆
        return '<li' + (k ? ' class="task"><input type="checkbox" disabled' + (k[1] === ' ' ? '' : ' checked') : '') + '>' + bs.map(function (y) { return y.t === 'p' && one ? inline(y.text) : html(y, o, depth + 1); }).join('') + '</li>';
      }).join('') + '</' + tag + '>';
    }
    return '<p>' + inline(b.text) + '</p>';
  }
  /* 還在串流的最後一塊：粗體只來了前半（**重點）時先補上結尾，畫面才不會閃出星號 */
  function tail(b) {
    if (b.t === 'p' && b.text.split('**').length % 2 === 0) { var t = b.text.replace(/\s+$/, ''); return { t: 'p', raw: b.raw, text: /\*\*$/.test(t) ? t.slice(0, -2) : t + '**' }; }
    return b;
  }

  root.HiMd = { split: split, html: html, tail: tail, esc: esc };
})(typeof self !== 'undefined' ? self : globalThis);
