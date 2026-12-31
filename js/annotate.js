/**
 * 四层精读批注。
 *
 * 方法来自 close-reading-annotator（BestBeastHunter，v3.18.0）的四层结构，
 * 这里按剧本的粒度（一场而不是一段）压缩成四层 + 一条全局判断：
 *
 *   1 结构层：叙事功能（D01）、节奏（D05）、这一场真正的任务
 *   2 情绪层：情绪基调（D04 核心词 / 极性 / 强度 1–10）
 *   3 视角层：叙述视角（D07）、信息控制（D06）——观众知道的比角色多还是少
 *   4 跨场层：伏笔链（伏笔-回收 / 呼应 / 对比），埋了没回收的会标出来
 *
 * 没有 Key 也能用：本地版只做结构统计（场次、对白密度、情绪词、人称、
 * 重复物象），语义判断一律不编——宁可说"离线只能测结构"，
 * 也不要假装读懂了。
 */
import { sceneHead } from './storyboard.js';
import { dominantEmotion, repeatObjects, EMO_POLARITY } from './lexicon.js';
import { neutralizeAnnotation, reviewMarkdown, REVIEW_NOTICE } from './annotation-review.js';

export const FUNCTIONS = ['背景铺垫', '激励事件', '上升行动', '转折', '高潮', '下降行动', '结局', '过渡', '复合功能', '无法判断'];

export const EMOTION_CORES = [
  '平静', '压抑', '焦虑', '悲伤', '愤怒', '恐惧', '喜悦', '希望', '绝望', '孤独',
  '信任', '屈辱', '嫉妒', '复仇', '悬疑', '释然', '羞耻', '惊讶', '渴望', '厌恶'
];

export const POV_TYPES = ['第一人称', '第二人称', '第三人称有限', '第三人称全知', '多视角', '不可靠叙述者', '客观叙事'];

export const INFO_TYPES = ['揭示', '隐藏', '误导', '复合'];
export const DIALOGUE_FUNCS = ['推动情节', '揭示性格', '传递信息', '制造冲突', '营造氛围', '复合功能'];
export const DESC_TYPES = ['环境描写', '心理描写', '动作描写', '外貌描写', '感官描写'];
export const REL_TYPES = ['伏笔-回收', '因果', '时序', '对比', '呼应'];

const NEG = ['压抑', '悲伤', '愤怒', '恐惧', '绝望', '孤独', '屈辱', '羞耻', '厌恶', '焦虑', '嫉妒', '复仇'];

/* ---------------- 本地结构统计 ---------------- */

const ACTION_WORDS = /推|拉|走|跑|转身|站起|坐下|摔|砸|扔|抓|抱|关|打开|拿|递|拽|踢|拍|指|跪|扑|躲|退|冲|掏|摸|塞|捏|放|挂|撕|擦/;
const SENSE_WORDS = /听|闻|冷|热|烫|疼|酸|香|臭|吵|静|刺眼|发白|发黑|湿|干/;
const THINK_WORDS = /想|觉得|怕|希望|记得|以为|后悔|犹豫|明白|不懂|打算/;
const ENV_WORDS = /天色|夜色|晨|黄昏|雨|风|街|走廊|房间|屋里|窗外|灯|光|墙|远处/;
const CONFLICT_WORDS = /吵|拒绝|不肯|抢|夺|摔|骂|走开|不理|删|退|迟到|发现|拿走|藏|骗|瞒|撞见|分手|退学|辞职|搬走/;

function isDialogueLine(line) {
  return /^[^\s：:（）()【】\[\]]{1,8}\s*(?:（[^）]{0,20}）|\([^)]{0,20}\))?\s*[：:]\s*\S/.test(line);
}

function cut(s, n = 28) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n) + '…' : t;
}

