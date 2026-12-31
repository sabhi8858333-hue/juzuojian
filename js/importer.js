/**
 * 材料导入与识别。
 *
 * 定位：把外部东西（图片、文档、比赛规则、文件夹）变成剧本创作的起点。
 * 识别全部交给模型——glm-5.3-flash 是原生多模态，图片直接传 base64，
 * 不需要 OCR 库；文本本地读完后交给模型提炼。
 *
 * 三类结果各有明确的去向：
 *   比赛规则 → 一键设为用途预设（时长/场数/硬性限制）
 *   故事种子 → 一键填入生成页（一句话故事/人物/冲突）
 *   可拍素材 → 一键存进素材库，续写时可引用
 */
import { chat, aiConfigured } from './ai.js';
import { PURPOSES } from './store.js';

export const IMPORT_KINDS = [
  { id: 'contest', label: '比赛规则', icon: '◎' },
  { id: 'story', label: '故事种子', icon: '✿' },
  { id: 'material', label: '可拍素材', icon: '◈' },
  { id: 'unknown', label: '待分类', icon: '?' }
];

export const KIND_LABEL = Object.fromEntries(IMPORT_KINDS.map(k => [k.id, k.label]));
export const KIND_ICON = Object.fromEntries(IMPORT_KINDS.map(k => [k.id, k.icon]));

/** 识别的系统提示 */
const IDENTIFY_SYSTEM = `你是影视编导专业的剧本写作助教。学生把外部材料（比赛海报、规则文档、故事片段、图片）导进来，
你要判断它属于哪一类，并提取能直接用于创作的信息。
输出必须严格按给定格式，不要解释、不要客套、不要前言后语。`;

/** 识别提示词 */
export function buildIdentifyPrompt(name, text, isImage) {
  return [
    isImage ? '【材料】一张图片（可能是比赛海报、规则截图、剧照、手写笔记）' : '【材料】一段文字',
    `【名称】${name || '（未命名）'}`,
    isImage ? '' : `【内容】\n${String(text || '').slice(0, 6000)}`,
    '',
    '【第一步：分类】四选一',
    '- 比赛规则：有比赛名称、时长要求、题材限制、截止日期之类的硬性规定',
    '- 故事种子：一个有画面感的情节、一句话脑洞、一段叙事文字',
    '- 可拍素材：具体的人物、场景、道具、一句台词、一个桥段',
    '- 待分类：以上都不是',
    '',
    '【第二步：按类别输出】严格照下面的格式，没有的项写"无"，不要自己加项',
    '',
    '分类：比赛规则 / 故事种子 / 可拍素材 / 待分类',
    '',
    '（如果是比赛规则）',
    '比赛名称：',
    '题材或主题：',
    '时长要求：（分钟，单个数字，例如 5）',
    '建议场数：（按每分钟约 1 场估，单个数字）',
    '硬性限制：（团队人数 / 场景数 / 禁用元素，没有就写"无"）',
    '评委看重点：',
    '',
    '（如果是故事种子）',
    '一句话故事：（谁、想要什么、被什么挡住）',
    '主角：（名字｜他想要的｜他真正需要的｜他相信的谎言）',
    '核心冲突：',
    '建议风格：',
    '',
    '（如果是可拍素材）',
    '素材类别：人物 / 场景 / 道具 / 金句 / 桥段 / 手法 / 剧作法',
    '素材名称：',
    '素材内容：（具体到能拍出来）',
    '标签：（逗号分隔）'
  ].join('\n');
}

/**
 * 解析模型输出成结构化结果。
 * 容错：字段名对不上就忽略，分类认不出归到待分类。
 */
