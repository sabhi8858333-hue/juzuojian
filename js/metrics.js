/**
 * 作品技术指标报告（参赛证据链模块）。
 *
 * 为什么静态指标要用常量写死：本应用是浏览器端 Web 应用，运行时读不到
 * tests/ 目录，也数不了源码行数——所以源码规模、测试用例数这类指标
 * 在代码冻结时由写手实测一次，以「版本快照常量」内置在这里，并标注
 * 统计日期，评审时按申报书口径可核验。
 *
 * 实测方法（下次更新快照时照做；或重跑 docs/copyright/gen_source.py 的统计逻辑）：
 *   源码规模：js/ 下全部 .js（不含 vendor/ 第三方）行数，加 server.js 行数
 *             ——分项记录，方便逐项复核（本轮：js 57 + views 19 + server.js，共 34018 行）
 *   功能页面：js/views/ 下视图模块数
 *   测试体系：tests/run.mjs 的 SUITES 条目数；unit.mjs / e2e.mjs 的用例数
 *
 * 2026-12-14 更新快照：旧值（29759 行 / 68 文件 / 16 视图 / 25 套件 / unit 251 / e2e 118）
 * 是 2026-11-20 的统计，此后代码继续迭代，旧值已与实际不符。
 * 申报材料与本报告必须用同一套数字——数字对不上是评审一眼能看出的硬伤。
 */

export const METRICS_SNAPSHOT = {
  version: 'V1.0 (studio-v54)',
  firstRelease: '2026-10-17',   // git 首提交日期
  statDate: '2026-12-31',
  sourceFiles: 100,             // 归档 29 个死文件并新增 v54 模块后：js/ 84 + js/views/ 14 + server.js + server/security.mjs
  sourceLines: 35449,           // 不含 js/vendor/ 第三方脚本（2026-12-31 实测）
  viewCount: 14,                // 现行活跃与保留兼容视图模块数
  suiteCount: 22,               // tests/run.mjs 的 SUITES 条目数
  unitCases: 380,               // 纯逻辑与模块单测数
  e2eCases: 185                 // 浏览器端到端验证项数
};

/** 技术特点清单：供申报书「技术关键」与报告直接引用 */
export const TECH_FEATURES = [
  { name: '零依赖 Node 本地服务', desc: 'server.js 单文件零 npm 依赖，一条命令起服务，数据不出本机' },
  { name: '离线兜底全链路', desc: '生成/续写/润色断网自动退到本地规则版，界面明示降级，不白屏不卡死' },
  { name: '错误分类自动重试', desc: '上游 401/429/5xx 分类识别并按类型自动重试，同时给出「下一步做什么」' },
  { name: 'IndexedDB 九表本地存储', desc: '剧本/素材/计划/备忘/润色稿/分镜表/导入/批注/键值九张表全部存本机，一键备份迁移' }
];

/**
 * 聚合运行时指标。纯函数，不读 IndexedDB、不发请求：
 *   state  —— store.js 的全局状态（已由 boot() 从库中装好）
 *   usage  —— 可选，服务端本机记账 /api/usage 的累计值
 *             { aiCalls, imageCalls, ttsCalls, animCalls }（近 7 天累计口径）
 */
export function buildMetricsReport(state, usage = null) {
  const scripts = Array.isArray(state.scripts) ? state.scripts : [];
  const scriptChars = scripts.reduce((sum, s) =>
    sum + (Array.isArray(s.episodes) ? s.episodes.reduce(
      (n, ep) => n + String((ep && ep.content) || '').length, 0) : 0), 0);
  return {
    statDate: today(),
    runtime: {
      scriptCount: scripts.length,
      scriptChars,
      polishCount: (state.polishDocs || []).length,
      storyboardCount: (state.storyboards || []).length,
      materialCount: (state.materials || []).length,
      aiCalls: usage ? (Number(usage.aiCalls) || 0) : 0,
      // usage 对象存在但字段是烂值（NaN 等）时，如实标注数据不可信而不是显示 0 次
      hasUsage: !!(usage && Number.isFinite(Number(usage.aiCalls)))
    }
  };
}

