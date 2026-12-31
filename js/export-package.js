/**
 * 创作包导出：把一次创作变成老师能直接看的说明文档。
 *
 * 为什么还要 Markdown：创作包 JSON 给机器看，通知要的「应用说明 + 过程材料」给人看。
 * 这份文档把题材出处、AI 声明、台账、版本决策、教师批注放在一份里，不靠口头解释。
 *
 * 纪律：占比是事实统计，不作原创性判定；分数与评语只由教师填。
 */

function fmt(t) {
  if (!t) return '—';
  try {
    const d = new Date(Number(t) || t);
    if (Number.isNaN(d.getTime())) return String(t);
    return d.toLocaleString('zh-CN', { hour12: false });
  } catch { return String(t); }
}

function cell(v) {
  return String(v == null ? '' : v).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function listOf(v) {
  return Array.isArray(v) ? v.filter(Boolean).map(x => String(x).trim()) : [];
}

/**
 * @param {{work:object, script:object?, declaration:string?}} payload
 * @returns {string} Markdown
 */
export function buildCreationMarkdown(payload = {}) {
  const work = payload.work || {};
  const script = payload.script || {};
  const decl = payload.declaration || work.declaration || '';
  const topic = script.topic || {};
  const led = work.ledger || {};
  const ev = work.evidence || {};
  const stats = ev.stats || {};
  const versions = Array.isArray(work.versions) ? work.versions : [];
  const annotations = work.annotations && typeof work.annotations === 'object' ? work.annotations : {};
  const shots = Array.isArray(work.shots) ? work.shots : [];
  const list = work.shootList || script.shootList || {};
  const done = list.done && typeof list.done === 'object' ? list.done : {};

  const lines = [];
  lines.push(`# 创作包说明 · ${work.title || script.title || '未命名作品'}`);
  lines.push('');
  lines.push(`> **AIGC 参与度标识**：${(led.calls || 0) > 0 ? `本作品过程含 AI 辅助参考（AI 调用 ${led.calls} 次，AI 直接采用约 ${led.aiPct == null ? 0 : led.aiPct}%，学生独立完成约 ${led.humanPct == null ? 100 : led.humanPct}%；仅作事实统计）` : '纯手工创作（未调用 AI）'} ｜ 数据指纹：\`${hashWork(work)}\``);
  lines.push('');
  lines.push(`- 导出时间：${fmt(Date.now())}`);
  lines.push(`- 学生：${work.author || '—'}　班级：${work.className || '—'}`);
  lines.push(`- 题材：${work.topicName || topic.name || '未指定'}`);
  lines.push(`- 正文字数：${work.chars || 0} 字`);
  lines.push('');

  lines.push('## 一、题材与出处');
  lines.push('');
  if (topic.name || work.topicName) {
    lines.push(`- 题材：${topic.name || work.topicName}`);
    if (topic.one) lines.push(`- 一句话：${topic.one}`);
    const facts = listOf(topic.facts);
    if (facts.length) lines.push('- 可核验事实：' + facts.map(f => ` ${f}`).join('；'));
    const sources = listOf(topic.sources);
    if (sources.length) lines.push('- 出处：' + sources.join('、'));
    const cited = listOf(topic.citedSources);
    if (cited.length) lines.push('- 已核对引用出处：' + cited.join('、'));
  } else {
    lines.push('- 学生自选题材，未绑定题材库条目。');
  }
  lines.push('');

  lines.push('## 二、创作意图与大纲');
  lines.push('');
  lines.push(`- 一句话故事：${script.logline || '—'}`);
  lines.push(`- 大纲：${script.outlineRaw || '—'}`);
  lines.push('');

  lines.push('## 三、作品正文');
  lines.push('');
  lines.push(work.text || '（无正文）');
  lines.push('');

  if (shots.length) {
    lines.push('## 四、镜头表（AI 给参考，学生决定）');
    lines.push('');
    lines.push('| 镜号 | 景别 | 运镜 | 画面 | 时长 | 声音 |');
    lines.push('|---|---|---|---|---|---|');
    shots.forEach(s => lines.push(`| ${cell(s.no)} | ${cell(s.size)} | ${cell(s.camera)} | ${cell(s.picture)} | ${cell(s.seconds)}s | ${cell(s.sound)} |`));
    lines.push('');
  }

  lines.push('## 五、拍摄清单（现场执行用）');
  lines.push('');
  const groups = [
    ['场地', 'places'], ['人物', 'roles'], ['道具', 'props'], ['器材', 'gears']
  ];
  groups.forEach(([label, key]) => {
    const items = listOf(list[key]);
    if (!items.length) return;
    items.forEach((it, i) => {
      const k = key + ':' + i;
      lines.push(`- [${done[k] ? 'x' : ' '}] ${label}：${it}`);
    });
  });
  if (list.note) lines.push('');
  if (list.note) lines.push(`> ${list.note}`);
  lines.push('');

  lines.push('## 六、人工智能使用声明');
  lines.push('');
  lines.push(decl || '（未生成声明）');
  lines.push('');

  lines.push('## 七、AI 使用台账（事实统计）');
  lines.push('');
  lines.push(`- 调用次数：${led.calls || 0}`);
  lines.push(`- 直接采用：${led.aiDirectChars || 0} 字（${led.aiPct == null ? '—' : led.aiPct + '%'}）`);
  lines.push(`- 改写后采用：${led.aiPartialChars || 0} 字`);
  lines.push(`- 未采纳：${led.aiRejectedChars || 0} 字`);
  lines.push(`- 原创统计：${led.humanPct == null ? '—' : led.humanPct + '%'}`);
  lines.push('');

  lines.push('## 八、版本与设计决策');
  lines.push('');
  if (versions.length) {
    lines.push('| 版次 | 时间 | 字数 | 我的决策（意图/选择/效果/下一步） | 教师批注 |');
    lines.push('|---|---|---|---|---|');
    versions.forEach((v, i) => lines.push(
      `| ${i + 1} | ${cell(fmt(v.at))} | ${v.chars || 0} | ${cell(v.decision || '—')} | ${cell(annotations[i] || '—')} |`
    ));
  } else {
    lines.push('（没有保存版本正文）');
  }
  lines.push('');

  lines.push('## 九、过程证据');
  lines.push('');
  lines.push(`- 过程快照：${stats.snapshots || 0} 次；写作轮次：${stats.sessions || 0}`);
  if (ev.summary) lines.push(`- 摘要：${ev.summary}`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('说明：原创/AI 占比来自工具自动记录的事实，只说明哪些内容学生自己写、哪些用了 AI 建议，不作原创性判定；分数与评语由教师填写。');
  lines.push('');
  return lines.join('\n');
}

/** 拍摄清单 CSV：带 BOM，Excel / WPS 打开中文不乱码。 */
export function buildShootListCsv(shootList = {}) {
  const done = shootList.done && typeof shootList.done === 'object' ? shootList.done : {};
  const rows = [['类别', '条目', '状态']];
  const groups = [['场地', 'places'], ['人物', 'roles'], ['道具', 'props'], ['器材', 'gears']];
  groups.forEach(([label, key]) => {
    listOf(shootList[key]).forEach((it, i) => rows.push([label, it, done[key + ':' + i] ? '已备' : '待办']));
  });
  return '\uFEFF' + rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
}

/** 班级审阅汇总：给教师看全班进度与批注，按筛选后的提交生成。不排名、不自动打分。 */
export function buildClassReviewMarkdown(subs = [], meta = {}) {
  const rows = Array.isArray(subs) ? subs : [];
  const graded = rows.filter(s => s.score != null && Number.isFinite(Number(s.score)));
  const avg = graded.length ? Math.round(graded.reduce((a, s) => a + Number(s.score), 0) / graded.length * 10) / 10 : null;
  const lines = [];
  lines.push('# 班级创作审阅汇总');
  lines.push('');
  lines.push(`- 导出时间：${fmt(Date.now())}`);
  lines.push(`- 筛选：班级 ${meta.className || '全部'} · 任务 ${meta.taskName || '全部'}`);
  lines.push(`- 提交 ${rows.length} 份 · 已批改 ${graded.length} 份 · 待批改 ${rows.length - graded.length} 份${avg == null ? '' : ` · 已批改平均分 ${avg}（教师已填分数的算术平均，不是系统评分）`}`);
  lines.push('');
  lines.push('| # | 学生 | 班级 | 作品 | 题材 | 字数 | 原创% | AI% | 版本 | 批注 | 状态 | 得分 |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
  rows.forEach((s, i) => {
    const led = s.ledger || {};
    const annN = s.annotations ? Object.keys(s.annotations).length : 0;
    lines.push(`| ${i + 1} | ${cell(s.author || '未署名')} | ${cell(s.className || '—')} | ${cell(s.title || '未命名')} | ${cell(s.topicName || '—')} | ${s.chars || 0} | ${led.humanPct == null ? '—' : led.humanPct} | ${led.aiPct == null ? '—' : led.aiPct} | ${(s.versions || []).length} | ${annN} | ${s.returned ? '已退回' : (s.score == null ? '待批改' : '已批改')} | ${s.score == null ? '—' : s.score} |`);
  });
  lines.push('');
  lines.push('## 评语、批注与最近决策');
  lines.push('');
  rows.forEach((s, i) => {
    const anns = s.annotations && typeof s.annotations === 'object' ? Object.entries(s.annotations) : [];
    const v = Array.isArray(s.versions) && s.versions.length ? s.versions[s.versions.length - 1] : null;
    lines.push(`### ${i + 1}. ${s.author || '未署名'} · 《${s.title || '未命名'}》`);
    lines.push('');
    lines.push(`- 状态：${s.returned ? '已退回重写' : (s.score == null ? '待批改' : `已批改 ${s.score} 分`)}`);
    if (s.comment) lines.push(`- 教师评语：${s.comment}`);
    if (v && v.decision) lines.push(`- 最后一版决策：${v.decision}`);
    if (anns.length) {
      anns.forEach(([idx, text]) => lines.push(`- 第 ${Number(idx) + 1} 版批注：${text}`));
    } else {
      lines.push('- 批注：无');
    }
    lines.push('');
  });
  lines.push('---');
  lines.push('');
  lines.push('说明：分数与评语均为教师填写；本表只做筛选汇总，不自动打分、不排名，原创/AI 占比为事实统计。');
  lines.push('');
  return lines.join('\n');
}

/** 学生作品集：把历次提交汇成一份可展示、可导出的作品集。 */
export function buildPortfolioMarkdown(subs = [], meta = {}) {
  const rows = Array.isArray(subs) ? subs : [];
  const lines = [];
  lines.push('# 创作作品集');
  lines.push('');
  lines.push(`- 导出时间：${fmt(Date.now())}`);
  if (meta.author) lines.push(`- 学生：${meta.author}`);
  if (meta.className) lines.push(`- 班级：${meta.className}`);
  lines.push(`- 作品数：${rows.length} 部`);
  lines.push('');
  rows.forEach((s, i) => {
    const led = s.ledger || {};
    const versions = Array.isArray(s.versions) ? s.versions : [];
    const anns = s.annotations && typeof s.annotations === 'object' ? Object.entries(s.annotations) : [];
    const topic = s.topic || {};
    lines.push(`## ${i + 1}. 《${s.title || '未命名作品'}》`);
    lines.push('');
    lines.push(`- 提交：${fmt(s.at)} · ${s.author || '未署名'} · ${s.className || '未填班级'}`);
    lines.push(`- 题材：${s.topicName || topic.name || '自选'}`);
    if (topic.sources && topic.sources.length) lines.push(`- 题材出处：${listOf(topic.sources).join('、')}`);
    lines.push(`- 正文字数：${s.chars || 0} 字 · 版本 ${versions.length} 版 · 镜头 ${(s.shots || []).length} 个`);
    lines.push(`- 原创 / AI 直接采用：${led.humanPct == null ? '—' : led.humanPct + '%'} / ${led.aiPct == null ? '—' : led.aiPct + '%'}（事实统计）`);
    lines.push(`- 教师评价：${s.score == null ? '待批改' : s.score + ' 分'}${s.comment ? ' · ' + s.comment : ''}`);
    if (s.logline) lines.push(`- 一句话故事：${s.logline}`);
    if (s.outlineRaw) lines.push(`- 大纲：${s.outlineRaw.replace(/\n/g, ' / ')}`);
    if (versions.length && versions[versions.length - 1].decision) {
      lines.push(`- 最后一版决策：${versions[versions.length - 1].decision}`);
    }
    if (anns.length) {
      anns.forEach(([idx, text]) => lines.push(`- 第 ${Number(idx) + 1} 版教师批注：${text}`));
    }
    lines.push('');
    lines.push('### 作品正文');
    lines.push('');
    lines.push(s.text || '（无正文）');
    lines.push('');
  });
  lines.push('---');
  lines.push('');
  lines.push('说明：原创/AI 占比来自工具自动记录，只作事实统计，不作原创性判定；分数与评语由教师填写。');
  lines.push('');
  return lines.join('\n');
}

/** 轻量完整性校验（FNV-1a）：只防传递损坏/改动，不宣称防伪或防篡改。 */
export function hashWork(work = {}) {
  const v = Array.isArray(work.versions) ? work.versions : [];
  const led = work.ledger || {};
  const basis = [work.id || '', work.title || '', work.author || '', work.chars || 0, work.text || '', v.length, led.aiPct == null ? '' : led.aiPct, led.humanPct == null ? '' : led.humanPct].join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < basis.length; i++) {
    h ^= basis.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'fnv1a-' + h.toString(16).padStart(8, '0');
}

function escHtml(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 独立展映海报 HTML（可打印保存，带 AIGC 参与度标识与完整性指纹）。 */
export function buildExhibitionHtml(sub = {}) {
  const s = sub || {};
  const led = s.ledger || {};
  const topic = s.topic || {};
  const sources = listOf(topic.citedSources || topic.sources);
  const anns = s.annotations && typeof s.annotations === 'object' ? Object.entries(s.annotations) : [];
  const aigcText = (led.calls || 0) > 0
    ? `含 AI 辅助参考 · 调用 ${led.calls} 次 · 学生独立完成 ${led.humanPct ?? 100}% / AI 直接采用 ${led.aiPct ?? 0}%`
    : '纯手工创作（未调用 AI）';
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>展映卡 · ${escHtml(s.title || '未命名作品')}</title>
<style>
  body{margin:0;background:#eef1ea;color:#15211f;font-family:"PingFang SC","Microsoft YaHei",sans-serif;padding:32px 16px}
  .card{max-width:760px;margin:0 auto;background:#fbfcf8;border:1px solid #d5ddd4;border-radius:18px 4px 18px 4px;overflow:hidden;box-shadow:0 20px 50px -30px rgba(13,42,40,.5)}
  .hero{background:linear-gradient(150deg,#0d2a28,#143f3b);color:#fbfcf8;padding:32px 28px;border-bottom:3px solid #c7a35a}
  .kicker{font-size:12px;letter-spacing:.14em;color:#e6d3a6}
  h1{margin:8px 0 6px;font-size:32px;font-family:"Songti SC",serif}
  .body{padding:24px 28px;line-height:1.85;font-size:14px}
  .meta{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}
  .m{background:#f3f6f0;border:1px solid #d5ddd4;border-radius:8px;padding:10px 12px}
  .m b{display:block;font-size:18px;color:#0f302d}
  .badge{margin-top:16px;padding:10px 12px;border-radius:8px;background:#f7eedc;border:1px solid #e0ca9f;color:#6f4a16;font-size:12.5px}
</style></head><body>
<div class="card">
  <div class="hero">
    <div class="kicker">剧作间 · 创作作品展映海报</div>
    <h1>${escHtml(s.title || '未命名作品')}</h1>
    <div>${escHtml(s.author || '未署名')} · ${escHtml(s.className || '未填班级')} · 题材：${escHtml(s.topicName || topic.name || '自选')}</div>
    <p style="margin:12px 0 0;opacity:.92">${escHtml(s.logline || '（未写一句话故事）')}</p>
  </div>
  <div class="body">
    <div class="meta">
      <div class="m"><span style="font-size:12px;color:#44534f">正文字数</span><b>${s.chars || 0} 字</b></div>
      <div class="m"><span style="font-size:12px;color:#44534f">修改版本 / 镜头</span><b>${(s.versions || []).length} 版 / ${(s.shots || []).length} 镜</b></div>
      <div class="m"><span style="font-size:12px;color:#44534f">教师评价</span><b>${s.score == null ? '待批改' : s.score + ' 分'}</b></div>
    </div>
    ${sources.length ? `<div><b>文化出处核对：</b>${escHtml(sources.join('、'))}</div>` : ''}
    ${s.comment ? `<div style="margin-top:8px"><b>教师评语：</b>${escHtml(s.comment)}</div>` : ''}
    ${anns.length ? `<div style="margin-top:8px"><b>逐版批注：</b><br>${anns.map(([i, t]) => `· 第 ${Number(i) + 1} 版：${escHtml(t)}`).join('<br>')}</div>` : ''}
    <div class="badge"><b>AIGC 合规标识：</b>${escHtml(aigcText)} ｜ 数据指纹：${escHtml(hashWork(s))} ｜ 导出时间：${escHtml(fmt(Date.now()))}</div>
  </div>
</div></body></html>`;
}

/** 教师端单份教学审阅单 HTML（可直接打印存档或导 PDF）。 */
export function buildReviewReportHtml(sub = {}) {
  const s = sub || {};
  const led = s.ledger || {};
  const ev = s.evidence || {};
  const versions = Array.isArray(s.versions) ? s.versions : [];
  const anns = s.annotations && typeof s.annotations === 'object' ? s.annotations : {};
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>教学审阅单 · ${escHtml(s.title || '未命名')}</title>
<style>
  body{font-family:"PingFang SC","Microsoft YaHei",sans-serif;color:#15211f;max-width:820px;margin:24px auto;padding:0 18px;line-height:1.75;font-size:14px}
  h1{font-family:"Songti SC",serif;border-bottom:2px solid #0f302d;padding-bottom:8px;margin-bottom:14px}
  .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:12px 0}
  .box{border:1px solid #d5ddd4;border-radius:8px;padding:10px;background:#fbfcf8}
  .box b{display:block;font-size:18px;color:#0f302d}
  table{width:100%;border-collapse:collapse;margin:12px 0}
  th,td{border:1px solid #d5ddd4;padding:8px;text-align:left;font-size:13px;vertical-align:top}
  th{background:#eff3ec}
  .note{background:#f3f6f0;padding:10px 12px;border-left:3px solid #b2432d;margin-top:14px;font-size:12.5px}
</style></head><body>
  <h1>剧作间 · 创作过程教学审阅单</h1>
  <div><b>作品：</b>${escHtml(s.title || '未命名')}　<b>学生：</b>${escHtml(s.author || '未署名')}（${escHtml(s.className || '未填班级')}）　<b>题材：</b>${escHtml(s.topicName || '自选')}</div>
  <div class="grid">
    <div class="box"><span>正文字数</span><b>${s.chars || 0} 字</b></div>
    <div class="box"><span>原创统计</span><b>${led.humanPct ?? 100}%</b></div>
    <div class="box"><span>AI 直接采用</span><b>${led.aiPct ?? 0}%</b></div>
    <div class="box"><span>教师评分</span><b>${s.score == null ? '待批改' : s.score + ' 分'}</b></div>
  </div>
  <div><b>过程摘要：</b>${escHtml(ev.summary || '过程记录已随提交留痕')} · 校验指纹：<code>${escHtml(hashWork(s))}</code></div>
  <div style="margin-top:8px"><b>教师总评：</b>${escHtml(s.comment || '（尚未填写）')}</div>
  <h3>版本演化与批注记录</h3>
  <table><thead><tr><th>版次</th><th>时间</th><th>字数</th><th>学生决策说明</th><th>教师批注</th></tr></thead><tbody>
  ${versions.length ? versions.map((v, i) => `<tr><td>第 ${i + 1} 版</td><td>${escHtml(fmt(v.at))}</td><td>${v.chars || 0}</td><td>${escHtml(v.decision || '—').replace(/\n/g, '<br>')}</td><td>${escHtml(anns[i] || '—')}</td></tr>`).join('') : '<tr><td colspan="5">暂无版本记录</td></tr>'}
  </tbody></table>
  <div class="note">说明：原创与 AI 占比为工具过程统计，不作为原创性最终判定；分数与评语均由教师填写。导出时间：${escHtml(fmt(Date.now()))}</div>
</body></html>`;
}