export function parseIdentify(raw) {
  const lines = String(raw || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const out = { kind: 'unknown', fields: {}, raw: String(raw || '').trim() };

  const kindLine = lines.find(l => /^分类[:：]/.test(l)) || '';
  const kindText = kindLine.replace(/^分类[:：]\s*/, '');
  const known = IMPORT_KINDS.find(k => kindText.includes(k.label) || kindText.includes(k.id));
  out.kind = known ? known.id : 'unknown';

  const grab = key => {
    const l = lines.find(x => x.startsWith(key + '：') || x.startsWith(key + ':'));
    return l ? l.replace(new RegExp('^' + key + '[：:]\\s*'), '').trim() : '';
  };

  const num = v => {
    const m = String(v || '').match(/\d+/);
    return m ? Number(m[0]) : null;
  };

  if (out.kind === 'contest') {
    out.fields = {
      name: grab('比赛名称'),
      theme: grab('题材或主题'),
      minutes: num(grab('时长要求')),
      count: num(grab('建议场数')),
      limits: grab('硬性限制'),
      judges: grab('评委看重点')
    };
  } else if (out.kind === 'story') {
    out.fields = {
      logline: grab('一句话故事'),
      characters: grab('主角'),
      conflict: grab('核心冲突'),
      style: grab('建议风格')
    };
  } else if (out.kind === 'material') {
    const cat = grab('素材类别');
    out.fields = {
      cat: ['人物', '场景', '道具', '金句', '桥段', '思路', '手法', '剧作法'].includes(cat) ? cat : '桥段',
      name: grab('素材名称'),
      body: grab('素材内容'),
      tags: grab('标签').split(/[,，、]/).map(s => s.trim()).filter(Boolean)
    };
  }

  return out;
}

/**
 * 识别一个材料。图片走多模态，文本走纯文本。
 * @returns {Promise<{kind:string,fields:object,raw:string}>}
 */
export async function identifyMaterial({ name, text = '', image = null }) {
  if (!aiConfigured()) {
    const e = new Error('还没有配置 API Key，识别需要联网模型');
    e.code = 'NO_KEY';
    throw e;
  }
  const isImage = !!image;
  const prompt = buildIdentifyPrompt(name, text, isImage);

  const user = isImage
    ? [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: `data:${image.mediaType};base64,${image.base64}` } }
    ]
    : prompt;

  const raw = await chat({
    system: IDENTIFY_SYSTEM,
    user,
    maxTokens: 1200,
    temperature: 0.4
  });

  const parsed = parseIdentify(raw);
  if (parsed.kind === 'unknown' && !Object.keys(parsed.fields).length) {
    // 一次都没解析出东西，多半是格式没守住，至少把原文带回去让人自己看
    parsed.fields = { note: raw.slice(0, 500) };
  }
  return parsed;
}

/** 从文件对象读出文本。txt / md / json / csv 直接读，docx / pdf 走服务端解析。 */
export async function extractFileText(file) {
  const name = String(file.name || '').toLowerCase();
  if (/\.(txt|md|markdown|json|csv|log)$/.test(name)) return file.text();

  if (/\.docx$/.test(name)) {
    const buf = await file.arrayBuffer();
    const r = await fetch('/api/parse-docx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buf
    });
    if (!r.ok) throw new Error('DOCX 解析失败：' + (await r.text()).slice(0, 120));
    const j = await r.json();
    return j.text || '';
  }

  if (/\.pdf$/.test(name)) {
    const buf = await file.arrayBuffer();
    const r = await fetch('/api/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: buf
    });
    if (!r.ok) throw new Error('PDF 解析失败：' + (await r.text()).slice(0, 120));
    const j = await r.json();
    return j.text || '';
  }

  throw new Error(`暂不支持 ${name.split('.').pop()} 格式。目前支持：txt / md / docx / pdf / 图片`);
}

/** 读图片文件成 base64 */
export async function readImageFile(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // 分批拼，避免大图时 String.fromCharCode 参数过多
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  let base64 = btoa(bin);
  const type = file.type || 'image/png';
  return { base64, mediaType: type, size: file.size, name: file.name };
}

