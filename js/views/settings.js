/**
 * 设置：模型、写作偏好、数据备份
 */
import {
  state, saveSettings, exportBackup, importBackup, wipeAll,
  listSnapshots, restoreSnapshot,
  SCRIPT_TYPES, normalizeType, summary, getMeta, setMeta
} from '../store.js';
import { esc, $, toast, debounce, download, pickFile, confirmDialog, copyText, openModal } from '../ui.js';
import { openGuide, isShared } from '../welcome.js';
import { canInstall, promptInstall, isStandalone, installSteps, platform } from '../pwa.js';
import { testConnection, aiFallback, keyLooksZhipu, cleanKey, ollamaStatus } from '../ai.js';
import { classifyThrown } from '../upstream-error.js';
import { runDiagnosis, overallLabel, LEVELS } from '../diagnose.js';
import { buildMetricsReport, metricsToMarkdown, feedbackToTsv } from '../metrics.js';
import { all as dbAll, del as dbDel } from '../db.js';
import { openAbout, clearDemoData } from '../about.js';
import { AI_ENGINES, engineOf } from '../ai-offline.js';
import { TRIAL_MODULES_V54, getTelemetry, collectTrialRecords, buildTrialCsv, buildUsageEvidenceMarkdown } from '../usage-telemetry.js';
import { listSubs } from '../creation-task.js';

export const TITLE = '设置';
export const SUBTITLE = '模型、写作偏好、数据备份、分享链接都在这里';

const MODEL_PRESETS = [
  'glm-5.3-flash',
  'glm-5.3-flashx',
  'glm-4.5-air',
  'glm-4-flash',
  'glm-4-plus'
];

/**
 * 多引擎支持：各家都是 OpenAI 兼容协议，由本机 server 按模型名前缀路由。
 * 每个引擎独立保存自己的 Key（存本机浏览器），切换互不覆盖。
 * defaultModel 是该引擎开箱即用的型号；models 是下拉候选（可手改）。
 */
const ENGINES = AI_ENGINES;

