/* 單一 JSON 檔的持久化（Node 版介接層用）：延遲寫回、原子換檔。
   上百個伺服器、數萬使用者都還撐得住；要再大再換 SQLite，介面不必動。 */

import fs from 'node:fs';
import path from 'node:path';
import { MemoryStore } from './store.js';

export class FileStore extends MemoryStore {
  constructor(file, { debounceMs = 5000 } = {}) {
    super();
    this.file = file;
    this.debounceMs = debounceMs;
    this._timer = null;
    this._saving = null;
    this.load();
  }
  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const d = JSON.parse(raw);
      this.data = { users: d.users || {}, guilds: d.guilds || {}, global: d.global || {} };
    } catch (e) {
      if (e.code !== 'ENOENT') {
        console.error('[store] 讀取失敗，改用空資料:', e.message);
        // 檔案壞了（寫到一半斷電、手動改壞）：先留一份備份。以前直接用空資料，下一次寫入就把所有玩家紀錄蓋掉、救不回來
        try { fs.copyFileSync(this.file, this.file + '.bad'); } catch {}
      }
    }
  }
  /* 有改動就排一次延遲寫入；連續操作只會寫一次 */
  touch() {
    this.dirty = true;
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.save().catch(e => console.error('[store] 寫入失敗:', e.message)); }, this.debounceMs);
    if (this._timer.unref) this._timer.unref();
  }
  user(gid, uid) { const u = super.user(gid, uid); this.touch(); return u; }
  guild(gid) { const g = super.guild(gid); this.touch(); return g; }
  global(k, init) { const v = super.global(k, init); this.touch(); return v; }
  /* 網站管理的清除／復原（removeGuild、restoreGuild、dropTrash）沿用 MemoryStore：快照收在 global['trash-data'][gid]，
     跟其他資料一起寫進同一個 JSON 檔（重開機也還在）；那幾個方法內部都會呼叫 touch()，這裡不必再覆寫。 */
  /* 排隊寫：延遲寫入與關機時的 close() 可能同時進來，兩邊同時寫同一個 .tmp 再 rename 會互相踩到 */
  save() {
    const run = () => this._write();
    return (this._saving = (this._saving || Promise.resolve()).then(run, run));
  }
  async _write() {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      await fs.promises.writeFile(tmp, JSON.stringify(this.data));
      await fs.promises.rename(tmp, this.file);
    } catch (e) {
      this.dirty = true;   // 寫失敗（磁碟滿、權限）：標回「有改動」，下次 touch 或關機時再寫；以前旗標已清，close() 會直接跳過
      throw e;
    }
  }
  async close() { if (this._timer) { clearTimeout(this._timer); this._timer = null; } await this.save(); }
}
