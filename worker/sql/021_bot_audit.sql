-- 2026-12 機器人管理（/api/botadmin/*）的稽核紀錄：改設定、改機器人狀態、離開／清除／復原／封鎖伺服器，
-- 以及站台擁有者用車隊頁 as= 模式代管菜根伺服器的每一次寫入，都先寫一列 started 再去呼叫機器人，
-- 結束後改成 ok／fail／unknown（逾時不知道機器人做了沒）。寫不進去就整個操作不做。
-- 不放進 admin_log：那張的每一列都會被 AI 每日額度與費用報表算進去。
-- Worker 第一次用到時會自己 CREATE … IF NOT EXISTS（src/botadm-core.js 的 ensureBotAudit），沒跑這支也不會壞；
-- 這裡是同一份結構的紀錄，可重跑。超過 400 天的列由 Worker 寫入時順手清掉。
-- 執行：npx wrangler d1 execute pjsk-users --remote --file=sql/021_bot_audit.sql
CREATE TABLE IF NOT EXISTS bot_audit (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,           -- 秒
  user_id TEXT NOT NULL,
  user_name TEXT,                -- 當時的站上名稱
  dc_id TEXT,                    -- 當時的 Discord id（可空）
  as_role TEXT NOT NULL,         -- owner | admin
  bot TEXT NOT NULL,             -- sekai | caigen
  gid TEXT,                      -- 全域動作（presence）為 NULL
  guild_name TEXT,
  action TEXT NOT NULL,          -- setting | presence | leave | clear | restore | block | unblock | car
  key TEXT,                      -- 設定鍵；action=car 時是代理路徑
  before_json TEXT,              -- 截 2000 字
  after_json TEXT,               -- 截 2000 字
  reason TEXT,                   -- 截 200 字
  ip TEXT,                       -- ipKey()：IPv4 全、IPv6 /64
  status TEXT NOT NULL,          -- started | ok | fail | unknown
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_bot_audit_at ON bot_audit(at);
CREATE INDEX IF NOT EXISTS idx_bot_audit_g ON bot_audit(bot, gid, at);
