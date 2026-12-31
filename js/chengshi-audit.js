/**
 * 程式保真度评分器：把"这张图有没有画对程式"变成一个可复现的分数。
 *
 * 为什么需要它：判断"提示词里的程式描述有没有画出来"，靠肉眼看一两张图不可靠。
 * 只有对足够多的图问同一组客观问题，才能知道差别是真实存在还是偶然。
 * 评分器本身也要经得起检验——它得出的结论同样可能是错的。
 *
 * 一条用失败换来的设计规则（2026-12-07 首测）：
 *   第一版把"程式的定格描述"也发给视觉模型，让它逐项判断是否符合。
 *   结果对照组（只写了情绪词的图）也被判四项全部符合、满分——包括画面里根本看不见的膝盖。
 *   模型会迎合提问里的期望。所以评分必须盲评：只问客观、可观察的事实，
 *   不透露期望；看不清或不在画面里的必须允许答"不确定"；并混入与程式无关的干扰项检验它是否无脑答"是"。
 *   改成盲评后，评分器能正确区分"低头、前倾"与"抬头直立、看镜头"两种画面（经人工逐张核对）。
 *
 * 这个评分器得出过一个不受欢迎但重要的结果（2026-12-07）：
 *   每组 10 张的对照实验显示，在提示词后面追加一行程式定格，身体姿态没有可测量的变化。
 *   在此之前，同一功能曾凭每组 1 张图被判断为"有效"。详见创新个人赛工作区 36 号实验报告。
 *
 * 这里只放纯函数（提示词构造、结果解析、计分），不碰 DOM 与网络，方便单测。
 */

const YES = 'yes';
const NO = 'no';
const UNK = 'uncertain';

/** 各种写法归一到 yes / no / uncertain；认不出来的返回空串 */
const V_MAP = {
  yes: YES, 是: YES, true: YES, correct: YES,
  no: NO, 否: NO, false: NO, wrong: NO, not: NO,
  uncertain: UNK, unknown: UNK, maybe: UNK, '不确定': UNK, '无法确定': UNK, '看不清': UNK, '不可见': UNK, '看不到': UNK
};

function norm(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (s === YES || s === NO || s === UNK) return s;
  return V_MAP[s] || '';
}

/** 这个程式有没有可用的评分问题。没有的程式不提供评分，而不是给一个编出来的分 */
export function auditable(hit) {
  return !!(hit && hit.cs && Array.isArray(hit.cs.audit) && hit.cs.audit.length);
}

/** 盲评的提问规则。注意：这里绝不出现程式的定格描述 */
export function buildAuditSystem() {
  return [
    '你要根据一张画面回答一组客观问题。',
    '只根据画面里看得见的内容回答。',
    '画面里看不到对应部位、被遮挡、或无法确定的，一律回答 uncertain，不要猜测。',
    '每个问题独立判断，不要假设答案之间应该一致。',
    '只输出一个 JSON 对象，不要任何其他文字。格式：',
    '{"items":[{"k":"问题原文","v":"yes|no|uncertain","note":"一句话依据"}]}',
    'items 的数量与顺序必须和问题清单完全一致，k 必须原样复制问题。'
  ].join('\n');
}

/** 发给模型的内容：问题清单 + 图片。不含任何期望信息 */
export function buildAuditUser(hit, imageUrl) {
  if (!auditable(hit)) return null;
  const qs = hit.cs.audit;
  const text = ['问题清单：', ...qs.map((a, i) => `${i + 1}. ${a.q}`)].join('\n');
  const content = [{ type: 'text', text }];
  if (imageUrl) content.push({ type: 'image_url', image_url: { url: imageUrl } });
  return content;
}

/** 只认第一个 { 到最后一个 }；模型常在外面包一层说明或代码围栏 */
export function extractJson(raw) {
  const s = String(raw || '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/**
 * 计分规则：
 *   - 每个问题只有"可评"（答 yes 或 no）才计入分母；uncertain 不计分也不扣分，单独报告数量；
 *   - 可评且与期望一致记 1 分，与期望相反记 0 分；
 *   - 期望为 no 的问题分两类：不带 trap 的是程式特征（答错即扣分）；
 *     带 trap 的是纯干扰项，与程式无关、任何画面都该答 no——它答错说明模型在迎合，这次评分作废；
 *   - 模型没回答的问题按 uncertain 处理。
 * 可评问题少于 2 个时，分数不足以说明问题，reliable 为 false。
 */
export function parseAudit(raw, audit) {
  const qs = Array.isArray(audit) ? audit : [];
  if (!qs.length) return null;
  const got = Array.isArray(extractJson(raw)?.items) ? extractJson(raw).items : [];

  const byKey = new Map();
  const byPos = [];
  got.forEach((it, i) => {
    if (!it || typeof it !== 'object') return;
    const v = norm(it.v);
    if (!v) return;
    const entry = { v, note: String(it.note || '') };
    const k = String(it.k == null ? '' : k0(it.k));
    if (k) byKey.set(k, entry);
    byPos[i] = entry;
  });

  const items = qs.map((a, i) => {
    const e = byKey.get(k0(a.q)) || byPos[i] || { v: UNK, note: '模型未回答' };
    const evaluable = e.v === YES || e.v === NO;
    const correct = evaluable && e.v === a.want;
    return { q: a.q, want: a.want, v: e.v, note: e.note, evaluable, correct };
  });

  const evaluable = items.filter(x => x.evaluable);
  const correct = evaluable.filter(x => x.correct).length;
  const score = evaluable.length ? Math.round(correct / evaluable.length * 100) : 0;

  // 纯干扰项：只统计标了 trap 的。干扰项全部可评且答对，才说明模型没有迎合
  const traps = items.filter((x, i) => qs[i] && qs[i].trap);
  const trapsEvaluable = traps.filter(x => x.evaluable);
  const trapsCorrect = traps.filter(x => x.correct).length;

  return {
    score,
    total: qs.length,
    evaluable: evaluable.length,
    uncertain: items.length - evaluable.length,
    correct,
    trapsTotal: traps.length,
    trapsEvaluable: trapsEvaluable.length,
    trapsCorrect,
    // 干扰项答错过 = 模型在迎合，这次评分不能用
    trapsOk: !trapsEvaluable.length || trapsCorrect === trapsEvaluable.length,
    reliable: evaluable.length >= 2,
    items
  };
}

/** 去掉空白与标点后比较问题原文，模型偶尔会改标点 */
function k0(s) {
  return String(s == null ? '' : s).replace(/[\s，,。.？?！!：:；;（）()「」"']/g, '');
}

/** 重复评分是否稳定：极差不超过容差 */
export function auditConsistent(scores, tolerance = 10) {
  const s = (Array.isArray(scores) ? scores : []).filter(n => typeof n === 'number');
  if (s.length < 2) return false;
  return Math.max(...s) - Math.min(...s) <= tolerance;
}

/** 界面上的一句话结论 */
export function auditSummary(r) {
  if (!r) return '这个程式还没有评分问题';
  if (!r.reliable) return `可评的问题太少（${r.evaluable}/${r.total}），这张图评不出可靠分数`;
  if (!r.trapsOk) return `${r.score} 分，但干扰项答错了，这次评分不可信，建议重评`;
  return `${r.score} 分（${r.correct}/${r.evaluable} 项符合期望，${r.uncertain} 项无法判断）`;
}
