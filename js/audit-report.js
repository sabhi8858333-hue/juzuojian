/**
 * 保真审计报告：把分散在成片工坊各步的校验结果，聚合成一份可导出、可复现的 Markdown 报告。
 *
 * 为什么要有它：保真体检、原意复核、程式评分的结果都只显示在页面上，关掉就没了。
 * 汇报作业、答辩演示、给别人看"AI 改了什么"，需要一份拿得走的文件。
 * 报告本身不花模型额度——本地体检的结果是规则算出来的，原意复核用的是已经跑过的那次模型调用。
 *
 * 口径纪律（与 chengshi.js 一致）：报告如实写方法与局限，不写"已验证有效"。
 * 原意复核由模型完成，同一输入两次结果可能不同——报告里注明这是"参考"不是"判决"。
 */

import { state } from './store.js';
import { chengshiStats, VERIFY_LABEL } from './chengshi.js';

const LEVEL_LABEL = { err: '必须改', warn: '建议' };

function esc(s) {
  return String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

/**
 * 组一份审计报告（Markdown 文本）。
 * @param {object} p
 * @param {string} p.title       作品名（项目名或剧本前 12 字）
 * @param {string} p.source      原剧本全文（只统计字数，不整段进报告）
 * @param {Array}  p.shots       镜头数组（只统计数量）
 * @param {object|null} p.lint  lintFidelity 的结果 {issues, stats}；没跑过就 null
 * @param {Array|null}  p.review 原意复核的 issues 数组；没跑过就 null
 * @param {Array|null}  p.auditRows 程式评分明细 [{no,name,score,summary,reliable}]；没跑过就 null
 */
export function buildAuditReport(p) {
  const now = new Date();
  const time = now.toLocaleString('zh-CN', { hour12: false });
  const stamp = now.getFullYear() + String(now.getMonth() + 1).padStart(2, '0')
    + String(now.getDate()).padStart(2, '0') + '-' + String(now.getHours()).padStart(2, '0')
    + String(now.getMinutes()).padStart(2, '0');
  const model = (state.settings && state.settings.model) || 'glm-4-flash（默认）';
  const st = chengshiStats();

  const lint = p.lint || null;
  const stats = (lint && lint.stats) || {};
  const issues = (lint && lint.issues) || [];
  const errs = issues.filter(i => i.level === 'err');
  const warns = issues.filter(i => i.level === 'warn');
  const review = Array.isArray(p.review) ? p.review : null;
  const auditRows = Array.isArray(p.auditRows) ? p.auditRows : null;

  const totalIssues = errs.length + warns.length + (review ? review.length : 0);
  const verdict = (!lint) ? '未体检'
    : (errs.length ? `不通过（${errs.length} 处必须改）`
      : (totalIssues ? `基本通过（${totalIssues} 处建议核对）` : '通过'));

  const L = [];
  L.push(`# 剧本保真审计报告：${esc(p.title || '未命名作品')}`);
  L.push('');
  L.push(`- 生成时间：${time}`);
  L.push(`- 模型：${esc(model)}（原意复核与程式评分所用；本地体检不依赖模型）`);
  L.push('- 工具：剧作间 · 成片工坊保真审计');
  L.push('');
  L.push('## 一、总览');
  L.push('');
  L.push(`| 项目 | 数值 |`);
  L.push(`|---|---|`);
  L.push(`| 原剧本字数 | ${(String(p.source || '').length)} |`);
  L.push(`| 镜头数 | ${stats.shots != null ? stats.shots : (Array.isArray(p.shots) ? p.shots.length : '—')} |`);
  L.push(`| 原文台词句数 | ${stats.sourceLines != null ? stats.sourceLines : '—'} |`);
  L.push(`| 分镜含台词的镜头 | ${stats.withLine != null ? stats.withLine : '—'} |`);
  L.push(`| 台词被改（原文查无） | ${stats.changed != null ? stats.changed : '—'} 句 |`);
  L.push(`| 原文台词漏进分镜 | ${stats.missed != null ? stats.missed : '—'} 句 |`);
  L.push(`| 原意复核发现的偏离 | ${review ? review.length + ' 处' : '未执行'} |`);
  L.push(`| 程式评分已测镜头 | ${auditRows ? auditRows.length + ' 镜' : '未执行'} |`);
  L.push(`| **判定** | **${verdict}** |`);
  L.push('');
  L.push('## 二、本地体检（规则比对，离线可复现）');
  L.push('');
  if (!lint) {
    L.push('尚未执行。体检规则固定：台词逐字比对原文、原文台词不得遗漏、场次与人物覆盖检查。');
  } else if (!issues.length) {
    L.push('通过：分镜里的台词与原文逐字一致，场次和人物都覆盖到了。');
  } else {
    L.push(`| 级别 | 问题 | 修改建议 |`);
    L.push(`|---|---|---|`);
    for (const i of [...errs, ...warns]) {
      L.push(`| ${LEVEL_LABEL[i.level] || i.level} | ${esc(i.msg)} | ${esc(i.fix || '—')} |`);
    }
  }
  L.push('');
  L.push('## 三、原意复核（模型并排检查"加戏"）');
  L.push('');
  if (review === null) {
    L.push('尚未执行。这一步把原剧本和镜头表并排给模型看，专查原文没有的人物、情节、动作与台词改动。');
  } else if (!review.length) {
    L.push('未发现加戏、改台词或漏戏。');
  } else {
    L.push(`| 镜号 | 类型 | 说明 |`);
    L.push(`|---|---|---|`);
    for (const i of review) {
      L.push(`| ${esc(i.no || '—')} | ${esc(i.kind || '—')} | ${esc(i.detail)} |`);
    }
    L.push('');
    L.push('> 模型复核只作参考：加戏未必是错，但如果是模型自己编的，就该删。');
  }
  L.push('');
  L.push('## 四、闽台程式字典使用情况');
  L.push('');
  L.push(`当前字典 ${st.total} 条（口诀或语义有出处 ${st.source} 条，姿态描述待核验 ${st.unverified} 条）。`);
  L.push('');
  if (auditRows && auditRows.length) {
    L.push(`### 程式评分明细（${auditRows.length} 镜）`);
    L.push('');
    L.push(`| 镜号 | 程式 | 分数 | 结论 | 可靠 |`);
    L.push(`|---|---|---|---|---|`);
    for (const a of auditRows) {
      L.push(`| 镜 ${esc(a.no)} | ${esc(a.name || '—')} | ${esc(a.score)} | ${esc(a.summary || '—')} | ${a.reliable ? '是' : '否（评分不可靠）'} |`);
    }
    L.push('');
  }
  L.push('> 口径说明：程式条目现阶段用作分镜查表参考（动作做法与出处）。',
    '经每组 10 张的对照实验，把程式姿态写进出图提示词未改变生成结果，因此本报告不对"AI 画面程式保真度"下结论。',
    '评分器只对已出画面的镜头盲评，得分低的镜头可改用素材路线（登记→拍摄→上传首帧）。',
    '详见实验记录（2026-12-07，两轮各 10 张，可复现）。');
  L.push('');
  L.push('## 五、方法与局限');
  L.push('');
  L.push('1. 第二节为固定规则比对：同样的输入永远得到同样的结果，可离线复现。');
  L.push('2. 第三节与第四节评分由大模型完成：模型可能漏报或误报，报告仅供核对，不构成最终判定。');
  L.push('3. 台词"逐字一致"是设计要求：分镜只拆画面，不改写台词，所以原文台词在分镜里必须原样出现。');
  L.push('4. 手动上传的首帧为作者本人定稿，不参与 AI 程式评分。');
  L.push(`5. 本报告含 AI 生成的分析结论，属人工智能生成合成内容，由剧作间自动生成于 ${time}，内容不含任何人工润饰；发布或引用时请按平台要求声明。`);
  L.push('');

  return { text: L.join('\n'), stamp };
}

/** 触发浏览器下载报告 .md 文件 */
export function downloadAuditReport(report) {
  const blob = new Blob([report.text], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `保真审计报告_${(report.stamp || 'report')}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------------- 打印 / 存 PDF 版 ----------------
 * 交作业、给老师看要的是纸面观感，Markdown 不够。
 * 这里不引任何依赖：报告是本模块自己生成的，结构固定，
 * 按行转成带打印样式的 HTML，新窗口打开后用户 Ctrl+P 即可存成 PDF。
 * 转换只处理本模块会输出的六种行（标题/子标题/列表/表格/引用/正文），不做通用渲染。
 */

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 行内粗体 **xx** → <b>xx</b>（其余字符已转义） */
function inlineBold(s) {
  return String(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

/**
 * 把本模块生成的 Markdown 文本转成打印友好的 HTML 片段。
 * 只认自己会输出的行格式；遇到不认识的行按普通段落处理，不会崩。
 */
export function convertAuditMarkdownToHtml(md) {
  const lines = String(md || '').split(/\r?\n/);
  const out = [];
  let tableBuf = [];
  let listBuf = [];

  const flushTable = () => {
    if (!tableBuf.length) return;
    const rows = tableBuf
      .filter(r => !/^\|[\s:|-]+\|$/.test(r.trim()))
      .map(r => r.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()));
    if (rows.length) {
      const [head, ...body] = rows;
      out.push('<table><thead><tr>' + head.map(c => `<th>${inlineBold(escHtml(c))}</th>`).join('') + '</tr></thead><tbody>'
        + body.map(r => '<tr>' + r.map(c => `<td>${inlineBold(escHtml(c))}</td>`).join('') + '</tr>').join('')
        + '</tbody></table>');
    }
    tableBuf = [];
  };
  const flushList = () => {
    if (!listBuf.length) return;
    out.push('<ul>' + listBuf.map(li => `<li>${inlineBold(escHtml(li))}</li>`).join('') + '</ul>');
    listBuf = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const t = line.trim();
    if (/^\|/.test(t)) { flushList(); tableBuf.push(t); continue; }
    flushTable();
    if (/^[-*]\s+/.test(t)) { listBuf.push(t.replace(/^[-*]\s+/, '')); continue; }
    flushList();
    if (/^###\s+/.test(t)) { out.push(`<h3>${inlineBold(escHtml(t.slice(4)))}</h3>`); continue; }
    if (/^##\s+/.test(t)) { out.push(`<h2>${inlineBold(escHtml(t.slice(3)))}</h2>`); continue; }
    if (/^#\s+/.test(t)) { out.push(`<h1>${inlineBold(escHtml(t.slice(2)))}</h1>`); continue; }
    if (/^>\s?/.test(t)) { out.push(`<blockquote>${inlineBold(escHtml(t.replace(/^>\s?/, '')))}</blockquote>`); continue; }
    if (!t) { continue; }
    out.push(`<p>${inlineBold(escHtml(t))}</p>`);
  }
  flushTable();
  flushList();
  return out.join('\n');
}

/**
 * 新窗口打开打印版：浏览器里 Ctrl+P / 右键打印 → 另存为 PDF。
 * 弹窗被拦时降级为下载 .html 文件，不静默失败。
 */
export function openPrintableReport(report) {
  const body = convertAuditMarkdownToHtml(report.text);
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>剧本保真审计报告</title>
<style>
  body { font-family: "Source Han Serif SC","Noto Serif SC",SimSun,serif; margin: 0 auto;
    max-width: 760px; padding: 40px 32px; color: #111; line-height: 1.75; font-size: 14px; }
  h1 { font-size: 20px; border-bottom: 2px solid #111; padding-bottom: 8px; }
  h2 { font-size: 16px; margin-top: 28px; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0; font-size: 13px; }
  th, td { border: 1px solid #999; padding: 6px 10px; text-align: left; vertical-align: top; }
  th { background: #f2f2f2; }
  blockquote { border-left: 3px solid #bbb; margin: 10px 0; padding: 4px 14px; color: #555; font-size: 13px; }
  ul { padding-left: 22px; }
  p { margin: 8px 0; }
  .tip { position: fixed; top: 0; left: 0; right: 0; background: #fff8c6; border-bottom: 1px solid #e6d96a;
    padding: 8px 16px; font-size: 12px; font-family: sans-serif; }
  @media print { .tip { display: none; } body { padding-top: 20px; } }
</style></head>
<body>
<div class="tip">要存成 PDF：按 Ctrl+P（Mac 是 Cmd+P），打印机选「另存为 PDF」。打印时这条黄条会自动消失。</div>
${body}
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `保真审计报告_${report.stamp || 'report'}.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'downloaded';
  }
  w.document.write(html);
  w.document.close();
  return 'opened';
}
