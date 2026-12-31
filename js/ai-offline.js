/**
 * 强离线规则引擎 + 多模型引擎表 + 合规提示词构造（零依赖）。
 *
 * 作用：
 *   1. 当学生没填 Key、断网、或主动开启「纯离线规则模式」时，润色建议与拆镜头依然能秒出高价值专业反馈；
 *   2. 在线调用大模型时，自动把命中的闽台题材硬事实与「别写错」禁忌注入提示词，防模型幻觉胡编；
 *   3. 统一管理多模型预设（含智谱 GLM / DeepSeek / 通义千问 / Kimi / 豆包 / Ollama / 纯离线规则）。
 */
import { offlinePolish } from './offline.js';
import { buildShots } from './storyboard.js';
import { lintShots } from './shotlist.js';
import { analyzeScriptStructure, scanMintaiFacts } from './script-radar.js';

export const AI_ENGINES = [
  {
    id: 'glm', name: '智谱 GLM（默认 · 有免费额度）',
    defaultModel: 'glm-5.3-flash',
    models: ['glm-5.3-flash', 'glm-5.3-flashx', 'glm-4.5-air', 'glm-4-flash', 'glm-4-plus'],
    keyHint: '去 open.bigmodel.cn 注册后在「API Keys」创建，glm-4-flash / glm-5.3-flash 免费额度可用。',
    signup: 'https://open.bigmodel.cn'
  },
  {
    id: 'deepseek', name: 'DeepSeek（深度求索 · 高性价比）',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyHint: '去 platform.deepseek.com 注册创建 API Key，台词逻辑与结构拆解稳。',
    signup: 'https://platform.deepseek.com'
  },
  {
    id: 'qwen', name: '通义千问（阿里云百炼 · 中文考据稳）',
    defaultModel: 'qwen-plus',
    models: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
    keyHint: '去 bailian.console.aliyun.com 开通百炼后创建 API Key，新人有免费额度。',
    signup: 'https://bailian.console.aliyun.com'
  },
  {
    id: 'kimi', name: 'Kimi（月之暗面 · 长剧本强项）',
    defaultModel: 'kimi-k3',
    models: ['kimi-k3', 'kimi-k3.1-pro', 'moonshot-v1-32k'],
    keyHint: '去 platform.moonshot.cn 注册创建 API Key，适合多场长剧本通读。',
    signup: 'https://platform.moonshot.cn'
  },
  {
    id: 'doubao', name: '豆包（火山方舟 · 口语对白自然）',
    defaultModel: 'doubao-seed-2-1-lite-260915',
    models: ['doubao-seed-2-1-lite-260915', 'doubao-seed-2-1-pro-260915'],
    keyHint: '去 console.volcengine.com/ark 创建 API Key，生活化口语对白自然。',
    signup: 'https://console.volcengine.com/ark'
  },
  {
    id: 'ollama', name: '本地模型（Ollama · 数据不出本机）',
    defaultModel: 'ollama/qwen2.5:7b',
    models: ['ollama/qwen2.5:7b', 'ollama/glm4:9b-32k', 'ollama/glm4:9b'],
    keyHint: '本机 Ollama 离线推理，无需 Key、不耗外网流量；需先启动本机 Ollama 服务。',
    signup: 'https://ollama.com'
  },
  {
    id: 'offline', name: '纯离线规则模式（零联网 · 秒出结构与分镜）',
    defaultModel: 'offline-rule-v54',
    models: ['offline-rule-v54'],
    keyHint: '完全不调大模型：润色走本地去 AI 腔词表与动作诊断，拆镜走本地视听语法引擎，断网即用。',
    signup: ''
  }
];

export function engineOf(id) {
  return AI_ENGINES.find(e => e.id === id) || AI_ENGINES[0];
}

const ABSTRACT_EMO_RE = /(很伤心|非常难过|十分愤怒|心里很乱|百感交集|五味杂陈|陷入沉思|无比激动|眼神复杂|十分焦虑)/;

/**
 * 强离线规则润色建议：不改写整场，给出「亮点 + 具体原句改法对比 + 文化防错提醒」。
 */
