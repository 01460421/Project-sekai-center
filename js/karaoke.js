/* ---------- 練歌房 ----------
   選一首歌 → 完整版音樂＋MV（YouTube 嵌入：原曲 PV、各團 SEKAI ver. 的完整音源，清單見 data/karaoke-yt.js／tools/build-karaoke-yt.py）
   或遊戲版音檔（約 2 分鐘，所有演唱版本：虛擬歌手、SEKAI、另一位歌手、伴奏…）＋ 遊戲 MV（原版 MV／2D MV，沒有就放封面）
   ＋ 歌詞（LRCLIB 即時抓，有時間軸就逐句亮起、自動捲動）＋ 繁中翻譯與羅馬拼音（站內 AI 翻一次、Worker 快取，見 worker/src/lyrics.js）。
   - 播放器有兩種，介面一樣（P.t／d／paused／play／pause／seek／rate）：G＝遊戲版 <audio>，Y＝YouTube IFrame Player。
   - 遊戲版：MV 影片沒有聲音、長度跟 music/long 的音檔一樣，音檔是主時鐘，影片跟著 play／pause／seek，誤差超過 0.3 秒就拉回來。
   - LRCLIB 的時間軸是完整版的：完整版直接對得上；遊戲版大約只有前段對得上，可以 ±0.2 秒微調（調過會記在這首歌上），或按「對齊」再點正在唱的那一句。
   - 練習用：0.75／0.85／1 倍速、A–B 段落重複、字幕疊在畫面上（全螢幕就是 KTV）。
   - Sekaipedia 歌詞：data/sp-index.js＋data/sp-lyrics/<id>.json（tools/build-sekaipedia.py 產生，CC BY-SA 4.0），js/krsp.js 用 AI 時間軸對齊；
     優先順序：使用者修正 > Sekaipedia > AI 辨識。歌詞框下方標出處並連回原頁。
   - 對唱分部：js/krparts.js（這個版本有 2 位以上歌手才載）；每句依角色上色、選「我唱誰」，評分只算自己的句子。
   - 控制區：第一列「快速組合」（跟唱／練習／KTV，PRESETS；手動改過、哪組都不像就顯示「自訂」）＋「更多設定」；
     外面只留常用的（原文、羅馬拼音、中文翻譯、畫面字幕、去人聲、唱歌評分），英文翻譯、自動對齊、A–B、歌詞樣式、修正歌詞、歌詞時間收在「更多設定」（pref.more 記住開關）。
     手機外面只留兩列：快速組合＋「更多設定」、去人聲＋唱歌評分；下拉選單與原文／拼音／翻譯等切換鈕都收進「更多設定」，分部面板移到歌詞框下面，
     打開一首歌後自動捲到看得到前幾句歌詞（revealLyrics）。
   - 選歌：搜尋、團體一列（橫捲）、排序＋「篩選」（等級與條件收在裡面，按鈕上顯示已選幾項）。
     出錯的訊息放 .kr-alert，依原因附處理按鈕（再試一次／換成遊戲版／換演唱版本／重新整理／回報問題＝站上的 [data-report]）。
   - 唱歌評分（遊戲版）：js/ktvscore.js，按了才載；跟去人聲共用同一個音訊圖（ensureGraph），這裡只負責按鈕、交出 AudioContext／tap／歌詞時間、開始與停止。
   用法：const m = await import('./js/karaoke.js'); const h = m.mountKaraoke(el, ctx); … h.dispose()
     ctx：{ asset, scData, names（角色 id→名字）, api（Worker 網址）, tr, startId, onSong(id), onPlay() } */

const KEY = 'sekai-karaoke';
const UNITS = [['', '全部'], ['vs', 'VS'], ['ln', 'Leo/need'], ['mmj', 'MMJ'], ['vbs', 'VBS'], ['wxs', 'WxS'], ['n25', '25時']];   // 用簡稱（跟歌曲頁、原聲帶同一套），篩選列才不會折成五行
const UNIT_JP = { ln: 'Leo/need', mmj: 'MORE MORE JUMP', vbs: 'Vivid BAD SQUAD', wxs: 'ワンダーランズ', n25: '25時' };
const CH_JP = ['', '星乃一歌', '天馬咲希', '望月穂波', '日野森志歩', '花里みのり', '桐谷遥', '桃井愛莉', '日野森雫', '小豆沢こはね', '白石杏', '東雲彰人', '青柳冬弥', '天馬司', '鳳えむ', '草薙寧々', '神代類', '宵崎奏', '朝比奈まふゆ', '東雲絵名', '暁山瑞希', '初音ミク', '鏡音リン', '鏡音レン', '巡音ルカ', 'MEIKO', 'KAITO'];
const TYPE_ORDER = { i: 0, s: 1, v: 2, o: 2, a: 3, l: 4, f: 5, x: 6 };
const SB = 'https://storage.sekai.best/', MR = 'https://storage.pjsk.moe/';
const IOS = document.documentElement.classList.contains('os-ios');
/* 歌詞整體提早 1 秒（實測 AI 辨識與 LRCLIB 的時間點普遍比聽到的晚，再加上播放裝置的輸出延遲）：換句與逐字填色都提早 LEAD 秒 */
const LEAD = 1.0, WIPE_LEAD = 1.0;
/* AI 分段辨識的歌詞有每句結束時間與逐詞時間（precise）：時間點準，換句只提早一點點、逐字填色幾乎不提早（只抵掉輸出延遲） */
const P_LEAD = 0.35, P_WIPE = 0.08;
const MIC_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/></svg>';
/* 「更多設定」（調整鈕）、展開箭頭、回報問題（旗子，跟 js/gx.js 的入口同一個圖） */
const GEAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>';
const CHEV_SVG = '<svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
/* 沒有封面的歌：同尺寸的佔位框＋音符（以前左邊直接空白，清單對不齊） */
const NOTE_PH = '<span class="kr-ph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5.5l11-2.5v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg></span>';
const FLAG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4h11l-1.5 4L16 12H5"/></svg>';
/* 快速組合：一鍵套用這幾個設定；目前的設定剛好等於哪一組就亮哪一組，手動改過、哪組都不像就顯示「自訂」 */
const PDESC = { sing: '跟唱：原文＋羅馬拼音＋畫面字幕，原速、保留人聲', prac: '練習：再加中文翻譯、0.75 倍速，可用 A–B 重複同一段', ktv: 'KTV：全螢幕畫面＋去人聲＋畫面字幕，像在 KTV 唱' };
const PRESETS = {
  sing: { o: true, r: true, z: false, en: false, sub: true, novoc: false, rate: 1 },
  prac: { o: true, r: true, z: true, en: false, sub: true, novoc: false, rate: 0.75 },
  ktv: { o: true, r: true, z: false, en: false, sub: true, novoc: true, rate: 1 },
};