/** 单场的结构统计 */
export function sceneStats(scene) {
  const body = String(scene.body || '');
  const lines = body.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const dialogue = lines.filter(isDialogueLine);
  const action = lines.filter(l => !isDialogueLine(l));
  const text = body.replace(/\s/g, '');
  const chars = text.length;
  const dialogueChars = dialogue.join('').replace(/\s/g, '').length;
  const emo = dominantEmotion(body);

  // 人称只数叙述行：台词里的"我"是角色在说话，不代表叙述视角
  const actionText = action.join('\n');
  const firstPerson = (actionText.match(/我们/g) || []).length * 2 + (actionText.match(/我(?!们)/g) || []).length;
  const thirdPerson = (actionText.match(/[他她]/g) || []).length;

  // 节奏：对白占比高、句子短 → 快；描写多、句子长 → 慢
  const dialogueRatio = chars ? dialogueChars / chars : 0;
  const avgLine = lines.length ? chars / lines.length : 0;
  let pace = 3;
  if (dialogueRatio > 0.55 && avgLine < 22) pace = 5;
  else if (dialogueRatio > 0.38) pace = 4;
  else if (dialogueRatio < 0.15 && avgLine > 30) pace = 2;
  else if (dialogueRatio < 0.22) pace = 2;
  else pace = 3;

  const kinds = [];
  if (ENV_WORDS.test(action.join(''))) kinds.push('环境描写');
  if (ACTION_WORDS.test(action.join(''))) kinds.push('动作描写');
  if (SENSE_WORDS.test(body)) kinds.push('感官描写');
  if (THINK_WORDS.test(action.join(''))) kinds.push('心理描写');

  return {
    no: scene.no,
    head: scene.head,
    chars,
    lines: lines.length,
    dialogueLines: dialogue.length,
    dialogueRatio: Number(dialogueRatio.toFixed(2)),
    avgLine: Number(avgLine.toFixed(1)),
    pace,
    emotion: emo,
    kinds,
    longestLine: dialogue.slice().sort((a, b) => b.length - a.length)[0] || action[0] || '',
    firstPerson,
    thirdPerson
  };
}

function guessFunction(index, total, stats, body) {
  if (total === 1) return '复合功能';
  if (index === total - 1) return '结局';
  if (index === 0) return CONFLICT_WORDS.test(body) ? '激励事件' : '背景铺垫';
  if (index === total - 2) return '转折';
  if (stats.pace >= 4) return '上升行动';
  return '上升行动';
}

function guessPov(actionText) {
  const t = String(actionText || '');
  const first = (t.match(/我(?!们)/g) || []).length + (t.match(/我们/g) || []).length * 2;
  const third = (t.match(/[他她]/g) || []).length;
  if (first > third * 1.6 && first >= 2) return '第一人称';
  if (first > 0 && third > 0 && Math.min(first, third) / Math.max(first, third) > 0.45) return '多视角';
  return '第三人称有限';
}

/**
 * 离线批注：只做能证明的结构统计。
 * @returns 与 parseAnnotation 同构的对象
 */
