/**
 * 批注降权 + 学生回应 + 倒写大纲对照（2026-12-18，N3/N4 纯逻辑）
 *
 * 硬规则：AI 输出里不出现"好/差/优秀/像 AI"式判定；不给分数、不给改后句。
 * 一手依据：教育部《教师生成式人工智能应用指引(第一版)》——
 *   "不得将生成式人工智能对作文、艺术作品、开放性作业等的自动批改结果作为学生最终评价予以直接使用"。
 * 倒写大纲只做字面不一致提示，不判谁对谁错。
 */

/** 顶部常驻提示（界面与导出共用，逐字一致） */
export const REVIEW_NOTICE = '这不是评分，是问题清单。评分权在老师。';
export const RESPONSE_HINT = '先写下你对这些问题的判断，再导出——认同或不认同都要说为什么。';

/** 判定词 → 中性描述。只替换明确判定短语，不改结构术语与事实数字。 */
const JUDGEMENTS = [
  [/最好的地方/g, '值得再看的一句'],
  [/为什么好/g, '为什么值得看'],
  [/写得(?:很)?(?:好|棒|优秀|精彩|出色)/g, '这一处的处理可以留意'],
  [/(?:很|非常|特别)(?:好|棒|优秀|精彩|出色)/g, '值得留意'],
  [/(?:很|非常|特别)?(?:差|糟糕|烂|糟糕透了)/g, '值得再看'],
  [/像\s*AI\s*(?:写|生成)的?/gi, '表达风格可以再核对'],
  [/AI\s*味/gi, '表达风格'],
  [/最佳|最差/g, '值得留意的一处'],
  [/优(?:秀|良)/g, '可以留意'],
  [/低分|高分/g, '可讨论处']
];

export function stripJudgement(text) {
  let s = String(text == null ? '' : text);
  for (const [re, to] of JUDGEMENTS) s = s.replace(re, to);
  return s;
}

/** 给 AI 批注对象做一次降权，返回新对象，不改原数据。 */
export function neutralizeAnnotation(a) {
  if (!a || typeof a !== 'object') return a;
  const clean = { ...a, scenes: (a.scenes || []).map(s => ({
    ...s,
    task: stripJudgement(s.task),
    note: stripJudgement(s.note),
    pov: { ...(s.pov || {}), note: stripJudgement((s.pov || {}).note) },
    info: { ...(s.info || {}), note: stripJudgement((s.info || {}).note) }
  })) };
  clean.summary = stripJudgement(a.summary);
  clean.povCheck = stripJudgement(a.povCheck);
  clean.foreshadows = (a.foreshadows || []).map(f => ({ ...f, note: stripJudgement(f.note) }));
  if (clean.best) clean.best = { ...clean.best, why: stripJudgement(clean.best.why) };
  return clean;
}

/** 导出时的问题清单章节；meta.review = {responses, retro} */
export function reviewMarkdown(a, meta = {}) {
  const L = [];
  const review = meta.review || {};
  const responses = review.responses || {};
  const retro = String(review.retro || '').trim();
  if (Object.keys(responses).length) {
    L.push('## 我对这些问题的判断', '');
    for (const s of (a.scenes || [])) {
      const r = responses[s.no];
      if (!r || !String(r.stance || '').trim()) continue;
      L.push(`- 场${s.no}：${r.stance}${r.reason ? '——' + stripJudgement(r.reason) : ''}`);
    }
    L.push('');
  }
  if (retro) {
    L.push('## 我的倒写大纲与 AI 诊断对照', '');
    L.push('> 只标出字面不一致的地方，不判谁对谁错。', '');
    L.push(retro);
    L.push('');
    const diff = compareRetro(retro, a);
    for (const d of diff.filter(x => x.mismatch)) {
      L.push(`- 场${d.no}：你写「${d.student}」，AI 记「${d.ai}」。${d.reason}`);
    }
    L.push('');
  }
  return L.join('\n');
}

/** 从学生倒写大纲里抽功能词；抽不到就返回空，不硬猜。 */
const FUNC_WORDS = [
  [/(铺垫|背景|交代|开场|引入)/, '背景铺垫'],
  [/(激励|触发|出事|突发|闯入)/, '激励事件'],
  [/(升级|推进|对抗|争执|冲突)/, '上升行动'],
  [/(转折|反转|翻脸|揭穿)/, '转折'],
  [/(高潮|爆发|决战)/, '高潮'],
  [/(收尾|退场|结局|结束)/, '结局'],
  [/(过渡|衔接|转场)/, '过渡']
];

export function functionOfLine(line) {
  const s = String(line || '');
  for (const [re, name] of FUNC_WORDS) if (re.test(s)) return name;
  return '';
}

/**
 * 对比学生的倒写大纲与 AI 四层诊断。
 * 返回 [{no, student, ai, mismatch, reason}]；不判定优劣。
 */
export function compareRetro(retro, a) {
  const lines = String(retro || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const scenes = (a && a.scenes) || [];
  if (!lines.length || !scenes.length) return [];
  return scenes.map((s, i) => {
    const line = lines[i] || '';
    const no = Number(s.no) || i + 1;
    const student = functionOfLine(line);
    const ai = String(s.function || '无法判断');
    const mismatch = !!student && student !== ai && ai !== '无法判断';
    return {
      no, student, ai, mismatch,
      reason: mismatch ? '这处不一致，留给你和老师判断，工具不判谁对。' : ''
    };
  });
}

/** 回应是否完整（用于导出前的温和提示，不阻断） */
export function responseCoverage(a, responses) {
  const total = ((a && a.scenes) || []).length;
  let done = 0;
  for (const s of ((a && a.scenes) || [])) {
    const r = (responses || {})[s.no];
    if (r && String(r.stance || '').trim() && String(r.reason || '').trim().length >= 4) done += 1;
  }
  return { total, done, complete: total > 0 && done >= total };
}
