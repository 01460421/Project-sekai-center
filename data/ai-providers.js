/* 自備 API 金鑰：各家供應商資料。轉接模組、設定面板、教學頁共用這一份，改這裡就好。
   全部取自 checked 當天的官方頁面（src）；官方頁沒寫的一律填 null，不用記憶補。
   只放資料、不用新語法：舊 iPad 的 Safari 要能直接載入。

   欄位
   - format：請求與串流的格式。anthropic＝Messages；openai-responses；openai-chat；gemini＝generateContent。
   - url：固定網址，{model} 只有 gemini 用。伺服器只准送到 AI_HOSTS，不接受使用者自訂網址（避免 SSRF）。
   - auth：金鑰放哪個標頭。gemini 官方範例也有放在網址參數的，不要用，網址會進各種日誌。
   - test：測試連線用的 GET，不產生內容；null＝官方沒有對應這把主機的端點。
   - keyPrefix：官方文件有寫才填，只用來提醒貼錯家，不能當成驗證；keyReject 是同一家但不能用的金鑰。
   - models：1 便宜快速、2 均衡、3 最強。effort 是該家自己的值，null＝不要送。
     price 是每百萬 token 美元 [輸入, 輸出]；long 是長提示的門檻與價格。不含稅與快取。
   - maxTools：官方寫明的上限；null＝沒查到上限，不代表沒有。
   - taiwan、hongkong：true＝官方支援清單有列；false＝官方有清單但沒列；null＝沒查到官方清單，不要寫成可以或不行。清單網址在 urls.region。
     只用來說明，不拿來擋人：真正能不能用由供應商決定，被拒時照實說（代碼 region），不繞路。
   - age：官方條款寫的年齡條件；null＝沒查到。
   - free：免費額度的說明，null＝沒查到。freeTag：清單上的短標籤；免費但不夠本站用的要照實寫，不能只寫「免費」。
   - cors：當天用 OPTIONS 預檢看到的結果；null 沒測。多數官方要求不要從瀏覽器直接呼叫，本站一律走伺服器。
   - steps／limitSteps／revoke：按鈕名稱照官方文件原文；文件沒寫的只給概括說法。 */
export const AI_CHECKED = '2026-12-26';

