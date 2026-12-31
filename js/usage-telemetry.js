/**
 * 本机匿名使用统计与教学试用问卷汇总（纯本地存储，零联网上报）。
 *
 * 纪律：
 *   - 只记录功能触发次数与活跃日期，绝不记录剧本内容、提示词或个人身份；
 *   - 所有统计与问卷均来自这台浏览器的真实操作和手工填写，不生成估算值。
 */
import { all as dbAll } from './db.js';

const TELEMETRY_KEY = 'studio:telemetry:v1';

export const TRIAL_MODULES_V54 = [
  '学习素材·福建题材',
  '剧作结构与文化雷达',
  '写与改·版本留痕',
  'AI 润色对照',
  '镜头表与拍摄清单',
  '作品集与展映海报',
  '教师端过程审阅与Diff',
  'AI 使用声明'
];

function todayStr() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function readRaw() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = JSON.parse(localStorage.getItem(TELEMETRY_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch { /* ignore */ }
  return {
    firstSeenAt: Date.now(),
    lastSeenAt: Date.now(),
    sessions: 0,
    activeDays: [],
    events: {}
  };
}

function writeRaw(data) {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(data));
    return true;
  } catch { return false; }
}

/** 启动时记录一次匿名会话与活跃日期 */
export function trackSession() {
  const d = readRaw();
  if (!d) return;
  const day = todayStr();
  d.sessions = (Number(d.sessions) || 0) + 1;
  d.lastSeenAt = Date.now();
  if (!d.firstSeenAt) d.firstSeenAt = d.lastSeenAt;
  const days = Array.isArray(d.activeDays) ? d.activeDays : [];
  if (!days.includes(day)) days.push(day);
  d.activeDays = days.slice(-120);
  writeRaw(d);
}

/** 记录一次关键功能触发 */
export function trackEvent(name) {
  if (!name) return;
  const d = readRaw();
  if (!d) return;
  d.lastSeenAt = Date.now();
  const day = todayStr();
  const days = Array.isArray(d.activeDays) ? d.activeDays : [];
  if (!days.includes(day)) d.activeDays = [...days, day].slice(-120);
  d.events = d.events && typeof d.events === 'object' ? d.events : {};
  d.events[name] = (Number(d.events[name]) || 0) + 1;
  writeRaw(d);
}

/** 读取匿名统计快照 */
export function getTelemetry() {
  const d = readRaw() || { firstSeenAt: Date.now(), lastSeenAt: Date.now(), sessions: 0, activeDays: [], events: {} };
  const events = d.events && typeof d.events === 'object' ? d.events : {};
  const totalActions = Object.entries(events)
    .filter(([k]) => !k.startsWith('page:'))
    .reduce((sum, [, v]) => sum + (Number(v) || 0), 0);
  return {
    firstSeenAt: d.firstSeenAt || Date.now(),
    lastSeenAt: d.lastSeenAt || Date.now(),
    sessions: Number(d.sessions) || 0,
    activeDays: Array.isArray(d.activeDays) ? d.activeDays : [],
    events,
    totalActions
  };
}

export function resetTelemetry() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(TELEMETRY_KEY);
  } catch { /* ignore */ }
}

/** 读取本机 IndexedDB meta 表中保存的全部试用问卷 */
export async function collectTrialRecords() {
  try {
    const rows = await dbAll('meta');
    return (rows || [])
      .filter(r => String(r.id || '').startsWith('trial-feedback:'))
      .map(r => r.value || r)
      .filter(v => v && typeof v === 'object')
      .sort((a, b) => (Number(b.submittedAt) || 0) - (Number(a.submittedAt) || 0));
  } catch {
    return [];
  }
}

function fmtTime(ts) {
  if (!ts) return '—';
  try { return new Date(Number(ts)).toLocaleString('zh-CN', { hour12: false }); } catch { return String(ts); }
}

