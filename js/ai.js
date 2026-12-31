/**
 * 在线模型调用（OpenAI 兼容的 chat/completions 接口，默认走本机代理转发到智谱）。
 * 失败时由各模块自行降级到本地模板。
 */
import { state, setMeta, cleanKey } from './store.js';
import { classifyUpstream, errorCodeOf } from './upstream-error.js';
import { systemWithSkill } from './skills.js';
import { record as ledgerRecord } from './ai-ledger.js';

export { cleanKey };

export class AIError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AIError';
    this.code = code;
  }
}

/**
 * 智谱 Key 的格式是「32 位.16 位」两段，中间一个点。
 * 本地先看一眼，能在发请求之前抓住最常见的粘贴事故：
 * 带了引号、只复制了一半、把示例文字粘进来了。
 * 接别家服务（改了接口地址）时不适用，那种情况由上游自己判。
 */
export function keyLooksZhipu(key) {
  const k = String(key || '').trim();
  if (!k) return false;
  return /^[A-Za-z0-9]{16,48}\.[A-Za-z0-9]{8,48}$/.test(k);
}

/** 当前是否部署在纯前端静态托管域（无 Node 同源 /api/chat 代理） */
export function isStaticHost() {
  if (typeof location === 'undefined') return false;
  const h = String(location.hostname || '').toLowerCase();
  return /\.(github\.io|pages\.dev|netlify\.app|vercel\.app)$/.test(h);
}

/** 线上免费体验通道是否可用：不是在本机打开的（localhost/127.0.0.1），且不是纯静态托管站点，就算。
 * 本机版与静态托管版不在此列——没有共享额度池，没 Key 时自动走强离线规则引擎或填写自备 Key。
 * 教室场景（学生浏览器访问老师电脑 IP）也算：那时兜底的是老师电脑上的 Key。 */
export function freeChannelOpen() {
  if (typeof location === 'undefined') return false;
  if (isStaticHost()) return false;
  const h = String(location.hostname || '').toLowerCase();
  return !!h && h !== 'localhost' && h !== '127.0.0.1' && h !== '0.0.0.0' && h !== '::1';
}

/** 「能不能用 AI」——新手零配置的关键。
 * 有自己的 Key：能用。没有 Key 但开着线上免费体验通道：也能用，直接点生成。
 * 只有"既没 Key 又没有免费通道"（本机版或静态托管站没填 Key）才算没配置。
 * 全 app 二十多处生成入口都拿它当门卫，语义从"填了 Key 吗"升级成"能用吗"，
 * 门卫放行了，server 端的共享免费通道（议政方案甲）才真正接得上。 */
export function aiConfigured() {
  if (state.settings && state.settings.offlineOnly) return false;
  return !!cleanKey(state.settings.apiKey) || freeChannelOpen();
}

/**
 * 顶栏那个小药丸。三种状态：就绪 / 离线 / 连接异常。
 *
 * 「连接异常」只保留 30 秒——它说的是"上一次尝试失败了"，不是会一直赖着的状态。
 * 否则用户重启了 node server.js，顶栏还红着，看起来就像"API 一直连不上"。
 */
