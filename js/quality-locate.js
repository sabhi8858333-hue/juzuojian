/**
 * 质检问题定位（2026-12-19 · 堆叠 D）
 *
 * 背景：生成页质检区原有「让 AI 再改一版」按钮，点一下 AI 就把整段正文换掉——
 * 那是「一键代改」，与「学生逐字写、AI 不碰正文」的教育定位直接冲突。
 *
 * 本模块只做一件事：把质检列出的问题映射回原文里的具体片段，让学生自己改。
 *
 * 边界（硬规则，勿放宽）：
 * - 只定位，不改写、不替换、不评分；本模块纯函数，不碰 DOM、不发请求。
 * - 找不到原文片段的问题不进定位清单——宁可少指一处，不指错地方。
 * - 不生成「改好的句子」：fix 字段来自质检规则里的改法示例，原样透传。
 */

/** 从问题描述里抽出候选片段：质检规则习惯用「…」标出命中的原文 */
const SNIPPET_RE = /「([^」\n]{2,40})」/g;

/**
 * @typedef {Object} Located
 * @property {number} index      片段在原文中的起始下标
 * @property {string} snippet    原文片段（逐字，未改动）
 * @property {string} code       质检规则码
 * @property {string} level      block=必须改 / warn=建议改
 * @property {string} msg        问题描述
 * @property {string} [fix]      改法示例（来自规则，非本模块生成）
 */

/**
 * 把质检问题定位到原文片段。
 *
 * @param {string} text    学生写的正文
 * @param {Array}  issues  checkScript 返回的 issues
 * @returns {Located[]}    按原文出现顺序排序；无法定位的问题被丢弃
 */
export function locateIssues(text, issues) {
  const src = String(text || '');
  if (!src.trim() || !Array.isArray(issues) || !issues.length) return [];

  const used = new Set();
  const out = [];

  for (const it of issues) {
    if (!it || !it.msg) continue;
    // 篇幅类问题指向整篇，没有可定位的片段
    if (it.code === 'short') continue;

    SNIPPET_RE.lastIndex = 0;
    let m;
    while ((m = SNIPPET_RE.exec(it.msg)) !== null) {
      const snippet = m[1];
      // 从头找，跳过已被前面问题占用的位置，避免两处问题指到同一处
      let from = 0;
      let idx = -1;
      while (from <= src.length) {
        idx = src.indexOf(snippet, from);
        if (idx < 0) break;
        if (!used.has(idx)) break;
        from = idx + 1;
      }
      if (idx < 0 || used.has(idx)) continue;

      used.add(idx);
      out.push({
        index: idx,
        snippet,
        code: it.code || '',
        level: it.level || 'warn',
        msg: it.msg,
        fix: it.fix || ''
      });
      // 一条问题只取第一个能定位的片段，避免同一句被拆成多处
      break;
    }
  }

  return out.sort((a, b) => a.index - b.index);
}

/**
 * 第 n 次点击该定位哪一处（循环）。n 从 1 开始。
 * @returns {number} 清单下标；清单为空返回 -1
 */
export function pickLocateIndex(total, nth) {
  if (!total || total < 1) return -1;
  const n = Math.max(1, Number(nth) || 1);
  return (n - 1) % total;
}

/**
 * 定位提示文案：说清「改不改由你」，不催、不判分。
 * @param {Located} loc
 * @param {number} nth   当前是第几处
 * @param {number} total 共几处
 */
export function locateHint(loc, nth, total) {
  if (!loc) return '这一段没找到能定位的具体字句，照上面的改法自己通读一遍。';
  const head = `第 ${nth} / ${total} 处`;
  const where = `原文：「${loc.snippet}」`;
  const how = loc.fix ? `　改法：${loc.fix}` : '';
  return `${head}　${where}${how}`;
}
