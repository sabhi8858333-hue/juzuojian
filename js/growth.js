/**
 * 我的成长 —— 学生端自证面板 + 阶段出口阈值 + 成长报告导出。
 *
 * 为什么做这个（2026-12-16 内阁议政三席一致指出）：
 *   原设计「AI 使用检测信息仅教师可见」把两件不同的事混为一谈：
 *     - 事实（我调了几次 AI、贡献比例多少、我的写作曲线）→ **该给学生看**
 *     - 结论（过程存疑、单次写入占比过高）→ **不给**
 *   学生看不到自己的 AI 使用，就无法反思「哪段是我写的、哪段是 AI 补的」，
 *   元认知训练失效，直接背离「成长」定位。
 *   而且学生拿作品参赛、求职时，需要一份能自证「这是我做的」的凭证。
 *
 * 所以本模块：
 *   1. 学生端展示事实，不展示任何检测结论
 *   2. S1-S4 出口阈值可测，AI 占比随阶段递减（越往后自己写得越多）
 *   3. 成长报告可导出，学生自证用
 *
 * 纪律：学生端数据里不得出现「存疑/可疑/doubt/建议追问」等结论字样。
 */
import { list as ledgerList, contribution, byStage, STAGE_LABEL, boundaryOf } from './ai-ledger.js';
import { list as traceList, integrity, evidenceOf } from './process-trace.js';
import { state } from './store.js';

/* ───────────────────────── 阶段出口阈值 ───────────────────────── */

/**
 * 四阶段出口阈值。全部满足才算通过。
 *
 * AI 占比随阶段递减是核心设计：S1 允许 40% → S4 只允许 20%。
 * 这本身就是「成长」的可视化——越往后，学生自己写的越多。
 */
export const STAGE_GATE = {
  S1: {
    name: '认知与元素',
    maxAiPct: 40,
    minQuiz: 80,
    require: ['拉片报告', '完整剧本大纲（含人物三层）'],
    why: '这一阶段允许 AI 多帮一点，先把结构立起来'
  },
  S2: {
    name: '单项技能',
    maxAiPct: 40,
    minQuiz: 80,
    minShots: 8,
    require: ['1—3 分钟片段分镜（≥8 镜，含景别/机位/运动/剪辑点）'],
    why: '分镜是导演的基本功，AI 只能给建议不能代画'
  },
  S3: {
    name: '组合技能',
    maxAiPct: 30,
    minDecisions: 10,
    require: ['导演构思', '排练记录', '人工决策点 ≥10 处'],
    why: '开始要自己做判断了，AI 占比要降下来'
  },
  S4: {
    name: '综合创作',
    maxAiPct: 20,
    require: ['≥90 秒成片或完整拍摄包', '创作阐述说清节奏依据', '双盲评审通过（≥2 教师 + 1 行业）'],
    why: '独立执导，大部分必须是自己写的'
  }
};

/** 阶段顺序 */
export const STAGE_ORDER = ['S1', 'S2', 'S3', 'S4'];

/**
 * 判定某阶段是否达标。
 * 返回 { pass, items: [{label, ok, detail}] }，不抛错。
 */