const CSS = `
.kr{display:grid;grid-template-columns:300px minmax(0,1fr);gap:16px;align-items:start}
.kr-pick{min-width:0;position:sticky;top:12px;display:flex;flex-direction:column;gap:8px;max-height:calc(100vh - 120px);padding:12px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card)}
.kr-q{width:100%;min-height:40px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--bg,transparent);color:var(--text);font:inherit;font-size:14px}
.kr-qw{position:relative;flex:none}.kr-qw .kr-q{padding-right:40px}.kr-q::-webkit-search-cancel-button{display:none}
.kr-qx{position:absolute;right:4px;top:0;bottom:0;margin:auto 0;width:32px;height:32px;border:0;border-radius:50%;background:none;color:var(--text-3);font-size:14px;cursor:pointer}.kr-qx[hidden]{display:none}
.kr-units{display:flex;flex-wrap:nowrap;gap:5px;flex:none;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin:0 -12px;padding:0 12px}
.kr-units::-webkit-scrollbar{display:none}
.kr-flt{display:flex;gap:6px;align-items:center;flex:none}.kr-flt .kr-sort{flex:1 1 0;min-width:0}.kr-flt .kr-fbtn{margin-left:0;flex:none}
.kr-fbox{display:flex;flex-direction:column;align-items:flex-start;gap:8px;flex:none;padding:10px;border:1px solid var(--border);border-radius:var(--r-md)}.kr-fbox[hidden]{display:none}.kr-fbtn.on{color:var(--ink);border-color:color-mix(in oklab,var(--accent,#0b8fa3) 50%,var(--border))}.kr-fbtn[aria-expanded="true"] .cv{transform:rotate(180deg)}
.kr-flt select,.kr-fbox select{min-height:36px;font:inherit;font-size:12.5px;padding:5px 8px;border:1px solid var(--border);border-radius:var(--r-sm);background:var(--card);color:var(--text);max-width:100%}
.kr-ff{display:flex;flex-wrap:wrap;gap:5px}.kr-ff button{min-height:32px;font:inherit;font-size:12px;padding:4px 9px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);cursor:pointer}.kr-ff button[aria-pressed="true"]{background:var(--cta,#0b8fa3);border-color:var(--cta,#0b8fa3);color:#fff}
.kr-cnt{flex:none;font-size:12px;color:var(--text-3);font-variant-numeric:tabular-nums;white-space:nowrap}
/* font 簡寫裡不能放 inherit（整條宣告會被丟掉、退回瀏覽器預設 13.3px／400），拆成三個屬性；高度 36px 才好點 */
.kr-chip{min-height:36px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font-weight:600;font-size:12px;font-family:inherit;cursor:pointer;flex:none;white-space:nowrap}
.kr-chip.on{background:var(--cta,#0b8fa3);border-color:transparent;color:#fff}
.kr-list{overflow:auto;display:flex;flex-direction:column;gap:2px;margin:0 -4px;padding:0 4px;overscroll-behavior:contain}
.kr-song{display:flex;align-items:center;gap:10px;padding:6px;border:0;border-radius:10px;background:none;color:var(--text);text-align:left;cursor:pointer;font:inherit}
.kr-song:hover{background:var(--card-2,rgba(0,0,0,.04))}.kr-song.on{background:color-mix(in oklab,var(--accent,#0b8fa3) 14%,transparent)}
.kr-song img,.kr-song .kr-ph{width:48px;height:48px;border-radius:8px;flex:none;object-fit:cover;background:var(--card-2,#eee)}
.kr-song .kr-ph{display:grid;place-items:center;color:var(--text-3)}.kr-ph svg{width:20px;height:20px}
.kr-chip img{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:4px}
.kr-chip.on img{filter:brightness(0) invert(1)}
.kr-song b{display:block;font-size:13px;font-weight:700;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 第二行：作曲者太長自己省略，標籤永遠完整靠右 */
.kr-song .m{display:flex;align-items:center;gap:6px;min-width:0;font-size:12px;color:var(--text-3)}
.kr-song .m>span{flex:1 1 0;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kr-song .m>em{display:flex;gap:4px;flex:none;font-style:normal}
.kr-tag{flex:none;padding:0 5px;border-radius:var(--r-xs,5px);line-height:1.5;white-space:nowrap;background:color-mix(in oklab,#7b6cff 18%,transparent);color:var(--text-2);font-size:12px;font-weight:700}
.kr-more{min-height:34px;border:1px dashed var(--border);border-radius:10px;background:none;color:var(--text-2);cursor:pointer;font:inherit;font-size:12px}
.kr-main{display:flex;flex-direction:column;gap:12px;min-width:0}
.kr-stage{position:relative;aspect-ratio:16/9;border-radius:var(--r-lg);overflow:hidden;background:#0b1020;color:#fff;box-shadow:0 10px 30px rgba(10,16,32,.25)}
.kr-stage:fullscreen{border-radius:0;aspect-ratio:auto}
.kr-stage:-webkit-full-screen{border-radius:0;aspect-ratio:auto;width:100%;height:100%}
.kr-stage.kr-pfs{position:fixed;inset:0;z-index:2147483000;width:100vw;height:100vh;height:100dvh;border-radius:0;aspect-ratio:auto;box-shadow:none}
html.kr-pfs-on,html.kr-pfs-on body{overflow:hidden}
html.kr-pfs-on body *{visibility:hidden}html.kr-pfs-on .kr-stage.kr-pfs{visibility:visible}html.kr-pfs-on .kr-stage.kr-pfs *{visibility:inherit}
.kr-stage.kr-pfs .kr-sub{padding-bottom:max(18px,env(safe-area-inset-bottom));padding-left:max(5%,env(safe-area-inset-left));padding-right:max(5%,env(safe-area-inset-right))}
.kr-stage.kr-pfs .kr-fs{top:max(10px,env(safe-area-inset-top));right:max(10px,env(safe-area-inset-right))}
.kr-mv{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
.kr-yt{position:absolute;inset:0;background:#000}.kr-yt iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
.kr-stage.yt .kr-sub{bottom:46px;background:none;padding-top:0}.kr-stage.yt .kr-title{display:none}.kr-stage.yt .kr-fs{top:auto;bottom:52px}
.kr-opts optgroup{font-weight:700}
.kr-bg{position:absolute;inset:-10%;background-size:cover;background-position:center;filter:blur(28px) brightness(.55);transform:scale(1.1)}
.kr-jk{position:absolute;left:50%;top:46%;width:min(42%,300px);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.5);object-fit:cover}
.kr-sub{position:absolute;left:0;right:0;bottom:0;padding:40px 5% 18px;text-align:var(--kr-sal,center);font-family:var(--kr-ff,inherit);display:flex;flex-direction:column;align-items:var(--kr-sai,center);background:linear-gradient(transparent,rgba(0,0,0,.72));pointer-events:none;text-shadow:0 2px 10px rgba(0,0,0,.7)}
.kr-sub .o{font-size:calc(clamp(16px,3.2vw,34px) * var(--kr-sfs,1));font-weight:var(--kr-fw,800);line-height:1.3;order:var(--kr-oo,1)}
.kr-sub .r{font-size:calc(clamp(11px,1.6vw,17px) * var(--kr-sfs,1));opacity:.85;margin-top:2px;order:var(--kr-or,2)}
.kr-sub .z{font-size:calc(clamp(12px,1.8vw,19px) * var(--kr-sfs,1));color:#9fe6ef;margin-top:2px;order:var(--kr-oz,3)}
.kr-sub .n{font-size:calc(clamp(11px,1.6vw,16px) * var(--kr-sfs,1));opacity:.55;margin-top:8px;order:9}
.kr.nonext .kr-sub .n{display:none}
/* 字幕底色（歌詞樣式 → 字幕底色）：sb-none 不要底、sb-bar 整條色帶、sb-box 字幕外面一塊圓角底；顏色與透明度是 --kr-sbc */
.kr.sb-none .kr-stage .kr-sub{background:none}
.kr.sb-bar .kr-stage .kr-sub{background:var(--kr-sbc,rgba(0,0,0,.6));padding-top:14px;padding-bottom:14px}
.kr.sb-box .kr-stage .kr-sub{left:50%;right:auto;transform:translateX(-50%);width:max-content;max-width:92%;bottom:16px;padding:10px 24px;border-radius:16px;background:var(--kr-sbc,rgba(0,0,0,.6))}
.kr.sb-box.sb-l .kr-stage .kr-sub{left:4%;transform:none}
.kr.sb-box .kr-stage.yt .kr-sub,.kr.sb-bar .kr-stage.yt .kr-sub{bottom:52px}
.kr.sb-box .kr-sub>div:empty,.kr.sb-bar .kr-sub>div:empty{display:none}
.kr.sb-box .kr-sub:not(:has(>div:not(:empty))),.kr.sb-bar .kr-sub:not(:has(>div:not(:empty))){visibility:hidden}
/* 淺色底（白、淺粉…）：字改深色，光標沒唱到的部分也改深色，不然白字白底看不到 */
.kr.sb-light .kr-sub{color:#1a2030;text-shadow:none}
.kr.sb-light .kr-sub .z{color:#0b6f80}
.kr.sb-light .kr-sub .o.kp{filter:none}.kr.sb-light .kr-sub .o.kp>.t{background-image:linear-gradient(90deg,var(--kr-hi,#0b8fa3) calc(var(--kp,0%) - 1.5px),var(--kr-edge,#ff5c8a) calc(var(--kp,0%) - 1.5px),var(--kr-edge,#ff5c8a) var(--kp,0%),#1a2030 var(--kp,0%))}
.kr.sb-light .kr-sub .r.kp{filter:none}.kr.sb-light .kr-sub .r.kp>.t{background-image:linear-gradient(90deg,var(--kr-hi,#0b8fa3) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) var(--kp,0%),#3a4566 var(--kp,0%))}
.kr-sbc-in{width:30px;height:26px;padding:0;border:1px solid var(--border);border-radius:8px;background:none;cursor:pointer}
.kr-stage:fullscreen .kr-sub .o{font-size:calc(clamp(24px,4.4vw,60px) * var(--kr-sfs,1))}
.kr-stage:-webkit-full-screen .kr-sub .o,.kr-stage.kr-pfs .kr-sub .o{font-size:calc(clamp(24px,4.4vw,60px) * var(--kr-sfs,1))}
.kr-fs{position:absolute;right:10px;top:10px;width:36px;height:36px;border:0;border-radius:10px;background:rgba(0,0,0,.45);color:#fff;font-size:16px;cursor:pointer}
.kr-title{position:absolute;left:14px;top:12px;right:56px;font-size:13px;font-weight:700;opacity:.9;text-shadow:0 1px 6px rgba(0,0,0,.7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kr-bar{display:flex;align-items:center;gap:10px;min-width:0}
.kr-play{width:48px;height:48px;flex:none;border:0;border-radius:50%;background:var(--cta,#0b8fa3);color:#fff;font-size:18px;cursor:pointer}
.kr-play:disabled{opacity:.4;cursor:default}
.kr-seek{flex:1;min-width:0;width:0;height:32px;margin:0;accent-color:var(--accent-solid,#0b8fa3);cursor:pointer}
/* 進度條加高、拇指放大：手機上原本只有 16px 高很難拖 */
.kr-seek::-webkit-slider-thumb{width:20px;height:20px}
.kr-seek::-moz-range-thumb{width:20px;height:20px}
.kr-start{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2;min-height:44px;padding:0 22px;border:0;border-radius:var(--r-pill);background:var(--cta,#0b8fa3);color:#fff;font-weight:800;font-size:14px;font-family:inherit;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.kr.has-song .kr-start{display:none}
.kr:not(.has-song) .kr-jk{display:none}
.kr-offl{font-size:12px;font-weight:700;color:var(--text-2);margin-right:2px}
.kr-time{font:600 12px var(--font-mono,ui-monospace,monospace);color:var(--text-2);white-space:nowrap}
/* 控制區：第一列快速組合＋「更多設定」、下拉選單、常用切換鈕；不常用的收在 .kr-adv（打開狀態記在 pref.more） */
.kr-opts{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card);font-size:13px;color:var(--text-2)}
.kr-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.kr-pres{display:flex;align-items:center;flex-wrap:wrap;gap:6px;flex:1;min-width:0}
.kr-pres-l{font-size:12px;font-weight:700;color:var(--text-3);margin-right:2px}
.kr-tg.kr-pre{font-weight:700}
.kr-tg.kr-pre.on{background:var(--cta,#0b8fa3);border-color:transparent;color:#fff}
.kr-custom{display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border:1px dashed var(--border-2,var(--border));border-radius:var(--r-pill);font-size:12px;font-weight:700;color:var(--text-2)}
.kr-custom[hidden]{display:none}
.kr-morebtn{display:inline-flex;align-items:center;gap:6px;min-height:36px;margin-left:auto;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font-weight:700;font-size:12px;font-family:inherit;cursor:pointer;white-space:nowrap}
.kr-morebtn svg{width:15px;height:15px;flex:none}
.kr-morebtn .cv{transition:transform .2s}
.kr-opts.open .kr-morebtn{color:var(--ink);border-color:color-mix(in oklab,var(--accent,#0b8fa3) 50%,var(--border))}
.kr-opts.open .kr-morebtn .cv{transform:rotate(180deg)}
.kr-sels{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px;align-items:center}
.kr-sel{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%}.kr-sel>span{flex:none;min-width:52px}.kr-opts .kr-sel>select{flex:1 1 0;max-width:none}
.kr-tgs,.kr-dtg,.kr-advtg{display:flex;flex-wrap:wrap;gap:6px}
.kr-adv{display:none;flex-direction:column;gap:10px;padding-top:10px;border-top:1px dashed var(--border)}
.kr-opts.open .kr-adv{display:flex}
.kr-status:empty,.kr-alert:empty{display:none}
/* 出錯時的說明＋處理按鈕：跟一般狀態訊息分開放，後面陸續來的提示（翻譯好了、對齊中…）不會把它蓋掉 */
.kr-alert{padding:8px 10px;border-left:3px solid #f59e0b;border-radius:8px;background:color-mix(in oklab,#f59e0b 9%,transparent);font-size:12px;line-height:1.6;color:var(--text-2)}
.kr-sact{display:inline-flex;align-items:center;gap:4px;min-height:32px;margin:4px 6px 0 0;padding:0 11px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--ink);font-weight:700;font-size:12px;font-family:inherit;cursor:pointer;vertical-align:middle}
.kr-sact[hidden]{display:none}
.kr-sact svg{width:13px;height:13px;flex:none}
.kr-st-t{display:block}
.kr-opts select{max-width:min(260px,100%);min-width:0;min-height:32px;padding:0 8px;border:1px solid var(--border);border-radius:8px;background:var(--bg,transparent);color:var(--text);font:inherit;font-size:13px}
/* 手機版全站有 button::after{position:absolute;inset:-6px}（放大點擊範圍），Beta 小標也是 ::after，要蓋回一般排版，不然會變成一大圈黃色 */
.kr-tg.kr-beta::after{content:'Beta';position:static;inset:auto;display:inline-block;line-height:14px;margin-left:5px;padding:0 5px;border-radius:var(--r-pill);background:color-mix(in oklab,#f59e0b 22%,transparent);color:var(--ink);font-size:9px;font-weight:800;letter-spacing:.05em;vertical-align:1px}
.kr-tg{min-height:36px;padding:0 12px;border:1px solid var(--border);border-radius:var(--r-pill);background:var(--card);color:var(--text-2);font-weight:600;font-size:12px;font-family:inherit;cursor:pointer}
.kr-tg:disabled,.kr-opts select:disabled{opacity:.45;cursor:not-allowed}
.kr-ktvb{display:inline-flex;align-items:center;gap:4px}.kr-ktvb svg{width:14px;height:14px;flex:none}
.kr-tg.kr-dis{opacity:.45;cursor:not-allowed}
.kr-tg.on{background:color-mix(in oklab,var(--accent,#0b8fa3) 16%,var(--card));border-color:color-mix(in oklab,var(--accent,#0b8fa3) 50%,var(--border));color:var(--ink)}
.kr-off{display:flex;align-items:center;flex-wrap:wrap;gap:4px;max-width:100%}
.kr-off span{font:600 12px var(--font-mono,ui-monospace,monospace);min-width:52px;text-align:center}
.kr-status{font-size:12px;line-height:1.6;color:var(--text-3)}
.kr-lyrics{position:relative;max-height:min(62vh,560px);overflow:auto;padding:14px 16px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card);scroll-behavior:smooth;overscroll-behavior:contain}
/* 正在唱的那一句一直置頂：底部留一段空白，最後幾句也能捲到最上面 */
.kr-lyrics.pin::after{content:"";display:block;height:calc(min(62vh,560px) - 70px)}
.kr-ln{display:flex;flex-direction:column;align-items:var(--kr-ai,flex-start);padding:var(--kr-pad,7px) 10px;border-radius:10px;cursor:pointer;transition:background .2s,opacity .2s;text-align:var(--kr-al,left);font-family:var(--kr-ff,inherit)}
.kr-ln.gap{height:10px;padding:0;cursor:default}
.kr-ln .o{font-size:calc(16px * var(--kr-fs,1));font-weight:var(--kr-fw,700);order:var(--kr-oo,1);color:var(--ink);line-height:var(--kr-lh,1.45)}
.kr-ln .r{font-size:calc(12px * var(--kr-fs,1));order:var(--kr-or,2);color:var(--text-3);margin-top:1px}
.kr-ln .z{font-size:calc(13px * var(--kr-fs,1));order:var(--kr-oz,3);color:color-mix(in oklab,var(--accent,#0b8fa3) 70%,var(--text));margin-top:1px}
.kr-ln.past{opacity:var(--kr-past,.5)}
.kr-ln.cur{background:color-mix(in oklab,var(--accent,#0b8fa3) 14%,transparent);opacity:1}
.kr-ln.cur .o{font-size:calc(18px * var(--kr-fs,1))}
/* 現在唱的那一句：唱過的字填上顏色、邊界一條亮線當光標（--kp 由 tick() 每格更新） */
/* 填色放在行內的 <span class="t">：一句折成兩行時，行內元素的背景是接成一條再切到各行（box-decoration-break:slice），先跑完第一行才接第二行（以前放在區塊上，兩行同時跑） */
.kr-ln.cur .o>.t,.kr-sub .o.kp>.t,.kr-ln.cur .r>.t,.kr-sub .r.kp>.t{background-repeat:no-repeat;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;-webkit-box-decoration-break:slice;box-decoration-break:slice}
.kr-ln.cur .o>.t{background-image:linear-gradient(90deg,var(--kr-hi,var(--accent-solid,#0b8fa3)) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) var(--kp,0%),var(--ink,#1a2030) var(--kp,0%))}
/* 羅馬拼音跟著同一個進度填色（字數比例對到同一個位置） */
.kr-ln.cur .r>.t{background-image:linear-gradient(90deg,var(--kr-hi,var(--accent-solid,#0b8fa3)) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) calc(var(--kp,0%) - 1px),var(--kr-edge,#ff5c8a) var(--kp,0%),var(--text-3,#7a8094) var(--kp,0%))}
.kr-sub .r.kp{opacity:1;text-shadow:none;filter:drop-shadow(0 2px 6px rgba(0,0,0,.7))}.kr-sub .r.kp>.t{background-image:linear-gradient(90deg,var(--kr-shi,#7ee8f4) calc(var(--kp,0%) - 1px),var(--kr-sedge,#fff36b) calc(var(--kp,0%) - 1px),var(--kr-sedge,#fff36b) var(--kp,0%),rgba(255,255,255,.85) var(--kp,0%))}
.kr-sub .o.kp{text-shadow:none;filter:drop-shadow(0 2px 6px rgba(0,0,0,.7))}.kr-sub .o.kp>.t{background-image:linear-gradient(90deg,var(--kr-shi,#7ee8f4) calc(var(--kp,0%) - 1.5px),var(--kr-sedge,#fff36b) calc(var(--kp,0%) - 1.5px),var(--kr-sedge,#fff36b) var(--kp,0%),#fff var(--kp,0%))}
.kr-ln:hover{background:var(--card-2,rgba(0,0,0,.04))}
/* 光標的填色用百分比，要對到「字」的寬度而不是整行：每一行的原文／拼音／翻譯都只佔字的寬度 */
.kr-ln .e{font-size:calc(12px * var(--kr-fs,1));order:4;color:var(--text-3);margin-top:1px;font-style:italic}
.kr-sub .e{font-size:calc(clamp(11px,1.6vw,16px) * var(--kr-sfs,1));color:#ffe2b8;margin-top:2px;order:4}
.kr.sb-light .kr-sub .e{color:#7a4a10}
.kr-credit{font-size:11px;line-height:1.6;color:var(--text-3)}.kr-credit[hidden]{display:none}.kr-credit a{color:inherit;text-decoration:underline}
/* 平假名（js/krkana.js）：漢字上方的讀音；行距加大放得下，讀音不跟著填色（字色寫死，不吃 .t 的透明字） */
.kr.kana .kr-ln .o{line-height:max(2.05,var(--kr-lh,1.45))}.kr.kana .kr-sub .o{line-height:1.75}
.kr-ln .o rt,.kr-sub .o rt{font-size:.5em;font-weight:600;letter-spacing:0;-webkit-text-fill-color:var(--text-2,#555);color:var(--text-2,#555);filter:none}
.kr-sub .o rt{-webkit-text-fill-color:rgba(255,255,255,.92);color:rgba(255,255,255,.92)}.kr.sb-light .kr-sub .o rt{-webkit-text-fill-color:#3a4566;color:#3a4566}
.kr-ln .o,.kr-ln .r,.kr-ln .z,.kr-ln .e,.kr-sub .o,.kr-sub .r,.kr-sub .z,.kr-sub .e,.kr-sub .n{width:fit-content;max-width:100%}
/* 歌詞樣式（使用者自訂）：字級、順序、對齊、光標顏色、字體、行距… 都寫成 CSS 變數掛在 .kr 上 */
.kr-style{display:grid;gap:10px;padding:12px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card);font-size:12px;color:var(--text-2)}
.kr-style[hidden]{display:none}
.kr-fix{display:grid;gap:10px;padding:12px;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--card);font-size:12px;color:var(--text-2)}
.kr-fix[hidden]{display:none}
.kr-fix textarea{width:100%;min-height:220px;resize:vertical;padding:10px 12px;border:1px solid var(--border);border-radius:var(--r-md);background:var(--card-2,var(--card));color:var(--ink);font:500 14px/1.7 inherit;box-sizing:border-box}
.kr-fix .row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kr-fix .muted{color:var(--text-3);line-height:1.6}
.kr-fix .pend{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 10px;border:1px dashed var(--border);border-radius:var(--r-md)}
.kr-tg[disabled]{opacity:.5;cursor:not-allowed}
.kr-style .row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.kr-style .row>b{min-width:72px;font-weight:700;color:var(--text-2)}
.kr-style input[type=color]{width:34px;height:28px;padding:0;border:1px solid var(--border);border-radius:8px;background:none;cursor:pointer}
.kr-sw{width:22px;height:22px;border-radius:50%;border:2px solid var(--card);box-shadow:0 0 0 1px var(--border);cursor:pointer;padding:0}
.kr-sw.on{box-shadow:0 0 0 2px var(--ink)}
.kr.calib .kr-ln{outline:1px dashed color-mix(in oklab,#ffb000 60%,transparent)}
.kr-empty{padding:28px 10px;text-align:center;color:var(--text-3);font-size:13px;line-height:1.7}
.kr-note{font-size:12px;line-height:1.6;color:var(--text-3)}
.kr-note summary{display:inline-flex;align-items:center;min-height:36px;cursor:pointer;font-weight:700;color:var(--text-2)}
@media (pointer:coarse){.kr-kbd{display:none}}
.kr-pdesc{font-size:12px;line-height:1.5;color:var(--text-3)}.kr-pdesc:empty{display:none}
.kr-nohint{display:none;padding:10px 12px;border:1px dashed var(--border);border-radius:var(--r-lg);font-size:12px;line-height:1.6;color:var(--text-3)}
.kr:not(.has-song) .kr-opts,.kr:not(.has-song) .kr-lyrics{display:none}.kr:not(.has-song) .kr-nohint{display:block}
.kr-hide{display:none!important}
.kr-song{flex:none}
.kr-fold,.kr-sheet-h,.kr-scrim{display:none}
/* 還沒選歌：手機只留舞台中間那顆「先選一首歌」（以前上面還有一條「選一首歌開始／選歌」，兩顆做同一件事） */
@media (max-width:860px){.kr:not(.has-song) .kr-pick.fold{display:none}}
/* 手機：上面一列「目前這首＋換一首」，點了從底部滑出選歌面板（搜尋、橫向捲動的團體、清單），選好自動收起 */
@media (max-width:860px){
  .kr{grid-template-columns:minmax(0,1fr)}
  .kr-pick{position:static;max-height:none;padding:0;border:0;background:none;gap:0}
  .kr-pick.fold .kr-list,.kr-pick.fold .kr-units,.kr-pick.fold .kr-flt,.kr-pick.fold .kr-fbox,.kr-pick.fold .kr-qw,.kr-pick.fold .kr-sheet-h{display:none}
  .kr-fold{display:flex;align-items:center;gap:11px;width:100%;min-height:62px;padding:8px 10px 8px 8px;border:1px solid var(--border);border-radius:16px;background:var(--card);color:var(--text);font:inherit;text-align:left;cursor:pointer;box-shadow:var(--sh-xs)}
  .kr-fold img{width:46px;height:46px;flex:none;border-radius:10px;object-fit:cover;background:var(--card-2,#eee)}
  .kr-fold .t{flex:1;min-width:0}
  .kr-fold .t b{display:block;font-size:14px;font-weight:800;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kr-fold .t span{display:block;font-size:11px;color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .kr-fold em{flex:none;font-style:normal;padding:8px 13px;border-radius:var(--r-pill);background:var(--cta,#0b8fa3);color:#fff;font-size:12px;font-weight:800}
  .kr-pick:not(.fold){position:fixed;left:0;right:0;bottom:0;top:max(48px,8vh);z-index:1400;display:flex;flex-direction:column;gap:10px;
    padding:10px 14px calc(14px + env(safe-area-inset-bottom,0px));border-radius:22px 22px 0 0;background:var(--card);box-shadow:0 -14px 44px rgba(8,12,28,.28);animation:krUp .22s ease-out}
  .kr-pick:not(.fold) .kr-fold{display:none}
  .kr-sheet-h{display:flex;align-items:center;gap:8px}
  .kr-sheet-h::before{content:"";position:absolute;left:50%;top:6px;width:38px;height:4px;margin-left:-19px;border-radius:2px;background:var(--border-2,#ccd)}
  .kr-sheet-h b{flex:1;font-size:16px;font-weight:800;color:var(--ink);padding-top:6px}
  .kr{padding-bottom:72px}   /* 最底下的選項與說明能捲到浮動聊天鈕上方，不會被它蓋住 */
  .kr-x{width:36px;height:36px;border:0;border-radius:50%;background:var(--card-2,rgba(0,0,0,.05));color:var(--text-2);font-size:16px;cursor:pointer}
  .kr-units{margin:0 -14px;padding:0 14px 2px}
  .kr-chip{min-height:40px}
  .kr-ff button{min-height:36px}
  .kr-q{flex:none;min-height:44px;font-size:16px}
  .kr-list{flex:1;min-height:0;max-height:none;margin:0 -8px;padding:0 8px}
  .kr-song{min-height:62px;padding:8px 6px;gap:12px}
  .kr-song img{width:48px;height:48px;border-radius:10px}
  .kr-song b{font-size:14px}
  .kr-song .m{margin-top:2px}
  .kr.picking .kr-scrim{display:block;position:fixed;inset:0;z-index:1399;background:rgba(8,12,28,.45);animation:krFade .2s ease-out}
  .kr-lyrics{max-height:46vh}
  .kr-lyrics.pin::after{height:calc(46vh - 70px)}
  /* 手機控制區預設精簡：快速組合＋「更多設定」、去人聲＋唱歌評分兩列；下拉選單與顯示切換鈕收在「更多設定」裡，分部面板放到歌詞框下面 */
  .kr-main{gap:10px}
  .kr-opts{padding:10px;gap:8px}
  .kr-opts:not(.open) .kr-sels,.kr-opts:not(.open) .kr-dtg,.kr-opts:not(.open) .kr-pdesc{display:none}
  .kr-custom{display:none}
  .kr-main>.kr-parts{order:1}.kr-main>.kr-credit,.kr-main>.kr-note{order:2}
  .kr-tgs>.kr-tg{flex:1 1 0;white-space:nowrap}.kr-tgs>.kr-ktvb{justify-content:center}
  .kr-sels{gap:8px}
  .kr-sel{flex-direction:column;align-items:stretch;gap:3px;font-size:11px;font-weight:700;color:var(--text-3)}
  .kr-sel.w{grid-column:1/-1}
  .kr-opts .kr-sel>select{flex:none;width:100%;min-height:36px}
  .kr-adv{padding-top:8px}
}
@media (max-width:560px){.kr-pres-l{display:none}}
html.kr-picking .m-dock,html.kr-picking .dock,html.kr-picking .hp-fab{display:none!important}   /* 選歌面板打開時，網站底部導覽與對話按鈕先收起來，不要蓋住面板 */
@keyframes krUp{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}
@keyframes krFade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.kr-pick,.kr-scrim{animation:none!important}}`;

const pad = n => String(n).padStart(2, '0');
const fmt = s => (s && isFinite(s)) ? Math.floor(s / 60) + ':' + pad(Math.floor(s % 60)) : '0:00';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/* fetch 的逾時：以前這裡的請求都沒有期限，連線卡住就一直停在「…中」（修正面板的按鈕也跟著永遠不能按）。秒數要比 Worker 那邊一趟最久的時間長（抓音檔 30 秒＋Gemini 150 秒＋翻譯 110 秒），不然慢的時候會把快做完的請求砍掉 */
const tmo = ms => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
/* 跟 worker/src/lyrics.js 的 lyricLines 同一套切行規則：翻譯用「原文那一行」對回來 */
export function parseLyrics(rec) {
  const out = [];
  if (rec && rec.syncedLyrics) {
    for (const raw of String(rec.syncedLyrics).replace(/\r/g, '').split('\n')) {
      const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
      const text = raw.replace(/\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/g, '').trim();
      if (!tags.length) { if (text) out.push({ t: null, text }); continue; }
      for (const m of tags) out.push({ t: +m[1] * 60 + parseFloat(m[2].replace(':', '.')), text });
    }
    out.sort((a, b) => (a.t == null ? 1e9 : a.t) - (b.t == null ? 1e9 : b.t));
    return { synced: true, lines: out };
  }
  const plain = rec && rec.plainLyrics ? String(rec.plainLyrics).replace(/\r/g, '').split('\n').map(l => ({ t: null, text: l.trim() })) : [];
  return { synced: false, lines: plain };
}

