/* 聊天頁播歌的曲目比對（play_music 工具）。純函式：不抓檔、不碰資料庫，資料由呼叫端給。比對本身在 js/musicpick.js（瀏覽器的直接指令也用它）。
   const db = musicDb(HI_VOCALS, HI_OUTSIDE, SONG_ALIAS, SONG_META)   data/ 同名檔的內容
   const r = pickMusic(db, input, { self, now, rand })            self：這個對話的角色 id
     → { ok, action, tracks, full, exact, note, error }
       exact=false：找不到完全符合的，tracks 是最接近的，note 說明差在哪；ok=false：連接近的都沒有，note 是原因；
       error：參數看不懂（讓模型改參數再叫一次）
   musicPart(r) → 訊息裡的 PART { t:'music', action, full, tracks:[{ id, vocal_id, title, singers, type, chars, cover, bpm, fil, tw, jp }] }
                  前端 js/himusic.js：剛收到用 run(part)，畫卡片用 renderCard(part)
   musicText(r) → 給模型的 tool_result 文字（只有歌名、演唱者、版本與說明，沒有網址）
   MUSIC_TOOL   → 工具定義（唯一來源是 js/hitools.js，這裡轉出去給 tests/himusic.mjs） */
import * as SS from '../../js/songsearch.js';
import { make, PICK, CTRL } from '../../js/musicpick.js';
import { HI_TOOLS } from '../../js/hitools.js';

export const MUSIC_TOOL = HI_TOOLS.find(t => t.name === 'play_music');

export { PICK, CTRL };
export const { musicDb, readChars, findSongs, pickMusic } = make(SS), TNAME = make(SS).TNAME;

export const musicPart = r => ({ t: 'music', action: r.action, full: !!r.full, tracks: r.tracks });
/* did：前端做完回來的 { ok, code, note, now… }。有它就以它為準：選到歌不等於放出來了 */
export function musicText(r, did) {
  const o = { ok: r.ok, action: r.action };
  if (r.tracks.length) { o.exact = r.exact; if (!did) o.playing = r.full ? '完整版' : '精華約 30 秒'; o.tracks = r.tracks.map(t => ({ title: t.title, singers: t.singers.join('、'), version: TNAME[t.type], id: t.id, jp_only: t.jp ? '日服先行，台服還沒有這個版本' : undefined })); }
  if (r.note) o.note = r.note;
  if (did) { const n = [r.note, did.note].filter(Boolean).join('；'); Object.assign(o, did); if (n) o.note = n; }
  return JSON.stringify(o);
}
