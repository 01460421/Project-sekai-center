/* 伺服器（5）：歡迎訊息、關鍵字自動反應、指令清單、設定、機器人統計 */

import { str, sub, channel as channelOpt, bool } from '../core/opts.js';
import { embed, select, cid, COLORS, mention, num, clean, ts } from '../core/ui.js';
import { CATEGORIES } from '../core/registry.js';
import { STYLES, DEFAULT_NAME } from './11-ai.js';
import { validateSetting, applySetting } from '../core/settings-schema.js';

/* 設定一律經過 core/settings-schema.js 驗證與寫入（網站管理也用同一份），斜線指令這裡只負責把選項轉成值、組回覆。
   回傳 null＝成功；否則是給使用者看的錯誤訊息 */
function setAll(ctx, pairs) {
  const checked = [];
  for (const [key, value] of pairs) { const r = validateSetting(key, value); if (!r.ok) return r.message; checked.push([key, r.value]); }
  const g = ctx.g();
  for (const [key, value] of checked) applySetting(g, key, value);
  ctx.store.touch();
  return null;
}

/* ---------- 歡迎訊息 ---------- */
/* 取代值用函式給：伺服器名稱裡有 $&、$1 這類字樣時，字串形式的 replace 會把它當成特殊樣式展開 */
const fillWelcome = (text, uid, server) => String(text).replace(/\{user\}/g, () => mention(uid)).replace(/\{server\}/g, () => server || '本伺服器');
/* 歡迎訊息的文字是管理員（或網站）填的：只允許 @ 到使用者，免得一句 @everyone 打擾整個伺服器 */
const welcomeMsg = (text, uid, server) => ({ content: fillWelcome(text, uid, server), allowed_mentions: { parse: ['users'] } });
const welcome = {
  name: 'welcome', description: '設定新成員歡迎訊息（{user} 會換成 @ 對方，{server} 換成伺服器名）', category: 'server', admin: true,
  options: [sub('set', '設定', [channelOpt('channel', '發到哪個頻道', { required: true }), str('text', '訊息內容', { required: true, maxLen: 300 })]), sub('off', '關閉'), sub('test', '測試一次')],
  async run(ctx) {
    const s = ctx.settings;
    if (ctx.sub === 'off') { setAll(ctx, [['welcomeChannel', ''], ['welcomeText', '']]); return ctx.reply({ content: '已關閉歡迎訊息。', ephemeral: true }); }
    if (ctx.sub === 'test') { if (!s.welcomeChannel) return ctx.reply({ content: '還沒設定。', ephemeral: true }); await ctx.send(s.welcomeChannel, welcomeMsg(s.welcomeText, ctx.user.id, ctx.guildName)); return ctx.reply({ content: '已送出測試訊息。', ephemeral: true }); }
    const ch = ctx.opt('channel'); if (!ch) return ctx.reply({ content: '請選頻道。', ephemeral: true });
    const err = setAll(ctx, [['welcomeChannel', String(ch.id)], ['welcomeText', String(ctx.opt('text') || '歡迎 {user} 加入 {server}！').slice(0, 300)]]);
    if (err) return ctx.reply({ content: err, ephemeral: true });
    await ctx.reply({ content: `已設定：<#${ch.id}>\n${clean(s.welcomeText)}`, ephemeral: true });
  },
  events: {
    async memberJoin(bot, m) {
      const s = bot.store.guild(m.guildId).settings;
      if (!s.welcomeChannel || !s.welcomeText) return;
      await bot.send(s.welcomeChannel, welcomeMsg(s.welcomeText, m.userId, m.guildName));
    },
  },
};