export const AI_PROVIDERS = [
  {
    id: 'anthropic', name: 'Claude', vendor: 'Anthropic', format: 'anthropic',
    url: 'https://api.anthropic.com/v1/messages', test: 'https://api.anthropic.com/v1/models',
    auth: { header: 'x-api-key', prefix: '' },
    keyPrefix: 'sk-ant-', keyReject: [],
    models: {
      1: { id: 'claude-haiku-5-5', effort: 'medium', price: [0.10, 0.50], long: { over: 100000, price: [0.50, 2.50] }, context: 1000000, maxOut: 128000, image: true },
      2: { id: 'claude-sonnet-5-6', effort: 'medium', price: [2, 10], long: null, context: 1000000, maxOut: 128000, image: true },
      3: { id: 'claude-opus-5-6', effort: 'high', price: [4, 20], long: null, context: 1000000, maxOut: 128000, image: true },
    },
    maxTools: null,
    urls: {
      key: 'https://platform.claude.com/keys/api-keys', billing: 'https://platform.claude.com/spending/billing', limit: 'https://platform.claude.com/spending/spend-limits',
      pricing: 'https://platform.claude.com/docs/en/about-claude/pricing', models: 'https://platform.claude.com/docs/en/models/overview', help: 'https://platform.claude.com/docs/en/get-api-key', region: 'https://platform.claude.com/docs/en/api/supported-regions',
    },
    pay: '先買點數再用，用完就停。點數一年到期，不退款。', minPay: null,
    free: null,
    freeTag: null,
    steps: ['登入或註冊 Claude Console', '開「API keys」頁，按「Create key」；如果先問其他連線方式，按「Somewhere else」', '取名字、選到期日（Expires）。Scope 只選一個工作區，不要選 Organization', '複製金鑰。完整金鑰只顯示一次', '到 Billing 頁按「Buy credits」買點數'],
    limitSteps: ['開 Spend limits 頁', '在「Monthly spend limit」旁按「Set limit」或「Adjust limit」', '填每月金額'],
    revoke: '在 API keys 頁選 Disable（可以再開）或 Delete（永久）。',
    taiwan: true, hongkong: false, age: '商業條款沒有寫年齡，但寫明不是給一般消費者使用', cors: true,
    notes: ['金鑰的 Scope 選 Organization 時，每次請求都要另外指定工作區，本站不支援，所以請只選一個工作區。', 'Opus 5.6 對資料保留有要求，組織設定零保留的帳號可能不能用。', 'claude.ai 的訂閱和 API 分開計費；Max、Ultra、Team 方案有每月 API 點數，要另外領取。'],
    src: ['https://platform.claude.com/docs/en/models/overview', 'https://platform.claude.com/docs/en/about-claude/pricing', 'https://platform.claude.com/docs/en/get-api-key', 'https://platform.claude.com/docs/en/api/rate-limits', 'https://platform.claude.com/docs/en/api/errors', 'https://platform.claude.com/docs/en/api/supported-regions', 'https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage', 'https://www.anthropic.com/legal/commercial-terms'],
    checked: AI_CHECKED,
  },
  {
    /* 不用 Chat Completions：GPT-6 系列在那邊帶工具只收 reasoning_effort: none，而 Astra 與 Sol 不收 none */
    id: 'openai', name: 'GPT', vendor: 'OpenAI', format: 'openai-responses',
    url: 'https://api.openai.com/v1/responses', test: 'https://api.openai.com/v1/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'gpt-6-luna', effort: 'medium', price: [0.10, 0.50], long: { over: 272000, price: [0.20, 0.75] }, context: 1050000, maxOut: 128000, image: true },
      2: { id: 'gpt-6.2-sol', effort: 'medium', price: [2, 10], long: { over: 272000, price: [4, 15] }, context: 1050000, maxOut: 128000, image: true },
      3: { id: 'gpt-6.3-astra', effort: 'high', price: [8, 40], long: { over: 272000, price: [16, 60] }, context: 1050000, maxOut: 128000, image: true },
    },
    maxTools: null,
    urls: {
      key: 'https://platform.openai.com/api-keys', billing: 'https://platform.openai.com/settings/organization/billing/overview', limit: 'https://platform.openai.com/settings/organization/limits',
      pricing: 'https://developers.openai.com/api/docs/pricing', models: 'https://developers.openai.com/api/docs/models', help: 'https://developers.openai.com/api/docs/quickstart', region: 'https://developers.openai.com/api/docs/supported-countries',
    },
    pay: '先買點數再用，最低 5 美元。點數一年到期；2026/11/13 之後在日本購買的點數 180 天到期。原則上不退款。設定付款時「Use auto-reload」預設開啟，不想自動加值要關掉。', minPay: 5,
    free: null,
    freeTag: null,
    steps: ['登入或註冊 OpenAI API 平台。第一次建立金鑰要用手機號碼驗證', '到 Billing 選「Add payment details」並購買點數，注意「Use auto-reload」預設是開的', '開 API keys 頁建立金鑰；建立時可以順便設每月上限', '複製金鑰'],
    limitSteps: ['開 API keys 頁，編輯那把金鑰', '在「Monthly spend limit」選「Set hard limit」', '填美元金額，按「Save」'],
    revoke: '在 API keys 頁撤銷那把金鑰。官方說最多約 15 分鐘完全生效。',
    taiwan: true, hongkong: false, age: '未成年人需要家長或監護人同意（服務條款）', cors: true,
    notes: ['ChatGPT 訂閱和 API 分開計費；Pro、Business 方案有每月 API 點數，要另外領取。', '上限不是即時生效，可能超出一點。'],
    src: ['https://developers.openai.com/api/docs/models', 'https://developers.openai.com/api/docs/models/gpt-6-luna', 'https://developers.openai.com/api/docs/models/gpt-6.2-sol', 'https://developers.openai.com/api/docs/models/gpt-6.3-astra', 'https://developers.openai.com/api/docs/pricing', 'https://developers.openai.com/api/docs/guides/spend-limits', 'https://developers.openai.com/api/docs/guides/error-codes', 'https://developers.openai.com/api/docs/supported-countries', 'https://help.openai.com/en/articles/8264644-setting-up-and-managing-prepaid-api-billing', 'https://openai.com/policies/services-agreement/'],
    checked: AI_CHECKED,
  },
  {
    /* 用原生 generateContent：官方的 OpenAI 相容頁沒寫工具呼叫的思考簽章怎麼帶，而 Gemini 3 以後少了簽章會 400 */
    id: 'gemini', name: 'Gemini', vendor: 'Google', format: 'gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse', test: 'https://generativelanguage.googleapis.com/v1beta/models',
    auth: { header: 'x-goog-api-key', prefix: '' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'gemini-3.5-flash-lite', effort: 'medium', price: [0.30, 2.50], long: null, context: 1048576, maxOut: 65536, image: true, free: true },
      2: { id: 'gemini-helium', effort: 'medium', price: [1.50, 7.50], long: null, context: 1048576, maxOut: 65536, image: true, free: true },
      3: { id: 'gemini-4-carbon', effort: 'high', price: [4, 20], long: null, context: 1048576, maxOut: 65536, image: true, free: false },
    },
    maxTools: null,
    urls: {
      key: 'https://aistudio.google.com/apikey', billing: 'https://aistudio.google.com/billing', limit: 'https://aistudio.google.com/spend',
      pricing: 'https://aistudio.google.com/docs/pricing', models: 'https://aistudio.google.com/docs/models', help: 'https://aistudio.google.com/docs/api-key', region: 'https://aistudio.google.com/docs/available-regions',
    },
    pay: '可以先用免費層。要用付費模型時設定帳單，新帳號通常先買點數，最低通常 5 美元。', minPay: 5,
    free: '一年生與二年生的模型有免費層，次數有限；三年生的模型沒有。免費層的內容會被 Google 用來改善產品，不要輸入個人資料。',
    freeTag: '部分模型有免費額度',
    steps: ['用 Google 帳號登入 Google AI Studio，同意條款。新帳號會自動建立一個專案和一把金鑰', '開 API Keys 頁，複製金鑰，或按「Create API key」建立新的', '剛建立的金鑰最多要等一分鐘才能用', '要用付費模型，再到 Billing 頁設定帳單'],
    limitSteps: ['開 AI Studio 的 Spend 頁', '在「Monthly spend cap」選「Edit spend cap」', '填每月金額'],
    revoke: '在 AI Studio 的 API Keys 頁或 Google Cloud 主控台停用或刪除金鑰。',
    taiwan: true, hongkong: false, age: '要滿 18 歲才能使用 Google AI Studio', cors: true,
    notes: ['上限是實驗功能，計算約慢 10 分鐘，可能超出一點。', '部分帳號或專案要先驗證才能用免費層。', '沒有加限制的舊式金鑰會被拒絕，請用 AI Studio 新建的金鑰。'],
    src: ['https://aistudio.google.com/docs/models', 'https://aistudio.google.com/docs/pricing', 'https://aistudio.google.com/docs/choosing-a-model', 'https://aistudio.google.com/docs/api-key', 'https://aistudio.google.com/docs/billing', 'https://aistudio.google.com/docs/available-regions', 'https://aistudio.google.com/docs/troubleshoot-ai-studio', 'https://aistudio.google.com/docs/thought-signatures?generate-content=true', 'https://aistudio.google.com/api-reference/generate-content'],
    checked: AI_CHECKED,
  },
  {
    /* 它的 Anthropic 相容端點已標示停用，Chat Completions 標示為舊版，所以走 Responses。官方文件的主機現在是 api.grok.com */
    id: 'grok', name: 'Grok', vendor: 'SpaceXSI（原 xAI）', format: 'openai-responses',
    url: 'https://api.grok.com/v1/responses', test: 'https://api.grok.com/v1/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'grok-4.3', effort: 'low', price: [1.25, 2.50], long: { over: 200000, price: [2.50, 5] }, context: 1000000, maxOut: null, image: true },
      2: { id: 'grok-4.7', effort: 'medium', price: [2, 6], long: { over: 200000, price: [4, 12] }, context: 500000, maxOut: null, image: true },
      3: { id: 'grok-4.7', effort: 'xhigh', price: [2, 6], long: { over: 200000, price: [4, 12] }, context: 500000, maxOut: null, image: true },
    },
    maxTools: 1000,
    urls: {
      key: 'https://console.x.ai/team/default/api-keys', billing: 'https://console.x.ai/team/default/billing', limit: 'https://console.x.ai/team/default/billing',
      pricing: 'https://docs.grok.com/developers/models', models: 'https://docs.grok.com/developers/models', help: 'https://docs.grok.com/developers/quickstart', region: null,
    },
    pay: '先買點數再用。月結上限預設 0 美元，點數用完請求就會被拒絕。點數原則上不退款。', minPay: null,
    free: null,
    freeTag: null,
    steps: ['到 console.x.ai 註冊或登入', '在 Billing 頁購買點數', '開 API Keys 頁，按「Create API Key」，複製金鑰'],
    limitSteps: ['在 Billing 頁確認月結上限（invoiced billing limit）是 0 美元', '自動加值（Auto top-up）不要開，或設定每月最多加值多少'],
    revoke: '在 API Keys 頁，按金鑰旁的三個點，選「Disable key」（暫停）或「Delete key」（永久）。',
    taiwan: null, hongkong: null, age: '至少 18 歲（企業服務條款）', cors: true,
    notes: ['二、三年生是同一個模型，差在思考程度。', 'Grok 的訂閱和 API 分開計費。', '金鑰錯誤時可能回 400，不一定是 401。'],
    src: ['https://docs.grok.com/developers/models', 'https://docs.grok.com/developers/models/grok-4.7', 'https://docs.grok.com/developers/models/grok-4.3', 'https://docs.grok.com/developers/quickstart', 'https://docs.grok.com/console/billing', 'https://docs.grok.com/developers/tools/function-calling', 'https://docs.grok.com/developers/debugging', 'https://docs.grok.com/developers/faq/security', 'https://spacexsi.com/legal/terms-of-service-enterprise'],
    checked: AI_CHECKED,
  },
  {
    id: 'deepseek', name: 'DeepSeek', vendor: 'DeepSeek', format: 'anthropic',
    url: 'https://api.deepseek.com/anthropic/v1/messages', test: 'https://api.deepseek.com/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'deepseek-flash', effort: 'low', price: [0.30, 1.20], long: null, context: 1000000, maxOut: 393216, image: true },
      2: { id: 'deepseek-flash', effort: 'high', price: [0.30, 1.20], long: null, context: 1000000, maxOut: 393216, image: true },
      3: { id: 'deepseek-v4-pro', effort: 'high', price: [1.32, 3.96], long: null, context: 1000000, maxOut: 393216, image: false },
    },
    maxTools: null,
    urls: {
      key: 'https://platform.deepseek.com/api_keys', billing: 'https://platform.deepseek.com/top_up', limit: null,
      pricing: 'https://api-docs.deepseek.com/quick_start/pricing', models: 'https://api-docs.deepseek.com/quick_start/pricing', help: 'https://api-docs.deepseek.com/', region: null,
    },
    pay: '先儲值再用，從餘額扣。付款方式以平台儲值頁為準。', minPay: null,
    free: null,
    freeTag: null,
    steps: ['到 DeepSeek Platform 註冊或登入', '在儲值頁（Top up）加值', '開 API keys 頁建立金鑰並複製'],
    limitSteps: ['文件沒有提到每月上限。用儲值金額控制：只存願意花的錢'],
    revoke: '在 DeepSeek Platform 的 API keys 頁刪除。文件沒寫按鈕名稱。',
    taiwan: null, hongkong: null, age: '未滿 18 歲請由監護人陪同閱讀條款', cors: true,
    notes: ['標示的是尖峰價；離峰是一半。尖峰為台灣時間週一到週五 09:00–12:00、14:00–18:00，中國國定假日除外。', '三年生的模型看不到圖片。'],
    src: ['https://api-docs.deepseek.com/quick_start/pricing', 'https://api-docs.deepseek.com/guides/anthropic_api', 'https://api-docs.deepseek.com/api/create-message', 'https://api-docs.deepseek.com/quick_start/error_codes', 'https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html'],
    checked: AI_CHECKED,
  },
  {
    id: 'mistral', name: 'Mistral', vendor: 'Mistral AI', format: 'openai-chat',
    url: 'https://api.mistral.ai/v1/chat/completions', test: 'https://api.mistral.ai/v1/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'mistral-5-nano', effort: null, price: [0.105, 0.30], long: null, context: 1000000, maxOut: 256000, image: true },
      2: { id: 'mistral-5-flash', effort: null, price: [0.21, 0.60], long: null, context: 1000000, maxOut: 256000, image: true },
      3: { id: 'mistral-large-4-0', effort: 'high', price: [0.70, 2.10], long: null, context: 1000000, maxOut: null, image: true },
    },
    maxTools: null,
    urls: {
      key: 'https://console.mistral.ai/api-keys', billing: 'https://admin.mistral.ai/organization/billing', limit: 'https://admin.mistral.ai/organization/spending-limits',
      pricing: 'https://docs.mistral.ai/inference/pricing', models: 'https://docs.mistral.ai/models', help: 'https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key', region: null,
    },
    pay: '要有付費方案，或先買點數再開啟 pay-as-you-go。', minPay: null,
    free: null,
    freeTag: null,
    steps: ['到 console.mistral.ai 註冊或登入', '到 Admin Panel 的 Billing 頁，按「Add credits」買點數', '到 Admin Panel 的 Subscription 頁開啟 pay-as-you-go（要先有點數）。免費模式不能用 API', '開 API Keys 頁，按「New key」', '填名稱（Name）、到期日（Expiration）；Connector access scope 選「Shared connectors only」', '複製金鑰。完整金鑰只顯示一次'],
    limitSteps: ['開 Admin Panel 的 Limits 頁', '選「API keys」分頁，按「Add limit」', '選金鑰、期間（Window）、金額（Amount），按「Save」'],
    revoke: '在 API Keys 頁刪除那把金鑰。',
    taiwan: null, hongkong: null, age: '未成年人需要家長或監護人同意（商業條款）', cors: true,
    notes: ['一、二年生的模型目前是公開預覽版。', '免費模式也能建立金鑰，但提問會失敗，重試沒有用，要開啟 pay-as-you-go。'],
    src: ['https://docs.mistral.ai/models/mistral-5-nano', 'https://docs.mistral.ai/models/mistral-5-flash', 'https://docs.mistral.ai/models/mistral-large-4-0', 'https://docs.mistral.ai/inference/pricing', 'https://docs.mistral.ai/getting-started/quickstarts/studio/activate-and-generate-api-key', 'https://docs.mistral.ai/admin/billing-usage/billing', 'https://docs.mistral.ai/admin/billing-usage/usage-limits', 'https://docs.mistral.ai/admin/billing-usage/limits', 'https://docs.mistral.ai/admin/billing-usage/subscriptions', 'https://docs.mistral.ai/resources/error-glossary', 'https://docs.mistral.ai/inference/conversations/reasoning', 'https://legal.mistral.ai/terms/commercial-terms-of-service'],
    checked: AI_CHECKED,
  },
  {
    /* 預設選 Claude：這個端點的格式就是 Messages，官方只保證 Anthropic 模型完全相容 */
    id: 'openrouter', name: 'OpenRouter', vendor: 'OpenRouter', format: 'anthropic',
    url: 'https://openrouter.ai/api/v1/messages', test: 'https://openrouter.ai/api/v1/key',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: 'sk-or-v1-', keyReject: [],
    models: {
      1: { id: 'anthropic/claude-haiku-5.5', effort: 'medium', price: [0.10, 0.50], long: { over: 100000, price: [0.50, 2.50] }, context: 1000000, maxOut: 128000, image: true },
      2: { id: 'anthropic/claude-sonnet-5.6', effort: 'medium', price: [2, 10], long: null, context: 1000000, maxOut: 128000, image: true },
      3: { id: 'anthropic/claude-opus-5.6', effort: 'high', price: [4, 20], long: null, context: 1000000, maxOut: 128000, image: true },
    },
    maxTools: null,
    urls: {
      key: 'https://openrouter.ai/keys', billing: 'https://openrouter.ai/settings/credits', limit: 'https://openrouter.ai/keys',
      pricing: 'https://openrouter.ai/models', models: 'https://openrouter.ai/models', help: 'https://openrouter.ai/docs/quickstart', region: null,
    },
    pay: '先買點數再用。刷卡加收 5.5%，最少 0.80 美元；買 5 美元點數實付 5.80 美元（未稅）。未用完的點數 24 小時內可申請退款，手續費不退。', minPay: null,
    free: '有免費模型（名稱以 :free 結尾，或 openrouter/free）。沒買過 10 點以上，每天共 50 次；買過則每天 1000 次。要用免費模型，請自己填模型名稱。',
    freeTag: '有免費模型',
    steps: ['到 openrouter.ai 註冊或登入', '在 Credits 頁買點數（只用免費模型可以跳過）', '開 API keys 頁建立金鑰，取名字，並設定額度上限（credit limit）', '複製金鑰。完整金鑰只顯示一次'],
    limitSteps: ['建立金鑰時填額度上限，之後可在該金鑰的頁面修改', '可以選每天、每週、每月重設'],
    revoke: '在 API keys 頁刪除或停用那把金鑰。',
    taiwan: null, hongkong: null, age: '至少 18 歲（服務條款）', cors: true,
    notes: ['一把金鑰可以用很多家的模型，問題會轉給實際提供模型的公司。', '條款寫明：有些模型的公司不開放特定國家或地區的使用者，經由 OpenRouter 也不能用，也不能用 VPN 或代理繞過。', '自己填的模型要支援工具，才能查站上資料。'],
    src: ['https://openrouter.ai/api/v1/models', 'https://openrouter.ai/docs/api_reference/authentication', 'https://openrouter.ai/docs/api_reference/limits', 'https://openrouter.ai/docs/faq', 'https://openrouter.ai/docs/api/api-reference/anthropic-messages/create-a-message', 'https://openrouter.ai/docs/cookbook/coding-agents/claude-code-integration', 'https://openrouter.ai/terms'],
    checked: AI_CHECKED,
  },
  {
    id: 'groq', name: 'Groq', vendor: 'Groq', format: 'openai-chat',
    url: 'https://api.groq.com/openai/v1/chat/completions', test: 'https://api.groq.com/openai/v1/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'openai/gpt-oss-20b', effort: 'medium', price: [0.17, 0.36], long: null, context: 131072, maxOut: 65536, image: false, free: true },
      2: { id: 'openai/gpt-oss-120b', effort: 'medium', price: [0.33, 0.71], long: null, context: 131072, maxOut: 65536, image: false, free: true },
      3: { id: 'openai/gpt-oss-120b', effort: 'high', price: [0.33, 0.71], long: null, context: 131072, maxOut: 65536, image: false, free: true },
    },
    maxTools: 128,
    urls: {
      key: 'https://console.groq.com/keys', billing: 'https://console.groq.com/settings/billing', limit: 'https://console.groq.com/settings/billing/limits',
      pricing: 'https://console.groq.com/docs/models', models: 'https://console.groq.com/docs/models', help: 'https://console.groq.com/docs/quickstart', region: null,
    },
    pay: '免費層不用付款。升級 Developer 後先用後付，累計用到 1、10、100、500、1000 美元時各扣款一次，其餘每月結算。', minPay: null,
    free: '有免費層，但每分鐘只有約 8,000 token。本站光是提示與工具就約 7,800（估算），查一次資料就會超過。要正常使用需升級 Developer。',
    freeTag: '免費層不夠用',
    steps: ['到 console.groq.com 註冊或登入', '開 API Keys 頁建立金鑰並複製', '到 Billing 升級 Developer 並加入付款方式。只用免費層，本站多半會提問失敗'],
    limitSteps: ['開 Settings → Billing → Limits（要先升級付費）', '按「Add Limit」，填每月金額', '按「Save」'],
    revoke: '在 API Keys 頁刪除。文件沒寫按鈕名稱。',
    taiwan: null, hongkong: null, age: '至少 18 歲（服務條款）', cors: true,
    notes: ['二、三年生是同一個模型，差在思考程度。這幾個模型看不到圖片。', '花費統計慢 10 到 15 分鐘，上限可能超出一點。', 'Groq 和 Grok 是不同公司。'],
    src: ['https://console.groq.com/docs/models', 'https://console.groq.com/docs/rate-limits', 'https://console.groq.com/docs/spend-limits', 'https://console.groq.com/docs/billing-faqs', 'https://console.groq.com/docs/api-reference', 'https://console.groq.com/docs/reasoning', 'https://console.groq.com/docs/legal/services-agreement'],
    checked: AI_CHECKED,
  },
  {
    /* 官方建議改用「工作區代號」開頭的網域；那要使用者自填主機，和固定白名單衝突。文件寫明舊網域仍可用，所以用它 */
    id: 'qwen', name: 'Qwen', vendor: '阿里雲 Model Studio（新加坡）', format: 'anthropic',
    url: 'https://dashscope-intl.aliyuncs.com/apps/anthropic/v1/messages', test: null,
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: 'sk-', keyReject: ['sk-sp-'],
    models: {
      1: { id: 'qwen3.8-flash', effort: 'medium', price: [0.15, 0.47], long: null, context: 1000000, maxOut: null, image: true, free: true },
      2: { id: 'qwen3.7-plus', effort: null, price: [0.40, 1.60], long: { over: 256000, price: [1.20, 4.80] }, context: 1000000, maxOut: null, image: true, free: false },
      3: { id: 'qwen4-max', effort: 'high', price: [1.50, 4.50], long: null, context: 1000000, maxOut: null, image: true, free: true },
    },
    maxTools: null,
    urls: {
      key: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/settings/api-key', billing: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/costing-balance/free-quota', limit: 'https://modelstudio.console.alibabacloud.com/costing-balance/budget',
      pricing: 'https://www.alibabacloud.com/help/en/model-studio/model-pricing', models: 'https://www.alibabacloud.com/help/en/model-studio/models', help: 'https://www.alibabacloud.com/help/en/model-studio/get-api-key', region: null,
    },
    pay: '先用後付，從阿里雲帳號扣款。', minPay: null,
    free: '新加坡區第一次開通有免費額度：一年生與三年生的模型各 100 萬 token，90 天內有效。二年生的模型沒有免費額度，一用就計費；只想用免費額度請選一年生或三年生。免費額度用完會自動開始計費，不想被扣款請先開「Free Quota Only」。',
    freeTag: '部分模型有免費額度',
    steps: ['註冊阿里雲國際站帳號，補齊帳號資料', '開 Model Studio 新加坡區，同意條款開通', '到免費額度頁，對一年生與三年生的模型分別開啟「Free Quota Only」，用完就停。剛開通時免費額度最多約兩小時才出現，還沒看到就晚點再來', '開 API Key 頁，右上角確認是新加坡，按「Create API Key」，再按「OK」', '複製金鑰。完整金鑰只顯示一次'],
    limitSteps: ['開 Cost and Usage → Budget Management', '按「Set Budget」，可以只針對一把金鑰', '選擇用完自動停止'],
    revoke: '在 API Key 頁刪除，立即失效，不能復原。',
    taiwan: null, hongkong: null, age: '要滿 18 歲，未成年人不得使用（阿里雲國際站隱私權政策）', cors: true,
    notes: ['金鑰和地區綁定，只能用新加坡區建立的。', 'sk-sp- 開頭的是訂閱方案金鑰，不能用在這裡。', '二年生的模型標示原價，查證當天有限時八折。'],
    src: ['https://www.alibabacloud.com/help/en/model-studio/models', 'https://www.alibabacloud.com/help/en/model-studio/model-pricing', 'https://www.alibabacloud.com/help/en/model-studio/get-api-key', 'https://www.alibabacloud.com/help/en/model-studio/anthropic-api-messages', 'https://www.alibabacloud.com/help/en/model-studio/new-free-quota', 'https://www.alibabacloud.com/help/en/model-studio/budget-management', 'https://www.alibabacloud.com/help/en/model-studio/regions', 'https://www.alibabacloud.com/help/en/model-studio/error-code', 'https://www.alibabacloud.com/help/en/legal/latest/alibaba-cloud-international-website-privacy-policy'],
    checked: AI_CHECKED,
  },
  {
    /* 只有一個模型：較便宜的 kimi-k3.2-flash 當天還沒開放自助使用，K2 系列不收新用戶且月底退役 */
    id: 'kimi', name: 'Kimi', vendor: 'Moonshot AI', format: 'anthropic',
    url: 'https://api.moonshot.ai/anthropic/v1/messages', test: 'https://api.moonshot.ai/v1/models',
    auth: { header: 'authorization', prefix: 'Bearer ' },
    keyPrefix: null, keyReject: [],
    models: {
      1: { id: 'kimi-k3.1-pro', effort: 'low', price: [2, 10], long: null, context: 1048576, maxOut: null, image: true },
      2: { id: 'kimi-k3.1-pro', effort: 'high', price: [2, 10], long: null, context: 1048576, maxOut: null, image: true },
      3: { id: 'kimi-k3.1-pro', effort: 'max', price: [2, 10], long: null, context: 1048576, maxOut: null, image: true },
    },
    maxTools: null,
    urls: {
      key: 'https://platform.kimi.ai/console/api-keys', billing: 'https://platform.kimi.ai/docs/guide/account-and-payments', limit: 'https://platform.kimi.ai/console/projects/settings',
      pricing: 'https://platform.kimi.ai/docs/pricing/chat', models: 'https://platform.kimi.ai/docs/models', help: 'https://platform.kimi.ai/docs/get-your-api-key', region: null,
    },
    pay: '先儲值再用，至少 1 美元；累計儲值滿 5 美元送 5 美元抵用券。', minPay: 1,
    free: null,
    freeTag: null,
    steps: ['到 platform.kimi.ai 註冊或登入', '登入後到儲值頁（top-up）儲值至少 1 美元。官方文件沒寫確切位置', '開 API Keys 頁建立金鑰並複製'],
    limitSteps: ['開專案設定（Project Settings）', '在「Project Budget/Rate Limit Settings」設定每日或每月預算'],
    revoke: '在 API Keys 頁管理或刪除金鑰。文件沒寫按鈕名稱。',
    taiwan: null, hongkong: null, age: '個人使用要滿 18 歲，或達到所在國家規定可自行同意的年齡（服務條款）', cors: true,
    notes: ['三個年級是同一個模型，差在思考程度。', '官方文件提到個人線上儲值用微信支付或支付寶，其他付款方式沒查到。', '只能用 platform.kimi.ai 的金鑰，中國站的金鑰不通。', '預算不是即時生效，大約慢 10 分鐘。'],
    src: ['https://platform.kimi.ai/docs/models', 'https://platform.kimi.ai/docs/pricing/chat', 'https://platform.kimi.ai/docs/pricing/limits', 'https://platform.kimi.ai/docs/get-your-api-key', 'https://platform.kimi.ai/docs/api/messages', 'https://platform.kimi.ai/docs/api/errors', 'https://platform.kimi.ai/docs/guide/account-and-payments', 'https://platform.kimi.ai/docs/guide/org-best-practice', 'https://platform.kimi.ai/docs/agreement/modeluse'],
    checked: AI_CHECKED,
  },
];