export function checkStage(stageId, data = {}) {
  const gate = STAGE_GATE[stageId];
  if (!gate) return { pass: false, items: [{ label: '未知阶段', ok: false, detail: '' }] };

  const items = [];
  const aiPct = Number(data.aiPct) || 0;

  // ① AI 直接写入占比 —— 核心指标
  items.push({
    label: `AI 直接写入 ≤${gate.maxAiPct}%`,
    ok: aiPct <= gate.maxAiPct,
    detail: `当前 ${aiPct}%`
  });

  // ② 客观题正确率
  if (gate.minQuiz) {
    const q = data.quizScore;
    items.push({
      label: `客观题正确率 ≥${gate.minQuiz}%`,
      ok: q === null || q === undefined ? false : Number(q) >= gate.minQuiz,
      detail: q === null || q === undefined ? '还没做题' : `当前 ${q}%`
    });
  }

  // ③ 分镜数
  if (gate.minShots) {
    const n = Number(data.shotCount) || 0;
    items.push({
      label: `分镜 ≥${gate.minShots} 镜`,
      ok: n >= gate.minShots,
      detail: `当前 ${n} 镜`
    });
  }

  // ④ 人工决策点
  if (gate.minDecisions) {
    const n = Number(data.decisionCount) || 0;
    items.push({
      label: `人工决策点 ≥${gate.minDecisions} 处`,
      ok: n >= gate.minDecisions,
      detail: `当前 ${n} 处`
    });
  }

  // ⑤ 作品要求（由教师或学生自评勾选）
  for (const req of gate.require || []) {
    const done = Array.isArray(data.done) && data.done.includes(req);
    items.push({
      label: req,
      ok: done,
      detail: done ? '已完成' : '待完成'
    });
  }

  return { pass: items.every(i => i.ok), items, why: gate.why };
}

/* ───────────────────────── 我的成长数据 ───────────────────────── */

/**
 * 汇总学生自己的成长数据。
 * **只含事实，不含检测结论**——不给存疑标记、不给班级对比。
 */
/* ───────────────────────── 六维能力雷达 ───────────────────────── */

/**
 * 六维能力雷达：把过程数据拼成能力画像。
 *
 * 依据 2026 年高校学情分析的通行做法（南京工程学院「自动生成个性化能力雷达图，
 * 实时呈现成长轨迹与待加强维度」）。维度名沿用教学中心的阶段能力清单（js/edu.js）。
 *
 * 每维只由「学生自己做的事」算出来，AI 直接写入的量不算——
 * AI 写一万字不涨「台词」这一维，自己改一个字也涨。这是「AI 是镜子不是尺子」
 * 在能力画像上的落实：画像反映的是人的成长，不是 AI 的产出。
 */
export const RADAR_DIMS = [
  { id: 'read',    name: '剧本解读', cap: '精读批注的采纳次数' },
  { id: 'writing', name: '台词写作', cap: '你自己写进正文的字数' },
  { id: 'shots',   name: '分镜设计', cap: '分镜环节的采纳与镜头数' },
  { id: 'polish',  name: '人工打磨', cap: '润色环节你做的取舍与改写' },
  { id: 'film',    name: '成片能力', cap: '成片环节的操作次数' },
  { id: 'source',  name: '素材运用', cap: '带出处入库的素材数' }
];

const cap100 = n => Math.max(0, Math.min(100, Math.round(n)));

export async function abilityRadar(scriptId = '') {
  const entries = await ledgerList(scriptId);
  const rows = await traceList(scriptId);
  const finalChars = rows.length ? rows[rows.length - 1].chars : 0;
  const contrib = contribution(finalChars, entries);

  const adoptedOf = stage => entries.filter(e => e.stage === stage && e.adoption === 'adopted').length;
  const calledOf = stage => entries.filter(e => e.stage === stage).length;

  // 素材运用：只数带出处的——无出处的素材用多了反而说明考证习惯没建立
  const sourced = state.materials.filter(m => m.source && m.source.trim()).length;

  const dims = [
    { id: 'read',    name: '剧本解读', raw: adoptedOf('read') * 25,                       note: `精读采纳 ${adoptedOf('read')} 次` },
    { id: 'writing', name: '台词写作', raw: contrib.humanChars / 20,                      note: `自己写了 ${contrib.humanChars} 字` },
    { id: 'shots',   name: '分镜设计', raw: adoptedOf('shots') * 20 + sbShots() * 5,      note: `分镜采纳 ${adoptedOf('shots')} 次 · ${sbShots()} 个镜头` },
    { id: 'polish',  name: '人工打磨', raw: adoptedOf('polish') * 20 + contrib.aiPartialChars / 50, note: `润色取舍 ${adoptedOf('polish')} 次 · 改写 ${contrib.aiPartialChars} 字` },
    { id: 'film',    name: '成片能力', raw: calledOf('film') * 25,                        note: `成片操作 ${calledOf('film')} 次` },
    { id: 'source',  name: '素材运用', raw: sourced * 15,                                 note: `带出处素材 ${sourced} 条` }
  ].map(d => ({ ...d, score: cap100(d.raw) }));

  return { dims, weakest: dims.slice().sort((a, b) => a.score - b.score)[0] };
}

