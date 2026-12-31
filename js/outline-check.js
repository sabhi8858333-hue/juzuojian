/**
 * 大纲先骨架后体检（2026-12-18，N9 纯逻辑）
 *
 * 学生先写每场一句话，工具只出「结构体检报告」——一组问题清单，
 * 不生成可粘贴的成品大纲。原 AI 生成能力保留在显式「参考草稿」模式。
 * 借鉴过程写作法"先谋后写 + 写作清单"，清单为本产品自设，不冒充官方要求。
 */

const SUBJECT = /他|她|他们|人物|角色|[\u4e00-\u9fa5]{2,4}(?=走进|拿起|推开|发现|说出|转身|离开|递|藏)/;
const ACTION = /走|跑|推|拿|递|转身|发现|说|喊|摔|藏|打开|关上|看|问|答|离开|坐下|站起/;
const SOFT_START = /^(然后|接着|之后|于是|随后)/;
const CONFLICT = /吵|拒绝|不肯|抢|夺|摔|骂|走开|不理|删|退|迟到|发现|拿走|藏|骗|瞒|撞见/;

/** 读学生自己写的骨架。只认"场N"或"1."开头的行；其它行按出现顺序编号。 */
export function parseSkeleton(text) {
  const rows = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = line.match(/^(?:场|第)?\s*(\d+)\s*[场\.、：:\)）]?\s*(.*)$/);
    rows.push({ no: m ? Number(m[1]) : rows.length + 1, line: (m && m[2] ? m[2] : line).trim(), raw: line, order: i });
  });
  return rows.sort((a, b) => a.no - b.no);
}

/** 结构体检：只提问题，不写场次内容。 */
export function checkSkeleton(text) {
  const rows = parseSkeleton(text);
  if (!rows.length) return { items: [], summary: '还没填骨架。每场写一句「谁做了什么、局势怎么变」，再来体检。', count: 0 };
  const items = rows.map((r, i) => {
    const issues = [];
    if (!SUBJECT.test(r.line)) issues.push('这句里没有明确的人——谁在做？');
    if (!ACTION.test(r.line)) issues.push('没看到动作——这一场里人具体做了什么？');
    if (SOFT_START.test(r.line)) issues.push('用时间词开头，没说清因果——为什么会走到这一场？');
    if (i === 0 && !CONFLICT.test(r.line)) issues.push('第一场还没看到麻烦——观众为什么想看下去？');
    if (i === rows.length - 1 && !ACTION.test(r.line)) issues.push('最后一场靠什么收尾？给一个看得见的动作。');
    if (i > 0) {
      const prev = rows[i - 1].line.replace(/[\s，。；、]/g, '');
      const cur = r.line.replace(/[\s，。；、]/g, '');
      const same = prev.length > 4 && cur.length > 4 && (prev === cur || cur.includes(prev) || prev.includes(cur));
      if (same) issues.push('这场和上一场说的几乎是同一件事——局势变了没有？');
    }
    return { no: r.no, line: r.line, issues };
  });
  const total = items.reduce((n, x) => n + x.issues.length, 0);
  return {
    items,
    count: rows.length,
    summary: total
      ? `${rows.length} 场骨架，${total} 处值得再想。下面是问题清单，不是改好的大纲——改不改由你定。`
      : `${rows.length} 场骨架读得通。下一步：自己写第一场正文，AI 只在你开头后追问。`,
    isReport: true
  };
}

/** 体检报告的 Markdown；明确标"这不是 AI 大纲"。 */
export function skeletonReportMarkdown(report, title = '未命名') {
  if (!report || !report.count) return '';
  const L = [
    `# 大纲结构体检 · ${title}`,
    '',
    '> 这是对你自己写的骨架提的问题，不是 AI 代写的大纲。改不改由你决定。',
    '',
    report.summary,
    ''
  ];
  for (const it of report.items) {
    L.push(`### 场${it.no}`, '', `你写的：${it.line}`, '');
    if (it.issues.length) it.issues.forEach(x => L.push(`- ${x}`));
    else L.push('- 这一场暂时没看出问题。');
    L.push('');
  }
  return L.join('\n');
}
