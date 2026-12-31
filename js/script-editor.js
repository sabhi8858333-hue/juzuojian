/**
 * 标准影视剧本格式编辑助手、场次排序与标准排版预览（零依赖）。
 */
import { offlinePolish } from './offline.js';

const SNIPPETS = {
  scene: '【内景 · 填写具体地点 · 夜】\n',
  dialogue: '人物名：（动作或神态）在这里写台词\n',
  action: '（在这里写镜头拍得到的动作与器物变化，不写心理活动）\n',
  transition: '【切至】\n'
};

/**
 * 在文本框当前光标处插入标准剧本片段并同步触发 input 事件。
 */
export function insertScriptSnippet(textarea, kind) {
  if (!textarea) return '';
  const snippet = SNIPPETS[kind] || '';
  if (!snippet) return textarea.value;
  const val = String(textarea.value || '');
  const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : val.length;
  const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : val.length;
  const prefix = start > 0 && val[start - 1] !== '\n' ? '\n' : '';
  const nextVal = val.slice(0, start) + prefix + snippet + val.slice(end);
  textarea.value = nextVal;
  const pos = start + prefix.length + snippet.length;
  try {
    textarea.focus();
    textarea.setSelectionRange(pos, pos);
  } catch { /* ignore headless/non-focused */ }
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  return nextVal;
}

/**
 * 无损规范剧本格式（半角冒号转全角、清行尾空白、合并多余空行，不改作者用词）。
 */
export function formatEpisodeText(raw) {
  const s = String(raw || '');
  if (!s.trim()) return '';
  // 先把开头的 [地点·时间] 统一成 【地点·时间】
  const bracketFixed = s.split(/\r?\n/).map(line => {
    const t = line.trimEnd();
    const m = t.match(/^\s*\[([^\]]{2,30})\]\s*$/);
    if (m) return `【${m[1].trim()}】`;
    return t;
  }).join('\n');
  return offlinePolish(bracketFixed, ['修语病'], '轻');
}

/**
 * 移动场次位置（供拖拽排序和上下移动按钮共用）。
 */
export function moveEpisode(episodes, fromIndex, toIndex) {
  const arr = Array.isArray(episodes) ? episodes.slice() : [];
  const from = Number(fromIndex);
  const to = Number(toIndex);
  if (from < 0 || from >= arr.length || to < 0 || to >= arr.length || from === to) return arr;
  const [moved] = arr.splice(from, 1);
  arr.splice(to, 0, moved);
  return arr;
}

function defaultEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 生成标准影视剧本排版预览 HTML（场次居中加粗、动作首行缩进、人物对白缩进对齐）。
 */
export function renderStandardScriptPreviewHtml(script = {}, esc = defaultEsc) {
  const eps = Array.isArray(script.episodes) ? script.episodes : [];
  const topic = script.topic || {};
  const sources = Array.isArray(topic.citedSources) && topic.citedSources.length
    ? topic.citedSources
    : (Array.isArray(topic.sources) ? topic.sources : []);

  const epHtml = eps.length ? eps.map((ep, idx) => {
    const title = ep.title || `第 ${idx + 1} 场`;
    const lines = String(ep.content || '').split(/\r?\n/);
    const rows = lines.map(raw => {
      const t = raw.trim();
      if (!t) return '<div class="sp-gap"></div>';
      if (/^【.*】$/.test(t) || /^场\s*\d+/.test(t)) {
        return `<div class="sp-slug">${esc(t)}</div>`;
      }
      if (/^[（(].*[）)]$/.test(t)) {
        return `<div class="sp-paren">${esc(t)}</div>`;
      }
      const dlg = t.match(/^([^：:（）()]{1,10})(\s*[（(][^）)]{1,24}[）)])?\s*[：:]\s*(.+)$/);
      if (dlg) {
        return `<div class="sp-dlg"><span class="sp-role">${esc(dlg[1].trim())}</span>${dlg[2] ? `<span class="sp-tone">${esc(dlg[2].trim())}</span>` : ''}：<span class="sp-words">${esc(dlg[3])}</span></div>`;
      }
      return `<div class="sp-action">${esc(t)}</div>`;
    }).join('');
    return `<section class="sp-ep"><h4 class="sp-ep-title">${esc(title)}</h4>${rows}</section>`;
  }).join('') : '<div class="small muted" style="text-align:center;padding:20px">还没有场次正文。</div>';

  return `
    <div class="std-script-preview">
      <div class="sp-header">
        <div class="sp-title">《${esc(script.title || '未命名剧本')}》</div>
        <div class="sp-meta">${esc(script.type || '短片剧本')}${topic.name ? ` · 题材：${esc(topic.name)}` : ''}${sources.length ? ` · 出处：${esc(sources.join('、'))}` : ''}</div>
        ${script.logline ? `<div class="sp-logline"><b>一句话故事：</b>${esc(script.logline)}</div>` : ''}
      </div>
      <div class="sp-body">${epHtml}</div>
    </div>`;
}