export function mountKaraoke(root, ctx) {
  const tr = ctx.tr || (x => x);
  if (!document.getElementById('kr-css')) { const st = document.createElement('style'); st.id = 'kr-css'; st.textContent = CSS; document.head.appendChild(st); }
  let pref = { o: true, r: true, z: true, k: false, en: false, sub: true, mv: 'orig', rate: 1, aa: true, wp: true };
  try { pref = Object.assign(pref, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
  const savePref = () => { try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch (e) {} };

  root.innerHTML = `<div class="kr">
    <aside class="kr-pick">
      <button type="button" class="kr-fold" aria-haspopup="dialog"></button>
      <div class="kr-sheet-h"><b>${esc(tr('選歌'))}</b><button type="button" class="kr-x" aria-label="${esc(tr('關閉'))}">✕</button></div>
      <div class="kr-qw"><input class="kr-q" type="search" placeholder="${esc(tr('搜尋歌名或作曲者'))}" aria-label="${esc(tr('搜尋歌名或作曲者'))}"><button type="button" class="kr-qx" hidden aria-label="${esc(tr('清除搜尋'))}">✕</button></div>
      <div class="kr-units"></div>
      <div class="kr-flt">
        <select class="kr-sort" aria-label="${esc(tr('排序'))}">${[['new','最新加入'],['old','最早加入'],['title','歌名'],['comp','作曲者'],['lvd','MASTER 等級（高→低）'],['lva','MASTER 等級（低→高）'],['apd','APPEND 等級（高→低）'],['bpmd','BPM（快→慢）'],['bpma','BPM（慢→快）'],['lend','歌長（長→短）'],['lena','歌長（短→長）'],['rnd','隨機']].map(([v,t]) => `<option value="${v}">${esc(tr(t))}</option>`).join('')}</select>
        <button type="button" class="kr-morebtn kr-fbtn" aria-expanded="false" aria-controls="kr-fbox"><span>${esc(tr('篩選'))}</span>${CHEV_SVG}</button>
        <span class="kr-cnt"></span>
      </div>
      <div class="kr-fbox" id="kr-fbox" hidden>
        <select class="kr-lvf" aria-label="${esc(tr('MASTER 等級'))}"><option value="0">${esc(tr('全部等級'))}</option>${[20,25,28,30,32,34].map(n => `<option value="${n}">MASTER ${n}+</option>`).join('')}</select>
        <div class="kr-ff">${[['full','完整版（YouTube）'],['mv','有 MV'],['inst','有伴奏'],['asr','AI 歌詞'],['app','有 APPEND'],['jp','日服限定'],['av','有 Another Vocal'],['sung','我練過']].map(([k,t]) => `<button type="button" data-f="${k}" aria-pressed="false">${esc(tr(t))}</button>`).join('')}</div>
        <button type="button" class="kr-sact" data-clr="f">${esc(tr('清除篩選'))}</button>
      </div>
      <div class="kr-list" role="listbox"></div>
    </aside>
    <section class="kr-main">
      <div class="kr-stage">
        <div class="kr-bg"></div><img class="kr-jk" alt="" decoding="async">
        <video class="kr-mv kr-hide" muted playsinline preload="auto"></video>
        <div class="kr-yt kr-hide"></div>
        <div class="kr-title"></div>
        <div class="kr-sub"><div class="o"></div><div class="r"></div><div class="z"></div><div class="e"></div><div class="n"></div></div>
        <button type="button" class="kr-start">${esc(tr('先選一首歌'))}</button>
        <button type="button" class="kr-fs" aria-label="${esc(tr('全螢幕'))}">⛶</button>
      </div>
      <div class="kr-bar">
        <button type="button" class="kr-play" disabled aria-label="${esc(tr('播放／暫停'))}" title="${esc(tr('播放／暫停（空白鍵）'))}" aria-keyshortcuts="Space">▶︎</button>
        <span class="kr-time kr-t0">0:00</span><input class="kr-seek" type="range" min="0" max="0" step="0.1" value="0" aria-label="${esc(tr('播放進度'))}"><span class="kr-time kr-t1">0:00</span>
      </div>
      <div class="kr-nohint">${esc(tr('選好歌之後，可以在這裡切換跟唱、練習、KTV 模式與字幕設定。'))}</div>
      <div class="kr-opts">
        <div class="kr-row">
          <div class="kr-pres" role="group" aria-label="${esc(tr('快速組合'))}">
            <span class="kr-pres-l" aria-hidden="true">${esc(tr('快速組合'))}</span>
            <button type="button" class="kr-tg kr-pre" data-pre="sing" aria-pressed="false" title="${esc(tr('原文＋羅馬拼音＋畫面字幕，原速、保留人聲'))}">${esc(tr('跟唱'))}</button>
            <button type="button" class="kr-tg kr-pre" data-pre="prac" aria-pressed="false" title="${esc(tr('再加中文翻譯、0.75 倍速，A–B 段落重複放到外面'))}">${esc(tr('練習'))}</button>
            <button type="button" class="kr-tg kr-pre" data-pre="ktv" aria-pressed="false" title="${esc(tr('全螢幕 KTV 畫面＋去人聲＋畫面字幕'))}">KTV</button>
            <span class="kr-custom" hidden>${esc(tr('自訂'))}</span>
          </div>
          <button type="button" class="kr-morebtn" aria-expanded="false" aria-controls="kr-adv">${GEAR_SVG}<span>${esc(tr('更多設定'))}</span>${CHEV_SVG}</button>
        </div>
        <div class="kr-pdesc" aria-live="polite"></div>
        <div class="kr-sels">
          <label class="kr-sel w"><span>${esc(tr('演唱版本'))}</span> <select class="kr-voc"></select></label>
          <label class="kr-sel w"><span>${esc(tr('歌詞版本'))}</span> <select class="kr-lyr"></select></label>
          <label class="kr-sel kr-mvl"><span>${esc(tr('畫面'))}</span> <select class="kr-mvsel"></select></label>
          <label class="kr-sel"><span>${esc(tr('速度'))}</span> <select class="kr-rate"><option value="0.75">0.75×</option><option value="0.85">0.85×</option><option value="1">1×</option></select></label>
        </div>
        <div class="kr-dtg">
          <button type="button" class="kr-tg" data-tg="o" aria-pressed="false">${esc(tr('原文'))}</button>
          <button type="button" class="kr-tg" data-tg="r" aria-pressed="false">${esc(tr('羅馬拼音'))}</button>
          <button type="button" class="kr-tg" data-tg="k" aria-pressed="false" title="${esc(tr('在原文的漢字上方標平假名讀音（由羅馬拼音推算）'))}">${esc(tr('平假名'))}</button>
          <button type="button" class="kr-tg" data-tg="ko" aria-pressed="false" title="${esc(tr('整句只顯示平假名（漢字換成讀音）'))}">${esc(tr('只有平假名'))}</button>
          <button type="button" class="kr-tg" data-tg="z" aria-pressed="false">${esc(tr('中文翻譯'))}</button>
          <button type="button" class="kr-tg" data-tg="wp" aria-pressed="false" title="${esc(tr('唱到哪裡就把字填上顏色；關掉時整句一起亮'))}">${esc(tr('逐字上色'))}</button>
          <button type="button" class="kr-tg" data-tg="sub" aria-pressed="false">${esc(tr('畫面字幕'))}</button>
        </div>
        <div class="kr-tgs">
          <button type="button" class="kr-tg kr-nv kr-beta" aria-pressed="false">${esc(tr('去人聲'))}</button>
          <button type="button" class="kr-tg kr-ktvb kr-beta" aria-pressed="false" aria-disabled="false">${MIC_SVG}${esc(tr('唱歌評分'))}</button>
        </div>
        <div class="kr-adv" id="kr-adv">
          <div class="kr-advtg">
            <button type="button" class="kr-tg kr-ent" data-tg="en" aria-pressed="false" hidden>${esc(tr('英文翻譯'))}</button>
            <button type="button" class="kr-tg kr-beta" data-tg="aa" aria-pressed="false" title="${esc(tr('播遊戲版時，AI 聽音檔把完整版歌詞對到遊戲版實際唱的句子與秒數'))}">${esc(tr('自動對齊'))}</button>
            <button type="button" class="kr-tg kr-ab" aria-pressed="false" title="${esc(tr('按一下設 A 點、再按一下設 B 點，之後在這段重複；第三下取消'))}">A–B</button>
            <button type="button" class="kr-tg kr-stb" aria-expanded="false">${esc(tr('歌詞樣式'))}</button>
            <button type="button" class="kr-tg kr-fixb kr-beta" aria-expanded="false" title="${esc(tr('歌詞有錯可以自己改：直接套用不限次數，也可以改完讓 AI 重新對時間'))}">${esc(tr('修正歌詞'))}</button>
          </div>
          <span class="kr-off"><span class="kr-offl">${esc(tr('歌詞時間'))}</span><button type="button" class="kr-tg" data-off="-0.2" aria-label="${esc(tr('歌詞提早 0.2 秒'))}">−0.2s</button><span class="kr-offv">±0.0s</span><button type="button" class="kr-tg" data-off="0.2" aria-label="${esc(tr('歌詞延後 0.2 秒'))}">+0.2s</button><button type="button" class="kr-tg kr-cal" aria-pressed="false">${esc(tr('對齊'))}</button></span>
        </div>
        <div class="kr-status" role="status" aria-live="polite"></div>
        <div class="kr-alert" role="alert"></div>
      </div>
      <div class="kr-style" hidden></div>
      <div class="kr-fix" hidden></div>
      <div class="kr-parts" hidden></div>
      <div class="kr-ktv" hidden></div>
      <div class="kr-lyrics"><div class="kr-empty">${esc(tr('先選一首歌開始。'))}</div></div>
      <div class="kr-credit" hidden></div>
      <details class="kr-note"><summary>${esc(tr('關於資料來源'))}</summary>${esc(tr('完整版音樂與 MV 嵌入 YouTube 上的公開影片播放；遊戲版音檔與 MV 從 sekai.best 的公開素材站載入（約 2 分鐘）。歌詞來自 LRCLIB，時間軸是完整版的，遊戲版後段可能對不上，可以用「對齊」再點正在唱的那一句；中文翻譯與羅馬拼音由 AI 產生，可能有誤。'))}<span class="kr-kbd"><br>${esc(tr('快捷鍵：空白鍵播放／暫停，← → 倒退／快轉 5 秒。'))}</span></details>
    </section><div class="kr-scrim"></div></div>`;
  const $ = q => root.querySelector(q);
  /* 還沒選歌時，空的下拉選單與切換鈕都停用（以前三個空 select 和 11 顆切換鈕都按得下去）；舞台中間放「先選一首歌」 */
  const setReady = on => {
    root.querySelectorAll('.kr-opts select, .kr-opts .kr-tg:not(.kr-stb)').forEach(el => { el.disabled = !on; });
    root.querySelector('.kr').classList.toggle('has-song', !!on);
  };
  setReady(false);
  const wrap = $('.kr'), list = $('.kr-list'), q = $('.kr-q'), audio = new Audio(), video = $('.kr-mv');
  audio.preload = 'auto'; audio.crossOrigin = 'anonymous'; audio.__sbOwn = video.__sbOwn = true;   // js/sb-fallback.js 不要自己換網址：音檔、MV 的備援由這裡照順序換
  let SONGS = [], VOC = {}, MVO = new Set(), MVS = new Set(), YTD = {}, opts = [], optI = -1;
  let unit = '', query = '', shown = 80, sortBy = pref.sort || 'new', lvMin = +pref.lvMin || 0, ff = new Set(pref.ff || []), BPMD = null, bpmP = null, rndK = {}, cur = null, vocs = [], cands = [], lyr = { synced: false, lines: [] }, trMap = null, trId = 0;
  let off = 0, active = -1, calib = false, ab = null, srcList = [], closed = false, raf = 0, seeking = false;

  /* ---- 狀態列 ---- */
  /* acts：訊息後面接的處理按鈕（retry 再試一次＝呼叫 again、game 換成遊戲版、voc 打開版本選單、reload 重新整理、report 回報問題）
     回報問題用站上的 [data-report] 委派（js/report.js），點了直接打開回報表單。
     有處理按鈕的是錯誤：放在 .kr-alert，一直留著，直到換歌、換版本、開始播放、按了處理按鈕或 alertOff() */
  let stAgain = null;
  const ACT = {
    retry: () => `<button type="button" class="kr-sact" data-sa="retry">${esc(tr('再試一次'))}</button>`,
    game: () => `<button type="button" class="kr-sact" data-sa="game">${esc(tr('換成遊戲版'))}</button>`,
    voc: () => `<button type="button" class="kr-sact" data-sa="voc">${esc(tr('換演唱版本'))}</button>`,
    reload: () => `<button type="button" class="kr-sact" data-sa="reload">${esc(tr('重新整理'))}</button>`,
    report: () => `<button type="button" class="kr-sact" data-report="karaoke">${FLAG_SVG}${esc(tr('回報問題'))}</button>`,
  };
  const alertOff = () => { const el = $('.kr-alert'); if (el.firstChild) el.innerHTML = ''; stAgain = null; };
  const status = (m, acts, again) => {
    if (!m || !acts || !acts.length) { $('.kr-status').textContent = m || ''; return; }
    stAgain = again || null; $('.kr-status').textContent = '';
    $('.kr-alert').innerHTML = `<span class="kr-st-t">${esc(m)}</span>` + acts.map(a => (ACT[a] ? ACT[a]() : '')).join('');
  };
  const offline = () => typeof navigator.onLine === 'boolean' && !navigator.onLine;
  const applyPref = () => {
    root.querySelectorAll('[data-tg]').forEach(b => { b.classList.toggle('on', !!pref[b.dataset.tg]); b.setAttribute('aria-pressed', pref[b.dataset.tg] ? 'true' : 'false'); });   // 狀態不只靠 .on 的樣式
    $('.kr-sub').classList.toggle('kr-hide', !pref.sub || !lyr.lines.length);
    $('.kr-rate').value = String(pref.rate);
    audio.playbackRate = video.playbackRate = +pref.rate || 1;
    if (P === Y) Y.rate(+pref.rate || 1);
    renderLyrics();
    preSync();
  };

  /* ---- 歌詞樣式（自訂）：存在 pref.ls，套成 .kr 上的 CSS 變數；歌詞框與畫面字幕都吃得到（全螢幕也是） ---- */
  const LS_DEF = { fs: 1, sfs: 1, ord: 'orz', al: 'left', sal: 'center', hi: '', edge: '', font: '', bold: true, lh: 'n', past: 0.5, next: true, sbg: 'grad', sbc: '#000000', sba: 0.6 };
  const HI = [['', ''], ['#ff5c8a', '#ffd84d'], ['#f59e0b', '#ff5c8a'], ['#8b6cff', '#ff5c8a'], ['#1fbf75', '#ffd84d'], ['#3d8bff', '#ffd84d']];
  const SBC = ['#000000', '#1c2340', '#ffffff', '#0b8fa3', '#ff5c8a', '#8b6cff'];   // 字幕底色的快選色
  const FONT = { round: "'Huninn','M PLUS Rounded 1c',system-ui,sans-serif", serif: "'Noto Serif TC','Noto Serif JP','Songti TC','Hiragino Mincho ProN','Yu Mincho',serif" };
  const applyStyle = () => {
    const ls = pref.ls = Object.assign({}, LS_DEF, pref.ls || {}), st = wrap.style;
    const set = (k, v) => { if (v === '' || v == null) st.removeProperty(k); else st.setProperty(k, String(v)); };
    set('--kr-fs', ls.fs !== 1 ? ls.fs : ''); set('--kr-sfs', ls.sfs !== 1 ? ls.sfs : '');
    const ord = /^[orz]{3}$/.test(ls.ord) ? ls.ord : 'orz';
    set('--kr-oo', ord.indexOf('o') + 1); set('--kr-or', ord.indexOf('r') + 1); set('--kr-oz', ord.indexOf('z') + 1);
    set('--kr-al', ls.al === 'center' ? 'center' : ''); set('--kr-ai', ls.al === 'center' ? 'center' : '');
    set('--kr-sal', ls.sal === 'left' ? 'left' : ''); set('--kr-sai', ls.sal === 'left' ? 'flex-start' : '');
    const hi = /^#[0-9a-f]{6}$/i.test(ls.hi) ? ls.hi : '', edge = /^#[0-9a-f]{6}$/i.test(ls.edge) ? ls.edge : (hi ? '#ffd84d' : '');
    set('--kr-hi', hi); set('--kr-edge', edge); set('--kr-shi', hi ? 'color-mix(in oklab,' + hi + ' 62%,#fff)' : ''); set('--kr-sedge', edge);
    set('--kr-ff', FONT[ls.font] || '');
    if (ls.font === 'round' && !document.getElementById('sc-fonts-rounded')) { const l = document.createElement('link'); l.id = 'sc-fonts-rounded'; l.rel = 'stylesheet'; l.href = './css/fonts-rounded.css?v=cdf38a4806'; document.head.appendChild(l); }
    set('--kr-fw', ls.bold ? '' : '500');
    set('--kr-pad', ls.lh === 'c' ? '3px' : ls.lh === 'w' ? '12px' : ''); set('--kr-lh', ls.lh === 'c' ? '1.3' : ls.lh === 'w' ? '1.7' : '');
    set('--kr-past', +ls.past !== 0.5 ? +ls.past : '');
    wrap.classList.toggle('nonext', !ls.next);
    /* 字幕底色：顏色＋透明度轉成 rgba；預設維持原本的下緣漸層 */
    const sbg = ['none', 'bar', 'box'].includes(ls.sbg) ? ls.sbg : 'grad', sbc = /^#[0-9a-f]{6}$/i.test(ls.sbc) ? ls.sbc : '#000000';
    const sba = Math.min(1, Math.max(0.1, +ls.sba || 0.6)), rgb = [1, 3, 5].map(i => parseInt(sbc.slice(i, i + 2), 16));
    ['none', 'bar', 'box'].forEach(k => wrap.classList.toggle('sb-' + k, sbg === k));
    wrap.classList.toggle('sb-l', ls.sal === 'left');
    wrap.classList.toggle('sb-light', (sbg === 'bar' || sbg === 'box') && sba >= 0.5 && (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255 > 0.62);
    set('--kr-sbc', sbg === 'bar' || sbg === 'box' ? 'rgba(' + rgb.join(',') + ',' + sba + ')' : '');
  };
  const renderStyle = () => {
    const ls = pref.ls, P0 = $('.kr-style');
    const chip = (k, v, label) => `<button type="button" class="kr-tg${String(ls[k]) === String(v) ? ' on' : ''}" data-ls="${k}" data-v="${esc(String(v))}">${esc(label)}</button>`;
    const sz = k => chip(k, 0.85, tr('小')) + chip(k, 1, tr('標準')) + chip(k, 1.2, tr('大')) + chip(k, 1.45, tr('特大'));
    const custom = ls.hi && !HI.some(h => h[0] === ls.hi);
    P0.innerHTML = `<div class="row"><b>${esc(tr('歌詞字級'))}</b>${sz('fs')}</div>
      <div class="row"><b>${esc(tr('字幕字級'))}</b>${sz('sfs')}</div>
      <div class="row"><b>${esc(tr('排列順序'))}</b>${chip('ord', 'orz', tr('原文 · 拼音 · 翻譯'))}${chip('ord', 'ozr', tr('原文 · 翻譯 · 拼音'))}${chip('ord', 'roz', tr('拼音 · 原文 · 翻譯'))}${chip('ord', 'zor', tr('翻譯 · 原文 · 拼音'))}</div>
      <div class="row"><b>${esc(tr('對齊'))}</b>${chip('al', 'left', tr('歌詞靠左'))}${chip('al', 'center', tr('歌詞置中'))}${chip('sal', 'center', tr('字幕置中'))}${chip('sal', 'left', tr('字幕靠左'))}</div>
      <div class="row"><b>${esc(tr('光標顏色'))}</b>${HI.map(([c, e]) => `<button type="button" class="kr-sw${(ls.hi || '') === c ? ' on' : ''}" data-hi="${c}" data-edge="${e}" title="${esc(c ? c : tr('預設'))}" style="background:${c || 'var(--accent-solid,#0b8fa3)'}"></button>`).join('')}<label style="display:flex;align-items:center;gap:4px">${esc(tr('自訂'))} <input type="color" class="kr-hic" value="${custom ? ls.hi : '#ff5c8a'}"></label></div>
      <div class="row"><b>${esc(tr('字體'))}</b>${chip('font', '', tr('預設'))}${chip('font', 'round', tr('圓體'))}${chip('font', 'serif', tr('明體'))}<button type="button" class="kr-tg${ls.bold ? ' on' : ''}" data-ls="bold" data-t="1">${esc(tr('粗體'))}</button></div>
      <div class="row"><b>${esc(tr('行距'))}</b>${chip('lh', 'c', tr('緊密'))}${chip('lh', 'n', tr('標準'))}${chip('lh', 'w', tr('寬鬆'))}</div>
      <div class="row"><b>${esc(tr('唱過的句子'))}</b>${chip('past', 1, tr('照常'))}${chip('past', 0.5, tr('淡化'))}${chip('past', 0.25, tr('更淡'))}<button type="button" class="kr-tg${ls.next ? ' on' : ''}" data-ls="next" data-t="1">${esc(tr('字幕顯示下一句'))}</button></div>
      <div class="row"><b>${esc(tr('字幕底色'))}</b>${chip('sbg', 'grad', tr('預設漸層'))}${chip('sbg', 'box', tr('字卡'))}${chip('sbg', 'bar', tr('整條色帶'))}${chip('sbg', 'none', tr('不要底色'))}</div>
      ${ls.sbg === 'box' || ls.sbg === 'bar' ? `<div class="row"><b>${esc(tr('底色'))}</b>${SBC.map(c => `<button type="button" class="kr-sw${ls.sbc === c ? ' on' : ''}" data-sbc="${c}" title="${c}" style="background:${c}"></button>`).join('')}<label style="display:flex;align-items:center;gap:4px">${esc(tr('自訂'))} <input type="color" class="kr-sbc-in" value="${esc(ls.sbc || '#000000')}"></label>${chip('sba', 0.35, tr('淡'))}${chip('sba', 0.6, tr('適中'))}${chip('sba', 0.85, tr('深'))}${chip('sba', 1, tr('不透明'))}</div>` : ''}
      <div class="row"><button type="button" class="kr-tg" data-lsreset="1">${esc(tr('恢復預設'))}</button></div>`;
  };
  $('.kr-style').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const ls = pref.ls;
    if (b.dataset.lsreset) pref.ls = Object.assign({}, LS_DEF);
    else if (b.dataset.hi != null) { ls.hi = b.dataset.hi; ls.edge = b.dataset.edge; }
    else if (b.dataset.sbc) ls.sbc = b.dataset.sbc;
    else if (b.dataset.t) ls[b.dataset.ls] = !ls[b.dataset.ls];
    else if (b.dataset.ls) { const k = b.dataset.ls, v = b.dataset.v; ls[k] = ['fs', 'sfs', 'past', 'sba'].includes(k) ? +v : v; }
    else return;
    savePref(); applyStyle(); renderStyle();
  });
  $('.kr-style').addEventListener('input', e => {
    if (e.target.classList.contains('kr-sbc-in')) { pref.ls.sbc = e.target.value; savePref(); applyStyle(); root.querySelectorAll('[data-sbc]').forEach(x => x.classList.remove('on')); return; }
    if (!e.target.classList.contains('kr-hic')) return;
    pref.ls.hi = e.target.value; pref.ls.edge = '#ffd84d'; savePref(); applyStyle();
    root.querySelectorAll('.kr-sw').forEach(x => x.classList.remove('on'));
  });
  $('.kr-stb').addEventListener('click', () => {
    const P0 = $('.kr-style'), open = P0.hidden;
    if (open) renderStyle();
    P0.hidden = !open; $('.kr-stb').classList.toggle('on', open); $('.kr-stb').setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  /* ---- 選歌清單 ---- */
  /* AI 已經聽過的歌（遊戲版音檔名、完整版影片 id → 歌曲 id），打開就是秒出歌詞 */
  const ASRD = new Map();   // 歌曲 id → { g: 遊戲版有, y: 完整版有 }
  const asrMark = (id, k) => { if (!id) return; const o = ASRD.get(id) || {}; o[k] = 1; ASRD.set(id, o); };
  const songOfAbn = abn => { for (const id in VOC) if ((VOC[id] || []).some(v => v[0] === abn)) return +id; return 0; };
  const songOfVid = vid => { for (const id in YTD) { const y = YTD[id] || {}; if ((y.m && y.m[0] === vid) || Object.values(y.v || {}).some(e => e[0] === vid)) return +id; } return 0; };
  const renderUnits = () => {
    $('.kr-units').innerHTML = UNITS.map(([v, n]) => `<button type="button" class="kr-chip${v === unit ? ' on' : ''}" data-u="${v}">${v ? `<img src="/img/unit/${v}.webp" alt="" width="16" height="16" loading="lazy">` : ''}${esc(v ? n : tr(n))}</button>`).join('');   // 團體膠囊加團徽（跟歌曲清單同一套）
  };
  renderUnits();
  const jacket = s => s.jkt ? ctx.asset + '/thumbnail/music_jacket/' + s.jkt + '.webp' : '';
  /* 每首最多兩個標籤；大多數的歌都有 AI 歌詞，只標少數還沒有的（清單載到之後才知道） */
  const flags = s => {
    const v = VOC[s.id] || [], y = YTD[s.id], t = [];
    if (ASRD.size && !ASRD.has(s.id)) t.push(tr('無 AI 歌詞'));
    if (y) t.push(tr('完整版'));
    if (MVO.has(s.id) || MVS.has(s.id) || (y && y.m)) t.push('MV');
    if (v.some(x => x[1] === 'i')) t.push(tr('伴奏'));
    return t.length ? '<em>' + t.slice(0, 2).map(x => '<i class="kr-tag" style="font-style:normal">' + esc(x) + '</i>').join('') + '</em>' : '';
  };
  /* 搜尋也比對中文譯名、英文名、暱稱與羅馬拼音（js/songsearch.js，第一次打字才載；別名資料載好再重畫一次）。模組還沒到就照舊只比曲名與作曲者 */
  let SS = null, ssP = null;
  const ssLoad = () => {
    if (!ssP) ssP = import(new URL('/js/songsearch.js?v=860456b68e', location.origin).href).then(m => { SS = m; if (!closed && query.trim()) renderList(); }).catch(() => { ssP = null; });
    return ssP;
  };
  const lvOf = (s, d) => (s.lv && s.lv[d]) || 0;
  let SUNG = null;
  const sungSet = () => { if (SUNG) return SUNG; SUNG = new Set(); try { Object.keys(JSON.parse(localStorage.getItem('sekai-ktv-best') || '{}') || {}).forEach(k => { const n = parseInt(k, 10); if (n) SUNG.add(n); }); } catch (e) {} return SUNG; };
  const passF = s => {
    if (lvMin && lvOf(s, 'master') < lvMin) return false;
    for (const f of ff) {
      const v = VOC[s.id] || [], y = YTD[s.id];
      if (f === 'full' && !y) return false;
      if (f === 'mv' && !(MVO.has(s.id) || MVS.has(s.id) || (y && y.m))) return false;
      if (f === 'inst' && !v.some(x => x[1] === 'i')) return false;
      if (f === 'asr' && !ASRD.has(s.id)) return false;
      if (f === 'app' && !lvOf(s, 'append')) return false;
      if (f === 'jp' && !s.jp) return false;
      if (f === 'av' && !v.some(x => x[1] === 'a')) return false;
      if (f === 'sung' && !sungSet().has(s.id)) return false;
    }
    return true;
  };
  const needBpm = () => /^(bpm|len)/.test(sortBy);
  const loadBpm = () => { if (!bpmP) bpmP = import(ctx.scData('song-bpm.js')).then(m => { BPMD = m.SONG_BPM || {}; if (!closed) renderList(); }).catch(() => { BPMD = {}; }); return bpmP; };
  const coll = (() => { try { return new Intl.Collator('ja'); } catch (e) { return { compare: (a, b) => (a > b) - (a < b) }; } })();
  const sortRows = rows => {
    const by = sortBy, bp = (s, i) => { const b = BPMD && BPMD[s.id]; return b ? +b[i] || 0 : 0; };
    if (needBpm() && !BPMD) loadBpm();
    const f = {
      old: (a, b) => (a.published || 0) - (b.published || 0),
      title: (a, b) => coll.compare(a.title, b.title),
      comp: (a, b) => coll.compare(a.composer || '', b.composer || '') || coll.compare(a.title, b.title),
      lvd: (a, b) => lvOf(b, 'master') - lvOf(a, 'master'), lva: (a, b) => lvOf(a, 'master') - lvOf(b, 'master'),
      apd: (a, b) => lvOf(b, 'append') - lvOf(a, 'append'),
      bpmd: (a, b) => bp(b, 0) - bp(a, 0), bpma: (a, b) => (bp(a, 0) || 1e9) - (bp(b, 0) || 1e9),
      lend: (a, b) => bp(b, 3) - bp(a, 3), lena: (a, b) => (bp(a, 3) || 1e9) - (bp(b, 3) || 1e9),
      rnd: (a, b) => (rndK[a.id] || (rndK[a.id] = Math.random())) - (rndK[b.id] || (rndK[b.id] = Math.random())),
    }[by];
    return f ? rows.slice().sort((a, b) => f(a, b) || (b.published || 0) - (a.published || 0)) : rows;
  };
  const renderList = () => {
    const qq = query.trim().toLowerCase();
    if (qq && !SS) ssLoad();
    if (qq && SS && !SS.loaded()) SS.ready().then(r => { if (r && !closed && query.trim()) renderList(); });
    const sq = qq && SS ? SS.query(query) : null;
    let rows = SONGS.filter(s => (!unit || (s.units || []).includes(unit)) && (!qq || (sq ? SS.hit(s.id, s.title + ' ' + (s.composer || ''), sq) : (s.title + ' ' + (s.composer || '')).toLowerCase().includes(qq))) && passF(s));
    rows = sortRows(rows);
    const cn = $('.kr-cnt'); if (cn) cn.textContent = rows.length + ' ' + tr('首');
    list.innerHTML = rows.slice(0, shown).map(s => `<button type="button" class="kr-song${cur && cur.id === s.id ? ' on' : ''}" data-id="${s.id}" role="option">${jacket(s) ? `<img src="${esc(jacket(s))}" alt="" width="48" height="48" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : NOTE_PH}<div style="flex:1;min-width:0"><b>${esc(s.title)}</b><div class="m"><span>${esc(s.composer || '')}</span>${flags(s)}</div></div></button>`).join('')
      // 寫清楚這次多載幾首、還剩幾首（以前「再顯示更多（679）」像是一次載 679 首）
      + (rows.length > shown ? `<button type="button" class="kr-more">${esc(tr('再顯示'))} ${Math.min(120, rows.length - shown)} ${esc(tr('首'))}（${esc(tr('還有'))} ${rows.length - shown} ${esc(tr('首'))}）</button>` : '')
      + (!rows.length ? `<div class="kr-empty">${esc(tr('沒有符合的歌曲'))}${query.trim() || unit || lvMin || ff.size ? `<br><button type="button" class="kr-sact" data-clr="all">${esc(tr('清除搜尋與篩選'))}</button>` : ''}</div>` : '');
    /* 篩選鈕：顯示已選幾項（會存進設定，下次打開仍套用，所以收起來時也要看得到） */
    const n = ff.size + (lvMin ? 1 : 0), fb = $('.kr-fbtn');
    fb.firstElementChild.textContent = tr('篩選') + (n ? ' ' + n : ''); fb.classList.toggle('on', !!n);
    $('.kr-fbox [data-clr]').hidden = !n; $('.kr-qx').hidden = !query;
  };
  q.addEventListener('input', () => { query = q.value; shown = 80; renderList(); });
  const clearQ = () => { q.value = query = ''; shown = 80; renderList(); };
  const clearF = all => {
    lvMin = 0; ff.clear(); $('.kr-lvf').value = '0'; root.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', 'false')); keepF();
    if (all) { unit = ''; renderUnits(); clearQ(); } else { shown = 80; renderList(); }
  };
  $('.kr-qx').addEventListener('click', () => { clearQ(); try { q.focus(); } catch (e) {} });
  $('.kr-pick').addEventListener('click', e => { const b = e.target.closest('[data-clr]'); if (b) clearF(b.dataset.clr === 'all'); });
  $('.kr-fbtn').addEventListener('click', () => { const x = $('.kr-fbox'); x.hidden = !x.hidden; $('.kr-fbtn').setAttribute('aria-expanded', x.hidden ? 'false' : 'true'); });
  /* 電腦：團體列是單列橫捲，滑鼠滾輪也能捲 */
  $('.kr-units').addEventListener('wheel', e => { const el = $('.kr-units'); if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; e.preventDefault(); el.scrollLeft += e.deltaY; }, { passive: false });
  const keepF = () => { pref.sort = sortBy; pref.lvMin = lvMin; pref.ff = [...ff]; savePref(); };
  $('.kr-sort').value = sortBy; $('.kr-lvf').value = String(lvMin);
  root.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', ff.has(b.dataset.f) ? 'true' : 'false'));
  $('.kr-sort').addEventListener('change', e => { sortBy = e.target.value; if (sortBy === 'rnd') rndK = {}; shown = 80; keepF(); renderList(); list.scrollTop = 0; });
  $('.kr-lvf').addEventListener('change', e => { lvMin = +e.target.value || 0; shown = 80; keepF(); renderList(); });
  $('.kr-ff').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; const k = b.dataset.f; ff.has(k) ? ff.delete(k) : ff.add(k);
    b.setAttribute('aria-pressed', ff.has(k) ? 'true' : 'false'); shown = 80; keepF(); renderList(); });
  // 手機：收起時是一列「目前這首＋換一首」，打開是從底部滑出的選歌面板（背景鎖住不捲）；選好歌就收起
  const mobile = () => matchMedia('(max-width:860px)').matches;
  const fold = on => {
    $('.kr-pick').classList.toggle('fold', on);
    const sheet = !on && mobile();
    wrap.classList.toggle('picking', sheet);
    try { document.documentElement.style.overflow = sheet ? 'hidden' : ''; document.documentElement.classList.toggle('kr-picking', sheet); } catch (e) {}
    const f = $('.kr-fold');
    f.innerHTML = cur
      ? `<img src="${esc(jacket(cur))}" alt="" referrerpolicy="no-referrer"><span class="t"><b>${esc(cur.title)}</b><span>${esc(cur.composer || '')}</span></span><em>${esc(tr('換一首'))}</em>`
      : `<span class="t"><b>${esc(tr('選一首歌開始'))}</b><span>${esc(tr('搜尋歌名、作曲者或依團體篩選'))}</span></span><em>${esc(tr('選歌'))}</em>`;
  };
  $('.kr-fold').addEventListener('click', () => fold(false));
  $('.kr-start').addEventListener('click', () => { if (mobile()) fold(false); else { try { q.focus(); } catch (e) {} } });
  $('.kr-x').addEventListener('click', () => fold(true));
  $('.kr-scrim').addEventListener('click', () => fold(true));
  $('.kr-units').addEventListener('click', e => { const b = e.target.closest('[data-u]'); if (!b) return; unit = b.dataset.u; shown = 80;
    root.querySelectorAll('[data-u]').forEach(x => x.classList.toggle('on', x === b)); renderList(); });
  list.addEventListener('click', e => {
    if (e.target.closest('.kr-more')) { shown += 120; renderList(); return; }
    const b = e.target.closest('[data-id]'); if (b) { select(+b.dataset.id, true); fold(true); if (mobile() && query) clearQ(); revealLyrics(false); }
  });

  /* ---- 音檔：sekai.best 日服 → 鏡像日服 → sekai.best 台服 → 鏡像台服 ---- */
  const audioCands = abn => {
    const p = 'music/long/' + abn + '/' + abn + '.mp3';
    const l = [SB + 'sekai-jp-assets/' + p, MR + 'sekai-jp-assets/' + p, SB + 'sekai-tc-assets/' + p, MR + 'sekai-tw-assets/' + p];
    const r = IOS ? [l[1], l[3], l[0], l[2]] : l;   // iPhone／iPad 先走鏡像（Safari 載音檔會帶本站網址，sekai.best 回 403）
    let own = ''; try { own = (window.sbFallback && window.sbFallback.localAudio && window.sbFallback.localAudio(abn)) || ''; } catch (e) {}
    return own ? [own].concat(r) : r;   // 素材站沒有、本站自存的音檔（js/sb-fallback.js 的 LOCAL_AUDIO）先試
  };
  audio.addEventListener('error', () => {
    if (!audio.error || audio.error.code === 1 || closed) return;
    const n = srcList.shift();
    if (n) { const play = !audio.paused || audio._want; audio.src = n; if (play) audio.play().catch(() => {}); }
    else audioFail(audio.error.code, audio.currentSrc || audio.src);
  });
  /* 四個來源都失敗：照真正原因說（斷網／素材站沒有這個檔／解碼失敗／連線問題），並給換版本、再試一次、回報問題 */
  const audioRetry = () => { if (optI < 0 || closed) return; effK = ''; useOpt(optI, true, true, true); };
  const audioFail = async (code, url) => {
    if (offline()) { status(tr('網路好像斷了，音檔載不到：連上網路後按「再試一次」'), ['retry'], audioRetry); return; }
    if (code === 3) { status(tr('這個版本的音檔解碼失敗（檔案可能損毀，或這個瀏覽器不支援）：換一個演唱版本，或改用別的瀏覽器'), ['voc', 'report']); return; }
    let miss = false;   // 確認素材站是不是真的沒有這個檔（404）；連不上就當成網路問題
    try { const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 6000); const r = await fetch(url, { method: 'HEAD', signal: ctl.signal, referrerPolicy: 'no-referrer' }); clearTimeout(tm); miss = r.status === 404 || r.status === 403 || r.status === 410; } catch (e) {}
    if (closed || P !== G) return;
    if (miss) status(tr('素材站找不到這個版本的音檔（可能還沒上架或已移除）：換一個演唱版本試試'), ['voc', 'report']);
    else status(tr('音檔載不到（網路不穩或素材站暫時連不上）：等一下再試，或換一個演唱版本'), ['retry', 'voc', 'report'], audioRetry);
  };
  const loadAudio = (abn, t, play) => {
    const playing = play != null ? play : !audio.paused;
    srcList = audioCands(abn); audio.src = srcList.shift();
    audio._want = playing;
    if (t) audio.addEventListener('loadedmetadata', () => { try { audio.currentTime = t; } catch (e) {} }, { once: true });
    if (playing) audio.play().catch(() => {});
    $('.kr-play').disabled = false;
  };

  /* ---- 兩種播放器同一個介面：G 遊戲版 <audio>、Y YouTube ---- */
  const G = { t: () => audio.currentTime || 0, d: () => audio.duration || 0, paused: () => audio.paused, play: () => audio.play(), pause: () => audio.pause(),
    seek: t => { audio.currentTime = t; }, rate: r => { audio.playbackRate = video.playbackRate = r; } };
  let yt = null, ytOk = false, ytWant = null, ytTok = 0, ytPoll = 0, ytQ = [], ytHost = 'https://www.youtube.com', ytAltTried = '';
  const ytSt = () => (yt && ytOk && yt.getPlayerState ? yt.getPlayerState() : -1);
  const Y = { t: () => (ytOk && yt.getCurrentTime() || 0), d: () => (ytOk && yt.getDuration() || 0), paused: () => { const x = ytSt(); return x !== 1 && x !== 3; },
    play: () => { if (ytOk) yt.playVideo(); return Promise.resolve(); }, pause: () => { if (ytOk) yt.pauseVideo(); },
    seek: t => { if (ytOk) { yt.seekTo(t, true); setTimeout(() => tick(true), 120); } }, rate: r => { if (ytOk) try { yt.setPlaybackRate(r); } catch (e) {} } };
  let P = G;
  // YouTube IFrame API 只載一次（全站共用一個 promise）
  const ytApi = () => (window.YT && window.YT.Player) ? Promise.resolve(window.YT) : (window.__krYT || (window.__krYT = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) try { prev(); } catch (e) {} res(window.YT); };
    const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; sc.async = true;
    sc.onerror = () => { window.__krYT = null; rej(new Error('yt api')); }; document.head.appendChild(sc);
    setTimeout(() => { if (!(window.YT && window.YT.Player)) { window.__krYT = null; rej(new Error('yt timeout')); } }, 15000);
  })));
  const ytState = x => {
    if (P !== Y || closed) return;
    if (x === 1) { alertOff(); $('.kr-play').textContent = '❚❚'; if (ctx.onPlay) ctx.onPlay(); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
    else if (x === 2 || x === 0 || x === 5) { $('.kr-play').textContent = '▶︎'; tick(true); }
  };
  // 影片不能嵌入（101／150）、找不到（100）：先換同一個版本的其他上傳，再換下一個完整版，都不行才換遊戲版
  let ytRetry = '';
  const ytFail = code => {
    if (P !== Y || closed) return;
    const w = ytWant || {};
    // 錯誤回報：錯誤碼＋影片 id 送進站內統計（後台「流量與錯誤」看得到），找出到底是哪部、哪種錯
    try { if (ctx.tele) ctx.tele('yt-embed ' + (code == null ? 'api' : code) + ' ' + (w.vid || '') + ' ' + ytHost.replace('https://www.', '')); } catch (e) {}
    // 「不能嵌入」類（101／150／152／153）：先換另一個 YouTube 網域、重建播放器再試同一部
    if ([101, 150, 152, 153].includes(code) && ytAltTried !== w.vid) {
      ytAltTried = w.vid; ytHost = ytHost.includes('nocookie') ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com';
      try { yt && yt.destroy(); } catch (e) {} yt = null; ytOk = false;
      loadYt(w.vid, w.play, w.at); return;
    }
    // 2（參數）／5（播放器暫時錯誤）不是「不能嵌入」：同一部再試一次
    if ((code === 2 || code === 5) && ytRetry !== w.vid) { ytRetry = w.vid; setTimeout(() => { if (P === Y && !closed) loadYt(w.vid, w.play, w.at); }, 800); return; }
    if (ytQ.length) { loadYt(ytQ.shift(), w.play, w.at); return; }
    const nx = opts.findIndex((o, j) => j > optI && o.k === 'y');
    if (nx >= 0 && !pref.novoc) { status(tr('這部影片不能在站內播放，換下一個完整版') + '（' + (code == null ? 'API' : code) + '）'); $('.kr-voc').value = String(nx); useOpt(nx, w.play, true); return; }
    const g = opts.findIndex(o => o.k === 'g');
    if (g >= 0) { $('.kr-voc').value = String(g); effK = ''; useOpt(g, !!(ytWant && ytWant.play), true); }
    status(ytWhy(code) + (g >= 0 ? tr('，先換成遊戲版') : tr('，這首也沒有遊戲版音檔可以替代')) + '（' + (code == null ? 'API' : code) + '）', ['report']);
  };
  /* YouTube 錯誤碼 → 原因：API 沒載到多半是網路或擋廣告外掛攔下；100 影片被移除或設成私人；101／150 上傳者不允許嵌入 */
  const ytWhy = code => code == null ? tr('YouTube 播放器載不到（網路擋住，或被擋廣告外掛攔下）')
    : code === 100 ? tr('這部 YouTube 影片已被移除或設成私人')
    : [101, 150, 152, 153].includes(code) ? tr('這部 YouTube 影片不允許在其他網站播放')
    : tr('這部 YouTube 影片暫時不能在站內播放');
  const loadYt = async (vid, play, at) => {
    const tok = ++ytTok; ytWant = { vid, play, at: at || 0 };
    let api; try { api = await ytApi(); } catch (e) { if (tok === ytTok) ytFail(); return; }
    if (tok !== ytTok || closed || P !== Y) return;
    const q = { videoId: vid, startSeconds: at || 0 };
    if (yt) { if (ytOk) { play ? yt.loadVideoById(q) : yt.cueVideoById(q); Y.rate(+pref.rate || 1); } return; }
    /* iframe 自己建，載入「之前」就設好 referrerpolicy：app.html 全站是 <meta name="referrer" content="no-referrer">（素材站防盜連），
       YouTube 現在嵌入一定要看得到來源網站，沒帶 Referer 就是「播放器設定錯誤」（152／153）。iframe 上的 referrerpolicy 只影響這個 iframe，
       全站其他請求照樣不帶 Referer。用一般的 www.youtube.com，origin／widget_referrer 帶本站網址。 */
    const qs = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', iv_load_policy: '3', cc_load_policy: '0', fs: '0',
      autoplay: play ? '1' : '0', start: String(Math.floor(at || 0)), origin: location.origin, widget_referrer: location.href });
    const f = document.createElement('iframe');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture; fullscreen; web-share');
    f.setAttribute('allowfullscreen', ''); f.setAttribute('frameborder', '0'); f.title = 'YouTube';
    f.src = ytHost + '/embed/' + encodeURIComponent(vid) + '?' + qs.toString();
    $('.kr-yt').innerHTML = ''; $('.kr-yt').appendChild(f);
    yt = new api.Player(f, {
      events: {
        onReady: () => { ytOk = true; if (closed) return;
          const w = ytWant; if (w && w.vid !== vid) { const q2 = { videoId: w.vid, startSeconds: w.at || 0 }; w.play ? yt.loadVideoById(q2) : yt.cueVideoById(q2); } else if (w && w.play) yt.playVideo(); Y.rate(+pref.rate || 1); tick(true); },
        onStateChange: e => ytState(e.data),
        onError: e => ytFail(e && e.data),
      } });
  };
  const stage = mode => {
    $('.kr-stage').classList.toggle('yt', mode === 'yt'); $('.kr-yt').classList.toggle('kr-hide', mode !== 'yt'); $('.kr-mvl').classList.toggle('kr-hide', mode === 'yt');
    if (mode === 'yt') { video.classList.add('kr-hide'); try { video.pause(); } catch (e) {} $('.kr-jk').classList.add('kr-hide'); $('.kr-bg').classList.add('kr-hide'); }
    else showMv($('.kr-mvsel').value || 'none');
  };
  /* 版本：完整版（YouTube）在前、遊戲版在後；keep＝換版本時保留目前秒數（只有遊戲版之間） */
  /* 去人聲模式：選的版本 → 實際播的來源
     完整版：有完整版伴奏影片（YT.i）就播它；沒有就換遊戲版（官方伴奏 > 即時消除人聲）
     遊戲版：這首有官方伴奏（Inst.）就換過去；沒有就在原本的音檔上即時消除中央人聲（Web Audio） */
  /* 唱歌評分要比對原曲主唱：實際要播的是伴奏（官方伴奏，或自己選了 Inst.）時，評分期間改播有人聲的版本＋即時去人聲（聽起來一樣是伴奏） */
  const effOpt = o => {
    const e = effOpt0(o);
    if (ktvOn && e && e.k === 'g' && e.v && e.v[1] === 'i') {
      const g = opts.find(x => x.k === 'g' && x.v[1] === 's') || opts.find(x => x.k === 'g' && x.v[1] !== 'i');
      if (g) return Object.assign({}, g, { how: 'dsp', kv: 1 });
    }
    return e;
  };
  const effOpt0 = o => {
    if (!pref.novoc || !o) return o;
    const gi = opts.find(x => x.k === 'g' && x.v[1] === 'i');
    if (o.k === 'y') {
      const yi = cur && (YTD[cur.id] || {}).i;
      if (yi) return { k: 'y', vid: yi[0], len: yi[1], alts: yi.slice(2), how: 'yi' };
      if (gi) return Object.assign({}, gi, { how: 'gi', fb: 1 });
      const g = opts.find(x => x.k === 'g' && x.v[1] === 's') || opts.find(x => x.k === 'g');
      return g ? Object.assign({}, g, { how: 'dsp', fb: 1 }) : o;
    }
    if (o.v && o.v[1] === 'i') return Object.assign({}, o, { how: 'gi' });
    return gi ? Object.assign({}, gi, { how: 'gi' }) : Object.assign({}, o, { how: 'dsp' });
  };
  const NV_MSG = { yi: '完整版伴奏', gi: '官方伴奏', dsp: '即時消除' };
  const NV_TIP = { yi: '去人聲：播完整版的官方伴奏', gi: '去人聲：遊戲裡的官方伴奏（Inst.）', dsp: '去人聲：這首沒有官方伴奏，即時消除中央的人聲（效果依歌曲而定）' };
  let effK = '';
  const useOpt = (i, play, quiet, keepT) => {
    const o = opts[i]; if (!o) return; optI = i; alertOff();
    const e = effOpt(o), prevG = P === G, t0 = P.t();
    const key = e.k === 'y' ? 'y:' + e.vid : 'g:' + e.abn, sameLen = keepT && ((prevG && e.k === 'g') || (!prevG && e.k === 'y'));
    if (e.k === 'y') {
      if (prevG) audio.pause();
      dsp(false);
      P = Y; stage('yt'); $('.kr-play').disabled = false;
      if (key !== effK) { ytQ = (e.alts || []).slice(); loadYt(e.vid, play, sameLen ? t0 : 0); }
      clearInterval(ytPoll); ytPoll = setInterval(() => { if (P === Y && !closed && Y.paused()) tick(false); }, 500);   // 暫停時在 YouTube 控制列上拖進度也要更新歌詞
    } else {
      if (!prevG) { Y.pause(); ytTok++; clearInterval(ytPoll); }
      P = G; stage('game');
      if (key !== effK || !audio.src) loadAudio(e.abn, sameLen || (prevG && !quiet && !keepT) ? t0 : 0, play);
      dsp(e.how === 'dsp');
    }
    effK = key; ktvMapped = !!e.kv;
    if (ktvOn && P === Y && ktv) ktv.stop('auto');   // 換成 YouTube 版：評分做不下去，先結算
    ktvBtn();
    if (e.kv) status(tr('評分要比對原曲人聲：先改播有人聲的版本，並即時消除人聲'));
    partsSync();
    // AI 歌詞跟著來源換：完整版辨識那部影片、遊戲版辨識遊戲音檔（各自快取，換過一次之後就是秒開）；LRCLIB 歌詞：遊戲版自動對齊、完整版還原
    if (lyr.asr) { const sc = asrSrc(); if (sc && sc.key !== lyr.asr) useAsr(true); }
    else if (e.k === 'y') unAlign();
    else autoAlign();
    if (!quiet) { pref.full = o.k === 'y'; pref.av = o.k === 'g' && o.v && o.v[1] === 'a' ? ((o.v[3] || [])[0] || -1) : 0; savePref(); }   // 選了 Another Vocal 就記住是誰唱的，下一首優先挑他
    nvBtn(pref.novoc && e.how);
    if (pref.novoc && e.fb) status(tr('這首沒有完整版伴奏，去人聲時先改播遊戲版'));
    tick(true);
  };

  /* ---- 音訊圖（Web Audio）：一個 <audio> 只能 createMediaElementSource 一次，去人聲與唱歌評分共用同一個 source ----
     source ─┬─ dry（原音，增益 1／0）──────────────┐
             ├─ wet（增益 0／1）→ 去人聲濾波 → out ─┴→ 喇叭
             └─ tap → （唱歌評分 js/ktvscore.js 自己接分析節點，不接喇叭）
     去人聲只切 dry／wet 的增益，評分只動 tap 後面，兩邊互不影響播放輸出。第一次要用到才建（建了之後音樂改走 Web Audio 出聲）。
     即時消除人聲：人聲多半在正中間（左右聲道一樣），L−R 把它消掉；低音（也在中間）另外用低通濾波留下來；
     左＝L−R＋低音、右＝R−L＋低音，保留一點立體感；最後再壓掉高頻的嘶嘶雜音。音檔要能跨網域讀（sekai.best、pjsk.moe 都有開 CORS）。 */
  let ac = null, acSrc = null, acDry = null, acWet = null, acTap = null, dspOn = false;
  const ensureGraph = () => {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
      try {
        try { ac = IOS ? new AC({ latencyHint: 'playback' }) : new AC(); } catch (e) { ac = new AC(); }   // iPhone／iPad：用比較大的輸出緩衝，忙的時候比較不會斷音
        acSrc = ac.createMediaElementSource(audio);
        const sp = ac.createChannelSplitter(2), mg = ac.createChannelMerger(2), g = (v) => { const n = ac.createGain(); n.gain.value = v; return n; };
        const lp = (f) => { const n = ac.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; n.Q.value = 0.7; return n; };
        const Lp = g(1), Ln = g(-1), Rp = g(1), Rn = g(-1), mid = g(0.5), b1 = lp(160), b2 = lp(160), out = g(1.35), sumL = g(1), sumR = g(1);
        sp.connect(Lp, 0); sp.connect(Ln, 0); sp.connect(Rp, 1); sp.connect(Rn, 1); sp.connect(mid, 0); sp.connect(mid, 1);
        Lp.connect(sumL); Rn.connect(sumL); Rp.connect(sumR); Ln.connect(sumR);
        mid.connect(b1); b1.connect(b2); b2.connect(sumL); b2.connect(sumR);
        // 降噪：L−R 會把殘響、齒音和壓縮雜訊留在高頻（嘶嘶聲）→ 5 kHz 以上先壓 6 dB，再用兩段 8 kHz 低通把更高的雜音切掉
        const deHiss = n => { const hs = ac.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 5000; hs.gain.value = -6;
          const a = lp(8000), b = lp(8000); n.connect(hs); hs.connect(a); a.connect(b); return b; };
        deHiss(sumL).connect(mg, 0, 0); deHiss(sumR).connect(mg, 0, 1); mg.connect(out); out.connect(ac.destination);
        acDry = g(1); acWet = g(0); acTap = g(1);
        acSrc.connect(acDry); acDry.connect(ac.destination); acSrc.connect(acWet); acWet.connect(sp); acSrc.connect(acTap);
      } catch (e) { try { if (ac) ac.close(); } catch (er) {} ac = null; return null; }
    }
    if (ac.state !== 'running') ac.resume().catch(() => {});   // iPhone：要在點擊裡 resume 才會出聲
    return ac;
  };
  const dsp = on => {
    if (on === dspOn && (!on || ac)) return;
    if (on && !ensureGraph()) { status(tr('這個瀏覽器不支援即時去人聲（需要 Web Audio）：請改用最新版的 Safari、Chrome、Edge 或 Firefox')); return; }
    if (!ac) return;
    acDry.gain.value = on ? 0 : 1; acWet.gain.value = on ? 1 : 0; dspOn = on;
  };

  /* ---- 唱歌評分（js/ktvscore.js，按了才載）：只有遊戲版音源能評（YouTube 是 iframe，拿不到音訊）。
     麥克風與 AudioContext.resume 都在點擊當下做（iPhone 一定要在使用者操作裡）；評分模組接在 ensureGraph 的 tap 後面。 ---- */
  /* ---- 對唱分部（js/krparts.js）：這個演唱版本有 2 位以上歌手、而且有歌詞時才載入；只有一位就不顯示 ----
     歌手清單：AI 歌詞是哪個遊戲音檔辨識的，就用那個版本的角色（播伴奏時歌詞來自人聲版）；其他情況用目前選的版本。 */
  /* ---- Sekaipedia 歌詞（data/sp-index.js 索引＋data/sp-lyrics/<歌曲 id>.json，打開那首才載；js/krsp.js 用 AI 時間軸對齊） ----
     AI 歌詞（或使用者修正過的歌詞）載好之後才對：有 Sekaipedia 資料就換成人工校對的原文＋羅馬拼音＋英譯＋分部，
     時間借 AI 的；對不上的句子保留 AI 的。使用者修正過（自己的修正或公開的修正）就不改字，只貼分部／拼音／英譯。 */
  let spIdx = null, spMod = null, spIdxV = null;
  const spCache = new Map();
  const spIndex = () => spIdx || (spIdx = import(ctx.scData('sp-index.js')).then(m => { spIdxV = m.SP || {}; return m; }).catch(() => { spIdx = null; return {}; }));   // 沒載到不要記住失敗的結果，下一首再試
  const spLoad = async id => {
    const ix = await spIndex(), h = ix.SP && ix.SP[id];
    if (!h) return null;
    if (!spCache.has(id)) spCache.set(id, fetch('./data/sp-lyrics/' + id + '.json?v=' + h, tmo(15000)).then(r => (r.ok ? r.json() : null)).catch(() => null)
      .then(v => { if (!v) spCache.delete(id); return v; }));   // 以前失敗的 null 會一直留在快取裡，這首到離開練歌房都拿不到 Sekaipedia 歌詞
    return spCache.get(id);
  };
  async function spSync() {
    const base = lyr, id = cur && cur.id;
    if (!base.asr || !id || base.sp || !base.lines.length) return;
    const sp = await spLoad(id);
    if (!sp || closed || lyr !== base) return;
    let m;
    try { m = await (spMod || (spMod = import(new URL('/js/krsp.js?v=58f737eff0', location.origin).href))); } catch (e) { spMod = null; return; }
    if (closed || lyr !== base) return;
    const v = vocs.find(x => x[0] === base.asr) || (opts[optI] && opts[optI].v) || [];
    const r = m.merge({ sp, ai: base.lines, chars: partsChars(), vtype: v[1] || '', zh: trMap, mode: base.fixed || base.fixBy ? 'annotate' : 'replace' });
    if (!r || closed || lyr !== base) return;
    lyr = Object.assign({}, base, { lines: r.lines, sp: { title: sp.t, block: r.block } });
    active = -1; renderLyrics();
  }
  /* 出處：用到 Sekaipedia 的資料就在歌詞框下面標明，連回那首的頁面；有英譯才顯示「英文翻譯」開關 */
  function spCredit() {
    const el = $('.kr-credit'), on = !!(lyr.sp && lyr.lines.length);
    $('.kr-ent').hidden = !lyr.lines.some(l => l.en);
    el.hidden = !on;
    if (!on) { el.innerHTML = ''; return; }
    const u = 'https://www.sekaipedia.org/wiki/' + encodeURIComponent(String(lyr.sp.title).replace(/ /g, '_')).replace(/%2F/g, '/');
    el.innerHTML = `${esc(tr('歌詞資料'))}：<a href="${esc(u)}" target="_blank" rel="noopener">Sekaipedia</a>（CC BY-SA 4.0） · ${esc(tr(lyr.fixed || lyr.fixBy ? '羅馬拼音、英譯與分部來自 Sekaipedia；日文歌詞的著作權屬原作者' : '原文、羅馬拼音、英譯與分部來自 Sekaipedia，時間軸由 AI 對齊；日文歌詞的著作權屬原作者'))}`;
  }

  let parts = null, partsP = null;
  const partsChars = () => {
    const a = lyr.asr && !String(lyr.asr).startsWith('yt:') ? lyr.asr : '';
    const v = (a && vocs.find(x => x[0] === a)) || (opts[optI] && opts[optI].v);
    return v ? [...new Set((v[3] || []).filter(n => n >= 1 && n <= 26))] : [];
  };
  function partsSync() {
    const chars = partsChars(), ok = lyr.lines.length && chars.length >= 2 && !closed;
    if (!ok) { if (parts) parts.set(null); return; }
    const c = { key: (lyr.asr ? 'a:' + lyr.asr : lyr.aligned ? 'l:' + lyr.aligned : 'r:' + trId) + '|' + chars.slice().sort((a, b) => a - b).join(','),
      abn: lyr.asr && !String(lyr.asr).startsWith('yt:') ? lyr.asr : '', chars, lines: lyr.lines, title: cur ? cur.title : '',
      sp: lyr.sp ? lyr.lines.map(l => (l.p ? l.p.filter(x => chars.includes(x)) : null)) : null,
      noPeek: !lyr.sp && !!(lyr.asr && cur && spIdxV && spIdxV[cur.id]) };   // 這首有 Sekaipedia 資料：等它對好就有分部，不必先去問 AI 分部的快取   // Sekaipedia 的分部（團名展開的成員跟這個版本的歌手取交集）
    if (parts) { parts.set(c); parts.decorate(); return; }
    (partsP || (partsP = import(new URL('/js/krparts.js?v=a76bca31e5', location.origin).href))).then(m => {
      if (closed) return;
      if (!parts) parts = m.createParts({ host: $('.kr-parts'), box: $('.kr-lyrics'), tr, api: ctx.api, names: ctx.names, onChange: () => setSub() });
      partsSync();
    }).catch(e => { console.warn('[parts]', e); partsP = null; });
  }

  let ktv = null, ktvP = null, ktvOn = false, ktvMapped = false;
  const KTV_MIC = { audio: { echoCancellation: !IOS, noiseSuppression: false, autoGainControl: false } };   // iPhone／iPad 不開回音消除：會切到通話語音處理，音樂變小聲、卡頓（見 js/ktvscore.js）
  // 評分模組在滑鼠移上去／手指按下時就先開始載，點下去的那一刻不用再等下載
  const ktvLoad = () => ktvP || (ktvP = import(new URL('/js/ktvscore.js?v=51b74f687c', location.origin).href));
  const ktvBtn = () => {
    const b = $('.kr-ktvb'), yt = P === Y;
    b.classList.toggle('on', ktvOn); b.setAttribute('aria-pressed', ktvOn ? 'true' : 'false');
    b.classList.toggle('kr-dis', yt); b.setAttribute('aria-disabled', yt ? 'true' : 'false');
    b.title = tr(yt ? '評分需要遊戲版音源：把「演唱版本」換成遊戲版就能評分' : '跟著唱，麥克風即時比對你和原曲主唱的音高，唱完給分數');
  };
  /* 音檔第 t 秒在不在某一句歌詞裡（歌詞時間要加上微調 off；句首提早 0.25 秒、句尾放寬 0.5 秒）；沒有時間軸的歌詞回 { i: -1 }＝都算 */
  const lineAt = t => {
    if (!lyr.synced || !lyr.lines.length) return { i: -1 };
    const lt = t + off, k = idxAt(lt + 0.25), l = lyr.lines[k];
    if (!l || l.t == null || !l.text) return null;
    if (parts && !parts.mine(k)) return null;   // 對唱分部：別人的句子不計分（也不算 Miss）
    const nx = lyr.lines.slice(k + 1).find(x => x.t != null && x.t > l.t);
    const end = l.e || Math.min(nx ? nx.t : l.t + 8, l.t + Math.max(2, l.text.length * 0.5 + 1));
    return lt <= end + 0.5 ? { i: k, t0: l.t - off, t1: end - off } : null;
  };
  const ktvSong = () => {
    const o = opts[optI], p = cur && cur.jkt ? 'music/jacket/' + cur.jkt + '/' + cur.jkt + '.webp' : '';
    const js = p ? [ctx.asset + '/' + p, MR + 'sekai-jp-assets/' + p] : [];
    return { id: cur ? cur.id : 0, title: cur ? cur.title : '', ver: o ? o.name : '', jackets: IOS ? js.reverse() : js };   // id：歷史最佳分數用（js/ktvscore.js）
  };
  // 評分結束：評分期間換成人聲版的，換回原本選的伴奏
  const ktvOff = () => { ktvOn = false; ktvBtn(); if (ktvMapped && optI >= 0 && P === G && !closed) useOpt(optI, !audio.paused, true, true); };
  const ktvStart = again => {
    if (P !== G || !cur || !audio.src) return;
    alertOff();
    if (!opts.some(x => x.k === 'g' && x.v[1] !== 'i')) { status(tr('這首只有伴奏版，沒有原唱可以比對，不能評分')); return; }
    if (!ensureGraph()) { status(tr('這個瀏覽器不支援即時評分（需要 Web Audio）：請改用最新版的 Safari、Chrome、Edge 或 Firefox')); return; }
    const gum = navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    const mic = gum ? navigator.mediaDevices.getUserMedia(KTV_MIC) : Promise.reject(Object.assign(new Error('no getUserMedia'), { name: 'NotSupportedError' }));
    mic.catch(() => {});
    const drop = () => mic.then(s => s.getTracks().forEach(x => x.stop())).catch(() => {});
    ktvOn = true; ktvBtn();
    if (again) { try { audio.currentTime = 0; } catch (e) {} }   // 再唱一次：從頭播
    if (!ktvMapped) { const e = effOpt(opts[optI]); if (e && e.kv) useOpt(optI, !audio.paused, true, true); }   // 正在播伴奏：換成人聲版＋即時去人聲
    if (again && audio.paused) toggle();   // 在點擊裡叫 play，iPhone 才放行
    ktvLoad().then(m => {
      if (closed || !ktvOn) { drop(); return; }
      if (!ktv) ktv = m.createScorer({ host: $('.kr-ktv'), tr, ac, tap: acTap, audio, lineAt, song: ktvSong, onState: v => { if (v) { ktvOn = true; ktvBtn(); } else ktvOff(); }, onRetry: () => ktvStart(true), onAgain: () => { if (!ktvOn) ktvStart(false); } });
      return ktv.start(mic);
    }).catch(e => { console.warn('[ktv]', e); ktvP = null; drop(); ktvOff(); $('.kr-ktv').hidden = true;
      status(offline() ? tr('網路好像斷了，評分功能載不到：連上網路後再試一次') : tr('評分功能載入失敗（網站可能剛更新）：重新整理再試一次'), offline() ? ['retry'] : ['reload', 'report'], () => ktvStart(false)); });
  };
  ['pointerenter', 'pointerdown', 'focus'].forEach(ev => $('.kr-ktvb').addEventListener(ev, () => { if (P === G && cur) ktvLoad().catch(() => { ktvP = null; }); }, { once: true, passive: true }));
  $('.kr-ktvb').addEventListener('click', () => {
    if (ktvOn) { if (ktv) ktv.stop('auto'); ktvOff(); return; }   // 關掉評分：唱夠了就出成績，太短就直接收掉
    if (P === Y) { const g = opts.some(o => o.k === 'g' && o.v && o.v[1] !== 'i'); status(tr('評分需要遊戲版音源：把「演唱版本」換成遊戲版就能評分'), g ? ['game'] : ['voc']); return; }
    ktvStart(false);
  });

  /* ---- MV ---- */
  const mvUrl = (kind, id) => { const p = 'live/2dmode/' + (kind === 'orig' ? 'original_mv' : 'sekai_mv') + '/' + pad4(id) + '/' + pad4(id) + '.mp4'; const l = [SB + 'sekai-jp-assets/' + p, MR + 'sekai-jp-assets/' + p]; return IOS ? l.reverse() : l; };
  const pad4 = n => String(n).padStart(4, '0');
  let mvList = [];
  video.addEventListener('error', () => { const n = mvList.shift(); if (n) { video.src = n; syncVideo(true); } else showMv('none'); });
  /* 影片還沒有畫面（載入中、moov 在檔尾要多抓一次）時先透明，底下的封面露出來；有畫面了才淡入，不會整片黑 */
  let vReady = false, lastVSeek = 0, vStallAt = 0;
  const vShow = on => { vReady = on; video.style.opacity = on ? '1' : '0'; $('.kr-jk').classList.toggle('kr-hide', on); $('.kr-bg').classList.toggle('kr-hide', on); };
  video.style.transition = 'opacity .35s';
  video.addEventListener('loadeddata', () => { if (!video.classList.contains('kr-hide')) vShow(true); });
  video.addEventListener('playing', () => { vStallAt = 0; if (!video.classList.contains('kr-hide')) vShow(true); });
  const showMv = kind => {
    const has = kind !== 'none' && cur;
    video.classList.toggle('kr-hide', !has); vShow(false);
    if (!has) { video.removeAttribute('src'); try { video.load(); } catch (e) {} return; }
    if (P !== G) return;
    mvList = mvUrl(kind, cur.id); video.src = mvList.shift(); video.playbackRate = audio.playbackRate; vStallAt = 0; syncVideo(true);
  };
  const syncVideo = hard => {
    if (P !== G || video.classList.contains('kr-hide') || !video.src) return;
    const want = audio.currentTime, now = performance.now();
    // 以前影片還在緩衝時每一格都把它拉回音樂的時間 → 一直重新定位、永遠播不起來（整片黑）。
    // 現在：差超過 0.5 秒、影片不在定位中、而且距離上次拉回超過 2 秒才拉一次
    if ((hard || Math.abs(video.currentTime - want) > 0.5) && !video.seeking && (hard || now - lastVSeek > 2000)) {
      lastVSeek = now; try { video.currentTime = Math.min(want, (video.duration || want + 1) - 0.05); } catch (e) {}
    }
    // 音樂在播、影片 8 秒都還沒畫面：先換回封面，不要一直黑著
    if (!audio.paused && !vReady) { if (!vStallAt) vStallAt = now; else if (now - vStallAt > 8000) { vStallAt = 0; showMv('none'); status(tr('MV 載入太慢，先顯示封面')); return; } }
    if (audio.paused && !video.paused) video.pause();
    if (!audio.paused && video.paused && want < (video.duration || 1e9)) video.play().catch(() => {});
  };

  /* ---- 歌詞：LRCLIB 搜尋 → 挑最像的（有時間軸＞演唱者對得上＞曲名完全一樣）→ 可以換別的版本 ---- */
  const scoreCand = (c, s, v) => {
    let sc = 0; const art = (c.artistName || '').toLowerCase();
    if (c.syncedLyrics) sc += 40;
    if ((c.trackName || '').trim() === s.title) sc += 20;
    if (c.instrumental) sc -= 200;
    const o = opts[optI];
    if (o && o.len && c.duration && Math.abs(c.duration - o.len) <= 4) sc += 30;   // 長度跟正在播的完整版一樣：時間軸多半直接對得上
    const names = v ? (v[3] || []).map(i => CH_JP[i]).filter(Boolean) : [];
    if (names.some(n => art.includes(n.toLowerCase()))) sc += 35;
    (s.units || []).forEach(u => { if (UNIT_JP[u] && art.includes(UNIT_JP[u].toLowerCase())) sc += (v && v[1] === 's') ? 30 : 8; });
    if (s.composer && art.includes(String(s.composer).toLowerCase())) sc += (v && v[1] !== 's') ? 25 : 10;
    if (/初音ミク|hatsune|miku/.test(art) && v && (v[1] === 'v' || v[1] === 'o')) sc += 10;
    return sc;
  };
  const findLyrics = async (s, v) => {
    const tok = (findLyrics.tok = (findLyrics.tok || 0) + 1); asrTok++; alignTok++; fullLyr = null;
    cands = []; lyr = { synced: false, lines: [] }; trMap = null; active = -1; off = 0; updOff();
    $('.kr-lyr').innerHTML = `<option>${esc(tr('搜尋中…'))}</option>`;
    renderLyrics(tr('正在找歌詞…'));
    let res = [];
    try {
      const r = await fetch('https://lrclib.net/api/search?track_name=' + encodeURIComponent(s.title), tmo(10000));   // LRCLIB 卡住時不要一直「正在找歌詞…」，10 秒沒回就直接走 AI 辨識
      res = r.ok ? await r.json() : [];
    } catch (e) { res = null; }
    if (tok !== findLyrics.tok || closed) return;
    const asrOpt = `<option value="asr">${esc(tr('AI 歌詞'))}</option>`;
    if (res === null) { $('.kr-lyr').innerHTML = asrOpt; $('.kr-lyr').value = 'asr'; useAsr(); return; }   // LRCLIB 連不上：直接 AI 辨識
    cands = (Array.isArray(res) ? res : []).filter(c => c && (c.syncedLyrics || c.plainLyrics) && !c.instrumental)
      .map(c => Object.assign(c, { _sc: scoreCand(c, s, v) })).sort((a, b) => b._sc - a._sc).slice(0, 12);
    $('.kr-lyr').innerHTML = cands.length
      ? cands.map((c, i) => `<option value="${i}">${esc((c.artistName || '?').slice(0, 30))} · ${c.syncedLyrics ? esc(tr('有時間軸')) : esc(tr('純文字'))} · ${fmt(c.duration)}</option>`).join('')
      : '';
    $('.kr-lyr').innerHTML = asrOpt + $('.kr-lyr').innerHTML;
    // 預設用 AI 辨識的歌詞（遊戲版實際唱的句子與時間）；播完整版、或 AI 辨識不能用時才用 LRCLIB
    if (ctx.api) { $('.kr-lyr').value = 'asr'; useAsr(true); }   // 遊戲版、完整版都預設 AI 歌詞
    else if (cands.length) { $('.kr-lyr').value = '0'; useLyrics(0); }
    else renderLyrics(tr('LRCLIB 還沒有這首歌的歌詞。'));
  };
  const useLyrics = i => {
    const c = cands[i]; if (!c) return; asrTok++;
    lyr = parseLyrics(c); trMap = null; active = -1; trId = c.id; fullLyr = null; alignTok++; loadOff();
    applyPref(); loadTr(); autoAlign();
    if (!$('.kr-fix').hidden) renderFix();
  };
  /* 自動對齊：播遊戲版時，Worker 讓 AI 聽遊戲版音檔，回「完整版歌詞實際唱了哪幾行、各從幾秒開始」（純文字歌詞也會有時間軸）。
     每份歌詞＋音檔只做一次、大家共用。換回完整版（YouTube）或關掉開關就還原 LRCLIB 原本的時間軸。 */
  let alignTok = 0, fullLyr = null;
  const unAlign = () => { alignTok++; if (lyr.aligned && fullLyr) { lyr = fullLyr; fullLyr = null; active = -1; renderLyrics(); } };
  const autoAlign = async () => {
    const c = typeof trId === 'number' ? cands.find(x => x.id === trId) : null;
    if (!c || !pref.aa || P !== G || !ctx.api || !lyr.lines.length) return;
    const abn = asrAbn(); if (!abn) return;   // 去人聲換成伴奏時，用同一首的人聲版來對（時間軸一樣）
    const key = c.id + '|' + abn; if (lyr.aligned === key) return;
    const tok = ++alignTok, base = lyr.aligned ? fullLyr : lyr;
    status(tr('自動對齊中：AI 正在聽遊戲版…（第一次約 30～60 秒，之後大家共用）'));
    try {
      const r = await fetch(ctx.api + '/lyrics/align?id=' + c.id + '&abn=' + encodeURIComponent(abn), tmo(210000));
      const d = (await r.json().catch(() => null)) || {};
      if (tok !== alignTok || closed || trId !== c.id || P !== G || !pref.aa) return;
      if (r.ok && Array.isArray(d.lines) && d.lines.length) {
        fullLyr = base; lyr = { synced: true, lines: d.lines.map(x => ({ t: +x.t, text: String(x.text) })), aligned: key };
        active = -1; loadOff(); renderLyrics(); status(tr('已自動對齊到遊戲版'));
        setTimeout(() => { if (tok === alignTok && !closed && $('.kr-status').textContent === tr('已自動對齊到遊戲版')) status(''); }, 4000);
        return;
      }
      status(d.error === 'no_ai' ? '' : d.error === 'cap_day' || d.error === 'cap_ip' ? tr('今天的自動對齊額度用完了，可以在「更多設定」用「對齊」手動調') : tr('自動對齊沒成功，可以在「更多設定」用「對齊」手動調'));
    } catch (e) { if (tok === alignTok) status(offline() ? tr('網路好像斷了，自動對齊沒成功：連上網路後再試') : tr('自動對齊沒成功，可以在「更多設定」用「對齊」手動調')); }
  };
  /* 沒有歌詞的歌：Worker 用 AI 聽遊戲版音檔，回每一句＋開始秒數（連翻譯、拼音一起），每個音檔只辨識一次、大家共用 */
  let asrTok = 0;
  const asrAbn = () => {
    const o = opts[optI], ok = x => x && x.k === 'g' && x.v && x.v[1] !== 'i';
    if (ok(o)) return o.abn;
    const g = (o && o.v && opts.find(x => ok(x) && x.v === o.v)) || opts.find(x => ok(x) && x.v[1] === 's') || opts.find(ok);
    return g ? g.abn : '';
  };
  /* 要辨識哪一個：播完整版（YouTube）就辨識那部影片（Worker 讓 Gemini 直接讀 YouTube），播遊戲版就辨識遊戲音檔 */
  const asrSrc = () => {
    const o = opts[optI];
    if (P === Y && o && o.k === 'y') return { q: 'yt=' + encodeURIComponent(o.vid), key: 'yt:' + o.vid };
    const abn = asrAbn(); return abn ? { q: 'abn=' + encodeURIComponent(abn), key: abn } : null;
  };
  const useAsr = async (fb, again, bust) => {
    const src = asrSrc(), tok = ++asrTok;
    lyr = { synced: false, lines: [] }; trMap = null; active = -1; trId = 'asr:' + (src ? src.key : '');
    if (!src || !ctx.api) { renderLyrics(tr('LRCLIB 還沒有這首歌的歌詞。')); return; }
    renderLyrics(tr(again ? 'AI 辨識重試中…' : 'AI 正在聽歌辨識歌詞…（第一次約 1～3 分鐘，之後大家共用）'));
    let d = {}, r = null;
    try { r = await fetch(ctx.api + '/lyrics/asr?v=5&' + src.q + (bust ? '&b=' + Date.now() : ''), tmo(300000)); d = (await r.json().catch(() => null)) || {}; } catch (e) { r = null; }
    if (tok !== asrTok || closed) return;
    if (r && r.ok && Array.isArray(d.lines) && d.lines.length) {
      const ls = d.lines.map(x => Object.assign({ t: +x.t, text: String(x.text) }, x.e ? { e: +x.e } : {}, Array.isArray(x.w) && x.w.length ? { w: x.w.map(p => [+p[0], String(p[1])]) } : {}));
      lyr = { synced: true, lines: ls, asr: src.key, fixBy: d.fixBy || '', precise: ls.filter(x => x.w).length >= ls.length * 0.6 }; trMap = d.map || null; active = -1; loadOff();
      pubLyr = { lines: ls, map: d.map || null, by: d.fixBy || '' };
      applyPref(); status(d.fixBy ? tr('這首的歌詞由 {0} 修正過，感謝！').replace('{0}', d.fixBy) : tr('歌詞由 AI 辨識，可能有誤（「更多設定」可以修正）'));
      loadFix(src, tok); spSync();
      if (cur && !ASRD.has(cur.id)) { asrMark(cur.id, src.key.startsWith('yt:') ? 'y' : 'g'); renderUnits(); renderList(); }
      return;
    }
    // 網路中斷或 AI 暫時失敗（不是額度、沒開放）：自動再試一次
    if (!again && (!r || d.error === 'ai' || (r.status >= 500 && d.error !== 'no_ai'))) { setTimeout(() => { if (tok === asrTok && !closed) useAsr(fb, true); }, 3000); return; }
    const cap = d.error === 'cap_day' || d.error === 'cap_ip';
    asrFail(fb, cap ? tr('今天的 AI 辨識額度用完了，明天再來') : d.error === 'no_ai' ? tr('AI 辨識目前沒有開放') : !r && offline() ? tr('網路好像斷了，AI 歌詞載不到：連上網路後再選一次「AI 歌詞」') : tr('AI 辨識沒成功，等一下再選一次「AI 歌詞」'), cap);
  };
  // 預設走 AI 歌詞卻失敗：有 LRCLIB 歌詞就自動換過去（會再自動對齊到遊戲版）
  const asrFail = (fb, msg, cap) => {
    // 額度用完（429 cap_day／cap_ip）要照實說，不要講成「暫時不能用」讓人一直重試
    if (fb && cands.length) { $('.kr-lyr').value = '0'; useLyrics(0); status(cap ? msg : tr('AI 歌詞暫時不能用，先顯示 LRCLIB 的歌詞')); return; }
    renderLyrics(msg);
  };
  /* ---- 手動修正歌詞（＋自動對齊）：只用在 AI 歌詞（lyrics_asr）。
     登入的人：修正存在帳號上（換裝置也一樣）並送審，管理員採用後公開、練歌房顯示「感謝 ○○ 修正」；管理員改的直接公開。
     沒登入：只存在這台瀏覽器（localStorage），不能用 AI 自動對齊。
     「直接套用」不叫 AI、不限次數：行數一樣沿用原本的時間，有增減就照位置內插；「自動對齊」，交給 Worker 讓 AI 邊聽邊對時間。 ---- */
  let fixInfo = null, pubLyr = null, fixBusy = false, fixPrev = null;
  const FIXK = 'sekai-kr-fix';
  const fixSrcOf = key => key ? (String(key).startsWith('yt:') ? key : 'abn:' + key) : '';
  const localFix = key => { try { return (JSON.parse(localStorage.getItem(FIXK) || '{}') || {})[key] || null; } catch (e) { return null; } };
  const saveLocalFix = (key, v) => {
    try {
      const all = JSON.parse(localStorage.getItem(FIXK) || '{}') || {};
      if (v) all[key] = v; else delete all[key];
      const ks = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
      ks.slice(30).forEach(k => delete all[k]);   // 最多記 30 首
      localStorage.setItem(FIXK, JSON.stringify(all));
    } catch (e) {}
  };
  const fixApi = (path, body) => fetch(ctx.api + path, Object.assign(body ? { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' }, tmo(body && body.lines ? (body.align ? 300000 : 130000) : 30000)))
    .then(async r => { const d = (await r.json().catch(() => null)) || {}; if (!r.ok) throw Object.assign(new Error(d.error || ('HTTP ' + r.status)), { code: d.error, status: r.status }); return d; });
  const showFixed = (lines, map, key, msg) => {
    const ls = lines.map(x => Object.assign({ t: +x.t, text: String(x.text) }, x.e ? { e: +x.e } : {}, Array.isArray(x.w) && x.w.length ? { w: x.w } : {}));
    lyr = { synced: true, lines: ls, asr: key, fixed: true, precise: ls.filter(x => x.w).length >= ls.length * 0.6 };
    { const sel = $('.kr-lyr'); if (sel && sel.querySelector('option[value="asr"]')) sel.value = 'asr'; }   // 從其他版本修正的：選單跟著切到 AI 歌詞
    trMap = Object.assign({}, trMap || {}, map || {}); active = -1; loadOff(); applyPref();
    if (msg) status(msg);
    spSync();   // 修正過的歌詞不改字，只從 Sekaipedia 貼分部／拼音／英譯
  };
  const STAT = { pending: '審核中', approved: '已採用並公開', applied: '已公開', rejected: '沒有採用，只有你看得到', replaced: '審核中' };
  const loadFix = async (src, tok) => {
    fixInfo = null;
    const key = src && src.key; if (!key || !ctx.api) return;
    let info = { login: false, admin: false };
    try { info = await fixApi('/lyrics/fix?src=' + encodeURIComponent(fixSrcOf(key))); } catch (e) {}
    if (tok !== asrTok || closed || !lyr.asr || lyr.asr !== key) return;
    fixInfo = info;
    const mine = info.mine || (!info.login ? localFix(key) : null);
    if (mine && mine.lines && mine.lines.length) {
      const st = info.mine ? STAT[info.mine.status] || '' : '';
      showFixed(mine.lines, mine.map, key, (info.mine ? tr('正在用你修正過的歌詞') + (st ? '（' + tr(st) + '）' : '') : tr('正在用你在這台瀏覽器修正過的歌詞')));
    } else if (info.admin && info.pending && info.pending.length) status(tr('這首有 {0} 份歌詞修正等你審核（按「修正歌詞」）').replace('{0}', info.pending.length));
    if (!$('.kr-fix').hidden) renderFix();
  };
  /* 要存修正的音檔：AI 歌詞就是它自己；其他版本（LRCLIB）存到這首的音檔上，存完切成 AI 歌詞那一格顯示 */
  const fixKey = () => lyr.asr || ((asrSrc() || {}).key) || '';
  const hasTimes = ls => ls.length > 0 && ls.every(l => isFinite(+l.t));
  /* 行數有增減時不叫 AI 也能存：照位置在原本的時間軸上線性內插（行數一樣就完全沿用原本的時間） */
  const retime = (base, texts) => {
    const n = texts.length, m = base.length;
    const out = n === m ? base.map((l, i) => Object.assign({ t: +l.t, text: texts[i] }, l.e ? { e: +l.e } : {}))
      : texts.map((text, i) => { const p = n > 1 ? i * (m - 1) / (n - 1) : 0, a = Math.floor(p), b = Math.min(m - 1, a + 1), f = p - a;
        return { t: Math.round((+base[a].t + (+base[b].t - +base[a].t) * f) * 100) / 100, text }; });
    /* Worker 要求時間照順序往後走、在 0～1200 秒內：原本的歌詞偶爾有往回跳的時間，這裡先拉平，不然整份會被拒絕（bad_times） */
    let last = 0;
    out.forEach(l => { l.t = Math.min(1200, Math.max(last, Math.round(l.t * 100) / 100 || 0)); last = l.t; if (l.e != null && !(l.e > l.t && l.e <= 1200)) delete l.e; });
    return out;
  };
  const renderFix = () => {
    const P0 = $('.kr-fix');
    if (!fixKey()) { P0.innerHTML = `<div class="muted">${esc(tr('這首找不到可以存修正的音檔，先選一個有音檔的版本再修正。'))}</div>`; return; }
    if (!lyr.lines.length) { P0.innerHTML = `<div class="muted">${esc(tr('還沒有歌詞可以修正，等歌詞載入後再試。'))}</div>`; return; }
    const info = fixInfo || { login: false }, login = !!info.login, mine = info.mine || (!login && localFix(fixKey()));
    const pend = (info.admin && info.pending) || [];
    P0.innerHTML = `<div class="muted">${esc(tr('一行一句，照實際唱的順序；重複的副歌也要寫出來。「直接套用」不限次數：行數沒變就沿用原本的時間，有增刪行會照位置自動分配時間；要對得準可以用「改好後自動對齊」，AI 會邊聽邊重新對時間。'))}</div>
      <textarea class="kr-fixt" spellcheck="false" aria-label="${esc(tr('歌詞'))}">${esc(lyr.lines.map(l => l.text).join('\n'))}</textarea>
      <div class="row"><span class="kr-fixn muted"></span></div>
      <div class="row">
        <button type="button" class="kr-tg" data-fx="keep">${esc(tr('直接套用（不用 AI）'))}</button>
        <button type="button" class="kr-tg kr-beta" data-fx="align"${login ? '' : ' disabled'}>${esc(tr('改好後自動對齊'))}</button>
        ${mine ? `<button type="button" class="kr-tg" data-fx="revert">${esc(tr('收回我的修正'))}</button>` : ''}
        <button type="button" class="kr-tg" data-fx="close">${esc(tr('關閉'))}</button>
      </div>
      <div class="muted">${esc(login ? (info.admin ? tr('你是管理員：存檔後直接公開給所有人。') : tr('存檔後馬上套用在你的帳號，同時送給管理員審核；採用後公開給所有人，並在練歌房掛名感謝。')) : tr('沒登入：修正只存在這台瀏覽器，也不能用自動對齊。登入後會存到帳號並送審，採用後公開並掛名感謝。'))}</div>
      ${pend.length ? `<div class="row"><b>${esc(tr('待審修正'))}</b></div>` + pend.map(p => `<div class="pend"><span>${esc(p.by || tr('會員'))} · ${p.lines.length} ${esc(tr('行'))}${p.aligned ? ' · ' + esc(tr('有自動對齊')) : ''}</span>
        <button type="button" class="kr-tg" data-pv="${p.id}">${esc(tr('預覽'))}</button><button type="button" class="kr-tg" data-ok="${p.id}">${esc(tr('採用'))}</button><button type="button" class="kr-tg" data-no="${p.id}">${esc(tr('捨棄'))}</button></div>`).join('') : ''}`;
    const cnt = () => { const n = $('.kr-fixt').value.split('\n').map(x => x.trim()).filter(Boolean).length, m = lyr.lines.length;
      const timed = hasTimes(lyr.lines);
      $('.kr-fixn').textContent = tr('{0} 行（原本 {1} 行）').replace('{0}', n).replace('{1}', m)
        + (!timed ? ' · ' + tr('這份歌詞沒有時間，請用自動對齊') : n !== m ? ' · ' + tr('行數有增減：時間會照位置自動分配') : '');
      P0.querySelector('[data-fx="keep"]').disabled = !timed || n < 2 || fixBusy; };
    $('.kr-fixt').addEventListener('input', cnt); cnt();
  };
  const fixErr = e => (e && e.code) === 'login' ? tr('登入後才能存到帳號並送審') : (e && e.code) === 'too_many' ? tr('今天的自動對齊次數用完了（「直接套用」不限次數）') : (e && e.code) === 'ai' ? tr('AI 對時間沒成功，可以改用「直接套用」或等一下再試') : (e && (e.code === 'cap_day' || e.code === 'cap_ip')) ? tr('今天的自動對齊額度用完了') : (e && e.code) === 'bad_times' ? tr('歌詞的時間順序不對，請用「改好後自動對齊」') : tr('存檔失敗，等一下再試') + (e && (e.code || e.status) ? '（' + (e.code || e.status) + '）' : '');
  const fixSave = async align => {
    if (fixBusy || !fixKey()) return;
    const key = fixKey(), base = lyr.lines, texts = $('.kr-fixt').value.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (texts.length < 2) { status(tr('歌詞太少了')); return; }
    const login = !!(fixInfo && fixInfo.login);
    let body;
    if (align) body = { src: fixSrcOf(key), align: true, lines: texts };
    else {
      if (!hasTimes(base)) { status(tr('這份歌詞沒有時間，請用自動對齊')); return; }
      body = { src: fixSrcOf(key), lines: retime(base, texts) };
    }
    if (!align && !login) {   // 沒登入：只存在這台瀏覽器
      const lines = body.lines.map((l, i) => texts.length === base.length && texts[i] === base[i].text && base[i].w ? Object.assign({}, l, { w: base[i].w }) : l);
      saveLocalFix(key, { lines, at: Date.now() });
      showFixed(lines, null, key, tr('已套用在這台瀏覽器（登入後可以存到帳號並送審）'));
      $('.kr-fix').hidden = true; $('.kr-fixb').classList.remove('on'); $('.kr-fixb').setAttribute('aria-expanded', 'false');
      return;
    }
    fixBusy = true; renderFix();
    status(align ? tr('AI 正在邊聽邊對時間…（約 30～90 秒）') : tr('存檔中…'));
    try {
      const d = await fixApi('/lyrics/fix', body);
      if (closed || lyr.asr !== key) return;
      // 只改字時，沒改到的句子留著逐詞時間
      const lines = align ? d.lines : d.lines.map((l, i) => texts.length === base.length && texts[i] === base[i].text && base[i].w ? Object.assign({}, l, { w: base[i].w }) : l);
      if (fixInfo) fixInfo.mine = { lines, map: d.map, status: d.shared ? 'applied' : 'pending', at: Date.now() };
      showFixed(lines, d.map, key, d.shared ? tr('已更新，所有人都會看到這份歌詞') : tr('已套用在你的帳號並送審；採用後會公開，並在練歌房掛名感謝'));
      $('.kr-fix').hidden = true; $('.kr-fixb').classList.remove('on'); $('.kr-fixb').setAttribute('aria-expanded', 'false');
    } catch (e) { status(fixErr(e)); }
    finally { fixBusy = false; if (!$('.kr-fix').hidden) renderFix(); }
  };
  const fixReload = () => { const sc = asrSrc(); if (sc) useAsr(false, false, true); };   // 帶 b= 跳過瀏覽器快取，馬上看到公開版
  $('.kr-fix').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const fx = b.dataset.fx;
    if (fx === 'close') { if (fixPrev) { showFixed(fixPrev.lines, fixPrev.map, lyr.asr); fixPrev = null; } $('.kr-fix').hidden = true; $('.kr-fixb').classList.remove('on'); $('.kr-fixb').setAttribute('aria-expanded', 'false'); return; }
    if (fx === 'keep' || fx === 'align') { fixPrev = null; fixSave(fx === 'align'); return; }
    if (fx === 'revert') {
      const key = lyr.asr;
      if (fixInfo && fixInfo.login) { try { await fixApi('/lyrics/fix/mine', { src: fixSrcOf(key), act: 'revert' }); } catch (er) { status(fixErr(er)); return; } }
      saveLocalFix(key, null);
      $('.kr-fix').hidden = true; $('.kr-fixb').classList.remove('on'); status(tr('已收回，換回公開的歌詞')); fixReload(); return;
    }
    const pv = b.dataset.pv, okId = b.dataset.ok, noId = b.dataset.no;
    const p = fixInfo && (fixInfo.pending || []).find(x => String(x.id) === String(pv || okId || noId));
    if (pv && p) { if (!fixPrev) fixPrev = { lines: lyr.lines, map: trMap }; showFixed(p.lines, p.map, lyr.asr, tr('預覽中：{0} 的修正（還沒公開）').replace('{0}', p.by || tr('會員'))); renderFix(); return; }
    if ((okId || noId) && p) {
      try { await fixApi('/lyrics/fix/review', { id: p.id, act: okId ? 'approve' : 'reject' }); }
      catch (er) { status(fixErr(er)); return; }
      fixPrev = null; status(okId ? tr('已採用並公開，會掛名感謝 {0}').replace('{0}', p.by || tr('會員')) : tr('已捨棄這份修正'));
      if (okId) fixReload(); else { fixInfo.pending = fixInfo.pending.filter(x => x !== p); renderFix(); }
    }
  });
  $('.kr-fixb').addEventListener('click', () => {
    const P0 = $('.kr-fix'), open = P0.hidden;
    if (open) renderFix();
    if (open && !lyr.asr && fixKey() && ctx.api) {   // 從其他版本修正：先問登入狀態（登入才存到帳號、才能自動對齊）
      const k = fixKey();
      fixApi('/lyrics/fix?src=' + encodeURIComponent(fixSrcOf(k))).then(i => { if (!closed && !lyr.asr && fixKey() === k) { fixInfo = i; if (!P0.hidden) renderFix(); } }).catch(() => {});
    }
    else if (fixPrev) { showFixed(fixPrev.lines, fixPrev.map, lyr.asr); fixPrev = null; }
    P0.hidden = !open; $('.kr-fixb').classList.toggle('on', open); $('.kr-fixb').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setTimeout(() => { const t = $('.kr-fixt'); if (t) t.focus(); }, 30);
  });

  /* 翻譯＋拼音：Worker 每份歌詞只叫一次 AI，之後大家共用快取 */
  const loadTr = async () => {
    if (!lyr.lines.length || !(pref.r || pref.z || pref.k) || !ctx.api || typeof trId !== 'number') return;   // AI 辨識的歌詞翻譯已經一起回來了
    const id = trId;
    status(tr('翻譯與拼音準備中…（第一次約 20～40 秒）'));
    try {
      const r = await fetch(ctx.api + '/lyrics/tr?id=' + id, tmo(130000));
      const d = (await r.json().catch(() => null)) || {};
      if (id !== trId || closed) return;
      if (r.ok && d.map) { trMap = d.map; status(''); renderLyrics(); return; }
      status(d.error === 'cap_day' || d.error === 'cap_ip' ? tr('今天的翻譯額度用完了，明天再來；原文照常顯示') : tr('翻譯暫時失敗，原文照常顯示'));
    } catch (e) { if (id === trId) status(tr('翻譯暫時失敗，原文照常顯示')); }
  };

  /* 一句的拼音與中文：Sekaipedia 的句子自己帶（l.ro；l.zh 是對到的 AI 句子的翻譯，空字串＝同一句 AI 已經放在前一句），其他照翻譯表 */
  const lineTr = l => { const t = trMap && trMap[l.text]; return { ro: l.ro || (t && t[1]) || '', zh: l.zh != null ? l.zh : ((t && t[0]) || '') }; };
  /* 平假名：js/krkana.js 打開時才載；用這句的羅馬拼音推出漢字讀音，對不上就不標（回 ''） */
  let kana = null, kanaP = null;
  const kanaLoad = () => kanaP || (kanaP = import(new URL('/js/krkana.js?v=21686c4a6d', location.origin).href).then(m => { kana = m; if (!closed && pref.k) renderLyrics(); }).catch(() => { kanaP = null; }));
  const kanaHTML = (l, ro) => (pref.k && kana && l && l.text ? (pref.ko ? kana.plain(l.text, ro) : kana.ruby(l.text, ro)) : '');   // ko＝只有平假名（漢字換成讀音）
  const lineHTML = (l, i) => {
    if (!l.text) return `<div class="kr-ln gap" data-i="${i}"></div>`;
    const { ro, zh } = lineTr(l);
    return `<div class="kr-ln" data-i="${i}">${pref.o ? `<div class="o"><span class="t">${kanaHTML(l, ro) || esc(l.text)}</span></div>` : ''}${pref.r && ro && ro !== l.text ? `<div class="r"><span class="t">${esc(ro)}</span></div>` : ''}${pref.z && zh && zh !== l.text ? `<div class="z">${esc(zh)}</div>` : ''}${pref.en && l.en ? `<div class="e">${esc(l.en)}</div>` : ''}</div>`;
  };
  const renderLyrics = msg => {
    const box = $('.kr-lyrics');
    wrap.classList.toggle('kana', !!pref.k && !pref.ko); if (pref.k && !kana) kanaLoad();
    if (msg || !lyr.lines.length) { box.innerHTML = `<div class="kr-empty">${esc(msg || (cur ? tr('沒有歌詞') : tr('先選一首歌開始。')))}</div>`; setSub(); spCredit(); partsSync(); return; }
    box.innerHTML = lyr.lines.map(lineHTML).join('');
    spCredit();
    partsSync();   // 對唱分部：重畫之後再上色
    active = -1; tick(true);
  };
  /* 字幕的原文／拼音包在 <span class="t"> 裡（填色要放在行內元素上才會一行一行跑）；沒字就整個清空，:empty 的樣式才判斷得到 */
  const subText = (el, txt, html) => {
    if (!txt) { if (el.firstChild) el.textContent = ''; return; }
    let sp = el.firstElementChild;
    if (!sp || el.childNodes.length !== 1) { el.textContent = ''; sp = document.createElement('span'); sp.className = 't'; el.appendChild(sp); }
    if (html) { if (sp.innerHTML !== html) sp.innerHTML = html; } else if (sp.textContent !== txt || sp.firstElementChild) sp.textContent = txt;
  };
  const setSub = () => {
    const sub = $('.kr-sub'); const l = lyr.lines[active], n = lyr.lines.slice(active + 1).find(x => x.text);
    const t = l ? lineTr(l) : { ro: '', zh: '' };
    subText(sub.querySelector('.o'), l ? l.text : '', l ? kanaHTML(l, t.ro) : '');
    subText(sub.querySelector('.r'), pref.r && t.ro && t.ro !== l.text ? t.ro : '');
    sub.querySelector('.z').textContent = pref.z && t.zh && t.zh !== l.text ? t.zh : '';
    sub.querySelector('.e').textContent = pref.en && l && l.en ? l.en : '';
    sub.querySelector('.n').textContent = n ? n.text : '';
    if (parts) parts.sub(l && l.text ? active : -1, sub);
  };
  let userScrollAt = 0, autoScrollAt = 0;
  $('.kr-lyrics').addEventListener('scroll', () => { if (Date.now() - autoScrollAt > 900) userScrollAt = Date.now(); }, { passive: true });
  const idxAt = t => { let k = -1; for (let i = 0; i < lyr.lines.length; i++) { const x = lyr.lines[i]; if (x.t == null) continue; if (x.t <= t) k = i; else break; } return k; };
  function tick(force) {
    const t = P.t(), d = P.d();
    if (!seeking) { $('.kr-seek').max = String(d || 0); $('.kr-seek').value = String(t); }
    $('.kr-t0').textContent = fmt(t); $('.kr-t1').textContent = fmt(d);
    if (ab && ab[1] != null && t >= ab[1]) { P.seek(ab[0]); syncVideo(true); }
    if (lyr.synced) {
      const k = idxAt(t + off + (lyr.precise ? P_LEAD : LEAD));
      if (k !== active || force) {
        active = k;
        const els = $('.kr-lyrics').querySelectorAll('.kr-ln');
        els.forEach((e, i) => { e.classList.toggle('cur', i === k); e.classList.toggle('past', k >= 0 && i < k); });
        const el = els[k]; const box = $('.kr-lyrics');
        // 正在唱的那一句置頂（上面留一點空間看得到上一句的尾巴），使用者自己捲動歌詞後 4 秒內不搶
        if (el && Date.now() - userScrollAt > 4000) { box.classList.add('pin'); box.scrollTop = Math.max(0, el.offsetTop - 10); autoScrollAt = Date.now(); }
        setSub();
      }
      karaokeWipe(t + off + (lyr.precise ? P_WIPE : WIPE_LEAD), k);
    } else if (force) setSub();
    syncVideo(false);
  }
  /* 逐字進度：這一句從開始到「下一句開始」（太長的話以字數估一個上限）之間照時間比例填色 */
  function karaokeWipe(t, k) {
    const l = lyr.lines[k], subO = $('.kr-sub .o'), subR = $('.kr-sub .r');
    if (!l || l.t == null || !l.text) { subO.classList.remove('kp'); subR.classList.remove('kp'); return; }
    let p;
    if (l.w) {
      // 逐詞時間：找到正在唱的那個詞，詞內照時間比例前進，換算成整句的字數比例（光標速度跟著實際唱的速度）
      const tot = l.w.reduce((n, x) => n + x[1].length, 0) || 1; let acc = 0; p = 1;
      for (let i = 0; i < l.w.length; i++) {
        const ws = l.w[i][0], wl = l.w[i][1].length;
        const we = i + 1 < l.w.length ? l.w[i + 1][0] : (l.e || ws + Math.max(0.3, wl * 0.22));
        if (t < ws) { p = acc / tot; break; }
        if (t < we) { p = (acc + wl * Math.min(1, (t - ws) / Math.max(0.05, Math.min(we - ws, wl * 0.6 + 0.4)))) / tot; break; }
        acc += wl;
      }
    } else {
      const nx = lyr.lines.slice(k + 1).find(x => x.t != null && x.t > l.t);
      const end = l.e || Math.min(nx ? nx.t - 0.15 : l.t + 6, l.t + Math.max(1.2, l.text.length * 0.45 + 0.8));
      p = (t - l.t) / Math.max(0.3, end - l.t);
    }
    p = Math.max(0, Math.min(1, p));
    if (!pref.wp) p = 1;   // 關掉逐字上色：整句一起亮
    const el = $('.kr-lyrics').querySelectorAll('.kr-ln')[k], o = el && el.querySelector('.o'), ro = el && el.querySelector('.r');
    /* 進度是「唱到第幾個字」的比例，換成那個字在畫面上的實際位置（px）：字寬不一樣（假名、漢字、英文、標點）、
       有平假名注音、一句折成兩行時，用寬度百分比會跟字對不上 */
    const put = (box, q) => { if (!box) return; const t = box.querySelector('.t') || box; box.style.setProperty('--kp', q >= 1 ? '100%' : wipePx(t, q)); };
    put(o, p); put(ro, p);
    subO.classList.add('kp'); put(subO, p);
    subR.classList.add('kp'); put(subR, p);
  }
  /* 量一個 <span class="t"> 裡每個字（不含平假名注音 rt）的右緣，換算成「各行接起來」的橫向座標（跟 box-decoration-break:slice 的背景一致）；
     同一個元素、寬度沒變就沿用上次量的結果 */
  const wipeM = new WeakMap();
  function wipeMap(t) {
    const key = t.textContent + '|' + t.offsetWidth + '|' + t.offsetHeight, c = wipeM.get(t);
    if (c && c.key === key) return c;
    const frags = Array.prototype.slice.call(t.getClientRects()), base = [], xs = [];
    let acc = 0; frags.forEach(f => { base.push(acc); acc += f.width; });
    const fragOf = r => { let bi = 0, bd = 1e9; frags.forEach((f, i) => { const d = Math.abs((r.top + r.bottom) / 2 - (f.top + f.bottom) / 2); if (d < bd) { bd = d; bi = i; } }); return bi; };
    const rg = document.createRange(), tw = document.createTreeWalker(t, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = tw.nextNode())) {
      let pe = n.parentNode, skip = false;
      while (pe && pe !== t) { if (pe.nodeName === 'RT' || pe.nodeName === 'RP') { skip = true; break; } pe = pe.parentNode; }
      if (skip) continue;
      const s = n.nodeValue;
      for (let i = 0; i < s.length; i++) {
        if (/\s/.test(s[i])) continue;
        rg.setStart(n, i); rg.setEnd(n, i + 1);
        const r = rg.getBoundingClientRect(); if (!r.width && !r.height) continue;
        const fi = fragOf(r); xs.push(base[fi] + (r.right - frags[fi].left));
      }
    }
    const out = { key, xs, w: acc };
    wipeM.set(t, out);
    return out;
  }
  function wipePx(t, q) {
    try {
      const m = wipeMap(t), n = m.xs.length; if (!n || !m.w) return (q * 100).toFixed(1) + '%';
      const f = q * n, i = Math.floor(f), x0 = i > 0 ? m.xs[i - 1] : 0, x1 = m.xs[Math.min(n - 1, i)];
      return (x0 + (x1 - x0) * (f - i)).toFixed(1) + 'px';
    } catch (e) { return (q * 100).toFixed(1) + '%'; }
  }
  const loop = () => { tick(false); if (!P.paused() && !closed) raf = requestAnimationFrame(loop); };

  /* ---- 播放控制 ---- */
  audio.addEventListener('playing', () => { if (P === G) alertOff(); });
  audio.addEventListener('play', () => { if (P !== G) return; $('.kr-play').textContent = '❚❚'; if (ctx.onPlay) ctx.onPlay(); syncVideo(true); cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); });
  audio.addEventListener('pause', () => { if (P !== G) return; $('.kr-play').textContent = '▶︎'; syncVideo(false); tick(true); });
  audio.addEventListener('seeked', () => { syncVideo(true); tick(true); });
  audio.addEventListener('loadedmetadata', () => tick(true));
  audio.addEventListener('ended', () => { if (P !== G) return; $('.kr-play').textContent = '▶︎'; if (ktv && ktvOn) ktv.stop(true); });   // 唱完：結算
  const toggle = () => {
    if (P === G && !audio.src) return;
    if (!P.paused()) { P.pause(); return; }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    if (P === Y && ytWant) ytWant.play = true;
    Promise.resolve(P.play()).catch(playFail);
    // iPhone／iPad 有時不讓外面的按鈕叫 YouTube 開始播：1.5 秒還沒動就提示直接點影片
    if (P === Y) setTimeout(() => { if (P === Y && !closed && ytSt() !== 1 && ytSt() !== 3) status(tr('沒有開始播放的話，直接點一下影片上的播放鍵')); }, 1500);
  };
  /* play() 被拒：自動播放限制、音檔不能播（還有備援來源在試就先不說，等 audio 的 error 處理）、換來源中斷（不是錯誤） */
  function playFail(e) {
    const n = e && e.name;
    if (n === 'AbortError' || closed) return;
    if (n === 'NotAllowedError') { status(tr('瀏覽器擋下自動播放，再按一次播放')); return; }
    if (P === G && (srcList.length || (audio.error && audio.error.code !== 1))) return;
    if (n === 'NotSupportedError') status(tr('這個版本的音檔不能播放（找不到或格式不支援）：換一個演唱版本試試'), ['voc', 'report']);
    else status(tr('播放失敗：等一下再試，或換一個演唱版本'), ['retry', 'voc', 'report'], toggle);
  }
  $('.kr-play').addEventListener('click', toggle);
  const seekEl = $('.kr-seek');
  seekEl.addEventListener('input', () => { seeking = true; $('.kr-t0').textContent = fmt(+seekEl.value); });
  seekEl.addEventListener('change', () => { seeking = false; P.seek(+seekEl.value); });
  $('.kr-rate').addEventListener('change', e => { pref.rate = +e.target.value || 1; pref.ptouch = true; savePref(); applyPref(); });
  root.querySelectorAll('[data-tg]').forEach(b => b.addEventListener('click', () => {
    pref[b.dataset.tg] = !pref[b.dataset.tg];
    if (b.dataset.tg !== 'aa') pref.ptouch = true;   // 手動改過：哪一組快速組合都不像時顯示「自訂」
    if (!pref.o && !pref.r && !pref.z) pref.o = true;   // 至少留一種（自動對齊不算）
    if (b.dataset.tg === 'k' && pref.k) pref.o = true;   // 平假名標在原文上
    if (b.dataset.tg === 'ko' && pref.ko) pref.k = pref.o = true;   // 只有平假名：也是畫在原文那一行
    if (b.dataset.tg === 'k' && !pref.k) pref.ko = false;
    savePref();
    if (b.dataset.tg === 'aa') { if (pref.aa) autoAlign(); else unAlign(); }
    applyPref(); if (!trMap && (pref.r || pref.z || pref.k)) loadTr();
  }));
  const updOff = () => { $('.kr-offv').textContent = (off >= 0 ? '+' : '') + off.toFixed(1) + 's'; };
  /* 調過的偏移記在「這份歌詞＋這個音檔」上，下次打開同一首不用再調（最多記 300 首） */
  const offKey = () => lyr.asr ? 'a:' + lyr.asr : lyr.aligned ? 'l:' + lyr.aligned : typeof trId === 'number' && trId ? 'r:' + trId + ':' + (P === Y ? 'y' : 'g') : '';
  const saveOff = () => { const k = offKey(); if (!k) return; pref.offs = pref.offs || {}; delete pref.offs[k]; if (off) pref.offs[k] = off;
    const ks = Object.keys(pref.offs); if (ks.length > 300) delete pref.offs[ks[0]]; savePref(); };
  const loadOff = () => { const k = offKey(); off = (k && pref.offs && +pref.offs[k]) || 0; updOff(); };
  root.querySelectorAll('[data-off]').forEach(b => b.addEventListener('click', () => { off = Math.round((off + +b.dataset.off) * 10) / 10; updOff(); saveOff(); tick(true); }));
  $('.kr-cal').addEventListener('click', () => {
    calib = !calib; wrap.classList.toggle('calib', calib); $('.kr-cal').classList.toggle('on', calib); $('.kr-cal').setAttribute('aria-pressed', calib ? 'true' : 'false');
    status(calib ? tr('點一下現在正在唱的那一句') : '');
  });
  function nvBtn(how) {
    const b = $('.kr-nv'); b.classList.toggle('on', !!pref.novoc); b.setAttribute('aria-pressed', pref.novoc ? 'true' : 'false');
    b.textContent = tr('去人聲') + (pref.novoc && NV_MSG[how] ? ' · ' + tr(NV_MSG[how]) : '');
    b.title = pref.novoc && NV_TIP[how] ? tr(NV_TIP[how]) : tr('去掉人聲，只留伴奏（有官方伴奏就用官方的）');
    preSync();
  }
  $('.kr-nv').addEventListener('click', () => {
    pref.novoc = !pref.novoc; pref.ptouch = true; savePref(); nvBtn();
    if (!cur || optI < 0) return;
    status(''); useOpt(optI, !P.paused(), true, true);
  });
  $('.kr-ab').addEventListener('click', () => {
    const t = P.t(), b = $('.kr-ab');
    if (!ab) { ab = [t, null]; b.classList.add('on'); b.textContent = 'A ' + fmt(t) + ' – ?'; }
    else if (ab[1] == null && t > ab[0] + 1) { ab[1] = t; b.textContent = 'A–B ' + fmt(ab[0]) + '–' + fmt(t); P.seek(ab[0]); }
    else { ab = null; b.classList.remove('on'); b.textContent = 'A–B'; }
    b.setAttribute('aria-pressed', ab ? 'true' : 'false');
    abPlace();
  });

  /* ---- 快速組合（跟唱／練習／KTV）＋「更多設定」折疊 ---- */
  function preMatch() { return Object.keys(PRESETS).find(k => Object.entries(PRESETS[k]).every(([f, v]) => (f === 'rate' ? (+pref.rate || 1) === v : !!pref[f] === v))) || ''; }
  function moreOpen() { return $('.kr-opts').classList.contains('open'); }
  /* A–B 平常在「更多設定」裡；練習組合、或 A–B 正在用但「更多設定」收起來時，搬到外面的常用列 */
  function abPlace() {
    const b = $('.kr-ab'), out = preMatch() === 'prac' || (!!ab && !moreOpen()), host = out ? $('.kr-tgs') : $('.kr-advtg');
    if (b.parentNode === host) return;
    if (out) host.appendChild(b); else host.insertBefore(b, $('.kr-stb'));
  }
  function preSync() {
    const m = preMatch();
    root.querySelectorAll('[data-pre]').forEach(b => { const on = b.dataset.pre === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('.kr-custom').hidden = !!m || !pref.ptouch;
    $('.kr-pdesc').textContent = m ? tr(PDESC[m]) : '';   // 選中的模式下面一行說明（三個詞意思相近，以前只有滑鼠移上去才看得到）
    abPlace();
  }
  const setMore = (on, save) => {
    $('.kr-opts').classList.toggle('open', !!on); $('.kr-opts .kr-morebtn').setAttribute('aria-expanded', on ? 'true' : 'false');
    if (save !== false) { pref.more = !!on; savePref(); }
    abPlace();
  };
  $('.kr-opts .kr-morebtn').addEventListener('click', () => setMore(!moreOpen()));
  /* 畫面上緣被固定的頁首蓋住多少（捲動定位要扣掉） */
  const headH = () => { const h = document.querySelector('.app-head'); if (!h) return 0; const cs = getComputedStyle(h); return /fixed|sticky/.test(cs.position) ? Math.max(0, h.getBoundingClientRect().bottom) : 0; };
  /* KTV：舞台（MV＋字幕）進全螢幕；iPhone 沒有網頁全螢幕，就把舞台捲到最上面並提示橫放 */
  /* 全螢幕一律讓「舞台」（MV＋字幕）進去，字幕才會跟著。不支援網頁全螢幕的裝置（iPhone）改用頁內全螢幕，
     不再交給系統影片播放器（那個畫面看不到字幕）。 */
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const pfsOn = () => $('.kr-stage').classList.contains('kr-pfs');
  const setPfs = on => {
    const st = $('.kr-stage'); st.classList.toggle('kr-pfs', !!on);
    document.documentElement.classList.toggle('kr-pfs-on', !!on);
    if (on) status(tr('已進入全螢幕：把手機橫放，畫面和字幕會比較大'));
  };
  const enterFs = () => {
    const st = $('.kr-stage');
    if (fsEl() || pfsOn()) return;
    const req = st.requestFullscreen || st.webkitRequestFullscreen;
    if (req) {
      let r; try { r = req.call(st); } catch (e) { r = Promise.reject(e); }
      if (r && r.catch) r.catch(() => setPfs(true));
      return;
    }
    setPfs(true);
  };
  const exitFs = () => {
    if (pfsOn()) { setPfs(false); return; }
    const ex = document.exitFullscreen || document.webkitExitFullscreen;
    if (fsEl() && ex) { try { const r = ex.call(document); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  };
  const ktvScreen = enterFs;
  const applyPreset = k => {
    const p = PRESETS[k]; if (!p || !cur) return;
    const nv = !!pref.novoc !== p.novoc;
    Object.assign(pref, p); savePref();
    status('');
    if (nv) { nvBtn(); if (optI >= 0) useOpt(optI, !P.paused(), true, true); }
    applyPref(); if (!trMap && (pref.r || pref.z || pref.k)) loadTr();
    if (k === 'prac') status(tr('練習：速度調成 0.75 倍，難的段落可以按「A–B」重複'));
    else if (k === 'ktv') ktvScreen();
  };
  root.querySelectorAll('[data-pre]').forEach(b => b.addEventListener('click', () => applyPreset(b.dataset.pre)));
  /* 狀態列的處理按鈕 */
  $('.kr-alert').addEventListener('click', e => {
    const b = e.target.closest('[data-sa]'); if (!b) return;
    const a = b.dataset.sa;
    if (a === 'retry') { const f = stAgain; alertOff(); if (f) f(); }
    else if (a === 'reload') location.reload();
    else if (a === 'voc') { setMore(true); try { $('.kr-voc').focus(); } catch (er) {} }
    else if (a === 'game') {
      const g = opts.findIndex(o => o.k === 'g' && o.v && o.v[1] !== 'i'); if (g < 0) return;
      alertOff(); $('.kr-voc').value = String(g); $('.kr-voc').dispatchEvent(new Event('change'));
    }
  });
  /* 手機：打開一首歌之後，第一個畫面要看得到歌詞框開頭（迷你播放列、底部導覽是固定在下面的，要扣掉）。
     只捲「剛好夠」的距離，而且「目前這首＋換一首」那一列（再不行就舞台頂端）不會被捲到頁首後面 */
  /* 歌詞、分部面板、狀態列是陸續出現的（會把歌詞框往下推），所以前 6 秒每 0.7 秒再對一次；使用者一摸螢幕／滾輪就停 */
  let revTok = 0;
  const revStop = () => { revTok++; ['touchstart', 'wheel', 'keydown'].forEach(ev => window.removeEventListener(ev, revStop)); };
  const revealLyrics = deep => {
    if (!mobile() || closed) return;
    revStop(); const tok = revTok, t0 = Date.now();
    ['touchstart', 'wheel', 'keydown'].forEach(ev => window.addEventListener(ev, revStop, { passive: true }));
    let first = true;
    const step = () => {
      if (tok !== revTok || closed || !root.isConnected) return;
      if (wrap.classList.contains('picking')) { revStop(); return; }
      if (first && deep && (window.scrollY || 0) > 40) { revStop(); return; }   // 使用者已經自己捲過：不要搶
      let bottom = innerHeight;
      document.querySelectorAll('.amp-mini,.dock,.m-dock').forEach(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        if (r.height && cs.display !== 'none' && cs.visibility !== 'hidden' && /fixed|sticky/.test(cs.position) && r.top > innerHeight / 2) bottom = Math.min(bottom, r.top); });
      const top = headH() + 8, need = $('.kr-lyrics').getBoundingClientRect().top + 280 - bottom;   // 280：約 3 句歌詞
      if (need > 0) {
        const ft = $('.kr-fold').getBoundingClientRect().top, stt = $('.kr-stage').getBoundingClientRect().top;
        const dy = Math.min(need, Math.max(ft - top >= need ? ft - top : stt - top, 0));
        if (dy > 0) window.scrollBy({ top: dy, behavior: first && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
      }
      first = false;
      if (Date.now() - t0 < 6000) setTimeout(step, 700); else revStop();
    };
    setTimeout(step, 320);
  };
  $('.kr-lyrics').addEventListener('click', e => {
    const el = e.target.closest('.kr-ln[data-i]'); if (!el) return;
    const l = lyr.lines[+el.dataset.i];
    if (l && parts && parts.click(+el.dataset.i)) return;   // 編輯分部中：點歌詞是套用角色，不跳播放位置
    if (!l || l.t == null) return;
    if (calib) { off = Math.round((l.t - P.t() - LEAD) * 10) / 10; updOff(); saveOff(); calib = false; wrap.classList.remove('calib'); $('.kr-cal').classList.remove('on'); status(''); tick(true); return; }
    P.seek(Math.max(0, l.t - off)); if (P.paused()) toggle();
  });
  $('.kr-voc').addEventListener('change', e => { useOpt(+e.target.value, !P.paused()); const sc = asrSrc(); if (lyr.asr && sc && sc.key !== lyr.asr) useAsr(true); });   // AI 辨識的歌詞跟著演唱版本換
  $('.kr-mvsel').addEventListener('change', e => { pref.mv = e.target.value; savePref(); showMv(pref.mv); });
  $('.kr-lyr').addEventListener('change', e => (e.target.value === 'asr' ? useAsr() : useLyrics(+e.target.value)));
  $('.kr-fs').addEventListener('click', () => { (fsEl() || pfsOn()) ? exitFs() : enterFs(); });
  const onKey = e => {
    if (closed || !root.isConnected) return;
    const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if (e.key === 'Escape' && pfsOn()) { setPfs(false); return; }
    if (e.key === 'Escape' && wrap.classList.contains('picking')) { fold(true); return; }
    if (e.key === ' ' && cur) { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowLeft' && cur) { P.seek(Math.max(0, P.t() - 5)); }
    else if (e.key === 'ArrowRight' && cur) { P.seek(Math.min(P.d() || 0, P.t() + 5)); }
  };
  document.addEventListener('keydown', onKey);

  /* ---- 選一首歌 ---- */
  function select(id, user) {
    const s = SONGS.find(x => x.id === id); if (!s) return;
    if (ktv && cur && cur.id !== id) ktv.reset();   // 換歌：評分歸零（麥克風繼續開著）
    cur = s; ab = null; $('.kr-ab').classList.remove('on'); $('.kr-ab').textContent = 'A–B'; $('.kr-ab').setAttribute('aria-pressed', 'false'); abPlace();
    setReady(true);
    P.pause();
    root.querySelectorAll('.kr-song').forEach(b => b.classList.toggle('on', +b.dataset.id === id));
    const jk = s.jkt ? ctx.asset + '/music/jacket/' + s.jkt + '/' + s.jkt + '.webp' : '';
    $('.kr-jk').src = jk; $('.kr-jk').referrerPolicy = 'no-referrer'; $('.kr-bg').style.backgroundImage = jk ? 'url("' + jk + '")' : '';
    $('.kr-title').textContent = s.title + (s.composer ? ' · ' + s.composer : '');
    // 演唱版本：伴奏優先（練歌用），再來 SEKAI、虛擬歌手…
    vocs = (VOC[s.id] || [[s.abnS, 's', 'SEKAI 版', []], [s.abnV, 'v', '虛擬歌手版', []]].filter(v => v[0])).slice()
      .sort((a, b) => (TYPE_ORDER[a[1]] ?? 9) - (TYPE_ORDER[b[1]] ?? 9));
    // 版本名統一成中文（資料裡混著「バーチャル・シンガーver.」「虛擬歌手ver.」「セカイver.」），角色名一律用 ctx.names 的中文名
    // 其他版本：愚人節、伴奏、翻唱、聯動、劇場版、連線演唱會（DAY1／DAY2、晝場／夜場）也換成固定的中文名，英日介面才查得到官方叫法
    const VN = [[/^(バーチャル・シンガー|虛擬歌手|Virtual Singer) ?ver\.$/i, '虛擬歌手版'], [/^(セカイ|「世界」|SEKAI) ?ver\.$/i, 'SEKAI 版'], [/^(アナザーボーカル|Another Vocal) ?ver\.$/i, 'Another Vocal ver.'],
      [/^(愚人節|エイプリルフール|April Fools?'?) ?ver\.$/i, '愚人節版'], [/^(Inst\.?|インスト|Instrumental) ?ver\.$/i, '伴奏版'], [/^(カバー|翻唱|Cover) ?ver\.$/i, '翻唱版'],
      [/^(偶像夢幻祭2?聯動|あんさんぶるスターズ.*コラボ|Ensemble Stars.*Crossover) ?ver\.$/i, '偶像夢幻祭2聯動版'], [/^(「劇場版世界計畫」|「劇場版プロジェクトセカイ」|COLORFUL STAGE! The Movie) ?ver\.$/i, '「劇場版世界計畫」版']];
    const CL = /^(コネクトライブ|連線演唱會|Connect Live) ?(?:[(（] ?(DAY ?1|DAY ?2|DAY ?1\/DAY ?2) ?(昼|晝|夜|Day|Night)?[)）])? ?ver\.$/i;
    const vLabel = n => {
      for (const [re, to] of VN) if (re.test(n)) return tr(to);
      const c = n.match(CL);
      if (c) { const d = c[2] ? c[2].replace(/ /g, '').toUpperCase() : '', h = c[3] ? (/^(昼|晝|Day)$/i.test(c[3]) ? '晝場' : '夜場') : ''; return tr(!d ? '連線演唱會版' : h ? '連線演唱會 ' + d + ' ' + h + '版' : '連線演唱會 ' + d + ' 版'); }
      const u = n.match(/^(.*[㐀-鿿].*?) ?ver\.$/);   // 團體版本（「25點，Nightcord見。ver.」）：名稱照介面語言換，後面接 ver.
      return u ? tr(u[1]) + ' ver.' : n;
    };
    const vName = v => vLabel(String(v[2] || '')) + ((v[3] || []).length ? '：' + v[3].map(i => (ctx.names || {})[i] || CH_JP[i] || '#' + i).join('、') : '');
    // 版本清單：完整版（YouTube：原曲 MV、各演唱版本的完整音源）＋ 遊戲版（每個演唱版本）
    const y = YTD[s.id] || {};
    opts = [];
    if (y.m) opts.push({ k: 'y', vid: y.m[0], len: y.m[1], alts: y.m.slice(2), v: vocs.find(v => v[1] === 'o' || v[1] === 'v') || null, name: tr('原曲 MV') });
    vocs.forEach(v => { const e = y.v && y.v[v[0]]; if (e && !(y.m && e[0] === y.m[0])) opts.push({ k: 'y', vid: e[0], len: e[1], alts: e.slice(2), v, name: vName(v) }); });
    const nY = opts.length;
    vocs.forEach(v => opts.push({ k: 'g', abn: v[0], v, name: vName(v) }));
    const og = (lab, a, b) => a < b ? `<optgroup label="${esc(lab)}">` + opts.slice(a, b).map((o, j) => `<option value="${a + j}">${esc(o.name)}${o.len ? ' · ' + fmt(o.len) : ''}</option>`).join('') + '</optgroup>' : '';
    const gv = opts.slice(nY); opts = opts.slice(0, nY).concat(gv.filter(o => o.v[1] !== 'a'), gv.filter(o => o.v[1] === 'a')); const nA = opts.length;
    const fa = opts.findIndex(o => o.k === 'g' && o.v[1] === 'a'), ga = fa < 0 ? nA : fa;
    $('.kr-voc').innerHTML = og(tr('完整版（YouTube）'), 0, nY) + og(tr('遊戲版（約 2 分鐘）'), nY, ga) + og('Another Vocal（' + tr('遊戲版') + '）', ga, nA);
    const gs = opts.findIndex(o => o.k === 'g' && o.v[1] === 's'), gn = opts.findIndex(o => o.k === 'g' && o.v[1] !== 'i');
    // 預設遊戲版（AI 辨識的歌詞時間軸剛好對得上）；使用者自己選過完整版才記住用完整版
    const avAll = pref.av ? opts.map((o, i) => o.k === 'g' && o.v[1] === 'a' ? i : -1).filter(i => i >= 0) : [];
    const avMine = pref.av > 0 ? avAll.filter(i => (opts[i].v[3] || []).indexOf(pref.av) >= 0) : [];
    const avI = avMine.length ? avMine[0] : avAll.length ? avAll[0] : -1;
    const oi = avI >= 0 ? avI : nY && pref.full === true ? 0 : (gs >= 0 ? gs : gn >= 0 ? gn : nY);
    // 畫面（遊戲版用）：有哪幾種 MV 就列哪幾種
    const kinds = [MVO.has(s.id) && ['orig', tr('原版 MV')], MVS.has(s.id) && ['sekai', tr('2D MV')], ['none', tr('封面')]].filter(Boolean);
    $('.kr-mvsel').innerHTML = kinds.map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('');
    $('.kr-mvsel').value = kinds.some(k => k[0] === pref.mv) ? pref.mv : kinds[0][0];
    status(''); alertOff();
    cands = []; trId = 0; alignTok++; fullLyr = null;   // 先清掉上一首的歌詞，免得 useOpt 拿舊歌詞去對新歌
    effK = ''; if (opts[oi]) { $('.kr-voc').value = String(oi); useOpt(oi, false, true); }
    findLyrics(s, opts[oi] ? opts[oi].v : null);
    spIndex();   // Sekaipedia 歌詞索引（約 12 KB，練歌房只載一次）
    if (user && ctx.onSong) ctx.onSong(s.id);
  }

  /* ---- 載入資料 ---- */
  status(tr('載入歌曲清單…'));
  Promise.all([import(ctx.scData('songs-index.js')), import(ctx.scData('karaoke-index.js')).catch(() => ({})), import(ctx.scData('karaoke-yt.js')).catch(() => ({}))]).then(([si, ki, yi]) => {
    if (closed) return;
    SONGS = (si.SONGS || []).slice().sort((a, b) => (b.published || 0) - (a.published || 0));
    VOC = ki.VOC || {}; MVO = new Set(ki.MV_O || []); MVS = new Set(ki.MV_S || []); YTD = yi.YT || {};
    // 完整版伴奏：VocaDB 沒登的，Worker 用 YouTube Data API 搜到的補進來（去人聲時完整版直接換播伴奏影片）
    if (ctx.api) fetch(ctx.api + '/lyrics/yt-inst', tmo(15000)).then(r => (r.ok ? r.json() : null)).then(d => {
      Object.entries((d && d.map) || {}).forEach(([id, v]) => { if (YTD[id] && !YTD[id].i && Array.isArray(v) && v[0]) YTD[id].i = [String(v[0]), +v[1] || 0]; });
    }).catch(() => {});
    if (ctx.api) fetch(ctx.api + '/lyrics/asr-list', tmo(15000)).then(r => (r.ok ? r.json() : null)).then(d => {
      if (closed) return;
      const byAbn = {}; for (const id in VOC) (VOC[id] || []).forEach(v => { byAbn[v[0]] = +id; });
      SONGS.forEach(x => { [x.abnS, x.abnV].forEach(a => { if (a && !byAbn[a]) byAbn[a] = x.id; }); });   // 沒有演唱版本清單的歌：用歌曲索引的音檔名
      const byVid = {}; for (const id in YTD) { const y = YTD[id] || {}; if (y.m) byVid[y.m[0]] = +id; Object.values(y.v || {}).forEach(e => { byVid[e[0]] = +id; }); }
      ((d && d.abn) || []).forEach(a => asrMark(byAbn[a] || songOfAbn(a), 'g'));
      ((d && d.yt) || []).forEach(v => asrMark(byVid[v] || songOfVid(v), 'y'));
      renderUnits(); renderList();
    }).catch(() => {});
    status(''); renderList();
    if (ctx.startId && SONGS.some(s => s.id === +ctx.startId)) { select(+ctx.startId, false); fold(true); revealLyrics(true); } else fold(!mobile() ? false : true);
  }).catch(() => status(offline() ? tr('網路好像斷了，歌曲清單載不到：連上網路後重新整理') : tr('歌曲清單載不到：重新整理再試一次，還是不行請回報'), ['reload', 'report']));
  setMore(!!pref.more, false); applyStyle(); applyPref(); updOff(); nvBtn(); ktvBtn();

  return {
    select: id => select(+id, false),
    pause: () => P.pause(),
    dispose() {
      try { if (wrap.classList.contains('picking')) document.documentElement.style.overflow = ''; document.documentElement.classList.remove('kr-picking'); } catch (e) {}
      closed = true; cancelAnimationFrame(raf); clearInterval(ytPoll); ytTok++; revStop();
      try { if (yt && yt.destroy) yt.destroy(); } catch (e) {}
      try { if (ktv) ktv.dispose(); } catch (e) {}
      try { if (parts) parts.dispose(); } catch (e) {}   // 離開練歌房：釋放麥克風、斷開評分節點
      try { if (ac) ac.close(); } catch (e) {}
      document.removeEventListener('keydown', onKey);
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {}
      try { video.pause(); video.removeAttribute('src'); video.load(); } catch (e) {}
      if (document.fullscreenElement && root.contains(document.fullscreenElement)) document.exitFullscreen().catch(() => {});
      document.documentElement.classList.remove('kr-pfs-on');
      root.innerHTML = '';
    },
  };
}
