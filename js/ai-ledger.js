/**
 * AI 使用台账 + 边界分级。
 *
 * 为什么要有这个模块：
 *   学生作业场景下，「AI 帮了什么、学生自己做了什么」必须看得见。
 *   教育部《中小学生人工智能素养框架（2026年版）》（教基厅〔2026〕2号）要求
 *   「明确人机分工边界，不把关键判断和最终决策交给人工智能」；
 *   《规范研究生学位论文与实践成果中人工智能工具使用指南》（2026-05-14）要求
 *   主动出具「人工智能使用声明」，披露工具名称、版本、用途、具体环节、
 *   参数设置、验证过程，并提供可追溯依据。
 *
 * 三件事：
 *   1. AI_BOUNDARY —— 每个创作环节的 AI 边界（红/黄/绿），界面据此提示学生
 *   2. record/list/stats —— 每次 AI 调用自动留痕，交作业时能出声明
 *   3. contribution —— 学生手写 vs AI 生成的比例，供声明与教师核查
 *
 * 台账存在 IndexedDB 的 meta 表（key 前缀 ai-ledger:），不改数据库版本号，
 * 避免触发 onupgradeneeded 影响已有用户数据。
 */
import { all as dbAll, put as dbPut, del as dbDel } from './db.js';

const PREFIX = 'ai-ledger:';
const KEEP = 500; // 保留最近 500 条，超出删最旧——防止 meta 表无限堆积

/**
 * AI 边界分级。
 * 依据：复旦《生成式人工智能教育教学应用指引》「环节区分 + 责任归属 + 过程证据」判定逻辑——
 *   AI 可用于语言润色、结构建议等辅助环节，不得替代构思、构建、分析等核心劳动。
 */
export const AI_BOUNDARY = {
  // 绿灯：允许且鼓励，AI 帮的是「找资料、理方向」，不涉及创作判断
  green: {
    label: 'AI 可以帮',
    hint: '这一环不涉及创作判断，AI 帮忙是好事',
    stages: ['imports', 'materials', 'library']
  },
  // 黄灯：可辅助但必须声明，AI 只给建议，决定权在学生
  yellow: {
    label: 'AI 只能给建议',
    hint: 'AI 出建议，你来定。用了要写进 AI 使用声明',
    stages: ['outline', 'polish', 'read', 'shots', 'docs', 'score', 'film', 'qna']
  },
  // 红灯：禁止代劳，这是作业要考察的能力
  red: {
    label: 'AI 不能代写',
    hint: '这一环是作业要考的能力，必须你自己完成',
    stages: ['body', 'continue', 'character', 'theme']
  }
};

/** 环节中文名（写进台账与声明，师生都看得懂） */
export const STAGE_LABEL = {
  imports: '材料导入',
  materials: '素材整理',
  library: '素材库',
  outline: '列大纲',
  qna: '陪写追问',
  polish: '润色改稿',
  read: '精读批注',
  shots: '拆分镜',
  docs: '三份文书',
  score: '评分体检',
  film: '成片合成',
  body: '写正文',
  continue: '续写正文',
  character: '人物设定',
  theme: '主题判断'
};

/** 查某个环节的边界等级 */
export function boundaryOf(stage) {
  for (const level of ['red', 'yellow', 'green']) {
    if (AI_BOUNDARY[level].stages.includes(stage)) return level;
  }
  return 'yellow'; // 未登记的环节按黄灯处理——宁可要求声明，不可漏管
}

function newId() {
  return PREFIX + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
}

function clip(text, n) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n) + '…' : s;
}

/**
 * 记一次 AI 调用。
 * 只存摘要不存全文：台账是给师生看的凭据，不是对话存档——全文会撑爆 meta 表。
 *
 * @param {object} e
 * @param {string} e.stage    环节 key（见 STAGE_LABEL）
 * @param {string} e.model    模型名
 * @param {string} e.prompt   提示词（内部截断到 300 字）
 * @param {string} e.output   AI 输出（内部截断到 300 字）
 * @param {number} e.outChars AI 输出字数（用于算贡献比例）
 * @param {string} e.scriptId 关联剧本 id
 */