/* ---------- 自動反應 ---------- */
const autoreact = {
  name: 'autoreact', description: '關鍵字自動反應：訊息包含某個詞時機器人加上表情', category: 'server', admin: true,
  options: [sub('add', '新增', [str('keyword', '關鍵字', { required: true, maxLen: 30 }), str('emoji', '表情（Unicode 或 <:name:id>）', { required: true, maxLen: 60 })]), sub('remove', '移除', [str('keyword', '關鍵字', { required: true, maxLen: 30 })]), sub('list', '列出全部')],
  async run(ctx) {
    const s = ctx.settings; const map = { ...(s.autoreact || {}) };
    if (ctx.sub === 'add') {
      if (Object.keys(map).length >= 30) return ctx.reply({ content: '最多 30 個。', ephemeral: true });
      map[String(ctx.opt('keyword')).toLowerCase()] = String(ctx.opt('emoji'));
      const err = setAll(ctx, [['autoreact', map]]); if (err) return ctx.reply({ content: err, ephemeral: true });
      return ctx.reply({ content: `已新增：「${clean(ctx.opt('keyword'))}」→ ${ctx.opt('emoji')}`, ephemeral: true });
    }
    if (ctx.sub === 'remove') { delete map[String(ctx.opt('keyword')).toLowerCase()]; setAll(ctx, [['autoreact', map]]); return ctx.reply({ content: '已移除。', ephemeral: true }); }
    const list = Object.entries(map);
    await ctx.reply({ content: list.length ? list.map(([k, e]) => `・${clean(k)} → ${e}`).join('\n') : '沒有設定任何自動反應。', ephemeral: true });
  },
  events: {
    async messageCreate(bot, m) {
      if (m.isBot || m.guildId === 'dm') return;
      const map = bot.store.guild(m.guildId).settings.autoreact || {};
      const text = String(m.content || '').toLowerCase(); let n = 0;
      for (const [k, e] of Object.entries(map)) if (text.includes(k) && n++ < 3) await m.react(e).catch(() => {});
    },
  },
};

/* ---------- 指令清單 ---------- */
function helpEmbed(reg, cat) {
  const byCat = reg.byCategory();
  if (cat && CATEGORIES[cat]) {
    const c = CATEGORIES[cat];
    return embed({ title: `${c.emoji} ${c.name}（${byCat[cat].length}）`, color: COLORS.brand, description: byCat[cat].map(f => `**/${f.name}**　${f.description}`).join('\n') });
  }
  return embed({ title: `📖 指令清單・共 ${reg.size} 個功能`, color: COLORS.brand, description: Object.entries(CATEGORIES).map(([k, c]) => `${c.emoji} **${c.name}**（${byCat[k].length}）　${byCat[k].slice(0, 6).map(f => `/${f.name}`).join(' ')}${byCat[k].length > 6 ? ' …' : ''}`).join('\n'), footer: '用下方選單看各分類的完整說明' });
}
const help = {
  name: 'help', description: '指令清單：依分類查看全部功能', category: 'server', guildOnly: false,
  options: [str('category', '分類', { choices: Object.entries(CATEGORIES).map(([k, c]) => [`${c.emoji} ${c.name}`, k]) })],
  async run(ctx) {
    await ctx.reply({ embeds: [helpEmbed(ctx.bot.registry, ctx.opt('category'))], components: [select({ id: cid('help', 'cat'), placeholder: '選擇分類', options: [{ label: '總覽', value: 'all' }, ...Object.entries(CATEGORIES).map(([k, c]) => ({ label: c.name, value: k, emoji: c.emoji }))] })] });
  },
  selects: { async cat(ctx) { await ctx.update({ embeds: [helpEmbed(ctx.bot.registry, ctx.values[0] === 'all' ? null : ctx.values[0])], components: ctx.message ? ctx.message.components : [] }); } },
};