/** 分镜表里的总镜头数 */
function sbShots() {
  try {
    return state.storyboards.reduce((n, sb) => n + (Array.isArray(sb.shots) ? sb.shots.length : 0), 0);
  } catch {
    return 0;
  }
}

export async function myGrowth(scriptId = '') {
  const entries = await ledgerList(scriptId);
  const rows = await traceList(scriptId);

  // 正文总字数：从过程链最后一次快照取
  const finalChars = rows.length ? rows[rows.length - 1].chars : 0;
  const contrib = contribution(finalChars, entries);
  const stages = byStage(entries);

  // 过程曲线（时间正序）
  const curve = rows.slice().sort((a, b) => a.at - b.at).map(r => ({
    at: r.at,
    chars: r.chars,
    delta: r.delta
  }));

  // AI 调用明细：学生能看自己调了什么、采纳了没有
  const calls = entries.slice(0, 50).map(e => ({
    at: e.at,
    stageLabel: e.stageLabel,
    boundary: e.boundary,
    model: e.model,
    outChars: e.outChars,
    adoption: e.adoption
  }));

  return {
    // AI 使用（事实）
    aiCalls: entries.length,
    aiStages: stages.map(s => ({ stage: s.stage, calls: s.calls, chars: s.chars, boundary: s.boundary })),
    calls,
    // 贡献比例（事实）
    humanPct: contrib.humanPct,
    aiPct: contrib.aiPct,
    humanChars: contrib.humanChars,
    aiDirectChars: contrib.aiDirectChars,
    aiPartialChars: contrib.aiPartialChars,
    finalChars,
    // 过程（事实）
    snapshots: rows.length,
    sessions: rows.filter(r => r.newSession).length,
    spanMs: rows.length > 1 ? rows[rows.length - 1].at - rows[0].at : 0,
    curve
    // 注意：故意不含 integrity() 的 level 与 flags —— 那是结论，只给老师
  };
}

/* ───────────────────────── 成长报告 ───────────────────────── */

/**
 * 生成可导出的成长报告（Markdown）。
 * 学生自证用：作品、过程、AI 使用、贡献比例、阶段达成。
 *
 * 不含检测结论——那份只给老师。
 */
