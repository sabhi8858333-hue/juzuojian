/**
 * 剧作结构自检 + 闽台文化事实防错雷达（离线零依赖）。
 *
 * 纪律：
 *   - 只报客观事实与文化禁忌提示，绝不自动评分、不评级。
 *   - 文化条目全部来自 mintai-kb.js 既有核验数据，不编造出处。
 */
import { MINTAI_ITEMS } from './mintai-kb.js';

/**
 * 剧作结构客观自检（不打分）。
 * @param {object} script
 */
export function analyzeScriptStructure(script) {
  const s = script || {};
  const eps = Array.isArray(s.episodes) ? s.episodes : [];
  const bodies = eps.map(e => String((e && e.content) || ''));
  const fullText = bodies.join('\n');
  const chars = fullText.replace(/\s/g, '').length;
  const estMinutes = chars ? Math.max(0.5, Math.round((chars / 220) * 10) / 10) : 0;

  const lines = fullText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  let dialogueLines = 0;
  let actionLines = 0;
  let hasSceneHeading = false;
  for (const line of lines) {
    if (/^[【\[]/.test(line) || /(日|夜|晨|暮|黄昏|清晨|内|外)/.test(line.slice(0, 18))) {
      hasSceneHeading = true;
    }
    if (/^[^：:\n]{1,12}[：:]/.test(line)) dialogueLines++;
    else actionLines++;
  }
  const totalLines = lines.length;
  const dialoguePct = totalLines ? Math.round((dialogueLines / totalLines) * 100) : 0;
  const actionPct = totalLines ? Math.max(0, 100 - dialoguePct) : 0;
  const versions = Array.isArray(s.versions) ? s.versions : [];
  const latestDecision = versions.length ? String(versions[versions.length - 1].decision || '').trim() : '';

  const checks = [
    {
      id: 'logline',
      ok: String(s.logline || '').trim().length >= 8,
      label: '一句话故事',
      tip: String(s.logline || '').trim().length >= 8
        ? '已写清人物处境与冲突'
        : '建议补一句「谁在什么处境下做了什么、代价是什么」'
    },
    {
      id: 'outline',
      ok: String(s.outlineRaw || '').trim().length >= 15,
      label: '结构大纲',
      tip: String(s.outlineRaw || '').trim().length >= 15
        ? '已有大纲骨架'
        : '先写开端、转折、代价和结尾，再写场次不容易写散'
    },
    {
      id: 'sceneHead',
      ok: eps.length > 0 && hasSceneHeading,
      label: '场次时间与地点标注',
      tip: eps.length > 0 && hasSceneHeading
        ? '场次已写明地点或时间提示'
        : '每场开头建议写明【地点·时间】（例如【老街戏台·夜】），方便后续拆镜与实拍'
    },
    {
      id: 'balance',
      ok: totalLines >= 4 && actionLines >= 1 && dialoguePct <= 85,
      label: '动作画面与台词平衡',
      tip: totalLines < 4
        ? '先写够几行具体动作和台词再检查'
        : (dialoguePct > 85
          ? `当前台词行占 ${dialoguePct}%，偏高，建议把情绪和信息写进可见动作`
          : `动作描写约 ${actionPct}% / 台词约 ${dialoguePct}%，画面感较好`)
    },
    {
      id: 'decision',
      ok: latestDecision.length >= 6,
      label: '本版修改决策日志',
      tip: latestDecision.length >= 6
        ? '最近保存已附带修改意图/选择'
        : '保存前建议填「这次改了什么、为什么」，方便老师对照版本看思路'
    }
  ];

  return {
    stats: {
      episodes: eps.length,
      chars,
      estMinutes,
      totalLines,
      dialogueLines,
      actionLines,
      dialoguePct,
      actionPct
    },
    checks
  };
}

function aliasesOf(item) {
  const out = [];
  if (item.name) out.push(String(item.name).trim());
  if (item.aka) {
    String(item.aka).split(/[\/、，,]/).forEach(p => {
      const t = p.trim();
      if (t.length >= 2) out.push(t);
    });
  }
  return [...new Set(out)].filter(k => k.length >= 2);
}

/**
 * 扫描剧本中涉及的闽台文化条目，返回禁忌红线与权威出处。
 * @param {object} script
 */
export function scanMintaiFacts(script) {
  const s = script || {};
  const epsText = (Array.isArray(s.episodes) ? s.episodes : [])
    .map(e => `${(e && e.title) || ''}\n${(e && e.content) || ''}`)
    .join('\n');
  const corpus = [
    s.title || '',
    s.logline || '',
    s.outlineRaw || '',
    (s.topic && s.topic.name) || '',
    epsText
  ].join('\n');

  const boundId = s.topic && s.topic.id ? String(s.topic.id) : '';
  const hits = [];
  const seen = new Set();

  for (const item of MINTAI_ITEMS) {
    const isBound = boundId && item.id === boundId;
    const keys = aliasesOf(item);
    const matched = isBound || keys.some(k => corpus.includes(k));
    if (!matched || seen.has(item.id)) continue;
    seen.add(item.id);
    hits.push({
      id: item.id,
      name: item.name,
      aka: item.aka || '',
      domain: item.domain,
      verify: item.verify || '通识可查',
      one: item.one || '',
      facts: Array.isArray(item.facts) ? item.facts : [],
      taboo: Array.isArray(item.taboo) ? item.taboo : [],
      sources: Array.isArray(item.sources) ? item.sources : [],
      bound: !!isBound
    });
  }

  return hits;
}