export function offlinePolishAdvice(script, ep) {
  const raw = String((ep && ep.content) || '').trim();
  const title = (ep && ep.title) || '本场';
  if (!raw) return '【离线规则建议】本场还没有正文，请先写几句动作和台词。';

  const snapScript = { ...(script || {}), episodes: [ep] };
  const structure = analyzeScriptStructure(snapScript);
  const hits = scanMintaiFacts(script || snapScript);

  const origLines = raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const diffs = [];

  for (const line of origLines) {
    if (diffs.length >= 4) break;
    const cleaned = offlinePolish(line, ['去AI味', '更紧凑'], '重');
    if (cleaned && cleaned !== line) {
      diffs.push({ from: line, to: cleaned, why: '去掉套话/书面连接词，或拆短过长复合句' });
      continue;
    }
    const emoMatch = line.match(ABSTRACT_EMO_RE);
    if (emoMatch) {
      diffs.push({
        from: line,
        to: line.replace(ABSTRACT_EMO_RE, '（改为可见动作：如手停在半空、视线移开或放下手里的物件）'),
        why: `「${emoMatch[1]}」属于抽象心理总结，镜头拍不出来，建议换成演员可演的具体动作`
      });
      continue;
    }
    if (line.length > 52 && !/^[【\[]/.test(line)) {
      diffs.push({
        from: line,
        to: offlinePolish(line, ['更紧凑'], '重'),
        why: '单行超过 50 字，实拍调度或演员念白容易断气，建议拆成两个动作节拍'
      });
    }
  }

  const out = [];
  out.push(`【离线规则建议 · 未调用大模型，可离线对照手改】`);
  out.push(`针对《${(script && script.title) || '当前剧本'}》· ${title}：`);
  out.push('');

  // 1. 已经做好的点
  const goodChecks = structure.checks.filter(c => c.ok);
  if (goodChecks.length) {
    out.push(`1. 已立住的基础：${goodChecks.map(c => c.label).join('、')}已到位（当前动作描写约 ${structure.stats.actionPct}% / 台词约 ${structure.stats.dialoguePct}%）。`);
  } else {
    out.push(`1. 基础统计：当前共 ${structure.stats.chars} 字，约 ${structure.stats.totalLines} 行。`);
  }

  // 2. 原句 -> 建议改法
  out.push('');
  out.push('2. 具体可改之处（原句 → 建议方向）：');
  if (diffs.length) {
    diffs.forEach((d, idx) => {
      out.push(`  (${idx + 1}) 原句：「${d.from}」`);
      out.push(`      建议：「${d.to}」`);
      out.push(`      原因：${d.why}`);
    });
  } else {
    const missing = structure.checks.filter(c => !c.ok);
    if (missing.length) {
      missing.forEach((m, idx) => out.push(`  (${idx + 1}) 【${m.label}】${m.tip}`));
    } else {
      out.push('  · 当前词句干净、未检出明显 AI 套话或超长句；可尝试删掉本场最后一句解释性台词，停在具体动作或器物特写上。');
    }
  }

  // 3. 闽台文化防错提醒
  if (hits.length) {
    out.push('');
    out.push('3. 闽台文化考据提醒（来自内置权威库）：');
    hits.slice(0, 3).forEach(h => {
      const taboo = (h.taboo || []).join('；');
      const src = (h.sources || []).map(s => s.t || s).filter(Boolean).join('、');
      out.push(`  · 【${h.name}】${taboo ? '别写错：' + taboo : h.one}${src ? '（出处：' + src + '）' : ''}`);
    });
  }

  return out.join('\n');
}

const PROP_RE = /(曲项琵琶|横抱琵琶|琵琶|洞箫|拍板|工尺谱|提线木偶|布袋木偶|木偶|簪花围|油纸灯笼|灯笼|油纸伞|雨伞|煤油灯|油灯|热茶杯|茶杯|茶壶|手机|草鞋|枪带|民情记录|油印传单|传单|抄本|场记板|钥匙|戏服|折扇|包裹|行李|信封|照片)/g;

function extractPlaceFromHeading(text, fallback = '主场景') {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  for (const l of lines.slice(0, 4)) {
    const m1 = l.match(/^[【\[]([^】\]]+)[】\]]/);
    if (m1) return m1[1].split(/[·\s]/)[0].trim() || fallback;
    const m2 = l.match(/(?:内景|外景)\s+([^\s·]+)/);
    if (m2) return m2[1].trim();
  }
  return fallback;
}

/**
 * 强离线分镜拆解：将各场正文拆为带场地/人物/道具的创作工坊镜头表，并附客观分镜体检。
 */