export async function record(e) {
  try {
    const row = {
      id: newId(),
      at: Date.now(),
      stage: e.stage || 'unknown',
      stageLabel: STAGE_LABEL[e.stage] || '其他',
      boundary: boundaryOf(e.stage),
      model: e.model || 'unknown',
      prompt: clip(e.prompt, 300),
      output: clip(e.output, 300),
      outChars: Number(e.outChars) || 0,
      scriptId: e.scriptId || '',
      // 采纳状态：pending=还没处理 / adopted=学生采纳 / partial=改写后采纳 / rejected=没用
      adoption: 'pending'
    };
    await dbPut('meta', { id: row.id, value: row });
    prune();
    return row;
  } catch {
    return null; // 台账写不进去不能影响正常生成
  }
}

async function prune() {
  try {
    const rows = await dbAll('meta');
    const led = rows
      .filter(r => String(r.id || '').startsWith(PREFIX))
      .sort((a, b) => (a.value?.at || 0) - (b.value?.at || 0));
    for (const old of led.slice(0, Math.max(0, led.length - KEEP))) {
      await dbDel('meta', old.id);
    }
  } catch { /* 清理失败不影响使用 */ }
}

/** 全部台账，按时间倒序 */
export async function list(scriptId = '') {
  try {
    const rows = await dbAll('meta');
    return rows
      .filter(r => String(r.id || '').startsWith(PREFIX))
      .map(r => r.value)
      .filter(v => v && v.at)
      .filter(v => !scriptId || v.scriptId === scriptId)
      .sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

/** 标记某条 AI 输出的采纳状态 */
export async function markAdoption(id, adoption) {
  try {
    const rows = await dbAll('meta');
    const hit = rows.find(r => r.id === id);
    if (!hit) return false;
    hit.value.adoption = adoption;
    await dbPut('meta', hit);
    return true;
  } catch {
    return false;
  }
}

export async function clearAll() {
  try {
    const rows = await dbAll('meta');
    for (const r of rows) {
      if (String(r.id || '').startsWith(PREFIX)) await dbDel('meta', r.id);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 贡献比例：学生手写 vs AI 生成。
 *
 * 口径（写进声明，学生和老师都能核对）：
 *   手写 = 剧本正文总字数 − AI 直接写入正文的字数
 *   AI 直接写入 = 采纳状态为 adopted 的那几条的 outChars
 *   改写后采纳（partial）不计入 AI 生成——那部分是学生重新写的
 */
export function contribution(scriptChars, entries) {
  const total = Number(scriptChars) || 0;
  let aiDirect = 0;
  let aiPartial = 0;
  let aiRejected = 0;
  for (const e of entries) {
    const n = Number(e.outChars) || 0;
    if (e.adoption === 'adopted') aiDirect += n;
    else if (e.adoption === 'partial') aiPartial += n;
    else if (e.adoption === 'rejected') aiRejected += n;
  }
  const human = Math.max(0, total - aiDirect);
  const denom = human + aiDirect;
  return {
    totalChars: total,
    humanChars: human,
    aiDirectChars: aiDirect,
    aiPartialChars: aiPartial,
    aiRejectedChars: aiRejected,
    humanPct: denom ? Math.round(human / denom * 100) : 100,
    aiPct: denom ? Math.round(aiDirect / denom * 100) : 0,
    calls: entries.length
  };
}

/** 按环节汇总（声明里要写「具体环节」） */
export function byStage(entries) {
  const map = new Map();
  for (const e of entries) {
    const k = e.stageLabel || '其他';
    const cur = map.get(k) || { stage: k, boundary: e.boundary, calls: 0, chars: 0, models: new Set() };
    cur.calls += 1;
    cur.chars += Number(e.outChars) || 0;
    if (e.model) cur.models.add(e.model);
    map.set(k, cur);
  }
  return [...map.values()].map(x => ({ ...x, models: [...x.models] }));
}

/** 声明用的工具信息（官方要求：名称、版本、网址） */
export function toolInfo(model) {
  return {
    name: '剧作间',
    version: 'V1.0',
    model: model || '智谱 GLM 系列',
    url: 'https://juzuojian.app.workbuddy.host/'
  };
}