/** 压缩图片：超过 1.5MB 或边长过大时先缩到 1600px 以内，省 token 也省传输 */
export async function shrinkImage(img) {
  const MAX = 1600;
  const bitmap = await createImageBitmap(await (await fetch(`data:${img.mediaType};base64,${img.base64}`)).blob());
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && img.size < 1200000) return img;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return {
    base64: url.slice(url.indexOf(',') + 1),
    mediaType: 'image/jpeg',
    size: Math.round((url.length - 22) * 0.75),
    name: img.name
  };
}

/**
 * 把一条导入记录压成一段"外部要求"说明，供生成时使用。
 *
 * 这是材料导入这条链路的关键：识别出来的东西必须真的进提示词，
 * 否则用户导入一份比赛规则，实际只被用上一个主题，等于白导。
 */
export function buildBrief(rec) {
  if (!rec) return '';
  const f = rec.fields || {};
  const lines = [];

  if (rec.kind === 'contest') {
    if (f.name && f.name !== '无') lines.push(`比赛：${f.name}`);
    if (f.theme && f.theme !== '无') lines.push(`指定题材或主题：${f.theme}`);
    if (f.minutes) lines.push(`成片时长：约 ${f.minutes} 分钟（场数按这个排，超了交不了）`);
    if (f.limits && f.limits !== '无') lines.push(`硬性限制：${f.limits}`);
    if (f.judges && f.judges !== '无') lines.push(`评委看重点：${f.judges}`);
  } else if (rec.kind === 'story') {
    if (f.logline) lines.push(`故事：${f.logline}`);
    if (f.characters) lines.push(`人物：${f.characters}`);
    if (f.conflict) lines.push(`核心冲突：${f.conflict}`);
    if (f.style) lines.push(`风格倾向：${f.style}`);
  } else if (rec.kind === 'material') {
    // 之前这一类什么都不返回——用户导进一条"可拍素材"，
    // 生成时一个字都用不上，等于白导。
    // 素材的价值在"具体"，所以给的是可以直接搬进场里的细节，不是标签。
    if (f.name && f.name !== '无') lines.push(`可直接使用的${f.cat || '素材'}：${f.name}`);
    if (f.body && f.body !== '无') lines.push(`具体内容（照这个质感写，不要原样照抄）：${f.body}`);
    if (f.tags && f.tags.length) lines.push(`相关线索：${f.tags.join('、')}`);
  } else if (rec.kind === 'unknown' && f.note) {
    lines.push(`材料里没能结构化的内容，供参考：${String(f.note).slice(0, 400)}`);
  }

  // 原文里有识别漏掉的信息，截一段带上；太长会稀释重点
  const raw = String(rec.text || '').replace(/\r/g, '').trim();
  if (raw && raw.length >= 20) {
    lines.push(`材料原文节选：\n${raw.slice(0, 500)}`);
  }

  return lines.join('\n');
}

/** 比赛规则 → 用途预设的转换。用于一键应用。 */
export function contestToPreset(fields) {
  const minutes = Number(fields.minutes) || 5;
  // 每分钟约 1 场；短一点的比赛片 1 分钟 1.5 场
  const perMin = minutes <= 3 ? 1.5 : 1;
  const count = Math.max(3, Math.min(12, Math.round(minutes * perMin)));
  // 按片长落到具体档位，不要笼统给"短片"——否则生成时不知道该写几场
  const type = minutes <= 3 ? '3分钟短片'
    : minutes <= 5 ? '5分钟短片'
    : minutes <= 10 ? '10分钟短片'
    : minutes <= 20 ? '15分钟短片'
    : '独幕剧';
  return {
    purpose: '比赛',
    type,
    count,
    minutes,
    spec: [
      fields.name ? `比赛：${fields.name}` : '',
      fields.theme ? `题材：${fields.theme}` : '',
      `时长：约 ${minutes} 分钟`,
      fields.limits && fields.limits !== '无' ? `硬性限制：${fields.limits}` : '',
      fields.judges && fields.judges !== '无' ? `评委看重点：${fields.judges}` : ''
    ].filter(Boolean).join('；')
  };
}
