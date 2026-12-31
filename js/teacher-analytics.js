/**
 * 教师端班级学情看板、纯 SVG 统计图与班级成绩过程 CSV 导出（零依赖）。
 *
 * 纪律：
 *   - 只汇总教师已填分数与工具自动记录的过程事实，不自动打分、不给学生排座次名次；
 *   - 原创/AI 占比明确标为「工具过程统计」。
 */

function defaultEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtTime(ts) {
  if (!ts) return '—';
  try { return new Date(Number(ts)).toLocaleString('zh-CN', { hour12: false }); } catch { return String(ts); }
}

/**
 * 聚合当前筛选范围内的班级学情指标。
 */
export function computeClassAnalytics(subs = []) {
  const rows = Array.isArray(subs) ? subs : [];
  const total = rows.length;
  const returned = rows.filter(s => s.returned).length;
  const gradedRows = rows.filter(s => !s.returned && s.score != null && Number.isFinite(Number(s.score)));
  const graded = gradedRows.length;
  const pending = Math.max(0, total - graded - returned);
  const gradedPct = total ? Math.round((graded / total) * 100) : 0;

  const totalChars = rows.reduce((sum, s) => sum + (Number(s.chars) || 0), 0);
  const avgChars = total ? Math.round(totalChars / total) : 0;
  const totalVers = rows.reduce((sum, s) => sum + (Array.isArray(s.versions) ? s.versions.length : 0), 0);
  const avgVersions = total ? Math.round((totalVers / total) * 10) / 10 : 0;

  const withSource = rows.filter(s => {
    const t = s.topic || {};
    return (Array.isArray(t.sources) && t.sources.length > 0) || (Array.isArray(t.citedSources) && t.citedSources.length > 0) || !!s.topicName;
  }).length;
  const sourcePct = total ? Math.round((withSource / total) * 100) : 0;

  const avgScore = graded
    ? Math.round((gradedRows.reduce((sum, s) => sum + Number(s.score), 0) / graded) * 10) / 10
    : null;

  // 原创统计分布（90-100% / 70-89% / <70%）
  const humanBuckets = { high: 0, mid: 0, low: 0 };
  rows.forEach(s => {
    const hp = s.ledger && s.ledger.humanPct != null ? Number(s.ledger.humanPct) : 100;
    if (hp >= 90) humanBuckets.high++;
    else if (hp >= 70) humanBuckets.mid++;
    else humanBuckets.low++;
  });

  // 高频福建题材 Top 4
  const topicMap = new Map();
  rows.forEach(s => {
    const name = String(s.topicName || (s.topic && s.topic.name) || '自主选题').trim() || '自主选题';
    topicMap.set(name, (topicMap.get(name) || 0) + 1);
  });
  const topTopics = [...topicMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name, count]) => ({ name, count }));

  return {
    total,
    graded,
    pending,
    returned,
    gradedPct,
    avgChars,
    avgVersions,
    sourcePct,
    avgScore,
    humanBuckets,
    topTopics
  };
}

/**
 * 渲染教师端班级学情总览看板 HTML（含 4 项 KPI + 纯 SVG 柱状分布图）。
 */