export function offlineSplitShots(script) {
  const eps = Array.isArray(script && script.episodes) ? script.episodes : [];
  const combined = eps.map((e, i) => {
    const head = String(e.title || `第${i + 1}场`).trim();
    const body = String(e.content || '').trim();
    return `第${i + 1}场 ${head}\n${body}`;
  }).join('\n\n');

  const rawShots = buildShots(combined, 4.5);
  const epPlaces = eps.map((e, i) => extractPlaceFromHeading(e.content, (e.title || `场景${i + 1}`).replace(/^第\s*\d+\s*场\s*[·:：]?\s*/, '') || '实拍主场景'));

  const mapped = rawShots.slice(0, 32).map((s, idx) => {
    const scIdx = Math.max(0, (Number(String(s.scene || '场1').replace(/\D/g, '')) || 1) - 1);
    const place = epPlaces[Math.min(scIdx, epPlaces.length - 1)] || '实拍主场景';
    const textForProp = `${s.visual || ''} ${s.line || ''}`;
    const props = [...new Set((textForProp.match(PROP_RE) || []))].slice(0, 3).join('、');
    let role = '';
    if (s.line && s.visual) {
      role = String(s.visual).split(/[（(]/)[0].trim();
    } else {
      const mRole = String(s.visual || '').match(/^([\u4e00-\u9fa5]{2,4})(?:收伞|推门|站在|坐着|横抱|把|捏紧|转身|拿起|推开|盯着|摸出)/);
      if (mRole) role = mRole[1];
    }
    const picture = s.line
      ? `${s.visual}：「${s.line}」`
      : String(s.visual || '').trim();
    const sound = s.line
      ? `${role || '同期'}台词同期声`
      : (/雨/.test(picture) ? '环境雨声与现场动作音' : (/风|雪/.test(picture) ? '环境风声与动作音' : '现场环境同期声'));

    return {
      no: idx + 1,
      size: s.size || '中景',
      camera: s.camera || '固定',
      picture,
      seconds: Number(s.dur) || 3,
      sound,
      place,
      role,
      prop: props
    };
  });

  return {
    shots: mapped,
    lintNotes: checkShotsObjective(mapped)
  };
}

/**
 * 对创作工坊的镜头表做客观视听体检（不展示任何分数，只给可操作提示）。
 */
export function checkShotsObjective(shots = []) {
  const normalized = (Array.isArray(shots) ? shots : []).map((s, i) => ({
    no: Number(s.no || i + 1),
    scene: s.place || '场1',
    size: s.size || '中景',
    camera: s.camera || '固定',
    visual: s.picture || '',
    line: '',
    dur: Number(s.seconds) || 3
  }));
  const res = lintShots(normalized, { maxShot: 15 });
  return (res.issues || []).map(it => ({
    level: it.level,
    msg: it.msg,
    fix: it.fix
  }));
}

/**
 * 构造注入闽台文化考据约束的合规润色 System Prompt。
 */
export function buildCompliantPolishPrompt(script) {
  const hits = scanMintaiFacts(script || {});
  const guard = hits.length
    ? '\n【文化考据硬约束】本剧本涉及以下福建/闽台文化条目，建议中严禁违背以下事实与禁忌：\n' +
      hits.slice(0, 3).map(h => `- ${h.name}：${(h.taboo || []).join('；') || h.one}`).join('\n')
    : '';
  return '你是高职影视编导专业指导教师。针对学生写的这一场戏，只给润色建议：先肯定 1 处具体立得住的细节，再指出 1–2 处可改之处，每处给出「原句 → 建议改法」对比。严禁替学生重写整场正文，严禁虚构无出处的历史非遗细节，总字数不超过 360 字。' + guard;
}

/**
 * 构造注入闽台文化考据约束的合规拆镜 System Prompt。
 */
export function buildCompliantShotsPrompt(script) {
  const hits = scanMintaiFacts(script || {});
  const guard = hits.length
    ? '\n注意文化器物与空间准确性：' + hits.slice(0, 3).map(h => `${h.name}（${(h.taboo || [])[0] || h.one}）`).join('；') + '。'
    : '';
  return '你是影视编导实训分镜师。把学生写的剧本拆成学生剧组用单机位可执行拍摄的镜头表。只输出 JSON 数组，不要解释。每个元素字段：no(数字), size(景别：全景/中景/中近景/近景/特写), camera(运镜：固定/缓推/拉/摇/跟拍), picture(可见画面动作变化，不写抽象情绪词), seconds(数字, 2-12), sound(具体同期声或台词提示), place(具体场地), role(出场人物), prop(关键道具)。严禁编造原文没有的台词，最多 24 镜。' + guard;
}
