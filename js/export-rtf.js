/**
 * export-rtf.js — 剧本导出为交作业格式（RTF，Word/WPS 直接打开）
 *
 * 为什么 RTF 而不是 docx：docx 是 zip+XML 要引依赖，RTF 是纯文本格式，
 * 一个 Blob 就能生成——零依赖是本项目的底线。Word/WPS 都原生打开。
 *
 * 首版映射三类（与生成提示词的格式约定一一对应，见 prompts.js）：
 *   场次行（第N场…）        → 大字加粗，前空一行
 *   对白行（角色名：台词）  → 角色名加粗，整行缩进
 *   其余（动作/叙述）       → 普通段落
 * 中文不在 RTF 的 ANSI 区，逐字符转 \uNNNN（UTF-16 码元），任何中文环境都不乱码。
 */

/** 单个 UTF-16 码元 → RTF \uN 转义（负数按 RTF 规范加 65536） */
function escChar(code) {
  const n = code > 32767 ? code - 65536 : code;
  return '\\u' + n + '?';
}

/** 普通文本 → RTF 安全串（ASCII 原样，特殊符号转义，非 ASCII 走 \u） */
function esc(text) {
  let out = '';
  for (const ch of String(text)) {
    const code = ch.codePointAt(0);
    if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
    else if (ch === '\n') out += '\\par ';
    else if (code < 128) out += ch;
    else out += escChar(code);
  }
  return out;
}

/** 行分类：场次行 / 对白行 / 普通行 */
function lineKind(line) {
  const t = line.trim();
  if (!t) return 'blank';
  if (/^第\s*\d+\s*[场集幕]/.test(t) || /^(内景|外景|日\/外|夜\/外|日\/内|夜\/内)/.test(t)) return 'scene';
  if (/^【人物】/.test(t)) return 'cast';
  // 对白：行首是短名字（中文/字母/数字/间隔号，不含标点空格）+ 全角冒号
  if (/^[\u4e00-\u9fa5A-Za-z0-9·]{1,10}：\s*\S/.test(t)) return 'line';
  return 'action';
}

/** 解析正文 → 有序的段落数组（首版三类 + 人物行） */
export function parseScriptBlocks(text) {
  const blocks = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const kind = lineKind(raw);
    if (kind === 'blank') continue;
    if (kind === 'line') {
      const m = raw.trim().match(/^([\u4e00-\u9fa5A-Za-z0-9·]{1,10})：\s*(.*)$/);
      blocks.push({ kind, who: m[1], text: m[2] });
    } else {
      blocks.push({ kind, text: raw.trim() });
    }
  }
  return blocks;
}

/** 剧本 → RTF 全文（A4、宋体正文、黑体场次标题） */
export function scriptToRtf(title, text) {
  const blocks = parseScriptBlocks(text);
  // 字体名直接用 \u 转义写（宋体 = \u23435?\u20334?，黑体 = \u40657?\u20334?），
  // 避免 GBK 十六进制手写出错
  const song = '\\u23435?\\u20307?';  // 宋体：宋 U+5B8B=23435，体 U+4F53=20307
  const hei = '\\u40657?\\u20307?';   // 黑体：黑 U+9ED1=40657
  const parts = [];
  parts.push(
    '{\\rtf1\\ansi\\ansicpg0\\deff0',
    '{\\fonttbl{\\f0\\fnil\\fcharset134 ' + song + ';}{\\f1\\fnil\\fcharset134 ' + hei + ';}}',
    '\\f0\\fs22'
  );
  // 标题：居中加粗大字（有标题才写）
  if (title) {
    parts.push('{\\pard\\qc\\f1\\b\\fs36 ' + esc(title) + '\\par}');
  }
  let prevKind = '';
  for (const b of blocks) {
    if (b.kind === 'scene') {
      // 场次标题：前空一行 + 加粗大字
      parts.push('{\\pard\\f1\\b\\fs30 ' + (prevKind ? '\\sb120 ' : '') + esc(b.text) + '\\par}');
    } else if (b.kind === 'cast') {
      parts.push('{\\pard\\b\\fs22 ' + esc(b.text) + '\\par}');
    } else if (b.kind === 'line') {
      // 对白：角色名加粗 + 整段缩进 720 twips（约 1.27cm）
      parts.push('{\\pard\\li720\\fs22 \\b ' + esc(b.who) + '：\\b0 ' + esc(b.text) + '\\par}');
    } else {
      parts.push('{\\pard\\fs22 ' + esc(b.text) + '\\par}');
    }
    prevKind = b.kind;
  }
  parts.push('}');
  return parts.join('\n');
}

/** 触发浏览器下载（文件名带剧本名与日期）
 *  opts.aigcNote（v3.4.2）：AIGC 合规声明段——按《人工智能生成合成内容标识办法》
 *  在导出物末尾附显式标识（AI 参与方式声明），交作业/交赛项时评审查得到。 */
export function downloadRtf(title, text, opts = {}) {
  const safe = String(title || '剧本').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || '剧本';
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  let body = scriptToRtf(title, text);
  if (opts.aigcNote) {
    const line = (s) => s.replace(/([{}\\])/g, '\\$1');
    body += `\n\\par\\pagebb\n\\par\\b\\fs22 AIGC 使用说明（依据《人工智能生成合成内容标识办法》）\\b0\\fs20\n`
      + `\\par ${line(opts.aigcNote)}`;
  }
  const blob = new Blob([body], { type: 'application/rtf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safe}-${stamp}.rtf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