export function aiStatus() {
  if (state.settings && state.settings.offlineOnly) return { key: 'warn', label: '纯离线规则模式' };
  const hasKey = !!cleanKey(state.settings.apiKey);
  if (!hasKey && isStaticHost()) return { key: 'ready', label: '离线规则可用 · 点此配模型' };
  // 新手零配置：线上版没填 Key = 正在免费体验通道上，这是绿色"就绪"，
  // 不是黄色"你没配置"——别让顶栏把能直接用的人吓去设置页
  if (!hasKey && freeChannelOpen()) return { key: 'ready', label: '免费体验 · 直接生成（每日 20 次）' };
  if (!hasKey) return { key: 'idle', label: '未配置模型' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { key: 'warn', label: '离线 · 走本地模板' };
  if (state.aiDown && Date.now() - (state.aiDownAt || 0) > 30000) state.aiDown = false;
  if (state.aiDown) {
    const why = state.aiLastError ? '连接异常 · ' + state.aiLastError.title : '连接异常 · 走本地模板';
    return { key: 'err', label: why };
  }
  return { key: 'ready', label: '在线模型已就绪' };
}

/**
 * 记下"上一次为什么没连上"。落库是为了让用户在生成页撞了错、刷新一次、
 * 再到设置页时还能看见原因——不然那一行永远是空的，等于没做。
 * 带时间戳，所以不存在"骗人"：它说的是上次，不是现在。
 */
async function noteFailure(info) {
  const row = { kind: info.kind, code: info.code, status: info.status, title: info.title, at: Date.now() };
  state.aiLastError = row;
  setMeta('ai:lastError', row).catch(() => {});
}

/** 本会话因为"选中的模型用不了"而临时改用的免费模型，没有就是 null */
let sessionFallback = null;
export function aiFallback() {
  return sessionFallback ? { ...sessionFallback } : null;
}

/** 纯前端静态托管下无同源代理，按模型前缀直连官方 OpenAI 兼容 HTTPS 接口 */
export function resolveDirectEndpoint(model) {
  const m = String(model || '').toLowerCase();
  if (m.startsWith('deepseek')) return 'https://api.deepseek.com/chat/completions';
  if (m.startsWith('qwen')) return 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions';
  if (m.startsWith('moonshot') || m.startsWith('kimi')) return 'https://api.moonshot.cn/v1/chat/completions';
  return 'https://open.bigmodel.cn/api/paas/v4/chat/completions';
}

function isCrossOriginUrl(targetUrl) {
  if (!/^https?:\/\//i.test(String(targetUrl || ''))) return false;
  if (typeof location === 'undefined' || !location.origin) return false;
  try {
    return new URL(targetUrl).origin !== location.origin;
  } catch {
    return true;
  }
}

function endpoint(model) {
  const custom = (state.settings.apiBase || '').trim();
  if (custom) return custom;
  if (isStaticHost()) return resolveDirectEndpoint(model);
  return '/api/chat';
}

/**
 * P3（2026-11-22）：连不上时按模型前缀说明"到底是谁没开"。
 * neige-* 走本机 LiteLLM 网关(4000)，ollama 走本机 11434，其余走 4173 代理——
 * 三者的失败原因和解决办法完全不同，一句笼统的"确认 server 还开着"帮不了人。
 */
function networkHint(model) {
  const m = String(model || '');
  if (/^neige-/.test(m)) {
    return '连不上内阁网关（127.0.0.1:4000）：网关没启动。在 D:/tools/litellm 目录运行「node launch.js」即可；或者到设置里换一个非 neige 开头的模型（如 glm-5.3-flash），不依赖网关也能用';
  }
  if (/^(ollama|local)\//.test(m)) {
    return '连不上本地 Ollama（127.0.0.1:11434）：Ollama 没启动。打开 Ollama 应用，或命令行运行「ollama serve」；没装就到 ollama.com 下载，或者先在设置里换回智谱等在线引擎';
  }
  return '连不上模型服务器（本机版确认 node server.js 还开着；线上版刷新页面）';
}

/**
 * P3：Ollama 前置自检——选它之前先告诉用户"在不在"，而不是等生成报错。
 * 探测 /api/tags（2 秒超时），顺带带回已装模型数。
 */
export async function ollamaStatus(timeoutMs = 2000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, hint: 'Ollama 服务响应异常（HTTP ' + res.status + '），重启 Ollama 试试' };
    let models = [];
    try { models = (await res.json()).models || []; } catch { /* 老版本可能没有 */ }
    return { ok: true, models, hint: 'Ollama 在线，已装 ' + models.length + ' 个模型' };
  } catch {
    clearTimeout(timer);
    return {
      ok: false,
      hint: 'Ollama 没启动：打开 Ollama 应用，或命令行运行「ollama serve」；没装就到 ollama.com 下载，或者先换回智谱等在线引擎'
    };
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/**
 * 不同模型的输出上限不一样，请求前先压到安全区间，
 * 免得一上来就被 400。返回值不会超过模型上限。
 */
export function maxTokensFor(model, requested) {
  const m = String(model || '').toLowerCase();
  const want = Number(requested) || 2048;
  let cap = 4095;
  if (m.includes('glm-4-flash') || m.includes('glm-4.5-flash') || m.includes('glm-4.7-flash')) cap = 2047;
  else if (m.includes('glm-4-air') || m.includes('glm-4-plus') || m.includes('glm-4-long')) cap = 4095;
  // 推理类模型（GLM-4.5 以后的新型号）把一部分额度花在"思考"上，正文可用空间要留足。
  // glm-5.3-flash 实测 8191 也被接受（2026-10-18 真机验证），分镜 JSON 不再被腰斩。
  if (/glm-[4-9]\.\d+$|glm-5|glm-4\.5$|glm-4\.6$|glm-4\.7$/.test(m)) cap = 8191;
  return Math.max(256, Math.min(want, cap));
}

/**
 * 发起一次对话。
 * @param {object} opts
 * @param {string} opts.system   系统提示
 * @param {string} opts.user     用户内容
 * @param {(delta:string, full:string)=>void} [opts.onDelta] 传入则走流式
 * @param {AbortSignal} [opts.signal]
 * @param {string} [opts.topic] 结构化题材文本；缺省取当前剧本，不扫描 user 提示词
 */
function topicFromScript(script) {
  if (!script) return '';
  const text = value => String(value || '').trim();
  const genres = Array.isArray(script.genres) ? script.genres : [script.genres];
  return [
    text(script.title) && `剧名：${text(script.title)}`,
    text(script.logline) && `一句话故事：${text(script.logline)}`,
    text(script.type) && `形式：${text(script.type)}`,
    genres.filter(Boolean).length && `题材：${genres.filter(Boolean).map(text).join('、')}`,
    text(script.goal) && `目标：${text(script.goal)}`
  ].filter(Boolean).join('\n');
}

function currentScriptTopic() {
  const current = state.currentScript || state.genDraft
    || [...state.scripts].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  return topicFromScript(current);
}

export async function chat(opts) {
  const { system, user, onDelta, signal, temperature, maxTokens = 2048, timeout = 150000, skill = true, topic } = opts;
  // 台账留痕（2026-12-15）：作业场景要求「AI 帮了什么」看得见。
  // 调用方传 opts.stage 才会记，不传不影响原有行为——避免漏改的调用点静默改变语义。
  const ledgerStage = opts.stage || '';
  const ledgerScriptId = opts.scriptId || '';
  const ledgerModel = opts.model || state.settings.model || 'glm-4-flash';
  async function leaveTrace(outText, usedModel) {
    if (!ledgerStage) return;
    try {
      await ledgerRecord({
        stage: ledgerStage,
        model: usedModel || ledgerModel,
        prompt: user,
        output: outText,
        outChars: String(outText || '').length,
        scriptId: ledgerScriptId
      });
    } catch { /* 台账失败不能影响生成 */ }
  }
  const selfKey = cleanKey(state.settings.apiKey);
  if (!selfKey && !freeChannelOpen()) {
    throw new AIError('NO_KEY', '还没有配置 AI：线上版打开就能直接用；本机版到设置里花两分钟填一个 Key（有小贴士跟着做）');
  }

  const messages = [];
  // 编剧技能统一在这里装（一处注入，大纲/正文/续写/润色/分镜/文书全面生效）。
  // 大师路由只看结构化题材，完整 user 提示词里的固定写作规则不能参与题材匹配。
  if (system) {
    const skillTopic = topic !== undefined ? String(topic || '') : currentScriptTopic();
    messages.push({ role: 'system', content: skill ? systemWithSkill(system, state.settings.scriptSkill, skillTopic) : system });
  }
  messages.push({ role: 'user', content: user });

  // 选中的模型不存在 / 没余额时，本会话自动改用这个免费模型把当前请求跑完。
  // 只换一次，且不写回设置——换不换模型是用户的决定，这里只是不让整趟生成卡死。
  const FALLBACK_MODEL = 'glm-4-flash';
  const picked = state.settings.model || 'glm-4-flash';
  // opts.model：个别功能必须用特定模型（如程式评分要视觉模型），调用方显式指定时优先
  let model = sessionFallback ? FALLBACK_MODEL : (opts.model || picked);
  let usingFallback = !!sessionFallback;

  const body = {
    model,
    messages,
    temperature: typeof temperature === 'number' ? temperature : (Number(state.settings.temperature) || 0.85),
    max_tokens: maxTokensFor(model, maxTokens),
    stream: !!onDelta
  };
  // 推理类模型（GLM-4.5 以后的新型号）默认会先"思考"，把额度吃光，
  // 表现为正文为空。low 档能把思考压到最小；不认这个字段的服务会直接忽略它。
  if (!('reasoning_effort' in body)) body.reasoning_effort = 'low';

  const maxTries = 3;
  let lastErr = null;
  let tokenDowngraded = false;

  for (let attempt = 1; attempt <= maxTries; attempt++) {
    const ctrl = new AbortController();
    let timedOut = false;
    const onOuterAbort = () => ctrl.abort();
    if (signal) signal.addEventListener('abort', onOuterAbort, { once: true });
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, timeout);

    let res;
    try {
      const targetUrl = endpoint(body.model);
      const crossOrigin = isCrossOriginUrl(targetUrl);
      // 跨域直连官方模型接口时仅传标准头，避免自定义头触发 CORS 预检拒绝；
      // 走同源 /api/chat 或 Node 单测注入的地址时保持原有双保险透传头
      const headers = crossOrigin
        ? {
            'Content-Type': 'application/json',
            ...(selfKey ? { 'Authorization': 'Bearer ' + selfKey } : {})
          }
        : {
            'Content-Type': 'application/json',
            ...(selfKey ? {
              // 线上网关有时会占用 Authorization，所以同一个 Key 再放一份在自定义头里
              'Authorization': 'Bearer ' + selfKey,
              'X-Studio-Key': selfKey
            } : {}),
            // v3.4.2 教室模式：填了教室码就走教室大配额池（全班共享），不占每 IP 限额
            'X-Studio-Classroom': String(state.settings.classroomCode || '').trim(),
            // 软闸门配套（20261207）：jusian-idea 专职模型只在灵感页放行，服务端按此头校验
            // typeof 守卫：Node 单测环境没有 window，直接读会让 chat() 整体抛错（离线测试全红）
            'X-Studio-Page': String((typeof window !== 'undefined' && window.__STUDIO_PAGE__) || '')
          };
      res = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
    } catch (e) {
      clearTimeout(timer);
      if (signal && signal.aborted) throw new AIError('ABORT', '已取消');
      if (timedOut) {
        const info = classifyUpstream({ kind: 'timeout' });
        await noteFailure(info);
        throw new AIError('TIMEOUT', '响应超时，已停止（上游在排队，等一两分钟再试）');
      }
      state.aiDown = true;
      state.aiDownAt = Date.now();
      await noteFailure(classifyUpstream({ kind: 'network' }));
      // P3（2026-11-22）：连不上时按模型前缀给"是谁没开"的具体指引——
      // neige-* 走本机网关、ollama 走 11434，失败原因完全不同，笼统一句"开着 server"帮不了人
      throw new AIError('NETWORK', networkHint(body.model));
    }

    if (!res.ok) {
      let detail = '';
      let code = '';
      try {
        const j = await res.json();
        detail = (j && j.error && (j.error.message || j.error.code)) || j.message || '';
        code = (j && j.error && j.error.code) || '';
      } catch { /* 不是 JSON 就算了 */ }
      clearTimeout(timer);

      // 纵深防御：有的服务商会把 Key 回显在错误里，这段文案是要弹给用户看的
      if (detail && selfKey && detail.includes(selfKey)) detail = detail.split(selfKey).join('****');

      const info = classifyUpstream({ status: res.status, code, detail });
      await noteFailure(info);

      // 零配置免费通道的专属错误语义：自己没填 Key 时，401/429 的含义完全不同于
      // "Key 填错了"——照搬通用文案（"复制时带了空格"）会把小白吓跑，
      // 通道的事要用通道自己的话讲
      if (!selfKey && info.kind === 'auth') {
        throw new AIError('AUTH', '免费体验通道暂时没开：到设置页照小贴士花两分钟填一个自己的 Key（智谱免费额度，之后不限次数）');
      }
      if (!selfKey && info.kind === 'busy' && /免费额度|教室额度/.test(detail)) {
        // server 端"额度用尽"的 429 自带人话（明天再来 / 填自己的 Key / 教室码），
        // 原样透传且不重试——通用重试逻辑只会让小白干等八秒再看到一句笼统的"请求太频繁"
        throw new AIError('RATE', detail);
      }

      // 选中的模型用不了（不存在 / 余额不足）：同一个请求换免费模型再发一次。
      // 不这么做的话，用户选了付费模型又没余额，会连着看到三次"请求太频繁"，
      // 然后整趟生成失败——而他真正想说的是"我没钱，用免费的"。
      if ((info.kind === 'model' || info.kind === 'balance') && !usingFallback && picked !== FALLBACK_MODEL) {
        sessionFallback = { from: picked, to: FALLBACK_MODEL, why: info.kind, at: Date.now() };
        usingFallback = true;
        model = FALLBACK_MODEL;
        body.model = model;
        body.max_tokens = maxTokensFor(model, maxTokens);
        await sleep(200);
        continue;
      }

      if (info.kind === 'token' && !tokenDowngraded && attempt < maxTries) {
        // 输出上限设太高被拒，砍一半再来
        tokenDowngraded = true;
        body.max_tokens = Math.max(512, Math.floor(body.max_tokens / 2));
        await sleep(300);
        continue;
      }

      // 排队 / 限流 / 服务端抖：值得再试。Key 错、没余额、模型不存在：重试是浪费用户时间。
      if (info.retry && attempt < maxTries) {
        lastErr = new AIError(errorCodeOf(info.kind), info.message);
        await sleep(attempt * 2500);
        continue;
      }

      if (info.kind === 'server' || info.kind === 'timeout') {
        state.aiDown = true;
        state.aiDownAt = Date.now();
      }
      throw new AIError(errorCodeOf(info.kind), info.message);
    }

    state.aiDown = false;
    state.aiDownAt = 0;
    state.aiLastError = null;
    setMeta('ai:lastError', null).catch(() => {});
    // 间隔闸状态提到 try 外：catch 也要读 stalled / 清 gapTimer（块级作用域内外要一致）
    let stalled = false;
    let gapTimer = null;

    try {
      if (!onDelta) {
        const j = await res.json();
        clearTimeout(timer);
        const msg = j.choices && j.choices[0] && j.choices[0].message;
        // 正文空但有一堆 reasoning_content：额度全被思考吃掉了，不能当成功返回
        if (msg && !msg.content && msg.reasoning_content) {
          throw new AIError('REASONING', '模型把额度全用在思考上了，正文是空的');
        }
        const nonStreamOut = (msg && msg.content || '').trim();
        await leaveTrace(nonStreamOut, model);
        return nonStreamOut;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let out = '';
      let sawReasoning = false;
      // 间隔闸：首字吐出后，若长时间再无新字，主动掐断，不让 spinner 一直转。
      // 依据：流式响应的"两次增量之间的间隔"要单独设超时，光有请求总超时不够——
      // 连接没关、上游卡住时，用户只能干等满 90s 总超时才报错，感受就是"按了没反应"。
      // 首字前不启用：上游排队可能一两分钟（见 fetch 阶段 TIMEOUT 文案），留足时间。
      // stallMs 仅供测试注入短值，正常路径固定 22s（工程折中值，非实测 P99；opts 不暴露给 UI）
      const STALL_MS = Number(opts.stallMs) > 0 ? Number(opts.stallMs) : 22000;
      const armGap = () => {
        clearTimeout(gapTimer);
        gapTimer = setTimeout(() => { stalled = true; ctrl.abort(); }, STALL_MS);
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const payload = t.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;
          try {
            const j = JSON.parse(payload);
            const d = j.choices && j.choices[0] && j.choices[0].delta;
            if (!d) continue;
            // 推理内容一律不进正文，只记一笔
            if (d.reasoning_content) sawReasoning = true;
            const delta = d.content || '';
            if (delta) { out += delta; onDelta(delta, out); armGap(); }
          } catch { /* 半截 json，跳过 */ }
        }
      }
      clearTimeout(timer);
      clearTimeout(gapTimer);
      if (!out && sawReasoning) {
        throw new AIError('REASONING', '模型把额度全用在思考上了，正文是空的');
      }
      const streamOut = out.trim();
      await leaveTrace(streamOut, model);
      return streamOut;
    } catch (e) {
      clearTimeout(timer);
      clearTimeout(gapTimer);
      if (e instanceof AIError) throw e;
      if (signal && signal.aborted) throw new AIError('ABORT', '已取消');
      // 首字后长时间不再吐字：主动掐断的间隔闸，不把连接标记为故障（可能只是这一趟卡了）
      if (stalled) throw new AIError('STALL', '模型写到一半停住了，已停止。上面已经写出的部分还在，可以接着用，也可以再点一次重试');
      if (timedOut) throw new AIError('TIMEOUT', '响应超时，已停止');
      state.aiDown = true;
      throw new AIError('STREAM', '接收内容时断开了：' + (e.message || e));
    } finally {
      if (signal) signal.removeEventListener('abort', onOuterAbort);
    }
  }

  throw lastErr || new AIError('UNKNOWN', '未知错误');
}

/** 设置页用的连通性测试 */
export async function testConnection() {
  return chat({
    system: '你是一个连通性测试助手。',
    user: '只回复两个字：正常',
    maxTokens: 32,
    timeout: 30000,
    temperature: 0,
    skill: false
  });
}
