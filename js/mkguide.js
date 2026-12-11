/* ---------- 「製作」家族：素材總覽與二次創作參考（對話框） ----------
   製作頁（B30 頁頂）的「素材總覽與二創規範」按了才載（js/app.js 的 onMkGuide）。
   內容：本站各種素材在哪裡拿、什麼格式；官方「二次創作利用に関するガイドライン」的重點摘要（2026/12 對照官方原文整理）；出處標示範例。
   重要：本站不是官方，不能也不會替權利人授權或保證可以怎麼用；摘要只是幫忙讀懂，實際一律以官方原文為準（頁面上寫清楚）。
   go(page)：站內換頁（關掉對話框再換）。 */
const OFFICIAL = 'https://pjsekai.sega.jp/guideline/index.html';
const PIAPRO = 'https://piapro.net/intl/zh-hant.html';
const CREDIT = [
  ['完整寫法', '© SEGA / © Colorful Palette Inc. / © Crypton Future Media, INC. www.piapro.net All rights reserved.'],
  ['社群貼文（短）', '#プロセカ 二次創作｜© SEGA / © Colorful Palette / © Crypton Future Media'],
  ['用了本站整理的素材或工具', '素材來源：Project SEKAI（© SEGA / © Colorful Palette Inc. / © Crypton Future Media, INC.）｜整理：SEKAI 資源中心 project-sekai-center.com（非官方）'],
];
/* [名稱, 本站哪裡拿（頁 id 或網址）, 入口名稱, 格式與說明] */
const ASSETS = [
  ['卡面原圖（特訓前／後）', 'art', '卡面下載', 'PNG 原圖（約 2048×1261），可勾選多張打包 ZIP'],
  ['去背立繪', 'art', '卡面下載', '透明 PNG，在卡面下載把種類選「原圖＋去背立繪」'],
  ['Live2D 模型', './live2d.html', 'Live2D 檢視器', '可選動作與表情，存 2x／4x PNG，或錄成 WebM、GIF'],
  ['3D 模型', 'cos3d', '3D 試衣間', '換服裝、髮型、姿勢，存 PNG 或正、側、背三視圖'],
  ['貼圖', 'stickers', '貼圖製作器', '加字、去字，輸出 LINE、Discord 尺寸'],
  ['團徽、歌曲封面與其他素材', './assets.html', '素材瀏覽器', '台服、日服遊戲素材的完整目錄，可預覽與下載'],
  ['卡面桌布', 'wallpaper', '桌布專區', '十二種設計，電腦與手機尺寸，可設定每天換一張'],
];
const RULES = [
  ['可以做的（非營利）', ['自己畫的插圖、同人誌、漫畫、小說的製作、展示與發布', '立體作品、全年齡的角色扮演服裝與照片、影片', '用一般遊玩時拍的影片或截圖介紹遊戲內容']],
  ['要特別注意的', ['「非營利」是指個人或沒有法人資格的團體、不以獲利為目的；只收回材料費等成本也算非營利', '公司、法人或超出範圍的用途要先問官方', '遊戲裡的官方插圖（卡面、立繪、貼圖、模型截圖等）不能用在二次創作物裡（同人誌、同人周邊等），非營利也一樣；只能在個人範圍內欣賞使用', '虛擬歌手（初音未來、鏡音鈴、鏡音連、巡音流歌、MEIKO、KAITO）另外適用 Crypton 的角色使用規範與 PCL；非營利但有收費時要用 piapro link 申請', '劇情：進行中的活動劇情、角色個人劇情不要整段公開', '不要冒充官方，或讓人以為作品是官方出品、官方認可']],
];

let dlg = null;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function css() {
  if (document.getElementById('mkg-css')) return;
  const st = document.createElement('style'); st.id = 'mkg-css';
  st.textContent = '.mkg{width:min(760px,calc(100vw - 24px));max-height:min(88dvh,900px);padding:0;border:1px solid var(--border);border-radius:var(--r-lg,16px);background:var(--card);color:var(--text);box-shadow:var(--sh-lg,0 20px 60px rgba(0,0,0,.3))}'
    + '.mkg::backdrop{background:rgba(10,12,24,.45)}.mkg-in{padding:18px 20px 20px;overflow:auto;max-height:inherit;box-sizing:border-box}'
    + '.mkg h2{font-size:18px;margin:0 36px 4px 0}.mkg h3{font-size:14px;margin:18px 0 8px}.mkg p,.mkg li{font-size:13px;line-height:1.7;color:var(--text-2)}'
    + '.mkg-x{position:sticky;top:0;float:right;width:36px;height:36px;margin:-6px -8px 0 0;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text);font-size:18px;cursor:pointer;box-shadow:var(--sh-sm,0 2px 8px rgba(0,0,0,.15))}'
    + '.mkg-warn{margin:10px 0 4px;padding:10px 12px;border:1px solid color-mix(in oklab,var(--warn,#e0a43a) 50%,var(--border));border-radius:12px;background:color-mix(in oklab,var(--warn,#e0a43a) 10%,var(--card));font-size:12.5px;line-height:1.7;color:var(--text)}'
    + '.mkg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr));gap:8px}.mkg-a{display:block;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--card-2);text-decoration:none;color:var(--text)}'
    + '.mkg-a b{display:block;font-size:13px}.mkg-a span{display:block;font-size:12px;color:var(--text-3);line-height:1.55;margin-top:2px}.mkg-a i{font-style:normal;font-size:11.5px;color:var(--accent,#5b7cff);font-weight:700}'
    + '.mkg ul{margin:0;padding-left:1.3em}.mkg-cr{display:flex;gap:8px;align-items:flex-start;margin-top:6px}.mkg-cr code{flex:1;min-width:0;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--card-2);font-size:12px;line-height:1.6;white-space:pre-wrap;word-break:break-word;font-family:var(--font-mono,ui-monospace,monospace)}'
    + '.mkg-cr button,.mkg-btn{flex:none;min-height:36px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text);font:inherit;font-size:12px;font-weight:700;cursor:pointer}'
    + '.mkg-row{display:flex;gap:8px;flex-wrap:wrap;margin:8px 0 2px}.mkg-row .mkg-btn{display:inline-flex;align-items:center;text-decoration:none}'
    + '.mkg small{display:block;font-size:11.5px;font-weight:700;color:var(--text-3);margin-top:10px}.mkg a{color:var(--accent,#5b7cff)}';
  document.head.appendChild(st);
}