export async function growthReport({ scriptTitle = '未命名作品', student = '无名', scriptId = '', stageId = '', done = [] } = {}) {
  const g = await myGrowth(scriptId);
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  const spanTxt = g.spanMs >= 3600e3
    ? `${Math.round(g.spanMs / 3600e3)} 小时`
    : g.spanMs >= 60e3 ? `${Math.round(g.spanMs / 60e3)} 分钟` : `${Math.round(g.spanMs / 1000)} 秒`;

  const adoptTxt = (a) => ({ adopted: '直接用了', partial: '改写后用了', rejected: '没用', pending: '未处理' }[a] || a);

  const lines = [];
  lines.push(`# 导演成长报告 · ${scriptTitle}`);
  lines.push('');
  lines.push(`**作者**：${student}`);
  lines.push(`**生成时间**：${stamp}`);
  lines.push(`**工具**：剧作间（网页应用）`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 一、这份作品是怎么写出来的');
  lines.push('');
  lines.push('| 项 | 数据 |');
  lines.push('| --- | --- |');
  lines.push(`| 正文总字数 | ${g.finalChars} 字 |`);
  lines.push(`| 保存次数 | ${g.snapshots} 次 |`);
  lines.push(`| 写作轮次 | ${g.sessions} 轮 |`);
  lines.push(`| 跨时 | ${spanTxt} |`);
  lines.push('');
  lines.push('### 写作曲线');
  lines.push('');
  if (g.curve.length) {
    lines.push('每次保存时已写的字数（按时间顺序）：');
    lines.push('');
    lines.push(g.curve.map((c, i) => `${i + 1}. ${c.chars} 字（${c.delta >= 0 ? '+' : ''}${c.delta}）`).join('\n'));
  } else {
    lines.push('（没有过程记录）');
  }
  lines.push('');
  lines.push('## 二、AI 帮了什么，我自己写了多少');
  lines.push('');
  lines.push('| 项 | 数据 |');
  lines.push('| --- | --- |');
  lines.push(`| **我自己写的** | **${g.humanPct}%**（${g.humanChars} 字） |`);
  lines.push(`| **AI 直接写进来的** | **${g.aiPct}%**（${g.aiDirectChars} 字） |`);
  lines.push(`| AI 建议后我改写采纳 | ${g.aiPartialChars} 字（计入我自己写的） |`);
  lines.push(`| AI 调用总次数 | ${g.aiCalls} 次 |`);
  lines.push('');
  if (g.aiStages.length) {
    lines.push('### 按环节看');
    lines.push('');
    lines.push('| 环节 | 边界 | 调用 | 输出字数 |');
    lines.push('| --- | --- | --- | --- |');
    for (const s of g.aiStages) {
      const b = { red: '🔴 不能代写', yellow: '🟡 只能给建议', green: '🟢 可以帮' }[s.boundary] || s.boundary;
      lines.push(`| ${s.stage} | ${b} | ${s.calls} 次 | ${s.chars} 字 |`);
    }
    lines.push('');
  }
  if (g.calls.length) {
    lines.push('### 每一次 AI 调用');
    lines.push('');
    lines.push('| 时间 | 环节 | 模型 | 输出 | 我的处理 |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const c of g.calls.slice(0, 30)) {
      const t = new Date(c.at);
      const ts = `${t.getMonth() + 1}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
      lines.push(`| ${ts} | ${c.stageLabel} | ${c.model} | ${c.outChars} 字 | ${adoptTxt(c.adoption)} |`);
    }
    lines.push('');
  }
  if (stageId) {
    const r = checkStage(stageId, { aiPct: g.aiPct, done });
    const gate = STAGE_GATE[stageId];
    lines.push(`## 三、阶段达标：${stageId} ${gate.name}`);
    lines.push('');
    lines.push(r.pass ? '**已达标**' : '**尚未达标**');
    lines.push('');
    lines.push('| 条件 | 状态 | 当前 |');
    lines.push('| --- | --- | --- |');
    for (const it of r.items) lines.push(`| ${it.label} | ${it.ok ? '✓' : '✗'} | ${it.detail} |`);
    lines.push('');
    lines.push(`> ${gate.why}`);
    lines.push('');
  }
  lines.push('## 四、责任声明');
  lines.push('');
  lines.push('本报告由剧作间自动生成，过程数据由工具记录、作者不可编辑。');
  lines.push('AI 使用情况如实披露，核心创意、正文写作与最终修改由作者本人完成。');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('*剧作间 · 闽派导演成长平台*');

  return lines.join('\n');
}

/* ───────────────────────── 边界自检 ───────────────────────── */

/**
 * 自检：学生端数据里不得出现检测结论字样。
 * 供测试调用，也可在开发时手动验证。
 */
export function containsVerdict(obj) {
  const txt = JSON.stringify(obj || {});
  return ['存疑', '可疑', 'doubt', '建议追问', '作弊', '代写'].filter(w => txt.includes(w));
}