export function renderClassDashboardHtml(subs = [], esc = defaultEsc) {
  const a = computeClassAnalytics(subs);
  if (!a.total) {
    return `<div class="class-dash-empty small muted">当前筛选范围内暂无提交记录。学生导入提交包或加载上方「教学示范案例」后，这里会自动生成班级学情统计看板。</div>`;
  }

  const maxBucket = Math.max(1, a.humanBuckets.high, a.humanBuckets.mid, a.humanBuckets.low);
  const barH = n => Math.max(6, Math.round((n / maxBucket) * 52));
  const pGraded = Math.round((a.graded / a.total) * 100);
  const pPending = Math.round((a.pending / a.total) * 100);
  const pReturned = Math.max(0, 100 - pGraded - pPending);

  return `
    <div class="class-dash" id="teacherClassDash">
      <div class="class-kpi-row">
        <div class="kpi-mini">
          <span class="small muted">提交总数 / 批改率</span>
          <b>${a.total} 份 <span class="small" style="font-weight:500;color:var(--ok)">(${a.gradedPct}% 已批)</span></b>
        </div>
        <div class="kpi-mini">
          <span class="small muted">平均字数 / 改稿版数</span>
          <b>${a.avgChars} 字 <span class="small muted">/ ${a.avgVersions} 版</span></b>
        </div>
        <div class="kpi-mini">
          <span class="small muted">福建题材绑定率</span>
          <b>${a.sourcePct}%</b>
        </div>
        <div class="kpi-mini">
          <span class="small muted">教师已填均分</span>
          <b>${a.avgScore == null ? '待批改' : a.avgScore + ' 分'}</b>
        </div>
      </div>

      <div class="class-chart-row">
        <div class="class-chart-card">
          <div class="small"><b>批改状态分布</b></div>
          <div class="contrib-bar" style="margin:10px 0 6px;height:12px">
            <div style="width:${pGraded}%;background:#2f6f5e" title="已批改 ${a.graded}"></div>
            <div style="width:${pPending}%;background:#c7a35a" title="待批改 ${a.pending}"></div>
            <div style="width:${pReturned}%;background:#b2432d" title="已退回 ${a.returned}"></div>
          </div>
          <div class="small muted">已批改 ${a.graded} · 待批改 ${a.pending}${a.returned ? ` · 已退回 ${a.returned}` : ''}</div>
        </div>

        <div class="class-chart-card">
          <div class="small"><b>原创占比区间（事实统计）</b></div>
          <svg viewBox="0 0 240 82" width="100%" height="78" role="img" aria-label="原创占比区间分布图">
            <line x1="12" y1="64" x2="228" y2="64" stroke="#d5ddd4" stroke-width="1"/>
            <rect x="28" y="${64 - barH(a.humanBuckets.high)}" width="36" height="${barH(a.humanBuckets.high)}" rx="3" fill="#0f302d"/>
            <text x="46" y="${59 - barH(a.humanBuckets.high)}" text-anchor="middle" font-size="10" font-weight="700" fill="#0f302d">${a.humanBuckets.high}</text>
            <text x="46" y="77" text-anchor="middle" font-size="9.5" fill="#44534f">90-100%</text>

            <rect x="102" y="${64 - barH(a.humanBuckets.mid)}" width="36" height="${barH(a.humanBuckets.mid)}" rx="3" fill="#c7a35a"/>
            <text x="120" y="${59 - barH(a.humanBuckets.mid)}" text-anchor="middle" font-size="10" font-weight="700" fill="#6b4714">${a.humanBuckets.mid}</text>
            <text x="120" y="77" text-anchor="middle" font-size="9.5" fill="#44534f">70-89%</text>

            <rect x="176" y="${64 - barH(a.humanBuckets.low)}" width="36" height="${barH(a.humanBuckets.low)}" rx="3" fill="#b2432d"/>
            <text x="194" y="${59 - barH(a.humanBuckets.low)}" text-anchor="middle" font-size="10" font-weight="700" fill="#b2432d">${a.humanBuckets.low}</text>
            <text x="194" y="77" text-anchor="middle" font-size="9.5" fill="#44534f">&lt;70%需复核</text>
          </svg>
        </div>

        <div class="class-chart-card">
          <div class="small"><b>热门实训题材</b></div>
          <div style="margin-top:6px">
            ${a.topTopics.map(t => {
              const pct = Math.max(12, Math.round((t.count / a.total) * 100));
              return `<div class="small" style="margin-bottom:5px">
                <div class="row-between"><span>${esc(t.name)}</span><span class="muted">${t.count} 份</span></div>
                <div style="height:5px;background:var(--paper-2);border-radius:999px;overflow:hidden;margin-top:2px">
                  <div style="width:${pct}%;height:100%;background:#0f302d"></div>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    </div>`;
}

/**
 * 导出班级成绩与过程统计表 CSV（带 BOM，Excel / WPS 直接打开不乱码）。
 */
export function buildClassCsv(subs = []) {
  const head = ['序号', '学生姓名', '班级', '作品名称', '题材', '正文字数', '修改版数', '镜头数', '原创统计%', 'AI直接采用%', '版本批注条数', '校验状态', '审阅状态', '教师评分', '教师评语', '提交时间'];
  const rows = [head];
  (Array.isArray(subs) ? subs : []).forEach((s, idx) => {
    const led = s.ledger || {};
    const annN = s.annotations && typeof s.annotations === 'object' ? Object.keys(s.annotations).length : 0;
    const status = s.returned ? '已退回重写' : (s.score == null ? '待批改' : '已批改');
    const integrity = s.integrity ? (s.integrityOk === false ? '校验异常' : '校验通过') : '本机提交';
    rows.push([
      idx + 1,
      s.author || '未署名',
      s.className || '',
      s.title || '未命名',
      s.topicName || (s.topic && s.topic.name) || '自选',
      s.chars || 0,
      Array.isArray(s.versions) ? s.versions.length : 0,
      Array.isArray(s.shots) ? s.shots.length : 0,
      led.humanPct == null ? 100 : led.humanPct,
      led.aiPct == null ? 0 : led.aiPct,
      annN,
      integrity,
      status,
      s.score == null ? '' : s.score,
      s.comment || '',
      fmtTime(s.at)
    ]);
  });
  return '\uFEFF' + rows.map(r => r.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