export function localAnnotate(text) {
  const scenes = splitScriptScenes(text);
  if (!scenes.length) return { scenes: [], foreshadows: [], povCheck: '', best: null, summary: '没有可分析的内容。', offline: true };

  const stats = scenes.map(sceneStats);
  const emos = stats.map(s => s.emotion);

  const outScenes = scenes.map((sc, i) => {
    const st = stats[i];
    const prev = i > 0 ? emos[i - 1].core : null;
    const drop = prev && prev !== st.emotion.core ? `从「${prev}」转到「${st.emotion.core}」，有落差` : '和前一场同一基调';
    return {
      no: sc.no,
      title: (`场${sc.no} ${sc.head || ''}`).trim(),
      function: guessFunction(i, scenes.length, st, sc.body),
      pace: st.pace,
      emotion: {
        core: st.emotion.core,
        modifier: null,
        intensity: Math.max(4, Math.min(10, 4 + st.emotion.hits)),
        polarity: st.emotion.polarity
      },
      pov: {
        type: st.firstPerson > st.thirdPerson * 1.6 && st.firstPerson >= 2
          ? '第一人称'
          : (st.firstPerson > 0 && st.thirdPerson > 0 ? '多视角' : '第三人称有限'),
        switch: false,
        note: st.firstPerson > st.thirdPerson * 1.6 && st.firstPerson >= 2
          ? '这一场的叙述用"我"在讲，镜头跟着这个人的眼睛走。'
          : '叙述是第三人称，镜头站在人物外面看。'
      },
      info: { type: st.dialogueRatio > 0.5 ? '揭示' : '隐藏', note: '' },
      dialogue: st.dialogueLines ? (st.pace >= 4 ? '推动情节' : '传递信息') : null,
      desc: st.kinds,
      quote: cut(st.longestLine, 36),
      note: `${st.chars} 字，对白占 ${Math.round(st.dialogueRatio * 100)}%，${drop}`,
      paceNote: `对白 ${st.dialogueLines} 行，平均每行 ${st.avgLine} 字`,
      stats: {
        chars: st.chars,
        dialogueRatio: st.dialogueRatio,
        dialogueLines: st.dialogueLines,
        kindText: (st.kinds.length ? st.kinds.join(' / ') : '没有明显描写')
      }
    };
  });

  const objs = repeatObjects(scenes.map(s => s.body));
  const foreshadows = objs.slice(0, 6).map((o, i) => ({
    type: '伏笔-回收',
    from: o.scenes[0],
    to: o.scenes[o.scenes.length - 1],
    anchor: o.name,
    note: `“${o.name}”在第 ${o.scenes.join('、')} 场出现，最后一次出现可当作回收；离线版只做重复检测，是否真的构成伏笔要自己看。`
  }));

  const povs = outScenes.map(s => s.pov.type);
  const povSet = [...new Set(povs)];
  const povCheck = povSet.length === 1
    ? `全片视角统一：${povSet[0]}。`
    : `视角在漂移：${povSet.join(' / ')} 都出现了。叙事文本里视角换一次要付出代价，确认是不是有意的。`;

  const bestScene = stats.slice().sort((a, b) => b.emotion.hits - a.emotion.hits)[0];
  const best = bestScene && bestScene.longestLine
    ? { quote: cut(bestScene.longestLine, 46), why: '这是情绪词最密的一场里最长的一句。离线版只能指到这里，值不值得留要自己判断。' }
    : null;

  const flat = new Set(emos.map(e => e.core)).size <= 1 && scenes.length >= 3;
  const summary = [
    `${scenes.length} 场，${stats.reduce((n, s) => n + s.chars, 0)} 字。`,
    flat ? '全片情绪基调基本没变——这是最容易被说"平"的地方。' : `情绪在 ${new Set(emos.map(e => e.core)).size} 个基调之间移动。`,
    objs.length ? `有 ${objs.length} 个物件跨场重复出现，可当作伏笔线索。` : '没有检测到跨场重复的物件，伏笔可能要靠动作或台词来埋。'
  ].join('');

  return { scenes: outScenes, foreshadows, povCheck, best, summary, offline: true };
}

