// 自備 API 金鑰：供應商資料（data/ai-providers.js）、金鑰的清理與檢查、估算花費（js/hikeys.js）。
// 用法：node tests/hikeys.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const ROOT = new URL('../', import.meta.url), read = f => fs.readFileSync(new URL(f, ROOT), 'utf8');
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL ' + m); } };
// 網頁用「/data/…?v=」開頭的網址載入，node 認不得：複製一份改成相對路徑再載
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'hikeys-')), put = (n, s) => { const f = path.join(T, n); fs.writeFileSync(f, s); return pathToFileURL(f); };
const D = await import(put('d.mjs', read('data/ai-providers.js')));
const K = await import(put('k.mjs', read('js/hikeys.js').replace(/'\/data\/ai-providers\.js[^']*'/, "'./d.mjs'")));
fs.rmSync(T, { recursive: true, force: true });

const keys = Object.keys(D.AI_PROVIDERS[0]).join();
for (const p of D.AI_PROVIDERS) {
  ok(Object.keys(p).join() === keys, p.id + ' 欄位跟第一家不同');
  ok([p.url, p.test, ...Object.values(p.urls), ...p.src].every(u => u === null || /^https:\/\/[\w.-]+\//.test(u)), p.id + ' 有網址不是 https');
  ok(!p.test || p.test.split('/')[2] === p.url.split('/')[2], p.id + ' 測試與提問的主機不同：金鑰只能送到同一家');
  ok([1, 2, 3].every(g => p.models[g] && K.MODEL.test(p.models[g].id) && p.models[g].price.length === 2), p.id + ' 模型資料不完整');
  ok((p.taiwan === true && p.hongkong === false) || (p.taiwan === null && p.hongkong === null), p.id + ' 地區出現新的組合，js/hikeys.js 的 region() 要補一句');
  ok((p.taiwan === null) === (p.urls.region === null), p.id + ' 寫了地區就要有官方清單網址');
  ok(p.steps.length && p.limitSteps.length && p.revoke && p.src.length && /^\d{4}-\d\d-\d\d$/.test(p.checked), p.id + ' 教學資料不完整');
}
ok(!/免費額度/.test(D.aiProvider('groq').freeTag) && /二年生的模型沒有免費額度/.test(D.aiProvider('qwen').free) && D.AI_PROVIDERS.every(p => !!p.free === !!p.freeTag), '免費的標籤不能讓人以為不用錢');
ok(['kimi', 'qwen', 'gemini', 'grok', 'openrouter', 'groq'].every(i => K.adult(D.aiProvider(i))) && D.AI_PROVIDERS.every(p => p.age), '條款寫了 18 歲的要標出來');
ok(K.payLabel(D.aiProvider('kimi')) === '付款說明' && K.payLabel(D.aiProvider('openai')) === '付款頁', '連到說明文件的不能寫成付款頁');
ok(new Set(D.AI_HOSTS).size === D.AI_PROVIDERS.length && D.AI_HOSTS.every(h => /^[a-z0-9.-]+$/.test(h)), '主機白名單有重複或怪字元');

// 以下都是假的金鑰
const an = D.aiProvider('anthropic'), oa = D.aiProvider('openai'), qw = D.aiProvider('qwen'), k = 'sk-ant-FAKE-NOT-REAL-0000Zz9k';
for (const s of [k, ' ' + k + '\n', '"' + k + '"', 'ANTHROPIC_API_KEY=' + k, 'export ANTHROPIC_API_KEY="' + k + '"', 'Bearer ' + k, '\u200b' + k + '\ufeff']) ok(K.clean(s) === k, 'clean 沒清乾淨：' + JSON.stringify(s));
ok(K.check(an, k) === null && K.check(an, '') && K.check(an, '金鑰金鑰金鑰金鑰') && K.check(an, 'x'.repeat(600)), 'check 的基本判斷');
ok((K.check(oa, k) || {}).to === 'anthropic', '貼錯家要認得');
ok((K.check(qw, 'sk-sp-FAKEFAKEFAKE') || {}).a === 'sk-sp-', '訂閱方案金鑰要擋');
ok(K.keyish('sk-ant-api03-x', []) && K.keyish('Xt9NvK5p', ['Zq7Wm3Xt9NvK5pQr8']) && !K.keyish('openai/gpt-oss-20b', [k]) && !D.sharesKey('開頭是 sk-ant-', 'sk-ant-FAKENOTREAL0000') && D.sharesKey('x FAKENOTREAL00', 'sk-ant-FAKENOTREAL0000'), '認出金鑰的一段；只提到公開的開頭不算');
ok(K.mask(an, k) === 'sk-ant-••••Zz9k' && K.mask(oa, 'short-key') === '••••', 'mask 露太多');

globalThis.document = { documentElement: { lang: 'zh-Hant-TW' } };
ok(/US\$0\.500（估算/.test(K.notes({ usd: 0.5 })[0]) && /不到.*估算/.test(K.notes({ usd: 0 })[0]), '花費要標估算');
ok(!K.notes({ usd: null }).length && !K.notes(null).length, '沒有價格時不能顯示 0 元');
ok(K.notes({ usd: null, off: ['web', 'image', 'history'] }).join('|') === '這次不能用：上網搜尋、看圖片|對話太長，較早的內容這次沒有送出。', '不能用的功能要說');
{ // 後端會回的代碼，這裡都要有句子
  const w = new URL('worker/src/hi-byok.js', ROOT); if (fs.existsSync(w)) for (const m of /const TEXT = \{([\s\S]*?)\n\};/.exec(fs.readFileSync(w, 'utf8'))[1].matchAll(/^  (\w+):/gm)) ok(m[1] === 'stopped' || K.ERRORS.some(e => e.code === m[1]), '後端代碼沒有對應的說明：' + m[1]);
}
ok(/不支援你目前的連線地區/.test(K.explain('region')) && !/VPN|代理/.test(K.explain('region')) && K.explain('nope'), '錯誤說明');
// 舊 iPad 的 Safari 沒有這些語法；字串不能用樣板字串或 + 接（翻譯對不上）
for (const f of ['js/hikeys.js', 'js/hikeys-guide.js', 'data/ai-providers.js']) ok(!/\(\?<[=!]|\.at\(|\?\?|\?\.[a-z([]|\|\|=|&&=|replaceAll|`/i.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/ .*$/gm, '')), f + ' 用了舊 Safari 沒有的語法或樣板字串');
ok(!/console\.|innerHTML/.test(read('js/hikeys.js')), '金鑰面板不能寫 console 或 innerHTML');
{ // CSP 要放行那一段內嵌的深淺色 script，而且不能連線
  const { createHash } = await import('node:crypto'), h = read('api-keys.html'), i = /<script>([\s\S]*?)<\/script>/.exec(h)[1];
  ok(h.includes("'sha256-" + createHash('sha256').update(i).digest('base64') + "'") && /connect-src 'none'/.test(h), 'api-keys.html 的 CSP 雜湊過期');
}
{ // Worker 直接 import 的站上檔案，改了要重新部署，不然前後端的供應商資料會不一致
  const y = read('.github/workflows/worker-deploy.yml'), miss = new Set();
  for (const f of fs.readdirSync(new URL('worker/src/', ROOT)).filter(f => f.endsWith('.js'))) for (const m of read('worker/src/' + f).matchAll(/from '\.\.\/\.\.\/([^']+)'/g)) if (!y.includes("- '" + m[1] + "'")) miss.add(m[1]);
  ok(!miss.size, 'worker-deploy.yml 的 paths 少了：' + [...miss].join('、'));
}
ok(/\['localStorage', 'sessionStorage'\][^\n]*removeItem\('hi-byok'\)/.test(read('js/app.js').split('onClearLocal: ')[1].slice(0, 900)), '設定頁的「清除本站資料」要連金鑰一起刪');
// 翻譯：併進詞典之後才檢查
const en = JSON.parse(read('tools/i18n/en.json')), ja = JSON.parse(read('tools/i18n/ja.json'));
if (en['自己的金鑰']) for (const e of K.ERRORS) for (const s of [e.title, e.text]) ok(en[s] && ja[s], '少了翻譯：' + s);
console.log(bad ? bad + ' 項不過' : 'hikeys OK');
process.exit(bad ? 1 : 0);
