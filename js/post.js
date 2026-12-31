/**
 * 成片后期：字幕时间轴、调色卡、投奖提案。
 *
 * 三块都来自装进来的技能：
 *   字幕   ← video-talkcraft（字级时间轴）+ talking-head-recut（按时间轴排字幕）
 *   调色   ← xiazhouqi-photography + color-grading（先中性，再做 look）
 *   提案   ← case-study（概述 / 挑战 / 过程 / 方案 / 影响 / 反思）
 *
 * 全部是纯函数，不联网也能出结果。
 */
import { sceneHead } from './storyboard.js';
import { dominantEmotion } from './lexicon.js';

/* ---------------- 字幕 ---------------- */

export function srtTime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(ss)},${p(ms, 3)}`;
}

/**
 * 把一句台词切成适合上屏的短句。
 * 中文一行 14–16 字（竖屏 10–12 字），先按标点切，再按长度合并。
 */
export function splitCaption(text, maxChars = 14) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return [];
  const parts = t.match(/[^，。！？；：、,.!?;:…—]+[，。！？；：、,.!?;:…—]*/g) || [t];

  const out = [];
  let buf = '';
  for (const raw of parts) {
    const p = raw.trim();
    if (!p) continue;
    if (p.length > maxChars) {
      if (buf) { out.push(buf); buf = ''; }
      let rest = p;
      while (rest.length > maxChars) {
        out.push(rest.slice(0, maxChars));
        rest = rest.slice(maxChars);
      }
      if (rest) buf = rest;
      continue;
    }
    if (buf && (buf + p).length > maxChars) { out.push(buf); buf = p; }
    else buf += p;
  }
  if (buf) out.push(buf);
  return out.filter(Boolean);
}

/**
 * 生成字幕时间轴。
 * @param {Array} shots 分镜
 * @param {object} opts
 *   mode: 'dialogue' 只做台词 | 'voiceover' 整段当旁白
 *   wps: 字/秒
 *   maxChars: 单行字数
 * @returns {{cues:Array, total:number, chars:number}}
 */
export function buildSrtCues(shots, opts = {}) {
  const mode = opts.mode === 'voiceover' ? 'voiceover' : 'dialogue';
  const wps = Math.max(2, Number(opts.wps) || 4.5);
  const maxChars = Math.max(8, Number(opts.maxChars) || (mode === 'voiceover' ? 16 : 14));
  const list = Array.isArray(shots) ? shots.filter(Boolean) : [];

  const cues = [];
  let cursor = 0;
  for (const s of list) {
    const dur = Math.max(0.5, Number(s.dur) || 1);
    const text = mode === 'voiceover'
      ? String(s.visual || '').trim()
      : String(s.line || '').trim();
    if (!text) { cursor += dur; continue; }

    const chunks = splitCaption(text, maxChars);
    if (!chunks.length) { cursor += dur; continue; }

    // 按字数分配这一镜的时长，但每块至少 1 秒；不够分就均分
    const weights = chunks.map(c => Math.max(2, c.length));
    const sum = weights.reduce((a, b) => a + b, 0);
    let mins = chunks.length * 1.0;
    let lengths;
    if (mins > dur) {
      lengths = chunks.map(() => dur / chunks.length);
    } else {
      const extra = dur - mins;
      lengths = weights.map(w => 1.0 + extra * (w / sum));
    }

    let t = cursor;
    chunks.forEach((text2, i) => {
      const d = lengths[i];
      cues.push({
        index: cues.length + 1,
        start: t,
        end: t + d,
        text: text2,
        scene: s.scene || '',
        shot: s.no
      });
      t += d;
    });
    cursor += dur;
  }

  // 兜底：保证每条都有正时长、且不压到下一条；实在挤不下的并回上一条
  const clean = [];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const next = cues[i + 1];
    const hardEnd = next ? next.start : Infinity;
    if (c.end > hardEnd) c.end = hardEnd;
    if (c.end - c.start < 0.5) c.end = Math.min(hardEnd, c.start + 0.5);
    if (c.end - c.start < 0.05) {
      if (clean.length) clean[clean.length - 1].text += c.text;
      continue;
    }
    clean.push(c);
  }
  clean.forEach((c, i) => { c.index = i + 1; });
  cues.length = 0;
  cues.push(...clean);

  return {
    cues,
    total: cursor,
    chars: cues.reduce((n, c) => n + c.text.replace(/\s/g, '').length, 0),
    mode
  };
}

export function cuesToSrt(cues) {
  return (cues || []).map((c, i) => [
    i + 1,
    `${srtTime(c.start)} --> ${srtTime(c.end)}`,
    c.text,
    ''
  ].join('\n')).join('\n');
}

/** 口播稿体检：一句一个信息点，13 句约 95 秒 */
export function lintVoiceover(text, wps = 4.5) {
  const sentences = String(text || '').split(/[。！？!?；;\n]+/).map(s => s.trim()).filter(Boolean);
  const chars = String(text || '').replace(/\s/g, '').length;
  const est = chars / Math.max(2, wps);
  const issues = [];
  sentences.forEach((s, i) => {
    if (s.length > 42) issues.push({ i, msg: `第 ${i + 1} 句 ${s.length} 字，一口气说不完`, fix: '拆成两句，一句一个信息点' });
    if (/^\d{4,}$/.test(s)) issues.push({ i, msg: `第 ${i + 1} 句是纯数字`, fix: '数字写成汉字，配音和字幕才对得上' });
  });
  return { sentences: sentences.length, chars, est, issues };
}

/* ---------------- 调色 ---------------- */

const TIME_WORDS = [
  { re: /夜|深夜|凌晨|半夜/, label: '夜', temp: 4700 },
  { re: /黄昏|傍晚|日落|夕阳/, label: '黄昏', temp: 3800 },
  { re: /清晨|早晨|日出|早上/, label: '清晨', temp: 6200 },
  { re: /阴|雨|雾|雪/, label: '阴雨', temp: 5200 },
  { re: /日|白天|中午|下午/, label: '日', temp: 5600 }
];

function detectTime(head, body) {
  const t = String(head || '') + ' ' + String(body || '').slice(0, 120);
  for (const w of TIME_WORDS) if (w.re.test(t)) return w;
  return { label: '日', temp: 5600 };
}

/**
 * 按场给一张调色卡。
 * 顺序照 color-grading：先中性（白平衡/曝光），再做对比与饱和，最后分离色调。
 */
export function gradeScene(scene) {
  const emo = dominantEmotion(scene.body);
  const time = detectTime(scene.head, scene.body);
  const negative = ['压抑', '悲伤', '愤怒', '恐惧', '绝望', '孤独', '屈辱', '羞耻', '厌恶', '焦虑'].includes(emo.core);
  const positive = ['喜悦', '希望', '信任', '释然', '渴望'].includes(emo.core);

  let contrast = 1.0;
  let saturation = 1.0;
  let highlights = -0.04;
  let shadows = 0.02;
  let tint = 0;
  let splitShadow = '中性';
  let splitHigh = '中性';
  let look = '不做风格，保持中性';

  if (negative) {
    contrast = 1.12;
    saturation = 0.88;
    highlights = -0.12;
    shadows = -0.18;
    splitShadow = '青蓝 210°';
    splitHigh = '保留原色';
    look = '冷调压暗：阴影往下沉，高光不抢';
  } else if (positive) {
    contrast = 0.96;
    saturation = 1.06;
    highlights = 0.06;
    shadows = 0.08;
    splitShadow = '暖褐 35°';
    splitHigh = '暖黄 45°';
    look = '暖调提亮：让皮肤和光有温度';
  } else if (emo.core === '悬疑') {
    contrast = 1.18;
    saturation = 0.82;
    highlights = -0.1;
    shadows = -0.22;
    splitShadow = '青绿 180°';
    splitHigh = '微暖 30°';
    look = '青橙分离：暗部偏青，皮肤留一点暖';
  }

  // 夜戏不要靠降曝光变黑，靠压阴影；日戏不要靠拉高曝光的"白"
  if (time.label === '夜') { shadows -= 0.06; saturation -= 0.04; }
  if (time.label === '黄昏') { splitHigh = '暖橙 30°'; }
  if (time.label === '阴雨') { saturation -= 0.06; contrast += 0.04; }

  return {
    no: scene.no,
    title: scene.head || `场${scene.no}`,
    time: time.label,
    mood: emo.core,
    temp: time.temp,
    tint,
    contrast: Number(contrast.toFixed(2)),
    highlights: Number(highlights.toFixed(2)),
    shadows: Number(shadows.toFixed(2)),
    saturation: Number(saturation.toFixed(2)),
    splitShadow,
    splitHigh,
    grain: negative ? 10 : 6,
    look
  };
}

/** 把剧本按场切开（供调色和精读共用） */
export function splitScenes(text) {
  const t = String(text || '').trim();
  if (!t) return [];
  const lines = t.split(/\r?\n/);
  const out = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const sh = sceneHead(line);
    if (sh) {
      cur = { no: sh.no || out.length + 1, head: sh.rest || '', body: '' };
      out.push(cur);
      continue;
    }
    if (!cur) { cur = { no: 1, head: '', body: '' }; out.push(cur); }
    cur.body += (cur.body ? '\n' : '') + line;
  }
  return out;
}

export function gradePlan(text) {
  const scenes = splitScenes(text);
  return scenes.map(gradeScene);
}

export function gradePlanText(rows) {
  const head = '场次\t时间\t基调\t色温\t对比\t高光\t阴影\t饱和\t阴影色调\t高光色调\t颗粒\t说明';
  const body = (rows || []).map(r => [
    `场${r.no}`, r.time, r.mood, `${r.temp}K`, `${r.contrast}`, `${r.highlights}`,
    `${r.shadows}`, `${r.saturation}`, r.splitShadow, r.splitHigh, r.grain, r.look
  ].join('\t'));
  return [head, ...body].join('\n');
}

/* ---------------- 投奖提案 ---------------- */

function cleanOneLine(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

/**
 * 按 case-study 的六段式，把剧本字段和批注结果拼成一份能交的提案。
 * 不调用模型：宁可写得朴素，也不要编造没拍的东西。
 */
export function buildPitch(script = {}, annotation = null) {
  const title = script.title || '未命名';
  const logline = cleanOneLine(script.logline) || '（还没写一句话故事）';
  const chars = cleanOneLine(script.characters) || '（还没写人物）';
  const conflict = cleanOneLine(script.conflict) || '（还没写核心冲突）';
  const style = cleanOneLine(script.style) || '写实克制';
  const eps = (script.episodes || []).filter(e => String(e.content || '').trim());
  const outline = (script.outline || []).map((o, i) => `${i + 1}. ${o.title || ''}${o.hook ? '：' + o.hook : ''}`);

  const lines = [];
  lines.push(`《${title}》创作提案`);
  lines.push('');
  lines.push('一、一句话');
  lines.push(logline);
  lines.push('');
  lines.push('二、故事');
  if (outline.length) {
    lines.push(`全片 ${eps.length || outline.length} 场，结构如下：`);
    lines.push(...outline);
  } else {
    lines.push(`已完成 ${eps.length} 场。${conflict}`);
  }
  lines.push('');
  lines.push('三、人物');
  lines.push(chars);
  lines.push('');
  lines.push('四、为什么拍这个');
  lines.push(`这是一个关于「${conflict || logline}」的故事。它值得被拍，不是因为它大，而是因为它具体——`);
  lines.push('具体到一个动作、一件东西、一句没说完的话。学生团队能拍，但拍出来不寒酸。');
  lines.push('');
  lines.push('五、怎么拍');
  lines.push(`风格：${style}。`);
  lines.push('场景控制在 3 个以内，优先选借得到的实景；用声音代替拍不到的画面；');
  lines.push('对白能删三分之一，剩下的用动作说。');
  lines.push('');
  lines.push('六、它能留下什么');
  if (annotation && annotation.summary) {
    lines.push(annotation.summary);
  } else {
    lines.push('结尾不解释、不升华，停在一个动作上。观众走出放映厅时，记住的是一个画面，不是一句道理。');
  }
  lines.push('');
  lines.push('七、我的位置');
  lines.push('编剧 / 导演：本人。摄影、录音、美术按 5 人团队配置，分工表见拍摄包。');
  lines.push('');
  lines.push(`导出于：${new Date().toLocaleString('zh-CN', { hour12: false })}`);
  lines.push('（本提案由剧作间根据剧本字段自动整理，事实部分未做虚构）');
  return lines.join('\n');
}