export function mount(root) {
  const s = state.settings;

  root.innerHTML = `
    <div style="max-width:760px">

      <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <button class="btn" id="btnAbout" type="button">关于本作品</button>
      </div>

      <section class="card">
        <div class="card-h">
          <div class="card-t">一键体检</div>
          <span class="small muted" id="diagAt"></span>
        </div>
        <div class="card-b">
          <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center">
            <button class="btn btn-primary" id="btnDiag" type="button">开始体检</button>
            <button class="btn btn-sm" id="btnDiagCopy" type="button" hidden>复制结果</button>
            <span class="small" id="diagSum" style="color:var(--ink-2);line-height:1.7">
              挨个问一遍：服务、存储、录制、模型、出图、配音、数据。约十秒。
            </span>
          </div>
          <div class="diag-list" id="diagList"></div>
          <div class="notice info" style="margin-top:12px">
            哪一项显示「有问题」，就照着它下面那行红字做——不用猜是没填 Key、没额度，还是这台浏览器不支持。
          </div>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">选择想用的 AI</div>
          <span class="small muted" id="aiState"></span>
        </div>
        <div class="card-b">
          <div class="field">
            <label class="field-label">
              用哪家 AI
              <span class="field-hint">不同家各有擅长，通行证各自独立保存</span>
            </label>
            <select class="select" id="engine">
              ${ENGINES.map(e => `<option value="${e.id}"${e.id === (s.engine || 'glm') ? ' selected' : ''}>${e.name}</option>`).join('')}
            </select>
            <div class="small muted" id="engineHint" style="margin-top:6px;line-height:1.85"></div>
          </div>

          <div class="field">
            <label class="field-label">
              你的通行证（Key）
              <span class="field-hint">只存在这台电脑的浏览器里</span>
            </label>
            <div class="row">
              <input class="input" id="apiKey" type="password" placeholder="把官网给你的那串 Key 粘到这里" autocomplete="off">
              <button class="btn" id="btnEye" type="button">显示</button>
              <button class="btn" id="btnTest" type="button">测试连接</button>
            </div>
            <div class="small muted" style="margin-top:6px">
              只保存在本机浏览器（IndexedDB），不上传任何服务器。拿法看上面那行字：点「打开官网」→ 注册 → 建一个 Key → 复制 → 粘到这里。
            </div>
            <div class="small" style="margin-top:6px;line-height:1.75">
              💡 <b>不填也能用</b>：线上版 / 手机 App 直接关掉这页去点「生成」就行——每天 20 次免费体验，不用注册任何东西。填了 Key 之后不限次数。
            </div>
            <div class="small" id="aiWhy" hidden style="margin-top:8px;line-height:1.75"></div>
          </div>

          <div class="row" style="gap:12px">
            <div class="field grow">
              <label class="field-label">模型</label>
              <input class="input" id="model" list="modelList" placeholder="glm-4-flash">
              <datalist id="modelList">
                ${engineOf(s.engine || 'glm').models.map(m => `<option value="${m}"></option>`).join('')}
              </datalist>
            </div>
            <div class="field" style="width:130px">
              <label class="field-label">温度</label>
              <input class="input mono" id="temp" type="number" min="0" max="1.5" step="0.05">
            </div>
          </div>

          <div class="small muted" style="line-height:1.85;margin-top:-4px">
            <strong>关于模型</strong>：默认的 <code>glm-5.3-flash</code> 是同系列最新版，格式和台词都比
            <code>glm-4-flash</code> 稳得多，免费额度内可用。它属于"始终思考"的推理模型，
            请求会自动带 <code>reasoning_effort=low</code> 把思考压到最小，所以稍慢一点但稳。
            想要更快可以换 <code>glm-4-flash</code>（老模型，同一提示词的输出波动大，靠质检和自动改一版兜）。
          </div>

          <div class="field" style="margin-bottom:0">
            <label class="field-label">
              接口地址
              <span class="field-hint">默认 /api/chat（本机代理转发，不会被 CORS 拦）</span>
            </label>
            <input class="input" id="apiBase" spellcheck="false" placeholder="/api/chat">
          </div>

          <div class="field" style="margin-bottom:0">
            <label class="field-label">
              教室码 <span class="badge">教室模式</span>
              <span class="field-hint">上课全班共用一个 WiFi 时，填老师发的教室码——AI 额度走教室大池，不占个人每日限额。没有就留空。</span>
            </label>
            <input class="input" id="classroomCode" spellcheck="false" maxlength="40" placeholder="留空 = 个人额度">
          </div>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">用量<span class="badge">本机记账</span></div>
          <button class="btn btn-sm" id="btnUsage" type="button">刷新</button>
        </div>
        <div class="card-b">
          <div id="usageBox"><span class="small muted">正在读…</span></div>
          <div class="small muted" style="margin-top:10px;line-height:1.8">
            只记次数和 token，<b>不记内容、不上传</b>，存在这台电脑的 <code>.data/usage.json</code>。
            余额这里看不到——模型那边没有公开的余额接口，编一个数字比不给更糟；
            额度是不是用完了，去设置上方的「一键体检」查，那条会真发一次请求。
          </div>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">作品技术指标</div>
          <span class="small muted">参赛申报用，一键生成</span>
        </div>
        <div class="card-b">
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <button class="btn btn-primary" id="btnMetrics" type="button">生成技术指标报告</button>
          </div>
          <div class="small muted" style="margin-top:10px;line-height:1.8">
            汇总静态指标（源码规模、测试体系，版本快照实测）与本机运行数据（剧本、字数、润色稿、AI 调用次数），
            生成一份 Markdown 报告，可直接复制进申报书或存档。全程只读本机数据，不发请求。
          </div>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">实拍素材<span class="badge">选填</span></div>
          <span class="small muted">免费商用 · 不用署名</span>
        </div>
        <div class="card-b">
          <div class="field" style="margin-bottom:10px">
            <label class="field-label">
              Pexels Key
              <span class="field-hint">只存在这台电脑的浏览器里</span>
            </label>
            <div class="row">
              <input class="input" id="stockKey" type="password" placeholder="粘 Pexels 的 API Key" autocomplete="off">
              <button class="btn" id="btnStockEye" type="button">显示</button>
              <button class="btn" id="btnStockTest" type="button">测试素材库</button>
            </div>
            <div class="small muted" style="margin-top:6px">
              Key 仅保存在本机浏览器（IndexedDB），不上传任何服务器。
            </div>
          </div>
          <div class="small muted" style="line-height:1.85">
            去 <code>pexels.com/api</code> 用邮箱注册（<b>不用绑卡、不要钱</b>），
            页面上直接就能看到一串 Key，粘过来即可。免费档每小时 200 次，够用。<br>
            填了以后，成片页 ③ 的「画面来源」会多出<b>实拍素材</b>和<b>自动混合</b>两档：
            空镜、街景、雨夜这类镜头直接用真实拍摄的片段，比 AI 画的有质感。人物镜不建议用——
            素材站里的人是别人，会和 AI 画的主角对不上脸。<br>
            不填也能用，只是没有这一档，其余一切照旧。
          </div>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h"><div class="card-t">写作偏好</div></div>
        <div class="card-b">
          <div class="row" style="gap:12px">
            <div class="field grow">
              <label class="field-label">新建剧本的默认形式</label>
              <select class="select" id="defaultType">
                ${SCRIPT_TYPES.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
              </select>
            </div>
            <div class="field" style="width:150px">
              <label class="field-label">台词语速</label>
              <input class="input mono" id="wps" type="number" min="2" max="9" step="0.5">
            </div>
            <div class="field" style="width:150px">
              <label class="field-label">正文字号</label>
              <input class="input mono" id="msSize" type="number" min="13" max="24" step="1">
            </div>
          </div>
          <div class="small muted">语速用于分镜表估算时长：中文台词一般 4–5 字/秒。</div>

          <label class="check-row" for="autoRewrite">
            <input type="checkbox" id="autoRewrite">
            <span>
              <strong>生成后自动改一版</strong>
              <em>自检发现格式错误或人味分低于 6 时，自动按问题重写一次；只有分数不降才采用。多花一次调用，换来开箱就能用。</em>
            </span>
          </label>
        </div>
      </section>

      <section class="card mt-18">
        <div class="card-h">
          <div class="card-t">数据</div>
          <span class="small muted">全部保存在本机浏览器</span>
        </div>
        <div class="card-b">
          <div class="grid-4" id="dataStats" style="margin-top:0;gap:10px"></div>
          <div class="row" style="gap:8px;margin-top:16px;flex-wrap:wrap">
            <button class="btn" id="btnExport">导出备份</button>
            <button class="btn" id="btnImport">导入备份</button>
            <button class="btn btn-danger" id="btnDemoClear" type="button">清除演示数据</button>
            <span class="grow"></span>
            <button class="btn btn-danger" id="btnWipe">清空所有数据</button>
          </div>
          <div class="notice info" style="margin-top:14px">
            备份是一个 JSON 文件。换电脑、换浏览器、或者清理浏览器数据之前，先导一份。
            另外<b>每天第一次打开，软件会自动拍一份快照存本机（留最近 7 天）</b>——忘导出也不至于全丢。
          </div>
          <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center" id="snapBox">
            <span class="small muted" id="snapLabel">正在读自动快照…</span>
          </div>
        </div>
      </section>

      <details class="card mt-18" id="aiTagNote">
        <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:13px 20px;flex-wrap:wrap">
          <b>📌 AI 生成内容的标识说明</b>
          <span class="small muted">发布前必读——国家有明文规定</span>
        </summary>
        <div class="card-b" style="padding-top:4px">
          <div class="small" style="line-height:1.9">
            按《人工智能生成合成内容标识办法》（国家网信办等四部门，2025 年 9 月 1 日施行）：<br>
            ① 本工具<b>合成导出的视频每一帧</b>右下角都带「人工智能生成合成」标识，<b>导出的首帧图片</b>同样自带标识——发布到抖音、视频号等平台时这就是合规凭据，请勿裁剪或遮挡；<br>
            ② 把 AI 生成的文字、图片发布到公开平台前，<b>要主动声明内容含 AI 生成部分</b>（各平台发布页都有"AI 生成"声明选项），恶意删除、篡改、隐匿标识是违规行为；<br>
            ③ 审计报告类文档自带"由剧作间自动生成"的署名；<br>
            ④ 你手动上传的照片是你自己拍的真实素材——它本身不需要 AI 标识，但<b>AI 按它改画出来的图仍算 AI 生成内容</b>，发布时同样要声明。<br>
            <span class="muted">依据：《人工智能生成合成内容标识办法》第六、九、十条；配套强制性国标《网络安全技术 人工智能生成合成内容标识方法》。</span>
          </div>
        </div>
      </details>

      <details class="card mt-18" id="settingsMore">
        <summary style="cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:13px 20px;flex-wrap:wrap">
          <b>更多</b>
          <span class="small muted">试用反馈 · 分享给别人 · 装到手机 / 桌面 · 几个要知道的事</span>
        </summary>

        <section class="card" style="margin:0 20px 12px;box-shadow:none;border:1px solid var(--line,#e8e2d9)">
          <div class="card-h">
            <div class="card-t">试用反馈<span class="badge">选填</span></div>
            <span class="small muted" id="trialCount"></span>
          </div>
          <div class="card-b">
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary" id="btnTrial" type="button">填写试用反馈</button>
              <button class="btn" id="btnTrialCsv" type="button">导出全部问卷（CSV）</button>
              <button class="btn" id="btnUsageEvidence" type="button">导出运行与试用统计（MD）</button>
            </div>
            <div class="small muted" style="margin-top:10px;line-height:1.8">
              8 道小题，两三分钟填完。问卷只存在这台电脑的浏览器里，不会自动上传；
              填完可以一键复制成汇总行，粘给收集的同学即可。
            </div>
          </div>
        </section>

        <section class="card" style="margin:0 20px 12px;box-shadow:none;border:1px solid var(--line,#e8e2d9)">
          <div class="card-h">
            <div class="card-t">分享给别人</div>
            <span class="small muted">对方用浏览器打开就能用</span>
          </div>
          <div class="card-b">
            <div class="field" style="margin-bottom:10px">
              <label class="field-label">当前地址</label>
              <div class="row" style="gap:8px">
                <input class="input mono share-url" id="shareUrl" readonly>
                <button class="btn btn-sm" id="btnCopyUrl">复制</button>
              </div>
            </div>
            <div class="row" style="gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary" id="btnCopyInvite">复制邀请文案</button>
              <button class="btn" id="btnGuide">打开使用说明</button>
            </div>
            <div class="notice info" style="margin-top:12px" id="shareHint"></div>
          </div>
        </section>

        <section class="card" style="margin:0 20px 12px;box-shadow:none;border:1px solid var(--line,#e8e2d9)">
          <div class="card-h">
            <div class="card-t">装到手机 / 桌面</div>
            <span class="small muted" id="pwaState"></span>
          </div>
          <div class="card-b">
            <div class="small" id="installBox" style="line-height:1.9;color:var(--ink-2)"></div>
            <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary" id="btnInstall" hidden>安装到桌面</button>
              <button class="btn" id="btnInstallHelp">看安装步骤</button>
            </div>
            <div class="notice info" style="margin-top:12px">
              装成 App 之后没有地址栏，断网也能打开；数据仍然存在这台设备里。
            </div>
          </div>
        </section>

        <section class="card" style="margin:0 20px 16px;box-shadow:none;border:1px solid var(--line,#e8e2d9)">
          <div class="card-h"><div class="card-t">几个要知道的事</div></div>
          <div class="card-b" style="font-size:12.5px;line-height:2;color:var(--ink-2)">
            <div>· 数据存在浏览器的 <b>IndexedDB</b> 里，<b>和网址绑定</b>。换域名、换端口、换浏览器都会看不到原来的内容。</div>
            <div>· 所以：换设备之前先「导出备份」，到新地方「导入备份」。</div>
            <div>· 无痕/隐私模式关闭后数据会清空，别在无痕窗口里写。</div>
            <div>· 点"生成/润色/续写/批注"时才会联网；断网会自动退到本地版本，界面上会标出来。</div>
            <div>· 本地版只做结构骨架和词句清理，写不出真正的新情节——这是老实话。</div>
            <div>· 这个页面不存任何人的数据，所有内容都在各自浏览器里；分享链接不会带走你的 Key。</div>
            <div>· <a href="/privacy.html" target="_blank" rel="noopener" style="color:var(--accent)">隐私政策</a>：反馈收哪些、AI 请求发给谁，都写在里面。</div>
          </div>
        </section>
      </details>

    </div>
  `;

  const apiKey = $('#apiKey', root), model = $('#model', root), temp = $('#temp', root), apiBase = $('#apiBase', root);
  const engineSel = $('#engine', root), engineHint = $('#engineHint', root), modelList = $('#modelList', root);
  const defaultType = $('#defaultType', root), wps = $('#wps', root), msSize = $('#msSize', root);
  const autoRewrite = $('#autoRewrite', root);
  const stockKeyEl = $('#stockKey', root);

  // 多引擎：每引擎独立存 Key。老数据（只有 apiKey）自动归到智谱名下。
  let curEngine = s.engine || 'glm';
  const keys = Object.assign({}, s.keys || {});
  if (!keys.glm && cleanKey(s.apiKey)) keys.glm = cleanKey(s.apiKey);

  function paintEngine() {
    const e = engineOf(curEngine);
    // R2（2026-11-22）：提示语附「打开官网」直达按钮——测试用户反馈
    // "有时间去找（官网）为什么不多点两下直接使用"。keyHint 是内部常量，inner 安全。
    const goBtn = !e.signup
      ? ''
      : (e.id === 'ollama'
        ? `<a class="btn btn-sm" href="${e.signup}" target="_blank" rel="noopener">去下载 Ollama →</a>`
        : `<a class="btn btn-sm" href="${e.signup}" target="_blank" rel="noopener">打开官网拿 Key →</a>`);
    engineHint.innerHTML = `${e.keyHint}　${goBtn}`;
    // P3：选 Ollama 时前置自检——告诉用户它在不在、装了几个模型，而不是等生成报错
    if (e.id === 'ollama') {
      const engineAtPick = curEngine;
      ollamaStatus().then(st => {
        if (curEngine !== engineAtPick) return; // 用户已经切走了，别覆盖别的提示
        const mark = st.ok ? '✅ ' : '⚠️ ';
        engineHint.innerHTML = `${mark}${st.hint}　${goBtn}`;
      }).catch(() => { /* 探测失败保留原提示 */ });
    }
    apiKey.value = keys[curEngine] || '';
    if (!model.value || model.dataset.engine !== curEngine) {
      model.value = (curEngine === (s.engine || 'glm') && s.model) ? s.model : e.defaultModel;
    }
    model.dataset.engine = curEngine;
    modelList.innerHTML = e.models.map(m => `<option value="${m}"></option>`).join('');
    engineSel.value = curEngine;
  }

  engineSel.addEventListener('change', async () => {
    // 先把当前输入的 Key 存回旧引擎，再切过去，互不覆盖
    keys[curEngine] = apiKey.value.trim();
    curEngine = engineSel.value;
    const e = engineOf(curEngine);
    paintEngine();
    await saveSettings({
      offlineOnly: curEngine === 'offline',
      engine: curEngine,
      keys,
      apiKey: keys[curEngine] || '',
      model: model.value
    });
    document.dispatchEvent(new CustomEvent('ai:changed'));
    toast('已切换到 ' + e.name, 'ok');
  });

  apiKey.value = keys[curEngine] || cleanKey(s.apiKey);
  stockKeyEl.value = s.stockKey || '';
  model.value = s.model || engineOf(curEngine).defaultModel;
  model.dataset.engine = curEngine;
  temp.value = s.temperature ?? 0.85;
  apiBase.value = s.apiBase || '';
  const classroomEl = $('#classroomCode', root);
  classroomEl.value = s.classroomCode || '';
  defaultType.value = normalizeType(s.defaultType || '5分钟短片');
  wps.value = s.wordsPerSecond || 4.5;
  msSize.value = s.manuscriptSize || 16;
  autoRewrite.checked = s.autoRewrite !== false;
  paintEngine();

  /**
   * 只提交用户真正动过的字段。
   * 之前是无条件把七个字段全量写回，于是出现一个问题：
   * 程序内部改了 settings（比如测试脚本写入 Key、或别的标签页改了），
   * 这一页的输入框还是旧值，只要碰任意一个字段，就会把 Key 覆盖成空。
   */
  const touched = new Set();

  const persist = debounce(async () => {
    const patch = {};
    if (touched.has('apiKey')) {
      patch.apiKey = apiKey.value.trim();
      keys[curEngine] = patch.apiKey;
      patch.keys = keys;
      patch.engine = curEngine;
    }
    if (touched.has('model')) patch.model = model.value.trim() || 'glm-4-flash';
    if (touched.has('temperature')) patch.temperature = clampTemp(temp.value);
    if (touched.has('apiBase')) patch.apiBase = apiBase.value.trim();
    if (touched.has('classroomCode')) patch.classroomCode = classroomEl.value.trim();
    if (touched.has('defaultType')) patch.defaultType = defaultType.value;
    if (touched.has('wordsPerSecond')) patch.wordsPerSecond = Number(wps.value) || 4.5;
    if (touched.has('manuscriptSize')) patch.manuscriptSize = Number(msSize.value) || 16;
    if (touched.has('autoRewrite')) patch.autoRewrite = autoRewrite.checked;
    if (touched.has('stockKey')) patch.stockKey = stockKeyEl.value.trim();
    if (!Object.keys(patch).length) return;
    touched.clear();
    await saveSettings(patch);
    document.dispatchEvent(new CustomEvent('ai:changed'));
    document.dispatchEvent(new CustomEvent('settings:typography'));
  }, 500);

  /** 温度允许填 0，所以不能用 `Number(v) || 0.85` 这种写法 */
  function clampTemp(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0.85;
    return Math.min(1.5, Math.max(0, n));
  }

  function reportStamp() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
  }

  paintAiWhy();

  $('#btnAbout', root).addEventListener('click', openAbout);

  const mark = k => () => { touched.add(k); persist(); };
  apiKey.addEventListener('input', mark('apiKey'));

  /* 粘贴时最常带进来的就是首尾引号和隐藏空白——这类 Key 发上去必然 401。
     失焦时发现就当场改掉，并告诉用户"我帮你去了引号"，省得他以为自己复制错了。 */
  apiKey.addEventListener('change', async () => {
    const raw = apiKey.value;
    const fixed = cleanKey(raw);
    if (fixed === raw) return;
    apiKey.value = fixed;
    await persist.flush();
    await saveSettings({ apiKey: fixed });
    paintAiWhy();
    toast('Key 外面带了引号或空格，已经自动去掉了', 'ok');
  });
  model.addEventListener('input', mark('model'));
  temp.addEventListener('input', mark('temperature'));
  apiBase.addEventListener('input', mark('apiBase'));
  classroomEl.addEventListener('input', mark('classroomCode'));
  defaultType.addEventListener('change', mark('defaultType'));
  wps.addEventListener('change', mark('wordsPerSecond'));
  msSize.addEventListener('change', mark('manuscriptSize'));
  autoRewrite.addEventListener('change', mark('autoRewrite'));
  stockKeyEl.addEventListener('input', mark('stockKey'));

  $('#btnStockEye', root).addEventListener('click', () => {
    stockKeyEl.type = stockKeyEl.type === 'password' ? 'text' : 'password';
    $('#btnStockEye', root).textContent = stockKeyEl.type === 'password' ? '显示' : '隐藏';
  });

  /* 测素材库：搜一个 city，看回不回得来。这是唯一会真的打素材站的按钮 */
  $('#btnStockTest', root).addEventListener('click', async () => {
    const btn = $('#btnStockTest', root);
    if (!stockKeyEl.value.trim()) { toast('先粘 Pexels Key（pexels.com/api 免费注册）', 'warn'); stockKeyEl.focus(); return; }
    await persist.flush();
    btn.disabled = true;
    const old = btn.textContent;
    btn.innerHTML = '<span class="spinner dark"></span> 测试中';
    try {
      const r = await fetch('/api/stock?q=' + encodeURIComponent('city night') + '&perPage=3', {
        headers: { 'X-Studio-Stock-Key': stockKeyEl.value.trim() },
        cache: 'no-store'
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j.error && j.error.message) || ('返回 ' + r.status));
      const n = (j.items || []).length;
      toast(n ? `素材库通了，搜到 ${n} 段可用片段` : '通了，但这个关键词没素材（换个词试试）', n ? 'ok' : 'warn');
    } catch (e) {
      toast(e.message || '素材库连不上', 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = old;
    }
  });

  $('#btnEye', root).addEventListener('click', () => {
    apiKey.type = apiKey.type === 'password' ? 'text' : 'password';
    $('#btnEye', root).textContent = apiKey.type === 'password' ? '显示' : '隐藏';
  });

  /* 测试连接 */
  $('#btnTest', root).addEventListener('click', async () => {
    const btn = $('#btnTest', root);
    if (!apiKey.value.trim()) { toast('先填 API Key', 'warn'); apiKey.focus(); return; }
    await persist.flush();
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner dark"></span> 测试中';
    try {
      const t = await testConnection();
      toast('连接正常，模型回了：' + (t || '（空）'), 'ok');
      $('#aiState', root).textContent = '连通正常';
      $('#aiState', root).style.color = '';
    } catch (e) {
      const info = classifyThrown(e);
      toast(info.title, 'err');
      $('#aiState', root).textContent = info.title;
      $('#aiState', root).style.color = 'var(--err, #d33)';
    } finally {
      btn.disabled = false;
      btn.textContent = '测试连接';
      paintAiWhy();
    }
  });

  /* 「上次为什么没连上」：把上游状态码和下一步做什么直接摆在 Key 旁边。
     用户看到"过期/无效"时最需要的是这一句——它决定是去重新粘 Key，
     还是去充余额，还是单纯等一会儿。 */
  function paintAiWhy() {
    const box = $('#aiWhy', root);
    if (!box) return;
    const last = state.aiLastError;
    const fb = aiFallback();
    const parts = [];
    // Key 格式先本地看一眼：能在发请求前抓住"带了引号 / 只复制一半"这类粘贴事故，
    // 不用等上游回一个 401 才知道
    const k = cleanKey(state.settings.apiKey);
    const base = (state.settings.apiBase || '').trim();
    if (k && (!base || base === '/api/chat') && !keyLooksZhipu(k)) {
      parts.push('<b>这个 Key 不像智谱的格式</b>（智谱是「32 位.16 位」两段，中间一个点）。'
        + '常见原因：粘贴时带了引号或空格、只复制了一半、粘的是示例文字。');
    }
    if (last) {
      const when = last.at ? new Date(last.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';
      parts.push(`<b>${esc(last.title)}</b>${last.code ? `（上游 ${esc(last.code)}）` : ''}${when ? ` · ${when}` : ''}`);
    }
    if (fb) {
      const why = fb.why === 'balance' ? '余额不足' : '模型不可用';
      parts.push(`本会话已自动把模型从 <code>${esc(fb.from)}</code> 换成免费的 <code>${esc(fb.to)}</code>（原因：${why}）。`
        + `　<a href="javascript:void(0)" id="aiKeepFallback" style="color:var(--accent)">就把模型设成 ${esc(fb.to)}</a>`);
    }
    if (!parts.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = parts.map(p => `<div>${p}</div>`).join('');
    const keep = $('#aiKeepFallback', box);
    if (keep) keep.addEventListener('click', async () => {
      const f = aiFallback();
      if (!f) return;
      await saveSettings({ model: f.to });
      model.value = f.to;
      toast('模型已改成 ' + f.to + '，之后都走这个', 'ok');
      paintAiWhy();
    });
  }

  /* ---------- 一键体检 ---------- */
  const diagList = $('#diagList', root), diagAt = $('#diagAt', root);
  const diagSum = $('#diagSum', root), btnDiag = $('#btnDiag', root);
  const btnDiagCopy = $('#btnDiagCopy', root);
  let lastDiag = null;

  const stampOf = ts => {
    const d = new Date(ts || Date.now());
    const p = n => String(n).padStart(2, '0');
    return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  function diagRow(it) {
    const label = (LEVELS[it.level] || LEVELS.skip).label;
    return `<div class="diag-row" data-level="${esc(it.level)}" data-id="${esc(it.id)}">
      <span class="diag-badge">${esc(label)}</span>
      <div class="diag-body">
        <div class="diag-name">${esc(it.name)}${it.ms ? `<span class="diag-ms">${it.ms} ms</span>` : ''}</div>
        <div class="diag-detail">${esc(it.detail || '')}</div>
        ${it.hint ? `<div class="diag-hint">→ ${esc(it.hint)}</div>` : ''}
      </div>
    </div>`;
  }

  function paintDiag(res) {
    lastDiag = res;
    diagList.innerHTML = (res.items || []).map(diagRow).join('');
    const bad = (res.items || []).filter(i => i.level === 'fail').length;
    const warn = (res.items || []).filter(i => i.level === 'warn').length;
    const badge = res.overall === 'ok' ? '全部通过' : `${bad} 项有问题 / ${warn} 项注意`;
    diagSum.textContent = `${badge} —— ${overallLabel(res.overall)}`;
    diagSum.dataset.level = res.overall || '';
    diagAt.textContent = '上次体检 ' + stampOf(res.at);
    if (btnDiagCopy) btnDiagCopy.hidden = !(res.items || []).length;
  }

  /** 一键复制成纯文本：出问题时直接甩给帮忙的人看，比截图有用 */
  function diagText(res) {
    const lines = [
      '剧作间 · 体检报告',
      '时间：' + stampOf(res.at),
      '结论：' + overallLabel(res.overall)
    ];
    for (const it of res.items || []) {
      const label = (LEVELS[it.level] || LEVELS.skip).label;
      lines.push('');
      lines.push(`[${label}] ${it.name}${it.ms ? ' · ' + it.ms + 'ms' : ''}`);
      lines.push('  ' + (it.detail || ''));
      if (it.hint) lines.push('  → ' + it.hint);
    }
    lines.push('');
    lines.push('（模型：' + (state.settings.model || '未设') + ' · 浏览器：' + navigator.userAgent + '）');
    return lines.join('\n');
  }

  btnDiagCopy.addEventListener('click', () => {
    if (!lastDiag) { toast('先跑一遍体检', 'warn'); return; }
    copyText(diagText(lastDiag));
  });

  btnDiag.addEventListener('click', async () => {
    btnDiag.disabled = true;
    btnDiag.innerHTML = '<span class="spinner dark"></span> 体检中';
    diagList.innerHTML = '';
    diagSum.textContent = '正在一项一项问……';
    diagSum.dataset.level = '';
    try {
      const res = await runDiagnosis((it, i, n) => {
        diagList.insertAdjacentHTML('beforeend', diagRow(it));
        diagSum.textContent = `正在检查（${i}/${n}）：${it.name}`;
      });
      if (!root.isConnected) return;
      paintDiag(res);
      await setMeta('diag:last', res);
      toast(res.overall === 'ok' ? '体检完成：全部通过' : '体检完成，看一下标红的那几项',
        res.overall === 'ok' ? 'ok' : 'warn');
    } catch (e) {
      diagSum.textContent = '体检没跑完：' + (e.message || e);
    } finally {
      btnDiag.disabled = false;
      btnDiag.textContent = '重新体检';
      paintAiWhy();
    }
  });

  // 上次的结果先画出来：不点按钮也能看到昨天到底哪一项坏了
  (async () => {
    try {
      const last = await getMeta('diag:last');
      if (!root.isConnected || !last || !Array.isArray(last.items) || !last.items.length) return;
      if (diagList.children.length) return;
      paintDiag(last);
    } catch { /* 没存过就算了 */ }
  })();

  /* ---------- 用量（本机账本，服务端记的） ---------- */
  const usageK = n => Number(n || 0).toLocaleString('zh-CN');

  function usageTiles(u) {
    const t = u.today || {}, w = u.week || {};
    const tok = t.chatTokens
      ? (t.chatTokens >= 1000 ? (t.chatTokens / 1000).toFixed(1) + 'k token' : t.chatTokens + ' token')
      : 'token 没回传';
    const tiles = [
      { k: 'AI 调用', v: usageK(t.chatCalls) + ' 次', n: tok, w: usageK(w.chatCalls) + ' 次' },
      { k: '出图', v: usageK(t.imageCalls) + ' 张', n: '免费档', w: usageK(w.imageCalls) + ' 张' },
      { k: '配音', v: usageK(t.ttsCalls) + ' 句', n: usageK(t.ttsChars) + ' 字', w: usageK(w.ttsCalls) + ' 句' },
      { k: '本机动作', v: usageK(t.animCalls) + ' 段', n: t.animSeconds ? (Math.round(t.animSeconds / 60 * 10) / 10) + ' 分钟' : '—', w: usageK(w.animCalls) + ' 段' }
    ];
    return tiles.map(x => `
      <div class="usage-cell">
        <div class="usage-k">${esc(x.k)}</div>
        <div class="usage-v">${esc(x.v)}</div>
        <div class="usage-n">今天 · ${esc(x.n)}</div>
        <div class="usage-n">近 7 天 ${esc(x.w)}</div>
      </div>`).join('');
  }

  async function loadUsage() {
    const box = $('#usageBox', root);
    if (!box) return;
    try {
      const r = await fetch('/api/usage', { cache: 'no-store' });
      if (!r.ok) throw new Error('返回 ' + r.status);
      const u = await r.json();
      const t = u.today || {};
      const empty = !(t.chatCalls || t.imageCalls || t.ttsCalls || t.animCalls);
      box.innerHTML = `<div class="usage-grid">${usageTiles(u)}</div>`
        + (empty ? '<div class="small muted" style="margin-top:8px">今天还没有调用。这本账从你第一次生成开始记。</div>' : '');
    } catch (e) {
      box.innerHTML = `<span class="small muted">读不到用量（${esc((e && e.message) || '失败')}）</span>`;
    }
  }
  loadUsage();
  $('#btnUsage', root).addEventListener('click', loadUsage);

  /* ---------- 作品技术指标报告 ---------- */
  $('#btnMetrics', root).addEventListener('click', async () => {
    // AI 调用次数来自服务端本机记账；拿不到（离线/分享版）不影响其余指标
    let usage = null;
    try {
      const r = await fetch('/api/usage', { cache: 'no-store' });
      if (r.ok) {
        const u = await r.json();
        const sum = f => ((u.recent || []).reduce((a, d) => a + (d[f] || 0), 0));
        usage = {
          aiCalls: sum('chatCalls'),
          imageCalls: sum('imageCalls'),
          ttsCalls: sum('ttsCalls'),
          animCalls: sum('animCalls')
        };
      }
    } catch { /* 离线就算了 */ }
    const md = metricsToMarkdown(buildMetricsReport(state, usage));
    openModal({
      title: '作品技术指标报告',
      width: 680,
      body: `<pre class="mono" id="metricsMd" style="white-space:pre-wrap;font-size:12px;line-height:1.7;max-height:55vh;overflow:auto;background:var(--paper-2);border-radius:9px;padding:14px">${esc(md)}</pre>`,
      footer: `<button class="btn" id="btnMetricsCopy">复制</button>
        <button class="btn btn-primary" id="btnMetricsDownload">下载 .md</button>
        <button class="btn" data-close>关闭</button>`,
      onMount: mask => {
        mask.querySelector('#btnMetricsCopy').addEventListener('click', () => copyText(md));
        mask.querySelector('#btnMetricsDownload').addEventListener('click', () =>
          download(`剧作间技术指标报告-${reportStamp()}.md`, md, 'text/markdown;charset=utf-8'));
      }
    });
  });

  /* ---------- 试用反馈 ---------- */
  const TRIAL_MODULES = TRIAL_MODULES_V54;

  const btnTrialCsv = $('#btnTrialCsv', root);
  if (btnTrialCsv) {
    btnTrialCsv.addEventListener('click', async () => {
      const recs = await collectTrialRecords();
      if (!recs.length) { toast('还没有已保存的试用问卷', 'warn'); return; }
      download(`教学试用问卷汇总_${reportStamp()}.csv`, buildTrialCsv(recs), 'text/csv;charset=utf-8');
      toast('试用问卷 CSV 已导出', 'ok');
    });
  }
  const btnUsageEvidence = $('#btnUsageEvidence', root);
  if (btnUsageEvidence) {
    btnUsageEvidence.addEventListener('click', async () => {
      const recs = await collectTrialRecords();
      const md = buildUsageEvidenceMarkdown(getTelemetry(), recs, {
        scriptCount: (state.scripts || []).length,
        subCount: listSubs().length
      });
      download(`本机运行与试用统计报告_${reportStamp()}.md`, md, 'text/markdown;charset=utf-8');
      toast('运行与试用统计报告已导出', 'ok');
    });
  }

  async function trialHistoryCount() {
    try {
      const rows = await dbAll('meta');
      return rows.filter(r => String(r.id || '').startsWith('trial-feedback:')).length;
    } catch { return 0; }
  }

  async function paintTrialCount() {
    const el = $('#trialCount', root);
    if (!el) return;
    const n = await trialHistoryCount();
    el.textContent = n ? '已提交 ' + n + ' 份' : '还没有提交过';
  }
  paintTrialCount();

  function trialRadios(name, opts) {
    return opts.map(v =>
      `<label style="display:inline-flex;align-items:center;gap:6px;margin:4px 14px 0 0"><input type="radio" name="${name}" value="${esc(v)}"> ${esc(v)}</label>`).join('');
  }

  function trialFormHtml() {
    const mods = TRIAL_MODULES.map(v =>
      `<label style="display:inline-flex;align-items:center;gap:6px;margin:4px 14px 0 0"><input type="checkbox" name="tfMod" value="${esc(v)}"> ${esc(v)}</label>`).join('');
    return `
      <div class="small muted" id="trialModalCount" style="margin-bottom:8px"></div>
      <div class="field"><label class="field-label">1. 用了多久</label>${trialRadios('tfDur', ['1 周内', '1-4 周', '1 个月以上'])}</div>
      <div class="field"><label class="field-label">2. 用它完成了几份作业</label>
        <input class="input mono" id="tfTasks" type="number" min="0" max="99" step="1" style="width:130px"></div>
      <div class="field"><label class="field-label">3. 相比以前的方式，创作时间节省了</label>
        ${trialRadios('tfSave', ['没节省', '30% 以下', '30%-50%', '50% 以上'])}</div>
      <div class="field"><label class="field-label">4. 最有价值的模块（可多选）</label>${mods}</div>
      <div class="field"><label class="field-label">5. 各模块满意度均分（1-10 分）</label>
        <input class="input mono" id="tfSat" type="number" min="1" max="10" step="1" style="width:130px"></div>
      <div class="field"><label class="field-label">6. 愿意向同学推荐吗（0-10 分，10 分最愿意）</label>
        <input class="input mono" id="tfNps" type="number" min="0" max="10" step="1" style="width:130px"></div>
      <div class="field"><label class="field-label">7. 遇到的问题（选填）</label>
        <textarea class="textarea" id="tfIssue" rows="2" placeholder="哪一步卡住了、哪里看不懂"></textarea></div>
      <div class="field"><label class="field-label">8. 开放建议（选填）</label>
        <textarea class="textarea" id="tfSuggest" rows="2" placeholder="希望多一个什么功能、想改哪里"></textarea></div>
      <div class="field" style="margin-bottom:0"><label class="field-label">提交者（可留空匿名）</label>
        <input class="input" id="tfName" type="text" placeholder="姓名或昵称"></div>`;
  }

  function collectTrialForm() {
    const dur = document.querySelector('input[name="tfDur"]:checked');
    const save = document.querySelector('input[name="tfSave"]:checked');
    const tasks = Number(document.getElementById('tfTasks').value);
    const sat = Number(document.getElementById('tfSat').value);
    const nps = Number(document.getElementById('tfNps').value);
    if (!dur) return { err: '第 1 题先选一个使用时长' };
    if (!Number.isFinite(tasks) || tasks < 0 || tasks > 99) return { err: '第 2 题填 0-99 的份数' };
    if (!save) return { err: '第 3 题先选一个节省程度' };
    if (!Number.isFinite(sat) || sat < 1 || sat > 10) return { err: '第 5 题填 1-10 的满意度均分' };
    if (!Number.isFinite(nps) || nps < 0 || nps > 10) return { err: '第 6 题填 0-10 的推荐意愿' };
    const modules = [...document.querySelectorAll('input[name="tfMod"]:checked')].map(x => x.value);
    return {
      rec: {
        id: 'trial-feedback:' + Date.now(),
        submittedAt: Date.now(),
        duration: dur.value,
        tasks: Math.round(tasks),
        timeSaved: save.value,
        modules,
        satisfaction: Math.round(sat),
        nps: Math.round(nps),
        issue: document.getElementById('tfIssue').value.trim(),
        suggest: document.getElementById('tfSuggest').value.trim(),
        name: document.getElementById('tfName').value.trim()
      }
    };
  }

  $('#btnTrial', root).addEventListener('click', () => {
    openModal({
      title: '试用反馈',
      width: 560,
      body: trialFormHtml(),
      footer: `<button class="btn" data-close>取消</button>
        <button class="btn btn-primary" id="btnTrialSubmit">提交</button>`,
      onMount: async (mask, close) => {
        const cnt = mask.querySelector('#trialModalCount');
        const n0 = await trialHistoryCount();
        if (cnt) cnt.textContent = n0 ? `这台设备已提交过 ${n0} 份，再填一份会另存一条` : '这台设备还没有提交过';
        mask.querySelector('#btnTrialSubmit').addEventListener('click', async () => {
          const { rec, err } = collectTrialForm();
          if (err) { toast(err, 'warn'); return; }
          await setMeta(rec.id, rec);
          // 保留最近 50 份试用反馈，超出删最旧——防止 meta 无限堆积
          try {
            const rows = await dbAll('meta');
            const olds = rows.filter(r => String(r.id || '').startsWith('trial-feedback:'))
              .sort((a, b) => ((b.value && b.value.submittedAt) || 0) - ((a.value && a.value.submittedAt) || 0));
            for (const old of olds.slice(50)) await dbDel('meta', old.id);
          } catch { /* 清理失败不影响提交 */ }
          const n = await trialHistoryCount();
          const tsv = feedbackToTsv(rec);
          mask.querySelector('.modal-body').innerHTML = `
            <div class="notice info" style="margin-bottom:12px">已保存到本机（共 ${n} 份）。点下面按钮复制汇总行，粘进 Excel 表里正好是一行。</div>
            <pre class="mono" style="white-space:pre-wrap;font-size:11.5px;line-height:1.6;background:var(--paper-2);border-radius:9px;padding:12px;max-height:20vh;overflow:auto">${esc(tsv)}</pre>`;
          mask.querySelector('.modal-foot').innerHTML = `
            <button class="btn btn-primary" id="btnTrialCopy">复制为汇总行</button>
            <button class="btn" data-close>关闭</button>`;
          mask.querySelector('#btnTrialCopy').addEventListener('click', () => copyText(tsv));
          paintTrialCount();
          toast('反馈已保存，感谢！', 'ok');
        });
      }
    });
  });

  /* 数据统计 */
  function renderStats() {
    const sum = summary();
    const rows = [
      ['剧本', sum.scriptCount],
      ['素材', sum.materialCount],
      ['润色稿', sum.polishCount],
      ['分镜表', sum.storyboardCount],
      ['批注', sum.annotationCount],
      ['计划', state.todos.length],
      ['备忘', state.memos.length]
    ];
    $('#dataStats', root).innerHTML = rows.map(([k, v]) => `
      <div style="background:var(--paper-2);border-radius:9px;padding:10px 12px">
        <div class="small muted" style="font-size:11px">${k}</div>
        <div style="font-size:19px;font-family:var(--font-ms)">${v}</div>
      </div>`).join('');
  }
  renderStats();

  /* ---------- 装成 App ---------- */
  const pwaState = $('#pwaState', root), installBox = $('#installBox', root), btnInstall = $('#btnInstall', root);
  const pName = platform() === 'ios' ? 'iPhone / iPad' : platform() === 'android' ? '安卓' : '电脑';
  if (isStandalone()) {
    pwaState.textContent = '已安装';
    installBox.innerHTML = '你现在就是像 App 一样打开的。想退出：关掉窗口即可；数据不受影响。';
    btnInstall.hidden = true;
  } else {
    pwaState.textContent = '当前：' + pName + '浏览器';
    installBox.innerHTML = installSteps();
    if (canInstall()) {
      btnInstall.hidden = false;
      btnInstall.addEventListener('click', async () => {
        const r = await promptInstall();
        if (r === 'accepted') toast('已开始安装', 'ok');
        else if (r === 'dismissed') toast('取消安装也没关系，浏览器里一样用', 'info');
        else toast('这个浏览器没弹安装框，按下面的步骤手动装', 'warn');
      });
    }
  }
  $('#btnInstallHelp', root).addEventListener('click', () => {
    openModal({
      title: '怎么装到手机 / 桌面',
      width: 520,
      body: `<div style="font-size:13px;line-height:1.9;color:var(--ink-2)">${installSteps()}</div>
        <div class="notice info" style="margin-top:12px">iPhone 必须用 Safari；微信里打开的话，先点右上角「…」→ 在浏览器打开。</div>`,
      footer: `<button class="btn btn-primary" data-close>知道了</button>`
    });
  });

  /* ---------- 分享 ---------- */
  const shareUrl = $('#shareUrl', root);
  // 去掉 hash（带 #/settings 发出去，对方一进来就落在设置页，不合适），
  // 但**必须保住 sharecode**：平台对裸域名 403，2026-12-18 实测原先
  // location.origin + location.pathname 会把 ?sharecode= 一起丢掉，
  // 复制出去的恰好就是打不开的裸链接。只留 sharecode，不带其他临时参数。
  let cleanUrl;
  let shareCode = '';
  try {
    const u = new URL(location.href);
    u.hash = '';
    shareCode = u.searchParams.get('sharecode') || '';
    u.search = shareCode ? `?sharecode=${encodeURIComponent(shareCode)}` : '';
    cleanUrl = u.toString();
  } catch {
    // 老浏览器没有 URL 构造器时，退回去掉 hash 的整串，至少不丢参数
    shareCode = new URLSearchParams(location.search || '').get('sharecode') || '';
    cleanUrl = location.href.split('#')[0];
  }
  shareUrl.value = cleanUrl;

  if (!isShared()) {
    $('#shareHint', root).innerHTML = '这是<b>本机地址</b>，只有这台电脑打得开。想让别人用，请把在线地址发给他——'
      + '在线版和本机版是同一份程序，功能一样。';
  } else if (!shareCode) {
    $('#shareHint', root).innerHTML = '当前地址<b>缺少访问参数</b>，直接发给别人可能打不开。'
      + '请用上面的「复制」按钮拿到的完整链接，或扫推广材料里的二维码。';
  } else {
    $('#shareHint', root).innerHTML = '把上面这个链接发过去就行（已保留访问参数）。对方的数据存在<b>他自己的浏览器</b>里，你们互相看不到；'
      + '他要用 AI，得填他自己的 Key。';
  }

  $('#btnCopyUrl', root).addEventListener('click', () => copyText(cleanUrl));
  $('#btnCopyInvite', root).addEventListener('click', () => {
    const txt = [
      '给你一个写剧本的工具「剧作间」，浏览器打开就能用，不用注册：',
      cleanUrl,
      '',
      '数据存在你自己的浏览器里；AI 生成要填自己的智谱 Key（设置里，填一次），',
      '不填也能用素材库、分镜、体检、字幕、调色。'
    ].join('\n');
    copyText(txt);
  });
  $('#btnGuide', root).addEventListener('click', openGuide);

  /* 备份 */
  $('#btnExport', root).addEventListener('click', async () => {
    const json = await exportBackup();
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    download(`剧作间备份-${stamp}.json`, json, 'application/json;charset=utf-8');
    toast('备份已导出（不含 API Key，换电脑要重新填）', 'ok');
  });

  /* 自动快照列表 + 一键恢复（P2） */
  (async () => {
    const box = $('#snapBox', root), label = $('#snapLabel', root);
    if (!box || !label) return;
    try {
      const snaps = await listSnapshots();
      if (!snaps.length) { label.textContent = '还没有自动快照（明天第一次打开时会拍第一份）；手动导出不受影响。'; return; }
      label.textContent = `最近自动快照（留 ${snaps.length} 份）：`;
      snaps.forEach(s => {
        const b = document.createElement('button');
        b.className = 'btn btn-sm';
        b.type = 'button';
        b.textContent = s.date;
        b.title = '从这份快照恢复（覆盖当前数据）';
        b.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '从快照恢复',
            message: `把数据恢复到 ${s.date} 那天的状态？当前内容会先被覆盖（如需保留，先点「导出备份」）。`,
            confirmText: '恢复到这一天',
            danger: true
          });
          if (!ok) return;
          try {
            await restoreSnapshot(s.key);
            toast('已恢复到 ' + s.date, 'ok');
            mount(root);
          } catch (e) {
            toast(e.message || '恢复失败', 'err');
          }
        });
        box.appendChild(b);
      });
    } catch { label.textContent = '快照读取失败（不影响手动备份）。'; }
  })();

  $('#btnImport', root).addEventListener('click', async () => {
    const file = await pickFile('.json');
    if (!file) return;
    const ok = await confirmDialog({
      title: '导入备份',
      message: '导入会覆盖当前所有数据。如果现在这台电脑上有重要内容，先导出一份再继续。',
      confirmText: '覆盖导入',
      danger: true
    });
    if (!ok) return;
    try {
      const res = await importBackup(file.text);
      const ignored = res && res.ignored ? res.ignored.length : 0;
      toast(ignored ? `导入完成，忽略了 ${ignored} 个不认识的数据表` : '导入完成', 'ok');
      mount(root);
    } catch (e) {
      toast(e.message || '导入失败', 'err');
    }
  });

  $('#btnDemoClear', root).addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '清除演示数据',
      message: '只删除 id 为 demo- 前缀的演示剧本、素材、润色稿、分镜表和批注，你自己写的内容不受影响。',
      confirmText: '清除演示数据',
      danger: true
    });
    if (!ok) return;
    const n = await clearDemoData();
    renderStats();
    toast(n ? `已清除 ${n} 条演示数据` : '没有找到演示数据', n ? 'ok' : 'info');
  });

  $('#btnWipe', root).addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: '清空所有数据',
      message: '剧本、素材、计划、备忘、润色稿、分镜表、精读批注会全部删掉，且无法恢复。确定？',
      confirmText: '我确定，清空',
      danger: true
    });
    if (!ok) return;
    const again = await confirmDialog({
      title: '再确认一次',
      message: '最后一次确认：清空后没有撤销。建议先导出备份。',
      confirmText: '清空',
      danger: true
    });
    if (!again) return;
    await wipeAll();
    apiKey.value = '';
    model.value = 'glm-4-flash';
    apiBase.value = '';
    renderStats();
    document.dispatchEvent(new CustomEvent('ai:changed'));
    toast('已清空', 'ok');
  });

  return { unmount() { persist.flush(); } };
}