/* ---------- 設定 ---------- */
const settings = {
  name: 'settings', description: '伺服器設定：經驗值開關、貨幣名稱、問答獎勵、AI 對話的個性、固定頻道', category: 'server', admin: true,
  options: [sub('show', '顯示目前設定'), sub('xp', '聊天經驗值開關', [bool('enabled', '開啟或關閉', { required: true })]), sub('currency', '貨幣名稱', [str('name', '例如 水晶、金幣、貓罐頭', { required: true, maxLen: 8 })]), sub('quizreward', '答對一題的獎勵', [str('amount', '數字', { required: true, maxLen: 5 })]),
    sub('ai', 'AI 對話（/chat、@機器人）：開關、個性風格、名字、額外人設', [bool('enabled', '開啟或關閉'), str('style', '個性風格', { choices: Object.entries(STYLES).map(([k, v]) => [v[0], k]) }), str('name', `機器人自稱的名字（預設 ${DEFAULT_NAME}）`, { maxLen: 12 }), str('persona', '額外人設，例如「是這個伺服器的吉祥物，最愛珍奶」；輸入 清除 移除', { maxLen: 300 })]),
    sub('channel', '固定頻道：限制機器人只在指定頻道回應（管理員指令不受限）', [str('action', '動作', { required: true, choices: [['新增頻道', 'add'], ['移除頻道', 'remove'], ['清除限制（所有頻道都能用）', 'clear'], ['查看', 'list']] }), channelOpt('channel', '頻道（新增／移除時要選）')])],
  async run(ctx) {
    const s = ctx.settings;
    if (ctx.sub === 'channel') {
      const act = ctx.opt('action'); const ch = ctx.opt('channel');
      if (act === 'clear') { setAll(ctx, [['channels', []]]); return ctx.reply({ content: '已清除限制，所有頻道都能使用機器人。', ephemeral: true }); }
      if (act === 'add' || act === 'remove') {
        if (!ch) return ctx.reply({ content: '請選一個頻道。', ephemeral: true });
        let list = Array.isArray(s.channels) ? [...s.channels] : [];
        if (act === 'add') { if (!list.includes(String(ch.id))) list.push(String(ch.id)); list = list.slice(0, 25); }   // 滿 25 個再加：跟以前一樣截掉多的
        else list = list.filter(id => id !== String(ch.id));
        const err = setAll(ctx, [['channels', list]]); if (err) return ctx.reply({ content: err, ephemeral: true });
      }
      s.channels = Array.isArray(s.channels) ? s.channels : [];
      return ctx.reply({ content: s.channels.length ? `機器人只在這些頻道回應：${s.channels.map(id => `<#${id}>`).join('、')}\n（管理員的設定指令不受限；其他頻道用指令會收到提示）` : '目前沒有限制，所有頻道都能使用機器人。', ephemeral: true });
    }
    if (ctx.sub === 'ai') {
      s.ai = { enabled: true, style: 'lively', persona: '', name: '', ...(s.ai || {}) };
      const pairs = [];
      if (ctx.opt('enabled') != null) pairs.push(['ai.enabled', !!ctx.opt('enabled')]);
      if (ctx.opt('style') && STYLES[ctx.opt('style')]) pairs.push(['ai.style', ctx.opt('style')]);
      if (ctx.opt('name') != null) pairs.push(['ai.name', String(ctx.opt('name')).trim().slice(0, 12)]);
      if (ctx.opt('persona') != null) { const p = String(ctx.opt('persona')).trim(); pairs.push(['ai.persona', p === '清除' ? '' : p.slice(0, 300)]); }
      const err = setAll(ctx, pairs); if (err) return ctx.reply({ content: err, ephemeral: true });
      const a = s.ai;
      const changed = pairs.map(([k]) => k === 'ai.enabled' ? `AI 對話 ${a.enabled ? '開啟' : '關閉'}` : k === 'ai.style' ? `風格「${STYLES[a.style][0]}」` : k === 'ai.name' ? `名字「${a.name || DEFAULT_NAME}」` : (a.persona ? '額外人設已更新' : '額外人設已清除'));
      const status = `AI 對話：${a.enabled ? '開啟' : '關閉'}${ctx.bot.ai ? '' : '（主機尚未設定 ANTHROPIC_API_KEY，開了也不會回話）'}\n名字：${clean(a.name || DEFAULT_NAME)}　風格：${STYLES[a.style] ? STYLES[a.style][0] : a.style}\n額外人設：${a.persona ? clean(a.persona) : '（無）'}`;
      return ctx.reply({ content: (changed.length ? `已更新：${changed.join('、')}\n\n` : '') + status, ephemeral: true });
    }
    if (ctx.sub === 'xp') { setAll(ctx, [['xp', !!ctx.opt('enabled')]]); return ctx.reply({ content: `聊天經驗值：${s.xp ? '開啟' : '關閉'}`, ephemeral: true }); }
    if (ctx.sub === 'currency') { const err = setAll(ctx, [['currency', String(ctx.opt('name')).slice(0, 8)]]); if (err) return ctx.reply({ content: err, ephemeral: true }); return ctx.reply({ content: `貨幣名稱改為「${clean(s.currency)}」`, ephemeral: true }); }
    if (ctx.sub === 'quizreward') { const n = parseInt(ctx.opt('amount'), 10); if (!(n >= 0 && n <= 1000)) return ctx.reply({ content: '請輸入 0～1000 的數字。', ephemeral: true }); setAll(ctx, [['quizReward', n]]); return ctx.reply({ content: `問答獎勵改為 ${n}`, ephemeral: true }); }
    await ctx.reply({ embeds: [embed({ title: '⚙️ 伺服器設定', color: COLORS.grey, fields: [{ name: '聊天經驗值', value: s.xp ? '開啟' : '關閉', inline: true }, { name: '貨幣', value: s.currency, inline: true }, { name: '問答獎勵', value: String(s.quizReward), inline: true }, { name: '歡迎訊息', value: s.welcomeChannel ? `<#${s.welcomeChannel}>` : '關閉', inline: true }, { name: '自動反應', value: `${Object.keys(s.autoreact || {}).length} 個`, inline: true }, { name: 'AI 對話', value: `${s.ai && s.ai.enabled === false ? '關閉' : '開啟'}・${(s.ai && s.ai.name) || DEFAULT_NAME}・${STYLES[(s.ai && s.ai.style) || 'lively'] ? STYLES[(s.ai && s.ai.style) || 'lively'][0] : s.ai.style}`, inline: true }, { name: '固定頻道', value: s.channels && s.channels.length ? s.channels.map(id => `<#${id}>`).join('、') : '不限', inline: true }] })], ephemeral: true });
  },
};

/* ---------- 機器人統計 ---------- */
const botstats = {
  name: 'botstats', description: '機器人統計：上線時間、用量、最熱門的指令', category: 'server', guildOnly: false,
  async run(ctx) {
    const st = ctx.bot.stats; const g = ctx.guildId !== 'dm' ? ctx.g().stats : null;
    const top = Object.entries((g || st).byCommand).sort((a, b) => b[1] - a[1]).slice(0, 8);
    await ctx.reply({ embeds: [embed({ title: '🤖 機器人統計', color: COLORS.brand, fields: [
      { name: '上線自', value: ts(st.started, 'R'), inline: true }, { name: '伺服器數', value: num(ctx.bot.guildCount) + (ctx.bot.guildCountCapped ? '+' : ''), inline: true }, { name: '功能數', value: String(ctx.bot.registry.size), inline: true },
      { name: '指令總數', value: num(st.commands), inline: true }, { name: '按鈕／選單', value: num(st.components), inline: true }, { name: '錯誤', value: num(st.errors), inline: true },
      { name: g ? '本伺服器熱門指令' : '熱門指令', value: top.map(([k, v]) => `/${k} ×${v}`).join('\n') || '—' },
    ], footer: `AI 解讀：${ctx.bot.ai ? '已啟用（' + ctx.bot.ai.model + '）' : '未啟用'}` })] });
  },
};

export default [welcome, autoreact, help, settings, botstats];
