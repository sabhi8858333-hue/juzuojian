/**
 * 标准影视剧本交稿版导出：封面 + 题材考据与大纲 + 标准缩进剧本正文 + 分镜脚本附表 + 过程与 AI 声明附页。
 *
 * 两条通道：
 *   1. buildSubmissionDoc(script, cover) → Word 兼容 .doc（HTML + Office 命名空间，Word / WPS 直接打开）
 *   2. buildSubmissionPrintable(script, cover) → 独立打印页 HTML（新窗口打开，Ctrl+P 存 PDF）
 */

const COVER_FIELDS = [
  ['author', '作者'],
  ['studentId', '学号'],
  ['className', '班级'],
  ['advisor', '指导教师']
];

export const COVER_KEY = 'studio:cover';

export function loadCover() {
  try { return JSON.parse(localStorage.getItem(COVER_KEY) || '{}'); } catch { return {}; }
}

export function saveCover(cover) {
  try { localStorage.setItem(COVER_KEY, JSON.stringify(cover || {})); } catch { /* ignore */ }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function nl2p(text) {
  return String(text || '').split(/\n+/).map(s => s.trim()).filter(Boolean)
    .map(s => `<p>${esc(s)}</p>`).join('');
}

/** 场次行加粗、台词与动作分区缩进的标准影视剧本排版 */
function formatBody(script) {
  const eps = Array.isArray(script.episodes) ? script.episodes : [];
  if (!eps.length) return '<p>（暂无剧本正文）</p>';
  return eps.map((ep, i) => {
    const title = ep.title || '第' + (i + 1) + '场';
    const rows = String(ep.content || '').split(/\r?\n/).map(line => {
      const t = line.trim();
      if (!t) return '<div class="sp">&nbsp;</div>';
      if (/^【.*】$/.test(t)) return `<div class="slug">${esc(t)}</div>`;
      if (/^[（(].*[）)]$/.test(t)) return `<div class="note">${esc(t)}</div>`;
      if (/^场\s*\d+/.test(t)) return `<div class="slug">${esc(t)}</div>`;
      if (/^[^：:]{1,10}[：:]/.test(t)) return `<div class="line">${esc(t)}</div>`;
      return `<div class="action">${esc(t)}</div>`;
    }).join('');
    return `<div class="ep"><div class="ep-title">${esc(title)}</div>${rows}</div>`;
  }).join('\n');
}

function topicAndOutlineBlock(script) {
  const parts = [];
  const topic = script.topic || {};
  const sources = Array.isArray(topic.citedSources) && topic.citedSources.length
    ? topic.citedSources
    : (Array.isArray(topic.sources) ? topic.sources : []);
  if (topic.name || script.logline || script.outlineRaw) {
    parts.push('<h2>一、题材考据与故事大纲</h2>');
    if (topic.name) {
      parts.push(`<div class="doc"><p><b>所选题材：</b>${esc(topic.name)}${topic.one ? ' —— ' + esc(topic.one) : ''}</p>`);
      if (Array.isArray(topic.facts) && topic.facts.length) {
        parts.push(`<p><b>可核验事实：</b>${esc(topic.facts.join('；'))}</p>`);
      }
      if (sources.length) {
        parts.push(`<p><b>文化出处核对：</b>${esc(sources.join('、'))}</p>`);
      }
      parts.push('</div>');
    }
    if (script.logline) {
      parts.push(`<div class="doc"><p><b>一句话故事：</b>${esc(script.logline)}</p></div>`);
    }
    if (script.outlineRaw) {
      parts.push(`<h3>结构大纲</h3><div class="doc">${nl2p(script.outlineRaw)}</div>`);
    }
  }
  const d = script.docs || {};
  if (d.synopsis) parts.push(`<h2>故事梗概</h2><div class="doc">${nl2p(d.synopsis)}</div>`);
  if (d.bios) parts.push(`<h2>人物小传</h2><div class="doc">${nl2p(d.bios)}</div>`);
  if (d.statement) parts.push(`<h2>创作阐述</h2><div class="doc">${nl2p(d.statement)}</div>`);
  return parts.join('\n');
}

function shotsAppendixBlock(script) {
  const shots = Array.isArray(script.shots) ? script.shots : [];
  if (!shots.length) return '';
  const totalSec = shots.reduce((n, s) => n + (Number(s.seconds) || 0), 0);
  return `
    <div class="page-break"></div>
    <h2>附表一：分镜脚本表（共 ${shots.length} 镜 · 预计 ${totalSec} 秒）</h2>
    <table class="shot-tbl">
      <thead><tr><th>镜号</th><th>景别</th><th>运镜</th><th>画面与动作变化</th><th>时长</th><th>声音</th><th>场地 / 人物 / 道具</th></tr></thead>
      <tbody>
        ${shots.map(s => {
          const meta = [s.place && `场地:${s.place}`, s.role && `人物:${s.role}`, s.prop && `道具:${s.prop}`].filter(Boolean).join('；') || '—';
          return `<tr>
            <td style="text-align:center">${esc(s.no)}</td>
            <td style="text-align:center">${esc(s.size)}</td>
            <td style="text-align:center">${esc(s.camera)}</td>
            <td>${esc(s.picture)}</td>
            <td style="text-align:center">${esc(s.seconds)}s</td>
            <td>${esc(s.sound || '—')}</td>
            <td>${esc(meta)}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function processAppendixBlock(script, cover = {}) {
  const vers = Array.isArray(script.versions) ? script.versions : [];
  const latestDecision = vers.length ? vers[vers.length - 1].decision : '';
  return `
    <div style="margin-top:24pt;padding-top:10pt;border-top:1px solid #999;font-size:10.5pt;line-height:1.8">
      <b>附注：创作过程与人工智能辅助声明</b><br>
      · 作品版本记录：本稿在剧作间本地工作台共保存 ${vers.length || 1} 个过程版本${latestDecision ? `（最近修改决策：${esc(latestDecision.replace(/\r?\n/g, ' / '))}）` : ''}。<br>
      · 合规声明：本剧本核心构思、分场正文与文化出处核查由作者（${esc(cover.author || '本人')}）完成；AI 仅用于局部润色建议或分镜参考，不替代正文写作。
    </div>`;
}

function coverTable(script, cover = {}) {
  const topicName = script.topic && script.topic.name ? script.topic.name : '';
  const rows = [
    ['剧名', script.title || '未命名'],
    ['形式', script.type || '短片'],
    topicName ? ['题材来源', topicName] : null,
    ...COVER_FIELDS.map(([k, label]) => [label, cover[k] || ''])
  ].filter(r => r && r[1]);
  return `<table class="cover-table">${rows.map(r =>
    `<tr><td class="k">${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>`;
}

const BASE_STYLE = `
  body { font-family: 'SimSun', '宋体', serif; font-size: 12pt; line-height: 1.9; color: #000; margin: 0; }
  .cover { text-align: center; padding-top: 180px; }
  .cover h1 { font-size: 26pt; letter-spacing: 6px; margin: 0 0 8px; }
  .cover .kind { font-size: 13pt; color: #444; letter-spacing: 3px; }
  .cover-table { margin: 72px auto 0; border-collapse: collapse; min-width: 62%; }
  .cover-table td { border: none; padding: 7px 10px; font-size: 12.5pt; }
  .cover-table .k { text-align: right; width: 110px; color: #333; letter-spacing: 2px; }
  .cover-table td + td { border-bottom: 1px solid #999; min-width: 220px; text-align: center; }
  .page-break { page-break-before: always; }
  h2 { font-size: 15pt; text-align: center; letter-spacing: 3px; margin: 24pt 0 12pt; }
  h3 { font-size: 13pt; margin: 14pt 0 6pt; }
  .doc p { text-indent: 2em; margin: 0 0 6pt; }
  .ep-title { font-size: 13pt; text-align: center; letter-spacing: 2px; margin: 20pt 0 10pt; font-weight: bold; }
  .slug { font-weight: bold; margin: 10pt 0 6pt; }
  .line { margin: 3pt 0 3pt 3em; }
  .action { margin: 4pt 0; text-indent: 2em; }
  .note { margin: 4pt 0 4pt 3em; color: #333; font-size: 10.5pt; }
  .sp { height: 6pt; }
  .shot-tbl { width: 100%; border-collapse: collapse; font-size: 10pt; line-height: 1.5; margin-top: 8pt; }
  .shot-tbl th, .shot-tbl td { border: 1px solid #666; padding: 5pt 6pt; vertical-align: top; }
  .shot-tbl th { background: #f2f2f2; }
  @page { size: A4; margin: 2.5cm 2.2cm; }
`;

function buildHtml(script, cover = {}, printable = false) {
  const pre = topicAndOutlineBlock(script);
  const body = [
    `<div class="cover">
      <h1>${esc(script.title || '未命名')}</h1>
      <div class="kind">${esc(script.type || '短片')} · 标准影视剧本交稿版</div>
      ${coverTable(script, cover)}
    </div>
    <div class="page-break"></div>`,
    pre,
    pre ? '<div class="page-break"></div>' : '',
    `<h2>二、${esc(script.type || '短片')}剧本正文</h2>`,
    formatBody(script),
    shotsAppendixBlock(script),
    processAppendixBlock(script, cover)
  ].join('\n');

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8">
<title>${esc(script.title || '剧本交稿')}</title>
<style>${BASE_STYLE}${printable ? '.toolbar { position: fixed; top: 10px; right: 10px; } .toolbar button { font-size: 14px; padding: 8px 16px; cursor: pointer; } @media print { .toolbar { display: none; } }' : ''}</style>
</head>
<body>
${printable ? '<div class="toolbar"><button onclick="window.print()">打印 / 存为 PDF</button></div>' : ''}
${body}
</body>
</html>`;
}

export function buildSubmissionDoc(script, cover) {
  return buildHtml(script, cover, false);
}

export function buildSubmissionPrintable(script, cover) {
  return buildHtml(script, cover, true);
}

export const COVER_FIELD_DEFS = COVER_FIELDS;
