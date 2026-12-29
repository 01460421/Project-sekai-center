/* 小幫手設定頁的裝飾圖：布丁、芋泥蛋糕、花、葉子與介面圖示，全部自繪 SVG（與機器人圖片同一套），不用任何網路圖或遊戲素材。 */
(function (root) {
  'use strict';
  var PUD = '<svg viewBox="0 0 200 180"><ellipse cx="100" cy="154" rx="92" ry="17" fill="#e9d7c2"/><ellipse cx="100" cy="149" rx="92" ry="17" fill="#fff"/><ellipse cx="100" cy="147" rx="74" ry="11" fill="#f3e6d6"/><path d="M52 62Q100 48 148 62L166 134Q166 150 100 150Q34 150 34 134Z" fill="#fbd77f"/><path d="M52 62L34 134Q34 143 58 147Q56 104 68 62Z" fill="#fff" opacity=".28"/><path d="M148 62L166 134Q166 144 138 148Q146 106 134 62Z" fill="#e9b24f" opacity=".35"/><path d="M50 64Q50 46 100 46Q150 46 150 64L154 80Q150 92 143 82Q136 76 131 90Q126 106 117 94Q112 82 104 84Q96 86 92 98Q85 110 78 95Q74 80 66 84Q54 94 46 80Z" fill="#a8602f"/><ellipse cx="100" cy="60" rx="48" ry="11" fill="#bd7440"/><path d="M62 57Q78 50 98 50" stroke="#e3a877" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M72 50Q68 34 84 36Q84 20 100 22Q117 20 116 36Q132 35 128 50Q114 60 100 58Q84 60 72 50Z" fill="#fffaf3"/><path d="M84 44Q96 50 114 42" stroke="#ecdcca" stroke-width="3.5" fill="none" stroke-linecap="round"/><circle cx="102" cy="20" r="13" fill="#e8566a"/><path d="M103 9Q108 -2 122 0" stroke="#7d9c63" stroke-width="3.6" fill="none" stroke-linecap="round"/><circle cx="97" cy="15" r="3.6" fill="#fff" opacity=".8"/></svg>';
  var CAKE = '<svg viewBox="0 0 200 180"><ellipse cx="100" cy="158" rx="92" ry="15" fill="#e9d7c2"/><ellipse cx="100" cy="153" rx="92" ry="15" fill="#fff"/><path d="M26 78L118 52Q176 60 178 80V138Q178 146 170 147L34 150Q26 150 26 142Z" fill="#fbe3b4"/><path d="M26 78L178 80V100L26 100Z" fill="#fffaf3"/><path d="M26 113L178 112V124L26 126Z" fill="#fffaf3"/><g fill="#a688cc"><ellipse cx="52" cy="119" rx="10" ry="5.5" /><ellipse cx="88" cy="119" rx="10" ry="5.5" /><ellipse cx="124" cy="118" rx="10" ry="5.5" /><ellipse cx="157" cy="118" rx="9" ry="5.5" /></g><path d="M22 80Q22 72 34 69L116 45Q124 43 134 46Q182 54 182 80Q182 94 172 94Q163 94 160 86Q155 106 144 104Q134 102 133 88Q126 98 116 96Q108 94 106 87Q100 108 88 105Q79 102 79 88Q72 97 62 95Q54 93 52 86Q47 100 36 97Q22 94 22 80Z" fill="#bda3dc"/><path d="M36 76L118 52" stroke="#fff" stroke-width="5" opacity=".65" stroke-linecap="round"/><ellipse cx="128" cy="57" rx="31" ry="11" fill="#a486cb"/><path d="M98 54Q92 38 109 35Q105 20 121 18Q123 5 133 1Q134 12 139 18Q153 22 148 35Q165 39 158 54Q143 66 128 64Q111 66 98 54Z" fill="#cdb6e8"/><path d="M103 52Q126 62 153 43M112 36Q129 45 147 28M121 20Q130 25 138 16" stroke="#a486cb" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M105 43Q108 39 113 38M116 27Q118 23 123 22" stroke="#fff" stroke-width="3.4" opacity=".75" fill="none" stroke-linecap="round"/><g fill="#fffaf3"><circle cx="62" cy="79" r="3" /><circle cx="90" cy="74" r="3" /><circle cx="168" cy="72" r="2.8" /></g></svg>';
  var LEAF = '<svg viewBox="0 0 100 60"><path d="M4 50Q30 2 96 10Q78 58 4 50Z" fill="#b9d3a4"/><path d="M8 49Q44 38 84 17" stroke="#93b57d" stroke-width="3" fill="none" stroke-linecap="round"/></svg>';
  function flower(c1, c2, core) {
    var p = '';
    for (var i = 0; i < 5; i++) p += '<g transform="rotate(' + (i * 72) + ' 50 50)"><path d="M50 50C32 40 30 14 42 10Q47 8 50 14Q53 8 58 10C70 14 68 40 50 50Z" fill="' + c1 + '"/><path d="M50 46Q49 34 50 25" stroke="' + c2 + '" stroke-width="2.4" stroke-linecap="round" fill="none"/></g>';
    return '<svg viewBox="0 0 100 100">' + p + '<circle cx="50" cy="50" r="9.5" fill="' + (core || '#f7c65b') + '"/><circle cx="47" cy="47" r="3" fill="#fff" opacity=".6"/></svg>';
  }
  /* 相框下面的 KAITO 簽名：自製的手寫線條，不是官方簽名（設定頁會標明） */
  var KSIGN = '<svg viewBox="0 0 420 170"><g fill="none" stroke="#bd8a4c" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="6" d="M74 22Q62 70 38 128"/><path stroke-width="5" d="M138 14Q104 48 58 78Q88 88 128 126Q140 134 156 116"/><path stroke-width="4.6" d="M202 84Q184 72 168 92Q156 114 172 118Q190 116 204 86Q196 116 206 117Q216 116 228 92"/><path stroke-width="4.8" d="M232 84Q220 114 230 117Q242 116 258 88"/><path stroke-width="5" d="M290 26Q262 84 264 108Q268 122 292 102"/><path stroke-width="4.6" d="M236 62Q296 46 384 40"/><path stroke-width="4.8" d="M324 82Q300 86 298 106Q302 120 320 112Q340 100 336 86Q330 76 318 86Q346 96 372 78"/><path stroke-width="4" d="M20 152Q170 128 400 142Q300 140 236 156"/><path stroke-width="5" d="M246 56l1 2"/></g></svg>';
  function ico2(d) { return '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  function ico(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var ICON = {
    home: ico2('<path d="M5 15L16 6l11 9M8 13v13h16V13M14 26v-6h4v6"/>'),
    runner: ico2('<path d="M12 13a4 4 0 1 0-.1 0M4 26c0-6 3-9 8-9s8 3 8 9M21 13a3.500 3.500 0 1 0-1-6.800M22 17c4 0 6 3 6 8"/>'),
    perm: ico2('<path d="M16 4l10 4v7c0 7-5 11-10 13C11 26 6 22 6 15V8z"/>'),
    attend: ico2('<path d="M16 5a11 11 0 1 0 .1 0M16 10v6l4 3"/>'),
    base: ico2('<path d="M5 10h12M23 10h4M5 22h4M15 22h12"/><circle cx="20" cy="10" r="3"/><circle cx="12" cy="22" r="3"/>'),
    sign: ico2('<path d="M6 7h20v19H6zM6 13h20M11 4v5M21 4v5M12 20l3 3 6-6"/>'),
    seat: ico2('<path d="M5 8h9v7H5zM18 8h9v7h-9zM5 19h9v7H5zM18 19h9v7h-9z"/>'),
    lock: ico2('<path d="M8 14h16v13H8zM11 14v-4a5 5 0 0 1 10 0v4M16 19v3"/>'),
    call: ico2('<path d="M9 22V14a7 7 0 0 1 14 0v8l2 2H7zM13 27h6"/>'),
    room: ico2('<path d="M7 27V6h14v21M4 27h24M17 17v1"/>'),
    rate: ico2('<path d="M5 26l8-9 5 4 9-13M21 8h6v6"/>'),
    text: ico2('<path d="M6 7h20v14H15l-6 5v-5H6zM11 12h10M11 16h6"/>'),
    look: ico2('<path d="M5 7h22v18H5zM5 21l7-6 5 4 4-3 6 5M20 12v.500"/>'),
    sheet: ico2('<path d="M7 5h18v22H7zM7 12h18M7 19h18M14 12v15"/>'),
    log: ico2('<path d="M9 5h14v22H9zM13 11h6M13 16h6M13 21h4"/>'),
    me: ico2('<circle cx="16" cy="11" r="5"/><path d="M6 27c0-6 4-9 10-9s10 3 10 9"/>'),
    next: ico('<path d="M9 6l6 6-6 6"/>'), back: ico('<path d="M15 6l-6 6 6 6"/>'),
    up: ico('<path d="M6 15l6-6 6 6"/>'), down: ico('<path d="M6 9l6 6 6-6"/>'), ok: ico('<path d="M5 13l4 4 10-10"/>'), x: ico('<path d="M6 6l12 12M18 6L6 18"/>'),
    grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.600"/><circle cx="15" cy="6" r="1.600"/><circle cx="9" cy="12" r="1.600"/><circle cx="15" cy="12" r="1.600"/><circle cx="9" cy="18" r="1.600"/><circle cx="15" cy="18" r="1.600"/></svg>'
  };
  root.HelperArt = { pudding: PUD, cake: CAKE, leaf: LEAF, ksign: KSIGN, flower: flower,
    pink: flower('#f7b9c4', '#ea94a5'), blue: flower('#b5d2ef', '#8fb6de'), white: flower('#fff6e6', '#e3c9a2'), icon: ICON };
})(typeof window !== 'undefined' ? window : globalThis);
