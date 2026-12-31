/**
 * 上游（智谱）错误的统一翻译层。
 *
 * 为什么单独一个文件：同一个 HTTP 状态码在上游对应好几种完全不同的情况，
 * 而它们对用户该说的话、以及要不要重试，全都不一样：
 *
 *   429 + 1113  余额不足        → 重试一万次也没用，只会让用户干等八秒再看一次红字
 *   429 + 1305  访问量过大      → 可以重试，等一两分钟就好
 *   401 + 1000  身份验证失败    → Key 复制错了，重试没用
 *   400 + 1211  模型不存在      → 换模型，不是网络问题
 *   1301        内容不安全      → 免费档随机抖动，重发一次往往就过
 *
 * 以前这些判断散在 ai.js / imageprov.js / videoapi.js / diagnose.js / score-panel.js
 * 五处，各写一半，于是"余额不足"在界面上显示成"请求太频繁，被限流了"，
 * 用户以为 API 过期了——这正是要修的东西。
 *
 * 这个模块不碰 DOM、不碰网络：进的是状态码和一段文案，出的是分类 + 人话。
 * 单测、体检、界面、命令行都复用同一套判断。
 */

/** 已知的上游数字错误码 → 类别 */
const BY_CODE = {
  1000: 'auth', 1001: 'auth', 1002: 'auth', 1003: 'auth', 1004: 'auth', 1005: 'auth',
  1113: 'balance', 1114: 'balance', 1115: 'balance', 1120: 'balance', 1121: 'balance',
  1210: 'model', 1211: 'model', 1212: 'model', 1220: 'model',
  1261: 'token', 1262: 'token',
  1301: 'content', 1302: 'rate', 1303: 'rate', 1304: 'busy', 1305: 'busy', 1306: 'busy'
};

/** 上游没给数字码时，按文案认（顺序即优先级） */
const BY_TEXT = [
  [/余额|欠费|充值|资源包|NO_BALANCE/i, 'balance'],
  [/访问量过大|繁忙|拥堵|排队|稍后再试|高峰期/i, 'busy'],
  [/模型不存在|模型代码|模型已下线|模型不可用|model .{0,16}(not found|unavailable|does not exist)/i, 'model'],
  [/身份验证|未收到 ?Authorization|鉴权失败|令牌|invalid.{0,12}(api )?key|api key/i, 'auth'],
  [/内容不安全|敏感|contentFilter|risk|不合规|审核/i, 'content'],
  [/max_tokens|max_output|token.{0,10}(limit|exceed|too)|too long|长度.{0,6}超|超长/i, 'token'],
  [/速率|频率|限流|too many|rate.?limit|concurrency/i, 'rate'],
  [/Failed to fetch|NetworkError|fetch failed|连接不上|网络不通/i, 'network']
];

/** 每一类：标题、下一步做什么、要不要重试 */
const TEXT = {
  auth: {
    title: 'Key 不被上游认可',
    hint: '智谱的 Key 不会过期，这种情况九成是复制时带了空格或换行，或者这个 Key 属于另一个账号。到设置里重新粘一次，前后别留空白。',
    retry: false
  },
  balance: {
    title: '模型账户余额不足',
    hint: '模型账户余额不足（只有付费模型才需要）：免费的 glm-4-flash、glm-5.3-flash、cogview-3-flash 不花钱，本次已自动改用免费模型接着跑。',
    retry: false
  },
  model: {
    title: '这个模型用不了',
    hint: '模型名写错或已下线。到设置里换成 glm-5.3-flash（免费、格式最稳）或 glm-4-flash。',
    retry: false
  },
  busy: {
    title: '上游正在排队',
    hint: '免费档高峰期就是这样，等一两分钟再试，不是你写错了。',
    retry: true
  },
  rate: {
    title: '请求太频繁',
    hint: '免费档并发卡得很死，等几秒再来。',
    retry: true
  },
  content: {
    title: '这段描述被上游判成不安全',
    hint: '换个说法再试；同一个提示词重发一次往往就过了。',
    retry: true
  },
  token: {
    title: '输出长度超出模型上限',
    hint: '把要生成的内容拆短一点，或者换一个上限更高的模型。',
    retry: true
  },
  server: {
    title: '模型服务暂时不可用',
    hint: '上游自己在抖，稍等再试。',
    retry: true
  },
  timeout: {
    title: '等太久了，已停止',
    hint: '上游在排队。等一两分钟再试。',
    retry: true
  },
  network: {
    title: '连不上模型服务器',
    hint: '本机版确认 node server.js 还开着；线上版刷新页面再试。',
    retry: false
  },
  http: { title: '请求被上游拒绝', hint: '', retry: false },
  abort: { title: '已取消', hint: '', retry: false }
};