/* 畫面上的每一段字都是獨立的字串（不跟 HTML 黏在一起），英日介面的詞典才對得上整句 */
const TX = {
  title: '素材總覽與二創參考', close: '關閉',
  warn1: '本站是非官方的玩家網站。',
  warn2: '這一頁只是幫你找到素材、讀懂官方規範的整理，不代表 SEGA、Colorful Palette、Crypton Future Media 等權利人，也不是任何授權。',
  warn3: '能不能用、怎麼用，一律以官方二次創作規範原文為準（規範可能隨時修改；台服另有公告時以該公告為準），有疑問請直接詢問官方。',
  where: '素材在哪裡拿', own: '素材都來自公開的遊戲素材鏡像站；著作權屬原權利人，本站不主張任何權利。',
  rules: '官方二次創作規範重點（本站摘要）',
  sum1: '簡單說：自己畫的同人創作在非營利範圍內大多可以；直接拿遊戲裡的官方圖片做成作品或周邊則不行。',
  sum2: '用本站工具存下來的卡面、模型、Live2D、貼圖，請留在個人欣賞、當參考資料的範圍。',
  credit: '出處標示範例', cnote: '以下是常見的寫法，不代表標了出處就可以使用；官方或平台若指定寫法，照官方的寫。',
  copy: '複製', copied: '已複製', hold: '請長按選取', toast: '已複製出處標示',
  off: '看官方規範原文 ↗︎', pia: '虛擬歌手的規範（piapro）↗︎',
};
function html() {
  const e = esc, link = (u, t) => '<a class="mkg-btn" href="' + u + '" target="_blank" rel="noopener">' + e(t) + '</a>';
  const asset = a => { const site = !/^\.\//.test(a[1]); return '<a class="mkg-a" href="' + (site ? './app.html?page=' + a[1] : a[1]) + '"' + (site ? ' data-go="' + a[1] + '"' : '') + '><b>' + e(a[0]) + '</b><span>' + e(a[3]) + '</span><i>' + e(a[2]) + '</i></a>'; };
  return '<div class="mkg-in"><button type="button" class="mkg-x" aria-label="' + e(TX.close) + '" data-x>×</button>'
    + '<h2>' + e(TX.title) + '</h2>'
    + '<div class="mkg-warn"><b>' + e(TX.warn1) + '</b> <span>' + e(TX.warn2) + '</span> <span>' + e(TX.warn3) + '</span></div>'
    + '<div class="mkg-row">' + link(OFFICIAL, TX.off) + link(PIAPRO, TX.pia) + '</div>'
    + '<h3>' + e(TX.where) + '</h3><div class="mkg-grid">' + ASSETS.map(asset).join('') + '</div>'
    + '<p style="margin-top:6px;font-size:12px">' + e(TX.own) + '</p>'
    + '<h3>' + e(TX.rules) + '</h3>'
    + RULES.map(r => '<p style="margin:8px 0 4px;font-weight:700;color:var(--text)">' + e(r[0]) + '</p><ul>' + r[1].map(x => '<li>' + e(x) + '</li>').join('') + '</ul>').join('')
    + '<p style="margin-top:8px;color:var(--text)">' + e(TX.sum1) + '</p><p>' + e(TX.sum2) + '</p>'
    + '<h3>' + e(TX.credit) + '</h3><p>' + e(TX.cnote) + '</p>'
    + CREDIT.map((c, i) => '<small>' + e(c[0]) + '</small><div class="mkg-cr"><code translate="no">' + e(c[1]) + '</code><button type="button" data-copy="' + i + '">' + e(TX.copy) + '</button></div>').join('')
    + '</div>';
}

export function open(go, toast) {
  css();
  if (!dlg) {
    dlg = document.createElement('dialog'); dlg.className = 'mkg'; dlg.setAttribute('aria-label', TX.title);
    dlg.innerHTML = html();
    dlg.addEventListener('click', e => {
      if (e.target === dlg || e.target.closest('[data-x]')) { dlg.close(); return; }
      const g = e.target.closest('[data-go]');
      if (g && go && !(e.metaKey || e.ctrlKey || e.shiftKey)) { e.preventDefault(); dlg.close(); go(g.dataset.go); return; }
      const c = e.target.closest('[data-copy]');
      if (c) {
        const t = CREDIT[+c.dataset.copy][1];
        const done = ok => { c.textContent = ok ? TX.copied : TX.hold; setTimeout(() => { c.textContent = TX.copy; }, 1600); if (toast && ok) toast(TX.toast); };
        try { navigator.clipboard.writeText(t).then(() => done(true), () => done(false)); } catch (er) { done(false); }
      }
    });
    document.body.appendChild(dlg);
  }
  if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  return dlg;
}
