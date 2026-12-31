/**
 * 版本红绿 Diff 与过程演化 SVG 可视化（离线零依赖）。
 *
 * 供创作工坊「写与改」和教师端审阅使用：
 *   - diffLines / renderDiffHtml：行级增删对比，直观看到学生改了哪几行
 *   - renderProcessSvg：纯 SVG 写作字数演化曲线（无第三方图表库）
 *   - renderContributionBarHtml：人机贡献比例条（注明只作事实统计）
 */

function defaultEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 经典 LCS 行级对比；超过 400 行自动退回简单集合对照防卡顿。
 */
export function diffLines(oldText = '', newText = '') {
  const a = String(oldText || '').split(/\r?\n/);
  const b = String(newText || '').split(/\r?\n/);
  if (a.length === 1 && a[0] === '') a.length = 0;
  if (b.length === 1 && b[0] === '') b.length = 0;

  const ops = [];
  if (a.length > 400 || b.length > 400) {
    const bSet = new Set(b);
    const aSet = new Set(a);
    for (const line of a) ops.push({ type: bSet.has(line) ? 'same' : 'del', text: line });
    for (const line of b) if (!aSet.has(line)) ops.push({ type: 'add', text: line });
  } else {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        ops.push({ type: 'same', text: a[i] });
        i++; j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: 'del', text: a[i] });
        i++;
      } else {
        ops.push({ type: 'add', text: b[j] });
        j++;
      }
    }
    while (i < m) ops.push({ type: 'del', text: a[i++] });
    while (j < n) ops.push({ type: 'add', text: b[j++] });
  }

  let added = 0, removed = 0, unchanged = 0;
  for (const op of ops) {
    if (op.type === 'add') added++;
    else if (op.type === 'del') removed++;
    else unchanged++;
  }
  return { ops, added, removed, unchanged };
}

/**
 * 渲染行级红绿差异 HTML。
 */
export function renderDiffHtml(oldText = '', newText = '', escFn = defaultEsc) {
  const { ops, added, removed, unchanged } = diffLines(oldText, newText);
  if (!ops.length) {
    return '<div class="diff-box"><div class="small muted" style="padding:12px">两个版本都还没有正文内容。</div></div>';
  }
  const rows = ops.map(op => {
    const cls = op.type === 'add' ? 'is-add' : (op.type === 'del' ? 'is-del' : 'is-same');
    const mark = op.type === 'add' ? '+' : (op.type === 'del' ? '−' : ' ');
    return `<div class="diff-line ${cls}"><span class="diff-mark">${mark}</span><span class="diff-text">${escFn(op.text || ' ')}</span></div>`;
  }).join('');
  return `
    <div class="diff-box">
      <div class="diff-head">
        <span class="diff-stat-add">+${added} 行新增</span>
        <span class="diff-stat-del">−${removed} 行删改</span>
        <span class="small muted">未变 ${unchanged} 行</span>
      </div>
      <div class="diff-body">${rows}</div>
    </div>`;
}

/**
 * 纯 SVG 写作字数演化折线图（优先用 trace，不足时用 versions 补齐）。
 */
export function renderProcessSvg(trace = [], versions = []) {
  const pts = (Array.isArray(trace) && trace.length >= 2 ? trace : (Array.isArray(versions) ? versions : []))
    .map((r, i) => ({
      at: Number(r.at) || i,
      chars: Math.max(0, Number(r.chars) || 0)
    }));

  if (pts.length < 2) {
    const single = pts.length === 1 ? `当前仅有 1 个记录点（${pts[0].chars} 字），继续保存修改后会形成演化曲线。` : '暂无过程曲线记录。';
    return `<div class="svg-chart-wrap"><div class="small muted" style="padding:12px">${single}</div></div>`;
  }

  const W = 560, H = 150, padL = 42, padR = 20, padT = 18, padB = 28;
  const maxC = Math.max(10, ...pts.map(p => p.chars));
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const coords = pts.map((p, idx) => {
    const x = padL + (pts.length === 1 ? plotW / 2 : (idx / (pts.length - 1)) * plotW);
    const y = padT + plotH - (p.chars / maxC) * plotH;
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, chars: p.chars };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x},${padT + plotH} L${coords[0].x},${padT + plotH} Z`;

  return `
    <div class="svg-chart-wrap">
      <div class="small muted" style="margin-bottom:4px">写作字数演化曲线（共 ${pts.length} 个过程节点 · 最高 ${maxC} 字）</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="140" role="img" aria-label="写作字数演化折线图">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="#c7a35a" stroke-opacity=".5" stroke-width="1"/>
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="#c7a35a" stroke-opacity=".7" stroke-width="1.2"/>
        <line x1="${padL}" y1="${padT + plotH / 2}" x2="${W - padR}" y2="${padT + plotH / 2}" stroke="#d5ddd4" stroke-dasharray="3 3" stroke-width="1"/>
        <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" font-size="10" fill="#74827d">${maxC}</text>
        <text x="${padL - 6}" y="${padT + plotH + 3}" text-anchor="end" font-size="10" fill="#74827d">0</text>
        <path d="${areaPath}" fill="#0f302d" fill-opacity=".08"/>
        <path d="${linePath}" fill="none" stroke="#0f302d" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        ${coords.map((c, idx) => `
          <circle cx="${c.x}" cy="${c.y}" r="${idx === coords.length - 1 ? 4.4 : 3.4}" fill="#b2432d" stroke="#fff" stroke-width="1.3">
            <title>节点 ${idx + 1}：${c.chars} 字</title>
          </circle>
          <text x="${c.x}" y="${Math.max(12, c.y - 7)}" text-anchor="${idx === 0 ? 'start' : (idx === coords.length - 1 ? 'end' : 'middle')}" font-size="9.5" font-weight="600" fill="#15211f">${c.chars}</text>`).join('')}
        <text x="${coords[0].x}" y="${H - 8}" text-anchor="start" font-size="10" fill="#44534f">初稿 ${coords[0].chars} 字</text>
        <text x="${coords[coords.length - 1].x}" y="${H - 8}" text-anchor="end" font-size="10" fill="#8e3d2b">终稿 ${coords[coords.length - 1].chars} 字</text>
      </svg>
    </div>`;
}

/**
 * 纯 HTML/CSS 人机贡献比例条。
 */
export function renderContributionBarHtml(ledger = {}) {
  const humanPct = ledger && ledger.humanPct != null ? Math.max(0, Math.min(100, Number(ledger.humanPct))) : 100;
  const aiPct = ledger && ledger.aiPct != null ? Math.max(0, Math.min(100, Number(ledger.aiPct))) : 0;
  return `
    <div class="contrib-wrap">
      <div class="row-between small" style="margin-bottom:4px">
        <span>学生独立完成 <b>${humanPct}%</b></span>
        <span>AI 直接采用 <b>${aiPct}%</b></span>
      </div>
      <div class="contrib-bar" aria-label="人机贡献比例">
        <div class="contrib-human" style="width:${humanPct}%"></div>
        <div class="contrib-ai" style="width:${aiPct}%"></div>
      </div>
      <div class="small muted" style="margin-top:4px">说明：仅作工具过程事实统计，不作原创性判定；分数由教师填写。</div>
    </div>`;
}
