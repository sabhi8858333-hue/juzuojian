/**
 * 学习轨迹与支架档位（2026-12-18，N1/N2/N8/N10 共用纯逻辑）
 *
 * 立场：把「慢」和「卡」变成能看见的学习证据，而不是体验缺陷。
 * 本模块只做统计与判断，不生成任何可粘进正文的句子，不打分、不排名、不倒计时。
 *
 * 依据（一手，见方案 §6）：
 * - 中国教育报《使用 AI 学伴，贵在进退有度》三层退场判断
 * - IJHCI 2026 effort signature（发布页转述，只借设计不借数字）
 * - System 2026 Qi et al. 学生主导支架强度
 */

/** N1：思考轨迹。输入全部为真实记录，缺省不臆造。 */
export function thinkingTrace(s = {}) {
  const questions = Math.max(0, Number(s.questions) || 0);
  const writes = Math.max(0, Number(s.writes) || 0);
  const minutes = Math.max(0, Number(s.minutes) || 0);
  return {
    questions, writes, minutes,
    label: `${questions} 问 · 你写了 ${writes} 次 · ${minutes} 分钟`,
    hint: '这样比较累，但这是你自己在想。',
    // 明确不提供的三样东西——供界面自检与单测断言
    absent: ['分数', '排名', '倒计时']
  };
}

/** N2：提示档位。只有学生主动说卡住，才允许显性解释。 */
export function resolveHintLevel(current, studentStuck) {
  return studentStuck === true ? 'explicit' : (current === 'explicit' ? 'explicit' : 'implicit');
}

export const HINT_LABEL = { implicit: '隐性提示：只问，不给方向', explicit: '显性解释：更具体的问题' };

/** N8：阶段性退场。连续 N 场无追问 + 学生写了动机，才提示一次。 */
export function shouldOfferExit(s = {}) {
  const n = Math.max(0, Number(s.independentScenes) || 0);
  const need = Math.max(1, Number(s.need) || 3);
  const hasReflection = typeof s.hasReflection === 'string'
    ? s.hasReflection.trim().length >= 8
    : !!s.hasReflection;
  return n >= need && hasReflection && !s.offered;
}

export const EXIT_MESSAGE = '你已经能自己接戏了。要不要把追问关掉，试着独立写一场？（你自己决定，不会自动关）';

/**
 * N10：测评弱项 → 追问关注点。
 * 只映射「创作环节」，不把测评等级写进创作界面，不给学生定级。
 */
export const FOCUS_STAGE = {
  script: 'outline', structure: 'outline', lines: 'body',
  visual: 'shots', editing: 'shots', source: 'outline',
  gongfa: 'body', genres: 'body', chengshi: 'body',
  opera_rep: 'outline', ai: 'body'
};

export function focusFromPlacement(weakestDim) {
  const k = String(weakestDim || '');
  return FOCUS_STAGE[k] || '';
}

/** 从本机测评进度里读最薄一维（无记录返回空，不猜）。 */
export function weakestFromProgress(progress) {
  try {
    const p = typeof progress === 'string' ? JSON.parse(progress) : progress;
    if (!p) return '';
    if (p.weakest && p.weakest.dim) return String(p.weakest.dim);
    if (p.last && p.last.weakest && p.last.weakest.dim) return String(p.last.weakest.dim);
    return '';
  } catch { return ''; }
}