/**
 * 渲染成 Markdown 报告（静态区 + 运行时区 + 技术特点区）。
 * 表格统一「指标 / 数值 / 口径 / 统计日期」四列，方便申报书直接摘抄。
 */
export function metricsToMarkdown(report) {
  const S = METRICS_SNAPSHOT;
  const r = report.runtime;
  const row = (k, v, c, d) => `| ${k} | ${v} | ${c} | ${d} |`;
  const lines = [
    `# 剧作间 作品技术指标报告`,
    `版本 ${S.version}（首版 ${S.firstRelease}） · 报告生成日期 ${report.statDate}`,
    '',
    `## 一、静态指标（版本快照，代码冻结时实测）`,
    '',
    `| 指标 | 数值 | 口径 | 统计日期 |`,
    `| --- | --- | --- | --- |`,
    row('源代码规模', `${S.sourceLines} 行 / ${S.sourceFiles} 个文件`, 'js/ 下全部 .js（不含第三方 vendor）+ server.js', S.statDate),
    row('功能页面数', `${S.viewCount} 个`, 'js/views/ 视图模块数（每页独立可用）', S.statDate),
    row('测试套件', `${S.suiteCount} 套 · unit ${S.unitCases} 例 · e2e ${S.e2eCases} 例`, 'tests/ 自动化测试（纯逻辑 + 真实浏览器端到端）', S.statDate),
    row('软件版本 / 首版日期', `${S.version} / ${S.firstRelease}`, 'git 首次提交日期', S.statDate),
    '',
    `## 二、运行时指标（本机真实数据）`,
    '',
    `| 指标 | 数值 | 口径 | 统计日期 |`,
    `| --- | --- | --- | --- |`,
    row('剧本数', `${r.scriptCount} 部`, '本机数据库 scripts 表', report.statDate),
    row('正文总字数', `${r.scriptChars} 字`, '全部剧本各场正文字符数累计', report.statDate),
    row('润色稿数', `${r.polishCount} 份`, '本机数据库 polishDocs 表', report.statDate),
    row('分镜表数', `${r.storyboardCount} 份`, '本机数据库 storyboards 表', report.statDate),
    row('素材数', `${r.materialCount} 条`, '本机数据库 materials 表', report.statDate),
    row('AI 调用次数', r.hasUsage ? `${r.aiCalls} 次` : '0 次（本机记账未取到）',
      r.hasUsage ? '服务端本机记账（不含内容，只记次数）' : '服务端本机记账', report.statDate),
    '',
    `## 三、技术特点`,
    '',
    ...TECH_FEATURES.map((f, i) => `${i + 1}. **${f.name}** —— ${f.desc}`),
    ''
  ];
  return lines.join('\n');
}

function today() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ---------------- 试用反馈汇总行 ----------------
 * 外部试用数据收集：问卷在本机填写、存 meta 表，
 * 汇总时输出一行 TSV（题号 + 答案交替），作者粘进 Excel 即成一行记录。
 */

/** 试用反馈记录的固定字段顺序，TSV 列位与之一一对应 */
export const TRIAL_FEEDBACK_FIELDS = [
  ['duration', '使用时长'],
  ['tasks', '完成作业份数'],
  ['timeSaved', '时间节省'],
  ['modules', '最有价值模块'],
  ['satisfaction', '满意度均分'],
  ['nps', '推荐意愿'],
  ['issue', '遇到的问题'],
  ['suggest', '开放建议'],
  ['name', '提交者']
];

/**
 * 把一份反馈记录压成一行 TSV：「1\t答案\t2\t答案…」。
 * 空答案也保留列位（tab 对 tab），这样多人多份记录粘进 Excel 后列不会错位。
 */
export function feedbackToTsv(rec) {
  const val = (field) => {
    const v = rec ? rec[field] : '';
    if (Array.isArray(v)) return v.join('、');
    // 自由文本里的制表符/换行会破坏 TSV 列位——压成空格，保证一行一人
    return String(v == null ? '' : v).replace(/[\t\r\n]+/g, ' ').trim();
  };
  return TRIAL_FEEDBACK_FIELDS
    .map(([field], i) => (i + 1) + '\t' + val(field))
    .join('\t');
}