/** 按场切剧本（与 post.splitScenes 同逻辑，避免循环引用） */
export function splitScriptScenes(text) {
  const t = String(text || '').trim();
  if (!t) return [];
  const out = [];
  let cur = null;
  for (const raw of t.split(/\r?\n/)) {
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

/* ---------------- 在线批注 ---------------- */

export function systemAnnotator() {
  return '你是影视编导专业的剧本精读老师。你做批注时只谈文本里能指出来的东西：哪一场在整部戏里干什么、情绪从哪儿到哪儿、观众知道的比角色多还是少、什么东西埋了还没收。你不写读后感，不夸，不上升到人生道理。你只输出 JSON。';
}

export function buildAnnotatePrompt(text, opts = {}) {
  const title = opts.title || '未命名';
  return [
    `【任务】给剧本《${title}》逐场做四层批注。`,
    '',
    '【四层是什么】',
    '1 结构层：这一场在整部戏里承担什么功能（叙事功能）、节奏多快、真正的任务是什么',
    '2 情绪层：这一场的情绪基调、正负、强度（1–10）',
    '3 视角层：观众站在谁的位置上看；这一场是揭示、隐藏还是误导（信息控制）',
    '4 跨场层：什么东西埋下了、在哪里回收；没收的也要说',
    '',
    '【规则】',
    '- 只能引用原文里有的字，不要编造情节或台词',
    '- 每一场都要有一条，场次号必须和原文一致',
    '- 最后一场通常是结局或下降行动；如果它其实又开了一个新头，才写"过渡"',
    '- "quote" 必须是原文里的原句（可以截断），不许改写',
    '- 判断不了就写"无法判断"，不要硬猜',
    '- 总评两句话以内，指出最要紧的一个问题',
    '',
    '【输出格式】只输出一个 JSON 对象，不要解释、不要 Markdown 代码块：',
    '{',
    '  "scenes": [',
    '    {',
    '      "no": 1,',
    '      "title": "场1 内景 便利店 夜",',
    '      "function": "背景铺垫|激励事件|上升行动|转折|高潮|下降行动|结局|过渡|复合功能|无法判断",',
    '      "pace": 3,',
    '      "task": "这一场真正的任务（一句话）",',
    '      "emotion": {"core":"平静","modifier":null,"intensity":3,"polarity":"neutral"},',
    '      "pov": {"type":"第三人称有限","switch":false,"note":"观众知道什么、角色知道什么"},',
    '      "info": {"type":"揭示|隐藏|误导|复合","note":"一句话"},',
    '      "dialogue": "推动情节|揭示性格|传递信息|制造冲突|营造氛围|复合功能|null",',
    '      "desc": ["动作描写"],',
    '      "quote": "原文原句",',
    '      "note": "这一场最值得改的一处"',
    '    }',
    '  ],',
    '  "foreshadows": [',
    '    {"type":"伏笔-回收|呼应|对比|因果|时序","from":1,"to":4,"anchor":"原文里的物件或动作","note":"为什么算"}',
    '  ],',
    '  "povCheck": "全片视角是否一致，不一致在哪一场",',
    '  "best": {"quote":"原文原句","why":"这一句为什么好（具体到词）"},',
    '  "summary": "两句话总评"',
    '}',
    '',
    '【情绪核心词只能用】' + EMOTION_CORES.join(' / '),
    '【视角只能用】' + POV_TYPES.join(' / '),
    '',
    '------ 剧本开始 ------',
    String(text || '').slice(0, 9000),
    '------ 剧本结束 ------'
  ].join('\n');
}

function pick(value, allowed, fallback) {
  const v = String(value || '').trim();
  return allowed.includes(v) ? v : fallback;
}

function clamp(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function extractJsonObject(raw) {
  const s = String(raw || '').replace(/\r/g, '');
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : s;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); }
  catch {
    try {
      return JSON.parse(body.slice(start, end + 1).replace(/,\s*([\]}])/g, '$1').replace(/[“”]/g, '"'));
    } catch { return null; }
  }
}