/** 导出全部本机试用问卷为带 BOM 的 CSV */
export function buildTrialCsv(records = []) {
  const head = ['提交时间', '使用时长', '完成作业份数', '时间节省', '最有价值模块', '满意度(1-10)', '推荐意愿(0-10)', '遇到的问题', '开放建议', '提交者'];
  const rows = [head];
  for (const r of (Array.isArray(records) ? records : [])) {
    rows.push([
      fmtTime(r.submittedAt),
      r.duration || '',
      r.tasks ?? 0,
      r.timeSaved || '',
      Array.isArray(r.modules) ? r.modules.join('、') : (r.modules || ''),
      r.satisfaction ?? '',
      r.nps ?? '',
      r.issue || '',
      r.suggest || '',
      r.name || '匿名'
    ]);
  }
  return '\uFEFF' + rows.map(line => line.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

const EVENT_LABELS = {
  topic_pick: '选用福建题材建剧本',
  radar_check: '剧作结构与文化防错核查',
  script_save: '保存剧本版本与过程快照',
  format_clean: '标准剧本格式一键规整',
  script_preview: '标准剧本排版预览',
  polish_ai: '在线模型润色建议',
  polish_offline: '离线规则润色建议',
  shots_ai: '在线模型拆镜头',
  shots_offline: '离线规则拆镜头',
  shots_lint: '分镜客观体检',
  export_word: '导出标准剧本 Word (.doc)',
  export_pack: '导出创作包 / 提交包',
  teacher_review: '教师端批改与版本批注',
  teacher_import: '教师端批量导入提交包',
  teacher_csv: '导出班级成绩统计 CSV'
};

/**
 * 生成本机真实运行与试用统计证据报告（Markdown）。
 */
export function buildUsageEvidenceMarkdown(telemetry, records = [], runtime = {}) {
  const t = telemetry || getTelemetry();
  const recs = Array.isArray(records) ? records : [];
  const satAvg = recs.length
    ? (recs.reduce((s, r) => s + (Number(r.satisfaction) || 0), 0) / recs.length).toFixed(1)
    : null;
  const npsAvg = recs.length
    ? (recs.reduce((s, r) => s + (Number(r.nps) || 0), 0) / recs.length).toFixed(1)
    : null;

  const modCounts = {};
  recs.forEach(r => {
    (Array.isArray(r.modules) ? r.modules : []).forEach(m => { modCounts[m] = (modCounts[m] || 0) + 1; });
  });
  const topMods = Object.entries(modCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const lines = [
    '# 剧作间 · 本机真实运行与试用统计报告',
    '',
    `- 导出时间：${fmtTime(Date.now())}`,
    '> 说明：本报告仅汇总当前设备浏览器自动记录的匿名功能使用计数与手工填写的试用问卷，全程不联网上报、不含剧本正文、不估算或编造任何未发生的数据。',
    '',
    '## 一、本机匿名运行统计',
    '',
    `- 首次打开时间：${fmtTime(t.firstSeenAt)}`,
    `- 累计活跃天数：${(t.activeDays || []).length} 天（${(t.activeDays || []).slice(-7).join('、') || '今日'}）`,
    `- 累计打开会话：${t.sessions || 0} 次`,
    `- 核心功能触发总计：${t.totalActions || 0} 次`,
    `- 当前本机存量：剧本 ${runtime.scriptCount ?? 0} 部 · 提交记录 ${runtime.subCount ?? 0} 份`,
    ''
  ];

  const actionRows = Object.entries(t.events || {})
    .filter(([k]) => !k.startsWith('page:'))
    .sort((a, b) => (Number(b[1]) || 0) - (Number(a[1]) || 0));

  if (actionRows.length) {
    lines.push('| 功能动作 | 触发次数 |');
    lines.push('|---|---|');
    actionRows.forEach(([k, n]) => {
      lines.push(`| ${EVENT_LABELS[k] || k} | ${n} 次 |`);
    });
    lines.push('');
  }

  lines.push('## 二、本机收集的教学试用问卷汇总');
  lines.push('');
  if (!recs.length) {
    lines.push('- 当前设备尚未填写试用问卷（可在「意见反馈」或「设置」页邀请试用师生填写后重新导出）。');
  } else {
    lines.push(`- 已收集问卷份数：**${recs.length} 份**`);
    lines.push(`- 满意度均分（1–10 分）：**${satAvg} 分**`);
    lines.push(`- 推荐意愿均分（0–10 分）：**${npsAvg} 分**`);
    if (topMods.length) {
      lines.push(`- 获选最多的有价值模块：${topMods.map(([m, c]) => `${m}（${c} 票）`).join('、')}`);
    }
    lines.push('');
    lines.push('| # | 提交者 | 使用时长 | 完成作业数 | 时间节省 | 满意度 | 推荐意愿 | 开放建议 / 问题 |');
    lines.push('|---|---|---|---|---|---|---|---|');
    recs.forEach((r, idx) => {
      const note = [r.issue, r.suggest].filter(Boolean).join('；').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ') || '—';
      lines.push(`| ${idx + 1} | ${r.name || '匿名'} | ${r.duration || '—'} | ${r.tasks ?? 0} | ${r.timeSaved || '—'} | ${r.satisfaction ?? '—'} | ${r.nps ?? '—'} | ${note} |`);
    });
  }
  lines.push('');
  return lines.join('\n');
}