/** 类别 → 调用方抛的错误码（保持和以前的 AIError 码兼容） */
const ERROR_CODE = {
  auth: 'AUTH',
  balance: 'BALANCE',
  model: 'MODEL',
  busy: 'RATE',
  rate: 'RATE',
  content: 'CONTENT',
  token: 'TOKEN',
  server: 'SERVER',
  timeout: 'TIMEOUT',
  network: 'NETWORK',
  http: 'HTTP',
  abort: 'ABORT'
};

/** 反查：错误码 → 类别 */
const KIND_BY_ERROR_CODE = {};
for (const [k, v] of Object.entries(ERROR_CODE)) KIND_BY_ERROR_CODE[v] = k;

/**
 * 给已经抛出来的错误对象分类（ai.js / videoapi.js 抛的都带 code + message）。
 * 字符串也收：直接当上游文案匹配。
 */
export function classifyThrown(err) {
  if (!err) return classifyUpstream({});
  if (typeof err === 'string') return classifyUpstream({ detail: err });
  if (err.kind) return classifyUpstream({ kind: err.kind });
  const kind = KIND_BY_ERROR_CODE[String(err.code || '')] || '';
  return classifyUpstream({ kind, detail: String(err.message || '') });
}

/**
 * 把一次失败翻译成结构化结果。
 * @param {object} o
 * @param {number} [o.status]   HTTP 状态码
 * @param {string|number} [o.code]  上游错误码（如 1113）
 * @param {string} [o.detail]   上游错误文案
 * @param {string} [o.kind]     已经知道的类别（fetch 抛错那类直接给）
 * @returns {{kind:string, code:string, status:number, detail:string,
 *            title:string, hint:string, retry:boolean, message:string}}
 */
export function classifyUpstream(o = {}) {
  const status = Number(o.status) || 0;
  const rawCode = String(o.code == null ? '' : o.code).trim();
  const detail = String(o.detail || '').trim();
  let kind = o.kind || '';

  if (!kind) {
    const num = Number(rawCode);
    if (Number.isFinite(num) && BY_CODE[num]) kind = BY_CODE[num];
  }
  if (!kind) {
    const hay = detail + ' ' + rawCode;
    for (const [re, k] of BY_TEXT) {
      if (re.test(hay)) { kind = k; break; }
    }
  }
  if (!kind) {
    if (status === 401 || status === 403) kind = 'auth';
    else if (status === 429) kind = 'busy';
    else if (status === 408 || status === 504) kind = 'timeout';
    else if (status >= 500) kind = 'server';
    else if (status === 400) kind = 'http';
    else kind = 'http';
  }

  const t = TEXT[kind] || TEXT.http;
  const where = rawCode ? `（上游 ${rawCode}）` : (status ? `（HTTP ${status}）` : '');
  // 上游文案常常就是标题本身，重复一遍只会更吵
  const tail = detail && detail !== t.title ? `：${detail}` : '';
  return {
    kind,
    code: rawCode,
    status,
    detail,
    title: t.title,
    hint: t.hint,
    retry: !!t.retry,
    message: `${t.title}${where}${tail}`
  };
}

/** 给评分面板那种只放得下一小行字的地方用 */
export function shortLabel(x) {
  if (!x) return '未知原因';
  const kind = typeof x === 'string' ? x : x.kind;
  const t = TEXT[kind];
  if (t) return t.title;
  const m = String((x && x.message) || x);
  return m.slice(0, 24) || '未知原因';
}

/** 对应的错误码，方便调用方 throw 时保持旧码兼容 */
export function errorCodeOf(kind) {
  return ERROR_CODE[kind] || 'HTTP';
}