/** 解析在线批注结果；缺字段补默认值，非法枚举收敛到安全值 */
export function parseAnnotation(raw) {
  const obj = extractJsonObject(raw);
  if (!obj) return null;

  const scenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  const out = {
    scenes: scenes.map((s, i) => {
      const emo = s.emotion || {};
      const core = pick(emo.core, EMOTION_CORES, '平静');
      const polarity = pick(emo.polarity, ['positive', 'negative', 'neutral', 'mixed'], EMO_POLARITY[core] || 'neutral');
      const pov = s.pov || {};
      return {
        no: Number(s.no) || i + 1,
        title: String(s.title || `场${s.no || i + 1}`).trim(),
        function: pick(s.function, FUNCTIONS, '无法判断'),
        pace: clamp(s.pace, 1, 5, 3),
        task: String(s.task || s.note || '').trim(),
        emotion: {
          core,
          modifier: s.emotion && s.emotion.modifier ? String(emo.modifier).slice(0, 12) : null,
          intensity: clamp(emo.intensity, 1, 10, 5),
          polarity
        },
        pov: {
          type: pick(pov.type, POV_TYPES, '第三人称有限'),
          switch: !!pov.switch,
          note: String(pov.note || '').trim()
        },
        info: {
          type: pick((s.info || {}).type, INFO_TYPES, '复合'),
          note: String((s.info || {}).note || '').trim()
        },
        dialogue: s.dialogue ? pick(s.dialogue, DIALOGUE_FUNCS, '复合功能') : null,
        desc: Array.isArray(s.desc) ? s.desc.filter(d => DESC_TYPES.includes(d)) : [],
        quote: String(s.quote || '').trim(),
        note: String(s.note || '').trim()
      };
    }),
    foreshadows: (Array.isArray(obj.foreshadows) ? obj.foreshadows : []).map(f => ({
      type: pick(f.type, REL_TYPES, '呼应'),
      from: Number(f.from) || 1,
      to: Number(f.to) || Number(f.from) || 1,
      anchor: String(f.anchor || '').trim(),
      note: String(f.note || '').trim()
    })).filter(f => f.anchor),
    povCheck: String(obj.povCheck || '').trim(),
    best: obj.best && obj.best.quote ? { quote: String(obj.best.quote).trim(), why: String(obj.best.why || '').trim() } : null,
    summary: String(obj.summary || '').trim(),
    offline: false
  };

  if (!out.scenes.length) return null;
  return out;
}

/* ---------------- 导出 ---------------- */

export function annotationMarkdown(a, meta = {}) {
  if (!a) return '';
  // N3：AI 输出一律过判定词过滤——不给分数、不给优劣、不给改后句。
  // 教育部《教师生成式人工智能应用指引(第一版)》：自动批改结果不得作为学生最终评价直接使用。
  const clean = neutralizeAnnotation(a);
  const L = [];
  L.push(`# 精读批注 · ${meta.title || '未命名'}`);
  L.push('');
  L.push(`> ${REVIEW_NOTICE}`);
  L.push('');
  L.push(`- 来源：${clean.offline ? '本地结构体检（离线）' : '在线模型四层批注'}`);
  L.push(`- 时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`);
  L.push('');
  if (clean.summary) { L.push('## 总评'); L.push(''); L.push(clean.summary); L.push(''); }
  if (clean.povCheck) { L.push('## 视角'); L.push(''); L.push(clean.povCheck); L.push(''); }

  L.push('## 逐场');
  L.push('');
  L.push('| 场次 | 叙事功能 | 节奏 | 情绪 | 视角 | 信息 |');
  L.push('| --- | --- | --- | --- | --- | --- |');
  for (const s of clean.scenes) {
    L.push(`| ${s.title || '场' + s.no} | ${s.function} | ${s.pace}/5 | ${s.emotion.core}（${s.emotion.intensity}/10） | ${s.pov.type} | ${s.info.type} |`);
  }
  L.push('');

  for (const s of clean.scenes) {
    L.push(`### ${s.title || '场' + s.no}`);
    if (s.task) L.push(`- 任务：${s.task}`);
    if (s.quote) L.push(`- 原句：「${s.quote}」`);
    if (s.note) L.push(`- 批注：${s.note}`);
    if (s.pov.note) L.push(`- 视角：${s.pov.note}`);
    if (s.info.note) L.push(`- 信息：${s.info.note}`);
    L.push('');
  }

  if (clean.foreshadows && clean.foreshadows.length) {
    L.push('## 伏笔链');
    L.push('');
    for (const f of clean.foreshadows) {
      L.push(`- ${f.type}：场${f.from} → 场${f.to}，${f.anchor}${f.note ? '。' + f.note : ''}`);
    }
    L.push('');
  }

  if (clean.best) {
    L.push('## 值得再看的一句');
    L.push('');
    L.push(`「${clean.best.quote}」`);
    L.push('');
    L.push(clean.best.why);
    L.push('');
  }
  const extra = reviewMarkdown(a, meta);
  if (extra) { L.push(extra); }
  return L.join('\n');
}