/* 主機白名單由上面的網址算出，新增供應商時不會漏改 */
export const AI_HOSTS = AI_PROVIDERS.map(function (p) { return p.url.split('/')[2]; });
/* 看起來像金鑰、不像模型名稱的字（模型欄用） */
export const KEY_LIKE = /(?:^|[\/:])(?:(?:sk|pk|gsk|xai)[-_]|AIza)/i;
/* s 裡有沒有這把金鑰，或它的一段。跟金鑰連續相同 n + step - 1 個字以上就一定認得，所以拆成兩段、截短的也算。
   各家公開的開頭（sk-proj- 這種）先去掉：只是提到開頭不算。前端（訊息、附檔、模型欄）與 Worker 共用 */
export const sharesKey = function (s, key, n, step) {
  const t = String(s || ''), k = String(key || ''), w = k.replace(/^(?:sk-ant-(?:api\d+-)?|sk-proj-|sk-svcacct-|sk-or-v1-|sk-|gsk_|xai-|AIza)/, ''); n = n || 8;
  if (!t || !k) return false;
  if (t.indexOf(k) >= 0) return true;
  for (let i = 0; i + n <= w.length; i += step || 4) if (t.indexOf(w.slice(i, i + n)) >= 0) return true;
  return false;
};
export const aiProvider = function (id) { return AI_PROVIDERS.filter(function (p) { return p.id === id; })[0] || null; };
